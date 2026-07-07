import { proxy } from 'valtio'
import { LintoLiveDescriptor } from '../types/linto'

// `valtio` is EXTERNAL to this bundle: the preset binds it to the host global
// `__MEET_VALTIO__`, so `proxy` here is the ONE host valtio instance. The store
// is therefore built on host.valtio and its snapshots stay identity-stable
// across the host↔bundle boundary (same rule as the caption bus).

type LintoState = {
  running: boolean
  sessionId?: string
  // Studio organization id and the socket.io "live" descriptor, both returned by
  // start-bot and consumed by the live-transcript hook (socket.io partials).
  orgId?: string
  live?: LintoLiveDescriptor
  // Django id of the participant who started the bot (from bot-status). Used to
  // decide who may stop it and whether the summary email goes to "me".
  userId?: string
  // True once I started the bot in this session. Set in the start onSuccess and
  // deliberately NOT reset on stop (mirrors recordingStore.startedByMe) so the
  // stop toast can address the summary email to my own address.
  startedByMe: boolean
  // Epoch ms until which the always-on bot-status sync must NOT overwrite the
  // store: a guard against a stale poll clobbering optimistic local start/stop
  // state (the cross-user hydration races; see useLintoBotSync).
  localActionUntil: number
  // Live transcription is ALWAYS on when LinTO runs (you clicked the tool). The
  // two flat options are independent add-ons: an autonomous summary at stop
  // (default ON) and a LiveKit video recording (default OFF).
  summary: boolean
  record: boolean
  selectedLanguage?: string
  // ASR profile id picked in the dropdown ("" / undefined → backend picks first).
  selectedProfile?: string
  // Target translation language codes (0..N).
  selectedTranslations: string[]
  // Last start-bot error message (machine code mapped to a friendly string in
  // the panel), cleared on the next attempt.
  error?: string
}

export const lintoStore = proxy<LintoState>({
  running: false,
  sessionId: undefined,
  orgId: undefined,
  live: undefined,
  userId: undefined,
  startedByMe: false,
  localActionUntil: 0,
  summary: true,
  record: false,
  selectedLanguage: undefined,
  selectedProfile: undefined,
  selectedTranslations: [],
  error: undefined,
})
