// The peer-broadcast namespace the plugin uses to propagate "transcription
// active" to EVERY participant — FRONTEND-ONLY, via the generic framework
// `host.useBroadcast` (LiveKit publishData), replacing the old backend-written
// room-metadata key. Any client that knows a bot is running publishes
// `{active:true}`; every client renders the banner + CC-button decoration while
// ANY producer is active (and it clears when the last producer stops or leaves).
export const TRANSCRIPTION_BROADCAST_NS = 'linto.transcription.status'

export interface TranscriptionActiveState {
  active: boolean
}

/** True when ANY producer currently signals an active transcription. */
export const isAnyActive = (
  peers: Record<string, TranscriptionActiveState>
): boolean => Object.values(peers).some((p) => p?.active === true)
