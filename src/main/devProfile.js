// The profile of a development run. `electron .` uses the profile of the installed app: its
// settings, accounts and licence. A development run that must not touch those is given a folder of
// its own in the environment variable GEARSCAPE_USER_DATA_DIR, and all the app and Chromium keep
// goes there. It fails closed: a folder that is no safe choice stops the start, and never falls
// back to the normal profile. A packaged build does not look at the variable.
import { mkdirSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const PROFILE_ENV = 'GEARSCAPE_USER_DATA_DIR';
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

// To be called before anything reads a path of the app, and before the single-instance lock, which
// is kept in the profile.
//   app        Electron's app
//   homedir    the home folder of the user, which holds the RuneLite folder
//   sourceDir  the folder the app runs from
// → the folder in use, or null where the paths were left as they are: a packaged build, or a run
// that asks for no folder. Throws where the folder asked for cannot be used.
export function useDevProfile({ app, env, homedir, sourceDir }) {
  if (app.isPackaged) return null;
  const asked = env[PROFILE_ENV];
  if (asked === undefined) return null;

  const wrong = writtenWrong(asked);
  if (wrong !== null) refuse(wrong);
  const dir = path.resolve(asked);
  if (path.parse(dir).root === dir) refuse(`is a whole drive: ${dir}`);

  try {
    const taken = [
      [path.join(app.getPath('appData'), app.getName()), 'the normal GearScape profile'],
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
  let normal = null;
  try {
    normal = sameCase(path.join(app.getPath('appData'), app.getName()));
  } catch {
    // A user without a folder for application data has no normal profile to run on.
  }
  const isNormal = [userData, sessionData].some((used) => sameCase(used) === normal);
  let says = 'GearScape development run on a profile set outside the app:';
  if (dir !== null) says = `GearScape development run on an isolated profile (${PROFILE_ENV}):`;
  else if (isNormal) says = `GearScape development run on the NORMAL profile, the one the installed app uses. Set ${PROFILE_ENV} to use another:`;
  return [says, `  userData:    ${userData}`, `  sessionData: ${sessionData}`].join('\n');
}
