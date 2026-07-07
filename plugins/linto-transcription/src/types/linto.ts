// Public types for the LinTO transcription-bot "app" (moved verbatim from the
// core `features/transcription-bot/types/linto.ts` — this bundle now owns them).
//
// The backend speaks snake_case (asr_profile_id, transcribe_live, …); these
// camelCase shapes are the frontend-facing contract. Conversion happens at the
// API boundary in ../api/lintoBotApi.ts.

export interface LintoBotConfig {
  language?: string
  asrProfileId?: string
  // Live transcription is implicit (always on). `summary` adds an autonomous
  // summary at stop (default true); `record` adds a LiveKit video recording.
  summary: boolean
  record: boolean
  // Target translation language codes (0..N).
  translations: string[]
}

export interface LintoCaption {
  text: string
  locutor: string
  start?: number
  translations?: Record<string, string>
  // True while a turn is still in-flight (live partial); false/absent once final.
  partial?: boolean
}

export interface LintoBotStatus {
  status: 'running' | 'idle' | 'stopped'
  sessionId?: string
  // Cross-user hydration: bot-status now also carries the live descriptor + the
  // Studio org id + the starter's Django id, so a participant who opens the
  // panel late can join the live socket and learn who may stop the bot.
  live?: LintoLiveDescriptor
  orgId?: string
  userId?: string
  captions: LintoCaption[]
}

// Socket.io descriptor for the browser-facing studio-api live stream, always
// returned by start-bot (live transcription is always on).
export interface LintoLiveDescriptor {
  wsUrl: string
  publicToken: string
  sessionId: string
  // studio-api emits to the CHANNEL room "<sessionId>/<channelIndex>", not the
  // bare sessionId — the panel must join that exact room to receive partials.
  channelIndex: number
}

// A quickMeeting transcriber profile advertised by bot-profiles.
export interface LintoBotProfile {
  id: string
  name: string
  languages: string[]
  translations: string[]
}

// Why bot-profiles came back the way it did: 'ok' (have profiles or a default),
// 'unprovisioned' (org has none — admin must create one), 'upstream_error'.
export type LintoBotProfilesReason = 'ok' | 'unprovisioned' | 'upstream_error'

// Full bot-profiles result surfaced to the panel for the empty/error state.
export interface LintoBotProfilesResult {
  profiles: LintoBotProfile[]
  hasDefault: boolean
  reason: LintoBotProfilesReason
}
