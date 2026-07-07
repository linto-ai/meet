import { useEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'
import { io, Socket } from 'socket.io-client'
import { getHost } from '../hostRef'
import { useLintoBotStatus } from '../api/lintoBotApi'
import { lintoStore } from '../store/lintoStore'
import { LintoCaption } from '../types/linto'

// Shape of the transcription/translation payloads pushed by studio-api over
// socket.io. We only depend on a tolerant subset (mirrors Session-API
// closedCaptions items) — anything else is ignored.
interface WireTranscription {
  text?: string
  locutor?: string
  speaker?: string
  translations?: Record<string, string>
  // studio-api's `translation` event carries the target language under
  // `targetLang` (see SessionLiveNG.onTranslation) — NOT `lang`/`lng`. Reading
  // the wrong key silently dropped every translation. Keep the legacy aliases as
  // a tolerant fallback for other providers/versions.
  targetLang?: string
  lang?: string
  lng?: string
}

const localeOf = (t: WireTranscription): string => t.locutor ?? t.speaker ?? '?'

/**
 * Live-transcript source for the LinTO panel.
 *
 * When the bot runs WITH a `live` descriptor (transcribe_live), we connect a
 * socket.io client to studio-api and merge `partial` / `final` / `translation`
 * events into a caption list (one in-flight partial per locutor at the tail).
 *
 * FALLBACK: with no descriptor (deferred-only) or when the socket can't connect,
 * we keep polling the backend `bot-status` endpoint for finalized captions.
 */
export const useLintoLiveTranscript = (): LintoCaption[] => {
  const { running, live, orgId } = useSnapshot(lintoStore)
  const apiRoomData = getHost().useRoomData()
  const roomId = apiRoomData?.livekit?.room
  const token = apiRoomData?.livekit?.token

  const [connected, setConnected] = useState(false)
  const [socketCaptions, setSocketCaptions] = useState<LintoCaption[]>([])

  // Finalized turns (ordered) + at most one in-flight partial per locutor.
  const stateRef = useRef<{
    finals: LintoCaption[]
    partials: Map<string, LintoCaption>
  }>({ finals: [], partials: new Map() })

  // Poll bot-status finals whenever we don't have a live socket feeding us.
  const usePolling = running && (!live || !connected)
  const { data: pollData } = useLintoBotStatus(roomId, token, usePolling)

  useEffect(() => {
    if (!running || !live) {
      setConnected(false)
      setSocketCaptions([])
      stateRef.current = { finals: [], partials: new Map() }
      return
    }

    const recompute = () => {
      const { finals, partials } = stateRef.current
      setSocketCaptions([...finals, ...partials.values()])
    }

    const upsertPartial = (tx: WireTranscription) => {
      const locutor = localeOf(tx)
      stateRef.current.partials.set(locutor, {
        text: tx.text ?? '',
        locutor,
        translations: tx.translations,
        partial: true,
      })
      recompute()
    }

    const appendFinal = (tx: WireTranscription) => {
      const locutor = localeOf(tx)
      stateRef.current.partials.delete(locutor)
      stateRef.current.finals.push({
        text: tx.text ?? '',
        locutor,
        translations: tx.translations,
        partial: false,
      })
      recompute()
    }

    const enrichTranslation = (tx: WireTranscription) => {
      const locutor = localeOf(tx)
      const lang = tx.targetLang ?? tx.lang ?? tx.lng
      // Translation may carry a full record, or a single { lang, text }.
      const patch: Record<string, string> = { ...tx.translations }
      if (lang && tx.text) patch[lang] = tx.text
      if (Object.keys(patch).length === 0) return
      // Prefer the latest final for this locutor; else the in-flight partial.
      const { finals, partials } = stateRef.current
      for (let i = finals.length - 1; i >= 0; i--) {
        if (finals[i].locutor === locutor) {
          finals[i] = {
            ...finals[i],
            translations: { ...finals[i].translations, ...patch },
          }
          recompute()
          return
        }
      }
      const partial = partials.get(locutor)
      if (partial) {
        partials.set(locutor, {
          ...partial,
          translations: { ...partial.translations, ...patch },
        })
        recompute()
      }
    }

    const socket: Socket = io(live.wsUrl, {
      // studio-api's connection middleware (isAuthenticateSocket) authenticates a
      // public viewer from `auth.token`; join_room also accepts publicToken as a
      // fallback. Send the publicSessionToken under both keys.
      auth: { token: live.publicToken, publicToken: live.publicToken },
      query: { publicToken: live.publicToken },
      transports: ['websocket', 'polling'],
    })

    socket.on('connect', () => {
      setConnected(true)
      if (orgId) socket.emit('watch_organization_session', orgId)
      // studio-api emits partial/final/translation to the CHANNEL room
      // "<sessionId>/<channelIndex>" (BrokerClient/MqttEventsDelivery) — the Studio
      // frontend joins exactly that. Joining the bare sessionId receives nothing.
      socket.emit('join_room', `${live.sessionId}/${live.channelIndex}`)
    })
    socket.on('disconnect', () => setConnected(false))
    socket.on('connect_error', () => setConnected(false))

    socket.on('partial', upsertPartial)
    socket.on('final', appendFinal)
    socket.on('translation', enrichTranslation)

    return () => {
      socket.off('partial', upsertPartial)
      socket.off('final', appendFinal)
      socket.off('translation', enrichTranslation)
      socket.disconnect()
      setConnected(false)
    }
  }, [running, live, orgId])

  const pollCaptions = pollData?.captions

  return useMemo(
    () => (connected ? socketCaptions : (pollCaptions ?? [])),
    [connected, socketCaptions, pollCaptions]
  )
}
