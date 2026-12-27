import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SMOKE_SLAYER_TASK } from '../../scripts/smoke-profile.mjs';
import { SLOT_ORDER, accountDataKey, createEngines } from '../../src/main/engines.js';
import { DEFAULT_SETTINGS } from '../../src/main/settings.js';
import { foundOnly } from '../../src/renderer/components/foundOnly.js';
import { createAccountStore } from '../../src/main/sync/accountStore.js';
import { DATASETS, createDatasets, createTimeseriesCache } from '../../src/main/wiki/index.js';
import { TRAVEL_PAGES_TTL_MS, travelEntry } from '../../src/main/wiki/travelPages.js';
import { isUnlockId } from '../../src/shared/account.js';
import { buildCatalogue } from '../../src/shared/bosses/catalogue.js';
import { MAX_RULE_PARTS, RULE_WORDS } from '../../src/shared/bosses/prayers.js';
import { buildReadiness, sortReadiness } from '../../src/shared/bosses/readiness.js';
import { buildItemIndex } from '../../src/shared/items/index.js';
import { midPrice } from '../../src/shared/prices.js';
import { buildProgressCatalogue } from '../../src/shared/progress/catalogue.js';
import { checkProgress } from '../../src/shared/progress/check.js';
import { combatView } from '../../src/shared/progress/combatView.js';
import { diariesView } from '../../src/shared/progress/diariesView.js';
import { GOAL_TYPES } from '../../src/shared/progress/goals.js';
import { questsView } from '../../src/shared/progress/questsView.js';
import { GROUPS, rankGoals } from '../../src/shared/progress/rank.js';
import { buildSetup, checkSetup, summariseVariants } from '../../src/shared/setup/buildSetup.js';
import { annotateInventory } from '../../src/shared/setup/inventory.js';
import { parsePage } from '../../src/shared/setup/page.js';
import { reason } from '../../src/shared/setup/reasons.js';
import { SKILL_KEYS, xpForLevel } from '../../src/shared/skills.js';
import { parseLocationTables } from '../../src/shared/travel/places.js';
import { buildTravelShared } from '../../src/shared/travel/travel.js';
import { openGate } from './market/open.js';
import { goalAccount, goalCtx, goalsFor, milestones, progressCatalogue, progressDatasetValues, questNames, transports, withSections } from '../shared/progress/goalData.js';
import * as fx from '../shared/setup/data.js';
import { standInMonsterPages, standInPlacePages, transportTable } from '../shared/travel/data.js';

// The real index builder, wrapped so the tests can count how often it runs.
vi.mock('../../src/shared/items/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildItemIndex: vi.fn(actual.buildItemIndex) };
});

// The same for what the boss list and the setups are built with: the catalogue, the rows of
// the list, the page parser, the variant summaries, the whole setup with its check, and the
// inventories.
vi.mock('../../src/shared/bosses/catalogue.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildCatalogue: vi.fn(actual.buildCatalogue) };
});
vi.mock('../../src/shared/bosses/readiness.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildReadiness: vi.fn(actual.buildReadiness) };
});
vi.mock('../../src/shared/setup/page.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, parsePage: vi.fn(actual.parsePage) };
});
vi.mock('../../src/shared/setup/buildSetup.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    summariseVariants: vi.fn(actual.summariseVariants),
    buildSetup: vi.fn(actual.buildSetup),
    checkSetup: vi.fn(actual.checkSetup),
  };
});
vi.mock('../../src/shared/setup/inventory.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, annotateInventory: vi.fn(actual.annotateInventory) };
});
// And for Getting there: the parse of the datasets it reads.
vi.mock('../../src/shared/travel/travel.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildTravelShared: vi.fn(actual.buildTravelShared) };
});
// And for progress: the progress catalogue.
vi.mock('../../src/shared/progress/catalogue.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildProgressCatalogue: vi.fn(actual.buildProgressCatalogue) };
});

const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const equipment = fixture('equipment-slice.json');
const aliases = fixture('equipment-aliases-slice.json');
// The price datasets in the shapes the registry hands out: the mapping keyed
// by id, prices as parseLatest() returns them.
const mapping = Object.fromEntries(fixture('mapping-slice.json').map((row) => [row.id, row]));
// The slice has far fewer rows than parseLatest() accepts, so its entries are cut down
// here to the shape parseLatest() returns.
const prices = Object.fromEntries(
  Object.entries(fixture('latest-slice.json').data).map(([id, { high, low }]) => [id, { high, low }]),
);

// Expected prices are read from the fixture, so cutting it again keeps the tests green.
const priceOf = (id) => midPrice(prices[id]);

const ID = '4081562397412265031';
const OTHER_ID = '-2209837151203778214';
const BANK_AT = 1_800_000_000_000;
const WORN_AT = 1_800_000_050_000;
const STORAGE_AT = 1_799_990_000_000; // a seed vault last opened hours before the bank
const EQUIPMENT_AT = 1_800_000_100_000;
const PRICES_AT = 1_800_000_200_000;

const BANK = [
  { id: 4151, qty: 1 }, // Abyssal whip
  { id: 22486, qty: 1 }, // Scythe of Vitur, uncharged
  { id: 12006, qty: 1 }, // Abyssal tentacle: not tradeable, so it has no price
  { id: 4587, qty: 2 }, // Dragon scimitar
  { id: 11832, qty: 1 }, // Bandos chestplate
  { id: 1127, qty: 1 }, // Rune platebody
  { id: 385, qty: 200 }, // Shark: not equipment
  { id: 14032, qty: 1 }, // a bank placeholder: in no dataset
  { id: 995, qty: 1_500_000 }, // coins
  { id: 13204, qty: 250 }, // platinum tokens, 1,000 GP each
];
const INVENTORY = [{ id: 11212, qty: 500 }]; // Dragon arrow
const WORN = [{ id: 7462, qty: 1 }, { id: 6737, qty: 1 }]; // Barrows gloves (no price), Berserker ring

function account({ id = ID, revision = 1, bank, inventory, worn, storage, bankSource = 'exporter', manual = [] } = {}) {
  const sections = {};
  if (bank) sections.bank = { value: { items: bank }, at: BANK_AT, source: bankSource };
  if (inventory) sections.inventory = { value: { items: inventory }, at: WORN_AT, source: 'exporter' };
  if (worn) sections.equipment = { value: { items: worn }, at: WORN_AT, source: 'exporter' };
  if (storage) sections.storage = { value: { items: storage }, at: STORAGE_AT, source: 'exporter' };
  return {
    id,
    rsn: 'Test Main',
    mode: 'main',
    modeSource: null,
    sections,
    manual: { owned: manual, unlocks: {}, quests: {}, unusable: [], variantChoice: {}, slayerVariant: {} },
    revision,
    updatedAt: WORN_AT,
  };
}

// Stands in for the dataset registry: get(name) resolves to { value, fetchedAt } or null.
function fakeDatasets(overrides = {}) {
  const data = {
    equipment: { value: equipment, fetchedAt: EQUIPMENT_AT },
    aliases: { value: aliases, fetchedAt: EQUIPMENT_AT },
    mapping: { value: mapping, fetchedAt: EQUIPMENT_AT },
    prices: { value: prices, fetchedAt: PRICES_AT },
    ...overrides,
  };
  return { data, get: vi.fn(async (name) => data[name] ?? null) };
}

// Stands in for the account store: get(id), and setManual(id, patch) as the store merges it.
function fakeStore(...accounts) {
  const byId = new Map(accounts.map((entry) => [entry.id, entry]));
  const setManual = vi.fn(async (id, patch) => {
    const stored = byId.get(id);
    if (!stored) return null;
    byId.set(id, { ...stored, manual: { ...stored.manual, ...patch }, revision: stored.revision + 1 });
    return byId.get(id);
  });
  return { byId, get: (id) => byId.get(id) ?? null, setManual };
}

function setup({ accounts = [account({ bank: BANK, inventory: INVENTORY, worn: WORN })], data } = {}) {
  const datasets = fakeDatasets(data);
  const store = fakeStore(...accounts);
  return { datasets, store, engines: createEngines({ gate: openGate({ datasets }), store }) };
}

const namesIn = (view, slot) => view.slots.find((entry) => entry.slot === slot).items.map((item) => item.name);

beforeEach(() => {
  vi.mocked(buildItemIndex).mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SLOT_ORDER', () => {
  it('lists the eleven equipment slots in display order', () => {
    expect(SLOT_ORDER).toEqual(['weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring']);
  });
});

describe('bank view', () => {
  it('is null for an account the store does not know', async () => {
    const { engines, datasets } = setup();

    expect(await engines.bank('rsn:nobody')).toBeNull();
    expect(await engines.bank(null)).toBeNull();
    expect(datasets.get).not.toHaveBeenCalled();
  });

  it('groups the owned gear by slot and values it', async () => {
    const { engines } = setup();

    const view = await engines.bank(ID);

    expect(view.accountId).toBe(ID);
    expect(view.gp).toBe(1_500_000 + 250 * 1000);
    expect(view.complete).toBe(true);
    expect(view.notGearCount).toBe(2); // the sharks and the placeholder
    expect(view.unpricedCount).toBe(2); // Abyssal tentacle and Barrows gloves are not traded
    expect(view.dataAt).toBe(EQUIPMENT_AT);
    expect(view.pricesAt).toBe(PRICES_AT);
    expect(view.totalValue).toBe(
      view.gp
        + priceOf(4151)
        + priceOf(22486)
        + 2 * priceOf(4587)
        + priceOf(11832)
        + priceOf(1127)
        + 500 * priceOf(11212)
        + priceOf(6737),
    );

    expect(view.slots.map((entry) => entry.slot)).toEqual(SLOT_ORDER);
    expect(Object.fromEntries(view.slots.map((entry) => [entry.slot, entry.items.map((item) => item.name)]))).toEqual({
      weapon: ['Scythe of Vitur', 'Abyssal whip', 'Dragon scimitar', 'Abyssal tentacle'],
      shield: [],
      head: [],
      cape: [],
      neck: [],
      ammo: ['Dragon arrow'],
      body: ['Bandos chestplate', 'Rune platebody'],
      legs: [],
      hands: ['Barrows gloves'],
      feet: [],
      ring: ['Berserker ring'],
    });
  });

  it('hands the families over as the owned pool built them', async () => {
    const { engines } = setup();

    const view = await engines.bank(ID);
    const [scythe] = view.slots.find((entry) => entry.slot === 'weapon').items;

    expect(scythe).toEqual({
      key: 'scythe of vitur',
      name: 'Scythe of Vitur',
      slot: 'weapon',
      qty: 1,
      image: 'Scythe of Vitur (uncharged).png',
      ownedIds: [22486],
      weaker: true,
      bestName: 'Scythe of Vitur (Charged)',
      locations: ['bank'],
      counts: { bank: 1 },
      price: priceOf(22486),
      priceId: 22486,
    });
  });

  it('sorts a slot by price, highest first, with unpriced items last and by name within a tie', async () => {
    const tied = {
      4151: { high: 100, low: 100 },
      4587: { high: 100, low: 100 },
      11920: { high: 900, low: 700 },
      12929: { high: 50, low: 50 },
    };
    const { engines } = setup({
      accounts: [account({
        bank: [
          { id: 23971, qty: 1 }, // Crystal helm: no price
          { id: 12929, qty: 1 }, // Serpentine helm: 50
          { id: 11865, qty: 1 }, // Slayer helmet (i): no price
          { id: 4587, qty: 1 }, // Dragon scimitar: 100
          { id: 4151, qty: 1 }, // Abyssal whip: 100
          { id: 11920, qty: 1 }, // Dragon pickaxe: 800
        ],
      })],
      data: { prices: { value: tied, fetchedAt: PRICES_AT } },
    });

    const view = await engines.bank(ID);

    expect(namesIn(view, 'weapon')).toEqual(['Dragon pickaxe', 'Abyssal whip', 'Dragon scimitar']);
    // By name the priced helm sits between the two unpriced ones.
    expect(namesIn(view, 'head')).toEqual(['Serpentine helm', 'Crystal helm', 'Slayer helmet (i)']);
  });

  it('puts a slot it does not know after the eleven, under its own name', async () => {
    // Invented rows. By name the quiver item comes first, by slot name the blessing does.
    const extraRows = [
      { name: 'Test arrow pouch', id: 990001, version: '', slot: 'quiver', image: 'Test arrow pouch.png' },
      { name: 'Test zeal blessing', id: 990002, version: '', slot: 'blessing', image: 'Test zeal blessing.png' },
    ];
    const { engines } = setup({
      accounts: [account({ bank: [{ id: 990001, qty: 1 }, { id: 990002, qty: 1 }, { id: 4151, qty: 1 }] })],
      data: { equipment: { value: [...equipment, ...extraRows], fetchedAt: EQUIPMENT_AT } },
    });

    const view = await engines.bank(ID);

    expect(view.slots.map((entry) => entry.slot)).toEqual([...SLOT_ORDER, 'blessing', 'quiver']);
    expect(namesIn(view, 'quiver')).toEqual(['Test arrow pouch']);
    expect(namesIn(view, 'blessing')).toEqual(['Test zeal blessing']);
    expect(view.notGearCount).toBe(0);
  });

  it('asks the registry for all four datasets on every call, so stale prices get refreshed', async () => {
    const { engines, datasets } = setup();

    await engines.bank(ID);
    await engines.bank(ID);

    const asked = datasets.get.mock.calls.map(([name]) => name);
    expect(asked).toHaveLength(8);
    expect([...new Set(asked)].sort()).toEqual(['aliases', 'equipment', 'mapping', 'prices']);
  });
});

describe('bank view sources', () => {
  it('lists each container the account has, with where and when it was captured', async () => {
    const { engines } = setup();

    expect((await engines.bank(ID)).sources).toEqual([
      { section: 'bank', source: 'exporter', at: BANK_AT },
      { section: 'inventory', source: 'exporter', at: WORN_AT },
      { section: 'equipment', source: 'exporter', at: WORN_AT },
    ]);
  });

  it('says so when only the bank from the last logout is known', async () => {
    const { engines } = setup({ accounts: [account({ bank: [{ id: 4151, qty: 1 }], bankSource: 'questhelper' })] });

    const view = await engines.bank(ID);

    expect(view.sources).toEqual([{ section: 'bank', source: 'questhelper', at: BANK_AT }]);
    expect(view.complete).toBe(false);
    expect(view.gp).toBe(0);
  });

  it('keeps unknown apart from empty for an account with no container at all', async () => {
    const { engines } = setup({ accounts: [account({ manual: [4151] })] });

    const view = await engines.bank(ID);

    expect(view.sources).toEqual([]);
    expect(view.complete).toBe(false);
    expect(view.gp).toBeNull();
    expect(view.totalValue).toBeNull(); // a total without the GP would not be the total
    expect(view.slots.find((entry) => entry.slot === 'weapon').items).toMatchObject([
      { name: 'Abyssal whip', locations: ['manual'], qty: 1, price: priceOf(4151) },
    ]);
  });

  it('names the storage section as a source', async () => {
    const bank = [{ id: 4151, qty: 1 }];
    const stored = [{ id: 6737, qty: 1 }, { id: 5295, qty: 15 }]; // Berserker ring, Ranarr seeds
    const { engines } = setup({
      accounts: [
        account({ bank, storage: stored, bankSource: 'questhelper' }),
        account({ id: OTHER_ID, bank, bankSource: 'questhelper' }),
      ],
    });

    const view = await engines.bank(ID);
    const without = await engines.bank(OTHER_ID);

    expect(view.sources).toEqual([
      { section: 'bank', source: 'questhelper', at: BANK_AT },
      { section: 'storage', source: 'exporter', at: STORAGE_AT },
    ]);
    // Storage is a place an item can be, not a container that has to be known.
    expect(view.complete).toBe(false);
    expect(view.complete).toBe(without.complete);
    expect(without.sources).toEqual([{ section: 'bank', source: 'questhelper', at: BANK_AT }]);
    expect(view.slots.find((entry) => entry.slot === 'ring').items).toMatchObject([
      { name: 'Berserker ring', locations: ['storage'], qty: 1 },
    ]);
    expect(view.notGearCount).toBe(1); // the seeds
  });

  it('lists the storage section after the three containers and stays complete with it', async () => {
    const { engines } = setup({
      accounts: [account({ bank: BANK, inventory: INVENTORY, worn: WORN, storage: [{ id: 4151, qty: 1 }] })],
    });

    const view = await engines.bank(ID);

    expect(view.sources.map((source) => source.section)).toEqual(['bank', 'inventory', 'equipment', 'storage']);
    expect(view.complete).toBe(true);
    expect(view.slots.find((entry) => entry.slot === 'weapon').items.find((item) => item.name === 'Abyssal whip')).toMatchObject({
      qty: 2,
      locations: ['bank', 'storage'],
    });
  });

  it('names storage as the only source when nothing else is known, also without item data', async () => {
    const stored = account({ storage: [{ id: 4151, qty: 1 }, { id: 995, qty: 40_000 }] });
    const only = [{ section: 'storage', source: 'exporter', at: STORAGE_AT }];

    const withData = await setup({ accounts: [stored] }).engines.bank(ID);
    const withoutData = await setup({ accounts: [stored], data: { equipment: null, aliases: null } }).engines.bank(ID);

    expect(withData.sources).toEqual(only);
    expect(withData.complete).toBe(false);
    expect(withData.gp).toBe(40_000); // a looting bag holds coins
    expect(withoutData.sources).toEqual(only);
    expect(withoutData.complete).toBe(false);
  });

  it('does not name a storage section that carries no item list', async () => {
    const broken = account({ bank: [{ id: 4151, qty: 1 }] });
    broken.sections.storage = { value: {}, at: STORAGE_AT, source: 'exporter' };
    const { engines } = setup({ accounts: [broken] });

    expect((await engines.bank(ID)).sources).toEqual([{ section: 'bank', source: 'exporter', at: BANK_AT }]);
  });
});

describe('bank view without data', () => {
  it('has eleven empty slots while the equipment data is unavailable, and guesses nothing', async () => {
    const { engines } = setup({ data: { equipment: null, aliases: null } });

    const view = await engines.bank(ID);

    expect(view.slots).toEqual(SLOT_ORDER.map((slot) => ({ slot, items: [] })));
    expect(view.dataAt).toBeNull();
    // Coins need no item data, and which containers are known does not either.
    expect(view.gp).toBe(1_500_000 + 250 * 1000);
    expect(view.complete).toBe(true);
    expect(view.sources).toHaveLength(3);
    // What is gear and what it is worth cannot be told: unknown, not zero.
    expect(view.notGearCount).toBeNull();
    expect(view.unpricedCount).toBeNull();
    expect(view.totalValue).toBeNull();
    expect(view.pricesAt).toBe(PRICES_AT); // the prices are there; it is the item data that is missing
    expect(buildItemIndex).not.toHaveBeenCalled();
  });

  // Global Constraint "Unknown is not zero": without prices the total is unknown. GP alone, shown
  // as "Total value", would read as if a whip and a scythe were worth nothing.
  it('lists the gear without prices and gives no total while the price data is unavailable', async () => {
    const { engines } = setup({ data: { prices: null, mapping: null } });

    const view = await engines.bank(ID);

    const items = view.slots.flatMap((entry) => entry.items);
    expect(namesIn(view, 'weapon')).toEqual(['Abyssal tentacle', 'Abyssal whip', 'Dragon scimitar', 'Scythe of Vitur']);
    expect(items.every((item) => item.price === null)).toBe(true);
    expect(view.gp).toBe(1_500_000 + 250 * 1000);
    expect(view.totalValue).toBeNull();
    expect(view.pricesAt).toBeNull();
    expect(view.unpricedCount).toBe(items.length);
    expect(view.dataAt).toBe(EQUIPMENT_AT);
  });

  it('gives the total once the prices arrive after a start without them', async () => {
    const { engines, datasets } = setup({ accounts: [account({ bank: [{ id: 4151, qty: 1 }] })], data: { prices: null } });
    const without = await engines.bank(ID);

    datasets.data.prices = { value: prices, fetchedAt: PRICES_AT };
    const withPrices = await engines.bank(ID);

    expect(without.totalValue).toBeNull();
    expect(withPrices).toMatchObject({ totalValue: priceOf(4151), pricesAt: PRICES_AT, unpricedCount: 0 });
  });

  it('works without the alias file: a cosmetic variant is then a family of its own', async () => {
    const { engines } = setup({
      accounts: [account({ bank: [{ id: 26484, qty: 1 }, { id: 12006, qty: 1 }] })], // Abyssal tentacle (or) and the plain one
      data: { aliases: null },
    });

    expect(namesIn(await engines.bank(ID), 'weapon')).toEqual(['Abyssal tentacle', 'Abyssal tentacle (or)']);
  });
});

describe('caching', () => {
  it('returns the same view while neither the account nor the data changed', async () => {
    const { engines } = setup();

    const first = await engines.bank(ID);

    expect(await engines.bank(ID)).toBe(first);
    expect(buildItemIndex).toHaveBeenCalledTimes(1);
  });

  it('rebuilds the view when the account has a new revision', async () => {
    const { engines, store } = setup({ accounts: [account({ bank: [{ id: 4151, qty: 1 }] })] });
    const first = await engines.bank(ID);

    store.byId.set(ID, account({ revision: 2, bank: [{ id: 4151, qty: 1 }, { id: 4587, qty: 1 }] }));
    const second = await engines.bank(ID);

    expect(second).not.toBe(first);
    expect(namesIn(first, 'weapon')).toEqual(['Abyssal whip']);
    expect(namesIn(second, 'weapon')).toEqual(['Abyssal whip', 'Dragon scimitar']);
    // The item data did not change, so the index is reused.
    expect(buildItemIndex).toHaveBeenCalledTimes(1);
  });

  it('rebuilds the view, but not the index, when new prices arrive', async () => {
    const { engines, datasets } = setup({ accounts: [account({ bank: [{ id: 4151, qty: 3 }] })] });
    const first = await engines.bank(ID);

    datasets.data.prices = { value: { 4151: { high: 1000, low: 500 } }, fetchedAt: PRICES_AT + 300_000 };
    const second = await engines.bank(ID);

    expect(first.totalValue).toBe(3 * priceOf(4151));
    expect(second.totalValue).toBe(3 * 750);
    expect(buildItemIndex).toHaveBeenCalledTimes(1);
  });

  it('rebuilds the index when new equipment data or a new alias file arrives', async () => {
    const { engines, datasets } = setup();
    await engines.bank(ID);

    datasets.data.equipment = { value: equipment, fetchedAt: EQUIPMENT_AT + 1 };
    await engines.bank(ID);
    expect(buildItemIndex).toHaveBeenCalledTimes(2);

    datasets.data.aliases = { value: aliases, fetchedAt: EQUIPMENT_AT + 2 };
    const view = await engines.bank(ID);
    expect(buildItemIndex).toHaveBeenCalledTimes(3);
    expect(view.dataAt).toBe(EQUIPMENT_AT + 1);
  });

  it('builds the view once the equipment data arrives after a start without it', async () => {
    const { engines, datasets } = setup({ data: { equipment: null } });
    const without = await engines.bank(ID);

    datasets.data.equipment = { value: equipment, fetchedAt: EQUIPMENT_AT };
    const withData = await engines.bank(ID);

    expect(without.dataAt).toBeNull();
    expect(withData.dataAt).toBe(EQUIPMENT_AT);
    expect(namesIn(withData, 'ring')).toEqual(['Berserker ring']);
  });

  it('shares one index between accounts and never serves one account the view of another', async () => {
    const main = account({ bank: [{ id: 4151, qty: 1 }] });
    const iron = account({ id: OTHER_ID, bank: [{ id: 6737, qty: 1 }] });
    const { engines } = setup({ accounts: [main, iron] });

    const mainView = await engines.bank(ID);
    const ironView = await engines.bank(OTHER_ID);

    expect(mainView.accountId).toBe(ID);
    expect(ironView.accountId).toBe(OTHER_ID);
    expect(namesIn(mainView, 'ring')).toEqual([]);
    expect(namesIn(ironView, 'ring')).toEqual(['Berserker ring']);
    expect(buildItemIndex).toHaveBeenCalledTimes(1);
  });
});

// The registry of Task 10 answers with a copy that is past its refresh interval at once and
// fetches a new one in the background. The Bank view then depends on two things working
// together: the data-status event that follows the download, on which the view asks again, and
// the fetch time in the cache key, which makes that second call build a new view.
describe('with the real dataset registry', () => {
  const MINUTE = 60_000;
  const DAY = 24 * 60 * MINUTE;
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it('shows the copy in use at once, and a rebuilt view after the event of the background refresh', async () => {
    // Ten minutes after the prices on disk were fetched: twice their refresh interval.
    const now = PRICES_AT + 10 * MINUTE;
    const onDisk = {
      equipment: { value: equipment, fetchedAt: EQUIPMENT_AT },
      aliases: { value: aliases, fetchedAt: EQUIPMENT_AT },
      mapping: { value: mapping, fetchedAt: EQUIPMENT_AT },
      prices: { value: prices, fetchedAt: PRICES_AT },
    };
    let deliverPrices;
    const neverCalled = async () => {
      throw new Error('this dataset is fresh and must not be downloaded');
    };
    const defs = {
      equipment: { ttlMs: DAY, load: neverCalled },
      aliases: { ttlMs: DAY, load: neverCalled },
      mapping: { ttlMs: DAY, load: neverCalled },
      // A download that stays open, as on a connection that neither answers nor fails.
      prices: { ttlMs: 5 * MINUTE, load: () => new Promise((resolve) => {
        deliverPrices = resolve;
      }) },
    };
    const emit = vi.fn();
    const datasets = createDatasets({
      http: {},
      cache: { get: async (name) => onDisk[name], set: async () => {} },
      now: () => now,
      defs,
      emit,
    });
    const engines = createEngines({ gate: openGate({ datasets }), store: fakeStore(account({ bank: [{ id: 4151, qty: 3 }] })) });

    const first = await Promise.race([engines.bank(ID), settle().then(() => 'still waiting for the download')]);

    expect(first).toMatchObject({ pricesAt: PRICES_AT, totalValue: 3 * priceOf(4151) });
    expect(await engines.bank(ID)).toBe(first); // asked again while the download runs: the same view

    // The download ends. The registry says so, which is what makes the Bank view ask again.
    emit.mockClear();
    deliverPrices({ 4151: { high: 1000, low: 500 } });
    await settle();
    expect(emit).toHaveBeenCalledExactlyOnceWith('data-status', expect.any(Array));
    expect(emit.mock.calls[0][1].find((entry) => entry.name === 'prices')).toMatchObject({ fetchedAt: now, error: null, stale: false });

    const second = await engines.bank(ID);
    expect(second).not.toBe(first);
    expect(second).toMatchObject({ pricesAt: now, totalValue: 3 * 750 });
  });
});

// ---------------------------------------------------------------------------------------------
// The boss list, the Slayer task and the setups. The datasets come from the real registry. Its
// definitions hand out values built from the fixtures of the Setup Advisor with the shared
// normalisers: the thirteen golden pages and the five gear pages of the Slayer fixtures as the
// gear tables, the slices of the item and the monster data, the task pages of the Slayer
// fixtures, and the Boss page, the ladder, the guides and the Combat Achievements whole.

const DAY_MS = 24 * 60 * 60 * 1000;
const DATA_AT = fx.FIXTURE_NOW - 60 * 60 * 1000;
const ALL_DATASETS = [
  'equipment', 'aliases', 'mapping', 'prices', 'item-index', 'gear-tables', 'monsters', 'boss-pages', 'money-making', 'combat-achievements',
  'slayer-tasks',
];
// What the boss list and the Slayer task are built from: everything but the prices, which only
// a setup shows.
const LIST_DATASETS = ALL_DATASETS.filter((name) => name !== 'prices');
// The twelfth dataset, which Getting there reads (plan D18).
const TRAVEL_PAGES = 'travel-pages';
const BOSS_COUNT = 71;
// The bosses whose strategy page is one of the gear pages: twelve on the golden pages (the
// Abyssal Sire among them, whose row of boss-keys.json names "Abyssal Sire/Strategies"), and the
// Alchemical Hydra and the Grotesque Guardians on those of the Slayer fixtures.
const GOLDEN_BOSSES = [
  'abyssal-sire', 'alchemical-hydra', 'chambers-of-xeric', 'dagannoth-prime', 'dagannoth-rex', 'dagannoth-supreme', 'doom-of-mokhaiotl',
  'grotesque-guardians', 'kril-tsutsaroth', 'sol-heredit', 'tzkal-zuk', 'vorkath', 'yama', 'zulrah',
];
// Those 14 bosses stand on 12 pages: the three Dagannoth Kings share one.
const GOLDEN_BOSS_PAGES = 12;
// The variants of those bosses, in the order of GOLDEN_BOSSES (the Sire's eight tables first):
// 8 + 2 + 20 + 3 × 7 + 5 + 6 + 5 + 6 + 5 + 3 + 14 + 9 = 104.
const BOSS_VARIANTS = 104;
// The general setups of the skills, one table each, which the app builds without a gear page: the self
// check builds them too. The skilling places have none here, for the fixtures hold their pages apart.
const GENERAL_SETUPS = 17;
const READINESS_FIELDS = [
  'bossKey', 'state', 'stateReason', 'tier', 'hard', 'soft', 'gear', 'supplies', 'experience', 'guide',
  'positives', 'blockers', 'cautions', 'unknowns',
];
const MODES = ['bank', 'recommended'];

const VORKATH = 'boss:vorkath';
const VORKATH_RANGED = 'Vorkath/Strategies#g0';
const VORKATH_MELEE = 'Vorkath/Strategies#g1';
const VORKATH_EXAMPLE = 'Vorkath/Strategies#l0';
const ZULRAH = 'boss:zulrah';
const ZULRAH_RANGED = 'Zulrah/Strategies#g1';
const ABYSSAL_WHIP = 4151;
const SHARK = 385;

// The activities of Slayer tasks, and tables of the wiki's general Slayer setup.
const TROLLS = 'slayer:trolls';
const TROLLS_MOUNTAIN = 'Slayer task/Trolls#g3';
const BLUE_DRAGONS = 'slayer:blue dragons';
const UNKNOWN_TASK = 'slayer:unknown';
const BASILISK_KNIGHT = 'monster:basilisk-knight';
const GENERIC_MELEE = 'Slayer training#g0';
const GENERIC_RANGED = 'Slayer training#g3';
const GENERIC_WILDERNESS = 'Slayer training#g4';
const GENERIC_PAGE = { title: 'Slayer training', role: 'generic', revid: null, checkedAt: fx.FIXTURE_NOW, stale: false };

// The functions the spies above wrap, for a test that lets one of them fail for one boss.
const realSetups = await vi.importActual('../../src/shared/setup/buildSetup.js');
const realInventory = await vi.importActual('../../src/shared/setup/inventory.js');
const realPages = await vi.importActual('../../src/shared/setup/page.js');

let fixtureValues = null;
// → { [datasetName]: value }: what a download of each of the eleven datasets would have stored.
function datasetValues() {
  fixtureValues ??= {
    equipment: fx.equipment(),
    aliases: fx.aliases(),
    mapping: fx.mapping(),
    prices: fx.prices(),
    'item-index': { rows: fx.itemRows(), stats: { raw: fx.rawItemRows().length, noId: 0, nonNumeric: 0 } },
    'gear-tables': {
      pages: Object.fromEntries([
        ...fx.GOLDEN.map((title) => [title, fx.pageEntry(title)]),
        ...fx.SLAYER_GOLDEN.map((title) => [title, fx.slayerPageEntry(title)]),
      ]),
      order: [...fx.gearTitles()],
    },
    monsters: { rows: fx.monsterRows(), categories: fx.slayerCategories(), attributesFrom: 'bucket' },
    'boss-pages': {
      boss: { revid: 1, timestamp: '2026-10-12T08:00:00Z', content: fx.bossWikitext() },
      ladder: { revid: 2, timestamp: '2026-10-12T08:00:00Z', content: fx.ladderWikitext() },
    },
    'money-making': Object.fromEntries(fx.rawMoneyMaking().map((row) => [row.page_name, Number(row.value)])),
    'combat-achievements': { tasks: fx.rawCombatAchievements().map(({ name, tier, monster }) => ({ name, tier, monster })) },
    // The 85 titles of the wiki's list, with the text of ten of the pages.
    'slayer-tasks': fx.slayerTasksValue(),
  };
  return fixtureValues;
}

// The real registry over those values, or over `values` where a test gives others. A dataset
// named in `without` cannot be downloaded and has no copy, as on a first start without a
// connection. The registry knows travel-pages as the app's does (datasetDefinitions); it has a
// copy only where `values` holds one, which datasetValues() does not. `loads`: loaders that
// replace those of the values, by dataset.
function registry(without, values = datasetValues(), loads = {}) {
  const clock = { now: DATA_AT };
  const held = Object.fromEntries(Object.entries(values).filter(([name]) => !without.includes(name)));
  // Every dataset of the values is known too: the progress datasets of the progress tests.
  const defs = Object.fromEntries([...new Set([...ALL_DATASETS, TRAVEL_PAGES, ...Object.keys(values)])].map((name) => [name, {
    ttlMs: name === TRAVEL_PAGES ? TRAVEL_PAGES_TTL_MS : DAY_MS,
    load: loads[name] ?? (async () => {
      if (!Object.hasOwn(held, name)) throw new Error(`Could not reach the wiki for ${name}`);
      return held[name];
    }),
  }]));
  const datasets = createDatasets({ http: {}, cache: { get: async () => null, set: async () => {} }, now: () => clock.now, defs });
  return {
    datasets,
    // A new download of one dataset: its value, or a new one, under a later fetch time.
    async renew(name, value = held[name]) {
      held[name] = value;
      clock.now += 60_000;
      await datasets.refresh(name);
    },
  };
}

const levels = (given) => Object.fromEntries(Object.entries(given).map(([skill, level]) => [skill, { level, xp: xpForLevel(level), rank: null }]));
// A Slayer section: a task (null for none), the boss of a boss task, and whatever else a test
// says of it (`more` replaces fields).
const slayerTask = (task, bossName = null, more = {}) => ({
  task, amount: task === null ? 0 : 100, initialAmount: task === null ? 0 : 150, location: null, points: 0, streak: 0, bossName, master: null, unlocks: null, autoKill: null, ...more,
});
// An account that holds one of the four fixture banks, and whatever else a test gives it.
const holding = (bankName, more = {}) => fx.accountWith({ bank: fx.bank(bankName), ...more });
// The account with the mid bank on a task, as the exporter hands the task over.
const onTask = (task, bossName = null, more = {}) => holding('mid', { slayer: slayerTask(task, bossName, more) });
// The same account with its Slayer section read from the RuneLite config instead.
const fromRunelite = (account) => ({ ...account, sections: { ...account.sections, slayer: { ...account.sections.slayer, source: 'runelite' } } });
// The account with one thing replaced: the value of a section, or another field of it.
const withSection = (account, name, change) => ({ ...account, sections: { ...account.sections, [name]: { ...account.sections[name], ...change } } });

// The same account after a kill, as the exporter of a logged-in player stores it five seconds
// later: more experience in three skills (no level is reached), one monster less to kill and,
// where `stack` names an item, one less of it in the inventory.
function afterKill(account, { stack = null } = {}) {
  const later = (section, value) => ({ ...section, value, at: section.at + 5000 });
  const skills = structuredClone(account.sections.skills.value);
  for (const skill of ['attack', 'strength', 'hitpoints']) skills[skill].xp += 300;
  const slayer = account.sections.slayer.value;
  const sections = { ...account.sections, skills: later(account.sections.skills, skills), slayer: later(account.sections.slayer, { ...slayer, amount: slayer.amount - 1 }) };
  if (stack !== null) {
    const items = account.sections.inventory.value.items.map((item) => (item.id === stack ? { ...item, qty: item.qty - 1 } : item));
    sections.inventory = later(account.sections.inventory, { items });
  }
  return { ...account, sections, revision: account.revision + 1, updatedAt: account.updatedAt + 5000 };
}

// The same account one sync cycle later, as the exporter of a logged-in player leaves it: the
// named sections stored again with equal values under a newer time, and a higher revision.
function resynced(account, names, later = 20_000) {
  const sections = { ...account.sections };
  for (const name of names) sections[name] = { ...sections[name], value: structuredClone(sections[name].value), at: sections[name].at + later };
  return { ...account, sections, revision: account.revision + 1, updatedAt: account.updatedAt + later };
}

// The same with the six gear pages of the Wilderness fixtures among the gear tables, so that the
// bosses fought in the Wilderness and the King Black Dragon have setups.
let wildernessFixtureValues = null;
function wildernessValues() {
  if (wildernessFixtureValues === null) {
    const values = datasetValues();
    const gear = values['gear-tables'];
    wildernessFixtureValues = {
      ...values,
      'gear-tables': {
        pages: { ...gear.pages, ...Object.fromEntries(fx.WILDERNESS_GOLDEN.map((title) => [title, fx.wildernessPageEntry(title)])) },
        order: [...gear.order, ...fx.WILDERNESS_GOLDEN],
      },
    };
  }
  return wildernessFixtureValues;
}

// Engines over the fixture datasets, for one account in a store. `without`: datasets that have
// no copy. `store`: another store than the stand-in, already holding the account. The settings
// are the defaults with the mode of `settings.mode` and whatever `settings.more` holds.
function world({ account = holding('mid'), without = [], mode = 'bank', tables = fx.tables(), store = fakeStore(account), values = datasetValues(), loads = {}, isUnlocked } = {}) {
  const { datasets, renew } = registry(without, values, loads);
  const settings = { mode, more: {}, get: () => ({ ...DEFAULT_SETTINGS, setupMode: settings.mode, ...settings.more }) };
  const yieldImpl = vi.fn(() => Promise.resolve());
  const engines = createEngines({ gate: openGate({ datasets }), store, settings, tables, yieldImpl, isUnlocked });
  return { engines, datasets, renew, store, settings, yieldImpl, id: account.id };
}

// The boss table with one row that cannot be read: building that boss throws.
function tablesWithFaulty(key) {
  const tables = fx.tables();
  const rows = tables.bossKeys.rows.map((row) => (row.key !== key ? row : Object.defineProperty({ ...row }, 'strategyPage', {
    enumerable: true,
    get() {
      throw new Error('planted fault');
    },
  })));
  return { ...tables, bossKeys: { ...tables.bossKeys, rows } };
}

// Sets the spies back to the functions they wrap, with nothing counted.
function resetSpies() {
  // Read the fixtures before the counting starts: data.js builds some of them with the
  // functions that are counted here.
  datasetValues();
  fx.tables();
  for (const spy of [buildCatalogue, buildReadiness, parsePage, summariseVariants, buildSetup, checkSetup, annotateInventory, buildTravelShared]) vi.mocked(spy).mockReset();
}

// How often the catalogue, a page, the summaries of a boss and a whole setup were built.
const built = () => ({
  catalogue: vi.mocked(buildCatalogue).mock.calls.length,
  pages: vi.mocked(parsePage).mock.calls.length,
  summaries: vi.mocked(summariseVariants).mock.calls.length,
  setups: vi.mocked(buildSetup).mock.calls.length,
});
// One cold list: the catalogue row by row, each boss page once, summaries for the bosses that have a setup.
const COLD_LIST = { catalogue: BOSS_COUNT, pages: GOLDEN_BOSS_PAGES, summaries: GOLDEN_BOSSES.length, setups: 0 };

const ask = (activityId, variantId = null, onTask = false) => ({ activityId, variantId, onTask });
// The same for a Slayer task with a monster picked from its list.
const askWith = (activityId, monster, variantId = null) => ({ activityId, variantId, onTask: false, monster });
const rowOf = (view, key) => view.rows.find((row) => row.key === key);
const codesOf = (reasons) => reasons.map((entry) => entry.code);
// The activities the summaries, or whole setups, were built for, in the order of the calls.
const activitiesOf = (spy) => vi.mocked(spy).mock.calls.map(([, call]) => call.activity.id);
// Every reason a row of the list holds, wherever it stands.
const reasonsOf = (row) => [
  row.stateReason,
  ...row.hard.map((item) => item.reason),
  ...(row.gear?.gaps ?? []),
  ...row.supplies,
  ...row.positives,
  ...row.blockers,
  ...row.cautions,
  ...row.unknowns,
];
const saysSupplyMissing = (row) => reasonsOf(row).some((entry) => entry.code === 'SUPPLY_MISSING');
// Every alternative of a Recommended setup.
const altsOf = (result) => Object.values(result.slots)
  .flatMap((slot) => slot.rows.flatMap((row) => row.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts))));
const sorted = (list) => [...list].sort();

describe('accountDataKey', () => {
  const synced = () => holding('mid', {
    skills: levels({ ranged: 80, defence: 75 }),
    quests: { 'Dragon Slayer II': 'FINISHED' },
    diaries: { Desert: { hard: true } },
    ca: { tiers: [{ name: 'Easy', completed: 3, total: 33 }] },
    slayer: slayerTask('Blue dragons'),
    inventory: [{ id: 385, qty: 4 }],
    manual: { unusable: [ABYSSAL_WHIP], variantChoice: { [VORKATH]: VORKATH_MELEE } },
  });
  it('follows the values, not the times', () => {
    const account = synced();
    const key = accountDataKey(account);

    expect(key).toMatch(/^[0-9a-f]{64}$/);
    // What a sync cycle changes while the player is logged in and nothing happens.
    for (const name of ['skills', 'quests', 'diaries', 'ca', 'slayer']) {
      expect(accountDataKey(resynced(account, [name])), name).toBe(key);
    }
    expect(accountDataKey(resynced(account, ['skills', 'quests', 'diaries', 'ca', 'slayer', 'inventory']))).toBe(key);
    expect(accountDataKey({ ...account, revision: 99, updatedAt: account.updatedAt + DAY_MS })).toBe(key);

    const bankItems = account.sections.bank.value.items;
    const differing = {
      'a skill level': withSection(account, 'skills', { value: levels({ ranged: 81, defence: 75 }) }),
      'a bank quantity': withSection(account, 'bank', { value: { items: bankItems.map((item, i) => (i === 0 ? { ...item, qty: item.qty + 1 } : item)) } }),
      'the marked items': { ...account, manual: { ...account.manual, unusable: [] } },
      'the chosen variant': { ...account, manual: { ...account.manual, variantChoice: { [VORKATH]: VORKATH_RANGED } } },
      "the bank's time": withSection(account, 'bank', { at: account.sections.bank.at + 1 }),
      "the bank's source": withSection(account, 'bank', { source: 'questhelper' }),
      'the Slayer task': withSection(account, 'slayer', { value: slayerTask('Zombies') }),
      'a quest': withSection(account, 'quests', { value: { 'Dragon Slayer II': 'IN_PROGRESS' } }),
      'the account': { ...account, id: 'rsn:iron tester' },
    };
    for (const [what, other] of Object.entries(differing)) expect(accountDataKey(other), what).not.toBe(key);
    expect(new Set(Object.values(differing).map(accountDataKey)).size).toBe(Object.keys(differing).length);
  });

  it('accountDataKey: new experience, a new amount, new points and a new streak give the same key; a new level, task, master, location or auto-kill flag another', () => {
    const account = synced();
    const key = accountDataKey(account);
    const skills = account.sections.skills.value;
    const slayer = account.sections.slayer.value;
    const task = (change) => withSection(account, 'slayer', { value: { ...slayer, ...change } });
    const skilled = (change) => withSection(account, 'skills', { value: Object.fromEntries(Object.entries(skills).map(([skill, entry]) => [skill, { ...entry, ...change(entry) }])) });

    // What a kill changes, and what a sync from another source words differently.
    const same = {
      'more experience': skilled((entry) => ({ xp: entry.xp + 500 })),
      'experience that is not known': skilled(() => ({ xp: null })),
      'a rank': skilled(() => ({ rank: 123456 })),
      'a lower amount': task({ amount: slayer.amount - 1 }),
      'another first amount': task({ initialAmount: 175 }),
      'new points': task({ points: 25 }),
      'a new streak': task({ streak: 3 }),
      'the unlocks': task({ unlocks: { superiorCreatures: true } }),
      'the task in another spelling': task({ task: ' blue  DRAGONS' }),
      // The exporter can leave the boss of an earlier boss task in its file.
      'a boss name beside the task': task({ bossName: 'Zulrah' }),
    };
    for (const [what, other] of Object.entries(same)) expect(accountDataKey(other), what).toBe(key);

    const differing = {
      'a level': withSection(account, 'skills', { value: { ...skills, ranged: { ...skills.ranged, level: 81 } } }),
      'a skill more': withSection(account, 'skills', { value: { ...skills, ...levels({ slayer: 70 }) } }),
      'the task': task({ task: 'Zombies' }),
      'the master': task({ master: 'Krystilia' }),
      'the location': task({ location: 'Taverley Dungeon' }),
      'an auto-kill flag': task({ autoKill: { desertLizards: false, gargoyles: true, rockslugs: false, zygomites: false } }),
      'no task': task({ task: null, amount: 0 }),
      'a boss task without its boss': task({ task: 'Boss' }),
      'a boss task': task({ task: 'Boss', bossName: 'Zulrah' }),
      'an inventory stack': withSection(account, 'inventory', { value: { items: [{ id: 385, qty: 3 }] } }),
    };
    for (const [what, other] of Object.entries(differing)) expect(accountDataKey(other), what).not.toBe(key);
    expect(new Set(Object.values(differing).map(accountDataKey)).size).toBe(Object.keys(differing).length);

    // A name that was left beside an amount of 0 is no task, whatever stands next to it.
    const none = accountDataKey(task({ task: null, amount: 0 }));
    expect(accountDataKey(task({ amount: 0 }))).toBe(none);
    expect(accountDataKey(task({ amount: 0, master: 'Krystilia', location: 'Taverley Dungeon', bossName: 'Zulrah' }))).toBe(none);
    // The boss of the exporter's boss task is the task; RuneLite names it as the task itself.
    expect(accountDataKey(task({ task: 'Boss', bossName: 'Vorkath' }))).not.toBe(accountDataKey(task({ task: 'Boss', bossName: 'Zulrah' })));
    // No section is not "no task".
    const { slayer: dropped, ...others } = account.sections;
    expect(dropped.value).toBe(slayer);
    expect(accountDataKey({ ...account, sections: others })).not.toBe(none);
    // Skills that are not synced are not skills without a level.
    const { skills: noSkills, ...unskilled } = account.sections;
    expect(noSkills.value).toBe(skills);
    expect(accountDataKey({ ...account, sections: unskilled })).not.toBe(accountDataKey(skilled(() => ({ level: null }))));
  });

  it('is the same for a value whose keys come in another order', () => {
    const account = synced();
    const skills = account.sections.skills.value;
    const reversed = Object.fromEntries(Object.entries(skills).reverse().map(([skill, { level, xp, rank }]) => [skill, { rank, xp, level }]));

    expect(Object.keys(reversed)).not.toEqual(Object.keys(skills));
    expect(accountDataKey(withSection(account, 'skills', { value: reversed }))).toBe(accountDataKey(account));
  });

  it('tells a missing section from an empty one', () => {
    const none = fx.accountWith({});
    const empty = fx.accountWith({ bank: [] });

    expect(accountDataKey(none)).not.toBe(accountDataKey(empty));
    expect(accountDataKey(none)).toBe(accountDataKey(fx.accountWith({})));
  });

  it('answers for anything, also for what is no account', () => {
    expect(accountDataKey(null)).toMatch(/^[0-9a-f]{64}$/);
    expect(accountDataKey(undefined)).toBe(accountDataKey(null));
    expect(accountDataKey({ id: 'rsn:bare' })).not.toBe(accountDataKey(null));
  });
});

describe('engines', () => {
  beforeEach(resetSpies);

  it('bosses() lists all 71 bosses', async () => {
    const account = holding('mid');
    const { engines, id } = world({ account });

    const view = await engines.bosses(id);

    expect(Object.keys(view)).toEqual(['accountId', 'noPrices', 'mode', 'bank', 'missing', 'dataAt', 'rows', 'errors']);
    expect(view).toMatchObject({ accountId: id, mode: 'bank', missing: [], errors: 0 });
    expect(view.bank).toEqual({ known: true, at: account.sections.bank.at, source: 'exporter' });
    expect(view.dataAt).toEqual(Object.fromEntries(LIST_DATASETS.map((name) => [name, DATA_AT])));
    expect(view.rows).toHaveLength(BOSS_COUNT);
    expect(sorted(view.rows.map((row) => row.key))).toEqual(sorted(fx.tables().bossKeys.rows.map((row) => row.key)));
    expect(sorted(view.rows.filter((row) => row.hasSetup).map((row) => row.key))).toEqual(GOLDEN_BOSSES);
    expect(view.rows).toEqual(sortReadiness(view.rows));

    for (const row of view.rows) {
      expect(Object.keys(row), row.key).toEqual([...READINESS_FIELDS, 'key', 'name', 'image', 'wikiPage', 'strategyPage', 'activityId', 'hasSetup', 'wilderness', 'onTask']);
      expect(row, row.key).toMatchObject({ bossKey: row.key, activityId: `boss:${row.key}` });
      // The form in which the IPC channels take the id of an activity.
      expect(row.activityId, row.key).toMatch(/^boss:[a-z0-9-]{1,80}$/);
    }
    expect(rowOf(view, 'vorkath')).toMatchObject({ name: 'Vorkath', wikiPage: 'Vorkath', strategyPage: 'Vorkath/Strategies', tier: 'Elite', hasSetup: true });
    // The picture of the page Boss, or the one the table gives; for a raid, which the page lists by
    // its rooms, the table gives a representative encounter model (Verzik Vitur for the Theatre).
    expect(rowOf(view, 'vorkath').image).toBe('Vorkath.png');
    expect(rowOf(view, 'vetion').image).toBe("Vet'ion.png");
    expect(rowOf(view, 'theatre-of-blood').image).toBe('Verzik Vitur.png');
    expect(rowOf(view, 'vorkath').gear).toMatchObject({ variantId: VORKATH_RANGED, variant: 'Ranged' });
    // The wiki has no gear table for Bryophyta.
    expect(rowOf(view, 'bryophyta')).toMatchObject({ name: 'Bryophyta', hasSetup: false, gear: null, supplies: [] });
  });

  it("engines: the rows of Vet'ion and the King Black Dragon carry their zones and levels, Zulrah's null", async () => {
    const { engines, id } = world({ account: holding('mid') });

    const view = await engines.bosses(id);

    expect(rowOf(view, 'vetion').wilderness).toEqual({ zone: 'in', minLevel: 35, maxLevel: 40 });
    expect(rowOf(view, 'king-black-dragon').wilderness).toEqual({ zone: 'approach', minLevel: 42, maxLevel: 42 });
    expect(rowOf(view, 'chaos-elemental').wilderness).toEqual({ zone: 'in', minLevel: 50, maxLevel: null });
    expect(rowOf(view, 'zulrah').wilderness).toBeNull();
    // Ten rows in, one through, as the table has them; the row carries no source and no figure.
    const zoned = view.rows.filter((row) => row.wilderness !== null);
    expect(zoned.map((row) => row.wilderness.zone).sort()).toEqual([...Array(1).fill('approach'), ...Array(10).fill('in')]);
    expect(sorted(zoned.map((row) => row.key))).toEqual(sorted(fx.tables().bossKeys.rows.filter((row) => row.wilderness !== null).map((row) => row.key)));
    for (const row of zoned) expect(Object.keys(row.wilderness), row.key).toEqual(['zone', 'minLevel', 'maxLevel']);
  });

  it('bosses(), setup() and selfCheck() know no account the store does not hold', async () => {
    const { engines, datasets } = world();
    const asked = vi.spyOn(datasets, 'get');

    expect(await engines.bosses('rsn:nobody')).toBeNull();
    expect(await engines.setup('rsn:nobody', ask(VORKATH))).toBeNull();
    expect(await engines.chooseVariant('rsn:nobody', VORKATH, VORKATH_MELEE)).toBe(false);
    // Never an empty list: that would say every setup of the account is sound.
    expect(await engines.selfCheck('rsn:nobody')).toEqual(['the account is not in the store']);
    expect(asked).not.toHaveBeenCalled();
    expect(built()).toEqual({ catalogue: 0, pages: 0, summaries: 0, setups: 0 });
  });

  it('bosses() yields between bosses', async () => {
    const { engines, id, yieldImpl } = world();

    await engines.bosses(id);

    // Once after every boss while the catalogue is built, and again while the rows are.
    expect(yieldImpl.mock.calls.length).toBeGreaterThanOrEqual(2 * BOSS_COUNT);

    // A list that is at hand is handed over at once.
    yieldImpl.mockClear();
    await engines.bosses(id);
    expect(yieldImpl).not.toHaveBeenCalled();
  });

  it('yields to the event loop by itself when it is given no yieldImpl', async () => {
    const account = holding('mid');
    const turns = vi.spyOn(globalThis, 'setImmediate');
    const engines = createEngines({
      gate: openGate(registry([])),
      store: fakeStore(account),
      settings: { get: () => ({ ...DEFAULT_SETTINGS }) },
      tables: fx.tables(),
    });

    expect((await engines.bosses(account.id)).rows).toHaveLength(BOSS_COUNT);
    expect(turns.mock.calls.length).toBeGreaterThanOrEqual(BOSS_COUNT);
  });

  it('a second call with the same data rebuilds nothing', async () => {
    const { engines, id } = world();

    const first = await engines.bosses(id);
    expect(built()).toEqual(COLD_LIST);

    expect(await engines.bosses(id)).toBe(first);
    expect(built()).toEqual(COLD_LIST);
  });

  it('a new account revision with the same data rebuilds nothing', async () => {
    const account = holding('mid', {
      skills: levels({ ranged: 80, defence: 75 }),
      quests: { 'Dragon Slayer II': 'FINISHED' },
      slayer: slayerTask('Blue dragons'),
    });
    const { engines, store, id } = world({ account });
    const first = await engines.bosses(id);

    // What a sync cycle of a logged-in player does, every 20 seconds.
    const later = resynced(account, ['skills', 'quests', 'slayer']);
    store.byId.set(id, later);

    expect(later.revision).toBeGreaterThan(account.revision);
    expect(later.sections.skills.value).not.toBe(account.sections.skills.value);
    expect(await engines.bosses(id)).toBe(first);
    // The account is on a task: what the task is was read once, from its task page and the
    // wiki's general Slayer page.
    const onTaskList = { ...COLD_LIST, pages: GOLDEN_BOSS_PAGES + 2 };
    expect(built()).toEqual(onTaskList);
    expect(vi.mocked(parsePage).mock.calls.map(([page]) => page.title).slice(GOLDEN_BOSS_PAGES)).toEqual(['Slayer task/Blue dragons', 'Slayer training']);
    // The setup of that account comes from the same build.
    await engines.setup(id, ask(VORKATH));
    expect(built()).toEqual({ ...onTaskList, setups: 1 });
  });

  it('a setup carries the ids worn and in the inventory, for the live-gear glow', async () => {
    const account = holding('mid', { inventory: [{ id: 385, qty: 4 }], equipment: [{ id: 4151, qty: 1 }] });
    const { engines, settings } = world({ account });

    const on = await engines.setup(account.id, ask(VORKATH));
    expect([...on.liveIds].sort((a, b) => a - b)).toEqual([385, 4151]);

    // The ids are read fresh each call, so turning the glow off empties them without a rebuild.
    settings.more = { liveGear: false };
    const off = await engines.setup(account.id, ask(VORKATH));
    expect(off.liveIds).toEqual([]);
  });

  it('a change of data keeps the catalogue and redoes the readiness', async () => {
    const account = holding('mid');
    const { engines, store, id } = world({ account });
    const first = await engines.bosses(id);

    // A new bank quantity.
    const items = account.sections.bank.value.items.map((item, i) => (i === 0 ? { ...item, qty: item.qty + 1 } : item));
    store.byId.set(id, { ...account, sections: { ...account.sections, bank: { ...account.sections.bank, value: { items } } }, revision: 2 });
    const second = await engines.bosses(id);

    expect(second).not.toBe(first);
    expect(second.rows).toHaveLength(BOSS_COUNT);
    expect(built()).toEqual({ ...COLD_LIST, summaries: 2 * GOLDEN_BOSSES.length });
  });

  it('keeps one account at a time and never serves one account the list of another', async () => {
    const main = holding('mid');
    const iron = { ...holding('early'), id: 'rsn:iron tester', rsn: 'Iron Tester' };
    const { engines } = world({ store: fakeStore(main, iron) });

    const mainView = await engines.bosses(main.id);
    const ironView = await engines.bosses(iron.id);

    expect(mainView.accountId).toBe(main.id);
    expect(ironView.accountId).toBe(iron.id);
    expect(rowOf(ironView, 'vorkath').gear).not.toEqual(rowOf(mainView, 'vorkath').gear);
    // The catalogue is the same for both; the rows are built for each.
    expect(built()).toEqual({ ...COLD_LIST, summaries: 2 * GOLDEN_BOSSES.length });
  });

  it('calls made at the same time share one build', async () => {
    const { engines, id } = world();

    const [list, view, lines] = await Promise.all([
      engines.bosses(id),
      engines.setup(id, ask(VORKATH)),
      engines.selfCheck(id),
      engines.warm(),
    ]);

    expect(list.rows).toHaveLength(BOSS_COUNT);
    expect(view.result.activityId).toBe(VORKATH);
    expect(lines).toEqual([]);
    // One catalogue (a call for each of its 71 rows) and one set of summaries, not four.
    expect(built()).toMatchObject({ catalogue: BOSS_COUNT, pages: GOLDEN_BOSS_PAGES, summaries: GOLDEN_BOSSES.length + GENERAL_SETUPS });
    expect(await engines.bosses(id)).toBe(list);
  });

  it('a new dataset copy rebuilds the catalogue', async () => {
    const { engines, id, renew } = world();
    const first = await engines.bosses(id);

    await renew('gear-tables');
    const second = await engines.bosses(id);

    expect(second).not.toBe(first);
    expect(second.dataAt['gear-tables']).toBeGreaterThan(first.dataAt['gear-tables']);
    expect(second.rows).toEqual(first.rows);
    expect(built()).toEqual({ catalogue: 2 * BOSS_COUNT, pages: 2 * GOLDEN_BOSS_PAGES, summaries: 2 * GOLDEN_BOSSES.length, setups: 0 });
  });

  it('a new item index rebuilds the catalogue without parsing the pages again', async () => {
    const { engines, id, renew } = world();
    await engines.bosses(id);

    await renew('item-index');
    await engines.bosses(id);

    expect(built()).toEqual({ catalogue: 2 * BOSS_COUNT, pages: GOLDEN_BOSS_PAGES, summaries: 2 * GOLDEN_BOSSES.length, setups: 0 });
  });

  it('new prices rebuild neither', async () => {
    const { engines, id, renew } = world();
    const first = await engines.bosses(id);

    await renew('prices');

    expect(await engines.bosses(id)).toBe(first);
    expect(built()).toEqual(COLD_LIST);
  });

  it('new prices rebuild the setup that shows them', async () => {
    const { engines, id, renew } = world({ mode: 'recommended' });
    const first = await engines.setup(id, ask(VORKATH));

    await renew('prices', { ...datasetValues().prices });
    const second = await engines.setup(id, ask(VORKATH));

    expect(second.result).not.toBe(first.result);
    expect(second.result).toEqual(first.result);
    // The setup of one boss needs the summaries of that boss alone, and they are kept.
    expect(built()).toEqual({ ...COLD_LIST, summaries: 1, setups: 2 });
  });

  it('bosses() never builds a full setup', async () => {
    const { engines, id } = world();

    await engines.bosses(id);

    expect(buildSetup).not.toHaveBeenCalled();
  });

  it('bosses() gives the mode of the settings and builds nothing again when it changes', async () => {
    const { engines, id, settings } = world();
    const inBankMode = await engines.bosses(id);

    settings.mode = 'recommended';
    const recommended = await engines.bosses(id);

    expect(inBankMode.mode).toBe('bank');
    expect(recommended.mode).toBe('recommended');
    expect(recommended.rows).toBe(inBankMode.rows);
    expect(await engines.bosses(id)).toBe(recommended);
    expect(built()).toEqual(COLD_LIST);
  });

  it('setup() builds the one setup that was asked for, once', async () => {
    const { engines, id } = world();

    const first = await engines.setup(id, ask(VORKATH));
    const second = await engines.setup(id, ask(VORKATH));

    expect(buildSetup).toHaveBeenCalledTimes(1);
    expect(second.result).toBe(first.result);
    expect(second).toEqual(first);

    expect(Object.keys(first)).toEqual(['accountId', 'noPrices', 'activity', 'mode', 'variants', 'chosen', 'result', 'extras', 'taskSwitch', 'unusable', 'missing', 'prayer', 'pouchNote', 'magicUsage', 'liveIds']);
    expect(first).toMatchObject({ accountId: id, mode: 'bank', extras: [], unusable: [], missing: [] });
    expect(first.activity).toEqual({
      id: VORKATH,
      kind: 'boss',
      title: 'Vorkath',
      pages: [{ title: 'Vorkath/Strategies', role: 'strategy', revid: null, checkedAt: fx.FIXTURE_NOW, stale: false }],
    });
    expect(first.variants.map((variant) => variant.id)).toEqual([VORKATH_RANGED, VORKATH_MELEE, VORKATH_EXAMPLE]);
    expect(first.chosen).toEqual({ variantId: VORKATH_RANGED, by: 'default' });
    expect(first.result).toMatchObject({ activityId: VORKATH, variantId: VORKATH_RANGED, mode: 'bank', blockers: [] });
    expect(first.result.slots.weapon.pick).toMatchObject({ name: 'Rune crossbow' });

    // The list and the setup come from one build of the account.
    await engines.bosses(id);
    expect(built()).toEqual({ ...COLD_LIST, setups: 1 });
  });

  it('setup() rejects when the setup cannot be built, and tries again the next time', async () => {
    const { engines, id } = world();
    vi.mocked(buildSetup).mockImplementationOnce(() => {
      throw new Error('planted fault');
    });

    await expect(engines.setup(id, ask(VORKATH))).rejects.toThrow('planted fault');

    expect((await engines.setup(id, ask(VORKATH))).result.variantId).toBe(VORKATH_RANGED);
    expect(buildSetup).toHaveBeenCalledTimes(2);
  });

  it("setup() wears what the wiki's other lists place above a lower row of the list", async () => {
    // The list for a bow at the Abyssal Sire is Necklace of rupture, Amulet of fury, Amulet of glory. Eleven
    // of the lists in the fixtures name the Necklace of anguish and the fury, and all place the first higher.
    const { engines, id } = world({ account: fx.accountWith({ bank: [...fx.bank('mid'), { id: 19547, qty: 1 }] }) });
    const { pick, reason } = (await engines.setup(id, ask('boss:abyssal-sire', 'Abyssal Sire/Strategies#g2'))).result.slots.neck;
    expect(pick).toMatchObject({ name: 'Necklace of anguish', above: { name: 'Amulet of fury', row: 2 } });
    expect(reason).toMatchObject({ code: 'WIKI_ABOVE', params: { other: 'Amulet of fury', row: 2, lists: 11, shared: 11 } });
    expect(await engines.selfCheck(id)).toEqual([]);
  });

  it('setup() uses the mode of the settings', async () => {
    const { engines, id, settings } = world();
    const inBankMode = await engines.setup(id, ask(VORKATH));

    settings.mode = 'recommended';
    const recommended = await engines.setup(id, ask(VORKATH));

    expect(inBankMode).toMatchObject({ mode: 'bank', result: { mode: 'bank' } });
    expect(recommended).toMatchObject({ mode: 'recommended', result: { mode: 'recommended', variantId: VORKATH_RANGED } });
    expect(inBankMode.result.slots.weapon).toHaveProperty('pick');
    expect(recommended.result.slots.weapon).toHaveProperty('rows');
    expect(recommended.variants).toBe(inBankMode.variants);

    // Each mode is built once.
    settings.mode = 'bank';
    expect((await engines.setup(id, ask(VORKATH))).result).toBe(inBankMode.result);
    expect(buildSetup).toHaveBeenCalledTimes(2);
  });

  it('setup() takes the stored variant choice, and the default when the choice names no variant', async () => {
    const chose = holding('mid', { manual: { variantChoice: { [VORKATH]: VORKATH_MELEE } } });
    const choseGone = holding('mid', { manual: { variantChoice: { [VORKATH]: 'Vorkath/Strategies#g9' } } });

    const stored = await world({ account: chose }).engines.setup(chose.id, ask(VORKATH));
    const fallen = await world({ account: choseGone }).engines.setup(choseGone.id, ask(VORKATH));

    expect(stored.chosen).toEqual({ variantId: VORKATH_MELEE, by: 'user' });
    expect(stored.result).toMatchObject({ variantId: VORKATH_MELEE, variantReason: reason('VARIANT_USER') });
    // The strip still marks the variant that would open without a choice.
    expect(stored.variants.find((variant) => variant.isDefault).id).toBe(VORKATH_RANGED);
    expect(fallen.chosen).toEqual({ variantId: VORKATH_RANGED, by: 'default' });
    expect(fallen.result).toMatchObject({ variantId: VORKATH_RANGED, variantReason: { code: 'VARIANT_DEFAULT' } });
  });

  it('setup() says how the variant was chosen', async () => {
    const { engines, id } = world();

    const byDefault = await engines.setup(id, ask(VORKATH));
    expect(byDefault.chosen).toEqual({ variantId: VORKATH_RANGED, by: 'default' });
    expect(byDefault.result.variantReason).toMatchObject({ code: 'VARIANT_DEFAULT' });
    // The default, asked for by its id, is still the default.
    expect((await engines.setup(id, ask(VORKATH, VORKATH_RANGED))).chosen).toEqual({ variantId: VORKATH_RANGED, by: 'default' });

    expect(await engines.chooseVariant(id, VORKATH, VORKATH_MELEE)).toBe(true);
    const byUser = await engines.setup(id, ask(VORKATH));
    expect(byUser.chosen).toEqual({ variantId: VORKATH_MELEE, by: 'user' });
    expect(byUser.result.variantReason).toEqual(reason('VARIANT_USER'));
    expect((await engines.setup(id, ask(VORKATH, VORKATH_MELEE))).chosen).toEqual({ variantId: VORKATH_MELEE, by: 'user' });

    // Neither the stored choice nor the default: nothing says why it is shown.
    const asked = await engines.setup(id, ask(VORKATH, VORKATH_EXAMPLE));
    expect(asked.chosen).toEqual({ variantId: VORKATH_EXAMPLE, by: 'asked' });
    expect(asked.result).toMatchObject({ variantId: VORKATH_EXAMPLE, variantReason: null });

    // The default while another variant is the stored choice: it is not the one shown first.
    const defaultAsked = await engines.setup(id, ask(VORKATH, VORKATH_RANGED));
    expect(defaultAsked.chosen).toEqual({ variantId: VORKATH_RANGED, by: 'default' });
    expect(defaultAsked.result.variantReason).toBeNull();

    // A variant id the activity does not have is no request for a variant.
    expect((await engines.setup(id, ask(VORKATH, 'Vorkath/Strategies#g9'))).chosen).toEqual({ variantId: VORKATH_MELEE, by: 'user' });
  });

  it('setup() with onTask true includes the Slayer helmet', async () => {
    const { engines, id } = world({ account: holding('mid', { slayer: slayerTask(null) }) });

    const off = await engines.setup(id, ask('boss:zulrah', ZULRAH_RANGED, false));
    const on = await engines.setup(id, ask('boss:zulrah', ZULRAH_RANGED, true));

    expect(off.result.context).toMatchObject({ onTask: false, taskName: null });
    expect(off.result.slots.head.pick?.name).not.toBe('Slayer helmet (i)');
    expect(off.result.slots.head.skipped[0].reason).toEqual(reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet (i)', state: 'none' }));
    expect(on.result.context).toMatchObject({ onTask: true, taskName: 'Zulrah' });
    expect(on.result.slots.head.pick).toMatchObject({ name: 'Slayer helmet (i)', wikiRow: 1, wikiTier: 1 });
    expect(on.result.notes).toContainEqual(reason('ON_TASK', { task: 'Zulrah' }));

    // The variant strip is that of the task as well: its figures are those of the setup shown.
    const ranged = (view) => view.variants.find((variant) => variant.id === ZULRAH_RANGED);
    expect(ranged(on).coverage).toBeGreaterThan(ranged(off).coverage);
    expect(off.variants).toEqual(realSetups.summariseVariants(vi.mocked(buildSetup).mock.calls[0][0], vi.mocked(buildSetup).mock.calls[0][1]));
    expect(on.variants).toEqual(realSetups.summariseVariants(vi.mocked(buildSetup).mock.calls[1][0], vi.mocked(buildSetup).mock.calls[1][1]));
    // The list does not know the switch: it is the list of the account's own task.
    expect(rowOf(await engines.bosses(id), 'zulrah').gear.coverage).toBe(off.variants.find((variant) => variant.isDefault).coverage);
  });

  it('setup() keeps the account\'s own task when it is on one for the boss', async () => {
    const { engines, id } = world({ account: holding('mid', { slayer: slayerTask('Blue dragons') }) });

    const own = await engines.setup(id, ask(VORKATH, VORKATH_MELEE, false));
    const switched = await engines.setup(id, ask(VORKATH, VORKATH_MELEE, true));

    // The task was matched through a Slayer category, which the switch would not know.
    expect(own.result.context).toMatchObject({ onTask: true, taskName: 'Blue Dragons' });
    expect(vi.mocked(buildSetup).mock.calls[0][1].taskCtx).toEqual({ onTask: true, taskName: 'Blue Dragons', category: 'Blue Dragons' });
    expect(switched.result).toBe(own.result);
    expect(buildSetup).toHaveBeenCalledTimes(1);
  });

  // The task context the list built a boss with: what bossOnTask() answered for it.
  const taskCtxOf = (activityId) => vi.mocked(summariseVariants).mock.calls.find(([, call]) => call.activity.id === activityId)[1].taskCtx;

  it('engines: the boss list judges a boss on task when the task reaches it through an alias', async () => {
    // A row the alias table does not have, typed for this test: "frost wyrms" are Blue Dragons.
    const shipped = fx.tables();
    const row = { task: 'frost wyrms', category: 'Blue Dragons', basis: 'monsterCategory', source: 'https://oldschool.runescape.wiki/w/Test_page' };
    const doctored = { ...shipped, slayerTaskAliases: { ...shipped.slayerTaskAliases, categories: [...shipped.slayerTaskAliases.categories, row] } };
    const frostWyrms = () => holding('mid', { slayer: slayerTask('Frost wyrms') });

    const aliased = world({ account: frostWyrms(), tables: doctored });
    const viaAlias = rowOf(await aliased.engines.bosses(aliased.id), 'vorkath');
    expect(taskCtxOf(VORKATH)).toEqual({ onTask: true, taskName: 'Blue Dragons', category: 'Blue Dragons' });
    // A boss whose rows carry no such category is on another task, under the name the account holds.
    expect(taskCtxOf('boss:zulrah')).toEqual({ onTask: false, taskName: 'Frost wyrms', category: null });
    // The setup behind the row wears what only works on task: the "Melee" table lists the
    // helmet in its first row.
    const onTask = await aliased.engines.setup(aliased.id, ask(VORKATH, VORKATH_MELEE));
    expect(onTask.result.context).toMatchObject({ onTask: true, taskName: 'Blue Dragons' });
    expect(onTask.result.slots.head.pick).toMatchObject({ name: 'Slayer helmet (i)', wikiRow: 1 });

    // The row is the one of an account whose task is named Blue dragons.
    vi.mocked(summariseVariants).mockClear();
    const named = world({ account: holding('mid', { slayer: slayerTask('Blue dragons') }) });
    expect(viaAlias).toEqual(rowOf(await named.engines.bosses(named.id), 'vorkath'));

    // With the shipped table the name matches nothing, and the helmet is passed over.
    vi.mocked(summariseVariants).mockClear();
    const plain = world({ account: frostWyrms() });
    await plain.engines.bosses(plain.id);
    expect(taskCtxOf(VORKATH)).toEqual({ onTask: false, taskName: 'Frost wyrms', category: null });
    const offTask = await plain.engines.setup(plain.id, ask(VORKATH, VORKATH_MELEE));
    expect(offTask.result.context).toMatchObject({ onTask: false, taskName: 'Frost wyrms' });
    expect(offTask.result.slots.head.pick?.name).not.toBe('Slayer helmet (i)');
    expect(offTask.result.slots.head.skipped.map((entry) => entry.ref.wikiName)).toContain('Slayer helmet (i)');
    const melee = (view) => view.variants.find((variant) => variant.id === VORKATH_MELEE);
    // The strip of variants counts the helmet as well: the same table fits the bank better on task.
    expect(melee(onTask).coverage).toBeGreaterThan(melee(offTask).coverage);
  });

  it('engines: the shipped alias table and the boss table reach the task of every boss', async () => {
    // "Kalphites" is the game's name of the category Kalphite; no boss of the fixtures with a
    // setup carries it, so every boss built here is on another task, under the game's name.
    const kalphites = world({ account: holding('mid', { slayer: slayerTask('Kalphites') }) });
    await kalphites.engines.bosses(kalphites.id);
    expect(taskCtxOf(VORKATH)).toEqual({ onTask: false, taskName: 'Kalphites', category: null });

    // The exporter's boss task and RuneLite's are one task.
    for (const section of [slayerTask('Boss', 'Dagannoth Kings'), slayerTask('Dagannoth Kings')]) {
      vi.mocked(summariseVariants).mockClear();
      const kings = world({ account: holding('mid', { slayer: section }) });
      await kings.engines.bosses(kings.id);
      for (const key of ['dagannoth-prime', 'dagannoth-rex', 'dagannoth-supreme']) {
        expect(taskCtxOf(`boss:${key}`), key).toMatchObject({ onTask: true, category: null });
      }
      expect(taskCtxOf(VORKATH)).toEqual({ onTask: false, taskName: 'Dagannoth Kings', category: null });
    }
  });

  it('engines: a boss name beside another task does not put that boss on task', async () => {
    // The exporter can leave the boss of an earlier boss task in its file.
    const { engines, id } = world({ account: holding('mid', { slayer: slayerTask('Blue dragons', 'Zulrah') }) });

    await engines.bosses(id);

    expect(taskCtxOf('boss:zulrah')).toEqual({ onTask: false, taskName: 'Blue dragons', category: null });
    expect(taskCtxOf(VORKATH)).toEqual({ onTask: true, taskName: 'Blue Dragons', category: 'Blue Dragons' });
  });

  it('engines: without monsters a boss task still counts, and any other task is not known for a boss', async () => {
    const bossTask = world({ account: holding('mid', { slayer: slayerTask('Boss', 'Vorkath') }), without: ['monsters'] });
    await bossTask.engines.bosses(bossTask.id);
    expect(taskCtxOf(VORKATH)).toEqual({ onTask: true, taskName: 'Vorkath', category: null });
    expect(taskCtxOf('boss:zulrah')).toEqual({ onTask: false, taskName: 'Vorkath', category: null });

    // Whether "Blue dragons" is a category of Vorkath's rows cannot be told: it is not "another task".
    vi.mocked(summariseVariants).mockClear();
    const other = world({ account: holding('mid', { slayer: slayerTask('Blue dragons') }), without: ['monsters'] });
    const view = await other.engines.bosses(other.id);
    expect(view.missing).toEqual(['monsters']);
    expect(taskCtxOf(VORKATH)).toEqual({ onTask: 'unknown', taskName: null, category: null });
    expect(taskCtxOf('boss:zulrah')).toEqual({ onTask: 'unknown', taskName: null, category: null });
    expect(view.errors).toBe(0);
  });

  it('engines: the boss list names a missing required item among the cautions of its boss', async () => {
    // Vorkath's rows carry the category Blue Dragons, so the dragonfire row of the required
    // items applies to the boss. The edge bank holds no shield against it and no antifire potion.
    const dragonfire = reason('MISSING_REQUIRED', {
      against: 'dragonfire',
      anyOf: ['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield'],
      strength: 'recommended',
      immunity: ['dragonfire immunity'], withShield: ['an antifire potion'],
    });
    const { engines, id } = world({ account: holding('edge') });

    const row = rowOf(await engines.bosses(id), 'vorkath');
    expect(row.cautions).toContainEqual(dragonfire);
    expect(row.blockers).not.toContainEqual(dragonfire);
    // The setup behind the row says the same, among its blockers and in the strip of its variants.
    const view = await engines.setup(id, ask(VORKATH, row.gear.variantId));
    expect(view.result.blockers).toEqual([dragonfire]);
    for (const summary of view.variants) expect(summary.missingRequired, summary.id).toEqual([dragonfire]);
    expect(await engines.selfCheck(id)).toEqual([]);

    // The mid bank holds an Anti-dragon shield: nothing is missing, and the setup wears it.
    const mid = world({ account: holding('mid') });
    const sound = rowOf(await mid.engines.bosses(mid.id), 'vorkath');
    expect(sound.cautions.map((entry) => entry.code)).not.toContain('MISSING_REQUIRED');
    const melee = await mid.engines.setup(mid.id, ask(VORKATH, VORKATH_MELEE));
    expect(melee.result.blockers).toEqual([]);
    expect(melee.result.slots.shield).toMatchObject({
      pick: { name: 'Anti-dragon shield', wikiRow: null },
      reason: reason('REQUIRED', { against: 'dragonfire', strength: 'recommended' }),
    });
    expect(await mid.engines.selfCheck(mid.id)).toEqual([]);

    // A table that is missing reads as a table without rows: nothing is asked for.
    const { slayerRequiredItems, ...others } = fx.tables();
    expect(slayerRequiredItems.rows).toHaveLength(30);
    const bare = world({ account: holding('edge'), tables: others });
    expect(rowOf(await bare.engines.bosses(bare.id), 'vorkath').cautions.map((entry) => entry.code)).not.toContain('MISSING_REQUIRED');
    expect((await bare.engines.setup(bare.id, ask(VORKATH, VORKATH_MELEE))).result.blockers).toEqual([]);
  });

  it('setup() for a boss without activity answers result null', async () => {
    const { engines, id } = world({ account: holding('mid', { manual: { unusable: [ABYSSAL_WHIP] } }) });

    const view = await engines.setup(id, ask('boss:bryophyta'));

    expect(view).toEqual({
      accountId: id,
      noPrices: null,
      activity: { id: 'boss:bryophyta', kind: 'boss', title: 'Bryophyta', pages: [] },
      mode: 'bank',
      variants: [],
      chosen: null,
      result: null,
      extras: [],
      taskSwitch: false,
      unusable: [ABYSSAL_WHIP],
      missing: [],
      // What to pray stands without a setup too: the table's row for Bryophyta.
      prayer: expect.objectContaining({ parts: [expect.objectContaining({ from: 'wiki', source: 'Bryophyta' })] }),
      // Bryophyta has no curated rune-pouch note.
      pouchNote: null,
      // Bryophyta has no magic-usage data either.
      magicUsage: null,
      // The account's live ids stand without a setup too; the exact set is covered elsewhere.
      liveIds: expect.any(Array),
    });
    expect(buildSetup).not.toHaveBeenCalled();
  });

  it('setup() for an unknown activity answers null', async () => {
    const { engines, id } = world();

    expect(await engines.setup(id, ask('boss:nobody'))).toBeNull();
    expect(await engines.setup(id, ask('slayer:vorkath'))).toBeNull();
    expect(await engines.setup(id, ask('vorkath'))).toBeNull();
    expect(await engines.setup(id, ask(null))).toBeNull();
    expect(await engines.setup(id)).toBeNull();
  });

  it('setup() gives a table without an inventory those of the wiki\'s example loadouts, and says where the on-task switch counts', async () => {
    const { engines, id } = world();

    // No table of Zulrah has an inventory; five example loadouts of the page have one each.
    const zulrah = await engines.setup(id, ask('boss:zulrah'));
    expect(zulrah.result.inventories).toEqual([]);
    expect(zulrah.extras.map((extra) => extra.from)).toEqual(['Max Magic & Ranged', 'Void Mage and Ranged', 'Magic Only', 'Ranged Only', 'Melee Only']);
    for (const extra of zulrah.extras) expect(extra).toMatchObject({ source: 'wiki', annotated: true, why: null });
    // The same answer for the same setup.
    expect((await engines.setup(id, ask('boss:zulrah'))).extras).toBe(zulrah.extras);
    // An example that is open shows its own inventory, not those of the others.
    const example = zulrah.variants.find((variant) => variant.kind === 'example' && variant.label === 'Magic Only');
    const opened = await engines.setup(id, { activityId: 'boss:zulrah', variantId: example.id });
    expect(opened.result.inventories).toHaveLength(1);
    expect(opened.extras).toEqual([]);
    // A table that has its inventory gets no other: Vorkath.
    expect((await engines.setup(id, ask(VORKATH))).extras).toEqual([]);

    // Zulrah can be a Slayer task and its tables list a Slayer helmet (i): the switch counts.
    expect(zulrah.taskSwitch).toBe(true);
    expect(opened.taskSwitch).toBe(false);
    // Vorkath's "Ranged" table lists nothing that works on a task alone, its "Melee" table does; a raid is never a task.
    expect((await engines.setup(id, { activityId: VORKATH, variantId: VORKATH_RANGED })).taskSwitch).toBe(false);
    expect((await engines.setup(id, { activityId: VORKATH, variantId: VORKATH_MELEE })).taskSwitch).toBe(true);
    expect((await engines.setup(id, ask('boss:chambers-of-xeric'))).taskSwitch).toBe(false);
  });

  it('setup() gives the inventories of the page that fit no gear table as extras', async () => {
    const { engines, id, settings } = world();

    const inBankMode = await engines.setup(id, ask('boss:yama'));
    settings.mode = 'recommended';
    const recommended = await engines.setup(id, ask('boss:yama'));

    expect(inBankMode.extras).toHaveLength(1);
    expect(inBankMode.extras[0]).toMatchObject({ source: 'wiki', annotated: true, why: null, from: null });
    expect(inBankMode.extras[0].cells).toHaveLength(28);
    expect(inBankMode.extras[0].cells.filter(Boolean).every((cell) => cell.status !== null)).toBe(true);
    // Recommended replaces nothing.
    expect(recommended.extras[0].cells.filter(Boolean).some((cell) => cell.status === 'substitute')).toBe(false);
    expect((await engines.setup(id, ask('boss:yama'))).extras).toBe(recommended.extras);
  });

  // The user's report of 2026-10-15 (the set alternative plan, task 2): the Abyssal Sire, "From my
  // bank", Melee - Defence reduction. The page's one inventory carries the Scorching bow and the
  // Blood ancient sceptre, which the bank lacks, while the page's Ranged and Magic tables wear the
  // Toxic blowpipe and the Trident of the Seas from it. The bank is invented for the test.
  const SIRE = 'Abyssal Sire/Strategies';
  const SIRE_BANK = [
    [12926], [11907], [13652], [10499], [ABYSSAL_WHIP], [12954], [6570], [772], [13441, 12], [3024, 10],
  ].map(([id, qty = 1]) => ({ id, qty })); // the blowpipe, the Trident, the claws, the accumulator, the whip, the defender, the Fire cape, the Dramen staff, food and restores

  it("engines: the Sire's extras on Melee - Defence reduction draw Toxic blowpipe and Trident of the seas", async () => {
    const { engines, id, settings } = world({ account: fx.accountWith({ bank: SIRE_BANK }) });
    const view = await engines.setup(id, ask('boss:abyssal-sire', `${SIRE}#g5`));
    expect(view.variants.find((variant) => variant.id === view.chosen.variantId).label).toBe('Melee - Defence reduction');

    const [below] = view.extras;
    expect(below.label).toBe('Inventory recommendations › Melee and ranged');
    const shown = foundOnly(below);
    // A slot the wiki leaves free holds what the full trip packs (trip.js), and names no wiki item.
    const drawn = shown.cells.filter(Boolean).map((cell) => [cell.ref?.wikiName ?? null, cell.chosen?.wikiName ?? null, cell.held]);
    // The bow's cell takes the blowpipe of the Ranged tables, the sceptre's the Trident of the
    // Phase 1 Magic table, each with the one copy held.
    expect(drawn).toEqual(expect.arrayContaining([['Scorching bow', 'Toxic blowpipe', 1], ['Blood ancient sceptre', 'Trident of the Seas', 1]]));
    // The folded line still counts the wiki's bow and sceptre as not found.
    expect(below.notFound.map((entry) => entry.raw)).toEqual(expect.arrayContaining(['Scorching bow', 'Blood ancient sceptre']));
    // The stand-ins keep their lines, named by the item that stands in.
    expect(shown.lines.map((line) => line.ref.wikiName)).toEqual(expect.arrayContaining(['Toxic blowpipe', 'Trident of the Seas']));

    // Recommended on the same page draws the Scorching bow with its cross and no stand-in.
    settings.mode = 'recommended';
    const wiki = await engines.setup(id, ask('boss:abyssal-sire', `${SIRE}#g5`));
    const bow = wiki.extras[0].cells.find((cell) => cell?.ref?.wikiName === 'Scorching bow');
    expect(bow).toMatchObject({ status: 'missing', chosen: null, standIn: null });
    expect(wiki.extras[0].cells.filter((cell) => cell?.standIn)).toEqual([]);
  });

  it('engines: the extras of two variants of one page differ where their worn items differ', async () => {
    const { engines, id } = world({ account: fx.accountWith({ bank: SIRE_BANK }) });
    const standsOf = (view) => view.extras[0].cells.filter((cell) => cell?.standIn).map((cell) => [cell.ref.wikiName, cell.chosen.wikiName]);
    // Melee - Defence reduction wears neither the blowpipe nor the Trident: both stand in. The
    // Ranged table of Phase 2 wears the blowpipe and the accumulator itself, so the bow's and the
    // assembler's cells stay empty below it.
    const melee = await engines.setup(id, ask('boss:abyssal-sire', `${SIRE}#g5`));
    const ranged = await engines.setup(id, ask('boss:abyssal-sire', `${SIRE}#g7`));
    expect(standsOf(melee)).toEqual([["Ava's assembler", "Ava's accumulator"], ['Scorching bow', 'Toxic blowpipe'], ['Burning claws', 'Dragon claws'], ['Blood ancient sceptre', 'Trident of the Seas']]);
    expect(standsOf(ranged)).toEqual([['Burning claws', 'Dragon claws'], ['Blood ancient sceptre', 'Trident of the Seas']]);
    // Each is kept under the setup on screen: the same setup again gives the same extras.
    expect((await engines.setup(id, ask('boss:abyssal-sire', `${SIRE}#g5`))).extras).toBe(melee.extras);
    expect((await engines.setup(id, ask('boss:abyssal-sire', `${SIRE}#g7`))).extras).toBe(ranged.extras);
  });

  it('setup() names the items the account marked as not usable', async () => {
    const account = holding('mid', { manual: { unusable: [ABYSSAL_WHIP, 9185] } }); // the whip and the Rune crossbow
    const { engines, id } = world({ account });

    const view = await engines.setup(id, ask(VORKATH, VORKATH_RANGED));

    expect(view.unusable).toEqual([ABYSSAL_WHIP, 9185]);
    expect(view.unusable).not.toBe(account.manual.unusable);
    expect(view.result.slots.weapon.pick?.name).not.toBe('Rune crossbow');
  });

  it('bosses() without gear-tables lists every boss with hasSetup false and names the missing datasets', async () => {
    const { engines, id } = world({ without: ['gear-tables'] });

    const view = await engines.bosses(id);

    expect(view.missing).toEqual(['gear-tables']);
    expect(view.dataAt).toMatchObject({ 'gear-tables': null, equipment: DATA_AT });
    expect(view.rows).toHaveLength(BOSS_COUNT);
    expect(view.errors).toBe(0);
    expect(view.rows.filter((row) => row.hasSetup)).toEqual([]);
    expect(view.rows.every((row) => row.gear === null && row.supplies.length === 0)).toBe(true);
    // What the Boss page asks is still known.
    expect(rowOf(view, 'vorkath').hard).toHaveLength(1);
    expect(await engines.setup(id, ask(VORKATH))).toMatchObject({ result: null, variants: [], chosen: null, missing: ['gear-tables'] });
    expect(parsePage).not.toHaveBeenCalled();
  });

  it('bosses() without equipment lists every boss with hasSetup false', async () => {
    const { engines, id } = world({ without: ['equipment', 'aliases'] });

    const view = await engines.bosses(id);

    expect(view.missing).toEqual(['equipment', 'aliases']);
    expect(view.rows).toHaveLength(BOSS_COUNT);
    expect(view.rows.filter((row) => row.hasSetup)).toEqual([]);
    expect(await engines.setup(id, ask(VORKATH))).toMatchObject({ result: null, missing: ['equipment', 'aliases'] });
    expect(await engines.chooseVariant(id, VORKATH, VORKATH_MELEE)).toBe(false);
  });

  it('bosses() on a first start without a connection lists every boss as not known', async () => {
    const { engines, id } = world({ without: ALL_DATASETS });

    const view = await engines.bosses(id);

    expect(view.missing).toEqual(LIST_DATASETS);
    expect(Object.values(view.dataAt)).toEqual(LIST_DATASETS.map(() => null));
    expect(view.rows).toHaveLength(BOSS_COUNT);
    expect(view.errors).toBe(0);
    expect(view.rows.every((row) => row.state === 'unknown' && !row.hasSetup && row.tier === null && row.guide === null)).toBe(true);
    expect(await engines.setup(id, ask(VORKATH))).toMatchObject({ result: null, missing: [...LIST_DATASETS, 'prices'] });
    expect(await engines.selfCheck(id)).toEqual([]);
  });

  it('without item-index the golden bosses still have setups', async () => {
    const { engines, id } = world({ without: ['item-index'] });

    const view = await engines.bosses(id);
    const vorkath = await engines.setup(id, ask(VORKATH));

    expect(sorted(view.rows.filter((row) => row.hasSetup).map((row) => row.key))).toEqual(GOLDEN_BOSSES);
    expect(view.errors).toBe(0);
    // Gear is known by its equipment name.
    expect(rowOf(view, 'vorkath').gear).toMatchObject({ variantId: VORKATH_RANGED, weapon: { name: 'Rune crossbow' } });
    expect(vorkath.result.slots.weapon.pick).toMatchObject({ name: 'Rune crossbow' });
    expect(await engines.selfCheck(id)).toEqual([]);
  });

  it('without item-index no supply caution and no inventory status', async () => {
    // A bank without food. With the item names at hand every boss says so whose table has a wiki
    // inventory that packs food, a prayer restore or a protection: five of the fourteen. The tables
    // the other nine are judged by have no wiki inventory, and nothing is said about one (the
    // Abyssal Sire's one inventory belongs to none of its tables).
    const bare = fx.accountWith({ bank: [{ id: ABYSSAL_WHIP, qty: 1 }] });
    const complete = await world({ account: bare }).engines.bosses(bare.id);
    expect(sorted(complete.rows.filter(saysSupplyMissing).map((row) => row.key))).toEqual(['alchemical-hydra', 'kril-tsutsaroth', 'sol-heredit', 'vorkath', 'yama']);
    expect(complete.rows.filter((row) => GOLDEN_BOSSES.includes(row.key))).toHaveLength(GOLDEN_BOSSES.length);

    for (const account of [holding('mid'), bare]) {
      const { engines, id } = world({ account, without: ['item-index'] });
      const list = await engines.bosses(id);
      const view = await engines.setup(id, ask(VORKATH));

      expect(list.missing).toEqual(['item-index']);
      expect(list.rows).toHaveLength(BOSS_COUNT);
      expect(list.rows.filter(saysSupplyMissing)).toEqual([]);
      expect(list.rows.every((row) => row.supplies.length === 0)).toBe(true);
      // No row is a caution because of supplies: every caution names a level, the weapon, or
      // what a Slayer task asks for where the data at hand still names every item of the row:
      // the boots of the Alchemical Hydra, a hammer for the Grotesque Guardians. (The second
      // way of Vorkath's row is a potion, which only the item index names: it is not applied.)
      const cautions = [...new Set(list.rows.flatMap((row) => row.cautions.map((entry) => entry.code)))];
      expect(cautions.every((code) => ['STAT_SHORT', 'GEAR_GAP', 'MISSING_REQUIRED'].includes(code))).toBe(true);
      expect(sorted(list.rows.filter((row) => row.cautions.some((entry) => entry.code === 'MISSING_REQUIRED')).map((row) => row.key)))
        .toEqual(account === bare ? ['alchemical-hydra', 'grotesque-guardians'] : []);

      expect(view.missing).toEqual(['item-index']);
      expect(view.result.inventories).toHaveLength(1);
      for (const inventory of view.result.inventories) {
        expect(inventory).toMatchObject({ annotated: false, why: 'noItemIndex', lines: [] });
        expect(inventory.cells.filter(Boolean).every((cell) => cell.status === null && cell.reason === null && cell.have === null && cell.need === null)).toBe(true);
      }
    }
  });

  it('without boss-pages every state is unknown', async () => {
    const { engines, id } = world({ without: ['boss-pages'] });

    const view = await engines.bosses(id);

    expect(view.missing).toEqual(['boss-pages']);
    expect(view.rows).toHaveLength(BOSS_COUNT);
    expect(view.rows.every((row) => row.state === 'unknown' && row.stateReason.code === 'REQ_UNKNOWN' && row.hard.length === 0)).toBe(true);
    // The setups do not hang on those two pages.
    expect(sorted(view.rows.filter((row) => row.hasSetup).map((row) => row.key))).toEqual(GOLDEN_BOSSES);
  });

  it('without prices a setup shows no price, and the list is not held up', async () => {
    const { engines, id } = world({ without: ['prices'], mode: 'recommended' });

    const list = await engines.bosses(id);
    const view = await engines.setup(id, ask(VORKATH));

    expect(list.missing).toEqual([]);
    expect(list.dataAt).not.toHaveProperty('prices');
    expect(view.missing).toEqual(['prices']);
    expect(altsOf(view.result).length).toBeGreaterThan(20);
    expect(altsOf(view.result).filter((alt) => alt.price !== null)).toEqual([]);
    // With prices the same setup has some.
    const priced = world({ mode: 'recommended' });
    expect(altsOf((await priced.engines.setup(priced.id, ask(VORKATH))).result).some((alt) => alt.price > 0)).toBe(true);
  });

  it('a boss whose row throws is left out and counted', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { engines, id } = world({ tables: tablesWithFaulty('vorkath') });

    const view = await engines.bosses(id);

    expect(view.rows).toHaveLength(BOSS_COUNT - 1);
    expect(view.errors).toBe(1);
    expect(rowOf(view, 'vorkath')).toBeUndefined();
    expect(sorted(view.rows.filter((row) => row.hasSetup).map((row) => row.key))).toEqual(GOLDEN_BOSSES.filter((key) => key !== 'vorkath'));
    // Said once, with the boss and the message.
    expect(logged.mock.calls.map((args) => args.join(' '))).toEqual(['Could not build the boss row vorkath: planted fault']);
    // The boss is not "no such activity": asking for its setup fails with the same message.
    await expect(engines.setup(id, ask(VORKATH))).rejects.toThrow('vorkath: the row could not be built: planted fault');
    expect(await engines.chooseVariant(id, VORKATH, VORKATH_MELEE)).toBe(false);
  });

  it('a boss whose readiness throws is left out and counted as well', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(summariseVariants).mockImplementation((ctx, call) => {
      if (call.activity.id === 'boss:zulrah') throw new Error('planted fault');
      return realSetups.summariseVariants(ctx, call);
    });
    const { engines, id } = world();

    const view = await engines.bosses(id);

    expect(view.rows).toHaveLength(BOSS_COUNT - 1);
    expect(view.errors).toBe(1);
    expect(rowOf(view, 'zulrah')).toBeUndefined();
    expect(logged).toHaveBeenCalledExactlyOnceWith('Could not build the boss row zulrah:', 'planted fault');
    expect(await engines.selfCheck(id)).toEqual(['zulrah: the row could not be built: planted fault']);
    await expect(engines.setup(id, ask('boss:zulrah'))).rejects.toThrow('planted fault');
  });

  it('a boss whose summaries throw is said once, whether its setup or the list asks first', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(summariseVariants).mockImplementation((ctx, call) => {
      if (call.activity.id === ZULRAH) throw new Error('planted fault');
      return realSetups.summariseVariants(ctx, call);
    });
    const { engines, id } = world();

    // The setup first: it fails with the line of the row, and the fault is kept for the list.
    await expect(engines.setup(id, ask(ZULRAH))).rejects.toThrow('zulrah: the row could not be built: planted fault');
    const view = await engines.bosses(id);
    await expect(engines.setup(id, ask(ZULRAH))).rejects.toThrow('zulrah: the row could not be built: planted fault');

    expect(view.errors).toBe(1);
    expect(rowOf(view, 'zulrah')).toBeUndefined();
    expect(logged).toHaveBeenCalledExactlyOnceWith('Could not build the boss row zulrah:', 'planted fault');
    // Every other boss is whole.
    expect((await engines.setup(id, ask(VORKATH))).result.activityId).toBe(VORKATH);
  });

  it('a boss whose row alone throws is left out of the list and still has its setup', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const realRows = await vi.importActual('../../src/shared/bosses/readiness.js');
    vi.mocked(buildReadiness).mockImplementation((entry, ...rest) => {
      if (entry.key === 'zulrah') throw new Error('planted fault');
      return realRows.buildReadiness(entry, ...rest);
    });
    const { engines, id } = world();

    const view = await engines.bosses(id);

    expect(view.rows).toHaveLength(BOSS_COUNT - 1);
    expect(view.errors).toBe(1);
    expect(rowOf(view, 'zulrah')).toBeUndefined();
    expect(logged).toHaveBeenCalledExactlyOnceWith('Could not build the boss row zulrah:', 'planted fault');
    // The call and the summaries of the boss are sound: its setup is built from them.
    const setup = await engines.setup(id, ask(ZULRAH, ZULRAH_RANGED));
    expect(setup.result).toMatchObject({ activityId: ZULRAH, variantId: ZULRAH_RANGED });
    expect(setup.variants).toHaveLength(9);
    expect(await engines.selfCheck(id)).toEqual(['zulrah: the row could not be built: planted fault']);
  });

  it('a table row that names no boss is counted, not dropped in silence', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const tables = fx.tables();
    const rows = tables.bossKeys.rows.map((row, i) => (i === 2 ? { ...row, key: '' } : i === 5 ? null : row));
    const { engines, id } = world({ tables: { ...tables, bossKeys: { ...tables.bossKeys, rows } } });

    const view = await engines.bosses(id);

    expect(view.rows).toHaveLength(BOSS_COUNT - 2);
    expect(view.errors).toBe(2);
    expect(await engines.selfCheck(id)).toEqual([
      'row 3: the row could not be built: the table row names no boss',
      'row 6: the row could not be built: the table row names no boss',
    ]);
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it('selfCheck reports a boss whose row throws and a setup whose build throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const faulty = world({ tables: tablesWithFaulty('vorkath') });

    expect(await faulty.engines.selfCheck(faulty.id)).toEqual(['vorkath: the row could not be built: planted fault']);

    // One setup that cannot be built: it is named, and every other setup is still checked.
    vi.mocked(buildSetup).mockReset();
    vi.mocked(buildSetup).mockImplementation((ctx, call, mode) => {
      if (call.variant.id === ZULRAH_RANGED && mode === 'recommended') throw new Error('planted fault');
      return realSetups.buildSetup(ctx, call, mode);
    });
    const { engines, id } = world();

    expect(await engines.selfCheck(id)).toEqual([`boss:zulrah ${ZULRAH_RANGED} recommended: the setup could not be built: planted fault`]);
    // Every variant of the fourteen bosses and the skills, each in both modes.
    expect(buildSetup).toHaveBeenCalledTimes(2 * (BOSS_VARIANTS + GENERAL_SETUPS));
  });

  it('selfCheck reports what checkSetup finds, with the activity, the variant and the mode', async () => {
    // A setup that names an item the bank does not hold.
    vi.mocked(buildSetup).mockImplementation((ctx, call, mode) => {
      const result = realSetups.buildSetup(ctx, call, mode);
      if (call.variant.id !== VORKATH_RANGED || mode !== 'bank') return result;
      return { ...result, slots: { ...result.slots, ring: { ...result.slots.weapon, pick: { ...result.slots.weapon.pick, ownedId: 1 } } } };
    });
    const { engines, id } = world();

    const lines = await engines.selfCheck(id);

    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((line) => line.startsWith(`${VORKATH} ${VORKATH_RANGED} bank: `))).toBe(true);
    expect(lines).toContain(`${VORKATH} ${VORKATH_RANGED} bank: ring: the picked id 1 is in no synced container`);
  });

  it('selfCheck names a setup that cannot be checked, and goes on', async () => {
    vi.mocked(checkSetup).mockImplementation((result, ctx, call) => {
      if (result.variantId === VORKATH_MELEE && result.mode === 'bank') throw new Error('planted fault');
      return realSetups.checkSetup(result, ctx, call);
    });
    const { engines, id } = world();

    expect(await engines.selfCheck(id)).toEqual([`${VORKATH} ${VORKATH_MELEE} bank: the setup could not be checked: planted fault`]);
    expect(checkSetup).toHaveBeenCalledTimes(2 * (BOSS_VARIANTS + GENERAL_SETUPS));
  });

  it('selfCheck also builds the inventories that belong to no variant', async () => {
    // Only such an inventory is annotated for a call without a variant.
    vi.mocked(annotateInventory).mockImplementation((grid, ctx, call, options) => {
      if (call.variant === null && options.mode === 'recommended') throw new Error('planted fault');
      return realInventory.annotateInventory(grid, ctx, call, options);
    });
    const { engines, id, settings } = world();

    // Every boss whose pages hold an inventory outside the gear tables: one that fits no table
    // and no loadout (only Yama's page has one), or that of an example loadout.
    const outside = fx.slayerBosses().bosses.filter(({ activity }) => activity
      && (activity.extras.length > 0 || activity.variants.some((variant) => variant.kind === 'example' && variant.inventories.length > 0)));
    expect(outside.map((boss) => boss.key)).toContain('yama');
    expect(outside.length).toBeGreaterThan(1);
    expect(sorted(await engines.selfCheck(id))).toEqual(sorted(outside.map((boss) => `boss:${boss.key} other setups recommended: the setup could not be built: planted fault`)));
    settings.mode = 'recommended';
    await expect(engines.setup(id, ask('boss:yama'))).rejects.toThrow('planted fault');
    settings.mode = 'bank';
    expect((await engines.setup(id, ask('boss:yama'))).extras).toHaveLength(1);
  });

  it('setup() for an account without a bank section does not throw', async () => {
    const account = fx.accountWith({ skills: levels({ ranged: 80 }) });
    const { engines, id, settings } = world({ account });
    const list = await engines.bosses(id);
    let setups = 0;

    expect(list.bank).toEqual({ known: false, at: null, source: null });
    expect(list.rows).toHaveLength(BOSS_COUNT);
    expect(list.rows.every((row) => row.gear === null && row.unknowns.some((entry) => entry.code === 'BANK_UNKNOWN'))).toBe(true);

    for (const key of GOLDEN_BOSSES) {
      const { variants } = await engines.setup(id, ask(`boss:${key}`));
      for (const mode of MODES) {
        settings.mode = mode;
        for (const variant of variants) {
          const view = await engines.setup(id, ask(`boss:${key}`, variant.id));
          const where = `${key} ${variant.id} ${mode}`;
          setups += 1;

          // A variant id is a page title and a place on the page: far below what a channel takes.
          expect(variant.id.length, where).toBeLessThanOrEqual(200);
          expect(view.chosen.variantId, where).toBe(variant.id);
          expect(view.result, where).toMatchObject({ variantId: variant.id, mode, variantReason: null, special: [] });
          expect(view.result.context, where).toMatchObject({ bankKnown: false, bankAt: null, bankSource: null });
          expect(view.result.blockers, where).toEqual(mode === 'bank' ? [reason('BANK_UNKNOWN')] : []);
          if (mode === 'bank') expect(view.result.slots, where).toEqual({});
          for (const inventory of [...view.result.inventories, ...view.extras]) {
            expect(inventory, where).toMatchObject({ annotated: false, why: 'bankUnknown', lines: [] });
          }
        }
      }
    }
    expect(setups).toBe(2 * BOSS_VARIANTS);
    expect(await engines.selfCheck(id)).toEqual([]);
  });

  it('chooseVariant merges into the stored map', async () => {
    const account = holding('mid', { manual: { unusable: [ABYSSAL_WHIP], variantChoice: { 'boss:zulrah': ZULRAH_RANGED } } });
    const { engines, store, id } = world({ account });

    expect(await engines.chooseVariant(id, VORKATH, VORKATH_MELEE)).toBe(true);

    expect(store.setManual.mock.calls).toEqual([[id, { variantChoice: { 'boss:zulrah': ZULRAH_RANGED, [VORKATH]: VORKATH_MELEE } }]]);
    expect(store.get(id).manual).toMatchObject({ unusable: [ABYSSAL_WHIP], variantChoice: { 'boss:zulrah': ZULRAH_RANGED, [VORKATH]: VORKATH_MELEE } });
    // A second choice builds on the first, and a choice that is stored already is not stored again.
    expect(await engines.chooseVariant(id, VORKATH, VORKATH_EXAMPLE)).toBe(true);
    expect(await engines.chooseVariant(id, VORKATH, VORKATH_EXAMPLE)).toBe(true);
    expect(store.setManual).toHaveBeenCalledTimes(2);
    expect(store.get(id).manual.variantChoice).toEqual({ 'boss:zulrah': ZULRAH_RANGED, [VORKATH]: VORKATH_EXAMPLE });
    // The account object the store handed out before is left as it was.
    expect(account.manual.variantChoice).toEqual({ 'boss:zulrah': ZULRAH_RANGED });
  });

  it('chooseVariant refuses a variant the activity does not have', async () => {
    const { engines, store, id } = world();
    const before = store.get(id);

    expect(await engines.chooseVariant(id, VORKATH, 'Vorkath/Strategies#g9')).toBe(false);
    expect(await engines.chooseVariant(id, VORKATH, ZULRAH_RANGED)).toBe(false);
    expect(await engines.chooseVariant(id, 'boss:bryophyta', VORKATH_MELEE)).toBe(false);
    expect(await engines.chooseVariant(id, 'boss:nobody', VORKATH_MELEE)).toBe(false);
    expect(await engines.chooseVariant(id, VORKATH, null)).toBe(false);
    expect(await engines.chooseVariant(id, null, VORKATH_MELEE)).toBe(false);

    expect(store.setManual).not.toHaveBeenCalled();
    expect(store.get(id)).toBe(before);
  });

  // The set tabs of the set alternative each bank is offered off task, each built once more, in bank
  // mode, with the inventories below it (the plan's task 9). By boss, from the pages
  // (setTabs.test.js and buildSetup.test.js work them out; the Dagannoth Kings' page counts for its
  // three bosses):
  //   late  chambers-of-xeric 1, dagannoth-prime, -rex and -supreme 1 each, doom-of-mokhaiotl 1,
  //         kril-tsutsaroth 2, tzkal-zuk 1, vorkath 2, yama 1, zulrah 4 (the switches tab among them)
  //         = 1 + 3 + 1 + 2 + 1 + 2 + 1 + 4 = 15
  //   void  doom-of-mokhaiotl 1, kril-tsutsaroth 1, zulrah 2 = 4
  //   sets  chambers-of-xeric 1, the three Dagannoth Kings 1 each, doom-of-mokhaiotl 1,
  //         kril-tsutsaroth 2, tzkal-zuk 1, vorkath 1, yama 1, zulrah 4 (the switches tab among them)
  //         = 1 + 3 + 1 + 2 + 1 + 1 + 1 + 4 = 14. The bank holds no arrow for its Twisted bow and no
  //         dart for its atlatl, and wears Karil's crossbow and the Scythe of Vitur there.
  //   early, mid and edge none: no complete set a table names.
  const TABS_OF_BANK = { early: 0, mid: 0, late: 15, edge: 0, void: 4, sets: 14 };
  it.each(Object.keys(TABS_OF_BANK))('selfCheck reports nothing for the six banks: %s', async (bankName) => {
    const { engines, id } = world({ account: holding(bankName) });

    expect(await engines.selfCheck(id)).toEqual([]);
    expect((await engines.bosses(id)).errors).toBe(0);
    expect(buildSetup).toHaveBeenCalledTimes(2 * (BOSS_VARIANTS + GENERAL_SETUPS) + TABS_OF_BANK[bankName]);
    expect(vi.mocked(buildSetup).mock.calls.filter(([, call]) => call.tab).length).toBe(TABS_OF_BANK[bankName]);
  });

  it('selfCheck reports nothing for an account on a boss task and for one with a Quest Helper bank', async () => {
    const onTask = world({ account: holding('late', { slayer: slayerTask('Boss', 'Zulrah'), inventory: [], equipment: [] }) });
    const fileDated = world({ account: fx.accountWith({ bank: fx.bank('mid') }, { bankSource: 'questhelper' }) });

    expect(await onTask.engines.selfCheck(onTask.id)).toEqual([]);
    expect(await fileDated.engines.selfCheck(fileDated.id)).toEqual([]);
  });

  it('what bosses() and setup() return survives structuredClone unchanged', async () => {
    const withBank = world({ account: holding('mid', { skills: levels({ ranged: 80, defence: 75 }), slayer: slayerTask('Blue dragons') }) });
    const withoutBank = world({ account: fx.accountWith({ skills: levels({ ranged: 80 }) }) });
    const views = [];

    for (const { engines, id, settings } of [withBank, withoutBank]) {
      views.push(await engines.bosses(id));
      for (const mode of MODES) {
        settings.mode = mode;
        for (const asked of [ask(VORKATH), ask(VORKATH, VORKATH_EXAMPLE), ask('boss:zulrah', null, true), ask('boss:yama'), ask('boss:bryophyta')]) {
          views.push(await engines.setup(id, asked));
        }
      }
    }

    expect(views).toHaveLength(2 * 11);
    for (const view of views) {
      // What crosses IPC is a structured clone; what is plain JSON also survives a file.
      expect(structuredClone(view)).toStrictEqual(view);
      expect(JSON.parse(JSON.stringify(view))).toStrictEqual(view);
    }
  });

  it('warm() never rejects', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = fakeStore(holding('mid'));
    const settings = { get: () => ({ ...DEFAULT_SETTINGS }) };
    const broken = createEngines({
      gate: openGate({ datasets: { get: async () => {
        throw new Error('the cache folder is gone');
      } } }),
      store,
      settings,
      tables: fx.tables(),
    });
    const noTables = createEngines({ gate: openGate(registry([])), store, settings, tables: null });

    await expect(broken.warm()).resolves.toBeUndefined();
    await expect(noTables.warm()).resolves.toBeUndefined();

    expect(logged.mock.calls).toEqual([['Could not prepare the boss data:', 'the cache folder is gone']]);
  });

  it('warm() builds what the first list then needs', async () => {
    const { engines, id } = world();

    await engines.warm();
    expect(built()).toEqual({ catalogue: BOSS_COUNT, pages: GOLDEN_BOSS_PAGES, summaries: 0, setups: 0 });

    expect((await engines.bosses(id)).rows).toHaveLength(BOSS_COUNT);
    expect(built()).toEqual(COLD_LIST);
  });

  it('bank() still gives the Bank view next to the boss list', async () => {
    const { engines, id } = world();

    await engines.bosses(id);
    const view = await engines.bank(id);

    expect(view.accountId).toBe(id);
    expect(view.slots.map((entry) => entry.slot)).toEqual(SLOT_ORDER);
  });
});

// The set tabs in the setup view (the set alternative plan, task 9, D18, D22, D31 and D32, its
// 5.5): setup() offers the tabs of setTabsOf() after the activity's own setups, builds a tab asked
// for by its id or stored as the account's choice, keys a setup and the inventories below it by the
// tab, and chooseVariant() and selfCheck() know tabs. setTabs.test.js and buildSetup.test.js work out
// which tabs the fixture pages offer: with the late bank Vorkath's Ranged table is offered Void
// Knight and crystal armour, and no other table of Vorkath anything.
describe('engines: set tabs', () => {
  beforeEach(resetSpies);

  const RANGED_VOID = 'set:void@Vorkath/Strategies#g0';
  const RANGED_CRYSTAL = 'set:crystal@Vorkath/Strategies#g0';
  const MELEE_JUSTICIAR = 'set:justiciar@Vorkath/Strategies#g1';
  const ZULRAH_MAGIC = 'Zulrah/Strategies#g0';
  const ZULRAH_SWITCHES = `switches:void@${ZULRAH_MAGIC}`;
  const ZULRAH_RANGED_VOID = `set:void@${ZULRAH_RANGED}`;
  const ZULRAH_RANGED_CRYSTAL = `set:crystal@${ZULRAH_RANGED}`;
  const storing = (bankName, variantId, more = {}) => holding(bankName, { manual: { variantChoice: { [VORKATH]: variantId } }, ...more });
  const tabsIn = (view) => view.variants.filter((variant) => ['set', 'switches'].includes(variant.kind));

  it('engines: the view of Vorkath with the late bank lists the tabs after its three setups, and the default is Melee as before', async () => {
    const { engines, id } = world({ account: holding('late') });

    const view = await engines.setup(id, ask(VORKATH));

    // The plan's "after the four tables": Vorkath's page has two tables and an example.
    expect(view.variants.map((variant) => variant.id)).toEqual([VORKATH_RANGED, VORKATH_MELEE, VORKATH_EXAMPLE, RANGED_VOID, RANGED_CRYSTAL]);
    expect(tabsIn(view).map(({ kind, baseId, setId, label, source, isDefault }) => ({ kind, baseId, setId, label, source, isDefault }))).toEqual([
      { kind: 'set', baseId: VORKATH_RANGED, setId: 'void', label: 'Ranged · Void Knight', source: 'gearscape', isDefault: false },
      { kind: 'set', baseId: VORKATH_RANGED, setId: 'crystal', label: 'Ranged · Crystal armour', source: 'gearscape', isDefault: false },
    ]);
    expect(view.variants.filter((variant) => variant.isDefault).map((variant) => variant.id)).toEqual([VORKATH_MELEE]);
    expect(view.chosen).toEqual({ variantId: VORKATH_MELEE, by: 'default' });
    expect(view.result).toMatchObject({ variantId: VORKATH_MELEE, variantReason: { code: 'VARIANT_DEFAULT' } });
    expect(view.result).not.toHaveProperty('tab');
    // The boss list judges by the table it judged by before.
    expect(rowOf(await engines.bosses(id), 'vorkath').gear.variantId).toBe(VORKATH_MELEE);

    // Every bank-mode build is handed the tabs: the base names its two, Melee none.
    const ranged = await engines.setup(id, ask(VORKATH, VORKATH_RANGED));
    expect(ranged.result.notes.filter((entry) => entry.code === 'SET_OFFERED')).toEqual([
      reason('SET_OFFERED', { sets: ['Void Knight', 'crystal armour'], tabs: ['Ranged · Void Knight', 'Ranged · Crystal armour'] }),
    ]);
    expect(codesOf(view.result.notes)).not.toContain('SET_OFFERED');
    expect(ranged.variants).toBe(view.variants);

    // A tab asked for by its id is built as the tab, on its base.
    const tab = await engines.setup(id, ask(VORKATH, RANGED_VOID));
    expect(tab.chosen).toEqual({ variantId: RANGED_VOID, by: 'asked' });
    expect(tab.result).toMatchObject({ activityId: VORKATH, variantId: RANGED_VOID, mode: 'bank', variantReason: null });
    expect(tab.result.tab).toEqual({ kind: 'set', setId: 'void', baseId: VORKATH_RANGED, label: 'Ranged · Void Knight', set: 'Void Knight' });
    expect(tab.result.slots.body.pick.name).toBe('Elite void top');
    expect(codesOf(tab.result.notes)).toEqual(expect.arrayContaining(['SET_TAB', 'SET_NO_COMPARE', 'SET_EFFECT']));
    expect(tab.taskSwitch).toBe(ranged.taskSwitch);
    // Each of the three is built once, and asked again is the one kept.
    expect((await engines.setup(id, ask(VORKATH, RANGED_VOID))).result).toBe(tab.result);
    expect(vi.mocked(buildSetup).mock.calls.map(([, call]) => call.tab?.id ?? call.variant.id)).toEqual([VORKATH_MELEE, VORKATH_RANGED, RANGED_VOID]);
    for (const [, call] of vi.mocked(buildSetup).mock.calls) expect(call.tabs).toEqual(tabsIn(view));
  });

  it('engines: a tab is never the default, and chosen.by of a stored tab is user', async () => {
    const { engines, id } = world({ account: storing('late', RANGED_VOID) });

    const view = await engines.setup(id, ask(VORKATH));
    expect(view.chosen).toEqual({ variantId: RANGED_VOID, by: 'user' });
    expect(view.result).toMatchObject({ variantId: RANGED_VOID, variantReason: reason('VARIANT_USER') });
    expect(view.result.tab.baseId).toBe(VORKATH_RANGED);
    // The strip still marks the table that would open without a choice, and no tab.
    expect(view.variants.filter((variant) => variant.isDefault).map((variant) => variant.id)).toEqual([VORKATH_MELEE]);
    // Asked for by its id, the tab stored is still the user's; its base and the default are not
    // the setup shown first, and say nothing of why they are shown.
    expect((await engines.setup(id, ask(VORKATH, RANGED_VOID))).chosen).toEqual({ variantId: RANGED_VOID, by: 'user' });
    const base = await engines.setup(id, ask(VORKATH, VORKATH_RANGED));
    expect(base.chosen).toEqual({ variantId: VORKATH_RANGED, by: 'asked' });
    expect(base.result.variantReason).toBeNull();
    const melee = await engines.setup(id, ask(VORKATH, VORKATH_MELEE));
    expect(melee.chosen).toEqual({ variantId: VORKATH_MELEE, by: 'default' });
    expect(melee.result.variantReason).toBeNull();
    // Another tab of the same base, not chosen: asked, with no reason.
    const crystal = await engines.setup(id, ask(VORKATH, RANGED_CRYSTAL));
    expect(crystal.chosen).toEqual({ variantId: RANGED_CRYSTAL, by: 'asked' });
    expect(crystal.result.variantReason).toBeNull();
  });

  it('engines: a stored tab no longer offered falls back to the default; in Recommended it shows its base', async () => {
    // The mid bank holds no complete set that a table of Vorkath names: no tab is offered, and
    // the stored tab counts as no choice. Ranged opens first, as without a choice.
    const fallen = world({ account: storing('mid', RANGED_VOID) });
    const view = await fallen.engines.setup(fallen.id, ask(VORKATH));
    expect(view.variants.map((variant) => variant.id)).toEqual([VORKATH_RANGED, VORKATH_MELEE, VORKATH_EXAMPLE]);
    expect(view.chosen).toEqual({ variantId: VORKATH_RANGED, by: 'default' });
    expect(view.result).toMatchObject({ variantId: VORKATH_RANGED, variantReason: { code: 'VARIANT_DEFAULT' } });
    expect(view.result).not.toHaveProperty('tab');
    // Asked for by its id, a tab that is not offered is no request either.
    expect((await fallen.engines.setup(fallen.id, ask(VORKATH, RANGED_VOID))).chosen).toEqual({ variantId: VORKATH_RANGED, by: 'default' });

    // Recommended offers no tab: the stored tab opens its base as the wiki wrote it, the user's
    // choice; a tab asked for by its id shows its base too.
    const wiki = world({ account: storing('late', RANGED_VOID), mode: 'recommended' });
    const shown = await wiki.engines.setup(wiki.id, ask(VORKATH));
    expect(shown.variants.map((variant) => variant.id)).toEqual([VORKATH_RANGED, VORKATH_MELEE, VORKATH_EXAMPLE]);
    expect(shown.chosen).toEqual({ variantId: VORKATH_RANGED, by: 'user' });
    expect(shown.result).toMatchObject({ mode: 'recommended', variantId: VORKATH_RANGED, variantReason: reason('VARIANT_USER') });
    expect(shown.result).not.toHaveProperty('tab');
    const asked = await wiki.engines.setup(wiki.id, ask(VORKATH, RANGED_CRYSTAL));
    expect(asked.chosen).toEqual({ variantId: VORKATH_RANGED, by: 'user' });
    expect(asked.result).toBe(shown.result);
    for (const [, call] of vi.mocked(buildSetup).mock.calls.filter(([, , mode]) => mode === 'recommended')) {
      expect(call).not.toHaveProperty('tab');
      expect(call).not.toHaveProperty('tabs');
    }
    // A stored tab whose base the wiki dropped falls back in Recommended as well.
    const dropped = world({ account: storing('late', 'set:void@Vorkath/Strategies#g9'), mode: 'recommended' });
    expect((await dropped.engines.setup(dropped.id, ask(VORKATH))).chosen).toEqual({ variantId: VORKATH_MELEE, by: 'default' });
  });

  it('engines: base, tab, base give their own extras', async () => {
    // Zulrah's tables have no inventory: below each stand the five inventories of the page's
    // example loadouts, whose stand-ins come from what the setup on screen wears. With the sets bank
    // "Ranged" wears Karil's crossbow (the Twisted bow has no arrows there, so readiness demotes it to a
    // ready weapon), which does the job of the Toxic blowpipe in "Ranged Only" and leaves its slot to the
    // full trip. "Max Magic & Ranged" packs the Ranged gear that setup wears, so the slot of the bow carries
    // the weapon of the Magic setup. "Ranged · Crystal armour" wears the Bow of Faerdhinen, which is not
    // charged and covers the blowpipe in its turn. In "Max Magic & Ranged" the Masori takes the Karil's
    // pieces that Ranged wears and the tab does not.
    const { engines, id } = world({ account: holding('sets') });
    const standsOf = (view, from) => view.extras.find((extra) => extra.from === from).cells.filter((cell) => cell?.standIn).map((cell) => [cell.ref.wikiName, cell.chosen.wikiName]);
    const blowpipeOf = (view, from) => {
      const cell = view.extras.find((extra) => extra.from === from).cells.find((each) => each?.ref?.wikiName === 'Toxic blowpipe');
      return [cell.status, cell.chosen?.wikiName ?? null, cell.coveredBy?.wikiName ?? cell.reason?.params?.by ?? null];
    };

    const base = await engines.setup(id, ask(ZULRAH, ZULRAH_RANGED));
    const tab = await engines.setup(id, ask(ZULRAH, ZULRAH_RANGED_CRYSTAL));
    const again = await engines.setup(id, ask(ZULRAH, ZULRAH_RANGED));

    expect(base.result.slots.weapon.pick.name).toBe("Karil's crossbow");
    expect(tab.result.slots.weapon.pick.name).toBe('Bow of Faerdhinen (inactive)');
    expect(standsOf(base, 'Ranged Only')).toEqual([]);
    expect(blowpipeOf(base, 'Ranged Only')).toEqual(['trip', 'Prayer potion', "Karil's crossbow"]);
    expect(standsOf(tab, 'Ranged Only')).toEqual([['Toxic blowpipe', "Karil's crossbow"], ['Extended anti-venom+(4)', 'Bolt rack']]);
    expect(blowpipeOf(tab, 'Ranged Only')).toEqual(['substitute', "Karil's crossbow", null]);
    expect(standsOf(base, 'Max Magic & Ranged')).toEqual([]);
    expect(standsOf(tab, 'Max Magic & Ranged')).toEqual([
      ['Masori body (f)', "Karil's leathertop"], ['Masori chaps (f)', "Karil's leatherskirt"], ['Masori mask (f)', "Karil's coif"],
    ]);
    expect(blowpipeOf(tab, 'Max Magic & Ranged')).toEqual(['trip', 'Prayer potion', 'Twisted bow']);
    // The tab's extras are those of what the tab wears and carries.
    const [ctx, call] = vi.mocked(buildSetup).mock.calls.find(([, each]) => each.tab?.id === ZULRAH_RANGED_CRYSTAL);
    expect(tab.extras).toEqual(realSetups.otherInventories(ctx, call, 'bank', { carried: tab.result.special, worn: realSetups.wornIds(tab.result.slots) }));
    // The base's second view is its first: setup and extras are kept under the setup on screen.
    expect(again.result).toBe(base.result);
    expect(again.extras).toBe(base.extras);
    expect((await engines.setup(id, ask(ZULRAH, ZULRAH_RANGED_CRYSTAL))).extras).toBe(tab.extras);
  });

  it('engines: the setups of one fetch of prices share one context, so the bank walks of the role book are kept for all of them', async () => {
    // The role book (switches.js) keeps the bank walks of the tables per context; the tabs, the
    // stand-ins and every tab build read them. A new fetch of prices gives a new context.
    const { engines, id, renew } = world({ account: holding('late') });
    await engines.setup(id, ask(VORKATH));
    await engines.setup(id, ask(VORKATH, RANGED_VOID));
    await engines.setup(id, ask(ZULRAH));
    expect(await engines.selfCheck(id)).toEqual([]);
    const contexts = () => new Set(vi.mocked(buildSetup).mock.calls.map(([ctx]) => ctx));
    expect(contexts().size).toBe(1);
    await renew('prices', { ...datasetValues().prices });
    await engines.setup(id, ask(VORKATH));
    expect(contexts().size).toBe(2);
    const [, later] = [...contexts()];
    expect(later.prices).toEqual(datasetValues().prices);
  });

  it('engines: chooseVariant stores a tab id; refuses one whose base the activity lacks or whose set is none', async () => {
    const { engines, store, id } = world({ account: holding('late') });

    expect(await engines.chooseVariant(id, VORKATH, RANGED_VOID)).toBe(true);
    expect(store.get(id).manual.variantChoice).toEqual({ [VORKATH]: RANGED_VOID });
    expect((await engines.setup(id, ask(VORKATH))).chosen).toEqual({ variantId: RANGED_VOID, by: 'user' });
    // The switches tab of Zulrah, and a tab of a set the table is not offered now: the bank may
    // change, and a tab that is not offered falls back (D32).
    expect(await engines.chooseVariant(id, ZULRAH, ZULRAH_SWITCHES)).toBe(true);
    expect(await engines.chooseVariant(id, VORKATH, `set:crystal@${VORKATH_MELEE}`)).toBe(true);
    expect(store.get(id).manual.variantChoice).toEqual({ [VORKATH]: `set:crystal@${VORKATH_MELEE}`, [ZULRAH]: ZULRAH_SWITCHES });

    const before = store.get(id);
    for (const refused of [
      'set:void@Vorkath/Strategies#g9', // no such base
      ZULRAH_RANGED_VOID, // a base of another activity
      'set:torva@Vorkath/Strategies#g0', // no set of the sets table
      'set:inquisitor@Vorkath/Strategies#g0',
      'switches:crystal@Vorkath/Strategies#g0', // a switches tab is of Void alone
      'set:void@', 'set:@Vorkath/Strategies#g0', 'set:void', 'void@Vorkath/Strategies#g0',
    ]) {
      expect(await engines.chooseVariant(id, VORKATH, refused), refused).toBe(false);
    }
    expect(store.setManual).toHaveBeenCalledTimes(3);
    expect(store.get(id)).toBe(before);
  });

  it('engines: Vorkath on a Blue Dragons task with the void bank offers "Melee · Justiciar", and the Salve amulet(ei) stays in the neck, so nothing is said of the Slayer helmet (i)', async () => {
    // The plan named "Ranged · Void Knight" here; on the fixtures it is not offered. Vorkath's
    // Ranged table lists no task headgear, so on the task its default still wears the void bank's
    // Void set whole. Its Melee table lists the Slayer helmet (i) first: on the task the default
    // wears it, so the Justiciar set it names is no longer worn whole, and the tab is offered.
    const account = holding('void', { slayer: slayerTask('Blue dragons') });
    const { engines, id } = world({ account });

    const view = await engines.setup(id, ask(VORKATH));
    expect(tabsIn(view).map((tab) => tab.id)).toEqual([MELEE_JUSTICIAR]);
    const melee = await engines.setup(id, ask(VORKATH, VORKATH_MELEE));
    expect(melee.result.slots.head.pick.name).toBe('Slayer helmet (i)');
    const tab = await engines.setup(id, ask(VORKATH, MELEE_JUSTICIAR));
    expect(tab.result.context).toMatchObject({ onTask: true, taskName: 'Blue Dragons' });
    expect(tab.result.slots.head.pick.name).toBe('Justiciar faceguard');
    expect(tab.result.slots.neck.pick.name).toBe('Salve amulet(ei)');
    // Beside the Salve amulet the helmet adds nothing, so the tab leaves out no bonus of it.
    expect(tab.result.notes.filter((entry) => entry.code === 'SET_TASK_HELM')).toEqual([]);
    // The Slayer view offers Vorkath for the task; its setup is this one.
    expect((await engines.slayer(id)).task.choices.map((choice) => choice.activityId)).toContain(VORKATH);
    // Off the task the default wears the set whole, and no tab is offered.
    const off = world({ account: holding('void') });
    expect(tabsIn(await off.engines.setup(off.id, ask(VORKATH)))).toEqual([]);
  });

  it('engines: a stored "Void with switches" opens on the base it stands on now', async () => {
    // The account chose it while the bank put it on Zulrah's Ranged table; with the late bank it
    // stands on Magic. Asked for by the old id, and opened by the stored one, it is the same tab.
    const now = 'switches:void@Zulrah/Strategies#g0';
    const then = 'switches:void@Zulrah/Strategies#g1';
    const { engines, id } = world({ account: holding('late', { manual: { variantChoice: { [ZULRAH]: then } } }) });
    const view = await engines.setup(id, ask(ZULRAH));
    expect(tabsIn(view).map((tab) => tab.id)).toContain(now);
    expect(view.chosen).toEqual({ variantId: now, by: 'user' });
    expect(view.result).toMatchObject({ variantId: now, tab: { kind: 'switches' } });
    expect(view.result.variantReason).toEqual(reason('VARIANT_USER'));
    expect((await engines.setup(id, ask(ZULRAH, then))).chosen.variantId).toBe(now);
    // Where none is offered the stored id is no choice.
    const none = world({ account: holding('mid', { manual: { variantChoice: { [ZULRAH]: then } } }) });
    expect((await none.engines.setup(none.id, ask(ZULRAH))).chosen.by).toBe('default');
  });

  it('engines: selfCheck reports a doctored tab result, and a tab\'s extras held to checkInventory', async () => {
    // A tab that says it is its base; and the inventories below a tab of Zulrah marked as not
    // annotated, which checkInventory finds of each of the five.
    vi.mocked(buildSetup).mockImplementation((ctx, call, mode) => {
      const result = realSetups.buildSetup(ctx, call, mode);
      return call.tab?.id === RANGED_VOID && mode === 'bank' ? { ...result, variantId: VORKATH_RANGED } : result;
    });
    vi.mocked(annotateInventory).mockImplementation((grid, ctx, call, options) => {
      const result = realInventory.annotateInventory(grid, ctx, call, options);
      return call.variant === null && call.tab?.id === ZULRAH_RANGED_VOID ? { ...result, annotated: false } : result;
    });
    const { engines, id } = world({ account: holding('late') });

    const lines = await engines.selfCheck(id);

    expect(sorted(lines)).toEqual(sorted([
      `${VORKATH} ${RANGED_VOID} bank: tab: rule 20: the setup is ${VORKATH_RANGED}, and its tab ${RANGED_VOID}`,
      ...[1, 2, 3, 4, 5].map((n) => `${ZULRAH} ${ZULRAH_RANGED_VOID} other setups bank: inventory ${n}, grid: annotated is false, and should be true`),
    ]));
    // Every tab the bank is offered is built and checked once, in bank mode alone: Zulrah's four.
    const checked = vi.mocked(checkSetup).mock.calls.map(([result]) => result).filter((result) => result.tab);
    expect(checked.every((result) => result.mode === 'bank')).toBe(true);
    expect(checked.filter((result) => result.activityId === ZULRAH).map((result) => result.variantId)).toEqual([ZULRAH_SWITCHES, ZULRAH_RANGED_VOID, ZULRAH_RANGED_CRYSTAL, `set:void@Zulrah/Strategies#g2`]);
  });
});

// The Slayer task of the account: the view of the task, the setups of its activities, and what
// is built again when the account changes. Tasks are names of the game's own table with
// invented amounts; unless a test says otherwise the section comes from the exporter.
describe('engines: the Slayer task', () => {
  beforeEach(resetSpies);

  const SLAYER_VIEW_FIELDS = ['accountId', 'state', 'source', 'at', 'points', 'streak', 'unlocks', 'task', 'travelHint', 'missing'];
  const TASK_FIELDS = [
    'name', 'amount', 'initialAmount', 'master', 'location', 'tier', 'category', 'wikiPage', 'activityId', 'choices', 'opens', 'shown', 'monsters', 'canLag',
  ];
  const GENERIC_CHOICE = { id: 'generic', activityId: BLUE_DRAGONS, label: "Wiki's general Slayer setup", kind: 'task' };
  const VORKATH_CHOICE = { id: VORKATH, activityId: VORKATH, label: 'Vorkath (boss): wiki setup', kind: 'boss' };
  // An account that gains experience and uses up its inventory: what a kill changes.
  const fighting = (task = 'Blue dragons') => holding('mid', {
    skills: levels({ attack: 80, strength: 80, defence: 80, hitpoints: 80, slayer: 80 }),
    slayer: slayerTask(task),
    inventory: [{ id: SHARK, qty: 4 }, { id: ABYSSAL_WHIP, qty: 1 }],
  });
  const headOf = (view) => view.result.slots.head;
  const skipsOf = (slot) => slot.skipped.map((entry) => entry.reason);

  it('engines: new experience and a lower amount rebuild nothing', async () => {
    const account = fighting();
    const { engines, store, id } = world({ account });
    const before = await engines.slayer(id);
    const first = await engines.setup(id, ask(before.task.shown));
    const list = await engines.bosses(id);
    const counted = () => [summariseVariants, buildSetup, buildReadiness].map((spy) => vi.mocked(spy).mock.calls.length);
    const counts = counted();
    // The general tables of the task and the 13 bosses with a setup; one setup; 71 rows.
    expect(counts).toEqual([1 + GOLDEN_BOSSES.length, 1, BOSS_COUNT]);

    const killed = afterKill(account);
    store.byId.set(id, killed);
    expect(killed.sections.skills.value.attack).toEqual({ level: 80, xp: xpForLevel(80) + 300, rank: null });
    expect(killed.revision).toBeGreaterThan(account.revision);

    // The view is put together from the account as it is now.
    const after = await engines.slayer(id);
    expect(before.task.amount).toBe(100);
    expect(after.task.amount).toBe(99);
    expect(after.at).toBe(before.at + 5000);
    expect({ ...after, at: before.at, task: { ...after.task, amount: 100 } }).toEqual(before);
    // The setup and the list are the ones built before the kill.
    expect((await engines.setup(id, ask(after.task.shown))).result).toBe(first.result);
    expect(await engines.bosses(id)).toBe(list);
    expect(counted()).toEqual(counts);
  });

  it('engines: a kill that also changes an inventory stack rebuilds the one setup on screen and no boss row', async () => {
    const account = fighting();
    const { engines, store, id } = world({ account });
    await engines.slayer(id);
    const first = await engines.setup(id, ask(BLUE_DRAGONS));
    // From the bank GearScape packs the trip of the general table, with the account's Sharks (trip.js).
    const sharks = (result) => result.inventories[0].cells.filter((cell) => cell?.status === 'trip' && cell.chosen.wikiName === 'Shark').length;
    expect(first.result.inventories[0].label).toBe('Packed by GearScape');
    expect(sharks(first.result)).toBeGreaterThan(0);

    store.byId.set(id, afterKill(account, { stack: SHARK }));
    await engines.slayer(id);
    const second = await engines.setup(id, ask(BLUE_DRAGONS));

    // The owned pool reads the inventory: one shark less is another setup.
    expect(second.result).not.toBe(first.result);
    expect(activitiesOf(buildSetup)).toEqual([BLUE_DRAGONS, BLUE_DRAGONS]);
    expect(activitiesOf(summariseVariants)).toEqual([BLUE_DRAGONS, BLUE_DRAGONS]);
    // No row of the list is built before the list is asked for.
    expect(buildReadiness).not.toHaveBeenCalled();
    expect((await engines.bosses(id)).rows).toHaveLength(BOSS_COUNT);
    expect(buildReadiness).toHaveBeenCalledTimes(BOSS_COUNT);
  });

  it('engines: experience alone changes no row and no setup', async () => {
    const skills = levels(Object.fromEntries(SKILL_KEYS.map((skill) => [skill, 70])));
    const base = holding('mid', { skills, quests: { 'Dragon Slayer II': 'FINISHED' }, slayer: slayerTask('Blue dragons') });
    // 1,000 more in every skill: level 70 is 737,627 and level 71 is 814,445.
    const more = Object.fromEntries(Object.entries(skills).map(([skill, entry]) => [skill, { ...entry, xp: entry.xp + 1000, rank: 4321 }]));
    const raised = withSection(base, 'skills', { value: more });
    expect(xpForLevel(70) + 1000).toBeLessThan(xpForLevel(71));

    // Each account in engines of its own: nothing is taken from a cache.
    async function everything(account) {
      const { engines, id, settings } = world({ account });
      const views = [(await engines.bosses(id)).rows];
      for (const mode of MODES) {
        settings.mode = mode;
        for (const key of GOLDEN_BOSSES) {
          const { variants } = await engines.setup(id, ask(`boss:${key}`));
          for (const variant of variants) views.push(await engines.setup(id, ask(`boss:${key}`, variant.id)));
        }
        views.push(await engines.setup(id, ask(BLUE_DRAGONS)));
      }
      return views;
    }
    const before = await everything(base);
    const after = await everything(raised);

    // 71 rows in one list, and every variant of every boss with a setup, in both modes.
    expect(before).toHaveLength(1 + 2 * (BOSS_VARIANTS + 1));
    expect(after).toEqual(before);
    expect(accountDataKey(raised)).toBe(accountDataKey(base));
    // A level is read: one more of them is another list.
    const levelled = withSection(base, 'skills', { value: { ...skills, ranged: { level: 71, xp: xpForLevel(71), rank: null } } });
    expect((await everything(levelled))[0]).not.toEqual(before[0]);
  });

  it('engines: slayer() and a Slayer setup build no row of the boss list', async () => {
    const { engines, id } = world({ account: onTask('Blue dragons') });

    await engines.slayer(id);
    await engines.setup(id, ask(BLUE_DRAGONS));
    // Neither does the setup of one boss: it builds the summaries of that boss alone.
    await engines.setup(id, ask(VORKATH));

    expect(buildReadiness).not.toHaveBeenCalled();
    expect(activitiesOf(summariseVariants)).toEqual([BLUE_DRAGONS, VORKATH]);
    expect(activitiesOf(buildSetup)).toEqual([BLUE_DRAGONS, VORKATH]);
    // The list then builds the summaries of the other thirteen bosses, and not Vorkath's again.
    await engines.bosses(id);
    expect(buildReadiness).toHaveBeenCalledTimes(BOSS_COUNT);
    expect(activitiesOf(summariseVariants).filter((activityId) => activityId === VORKATH)).toHaveLength(1);
    expect(summariseVariants).toHaveBeenCalledTimes(1 + GOLDEN_BOSSES.length);
  });

  it('engines: the row "Killing" leaves out a monster page the list of travel pages names as gone', async () => {
    // Bloodthirst rockslug (Leagues IV, removed: its page carries the banner Gone) is a monster row
    // of the Rockslugs category in the fixture data.
    const pages = async (tables) => {
      const { engines, id } = world({ account: onTask('Rockslugs'), tables });
      return (await engines.slayer(id)).task.monsters.map((monster) => monster.page);
    };
    expect(await pages(fx.tables())).toEqual(['Rockslug', 'Giant rockslug', 'Bloodthirst rockslug']);
    const travelPages = { generatedAt: '2026-10-15', places: [], monsterPages: ['Giant rockslug', 'Rockslug'], konarAreas: [], goneMonsterPages: ['Bloodthirst rockslug'] };
    expect(await pages({ ...fx.tables(), travelPages })).toEqual(['Rockslug', 'Giant rockslug']);
  });

  it('engines: slayer() without a Slayer section says noSection', async () => {
    const { engines, id, datasets } = world({ account: holding('mid') });

    expect(await engines.slayer(id)).toEqual({
      accountId: id, state: 'noSection', source: null, at: null, points: null, streak: null, unlocks: null, task: null, travelHint: null, missing: [],
    });
    // No account, no view, and nothing is read for it.
    const asked = vi.spyOn(datasets, 'get');
    expect(await engines.slayer('rsn:nobody')).toBeNull();
    expect(await engines.chooseSlayerSetup('rsn:nobody', 'generic')).toBe(false);
    expect(asked).not.toHaveBeenCalled();
  });

  it('engines: slayer() without a task says noTask, with points and streak', async () => {
    const unlocks = { superiorCreatures: true, biggerAndBadder: false, broaderFletching: true };
    const account = holding('mid', { slayer: slayerTask(null, null, { points: 245, streak: 31, unlocks }) });
    const { engines, id } = world({ account });

    const view = await engines.slayer(id);

    expect(Object.keys(view)).toEqual(SLAYER_VIEW_FIELDS);
    expect(view).toEqual({
      accountId: id,
      state: 'noTask',
      source: 'exporter',
      at: account.sections.slayer.at,
      points: 245,
      streak: 31,
      // The unlocks the account has, in name order; one it has not is left out.
      unlocks: ['broaderFletching', 'superiorCreatures'],
      task: null,
      travelHint: null,
      missing: [],
    });

    // A name that was left beside an amount of 0 is no task either.
    const finished = world({ account: holding('mid', { slayer: slayerTask('Blue dragons', null, { amount: 0 }) }) });
    expect(await finished.engines.slayer(finished.id)).toMatchObject({ state: 'noTask', task: null, unlocks: null });
    // Points that are not known are not zero.
    const bare = world({ account: holding('mid', { slayer: { task: null, amount: 0 } }) });
    expect(await bare.engines.slayer(bare.id)).toMatchObject({ state: 'noTask', points: null, streak: null });
  });

  it('engines: slayer() for "Boss" without a boss says bossUnnamed and names no activity', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { engines, id } = world({ account: onTask('Boss', null, { master: 'Duradel', points: 12 }) });

    const view = await engines.slayer(id);

    expect(view).toMatchObject({ state: 'bossUnnamed', source: 'exporter', points: 12, missing: [] });
    // The task is there with what is known of it; which boss it is for is not.
    expect(view.task).toEqual({
      name: 'Boss',
      amount: 100,
      initialAmount: 150,
      master: 'Duradel',
      location: null,
      tier: null,
      category: null,
      wikiPage: null,
      activityId: null,
      choices: [],
      opens: null,
      shown: null,
      monsters: [],
      canLag: false,
    });
    // It is no unknown name: nothing is logged, and nothing can be chosen.
    expect(warned).not.toHaveBeenCalled();
    expect(await engines.chooseSlayerSetup(id, 'generic')).toBe(false);
    // It may be a task for any boss: no boss is on it, and none is on another.
    expect((await engines.bosses(id)).rows.every((row) => row.onTask === 'unknown')).toBe(true);
  });

  it('engines: a Trolls task is T1 and shows the tables of its task page', async () => {
    const account = onTask('Trolls', null, { master: 'Nieve', location: 'Death Plateau' });
    const { engines, id } = world({ account });

    const view = await engines.slayer(id);

    expect(Object.keys(view)).toEqual(SLAYER_VIEW_FIELDS);
    expect(Object.keys(view.task)).toEqual(TASK_FIELDS);
    expect(view).toMatchObject({ accountId: id, state: 'task', source: 'exporter', at: account.sections.slayer.at, points: 0, streak: 0, unlocks: null, missing: [] });
    expect(view.task).toMatchObject({
      name: 'Trolls',
      amount: 100,
      initialAmount: 150,
      master: 'Nieve',
      location: 'Death Plateau',
      tier: 'T1',
      category: 'Trolls',
      wikiPage: 'Slayer task/Trolls',
      activityId: TROLLS,
      // Nothing to choose: the wiki has no boss and no special monster for the task.
      choices: [],
      opens: TROLLS,
      shown: TROLLS,
      canLag: false,
    });
    expect(view.task.monsters.map((monster) => monster.page)).toContain('Mountain troll');
    for (const monster of view.task.monsters) expect(Object.keys(monster)).toEqual(['page', 'combatLevels', 'slayerLevel', 'attributes']);

    const setup = await engines.setup(id, ask(view.task.shown));
    expect(Object.keys(setup)).toEqual(['accountId', 'noPrices', 'activity', 'mode', 'variants', 'chosen', 'result', 'extras', 'taskSwitch', 'unusable', 'missing', 'prayer', 'pouchNote', 'magicUsage', 'liveIds']);
    expect(setup.activity).toEqual({
      id: TROLLS,
      kind: 'slayerTask',
      title: 'Trolls',
      pages: [{ title: 'Slayer task/Trolls', role: 'taskPage', revid: null, checkedAt: fx.FIXTURE_NOW, stale: false }],
    });
    expect(setup.variants.map((variant) => [variant.label, variant.source])).toEqual([
      ['Melee (Low level)', 'wiki'], ['Magic (Low level)', 'wiki'], ['Melee (Ice trolls)', 'wiki'], ['Melee (Mountain trolls)', 'wiki'], ['Magic', 'wiki'],
    ]);
    expect(setup.result).toMatchObject({ activityId: TROLLS, context: { onTask: true, taskName: 'Trolls' }, blockers: [] });
    expect(headOf(setup).pick).toMatchObject({ name: 'Slayer helmet (i)', wikiRow: 1 });
    // The switch "I am on a Slayer task for this boss" is for a boss: here the task is the account's own.
    expect(setup.taskSwitch).toBe(false);
    expect(await engines.selfCheck(id)).toEqual([]);
  });

  it('engines: a Blue dragons task shows the general setup and offers Vorkath', async () => {
    const { engines, id } = world({ account: onTask('Blue dragons') });

    const view = await engines.slayer(id);

    expect(view.task).toMatchObject({ name: 'Blue dragons', tier: 'T2', category: 'Blue Dragons', wikiPage: 'Slayer task/Blue dragons', activityId: BLUE_DRAGONS });
    expect(view.task.choices).toEqual([GENERIC_CHOICE, VORKATH_CHOICE]);
    // Vorkath is offered, and never opened by itself.
    expect(view.task.shown).toBe(BLUE_DRAGONS);
    expect(view.task.monsters.map((monster) => monster.page)).toEqual(['Blue dragon', 'Baby blue dragon', 'Brutal blue dragon', 'Vorkath']);

    const setup = await engines.setup(id, ask(view.task.shown));
    expect(setup.activity).toMatchObject({ id: BLUE_DRAGONS, kind: 'slayerTask', title: 'Blue Dragons' });
    expect(setup.activity.pages[0]).toEqual(GENERIC_PAGE);
    expect(setup.variants.map((variant) => variant.id).slice(0, 5)).toEqual([0, 1, 2, 3, 4].map((place) => `Slayer training#g${place}`));
    expect(setup.variants.slice(0, 5).every((variant) => variant.source === 'wikiGeneric')).toBe(true);
    expect(setup.chosen).toEqual({ variantId: GENERIC_MELEE, by: 'default' });
    expect(setup.result.notes[0]).toEqual(reason('VARIANT_GENERIC', { task: 'Blue Dragons' }));
    expect(setup.result.context).toMatchObject({ onTask: true, taskName: 'Blue Dragons' });
    expect(setup.taskSwitch).toBe(false);
  });

  it('engines: choosing Vorkath is stored for the task and shown from then on', async () => {
    const account = onTask('Blue dragons');
    const { engines, store, id } = world({ account });

    expect(await engines.chooseSlayerSetup(id, VORKATH)).toBe(true);

    expect(store.setManual.mock.calls).toEqual([[id, { slayerVariant: { 'blue dragons': VORKATH } }]]);
    expect(store.get(id).manual.slayerVariant).toEqual({ 'blue dragons': VORKATH });
    const view = await engines.slayer(id);
    expect(view.task).toMatchObject({ activityId: BLUE_DRAGONS, shown: VORKATH, choices: [GENERIC_CHOICE, VORKATH_CHOICE] });

    // The boss is shown as the Bosses view shows it, on the account's own task.
    const setup = await engines.setup(id, ask(view.task.shown, VORKATH_MELEE));
    expect(setup.activity).toMatchObject({ id: VORKATH, kind: 'boss' });
    expect(setup.result.context).toMatchObject({ onTask: true, taskName: 'Blue Dragons' });
    expect(headOf(setup).pick).toMatchObject({ name: 'Slayer helmet (i)', wikiRow: 1 });

    // A choice that is stored already is not stored again; the general setup can be chosen back.
    expect(await engines.chooseSlayerSetup(id, VORKATH)).toBe(true);
    expect(store.setManual).toHaveBeenCalledTimes(1);
    expect(await engines.chooseSlayerSetup(id, 'generic')).toBe(true);
    expect(store.get(id).manual.slayerVariant).toEqual({ 'blue dragons': 'generic' });
    expect((await engines.slayer(id)).task.shown).toBe(BLUE_DRAGONS);
    // The account object the store handed out before is left as it was.
    expect(account.manual.slayerVariant).toEqual({});
  });

  it("engines: an Aviansies task with a melee-heavy bank opens on the Aviansie table, the wiki's own table for the task", async () => {
    // The ruling on question Q3 of the stage 3a plan. The fixtures hold no Aviansie: two monster
    // pages of the category stand in for the wiki's, and the tables of the Basilisk Knight's page
    // for those of "Aviansie/Strategies", the page of the monster named like the category.
    const AVIANSIE = 'monster:aviansie';
    const GENERAL = 'slayer:aviansie';
    const base = datasetValues();
    const [model] = fx.monsterRows().filter((row) => row.categories.includes('Banshees'));
    const row = (page) => ({ ...model, page, sub: page, name: page, categories: ['Aviansie'] });
    const values = {
      ...base,
      monsters: { ...base.monsters, rows: [...base.monsters.rows, row('Aviansie'), row('Flight Kilisa')], categories: [...base.monsters.categories, 'Aviansie'] },
      'gear-tables': {
        pages: { ...base['gear-tables'].pages, 'Aviansie/Strategies': { ...fx.slayerPageEntry('Basilisk Knight/Strategies'), title: 'Aviansie/Strategies' } },
        order: [...base['gear-tables'].order, 'Aviansie/Strategies'],
      },
    };
    // The melee of the mid bank, with food and potions: no bow, no crossbow, no staff.
    const MELEE = 26;
    const melee = fixture('setup/banks.json').mid.items.slice(0, MELEE).concat(fixture('setup/banks.json').mid.items.filter((item) => ['Shark', 'Prayer potion(4)', 'Super combat potion(4)'].includes(item.name)));
    expect(melee.map((item) => item.name)).not.toContain('Toxic blowpipe#Charged');
    const account = holding('mid', { bank: melee.map(({ id, qty }) => ({ id, qty })), slayer: slayerTask('Aviansies') });
    const { engines, store, id } = world({ account, values });

    const view = await engines.slayer(id);
    expect(view.task).toMatchObject({ name: 'Aviansies', tier: 'T2', category: 'Aviansie', activityId: GENERAL, opens: AVIANSIE, shown: AVIANSIE });
    expect(view.task.choices).toEqual([
      { id: 'generic', activityId: GENERAL, label: "Wiki's general Slayer setup", kind: 'task' },
      { id: AVIANSIE, activityId: AVIANSIE, label: 'Aviansie: wiki setup', kind: 'monster' },
    ]);
    // The table that opens is the wiki's own, on the account's task, and nothing above it says
    // that the wiki has no gear table for the task.
    const own = await engines.setup(id, ask(view.task.shown));
    expect(own.activity).toMatchObject({ id: AVIANSIE, kind: 'monster', title: 'Aviansie' });
    expect(own.result.context).toMatchObject({ onTask: true });
    expect(codesOf(own.result.notes)).not.toContain('VARIANT_GENERIC');
    // The general tables are one click away, and say it no more than the own table does.
    const general = await engines.setup(id, ask(GENERAL));
    expect(general.variants.filter((variant) => variant.source === 'wikiGeneric')).toHaveLength(5);
    expect(codesOf(general.result.notes)).not.toContain('VARIANT_GENERIC');
    // Chosen by the user, the general setup is what the task shows from then on.
    expect(await engines.chooseSlayerSetup(id, 'generic')).toBe(true);
    expect(store.get(id).manual.slayerVariant).toEqual({ aviansie: 'generic' });
    expect((await engines.slayer(id)).task).toMatchObject({ opens: AVIANSIE, shown: GENERAL });

    // A boss, and a special monster of several, are never chosen for the user.
    const blue = world({ account: onTask('Blue dragons') });
    expect((await blue.engines.slayer(blue.id)).task).toMatchObject({ opens: BLUE_DRAGONS, shown: BLUE_DRAGONS });
    const basilisks = world({ account: onTask('Basilisks') });
    expect((await basilisks.engines.slayer(basilisks.id)).task).toMatchObject({ opens: 'slayer:basilisks', shown: 'slayer:basilisks' });
  });

  it('engines: a choice is stored next to those of other tasks, under the category an alias leads to', async () => {
    const stored = { 'blue dragons': VORKATH, trolls: 'generic' };
    const account = holding('mid', { slayer: slayerTask('Gargoyles'), manual: { slayerVariant: stored } });
    const { engines, store, id } = world({ account });

    expect((await engines.slayer(id)).task.choices.map((choice) => choice.id)).toEqual(['generic', 'boss:grotesque-guardians']);
    expect(await engines.chooseSlayerSetup(id, 'boss:grotesque-guardians')).toBe(true);

    expect(store.get(id).manual.slayerVariant).toEqual({ ...stored, gargoyles: 'boss:grotesque-guardians' });

    // A row the alias table does not have, typed for this test: "frost wyrms" are Blue Dragons.
    // The choice is the category's, whatever the game calls the task.
    const shipped = fx.tables();
    const row = { task: 'frost wyrms', category: 'Blue Dragons', basis: 'monsterCategory', source: 'https://oldschool.runescape.wiki/w/Test_page' };
    const doctored = { ...shipped, slayerTaskAliases: { ...shipped.slayerTaskAliases, categories: [...shipped.slayerTaskAliases.categories, row] } };
    const aliased = world({ account: holding('mid', { slayer: slayerTask('Frost wyrms'), manual: { slayerVariant: { 'blue dragons': VORKATH } } }), tables: doctored });
    const view = await aliased.engines.slayer(aliased.id);
    expect(view.task).toMatchObject({ name: 'Frost wyrms', tier: 'T2', category: 'Blue Dragons', activityId: BLUE_DRAGONS, shown: VORKATH });
    expect(await aliased.engines.chooseSlayerSetup(aliased.id, 'generic')).toBe(true);
    expect(aliased.store.get(aliased.id).manual.slayerVariant).toEqual({ 'blue dragons': 'generic' });
  });

  it('engines: a stored choice that is no choice of the task is ignored', async () => {
    const stored = { 'blue dragons': ZULRAH };
    const { engines, store, id } = world({ account: holding('mid', { slayer: slayerTask('Blue dragons'), manual: { slayerVariant: stored } }) });

    const view = await engines.slayer(id);

    expect(view.task.shown).toBe(BLUE_DRAGONS);
    expect(view.task.choices).toEqual([GENERIC_CHOICE, VORKATH_CHOICE]);
    // Ignored, not deleted.
    expect(store.setManual).not.toHaveBeenCalled();
    expect(store.get(id).manual.slayerVariant).toEqual(stored);

    // A choice of a task that has nothing to choose is ignored as well.
    const trolls = world({ account: holding('mid', { slayer: slayerTask('Trolls'), manual: { slayerVariant: { trolls: VORKATH } } }) });
    expect((await trolls.engines.slayer(trolls.id)).task.shown).toBe(TROLLS);
  });

  it('engines: chooseSlayerSetup refuses an activity the task does not offer, and any choice without a task', async () => {
    const { engines, store, id } = world({ account: onTask('Blue dragons') });

    // Offered are 'generic' and boss:vorkath.
    for (const choice of [ZULRAH, TROLLS, BLUE_DRAGONS, BASILISK_KNIGHT, 'Generic', '', null, undefined, 7, { id: VORKATH }]) {
      expect(await engines.chooseSlayerSetup(id, choice), String(choice)).toBe(false);
    }
    expect(store.setManual).not.toHaveBeenCalled();

    const idle = [
      world({ account: holding('mid') }),
      world({ account: holding('mid', { slayer: slayerTask(null) }) }),
      // A task that offers nothing has nothing to choose, its own setup included.
      world({ account: onTask('Trolls') }),
      world({ account: onTask('Frost wyrms') }),
    ];
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const { engines: other, store: otherStore, id: otherId } of idle) {
      expect(await other.chooseSlayerSetup(otherId, 'generic')).toBe(false);
      expect(await other.chooseSlayerSetup(otherId, VORKATH)).toBe(false);
      expect(otherStore.setManual).not.toHaveBeenCalled();
    }
  });

  it('engines: a boss task of the exporter opens the boss on task', async () => {
    const { engines, id } = world({ account: onTask('Boss', 'Zulrah') });

    const view = await engines.slayer(id);

    expect(view).toMatchObject({ state: 'task', source: 'exporter' });
    expect(view.task).toEqual({
      name: 'Zulrah',
      amount: 100,
      initialAmount: 150,
      master: null,
      location: null,
      tier: 'boss',
      category: null,
      wikiPage: 'Zulrah',
      activityId: ZULRAH,
      choices: [],
      opens: ZULRAH,
      shown: ZULRAH,
      monsters: [],
      canLag: false,
    });
    const setup = await engines.setup(id, ask(view.task.shown, ZULRAH_RANGED));
    expect(setup.result.context).toMatchObject({ onTask: true, taskName: 'Zulrah' });
    expect(headOf(setup).pick).toMatchObject({ name: 'Slayer helmet (i)', wikiRow: 1, wikiTier: 1 });
    expect(rowOf(await engines.bosses(id), 'zulrah').onTask).toBe(true);
    expect(await engines.selfCheck(id)).toEqual([]);
  });

  it('engines: the same boss task from the RuneLite config opens the same activity', async () => {
    const exporter = world({ account: onTask('Boss', 'Zulrah') });
    const account = fromRunelite(onTask('Zulrah'));
    const { engines, id } = world({ account });

    const view = await engines.slayer(id);

    expect(view).toMatchObject({ state: 'task', source: 'runelite', at: account.sections.slayer.at });
    // The config is read when RuneLite writes it, which can be minutes after the task was given.
    expect(view.task).toEqual({ ...(await exporter.engines.slayer(exporter.id)).task, canLag: true });
    const setup = await engines.setup(id, ask(view.task.shown, ZULRAH_RANGED));
    expect(setup.result).toEqual((await exporter.engines.setup(exporter.id, ask(ZULRAH, ZULRAH_RANGED))).result);
    expect(headOf(setup).pick).toMatchObject({ name: 'Slayer helmet (i)' });
  });

  it('engines: an unknown task name shows slayer:unknown with its raw name and is logged once', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { engines, id } = world({ account: onTask('Frost  wyrms ') });

    const view = await engines.slayer(id);
    await engines.slayer(id);
    await engines.setup(id, ask(view.task.shown));

    expect(view).toMatchObject({ state: 'task', missing: [] });
    // The name as the account holds it, tidied and nothing else.
    expect(view.task).toMatchObject({
      name: 'Frost wyrms', amount: 100, tier: 'T4', category: null, wikiPage: null, activityId: UNKNOWN_TASK, choices: [], opens: UNKNOWN_TASK, shown: UNKNOWN_TASK, monsters: [],
    });
    expect(warned.mock.calls).toEqual([['Slayer task without data:', 'Frost wyrms']]);
    // Another name is another line; a name the data knows is none.
    const other = world({ account: onTask('Sea snakes') });
    await other.engines.slayer(other.id);
    const known = world({ account: onTask('Trolls') });
    await known.engines.slayer(known.id);
    expect(warned.mock.calls.map(([, name]) => name)).toEqual(['Frost wyrms', 'Sea snakes']);
  });

  it('engines: the setup of an unknown task is built on task', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { engines, id } = world({ account: onTask('Frost wyrms') });

    const setup = await engines.setup(id, ask(UNKNOWN_TASK, GENERIC_MELEE));

    expect(setup.activity).toEqual({ id: UNKNOWN_TASK, kind: 'slayerTask', title: 'Unknown task', pages: [GENERIC_PAGE] });
    expect(setup.result.context).toMatchObject({ onTask: true, taskName: 'Frost wyrms' });
    // The account is on that task, whatever it is called: the helmet works.
    expect(headOf(setup).pick).toMatchObject({ name: 'Slayer helmet (i)', wikiRow: 1 });
    expect(codesOf(headOf(setup).details)).toContain('EFFECT');
    expect(setup.result.notes[0]).toEqual(reason('SLAYER_UNKNOWN_TASK', { name: 'Frost wyrms' }));
    expect(setup.result.notes).toContainEqual(reason('ON_TASK', { task: 'Frost wyrms' }));
    const skipped = Object.values(setup.result.slots).flatMap(skipsOf);
    expect(codesOf(skipped)).not.toContain('SKIP_NOT_ON_TASK');
    expect(vi.mocked(buildSetup).mock.calls[0][1]).toMatchObject({
      taskCtx: { onTask: true, taskName: 'Frost wyrms', category: null },
      task: { name: 'Frost wyrms', tier: 'T4', master: null, location: null, unknownName: 'Frost wyrms' },
      wilderness: false,
      monster: null,
    });
    expect(await engines.selfCheck(id, { scope: 'task' })).toEqual([]);

    // Asked for by an account that is on a task the data knows, it is for a task all the same (A2),
    // which has no name, and nothing is said of the account's own.
    const banshees = world({ account: onTask('Banshees') });
    const other = await banshees.engines.setup(banshees.id, ask(UNKNOWN_TASK, GENERIC_MELEE));
    expect(other.result.context).toMatchObject({ onTask: true, taskName: null, ownTask: false });
    expect(headOf(other).pick).toMatchObject({ name: 'Slayer helmet (i)', wikiRow: 1 });
    expect(other.result.notes).toContainEqual(reason('TASK_FOR', {}));
    expect(codesOf(other.result.notes)).not.toContain('SLAYER_UNKNOWN_TASK');
    expect(codesOf(other.result.notes)).not.toContain('ON_TASK');
    expect(vi.mocked(buildSetup).mock.calls.at(-1)[1]).toMatchObject({ task: null, wilderness: false });
  });

  it('engines: a boss name left over beside another task opens the task, not the boss', async () => {
    // The exporter can leave the boss of an earlier boss task in its file.
    const { engines, id } = world({ account: onTask('Blue Dragons', 'Zulrah') });

    const view = await engines.slayer(id);

    expect(view.task).toMatchObject({ name: 'Blue Dragons', tier: 'T2', category: 'Blue Dragons', activityId: BLUE_DRAGONS, shown: BLUE_DRAGONS });
    expect(view.task.choices).toEqual([GENERIC_CHOICE, VORKATH_CHOICE]);
    const list = await engines.bosses(id);
    expect(rowOf(list, 'zulrah').onTask).toBe(false);
    expect(rowOf(list, 'vorkath').onTask).toBe(true);
    expect((await engines.setup(id, ask(ZULRAH, ZULRAH_RANGED))).result.context).toMatchObject({ onTask: false, taskName: 'Blue Dragons' });
  });

  it('engines: a Dagannoth Kings task opens one setup and offers no choice; a Venenatis task offers Venenatis and Spindel', async () => {
    const kings = world({ account: onTask('Boss', 'Dagannoth Kings') });

    const kingsView = await kings.engines.slayer(kings.id);

    // The three kings share one strategy page: one setup, of the first of them in the table. The
    // task is called what it is, and the wiki link opens the page the three share, not Prime's.
    expect(kingsView.task).toMatchObject({
      name: 'Dagannoth Kings', tier: 'boss', category: null, wikiPage: 'Dagannoth Kings/Strategies', activityId: 'boss:dagannoth-prime', choices: [], opens: 'boss:dagannoth-prime', shown: 'boss:dagannoth-prime',
    });
    const prime = await kings.engines.setup(kings.id, ask('boss:dagannoth-prime'));
    expect(prime.activity.pages.map((page) => page.title)).toEqual(['Dagannoth Kings/Strategies']);
    // The setup speaks of the Dagannoth Kings task, which counts for all three; the boss's own
    // name stays the title of its activity.
    expect(prime.result.context).toMatchObject({ onTask: true, taskName: 'Dagannoth Kings' });
    expect(prime.activity.title).toBe('Dagannoth Prime');
    expect(vi.mocked(buildSetup).mock.calls.at(-1)[1].task).toMatchObject({ name: 'Dagannoth Kings', tier: 'boss' });
    for (const note of prime.result.notes.filter((entry) => entry.code === 'ON_TASK')) expect(note.params.task).toBe('Dagannoth Kings');
    // The task counts for the other two as well.
    const list = await kings.engines.bosses(kings.id);
    expect(['dagannoth-prime', 'dagannoth-rex', 'dagannoth-supreme'].map((key) => rowOf(list, key).onTask)).toEqual([true, true, true]);

    // Spindel stands before Venenatis in the boss table; the task opens the boss it names.
    const venenatis = world({ account: fromRunelite(onTask('Venenatis')) });
    const view = await venenatis.engines.slayer(venenatis.id);
    expect(fx.tables().bossKeys.rows.map((row) => row.key).filter((key) => ['venenatis', 'spindel'].includes(key))).toEqual(['spindel', 'venenatis']);
    expect(view.task).toMatchObject({ name: 'Venenatis', tier: 'boss', wikiPage: 'Venenatis', activityId: 'boss:venenatis', shown: 'boss:venenatis', canLag: true });
    // Two pages: the link stays that of the boss the task opens.
    expect(view.task.choices).toEqual([
      { id: 'generic', activityId: 'boss:venenatis', label: 'Venenatis (boss): wiki setup', kind: 'boss' },
      { id: 'boss:spindel', activityId: 'boss:spindel', label: 'Spindel (boss): wiki setup', kind: 'boss' },
    ]);
    expect(await venenatis.engines.chooseSlayerSetup(venenatis.id, 'boss:spindel')).toBe(true);
    expect(venenatis.store.get(venenatis.id).manual.slayerVariant).toEqual({ venenatis: 'boss:spindel' });
    expect((await venenatis.engines.slayer(venenatis.id)).task.shown).toBe('boss:spindel');
    // The fixtures hold neither strategy page: the boss is there, its setup is not.
    expect(await venenatis.engines.setup(venenatis.id, ask('boss:spindel'))).toMatchObject({ activity: { id: 'boss:spindel', kind: 'boss', title: 'Spindel' }, result: null });
  });

  it('engines: on a Kalphites task from the RuneLite config the general setup wears the Slayer helmet (i)', async () => {
    const { engines, id } = world({ account: fromRunelite(onTask('Kalphites')) });

    const view = await engines.slayer(id);

    // The game's name leads to the wiki's category through the alias table.
    expect(view.task).toMatchObject({ name: 'Kalphites', tier: 'T3', category: 'Kalphite', wikiPage: 'Slayer task/Kalphites', activityId: 'slayer:kalphite', choices: [], canLag: true });
    const setup = await engines.setup(id, ask(view.task.shown, GENERIC_MELEE));
    expect(setup.result.context).toMatchObject({ onTask: true, taskName: 'Kalphite' });
    expect(headOf(setup).pick).toMatchObject({ name: 'Slayer helmet (i)', wikiRow: 1 });
    expect(setup.result.notes).toContainEqual(reason('ON_TASK', { task: 'Kalphite' }));
    expect(vi.mocked(buildSetup).mock.calls[0][1].taskCtx).toEqual({ onTask: true, taskName: 'Kalphite', category: 'Kalphite' });
  });

  it('engines: a Slayer setup is for its task, whatever task the account is on', async () => {
    const { engines, id } = world({ account: onTask('Banshees', null, { master: 'Krystilia', location: 'Slayer Tower' }) });

    const setup = await engines.setup(id, ask(TROLLS, TROLLS_MOUNTAIN));

    expect(setup.result.context).toMatchObject({ onTask: true, taskName: 'Trolls', ownTask: false });
    expect(headOf(setup).pick).toMatchObject({ name: 'Slayer helmet (i)' });
    expect(codesOf(headOf(setup).details)).toContain('EFFECT');
    expect(setup.result.notes).toContainEqual(reason('TASK_FOR', { task: 'Trolls' }));
    // Nothing of the account's task is said of a setup that is not shown for it.
    expect(vi.mocked(buildSetup).mock.calls[0][1]).toMatchObject({ taskCtx: { onTask: true, taskName: 'Trolls', category: 'Trolls', own: false }, task: null, wilderness: false, wildernessTask: false });
    expect(codesOf(setup.result.notes)).not.toContain('WILDERNESS_TASK');
    expect(codesOf(setup.result.notes)).not.toContain('ON_TASK');
    expect(setup.taskSwitch).toBe(false);

    // Without a task at all, and without a Slayer section, it is the same setup: the picks, the
    // coverage of every table and the table shown first are those of the account on the task.
    const trolls = world({ account: onTask('Trolls') });
    const own = await trolls.engines.setup(trolls.id, ask(TROLLS, TROLLS_MOUNTAIN));
    expect(own.result.context).toMatchObject({ onTask: true, taskName: 'Trolls' });
    expect(own.result.context).not.toHaveProperty('ownTask');
    expect(own.result.notes).toContainEqual(reason('ON_TASK', { task: 'Trolls' }));
    for (const [account, ownTask] of [[holding('mid', { slayer: slayerTask(null) }), false], [holding('mid'), 'unknown']]) {
      const idle = world({ account });
      const view = await idle.engines.setup(idle.id, ask(TROLLS, TROLLS_MOUNTAIN));
      expect(view.result.context).toMatchObject({ onTask: true, taskName: 'Trolls', ownTask });
      expect(view.result.slots).toEqual(own.result.slots);
      expect(view.variants).toEqual(own.variants);
      expect(codesOf(view.result.notes)).not.toContain('ON_TASK_UNKNOWN');
    }
    // Recommended says the task the setup is for as well.
    const wiki = world({ account: holding('mid', { slayer: slayerTask(null) }), mode: 'recommended' });
    const recommended = await wiki.engines.setup(wiki.id, ask(TROLLS, TROLLS_MOUNTAIN));
    expect(recommended.result.notes).toContainEqual(reason('TASK_FOR', { task: 'Trolls', mode: 'recommended' }));
  });

  it('engines: a boss that is only fought on a Slayer task has its setup for one, no switch, and a line that says why', async () => {
    const accounts = [
      [holding('mid', { slayer: slayerTask(null) }), false],
      [onTask('Banshees'), false],
      [holding('mid'), 'unknown'],
    ];
    const built = new Set();
    for (const key of ['abyssal-sire', 'alchemical-hydra', 'grotesque-guardians']) {
      for (const [account, ownTask] of accounts) {
        for (const mode of ['bank', 'recommended']) {
          const { engines, id } = world({ account, mode });
          const first = await engines.setup(id, ask(`boss:${key}`));
          if (first.result !== null) built.add(key);
          for (const { id: variantId } of first.variants) {
            // The switch on changes nothing: the setup is the one without it.
            const view = await engines.setup(id, ask(`boss:${key}`, variantId));
            expect(await engines.setup(id, ask(`boss:${key}`, variantId, true))).toEqual(view);
            expect(view.taskSwitch, `${key} ${variantId}`).toBe(false);
            expect(view.result.context).toMatchObject({ onTask: true, ownTask });
            expect(view.result.notes.filter((note) => ['TASK_ONLY', 'TASK_FOR', 'ON_TASK', 'ON_TASK_UNKNOWN'].includes(note.code))).toEqual([reason('TASK_ONLY')]);
            if (mode === 'bank') expect(codesOf(Object.values(view.result.slots).flatMap(skipsOf))).not.toContain('SKIP_NOT_ON_TASK');
          }
        }
      }
    }
    expect([...built]).toEqual(['abyssal-sire', 'alchemical-hydra', 'grotesque-guardians']);
  });

  it('engines: the list says of such a boss what the account lacks, and counts its gear as on a task', async () => {
    const idle = world({ account: holding('mid', { slayer: slayerTask(null) }) });
    const unsynced = world({ account: holding('mid') });
    const list = await idle.engines.bosses(idle.id);
    const onTheTask = world({ account: onTask('Boss', 'Abyssal Sire') });
    const own = await onTheTask.engines.bosses(onTheTask.id);

    for (const key of ['abyssal-sire', 'alchemical-hydra', 'grotesque-guardians']) {
      const row = rowOf(list, key);
      expect(row.onTask, key).toBe(false);
      expect(row.hard.find((each) => each.req.t === 'slayerTask').status, key).toBe('unmet');
      expect(row.state, key).toBe('locked');
      expect(rowOf(await unsynced.engines.bosses(unsynced.id), key).onTask, key).toBe('unknown');
      // The figure of the row is that of the setup on its page.
      const view = await idle.engines.setup(idle.id, ask(`boss:${key}`));
      if (view.result !== null) expect(row.gear.coverage, key).toBe(view.variants.find((variant) => variant.isDefault).coverage);
    }
    expect(rowOf(own, 'abyssal-sire').onTask).toBe(true);
    expect(rowOf(own, 'abyssal-sire').gear).toEqual(rowOf(list, 'abyssal-sire').gear);
    const sire = await onTheTask.engines.setup(onTheTask.id, ask('boss:abyssal-sire'));
    expect(sire.result.context).toMatchObject({ onTask: true, taskName: 'Abyssal Sire' });
    expect(sire.result.context).not.toHaveProperty('ownTask');
    expect(sire.result.notes).toContainEqual(reason('TASK_ONLY'));
    expect(await idle.engines.selfCheck(idle.id)).toEqual([]);
  });

  it('engines: the strategy page of a special monster is built on task when the task is its category', async () => {
    const { engines, id } = world({ account: onTask('Basilisks') });

    const view = await engines.slayer(id);
    expect(view.task.choices).toEqual([
      { id: 'generic', activityId: 'slayer:basilisks', label: "Wiki's general Slayer setup", kind: 'task' },
      { id: BASILISK_KNIGHT, activityId: BASILISK_KNIGHT, label: 'Basilisk Knight: wiki setup', kind: 'monster' },
    ]);

    const setup = await engines.setup(id, ask(BASILISK_KNIGHT));
    expect(setup.activity).toMatchObject({ id: BASILISK_KNIGHT, kind: 'monster', title: 'Basilisk Knight' });
    expect(setup.activity.pages.map((page) => [page.title, page.role])).toEqual([['Basilisk Knight/Strategies', 'strategy']]);
    expect(setup.result.context).toMatchObject({ onTask: true, taskName: 'Basilisks' });
    expect(setup.taskSwitch).toBe(false);
    expect(vi.mocked(buildSetup).mock.calls[0][1]).toMatchObject({
      taskCtx: { onTask: true, taskName: 'Basilisks', category: 'Basilisks' },
      task: { name: 'Basilisks', tier: 'T2', unknownName: null },
    });
    // For an account on another task it is the page of a monster it is not asked to kill.
    const trolls = world({ account: onTask('Trolls') });
    expect((await trolls.engines.setup(trolls.id, ask(BASILISK_KNIGHT))).result.context).toMatchObject({ onTask: false, taskName: 'Trolls' });
    expect(await engines.selfCheck(id, { scope: 'task' })).toEqual([]);
  });

  it("engines: Krystilia's task opens on the Wilderness table; the same task without a master does not", async () => {
    const hers = world({ account: onTask('Banshees', null, { master: 'Krystilia' }) });
    const plain = world({ account: onTask('Banshees') });
    const wildernessOf = (view) => view.variants.find((variant) => variant.id === GENERIC_WILDERNESS);

    const forced = await hers.engines.setup(hers.id, ask('slayer:banshees'));
    const usual = await plain.engines.setup(plain.id, ask('slayer:banshees'));

    expect(forced.chosen).toEqual({ variantId: GENERIC_WILDERNESS, by: 'default' });
    expect(wildernessOf(forced)).toMatchObject({ label: 'Ranged (Wilderness Slayer)', forced: true, avoid: false, isDefault: true });
    expect(forced.result.notes).toContainEqual(reason('WILDERNESS_TASK', { master: 'Krystilia' }));
    expect(vi.mocked(buildSetup).mock.calls[0][1]).toMatchObject({ zone: 'task', wilderness: true, wildernessTask: true, task: { name: 'Banshees', tier: 'T3', master: 'Krystilia' } });

    expect(usual.chosen).toEqual({ variantId: GENERIC_MELEE, by: 'default' });
    expect(wildernessOf(usual)).toMatchObject({ forced: false, avoid: true, isDefault: false });
    expect(codesOf(usual.result.notes)).not.toContain('WILDERNESS_TASK');
    expect(vi.mocked(buildSetup).mock.calls[1][1]).toMatchObject({ zone: null, wilderness: false, wildernessTask: false, task: { name: 'Banshees', tier: 'T3', master: null } });
    // Any other master is none of hers, in whatever case her name is written.
    const other = world({ account: onTask('Banshees', null, { master: 'Duradel' }) });
    expect((await other.engines.setup(other.id, ask('slayer:banshees'))).chosen.variantId).toBe(GENERIC_MELEE);
    const shouted = world({ account: onTask('Banshees', null, { master: 'KRYSTILIA' }) });
    expect((await shouted.engines.setup(shouted.id, ask('slayer:banshees'))).chosen.variantId).toBe(GENERIC_WILDERNESS);
  });

  it('engines: a picked monster counts only when it is a monster of the task', async () => {
    const { engines, id } = world({ account: onTask('Lizards') });
    const lineOf = (view) => view.result.required.find((line) => line.ref?.wikiName === 'Ice cooler');
    const said = (view) => view.result.blockers.filter((entry) => entry.code === 'MISSING_REQUIRED');

    const none = await engines.setup(id, ask('slayer:lizards', GENERIC_MELEE));
    const desert = await engines.setup(id, askWith('slayer:lizards', 'Desert Lizard', GENERIC_MELEE));
    const stranger = await engines.setup(id, askWith('slayer:lizards', 'Vorkath', GENERIC_MELEE));

    // Only the Desert Lizard needs an Ice cooler, which the mid bank does not hold.
    expect(lineOf(none)).toMatchObject({ against: 'Desert Lizard', conditional: true });
    expect(said(none)).toEqual([]);
    expect(lineOf(desert)).toMatchObject({ against: 'Desert Lizard', conditional: false, status: 'missing' });
    expect(said(desert)).toEqual([reason('MISSING_REQUIRED', { against: 'Desert Lizard', anyOf: ['Ice cooler'], strength: 'required' })]);
    expect(desert.variants.every((variant) => variant.missingRequired.length === 1)).toBe(true);
    // A monster of another task is no monster picked: the setup is the one without a pick.
    expect(lineOf(stranger)).toMatchObject({ conditional: true });
    expect(stranger.result).toBe(none.result);
    expect(stranger.variants).toBe(none.variants);
    expect(vi.mocked(buildSetup).mock.calls.map(([, call]) => call.monster)).toEqual([null, 'Desert Lizard']);
    // A setup is kept per monster.
    expect((await engines.setup(id, askWith('slayer:lizards', 'Desert Lizard', GENERIC_MELEE))).result).toBe(desert.result);
    // A monster counts for a task alone: a boss's page is about the boss.
    await engines.setup(id, askWith(VORKATH, 'Vorkath', VORKATH_MELEE));
    expect(vi.mocked(buildSetup).mock.calls.at(-1)[1].monster).toBeNull();
  });

  it('engines: chooseVariant stores a variant of a Slayer activity and of a monster activity', async () => {
    const { engines, store, id } = world({ account: onTask('Blue dragons') });
    const knight = 'Basilisk Knight/Strategies#g0';

    expect(await engines.chooseVariant(id, BLUE_DRAGONS, GENERIC_RANGED)).toBe(true);
    expect(await engines.chooseVariant(id, BASILISK_KNIGHT, knight)).toBe(true);
    expect(await engines.chooseVariant(id, UNKNOWN_TASK, GENERIC_WILDERNESS)).toBe(true);
    expect(await engines.chooseVariant(id, VORKATH, VORKATH_MELEE)).toBe(true);

    expect(store.get(id).manual.variantChoice).toEqual({
      [BLUE_DRAGONS]: GENERIC_RANGED, [BASILISK_KNIGHT]: knight, [UNKNOWN_TASK]: GENERIC_WILDERNESS, [VORKATH]: VORKATH_MELEE,
    });
    expect((await engines.setup(id, ask(BLUE_DRAGONS))).chosen).toEqual({ variantId: GENERIC_RANGED, by: 'user' });
    expect((await engines.setup(id, ask(BASILISK_KNIGHT))).chosen).toEqual({ variantId: knight, by: 'user' });
    // The general tables of another task are another activity: its choice is its own.
    expect((await engines.setup(id, ask(TROLLS))).chosen.by).toBe('default');

    // A variant the activity does not have, and an activity the data does not have.
    store.setManual.mockClear();
    for (const [activityId, variantId] of [
      [BLUE_DRAGONS, VORKATH_MELEE], [BLUE_DRAGONS, 'Slayer training#g9'], [BASILISK_KNIGHT, GENERIC_MELEE],
      ['slayer:nothing', GENERIC_MELEE], ['monster:nobody', knight], ['slayer:Blue Dragons', GENERIC_MELEE], ['slayer:', GENERIC_MELEE],
    ]) {
      expect(await engines.chooseVariant(id, activityId, variantId), `${activityId} ${variantId}`).toBe(false);
    }
    expect(store.setManual).not.toHaveBeenCalled();
  });

  it('engines: setup() answers null for the id of no activity, of whatever kind', async () => {
    const { engines, id } = world({ account: onTask('Blue dragons') });

    for (const activityId of ['slayer:nothing', 'slayer:Blue Dragons', 'slayer:', 'slayer:bosses', 'monster:nobody', 'monster:vorkath', 'monster:', 'quest:x']) {
      expect(await engines.setup(id, ask(activityId)), activityId).toBeNull();
    }
    expect(buildSetup).not.toHaveBeenCalled();
  });

  it('engines: without slayer-tasks the view names it and Trolls is still T1', async () => {
    const { engines, id } = world({ account: onTask('Trolls'), without: ['slayer-tasks'] });

    const view = await engines.slayer(id);

    expect(view.missing).toEqual(['slayer-tasks']);
    // The gear tables hold the task page too: its tables are found by its title.
    expect(view.task).toMatchObject({ tier: 'T1', category: 'Trolls', wikiPage: 'Slayer task/Trolls', activityId: TROLLS });
    const setup = await engines.setup(id, ask(TROLLS));
    expect(setup.missing).toEqual(['slayer-tasks']);
    expect(setup.result).toMatchObject({ activityId: TROLLS, context: { onTask: true } });
    // A task without tables of its own still has the general ones, and no task page.
    const banshees = world({ account: onTask('Banshees'), without: ['slayer-tasks'] });
    expect((await banshees.engines.slayer(banshees.id)).task).toMatchObject({ tier: 'T3', wikiPage: 'Banshee', activityId: 'slayer:banshees' });
    expect((await banshees.engines.setup(banshees.id, ask('slayer:banshees'))).chosen.variantId).toBe(GENERIC_MELEE);
    expect((await engines.bosses(id)).missing).toEqual(['slayer-tasks']);
  });

  it('engines: without gear-tables the view has its task and the setup no result', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const without of [['gear-tables'], ['equipment', 'aliases']]) {
      const { engines, id } = world({ account: onTask('Trolls'), without });

      const view = await engines.slayer(id);

      expect(view.missing, without[0]).toEqual(without);
      // The card is whole: the task, what is left of it and what it is.
      expect(view.task, without[0]).toMatchObject({ name: 'Trolls', amount: 100, initialAmount: 150, category: 'Trolls', activityId: TROLLS, shown: TROLLS });
      expect(view.task.monsters.length, without[0]).toBeGreaterThan(0);
      expect(await engines.setup(id, ask(TROLLS)), without[0]).toMatchObject({
        activity: { id: TROLLS, kind: 'slayerTask', title: 'Trolls', pages: [] }, variants: [], chosen: null, result: null, extras: [], taskSwitch: false, missing: without,
      });
      // The same for a task without data, under the title its setup has with the gear tables.
      const unknown = world({ account: onTask('Frost wyrms'), without });
      expect((await unknown.engines.slayer(unknown.id)).task, without[0]).toMatchObject({ tier: 'T4', activityId: UNKNOWN_TASK });
      expect(await unknown.engines.setup(unknown.id, ask(UNKNOWN_TASK)), without[0]).toMatchObject({
        activity: { id: UNKNOWN_TASK, kind: 'slayerTask', title: 'Unknown task', pages: [] }, result: null,
      });
      expect(await engines.selfCheck(id), without[0]).toEqual([]);
    }
    expect(parsePage).not.toHaveBeenCalled();
    // The general setups of the skills need no gear page, only the equipment data.
    expect(new Set(activitiesOf(buildSetup).map((activityId) => activityId.split(':')[0]))).toEqual(new Set(['skilling']));
    expect(buildSetup).toHaveBeenCalledTimes(2 * GENERAL_SETUPS);
  });

  it('engines: without monsters a task is shown without a tier, is not called unknown and is not logged; a boss task still opens its boss', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { engines, id } = world({ account: onTask('Blue dragons', null, { master: 'Vannaka', location: 'Taverley Dungeon' }), without: ['monsters'] });

    const view = await engines.slayer(id);

    expect(view).toMatchObject({ state: 'task', missing: ['monsters'] });
    expect(view.task).toEqual({
      name: 'Blue dragons',
      amount: 100,
      initialAmount: 150,
      master: 'Vannaka',
      location: 'Taverley Dungeon',
      tier: null,
      category: null,
      wikiPage: null,
      activityId: null,
      choices: [],
      opens: null,
      shown: null,
      monsters: [],
      canLag: false,
    });
    expect(warned).not.toHaveBeenCalled();
    expect(await engines.chooseSlayerSetup(id, 'generic')).toBe(false);
    // No category is known, so the task has no activity to ask for.
    expect(await engines.setup(id, ask(BLUE_DRAGONS))).toBeNull();
    // The setup of a task without data is not known to be this task's: it is for a task without a name.
    const unknown = await engines.setup(id, ask(UNKNOWN_TASK, GENERIC_MELEE));
    expect(unknown.result.context).toMatchObject({ onTask: true, taskName: null, ownTask: 'unknown' });
    expect(codesOf(unknown.result.notes)).not.toContain('SLAYER_UNKNOWN_TASK');
    expect(codesOf(unknown.result.notes)).not.toContain('ON_TASK');
    expect(vi.mocked(buildSetup).mock.calls[0][1]).toMatchObject({ task: null, wilderness: false });
    expect(await engines.selfCheck(id)).toEqual([]);

    // A boss task needs the boss table alone.
    const boss = world({ account: onTask('Boss', 'Zulrah'), without: ['monsters'] });
    expect((await boss.engines.slayer(boss.id)).task).toMatchObject({ name: 'Zulrah', tier: 'boss', activityId: ZULRAH, shown: ZULRAH });
    const zulrah = await boss.engines.setup(boss.id, ask(ZULRAH, ZULRAH_RANGED));
    expect(zulrah.result.context).toMatchObject({ onTask: true, taskName: 'Zulrah' });
    expect(headOf(zulrah).pick).toMatchObject({ name: 'Slayer helmet (i)' });
    expect(warned).not.toHaveBeenCalled();
  });

  it('engines: on a first start without a connection the view has the task and nothing else', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { engines, id } = world({ account: onTask('Blue dragons'), without: ALL_DATASETS });

    const view = await engines.slayer(id);

    expect(view.missing).toEqual(LIST_DATASETS);
    expect(view.task).toMatchObject({ name: 'Blue dragons', amount: 100, tier: null, activityId: null, shown: null });
    expect(await engines.setup(id, ask(UNKNOWN_TASK))).toMatchObject({ result: null, missing: [...LIST_DATASETS, 'prices'] });
    expect(await engines.selfCheck(id, { scope: 'task' })).toEqual([]);
    expect(warned).not.toHaveBeenCalled();
  });

  it('engines: the boss list marks the boss of the current task', async () => {
    const marks = async (account) => {
      const { engines, id } = world({ account });
      const { rows } = await engines.bosses(id);
      return { rows, on: sorted(rows.filter((row) => row.onTask === true).map((row) => row.key)), other: rows.filter((row) => row.onTask === false).length };
    };

    // A boss task: that boss, and every other boss is on another task.
    expect(await marks(onTask('Boss', 'Zulrah'))).toMatchObject({ on: ['zulrah'], other: BOSS_COUNT - 1 });
    // A category task: the bosses whose own monsters carry the category.
    expect(await marks(onTask('Blue dragons'))).toMatchObject({ on: ['vorkath'], other: BOSS_COUNT - 1 });
    expect(await marks(onTask('Trolls'))).toMatchObject({ on: [], other: BOSS_COUNT });
    // No task: no boss is on one. No Slayer section: that is not known of any.
    expect(await marks(holding('mid', { slayer: slayerTask(null) }))).toMatchObject({ on: [], other: BOSS_COUNT });
    const unsynced = await marks(holding('mid'));
    expect(unsynced.rows.every((row) => row.onTask === 'unknown')).toBe(true);
    // The mark is what the row was built with.
    for (const row of unsynced.rows) expect(Object.keys(row).at(-1), row.key).toBe('onTask');
  });

  it("engines: the row of a boss and its setup are built from one call when the boss is a choice of Krystilia's task", async () => {
    const KRIL = 'boss:kril-tsutsaroth';
    const { engines, id } = world({ account: onTask('Greater demons', null, { master: 'Krystilia' }) });

    const view = await engines.slayer(id);
    expect(view.task.choices.map((choice) => choice.id)).toEqual(['generic', KRIL]);
    const row = rowOf(await engines.bosses(id), 'kril-tsutsaroth');
    const setup = await engines.setup(id, ask(KRIL));

    // One call for the boss. The list reads its summaries; the setup, a Wilderness setup on a task
    // of Krystilia's, those of the same call with the risk profile of the settings (Wilderness plan
    // D17): its strip and its default are worked out under the rule, which the list leaves out.
    const calls = vi.mocked(summariseVariants).mock.calls.filter(([, call]) => call.activity.id === KRIL);
    expect(calls).toHaveLength(2);
    const [, call] = calls[0];
    expect(calls[1][1]).toEqual({ ...call, risk: { zone: 'task', kept: 3, limit: 25000, on: true } });
    expect(call).toMatchObject({
      taskCtx: { onTask: true, taskName: 'Greater Demons', category: 'Greater Demons' },
      task: { name: 'Greater Demons', tier: 'T2', master: 'Krystilia', location: null, unknownName: null },
      // K'ril has no zone of its own: the task's is the call's.
      zone: 'task',
      wilderness: true,
      wildernessTask: true,
      monster: null,
    });
    const [, shown] = vi.mocked(buildSetup).mock.calls[0];
    expect(shown).toMatchObject({ taskCtx: call.taskCtx, wilderness: true, monster: null });
    expect(shown.task).toBe(call.task);
    expect(vi.mocked(buildReadiness).mock.calls.find(([entry]) => entry.key === 'kril-tsutsaroth')[2]).toBe(call);

    expect(row.onTask).toBe(true);
    // The row judges the table the list's summaries put first; the setup opens on the default of
    // its own, and its weapon is that summary's. Here they are two tables: under the rule another
    // table fits the bank best.
    const listed = realSetups.summariseVariants(calls[0][0], call);
    expect(row.gear.variantId).toBe(listed.find((summary) => summary.isDefault).id);
    const first = setup.variants.find((summary) => summary.isDefault);
    expect(setup.chosen).toEqual({ variantId: first.id, by: 'default' });
    expect(setup.result.slots.weapon.pick.name).toBe(first.weapon.name);
    // What the task asks of a setup and is not found is the same with the rule and without.
    const summary = setup.variants.find((variant) => variant.id === row.gear.variantId);
    expect(row.cautions.filter((entry) => entry.code === 'MISSING_REQUIRED')).toEqual(summary.missingRequired);
    expect(setup.result.blockers).toEqual(first.missingRequired);
    expect(setup.result.notes).toContainEqual(reason('WILDERNESS_TASK', { master: 'Krystilia' }));
    expect(setup.result.risk).toMatchObject({ zone: 'task', on: true, active: true });

    // A boss the task does not count for is built without it, as for an account on no task.
    const [, zulrah] = vi.mocked(summariseVariants).mock.calls.find(([, each]) => each.activity.id === ZULRAH);
    expect(zulrah).toMatchObject({ taskCtx: { onTask: false, taskName: 'Greater demons' }, task: null, zone: null, wilderness: false, wildernessTask: false });
  });

  it("engines: selfCheck checks the setups of the current task, the bosses among its choices on task, and with scope 'task' nothing else", async () => {
    // Two setups that name an item the bank does not hold: one of the task, one of its boss.
    const doctored = [GENERIC_MELEE, VORKATH_MELEE];
    vi.mocked(buildSetup).mockImplementation((ctx, call, mode) => {
      const result = realSetups.buildSetup(ctx, call, mode);
      if (!doctored.includes(call.variant.id) || mode !== 'bank') return result;
      return { ...result, slots: { ...result.slots, ring: { ...result.slots.weapon, pick: { ...result.slots.weapon.pick, ownedId: 1 } } } };
    });
    const { engines, id } = world({ account: onTask('Blue dragons') });
    const fault = 'bank: ring: the picked id 1 is in no synced container';

    const lines = await engines.selfCheck(id, { scope: 'task' });

    expect(lines).toContain(`${BLUE_DRAGONS} ${GENERIC_MELEE} ${fault}`);
    expect(lines).toContain(`${VORKATH} ${VORKATH_MELEE} ${fault}`);
    expect(lines.every((line) => line.startsWith(`${BLUE_DRAGONS} ${GENERIC_MELEE} bank: `) || line.startsWith(`${VORKATH} ${VORKATH_MELEE} bank: `))).toBe(true);
    // The task's own activity and its one choice, every variant, both modes: 5 + 3 variants.
    expect(new Set(activitiesOf(buildSetup))).toEqual(new Set([BLUE_DRAGONS, VORKATH]));
    expect(buildSetup).toHaveBeenCalledTimes(2 * (5 + 3));
    expect(checkSetup).toHaveBeenCalledTimes(2 * (5 + 3));
    // The boss is checked as its setup is shown: on the account's task.
    for (const [, call] of vi.mocked(buildSetup).mock.calls.filter(([, each]) => each.activity.id === VORKATH)) {
      expect(call).toMatchObject({ taskCtx: { onTask: true, taskName: 'Blue Dragons', category: 'Blue Dragons' }, task: { name: 'Blue Dragons', tier: 'T2' } });
    }
    // No row of the list is built for it.
    expect(buildReadiness).not.toHaveBeenCalled();

    // The whole check holds the same lines, each once: the boss is not checked a second time.
    vi.mocked(buildSetup).mockClear();
    const all = await engines.selfCheck(id);
    expect(all.filter((line) => line.endsWith(fault))).toEqual([`${VORKATH} ${VORKATH_MELEE} ${fault}`, `${BLUE_DRAGONS} ${GENERIC_MELEE} ${fault}`]);
    expect(sorted(all)).toEqual(sorted(lines));
    expect(buildSetup).toHaveBeenCalledTimes(2 * (BOSS_VARIANTS + 5 + GENERAL_SETUPS));
    expect(await engines.selfCheck(id, { scope: 'all' })).toEqual(all);
    // An account without a task has nothing to check with scope 'task'.
    vi.mocked(buildSetup).mockClear();
    const idle = world({ account: holding('mid', { slayer: slayerTask(null) }) });
    expect(await idle.engines.selfCheck(idle.id, { scope: 'task' })).toEqual([]);
    expect(buildSetup).not.toHaveBeenCalled();
    expect(await idle.engines.selfCheck('rsn:nobody', { scope: 'task' })).toEqual(['the account is not in the store']);
  });

  it('engines: selfCheck names an activity of the task whose variants cannot be summarised, and goes on', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(summariseVariants).mockImplementation((ctx, call) => {
      if ([BLUE_DRAGONS, VORKATH].includes(call.activity.id)) throw new Error('planted fault');
      return realSetups.summariseVariants(ctx, call);
    });
    const { engines, id } = world({ account: onTask('Blue dragons') });

    expect(await engines.selfCheck(id, { scope: 'task' })).toEqual([
      `${BLUE_DRAGONS}: the setups could not be built: planted fault`,
      'vorkath: the row could not be built: planted fault',
    ]);
    // The whole check says each once, the boss where the bosses stand.
    expect(await engines.selfCheck(id)).toEqual([
      'vorkath: the row could not be built: planted fault',
      `${BLUE_DRAGONS}: the setups could not be built: planted fault`,
    ]);
    // Asked for as a setup, each rejects; the view of the task is not held up.
    await expect(engines.setup(id, ask(BLUE_DRAGONS))).rejects.toThrow('planted fault');
    await expect(engines.setup(id, ask(VORKATH))).rejects.toThrow('vorkath: the row could not be built: planted fault');
    expect((await engines.slayer(id)).task.shown).toBe(BLUE_DRAGONS);
  });

  it('engines: a task whose pages cannot be read costs the task its setups, and the boss list nothing', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    // The wiki's general Slayer page, which the setup of a Blue dragons task is built from.
    vi.mocked(parsePage).mockImplementation((page) => {
      if (page.title === 'Slayer training') throw new Error('planted fault');
      return realPages.parsePage(page);
    });
    const { engines, store, id } = world({ account: onTask('Blue dragons') });

    const list = await engines.bosses(id);

    expect(list.rows).toHaveLength(BOSS_COUNT);
    expect(list.errors).toBe(0);
    expect(rowOf(list, 'vorkath').onTask).toBe(true);
    // Said once, without the name of the task.
    expect(logged.mock.calls).toEqual([['Could not read the Slayer task:', 'planted fault']]);
    // The boss the task counts for still has its setup, on task.
    expect((await engines.setup(id, ask(VORKATH, VORKATH_MELEE))).result.context).toMatchObject({ onTask: true, taskName: 'Blue Dragons' });
    // The task itself cannot be shown, and says why.
    await expect(engines.slayer(id)).rejects.toThrow('planted fault');
    await expect(engines.setup(id, ask(BLUE_DRAGONS))).rejects.toThrow('planted fault');
    expect(await engines.chooseSlayerSetup(id, VORKATH)).toBe(false);
    expect(store.setManual).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledTimes(1);

    // A task that needs no such page is whole: a boss task, and a task with tables of its own.
    const boss = world({ account: onTask('Boss', 'Zulrah') });
    expect((await boss.engines.slayer(boss.id)).task).toMatchObject({ tier: 'boss', activityId: ZULRAH });
    const trolls = world({ account: onTask('Trolls') });
    expect((await trolls.engines.slayer(trolls.id)).task).toMatchObject({ tier: 'T1', activityId: TROLLS });
    expect((await trolls.engines.setup(trolls.id, ask(TROLLS))).result.activityId).toBe(TROLLS);
  });

  it('engines: a new copy of the task pages rebuilds what hangs on the datasets', async () => {
    const { engines, id, renew } = world({ account: onTask('Trolls') });
    const first = await engines.slayer(id);
    expect(built()).toMatchObject({ catalogue: BOSS_COUNT });

    await renew('slayer-tasks');
    const second = await engines.slayer(id);

    expect(second).toEqual(first);
    expect(built()).toMatchObject({ catalogue: 2 * BOSS_COUNT });
  });

  it('engines: what slayer() returns survives structuredClone unchanged', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const accounts = [
      holding('mid'),
      holding('mid', { slayer: slayerTask(null, null, { points: 245, streak: 31, unlocks: { superiorCreatures: true } }) }),
      onTask('Boss'),
      onTask('Trolls', null, { master: 'Nieve', location: 'Death Plateau' }),
      onTask('Blue dragons'),
      fromRunelite(onTask('Kalphites')),
      onTask('Frost wyrms'),
      onTask('Boss', 'Zulrah'),
      onTask('Basilisks'),
    ];
    const views = [];
    for (const account of accounts) {
      const { engines, id, settings } = world({ account });
      const view = await engines.slayer(id);
      views.push(view);
      for (const mode of MODES) {
        settings.mode = mode;
        if (view.task?.shown) views.push(await engines.setup(id, ask(view.task.shown)));
        for (const choice of view.task?.choices ?? []) views.push(await engines.setup(id, ask(choice.activityId)));
      }
    }
    const missing = world({ account: onTask('Blue dragons'), without: ALL_DATASETS });
    views.push(await missing.engines.slayer(missing.id));

    // Nine views of the task and one without data; a setup per mode for the six tasks that
    // have an activity, and for each of the two choices of Blue Dragons and of Basilisks.
    expect(views).toHaveLength(9 + 1 + 2 * (6 + 2 + 2));
    for (const view of views) {
      expect(view).not.toBeNull();
      expect(structuredClone(view)).toStrictEqual(view);
      expect(JSON.parse(JSON.stringify(view))).toStrictEqual(view);
    }
  });
});

// --- What to pray (the prayer rulings, P3 and P4) -----------------------------------------------
// The answer every setup view of a boss, a Slayer task and a monster carries: the boss's row of the
// curated table where it has one, else the rule over the fixtures' monster rows, with the account's
// Prayer level where it is synced.

describe('engines: what to pray', () => {
  beforeEach(resetSpies);

  const REX = 'boss:dagannoth-rex';
  // The mid bank with a Prayer level: at 38 Protect from Magic, not the other two.
  const praying = (level) => holding('mid', { skills: levels({ prayer: level }) });
  const praysOf = (answer) => answer.parts.flatMap((part) => part.pray);

  it('a boss with a row of the table: the row, in both modes, with what it attacks with and what the account lacks', async () => {
    const { engines, id, settings } = world({ account: praying(38) });

    const bank = await engines.setup(id, ask(REX));
    expect(bank.result).not.toBeNull();
    expect(bank.prayer.parts).toEqual([
      { name: 'Dagannoth Rex', pray: [{ id: 'melee', level: 43, lacks: 5 }], text: expect.any(String), from: 'wiki', source: 'Dagannoth Kings/Strategies' },
      { name: 'Entering the lair', pray: [{ id: 'magic', level: 37, lacks: null }], text: expect.any(String), from: 'wiki', source: 'Dagannoth Kings/Strategies' },
    ]);
    expect(bank.prayer.attacks.length).toBeGreaterThan(0);
    expect(bank.prayer.attacks.every((attack) => attack.kind === 'melee' && attack.prayer === 'melee')).toBe(true);
    expect(bank.prayer).toMatchObject({ note: null, missing: null });

    settings.mode = 'recommended';
    const wiki = await engines.setup(id, ask(REX));
    expect(wiki.mode).toBe('recommended');
    expect(wiki.prayer).toEqual(bank.prayer);
  });

  it('a boss carries its row, with its monsters\' attacks beside it; one without a setup says what to pray all the same', async () => {
    const { engines, id } = world({ account: praying(70) });

    const vorkath = await engines.setup(id, ask(VORKATH));
    expect(vorkath.prayer.parts).toEqual([expect.objectContaining({ name: null, from: 'wiki', source: 'Vorkath/Strategies' })]);
    expect(praysOf(vorkath.prayer).every((pray) => pray.lacks === null)).toBe(true);
    // The attacks line is still worked out from its monsters: Vorkath breathes dragonfire.
    expect(vorkath.prayer.attacks).toContainEqual(expect.objectContaining({ kind: 'dragonfire', prayer: null }));

    // The Kraken has no gear page in the fixtures, and a row of the table.
    const kraken = await engines.setup(id, ask('boss:kraken'));
    expect(kraken.result).toBeNull();
    expect(kraken.prayer.parts).toEqual([expect.objectContaining({ name: null, pray: [], from: 'wiki', source: 'Kraken' })]);
    expect(kraken.prayer.attacks).toEqual([{ kind: 'magic', label: 'Magic', max: 28, through: true, prayer: null }]);
  });

  it('a Slayer task: the rule over the monsters of its category, and over the monster picked for it alone', async () => {
    const { engines, id } = world({ account: onTask('Trolls') });

    const trolls = await engines.setup(id, ask(TROLLS));
    expect(trolls.prayer.parts.length).toBeGreaterThan(0);
    expect(trolls.prayer.parts.length).toBeLessThanOrEqual(MAX_RULE_PARTS);
    expect(trolls.prayer.parts.every((part) => part.from === 'rule')).toBe(true);
    expect(trolls.prayer.parts.map((part) => part.pray.map((pray) => pray.id))[0]).toEqual(['melee']);
    // The account's Prayer level is not synced: nothing is said of what it lacks.
    expect(praysOf(trolls.prayer).every((pray) => pray.lacks === null)).toBe(true);

    const lizards = await engines.setup(id, askWith('slayer:lizards', 'Desert Lizard', GENERIC_MELEE));
    expect(lizards.prayer.parts).toEqual([expect.objectContaining({ name: null, from: 'rule', source: 'Desert Lizard' })]);
    // A monster of another task is no monster picked: the task's own monsters stand.
    const stranger = await engines.setup(id, askWith('slayer:lizards', 'Vorkath', GENERIC_MELEE));
    expect(stranger.prayer).toEqual((await engines.setup(id, ask('slayer:lizards', GENERIC_MELEE))).prayer);
  });

  it('a monster: the rule over the rows of its page', async () => {
    const { engines, id } = world({ account: onTask('Basilisks') });

    const knight = await engines.setup(id, ask(BASILISK_KNIGHT));
    expect(knight.prayer.parts).toEqual([expect.objectContaining({ name: null, from: 'rule', source: 'Basilisk Knight' })]);
    expect(knight.prayer.attacks.length).toBeGreaterThan(0);
  });

  it('a monsters file of an older build: a row stands without its attacks, and a rule-only activity says why it says nothing', async () => {
    const values = datasetValues();
    const old = { ...values, monsters: { ...values.monsters, rows: values.monsters.rows.map(({ attacks: _attacks, ...rest }) => rest) } };
    const { engines, id } = world({ values: old });

    // A boss with a row: the row stands, with no attacks line and the note that it is coming.
    for (const boss of [REX, VORKATH]) {
      const answer = (await engines.setup(id, ask(boss))).prayer;
      expect(answer.parts.every((part) => part.from === 'wiki'), boss).toBe(true);
      expect(answer, boss).toMatchObject({ attacks: [], missing: RULE_WORDS.oldData });
    }
    // A monster page has no row: with the attacks gone, the rule can say nothing.
    const slayer = world({ account: onTask('Basilisks'), values: old });
    expect((await slayer.engines.setup(slayer.id, ask(BASILISK_KNIGHT))).prayer).toEqual({ parts: [], attacks: [], note: null, missing: RULE_WORDS.oldData });
  });

  it('without the table the rule speaks for every boss, and without the monster data only a row does', async () => {
    const { bossPrayers, ...others } = fx.tables();
    expect(bossPrayers.rows.length).toBeGreaterThan(0);
    const bare = world({ tables: others });
    expect((await bare.engines.setup(bare.id, ask(REX))).prayer.parts.map((part) => part.from)).toEqual(['rule']);

    const blind = world({ without: ['monsters'] });
    // A row speaks without the monster data; its attacks line is simply empty.
    for (const boss of [VORKATH, REX]) {
      const answer = (await blind.engines.setup(blind.id, ask(boss))).prayer;
      expect(answer.parts.every((part) => part.from === 'wiki'), boss).toBe(true);
      expect(answer, boss).toMatchObject({ attacks: [], missing: null });
    }
    // With neither the table nor the monster data, a boss has nothing to say.
    const mute = world({ without: ['monsters'], tables: others });
    expect((await mute.engines.setup(mute.id, ask(REX))).prayer).toBeNull();
  });

  it('a skill has no prayer', async () => {
    const { engines, id } = world();
    expect((await engines.setup(id, ask('skilling:mining'))).prayer).toBeNull();
  });
});

// --- The Wilderness rule (the Wilderness plan's 5.8, D4, D17, D18, D28) ---------------------------
// The engines over the datasets of the fixtures with the six Wilderness gear pages among the gear
// tables (wildernessValues): Vet'ion, Calvar'ion, Callisto, the Chaos Elemental and the Crazy
// archaeologist fought in the Wilderness, the King Black Dragon reached through it.

describe('engines: the Wilderness rule', () => {
  beforeEach(resetSpies);

  const VETION = 'boss:vetion';
  const CALLISTO = 'boss:callisto';
  const GREATER_DEMONS = 'slayer:greater demons';
  const FIGHTER_TORSO = 10551;
  // The profile of the default settings at a boss fought in the Wilderness.
  const PROFILE = Object.freeze({ zone: 'in', kept: 3, limit: 25000, on: true });
  const wilderness = (options = {}) => world({ values: wildernessValues(), ...options });
  // The context and the call the last whole setup was built from.
  const lastBuilt = () => vi.mocked(buildSetup).mock.calls.at(-1);
  // The context and the call of the summaries the stage of an activity was built with: those of
  // the list, without a profile.
  const listSummaries = (activityId) => vi.mocked(summariseVariants).mock.calls.find(([, call]) => call.activity.id === activityId && !Object.hasOwn(call, 'risk'));
  // A call as the summaries take it: without the variant and the summaries of a setup.
  const bare = ({ variant, summaries, ...call }) => call;
  const RISK_CODE = /^(?:RISK_|SKIP_RISK_|WILDERNESS_BOSS$)/;
  const pickOf = (result, slot) => result.slots[slot]?.pick?.ownedId ?? null;

  it('engines: the rows of the list carry wilderness and no figure, and their gear line is the walk without the rule', async () => {
    const { engines, id } = wilderness();

    const view = await engines.bosses(id);

    const row = rowOf(view, 'vetion');
    expect(row).toMatchObject({ hasSetup: true, wilderness: { zone: 'in', minLevel: 35, maxLevel: 40 } });
    expect(rowOf(view, 'king-black-dragon')).toMatchObject({ hasSetup: true, wilderness: { zone: 'approach', minLevel: 42, maxLevel: 42 } });
    for (const each of view.rows) {
      expect(Object.keys(each), each.key).not.toContain('risk');
      expect(reasonsOf(each).filter((entry) => RISK_CODE.test(entry?.code ?? '')), each.key).toEqual([]);
    }
    // The list is built without prices and without a profile, so that a fetch of prices builds nothing.
    for (const [ctx, call] of vi.mocked(summariseVariants).mock.calls) {
      expect(ctx.prices, call.activity.id).toBeNull();
      expect(call, call.activity.id).not.toHaveProperty('risk');
    }
    expect(buildSetup).not.toHaveBeenCalled();
    // Its gear line is that of the summaries of a call without a profile. Those under the rule
    // judge the same table otherwise: the rule takes the Fighter torso, the Fire cape, the Dragon
    // boots and the Berserker ring off Vet'ion's "Melee" table (W§8 S2).
    const [ctx, call] = listSummaries(VETION);
    const judged = (summaries) => summaries.find((summary) => summary.id === row.gear.variantId);
    const plain = judged(realSetups.summariseVariants(ctx, call));
    const ruled = judged(realSetups.summariseVariants({ ...ctx, prices: fx.prices() }, { ...call, risk: PROFILE }));
    expect(row.gear).toMatchObject({ variantId: plain.id, coverage: plain.coverage, filled: plain.filled, listed: plain.listed });
    expect(ruled.coverage).toBeLessThan(plain.coverage);
  });

  it("engines: the strip, the default variant and VARIANT_DEFAULT of Vet'ion come from the picks under the rule", async () => {
    const { engines, id } = wilderness();

    const view = await engines.setup(id, ask(VETION));

    const [ctx, call] = lastBuilt();
    expect(call.risk).toEqual(PROFILE);
    expect(ctx.prices).toEqual(fx.prices());
    expect(view.result.risk).toMatchObject({ ...PROFILE, active: true, why: null });
    expect(codesOf(view.result.notes)).toContain('RISK_MODE');
    // The strip: the summaries of the call with its profile, worked out with prices, and handed
    // to the setup.
    expect(view.variants).toEqual(realSetups.summariseVariants(ctx, bare(call)));
    expect(call.summaries).toBe(view.variants);
    const [listCtx, listCall] = listSummaries(VETION);
    expect(view.variants).not.toEqual(realSetups.summariseVariants(listCtx, listCall));
    // The default variant and the sentence that says why are those of that strip.
    const first = view.variants.find((summary) => summary.isDefault);
    expect(view.chosen).toEqual({ variantId: first.id, by: 'default' });
    expect(view.result.variantId).toBe(first.id);
    expect(view.result.variantReason).toMatchObject({ code: 'VARIANT_DEFAULT', params: { filled: first.filled, listed: first.listed } });
    // Asked again with nothing changed, nothing is built again.
    const calls = built();
    expect((await engines.setup(id, ask(VETION))).result).toBe(view.result);
    expect(built()).toEqual(calls);
  });

  it('engines: a change of the limit gives a new result, and a change of the kept setting another', async () => {
    const { engines, id, settings } = wilderness();
    const first = await engines.setup(id, ask(VETION));

    settings.more = { wildernessLimit: 100000 };
    const higher = await engines.setup(id, ask(VETION));
    settings.more = { wildernessLimit: 100000, wildernessKept: 4 };
    const more = await engines.setup(id, ask(VETION));

    expect(higher.result).not.toBe(first.result);
    expect(higher.result.risk).toMatchObject({ kept: 3, limit: 100000, on: true });
    expect(more.result).not.toBe(higher.result);
    expect(more.result.risk).toMatchObject({ kept: 4, limit: 100000, on: true });
    // Each with its own summaries, under its own profile.
    const profiles = vi.mocked(summariseVariants).mock.calls.filter(([, call]) => call.activity.id === VETION && Object.hasOwn(call, 'risk')).map(([, call]) => call.risk);
    expect(profiles).toEqual([PROFILE, { ...PROFILE, limit: 100000 }, { ...PROFILE, kept: 4, limit: 100000 }]);
    // Back to the settings of the first: its setup is kept, with the prices of the same fetch.
    settings.more = {};
    expect((await engines.setup(id, ask(VETION))).result).toBe(first.result);
    // A setting outside the Wilderness changes no setup of a boss outside it.
    const vorkath = await engines.setup(id, ask(VORKATH));
    settings.more = { wildernessLimit: 10000, wildernessKept: 0 };
    expect((await engines.setup(id, ask(VORKATH))).result).toBe(vorkath.result);
    expect(vorkath.result.risk).toBeNull();
  });

  it("engines: the switch off for Vet'ion gives today's picks with RISK_MODE_OFF, and leaves Callisto picked for risk", async () => {
    const { engines, id, settings } = wilderness();
    const callisto = await engines.setup(id, ask(CALLISTO));

    settings.more = { wildernessRiskOff: [VETION] };
    const off = await engines.setup(id, ask(VETION));

    const [ctx, call] = lastBuilt();
    expect(call.risk).toEqual({ ...PROFILE, on: false });
    expect(off.result.risk).toMatchObject({ on: false, active: false, why: 'off' });
    expect(codesOf(off.result.notes)).toContain('RISK_MODE_OFF');
    expect(codesOf(off.result.notes)).not.toContain('RISK_MODE');
    // Today's picks: those of the same call without a profile, and the strip of the list.
    const { risk, ...plainCall } = call;
    const plain = realSetups.buildSetup(ctx, plainCall, 'bank');
    for (const slot of Object.keys(plain.slots)) expect(pickOf(off.result, slot), slot).toBe(pickOf(plain, slot));
    const [listCtx, listCall] = listSummaries(VETION);
    expect(off.variants).toEqual(realSetups.summariseVariants(listCtx, listCall));
    // The figure of those picks stands, with the Fighter torso named as lost for good (D6).
    expect(off.result.risk.gone).toContain('Fighter torso');
    expect(Number.isFinite(off.result.risk.total)).toBe(true);
    // Callisto keeps its switch on, and its setup.
    const again = await engines.setup(id, ask(CALLISTO));
    expect(again.result).toBe(callisto.result);
    expect(again.result.risk).toMatchObject({ zone: 'in', on: true, active: true });
    // Turned on again, Vet'ion is picked for risk once more.
    settings.more = {};
    expect((await engines.setup(id, ask(VETION))).result.risk).toMatchObject({ on: true, active: true });
  });

  it('engines: a setup without the prices dataset is held back while the rule is on; with the switch off it says RISK_NO_PRICES and has no figure', async () => {
    const { engines, id, settings } = wilderness({ without: ['prices'] });

    const on = await engines.setup(id, ask(VETION));
    settings.more = { wildernessRiskOff: [VETION] };
    const off = await engines.setup(id, ask(VETION));

    expect(on.missing).toEqual(['prices']);
    const empty = { total: null, keptItems: [], lost: [], notCounted: [], gone: [], leftOut: [], requiredUnkept: [] };
    // Nothing is picked where nobody can check what a death would cost, in the setup, below it or in its strip.
    expect(on.result).toMatchObject({ slots: {}, special: [], inventories: [], loadouts: [], checklist: null, withheld: { code: 'no-price-check', why: 'not-downloaded' } });
    expect(on.result.risk).toMatchObject({ ...PROFILE, active: false, why: 'noPrices', ...empty });
    expect(codesOf(on.result.notes).filter((code) => RISK_CODE.test(code))).toEqual(['WILDERNESS_BOSS', 'RISK_CHECK_GAME', 'RISK_PVM_DEATH']);
    expect(on.extras).toEqual([]);
    expect(on.variants.map((variant) => variant.id)).toEqual(off.variants.map((variant) => variant.id));
    for (const variant of on.variants) expect(variant, variant.label).toMatchObject({ coverage: null, filled: null, higher: null, listed: null, weapon: null });

    expect(off.result).not.toHaveProperty('withheld');
    expect(off.result.risk).toMatchObject({ ...PROFILE, on: false, active: false, why: 'noPrices', ...empty });
    expect(codesOf(off.result.notes)).toEqual(expect.arrayContaining(['RISK_MODE_OFF', 'RISK_NO_PRICES']));
    expect(codesOf(off.result.notes)).not.toContain('RISK_TOTAL');
    expect(codesOf(off.result.notes)).not.toContain('RISK_MODE');
    expect(Object.values(off.result.slots).filter((slot) => slot.pick?.risk !== undefined && slot.pick?.risk !== null)).toEqual([]);
    // With the switch off the rule does not run: the picks are those of a call without a profile.
    const [ctx, call] = lastBuilt();
    expect(ctx.prices).toBeNull();
    const { risk, ...plainCall } = call;
    const plain = realSetups.buildSetup(ctx, plainCall, 'bank');
    for (const slot of Object.keys(plain.slots)) expect(pickOf(off.result, slot), slot).toBe(pickOf(plain, slot));
    expect(await engines.selfCheck(id)).toEqual([]);
  });

  it('engines: the self check of a player whose prices are not there finds nothing, with the rule on at every place', async () => {
    // The bosses of the fixtures fought in the Wilderness and the one behind it, both modes.
    const bosses = wilderness({ without: ['prices'] });
    expect(await bosses.engines.selfCheck(bosses.id)).toEqual([]);
    const heldBack = () => vi.mocked(checkSetup).mock.calls.filter(([result]) => result.withheld !== undefined);
    expect(new Set(heldBack().map(([, , call]) => call.activity.id))).toEqual(new Set(['boss:vetion', 'boss:calvarion', 'boss:callisto', 'boss:chaos-elemental', 'boss:crazy-archaeologist', 'boss:king-black-dragon']));
    expect(heldBack().every(([result]) => result.mode === 'bank' && result.withheld.why === 'not-downloaded')).toBe(true);
    // The bosses a task of Krystilia's counts for are done in the Wilderness, wherever they are else.
    const task = world({ account: onTask('Greater demons', null, { master: 'Krystilia' }), without: ['prices'] });
    vi.mocked(checkSetup).mockClear();
    expect(await task.engines.selfCheck(task.id, { scope: 'task' })).toEqual([]);
    const ofTask = new Set(heldBack().map(([, , call]) => call.activity.id));
    expect(ofTask).toContain(GREATER_DEMONS);
    expect([...ofTask].some((activityId) => activityId.startsWith('boss:'))).toBe(true);
    // And with the bank not known, the setups say that and are not held back.
    const noBank = wilderness({ account: fx.accountWith({}), without: ['prices'] });
    vi.mocked(checkSetup).mockClear();
    expect(await noBank.engines.selfCheck(noBank.id)).toEqual([]);
    expect(heldBack()).toEqual([]);
  });

  it('engines: the setup comes when the prices have, the same as if they had been there', async () => {
    const late = wilderness({ without: ['prices'] });
    const view = await late.engines.setup(late.id, ask(VETION));
    expect(view.result.withheld).toEqual({ code: 'no-price-check', why: 'not-downloaded' });

    await late.renew('prices', wildernessValues().prices);
    const usual = wilderness();
    const { result, variants, extras, chosen, missing } = await usual.engines.setup(usual.id, ask(VETION));
    const now = await late.engines.setup(late.id, ask(VETION));
    expect(result.risk.active).toBe(true);
    expect(now).toMatchObject({ missing: [] });
    expect({ result: now.result, variants: now.variants, extras: now.extras, chosen: now.chosen, missing: now.missing }).toEqual({ result, variants, extras, chosen, missing });
  });

  // Where an item of the bank is needed. That is worked out behind the page: asked until it is there.
  const needsAt = async ({ engines, id }, family) => {
    for (;;) {
      const { needs } = await engines.portfolio.item(id, family);
      if (needs !== null) return needs.map((need) => need.activityId);
      await new Promise((resolve) => { setImmediate(resolve); });
    }
  };

  // The King Black Dragon is the one boss of the list whose way leads through the Wilderness.
  const DRAGON = 'boss:king-black-dragon';

  it('engines: Upgrades counts nothing for a place that is held back', async () => {
    const claimed = (view) => new Set(view.groups.flatMap((group) => group.entries).flatMap((entry) => entry.at).map((at) => at.activityId));
    const upgradesOf = async (options, more = {}) => {
      const { engines, id, settings } = wilderness({ account: holding('early'), ...options });
      settings.more = more;
      return engines.upgrades(id);
    };
    const on = await upgradesOf({ without: ['prices'] });
    const off = await upgradesOf({ without: ['prices'] }, { wildernessRiskOff: [DRAGON] });
    const priced = await upgradesOf({});

    expect(off.places).toBe(on.places + 1);
    expect(priced.places).toBe(off.places);
    expect(claimed(off)).toContain(DRAGON);
    expect(claimed(on)).not.toContain(DRAGON);
    // Whatever else is in the list is as it was.
    expect([...claimed(on)]).toEqual([...claimed(off)].filter((activityId) => activityId !== DRAGON));
  });

  it('engines: no gear is needed at a place that is held back', async () => {
    const needsWith = async (more) => {
      const made = wilderness({ account: holding('mid'), without: ['prices'] });
      made.settings.more = more;
      return needsAt(made, 'abyssal whip');
    };
    const on = await needsWith({});
    const off = await needsWith({ wildernessRiskOff: [DRAGON] });

    expect(off).toContain(DRAGON);
    expect(on.length).toBeGreaterThan(0);
    expect(on).toEqual(off.filter((activityId) => activityId !== DRAGON));
  });

  it('engines: a place that was held back is among the needs once the prices have come, and newer prices work nothing out again', async () => {
    const doing = { manual: { playstyle: { doing: ['king-black-dragon'], decisions: [], favourites: [], favouritesSeeded: true } } };
    const made = wilderness({ account: holding('mid', doing), without: ['prices'] });
    expect(await needsAt(made, 'abyssal whip')).not.toContain(DRAGON);

    await made.renew('prices', wildernessValues().prices);
    // While they are worked out again, the needs from before are the answer.
    const stateNow = async () => (await made.engines.portfolio.view(made.id)).needs;
    for (let state = await stateNow(); state !== 'ready'; state = await stateNow()) await new Promise((resolve) => { setImmediate(resolve); });
    const needs = await needsAt(made, 'abyssal whip');
    expect(needs).toContain(DRAGON);
    expect(needs).toEqual(await needsAt(wilderness({ account: holding('mid', doing) }), 'abyssal whip'));

    // Prices are new every few minutes, and where the gear is needed does not hang on them.
    made.yieldImpl.mockClear();
    await made.renew('prices');
    expect(await stateNow()).toBe('ready');
    expect(made.yieldImpl).not.toHaveBeenCalled();
  });

  it("engines: the wiki's general Slayer setup counts for nothing either while a task of Krystilia's holds it back", async () => {
    const HELLHOUNDS = 'slayer:hellhounds';
    // With every category the wiki knows: the slice of the monsters has no hellhounds.
    const values = { ...datasetValues(), monsters: { ...datasetValues().monsters, categories: fx.categories() } };
    const at = async (master, without) => {
      const made = world({ account: onTask('Hellhounds', null, { master }), values, without });
      const { places } = await made.engines.upgrades(made.id);
      return { places, needed: (await needsAt(made, 'abyssal whip')).includes(HELLHOUNDS) };
    };
    const usual = await at('Duradel', ['prices']);
    expect(usual.needed).toBe(true);
    expect(await at('Krystilia', ['prices'])).toEqual({ places: usual.places - 1, needed: false });
    expect(await at('Krystilia', [])).toEqual({ places: usual.places, needed: true });
  });

  it('engines: the shared build holds a death index', async () => {
    const { engines, id } = wilderness();
    await engines.bosses(id);
    await engines.setup(id, ask(VETION));

    const [listCtx] = listSummaries(VETION);
    const [setupCtx] = lastBuilt();
    for (const ctx of [listCtx, setupCtx]) {
      // The Fighter torso is lost for good when a player kills you above level 20 (its row of "(broken)").
      expect(ctx.deathIndex.rowOf(FIGHTER_TORSO)).toMatchObject({ kind: 'broken', aboveLevel20: 'lost' });
    }
    // It is the table read against the index of these datasets: the one the tests read.
    expect(setupCtx.deathIndex.rowOf(FIGHTER_TORSO)).toEqual(fx.deathIndex().rowOf(FIGHTER_TORSO));

    // Without the table a profile's setup has no figure (D28), and the self check says why.
    const { deathItems, ...others } = fx.tables();
    const noTable = wilderness({ tables: others });
    const view = await noTable.engines.setup(noTable.id, ask(VETION));
    expect(lastBuilt()[0].deathIndex).toBeNull();
    expect(view.result.risk).toMatchObject({ ...PROFILE, active: false, why: 'noTable', total: null });
    const lines = await noTable.engines.selfCheck(noTable.id);
    expect(lines.some((line) => line.startsWith(`${VETION} `))).toBe(true);
    expect(lines.filter((line) => !line.includes(': risk table: '))).toEqual([]);
  });

  it('engines: a Krystilia task from the exporter gets the profile of zone task; the same task from another master, or with no master, gets none', async () => {
    const hers = world({ account: onTask('Greater demons', null, { master: 'Krystilia' }) });
    const view = await hers.engines.setup(hers.id, ask(GREATER_DEMONS));

    expect(lastBuilt()[1]).toMatchObject({ zone: 'task', wilderness: true, wildernessTask: true, risk: { zone: 'task', kept: 3, limit: 25000, on: true } });
    expect(view.result.risk).toMatchObject({ zone: 'task', kept: 3, limit: 25000, on: true, active: true });
    expect(codesOf(view.result.notes)).toEqual(expect.arrayContaining(['WILDERNESS_TASK', 'RISK_MODE']));
    expect(await hers.engines.selfCheck(hers.id, { scope: 'task' })).toEqual([]);

    // Another master's task, and one whose master the sync does not name and whose location is not
    // known (RuneLite's config alone), or names no Wilderness (the stage 3b part 1 plan, D3).
    for (const account of [onTask('Greater demons', null, { master: 'Duradel' }), fromRunelite(onTask('Greater demons')), fromRunelite(onTask('Greater demons', null, { location: 'Taverley Dungeon' }))]) {
      const other = world({ account });
      const shown = await other.engines.setup(other.id, ask(GREATER_DEMONS));
      const [, call] = lastBuilt();
      expect(call, account.sections.slayer.source).toMatchObject({ zone: null, wilderness: false, wildernessTask: false });
      expect(call, account.sections.slayer.source).not.toHaveProperty('risk');
      expect(shown.result.risk, account.sections.slayer.source).toBeNull();
      expect(codesOf(shown.result.notes).filter((code) => RISK_CODE.test(code) || code === 'WILDERNESS_TASK')).toEqual([]);
    }
  });

  it('engines: a Slayer activity whose monsters Krystilia alone assigns has the profile of zone task without any task, and its switch turns the rule off', async () => {
    const LAVA = 'slayer:lava dragons';
    const { engines, id, settings } = world({ account: holding('late') });
    const view = await engines.setup(id, ask(LAVA));
    expect(lastBuilt()[1]).toMatchObject({ zone: 'task', wilderness: true, wildernessTask: false, task: null, risk: { zone: 'task', kept: 3, limit: 25000, on: true } });
    expect(view.variants.find((variant) => variant.isDefault)).toMatchObject({ label: 'Ranged (Wilderness Slayer)', forced: true });
    expect(view.result.risk).toMatchObject({ zone: 'task', on: true, active: true });
    expect(view.result.notes).toContainEqual(reason('WILDERNESS_ONLY', { why: 'master' }));
    expect(codesOf(view.result.notes)).toContain('RISK_TOTAL');

    settings.more = { wildernessRiskOff: [LAVA] };
    const off = await engines.setup(id, ask(LAVA));
    expect(off.result.risk).toMatchObject({ zone: 'task', on: false, active: false });
    expect(codesOf(off.result.notes)).toEqual(expect.arrayContaining(['WILDERNESS_ONLY', 'RISK_MODE_OFF']));
  });

  it('engines: a task from RuneLite\'s config with the location "Wilderness" and no master gets the profile of zone task; the location "Taverley Dungeon" none; a Krystilia task from the exporter as before', async () => {
    // The ruling on Q1 (the stage 3b part 1 plan, D3): a task whose master is Krystilia, or whose
    // location names the Wilderness, is a Wilderness task. The RuneLite config stores a location and
    // no master.
    const there = world({ account: fromRunelite(onTask('Greater demons', null, { location: 'Wilderness' })) });
    const view = await there.engines.setup(there.id, ask(GREATER_DEMONS));
    expect(lastBuilt()[1]).toMatchObject({
      zone: 'task', wilderness: true, wildernessTask: true, task: { master: null, location: 'Wilderness' }, risk: { zone: 'task', kept: 3, limit: 25000, on: true },
    });
    expect(view.result.risk).toMatchObject({ zone: 'task', active: true });
    // The task says why without naming a master the sync does not know.
    expect(view.result.notes).toContainEqual(reason('WILDERNESS_TASK', { location: 'Wilderness' }));
    expect(JSON.stringify(view.result.notes)).not.toContain('Krystilia');
    expect(await there.engines.selfCheck(there.id, { scope: 'task' })).toEqual([]);

    // Taverley Dungeon names no Wilderness: no profile, as before.
    const elsewhere = world({ account: fromRunelite(onTask('Greater demons', null, { location: 'Taverley Dungeon' })) });
    await elsewhere.engines.setup(elsewhere.id, ask(GREATER_DEMONS));
    expect(lastBuilt()[1]).toMatchObject({ zone: null, wilderness: false, wildernessTask: false });

    // Krystilia's task from the exporter, with or without a location, is hers.
    for (const location of [null, 'Wilderness']) {
      const hers = world({ account: onTask('Greater demons', null, { master: 'Krystilia', location }) });
      const shown = await hers.engines.setup(hers.id, ask(GREATER_DEMONS));
      expect(lastBuilt()[1], String(location)).toMatchObject({ zone: 'task', wilderness: true, wildernessTask: true });
      expect(shown.result.notes, String(location)).toContainEqual(reason('WILDERNESS_TASK', { master: 'Krystilia' }));
    }
  });

  it("engines: the self check builds Vet'ion with the settings' profile and finds nothing", async () => {
    const { engines, id, settings } = wilderness();
    settings.more = { wildernessKept: 4, wildernessLimit: 50000 };

    expect(await engines.selfCheck(id)).toEqual([]);

    const checked = vi.mocked(checkSetup).mock.calls.filter(([, , call]) => call.activity.id === VETION);
    const variants = fx.wildernessActivity("Vet'ion/Strategies").variants.length;
    expect(checked).toHaveLength(2 * variants);
    for (const [result, , call] of checked) {
      expect(call.risk).toEqual({ ...PROFILE, kept: 4, limit: 50000 });
      expect(result.risk).toMatchObject({ kept: 4, limit: 50000, on: true });
    }
    // With the summaries setup() hands out, those of the profile.
    const view = await engines.setup(id, ask(VETION));
    expect(checked[0][2].summaries).toEqual(view.variants);
    expect(view.variants).toEqual(realSetups.summariseVariants(lastBuilt()[0], bare(lastBuilt()[1])));
    // Every boss with a zone and a setup was checked under its profile; no other boss had one.
    const zoned = new Set(vi.mocked(checkSetup).mock.calls.filter(([, , call]) => Object.hasOwn(call, 'risk')).map(([, , call]) => call.activity.id));
    expect([...zoned].sort()).toEqual(['boss:callisto', 'boss:calvarion', 'boss:chaos-elemental', 'boss:crazy-archaeologist', 'boss:king-black-dragon', VETION]);
  });

  it('engines: a self check whose summaries under the rule throw says so in a line, and checks the rest', async () => {
    vi.mocked(summariseVariants).mockImplementation((ctx, call) => {
      if (Object.hasOwn(call, 'risk') && call.activity.id === VETION) throw new Error('planted fault');
      return realSetups.summariseVariants(ctx, call);
    });
    const { engines, id } = wilderness();

    expect(await engines.selfCheck(id)).toEqual([`${VETION}: the setups could not be built: planted fault`]);
    // The other Wilderness bosses were checked under their profiles.
    expect(vi.mocked(checkSetup).mock.calls.some(([, , call]) => call.activity.id === CALLISTO && Object.hasOwn(call, 'risk'))).toBe(true);
    expect(vi.mocked(checkSetup).mock.calls.some(([, , call]) => call.activity.id === VETION)).toBe(false);
  });
});

// --- Getting there (plan 5.1, 5.7)---------------------------------------------------------------
// The datasets of the Setup Advisor's fixtures with a copy of travel-pages: the place and monster
// pages written for the travel tests (Q1's default) and one monster page written here; the curated
// tables with the shipped table of transport methods and a list of travel pages that names them.

// A lizard of the Lizards task that no row of its task page names, with the LocLines of a page
// written for these tests: one place of the task's table, and one the table does not have.
const GRIMY_LIZARD = {
  title: 'Grimy Lizard',
  revid: 1,
  timestamp: '2026-10-14T08:00:00Z',
  content: [
    '==Locations==',
    '{{LocLine|name=Grimy Lizard|location=[[Karuulm Slayer Dungeon]]|levels=50|members=Yes|mapID=0|plane=0}}',
    '{{LocLine|name=Grimy Lizard|location=[[Test Cave]]|levels=50|members=Yes|mapID=0|plane=0}}',
  ].join('\n'),
};
// The list of travel-pages: the pages above, and places of the fixtures whose pages it does not hold.
const TRAVEL_LIST = {
  generatedAt: '2026-10-14',
  places: ['Karuulm Slayer Dungeon', 'Taverley Dungeon', 'Test Cave', 'Test Dungeon', 'Test Tower', 'Zul-Andra'],
  konarAreas: [],
  monsterPages: ['Baby testmonster', 'Grimy Lizard', 'Testmonster'],
};
const travelTables = () => ({ ...fx.tables(), transports: transportTable(), travelPages: TRAVEL_LIST });
function travelValues() {
  const pages = [...standInPlacePages(), ...standInMonsterPages(), GRIMY_LIZARD];
  return {
    ...datasetValues(),
    [TRAVEL_PAGES]: { pages: Object.fromEntries(pages.map((page) => [page.title, travelEntry(page, [page.title])])), order: pages.map((page) => page.title), checkedAt: DATA_AT },
  };
}
// Engines over those datasets once the copy of travel-pages has arrived, as the app has them after
// its start.
async function travelWorld(options = {}) {
  const made = world({ tables: travelTables(), values: travelValues(), ...options });
  await made.datasets.get(TRAVEL_PAGES);
  return made;
}

const ZUL_ANDRA_TELEPORT = 12938;
const LIZARDS = 'slayer:lizards';
const KONAR = 'Konar quo Maten';
const NO_FACTS = { amount: null, multicombat: null, cannon: null, safespot: null };
const placesOf = (view) => view.groups.flatMap((group) => group.places);
const labelsOf = (places) => places.map((place) => place.label);
// The mid bank with ten Zul-andra teleports, and whatever else a test gives the account.
const withScrolls = (more = {}) => fx.accountWith({ bank: [...fx.bank('mid'), { id: ZUL_ANDRA_TELEPORT, qty: 10 }], ...more });
// The rows of the Lizards task page, as the travel model reads them.
const lizardRows = () => parseLocationTables(fx.slayerTasksValue().pages['Slayer task/Lizards'].content, {
  monsterPages: fx.slayerCatalogue().entry('Lizards').monsterPages.map((monster) => monster.page),
});

describe('engines: the skills', () => {
  beforeEach(resetSpies);

  // The gear tables with the twenty-three pages of the skilling fixtures among them.
  const skillingValues = (pageOf = fx.skillingPageEntry) => {
    const values = datasetValues();
    const gear = values['gear-tables'];
    return {
      ...values,
      'gear-tables': {
        pages: { ...gear.pages, ...Object.fromEntries(fx.SKILLING_GOLDEN.map((title) => [title, pageOf(title)])) },
        order: [...gear.order, ...fx.SKILLING_GOLDEN],
      },
    };
  };
  const skilling = (options = {}) => world({ account: holding('skiller'), values: skillingValues(), ...options });
  const PLACES = fx.tables().skilling.places.map((place) => place.id);
  const SKILLS_HERE = fx.tables().skilling.skills.map((row) => `skilling:${row.skill}`);

  it('engines: skills() lists the seventeen skills, builds no setup, and knows no account the store does not hold', async () => {
    const { engines, id } = skilling({ account: holding('skiller', { skills: levels({ mining: 72, attack: 60 }) }) });

    const view = await engines.skills(id);

    expect(Object.keys(view)).toEqual(['accountId', 'bank', 'missing', 'skills']);
    expect(view).toMatchObject({ accountId: id, bank: { known: true, source: 'exporter' }, missing: [] });
    expect(view.skills).toHaveLength(17);
    expect(view.skills.find((row) => row.key === 'mining')).toMatchObject({ name: 'Mining', level: 72, places: 5, tool: { wikiName: 'Rune pickaxe' } });
    expect(buildSetup).not.toHaveBeenCalled();
    expect(summariseVariants).not.toHaveBeenCalled();
    expect(await engines.skills('rsn:nobody')).toBeNull();
    expect(await engines.skill('rsn:nobody', 'mining')).toBeNull();
    // Without equipment data the grid is still there, and no setup is.
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bare = skilling({ without: ['equipment', 'aliases'] });
    expect(await bare.engines.skills(bare.id)).toMatchObject({ missing: ['equipment', 'aliases'], skills: { length: 17 } });
    expect((await bare.engines.skill(bare.id, 'mining')).choices.filter((choice) => choice.state !== 'noTable')).toEqual([]);
    expect((await bare.engines.setup(bare.id, ask('skilling:mining'))).result).toBeNull();
    // Nothing tells the tools of the bank there, so none is said not to be found.
    expect((await bare.engines.skill(bare.id, 'mining')).next).toEqual([]);
    // While either of the two is missing nothing is said of a page: it may have its table.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const without of ['equipment', 'gear-tables']) {
      const half = skilling({ without: [without] });
      const places = (await half.engines.skill(half.id, 'mining')).choices.filter((choice) => choice.kind === 'place');
      expect(places.map((choice) => [choice.state, choice.note]), without).toEqual(Array(4).fill(['noTable', null]));
      // These engines have no progress datasets: it costs the page its goal, and the log one line.
      logged.mockClear();
      const { goal } = await half.engines.skill(half.id, 'woodcutting');
      expect([goal, logged.mock.calls]).toEqual([null, []]);
      const other = skilling({ without: [without] });
      for (const key of ['mining', 'woodcutting', 'mining']) await other.engines.skill(other.id, key);
      expect(logged.mock.calls.map((call) => call.map(String).join(' '))).toEqual([expect.stringContaining('Could not work out the goal of a skill')]);
    }
    logged.mockRestore();
  });

  it('engines: every skill and place has a setup in both modes, under the id its skill offers it by', async () => {
    const { engines, id, settings } = skilling();
    const offered = [];
    for (const { key } of (await engines.skills(id)).skills) {
      const view = await engines.skill(id, key);
      expect(view, key).toMatchObject({ accountId: id, skill: { key }, missing: [], methods: null });
      expect(view.choices.filter((choice) => choice.state === 'noTable'), key).toEqual([]);
      offered.push(...view.choices.map((choice) => choice.activityId));
    }
    expect(sorted(new Set(offered.filter((activityId) => activityId.startsWith('skilling:'))))).toEqual(sorted([...SKILLS_HERE, ...PLACES]));

    for (const mode of MODES) {
      settings.mode = mode;
      for (const activityId of [...SKILLS_HERE, ...PLACES]) {
        const view = await engines.setup(id, ask(activityId));
        expect(view.activity, activityId).toMatchObject({ id: activityId, kind: 'skilling' });
        expect(view.result, activityId).toMatchObject({ activityId, mode });
        expect(view.chosen, activityId).toMatchObject({ by: 'default' });
        expect(view.taskSwitch, activityId).toBe(false);
      }
    }
  });

  it('engines: a composed table is shown as one of GearScape, and none of its sentences speaks of a choice of the wiki', async () => {
    const { engines, id, settings } = skilling();
    for (const mode of MODES) {
      settings.mode = mode;
      for (const activityId of SKILLS_HERE) {
        const view = await engines.setup(id, ask(activityId));
        expect(view.activity.pages, activityId).toEqual([expect.objectContaining({ role: 'composed', revid: null, checkedAt: null })]);
        expect(view.variants.map((variant) => variant.source), activityId).toEqual(['gearscape']);
        expect(JSON.stringify(view), activityId).not.toMatch(/"WIKI_TOP"|"WIKI_RANK"|"WIKI_EQUAL_ALT"|"VARIANT_DEFAULT"|"FILL_STAT"/);
      }
    }
  });

  it('engines: selfCheck reports nothing for a skiller and reaches every skill and place, and with scope task none', async () => {
    const { engines, id } = skilling({ account: holding('skiller', { skills: levels({ mining: 72, attack: 60, fishing: 50, woodcutting: 70 }) }) });

    expect(await engines.selfCheck(id)).toEqual([]);
    for (const activityId of [...SKILLS_HERE, ...PLACES]) expect(activitiesOf(buildSetup), activityId).toContain(activityId);
    vi.mocked(buildSetup).mockClear();
    expect(await engines.selfCheck(id, { scope: 'task' })).toEqual([]);
    expect(buildSetup).not.toHaveBeenCalled();
  });

  it('engines: without prices the places in the Wilderness are held back, the others are there, and selfCheck reports nothing', async () => {
    const { engines, id } = skilling({ without: ['prices'] });
    const heldBack = [];
    for (const activityId of PLACES) {
      const { result, extras } = await engines.setup(id, ask(activityId));
      if (result.withheld === undefined) {
        expect(Object.values(result.slots).some((slot) => slot.pick !== null || slot.tool != null), activityId).toBe(true);
        continue;
      }
      heldBack.push(activityId);
      // Not even the tool, which is the one thing a skilling setup always brings.
      expect(result, activityId).toMatchObject({ slots: {}, special: [], inventories: [], loadouts: [], checklist: null });
      expect(extras, activityId).toEqual([]);
    }
    const inWilderness = fx.tables().skilling.places.filter((place) => place.wilderness).map((place) => place.id);
    expect(inWilderness.length).toBeGreaterThan(0);
    expect(heldBack).toEqual(inWilderness);
    expect(await engines.selfCheck(id)).toEqual([]);
  });

  it('engines: chooseVariant stores the table of a place, and refuses an id that is none', async () => {
    const { engines, store, id } = skilling();
    const place = 'skilling:black-chinchompas';
    const view = await engines.setup(id, ask(place));
    const other = view.variants.find((variant) => variant.id !== view.chosen.variantId);

    expect(await engines.chooseVariant(id, place, other.id)).toBe(true);
    expect(store.setManual).toHaveBeenLastCalledWith(id, { variantChoice: { [place]: other.id } });
    expect((await engines.setup(id, ask(place))).chosen).toEqual({ variantId: other.id, by: 'user' });

    store.setManual.mockClear();
    expect(await engines.chooseVariant(id, place, 'Hunter training#g99')).toBe(false);
    for (const activityId of ['skilling:attack', 'skilling:nowhere', 'skilling:', 'skilling:Mining', 'skilling:__proto__']) {
      expect(await engines.setup(id, ask(activityId)), activityId).toBeNull();
      expect(await engines.chooseVariant(id, activityId, other.id), activityId).toBe(false);
    }
    expect(await engines.skill(id, 'attack')).toBeNull();
    expect(store.setManual).not.toHaveBeenCalled();
  });

  it('engines: a place in the Wilderness is picked for risk, with a switch of its own', async () => {
    const { engines, id, settings } = skilling({ account: holding('mid') });
    const temple = await engines.setup(id, ask('skilling:chaos-temple'));

    expect(temple.result.risk).toMatchObject({ zone: 'in', kept: 3, on: true });
    expect(codesOf(temple.result.notes)).toContain('WILDERNESS_BOSS');
    settings.more = { wildernessRiskOff: ['skilling:chaos-temple'] };
    expect((await engines.setup(id, ask('skilling:chaos-temple'))).result.risk).toMatchObject({ on: false });
    // Nowhere else is anything said of it.
    const inWilderness = ['skilling:chaos-temple', 'skilling:black-chinchompas', 'skilling:rogues-castle'];
    for (const activityId of PLACES.filter((each) => !inWilderness.includes(each))) {
      const { result } = await engines.setup(id, ask(activityId));
      if (result.risk !== null) expect([activityId, result.risk.zone]).toEqual(['skilling:abyss', 'approach']);
    }
  });

  it('engines: a place whose page has lost its gear table says so, and its skill still has the general setup', async () => {
    const values = skillingValues((title) => (title === 'Shooting Stars' ? { ...fx.skillingPageEntry(title), tables: [] } : fx.skillingPageEntry(title)));
    const { engines, id } = skilling({ values });

    const { choices } = await engines.skill(id, 'mining');

    expect(choices.find((choice) => choice.activityId === 'skilling:shooting-stars')).toMatchObject({ state: 'noTable', note: reason('SKILL_NO_TABLE', { place: 'Shooting Stars', skill: 'Mining' }) });
    expect(choices[0]).toMatchObject({ activityId: 'skilling:mining', state: 'open' });
    expect(await engines.setup(id, ask('skilling:shooting-stars'))).toMatchObject({ activity: { kind: 'skilling', title: 'Shooting Stars' }, variants: [], result: null });
    expect(await engines.selfCheck(id)).toEqual([]);
  });

  it('engines: a page that cannot be read costs its place the setup, and no other choice', async () => {
    vi.mocked(parsePage).mockImplementation((page) => {
      if (page.title === 'Shooting Stars') throw new Error('planted fault');
      return realPages.parsePage(page);
    });
    const { engines, id } = skilling();

    const { choices } = await engines.skill(id, 'mining');

    expect(choices.map((choice) => choice.state)).not.toContain('noTable');
    await expect(engines.setup(id, ask('skilling:shooting-stars'))).rejects.toThrow('planted fault');
    expect(await engines.selfCheck(id)).toEqual(['skilling:shooting-stars: the setups could not be built: planted fault']);
  });

  it('engines: skill() names what the next level completes once the progress data is there, and waits for none of it', async () => {
    const values = { ...skillingValues(), ...progressDatasetValues() };
    const account = goalAccount('mid', 'full');
    const { engines, id } = skilling({ account, values });
    const progressed = await engines.progress(id);
    expect(progressed).not.toBeNull();

    const goals = [];
    for (const { key } of (await engines.skills(id)).skills) {
      const { goal } = await engines.skill(id, key);
      const row = await engines.goal(id, `skill:${key}`);
      const said = row === null ? null : row.goal.extra.find((line) => line.code === 'GOAL_SKILL').params;
      // The page of a skill names the first of them, and how many more there are.
      const more = said === null ? 0 : said.items.length - 1 + (said.more ?? 0);
      expect(goal, key).toEqual(said === null ? null : reason('SKILL_GOAL', { skill: said.skill, level: said.level, goal: said.items[0], ...(more > 0 ? { more } : {}) }));
      if (goal !== null) goals.push(key);
    }
    expect(goals.length).toBeGreaterThan(0);
    // The first copy of a progress dataset that never arrives holds nothing up.
    const waiting = skilling({ account, values: skillingValues(), loads: { quests: () => new Promise(() => {}) } });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await waiting.engines.skill(waiting.id, 'mining')).goal).toBeNull();
    // Nor is one that has not arrived a fault.
    logged.mockClear();
    for (const name of ['quests', 'quest-list', 'progress-pages']) {
      const some = skilling({ account, values, loads: { [name]: () => new Promise(() => {}) } });
      for (const key of goals) expect((await some.engines.skill(some.id, key)).goal, `${name} ${key}`).toBeNull();
    }
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe('engines: upgrades', () => {
  beforeEach(resetSpies);

  const COINS = 995;
  // An account that holds one of the fixture banks, with the cash of `gp` beside it: the banks of the
  // fixtures hold their coins under another id, which counts as no cash.
  const withCash = (bankName, gp, more = {}) => fx.accountWith({ bank: [...fx.bank(bankName), { id: COINS, qty: gp }], ...more });
  const entriesOf = (view) => view.groups.flatMap((group) => group.entries);
  const keysOf = (view) => view.groups.map((group) => (group.key === 'save' ? `save ${group.upTo}` : group.key));

  it('engines: upgrades() lists what the bank should get next over the bosses open to it, and knows no account the store does not hold', async () => {
    const { engines, id, yieldImpl } = world({ account: withCash('early', 1_000_000) });

    const view = await engines.upgrades(id);

    expect(Object.keys(view)).toEqual(['accountId', 'noPrices', 'bank', 'missing', 'pricesAt', 'places', 'state', 'ironman', 'gp', 'order', 'groups', 'hidden', 'none']);
    expect(view).toMatchObject({ accountId: id, bank: { known: true, source: 'exporter' }, missing: [], pricesAt: DATA_AT, state: 'ok', ironman: false, gp: 1_000_000, none: null });
    expect(view.places).toBeGreaterThan(5);
    expect(view.order).toEqual(reason('UPGRADE_ORDER'));
    // What the cash buys, then what it does not, under the price it costs up to.
    expect(keysOf(view)).toEqual(['buy', 'save 10000000']);
    expect(view.groups[0].entries.every((entry) => entry.price <= 1_000_000)).toBe(true);
    expect(view.groups[1].entries.every((entry) => entry.price > 1_000_000)).toBe(true);
    // Each claim names the boss and the setup it is made at.
    for (const entry of entriesOf(view)) {
      expect(entry.at.length, entry.name).toBe(entry.bosses);
      for (const at of entry.at) expect(at.activityId, entry.name).toMatch(/^boss:[a-z0-9-]+$/);
    }
    // The page yields to the event loop at least once a boss.
    expect(yieldImpl.mock.calls.length).toBeGreaterThan(view.places);
    expect(await engines.upgrades('rsn:nobody')).toBeNull();
  });

  it('engines: the setup a claim names is the one setup() opens with that variant asked for', async () => {
    const { engines, id } = world({ account: holding('early') });
    const view = await engines.upgrades(id);
    const claims = entriesOf(view).flatMap((entry) => entry.at).slice(0, 6);

    expect(claims.length).toBeGreaterThan(0);
    for (const { activityId, variantId, setup } of claims) {
      const opened = await engines.setup(id, ask(activityId, variantId));
      const shown = opened.variants.find((variant) => variant.id === variantId);
      // A claim may be made at the setup a boss opens with, which is then no setup asked for.
      expect(opened.chosen, activityId).toEqual({ variantId, by: shown.isDefault ? 'default' : 'asked' });
      expect(shown.label, activityId).toBe(setup);
    }
  });

  it('engines: an ironman is shown one list, without a price and without cash', async () => {
    const { engines, id } = world({ account: { ...withCash('early', 1_000_000), mode: 'ironman' } });

    const view = await engines.upgrades(id);

    expect(view).toMatchObject({ state: 'ok', ironman: true, gp: null });
    expect(keysOf(view)).toEqual(['all']);
    expect(entriesOf(view).every((entry) => entry.price === null)).toBe(true);
  });

  it('engines: the milestones of Next steps give the items to earn, each with the goal that leads to it', async () => {
    // With the datasets of Next steps, which orders them.
    const { engines, id } = world({ account: { ...withCash('early', 1_000_000), mode: 'ironman' }, tables: progressTables(), values: progressValues() });
    const known = new Set(milestones().rows.map((row) => `unlock:${row.id}`));

    const view = await engines.upgrades(id);

    expect(keysOf(view)).toEqual(['all', 'earn']);
    const earn = view.groups.at(-1).entries;
    expect(earn.length).toBeGreaterThan(0);
    for (const entry of earn) {
      expect(known.has(entry.goalId), entry.name).toBe(true);
      expect(entry.price, entry.name).toBeNull();
    }
    expect(earn.map((entry) => entry.name)).toContain('Barrows gloves');

    // Each says where its goal stands in Next steps as the account is now, and those that can be done first
    // stand first.
    const steps = new Map((await engines.progress(id)).groups.flatMap((group) => group.goals.map((goal) => [goal.id, group.id])));
    const order = ['now', 'almost', 'later', 'unknown'];
    const rank = (entry) => (entry.step === null ? order.length : order.indexOf(entry.step.params.step));
    for (const entry of earn) expect(entry.step, entry.name).toEqual(steps.has(entry.goalId) ? reason('UPGRADE_EARN_STEP', { step: steps.get(entry.goalId) }) : null);
    expect(earn.some((entry) => entry.step !== null)).toBe(true);
    expect(earn.map(rank)).toEqual(earn.map(rank).sort((a, b) => a - b));
    // Asked again while nothing changed: the same list.
    expect(await engines.upgrades(id)).toBe(view);
  });

  it('engines: a bank that is not known gives no list, and builds no boss', async () => {
    const { engines, id } = world({ account: fx.accountWith({ skills: levels({ attack: 70 }) }) });

    const view = await engines.upgrades(id);

    expect(view).toMatchObject({ bank: { known: false, at: null, source: null }, state: 'noBank', places: 0, groups: [], gp: null, order: null, none: null, hidden: null });
    expect(summariseVariants).not.toHaveBeenCalled();
  });

  it('engines: without prices the list is one, and without the gear tables there is nothing to offer', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const unpriced = world({ account: withCash('early', 1_000_000), without: ['prices'] });
    const view = await unpriced.engines.upgrades(unpriced.id);
    expect(view).toMatchObject({ missing: ['prices'], pricesAt: null, gp: 1_000_000 });
    expect(keysOf(view)).toEqual(['all']);

    const bare = world({ account: holding('early'), without: ['gear-tables'] });
    expect(await bare.engines.upgrades(bare.id)).toMatchObject({ missing: ['gear-tables'], state: 'ok', places: 0, groups: [], none: reason('UPGRADE_NONE') });
    quiet.mockRestore();
  });

  it('engines: a bank with the best of everything has nothing to offer', async () => {
    const { engines, id } = world({ account: holding('late') });

    const view = await engines.upgrades(id);

    expect(view).toMatchObject({ state: 'ok', groups: [], none: reason('UPGRADE_NONE') });
  });

  it('engines: the list is kept until the bank, the marks, the settings, the mode or the prices change', async () => {
    const account = withCash('early', 1_000_000);
    const { engines, id, store, settings, renew } = world({ account });

    const first = await engines.upgrades(id);
    // Asked again while nothing changed, and by two at once: the same list.
    expect(await engines.upgrades(id)).toBe(first);
    const [a, b] = await Promise.all([engines.upgrades(id), engines.upgrades(id)]);
    expect([a, b]).toEqual([first, first]);
    expect(a).toBe(first);
    // The account stored again with nothing new: the same. (A bank stored again is a new bank: the
    // page says how old the bank is, as the boss list does.)
    store.byId.set(id, resynced(account, []));
    expect(await engines.upgrades(id)).toBe(first);
    // A setting that decides nothing here: the same.
    settings.mode = 'recommended';
    expect(await engines.upgrades(id)).toBe(first);

    // A new fetch of the prices.
    await renew('prices');
    const priced = await engines.upgrades(id);
    expect(priced).not.toBe(first);
    expect(priced.pricesAt).toBeGreaterThan(first.pricesAt);
    // The rule of the Wilderness.
    settings.more = { wildernessLimit: 100_000 };
    const ruled = await engines.upgrades(id);
    expect(ruled).not.toBe(priced);
    expect(await engines.upgrades(id)).toBe(ruled);
    // A mark: an item the user cannot use.
    const marked = { ...store.get(id), manual: { ...store.get(id).manual, unusable: [entriesOf(ruled)[0].id] } };
    store.byId.set(id, marked);
    const unmarked = await engines.upgrades(id);
    expect(unmarked).not.toBe(ruled);
    expect(entriesOf(unmarked).map((entry) => entry.id)).not.toContain(entriesOf(ruled)[0].id);
    // The mode, which is no part of the account's data key.
    store.byId.set(id, { ...marked, mode: 'hardcore' });
    expect(await engines.upgrades(id)).toMatchObject({ ironman: true, gp: null, groups: [{ key: 'all' }] });
    // The bank.
    store.byId.set(id, withCash('early', 5_000_000));
    expect((await engines.upgrades(id)).gp).toBe(5_000_000);
  });

  it('engines: an account asked for while the list of another is built gets its own list, and each the one of its bank', async () => {
    const early = withCash('early', 1_000_000);
    const mid = { ...withCash('mid', 1_000_000), id: 'rsn:mid tester', rsn: 'Mid Tester' };
    const { engines } = world({ account: early, store: fakeStore(early, mid) });
    const alone = await world({ account: mid }).engines.upgrades(mid.id);

    // The second is asked for before the first is done: one account build is kept at a time.
    const [first, second, again] = await Promise.all([engines.upgrades(early.id), engines.upgrades(mid.id), engines.upgrades(early.id)]);
    expect([first.accountId, second.accountId, again.accountId]).toEqual([early.id, mid.id, early.id]);
    expect(entriesOf(second).map((entry) => entry.name)).toEqual(entriesOf(alone).map((entry) => entry.name));
    expect(entriesOf(first).map((entry) => entry.name)).not.toEqual(entriesOf(second).map((entry) => entry.name));
    expect(again).toEqual(first);
  });

  it('engines: a list that could not be built is not kept, and the next call tries again', async () => {
    const tables = fx.tables();
    let fail = true;
    const given = Object.defineProperty({ ...tables }, 'wearRequirements', {
      enumerable: true,
      get() {
        if (!fail) return tables.wearRequirements;
        fail = false;
        throw new Error('planted fault');
      },
    });
    const { engines, id } = world({ account: holding('early'), tables: given });

    await expect(engines.upgrades(id)).rejects.toThrow('planted fault');
    expect((await engines.upgrades(id)).state).toBe('ok');
  });
});

describe('engines: upgrades, locked', () => {
  beforeEach(resetSpies);

  it('engines: upgrades() answers { locked: true } for a locked account before any boss gear is built, and in full once unlocked', async () => {
    const account = fx.accountWith({ bank: fx.bank('early') });
    const locked = world({ account, isUnlocked: () => false });

    expect(await locked.engines.upgrades(locked.id)).toEqual({ locked: true });
    // No catalogue row, boss page or setup was built: the paid build was skipped.
    expect(built()).toEqual({ catalogue: 0, pages: 0, summaries: 0, setups: 0 });
    expect(await locked.engines.upgrades('rsn:nobody')).toBeNull();

    resetSpies();
    const open = world({ account, isUnlocked: () => true });
    const view = await open.engines.upgrades(open.id);
    expect(view.locked).toBeUndefined();
    expect(view.state).toBe('ok');
    expect(built().catalogue).toBeGreaterThan(0);
  });
});

describe('engines: Getting there', () => {
  beforeEach(resetSpies);

  it('engines: travel of a boss gives its places and routes for the active account', async () => {
    const { engines, id } = await travelWorld({ account: withScrolls() });

    const view = await engines.travel(id, { activityId: ZULRAH });

    expect(view).toMatchObject({
      accountId: id,
      subject: { kind: 'boss', id: ZULRAH, name: 'Zulrah', monster: null },
      notes: [],
      elsewhere: null,
      lockedPlaces: [],
      lockedReason: null,
      missing: [],
    });
    // The one line of Zulrah's row on the Boss page, with the route of its own strategy page.
    expect(placesOf(view)).toHaveLength(1);
    const [place] = placesOf(view);
    expect(place).toMatchObject({ key: 'zul-andra', page: 'Zul-Andra', label: 'Zul-Andra', wikiUrl: 'https://oldschool.runescape.wiki/w/Zul-Andra' });
    expect(place.route.source).toMatchObject({ page: 'Zulrah/Strategies', section: 'Transportation' });
    // Its first way is a Zul-andra teleport scroll, found in the synced bank of this account.
    expect(place.route.suggested.steps.map((step) => step.methods.map((method) => [method.name, method.status]))).toEqual([[['Zul-andra teleport', 'met']]]);
    expect(place.route.suggestReason.code).toBe('ROUTE_SUGGESTED');

    // The same boss for an account without the scroll: the way is no suggestion, and with the
    // inventory and the worn items not synced it is not known, never "not found".
    const plain = await travelWorld({ account: holding('mid') });
    const route = placesOf(await plain.engines.travel(plain.id, { activityId: ZULRAH }))[0].route;
    expect(route.suggested).toBeNull();
    expect(route.suggestReason.code).toBe('ROUTE_NONE_OPEN');
    expect(route.others.find((way) => way.steps[0]?.methods[0]?.name === 'Zul-andra teleport').status).toBe('unknown');
  });

  it('engines: travel answers null for an account it does not hold and for an id that names no subject', async () => {
    const { engines, id, datasets } = await travelWorld();
    const asked = vi.spyOn(datasets, 'get');

    expect(await engines.travel('rsn:nobody', { activityId: ZULRAH })).toBeNull();
    // Nothing is read for an account that is not there.
    expect(asked).not.toHaveBeenCalled();
    // A boss the table does not have, a category the data does not have or spells otherwise, the
    // setup of a task without data, the strategy page of a special monster, and what is no id.
    for (const activityId of ['boss:nobody', 'slayer:nothing', 'slayer:Blue Dragons', 'slayer:', UNKNOWN_TASK, BASILISK_KNIGHT, 'monster:vorkath', 'quest:x', 'vorkath', '', null, undefined]) {
      expect(await engines.travel(id, { activityId }), String(activityId)).toBeNull();
    }
    expect(await engines.travel(id)).toBeNull();
    // An id that names nothing is answered before anything is parsed.
    expect(buildTravelShared).not.toHaveBeenCalled();
  });

  it('engines: every mark a view offers is one account:setUnlock takes', async () => {
    const { engines, id } = await travelWorld({ account: holding('mid', { quests: { 'Fairytale II - Cure a Queen': 'IN_PROGRESS' } }) });
    const marks = new Set();
    const collect = (view) => {
      const places = [...placesOf(view), ...view.lockedPlaces, ...(view.elsewhere?.places ?? [])];
      for (const place of places) {
        const route = place.route;
        const ways = route === null ? [] : [route.suggested, ...route.others, ...route.locked].filter(Boolean);
        for (const way of ways) for (const step of way.steps) for (const method of step.methods) for (const unlock of method.unlocks) marks.add(unlock.id);
      }
    };
    for (const key of fx.tables().bossKeys.rows.map((row) => row.key)) collect(await engines.travel(id, { activityId: `boss:${key}` }));
    for (const category of ['Blue dragons', 'Basilisks', 'Lizards', 'Trolls']) collect(await engines.travel(id, { activityId: `slayer:${category.toLowerCase()}` }));
    collect(await engines.travel(id, { activityId: LIZARDS, monster: 'Grimy Lizard' }));

    // On these pages the mark offered is a one-time unlock of an item (Doom of Mokhaiotl's way by
    // the Pendant of Ates to Kastori). The fairy ring codes, and with them the mark of a partial
    // Fairytale II, are not checked while the page "Fairy rings" is not saved (Q1). The marks of a
    // place (the house) are held against the same check by every place key (places.test.js).
    expect(marks).toContain('travel:pendant-of-ates:kastori');
    for (const mark of marks) expect(isUnlockId(mark), mark).toBe(true);
  });

  it("engines: travel of a boss whose row could not be built rejects with the row's line", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { engines, id } = await travelWorld({ tables: { ...tablesWithFaulty('vorkath'), transports: transportTable(), travelPages: TRAVEL_LIST } });

    await expect(engines.travel(id, { activityId: VORKATH })).rejects.toThrow('vorkath: the row could not be built: planted fault');
    // The other bosses are whole.
    expect(placesOf(await engines.travel(id, { activityId: ZULRAH })).map((place) => place.label)).toEqual(['Zul-Andra']);
  });

  it('engines: travel of a Slayer category applies Konar only on that task', async () => {
    const { engines, id } = await travelWorld({ account: onTask('Blue dragons', null, { master: KONAR, location: 'Taverley Dungeon' }) });

    const view = await engines.travel(id, { activityId: BLUE_DRAGONS });

    expect(view.subject).toEqual({ kind: 'task', id: BLUE_DRAGONS, name: 'Blue Dragons', monster: null });
    expect(view.notes).toEqual([reason('PLACE_ASSIGNED', { area: 'Taverley Dungeon', master: KONAR })]);
    // Both rows of the area (review of 2026-10-15, finding 6).
    expect(labelsOf(placesOf(view))).toEqual(['Taverley Dungeon', 'Taverley Dungeon (upper level)']);
    // The task page has ten rows: the other eight stand behind the fold.
    expect(view.elsewhere.places).toHaveLength(8);
    expect(view.elsewhere.reason).toEqual(reason('PLACE_ELSEWHERE', { n: 8, area: 'Taverley Dungeon' }));

    // Lizards is no task of the account: every place of its table is in the list, and none is assigned.
    const lizards = await engines.travel(id, { activityId: LIZARDS });
    expect(lizards.subject).toEqual({ kind: 'task', id: LIZARDS, name: 'Lizards', monster: null });
    expect(lizards.notes).toEqual([]);
    expect(lizards.elsewhere).toBeNull();
    expect(new Set(labelsOf([...placesOf(lizards), ...lizards.lockedPlaces]))).toEqual(new Set(lizardRows().map((row) => row.label)));
  });

  it("engines: Konar's area counts only on that task", async () => {
    // The same area on a Trolls task, and an account on no task: Blue dragons is shown alike for both.
    const trolls = await travelWorld({ account: onTask('Trolls', null, { master: KONAR, location: 'Taverley Dungeon' }) });
    const idle = await travelWorld({ account: holding('mid', { slayer: slayerTask(null) }) });
    const onTrolls = await trolls.engines.travel(trolls.id, { activityId: BLUE_DRAGONS });
    const onNothing = await idle.engines.travel(idle.id, { activityId: BLUE_DRAGONS });
    expect(onTrolls.notes).toEqual([]);
    expect(onTrolls.elsewhere).toBeNull();
    expect(onTrolls).toEqual(onNothing);
    expect(new Set(labelsOf(placesOf(onTrolls))).size).toBeGreaterThan(1);
    // On its own task the area decides: no row of Trolls names it, so it is a place of its own.
    const own = await trolls.engines.travel(trolls.id, { activityId: TROLLS });
    expect(own.notes).toEqual([reason('PLACE_ASSIGNED', { area: 'Taverley Dungeon', master: KONAR })]);
    expect(placesOf(own).map((place) => [place.label, place.page])).toEqual([['Taverley Dungeon', 'Taverley Dungeon']]);

    // A boss the task counts for is fought where the Boss page says, area or not.
    const konar = await travelWorld({ account: onTask('Blue dragons', null, { master: KONAR, location: 'Taverley Dungeon' }) });
    const vorkath = await konar.engines.travel(konar.id, { activityId: VORKATH });
    expect(vorkath.notes).toEqual([]);
    expect(labelsOf(placesOf(vorkath))).toEqual(['Ungael']);
  });

  it('engines: a monster that is no monster of the task is ignored', async () => {
    const { engines, id } = await travelWorld();
    const plain = await engines.travel(id, { activityId: LIZARDS });

    for (const monster of ['Testmonster', 'Blue dragon', 'grimy lizard', '<b>Grimy Lizard</b>', '', 7]) {
      expect(await engines.travel(id, { activityId: LIZARDS, monster }), String(monster)).toEqual(plain);
    }
    expect(plain.subject.monster).toBeNull();
    // A boss has no monster to pick.
    expect(await engines.travel(id, { activityId: ZULRAH, monster: 'Zulrah' })).toEqual(await engines.travel(id, { activityId: ZULRAH }));
  });

  it("engines: a picked monster of a task with a table, without rows of its own, gets its own page's places", async () => {
    const { engines, id } = await travelWorld();
    const karuulm = lizardRows().find((row) => row.page === 'Karuulm Slayer Dungeon');
    expect(lizardRows().some((row) => (row.monsters ?? []).includes('Grimy Lizard'))).toBe(false);

    const view = await engines.travel(id, { activityId: LIZARDS, monster: 'Grimy Lizard' });

    expect(view.subject).toEqual({ kind: 'task', id: LIZARDS, name: 'Lizards', monster: 'Grimy Lizard' });
    expect(view.notes).toEqual([]);
    expect(view.groups.map((group) => [group.monster, group.label])).toEqual([['Grimy Lizard', 'Grimy Lizard']]);
    // The two LocLines of its page, in their order: neither has a way the account is known to use.
    // The place the table has keeps the facts and notes of its row; the other stands with its page.
    const [first, second] = placesOf(view);
    expect(placesOf(view)).toHaveLength(2);
    expect(first).toMatchObject({ page: 'Karuulm Slayer Dungeon', label: 'Karuulm Slayer Dungeon', facts: { ...NO_FACTS, ...karuulm.facts } });
    expect(first.notes).toEqual(karuulm.notes.map((text) => reason('PLACE_NOTE', { text })));
    // Its page is on the list and not in the copy: the page GearScape lacks.
    expect(first.route.empty).toEqual(reason('ROUTE_PAGE_NOT_HELD', { page: 'Karuulm Slayer Dungeon' }));
    expect(second).toMatchObject({ page: 'Test Cave', label: 'Test Cave', facts: NO_FACTS, notes: [] });
    expect(second.route.source.page).toBe('Test Cave');
  });

  it('engines: travel builds the shared parse once per change of the datasets', async () => {
    const { engines, id, renew, store } = await travelWorld({ account: onTask('Blue dragons') });

    await engines.travel(id, { activityId: ZULRAH });
    await engines.travel(id, { activityId: BLUE_DRAGONS, monster: 'Blue dragon' });
    await engines.slayer(id);
    expect(buildTravelShared).toHaveBeenCalledTimes(1);
    const [input] = vi.mocked(buildTravelShared).mock.calls[0];
    // What it reads: the datasets of the moment, the catalogue with the places of every boss, and
    // the shipped tables. No quest list is held at run time, so only links name a quest.
    expect(input).toMatchObject({
      gearTables: datasetValues()['gear-tables'],
      slayerTasks: datasetValues()['slayer-tasks'],
      travelPages: travelValues()[TRAVEL_PAGES],
      tables: { transports: transportTable(), travelPages: TRAVEL_LIST },
      quests: null,
    });
    expect(input.bossPage).not.toBeNull();
    expect(input.catalogue.get('zulrah').places).toEqual([{ key: 'zul-andra', page: 'Zul-Andra', label: 'Zul-Andra', for: null }]);

    // A mark of the account is no change of the datasets: the view is worked out again, the parse kept.
    const account = store.get(id);
    store.byId.set(id, { ...account, manual: { ...account.manual, unlocks: { 'travel:poh:jewellery-box': true } }, revision: account.revision + 1 });
    await engines.travel(id, { activityId: ZULRAH });
    expect(buildTravelShared).toHaveBeenCalledTimes(1);

    // A new copy of travel-pages, then of a dataset the catalogues are built from: one parse each.
    await renew(TRAVEL_PAGES);
    await engines.travel(id, { activityId: ZULRAH });
    await engines.slayer(id);
    expect(buildTravelShared).toHaveBeenCalledTimes(2);
    await renew('slayer-tasks');
    await engines.travel(id, { activityId: ZULRAH });
    expect(buildTravelShared).toHaveBeenCalledTimes(3);
  });

  it('engines: travel without travel-pages names the dataset in missing', async () => {
    const { engines, id } = world({ tables: travelTables() });

    const task = await engines.travel(id, { activityId: BLUE_DRAGONS });
    expect(task.missing).toEqual([TRAVEL_PAGES]);
    // Its download failed (the stand-in registry has no copy to give): not downloading.
    expect(task.loading).toEqual([]);
    // A place on the list has no route yet, and is never said to have none.
    const taverley = placesOf(task).find((place) => place.label === 'Taverley Dungeon');
    expect(taverley.route).toBeNull();
    // The boss's own strategy page is at hand: its place has its route, and the view still names
    // what has not arrived.
    const zulrah = await engines.travel(id, { activityId: ZULRAH });
    expect(zulrah.missing).toEqual([TRAVEL_PAGES]);
    expect(placesOf(zulrah)[0].route.source.page).toBe('Zulrah/Strategies');
  });

  // travel-pages is the largest download, and the last the app asks for at start. A view that has
  // the task or the boss to show does not wait for its first copy (plan 5.7, as built).
  it('engines: travel and slayer do not wait for the first download of travel-pages', async () => {
    let finish;
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    const { engines, id, datasets } = world({ account: onTask('Blue dragons'), tables: travelTables(), loads: { [TRAVEL_PAGES]: () => pending } });

    // Answered while the download runs (a call that waited would time the test out); the view says
    // the dataset is still downloading, so the card does not send the player to the connection.
    const during = await engines.travel(id, { activityId: BLUE_DRAGONS });
    expect([during.missing, during.loading]).toEqual([[TRAVEL_PAGES], [TRAVEL_PAGES]]);
    expect(await engines.slayer(id)).toMatchObject({ state: 'task', travelHint: null, missing: [] });

    finish(travelValues()[TRAVEL_PAGES]);
    await datasets.get(TRAVEL_PAGES);
    const arrived = await engines.travel(id, { activityId: BLUE_DRAGONS });
    expect([arrived.missing, arrived.loading]).toEqual([[], []]);
    expect(placesOf(arrived).find((place) => place.label === 'Taverley Dungeon').route.empty).toEqual(reason('ROUTE_PAGE_NOT_HELD', { page: 'Taverley Dungeon' }));
  });

  it("engines: slayer carries the hint of the task's first suggested place, and none without a task", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    // A boss task: Zulrah's first way, a scroll found in the synced bank.
    const boss = await travelWorld({ account: withScrolls({ slayer: slayerTask('Boss', 'Zulrah') }) });
    expect((await boss.engines.slayer(boss.id)).travelHint).toEqual(reason('ROUTE_HINT', { methods: ['Zul-andra teleport'], place: 'Zul-Andra' }));

    // A Konar task in an area no row names: the area's own page. Its first way is the spirit tree
    // to the Tree Gnome Stronghold, which needs Tree Gnome Village.
    const konarTask = (quests) => holding('mid', { quests, slayer: slayerTask('Blue dragons', null, { master: KONAR, location: 'Test Cave' }) });
    const konar = await travelWorld({ account: konarTask({ 'Tree Gnome Village': 'FINISHED' }) });
    expect((await konar.engines.slayer(konar.id)).travelHint).toEqual(reason('ROUTE_HINT', { methods: ['Spirit tree to the Tree Gnome Stronghold'], place: 'Test Cave' }));
    const notYet = await travelWorld({ account: konarTask({ 'Tree Gnome Village': 'NOT_STARTED' }) });
    expect((await notYet.engines.slayer(notYet.id)).travelHint).toBeNull();

    // A task none of whose places has a way known to be open, no task, no Slayer section, a boss
    // task whose boss is not named, a task without data: no hint.
    for (const account of [onTask('Blue dragons'), holding('mid', { slayer: slayerTask(null) }), holding('mid'), onTask('Boss'), onTask('Frost wyrms')]) {
      const { engines, id } = await travelWorld({ account });
      expect((await engines.slayer(id)).travelHint, account.sections.slayer?.value.task ?? 'no section').toBeNull();
    }
  });

  it('engines: a Getting there that throws costs the Slayer view its hint alone, and is said once', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(buildTravelShared).mockImplementation(() => {
      throw new Error('planted fault');
    });
    const { engines, id } = await travelWorld({ account: onTask('Blue dragons') });

    const view = await engines.slayer(id);
    expect(view).toMatchObject({ state: 'task', travelHint: null, missing: [] });
    expect(view.task).toMatchObject({ name: 'Blue dragons', activityId: BLUE_DRAGONS });
    await engines.slayer(id);
    expect(logged.mock.calls).toEqual([['Could not work out the way to slayer:blue dragons:', 'planted fault']]);
    // travel() itself rejects with the fault; the IPC handler says it.
    await expect(engines.travel(id, { activityId: BLUE_DRAGONS })).rejects.toThrow('planted fault');
  });
});

// The variant choice goes through the real account store, which checks a manual patch before
// it keeps it.
// --- Progress (the stage 3b part 1 plan, task 9, 5.9) --------------------------------------------

// The curated tables with those progress reads, and the dataset values with the four progress
// datasets of the fixtures (the Combat Achievement rows with their ids, types and words).
const progressTables = () => ({ ...fx.tables(), questNames: questNames(), milestones: milestones(), transports: transports() });
const progressValues = () => ({ ...datasetValues(), ...progressDatasetValues() });
const PROGRESS_DATASETS = ['quests', 'quest-list', 'progress-pages', 'combat-achievements'];
const progressWorld = ({ account = goalAccount('mid', 'full'), without = [], store = fakeStore(account) } = {}) =>
  world({ account, without, store, tables: progressTables(), values: progressValues() });

const listedGoals = (view) => view.groups.flatMap((group) => group.goals);
const goalIn = (view, goalId) => listedGoals(view).find((goal) => goal.id === goalId) ?? null;
const groupOfGoal = (view, goalId) => view.groups.find((group) => group.goals.some((goal) => goal.id === goalId))?.id ?? null;
// The parts of a NextStepsView that rankGoals() gives, worked out here from the account, the rows of
// its boss list and its SlayerView with the helpers of the goals' own tests (goalData.js).
function rankedAs(account, rows, task = null) {
  const ranked = rankGoals(goalsFor(account, { rows, task }));
  return { pinned: ranked.pinned, groups: GROUPS.map((id) => ({ id, goals: ranked.groups[id] })), top: ranked.top };
}
function expectRanked(view, expected) {
  expect(view.groups).toEqual(expected.groups);
  expect(view.top).toEqual(expected.top);
  expect(view.pinned).toEqual(expected.pinned);
}
const plain = (value) => JSON.parse(JSON.stringify(value));
// The account one sync later with `more` experience in a skill (no level is reached).
function withXp(account, skill, more) {
  const skills = structuredClone(account.sections.skills.value);
  skills[skill].xp += more;
  const section = account.sections.skills;
  return { ...account, sections: { ...account.sections, skills: { ...section, value: skills, at: section.at + 5000 } }, revision: account.revision + 1 };
}
// The account with what the user set by hand: quest states and marks of "I have this".
const withManual = (account, { quests = {}, unlocks = {} }) => ({
  ...account,
  manual: { ...account.manual, quests: { ...account.manual.quests, ...quests }, unlocks: { ...account.manual.unlocks, ...unlocks } },
  revision: account.revision + 1,
});
// The account with its Slayer section's value changed.
const withSlayer = (account, change) => ({ ...withSections(account, { slayer: { ...account.sections.slayer.value, ...change } }), revision: account.revision + 1 });

describe('engines: progress', () => {
  const RFD_PART = "Recipe for Disaster - Another Cook's Quest";

  it('engines: progress() of the fixture account gives the goals of task 7 and the same object while nothing a goal reads changed; another after more experience in a skill; another after a quest is set by hand; another after a diary tier is marked', async () => {
    const account = goalAccount('mid', 'full');
    const { engines, store, id } = progressWorld({ account });

    const view = await engines.progress(id);
    const { rows } = await engines.bosses(id);
    expect(view.accountId).toBe(id);
    expectRanked(view, rankedAs(account, rows));
    expect(view.pinned).toBeNull();
    expect(view.counts).toEqual(Object.fromEntries(view.groups.map((group) => [group.id, group.goals.length])));
    // The mid bank in the form full: goals in each of the four groups (task 7's run over the fixtures).
    for (const group of view.groups) expect(group.goals.length, group.id).toBeGreaterThan(0);
    expect(view.order).toEqual(reason('GOAL_ORDER'));
    // Quests, diaries and Combat Achievements are synced: no note says one is not known.
    expect(view.notes).toEqual([]);
    const sourceOf = (name) => ({ source: 'exporter', at: account.sections[name].at });
    expect(view.sources).toEqual({ quests: sourceOf('quests'), diaries: sourceOf('diaries'), ca: sourceOf('ca') });
    expect(view.missing).toEqual([]);
    expect(checkProgress(view, { account, caTiers: progressCatalogue().caTiers })).toEqual([]);
    // Plain data: nothing a JSON copy would lose crosses IPC.
    expect(plain(view)).toEqual(view);

    // The account stored again by the next sync cycle, with the same values: the same view. (The
    // bank keeps its time, that of the last time it was opened.)
    store.byId.set(id, resynced(account, ['skills', 'quests', 'diaries', 'ca', 'slayer']));
    expect(await engines.progress(id)).toBe(view);

    // More experience in a skill: the boss list reads levels only, the goals read the experience.
    const trained = withXp(account, 'agility', 1000);
    expect(accountDataKey(trained)).toBe(accountDataKey(account));
    store.byId.set(id, trained);
    const afterXp = await engines.progress(id);
    expect(afterXp).not.toBe(view);
    expectRanked(afterXp, rankedAs(trained, rows));
    // Agility 71 is the last thing a goal of the mid bank misses: its experience to go is 1,000 less.
    const xpOf = (model) => goalIn(model, 'skill:agility').extra.find((said) => said.code === 'GOAL_XP').params.xp;
    expect(xpOf(view) - xpOf(afterXp)).toBe(1000);
    expect(await engines.progress(id)).toBe(afterXp);

    // A quest the sync gives no state for, set finished by hand: it is done, and no step any more.
    expect(groupOfGoal(afterXp, 'quest:recipe-for-disaster-another-cook-s-quest')).toBe('unknown');
    const byHand = withManual(trained, { quests: { [RFD_PART]: 'FINISHED' } });
    store.byId.set(id, byHand);
    const afterQuest = await engines.progress(id);
    expect(afterQuest).not.toBe(afterXp);
    expectRanked(afterQuest, rankedAs(byHand, rows));
    expect(goalIn(afterQuest, 'quest:recipe-for-disaster-another-cook-s-quest')).toBeNull();

    // A diary tier marked. With the diaries synced the mark answers nothing (D8), and the view is
    // still worked out again; on an account without the exporter it makes the tier done.
    const marked = withManual(byHand, { unlocks: { 'progress:diary:western-provinces:easy': true } });
    store.byId.set(id, marked);
    const afterMark = await engines.progress(id);
    expect(afterMark).not.toBe(afterQuest);
    expect(afterMark.groups).toEqual(afterQuest.groups);

    const bare = goalAccount('mid', 'noExporter');
    const other = progressWorld({ account: bare });
    const before = await other.engines.progress(other.id);
    expect(groupOfGoal(before, 'diary:western-provinces:easy')).toBe('unknown');
    other.store.byId.set(other.id, withManual(bare, { unlocks: { 'progress:diary:western-provinces:easy': true } }));
    const after = await other.engines.progress(other.id);
    expect(after).not.toBe(before);
    expect(goalIn(after, 'diary:western-provinces:easy')).toBeNull();
    // Without the exporter the notes say what the sync does not give.
    expect(codesOf(after.notes)).toEqual(['QUEST_STATES_UNKNOWN', 'DIARY_UNKNOWN', 'CA_UNKNOWN']);
    expect(after.sources).toEqual({ quests: null, diaries: null, ca: null });
    expect(checkProgress(after, { account: other.store.get(other.id), caTiers: progressCatalogue().caTiers })).toEqual([]);
  });

  it('engines: a new Slayer unlock gives a new NextStepsView', async () => {
    const account = goalAccount('mid', 'full');
    const { engines, store, id } = progressWorld({ account });
    // The leaf of the Slayer helmet that asks for the unlock (the mid bank holds a helmet, so the
    // milestone is done and its page opens all the same), and the milestone the unlock is.
    const unlockLeaf = async () => (await engines.goal(id, 'unlock:slayer-helmet')).goal.leaves.find((leaf) => leaf.req.t === 'slayerUnlock');

    const before = await engines.progress(id);
    // The exporter names no such unlock of the account yet: not known, never "missing".
    expect(account.sections.slayer.value.unlocks).toEqual({});
    expect(await unlockLeaf()).toMatchObject({ status: 'unknown', req: { key: 'slayerHelmet' } });
    expect(goalIn(before, 'unlock:malevolent-masquerade')).toMatchObject({ done: null });
    expect(groupOfGoal(before, 'unlock:malevolent-masquerade')).toBe('unknown');

    // The account stored again with the unlock bought. The boss list does not read the unlocks, so
    // its build is kept; the goals are worked out again.
    const bought = withSlayer(account, { unlocks: { slayerHelmet: true } });
    expect(accountDataKey(bought)).toBe(accountDataKey(account));
    store.byId.set(id, bought);
    const after = await engines.progress(id);
    expect(after).not.toBe(before);
    expect((await unlockLeaf()).status).toBe('met');
    // Malevolent masquerade is had: no step any more.
    expect(goalIn(after, 'unlock:malevolent-masquerade')).toBeNull();
    expectRanked(after, rankedAs(bought, (await engines.bosses(id)).rows));
    // And its page says how the account has it.
    expect((await engines.goal(id, 'unlock:malevolent-masquerade')).panel.have).toEqual(reason('MILESTONE_HAVE', { how: 'slayer' }));
  });

  it("engines: the pinned goal's amount follows the sync", async () => {
    const account = withSlayer(goalAccount('mid', 'full'), structuredClone(SMOKE_SLAYER_TASK));
    const { engines, store, id } = progressWorld({ account });
    const slayerLine = (view) => view.pinned.extra.find((said) => said.code === 'GOAL_SLAYER');

    const before = await engines.progress(id);
    expect(before.pinned).toMatchObject({ id: 'slayer:current', type: 'slayer', title: 'Blue Dragons', done: false, group: null, why: null, score: null });
    expect(slayerLine(before)).toEqual(reason('GOAL_SLAYER', { name: 'Blue Dragons', amount: 87 }));
    expectRanked(before, rankedAs(account, (await engines.bosses(id)).rows, await engines.slayer(id)));
    // No other goal stands for the task, and the pinned task is in no group.
    expect(listedGoals(before).some((goal) => goal.type === 'slayer')).toBe(false);

    // Five kills later: what is left of the task is no part of the boss list's key.
    const later = withSlayer(account, { amount: 82 });
    expect(accountDataKey(later)).toBe(accountDataKey(account));
    store.byId.set(id, later);
    const after = await engines.progress(id);
    expect(after).not.toBe(before);
    expect(slayerLine(after)).toEqual(reason('GOAL_SLAYER', { name: 'Blue Dragons', amount: 82 }));
    expect(after.groups).toEqual(before.groups);
    // The task done: no pinned goal.
    store.byId.set(id, withSlayer(account, { task: null, amount: 0 }));
    expect((await engines.progress(id)).pinned).toBeNull();
  });

  it("engines: goal() answers each type's panel, null for an id the data has not and for an account not in the store", async () => {
    const account = withSlayer(goalAccount('mid', 'full'), structuredClone(SMOKE_SLAYER_TASK));
    const { engines, id } = progressWorld({ account });
    const view = await engines.progress(id);
    const all = [view.pinned, ...listedGoals(view)];
    const firsts = GOAL_TYPES.map((type) => all.find((goal) => goal.type === type)).filter(Boolean);
    // The types the mid bank has goals of: no boss to farm, since the account has no kills.
    expect(firsts.map((goal) => goal.type)).toEqual(['quest', 'diary', 'ca', 'unlock', 'bossLearn', 'skill', 'slayer']);

    const { rows } = await engines.bosses(id);
    const slayerView = await engines.slayer(id);
    for (const goal of firsts) {
      const detail = await engines.goal(id, goal.id);
      expect(detail.accountId, goal.id).toBe(id);
      // The row as Next steps lists it, with why it stands where it does.
      expect(detail.goal, goal.id).toEqual(goal);
      expect(detail.panel.kind, goal.id).toBe(goal.type);
      expect(plain(detail), goal.id).toEqual(detail);
      // Asked again with nothing changed: the same answer.
      expect(await engines.goal(id, goal.id), goal.id).toBe(detail);
    }
    // A boss's page carries its row of the boss list and its activity, the Slayer task's the activity
    // the Slayer view shows and the task's own: the view asks setup.get and travel.get for them.
    const boss = firsts.find((goal) => goal.type === 'bossLearn');
    const bossPanel = (await engines.goal(id, boss.id)).panel;
    expect(bossPanel.row).toEqual(rows.find((row) => row.key === boss.id.slice('learn:'.length)));
    expect(bossPanel.activityId).toBe(`boss:${boss.id.slice('learn:'.length)}`);
    expect((await engines.goal(id, 'slayer:current')).panel).toEqual({ kind: 'slayer', activityId: slayerView.task.shown, travelId: slayerView.task.activityId, monster: null });

    // A goal the account has done is no step, and its page still opens.
    const cook = await engines.goal(id, 'quest:cook-s-assistant');
    expect(cook.goal).toMatchObject({ id: 'quest:cook-s-assistant', done: true, group: null });
    expect(cook.panel.kind).toBe('quest');

    // An id the data has not, and an account the store does not hold.
    for (const goalId of ['quest:test-quest-of-no-dataset', 'diary:test-area:easy', 'ca:test', 'unlock:test', 'learn:test', 'farm:vorkath', 'skill:sailing']) {
      expect(await engines.goal(id, goalId), goalId).toBeNull();
    }
    expect(await engines.goal('rsn:nobody', 'quest:cook-s-assistant')).toBeNull();
    expect(await engines.progress('rsn:nobody')).toBeNull();
    // Without a task the Slayer goal is none.
    const free = progressWorld();
    expect(await free.engines.goal(free.id, 'slayer:current')).toBeNull();
  });

  it('engines: quests(), diaries() and combat() of the fixture account; a state set by hand does not change a quest the sync names', async () => {
    const account = goalAccount('mid', 'full');
    const { engines, store, id } = progressWorld({ account });
    const { rows } = await engines.bosses(id);
    const catalogue = progressCatalogue();
    const goals = goalsFor(account, { rows });

    const quests = await engines.quests(id);
    expect(quests).toEqual(questsView({ account, catalogue, goals }));
    const diaries = await engines.diaries(id);
    expect(diaries).toEqual(diariesView({ account, catalogue, goals, ranked: rankGoals(goals), reqCtx: goalCtx(account), transports: transports() }));
    const combat = await engines.combat(id);
    expect(combat).toEqual(combatView({ account, catalogue, rows }));
    for (const model of [quests, diaries, combat]) expect(plain(model)).toEqual(model);
    // The four fixture areas, the points of the mid bank and its task lists.
    expect(diaries.areas.map((area) => area.area)).toHaveLength(4);
    expect(combat.tasksKnown).toBe(true);
    expect(combat.points).toBeGreaterThan(0);
    // Asked again with nothing changed: the same objects.
    expect(await engines.quests(id)).toBe(quests);
    expect(await engines.diaries(id)).toBe(diaries);
    expect(await engines.combat(id)).toBe(combat);

    // Cook's Assistant is finished by the sync. A state set by hand does not change it.
    const row = (view, name) => view.rows.find((entry) => entry.name === name);
    expect(row(quests, "Cook's Assistant")).toMatchObject({ state: 'FINISHED', stateFrom: 'sync', settable: false });
    const byHand = withManual(account, { quests: { "Cook's Assistant": 'NOT_STARTED' } });
    store.byId.set(id, byHand);
    const again = await engines.quests(id);
    expect(again).not.toBe(quests);
    expect(row(again, "Cook's Assistant")).toEqual(row(quests, "Cook's Assistant"));
    expect(goalIn(await engines.progress(id), 'quest:cook-s-assistant')).toBeNull();
    // A part of Recipe for Disaster the sync gives no state for can be set, the quest itself never.
    expect(row(again, RFD_PART)).toMatchObject({ state: null, settable: true });
    expect(row(again, 'Recipe for Disaster')).toMatchObject({ settable: false });

    expect(await engines.quests('rsn:nobody')).toBeNull();
    expect(await engines.diaries('rsn:nobody')).toBeNull();
    expect(await engines.combat('rsn:nobody')).toBeNull();
  });

  it('engines: the progress catalogue is built once per set of fetch times, a page of a goal once per fetch of the prices', async () => {
    // The tests' own catalogue, built before the count starts.
    progressCatalogue();
    const account = goalAccount('mid', 'full');
    const { engines, store, renew, id } = progressWorld({ account });
    const counted = () => vi.mocked(buildProgressCatalogue).mock.calls.length;
    const start = counted();

    await engines.progress(id);
    await engines.quests(id);
    await engines.diaries(id);
    await engines.combat(id);
    expect(await engines.questKnown("Cook's Assistant")).toBe(true);
    const detail = await engines.goal(id, 'quest:cook-s-assistant');
    // Another sync with more experience: the goals are worked out again over the same catalogue.
    store.byId.set(id, withXp(account, 'agility', 1000));
    const trained = await engines.progress(id);
    expect(counted() - start).toBe(1);

    // A new copy of a dataset of the catalogue: a new catalogue, and the goals worked out again.
    await renew('quest-list');
    const renewed = await engines.progress(id);
    expect(counted() - start).toBe(2);
    expect(renewed).not.toBe(trained);
    expect(renewed.groups).toEqual(trained.groups);
    // New prices change no goal: the same view, and a page of a goal made again (a milestone's items
    // are shown with their prices).
    const page = await engines.goal(id, 'quest:cook-s-assistant');
    expect(page).not.toBe(detail);
    await renew('prices');
    expect(await engines.progress(id)).toBe(renewed);
    expect(await engines.goal(id, 'quest:cook-s-assistant')).not.toBe(page);
    expect(await engines.goal(id, 'quest:cook-s-assistant')).toEqual(page);
    expect(counted() - start).toBe(2);
  });

  it('engines: questKnown() is true for a quest of the quests dataset without parts', async () => {
    const { engines } = progressWorld();

    for (const name of ["Cook's Assistant", "cook's assistant", RFD_PART, 'Desert Treasure II - The Fallen Empire']) {
      expect(await engines.questKnown(name), name).toBe(true);
    }
    // A quest with parts, whose state is its parts'; a quest the dataset does not have; a short form
    // of a name, which a state stored by hand would not reach; what is no name.
    for (const name of ['Recipe for Disaster', 'Test Quest of No Dataset', 'Desert Treasure II', '', null, 7, ["Cook's Assistant"]]) {
      expect(await engines.questKnown(name), String(name)).toBe(false);
    }
    // Without the quests dataset no quest is known.
    const bare = progressWorld({ without: ['quests'] });
    expect(await bare.engines.questKnown("Cook's Assistant")).toBe(false);
  });

  it('engines: focusTargetKnown(accountId, target) is true for a boss row or a goal of the account, false for the rest', async () => {
    const { engines, id } = progressWorld();
    const view = await engines.progress(id);
    const boss = (await engines.bosses(id)).rows[0].bossKey;

    expect(await engines.focusTargetKnown(id, { kind: 'boss', key: boss })).toBe(true);
    expect(await engines.focusTargetKnown(id, { kind: 'boss', key: 'no-such-boss' })).toBe(false);
    expect(await engines.focusTargetKnown(id, { kind: 'goal', goalId: 'quest:cook-s-assistant' })).toBe(true);
    expect(await engines.focusTargetKnown(id, { kind: 'goal', goalId: 'quest:no-such-quest' })).toBe(false);
    // A target in the place of the account id (a one-argument call) knows nothing.
    expect(await engines.focusTargetKnown({ kind: 'boss', key: boss })).toBe(false);
    // No such account.
    expect(await engines.focusTargetKnown('rsn:nobody', { kind: 'boss', key: boss })).toBe(false);
    expect(view).toBeTruthy();
  });

  // The account of progressWorld() with a boss in focus: the boss the first claim of Upgrades is made at.
  async function focusedOnBoss(isUnlocked) {
    const base = goalAccount('mid', 'full');
    const open = progressWorld({ account: base });
    const view = await open.engines.upgrades(open.id);
    const activityId = view.groups.flatMap((group) => group.entries).flatMap((entry) => entry.at)[0].activityId;
    const key = activityId.slice('boss:'.length);
    const account = { ...base, manual: { ...base.manual, focus: { v: 1, target: { kind: 'boss', key }, setAt: 1 } } };
    return { ...world({ account, tables: progressTables(), values: progressValues(), isUnlocked }), key, activityId };
  }

  it('engines: focus() of a free account says the optional line is Premium and gives no upgrade', async () => {
    const { engines, id, key } = await focusedOnBoss(() => false);
    const plan = await engines.focus(id);
    expect(plan.target).toEqual({ kind: 'boss', key });
    expect(['prepared', 'completed', 'gone']).not.toContain(plan.state);
    expect(plan.optional).toEqual({ premium: false, note: reason('FOCUS_OPTIONAL_PREMIUM') });
    expect(plan.optional.entries).toBeUndefined();
  });

  it('engines: focus() of a Premium account gives at most three upgrades, all at the boss in focus', async () => {
    const { engines, id, activityId } = await focusedOnBoss(() => true);
    const plan = await engines.focus(id);
    expect(plan.optional.premium).toBe(true);
    expect(plan.optional.entries.length).toBeGreaterThan(0);
    expect(plan.optional.entries.length).toBeLessThanOrEqual(3);
    for (const entry of plan.optional.entries) expect(entry.at.some((at) => at.activityId === activityId)).toBe(true);
    expect(await engines.focus(id)).toBe(plan);
  });

  // Fix round 1: the lock invariants and the target filters.
  const poolOf = (view) => view.groups.flatMap((group) => group.entries);

  it('engines: focus() of a free account builds no Upgrades list and carries none of it', async () => {
    const base = goalAccount('mid', 'full');
    const open = progressWorld({ account: base });
    const pool = poolOf(await open.engines.upgrades(open.id));
    const key = pool.flatMap((entry) => entry.at)[0].activityId.slice('boss:'.length);
    const account = { ...base, manual: { ...base.manual, focus: { v: 1, target: { kind: 'boss', key }, setAt: 1 } } };

    // The same free account with only Next steps asked: what focus() builds on top of it is nothing.
    resetSpies();
    const baseline = world({ account, tables: progressTables(), values: progressValues(), isUnlocked: () => false });
    await baseline.engines.progress(baseline.id);
    const before = built();
    resetSpies();
    const { engines, id } = world({ account, tables: progressTables(), values: progressValues(), isUnlocked: () => false });
    const plan = await engines.focus(id);
    expect(plan.optional.premium).toBe(false);
    expect(built()).toEqual(before);
    const text = JSON.stringify(plan);
    expect(text).not.toContain('"groups"');
    expect(text).not.toContain('"variantId"');
    for (const entry of pool.slice(0, 5)) expect(text).not.toContain(JSON.stringify(entry.name));
  });

  it('engines: focus() follows the lock of the moment: a plan made open is not given to a locked account', async () => {
    let unlocked = true;
    const base = goalAccount('mid', 'full');
    const open = progressWorld({ account: base });
    const key = poolOf(await open.engines.upgrades(open.id)).flatMap((entry) => entry.at)[0].activityId.slice('boss:'.length);
    const account = { ...base, manual: { ...base.manual, focus: { v: 1, target: { kind: 'boss', key }, setAt: 1 } } };
    const { engines, id } = world({ account, tables: progressTables(), values: progressValues(), isUnlocked: () => unlocked });

    expect((await engines.focus(id)).optional.premium).toBe(true);
    expect((await engines.focus(id)).optional.entries.length).toBeGreaterThan(0);
    unlocked = false;
    const locked = await engines.focus(id);
    expect(locked.optional).toEqual({ premium: false, note: reason('FOCUS_OPTIONAL_PREMIUM') });
    expect(JSON.stringify(locked)).not.toContain('"entries"');
    unlocked = true;
    expect((await engines.focus(id)).optional.premium).toBe(true);
  });

  it('engines: focus() of a Premium boss keeps only the claims at that boss, three at most', async () => {
    const base = goalAccount('mid', 'full');
    const open = progressWorld({ account: base });
    const pool = poolOf(await open.engines.upgrades(open.id));
    const ids = [...new Set(pool.flatMap((entry) => entry.at.map((at) => at.activityId)))];
    const touching = (activityId) => pool.filter((entry) => entry.at.some((at) => at.activityId === activityId));
    // A boss some claims do not touch, so that a dropped filter shows.
    const activityId = ids.find((candidate) => touching(candidate).length > 0 && touching(candidate).length < pool.length);
    expect(activityId).toBeDefined();
    const account = { ...base, manual: { ...base.manual, focus: { v: 1, target: { kind: 'boss', key: activityId.slice('boss:'.length) }, setAt: 1 } } };
    const { engines, id } = world({ account, tables: progressTables(), values: progressValues(), isUnlocked: () => true });

    const { optional } = await engines.focus(id);
    expect(optional.entries).toEqual(touching(activityId).slice(0, 3));
    expect(optional.entries.length).toBeLessThan(pool.length);
    // A boss with more than three claims shows the cap.
    const crowded = ids.find((candidate) => touching(candidate).length > 3);
    if (crowded) {
      const wide = { ...base, manual: { ...base.manual, focus: { v: 1, target: { kind: 'boss', key: crowded.slice('boss:'.length) }, setAt: 1 } } };
      const w = world({ account: wide, tables: progressTables(), values: progressValues(), isUnlocked: () => true });
      expect((await w.engines.focus(w.id)).optional.entries).toHaveLength(3);
    }
  });

  it('engines: focus() of a Premium goal keeps the claims of that goal, and none for a goal no claim leads to', async () => {
    const base = { ...goalAccount('mid', 'full'), mode: 'ironman' };
    const open = progressWorld({ account: base });
    const earn = poolOf(await open.engines.upgrades(open.id)).filter((entry) => entry.goalId);
    expect(earn.length).toBeGreaterThan(0);
    const states = [];
    for (const goalId of [...new Set(earn.map((entry) => entry.goalId))]) {
      const account = { ...base, manual: { ...base.manual, focus: { v: 1, target: { kind: 'goal', goalId }, setAt: 1 } } };
      const { engines, id } = world({ account, tables: progressTables(), values: progressValues(), isUnlocked: () => true });
      const plan = await engines.focus(id);
      if (plan === null || plan.optional === null) { states.push(plan?.state ?? null); continue; }
      expect(plan.optional.premium).toBe(true);
      expect(plan.optional.entries).toEqual(earn.filter((entry) => entry.goalId === goalId).slice(0, 3));
      expect(plan.optional.entries.length).toBeGreaterThan(0);
      return;
    }
    throw new Error(`no earn goal was in focus-able state: ${states.join()}`);
  });

  it('engines: focus() of a Premium quest goal that is still to do has no claims, and says so with an empty list', async () => {
    const base = goalAccount('mid', 'full');
    const view = await progressWorld({ account: base }).engines.progress(`${base.id}`);
    const goals = view.groups.flatMap((group) => group.goals).filter((goal) => goal.type === 'quest');
    for (const goal of goals) {
      const account = { ...base, manual: { ...base.manual, focus: { v: 1, target: { kind: 'goal', goalId: goal.id }, setAt: 1 } } };
      const { engines, id } = world({ account, tables: progressTables(), values: progressValues(), isUnlocked: () => true });
      const plan = await engines.focus(id);
      if (plan?.optional === null || plan === null) continue;
      expect(plan.optional).toEqual({ premium: true, entries: [] });
      return;
    }
    throw new Error('no open quest goal');
  });

  it('engines: focus() is null without a focus or an account, and has no optional line for a goal that is done', async () => {
    const base = goalAccount('mid', 'full');
    const none = progressWorld({ account: { ...base, manual: { ...base.manual, focus: null } } });
    expect(await none.engines.focus(none.id)).toBeNull();
    expect(await none.engines.focus('rsn:nobody')).toBeNull();
    const target = { kind: 'goal', goalId: 'quest:cook-s-assistant' };
    const done = progressWorld({ account: { ...base, manual: { ...base.manual, focus: { v: 1, target, setAt: 1 } } } });
    expect((await done.engines.focus(done.id)).optional).toBeNull();
  });

  it('engines: focus() of a ready goal (every requirement met, not started) has no optional line', async () => {
    const base = goalAccount('mid', 'full');
    const view = await progressWorld({ account: base }).engines.progress(`${base.id}`);
    const goals = view.groups.flatMap((group) => group.goals);
    for (const goal of goals) {
      const account = { ...base, manual: { ...base.manual, focus: { v: 1, target: { kind: 'goal', goalId: goal.id }, setAt: 1 } } };
      const { engines, id } = world({ account, tables: progressTables(), values: progressValues(), isUnlocked: () => true });
      const plan = await engines.focus(id);
      if (plan?.state !== 'ready') continue;
      // A fully-qualified goal is settled: no upgrade suggestions, and the Upgrades list is not even built.
      expect(plan.optional).toBeNull();
      expect(plan.doNext).toEqual([]);
      expect(plan.needsInput).toEqual([]);
      return;
    }
    throw new Error('no ready goal in the fixture');
  });

  it('engines: progress() carries a focus summary of the chosen goal, and null without a focus', async () => {
    const base = goalAccount('mid', 'full');
    const none = progressWorld({ account: { ...base, manual: { ...base.manual, focus: null } } });
    expect((await none.engines.progress(none.id)).focus).toBeNull();

    const target = { kind: 'goal', goalId: 'quest:cook-s-assistant' };
    const focused = { ...base, manual: { ...base.manual, focus: { v: 1, target, setAt: 1 } } };
    const { engines, id } = progressWorld({ account: focused });
    const view = await engines.progress(id);
    // Cook's Assistant is done on this account: nothing to do, the bank section is the one it holds.
    expect(view.focus).toEqual({
      target,
      title: expect.stringMatching(/\S/),
      state: 'completed',
      doNextCount: 0,
      freshness: { bank: { source: 'exporter', at: expect.any(Number) }, equipment: null, inventory: null },
    });
  });

  it('engines: a missing progress dataset is named in missing and leaves its part out, nothing throws', async () => {
    const account = goalAccount('mid', 'full');
    const typesOf = (view) => [...new Set(listedGoals(view).map((goal) => goal.type))].sort();
    for (const without of [...PROGRESS_DATASETS.map((name) => [name]), PROGRESS_DATASETS]) {
      const { engines, id } = progressWorld({ account, without });
      const view = await engines.progress(id);
      for (const name of without) expect(view.missing, name).toContain(name);
      expect(checkProgress(view, { account, caTiers: without.includes('progress-pages') ? null : progressCatalogue().caTiers }), without.join()).toEqual([]);
      const quests = await engines.quests(id);
      const diaries = await engines.diaries(id);
      const combat = await engines.combat(id);
      const goal = await engines.goal(id, listedGoals(view)[0].id);
      expect(goal.goal.id).toBe(listedGoals(view)[0].id);

      if (without.includes('quests')) {
        // No quest goal, no quest row, and no diary area: a diary page's quests are read by them.
        expect(typesOf(view)).not.toContain('quest');
        expect(quests.rows).toEqual([]);
        expect(diaries.areas).toEqual([]);
        expect(quests.missing).toContain('quests');
        expect(await engines.goal(id, 'quest:cook-s-assistant')).toBeNull();
      }
      if (without.includes('progress-pages')) {
        expect(typesOf(view)).not.toContain('diary');
        expect(typesOf(view)).not.toContain('ca');
        expect(diaries.areas).toEqual([]);
        expect(combat.tiers).toEqual([]);
        expect(combat.points).toBeNull();
        expect(diaries.missing).toContain('progress-pages');
      }
      if (without.includes('combat-achievements')) {
        expect(combat.groups).toEqual([]);
        expect(combat.ready).toEqual([]);
        expect(combat.missing).toContain('combat-achievements');
      }
      if (without.includes('quest-list')) expect(quests.missing).toContain('quest-list');
    }

    // Nothing to suggest: no progress dataset, no Boss page and no milestone, so no goal at all.
    const { engines, id } = world({ account, without: [...PROGRESS_DATASETS, 'boss-pages'], tables: { ...progressTables(), milestones: null }, values: progressValues() });
    const view = await engines.progress(id);
    expect(view.counts).toEqual({ now: 0, almost: 0, later: 0, unknown: 0 });
    expect(codesOf(view.notes)).toEqual(['GOAL_NONE']);
    expect(view.missing).toEqual(['boss-pages', 'combat-achievements', 'quests', 'quest-list', 'progress-pages']);
  });
});

describe('engines with the account store', () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-engines-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function stored() {
    const store = createAccountStore(dir);
    const { account } = await store.apply({ rsn: 'Test Main', mode: 'main', modeSource: 'exporter', sections: holding('mid').sections });
    return { store, account };
  }

  it('chooseVariant stores the choice in the account, next to what is there', async () => {
    const { store, account } = await stored();
    await store.setManual(account.id, { unusable: [ABYSSAL_WHIP], variantChoice: { 'boss:zulrah': ZULRAH_RANGED } });
    const { engines, id } = world({ account, store });

    expect(await engines.chooseVariant(id, VORKATH, VORKATH_MELEE)).toBe(true);

    expect(store.get(id).manual).toMatchObject({ unusable: [ABYSSAL_WHIP], variantChoice: { 'boss:zulrah': ZULRAH_RANGED, [VORKATH]: VORKATH_MELEE } });
    expect((await engines.setup(id, ask(VORKATH))).chosen).toEqual({ variantId: VORKATH_MELEE, by: 'user' });
    // And it is on disk: a store that reads the folder again has it.
    const reread = createAccountStore(dir);
    await reread.load();
    expect(reread.get(id).manual.variantChoice).toEqual({ 'boss:zulrah': ZULRAH_RANGED, [VORKATH]: VORKATH_MELEE });
  });

  it('chooseVariant answers false when the store does not keep the choice', async () => {
    const { store, account } = await stored();
    // A map that is full: the store refuses one with a further entry as a whole.
    const full = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`slayer:category ${i}`, 'generic']));
    await store.setManual(account.id, { variantChoice: full });
    const { engines, id } = world({ account, store });
    const before = store.get(id);

    expect(await engines.chooseVariant(id, VORKATH, VORKATH_MELEE)).toBe(false);

    expect(store.get(id)).toBe(before);
    expect((await engines.setup(id, ask(VORKATH))).chosen).toEqual({ variantId: VORKATH_RANGED, by: 'default' });
  });
});

// The paywall gate of the main-process engines (paywall plan, task 5): while the account is not
// unlocked (isUnlocked() false) the paid boss data is withheld at the source, so a renderer that
// asks directly gets nothing. Readiness/tracking stays free for every boss; the from-bank setup,
// the Getting-there routes, the live-gear glow and the bosses beyond the ~5 free "taste" ones are
// paid. VORKATH is a paid boss; ZULRAH is a taste boss (shared/licensing/freeTier.js).
describe('engines: paywall gating', () => {
  beforeEach(resetSpies);
  // An account that is holding gear so its live-gear ids are not empty: Shark in the inventory,
  // an abyssal whip worn.
  const glowAccount = (more = {}) => holding('mid', { inventory: [{ id: 385, qty: 4 }], equipment: [{ id: 4151, qty: 1 }], ...more });

  it('setup for a non-taste boss is locked when the account is not unlocked', async () => {
    const { engines, id } = world({ isUnlocked: () => false });

    expect(await engines.setup(id, ask(VORKATH))).toEqual({ locked: true });
    // No full setup is built for a withheld boss.
    expect(buildSetup).not.toHaveBeenCalled();
  });

  it('setup for a taste boss is full even when locked, but without the live-gear ids', async () => {
    const { engines, id } = world({ account: glowAccount(), isUnlocked: () => false });

    const view = await engines.setup(id, ask(ZULRAH));
    expect(view.locked).toBeUndefined();
    expect(view.activity).toMatchObject({ id: ZULRAH, kind: 'boss' });
    expect(view.result).not.toBeNull();
    // The glow itself is paid: a locked user gets no liveIds anywhere, not even an empty array.
    expect('liveIds' in view).toBe(false);
  });

  it('setup for a boss is full with the live-gear ids when unlocked', async () => {
    const { engines, id } = world({ account: glowAccount(), isUnlocked: () => true });

    const view = await engines.setup(id, ask(VORKATH));
    expect(view.locked).toBeUndefined();
    expect(view.activity).toMatchObject({ id: VORKATH, kind: 'boss' });
    expect(view.result).not.toBeNull();
    expect([...view.liveIds].sort((a, b) => a - b)).toEqual([385, 4151]);
  });

  it('a skilling setup carries no live-gear ids when locked, though it is otherwise full', async () => {
    const { engines, id } = world({ account: glowAccount(), isUnlocked: () => false });

    const view = await engines.setup(id, ask('skilling:mining'));
    expect(view.locked).toBeUndefined();
    expect(view.activity.kind).toBe('skilling');
    expect('liveIds' in view).toBe(false);
  });

  it('travel for a non-taste boss is locked when not unlocked, while a taste boss and the unlocked account are not', async () => {
    const locked = await travelWorld({ isUnlocked: () => false });

    expect(await locked.engines.travel(locked.id, { activityId: VORKATH })).toEqual({ locked: true });
    // A taste boss is unaffected.
    const taste = await locked.engines.travel(locked.id, { activityId: ZULRAH });
    expect(taste.locked).toBeUndefined();
    expect(taste.subject).toMatchObject({ kind: 'boss', id: ZULRAH });

    // Unlocked, the paid boss travels as before.
    const open = await travelWorld({ isUnlocked: () => true });
    const openView = await open.engines.travel(open.id, { activityId: VORKATH });
    expect(openView.locked).toBeUndefined();
    expect(openView.subject).toMatchObject({ kind: 'boss', id: VORKATH });
  });

  it('slayer drops the route hint for a paid boss task when locked and keeps it when unlocked', async () => {
    // An Abyssal Sire boss task whose first way, a fairy ring to the Abyssal Nexus, is open for
    // this account (a Dramen staff in the bank, Fairytale II finished).
    const account = fx.accountWith({
      bank: [...fx.bank('mid'), { id: 772, qty: 1 }],
      quests: { 'Fairytale II - Cure a Queen': 'FINISHED' },
      slayer: slayerTask('Boss', 'Abyssal Sire'),
    });
    const HINT = reason('ROUTE_HINT', { methods: ['Fairy ring DIP'], place: 'Abyssal Nexus' });

    const open = await travelWorld({ account, isUnlocked: () => true });
    const openView = await open.engines.slayer(open.id);
    expect(openView.task).toMatchObject({ activityId: 'boss:abyssal-sire', name: 'Abyssal Sire' });
    expect(openView.travelHint).toEqual(HINT);

    const locked = await travelWorld({ account, isUnlocked: () => false });
    const lockedView = await locked.engines.slayer(locked.id);
    // The hint is dropped, but the rest of the task (name, count, tracking) stays.
    expect(lockedView.travelHint).toBeNull();
    expect(lockedView.task).toMatchObject({ activityId: 'boss:abyssal-sire', name: 'Abyssal Sire', amount: openView.task.amount });
  });

  it('slayer keeps the route hint of a taste boss task even when locked', async () => {
    // A Zulrah (taste) boss task whose first way is a Zul-andra teleport scroll, in the bank.
    const account = withScrolls({ slayer: slayerTask('Boss', 'Zulrah') });
    const locked = await travelWorld({ account, isUnlocked: () => false });

    const view = await locked.engines.slayer(locked.id);
    expect(view.task).toMatchObject({ activityId: ZULRAH });
    expect(view.travelHint).toEqual(reason('ROUTE_HINT', { methods: ['Zul-andra teleport'], place: 'Zul-Andra' }));
  });

  it('chooseSlayerSetup refuses a paid boss choice when locked', async () => {
    const locked = world({ account: onTask('Blue dragons'), isUnlocked: () => false });

    expect(await locked.engines.chooseSlayerSetup(locked.id, VORKATH)).toBe(false);
    // Refused like an invalid choice: nothing is stored.
    expect(locked.store.setManual).not.toHaveBeenCalled();
    // A non-boss choice the task offers is still accepted while locked.
    expect(await locked.engines.chooseSlayerSetup(locked.id, 'generic')).toBe(true);

    // Unlocked, the same paid boss choice is accepted.
    const open = world({ account: onTask('Blue dragons'), isUnlocked: () => true });
    expect(await open.engines.chooseSlayerSetup(open.id, VORKATH)).toBe(true);
  });
});

describe('playstyle view', () => {
  it('is null for an account the store does not know', async () => {
    const { engines } = world({ account: holding('mid') });
    expect(await engines.playstyle('rsn:nobody')).toBeNull();
    expect(await engines.playstyle(null)).toBeNull();
  });

  it('turns the boss rows into lanes on top of the stored playstyle', async () => {
    const account = holding('mid');
    account.manual.playstyle = { preferences: {}, decisions: [], favourites: [], doing: [] };
    const { engines, id } = world({ account });

    const base = await engines.playstyle(id);
    expect(base.accountId).toBe(id);
    expect(base.cold).toBe(true); // nothing stored yet
    expect(Object.keys(base.lanes).sort()).toEqual(['almost', 'discovery', 'longTerm', 'ready', 'snoozed']);
    expect(base.counts.ready + base.counts.almost + base.counts.discovery).toBeGreaterThan(0);
    // At cold start every surfaced boss explains itself with facts only.
    for (const rec of [...base.lanes.ready, ...base.lanes.almost, ...base.lanes.discovery]) {
      expect(rec.why.every((l) => l.register === 'fact')).toBe(true);
    }
  });

  it('B8: a warm account (kill counts) gets Personalised Discovery evidence on some discovery recs', async () => {
    const account = holding('mid', {
      activities: { Zulrah: 274, Vorkath: 120, Vardorvis: 58, 'General Graardor': 90, 'Giant Mole': 60, 'Dagannoth Rex': 80, Cerberus: 40 },
    });
    account.manual.playstyle = { preferences: {}, decisions: [], favourites: [], doing: [] };
    const { engines, id } = world({ account });

    const view = await engines.playstyle(id);
    expect(Object.keys(view.lanes).sort()).toEqual(['almost', 'discovery', 'longTerm', 'ready', 'snoozed']);
    const withEvidence = view.lanes.discovery.filter((rec) => rec.discovery);
    expect(withEvidence.length).toBeGreaterThan(0);
    for (const rec of withEvidence) {
      expect(typeof rec.discovery.anchorName).toBe('string');
      expect(rec.discovery.matched.length).toBeGreaterThan(0);
    }
    // Evidence lives on rec.discovery, never in the why lines.
    for (const rec of view.lanes.discovery) expect(rec.why.every((l) => l.register === 'fact')).toBe(true);
  });

  it('B8: an account with no kill counts falls back to plain Discovery (no discovery evidence)', async () => {
    const account = holding('mid');
    account.manual.playstyle = { preferences: {}, decisions: [], favourites: [], doing: [] };
    const { engines, id } = world({ account });

    const view = await engines.playstyle(id);
    expect(Object.keys(view.lanes).sort()).toEqual(['almost', 'discovery', 'longTerm', 'ready', 'snoozed']);
    expect(view.counts.discovery).toBeGreaterThan(0);
    for (const rec of view.lanes.discovery) {
      expect(rec.discovery).toBeUndefined();
      expect(rec.why.every((l) => l.register === 'fact')).toBe(true);
    }
  });

  it('falls back to the legacy global favourites until the account has its own', async () => {
    const account = holding('mid');
    account.manual.playstyle = { preferences: {}, decisions: [], favourites: [], doing: [] };
    const w = world({ account });
    const base = await w.engines.playstyle(account.id);
    // A boss the account can reach (favourites are excluded from the discovery lane, so pick from the
    // ready/almost lanes).
    const key = [...base.lanes.ready, ...base.lanes.almost][0].key;
    // No per-account favourites yet: the view reports the legacy global list, and that boss reads as
    // a favourite (shared/playstyle/favourites.js).
    w.settings.more.favoriteBosses = [key];
    const legacy = await w.engines.playstyle(account.id);
    expect(legacy.favourites).toEqual([key]);
    const favOf = (view, k) => [...view.lanes.ready, ...view.lanes.almost].find((r) => r.key === k)?.favourite;
    expect(favOf(legacy, key)).toBe(true);

    // Once the account has its own favourites, the legacy list no longer shows here.
    account.manual.playstyle = { preferences: {}, decisions: [], favourites: ['vorkath'], doing: [] };
    const own = await w.engines.playstyle(account.id);
    expect(own.favourites).toEqual(['vorkath']);

    // A seeded account with an empty list keeps it empty: the legacy global list (still set above)
    // is not resurrected on the next load, so unstarring every favourite sticks (favouritesSeeded).
    account.manual.playstyle = { preferences: {}, decisions: [], favourites: [], doing: [], favouritesSeeded: true };
    const seeded = await w.engines.playstyle(account.id);
    expect(seeded.favourites).toEqual([]);
  });

  it('drops an already-doing boss from the lanes without busting the boss cache', async () => {
    const account = holding('mid');
    account.manual.playstyle = { preferences: {}, decisions: [], favourites: [], doing: [] };
    const { engines, id } = world({ account });

    const base = await engines.playstyle(id);
    const someKey = [...base.lanes.ready, ...base.lanes.almost, ...base.lanes.discovery][0].key;
    // Editing playstyle in place: accountDataKey excludes it, so bosses() serves the same cached rows.
    account.manual.playstyle = { preferences: {}, decisions: [], favourites: [], doing: [someKey] };
    const after = await engines.playstyle(id);

    const everywhere = [...after.lanes.ready, ...after.lanes.almost, ...after.lanes.discovery, ...after.lanes.snoozed].map((r) => r.key);
    expect(everywhere).not.toContain(someKey);
    expect(after.counts.doing).toBe(1);
    expect(after.cold).toBe(false);
  });
});

describe('engines: GE trading', () => {
  const NOW = 1_800_000_300_000;
  const SEC = NOW / 1000;
  const WHIP = 4151;
  const tradingData = () => ({
    mapping: { value: { [WHIP]: { id: WHIP, name: 'Abyssal whip', icon: 'Abyssal whip.png', limit: 70 } }, fetchedAt: NOW },
    prices: { value: { [WHIP]: { high: 2_000_000, low: 1_800_000, highTime: SEC - 30, lowTime: SEC - 90 } }, fetchedAt: NOW },
    'prices-5m': { value: {}, fetchedAt: NOW },
    'prices-1h': { value: { [WHIP]: { avgHighPrice: 2_000_000, avgLowPrice: 1_800_000, highPriceVolume: 100, lowPriceVolume: 100 } }, fetchedAt: NOW },
  });
  const watching = (mode = 'main') => {
    const made = account({ bank: BANK });
    return { ...made, mode, manual: { ...made.manual, trading: { watchlist: [{ id: WHIP, addedAt: 1 }] } } };
  };

  function trading({ stored = watching(), unlocked = true, tradingPrefs, getJson } = {}) {
    const data = tradingData();
    const state = { stale: false, volumesStale: false, volumesError: null, averagesStale: false, averagesError: null };
    const status = () => [{ name: 'prices', stale: state.stale }, { name: 'prices-5m', ttlMs: 300_000, stale: state.averagesStale, error: state.averagesError }, { name: 'prices-1h', stale: state.volumesStale, error: state.volumesError }];
    const datasets = { data, get: vi.fn(async (name) => data[name] ?? null), status: vi.fn(status) };
    const store = fakeStore(stored);
    const current = { ...DEFAULT_SETTINGS, ...(tradingPrefs ? { tradingPrefs } : {}) };
    const settings = { current, get: () => settings.current };
    const http = { getJson: vi.fn(getJson ?? (async () => ({ data: [], timestep: 300 }))) };
    const timeseries = createTimeseriesCache({ http });
    vi.spyOn(timeseries, 'get');
    const engines = createEngines({ gate: openGate({ datasets, timeseries }), store, settings, isUnlocked: () => unlocked });
    return { engines, datasets, store, settings, state, http, timeseries };
  }

  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
  });

  it('is null for an account the store does not know', async () => {
    const { engines } = trading();

    expect(await engines.geTrading('rsn:nobody')).toBeNull();
    expect(await engines.geTradingSeries('rsn:nobody', WHIP, '24h')).toBeNull();
    expect(engines.geTradingRefusal('rsn:nobody')).toBeNull();
  });

  it.each(['ironman', 'hardcore', 'ultimate', 'group'])('answers ironman for a %s account, unlocked or not, and reads nothing', async (mode) => {
    for (const unlocked of [true, false]) {
      const { engines, datasets, timeseries } = trading({ stored: watching(mode), unlocked });

      expect(await engines.geTrading(ID)).toEqual({ ironman: true });
      expect(await engines.geTradingSeries(ID, WHIP, '24h')).toEqual({ ironman: true });
      expect(engines.geTradingRefusal(ID)).toEqual({ ironman: true });
      expect(datasets.get).not.toHaveBeenCalled();
      expect(timeseries.get).not.toHaveBeenCalled();
    }
  });

  it('answers locked before it reads anything', async () => {
    const { engines, datasets, timeseries } = trading({ unlocked: false });

    expect(await engines.geTrading(ID)).toEqual({ locked: true });
    expect(await engines.geTradingSeries(ID, WHIP, '24h')).toEqual({ locked: true });
    expect(engines.geTradingRefusal(ID)).toEqual({ locked: true });
    expect(datasets.get).not.toHaveBeenCalled();
    expect(timeseries.get).not.toHaveBeenCalled();
  });

  it.each(['main', 'unknown'])('ranks opportunities for a %s account, with the time in milliseconds', async (mode) => {
    const { engines } = trading({ stored: watching(mode) });

    expect(engines.geTradingRefusal(ID)).toBeNull();
    const view = await engines.geTrading(ID);

    expect(view.asOf).toBe(NOW);
    expect(view.prices).toEqual({ fetchedAt: NOW, stale: false });
    expect(view.averages).toEqual({ fetchedAt: NOW, expiresAt: NOW + 300_000, stale: false, failed: false });
    expect(view.volumes).toEqual({ fetchedAt: NOW, stale: false, failed: false });
    expect(view.prefs).toEqual(DEFAULT_SETTINGS.tradingPrefs);
    expect(view.counts).toEqual({ ranked: 1, watched: 1 });
    expect(view.rows).toHaveLength(1);
    expect(view.rows[0]).toMatchObject({ id: WHIP, name: 'Abyssal whip', watched: true });
    expect(view.rows[0].freshness).toMatchObject({ highAgeMs: 30_000, lowAgeMs: 90_000 });
  });

  it('answers with the same view until the prices, the preferences or the watchlist change', async () => {
    const { engines, datasets, store, settings, state } = trading();
    const first = await engines.geTrading(ID);
    expect(await engines.geTrading(ID)).toBe(first);

    state.stale = true;
    const stale = await engines.geTrading(ID);
    expect(stale.prices.stale).toBe(true);

    datasets.data.prices = { ...datasets.data.prices, fetchedAt: NOW + 1 };
    const fetched = await engines.geTrading(ID);
    expect(fetched).not.toBe(stale);
    expect(fetched.prices.fetchedAt).toBe(NOW + 1);

    settings.current = { ...settings.current, tradingPrefs: { ...DEFAULT_SETTINGS.tradingPrefs, budget: 0 } };
    expect((await engines.geTrading(ID)).rows).toEqual([]);

    settings.current = { ...DEFAULT_SETTINGS };
    await store.setManual(ID, { trading: { watchlist: [] } });
    expect((await engines.geTrading(ID)).rows[0].watched).toBe(false);
  });

  it('says whether the hourly volumes have arrived, and whether they are out of date', async () => {
    const { engines, datasets, state } = trading();
    delete datasets.data['prices-1h'];
    expect((await engines.geTrading(ID)).volumes).toEqual({ fetchedAt: null, stale: false, failed: false });

    state.volumesError = 'offline';
    const failed = await engines.geTrading(ID);
    expect(failed.volumes).toEqual({ fetchedAt: null, stale: false, failed: true });
    // A failure says nothing of how much an item trades.
    expect(failed.rows[0]).toMatchObject({ volumeHigh: null, volumeLow: null });
    state.volumesError = null;

    datasets.data['prices-1h'] = tradingData()['prices-1h'];
    expect((await engines.geTrading(ID)).volumes).toEqual({ fetchedAt: NOW, stale: false, failed: false });

    state.volumesStale = true;
    expect((await engines.geTrading(ID)).volumes).toEqual({ fetchedAt: NOW, stale: true, failed: false });
  });

  // The averages of the last 5 minutes hold the buy and sell prices to cautious levels (signals.js). Without
  // a current copy there is no list, rather than one of less cautious prices.
  describe('without current 5-minute averages', () => {
    // The watched items are still counted: the page offers its filter for them all the same.
    const NOTHING = { rows: [], counts: { ranked: 0, watched: 1 } };

    it('ranks nothing while they have not arrived, and says whether a try failed', async () => {
      const { engines, datasets, state } = trading();
      delete datasets.data['prices-5m'];
      expect(await engines.geTrading(ID)).toMatchObject({ ...NOTHING, averages: { fetchedAt: null, expiresAt: null, stale: false, failed: false } });

      state.averagesError = 'offline';
      expect(await engines.geTrading(ID)).toMatchObject({ ...NOTHING, averages: { fetchedAt: null, stale: false, failed: true } });
    });

    it('ranks nothing while they are out of date, and again once they are not', async () => {
      const { engines, datasets, state } = trading();
      const before = await engines.geTrading(ID);
      expect(before.rows).toHaveLength(1);

      state.averagesStale = true;
      expect(await engines.geTrading(ID)).toMatchObject({ ...NOTHING, averages: { fetchedAt: NOW, stale: true, failed: false } });

      state.averagesStale = false;
      datasets.data['prices-5m'] = { value: {}, fetchedAt: NOW + 1 };
      const after = await engines.geTrading(ID);
      expect(after.averages).toEqual({ fetchedAt: NOW + 1, expiresAt: NOW + 300_001, stale: false, failed: false });
      expect(after.rows).toEqual(before.rows);
    });

    it('leaves the state of the latest prices and of the hourly volumes as it is', async () => {
      const { engines, datasets, state } = trading();
      delete datasets.data['prices-5m'];
      for (const [stale, volumesStale] of [[false, false], [true, false], [false, true]]) {
        Object.assign(state, { stale, volumesStale });
        expect(await engines.geTrading(ID)).toMatchObject({ prices: { fetchedAt: NOW, stale }, volumes: { fetchedAt: NOW, stale: volumesStale } });
      }
    });

    it('goes on ranking where the latest prices or the hourly volumes are the ones out of date', async () => {
      const { engines, state } = trading();
      Object.assign(state, { stale: true, volumesStale: true });
      expect(await engines.geTrading(ID)).toMatchObject({ averages: { stale: false }, counts: { ranked: 1 } });
    });

    // An item that did not trade in the window is not in a sound answer.
    it('ranks an item that a sound answer holds no average of', async () => {
      const { engines, datasets } = trading();
      datasets.data['prices-5m'] = { value: { 2: { avgHighPrice: 10, avgLowPrice: 9, highPriceVolume: 1, lowPriceVolume: 1 } }, fetchedAt: NOW };
      expect((await engines.geTrading(ID)).rows.map((row) => row.id)).toEqual([WHIP]);
    });

    // The state is that of the copy that was ranked, not of one that arrived meanwhile.
    it('ranks no copy past its time, whatever the registry says of the one it holds by then', async () => {
      const { engines, datasets } = trading();
      datasets.data['prices-5m'] = { value: {}, fetchedAt: NOW - 300_000 };
      expect(await engines.geTrading(ID)).toMatchObject({ ...NOTHING, averages: { fetchedAt: NOW - 300_000, stale: true } });
      datasets.data['prices-5m'] = { value: {}, fetchedAt: NOW - 299_999 };
      expect(await engines.geTrading(ID)).toMatchObject({ averages: { stale: false }, counts: { ranked: 1 } });
    });

    it('ranks the copy that is there once all the others are', async () => {
      const { engines, datasets } = trading();
      const { mapping } = datasets.data;
      datasets.data['prices-5m'] = { value: {}, fetchedAt: NOW - 400_000 };
      datasets.get.mockImplementation(async (name, options) => {
        if (name === 'mapping' && options?.wait !== false) {
          await new Promise((resolve) => setImmediate(resolve));
          datasets.data['prices-5m'] = { value: {}, fetchedAt: NOW };
          return mapping;
        }
        return datasets.data[name] ?? null;
      });
      expect(await engines.geTrading(ID)).toMatchObject({ averages: { fetchedAt: NOW, stale: false }, counts: { ranked: 1 } });
    });

    it('goes by the watchlist as it is after the wait', async () => {
      const { engines, datasets, store } = trading();
      const { get } = store;
      datasets.get.mockImplementation(async (name, options) => {
        // The star is taken off while the page waits: the store then holds another account object.
        if (options?.waitAtMostMs) store.get = (id) => ({ ...get(id), manual: { ...get(id).manual, trading: { watchlist: [] } } });
        return datasets.data[name] ?? null;
      });
      const view = await engines.geTrading(ID);
      expect(view.rows[0].watched).toBe(false);
      expect(view.counts).toEqual({ ranked: 1, watched: 0 });
    });

    it('answers for an account that is gone or an ironman after the wait as before it', async () => {
      for (const [after, answer] of [[null, null], [watching('ironman'), { ironman: true }]]) {
        const { engines, datasets, store } = trading();
        datasets.get.mockImplementation(async (name) => {
          store.get = () => after;
          return datasets.data[name] ?? null;
        });
        expect(await engines.geTrading(ID)).toEqual(answer);
      }
    });

    it('waits a moment for them and for the hourly volumes, and asks for them first', async () => {
      const { engines, datasets } = trading();
      await engines.geTrading(ID);
      const waited = datasets.get.mock.calls.filter(([, options]) => options?.wait !== false);
      expect(waited[0]).toEqual(['prices-5m', { waitAtMostMs: 1500 }]);
      expect(waited.find(([name]) => name === 'prices-1h')).toEqual(['prices-1h', { waitAtMostMs: 1500 }]);
      expect(waited.map(([name]) => name).sort()).toEqual(['mapping', 'prices', 'prices-1h', 'prices-5m']);
    });
  });

  // A copy of the latest prices that a build before this one stored: young, and without the times
  // of the trades. The registry and the definition of the prices are the app's own.
  describe('over a stored copy of the prices without the times of the trades', () => {
    const MINUTE = 60_000;
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const legacyPrices = { value: { [WHIP]: { high: 2_000_000, low: 1_800_000 } }, fetchedAt: NOW - MINUTE };
    // The live answer: the whip, and enough other items to be taken for a whole one.
    const live = { data: {
      ...Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [String(100_000 + i), { high: 10, low: 9, highTime: SEC, lowTime: SEC }])),
      [WHIP]: { high: 2_100_000, low: 1_900_000, highTime: SEC - 30, lowTime: SEC - 90 },
    } };

    function upgraded() {
      // The averages arrive before the latest prices do, and cover the whip on both sides.
      const averages = { value: { [WHIP]: { avgHighPrice: 2_090_000, avgLowPrice: 1_910_000, highPriceVolume: 40, lowPriceVolume: 60 } }, fetchedAt: NOW };
      const onDisk = { ...tradingData(), 'prices-5m': averages, 'prices-1h': averages, prices: legacyPrices, equipment: { value: equipment, fetchedAt: NOW }, aliases: { value: aliases, fetchedAt: NOW } };
      const requests = [];
      const http = { getJson: vi.fn((url) => new Promise((resolve, reject) => {
        requests.push({ url, resolve, reject });
      })) };
      const held = (name) => ({ ttlMs: 60 * MINUTE, load: async () => onDisk[name].value });
      const defs = { ...Object.fromEntries(['mapping', 'prices-5m', 'prices-1h', 'equipment', 'aliases'].map((name) => [name, held(name)])), prices: DATASETS.prices };
      const datasets = createDatasets({ http, cache: { get: async (name) => onDisk[name] ?? null, set: vi.fn(async () => {}) }, now: () => Date.now(), defs });
      const timeseries = { get: async () => ({ timestep: 300, points: [] }), held: () => null };
      const engines = createEngines({ gate: openGate({ datasets, timeseries }), store: fakeStore(watching()), settings: { get: () => DEFAULT_SETTINGS }, isUnlocked: () => true });
      return { engines, requests };
    }

    const NOTHING_YET = { prices: { fetchedAt: null, stale: false }, rows: [], counts: { ranked: 0, watched: 1 } };

    it('holds no prices while the replacement is on its way, and asks for it once', async () => {
      const { engines, requests } = upgraded();

      expect(await engines.geTrading(ID)).toMatchObject(NOTHING_YET);
      expect(await engines.geTrading(ID)).toMatchObject(NOTHING_YET);
      expect(requests.map(({ url }) => url)).toEqual([expect.stringMatching(/\/latest$/)]);
    });

    it('ranks the live answer once it is there', async () => {
      const { engines, requests } = upgraded();
      await engines.geTrading(ID);

      requests[0].resolve(live);
      await settle();
      const view = await engines.geTrading(ID);

      expect(view.prices).toEqual({ fetchedAt: NOW, stale: false });
      expect(view.rows.map((row) => row.id)).toEqual([WHIP]);
      expect(view.rows[0].freshness).toMatchObject({ highAgeMs: 30_000, lowAgeMs: 90_000 });
    });

    it('still holds no prices after the download failed, while the bank keeps its value', async () => {
      const { engines, requests } = upgraded();
      await engines.geTrading(ID);

      requests[0].reject(new Error('offline'));
      await settle();

      expect(await engines.geTrading(ID)).toMatchObject(NOTHING_YET);
      const bank = await engines.bank(ID);
      expect(bank.pricesAt).toBe(NOW - MINUTE);
      expect(bank.totalValue).toBe(bank.gp + 1_900_000);
    });
  });

  it('ranks again after a minute, so ages do not stand still while no prices arrive', async () => {
    const { engines } = trading();
    const first = await engines.geTrading(ID);

    vi.mocked(Date.now).mockReturnValue(NOW + 60_000);
    const later = await engines.geTrading(ID);

    expect(later.asOf).toBe(NOW + 60_000);
    expect(later.rows[0].freshness.highAgeMs).toBe(first.rows[0].freshness.highAgeMs + 60_000);
  });

  it('gives the series of an item', async () => {
    const point = { timestamp: SEC, avgHighPrice: 10, avgLowPrice: 9, highPriceVolume: 1, lowPriceVolume: 2 };
    const { engines, timeseries } = trading({ getJson: async () => ({ data: [point], timestep: 300 }) });

    expect(await engines.geTradingSeries(ID, WHIP, '24h')).toEqual({ id: WHIP, lookback: '24h', timestep: 300, points: [point] });
    expect(timeseries.get).toHaveBeenCalledWith(WHIP, '24h');
  });

  it('rejects when the series cannot be fetched', async () => {
    const { engines } = trading({
      getJson: async () => {
        throw new Error('offline');
      },
    });

    await expect(engines.geTradingSeries(ID, WHIP, '24h')).rejects.toThrow('offline');
  });

  it('keeps the watchlist out of the digest the boss list and the setups are cached under', () => {
    const made = watching();

    expect(accountDataKey({ ...made, manual: { ...made.manual, trading: { watchlist: [] } } })).toBe(accountDataKey(made));
  });
});
