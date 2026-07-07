import type { HostConfig, HostRoomData } from '../hostTypes'

// Pure recording-permission logic reproduced from the host seams. Kept free of
// React/host imports so it is unit-tested in isolation. The core host hook ALSO
// factors in a PostHog feature flag + analytics-enabled state; those are not on
// the narrow ABI. In the LinTO deployment analytics is disabled, so the core
// `isFeatureAvailable` reduces to "the recording mode is enabled in config" —
// which is exactly what `isModeAvailable` computes here.

export const TRANSCRIPT = 'transcript'
export const SCREEN_RECORDING = 'screen_recording'
const AUTHENTICATED = 'authenticated'

/** The mode is available when recording is enabled and this mode is offered. */
export const isModeAvailable = (
  config: HostConfig | undefined,
  mode: string
): boolean =>
  !!config?.recording?.is_enabled &&
  !!config?.recording?.available_modes?.includes(mode)

/**
 * Whether the user is allowed to use `mode`: a room-level permission override
 * wins over the deployment default; `authenticated` grants any logged-in user,
 * otherwise only a room admin/owner qualifies.
 */
export const hasModePermission = (
  config: HostConfig | undefined,
  roomData: HostRoomData | undefined,
  isLoggedIn: boolean,
  isAdminOrOwner: boolean,
  mode: string
): boolean => {
  const permissionLevel =
    mode === SCREEN_RECORDING
      ? (roomData?.recording_permissions?.screen_recording_permission ??
        config?.recording?.screen_recording_permission)
      : (roomData?.recording_permissions?.transcript_permission ??
        config?.recording?.transcript_permission)

  return permissionLevel === AUTHENTICATED ? isLoggedIn : isAdminOrOwner
}
