import type { CSSProperties } from 'react'

// Self-contained styling for the LinTO panel. The plugin owns its DOM subtree and
// styles it WITHOUT the host's build-time PandaCSS `css()`: plain inline styles
// plus ONE injected stylesheet for the few things inline styles can't express
// (keyframes + `:hover`). Colors reference the host's global Panda CSS variables
// (`var(--colors-…)` on `:root`) so the panel stays on-theme (incl. light/dark).

const STYLE_ID = 'linto-transcription-plugin-styles'

const SHEET = `
@keyframes ltp-pulse { 0%, 100% { opacity: 1 } 50% { opacity: .5 } }
.ltp-skeleton {
  width: 100%; height: 2.25rem; border-radius: 4px;
  background: var(--colors-greyscale-100, #eee);
  animation: ltp-pulse 1.5s ease-in-out infinite;
}
.ltp-chip {
  display: inline-flex; align-items: center; gap: .25rem;
  padding: .125rem .5rem; border: 0; border-radius: 999px;
  font-size: .8125rem; cursor: pointer;
  background: var(--colors-primary-100, #ececfe);
  color: var(--colors-primary-800, #000091);
}
.ltp-chip:hover:not(:disabled) { background: var(--colors-primary-200, #e3e3fb) }
.ltp-chip:disabled { cursor: default }
`

/** Inject the plugin stylesheet once (idempotent — safe to call on every mount). */
export const ensureStyles = (): void => {
  if (typeof document === 'undefined') return
  if (document.getElementById(STYLE_ID)) return
  const el = document.createElement('style')
  el.id = STYLE_ID
  el.textContent = SHEET
  document.head.appendChild(el)
}

// Shared inline-style objects (the equivalent of the old shared `css(...)` classes).
export const fieldStyle: CSSProperties = {
  width: '100%',
  padding: '0.5rem',
  borderRadius: '4px',
  border: '1px solid var(--colors-control-border, #888)',
  backgroundColor: 'var(--colors-white, #fff)',
  color: 'inherit',
}

export const selectStyle: CSSProperties = {
  width: '100%',
  padding: '0.4rem',
  borderRadius: '4px',
  border: '1px solid var(--colors-control-border, #888)',
  backgroundColor: 'var(--colors-white, #fff)',
  color: 'inherit',
}

export const fullWidth: CSSProperties = { width: '100%' }

export const vstack = (gap: string): CSSProperties => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap,
  width: '100%',
})

// Native checkbox row — matches the E2E contract: the testid element carries a
// `<label><input type="checkbox">` so `_set_checkbox` clicks the label and reads
// `input.checked`.
export const checkboxLabel: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.5rem',
  cursor: 'pointer',
}
