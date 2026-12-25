import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as yaml from 'js-yaml';

const file = path.resolve(__dirname, '../../.github/workflows/ci.yml');
const wf = yaml.load(fs.readFileSync(file, 'utf8'));
// js-yaml (YAML 1.1 core schema) can parse the bare key `on` as boolean true.
const on = wf.on || wf[true];
const jobs = wf.jobs;
const jobList = Object.values(jobs);
const job = jobs['test-and-build'];
const steps = job.steps;
const run = (s) => String(s.run || '');
const uses = (s) => String(s.uses || '');
const norm = (v) => String(v).replace(/\s+/g, ' ').trim();
const GATE = "${{ !cancelled() && steps.install.outcome == 'success' }}";
const NOT_RUN =
  'Licensed-data validation: NOT RUN — licensed wiki-evidence sidecar unavailable in this CI environment.';

describe('ci workflow structure', () => {
  it('parses as a YAML mapping with a single job', () => {
    expect(() => yaml.load(fs.readFileSync(file, 'utf8'))).not.toThrow();
    expect(typeof wf).toBe('object');
    expect(on).toBeTruthy();
    expect(Object.keys(jobs)).toEqual(['test-and-build']);
  });

  it('is named ci', () => {
    expect(wf.name).toBe('ci');
  });

  it('pushes only on work/live-gear', () => {
    expect(on.push.branches).toEqual(['work/live-gear']);
  });

  it('runs on pull requests into main and into work/live-gear only', () => {
    expect(on.pull_request.branches).toEqual(['main', 'work/live-gear']);
  });

  it('holds exactly read-only permissions', () => {
    expect(wf.permissions).toEqual({ contents: 'read' });
    for (const j of jobList) {
      if (j.permissions !== undefined) expect(j.permissions).toEqual({ contents: 'read' });
    }
    expect(JSON.stringify(wf)).not.toMatch(/write/);
  });

  it('runs on windows-latest', () => {
    for (const j of jobList) expect(j['runs-on']).toBe('windows-latest');
  });

  it('caps the job at 30 minutes', () => {
    expect(job['timeout-minutes']).toBe(30);
  });

  it('checks out without persisting credentials', () => {
    const co = steps.find((s) => uses(s).startsWith('actions/checkout@'));
    expect(co).toBeTruthy();
    expect(co.with['persist-credentials']).toBe(false);
  });

  it('sets up Node 22 with the npm cache', () => {
    const setup = steps.find((s) => uses(s).startsWith('actions/setup-node@'));
    expect(setup).toBeTruthy();
    expect(String(setup.with['node-version'])).toBe('22');
    expect(setup.with.cache).toBe('npm');
  });

  it('runs npm ci, npm run test:ci, the NOT-RUN report, npm run build, in that order', () => {
    const runs = steps.filter((s) => s.run != null).map((s) => String(s.run).trim());
    expect(runs).toHaveLength(4);
    expect(runs[0]).toBe('npm ci');
    expect(runs[1]).toBe('npm run test:ci');
    expect(runs[2]).toContain(NOT_RUN);
    expect(runs[3]).toBe('npm run build');
  });

  it('never runs the bare full suite in CI', () => {
    for (const s of steps) expect(run(s).trim()).not.toBe('npm test');
  });

  it('tags the install step so later steps can key on its outcome', () => {
    const install = steps.find((s) => run(s).trim() === 'npm ci');
    expect(install.id).toBe('install');
  });

  it('gates the build on install success only, so it runs even when tests fail', () => {
    const build = steps.find((s) => run(s).trim() === 'npm run build');
    expect(norm(build.if)).toBe(GATE);
    expect(String(build.if)).not.toMatch(/always\(\)/);
    for (const s of steps) expect(s).not.toHaveProperty('continue-on-error');
    const tests = steps.find((s) => run(s).trim() === 'npm run test:ci');
    expect(tests).not.toHaveProperty('if');
  });

  it('reports licensed-data validation as NOT RUN, to the log and the job summary', () => {
    const status = steps.find((s) => run(s).includes(NOT_RUN));
    expect(status).toBeTruthy();
    expect(status.shell).toBe('bash');
    expect(norm(status.if)).toBe(GATE);
    expect(run(status)).toMatch(/>>\s*"\$GITHUB_STEP_SUMMARY"/);
    expect(NOT_RUN).not.toMatch(/PASS|SUCCESS|VERIFIED/i);
    expect(run(status).replaceAll(NOT_RUN, '')).not.toMatch(/PASS|SUCCESS|VERIFIED/i);
  });

  it('never downloads, copies, uploads or reconstructs the licensed sidecar', () => {
    for (const s of steps) {
      const text = `${run(s)}\n${JSON.stringify(s.with || {})}`.replaceAll(NOT_RUN, '');
      expect(text).not.toMatch(
        /wiki-evidence|GEARSCAPE_WIKI_EVIDENCE|split-evidence|curl|wget|Invoke-WebRequest|\biwr\b/i,
      );
    }
  });

  it('never invokes electron-builder or a publish command', () => {
    for (const s of steps) {
      expect(run(s)).not.toMatch(/electron-builder|--publish|npm publish|gh release|git tag|git push/);
    }
  });

  it('references no secrets or tokens', () => {
    for (const j of jobList) expect(Object.hasOwn(j, 'env')).toBe(false);
    for (const s of steps) {
      expect(Object.hasOwn(s, 'env')).toBe(false);
      const text = `${run(s)}\n${JSON.stringify(s.with || {})}`;
      expect(text).not.toMatch(/\bsecrets\b/);
      expect(text).not.toMatch(/github\.token/);
    }
    const all = JSON.stringify(wf.jobs);
    expect(all).not.toMatch(/\bsecrets\b/);
    expect(all).not.toMatch(/github\.token/);
  });

  it('uses no artifact-upload or deploy action', () => {
    for (const s of steps) {
      expect(uses(s)).not.toMatch(/upload-artifact|upload-pages|deploy|pages|release/i);
    }
    expect(steps.map(uses).filter(Boolean).sort()).toEqual([
      'actions/checkout@v4',
      'actions/setup-node@v4',
    ]);
  });

  it('has no tag, release or manual-dispatch trigger', () => {
    expect(on).not.toHaveProperty('release');
    expect(on).not.toHaveProperty('workflow_dispatch');
    expect(on.push).not.toHaveProperty('tags');
    expect(Object.keys(on).sort()).toEqual(['pull_request', 'push']);
  });

  it('does not invoke another workflow', () => {
    expect(on).not.toHaveProperty('workflow_call');
    expect(on).not.toHaveProperty('workflow_run');
    for (const j of jobList) {
      expect(j).not.toHaveProperty('uses');
      expect(j).not.toHaveProperty('secrets');
    }
    for (const s of steps) {
      expect(run(s)).not.toMatch(/gh workflow|release\.yml/);
      expect(uses(s)).not.toMatch(/\.github\/workflows|release\.yml/);
    }
  });
});
