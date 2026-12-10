"""announce_delivery: the answer callers rely on (checkpoint the step or retry)."""

import pytest
import requests
import responses

from core.services.twake_chat import announce_delivery

URL = "https://side-service.test/meet/deliveries"


@pytest.fixture(autouse=True)
def configured(settings):
    settings.TWAKE_CHAT_SIDE_SERVICE_URL = "https://side-service.test"
    settings.TWAKE_CHAT_SIDE_SERVICE_SECRET = "s"


def test_unconfigured_chat_is_nothing_to_retry(settings):
    """No Chat deployment: True (done), and no request is made."""
    settings.TWAKE_CHAT_SIDE_SERVICE_URL = None
    with responses.RequestsMock() as rsps:
        assert announce_delivery("r", "transcript", "t", "https://u") is True
        assert len(rsps.calls) == 0


def test_a_delivered_announcement_is_true():
    with responses.RequestsMock() as rsps:
        rsps.add(responses.POST, URL, json={})
        assert announce_delivery("r", "transcript", "t", "https://u") is True


@pytest.mark.parametrize(
    "failure", [{"status": 500}, {"body": requests.exceptions.ConnectTimeout()}]
)
def test_a_failed_announcement_is_false_and_never_raises(failure):
    with responses.RequestsMock() as rsps:
        rsps.add(responses.POST, URL, **failure)
        assert announce_delivery("r", "transcript", "t", "https://u") is False
