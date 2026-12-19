import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as yaml from 'js-yaml';

const file = path.resolve(__dirname, '../../.github/workflows/release.yml');
const wf = yaml.load(fs.readFileSync(file, 'utf8'));
const steps = wf.jobs.release.steps;
const idx = (pred) => steps.findIndex(pred);
const run = (s) => String(s.run || '');

describe('release workflow wiring', () => {
  it('dispatch takes a required tag and a beta/stable channel', () => {
    const on = wf.on || wf[true];
    const inputs = on.workflow_dispatch.inputs;
    expect(inputs.tag.required).toBe(true);
    expect(inputs.channel.required).toBe(true);
    expect(inputs.channel.type).toBe('choice');
    expect(inputs.channel.options).toEqual(['beta', 'stable']);
    expect(on.push.tags).toContain('v*');
    expect(wf.permissions.contents).toBe('write');
  });

  const contract = idx((s) => run(s).includes('scripts/release-contract.mjs'));
  const install = idx((s) => run(s).includes('npm ci'));
  const test = idx((s) => /npm run test:ci/.test(run(s)));
  const build = idx((s) => /npm run build/.test(run(s)));
  const publish = idx((s) => run(s).includes('--publish always'));

  it('validates the contract before install, build and publish', () => {
    expect(contract).toBeGreaterThanOrEqual(0);
    expect(steps[contract].id).toBe('contract');
    expect(steps[contract].env.RELEASE_TAG).toContain('inputs.tag');
    expect(steps[contract].env.RELEASE_CHANNEL).toContain('inputs.channel');
    expect(steps[contract].env.RELEASE_EVENT).toContain('github.event_name');
    expect(steps[contract].env.RELEASE_REF_TYPE).toContain('github.ref_type');
    expect(steps[contract].env.RELEASE_REF_NAME).toContain('github.ref_name');
    for (const later of [install, test, build, publish]) {
      expect(later).toBeGreaterThan(contract);
    }
  });

  it('publishes with the validated release type, after tests and build', () => {
    expect(run(steps[publish])).toContain('-c.publish.releaseType=${{ steps.contract.outputs.releaseType }}');
    expect(run(steps[publish])).toContain('-c.publish.channel=${{ steps.contract.outputs.publishChannel }}');
    expect(steps[publish].env.GH_TOKEN).toContain('secrets.GITHUB_TOKEN');
    // PowerShell (the runner default) misparses the dotted -c.publish.* overrides as a
    // config-file path; the publish step must run under bash, where they parse correctly.
    expect(steps[publish].shell).toBe('bash');
    expect(test).toBeGreaterThanOrEqual(0);
    expect(build).toBeGreaterThanOrEqual(0);
    expect(publish).toBeGreaterThan(test);
    expect(publish).toBeGreaterThan(build);
  });
});
