import { describe, expect, it } from 'vitest'
import {
  PLUGIN_ID,
  SCREEN_RECORDING_TOOL_ID,
  TRANSCRIPT_TOOL_ID,
  isEnabled,
  replaces,
} from '../gates'

describe('isEnabled', () => {
  it('is false without config or plugin slice', () => {
    expect(isEnabled()).toBe(false)
    expect(isEnabled({})).toBe(false)
    expect(isEnabled({ plugins: {} })).toBe(false)
    expect(isEnabled({ plugins: { [PLUGIN_ID]: {} } })).toBe(false)
  })

  it('is true only when the plugin slice sets enabled', () => {
    expect(isEnabled({ plugins: { [PLUGIN_ID]: { enabled: true } } })).toBe(true)
    expect(isEnabled({ plugins: { [PLUGIN_ID]: { enabled: false } } })).toBe(
      false
    )
  })
})

describe('replaces', () => {
  it('always supersedes the legacy transcript tool', () => {
    expect(replaces()).toEqual([TRANSCRIPT_TOOL_ID])
    expect(replaces({ plugins: { [PLUGIN_ID]: { enabled: true } } })).toEqual([
      TRANSCRIPT_TOOL_ID,
    ])
  })

  it('also masks screen-recording when hide_legacy_tools is set', () => {
    expect(
      replaces({ plugins: { [PLUGIN_ID]: { hide_legacy_tools: true } } })
    ).toEqual([TRANSCRIPT_TOOL_ID, SCREEN_RECORDING_TOOL_ID])
  })
})
