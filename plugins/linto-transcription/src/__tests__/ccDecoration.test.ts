import { describe, it, expect } from 'vitest'
import { CC_DECORATION_ID, ccTakeover } from '../controller/ccDecoration'

describe('ccTakeover', () => {
  it('maps to the LinTO CC-button takeover decoration', () => {
    const { decoration } = ccTakeover('Sous-titres LinTO', 'Afficher ici', 'room-42')
    expect(decoration).toEqual({
      live: true,
      badge: 'LinTO',
      tone: 'success',
      label: 'Sous-titres LinTO',
      testId: 'cc-linto-live',
    })
  })

  it('keys the once-per-meeting popover by the room name and carries the i18n text', () => {
    const { popover } = ccTakeover('label', 'Afficher les sous-titres ici', 'room-42')
    expect(popover).toEqual({
      text: 'Afficher les sous-titres ici',
      once: 'per-meeting',
      roomId: 'room-42',
    })
  })

  it('tolerates an unknown room name (popover falls back to non-keyed)', () => {
    const { popover } = ccTakeover('label', 'text', undefined)
    expect(popover.roomId).toBeUndefined()
    expect(popover.once).toBe('per-meeting')
  })

  it('owns a stable decoration id', () => {
    expect(CC_DECORATION_ID).toBe('linto')
  })
})
