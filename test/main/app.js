// GearScape as src/main/index.js puts it together (main/assemble.js), over a folder of its own and with the channels the page
// calls, for tests that go from RuneLite's files to what the player sees. Made up are RuneLite's files, the prices, the list of
// worlds, the clocks and the hiscores, which list nobody unless a test says so. No window is open and nothing leaves the computer.
import fs from 'node:fs/promises';
import path from 'node:path';
import { assemble } from '../../src/main/assemble.js';
import { HttpError } from '../../src/main/http.js';
import { CHANNELS, registerIpc } from '../../src/main/ipc.js';
import { createSettings } from '../../src/main/settings.js';
import { DATASETS, createDatasets } from '../../src/main/wiki/index.js';
import * as fx from '../shared/setup/data.js';
import { madeUpWorlds } from './sync/worlds.js';

export const [ORDINARY, HARDCORE, OTHER, UNLISTED] = [302, 634, 345, 999];
// Pieces of the map: two on the surface, and a house.
export const [TOWN, FIELD, HOUSE] = [12850, 12853, 7513];

const VALUES = { equipment: fx.equipment(), aliases: fx.aliases(), mapping: fx.mapping(), prices: fx.prices() };

const sumOf = (skills) => Object.values(skills).reduce((sum, xp) => sum + xp, 0);
const box = (at, ids, isCopy = false) => ({ loaded: true, fromCache: isCopy, lastSeenTimestamp: at, items: ids.map((id, slot) => ({ id, quantity: 1, slot })) });

// RuneLite's settings give each name to its number: [[number, name], ...].
export async function saveRunelite(dir, at, accounts) {
  const file = path.join(dir, 'home', '.runelite', 'profiles2', '$rsprofile--1.properties');
  const lines = accounts.map(([id, rsn], index) => {
    const profile = `rsprofile.rsprofile.Aph4gRF${index}`;
    return `${profile}.displayName=${rsn}\n${profile}.type=STANDARD\n${profile}.accountHash=${id}\n`;
  });
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, lines.join(''));
  await fs.utimes(file, new Date(at), new Date(at));
}

// The file the plugin writes of a character. bankAt: when the bank was open, whose copy the plugin gives since. An id that is given twice is
// there twice. tackleBox: { ids, at }: what the box held when it was last open, null where it never was. offers: [{ slot, state, itemId, listedPrice, totalQuantity, completedQuantity, spent }].
export async function writeSnapshot(dir, at, { rsn, skills, world = ORDINARY, region = TOWN, offers = [], bank = [], bankAt = at, inventory = [], worn = [], tackleBox = null, state = 'LOGGED_IN' }) {
  const file = path.join(dir, 'home', '.runelite', 'account-data-exporter', `${rsn}.json`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify({
    schemaVersion: '1.3.0', timestamp: at, rsn, world, location: { regionId: region }, gameState: state, accountType: 0, totalXp: sumOf(skills),
    skills: Object.fromEntries(Object.entries(skills).map(([name, xp]) => [name, { level: 99, boostedLevel: 99, xp }])),
    bank: box(bankAt, bank, bankAt !== at), inventory: box(at, inventory), equipment: box(at, worn), combat: { inCombat: false, target: null },
    ...(tackleBox !== null && { tackleBox: box(tackleBox.at, tackleBox.ids, tackleBox.at !== at) }),
    grandExchange: { loaded: true, activeCount: offers.length, offers },
  }));
  await fs.utimes(file, new Date(at), new Date(at));
}

// now(): the clock of the computer. isWrong(): whether a server said that it is wrong. ranked(table, name): the experience of the
// hiscores, { skill: xp }, null for a name they do not know. asked: every address that was asked for goes into it.
// onSync, pickFile, writeFile: as assemble() takes them. values: what the wiki gave, by the name of the dataset. history(id, timestep):
// the prices of an item over time. held(id, timestep): those that were asked for before. fetchedAt(): when the wiki gave the values.
// → what assemble() gives, with
//   settings, sent: [{ event, payload }] of all the page was told
//   ask(name, asked): the answer of the channel of that name, as CHANNELS of ipc.js has it
//   glance(): one look of the watch of the offers, while the sync looks elsewhere
//   look(): one look of the sync and those of the watch of the offers around it, and whatever they began
//   quit(): the end of the app, in the order of the app itself
export async function openApp({
  dir, now, isWrong = () => false, worlds = madeUpWorlds(), ranked = () => null, asked = [], onSync, values = VALUES, pickFile = async () => null, writeFile = async () => {},
  history = async () => ({ timestep: null, points: [] }), fetchedAt = () => fx.FIXTURE_NOW, held = () => null,
}) {
  const settings = createSettings(path.join(dir, 'settings.json'));
  await settings.load();
  const load = (name) => async () => values[name] ?? Promise.reject(new Error('offline'));
  const defs = Object.fromEntries(Object.keys(DATASETS).map((name) => [name, { ...DATASETS[name], load: load(name) }]));
  const datasets = createDatasets({ http: {}, cache: { get: async () => null, set: async () => {} }, now: fetchedAt, defs });
  await Promise.all(Object.keys(values).map((name) => datasets.get(name)));

  async function getJson(url) {
    asked.push(url);
    const [, table] = /\/m=(\w+)\//.exec(url) ?? [];
    const skills = ranked(table, new URL(url).searchParams.get('player'));
    if (skills === null) throw new HttpError('answered HTTP 404', { url, status: 404, kind: 'status' });
    const rows = Object.entries({ Overall: sumOf(skills), ...skills });
    return { skills: rows.map(([name, xp], id) => ({ id, name, rank: 5, level: 99, xp })), activities: [] };
  }

  const sent = [];
  let glances = 0;
  const app = assemble({
    dir, app: '2.4.2-beta.16', clock: { now: () => (isWrong() ? null : now()), isWrong }, settings, tables: fx.tables(), datasets,
    timeseries: { get: history, held },
    pastPrices: { ask: async () => false, held: () => null, state: () => 'failed' },
    hiscoresHttp: { getJson }, homedir: path.join(dir, 'home'), detectWindows: async () => ({ running: false, rsns: [] }),
    isUnlocked: () => true, emit: (event, payload) => sent.push({ event, payload }), worlds, now, onSync, pickFile, writeFile,
  });
  await app.load();

  const handlers = new Map();
  registerIpc({
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) }, isTrustedSender: () => true,
    sync: app.sync, store: app.store, datasets, engines: app.engines, marketDesk: app.marketDesk, settings, saveCheckFile: app.saveCheckFile, openExternal: async () => {}, copyText: () => {},
  });

  // What a snapshot sets going is waited for by nobody in the app. Every change of a file of an account waits for the one before
  // it, so a change that changes nothing comes after them all. turns: enough for one snapshot, unless given.
  async function settled(turns = 3) {
    for (let turn = 0; turn < turns; turn += 1) {
      for (const account of app.store.list()) {
        await app.engines.isGear();
        await app.files.book.change(account, (book) => ({ book }));
        await app.files.use.change(account, (use) => ({ use }));
        await app.markets.change(account, (file) => file);
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  return {
    ...app,
    settings,
    sent,
    ask: async (name, given) => structuredClone(await handlers.get(CHANNELS[name])({}, structuredClone(given))),
    // One look of the watch of the offers alone, whose snapshot the sync takes in at its next look.
    async glance() {
      await app.exchangeWatch.look();
      glances += 1;
    },
    async look() {
      await app.exchangeWatch.look();
      await app.sync.refresh();
      await app.exchangeWatch.look();
      await settled(3 * (glances + 1));
      glances = 0;
    },
    settled,
    quit() {
      app.stop();
      app.close();
    },
  };
}
