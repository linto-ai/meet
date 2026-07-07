import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'
import { mergeConfig, type UserConfig } from 'vite'
import basePreset from '../../src/frontend/vite.plugin.config'

// The LinTO transcription bundle. It EXTENDS the host's external-bundle preset
// (`src/frontend/vite.plugin.config.ts`), inheriting the `external` set +
// `output.globals` that bind React / react-dom / react/jsx-runtime / valtio /
// livekit-client / @livekit/components-react to the host globals. Everything the
// preset does NOT externalize — notably the plugin's OWN @tanstack/react-query
// and socket.io-client — is bundled into the single self-registering IIFE.
//
// We only override the build target: the entry (this plugin's `activate`), the
// IIFE global name, and the output path the host serves from
// (`public/plugins/linto-transcription.iife.js`).
const here = dirname(fileURLToPath(import.meta.url))
const frontend = resolve(here, '../../src/frontend')

const merged = mergeConfig(basePreset as UserConfig, {
  build: {
    outDir: resolve(frontend, 'public/plugins'),
    emptyOutDir: false,
    lib: {
      entry: resolve(here, 'src/activate.tsx'),
      name: 'LintoTranscriptionPlugin',
      fileName: () => 'linto-transcription.iife.js',
    },
  },
} satisfies UserConfig)

// mergeConfig CONCATENATES arrays, so the preset's `formats: ['umd']` would be
// joined with ours — building the same file twice. Force a single IIFE output.
if (merged.build?.lib && typeof merged.build.lib === 'object') {
  merged.build.lib.formats = ['iife']
}

export default merged
