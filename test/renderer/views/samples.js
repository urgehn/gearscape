// Sample data for the view tests: what the main process answers on the calls
// the views make, for an invented account. Every builder returns a fresh object.
import { SKILLS } from '../../../src/shared/skills.js';

export const NOW = Date.UTC(2026, 9, 12, 18, 0, 0);
export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

// Text that would run a script if it reached the page as markup.
export const HOSTILE = '"><img src=x onerror=alert(1)>';
export const HOSTILE_ESCAPED = '&quot;&gt;&lt;img src=x onerror=alert(1)&gt;';

export const count = (text, part) => text.split(part).length - 1;

export const section = (value, source, age = 0) => ({ value, source, at: NOW - age });

const LEVELS = [82, 78, 85, 84, 86, 70, 83, 80, 72, 75, 76, 71, 68, 62, 65, 66, 64, 60, 77, 59, 9, 55, 63, 1];

// All 24 skills, as the hiscores or the exporter deliver them.
export function skills(overrides = {}) {
  const value = Object.fromEntries(SKILLS.map(({ key }, i) => [key, { level: LEVELS[i], xp: LEVELS[i] * 1000, rank: 100000 + i }]));
  return { ...value, ...overrides };
}

export function testAccount(overrides = {}) {
  return {
    id: '-1234567890123456789',
    rsn: 'Test Main',
    mode: 'main',
    modeSource: 'exporter',
    sections: {},
    manual: { owned: [], unlocks: {}, quests: {}, unusable: [], variantChoice: {}, slayerVariant: {} },
    revision: 7,
    updatedAt: NOW,
    ...overrides,
  };
}

// An account with every section the app knows.
export function fullAccount(overrides = {}) {
  return testAccount({
    sections: {
      skills: section(skills(), 'exporter', 2 * MINUTE),
      activities: section({ Zulrah: 1204, Vorkath: 310, 'Clue Scrolls (all)': 310, 'Giant Mole': 55 }, 'hiscores', 12 * MINUTE),
      bank: section({ items: [{ id: 4151, qty: 1 }] }, 'exporter', 3 * HOUR),
      inventory: section({ items: [] }, 'exporter', 2 * MINUTE),
      equipment: section({ items: [] }, 'exporter', 2 * MINUTE),
      storage: section({ items: [{ id: 5295, qty: 15 }] }, 'exporter', 5 * HOUR),
      quests: section(
        { "Cook's Assistant": 'FINISHED', 'Dragon Slayer I': 'FINISHED', 'Monkey Madness II': 'IN_PROGRESS', 'Song of the Elves': 'NOT_STARTED' },
        'exporter',
        2 * MINUTE,
      ),
      diaries: section(
        {
          Ardougne: { easy: true, medium: true, hard: false, elite: false },
          Varrock: { easy: true, medium: false, hard: false, elite: false },
        },
        'exporter',
        2 * MINUTE,
      ),
      ca: section(
        { tiers: [{ name: 'Easy', completed: 33, total: 38 }, { name: 'Medium', completed: 12, total: 56 }] },
        'exporter',
        2 * MINUTE,
      ),
      slayer: section(
        {
          task: 'Abyssal demons',
          amount: 87,
          initialAmount: 140,
          location: 'Slayer Tower',
          points: 1250,
          streak: 64,
          bossName: null,
          master: 'Konar quo Maten',
          unlocks: { aviansies: true, redDragons: false },
          autoKill: { desertLizards: false, gargoyles: true, rockslugs: false, zygomites: false },
        },
        'exporter',
        2 * MINUTE,
      ),
      rlKillcount: section({ zulrah: 1200 }, 'runelite', 2 * DAY),
      rlPersonalBest: section({ zulrah: 58 }, 'runelite', 2 * DAY),
    },
    ...overrides,
  });
}

export const accountAnswer = (account = fullAccount(), derived = { combatLevel: 103, totalLevel: 1591 }) => ({ account, derived });

export const summary = (overrides = {}) => ({
  id: '-1234567890123456789',
  rsn: 'Test Main',
  mode: 'main',
  updatedAt: NOW,
  has: { skills: true, bank: true, quests: false },
  ...overrides,
});

export const KNOWN_ACCOUNTS = () => [summary(), summary({ id: 'rsn:iron tester', rsn: 'Iron Tester', mode: 'ironman' })];

// One owned item family, as the Bank view model lists it.
export function family(overrides = {}) {
  return {
    key: 'abyssal whip',
    name: 'Abyssal whip',
    slot: 'weapon',
    qty: 1,
    image: 'Abyssal whip.png',
    ownedIds: [4151],
    weaker: false,
    bestName: 'Abyssal whip',
    locations: ['bank'],
    price: 1512345,
    ...overrides,
  };
}

const SLOTS = ['weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring'];

export const slots = (bySlot = {}) => SLOTS.map((slot) => ({ slot, items: bySlot[slot] ?? [] }));

// A BankView of an account with all three containers known. One of its four
// gear items, the Dragon scimitar, has no price.
export function bankView(overrides = {}) {
  return {
    accountId: '-1234567890123456789',
    gp: 12400000,
    totalValue: 1250000000,
    complete: true,
    notGearCount: 412,
    unpricedCount: 1,
    sources: [
      { section: 'bank', source: 'exporter', at: NOW - 3 * HOUR },
      { section: 'inventory', source: 'exporter', at: NOW - 2 * MINUTE },
      { section: 'equipment', source: 'exporter', at: NOW - 2 * MINUTE },
    ],
    slots: slots({
      weapon: [
        family({
          key: 'scythe of vitur',
          name: 'Scythe of Vitur',
          image: 'Scythe of Vitur (uncharged).png',
          ownedIds: [22486],
          weaker: true,
          bestName: 'Scythe of Vitur (Charged)',
          price: 1100000000,
        }),
        family({ qty: 2, locations: ['bank', 'equipment'] }),
        family({ key: 'dragon scimitar', name: 'Dragon scimitar', image: 'Dragon scimitar.png', ownedIds: [4587], price: null }),
      ],
      head: [
        family({
          key: 'serpentine helm',
          name: 'Serpentine helm',
          slot: 'head',
          image: 'Serpentine helm.png',
          ownedIds: [12931],
          locations: ['inventory'],
          price: 2950000,
        }),
      ],
    }),
    dataAt: NOW - HOUR,
    pricesAt: NOW - 2 * MINUTE,
    ...overrides,
  };
}

// The same account before the price data has arrived: nothing has a price and there is no total.
export function bankViewWithoutPrices(overrides = {}) {
  const view = bankView({ totalValue: null, unpricedCount: 4, pricesAt: null });
  const slotsWithoutPrices = view.slots.map(({ slot, items }) => ({ slot, items: items.map((item) => ({ ...item, price: null })) }));
  return { ...view, slots: slotsWithoutPrices, ...overrides };
}

// A SyncState with RuneLite found, the exporter missing and nobody logged in. The account shown
// is the sample account, and the hiscores answered for it 12 minutes ago.
export function syncState(overrides = {}) {
  return {
    activeId: '-1234567890123456789',
    mode: 'auto',
    reason: 'last',
    online: [],
    runelite: { dir: 'C:\\Users\\tester\\.runelite', exists: true, hasProfiles: true, hasExporter: false },
    providers: {
      hiscores: { at: NOW - 12 * MINUTE, error: null },
      runelite: { at: NOW - MINUTE, error: null },
      exporter: { at: null, error: null },
    },
    ...overrides,
  };
}

// The same with another answer of the hiscores for the account shown: { at, error }.
export const syncWithHiscores = (hiscores) => {
  const sync = syncState();
  return { ...sync, providers: { ...sync.providers, hiscores } };
};

export const appSettings = (overrides = {}) => ({
  runeliteDir: null,
  selectedAccountId: null,
  defaultAccountId: null,
  lastActiveAccountId: '-1234567890123456789',
  assumePotions: true,
  setupMode: 'bank',
  slayerAutoOpen: true,
  ...overrides,
});

// The status of the ten datasets, in the order of the registry, each within its refresh
// interval. The item names are fetched once a week and were fetched two days ago.
export const datasets = () => [
  { name: 'mapping', fetchedAt: NOW - 3 * HOUR, ttlMs: DAY, error: null, stale: false },
  { name: 'prices', fetchedAt: NOW - 2 * MINUTE, ttlMs: 5 * MINUTE, error: null, stale: false },
  { name: 'equipment', fetchedAt: NOW - 3 * HOUR, ttlMs: DAY, error: null, stale: false },
  { name: 'aliases', fetchedAt: NOW - 3 * HOUR, ttlMs: DAY, error: null, stale: false },
  { name: 'gear-tables', fetchedAt: NOW - 3 * HOUR, ttlMs: DAY, error: null, stale: false },
  { name: 'item-index', fetchedAt: NOW - 2 * DAY, ttlMs: 7 * DAY, error: null, stale: false },
  { name: 'monsters', fetchedAt: NOW - 3 * HOUR, ttlMs: DAY, error: null, stale: false },
  { name: 'boss-pages', fetchedAt: NOW - 3 * HOUR, ttlMs: DAY, error: null, stale: false },
  { name: 'money-making', fetchedAt: NOW - 3 * HOUR, ttlMs: DAY, error: null, stale: false },
  { name: 'combat-achievements', fetchedAt: NOW - 3 * HOUR, ttlMs: DAY, error: null, stale: false },
];

// What a dataset reports when nothing can be reached. The four that do not come from the
// wiki's own API name their hosts; the calculator's files are tried at the CDN and at its mirror.
const OFFLINE_ERROR = {
  mapping: 'Could not reach prices.runescape.wiki',
  prices: 'Could not reach prices.runescape.wiki',
  equipment: 'Could not reach tools.runescape.wiki; Could not reach raw.githubusercontent.com',
  aliases: 'Could not reach tools.runescape.wiki; Could not reach raw.githubusercontent.com',
};

// What the Settings view loads.
export function settingsData(overrides = {}) {
  return { settings: appSettings(), sync: syncState(), accounts: KNOWN_ACCOUNTS(), datasets: datasets(), ...overrides };
}

// The SyncState of a first start: no RuneLite, no account, nothing fetched.
const nothingFound = () =>
  syncState({
    activeId: null,
    reason: 'none',
    runelite: { dir: 'C:\\Users\\tester\\.runelite', exists: false, hasProfiles: false, hasExporter: false },
    providers: {
      hiscores: { at: null, error: null },
      runelite: { at: null, error: null },
      exporter: { at: null, error: null },
    },
  });

// What each view loads on a first start without RuneLite and without a
// connection. This is also what a smoke run shows.
export const FRESH_INSTALL = () => ({
  account: { active: null, known: [], sync: nothingFound() },
  bank: null,
  settings: {
    settings: appSettings({ lastActiveAccountId: null }),
    sync: nothingFound(),
    accounts: [],
    datasets: datasets().map(({ name, ttlMs }) => ({
      name,
      fetchedAt: null,
      ttlMs,
      error: OFFLINE_ERROR[name] ?? 'Could not reach oldschool.runescape.wiki',
      stale: false,
    })),
  },
});

// A handler context with fakes: records what a handler asks the app to do.
export function fakeContext(vi, { api = {}, state = {}, data = null } = {}) {
  return {
    api,
    state: { now: NOW, ...state },
    data,
    navigate: vi.fn(async () => {}),
    reload: vi.fn(async () => {}),
    patch: vi.fn(() => true),
  };
}
