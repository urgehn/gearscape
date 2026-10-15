// The route pass of the dry run (scripts/dry-run-travel.mjs; Getting there, task 8): its own check
// of a view, the golden table, the accounts of its runs and its report. The pass itself goes over
// the saved wiki data, which no test reads; here the views are built from the travel fixtures by
// the route code (buildTravel), the check is given the same fixture data, and each condition is
// shown to fail on a view doctored in one place. The engines are the app's over a seeded fixture
// cache in one test, and a stand-in that hands out those views in the others.
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { datasetValues, writeDatasetCache } from '../../scripts/data/seed-cache.mjs';
import {
  COVERAGE_FLOOR,
  GOLDEN_ACCOUNTS,
  GOLDEN_WAYS,
  KONAR,
  TRAVEL_BUDGETS_MS,
  TRAVEL_FAULTS,
  TRAVEL_FORMS,
  goldenCheck,
  goldenWaiting,
  measureTravelPass,
  travelAccount,
  travelCheck,
  travelCheckData,
  travelRuns,
  travelVerdict,
} from '../../scripts/dry-run-travel.mjs';
import { dryRunReport, measureTravel, slayerEntriesOf } from '../../scripts/dry-run.mjs';
import { fixtureRaw } from '../../scripts/smoke-profile.mjs';
import { travelEntry } from '../../src/main/wiki/travelPages.js';
import { sectionValue } from '../../src/shared/account.js';
import { ownedCounts, poolComplete } from '../../src/shared/items/owned.js';
import { SKILL_KEYS, xpForLevel } from '../../src/shared/skills.js';
import { buildTravel, buildTravelShared } from '../../src/shared/travel/travel.js';
import * as fx from '../shared/setup/data.js';
import {
  STAND_IN_MONSTER_TITLES, STAND_IN_PLACE_TITLES, placePages, standInMonsterPages, standInPlacePages, strategyPages, transportTable, travelIndex, travelItemRows,
  travelMonsterPages, travelTaskPages,
} from '../shared/travel/data.js';

const LINE = /^[A-Za-z][A-Za-z0-9 ._()-]*: -?\d+(\.\d+)?$/;

// --- The fixture data, as the datasets of the dry run hold it -------------------------------------

const held = ({ title, revid, timestamp, content }) => ({ title, revid, timestamp, content, checkedAt: fx.FIXTURE_NOW, stale: false });
const gearPages = [...strategyPages(), ...fx.GOLDEN.map(fx.rawPage), ...fx.SLAYER_GOLDEN.map(fx.slayerRawPage)].map(held);
// Marim, the place of a golden line read in the view of the Monkeys task (review of 2026-10-15
// after Q1, finding 1), is the saved page; the others are the pages written for the tests.
const travelPages = [...standInPlacePages(), ...standInMonsterPages(), ...placePages().filter((page) => page.title === 'Marim')];
const LIST = { generatedAt: '2026-10-15', places: ['Barrows', 'Marim', 'Taverley Dungeon', ...STAND_IN_PLACE_TITLES].sort(), monsterPages: [...STAND_IN_MONSTER_TITLES].sort(), konarAreas: [] };
const VALUES = {
  'gear-tables': { order: gearPages.map((page) => page.title), pages: Object.fromEntries(gearPages.map((page) => [page.title, page])) },
  'slayer-tasks': { ...fx.slayerTasksValue(), pages: { ...fx.slayerTasksValue().pages, ...Object.fromEntries(travelTaskPages().map((page) => [page.title, held(page)])) } },
  'boss-pages': { boss: { content: fx.bossWikitext() } },
  'travel-pages': { pages: Object.fromEntries(travelPages.map((page) => [page.title, travelEntry(page, [page.title])])), order: travelPages.map((page) => page.title), checkedAt: fx.FIXTURE_NOW },
  'item-index': { rows: travelItemRows() },
  monsters: { rows: fx.monsterRows(), categories: fx.slayerCategories() },
};
// The entries of the fixtures' Slayer catalogue, as slayerEntriesOf() of the dry run hands them.
const ENTRIES = fx.slayerCatalogue().categories.map((category) => fx.slayerCatalogue().entry(category)).map((entry) => ({
  category: entry.category,
  taskPage: entry.taskPage,
  monsterPages: entry.monsterPages.map((monster) => monster.page),
}));

// The shipped table, validated against the pages of Q1 (2026-10-15); a copy as Q1's default left
// the rows the golden table waits for (the fairy ring and Kharyrll Teleport not validated, no fairy
// code read), with which no way of a spell is ever suggested; and a copy with those rows validated
// and the codes read.
const SHIPPED = transportTable();
function q1Default() {
  const table = structuredClone(SHIPPED);
  for (const method of table.methods) if (['system:fairy ring', 'spell:kharyrll teleport'].includes(method.id)) method.validated = false;
  return { ...table, fairyCodesFrom: null, fairyCodes: [] };
}
function validatedCopy() {
  const table = structuredClone(SHIPPED);
  for (const method of table.methods) if (['system:fairy ring', 'spell:kharyrll teleport'].includes(method.id)) method.validated = true;
  return { ...table, fairyCodesFrom: { page: 'Fairy rings', revid: 1 } };
}
const tablesWith = (transports) => ({ ...fx.tables(), transports, travelPages: LIST });
const sharedOf = (transports) => buildTravelShared({
  bossPage: fx.bossRows(),
  catalogue: fx.catalogue().bosses,
  slayer: fx.slayerCatalogue(),
  gearTables: VALUES['gear-tables'],
  slayerTasks: VALUES['slayer-tasks'],
  travelPages: VALUES['travel-pages'],
  tables: { transports, travelPages: LIST },
  index: travelIndex(),
  quests: null,
});
const dataOf = (transports) => travelCheckData(tablesWith(transports), VALUES, { entries: ENTRIES });

// --- Accounts and views --------------------------------------------------------------------------

const skills = (level) => Object.fromEntries(SKILL_KEYS.map((key) => [key, { level, xp: xpForLevel(level), rank: null }]));
const ctxOf = (account) => ({ account, counts: ownedCounts(account), complete: poolComplete(account), kcOf: () => null, onTaskFor: () => 'unknown' });
// Desert Treasure I and Sins of the Father finished, 70 in every skill, a shark in the bank, the
// pool complete: Kharyrll Teleport is open, no item of Barrows' other ways is found.
const SPELLER = fx.accountWith({ quests: { 'Desert Treasure I': 'FINISHED', 'Sins of the Father': 'FINISHED' }, skills: skills(70), bank: [{ id: 385, qty: 1 }], inventory: [], equipment: [] });
// The same with the Ring of shadows (28327) and the mark of its Stranglewood teleport.
const RINGER = fx.accountWith({
  quests: { 'Desert Treasure I': 'FINISHED' },
  skills: skills(70),
  bank: [{ id: 28327, qty: 1 }],
  inventory: [],
  equipment: [],
  manual: { unlocks: { 'travel:ring-of-shadows:stranglewood': true } },
});
const konarFacts = (location) => ({ call: { name: 'Blue Dragons', tier: 'T2', master: KONAR, location, unknownName: null } });
const viewOf = (shared, subject, account, { monster = null, task = null } = {}) => buildTravel(shared, { subject, monster, account, reqCtx: ctxOf(account), task });

const placesOf = (view) => view.groups.flatMap((group) => group.places);
const routeOf = (view) => placesOf(view)[0].route;
const wayAt = (route, index) => [route.suggested, ...route.others, ...route.locked].find((way) => way?.index === index);
const faultsOf = (view, data, more = {}) => travelCheck(view, { ...data, ...more }).faults;
const none = () => Object.fromEntries(TRAVEL_FAULTS.map((fault) => [fault, 0]));

describe('dry run: the travel check', () => {
  const data = dataOf(validatedCopy());
  const shared = sharedOf(validatedCopy());
  // Barrows for SPELLER: by hand, way 5 ("Kharyrll Teleport … to Canifis, … then use the travel
  // option" of the swamp boaty) is the first open way: ways 0 to 4 need an item, the fairy ring
  // (Fairytale II not synced) or a level SPELLER does not have, way 6 on is listed after it.
  const barrows = () => viewOf(shared, { kind: 'boss', key: 'barrows-chests' }, SPELLER);
  // Vardorvis for RINGER: way 0, the ring of shadows to the Stranglewood, open with its mark.
  const vardorvis = () => viewOf(shared, { kind: 'boss', key: 'vardorvis' }, RINGER);
  // Blue Dragons from Konar, assigned to Taverley Dungeon: that place alone, nine behind the fold.
  const konar = () => viewOf(shared, { kind: 'task', category: 'Blue Dragons' }, RINGER, { task: konarFacts('Taverley Dungeon') });

  it('dry run: the travel check finds nothing in sound views', () => {
    expect(routeOf(barrows()).suggested.index).toBe(5);
    expect(routeOf(vardorvis()).suggested.steps[0].methods[0].name).toBe('Ring of shadows to the Stranglewood');
    // Both rows of the area stand outside the fold (review of 2026-10-15, finding 6).
    expect(placesOf(konar()).map((place) => place.label)).toEqual(['Taverley Dungeon', 'Taverley Dungeon (upper level)']);
    expect(konar().elsewhere.places).toHaveLength(8);

    expect(faultsOf(barrows(), data, { account: SPELLER })).toEqual(none());
    expect(faultsOf(vardorvis(), data, { account: RINGER })).toEqual(none());
    expect(faultsOf(konar(), data, { account: RINGER, area: 'Taverley Dungeon' })).toEqual(none());
    // As Q1's default left the table, with no spell validated: Barrows has no suggestion, and
    // nothing is wrong.
    const plain = viewOf(sharedOf(q1Default()), { kind: 'boss', key: 'barrows-chests' }, SPELLER);
    expect(routeOf(plain).suggested).toBeNull();
    expect(faultsOf(plain, dataOf(q1Default()), { account: SPELLER })).toEqual(none());
    // The shipped table validates the spell from its row of the bucket (R1): way 5 is suggested.
    const shipped = viewOf(sharedOf(SHIPPED), { kind: 'boss', key: 'barrows-chests' }, SPELLER);
    expect(routeOf(shipped).suggested.index).toBe(5);
    expect(faultsOf(shipped, dataOf(SHIPPED), { account: SPELLER })).toEqual(none());
  });

  it('dry run: the travel check fails on each of its conditions', () => {
    // Each case doctors a sound view in one place; the fault it names is counted.
    const cases = [
      ['notOpen', barrows, SPELLER, (view) => {
        // The locked way 7 (unmet) shown as the suggestion.
        const route = routeOf(view);
        route.suggested = { ...route.locked[0], status: 'met' };
        route.locked = [];
      }],
      ['metNotMet', barrows, SPELLER, (view) => {
        // A method of the way 0, not known, shown as met.
        wayAt(routeOf(view), 0).steps[0].methods[0].status = 'met';
      }],
      ['dropped', barrows, SPELLER, (view) => {
        // The suggested way with its Kharyrll Teleport dropped: only the swamp boaty is left.
        const way = routeOf(view).suggested;
        way.steps = way.steps.filter((step) => step.methods[0].id !== 'spell:kharyrll teleport');
      }],
      ['connectorsOnly', barrows, SPELLER, (view) => {
        const way = routeOf(view).suggested;
        way.steps = way.steps.filter((step) => step.methods[0].id !== 'spell:kharyrll teleport');
      }],
      ['noDestination', vardorvis, RINGER, (view) => {
        // A ring of shadows without its destination.
        routeOf(view).suggested.steps[0].methods[0].name = 'Ring of shadows';
      }],
      ['noPlace', barrows, SPELLER, (view) => {
        view.groups = [];
      }],
      ['notOfData', barrows, SPELLER, (view) => {
        Object.assign(placesOf(view)[0], { key: 'somewhere-else', label: 'Somewhere else' });
      }],
      ['lockedMet', barrows, SPELLER, (view) => {
        // The open way folded as locked.
        const route = routeOf(view);
        route.locked = [...route.locked, { ...route.suggested, status: 'unmet' }];
        route.suggested = null;
      }],
      ['lockedNotUnmet', barrows, SPELLER, (view) => {
        // A way not known folded as locked.
        const route = routeOf(view);
        const way = wayAt(route, 0);
        route.others = route.others.filter((each) => each !== way);
        route.locked = [...route.locked, way];
      }],
      ['konar', konar, RINGER, (view) => {
        // A Konar run with a place outside the fold that is not the area.
        view.groups[0].places.push(view.elsewhere.places.shift());
      }],
      ['konar', konar, RINGER, (view) => {
        // A Konar run with no place outside the fold.
        view.elsewhere.places.unshift(...view.groups[0].places);
        view.groups = [];
      }],
      ['konar', konar, RINGER, (view) => {
        // A Konar run whose area the view does not say.
        view.notes = [];
      }],
      ['badKey', vardorvis, RINGER, (view) => {
        routeOf(view).suggested.steps[0].methods[0].unlocks[0].id = 'travel:Not An Id';
      }],
      ['wayNotFound', barrows, SPELLER, (view) => {
        wayAt(routeOf(view), 0).text.params.text = 'Words that stand on no page.';
      }],
    ];
    for (const [fault, build, account, doctor] of cases) {
      const view = structuredClone(build());
      doctor(view);
      const area = build === konar ? 'Taverley Dungeon' : null;
      const { faults, problems } = travelCheck(view, { ...data, account, area });
      expect(faults[fault], `${fault}: ${problems.join(' | ')}`).toBeGreaterThan(0);
      expect(problems.some((line) => line.startsWith(`${fault}: `)), fault).toBe(true);
    }
    // The dropped Kharyrll Teleport is named, and the suggestion is no longer open.
    const dropped = structuredClone(barrows());
    routeOf(dropped).suggested.steps.shift();
    const { faults, problems } = travelCheck(dropped, { ...data, account: SPELLER });
    expect(faults).toMatchObject({ dropped: 1, connectorsOnly: 1 });
    expect(problems).toContain('dropped: "Barrows", Barrows/Strategies way 5: spell:kharyrll teleport');
    // A view checked for an account that cannot use its suggestion (Desert Treasure I not
    // started): the account changed under it.
    const noQuest = fx.accountWith({ quests: { 'Desert Treasure I': 'NOT_STARTED' }, skills: skills(70), bank: [{ id: 385, qty: 1 }], inventory: [], equipment: [] });
    expect(faultsOf(barrows(), data, { account: noQuest })).toMatchObject({ notOpen: 1, metNotMet: 1 });
  });

  it('dry run: a picked monster without places of its own, of a task without a table, shows its fellows\' places, and they are places of the data', () => {
    // Rockslugs has no task page; of its monster pages the fixtures hold Rockslug (five LocLines,
    // saved by R3) and not Giant rockslug, the superior, so picked it has no place of its own and the
    // view shows Rockslug's (review of 2026-10-15, finding 8). Those are the places of the task.
    const rockslug = travelMonsterPages().find((page) => page.title === 'Rockslug');
    const values = { ...VALUES, 'travel-pages': { ...VALUES['travel-pages'], pages: { ...VALUES['travel-pages'].pages, Rockslug: travelEntry(rockslug, ['Rockslug']) }, order: [...VALUES['travel-pages'].order, 'Rockslug'] } };
    const withSlug = buildTravelShared({
      bossPage: fx.bossRows(),
      catalogue: fx.catalogue().bosses,
      slayer: fx.slayerCatalogue(),
      gearTables: values['gear-tables'],
      slayerTasks: values['slayer-tasks'],
      travelPages: values['travel-pages'],
      tables: { transports: SHIPPED, travelPages: LIST },
      index: travelIndex(),
      quests: null,
    });
    const view = viewOf(withSlug, { kind: 'task', category: 'Rockslugs' }, SPELLER, { monster: 'Giant rockslug' });
    expect(view.notes.map((note) => note.code)).toEqual(['PLACE_FROM_OTHER_MONSTERS']);
    expect(placesOf(view).map((place) => place.label)).toEqual(expect.arrayContaining(['Lumbridge Swamp Caves', 'Tonali Cavern']));
    expect(travelCheck(view, { ...travelCheckData(tablesWith(SHIPPED), values, { entries: ENTRIES }), account: SPELLER, area: null }).faults).toEqual(none());
  });

  it('dry run: a method without its destination beside the one that opens a suggested way is no fault, shown as met it is', () => {
    // As Outpost's way 3 ("Ardougne Teleport. Spirit tree to the Battlefield of Khazard."): the
    // spell opens the step; the tree, whose destination is no row of the table, is not checked.
    const tree = { id: 'system:spirit tree', name: 'Spirit tree', kind: 'system', code: null, status: 'notChecked', connector: false, lines: [], missing: [], unlocks: [] };
    const beside = structuredClone(barrows());
    routeOf(beside).suggested.steps[0].methods.push(tree);
    expect(faultsOf(beside, data, { account: SPELLER }).noDestination).toBe(0);
    const shownMet = structuredClone(barrows());
    routeOf(shownMet).suggested.steps[0].methods.push({ ...tree, status: 'met' });
    expect(faultsOf(shownMet, data, { account: SPELLER }).noDestination).toBeGreaterThan(0);
  });

  it('dry run: the travel verdict fails on each of its conditions', () => {
    const sound = () => ({
      runs: 10, views: 10, threw: 0, noView: 0,
      coverage: { pages: 2, ways: 10, named: 8, percent: 80 },
      faults: none(),
      golden: { checked: 36, differ: 0 },
      requests: 0,
      ms: { slowestView: 3, slowestFirstView: 15, pass: 2000 },
    });
    expect(travelVerdict(sound())).toEqual([]);
    for (const fault of TRAVEL_FAULTS) {
      const stats = sound();
      stats.faults[fault] = 2;
      expect(travelVerdict(stats), fault).toHaveLength(1);
    }
    const each = [
      (stats) => { stats.threw = 1; },
      (stats) => { stats.noView = 1; },
      (stats) => { stats.golden.differ = 1; },
      (stats) => { stats.golden.checked = 0; },
      (stats) => { stats.coverage.percent = COVERAGE_FLOOR - 0.5; },
      (stats) => { stats.coverage.percent = null; },
      (stats) => { stats.requests = 1; },
      (stats) => { stats.ms.slowestView = TRAVEL_BUDGETS_MS.slowestView + 0.1; },
      (stats) => { stats.ms.pass = TRAVEL_BUDGETS_MS.pass + 1; },
    ];
    for (const change of each) {
      const stats = sound();
      change(stats);
      expect(travelVerdict(stats), String(change)).toHaveLength(1);
    }
    // The floor itself passes; the first view of a subject, with its parse, has no budget.
    const atFloor = sound();
    atFloor.coverage.percent = COVERAGE_FLOOR;
    atFloor.ms.slowestFirstView = 500;
    expect(travelVerdict(atFloor)).toEqual([]);
  });
});

describe('dry run: the golden table', () => {
  // What the table expects of each line: by hand, or worked out again where a row waits for Q1.
  const expected = (table) => (line, name) => {
    const statuses = goldenWaiting(line, table).length > 0 ? line.withDefault : line.byHand;
    return statuses[GOLDEN_ACCOUNTS.indexOf(name)];
  };

  it('dry run: the golden table fails when a status differs', () => {
    for (const table of [q1Default(), SHIPPED, validatedCopy()]) {
      expect(goldenCheck(expected(table), table)).toEqual({ checked: GOLDEN_WAYS.length * 3, problems: [] });
    }
    // Vardorvis 1 for A said to be not known instead of unmet.
    const one = goldenCheck((line, name) => (line.way === 0 && line.page === 'Vardorvis/Strategies' && name === 'A' ? 'unknown' : expected(SHIPPED)(line, name)), SHIPPED);
    expect(one.problems).toEqual(['golden: Vardorvis 1: the ring of shadows to the Stranglewood, A: the view says unknown, the table unmet']);
    // A way the view does not show differs too.
    const gone = goldenCheck((line, name) => (line.page === 'Sarachnis/Strategies' ? undefined : expected(SHIPPED)(line, name)), SHIPPED);
    expect(gone.problems).toHaveLength(3);
    expect(gone.problems[0]).toBe('golden: Sarachnis 3: a player-grown spirit tree, A: the view says nothing, the table notChecked');
    // With Q1's default the Barrows lines expect withDefault and say why; validated (the shipped
    // table and the copy), by hand.
    const barrows = GOLDEN_WAYS.filter((line) => line.page === 'Barrows/Strategies');
    expect(barrows.map((line) => goldenWaiting(line, q1Default()))).toEqual([['system:fairy ring'], ['spell:kharyrll teleport']]);
    expect(barrows.map((line) => goldenWaiting(line, SHIPPED))).toEqual([[], []]);
    expect(barrows.map((line) => goldenWaiting(line, validatedCopy()))).toEqual([[], []]);
    // The by-hand statuses held against Q1's default: the line of BKR differs for all three
    // accounts (unmet, met, met by hand; not checked for each with Q1's default), and so do the
    // lines of the codes BJS and CLR (unmet by hand for all three; review of 2026-10-15 after Q1,
    // finding 1): 9.
    const byHand = goldenCheck(expected(validatedCopy()), q1Default());
    expect(byHand.problems.filter((line) => line.includes('(not validated: system:fairy ring)'))).toHaveLength(9);
  });

  it('dry run: the golden table holds on the fixture pages through the pass', async () => {
    // The views of the stand-in engines are the route code's over the fixtures: the golden lines
    // come out as the table says, with Q1's default, as shipped and with the waiting rows validated.
    for (const table of [q1Default(), SHIPPED, validatedCopy()]) {
      const { engines, store } = standIn(sharedOf(table));
      const { stats, problems } = await measureTravelPass(engines, store, { runs: [], data: dataOf(table), bankName: 'mid', at: fx.FIXTURE_NOW });
      expect(problems).toEqual([]);
      expect(stats.golden).toEqual({ checked: 36, differ: 0 });
    }
  });
});

// Engines that hand out the route code's views over the fixtures for the account the store holds,
// with Konar's area where the account is on a Konar task of that category; they record each
// account they were asked for.
function standIn(shared) {
  let current = null;
  const seen = [];
  const store = {
    set(account) {
      current = account;
    },
  };
  const engines = {
    async travel(accountId, { activityId, monster = null }) {
      if (current?.id !== accountId) throw new Error('asked for an account the store does not hold');
      seen.push({ account: current, activityId, monster });
      const slayer = sectionValue(current, 'slayer');
      if (activityId.startsWith('boss:')) return viewOf(shared, { kind: 'boss', key: activityId.slice(5) }, current);
      const category = fx.slayerCatalogue().entry(activityId.slice(7))?.category ?? null;
      const onIt = slayer?.task === category && slayer?.master === KONAR;
      return viewOf(shared, { kind: 'task', category }, current, { monster, task: onIt ? konarFacts(slayer.location) : null });
    },
  };
  return { engines, store, seen };
}

describe('dry run: the travel pass', () => {
  let dir = null;

  afterEach(async () => {
    if (dir !== null) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  it('dry run: every run has an account of its own', async () => {
    const entries = [{ category: 'Blue Dragons', monsterPages: ['Blue dragon'], area: 'Taverley Dungeon' }];
    // Konar first, then the account as it stands: nothing of the task may reach the second.
    const runs = travelRuns({ bosses: [{ key: 'vorkath', name: 'Vorkath' }], entries, forms: ['konar', ...TRAVEL_FORMS.filter((form) => form !== 'konar')] });
    // Per form the boss, the task, and the task with its one monster picked.
    expect(runs).toHaveLength(15);
    const { engines, store, seen } = standIn(sharedOf(SHIPPED));

    const { stats } = await measureTravelPass(engines, store, { runs, data: dataOf(SHIPPED), bankName: 'mid', at: fx.FIXTURE_NOW, golden: false });

    expect(stats.runs).toBe(15);
    expect(stats.views).toBe(15);
    // Each of the three subjects was asked for once before the timed runs, then every run.
    expect(seen).toHaveLength(18);
    const timed = seen.slice(3);
    expect(timed.map((each) => [each.activityId, each.monster])).toEqual(runs.map((run) => [run.activityId, run.monster]));
    // A new account for every run, of the run's own form, built from an empty one.
    expect(new Set(timed.map((each) => each.account)).size).toBe(15);
    timed.forEach(({ account }, i) => {
      const run = runs[i];
      expect(account).toMatchObject({ id: 'rsn:test main', rsn: 'Test Main', revision: 1 });
      expect(account).toEqual(travelAccount('mid', fx.FIXTURE_NOW, run));
      const slayer = sectionValue(account, 'slayer');
      expect(slayer.master, run.form).toBe(run.form === 'konar' ? KONAR : null);
      expect(Object.hasOwn(account.sections, 'quests'), run.form).toBe(run.form !== 'noQuests');
      expect(Object.hasOwn(account.sections, 'diaries'), run.form).toBe(run.form === 'noDiaries');
    });
    // The forms, each as the plan names it.
    const of = (form, kind = 'task') => timed[runs.findIndex((run) => run.form === form && run.kind === kind)].account;
    expect(sectionValue(of('konar'), 'slayer')).toMatchObject({ task: 'Blue Dragons', master: KONAR, location: 'Taverley Dungeon' });
    expect(sectionValue(of('konar', 'boss'), 'slayer')).toMatchObject({ task: 'Boss', bossName: 'Vorkath', master: KONAR, location: null });
    expect(sectionValue(of('asItStands'), 'slayer').task).toBeNull();
    expect(Object.values(sectionValue(of('noDiaries'), 'diaries')).every((tiers) => Object.values(tiers).every((done) => done === false))).toBe(true);
    const quests = sectionValue(of('questsNotStarted'), 'quests');
    expect([quests['Desert Treasure I'], quests['Fairytale II - Cure a Queen']]).toEqual(['NOT_STARTED', 'NOT_STARTED']);
    expect(sectionValue(of('asItStands'), 'quests')['Desert Treasure I']).toBe('FINISHED');
    // Konar's area counts on her run alone.
    expect(stats.faults.konar).toBe(0);
  });

  it('dry run: the travel pass over the fixtures finds nothing, for every form', async () => {
    const bosses = fx.tables().bossKeys.rows.map((row) => ({ key: row.key, name: row.name }));
    const data = dataOf(validatedCopy());
    const entries = ENTRIES.map((entry) => ({ ...entry, area: data.konarFor(entry.category) ? data.firstPlace(entry.category) : null }));
    // Blue Dragons is a task of its category, and its table's first row is the area: the
    // Catacombs of Kourend (Slayer task/Blue dragons lists them first).
    expect(entries.find((entry) => entry.category === 'Blue Dragons').area).toBe('Catacombs of Kourend');
    const runs = travelRuns({ bosses, entries });
    const { engines, store } = standIn(sharedOf(validatedCopy()));

    const { stats, problems } = await measureTravelPass(engines, store, { runs, data, bankName: 'late', at: fx.FIXTURE_NOW });

    expect(problems).toEqual([]);
    expect(stats.faults).toEqual(none());
    expect(stats.views).toBe(runs.length);
    expect(stats.suggestions).toBeGreaterThan(0);
    expect(stats.golden).toEqual({ checked: 36, differ: 0 });
    expect(travelVerdict(stats).filter((line) => !/ took /.test(line))).toEqual([]);
  });

  it('dry run: the travel pass prints counts and no name', async () => {
    // The app's engines over a cache seeded from the fixtures, with the place and monster pages of
    // the travel fixtures as travel-pages.
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-dry-run-test-'));
    const travelPageTexts = new Map(travelPages.map((page) => [page.title, page]));
    const values = await datasetValues({ ...fixtureRaw(), travelPageTexts }, { slices: true, travelTitles: LIST });
    await writeDatasetCache(dir, values, Date.now());

    const { stats, problems } = await measureTravel({ cache: dir, tables: tablesWith(SHIPPED), bankName: 'mid' });

    // Every boss and every Slayer entry of the seeded datasets, once with each of its monster
    // pages picked, five times.
    const entries = slayerEntriesOf(values, tablesWith(SHIPPED));
    expect(entries.length).toBeGreaterThan(0);
    const picks = entries.reduce((sum, entry) => sum + 1 + entry.monsterPages.length, 0);
    expect(stats.runs).toBe(5 * (71 + picks));
    expect(stats).toMatchObject({ views: stats.runs, threw: 0, noView: 0, requests: 0 });
    expect(stats.golden.checked).toBe(36);
    expect(Object.keys(stats.ms)).toEqual(['slowestView', 'slowestFirstView', 'pass']);
    // Only the golden lines can differ here: the gear tables of the fixtures hold none of their pages.
    expect(problems.filter((line) => !line.startsWith('golden: '))).toEqual([]);

    const lines = dryRunReport({ ...cleanStats(), travel: stats }).filter((line) => line.startsWith('travel '));
    expect(lines.length).toBeGreaterThan(40);
    for (const line of lines) expect(line).toMatch(LINE);
    expect(lines.join('\n')).not.toMatch(/Test Main|Iron Tester|rsn:|Vorkath|Barrows|dragon/i);
    expect(lines).toContain(`travel runs: ${stats.runs}`);
    expect(lines).toContain('travel requests attempted: 0');
  });
});

// The figures of the boss pass of a run that passes, for the report around the travel lines.
function cleanStats() {
  return {
    datasets: { mapping: 4500 },
    pages: { aligned: 155, stale: 0, bucketOnly: 0 },
    bosses: { catalogue: 71, problems: 0, rows: 71, withSetup: 67, errors: 0 },
    states: { ready: 20, caution: 21, unknown: 18, locked: 12 },
    variants: 320,
    setups: { built: 640, threw: 0 },
    inventories: { annotated: 500, notAnnotated: 0 },
    reasons: {},
    textNames: 0,
    staff: [],
    violations: 0,
    required: { applied: 0, missing: 0, notReported: 0, notJudged: 0 },
    requests: 0,
    ms: {},
  };
}
