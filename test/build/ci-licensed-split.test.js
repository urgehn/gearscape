import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { LICENSED_TESTS } from '../../vitest.ci.config.mjs';

const root = path.resolve(__dirname, '../..');
const testDir = path.join(root, 'test');

function listTests(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listTests(full));
    else if (e.name.endsWith('.test.js')) out.push(full);
  }
  return out;
}

// A test is "licensed" when it calls a loader that reads the wiki-evidence sidecar.
const SIDECAR_CALL = /\b(fullTables?|withEvidence|readSidecar|readSlayerTables|readFullTables?)\s*\(/;

describe('CI licensed-data split', () => {
  it('lists exactly 13 distinct licensed test files', () => {
    expect(LICENSED_TESTS).toHaveLength(13);
    expect(new Set(LICENSED_TESTS).size).toBe(13);
  });

  it('excludes exactly the tests that call a sidecar loader (no miss, no extra)', () => {
    const found = listTests(testDir)
      .filter((f) => SIDECAR_CALL.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(root, f).split(path.sep).join('/'))
      .sort();
    expect(found).toEqual([...LICENSED_TESTS].sort());
  });

  it('wires test:ci to the CI config and leaves npm test as the full suite', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    expect(pkg.scripts['test:ci']).toBe('vitest run --config vitest.ci.config.mjs');
    expect(pkg.scripts.test).toBe('vitest run');
  });

  it('resolves the CI config with the default exclusions kept plus every licensed test', async () => {
    const ci = (await import('../../vitest.ci.config.mjs')).default;
    const cfg = typeof ci === 'function' ? await ci({ mode: 'test', command: 'serve' }) : await ci;
    expect(Array.isArray(cfg.test.exclude)).toBe(true);
    expect(cfg.test.exclude).toContain('**/node_modules/**');
    for (const t of LICENSED_TESTS) expect(cfg.test.exclude).toContain(t);
    expect(cfg.test.include).toEqual(['test/**/*.test.js']);
  });

  it('keeps the base config free of any exclude', async () => {
    const base = (await import('../../vitest.config.mjs')).default;
    expect(base.test.include).toEqual(['test/**/*.test.js']);
    expect(base.test).not.toHaveProperty('exclude');
  });
});
