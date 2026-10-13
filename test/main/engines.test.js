import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SLOT_ORDER, createEngines } from '../../src/main/engines.js';
import { createDatasets } from '../../src/main/wiki/index.js';
import { buildItemIndex } from '../../src/shared/items/index.js';
import { midPrice } from '../../src/shared/prices.js';

// The real index builder, wrapped so the tests can count how often it runs.
vi.mock('../../src/shared/items/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildItemIndex: vi.fn(actual.buildItemIndex) };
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

function fakeStore(...accounts) {
  const byId = new Map(accounts.map((entry) => [entry.id, entry]));
  return { byId, get: (id) => byId.get(id) ?? null };
}

function setup({ accounts = [account({ bank: BANK, inventory: INVENTORY, worn: WORN })], data } = {}) {
  const datasets = fakeDatasets(data);
  const store = fakeStore(...accounts);
  return { datasets, store, engines: createEngines({ datasets, store }) };
}

const namesIn = (view, slot) => view.slots.find((entry) => entry.slot === slot).items.map((item) => item.name);

beforeEach(() => {
  vi.mocked(buildItemIndex).mockClear();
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
      price: priceOf(22486),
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
    const engines = createEngines({ datasets, store: fakeStore(account({ bank: [{ id: 4151, qty: 3 }] })) });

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
