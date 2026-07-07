// i18n for the LinTO transcription bundle.
//
// react-i18next / i18next are BUNDLED into the plugin (NOT externalized to a host
// global — only React/valtio/livekit are shared). So the plugin owns its OWN
// i18next instance: the panel subtree is wrapped in `<I18nextProvider i18n={…}>`
// (see components/PanelRoot) and every `useTranslation` inside resolves against
// THIS instance rather than the host's.
//
// The instance mirrors the host detection (localStorage key `i18nextLng` +
// navigator, same supportedLngs / fallback), so the plugin renders in the same
// language the user picked in the host without any cross-instance wiring.
//
// In ADDITION, `registerHostBundle` pushes the same resources into the HOST
// i18next via the `host.i18n.addResourceBundle` seam — so host-side consumers of
// the `transcription-bot` namespace (and the ambient banner text the controller
// hands to `host.banner`) resolve once the core copy is gone (PR-D last unit).
import i18next, {
  type i18n as I18nInstance,
  type Resource,
} from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import type { LintoHost } from '../hostTypes'
import de from './locales/de.json'
import en from './locales/en.json'
import fr from './locales/fr.json'
import nl from './locales/nl.json'
import ru from './locales/ru.json'
import vi from './locales/vi.json'

export const I18N_NAMESPACE = 'transcription-bot'
const FALLBACK_LNG = 'fr'
const SUPPORTED_LNGS = ['en', 'fr', 'nl', 'de', 'ru', 'vi']

const RESOURCES: Record<string, Record<string, unknown>> = {
  de,
  en,
  fr,
  nl,
  ru,
  vi,
}

let instance: I18nInstance | null = null

/** The plugin-owned i18next instance (created once, lazily). */
export const getI18n = (): I18nInstance => {
  if (instance) return instance
  const i18n = i18next.createInstance()
  i18n
    .use(initReactI18next)
    .use(LanguageDetector)
    .init({
      supportedLngs: SUPPORTED_LNGS,
      fallbackLng: FALLBACK_LNG,
      defaultNS: I18N_NAMESPACE,
      ns: [I18N_NAMESPACE],
      resources: Object.fromEntries(
        Object.entries(RESOURCES).map(([lng, res]) => [
          lng,
          { [I18N_NAMESPACE]: res },
        ])
      ) as Resource,
      detection: { order: ['localStorage', 'navigator'] },
      interpolation: { escapeValue: false },
    })
  instance = i18n
  return i18n
}

/**
 * Push the namespace into the HOST i18next too, so host-owned surfaces that
 * render the `transcription-bot` ns resolve it (the ambient banner text, and any
 * core consumer once the in-core copy is removed). Idempotent per language.
 */
export const registerHostBundle = (host: LintoHost): void => {
  for (const [lng, res] of Object.entries(RESOURCES)) {
    host.i18n.addResourceBundle(lng, I18N_NAMESPACE, res, true, false)
  }
}
