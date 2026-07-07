import { getHost } from '../hostRef'

export interface LintoBotFeatureConfig {
  enabled: boolean
  // When true, the legacy transcription/recording tools are hidden in favor of
  // the unified LinTO panel (set via tools/meet.yaml → LINTO_HIDE_LEGACY_TOOLS).
  hideLegacyTools: boolean
}

/**
 * Reads the `plugins['linto.transcription']` block from the runtime ConfigView
 * (via the host seam), defaulting to disabled when the backend doesn't advertise
 * the feature.
 */
export const useLintoConfig = (): LintoBotFeatureConfig => {
  const block = getHost().usePluginConfig('linto.transcription')
  return {
    enabled: block?.enabled ?? false,
    hideLegacyTools: block?.hide_legacy_tools ?? false,
  }
}
