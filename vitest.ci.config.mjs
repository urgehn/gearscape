// CI-only config: the full local config minus the licensed wiki-evidence tests.
// npm test (vitest.config.mjs) still runs everything, including these, and still
// hard-fails when the sidecar is missing/malformed. This file only removes the
// licensed-data tests so a fresh public clone (no evidence/wiki-evidence.json) is green.
import { mergeConfig, configDefaults, defineConfig } from 'vitest/config';
import base from './vitest.config.mjs';

export const LICENSED_TESTS = [
  'test/shared/data/bossPrayers.test.js',
  'test/shared/data/curated.test.js',
  'test/shared/data/equipmentSets.test.js',
  'test/shared/data/evidence.test.js',
  'test/shared/data/milestones.test.js',
  'test/shared/data/noVerbatim.test.js',
  'test/shared/data/runtimeParity.test.js',
  'test/shared/data/skilling.test.js',
  'test/shared/data/slayerTables.test.js',
  'test/shared/data/transports.test.js',
  'test/shared/data/wearRequirements.test.js',
  'test/scripts/validateSlayer.test.js',
  'test/scripts/validateTransports.test.js',
];

export default mergeConfig(
  base,
  defineConfig({
    test: { exclude: [...configDefaults.exclude, ...LICENSED_TESTS] },
  }),
);
