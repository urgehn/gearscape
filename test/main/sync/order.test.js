// The order in the sync: whose save a file shows and which table of the hiscores is asked are settled before anything enters an
// account. The judge is a stand-in here, so that a test decides what it says and when. What the real one makes of a snapshot is
// in judge.test.js, and the two together are in index.test.js.
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../../src/main/http.js';
import { createMarketStore } from '../../../src/main/market/store.js';
import { createSettings } from '../../../src/main/settings.js';
import { createAccountStore } from '../../../src/main/sync/accountStore.js';
import { hiscoresUrl } from '../../../src/main/sync/hiscores.js';
import { createSync } from '../../../src/main/sync/index.js';
import { normaliseRsn } from '../../../src/shared/account.js';

const T0 = Date.UTC(2026, 11, 10, 12);
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const [MAIN, ALT] = ['111', '222'];
const M = 1_000_000;

const notFound = (url) => new HttpError('secure.runescape.com answered HTTP 404', { url, status: 404, kind: 'status' });
const unreachable = (url) => new HttpError('Could not reach secure.runescape.com', { url, kind: 'network' });

// What the hiscores answer for a player with that much in Attack, and that many Zulrah kills.
const listed = (xp, zulrah = 1) => ({
  skills: [{ id: 0, name: 'Overall', rank: 5, level: 100, xp }, { id: 1, name: 'Attack', rank: 5, level: 99, xp }],
  activities: [{ id: 0, name: 'Zulrah', rank: 5, score: zulrah }],
});

// A snapshot as the plugin writes it, of a player who is logged in on a world.
const shown = (rsn, at, { attack = 10 * M, world = 302, gameState = 'LOGGED_IN' } = {}) => ({
  schemaVersion: '1.3.0', timestamp: at, rsn, world, gameState, accountType: 0, totalXp: attack, skills: { Attack: { level: 99, boostedLevel: 99, xp: attack } },
  inventory: [], equipment: [],
});

// One profile of RuneLite's settings, without a number where there is none.
const profile = (key, rsn, number, more = '') => [
  `rsprofile.rsprofile.${key}.displayName=${rsn}`, `rsprofile.rsprofile.${key}.type=STANDARD`,
  ...(number === null ? [] : [`rsprofile.rsprofile.${key}.accountHash=${number}`]), more,
].join('\n');
const kills = (key, count) => `killcount.rsprofile.${key}.vorkath=${count}`;

let tmp;
let writes;
const homeDir = () => path.join(tmp, 'home');
const runelite = () => path.join(homeDir(), '.runelite');

async function writeProfiles(savedAt, ...profiles) {
  const file = path.join(runelite(), 'profiles2', '$rsprofile--1.properties');
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${profiles.join('\n')}\n`);
  await utimes(file, new Date(savedAt), new Date(savedAt));
}

// Each write gets a time of its own, by which the sync sees that the file is another one.
async function writeSnapshot(json) {
  const file = path.join(runelite(), 'account-data-exporter', `${json.rsn}.json`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(json));
  writes += 1;
  await utimes(file, new Date(T0 + writes * SECOND), new Date(T0 + writes * SECOND));
}

// One that takes every snapshot into the account the settings give the name, and is told otherwise by a test.
function standIn() {
  const ids = new Map();
  const verdicts = new Map(); // name -> what is said of it: a part of a verdict, or a function of the snapshot
  const given = new Map(); // name -> { at, said, verdict }: the same verdict again as long as nothing changed
  const said = { waiting: [], isOther: {}, keptOut: {}, ownSaid: {} };
  const idOf = (rsn) => ids.get(normaliseRsn(rsn)) ?? `rsn:${normaliseRsn(rsn)}`;
  const judge = {
    settings: vi.fn(async ({ accounts }) => {
      for (const { rsn, accountHash } of accounts) if (accountHash !== null) ids.set(normaliseRsn(rsn), accountHash);
      return true;
    }),
    accountOf: vi.fn((rsn) => ({ id: idOf(rsn), rsn, isSure: true })),
    take: vi.fn(async (snapshot) => {
      const name = normaliseRsn(snapshot.rsn);
      const wanted = verdicts.get(name) ?? {};
      const last = given.get(name);
      if (last?.at === snapshot.timestamp && last.said === wanted) return last.verdict;
      const id = idOf(snapshot.rsn);
      const address = { accountId: id, ...(id.startsWith('rsn:') ? {} : { accountHash: id }) };
      const verdict = {
        use: 'take', why: null, accountId: id, own: true, period: null, strangeAt: 0, leftOut: [], ...wanted,
        partial: (wanted.use ?? 'take') === 'take' ? { ...snapshot.partial, ...address } : null,
      };
      given.set(name, { at: snapshot.timestamp, said: wanted, verdict });
      return verdict;
    }),
    heard: vi.fn(async (_account, partial) => {
      said.waiting = [];
      return { partial, hiscores: null };
    }),
    mayJoin: vi.fn(() => true),
    areApart: vi.fn(() => false),
    waiting: () => said.waiting,
    isOther: (id) => said.isOther[id] ?? false,
    keptOut: (id) => said.keptOut[id] ?? [],
    ownSaid: (id) => said.ownSaid[id] ?? null,
    claim: vi.fn(async () => false),
    unclaim: vi.fn(async () => false),
  };
  return { judge, ids, verdicts, said };
}

async function startApp({ time = T0, table = () => 'main', more = {} } = {}) {
  const clock = { time };
  const now = () => clock.time;
  const settings = createSettings(path.join(tmp, 'data', 'settings.json'));
  await settings.load();
  const store = createAccountStore(path.join(tmp, 'data', 'accounts'), { now });
  await store.load();
  const markets = createMarketStore({ dir: path.join(tmp, 'data'), mayJoin: () => true, now });
  await markets.load(store.list());
  const hand = standIn();
  const http = { getJson: vi.fn(async (url) => { throw notFound(url); }) };
  const windows = { rsns: [] };
  const events = [];
  const timers = [];
  const onSnapshot = vi.fn();
  const sync = createSync({
    settings, store, markets, judge: hand.judge, tableOf: (id) => table(id), http, homedir: homeDir(), now, onSnapshot,
    detectWindows: async () => ({ running: windows.rsns.length > 0, rsns: [...windows.rsns] }),
    emit: (event, payload) => events.push({ event, payload }),
    setIntervalImpl: (callback, ms) => timers.push({ callback, ms }), clearIntervalImpl: () => {}, ...more,
  });
  return {
    ...hand, sync, settings, store, markets, http, windows, clock, events, onSnapshot,
    asked: () => http.getJson.mock.calls.map(([url]) => url),
    told: () => onSnapshot.mock.calls.map(([account, snapshot, verdict]) => [account.id, snapshot.timestamp, verdict.use]),
    changes: () => events.filter(({ event }) => event === 'account-changed').length,
    // Joins the cycle that start() began.
    tick: () => timers.findLast(({ ms }) => ms === 20_000).callback(),
  };
}

const attackOf = (app, id) => app.store.get(id)?.sections.skills?.value.attack?.xp;
const killsOf = (app, id) => app.store.get(id)?.sections.activities?.value.Zulrah;

// A promise that a test lets go.
function gateOf() {
  let open;
  const held = new Promise((resolve) => { open = resolve; });
  return { held, open };
}
const settled = () => new Promise((resolve) => { setTimeout(resolve, 20); });

beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'gearscape-order-'));
  writes = 0;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(tmp, { recursive: true, force: true });
});

describe('createSync', () => {
  it('refuses to be built without the market files, the judge and the table of an account', async () => {
    const { settings, store, markets, judge, http } = await startApp();
    const parts = { settings, store, markets, judge, tableOf: () => 'main', http, homedir: homeDir(), detectWindows: async () => ({ rsns: [] }), emit: () => {} };
    expect(() => createSync(parts)).not.toThrow();
    for (const name of ['markets', 'judge', 'tableOf']) expect(() => createSync({ ...parts, [name]: undefined }), name).toThrow(TypeError);
    for (const name of ['settings', 'accountOf', 'take', 'heard', 'mayJoin', 'areApart', 'waiting', 'isOther', 'keptOut', 'ownSaid', 'claim', 'unclaim']) {
      expect(() => createSync({ ...parts, judge: { ...judge, [name]: undefined } }), name).toThrow(TypeError);
    }
    expect(() => createSync({ ...parts, wantsListed: null })).toThrow(TypeError);
  });
});

describe('what the settings of RuneLite say', () => {
  it('goes to the judge before anything of these accounts is stored', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN, kills('a', 7)));
    const app = await startApp();
    const { held, open } = gateOf();
    app.judge.settings.mockImplementation(() => held);
    const apply = vi.spyOn(app.store, 'apply');

    const cycle = app.sync.refresh();
    await vi.waitFor(() => expect(app.judge.settings).toHaveBeenCalledTimes(1));
    await settled();
    expect(apply).not.toHaveBeenCalled();

    open(true);
    await cycle;
    expect(app.judge.settings.mock.calls[0][0]).toMatchObject({ savedAt: T0 - HOUR, accounts: [{ accountHash: MAIN, rsn: 'Test Main' }] });
    expect(app.store.get(MAIN).sections.rlKillcount.value).toEqual({ vorkath: 7 });
  });

  it('is asked about again with every cycle, also where the file is the same', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.refresh();
    const [[first], [second]] = app.judge.settings.mock.calls;
    expect(second).toEqual(first);
  });

  it('counts as looked for where there is no file, and says nothing where it cannot be read', async () => {
    const app = await startApp();
    await app.sync.refresh();
    expect(app.judge.settings.mock.calls).toEqual([[{ savedAt: null, accounts: [] }]]);

    // A broken escape: the file is there and cannot be understood.
    await writeProfiles(T0 - HOUR, 'rsprofile.rsprofile.a.displayName=Test \\u12G4');
    await app.sync.refresh();
    expect(app.sync.state().providers.runelite.error).not.toBeNull();
    expect(app.judge.settings).toHaveBeenCalledTimes(1);
  });

  it('of a profile without a number goes into the account its name means, and nowhere where that cannot be told', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', null, kills('a', 7)), profile('b', 'Old Name', null, kills('b', 9)));
    const app = await startApp();
    await app.store.apply({ accountHash: MAIN, rsn: 'Test Main' });
    app.judge.accountOf.mockImplementation((rsn) => (rsn === 'Old Name' ? null : { id: MAIN, rsn, isSure: false }));

    await app.sync.refresh();

    expect(app.store.list().map(({ id }) => id)).toEqual([MAIN]);
    expect(app.store.get(MAIN).sections.rlKillcount.value).toEqual({ vorkath: 7 });
  });
});

describe('a snapshot', () => {
  it('changes nothing and is told to nobody before the judge has answered', async () => {
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    const { held, open } = gateOf();
    const { take } = app.judge;
    app.judge.take = vi.fn(async (snapshot) => { await held; return take(snapshot); });
    const apply = vi.spyOn(app.store, 'apply');
    const { sync } = app;

    // The judge is asked by its name each time, so the one put in its place above is the one that waits.
    const cycle = sync.refresh();
    await vi.waitFor(() => expect(app.judge.take).toHaveBeenCalledTimes(1));
    await settled();
    expect(apply).not.toHaveBeenCalled();
    expect(app.onSnapshot).not.toHaveBeenCalled();

    open();
    await cycle;
    expect(attackOf(app, 'rsn:test main')).toBe(10 * M);
    expect(app.told()).toEqual([['rsn:test main', T0 - 5 * SECOND, 'take']]);
  });

  it('is stored in the same cycle, with the account on screen, while the hiscores have not answered', async () => {
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    const { held, open } = gateOf();
    app.http.getJson.mockImplementation(async () => { await held; return listed(10 * M); });

    const cycle = app.sync.refresh();
    await vi.waitFor(() => expect(app.asked()).toHaveLength(1));
    expect(attackOf(app, 'rsn:test main')).toBe(10 * M);
    expect(app.sync.state().activeId).toBe('rsn:test main');
    open();
    await cycle;
  });

  it('that is refused changes nothing of the account, which stays the active one and online', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    await writeSnapshot(shown('Test Main', T0 - 60 * SECOND));
    const app = await startApp();
    await app.sync.refresh();
    const before = app.store.get(MAIN);
    const [changes, statuses] = [app.changes(), app.events.length];

    app.verdicts.set('test main', { use: 'refuse', why: 'other-mode', own: false, strangeAt: T0 });
    await writeSnapshot(shown('Test Main', T0 - SECOND, { attack: 5, world: 345 }));
    app.clock.time = T0 + 2 * MINUTE;
    const state = await app.sync.refresh();

    expect(app.store.get(MAIN)).toBe(before);
    expect(state).toMatchObject({ activeId: MAIN, online: [MAIN], reason: 'exporter' });
    expect(app.told()).toEqual([[MAIN, T0 - 60 * SECOND, 'take'], [MAIN, T0 - SECOND, 'refuse']]);
    expect(app.changes()).toBe(changes);
    expect(app.events.length).toBeGreaterThan(statuses);
  });

  it('that is not taken is offered again and told once, until the judge says something else of it', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    app.verdicts.set('test main', { use: 'hold', why: 'experience', own: false });
    for (let cycle = 0; cycle < 3; cycle += 1) await app.sync.refresh();
    expect(app.judge.take).toHaveBeenCalledTimes(3);
    expect(app.told()).toEqual([[MAIN, T0 - 5 * SECOND, 'hold']]);
    expect(attackOf(app, MAIN)).toBeUndefined();

    app.verdicts.delete('test main');
    await app.sync.refresh();
    expect(app.told().at(-1)).toEqual([MAIN, T0 - 5 * SECOND, 'take']);
    expect(attackOf(app, MAIN)).toBe(10 * M);

    // Once it was taken it is no news any more.
    await app.sync.refresh();
    expect(app.judge.take).toHaveBeenCalledTimes(4);
    expect(app.onSnapshot).toHaveBeenCalledTimes(2);
  });

  it('that the store could not save is told of once it could', async () => {
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    const apply = vi.spyOn(app.store, 'apply').mockRejectedValueOnce(new Error('disk full'));
    expect((await app.sync.refresh()).providers.exporter.error).toBe('disk full');
    expect(app.onSnapshot).not.toHaveBeenCalled();
    apply.mockRestore();
    await app.sync.refresh();
    expect(app.told()).toEqual([['rsn:test main', T0 - 5 * SECOND, 'take']]);
  });

  it('of nobody who is logged in is judged, and told to nobody', async () => {
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND, { gameState: 'LOGIN_SCREEN' }));
    const app = await startApp();
    await app.sync.refresh();
    expect(app.judge.take).toHaveBeenCalledTimes(1);
    expect(app.onSnapshot).not.toHaveBeenCalled();
    expect(attackOf(app, 'rsn:test main')).toBe(10 * M);
  });

  it('of a hidden account is not judged', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    await app.settings.set({ hiddenAccountIds: [MAIN], hiddenAccountNames: { [MAIN]: 'Test Main' } });
    await app.sync.refresh();
    expect(app.judge.take).not.toHaveBeenCalled();
    expect(app.store.list()).toEqual([]);

    await app.sync.show(MAIN);
    await app.sync.refresh();
    expect(app.told()).toEqual([[MAIN, T0 - 5 * SECOND, 'take']]);
  });

  it('that is held is told of again once its account was removed and is shown again', async () => {
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    app.verdicts.set('test main', { use: 'hold', why: 'first-sight', own: false });
    await app.sync.refresh();
    await app.sync.remove('rsn:test main');
    await app.sync.show('rsn:test main');
    await app.sync.refresh();
    expect(app.told()).toEqual([['rsn:test main', T0 - 5 * SECOND, 'hold'], ['rsn:test main', T0 - 5 * SECOND, 'hold']]);
  });
});

describe('the word of the player for whose save it is', () => {
  it.each(['claim', 'unclaim'])('has the files gone through at once, where the judge takes it: %s', async (word) => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    app.verdicts.set('test main', { use: 'hold', why: 'experience' });
    await app.sync.refresh();
    const looks = () => app.judge.take.mock.calls.length;
    const before = looks();

    expect(await app.sync[word](MAIN)).toBe(false);
    expect(looks()).toBe(before);

    app.judge[word].mockImplementation(async () => {
      app.verdicts.delete('test main');
      return true;
    });
    expect(await app.sync[word](MAIN)).toBe(true);
    expect(app.judge[word].mock.calls).toEqual([[MAIN], [MAIN]]);
    expect(attackOf(app, MAIN)).toBe(10 * M);
  });
});

describe('an account that is not there yet', () => {
  it.each(['first-sight', 'in-doubt', 'not-asked', 'no-experience'])('is there to be asked about, with nothing in it, while its first snapshot is held (%s)', async (why) => {
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    app.verdicts.set('test main', { use: 'hold', why, own: false });
    const state = await app.sync.refresh();
    expect(app.store.get('rsn:test main')).toMatchObject({ rsn: 'Test Main', sections: {} });
    expect(state.activeId).toBe('rsn:test main');
    expect(app.told()).toEqual([['rsn:test main', T0 - 5 * SECOND, 'hold']]);
  });

  it.each(['two-names', 'old-name', 'other-mode'])('is not made for a snapshot that is of nobody known (%s)', async (why) => {
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    app.verdicts.set('test main', { use: why === 'two-names' ? 'hold' : 'refuse', why, own: false, ...(why === 'old-name' ? { accountId: null } : {}) });
    const state = await app.sync.refresh();
    expect(app.store.list()).toEqual([]);
    expect(state).toMatchObject({ activeId: null, online: [] });
    expect(app.onSnapshot).not.toHaveBeenCalled();
  });

  it('has its market file read before anything is stored, and that of its name with it', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    const app = await startApp();
    const order = [];
    const { know } = app.markets;
    vi.spyOn(app.markets, 'know').mockImplementation(async (account) => { const isKnown = await know(account); order.push(['know', account]); return isKnown; });
    const { apply } = app.store;
    vi.spyOn(app.store, 'apply').mockImplementation((partial) => { order.push(['apply', partial.accountHash]); return apply(partial); });
    await app.sync.refresh();
    expect(order).toEqual([['know', { id: MAIN, rsn: 'Test Main' }], ['apply', MAIN]]);
    expect([MAIN, 'rsn:test main'].map(app.markets.isLoaded)).toEqual([true, true]);
    // What is stored was read then, or at the start. A snapshot comes every few seconds, and is no reason to look again.
    order.length = 0;
    await writeSnapshot(shown('Test Main', T0));
    await app.sync.refresh();
    expect(order).toEqual([['apply', MAIN]]);
  });
});

describe('a name of which it is not certain whose it is', () => {
  it('makes no account active, neither by its file nor by the title of the window', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN), profile('b', 'Test Alt', ALT));
    const app = await startApp();
    await app.sync.refresh();
    await app.sync.select(ALT);
    await app.sync.select(null);

    app.verdicts.set('test main', { use: 'hold', why: 'two-names', own: false });
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    app.windows.rsns = ['Test Main'];
    expect(await app.sync.refresh()).toMatchObject({ activeId: ALT, online: [] });

    // Two numbers with one name are of nobody certain either.
    app.verdicts.set('test main', { use: 'hold', why: 'two-names', own: false, accountId: null });
    app.judge.accountOf.mockReturnValue(null);
    expect(await app.sync.refresh()).toMatchObject({ activeId: ALT, online: [] });

    app.verdicts.delete('test main');
    app.judge.accountOf.mockImplementation((rsn) => ({ id: MAIN, rsn, isSure: true }));
    expect(await app.sync.refresh()).toMatchObject({ activeId: MAIN, online: [MAIN] });
  });

  it('in the title of a window means the account the judge says, and not any that is called so', async () => {
    const app = await startApp();
    await app.store.apply({ accountHash: ALT, rsn: 'Test Main' });
    await app.store.apply({ accountHash: MAIN, rsn: 'Other' });
    app.judge.accountOf.mockImplementation((rsn) => ({ id: MAIN, rsn, isSure: false }));
    app.windows.rsns = ['Test Main'];
    expect(await app.sync.refresh()).toMatchObject({ activeId: MAIN, reason: 'window', online: [MAIN] });
    app.judge.accountOf.mockImplementation((rsn) => ({ id: 'rsn:test main', rsn, isSure: false }));
    expect((await app.sync.refresh()).online).toEqual([]); // of one the app does not have
  });
});

describe('what the pages hear of the save RuneLite shows', () => {
  const OTHER = { why: 'other-mode', canClaim: false, isKnown: true, name: 'Test Main' };

  it('is in the state for the active account, and is announced where it changed', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    expect(await app.sync.refresh()).toMatchObject({ otherSave: false, leftOut: [], ownSaid: null });
    const before = app.changes();
    await app.sync.refresh();
    expect(app.changes()).toBe(before);

    app.said.isOther[MAIN] = OTHER;
    expect((await app.sync.refresh()).otherSave).toEqual(OTHER);
    expect(app.changes()).toBe(before + 1);
    app.said.keptOut[MAIN] = ['bank'];
    expect((await app.sync.refresh()).leftOut).toEqual(['bank']);
    expect(app.changes()).toBe(before + 2);
    app.said.ownSaid[MAIN] = 'Test Main';
    expect((await app.sync.refresh()).ownSaid).toBe('Test Main');
    expect(app.changes()).toBe(before + 3);
    app.said.isOther[MAIN] = false;
    await app.sync.refresh();
    await app.sync.refresh();
    expect(app.changes()).toBe(before + 4);
    expect(app.events.filter(({ event }) => event === 'account-changed').every(({ payload }) => payload.activeId === MAIN)).toBe(true);

    // Nothing new lies in the files, and the page hears of it with the next look at them all the same.
    app.said.isOther[MAIN] = OTHER;
    app.events.length = 0;
    await app.sync.look();
    expect(app.events.map(({ event }) => event)).toEqual(['account-changed', 'sync-status']);
    await app.sync.look();
    expect(app.events).toHaveLength(2);
  });

  it('is of nobody while no account is shown', async () => {
    const app = await startApp();
    app.judge.isOther = vi.fn(() => false);
    expect(await app.sync.refresh()).toMatchObject({ activeId: null, otherSave: false, leftOut: [], ownSaid: null });
    expect(app.judge.isOther).not.toHaveBeenCalled();
  });
});

describe('an answer of the hiscores', () => {
  it('goes through the judge before anything of it is stored, and only what it lets through is', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    app.http.getJson.mockImplementation(async () => listed(90 * M, 50));
    const { held, open } = gateOf();
    app.judge.heard.mockImplementation(async (_account, partial) => { await held; return { partial, hiscores: null }; });
    const cycle = app.sync.refresh();
    await vi.waitFor(() => expect(app.judge.heard).toHaveBeenCalledTimes(1));
    await settled();
    expect(killsOf(app, MAIN)).toBeUndefined();
    open();
    await cycle;
    expect(killsOf(app, MAIN)).toBe(50);
    const [account, partial, table] = app.judge.heard.mock.calls[0];
    expect([account.id, partial.sections.activities.value, table]).toEqual([MAIN, { Zulrah: 50 }, 'main']);

    // That of somebody else is not stored. It counts as asked, and the page says that this character is not found there.
    app.clock.time = T0 + 16 * MINUTE;
    app.http.getJson.mockImplementation(async () => listed(500 * M, 999));
    app.judge.heard.mockImplementation(async () => ({ partial: null, hiscores: null }));
    const state = await app.sync.refresh();
    expect(killsOf(app, MAIN)).toBe(50);
    expect(state.providers.hiscores.error).toBe('not found on hiscores');
    app.sync.start(); // asks at once, as whoever wants it now does
    await app.tick();
    app.http.getJson.mockClear();
    app.clock.time += 14 * MINUTE;
    await app.tick();
    expect(app.asked()).toEqual([]);
    app.clock.time += MINUTE;
    await app.tick();
    expect(app.asked()).toEqual([hiscoresUrl('Test Main')]);
    app.sync.stop();
  });

  it.each([
    ['nobody there', notFound],
    ['no answer', unreachable],
  ])('is told to the judge also where there is none: %s', async (_name, fails) => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    app.http.getJson.mockImplementation(async (url) => { throw fails(url); });
    await app.sync.refresh();
    expect(app.judge.heard.mock.calls.map(([{ id }, partial, table]) => [id, partial, table])).toEqual([[MAIN, null, 'main']]);
  });

  it('that is not to be asked for now ends the waiting as well', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN), profile('b', 'Test Alt', ALT));
    const app = await startApp();
    app.http.getJson.mockImplementation(async (url) => { throw new HttpError('secure.runescape.com answered HTTP 429', { url, status: 429, kind: 'status' }); });
    app.said.waiting = [MAIN, ALT];
    app.judge.heard.mockImplementation(async ({ id }) => {
      app.said.waiting = app.said.waiting.filter((one) => one !== id);
      return { partial: null, hiscores: null };
    });
    await app.sync.refresh();
    expect(app.asked()).toHaveLength(1);
    expect(app.said.waiting).toEqual([]);
  });

  it('is asked for whoever waits for it, once each and none that is hidden, and what waited is judged in the same cycle', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN), profile('b', 'Test Alt', ALT), profile('c', 'Hidden', '333'));
    // An hour old, so that it counts for nobody who plays.
    await writeSnapshot(shown('Test Alt', T0 - HOUR));
    const app = await startApp();
    await app.settings.set({ hiddenAccountIds: ['333'], hiddenAccountNames: { 333: 'Hidden' }, defaultAccountId: MAIN });
    app.said.waiting = [ALT, MAIN, '333'];
    app.verdicts.set('test alt', { use: 'hold', why: 'not-asked', own: false });
    app.http.getJson.mockImplementation(async (url) => { if (url.includes('hiscore_oldschool/')) return listed(10 * M); throw notFound(url); });
    app.judge.heard.mockImplementation(async ({ id }, partial) => {
      app.said.waiting = app.said.waiting.filter((one) => one !== id);
      if (id === ALT) app.verdicts.delete('test alt');
      return { partial, hiscores: null };
    });

    const state = await app.sync.refresh();

    expect(app.asked().filter((url) => url.includes('hiscore_oldschool/'))).toEqual([hiscoresUrl('Test Main'), hiscoresUrl('Test Alt')]);
    expect(state.activeId).toBe(MAIN);
    expect(attackOf(app, ALT)).toBe(10 * M);
    expect(app.told()).toEqual([[ALT, T0 - HOUR, 'hold'], [ALT, T0 - HOUR, 'take']]);
  });

  it('is asked for once more than 15 minutes would let it, where a snapshot waits', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    const app = await startApp();
    await app.store.apply({ accountHash: MAIN, rsn: 'Test Main', sections: { activities: { value: { Zulrah: 1 }, at: T0 - MINUTE, source: 'hiscores' } } });
    await app.settings.set({ defaultAccountId: MAIN });
    await app.sync.refresh();
    expect(app.asked().filter((url) => url === hiscoresUrl('Test Main'))).toEqual([]);
    app.said.waiting = [MAIN];
    await app.sync.refresh();
    expect(app.asked().filter((url) => url === hiscoresUrl('Test Main'))).toHaveLength(1);
  });

  it('is not asked for an account whose name is not known', async () => {
    const app = await startApp();
    await app.store.apply({ accountHash: MAIN, rsn: 'Test Main' });
    await app.store.apply({ accountHash: ALT });
    await app.settings.set({ defaultAccountId: MAIN });
    app.said.waiting = [ALT];
    app.judge.heard.mockImplementation(async (_account, partial) => ({ partial, hiscores: null }));
    await app.sync.refresh();
    expect(app.asked().filter((url) => url.includes('hiscore_oldschool/'))).toEqual([hiscoresUrl('Test Main')]);
  });
});

describe('the table of the hiscores', () => {
  // A character of Hardcore Worlds with 40 kills, whose name somebody in the main game has as well, with 900.
  const twoTables = async (url) => {
    if (url === hiscoresUrl('Test Main', 'hardcoreWorlds')) return listed(10 * M, 40);
    if (url === hiscoresUrl('Test Main')) return listed(200 * M, 900);
    throw notFound(url);
  };
  const isHeard = (app, table, at) => app.markets.change({ id: MAIN, rsn: 'Test Main' }, (file) => ({ ...file, heard: { table, at } }));

  async function played(table) {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp({ table: () => table.now });
    app.http.getJson.mockImplementation(twoTables);
    app.judge.heard.mockImplementation(async (_account, partial, from) => {
      if (partial !== null) await isHeard(app, from, app.clock.time);
      return { partial, hiscores: null };
    });
    return app;
  }

  it('is that of the market the account plays in', async () => {
    for (const [now, count] of [['main', 900], ['hardcoreWorlds', 40]]) {
      const app = await played({ now });
      await app.sync.refresh();
      expect(app.asked()).toEqual([hiscoresUrl('Test Main', now)]);
      expect(app.judge.heard.mock.calls[0][2]).toBe(now);
      expect(killsOf(app, MAIN)).toBe(count);
      await rm(path.join(tmp, 'data'), { recursive: true, force: true });
    }
  });

  it('changes with the market: nothing of the old one stays, and the new one is asked at once', async () => {
    const table = { now: 'main' };
    const app = await played(table);
    app.sync.start();
    await app.tick();
    expect(killsOf(app, MAIN)).toBe(900);

    // The timer would not ask that table again for a quarter of an hour. This is another one.
    table.now = 'hardcoreWorlds';
    app.clock.time = T0 + SECOND;
    await app.tick();
    expect(app.asked().at(-1)).toBe(hiscoresUrl('Test Main', 'hardcoreWorlds'));
    expect(killsOf(app, MAIN)).toBe(40);

    // And back, once the player has corrected it. Whoever changed that has the sync look at once, and waits for no tick.
    table.now = 'main';
    app.clock.time = T0 + 2 * SECOND;
    await app.sync.look();
    await vi.waitFor(() => expect(killsOf(app, MAIN)).toBe(900));
    expect(app.asked()).toEqual([hiscoresUrl('Test Main'), hiscoresUrl('Test Main', 'hardcoreWorlds'), hiscoresUrl('Test Main')]);
    app.sync.stop();
  });

  it('that answers after the market changed is that of somebody else by then', async () => {
    const table = { now: 'main' };
    const app = await played(table);
    app.http.getJson.mockImplementation(async (url) => { table.now = 'hardcoreWorlds'; return twoTables(url); });
    await app.sync.refresh();
    expect(app.asked()).toEqual([hiscoresUrl('Test Main')]);
    expect(killsOf(app, MAIN)).toBeUndefined();
    await app.sync.refresh();
    expect(killsOf(app, MAIN)).toBe(40);
  });

  it('leaves no kills of the main game with a character the other one does not list, nor while that cannot be asked', async () => {
    for (const fails of [notFound, unreachable]) {
      const table = { now: 'main' };
      const app = await played(table);
      await app.sync.refresh();
      table.now = 'hardcoreWorlds';
      app.http.getJson.mockImplementation(async (url) => { throw fails(url); });
      app.clock.time = T0 + MINUTE;
      await app.sync.refresh();
      expect(killsOf(app, MAIN)).toBeUndefined();
      expect(attackOf(app, MAIN)).toBe(10 * M);
      await rm(path.join(tmp, 'data'), { recursive: true, force: true });
    }
  });

  it('takes what an older version stored for that of the main game', async () => {
    for (const [now, heardAt, count] of [['hardcoreWorlds', T0 - 2 * HOUR, undefined], ['hardcoreWorlds', T0 - MINUTE, 7], ['main', null, 7]]) {
      const app = await played({ now });
      app.http.getJson.mockImplementation(async (url) => { throw unreachable(url); });
      await app.store.apply({ accountHash: MAIN, rsn: 'Test Main', sections: { activities: { value: { Zulrah: 7 }, at: T0 - MINUTE, source: 'hiscores' } } });
      if (heardAt !== null) await isHeard(app, now, heardAt);
      await app.sync.refresh();
      expect(killsOf(app, MAIN), `${now} ${heardAt}`).toBe(count);
      await rm(path.join(tmp, 'data'), { recursive: true, force: true });
    }
  });

  it('is put right for an account that is not on screen too, before the player opens it', async () => {
    const table = { now: 'main' };
    const app = await played(table);
    await app.sync.refresh();
    await app.store.apply({ accountHash: ALT, rsn: 'Test Alt' });
    await app.sync.select(ALT);
    table.now = 'hardcoreWorlds';
    await app.sync.look();
    expect(killsOf(app, MAIN)).toBeUndefined();
  });

  describe('of Hardcore Worlds, for a question to the player', () => {
    const wanting = async (table, more = {}) => {
      const wanted = new Set([MAIN]);
      await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
      await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
      const app = await startApp({ table: () => table, more: { wantsListed: (id) => wanted.has(id), ...more } });
      return { app, wanted };
    };

    it('is asked for once, stored nowhere, and says whether the character that is played is listed there', async () => {
      const { app } = await wanting('main');
      app.http.getJson.mockImplementation(async (url) => {
        if (url === hiscoresUrl('Test Main', 'hardcoreWorlds')) return listed(10 * M + 99_999, 40);
        throw notFound(url);
      });
      expect(app.sync.listedOf(MAIN)).toBeNull();
      await app.sync.refresh();
      expect(app.sync.listedOf(MAIN)).toBe(true);
      await app.sync.refresh();
      expect(app.asked().filter((url) => url === hiscoresUrl('Test Main', 'hardcoreWorlds'))).toHaveLength(1);
      expect(killsOf(app, MAIN)).toBeUndefined();
      expect(app.judge.heard.mock.calls.every(([, , table]) => table === 'main')).toBe(true);
    });

    it('says no where the main game lists somebody who has played, or where it lists nobody at all', async () => {
      const { app } = await wanting('main');
      app.http.getJson.mockImplementation(async () => listed(10 * M));
      await app.sync.refresh();
      expect(app.sync.listedOf(MAIN)).toBe(false);
      await rm(path.join(tmp, 'data'), { recursive: true, force: true });

      const { app: other } = await wanting('main');
      await other.sync.refresh();
      expect(other.sync.listedOf(MAIN)).toBe(false);
    });

    it('is not asked for an account nobody is about to ask, and says nothing where there was no answer', async () => {
      const { app, wanted } = await wanting('main');
      wanted.clear();
      await app.sync.refresh();
      expect(app.asked().some((url) => url === hiscoresUrl('Test Main', 'hardcoreWorlds'))).toBe(false);
      expect(app.sync.listedOf(MAIN)).toBeNull();

      // Where the main table did not answer, there is nothing to hold the other one against. Where that one did not, it is not
      // asked again before the next start.
      const isAskedThere = () => app.asked().filter((url) => url === there).length;
      wanted.add(MAIN);
      app.http.getJson.mockImplementation(async (url) => { throw unreachable(url); });
      await app.sync.refresh();
      expect(isAskedThere()).toBe(0);
      app.http.getJson.mockImplementation(async (url) => { throw url === there ? unreachable(url) : notFound(url); });
      await app.sync.refresh();
      await app.sync.refresh();
      expect(isAskedThere()).toBe(1);
      expect(app.sync.listedOf(MAIN)).toBeNull();
    });

    it('is asked for where the data of the main table is still fresh from an earlier run', async () => {
      const { app } = await wanting('main');
      await app.store.apply({ accountHash: MAIN, rsn: 'Test Main', sections: { activities: { value: { Zulrah: 1 }, at: T0 - MINUTE, source: 'hiscores' } } });
      app.http.getJson.mockImplementation(async (url) => { if (url === hiscoresUrl('Test Main', 'hardcoreWorlds')) return listed(10 * M); throw notFound(url); });
      await app.sync.refresh();
      expect(app.sync.listedOf(MAIN)).toBe(true);
    });

    const there = hiscoresUrl('Test Main', 'hardcoreWorlds');

    it('waits for the first snapshot', async () => {
      const { app } = await wanting('main');
      await rm(path.join(runelite(), 'account-data-exporter', 'Test Main.json'));
      await app.settings.set({ defaultAccountId: MAIN });
      app.http.getJson.mockImplementation(async (url) => { if (url === there) return listed(10 * M); throw notFound(url); });
      await app.sync.refresh();
      expect(app.asked()).not.toContain(there);
      await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
      await app.sync.refresh();
      expect(app.sync.listedOf(MAIN)).toBe(true);
    });

    it('waits while the hiscores are not to be asked', async () => {
      const { app, wanted } = await wanting('main');
      wanted.clear();
      await app.store.apply({ accountHash: ALT, rsn: 'Test Alt' });
      app.said.waiting = [ALT];
      app.http.getJson.mockImplementation(async (url) => {
        if (url === there) return listed(10 * M);
        throw url === hiscoresUrl('Test Alt') ? new HttpError('answered HTTP 429', { url, status: 429, kind: 'status' }) : notFound(url);
      });
      app.sync.start();
      await app.tick();
      wanted.add(MAIN);
      await app.tick();
      expect(app.asked()).toEqual([hiscoresUrl('Test Main'), hiscoresUrl('Test Alt')]);
      app.clock.time = T0 + 2 * HOUR;
      await app.tick();
      expect(app.sync.listedOf(MAIN)).toBe(true);
      app.sync.stop();
    });

    it('goes along with an account that gets its number, and is forgotten with one that is removed', async () => {
      await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
      const app = await startApp({ more: { wantsListed: () => true } });
      app.http.getJson.mockImplementation(async (url) => { if (url === hiscoresUrl('Test Main', 'hardcoreWorlds')) return listed(10 * M); throw notFound(url); });
      await app.sync.refresh();
      expect(app.sync.listedOf('rsn:test main')).toBe(true);
      await writeProfiles(T0 - SECOND, profile('a', 'Test Main', MAIN));
      await app.sync.refresh();
      expect([MAIN, 'rsn:test main'].map(app.sync.listedOf)).toEqual([true, null]);
      // It is the answer from before, and not one that was asked for anew.
      expect(app.asked().filter((url) => url === there)).toHaveLength(1);

      // Shown again, with the file of the plugin gone: nobody is played, so there is nobody to ask about.
      await app.sync.remove(MAIN);
      expect(app.sync.listedOf(MAIN)).toBeNull();
      await rm(path.join(runelite(), 'account-data-exporter', 'Test Main.json'));
      app.http.getJson.mockClear();
      await app.sync.show(MAIN);
      await app.sync.select(MAIN);
      await app.sync.refresh();
      expect(app.asked()).toContain(hiscoresUrl('Test Main'));
      expect(app.asked()).not.toContain(hiscoresUrl('Test Main', 'hardcoreWorlds'));
    });

    it('is not asked for one that plays there, whose table it is anyway', async () => {
      const { app } = await wanting('hardcoreWorlds');
      await app.sync.refresh();
      expect(app.asked()).toEqual([hiscoresUrl('Test Main', 'hardcoreWorlds')]);
      expect(app.sync.listedOf(MAIN)).toBeNull();
    });
  });
});

describe('look()', () => {
  it('goes through the files at once, between two checks, and judges what lies there anew', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    app.verdicts.set('test main', { use: 'hold', why: 'experience', own: false });
    await app.sync.refresh();
    app.http.getJson.mockClear();

    app.verdicts.delete('test main');
    await app.sync.look();
    expect(attackOf(app, MAIN)).toBe(10 * M);
    expect(app.asked()).toEqual([]);
    expect(app.events.at(-1).event).toBe('sync-status');
  });

  it('does nothing before the folder of the plugin was found, and never rejects', async () => {
    const app = await startApp();
    await expect(app.sync.look()).resolves.toBeUndefined();
    expect(app.judge.take).not.toHaveBeenCalled();
  });

  it('is not held up by a cycle that waits for the hiscores, and hands no snapshot over twice', async () => {
    await writeProfiles(T0 - HOUR, profile('a', 'Test Main', MAIN));
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    app.verdicts.set('test main', { use: 'hold', why: 'experience', own: false });
    const { held, open } = gateOf();
    app.http.getJson.mockImplementation(async () => { await held; return listed(10 * M); });
    const cycle = app.sync.refresh();
    await vi.waitFor(() => expect(app.asked()).toHaveLength(1));

    app.verdicts.delete('test main');
    await Promise.all([app.sync.look(), app.sync.look()]);
    expect(attackOf(app, MAIN)).toBe(10 * M);
    expect(app.told()).toEqual([[MAIN, T0 - 5 * SECOND, 'hold'], [MAIN, T0 - 5 * SECOND, 'take']]);
    open();
    await cycle;
  });
});

describe('an account that gets its number', () => {
  it('stays the one that is played, with the snapshot that was taken before', async () => {
    await writeSnapshot(shown('Test Main', T0 - 5 * SECOND));
    const app = await startApp();
    expect(await app.sync.refresh()).toMatchObject({ activeId: 'rsn:test main' });
    await writeProfiles(T0 - SECOND, profile('a', 'Test Main', MAIN));
    expect(await app.sync.refresh()).toMatchObject({ activeId: MAIN, online: [MAIN], reason: 'exporter' });
    expect(attackOf(app, MAIN)).toBe(10 * M);
  });
});

describe('adding by name', () => {
  it('adds to the account the judge says the name means, and to the one that is called so where it cannot tell', async () => {
    const app = await startApp();
    await app.store.apply({ accountHash: ALT, rsn: 'Test Main' });
    await app.store.apply({ accountHash: MAIN, rsn: 'Other' });
    app.http.getJson.mockImplementation(async (url) => { if (url === hiscoresUrl('Test Main')) return listed(200 * M, 900); throw notFound(url); });
    app.judge.accountOf.mockImplementation((rsn) => ({ id: MAIN, rsn, isSure: true }));
    expect(await app.sync.addByRsn('Test Main')).toEqual({ ok: true, id: MAIN });
    app.judge.accountOf.mockReturnValue(null);
    expect(await app.sync.addByRsn('Test Main')).toEqual({ ok: true, id: ALT });
  });

  it('reads the market file of a name that was here before, and stores nothing the judge does not let through', async () => {
    const app = await startApp();
    app.http.getJson.mockImplementation(async (url) => { if (url === hiscoresUrl('Test Main')) return listed(200 * M, 900); throw notFound(url); });
    app.judge.heard.mockImplementation(async (account) => {
      expect(app.markets.isLoaded(account.id)).toBe(true);
      return { partial: null, hiscores: null };
    });
    expect(await app.sync.addByRsn('Test Main')).toEqual({ ok: true, id: 'rsn:test main' });
    expect(app.store.get('rsn:test main')).toMatchObject({ rsn: 'Test Main', sections: {} });
  });

  it('stores nothing of the main table for one that plays on Hardcore Worlds', async () => {
    const app = await startApp({ table: () => 'hardcoreWorlds' });
    await app.store.apply({ accountHash: MAIN, rsn: 'Test Main' });
    app.ids.set('test main', MAIN);
    app.http.getJson.mockImplementation(async () => listed(200 * M, 900));
    expect(await app.sync.addByRsn('test main')).toEqual({ ok: true, id: MAIN });
    expect(killsOf(app, MAIN)).toBeUndefined();
    expect(app.judge.heard).not.toHaveBeenCalled();
  });
});
