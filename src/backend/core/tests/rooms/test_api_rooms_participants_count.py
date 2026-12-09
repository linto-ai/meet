"""
Test rooms API endpoints in the Meet core app: participants count.

The pre-join screen shows how many people are already in the call. The count
only, never names or identities.
"""

# pylint: disable=redefined-outer-name,unused-argument,no-name-in-module

from types import SimpleNamespace
from unittest import mock

import pytest
from livekit.api import TwirpError
from livekit.protocol.models import ParticipantInfo
from rest_framework import status
from rest_framework.test import APIClient

from core.factories import RoomFactory, UserFactory
from core.models import RoomAccessLevel

pytestmark = pytest.mark.django_db

Kind = ParticipantInfo.Kind


def count_url(pk):
    """URL of the participants count of a room (id or slug)."""
    return f"/api/v1.0/rooms/{pk}/participants-count/"


@pytest.fixture
def mock_livekit_client():
    """Mock LiveKit API client."""
    with mock.patch("core.utils.create_livekit_client") as mock_create:
        mock_client = mock.AsyncMock()
        mock_client.room.list_participants.return_value = SimpleNamespace(
            participants=[]
        )
        mock_create.return_value = mock_client
        yield mock_client


def with_participants(client, *kinds):
    """Make the LiveKit room hold one participant per given kind."""
    client.room.list_participants.return_value = SimpleNamespace(
        participants=[
            SimpleNamespace(identity=f"secret-identity-{i}", name=f"Name {i}", kind=k)
            for i, k in enumerate(kinds)
        ]
    )


@pytest.mark.parametrize("level", list(RoomAccessLevel))
def test_participants_count_anonymous_any_access_level(mock_livekit_client, level):
    """Anyone who can read the room gets the count, whatever its access level."""
    room = RoomFactory(access_level=level)
    with_participants(mock_livekit_client, Kind.STANDARD, Kind.STANDARD)

    response = APIClient().get(count_url(room.id))

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"count": 2}


def test_participants_count_authenticated_by_slug(mock_livekit_client):
    """The room can be addressed by its slug."""
    room = RoomFactory()
    with_participants(mock_livekit_client, Kind.STANDARD)
    client = APIClient()
    client.force_authenticate(user=UserFactory())

    response = client.get(count_url(room.slug))

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"count": 1}


def test_participants_count_asks_livekit_for_the_room_id(mock_livekit_client):
    """The LiveKit room is named by the room id."""
    room = RoomFactory()

    APIClient().get(count_url(room.id))

    request = mock_livekit_client.room.list_participants.call_args.args[0]
    assert request.room == str(room.id)
    mock_livekit_client.aclose.assert_called_once()


def test_participants_count_counts_standard_and_sip_only(mock_livekit_client):
    """Egress, ingress and agents are not people."""
    room = RoomFactory()
    with_participants(
        mock_livekit_client,
        Kind.STANDARD,
        Kind.SIP,
        Kind.EGRESS,
        Kind.INGRESS,
        Kind.AGENT,
    )

    response = APIClient().get(count_url(room.id))

    assert response.json() == {"count": 2}


def test_participants_count_empty_room(mock_livekit_client):
    """No one in the LiveKit room: zero."""
    room = RoomFactory()

    response = APIClient().get(count_url(room.id))

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"count": 0}


def test_participants_count_never_leaks_names_or_identities(mock_livekit_client):
    """The body holds the count and nothing else."""
    room = RoomFactory()
    with_participants(mock_livekit_client, Kind.STANDARD)

    response = APIClient().get(count_url(room.id))

    assert list(response.json()) == ["count"]
    assert "secret-identity" not in response.content.decode()
    assert "Name 0" not in response.content.decode()


def test_participants_count_livekit_room_not_found_is_zero(mock_livekit_client):
    """A call that has not started has no LiveKit room yet: zero."""
    room = RoomFactory()
    mock_livekit_client.room.list_participants.side_effect = TwirpError(
        msg="room does not exist", code="not_found", status=404
    )

    response = APIClient().get(count_url(room.id))

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"count": 0}


@pytest.mark.parametrize(
    "error",
    [
        TwirpError(msg="boom", code="unknown", status=500),
        TwirpError(msg="down", code="unavailable", status=503),
        OSError("connection refused"),
        TimeoutError(),
    ],
)
def test_participants_count_livekit_failure_is_null(mock_livekit_client, error):
    """Any other LiveKit failure gives a null count, never a 500."""
    room = RoomFactory()
    mock_livekit_client.room.list_participants.side_effect = error

    response = APIClient().get(count_url(room.id))

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"count": None}


def test_participants_count_deleted_room_is_gone(mock_livekit_client):
    """A deleted room answers 410 like the other routes."""
    room = RoomFactory()
    room.soft_delete()

    response = APIClient().get(count_url(room.id))

    assert response.status_code == status.HTTP_410_GONE
    mock_livekit_client.room.list_participants.assert_not_called()


def test_participants_count_unknown_slug_not_allowed(mock_livekit_client, settings):
    """Unregistered rooms off: an unknown slug is a 404."""
    settings.ALLOW_UNREGISTERED_ROOMS = False

    response = APIClient().get(count_url("no-such-room"))

    assert response.status_code == status.HTTP_404_NOT_FOUND
    mock_livekit_client.room.list_participants.assert_not_called()


def test_participants_count_unknown_slug_allowed(mock_livekit_client, settings):
    """Unregistered rooms on: count the LiveKit room named by the slug."""
    settings.ALLOW_UNREGISTERED_ROOMS = True
    with_participants(mock_livekit_client, Kind.STANDARD, Kind.SIP, Kind.EGRESS)

    response = APIClient().get(count_url("pop-up-room"))

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"count": 2}
    request = mock_livekit_client.room.list_participants.call_args.args[0]
    assert request.room == "pop-up-room"
