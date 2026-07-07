// Entry point of the LinTO transcription external bundle.
//
// Built as a self-registering IIFE (see vite.config.ts): at eval time it hands
// the host a `{ activate }` module keyed by its id; the host calls
// `activate(host)` once its globals are published. Shared singletons
// (React / valtio / livekit) are externalized to those globals; the plugin's own
// @tanstack/react-query + socket.io-client + i18next are bundled in.
//
// `activate(host)` contributes TWO surfaces: the Tools panel (self-contained UI)
// and the headless caption controller (WS → caption bus + ambient banner). It
// also registers the `transcription-bot` i18n bundle and injects the plugin
// stylesheet.
import { createElement } from 'react'
import { setHost } from './hostRef'
import type { LintoHost } from './hostTypes'
import { PLUGIN_ID, isEnabled, replaces } from './gates'
import {
  LintoCaptionController,
  CAPTION_PRIORITY,
} from './controller/LintoCaptionController'
import { PanelRoot } from './components/PanelRoot'
import { ensureStyles } from './components/ui'
import { getI18n, registerHostBundle, I18N_NAMESPACE } from './i18n/setup'

export { PLUGIN_ID }

/** Host entry: wire the host ref, register i18n + styles, contribute surfaces. */
export function activate(host: LintoHost): void {
  setHost(host)
  // The plugin owns its i18n: register the ns into the host i18next (for the
  // Tools menu labels + any host consumer) AND prime the plugin's own instance
  // (used inside the panel via I18nextProvider and by the controller banner text).
  registerHostBundle(host)
  getI18n()
  ensureStyles()

  const Icon = host.primitives.Icon

  host.registerPlugin({
    id: PLUGIN_ID,
    apiVersion: '1.0.0',
    i18nNamespace: I18N_NAMESPACE,
    order: 0,
    isEnabled,
    replaces,
    contributes: {
      tool: {
        icon: createElement(Icon, { type: 'symbols', name: 'speech_to_text' }),
        titleKey: 'tools.lintoBot.title',
        descriptionKey: 'tools.lintoBot.body',
        panel: {
          Component: PanelRoot,
          headingKey: 'lintoBot.heading',
          contentKey: 'lintoBot.content',
        },
      },
      captionController: {
        priority: CAPTION_PRIORITY,
        Controller: LintoCaptionController,
        isEnabled,
      },
    },
  })
}

interface RegisterHost {
  __meetRegisterPlugin__?: (
    id: string,
    mod: { activate: (host: LintoHost) => void }
  ) => void
}

// Self-register with the host as soon as the bundle evaluates.
;(globalThis as unknown as RegisterHost).__meetRegisterPlugin__?.(PLUGIN_ID, {
  activate,
})
