import { defineConfig } from 'vitest/config'

// Standalone vitest project for the plugin's PURE logic (caption mapping, bus
// feeder, banner-state derivation). These tests import only the plugin's own
// dependency-free modules, so they run without the host or any externalized
// singleton. React/socket/react-query-bound code is exercised by the host E2E,
// not here.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
