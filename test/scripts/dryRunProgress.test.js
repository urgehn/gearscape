// The progress pass of the dry run (scripts/dry-run-progress.mjs; the stage 3b part 1 plan, task 12,
// D26, 5.12): its own check of Next steps, the three tabs of Quests & Diaries and the pages of goals,
// its own evaluation of every requirement, the golden table, the forms of the account and the report.
// The pass itself goes over the saved wiki data, which no test reads; here the app's own engines run
// over a dataset cache seeded from the fixtures, the check is given the same fixture data, and each
// fault is shown to fail on a view doctored in one place.
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readQuestNames, datasetValues, readTravelList, writeDatasetCache } from '../../scripts/data/seed-cache.mjs';
import { readTables } from '../../scripts/data/validate-curated.mjs';
import { BUDGETS_MS, STAFF_PAIRS, dryRunReport, dryRunVerdict, measureProgress } from '../../scripts/dry-run.mjs';
import {
  HAND_MARKS,
  HAND_QUESTS,
  PROGRESS_BUDGETS_MS,
  PROGRESS_FAULTS,
  PROGRESS_FORMS,
  PROGRESS_GOLDEN,
  PROGRESS_RULES,
  exporterQuests,
  goldenGoalId,
  goldenProblems,
  measureProgressPass,
  ownCaPoints,
  ownCombatLevel,
  ownDiaryDone,
  ownQuestPoints,
  ownQuestState,
  ownStatus,
  ownTree,
  ownWords,
  progressAccount,
  progressCheck,
  progressCheckData,
  progressReportLines,
  progressRuns,
  progressVerdict,
  questKeyOf,
  readQuestTables,
  treeLines,
  withMoreExperience,
  xpOfLevel,
} from '../../scripts/dry-run-progress.mjs';
import { readTravelTables } from '../../scripts/dry-run-travel.mjs';
import { mainGate } from '../../scripts/main-gate.mjs';
import { fixtureRaw } from '../../scripts/smoke-profile.mjs';
import { createCache } from '../../src/main/cache.js';
import { createEngines } from '../../src/main/engines.js';
import { createHttp } from '../../src/main/http.js';
import { DEFAULT_SETTINGS } from '../../src/main/settings.js';
import { createDatasets, datasetDefinitions } from '../../src/main/wiki/index.js';
import { caMarkId, diaryMarkId, sectionValue } from '../../src/shared/account.js';
import { combatLevel } from '../../src/shared/combat.js';
import { describeReq } from '../../src/shared/requirements/evaluate.js';
import { GOAL_TYPES, LIST_SHOWN } from '../../src/shared/progress/goals.js';
import { GROUPS, TOP, TOP_PER_TYPE, SEAT_GROUPS, TOP_SEATS } from '../../src/shared/progress/rank.js';
import { xpForLevel } from '../../src/shared/skills.js';
import { progressCatalogue } from '../shared/progress/goalData.js';
import * as progress from '../shared/progress/data.js';
import * as fx from '../shared/setup/data.js';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/dry-run-progress.mjs');
const LINE = /^[A-Za-z][A-Za-z0-9 ._()-]*: -?\d+(\.\d+)?$/;
const AT = fx.FIXTURE_NOW;
const ENUM = progress.questEnum().names;

// The curated tables as src/main/index.js hands them to the engines: the ten of the Setup Advisor and
// of progress, those of the Slayer fixtures and the boss table, and the two of Getting there.
const TABLES = { ...readTables(), ...fx.tables(), ...readTravelTables() };

const none = () => Object.fromEntries(PROGRESS_FAULTS.map((fault) => [fault, 0]));
const faultsOf = (checked) => Object.fromEntries(Object.entries(checked.faults).filter(([, count]) => count > 0));
const groupOf = (next, id) => next.groups.find((group) => group.id === id).goals;
const listed = (next) => [...(next.pinned ? [next.pinned] : []), ...GROUPS.flatMap((group) => groupOf(next, group))];

// The app's engines over a cache seeded from the fixtures, with a network that fails every request and
// a store that holds the one account a test puts in it.
let dir = null;
let engines = null;
let values = null;
let data = null;
const held = new Map();
const viewsMade = new Map();

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-progress-test-'));
  const seeded = await datasetValues(fixtureRaw(), { slices: true });
  await writeDatasetCache(dir, seeded, Date.now());
  const defs = datasetDefinitions({ travelTitles: readTravelList(), questNames: readQuestNames() });
  const datasets = createDatasets({
    http: createHttp({ fetchImpl: async () => { throw new Error('the network is switched off'); }, userAgent: 'GearScape/test' }),
    cache: createCache(dir),
    defs: { ...defs, 'travel-pages': { ...defs['travel-pages'], load: async () => { throw new Error('travel-pages: not saved'); } } },
  });
  values = {};
  for (const name of Object.keys(defs)) values[name] = (await datasets.get(name).catch(() => null))?.value ?? null;
  const store = { get: (id) => held.get(id) ?? null, setManual: async () => null };
  const settings = { get: () => ({ ...DEFAULT_SETTINGS, setupMode: 'bank' }), set: async () => {} };
  engines = createEngines({ gate: mainGate(datasets), store, settings, tables: TABLES });
  data = progressCheckData(TABLES, values, { enumNames: ENUM });
}, 60000);

afterAll(async () => {
  if (dir !== null) await rm(dir, { recursive: true, force: true });
});

const accountOf = (form, bank = 'mid') => progressAccount(bank, form, AT, { questNames: TABLES.questNames, enumNames: ENUM });

// → what one run of the pass answers for the bank in a form, as progressCheck() takes it: the four
// views, the pages of the first ten and of one goal of each type, and the golden pages. A copy, so a
// test may doctor it.
async function viewsOf(form, bank = 'mid') {
  const key = `${bank} ${form}`;
  if (!viewsMade.has(key)) {
    const account = accountOf(form, bank);
    held.clear();
    held.set(account.id, account);
    const next = await engines.progress(account.id);
    const [quests, diaries, combat] = [await engines.quests(account.id), await engines.diaries(account.id), await engines.combat(account.id)];
    const ids = [...new Set([...next.top, ...GOAL_TYPES.map((type) => listed(next).find((goal) => goal.type === type)?.id).filter(Boolean)])];
    const details = [];
    for (const id of ids) details.push(await engines.goal(account.id, id));
    const golden = [];
    for (const line of PROGRESS_GOLDEN) {
      const id = goldenGoalId(line, { quests, diaries });
      golden.push({ line, detail: id === null ? null : await engines.goal(account.id, id) });
    }
    viewsMade.set(key, { account, next, quests, diaries, combat, details, golden });
  }
  return structuredClone(viewsMade.get(key));
}

describe('dry run: the progress check', () => {
  it('dry run: the progress check finds nothing in the views of each form', async () => {
    for (const form of PROGRESS_FORMS) {
      const checked = progressCheck(await viewsOf(form), `mid ${form}`, data);
      expect(checked.problems, form).toEqual([]);
      expect(checked.faults, form).toEqual(none());
      expect(checked.counts.leaves, form).toBeGreaterThan(100);
      expect(checked.counts.golden, form).toBe(PROGRESS_GOLDEN.length);
    }
  }, 60000);

  it('dry run: the progress check fails on each of its faults', async () => {
    const full = await viewsOf('full');
    const fails = (views, form, fault) => {
      const checked = progressCheck(views, form, data);
      expect(faultsOf(checked), fault).toEqual({ [fault]: expect.any(Number) });
      return checked;
    };
    const steps = (views) => ['now', 'almost', 'later'].flatMap((group) => groupOf(views.next, group));

    // contradiction: a leaf key among the met leaves and also among the unmet ones.
    const twoKinds = structuredClone(full);
    const mixed = steps(twoKinds).find((goal) => goal.leaves.some((leaf) => leaf.status === 'met') && goal.leaves.some((leaf) => leaf.status === 'unmet' && leaf.req.t === 'skill'));
    const metLeaf = mixed.leaves.find((leaf) => leaf.status === 'met');
    mixed.leaves.find((leaf) => leaf.status === 'unmet' && leaf.req.t === 'skill').key = metLeaf.key;
    fails(twoKinds, 'mid full', 'contradiction');

    // nowWithGap: a goal with an unmet leaf moved into Do now.
    const gap = structuredClone(full);
    const later = groupOf(gap.next, 'later');
    const short = later.findIndex((goal) => goal.leaves.some((leaf) => leaf.status === 'unmet' && leaf.req.t === 'skill') && !gap.next.top.includes(goal.id));
    groupOf(gap.next, 'now').push(...later.splice(short, 1));
    fails(gap, 'mid full', 'nowWithGap');

    // nowStateUnknown: Cook's Assistant, which has no requirements, in Do now for an account without
    // the exporter.
    const noExporter = await viewsOf('noExporter');
    const unknown = groupOf(noExporter.next, 'unknown');
    const cook = unknown.findIndex((goal) => goal.title === "Cook's Assistant");
    expect(unknown[cook]).toMatchObject({ done: null, leaves: [] });
    groupOf(noExporter.next, 'now').push(...unknown.splice(cook, 1));
    fails(noExporter, 'mid noExporter', 'nowStateUnknown');

    // unmetUnsaid: an unmet leaf that GOAL_MISSING does not name.
    const unsaid = structuredClone(full);
    steps(unsaid).find((goal) => goal.line.code === 'GOAL_MISSING').line = { ...unsaid.next.order, code: 'GOAL_MET', params: {} };
    fails(unsaid, 'mid full', 'unmetUnsaid');
    // … and a choice the check finds unmet (Attack 99 or Strength 99 on the mid bank's 80s) that the
    // line does not name as one (the review of the built work, finding 2).
    const unsaidChoice = structuredClone(full);
    const missing = steps(unsaidChoice).find((goal) => goal.line.code === 'GOAL_MISSING');
    const choice = { key: 'choice:9', alt: 0, status: 'unmet', text: 'Attack 99 or Strength 99' };
    missing.leaves.push(
      { key: 'test-attack', req: { t: 'skill', skill: 'attack', level: 99 }, status: 'unmet', soft: false, notes: [], mark: null, gap: null, choice, goal: null },
      { key: 'test-strength', req: { t: 'skill', skill: 'strength', level: 99 }, status: 'unmet', soft: false, notes: [], mark: null, gap: null, choice: { ...choice, alt: 1 }, goal: null },
    );
    const named = fails(unsaidChoice, 'mid full', 'unmetUnsaid');
    expect(named.problems.some((problem) => problem.includes('Attack 99 or Strength 99'))).toBe(true);

    // statusDiffers: a goal the check finds not done under State not known (the review of the built
    // work, finding 10).
    const notDone = structuredClone(full);
    const longer = groupOf(notDone.next, 'later');
    const open = longer.findIndex((goal) => goal.type === 'quest' && goal.done === false);
    groupOf(notDone.next, 'unknown').push(...longer.splice(open, 1));
    expect(fails(notDone, 'mid full', 'statusDiffers').problems.some((problem) => problem.includes('stands in unknown, and the check finds it not done'))).toBe(true);

    // doneListed: a finished quest listed (Dragon Slayer II's page, done in the form full).
    const done = structuredClone(full);
    const dragon = done.golden.find((entry) => entry.line.name === 'Dragon Slayer II').detail.goal;
    expect(dragon.done).toBe(true);
    groupOf(done.next, 'later').push(dragon);
    fails(done, 'mid full', 'doneListed');

    // numberForUnknown: points of 0 in the form without ca; a totals.finished of exact: true in the
    // form manual; a GOAL_XP of another number.
    const zero = await viewsOf('noExporter');
    expect(zero.combat.points).toBeNull();
    zero.combat.points = 0;
    fails(zero, 'mid noExporter', 'numberForUnknown');
    const manual = await viewsOf('manual');
    expect(manual.quests.totals.finished).toEqual({ value: 10, exact: false });
    manual.quests.totals.finished.exact = true;
    fails(manual, 'mid manual', 'numberForUnknown');
    const xp = structuredClone(full);
    const skill = steps(xp).find((goal) => goal.extra.some((extra) => extra.code === 'GOAL_XP'));
    skill.extra.find((extra) => extra.code === 'GOAL_XP').params.xp += 1;
    fails(xp, 'mid full', 'numberForUnknown');

    // typeCap: four goals of one type in the first ten; a first ten without the diary tier that stands
    // in Almost there.
    const four = structuredClone(full);
    const bosses = steps(four).filter((goal) => goal.type === 'bossLearn').slice(0, 4).map((goal) => goal.id);
    four.next.top = [...bosses, ...four.next.top.filter((id) => !bosses.includes(id))].slice(0, TOP);
    fails(four, 'mid full', 'typeCap');
    const seatless = structuredClone(full);
    expect(steps(seatless).some((goal) => goal.type === 'diary' && (goal.group === 'now' || goal.group === 'almost'))).toBe(true);
    seatless.next.top = seatless.next.top.filter((id) => !id.startsWith('diary:'));
    fails(seatless, 'mid full', 'typeCap');

    // notDeterministic: two calls with the same input that answer differently.
    const twice = structuredClone(full);
    const other = structuredClone(twice.quests);
    other.rows.pop();
    twice.again = [{ what: 'quests() once more', first: twice.quests, second: other }];
    fails(twice, 'mid full', 'notDeterministic');

    // golden: a tree that differs from the one worked out by hand.
    const golden = structuredClone(full);
    golden.golden[0].detail.goal.requires.of.pop();
    fails(golden, 'mid full', 'golden');
  }, 60000);

  it('dry run: a call that throws is the fault threw, and the pass goes on', async () => {
    const account = accountOf('full');
    held.clear();
    held.set(account.id, account);
    const throwing = { ...engines, quests: async () => { throw new Error('the quests could not be built'); } };
    const { stats, problems } = await measureProgressPass(throwing, { set: (next) => { held.clear(); held.set(next.id, next); } }, {
      runs: progressRuns('mid').slice(0, 1), data, at: AT, golden: false,
    });
    expect(stats.faults.threw).toBe(2);
    expect(problems.filter((line) => line.includes('threw'))).toEqual(['mid full: quests(): threw: the quests could not be built', 'mid full: quests() once more: threw: the quests could not be built']);
    expect(stats.panels).toBeGreaterThan(0);
  }, 60000);

  it("dry run: the check's own evaluation", async () => {
    const full = accountOf('full');
    const manual = accountOf('manual');
    const noExporter = accountOf('noExporter');

    // The experience table and the combat level are the game's, as the app's own copies have them.
    for (let level = 1; level <= 120; level += 1) expect(xpOfLevel(level), String(level)).toBe(xpForLevel(level));
    const levels = (account) => Object.fromEntries(Object.entries(sectionValue(account, 'skills')).map(([skill, stat]) => [skill, stat.level]));
    for (const bank of progress.PROGRESS_BANKS) expect(ownCombatLevel(accountOf('full', bank)), bank).toBe(combatLevel(levels(accountOf('full', bank))));
    expect(ownCombatLevel(accountOf('fresh'))).toBe(combatLevel(levels(accountOf('fresh'))));

    // Levels: the mid bank stands for Attack 80.
    expect(ownStatus({ t: 'skill', skill: 'attack', level: 80 }, full, data)).toBe('met');
    expect(ownStatus({ t: 'skill', skill: 'attack', level: 81 }, full, data)).toBe('unmet');
    expect(ownStatus({ t: 'skill', skill: 'sailing', level: 1 }, { ...full, sections: {} }, data)).toBe('unknown');
    // A sum of levels (the review of the built work, finding 4): Attack 80 and Strength 80 make 160.
    expect(ownStatus({ t: 'skillSum', skills: ['attack', 'strength'], level: 130 }, full, data)).toBe('met');
    expect(ownStatus({ t: 'skillSum', skills: ['attack', 'strength'], level: 161 }, full, data)).toBe('unmet');
    expect(ownStatus({ t: 'skillSum', skills: ['attack', 'strength'], level: 130 }, { ...full, sections: {} }, data)).toBe('unknown');

    // Quest states: synced (every quest of the enum, Desert Treasure II left open), else by hand.
    expect(ownStatus({ t: 'quest', quest: 'Dragon Slayer II', state: 'completed' }, full, data)).toBe('met');
    expect(ownStatus({ t: 'quest', quest: 'Desert Treasure II - The Fallen Empire' }, full, data)).toBe('unmet');
    // The wiki's short form of a longer name.
    expect(ownStatus({ t: 'quest', quest: 'Desert Treasure II', state: 'started' }, full, data)).toBe('unmet');
    expect(ownStatus({ t: 'quest', quest: "Cook's Assistant", state: 'completed' }, manual, data)).toBe('met');
    expect(ownStatus({ t: 'quest', quest: 'Monkey Madness I', state: 'started' }, manual, data)).toBe('met');
    expect(ownStatus({ t: 'quest', quest: 'Monkey Madness I', state: 'completed' }, manual, data)).toBe('unmet');
    expect(ownStatus({ t: 'quest', quest: 'Monkey Madness I', state: 'partial' }, manual, data)).toBe('unknown');
    expect(ownStatus({ t: 'quest', quest: 'Desert Treasure I' }, manual, data)).toBe('unmet');
    expect(ownStatus({ t: 'quest', quest: 'Dragon Slayer II' }, manual, data)).toBe('unknown');
    expect(ownStatus({ t: 'quest', quest: 'Dragon Slayer II' }, noExporter, data)).toBe('unknown');

    // A diary tier and a diary mark: the mid bank has Easy of Ardougne and no tier of Karamja
    // (sections.json); the form manual marks Kourend & Kebos Easy.
    expect(ownStatus({ t: 'diary', area: 'Ardougne', tier: 'easy' }, full, data)).toBe('met');
    expect(ownStatus({ t: 'diary', area: 'Karamja', tier: 'Easy' }, full, data)).toBe('unmet');
    expect(ownStatus({ t: 'diary', area: 'Kourend and Kebos Diary', tier: 'easy' }, manual, data)).toBe('met');
    expect(ownStatus({ t: 'diary', area: 'Kourend & Kebos', tier: 'medium' }, manual, data)).toBe('unknown');
    expect(ownDiaryDone(manual, 'Kourend & Kebos', 'easy')).toBe(true);
    expect(ownDiaryDone(noExporter, 'Ardougne', 'easy')).toBeNull();
    expect(HAND_MARKS).toContain(diaryMarkId('Kourend & Kebos', 'easy'));

    // The quest points by the check's own reading of the quest list: the parent of the parts is not
    // counted, its ten parts are, 1 each, and a miniquest is 0. The app's catalogue reads the same
    // list to the same table, and the two readings agree on the fixtures: 150 quests, 253 points.
    const table = data.questPoints;
    expect(table.has('recipe for disaster')).toBe(false);
    const parts = data.parts['recipe for disaster'];
    expect(parts).toHaveLength(10);
    expect(parts.map((part) => table.get(questKeyOf(part)))).toEqual(Array(10).fill(1));
    expect(table.get(questKeyOf("Alfred Grimhand's Barcrawl"))).toBe(0);
    expect(table.size).toBe(150);
    expect([...table.values()].reduce((sum, points) => sum + points, 0)).toBe(253);
    expect(new Map([...progressCatalogue().questPoints])).toEqual(table);
    const read = readQuestTables(progress.questListHtml());
    // 14 free-to-play rows, 118 members' rows (the parent of Recipe for Disaster among them) and 19
    // miniquests: 151, one more than the table.
    expect([read.rows.filter((row) => !row.mini).length, read.rows.filter((row) => row.mini).length, read.problems]).toEqual([132, 19, []]);

    // A finished quest the list lacks leaves the upper bound open: 200 points are not known.
    const withStray = { ...full, sections: { ...full.sections, quests: { ...full.sections.quests, value: { 'A Quest Of Tomorrow': 'FINISHED' } } } };
    expect(ownQuestPoints(withStray, data)).toEqual({ lower: 0, upper: Infinity, exact: false });
    expect(ownStatus({ t: 'qp', points: 200 }, withStray, data)).toBe('unknown');

    // An exporter account with every quest of the list by its state and the miniquests finished: the
    // bounds are equal, so 200 points are not met; without the miniquests' 0 points, a finished
    // miniquest is a quest the list lacks and the bound opens.
    const minis = read.rows.filter((row) => row.mini).map((row) => row.page);
    const states = Object.fromEntries([...table.keys()].map((key) => [key, 'NOT_STARTED']));
    for (const key of ['cook\'s assistant', 'dragon slayer i', 'rune mysteries']) states[key] = 'FINISHED';
    for (const name of minis) states[name] = 'FINISHED';
    const exporter = { ...full, sections: { ...full.sections, quests: { ...full.sections.quests, value: states } } };
    // Cook's Assistant 1, Dragon Slayer I 2, Rune Mysteries 1, the miniquests 0: 4 points.
    expect(ownQuestPoints(exporter, data)).toEqual({ lower: 4, upper: 4, exact: false });
    expect(ownStatus({ t: 'qp', points: 200 }, exporter, data)).toBe('unmet');
    const minisOut = { ...data, questPoints: new Map([...table].filter(([key]) => !minis.map(questKeyOf).includes(key))) };
    expect(ownQuestPoints(exporter, minisOut).upper).toBe(Infinity);
    expect(ownStatus({ t: 'qp', points: 200 }, exporter, minisOut)).toBe('unknown');
    // The exporter's own count where it wrote one.
    const counted = { ...exporter, sections: { ...exporter.sections, questPoints: { value: { points: 210 }, at: AT, source: 'exporter' } } };
    expect(ownStatus({ t: 'qp', points: 200 }, counted, data)).toBe('met');

    // Recipe for Disaster from its parts by the game's names (the form full names no parent): finished
    // while every part is, in progress with one part open, not known with one part unnamed; a state
    // the sync gives the parent itself comes first.
    const rfd = (change) => {
      const quests = { ...sectionValue(full, 'quests') };
      change(quests);
      return { ...full, sections: { ...full.sections, quests: { ...full.sections.quests, value: quests } } };
    };
    expect(Object.hasOwn(sectionValue(full, 'quests'), 'Recipe for Disaster')).toBe(false);
    expect(ownQuestState(full, 'Recipe for Disaster', data)).toBe('FINISHED');
    expect(ownQuestState(rfd((quests) => { quests['Recipe for Disaster - Culinaromancer'] = 'IN_PROGRESS'; }), 'Recipe for Disaster', data)).toBe('IN_PROGRESS');
    expect(ownQuestState(rfd((quests) => { delete quests['Recipe for Disaster - Evil Dave']; }), 'Recipe for Disaster', data)).toBeNull();
    expect(ownQuestState(rfd((quests) => { quests['Recipe for Disaster'] = 'NOT_STARTED'; }), 'Recipe for Disaster', data)).toBe('NOT_STARTED');

    // Combat Achievement points from the tier counts and the points a task of each tier is worth (the
    // wiki's globals: a tier's task points over its tasks). The mid bank: Easy and Medium complete
    // and 30 Hard tasks, 41 × 1 + 64 × 2 + 30 × 3 = 41 + 128 + 90 = 259; the same without the task list.
    expect(data.ca.tiers).toEqual([
      { name: 'Easy', points: 1, threshold: 41 }, { name: 'Medium', points: 2, threshold: 169 }, { name: 'Hard', points: 3, threshold: 436 },
      { name: 'Elite', points: 4, threshold: 1100 }, { name: 'Master', points: 5, threshold: 1965 }, { name: 'Grandmaster', points: 6, threshold: 2697 },
    ]);
    expect(ownCaPoints(full, data)).toBe(259);
    expect(ownCaPoints(accountOf('tiersOnly'), data)).toBe(259);
    expect(ownCaPoints(noExporter, data)).toBeNull();
    expect(ownStatus({ t: 'ca', tier: 'Medium' }, full, data)).toBe('met');
    expect(ownStatus({ t: 'ca', tier: 'hard' }, full, data)).toBe('unmet');
    expect(ownStatus({ t: 'ca', tier: 'Medium' }, noExporter, data)).toBe('unknown');
    // Without the section a tier is met by its mark or a higher one's.
    const marked = { ...noExporter, manual: { ...noExporter.manual, unlocks: { [caMarkId('Hard')]: true } } };
    expect(ownStatus({ t: 'ca', tier: 'Medium' }, marked, data)).toBe('met');
    expect(ownStatus({ t: 'ca', tier: 'Elite' }, marked, data)).toBe('unknown');

    // A milestone's tree: items by their names through the item rows, coins, marks. The mid bank holds
    // Barrows gloves; with the bank alone, an item not found is not known.
    expect(ownTree({ t: 'item', names: ['Barrows gloves'] }, full, data)).toBe('met');
    expect(ownTree({ t: 'item', names: ['Infernal cape'] }, full, data)).toBe('unknown');
    expect(ownTree({ t: 'kc', boss: 'zulrah', n: 1 }, full, data)).toBeNull();
    expect(ownStatus({ t: 'item', names: ['Barrows gloves'] }, full, data)).toBeNull();

    // The words the check names a leaf by are those the app's sentences name it by.
    const reqs = [
      { t: 'skill', skill: 'runecraft', level: 50 }, { t: 'combat', level: 100 }, { t: 'qp', points: 1 }, { t: 'qp', points: 1100 }, { t: 'qp', points: null },
      { t: 'quest', quest: "Mourning's End Part I", state: 'started' }, { t: 'quest', quest: 'Monkey Madness I', state: 'partial' }, { t: 'quest', quest: 'Regicide', state: 'completed' },
      { t: 'diary', area: 'Western Provinces', tier: 'hard' }, { t: 'ca', tier: 'elite' },
    ];
    for (const req of reqs) expect(ownWords(req), JSON.stringify(req)).toBe(describeReq(req));
  }, 60000);

  it('dry run: the progress check imports nothing of evaluate.js, goals.js or rank.js', () => {
    const imports = readFileSync(SCRIPT, 'utf8').replaceAll('\r\n', '\n').split('\n').filter((line) => /^\s*import\b|\bfrom\s+'/.test(line) || /import\(/.test(line));
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) {
      expect(line, line).not.toMatch(/requirements\/evaluate\.js|progress\/(goals|rank|check)\.js/);
      expect(line, line).not.toMatch(/src\/main\//);
    }
    // What the check reads of the app: the account model (whose mark ids are the app's contract), the
    // slug of a name and the names of the skills; and the profile's synthetic accounts.
    expect(imports.filter((line) => line.includes('src/'))).toEqual([
      "import { applyPartial, caMarkId, diaryMarkId, emptyAccount, manualMarkId, sectionValue } from '../src/shared/account.js';",
      "import { slugOf } from '../src/shared/format.js';",
      // The table of what proves a line in the wiki's words; its rules are read by the check itself.
      "import { proofOf } from '../src/shared/requirements/proofs.js';",
      "import { SKILLS } from '../src/shared/skills.js';",
    ]);
  });

  it("dry run: the check's rules of the first ten are the app's", () => {
    expect(PROGRESS_RULES).toEqual({ top: TOP, perType: TOP_PER_TYPE, seats: TOP_SEATS, seatGroups: SEAT_GROUPS, listShown: LIST_SHOWN });
  });
});

describe('dry run: the golden table of progress', () => {
  it('dry run: the golden lines hold on the fixture pages, and fail when a tree, a leaf or the derived state differs', async () => {
    const full = await viewsOf('full');
    expect(PROGRESS_GOLDEN.map((line) => line.name)).toEqual([
      'Dragon Slayer II', 'Monkey Madness II', 'Recipe for Disaster - King Awowogei', 'Western Provinces Hard', 'Morytania Hard', 'Barrows gloves',
    ]);
    // Worked out by hand from the saved pages, of which the fixtures are copies:
    // - Dragon Slayer II (quest bucket, `requirements`): the bullets "[Quest points 200]", "[Magic 75]",
    //   "[Smithing 70]", "[Mining 68]", "[Crafting 62]", "[Agility 60]", "[Thieving 60]",
    //   "[Construction 50]", "[Hitpoints 50]", each skill "not boostable"; under "Completion of the
    //   following quests:" the seven quests of the second level (Legends' Quest, Dream Mentor, A Tail of
    //   Two Cats, Animal Magnetism, Ghosts Ahoy, Bone Voyage, Client of Kourend; the levels below are
    //   their own prerequisites, not this quest's); and "Started the pyre ship portion of the Barbarian
    //   Training miniquest …", which no field answers: manual.
    // - Monkey Madness II: the five quests of the second level (Recipe for Disaster's line links the
    //   page "Recipe for Disaster/Freeing_King_Awowogei", the game's "Recipe for Disaster - King
    //   Awowogei"), then Slayer 69, Crafting 70, Hunter 60, Agility 55, Thieving 55, Firemaking 60, all
    //   not boostable; "It is beneficial to have a high Combat and Agility level." is advice.
    // - Recipe for Disaster/Freeing King Awowogei (the game's "Recipe for Disaster - King Awowogei"):
    //   Cooking 70 "boostable", Agility 48 "not boostable", the quests Monkey Madness I and Recipe for
    //   Disaster/Another Cook's Quest of the second level; "The ability to defeat a level 84 Big Snake"
    //   is advice.
    // - Western Provinces Diary, tab Hard: DiarySkillStats Mining 70, Agility 56, Smithing 45,
    //   Herblore 18, Fishing 62, Ranged 70 ({{boostable|n}}), Thieving 75, Cooking 70, Crafting 40,
    //   Firemaking 50, Magic 66, Fletching 20, Woodcutting 50, Farming 68, Construction 65, Hunter 69,
    //   Combat 100, Quest 100; the quests Eagles' Peak, The Eyes of Glouphrie, "[[Recipe for
    //   Disaster/Freeing King Awowogei]] subquest" (by its link, not its row id) and Swan Song; the
    //   lines "Started [[Mourning's End Part I]]", "Defeat [[Zulrah]]" (one kill of zulrah) and
    //   "Reach 300 chompy or jubbly bird kills" (manual).
    // - Morytania Diary, tab Hard: the twenty skills of its DiarySkillStats in its order (Smithing,
    //   Defence, Ranged, Thieving, Prayer and Crafting {{boostable|n}}), Combat 20, Quest 12; the quests
    //   Desert Treasure I, Dwarf Cannon, Ghosts Ahoy, In Aid of the Myreque, Lair of Tarn Razorlor; the
    //   lines "Started [[The Great Brain Robbery]]" and "Completion of the Knight Waves Training
    //   Grounds" (manual).
    // - Barrows gloves (milestones.json, quoted from its saved page): "after completing the entire
    //   Recipe for Disaster quest" and "purchased for 130,000 coins".
    for (const { line, detail } of full.golden) expect(goldenProblems(line, detail, { account: full.account, form: 'full', data }), line.name).toEqual([]);
    const dragon = full.golden[0].detail;
    expect(treeLines(dragon.goal.requires)).toEqual(PROGRESS_GOLDEN[0].tree);

    // Recipe for Disaster's state is the one its parts give: in the form full every part is finished.
    const gloves = full.golden.at(-1).detail.goal;
    expect(gloves.leaves.find((leaf) => leaf.req.t === 'quest')).toMatchObject({ req: { quest: 'Recipe for Disaster' }, status: 'met' });
    const notKnown = structuredClone(full.golden.at(-1).detail);
    notKnown.goal.leaves.find((leaf) => leaf.req.t === 'quest').status = 'unknown';
    expect(goldenProblems(PROGRESS_GOLDEN.at(-1), notKnown, { account: full.account, form: 'full', data })).toEqual([
      'golden: Barrows gloves: Recipe for Disaster is unknown, its parts give met',
    ]);
    // Outside the form full the state is not held: there the account may name no part.
    expect(goldenProblems(PROGRESS_GOLDEN.at(-1), notKnown, { account: full.account, form: 'noExporter', data })).toEqual([]);

    // A leaf of the page that is not the tree's (a new object: a leaf holds the tree's own leaf).
    const otherLeaf = structuredClone(full.golden[3].detail);
    const kill = otherLeaf.goal.leaves.find((leaf) => leaf.req.t === 'kc');
    kill.req = { ...kill.req, n: 2 };
    expect(goldenProblems(PROGRESS_GOLDEN[3], otherLeaf, { data })).toEqual([`golden: Western Provinces Hard: the leaves are ${[...PROGRESS_GOLDEN[3].tree.slice(0, -2), 'kc zulrah 2', PROGRESS_GOLDEN[3].tree.at(-1)].join('; ')}, the table ${PROGRESS_GOLDEN[3].tree.join('; ')}`]);
    expect(goldenProblems(PROGRESS_GOLDEN[0], null)).toEqual(['golden: Dragon Slayer II: no page']);

    // The kill of Western Provinces Hard names Zulrah (the review of the built work, finding 3), and
    // one that reads "1 kill" is a fault.
    expect(full.golden[3].detail.goal.leaves.find((leaf) => leaf.req.t === 'kc').reason.params.text).toBe('1 Zulrah kill');
    const unnamed = structuredClone(full.golden[3].detail);
    unnamed.goal.leaves.find((leaf) => leaf.req.t === 'kc').reason.params.text = '1 kill';
    expect(goldenProblems(PROGRESS_GOLDEN[3], unnamed, { data })).toEqual(['golden: Western Provinces Hard: the kill count of zulrah reads "1 kill", without the name Zulrah']);
  }, 60000);
});

describe('dry run: the forms of the progress pass', () => {
  it('dry run: five forms, each a new account of the bank with the sections its form names', () => {
    expect(PROGRESS_FORMS).toEqual(['full', 'tiersOnly', 'noExporter', 'manual', 'fresh']);
    expect(progressRuns('late').map((run) => run.label)).toEqual(PROGRESS_FORMS.map((form) => `late ${form}`));
    const sections = (form) => Object.keys(accountOf(form).sections).sort();
    expect(sections('full')).toEqual(['bank', 'ca', 'diaries', 'quests', 'skills', 'slayer']);
    expect(sections('tiersOnly')).toEqual(['bank', 'ca', 'diaries', 'quests', 'skills', 'slayer']);
    expect(sections('noExporter')).toEqual(['bank', 'skills']);
    expect(sections('manual')).toEqual(['bank', 'skills']);
    expect(sections('fresh')).toEqual(['skills']);
    expect(accountOf('noExporter').sections.skills.source).toBe('hiscores');
    expect(accountOf('noExporter').sections.bank.source).toBe('questhelper');
    // The task list in full, not in tiersOnly; no Slayer task.
    expect(sectionValue(accountOf('full'), 'ca').tiers.every((tier) => Array.isArray(tier.tasks))).toBe(true);
    expect(sectionValue(accountOf('tiersOnly'), 'ca').tiers.some((tier) => 'tasks' in tier)).toBe(false);
    expect(sectionValue(accountOf('full'), 'slayer').task).toBeNull();
    // manual: twelve quests by hand and the three marks.
    expect(Object.keys(HAND_QUESTS)).toHaveLength(12);
    expect(accountOf('manual').manual.quests).toEqual(HAND_QUESTS);
    expect(Object.keys(accountOf('manual').manual.unlocks).sort()).toEqual([...HAND_MARKS].sort());
    for (const name of Object.keys(HAND_QUESTS)) expect(progressCatalogue().byKey.has(questKeyOf(name)), name).toBe(true);
    expect(() => accountOf('all')).toThrow('no progress form "all"');
  });

  it('dry run: the form full names every quest of the enum as the exporter does, the open ones not started and the parent of parts left out', () => {
    const quests = sectionValue(accountOf('full', 'edge'), 'quests');
    // 213 names of the enum, less "Recipe for Disaster", whose state its parts give.
    expect(Object.keys(quests)).toHaveLength(212);
    expect(Object.keys(quests)).toEqual(ENUM.filter((name) => name !== 'Recipe for Disaster'));
    expect(Object.entries(quests).filter(([, state]) => state !== 'FINISHED').map(([name]) => name).sort()).toEqual(['Desert Treasure II - The Fallen Empire', 'Monkey Madness II', 'Song of the Elves']);
    // Without the enum: the quests of the profile by the game's names, no "Full guide".
    const named = exporterQuests({ 'Recipe for Disaster/Freeing Evil Dave': 'FINISHED', 'Recipe for Disaster/Full guide': 'FINISHED', 'Recipe for Disaster': 'FINISHED', 'Regicide': 'NOT_STARTED' }, { questNames: TABLES.questNames });
    expect(named).toEqual({ 'Recipe for Disaster - Evil Dave': 'FINISHED', Regicide: 'NOT_STARTED' });
  });

  it('dry run: a new sync adds experience to three skills and changes no level', () => {
    const account = accountOf('full');
    const later = withMoreExperience(account);
    const before = sectionValue(account, 'skills');
    const after = sectionValue(later, 'skills');
    expect(Object.keys(after).filter((skill) => after[skill].xp !== before[skill].xp)).toEqual(['attack', 'strength', 'hitpoints']);
    expect(Object.keys(after).every((skill) => after[skill].level === before[skill].level)).toBe(true);
    expect(after.attack.xp - before.attack.xp).toBe(500);
    expect(later.sections.skills.at).toBeGreaterThan(account.sections.skills.at);
    expect(sectionValue(account, 'skills')).toEqual(before);
  });
});

describe('dry run: the progress pass', () => {
  it('dry run: the progress pass prints counts and no name', async () => {
    // The app's engines over the seeded fixture cache, as the dry run runs them, for the five forms.
    const { stats, problems } = await measureProgress({ cache: dir, tables: TABLES, bankName: 'mid', names: ENUM });
    expect(problems).toEqual([]);
    expect(stats.faults).toEqual(none());
    expect(stats).toMatchObject({ runs: 5, requests: 0, golden: { checked: 5 * PROGRESS_GOLDEN.length } });
    expect(stats.goals.listed).toBeGreaterThan(0);
    expect(stats.panels).toBeGreaterThan(0);
    expect(Object.keys(stats.ms)).toEqual([...Object.keys(PROGRESS_BUDGETS_MS), 'pass']);

    const lines = [];
    progressReportLines(stats, (label, value) => lines.push(`${label}: ${value}`));
    const report = dryRunReport({ ...cleanStats(), progress: stats }).filter((line) => line.startsWith('progress '));
    expect(report).toHaveLength(lines.length);
    for (const line of report) expect(line).toMatch(LINE);
    expect(report.join('\n')).not.toMatch(/Test Main|rsn:|Dragon|Cook|Barrows|Morytania|Provinces/i);
    expect(report).toContain('progress runs: 5');
    expect(report).toContain('progress requests attempted: 0');
    expect(report).toContain(`progress golden lines checked: ${5 * PROGRESS_GOLDEN.length}`);
  }, 120000);
});

describe('dry run: the report and the verdict of the progress pass', () => {
  const cleanProgress = () => ({
    runs: 5,
    goals: { listed: 1460, byGroup: { now: 100, almost: 192, later: 173, unknown: 995 }, byType: { quest: 631, diary: 203, ca: 2, unlock: 252, bossLearn: 355, bossFarm: 0, skill: 17, slayer: 0 } },
    panels: 416,
    leaves: 22177,
    faults: none(),
    golden: { checked: 30 },
    requests: 0,
    ms: { first: 264.5, again: 0.1, resync: 119.3, goal: 1.4, quests: 22.7, diaries: 2.1, combat: 4.6, pass: 1746.3 },
  });

  it('dry run: the progress pass prints one line per figure, each beginning "progress"', () => {
    const lines = dryRunReport({ ...cleanStats(), progress: cleanProgress() });
    const own = lines.filter((line) => line.startsWith('progress '));
    // Behind every line of the passes before it.
    expect(lines.slice(-own.length)).toEqual(own);
    expect(own).toEqual([
      'progress runs: 5',
      'progress goals listed: 1460',
      'progress goals in now: 100',
      'progress goals in almost: 192',
      'progress goals in later: 173',
      'progress goals in unknown: 995',
      'progress goals of type quest: 631',
      'progress goals of type diary: 203',
      'progress goals of type ca: 2',
      'progress goals of type unlock: 252',
      'progress goals of type bossLearn: 355',
      'progress goals of type bossFarm: 0',
      'progress goals of type skill: 17',
      'progress goals of type slayer: 0',
      'progress panels built: 416',
      'progress leaves checked: 22177',
      'progress calls that threw: 0',
      'progress contradictions: 0',
      'progress leaves that differ: 0',
      'progress unmet leaves unsaid: 0',
      'progress goals in now with a gap: 0',
      'progress goals of unknown state among the steps to do: 0',
      'progress done goals listed: 0',
      'progress numbers for an unknown: 0',
      'progress first ten over the cap: 0',
      'progress answers that differ: 0',
      'progress golden lines that differ: 0',
      'progress golden lines checked: 30',
      'progress requests attempted: 0',
      'progress ms slowest first progress() of a form: 264.5',
      'progress ms slowest progress() again: 0.1',
      'progress ms slowest progress() after a new sync: 119.3',
      'progress ms slowest goal(): 1.4',
      'progress ms slowest quests(): 22.7',
      'progress ms slowest diaries(): 2.1',
      'progress ms slowest combat(): 4.6',
      'progress ms the pass: 1746.3',
    ]);
    expect(dryRunReport(cleanStats()).filter((line) => line.startsWith('progress'))).toEqual([]);
  });

  it('dry run: the progress verdict fails on each fault, a request, no golden line and a budget exceeded', () => {
    expect(progressVerdict(cleanProgress())).toEqual([]);
    expect(dryRunVerdict({ ...cleanStats(), progress: cleanProgress() })).toEqual([]);
    const failing = (change) => {
      const stats = cleanProgress();
      change(stats);
      return progressVerdict(stats);
    };
    for (const fault of PROGRESS_FAULTS) expect(failing((stats) => { stats.faults[fault] = 1; }), fault).toHaveLength(1);
    expect(failing((stats) => { stats.faults.nowStateUnknown = 2; })).toEqual(['the progress pass: 2 goals of unknown state stand among the steps to do']);
    expect(failing((stats) => { stats.faults.statusDiffers = 1; })).toEqual(['the progress pass: 1 answer differs from the check']);
    expect(failing((stats) => { stats.golden.checked = 0; })).toEqual(['the progress pass: no golden line was checked']);
    expect(failing((stats) => { stats.requests = 3; })).toEqual(['the progress pass: 3 requests were attempted']);
    // The budgets of 5.12, each exceeded once.
    expect(PROGRESS_BUDGETS_MS).toEqual({ first: 2500, again: 50, resync: 150, goal: 50, quests: 100, diaries: 50, combat: 100 });
    expect(failing((stats) => { stats.ms.first = 2600; })).toEqual(['the progress pass: the slowest first progress() of a form took 2600 ms, the budget is 2500']);
    expect(failing((stats) => { stats.ms.resync = 150.5; })).toEqual(['the progress pass: the slowest progress() after a new sync took 150.5 ms, the budget is 150']);
    expect(failing((stats) => { stats.ms.goal = null; })).toEqual(['the progress pass: the slowest goal() was not measured']);
    for (const key of Object.keys(PROGRESS_BUDGETS_MS)) expect(failing((stats) => { stats.ms[key] = PROGRESS_BUDGETS_MS[key] + 1; }), key).toHaveLength(1);
    // The run fails with it.
    expect(dryRunVerdict({ ...cleanStats(), progress: { ...cleanProgress(), requests: 1 } })).toEqual(['the progress pass: 1 request was attempted']);
  });
});

// The figures of the boss pass of a run that passes, for the report around the progress lines.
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
    staff: STAFF_PAIRS.map(({ above, below }) => ({ above, below })),
    violations: 0,
    required: { applied: 0, missing: 0, notReported: 0, notJudged: 0 },
    requests: 0,
    ms: { ...Object.fromEntries(Object.keys(BUDGETS_MS).map((key) => [key, 1])), datasetBuild: 1 },
  };
}
