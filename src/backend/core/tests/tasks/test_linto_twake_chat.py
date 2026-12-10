"""
The transcript and the LinTO summary of a meeting are also announced to the
Twake Chat side service (contract C3). Drive and e-mail deliveries are as before.
"""

# pylint: disable=protected-access,redefined-outer-name

import contextlib
import json
from unittest import mock

import pytest
import requests
import responses
from asgiref.sync import async_to_sync

from core import factories
from core.tasks import linto as linto_task

pytestmark = pytest.mark.django_db

SIDE_SERVICE = "https://side-service.test"
DELIVERIES = f"{SIDE_SERVICE}/meet/deliveries"
SECRET = "shared-secret"
SUMMARY = "# Report\n\n## Decisions\n\n- ship it"
# What ``_summarize_conversation`` returns once the LLM report exists.
SUMMARY_RESULT = {"success": True, "job_id": "job-1", "content": SUMMARY}


class _MemoryCheckpoint(linto_task._StepCheckpoint):
    """A checkpoint over a plain dict, as the Recording/Room stores behave."""

    def __init__(self, steps=None):
        self.steps = dict(steps or {})

        async def _mark(name, value):
            self.steps[name] = value

        super().__init__(get=self.steps.get, mark=_mark)


@pytest.fixture(autouse=True)
def chat_configured(settings):
    """Chat is configured; LinTO Studio has a front end for the transcript link."""
    settings.TWAKE_CHAT_SIDE_SERVICE_URL = SIDE_SERVICE
    settings.TWAKE_CHAT_SIDE_SERVICE_SECRET = SECRET
    settings.LINTO_STUDIO_FRONTEND_URL = "https://studio.test"
    settings.CLOUDERY_URL = "http://cloudery.test"
    settings.CLOUDERY_TOKEN = "tok"


def _deliver(
    recording,
    *,
    summary_result=None,
    checkpoint=None,
    conversation_id="conv-1",
    owner=None,
):
    owner = owner or factories.UserFactory(sub="owner-sub")
    # Expected signature: _deliver_to_twake(..., summary_result=None, ...) where
    # summary_result is the dict of _summarize_conversation (None/{} = no summary).
    extra = {} if summary_result is None else {"summary_result": summary_result}
    with contextlib.ExitStack() as stack:
        stack.enter_context(
            mock.patch(
                "core.services.twake_drive.get_drive_token",
                mock.AsyncMock(return_value="drive-token"),
            )
        )
        stack.enter_context(
            mock.patch(
                "core.services.twake_drive.ensure_meeting_directory",
                mock.AsyncMock(return_value="dir-1"),
            )
        )
        stack.enter_context(
            mock.patch("core.services.twake_drive.save_file", mock.AsyncMock())
        )
        return async_to_sync(linto_task._deliver_to_twake)(
            conversation_id=conversation_id,
            recipient_user=owner,
            transcript_text="Alice: hello\nBob: hi",
            pdf_content=None,
            pub_filename="summary.pdf",
            pub_mime="application/pdf",
            meeting=recording,
            language=None,
            extra_files_provider=None,
            log_id="rec-1",
            checkpoint=checkpoint or _MemoryCheckpoint(),
            **extra,
        )


def _bodies(rsps):
    return [
        json.loads(c.request.body) for c in rsps.calls if c.request.url == DELIVERIES
    ]


@pytest.fixture
def side_service():
    with responses.RequestsMock(assert_all_requests_are_fired=False) as rsps:
        rsps.add(responses.POST, DELIVERIES, json={"ok": True}, status=200)
        yield rsps


def test_a_ready_transcript_is_announced_to_chat(side_service):
    """The room, the kind, a title and a link to open the transcript."""
    recording = factories.RecordingFactory()

    _deliver(recording)

    (body,) = [b for b in _bodies(side_service) if b["kind"] == "transcript"]
    assert body["meet_room_id"] == str(recording.room_id)
    assert body["title"].strip()
    assert body["url"].startswith("http")
    assert set(body) <= {"meet_room_id", "kind", "title", "url", "preview"}


def test_the_transcript_links_to_the_studio_conversation(side_service):
    """The link opens the transcription of that conversation in LinTO Studio."""
    _deliver(factories.RecordingFactory(), conversation_id="conv-42")

    (body,) = [b for b in _bodies(side_service) if b["kind"] == "transcript"]
    assert body["url"].startswith("https://studio.test/")
    assert "conv-42" in body["url"]


def test_a_ready_summary_is_announced_with_its_preview(side_service):
    """The LinTO summary comes with the start of its text."""
    recording = factories.RecordingFactory()

    _deliver(recording, summary_result=SUMMARY_RESULT)

    (body,) = [b for b in _bodies(side_service) if b["kind"] == "summary"]
    assert body["meet_room_id"] == str(recording.room_id)
    assert body["title"].strip()
    assert body["url"].startswith("http")
    assert "ship it" in body["preview"]


def test_a_meeting_without_summary_announces_no_summary(side_service):
    """No LLM summary, no summary post: only the transcript goes."""
    _deliver(factories.RecordingFactory(), summary_result={})

    assert {b["kind"] for b in _bodies(side_service)} == {"transcript"}


def test_the_requests_carry_the_shared_secret(side_service):
    """Bearer secret, JSON body."""
    _deliver(factories.RecordingFactory(), summary_result=SUMMARY_RESULT)

    calls = [c for c in side_service.calls if c.request.url == DELIVERIES]
    assert calls
    for call in calls:
        assert call.request.headers["Authorization"] == f"Bearer {SECRET}"
        assert call.request.headers["Content-Type"].startswith("application/json")


def test_chat_is_told_even_where_twake_drive_is_not_configured(settings, side_service):
    """Chat delivery does not depend on Drive: the transcript links to LinTO Studio."""
    settings.CLOUDERY_URL = None
    settings.CLOUDERY_TOKEN = None

    link = _deliver(factories.RecordingFactory())

    assert link is None
    assert {b["kind"] for b in _bodies(side_service)} == {"transcript"}


def test_the_drive_delivery_is_unchanged(side_service):
    """The folder link and its checkpoint are the ones of before."""
    checkpoint = _MemoryCheckpoint()

    link = _deliver(factories.RecordingFactory(), checkpoint=checkpoint)

    assert link.endswith("/#/folder/dir-1")
    assert checkpoint.steps["twake"] == link


@pytest.mark.parametrize(
    "unset", ["TWAKE_CHAT_SIDE_SERVICE_URL", "TWAKE_CHAT_SIDE_SERVICE_SECRET"]
)
def test_nothing_is_sent_while_a_setting_is_unset(unset, settings, side_service):
    """Without URL or secret the deployment has no Chat: no request at all."""
    setattr(settings, unset, None)

    link = _deliver(factories.RecordingFactory(), summary_result=SUMMARY_RESULT)

    assert link.endswith("/#/folder/dir-1")
    assert len(side_service.calls) == 0


@pytest.mark.parametrize(
    "failure",
    [
        {"status": 500, "json": {"error": "boom"}},
        {"body": requests.exceptions.ConnectTimeout("slow")},
        {"body": requests.exceptions.ReadTimeout("slow")},
        {"body": requests.exceptions.ConnectionError("down")},
    ],
    ids=["5xx", "connect-timeout", "read-timeout", "network"],
)
def test_a_chat_failure_never_breaks_the_drive_delivery(failure, caplog):
    """The Drive link is still returned and checkpointed; the failure is logged."""
    checkpoint = _MemoryCheckpoint()

    with responses.RequestsMock(assert_all_requests_are_fired=False) as rsps:
        rsps.add(responses.POST, DELIVERIES, **failure)
        with caplog.at_level("WARNING"):
            link = _deliver(
                factories.RecordingFactory(),
                summary_result=SUMMARY_RESULT,
                checkpoint=checkpoint,
            )

    assert link.endswith("/#/folder/dir-1")
    assert checkpoint.steps["twake"] == link
    assert any(
        r.levelname in {"WARNING", "ERROR"} and "chat" in r.getMessage().lower()
        for r in caplog.records
    ), "the failure is logged"


def test_the_calls_to_chat_cannot_hang_the_delivery(side_service):
    """A short timeout bounds how long Chat can hold the Drive and e-mail steps."""
    _deliver(factories.RecordingFactory(), summary_result=SUMMARY_RESULT)

    calls = [c for c in side_service.calls if c.request.url == DELIVERIES]
    assert calls
    for call in calls:
        timeout = call.request.req_kwargs.get("timeout")
        assert timeout is not None
        assert (max(timeout) if isinstance(timeout, tuple) else timeout) <= 10


@pytest.mark.parametrize(
    "summary_result",
    [
        {"success": False},
        {"success": True},  # no job: the step produced no report
        {"success": False, "job_id": "job-1"},
    ],
    ids=["failed", "no-job", "failed-with-job"],
)
def test_a_summary_step_without_report_announces_no_summary(
    summary_result, side_service
):
    """Only a summary the step produced (success and a job) is announced."""
    _deliver(factories.RecordingFactory(), summary_result=summary_result)

    assert {b["kind"] for b in _bodies(side_service)} == {"transcript"}


def test_a_summary_without_text_is_still_announced(side_service):
    """The preview is optional: a report whose content is not text goes without."""
    result = {"success": True, "job_id": "job-1", "content": {"sections": []}}

    _deliver(factories.RecordingFactory(), summary_result=result)

    (body,) = [b for b in _bodies(side_service) if b["kind"] == "summary"]
    assert not body.get("preview")


def test_the_preview_is_short(side_service):
    """A long report only sends its beginning."""
    result = {"success": True, "job_id": "job-1", "content": "x" * 5000}

    _deliver(factories.RecordingFactory(), summary_result=result)

    (body,) = [b for b in _bodies(side_service) if b["kind"] == "summary"]
    assert 0 < len(body["preview"]) <= 500


def test_once_announced_the_chat_step_is_marked(side_service):
    checkpoint = _MemoryCheckpoint()

    _deliver(
        factories.RecordingFactory(),
        summary_result=SUMMARY_RESULT,
        checkpoint=checkpoint,
    )

    assert checkpoint.steps.get("chat")


def test_a_retry_does_not_announce_again(side_service):
    """A resumed delivery with the chat step done posts nothing to Chat."""
    _deliver(
        factories.RecordingFactory(),
        summary_result=SUMMARY_RESULT,
        checkpoint=_MemoryCheckpoint({"chat": True}),
    )

    assert _bodies(side_service) == []


def test_a_failed_announcement_is_tried_again_on_retry():
    """Chat down: the step stays open, so the next attempt announces."""
    checkpoint = _MemoryCheckpoint()
    recording = factories.RecordingFactory()
    owner = factories.UserFactory(sub="owner-sub")
    with responses.RequestsMock(assert_all_requests_are_fired=False) as rsps:
        rsps.add(responses.POST, DELIVERIES, status=500)
        _deliver(recording, checkpoint=checkpoint, owner=owner)
    assert not checkpoint.steps.get("chat")

    with responses.RequestsMock(assert_all_requests_are_fired=False) as rsps:
        rsps.add(responses.POST, DELIVERIES, json={"ok": True})
        _deliver(recording, checkpoint=checkpoint, owner=owner)
        assert {b["kind"] for b in _bodies(rsps)} == {"transcript"}
    assert checkpoint.steps.get("chat")


def test_a_chat_failure_does_not_break_the_email_path(side_service):
    """Chat timing out raises nothing: the caller goes on to the e-mail step."""
    with responses.RequestsMock(assert_all_requests_are_fired=False) as rsps:
        rsps.add(responses.POST, DELIVERIES, body=requests.exceptions.ReadTimeout())
        _deliver(factories.RecordingFactory(), summary_result=SUMMARY_RESULT)


def test_no_conversation_means_nothing_to_announce(side_service):
    """No speech: no LinTO conversation, so no transcript link and no post."""
    _deliver(factories.RecordingFactory(), conversation_id=None)

    assert _bodies(side_service) == []


def test_nothing_is_sent_without_a_studio_front_end(settings, side_service):
    settings.LINTO_STUDIO_FRONTEND_URL = None

    _deliver(factories.RecordingFactory(), summary_result=SUMMARY_RESULT)

    assert _bodies(side_service) == []


def test_without_chat_configured_the_step_is_done(settings, side_service):
    """Nothing to retry where there is no Chat: the step counts as done."""
    settings.TWAKE_CHAT_SIDE_SERVICE_URL = None
    checkpoint = _MemoryCheckpoint()

    _deliver(factories.RecordingFactory(), checkpoint=checkpoint)

    assert checkpoint.steps.get("chat")
