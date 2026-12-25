// Builds a throwaway profile for looking at the app with data: a made-up
// RuneLite folder cut from the test fixtures, and a settings file that points
// the app at it. Nothing real is read or changed: not the RuneLite folder of
// this machine, not the app's own profile.
//
//   node scripts/dev-profile.mjs
//   npm run build
//   $env:GEARSCAPE_USER_DATA_DIR = "<the folder it prints>"; npx electron .
//
// The folder is gearscape-dev-profile in the system temp folder; it is emptied
// on every run. The fixture account is written as logged in right now, and the
// app counts such a snapshot as logged in for two and a half minutes, so it
// detects the account by itself when started within two. That needs RuneLite
// to be closed: while one of its windows is open, the window titles say who is
// logged in, and none of them names the fixture account.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_ENV, PROFILE_MARK } from '../src/main/devProfile.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtures = path.join(root, 'test', 'fixtures');
const profile = path.join(os.tmpdir(), 'gearscape-dev-profile');
const runelite = path.join(profile, 'runelite');

// Appended to every account name. A player name has at most 12 characters, so
// no player can have such a name: when the app asks the hiscores about it the
// answer is "not found", and no real player's data can end up in the profile.
const MARK = ' (fixture)';
const HOUR_MS = 60 * 60 * 1000;

const now = Date.now();

const properties = (await readFile(path.join(fixtures, 'rsprofile.properties'), 'utf8')).replace(
  /^(.*\.displayName=.*?)\r?$/gm,
  `$1${MARK}`,
);

const snapshot = JSON.parse(await readFile(path.join(fixtures, 'exporter-logged-in.json'), 'utf8'));
snapshot.rsn += MARK;
snapshot.timestamp = now;
snapshot.timestampIso = new Date(now).toISOString();
snapshot.inventory.lastSeenTimestamp = now;
snapshot.equipment.lastSeenTimestamp = now;
// The bank is only seen while it is open, so it is older than the rest.
snapshot.bank.lastSeenTimestamp = now - 3 * HOUR_MS;

await rm(profile, { recursive: true, force: true });
await mkdir(path.join(runelite, 'profiles2'), { recursive: true });
await mkdir(path.join(runelite, 'account-data-exporter'), { recursive: true });
await writeFile(path.join(runelite, 'profiles2', '$rsprofile--1.properties'), properties);
await writeFile(path.join(runelite, 'account-data-exporter', 'latest.json'), JSON.stringify(snapshot, null, 2));
await writeFile(path.join(runelite, 'account-data-exporter', `${snapshot.rsn}.json`), JSON.stringify(snapshot, null, 2));
await writeFile(path.join(profile, 'settings.json'), JSON.stringify({ runeliteDir: runelite }, null, 2));
// Without this file the app refuses a folder that holds files (src/main/devProfile.js).
await writeFile(path.join(profile, PROFILE_MARK), 'Made by scripts/dev-profile.mjs.\n');

console.log(`Profile: ${profile}`);
console.log(`Account: ${snapshot.rsn}`);
console.log('Close RuneLite, build (npm run build), then start the app with it:');
console.log(`  $env:${PROFILE_ENV} = "${profile}"; npx electron .`);
