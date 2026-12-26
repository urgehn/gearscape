// The built files of a release, held against the rules of the app's own update check (scripts/check-release-files.mjs).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { releaseProblems } from '../../scripts/check-release-files.mjs';

const EXE = 'GearScape-Setup.exe';
const installer = Buffer.alloc(5000, 7);
const sha512 = createHash('sha512').update(installer).digest('base64');
const yml = (version) => `version: ${version}\nfiles:\n  - url: ${EXE}\n    sha512: ${sha512}\n    size: 5000\npath: ${EXE}\nsha512: ${sha512}\n`;
const blockMap = (size) => gzipSync(JSON.stringify({ version: '2', files: [{ name: 'file', offset: 0, sizes: [size], checksums: ['a'] }] }));

let folder;
const write = (files) => { for (const [name, content] of Object.entries(files)) writeFileSync(path.join(folder, name), content); };
beforeEach(() => { folder = mkdtempSync(path.join(os.tmpdir(), 'gs-release-files-')); });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

describe('the files of a release', () => {
  it.each([['2.4.2-beta.14', 'beta.yml'], ['2.4.2', 'latest.yml']])('are fine for %s when the app would find it complete', (version, name) => {
    write({ [name]: yml(version), [EXE]: installer, [`${EXE}.blockmap`]: blockMap(5000) });
    expect(releaseProblems(folder, version)).toEqual([]);
  });

  it.each([
    ['the update file is the one of the other channel', { 'latest.yml': yml('2.4.2-beta.14'), [EXE]: installer, [`${EXE}.blockmap`]: blockMap(5000) }, /beta\.yml is not there/],
    ['the update file names another version', { 'beta.yml': yml('2.4.2-beta.13'), [EXE]: installer, [`${EXE}.blockmap`]: blockMap(5000) }, /beta\.yml/],
    ['the installer has another name', { 'beta.yml': yml('2.4.2-beta.14'), 'Setup.exe': installer, [`${EXE}.blockmap`]: blockMap(5000) }, /GearScape-Setup\.exe is not there/],
    ['the installer has another size', { 'beta.yml': yml('2.4.2-beta.14'), [EXE]: installer.subarray(1), [`${EXE}.blockmap`]: blockMap(5000) }, /4999 bytes/],
    ['the block map is missing', { 'beta.yml': yml('2.4.2-beta.14'), [EXE]: installer }, /blockmap is not there/],
    ['the block map is of another installer', { 'beta.yml': yml('2.4.2-beta.14'), [EXE]: installer, [`${EXE}.blockmap`]: blockMap(4000) }, /blockmap does not fit/],
  ])('are refused when %s', (what, files, problem) => {
    write(files);
    const problems = releaseProblems(folder, '2.4.2-beta.14');
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(problem);
  });
});

// A step of the workflow that checks nothing would look like one that passed.
describe('the command of the release workflow', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const run = () => spawnSync(process.execPath, ['scripts/check-release-files.mjs', folder], { cwd: root, encoding: 'utf8' });

  it('fails for an empty folder, and passes for a complete release', () => {
    const empty = run();
    expect(empty.status).toBe(1);
    expect(empty.stderr).toMatch(/\.yml is not there/);
    write({ [version.includes('-') ? 'beta.yml' : 'latest.yml']: yml(version), [EXE]: installer, [`${EXE}.blockmap`]: blockMap(5000) });
    const whole = run();
    expect(whole.status).toBe(0);
    expect(whole.stdout).toContain(version);
  });
});
