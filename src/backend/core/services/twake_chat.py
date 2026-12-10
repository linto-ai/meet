"""Announce a ready deliverable to the Twake Chat side service (contract C3)."""

import logging

from django.conf import settings

import requests

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 5


def announce_delivery(room_id, kind, title, url, preview=None) -> bool:
    """POST one delivery to the side service; never raises.

    Returns True when sent or when Chat is not configured, False on failure.
    """
    base = getattr(settings, "TWAKE_CHAT_SIDE_SERVICE_URL", None)
    secret = getattr(settings, "TWAKE_CHAT_SIDE_SERVICE_SECRET", None)
    if not (base and secret):
        return True

    body = {"meet_room_id": str(room_id), "kind": kind, "title": title, "url": url}
    if preview:
        body["preview"] = preview
    try:
        response = requests.post(
            f"{base.rstrip('/')}/meet/deliveries",
            json=body,
            headers={"Authorization": f"Bearer {secret}"},
            timeout=TIMEOUT_SECONDS,
        )
        response.raise_for_status()
    except requests.RequestException:
        logger.warning(
            "Twake Chat delivery (%s) failed for room %s", kind, room_id, exc_info=True
        )
        return False
    return True
