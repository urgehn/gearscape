// The profile of a development run. `electron .` uses the profile of the installed app: its
// settings, accounts and licence. A development run that must not touch those is given a folder of
// its own in the environment variable GEARSCAPE_USER_DATA_DIR, and all the app and Chromium keep
// goes there. It fails closed: a folder that is no safe choice stops the start, and never falls
// back to the normal profile. An installed build does not look at the variable.
import { mkdirSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PROFILE_ENV } from './loadGuard.js';

export { PROFILE_ENV };

// The folder of the installed app in the application data. Not app.getName(): a run that is started by
// the file of its bundle is named Electron.
export const APP_FOLDER = 'GearScape';
// The file that says a folder is the profile of development runs. A folder that holds files and not
// this one, such as a saved copy of a real profile, is refused.
export const PROFILE_MARK = 'gearscape-development-profile.txt';
const MARK_TEXT = `GearScape development runs keep their data in this folder (${PROFILE_ENV}).\n`;

const refuse = (why) => {
  throw new Error(`${PROFILE_ENV} ${why}\nGearScape was not started, and no profile was opened.`);
};

// What is wrong with the way a folder is written, or null. Windows would read each of these as
// another folder than the one that was meant.
function writtenWrong(asked) {
  if (asked.trim() === '') return 'is set but empty. Give it a folder, or remove it.';
  if (!path.isAbsolute(asked)) return `is not a full path: ${asked}`;
  const steps = asked.split(/[\\/]/);
  if (steps.includes('..')) return `may not hold "..": ${asked}`;
  if (process.platform !== 'win32') return null;
  if (!/^[a-z]:[\\/]/i.test(asked)) return `has to start with a drive, such as C:\\: ${asked}`;
  if (/[<>:"|?*\u0000-\u001f]/.test(asked.slice(2))) return `holds a character no folder name can have: ${asked}`;
  if (steps.some((step) => /[. ]$/.test(step) && step !== '.')) return `has a folder name that ends in a dot or a space: ${asked}`;
  if (steps.some((step) => /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(step))) return `has a folder name that Windows keeps for a device: ${asked}`;
  return null;
}

// Where a path really leads, links followed. Of a folder that is not there yet: where the part that
// is there leads, with the rest behind it.
function realPath(dir) {
  try {
    return realpathSync.native(dir);
  } catch (error) {
    const parent = path.dirname(dir);
    if (error.code !== 'ENOENT' || parent === dir) throw error;
    return path.join(realPath(parent), path.basename(dir));
  }
}

const sameCase = (dir) => (process.platform === 'win32' ? dir.toLowerCase() : dir);

// Whether one of two folders is the other or lies inside it.
function overlap(a, b) {
  const within = (inner, outer) => {
    const way = path.relative(outer, inner);
    return way === '' || (way !== '..' && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way));
  };
  const [one, other] = [sameCase(realPath(a)), sameCase(realPath(b))];
  return within(one, other) || within(other, one);
}

const normalProfile = (app) => path.join(app.getPath('appData'), APP_FOLDER);

// Whether this is a build that was packaged and is started by its own program. app.isPackaged alone does
// not say so: ELECTRON_FORCE_IS_PACKAGED makes it true for a run from source as well. Electron sets
// process.defaultApp in every run that was handed an app to start, and in no packaged one.
export const isInstalledBuild = (app, defaultApp = process.defaultApp) => app.isPackaged && defaultApp !== true;

// What Windows knows the app by: its shortcut, its place on the taskbar and the sender of its notifications.
// The installed app has the appId of electron-builder.yml. The first notification of a development run makes a
// shortcut "Electron" in the Start menu, so that run has an id of its own: with the same one, Windows would
// show the notifications of the installed app as sent by Electron too.
const APP_ID = 'com.gearscape.app';
export const appIdOf = (app, defaultApp = process.defaultApp) => (isInstalledBuild(app, defaultApp) ? APP_ID : `${APP_ID}.dev`);

// To be called before anything reads a path of the app, and before the single-instance lock, which
// is kept in the profile.
//   app        Electron's app
//   homedir    the home folder of the user, which holds the RuneLite folder
//   sourceDir  the folder the app runs from
//   defaultApp, realPathOf  for the tests
// → the folder in use, or null where the paths were left as they are: an installed build, or a run
// that asks for no folder. Throws where the folder asked for cannot be used.
export function useDevProfile({ app, env, homedir, sourceDir, defaultApp = process.defaultApp, realPathOf = realPath }) {
  if (isInstalledBuild(app, defaultApp)) return null;
  const asked = env[PROFILE_ENV];
  if (asked === undefined) return null;

  const wrong = writtenWrong(asked);
  if (wrong !== null) refuse(wrong);
  const dir = path.resolve(asked);
  if (path.parse(dir).root === dir) refuse(`is a whole drive: ${dir}`);

  try {
    // A drive can stand for a network folder, which may lead anywhere, back to this computer too.
    if (process.platform === 'win32' && realPathOf(dir).startsWith('\\\\')) refuse(`leads to a network folder: ${dir}`);
    const taken = [
      [normalProfile(app), 'the normal GearScape profile'],
      [path.join(homedir, '.runelite'), 'the RuneLite folder'],
      [sourceDir, 'the source folder of the app'],
    ].find(([other]) => overlap(dir, other));
    if (taken !== undefined) refuse(`is, holds or lies inside ${taken[1]}: ${dir}`);

    mkdirSync(dir, { recursive: true });
    if (!statSync(dir).isDirectory()) refuse(`is not a folder: ${dir}`);
    const files = readdirSync(dir);
    if (files.length > 0 && !files.includes(PROFILE_MARK)) refuse(`holds files that no development run put there: ${dir}\nGive it a new or an empty folder.`);
    // Written on every start: it also shows that the folder can be written to.
    writeFileSync(path.join(dir, PROFILE_MARK), MARK_TEXT);

    app.setPath('userData', dir);
    app.setPath('sessionData', dir);
  } catch (error) {
    if (error.message.startsWith(PROFILE_ENV)) throw error;
    refuse(`cannot be used (${error.code ?? error.message}): ${dir}`);
  }
  for (const name of ['userData', 'sessionData']) {
    if (app.getPath(name) !== dir) refuse(`was not taken over as ${name}: ${dir}`);
  }
  return dir;
}

// What a development run prints at its start: the folders in effect, as Electron answers them.
// `dir` is what useDevProfile() gave.
export function profileReport({ app, dir }) {
  const [userData, sessionData] = [app.getPath('userData'), app.getPath('sessionData')];
  let isNormal = false;
  try {
    const normal = sameCase(realPath(normalProfile(app)));
    isNormal = [userData, sessionData].some((used) => sameCase(realPath(used)) === normal);
  } catch {
    // A user without a folder for application data has no normal profile to run on.
  }
  let says = 'GearScape development run on a profile set outside the app:';
  if (dir !== null) says = `GearScape development run on an isolated profile (${PROFILE_ENV}):`;
  else if (isNormal) says = `GearScape development run on the NORMAL profile, the one the installed app uses. Set ${PROFILE_ENV} to use another:`;
  return [says, `  userData:    ${userData}`, `  sessionData: ${sessionData}`].join('\n');
}
