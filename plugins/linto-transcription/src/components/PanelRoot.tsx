import { QueryClientProvider } from '@tanstack/react-query'
import { I18nextProvider } from 'react-i18next'
import { queryClient } from '../queryClient'
import { getI18n } from '../i18n/setup'
import { LintoSidePanel } from './LintoSidePanel'

// The Tools-panel entry point the host mounts. It wraps the self-contained panel
// in the plugin's OWN providers so everything under it resolves against bundled
// singletons rather than the host's:
//  - QueryClientProvider  → the plugin's own @tanstack/react-query (never shared).
//  - I18nextProvider      → the plugin's own i18next instance (bundled), so every
//    `useTranslation('transcription-bot', …)` inside the panel resolves the ns the
//    bundle registered — independent of the host i18next.
export const PanelRoot = () => (
  <QueryClientProvider client={queryClient}>
    <I18nextProvider i18n={getI18n()}>
      <LintoSidePanel />
    </I18nextProvider>
  </QueryClientProvider>
)
