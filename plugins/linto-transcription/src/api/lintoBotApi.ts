import {
  useMutation,
  UseMutationOptions,
  useQuery,
} from '@tanstack/react-query'
import { getHost } from '../hostRef'
import type { LintoApiError } from '../hostTypes'
import {
  LintoBotConfig,
  LintoBotProfile,
  LintoBotProfilesReason,
  LintoBotProfilesResult,
  LintoBotStatus,
  LintoCaption,
  LintoLiveDescriptor,
} from '../types/linto'

// react-query is BUNDLED (own copy) and wrapped in the bundle's OWN
// QueryClientProvider at activate — nothing in the host reads these queries. The
// authenticated fetch (`host.fetchApi`) is a host seam (CSRF + apiUrl + creds);
// `LintoApiError` structurally matches what it throws on a non-2xx.

// ── Wire (snake_case) shapes the backend actually speaks ──────────────────────

interface ApiBotConfig {
  language?: string
  asr_profile_id?: string
  // Live transcription is implicit (always on). summary defaults true, record
  // defaults false; both are independent add-ons.
  summary: boolean
  record: boolean
  translations?: string[]
  token: string
}

interface ApiCaption {
  text: string
  locutor: string
  start?: number
  translations?: Record<string, string>
  partial?: boolean
}

interface ApiLiveDescriptor {
  ws_url: string
  public_token: string
  session_id: string
  channel_index?: number
}

interface ApiStartBotResponse {
  status: string
  session_id?: string
  channel_id?: string
  org_id?: string
  summary?: boolean
  record?: boolean
  live?: ApiLiveDescriptor
  captions?: ApiCaption[]
}

interface ApiBotStatusResponse {
  status: 'running' | 'idle' | 'stopped'
  session_id?: string
  // Same descriptor as start-bot, now also surfaced on bot-status so any
  // participant can join the live socket + learn the starter (cross-user).
  live?: ApiLiveDescriptor
  org_id?: string
  user_id?: string
  captions?: ApiCaption[]
}

interface ApiBotProfile {
  id: string
  name: string
  languages?: string[]
  translations?: string[]
}

interface ApiBotProfilesResponse {
  profiles?: ApiBotProfile[]
  hasDefault?: boolean
  reason?: LintoBotProfilesReason
}

// ── snake_case ↔ camelCase conversion at the boundary ─────────────────────────

const toApiCaption = (c: ApiCaption): LintoCaption => ({
  text: c.text,
  locutor: c.locutor,
  start: c.start,
  translations: c.translations,
  partial: c.partial,
})

const toLiveDescriptor = (
  l: ApiLiveDescriptor | undefined
): LintoLiveDescriptor | undefined =>
  l
    ? {
        wsUrl: l.ws_url,
        publicToken: l.public_token,
        sessionId: l.session_id,
        channelIndex: l.channel_index ?? 0,
      }
    : undefined

const toBotProfile = (p: ApiBotProfile): LintoBotProfile => ({
  id: p.id,
  name: p.name,
  languages: p.languages ?? [],
  translations: p.translations ?? [],
})

const configToBody = (config: LintoBotConfig, token: string): ApiBotConfig => ({
  // Only forward set values — the backend has sensible defaults.
  ...(config.language && { language: config.language }),
  ...(config.asrProfileId && { asr_profile_id: config.asrProfileId }),
  ...(config.translations.length > 0 && { translations: config.translations }),
  summary: config.summary,
  record: config.record,
  // Same room-token-in-body mechanism as start-subtitle / recording:
  // LiveKitTokenAuthentication reads request.data["token"].
  token,
})

// ── Params ────────────────────────────────────────────────────────────────────

export interface StartLintoBotParams {
  roomId: string
  token: string
  config: LintoBotConfig
}

export interface StopLintoBotParams {
  roomId: string
  token: string
}

export interface StartLintoBotResult {
  status: string
  sessionId?: string
  channelId?: string
  orgId?: string
  summary?: boolean
  record?: boolean
  live?: LintoLiveDescriptor
  captions: LintoCaption[]
}

// ── Raw fetchers (calque startRecording.ts / startSubtitle.ts) ────────────────

const startLintoBot = async ({
  roomId,
  token,
  config,
}: StartLintoBotParams): Promise<StartLintoBotResult> => {
  const res = await getHost().fetchApi<ApiStartBotResponse>(
    `rooms/${roomId}/start-bot/`,
    {
      method: 'POST',
      body: JSON.stringify(configToBody(config, token)),
    }
  )
  return {
    status: res.status,
    sessionId: res.session_id,
    channelId: res.channel_id,
    orgId: res.org_id,
    summary: res.summary,
    record: res.record,
    live: toLiveDescriptor(res.live),
    captions: (res.captions ?? []).map(toApiCaption),
  }
}

const stopLintoBot = ({
  roomId,
  token,
}: StopLintoBotParams): Promise<{ status: string }> => {
  return getHost().fetchApi(`rooms/${roomId}/stop-bot/`, {
    method: 'POST',
    body: JSON.stringify({ token }),
  })
}

const fetchLintoBotStatus = async (
  roomId: string,
  token: string
): Promise<LintoBotStatus> => {
  // bot-status is a GET; a browser fetch cannot carry a request body, so the
  // room token is passed as a query parameter (the POST siblings send it in the
  // body). See report note about the auth reading request.data["token"].
  const search = token ? `?token=${encodeURIComponent(token)}` : ''
  const res = await getHost().fetchApi<ApiBotStatusResponse>(
    `rooms/${roomId}/bot-status/${search}`
  )
  return {
    status: res.status,
    sessionId: res.session_id,
    live: toLiveDescriptor(res.live),
    orgId: res.org_id,
    userId: res.user_id,
    captions: (res.captions ?? []).map(toApiCaption),
  }
}

const fetchLintoBotProfiles = async (
  roomId: string,
  token: string
): Promise<LintoBotProfilesResult> => {
  const search = token ? `?token=${encodeURIComponent(token)}` : ''
  const res = await getHost().fetchApi<ApiBotProfilesResponse>(
    `rooms/${roomId}/bot-profiles/${search}`
  )
  return {
    profiles: (res.profiles ?? []).map(toBotProfile),
    hasDefault: res.hasDefault ?? false,
    reason: res.reason ?? 'ok',
  }
}

// ── react-query hooks ─────────────────────────────────────────────────────────

export function useStartLintoBot(
  options?: UseMutationOptions<
    StartLintoBotResult,
    LintoApiError,
    StartLintoBotParams
  >
) {
  return useMutation<StartLintoBotResult, LintoApiError, StartLintoBotParams>({
    mutationFn: startLintoBot,
    ...options,
  })
}

export function useStopLintoBot(
  options?: UseMutationOptions<
    { status: string },
    LintoApiError,
    StopLintoBotParams
  >
) {
  return useMutation<{ status: string }, LintoApiError, StopLintoBotParams>({
    mutationFn: stopLintoBot,
    ...options,
  })
}

export function useLintoBotStatus(
  roomId: string | undefined,
  token: string | undefined,
  enabled: boolean
) {
  return useQuery<LintoBotStatus, LintoApiError>({
    queryKey: ['lintoBotStatus', roomId, token],
    queryFn: () => fetchLintoBotStatus(roomId as string, token as string),
    enabled: enabled && !!roomId,
    refetchInterval: enabled ? 3000 : false,
  })
}

/**
 * Fetches the quickMeeting transcriber profiles available to this room's
 * organization (CONTRACT.md → bot-profiles). Populates the profile dropdown.
 */
export function useLintoBotProfiles(
  roomId: string | undefined,
  token: string | undefined
) {
  return useQuery<LintoBotProfilesResult, LintoApiError>({
    queryKey: ['lintoBotProfiles', roomId, token],
    queryFn: () => fetchLintoBotProfiles(roomId as string, token as string),
    enabled: !!roomId && !!token,
    staleTime: 5 * 60 * 1000,
  })
}
