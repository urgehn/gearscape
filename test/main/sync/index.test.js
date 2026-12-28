import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../../src/main/http.js';
import { createAccounts } from '../../../src/main/accounts.js';
import { createGearWatch } from '../../../src/main/portfolio/watch.js';
import { createSettings } from '../../../src/main/settings.js';
import { createSlayerWatch } from '../../../src/main/slayerWatch.js';
import { createAccountStore } from '../../../src/main/sync/accountStore.js';
import { hiscoresUrl, tableOfMarket } from '../../../src/main/sync/hiscores.js';
import { parseExporterSnapshot } from '../../../src/main/sync/exporter.js';
import { createSync } from '../../../src/main/sync/index.js';
import { addEntry, setMark } from '../../../src/shared/portfolio/book.js';
import { observe } from '../../../src/shared/portfolio/use.js';
import { addFill, startTrade } from '../../../src/shared/trading/ledger.js';
import { madeUpWorlds } from './worlds.js';

// Integration tests: the real settings, stores of the accounts, judge and providers work on a temp
// folder that is laid out like a home directory with RuneLite in it. Only the edges are faked: the
// hiscores (http), the clock, the window titles, the interval timer, the event sink and the list of worlds.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// How long an exporter snapshot that says LOGGED_IN counts as "logged in now": two and a half minutes.
const ONLINE_WINDOW = 150_000;
// The oldest the file of a logged-in player gets: the plugin writes at least every two minutes,
// and looks whether it has to about every three seconds.
const OLDEST_LIVE_SNAPSHOT = 2 * MINUTE + 3000;

// Ids and times that come from the fixtures.
const MAIN_ID = '4821190337705318402'; // "Test Main" in rsprofile.properties
const IRON_ID = '-7300125546018823941'; // "Iron Tester"
const LEGACY_ID = 'rsn:legacy one'; // "Legacy One" has no account hash in the fixture
const MAIN_SNAPSHOT_AT = 1791828000000; // timestamp of exporter-logged-in.json (Test Main)
const IRON_SNAPSHOT_AT = 1791824400000; // exporter-bank-unloaded.json (Iron Tester), an hour earlier
const CONFIG_SAVED_AT = MAIN_SNAPSHOT_AT - 5 * MINUTE;
const START = MAIN_SNAPSHOT_AT + 30_000; // Test Main's snapshot is 30 s old: logged in right now

const fixtureText = (name) => readFileSync(new URL(`../../fixtures/${name}`, import.meta.url), 'utf8');
// A fresh copy per call, so a test can change a field without touching the other tests.
const fixtureJson = (name) => JSON.parse(fixtureText(`${name}.json`));

const notFound = (url) => new HttpError('secure.runescape.com answered HTTP 404', { url, status: 404, kind: 'status' });
const unreachable = (url) => new HttpError('Could not reach secure.runescape.com', { url, kind: 'network' });
const isMainTable = (url) => url.includes('/m=hiscore_oldschool/');

// What the hiscores rank of a player: the character that is in the exporter's file of that name.
function rankedAs(fixture) {
  const { skills, totalXp } = fixtureJson(fixture);
  const rows = Object.entries({ Overall: { xp: totalXp }, ...skills }).map(([name, { xp }], id) => ({ id, name, rank: 5, level: 40, xp }));
  return { ...fixtureJson('hiscores-main'), skills: rows };
}
const playerOf = (url) => new URL(url).searchParams.get('player');

// The hiscores as most tests need them: every player is on the main table, nobody on an ironman table.
async function everyoneIsAMain(url) {
  if (!isMainTable(url)) throw notFound(url);
  return /^iron/i.test(playerOf(url)) ? rankedAs('exporter-bank-unloaded') : fixtureJson('hiscores-main');
}

let tmp;

const homeDir = () => path.join(tmp, 'home');
const runeliteDir = () => path.join(homeDir(), '.runelite');
const profileFile = (dir = runeliteDir()) => path.join(dir, 'profiles2', '$rsprofile--1.properties');
const settingsFile = () => path.join(tmp, 'userData', 'settings.json');
const userData = () => path.join(tmp, 'userData');
const accountsDir = () => path.join(userData(), 'accounts');

// The settings of a RuneLite in which Test Main never played another mode.
const withoutOtherModes = () => fixtureText('rsprofile.properties').split('\n').filter((line) => !line.includes('.DJh4gRFP.')).join('\n');

async function writeProfile({ text = fixtureText('rsprofile.properties'), savedAt = CONFIG_SAVED_AT, dir } = {}) {
  const file = profileFile(dir);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
  // A fixed modification time: it dates everything read from the file.
  await utimes(file, new Date(savedAt), new Date(savedAt));
}

// The sync reads an exporter file again only when its size or its modification time changed.
// A test rewrites a file within milliseconds, often with the same size, so every write gets a
// modification time of its own, a second after the one before.
let snapshotWrites = 0;

async function writeSnapshot(fileName, json, dir = runeliteDir()) {
  const file = path.join(dir, 'account-data-exporter', fileName);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(json));
  snapshotWrites += 1;
  const writtenAt = new Date(MAIN_SNAPSHOT_AT + snapshotWrites * 1000);
  await utimes(file, writtenAt, writtenAt);
}

// A machine with RuneLite and the exporter plugin. Test Main is logged in. Iron Tester's client was
// closed an hour ago: its file still says LOGGED_IN, which is why only a recent snapshot counts.
async function installRunelite(dir) {
  await writeProfile({ dir });
  await writeSnapshot('Test Main.json', fixtureJson('exporter-logged-in'), dir);
  await writeSnapshot('latest.json', fixtureJson('exporter-logged-in'), dir);
  await writeSnapshot('Iron Tester.json', fixtureJson('exporter-bank-unloaded'), dir);
}

// Builds the app's sync stack the way src/main/index.js does: load settings and accounts, then
// create the orchestrator. Returns it with the handles the tests steer and inspect.
async function startApp({ time = START, onSnapshot, missed, worlds = madeUpWorlds({ other: [540] }) } = {}) {
  const clock = { time };
  const now = () => clock.time;
  const settings = createSettings(settingsFile());
  await settings.load();
  const accounts = createAccounts({ dir: userData(), app: '2.4.2-beta.16', clock: { now, isWrong: () => false }, worlds, now });
  await accounts.load();
  const { store, markets, judge } = accounts;
  const http = { getJson: vi.fn(everyoneIsAMain) };
  // `rsns` are the names in the titles of the RuneLite windows. `running` says whether there is a
  // RuneLite window at all; left null it follows from the names. A client at its login screen is
  // { running: true, rsns: [] }. The default, no window, is also what every platform but Windows reports.
  const windows = { rsns: [], running: null };
  const detectWindows = vi.fn(async () => ({
    running: windows.running ?? windows.rsns.length > 0,
    rsns: [...windows.rsns],
  }));
  const events = [];
  // `afterEvent`, when a test sets it, hears every event after it was recorded, the way
  // src/main/index.js listens in on what the sync sends to the window.
  const hooks = { afterEvent: null };
  const timers = [];
  const setIntervalImpl = vi.fn((callback, ms) => {
    const timer = { callback, ms };
    timers.push(timer);
    return timer;
  });
  const clearIntervalImpl = vi.fn();
  const sync = createSync({
    settings,
    store,
    markets,
    judge,
    tableOf: (id) => tableOfMarket(markets.marketOf(id)),
    http,
    homedir: homeDir(),
    now,
    detectWindows,
    emit: (event, payload) => {
      events.push({ event, payload });
      hooks.afterEvent?.(event, payload);
    },
    onSnapshot,
    missed,
    setIntervalImpl,
    clearIntervalImpl,
  });
  const fire = (ms) => timers.findLast((timer) => timer.ms === ms).callback();
  return {
    sync,
    settings,
    accounts,
    store,
    markets,
    judge,
    http,
    clock,
    windows,
    detectWindows,
    events,
    hooks,
    timers,
    setIntervalImpl,
    clearIntervalImpl,
    // Fires the 20 second interval the way the timer would. The callback returns the cycle it
    // started, or the one in flight, which a tick joins: that is also how a test waits for a
    // cycle that start() or select() began without asking for another one.
    tick: () => fire(20_000),
    // Fires the five second interval. The callback returns the check it started, or null when
    // it started none.
    check: () => fire(5_000),
    payloads: (name) => events.filter((entry) => entry.event === name).map((entry) => entry.payload),
    // The requests to the hiscores: all, or those for one player. The snapshot of a character that was never seen before
    // waits for them, so on the first look of all they are asked for each account that has one.
    asked: (rsn = null) => http.getJson.mock.calls.map(([url]) => url).filter((url) => rsn === null || playerOf(url) === rsn),
    // The accounts the page was told to show, one after the other. It is told again where what is said of one changed.
    switches: () => events.filter(({ event }) => event === 'account-changed').map(({ payload }) => payload.activeId)
      .filter((id, index, ids) => id !== ids[index - 1]),
  };
}

// Runs a first cycle so the fixture accounts exist, then forgets the hiscores requests it made.
async function withAccounts(app) {
  await app.sync.refresh();
  app.http.getJson.mockClear();
}

beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'gearscape-sync-'));
  snapshotWrites = 0;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(tmp, { recursive: true, force: true });
});

describe('createSync', () => {
  it('refuses to be built without a home directory, a window detector or an event sink', async () => {
    const { settings, store, markets, judge, http } = await startApp();
    const parts = { settings, store, markets, judge, tableOf: () => 'main', http, homedir: homeDir(), detectWindows: async () => ({ rsns: [] }), emit: () => {} };
    // The mistake this catches: passing os.homedir instead of os.homedir().
    expect(() => createSync({ ...parts, homedir: () => homeDir() })).toThrow(TypeError);
    expect(() => createSync({ ...parts, homedir: '' })).toThrow(TypeError);
    expect(() => createSync({ ...parts, detectWindows: undefined })).toThrow(TypeError);
    expect(() => createSync({ ...parts, emit: undefined })).toThrow(TypeError);
    expect(() => createSync({ ...parts, onSnapshot: null })).toThrow(TypeError);
    expect(() => createSync({ ...parts, missed: null })).toThrow(TypeError);
    // The clock, the interval functions and who is told of a snapshot have defaults.
    expect(() => createSync(parts)).not.toThrow();
  });

  it('reports nothing before the first cycle', async () => {
    const { sync } = await startApp();
    expect(sync.state()).toEqual({
      activeId: null,
      mode: 'auto',
      reason: 'none',
      online: [],
      runelite: { dir: null, exists: false, hasProfiles: false, hasExporter: false },
      providers: {
        hiscores: { at: null, error: null },
        runelite: { at: null, error: null },
        exporter: { at: null, error: null },
      },
      otherSave: false,
      leftOut: [],
      ownSaid: null,
      cycles: 0,
    });
  });
});

describe('refresh: local providers', () => {
  it('creates the accounts RuneLite knows and shows the one that is logged in', async () => {
    await installRunelite();
    const { sync, store, payloads } = await startApp();

    const state = await sync.refresh();

    expect(store.list().map((account) => account.id).sort()).toEqual([IRON_ID, MAIN_ID, LEGACY_ID].sort());
    expect(state).toEqual({
      activeId: MAIN_ID,
      mode: 'auto',
      reason: 'exporter',
      online: [MAIN_ID],
      runelite: { dir: runeliteDir(), exists: true, hasProfiles: true, hasExporter: true },
      providers: {
        hiscores: { at: START, error: null },
        runelite: { at: START, error: null },
        exporter: { at: START, error: null },
      },
      otherSave: false,
      leftOut: [],
      ownSaid: null,
      cycles: 1,
    });
    expect(sync.state()).toEqual(state);
    expect(payloads('sync-status').at(-1)).toEqual(state);

    // Every provider's data ended up on the account it belongs to.
    const main = store.get(MAIN_ID);
    expect(main).toMatchObject({ rsn: 'Test Main', mode: 'main', modeSource: 'exporter' });
    // The bank's own lastSeenTimestamp in the snapshot, 42 s before the snapshot was written.
    expect(main.sections.bank).toMatchObject({ source: 'exporter', at: MAIN_SNAPSHOT_AT - 42_000 });
    expect(main.sections.rlKillcount).toMatchObject({ source: 'runelite', at: CONFIG_SAVED_AT });
    expect(main.sections.rlKillcount.value.vorkath).toBe(212);
    expect(main.sections.skills.source).toBe('exporter');
    expect(main.sections.activities).toMatchObject({ source: 'hiscores', at: START });

    const iron = store.get(IRON_ID);
    expect(iron).toMatchObject({ rsn: 'Iron Tester', mode: 'ironman' });
    expect(iron.sections.equipment.source).toBe('exporter');
    expect(iron.sections.bank).toBeUndefined(); // never opened in RuneLite: unknown, not empty

    const legacy = store.get(LEGACY_ID);
    expect(legacy).toMatchObject({ rsn: 'Legacy One', mode: 'unknown' });
    expect(legacy.sections.rlKillcount.value).toEqual({ zulrah: 40 });
  });

  it('takes the account from the window title when no exporter snapshot is fresh', async () => {
    await installRunelite();
    const { sync, windows } = await startApp({ time: MAIN_SNAPSHOT_AT + 10 * MINUTE });
    // "Somebody Else" is a title the app has no account for, such as a browser tab named RuneLite.
    windows.rsns = ['Somebody Else', 'iron tester'];

    const state = await sync.refresh();

    expect(state).toMatchObject({ activeId: IRON_ID, mode: 'auto', reason: 'window', online: [IRON_ID] });
  });

  // What a client does while its account is played: rewrite the account's file and latest.json.
  async function play(fixture, fileName, at) {
    const snapshot = { ...fixtureJson(fixture), timestamp: at };
    await writeSnapshot(fileName, snapshot);
    await writeSnapshot('latest.json', snapshot);
  }

  it('stays on the account it shows while a second client is logged in, and moves on when the first is closed', async () => {
    await installRunelite();
    const { sync, clock, windows, switches } = await startApp();
    windows.rsns = ['Test Main'];
    await sync.refresh();

    // A second client logs in on Iron Tester. Both are played, so both files keep being rewritten.
    clock.time = START + 20_000;
    windows.rsns = ['Test Main', 'Iron Tester'];
    await play('exporter-logged-in', 'Test Main.json', clock.time - 3000);
    await play('exporter-bank-unloaded', 'Iron Tester.json', clock.time - 1000);
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [IRON_ID, MAIN_ID] });

    // Test Main's client is closed. Its file stays as it is, 23 seconds old, and still says LOGGED_IN.
    clock.time = START + 40_000;
    windows.rsns = ['Iron Tester'];
    await play('exporter-bank-unloaded', 'Iron Tester.json', clock.time - 1000);
    expect(await sync.refresh()).toMatchObject({ activeId: IRON_ID, reason: 'exporter', online: [IRON_ID] });
    expect(switches()).toEqual([MAIN_ID, IRON_ID]);
  });

  // The plugin stops writing a file when its account logs out, and the file goes on saying
  // LOGGED_IN. Counted for its two and a half minutes regardless, it would hold the app on the
  // old account.
  it('follows a relog to another account in the same client on the next cycle', async () => {
    await installRunelite();
    const { sync, clock, windows, switches } = await startApp();
    windows.rsns = ['Test Main'];
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [MAIN_ID] });

    // The player logs out and logs in as Iron Tester: one window, now titled for Iron Tester.
    // Test Main's file is left as it was, 50 seconds old by the time of the next cycle.
    clock.time = START + 20_000;
    await play('exporter-bank-unloaded', 'Iron Tester.json', clock.time - 2000);
    windows.rsns = ['Iron Tester'];

    expect(await sync.refresh()).toMatchObject({ activeId: IRON_ID, reason: 'exporter', online: [IRON_ID] });
    expect(switches()).toEqual([MAIN_ID, IRON_ID]);
  });

  it('follows a relog before the new account has an exporter snapshot, by the window title alone', async () => {
    await installRunelite();
    const { sync, clock, windows } = await startApp();
    windows.rsns = ['Test Main'];
    await sync.refresh();

    // Logged in as Legacy One a moment ago: the plugin has written nothing for that account yet.
    clock.time = START + 20_000;
    windows.rsns = ['Legacy One'];

    expect(await sync.refresh()).toMatchObject({ activeId: LEGACY_ID, reason: 'window', online: [LEGACY_ID] });
  });

  // Where the window titles cannot be read (not Windows, PowerShell blocked) the same relog is
  // followed only once the old account's file is two and a half minutes old.
  it('without window titles, keeps the old account of a relog until its snapshot is two and a half minutes old', async () => {
    await installRunelite();
    const { sync, clock, detectWindows } = await startApp();
    detectWindows.mockRejectedValue(new Error('powershell is not available'));
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, online: [MAIN_ID] });

    clock.time = MAIN_SNAPSHOT_AT + ONLINE_WINDOW - 1;
    await play('exporter-bank-unloaded', 'Iron Tester.json', clock.time - 2000);
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [IRON_ID, MAIN_ID] });

    clock.time = MAIN_SNAPSHOT_AT + ONLINE_WINDOW;
    expect(await sync.refresh()).toMatchObject({ activeId: IRON_ID, reason: 'exporter', online: [IRON_ID] });
  });

  it('counts a logged-in snapshot for two and a half minutes when no RuneLite window is found', async () => {
    await installRunelite();
    const { sync, clock } = await startApp();
    const online = async () => (await sync.refresh()).online;

    clock.time = MAIN_SNAPSHOT_AT + ONLINE_WINDOW - 1;
    expect(await online()).toEqual([MAIN_ID]);
    clock.time = MAIN_SNAPSHOT_AT + ONLINE_WINDOW;
    expect(await online()).toEqual([]);
  });

  // The window must not end where the plugin's own heartbeat does. A player who stands still gets
  // a new file only every two minutes, so with a window of two minutes exactly, the cycle that
  // falls just before that write would find the file too old and show the player as logged out.
  it('still counts a player who stands idle when the file is as old as the plugin lets it get', async () => {
    await installRunelite();
    const { sync, clock } = await startApp();

    clock.time = MAIN_SNAPSHOT_AT + OLDEST_LIVE_SNAPSHOT;
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [MAIN_ID] });

    // And one whole sync cycle later, in case the write or the timer was late.
    clock.time = MAIN_SNAPSHOT_AT + OLDEST_LIVE_SNAPSHOT + 20_000;
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [MAIN_ID] });
    expect(ONLINE_WINDOW).toBeGreaterThan(OLDEST_LIVE_SNAPSHOT + 20_000);
  });

  it('counts a fresh snapshot as logged out when RuneLite windows exist and none carries its name', async () => {
    await installRunelite();
    const { sync, clock, windows } = await startApp();
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, online: [MAIN_ID] });

    // The player logged out: the client stands at its login screen, titled "RuneLite". The
    // snapshot is 50 seconds old and says LOGGED_IN. Nobody is logged in, and the app keeps
    // showing the account, now as the one that was active last.
    clock.time = START + 20_000;
    windows.running = true;
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'last', online: [] });

    // A window that names somebody the app has no account for changes nothing about that.
    windows.rsns = ['Somebody Else'];
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'last', online: [] });

    // The name is compared the way the game compares names.
    windows.rsns = ['test_main'];
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [MAIN_ID] });

    // An idle second client is listed through its window title, without a fresh snapshot.
    windows.rsns = ['Test Main', 'Iron Tester'];
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [MAIN_ID, IRON_ID] });
  });

  // RuneLite keeps all accounts in one profile file and saves it every few minutes. A bank the
  // plugin last saw two days ago must not lose to the date of that file while the plugin is reporting.
  it('keeps the exporter bank while the plugin is reporting, however long ago the bank was opened', async () => {
    await writeProfile({ savedAt: START - 5 * MINUTE });
    const snapshot = fixtureJson('exporter-logged-in');
    snapshot.timestamp = START - 1000;
    snapshot.bank.lastSeenTimestamp = START - 47 * HOUR;
    await writeSnapshot('latest.json', snapshot);
    const { sync, store, clock } = await startApp();

    await sync.refresh();
    expect(store.get(MAIN_ID).sections.bank).toMatchObject({ source: 'exporter', at: START - 47 * HOUR });

    // RuneLite saves again, with one more kill: the file is read, and the bank is still the exporter's.
    clock.time = START + 20_000;
    await writeSnapshot('latest.json', { ...snapshot, timestamp: clock.time - 1000 });
    const oneMoreKill = fixtureText('rsprofile.properties').replace('vorkath=212', 'vorkath=213');
    await writeProfile({ text: oneMoreKill, savedAt: clock.time - 1000 });
    await sync.refresh();
    expect(store.get(MAIN_ID).sections.rlKillcount.value.vorkath).toBe(213);
    expect(store.get(MAIN_ID).sections.bank).toMatchObject({ source: 'exporter', at: START - 47 * HOUR });
  });

  it('hands the bank to Quest Helper once the plugin has been silent for a day', async () => {
    // The plugin was removed: its last file is 25 hours old. RuneLite saved the profile 5 minutes ago.
    await writeProfile({ savedAt: START - 5 * MINUTE });
    const last = fixtureJson('exporter-logged-in');
    last.timestamp = START - 25 * HOUR;
    // Every container the plugin had seen, storage included, was seen before that file was written.
    for (const container of Object.values(last)) {
      if (container?.lastSeenTimestamp > 0) container.lastSeenTimestamp = last.timestamp - 42_000;
    }
    await writeSnapshot('Test Main.json', last);
    const { sync, store } = await startApp();

    await sync.refresh();

    expect(store.get(MAIN_ID).sections.bank).toMatchObject({ source: 'questhelper', at: START - 5 * MINUTE });
    // The hiscores were asked whose save that file shows, and are a day newer than it.
    expect(store.get(MAIN_ID).sections.skills).toMatchObject({ source: 'hiscores', at: START });
  });

  // Review Focus 5: no RuneLite directory.
  it('completes a cycle when the RuneLite directory does not exist', async () => {
    const { sync, store, payloads, asked } = await startApp();

    const state = await sync.refresh();

    expect(state).toEqual({
      otherSave: false,
      leftOut: [],
      ownSaid: null,
      activeId: null,
      mode: 'auto',
      reason: 'none',
      online: [],
      runelite: { dir: runeliteDir(), exists: false, hasProfiles: false, hasExporter: false },
      providers: {
        hiscores: { at: null, error: null },
        runelite: { at: null, error: null },
        exporter: { at: null, error: null },
      },
      // Nothing was found, and that is known now: the cycle counts.
      cycles: 1,
    });
    expect(store.list()).toEqual([]);
    expect(payloads('sync-status')).toEqual([state]);
    expect(payloads('account-changed')).toEqual([]);
    expect(asked()).toEqual([]);
  });

  // Review Focus 5: truncated JSON files in userData.
  it('starts from truncated settings and account files as if they were absent', async () => {
    await mkdir(accountsDir(), { recursive: true });
    await writeFile(settingsFile(), '{"selectedAccountId":"48211903377');
    await writeFile(path.join(accountsDir(), `${MAIN_ID}.json`), '{"id":"4821190337705318402","rsn":"Test Ma');
    await installRunelite();
    const { sync, settings, store } = await startApp();
    expect(store.list()).toEqual([]);
    expect(settings.get().selectedAccountId).toBeNull();

    const state = await sync.refresh();

    expect(state).toMatchObject({ activeId: MAIN_ID, mode: 'auto', reason: 'exporter' });
    // The damaged account file was replaced by a good one.
    const reloaded = createAccountStore(accountsDir());
    await reloaded.load();
    expect(reloaded.get(MAIN_ID).rsn).toBe('Test Main');
  });

  it('uses the RuneLite directory from the settings when one is set', async () => {
    const custom = path.join(tmp, 'portable', 'runelite');
    await installRunelite(custom);
    const { sync, settings } = await startApp();
    await settings.set({ runeliteDir: custom });

    const state = await sync.refresh();

    expect(state.runelite).toEqual({ dir: custom, exists: true, hasProfiles: true, hasExporter: true });
    expect(state.activeId).toBe(MAIN_ID);
  });

  it('keeps the other providers working when the RuneLite config cannot be read', async () => {
    // A broken \u escape in a key the reader accepts: java.util.Properties would refuse this file too.
    await writeProfile({ text: 'rsprofile.rsprofile.Aph4gRFP.displayName=Test \\u12G4\n' });
    await writeSnapshot('Test Main.json', fixtureJson('exporter-logged-in'));
    const { sync, store, windows, clock } = await startApp();
    windows.rsns = ['Test Main'];

    const state = await sync.refresh();

    expect(state.providers.runelite).toEqual({ at: null, error: 'Malformed \\uxxxx encoding.' });
    expect(state.providers.exporter).toEqual({ at: START, error: null });
    // Without the config there is no account hash, so the exporter's account goes by its name.
    expect(state).toMatchObject({ activeId: 'rsn:test main', reason: 'exporter', online: ['rsn:test main'] });
    expect(store.get('rsn:test main').sections.activities.source).toBe('hiscores');

    // Once the file is readable again the error is gone and the account moves to its hash id.
    await writeProfile({ savedAt: START });
    const later = await sync.refresh();
    expect(later.providers.runelite).toEqual({ at: START, error: null });
    expect(later.activeId).toBe(MAIN_ID);

    // A failure after that keeps the time of the last good read, so its age can still be shown.
    await writeProfile({ text: 'rsprofile.rsprofile.Aph4gRFP.displayName=Test \\u12G4\n', savedAt: START + MINUTE });
    clock.time = START + MINUTE;
    const broken = await sync.refresh();
    expect(broken.providers.runelite).toEqual({ at: START, error: 'Malformed \\uxxxx encoding.' });
    expect(broken.activeId).toBe(MAIN_ID);
  });

  it('skips an exporter snapshot whose name is blank once normalised', async () => {
    await installRunelite();
    // Newer than Test Main's snapshot, so it is the first one the cycle looks at.
    await writeSnapshot('_.json', { ...fixtureJson('exporter-logged-in'), rsn: '_', timestamp: START - 1000 });
    const { sync, store } = await startApp();

    const state = await sync.refresh();

    expect(state.providers.exporter).toEqual({ at: START, error: null });
    expect(state).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [MAIN_ID] });
    expect(store.list()).toHaveLength(3);
  });

  it('treats a window detector that fails as no windows and carries on', async () => {
    await installRunelite();
    const { sync, detectWindows } = await startApp();
    detectWindows.mockRejectedValue(new Error('powershell is not available'));

    const state = await sync.refresh();

    // The steps after the window detection still ran: the account was resolved and looked up.
    expect(state).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [MAIN_ID] });
    expect(state.providers.hiscores).toEqual({ at: START, error: null });
  });

  it('does not take a client at the login screen for a logged-in account', async () => {
    await writeProfile();
    await writeSnapshot('Test Main.json', { ...fixtureJson('exporter-logged-in'), gameState: 'LOGIN_SCREEN' });
    const { sync, store } = await startApp();

    const state = await sync.refresh();

    expect(state).toMatchObject({ activeId: null, reason: 'none', online: [] });
    expect(store.get(MAIN_ID).sections.bank.source).toBe('exporter'); // the snapshot's data is used all the same
  });

  it('applies the remaining accounts when one cannot be saved, and tries that one again', async () => {
    await installRunelite();
    const { sync, store } = await startApp();
    const apply = store.apply;
    let diskFull = true;
    vi.spyOn(store, 'apply').mockImplementation(async (partial) => {
      if (diskFull && partial.rsn === 'Test Main') throw new Error('ENOSPC: no space left on device');
      return apply(partial);
    });

    const failed = await sync.refresh();
    expect(failed.providers.runelite).toEqual({ at: null, error: 'ENOSPC: no space left on device' });
    expect(failed.providers.exporter).toEqual({ at: null, error: 'ENOSPC: no space left on device' });
    expect(store.list().map((account) => account.id).sort()).toEqual([IRON_ID, LEGACY_ID].sort());
    expect(store.get(IRON_ID).sections.equipment.source).toBe('exporter');

    // Nothing on disk changed, but what failed was not marked as done.
    diskFull = false;
    const recovered = await sync.refresh();
    expect(recovered.providers.runelite).toEqual({ at: START, error: null });
    expect(recovered.providers.exporter).toEqual({ at: START, error: null });
    expect(recovered.activeId).toBe(MAIN_ID);
    expect(store.get(MAIN_ID).sections.bank.source).toBe('exporter');
  });

  // Review Focus 2 at the level of the whole cycle: a plugin update to schema 2 is reported, not read.
  it('surfaces an unsupported exporter schema and still reads the files it understands', async () => {
    await writeProfile();
    await writeSnapshot('latest.json', fixtureJson('exporter-schema-2'));
    await writeSnapshot('Iron Tester.json', fixtureJson('exporter-bank-unloaded'));
    const { sync, store } = await startApp({ time: IRON_SNAPSHOT_AT + 30_000 });

    const state = await sync.refresh();

    expect(state.providers.exporter).toEqual({
      at: IRON_SNAPSHOT_AT + 30_000,
      error: 'Account Data Exporter schema 2.0.0 is not supported',
    });
    expect(state).toMatchObject({ activeId: IRON_ID, reason: 'exporter' });
    expect(store.get(IRON_ID).sections.equipment.source).toBe('exporter');
    expect(store.get(MAIN_ID).sections.inventory).toBeUndefined();
  });

  it('clears the exporter error when the plugin folder is gone', async () => {
    await writeProfile();
    await writeSnapshot('latest.json', fixtureJson('exporter-schema-2'));
    const { sync } = await startApp();
    expect((await sync.refresh()).providers.exporter.error).toMatch(/schema 2\.0\.0/);

    await rm(path.join(runeliteDir(), 'account-data-exporter'), { recursive: true });
    const state = await sync.refresh();

    expect(state.runelite.hasExporter).toBe(false);
    expect(state.providers.exporter).toEqual({ at: START, error: null });
  });

  // The watch of the offers looks more often (exchange/watch.js), and gives what it read since it was last asked.
  it('takes in what was missed between two looks, in the order it came, and nothing of it twice', async () => {
    await installRunelite();
    await writeProfile({ text: withoutOtherModes() });
    const kept = [];
    const told = [];
    const app = await startApp({
      missed: (name, before) => (name === 'test main' ? kept.splice(0).filter(({ timestamp }) => timestamp < before) : []),
      onSnapshot: ({ id }, { timestamp }) => { if (id === MAIN_ID) told.push((timestamp - MAIN_SNAPSHOT_AT) / 1000); },
    });
    const { sync, clock, store } = app;
    const keep = (...seconds) => kept.push(...seconds.map((each) => parseExporterSnapshot({ ...fixtureJson('exporter-logged-in'), timestamp: MAIN_SNAPSHOT_AT + each * 1000 })));
    const write = (seconds) => writeSnapshot('Test Main.json', { ...fixtureJson('exporter-logged-in'), timestamp: MAIN_SNAPSHOT_AT + seconds * 1000 });
    await sync.refresh();
    await sync.refresh();
    expect(store.get(MAIN_ID).sections.skills.at).toBe(MAIN_SNAPSHOT_AT);
    told.length = 0;

    // One from before the last look, the last one itself, two that were missed, and the one of now.
    clock.time += 20_000;
    keep(-3, 0, 10, 13, 16);
    await write(16);
    await sync.refresh();
    expect(told).toEqual([10, 13, 16]);
    expect(store.get(MAIN_ID).sections.skills.at).toBe(MAIN_SNAPSHOT_AT + 16_000);

    // What came while the account was hidden is never made up for.
    told.length = 0;
    await sync.hide(MAIN_ID);
    keep(22, 25);
    await write(28);
    await sync.refresh();
    await sync.show(MAIN_ID);
    await sync.refresh();
    expect(told).toEqual([28]);
  });

  it('applies local data only when a file changed', async () => {
    await installRunelite();
    const { sync, store, clock } = await startApp();
    const apply = vi.spyOn(store, 'apply');
    await sync.refresh();
    // Three accounts from the config, two exporter snapshots, and hiscores for each of those two.
    expect(apply).toHaveBeenCalledTimes(7);
    const revisions = () => store.list().map((account) => [account.id, account.revision]).sort();
    const before = revisions();

    // Nothing on disk changed: same config mtime, same snapshot timestamps, hiscores still fresh.
    apply.mockClear();
    clock.time = START + MINUTE;
    const idle = await sync.refresh();
    expect(apply).not.toHaveBeenCalled();
    expect(revisions()).toEqual(before);
    expect(idle.providers.runelite).toEqual({ at: START + MINUTE, error: null }); // checked, nothing new

    // The plugin wrote a newer snapshot for one account.
    const newer = { ...fixtureJson('exporter-logged-in'), timestamp: START + 90_000 };
    await writeSnapshot('Test Main.json', newer);
    await writeSnapshot('latest.json', newer);
    clock.time = START + 2 * MINUTE;
    await sync.refresh();
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0][0].rsn).toBe('Test Main');
    expect(store.get(MAIN_ID).sections.skills.at).toBe(START + 90_000);

    // RuneLite saved its config with nothing new in it, as it does every few minutes. The file is
    // read, but no account changes and every section keeps the date it had.
    apply.mockClear();
    const changes = [];
    store.onChange((account) => changes.push(account.rsn));
    const settled = revisions();
    await writeProfile({ savedAt: START + 3 * MINUTE });
    clock.time = START + 4 * MINUTE;
    await sync.refresh();
    expect(apply.mock.calls.map(([partial]) => partial.rsn)).toEqual(['Test Main', 'Iron Tester', 'Legacy One']);
    expect(changes).toEqual([]);
    expect(revisions()).toEqual(settled);
    expect(store.get(LEGACY_ID).sections.rlKillcount.at).toBe(CONFIG_SAVED_AT);

    // Same modification time, different size: still a changed file. Only the account whose data
    // changed is touched, and the changed section takes the date of that save.
    apply.mockClear();
    const longer = `${fixtureText('rsprofile.properties')}killcount.rsprofile.Qm7_xK2a.vorkath=3\n`;
    await writeProfile({ text: longer, savedAt: START + 3 * MINUTE });
    await sync.refresh();
    expect(apply).toHaveBeenCalledTimes(3);
    expect(changes).toEqual(['Legacy One']);
    expect(store.get(LEGACY_ID).sections.rlKillcount).toMatchObject({
      value: { zulrah: 40, vorkath: 3 },
      at: START + 3 * MINUTE,
    });
    expect(store.get(MAIN_ID).sections.rlKillcount.at).toBe(CONFIG_SAVED_AT);
  });
});

describe('select', () => {
  it('overrides detection, ignores an unknown id, and returns to detection with null', async () => {
    await installRunelite();
    const { sync, settings } = await startApp();
    await sync.refresh();

    const manual = await sync.select(IRON_ID);
    expect(manual).toMatchObject({ activeId: IRON_ID, mode: 'manual', reason: 'manual', online: [MAIN_ID] });
    expect(settings.get().selectedAccountId).toBe(IRON_ID);
    // The choice outlives the next cycle, although Test Main is the one logged in.
    expect(await sync.refresh()).toMatchObject({ activeId: IRON_ID, mode: 'manual' });

    for (const unknown of ['no-such-account', undefined, 42, {}]) {
      expect(await sync.select(unknown)).toMatchObject({ activeId: IRON_ID, mode: 'manual' });
    }
    expect(settings.get().selectedAccountId).toBe(IRON_ID);

    const auto = await sync.select(null);
    expect(auto).toMatchObject({ activeId: MAIN_ID, mode: 'auto', reason: 'exporter' });
    expect(settings.get().selectedAccountId).toBeNull();

    // The selection is on disk for the next start.
    await sync.select(LEGACY_ID);
    const reopened = createSettings(settingsFile());
    expect((await reopened.load()).selectedAccountId).toBe(LEGACY_ID);
  });

  it('announces each switch once and remembers the last active account', async () => {
    await installRunelite();
    const { sync, settings, payloads, events, switches } = await startApp();

    await sync.refresh();
    // Once as it is chosen, while its snapshot waits for the hiscores, and once as they let it in.
    const first = [{ activeId: MAIN_ID }, { activeId: MAIN_ID }];
    expect(payloads('account-changed')).toEqual(first);
    await sync.refresh();
    expect(payloads('account-changed')).toEqual(first);
    expect(settings.get().lastActiveAccountId).toBe(MAIN_ID);

    const before = events.length;
    const state = await sync.select(IRON_ID);
    expect(events.slice(before)).toEqual([
      { event: 'account-changed', payload: { activeId: IRON_ID } },
      { event: 'sync-status', payload: state },
    ]);
    await sync.select(IRON_ID);
    await sync.refresh();
    expect(payloads('account-changed')).toEqual([...first, { activeId: IRON_ID }]);
    expect(switches()).toEqual([MAIN_ID, IRON_ID]);

    const reopened = createSettings(settingsFile());
    expect((await reopened.load()).lastActiveAccountId).toBe(IRON_ID);
  });

  it('falls back to the last active account when nobody is logged in and no default is set', async () => {
    await installRunelite();
    // Half an hour after the last client was closed: nothing is detected.
    const first = await startApp({ time: MAIN_SNAPSHOT_AT + 30 * MINUTE });
    expect(await first.sync.refresh()).toMatchObject({ activeId: null, reason: 'none' });
    await first.sync.select(IRON_ID);
    expect(await first.sync.select(null)).toMatchObject({ activeId: IRON_ID, mode: 'auto', reason: 'last' });

    // The next start of the app.
    const second = await startApp({ time: MAIN_SNAPSHOT_AT + 60 * MINUTE });
    expect(await second.sync.refresh()).toMatchObject({ activeId: IRON_ID, mode: 'auto', reason: 'last', online: [] });
  });

  // The default account is what the user set, so it wins over what the app remembers.
  it('shows the default account, not the last active one, while nobody is logged in', async () => {
    await installRunelite();
    const first = await startApp();
    expect(await first.sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter' });
    expect(first.settings.get().lastActiveAccountId).toBe(MAIN_ID);
    await first.settings.set({ defaultAccountId: IRON_ID });
    // While Test Main is logged in, it is still the one shown.
    expect(await first.sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter' });

    // Half an hour later nobody is logged in.
    first.clock.time = MAIN_SNAPSHOT_AT + 30 * MINUTE;
    expect(await first.sync.refresh()).toMatchObject({ activeId: IRON_ID, mode: 'auto', reason: 'default', online: [] });

    // The same on the next start of the app, with Test Main stored as the account that was active last.
    const second = await startApp({ time: MAIN_SNAPSHOT_AT + 60 * MINUTE });
    await second.settings.set({ lastActiveAccountId: MAIN_ID });
    expect(await second.sync.refresh()).toMatchObject({ activeId: IRON_ID, reason: 'default' });
  });

  it('still switches accounts when the settings file cannot be written', async () => {
    await installRunelite();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sync, settings } = await startApp();
    // What settings.set() does on a full or read-only disk: the change is in memory, the save rejects.
    const save = settings.set;
    vi.spyOn(settings, 'set').mockImplementation(async (patch) => {
      await save(patch);
      throw Object.assign(new Error("ENOSPC: no space left on device, write 'C:\\GearScape\\settings.json'"), { code: 'ENOSPC' });
    });

    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID });
    expect(await sync.select(IRON_ID)).toMatchObject({ activeId: IRON_ID, mode: 'manual' });
    expect(errors).toHaveBeenCalledWith('Could not save settings:', 'ENOSPC');
  });
});

describe('refresh: hiscores', () => {
  it('asks for the active account every 15 minutes, and for another one once, whose first snapshot waits', async () => {
    await installRunelite();
    const { sync, store, clock, asked } = await startApp();

    await sync.refresh();
    const first = [hiscoresUrl('Test Main'), hiscoresUrl('Iron Tester')];
    expect(asked()).toEqual(first);
    expect(store.get(MAIN_ID).sections.activities.value.Zulrah).toBeGreaterThan(0);
    expect(store.get(IRON_ID).sections.activities).toMatchObject({ at: START, source: 'hiscores' });
    expect(store.get(LEGACY_ID).sections.activities).toBeUndefined();

    clock.time = START + 15 * MINUTE - 1;
    await sync.refresh();
    expect(asked()).toEqual(first);

    clock.time = START + 15 * MINUTE;
    const state = await sync.refresh();
    expect(asked()).toEqual([...first, hiscoresUrl('Test Main')]);
    expect(state.providers.hiscores).toEqual({ at: START + 15 * MINUTE, error: null });
    expect(store.get(MAIN_ID).sections.activities.at).toBe(START + 15 * MINUTE);
  });

  it('fetches for the newly selected account and reports the status of the account shown', async () => {
    await installRunelite();
    const { sync, store, clock, asked } = await startApp();
    await sync.refresh();
    const legacy = () => asked('Legacy One').slice(0, 1);

    // Switching alone asks nothing: the stored snapshot is shown at once.
    const selected = await sync.select(LEGACY_ID);
    expect(legacy()).toEqual([]);
    expect(selected.providers.hiscores).toEqual({ at: null, error: null });

    clock.time = START + MINUTE;
    const state = await sync.refresh();
    expect(legacy()).toEqual([hiscoresUrl('Legacy One')]);
    expect(state.providers.hiscores).toEqual({ at: START + MINUTE, error: null });
    expect(store.get(LEGACY_ID).sections.activities.at).toBe(START + MINUTE);

    // Back on Test Main the status is that account's again.
    expect((await sync.select(MAIN_ID)).providers.hiscores).toEqual({ at: START, error: null });
  });

  it('shows the age of hiscores data kept from an earlier run', async () => {
    await installRunelite();
    const first = await startApp();
    await first.sync.refresh();

    // Nothing of the exporter is there to be judged by them, so they need not be asked at once.
    await rm(path.join(runeliteDir(), 'account-data-exporter'), { recursive: true });
    const second = await startApp({ time: START + 5 * MINUTE });
    const state = await second.sync.refresh();

    expect(second.asked()).toEqual([]);
    expect(state.providers.hiscores).toEqual({ at: START, error: null });
  });

  // What is remembered of the account says whose save its snapshot shows, so nothing waits for them.
  it('asks nothing at the next start as long as the data of the earlier run is fresh, also for an account with a snapshot', async () => {
    await installRunelite();
    await (await startApp()).sync.refresh();

    const { sync, store, clock, asked } = await startApp({ time: START + MINUTE });
    for (const minutes of [1, 2, 14]) {
      clock.time = START + minutes * MINUTE;
      const written = clock.time - 5000;
      await writeSnapshot('Test Main.json', { ...fixtureJson('exporter-logged-in'), timestamp: written });
      await sync.refresh();
      expect(asked(), `${minutes} minutes`).toEqual([]);
      expect(store.get(MAIN_ID).sections.skills).toMatchObject({ source: 'exporter', at: written });
    }
    clock.time = START + 15 * MINUTE;
    await sync.refresh();
    expect(asked()).toEqual([hiscoresUrl('Test Main')]);
  });

  // It has less than is remembered: another save, or what is remembered was drawn from one.
  it('asks at once where a snapshot waits, however fresh that data is, and once a minute as long as they cannot be reached', async () => {
    await installRunelite();
    await (await startApp()).sync.refresh();

    const less = { ...fixtureJson('exporter-logged-in'), timestamp: START + MINUTE - 5000, totalXp: 5000, skills: { Attack: { level: 20, boostedLevel: 20, xp: 5000 } } };
    await writeSnapshot('Test Main.json', less);
    const { sync, store, http, clock, asked, tick } = await startApp({ time: START + MINUTE });
    http.getJson.mockImplementation(async (url) => { throw unreachable(url); });
    sync.start();
    await tick();
    expect(asked()).toEqual([hiscoresUrl('Test Main')]);
    expect(sync.state().otherSave).toMatchObject({ why: 'experience' });
    clock.time = START + 3 * MINUTE;
    await tick();
    // It was judged without them, and nothing waits any more.
    expect(asked()).toHaveLength(1);
    expect(store.get(MAIN_ID).sections.skills).toMatchObject({ source: 'exporter', at: MAIN_SNAPSHOT_AT });
  });

  it('asks again at once when the clock is set back while it runs', async () => {
    await installRunelite();
    const { sync, clock, asked, tick } = await startApp();
    sync.start();
    await tick(); // joins the cycle start() began
    clock.time = START - 60 * MINUTE;
    await tick();
    await tick();
    expect(asked().filter((url) => url === hiscoresUrl('Test Main'))).toHaveLength(2);
  });

  it('sends two status events in a cycle that asks the hiscores, so local results are not held back', async () => {
    await installRunelite();
    const { sync, clock, payloads } = await startApp();

    const state = await sync.refresh();
    const [local, complete] = payloads('sync-status');
    expect(payloads('sync-status')).toHaveLength(2);
    expect(local).toMatchObject({ activeId: MAIN_ID, providers: { hiscores: { at: null, error: null } } });
    expect(complete).toEqual(state);

    clock.time = START + MINUTE;
    await sync.refresh();
    expect(payloads('sync-status')).toHaveLength(3);
  });

  // Review Focus 1 at the level of the whole cycle: an unknown player is "not found", not a crash.
  it('records a player the hiscores do not know and does not throw', async () => {
    await installRunelite();
    const app = await startApp();
    const { sync, store, http, asked } = app;
    await withAccounts(app);
    http.getJson.mockImplementation(async (url) => {
      throw notFound(url);
    });
    // Legacy One has no mode yet, so a probe would follow if the lookup had found the player.
    await sync.select(LEGACY_ID);

    const state = await sync.refresh();

    expect(state.providers.hiscores).toEqual({ at: null, error: 'not found on hiscores' });
    expect(state.activeId).toBe(LEGACY_ID);
    expect(store.get(LEGACY_ID).sections.activities).toBeUndefined();
    // No probe: on the mode tables "not listed" would read as "main".
    expect(asked()).toEqual([hiscoresUrl('Legacy One')]);
    expect(store.get(LEGACY_ID).mode).toBe('unknown');
  });

  it('records a hiscores failure and keeps the local results', async () => {
    await installRunelite();
    const { sync, http } = await startApp();
    http.getJson.mockImplementation(async (url) => {
      throw unreachable(url);
    });

    const state = await sync.refresh();

    expect(state.providers.hiscores).toEqual({ at: null, error: 'Could not reach secure.runescape.com' });
    expect(state.providers.runelite).toEqual({ at: START, error: null });
    expect(state.providers.exporter).toEqual({ at: START, error: null });
    expect(state.activeId).toBe(MAIN_ID);

    // The error goes away with the next lookup that works.
    http.getJson.mockImplementation(everyoneIsAMain);
    expect((await sync.refresh()).providers.hiscores).toEqual({ at: START, error: null });
  });

  // Without this an account with no boss kills at all would be looked up every 20 seconds.
  it('remembers a lookup that found no ranked activity', async () => {
    await installRunelite();
    const { sync, store, http, clock, asked: allAsked, tick } = await startApp();
    const asked = () => allAsked('Test Main');
    http.getJson.mockImplementation(async (url) => {
      if (isMainTable(url)) return { ...fixtureJson('hiscores-main'), activities: [] };
      throw notFound(url);
    });
    sync.start();
    await tick(); // joins the cycle start() began
    expect(asked()).toHaveLength(1);
    expect(store.get(MAIN_ID).sections.activities).toBeUndefined();
    expect(sync.state().providers.hiscores).toEqual({ at: START, error: null });

    clock.time = START + MINUTE;
    await tick();
    expect(asked()).toHaveLength(1);

    clock.time = START + 15 * MINUTE;
    await tick();
    expect(asked()).toHaveLength(2);
  });

  it('does not trust hiscores data dated in the future', async () => {
    await installRunelite();
    const first = await startApp();
    await first.sync.refresh();
    await rm(path.join(runeliteDir(), 'account-data-exporter'), { recursive: true }); // a snapshot would be asked for anyway

    // The system clock was set back an hour: the stored capture time is now ahead of it.
    const second = await startApp({ time: START - 60 * MINUTE });
    await second.sync.refresh();

    expect(second.asked()).toEqual([hiscoresUrl('Test Main')]);
  });

  it('lets the timer retry a failed lookup after a minute and a "not found" after 15, while refresh() always asks', async () => {
    await installRunelite();
    const { sync, http, clock, asked: allAsked, tick } = await startApp();
    const asked = () => allAsked('Test Main');
    http.getJson.mockImplementation(async (url) => {
      throw unreachable(url);
    });
    sync.start();
    await tick(); // joins the cycle start() began
    expect(asked()).toHaveLength(1);

    clock.time = START + 59_000;
    await tick();
    expect(asked()).toHaveLength(1);
    clock.time = START + 60_000;
    await tick();
    expect(asked()).toHaveLength(2);

    // From here on the hiscores answer: the player is not listed.
    http.getJson.mockImplementation(async (url) => {
      throw notFound(url);
    });
    clock.time = START + 2 * MINUTE;
    await tick();
    expect(asked()).toHaveLength(3);
    clock.time = START + 16 * MINUTE;
    await tick();
    expect(asked()).toHaveLength(3);
    clock.time = START + 17 * MINUTE;
    await tick();
    expect(asked()).toHaveLength(4);

    // The user pressing Refresh is not held back by either wait.
    clock.time = START + 17 * MINUTE + 1000;
    await sync.refresh();
    expect(asked()).toHaveLength(5);
  });

  describe('while the hiscores say no', () => {
    const says = (status, retryAfterMs = null) => (url) => new HttpError(`secure.runescape.com answered HTTP ${status}`, { url, status, kind: 'status', retryAfterMs });
    const BUSY = 'secure.runescape.com answered HTTP 429';
    // The app with Test Main on screen, and hiscores that answer every request with that error.
    async function refusedBy(error) {
      await installRunelite();
      const app = await startApp();
      app.http.getJson.mockImplementation(async (url) => { throw error(url); });
      app.sync.start();
      await app.tick(); // joins the cycle start() began
      expect(app.asked('Test Main')).toHaveLength(1);
      return app;
    }
    const at = async (app, ms) => {
      app.clock.time = START + ms;
      await app.tick();
      return app.asked().length;
    };

    it('waits longer after each no, and starts anew after an answer', async () => {
      const app = await refusedBy(says(503));
      // 1, 2, 4, 8 and then 15 minutes after the one before.
      let time = 0;
      let count = 1;
      for (const minutes of [1, 2, 4, 8, 15, 15]) {
        time += minutes * MINUTE;
        expect(await at(app, time - 1), `before ${minutes}`).toBe(count);
        count += 1;
        expect(await at(app, time), `after ${minutes}`).toBe(count);
      }
      // "Not listed" is an answer, and so the next no asks for a minute again.
      app.http.getJson.mockImplementation(async (url) => { throw notFound(url); });
      expect(await at(app, (time += 15 * MINUTE))).toBe((count += 1));
      app.http.getJson.mockImplementation(async (url) => { throw says(503)(url); });
      expect(await at(app, (time += 15 * MINUTE))).toBe((count += 1));
      expect(await at(app, (time += MINUTE) - 1)).toBe(count);
      expect(await at(app, time)).toBe(count + 1);
    });

    it('asks no more for an hour when the answer says so, whoever wants it', async () => {
      const app = await refusedBy(says(429, HOUR));
      app.clock.time = START + 5 * MINUTE;
      await app.sync.refresh();
      await app.sync.select(IRON_ID);
      await app.tick();
      expect(app.sync.state()).toMatchObject({ activeId: IRON_ID, providers: { hiscores: { at: null, error: BUSY } } });
      expect(await app.sync.addByRsn('Somebody')).toEqual({ ok: false, error: 'busy' });
      expect(await at(app, HOUR - 1)).toBe(1);

      app.http.getJson.mockImplementation(everyoneIsAMain);
      expect(await at(app, HOUR)).toBeGreaterThan(1);
      expect(app.sync.state().providers.hiscores).toEqual({ at: START + HOUR, error: null });
      expect(await app.sync.addByRsn('Somebody')).toMatchObject({ ok: true });
    });

    it('waits for a name that was typed as for any other', async () => {
      const { sync, http, clock, asked } = await startApp();
      http.getJson.mockImplementation(async (url) => { throw says(503)(url); });
      expect(await sync.addByRsn('Test Main')).toEqual({ ok: false, error: 'network' });
      expect(await sync.addByRsn('Test Main')).toEqual({ ok: false, error: 'busy' });
      expect(asked()).toHaveLength(1);
      // A name that cannot be one is said to be so all the same.
      expect(await sync.addByRsn('no such name at all')).toEqual({ ok: false, error: 'invalid' });
      http.getJson.mockImplementation(everyoneIsAMain);
      clock.time = START + MINUTE;
      expect(await sync.addByRsn('Test Main')).toMatchObject({ ok: true });
      // An answer starts it anew.
      http.getJson.mockImplementation(async (url) => { throw says(503)(url); });
      expect(await sync.addByRsn('Somebody')).toEqual({ ok: false, error: 'network' });
      clock.time = START + 2 * MINUTE;
      expect(await sync.addByRsn('Somebody')).toEqual({ ok: false, error: 'network' });
    });

    it('looks for no mode either, and does once they answer again', async () => {
      await installRunelite();
      const app = await startApp();
      await withAccounts(app);
      app.http.getJson.mockImplementation(async (url) => { throw (isMainTable(url) ? notFound : says(503))(url); });
      await app.store.apply({ accountId: LEGACY_ID, rsn: 'Legacy One', sections: { activities: { value: { Zulrah: 5 }, at: START, source: 'hiscores' } } });
      await app.sync.select(LEGACY_ID);
      await app.sync.refresh();
      expect(app.asked()).toEqual([hiscoresUrl('Legacy One', 'ultimate')]);
      await app.sync.refresh();
      expect(app.asked()).toHaveLength(1);
      expect(app.sync.state().providers.hiscores.error).toBe('secure.runescape.com answered HTTP 503');

      app.http.getJson.mockImplementation(everyoneIsAMain);
      app.clock.time = START + MINUTE;
      await app.sync.refresh();
      expect(app.store.get(LEGACY_ID).mode).toBe('main');
    });

    it('goes by the pace for no fault of its own, and by a minute for one the hiscores never heard of', async () => {
      const app = await refusedBy(unreachable);
      // Without a network the hiscores said nothing: a minute each time, and "Sync now" goes past it.
      const ofMain = () => app.asked('Test Main').length;
      for (const minute of [1, 2, 3, 4]) {
        await at(app, minute * MINUTE);
        expect(ofMain()).toBe(minute + 1);
      }
      await app.sync.refresh();
      expect(ofMain()).toBe(6);
      // An answer that could not be stored is an answer all the same.
      app.http.getJson.mockImplementation(everyoneIsAMain);
      const apply = vi.spyOn(app.store, 'apply').mockRejectedValue(new Error('the disk is full'));
      await app.sync.refresh();
      expect(app.sync.state().providers.hiscores.error).toBe('the disk is full');
      await app.sync.refresh();
      expect(ofMain()).toBe(8);
      apply.mockRestore();
    });

    it('asks again at once when the clock was set back', async () => {
      const app = await refusedBy(says(429, HOUR));
      expect(await at(app, -24 * HOUR)).toBe(2);
    });

    // They wait for the hiscores (onSnapshot), and a no for an hour would keep them waiting for as long.
    it('counts as asked for the snapshots that wait', async () => {
      await installRunelite();
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      await app.settings.set({ selectedAccountId: IRON_ID });
      app.http.getJson.mockImplementation(async (url) => { throw says(429, HOUR)(url); });
      await app.sync.refresh();
      expect(app.asked()).toEqual([hiscoresUrl('Iron Tester')]);
      // Neither waits any more, though nobody answered. RuneLite knows another mode of Test Main, so that one can be of it.
      const last = new Map(onSnapshot.mock.calls.map(([account, , { use, why }]) => [account.id, [use, why]]));
      expect(last).toEqual(new Map([[IRON_ID, ['take', null]], [MAIN_ID, ['hold', 'first-sight']]]));
      expect(app.judge.waiting()).toEqual([]);
    });
  });

  it('puts the data on the active account even when another account has the same name', async () => {
    const { sync, store, clock } = await startApp();
    // A name that moved from one game account to another: both snapshots still carry it.
    await store.apply({ accountHash: '111', rsn: 'Test Main', sections: {} });
    clock.time = START + 1000;
    await store.apply({ accountHash: '222', rsn: 'Test Main', sections: {} });
    await sync.select('111');

    await sync.refresh();

    expect(store.get('111').sections.activities.source).toBe('hiscores');
    expect(store.get('222').sections.activities).toBeUndefined();
  });
});

describe('refresh: account mode from the hiscores', () => {
  it('probes the mode once for an account without an exporter snapshot', async () => {
    await installRunelite();
    const app = await startApp();
    const { sync, store, http, clock, asked } = app;
    await withAccounts(app);
    http.getJson.mockImplementation(async (url) => {
      if (isMainTable(url) || url === hiscoresUrl('Legacy One', 'ironman')) return fixtureJson('hiscores-main');
      throw notFound(url);
    });
    await sync.select(LEGACY_ID);

    await sync.refresh();

    expect(asked()).toEqual([
      hiscoresUrl('Legacy One'),
      hiscoresUrl('Legacy One', 'ultimate'),
      hiscoresUrl('Legacy One', 'hardcore'),
      hiscoresUrl('Legacy One', 'ironman'),
    ]);
    expect(store.get(LEGACY_ID)).toMatchObject({ mode: 'ironman', modeSource: 'hiscores', rsn: 'Legacy One' });

    clock.time = START + 20 * MINUTE;
    await sync.refresh();
    expect(asked().slice(4)).toEqual([hiscoresUrl('Legacy One')]);

    // The next run of the app has nothing to ask: the data is fresh and the mode is known.
    const next = await startApp({ time: START + 21 * MINUTE });
    expect(await next.sync.refresh()).toMatchObject({ activeId: LEGACY_ID });
    expect(next.asked()).toEqual([]);
  });

  it('leaves a failed probe to the next refresh or the next start, not to the timer', async () => {
    await installRunelite();
    const first = await startApp();
    first.sync.start();
    await withAccounts(first);
    let modeTables = unreachable;
    first.http.getJson.mockImplementation(async (url) => {
      if (isMainTable(url)) return fixtureJson('hiscores-main');
      throw modeTables(url);
    });
    await first.sync.select(LEGACY_ID);

    const state = await first.tick(); // joins the cycle select() started
    expect(first.asked()).toEqual([hiscoresUrl('Legacy One'), hiscoresUrl('Legacy One', 'ultimate')]);
    // The lookup itself worked, so its time stands; the error is the probe's.
    expect(state.providers.hiscores).toEqual({ at: START, error: 'Could not reach secure.runescape.com' });
    expect(first.store.get(LEGACY_ID).mode).toBe('unknown');

    // The timer does not try again, not even once the mode tables answer.
    modeTables = notFound;
    first.clock.time = START + 5 * MINUTE;
    await first.tick();
    expect(first.asked()).toHaveLength(2);
    expect(first.sync.state().providers.hiscores.error).toBe('Could not reach secure.runescape.com');

    // A new run of the app probes again, without a new lookup: the stored data is fresh.
    const probeRequests = [
      hiscoresUrl('Legacy One', 'ultimate'),
      hiscoresUrl('Legacy One', 'hardcore'),
      hiscoresUrl('Legacy One', 'ironman'),
    ];
    const second = await startApp({ time: START + 6 * MINUTE });
    second.http.getJson.mockImplementation(async (url) => {
      throw unreachable(url);
    });
    await second.sync.refresh();
    expect(second.asked()).toEqual(probeRequests.slice(0, 1));

    // It failed again. This time the user presses Refresh.
    second.http.getJson.mockImplementation(everyoneIsAMain);
    const refreshed = await second.sync.refresh();
    expect(second.asked().slice(1)).toEqual(probeRequests);
    expect(second.store.get(LEGACY_ID)).toMatchObject({ mode: 'main', modeSource: 'hiscores' });
    expect(refreshed.providers.hiscores).toEqual({ at: START, error: null });
  });

  it('asks the mode tables once per run even when the store does not take the answer', async () => {
    // An account file that contradicts itself: the exporter is named as the source of a mode nobody
    // knows. The store lets only the exporter overrule the exporter, so the mode stays unknown.
    await mkdir(accountsDir(), { recursive: true });
    await writeFile(
      path.join(accountsDir(), 'rsn_odd_one.json'),
      JSON.stringify({
        id: 'rsn:odd one',
        rsn: 'Odd One',
        mode: 'unknown',
        modeSource: 'exporter',
        sections: { activities: { value: { Zulrah: 5 }, at: START, source: 'hiscores' } },
        manual: { owned: [], unlocks: {}, quests: {} },
        revision: 1,
        updatedAt: START,
      }),
    );
    const { sync, store, asked } = await startApp();
    await sync.select('rsn:odd one');

    await sync.refresh();
    await sync.refresh();

    expect(asked()).toEqual([
      hiscoresUrl('Odd One', 'ultimate'),
      hiscoresUrl('Odd One', 'hardcore'),
      hiscoresUrl('Odd One', 'ironman'),
    ]);
    expect(store.get('rsn:odd one').mode).toBe('unknown');
  });

  it('keeps the "not found" status while the timer waits to ask again', async () => {
    await installRunelite();
    const app = await startApp();
    const { sync, http, clock, asked, tick, payloads } = app;
    sync.start();
    await withAccounts(app);
    http.getJson.mockImplementation(async (url) => {
      throw notFound(url);
    });
    await sync.select(LEGACY_ID);
    const state = await tick(); // joins the cycle select() started
    expect(asked()).toEqual([hiscoresUrl('Legacy One')]);
    expect(state.providers.hiscores).toEqual({ at: null, error: 'not found on hiscores' });
    const statusEvents = payloads('sync-status').length;

    clock.time = START + 20_000;
    await tick();

    expect(asked()).toHaveLength(1);
    expect(sync.state().providers.hiscores).toEqual({ at: null, error: 'not found on hiscores' });
    expect(payloads('sync-status')).toHaveLength(statusEvents + 1);
  });

  it('leaves the mode to the exporter when the account has a snapshot', async () => {
    await installRunelite();
    // A snapshot that does not state the account type: the mode stays unknown, and is not guessed.
    await writeSnapshot('Legacy One.json', {
      schemaVersion: '1.3.0',
      timestamp: IRON_SNAPSHOT_AT + 1,
      rsn: 'Legacy One',
      gameState: 'LOGIN_SCREEN',
      world: 302,
      totalXp: 273742,
      skills: { Attack: { level: 60, boostedLevel: 60, xp: 273742 } },
    });
    const app = await startApp();
    const { sync, store, asked } = app;
    app.http.getJson.mockImplementation(async (url) => {
      if (playerOf(url) === 'Legacy One' && isMainTable(url)) return { ...fixtureJson('hiscores-main'), skills: [{ id: 0, name: 'Overall', rank: 1, level: 60, xp: 273742 }, { id: 1, name: 'Attack', rank: 1, level: 60, xp: 273742 }] };
      return everyoneIsAMain(url);
    });
    await sync.refresh();
    const allOfLegacy = asked('Legacy One');
    app.http.getJson.mockClear();
    await sync.select(LEGACY_ID);

    await sync.refresh();

    // They were asked for it on the first look, since its snapshot waited, and never for its mode.
    expect(asked()).toEqual([]);
    expect(allOfLegacy).toEqual([hiscoresUrl('Legacy One')]);
    expect(store.get(LEGACY_ID).mode).toBe('unknown');
    expect(store.get(LEGACY_ID).sections.skills.source).toBe('exporter');
  });
});

describe('addByRsn', () => {
  it.each([
    ['an empty name', ''],
    ['only spaces', '   '],
    ['13 characters', 'Thirteen Char'],
    ['a character the game does not allow', 'Test!Main'],
    ['a non-breaking space inside the name', 'Test\u00a0Main'],
    ['a URL fragment', 'a&player=b'],
    ['no string at all', null],
    ['a number', 12345],
  ])('refuses %s without asking the hiscores', async (_label, rsn) => {
    const { sync, store, asked } = await startApp();
    expect(await sync.addByRsn(rsn)).toEqual({ ok: false, error: 'invalid' });
    expect(asked()).toEqual([]);
    expect(store.list()).toEqual([]);
  });

  it('accepts a name of exactly 12 characters with spaces around it', async () => {
    const { sync, asked } = await startApp();
    expect(await sync.addByRsn('  Twelve Chars  ')).toEqual({ ok: true, id: 'rsn:twelve chars' });
    expect(asked()).toEqual([hiscoresUrl('Twelve Chars')]);
  });

  it('reports a player the hiscores do not know', async () => {
    const { sync, store, settings, http } = await startApp();
    http.getJson.mockImplementation(async (url) => {
      throw notFound(url);
    });
    expect(await sync.addByRsn('Nobody Here')).toEqual({ ok: false, error: 'not-found' });
    expect(store.list()).toEqual([]);
    expect(settings.get().defaultAccountId).toBeNull();
  });

  it.each([
    ['the hiscores cannot be reached', (url) => unreachable(url)],
    ['the hiscores answer with a server error', (url) => new HttpError('x', { url, status: 503, kind: 'status' })],
    ['the answer is not a hiscores document', () => new TypeError('Hiscores response has no skills or activities list')],
  ])('reports a network error when %s', async (_label, failure) => {
    const { sync, store, http } = await startApp();
    http.getJson.mockImplementation(async (url) => {
      throw failure(url);
    });
    expect(await sync.addByRsn('Test Main')).toEqual({ ok: false, error: 'network' });
    expect(store.list()).toEqual([]);
  });

  it('adds the account, makes the first one the default and shows it', async () => {
    const { sync, store, settings, payloads, asked } = await startApp();

    expect(await sync.addByRsn('test_main')).toEqual({ ok: true, id: 'rsn:test main' });

    const account = store.get('rsn:test main');
    expect(account.rsn).toBe('test_main');
    expect(account.sections.skills.value.attack).toEqual({ level: 82, xp: 2514336, rank: 203457 });
    expect(account.sections.activities.source).toBe('hiscores');
    expect(settings.get().defaultAccountId).toBe('rsn:test main');
    expect(sync.state()).toMatchObject({
      activeId: 'rsn:test main',
      mode: 'auto',
      reason: 'default',
      providers: { hiscores: { at: START, error: null } },
    });
    expect(payloads('account-changed')).toEqual([{ activeId: 'rsn:test main' }]);
    expect(payloads('sync-status')).toEqual([sync.state()]);

    // A second account does not take over as the default or as the account shown.
    expect(await sync.addByRsn('Iron Tester')).toEqual({ ok: true, id: 'rsn:iron tester' });
    expect(settings.get().defaultAccountId).toBe('rsn:test main');
    expect(sync.state().activeId).toBe('rsn:test main');

    // The cycle that follows finds the data fresh: one lookup per account was enough, and the
    // mode probe is the only thing left to ask for the account shown.
    await sync.refresh();
    expect(asked()).toEqual([
      hiscoresUrl('test_main'),
      hiscoresUrl('Iron Tester'),
      hiscoresUrl('test_main', 'ultimate'),
      hiscoresUrl('test_main', 'hardcore'),
      hiscoresUrl('test_main', 'ironman'),
    ]);
    expect(store.get('rsn:test main')).toMatchObject({ mode: 'main', modeSource: 'hiscores' });
  });

  it('changes no setting when an account is added while another one is shown', async () => {
    await installRunelite();
    const { sync, settings, clock } = await startApp();
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter' });

    expect(await sync.addByRsn('Some Friend')).toEqual({ ok: true, id: 'rsn:some friend' });

    expect(settings.get().defaultAccountId).toBeNull();
    expect(sync.state().activeId).toBe(MAIN_ID);
    // Once nobody is logged in, the app stays on the account it showed, not on the added one.
    clock.time += 5 * MINUTE;
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'last' });
  });

  // Until the first cycle of a run has resolved the active account, none is "shown" in the
  // state, although the app is about to show the one it showed last. An account added in that
  // moment is added next to that account: it must not become the default and take its place.
  it('changes no setting when an account is added before the first cycle has resolved, with a last-active account known', async () => {
    await installRunelite();
    const earlier = await startApp();
    expect(await earlier.sync.refresh()).toMatchObject({ activeId: MAIN_ID });

    // The next start, half an hour after the last client was closed. Its first cycle is held
    // open at the window detection, which comes before the cycle resolves the active account.
    const { sync, settings, detectWindows, payloads, tick } = await startApp({ time: MAIN_SNAPSHOT_AT + 30 * MINUTE });
    expect(settings.get()).toMatchObject({ lastActiveAccountId: MAIN_ID, defaultAccountId: null });
    let letGo;
    detectWindows.mockImplementationOnce(() => new Promise((resolve) => {
      letGo = () => resolve({ running: false, rsns: [] });
    }));
    sync.start();
    await vi.waitFor(() => expect(letGo).toBeTypeOf('function'));
    expect(sync.state().activeId).toBeNull();

    expect(await sync.addByRsn('Some Friend')).toEqual({ ok: true, id: 'rsn:some friend' });

    expect(settings.get().defaultAccountId).toBeNull();
    expect(sync.state()).toMatchObject({ activeId: MAIN_ID, mode: 'auto', reason: 'last' });

    // The cycle goes on and finds the same.
    letGo();
    expect(await tick()).toMatchObject({ activeId: MAIN_ID, reason: 'last' });
    expect(payloads('account-changed')).toEqual([{ activeId: MAIN_ID }]);
    expect(settings.get()).toMatchObject({ defaultAccountId: null, lastActiveAccountId: MAIN_ID });
    sync.stop();
  });

  it('still makes the first account the default when it is added before the first cycle has resolved', async () => {
    const { sync, settings, detectWindows, tick } = await startApp();
    let letGo;
    detectWindows.mockImplementationOnce(() => new Promise((resolve) => {
      letGo = () => resolve({ running: false, rsns: [] });
    }));
    sync.start();
    await vi.waitFor(() => expect(letGo).toBeTypeOf('function'));

    expect(await sync.addByRsn('Test Main')).toEqual({ ok: true, id: 'rsn:test main' });

    expect(settings.get().defaultAccountId).toBe('rsn:test main');
    expect(sync.state()).toMatchObject({ activeId: 'rsn:test main', reason: 'default' });
    letGo();
    expect(await tick()).toMatchObject({ activeId: 'rsn:test main', reason: 'default' });
    sync.stop();
  });

  it('counts as a lookup of that account, also when the player is ranked in no activity', async () => {
    const { sync, store, http } = await startApp();
    http.getJson.mockImplementation(async () => ({ ...fixtureJson('hiscores-main'), activities: [] }));

    expect(await sync.addByRsn('Test Main')).toEqual({ ok: true, id: 'rsn:test main' });

    expect(store.get('rsn:test main').sections.activities).toBeUndefined();
    expect(sync.state().providers.hiscores).toEqual({ at: START, error: null });
  });

  it('rejects when the new account cannot be saved', async () => {
    const { sync, store, settings } = await startApp();
    vi.spyOn(store, 'apply').mockRejectedValue(new Error('ENOSPC: no space left on device'));

    await expect(sync.addByRsn('Test Main')).rejects.toThrow('ENOSPC: no space left on device');
    expect(settings.get().defaultAccountId).toBeNull();
  });

  it('adds to the account RuneLite already knows under that name, keeping its spelling', async () => {
    await installRunelite();
    const { sync, store } = await startApp();
    await sync.refresh();

    expect(await sync.addByRsn('test_main')).toEqual({ ok: true, id: MAIN_ID });

    expect(store.get(MAIN_ID).rsn).toBe('Test Main');
    expect(store.list()).toHaveLength(3);
  });

  // An account typed in before RuneLite was found is later recognised by its hash. The store merges
  // the two; the orchestrator has to move everything that pointed at the old id.
  it('follows an account that the store merges into its RuneLite account', async () => {
    const { sync, store, settings, payloads } = await startApp();
    await sync.addByRsn('test main');
    await sync.select('rsn:test main');
    expect(settings.get()).toMatchObject({
      selectedAccountId: 'rsn:test main',
      defaultAccountId: 'rsn:test main',
      lastActiveAccountId: 'rsn:test main',
    });

    await installRunelite();
    const state = await sync.refresh();

    expect(store.get('rsn:test main')).toBeNull();
    expect(state).toMatchObject({ activeId: MAIN_ID, mode: 'manual', reason: 'manual' });
    expect(settings.get()).toMatchObject({
      selectedAccountId: MAIN_ID,
      defaultAccountId: MAIN_ID,
      lastActiveAccountId: MAIN_ID,
    });
    expect(payloads('account-changed')).toEqual([{ activeId: 'rsn:test main' }, { activeId: MAIN_ID }]);
    // The hiscores data fetched under the old id came along.
    expect(store.get(MAIN_ID).sections.activities.source).toBe('hiscores');
  });

  it('stays on a merged account when a second client is logged in', async () => {
    const { sync, switches } = await startApp();
    await sync.addByRsn('test main'); // shown as the default account, nothing selected by hand
    await installRunelite();
    // The snapshot of the number is what proves that the two are one, and it waits for the hiscores first.
    await writeSnapshot('Test Main.json', { ...fixtureJson('exporter-logged-in'), timestamp: START - 8000 });
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, online: [MAIN_ID] });
    // Both accounts are being played, and Iron Tester's snapshot is the newer one.
    await writeSnapshot('Iron Tester.json', { ...fixtureJson('exporter-bank-unloaded'), timestamp: START - 5000 });

    const state = await sync.refresh();

    expect(state).toMatchObject({ activeId: MAIN_ID, mode: 'auto', reason: 'exporter', online: [IRON_ID, MAIN_ID] });
    expect(switches()).toEqual(['rsn:test main', MAIN_ID]);
  });
});

describe('start and stop', () => {
  it('runs one cycle at once, one per 20 second tick, and stops with the timer', async () => {
    await installRunelite();
    const { sync, detectWindows, setIntervalImpl, clearIntervalImpl, timers, tick } = await startApp();

    sync.start();
    // One timer for the cycle, one for the exporter check between two cycles.
    expect(setIntervalImpl).toHaveBeenCalledTimes(2);
    expect(timers.map((timer) => timer.ms)).toEqual([20_000, 5_000]);
    await tick(); // joins the cycle that start() began
    expect(detectWindows).toHaveBeenCalledTimes(1);
    expect(sync.state().activeId).toBe(MAIN_ID);

    await tick();
    expect(detectWindows).toHaveBeenCalledTimes(2);

    sync.start(); // already running: no more timers, no extra cycle
    expect(setIntervalImpl).toHaveBeenCalledTimes(2);
    expect(detectWindows).toHaveBeenCalledTimes(2);

    sync.stop();
    expect(clearIntervalImpl).toHaveBeenCalledTimes(2);
    expect(clearIntervalImpl).toHaveBeenCalledWith(timers[0]);
    sync.stop();
    expect(clearIntervalImpl).toHaveBeenCalledTimes(2);

    sync.start(); // can be started again after a stop
    await sync.refresh();
    expect(setIntervalImpl).toHaveBeenCalledTimes(4);
  });

  it('sync: stop() clears both timers', async () => {
    await installRunelite();
    const { sync, clearIntervalImpl, timers, tick } = await startApp();
    sync.start();
    await tick();
    expect(clearIntervalImpl).not.toHaveBeenCalled();

    sync.stop();

    expect(timers.map((timer) => timer.ms)).toEqual([20_000, 5_000]);
    expect(clearIntervalImpl.mock.calls).toEqual([[timers[0]], [timers[1]]]);
  });

  it('brings a newly selected account up to date at once while the timer runs', async () => {
    await installRunelite();
    const { sync, detectWindows, asked, tick } = await startApp();
    sync.start();
    await tick();
    expect(detectWindows).toHaveBeenCalledTimes(1);

    // select() answers before that cycle is done, so the test waits for its effect to show up.
    const selected = await sync.select(LEGACY_ID);
    expect(selected.providers.hiscores).toEqual({ at: null, error: null });
    await vi.waitFor(() => expect(asked('Legacy One')).toContain(hiscoresUrl('Legacy One')));
    expect(detectWindows).toHaveBeenCalledTimes(2);
    await sync.refresh(); // lets whatever is still in flight finish before the temp folder goes
  });

  // Holds the next cycle open in the middle, at the window detection. Returns the function that
  // lets it go on; that one first waits until the cycle has got there.
  function holdNextCycle(detectWindows) {
    let release;
    detectWindows.mockImplementationOnce(() => new Promise((resolve) => {
      release = () => resolve({ running: false, rsns: [] });
    }));
    return async () => {
      await vi.waitFor(() => expect(release).toBeTypeOf('function'), { timeout: 20_000 });
      release();
    };
  }

  it('lets a tick join the cycle in flight instead of starting a second one', async () => {
    await installRunelite();
    const { sync, detectWindows, payloads, tick, clock } = await startApp();
    sync.start();
    await tick();
    clock.time = START + MINUTE; // hiscores are fresh, so the next cycle sends one status event
    const statusEvents = payloads('sync-status').length;

    const release = holdNextCycle(detectWindows);
    const first = tick();
    const second = tick();
    expect(second).toBe(first);
    await release();
    await first;

    expect(detectWindows).toHaveBeenCalledTimes(2); // one for start(), one for both ticks
    expect(payloads('sync-status')).toHaveLength(statusEvents + 1);

    // Once it has finished, a tick starts a new cycle.
    await tick();
    expect(detectWindows).toHaveBeenCalledTimes(3);
  });

  it('runs one more cycle for a refresh asked for while a cycle is in flight, shared by all who ask meanwhile', async () => {
    await installRunelite();
    const { sync, detectWindows, payloads, tick, clock } = await startApp();
    sync.start();
    await tick();
    clock.time = START + MINUTE;
    const statusEvents = payloads('sync-status').length;

    const release = holdNextCycle(detectWindows);
    const inFlight = tick();
    const first = sync.refresh();
    const second = sync.refresh();
    expect(first).not.toBe(inFlight);
    expect(second).toBe(first);
    await release();
    await Promise.all([inFlight, first, second]);

    // start(), the cycle the tick began, and one more for the two refresh calls together.
    expect(detectWindows).toHaveBeenCalledTimes(3);
    expect(payloads('sync-status')).toHaveLength(statusEvents + 2);

    // Nothing is left over: the next call starts one cycle and gets it.
    await sync.refresh();
    expect(detectWindows).toHaveBeenCalledTimes(4);

    // And a refresh during a later cycle gets a cycle of its own again, not the answer of the old one.
    const releaseAgain = holdNextCycle(detectWindows);
    const laterInFlight = tick();
    const later = sync.refresh();
    expect(later).not.toBe(first);
    await releaseAgain();
    await Promise.all([laterInFlight, later]);
    expect(detectWindows).toHaveBeenCalledTimes(6);
  });

  // The cycle in flight read the settings when it began. Joined, the refresh would answer with
  // the state of the old folder and the change would show only after the next tick.
  it('answers a refresh asked for during a cycle with a cycle that began after the request', async () => {
    const custom = path.join(tmp, 'portable', 'runelite');
    await installRunelite(custom);
    const { sync, settings, detectWindows } = await startApp();

    const release = holdNextCycle(detectWindows);
    const inFlight = sync.refresh(); // no RuneLite in the default place
    await settings.set({ runeliteDir: custom });
    const refreshed = sync.refresh();
    await release();

    expect((await inFlight).runelite).toEqual({ dir: runeliteDir(), exists: false, hasProfiles: false, hasExporter: false });
    expect(await refreshed).toMatchObject({
      activeId: MAIN_ID,
      runelite: { dir: custom, exists: true, hasProfiles: true, hasExporter: true },
    });
  });

  // A timer cycle does not repeat a hiscores lookup that just failed. A Refresh click that
  // arrives while such a cycle runs must still get its lookup.
  it('keeps the on-demand hiscores retry of a refresh asked for during a timer cycle', async () => {
    await installRunelite();
    const { sync, http, detectWindows, clock, asked: allAsked, tick } = await startApp();
    const asked = () => allAsked('Test Main');
    http.getJson.mockImplementation(async (url) => {
      throw unreachable(url);
    });
    sync.start();
    await tick();
    expect(asked()).toHaveLength(1);

    // Twenty seconds later: too early for the timer to ask the hiscores again.
    clock.time = START + 20_000;
    http.getJson.mockImplementation(everyoneIsAMain);
    const release = holdNextCycle(detectWindows);
    const timerCycle = tick();
    const refreshed = sync.refresh();
    await release();

    expect((await timerCycle).providers.hiscores.error).toBe('Could not reach secure.runescape.com');
    expect((await refreshed).providers.hiscores).toEqual({ at: START + 20_000, error: null });
    expect(asked()).toHaveLength(2);
  });

  it('waits for a cycle that got in between before it runs the queued one', async () => {
    await installRunelite();
    const { sync, detectWindows, tick } = await startApp();

    const release = holdNextCycle(detectWindows);
    const inFlight = sync.refresh();
    // Registered before the refresh below, so it runs first when the cycle ends and starts a
    // cycle of its own. The queued cycle must not run alongside that one.
    const between = inFlight.then(() => {
      sync.start();
      return tick();
    });
    const queued = sync.refresh();
    let concurrent = 0;
    let most = 0;
    detectWindows.mockImplementation(async () => {
      concurrent += 1;
      most = Math.max(most, concurrent);
      await new Promise((resolve) => setTimeout(resolve, 20));
      concurrent -= 1;
      return { running: false, rsns: [] };
    });
    await release();
    await Promise.all([inFlight, between, queued]);

    expect(most).toBe(1);
    expect(detectWindows).toHaveBeenCalledTimes(3);
    sync.stop();
  });
});

describe('cycles', () => {
  it('sync: state().cycles counts the cycles whose local part is done, and a select does not count', async () => {
    await installRunelite();
    const { sync, clock, payloads } = await startApp();
    expect(sync.state().cycles).toBe(0);

    // The first cycle asks the hiscores, so it sends its state twice. It is one cycle, and it
    // counts before the first of the two.
    expect((await sync.refresh()).cycles).toBe(1);
    expect(payloads('sync-status').map((state) => state.cycles)).toEqual([1, 1]);

    clock.time = START + MINUTE;
    expect((await sync.refresh()).cycles).toBe(2);
    expect(payloads('sync-status').map((state) => state.cycles)).toEqual([1, 1, 2]);

    // select() and addByRsn() read no file: they send their state and are no cycle.
    expect((await sync.select(IRON_ID)).cycles).toBe(2);
    expect((await sync.select(null)).cycles).toBe(2);
    expect(await sync.addByRsn('New Player')).toEqual({ ok: true, id: 'rsn:new player' });
    expect(sync.state().cycles).toBe(2);
    expect(payloads('sync-status').map((state) => state.cycles)).toEqual([1, 1, 2, 2, 2, 2]);

    expect((await sync.refresh()).cycles).toBe(3);
  });

  // What the watcher of the Slayer task hangs on: an account that is put on screen before the
  // files were read shows what an earlier run stored, and that is not yet today's task.
  it('sync: an account selected before the first cycle is shown with the count still at 0', async () => {
    await installRunelite();
    await withAccounts(await startApp());

    // The next start of the app.
    const { sync, payloads } = await startApp();
    expect(await sync.select(IRON_ID)).toMatchObject({ activeId: IRON_ID, cycles: 0 });
    expect(payloads('sync-status').map((state) => state.cycles)).toEqual([0]);

    expect((await sync.refresh()).cycles).toBe(1);
  });

  it('sync: a cycle that failed before its local part was done does not count', async () => {
    await installRunelite();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sync, store } = await startApp();
    const list = vi.spyOn(store, 'list').mockImplementation(() => {
      throw new Error('unexpected');
    });

    expect((await sync.refresh()).cycles).toBe(0);
    list.mockRestore();
    expect((await sync.refresh()).cycles).toBe(1);
  });
});

describe('the five-second exporter check', () => {
  // What the plugin writes for Test Main at `at`: the fixture, with `task` laid over its task.
  function mainSnapshot(at, task = {}) {
    const snapshot = fixtureJson('exporter-logged-in');
    snapshot.timestamp = at;
    Object.assign(snapshot.slayer.currentTask, task);
    return snapshot;
  }

  async function writeMain(at, task, dir) {
    const snapshot = mainSnapshot(at, task);
    await writeSnapshot('Test Main.json', snapshot, dir);
    await writeSnapshot('latest.json', snapshot, dir);
  }

  // The amount left of the task: 87 in the fixture. A test lowers it by a kill and looks for it
  // in the store to see whether the exporter folder was read.
  const amountLeft = (store, id = MAIN_ID) => store.get(id).sections.slayer.value.amount;

  // A started app whose first cycle found Test Main logged in, in a RuneLite window.
  async function running() {
    await installRunelite();
    const app = await startApp();
    app.windows.rsns = ['Test Main'];
    app.sync.start();
    await app.tick(); // joins the cycle start() began
    app.http.getJson.mockClear();
    return app;
  }

  // Holds the next call of `object[method]` open before it does its work. `arrived` resolves
  // once the call was made, `release` lets it go on.
  function holdNext(object, method) {
    const original = object[method];
    let release;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    const spy = vi.spyOn(object, method);
    const before = spy.mock.calls.length;
    spy.mockImplementationOnce(async (...args) => {
      await held;
      return original(...args);
    });
    return { spy, release, arrived: () => vi.waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(before)) };
  }

  // Long enough for everything that does not wait for a held call to have happened.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

  it('sync: the exporter is checked every five seconds while a RuneLite window is open', async () => {
    const { sync, store, clock, timers, detectWindows, asked, tick, check } = await running();
    expect(timers.map((timer) => timer.ms)).toEqual([20_000, 5_000]);
    expect(amountLeft(store)).toBe(87);
    expect(detectWindows).toHaveBeenCalledTimes(1);

    // A quarter of an hour on, so the hiscores are due. The plugin has written a kill, and
    // RuneLite its config with a kill count the app does not have yet.
    clock.time = START + 16 * MINUTE;
    await writeMain(clock.time - 1000, { amountRemaining: 86 });
    const withKill = `${fixtureText('rsprofile.properties')}killcount.rsprofile.Qm7_xK2a.vorkath=3\n`;
    await writeProfile({ text: withKill, savedAt: clock.time - 1000 });

    await check();

    expect(store.get(MAIN_ID).sections.slayer).toMatchObject({
      value: { task: 'Abyssal demons', amount: 86 },
      at: clock.time - 1000,
      source: 'exporter',
    });
    expect(sync.state().providers.exporter).toEqual({ at: clock.time, error: null });
    // Neither the config, the windows nor the hiscores were asked, and it was no cycle.
    expect(store.get(LEGACY_ID).sections.rlKillcount.value).toEqual({ zulrah: 40 });
    expect(sync.state().providers.runelite.at).toBe(START);
    expect(detectWindows).toHaveBeenCalledTimes(1);
    expect(asked()).toEqual([]);
    expect(sync.state().cycles).toBe(1);

    // The cycle asks all three.
    await tick();
    expect(store.get(LEGACY_ID).sections.rlKillcount.value).toEqual({ zulrah: 40, vorkath: 3 });
    expect(detectWindows).toHaveBeenCalledTimes(2);
    expect(asked()).toEqual([hiscoresUrl('Test Main')]);
    expect(sync.state().cycles).toBe(2);
  });

  it('sync: no five-second check without a RuneLite window, without the exporter folder, before start() and while a cycle is in flight', async () => {
    await installRunelite();
    const { sync, store, http, clock, windows, detectWindows, tick, check } = await startApp();
    windows.rsns = ['Test Main'];
    // A kill the plugin writes five seconds on. A check that runs puts it into the store.
    let left = 87;
    const kill = async () => {
      left -= 1;
      clock.time += 5000;
      await writeMain(clock.time - 1000, { amountRemaining: left });
    };
    const notChecked = async () => {
      expect(check()).toBeNull();
      await settle();
      expect(amountLeft(store)).toBe(left + 1);
    };

    // The timers exist from start() on. A tick that is left over after stop() does nothing.
    sync.start();
    await tick();
    expect(amountLeft(store)).toBe(87);
    sync.stop();
    await kill();
    await notChecked();
    sync.start();
    await tick(); // joins the cycle start() began, which reads the kill
    expect(amountLeft(store)).toBe(86);

    // No RuneLite window: nobody is playing, so the files do not change.
    windows.rsns = [];
    await sync.refresh();
    await kill();
    await notChecked();
    // The same when the windows cannot be looked for at all.
    detectWindows.mockRejectedValueOnce(new Error('powershell is not available'));
    await sync.refresh();
    expect(amountLeft(store)).toBe(85);
    await kill();
    await notChecked();

    // A client at its login screen is a RuneLite window: with it the check runs.
    windows.running = true;
    await sync.refresh();
    expect(amountLeft(store)).toBe(84);
    await kill();
    await check();
    expect(amountLeft(store)).toBe(83);

    // No exporter folder at the last cycle: the plugin was not there, and the check does not
    // look for it by itself.
    windows.rsns = ['Test Main'];
    const folder = path.join(runeliteDir(), 'account-data-exporter');
    await rm(folder, { recursive: true });
    await sync.refresh();
    expect(sync.state().runelite.hasExporter).toBe(false);
    await kill();
    await notChecked();
    await sync.refresh();
    expect(amountLeft(store)).toBe(82);

    // A cycle in flight, held where it asks the hiscores: its local part is done, a RuneLite
    // window and the folder were found.
    clock.time += 16 * MINUTE;
    await writeMain(clock.time - 2000, { amountRemaining: left });
    const hiscores = holdNext(http, 'getJson');
    const cycle = tick();
    await hiscores.arrived();
    await kill();
    await notChecked();
    hiscores.release();
    await cycle;

    // And with none in flight it runs.
    await check();
    expect(amountLeft(store)).toBe(left);
    expect(left).toBe(81);
  });

  // The plugin is updated in the running client: its folder is in another place from one write to the next.
  it('sync: a check goes on reading when RuneLite has moved the folder of the plugin', async () => {
    const { sync, store, clock, check } = await running();
    await mkdir(path.join(runeliteDir(), 'plugin-data'));
    await rename(path.join(runeliteDir(), 'account-data-exporter'), path.join(runeliteDir(), 'plugin-data', 'account-data-exporter'));
    clock.time = START + 5000;
    await writeMain(START + 4000, { amountRemaining: 86 }, path.join(runeliteDir(), 'plugin-data'));
    await check();
    expect(amountLeft(store)).toBe(86);
    await sync.refresh();
    expect(sync.state()).toMatchObject({ runelite: { hasExporter: true }, providers: { exporter: { error: null } }, online: [MAIN_ID] });
  });

  // The plugin writes to its new folder, and what it wrote before the move still lies in the old one. latest.json is no way out
  // where a second client is open: then it is that player's.
  it('sync: a file of long ago is not taken for news while the newer one cannot be read', async () => {
    const { sync, store, clock, check } = await running();
    const moved = path.join(runeliteDir(), 'plugin-data');
    const write = async (at, amountRemaining) => {
      await writeMain(at, { amountRemaining }, moved);
      await rm(path.join(moved, 'account-data-exporter', 'latest.json'));
    };
    await rm(path.join(runeliteDir(), 'account-data-exporter', 'latest.json'));
    clock.time = START + 5000;
    await write(START + 4000, 80);
    await check();
    expect(amountLeft(store)).toBe(80);
    const applied = vi.spyOn(store, 'apply');
    const unreadable = path.join(moved, 'account-data-exporter', 'Test Main.json');
    await writeFile(unreadable, '{');
    for (const seconds of [10, 15]) {
      clock.time = START + seconds * 1000;
      await check();
    }
    expect(applied).not.toHaveBeenCalled();
    clock.time = START + 20_000;
    await write(START + 19_000, 79);
    await check();
    expect(applied).toHaveBeenCalledTimes(1);
    expect(amountLeft(store)).toBe(79);
    expect(sync.state().providers.exporter.error).toBeNull();
  });

  it('sync: a second check does not start while one is in flight', async () => {
    const { store, clock, check } = await running();
    clock.time = START + 5000;
    await writeMain(START + 4000, { amountRemaining: 86 });
    const apply = holdNext(store, 'apply');

    const first = check();
    await apply.arrived();
    expect(check()).toBeNull();
    apply.release();
    await first;

    expect(apply.spy).toHaveBeenCalledTimes(1);
    expect(amountLeft(store)).toBe(86);
  });

  it('sync: a cycle that falls due during a check starts when the check has ended', async () => {
    const { sync, store, clock, detectWindows, payloads, tick, check } = await running();
    clock.time = START + 5000;
    await writeMain(START + 4000, { amountRemaining: 86 });
    const apply = holdNext(store, 'apply');
    const checking = check();
    await apply.arrived();
    const sent = payloads('sync-status').length;

    const cycle = tick();
    await settle();
    // The cycle has taken no step: it has not looked for windows, and it has not read the
    // snapshot the check is still handing to the store, which it would hand over a second time.
    expect(detectWindows).toHaveBeenCalledTimes(1);
    expect(apply.spy).toHaveBeenCalledTimes(1);
    expect(payloads('sync-status')).toHaveLength(sent);
    // It is the cycle in flight all the same: another tick joins it, and no check starts.
    expect(tick()).toBe(cycle);
    expect(check()).toBeNull();

    apply.release();
    await Promise.all([checking, cycle]);

    expect(detectWindows).toHaveBeenCalledTimes(2);
    expect(apply.spy).toHaveBeenCalledTimes(1);
    expect(amountLeft(store)).toBe(86);
    // First the check announced its snapshot, then the cycle its state.
    expect(payloads('sync-status').slice(sent).map((state) => state.cycles)).toEqual([1, 2]);
    expect(sync.state().cycles).toBe(2);
  });

  it('sync: a refresh asked for during a check waits for it as well', async () => {
    const { sync, store, clock, detectWindows, check } = await running();
    clock.time = START + 5000;
    await writeMain(START + 4000, { amountRemaining: 86 });
    const apply = holdNext(store, 'apply');
    const checking = check();
    await apply.arrived();

    const refreshed = sync.refresh();
    await settle();
    expect(detectWindows).toHaveBeenCalledTimes(1);
    apply.release();

    expect(await refreshed).toMatchObject({ activeId: MAIN_ID, cycles: 2 });
    await checking;
    expect(apply.spy).toHaveBeenCalledTimes(1);
  });

  it('sync: a check that applies a snapshot announces it; one that finds nothing new sends no sync-status', async () => {
    const { sync, settings, clock, events, check } = await running();
    const before = events.length;

    // Nothing was written since the cycle.
    clock.time = START + 5000;
    await check();
    expect(events.slice(before)).toEqual([]);
    // It did look: the state says when, for whoever asks.
    expect(sync.state().providers.exporter).toEqual({ at: START + 5000, error: null });

    clock.time = START + 10_000;
    await writeMain(START + 9000, { amountRemaining: 86 });
    await check();
    expect(events.slice(before)).toEqual([{ event: 'sync-status', payload: sync.state() }]);
    expect(sync.state()).toMatchObject({
      activeId: MAIN_ID,
      reason: 'exporter',
      online: [MAIN_ID],
      providers: { exporter: { at: START + 10_000, error: null } },
      cycles: 1,
    });

    // The same files five seconds later: applied once, announced once.
    clock.time = START + 15_000;
    await check();
    expect(events.slice(before)).toHaveLength(1);

    // Another account becomes the one shown, without a new snapshot: announced as well.
    await settings.set({ selectedAccountId: IRON_ID });
    clock.time = START + 20_000;
    await check();
    expect(events.slice(before + 1)).toEqual([
      { event: 'account-changed', payload: { activeId: IRON_ID } },
      { event: 'sync-status', payload: sync.state() },
    ]);
    expect(sync.state()).toMatchObject({ activeId: IRON_ID, mode: 'manual', cycles: 1 });
  });

  it('sync: a check also brings up to date who is logged in', async () => {
    const { sync, clock, events, check } = await running();

    // Two and a half minutes on the snapshot of the first cycle is too old to say that the
    // account is logged in; the title of the RuneLite window still does.
    clock.time = MAIN_SNAPSHOT_AT + ONLINE_WINDOW + 5000;
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'window', online: [MAIN_ID] });
    const before = events.length;

    // A file the plugin wrote a moment ago says it again.
    await writeMain(clock.time - 1000, { amountRemaining: 86 });
    await check();

    expect(sync.state()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [MAIN_ID] });
    expect(events.slice(before)).toEqual([{ event: 'sync-status', payload: sync.state() }]);
  });

  // One cache serves the cycles and the checks of a run.
  it('sync: an exporter file is read again only when it changed', async () => {
    const { sync, store, clock, check } = await running();
    const files = ['Test Main.json', 'latest.json'].map((name) => path.join(runeliteDir(), 'account-data-exporter', name));

    // Other content under the size and the modification time the files had: to the sync they
    // are the files it has read.
    for (const file of files) {
      const { mtime, size } = await stat(file);
      await writeFile(file, JSON.stringify(mainSnapshot(MAIN_SNAPSHOT_AT + 1, { amountRemaining: 86 })));
      await utimes(file, mtime, mtime);
      expect((await stat(file)).size).toBe(size);
    }
    clock.time = START + 5000;
    await check();
    await sync.refresh();
    expect(amountLeft(store)).toBe(87);

    // A new modification time is a new file.
    const later = new Date(MAIN_SNAPSHOT_AT + HOUR);
    for (const file of files) await utimes(file, later, later);
    clock.time = START + 10_000;
    await check();
    expect(amountLeft(store)).toBe(86);
  });

  it('sync: a snapshot the store could not take is handed over again by the next check', async () => {
    const { sync, store, clock, events, check } = await running();
    clock.time = START + 5000;
    await writeMain(START + 4000, { amountRemaining: 86 });
    vi.spyOn(store, 'apply').mockRejectedValueOnce(new Error('EPERM: the account file is locked'));
    const before = events.length;

    await check();
    expect(amountLeft(store)).toBe(87);
    expect(sync.state().providers.exporter).toEqual({ at: START, error: 'EPERM: the account file is locked' });
    expect(events.slice(before)).toEqual([]);

    // The file did not change, so it is not read again; its snapshot is still to be applied.
    clock.time = START + 10_000;
    await check();
    expect(amountLeft(store)).toBe(86);
    expect(sync.state().providers.exporter).toEqual({ at: START + 10_000, error: null });
    expect(events.slice(before).map((entry) => entry.event)).toEqual(['sync-status']);
  });

  it('sync: a check that fails in a way nobody foresaw is logged, and the next one runs', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { store, clock, check } = await running();
    vi.spyOn(store, 'list').mockImplementationOnce(() => {
      throw new Error('unexpected');
    });

    clock.time = START + 5000;
    await check();
    expect(errors).toHaveBeenCalledWith('Exporter check failed:', 'unexpected');

    clock.time = START + 10_000;
    await writeMain(START + 9000, { amountRemaining: 86 });
    await check();
    expect(amountLeft(store)).toBe(86);
  });

  // R13. The check hands a snapshot to the store while the user picks another account. Made
  // active in the middle of it, the new account would become the watcher's baseline before the
  // snapshot of the old one arrived, and the old account's new task would never be announced.
  it('sync: select() during a five-second check waits for it and changes no baseline', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const { sync, settings, store, hooks, clock, tick, check } = await running();
    const sent = [];
    const watch = createSlayerWatch({ settings, emit: (event, payload) => sent.push({ event, payload }) });
    // Fed as src/main/index.js feeds it: after every sync-status and account-changed of the
    // sync, and after every store change of the active account.
    const look = () => watch.observe(store.get(sync.state().activeId), sync.state());
    hooks.afterEvent = look;
    store.onChange((account) => {
      if (account.id === sync.state().activeId) look();
    });
    const announced = () => sent.map(({ event, payload }) => [event, payload.accountId, payload.kind, payload.task?.name ?? null]);
    // The first cycle is over; the next event makes Test Main's Abyssal demons the baseline.
    await sync.refresh();
    expect(sent).toEqual([]);

    // The plugin writes a new task for Test Main, and the check is held where it hands the
    // snapshot to the store.
    clock.time = START + 5000;
    await writeMain(START + 4000, { name: 'Blue dragons', amountRemaining: 120, initialAmount: 120 });
    const apply = holdNext(store, 'apply');
    const checking = check();
    await apply.arrived();

    const selecting = sync.select(IRON_ID);
    await settle();
    // Not chosen yet, and nothing stored of the choice.
    expect(sync.state().activeId).toBe(MAIN_ID);
    expect(settings.get().selectedAccountId).toBeNull();
    expect(sent).toEqual([]);

    apply.release();
    await checking;
    expect(await selecting).toMatchObject({ activeId: IRON_ID, mode: 'manual' });
    await tick(); // joins the cycle select() began

    // The new task of the first account was announced once, for that account. The second
    // account's first value (no task) is its baseline.
    expect(announced()).toEqual([['slayer-task-changed', MAIN_ID, 'new', 'Blue dragons']]);

    // A later task of the second account is one new task.
    clock.time = START + 30_000;
    const iron = fixtureJson('exporter-bank-unloaded');
    iron.timestamp = START + 29_000;
    iron.slayer.currentTask = { ...iron.slayer.currentTask, hasTask: true, name: 'Trolls', amountRemaining: 60, initialAmount: 60 };
    await writeSnapshot('Iron Tester.json', iron);
    await check();
    await check();

    expect(announced()).toEqual([
      ['slayer-task-changed', MAIN_ID, 'new', 'Blue dragons'],
      ['slayer-task-changed', IRON_ID, 'new', 'Trolls'],
    ]);
  });

  it('sync: addByRsn() during a five-second check waits for it', async () => {
    const { sync, store, clock, events, asked, check } = await running();
    clock.time = START + 5000;
    await writeMain(START + 4000, { amountRemaining: 86 });
    const apply = holdNext(store, 'apply');
    const checking = check();
    await apply.arrived();
    const before = events.length;

    const adding = sync.addByRsn('New Player');
    await settle();
    // The hiscores were asked; the account is not made while the check runs.
    expect(asked()).toEqual([hiscoresUrl('New Player')]);
    expect(store.findByRsn('New Player')).toBeNull();
    expect(events.slice(before)).toEqual([]);

    apply.release();
    expect(await adding).toEqual({ ok: true, id: 'rsn:new player' });
    await checking;
    expect(store.findByRsn('New Player')).not.toBeNull();
    // The check's own announcement, then that of the added account.
    expect(events.slice(before).map((entry) => entry.event)).toEqual(['sync-status', 'sync-status']);
    expect(amountLeft(store)).toBe(86);
  });

  it('sync: no check starts while select() or addByRsn() is making an account active', async () => {
    const { sync, settings, store, clock, tick, check } = await running();

    // select(), held where it stores the choice.
    const save = holdNext(settings, 'set');
    const selecting = sync.select(IRON_ID);
    await save.arrived();
    clock.time = START + 5000;
    await writeMain(START + 4000, { amountRemaining: 86 });
    expect(check()).toBeNull();
    await settle();
    expect(amountLeft(store)).toBe(87);
    save.release();
    await selecting;
    await tick(); // joins the cycle select() began, which reads the kill
    expect(amountLeft(store)).toBe(86);

    // addByRsn(), held where it stores the new account.
    const apply = holdNext(store, 'apply');
    const adding = sync.addByRsn('New Player');
    await apply.arrived();
    clock.time = START + 10_000;
    await writeMain(START + 9000, { amountRemaining: 85 });
    expect(check()).toBeNull();
    await settle();
    expect(amountLeft(store)).toBe(86);
    apply.release();
    await adding;

    // Afterwards the check runs again.
    await check();
    expect(amountLeft(store)).toBe(85);
  });

  it('sync: a select() of an account the app does not know waits for nothing', async () => {
    const { sync, store, clock, check } = await running();
    clock.time = START + 5000;
    await writeMain(START + 4000, { amountRemaining: 86 });
    const apply = holdNext(store, 'apply');
    const checking = check();
    await apply.arrived();

    expect(await sync.select('no-such-account')).toMatchObject({ activeId: MAIN_ID, mode: 'auto' });

    apply.release();
    await checking;
  });
});

describe('state and events', () => {
  it('hands out copies of its state', async () => {
    await installRunelite();
    const { sync } = await startApp();
    const state = await sync.refresh();

    state.activeId = 'changed';
    state.online.push('changed');
    state.runelite.exists = false;
    state.providers.hiscores.error = 'changed';

    expect(sync.state()).toMatchObject({
      activeId: MAIN_ID,
      online: [MAIN_ID],
      runelite: { exists: true },
      providers: { hiscores: { error: null } },
    });
    expect(sync.state()).not.toBe(sync.state());
  });

  it('survives an event sink that throws', async () => {
    await installRunelite();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { settings, store, markets, judge, http } = await startApp();
    const sync = createSync({
      settings,
      store,
      markets,
      judge,
      tableOf: () => 'main',
      http,
      homedir: homeDir(),
      now: () => START,
      detectWindows: async () => ({ running: false, rsns: [] }),
      emit: () => {
        throw new Error('the window is gone');
      },
    });

    // The cycle went on past every failed event: the account was remembered and looked up.
    expect(await sync.refresh()).toMatchObject({
      activeId: MAIN_ID,
      providers: { hiscores: { at: START, error: null } },
    });
    expect(settings.get().lastActiveAccountId).toBe(MAIN_ID);
    expect(errors).toHaveBeenCalledWith('Sync event account-changed was not delivered:', 'the window is gone');
  });

  it('answers with its state, and runs the next cycle normally, after an unexpected failure', async () => {
    await installRunelite();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sync, store } = await startApp();
    const list = vi.spyOn(store, 'list').mockImplementation(() => {
      throw new Error('unexpected');
    });

    const failed = await sync.refresh();
    expect(failed.activeId).toBeNull();
    expect(failed.runelite.exists).toBe(true);
    expect(errors).toHaveBeenCalledWith('Sync cycle failed:', 'unexpected');
    list.mockRestore();

    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID });
  });
});

// Whoever follows an account from one snapshot of the exporter to the next is told of each, once the store has it.
describe('onSnapshot', () => {
  const mainAt = (timestamp, fields = {}) => ({ ...fixtureJson('exporter-logged-in'), timestamp, ...fields });
  // The snapshots that were taken into an account.
  const told = (onSnapshot) => onSnapshot.mock.calls.filter(([, , { use }]) => use === 'take').map(([account, snapshot]) => [account.id, snapshot.timestamp]);

  it('gets every logged-in snapshot once, with the account as the store then has it', async () => {
    await installRunelite();
    const onSnapshot = vi.fn();
    const { sync, store, clock } = await startApp({ onSnapshot });
    await sync.refresh();

    // Once for each answer of the judge: that both wait for the hiscores, and that they are taken.
    expect(onSnapshot.mock.calls.map(([{ id }, , { use }]) => [id, use]).sort()).toEqual([
      [IRON_ID, 'hold'], [IRON_ID, 'take'], [MAIN_ID, 'hold'], [MAIN_ID, 'take'],
    ]);
    const [account, snapshot] = onSnapshot.mock.calls.find(([{ id }, , { use }]) => id === MAIN_ID && use === 'take');
    expect(account).toMatchObject({ id: MAIN_ID, rsn: 'Test Main' });
    expect(account.sections.bank.at).toBe(MAIN_SNAPSHOT_AT - 42_000);
    expect(snapshot).toMatchObject({ rsn: 'Test Main', loggedIn: true, live: { xp: 29432116, world: 302 } });

    // The same files again say nothing new.
    onSnapshot.mockClear();
    await sync.refresh();
    expect(onSnapshot).not.toHaveBeenCalled();

    clock.time = START + 20_000;
    await writeSnapshot('Test Main.json', mainAt(clock.time - 1000));
    await sync.refresh();
    expect(onSnapshot).toHaveBeenCalledTimes(1);
    expect(told(onSnapshot)).toEqual([[MAIN_ID, clock.time - 1000]]);
    expect(onSnapshot.mock.calls[0][0]).toBe(store.get(MAIN_ID));
  });

  it('gets the snapshots of the five-second check too', async () => {
    await installRunelite();
    const onSnapshot = vi.fn();
    const { sync, clock, windows, tick, check } = await startApp({ onSnapshot });
    windows.rsns = ['Test Main'];
    sync.start();
    await tick();
    onSnapshot.mockClear();

    clock.time = START + 5000;
    await writeSnapshot('Test Main.json', mainAt(clock.time - 1000));
    await check();
    expect(told(onSnapshot)).toEqual([[MAIN_ID, clock.time - 1000]]);
  });

  // A snapshot of a character that was never seen waits for the hiscores. They are asked in the same cycle, and it is judged again
  // at the end of that, whether they answered or not.
  describe('and what the judge made of it', () => {
    const failing = (error) => async (url) => { throw error(url); };
    // What was said of the snapshots of that account, one after the other.
    const said = (onSnapshot, id = MAIN_ID) => onSnapshot.mock.calls.filter(([account]) => account.id === id).map(([, , { use, why }]) => why ?? use);
    // A file of the exporter is written anew.
    const write = (at, name = 'Test Main.json', fixture = 'exporter-logged-in') => writeSnapshot(name, { ...fixtureJson(fixture), timestamp: at - 1000 });
    const writeIron = (at) => write(at, 'Iron Tester.json', 'exporter-bank-unloaded');
    const withoutIron = () => rm(path.join(runeliteDir(), 'account-data-exporter', 'Iron Tester.json'));
    // Test Main's is, and a cycle takes it in.
    async function goOn({ sync, clock }, by) {
      clock.time += by;
      await write(clock.time);
      await sync.refresh();
    }

    it('is told that the first one waits, and in the same cycle whose it is', async () => {
      await installRunelite();
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      await app.sync.refresh();
      expect(said(onSnapshot)).toEqual(['not-asked', 'take']);
      await goOn(app, 20_000);
      expect(said(onSnapshot)).toEqual(['not-asked', 'take', 'take']);
      expect(app.asked()).toHaveLength(2);
    });

    // The page reads itself anew on the event, and has to find what the snapshot brought.
    it('is told before the event that shows it', async () => {
      await installRunelite();
      await withoutIron();
      const order = [];
      const app = await startApp({ onSnapshot: (_account, _snapshot, { use }) => { order.push(use); } });
      app.hooks.afterEvent = (event) => { order.push(event); };
      app.http.getJson.mockImplementation(async (url) => { order.push('asked'); return everyoneIsAMain(url); });
      await app.sync.refresh();
      expect(order).toEqual(['hold', 'account-changed', 'sync-status', 'asked', 'take', 'account-changed', 'sync-status']);
      order.length = 0;
      await goOn(app, 20_000);
      expect(order).toEqual(['take', 'sync-status']);
    });

    // The first thing seen of the account can be of that mode, and only they can tell.
    it('goes on waiting for a player RuneLite knows in another mode, and is told once they answered', async () => {
      await installRunelite();
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      app.http.getJson.mockImplementation(failing(unreachable));
      await app.sync.refresh();
      expect(said(onSnapshot)).toEqual(['not-asked', 'first-sight']);
      expect(app.judge.isOther(MAIN_ID)).toMatchObject({ why: 'first-sight', canClaim: true });
      app.http.getJson.mockImplementation(everyoneIsAMain);
      await goOn(app, MINUTE);
      await goOn(app, 5000);
      expect(said(onSnapshot).at(-1)).toBe('take');
      expect(app.store.get(MAIN_ID).sections.bank.source).toBe('exporter');
    });

    // Whoever waits for them waits for that one try and no longer.
    it.each([['cannot be reached', unreachable], ['do not list the player', notFound]])('does not wait any longer where they %s', async (_label, error) => {
      await installRunelite();
      await writeProfile({ text: withoutOtherModes() });
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      app.http.getJson.mockImplementation(failing(error));
      await app.sync.refresh();
      expect(said(onSnapshot)).toEqual(['not-asked', 'take']);
      await goOn(app, 5000);
      expect(said(onSnapshot)).toEqual(['not-asked', 'take', 'take']);
      expect(app.store.get(MAIN_ID).sections.bank.source).toBe('exporter');
    });

    // Its file can be of a League that was played days ago, and would wait until somebody chooses the account.
    it('has them asked for an account nobody plays too, once, and then goes by what is remembered', async () => {
      await installRunelite();
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      await app.sync.refresh();
      expect(app.asked('Iron Tester')).toHaveLength(1);
      expect([said(onSnapshot, IRON_ID), app.judge.waiting()]).toEqual([['not-asked', 'take'], []]);
      await writeIron(START - HOUR + 5000);
      await app.sync.refresh();
      expect(app.asked('Iron Tester')).toHaveLength(1);
      expect(told(onSnapshot).at(-1)).toEqual([IRON_ID, START - HOUR + 4000]);
      expect(onSnapshot.mock.lastCall[0]).toBe(app.store.get(IRON_ID));
    });

    it('keeps another save out of an account nobody plays', async () => {
      await installRunelite();
      const app = await startApp();
      app.http.getJson.mockImplementation(async (url) => {
        if (isMainTable(url)) return fixtureJson('hiscores-main');
        throw notFound(url);
      });
      await app.sync.refresh();
      expect(app.judge.isOther(IRON_ID)).toMatchObject({ why: 'first-sight', canClaim: true });
      expect(app.store.get(IRON_ID).sections).not.toHaveProperty('equipment');
    });

    it('has them asked once for an account that is played while the player looks at another one', async () => {
      await installRunelite();
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      await app.settings.set({ selectedAccountId: IRON_ID });
      await app.sync.refresh();
      expect(app.sync.state().activeId).toBe(IRON_ID);
      expect(app.asked()).toEqual([hiscoresUrl('Iron Tester'), hiscoresUrl('Test Main')]);
      expect([said(onSnapshot), said(onSnapshot, IRON_ID)]).toEqual([['not-asked', 'take'], ['not-asked', 'take']]);
      // They are shown for the one on screen alone, which is asked for every quarter of an hour.
      await goOn(app, 20 * MINUTE);
      expect(app.asked().slice(2)).toEqual([hiscoresUrl('Iron Tester')]);
      expect(said(onSnapshot).slice(2)).toEqual(['take']);
    });

    // Nothing waits after the first start any more, and still the one who is played is held against what they say.
    it('has them asked once in each run for an account that is played while the player looks at another one', async () => {
      await installRunelite();
      const before = await startApp();
      await before.sync.refresh();
      await before.sync.select(IRON_ID);
      const app = await startApp({ time: START + HOUR });
      for (let cycles = 0; cycles < 3; cycles += 1) await goOn(app, 20_000);
      expect(app.asked('Test Main')).toHaveLength(1);
    });

    it('has them asked again for such an account until they answered, a minute after each try', async () => {
      await installRunelite();
      await writeProfile({ text: withoutOtherModes() });
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      await app.settings.set({ selectedAccountId: IRON_ID });
      const mainFails = (error) => async (url) => {
        if (url === hiscoresUrl('Test Main')) throw error(url);
        return everyoneIsAMain(url);
      };
      app.http.getJson.mockImplementation(mainFails(unreachable));
      await app.sync.refresh();
      await goOn(app, 59_000);
      expect(app.asked('Test Main')).toHaveLength(1);
      await goOn(app, 1000);
      expect(app.asked('Test Main')).toHaveLength(2);
      // "Not listed" is an answer.
      app.http.getJson.mockImplementation(mainFails(notFound));
      await goOn(app, MINUTE);
      await goOn(app, 20 * MINUTE);
      expect(app.asked('Test Main')).toHaveLength(3);
      expect(said(onSnapshot)).toEqual(['not-asked', 'take', 'take', 'take', 'take', 'take']);
    });

    // Another plugin writes the title of the window, or RuneLite was told to leave the name out: nobody counts as logged in.
    it.each([['while another one is picked', IRON_ID], ['while none is picked', null]])('has them asked once for an account that is played in a window that does not name it, %s', async (_label, selectedAccountId) => {
      await installRunelite();
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      await app.settings.set({ selectedAccountId });
      app.windows.running = true;
      await app.sync.refresh();
      expect(app.sync.state()).toMatchObject({ activeId: selectedAccountId, online: [] });
      expect(app.asked('Test Main')).toHaveLength(1);
      expect(told(onSnapshot)).toContainEqual([MAIN_ID, MAIN_SNAPSHOT_AT]);

      await goOn(app, 20 * MINUTE);
      expect(app.asked('Test Main')).toHaveLength(1);
      expect(said(onSnapshot)).toEqual(['not-asked', 'take', 'take']);
      expect(app.sync.state()).toMatchObject({ activeId: selectedAccountId, online: [] });
    });

    it('has them not asked for one that was hidden in an earlier run and is still stored', async () => {
      await installRunelite();
      const before = await startApp();
      await before.sync.refresh();
      await before.sync.select(IRON_ID);
      await before.sync.hide(MAIN_ID);

      const app = await startApp({ time: START + HOUR });
      for (let cycles = 0; cycles < 3; cycles += 1) await goOn(app, 20_000);
      expect(app.store.get(MAIN_ID)).not.toBeNull();
      expect(app.asked()).toEqual([hiscoresUrl('Iron Tester')]);
    });

    it('has them not asked for a hidden account that is played', async () => {
      await installRunelite();
      const app = await startApp();
      await app.settings.set({ selectedAccountId: IRON_ID, hiddenAccountIds: [MAIN_ID] });
      await app.sync.refresh();
      await goOn(app, 20_000);
      expect(app.asked()).toEqual([hiscoresUrl('Iron Tester')]);
    });

    // A check asks nothing. The next cycle does, and finds out whether that account is the one in use now.
    it('waits for the next cycle when a five-second check finds an account that was never seen', async () => {
      await installRunelite();
      await withoutIron();
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      app.windows.rsns = ['Test Main'];
      app.sync.start();
      await app.tick();
      app.clock.time = START + 5000;
      await writeIron(app.clock.time);
      await app.check();
      expect([said(onSnapshot, IRON_ID), app.asked('Iron Tester')]).toEqual([['not-asked'], []]);
      expect(app.store.get(IRON_ID).sections).not.toHaveProperty('equipment');
      app.windows.rsns = ['Iron Tester'];
      app.clock.time = START + 20_000;
      await app.tick();
      expect(app.sync.state().activeId).toBe(IRON_ID);
      app.clock.time = START + 25_000;
      await writeIron(app.clock.time);
      await app.check();
      expect(told(onSnapshot).slice(1)).toEqual([[IRON_ID, START + 4000], [IRON_ID, START + 24_000]]);
      expect(app.asked('Iron Tester')).toHaveLength(1);
    });

    // An account never has less than they once said, whatever they say of its name now.
    it('goes by what they said last while they cannot be reached, and when they no longer list the player', async () => {
      await installRunelite();
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      await app.sync.refresh();
      for (const error of [unreachable, notFound]) {
        app.http.getJson.mockImplementation(failing(error));
        await goOn(app, 16 * MINUTE);
        await goOn(app, 1000);
      }
      expect(app.asked('Test Main')).toHaveLength(5);
      expect(said(onSnapshot).slice(1)).toEqual(Array.from({ length: 5 }, () => 'take'));
      // Without their word it would be held.
      app.clock.time += MINUTE;
      const less = { totalXp: 5000, skills: { Attack: { level: 20, boostedLevel: 20, xp: 5000 } } };
      await writeSnapshot('Test Main.json', mainAt(app.clock.time - 1000, less));
      await app.sync.refresh();
      expect(onSnapshot.mock.lastCall[2]).toMatchObject({ use: 'refuse', why: 'experience' });
    });

    it('goes by their answer for a name that was typed', async () => {
      await installRunelite();
      await withoutIron();
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      await app.sync.refresh();
      expect(await app.sync.addByRsn('Iron Tester')).toEqual({ ok: true, id: IRON_ID });
      app.http.getJson.mockClear();
      await writeIron(app.clock.time);
      await app.sync.refresh();
      expect([app.asked(), said(onSnapshot, IRON_ID)]).toEqual([[], ['take']]);
    });

    // The settings on disk are from before the player logged in, so the name in them can be one that has moved on since.
    it('is told of the number once RuneLite has saved the name of an account that was known by it alone', async () => {
      await writeSnapshot('Test Main.json', fixtureJson('exporter-logged-in'));
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      await app.sync.refresh();
      expect(said(onSnapshot, 'rsn:test main')).toEqual(['not-asked', 'take']);
      await writeProfile();
      await goOn(app, 20_000);
      expect(said(onSnapshot)).toEqual(['two-names']);
      expect(app.store.get('rsn:test main').sections.bank.at).toBe(MAIN_SNAPSHOT_AT - 42_000);

      await writeProfile({ savedAt: START + 80_000 });
      await goOn(app, 70_000);
      expect(said(onSnapshot).slice(1)).toEqual(['not-asked', 'take']);
      expect(told(onSnapshot).at(-1)).toEqual([MAIN_ID, START + 89_000]);
      // With it the two are proved to be one, and what was held by name goes along.
      expect(app.store.get('rsn:test main')).toBeNull();
      expect(app.store.get(MAIN_ID).sections).toMatchObject({ bank: { source: 'exporter' }, activities: { source: 'hiscores' } });
    });

    it('waits anew for an account that was removed and is shown again', async () => {
      await installRunelite();
      const onSnapshot = vi.fn();
      const app = await startApp({ onSnapshot });
      await app.sync.refresh();
      for (const id of [MAIN_ID, IRON_ID]) await app.sync.remove(id);
      onSnapshot.mockClear();
      await withoutIron();
      app.http.getJson.mockImplementation(failing(unreachable));
      await app.sync.show([MAIN_ID, IRON_ID]);
      await goOn(app, 20_000);
      await app.sync.select(IRON_ID);
      await app.sync.refresh();
      expect(told(onSnapshot).at(-1)).toEqual([MAIN_ID, START + 19_000]);
      expect(said(onSnapshot, IRON_ID)).toEqual([]);
    });
  });

  // As src/main/index.js puts the two together, over days and starts of GearScape. No answer about whose save a snapshot shows
  // may bring on the next one: what the account buys on the evening after has to be written down.
  // The League is played in world 420, which the list does not have, or has as one of the main game.
  describe.each([
    ['a world the list does not have', false, madeUpWorlds({ other: [540], unlisted: [420, 999] })],
    ['a world the list has as an ordinary one', true, madeUpWorlds({ other: [540] })],
  ])('with the watch of the gear behind it, and a League in %s', (_worlds, isListed, worlds) => {
    const [WHIP, M, DAY] = [4151, 1_000_000, 24 * HOUR];
    const [TESTER, IRON] = ['Test Main', 'Iron Tester'];
    const ID = { [TESTER]: MAIN_ID, [IRON]: IRON_ID };
    const LATER_DAYS = [1, 2, 3, 14, 30, 61];

    // Why the save that RuneLite shows is not that of the account, false where it is.
    const otherOf = (me, id = MAIN_ID) => { const other = me.app.judge.isOther(id); return other && other.why; };

    // A player with 150M, of which 100M in Attack. xp and hiscores: by name, { attack, cooking }; hiscores may be an error too.
    // hasOtherMode: whether RuneLite has a profile of another mode for them, as it has once a League was played with it.
    async function player({ hasSkillsBlock = true, hasOtherMode = true } = {}) {
      const text = hasOtherMode ? fixtureText('rsprofile.properties') : withoutOtherModes();
      await writeProfile({ text });
      const me = { time: START, xp: { [TESTER]: { attack: 100 * M, cooking: 50 * M } }, hiscores: {}, windows: [TESTER], app: null, files: null, watch: null };
      const runs = [];
      const row = (name, xp) => ({ name, rank: 1, level: 99, xp });
      const answer = async (url) => {
        const name = Object.keys(ID).find((each) => url === hiscoresUrl(each));
        const known = me.hiscores[name];
        if (known === undefined) throw notFound(url);
        if (known === 'down') throw unreachable(url);
        return { skills: [row('Overall', known.attack + known.cooking), row('Attack', known.attack), row('Cooking', known.cooking)], activities: [] };
      };
      const settled = async (work) => { await work; await Promise.all(runs); };
      Object.assign(me, {
        pass(ms) { me.time += ms; if (me.app) me.app.clock.time = me.time; },
        // GearScape is started, over the files it left.
        async open() {
          me.app?.sync.stop();
          me.app = await startApp({ time: me.time, worlds, onSnapshot: (...given) => { runs.push(me.watch.seen(...given)); } });
          const { store, accounts } = me.app;
          me.files = accounts.files;
          me.watch = createGearWatch({ files: me.files, isGear: async () => () => true, isOn: () => true, isKnown: (id) => store.get(id) !== null });
          me.app.http.getJson.mockImplementation(answer);
          me.app.windows.rsns = me.windows;
          me.app.sync.start();
          await me.cycle();
        },
        cycle: () => settled(me.app.tick()),
        check: () => settled(me.app.check()),
        // The plugin writes its file, with something bought for that price in the first slot.
        async write(price = null, { name = TESTER, world = 301, xp = me.xp[name] } = {}) {
          const offers = price === null ? [] : [{ slot: 0, state: 'BOUGHT', itemId: WHIP, listedPrice: price, totalQuantity: 1, completedQuantity: 1, spent: price }];
          const box = { loaded: true, fromCache: false, lastSeenTimestamp: me.time, items: [] };
          await writeSnapshot(`${name}.json`, mainAt(me.time, {
            rsn: name, world, totalXp: xp.attack + xp.cooking, grandExchange: { loaded: true, activeCount: offers.length, offers },
            skills: hasSkillsBlock ? { Attack: { level: 99, xp: xp.attack }, Cooking: { level: 99, xp: xp.cooking } } : undefined,
            bank: box, inventory: box, equipment: box, combat: { inCombat: false, target: null },
          }));
        },
        gain(xp, name = TESTER) { me.xp[name] = { ...me.xp[name], attack: me.xp[name].attack + xp }; },
        logout(name = TESTER) { me.hiscores[name] = me.xp[name]; },
        // Logs in, trains a little and buys something for that price, which stays in its slot. RuneLite saves its settings now
        // and then while it runs. Then logs out.
        async evening(price, { name = TESTER, world, restart = false } = {}) {
          if (restart) await me.open();
          for (const look of [me.cycle, me.check, me.cycle]) {
            me.pass(5000);
            me.gain(20_000, name);
            await me.write(price, { name, world });
            if (look === me.check) await writeProfile({ text, savedAt: me.time });
            await look();
          }
          me.logout(name);
        },
        // Two snapshots of the League that is played under the name.
        async league(price, xp, { world = 420, ...more } = {}) {
          for (const look of [me.cycle, me.check]) {
            me.pass(5000);
            await me.write(price, { world, xp, ...more });
            await look();
          }
        },
        // The evenings of that many days after today, each with its number for a price.
        async evenings(days, options) {
          const start = me.time;
          for (const day of days) {
            me.pass(start + day * DAY - me.time);
            await me.evening(day, options);
          }
        },
        purchases: async (name = TESTER) => (await me.files.book.get({ id: ID[name], rsn: name })).offers.map(({ spent }) => spent),
      });
      me.logout();
      return me;
    }

    it('writes nothing down of a League that is the first thing it sees, and then all of the account', async () => {
      const me = await player();
      await me.write(7000, { world: 420, xp: { attack: 3 * M, cooking: 0 } });
      await me.open();
      await me.league(7000, { attack: 3 * M, cooking: 0 });
      expect(await me.purchases()).toEqual([]);
      expect(otherOf(me)).toBe('first-sight');
      await me.evenings([1]);
      expect(await me.purchases()).toEqual([1]);
      expect(otherOf(me)).toBe(false);
    });

    it('knows a League that is above the account in all, by a skill it has less in, over each start', async () => {
      const me = await player();
      await me.open();
      await me.evening(1000);
      for (const restart of [false, true]) {
        me.pass(DAY);
        await me.write(7000, { world: 420, xp: { attack: 160 * M, cooking: 2 * M } });
        if (restart) await me.open();
        await me.league(7000, { attack: 160 * M, cooking: 3 * M });
      }
      expect(await me.purchases()).toEqual([1000]);
    });

    it('does not wait for longer than one try when the hiscores cannot be reached', async () => {
      const me = await player({ hasOtherMode: false });
      me.hiscores[TESTER] = 'down';
      await me.write(1000);
      await me.open();
      expect(await me.purchases()).toEqual([1000]);
    });

    // The offers stay in their slots, so what was bought meanwhile is written down once the hiscores tell whose it is.
    it('waits for the hiscores where RuneLite knows another mode of the player, and then writes down what was held', async () => {
      const me = await player();
      me.hiscores[TESTER] = 'down';
      await me.write(1000);
      await me.open();
      expect([await me.purchases(), otherOf(me)]).toEqual([[], 'first-sight']);
      me.logout();
      me.pass(MINUTE);
      await me.write(1000);
      await me.cycle();
      await me.write(1000);
      await me.cycle();
      expect([await me.purchases(), otherOf(me)]).toEqual([[1000], false]);
    });

    // The answer knows what was gained since the file was last read, and the last file is from just before the logout.
    it.each([[false], [true]])('records the evenings after one where the hiscores were asked during the logout (GearScape started anew each time: %s)', async (restart) => {
      const me = await player();
      await me.open();
      await me.evening(1000);
      me.pass(16 * MINUTE);
      await me.write(1000);
      me.gain(80);
      const { getJson } = me.app.http;
      const answer = getJson.getMockImplementation();
      getJson.mockImplementationOnce(async (url) => {
        me.pass(1000);
        await me.write(2000);
        me.gain(120);
        me.logout();
        me.pass(1000);
        return answer(url);
      });
      await me.cycle();
      await me.check();
      expect(await me.purchases()).toEqual([1000, 2000]);
      expect(otherOf(me)).toBe(false);
      await me.evenings(LATER_DAYS, { restart });
      expect(await me.purchases()).toEqual([1000, 2000, ...LATER_DAYS]);
    });

    // The file lacks the last seconds before the logout, or all that was gained elsewhere since.
    it.each([[0, true], [80, true], [3 * M, false]])('records the evenings after a start where the file found lacks %i experience', async (lacking, isTaken) => {
      const me = await player();
      await me.write(1000);
      me.gain(lacking);
      me.logout();
      me.pass(HOUR);
      await me.open();
      expect(await me.purchases()).toEqual(isTaken ? [1000] : []);
      // Nothing is remembered of the account, and the only one who knows it says that it has more.
      expect(otherOf(me)).toBe(isTaken ? false : 'first-sight');
      await me.evenings(LATER_DAYS, { restart: true });
      expect(otherOf(me)).toBe(false);
      expect((await me.purchases()).filter((price) => price !== 1000)).toEqual(LATER_DAYS);
    });

    // The League's world is one of the main game again once it is over, and may be where the account always goes.
    it.each([
      ['far below the account', { attack: 3 * M, cooking: 0 }, true], ['above it in all', { attack: 160 * M, cooking: M }, true],
      ['far below the account, without the skills', { attack: 3 * M, cooking: 0 }, false],
      ['above it in all, without the skills', { attack: 160 * M, cooking: M }, false],
    ])('records what the account buys in the world where a League was played, %s', async (_label, league, hasSkillsBlock) => {
      const me = await player({ hasSkillsBlock });
      await me.open();
      await me.evening(1000);
      for (let day = 0; day < 4; day += 1) {
        me.pass(5 * DAY);
        await me.league(7000, { ...league, attack: league.attack + day * 100_000 });
        me.pass(HOUR);
        await me.evening(1000);
      }
      await me.evenings(LATER_DAYS, { world: 420, restart: true });
      expect((await me.purchases()).filter((price) => price < 1000)).toEqual(LATER_DAYS);
      expect(await me.purchases()).not.toContain(7000);
    });

    // The world says it is the main game, no skill is named, it has little more in all, and RuneLite has no profile of another
    // mode: nothing tells it from the account. The hiscores do once the account was played again, and GearScape has not forgotten
    // that it had no proof.
    it.runIf(isListed)('takes a League for the account where nothing tells them apart, and the account is what it was afterwards', async () => {
      const me = await player({ hasSkillsBlock: false, hasOtherMode: false });
      await me.open();
      await me.evening(1000);
      me.pass(5 * DAY);
      await me.league(7000, { attack: 160 * M, cooking: M });
      expect(await me.purchases()).toEqual([1000, 7000]);
      await me.evenings([1, 2], { restart: true });
      expect(await me.purchases()).toEqual([1000, 7000, 1, 2]);
      expect(otherOf(me)).toBe(false);
      await me.evenings(LATER_DAYS, { restart: true });
      expect(await me.purchases()).toEqual([1000, 7000, 1, 2, ...LATER_DAYS]);
    });

    // What the hiscores said before the computer went to sleep says nothing of how much the account may have since.
    it.each([[true], [false]])('records an account that gained 25M elsewhere while the computer slept (skills in the file: %s)', async (hasSkillsBlock) => {
      const me = await player({ hasSkillsBlock });
      await me.open();
      await me.evening(1000);
      me.pass(25 * DAY);
      me.gain(25 * M);
      me.logout();
      // The check comes before the cycle that asks them again. So much can be another save, and waits for that.
      await me.write(2000);
      await me.check();
      expect([await me.purchases(), otherOf(me)]).toEqual([[1000], 'not-asked']);
      await me.cycle();
      expect([await me.purchases(), otherOf(me)]).toEqual([[1000, 2000], false]);
      await me.evenings(LATER_DAYS);
      expect(await me.purchases()).toEqual([1000, 2000, ...LATER_DAYS]);
    });

    it('records an account that gained 25M elsewhere while another one was in use for three weeks', async () => {
      const me = await player();
      me.xp[IRON] = { attack: 300 * M, cooking: 0 };
      me.logout(IRON);
      await me.open();
      await me.evening(1000);
      me.windows.splice(0, 1, IRON);
      await me.evenings([1, 8, 15, 21], { name: IRON });
      expect(await me.purchases(IRON)).toEqual([1, 8, 15, 21]);
      me.gain(25 * M);
      me.logout();
      me.windows.splice(0, 1, TESTER);
      await me.evenings(LATER_DAYS);
      expect(await me.purchases()).toEqual([1000, ...LATER_DAYS]);
    });

    // The first start after the update: its file goes on saying that it is logged in, in the League it was last played in.
    it('writes nothing down of a League in the file of an account that is not in use, and all of that account later', async () => {
      const me = await player();
      await me.write(7000, { world: 420, xp: { attack: 3 * M, cooking: 0 } });
      me.pass(2 * DAY);
      me.xp[IRON] = { attack: 300 * M, cooking: 0 };
      me.logout(IRON);
      me.windows.splice(0, 1, IRON);
      await me.write(1000, { name: IRON });
      await me.open();
      await me.evening(1000, { name: IRON });
      expect([await me.purchases(), await me.purchases(IRON)]).toEqual([[], [1000]]);
      me.windows.splice(0, 1, TESTER);
      await me.evenings(LATER_DAYS);
      expect(await me.purchases()).toEqual(LATER_DAYS);
    });

    // The hiscores of the run before are stored with the account, and nothing is known of its save yet.
    it.each([[1], [8], [16]])('records from the first moment on when an update brings the recording %i minutes after the last start', async (minutes) => {
      const me = await player();
      await me.open();
      await me.evening(1000);
      for (const folder of ['gear-use', 'portfolio']) await rm(path.join(tmp, 'userData', folder), { recursive: true });
      me.pass(minutes * MINUTE);
      await me.write(2000);
      await me.open();
      expect(await me.purchases()).toEqual([2000]);
      await me.cycle();
      expect(me.app.asked()).toEqual([hiscoresUrl(TESTER)]);
    });

    it('comes back to the account after a League was the first thing it saw while it was offline', async () => {
      const me = await player();
      me.hiscores[TESTER] = 'down';
      await me.write(7000, { world: 420, xp: { attack: 160 * M, cooking: 0 } });
      await me.open();
      // Not even a world of the main game says that it is none: RuneLite knows one of the player.
      expect([await me.purchases(), otherOf(me)]).toEqual([[], 'first-sight']);
      // The hiscores answer after the first evening. What was bought on it and is gone from the slots by then is not known.
      await me.evenings(LATER_DAYS);
      expect(await me.purchases()).toEqual(LATER_DAYS.slice(1));
    });

    // Its title does not name the player, and the page shows another account or none.
    it.each([[IRON_ID], [null]])('records an account that is played in a window without its name while %s is picked', async (picked) => {
      const me = await player();
      me.xp[IRON] = { attack: 300 * M, cooking: 0 };
      me.logout(IRON);
      await me.write(1000, { name: IRON });
      me.windows.splice(0, 1);
      await me.open();
      me.app.windows.running = true;
      await me.app.sync.select(picked);
      await me.cycle(); // the one that select() began: the first evening would join it, and it may have read the files already
      await me.evenings(LATER_DAYS);
      expect(await me.purchases()).toEqual(LATER_DAYS);
      expect(me.app.sync.state().online).toEqual([]);
    });

    // Nobody the hiscores list, or a player who is offline for months: only what GearScape remembers is there.
    describe('of a player the hiscores do not list', () => {
      const unlisted = async () => {
        const me = await player();
        me.logout = () => {};
        me.hiscores[TESTER] = undefined;
        return me;
      };
      // The first thing it sees is the account, and only the player can say so.
      const known = async () => {
        const me = await unlisted();
        await me.write();
        await me.open();
        expect(otherOf(me)).toBe('first-sight');
        expect(await me.app.judge.claim(MAIN_ID)).toBe(true);
        await me.cycle();
        expect(otherOf(me)).toBe(false);
        return me;
      };
      // It trained Attack above all, and has more in all than the account.
      const LEAGUE = { attack: 160 * M, cooking: 20 * M };

      // One evening of a League has cost it two months of purchases.
      it.each([[false], [true]])('refuses the evenings of a League and loses nothing of the account (GearScape started anew each time: %s)', async (restart) => {
        const me = await known();
        await me.evenings([1, 2, 3], { restart });
        const bought = [1, 2, 3];
        for (const [more, days] of [[0, [1, 2]], [30 * M, [1, 5, 20]], [90 * M, [1, 40]]]) {
          if (restart) await me.open();
          me.pass(HOUR);
          await me.league(7000, { attack: LEAGUE.attack + more, cooking: LEAGUE.cooking });
          expect(otherOf(me)).toBe('experience');
          await me.evenings(days, { restart });
          expect(otherOf(me)).toBe(false);
          bought.push(...days);
        }
        expect(await me.purchases()).toEqual(bought);
      });

      // It gains more elsewhere than the League had: by the totals alone it would be the League from then on.
      it('records the account that passed the League between two evenings', async () => {
        const me = await known();
        await me.evening(1000);
        await me.league(7000, { attack: 104 * M, cooking: 48 * M });
        me.gain(10 * M);
        await me.evenings(LATER_DAYS, { restart: true });
        expect(await me.purchases()).toEqual([1000, ...LATER_DAYS]);
      });

      it('goes by the save the player claims where the League was the first one it saw', async () => {
        const me = await unlisted();
        await me.write(7000, { world: 420, xp: LEAGUE });
        await me.open();
        await me.league(7000, LEAGUE);
        expect([await me.purchases(), otherOf(me)]).toEqual([[], 'first-sight']);
        // The account comes next, and nothing tells which of the two it is either.
        me.pass(DAY);
        await me.write(1000);
        await me.cycle();
        await me.write(1000);
        await me.cycle();
        expect([await me.purchases(), otherOf(me)]).toEqual([[], 'first-sight']);

        expect(await me.app.judge.claim(MAIN_ID)).toBe(true);
        await me.cycle();
        expect(await me.purchases()).toEqual([1000]);
        await me.evenings([1, 2], { restart: true });
        me.pass(HOUR);
        await me.league(8000, { attack: LEAGUE.attack + 10 * M, cooking: LEAGUE.cooking });
        expect(otherOf(me)).toBe('experience');
        await me.evenings(LATER_DAYS, { restart: true });
        expect(await me.purchases()).toEqual([1000, 1, 2, ...LATER_DAYS]);
      });
    });

    // The hiscores may still list whoever had the name before.
    it('comes back to an account that took over the name of a player with more, once it has logged out', async () => {
      const me = await player();
      me.hiscores[TESTER] = { attack: 400 * M, cooking: 100 * M };
      await me.open();
      await me.evening(1000);
      expect(await me.purchases()).toEqual([]);
      await me.evenings(LATER_DAYS);
      expect(await me.purchases()).toEqual(LATER_DAYS);
    });

    it('goes on while the hiscores are those of a week before, and while they list nobody', async () => {
      const me = await player();
      await me.open();
      await me.evening(1000);
      const before = me.hiscores[TESTER];
      const start = me.time;
      for (const [day, hiscores] of [[7, before], [8, before], [9, undefined], [10, undefined]]) {
        me.pass(start + day * DAY - me.time);
        me.hiscores[TESTER] = hiscores;
        await me.evening(day, { restart: true });
      }
      expect(await me.purchases()).toEqual([1000, 7, 8, 9, 10]);
    });

    it('goes on after the clock was set back by a month', async () => {
      const me = await player();
      await me.open();
      await me.evening(1000);
      me.pass(-30 * DAY);
      await me.evenings([1, 2, 3]);
      expect(await me.purchases()).toEqual([1000, 1, 2, 3]);
    });

    it('never takes a League for the account that is all the player does for ten weeks', async () => {
      const me = await player();
      await me.open();
      await me.evening(1000);
      for (let week = 0; week < 10; week += 1) {
        me.pass(7 * DAY);
        if (week % 2 === 0) await me.open();
        await me.league(7000 + week, { attack: (130 + 5 * week) * M, cooking: week * M });
      }
      expect(await me.purchases()).toEqual([1000]);
      await me.evenings(LATER_DAYS);
      expect(await me.purchases()).toEqual([1000, ...LATER_DAYS]);
    });

    it('follows an account that is played while another one is picked on the page', async () => {
      const me = await player();
      me.xp[IRON] = { attack: 300 * M, cooking: 0 };
      me.logout(IRON);
      await me.write(1000, { name: IRON });
      await me.open();
      await me.app.sync.select(IRON_ID);
      await me.league(7000, { attack: 160 * M, cooking: M });
      expect(me.app.sync.state().activeId).toBe(IRON_ID);
      expect(await me.purchases()).toEqual([]);
      await me.evenings(LATER_DAYS);
      expect(await me.purchases()).toEqual(LATER_DAYS);
    });
  });

  it('is not told of a snapshot of an account that was not logged in', async () => {
    await writeProfile();
    await writeSnapshot('Test Main.json', mainAt(MAIN_SNAPSHOT_AT, { gameState: 'LOGIN_SCREEN' }));
    const onSnapshot = vi.fn();
    const { sync, store } = await startApp({ onSnapshot });
    await sync.refresh();
    expect(store.get(MAIN_ID).sections.bank).toBeDefined();
    expect(onSnapshot).not.toHaveBeenCalled();
  });

  it('is told nothing of a hidden account, and gets the snapshot once the account is shown again', async () => {
    await installRunelite();
    const onSnapshot = vi.fn();
    const { sync, clock } = await startApp({ onSnapshot });
    await sync.refresh();
    await sync.hide(IRON_ID);
    onSnapshot.mockClear();

    clock.time = START + MINUTE;
    await writeSnapshot('Iron Tester.json', { ...fixtureJson('exporter-bank-unloaded'), timestamp: START + 50_000 });
    await sync.refresh();
    expect(onSnapshot).not.toHaveBeenCalled();

    await sync.show(IRON_ID);
    await sync.refresh();
    expect(told(onSnapshot)).toEqual([[IRON_ID, START + 50_000]]);
  });

  it('is not told of a snapshot the store could not save, but once it could', async () => {
    await installRunelite();
    const onSnapshot = vi.fn();
    const { sync, store } = await startApp({ onSnapshot });
    const { apply } = store;
    vi.spyOn(store, 'apply').mockImplementation(async (partial) => {
      if (partial.rsn === 'Test Main') throw new Error('disk full');
      return apply(partial);
    });
    const ofMain = () => told(onSnapshot).filter(([id]) => id === MAIN_ID);
    await sync.refresh();
    expect(ofMain()).toEqual([]);

    store.apply.mockRestore();
    await sync.refresh();
    expect(ofMain()).toEqual([[MAIN_ID, MAIN_SNAPSHOT_AT]]);
  });

  it.each([
    ['throws', () => { throw new Error('a mistake'); }, 'a mistake'],
    ['rejects', async () => { throw new Error('a mistake'); }, 'a mistake'],
    // The error of a file names its path, and with it the account.
    ['rejects with the error of a file', async () => { throw Object.assign(new Error("EPERM: open 'C:/x.json'"), { code: 'EPERM' }); }, 'EPERM'],
  ])('does not break the cycle when it %s, and is told of the next snapshot all the same', async (_label, listener, logged) => {
    await installRunelite();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onSnapshot = vi.fn(listener);
    const { sync, store, clock } = await startApp({ onSnapshot });

    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, online: [MAIN_ID], providers: { exporter: { at: START, error: null } } });
    // Two accounts, and two answers for each.
    expect(onSnapshot).toHaveBeenCalledTimes(4);
    expect(errors.mock.calls).toEqual(Array.from({ length: 4 }, () => ['A snapshot was not followed:', logged]));
    expect(store.get(MAIN_ID).sections.bank.source).toBe('exporter');

    // What went wrong there is no reason to hand the store the snapshot again.
    await sync.refresh();
    expect(onSnapshot).toHaveBeenCalledTimes(4);
    clock.time = START + 20_000;
    await writeSnapshot('Test Main.json', mainAt(clock.time - 1000));
    await sync.refresh();
    expect(onSnapshot).toHaveBeenCalledTimes(5);
  });

  it('is not waited for', async () => {
    await installRunelite();
    const onSnapshot = vi.fn(() => new Promise(() => {}));
    const { sync } = await startApp({ onSnapshot });
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, cycles: 1 });
    expect(onSnapshot).toHaveBeenCalled();
  });
});

// "Remove from GearScape". RuneLite's config and the exporter go on naming every account that was
// ever logged in, and a cycle reads them every 20 seconds: an account whose snapshot was merely
// deleted would be back within seconds. So a removed account is hidden (settings.hiddenAccountIds),
// and nothing of a hidden account is stored, chosen or fetched until it is shown again.
describe('hidden and removed accounts', () => {
  const accountFile = (name) => path.join(accountsDir(), name);
  const exists = (file) => stat(file).then(() => true, () => false);
  const ids = (store) => store.list().map((account) => account.id).sort();

  it('hide: the account is no longer chosen, and what RuneLite and the exporter hold of it is not stored', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    const before = app.store.get(IRON_ID);

    const state = await app.sync.hide(IRON_ID);

    expect(state).toMatchObject({ activeId: MAIN_ID, reason: 'exporter' });
    expect(app.settings.get()).toMatchObject({ hiddenAccountIds: [IRON_ID], hiddenAccountNames: { [IRON_ID]: 'Iron Tester' } });
    // Hidden, not removed: the snapshot stays.
    expect(app.store.get(IRON_ID)).toBe(before);
    expect(app.payloads('sync-status').at(-1)).toEqual(state);

    // RuneLite saves its config and the plugin writes a new snapshot for the hidden account.
    await writeProfile({ savedAt: START + MINUTE });
    await writeSnapshot('Iron Tester.json', { ...fixtureJson('exporter-bank-unloaded'), timestamp: START + 60_000 });
    app.clock.time = START + 2 * MINUTE;
    await app.sync.refresh();
    expect(app.store.get(IRON_ID)).toBe(before);

    // It cannot be chosen by hand either.
    expect(await app.sync.select(IRON_ID)).toMatchObject({ activeId: MAIN_ID, mode: 'auto' });
    expect(app.settings.get().selectedAccountId).toBeNull();
  });

  it('hide: an account that is logged in and hidden is not listed as online', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    // Both accounts are being played.
    await writeSnapshot('Iron Tester.json', { ...fixtureJson('exporter-bank-unloaded'), timestamp: START - 5000 });
    expect(await app.sync.refresh()).toMatchObject({ activeId: MAIN_ID, online: [IRON_ID, MAIN_ID] });

    expect(await app.sync.hide(IRON_ID)).toMatchObject({ activeId: MAIN_ID, online: [MAIN_ID] });
    expect(await app.sync.refresh()).toMatchObject({ activeId: MAIN_ID, online: [MAIN_ID] });
  });

  it('remove: the stored snapshot goes, and the account does not come back from RuneLite, the exporter or a new start', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    expect(await exists(accountFile(`${IRON_ID}.json`))).toBe(true);

    const state = await app.sync.remove(IRON_ID);

    expect(state).toMatchObject({ activeId: MAIN_ID, reason: 'exporter' });
    expect(app.store.get(IRON_ID)).toBeNull();
    expect(await exists(accountFile(`${IRON_ID}.json`))).toBe(false);
    // Its name is kept with its id, so Settings can list it to be shown again.
    expect(app.settings.get()).toMatchObject({ hiddenAccountIds: [IRON_ID], hiddenAccountNames: { [IRON_ID]: 'Iron Tester' } });

    // RuneLite saves its config, which still has the account under its hash, and the plugin
    // writes a new snapshot, which names it by name only.
    await writeProfile({ savedAt: START + MINUTE });
    await writeSnapshot('Iron Tester.json', { ...fixtureJson('exporter-bank-unloaded'), timestamp: START + 60_000 });
    app.clock.time = START + 2 * MINUTE;
    await app.sync.refresh();
    expect(ids(app.store)).toEqual([LEGACY_ID, MAIN_ID].sort());

    const again = await startApp({ time: START + 3 * MINUTE });
    await again.sync.refresh();
    expect(ids(again.store)).toEqual([LEGACY_ID, MAIN_ID].sort());
  });

  // The question before a removal says so (components/accountMenu.js of the renderer).
  it('remove: the purchases, the trades and the days of use stay on the computer, and are there again once the account is shown', async () => {
    await installRunelite();
    // Read anew from the disk each time.
    const records = () => {
      const { files, trades } = createAccounts({ dir: userData(), app: '2.4.2-beta.16', clock: { now: () => START, isWrong: () => false }, worlds: madeUpWorlds() });
      return { ...files, trades };
    };
    const [WHIP, AT] = [4151, CONFIG_SAVED_AT];
    const app = await startApp();
    await app.sync.refresh();
    const account = app.store.get(IRON_ID);

    const { book, use, trades } = records();
    await book.change(account, (held, { newId }) => {
      const { book: bought } = addEntry(held, { side: 'buy', itemId: WHIP, quantity: 1, price: 1_234_567, day: '2026-09-02' }, { now: AT, id: newId() });
      return setMark(bought, 6585, { keep: true });
    });
    await use.change(account, (held) => ({ use: observe(held, { day: '2026-09-02', worn: [WHIP], carried: [], fighting: true, held: [WHIP], bankDay: null }, { isGear: () => true }) }));
    await trades.change(account, (held, { newId }) => {
      const { ledger, trade } = startTrade(held, { itemId: WHIP, name: 'Abyssal whip', icon: null, exempt: false, plan: null }, { now: AT, id: newId() });
      return addFill(ledger, trade.id, 'buy', { quantity: 2, price: 1_500_000 }, { now: AT, id: newId() });
    });
    const recorded = async () => {
      const files = records();
      return { book: await files.book.get(account), use: await files.use.get(account), trades: await files.trades.get(account) };
    };
    const before = await recorded();
    expect([before.book.entries.length, before.use.days, before.trades.trades.length]).toEqual([1, ['2026-09-02'], 1]);

    await app.sync.remove(IRON_ID);
    expect(app.store.get(IRON_ID)).toBeNull();
    for (const folder of ['portfolio', 'gear-use', 'trades']) expect(await exists(path.join(userData(), folder, `${IRON_ID}.json`)), folder).toBe(true);

    await app.sync.show(IRON_ID);
    await app.sync.refresh();
    expect(app.store.get(IRON_ID)).toMatchObject({ id: IRON_ID, rsn: 'Iron Tester' });
    expect(await recorded()).toEqual(before);
  });

  it('remove: the account logged in right now goes as well, and the app shows the next account by the rules, without an error', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    await app.settings.set({ defaultAccountId: LEGACY_ID });
    app.http.getJson.mockClear();
    const from = app.events.length;

    const state = await app.sync.remove(MAIN_ID);

    expect(state).toMatchObject({ activeId: LEGACY_ID, mode: 'auto', reason: 'default', online: [] });
    expect(Object.values(state.providers).map((provider) => provider.error)).toEqual([null, null, null]);
    expect(app.events.slice(from)).toEqual([
      { event: 'account-changed', payload: { activeId: LEGACY_ID } },
      { event: 'sync-status', payload: state },
    ]);
    expect(app.settings.get().lastActiveAccountId).toBe(LEGACY_ID);

    // Its exporter snapshot still says LOGGED_IN and is fresh, and the window carries its name.
    app.windows.rsns = ['Test Main'];
    expect(await app.sync.refresh()).toMatchObject({ activeId: LEGACY_ID, reason: 'default', online: [] });
    expect(app.store.get(MAIN_ID)).toBeNull();
    // No hiscores were asked for it.
    expect(app.asked().filter((url) => url.includes(encodeURIComponent('Test Main')))).toEqual([]);
  });

  it('remove: a manual choice and a default that name the account are cleared in the same step', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.select(IRON_ID);
    await app.settings.set({ defaultAccountId: IRON_ID });

    const state = await app.sync.remove(IRON_ID);

    expect(app.settings.get()).toMatchObject({ selectedAccountId: null, defaultAccountId: null });
    expect(state).toMatchObject({ activeId: MAIN_ID, mode: 'auto', reason: 'exporter' });
    expect(app.payloads('account-changed').at(-1)).toEqual({ activeId: MAIN_ID });
  });

  it('remove: hiscores that arrive for the account after it was removed are not stored', async () => {
    await installRunelite();
    const app = await startApp();
    let answer = null;
    app.http.getJson.mockImplementationOnce(
      (url) =>
        new Promise((resolve) => {
          answer = () => resolve(everyoneIsAMain(url));
        }),
    );
    // The cycle shows Test Main and asks the hiscores for it.
    const cycle = app.sync.refresh();
    await vi.waitFor(() => expect(answer).toBeTypeOf('function'));

    await app.sync.remove(MAIN_ID);
    answer();
    await cycle;

    expect(app.store.get(MAIN_ID)).toBeNull();
    expect(await exists(accountFile(`${MAIN_ID}.json`))).toBe(false);
    // Nor is the lookup remembered: shown again in the same run, the account has no hiscores yet,
    // and nothing says it has.
    await app.sync.show(MAIN_ID);
    const shown = await app.sync.select(MAIN_ID);
    expect(shown).toMatchObject({ activeId: MAIN_ID, providers: { hiscores: { at: null, error: null } } });
    expect(app.store.get(MAIN_ID).sections.activities).toBeUndefined();
  });

  it('hide: hiscores that arrive for the account after it was hidden are neither stored nor counted as fetched', async () => {
    await installRunelite();
    const app = await startApp();
    let answer = null;
    app.http.getJson.mockImplementationOnce(
      (url) =>
        new Promise((resolve) => {
          answer = () => resolve(everyoneIsAMain(url));
        }),
    );
    const cycle = app.sync.refresh();
    await vi.waitFor(() => expect(answer).toBeTypeOf('function'));

    await app.sync.hide(MAIN_ID);
    answer();
    await cycle;

    expect(app.store.get(MAIN_ID).sections.activities).toBeUndefined();
    // Shown again, the account says it has no hiscores yet.
    expect(await app.sync.show(MAIN_ID)).toMatchObject({ activeId: MAIN_ID, providers: { hiscores: { at: null, error: null } } });
  });

  it('hide: a manual choice and a default that name the account are cleared in the same step', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.select(IRON_ID);
    await app.settings.set({ defaultAccountId: IRON_ID });

    const state = await app.sync.hide(IRON_ID);

    expect(app.settings.get()).toMatchObject({ selectedAccountId: null, defaultAccountId: null });
    expect(state).toMatchObject({ activeId: MAIN_ID, mode: 'auto', reason: 'exporter' });
    expect(app.payloads('account-changed').at(-1)).toEqual({ activeId: MAIN_ID });
  });

  // The settings refuse a list of more than 500 hidden accounts as a whole, without a word.
  it('hide and remove: past 500 hidden accounts nothing changes, nothing is deleted, and the call says so', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.select(IRON_ID);
    const others = Array.from({ length: 499 }, (_, index) => String(7_000_000_000 + index));
    await app.settings.set({ hiddenAccountIds: others });
    const from = app.events.length;

    await expect(app.sync.hide([IRON_ID, LEGACY_ID])).rejects.toThrow('GearScape keeps at most 500 hidden accounts');
    expect(app.settings.get()).toMatchObject({ selectedAccountId: IRON_ID, hiddenAccountIds: others, hiddenAccountNames: {} });
    expect(app.events.slice(from)).toEqual([]);

    // One more fits; the one after it does not, and its snapshot stays.
    expect(await app.sync.hide(IRON_ID)).toMatchObject({ activeId: MAIN_ID });
    await expect(app.sync.remove(LEGACY_ID)).rejects.toThrow('GearScape keeps at most 500 hidden accounts');
    expect(app.store.get(LEGACY_ID)).not.toBeNull();
    expect(await exists(accountFile('rsn_legacy_one.json'))).toBe(true);
    expect(app.settings.get().hiddenAccountIds).toHaveLength(500);
    expect(await app.sync.refresh()).toMatchObject({ activeId: MAIN_ID });
  });

  it('remove: an account renamed in the game stays out under its new name, and adding that name shows it again', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.remove(IRON_ID);

    // RuneLite's config names its hash with the new name, and the plugin writes a file under that
    // name, which says nothing but the name. The account is being played.
    await writeProfile({ text: fixtureText('rsprofile.properties').replace('displayName=Iron Tester', 'displayName=Iron Renamed'), savedAt: START + MINUTE });
    await writeSnapshot('Iron Renamed.json', { ...fixtureJson('exporter-bank-unloaded'), rsn: 'Iron Renamed', timestamp: START + MINUTE });
    app.windows.rsns = ['Test Main', 'Iron Renamed'];
    app.clock.time = START + 80_000;

    expect(await app.sync.refresh()).toMatchObject({ activeId: MAIN_ID, online: [MAIN_ID] });
    expect(ids(app.store)).toEqual([LEGACY_ID, MAIN_ID].sort());
    // And after a new start, which knows the new name only from the config.
    const again = await startApp({ time: START + 90_000 });
    again.windows.rsns = ['Test Main', 'Iron Renamed'];
    expect(await again.sync.refresh()).toMatchObject({ activeId: MAIN_ID, online: [MAIN_ID] });
    expect(ids(again.store)).toEqual([LEGACY_ID, MAIN_ID].sort());

    // The new name added by hand is the hidden account, which is shown again, as one account.
    expect(await app.sync.addByRsn('Iron Renamed')).toMatchObject({ ok: true });
    expect(app.settings.get()).toMatchObject({ hiddenAccountIds: [], hiddenAccountNames: {} });
    await app.sync.refresh();
    expect(app.store.get(IRON_ID)).toMatchObject({ rsn: 'Iron Renamed' });
    expect(app.store.get('rsn:iron renamed')).toBeNull();
  });

  // The plugin writes within seconds of a login, RuneLite saves its config only every few minutes.
  it('remove: the account the exporter made of a renamed hidden account, before the config named it, is hidden with it once they are proved to be one', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.remove(IRON_ID);
    await writeSnapshot('Iron Renamed.json', { ...fixtureJson('exporter-bank-unloaded'), rsn: 'Iron Renamed', timestamp: START + MINUTE });
    app.windows.rsns = ['Test Main', 'Iron Renamed'];
    app.clock.time = START + 70_000;
    // Nothing says yet whose snapshot that is: it is an account of its own, and it is chosen.
    await app.sync.refresh();
    expect(await app.sync.select('rsn:iron renamed')).toMatchObject({ activeId: 'rsn:iron renamed' });

    await writeProfile({ text: fixtureText('rsprofile.properties').replace('displayName=Iron Tester', 'displayName=Iron Renamed'), savedAt: START + 2 * MINUTE });
    app.clock.time = START + 80_000;
    const state = await app.sync.refresh();

    expect(state).toMatchObject({ activeId: MAIN_ID, mode: 'auto', online: [MAIN_ID] });
    expect(app.settings.get()).toMatchObject({ selectedAccountId: null, hiddenAccountIds: [IRON_ID] });
    // Nothing is deleted: what was seen under the new name is kept with the hidden account.
    expect(app.store.get('rsn:iron renamed')).toBeNull();
    expect(app.store.get(IRON_ID).sections.equipment.source).toBe('exporter');

    // Shown again, the hidden account has the new name and that snapshot.
    await app.sync.show(IRON_ID);
    expect(app.store.get(IRON_ID)).toMatchObject({ rsn: 'Iron Renamed' });
    await app.sync.refresh();
    expect(app.store.get(IRON_ID)).toMatchObject({ rsn: 'Iron Renamed', mode: 'ironman' });
    expect(app.store.get(IRON_ID).sections.equipment.source).toBe('exporter');
    expect(app.store.get('rsn:iron renamed')).toBeNull();
  });

  // The hiscores list somebody else under the new name: whoever that is, it is an account of its own.
  it('remove: an account under the new name of a hidden one stays as it is where the two are not proved to be one', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.remove(IRON_ID);
    app.http.getJson.mockImplementation(async (url) => {
      if (isMainTable(url)) return fixtureJson('hiscores-main');
      throw notFound(url);
    });
    expect(await app.sync.addByRsn('Iron Renamed')).toEqual({ ok: true, id: 'rsn:iron renamed' });
    await app.sync.select('rsn:iron renamed');
    const before = app.store.get('rsn:iron renamed');

    await writeProfile({ text: fixtureText('rsprofile.properties').replace('displayName=Iron Tester', 'displayName=Iron Renamed'), savedAt: START + 2 * MINUTE });
    app.clock.time = START + 3 * MINUTE;
    for (const again of [app, await startApp({ time: START + 4 * MINUTE })]) {
      expect(await again.sync.refresh()).toMatchObject({ activeId: 'rsn:iron renamed', mode: 'manual' });
      expect(again.store.get('rsn:iron renamed').sections).toEqual(before.sections);
      expect(again.store.get(IRON_ID)).toBeNull();
      expect(again.settings.get().hiddenAccountIds).toEqual([IRON_ID]);
    }
    expect(await exists(accountFile('rsn_iron_renamed.json'))).toBe(true);
  });

  it('show: an account added by name and removed is listed again at once, under its spelling, and the hiscores fill it', async () => {
    const app = await startApp();
    expect(await app.sync.addByRsn('Solo Name')).toEqual({ ok: true, id: 'rsn:solo name' });
    await app.sync.remove('rsn:solo name');
    expect(ids(app.store)).toEqual([]);

    await app.sync.show('rsn:solo name');

    expect(ids(app.store)).toEqual(['rsn:solo name']);
    expect(app.store.get('rsn:solo name')).toMatchObject({ rsn: 'Solo Name', sections: {} });
    await app.sync.refresh();
    expect(ids(app.store)).toEqual(['rsn:solo name']);
    // Once it is the account shown, its hiscores are asked for.
    await app.sync.select('rsn:solo name');
    await app.sync.refresh();
    expect(app.store.get('rsn:solo name').sections.skills).toMatchObject({ source: 'hiscores' });
  });

  it('show: a removed account whose RuneLite profile and exporter file are gone is listed again under the name kept with it', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.remove(IRON_ID);
    await rm(path.join(runeliteDir(), 'account-data-exporter', 'Iron Tester.json'));
    const withoutIron = fixtureText('rsprofile.properties')
      .split('\n')
      .filter((line) => !line.includes('-yDLXX6-'))
      .join('\n');
    await writeProfile({ text: withoutIron, savedAt: START + MINUTE });
    await app.sync.refresh();

    await app.sync.show(IRON_ID);
    await app.sync.refresh();

    expect(app.store.get(IRON_ID)).toMatchObject({ id: IRON_ID, rsn: 'Iron Tester' });
    expect(ids(app.store)).toEqual([IRON_ID, LEGACY_ID, MAIN_ID].sort());
  });

  it('show: one that is hidden again while another is made anew stays out', async () => {
    await installRunelite();
    const app = await startApp();
    await withAccounts(app);
    await app.sync.addByRsn('Solo Name');
    await app.sync.remove(LEGACY_ID);
    await app.sync.remove('rsn:solo name');
    const { apply } = app.store;
    vi.spyOn(app.store, 'apply').mockImplementationOnce(async (partial) => {
      await app.settings.set({ hiddenAccountIds: ['rsn:solo name'] });
      return apply(partial);
    });

    await app.sync.show([LEGACY_ID, 'rsn:solo name']);

    expect(app.store.get(LEGACY_ID)).toMatchObject({ rsn: 'Legacy One' });
    expect(app.store.get('rsn:solo name')).toBeNull();
  });

  it('show: the account comes back, with what RuneLite and the exporter hold of it', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.remove(IRON_ID);
    await app.sync.remove(LEGACY_ID);
    await app.sync.refresh();
    expect(ids(app.store)).toEqual([MAIN_ID]);

    const state = await app.sync.show([IRON_ID, LEGACY_ID]);

    expect(app.settings.get()).toMatchObject({ hiddenAccountIds: [], hiddenAccountNames: {} });
    expect(app.payloads('sync-status').at(-1)).toEqual(state);
    // Nothing on disk changed since the files were last read, and they are read again all the same.
    await app.sync.refresh();
    // Iron Tester's gear is in its exporter snapshot, Legacy One's kill count in RuneLite's config.
    expect(app.store.get(IRON_ID)).toMatchObject({ rsn: 'Iron Tester', mode: 'ironman' });
    expect(app.store.get(IRON_ID).sections.equipment.source).toBe('exporter');
    expect(app.store.get(LEGACY_ID).sections.rlKillcount).toMatchObject({ source: 'runelite', value: { zulrah: 40 } });
  });

  it('show: brings the account up to date at once while the timer runs', async () => {
    await installRunelite();
    const app = await startApp();
    app.sync.start();
    await app.tick();
    await app.sync.remove(IRON_ID);

    await app.sync.show(IRON_ID);
    await app.tick();

    expect(app.store.get(IRON_ID)).toMatchObject({ rsn: 'Iron Tester' });
    app.sync.stop();
  });

  it('hide and show take one id or a list, and leave out what they cannot act on', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    const hidden = () => app.settings.get().hiddenAccountIds;

    await app.sync.hide([IRON_ID, LEGACY_ID, 'no-such-account']);
    expect(hidden()).toEqual([IRON_ID, LEGACY_ID]);
    expect(app.settings.get().hiddenAccountNames).toEqual({ [IRON_ID]: 'Iron Tester', [LEGACY_ID]: 'Legacy One' });

    for (const nothing of [undefined, null, 42, {}, [], ['no-such-account'], [7]]) {
      expect(await app.sync.hide(nothing)).toEqual(app.sync.state());
      expect(await app.sync.show(nothing)).toEqual(app.sync.state());
      expect(await app.sync.remove(nothing)).toEqual(app.sync.state());
    }
    expect(hidden()).toEqual([IRON_ID, LEGACY_ID]);

    await app.sync.show([LEGACY_ID, MAIN_ID]);
    expect(hidden()).toEqual([IRON_ID]);
    expect(app.settings.get().hiddenAccountNames).toEqual({ [IRON_ID]: 'Iron Tester' });
  });

  it('an account added by name and removed stays out when RuneLite later names it by its hash', async () => {
    const app = await startApp();
    expect(await app.sync.addByRsn('Iron Tester')).toEqual({ ok: true, id: 'rsn:iron tester' });
    await app.sync.remove('rsn:iron tester');

    await installRunelite();
    await app.sync.refresh();

    expect(ids(app.store)).toEqual([LEGACY_ID, MAIN_ID].sort());
  });

  it('adding a hidden account by name shows it again', async () => {
    await installRunelite();
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.remove(IRON_ID);

    // It is that very account, and none by name alone beside it.
    expect(await app.sync.addByRsn('iron_tester')).toEqual({ ok: true, id: IRON_ID });

    expect(app.settings.get()).toMatchObject({ hiddenAccountIds: [], hiddenAccountNames: {} });
    expect(app.store.get('rsn:iron tester')).toBeNull();
    await app.sync.refresh();
    expect(app.store.get('rsn:iron tester')).toBeNull();
    expect(app.store.get(IRON_ID)).toMatchObject({ rsn: 'Iron Tester' });
  });

  it('the five-second check stores no snapshot of a hidden account', async () => {
    await installRunelite();
    const app = await startApp();
    app.sync.start();
    app.windows.rsns = ['Test Main', 'Iron Tester'];
    await app.tick();
    await app.sync.remove(IRON_ID);

    await writeSnapshot('Iron Tester.json', { ...fixtureJson('exporter-bank-unloaded'), timestamp: START + 1000 });
    await app.check();

    expect(app.store.get(IRON_ID)).toBeNull();
    expect(ids(app.store)).toEqual([LEGACY_ID, MAIN_ID].sort());
    app.sync.stop();
  });
});

// Two characters can carry one name: one known by its number, and one known by name alone that is somebody else. A name alone
// reaches the numbered one, so what is fetched for either of them is addressed to it by its id.
describe('two accounts of one name', () => {
  const TWIN_ID = '5550001112223334445';
  const NAMED_ID = 'rsn:solo name';
  const idsOf = (store) => store.list().map((account) => account.id).sort();

  // Neither RuneLite's settings nor the exporter know the name, so only the hiscores speak of the two.
  async function withTwoOfOneName() {
    await installRunelite();
    const app = await startApp();
    await withAccounts(app);
    await app.store.apply({ accountHash: TWIN_ID, rsn: 'Solo Name' });
    await app.store.apply({ accountId: NAMED_ID, rsn: 'Solo Name' });
    app.http.getJson.mockImplementation(async (url) => {
      if (isMainTable(url) || url === hiscoresUrl('Solo Name', 'ironman')) return fixtureJson('hiscores-main');
      throw notFound(url);
    });
    return app;
  }

  it('the hiscores of the account by name alone land on it, and so does a probe of its mode', async () => {
    const app = await withTwoOfOneName();
    const numbered = app.store.get(TWIN_ID);

    await app.sync.select(NAMED_ID);
    await app.sync.refresh();

    expect(app.asked()).toEqual([
      hiscoresUrl('Solo Name'),
      hiscoresUrl('Solo Name', 'ultimate'),
      hiscoresUrl('Solo Name', 'hardcore'),
      hiscoresUrl('Solo Name', 'ironman'),
    ]);
    expect(app.store.get(NAMED_ID)).toMatchObject({ mode: 'ironman', modeSource: 'hiscores', rsn: 'Solo Name' });
    expect(app.store.get(NAMED_ID).sections.skills.source).toBe('hiscores');
    // Not one field of the numbered one changed, and the two are still two.
    expect(app.store.get(TWIN_ID)).toBe(numbered);
    expect(idsOf(app.store)).toContain(NAMED_ID);
  });

  it('the hiscores of the numbered one land on it', async () => {
    const app = await withTwoOfOneName();

    await app.sync.select(TWIN_ID);
    await app.sync.refresh();

    expect(app.store.get(TWIN_ID)).toMatchObject({ mode: 'ironman', modeSource: 'hiscores', rsn: 'Solo Name' });
    expect(app.store.get(TWIN_ID).sections.skills.source).toBe('hiscores');
  });

  it('the numbered one is hidden: what is fetched for the one by name alone is stored', async () => {
    const app = await withTwoOfOneName();
    await app.sync.hide(TWIN_ID);
    const hidden = app.store.get(TWIN_ID);

    await app.sync.select(NAMED_ID);
    await app.sync.refresh();

    expect(app.store.get(NAMED_ID).sections.skills.source).toBe('hiscores');
    expect(app.store.get(NAMED_ID).mode).toBe('ironman');
    expect(app.store.get(TWIN_ID)).toBe(hidden);
    expect(app.settings.get().hiddenAccountIds).toEqual([TWIN_ID]);
  });

  it('the one by name alone is hidden while its hiscores are asked: the answer is not stored', async () => {
    const app = await withTwoOfOneName();
    await app.sync.select(NAMED_ID);
    const before = { numbered: app.store.get(TWIN_ID), named: app.store.get(NAMED_ID) };
    // The first request waits until the test lets it go. Nothing answers after it.
    let letGo;
    const waits = new Promise((resolve) => { letGo = resolve; });
    let sawTheFirst;
    const firstAsked = new Promise((resolve) => { sawTheFirst = resolve; });
    app.http.getJson.mockReset().mockImplementation(async (url) => {
      if (app.http.getJson.mock.calls.length > 1) throw notFound(url);
      sawTheFirst();
      await waits;
      return fixtureJson('hiscores-main');
    });

    const cycle = app.sync.refresh();
    await firstAsked;
    await app.sync.hide(NAMED_ID);
    letGo();
    await cycle;

    expect(app.asked()[0]).toBe(hiscoresUrl('Solo Name'));
    expect(app.store.get(NAMED_ID)).toBe(before.named);
    expect(app.store.get(TWIN_ID)).toBe(before.numbered);
  });

  // Nothing proves that they are one, so the numbered one, which is shown, goes on. It takes in nothing of the hidden one.
  it('the one by name alone is hidden: what is fetched for the numbered one is stored, and the hidden one stays as it is', async () => {
    const app = await withTwoOfOneName();
    await app.sync.hide(NAMED_ID);
    const hidden = app.store.get(NAMED_ID);

    await app.sync.select(TWIN_ID);
    await app.sync.refresh();

    expect(app.store.get(TWIN_ID)).toMatchObject({ rsn: 'Solo Name', sections: { skills: { source: 'hiscores' } } });
    expect(app.store.get(NAMED_ID)).toBe(hidden);
    expect(app.settings.get().hiddenAccountIds).toEqual([NAMED_ID]);
  });
});
