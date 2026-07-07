import { QueryClient } from '@tanstack/react-query'

// react-query is the plugin's OWN copy (bundled) — deliberately NOT shared with
// the host. A SINGLE QueryClient is shared between the headless caption
// controller and the panel so their identical `bot-status` polls dedupe (same
// query key) instead of running twice. Nothing in the host reads these queries.
export const queryClient = new QueryClient()
