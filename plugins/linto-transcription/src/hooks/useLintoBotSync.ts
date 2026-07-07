import { useEffect } from 'react'
import { getHost } from '../hostRef'
import { useLintoBotStatus } from '../api/lintoBotApi'
import { lintoStore } from '../store/lintoStore'

/**
 * Cross-user hydration of the LinTO panel / controller.
 *
 * Unlike the poll inside `useLintoLiveTranscript` (gated on `running`), this
 * query is ALWAYS active while the caller is mounted (model: useLintoBotProfiles)
 * so a participant who opens the panel — even one who never clicked Start — picks
 * up the shared running state + live descriptor and starts receiving captions.
 *
 * The effect mirrors bot-status into `lintoStore`, but a `localActionUntil` guard
 * makes it back off right after a local start/stop so a stale in-flight poll
 * cannot clobber the optimistic state (the start/stop onSuccess is authoritative
 * during that window).
 */
export const useLintoBotSync = (active: boolean) => {
  const host = getHost()
  const apiRoomData = host.useRoomData()
  const roomId = apiRoomData?.livekit?.room
  const token = apiRoomData?.livekit?.token
  const { user } = host.useUser()
  const currentUserId = user?.id

  const { data } = useLintoBotStatus(
    roomId,
    token,
    active && !!roomId && !!token
  )

  useEffect(() => {
    if (!active || !data) return
    // Respect a recent local start/stop: do not overwrite optimistic state.
    if (Date.now() < lintoStore.localActionUntil) return

    if (data.status === 'running') {
      if (!lintoStore.running) lintoStore.running = true
      if (data.live) lintoStore.live = data.live
      if (data.orgId) lintoStore.orgId = data.orgId
      if (data.sessionId) lintoStore.sessionId = data.sessionId
      if (data.userId) {
        lintoStore.userId = data.userId
        // Never downgrade a locally-set `startedByMe`; only promote on a match.
        if (currentUserId && data.userId === currentUserId) {
          lintoStore.startedByMe = true
        }
      }
    } else if (lintoStore.running) {
      lintoStore.running = false
      lintoStore.live = undefined
      lintoStore.sessionId = undefined
      lintoStore.orgId = undefined
      lintoStore.userId = undefined
    }
  }, [active, data, currentUserId])
}
