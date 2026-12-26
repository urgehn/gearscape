import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as yaml from 'js-yaml';

const file = path.resolve(__dirname, '../../.github/workflows/release.yml');
const wf = yaml.load(fs.readFileSync(file, 'utf8'));
const job = wf.jobs.release;
const steps = job.steps;
const idx = (pred) => steps.findIndex(pred);
const run = (s) => String(s.run || '');
const allRun = steps.map(run).join('\n');

describe('release workflow wiring', () => {
  it('dispatch takes a required tag and a beta/stable channel', () => {
    const on = wf.on || wf[true];
    const inputs = on.workflow_dispatch.inputs;
    expect(inputs.tag.required).toBe(true);
    expect(inputs.channel.required).toBe(true);
    expect(inputs.channel.type).toBe('choice');
    expect(inputs.channel.options).toEqual(['beta', 'stable']);
    expect(on.push.tags).toContain('v*');
  });

  it('runs least-privilege and one job that releases, serialised per tag', () => {
    // contents: write is the ONLY grant, and no job-level block widens it.
    expect(Object.keys(wf.permissions)).toEqual(['contents']);
    expect(wf.permissions.contents).toBe('write');
    expect(job.permissions).toBeUndefined();
    // Exactly one job that publishes. The other one only looks at what was published.
    expect(Object.keys(wf.jobs)).toEqual(['release', 'update-check']);
    // Serialised per tag so two triggers can't race the single-writer publish.
    expect(wf.concurrency.group).toContain('github.ref_name');
    expect(wf.concurrency.group).toContain('inputs.tag');
    expect(wf.concurrency['cancel-in-progress']).toBe(false);
  });

  it('has the update to the released version checked once it is published, with a token that only reads', () => {
    // The tag of this run, as every step of the release job takes it; the check accepts the v in front.
    const tag = "${{ github.event_name == 'workflow_dispatch' && inputs.tag || github.ref_name }}";
    expect(steps.find((s) => run(s).includes('gh release upload')).env.TAG).toBe(tag);
    // toEqual: no `if`, no `secrets`, nothing that would let a failed check pass.
    expect(wf.jobs['update-check']).toEqual({
      needs: 'release',
      permissions: { contents: 'read' },
      uses: './.github/workflows/update-check.yml',
      with: { expect: tag },
    });
  });

  it('keeps the GitHub token out of every step but the single publish step', () => {
    // No token hoisted to workflow or job scope (which would reach the electron-builder step).
    expect(wf.env?.GH_TOKEN).toBeUndefined();
    expect(wf.env?.GITHUB_TOKEN).toBeUndefined();
    expect(job.env?.GH_TOKEN).toBeUndefined();
    expect(job.env?.GITHUB_TOKEN).toBeUndefined();
    // Exactly one step carries the token, and it is the publish step.
    const withToken = steps.filter((s) => JSON.stringify(s.env || {}).includes('secrets.GITHUB_TOKEN'));
    expect(withToken).toHaveLength(1);
    expect(withToken[0].name).toMatch(/Publish/);
  });

  const contract = idx((s) => run(s).includes('scripts/release-contract.mjs'));
  const install = idx((s) => run(s).includes('npm ci'));
  const test = idx((s) => /npm run test:ci/.test(run(s)));
  const build = idx((s) => /npm run build/.test(run(s)));
  const pkg = idx((s) => /electron-builder --publish never/.test(run(s)));
  const publish = idx((s) => /gh release upload/.test(run(s)));

  it('validates the contract before install, build, package and publish', () => {
    expect(contract).toBeGreaterThanOrEqual(0);
    expect(steps[contract].id).toBe('contract');
    expect(steps[contract].env.RELEASE_TAG).toContain('inputs.tag');
    expect(steps[contract].env.RELEASE_CHANNEL).toContain('inputs.channel');
    expect(steps[contract].env.RELEASE_EVENT).toContain('github.event_name');
    expect(steps[contract].env.RELEASE_REF_TYPE).toContain('github.ref_type');
    expect(steps[contract].env.RELEASE_REF_NAME).toContain('github.ref_name');
    for (const later of [install, test, build, pkg, publish]) {
      expect(later).toBeGreaterThan(contract);
    }
  });

  it('never lets electron-builder publish, by any flag or script', () => {
    const ebSteps = steps.filter((s) => /electron-builder/.test(run(s)));
    expect(ebSteps.length).toBeGreaterThanOrEqual(1);
    for (const s of ebSteps) expect(run(s)).toMatch(/electron-builder --publish never/);
    // No auto-publish flag spelling, and never the local `npm run publish` script.
    expect(allRun).not.toMatch(/(-p|--publish)[ =](always|onTag|onTagOrDraft)/);
    expect(allRun).not.toMatch(/npm run publish/);
  });

  it('packages the installer without publishing, and keeps the token out of that step', () => {
    expect(pkg).toBeGreaterThanOrEqual(0);
    const r = run(steps[pkg]);
    expect(r).toContain('-c.publish.releaseType=${{ steps.contract.outputs.releaseType }}');
    expect(r).toContain('-c.publish.channel=${{ steps.contract.outputs.publishChannel }}');
    expect(steps[pkg].shell).toBe('bash');
    expect(steps[pkg].env?.GH_TOKEN).toBeUndefined();
    expect(pkg).toBeGreaterThan(test);
    expect(pkg).toBeGreaterThan(build);
  });

  it('verifies the update file against the built installer before publishing', () => {
    const verify = idx((s) => /createHash\("sha512"\)/.test(run(s)) && /\.yml/.test(run(s)));
    expect(verify).toBeGreaterThan(pkg);
    expect(verify).toBeLessThan(publish);
  });

  it('holds the built files against the rules of the app\'s own update check before publishing', () => {
    // An app refuses a release that does not fit them, so one that would be refused must not go out.
    const check = steps.filter((s) => run(s).includes('check-release-files'));
    expect(check).toEqual([{ name: expect.any(String), run: 'node scripts/check-release-files.mjs out' }]);
    expect(steps.indexOf(check[0])).toBeGreaterThan(pkg);
    expect(steps.indexOf(check[0])).toBeLessThan(publish);
  });

  it('publishes once through gh: idempotent create then upload of all three assets', () => {
    expect(publish).toBeGreaterThan(pkg);
    const r = run(steps[publish]);
    expect(r).toContain('set -euo pipefail');
    // check-then-create-then-upload, strictly ordered, so a blind second create can't slip in.
    const vIdx = r.indexOf('gh release view');
    const cIdx = r.indexOf('gh release create');
    const uIdx = r.indexOf('gh release upload');
    expect(vIdx).toBeGreaterThanOrEqual(0);
    expect(cIdx).toBeGreaterThan(vIdx);
    expect(uIdx).toBeGreaterThan(cIdx);
    expect(r).toContain('--clobber');
    expect(r).toContain('--verify-tag');
    // A draft until all three are up: an app that looks in between must not find a release without its files.
    expect(r.slice(cIdx, uIdx)).toContain('--draft');
    const eIdx = r.indexOf('gh release edit "$TAG" --repo "$GITHUB_REPOSITORY" --draft=false');
    expect(eIdx).toBeGreaterThan(uIdx);
    expect((allRun.match(/gh release edit/g) || []).length).toBe(1);
    // --prerelease is conditional on the contract's release type, so a stable release becomes Latest.
    expect(r).toContain('RELEASE_TYPE" = prerelease');
    expect(r).toContain('--prerelease');
    // All three assets, including the channel-matched update file (beta.yml / latest.yml).
    expect(r).toContain('out/GearScape-Setup.exe');
    expect(r).toContain('out/GearScape-Setup.exe.blockmap');
    expect(r).toContain('out/${CHANNEL}.yml');
    // Exactly one create across the whole workflow — no second publisher anywhere.
    expect((allRun.match(/gh release create/g) || []).length).toBe(1);
    expect(steps[publish].shell).toBe('bash');
    expect(steps[publish].env.GH_TOKEN).toContain('secrets.GITHUB_TOKEN');
    expect(steps[publish].env.CHANNEL).toContain('steps.contract.outputs.publishChannel');
    expect(steps[publish].env.RELEASE_TYPE).toContain('steps.contract.outputs.releaseType');
    expect(steps[publish].env.TAG).toContain('github.ref_name');
    expect(steps[publish].env.TAG).toContain('inputs.tag');
  });
});
