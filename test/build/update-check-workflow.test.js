import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as yaml from 'js-yaml';

const folder = path.resolve(__dirname, '../../.github/workflows');
const wf = yaml.load(fs.readFileSync(path.join(folder, 'update-check.yml'), 'utf8'));
// js-yaml (YAML 1.1 core schema) can parse the bare key `on` as boolean true.
const on = wf.on || wf[true];
const job = wf.jobs['update-check'];
const steps = job.steps;
const run = (s) => String(s.run || '');
const uses = (s) => String(s.uses || '');
const check = steps.find((s) => run(s).includes('scripts/update-check.mjs'));

describe('update-check workflow', () => {
  it('is named update-check and has one job', () => {
    expect(wf.name).toBe('update-check');
    expect(Object.keys(wf.jobs)).toEqual(['update-check']);
  });

  it('is called by the release, started by hand, or started by a push to a branch update-check/*', () => {
    expect(Object.keys(on).sort()).toEqual(['push', 'workflow_call', 'workflow_dispatch']);
    expect(on.push).toEqual({ branches: ['update-check/**'] });
    for (const trigger of [on.workflow_call, on.workflow_dispatch]) {
      expect(Object.keys(trigger.inputs).sort()).toEqual(['expect', 'from']);
      for (const input of Object.values(trigger.inputs)) {
        expect(input.type).toBe('string');
        expect(input.required).toBe(false);
      }
    }
  });

  it('runs on a machine of GitHub\'s own, with a limit on its time', () => {
    expect(job['runs-on']).toBe('windows-latest');
    expect(job['timeout-minutes']).toBeLessThanOrEqual(60);
    // The step ends before the job does, so that its pictures are still uploaded.
    expect(check['timeout-minutes']).toBeLessThan(job['timeout-minutes']);
  });

  it('may read and nothing else, and takes no secret', () => {
    expect(wf.permissions).toEqual({ contents: 'read' });
    expect(job.permissions).toBeUndefined();
    expect(on.workflow_call).not.toHaveProperty('secrets');
    const text = JSON.stringify(wf);
    expect(text).not.toMatch(/write/);
    expect(text).not.toMatch(/\bsecrets\b/);
  });

  it('hands its token to the step that lists the releases and to no other, least of all to the app', () => {
    expect(wf.env).toBeUndefined();
    expect(job.env).toBeUndefined();
    const withToken = steps.filter((s) => /github\.token|GH_TOKEN|GITHUB_TOKEN/.test(JSON.stringify(s)));
    expect(withToken).toHaveLength(1);
    expect(run(withToken[0])).toMatch(/^gh api "repos\/\$GITHUB_REPOSITORY\/releases\?per_page=100" > /);
    expect(withToken[0]).not.toBe(check);
    expect(steps.indexOf(withToken[0])).toBeLessThan(steps.indexOf(check));
    expect(steps.find((s) => uses(s).startsWith('actions/checkout@')).with['persist-credentials']).toBe(false);
  });

  it('hands the inputs over in the environment, never inside a command', () => {
    expect(check.env).toMatchObject({ UPDATE_FROM: '${{ inputs.from }}', UPDATE_EXPECT: '${{ inputs.expect }}' });
    for (const s of steps) expect(run(s)).not.toContain('${{');
  });

  it('fails when the check fails, and uploads what it saw in either case', () => {
    expect(run(check).trim()).toBe('node scripts/update-check.mjs');
    expect(check).not.toHaveProperty('if');
    for (const s of steps) expect(s).not.toHaveProperty('continue-on-error');
    const upload = steps.find((s) => uses(s).startsWith('actions/upload-artifact@'));
    expect(steps.indexOf(upload)).toBeGreaterThan(steps.indexOf(check));
    expect(upload.if).toBe('${{ !cancelled() }}');
    expect(upload.with.path).toBe(check.env.UPDATE_CHECK_OUT);
  });

  // The release calls this workflow. A condition on the way could leave the check out and the run still green.
  it('has no condition on the job or on a step but the one on the upload, and always takes a public version', () => {
    expect(job).not.toHaveProperty('if');
    const upload = steps.find((s) => uses(s).startsWith('actions/upload-artifact@'));
    expect(steps.filter((s) => Object.hasOwn(s, 'if'))).toEqual([upload]);
    expect(JSON.stringify(wf)).not.toContain('UPDATE_BUILT');
  });

  it('builds nothing, publishes nothing and installs no packages', () => {
    for (const s of steps) expect(run(s)).not.toMatch(/npm|electron-builder|gh release|git (tag|push)/);
    expect(steps.map(uses).filter(Boolean)).toEqual(['actions/checkout@v4', 'actions/setup-node@v4', 'actions/upload-artifact@v4']);
  });
});
