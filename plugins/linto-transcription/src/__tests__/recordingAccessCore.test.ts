import { describe, expect, it } from 'vitest'
import {
  SCREEN_RECORDING,
  TRANSCRIPT,
  hasModePermission,
  isModeAvailable,
} from '../hooks/recordingAccessCore'
import type { HostConfig, HostRoomData } from '../hostTypes'

describe('isModeAvailable', () => {
  it('is false unless recording is enabled and the mode is offered', () => {
    expect(isModeAvailable(undefined, TRANSCRIPT)).toBe(false)
    expect(
      isModeAvailable({ recording: { is_enabled: false } }, TRANSCRIPT)
    ).toBe(false)
    expect(
      isModeAvailable(
        { recording: { is_enabled: true, available_modes: [] } },
        TRANSCRIPT
      )
    ).toBe(false)
    expect(
      isModeAvailable(
        { recording: { is_enabled: true, available_modes: ['transcript'] } },
        TRANSCRIPT
      )
    ).toBe(true)
  })
})

describe('hasModePermission', () => {
  const authConfig: HostConfig = {
    recording: {
      transcript_permission: 'authenticated',
      screen_recording_permission: 'admin_owner',
    },
  }

  it('authenticated permission grants any logged-in user', () => {
    expect(
      hasModePermission(authConfig, undefined, true, false, TRANSCRIPT)
    ).toBe(true)
    expect(
      hasModePermission(authConfig, undefined, false, false, TRANSCRIPT)
    ).toBe(false)
  })

  it('non-authenticated permission requires admin/owner', () => {
    expect(
      hasModePermission(authConfig, undefined, true, false, SCREEN_RECORDING)
    ).toBe(false)
    expect(
      hasModePermission(authConfig, undefined, true, true, SCREEN_RECORDING)
    ).toBe(true)
  })

  it('a room-level permission override wins over the config default', () => {
    const roomData: HostRoomData = {
      recording_permissions: { transcript_permission: 'admin_owner' },
    }
    // config says authenticated (logged-in ok) but the room override demands admin
    expect(
      hasModePermission(authConfig, roomData, true, false, TRANSCRIPT)
    ).toBe(false)
    expect(hasModePermission(authConfig, roomData, true, true, TRANSCRIPT)).toBe(
      true
    )
  })
})
