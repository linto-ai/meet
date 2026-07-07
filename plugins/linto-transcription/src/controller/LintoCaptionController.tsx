import { useEffect, useRef } from 'react'
import { useSnapshot } from 'valtio'
import { QueryClientProvider } from '@tanstack/react-query'
import { getHost } from '../hostRef'
import { queryClient } from '../queryClient'
import { getI18n } from '../i18n/setup'
import { lintoStore } from '../store/lintoStore'
import { useLintoBotSync } from '../hooks/useLintoBotSync'
import { useLintoLiveTranscript } from '../hooks/useLintoLiveTranscript'
import type { LintoCaption } from '../types/linto'
import type { NormalizedCaption } from '../hostTypes'
import {
  TRANSCRIPTION_BROADCAST_NS,
  isAnyActive,
  type TranscriptionActiveState,
} from './bannerState'
import { CC_DECORATION_ID, ccTakeover } from './ccDecoration'

/** Map one LinTO live caption to the host's source-agnostic bus shape. The index
 * is a stable-enough ordering key (the live list is append-mostly); the string
 * `locutor` is both the grouping key and the display name (no LiveKit participant). */
const toBusCaption = (c: LintoCaption, i: number): NormalizedCaption => ({
  id: `linto:${i}`,
  speaker: { key: c.locutor || '?', name: c.locutor || '?' },
  text: c.text ?? '',
  final: !c.partial,
  firstReceivedTime: i,
  lastReceivedTime: i,
})

// Bus-ownership priority. The native LiveKit source claims at priority 0; this
// controller claims at 10 so it OVERRIDES the native source while a LinTO bot
// runs, and native resumes automatically on release.
export const CAPTION_PRIORITY = 10

const BANNER_ID = 'linto.transcription'
// The banner text resolves through the plugin's OWN i18next (the `transcription-bot`
// ns the bundle registers at activate), so it follows the user's language.
const bannerText = (): string =>
  getI18n().t('banner.inProgress', {
    ns: 'transcription-bot',
    defaultValue: 'Transcription in progress',
  })
// CC-button badge label + popover text, same plugin-owned i18next as the banner.
const captionLabel = (): string =>
  getI18n().t('captions.label', {
    ns: 'transcription-bot',
    defaultValue: 'LinTO subtitles',
  })
const captionPopoverText = (): string =>
  getI18n().t('captions.showHere', {
    ns: 'transcription-bot',
    defaultValue: 'Show subtitles here',
  })

/**
 * Headless controller body — runs inside the plugin's own QueryClientProvider.
 * Three independent duties, all driven off shared/broadcast state so every client
 * behaves identically:
 *
 *  1. Caption bus: while a bot runs WITH a live descriptor, claim the bus, open
 *     the studio-api socket, map each partial/final into a NormalizedCaption and
 *     push it. Release + close the socket when the bot stops or on unmount.
 *  2. Ambient banner: show/hide the host banner from the broadcast room-metadata
 *     status so EVERY participant sees "transcription in progress", not just the
 *     starter (the "all participants" semantic of the old LintoBanner).
 *  3. CC-button takeover: while active, brand the generic host CC button (badge +
 *     live ring + owner-aware click) and pop a one-time "show subtitles here"
 *     nudge, again keyed off broadcast metadata so it reaches all participants.
 */
const ControllerBody = (): null => {
  const host = getHost()

  // Always-on hydration of lintoStore from bot-status (running/live/orgId).
  useLintoBotSync(true)
  const { running, live } = useSnapshot(lintoStore)

  // Duty 1 — mirror the LIVE TRANSCRIPT onto the caption bus. We consume the SAME
  // resilient source the panel shows (`useLintoLiveTranscript`: studio-api socket
  // with a bot-status polling fallback), so whatever the panel displays reaches the
  // overlay too — for EVERY participant, and even when the socket can't connect
  // (e.g. no LINTO_STUDIO_WS_URL). Claim while a bot runs; REPLACE the stream with
  // the current normalized list on each update; release on stop/unmount.
  const captions = useLintoLiveTranscript()
  const tokenRef = useRef<symbol | null>(null)
  useEffect(() => {
    if (!running || !live) {
      if (tokenRef.current) {
        host.captionBus.release(tokenRef.current)
        tokenRef.current = null
      }
      return
    }
    if (!tokenRef.current) {
      tokenRef.current = host.captionBus.claim(BANNER_ID, {
        priority: CAPTION_PRIORITY,
      })
    }
    return () => {
      if (tokenRef.current) {
        host.captionBus.release(tokenRef.current)
        tokenRef.current = null
      }
    }
  }, [host, running, live])
  useEffect(() => {
    const token = tokenRef.current
    if (!token) return
    host.captionBus.replace(token, captions.map(toBusCaption))
  }, [host, captions])

  // All-participants "transcription active" state, propagated FRONTEND-ONLY over
  // the generic framework peer-broadcast (host.useBroadcast → LiveKit publishData),
  // NOT a backend-written room-metadata key. Any client that locally knows a bot
  // runs publishes it; every client renders while ANY producer is active. This is
  // what lets the banner + CC decoration work with zero plugin-customized backend.
  const { publish, peers } = host.useBroadcast<TranscriptionActiveState>(
    TRANSCRIPTION_BROADCAST_NS
  )
  useEffect(() => {
    publish(running ? { active: true } : null)
  }, [publish, running])
  const active = isAnyActive(peers)

  // Duty 2 — ambient banner from the broadcast state (all participants).
  useEffect(() => {
    if (active) {
      host.banner.show(BANNER_ID, {
        text: bannerText(),
        icon: 'speech_to_text',
        tone: 'danger',
        testId: 'linto-banner',
      })
    } else {
      host.banner.hide(BANNER_ID)
    }
    return () => host.banner.hide(BANNER_ID)
  }, [host, active])

  // Duty 3 — CC-button takeover badge + one-time popover, driven off the SAME
  // broadcast metadata so it fires for EVERY participant (incl. already-connected
  // ones). While active, LinTO owns the caption feed: brand the generic host CC
  // button (owner-aware so a press toggles the overlay only, no native re-dispatch)
  // and nudge the user once per meeting to open it. Cleared on stop / unmount.
  const roomName = host.livekit.useRoomContext().name
  useEffect(() => {
    if (!active) {
      host.captionButton.clearDecoration(CC_DECORATION_ID)
      return
    }
    const { decoration, popover } = ccTakeover(
      captionLabel(),
      captionPopoverText(),
      roomName
    )
    host.captionButton.setDecoration(CC_DECORATION_ID, decoration)
    host.captionButton.popover(CC_DECORATION_ID, popover)
    return () => host.captionButton.clearDecoration(CC_DECORATION_ID)
  }, [host, active, roomName])

  return null
}

/**
 * The registered caption controller. Headless, but wrapped in the plugin's OWN
 * QueryClientProvider so its react-query hooks resolve against the bundled
 * client rather than the host's (which is never shared cross-bundle).
 */
export const LintoCaptionController = () => (
  <QueryClientProvider client={queryClient}>
    <ControllerBody />
  </QueryClientProvider>
)
