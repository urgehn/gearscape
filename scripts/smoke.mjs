// Runs the app once in smoke mode and turns its verdict into an exit code.
// `electron-forge start` cannot be used for that directly: the webpack plugin
// ends it with exit code 0 whatever the app returned. So this script reads the
// verdict line the app prints (SMOKE OK or SMOKE FAIL: ...), then makes sure
// the whole process tree is gone.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Covers the webpack build and, on the very first run, the Electron download.
const OVERALL_TIMEOUT_MS = 180000;
// How long the tree gets to exit by itself once the verdict is in.
const GRACE_MS = 5000;
// Electron prints this when the main script throws while loading. It then
// shows an error dialog and waits, so the app itself never gives a verdict.
const MAIN_LOAD_ERROR = 'App threw an error during load';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const forgeCli = createRequire(import.meta.url).resolve('@electron-forge/cli/dist/electron-forge.js');

const child = spawn(process.execPath, [forgeCli, 'start', '--', '--smoke'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
  // Off Windows the child leads its own process group, so the group can be signalled.
  detached: process.platform !== 'win32',
});

let verdict = null;
let finished = false;
let pending = '';
let graceTimer = null;

function killTree() {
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

// The first verdict stands. A verdict the app printed is already on screen;
// one this script reaches by itself is printed here.
function giveVerdict(line, printed = false) {
  if (verdict) return;
  verdict = line;
  if (!printed) console.log(line);
  graceTimer = setTimeout(killTree, GRACE_MS);
}

function onOutput(chunk) {
  process.stdout.write(chunk);
  pending += chunk;
  const lines = pending.split(/\r?\n/);
  pending = lines.pop();
  for (const line of lines) {
    const text = line.trim();
    if (text === 'SMOKE OK' || text.startsWith('SMOKE FAIL:')) giveVerdict(text, true);
    if (text === MAIN_LOAD_ERROR) giveVerdict('SMOKE FAIL: the main process threw while loading');
  }
}

child.stdout.setEncoding('utf8');
child.stderr.setEncoding('utf8');
child.stdout.on('data', onOutput);
child.stderr.on('data', onOutput);

const overallTimer = setTimeout(() => {
  giveVerdict(`SMOKE FAIL: no verdict within ${OVERALL_TIMEOUT_MS / 1000} s`);
  killTree();
}, OVERALL_TIMEOUT_MS);

function finish() {
  if (finished) return;
  finished = true;
  clearTimeout(overallTimer);
  clearTimeout(graceTimer);
  process.exitCode = verdict === 'SMOKE OK' ? 0 : 1;
}

child.on('error', (error) => {
  giveVerdict(`SMOKE FAIL: could not start electron-forge: ${error.message}`);
  finish();
});

// 'close' comes after the output streams have ended, so no verdict line is lost.
child.on('close', (code) => {
  giveVerdict(`SMOKE FAIL: the app exited without a verdict (exit code ${code})`);
  finish();
});
