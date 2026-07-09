// Showcase plugin — the reference example for authoring a deploy-time meet plugin.
//
// It is NOT a product feature: it does nothing useful, only generates test data.
// Its single job is to touch EVERY seam of the host ABI so plugin authors can copy
// a working call for each capability, and so the framework ships no frozen contract
// without an in-tree consumer + test.
//
// Build it as a self-registering UMD bundle with the shared external-bundle preset:
//   PLUGIN_ENTRY=plugin-examples/showcase/index.tsx PLUGIN_NAME=showcase \
//     npx vite build --config vite.plugin.config.ts
// then point the host at the emitted `dist-plugins/showcase.umd.js` via the
// `VITE_PLUGIN_BUNDLES` env (see plugin-examples/README.md). It is loaded in dev/CI
// only — never registered in the production `main.tsx`.
//
// The golden rule an author learns here: a plugin imports ONLY the shared singletons
// (react/valtio/livekit, bound to the host at runtime) and reaches everything else
// through the `host` object from `activate(host)`. Host internals are imported
// `import type` only — types are erased at build, so there is no runtime coupling.
import * as React from 'react'
import type { MeetPluginHost } from '@/features/plugins/host'
import type { Plugin } from '@/features/plugins/types'
import type { NormalizedCaption } from '@/features/subtitle/captionBus'

const PLUGIN_ID = 'example.showcase'
const NS = 'example-showcase'

// Captured from `activate(host)` and read by the panel/controller components below.
// A bundle's code-split surfaces cannot share a module-local store across the
// host↔bundle boundary, so anything cross-surface lives on `host.pluginContext`.
let host: MeetPluginHost

/** Cross-surface state shared between the panel and the headless controller. */
interface ShowcaseContext {
  captionsDemo: boolean
}
const context = (): ShowcaseContext =>
  host.pluginContext(PLUGIN_ID) as unknown as ShowcaseContext

let captionSeq = 0
const demoCaption = (text: string, final: boolean): NormalizedCaption => {
  const now = Date.now()
  return {
    id: `${PLUGIN_ID}-${captionSeq++}`,
    speaker: { key: 'showcase', name: 'Showcase', color: '#7c5cff' },
    text,
    final,
    firstReceivedTime: now,
    lastReceivedTime: now,
    language: 'en',
  }
}

// ---------------------------------------------------------------------------
// Imperative ABI demos — one call per capability. Kept as plain functions of
// `host` (not buried in JSX handlers) so the panel buttons AND the unit test
// exercise the exact same seam call. Copy any of these into a real plugin.
// ---------------------------------------------------------------------------
export const demos = {
  /** banner seam: a host-owned ambient pill keyed by id. */
  showBanner: (h: MeetPluginHost) =>
    h.banner.show('showcase', {
      text: 'Showcase banner is live',
      icon: 'extension',
      tone: 'info',
    }),
  hideBanner: (h: MeetPluginHost) => h.banner.hide('showcase'),

  /** notify seam: a generic toast. */
  toast: (h: MeetPluginHost) => h.notify('Showcase toast'),

  /** captionButton seam: decorate the CC button + a one-time popover. */
  decorate: (h: MeetPluginHost) =>
    h.captionButton.setDecoration('showcase', {
      live: true,
      badge: 'demo',
      tone: 'info',
      label: 'Showcase is decorating the CC button',
    }),
  clearDecoration: (h: MeetPluginHost) => h.captionButton.clearDecoration('showcase'),
  popover: (h: MeetPluginHost, roomId?: string) =>
    h.captionButton.popover('showcase', {
      text: 'This popover is anchored to the CC button.',
      once: 'per-meeting',
      roomId,
    }),

  /** captionBus seam: claim → push → release a one-off caption. */
  pushCaption: (h: MeetPluginHost) => {
    const token = h.captionBus.claim(PLUGIN_ID, { priority: 20 })
    if (!token) return
    h.captionBus.push(token, [demoCaption('One-off pushed caption', true)])
    h.captionBus.release(token)
  },
  /** captionBus seam: claim → replace the whole stream → release. */
  replaceStream: (h: MeetPluginHost) => {
    const token = h.captionBus.claim(PLUGIN_ID, { priority: 20 })
    if (!token) return
    h.captionBus.replace(token, [demoCaption('Whole stream replaced', true)])
    h.captionBus.release(token)
  },
}

// ---------------------------------------------------------------------------
// Headless caption controller: contributed via `contributes.captionController`,
// the host mounts it inside RoomContext. It owns the caption bus ONLY while the
// panel's "Demo captions" switch is on (state read from `pluginContext`), which
// demonstrates claim/release/push + cross-surface context in one place.
// ---------------------------------------------------------------------------
function ShowcaseCaptionController(): null {
  const ctx = host.valtio.useSnapshot(
    context() as unknown as object
  ) as ShowcaseContext

  React.useEffect(() => {
    if (!ctx.captionsDemo) return
    // claim() at priority 10 overrides the native source (priority 0): a takeover.
    const token = host.captionBus.claim(PLUGIN_ID, { priority: 10 })
    if (!token) return
    host.captionBus.push(token, [demoCaption('Showcase captions live…', true)])
    const timer = setInterval(() => {
      host.captionBus.push(token, [
        demoCaption(`Generated line #${captionSeq}`, true),
      ])
    }, 1500)
    return () => {
      clearInterval(timer)
      host.captionBus.release(token) // hand the bus back to the native source
    }
  }, [ctx.captionsDemo])

  return null
}

// ---------------------------------------------------------------------------
// Tool panel: a sub-panel "app" contributed via `contributes.tool`. Rendered in
// the Tools menu; drives the imperative demos + reflects the read seams.
// ---------------------------------------------------------------------------
function ShowcasePanel(): React.ReactElement {
  const { Text, Button, Switch, Icon } = host.primitives

  // --- Read seams: config, plugin config slice, room/user/rights/metadata. ---
  const { data: config } = host.useConfig()
  const pluginSlice = host.usePluginConfig(PLUGIN_ID as never)
  const room = host.useRoomData()
  const user = host.useUser()
  const isAdmin = host.useIsAdminOrOwner()
  const metadata = host.useRoomMetadata()

  // --- Peer broadcast: propagate a counter to every participant, no server. ---
  const broadcast = host.useBroadcast<{ hello: number }>(PLUGIN_ID)

  // --- Cross-surface context that gates the headless caption controller. ---
  const ctx = host.valtio.useSnapshot(
    context() as unknown as object
  ) as ShowcaseContext

  // --- Data seam: an authenticated fetch, with the host's typed error. ---
  const [fetchState, setFetchState] = React.useState('idle')
  const ping = async () => {
    try {
      await host.fetchApi('config/')
      setFetchState('ok')
    } catch (error) {
      setFetchState(
        error instanceof host.ApiError ? `error ${error.statusCode}` : 'error'
      )
    }
  }

  // --- accessGate: the generic "no access" surface, shown to non-admins.
  // An author supplies their own i18n keys, image and request handler. ---
  if (!isAdmin) {
    const AccessGate = host.accessGate
    return (
      <AccessGate
        i18nKeyPrefix="example-showcase"
        i18nKey="noAccess"
        imagePath="/icon.png"
        isActive={false}
        handleRequest={async () => host.notify('Access requested')}
      />
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <Text variant="h3" margin={false}>
        <Icon type="symbols" name="extension" aria-hidden /> Plugin ABI showcase
      </Text>

      <Button size="sm" onPress={() => demos.showBanner(host)}>
        Show banner
      </Button>
      <Button size="sm" variant="tertiary" onPress={() => demos.hideBanner(host)}>
        Hide banner
      </Button>
      <Button size="sm" onPress={() => demos.toast(host)}>
        Toast (notify)
      </Button>
      <Button size="sm" onPress={() => demos.decorate(host)}>
        Decorate CC button
      </Button>
      <Button
        size="sm"
        variant="tertiary"
        onPress={() => demos.clearDecoration(host)}
      >
        Clear decoration
      </Button>
      <Button size="sm" onPress={() => demos.popover(host, room?.id)}>
        CC popover
      </Button>

      {/* caption bus: live push via the headless controller (a takeover)… */}
      <Switch
        isSelected={ctx.captionsDemo}
        onChange={(on) => {
          context().captionsDemo = on
        }}
      >
        Demo captions (claim the bus + push test lines)
      </Switch>
      {/* …and one-off push/replace driven straight from the panel. */}
      <Button size="sm" onPress={() => demos.pushCaption(host)}>
        Push one caption
      </Button>
      <Button size="sm" onPress={() => demos.replaceStream(host)}>
        Replace stream
      </Button>
      <Text variant="note">Current bus owner: {host.captionBus.current() ?? 'idle'}</Text>

      {/* broadcast seam */}
      <Button
        size="sm"
        onPress={() => broadcast.publish({ hello: Math.floor(Date.now() / 1000) })}
      >
        Broadcast to peers
      </Button>
      <Text variant="note">
        Peers broadcasting: {Object.keys(broadcast.peers).length}
      </Text>

      {/* fetchApi + ApiError seams */}
      <Button size="sm" onPress={ping}>
        Ping API (fetchApi)
      </Button>
      <Text variant="note">Fetch: {fetchState}</Text>

      {/* Read-only reflection of the data seams + analytics enum. */}
      <Text variant="note">Room: {room?.id ?? '—'}</Text>
      <Text variant="note">User: {user.user?.email ?? 'anonymous'}</Text>
      <Text variant="note">Recording: {metadata?.status ?? '—'}</Text>
      <Text variant="note">
        Config subtitle: {String(config?.subtitle?.enabled ?? false)}
      </Text>
      <Text variant="note">Plugin config slice: {JSON.stringify(pluginSlice ?? null)}</Text>
      <Text variant="note">Gated on flag: {host.analytics.FeatureFlags.Transcript}</Text>
    </div>
  )
}

/** The manifest this plugin registers — exported so a test can assert its shape. */
export const buildManifest = (): Plugin => ({
  id: PLUGIN_ID,
  apiVersion: '1.0.0',
  i18nNamespace: NS,
  order: 100,
  isEnabled: () => true,
  contributes: {
    tool: {
      icon: <host.primitives.Icon type="symbols" name="extension" />,
      titleKey: 'tool.title',
      descriptionKey: 'tool.body',
      panel: {
        Component: ShowcasePanel,
        headingKey: 'panel.heading',
        contentKey: 'panel.content',
      },
    },
    captionController: {
      priority: 10,
      Controller: ShowcaseCaptionController,
    },
  },
})

/** Entry point the host calls after the bundle self-registers. */
export function activate(pluginHost: MeetPluginHost): void {
  host = pluginHost

  // i18n seam: contribute a resource bundle for this plugin's namespace.
  host.i18n.addResourceBundle(
    'en',
    NS,
    {
      tool: {
        title: 'ABI showcase',
        body: 'Reference plugin exercising every host capability.',
      },
      panel: { heading: 'ABI showcase', content: 'Close the showcase panel' },
    },
    true,
    true
  )

  // Seed the cross-surface context before either surface reads it.
  Object.assign(context(), { captionsDemo: false })

  host.registerPlugin(buildManifest())
}

// Self-register with the host as soon as the bundle evaluates.
;(
  globalThis as {
    __meetRegisterPlugin__?: (id: string, mod: { activate: typeof activate }) => void
  }
).__meetRegisterPlugin__?.(PLUGIN_ID, { activate })
