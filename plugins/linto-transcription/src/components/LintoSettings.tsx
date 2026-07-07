import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSnapshot } from 'valtio'
import { getHost } from '../hostRef'
import { lintoStore } from '../store/lintoStore'
import { useLintoBotProfiles } from '../api/lintoBotApi'
import { languageLabel } from '../utils/languageLabel'
import { checkboxLabel, fieldStyle, fullWidth, vstack } from './ui'

// Source ASR language. The backend provides a default, so "auto" is non-blocking.
const LANGUAGE_OPTIONS = ['', 'fr', 'en']

// Baseline translation targets, always offered; merged with the chosen profile's
// advertised `translations` when available.
const BASE_TRANSLATION_LANGS = ['fr', 'en', 'de', 'es']

interface LintoSettingsProps {
  isDisabled?: boolean
}

export const LintoSettings = ({ isDisabled }: LintoSettingsProps) => {
  const { Text } = getHost().primitives
  const { t, i18n } = useTranslation('transcription-bot', {
    keyPrefix: 'lintoBot.settings',
  })
  const locale = i18n.language
  const { selectedLanguage, selectedProfile, selectedTranslations } =
    useSnapshot(lintoStore)

  const apiRoomData = getHost().useRoomData()
  const roomId = apiRoomData?.livekit?.room
  const token = apiRoomData?.livekit?.token
  const { data, isLoading } = useLintoBotProfiles(roomId, token)

  const profiles = useMemo(() => data?.profiles ?? [], [data])
  const hasDefault = data?.hasDefault ?? false
  // Empty state: the org has no profile and no default → nothing selectable.
  const noProfiles = !isLoading && profiles.length === 0 && !hasDefault
  // Exactly one profile → used silently, no dropdown.
  const singleProfile = profiles.length === 1
  // Only offer a real choice when there are at least two profiles.
  const showProfileSelect = profiles.length >= 2

  // The profile bounding the translation targets: the explicit pick, or the
  // single silent profile when there is exactly one.
  const effectiveProfile = useMemo(() => {
    if (singleProfile) return profiles[0]
    return profiles.find((p) => p.id === selectedProfile)
  }, [singleProfile, profiles, selectedProfile])

  // Bound the translation multi-select to the chosen profile's targets when it
  // advertises any; otherwise fall back to the baseline set.
  const translationLangs = useMemo(() => {
    const fromProfile = effectiveProfile?.translations ?? []
    const merged = fromProfile.length > 0 ? fromProfile : BASE_TRANSLATION_LANGS
    return Array.from(new Set(merged))
  }, [effectiveProfile])

  const toggleTranslation = (lang: string, selected: boolean) => {
    const current = lintoStore.selectedTranslations
    if (selected) {
      if (!current.includes(lang))
        lintoStore.selectedTranslations = [...current, lang]
    } else {
      lintoStore.selectedTranslations = current.filter((l) => l !== lang)
    }
  }

  // Searchable picker: bare 2-letter codes are cryptic and the list can reach
  // ~25 targets, so we show full localized names and filter by typed text
  // (matching either the name or the code). Sorted by name for scannability.
  const [query, setQuery] = useState('')
  const sortedLangs = useMemo(
    () =>
      [...translationLangs].sort((a, b) =>
        languageLabel(a, locale).localeCompare(languageLabel(b, locale))
      ),
    [translationLangs, locale]
  )
  const filteredLangs = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return sortedLangs
    return sortedLangs.filter(
      (lang) =>
        lang.toLowerCase().includes(q) ||
        languageLabel(lang, locale).toLowerCase().includes(q)
    )
  }, [sortedLangs, query, locale])
  // Selected chips: keep them visible even if filtered out of the list below.
  const selectedChips = useMemo(
    () => sortedLangs.filter((lang) => selectedTranslations.includes(lang)),
    [sortedLangs, selectedTranslations]
  )

  return (
    <div style={{ ...vstack('0.75rem'), marginBottom: '1.25rem' }}>
      <label style={fullWidth}>
        <Text variant="sm">{t('language')}</Text>
        <select
          data-testid="linto-language"
          style={fieldStyle}
          disabled={isDisabled}
          value={selectedLanguage ?? ''}
          onChange={(e) => {
            lintoStore.selectedLanguage = e.target.value || undefined
          }}
        >
          {LANGUAGE_OPTIONS.map((lang) => (
            <option key={lang || 'auto'} value={lang}>
              {lang ? lang.toUpperCase() : t('languageAuto')}
            </option>
          ))}
        </select>
      </label>

      {isLoading ? (
        <div style={fullWidth}>
          <Text variant="sm">{t('asrProfile')}</Text>
          <div className="ltp-skeleton" aria-hidden="true" />
        </div>
      ) : noProfiles ? (
        <div
          data-testid="linto-no-profile"
          style={fullWidth}
          role="group"
          aria-label={t('asrProfile')}
        >
          <Text variant="sm">{t('asrProfile')}</Text>
          <select
            data-testid="linto-asr-profile"
            style={fieldStyle}
            disabled
            value=""
          >
            <option value="">{t('asrProfileEmpty')}</option>
          </select>
          <Text variant="smNote" style={{ marginTop: '0.25rem' }}>
            {t('asrProfileAdminNote')}
          </Text>
        </div>
      ) : (
        showProfileSelect && (
          <label style={fullWidth}>
            <Text variant="sm">{t('asrProfile')}</Text>
            <select
              data-testid="linto-asr-profile"
              style={fieldStyle}
              disabled={isDisabled}
              value={selectedProfile ?? ''}
              onChange={(e) => {
                lintoStore.selectedProfile = e.target.value || undefined
                // Drop translations no longer offered by the newly chosen profile.
                const next = profiles.find((p) => p.id === e.target.value)
                const allowed = next?.translations ?? []
                if (allowed.length > 0) {
                  lintoStore.selectedTranslations =
                    lintoStore.selectedTranslations.filter((l) =>
                      allowed.includes(l)
                    )
                }
              }}
            >
              <option value="">{t('asrProfileAuto')}</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )
      )}

      {!noProfiles && (
        <div
          data-testid="linto-target-langs"
          style={fullWidth}
          role="group"
          aria-label={t('translations')}
        >
          <Text variant="sm">{t('translations')}</Text>

          {/* Selected languages as removable chips — stay visible even when
              filtered out of the list below. */}
          {selectedChips.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.375rem',
                marginTop: '0.375rem',
              }}
            >
              {selectedChips.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  className="ltp-chip"
                  data-testid={`linto-target-chip-${lang}`}
                  aria-label={t('translationsRemove', {
                    lang: languageLabel(lang, locale),
                  })}
                  disabled={isDisabled}
                  onClick={() => toggleTranslation(lang, false)}
                >
                  {languageLabel(lang, locale)}
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          )}

          {/* Type-to-filter search over the full localized names. */}
          <input
            type="text"
            data-testid="linto-target-search"
            style={{ ...fieldStyle, marginTop: '0.375rem' }}
            placeholder={t('translationsSearch')}
            value={query}
            disabled={isDisabled}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t('translationsSearch')}
          />

          {/* Scrollable checkbox list — caps the height so 25 targets never
              push the Start button off-screen. */}
          <div
            style={{
              marginTop: '0.375rem',
              maxHeight: '11rem',
              overflowY: 'auto',
              border: '1px solid var(--colors-control-border, #888)',
              borderRadius: '4px',
              padding: '0.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            {filteredLangs.length === 0 ? (
              <Text variant="smNote">{t('translationsNone')}</Text>
            ) : (
              filteredLangs.map((lang) => (
                <span key={lang} data-testid={`linto-target-lang-${lang}`}>
                  <label style={checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={selectedTranslations.includes(lang)}
                      disabled={isDisabled}
                      onChange={(e) => toggleTranslation(lang, e.target.checked)}
                    />
                    <Text variant="sm">{languageLabel(lang, locale)}</Text>
                  </label>
                </span>
              ))
            )}
          </div>

          {selectedChips.length > 0 && (
            <Text variant="smNote" style={{ marginTop: '0.25rem' }}>
              {t('translationsCount', { count: selectedChips.length })}
            </Text>
          )}
        </div>
      )}
    </div>
  )
}
