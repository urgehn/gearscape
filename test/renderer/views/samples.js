// Sample data for the view tests: what the main process answers on the calls
// the views make, for an invented account. Every builder returns a fresh object.
//
// The boss list and the setups are not written by hand: they are built from the fixtures of
// the Setup Advisor with the same shared modules the main process uses, so a sample has the
// shape and the sentences the app would send.
import { canBeTask } from '../../../src/shared/bosses/onTask.js';
import { buildReadiness, sortReadiness } from '../../../src/shared/bosses/readiness.js';
import { buildWikiItemIndex } from '../../../src/shared/items/wikiIndex.js';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildSetup, defaultVariantId, listsTaskOnly, otherInventories, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { buildConditionIndex } from '../../../src/shared/setup/conditions.js';
import { resolveStaffOrder } from '../../../src/shared/setup/fill.js';
import { buildClassIndex } from '../../../src/shared/setup/inventory.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { SKILLS } from '../../../src/shared/skills.js';
import * as fx from '../../shared/setup/data.js';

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

// What the Settings view loads. The account shown has marked two items as not usable.
export function settingsData(overrides = {}) {
  return { settings: appSettings(), sync: syncState(), accounts: KNOWN_ACCOUNTS(), datasets: datasets(), unusableCount: 2, ...overrides };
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
  bosses: { list: null, setup: null },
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
    unusableCount: null,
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

// === The boss list and the setups, built from the fixtures of the Setup Advisor ===

const ACCOUNT_ID = '-1234567890123456789';
// When the sample account was last synced, and when its wiki pages were last read.
const SYNCED = NOW - 3 * HOUR;

// The Slayer task of the sample account. It is a task for no boss, so every setup is off task.
const SLAYER_TASK = {
  task: 'Abyssal demons',
  amount: 87,
  initialAmount: 140,
  location: 'Slayer Tower',
  points: 1250,
  streak: 64,
  bossName: null,
  master: 'Konar quo Maten',
  unlocks: {},
  autoKill: {},
};

// The datasets the boss list is built from, in the order the main process names them.
const LIST_DATASETS = [
  'equipment', 'aliases', 'mapping', 'item-index', 'gear-tables', 'monsters', 'boss-pages', 'money-making', 'combat-achievements',
];

// Built once and handed out as copies: a test may change what it gets.
const built = new Map();
function once(key, build) {
  if (!built.has(key)) built.set(key, build());
  return structuredClone(built.get(key));
}

// An account of the Setup Advisor fixtures, under the id and the times of the other samples.
function fixtureAccount(sections, options) {
  const account = fx.accountWith(sections, options);
  const dated = Object.fromEntries(Object.entries(account.sections).map(([name, entry]) => [name, { ...entry, at: SYNCED }]));
  return { ...account, id: ACCOUNT_ID, sections: dated };
}

// The SetupView the main process answers for one activity, put together as engines.js does.
// variant: the label of the variant asked for; null for the stored choice, else the default.
function viewOf({ activity, ctx, account, call, variant = null, mode = 'bank', missing = [], boss = fx.entry('vorkath') }) {
  const summaries = summariseVariants(ctx, call);
  const shown = defaultVariantId(activity, summaries, account);
  const chosen = variant === null ? activity.variants.find((entry) => entry.id === shown.variantId) : fx.variantNamed(activity, variant);
  const isDefault = summaries.some((summary) => summary.isDefault && summary.id === chosen.id);
  return {
    accountId: account.id,
    activity: {
      id: activity.id,
      kind: activity.kind,
      title: activity.title,
      pages: activity.wikiPages.map((page) => ({ title: page.title, role: page.role, revid: page.revid, checkedAt: SYNCED, stale: page.stale })),
    },
    mode,
    variants: summaries,
    chosen: { variantId: chosen.id, by: shown.by === 'user' && shown.variantId === chosen.id ? 'user' : isDefault ? 'default' : 'asked' },
    result: buildSetup(ctx, { ...call, variant: chosen, summaries }, mode),
    extras: otherInventories(ctx, { ...call, variant: chosen }, mode),
    taskSwitch: canBeTask(boss) && listsTaskOnly(ctx, chosen),
    unusable: [...account.manual.unusable],
    missing,
  };
}

// → SetupView of one boss of the fixture catalogue that has a setup ('vorkath', 'zulrah',
// 'yama', 'kril-tsutsaroth', …), for an account that holds one of the four fixture banks.
//   bank        'early' | 'mid' | 'late' | 'edge'; null for an account whose bank was never synced
//   bankSource  'exporter' | 'questhelper'
//   variant     the label of the variant to show; null for the stored choice, else the default
//   mode        'bank' | 'recommended'
//   onTask      false: the account is on another task. true: the switch "I am on a Slayer task
//               for this boss" is on. 'unknown': the account has no Slayer section.
//   choice      the label of the variant the account stored for the boss; null for none
export function setupViewFor(bossKey, { bank = 'mid', bankSource = 'exporter', variant = null, mode = 'bank', onTask = false, choice = null } = {}) {
  return once(JSON.stringify(['setup', bossKey, bank, bankSource, variant, mode, onTask, choice]), () => {
    const boss = fx.entry(bossKey);
    const { activity } = boss;
    if (!activity) throw new Error(`the boss "${bossKey}" has no setup in the fixtures`);
    const account = fixtureAccount({
      ...(bank === null ? {} : { bank: fx.bank(bank) }),
      ...(onTask === 'unknown' ? {} : { slayer: SLAYER_TASK }),
      manual: choice === null ? {} : { variantChoice: { [activity.id]: fx.variantNamed(activity, choice).id } },
    }, { bankSource });
    const own = fx.readinessCall(boss, account);
    // The switch, as the main process applies it.
    const call = onTask === true ? { ...own, taskCtx: { onTask: true, taskName: boss.name, category: null } } : own;
    return viewOf({ activity, ctx: fx.contextFor(account), account, call, variant, mode, boss });
  });
}

// Vorkath before the item-index dataset has arrived: gear still resolves by its equipment
// name, item pages such as "Prayer potion" do not, so the inventory is not annotated.
function withoutItemNames() {
  const tables = fx.tables();
  const index = buildWikiItemIndex({ itemRows: null, equipment: fx.equipment(), aliases: fx.aliases(), mapping: fx.mapping() });
  const conditionIndex = buildConditionIndex(tables.itemConditions, index);
  const boss = fx.entry('vorkath');
  const activity = buildActivity({
    id: boss.activity.id,
    kind: 'boss',
    title: boss.name,
    pages: [{ page: fx.parsedPage('Vorkath/Strategies'), role: 'strategy' }],
    monsters: boss.activity.monsters,
    slayer: null,
  }, { ...fx.activityEnv(), index, conditionIndex });
  const account = fixtureAccount({ bank: fx.bank('mid'), slayer: SLAYER_TASK });
  const ctx = fx.contextFor(account, {
    index,
    conditionIndex,
    classIndex: buildClassIndex(tables.consumableClasses, index),
    staffOrder: resolveStaffOrder(tables.poweredStaffOrder, index),
  });
  return viewOf({ activity, ctx, account, call: { ...fx.readinessCall(boss, account), activity }, variant: 'Ranged', missing: ['item-index'] });
}

// A first start without a connection: the boss is known from the boss table, nothing else is.
const withoutSetupData = () => ({
  accountId: ACCOUNT_ID,
  activity: { id: 'boss:vorkath', kind: 'boss', title: 'Vorkath', pages: [] },
  mode: 'bank',
  variants: [],
  chosen: null,
  result: null,
  extras: [],
  unusable: [],
  missing: [...LIST_DATASETS, 'prices'],
});

// The bank setup of Vorkath with HOSTILE wherever wiki text reaches the panel: a variant
// label, the title of the page, a wiki note, a wiki name, the name of a pick, the name of an
// image file, the labels of a loadout and an inventory, and a cell that matches no item.
function hostileSetup() {
  const view = setupViewFor('vorkath', { choice: 'Ranged' });
  const { result } = view;
  view.variants[1].label = HOSTILE;
  view.variants[0].page = HOSTILE;
  view.activity.pages[0].title = HOSTILE;

  const { weapon } = result.slots;
  weapon.pick.name = HOSTILE;
  weapon.details.push(reason('NOTE_WIKI', { text: HOSTILE }));
  weapon.skipped[0] = { ref: { wikiName: HOSTILE, kind: 'text', id: null, image: null }, reason: reason('NOT_FOUND', { item: HOSTILE }) };
  result.notes.splice(result.notes.findIndex((note) => note.code === 'BANK_AGE'), 0, reason('LABEL_MISMATCH', { label: HOSTILE }));
  result.special[0].ref = { ...result.special[0].ref, wikiName: HOSTILE, image: HOSTILE };
  result.loadouts[0].label = HOSTILE;

  const [inventory] = result.inventories;
  const unmatched = reason('INV_UNRESOLVED', { raw: HOSTILE });
  inventory.label = HOSTILE;
  inventory.cells[0] = {
    raw: HOSTILE, ref: null, cls: null, clsText: null, qty: null, noted: false, need: 1, have: null,
    status: 'unresolved', chosen: null, reason: unmatched, warning: null,
  };
  inventory.lines[0] = { ref: null, clsText: null, need: 1, have: null, status: 'unresolved', reason: unmatched };
  return view;
}

// The named setups of Vorkath; the account holds the bank `mid` unless the name says otherwise.
// The mid bank fits the table "Melee" best (its Salve amulet(ei) counts as the Salve amulet (e)
// of that table), with a whip that fills the weapon slot. The setups below show "Ranged", which
// has a weapon from the wiki's list, a shield, ammunition and a special-attack weapon to carry:
// the account chose it, so it opens with VARIANT_USER. `byDefault` is what opens without a choice.
const SETUP_VIEWS = {
  bank: () => setupViewFor('vorkath', { choice: 'Ranged' }),
  recommended: () => setupViewFor('vorkath', { mode: 'recommended', choice: 'Ranged' }),
  // With an unknown bank the first table of the wiki opens, which is "Ranged".
  bankUnknown: () => setupViewFor('vorkath', { bank: null }),
  bankUnknownRecommended: () => setupViewFor('vorkath', { bank: null, mode: 'recommended' }),
  // The bank as Quest Helper wrote it at the last logout: it has no time of capture.
  fileDatedBank: () => setupViewFor('vorkath', { bankSource: 'questhelper', choice: 'Ranged' }),
  noItemIndex: () => once('setup without item names', withoutItemNames),
  // An example loadout of the wiki, asked for by its id.
  example: () => setupViewFor('vorkath', { variant: 'Ranged (blowpipe)' }),
  // A gear table that is neither the stored choice nor the default.
  asked: () => setupViewFor('vorkath', { variant: 'Ranged' }),
  // The table the mid bank fits best, with nothing chosen: "Melee".
  byDefault: () => setupViewFor('vorkath'),
  noData: withoutSetupData,
  hostile: hostileSetup,
};

export const SETUP_KINDS = Object.freeze(Object.keys(SETUP_VIEWS));

// → SetupView: what the main process answers on setup.get, for one of SETUP_KINDS.
export function setupView(kind) {
  if (!Object.hasOwn(SETUP_VIEWS, kind)) throw new Error(`no setup sample "${kind}"; the samples are ${SETUP_KINDS.join(', ')}`);
  return SETUP_VIEWS[kind]();
}

// → BossListView: what the main process answers on bosses.list, for an account that holds the
// bank `mid`, carries and wears nothing, has every skill and has killed three bosses. All 71
// bosses of the boss table are in it; the eleven the fixtures hold a wiki page for have a setup.
export function bossList(overrides = {}) {
  const view = once('boss list', () => {
    const account = fixtureAccount({
      bank: fx.bank('mid'),
      inventory: [],
      equipment: [],
      skills: skills(),
      activities: { Zulrah: 1204, Vorkath: 310, 'Giant Mole': 55 },
      slayer: SLAYER_TASK,
    });
    const ctx = fx.contextFor(account);
    const rows = fx.catalogue().bosses.map((boss) => {
      const call = fx.readinessCall(boss, account);
      return {
        ...buildReadiness(boss, ctx, call, boss.activity ? summariseVariants(ctx, call) : null),
        key: boss.key,
        name: boss.name,
        wikiPage: boss.wikiPage,
        strategyPage: boss.strategyPage,
        activityId: `boss:${boss.key}`,
        hasSetup: boss.activity !== null,
      };
    });
    const { ownership } = ctx;
    return {
      accountId: account.id,
      mode: 'bank',
      bank: { known: ownership.bankKnown, at: ownership.bankAt, source: ownership.bankSource },
      missing: [],
      dataAt: Object.fromEntries(LIST_DATASETS.map((name) => [name, SYNCED])),
      rows: sortReadiness(rows),
      errors: 0,
    };
  });
  return { ...view, ...overrides };
}
