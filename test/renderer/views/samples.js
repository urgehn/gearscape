// Sample data for the view tests: what the main process answers on the calls
// the views make, for an invented account. Every builder returns a fresh object.
//
// The boss list and the setups are not written by hand: they are built from the fixtures of
// the Setup Advisor with the same shared modules the main process uses, so a sample has the
// shape and the sentences the app would send.
import { canSwitchTask, setupTaskOf } from '../../../src/shared/bosses/onTask.js';
import { buildReadiness, sortReadiness } from '../../../src/shared/bosses/readiness.js';
import { buildWikiItemIndex } from '../../../src/shared/items/wikiIndex.js';
import { combatView } from '../../../src/shared/progress/combatView.js';
import { diariesView } from '../../../src/shared/progress/diariesView.js';
import { goalPanel } from '../../../src/shared/progress/panels.js';
import { questsView } from '../../../src/shared/progress/questsView.js';
import { GROUPS, rankGoals } from '../../../src/shared/progress/rank.js';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildSetup, defaultVariantId, listsTaskOnly, otherInventories, summariseVariants, wornIds } from '../../../src/shared/setup/buildSetup.js';
import { buildConditionIndex } from '../../../src/shared/setup/conditions.js';
import { resolveStaffOrder } from '../../../src/shared/setup/fill.js';
import { buildClassIndex } from '../../../src/shared/setup/inventory.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { riskProfile } from '../../../src/shared/setup/risk.js';
import { parseTabId, setTabsOf } from '../../../src/shared/setup/setTabs.js';
import { createRoleBook } from '../../../src/shared/setup/switches.js';
import { reqContext } from '../../../src/shared/setup/context.js';
import { skillView, skillsView } from '../../../src/shared/skilling/view.js';
import { SKILLS, xpForLevel } from '../../../src/shared/skills.js';
import { wikiUrl } from '../../../src/shared/travel/travel.js';
import { buildUpgrades, placesOf } from '../../../src/shared/upgrades/upgrades.js';
import { bossRowsFor, goalAccount, goalCtx, goalsFor, panelCtx, progressCatalogue, transports } from '../../shared/progress/goalData.js';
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
    // Sync cycles of this run whose local part is done: the app has been open for a minute.
    cycles: 3,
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
  bossSort: 'name',
  favoriteBosses: [],
  theme: 'default',
  completionSound: true,
  wildernessKept: 3,
  wildernessLimit: 25000,
  wildernessRiskOff: [],
  installed: null,
  newsSeen: null,
  ...overrides,
});

// The status of the twelve datasets, in the order of the registry, each within its refresh
// interval. The item names and the travel pages are fetched once a week and were fetched two
// days ago.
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
  { name: 'slayer-tasks', fetchedAt: NOW - 3 * HOUR, ttlMs: DAY, error: null, stale: false },
  { name: 'travel-pages', fetchedAt: NOW - 2 * DAY, ttlMs: 7 * DAY, error: null, stale: false },
];

// What a dataset reports when nothing can be reached. The four that do not come from the
// wiki's own API name their hosts; the calculator's files are tried at the CDN and at its mirror.
const OFFLINE_ERROR = {
  mapping: 'Could not reach prices.runescape.wiki',
  prices: 'Could not reach prices.runescape.wiki',
  equipment: 'Could not reach tools.runescape.wiki; Could not reach raw.githubusercontent.com',
  aliases: 'Could not reach tools.runescape.wiki; Could not reach raw.githubusercontent.com',
};

// What the Settings view loads: the settings of the app, the sync state and the datasets.
export function settingsData(overrides = {}) {
  return {
    settings: appSettings(),
    sync: syncState(),
    datasets: datasets(),
    ...overrides,
  };
}

// What the page is told of where the active account plays (MarketView, shared/market/view.js, with the id of the account): a
// main that was seen in the game.
export const playsOnMain = (overrides = {}) => ({
  accountId: '-1234567890123456789', name: 'Test Main', market: 'main', basis: 'seen', ask: null, doubt: null, listed: false, isFirstSight: false,
  canUndo: null, periods: [{ id: 'p1', market: 'main', from: { after: null, by: NOW - DAY }, to: null, basis: 'seen' }], canSay: [], wasLost: false, ...overrides,
});

// What the Account view loads: the active account (or null), where it plays, the sync state, the settings and the
// known accounts, which its account menu shows, and the datasets, which the card of a first start
// speaks of.
export function accountData(overrides = {}) {
  return {
    active: accountAnswer(),
    market: playsOnMain(),
    sync: syncState(),
    settings: appSettings(),
    accounts: KNOWN_ACCOUNTS(),
    datasets: datasets(),
    ...overrides,
  };
}

// The datasets of a first start without a connection: none was ever downloaded.
const offlineDatasets = () =>
  datasets().map(({ name, ttlMs }) => ({
    name,
    fetchedAt: null,
    ttlMs,
    error: OFFLINE_ERROR[name] ?? 'Could not reach oldschool.runescape.wiki',
    stale: false,
  }));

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
  dashboard: { account: null, slayer: null, list: null, slayerFailed: false, listFailed: false, next: null, nextFailed: false, sync: nothingFound(), datasets: offlineDatasets(), settings: appSettings({ lastActiveAccountId: null }) },
  account: { active: null, market: null, sync: nothingFound(), settings: appSettings({ lastActiveAccountId: null }), accounts: [], datasets: offlineDatasets() },
  bank: null,
  bosses: { list: null, setup: null },
  slayer: { slayer: null, setup: null, setupFailed: false },
  next: { next: null, account: null, detail: null, detailFailed: false },
  quests: { tab: 'quests', view: null, account: null, detail: null, detailFailed: false },
  skilling: { list: null, skill: null, skillFailed: false, setup: null, setupFailed: false },
  upgrades: { upgrades: null },
  playstyle: { view: null },
  'ge-trading': null,
  settings: {
    settings: appSettings({ lastActiveAccountId: null }),
    sync: nothingFound(),
    datasets: offlineDatasets(),
  },
  help: null,
});

// A handler context with fakes: records what a handler asks the app to do. seen() says that the
// page holds what it is asked about.
export function fakeContext(vi, { api = {}, state = {}, data = null } = {}) {
  return {
    api,
    state: { now: NOW, ...state },
    data,
    navigate: vi.fn(async () => {}),
    reload: vi.fn(async () => {}),
    patch: vi.fn(() => true),
    focus: vi.fn(() => true),
    seen: vi.fn(() => true),
  };
}

// What the handler context's seen(selector) answers for a page that holds `markup`, where the
// tests have no DOM to ask: the selectors the smoke steps of a view ask about, read off the markup.
// The look for a way in Getting there (SMOKE_WAY_SELECTOR of components/gettingThere.js), those
// of a Wilderness setup (SMOKE_RISK_SIGHTS of components/setupPanel.js): the switch, a line beside
// it, the loss of an alternative, and for a character without prices the reason and the box of a
// setup that is held back; and those of the progress views (SMOKE_PAGE_SIGHTS of views/next.js,
// SMOKE_TAB_SIGHTS of views/quests.js): the setup panel, the card of Getting there, the item lines of
// a quest's page, the tiers of an open area, the open tasks. Throws for any other selector.
const SMOKE_WAY = '.travel-card .travel-place .travel-suggested, .travel-card .travel-place .travel-others .travel-way';
const SMOKE_RISK = {
  '#setup-risk-switch': (markup) => markup.includes('id="setup-risk-switch"'),
  '.setup-risk .reason': (markup) => /<span class="setup-risk"><button [^>]*>[^<]*<\/button><div class="reason /.test(markup),
  '.rec-risk': (markup) => markup.includes('<span class="rec-risk">'),
  '.market-line': (markup) => markup.includes('<p class="market-line">'),
  '.setup-panel .note-box': (markup) => /<div class="setup-panel[ "][\s\S]*<div class="note-box">/.test(markup),
  '.setup-panel': (markup) => /<div class="setup-panel[ "]/.test(markup),
  '.travel-card': (markup) => markup.includes('<section class="card travel-card">'),
  '.goal-items .goal-item': (markup) => /<div class="goal-items"><div class="goal-item[ "]/.test(markup),
  '.diary-tier': (markup) => markup.includes('<div class="diary-tier">'),
  '.ca-ready .ca-task': (markup) => /<section class="card ca-ready">[\s\S]*?<div class="goal-row ca-task">/.test(markup),
};
export function seenIn(markup, selector) {
  if (Object.hasOwn(SMOKE_RISK, selector)) return typeof markup === 'string' && SMOKE_RISK[selector](markup);
  if (selector !== SMOKE_WAY) throw new Error(`seenIn knows the selector of a way in Getting there and those of a Wilderness setup, not "${selector}"`);
  const card = typeof markup === 'string' ? markup.indexOf('<section class="card travel-card">') : -1;
  if (card < 0) return false;
  const rest = markup.slice(card);
  return rest.includes('<div class="travel-suggested">') || /<div class="travel-others">.*?<div class="travel-way">/s.test(rest);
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
// boss: the catalogue entry of a boss activity; null for a Slayer activity, which has no switch.
// settings: what settings.get() answers. A Wilderness activity (a call with a zone) is built with
// the risk profile they give (riskProfile), its summaries under the rule while its switch is on,
// as withProfile() of engines.js does; any other activity has no profile and is built as before.
// variant: the label of a variant, or the id of a set tab ('set:void@…', 'switches:void@…'; the set
// alternative plan, D22), asked for. In "From my bank" with a known bank and no risk profile the call
// offers the set tabs of setTabsOf() (5.5): they follow the activity's own setups in `variants`, every
// build is handed them (`call.tabs`), and a tab asked for by its id is built on its base. The
// inventories below the setup take their stand-ins from what it wears and carries, as engines.js
// hands them on.
function viewOf({ activity, ctx, account, call: given, variant = null, mode = 'bank', missing = [], boss = fx.entry('vorkath'), settings = appSettings() }) {
  const profile = riskProfile(given, settings);
  const call = profile === null ? given : { ...given, risk: profile };
  const summaries = summariseVariants(ctx, profile?.on === true ? call : given);
  const offered = mode === 'bank' && ctx.ownership.bankKnown === true && profile === null;
  const tabs = offered ? setTabsOf(ctx, call, summaries, createRoleBook(ctx, call), { mode }) : [];
  const shown = defaultVariantId(activity, summaries, account, { mode, tabs });
  const askedTab = parseTabId(variant) === null ? null : tabs.find((entry) => entry.id === variant);
  if (askedTab === undefined) throw new Error(`the tab "${variant}" is not offered`);
  const storedTab = variant === null ? tabs.find((entry) => entry.id === shown.variantId) ?? null : null;
  const tab = askedTab ?? storedTab;
  const chosen = tab !== null
    ? activity.variants.find((entry) => entry.id === tab.baseId)
    : variant === null ? activity.variants.find((entry) => entry.id === shown.variantId) : fx.variantNamed(activity, variant);
  const onScreen = tab?.id ?? chosen.id;
  const isDefault = tab === null && summaries.some((summary) => summary.isDefault && summary.id === chosen.id);
  const forSetup = { ...call, variant: chosen, summaries, ...(mode === 'bank' ? { tabs } : {}), ...(tab === null ? {} : { tab }) };
  const result = buildSetup(ctx, forSetup, mode);
  const bank = mode === 'bank';
  return {
    accountId: account.id,
    activity: {
      id: activity.id,
      kind: activity.kind,
      title: activity.title,
      pages: activity.wikiPages.map((page) => ({ title: page.title, role: page.role, revid: page.revid, checkedAt: SYNCED, stale: page.stale })),
    },
    mode,
    variants: tabs.length === 0 ? summaries : [...summaries, ...tabs],
    chosen: { variantId: onScreen, by: shown.by === 'user' && shown.variantId === onScreen ? 'user' : isDefault ? 'default' : 'asked' },
    result,
    extras: otherInventories(ctx, { ...call, variant: chosen, ...(tab === null ? {} : { tab }) }, mode, { carried: bank ? result.special : [], worn: bank ? wornIds(result.slots) : [] }),
    taskSwitch: boss !== null && canSwitchTask(boss) && listsTaskOnly(ctx, chosen),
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
    const call = onTask === true && own.taskCtx.onTask !== true ? { ...own, taskCtx: { onTask: true, taskName: boss.name, category: null } } : own;
    return viewOf({ activity, ctx: fx.contextFor(account), account, call, variant, mode, boss });
  });
}

// Vorkath before the item-index dataset has arrived: gear still resolves by its equipment
// name, item pages such as "Prayer potion" do not, so the inventory is not annotated.
function withoutItemNames() {
  const tables = fx.tables();
  const index = buildWikiItemIndex({ itemRows: null, equipment: fx.equipment(), aliases: fx.aliases(), mapping: fx.mapping() });
  const conditionIndex = buildConditionIndex(tables.itemConditions, index, tables.equipmentSets, fx.groups());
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
  return viewOf({ activity, ctx, account, call: { ...fx.readinessCall(boss, account), activity }, missing: ['item-index'] });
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
  const view = setupViewFor('vorkath');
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
  // "From my bank" lists it among what was not found, in the place of its cell.
  inventory.notFound[0] = { ref: null, clsText: null, raw: HOSTILE, need: 1, price: null, tradeable: null, inPouch: false };
  return view;
}

// A "Void with switches" setup that adds switches to the wiki's grid (the set alternative plan, D25
// to D28), on a page written for the samples as invariants.test.js writes it: Magic and Ranged name
// Void; the example wears the mage helm and carries the ranger helm, a rune pouch, a teleport and 25
// sharks, and no ranged weapon. The account holds an Elite void set with both helms and what the two
// tables wear. The Ranged table's Armadyl crossbow, Twisted buckler and Ruby dragon bolts (e) are
// added in front of the grid, so three of the sharks are listed below it.
function switchesAddedSetup() {
  const MAGE = { head: ['Ancestral hat / Void mage helm'], body: ['Ancestral robe top / Elite void top'], legs: ['Ancestral robe bottom / Elite void robe'], hands: ['Tormented bracelet / Void knight gloves'], cape: ['Imbued god cape'], feet: ['Eternal boots'] };
  const RANGE = { head: ['Masori mask (f) / Void ranger helm'], body: ['Masori body (f) / Elite void top'], legs: ['Masori chaps (f) / Elite void robe'], hands: ['Zaryte vambraces / Void knight gloves'], cape: ["Ava's assembler"], feet: ['Pegasian boots'] };
  const activity = fx.syntheticLoadouts([
    { label: 'Magic', slots: { ...MAGE, weapon: ['Trident of the seas'], shield: ['Malediction ward'] } },
    { label: 'Ranged', slots: { ...RANGE, weapon: ['Armadyl crossbow'], shield: ['Twisted buckler'], ammo: ['Ruby dragon bolts (e)'] } },
  ], [{
    label: 'Hybrid',
    worn: { head: 'Void mage helm', body: 'Elite void top', legs: 'Elite void robe', hands: 'Void knight gloves', weapon: 'Trident of the seas' },
    grid: { label: 'Hybrid', cells: ['Void ranger helm', 'Rune pouch', 'Teleport to house', ...Array(25).fill('Shark')] },
  }]);
  // Elite void top and robe, Void knight gloves, the mage and the ranger helm, the Trident of the
  // Seas, a Malediction ward, an Armadyl crossbow, a Twisted buckler, 120 Ruby dragon bolts (e), 30
  // sharks, a rune pouch and 5 teleports to house.
  const held = [[13072], [13073], [8842], [11663], [11664], [11907], [11924], [11785], [21000], [21944, 120], [385, 30], [12791], [8013, 5]];
  const account = fixtureAccount({ bank: held.map(([id, qty = 1]) => ({ id, qty })) });
  return viewOf({ activity, ctx: fx.contextFor(account), account, call: fx.callFor(activity, null), variant: 'switches:void@Synthetic#g0', boss: null });
}

// The named setups; of Vorkath where the name does not say otherwise, for the bank `mid` unless it does.
const SETUP_VIEWS = {
  bank: () => setupViewFor('vorkath'),
  recommended: () => setupViewFor('vorkath', { mode: 'recommended' }),
  bankUnknown: () => setupViewFor('vorkath', { bank: null }),
  bankUnknownRecommended: () => setupViewFor('vorkath', { bank: null, mode: 'recommended' }),
  // The bank as Quest Helper wrote it at the last logout: it has no time of capture.
  fileDatedBank: () => setupViewFor('vorkath', { bankSource: 'questhelper' }),
  noItemIndex: () => once('setup without item names', withoutItemNames),
  // An example loadout of the wiki, asked for by its id.
  example: () => setupViewFor('vorkath', { variant: 'Ranged (blowpipe)' }),
  // A gear table that is neither the stored choice nor the default.
  asked: () => setupViewFor('vorkath', { variant: 'Melee' }),
  noData: withoutSetupData,
  hostile: hostileSetup,
  // The set tabs (the set alternative plan, task 10). The late bank holds the Void Knight set and the
  // crystal armour that Vorkath's Ranged table names: the table that opens (Melee) with the tabs of
  // Ranged under "More setups", and the tab "Ranged · Void Knight" asked for by its id.
  tabs: () => setupViewFor('vorkath', { bank: 'late' }),
  setTab: () => setupViewFor('vorkath', { bank: 'late', variant: 'set:void@Vorkath/Strategies#g0' }),
  // Zulrah's "Void with switches" with the late bank: the Magic table's Void set with the mage helm,
  // and the wiki's grid "Zulrah (hybrid)", which holds a weapon of each class it carries.
  switchesTab: () => setupViewFor('zulrah', { bank: 'late', variant: 'switches:void@Zulrah/Strategies#g0' }),
  // A "Void with switches" that adds three switches in front of the wiki's grid.
  switchesAdded: () => once('switches added', switchesAddedSetup),
  // The Abyssal Sire's "Melee - Defence reduction" with the void bank: the page's one inventory
  // below the setup, its switches stood in for from the bank (task 2), and VOID_NOT_LISTED.
  standIns: () => setupViewFor('abyssal-sire', { bank: 'void', variant: 'Melee - Defence reduction' }),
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
// The account is on an Abyssal demons task, which counts for the Abyssal Sire alone.
export function bossList(overrides = {}) {
  return { ...once('boss list', () => bossListOf(fx.catalogue().bosses)), ...overrides };
}

// → BossListView as bossList(), with the six bosses of the Wilderness fixtures' gear pages
// ('vetion', 'king-black-dragon', …) built from those pages, as the app builds them once the gear
// tables hold them: each has a setup, and its row is judged by its tables (without the rule of
// the Wilderness: the list is built without prices, the Wilderness plan's D4).
export function wildernessBossList(overrides = {}) {
  const bosses = () => fx.catalogue().bosses.map((boss) => (Object.hasOwn(WILDERNESS_PAGES, boss.key) ? { ...boss, activity: fx.wildernessActivity(WILDERNESS_PAGES[boss.key]) } : boss));
  return { ...once('wilderness boss list', () => bossListOf(bosses())), ...overrides };
}

// The BossListView of the sample account over the catalogue entries `bosses`.
function bossListOf(bosses) {
  const account = fixtureAccount({
    bank: fx.bank('mid'),
    inventory: [],
    equipment: [],
    skills: skills(),
    activities: { Zulrah: 1204, Vorkath: 310, 'Giant Mole': 55 },
    slayer: SLAYER_TASK,
  });
  const ctx = fx.contextFor(account);
  const rows = bosses.map((boss) => {
    const call = fx.readinessCall(boss, account);
    return {
      ...buildReadiness(boss, ctx, call, boss.activity ? summariseVariants(ctx, call) : null),
      key: boss.key,
      name: boss.name,
      image: boss.image,
      wikiPage: boss.wikiPage,
      strategyPage: boss.strategyPage,
      activityId: `boss:${boss.key}`,
      hasSetup: boss.activity !== null,
      // Where the boss is fought in the Wilderness, as the row of the list says it (without the
      // source of the levels); null for a boss that is not.
      wilderness: boss.wilderness === null ? null : { zone: boss.wilderness.zone, minLevel: boss.wilderness.minLevel, maxLevel: boss.wilderness.maxLevel },
      // Whether the account's Slayer task is a task for the boss, as the row's call has it.
      onTask: call.taskCtx.own ?? call.taskCtx.onTask,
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
}

// === Wilderness setups (the Wilderness plan, task 8) ===

// The bosses of the six gear pages of the Wilderness fixtures, by key, and their pages.
const WILDERNESS_PAGES = Object.freeze({
  vetion: "Vet'ion/Strategies",
  calvarion: "Calvar'ion/Strategies",
  callisto: 'Callisto/Strategies',
  'chaos-elemental': 'Chaos Elemental/Strategies',
  'crazy-archaeologist': 'Crazy archaeologist/Strategies',
  'king-black-dragon': 'King Black Dragon/Strategies',
});

// → SetupView of one boss of the Wilderness fixtures ('vetion', 'king-black-dragon', …), as the
// main process answers it for the sample account holding one of the four fixture banks, built
// with the risk profile the settings give (riskProfile):
//   variant      the label of the variant to show; null for the default
//   mode         'bank' | 'recommended'
//   on           the switch "Wilderness risk mode" of the boss (off: its id is in wildernessRiskOff)
//   kept, limit  the settings wildernessKept and wildernessLimit
//   prices       false: the prices dataset has not arrived
export function wildernessSetupViewFor(bossKey, { bank = 'mid', mode = 'bank', variant = null, on = true, kept = 3, limit = 25000, prices = true } = {}) {
  if (!Object.hasOwn(WILDERNESS_PAGES, bossKey)) throw new Error(`no Wilderness page for "${bossKey}"; the fixtures hold ${Object.keys(WILDERNESS_PAGES).join(', ')}`);
  return once(JSON.stringify(['wilderness setup', bossKey, bank, mode, variant, on, kept, limit, prices]), () => {
    const activity = fx.wildernessActivity(WILDERNESS_PAGES[bossKey]);
    const account = fixtureAccount({ bank: fx.bank(bank), slayer: SLAYER_TASK });
    const settings = appSettings({ wildernessKept: kept, wildernessLimit: limit, wildernessRiskOff: on ? [] : [activity.id] });
    const ctx = fx.contextFor(account, prices ? {} : { prices: null });
    return viewOf({ activity, ctx, account, call: fx.callFor(activity, null), variant, mode, boss: null, settings, missing: prices ? [] : ['prices'] });
  });
}

// setup: a SetupView. → the same as it comes for a character that gets no prices (noPrices, a MarketView): held back, by the
// check of what would be lost there.
export function heldBackSetup(setup, noPrices) {
  const { result } = wildernessSetupViewFor('vetion', { prices: false });
  return { ...setup, missing: [], noPrices, result: { ...result, withheld: { ...result.withheld, why: noPrices.market } } };
}

// → SetupView of a Wilderness setup that carries a special-attack weapon, with what it risks:
// a page written for the test (one weapon, one special-attack weapon) in the Wilderness, for an
// account that holds both. The Dragon mace is over the limit and the one kept place it takes is
// the weapon's; the Dragon dagger(p) costs less than the limit to lose and is carried.
export function wildernessCarryView() {
  return once('wilderness carry', () => {
    const activity = fx.syntheticActivity({ weapon: ['Dragon mace'], special: ['Dragon dagger(p)'] });
    const account = fixtureAccount({ bank: [{ id: 1434, qty: 1 }, { id: 1231, qty: 1 }] });
    const call = fx.callFor(activity, null, { zone: 'in', wilderness: true });
    return viewOf({ activity, ctx: fx.contextFor(account), account, call, boss: null });
  });
}

// === The Slayer view, built from the Slayer fixtures ===

// What slayer() labels the task's own setup among the choices (engines.js).
const OWN_TABLES_LABEL = 'Wiki setup for this task';
const GENERAL_TABLES_LABEL = "Wiki's general Slayer setup";

// The Slayer section of the sample account while it is on a task: `task` as the game names
// it, 87 of 140 left, given by Konar, with one unlock bought.
const slayerSection = (task, overrides = {}) => ({
  ...SLAYER_TASK,
  task,
  location: null,
  unlocks: { aviansies: true, redDragons: false },
  ...overrides,
});

// The parts of a SlayerView that do not hang on the task: the section was read from the
// exporter three hours ago.
const slayerBase = (overrides = {}) => ({
  accountId: ACCOUNT_ID,
  state: 'task',
  source: 'exporter',
  at: SYNCED,
  points: 1250,
  streak: 64,
  unlocks: ['aviansies'],
  task: null,
  travelHint: null,
  missing: [],
  ...overrides,
});

// A task of a SlayerView that has no tier: nothing is known of what it is a task for.
const tierless = (overrides = {}) => ({
  name: 'Boss', amount: 25, initialAmount: 25, master: 'Duradel', location: null,
  tier: null, category: null, wikiPage: null, activityId: null, choices: [], opens: null, shown: null, monsters: [], canLag: false,
  ...overrides,
});

// The choices of a category task as slayer() lists them: the task's own setup, then its bosses
// and special monsters; none where it has neither.
function choicesOf(entry, activityId) {
  if (entry.specials.length === 0) return [];
  return [
    { id: 'generic', activityId, label: entry.tier === 'T1' ? OWN_TABLES_LABEL : GENERAL_TABLES_LABEL, kind: 'task' },
    ...entry.specials.map((special) => ({ id: special.activityId, activityId: special.activityId, label: special.label, kind: special.kind })),
  ];
}

// → SlayerView: what the main process answers on slayer.get for the sample account on a task of
// one of the Slayer fixture categories ('Blue Dragons', 'Lizards', …), put together as slayer()
// in engines.js does it.
//   name      the task as the account holds it; the category where it is left out
//   source    'exporter' | 'runelite'. RuneLite's settings know no master, location or unlocks.
//   shown     the activity the account chose among the task's choices; null for the one the task
//             opens on
export function slayerViewFor(category, { name = null, source = 'exporter', amount = 87, initialAmount = 140, master = 'Konar quo Maten', location = null, shown = null } = {}) {
  const entry = fx.slayerEntry(category);
  const activityId = `slayer:${entry.category.toLowerCase()}`;
  const exporter = source === 'exporter';
  return slayerBase({
    source,
    unlocks: exporter ? ['aviansies'] : null,
    task: {
      name: name ?? entry.category,
      amount,
      initialAmount,
      master: exporter ? master : null,
      location: exporter ? location : null,
      tier: entry.tier,
      category: entry.category,
      wikiPage: entry.wikiPage,
      activityId,
      choices: choicesOf(entry, activityId),
      opens: entry.opens,
      shown: shown ?? entry.opens,
      monsters: structuredClone(entry.monsterPages),
      canLag: !exporter,
    },
  });
}

// → SetupView of a task's own activity as the Slayer view asks for it: the sample account holds
// the bank `bank` and is on that task. category null: the setup of a task GearScape has no
// data for (slayer:unknown), which the account holds under `unknownName`. monster: the monster
// page picked for the task.
export function slayerSetupViewFor(category, { bank = 'mid', mode = 'bank', variant = null, monster = null, master = 'Konar quo Maten', location = null, unknownName = null } = {}) {
  return once(JSON.stringify(['slayer setup', category, bank, mode, variant, monster, master, location, unknownName]), () => {
    const activity = category === null ? fx.slayerCatalogue().unknown().activity : fx.slayerEntry(category).activity;
    const account = fixtureAccount({ bank: fx.bank(bank), slayer: slayerSection(unknownName ?? category, { master, location }) });
    const call = { ...fx.taskCall(activity, null, { monster, master, location, unknownName }), kcOf: () => null };
    return viewOf({ activity, ctx: fx.contextFor(account), account, call, variant, mode, boss: null });
  });
}

// The setup of a boss that was chosen for a category task, as the main process builds it: the
// account is on that task, and the boss counts for it. The boss is given a second inventory, as
// the Bosses view's sample has, so that the tabs of the panel are on screen here too. bank: the
// fixture bank of the account; variant: the label of a variant or the id of a set tab, asked for.
function chosenBossSetup(key, category, { bank = 'mid', variant = null } = {}) {
  const view = once(JSON.stringify(['chosen boss', key, category, bank, variant]), () => {
    const boss = fx.entry(key);
    const account = fixtureAccount({ bank: fx.bank(bank), slayer: slayerSection(category) });
    const call = {
      ...fx.readinessCall(boss, account),
      taskCtx: setupTaskOf(boss, { onTask: true, taskName: category, category }),
      task: { name: category, tier: fx.slayerEntry(category).tier, master: 'Konar quo Maten', location: null, unknownName: null },
      monster: null,
    };
    return viewOf({ activity: boss.activity, ctx: fx.contextFor(account), account, call, variant, boss });
  });
  const second = structuredClone(view.result.inventories[0]);
  second.label = 'With a cannon';
  view.result.inventories.push(second);
  return view;
}

// What the Slayer view's load() resolves to. travel: the TravelView of the task, which load()
// asks for beside the setup of a task with an activity; undefined leaves both travel fields out,
// as load() does for a task it asks nothing for.
const slayerData = (slayer, setup = null, setupFailed = false, travel = undefined, travelFailed = false) =>
  travel === undefined ? { slayer, setup, setupFailed } : { slayer, setup, setupFailed, travel, travelFailed };

// The Blue dragons task and its setup with HOSTILE wherever text from the account's files or
// from the wiki reaches the view: the task's name, master and location, an unlock, a monster
// page, the wiki page of the task and the label of a choice.
function hostileSlayer() {
  const slayer = slayerViewFor('Blue Dragons', { location: HOSTILE });
  const { task } = slayer;
  task.name = HOSTILE;
  task.master = HOSTILE;
  task.wikiPage = HOSTILE;
  task.monsters[1].page = HOSTILE;
  task.choices[1].label = HOSTILE;
  slayer.unlocks = [HOSTILE];
  return slayerData(slayer, slayerSetupViewFor('Blue Dragons'));
}

// What the Slayer view loads, by name. Every task is one of the sample account, whose bank is
// `mid` unless the name says otherwise.
const SLAYER_SAMPLES = {
  noAccount: () => slayerData(null),
  notSynced: () => slayerData(slayerBase({ state: 'noSection', source: null, at: null, points: null, streak: null, unlocks: null })),
  noTask: () => slayerData(slayerBase({ state: 'noTask' })),
  // The exporter's "Boss" before the game said which boss.
  bossUnnamed: () => slayerData(slayerBase({ state: 'bossUnnamed', task: tierless() })),
  // T2: the general setup, with Vorkath to choose.
  blueDragons: () => slayerData(slayerViewFor('Blue Dragons', { name: 'Blue dragons' }), slayerSetupViewFor('Blue Dragons')),
  blueDragonsVorkath: () => slayerData(slayerViewFor('Blue Dragons', { name: 'Blue dragons', shown: 'boss:vorkath' }), chosenBossSetup('vorkath', 'Blue Dragons')),
  // The same with the void bank, on the tab "Melee · Justiciar": on the task the default of Vorkath's
  // Melee table wears the Slayer helmet (i), so the Justiciar set it names is a tab of its own (the
  // set alternative plan, task 9).
  blueDragonsVorkathTab: () => slayerData(
    slayerViewFor('Blue Dragons', { name: 'Blue dragons', shown: 'boss:vorkath' }),
    chosenBossSetup('vorkath', 'Blue Dragons', { bank: 'void', variant: 'set:justiciar@Vorkath/Strategies#g1' }),
  ),
  // T3 with a required head the bank `edge` does not hold.
  banshees: () => slayerData(slayerViewFor('Banshees'), slayerSetupViewFor('Banshees', { bank: 'edge' })),
  // T3 whose required item counts against one of its monsters, before and after that one is picked.
  lizards: () => slayerData(slayerViewFor('Lizards'), slayerSetupViewFor('Lizards')),
  lizardsPicked: () => slayerData(slayerViewFor('Lizards'), slayerSetupViewFor('Lizards', { monster: 'Desert Lizard' })),
  // T2 with a rock hammer to carry and the Grotesque Guardians to choose.
  gargoyles: () => slayerData(slayerViewFor('Gargoyles'), slayerSetupViewFor('Gargoyles')),
  // A light source: a reminder, of which nothing is said to be found or not.
  caveHorrors: () => slayerData(slayerViewFor('Cave Horrors'), slayerSetupViewFor('Cave Horrors')),
  // T4: a name GearScape has no data for.
  unknown: () => slayerData(
    slayerBase({ task: tierless({ name: 'Moon gnomes', amount: 40, initialAmount: 60, master: 'Konar quo Maten', tier: 'T4', activityId: 'slayer:unknown', opens: 'slayer:unknown', shown: 'slayer:unknown' }) }),
    slayerSetupViewFor(null, { unknownName: 'Moon gnomes' }),
  ),
  // A task read while the monster data has not arrived: it has no tier and no setup (D35).
  noTier: () => slayerData(slayerBase({ task: tierless({ name: 'Blue dragons', amount: 87, initialAmount: 140, master: 'Konar quo Maten' }), missing: ['monsters'] })),
  // From RuneLite's own settings: no master, no location, no unlocks, and it can be late.
  runelite: () => slayerData(slayerViewFor('Blue Dragons', { name: 'Blue dragons', source: 'runelite' }), slayerSetupViewFor('Blue Dragons', { master: null })),
  // A boss task opens the boss. Zulrah's tables list a task-only item, so the Bosses view would
  // draw its on-task switch.
  bossTask: () => slayerData(
    slayerBase({ task: tierless({ name: 'Zulrah', amount: 30, initialAmount: 30, tier: 'boss', wikiPage: fx.entry('zulrah').wikiPage, activityId: 'boss:zulrah', opens: 'boss:zulrah', shown: 'boss:zulrah' }) }),
    setupViewFor('zulrah'),
  ),
  setupFailed: () => slayerData(slayerViewFor('Blue Dragons', { name: 'Blue dragons' }), null, true),
  // A task from Krystilia, which must be done in the Wilderness: its setup is picked for risk,
  // with the switch "Wilderness risk mode" and the wiki's rules of a death there (the Wilderness
  // plan, task 8).
  krystilia: () => slayerData(slayerViewFor('Dust Devils', { master: 'Krystilia' }), slayerSetupViewFor('Dust Devils', { master: 'Krystilia' })),
  // Getting there of the Blue dragons task: its places grouped by monster, one of them behind the
  // fold of the places that need an unlock; the same task given by Konar to Taverley Dungeon, with
  // the task's other places behind the fold placesElsewhere; and a travel call that threw.
  travel: () => slayerData(slayerViewFor('Blue Dragons', { name: 'Blue dragons' }), slayerSetupViewFor('Blue Dragons'), false, travelSample('grouped', { id: 'slayer:blue dragons' })),
  travelKonar: () => slayerData(
    slayerViewFor('Blue Dragons', { name: 'Blue dragons', location: 'Taverley Dungeon' }),
    slayerSetupViewFor('Blue Dragons', { location: 'Taverley Dungeon' }),
    false,
    travelSample('konar', { id: 'slayer:blue dragons' }),
  ),
  travelFailed: () => slayerData(slayerViewFor('Blue Dragons', { name: 'Blue dragons' }), slayerSetupViewFor('Blue Dragons'), false, null, true),
  hostile: hostileSlayer,
};

export const SLAYER_KINDS = Object.freeze(Object.keys(SLAYER_SAMPLES));

// → what the Slayer view's load() resolves to, { slayer, setup, setupFailed }, for one of
// SLAYER_KINDS. A new object on every call.
export function slayerSample(kind) {
  if (!Object.hasOwn(SLAYER_SAMPLES, kind)) throw new Error(`no Slayer sample "${kind}"; the samples are ${SLAYER_KINDS.join(', ')}`);
  return SLAYER_SAMPLES[kind]();
}

// === The Skilling view, built from the skilling fixtures ===

// The bosses the skills name that the skilling fixtures have a page of, as the catalogue of the boss list
// holds them for skillView(): the setup, and what is asked of the account.
const SKILL_BOSS_PAGES = Object.freeze({ zalcano: 'Zalcano/Strategies', tempoross: 'Tempoross/Strategies', wintertodt: 'Wintertodt/Strategies', hespori: 'Hespori/Strategies' });
const skillBoss = (key) => ({
  key,
  wikiPage: SKILL_BOSS_PAGES[key]?.replace('/Strategies', '') ?? null,
  activity: Object.hasOwn(SKILL_BOSS_PAGES, key) ? fx.skillingActivity(SKILL_BOSS_PAGES[key]) : null,
  hard: key === 'zalcano' ? [{ t: 'skill', skill: 'mining', level: 70 }, { t: 'quest', quest: 'Song of the Elves', state: 'completed' }] : [],
  wilderness: null,
});

// The sample account holding one of the fixture banks, by default the one of a skiller: Mining 63 among
// its levels, and the one quest the Abyss asks for. levels: levels of its own. bank null: never synced.
const skillingAccount = ({ bank = 'skiller', levels = {} } = {}) => fixtureAccount({
  ...(bank === null ? {} : { bank: fx.bank(bank) }),
  skills: skills(Object.fromEntries(Object.entries(levels).map(([key, level]) => [key, { level, xp: xpForLevel(level), rank: null }]))),
  quests: { 'Enter the Abyss': 'completed' },
});

// → SkillsView, as skills() of engines.js answers it.
export function skillsViewFor(options = {}, overrides = {}) {
  return {
    ...once(JSON.stringify(['skills', options]), () => {
      const account = skillingAccount(options);
      const ctx = fx.contextFor(account);
      const { bankKnown, bankAt, bankSource } = ctx.ownership;
      return { accountId: account.id, bank: { known: bankKnown, at: bankAt, source: bankSource }, missing: [], ...skillsView({ catalogue: fx.skillingCatalogue(), ctx }) };
    }),
    ...overrides,
  };
}

// → SkillView of one skill ('mining'), as skill() of engines.js answers it.
export function skillViewFor(key, options = {}, overrides = {}) {
  return {
    ...once(JSON.stringify(['skill', key, options]), () => {
      const account = skillingAccount(options);
      const ctx = fx.contextFor(account);
      const view = skillView(key, { catalogue: fx.skillingCatalogue(), ctx, reqCtx: reqContext(ctx, null), bossOf: skillBoss, pagesHeld: true });
      return { accountId: account.id, ...view, goal: null, missing: [] };
    }),
    ...overrides,
  };
}

// → SetupView of a skill's general setup, or of the place or boss whose gear page `of` names.
//   variant: the label of a variant; null for the default.
export function skillingSetupViewFor(of, { mode = 'bank', variant = null, ...options } = {}) {
  return once(JSON.stringify(['skilling setup', of, mode, variant, options]), () => {
    const activity = fx.SKILLING_GOLDEN.includes(of) ? fx.skillingActivity(of) : fx.generalActivity(of);
    const account = skillingAccount(options);
    return viewOf({ activity, ctx: fx.contextFor(account), account, call: fx.callFor(activity, null), variant, mode, boss: null });
  });
}

// What the Skilling view's load() resolves to.
const skillingData = (fields = {}) => ({ list: skillsViewFor(), skill: null, skillFailed: false, setup: null, setupFailed: false, ...fields });

// A skill with HOSTILE wherever text from the wiki or the curated table reaches the view.
function hostileSkill() {
  const list = skillsViewFor();
  const row = list.skills.find((each) => each.key === 'mining');
  row.name = HOSTILE;
  row.tool = { ...row.tool, wikiName: HOSTILE };
  const skill = skillViewFor('mining');
  skill.guide = HOSTILE;
  Object.assign(skill.choices[1], { label: HOSTILE, state: 'locked', requires: [{ text: HOSTILE, status: 'unmet' }, { text: HOSTILE, status: 'unknown' }] });
  return skillingData({ list, skill, setup: skillingSetupViewFor('mining') });
}

// A setup with a second inventory, so that the tabs of the panel are on screen.
function withSecondInventory(view) {
  const second = structuredClone(view.result.inventories[0]);
  second.label = 'For two';
  view.result.inventories.push(second);
  return view;
}

// What the Skilling view loads, by name, and the state the skill of it is open with. The grid is on
// screen while the state opens no skill.
const LOW = { bank: 'skiller-low', levels: { mining: 45, attack: 30 } };
const UNKNOWN = { bank: null };
const SKILLING_SAMPLES = {
  noAccount: [{}, () => skillingData({ list: null })],
  grid: [{}, () => skillingData()],
  // A bank never synced, one older than a day with data that has not arrived, and no equipment data.
  gridUnknown: [{}, () => skillingData({ list: skillsViewFor(UNKNOWN) })],
  gridOld: [{}, () => skillingData({ list: skillsViewFor({}, { bank: { known: true, source: 'exporter', at: NOW - 2 * DAY }, missing: ['item-index', 'gear-tables'] }) })],
  gridEmpty: [{}, () => skillingData({ list: skillsViewFor({}, { skills: [], missing: ['equipment'] }) })],
  // The general setup, with a level that completes a step and an outfit that may be in the house.
  mining: [{ skill: 'mining' }, () => skillingData({
    skill: skillViewFor('mining', {}, { goal: reason('SKILL_GOAL', { skill: 'Mining', level: 75, goal: 'Song of the Elves', more: 1 }) }), setup: skillingSetupViewFor('mining'),
  })],
  miningWiki: [{ skill: 'mining' }, () => skillingData({ skill: skillViewFor('mining'), setup: skillingSetupViewFor('mining', { mode: 'recommended' }) })],
  // Two places the account cannot go to yet, and the next pickaxe.
  miningLow: [{ skill: 'mining' }, () => skillingData({ list: skillsViewFor(LOW), skill: skillViewFor('mining', LOW), setup: skillingSetupViewFor('mining', LOW) })],
  miningUnknown: [{ skill: 'mining' }, () => skillingData({ list: skillsViewFor(UNKNOWN), skill: skillViewFor('mining', UNKNOWN), setup: skillingSetupViewFor('mining', UNKNOWN) })],
  // A place, one with two gear tables, one that is locked, and a boss without a gear table.
  stars: [{ skill: 'mining', place: 'skilling:shooting-stars' }, () => skillingData({ skill: skillViewFor('mining'), setup: withSecondInventory(skillingSetupViewFor('Shooting Stars')) })],
  volcanic: [{ skill: 'mining', place: 'skilling:volcanic-mine' }, () => skillingData({ skill: skillViewFor('mining'), setup: skillingSetupViewFor('Volcanic Mine') })],
  volcanicLocked: [{ skill: 'mining', place: 'skilling:volcanic-mine' }, () => skillingData({ list: skillsViewFor(LOW), skill: skillViewFor('mining', LOW), setup: skillingSetupViewFor('Volcanic Mine', LOW) })],
  noTable: [{ skill: 'mining', place: 'skilling:blast-mine' }, () => {
    const skill = skillViewFor('mining');
    Object.assign(skill.choices.find((choice) => choice.activityId === 'skilling:blast-mine'), { state: 'noTable', note: reason('SKILL_NO_TABLE', { place: 'Blast mine', skill: 'Mining' }) });
    return skillingData({ skill });
  }],
  // The altar in the Wilderness: its setup picked for risk, with the switch and its rules.
  altar: [{ skill: 'prayer', place: 'skilling:chaos-temple' }, () => skillingData({ skill: skillViewFor('prayer'), setup: skillingSetupViewFor('Pay-to-play Prayer training') })],
  skillFailed: [{ skill: 'mining' }, () => skillingData({ skillFailed: true })],
  setupFailed: [{ skill: 'mining' }, () => skillingData({ skill: skillViewFor('mining'), setupFailed: true })],
  hostile: [{ skill: 'mining' }, hostileSkill],
};

export const SKILLING_KINDS = Object.freeze(Object.keys(SKILLING_SAMPLES));
const skillingSampleOf = (kind) => {
  if (!Object.hasOwn(SKILLING_SAMPLES, kind)) throw new Error(`no Skilling sample "${kind}"; the samples are ${SKILLING_KINDS.join(', ')}`);
  return SKILLING_SAMPLES[kind];
};

// → what the Skilling view's load() resolves to for one of SKILLING_KINDS. A new object on every call.
export const skillingSample = (kind) => skillingSampleOf(kind)[1]();
// → the fields of the view state that sample is shown with: { skill, place } or none.
export const skillingState = (kind) => ({ ...skillingSampleOf(kind)[0] });

// === The Upgrades view, built from the fixtures ===

// The cash of a fixture bank as the app reads it. The fixture banks hold their coins under id 617, which the
// app does not count as cash (the dry run of Upgrades turns it into 995), so the cash is given here.
const UPGRADE_CASH = { early: 350_000, mid: 12_000_000, late: 900_000_000 };
const builtUpgrades = new Map();

// → UpgradesView, as upgrades() of engines.js answers it, for the "Test Main" of the goal fixtures with one
// of the fixture banks (null: a bank never synced). mode: the account's mode. gp: its cash, null where it is
// not known. places: false where the gear tables have not arrived, so no place has a table. missing: what
// the view names as not downloaded. Built once for each set of options, as the engines build it: the bosses
// open to the account and the wiki's general Slayer setup, the shipped wear table and the milestones.
async function makeUpgrades({ bank, mode, gp, places: withPlaces, missing }) {
  const base = bank === null ? fixtureAccount({ skills: skills() }) : goalAccount(bank, 'full');
  const account = { ...base, id: ACCOUNT_ID, mode };
  const ctx = fx.contextFor(account);
  const bosses = bank === null || !withPlaces ? [] : fx.catalogue().bosses.filter((entry) => entry.activity !== null).map((entry) => {
    const call = fx.readinessCall(entry, account);
    const summaries = summariseVariants(ctx, call);
    return { entry, state: buildReadiness(entry, ctx, call, summaries).state, call, summaries };
  });
  const hellhounds = fx.slayerCatalogue().entry('Hellhounds').activity;
  const slayerCall = fx.callFor(hellhounds, null);
  const places = bosses.length === 0 ? [] : placesOf(bosses, { call: slayerCall, summaries: summariseVariants(ctx, slayerCall) });
  const model = await buildUpgrades({ ctx, places, wear: fx.tables().wearRequirements, milestones: progressCatalogue().milestones, gp });
  const { bankKnown, bankAt, bankSource } = ctx.ownership;
  return { accountId: ACCOUNT_ID, bank: { known: bankKnown, at: bankAt, source: bankSource }, missing, pricesAt: NOW - 3 * MINUTE, places: places.length, ...model };
}

export async function upgradesViewFor({ bank = 'early', mode = 'main', gp = UPGRADE_CASH[bank] ?? null, places = true, missing = [] } = {}, overrides = {}) {
  const options = { bank, mode, gp, places, missing };
  const key = JSON.stringify(options);
  if (!builtUpgrades.has(key)) builtUpgrades.set(key, makeUpgrades(options));
  return { ...structuredClone(await builtUpgrades.get(key)), ...overrides };
}

// An entry with HOSTILE wherever text from the wiki reaches the view: the name, the picture, the boss and
// the setup of a place, and what it wears now.
async function hostileUpgrades() {
  const view = await upgradesViewFor();
  const entry = view.groups[0].entries[0];
  Object.assign(entry, { name: HOSTILE, image: HOSTILE });
  Object.assign(entry.at[0], { name: HOSTILE, setup: HOSTILE, current: { id: 1, name: HOSTILE } });
  entry.at[0].reason = reason('UPGRADE_AT', { boss: HOSTILE, setup: HOSTILE, row: 1, current: HOSTILE, was: 2 });
  return view;
}

// What the Upgrades view loads, by name. Each is built by the modules of src/shared as the engines build it.
const UPGRADES_SAMPLES = {
  noAccount: async () => ({ upgrades: null }),
  noBank: async () => ({ upgrades: await upgradesViewFor({ bank: null }) }),
  // An early bank: what it can buy, what is worth saving for in every band, and what to earn.
  list: async () => ({ upgrades: await upgradesViewFor() }),
  // A bank of more than a day, and wiki data that has not arrived yet.
  listOld: async () => ({ upgrades: await upgradesViewFor({}, { bank: { known: true, source: 'exporter', at: NOW - 2 * DAY }, missing: ['item-index'] }) }),
  // A mid bank, with more in each group than it shows at first.
  many: async () => ({ upgrades: await upgradesViewFor({ bank: 'mid' }) }),
  late: async () => ({ upgrades: await upgradesViewFor({ bank: 'late' }) }),
  // Cash that is not known: one list, with prices.
  noCash: async () => ({ upgrades: await upgradesViewFor({ gp: null }) }),
  ironman: async () => ({ upgrades: await upgradesViewFor({ mode: 'ironman' }) }),
  // Nothing above the gear of the bank, and no gear tables to look in.
  nothing: async () => ({ upgrades: await upgradesViewFor({ bank: 'late' }, { groups: [], hidden: null, none: reason('UPGRADE_NONE') }) }),
  noTables: async () => ({ upgrades: await upgradesViewFor({ places: false, missing: ['gear-tables', 'equipment'] }) }),
  hostile: async () => ({ upgrades: await hostileUpgrades() }),
};

export const UPGRADES_KINDS = Object.freeze(Object.keys(UPGRADES_SAMPLES));

// → what the Upgrades view's load() resolves to for one of UPGRADES_KINDS. A new object on every call.
export function upgradesSample(kind) {
  if (!Object.hasOwn(UPGRADES_SAMPLES, kind)) throw new Error(`no Upgrades sample "${kind}"; the samples are ${UPGRADES_KINDS.join(', ')}`);
  return UPGRADES_SAMPLES[kind]();
}

// === Getting there ===
// The TravelViews (plan 5.6) are written by hand: no one place of the travel fixtures has ways of
// every status, and the card draws what a view holds and works nothing out. Every sentence is a
// reason of the catalogue, so a sample says what the app would say. The places, the wiki's words
// and the marks are invented ("Test Dungeon", "Test Cave"); Taverley Dungeon is a place name of the
// wiki, as a Konar area is. gettingThere.test.js also draws a view built from the fixtures.

// When the wiki page of a route was read.
export const TRAVEL_READ = NOW - 2 * DAY;
const NO_FACTS = Object.freeze({ amount: null, multicombat: null, cannon: null, safespot: null });
const wikiWords = (text) => reason('ROUTE_WIKI', { text });
// The mark of the partial quest of the fairy rings, and the words its "I have this" names it by.
const FAIRYTALE = 'Fairytale II - Cure a Queen (partial completion)';
const FAIRYTALE_MARK = 'travel:partial:fairytale-ii-cure-a-queen';

const travelMethod = (fields) => ({ code: null, status: 'met', connector: false, lines: [], missing: [], unlocks: [], ...fields });
const travelWay = (index, status, text, steps, fields = {}) => ({
  index, heading: null, status, text: wikiWords(text), condition: null, reasons: [], steps: steps.map((methods) => ({ methods })), ...fields,
});

// The ways of a place, keyed by its place key (the house's portal is kept per place, D12), in the
// wiki's order: 0 a portal of the house, which the sync cannot see (not known, with "I have
// this"); 1 the Test ring or the Test Teleport, then the fairy ring BKR, whose quest the player
// marked (open, and the suggestion: the first open way, after one that is not known); 2 a scroll
// of redirection, whose row is not validated (not checked); 3 the Test transport system behind a
// quest (locked); 4 the Test Ancient Teleport (open, after the suggestion).
function travelRoute(key, place) {
  const portal = `travel:poh:portal@${key}`;
  const portalText = `A portal to ${place} in your player-owned house`;
  return {
    source: { page: place, section: 'Transportation', checkedAt: TRAVEL_READ },
    intro: wikiWords(`The entrance to ${place} is north of Test Town.`),
    notes: [wikiWords('All of these ways end at the ladder down.')],
    suggested: travelWay(1, 'met', 'Teleport with the Test ring or cast Test Teleport, then use the fairy ring BKR (fastest method).', [
      [
        travelMethod({ id: 'item:test ring', name: 'Test ring', kind: 'item', lines: [reason('KIT_ITEM', { item: 'Test ring', found: true })] }),
        travelMethod({ id: 'spell:test teleport', name: 'Test Teleport', kind: 'spell', status: 'unmet', lines: [reason('REQ_MISSING', { text: 'Magic 60', have: 45 })], missing: [{ t: 'skill', skill: 'magic', level: 60 }] }),
      ],
      [
        travelMethod({
          id: 'system:fairy ring', name: 'Fairy ring', kind: 'system', code: 'BKR',
          lines: [reason('ROUTE_MARKED', { text: FAIRYTALE })],
          unlocks: [{ id: FAIRYTALE_MARK, text: FAIRYTALE, have: true }],
        }),
      ],
    ]),
    suggestReason: reason('ROUTE_SUGGESTED', { before: 1 }),
    others: [
      travelWay(0, 'unknown', 'A portal in a player-owned house leads to the entrance.', [[
        travelMethod({
          id: 'poh:portal', name: 'Portal', kind: 'poh', status: 'unknown',
          lines: [reason('REQ_UNKNOWN', { text: portalText })],
          missing: [{ t: 'unlock', id: portal, text: portalText }],
          unlocks: [{ id: portal, text: portalText, have: null }],
        }),
      ]]),
      travelWay(2, 'notChecked', 'Use a scroll of redirection on a teleport tablet.', [[
        travelMethod({ id: 'item:scroll of redirection', name: 'Scroll of redirection', kind: 'item', status: 'notChecked' }),
      ]], { reasons: [reason('ROUTE_NOT_VALIDATED', { method: 'Scroll of redirection' })] }),
      travelWay(4, 'met', 'Cast Test Ancient Teleport and walk south.', [[
        travelMethod({ id: 'spell:test ancient teleport', name: 'Test Ancient Teleport', kind: 'spell', lines: [reason('ROUTE_RUNES')] }),
      ]]),
    ],
    locked: [
      travelWay(3, 'unmet', 'After the completion of Test Quest, ride the Test transport system to the dungeon.', [[
        travelMethod({ id: 'system:test transport system', name: 'Test transport system', kind: 'system', status: 'unmet', lines: [reason('REQ_MISSING', { text: 'Test Quest' })], missing: [{ t: 'quest', quest: 'Test Quest' }] }),
      ]], { condition: reason('REQ_MISSING', { text: 'Test Quest' }) }),
    ],
    lockedReason: reason('ROUTE_LOCKED', { n: 1 }),
    empty: null,
  };
}

// A place as a PlaceView holds it; route: its RouteView, or null while travel-pages has not arrived.
const travelPlace = (key, page, fields = {}) => ({
  key, page, label: page, wikiUrl: page === null ? null : wikiUrl(page), facts: { ...NO_FACTS }, access: [], notes: [], route: travelRoute(key, page), ...fields,
});
const emptyRouteOf = (code, params) => ({ source: null, intro: null, notes: [], suggested: null, suggestReason: null, others: [], locked: [], lockedReason: null, empty: reason(code, params) });

// The places of the Blue dragons task: Taverley Dungeon for the whole task, with the facts of its
// row and an access note GearScape does not read; Test Cave for the baby blue dragons, without a
// page GearScape reads; Test Tower, whose quest the account has not done.
const taverley = () => travelPlace('taverley-dungeon', 'Taverley Dungeon', {
  facts: { amount: '12', multicombat: true, cannon: false, safespot: true },
  notes: [reason('PLACE_NOTE', { text: 'Requires level 70 Agility for a shortcut or a dusty key.' })],
});
const testCave = () => travelPlace('test-cave', 'Test Cave', { facts: { ...NO_FACTS, amount: '4 Baby blue dragons' }, route: emptyRouteOf('ROUTE_NO_PAGE', { place: 'Test Cave' }) });
const testTower = () => travelPlace('test-tower', 'Test Tower', { access: [reason('REQ_MISSING', { text: 'The Fremennik Exiles' })] });

const TRAVEL_SAMPLES = {
  // A boss with one place, whose ways reach every status.
  boss: () => ({ groups: [{ monster: null, label: null, places: [travelPlace('test-dungeon', 'Test Dungeon')] }] }),
  // A task whose places are grouped by monster, with a place that needs an unlock.
  grouped: () => ({
    groups: [
      { monster: null, label: null, places: [taverley()] },
      { monster: 'Baby blue dragon', label: 'Baby blue dragon', places: [testCave()] },
    ],
    lockedPlaces: [testTower()],
    lockedReason: reason('PLACE_LOCKED', { n: 1 }),
  }),
  // Konar gave the task to Taverley Dungeon: the place alone, the task's other places behind a fold.
  konar: () => ({
    notes: [reason('PLACE_ASSIGNED', { area: 'Taverley Dungeon', master: 'Konar quo Maten' })],
    groups: [{ monster: null, label: null, places: [taverley()] }],
    elsewhere: { places: [testCave(), travelPlace('test-dungeon', 'Test Dungeon')], reason: reason('PLACE_ELSEWHERE', { n: 2, area: 'Taverley Dungeon' }) },
  }),
  // The travel pages have not arrived: the place has no route yet, and the view names the dataset.
  missing: () => ({ groups: [{ monster: null, label: null, places: [{ ...taverley(), route: null }] }], missing: ['travel-pages'] }),
  // A monster picked for the task that the wiki lists no place of its own for.
  picked: () => ({
    monster: 'Baby blue dragon',
    notes: [reason('PLACE_TASK_WIDE', { monster: 'Baby blue dragon' })],
    groups: [{ monster: null, label: null, places: [taverley()] }],
  }),
  // The pages GearScape reads name no place.
  none: () => ({ notes: [reason('PLACE_NONE', { subject: 'Blue Dragons' })] }),
};
export const TRAVEL_KINDS = Object.freeze(Object.keys(TRAVEL_SAMPLES));

// → TravelView: what the main process answers on travel.get for the sample account, one of
// TRAVEL_KINDS. id: the activity it was asked for ('boss:vorkath', 'slayer:blue dragons'); name: the
// subject's name. A new object on every call.
export function travelSample(kind, { id = 'boss:vorkath', name = null, accountId = ACCOUNT_ID } = {}) {
  if (!Object.hasOwn(TRAVEL_SAMPLES, kind)) throw new Error(`no travel sample "${kind}"; the samples are ${TRAVEL_KINDS.join(', ')}`);
  const { monster = null, ...fields } = TRAVEL_SAMPLES[kind]();
  const kindOf = id.startsWith('boss:') ? 'boss' : 'task';
  return {
    accountId,
    subject: { kind: kindOf, id, name: name ?? (kindOf === 'boss' ? 'Vorkath' : 'Blue Dragons'), monster },
    notes: [],
    groups: [],
    elsewhere: null,
    lockedPlaces: [],
    lockedReason: null,
    missing: [],
    ...fields,
  };
}

// === Next steps ===
// The NextStepsViews and GoalDetails (plan 5.7, 5.9) are built from the progress fixtures with the
// same shared modules the main process uses (test/shared/progress/goalData.js): the goals of "Test
// Main" with the bank `mid`, ranked, each page made by goalPanel(), and the view put together as
// nextStepsView() of engines.js does. They carry the id of the other samples' account, so a page's
// setup and Getting there (the samples above) are drawn for it; a boss's row says whether it has a
// setup as the boss list's samples do.

// The SlayerView the steps are ranked with, whose task is pinned: the Blue dragons task of the
// Dashboard's sample.
const nextTask = () => slayerViewFor('Blue Dragons', { name: 'Blue dragons' });

// The forms of an account the samples are built for: the exporter's sections (full), the hiscores
// and Quest Helper alone (noExporter: no quests, diaries or Combat Achievements), and full with the
// chompy line of the Western Provinces marked by hand ("Undo").
const CHOMPY_MARK = 'progress:manual:reach-30-chompy-or-jubbly-bird-kills';
// And `hand`: without the exporter, with twelve quests set finished by hand, Kourend & Kebos Easy and
// the Easy tier of the Combat Achievements marked "I have this" (Quests & Diaries).
export const HAND_QUESTS = Object.freeze([
  "Cook's Assistant", 'Romeo & Juliet', 'Demon Slayer', 'Shield of Arrav', 'The Restless Ghost', 'Ernest the Chicken',
  "Doric's Quest", "Black Knights' Fortress", 'Goblin Diplomacy', "Pirate's Treasure", 'Dragon Slayer I', 'Druidic Ritual',
]);
export const HAND_MARKS = Object.freeze({ diary: 'progress:diary:kourend-and-kebos:easy', ca: 'progress:ca:easy' });
function progressAccount(form) {
  if (form === 'marked') return goalAccount('mid', 'full', { manual: { unlocks: { [CHOMPY_MARK]: true } } });
  if (form === 'hand') {
    return goalAccount('mid', 'manual', {
      manual: { quests: Object.fromEntries(HAND_QUESTS.map((name) => [name, 'FINISHED'])), unlocks: { [HAND_MARKS.diary]: true, [HAND_MARKS.ca]: true } },
    });
  }
  return goalAccount('mid', form);
}

// → { account, goals, ranked, task } of a form, with the pinned task or without (task false); built
// once and never handed out as it is (the views and pages made of it are copies).
const progressBuilt = new Map();
function progressOf(form, task = true) {
  const key = JSON.stringify([form, task]);
  if (!progressBuilt.has(key)) {
    const account = progressAccount(form);
    const slayerTask = task ? nextTask() : null;
    const goals = goalsFor(account, { task: slayerTask });
    progressBuilt.set(key, { account, goals, ranked: rankGoals(goals), task: slayerTask });
  }
  return progressBuilt.get(key);
}

const TRIMMED = 12;

// → NextStepsView: what progress.next() answers for the sample account in a form.
//   task     false: no Slayer task is pinned
//   missing  the datasets the view names as not downloaded
//   empty    no step stands in any group (GOAL_NONE)
//   trim     true: each group holds its first twelve steps only (those of the first ten among them),
//            or a number: that many; a view as small as a test of it needs, which renders faster
export function nextStepsView({ form = 'full', task = true, missing = [], empty = false, trim = false } = {}) {
  const { account, ranked } = progressOf(form, task);
  const kept = trim === true ? TRIMMED : Number.isInteger(trim) ? trim : Infinity;
  const groups = GROUPS.map((id) => ({ id, goals: empty ? [] : ranked.groups[id].slice(0, kept) }));
  const has = (name) => account.sections[name]?.value !== undefined && account.sections[name]?.value !== null;
  const nothing = empty && !task;
  return structuredClone({
    accountId: ACCOUNT_ID,
    pinned: task ? ranked.pinned : null,
    groups,
    top: empty ? [] : ranked.top,
    order: reason('GOAL_ORDER'),
    notes: [
      ...(has('quests') ? [] : [reason('QUEST_STATES_UNKNOWN')]),
      ...(has('diaries') ? [] : [reason('DIARY_UNKNOWN')]),
      ...(has('ca') ? [] : [reason('CA_UNKNOWN')]),
      ...(nothing ? [reason('GOAL_NONE')] : []),
    ],
    sources: Object.fromEntries(['quests', 'diaries', 'ca'].map((name) => [name, has(name) ? { source: account.sections[name].source, at: SYNCED } : null])),
    counts: Object.fromEntries(groups.map(({ id, goals }) => [id, goals.length])),
    missing,
  });
}

// Whether the boss list's samples have a setup for a boss, which the rows of the progress fixtures
// do not say (the engines' rows do).
const hasSetupOf = (key) => [...bossList().rows, ...wildernessBossList().rows].some((row) => row.key === key && row.hasSetup === true);

// → GoalDetail: what progress.goal(goalId) answers for the sample account in a form.
export function goalDetail(goalId, { form = 'full' } = {}) {
  return once(JSON.stringify(['goal', goalId, form]), () => {
    const { account, goals, ranked, task } = progressOf(form);
    const listed = [ranked.pinned, ...GROUPS.flatMap((id) => ranked.groups[id])].filter(Boolean);
    const goal = listed.find((row) => row.id === goalId) ?? goals.find((row) => row.id === goalId);
    if (!goal) throw new Error(`the sample account has no step "${goalId}"`);
    const panel = goalPanel(goal, progressCatalogue(), panelCtx(account, { goals, task }));
    const boss = panel.kind === 'bossLearn' || panel.kind === 'bossFarm';
    return { accountId: ACCOUNT_ID, goal, panel: boss ? { ...panel, row: { ...panel.row, hasSetup: hasSetupOf(panel.row?.key) } } : panel };
  });
}

// The steps of the samples' pages, by the kind of their panel.
export const NEXT_GOALS = Object.freeze({
  quest: 'quest:desert-treasure-ii-the-fallen-empire',
  diary: 'diary:kourend-and-kebos:easy',
  marked: 'diary:western-provinces:easy',
  ca: 'ca:hard',
  unlock: 'unlock:infernal-cape',
  priced: 'unlock:black-mask',
  skill: 'skill:agility',
  boss: 'learn:vorkath',
  zulrah: 'learn:zulrah',
  vetion: 'learn:vetion',
  slayer: 'slayer:current',
});

// What the Next steps view's load() resolves to.
// The list keeps 25 steps of each group (Show more of every group is on screen), the list without the
// exporter 50 (its first marks stand past its first forty quests).
const nextData = (fields = {}) => ({ next: nextStepsView({ trim: 25 }), account: accountAnswer(), detail: null, detailFailed: false, ...fields });
const pageData = (goalId, fields = {}, form = 'full') => nextData({ next: nextStepsView({ form, trim: true }), detail: goalDetail(goalId, { form }), ...fields });

// The Bosses view's sample of Vorkath with a second inventory, so the tabs of the panel are on screen.
function vorkathWithTwoInventories() {
  const setup = setupView('bank');
  const second = structuredClone(setup.result.inventories[0]);
  second.label = 'With a cannon';
  setup.result.inventories.push(second);
  return setup;
}

// What the Next steps view loads, by name.
const NEXT_SAMPLES = {
  // The list: the exporter's account on a Blue dragons task; without the exporter (every quest under
  // "State not known", with its select, and the marks of the diary tiers and milestones); wiki data
  // missing, and sections older than a day; nothing to suggest; a page that could not be loaded.
  list: () => nextData(),
  noExporter: () => nextData({ next: nextStepsView({ form: 'noExporter', task: false, trim: 50 }) }),
  missing: () => nextData({
    next: nextStepsView({ missing: ['progress-pages', 'quest-list'], trim: true }),
    account: accountAnswer(fullAccount({ sections: { ...fullAccount().sections, quests: section({}, 'exporter', 2 * DAY), skills: section(skills(), 'exporter', 3 * DAY) } })),
  }),
  empty: () => nextData({ next: nextStepsView({ task: false, empty: true }) }),
  detailFailed: () => nextData({ next: nextStepsView({ trim: true }), detailFailed: true }),
  // A page of each kind.
  quest: () => pageData(NEXT_GOALS.quest),
  diary: () => pageData(NEXT_GOALS.diary),
  marked: () => pageData(NEXT_GOALS.marked, {}, 'marked'),
  ca: () => pageData(NEXT_GOALS.ca),
  unlock: () => pageData(NEXT_GOALS.unlock),
  priced: () => pageData(NEXT_GOALS.priced),
  skill: () => pageData(NEXT_GOALS.skill),
  // A boss to learn: Vorkath with its setup and Getting there, with two inventories, and with both
  // calls failed; Zulrah, whose tables list a task-only item (the on-task switch); Vet'ion, a boss of
  // the Wilderness, picked for risk.
  boss: () => pageData(NEXT_GOALS.boss, { setup: setupView('bank'), setupFailed: false, travel: travelSample('boss'), travelFailed: false }),
  bossTabs: () => pageData(NEXT_GOALS.boss, { setup: vorkathWithTwoInventories(), setupFailed: false, travel: travelSample('boss'), travelFailed: false }),
  bossFailed: () => pageData(NEXT_GOALS.boss, { setup: null, setupFailed: true, travel: null, travelFailed: true }),
  // Vorkath with the late bank, on its tab "Ranged · Void Knight": the page draws the panel of the
  // Bosses view, its set tabs under "More setups" (the set alternative plan, 5.6).
  bossSetTab: () => pageData(NEXT_GOALS.boss, { setup: setupView('setTab'), setupFailed: false, travel: travelSample('boss'), travelFailed: false }),
  zulrah: () => pageData(NEXT_GOALS.zulrah, { setup: setupViewFor('zulrah'), setupFailed: false }),
  vetion: () => pageData(NEXT_GOALS.vetion, { setup: wildernessSetupViewFor('vetion'), setupFailed: false }),
  // The Slayer task: the setup the Slayer view shows and its Getting there.
  slayer: () => pageData(NEXT_GOALS.slayer, {
    setup: slayerSetupViewFor('Blue Dragons'),
    setupFailed: false,
    travel: travelSample('grouped', { id: 'slayer:blue dragons' }),
    travelFailed: false,
  }),
};

export const NEXT_KINDS = Object.freeze(Object.keys(NEXT_SAMPLES));

// → what the Next steps view's load() resolves to, for one of NEXT_KINDS. A new object on every call.
export function nextSample(kind) {
  if (!Object.hasOwn(NEXT_SAMPLES, kind)) throw new Error(`no Next steps sample "${kind}"; the samples are ${NEXT_KINDS.join(', ')}`);
  return structuredClone(NEXT_SAMPLES[kind]());
}

// The focus plans (Focus V1, task 11) that ride along on data.focus (api.progress.focus()): a boss
// being worked on, with a boss step, a setup step and a skill step to do and an unknown to answer,
// its optional upgrade line the Premium note; and a boss that is prepared, which says so and offers a
// new focus and a way to its setup. Every sentence is a reason of the catalogue; the ids are the
// sample account's. These exercise the focus section's rows, controls and links.
const FOCUS_PLANS = () => [
  {
    target: { kind: 'boss', key: 'vorkath' },
    title: 'Vorkath',
    state: 'needs-input',
    freshness: { bank: { source: 'exporter', at: SYNCED }, equipment: null, inventory: null },
    doNext: [
      { id: 'boss:vorkath', kind: 'boss', bossKey: 'vorkath', reason: reason('FOCUS_REVIEW_SETUP') },
      { id: 'focus:setup', kind: 'setup', bossKey: 'vorkath', reason: reason('FOCUS_SETUP_COVERAGE', { filled: 2, listed: 5 }) },
      { id: 'skill:agility', kind: 'skill', skill: 'agility', reason: reason('FOCUS_REVIEW_SETUP') },
    ],
    needsInput: [{ id: 'boss:vorkath', kind: 'boss', bossKey: 'vorkath', reason: reason('FOCUS_REVIEW_SETUP') }],
    optional: { premium: false, note: reason('FOCUS_OPTIONAL_PREMIUM') },
  },
  {
    target: { kind: 'boss', key: 'vorkath' },
    title: 'Vorkath',
    state: 'prepared',
    freshness: { bank: null, equipment: null, inventory: null },
    doNext: [],
    needsInput: [],
    optional: null,
  },
];

// → Next steps data for the renderer tests with a focus plan riding along, each over the list of the
// sample account. A new object on every call.
export function nextFocusSamples() {
  return FOCUS_PLANS().map((focus) => ({ ...nextSample('list'), focus }));
}

// === Quests & Diaries ===
// The three tabs' views (plan 5.7) are built from the progress fixtures as the engines build them
// (questsView, diariesView and combatView of src/shared/progress), for the sample account in a form
// of the Next steps samples, under the id of the other samples' account.

// → QuestsView, DiariesView or CombatView of a form: what progress.quests(), progress.diaries() and
// progress.combat() answer. missing: the datasets the view names as not downloaded.
export function questsTabView({ form = 'full', missing = [] } = {}) {
  return once(JSON.stringify(['quests tab', form, missing]), () => {
    const { account, goals } = progressOf(form);
    return { ...questsView({ account, catalogue: progressCatalogue(), goals }), accountId: ACCOUNT_ID, missing };
  });
}

export function diariesTabView({ form = 'full', missing = [] } = {}) {
  return once(JSON.stringify(['diaries tab', form, missing]), () => {
    const { account, goals, ranked } = progressOf(form);
    const view = diariesView({ account, catalogue: progressCatalogue(), goals, ranked, reqCtx: goalCtx(account), transports: transports() });
    return { ...view, accountId: ACCOUNT_ID, missing };
  });
}

// trim: the groups kept (91 bosses and monsters in the fixtures), and the open tasks at ready bosses
// kept (351 for the bank mid): a view as small as a test of it needs, which renders faster. The first
// twelve groups hold bosses with a setup (Abyssal Sire), monsters without one (Aberrant Spectre) and
// ready bosses (Amoxliatl, Barrows Chests).
// groups: the first of the bosses ready or in caution, then the first of the others (the groups stand
// in that order since the review of the built work, finding 11).
const CA_TRIM = { groups: 8, others: 4, ready: 25 };
const steady = (group) => ['ready', 'caution'].includes(group.state);
export function combatTabView({ form = 'full', missing = [], trim = true } = {}) {
  return once(JSON.stringify(['combat tab', form, missing, trim]), () => {
    const { account } = progressOf(form);
    const view = combatView({ account, catalogue: progressCatalogue(), rows: bossRowsFor(account) });
    return {
      ...view,
      accountId: ACCOUNT_ID,
      groups: trim ? [...view.groups.filter(steady).slice(0, CA_TRIM.groups), ...view.groups.filter((group) => !steady(group)).slice(0, CA_TRIM.others)] : view.groups,
      ready: trim ? view.ready.slice(0, CA_TRIM.ready) : view.ready,
      missing,
    };
  });
}

// The pages the samples open: a quest with items, enemies and a boss among them, a quest set by hand,
// a diary tier.
export const QUEST_PAGES = Object.freeze({
  quest: 'quest:desert-treasure-ii-the-fallen-empire',
  hand: 'quest:cook-s-assistant',
  tier: 'diary:kourend-and-kebos:easy',
});

// What the view's load() resolves to: the tab, its view, what account.get() answered (the age of the
// sections), and the page open on it.
const tabData = (tab, view, detail = null, fields = {}) => ({ tab, view, account: accountAnswer(), detail, detailFailed: false, ...fields });
// The sample account with its quests and its Combat Achievements synced two and three days ago.
const staleAccount = () => accountAnswer(fullAccount({ sections: { ...fullAccount().sections, quests: section({}, 'exporter', 2 * DAY), ca: section({}, 'exporter', 3 * DAY) } }));

const QUESTS_SAMPLES = {
  // Quests: the exporter's states; without the exporter (every quest with its select); twelve set by
  // hand ("at least"); wiki data missing; a page of a quest, one of a quest set by hand; a page that
  // could not be loaded.
  quests: () => tabData('quests', questsTabView()),
  questsNoExporter: () => tabData('quests', questsTabView({ form: 'noExporter' })),
  questsHand: () => tabData('quests', questsTabView({ form: 'hand' })),
  questsMissing: () => tabData('quests', questsTabView({ missing: ['quest-list'] }), null, { account: staleAccount() }),
  questPage: () => tabData('quests', questsTabView(), goalDetail(QUEST_PAGES.quest)),
  handPage: () => tabData('quests', questsTabView({ form: 'hand' }), goalDetail(QUEST_PAGES.hand, { form: 'hand' })),
  questFailed: () => tabData('quests', questsTabView(), null, { detailFailed: true }),
  // Achievement Diaries: the exporter's tiers with the closest; without the exporter (every tier with
  // "I have this"); a tier marked; the page of a tier.
  diaries: () => tabData('diaries', diariesTabView()),
  diariesNoExporter: () => tabData('diaries', diariesTabView({ form: 'noExporter', missing: ['progress-pages'] })),
  diariesHand: () => tabData('diaries', diariesTabView({ form: 'hand' })),
  tierPage: () => tabData('diaries', diariesTabView(), goalDetail(QUEST_PAGES.tier)),
  // Combat Achievements: with the task list; tiers only; without the exporter (a tier marked).
  combat: () => tabData('combat', combatTabView()),
  combatTiersOnly: () => tabData('combat', combatTabView({ form: 'tiersOnly' })),
  combatHand: () => tabData('combat', combatTabView({ form: 'hand', missing: ['combat-achievements'] }), null, { account: staleAccount() }),
};

export const QUESTS_KINDS = Object.freeze(Object.keys(QUESTS_SAMPLES));

// → what the Quests & Diaries view's load() resolves to, for one of QUESTS_KINDS. A new object on
// every call.
export function questsSample(kind) {
  if (!Object.hasOwn(QUESTS_SAMPLES, kind)) throw new Error(`no Quests & Diaries sample "${kind}"; the samples are ${QUESTS_KINDS.join(', ')}`);
  return structuredClone(QUESTS_SAMPLES[kind]());
}

// === The Dashboard ===

// → what the Dashboard's load() resolves to, { account, slayer, list, slayerFailed, listFailed,
// next, nextFailed }: the sample account (combat 103, total 1,591) on a Blue dragons task, with the
// boss list of bossList(), whose 16 ready bosses are all without a setup, and its next steps. All
// four are of one account.
export function dashboardData(overrides = {}) {
  return {
    account: accountAnswer(),
    slayer: slayerViewFor('Blue Dragons', { name: 'Blue dragons' }),
    list: bossList(),
    slayerFailed: false,
    listFailed: false,
    next: nextStepsView({ trim: true }),
    nextFailed: false,
    sync: syncState(),
    datasets: datasets(),
    settings: appSettings(),
    ...overrides,
  };
}

// === The Playstyle advisor view ===
// Its render data is { view: PlaystyleView | null }; a fresh install has no account (view: null).
// These cover the cold start, a full board with every lane plus a snoozed and an already-doing boss,
// stated preferences, and an account whose data has nothing to suggest yet.
const psRec = (key, name, over = {}) => ({
  key,
  name,
  image: null,
  tier: 't1',
  state: 'ready',
  wilderness: false,
  onTask: false,
  favourite: false,
  score: 100,
  decision: null,
  why: [{ register: 'fact', text: 'Your gear and stats cover the usual setup.' }],
  ...over,
});
const PS_FACT = { register: 'fact', text: 'Your gear and stats cover the usual setup.' };
const PS_YOU = { register: 'you', text: 'You told me you prefer magic.' };
const PS_GUESS = { register: 'guess', text: 'Usually fought with magic.' };

export function playstyleSamples() {
  const empty = { ready: [], almost: [], discovery: [], snoozed: [] };
  const counts = { ready: 0, almost: 0, discovery: 0, snoozed: 0, doing: 0, suppressed: 0 };
  const base = { accountId: 'playstyle-sample', preferences: {}, cold: false, lanes: empty, doing: [], counts };
  return [
    // Cold start: the welcome and one ready card to answer.
    { view: { ...base, cold: true, lanes: { ...empty, ready: [psRec('zulrah', 'Zulrah', { why: [PS_FACT, PS_YOU, PS_GUESS] })] }, counts: { ...counts, ready: 1 } } },
    // A full board: every lane, a snoozed boss and an already-doing one, with stated preferences.
    {
      view: {
        ...base,
        preferences: { style: 'magic', social: 'solo', length: 'short', rewards: ['pet', 'uniques'], avoidWilderness: true },
        lanes: {
          ready: [
            psRec('zulrah', 'Zulrah', { favourite: true, onTask: true, why: [PS_FACT, PS_YOU, PS_GUESS] }),
            // A Planned card: its latest decision is an accept, so it shows the Planned badge and the
            // accept button becomes its undo (ps-unplan).
            psRec('alchemical-hydra', 'Alchemical Hydra', { decision: { action: 'accept' } }),
          ],
          almost: [psRec('vorkath', 'Vorkath', { state: 'caution' })],
          discovery: [psRec('kraken', 'Kraken', { state: 'unknown', tier: 't2' })],
          snoozed: [psRec('theatre-of-blood', 'Theatre of Blood', { decision: { action: 'postpone' }, why: [{ register: 'you', text: 'You set this aside earlier.' }] })],
        },
        doing: [{ key: 'callisto', name: 'Callisto', image: null }],
        counts: { ready: 2, almost: 1, discovery: 1, snoozed: 1, doing: 1, suppressed: 1 },
      },
    },
    // An account whose data has nothing to suggest yet: empty lanes, preferences still editable.
    { view: { ...base } },
    // A ready lane past its 12-card cap: the lane shows 12 and the "Show all" control (ps-show-more).
    {
      view: {
        ...base,
        lanes: { ...empty, ready: Array.from({ length: 13 }, (_, i) => psRec(`ready-${i}`, `Ready Boss ${i}`)) },
        counts: { ...counts, ready: 13 },
      },
    },
  ];
}
