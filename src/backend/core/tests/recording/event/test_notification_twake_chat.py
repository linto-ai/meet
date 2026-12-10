"""
A screen recording that is ready is also announced to the Twake Chat side
service, which posts it in the call thread of the room (contract C3).
"""

# pylint: disable=redefined-outer-name,unused-argument

import json
from unittest import mock

import pytest
import requests
import responses

from core import factories, models
from core.recording.event.notification import NotificationService

pytestmark = pytest.mark.django_db

SIDE_SERVICE = "https://side-service.test"
DELIVERIES = f"{SIDE_SERVICE}/meet/deliveries"
SECRET = "shared-secret"
DOWNLOAD_BASE = "https://meet.test/recordings"


@pytest.fixture
def chat_configured(settings):
    """The side service is configured; Twake Drive is not, so the e-mail path runs."""
    settings.TWAKE_CHAT_SIDE_SERVICE_URL = SIDE_SERVICE
    settings.TWAKE_CHAT_SIDE_SERVICE_SECRET = SECRET
    settings.RECORDING_DOWNLOAD_BASE_URL = DOWNLOAD_BASE
    settings.SCREEN_RECORDING_BASE_URL = None
    settings.CLOUDERY_URL = None
    settings.CLOUDERY_TOKEN = None


@pytest.fixture
def side_service():
    """Intercept the HTTP calls to the side service (and nothing else)."""
    with responses.RequestsMock(assert_all_requests_are_fired=False) as rsps:
        rsps.add(responses.POST, DELIVERIES, json={"ok": True}, status=200)
        yield rsps


def _screen_recording():
    return factories.RecordingFactory(mode=models.RecordingModeChoices.SCREEN_RECORDING)


def _posts(rsps):
    return [c for c in rsps.calls if c.request.url == DELIVERIES]


@mock.patch.object(NotificationService, "_notify_user_by_email", return_value=True)
def test_a_ready_screen_recording_is_announced_to_chat(
    mock_email, chat_configured, side_service
):
    """The side service gets the room, the kind, a title and the download link."""
    recording = _screen_recording()

    assert NotificationService().notify_external_services(recording) is True

    (call,) = _posts(side_service)
    body = json.loads(call.request.body)
    assert body["meet_room_id"] == str(recording.room.id)
    assert body["kind"] == "recording"
    assert isinstance(body["title"], str) and body["title"].strip()
    assert body["url"] == f"{DOWNLOAD_BASE}/{recording.id}"
    assert set(body) <= {"meet_room_id", "kind", "title", "url", "preview"}


@mock.patch.object(NotificationService, "_notify_user_by_email", return_value=True)
def test_the_request_carries_the_shared_secret(
    mock_email, chat_configured, side_service
):
    """The side service trusts Meet by a bearer secret."""
    NotificationService().notify_external_services(_screen_recording())

    (call,) = _posts(side_service)
    assert call.request.headers["Authorization"] == f"Bearer {SECRET}"
    assert call.request.headers["Content-Type"].startswith("application/json")


@mock.patch.object(
    NotificationService, "_notify_screen_recording_to_twake", return_value=True
)
def test_a_recording_stored_on_twake_drive_is_announced_too(
    mock_drive, chat_configured, side_service, settings
):
    """Drive delivery stays as it is; Chat is told on top of it."""
    settings.CLOUDERY_URL = "https://cloudery.example"
    settings.CLOUDERY_TOKEN = "tok"
    recording = _screen_recording()

    assert NotificationService().notify_external_services(recording) is True

    mock_drive.assert_called_once_with(recording)
    (call,) = _posts(side_service)
    assert json.loads(call.request.body)["kind"] == "recording"


@pytest.mark.parametrize(
    "unset", ["TWAKE_CHAT_SIDE_SERVICE_URL", "TWAKE_CHAT_SIDE_SERVICE_SECRET"]
)
@mock.patch.object(NotificationService, "_notify_user_by_email", return_value=True)
def test_nothing_is_sent_while_a_setting_is_unset(
    mock_email, unset, chat_configured, side_service, settings
):
    """Without URL or secret the deployment has no Chat: no request at all."""
    setattr(settings, unset, None)

    assert NotificationService().notify_external_services(_screen_recording()) is True

    assert len(side_service.calls) == 0
    mock_email.assert_called_once()


@pytest.mark.parametrize(
    "failure",
    [
        {"status": 500, "json": {"error": "boom"}},
        {"status": 401, "json": {"error": "bad secret"}},
        {"body": requests.exceptions.ConnectTimeout("slow")},
        {"body": requests.exceptions.ReadTimeout("slow")},
        {"body": requests.exceptions.ConnectionError("down")},
    ],
    ids=["5xx", "refused", "connect-timeout", "read-timeout", "network"],
)
@mock.patch.object(NotificationService, "_notify_user_by_email", return_value=True)
def test_a_chat_failure_never_breaks_the_existing_delivery(
    mock_email, failure, chat_configured, settings, caplog
):
    """The e-mail still goes out and the recording still counts as notified."""
    recording = _screen_recording()

    with responses.RequestsMock(assert_all_requests_are_fired=False) as rsps:
        rsps.add(responses.POST, DELIVERIES, **failure)
        with caplog.at_level("WARNING"):
            result = NotificationService().notify_external_services(recording)

    assert result is True
    mock_email.assert_called_once_with(recording)
    assert any(
        r.levelname in {"WARNING", "ERROR"} and "chat" in r.getMessage().lower()
        for r in caplog.records
    ), "the failure is logged"


@mock.patch.object(NotificationService, "_notify_user_by_email", return_value=True)
def test_the_call_to_chat_cannot_hang_the_delivery(
    mock_email, chat_configured, side_service
):
    """A short timeout bounds how long Chat can hold the existing deliveries."""
    NotificationService().notify_external_services(_screen_recording())

    (call,) = _posts(side_service)
    timeout = call.request.req_kwargs.get("timeout")
    assert timeout is not None
    assert (max(timeout) if isinstance(timeout, tuple) else timeout) <= 10
