// Starts the real app and checks where a development run keeps its data (src/main/devProfile.js).
//
//   npm run check:profile
//
// Every run gets a made-up home folder in the system temp folder, with a stand-in for the normal
// profile and a RuneLite folder cut from the test fixtures, so nothing real can be read or changed.
// The runs that are to fill a profile ask the wiki for its data, as any start does; the others have
// no network. On Windows one of them is a real packaged build, made in the temp folder and published
// nowhere. It leaves a production build in dist/. The last line is PROFILE OK or PROFILE FAIL.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_FOLDER, PROFILE_ENV } from '../src/main/devProfile.js';

const LIMIT_MS = 90000;
const WINDOWS = process.platform === 'win32';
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
  const normal = path.join(roaming, APP_FOLDER);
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

// Windows looks the folder for application data up in the registry, where it follows the home folder
// unless it was moved. A run without the variable would then open the real profile.
function followsHome({ roaming, env }) {
  if (!WINDOWS) return true;
  const { stdout } = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "[Environment]::GetFolderPath('ApplicationData')"], { env, encoding: 'utf8' });
  return stdout.trim().toLowerCase() === roaming.toLowerCase();
}

function killTree(child) {
  if (WINDOWS) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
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

// A packaged build, as the installer would hold it. → the path of its program, or null
function makePackage() {
  const out = path.join(base, 'packaged-build');
  const builder = path.join(root, 'node_modules', 'electron-builder', 'cli.js');
  spawnSync(process.execPath, [builder, '--win', '--dir', '--publish', 'never', `-c.directories.output=${out}`, '-c.npmRebuild=false'], { cwd: root, stdio: 'ignore' });
  const program = path.join(out, 'win-unpacked', `${APP_FOLDER}.exe`);
  return existsSync(program) ? program : null;
}

// It does not look at the variable, whether what it holds could be used or not.
async function packaged(name, program, asked) {
  if (program === null) return [['the build was packaged', false]];
  const { normal, env, dir } = makeHome(name);
  const { output } = await run(program, [OFFLINE], { ...env, [PROFILE_ENV]: asked ?? dir }, () => has(normal, 'Local State'));
  return [
    ['the folder is not made', !existsSync(dir)],
    ['the run uses the normal profile', has(normal, 'Local State')],
    ['nothing is said of a development run', !output.includes('development run') && !output.includes(PROFILE_ENV)],
  ];
}

// A run from source that Electron is told to call packaged is still a development run.
async function forced() {
  const { roaming, env, dir } = makeHome('forced');
  const before = digest(roaming);
  const { output } = await run(electronPath, ['.', OFFLINE], { ...env, [PROFILE_ENV]: dir, ELECTRON_FORCE_IS_PACKAGED: '1' }, () => has(dir, 'Local State'));
  return [
    ['prints the folder as userData and sessionData', says(output, dir)],
    ['the folder is in use', has(dir, 'Local State')],
    ['the normal profile is untouched', digest(roaming) === before],
  ];
}

// A build that breaks while it is loaded, before a line of index.js has run: here one without its
// packages. Electron by itself would stay up and open the normal profile.
async function broken() {
  const { roaming, env, dir } = makeHome('broken');
  const appDir = path.join(base, 'broken-app');
  cpSync(path.join(root, 'dist'), path.join(appDir, 'dist'), { recursive: true });
  cpSync(path.join(root, 'package.json'), path.join(appDir, 'package.json'));
  const before = digest(roaming);
  const { output, code } = await run(electronPath, [appDir, OFFLINE], { ...env, [PROFILE_ENV]: dir }, () => has(path.join(roaming, APP_FOLDER), 'Local State'));
  return [
    ['ends with an error', code === 1 && output.includes('could not be loaded')],
    ['the normal profile is untouched', digest(roaming) === before],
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
  if (!followsHome(makeHome('lookup'))) {
    console.log('PROFILE FAIL: the application data folder of this computer was moved, so a made-up home cannot stand in for it');
    process.exitCode = 1;
    return;
  }
  // The launcher builds for development, so it goes first and alone; the build after it is the one that
  // stays. It finds a build from before, which knows nothing of the variable, and must not start it.
  mkdirSync(path.join(root, 'dist', 'main'), { recursive: true });
  writeFileSync(path.join(root, 'dist', 'main', 'index.js'), "console.log('AN OLD BUILD'); process.exit(0);\n");
  report('npm start', await filled('launcher', process.execPath, [path.join(root, 'scripts', 'dev.mjs')]));
  const built = spawnSync('npm run build', { cwd: root, stdio: 'ignore', shell: true });
  report('build', [['the production build', built.status === 0]]);
  const program = WINDOWS ? makePackage() : null;
  const runs = {
    'electron .': filled('electron', electronPath, ['.']),
    ...(WINDOWS && {
      'packaged build': packaged('packaged', program),
      'packaged build, a relative folder': packaged('packaged-relative', program, 'first-use'),
    }),
    'electron . called packaged': forced(),
    'a build that cannot be loaded': broken(),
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
