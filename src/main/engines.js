// Engines: turn an account snapshot plus the wiki datasets into the view models the renderer
// shows. That is the Bank view (owned gear grouped by slot), the boss list (one readiness row
// per boss of the boss table), the account's Slayer task, the skills with the setups each offers,
// what the account should get next (Upgrades), the setup of one activity: a boss, a Slayer task,
// the strategy page of a special monster, a skill or a skilling place, where a boss or a Slayer task is
// with the ways there the account can use (Getting there), and the account's progress: Next steps,
// the page of one goal, and the quests, diaries and Combat Achievements of Quests & Diaries. The
// GE Trading Assistant and the portfolio of the gear come with them, from modules of their own
// (trading/desk.js, portfolio/desk.js). The pure modules under src/shared do the work; this file
// decides when it has to be done again.
//
// Results are cached, because a view asks again on every account or data event:
//  - what hangs on the datasets alone (item index, catalogue of bosses, Slayer catalogue, …) by
//    their fetch times. It is one for all accounts, so nothing of a price is in it;
//  - what hangs on the account as well (the rows of the list, the setups) by a digest of the
//    account data that is read and by whether the account gets prices, for the last account asked about.
// With the exporter read every few seconds an account changes with every kill: its experience,
// what is left of its task, a stack of its inventory. The digest leaves out what no row and no
// setup reads, and nothing is built before it is asked for: the rows of the list when the list
// is, the summaries of a boss when its row or its setup is, a setup when it is on screen, the
// list of Upgrades when its page is.
// Where the gear is needed (the portfolio) is kept for each account under a coarser digest, and it is
// worked out behind the views (gearNeeds()).
// A build of the list or of the datasets yields to the event loop between bosses, and calls
// that need the same build while it runs wait for that one.
//
// The prices, and the gp rates that are worked out with them, are those of the main game. They come through the gate of an account
// (market/gate.js): where it plays elsewhere, or nobody knows where, there are none, every view that would show one says so in
// `noPrices` (a MarketView, else null), and nothing calls them missing.

import { createHash } from 'node:crypto';
import { IRON_MODES, sectionValue } from '../shared/account.js';
import { parseBossPage } from '../shared/bosses/bossPage.js';
import { buildCatalogue, guidesOf } from '../shared/bosses/catalogue.js';
import { parseLadder } from '../shared/bosses/ladder.js';
import { bossOnTask, canSwitchTask, forTask, setupTaskOf } from '../shared/bosses/onTask.js';
import { pouchNoteOf } from '../shared/bosses/pouchNote.js';
import { magicUsageOf } from '../shared/bosses/magicUsage.js';
import { prayerAnswer, prayerLevelOf, prayerRowOf } from '../shared/bosses/prayers.js';
import { buildReadiness, killCount, sortReadiness } from '../shared/bosses/readiness.js';
import { buildItemIndex } from '../shared/items/index.js';
import { buildOwnedPool, liveIds, ownedCounts, poolComplete } from '../shared/items/owned.js';
import { resolveItemSets } from '../shared/items/ownership.js';
import { buildWikiItemIndex, listIdsOfName, resolveGroups } from '../shared/items/wikiIndex.js';
import { isTasteBoss } from '../shared/licensing/freeTier.js';
import { emptyMarket } from '../shared/market/file.js';
import { effectiveFavourites } from '../shared/playstyle/favourites.js';
import { emptyPlaystyle, foldDecisions } from '../shared/playstyle/model.js';
import { buildRecommendations } from '../shared/playstyle/recommend.js';
import { countedOffers } from '../shared/portfolio/aside.js';
import { emptyBook } from '../shared/portfolio/book.js';
import { neededAt } from '../shared/portfolio/needs.js';
import { settledSections } from '../shared/portfolio/stock.js';
import { emptyUse } from '../shared/portfolio/use.js';
import { needsByFamily } from '../shared/portfolio/view.js';
import { familiarAnchors } from '../shared/profile/familiarity.js';
import { buildProgressCatalogue } from '../shared/progress/catalogue.js';
import { combatView } from '../shared/progress/combatView.js';
import { diariesView } from '../shared/progress/diariesView.js';
import { buildGoals } from '../shared/progress/goals.js';
import { goalPanel } from '../shared/progress/panels.js';
import { questsView } from '../shared/progress/questsView.js';
import { GROUPS, rankGoals } from '../shared/progress/rank.js';
import { buildFocusPlan } from '../shared/progress/focus.js';
import { questKey } from '../shared/requirements/evaluate.js';
import { buildSetup, checkOtherInventories, checkSetup, defaultVariantId, listsTaskOnly, otherInventories, summariseVariants, wornIds } from '../shared/setup/buildSetup.js';
import { buildConditionIndex } from '../shared/setup/conditions.js';
import { callZone, createSetupContext, reqContext } from '../shared/setup/context.js';
import { ORDERED_SLOTS, buildGearOrder } from '../shared/setup/better.js';
import { buildWeaponOrder, resolveStaffOrder } from '../shared/setup/fill.js';
import { buildClassIndex } from '../shared/setup/inventory.js';
import { parsePage } from '../shared/setup/page.js';
import { reason } from '../shared/setup/reasons.js';
import { buildRequiredIndex } from '../shared/setup/required.js';
import { buildDeathIndex, riskProfile, withheldFor } from '../shared/setup/risk.js';
import { offeredTabOf, parseTabId, setTabsOf } from '../shared/setup/setTabs.js';
import { createRoleBook } from '../shared/setup/switches.js';
import { buildSkilling } from '../shared/skilling/catalogue.js';
import { buildSkillIndex } from '../shared/skilling/skillIndex.js';
import { skillView, skillsView } from '../shared/skilling/view.js';
import { UNKNOWN_ACTIVITY, createSlayerCatalogue, slayerActivityId } from '../shared/slayer/catalogue.js';
import { buildTaskLookups, currentTask, isWildernessTask, resolveTask } from '../shared/slayer/taskName.js';
import { countsOf } from '../shared/trading/deals.js';
import { emptyLedger } from '../shared/trading/ledger.js';
import { buildTravel, buildTravelShared, travelHint } from '../shared/travel/travel.js';
import { buildUpgrades, earnInSteps, placesOf } from '../shared/upgrades/upgrades.js';
import { inLog } from './inLog.js';
import { GATED } from './market/gate.js';
import { createPortfolioDesk } from './portfolio/desk.js';
import { createTradingDesk } from './trading/desk.js';

// The slot names of equipment.json, in the order the gear grid shows them.
export const SLOT_ORDER = Object.freeze([
  'weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring',
]);

// The sections whose items the Bank view lists, in the order their sources are shown: the
// three containers, then storage (seed vault, looting bag and the like).
const ITEM_SECTIONS = ['bank', 'inventory', 'equipment', 'storage'];
const DATASET_NAMES = ['equipment', 'aliases', 'mapping', 'prices'];

// The datasets the boss list and the Slayer task are built from.
const LIST_DATASETS = [
  'equipment', 'aliases', 'mapping', 'item-index', 'gear-tables', 'monsters', 'boss-pages', 'money-making', 'combat-achievements',
  'slayer-tasks',
];
// Those of them that hold nothing of a price. Their fetch times are the key of everything that hangs on the datasets alone.
const SHARED_DATASETS = LIST_DATASETS.filter((name) => !GATED.includes(name));
// A setup also shows prices. They change every few minutes and decide nothing in the list.
const SETUP_DATASETS = [...LIST_DATASETS, 'prices'];
// Getting there also reads the travel sections and LocLines of the place and monster pages. It is
// the largest download and the last one the app asks for at start, and the views it adds to have
// their own things to show: no call waits for its first copy (plan 5.7).
const TRAVEL_PAGES = 'travel-pages';
// Progress (the stage 3b part 1 plan, 5.9) reads the list datasets, combat-achievements among
// them, and these three; a goal's page also the prices, which a milestone's items are shown with.
const PROGRESS_DATASETS = ['quests', 'quest-list', 'progress-pages'];
const PROGRESS_READ = [...LIST_DATASETS, ...PROGRESS_DATASETS];
const QUEST_READ = [...SHARED_DATASETS, ...PROGRESS_DATASETS];
const GOAL_READ = [...PROGRESS_READ, 'prices'];
// The recorded trades of a build of the engines without a store for them, as the tests make.
const NO_TRADES = Object.freeze({ get: async () => emptyLedger(), change: () => Promise.reject(new Error('no store for trades')) });
// The same of a build without what is known of the markets: of no trade it is known where it was made, so none is counted.
const NO_MARKET_FILE = () => emptyMarket();
const NO_MARKET_CHANGE = () => Promise.reject(new Error('no store for the market'));
// And of one without what the portfolio is kept in.
const NO_PORTFOLIO_FILES = Object.freeze({
  book: Object.freeze({ get: async () => emptyBook(), change: () => Promise.reject(new Error('no store for the portfolio')) }),
  use: Object.freeze({ get: async () => emptyUse(), change: () => Promise.reject(new Error('no store for the portfolio')) }),
});
const NO_WATCH = Object.freeze({ setupsOf: () => null, leftOut: () => null, slotsOf: () => null });
// And without anybody who judges whose save RuneLite shows.
const NO_SAVES = Object.freeze({ isOther: () => false, keptOut: () => [], claim: async () => false, unclaim: async () => false });
// Without one of these there is no telling where the gear of a bank is needed.
const NEEDS_DATASETS = ['equipment', 'aliases', 'mapping', 'item-index', 'gear-tables', 'monsters', 'boss-pages'];
// A build of the needs that failed fails again, so the next one waits this long.
const NEEDS_RETRY_MS = 10 * 60 * 1000;
// The groups of Next steps that hold steps to do; the fourth holds the goals of unknown state.
const STEP_GROUPS = GROUPS.filter((group) => group !== 'unknown');

// The sections whose values the boss list and the setups read (see accountDataKey).
const DATA_SECTIONS = [
  'skills', 'quests', 'questPoints', 'diaries', 'ca', 'slayer', 'activities', 'rlKillcount', 'rlPersonalBest', 'bank', 'inventory', 'equipment',
  'storage',
];
const SETUP_MODES = ['bank', 'recommended'];
const BOSS_PREFIX = 'boss:';
// What every id of a task's own activity begins with: "slayer:blue dragons".
const SLAYER_PREFIX = slayerActivityId('');
// And what every id of a skill or a skilling place begins with: "skilling:mining".
const SKILLING_PREFIX = 'skilling:';
// The task context of what is not fought for a task: no Slayer task has anything to say of it.
const NO_TASK = Object.freeze({ onTask: false, taskName: null, category: null });
// The choice of a task that stands for the task's own setup, in the view and in the account.
const OWN_CHOICE = 'generic';
// What the task's own setup is called among its choices: its page has gear tables of its own
// (tier T1), or it is shown with the wiki's general ones.
const OWN_TABLES_LABEL = 'Wiki setup for this task';
const GENERAL_TABLES_LABEL = "Wiki's general Slayer setup";
// What the setup of a task without data is called while the wiki's general tables, which name
// it, are missing: the title createSlayerCatalogue() gives that activity.
const UNKNOWN_TITLE = 'Unknown task';
// The Slayer task whose setup is the wiki's general Slayer tables: the one place of the Upgrades page that
// is no boss (the stage 3b part 2 plan, 6.1).
const GENERAL_SLAYER = slayerActivityId('Hellhounds');
// The most names of tasks without data that are remembered as logged. A name comes from a file
// on the user's disk; the game has some 150 of them.
const MAX_LOGGED_NAMES = 200;

// Without equipment data nothing is known to be gear. The pool is still run
// against this, because GP and "which containers are known" need no item data.
const NO_ITEMS = buildItemIndex(null, null);

const fetchedAt = (entry) => entry?.fetchedAt ?? null;
const listOf = (value) => (Array.isArray(value) ? value : []);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const own = (record, key) => (isObject(record) && typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined);
const messageOf = (error) => (error instanceof Error ? error.message : String(error));
// A later turn of the event loop: whatever waits there (an IPC call, a paint) gets its turn.
const nextTurn = () => new Promise((resolve) => {
  setImmediate(resolve);
});

// The key of a boss in the boss table, from the id of its activity; null for any other id.
const bossKeyOf = (activityId) =>
  (typeof activityId === 'string' && activityId.startsWith(BOSS_PREFIX) ? activityId.slice(BOSS_PREFIX.length) : null);

// The key the magic-usage data is looked up by: a boss's own key, or a Slayer category (the lower-
// cased name after the slayer: prefix, e.g. 'cave kraken'); null for anything else. magicUsageOf
// matches it without regard to case.
const magicUsageKeyOf = (activityId) => {
  const bossKey = bossKeyOf(activityId);
  if (bossKey !== null) return bossKey;
  if (typeof activityId === 'string' && activityId.startsWith(SLAYER_PREFIX)) return activityId.slice(SLAYER_PREFIX.length);
  return null;
};

// A "paid boss" id: a boss of the boss table (boss:<key>) whose key is not one of the free
// "taste" bosses (shared/licensing/freeTier.js). While the account is locked, the engines
// withhold such a boss's from-bank setup, its Getting-there routes and its live-gear glow; a
// taste boss and every non-boss activity (a Slayer category, a monster, a skill) are free.
const isPaidBoss = (activityId) => {
  const key = bossKeyOf(activityId);
  return key !== null && !isTasteBoss(key);
};

// What the row of a boss in the list says of its place in the Wilderness: the zone and the
// levels of its entry, without the source; null for a boss that has none.
const zoneOfEntry = (entry) => {
  const place = entry?.wilderness;
  return isObject(place) ? { zone: place.zone, minLevel: place.minLevel, maxLevel: place.maxLevel } : null;
};

// The set tabs a call offers (setTabsOf() of setTabs.js; the set alternative plan, 5.5): in "From my
// bank" with a known bank and without a risk profile alone (D19), the default walks read through the
// role book of the call. ctx: the context with prices; profile: the call's risk profile or null.
// → [TabSummary]; [] in Recommended, for an unknown bank and with a risk profile.
function offeredTabs(ctx, call, summaries, mode, profile) {
  if (mode !== 'bank' || ctx.ownership.bankKnown !== true || profile !== null) return [];
  return setTabsOf(ctx, call, summaries, createRoleBook(ctx, call), { mode });
}

// The setup an id names among those of an activity (D22, D32): a variant of the activity is
// itself; a tab of `tabs` (the tabs offered, in bank mode) is that tab on its base, "Void with
// switches" whichever base it stands on now (offeredTabOf()); in Recommended,
// which shows no tab, a tab id names its base while the activity has it. → { variant, tab: TabSummary
// | null }, or null for any other id, which is no request: a tab that is not offered, a base the wiki
// dropped, the id of nothing.
function setupNamed(activity, tabs, mode, id) {
  const variants = listOf(activity?.variants);
  const own = variants.find((variant) => variant.id === id);
  if (own) return { variant: own, tab: null };
  const parsed = parseTabId(id);
  if (parsed === null) return null;
  const tab = (mode === 'bank' ? offeredTabOf(tabs, id) : null) ?? undefined;
  const base = variants.find((variant) => variant.id === (tab?.baseId ?? parsed.baseId));
  if (base === undefined) return null;
  if (tab !== undefined) return { variant: base, tab };
  return mode === 'recommended' ? { variant: base, tab: null } : null;
}

// Whether an id names a setup of an activity that the account may store as its choice (§8.2; the
// set alternative plan, D22): a variant of the activity, or a tab on one of them of a set of the sets
// table (Void alone for "Void with switches", which parseTabId() holds). Whether the tab is offered
// now is not asked: the bank changes, and a stored tab that is not offered is no choice (D32).
function choosable(activity, conditionIndex, id) {
  const variants = listOf(activity?.variants);
  if (variants.some((variant) => variant.id === id)) return true;
  const tab = parseTabId(id);
  return tab !== null && variants.some((variant) => variant.id === tab.baseId) && Object.hasOwn(conditionIndex?.allSets ?? {}, tab.setId);
}

// For JSON.stringify: writes the keys of every object in one order, so that two values with
// the same content give the same text whatever order their keys were set in.
const sortedKeys = (_key, value) =>
  (value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
    : value);

// The store hands out the same account object until the account changes, so the digest of an
// account is worked out once per revision.
const dataKeys = new WeakMap();

// What the boss list and the setups read of the skills section: the level of every skill.
// Experience rises with every kill, and nothing that is kept shows it or a rank.
function levelsOf(skills) {
  if (!isObject(skills)) return skills ?? null;
  return Object.fromEntries(Object.entries(skills).map(([skill, entry]) => [skill, entry?.level ?? null]));
}

// What they read of the Slayer section: what the task is (as currentTask() reads it, so a name
// beside an amount of 0 is no task and a boss name beside another task is not seen), who gave
// it and where, and the auto-kill unlocks. What is left of the task, the points and the streak
// change with every kill and are shown by the Slayer view alone, which is never kept.
// `named` tells the exporter's boss task (the task "Boss", with the boss beside it) from a task
// of that name: resolveTask() looks such a boss up in the boss table and nowhere else.
function taskOf(slayer) {
  const task = currentTask(slayer);
  if (task.state === 'noSection') return null;
  const autoKill = slayer.autoKill ?? null;
  if (task.state !== 'task') return { state: task.state, autoKill };
  const { state, key, bossUnnamed, master, location } = task;
  return { state, key, bossUnnamed, named: task.bossName !== null, master, location, autoKill };
}

const SECTION_READERS = { skills: levelsOf, slayer: taskOf };

// → a digest of what the boss list and the setups read from an account: its id, the values of
// the sections of DATA_SECTIONS (of the skills and of the Slayer task what is read of them, see
// above), the manual entries, and the time and source of the bank, which both views show. The
// times of the other sections are left out on purpose. While a player is logged in, every sync
// cycle stores skills, quests and the Slayer task again under a new time and so raises the
// revision; keyed by the revision, all rows would be built again three times a minute although
// nothing they say has changed.
// The manual fields the boss list and the setups read: everything but the Personal Playstyle
// Advisor's own state (manual.playstyle) and the trading watchlist (manual.trading). Editing either
// must not bust the boss or setup caches, so those keys are left out of the digest. A shallow clone, never a delete:
// accounts handed out by the store are shared and read-only (accountStore.js).
function dataManual(account) {
  const manual = account?.manual;
  if (manual === null || typeof manual !== 'object') return null;
  const { playstyle, trading, ...rest } = manual;
  return rest;
}

export function accountDataKey(account) {
  const isAccount = account !== null && typeof account === 'object';
  if (isAccount && dataKeys.has(account)) return dataKeys.get(account);

  const bank = account?.sections?.bank;
  const read = (name) => {
    const value = sectionValue(account, name);
    return Object.hasOwn(SECTION_READERS, name) ? SECTION_READERS[name](value) : value;
  };
  const parts = [
    account?.id ?? null,
    DATA_SECTIONS.map(read),
    dataManual(account),
    bank?.at ?? null,
    bank?.source ?? null,
  ];
  const key = createHash('sha256').update(JSON.stringify(parts, sortedKeys)).digest('hex');
  if (isAccount) dataKeys.set(account, key);
  return key;
}

// → what decides where the gear of an account is needed, as a text: which gear and item sets it holds and whether it has more
// than one, which bosses are open to it (levels, quests, diaries, tiers, unlocks, marks, and whether it ever killed one), its
// Slayer task, its mode, the rule for the Wilderness, and the data. How many kills, how much experience and what food and stacks
// lie in the bank decide nothing, and change all the time. Nor do the prices, but for what is risked on the way through the
// Wilderness: they are new every few minutes, and are left out. Whether there are any is not: without them the places in the
// Wilderness are held back (placesFor()), and they are to be there as soon as the prices are.
// isWearable(id): whether an item is gear, or a set of it. asked: [[item id]], what the setups ask for besides: a potion against dragonfire
// decides which shield is worn. Of each of those it counts whether one of the items is there, so that a dose drunk changes nothing.
function needsKeyOf(account, { isWearable, asked, current, data }) {
  const read = (name) => sectionValue(account, name);
  const { focus, ...marks } = dataManual(account) ?? {};
  const held = ownedCounts(account);
  const killed = (name) => Object.entries(read(name) ?? {}).filter(([, count]) => count > 0).map(([boss]) => boss).sort();
  return JSON.stringify([
    [...held].filter(([id]) => isWearable(id)).map(([id, qty]) => [id, qty > 1]).sort(([a], [b]) => a - b), asked.map((ids) => ids.some((id) => held.has(id))),
    poolComplete(account), levelsOf(read('skills')), read('quests'), read('questPoints'), read('diaries'), read('ca'), taskOf(read('slayer')), read('slayer')?.unlocks ?? null,
    killed('activities'), killed('rlKillcount'), marks, account.mode ?? null,
    current.wildernessKept ?? null, current.wildernessLimit ?? null, listOf(current.wildernessRiskOff),
    LIST_DATASETS.map((name) => fetchedAt(data[name])), Boolean(data.prices),
  ], sortedKeys);
}

// The items a requirement names, whether or not they are gear: → [[item id]], of each of which one is enough.
const itemsAskedBy = (req) => (Array.isArray(req?.of) ? req.of.flatMap(itemsAskedBy) : req?.t === 'item' ? [listOf(req.anyOf)] : []);

// ownership: of createOwnership(). → the same, which hands the items it is asked to find or to count together to note([item id]), held
// or not: potions decide what is worn, and a setup takes some things for gear that the list of gear does not have. The other
// questions add nothing to that: qty() is asked of what is looked for as well, inSlot() and weapons() answer with gear, and
// `counts` is read for requirements, whose items are taken from the bosses themselves.
function overheard(ownership, note) {
  const { total, find } = ownership;
  return {
    ...ownership,
    total(ids) {
      note([...ids]);
      return total(ids);
    },
    find(ref) {
      note(listOf(ref?.itemIds));
      return find(ref);
    },
  };
}

// The skilling tools of the skilling table by name, in lower case: what is held in the hand for a skill and not for a
// fight. Worn pieces are left out, as many of them (an amulet of glory, a Max cape) are worn in fights too.
function skillingTools(table) {
  const rows = [...Object.values(table?.tools ?? {}), ...Object.values(table?.handTools ?? {})].flatMap((kind) => listOf(kind.rows));
  const held = listOf(table?.skills).flatMap(({ items }) => listOf(items)).filter(({ slot }) => slot === 'weapon' || slot === 'shield');
  const names = [
    ...rows.flatMap(({ name, looks }) => [name, ...listOf(looks)]), ...listOf(table?.swaps).flatMap(({ name, offHand }) => [name, offHand]), ...held.flatMap((item) => item.names),
  ];
  return new Set(names.map((name) => name.toLowerCase()));
}

const progressKeys = new WeakMap();

// → a digest of what the goals of an account read besides what accountDataKey holds (the stage 3b
// part 1 plan, D20): the experience of every skill (accountDataKey keeps the levels alone), the
// section questPoints, the unlocks of the Slayer section and what is left of the task (taskOf keeps
// neither), and the account's mode (a quest's page shows the wiki's notes for ironmen). Experience
// rises with every kill, and with it this key: the goals, which say how much experience a level
// still takes, are worked out again; the boss list and the setups, which read levels, are not.
export function progressKey(account) {
  const isAccount = account !== null && typeof account === 'object';
  if (isAccount && progressKeys.has(account)) return progressKeys.get(account);

  const skills = sectionValue(account, 'skills');
  const slayer = sectionValue(account, 'slayer');
  const task = currentTask(slayer);
  const parts = [
    accountDataKey(account),
    isObject(skills) ? Object.fromEntries(Object.entries(skills).map(([skill, entry]) => [skill, entry?.xp ?? null])) : null,
    sectionValue(account, 'questPoints'),
    isObject(slayer?.unlocks) ? slayer.unlocks : null,
    task.state === 'task' ? task.amount : null,
    account?.mode ?? null,
  ];
  const key = createHash('sha256').update(JSON.stringify(parts, sortedKeys)).digest('hex');
  if (isAccount) progressKeys.set(account, key);
  return key;
}

// A cache of one value. get(key, input) answers with the value built for that key; a call
// that arrives while the value for its key is being built waits for that build instead of
// starting another. A build that fails is not kept: the next call tries again.
function latestBuild(build) {
  let done = null; // { key, value }
  let flying = null; // { key, promise }: the build under way

  return function get(key, input) {
    if (done?.key === key) return Promise.resolve(done.value);
    if (flying?.key !== key) {
      const slot = { key, promise: null };
      slot.promise = build(input)
        .then((value) => {
          done = { key, value };
          return value;
        })
        .finally(() => {
          if (flying === slot) flying = null;
        });
      flying = slot;
    }
    return flying.promise;
  };
}

// Most valuable first; an item without a price cannot be ranked and goes last.
// `key` is the lower-case name, so ties are in name order whatever the case.
function byPriceThenName(a, b) {
  if (a.price !== b.price) {
    if (a.price === null) return 1;
    if (b.price === null) return -1;
    return b.price - a.price;
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function groupBySlot(families) {
  const bySlot = new Map(SLOT_ORDER.map((slot) => [slot, []]));
  for (const family of families) {
    if (!bySlot.has(family.slot)) bySlot.set(family.slot, []);
    bySlot.get(family.slot).push(family);
  }
  // A slot a future game update adds is shown rather than dropped.
  const added = [...bySlot.keys()].filter((slot) => !SLOT_ORDER.includes(slot)).sort();
  return [...SLOT_ORDER, ...added].map((slot) => ({ slot, items: bySlot.get(slot).sort(byPriceThenName) }));
}

// Where each known container came from and when it was captured. A container
// counts as known by the same rule the owned pool uses: it has an item list.
// Storage is listed so that its items have a source and an age on the page too;
// whether the pool is complete does not depend on it.
function containerSources(account) {
  return ITEM_SECTIONS.filter((name) => Array.isArray(account.sections[name]?.value?.items)).map((name) => ({
    section: name,
    source: account.sections[name].source,
    at: account.sections[name].at,
  }));
}

// The two weapon lists of every gear table of the gear-tables dataset, as the bucket holds
// them: what the wiki's own order of weapons is counted over.
function weaponListsOf(gearTables) {
  return tablesOfGear(gearTables).map((table) => ({ weapon: table?.slots?.weapon, twoHanded: table?.slots?.['2h'] }));
}
// The special-attack lists of the same tables: what the order of special-attack weapons is counted over.
const specialListsOf = (gearTables) => tablesOfGear(gearTables).map((table) => ({ weapon: table?.slots?.special }));
function tablesOfGear(gearTables) {
  const pages = gearTables?.pages ?? {};
  return listOf(gearTables?.order).flatMap((title) => (Object.hasOwn(pages, title) ? listOf(pages[title]?.tables) : []));
}

const bossActivityId = (key) => `${BOSS_PREFIX}${key}`;
// What is known of a task that has no tier. A new object on every call: its lists go into a view.
const noTaskFacts = () => ({ tier: null, category: null, wikiPage: null, activityId: null, choices: [], opens: null, monsters: [], key: null, shownAs: null });

// A boss task (amendment 11.4): the boss of the boss table that opens, and one choice per
// strategy page where the rows that carry the task's name open several. Bosses that share a
// page are one choice, under the first of them (the three Dagannoth Kings).
// A task several rows carry is shown under its own name ("Dagannoth Kings", which counts for all
// three), and where they share one strategy page the wiki link opens that page.
function bossTaskFacts(resolved, shared) {
  const entries = resolved.bossKeys.map((key) => shared.bosses.get(key)).filter(Boolean);
  const [first] = entries;
  const groups = [...Map.groupBy(entries, (entry) => entry.strategyPage ?? entry.key).values()];
  const choices = groups.length < 2 ? [] : groups.map((group, place) => ({
    id: place === 0 ? OWN_CHOICE : bossActivityId(group[0].key),
    activityId: bossActivityId(group[0].key),
    label: `${group.map((entry) => entry.name).join(', ')} (boss): wiki setup`,
    kind: 'boss',
  }));
  return {
    tier: 'boss',
    category: null,
    wikiPage: entries.length > 1 && groups.length === 1 && isText(first.strategyPage) ? first.strategyPage : first?.wikiPage ?? null,
    // A boss whose row of the table could not be built is still the boss the task names.
    activityId: bossActivityId(first?.key ?? resolved.bossKeys[0]),
    choices,
    opens: bossActivityId(first?.key ?? resolved.bossKeys[0]),
    monsters: [],
    key: resolved.taskKey,
    shownAs: resolved.bossKeys.length > 1 ? resolved.taskName : first?.name ?? resolved.taskName,
  };
}

// A task for a wiki Slayer category (amendment 11.3): its entry of the Slayer catalogue, with
// the task's own setup and then its bosses and special monsters as choices, where it has any.
// It opens where its entry says: on the wiki's own table for the task where that is a choice
// (the ruling on question Q3 of the stage 3a plan), else on its own setup.
function categoryTaskFacts(resolved, shared) {
  const entry = shared.slayer.entry(resolved.category);
  if (entry === null) return noTaskFacts();
  const activityId = slayerActivityId(entry.category);
  const ownChoice = { id: OWN_CHOICE, activityId, label: entry.tier === 'T1' ? OWN_TABLES_LABEL : GENERAL_TABLES_LABEL, kind: 'task' };
  return {
    tier: entry.tier,
    category: entry.category,
    wikiPage: entry.wikiPage,
    activityId,
    choices: entry.specials.length === 0
      ? []
      : [ownChoice, ...entry.specials.map((special) => ({ id: special.activityId, activityId: special.activityId, label: special.label, kind: special.kind }))],
    opens: entry.opens,
    monsters: entry.monsterPages,
    key: resolved.taskKey,
    shownAs: entry.category,
  };
}

// account: an account. shared: what hangs on the datasets alone (buildShared).
// → TaskFacts: what the account's Slayer task is, as the Slayer view and every setup read it.
//   { state: TaskState, resolved: ResolvedTask,                       of slayer/taskName.js
//     tier, category, wikiPage, activityId, choices, opens, monsters, as the SlayerView has them
//     key: string|null,       under what the account stores the choice of the task
//     call: { name, tier, master, location, unknownName } | null,
//                             what a setup that is shown for the task is told of it (SetupCall.task);
//                             null where there is no task a setup can be shown for
//     wilderness: boolean }   the task must be done in the Wilderness: Krystilia gave it, or its
//                             location names the Wilderness (isWildernessTask(); the stage 3b part 1
//                             plan, D3)
// A task without a tier (no task, a boss task whose boss is not named, a name that cannot be
// judged without the monster data) has no activity, no choice and no call.
// onFault: (error) → nothing. With it, an entry of the Slayer catalogue that cannot be built
// is handed to it and the task is read as one without a tier; without it the fault is thrown.
function taskFacts(account, shared, onFault = null) {
  const state = currentTask(sectionValue(account, 'slayer'));
  const resolved = resolveTask(state, shared.taskLookups);
  let facts = noTaskFacts();
  try {
    if (resolved.kind === 'boss') facts = bossTaskFacts(resolved, shared);
    if (resolved.kind === 'category') facts = categoryTaskFacts(resolved, shared);
  } catch (error) {
    if (onFault === null) throw error;
    onFault(error);
  }
  // The general tables and nothing else, under the name the account holds the task by.
  if (resolved.kind === 'unknown') facts = { ...noTaskFacts(), tier: 'T4', activityId: UNKNOWN_ACTIVITY, opens: UNKNOWN_ACTIVITY, shownAs: resolved.name };

  const { shownAs, ...shown } = facts;
  const hasTier = facts.tier !== null;
  return {
    state,
    resolved,
    ...shown,
    call: hasTier
      ? { name: shownAs, tier: facts.tier, master: state.master, location: state.location, unknownName: resolved.kind === 'unknown' ? resolved.name : null }
      : null,
    wilderness: hasTier && isWildernessTask(state.master, state.location),
  };
}

// Whether the account's own task is a task for a Slayer or monster activity, as a task context
// (plan 5.8). A task for a category counts for the activity of that category and for
// the strategy page of each of its special monsters; a task without data counts for the setup
// of an unknown task. As for a boss, a task that cannot be judged is not "another task".
function taskCtxOf(task, activity) {
  const { state, resolved } = task;
  if (state.state === 'noSection' || resolved.kind === 'bossUnnamed' || resolved.kind === 'noData') return { onTask: 'unknown', taskName: null, category: null };
  if (state.state !== 'task') return { onTask: false, taskName: null, category: null };

  const other = { onTask: false, taskName: state.name, category: null };
  if (activity.id === UNKNOWN_ACTIVITY) return resolved.kind === 'unknown' ? { onTask: true, taskName: resolved.name, category: null } : other;
  if (resolved.kind !== 'category') return other;
  const category = listOf(activity.categories).find((candidate) => isText(candidate) && candidate.toLowerCase() === resolved.taskKey);
  return category === undefined ? other : { onTask: true, taskName: category, category };
}

// The task context a Slayer, monster or skilling activity is built with. The setup of a Slayer category
// is for that task, whoever asks for it (forTask(); the rulings of the full trip, A2), and so is that of
// a task without data, which has no name then; the page of a special monster is as the account has it.
// entry: the category of the Slayer catalogue, or null.
function taskOfSetup(task, { activity, entry }) {
  if (activity.kind === 'skilling') return NO_TASK;
  const own = taskCtxOf(task, activity);
  return activity.kind === 'slayerTask' ? forTask(own, { taskName: entry?.category ?? null, category: entry?.category ?? null }) : own;
}

// gate: createPriceGate(), the one way to the datasets and to every price. marketFile(accountId): the market file of an account as
// it is now, for the desk of the GE Trading Assistant and the portfolio. changeMarket(accountId, fn): one change of that file, → a promise of
// { file, isSaved }, for what the player leaves out of the portfolio. onTyped(accountId, at): told of each purchase, sale and trade the player
// writes down, with the time it gets, before it is stored. store: the account store. settings: the settings store.
// tables: the curated tables (boss table, wiki groups, item conditions, task aliases and the rest), handed in
// by the main entry, which is the one module that imports them. yieldImpl: () → a promise
// that resolves on a later turn of the event loop. isUnlocked: () → whether the account has the
// paid tier (the licensing service); while it answers false the engines withhold paid-boss data
// (isPaidBoss). It defaults to () → true, so engines built without it are fully unlocked, as the
// existing tests and the packaged smoke run build them. trades: createTrades(), what the player recorded; emit: sends an
// event to the page. Only the two desks use those two.
// portfolioFiles: createPortfolioFiles(). gearWatch: { setupsOf, leftOut, slotsOf } of createGearWatch(), which asks these engines for
// isGear() in turn. saves: { isOther, keptOut, claim, unclaim } of createJudge() (sync/judge.js), whose save RuneLite shows. now,
// waitImpl: the clock of the portfolio, and its (ms) → a promise that resolves after that time.
// → { bank, bosses, setup, chooseVariant, warm, selfCheck, slayer, chooseSlayerSetup, skills, skill, upgrades, travel,
//     progress, goal, quests, diaries, combat, questKnown, geTrading, geTradingSeries, geTradingRefusal,
//     trading: the whole desk, portfolio: the whole desk, isGear }
export function createEngines({
  gate, marketFile = NO_MARKET_FILE, changeMarket = NO_MARKET_CHANGE, onTyped = () => {}, store, settings, tables, yieldImpl = nextTurn, isUnlocked = () => true, trades = NO_TRADES, emit,
  portfolioFiles = NO_PORTFOLIO_FILES, gearWatch = NO_WATCH, saves = NO_SAVES, now = Date.now, waitImpl,
}) {
  if (typeof gate?.pricesOf !== 'function') throw new TypeError('createEngines: expected a price gate');
  const { registry } = gate;
  const curated = tables ?? {};
  let indexCache = null; // { equipmentAt, aliasesAt, index }
  let viewCache = null; // { key, view }: the last bank view, which is the active account's

  // Building the index walks every equipment row, so it is kept until new
  // equipment data or a new alias file arrives.
  function indexFor(equipment, aliases) {
    const equipmentAt = equipment.fetchedAt;
    const aliasesAt = fetchedAt(aliases);
    if (!indexCache || indexCache.equipmentAt !== equipmentAt || indexCache.aliasesAt !== aliasesAt) {
      indexCache = { equipmentAt, aliasesAt, index: buildItemIndex(equipment.value, aliases?.value ?? null) };
    }
    return indexCache.index;
  }

  // account: with its sections as settledSections() has them. less: of the same.
  function bankView(account, less, { data: { equipment, aliases, mapping, prices }, none }) {
    // What is said of the ids of a family that were sold out of an older copy, as one.
    const withLess = (family) => {
      const own = family.ownedIds.flatMap((id) => less.get(id) ?? []);
      return own.length === 0 ? family : { ...family, lessCopy: { units: own.reduce((sum, { units }) => sum + units, 0), at: Math.max(...own.map(({ at }) => at)), names: [...new Set(own.flatMap(({ names }) => names))] } };
    };
    const base = { accountId: account.id, noPrices: null, sources: containerSources(account), pricesAt: fetchedAt(prices) };
    if (!equipment) {
      const { gp, complete } = buildOwnedPool(account, NO_ITEMS, {});
      return {
        ...base,
        gp,
        complete,
        // Unknown, not zero: what is gear and what it is worth cannot be told yet.
        totalValue: null,
        notGearCount: null,
        unpricedCount: null,
        slots: SLOT_ORDER.map((slot) => ({ slot, items: [] })),
        dataAt: null,
      };
    }
    const pool = buildOwnedPool(account, indexFor(equipment, aliases), {
      mapping: mapping?.value ?? null,
      prices: prices?.value ?? null,
    });
    return {
      ...base,
      gp: pool.gp,
      complete: pool.complete,
      // null while the price data is missing: the pool does not pass GP alone off as the total.
      totalValue: pool.totalValue,
      notGearCount: pool.notGear.count,
      // Where there are no prices for an account, that is said once, and not of each item.
      unpricedCount: none === null ? pool.unpriced.count : null,
      slots: groupBySlot(pool.families.map(withLess)),
      dataAt: equipment.fetchedAt,
    };
  }

  // Asked every time: the registry answers from memory and is the one that
  // decides when a dataset is stale and has to be fetched again. A stale
  // copy comes back at once while the registry fetches a new one; the
  // data-status event that follows makes the view ask again.
  // → { [name]: { value, fetchedAt } | null }, for datasets that hold nothing of a price.
  // options: those of datasets.get(), for every name.
  async function read(names, ...options) {
    const entries = await Promise.all(names.map((name) => registry.get(name, ...options)));
    return Object.fromEntries(names.map((name, i) => [name, entries[i]]));
  }

  // The same for an account, also of datasets with prices: → Found { data, none }, the latter that of pricesOf() of the
  // gate. Of prices the account does not get there is no entry, as of those that did not arrive: missingOf() tells them apart.
  async function readFor(accountId, names, ...options) {
    const prices = gate.pricesOf(accountId);
    const get = async (name) => (GATED.includes(name) ? ((await prices.read([name], ...options))?.[name] ?? null) : registry.get(name, ...options));
    const entries = await Promise.all(names.map(get));
    return { data: Object.fromEntries(names.map((name, i) => [name, entries[i]])), none: prices.none };
  }

  // Of these datasets, those that have no copy. Prices an account does not get are not missing: they are not to be waited for.
  const missingOf = (names, { data, none }) => names.filter((name) => !data[name] && (none === null || !GATED.includes(name)));

  // A view with what the page is told of the market where the account gets no prices. A view that is kept has `noPrices: null`; what
  // is told of the market can change while nothing else does, so it is put on when asked for.
  const withMarket = (view, none) => (none === null ? view : { ...view, noPrices: gate.viewOf(view.accountId) });

  async function bank(accountId) {
    const account = store.get(accountId);
    if (!account) return null;

    // A book that cannot be read is told of by the portfolio.
    const [found, book] = await Promise.all([
      readFor(accountId, DATASET_NAMES), IRON_MODES.includes(account.mode) ? null : portfolioFiles.book.get(account).catch(() => null),
    ]);
    const { sections, less } = book === null ? { sections: account.sections, less: new Map() }
      : settledSections(account.sections, { offers: countedOffers(marketFile(accountId), book), stock: book.stock });

    // The view depends on nothing but the account with what its offers say of it, its market and the four datasets, and
    // each of those changes its revision, its answer or fetch time when its content does.
    // The fetch time in the key is what turns that second call into a new view.
    const said = less.size === 0 && sections.exchange === undefined ? null : [[...less], sections.exchange?.value.items];
    const key = JSON.stringify([account.id, account.revision, said, found.none, ...DATASET_NAMES.map((name) => fetchedAt(found.data[name]))]);
    if (viewCache?.key !== key) viewCache = { key, view: bankView({ ...account, sections }, less, found) };
    return withMarket(viewCache.view, found.none);
  }

  // A boss that could not be built: said once in the log, and kept for the list's count and
  // for selfCheck.
  function failure(key, error) {
    const message = messageOf(error);
    console.error(`Could not build the boss row ${key}:`, inLog(error));
    return { key, message };
  }
  const failureLine = ({ key, message }) => `${key}: the row could not be built: ${message}`;

  // The parsed pages of one copy of the gear tables, by title. Parsing reads no other dataset,
  // so they outlive a new item index.
  let parsedPages = { at: null, byTitle: new Map() };

  // gear: the gear-tables entry of the registry. → (title) → ParsedPage | null (no such page)
  function pagesOf(gear) {
    if (parsedPages.at !== gear.fetchedAt) parsedPages = { at: gear.fetchedAt, byTitle: new Map() };
    const { byTitle } = parsedPages;
    const entries = gear.value?.pages ?? {};
    return (title) => {
      if (!byTitle.has(title)) byTitle.set(title, Object.hasOwn(entries, title) ? parsePage(entries[title]) : null);
      return byTitle.get(title);
    };
  }

  // The same for the task pages of one copy of the slayer-tasks dataset. A task page is read
  // as a page without bucket rows: what it holds besides text is its example loadouts and its
  // inventories. A page whose text never arrived is no page.
  let parsedTaskPages = { at: null, byTitle: new Map() };

  // tasks: the slayer-tasks entry of the registry, or null. → (title) → ParsedPage | null
  function taskPagesOf(tasks) {
    if (!tasks) return () => null;
    if (parsedTaskPages.at !== tasks.fetchedAt) parsedTaskPages = { at: tasks.fetchedAt, byTitle: new Map() };
    const { byTitle } = parsedTaskPages;
    const entries = isObject(tasks.value?.pages) ? tasks.value.pages : {};
    return (title) => {
      if (!byTitle.has(title)) {
        const page = Object.hasOwn(entries, title) ? entries[title] : null;
        byTitle.set(title, typeof page?.content === 'string' ? parsePage({ ...page, tables: [] }) : null);
      }
      return byTitle.get(title);
    };
  }

  // What hangs on the datasets alone: the lookups every setup needs, the catalogue of bosses
  // and the Slayer catalogue. A dataset that has no copy is null in `data`; what it would have
  // said is left out (no setups without gear tables or equipment data, no requirements without
  // the Boss page, no Slayer category without the monster data), never guessed, and nothing
  // here throws for it.
  // → { index, groups, conditionIndex, classIndex, requiredIndex, sets, staffOrder, deathIndex, skilling, weaponOrder, specialOrder, gearOrder,
  //     monsters, taskLookups, bosses: Map<bossKey, BossEntry>, slayer: SlayerCatalogue,
  //     skillCatalogue: buildSkilling(), bossPage: [BossPageRow]|null,
  //     failed: [{ key, message }] }
  //   bossPage: the rows of the page Boss, null without boss-pages. deathIndex: the death table read
  //   against the index (buildDeathIndex), null where the tables hold none (the app ships one).
  async function buildShared(data) {
    const valueOf = (name) => data[name]?.value ?? null;
    const equipment = valueOf('equipment');
    const gear = data['gear-tables'];
    const monsters = valueOf('monsters');
    const bossPages = valueOf('boss-pages');

    // Without the item-index dataset the index is a partial one: gear still resolves by its
    // equipment name, item pages do not.
    const index = buildWikiItemIndex({
      itemRows: valueOf('item-index')?.rows ?? null,
      equipment,
      aliases: valueOf('aliases'),
      mapping: valueOf('mapping'),
    });
    const groups = resolveGroups(curated.wikiGroups, equipment, curated.itemEquivalents);
    const conditionIndex = buildConditionIndex(curated.itemConditions, index, curated.equipmentSets, groups);
    const classIndex = buildClassIndex(curated.consumableClasses, index);
    const lookups = {
      index,
      groups,
      conditionIndex,
      classIndex,
      // What a Slayer task asks of a setup, as item ids. A table that is missing reads as one
      // without rows; a row whose items the data at hand does not hold is left out.
      requiredIndex: buildRequiredIndex(curated.slayerRequiredItems ?? null, { index, classIndex, conditionIndex }),
      sets: resolveItemSets(curated.itemSets, index),
      staffOrder: resolveStaffOrder(curated.poweredStaffOrder, index),
      // What a player kill does to an item that cannot be traded (Wilderness plan 5.5). Only a setup
      // with a risk profile reads it, and the list builds none.
      deathIndex: buildDeathIndex(curated.deathItems ?? null, index),
      // What helps a skill, for the setups that are not fought (stage 3b part 2 plan, 4.3).
      skilling: buildSkillIndex(curated.skilling ?? null, index),
    };

    await yieldImpl();
    const gearIds = (wikiName, slot) => listIdsOfName(index, groups, wikiName, slot);
    const weaponIds = (wikiName) => gearIds(wikiName, 'weapon');
    const weaponOrder = buildWeaponOrder(weaponListsOf(gear?.value), weaponIds);
    const specialOrder = buildWeaponOrder(specialListsOf(gear?.value), weaponIds);
    await yieldImpl();
    const gearOrder = buildGearOrder(tablesOfGear(gear?.value), gearIds);
    for (const slot of ORDERED_SLOTS) {
      gearOrder.build(slot);
      await yieldImpl();
    }

    const sources = {
      // Without equipment data no wiki name is known to be gear, so no setup can be built.
      pages: gear && equipment ? pagesOf(gear) : null,
      monsters: monsters?.rows ?? null,
      bossPage: bossPages ? parseBossPage(bossPages.boss?.content) : null,
      ladder: bossPages ? parseLadder(bossPages.ladder?.content) : null,
      moneyMaking: null, // the rates are put on the rows of an account (buildRows)
      combatAchievements: valueOf('combat-achievements')?.tasks ?? null,
      env: { index, groups, conditionIndex, variantRules: curated.variantRules ?? null, categories: listOf(monsters?.categories) },
    };
    await yieldImpl();

    // One row of the boss table at a time: a row that throws costs that boss alone, and the
    // event loop gets its turn after each.
    const bosses = new Map();
    const failed = [];
    for (const [i, row] of listOf(curated.bossKeys?.rows).entries()) {
      try {
        const [entry] = buildCatalogue({ ...sources, bossKeys: { rows: [row] } }).bosses;
        if (!entry) throw new Error('the table row names no boss');
        bosses.set(entry.key, entry);
      } catch (error) {
        failed.push(failure(typeof row?.key === 'string' && row.key !== '' ? row.key : `row ${i + 1}`, error));
      }
      await yieldImpl();
    }

    // How a Slayer task is read: as a boss task of the boss table, or through the alias table as
    // a category of the monster data. Without that dataset the boss tasks are all that is known.
    const taskLookups = buildTaskLookups({
      bossKeys: curated.bossKeys,
      categories: listOf(monsters?.categories),
      aliases: curated.slayerTaskAliases ?? null,
    });

    // What a task of each category is shown with. Nothing of it is built here: the catalogue
    // reads a task page, and builds the entry of a category, when that entry is first asked
    // for. A title that is no gear page is looked for among the task pages; without the
    // slayer-tasks dataset a task page is found among the gear tables alone.
    const taskPages = taskPagesOf(data['slayer-tasks']);
    const slayer = createSlayerCatalogue({
      monsters: sources.monsters,
      categories: sources.env.categories,
      slayerTasks: valueOf('slayer-tasks'),
      gearTitles: listOf(gear?.value?.order),
      pages: sources.pages === null ? null : (title) => sources.pages(title) ?? taskPages(title),
      bosses: [...bosses.values()],
      aliases: curated.slayerTaskAliases ?? null,
      env: sources.env,
      // The monster pages the wiki marks as gone (travel-pages.json): no monster of a task.
      gonePages: curated.travelPages?.goneMonsterPages ?? null,
    });

    // The setups of the skills, each built when it is first asked for. Those GearScape puts together
    // from its own table need no gear page, but as any setup they need the equipment data.
    const skillCatalogue = buildSkilling({
      table: curated.skilling ?? null,
      skillIndex: lookups.skilling,
      pages: sources.pages,
      bossName: (key) => bosses.get(key)?.name ?? null,
      env: equipment ? sources.env : null,
    });

    return {
      ...lookups, weaponOrder, specialOrder, gearOrder, monsters: listOf(monsters?.rows), taskLookups, bosses, slayer, skillCatalogue, bossPage: sources.bossPage, failed,
    };
  }

  // What hangs on the account as well. Built at once are its setup context and what its Slayer
  // task is; everything else is made when it is first asked for, and kept: the call and the
  // summaries of a boss or of a Slayer activity (stageOfBoss, stageOfTask), the rows of the
  // list (rowsOf), a setup (setup). The context holds no prices: nothing here reads them, and
  // a setup is given the prices of its own moment. It holds the death index, which no call of
  // the list reads: those calls have no risk profile.
  // found: Found, of LIST_DATASETS or more.
  // → { shared, none, guides: guidesOf(), ctx, slayer, task: TaskFacts, kcOf,
  //     bosses: Map<bossKey, BossStage>, stages: Map<string, TaskStage>, rows, list, setups, progress, upgrades }
  async function buildAccount({ account, shared, found }) {
    const { index, groups, conditionIndex, classIndex, requiredIndex, sets, staffOrder, deathIndex, skilling, weaponOrder, specialOrder, gearOrder, monsters } = shared;
    // With what the monsters of a category can be harmed, where that is not everything.
    const combatClasses = curated.slayerCombatClasses ?? null;
    const ctx = createSetupContext({
      account, index, groups, conditionIndex, classIndex, requiredIndex, combatClasses, weaponOrder, specialOrder, gearOrder, staffOrder, sets, prices: null, monsters, deathIndex, skilling,
    });
    // Reading the task builds its entry of the Slayer catalogue, where that was not asked for yet.
    await yieldImpl();
    return {
      shared,
      none: found.none,
      guides: guidesOf(curated.bossKeys, found.data['money-making']?.value ?? null),
      ctx,
      slayer: sectionValue(account, 'slayer'),
      // A task whose entry cannot be built costs the task its setups, and the boss list
      // nothing: here it is read as a task without a tier. slayer() and the setup of the task
      // meet the same fault themselves, and reject with it.
      task: taskFacts(account, shared, (error) => console.error('Could not read the Slayer task:', inLog(error))),
      kcOf: (key) => (shared.bosses.has(key) ? killCount(shared.bosses.get(key), account) : null),
      bosses: new Map(),
      stages: new Map(),
      rows: null, // the promise of { rows, failed }, once the list was asked for
      list: null, // { mode, view }: the finished list view
      setups: { pricesAt: null, built: new Map(), ctx: null }, // the setups built with the prices of one fetch, and their context
      progress: null, // { key, promise }: the progress build, once progress was asked for (progressOf)
      upgrades: null, // { key, promise }: the list of Upgrades, once it was asked for (upgrades)
      upgradesShown: null, // { view, made, shown }: that list in the order of a progress build (inSteps)
    };
  }

  // The call of an activity for the account of a build, without a variant: the one place a
  // SetupCall is made. taskCtx: the task the setup is built as on, of which `own` says that it is not
  // known to be the account's. Where it is the account's (the activity is the task's own, one of its
  // choices, or a boss the task counts for besides), the setup is told of the task: who gave it and where, and that it must be done
  // in the Wilderness when Krystilia gave it or its location names the Wilderness
  // (wildernessTask, of the task facts). Where the activity is done, in
  // the Wilderness or on the way through it, is its own zone, else that of such a task (callZone).
  function callOf(built, activity, taskCtx) {
    const ownTask = taskCtx.onTask === true && taskCtx.own === undefined;
    const wildernessTask = ownTask && built.task.wilderness;
    return {
      activity,
      variant: null,
      taskCtx,
      kcOf: built.kcOf,
      ...callZone(activity, wildernessTask),
      wildernessTask,
      task: ownTask ? built.task.call : null,
      monster: null,
    };
  }

  // → BossStage: the call of one boss for the account and the summaries of its variants, made
  // when its row or its setup first asks, and kept. The row of the list, the setup and the
  // self check all read this one call, so that a row and the setup behind it cannot disagree.
  //   { entry, call, summaries, onTaskSummaries, failed: null }
  //     summaries: null for a boss without a setup. onTaskSummaries: the summaries with the
  //     task switched on by hand, made when a setup first asks.
  //   { entry, failed: { key, message } }   the call or the summaries threw
  //   null                                  the boss table has no such boss, or its row could not be built
  function stageOfBoss(built, key) {
    const entry = built.shared.bosses.get(key);
    if (!entry) return null;
    if (!built.bosses.has(key)) {
      let stage;
      try {
        const call = callOf(built, entry.activity, setupTaskOf(entry, bossOnTask(entry, built.slayer, built.shared.taskLookups)));
        stage = { entry, call, summaries: entry.activity ? summariseVariants(built.ctx, call) : null, onTaskSummaries: null, failed: null };
      } catch (error) {
        stage = { entry, failed: failure(key, error) };
      }
      built.bosses.set(key, stage);
    }
    return built.bosses.get(key);
  }

  // The rows of the boss list for the account of a build: a second build on top of it, which
  // only the list starts. → { rows: [BossRow], failed: [{ key, message }] }: the rows in the
  // order of the list, and what is not among them because building it threw.
  async function buildRows(built) {
    const rows = [];
    const failed = [...built.shared.failed];
    for (const entry of built.shared.bosses.values()) {
      const stage = stageOfBoss(built, entry.key);
      if (stage.failed) {
        failed.push(stage.failed);
      } else {
        try {
          rows.push({
            ...buildReadiness({ ...entry, guide: built.guides.get(entry.key) ?? null }, built.ctx, stage.call, stage.summaries),
            key: entry.key,
            name: entry.name,
            image: entry.image ?? null,
            wikiPage: entry.wikiPage,
            strategyPage: entry.strategyPage,
            activityId: bossActivityId(entry.key),
            hasSetup: entry.activity !== null,
            wilderness: zoneOfEntry(entry),
            // Of the account, also where the setup is for a task it is not on.
            onTask: stage.call.taskCtx.own ?? stage.call.taskCtx.onTask,
          });
        } catch (error) {
          failed.push(failure(entry.key, error));
        }
      }
      await yieldImpl();
    }
    return { rows: sortReadiness(rows), failed };
  }

  // Calls that need the rows while they are built wait for that build. One that fails is not
  // kept: the next call tries again.
  function rowsOf(built) {
    built.rows ??= buildRows(built).catch((error) => {
      built.rows = null;
      throw error;
    });
    return built.rows;
  }

  const sharedBuild = latestBuild(buildShared);
  const accountBuild = latestBuild(buildAccount);

  // data: what read() gave for SHARED_DATASETS, or for more. → the build of what hangs on those
  // datasets, kept until one of them has a new copy.
  const sharedKeyOf = (data) => JSON.stringify(SHARED_DATASETS.map((name) => fetchedAt(data[name])));
  const sharedFor = (data) => sharedBuild(sharedKeyOf(data), data);

  // found: Found, of LIST_DATASETS or more. → the build of the account on top of it. One is kept: that of the last account asked
  // about, with the gp rates and the market it was made with.
  async function accountFor(account, found) {
    const { data, none } = found;
    const shared = await sharedFor(data);
    const key = JSON.stringify([accountDataKey(account), sharedKeyOf(data), fetchedAt(data['money-making']), none]);
    return accountBuild(key, { account, shared, found });
  }

  // → BossListView | null (no such account)
  //   { accountId, noPrices, mode, bank: { known, at, source }, missing: [datasetName], dataAt: { [datasetName]: ms|null },
  //     rows: [BossRow], errors }
  // BossRow: the ReadinessResult of the boss with key, name, image (the wiki file of its picture,
  // the catalogue's `image`, null for none), wikiPage, strategyPage, activityId, hasSetup,
  // wilderness ({ zone: 'in'|'approach', minLevel, maxLevel }|null: where the boss is fought,
  // as its entry has it; a mark, no figure, and nothing the row's state hangs on) and onTask
  // (whether the account's Slayer task is a task for the boss: true, false or 'unknown').
  // missing and dataAt speak of the list datasets. errors counts the rows of the boss table
  // that are not in `rows` because building them threw. The list judges every boss by the
  // account's own Slayer task and never builds a whole setup.
  async function bosses(accountId) {
    const account = store.get(accountId);
    if (!account) return null;

    const found = await readFor(accountId, LIST_DATASETS);
    const built = await accountFor(account, found);
    const { rows, failed } = await rowsOf(built);
    const mode = settings.get().setupMode;
    // Kept, so that a view that asks again while nothing changed gets the same object.
    if (built.list?.mode !== mode) {
      const { ownership } = built.ctx;
      built.list = {
        mode,
        view: {
          accountId: account.id,
          noPrices: null,
          mode,
          bank: { known: ownership.bankKnown, at: ownership.bankAt, source: ownership.bankSource },
          missing: missingOf(LIST_DATASETS, found),
          dataAt: Object.fromEntries(LIST_DATASETS.map((name) => [name, fetchedAt(found.data[name])])),
          rows,
          errors: failed.length,
        },
      };
    }
    return withMarket(built.list.view, found.none);
  }

  // What an activity id of a Slayer task, of a special monster or of a skill names, over one build of
  // the datasets. → { id, kind: 'slayerTask'|'monster'|'skilling', title, activity: Activity|null,
  //                   entry: SlayerEntry|null } | null (the data has no such activity)
  // A task whose setup cannot be built (the gear tables or the wiki's general page are missing)
  // is still that task, with activity null, and so is a skilling place whose page has no gear table;
  // the strategy page of a monster that cannot be built is no activity. An id is taken as the
  // catalogue writes it and in no other spelling.
  function subjectOf(shared, activityId) {
    if (typeof activityId !== 'string') return null;
    if (activityId === UNKNOWN_ACTIVITY) {
      const entry = shared.slayer.unknown();
      return { id: activityId, kind: 'slayerTask', title: entry.activity?.title ?? UNKNOWN_TITLE, activity: entry.activity, entry };
    }
    if (activityId.startsWith(SLAYER_PREFIX)) {
      const entry = shared.slayer.entry(activityId.slice(SLAYER_PREFIX.length));
      if (entry === null || slayerActivityId(entry.category) !== activityId) return null;
      return { id: activityId, kind: 'slayerTask', title: entry.category, activity: entry.activity, entry };
    }
    if (activityId.startsWith(SKILLING_PREFIX)) {
      const found = shared.skillCatalogue.activity(activityId);
      return found === null ? null : { id: activityId, kind: 'skilling', title: found.title, activity: found.activity, entry: null };
    }
    const activity = shared.slayer.activity(activityId)?.activity ?? null;
    return activity === null || activity.id !== activityId ? null : { id: activityId, kind: 'monster', title: activity.title, activity, entry: null };
  }

  // → TaskStage { call, summaries }: the call of a Slayer, monster or skilling activity for the account
  // and the summaries of its variants, made when a setup first asks, and kept. monster: the
  // monster page picked for a task. It counts for the activity of a task alone, and only when
  // it is a monster page of that task; what a task asks of a setup can hang on it, so the
  // summaries are kept per monster.
  function stageOfTask(built, subject, monster) {
    const { activity, entry } = subject;
    const picked = activity.kind === 'slayerTask' && listOf(entry?.monsterPages).some((page) => page.page === monster) ? monster : null;
    const key = JSON.stringify([activity.id, picked]);
    if (!built.stages.has(key)) {
      const call = { ...callOf(built, activity, taskOfSetup(built.task, subject)), monster: picked };
      built.stages.set(key, { call, summaries: summariseVariants(built.ctx, call) });
    }
    return built.stages.get(key);
  }

  // What setup() and selfCheck() build an activity from, for the account of a build.
  // → { id, kind, title, activity: Activity|null, call, summaries, switched, canSwitch } | null
  //   null: the data has no activity of that id. activity null: there is one, and no setup
  //   for it; call and summaries are then null too.
  //   switched: the task was switched on by hand (a boss alone). canSwitch: the activity is a
  //   boss that can be a Slayer task and can be fought without one (canSwitchTask()).
  // Throws for a boss whose row of the table, call or summaries could not be built, with the
  // line the log has; whatever else throws here is the fault itself.
  function stageOf(built, activityId, { onTask = false, monster = null } = {}) {
    const key = bossKeyOf(activityId);
    if (key === null) {
      const subject = subjectOf(built.shared, activityId);
      if (subject === null) return null;
      const { id, kind, title, activity } = subject;
      const stage = activity === null ? { call: null, summaries: null } : stageOfTask(built, subject, monster);
      return { id, kind, title, activity, ...stage, switched: false, canSwitch: false };
    }

    // A boss whose row could not be built is not "no such boss".
    const broken = built.shared.failed.find((entry) => entry.key === key);
    if (broken) throw new Error(failureLine(broken));
    const boss = stageOfBoss(built, key);
    if (!boss) return null;
    if (boss.failed) throw new Error(failureLine(boss.failed));

    const { entry, call } = boss;
    const subject = { id: bossActivityId(entry.key), kind: 'boss', title: entry.name, activity: entry.activity, canSwitch: canSwitchTask(entry) };
    if (!entry.activity) return { ...subject, call: null, summaries: null, switched: false };
    // The account's own task says more than the switch does (it may be matched through a
    // Slayer category), so the switch only counts while the account is not on such a task. A boss
    // that is only fought on a task is on it already, and has no switch.
    const switched = onTask === true && call.taskCtx.onTask !== true;
    if (!switched) return { ...subject, call, summaries: boss.summaries, switched };
    const task = { ...call, taskCtx: { onTask: true, taskName: entry.name, category: null } };
    // On a task other items are picked, so the summaries of the list are not those of this
    // setup: the strip and the reason of the variant are worked out for the task as well.
    boss.onTaskSummaries ??= summariseVariants(built.ctx, task);
    return { ...subject, call: task, summaries: boss.onTaskSummaries, switched };
  }

  // The setups built with the prices of one fetch, for the account of a build: what setup() and
  // selfCheck() keep. A new fetch of prices starts a new map.
  function setupsOf(built, prices) {
    if (built.setups.pricesAt !== fetchedAt(prices)) built.setups = { pricesAt: fetchedAt(prices), built: new Map(), ctx: null };
    return built.setups.built;
  }

  // The setup context with the prices of one fetch, for the account of a build: one object for as
  // long as the setups of that fetch are kept (setupsOf()), so the bank walks of the tables that the
  // role book of switches.js keeps per context (the stand-ins, the set tabs) are walked once for all
  // the setups of an activity, not again for each one asked for. noPricesWhy: why it holds no prices though they were
  // downloaded ('hardcore' or 'unknown'), else null.
  function contextOf(built, prices) {
    setupsOf(built, prices);
    built.setups.ctx ??= { ...built.ctx, prices: prices?.value ?? null, noPricesWhy: built.none };
    return built.setups.ctx;
  }

  // What a setup of a stage is built from with the settings of now (Wilderness plan D4, D17): the
  // call with its risk profile (riskProfile(): none outside the Wilderness, where the call stays
  // the stage's), and the summaries its strip, its default variant, chosen.by and VARIANT_DEFAULT
  // read. With the switch on those are worked out under the rule, with the prices of `ctx`, and
  // kept among the setups of that fetch under a key of the activity, the on-task switch, the
  // monster and the profile. With the switch off, and without a profile, they are the stage's,
  // which the list reads too: the list is built without prices and without the rule.
  // stage: what stageOf() gave, with an activity. ctx: the context with prices. kept: setupsOf().
  // current: what settings.get() answers. → { call, summaries, profile: RiskProfile|null }
  function withProfile(stage, ctx, kept, current) {
    const profile = riskProfile(stage.call, current);
    if (profile === null) return { call: stage.call, summaries: stage.summaries, profile };
    const call = { ...stage.call, risk: profile };
    if (profile.on !== true) return { call, summaries: stage.summaries, profile };
    const key = JSON.stringify(['summaries', stage.activity.id, stage.switched === true, stage.call.monster ?? null, profile.kept, profile.limit, profile.on]);
    if (!kept.has(key)) kept.set(key, summariseVariants(ctx, call));
    return { call, summaries: kept.get(key), profile };
  }

  // What to pray against what a setup is fought for (the prayer rulings): the boss's row of the
  // curated table, else the rule over what its monsters attack with, a task's monster picked for it
  // alone; with the account's Prayer level. → PrayerAnswer of bosses/prayers.js, or null (a skill).
  function prayerOf(built, stage) {
    if (stage.kind === 'skilling') return null;
    const key = bossKeyOf(stage.id);
    const monsters = key !== null ? built.shared.bosses.get(key)?.monsters : subjectOf(built.shared, stage.id)?.entry?.monsters ?? built.ctx.monstersOf(stage.activity);
    const level = prayerLevelOf(sectionValue(built.ctx.account, 'skills'));
    return prayerAnswer({ row: prayerRowOf(curated.bossPrayers ?? null, key), monsters, picked: stage.call?.monster ?? null, level });
  }

  // → SetupView | null (no such account, or no activity with that id)
  //   { accountId, noPrices, activity: { id, kind, title, pages: [{ title, role, revid, checkedAt, stale }] }, mode,
  //     variants: [VariantSummary | TabSummary], chosen: { variantId, by: 'default'|'user'|'asked' } | null,
  //     result: SetupResult|null, extras: [InventoryResult & { from }], taskSwitch: boolean,
  //     unusable: [itemId], missing: [datasetName], prayer: PrayerAnswer|null,
  //     pouchNote: { spellbook, purpose } | null, liveIds: [itemId] }
  // prayer: what to pray against it (prayerOf), in both modes and also where it has no setup.
  // pouchNote: the curated spellbook the boss's rune pouch is for and what its spells do
  //   (bosses/pouchNote.js), or null; a non-boss activity has none.
  // magicUsage: how Magic is used in this setup — the attack style, weapon or spells, each spell's
  //   purpose/when and its rune cost, for a boss or a Slayer category (bosses/magicUsage.js), or null
  //   where the setup is not a Magic/rune-pouch one; the renderer shows the "MAGIC USAGE" section.
  // liveIds: the ids the account has worn or in its inventory right now (owned.js liveIds), so the
  //   renderer can mark what the player is already holding; empty when the "live gear" setting is off.
  // activityId: `boss:<key>`, `slayer:<category>`, `slayer:unknown`, `monster:<slug>` or
  // `skilling:<skill or place>`. activity.kind is 'boss', 'slayerTask', 'monster' or 'skilling'.
  // variants: the summaries of the activity's variants, then in "From my bank" the set tabs the
  //   call offers (setTabsOf(); the set alternative plan, 5.5), none with a risk profile.
  // extras: the inventories of the wiki page that are shown below those of the variant, from
  //   otherInventories(). taskSwitch: whether the switch "I am on a Slayer task for this boss"
  //   changes anything: the activity is a boss that can be a Slayer task and can be fought without
  //   one, and the variant lists a task-only item.
  // The variant is the one asked for when the activity has it, else the one the account chose,
  // else the default. A set tab is asked for and stored by its id (D22): in bank mode an offered
  // tab is built as the tab on its base, and chosen.variantId is the tab's id; in Recommended its
  // base is shown; a tab that is not offered is no request, and stored it is no choice (D32). A
  // tab is never the default. Each setup, and the inventories below it, is kept under the id of
  // the setup on screen, the tab's or the variant's (D31).
  // onTask true is the switch "I am on a Slayer task for this boss"; it counts
  // for a boss alone. A Slayer activity is built as on its task, and so is a boss that is only fought on
  // one; a monster activity is on task when the account's current task is a task for it. monster: the monster page picked
  // in the Slayer view; it counts for a task's own activity, when it is a monster of the task.
  // An activity without a setup (the wiki has no gear table for it, or the data is missing)
  // has result null. A setup that cannot be built rejects the call; nothing of it is kept.
  // A Wilderness activity (the call has a zone) is built with the risk profile of the settings
  // (withProfile): the result, its extras and, with the switch on, its variants are those of the
  // profile, each kept under a key that holds it, so a change of a setting or of the switch gives
  // a new setup and a change back the one kept. With the switch on and no prices, the result in "From
  // my bank" is held back: it says why (result.withheld) and holds no item, and extras is [].
  async function setup(accountId, { activityId, variantId = null, onTask = false, monster = null } = {}) {
    const account = store.get(accountId);
    if (!account) return null;

    // Paid data is withheld while the account is locked. A paid boss's whole setup resolves to a
    // distinct { locked: true }, not the null/empty "no gear" return, so the renderer shows an
    // unlock nudge rather than a "no setup" message. A taste boss and every non-boss activity pass.
    const unlocked = isUnlocked();
    if (!unlocked && isPaidBoss(activityId)) return { locked: true };

    const found = await readFor(accountId, SETUP_DATASETS);
    const built = await accountFor(account, found);
    const stage = stageOf(built, activityId, { onTask, monster });
    if (!stage) return null;

    const { activity, switched } = stage;
    const current = settings.get();
    const mode = current.setupMode;
    const view = withMarket({
      accountId: account.id,
      noPrices: null,
      activity: { id: stage.id, kind: stage.kind, title: stage.title, pages: [] },
      mode,
      variants: [],
      chosen: null,
      result: null,
      extras: [],
      taskSwitch: false,
      unusable: [...listOf(account.manual?.unusable)],
      missing: missingOf(SETUP_DATASETS, found),
      prayer: prayerOf(built, stage),
      pouchNote: pouchNoteOf(bossKeyOf(stage.id)),
      magicUsage: magicUsageOf(magicUsageKeyOf(stage.id)),
      // The live-gear glow is paid: a locked account gets no liveIds on any setup, taste boss or
      // skilling included. Only an unlocked account carries them (empty when the glow is off).
      ...(unlocked ? { liveIds: current.liveGear === false ? [] : [...liveIds(account, built.shared.sets)] } : {}),
    }, found.none);
    if (!activity) return view;

    const { prices } = found.data;
    const kept = setupsOf(built, prices);
    const once = (id, build) => {
      if (!kept.has(id)) kept.set(id, build());
      return kept.get(id);
    };
    const ctx = contextOf(built, prices);
    const { call, summaries, profile } = withProfile(stage, ctx, kept, current);

    // What a setup of the activity hangs on besides its variant and the mode: the on-task switch,
    // the monster, and the risk profile where it has one.
    const asked = [activity.id, switched, call.monster, ...(profile === null ? [] : [profile.kept, profile.limit, profile.on])];
    // The set tabs the call offers, worked out once for it (the set alternative plan, 5.5, D31);
    // none in Recommended.
    const tabs = mode === 'bank' ? once(JSON.stringify(['tabs', ...asked]), () => offeredTabs(ctx, call, summaries, mode, profile)) : [];
    const shown = defaultVariantId(activity, summaries, account, { mode, tabs });
    const { variant, tab } = setupNamed(activity, tabs, mode, variantId) ?? setupNamed(activity, tabs, mode, shown.variantId);
    // The setup on screen: a tab by its id, else its variant. A tab is never the default (D18).
    const onScreen = tab?.id ?? variant.id;
    const isDefault = tab === null && summaries.some((summary) => summary.isDefault && summary.id === variant.id);
    const by = shown.by === 'user' && shown.variantId === onScreen ? 'user' : isDefault ? 'default' : 'asked';

    // Every build of bank mode is handed the tabs the call offers, so a table names its own.
    const forSetup = { ...call, variant, summaries, ...(mode === 'bank' ? { tabs } : {}), ...(tab === null ? {} : { tab }) };
    const result = once(JSON.stringify(['setup', ...asked, mode, onScreen]), () => buildSetup(ctx, forSetup, mode));
    // The inventories below take their stand-ins from what the setup on screen wears and carries
    // (the set alternative plan, D9 and 5.1), and what they say they carry to the Wilderness
    // leaves out the special-attack weapons it carries, which its figure counts. In Recommended
    // nothing is worn or carried.
    const carried = mode === 'bank' ? listOf(result.special) : [];
    const worn = mode === 'bank' ? wornIds(result.slots) : [];

    return {
      ...view,
      activity: {
        id: activity.id,
        kind: activity.kind,
        title: activity.title,
        pages: activity.wikiPages.map((page) => ({ title: page.title, role: page.role, revid: page.revid, checkedAt: page.fetchedAt, stale: page.stale })),
      },
      // The activity's own setups, then the tabs offered (the strip puts each after its table).
      variants: tabs.length === 0 ? summaries : once(JSON.stringify(['variants', ...asked]), () => [...summaries, ...tabs]),
      chosen: { variantId: onScreen, by },
      result,
      // The inventories of the page that are not the variant's own. In bank mode they hang on
      // the setup on screen, a tab or a table, whose worn and carried items their stand-ins leave
      // out (D31). In Recommended a variant that has an inventory gets those that belong to no
      // variant, which are the same for all of them.
      extras: once(
        JSON.stringify(['extras', ...asked, mode, mode === 'bank' ? onScreen : variant.inventories.length === 0 || profile !== null ? variant.id : null]),
        () => otherInventories(ctx, { ...call, variant, ...(tab === null ? {} : { tab }) }, mode, { carried, worn }),
      ),
      taskSwitch: stage.canSwitch && listsTaskOnly(built.ctx, variant),
    };
  }

  // Stores the variant the user opened as the account's choice for the activity, of whatever
  // kind it is, or the set tab (by its id, D22). → true when the activity has the variant, or the
  // base of the tab and its set is one of the sets table (choosable()), and the choice is stored;
  // else false.
  async function chooseVariant(accountId, activityId, variantId) {
    if (!store.get(accountId)) return false;
    const shared = await sharedFor(await read(SHARED_DATASETS));
    const key = bossKeyOf(activityId);
    const activity = key === null ? subjectOf(shared, activityId)?.activity : shared.bosses.get(key)?.activity;
    if (!activity || !choosable(activity, shared.conditionIndex, variantId)) return false;

    // Read after the wait, so a choice that was stored meanwhile is built on, not lost.
    const choices = store.get(accountId)?.manual?.variantChoice ?? {};
    if (own(choices, activity.id) === variantId) return true;
    const stored = await store.setManual(accountId, { variantChoice: { ...choices, [activity.id]: variantId } });
    // The store refuses a map that has grown too long as a whole.
    return own(stored?.manual?.variantChoice, activity.id) === variantId;
  }

  // Stores which setup of its current task the account wants to see: the task's own
  // ('generic'), or one of the bosses and special monsters the task offers (an activity id).
  // → true when the account has a task, the choice is one slayer() offers for it and it is
  // stored, under the key of the task; else false. A choice the task does not offer is never
  // stored: the id comes from the page.
  async function chooseSlayerSetup(accountId, choice) {
    if (!store.get(accountId)) return false;
    // A paid boss's setup is withheld while the account is locked, so choosing it is refused the
    // same way an invalid choice is: nothing is stored. A taste boss and the task's own setup pass.
    if (!isUnlocked() && isPaidBoss(choice)) return false;
    const shared = await sharedFor(await read(SHARED_DATASETS));
    // Read after the wait: the task is the one the account has now.
    const account = store.get(accountId);
    if (!account) return false;
    // A task whose entry cannot be built offers nothing.
    const task = taskFacts(account, shared, () => {});
    if (task.key === null || !task.choices.some((offered) => offered.id === choice)) return false;

    const choices = account.manual?.slayerVariant ?? {};
    if (own(choices, task.key) === choice) return true;
    const stored = await store.setManual(accountId, { slayerVariant: { ...choices, [task.key]: choice } });
    return own(stored?.manual?.slayerVariant, task.key) === choice;
  }

  // --- The skills (stage 3b part 2 plan, 5.1) ----------------------------------------------------

  // → SkillsView | null (no such account)
  //   { accountId, bank: { known, at, source }, missing: [datasetName],
  //     skills: [{ key, name, level, tool: RefView|null, places }] }: skillsView(). Every skill of the table,
  //   also while the app has no wiki data: then without a tool.
  async function skills(accountId) {
    const account = store.get(accountId);
    if (!account) return null;
    const found = await readFor(accountId, LIST_DATASETS);
    const { ctx, shared } = await accountFor(account, found);
    const { bankKnown, bankAt, bankSource } = ctx.ownership;
    return {
      accountId: account.id,
      bank: { known: bankKnown, at: bankAt, source: bankSource },
      missing: missingOf(LIST_DATASETS, found),
      ...skillsView({ catalogue: shared.skillCatalogue, ctx }),
    };
  }

  // → SkillView | null (no such account, or no such skill)
  //   { accountId, skill, level, guide, choices, next, house, methods, goal: Reason|null, missing: [datasetName] }:
  //   skillView(), with what the next level to train for completes (SKILL_GOAL).
  async function skill(accountId, key) {
    const account = store.get(accountId);
    if (!account) return null;
    const found = await readFor(accountId, SETUP_DATASETS);
    const { data } = found;
    const built = await accountFor(account, found);
    const view = skillView(key, {
      catalogue: built.shared.skillCatalogue,
      ctx: contextOf(built, data.prices),
      reqCtx: reqContext(built.ctx, { kcOf: built.kcOf }),
      bossOf: (boss) => built.shared.bosses.get(boss) ?? null,
      pagesHeld: Boolean(data['gear-tables'] && data.equipment),
    });
    if (view === null) return null;
    return { accountId: account.id, ...view, goal: await skillGoalOf(account, found, key), missing: missingOf(LIST_DATASETS, found) };
  }

  let saidSkillGoal = false; // a fault of the goals was said once

  // What the next level of a skill completes: the first of the steps Next steps says of it (GOAL_SKILL), and
  // how many more there are; null without such a goal. The page of a skill has its setups to show: it does
  // not wait for the first copy of the progress datasets, and progress failing costs it this one line.
  async function skillGoalOf(account, found, key) {
    try {
      const held = await read(PROGRESS_DATASETS, { wait: false });
      if (Object.values(held).some((entry) => !entry)) return null;
      const { goals } = await progressOf(account, { ...found, data: { ...found.data, ...held } });
      const said = goals.find((each) => each.id === `skill:${key}`)?.extra.find((line) => line.code === 'GOAL_SKILL')?.params;
      if (said === undefined) return null;
      const more = said.items.length - 1 + (said.more ?? 0);
      return reason('SKILL_GOAL', { skill: said.skill, level: said.level, goal: said.items[0], ...(more > 0 ? { more } : {}) });
    } catch (error) {
      if (!saidSkillGoal) console.error('Could not work out the goal of a skill:', inLog(error));
      saidSkillGoal = true;
      return null;
    }
  }

  // --- Upgrades (stage 3b part 2 plan, 5.1 and 6; the rulings of 2026-12-12) -------------------

  // The milestones of the progress catalogue, of which the list reads which item each gives (ruling 9).
  // They need the curated table and the item index alone: the page does not wait for the progress
  // datasets. Kept per build of the datasets.
  const milestonesBuilt = new WeakMap();
  function milestonesOf(shared) {
    if (!milestonesBuilt.has(shared)) {
      const { milestones } = buildProgressCatalogue({
        quests: null, questList: null, pages: null, caTasks: null, milestones: curated.milestones ?? null, questNames: curated.questNames ?? null, bossKeys: curated.bossKeys ?? null, index: shared.index,
      });
      milestonesBuilt.set(shared, listOf(milestones));
    }
    return milestonesBuilt.get(shared);
  }

  // The places of the list, as the boss list and the setups work them out: every boss of the catalogue
  // in its order with the state of its row, and the wiki's general Slayer setup, each with the call and
  // the summaries a setup of it opens with (withProfile). A boss whose row could not be built is none, nor
  // is a place whose setups are held back (withheldFor()): nobody could check what is worn there, so no
  // item is an upgrade for it or needed at it.
  async function placesFor(built, ctx, kept, current) {
    const { rows } = await rowsOf(built);
    const states = new Map(rows.map((row) => [row.key, row.state]));
    const bosses = [];
    for (const entry of built.shared.bosses.values()) {
      if (!states.has(entry.key) || !entry.activity) continue;
      const asked = withProfile(stageOf(built, bossActivityId(entry.key)), ctx, kept, current);
      if (withheldFor(ctx, asked.call) === null) bosses.push({ entry, state: states.get(entry.key), ...asked });
    }
    let slayer = null;
    try {
      const stage = stageOf(built, GENERAL_SLAYER);
      const asked = stage?.activity ? withProfile(stage, ctx, kept, current) : null;
      if (asked !== null && withheldFor(ctx, asked.call) === null) slayer = asked;
    } catch (error) {
      // The list goes on without it; the Slayer view says the same fault where it is opened.
      console.error("Could not read the wiki's general Slayer setup for Upgrades:", inLog(error));
    }
    return placesOf(bosses, slayer);
  }

  // The list of an account: built when it is first asked for, and kept on the build of the account under
  // the fetch of the prices, the account's mode and the settings of the Wilderness rule (ruling 10). The
  // build of the account is made again when accountDataKey() changes: the levels, the quests and quest
  // points, the diaries, the Combat Achievements, the Slayer task, the activities, the kill counts and
  // personal bests, the bank (and when and whence it was read), the inventory, what is worn, the storage
  // and the marks. A sync that changes no more than the inventory builds the list again too: what is
  // carried or worn is held like what is in the bank, and is offered nothing. Next steps orders the items to
  // earn when the list is asked for (inSteps()). Calls that ask while it is built wait for that build; one
  // that fails is not kept. It yields to the event loop after every boss.
  async function upgradesView(account, found, built, current) {
    const { prices } = found.data;
    const { bankKnown, bankAt, bankSource } = built.ctx.ownership;
    const kept = setupsOf(built, prices);
    const ctx = contextOf(built, prices);
    const places = bankKnown === true ? await placesFor(built, ctx, kept, current) : [];
    const model = await buildUpgrades({
      // The mode is read from the account of now: it is no part of the key of the build.
      ctx: { ...ctx, account },
      places,
      wear: curated.wearRequirements ?? null,
      milestones: milestonesOf(built.shared),
      gp: buildOwnedPool(account, NO_ITEMS, {}).gp,
      yieldImpl,
    });
    return {
      accountId: account.id,
      noPrices: null,
      bank: { known: bankKnown, at: bankAt, source: bankSource },
      missing: missingOf(SETUP_DATASETS, found),
      pricesAt: fetchedAt(prices),
      places: places.length,
      ...model,
    };
  }

  // The list of a build with its items to earn in the order of Next steps as it is now (earnInSteps()). The
  // progress build is kept under a key of its own, which holds the experience too: a sync that changes no
  // more than that orders the list again, and does not build it again. The same object while neither
  // changes. Where Next steps cannot be made, the items to earn stand by their score and say nothing of it.
  async function inSteps(account, built, view) {
    let made = null;
    try {
      made = await progressOf(account, await readFor(account.id, PROGRESS_READ));
    } catch (error) {
      console.error('Could not read Next steps for Upgrades:', inLog(error));
    }
    if (built.upgradesShown?.view !== view || built.upgradesShown.made !== made) {
      const stepOf = made === null ? () => null : (goalId) => made.listed.get(goalId)?.group ?? null;
      built.upgradesShown = { view, made, shown: earnInSteps(view, stepOf) };
    }
    return built.upgradesShown.shown;
  }

  // → UpgradesView | null (no such account)
  //   { accountId, noPrices, bank: { known, at, source }, missing: [datasetName], pricesAt: ms|null, places: number,
  //     ...UpgradesModel }: buildUpgrades() over the places of placesFor(), the items to earn in the order of
  //   Next steps (inSteps()). places: how many the list was made over (0 for a bank that is not known). The
  //   list is the same object until something it reads changes.
  async function upgrades(accountId) {
    const account = store.get(accountId);
    if (!account) return null;
    // Upgrades is a paid view and its list is built from the gear of every boss, paid ones included:
    // a locked account is answered before any of that is built.
    if (!isUnlocked()) return { locked: true };
    const found = await readFor(accountId, SETUP_DATASETS);
    const built = await accountFor(account, found);
    const current = settings.get();
    const key = JSON.stringify([fetchedAt(found.data.prices), account.mode ?? null, current.wildernessKept ?? null, current.wildernessLimit ?? null, listOf(current.wildernessRiskOff)]);
    if (built.upgrades?.key !== key) {
      const promise = upgradesView(account, found, built, current).catch((error) => {
        if (built.upgrades?.promise === promise) built.upgrades = null;
        throw error;
      });
      built.upgrades = { key, promise };
    }
    return withMarket(await inSteps(account, built, await built.upgrades.promise), found.none);
  }

  // --- Getting there (plan 5.7) ----------------------------------------------------------------

  // The datasets Getting there reads: those of the list, which a call waits for as every view
  // does, and travel-pages, which it does not wait for (TRAVEL_PAGES): until its first copy is
  // held the view names it as missing, and the data-status event of its arrival makes the view
  // ask again.
  async function readTravel(accountId) {
    const [found, pages] = await Promise.all([readFor(accountId, LIST_DATASETS), registry.get(TRAVEL_PAGES, { wait: false })]);
    return { ...found, data: { ...found.data, [TRAVEL_PAGES]: pages } };
  }

  // What the datasets say of places and routes (buildTravelShared), built on the first call that
  // needs it after one of them changed, and kept until another does (D21). Nothing of it hangs
  // on an account: a view is worked out from it on every call.
  let travelShared = null; // { key, shared, value }

  // data: that of what readTravel() gave. shared: the build of those datasets (buildShared).
  function travelSharedFor(data, shared) {
    const key = JSON.stringify([sharedKeyOf(data), fetchedAt(data[TRAVEL_PAGES])]);
    if (travelShared?.key !== key || travelShared.shared !== shared) {
      const value = buildTravelShared({
        bossPage: shared.bossPage,
        catalogue: shared.bosses,
        slayer: shared.slayer,
        gearTables: data['gear-tables']?.value ?? null,
        slayerTasks: data['slayer-tasks']?.value ?? null,
        travelPages: data[TRAVEL_PAGES]?.value ?? null,
        tables: { transports: curated.transports ?? null, travelPages: curated.travelPages ?? null },
        index: shared.index,
        // The app holds no list of the wiki's quests: a way's condition and a place's note name a
        // quest by a link alone.
        quests: null,
      });
      travelShared = { key, shared, value };
    }
    return travelShared.value;
  }

  // What an activity id names for Getting there, over the build of an account: a boss of the
  // boss table, or a Slayer category of the catalogue, with the account's task where that is a
  // task of the category (Konar's area counts on that task alone, D17). An id is taken as the
  // catalogue writes it and in no other spelling. → { subject, task: TaskFacts|null } | null (the
  // data has no such boss or category; the setup of a task without data and the strategy page of
  // a special monster are fought nowhere of their own). Throws for a boss whose row of the table
  // could not be built, with the line the log has.
  function travelSubjectOf(built, activityId) {
    const { shared, task } = built;
    const key = bossKeyOf(activityId);
    if (key !== null) {
      const broken = shared.failed.find((entry) => entry.key === key);
      if (broken) throw new Error(failureLine(broken));
      return shared.bosses.has(key) ? { subject: { kind: 'boss', key }, task: null } : null;
    }
    if (typeof activityId !== 'string' || activityId === UNKNOWN_ACTIVITY || !activityId.startsWith(SLAYER_PREFIX)) return null;
    const entry = shared.slayer.entry(activityId.slice(SLAYER_PREFIX.length));
    if (entry === null || slayerActivityId(entry.category) !== activityId) return null;
    const onIt = task.resolved.kind === 'category' && task.category === entry.category;
    return { subject: { kind: 'task', category: entry.category }, task: onIt ? task : null };
  }

  // → TravelView | null (no such account, or an id that names no subject; plan 5.6)
  // activityId: 'boss:<key>' or 'slayer:<category>'. monster: the monster page picked for a Slayer
  // task; one that is no monster page of the task, and any for a boss, is ignored. The view is
  // worked out from the account as it is, with what the account holds (the owned counts, whether
  // the pool is complete) and its marks of "I have this". Throws only on a fault of the code, or
  // for a boss whose row of the table could not be built.
  async function travel(accountId, { activityId, monster = null } = {}) {
    const account = store.get(accountId);
    if (!account) return null;

    // Getting there is paid: a paid boss's routes are withheld while the account is locked, with
    // the same { locked: true } signal setup uses. A taste boss and a Slayer category pass.
    if (!isUnlocked() && isPaidBoss(activityId)) return { locked: true };

    const found = await readTravel(accountId);
    const { data } = found;
    const built = await accountFor(account, found);
    const subject = travelSubjectOf(built, activityId);
    if (subject === null) return null;
    const view = buildTravel(travelSharedFor(data, built.shared), {
      subject: subject.subject,
      monster: typeof monster === 'string' ? monster : null,
      account,
      reqCtx: reqContext(built.ctx, { kcOf: built.kcOf }),
      task: subject.task,
    });
    // Of the datasets the view names as missing, those whose download runs now (the first copy of
    // travel-pages after a start): the card says they are still downloading, not that they are
    // not there (D26).
    return { ...view, loading: view.missing.filter(registry.loading) };
  }

  // The activities whose way could not be worked out for the hint, so that each is said once.
  const loggedHints = new Set();

  // The hint of Getting there on the task strip (SlayerView.travelHint, plan 5.1): ROUTE_HINT of
  // the first place with a suggested way, for the task's own activity (a boss task's is the
  // boss's) and no monster; null without one. Getting there failing costs the view its hint alone.
  async function hintOf(accountId, activityId) {
    if (activityId === null || activityId === UNKNOWN_ACTIVITY) return null;
    // The hint is the task strip's bit of Getting there, which is paid: a paid boss task shows no
    // route hint while the account is locked. A taste boss task and a Slayer category keep theirs.
    if (!isUnlocked() && isPaidBoss(activityId)) return null;
    try {
      return travelHint(await travel(accountId, { activityId }));
    } catch (error) {
      if (!loggedHints.has(activityId) && loggedHints.size < MAX_LOGGED_NAMES) {
        loggedHints.add(activityId);
        console.error(`Could not work out the way to ${activityId}:`, inLog(error));
      }
      return null;
    }
  }

  // The names of tasks without data that were logged, so that each is said once in a session.
  const loggedNames = new Set();

  // A task name that is no boss task, no alias and no category: logged with its name, so that
  // the alias table can be extended.
  function logUnknown(task) {
    if (loggedNames.has(task.key) || loggedNames.size >= MAX_LOGGED_NAMES) return;
    loggedNames.add(task.key);
    console.warn('Slayer task without data:', task.name);
  }

  // account: an account. task: its TaskFacts. → the SlayerView of the account without its travelHint
  // (null here) and its missing datasets: what slayer() shows, and what the pinned goal of Next steps
  // reads (D20). The task is the one the account holds now, with what is left of it.
  function slayerViewOf(account, task) {
    const view = { accountId: account.id, state: 'noSection', source: null, at: null, points: null, streak: null, unlocks: null, task: null, travelHint: null };
    const { state } = task;
    if (state.state === 'noSection') return view;

    const value = sectionValue(account, 'slayer');
    const section = account.sections.slayer;
    const unlocks = isObject(value.unlocks) ? Object.keys(value.unlocks).filter((name) => value.unlocks[name] === true).sort() : null;
    const synced = { ...view, state: 'noTask', source: section.source ?? null, at: section.at ?? null, points: state.points, streak: state.streak, unlocks };
    if (state.state !== 'task') return synced;

    const stored = task.key === null ? undefined : own(account.manual?.slayerVariant, task.key);
    return {
      ...synced,
      state: state.bossUnnamed ? 'bossUnnamed' : 'task',
      task: {
        name: state.name,
        amount: state.amount,
        initialAmount: state.initialAmount,
        master: state.master,
        location: state.location,
        tier: task.tier,
        category: task.category,
        wikiPage: task.wikiPage,
        activityId: task.activityId,
        choices: task.choices,
        opens: task.opens,
        // A stored choice the task does not offer is passed over, and left where it is.
        shown: task.choices.find((choice) => choice.id === stored)?.activityId ?? task.opens,
        monsters: task.monsters,
        canLag: section.source !== 'exporter',
      },
    };
  }

  // → SlayerView | null (no such account)
  //   { accountId,
  //     state: 'noSection' | 'noTask' | 'bossUnnamed' | 'task',
  //     source, at,               of the Slayer section; null without one
  //     points, streak,           whole numbers, null when not known
  //     unlocks: [string]|null,   the unlocks the account has, in name order; null when not known
  //     task: null | { name, amount, initialAmount, master, location,
  //                    tier: 'T1'|'T2'|'T3'|'T4'|'boss'|null,
  //                    category, wikiPage,
  //                    activityId,     the task's own activity; null without a tier
  //                    choices: [{ id: 'generic'|activityId, activityId, label, kind: 'task'|'boss'|'monster' }],
  //                    opens,          the activity the task opens on while the account has chosen none:
  //                                    the wiki's own table for the task where that is a choice (Q3),
  //                                    else activityId; null without a tier
  //                    shown,          the activity to show: the stored choice where the task offers it, else opens
  //                    monsters: [{ page, combatLevels, slayerLevel, attributes }],
  //                    canLag },       the task was not read from the exporter, so it can be minutes old
  //     travelHint: Reason|null,  ROUTE_HINT of Getting there for the task (hintOf); null without
  //                               a task with an activity, or without a suggested way
  //     missing: [datasetName] }  the list datasets that have no copy
  // task is null without a section and without a task. A boss task whose boss is not named
  // ('bossUnnamed') and a task that is no boss task while the monster data is missing are the
  // task as the account holds it, with tier, category, wikiPage, activityId, opens and shown null:
  // what it is a task for is not known, and no setup is shown for it. A name that matches
  // nothing is tier T4, with the setup of an unknown task.
  // The view is put together on every call from the account as it is: what is left of the
  // task, the points and the streak change with every kill. It builds no row of the boss list
  // and no setup.
  async function slayer(accountId) {
    const account = store.get(accountId);
    if (!account) return null;

    const found = await readFor(accountId, LIST_DATASETS);
    const shared = await sharedFor(found.data);
    const missing = missingOf(LIST_DATASETS, found);
    const task = taskFacts(account, shared);
    const view = slayerViewOf(account, task);
    if (view.task === null) return { ...view, missing };

    if (task.resolved.kind === 'unknown') logUnknown(task.state);
    return { ...view, travelHint: await hintOf(account.id, task.activityId), missing };
  }

  // --- Progress (the stage 3b part 1 plan, 5.9) -----------------------------------------------

  // The progress catalogue (catalogue.js): the readers over the progress datasets and the curated
  // tables, kept until one of the datasets it reads has a new copy (the index it resolves items with
  // is the build of the list datasets'). Nothing of it hangs on an account.
  let progressShared = null; // { key, shared, catalogue }

  // data: what read() gave for QUEST_READ, or for more. shared: the build of the list datasets.
  // → { key, catalogue }
  function catalogueFor(data, shared) {
    const key = JSON.stringify([sharedKeyOf(data), ...PROGRESS_DATASETS.map((name) => fetchedAt(data[name]))]);
    if (progressShared?.key !== key || progressShared.shared !== shared) {
      const valueOf = (name) => data[name]?.value ?? null;
      const catalogue = buildProgressCatalogue({
        quests: valueOf('quests'),
        questList: valueOf('quest-list'),
        pages: valueOf('progress-pages'),
        caTasks: valueOf('combat-achievements'),
        milestones: curated.milestones ?? null,
        questNames: curated.questNames ?? null,
        bossKeys: curated.bossKeys ?? null,
        index: shared.index,
      });
      progressShared = { key, shared, catalogue };
    }
    return progressShared;
  }

  // account: an account. ranked: rankGoals(). missing: the datasets read that have no copy.
  // → NextStepsView (5.7) { accountId, pinned, groups: [{ id, goals }], top, order, notes, sources,
  //   counts, missing }. notes: what the sync does not give (QUEST_STATES_UNKNOWN, DIARY_UNKNOWN,
  //   CA_UNKNOWN), and GOAL_NONE where nothing stands to do. sources: where the quests, diaries and
  //   Combat Achievements came from, null for a section the account does not have; its times are
  //   those of the account the build was made for (D20 keys no time of a section: the Sources
  //   panel shows the age of each section as it is now). focus: the focus plan of the account, or null;
  //   its summary { target, title, state, doNextCount, freshness } rides along, doNextCount being the
  //   whole plan's.
  function nextStepsView(account, ranked, missing, focusPlan = null) {
    const sourceOf = (name) => {
      if (sectionValue(account, name) === null) return null;
      const section = account.sections[name];
      return { source: section.source ?? null, at: section.at ?? null };
    };
    const groups = GROUPS.map((id) => ({ id, goals: ranked.groups[id] }));
    const nothing = ranked.pinned === null && STEP_GROUPS.every((id) => ranked.groups[id].length === 0);
    const notes = [
      ...(sourceOf('quests') === null ? [reason('QUEST_STATES_UNKNOWN')] : []),
      ...(sourceOf('diaries') === null ? [reason('DIARY_UNKNOWN')] : []),
      ...(sourceOf('ca') === null ? [reason('CA_UNKNOWN')] : []),
      ...(nothing ? [reason('GOAL_NONE')] : []),
    ];
    return {
      accountId: account.id,
      pinned: ranked.pinned,
      groups,
      top: ranked.top,
      order: reason('GOAL_ORDER'),
      notes,
      sources: { quests: sourceOf('quests'), diaries: sourceOf('diaries'), ca: sourceOf('ca') },
      counts: Object.fromEntries(groups.map(({ id, goals }) => [id, goals.length])),
      missing,
      focus: focusPlan === null ? null : { target: focusPlan.target, title: focusPlan.title, state: focusPlan.state, doNextCount: focusPlan.doNext.length, freshness: focusPlan.freshness },
    };
  }

  // The progress of the account of a build (D20): its goals over the rows of the boss list, ranked,
  // and Next steps. The views of Quests & Diaries and the pages of goals are made when first asked
  // for, and kept with it. The build yields between its steps.
  // → { account, catalogue, index, rows, task, reqCtx, goals, ranked, listed, missing, focusPlan, view,
  //     quests, diaries, combat, details }
  async function buildProgress({ account, built, catalogue, found }) {
    const { rows } = await rowsOf(built);
    const { questPoints, caTiers, questParts } = catalogue;
    // The account itself, not that of the build: it holds the experience and the Slayer section as
    // they are now, which the build's key leaves out.
    const reqCtx = { ...reqContext({ ...built.ctx, questPoints, caTiers, questParts }, { kcOf: built.kcOf }), account };
    // The task as the Slayer view has it, with what is left of it now: the build keeps what the task
    // is (taskOf), not its amount.
    const task = slayerViewOf(account, { ...built.task, state: currentTask(sectionValue(account, 'slayer')) });
    await yieldImpl();
    const goals = buildGoals({ account, catalogue, rows, entries: [...built.shared.bosses.values()], task, reqCtx, transports: curated.transports ?? null });
    await yieldImpl();
    const ranked = rankGoals(goals);
    await yieldImpl();
    const listed = new Map([ranked.pinned, ...GROUPS.flatMap((group) => ranked.groups[group])].filter(Boolean).map((goal) => [goal.id, goal]));
    const notThere = missingOf(PROGRESS_READ, found);
    const missing = PROGRESS_READ.filter((name) => notThere.includes(name) || catalogue.missing.includes(name));
    const freshness = Object.fromEntries(['bank', 'equipment', 'inventory'].map((name) => {
      const section = account.sections?.[name];
      return [name, section ? { source: section.source ?? null, at: section.at ?? null } : null];
    }));
    const skillingBoss = (key) => built.shared.bosses.get(key)?.activity?.skilling === true;
    const focusPlan = buildFocusPlan(account.manual?.focus ?? null, { goals, rows, ranked, freshness, bossActivityId, skillingBoss });
    return {
      account, catalogue, index: built.shared.index, rows, task, reqCtx, goals, ranked, listed, missing, focusPlan,
      view: nextStepsView(account, ranked, missing, focusPlan),
      quests: null,
      diaries: null,
      combat: null,
      details: { pricesAt: null, byId: new Map() }, // the pages of goals made with the prices of one fetch
    };
  }

  // account: an account the store holds. found: Found, of PROGRESS_READ or more.
  // → the progress build of the account (buildProgress), kept on its account build under
  // progressKey() and the catalogue's key: a sync that changes nothing a goal reads gives the same
  // one. Calls that need it while it is built wait for that build; one that fails is not kept.
  async function progressOf(account, found) {
    const built = await accountFor(account, found);
    const { key: catalogueKey, catalogue } = catalogueFor(found.data, built.shared);
    const key = `${progressKey(account)} ${catalogueKey}`;
    if (built.progress?.key !== key) {
      const slot = { key, promise: null };
      slot.promise = buildProgress({ account, built, catalogue, found }).catch((error) => {
        if (built.progress === slot) built.progress = null;
        throw error;
      });
      built.progress = slot;
    }
    return built.progress.promise;
  }

  // → { made: the progress build, found } of an account of the store, or null for one it does not hold.
  async function progressFor(accountId, names = PROGRESS_READ) {
    const account = store.get(accountId);
    if (!account) return null;
    const found = await readFor(accountId, names);
    return { made: await progressOf(account, found), found };
  }

  // → NextStepsView | null (no such account)
  async function progress(accountId) {
    const found = await progressFor(accountId);
    return found === null ? null : found.made.view;
  }

  // → GoalDetail { accountId, noPrices, goal: GoalRow, panel: Panel } | null (no such account, or no such goal)
  // goal: the row as Next steps lists it (with its group and why it stands there), else, for a goal
  // the account has done, as it was built. panel: goalPanel() (5.7): a boss's and the Slayer task's
  // carry the activity whose setup and Getting there the view asks for itself. A page is kept until
  // the progress or the prices change.
  async function goal(accountId, goalId) {
    const held = await progressFor(accountId, GOAL_READ);
    if (held === null || typeof goalId !== 'string') return null;
    const { made, found: { data, none } } = held;
    const row = made.listed.get(goalId) ?? made.goals.find((candidate) => candidate.id === goalId) ?? null;
    if (row === null) return null;
    const pricesAt = fetchedAt(data.prices);
    if (made.details.pricesAt !== pricesAt) made.details = { pricesAt, byId: new Map() };
    if (!made.details.byId.has(goalId)) {
      const { account, catalogue, index, reqCtx, rows, goals, task } = made;
      const panel = goalPanel(row, catalogue, { account, reqCtx, index, prices: data.prices?.value ?? null, rows, goals, task, transports: curated.transports ?? null });
      made.details.byId.set(goalId, { accountId: account.id, noPrices: null, goal: row, panel });
    }
    return withMarket(made.details.byId.get(goalId), none);
  }

  // → QuestsView | null (no such account): the Quests tab (5.7), kept with the progress build.
  async function quests(accountId) {
    const found = await progressFor(accountId);
    if (found === null) return null;
    const { made } = found;
    made.quests ??= questsView({ account: made.account, catalogue: made.catalogue, goals: made.goals });
    return made.quests;
  }

  // → DiariesView | null (no such account): the Achievement Diaries tab, its closest tiers by the
  // ranking of Next steps.
  async function diaries(accountId) {
    const found = await progressFor(accountId);
    if (found === null) return null;
    const { made } = found;
    made.diaries ??= diariesView({
      account: made.account, catalogue: made.catalogue, goals: made.goals, ranked: made.ranked, reqCtx: made.reqCtx, transports: curated.transports ?? null,
    });
    return made.diaries;
  }

  // → CombatView | null (no such account): the Combat Achievements tab, its bosses by the rows of
  // the boss list.
  async function combat(accountId) {
    const found = await progressFor(accountId);
    if (found === null) return null;
    const { made } = found;
    made.combat ??= combatView({ account: made.account, catalogue: made.catalogue, rows: made.rows });
    return made.combat;
  }

  // → whether the quests dataset has a quest of this name, the game's name of D28 (questKey: case,
  // spaces and a leading "The" not counted), that has no parts: a quest whose state can be set by
  // hand (D10). A short form of a longer name is not taken: a state stored under it would not reach
  // the quest. A quest with parts takes its state from them.
  async function questKnown(name) {
    const key = questKey(name);
    if (key === '') return false;
    const data = await read(QUEST_READ);
    const { catalogue } = catalogueFor(data, await sharedFor(data));
    const entry = catalogue.byKey.get(key);
    return entry !== undefined && !Object.hasOwn(catalogue.questParts, entry.key);
  }

  // → whether the account's data has the boss or goal a focus names: a boss by the key of a row of
  // the boss list, a goal by the id of a goal. A null target never gets here (clearing needs no data).
  async function focusTargetKnown(accountId, target) {
    const found = await progressFor(accountId);
    if (found === null) return false;
    if (target.kind === 'boss') return found.made.rows.some((row) => row.bossKey === target.key);
    return found.made.goals.some((goal) => goal.id === target.goalId);
  }

  // → FocusPlan | null (no such account, or no focus): the plan of the progress build with its
  // optional line resolved. A locked account is told that full equipment suggestions are Premium and
  // is given none; the Upgrades list is built only for an unlocked one, and then only the first three
  // claims that lead to the target are kept. A target that is ready, prepared, done or gone has no line.
  // Kept with the progress build for as long as the lock and the Upgrades list it was made from stay
  // the same.
  async function focus(accountId) {
    const found = await progressFor(accountId);
    if (found === null) return null;
    const { made } = found;
    const plan = made.focusPlan;
    if (plan === null) return null;
    if (plan.state === 'prepared' || plan.state === 'completed' || plan.state === 'gone' || plan.state === 'ready') return { ...plan, optional: null };
    const unlocked = isUnlocked();
    const view = unlocked ? await upgrades(accountId) : null;
    if (made.focusResolved?.unlocked === unlocked && made.focusResolved.view === view) return made.focusResolved.plan;
    let optional;
    if (!unlocked || view === null || view.locked) {
      optional = { premium: false, note: reason('FOCUS_OPTIONAL_PREMIUM') };
    } else {
      const { target } = plan;
      const wanted = target.kind === 'boss' ? bossActivityId(target.key) : null;
      const entries = (view.groups ?? []).flatMap((group) => group.entries ?? []).filter((entry) =>
        (target.kind === 'boss' ? (entry.at ?? []).some((at) => at.activityId === wanted) : entry.goalId === target.goalId)).slice(0, 3);
      optional = { premium: true, entries };
    }
    made.focusResolved = { unlocked, view, plan: { ...plan, optional } };
    return made.focusResolved.plan;
  }

  // Builds what hangs on the datasets alone, so that the first list does not have to. Never
  // rejects: whatever goes wrong here goes wrong again, and is reported, when a view asks.
  async function warm() {
    try {
      await sharedFor(await read(SHARED_DATASETS));
    } catch (error) {
      console.error('Could not prepare the boss data:', inLog(error));
    }
  }

  // Builds every setup of an account in both modes and checks each against the rules a setup
  // must keep: first the list and the setups of every boss, then those of the account's current
  // Slayer task (its own activity and every choice it offers, the bosses among them), last those of
  // every skill and skilling place. Each is
  // built from the call setup() makes for it, so a boss or a monster the task counts for is
  // checked on that task. Every set tab a call offers is built in bank mode, and the inventories
  // below it are checked with what it wears and carries ("<activity id> <tab id> bank: …" and
  // "<activity id> <tab id> other setups bank: …"). scope 'task' checks the current task alone: no
  // row of the list is built, no boss the task does not offer, and no skill.
  // → [string]: one line per broken rule ("<activity id> <variant id> <mode>: …"), one per boss
  // whose row could not be built, one per activity of the task whose setups could not be built
  // and one per setup whose build threw; [] when all of it is sound. A line is for a log or a
  // test run, never for the user.
  async function selfCheck(accountId, { scope = 'all' } = {}) {
    const account = store.get(accountId);
    // Not an empty list: that would say the account's setups are sound.
    if (!account) return ['the account is not in the store'];

    const found = await readFor(accountId, SETUP_DATASETS);
    const { data } = found;
    const built = await accountFor(account, found);
    const kept = setupsOf(built, data.prices);
    const ctx = contextOf(built, data.prices);
    const current = settings.get();
    const lines = [];
    const checked = new Set(); // the ids of the activities whose setups were checked

    // Each setup on its own, so one that throws does not hide the others.
    function check(where, build, problemsOf) {
      let step = 'built';
      try {
        const made = build();
        step = 'checked';
        lines.push(...problemsOf(made).map((problem) => `${where}: ${problem}`));
      } catch (error) {
        lines.push(`${where}: the setup could not be ${step}: ${messageOf(error)}`);
      }
    }

    // Every variant of one activity in both modes, every set tab the call offers in bank mode with
    // the inventories below it, and what setup() hands out besides, each built as setup() builds
    // it: with the risk profile of the settings, its summaries and, in bank mode, its tabs.
    async function checkActivity(stage) {
      const { activity } = stage;
      checked.add(activity.id);
      let shown = null;
      let tabs = [];
      try {
        shown = withProfile(stage, ctx, kept, current);
        tabs = offeredTabs(ctx, shown.call, shown.summaries, 'bank', shown.profile);
      } catch (error) {
        // The summaries under the rule, or the tabs, threw: no setup of the activity can be built
        // as setup() builds it.
        lines.push(`${activity.id}: the setups could not be built: ${messageOf(error)}`);
        return;
      }
      const { call, summaries } = shown;
      for (const variant of activity.variants) {
        for (const mode of SETUP_MODES) {
          const forVariant = { ...call, variant, summaries, ...(mode === 'bank' ? { tabs } : {}) };
          check(`${activity.id} ${variant.id} ${mode}`, () => buildSetup(ctx, forVariant, mode), (result) => checkSetup(result, ctx, forVariant));
        }
        await yieldImpl();
      }
      // A tab (the set alternative plan, 5.5), and the inventories below it, held to the rules with
      // what the tab wears and carries, as setup() hands them out.
      for (const tab of tabs) {
        const forTab = { ...call, variant: activity.variants.find((variant) => variant.id === tab.baseId), summaries, tabs, tab };
        let made = null;
        check(`${activity.id} ${tab.id} bank`, () => {
          made = buildSetup(ctx, forTab, 'bank');
          return made;
        }, (result) => checkSetup(result, ctx, forTab));
        if (made !== null) {
          const below = { carried: listOf(made.special), worn: wornIds(made.slots) };
          check(
            `${activity.id} ${tab.id} other setups bank`,
            () => otherInventories(ctx, forTab, 'bank', below),
            (results) => checkOtherInventories(results, ctx, forTab, 'bank', below),
          );
        }
        await yieldImpl();
      }
      // The inventories of the pages that fit no gear table. With no variant on screen: the
      // inventories of no variant, then those of the examples, with the stand-ins of a setup that
      // wears and carries nothing.
      const forNone = { ...call, variant: null };
      for (const mode of SETUP_MODES) {
        check(
          `${activity.id} other setups ${mode}`,
          () => otherInventories(ctx, forNone, mode),
          (results) => checkOtherInventories(results, ctx, forNone, mode),
        );
      }
      await yieldImpl();
    }

    if (scope !== 'task') {
      lines.push(...(await rowsOf(built)).failed.map(failureLine));
      for (const entry of built.shared.bosses.values()) {
        const stage = stageOfBoss(built, entry.key);
        // A boss whose call or summaries threw is among the lines above.
        if (!stage.failed && entry.activity) await checkActivity({ activity: entry.activity, call: stage.call, summaries: stage.summaries, switched: false });
      }
    }

    // The current task: its own activity, then what it offers. An activity the pass over the
    // bosses has checked was checked with this very call.
    const { task } = built;
    const offered = task.activityId === null ? [] : [task.activityId, ...task.choices.map((choice) => choice.activityId)];
    if (scope !== 'task') offered.push(...built.shared.skillCatalogue.skills.flatMap((each) => each.choices.map((choice) => choice.activityId)));
    for (const activityId of new Set(offered)) {
      if (checked.has(activityId)) continue;
      let stage = null;
      try {
        stage = stageOf(built, activityId);
      } catch (error) {
        // For a boss the message is the line of its row, which the pass over the bosses has said.
        const line = bossKeyOf(activityId) === null ? `${activityId}: the setups could not be built: ${messageOf(error)}` : messageOf(error);
        if (!lines.includes(line)) lines.push(line);
      }
      if (stage?.activity) await checkActivity(stage);
    }
    return lines;
  }

  // The Personal Playstyle Advisor's view for an account: the boss rows (as the Bosses view sees
  // them) turned into ready / almost / discovery lanes and a snoozed list by the pure recommendation
  // core, on top of the account's stored playstyle. → PlaystyleView | null (no such account).
  //   { accountId, noPrices, preferences, favourites, cold, lanes: { ready, almost, discovery, snoozed },
  //     doing, counts } — the favourites are the effective list (per-account, else the legacy global
  //   one). Reading manual.playstyle never busts the boss cache (accountDataKey excludes it).
  async function playstyle(accountId) {
    const account = store.get(accountId);
    if (!account) return null;
    const view = await bosses(accountId);
    // B8: observed-KC familiarity for Personalised Discovery. A profile-engine fault must never take
    // down the Advisor view, so it degrades to null (today's Discovery). accountFor is memoised.
    let familiarity = null;
    try {
      const acctBuild = await accountFor(account, await readFor(accountId, LIST_DATASETS));
      const entries = [...acctBuild.shared.bosses.values()];
      familiarity = familiarAnchors({ entries, account, limit: entries.length });
    } catch {
      familiarity = null;
    }
    const stored = account.manual.playstyle ?? emptyPlaystyle();
    // Favourites fall back to the legacy global list until the account has written its own, so a star
    // made in the Bosses view (or before Layer 2a) shows here too (shared/playstyle/favourites.js).
    const favourites = effectiveFavourites(stored.favourites, settings.get()?.favoriteBosses, stored.favouritesSeeded === true);
    const noPrices = view?.noPrices ?? null;
    const built = buildRecommendations({ rows: view?.rows ?? [], playstyle: { ...stored, favourites }, now: Date.now(), familiarity, hasRates: noPrices === null });
    return {
      accountId: account.id,
      noPrices,
      preferences: stored.preferences ?? {},
      favourites,
      ...built,
    };
  }

  // The GE Trading Assistant has a module of its own (trading/desk.js).
  const desk = createTradingDesk({
    gate, marketFile, store, settings, books: portfolioFiles.book, slotsOf: gearWatch.slotsOf, holdingsOf, trades, isUnlocked, emit, now,
  });

  // How many an account has of an item, and when its bank was last read, as it stands after what was seen in the Grand Exchange. Where a
  // container was never read, nobody can say how many there are.
  async function holdingsOf({ id }, book) {
    // What is held now: the list of trades does not wait for the item data of the wiki.
    const { equipment, aliases } = await read(['equipment', 'aliases'], { wait: false });
    const index = equipment ? indexFor(equipment, aliases) : NO_ITEMS;
    const account = store.get(id);
    if (!account || !poolComplete(account)) return { countOf: null, bankAt: null };
    const { sections } = settledSections(account.sections, { offers: countedOffers(marketFile(id), book), stock: book.stock });
    return { countOf: countsOf(sections, (itemId) => index.familyOf(itemId)?.key ?? null), bankAt: account.sections.bank.at };
  }

  // --- The portfolio (portfolio/desk.js) -------------------------------------------------------

  // The gear and the prices of an account as the Bank view reads them.
  async function itemData(accountId) {
    const { equipment, aliases, mapping, prices } = (await readFor(accountId, DATASET_NAMES)).data;
    return { index: equipment ? indexFor(equipment, aliases) : NO_ITEMS, mapping: mapping?.value ?? null, latest: prices?.value ?? null };
  }

  // → (item id) → whether it is gear, answered from what is held at once; null while the item data is not there.
  async function isGear() {
    const { equipment, aliases } = await read(['equipment', 'aliases'], { wait: false });
    if (!equipment) return null;
    const index = indexFor(equipment, aliases);
    return (id) => index.familyOf(id) !== null;
  }

  // Where the gear of each account is needed, as it was last worked out: account id → { made: { key, places: needsByFamily(),
  // covered: Set of the activities of all places, isWearable, asked: as needsKeyOf() reads them } | null, trying: the promise of the
  // build that runs | null, failed: { key, at } | null }
  const needsKept = new Map();

  // Every setup of the bank at every place, in the way of upgradesView(). It takes a while, and yields after every boss and place.
  // What the setups ask of the bank is written down as they ask it, for the key: a list of it kept by hand would miss something. So
  // the tables of every place are summed up here anew: those of the boss list are, as a rule, there already, and ask nothing more.
  // The rows are those of the list. They ask for food too, which decides no place.
  async function buildNeeds(account, found, current) {
    const { data } = found;
    const listed = await accountFor(account, found);
    await rowsOf(listed);
    const { shared } = listed;
    const { index, sets } = shared;
    const isWearable = (id) => sets.has(id) || (index.equipmentFor(id) ?? null) !== null;
    const asked = new Map();
    const note = (ids) => {
      const others = ids.filter((id) => !isWearable(id));
      if (others.length > 0) asked.set(others.join(), others);
    };
    for (const { hard } of shared.bosses.values()) listOf(hard).flatMap(itemsAskedBy).forEach(note);

    const built = {
      ...listed, ctx: { ...listed.ctx, ownership: overheard(listed.ctx.ownership, note) }, bosses: new Map(), stages: new Map(), setups: { pricesAt: null, built: new Map(), ctx: null },
    };
    for (const key of shared.bosses.keys()) {
      stageOfBoss(built, key);
      await yieldImpl();
    }
    const kept = setupsOf(built, data.prices);
    const ctx = contextOf(built, data.prices);
    const places = await placesFor(built, ctx, kept, current);
    const needed = await neededAt(ctx, places, yieldImpl);
    const families = indexFor(data.equipment, data.aliases);
    return {
      places: needsByFamily(needed, places, (id) => families.familyOf(id)?.key ?? null),
      covered: new Set(places.flatMap(({ members }) => members.map(({ activityId }) => activityId))),
      isWearable,
      asked: [...asked.values()],
    };
  }

  // Starts a build for `kept`. → a promise of true, once it is over: it never rejects. keyWith(made): needsKeyOf() of the account as
  // it is built for.
  function tryNeeds(kept, key, keyWith, build) {
    const trying = build().then((made) => {
      kept.made = { ...made, key: keyWith(made) };
      kept.failed = null;
    }, (error) => {
      console.error('Could not work out where the gear is needed:', inLog(error));
      kept.failed = { key, at: now() };
    }).then(() => {
      kept.trying = null;
      return true;
    });
    kept.trying = trying;
  }

  // The bosses the player wants to do → Map(boss key → 'focus'|'doing'|'planned'|'favourite'), by the first that holds.
  function wantedBosses(account, current) {
    const target = account.manual?.focus?.target;
    const stored = account.manual?.playstyle ?? emptyPlaystyle();
    const wishes = {
      focus: target?.kind === 'boss' ? [target.key] : [],
      doing: listOf(stored.doing),
      planned: [...foldDecisions(stored.decisions).accepted],
      favourite: effectiveFavourites(stored.favourites, current.favoriteBosses, stored.favouritesSeeded === true),
    };
    const wanted = new Map();
    for (const [why, keys] of Object.entries(wishes)) for (const key of keys) if (!wanted.has(key)) wanted.set(key, why);
    return wanted;
  }

  // → { state: 'ready'|'renewing'|'waiting'|'failed'|'off', needs: Map(family key → [{ activityId, name, slayer, how, wanted }])|null, unchecked: [name], done }
  // Never waits for a build or a download. While the needs are worked out again those from before are the answer, 'renewing': they are of
  // a bank that was another one. Where that fails they are none any more. done: the promise of the build the answer lacks, true once that
  // is over, else null. 'off': the bank is not known, or the account gets no prices.
  // wanted: why the player wants to do a boss of the place, null for none. unchecked: the bosses the player wants to do that no place
  // covers: locked ones, those in the Wilderness and those without a setup.
  async function gearNeeds(accountId) {
    const found = await readFor(accountId, SETUP_DATASETS, { wait: false });
    const { data } = found;
    const account = store.get(accountId);
    const nothing = { needs: null, unchecked: [], done: null };
    if (found.none !== null || !Array.isArray(sectionValue(account, 'bank')?.items)) return { state: 'off', ...nothing };
    const missing = NEEDS_DATASETS.filter((name) => !data[name]);
    // The page asks again by itself when a download is over.
    if (missing.length > 0) return { state: registry.status().some(({ name, error }) => missing.includes(name) && error) ? 'failed' : 'waiting', ...nothing };

    if (!needsKept.has(accountId)) needsKept.set(accountId, { made: null, trying: null, failed: null });
    const kept = needsKept.get(accountId);
    const current = settings.get();
    const index = indexFor(data.equipment, data.aliases);
    // Before the first build it is not known what the setups ask for. Then the key only tells whether what failed is tried again.
    const keyWith = (made) => needsKeyOf(account, { isWearable: (id) => index.familyOf(id) !== null || made?.isWearable(id) === true, asked: made?.asked ?? [], current, data });
    const key = keyWith(kept.made);
    const since = now() - (kept.failed?.at ?? 0);
    const failedNow = kept.failed?.key === key && since >= 0 && since < NEEDS_RETRY_MS;
    if (kept.made?.key !== key && kept.trying === null && !failedNow) tryNeeds(kept, key, keyWith, () => buildNeeds(account, found, current));
    const isNow = kept.made?.key === key;
    if (!isNow && kept.trying === null) return { ...nothing, state: 'failed' };
    if (kept.made === null) return { ...nothing, state: 'waiting', done: kept.trying };

    const { places, covered } = kept.made;
    const wanted = wantedBosses(account, current);
    const order = new Map([...wanted].map(([boss, why]) => [bossActivityId(boss), why]));
    const wishFor = (members) => [...order].find(([activityId]) => members.includes(activityId))?.[1] ?? null;
    return {
      state: isNow ? 'ready' : 'renewing',
      needs: new Map([...places].map(([family, needs]) => [family, needs.map(({ members, ...need }) => ({ ...need, wanted: wishFor(members) }))])),
      unchecked: listOf(curated.bossKeys?.rows).filter((row) => wanted.has(row.key) && !covered.has(bossActivityId(row.key))).map(({ name }) => name),
      done: isNow ? null : kept.trying,
    };
  }

  const portfolio = createPortfolioDesk({
    gate, marketFile, changeMarket, onTyped, store, settings, isUnlocked, bank, itemData, skilling: skillingTools(curated.skilling), needs: gearNeeds, files: portfolioFiles, trades,
    setupsOf: gearWatch.setupsOf, leftOut: gearWatch.leftOut, slotsOf: gearWatch.slotsOf, saves, emit, now, wait: waitImpl,
  });

  // What rests on prices is worked out anew where the market of the account changed during the work. These are wrapped here and
  // nowhere before, so that none is forgotten and none is wrapped twice: they ask each other as they are.
  const pages = { bank, bosses, setup, selfCheck, slayer, skills, skill, upgrades, travel, progress, goal, quests, diaries, combat, focus, focusTargetKnown, playstyle };
  const settled = Object.fromEntries(Object.entries(pages).map(([name, page]) => [
    name, (accountId, ...asked) => gate.settled(accountId, () => page(accountId, ...asked)),
  ]));

  return { portfolio, isGear, geTrading: desk.view, geTradingSeries: desk.series, geTradingRefusal: desk.refusal, trading: desk, chooseVariant, warm, chooseSlayerSetup, questKnown, ...settled };
}
