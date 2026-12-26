// The update check on a version that was built here instead of downloaded (UPDATE_BUILT). It is the pushed
// commit under an old number (old-version.mjs), so the newest public version is an update for it. That way
// the updater of a version is tried before that version is released, and not one release later, when a fault
// in it can no longer be repaired for those who have it.
import { copyFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { INSTALLER } from './versions.mjs';

// env: of the run. → { folder, commit }: where the built installer, its block map and its update file are, and
// the commit they were built from. null where the old version is a public one.
export const builtHere = (env) => (env.UPDATE_BUILT ? { folder: env.UPDATE_BUILT, commit: env.GITHUB_SHA ?? '' } : null);

// A commit as the texts name it.
export const shortCommit = (commit) => commit.slice(0, 7);

// checks: those of a run on a public version. → those of a run on the build of `commit`: the same ones, named
// for what is updated here, and three more, each behind the check it follows.
export function checksOfBuild(checks, commit) {
  const build = `The build of ${shortCommit(commit)}`;
  const words = {
    versions: `The new version is public and is what the app is offered; the version it replaces is the build of ${shortCommit(commit)}, which only carries an old number`,
    installer: `The installer built from ${shortCommit(commit)} is the one its update file describes`,
    feed: 'The public feed lists the new version',
    install: `${build} installs silently`,
    'old-version': `${build} starts and shows the number it was given`,
    'old-writes': `${build} stores what is changed through it`,
  };
  const more = {
    install: { id: 'commit', what: `The installed app is the build of ${shortCommit(commit)}` },
    found: { id: 'handed', what: `The updater of ${shortCommit(commit)} found the new version complete and handed it over itself` },
    downloaded: { id: 'block-map', what: 'The new version was downloaded by the block map, and not as a whole' },
  };
  return checks.flatMap(({ id, what }) => [{ id, what: words[id] ?? what }, ...(more[id] === undefined ? [] : [more[id]])]);
}

// The bundle of the main process in the archive of the app. The updater is in it.
export const MAIN_BUNDLE = 'dist/main/index.js';

// bundle: the text of MAIN_BUNDLE. → the commit webpack stamped into it (webpack.build.js), shortened as git
// does it, or null where it names none. The time of the build stands before it, which tells it from the commits
// the data of the app names. About in Settings shows the same stamp, out of the bundle of the page.
export const commitOfBuild = (bundle) => /\bat["']?\s*:\s*[\de.]+\s*,\s*["']?commit["']?\s*:\s*["']([0-9a-f]{7,40})["']/.exec(bundle)?.[1] ?? null;

// Where the app keeps what its next update is put together from, under the local application data: the
// installer of the version that is installed, which that installer leaves there itself, and its block map.
export const KEPT = Object.freeze({ folder: 'gearscape-updater', installer: 'installer.exe', blockMap: 'current.blockmap' });

// Puts the block map of the built installer beside the installer that is kept. An app that finds none there
// asks for the one of its number on GitHub, and that one describes the public installer, not this one.
// local: the folder of the local application data. folder: of builtHere(). installer: the bytes that were installed.
export function keepBlockMap({ local, folder, installer }) {
  const kept = path.join(local, KEPT.folder);
  if (!readFileSync(path.join(kept, KEPT.installer)).equals(installer)) throw new Error(`${KEPT.installer} in ${kept} is not the one that was installed`);
  copyFileSync(path.join(folder, `${INSTALLER}.blockmap`), path.join(kept, KEPT.blockMap));
}

// log: what the app printed. → the line with which its own finder (src/main/updater.js) handed `version` over,
// or null while there is none. Throws where a check failed before it: at the next one the finder takes a version
// also without having seen all of its files, so this is no proof that it can see them.
export function handOver(log, version) {
  const lines = log.split(/\r?\n/).map((line) => line.trim());
  const at = lines.indexOf(`Update check: ${version} is complete and is handed to the updater.`);
  if (at === -1) return null;
  const failed = lines.slice(0, at).find((line) => line.startsWith('The update check failed:'));
  if (failed !== undefined) throw new Error(`not at its first look: ${failed}`);
  return lines[at];
}

// log: what the app printed, and electron-updater in it. → its line on how much of the installer had to be
// downloaded. Throws where the installer was downloaded as a whole, and where nothing is said of it.
export function downloadByBlockMap(log) {
  const lines = log.split(/\r?\n/).map((line) => line.trim());
  const whole = lines.find((line) => line.includes('fallback to full download'));
  if (whole !== undefined) throw new Error(`the installer was downloaded as a whole: ${whole}`);
  const plan = lines.find((line) => /^Full: [\d.,]+ KB, To download: [\d.,]+ KB \(\d+%\)$/.test(line));
  if (plan === undefined) throw new Error('the output of the app does not say that the block map was used');
  if (plan.endsWith('(100%)')) throw new Error(`the installer was downloaded as a whole: ${plan}`);
  return plan;
}

// was, is: settings.json before the update and after it. → the settings the build knows and the public version
// does not, which is the older code here: it leaves them out when it writes the file.
export const leftOut = (was, is) => (is === null ? [] : Object.keys(was).filter((key) => !Object.hasOwn(is, key)));
