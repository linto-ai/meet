import { getHost } from '../hostRef'

// The "request transcription" ping the NoAccess surface fires: broadcast a plain
// data message to every participant. Mirrors the host `useNotifyParticipants`
// (encode `{ type }` as JSON over `localParticipant.publishData`) — the wire
// `type` matches the host `NotificationType.TranscriptionRequested` value so the
// host's participant-notification handler reacts as before.
const TRANSCRIPTION_REQUESTED = 'transcriptionRequested'

export const useRequestTranscription = (): (() => Promise<void>) => {
  const room = getHost().livekit.useRoomContext()
  return async () => {
    const data = new TextEncoder().encode(
      JSON.stringify({ type: TRANSCRIPTION_REQUESTED })
    )
    await room.localParticipant.publishData(data, { reliable: true })
  }
}
