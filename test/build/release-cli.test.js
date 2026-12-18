import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const script = path.join(root, 'scripts', 'release-contract.mjs');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const expected = /-beta\.\d+$/.test(version) ? 'prerelease' : 'release';
const wrong = expected === 'prerelease' ? 'stable' : 'beta';

let dir;
let outFile;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-cli-'));
  outFile = path.join(dir, 'github_output');
  fs.writeFileSync(outFile, '');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function run(env) {
  const clean = { ...process.env };
  delete clean.RELEASE_TAG;
  delete clean.RELEASE_CHANNEL;
  delete clean.RELEASE_EVENT;
  delete clean.RELEASE_REF_TYPE;
  delete clean.RELEASE_REF_NAME;
  return spawnSync(process.execPath, [script], {
    cwd: root,
    encoding: 'utf8',
    env: { ...clean, GITHUB_OUTPUT: outFile, ...env },
  });
}

describe('release-contract CLI seam', () => {
  it('valid tag: exit 0, prints and writes exactly the releaseType for the repo version', () => {
    const r = run({ RELEASE_TAG: `v${version}` });
    expect(r.status).toBe(0);
    const expectedChannel = expected === 'prerelease' ? 'beta' : 'latest';
    expect(r.stdout).toContain(`releaseType=${expected}`);
    expect(r.stdout).toContain(`publishChannel=${expectedChannel}`);
    expect(fs.readFileSync(outFile, 'utf8')).toBe(`releaseType=${expected}\npublishChannel=${expectedChannel}\n`);
  });

  it('mismatched tag: non-zero exit, stderr message, GITHUB_OUTPUT untouched', () => {
    const r = run({ RELEASE_TAG: 'v9.9.9' });
    expect(r.status).not.toBe(0);
    expect(r.stderr.trim().length).toBeGreaterThan(0);
    expect(fs.readFileSync(outFile, 'utf8')).toBe('');
  });

  it('conflicting channel: non-zero exit, stderr message, GITHUB_OUTPUT untouched', () => {
    const r = run({ RELEASE_TAG: `v${version}`, RELEASE_CHANNEL: wrong });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain(`channel '${wrong}'`);
    expect(fs.readFileSync(outFile, 'utf8')).toBe('');
  });

  it('dispatch from a branch: non-zero exit, stderr message, GITHUB_OUTPUT untouched', () => {
    const r = run({
      RELEASE_EVENT: 'workflow_dispatch',
      RELEASE_REF_TYPE: 'branch',
      RELEASE_REF_NAME: 'main',
      RELEASE_TAG: `v${version}`,
    });
    expect(r.status).not.toBe(0);
    expect(r.stderr.trim().length).toBeGreaterThan(0);
    expect(fs.readFileSync(outFile, 'utf8')).toBe('');
  });
});
