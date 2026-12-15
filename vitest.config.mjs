// Unit tests run under plain Node: no Electron, no DOM, no network.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    // A few setup/engine suites run the real wiki fixtures over many banks and take several
    // seconds of honest compute; under full parallelism on a busy machine they can brush past
    // the 5s default and flake on a timeout, though they always pass in isolation. Give every
    // test and hook generous headroom so a full `vitest run` is deterministic without dropping
    // parallelism (the slow suites are CPU-bound work, not hangs).
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
