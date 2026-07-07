import { describe, it, expect } from 'vitest'
import {
  LintoBusFeeder,
  locutorOf,
  toNormalizedCaption,
  type WireCaption,
} from '../controller/captionMapping'
import type { NormalizedCaption } from '../hostTypes'

describe('locutorOf', () => {
  it('prefers locutor, then speaker, then "?"', () => {
    expect(locutorOf({ locutor: 'Alice', speaker: 'x' })).toBe('Alice')
    expect(locutorOf({ speaker: 'Bob' })).toBe('Bob')
    expect(locutorOf({})).toBe('?')
  })
})

describe('toNormalizedCaption', () => {
  it('maps locutor(string) to BOTH speaker.key and speaker.name', () => {
    const cap = toNormalizedCaption(
      { locutor: 'spk1', text: 'hello' },
      'id-1',
      true,
      100,
      200
    )
    expect(cap).toEqual<NormalizedCaption>({
      id: 'id-1',
      speaker: { key: 'spk1', name: 'spk1' },
      text: 'hello',
      final: true,
      firstReceivedTime: 100,
      lastReceivedTime: 200,
    })
  })

  it('defaults missing text to empty string', () => {
    expect(toNormalizedCaption({ locutor: 'a' }, 'i', false, 1, 1).text).toBe('')
  })
})

describe('LintoBusFeeder', () => {
  const collect = () => {
    const pushed: NormalizedCaption[] = []
    let clock = 0
    const feeder = new LintoBusFeeder(
      (caps) => pushed.push(...caps),
      () => ++clock
    )
    return { pushed, feeder }
  }

  it('keeps ONE stable id across a partial then its final (in-place upgrade)', () => {
    const { pushed, feeder } = collect()
    feeder.onPartial({ locutor: 'A', text: 'he' })
    feeder.onPartial({ locutor: 'A', text: 'hello' })
    feeder.onFinal({ locutor: 'A', text: 'hello world' })

    expect(pushed.map((c) => c.id)).toEqual([
      'linto:A:0',
      'linto:A:0',
      'linto:A:0',
    ])
    expect(pushed.map((c) => c.final)).toEqual([false, false, true])
    expect(pushed.at(-1)!.text).toBe('hello world')
  })

  it('advances the id for the SAME locutor after a final', () => {
    const { pushed, feeder } = collect()
    feeder.onFinal({ locutor: 'A', text: 'one' })
    feeder.onPartial({ locutor: 'A', text: 'tw' })
    feeder.onFinal({ locutor: 'A', text: 'two' })

    expect(pushed.map((c) => c.id)).toEqual([
      'linto:A:0',
      'linto:A:1',
      'linto:A:1',
    ])
  })

  it('tracks per-locutor sequences independently', () => {
    const { pushed, feeder } = collect()
    feeder.onPartial({ locutor: 'A', text: 'a' })
    feeder.onPartial({ locutor: 'B', text: 'b' })
    feeder.onFinal({ locutor: 'A', text: 'a!' })
    feeder.onPartial({ locutor: 'A', text: 'a2' })

    expect(pushed.map((c) => `${c.speaker.key}#${c.id}`)).toEqual([
      'A#linto:A:0',
      'B#linto:B:0',
      'A#linto:A:0',
      'A#linto:A:1',
    ])
  })

  it('pins firstReceivedTime to the turn start and moves lastReceivedTime', () => {
    const { pushed, feeder } = collect()
    feeder.onPartial({ locutor: 'A', text: 'a' }) // clock -> 1
    feeder.onFinal({ locutor: 'A', text: 'ab' }) // clock -> 2
    const [partial, final] = pushed
    expect(partial.firstReceivedTime).toBe(1)
    expect(final.firstReceivedTime).toBe(1)
    expect(final.lastReceivedTime).toBe(2)
  })

  it('falls back to "?" when the payload carries no speaker', () => {
    const { pushed, feeder } = collect()
    feeder.onPartial({ text: 'anon' } as WireCaption)
    expect(pushed[0].speaker.key).toBe('?')
    expect(pushed[0].id).toBe('linto:?:0')
  })
})
