// "This is my own save", from the button of the page to the files: with the real page, preload, handlers, engines, sync, judge,
// watch and files. Only Electron between them is a stand-in, the hiscores list nobody, and RuneLite's files are made up.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccounts } from '../../../src/main/accounts.js';
import { createEngines } from '../../../src/main/engines.js';
import { HttpError } from '../../../src/main/http.js';
import { registerIpc } from '../../../src/main/ipc.js';
import { createGearWatch } from '../../../src/main/portfolio/watch.js';
import { createSettings } from '../../../src/main/settings.js';
import { tableOfMarket } from '../../../src/main/sync/hiscores.js';
import { createSync } from '../../../src/main/sync/index.js';
import { DATASETS, createDatasets } from '../../../src/main/wiki/index.js';
import { toString } from '../../../src/renderer/html.js';
import account from '../../../src/renderer/views/account.js';
import bank from '../../../src/renderer/views/bank.js';
import * as fx from '../../shared/setup/data.js';
import { openGate } from '../market/open.js';
import { madeUpWorlds } from '../sync/worlds.js';

const electron = vi.hoisted(() => {
  const main = { handlers: new Map() };
  return {
    main,
    contextBridge: { exposeInMainWorld: (_key, api) => { main.api = api; } },
    ipcRenderer: { invoke: async (channel, ...args) => main.handlers.get(channel)({}, ...args), send() {}, on() {}, removeListener() {} },
  };
});
vi.mock('electron', () => ({ contextBridge: electron.contextBridge, ipcRenderer: electron.ipcRenderer }));
await import('../../../src/preload.js');
const { api } = electron.main;

const M = 1_000_000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = fx.FIXTURE_NOW;
const [TODAY, BEFORE] = ['2026-10-13', '2026-10-11'];
// The list has both as worlds of the main game, so the world says nothing of the League.
const [LEAGUE_WORLD, WORLD] = [420, 301];
const WHIP = 4151;
const [ID, RSN] = ['4821190337705318402', 'Test Main'];
const VALUES = { equipment: fx.equipment(), aliases: fx.aliases(), mapping: fx.mapping(), prices: fx.prices() };

// Only what GearScape remembers tells the two saves apart: the League has more in all, but not in Magic.
const LEAGUE = { attack: 79 * M, magic: 1 * M };
const OWN = { attack: 40 * M, magic: 20 * M };

let dir;
let time;
let app;
let ctx;

const read = async (folder) => {
  const [name] = await fs.readdir(path.join(dir, folder)).catch(() => []);
  return name === undefined ? null : JSON.parse(await fs.readFile(path.join(dir, folder, name), 'utf8'));
};

async function writeSettings() {
  const file = path.join(dir, 'home', '.runelite', 'profiles2', '$rsprofile--1.properties');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `rsprofile.rsprofile.a.displayName=${RSN}\nrsprofile.rsprofile.a.type=STANDARD\nrsprofile.rsprofile.a.accountHash=${ID}\n`);
  await fs.utimes(file, new Date(NOW - 9 * DAY), new Date(NOW - 9 * DAY));
}

// What RuneLite shows at that time, once GearScape has gone through it. bought: a whip lies in the first slot.
async function show(at, { attack, magic }, { world, bought = false }) {
  time = at;
  const skill = (xp) => ({ level: 99, boostedLevel: 99, xp });
  const box = (...ids) => ({ loaded: true, fromCache: false, lastSeenTimestamp: at, items: ids.map((id, slot) => ({ id, quantity: 1, slot })) });
  const offers = bought ? [{ slot: 0, state: 'BOUGHT', itemId: WHIP, listedPrice: 2 * M, totalQuantity: 1, completedQuantity: 1, spent: 2 * M }] : [];
  const file = path.join(dir, 'home', '.runelite', 'account-data-exporter', `${RSN}.json`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify({
    schemaVersion: '1.3.0', timestamp: at, rsn: RSN, world, gameState: 'LOGGED_IN', accountType: 0, totalXp: attack + magic,
    skills: { Attack: skill(attack), Magic: skill(magic) }, bank: box(WHIP), inventory: box(), equipment: box(WHIP),
    grandExchange: { loaded: true, activeCount: offers.length, offers }, combat: { inCombat: false, target: null },
  }));
  await fs.utimes(file, new Date(at), new Date(at));
  await app.sync.refresh();
  await app.written();
}

// GearScape started over the files it left, with the page of that account open, put together as src/main/index.js does it.
async function open() {
  const now = () => time;
  const settings = createSettings(path.join(dir, 'settings.json'));
  await settings.load();
  const { store, markets, files, judge, load: loadAccounts } = createAccounts({ dir, app: '2.4.2-beta.16', clock: { now, isWrong: () => false }, worlds: madeUpWorlds(), now });
  await loadAccounts();
  const load = (name) => async () => VALUES[name] ?? Promise.reject(new Error('offline'));
  const defs = Object.fromEntries(Object.keys(DATASETS).map((name) => [name, { ...DATASETS[name], load: load(name) }]));
  const datasets = createDatasets({ http: {}, cache: { get: async () => null, set: async () => {} }, now: () => NOW, defs });
  await Promise.all(Object.keys(VALUES).map((name) => datasets.get(name)));
  const watch = createGearWatch({ files, isGear: () => engines.isGear(), isOn: () => true, isKnown: (id) => store.get(id) !== null });
  const runs = [];
  const sync = createSync({
    settings, store, markets, judge, tableOf: (id) => tableOfMarket(markets.marketOf(id)), homedir: path.join(dir, 'home'), now,
    http: { getJson: async (url) => { throw new HttpError('answered HTTP 404', { url, status: 404, kind: 'status' }); } },
    detectWindows: async () => ({ running: true, rsns: [RSN] }), emit: () => {}, onSnapshot: (...given) => { runs.push(watch.seen(...given)); },
  });
  const engines = createEngines({
    gate: openGate({ datasets, pastPrices: { ask: async () => false, held: () => null, state: () => 'failed' } }), store, settings, tables: fx.tables(),
    emit: () => {}, now, portfolioFiles: files, gearWatch: watch, saves: { isOther: judge.isOther, keptOut: judge.keptOut, claim: sync.claim, unclaim: sync.unclaim },
  });
  electron.main.handlers.clear();
  registerIpc({
    ipcMain: { handle: (channel, handler) => electron.main.handlers.set(channel, handler) }, isTrustedSender: () => true,
    sync, store, datasets, engines, settings, openExternal: async () => {}, copyText: () => {},
  });
  app = { sync, store, judge, written: () => Promise.all(runs) };
  ctx = { api, state: { now: time }, data: null, focus: () => true, reload: async () => { ctx.data = await bank.load(api, ctx.state); } };
}

const page = () => toString(bank.render(ctx.data, ctx.state));
const BUTTON = 'This is my own save';
async function press() {
  await bank.actions['gear-own-save'](ctx, {}, { type: 'click', detail: 1, timeStamp: 1 });
  await app.written();
}
const otherOf = () => { const other = app.judge.isOther(ID); return other && other.why; };

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-own-save-'));
  await writeSettings();
  // Two days ago the League was the first thing GearScape saw. Now the player is back in the main game.
  time = NOW - 2 * DAY;
  await open();
  await show(NOW - 2 * DAY, LEAGUE, { world: LEAGUE_WORLD });
  await open();
  await show(NOW, OWN, { world: WORLD, bought: true });
  await ctx.reload();
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('the button "This is my own save"', () => {
  it('stands there while the account is taken for another save, of which nothing is written down', async () => {
    expect(ctx.data.watch.otherSave).toMatchObject({ why: 'experience', canClaim: true });
    expect(page()).toContain(BUTTON);
    expect((await read('gear-use')).days).toEqual([BEFORE]);
    expect(await read('portfolio')).toBeNull();
    expect(app.store.get(ID).sections.skills.value.attack.xp).toBe(LEAGUE.attack);
  });

  it('has the account known by what RuneLite shows, and that written down at once', async () => {
    await press();
    expect(app.store.get(ID).sections).toMatchObject({ skills: { value: { attack: { xp: OWN.attack }, magic: { xp: OWN.magic } } }, bank: { at: NOW } });
    expect(await read('gear-use')).toMatchObject({ days: [BEFORE, TODAY], items: { [WHIP]: { worn: [BEFORE, TODAY], banked: BEFORE } } });
    expect((await read('portfolio')).offers).toMatchObject([{ side: 'buy', itemId: WHIP, done: 1, spent: 2 * M, at: NOW }]);
    // The page as it is drawn anew.
    await ctx.reload();
    expect(ctx.data.watch.otherSave).toBe(false);
    expect(ctx.data.items['abyssal whip'].use).toMatchObject({ state: 'worn', lastWorn: TODAY, bankedSince: BEFORE });
    expect(page()).not.toContain(BUTTON);
    expect(ctx.state.gearProblem).toBeUndefined();
  });

  it('holds after a restart, and the League is the other save then', async () => {
    await press();
    await open();
    await show(NOW + DAY, { ...LEAGUE, attack: LEAGUE.attack + M }, { world: LEAGUE_WORLD });
    expect(otherOf()).toBe('experience');
    await show(NOW + 2 * DAY, { ...OWN, attack: OWN.attack + M }, { world: WORLD });
    expect(otherOf()).toBe(false);
    expect(app.store.get(ID).sections.skills.value.attack.xp).toBe(OWN.attack + M);
  });

  it('can be taken back, and what was written down in the meantime stays', async () => {
    await press();
    // The Account page is where the word stands, for as long as it holds.
    const accountPage = async () => toString(account.render(await account.load({ ...api, market: { get: async () => null } }, ctx.state), ctx.state));
    expect(await accountPage()).toContain('Take it back');
    await account.actions['gear-own-save'](ctx, { own: 'no' }, { type: 'click', detail: 1, timeStamp: 1 });
    await app.written();
    expect(await accountPage()).not.toContain('Take it back');
    await ctx.reload();
    expect(ctx.data.watch.otherSave).toMatchObject({ why: 'experience', canClaim: true });
    expect(page()).toContain(BUTTON);
    expect((await read('portfolio')).offers).toHaveLength(1);
  });

  it('does nothing on the page of an account that is not the active one any more', async () => {
    const before = await read('gear-use');
    ctx.state.accountId = 'rsn:iron tester';
    await press();
    expect(await read('gear-use')).toEqual(before);
    expect(await read('portfolio')).toBeNull();
    expect(page()).toContain('Another account is open now, so nothing was changed.');
  });

  it('says so where there is nothing to correct any more', async () => {
    expect(await app.judge.claim(ID)).toBe(true);
    await press();
    expect(ctx.data.watch.otherSave).toBe(false);
    expect(ctx.state.gearProblem).toEqual({ key: null, field: 'save', code: 'not-now' });
  });
});
