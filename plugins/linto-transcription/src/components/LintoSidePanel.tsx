import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useSnapshot } from 'valtio'
import { getHost } from '../hostRef'
import type { LintoApiError } from '../hostTypes'
import { lintoStore } from '../store/lintoStore'
import { useLintoConfig } from '../hooks/useLintoConfig'
import { useLintoBotSync } from '../hooks/useLintoBotSync'
import {
  useHasScreenRecordingAccess,
  useHasTranscriptNoAccess,
} from '../hooks/useRecordingAccess'
import { useRequestTranscription } from '../hooks/useRequestTranscription'
import {
  useLintoBotProfiles,
  useStartLintoBot,
  useStopLintoBot,
} from '../api/lintoBotApi'
import { LintoSettings } from './LintoSettings'
import { LiveTranscript } from './LiveTranscript'
import { checkboxLabel, vstack } from './ui'

// Suppress the cross-user bot-status sync from clobbering optimistic state for a
// short window after a local start/stop (the poll lags the mutation result).
const LOCAL_ACTION_GUARD_MS = 6000

/** Pull the machine code + human message out of an ApiError body without `any`. */
const parseApiError = (
  err: LintoApiError
): { code?: string; message?: string } => {
  const body = err.body
  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>
    return {
      code: typeof b.code === 'string' ? b.code : undefined,
      message: typeof b.error === 'string' ? b.error : undefined,
    }
  }
  return {}
}

export const LintoSidePanel = () => {
  const host = getHost()
  const { Button, Text } = host.primitives
  const { t } = useTranslation('transcription-bot', { keyPrefix: 'lintoBot' })
  // A ns-scoped resolver (no keyPrefix) for keys that are siblings of `lintoBot`
  // (e.g. `stopToast.*`); `t('stopToast.…')` would wrongly look under `lintoBot`.
  const { t: tNs } = useTranslation('transcription-bot')
  const { user } = host.useUser()

  const { enabled } = useLintoConfig()
  const { running, summary, record, selectedLanguage, selectedProfile, error } =
    useSnapshot(lintoStore)

  const apiRoomData = host.useRoomData()
  const roomId = apiRoomData?.livekit?.room
  const token = apiRoomData?.livekit?.token

  const { data: configData } = host.useConfig()
  const isAdminOrOwner = host.useIsAdminOrOwner()
  const requestTranscription = useRequestTranscription()

  // Cross-user hydration: keep the shared running/live state in sync for any
  // participant who opens the panel (even one who never clicked Start).
  useLintoBotSync(enabled)

  // Permission gating (mirrors the legacy recording machinery over host seams).
  const hasTranscriptNoAccess = useHasTranscriptNoAccess()
  const hasScreenRecordingAccess = useHasScreenRecordingAccess()

  // A participant without screen-recording rights must never start a recording —
  // force the add-on OFF so a forged config can't carry it.
  useEffect(() => {
    if (!hasScreenRecordingAccess && lintoStore.record) {
      lintoStore.record = false
    }
  }, [hasScreenRecordingAccess])

  // The empty state (no profile AND no default) is the only thing that blocks
  // starting — live transcription is otherwise always possible.
  const { data: profilesData } = useLintoBotProfiles(roomId, token)
  const noProfiles =
    !!profilesData &&
    profilesData.profiles.length === 0 &&
    !profilesData.hasDefault

  const { mutateAsync: startLintoBot, isPending: isPendingToStart } =
    useStartLintoBot({
      onSuccess: (result) => {
        lintoStore.running = true
        lintoStore.sessionId = result.sessionId
        lintoStore.orgId = result.orgId
        lintoStore.live = result.live
        lintoStore.startedByMe = true
        lintoStore.error = undefined
      },
      onError: (err) => {
        const { code, message } = parseApiError(err)
        lintoStore.error =
          code === 'no_quickmeeting_profile'
            ? t('errors.noProfile')
            : (message ?? t('errors.generic'))
      },
    })
  const { mutateAsync: stopLintoBot, isPending: isPendingToStop } =
    useStopLintoBot({
      onSuccess: () => {
        lintoStore.running = false
        lintoStore.sessionId = undefined
        lintoStore.orgId = undefined
        lintoStore.live = undefined
        lintoStore.userId = undefined
        // `startedByMe` is intentionally NOT reset (parity with recordingStore).
      },
    })

  const handleStart = async () => {
    if (!roomId || !token) {
      console.warn('LinTO bot: missing room id or token')
      return
    }
    // Clear any previous error before retrying.
    lintoStore.error = undefined
    lintoStore.localActionUntil = Date.now() + LOCAL_ACTION_GUARD_MS
    try {
      await startLintoBot({
        roomId,
        token,
        config: {
          ...(selectedLanguage && { language: selectedLanguage }),
          ...(selectedProfile && { asrProfileId: selectedProfile }),
          summary,
          record: hasScreenRecordingAccess ? record : false,
          translations: [...lintoStore.selectedTranslations],
        },
      })
    } catch (err) {
      // The error message is surfaced via the store (onError); keep a console
      // trace for debugging.
      console.error('Failed to start LinTO bot:', err)
    }
  }

  const handleStop = async () => {
    if (!roomId || !token) {
      console.warn('LinTO bot: missing room id or token')
      return
    }
    // Snapshot the summary intent BEFORE stopping — the toast only fires when a
    // summary email is actually on its way.
    const summaryWasOn = lintoStore.summary
    lintoStore.localActionUntil = Date.now() + LOCAL_ACTION_GUARD_MS
    try {
      await stopLintoBot({ roomId, token })
      if (summaryWasOn) {
        // Personalize like the legacy ToastLintoSummary: address the summary
        // email to my own address when I started the run, else the generic
        // "sent to the organizer" wording.
        const email = user?.email
        const message =
          lintoStore.startedByMe && email
            ? tNs('stopToast.ownEmail', { email })
            : tNs('stopToast.generic')
        host.notify(message)
      }
    } catch (err) {
      console.error('Failed to stop LinTO bot:', err)
    }
  }

  const handleRequestTranscription = async () => {
    await requestTranscription()
  }

  if (!enabled) {
    return (
      <div
        data-testid="linto-panel"
        style={{
          display: 'flex',
          padding: '0 1.5rem',
          flexGrow: 1,
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text variant="note" centered>
          {t('notAvailable')}
        </Text>
      </div>
    )
  }

  // No transcription rights AND no bot running yet → full NoAccess takeover
  // (calque TranscriptSidePanel). When a bot is already running, a viewer
  // without rights still sees the live transcript below (read-only).
  if (!running && hasTranscriptNoAccess) {
    const AccessGate = host.accessGate
    return (
      <div
        data-testid="linto-no-access"
        style={{
          display: 'flex',
          flexGrow: 1,
          width: '100%',
          flexDirection: 'column',
        }}
      >
        <AccessGate
          i18nKeyPrefix="transcript"
          i18nKey="notAdminOrOwner"
          helpArticle={configData?.support?.help_article_transcript}
          imagePath="/assets/intro-slider/3.png"
          handleRequest={handleRequestTranscription}
          isActive={running}
        />
      </div>
    )
  }

  // Has the right to start/configure the bot (false → read-only viewer).
  const canControl = !hasTranscriptNoAccess
  // Only the starter or a room admin/owner may stop a shared run.
  const canStop = running && (lintoStore.startedByMe || !!isAdminOrOwner)
  const controlsDisabled = isPendingToStart

  return (
    <div
      data-testid="linto-panel"
      style={{
        display: 'flex',
        overflowY: 'scroll',
        padding: '0 1.5rem',
        flexGrow: 1,
        flexDirection: 'column',
        alignItems: 'center',
      }}
    >
      <div
        style={{
          ...vstack('0'),
          alignItems: 'flex-start',
          marginBottom: '0.9375rem',
        }}
      >
        <Text as="h1" variant="h1" margin="sm" fullWidth>
          {t('heading')}
        </Text>
        <Text variant="body" fullWidth>
          {t('body')}
        </Text>
      </div>

      {canControl && !running && (
        <>
          <LintoSettings isDisabled={controlsDisabled} />

          <div style={{ ...vstack('0.5rem'), marginBottom: '1.25rem' }}>
            <label data-testid="linto-mode-summary" style={checkboxLabel}>
              <input
                type="checkbox"
                checked={summary}
                disabled={controlsDisabled}
                onChange={(e) => {
                  lintoStore.summary = e.target.checked
                }}
              />
              <Text variant="sm">{t('options.summary')}</Text>
            </label>
            <Text variant="xsNote" style={{ paddingLeft: '1.625rem' }}>
              {t('options.summaryHelp')}
            </Text>
            {hasScreenRecordingAccess && (
              <label data-testid="linto-mode-record" style={checkboxLabel}>
                <input
                  type="checkbox"
                  checked={record}
                  disabled={controlsDisabled}
                  onChange={(e) => {
                    lintoStore.record = e.target.checked
                  }}
                />
                <Text variant="sm">{t('options.record')}</Text>
              </label>
            )}
          </div>
        </>
      )}

      {error && (
        <div
          data-testid="linto-error"
          role="alert"
          style={{
            width: '100%',
            marginBottom: '0.75rem',
            padding: '0.625rem 0.75rem',
            borderRadius: '4px',
            border: '1px solid var(--colors-danger, #d64d00)',
            backgroundColor: 'var(--colors-danger-subtle, #ffe9e6)',
          }}
        >
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'start' }}>
            <Text variant="sm" aria-hidden="true">
              ⚠
            </Text>
            <div style={{ ...vstack('0.375rem'), width: '100%' }}>
              <Text
                variant="warning"
                style={{ color: 'var(--colors-danger, #d64d00)' }}
              >
                {error}
              </Text>
              <Button
                variant="text"
                size="sm"
                data-testid="linto-error-retry"
                onPress={handleStart}
                isDisabled={isPendingToStart || !roomId || noProfiles}
              >
                {t('errors.retry')}
              </Button>
            </div>
          </div>
        </div>
      )}

      <div style={{ width: '100%', marginBottom: '1.5rem' }}>
        {running
          ? canStop && (
              <Button
                variant="tertiary"
                fullWidth
                data-testid="linto-stop"
                onPress={handleStop}
                isDisabled={isPendingToStop}
              >
                {t('stop')}
              </Button>
            )
          : canControl && (
              <Button
                variant="primary"
                fullWidth
                data-testid="linto-start"
                onPress={handleStart}
                isDisabled={isPendingToStart || !roomId || noProfiles}
              >
                {t('start')}
              </Button>
            )}
      </div>

      {running && <LiveTranscript />}
    </div>
  )
}
