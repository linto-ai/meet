import { getHost } from '../hostRef'
import {
  SCREEN_RECORDING,
  TRANSCRIPT,
  hasModePermission,
  isModeAvailable,
} from './recordingAccessCore'

// Recording-permission gating over host seams (useConfig / useRoomData / useUser
// / useIsAdminOrOwner). The pure logic lives in `recordingAccessCore` (unit
// tested); these hooks only bind it to the live host state.

const useAccess = (mode: string) => {
  const host = getHost()
  const { data: config } = host.useConfig()
  const roomData = host.useRoomData()
  const { isLoggedIn } = host.useUser()
  const isAdminOrOwner = host.useIsAdminOrOwner()
  return {
    isFeatureAvailable: isModeAvailable(config, mode),
    hasPermission: hasModePermission(
      config,
      roomData,
      !!isLoggedIn,
      !!isAdminOrOwner,
      mode
    ),
  }
}

/** The user may configure/start the bot only if they are NOT feature-blocked. */
export const useHasTranscriptNoAccess = (): boolean => {
  const { isFeatureAvailable, hasPermission } = useAccess(TRANSCRIPT)
  return isFeatureAvailable && !hasPermission
}

/** The screen-recording add-on is offered only when the user may record. */
export const useHasScreenRecordingAccess = (): boolean => {
  const { isFeatureAvailable, hasPermission } = useAccess(SCREEN_RECORDING)
  return isFeatureAvailable && hasPermission
}
