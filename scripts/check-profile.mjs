// Starts the real app and checks where a development run keeps its data (src/main/devProfile.js).
//
//   npm run check:profile
//
// Every run gets a made-up home folder in the system temp folder, with a stand-in for the normal
// profile and a RuneLite folder cut from the test fixtures, so nothing real can be read or changed.
// The runs that are to fill a profile ask the wiki for its data, as any start does; the others have
// no network. It leaves a production build in dist/. The last line is PROFILE OK or PROFILE FAIL.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_ENV } from '../src/main/devProfile.js';

const LIMIT_MS = 90000;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronPath = createRequire(import.meta.url)('electron');
const base = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'gearscape-check-profile-')));
const OFFLINE = '--proxy-server=http://127.0.0.1:9';

const has = (dir, name) => existsSync(path.join(dir, name));
const holds = (dir, name, pattern) => has(dir, name) && readdirSync(path.join(dir, name)).some((file) => pattern.test(file));

// Every file below a folder, by name and content.
function digest(dir) {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .map((entry) => [path.join(entry.parentPath, entry.name), entry.isFile()])
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const hash = createHash('sha256');
  for (const [file, isFile] of files) hash.update(`${path.relative(dir, file)}\n`).update(isFile ? readFileSync(file) : '');
  return hash.digest('hex');
}

// A home folder: AppData with the stand-in for the normal profile, and .runelite.
function makeHome(name) {
  const home = path.join(base, name, 'home');
  const roaming = path.join(home, 'AppData', 'Roaming');
  const normal = path.join(roaming, 'GearScape');
  mkdirSync(normal, { recursive: true });
  mkdirSync(path.join(home, 'AppData', 'Local'));
  writeFileSync(path.join(normal, 'settings.json'), '{}');
  const temp = path.join(base, name);
  spawnSync(process.execPath, [path.join(root, 'scripts', 'dev-profile.mjs')], { env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp }, stdio: 'ignore' });
  renameSync(path.join(temp, 'gearscape-dev-profile', 'runelite'), path.join(home, '.runelite'));
  const env = { ...process.env, USERPROFILE: home, HOME: home, APPDATA: roaming, LOCALAPPDATA: path.join(home, 'AppData', 'Local') };
  delete env[PROFILE_ENV];
  return { home, roaming, normal, env, dir: path.join(base, name, 'first-use') };
}

function killTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
}

// Runs a command until done(output) holds or it ends by itself. → { output, code (null: it was stopped here) }
function run(command, args, env, done) {
  const child = spawn(command, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve) => {
    let output = '';
    let stopped = false;
    const stop = () => {
      stopped = true;
      clearInterval(look);
      killTree(child);
    };
    const until = Date.now() + LIMIT_MS;
    const look = setInterval(() => {
      if (done(output) || Date.now() > until) stop();
    }, 250);
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => {
      output += text;
    });
    child.on('close', (code) => {
      clearInterval(look);
      resolve({ output, code: stopped ? null : code });
    });
  });
}

// What a filled profile holds: what GearScape keeps, then what Chromium keeps.
const APP_DATA = [
  ['settings', (dir) => has(dir, 'settings.json')],
  ['account data', (dir) => holds(dir, 'accounts', /\.json$/)],
  ['wiki cache', (dir) => holds(dir, 'wiki-cache', /\.json$/)],
];
const SESSION_DATA = [
  ['Chromium session data', (dir) => ['Local State', 'Local Storage', 'Network', 'Cache'].every((name) => has(dir, name))],
];
const says = (output, dir) => output.includes(`userData:    ${dir}`) && output.includes(`sessionData: ${dir}`);

async function filled(name, command, args) {
  const { home, roaming, env, dir } = makeHome(name);
  const before = [digest(roaming), digest(path.join(home, '.runelite'))];
  const parts = [...APP_DATA, ...SESSION_DATA];
  const { output } = await run(command, args, { ...env, [PROFILE_ENV]: dir }, () => parts.every(([, isThere]) => isThere(dir)));
  return [
    ['prints the folder as userData and sessionData', says(output, dir)],
    ...parts.map(([what, isThere]) => [`${what} inside the folder`, isThere(dir)]),
    ['the normal profile is untouched', digest(roaming) === before[0]],
    ['the RuneLite folder is untouched', digest(path.join(home, '.runelite')) === before[1]],
  ];
}

// A packaged build, as far as app.isPackaged says it: Electron answers true with this variable set.
async function packaged() {
  const { normal, env, dir } = makeHome('packaged');
  const { output } = await run(electronPath, ['.', OFFLINE], { ...env, [PROFILE_ENV]: dir, ELECTRON_FORCE_IS_PACKAGED: '1' }, () => has(normal, 'Local State'));
  return [
    ['the folder is not made', !existsSync(dir)],
    ['the run uses the normal profile', has(normal, 'Local State')],
    ['nothing is said of a development run', !output.includes('development run')],
  ];
}

// Without the variable, which also shows that the checks above can tell a touched profile.
async function normalRun() {
  const { roaming, normal, env } = makeHome('normal');
  const before = digest(roaming);
  const { output } = await run(electronPath, ['.', OFFLINE], env, () => has(normal, 'Local State'));
  return [
    ['says that it runs on the normal profile', output.includes('NORMAL profile') && says(output, normal)],
    ['the normal profile is in use', digest(roaming) !== before],
  ];
}

async function refused(name, choose) {
  const made = makeHome(name);
  const asked = choose(made);
  const before = digest(made.home);
  const { output, code } = await run(electronPath, ['.', OFFLINE], { ...made.env, [PROFILE_ENV]: asked }, () => false);
  return [
    ['ends with an error', code === 1 && output.includes(PROFILE_ENV)],
    ['opens no profile', digest(made.home) === before && !existsSync(path.join(asked, 'Local State'))],
  ];
}

async function main() {
  let failed = 0;
  const report = (name, checks) => {
    for (const [what, ok] of checks) {
      if (!ok) failed += 1;
      console.log(`${ok ? 'ok  ' : 'FAIL'} [${name}] ${what}`);
    }
  };
  // The launcher builds for development, so it goes first and alone; the build after it is the one that stays.
  report('npm start', await filled('launcher', process.execPath, [path.join(root, 'scripts', 'dev.mjs')]));
  const built = spawnSync('npm run build', { cwd: root, stdio: 'ignore', shell: true });
  report('build', [['the production build', built.status === 0]]);
  const runs = {
    'electron .': filled('electron', electronPath, ['.']),
    packaged: packaged(),
    'no variable': normalRun(),
    'the normal profile': refused('refused-normal', ({ normal }) => normal),
    'a relative folder': refused('refused-relative', () => 'first-use'),
    'a folder with other files': refused('refused-files', ({ dir }) => {
      mkdirSync(dir);
      writeFileSync(path.join(dir, 'settings.json'), '{}');
      return dir;
    }),
  };
  for (const [name, checks] of Object.entries(runs)) report(name, await checks);
  console.log(failed === 0 ? 'PROFILE OK' : `PROFILE FAIL: ${failed} checks`);
  process.exitCode = failed === 0 ? 0 : 1;
}

try {
  await main();
} finally {
  rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
