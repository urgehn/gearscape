import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const guardPath = path.resolve(here, '../../scripts/local-publish-guard.mjs');
const contractPath = path.resolve(here, '../../scripts/release-contract.mjs');
const { assertLocalPublishAllowed } = await import(pathToFileURL(guardPath).href);
const { intrinsicChannel, resolveReleaseContract } = await import(pathToFileURL(contractPath).href);
const scripts = JSON.parse(readFileSync(path.resolve(here, '../../package.json'), 'utf8')).scripts;

describe('assertLocalPublishAllowed', () => {
  it('allows a stable version', () => {
    expect(() => assertLocalPublishAllowed('1.2.3')).not.toThrow();
  });
  it('rejects a beta version and points to the GitHub Actions workflow', () => {
    expect(() => assertLocalPublishAllowed('1.2.3-beta.1')).toThrow(/GitHub Actions/);
    expect(() => assertLocalPublishAllowed('1.2.3-beta.1')).toThrow(/1\.2\.3-beta\.1/);
    expect(() => assertLocalPublishAllowed('1.2.3-beta.1')).toThrow(/docs\/RELEASING\.md/);
    expect(() => assertLocalPublishAllowed('2.0.0-beta.9')).toThrow();
  });
  it('fails safe on a malformed version', () => {
    expect(() => assertLocalPublishAllowed('1.2')).toThrow();
  });
});

describe('shared release contract', () => {
  it('classifies channels', () => {
    expect(intrinsicChannel('1.2.3')).toBe('stable');
    expect(intrinsicChannel('1.2.3-beta.1')).toBe('beta');
  });
  it('CI beta stays a prerelease and CI stable a normal release', () => {
    expect(resolveReleaseContract({ tag: 'v1.2.3-beta.1', version: '1.2.3-beta.1' }).releaseType).toBe('prerelease');
    expect(resolveReleaseContract({ tag: 'v1.2.3', version: '1.2.3' }).releaseType).toBe('release');
  });
});

describe('guard CLI entry point', () => {
  let tmp;
  afterEach(() => {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
    tmp = undefined;
  });
  const run = (version) => {
    tmp = mkdtempSync(path.join(tmpdir(), 'publish-guard-'));
    writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version }));
    return spawnSync(process.execPath, [guardPath, tmp], { encoding: 'utf8' });
  };
  it('exits non-zero for a beta', () => {
    const r = run('1.2.3-beta.1');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('GitHub Actions');
    expect(r.stderr).toContain('1.2.3-beta.1');
  });
  it('exits zero for a stable', () => {
    expect(run('1.2.3').status).toBe(0);
  });
  it('fails safe on a malformed version', () => {
    expect(run('1.2.3-rc.1').status).not.toBe(0);
  });
  it('default root and explicit repo root agree', () => {
    const repoRoot = path.resolve(here, '../..');
    const a = spawnSync(process.execPath, [guardPath], { encoding: 'utf8' });
    const b = spawnSync(process.execPath, [guardPath, repoRoot], { encoding: 'utf8' });
    expect(a.status).toBe(b.status);
  });
  it('still blocks a beta when the script is reached through a symlinked/junction path', () => {
    const linkParent = mkdtempSync(path.join(tmpdir(), 'guard-link-'));
    const link = path.join(linkParent, 'scripts');
    try {
      symlinkSync(path.resolve(here, '../../scripts'), link, process.platform === 'win32' ? 'junction' : 'dir');
    } catch { rmSync(linkParent, { recursive: true, force: true }); return; }
    const pkgDir = mkdtempSync(path.join(tmpdir(), 'guard-pkg-'));
    writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify({ version: '1.2.3-beta.1' }));
    const r = spawnSync(process.execPath, [path.join(link, 'local-publish-guard.mjs'), pkgDir], { encoding: 'utf8' });
    rmSync(linkParent, { recursive: true, force: true });
    rmSync(pkgDir, { recursive: true, force: true });
    expect(r.status).not.toBe(0);
  });
});

describe('package.json scripts', () => {
  it('publish is guarded first and keeps the draft default', () => {
    const p = scripts.publish;
    expect(p).toContain('local-publish-guard');
    expect(p).toContain('electron-builder --publish always');
    expect(p).not.toContain('-c.publish.releaseType');
    expect(p).not.toContain('--prerelease');
    expect(p.indexOf('local-publish-guard')).toBeLessThan(p.indexOf('electron-builder'));
    expect(p).toMatch(/local-publish-guard\.mjs\s*&&\s*npm run build\s*&&\s*electron-builder/);
    expect(p).not.toMatch(/;|\|\|/);
    expect(p.indexOf('local-publish-guard')).toBeLessThan(p.indexOf('npm run build'));
    expect(p.indexOf('npm run build')).toBeLessThan(p.indexOf('electron-builder'));
  });
  it('every script that can publish goes through the guard', () => {
    for (const [name, cmd] of Object.entries(scripts)) {
      if (/--publish\s+(always|onTag|onTagOrDraft)/.test(cmd)) {
        expect(cmd, `script '${name}'`).toContain('local-publish-guard');
      }
    }
  });
  it('no script can publish without passing the guard', () => {
    for (const [name, cmd] of Object.entries(scripts)) {
      if (!cmd.includes('electron-builder')) continue;
      const safe = cmd.includes('--dir') || cmd.includes('--publish never') || cmd.includes('local-publish-guard');
      expect(safe, `script '${name}' could bypass the guard`).toBe(true);
    }
  });
});
