import { describe, it, expect } from 'vitest'
import { isAnyActive } from '../controller/bannerState'

describe('isAnyActive', () => {
  it('is true when ANY producer signals active', () => {
    expect(isAnyActive({ a: { active: true } })).toBe(true)
    expect(isAnyActive({ a: { active: false }, b: { active: true } })).toBe(true)
  })

  it('is false when no producer is active or there are no producers', () => {
    expect(isAnyActive({})).toBe(false)
    expect(isAnyActive({ a: { active: false } })).toBe(false)
    expect(isAnyActive({ a: { active: false }, b: { active: false } })).toBe(
      false
    )
  })
})
