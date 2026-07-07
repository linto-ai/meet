import type { LintoHost } from './hostTypes'

// The host object is handed to the bundle once, at `activate(host)`. The data
// layer (module-level fetchers, hooks) reaches it through this holder rather
// than threading it through every call. Set exactly once at activation; reading
// before that is a programming error (the bundle never runs code before its own
// `activate`).
let current: LintoHost | null = null

export const setHost = (host: LintoHost): void => {
  current = host
}

export const getHost = (): LintoHost => {
  if (!current) {
    throw new Error('[linto.transcription] host accessed before activate()')
  }
  return current
}
