import type { HostApiConfig } from './hostTypes'

export const PLUGIN_ID = 'linto.transcription'
// Ids of the built-in Tools this plugin supersedes (kept in core, untouched).
export const TRANSCRIPT_TOOL_ID = 'recording.transcript'
export const SCREEN_RECORDING_TOOL_ID = 'recording.screen-recording'

/** Runtime gate: the plugin is active only when the deployment enables it. */
export const isEnabled = (config?: HostApiConfig): boolean =>
  !!config?.plugins?.[PLUGIN_ID]?.enabled

/**
 * The LinTO panel IS the live-transcription tool, so it always SUPERSEDES the
 * legacy "Transcrire" tool whenever enabled; the optional `hide_legacy_tools`
 * flag ADDITIONALLY masks the distinct screen-recording tool.
 */
export const replaces = (config?: HostApiConfig): string[] =>
  config?.plugins?.[PLUGIN_ID]?.hide_legacy_tools
    ? [TRANSCRIPT_TOOL_ID, SCREEN_RECORDING_TOOL_ID]
    : [TRANSCRIPT_TOOL_ID]
