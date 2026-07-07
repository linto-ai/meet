import type { ComponentType, ReactNode } from 'react'

// Structural view of the meet plugin HOST ABI, as consumed by THIS bundle.
//
// The bundle is a standalone package: it must NOT import the host's real
// `MeetPluginHost` type (that would drag the whole `@/` import graph into the
// plugin). Instead it declares — structurally — exactly the subset of the ABI it
// uses. At runtime `activate(host)` receives the real host object; it is a
// superset of `LintoHost`, so the assignment is safe.

/** A source-agnostic caption, mirror of the host `NormalizedCaption` shape. */
export interface NormalizedCaption {
  id: string
  speaker: { key: string; name: string; color?: string }
  text: string
  final: boolean
  firstReceivedTime: number
  lastReceivedTime: number
  language?: string
}

/** Error thrown by `host.fetchApi` on a non-2xx response. */
export interface LintoApiError extends Error {
  statusCode: number
  body: unknown
}

/** The room's API record subset the data layer reads (identity + LiveKit token). */
export interface HostRoomData {
  livekit?: {
    room?: string
    token?: string
  }
  // Per-room overrides of the deployment recording-permission levels; when unset
  // the panel falls back to the config defaults (see recordingAccess).
  recording_permissions?: {
    transcript_permission?: string
    screen_recording_permission?: string
  }
}

/** The logged-in user subset (id + email for start/stop ownership + summary mail). */
export interface HostUser {
  user?: { id?: string; email?: string } | null
  isLoggedIn?: boolean
}

/** The deployment config subset the panel reads (support links + recording gate). */
export interface HostConfig {
  support?: {
    help_article_transcript?: string
  }
  recording?: {
    is_enabled?: boolean
    available_modes?: string[]
    transcript_permission?: string
    screen_recording_permission?: string
  }
}

/** The LiveKit room subset used to broadcast a "transcription requested" ping. */
export interface HostRoom {
  /** The LiveKit room name — stable meeting identity (used to key the popover). */
  name?: string
  localParticipant: {
    publishData: (
      data: Uint8Array,
      opts?: { reliable?: boolean; destinationIdentities?: string[] }
    ) => Promise<void>
  }
}

/** Props of the host's generic "no access" surface (`host.accessGate`). */
export interface HostAccessGateProps {
  i18nKeyPrefix: string
  i18nKey: string
  helpArticle?: string
  imagePath: string
  handleRequest: () => Promise<void>
  isActive: boolean
  isAdminOrOwner?: boolean
}

// Host UI primitives are opaque React components (Panda-styled in the host build);
// the bundle renders them by reference and never inspects their prop shapes.
type PrimitiveProps = Record<string, unknown>
type Primitive = ComponentType<PrimitiveProps>

/** Parsed LiveKit room metadata (broadcast to every participant). */
export interface HostRoomMetadata {
  linto_transcription_status?: string
  [key: string]: unknown
}

/** This plugin's runtime config slice (`plugins['linto.transcription']`). */
export interface LintoConfigSlice {
  enabled?: boolean
  hide_legacy_tools?: boolean
}

/** The runtime deployment config subset the manifest gate reads. */
export interface HostApiConfig {
  plugins?: Record<string, LintoConfigSlice | undefined>
}

/** Ambient-banner tone (host renders the pill; strings are host-owned tokens). */
export type HostBannerTone = 'info' | 'danger' | 'success' | 'warning'

/** CC-button decoration tone (host renders the badge/ring; host-owned tokens). */
export type HostCaptionTone = 'info' | 'success' | 'warning' | 'danger'

/** A decoration layered onto the host CC button (`host.captionButton`). */
export interface HostCaptionDecoration {
  /** Draw a pulsing "live" ring around the button. */
  live?: boolean
  /** Short text shown in a corner badge (e.g. a source name). */
  badge?: string
  /** Severity used to color the badge + ring via the host tone→token map. */
  tone?: HostCaptionTone
  /** Overrides the button's aria-label/tooltip while set. */
  label?: string
  /** Optional stable DOM hook for E2E/automation. */
  testId?: string
}

/** A one-time popover the host anchors to the CC button (`host.captionButton.popover`). */
export interface HostCaptionPopoverOptions {
  text: string
  /** `'per-meeting'` shows it at most once per person per meeting (keyed by roomId). */
  once?: 'per-meeting'
  /** Meeting identity used for the once-per-meeting key. */
  roomId?: string
  testId?: string
}

/**
 * A plugin manifest as accepted by `host.registerPlugin`. Structural mirror of
 * the host `Plugin` type; the bundle only ever contributes a headless caption
 * controller here (the panel arrives in a later unit).
 */
export interface HostPluginManifest {
  id: string
  apiVersion: string
  i18nNamespace: string
  order?: number
  isEnabled: (config?: HostApiConfig) => boolean
  replaces?: (config?: HostApiConfig) => string[]
  contributes: {
    tool?: {
      icon: ReactNode
      titleKey?: string
      descriptionKey?: string
      panel: {
        Component: ComponentType
        keepAlive?: boolean
        headingKey?: string
        contentKey?: string
      }
    }
    captionController?: {
      priority?: number
      Controller: ComponentType
      isEnabled?: (config?: HostApiConfig) => boolean
    }
  }
}

/** The narrow subset of the host ABI this bundle compiles against. */
export interface LintoHost {
  readonly apiVersion: string
  registerPlugin(plugin: HostPluginManifest): void
  readonly captionBus: {
    claim: (id: string, opts?: { priority?: number }) => symbol | null
    release: (token: symbol) => void
    push: (token: symbol, caps: NormalizedCaption[]) => void
    replace: (token: symbol, caps: NormalizedCaption[]) => void
    current: () => string | null
  }
  readonly banner: {
    show(
      id: string,
      opts: {
        text: string
        icon?: string
        tone?: HostBannerTone
        testId?: string
      }
    ): void
    hide(id: string): void
  }
  /**
   * Generic decoration surface for the host CC (closed-captions) button, mirror
   * of `banner`. The bundle layers a badge / "live" ring / owner-aware click by
   * `id` and may attach a one-time popover; the host renders it. Added at host
   * ABI 1.1.0 (this bundle carets `^1.0.0`, which still satisfies it).
   */
  readonly captionButton: {
    setDecoration(id: string, opts: HostCaptionDecoration): void
    clearDecoration(id: string): void
    popover(id: string, opts: HostCaptionPopoverOptions): void
  }
  /** i18n seam — register a resource bundle into the host i18next singleton. */
  readonly i18n: {
    addResourceBundle: (
      lng: string,
      ns: string,
      resources: unknown,
      deep?: boolean,
      overwrite?: boolean
    ) => unknown
  }
  /** Product-agnostic toast: enqueue a plain message. */
  notify(message: string): void
  /** Generic "no access" surface a plugin renders when the user lacks rights. */
  readonly accessGate: ComponentType<HostAccessGateProps>
  /** Frozen host UI primitives (Panda-styled) a bundle may render with. */
  readonly primitives: {
    Icon: Primitive
    Button: Primitive
    Text: Primitive
  }
  /** LiveKit React bindings the host exposes (room context). */
  readonly livekit: {
    useRoomContext: () => HostRoom
  }
  // Data/service seams the bundle genuinely can't reproduce standalone.
  fetchApi: <T = Record<string, unknown>>(
    input: string,
    init?: RequestInit
  ) => Promise<T>
  useConfig: () => { data?: HostConfig }
  useRoomData: () => HostRoomData | undefined
  useUser: () => HostUser
  useIsAdminOrOwner: () => boolean
  useRoomMetadata: () => HostRoomMetadata | undefined
  /**
   * Generic peer-to-peer broadcast (LiveKit publishData, no server/roomAdmin) with
   * late-joiner resync + heartbeat/TTL. `publish` sets this client's state for the
   * namespace (null clears); `peers` is the live per-producer state (self included).
   */
  useBroadcast: <T = unknown>(
    namespace: string
  ) => { publish: (payload: T | null) => void; peers: Record<string, T> }
  usePluginConfig: (id: string) => LintoConfigSlice | undefined
}
