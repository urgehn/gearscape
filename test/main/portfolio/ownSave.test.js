// "This is my main save", from the button of the page to the files: with the real page, preload, handlers, engines, watch and
// files. Only Electron between them is a stand-in, and what a snapshot of RuneLite would show is given.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEngines } from '../../../src/main/engines.js';
import { registerIpc } from '../../../src/main/ipc.js';
import { createPortfolioFiles } from '../../../src/main/portfolio/files.js';
import { createGearWatch } from '../../../src/main/portfolio/watch.js';
import { DEFAULT_SETTINGS } from '../../../src/main/settings.js';
import { DATASETS, createDatasets } from '../../../src/main/wiki/index.js';
import { toString } from '../../../src/renderer/html.js';
import bank from '../../../src/renderer/views/bank.js';
import * as fx from '../../shared/setup/data.js';
import { openGate } from '../market/open.js';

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
const DAY = 24 * 60 * 60 * 1000;
const NOW = fx.FIXTURE_NOW;
const [TODAY, BEFORE] = ['2026-10-13', '2026-10-11'];
const [LEAGUE_WORLD, WORLD] = [420, 301];
const WHIP = 4151;
const VALUES = { equipment: fx.equipment(), aliases: fx.aliases(), mapping: fx.mapping(), prices: fx.prices() };

// It is not on the hiscores, so only what GearScape remembers tells its two saves apart: its League has more in all, but not in Magic.
const ACCOUNT = fx.accountWith({ bank: [{ id: WHIP, qty: 1 }], inventory: [], equipment: [{ id: WHIP, qty: 1 }] });
const LEAGUE = { xp: 80 * M, skills: { attack: 79 * M, magic: 1 * M } };
const OWN = { xp: 60 * M, skills: { attack: 40 * M, magic: 20 * M } };
const WHIP_BOUGHT = { slot: 0, side: 'buy', itemId: WHIP, listed: 2 * M, total: 1, done: 1, spent: 2 * M, state: 'finished' };

let dir;
let watch;
let ctx;

const read = async (folder) => {
  const [name] = await fs.readdir(path.join(dir, folder)).catch(() => []);
  return name === undefined ? null : JSON.parse(await fs.readFile(path.join(dir, folder, name), 'utf8'));
};

// What RuneLite shows at that time, once GearScape has gone through it.
const show = (at, save, live) => watch.seen({ ...ACCOUNT, sections: at === NOW ? ACCOUNT.sections : {} }, {
  ok: true, rsn: ACCOUNT.rsn, loggedIn: true, timestamp: at, partial: {},
  live: { ...save, offers: [], fighting: false, worn: [WHIP], carried: [], bankIsLive: true, setups: null, leftOut: [], ...live },
}, { hiscores: null });

// GearScape started over the files it left, with the page of that account open.
async function open() {
  const store = { get: (id) => (id === ACCOUNT.id ? ACCOUNT : null) };
  const settings = { get: () => DEFAULT_SETTINGS };
  const files = createPortfolioFiles({ dir });
  const load = (name) => async () => VALUES[name] ?? Promise.reject(new Error('offline'));
  const defs = Object.fromEntries(Object.keys(DATASETS).map((name) => [name, { ...DATASETS[name], load: load(name) }]));
  const datasets = createDatasets({ http: {}, cache: { get: async () => null, set: async () => {} }, now: () => NOW, defs });
  await Promise.all(Object.keys(VALUES).map((name) => datasets.get(name)));
  watch = createGearWatch({ files, isGear: () => engines.isGear(), isOn: () => true, isKnown: (id) => store.get(id) !== null });
  const engines = createEngines({
    gate: openGate({ datasets, pastPrices: { ask: async () => false, held: () => null, state: () => 'failed' } }),
    store, settings, tables: fx.tables(), emit: () => {}, now: () => NOW, portfolioFiles: files, gearWatch: watch,
  });
  electron.main.handlers.clear();
  registerIpc({
    ipcMain: { handle: (channel, handler) => electron.main.handlers.set(channel, handler) }, isTrustedSender: () => true,
    sync: { state: () => ({ activeId: ACCOUNT.id }) }, store, datasets, engines, settings, openExternal: async () => {}, copyText: () => {},
  });
  ctx = { api, state: { now: NOW }, data: null, focus: () => true, reload: async () => { ctx.data = await bank.load(api, ctx.state); } };
}

const page = () => toString(bank.render(ctx.data, ctx.state));
const BUTTON = 'data-action="gear-own-save"';
const press = () => bank.actions['gear-own-save'](ctx, {}, { type: 'click', detail: 1, timeStamp: 1 });

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-own-save-'));
  // Two days ago the League was the first thing GearScape saw. Now the player is back in the main game.
  await open();
  await show(NOW - 2 * DAY, LEAGUE, { world: LEAGUE_WORLD });
  await open();
  await show(NOW, OWN, { world: WORLD, offers: [WHIP_BOUGHT] });
  await ctx.reload();
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('the button "This is my main save"', () => {
  it('stands there while the account is taken for another save, of which nothing is written down', async () => {
    expect(ctx.data.watch.otherSave).toBe('guessed');
    expect(page()).toContain(BUTTON);
    expect(await read('gear-use')).toMatchObject({ days: [BEFORE], save: { ...LEAGUE, day: BEFORE, other: 60 * M, otherDay: TODAY } });
    expect(await read('portfolio')).toBeNull();
  });

  it('has the account known by what RuneLite shows, and that written down at once', async () => {
    await press();
    expect(await read('gear-use')).toMatchObject({
      days: [BEFORE, TODAY], items: { [WHIP]: { worn: [BEFORE, TODAY], banked: TODAY } },
      save: { ...OWN, day: TODAY, other: 80 * M, otherDay: BEFORE },
    });
    expect((await read('portfolio')).offers).toMatchObject([{ side: 'buy', itemId: WHIP, done: 1, spent: 2 * M, at: NOW }]);
    // The page as it is drawn anew.
    expect(ctx.data.watch.otherSave).toBe(false);
    expect(ctx.data.items['abyssal whip'].use).toMatchObject({ state: 'worn', lastWorn: TODAY, bankedSince: TODAY });
    expect(page()).not.toContain(BUTTON);
    expect(ctx.state.gearProblem).toBeUndefined();
  });

  it('holds after a restart, and the League is the other save then', async () => {
    await press();
    await open();
    await show(NOW + DAY, { ...LEAGUE, xp: 81 * M, skills: { attack: 80 * M, magic: 1 * M } }, { world: LEAGUE_WORLD });
    expect(watch.isOther(ACCOUNT.id)).toBe('guessed');
    await show(NOW + 2 * DAY, { xp: 61 * M, skills: { attack: 41 * M, magic: 20 * M } }, { world: WORLD });
    expect(watch.isOther(ACCOUNT.id)).toBe(false);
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
    expect(await watch.claim(ACCOUNT.id)).toBe(true);
    await press();
    expect(ctx.data.watch.otherSave).toBe(false);
    expect(ctx.state.gearProblem).toEqual({ key: null, field: 'save', code: 'not-now' });
  });
});
