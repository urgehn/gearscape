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

  it('runs on pull requests into main only', () => {
    expect(on.pull_request.branches).toEqual(['main']);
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

  it('runs exactly npm ci, npm test, npm run build, in that order', () => {
    const runs = steps.filter((s) => s.run != null).map((s) => String(s.run).trim());
    expect(runs).toEqual(['npm ci', 'npm test', 'npm run build']);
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
