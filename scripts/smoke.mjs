// Runs the app in smoke mode and turns its verdicts into an exit code. Three passes:
//
//   [fresh]     on an empty profile: the first start of the app, without a connection;
//   [seeded]    on a profile made from the test fixtures (scripts/smoke-profile.mjs): a bank, the
//               boss list and setups on screen;
//   [hardcore]  on the same profile for a character of Hardcore Worlds, who gets no prices: every
//               page gives the reason in their place.
//
// All of them always run. In none does a request leave the machine: the app answers wiki images
// itself and counts anything else that tries (src/main/smoke.js), and each verdict says how
// many of both it saw. The last line is SMOKE OK when every pass is, else SMOKE FAIL: ….
//
// The app is started straight from the electron binary on the webpack build in dist/, which
// is built once before the passes. The exit code of a run is not the verdict, so this script
// reads the verdict line the app prints (SMOKE OK … or SMOKE FAIL: …), then makes sure the
// whole process tree is gone.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSmokeProfile } from './smoke-profile.mjs';

// Per pass: the build runs before the passes, so this only covers starting the app and its
// self-check. Generous, as the first start on a machine can be slow.
const OVERALL_TIMEOUT_MS = 120000;
// How long the tree gets to exit by itself once the verdict is in.
const GRACE_MS = 5000;
// Electron prints this when the main script throws while loading. It then
// shows an error dialog and waits, so the app itself never gives a verdict.
const MAIN_LOAD_ERROR = 'App threw an error during load';
const OK = 'SMOKE OK';
const FAIL = 'SMOKE FAIL:';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The electron package exports the path to its executable when required outside the runtime.
const electronPath = createRequire(import.meta.url)('electron');

// → the verdict a line of the app's output stands for, or null for any other line.
export function passVerdict(line) {
  const text = line.trim();
  if (text === OK || text.startsWith(`${OK} (`) || text.startsWith(FAIL)) return text;
  if (text === MAIN_LOAD_ERROR) return `${FAIL} the main process threw while loading`;
  return null;
}

// passes: [{ name, verdict }] → the last line of the run: SMOKE OK when every pass is.
export function smokeSummary(passes) {
  if (passes.length === 0) return `${FAIL} no pass was run`;
  const failed = passes.filter(({ verdict }) => !verdict.startsWith(OK));
  if (failed.length === 0) return OK;
  return `${FAIL} ${failed.map(({ name, verdict }) => `[${name}] ${verdict.slice(FAIL.length).trim()}`).join('; ')}`;
}

function killTree(child) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    // The group is already gone.
  }
}

// Starts the app once in smoke mode with `env` added to the environment. Resolves to its
// verdict line once the process tree has ended.
function runPass(env) {
  const child = spawn(electronPath, ['dist/main/index.js', '--smoke'], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    // Off Windows the child leads its own process group, so the group can be signalled.
    detached: process.platform !== 'win32',
  });

  return new Promise((resolve) => {
    let verdict = null;
    let pending = '';
    let graceTimer = null;

    // The first verdict stands. Once it is in, the tree gets a moment to leave by itself.
    const giveVerdict = (line) => {
      if (verdict) return;
      verdict = line;
      graceTimer = setTimeout(() => killTree(child), GRACE_MS);
    };

    const onOutput = (chunk) => {
      process.stdout.write(chunk);
      pending += chunk;
      const lines = pending.split(/\r?\n/);
      pending = lines.pop();
      for (const line of lines) {
        const found = passVerdict(line);
        if (found !== null) giveVerdict(found);
      }
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', onOutput);
    child.stderr.on('data', onOutput);

    const overallTimer = setTimeout(() => {
      giveVerdict(`${FAIL} no verdict within ${OVERALL_TIMEOUT_MS / 1000} s`);
      killTree(child);
    }, OVERALL_TIMEOUT_MS);

    const finish = () => {
      clearTimeout(overallTimer);
      clearTimeout(graceTimer);
      resolve(verdict);
    };

    child.on('error', (error) => {
      giveVerdict(`${FAIL} could not start electron: ${error.message}`);
      finish();
    });

    // 'close' comes after the output streams have ended, so no verdict line is lost.
    child.on('close', (code) => {
      giveVerdict(`${FAIL} the app exited without a verdict (exit code ${code})`);
      finish();
    });
  });
}

// A seeded pass: a profile from the fixtures in a temp folder of its own, handed to the app
// by its path. The folder is removed again whatever the pass came to. market: where its account plays.
async function runSeededPass(market) {
  const seed = mkdtempSync(path.join(os.tmpdir(), 'gearscape-smoke-seed-'));
  try {
    await buildSmokeProfile(seed, { market });
    return await runPass({ GEARSCAPE_SMOKE_SEED: seed, GEARSCAPE_SMOKE_MARKET: market });
  } catch (error) {
    return `${FAIL} the seeded profile could not be built: ${error.message}`;
  } finally {
    rmSync(seed, { recursive: true, force: true });
  }
}

// Always a fresh build, never "if dist/ exists": a stale tree must not pass for the current code.
function buildDist() {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const built = spawnSync(npm, ['run', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  return built.status === 0 ? null : `${FAIL} the build failed (exit code ${built.status})`;
}

async function main() {
  const buildFailure = buildDist();
  if (buildFailure) {
    console.log(buildFailure);
    process.exitCode = 1;
    return;
  }
  const passes = [];
  const runs = [
    ['fresh', () => runPass({ GEARSCAPE_SMOKE_SEED: '' })],
    ['seeded', () => runSeededPass('main')],
    ['hardcore', () => runSeededPass('hardcore')],
  ];
  for (const [name, run] of runs) {
    const verdict = await run();
    passes.push({ name, verdict });
    console.log(`[${name}] ${verdict}`);
  }
  const summary = smokeSummary(passes);
  console.log(summary);
  process.exitCode = summary === OK ? 0 : 1;
}

// Only when run as a script: the tests import the two functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  await main();
}
