import type {
  HostCaptionDecoration,
  HostCaptionPopoverOptions,
} from '../hostTypes'

// The stable dedup id this bundle owns on the generic host CC-button surface.
export const CC_DECORATION_ID = 'linto'

/** The CC-button badge + one-time popover applied while LinTO owns the captions. */
export interface CcTakeover {
  decoration: HostCaptionDecoration
  popover: HostCaptionPopoverOptions
}

/**
 * Pure map: the generic-CC-button takeover to apply while a LinTO transcription is
 * active. `label`/`popoverText` are resolved by the caller through the plugin's
 * own i18next; `roomName` keys the once-per-meeting popover. Carries the only
 * "LinTO" concept in this seam — the host CC button itself stays product-agnostic.
 */
export const ccTakeover = (
  label: string,
  popoverText: string,
  roomName?: string
): CcTakeover => ({
  decoration: {
    live: true,
    badge: 'LinTO',
    tone: 'success',
    label,
    testId: 'cc-linto-live',
  },
  popover: {
    text: popoverText,
    once: 'per-meeting',
    roomId: roomName,
  },
})
