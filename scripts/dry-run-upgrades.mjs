// The Upgrades pass of the dry run (stage 3b part 2 plan, sections 6 to 8, and ruling 12 of the project
// lead): what the page offers each synthetic bank, and the checks U1 to U8 of it.
//
//   node scripts/dry-run-upgrades.mjs --saved <dir> [--cache <dir>] [--bank <name>] [--read]
//
//   --saved  the folder with the saved wiki data (read only)
//   --cache  where the dataset cache is written; without it a folder of this script's own in the
//            temporary folder, which is emptied first
//   --bank   one bank; without it all eight
//   --read   prints the page as a player reads it, in place of the checks
//
// It prints the first fifteen entries with the price, the number of bosses and the score, then the counts
// and the times, and one line per fault. Every bank is run for its own levels and cash and for an ironman
// with the same bank; the golden cases of the plan take an item out of it.
//
// The claims of the list are held to the engines of the app themselves (U7): the account gets the item, and
// the setup the app opens for that boss and that style must wear it. The list is made here from the modules
// of src/shared, over the same datasets, and the list the engines make for the page must be the same one.
//
// Every bank is synthetic; an account file is not read. It is offline: the network it hands the engines
// fails every request, and a request that was tried is a fault.

import { rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { sectionValue } from '../src/shared/account.js';
import { parseBossPage } from '../src/shared/bosses/bossPage.js';
import { buildCatalogue } from '../src/shared/bosses/catalogue.js';
import { parseLadder } from '../src/shared/bosses/ladder.js';
import { bossOnTask } from '../src/shared/bosses/onTask.js';
import { buildReadiness, killCount } from '../src/shared/bosses/readiness.js';
import { buildItemIndex } from '../src/shared/items/index.js';
import { COINS, buildOwnedPool } from '../src/shared/items/owned.js';
import { resolveItemSets } from '../src/shared/items/ownership.js';
import { buildWikiItemIndex, listIdsOfName, resolveGroups } from '../src/shared/items/wikiIndex.js';
import { buildProgressCatalogue } from '../src/shared/progress/catalogue.js';
import { buildGearOrder } from '../src/shared/setup/better.js';
import { summariseVariants } from '../src/shared/setup/buildSetup.js';
import { buildConditionIndex } from '../src/shared/setup/conditions.js';
import { callZone, createSetupContext } from '../src/shared/setup/context.js';
import { buildWeaponOrder, resolveStaffOrder } from '../src/shared/setup/fill.js';
import { WORN_SLOTS } from '../src/shared/setup/gearCell.js';
import { buildClassIndex } from '../src/shared/setup/inventory.js';
import { parsePage } from '../src/shared/setup/page.js';
import { reasonSentence } from '../src/shared/setup/reasons.js';
import { buildRequiredIndex } from '../src/shared/setup/required.js';
import { buildDeathIndex, riskProfile } from '../src/shared/setup/risk.js';
import { buildSkillIndex } from '../src/shared/skilling/skillIndex.js';
import { createSlayerCatalogue } from '../src/shared/slayer/catalogue.js';
import { buildTaskLookups } from '../src/shared/slayer/taskName.js';
import { checkUpgrades } from '../src/shared/upgrades/check.js';
import { buildUpgrades, earnInSteps, placesOf } from '../src/shared/upgrades/upgrades.js';
import { readBossKeys } from './data/build-boss-keys.mjs';
import { loadSaved, savedRoot } from './data/saved.mjs';
import { datasetValues, writeDatasetCache } from './data/seed-cache.mjs';
import { readTables } from './data/validate-curated.mjs';
import { readSlayerTables } from './data/validate-slayer.mjs';
import { offlineEngines, syntheticAccount } from './dry-run.mjs';
import { readTravelTables } from './dry-run-travel.mjs';

const USAGE = 'usage: node scripts/dry-run-upgrades.mjs --saved <dir> [--cache <dir>] [--bank early|mid|late|edge|void|sets|skiller|skiller-low] [--read]';
export const UPGRADE_BANKS = Object.freeze(['early', 'mid', 'late', 'edge', 'void', 'sets', 'skiller', 'skiller-low']);
const DEFAULT_CACHE = path.join(os.tmpdir(), 'gearscape-dry-run-upgrades-cache');
const FIRST = 15;
// The activity of the wiki's general Slayer setup (plan, 6.1).
const GENERAL_SLAYER = 'Hellhounds';
// The banks hold their coins under an id of the game's own for another stack of coins; an account's
// bank holds them as 995.
const OTHER_COINS = 617;
// The most the list may take, in milliseconds, and the longest it may keep the app to itself (ruling 10).
export const UPGRADE_BUDGETS_MS = Object.freeze({ slowestList: 3000, longestStretch: 50 });

// The faults, in the order the report and the verdict name them, with the words of both.
const FAULTS = Object.freeze({
  threw: ['call threw', 'calls threw'],
  places: ['boss is open here and not in the boss list, or the other way round', 'bosses are open here and not in the boss list, or the other way round'],
  app: ['list of the app differs from the one made here', 'lists of the app differ from the ones made here'],
  U1: ['offered item was found', 'offered items were found'],
  U2: ['choice of the wiki is not what its table says', 'choices of the wiki are not what their table says'],
  U3: ['item stands in the wrong group for its price', 'items stand in the wrong group for their price'],
  U4: ['line speaks of buying to an ironman', 'lines speak of buying to an ironman'],
  U5: ['item cannot be worn by the account', 'items cannot be worn by the account'],
  U6: ['item loses to what is worn in the order of the wiki', 'items lose to what is worn in the order of the wiki'],
  U7: ['claim that the app does not keep in its setup', 'claims that the app does not keep in its setup'],
  U8: ['count, order or sentence is not true', 'counts, orders or sentences are not true'],
  golden: ['golden line differs', 'golden lines differ'],
  requests: ['request was tried', 'requests were tried'],
});
export const UPGRADE_FAULTS = Object.freeze(Object.keys(FAULTS));

const listOf = (value) => (Array.isArray(value) ? value : []);
const plain = (text) => String(text).replace(/[^A-Za-z0-9 ._()-]/g, '');
const entriesOf = (model) => listOf(model?.groups).flatMap((group) => group.entries);

// --- The accounts ----------------------------------------------------------------------------------

// The account of a synthetic bank at its own levels. mode: the mode of the account. less: the ids it does
// not hold here. more: ids it holds besides. Its coins count as coins.
export function upgradesAccount(bankName, at, { mode = 'main', less = [], more = [] } = {}) {
  const account = syntheticAccount(bankName, at);
  const { bank } = account.sections;
  const items = bank.value.items.filter(({ id }) => !less.includes(id)).map((item) => (item.id === OTHER_COINS ? { ...item, id: COINS } : item));
  const marks = [mode, less.length > 0 ? `without ${less.join(' ')}` : '', more.length > 0 ? `with ${more.join(' ')}` : ''].filter(Boolean).join(' ');
  return { ...account, id: `${account.id} ${bankName} ${marks}`, mode, sections: { ...account.sections, bank: { ...bank, value: { ...bank.value, items: [...items, ...more.map((id) => ({ id, qty: 1 }))] } } } };
}

const NO_ITEMS = buildItemIndex(null, null);
const cashOf = (account) => buildOwnedPool(account, NO_ITEMS, {}).gp;

// --- The world of the list -------------------------------------------------------------------------

// What the pass works with, once for every bank: the engines over the seeded cache, and what they make a
// list from. cache: the folder of the cache. tables: the curated tables.
export async function upgradesWorld({ cache, tables }) {
  const offline = await offlineEngines({ cache, tables });
  await offline.engines.warm();
  const { values } = offline;
  const gear = values['gear-tables'];
  const index = buildWikiItemIndex({ itemRows: values['item-index']?.rows ?? null, equipment: values.equipment, aliases: values.aliases, mapping: values.mapping });
  const groups = resolveGroups(tables.wikiGroups, values.equipment, tables.itemEquivalents);
  const conditionIndex = buildConditionIndex(tables.itemConditions, index, tables.equipmentSets, groups);
  const classIndex = buildClassIndex(tables.consumableClasses, index);
  const parsed = new Map();
  const pages = (title) => {
    if (!parsed.has(title)) parsed.set(title, Object.hasOwn(gear.pages, title) ? parsePage(gear.pages[title]) : null);
    return parsed.get(title);
  };
  const env = { index, groups, conditionIndex, variantRules: tables.variantRules, categories: listOf(values.monsters?.categories) };
  const catalogue = buildCatalogue({
    bossKeys: tables.bossKeys, pages, monsters: values.monsters.rows, bossPage: parseBossPage(values['boss-pages'].boss.content), ladder: parseLadder(values['boss-pages'].ladder.content),
    moneyMaking: values['money-making'], combatAchievements: values['combat-achievements']?.tasks ?? null, env,
  });
  const slayer = createSlayerCatalogue({
    monsters: values.monsters.rows, categories: env.categories, slayerTasks: values['slayer-tasks'], gearTitles: listOf(gear.order), pages, bosses: catalogue.bosses,
    aliases: tables.slayerTaskAliases, env, gonePages: tables.travelPages?.goneMonsterPages ?? null,
  });
  const gearTables = listOf(gear.order).flatMap((title) => listOf(gear.pages[title]?.tables));
  const idsOf = (name, slot) => listIdsOfName(index, groups, name, slot);
  return {
    ...offline,
    tables,
    catalogue,
    slayer,
    byKey: new Map(catalogue.bosses.map((entry) => [entry.key, entry])),
    lookups: buildTaskLookups({ bossKeys: tables.bossKeys, categories: env.categories, aliases: tables.slayerTaskAliases }),
    milestones: buildProgressCatalogue({ quests: null, questList: null, pages: null, caTasks: null, milestones: tables.milestones, questNames: tables.questNames, bossKeys: tables.bossKeys, index }).milestones,
    shared: {
      index, groups, conditionIndex, classIndex,
      requiredIndex: buildRequiredIndex(tables.slayerRequiredItems, { index, classIndex, conditionIndex }),
      combatClasses: tables.slayerCombatClasses,
      weaponOrder: buildWeaponOrder(gearTables.map((table) => ({ weapon: table?.slots?.weapon, twoHanded: table?.slots?.['2h'] })), (name) => idsOf(name, 'weapon')),
      specialOrder: buildWeaponOrder(gearTables.map((table) => ({ weapon: table?.slots?.special })), (name) => idsOf(name, 'weapon')),
      gearOrder: buildGearOrder(gearTables, idsOf),
      staffOrder: resolveStaffOrder(tables.poweredStaffOrder, index),
      sets: resolveItemSets(tables.itemSets, index),
      prices: values.prices,
      monsters: values.monsters.rows,
      deathIndex: buildDeathIndex(tables.deathItems, index),
      skilling: buildSkillIndex(tables.skilling, index),
    },
  };
}

// The context of an account, and every boss with its state and its call, as the boss list works them out,
// with the risk profile a setup of it opens with.
function bossesOf(world, account) {
  const ctx = createSetupContext({ account, ...world.shared });
  const settings = world.settings.get();
  const kcOf = (key) => (world.byKey.has(key) ? killCount(world.byKey.get(key), account) : null);
  const bosses = world.catalogue.bosses.map((entry) => {
    const { activity } = entry;
    const base = { activity, variant: null, taskCtx: bossOnTask(entry, sectionValue(account, 'slayer'), world.lookups), kcOf, ...callZone(activity, false), wildernessTask: false, task: null, monster: null };
    const summaries = activity === null ? null : summariseVariants(ctx, base);
    const { state } = buildReadiness(entry, ctx, base, summaries);
    const risk = activity === null ? null : riskProfile(base, settings);
    const call = risk === null ? base : { ...base, risk };
    return { entry, state, call, summaries: risk?.on === true ? summariseVariants(ctx, call) : summaries };
  });
  const activity = world.slayer.entry(GENERAL_SLAYER)?.activity ?? null;
  if (activity === null) return { ctx, bosses, slayer: null };
  const call = { activity, variant: null, taskCtx: { onTask: false, taskName: null, category: null }, kcOf: () => null, ...callZone(activity, false), wildernessTask: false, task: null, monster: null };
  return { ctx, bosses, slayer: { call, summaries: summariseVariants(ctx, call) } };
}

// → { model, ctx, places, bosses, ms, stretch }: the list of an account, the time it took once the bosses
// were worked out, and the longest it kept the event loop between two of its turns.
export async function upgradesFor(world, account) {
  const { ctx, bosses, slayer } = bossesOf(world, account);
  const places = placesOf(bosses, slayer);
  const started = performance.now();
  let since = started;
  let stretch = 0;
  const turn = () => {
    stretch = Math.max(stretch, performance.now() - since);
  };
  const model = await buildUpgrades({
    ctx, places, wear: world.tables.wearRequirements, milestones: world.milestones, gp: cashOf(account),
    yieldImpl: async () => {
      turn();
      await nextTurn();
      since = performance.now();
    },
  });
  turn();
  return { model, ctx, places, bosses, ms: performance.now() - started, stretch };
}

// What the engines of the app wear in a setup of an account: (activityId, variantId, id|null) → a promise of
// { [slot]: ownedId|null }, with the item in its bank or as the bank is. accountWith: (ids) → the account.
function appWears({ engines, held, settings }, accountWith) {
  const opened = new Map();
  const open = async (activityId, variantId, id) => {
    const account = accountWith(id === null ? [] : [id]);
    if (!held.has(account.id)) {
      held.clear();
      held.set(account.id, account);
    }
    settings.mode = 'bank';
    const view = await engines.setup(account.id, { activityId, variantId, onTask: false, monster: null });
    if (view?.chosen?.variantId !== variantId) return {};
    return Object.fromEntries(WORN_SLOTS.map((slot) => [slot, view.result.slots[slot]?.pick?.ownedId ?? null]));
  };
  return (activityId, variantId, id) => {
    if (id !== null) return open(activityId, variantId, id);
    const key = `${activityId} ${variantId}`;
    if (!opened.has(key)) opened.set(key, open(activityId, variantId, null));
    return opened.get(key);
  };
}

// --- The list of the app -----------------------------------------------------------------------------

// view: the NextStepsView of engines.progress(), or null. → (goalId) → the group of Next steps the goal
// stands in, or null: what the engines order the items to earn by (earnInSteps()).
export function stepsOf(view) {
  const goals = [view?.pinned ?? null, ...(Array.isArray(view?.groups) ? view.groups : []).flatMap((group) => (Array.isArray(group.goals) ? group.goals : []))];
  const steps = new Map(goals.filter((goal) => goal !== null).map((goal) => [goal.id, goal.group]));
  return (goalId) => steps.get(goalId) ?? null;
}

const groupKey = (group) => `${group.key}${group.upTo === undefined ? '' : ` ${group.upTo}`}`;
const groupKeys = (model) => model.groups.map(groupKey).join(', ') || 'none';
const namesOf = (group) => group.entries.map(({ name }) => name).join(', ');
const claimWords = (entry) => `${entry.name} at ${entry.at.map(({ activityId, variantId, row }) => `${activityId} ${variantId} choice ${row}`).join(', ')}`;

// made: the list made here. shown: what engines.upgrades() answered for the same account. → what the first
// difference is, or null where the app shows this list: the same groups with the same entries in the same
// order, each at the same price and claimed at the same places, tables and rows.
export function appProblem(made, shown) {
  if (shown === null || typeof shown !== 'object' || !Array.isArray(shown.groups)) return 'the app shows no list';
  if (groupKeys(shown) !== groupKeys(made)) return `the app shows the groups ${groupKeys(shown)}, and this list ${groupKeys(made)}`;
  for (const [g, group] of made.groups.entries()) {
    const other = shown.groups[g];
    if (namesOf(other) !== namesOf(group)) return `the app shows ${groupKey(group)}: ${namesOf(other)}, and this list ${namesOf(group)}`;
    for (const [e, entry] of group.entries.entries()) {
      const same = other.entries[e];
      if (same.price !== entry.price) return `the app prices ${entry.name} at ${same.price}, and this list at ${entry.price}`;
      if (claimWords(same) !== claimWords(entry)) return `the app claims ${claimWords(same)}, and this list ${claimWords(entry)}`;
    }
  }
  return null;
}

// --- The golden cases (section 8 of the plan) --------------------------------------------------------

// The cases, each a bank in a mode, with what its list must say. without: the item taken out of the bank.
//   offered: { name: { first: at the latest so manyeth of its price, bosses: at no fewer } }. never: names.
//   top: the first of the price band up to that sum. earn: names under "To earn".
export const UPGRADE_GOLDEN = Object.freeze([
  { label: 'mid without its whip', bank: 'mid', without: [4151], offered: { 'Abyssal whip': { first: 3, bosses: 5 } } },
  { label: 'late', bank: 'late', never: ['Helm of Neitiznot', 'Dragon scimitar'], top: { 1e8: 'Amulet of rancour' } },
  { label: 'early as an ironman', bank: 'early', mode: 'ironman', earn: ['Barrows gloves', 'Fire cape'] },
]);
const BANDS = [1e6, 1e7, 1e8, Infinity];
const bandOf = (price) => BANDS.find((upTo) => price <= upTo);

// golden: a row of UPGRADE_GOLDEN. model: the list of its bank. → [string]: what differs. The price of an
// item decides which others it is measured with, whatever the cash of the bank puts together.
export function goldenProblems(golden, model) {
  const entries = model.groups.filter(({ key }) => key !== 'earn').flatMap((group) => group.entries);
  const ofBand = (upTo) => entries.filter(({ price }) => price !== null && bandOf(price) === upTo).sort((a, b) => b.score - a.score);
  const found = [];
  for (const [name, { first, bosses }] of Object.entries(golden.offered ?? {})) {
    const entry = entries.find((each) => each.name === name);
    if (entry === undefined) {
      found.push(`${name} is not offered`);
      continue;
    }
    const at = ofBand(bandOf(entry.price)).indexOf(entry) + 1;
    if (at > first) found.push(`${name} is number ${at} of its price, not among the first ${first}`);
    if (entry.bosses < bosses) found.push(`${name} is better at ${entry.bosses} bosses, not at ${bosses} or more`);
  }
  for (const name of listOf(golden.never)) if (entriesOf(model).some((entry) => entry.name === name)) found.push(`${name} is offered`);
  for (const [upTo, name] of Object.entries(golden.top ?? {})) {
    const first = ofBand(Number(upTo))[0]?.name ?? 'nothing';
    if (first !== name) found.push(`${first} is the first up to ${upTo}, not ${name}`);
  }
  for (const name of listOf(golden.earn)) if (!listOf(model.groups.find(({ key }) => key === 'earn')?.entries).some((entry) => entry.name === name)) found.push(`${name} is not under "To earn"`);
  return found.map((problem) => `golden: ${golden.label}: ${problem}`);
}

// --- The pass ----------------------------------------------------------------------------------------

// world: upgradesWorld(). bankName: which bank. → { stats, problems, model }: the counts of upgradesReport(),
// one line per fault, and the list of the bank at its own cash.
export async function measureUpgrades(world, bankName, { now = Date.now() } = {}) {
  const { engines, held, network } = world;
  const stats = { places: 0, entries: 0, claims: 0, hidden: 0, faults: Object.fromEntries(UPGRADE_FAULTS.map((name) => [name, 0])), ms: { slowestList: 0, longestStretch: 0, checks: 0 } };
  const problems = [];
  const fault = (name, problem) => {
    stats.faults[name] += 1;
    problems.push(`${bankName}: ${problem}`);
  };
  // The list of an account, held to every check.
  const listFor = async (label, given) => {
    const accountWith = (more) => upgradesAccount(bankName, now, { ...given, more });
    const account = accountWith([]);
    const { model: made, ctx, places, bosses, ms, stretch } = await upgradesFor(world, account);
    stats.ms.slowestList = Math.max(stats.ms.slowestList, ms);
    stats.ms.longestStretch = Math.max(stats.ms.longestStretch, stretch);
    held.clear();
    held.set(account.id, account);
    // The items to earn in the order of Next steps, as the engines put them.
    const model = earnInSteps(made, stepsOf(await engines.progress(account.id)));
    const rows = new Map((await engines.bosses(account.id)).rows.map((row) => [row.key, row.state]));
    for (const { entry, state } of bosses) if (rows.get(entry.key) !== state) fault('places', `${label}: ${entry.key} is ${state}, and ${rows.get(entry.key)} in the boss list`);
    const differs = appProblem(model, await engines.upgrades(account.id));
    if (differs !== null) fault('app', `${label}: app: ${differs}`);

    const from = performance.now();
    // A boss of a page it shares is no place of its own, and a setup of its own is claimed at it.
    const activities = new Map([...bosses.filter(({ call }) => call?.activity).map(({ call }) => [call.activity.id, call.activity]), ...places.map((place) => [place.activityId, place.call.activity])]);
    const found = await checkUpgrades(model, { ctx, wear: world.tables.wearRequirements, activityOf: (id) => activities.get(id) ?? null, setupOf: appWears(world, accountWith) });
    for (const problem of found) fault(problem.slice(0, 2), `${label}: ${problem}`);
    stats.ms.checks += performance.now() - from;
    stats.places = Math.max(stats.places, places.length);
    return model;
  };
  const guarded = async (label, work) => {
    try {
      return await work();
    } catch (error) {
      fault('threw', `${label}: threw: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  };

  const model = await guarded('its own cash', () => listFor('its own cash', {}));
  if (model !== null) {
    stats.entries = entriesOf(model).length;
    stats.claims = entriesOf(model).reduce((sum, entry) => sum + entry.at.length, 0);
    stats.hidden = Object.values(model.hidden?.params ?? {}).reduce((sum, count) => sum + count, 0);
  }
  const iron = await guarded('an ironman', () => listFor('an ironman', { mode: 'ironman' }));
  for (const golden of UPGRADE_GOLDEN.filter((each) => each.bank === bankName)) {
    const shown = golden.without ? await guarded(golden.label, () => listFor(golden.label, { less: golden.without })) : golden.mode ? iron : model;
    if (shown !== null) for (const problem of goldenProblems(golden, shown)) fault('golden', problem);
  }
  held.clear();
  for (let n = network.attempted(); n > 0; n -= 1) fault('requests', 'a request was tried');
  return { stats, problems, model };
}

const inShort = (price) => (price >= 1e6 ? `${Math.round(price / 1e5) / 10}M` : price >= 1e3 ? `${Math.round(price / 1e2) / 10}K` : String(price));
const priceOf = ({ price, goalId }) => (price === null ? (goalId === null ? 'no price' : 'to earn') : inShort(price));
const countOf = ({ bosses, slayer }) => `${bosses} boss${bosses === 1 ? '' : 'es'}${slayer ? ' and Slayer' : ''}`;
const overGroup = ({ heading, upTo }) => (upTo === undefined ? heading : upTo === null ? `${heading}, above ${inShort(1e8)}` : `${heading}, up to ${inShort(upTo)}`);

// → the lines of the first entries of a list, in the order of the page, under what stands over them. To
// earn: the first five besides, where the fifteen end before them.
export function firstLines(model, count = FIRST) {
  const lines = [];
  let left = count;
  for (const group of listOf(model?.groups)) {
    const shown = group.entries.slice(0, group.key === 'earn' ? Math.max(left, group.shown) : left);
    if (shown.length === 0) continue;
    lines.push(`${overGroup(group)}:`, ...shown.map((entry) => `  ${entry.name} | ${entry.slot} | ${priceOf(entry)} | ${countOf(entry)} | score ${entry.score}`));
    left = Math.max(0, left - shown.length);
  }
  return lines.length > 0 ? lines : [model?.none ? reasonSentence(model.none) : 'no list'];
}

// → the lines of the page as a player reads it: the groups with as many entries as each shows, and under an
// entry its sentences and the first places of it.
export function pageLines(model) {
  const say = (each) => (each === null ? [] : [reasonSentence(each)]);
  return [
    ...say(model.order),
    ...model.groups.flatMap((group) => [
      '', `## ${overGroup(group)} (${group.entries.length})`,
      ...group.entries.slice(0, group.shown).flatMap((entry) => [
        `${[entry.name, entry.slot, priceOf(entry)].join(' · ')}   ${reasonSentence(entry.reason)}`,
        ...entry.at.slice(0, 5).map((at) => `      ${reasonSentence(at.reason)}`),
        ...say(entry.wear).map((line) => `      ${line}`),
        ...say(entry.step ?? null).map((line) => `      ${line}`),
      ]),
    ]),
    '', ...say(model.hidden), ...say(model.none),
  ];
}

// → the lines of the report, each "<label>: <number>". A figure that is not known is -1.
export function upgradesReport(stats) {
  const line = (label, value) => `${plain(`upgrades ${label}`)}: ${Number.isFinite(value) ? Math.round(value * 10) / 10 : -1}`;
  return [
    line('places', stats.places),
    line('entries', stats.entries),
    line('claims', stats.claims),
    line('items left out', stats.hidden),
    ...UPGRADE_FAULTS.map((fault) => line(FAULTS[fault][1], stats.faults?.[fault])),
    line('ms the slowest list', stats.ms?.slowestList),
    line('ms the longest stretch', stats.ms?.longestStretch),
    line('ms the checks', stats.ms?.checks),
  ];
}

// → why the pass fails, one line per reason; [] for a pass that is sound.
export function upgradesVerdict(stats) {
  const counts = ['places', 'entries', 'claims'].filter((field) => !(stats[field] > 0)).map((field) => `upgrades: no ${field} were checked`);
  const faults = UPGRADE_FAULTS.filter((fault) => stats.faults[fault] > 0).map((fault) => `upgrades: ${stats.faults[fault]} ${FAULTS[fault][stats.faults[fault] === 1 ? 0 : 1]}`);
  const slow = Object.entries(UPGRADE_BUDGETS_MS).filter(([key, budget]) => stats.ms[key] > budget).map(([key, budget]) => `upgrades: ${key} took ${Math.round(stats.ms[key])} ms, over ${budget}`);
  return [...counts, ...faults, ...slow];
}

// --- The script --------------------------------------------------------------------------------------

// → { saved, cache, banks, read }. Throws for an argument it does not know, a flag without its value, a
// bank that is none of the eight, and a path that names a .runelite folder.
export function upgradesArgs(argv) {
  const given = { saved: null, cache: null, bank: null, read: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--read') {
      given.read = true;
      continue;
    }
    if (!['--saved', '--cache', '--bank'].includes(flag)) throw new Error(`${USAGE}\nunknown argument: ${flag}`);
    const value = argv[i + 1];
    if (typeof value !== 'string' || value === '' || value.startsWith('--')) throw new Error(`${USAGE}\n${flag} needs a value`);
    given[flag.slice(2)] = value;
    i += 1;
  }
  if (given.saved === null) throw new Error(`${USAGE}\n--saved is required`);
  if (given.cache?.toLowerCase().includes('.runelite')) throw new Error(`${USAGE}\nrefused: --cache names a .runelite folder, which no dev script reads or writes`);
  if (given.bank !== null && !UPGRADE_BANKS.includes(given.bank)) throw new Error(`${USAGE}\n--bank is one of ${UPGRADE_BANKS.join(', ')}`);
  return { saved: savedRoot(['--saved', given.saved]), cache: given.cache ?? DEFAULT_CACHE, banks: given.bank === null ? [...UPGRADE_BANKS] : [given.bank], read: given.read };
}

async function main(argv) {
  const args = upgradesArgs(argv);
  const saved = loadSaved(args.saved);
  // Only the folder of this script's own name is emptied; a folder that was named is added to.
  if (args.cache === DEFAULT_CACHE) rmSync(args.cache, { recursive: true, force: true });
  const now = Date.now();
  await writeDatasetCache(args.cache, await datasetValues(saved, { now }), now);
  const world = await upgradesWorld({ cache: args.cache, tables: { ...readTables(), ...readSlayerTables(), bossKeys: readBossKeys(), ...readTravelTables() } });

  const failed = [];
  for (const bankName of args.banks) {
    console.log(`bank ${bankName}`);
    if (args.read) {
      for (const line of pageLines((await upgradesFor(world, upgradesAccount(bankName, now))).model)) console.log(line);
      continue;
    }
    const { stats, problems, model } = await measureUpgrades(world, bankName, { now });
    for (const line of [...firstLines(model), ...upgradesReport(stats)]) console.log(line);
    for (const problem of problems) console.log(`violation: ${problem}`);
    failed.push(...upgradesVerdict(stats).map((reason) => `${bankName}: ${reason}`));
  }
  if (args.read) return;
  for (const reason of failed) console.log(`FAILED: ${reason}`);
  if (failed.length === 0) console.log('OK');
  else process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
