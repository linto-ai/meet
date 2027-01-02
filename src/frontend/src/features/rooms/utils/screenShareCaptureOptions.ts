import { type ScreenShareCaptureOptions } from 'livekit-client'

/** Keeps the meeting itself out of the shared sound: no one hears their own voice. */
export const screenShareCaptureOptions: ScreenShareCaptureOptions = {
  audio: { restrictOwnAudio: true },
  selfBrowserSurface: 'include',
}
