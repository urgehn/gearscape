// The dry run: the engines of the app over the whole saved wiki data, with nothing asked of
// anyone. It has two passes: the boss pass of stage 2a for one account, and the Slayer pass of
// stage 3a, which feeds every task name the game can give to an account of its own.
//
//   node scripts/dry-run.mjs --saved <dir> [--cache <dir>] [--bank early|mid|late|edge|void|sets]
//                            [--account <file>] [--probe]
//
// --saved    the stable copy of the saved data (scripts/data/saved.mjs knows its layout)
// --cache    where the dataset cache is written; by default a folder in the system temp
//            folder, which is emptied first
// --bank     one of the synthetic banks of the test fixtures, as the account "Test Main"
//            (default mid)
// --account  instead of a bank: an account snapshot file in the app's own format
// --probe    after the run, try the two request forms no one has run yet (see runProbe)
//
// It seeds a dataset cache from the saved data through the app's own loaders, puts the app's
// dataset registry over it with a network that fails every request, and runs the boss list,
// every setup of every boss in both modes and the self check. Then it stores the account again
// as a sync cycle of a logged-in player does and asks for the list once more.
//
// The Slayer pass (measureSlayerPass) then runs every task name of RuneLite's list and of the
// exporter's, every boss task in both forms and every Slayer category of the monster data, each
// for a new account with the bank given: the view of the task, every setup of the task's own
// activity and of each of its choices in both modes, and the self check. An account file has
// one task of its own, so the pass is left out with --account.
//
// Every setup of both passes is also held against the table of required Slayer items by a
// check of the dry run's own (scripts/dry-run-required.mjs), which reads the table, the bank
// and the account's sections itself and asks the app's selection for nothing. It also reads which
// bosses are only fought on a Slayer task, and holds each of their setups to being for one.
//
// The route pass of Getting there (measureTravel, scripts/dry-run-travel.mjs) then asks
// engines.travel() for every boss, every Slayer task and every monster the row "Killing" offers,
// for five forms of the account (or for an account file as it is, with its own task), and holds
// each view against a check of its own and the golden table of the plan's D28.
//
// The Wilderness pass (measureWilderness, scripts/dry-run-wilderness.mjs) last builds every setup
// of every boss fought in the Wilderness or reached through it and of every Slayer category
// Krystilia assigns, as a task from her, at the settings of the Wilderness rule, and holds each to
// a check of its own that works out what an item costs to lose without the app's risk.js; and the
// bosses without a zone to carrying nothing of it. Left out with --account, as the Slayer pass is.
//
// The progress pass (measureProgress, scripts/dry-run-progress.mjs; the stage 3b part 1 plan, task 12)
// last asks for Next steps, the three tabs of Quests & Diaries and the pages of the steps, for five
// forms of the account with the bank given (or for an account file as it is, in one form), and holds
// each answer to a check of its own that evaluates every requirement itself, without evaluate.js,
// goals.js or rank.js, and to the golden table of six requirement trees.
//
// The switch pass (measureSwitchPass; the set alternative plan, task 3) last asks engines of its own
// for every setup the boss pass and the Slayer pass ask for, and builds every page of the gear tables
// as an activity of its own; it holds every inventory of each to the switch check (switchCheck,
// scripts/dry-run-sets.mjs), a reading of the dry run's own: a gear-switch cell left empty where the
// page's tables name a stand-in the bank holds, a stand-in that is not drawn or is no candidate of the
// tables that name its item, a stand-in in Recommended. It asks switches.js, setTabs.js and select.js
// for nothing, and runs after the timed passes, so that none of their times holds its work.
//
// It prints counts and times only, one "<label>: <number>" per line: never a name or an id of
// the account, never an item or a quantity it holds. It exits with 1 when a rule of a setup is
// broken, a boss is missing, a task is shown as another or without a setup, a required item is
// not reported, a way is suggested that is not open or a check of the route pass fails, a check
// of the Wilderness pass, of the progress pass or the switch check fails, a request was attempted or
// a time budget is exceeded.
//
// Without --probe nothing here reaches the network. --probe sends at most three requests to
// the wiki and is run only after the user has agreed to that.

import { readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createCache } from '../src/main/cache.js';
import { createEngines } from '../src/main/engines.js';
import { HttpError, createHttp } from '../src/main/http.js';
import { DEFAULT_SETTINGS } from '../src/main/settings.js';
import { WIKI_HOST, WikiError, bucketSelect, bucketUrl, fetchPages } from '../src/main/wiki/api.js';
import { createDatasets, datasetDefinitions } from '../src/main/wiki/index.js';
import { applyPartial, emptyAccount, sectionValue } from '../src/shared/account.js';
import { parseBossPage } from '../src/shared/bosses/bossPage.js';
import { buildCatalogue } from '../src/shared/bosses/catalogue.js';
import { parseLadder } from '../src/shared/bosses/ladder.js';
import { sharedAttribute } from '../src/shared/bosses/monsters.js';
import { resolveItemSets } from '../src/shared/items/ownership.js';
import { buildWikiItemIndex, listIdsOfName, resolveGroups } from '../src/shared/items/wikiIndex.js';
import { buildActivity } from '../src/shared/setup/activity.js';
import { buildSetup, otherInventories, summariseVariants, wornIds } from '../src/shared/setup/buildSetup.js';
import { buildConditionIndex } from '../src/shared/setup/conditions.js';
import { callZone, createSetupContext } from '../src/shared/setup/context.js';
import { buildGearOrder } from '../src/shared/setup/better.js';
import { buildWeaponOrder, resolveStaffOrder } from '../src/shared/setup/fill.js';
import { buildClassIndex } from '../src/shared/setup/inventory.js';
import { parsePage } from '../src/shared/setup/page.js';
import { buildRequiredIndex } from '../src/shared/setup/required.js';
import { buildSkillIndex } from '../src/shared/skilling/skillIndex.js';
import { createSlayerCatalogue } from '../src/shared/slayer/catalogue.js';
import { readBossKeys } from './data/build-boss-keys.mjs';
import { enumNames, loadSaved, savedRoot } from './data/saved.mjs';
import { datasetValues, readQuestNames, readTravelList, writeDatasetCache } from './data/seed-cache.mjs';
import { readTables } from './data/validate-curated.mjs';
import { readSlayerTables } from './data/validate-slayer.mjs';
import { measureProgressPass, ownRun, progressCheckData, progressReportLines, progressRuns, progressVerdict } from './dry-run-progress.mjs';
import { diaryKey, isTaskOnly, requiredCheck, requiredCheckData, taskOnlyProblems } from './dry-run-required.mjs';
import { switchCheck, switchCheckData, switchReportLines, switchTally, switchVerdict } from './dry-run-sets.mjs';
import {
  OWN_FORM, TRAVEL_FORMS, measureTravelPass, readTravelTables, travelCheckData, travelReportLines, travelRuns, travelVerdict,
} from './dry-run-travel.mjs';
import { measureWildernessPass, wildernessCheckData, wildernessReportLines, wildernessRuns, wildernessVerdict } from './dry-run-wilderness.mjs';
import { mainGate } from './main-gate.mjs';
import { testAccount } from './smoke-profile.mjs';

// The check of required items, the route pass, the Wilderness pass and the progress pass are modules
// of their own; a caller finds them here with the passes.
export { requiredCheck, requiredCheckData, requiredProblems, taskOnlyProblems } from './dry-run-required.mjs';
export {
  GOLDEN_WAYS, TRAVEL_BUDGETS_MS, TRAVEL_FORMS, goldenCheck, measureTravelPass, travelAccount, travelCheck, travelCheckData, travelRuns, travelVerdict,
} from './dry-run-travel.mjs';
export {
  WILDERNESS_FAULTS, WILDERNESS_GOLDEN, WILDERNESS_SETTINGS, measureWildernessPass, wildernessCheck, wildernessCheckData, wildernessRuns, wildernessVerdict,
} from './dry-run-wilderness.mjs';
export {
  PROGRESS_BUDGETS_MS, PROGRESS_FAULTS, PROGRESS_FORMS, PROGRESS_GOLDEN, measureProgressPass, progressCheck, progressCheckData, progressReportLines, progressRuns, progressVerdict,
} from './dry-run-progress.mjs';
export { SWITCH_FAULTS, SWITCH_KINDS, switchCheck, switchCheckData, switchReportLines, switchTally, switchVerdict } from './dry-run-sets.mjs';

const USAGE = 'usage: node scripts/dry-run.mjs --saved <dir> [--cache <dir>] [--bank early|mid|late|edge|void|sets|skiller|skiller-low] [--account <file>] [--probe]';
const BANKS = ['early', 'mid', 'late', 'edge', 'void', 'sets', 'skiller', 'skiller-low'];
const DEFAULT_BANK = 'mid';
const DEFAULT_CACHE = path.join(os.tmpdir(), 'gearscape-dry-run-cache');

const BOSS_COUNT = 71;
const STATES = ['ready', 'caution', 'unknown', 'locked'];
const MODES = ['bank', 'recommended'];
// What a sync cycle of a logged-in player stores again, and how much later.
const RESYNCED_SECTIONS = ['skills', 'quests', 'slayer'];
const SYNC_CYCLE_MS = 20000;

// The most a build may take, in milliseconds. longestStretch is the longest time the list, the
// dataset-only build or the self check keep the event loop to themselves; resyncList is the
// list after a new revision of the account with the same data, which must come from the cache.
export const BUDGETS_MS = Object.freeze({ longestStretch: 50, coldList: 2000, warmList: 50, resyncList: 50, slowestSetup: 100 });

// The neighbours of the powered-staff order, with how often the wiki's weapon lists place the
// first above the second and below it, as amendment 8.5 counted them.
export const STAFF_PAIRS = Object.freeze([
  { first: "Tumeken's shadow", second: 'Eye of Ayak', above: 25, below: 3 },
  { first: 'Eye of Ayak', second: 'Sanguinesti staff', above: 42, below: 0 },
  { first: 'Sanguinesti staff', second: 'Trident of the Swamp', above: 32, below: 0 },
  { first: 'Trident of the Swamp', second: 'Trident of the Seas', above: 24, below: 1 },
  { first: 'Trident of the Seas', second: 'Warped sceptre', above: 15, below: 0 },
]);
// How far a count may lie from the amendment's. The cell parser of the app also reads an
// alternative that is named by a plain link, which moves one count by three.
const STAFF_SLACK = 3;

export const PROBE_USER_AGENT = 'GearScape/2.0 (OSRS account helper; dev)';
const PROBE_MAX_REQUESTS = 3;
const PROBE_TITLES = 50;
// The fields the loader of the monsters dataset selects, with the one that was never asked for
// in a full request, and without the attack fields of the prayer rulings: the loader's query after
// a refusal of its first. A test holds this query against the loader's own.
const MONSTER_FIELDS = [
  'page_name', 'page_name_sub', 'name', 'slayer_category', 'slayer_level', 'slayer_experience', 'assigned_by', 'default_version', 'id', 'combat_level',
  'attribute',
];
const MONSTER_PAGE_SIZE = 5000;
const MIN_MONSTER_ROWS = 3000;

const TIMES = [
  ['datasetBuild', 'dataset-only build'],
  ['coldList', 'cold list'],
  ['warmList', 'warm list'],
  ['resyncList', 'list after a new revision with the same data'],
  ['slowestSetup', 'slowest setup'],
  ['longestStretch', 'longest stretch between two yields'],
];

// The most the Slayer pass may take, in milliseconds: the slowest view of a task, the slowest
// setup of one, and "a kill": the view and the setup on screen asked for again after the
// account was stored with more experience, a lower amount and one changed inventory stack.
export const SLAYER_BUDGETS_MS = Object.freeze({ slowestView: 50, slowestSetup: 100, kill: 50 });

const SLAYER_TIMES = [
  ['slowestView', 'slowest view'],
  ['slowestSetup', 'slowest setup'],
  ['kill', 'a kill'],
];
// What a run of the Slayer pass is counted under. A boss task whose boss is not named has no
// tier in the view and counts as the boss task it is; `none` is a task that should have a tier
// and has none.
const TIERS = ['boss', 'T1', 'T2', 'T3', 'T4', 'none'];

const isObject = (value) => value !== null && typeof value === 'object';
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const distinct = (values) => [...new Set(values)];
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
// A label holds letters, digits, spaces and . _ ( ) - and nothing else.
const plain = (text) => String(text).replace(/[^A-Za-z0-9 ._()-]/g, '');

// → { saved, cache, bank, account, probe }. bank is null when an account file is given.
// Throws for an argument it does not know, a flag without its value, a bank that is none of
// the six, and a path that names a .runelite folder.
export function dryRunArgs(argv) {
  const given = { saved: null, cache: null, bank: null, account: null, probe: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--probe') {
      given.probe = true;
      continue;
    }
    if (!['--saved', '--cache', '--bank', '--account'].includes(flag)) throw new Error(`${USAGE}\nunknown argument: ${flag}`);
    const value = argv[i + 1];
    if (typeof value !== 'string' || value === '' || value.startsWith('--')) throw new Error(`${USAGE}\n${flag} needs a value`);
    given[flag.slice(2)] = value;
    i += 1;
  }

  if (given.saved === null) throw new Error(`${USAGE}\n--saved is required`);
  for (const flag of ['cache', 'account']) {
    if (given[flag]?.toLowerCase().includes('.runelite')) {
      throw new Error(`${USAGE}\nrefused: --${flag} names a .runelite folder, which no dev script reads or writes`);
    }
  }
  if (given.bank !== null && given.account !== null) throw new Error(`${USAGE}\ngive --bank or --account, not both`);
  if (given.bank !== null && !BANKS.includes(given.bank)) throw new Error(`${USAGE}\n--bank is one of ${BANKS.join(', ')}`);

  return {
    // The rules of every dev script for the saved root (it refuses a .runelite folder too).
    saved: savedRoot(['--saved', given.saved]),
    cache: given.cache ?? DEFAULT_CACHE,
    bank: given.account === null ? given.bank ?? DEFAULT_BANK : null,
    account: given.account,
    probe: given.probe,
  };
}

// The network of the dry run: every request fails, and is counted.
// → { fetchImpl, attempted() }
export function offlineNetwork() {
  let attempted = 0;
  return {
    fetchImpl: async () => {
      attempted += 1;
      throw new Error('the dry run is offline');
    },
    attempted: () => attempted,
  };
}

// → the account "Test Main" with one of the synthetic banks, as the account model builds it
// from one sync at `at`. It is held in memory only. more: what a run of the Slayer pass varies
// (the Slayer section and its source, a diaries section, quests to leave open); see testAccount().
// The account is built from an empty one on every call, never from the account of another run.
export function syntheticAccount(bankName, at, more = undefined) {
  return applyPartial(emptyAccount('rsn:test main', 'Test Main'), testAccount(bankName, at, more), at).account;
}

// An account snapshot as the app stores it. Nothing of it is printed, also not in an error.
function readAccount(file) {
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new Error('--account: the file cannot be read as JSON');
  }
  if (!isObject(raw) || typeof raw.id !== 'string' || raw.id === '' || !isObject(raw.sections)) {
    throw new Error('--account: the file is no account snapshot of the app');
  }
  const blank = emptyAccount(raw.id, raw.rsn);
  return { ...blank, ...raw, manual: { ...blank.manual, ...(isObject(raw.manual) ? raw.manual : {}) } };
}

// The same account one sync cycle later: the sections a logged-in player's exporter writes
// every cycle, stored again with equal values under a newer time, and a higher revision.
function resynced(account) {
  const sections = { ...account.sections };
  for (const name of RESYNCED_SECTIONS) {
    if (isObject(sections[name])) sections[name] = { ...sections[name], value: structuredClone(sections[name].value), at: sections[name].at + SYNC_CYCLE_MS };
  }
  return { ...account, sections, revision: account.revision + 1, updatedAt: account.updatedAt + SYNC_CYCLE_MS };
}

// Measures how long a build keeps the event loop to itself. yieldImpl is what the engines
// yield with; begin() and end() frame one call into them, so that the time before its first
// yield and after its last one counts, and the time between two calls does not.
function stretches() {
  let since = null;
  let longest = 0;
  const close = () => {
    if (since !== null) longest = Math.max(longest, performance.now() - since);
  };
  return {
    begin() {
      since = performance.now();
    },
    end() {
      close();
      since = null;
    },
    async yieldImpl() {
      close();
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
      since = performance.now();
    },
    longest: () => longest,
  };
}

// How much a dataset value holds: rows, pages or entries. null for a value that is not there.
function sizeOf(name, value) {
  if (!isObject(value)) return null;
  if (name === 'gear-tables' || name === 'travel-pages' || name === 'progress-pages') return listOf(value.order).length;
  if (name === 'slayer-tasks') return listOf(value.titles).length;
  if (name === 'item-index' || name === 'monsters' || name === 'quests') return listOf(value.rows).length;
  // One rendered page.
  if (name === 'quest-list') return typeof value.html === 'string' ? 1 : null;
  if (name === 'combat-achievements') return listOf(value.tasks).length;
  if (name === 'boss-pages') return Object.values(value).filter((page) => typeof page?.content === 'string').length;
  return Array.isArray(value) ? value.length : Object.keys(value).length;
}

// The rows of the item index that carry the wiki's value (W§7.3); null without the dataset.
function valuedRows(value) {
  return isObject(value) ? listOf(value.rows).filter((row) => Number.isFinite(row?.value)).length : null;
}

// The entries of the Slayer catalogue as the shared modules build it over the datasets, apart
// from the engines: each category with its task page and the monster pages the row "Killing" of
// the Slayer view offers. → [{ category, taskPage, monsterPages: [title] }], in the catalogue's order.
export function slayerEntriesOf(values, tables) {
  const { catalogue, index, groups } = catalogueOf(values, tables);
  const gear = values['gear-tables'];
  const tasks = isObject(values['slayer-tasks']?.pages) ? values['slayer-tasks'].pages : {};
  const parsed = new Map();
  // A gear page with its tables; else a task page that has its text, as a page without tables.
  const pages = (title) => {
    if (!parsed.has(title)) {
      const own = isObject(gear?.pages) && Object.hasOwn(gear.pages, title) ? gear.pages[title] : null;
      const task = Object.hasOwn(tasks, title) && typeof tasks[title]?.content === 'string' ? { ...tasks[title], tables: [] } : null;
      const entry = own ?? task;
      parsed.set(title, entry ? parsePage(entry) : null);
    }
    return parsed.get(title);
  };
  const env = { index, groups, conditionIndex: buildConditionIndex(tables.itemConditions, index, tables.equipmentSets, groups), variantRules: tables.variantRules ?? null, categories: listOf(values.monsters?.categories) };
  const slayer = createSlayerCatalogue({
    monsters: values.monsters?.rows ?? null,
    categories: env.categories,
    slayerTasks: values['slayer-tasks'] ?? null,
    gearTitles: listOf(gear?.order),
    pages: gear && values.equipment ? pages : null,
    bosses: catalogue.bosses,
    aliases: tables.slayerTaskAliases ?? null,
    env,
    gonePages: tables.travelPages?.goneMonsterPages ?? null,
  });
  return slayer.categories.map((category) => slayer.entry(category)).filter(isObject).map((entry) => ({
    category: entry.category,
    taskPage: isText(entry.taskPage) ? entry.taskPage : null,
    monsterPages: listOf(entry.monsterPages).map((monster) => monster?.page).filter(isText),
  }));
}

// A second look at the datasets, apart from the engines: the catalogue of bosses as the shared
// modules build it, and the wiki's own order of weapons with the id of an equipment name.
function catalogueOf(values, tables) {
  const equipment = values.equipment;
  const gear = values['gear-tables'];
  const index = buildWikiItemIndex({
    itemRows: values['item-index']?.rows ?? null,
    equipment,
    aliases: values.aliases,
    mapping: values.mapping,
  });
  const groups = resolveGroups(tables.wikiGroups, equipment, tables.itemEquivalents);

  const parsed = new Map();
  const pages = (title) => {
    if (!parsed.has(title)) parsed.set(title, isObject(gear?.pages) && Object.hasOwn(gear.pages, title) ? parsePage(gear.pages[title]) : null);
    return parsed.get(title);
  };
  const bossPages = values['boss-pages'];
  const catalogue = buildCatalogue({
    bossKeys: tables.bossKeys,
    pages: gear && equipment ? pages : null,
    monsters: values.monsters?.rows ?? null,
    bossPage: bossPages ? parseBossPage(bossPages.boss?.content) : null,
    ladder: bossPages ? parseLadder(bossPages.ladder?.content) : null,
    moneyMaking: values['money-making'],
    combatAchievements: values['combat-achievements']?.tasks ?? null,
    env: {
      index,
      groups,
      conditionIndex: buildConditionIndex(tables.itemConditions, index, tables.equipmentSets, groups),
      variantRules: tables.variantRules ?? null,
      categories: listOf(values.monsters?.categories),
    },
  });

  const weaponOrder = weaponOrderOf(gear, index, groups);
  return { catalogue, weaponOrder, idOf: (name) => index.equipmentIdsOfName(name)[0] ?? null, index, groups };
}

// The wiki's own order of weapons over the weapon lists of the gear tables, as the engines build it.
function weaponOrderOf(gear, index, groups) {
  return orderOf(gear, index, groups, (table) => ({ weapon: table?.slots?.weapon, twoHanded: table?.slots?.['2h'] }));
}
// The same over the special-attack lists of those tables.
const specialOrderOf = (gear, index, groups) => orderOf(gear, index, groups, (table) => ({ weapon: table?.slots?.special }));
const tablesOfGear = (gear) => listOf(gear?.order).flatMap((title) => listOf(gear.pages[title]?.tables));
const idsOfSlot = (index, groups) => (wikiName, slot) => listIdsOfName(index, groups, wikiName, slot);
function orderOf(gear, index, groups, listsOf) {
  return buildWeaponOrder(tablesOfGear(gear).map(listsOf), (wikiName) => idsOfSlot(index, groups)(wikiName, 'weapon'));
}
// The order of the other worn slots.
const gearOrderOf = (gear, index, groups) => buildGearOrder(tablesOfGear(gear), idsOfSlot(index, groups));

// Counts every reason and every inventory in a view model, wherever it stands.
function tally(value, into) {
  if (Array.isArray(value)) {
    for (const entry of value) tally(entry, into);
    return;
  }
  if (!isObject(value)) return;
  if (typeof value.code === 'string' && typeof value.provenance === 'string') {
    into.reasons[value.code] = (into.reasons[value.code] ?? 0) + 1;
    return;
  }
  if (typeof value.annotated === 'boolean') into.inventories[value.annotated ? 'annotated' : 'notAnnotated'] += 1;
  // A filled cell that "From my bank" draws as another dose, version or pouch than the wiki names.
  if (Number.isInteger(value.held) && value.held > 0 && isObject(value.heldAs)) into.inventories.heldAs += 1;
  for (const entry of Object.values(value)) tally(entry, into);
}

// The figures of requiredCheck() added up over the setups of a pass.
function requiredTally() {
  const sum = { applied: 0, missing: 0, notReported: 0, notJudged: 0 };
  return {
    sum,
    add(checked) {
      for (const key of Object.keys(sum)) sum[key] += checked[key];
    },
  };
}

// What the registry of the dry run holds for travel-pages while its pages are not saved (question
// Q1 of the Getting there plan): a load that fails at once and asks nothing, so the dataset is
// not there, as for an app that has not downloaded it yet, and no request is counted for it.
const notSaved = async () => {
  throw new Error('travel-pages: not saved');
};

// The datasets of the dry run's registry: those the app asks for (datasetDefinitions). The travel
// pages count as the app's own only once they are in the seeded cache. A dataset that is held in
// memory only is never read from the seed: it loads as no item here, so that nothing is asked for.
async function dryRunDefinitions(cache) {
  const defs = datasetDefinitions({ travelTitles: readTravelList(), questNames: readQuestNames() });
  for (const [name, def] of Object.entries(defs)) {
    if (def.persist === false) defs[name] = { ...def, load: async () => ({}) };
  }
  const seeded = (await createCache(cache).get('travel-pages')) !== null;
  return seeded ? defs : { ...defs, 'travel-pages': { ...defs['travel-pages'], load: notSaved } };
}

// The engines of the app over a seeded dataset cache, with a network that fails every request.
// cache: the folder of the cache. tables: the curated tables. yieldImpl: what the engines yield
// with; left out, their own.
// → { network, names, values, held, settings, engines }
//   names: the datasets of the registry, in its order. values: the value of every dataset, read
//     once before anything is timed: the app reads its cache at start, not in a build.
//     held: Map<accountId, account>, what the engines' store hands out. settings.mode: the setup
//     mode the engines read; settings.set(patch) sets it and any other setting (the Wilderness
//     pass sets the three of the Wilderness), which get() then answers over the defaults.
export async function offlineEngines({ cache, tables, yieldImpl = undefined }) {
  const network = offlineNetwork();
  const defs = await dryRunDefinitions(cache);
  const datasets = createDatasets({
    http: createHttp({ fetchImpl: network.fetchImpl, userAgent: 'GearScape dry run (offline)' }),
    cache: createCache(cache),
    defs,
  });
  const names = Object.keys(defs);
  const values = {};
  for (const name of names) values[name] = (await datasets.get(name))?.value ?? null;

  const held = new Map();
  const store = { get: (id) => held.get(id) ?? null, setManual: async () => null };
  const settings = {
    mode: MODES[0],
    more: {},
    get: () => ({ ...DEFAULT_SETTINGS, ...settings.more, setupMode: settings.mode }),
    set({ setupMode, ...more } = {}) {
      if (setupMode !== undefined) settings.mode = setupMode;
      settings.more = { ...settings.more, ...more };
    },
  };
  const engines = createEngines({ gate: mainGate(datasets), store, settings, tables, ...(yieldImpl === undefined ? {} : { yieldImpl }) });
  return { network, names, values, held, settings, engines };
}

// The switch check (scripts/dry-run-sets.mjs) over the views of one activity, built for one call in
// both modes: each view is held to the check's own reading, with the bank-mode setups of the
// activity's tables as the picks of the tables that name an item. switches: a SwitchTally. data:
// switchCheckData() of the pass. views: { bank: [SetupView], recommended: [SetupView] }. where: what
// a line of the tally names first.
function checkSwitches(switches, data, account, views, where) {
  const from = performance.now();
  const setups = new Map(views.bank.map((view) => [view.result.variantId, view.result]));
  for (const view of [...views.bank, ...views.recommended]) {
    switches.add(switchCheck(view, { data, account, setups }), `${where} ${view.result.variantId} ${view.result.mode}`);
  }
  switches.time('check', performance.now() - from);
}

// The run itself, over a dataset cache that is already seeded.
// cache: the folder of the cache. account: the account to run for; it is kept in memory and
// nowhere else. tables: the curated tables of the app.
// → { stats, problems }: the figures of dryRunReport(), and the lines of the self check and of
// the checks of required items and of the bosses that are only fought on a Slayer task.
export async function measureDryRun({ cache, account, tables }) {
  const turns = stretches();
  const { network, names, values, held, settings, engines } = await offlineEngines({ cache, tables, yieldImpl: turns.yieldImpl });
  const data = requiredCheckData(tables, values);
  held.set(account.id, account);
  const timed = async (work) => {
    turns.begin();
    const from = performance.now();
    try {
      return { value: await work(), ms: performance.now() - from };
    } finally {
      turns.end();
    }
  };

  const warm = await timed(() => engines.warm());
  const cold = await timed(() => engines.bosses(account.id));
  const again = await timed(() => engines.bosses(account.id));
  const list = cold.value;

  // Every variant of every boss in both modes. A setup is one call that does not yield, so it
  // has a budget of its own and is left out of the stretches.
  const counts = { reasons: {}, inventories: { annotated: 0, notAnnotated: 0, heldAs: 0 } };
  const setups = { built: 0, threw: 0 };
  const required = requiredTally();
  const requiredFaults = [];
  // What taskOnlyProblems() reads of each setup; judged below, when the catalogue is at hand.
  const onTaskRead = [];
  let variants = 0;
  let slowestSetup = 0;
  const setupOf = async (activityId, variantId, mode) => {
    settings.mode = mode;
    const from = performance.now();
    try {
      return await engines.setup(account.id, { activityId, variantId, onTask: false });
    } catch {
      setups.threw += 1;
      return null;
    } finally {
      slowestSetup = Math.max(slowestSetup, performance.now() - from);
    }
  };
  for (const row of list.rows) {
    const shown = await setupOf(row.activityId, null, MODES[0]);
    const ids = listOf(shown?.variants).map((variant) => variant.id);
    variants += ids.length;
    for (const mode of MODES) {
      let extras = null;
      for (const variantId of ids) {
        const view = await setupOf(row.activityId, variantId, mode);
        if (!view?.result) continue;
        setups.built += 1;
        tally(view.result, counts);
        extras ??= view.extras;
        onTaskRead.push({ id: row.activityId, where: `${row.activityId} ${variantId} ${mode}`, view: { taskSwitch: view.taskSwitch, result: { context: view.result.context, notes: view.result.notes } } });
        // What the boss asks of a setup by the table of required items, by this script's own reading.
        const asked = requiredCheck({ view, account, data });
        required.add(asked);
        requiredFaults.push(...asked.problems.map((problem) => `${row.activityId} ${variantId} ${mode}: required items, ${problem}`));
      }
      tally(extras, counts);
    }
  }
  settings.mode = MODES[0];
  tally(list.rows, counts);

  const check = await timed(() => engines.selfCheck(account.id));

  held.set(account.id, resynced(account));
  const after = await timed(() => engines.bosses(account.id));

  const { catalogue, weaponOrder, idOf } = catalogueOf(values, tables);
  const gearPages = listOf(values['gear-tables']?.order).map((title) => values['gear-tables'].pages[title]);
  const entries = new Map(catalogue.bosses.map((boss) => [boss.activity?.id ?? null, boss]));
  const taskFaults = onTaskRead.flatMap(({ id, where, view }) => {
    const wrong = taskOnlyProblems(view, entries.get(id));
    return wrong.length === 0 ? [] : [`${where}: ${wrong.join('; ')}`];
  });
  const stats = {
    datasets: Object.fromEntries(names.map((name) => [name, sizeOf(name, values[name])])),
    itemValues: valuedRows(values['item-index']),
    // The three add up to the pages of the dataset: a stale pair still lines up, and is counted as stale.
    pages: {
      aligned: gearPages.filter((page) => page?.aligned === true && page.stale !== true).length,
      stale: gearPages.filter((page) => page?.aligned === true && page.stale === true).length,
      bucketOnly: gearPages.filter((page) => page?.aligned !== true).length,
    },
    bosses: {
      catalogue: catalogue.bosses.length,
      problems: catalogue.problems.length,
      rows: list.rows.length,
      withSetup: list.rows.filter((row) => row.hasSetup).length,
      errors: list.errors,
    },
    states: Object.fromEntries(STATES.map((state) => [state, list.rows.filter((row) => row.state === state).length])),
    variants,
    setups,
    inventories: counts.inventories,
    reasons: counts.reasons,
    textNames: new Set(catalogue.bosses.flatMap((boss) => listOf(boss.activity?.unresolved))).size,
    staff: STAFF_PAIRS.map(({ first, second }) => {
      const { aAbove, bAbove } = weaponOrder.compare(idOf(first), idOf(second));
      return { above: aAbove, below: bAbove };
    }),
    violations: check.value.length,
    required: required.sum,
    taskOnly: { bosses: catalogue.bosses.filter(isTaskOnly).length, offTask: taskFaults.length },
    requests: network.attempted(),
    ms: {
      datasetBuild: warm.ms,
      coldList: cold.ms,
      warmList: again.ms,
      resyncList: after.ms,
      slowestSetup,
      longestStretch: turns.longest(),
    },
  };
  return { stats, problems: [...check.value, ...requiredFaults, ...taskFaults] };
}

// Invented figures of a task that is under way. The pass shows them and reads none.
const TASK_FIGURES = { amount: 87, initialAmount: 130, points: 120, streak: 14 };
// The name of a boss task whose boss stands in another field, as the exporter writes it.
const BOSS_TASK = 'Boss';
const BARE_BOSS = /^boss(?:es)?$/i;
// The master whose tasks must be done in the Wilderness.
const WILDERNESS_MASTER = 'Krystilia';
// A task with the boss of an earlier boss task still beside it (3a plan, D31).
const LEFT_OVER = { task: 'Blue Dragons', bossName: 'Vorkath' };
// What "a kill" is measured on, and what a kill changes: the task, the two stacks of the
// inventory (sharks and a prayer potion) of which the first loses one, the skills that gain
// experience and how much. No level is reached with it.
const KILL_TASK = 'Blue Dragons';
const KILL_INVENTORY = [{ id: 385, qty: 20 }, { id: 2434, qty: 4 }];
const KILL_SKILLS = ['attack', 'hitpoints', 'slayer'];
const KILL_XP = 40;
const KILL_LATER_MS = 5000;

// The Slayer section of a task, as the source writes it: the exporter knows the boss of a boss
// task, the master and the unlocks, the RuneLite config none of them.
function taskSection(source, { task, bossName = null, master = null, location = null }) {
  const { amount, initialAmount, points, streak } = TASK_FIGURES;
  const known = source === 'exporter';
  return {
    source,
    value: {
      task, amount, initialAmount, location, points, streak,
      bossName: known ? bossName : null, master: known ? master : null, unlocks: known ? {} : null, autoKill: known ? {} : null,
    },
  };
}

const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];
const isDiary = (req) => isObject(req) && req.t === 'diary' && isText(req.area) && DIARY_TIERS.includes(lower(req.tier));

// A diaries section over the areas the exemptions of the table name. Without `done` no diary
// is done, so an exemption is known to be unmet and not merely unknown; with it (a diary
// requirement) the tiers of its area are done up to the one it asks for.
function diariesFor(table, done = null) {
  const areas = distinct(listOf(table?.rows).map((row) => row?.exempt).filter(isDiary).map((req) => req.area));
  const upTo = done === null ? -1 : DIARY_TIERS.indexOf(lower(done.tier));
  return Object.fromEntries(areas.map((area) => [
    area,
    Object.fromEntries(DIARY_TIERS.map((tier, place) => [tier, done !== null && diaryKey(area) === diaryKey(done.area) && place <= upTo])),
  ]));
}

// One run of the Slayer pass. task: { task, bossName?, master?, location? }, what the Slayer
// section says. The name the view must show is the task's; the boss beside it only where the
// task is "Boss" (3a plan, D31), and the bare "Boss" is a boss task without its boss.
function taskRun(label, source, task, { monster = null, diaries, openQuests = [] }) {
  const bossTask = BARE_BOSS.test(task.task.trim());
  const named = bossTask && isText(task.bossName);
  return {
    label,
    section: taskSection(source, task),
    monster,
    diaries,
    openQuests,
    expect: { name: named ? task.bossName : task.task, state: bossTask && !named ? 'bossUnnamed' : 'task' },
  };
}

// The value of the monster data that is no category a task leads to (3a plan, D32).
const NO_CATEGORY = 'bosses';

// The Slayer categories of the monster rows as the monsters dataset lists them: each once,
// whatever its case, in the order of their names; without "Bosses", which no task leads to.
function slayerCategories(monsterRows) {
  const byKey = new Map();
  for (const category of listOf(monsterRows).flatMap((row) => listOf(row?.categories)).filter(isText)) {
    if (!byKey.has(category.toLowerCase())) byKey.set(category.toLowerCase(), category);
  }
  return [...byKey].filter(([key]) => key !== NO_CATEGORY).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, category]) => category);
}

// Every run of the Slayer pass, in a fixed order (3a plan, task 11 rule 2). `label` says which
// of the ten kinds a run is:
//   'runelite'      every name of RuneLite's list, as the RuneLite config holds a task
//   'exporter'      every name of the exporter's list, as the exporter writes a task
//   'bossForm'      every boss-task name once more as the exporter writes a boss task: the
//                   task "Boss" with the boss beside it
//   'category'      every Slayer category the monster rows carry but "Bosses", under its own name
//   'krystilia'     every category of krystiliaCategories once more, assigned by Krystilia
//   'monster'       per row of the table that is limited to monsters: each of its categories,
//                   once per such monster picked
//   'place'         per row with a place: its categories with a location that holds the place
//   'exempt'        per row with an exemption: its categories for an account that meets it
//   'openQuest'     per row with an entry that counts only after a quest: its categories with
//                   that quest left open
//   'leftOverBoss'  one task with a boss name left over beside it
// runeliteNames, exporterNames: the two lists of task names. bossTaskNames: the boss-task names
// of the boss table. krystiliaCategories: the categories that have a monster Krystilia assigns.
// monsterRows: [MonsterRow]. table: slayer-required-items.json.
// → [{ label, section: { value, source }, monster, diaries, openQuests, expect: { name, state } }]
//   section: the Slayer section the account is fed. monster: the monster page picked for the
//   task, or null. diaries: the diaries section; no diary is done but in an 'exempt' run.
//   openQuests: the quests left open. expect: the name the view must show for the task and the
//   state it must have: 'task', or 'bossUnnamed' for the bare task "Boss".
export function slayerRuns({ runeliteNames, exporterNames, bossTaskNames, krystiliaCategories, monsterRows, table }) {
  const rows = listOf(table?.rows).filter(isObject);
  const noDiary = diariesFor(table);
  const run = (label, source, task, more = {}) => taskRun(label, source, task, { diaries: noDiary, ...more });
  const named = (label, source, names) => listOf(names).filter(isText).map((name) => run(label, source, { task: name }));

  // The quests an entry of a row waits for, each once.
  const questsOf = (row) => distinct(listOf(row.ways).filter(isObject)
    .flatMap((way) => [way.anyOf, way.byClass?.melee, way.byClass?.magic, way.byClass?.ranged?.ammo].flatMap(listOf))
    .map((entry) => entry?.when)
    .filter((when) => isObject(when) && when.t === 'quest' && isText(when.quest))
    .map((when) => when.quest));
  // One run per row of the table, category of the row and thing the row asks to vary.
  // varied: (row) → [{ task?, monster?, diaries?, openQuests? }], what each run adds to the task.
  const perRow = (label, varied) => rows.flatMap((row) => listOf(row.categories).filter(isText).flatMap((category) => varied(row).map(
    ({ task = {}, ...more }) => run(label, 'exporter', { task: category, ...task }, more),
  )));

  return [
    ...named('runelite', 'runelite', runeliteNames),
    ...named('exporter', 'exporter', exporterNames),
    ...listOf(bossTaskNames).filter(isText).map((name) => run('bossForm', 'exporter', { task: BOSS_TASK, bossName: name })),
    ...named('category', 'exporter', slayerCategories(monsterRows)),
    ...listOf(krystiliaCategories).filter(isText).map((category) => run('krystilia', 'exporter', { task: category, master: WILDERNESS_MASTER })),
    ...perRow('monster', (row) => listOf(row.monsters).filter(isText).map((monster) => ({ monster }))),
    ...perRow('place', (row) => (isText(row.place) ? [{ task: { location: row.place } }] : [])),
    ...perRow('exempt', (row) => (isDiary(row.exempt) ? [{ diaries: diariesFor(table, row.exempt) }] : [])),
    ...perRow('openQuest', (row) => questsOf(row).map((quest) => ({ openQuests: [quest] }))),
    run('leftOverBoss', 'exporter', LEFT_OVER),
  ];
}

// saved: from loadSaved(), for its two lists of task names. tables: the curated tables.
// monsterRows: the rows of the monsters dataset.
// → what slayerRuns() takes over the saved data: the 152 names of RuneLite's Slayer plugin, the
// 131 of the Account Data Exporter, the boss-task names of the boss table, each once, and the
// categories that have a monster Krystilia assigns.
export function slayerRunInput(saved, tables, monsterRows) {
  return {
    runeliteNames: saved.rlTaskNames,
    exporterNames: saved.exporterTaskNames,
    bossTaskNames: distinct(listOf(tables.bossKeys?.rows).map((row) => row?.slayerTaskName).filter(isText)),
    krystiliaCategories: krystiliaCategoriesOf(monsterRows),
    monsterRows,
    table: tables.slayerRequiredItems,
  };
}

// monsterRows: [MonsterRow]. → the Slayer categories that have a monster row Krystilia assigns, as
// slayerCategories() lists them: 37 on the saved data (the Wilderness plan, section 2.2).
export function krystiliaCategoriesOf(monsterRows) {
  const hers = listOf(monsterRows).filter((row) => listOf(row?.assignedBy).includes(lower(WILDERNESS_MASTER)));
  const assigned = new Set(hers.flatMap((row) => listOf(row.categories)).map(lower));
  return slayerCategories(monsterRows).filter((category) => assigned.has(lower(category)));
}

// The same account after a kill, stored as the exporter would hand it over a few seconds
// later: more experience in three skills, one less of the task, one less of a stack.
function afterKill(account, at) {
  const skills = structuredClone(sectionValue(account, 'skills'));
  for (const skill of KILL_SKILLS) skills[skill] = { ...skills[skill], xp: skills[skill].xp + KILL_XP };
  const slayer = sectionValue(account, 'slayer');
  const [first, ...others] = sectionValue(account, 'inventory').items;
  const values = {
    skills,
    slayer: { ...slayer, amount: slayer.amount - 1 },
    inventory: { items: [{ ...first, qty: first.qty - 1 }, ...others] },
  };
  const sections = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value, at, source: 'exporter' }]));
  return applyPartial(account, { rsn: account.rsn, sections }, at).account;
}

// How two names of one boss task are compared: without regard to case and to a leading "the".
const taskNameKey = (name) => lower(name).replace(/^the /, '');

// The Slayer pass (3a plan, task 11), over a dataset cache that is already seeded.
// cache: the folder of the cache. tables: the curated tables of the app. bankName: the
// synthetic bank every account of the pass holds. runs: from slayerRuns().
// → { stats, problems }: the figures of the report (stats.slayer of dryRunReport()), and one
// line per fault, for a log: a line names the run, and for a synthetic bank that is fixture data.
//
// Every run has an account of its own, built from an empty one with the sections of the run.
// One instance of the engines serves the whole pass, as one serves a session of the app in
// which the task changes: what the engines keep between two accounts is then part of what the
// pass tests. Per run: the view of the task; every variant of the task's own activity and of
// each of its choices in both modes (a run that picked a monster passes it); the self check of
// the task; and the check of required items over every setup.
//   stats.runs                 the runs
//   stats.tiers                the runs by tier; see TIERS
//   stats.wrongName            the runs whose view shows another name or state than the run expects
//   stats.wrongShown           the runs whose view shows another activity than the one the task
//                              opens on (its own, or the wiki's own table for it where that is a
//                              choice, plan Q3): no run stores a choice
//   stats.setups               { built, offTask, threw }: the setups with a result; those of
//                              them that were not built on task; the calls into the engines that
//                              threw (a view, a setup or a self check)
//   stats.bossFormsDiffer      the boss tasks whose 'runelite' run and whose 'bossForm' run do
//                              not show the same activity and the same choices
//   stats.violations           the lines of the self check
//   stats.required             what requiredCheck() counted over every setup
//   stats.noActivity           the 'category' runs without an activity, or with one that has no setup
//   stats.sharedAttribute      the 'category' runs whose monsters are all known to share an attribute
//   stats.attributesFromBucket 1 when the monster attributes came with the bucket, 0 when the
//                              calculator's file filled them in, null when they are not known
//   stats.requests             the requests the datasets attempted
//   stats.ms                   { slowestView, slowestSetup, kill }; kill is null when it could
//                              not be measured
export async function measureSlayerPass({ cache, tables, bankName, runs }) {
  const { network, values, held, settings, engines } = await offlineEngines({ cache, tables });
  const data = requiredCheckData(tables, values);
  const at = Date.now();
  // What hangs on the datasets alone is built before a view is timed, as the app does at start.
  await engines.warm();

  const problems = [];
  const tiers = Object.fromEntries(TIERS.map((tier) => [tier, 0]));
  const setups = { built: 0, offTask: 0, threw: 0 };
  const required = requiredTally();
  const ms = { slowestView: 0, slowestSetup: 0, kill: null };
  const forms = { runelite: new Map(), bossForm: new Map() };
  let wrongName = 0;
  let wrongShown = 0;
  let violations = 0;
  let noActivity = 0;
  let shared = 0;

  // One call into the engines, timed under `slowest` when that is given. One that throws is
  // counted and answers null.
  const ask = async (where, work, slowest = null) => {
    const from = performance.now();
    try {
      return await work();
    } catch (error) {
      setups.threw += 1;
      problems.push(`${where}: threw: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    } finally {
      if (slowest !== null) ms[slowest] = Math.max(ms[slowest], performance.now() - from);
    }
  };
  // The engines know one account at a time: that of the run.
  const hand = (account) => {
    held.clear();
    held.set(account.id, account);
    settings.mode = MODES[0];
  };

  for (const run of listOf(runs)) {
    const where = `${run.label} "${run.expect.name}"`;
    const account = syntheticAccount(bankName, at, { slayer: run.section.value, slayerSource: run.section.source, diaries: run.diaries, openQuests: run.openQuests });
    hand(account);

    const view = await ask(where, () => engines.slayer(account.id), 'slowestView');
    const task = view?.task ?? null;
    // A boss task without its boss has no tier, and is meant to have none.
    const unnamed = view?.state === 'bossUnnamed' && run.expect.state === 'bossUnnamed';
    tiers[unnamed ? 'boss' : TIERS.includes(task?.tier) ? task.tier : 'none'] += 1;
    if (view?.state !== run.expect.state || task?.name !== run.expect.name) {
      wrongName += 1;
      problems.push(`${where}: the view shows the state "${view?.state}" and the name "${task?.name}"`);
    }
    if (task !== null && task.shown !== task.opens) {
      wrongShown += 1;
      problems.push(`${where}: the view shows ${task.shown}, the task opens on ${task.opens}`);
    }
    // A task opens on its own activity, or on the table of a monster of its own that the wiki
    // wrote for it; never on a boss, which is the user's choice alone.
    const opensOn = listOf(task?.choices).find((choice) => choice?.activityId === task?.opens);
    if (task !== null && task.opens !== task.activityId && opensOn?.kind !== 'monster') {
      wrongShown += 1;
      problems.push(`${where}: the task opens on ${task.opens}, which is neither its own activity nor a monster's table`);
    }
    if (Object.hasOwn(forms, run.label)) forms[run.label].set(taskNameKey(run.expect.name), JSON.stringify([task?.activityId ?? null, task?.choices ?? null]));

    // The task's own activity, then what it offers; every variant of each, in both modes.
    const offered = isText(task?.activityId) ? distinct([task.activityId, ...listOf(task.choices).map((choice) => choice.activityId)]) : [];
    let withoutSetup = offered.length === 0;
    for (const activityId of offered) {
      const setupOf = (variantId, mode) => {
        settings.mode = mode;
        return ask(`${where}: ${activityId} ${variantId ?? 'as shown'} ${mode}`, () => engines.setup(account.id, { activityId, variantId, onTask: false, monster: run.monster }), 'slowestSetup');
      };
      const first = await setupOf(null, MODES[0]);
      if (!first?.result) withoutSetup = true;
      for (const mode of MODES) {
        for (const variantId of listOf(first?.variants).map((variant) => variant.id)) {
          const setup = await setupOf(variantId, mode);
          if (!setup?.result) {
            withoutSetup = true;
            continue;
          }
          setups.built += 1;
          const place = `${where}: ${activityId} ${variantId} ${mode}`;
          if (setup.result.context?.onTask !== true) {
            setups.offTask += 1;
            problems.push(`${place}: built off task`);
          }
          const asked = requiredCheck({ view: setup, run, account, data });
          required.add(asked);
          problems.push(...asked.problems.map((problem) => `${place}: required items, ${problem}`));
        }
      }
    }
    settings.mode = MODES[0];

    if (run.label === 'category') {
      if (withoutSetup) {
        noActivity += 1;
        problems.push(`${where}: the category has no activity, or an activity without a setup`);
      }
      if (sharedAttribute(listOf(task?.monsters)) !== null) shared += 1;
    }

    const lines = await ask(`${where}: self check`, () => engines.selfCheck(account.id, { scope: 'task' }));
    violations += listOf(lines).length;
    problems.push(...listOf(lines).map((line) => `${where}: ${line}`));
  }

  // The two forms of a boss task: the name as RuneLite stores it, and "Boss" with the name beside it.
  let bossFormsDiffer = 0;
  for (const [key, form] of forms.bossForm) {
    if (!forms.runelite.has(key) || forms.runelite.get(key) === form) continue;
    bossFormsDiffer += 1;
    problems.push(`boss task "${key}": the two forms show ${forms.runelite.get(key)} and ${form}`);
  }

  // A kill: the task and the setup on screen, asked for again after the account was stored
  // with what a kill changes.
  const killRun = taskRun('category', 'exporter', { task: KILL_TASK }, { diaries: diariesFor(tables?.slayerRequiredItems) });
  const before = syntheticAccount(bankName, at, { slayer: killRun.section.value, diaries: killRun.diaries });
  const withInventory = applyPartial(before, { rsn: before.rsn, sections: { inventory: { value: { items: KILL_INVENTORY }, at, source: 'exporter' } } }, at).account;
  hand(withInventory);
  const shown = (await ask('a kill', () => engines.slayer(withInventory.id)))?.task?.shown ?? null;
  if (isText(shown)) {
    const onScreen = { activityId: shown, variantId: null, onTask: false, monster: null };
    const setup = await ask('a kill', () => engines.setup(withInventory.id, onScreen));
    hand(afterKill(withInventory, at + KILL_LATER_MS));
    const from = performance.now();
    const again = await ask('a kill', async () => [await engines.slayer(withInventory.id), await engines.setup(withInventory.id, onScreen)]);
    const took = performance.now() - from;
    // A time only when the kill arrived: the view shows one less, and the setup was built anew
    // for the changed inventory.
    const [view, rebuilt] = again ?? [];
    if (view?.task?.amount === TASK_FIGURES.amount - 1 && isObject(rebuilt?.result) && rebuilt.result !== setup?.result) ms.kill = took;
    else problems.push('a kill: the account after the kill did not reach the view and the setup');
  }

  const attributesFrom = values.monsters?.attributesFrom;
  const stats = {
    runs: listOf(runs).length,
    tiers,
    wrongName,
    wrongShown,
    setups,
    bossFormsDiffer,
    violations,
    required: required.sum,
    noActivity,
    sharedAttribute: shared,
    attributesFromBucket: attributesFrom === 'bucket' ? 1 : isText(attributesFrom) ? 0 : null,
    requests: network.attempted(),
    ms,
  };
  return { stats, problems };
}

// The route pass of Getting there (plan task 8), over a dataset cache that is already seeded.
// cache: the folder of the cache. tables: the curated tables of the app, with transports and
// travelPages. bankName: the synthetic bank of the five account forms; account: instead, an
// account snapshot, run as it is for every boss and for its own task alone.
// → { stats, problems }: stats.travel of dryRunReport(), and the lines of the check.
export async function measureTravel({ cache, tables, bankName = null, account = null }) {
  const { network, values, held, engines } = await offlineEngines({ cache, tables });
  await engines.warm();
  const entries = slayerEntriesOf(values, tables);
  const data = travelCheckData(tables, values, { entries });
  const bosses = listOf(tables.bossKeys?.rows).filter((row) => isText(row?.key)).map((row) => ({ key: row.key, name: row.name }));
  const store = {
    set(next) {
      held.clear();
      held.set(next.id, next);
    },
  };

  let runs;
  if (account === null) {
    // Konar's area: the first place of the task's table, where a task of the category's own name
    // is a task of the category, so that her area counts.
    const withAreas = entries.map((entry) => ({ ...entry, area: data.konarFor(entry.category) ? data.firstPlace(entry.category) : null }));
    runs = travelRuns({ bosses, entries: withAreas, forms: TRAVEL_FORMS });
  } else {
    // The account's own task: the entry its task leads to, if it is a category's.
    store.set(account);
    const shown = await engines.slayer(account.id).catch(() => null);
    const own = entries.filter((entry) => shown?.task?.activityId === `slayer:${entry.category.toLowerCase()}`);
    runs = travelRuns({ bosses, entries: own, forms: [OWN_FORM] });
  }
  return measureTravelPass(engines, store, { runs, data, bankName, account, at: Date.now(), requests: () => network.attempted() });
}

// The Wilderness pass (the Wilderness plan, task 9), over a dataset cache that is already seeded:
// every boss of the boss table with a zone and every category Krystilia assigns as a task from her,
// each run for an account of its own with the bank given, and the bosses without a zone for the
// codes of the Wilderness they must not carry. cache, tables, bankName: as measureSlayerPass().
// → { stats, problems }: stats.wilderness of dryRunReport(), and the lines of its check.
export async function measureWilderness({ cache, tables, bankName }) {
  const { network, values, held, settings, engines } = await offlineEngines({ cache, tables });
  await engines.warm();
  const bosses = listOf(tables.bossKeys?.rows).filter((row) => isText(row?.key));
  const runs = wildernessRuns({ bosses, krystiliaCategories: krystiliaCategoriesOf(values.monsters?.rows) });
  const outside = bosses.filter((row) => !isObject(row.wilderness)).map((row) => `boss:${row.key}`);
  const store = {
    set(next) {
      held.clear();
      held.set(next.id, next);
    },
  };
  return measureWildernessPass(engines, store, settings, {
    runs, outside, data: wildernessCheckData(tables, values), bankName, at: Date.now(), requests: () => network.attempted(),
  });
}

// The progress pass (the stage 3b part 1 plan, task 12), over a dataset cache that is already seeded:
// the five forms of the account with the synthetic bank given, or an account snapshot as it is, in one
// form. names: the names of RuneLite's Quest enum (the saved R8), by which the form `full` names its
// quests as the exporter does; null where it is not saved. cache, tables: as measureSlayerPass().
// → { stats, problems }: stats.progress of dryRunReport(), and the lines of its check.
export async function measureProgress({ cache, tables, bankName = null, account = null, names = null }) {
  const { network, values, held, engines } = await offlineEngines({ cache, tables });
  await engines.warm();
  const store = {
    set(next) {
      held.clear();
      held.set(next.id, next);
    },
  };
  const data = progressCheckData(tables, values, { enumNames: names });
  const runs = account === null ? progressRuns(bankName) : [ownRun(account)];
  return measureProgressPass(engines, store, { runs, data, at: Date.now(), requests: () => network.attempted() });
}

// The switch pass (the set alternative plan, task 3, 5.1 and 5.8 (a)), over a dataset cache that is
// already seeded: every setup the boss pass and the Slayer pass ask the engines for, asked for again
// by engines of its own, and every page of the gear-tables dataset as an activity of its own, each
// view held to the switch check (scripts/dry-run-sets.mjs) with the bank-mode setups of the same
// activity and call as the picks of the tables that name an item.
//   - The bosses: every variant of every boss of the list in both modes, for the account given.
//   - The Slayer runs: for each, an account of its own with the bank given, its task's own activity
//     and every choice it offers, every variant of each in both modes (with the monster it picked).
//   - The pages: each built with buildActivity() of the kind monster (about no monster, on no task),
//     createSetupContext() and buildSetup() as the engines build a setup, every variant in "From my
//     bank" with the inventories below it. This reaches the switches of the pages no boss and no task
//     opens (Nightmare Zone, Tormented Demon, Barbarian Assault).
// The pass runs after every timed pass and on engines of its own: inside the boss and the Slayer pass
// the checks slowed the first view of the Slayer pass past its budget (task 3 measured 47 to 65 ms
// against 44 to 45 without them, on the saved data), and nothing of this pass is timed against a budget.
// cache, tables: as measureSlayerPass(). account: the account of the boss pass and the pages.
// bankName, runs: the synthetic bank and slayerRuns() of the Slayer pass; none for an account file.
// → { stats, problems }: stats.switches of dryRunReport() (SwitchTally's stats), and one line per fault
// or throw, for a log. A call or a build that throws is counted, and the pass goes on.
export async function measureSwitchPass({ cache, tables, account, bankName = null, runs = [] }) {
  const started = performance.now();
  const switches = switchTally();
  const { values, held, settings, engines } = await offlineEngines({ cache, tables });
  await engines.warm();
  const data = switchCheckData(tables, values);
  const hand = (one) => {
    held.clear();
    held.set(one.id, one);
  };
  const ask = async (where, work) => {
    try {
      return await work();
    } catch (error) {
      switches.threw(where, error);
      return null;
    }
  };
  // Every variant of an activity in both modes, for one call, then checked.
  const activityOf = async (owner, activityId, monster, where) => {
    const views = { bank: [], recommended: [] };
    settings.mode = MODES[0];
    const first = await ask(`${where}${activityId} as shown`, () => engines.setup(owner.id, { activityId, variantId: null, onTask: false, monster }));
    for (const mode of MODES) {
      settings.mode = mode;
      for (const variantId of listOf(first?.variants).map((variant) => variant.id)) {
        const view = await ask(`${where}${activityId} ${variantId} ${mode}`, () => engines.setup(owner.id, { activityId, variantId, onTask: false, monster }));
        if (view?.result) views[mode].push(view);
      }
    }
    settings.mode = MODES[0];
    checkSwitches(switches, data, owner, views, `${where}${activityId}`);
  };

  hand(account);
  const list = await ask('the boss list', () => engines.bosses(account.id));
  for (const row of listOf(list?.rows)) await activityOf(account, row.activityId, null, '');

  const at = Date.now();
  for (const run of listOf(runs)) {
    const where = `${run.label} "${run.expect.name}": `;
    const own = syntheticAccount(bankName, at, { slayer: run.section.value, slayerSource: run.section.source, diaries: run.diaries, openQuests: run.openQuests });
    hand(own);
    const task = (await ask(where, () => engines.slayer(own.id)))?.task ?? null;
    const offered = isText(task?.activityId) ? distinct([task.activityId, ...listOf(task.choices).map((choice) => choice.activityId)]) : [];
    for (const activityId of offered) await activityOf(own, activityId, run.monster, where);
  }

  const gear = values['gear-tables'];
  const index = buildWikiItemIndex({ itemRows: values['item-index']?.rows ?? null, equipment: values.equipment, aliases: values.aliases, mapping: values.mapping });
  const groups = resolveGroups(tables.wikiGroups, values.equipment, tables.itemEquivalents);
  const conditionIndex = buildConditionIndex(tables.itemConditions, index, tables.equipmentSets, groups);
  const classIndex = buildClassIndex(tables.consumableClasses, index);
  const env = { index, groups, conditionIndex, variantRules: tables.variantRules ?? null, categories: listOf(values.monsters?.categories) };
  const ctx = createSetupContext({
    account,
    index,
    groups,
    conditionIndex,
    classIndex,
    requiredIndex: buildRequiredIndex(tables.slayerRequiredItems ?? null, { index, classIndex, conditionIndex }),
    combatClasses: tables.slayerCombatClasses ?? null,
    weaponOrder: weaponOrderOf(gear, index, groups),
    specialOrder: specialOrderOf(gear, index, groups),
    gearOrder: gearOrderOf(gear, index, groups),
    staffOrder: resolveStaffOrder(tables.poweredStaffOrder, index),
    sets: resolveItemSets(tables.itemSets, index),
    prices: values.prices ?? null,
    monsters: listOf(values.monsters?.rows),
    skilling: buildSkillIndex(tables.skilling ?? null, index),
  });
  for (const title of listOf(gear?.order)) {
    const id = `page:${title}`;
    const views = { bank: [], recommended: [] };
    try {
      const activity = buildActivity({ id, kind: 'monster', title, pages: [{ page: parsePage(gear.pages[title]), role: 'strategy' }], monsters: [], slayer: null }, env);
      const call = { activity, variant: null, taskCtx: { onTask: false, taskName: null, category: null }, kcOf: () => null, ...callZone(activity, false), wildernessTask: false, task: null, monster: null };
      const summaries = summariseVariants(ctx, call);
      for (const variant of activity.variants) {
        const result = buildSetup(ctx, { ...call, variant, summaries }, MODES[0]);
        const extras = otherInventories(ctx, { ...call, variant }, MODES[0], { carried: result.special, worn: wornIds(result.slots) });
        views.bank.push({ activity: { id, kind: activity.kind, title }, mode: MODES[0], variants: summaries, result, extras });
      }
    } catch (error) {
      switches.threw(id, error);
      continue;
    }
    switches.page();
    checkSwitches(switches, data, account, views, id);
  }
  switches.time('pass', performance.now() - started);
  return { stats: switches.stats, problems: switches.problems };
}

const staffLabel = (place) => `staff ${place + 1} (${plain(place < STAFF_PAIRS.length ? STAFF_PAIRS[place].first : STAFF_PAIRS.at(-1).second)})`;

// → the lines of the report, each "<label>: <number>". A figure that is not known is -1.
export function dryRunReport(stats) {
  const lines = [];
  const line = (label, value) => {
    const number = typeof value === 'number' && Number.isFinite(value) ? value : -1;
    lines.push(`${plain(label)}: ${Number.isInteger(number) ? number : number.toFixed(1)}`);
  };

  for (const [name, count] of Object.entries(stats.datasets)) line(`dataset ${name}`, count);
  line('item-index rows with a value', stats.itemValues);
  line('pages aligned', stats.pages.aligned);
  line('pages stale', stats.pages.stale);
  line('pages with bucket rows only', stats.pages.bucketOnly);
  line('bosses in the catalogue', stats.bosses.catalogue);
  line('catalogue references without a target', stats.bosses.problems);
  line('rows in the list', stats.bosses.rows);
  line('bosses with a setup', stats.bosses.withSetup);
  line('bosses left out by an error', stats.bosses.errors);
  for (const state of STATES) line(`rows ${state}`, stats.states[state]);
  line('variants', stats.variants);
  line('setups built', stats.setups.built);
  line('setups whose build threw', stats.setups.threw);
  for (const code of Object.keys(stats.reasons).sort()) line(`reasons ${code}`, stats.reasons[code]);
  line('inventories annotated', stats.inventories.annotated);
  line('inventories not annotated', stats.inventories.notAnnotated);
  line('inventory cells drawn as what the bank holds in place of the wiki item', stats.inventories.heldAs);
  line('wiki names that stayed text', stats.textNames);
  stats.staff.forEach(({ above, below }, place) => {
    line(`${staffLabel(place)} above ${staffLabel(place + 1)}`, above);
    line(`${staffLabel(place + 1)} above ${staffLabel(place)}`, below);
  });
  line('invariant violations', stats.violations);
  line('required rows applied', stats.required?.applied);
  line('required rows reported missing', stats.required?.missing);
  line('required rows not reported', stats.required?.notReported);
  line('weapon rows not judged', stats.required?.notJudged);
  line('bosses that are only fought on a Slayer task', stats.taskOnly?.bosses);
  line('setups that are wrong about being only for a task', stats.taskOnly?.offTask);
  line('requests attempted', stats.requests);
  for (const [key, label] of TIMES) line(`ms ${label}`, stats.ms[key]);

  // The Slayer pass, when it was run: every line of it begins "slayer"; then the route pass, when
  // it was run: every line of it begins "travel"; then the Wilderness pass: "wilderness"; then the
  // progress pass: "progress".
  // Last the switch pass of the set alternative: every line of it begins "sets switch".
  const { slayer, travel, wilderness, progress, switches } = stats;
  if (isObject(slayer)) slayerLines(slayer, line);
  if (isObject(travel)) travelReportLines(travel, line);
  if (isObject(wilderness)) wildernessReportLines(wilderness, line);
  if (isObject(progress)) progressReportLines(progress, line);
  if (isObject(switches)) switchReportLines(switches, line);
  return lines;
}

function slayerLines(slayer, line) {
  line('slayer runs', slayer.runs);
  for (const tier of TIERS) line(`slayer runs by tier ${tier}`, slayer.tiers?.[tier]);
  line('slayer runs shown under another name or state', slayer.wrongName);
  line('slayer runs that show another activity than their own', slayer.wrongShown);
  line('slayer setups built', slayer.setups?.built);
  line('slayer setups built off task', slayer.setups?.offTask);
  line('slayer boss tasks that differ between the two forms', slayer.bossFormsDiffer);
  line('slayer setups whose build threw', slayer.setups?.threw);
  line('slayer invariant violations', slayer.violations);
  line('slayer required rows applied', slayer.required?.applied);
  line('slayer required rows reported missing', slayer.required?.missing);
  line('slayer required rows not reported', slayer.required?.notReported);
  line('slayer weapon rows not judged', slayer.required?.notJudged);
  line('slayer categories without an activity', slayer.noActivity);
  line('slayer categories with one shared attribute', slayer.sharedAttribute);
  line('slayer attributes from the bucket (1) or the calculator (0)', slayer.attributesFromBucket);
  line('slayer requests attempted', slayer.requests);
  for (const [key, label] of SLAYER_TIMES) line(`slayer ms ${label}`, slayer.ms?.[key]);
}

// → why the Slayer pass fails, one line per reason; [] for a pass that is sound.
function slayerVerdict(slayer) {
  const why = [];
  const said = (count, one, many) => {
    if (count > 0) why.push(`the Slayer pass: ${plural(count, one, many)}`);
  };
  said(slayer.setups.threw, 'call into the engines threw', 'calls into the engines threw');
  said(slayer.violations, 'invariant violation', 'invariant violations');
  said(slayer.wrongName, 'run was shown under another name or state', 'runs were shown under another name or state');
  said(slayer.wrongShown, 'run showed another activity than its own', 'runs showed another activity than their own');
  said(slayer.setups.offTask, 'setup was built off task', 'setups were built off task');
  said(slayer.bossFormsDiffer, 'boss task differs between the two forms', 'boss tasks differ between the two forms');
  said(slayer.tiers.T4, 'run has a task without data (T4)', 'runs have a task without data (T4)');
  said(slayer.tiers.none, 'run has a task without a tier', 'runs have a task without a tier');
  said(slayer.noActivity, 'category has no activity', 'categories have no activity');
  said(slayer.required.notReported, 'required row was not reported', 'required rows were not reported');
  said(slayer.requests, 'request was attempted', 'requests were attempted');
  for (const [key, label] of SLAYER_TIMES) {
    const ms = slayer.ms[key];
    if (typeof ms !== 'number' || !Number.isFinite(ms)) why.push(`the Slayer pass: ${label} was not measured`);
    else if (ms > SLAYER_BUDGETS_MS[key]) why.push(`the Slayer pass: ${label} took ${Number.isInteger(ms) ? ms : ms.toFixed(1)} ms, the budget is ${SLAYER_BUDGETS_MS[key]}`);
  }
  return why;
}

// → why the run fails, one line per reason; [] for a run that passes.
export function dryRunVerdict(stats) {
  const why = [];
  if (stats.violations > 0) why.push(`the self check found ${plural(stats.violations, 'invariant violation', 'invariant violations')}`);
  if (stats.bosses.errors > 0) why.push(`${plural(stats.bosses.errors, 'boss was', 'bosses were')} left out by an error`);
  if (stats.bosses.catalogue < BOSS_COUNT) why.push(`the catalogue has ${stats.bosses.catalogue} bosses, expected ${BOSS_COUNT}`);
  if (stats.bosses.rows < BOSS_COUNT) why.push(`the list has ${stats.bosses.rows} rows, expected ${BOSS_COUNT}`);
  if (stats.setups.threw > 0) why.push(`${plural(stats.setups.threw, 'setup', 'setups')} could not be built`);

  STAFF_PAIRS.forEach((expected, place) => {
    const { above = 0, below = 0 } = stats.staff[place] ?? {};
    const pair = `${staffLabel(place)} and ${staffLabel(place + 1)}`;
    if (below > above) why.push(`${pair} are reversed: ${above} above, ${below} below`);
    else if (Math.abs(above - expected.above) > STAFF_SLACK || Math.abs(below - expected.below) > STAFF_SLACK) {
      why.push(`${pair}: ${above} above and ${below} below, the amendment has ${expected.above} and ${expected.below}`);
    }
  });

  const notReported = stats.required?.notReported ?? 0;
  if (notReported > 0) why.push(`${plural(notReported, 'required row was', 'required rows were')} not reported`);
  const offTask = stats.taskOnly?.offTask ?? 0;
  if (offTask > 0) why.push(`${plural(offTask, 'setup is', 'setups are')} wrong about being only for a Slayer task`);
  if (stats.requests > 0) why.push(`${plural(stats.requests, 'request was', 'requests were')} attempted`);
  for (const [key, label] of TIMES) {
    if (!Object.hasOwn(BUDGETS_MS, key)) continue;
    const ms = stats.ms[key];
    if (typeof ms !== 'number' || !Number.isFinite(ms)) why.push(`the ${label} was not measured`);
    else if (ms > BUDGETS_MS[key]) why.push(`the ${label} took ${Number.isInteger(ms) ? ms : ms.toFixed(1)} ms, the budget is ${BUDGETS_MS[key]}`);
  }
  return [
    ...why,
    ...(isObject(stats.slayer) ? slayerVerdict(stats.slayer) : []),
    ...(isObject(stats.travel) ? travelVerdict(stats.travel) : []),
    ...(isObject(stats.wilderness) ? wildernessVerdict(stats.wilderness) : []),
    ...(isObject(stats.progress) ? progressVerdict(stats.progress) : []),
    ...(isObject(stats.switches) ? switchVerdict(stats.switches) : []),
  ];
}

// The probe: tries the two request forms that amendment 20.2 lists as never run, so that the
// loaders are no longer the first to send them. It sends two requests to the wiki, one after
// the other, and has one more in reserve to repeat a request that failed on the way; a fourth
// is never sent. Run it only after the user has agreed to these requests.
//   1. the revision check without content (rvprop=ids|timestamp) for the first 50 titles.
//      Expected: every title answered, each with a revision id, no `continue` key.
//   2. the infobox_monster bucket with the field `attribute`. Expected: no `error` field, at
//      least 3,000 rows, rows that carry the field. An error answer is reported and nothing is
//      sent in its place: the form without the field is the one already saved.
// titles: the gear pages in the order of the saved bucket. It prints the form, the outcome and
// counts per request, and writes nothing anywhere.
// → { requests, revisionCheck: { verified, outcome, titles, withRevid, bytes },
//     monsters: { verified, outcome, rows, withAttribute, emptyAttribute, bytes } }
export async function runProbe({ titles, fetchImpl = fetch, log = console.log }) {
  const asked = [...new Set(listOf(titles))].slice(0, PROBE_TITLES);
  if (asked.length === 0) throw new Error('the probe needs the titles of the saved gear pages');

  let sent = 0;
  let bytes = 0;
  const counted = async (url, init) => {
    if (sent >= PROBE_MAX_REQUESTS) throw new Error(`the probe has used its ${PROBE_MAX_REQUESTS} requests`);
    sent += 1;
    const response = await fetchImpl(url, init);
    const text = await response.text();
    bytes = Buffer.byteLength(text);
    return { ok: response.ok, status: response.status, headers: response.headers, text: async () => text };
  };
  const http = createHttp({ fetchImpl: counted, userAgent: PROBE_USER_AGENT, maxConcurrent: 1 });

  const attempt = async (work) => {
    bytes = 0;
    try {
      return { value: await work(), outcome: 'answered', bytes };
    } catch (error) {
      const onTheWay = error instanceof HttpError && (error.kind === 'network' || error.kind === 'timeout');
      const outcome = error instanceof WikiError ? error.kind : onTheWay ? 'failed on the way' : 'failed';
      return { value: null, outcome, bytes, onTheWay };
    }
  };
  // One try, and one more after a failure on the way while the reserve lasts.
  let reserve = PROBE_MAX_REQUESTS - 2;
  const ask = async (work) => {
    const first = await attempt(work);
    if (!first.onTheWay || reserve === 0) return first;
    reserve -= 1;
    return attempt(work);
  };
  const verdictOf = (verified) => (verified ? 'the open point of amendment 20.2 is verified' : 'the open point of amendment 20.2 is NOT verified');

  const revisions = await ask(() => fetchPages(http, asked, { content: false }));
  const pages = revisions.value === null ? [] : [...revisions.value.values()];
  const revisionCheck = {
    outcome: revisions.outcome,
    titles: pages.filter((page) => !page.missing).length,
    withRevid: pages.filter((page) => Number.isInteger(page.revid)).length,
    bytes: revisions.bytes,
  };
  revisionCheck.verified = revisionCheck.titles === asked.length && revisionCheck.withRevid === asked.length;
  log(`revision check without content (rvprop=ids|timestamp), ${asked.length} titles asked: ${revisionCheck.outcome}; `
    + `${revisionCheck.titles} titles answered, ${revisionCheck.withRevid} with a revision id, ${revisionCheck.bytes} bytes; ${verdictOf(revisionCheck.verified)}`);

  const query = bucketSelect('infobox_monster', MONSTER_FIELDS)(MONSTER_PAGE_SIZE, 0);
  const bucket = await ask(async () => {
    const answer = await http.getJson(bucketUrl(query));
    if (isObject(answer) && answer.error !== undefined) throw new WikiError(`${WIKI_HOST} refused the bucket query`, 'refused');
    if (!isObject(answer) || !Array.isArray(answer.bucket)) throw new WikiError(`${WIKI_HOST} sent a bucket answer without rows`);
    return answer.bucket;
  });
  const rows = listOf(bucket.value).filter(isObject);
  const monsters = {
    outcome: bucket.outcome,
    rows: rows.length,
    withAttribute: rows.filter((row) => Array.isArray(row.attribute) && row.attribute.length > 0).length,
    // Whether a monster without attributes comes with an empty list or without the field.
    emptyAttribute: rows.filter((row) => Array.isArray(row.attribute) && row.attribute.length === 0).length,
    bytes: bucket.bytes,
  };
  monsters.verified = monsters.rows >= MIN_MONSTER_ROWS && monsters.withAttribute > 0;
  log(`infobox_monster with the field attribute, one page of ${MONSTER_PAGE_SIZE}: ${monsters.outcome}; ${monsters.rows} rows, `
    + `${monsters.withAttribute} with attributes, ${monsters.emptyAttribute} with an empty list, `
    + `${monsters.rows - monsters.withAttribute - monsters.emptyAttribute} without the field, ${monsters.bytes} bytes; ${verdictOf(monsters.verified)}`);

  log(`${plural(sent, 'request was', 'requests were')} sent to ${WIKI_HOST}`);
  return { requests: sent, revisionCheck, monsters };
}

async function main(argv) {
  const args = dryRunArgs(argv);
  const saved = loadSaved(args.saved);

  // Only the folder of this script's own name is emptied; a folder that was named is added to.
  if (args.cache === DEFAULT_CACHE) rmSync(args.cache, { recursive: true, force: true });
  const now = Date.now();
  const values = await datasetValues(saved, { now });
  await writeDatasetCache(args.cache, values, now);

  const account = args.account === null ? syntheticAccount(args.bank, now) : readAccount(args.account);
  const tables = { ...readTables(), ...readSlayerTables(), bossKeys: readBossKeys(), ...readTravelTables() };
  const { stats, problems } = await measureDryRun({ cache: args.cache, account, tables });

  // The Slayer pass feeds accounts of its own, each with the synthetic bank. An account file
  // has the one task its player has, so the pass is left out for it.
  const runs = args.account === null ? slayerRuns(slayerRunInput(saved, tables, values.monsters?.rows)) : [];
  if (args.account === null) {
    const pass = await measureSlayerPass({ cache: args.cache, tables, bankName: args.bank, runs });
    stats.slayer = pass.stats;
    problems.push(...pass.problems.map((problem) => `slayer ${problem}`));
  }
  // The route pass: five forms of the synthetic account, or the account file as it is.
  const travel = await measureTravel({ cache: args.cache, tables, ...(args.account === null ? { bankName: args.bank } : { account }) });
  stats.travel = travel.stats;
  problems.push(...travel.problems.map((problem) => `travel ${problem}`));
  // The Wilderness pass feeds accounts of its own with the synthetic bank, as the Slayer pass does.
  if (args.account === null) {
    const wilderness = await measureWilderness({ cache: args.cache, tables, bankName: args.bank });
    stats.wilderness = wilderness.stats;
    problems.push(...wilderness.problems.map((problem) => `wilderness ${problem}`));
  }
  // The progress pass: five forms of the synthetic account, or the account file as it is.
  const names = saved.questEnum === null ? null : enumNames(saved.questEnum.source);
  const progress = await measureProgress({ cache: args.cache, tables, names, ...(args.account === null ? { bankName: args.bank } : { account }) });
  stats.progress = progress.stats;
  problems.push(...progress.problems.map((problem) => `progress ${problem}`));
  // The switch pass, after every timed pass: the setups of the boss pass and of the Slayer pass again,
  // and every page of the gear tables as an activity of its own, held to the switch check.
  const switches = await measureSwitchPass({ cache: args.cache, tables, account, ...(args.account === null ? { bankName: args.bank, runs } : {}) });
  stats.switches = switches.stats;
  problems.push(...switches.problems.map((problem) => `sets ${problem}`));

  for (const line of dryRunReport(stats)) console.log(line);
  // A line of a check can name a task and an item. For a synthetic bank that is fixture data.
  if (args.account === null) for (const problem of problems) console.log(`violation: ${problem}`);
  const verdict = dryRunVerdict(stats);
  for (const reason of verdict) console.log(`FAILED: ${reason}`);
  if (verdict.length === 0) console.log('OK');
  else process.exitCode = 1;

  if (args.probe) await runProbe({ titles: values['gear-tables'].order });
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
