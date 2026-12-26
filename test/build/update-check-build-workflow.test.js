// The workflow update-check-build, and what it takes from the build: the stamp by which the check knows
// that the installed app is the build of the commit.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import * as yaml from 'js-yaml';
import { afterAll, describe, expect, it } from 'vitest';
import webpack from 'webpack';
import { commitOfBuild } from '../../scripts/update-check/built.mjs';

const root = path.resolve(__dirname, '../..');
const folder = path.join(root, '.github/workflows');
const load = (name) => yaml.load(fs.readFileSync(path.join(folder, name), 'utf8'));
const wf = load('update-check-build.yml');
// js-yaml (YAML 1.1 core schema) can parse the bare key `on` as boolean true.
const on = wf.on || wf[true];
const job = wf.jobs['update-check-build'];
const { steps } = job;
const run = (s) => String(s.run || '');
const uses = (s) => String(s.uses || '');
const at = (text) => steps.findIndex((s) => run(s).includes(text));
const list = at('gh api');
const install = at('npm ci');
const number = at('scripts/update-check/old-version.mjs');
const build = at('npm run build');
const pack = at('electron-builder');
const check = at('scripts/update-check.mjs');

describe('update-check-build workflow', () => {
  it('is named update-check-build and has one job', () => {
    expect(wf.name).toBe('update-check-build');
    expect(Object.keys(wf.jobs)).toEqual(['update-check-build']);
  });

  it('is started by a push to a branch update-check-build/* and by nothing else', () => {
    expect(on).toEqual({ push: { branches: ['update-check-build/**'] } });
  });

  it('runs on a machine of GitHub\'s own, with a limit on its time', () => {
    expect(job['runs-on']).toBe('windows-latest');
    expect(job['timeout-minutes']).toBeLessThanOrEqual(75);
    // The check has the time it has after a release, and ends before the job does, so that its pictures are still uploaded.
    const released = load('update-check.yml').jobs['update-check'].steps.find((s) => run(s).includes('scripts/update-check.mjs'));
    expect(steps[check]['timeout-minutes']).toBe(released['timeout-minutes']);
    expect(job['timeout-minutes']).toBeGreaterThanOrEqual(steps[check]['timeout-minutes'] + 15);
  });

  it('may read and nothing else, and takes no secret', () => {
    expect(wf.permissions).toEqual({ contents: 'read' });
    expect(job.permissions).toBeUndefined();
    const text = JSON.stringify(wf);
    expect(text).not.toMatch(/write/);
    expect(text).not.toMatch(/\bsecrets\b/);
  });

  it('hands its token to its first step alone, which lists the releases before any package is there', () => {
    expect(wf.env).toBeUndefined();
    expect(job.env).toBeUndefined();
    const withToken = steps.filter((s) => /github\.token|GH_TOKEN|GITHUB_TOKEN/.test(JSON.stringify(s)));
    expect(withToken).toEqual([steps[0]]);
    expect(list).toBe(0);
    expect(run(steps[0])).toMatch(/^gh api "repos\/\$GITHUB_REPOSITORY\/releases\?per_page=100" > /);
    expect(steps.find((s) => uses(s).startsWith('actions/checkout@')).with['persist-credentials']).toBe(false);
  });

  it('gives the app the old number after the packages are there and before it is built and packed', () => {
    const order = [list, install, number, build, pack, check];
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(run(steps[number]).trim()).toBe('node scripts/update-check/old-version.mjs');
    expect(steps[number].env).toEqual({ RELEASES_FILE: steps[check].env.RELEASES_FILE });
  });

  it('packs the app as the release does, on the channel of the old number', () => {
    const packing = load('release.yml').jobs.release.steps.find((s) => run(s).includes('electron-builder'));
    // The release puts the two values into the command; here they come through the environment.
    const { env } = steps[pack];
    const command = run(steps[pack]).trim().replace(/"/g, '').replace(/\$(\w+)/g, (all, name) => env[name] ?? all);
    expect(command.replaceAll('steps.number.', 'steps.contract.')).toBe(run(packing).trim());
    expect(steps[number].id).toBe('number');
    expect(steps[pack].shell).toBe(packing.shell);
  });

  it('publishes nothing', () => {
    for (const s of steps) {
      expect(run(s)).not.toMatch(/gh release|git (tag|push)|npm (run )?publish|--publish(?! never)|(^|\s)-p\s/);
      if (run(s).includes('electron-builder')) expect(run(s)).toMatch(/electron-builder --publish never /);
    }
    expect(steps.map(uses).filter(Boolean)).toEqual(['actions/checkout@v4', 'actions/setup-node@v4', 'actions/upload-artifact@v4']);
  });

  it('hands what it knows over in the environment, never inside a command', () => {
    for (const s of steps) expect(run(s)).not.toContain('${{');
  });

  it('tells the check where the installer is that was built, which no other workflow does', () => {
    expect(run(steps[check]).trim()).toBe('node scripts/update-check.mjs');
    expect(steps[check].env.UPDATE_BUILT).toBe('${{ github.workspace }}/out');
    const { directories } = yaml.load(fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8'));
    expect(directories.output).toBe('out');
    for (const name of fs.readdirSync(folder).filter((each) => each !== 'update-check-build.yml')) {
      expect(fs.readFileSync(path.join(folder, name), 'utf8'), name).not.toContain('UPDATE_BUILT');
    }
  });

  it('fails when a step fails, and uploads what the check saw in either case', () => {
    for (const s of steps) expect(s).not.toHaveProperty('continue-on-error');
    const upload = steps.find((s) => uses(s).startsWith('actions/upload-artifact@'));
    expect(steps.filter((s) => Object.hasOwn(s, 'if'))).toEqual([upload]);
    expect(steps.indexOf(upload)).toBeGreaterThan(check);
    expect(upload.if).toBe('${{ !cancelled() }}');
    expect(upload.with.path).toBe(steps[check].env.UPDATE_CHECK_OUT);
  });
});

// The main process holds the updater, so its bundle is the one that says which commit it is of.
describe('the stamp in the bundle of the main process', () => {
  const require = createRequire(import.meta.url);
  const [mainConfig] = require(path.join(root, 'webpack.config.js'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-stamp-'));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('names the commit it was built from, as the check reads it', async () => {
    const entry = path.join(tmp, 'entry.js');
    fs.writeFileSync(entry, `import { BUILD } from ${JSON.stringify(path.join(root, 'src/shared/build.js'))};\nconsole.log(BUILD);\n`);
    await new Promise((resolve, reject) => {
      webpack({ ...mainConfig, mode: 'production', context: root, entry, devtool: false, module: { rules: [] }, output: { path: tmp, filename: 'bundle.js' } }, (error, stats) => {
        if (error) reject(error);
        else if (stats.hasErrors()) reject(new Error(stats.toString({ all: false, errors: true })));
        else resolve();
      });
    });
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const commit = commitOfBuild(fs.readFileSync(path.join(tmp, 'bundle.js'), 'utf8'));
    expect(commit).toMatch(/^[0-9a-f]{7,40}$/);
    expect(head.startsWith(commit)).toBe(true);
  }, 180_000);
});
