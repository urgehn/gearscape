import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../../src/main/http.js';
import { createSettings } from '../../../src/main/settings.js';
import { createAccountStore } from '../../../src/main/sync/accountStore.js';
import { hiscoresUrl } from '../../../src/main/sync/hiscores.js';
import { createSync } from '../../../src/main/sync/index.js';

// Integration tests: the real settings, account store and providers work on a temp folder that
// is laid out like a home directory with RuneLite in it. Only the edges are faked: the hiscores
// (http), the clock, the window titles, the interval timer and the event sink.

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

// The hiscores as most tests need them: every player is on the main table, nobody on an ironman table.
async function everyoneIsAMain(url) {
  if (isMainTable(url)) return fixtureJson('hiscores-main');
  throw notFound(url);
}

let tmp;

const homeDir = () => path.join(tmp, 'home');
const runeliteDir = () => path.join(homeDir(), '.runelite');
const profileFile = (dir = runeliteDir()) => path.join(dir, 'profiles2', '$rsprofile--1.properties');
const settingsFile = () => path.join(tmp, 'userData', 'settings.json');
const accountsDir = () => path.join(tmp, 'userData', 'accounts');

async function writeProfile({ text = fixtureText('rsprofile.properties'), savedAt = CONFIG_SAVED_AT, dir } = {}) {
  const file = profileFile(dir);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
  // A fixed modification time: it dates everything read from the file.
  await utimes(file, new Date(savedAt), new Date(savedAt));
}

async function writeSnapshot(fileName, json, dir = runeliteDir()) {
  const file = path.join(dir, 'account-data-exporter', fileName);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(json));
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
async function startApp({ time = START } = {}) {
  const clock = { time };
  const now = () => clock.time;
  const settings = createSettings(settingsFile());
  await settings.load();
  const store = createAccountStore(accountsDir(), { now });
  await store.load();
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
    http,
    homedir: homeDir(),
    now,
    detectWindows,
    emit: (event, payload) => events.push({ event, payload }),
    setIntervalImpl,
    clearIntervalImpl,
  });
  return {
    sync,
    settings,
    store,
    http,
    clock,
    windows,
    detectWindows,
    events,
    timers,
    setIntervalImpl,
    clearIntervalImpl,
    // Fires the interval the way the timer would. The callback returns the cycle it started, or
    // the one in flight, which a tick joins: that is also how a test waits for a cycle that
    // start() or select() began without asking for another one.
    tick: () => timers.at(-1).callback(),
    payloads: (name) => events.filter((entry) => entry.event === name).map((entry) => entry.payload),
    asked: () => http.getJson.mock.calls.map(([url]) => url),
  };
}

// Runs a first cycle so the fixture accounts exist, then forgets the hiscores requests it made.
async function withAccounts(app) {
  await app.sync.refresh();
  app.http.getJson.mockClear();
}

beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'gearscape-sync-'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(tmp, { recursive: true, force: true });
});

describe('createSync', () => {
  it('refuses to be built without a home directory, a window detector or an event sink', async () => {
    const { settings, store, http } = await startApp();
    const parts = { settings, store, http, homedir: homeDir(), detectWindows: async () => ({ rsns: [] }), emit: () => {} };
    // The mistake this catches: passing os.homedir instead of os.homedir().
    expect(() => createSync({ ...parts, homedir: () => homeDir() })).toThrow(TypeError);
    expect(() => createSync({ ...parts, homedir: '' })).toThrow(TypeError);
    expect(() => createSync({ ...parts, detectWindows: undefined })).toThrow(TypeError);
    expect(() => createSync({ ...parts, emit: undefined })).toThrow(TypeError);
    expect(() => createSync(parts)).not.toThrow(); // the clock and the interval functions have defaults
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
    const { sync, clock, windows, payloads } = await startApp();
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
    expect(payloads('account-changed')).toEqual([{ activeId: MAIN_ID }, { activeId: IRON_ID }]);
  });

  // The plugin stops writing a file when its account logs out, and the file goes on saying
  // LOGGED_IN. Counted for its two and a half minutes regardless, it would hold the app on the
  // old account.
  it('follows a relog to another account in the same client on the next cycle', async () => {
    await installRunelite();
    const { sync, clock, windows, payloads } = await startApp();
    windows.rsns = ['Test Main'];
    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID, reason: 'exporter', online: [MAIN_ID] });

    // The player logs out and logs in as Iron Tester: one window, now titled for Iron Tester.
    // Test Main's file is left as it was, 50 seconds old by the time of the next cycle.
    clock.time = START + 20_000;
    await play('exporter-bank-unloaded', 'Iron Tester.json', clock.time - 2000);
    windows.rsns = ['Iron Tester'];

    expect(await sync.refresh()).toMatchObject({ activeId: IRON_ID, reason: 'exporter', online: [IRON_ID] });
    expect(payloads('account-changed')).toEqual([{ activeId: MAIN_ID }, { activeId: IRON_ID }]);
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
    expect(store.get(MAIN_ID).sections.skills.source).toBe('exporter'); // no other source has the xp
  });

  // Review Focus 5: no RuneLite directory.
  it('completes a cycle when the RuneLite directory does not exist', async () => {
    const { sync, store, payloads, asked } = await startApp();

    const state = await sync.refresh();

    expect(state).toEqual({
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

    expect(state.providers.exporter).toEqual({ at: null, error: expect.any(String) });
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

  it('applies local data only when a file changed', async () => {
    await installRunelite();
    const { sync, store, clock } = await startApp();
    const apply = vi.spyOn(store, 'apply');
    await sync.refresh();
    // Three accounts from the config, two exporter snapshots, hiscores for the active account.
    expect(apply).toHaveBeenCalledTimes(6);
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
    const { sync, settings, payloads, events } = await startApp();

    await sync.refresh();
    await sync.refresh();
    expect(payloads('account-changed')).toEqual([{ activeId: MAIN_ID }]);
    expect(settings.get().lastActiveAccountId).toBe(MAIN_ID);

    const before = events.length;
    const state = await sync.select(IRON_ID);
    expect(events.slice(before)).toEqual([
      { event: 'account-changed', payload: { activeId: IRON_ID } },
      { event: 'sync-status', payload: state },
    ]);
    await sync.select(IRON_ID);
    await sync.refresh();
    expect(payloads('account-changed')).toEqual([{ activeId: MAIN_ID }, { activeId: IRON_ID }]);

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
      throw new Error('ENOSPC: no space left on device');
    });

    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID });
    expect(await sync.select(IRON_ID)).toMatchObject({ activeId: IRON_ID, mode: 'manual' });
    expect(errors).toHaveBeenCalledWith('Could not save settings:', 'ENOSPC: no space left on device');
  });
});

describe('refresh: hiscores', () => {
  it('asks only for the active account and not again within 15 minutes', async () => {
    await installRunelite();
    const { sync, store, clock, asked } = await startApp();

    await sync.refresh();
    expect(asked()).toEqual([hiscoresUrl('Test Main')]);
    expect(store.get(MAIN_ID).sections.activities.value.Zulrah).toBeGreaterThan(0);
    expect(store.get(IRON_ID).sections.activities).toBeUndefined();
    expect(store.get(LEGACY_ID).sections.activities).toBeUndefined();

    clock.time = START + 15 * MINUTE - 1;
    await sync.refresh();
    expect(asked()).toHaveLength(1);

    clock.time = START + 15 * MINUTE;
    const state = await sync.refresh();
    expect(asked()).toEqual([hiscoresUrl('Test Main'), hiscoresUrl('Test Main')]);
    expect(state.providers.hiscores).toEqual({ at: START + 15 * MINUTE, error: null });
    expect(store.get(MAIN_ID).sections.activities.at).toBe(START + 15 * MINUTE);
  });

  it('fetches for the newly selected account and reports the status of the account shown', async () => {
    await installRunelite();
    const { sync, store, clock, asked } = await startApp();
    await sync.refresh();

    // Switching alone asks nothing: the stored snapshot is shown at once.
    const selected = await sync.select(IRON_ID);
    expect(asked()).toHaveLength(1);
    expect(selected.providers.hiscores).toEqual({ at: null, error: null });

    clock.time = START + MINUTE;
    const state = await sync.refresh();
    expect(asked()).toEqual([hiscoresUrl('Test Main'), hiscoresUrl('Iron Tester')]);
    expect(state.providers.hiscores).toEqual({ at: START + MINUTE, error: null });
    expect(store.get(IRON_ID).sections.activities.at).toBe(START + MINUTE);

    // Back on Test Main the status is that account's again.
    expect((await sync.select(MAIN_ID)).providers.hiscores).toEqual({ at: START, error: null });
  });

  it('shows the age of hiscores data kept from an earlier run', async () => {
    await installRunelite();
    const first = await startApp();
    await first.sync.refresh();

    const second = await startApp({ time: START + 5 * MINUTE });
    const state = await second.sync.refresh();

    expect(second.asked()).toEqual([]);
    expect(state.providers.hiscores).toEqual({ at: START, error: null });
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
    const { sync, store, http, clock, asked, tick } = await startApp();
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

    // The system clock was set back an hour: the stored capture time is now ahead of it.
    const second = await startApp({ time: START - 60 * MINUTE });
    await second.sync.refresh();

    expect(second.asked()).toEqual([hiscoresUrl('Test Main')]);
  });

  it('lets the timer retry a failed lookup after a minute and a "not found" after 15, while refresh() always asks', async () => {
    await installRunelite();
    const { sync, http, clock, asked, tick } = await startApp();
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
      timestamp: IRON_SNAPSHOT_AT,
      rsn: 'Legacy One',
      gameState: 'LOGIN_SCREEN',
      skills: { Attack: { level: 60, boostedLevel: 60, xp: 273742 } },
    });
    const app = await startApp();
    const { sync, store, asked } = app;
    await withAccounts(app);
    await sync.select(LEGACY_ID);

    await sync.refresh();

    expect(asked()).toEqual([hiscoresUrl('Legacy One')]);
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
    const { sync, payloads } = await startApp();
    await sync.addByRsn('test main'); // shown as the default account, nothing selected by hand
    await installRunelite();
    // Both accounts are being played, and Iron Tester's snapshot is the newer one.
    await writeSnapshot('Test Main.json', { ...fixtureJson('exporter-logged-in'), timestamp: START - 8000 });
    await writeSnapshot('Iron Tester.json', { ...fixtureJson('exporter-bank-unloaded'), timestamp: START - 5000 });

    const state = await sync.refresh();

    expect(state).toMatchObject({ activeId: MAIN_ID, mode: 'auto', reason: 'exporter', online: [IRON_ID, MAIN_ID] });
    expect(payloads('account-changed')).toEqual([{ activeId: 'rsn:test main' }, { activeId: MAIN_ID }]);
  });
});

describe('start and stop', () => {
  it('runs one cycle at once, one per 20 second tick, and stops with the timer', async () => {
    await installRunelite();
    const { sync, detectWindows, setIntervalImpl, clearIntervalImpl, timers, tick } = await startApp();

    sync.start();
    expect(setIntervalImpl).toHaveBeenCalledTimes(1);
    expect(timers[0].ms).toBe(20_000);
    await tick(); // joins the cycle that start() began
    expect(detectWindows).toHaveBeenCalledTimes(1);
    expect(sync.state().activeId).toBe(MAIN_ID);

    await tick();
    expect(detectWindows).toHaveBeenCalledTimes(2);

    sync.start(); // already running: no second timer, no extra cycle
    expect(setIntervalImpl).toHaveBeenCalledTimes(1);
    expect(detectWindows).toHaveBeenCalledTimes(2);

    sync.stop();
    expect(clearIntervalImpl).toHaveBeenCalledTimes(1);
    expect(clearIntervalImpl).toHaveBeenCalledWith(timers[0]);
    sync.stop();
    expect(clearIntervalImpl).toHaveBeenCalledTimes(1);

    sync.start(); // can be started again after a stop
    await sync.refresh();
    expect(setIntervalImpl).toHaveBeenCalledTimes(2);
  });

  it('brings a newly selected account up to date at once while the timer runs', async () => {
    await installRunelite();
    const { sync, detectWindows, asked, tick } = await startApp();
    sync.start();
    await tick();
    expect(detectWindows).toHaveBeenCalledTimes(1);

    // select() answers before that cycle is done, so the test waits for its effect to show up.
    const selected = await sync.select(IRON_ID);
    expect(selected.providers.hiscores).toEqual({ at: null, error: null });
    await vi.waitFor(() => expect(asked()).toEqual([hiscoresUrl('Test Main'), hiscoresUrl('Iron Tester')]));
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
      await vi.waitFor(() => expect(release).toBeTypeOf('function'));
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
    const { sync, http, detectWindows, clock, asked, tick } = await startApp();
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
    const { settings, store, http } = await startApp();
    const sync = createSync({
      settings,
      store,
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
    vi.spyOn(store, 'list').mockImplementationOnce(() => {
      throw new Error('unexpected');
    });

    const failed = await sync.refresh();
    expect(failed.activeId).toBeNull();
    expect(failed.runelite.exists).toBe(true);
    expect(errors).toHaveBeenCalledWith('Sync cycle failed:', 'unexpected');

    expect(await sync.refresh()).toMatchObject({ activeId: MAIN_ID });
  });
});
