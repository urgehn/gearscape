// The dry run (scripts/dry-run.mjs): its arguments, its report, what makes it fail, and that it
// stays offline. The run itself goes over the saved wiki data, which no test reads; here it is
// run over the test fixtures in a temp folder, and the probe against a stand-in for fetch.
// The fixtures hold the monsters of 21 Slayer categories, so most task names have no data
// there: the tests of the Slayer pass pin counts and the rules of the verdict, not a green run.
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { datasetValues, writeDatasetCache } from '../../scripts/data/seed-cache.mjs';
import {
  BUDGETS_MS,
  PROBE_USER_AGENT,
  SLAYER_BUDGETS_MS,
  STAFF_PAIRS,
  dryRunArgs,
  dryRunReport,
  dryRunVerdict,
  measureDryRun,
  measureSlayerPass,
  offlineNetwork,
  requiredCheck,
  requiredCheckData,
  requiredProblems,
  taskOnlyProblems,
  runProbe,
  slayerRunInput,
  slayerRuns,
  syntheticAccount,
} from '../../scripts/dry-run.mjs';
import { TRAVEL_FAULTS } from '../../scripts/dry-run-travel.mjs';
import { fixtureRaw, testAccount } from '../../scripts/smoke-profile.mjs';
import { MONSTERS_URLS, loadMonsters } from '../../src/main/wiki/monsters.js';
import { applyPartial, sectionValue } from '../../src/shared/account.js';
import { buildItemIndex } from '../../src/shared/items/index.js';
import { buildWikiItemIndex } from '../../src/shared/items/wikiIndex.js';
import { REASON_CODES, reason } from '../../src/shared/setup/reasons.js';
import { buildRequiredIndex, requiredFor } from '../../src/shared/setup/required.js';
import * as fx from '../shared/setup/data.js';
import { STAND_IN_MONSTER_TITLES, STAND_IN_PLACE_TITLES, standInMonsterPages, standInPlacePages } from '../shared/travel/data.js';
import { fakeWiki } from '../main/wiki/fakeWiki.js';

// The app's own reading of the table of required items and its two item indexes, each wrapped
// so that a test can see whether it was asked. They work as they do in the app.
vi.mock('../../src/shared/setup/required.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, requiredFor: vi.fn(actual.requiredFor), buildRequiredIndex: vi.fn(actual.buildRequiredIndex) };
});
vi.mock('../../src/shared/items/wikiIndex.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildWikiItemIndex: vi.fn(actual.buildWikiItemIndex) };
});
vi.mock('../../src/shared/items/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildItemIndex: vi.fn(actual.buildItemIndex) };
});

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts/dry-run.mjs');
// The module of the dry run that holds its check of required items.
const REQUIRED_SCRIPT = path.resolve(path.dirname(SCRIPT), 'dry-run-required.mjs');
// The module of the dry run that holds the route pass and its check.
const TRAVEL_SCRIPT = path.resolve(path.dirname(SCRIPT), 'dry-run-travel.mjs');
// The code of a script without its comments: a word in a comment asks for nothing. Git may
// check a file out with CRLF line ends; the source has none.
const codeOf = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const LINE =/^[A-Za-z][A-Za-z0-9 ._()-]*: -?\d+(\.\d+)?$/;

// The figures of a run that passes: the saved data as the amendment counted it, every boss
// listed, nothing thrown, nothing asked for, every time inside its budget.
const clean = () => ({
  datasets: {
    mapping: 4500, prices: 4200, equipment: 5400, aliases: 850, 'gear-tables': 155, 'item-index': 15663, monsters: 3275,
    'boss-pages': 2, 'money-making': 642, 'combat-achievements': 655, 'slayer-tasks': 85,
    // Not saved until question Q1 of the Getting there plan is answered: not known.
    'travel-pages': null,
  },
  // The rows of the item index that carry the wiki's value (W§7.3).
  itemValues: 15662,
  pages: { aligned: 155, stale: 0, bucketOnly: 0 },
  bosses: { catalogue: 71, problems: 1, rows: 71, withSetup: 67, errors: 0 },
  states: { ready: 20, caution: 21, unknown: 18, locked: 12 },
  variants: 320,
  setups: { built: 640, threw: 0 },
  inventories: { annotated: 500, notAnnotated: 0, heldAs: 40 },
  reasons: { WIKI_RANK: 4000, FILL_STAT: 300, BANK_AGE: 640 },
  textNames: 28,
  staff: STAFF_PAIRS.map(({ above, below }) => ({ above, below })),
  violations: 0,
  required: { applied: 52, missing: 10, notReported: 0, notJudged: 0 },
  taskOnly: { bosses: 8, offTask: 0 },
  requests: 0,
  ms: { datasetBuild: 400.2, coldList: 61.5, warmList: 0.4, resyncList: 0.3, slowestSetup: 4.4, longestStretch: 36 },
});
const withChange = (change) => {
  const stats = clean();
  change(stats);
  return stats;
};

// The figures of a Slayer pass that passes: every task name shown as itself with a setup, on
// task, every required row reported, nothing asked for, every time inside its budget.
const cleanSlayer = () => ({
  runs: 485,
  tiers: { boss: 76, T1: 56, T2: 131, T3: 222, T4: 0, none: 0 },
  wrongName: 0,
  wrongShown: 0,
  setups: { built: 6238, offTask: 0, threw: 0 },
  bossFormsDiffer: 0,
  violations: 0,
  required: { applied: 2244, missing: 690, notReported: 0, notJudged: 3 },
  noActivity: 0,
  sharedAttribute: 14,
  attributesFromBucket: 0,
  requests: 0,
  ms: { slowestView: 14.1, slowestSetup: 6.5, kill: 1.5 },
});
// The figures of a whole run whose Slayer pass was changed in one place.
const withSlayer = (change = () => {}) => {
  const slayer = cleanSlayer();
  change(slayer);
  return { ...clean(), slayer };
};

// The figures of a route pass that passes (Getting there, task 8): every view checked and sound,
// the golden lines as written, the share of ways naming a method over the floor, nothing asked
// for, every time inside its budget.
const cleanTravel = () => ({
  runs: 4365,
  views: 4365,
  threw: 0,
  noView: 0,
  places: 28568,
  routes: 389,
  suggestions: 4,
  softened: 1,
  noOpenWay: 4361,
  ways: { met: 4, unknown: 789, notChecked: 550, unmet: 18 },
  notChecked: { ROUTE_NOT_VALIDATED: 311, ROUTE_NOT_CHECKED: 189 },
  methods: { spell: 155, item: 858, system: 407, minigame: 75, poh: 143, other: 135 },
  connectors: 205,
  unlocks: 234,
  coverage: { pages: 53, ways: 216, named: 155, percent: 71.759 },
  faults: Object.fromEntries(TRAVEL_FAULTS.map((fault) => [fault, 0])),
  golden: { checked: 24, differ: 0 },
  requests: 0,
  ms: { slowestView: 5.8, slowestFirstView: 16.6, pass: 1970.8 },
});

// The fixtures as fixtureRaw() hands them over: the five gear pages of the Slayer fixtures are
// among the gear tables, the wiki's general Slayer setup with them, without which no task but
// one with tables of its own has a setup.
const slayerRaw = () => fixtureRaw();
// The same with the thirteen golden pages alone: a wiki copy without the general Slayer setup.
const goldenRaw = () => ({
  ...fixtureRaw(),
  pages: new Map(fx.GOLDEN.map((title) => [title, fx.rawPage(title)])),
  bucketRows: fx.rawBucketRows(),
});

// What slayerRuns() takes, over the fixtures: the two name lists whole, the real boss table and
// table of required items, and the monster rows of the fixtures.
const runInput = () => slayerRunInput({ rlTaskNames: fx.taskNames().runelite, exporterTaskNames: fx.taskNames().exporter }, fx.tables(), fx.monsterRows());
// One run of that list, by its kind and the name its view must show.
function runOf(label, name) {
  const run = slayerRuns(runInput()).find((candidate) => candidate.label === label && candidate.expect.name === name);
  if (!run) throw new Error(`the fixtures give no ${label} run "${name}"`);
  return run;
}
// What syntheticAccount() takes for a run.
const fedBy = (run) => ({ slayer: run.section.value, slayerSource: run.section.source, diaries: run.diaries, openQuests: run.openQuests });

describe('dry run', () => {
  let dir = null;

  afterEach(async () => {
    if (dir !== null) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  it('the report has only labels and numbers', () => {
    const lines = dryRunReport(clean());

    for (const line of lines) expect(line).toMatch(LINE);
    // Every figure the run gathers is on a line of its own.
    expect(lines).toContain('dataset gear-tables: 155');
    expect(lines).toContain('dataset slayer-tasks: 85');
    expect(lines).toContain('dataset travel-pages: -1');
    // Beside the dataset sizes, behind the last of them.
    expect(lines[lines.indexOf('dataset travel-pages: -1') + 1]).toBe('item-index rows with a value: 15662');
    expect(lines).toContain('pages aligned: 155');
    expect(lines).toContain('pages stale: 0');
    expect(lines).toContain('pages with bucket rows only: 0');
    expect(lines).toContain('bosses in the catalogue: 71');
    expect(lines).toContain('bosses with a setup: 67');
    expect(lines).toContain('bosses left out by an error: 0');
    expect(lines).toContain('variants: 320');
    expect(lines).toContain('rows ready: 20');
    expect(lines).toContain('rows locked: 12');
    expect(lines).toContain('setups built: 640');
    expect(lines).toContain('setups whose build threw: 0');
    expect(lines).toContain('reasons WIKI_RANK: 4000');
    expect(lines).toContain('inventories annotated: 500');
    expect(lines).toContain('inventories not annotated: 0');
    expect(lines).toContain('inventory cells drawn as what the bank holds in place of the wiki item: 40');
    expect(lines).toContain('wiki names that stayed text: 28');
    expect(lines).toContain('staff 1 (Tumekens shadow) above staff 2 (Eye of Ayak): 25');
    expect(lines).toContain('staff 2 (Eye of Ayak) above staff 1 (Tumekens shadow): 3');
    expect(lines).toContain('staff 5 (Trident of the Seas) above staff 6 (Warped sceptre): 15');
    expect(lines).toContain('invariant violations: 0');
    expect(lines).toContain('required rows applied: 52');
    expect(lines).toContain('required rows reported missing: 10');
    expect(lines).toContain('required rows not reported: 0');
    expect(lines).toContain('weapon rows not judged: 0');
    expect(lines).toContain('bosses that are only fought on a Slayer task: 8');
    expect(lines).toContain('setups that are wrong about being only for a task: 0');
    expect(lines).toContain('requests attempted: 0');
    expect(lines).toContain('ms dataset-only build: 400.2');
    expect(lines).toContain('ms list after a new revision with the same data: 0.3');
    expect(lines).toContain('ms longest stretch between two yields: 36');
    // 12 datasets, 1 count of values, 3 page counts, 5 boss counts, 4 states, 1 variants, 2 setups,
    // 3 reasons, 3 inventories, 1 names, 10 staff counts, 2 checks, 4 of the required items, 2 of the bosses of
    // a task alone, 6 times.
    expect(lines).toHaveLength(59);
    // Without a Slayer pass (an account file) the report has no line of one.
    expect(lines.filter((line) => line.startsWith('slayer'))).toEqual([]);
  });

  it('dry run: the report of the Slayer pass has only labels and numbers', () => {
    const lines = dryRunReport(withSlayer());

    for (const line of lines) expect(line).toMatch(LINE);
    // The lines of the boss pass stand as they did, and those of the Slayer pass behind them.
    expect(lines.slice(0, 59)).toEqual(dryRunReport(clean()));
    expect(lines.slice(59)).toEqual([
      'slayer runs: 485',
      'slayer runs by tier boss: 76',
      'slayer runs by tier T1: 56',
      'slayer runs by tier T2: 131',
      'slayer runs by tier T3: 222',
      'slayer runs by tier T4: 0',
      'slayer runs by tier none: 0',
      'slayer runs shown under another name or state: 0',
      'slayer runs that show another activity than their own: 0',
      'slayer setups built: 6238',
      'slayer setups built off task: 0',
      'slayer boss tasks that differ between the two forms: 0',
      'slayer setups whose build threw: 0',
      'slayer invariant violations: 0',
      'slayer required rows applied: 2244',
      'slayer required rows reported missing: 690',
      'slayer required rows not reported: 0',
      'slayer weapon rows not judged: 3',
      'slayer categories without an activity: 0',
      'slayer categories with one shared attribute: 14',
      'slayer attributes from the bucket (1) or the calculator (0): 0',
      'slayer requests attempted: 0',
      'slayer ms slowest view: 14.1',
      'slayer ms slowest setup: 6.5',
      'slayer ms a kill: 1.5',
    ]);

    // What is not known is -1 here too: attributes that came from neither, a kill that was not timed.
    const unknown = dryRunReport(withSlayer((slayer) => {
      slayer.attributesFromBucket = null;
      slayer.ms.kill = null;
    }));
    for (const line of unknown) expect(line).toMatch(LINE);
    expect(unknown).toContain('slayer attributes from the bucket (1) or the calculator (0): -1');
    expect(unknown).toContain('slayer ms a kill: -1');
  });

  it('dry run: the report of the travel pass has only labels and numbers, behind the Slayer pass', () => {
    const lines = dryRunReport({ ...withSlayer(), travel: cleanTravel() });

    for (const line of lines) expect(line).toMatch(LINE);
    // The lines of the two passes before it stand as they did.
    const before = dryRunReport(withSlayer());
    expect(lines.slice(0, before.length)).toEqual(before);
    expect(lines.slice(before.length)).toEqual([
      'travel runs: 4365',
      'travel views: 4365',
      'travel runs whose call threw: 0',
      'travel runs without a view: 0',
      'travel places: 28568',
      'travel routes: 389',
      'travel suggestions: 4',
      'travel suggestions whose words hold a requirement not checked: 1',
      'travel views with no open way: 4361',
      'travel ways met: 4',
      'travel ways unknown: 789',
      'travel ways notChecked: 550',
      'travel ways unmet: 18',
      // The causes, by code.
      'travel ways notChecked ROUTE_NOT_CHECKED: 189',
      'travel ways notChecked ROUTE_NOT_VALIDATED: 311',
      'travel methods spell: 155',
      'travel methods item: 858',
      'travel methods system: 407',
      'travel methods minigame: 75',
      'travel methods poh: 143',
      'travel methods other: 135',
      'travel connectors: 205',
      'travel unlock leaves: 234',
      'travel pages read for the coverage: 53',
      'travel ways on those pages: 216',
      'travel ways naming a method: 155',
      'travel ways naming a method (percent): 71.8',
      'travel suggested ways not open: 0',
      'travel methods shown as met that are not met: 0',
      'travel methods dropped from a way: 0',
      'travel destinations missing: 0',
      'travel suggestions of connectors only: 0',
      'travel subjects without a place the data has: 0',
      'travel places that are no place of the data: 0',
      'travel locked ways that are met: 0',
      'travel unknown or notChecked ways folded as locked: 0',
      'travel Konar runs with another number of places outside the fold: 0',
      'travel keys that are no UNLOCK_ID: 0',
      'travel ways not found on their page: 0',
      'travel golden lines checked: 24',
      'travel golden lines that differ: 0',
      'travel requests attempted: 0',
      'travel ms slowest view: 5.8',
      'travel ms slowest first view of a subject with its parse: 16.6',
      'travel ms the pass: 1970.8',
    ]);
    // An account file has no Slayer pass, and its route pass stands right behind the boss pass.
    const own = dryRunReport({ ...clean(), travel: cleanTravel() });
    expect(own.slice(0, 59)).toEqual(dryRunReport(clean()));
    expect(own[59]).toBe('travel runs: 4365');
    // A share that was not measured is -1, not 0.
    expect(dryRunReport({ ...clean(), travel: { ...cleanTravel(), coverage: { pages: 0, ways: 0, named: 0, percent: null } } }))
      .toContain('travel ways naming a method (percent): -1');
  });

  it('dry run: the verdict holds the route pass beside the other two', () => {
    expect(dryRunVerdict({ ...withSlayer(), travel: cleanTravel() })).toEqual([]);
    const travel = cleanTravel();
    travel.faults.notOpen = 3;
    const both = { ...withSlayer((slayer) => { slayer.tiers.T4 = 1; }), travel };
    expect(dryRunVerdict(both)).toEqual(['the Slayer pass: 1 run has a task without data (T4)', 'the travel pass: 3 suggested ways not open']);
    expect(dryRunVerdict({ ...clean(), travel: { ...cleanTravel(), ms: { ...cleanTravel().ms, slowestView: 24.1 } } }))
      .toEqual(['the travel pass: the slowest view took 24.1 ms, the budget is 20']);
  });

  it('dry run: the verdict fails on each of its conditions', () => {
    expect(dryRunVerdict(withSlayer())).toEqual([]);

    // One made-up result per condition, each a clean pass changed in one place.
    const failing = [
      [(slayer) => { slayer.wrongName = 1; }, 'the Slayer pass: 1 run was shown under another name or state'],
      [(slayer) => { slayer.wrongShown = 2; }, 'the Slayer pass: 2 runs showed another activity than their own'],
      [(slayer) => { slayer.setups.offTask = 1; }, 'the Slayer pass: 1 setup was built off task'],
      [(slayer) => { slayer.bossFormsDiffer = 1; }, 'the Slayer pass: 1 boss task differs between the two forms'],
      [(slayer) => { slayer.tiers.T4 = 1; }, 'the Slayer pass: 1 run has a task without data (T4)'],
      [(slayer) => { slayer.tiers.none = 3; }, 'the Slayer pass: 3 runs have a task without a tier'],
      [(slayer) => { slayer.noActivity = 1; }, 'the Slayer pass: 1 category has no activity'],
      [(slayer) => { slayer.required.notReported = 1; }, 'the Slayer pass: 1 required row was not reported'],
      [(slayer) => { slayer.requests = 1; }, 'the Slayer pass: 1 request was attempted'],
      [(slayer) => { slayer.setups.threw = 1; }, 'the Slayer pass: 1 call into the engines threw'],
      [(slayer) => { slayer.violations = 2; }, 'the Slayer pass: 2 invariant violations'],
      [(slayer) => { slayer.ms.slowestView = 50.1; }, 'the Slayer pass: slowest view took 50.1 ms, the budget is 50'],
      [(slayer) => { slayer.ms.slowestSetup = 101; }, 'the Slayer pass: slowest setup took 101 ms, the budget is 100'],
      [(slayer) => { slayer.ms.kill = 64.25; }, 'the Slayer pass: a kill took 64.3 ms, the budget is 50'],
      // A time that was not taken is not a time inside the budget.
      [(slayer) => { slayer.ms.kill = null; }, 'the Slayer pass: a kill was not measured'],
    ];
    for (const [change, line] of failing) expect(dryRunVerdict(withSlayer(change)), line).toEqual([line]);

    // The budgets, each at its own figure.
    expect(SLAYER_BUDGETS_MS).toEqual({ slowestView: 50, slowestSetup: 100, kill: 50 });
    for (const [key, budget] of Object.entries(SLAYER_BUDGETS_MS)) {
      expect(dryRunVerdict(withSlayer((slayer) => { slayer.ms[key] = budget; })), key).toEqual([]);
    }
    // A figure that does not make a pass fail: what was counted, and what was passed.
    expect(dryRunVerdict(withSlayer((slayer) => { slayer.required.missing = 2000; slayer.required.notJudged = 40; slayer.sharedAttribute = 0; }))).toEqual([]);

    // The check of required items over the boss pass, and both passes at once.
    expect(dryRunVerdict(withChange((stats) => { stats.required.notReported = 2; }))).toEqual(['2 required rows were not reported']);
    expect(dryRunVerdict(withChange((stats) => { stats.taskOnly.offTask = 1; }))).toEqual(['1 setup is wrong about being only for a Slayer task']);
    expect(dryRunVerdict(withChange((stats) => { stats.taskOnly.bosses = 7; }))).toEqual([]);
    const both = withSlayer((slayer) => { slayer.tiers.T4 = 1; });
    both.violations = 1;
    expect(dryRunVerdict(both)).toEqual(['the self check found 1 invariant violation', 'the Slayer pass: 1 run has a task without data (T4)']);
  });

  it('the report shows a figure that is not known as -1, never as a made-up count', () => {
    const lines = dryRunReport(withChange((stats) => {
      stats.ms.coldList = null;
      stats.datasets.prices = null;
    }));

    for (const line of lines) expect(line).toMatch(LINE);
    expect(lines).toContain('ms cold list: -1');
    expect(lines).toContain('dataset prices: -1');
  });

  it('the report sorts the reasons by code and keeps a label inside what a line may hold', () => {
    const lines = dryRunReport(withChange((stats) => {
      stats.reasons = { WIKI_RANK: 2, "odd code's": 1, ALTERNATIVE: 3 };
    }));

    for (const line of lines) expect(line).toMatch(LINE);
    expect(lines.filter((line) => line.startsWith('reasons '))).toEqual(['reasons ALTERNATIVE: 3', 'reasons WIKI_RANK: 2', 'reasons odd codes: 1']);
  });

  it('refuses an account path inside .runelite', () => {
    expect(() => dryRunArgs(['--saved', 'x', '--account', 'C:\\Users\\someone\\.runelite\\profiles2\\default.properties'])).toThrow(/\.runelite/);
    expect(() => dryRunArgs(['--saved', 'x', '--account', '/home/someone/.RuneLite/account.json'])).toThrow(/\.runelite/);
    expect(() => dryRunArgs(['--saved', 'C:\\Users\\someone\\.runelite'])).toThrow(/\.runelite/);
    expect(() => dryRunArgs(['--saved', 'x', '--cache', 'D:\\.runelite\\cache'])).toThrow(/\.runelite/);

    expect(dryRunArgs(['--saved', 'x', '--account', 'D:\\snapshots\\account.json'])).toMatchObject({ account: 'D:\\snapshots\\account.json', bank: null });
  });

  it('reads its arguments and throws on a bad one', () => {
    expect(dryRunArgs(['--saved', 'D:\\saved'])).toEqual({
      saved: 'D:\\saved',
      cache: path.join(os.tmpdir(), 'gearscape-dry-run-cache'),
      bank: 'mid',
      account: null,
      probe: false,
    });
    expect(dryRunArgs(['--bank', 'late', '--saved', 'D:\\saved', '--cache', 'D:\\cache', '--probe'])).toEqual({
      saved: 'D:\\saved', cache: 'D:\\cache', bank: 'late', account: null, probe: true,
    });
    for (const bank of ['early', 'mid', 'late', 'edge', 'void', 'sets', 'skiller', 'skiller-low']) expect(dryRunArgs(['--saved', 'x', '--bank', bank]).bank).toBe(bank);

    expect(() => dryRunArgs([])).toThrow(/--saved/);
    expect(() => dryRunArgs(['--saved'])).toThrow(/--saved/);
    expect(() => dryRunArgs(['--saved', 'x', '--bank', 'rich'])).toThrow(/--bank/);
    expect(() => dryRunArgs(['--saved', 'x', '--bank'])).toThrow(/--bank/);
    expect(() => dryRunArgs(['--saved', 'x', '--cache', '--probe'])).toThrow(/--cache/);
    expect(() => dryRunArgs(['--saved', 'x', '--bank', 'mid', '--account', 'a.json'])).toThrow(/--bank or --account/);
    expect(() => dryRunArgs(['--saved', 'x', '--online'])).toThrow(/--online/);
    expect(() => dryRunArgs(['--saved', 'x', 'stray'])).toThrow(/stray/);
  });

  it('is offline unless --probe is given', async () => {
    expect(dryRunArgs(['--saved', 'x']).probe).toBe(false);
    expect(dryRunArgs(['--saved', 'x', '--probe']).probe).toBe(true);
    expect(() => dryRunArgs(['--probe'])).toThrow(/--saved/);

    // The network the run hands its datasets: every request fails, and is counted.
    const network = offlineNetwork();
    await expect(network.fetchImpl('https://oldschool.runescape.wiki/api.php')).rejects.toThrow('the dry run is offline');
    await expect(network.fetchImpl('https://prices.runescape.wiki/api/v2/osrs/latest', {})).rejects.toThrow('the dry run is offline');
    expect(network.attempted()).toBe(2);

    // In the source, the network's own fetch is named in one place only: the function that
    // --probe runs. Comments are left out, as a word in a comment asks for nothing.
    const code = codeOf(SCRIPT);
    const from = code.indexOf('export async function runProbe(');
    const to = code.indexOf('\n}\n', from);
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    expect(code.slice(from, to)).toMatch(/\bfetch\b/);
    expect(code.slice(0, from) + code.slice(to)).not.toMatch(/\bfetch\b/);
    // And nothing but the probe argument leads there.
    expect(code.match(/\brunProbe\(/g)).toHaveLength(2);
    expect(code).toMatch(/if \(args\.probe\) [^\n]*runProbe\(/);
    // No other way out of the process either, also not from the modules that check the required
    // items and the routes.
    for (const source of [code, codeOf(REQUIRED_SCRIPT), codeOf(TRAVEL_SCRIPT)]) {
      expect(source).not.toMatch(/\b(?:XMLHttpRequest|WebSocket|node:https?|node:net|node:dgram|child_process)\b/);
    }
    expect(codeOf(REQUIRED_SCRIPT)).not.toMatch(/\bfetch\b/);
    expect(codeOf(TRAVEL_SCRIPT)).not.toMatch(/\bfetch\b/);
  });

  it('the report carries what makes the run fail', () => {
    expect(dryRunVerdict(clean())).toEqual([]);

    const failing = [
      [(stats) => { stats.bosses.errors = 1; stats.bosses.rows = 70; }, /1 boss(es)? (was|were) left out/],
      [(stats) => { stats.setups.threw = 1; }, /1 setup(s)? could not be built/],
      [(stats) => { stats.requests = 1; }, /1 request(s)? (was|were) attempted/],
      [(stats) => { stats.staff[0] = { above: 3, below: 25 }; }, /staff 1 .* reversed/],
      [(stats) => { stats.ms.resyncList = 300; }, /new revision with the same data took 300 ms, the budget is 50/],
      [(stats) => { stats.violations = 2; }, /2 invariant violations/],
    ];
    for (const [change, message] of failing) {
      const verdict = dryRunVerdict(withChange(change));
      expect(verdict.some((line) => message.test(line)), String(message)).toBe(true);
    }
  });

  it('fails on a catalogue or a list that is short of the 71 bosses', () => {
    expect(dryRunVerdict(withChange((stats) => { stats.bosses.catalogue = 70; }))).toEqual(['the catalogue has 70 bosses, expected 71']);
    expect(dryRunVerdict(withChange((stats) => { stats.bosses.rows = 70; }))).toEqual(['the list has 70 rows, expected 71']);
  });

  it('allows a staff count three off the amendment and no more', () => {
    // 35 where the amendment has 32: the three plain links the cell parser reads (plan D21).
    expect(dryRunVerdict(withChange((stats) => { stats.staff[2].above = 35; }))).toEqual([]);
    expect(dryRunVerdict(withChange((stats) => { stats.staff[2].above = 36; }))).toHaveLength(1);
    expect(dryRunVerdict(withChange((stats) => { stats.staff[3].below = 5; }))).toHaveLength(1);
    // A pair the data does not hold at all counts 0 to 0.
    expect(dryRunVerdict(withChange((stats) => { stats.staff[4] = { above: 0, below: 0 }; }))).toHaveLength(1);
    expect(STAFF_PAIRS.map(({ above, below }) => [above, below])).toEqual([[25, 3], [42, 0], [32, 0], [24, 1], [15, 0]]);
  });

  it('fails on each budget, at its own figure', () => {
    expect(BUDGETS_MS).toEqual({ longestStretch: 50, coldList: 2000, warmList: 50, resyncList: 50, slowestSetup: 100 });
    for (const [key, budget] of Object.entries(BUDGETS_MS)) {
      expect(dryRunVerdict(withChange((stats) => { stats.ms[key] = budget; })), key).toEqual([]);
      expect(dryRunVerdict(withChange((stats) => { stats.ms[key] = budget + 0.1; })), key).toHaveLength(1);
      // A time that was not taken is not a time inside the budget.
      expect(dryRunVerdict(withChange((stats) => { stats.ms[key] = null; })), key).toHaveLength(1);
    }
    // The dataset-only build has no budget of its own.
    expect(dryRunVerdict(withChange((stats) => { stats.ms.datasetBuild = 60000; }))).toEqual([]);
  });

  it('builds a synthetic account that is no stored one', () => {
    const account = syntheticAccount('mid', fx.FIXTURE_NOW);

    expect(account).toMatchObject({ id: 'rsn:test main', rsn: 'Test Main', mode: 'main', revision: 1 });
    expect(account.sections.bank.value.items).toEqual(fx.bank('mid'));
    expect(Object.keys(account.sections).sort()).toEqual(['bank', 'quests', 'skills', 'slayer']);
  });

  it('measures a seeded cache without a request', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-dry-run-test-'));
    await writeDatasetCache(dir, await datasetValues(goldenRaw(), { slices: true }), Date.now());

    const { stats, problems } = await measureDryRun({ cache: dir, account: syntheticAccount('mid', Date.now()), tables: fx.tables() });

    expect(problems).toEqual([]);
    expect(stats.requests).toBe(0);
    expect(stats.violations).toBe(0);
    expect(stats.datasets).toMatchObject({ 'gear-tables': 13, 'boss-pages': 2, equipment: fx.equipment().length, 'item-index': fx.itemRows().length });
    // The Slayer task pages are counted by the titles of the wiki's list, with or without a text.
    expect(stats.datasets['slayer-tasks']).toBe(85);
    // The travel pages are not among the fixtures' saved data: not seeded, not asked for, not known.
    expect(stats.datasets['travel-pages']).toBeNull();
    // The progress datasets of the fixtures: 151 quest rows, one rendered quest list, and the eight
    // pages of R1 the fixtures hold (four diary pages, the guide, its notable unlocks, the Combat
    // Achievements page and the completion figures).
    expect(stats.datasets).toMatchObject({ quests: 151, 'quest-list': 1, 'progress-pages': 8 });
    expect(Object.keys(stats.datasets)).toHaveLength(17);
    // The seeded item index carries the fixture rows' values: every row with an id has one.
    expect(stats.itemValues).toBe(fx.itemRows().length);
    expect(stats.itemValues).toBe(fx.itemRows().filter((row) => Number.isFinite(row.value)).length);
    expect(stats.pages).toEqual({ aligned: 13, stale: 0, bucketOnly: 0 });
    // The boss table has 71 rows; 12 of them stand on a golden page (the Abyssal Sire among them).
    expect(stats.bosses).toMatchObject({ catalogue: 71, rows: 71, withSetup: 12, errors: 0 });
    expect(Object.values(stats.states).reduce((sum, count) => sum + count, 0)).toBe(71);
    expect(Object.keys(stats.states)).toEqual(['ready', 'caution', 'unknown', 'locked']);
    // Every variant of every boss in both modes, and none of them threw.
    expect(stats.variants).toBe(fx.catalogue().bosses.reduce((sum, boss) => sum + (boss.activity?.variants.length ?? 0), 0));
    expect(stats.setups).toEqual({ built: stats.variants * 2, threw: 0 });
    expect(stats.inventories.annotated).toBeGreaterThan(0);
    expect(stats.inventories.notAnnotated).toBe(0);
    expect(stats.textNames).toBe(new Set(fx.catalogue().bosses.flatMap((boss) => boss.activity?.unresolved ?? [])).size);
    expect(stats.staff).toHaveLength(5);
    for (const code of Object.keys(stats.reasons)) expect(Object.hasOwn(REASON_CODES, code), code).toBe(true);
    expect(stats.reasons.WIKI_RANK).toBeGreaterThan(0);
    // The check of required items ran over every setup. Of the bosses with a setup here only
    // Vorkath carries a category a row of the table names (Blue Dragons, the row against
    // dragonfire): once per variant and mode. The mid bank holds a shield of that row.
    expect(stats.required).toEqual({ applied: fx.entry('vorkath').activity.variants.length * 2, missing: 0, notReported: 0, notJudged: 0 });
    expect(stats.required.applied).toBeGreaterThan(0);
    // The bosses whose entry asks for a task: eight in the fixtures' boss page, of which the Sire has a setup.
    expect(stats.taskOnly).toEqual({ bosses: 8, offTask: 0 });
    // Every time was taken. How long each was is the machine's business, not this test's.
    expect(Object.keys(stats.ms)).toEqual(['datasetBuild', 'coldList', 'warmList', 'resyncList', 'slowestSetup', 'longestStretch']);
    for (const value of Object.values(stats.ms)) expect(value).toBeGreaterThanOrEqual(0);
    expect(stats.ms.longestStretch).toBeGreaterThan(0);

    for (const line of dryRunReport(stats)) expect(line).toMatch(LINE);
    // Nothing in the report but the fixtures' counts: no name of the account.
    expect(dryRunReport(stats).join('\n')).not.toMatch(/Test Main|rsn:/i);
  });

  it('dry run: prints the size of travel-pages once its pages are seeded, and -1 without a request while they are not', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-dry-run-test-'));
    // The place and monster pages of the travel fixtures, as loadSaved() hands over saved pages.
    const travelPageTexts = new Map([...standInPlacePages(), ...standInMonsterPages()].map((page) => [page.title, page]));
    const travelTitles = { generatedAt: '2026-10-15', places: [...STAND_IN_PLACE_TITLES], monsterPages: [...STAND_IN_MONSTER_TITLES], konarAreas: [] };
    await writeDatasetCache(dir, await datasetValues({ ...goldenRaw(), travelPageTexts }, { slices: true, travelTitles }), Date.now());

    const { stats } = await measureDryRun({ cache: dir, account: syntheticAccount('mid', Date.now()), tables: fx.tables() });

    // Three place pages and two monster pages; the copy is fresh, so nothing was asked for.
    expect(stats.datasets['travel-pages']).toBe(5);
    expect(stats.requests).toBe(0);
    expect(dryRunReport(stats)).toContain('dataset travel-pages: 5');

    // The same run without them: the size is not known, and still nothing was asked for.
    await rm(dir, { recursive: true, force: true });
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-dry-run-test-'));
    await writeDatasetCache(dir, await datasetValues(goldenRaw(), { slices: true }), Date.now());
    const bare = (await measureDryRun({ cache: dir, account: syntheticAccount('mid', Date.now()), tables: fx.tables() })).stats;
    expect(bare.datasets['travel-pages']).toBeNull();
    expect(bare.requests).toBe(0);
    expect(dryRunReport(bare)).toContain('dataset travel-pages: -1');
    // Pages that are not saved make no run fail. (The fixtures' staff counts are not the
    // amendment's, so the verdict over them has lines of its own.)
    expect(dryRunVerdict(bare).filter((line) => /attempted|travel/.test(line))).toEqual([]);
  });

  it('counts a request the datasets try, and the verdict fails on it', async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-dry-run-test-'));
    const values = await datasetValues(goldenRaw(), { slices: true });
    // Prices that are a day old: the registry asks for new ones.
    await writeDatasetCache(dir, values, Date.now() - 24 * 60 * 60 * 1000 - 1000);

    const { stats } = await measureDryRun({ cache: dir, account: syntheticAccount('mid', Date.now()), tables: fx.tables() });

    expect(stats.requests).toBeGreaterThan(0);
    expect(dryRunVerdict(stats).some((line) => /attempted/.test(line))).toBe(true);
  });
});

describe('dry run probe', () => {
  const TITLES = Array.from({ length: 60 }, (_, i) => `Boss ${i + 1}/Strategies`);
  const monsters = (count, withAttribute = true) => Array.from({ length: count }, (_, i) => ({
    page_name: `Monster ${i}`, name: `Monster ${i}`, id: [String(i)], ...(withAttribute && i % 2 === 0 ? { attribute: ['dragon'] } : {}),
  }));
  // Node's fetch, played by the stand-in for the wiki's API of the loader tests.
  function network(wiki, { failures = 0 } = {}) {
    let left = failures;
    return vi.fn(async (url) => {
      if (left > 0) {
        left -= 1;
        throw new TypeError('fetch failed');
      }
      const body = JSON.stringify(wiki.answer(url));
      return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    });
  }
  const wikiWith = (options = {}) => fakeWiki({
    buckets: { infobox_monster: monsters(3200) },
    pages: TITLES.map((title, i) => ({ title, revid: 5000 + i, timestamp: '2026-10-13T08:00:00Z', content: 'text' })),
    ...options,
  });

  it('sends two requests, one after another, under the User-Agent of a dev run', async () => {
    const wiki = wikiWith();
    const fetchImpl = network(wiki);
    const log = vi.fn();

    const result = await runProbe({ titles: TITLES, fetchImpl, log });

    expect(result.requests).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(PROBE_USER_AGENT).toBe('GearScape/2.0 (OSRS account helper; dev)');
    for (const [url, init] of fetchImpl.mock.calls) {
      expect(new URL(url).host).toBe('oldschool.runescape.wiki');
      expect(init.headers['User-Agent']).toBe(PROBE_USER_AGENT);
    }
    // The revision check without content, for the first 50 titles and no more.
    expect(wiki.pageRequests()).toEqual([{ content: false, titles: TITLES.slice(0, 50) }]);
    expect(wiki.urls[0]).toContain('rvprop=ids%7Ctimestamp');
    // The bucket request with `attribute`, in one page.
    expect(wiki.bucketQueries()).toHaveLength(1);
    expect(wiki.bucketQueries()[0]).toMatch(/^bucket\('infobox_monster'\)\.select\(.*'attribute'\)\.limit\(5000\)\.run\(\)$/);

    expect(result.revisionCheck).toMatchObject({ verified: true, titles: 50, withRevid: 50 });
    expect(result.monsters).toMatchObject({ verified: true, rows: 3200, withAttribute: 1600 });
    // What is printed: the form, the outcome and counts.
    const printed = log.mock.calls.map(([line]) => line).join('\n');
    expect(printed).toMatch(/revision check/);
    expect(printed).toMatch(/infobox_monster/);
    expect(printed).toMatch(/2 requests/);
    expect(printed).not.toMatch(/Monster \d|Boss \d/);
  });

  it('asks for the same monster query as the loader of the dataset', async () => {
    const wiki = wikiWith();
    await runProbe({ titles: TITLES, fetchImpl: network(wiki), log: () => {} });
    const probed = wiki.bucketQueries()[0];

    // The loader's request with the attribute and without the attack fields of the prayer rulings:
    // its second, after a refusal of the first, taken from a load that then fails for want of rows.
    const loaderWiki = fakeWiki({ buckets: { infobox_monster: [] }, refuse: ['attack_style'], others: Object.fromEntries(MONSTERS_URLS.map((url) => [url, new Error('none')])) });
    await loadMonsters(loaderWiki.http, {}).catch(() => {});

    expect(probed).toBe(loaderWiki.bucketQueries()[1]);
  });

  it('says so when the wiki answers the monster request with an error, and sends nothing in its place', async () => {
    const wiki = wikiWith({ refuse: ['attribute'] });
    const fetchImpl = network(wiki);

    const result = await runProbe({ titles: TITLES, fetchImpl, log: () => {} });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.monsters).toMatchObject({ verified: false, outcome: 'refused' });
    expect(result.revisionCheck.verified).toBe(true);
  });

  it('says so when a revision comes without an id or the monsters without the field', async () => {
    const wiki = wikiWith({ revids: false, buckets: { infobox_monster: monsters(3200, false) } });

    const result = await runProbe({ titles: TITLES, fetchImpl: network(wiki), log: () => {} });

    expect(result.revisionCheck).toMatchObject({ verified: false, titles: 50, withRevid: 0 });
    expect(result.monsters).toMatchObject({ verified: false, rows: 3200, withAttribute: 0 });
  });

  it('tries a request that failed on the way once more, and never sends a fourth', async () => {
    const once = network(wikiWith(), { failures: 1 });
    expect((await runProbe({ titles: TITLES, fetchImpl: once, log: () => {} })).requests).toBe(3);
    expect(once).toHaveBeenCalledTimes(3);

    // Two failures use up the reserve: the second form is tried once and not again.
    const twice = network(wikiWith(), { failures: 2 });
    const result = await runProbe({ titles: TITLES, fetchImpl: twice, log: () => {} });
    expect(twice).toHaveBeenCalledTimes(3);
    expect(result.requests).toBe(3);
    expect(result.revisionCheck.verified).toBe(false);
    expect(result.monsters.verified).toBe(true);

    const never = network(wikiWith(), { failures: 10 });
    const failed = await runProbe({ titles: TITLES, fetchImpl: never, log: () => {} });
    expect(never).toHaveBeenCalledTimes(3);
    expect(failed).toMatchObject({ requests: 3, revisionCheck: { verified: false }, monsters: { verified: false } });
  });

  it('refuses to start without titles', async () => {
    const fetchImpl = vi.fn();

    await expect(runProbe({ titles: [], fetchImpl, log: () => {} })).rejects.toThrow(/titles/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('dry run: the runs of the Slayer pass', () => {
  it('dry run: slayerRuns lists every name of both lists, the boss names in both forms, every category, and the extra runs the table asks for', () => {
    const runs = slayerRuns(runInput());
    const labelled = (label) => runs.filter((run) => run.label === label);
    const namesOf = (label) => labelled(label).map((run) => run.expect.name);

    // In the order of the pass, kind by kind.
    expect([...new Set(runs.map((run) => run.label))]).toEqual([
      'runelite', 'exporter', 'bossForm', 'category', 'krystilia', 'monster', 'place', 'exempt', 'openQuest', 'leftOverBoss',
    ]);
    // 152 names of RuneLite's list and 131 of the exporter's (task-names.json);
    // 36 boss-task names (the rows of boss-keys.json carry 36 different ones);
    // 34 categories: the fixture monster rows carry 35, "Bosses" among them (Bears, Black Dragons
    // and Skeletons came with the rows of the six Wilderness bosses);
    // 7 categories with a monster Krystilia assigns in the fixture rows (Bears for Callisto and
    // Skeletons for Vet'ion and Calvar'ion among them; she assigns no row of the King Black Dragon);
    // 6 picked monsters: the table limits the rows 16, 17, 19 and 21 to 1 + 2 + 2 + 1 monsters;
    // 1 place (row 14, Wyrms); 3 exemptions (row 13: Drakes and Hydras, row 14: Wyrms);
    // 1 quest left open (row 6, Sourhogs); 1 boss name left over.
    // 152 + 131 + 36 + 34 + 7 + 6 + 1 + 3 + 1 + 1 = 372.
    expect(Object.fromEntries(Object.entries(Object.groupBy(runs, (run) => run.label)).map(([label, group]) => [label, group.length]))).toEqual({
      runelite: 152, exporter: 131, bossForm: 36, category: 34, krystilia: 7, monster: 6, place: 1, exempt: 3, openQuest: 1, leftOverBoss: 1,
    });
    expect(runs).toHaveLength(372);
    // The same list on every call.
    expect(slayerRuns(runInput())).toEqual(runs);

    // The names as each list has them, each as its source writes a task.
    expect(namesOf('runelite')).toEqual(fx.taskNames().runelite);
    expect(namesOf('exporter')).toEqual(fx.taskNames().exporter);
    expect(runOf('runelite', 'Abyssal demons')).toEqual({
      label: 'runelite',
      section: {
        source: 'runelite',
        value: { task: 'Abyssal demons', amount: 87, initialAmount: 130, location: null, points: 120, streak: 14, bossName: null, master: null, unlocks: null, autoKill: null },
      },
      monster: null,
      diaries: { 'Kourend & Kebos': { easy: false, medium: false, hard: false, elite: false } },
      openQuests: [],
      expect: { name: 'Abyssal demons', state: 'task' },
    });
    expect(runOf('exporter', 'Abyssal Demons').section).toEqual({
      source: 'exporter',
      value: { task: 'Abyssal Demons', amount: 87, initialAmount: 130, location: null, points: 120, streak: 14, bossName: null, master: null, unlocks: {}, autoKill: {} },
    });
    // The bare "Boss" of the exporter is a boss task without its boss, and the only such run.
    expect(runs.filter((run) => run.expect.state === 'bossUnnamed')).toEqual([runOf('exporter', 'Boss')]);
    expect(runOf('exporter', 'Boss').section.value).toMatchObject({ task: 'Boss', bossName: null });

    // The boss tasks once more as the exporter writes them: "Boss", with the boss beside it.
    expect(namesOf('bossForm')).toEqual(runInput().bossTaskNames);
    expect(namesOf('bossForm')).toContain('The Abyssal Sire');
    for (const run of labelled('bossForm')) {
      expect(run.section).toMatchObject({ source: 'exporter', value: { task: 'Boss', bossName: run.expect.name } });
      expect(run.expect.state).toBe('task');
    }
    // Each has its RuneLite form among the 152, under the same name but for a leading "The".
    const key = (name) => name.toLowerCase().replace(/^the /, '');
    const runelite = new Set(namesOf('runelite').map(key));
    expect(namesOf('bossForm').filter((name) => !runelite.has(key(name)))).toEqual([]);

    // Every category of the monster rows as the monsters dataset lists them, but "Bosses".
    expect(namesOf('category')).toEqual(fx.slayerCategories().filter((category) => category !== 'Bosses'));
    expect(fx.slayerCategories()).toContain('Bosses');
    expect(namesOf('krystilia')).toEqual(['Abyssal Demons', 'Bears', 'Ghosts', 'Greater Demons', 'Lava Dragons', 'Revenants', 'Skeletons']);
    for (const run of labelled('krystilia')) expect(run.section.value).toMatchObject({ task: run.expect.name, master: 'Krystilia' });
    for (const run of runs.filter((each) => each.label !== 'krystilia')) expect(run.section.value.master, run.label).toBeNull();

    // What the table asks to vary. A run that picks a monster carries it, …
    expect(labelled('monster').map((run) => [run.expect.name, run.monster])).toEqual([
      ['Lizardmen', 'Lizardman shaman'],
      ['Gryphons', 'Dire gryphon'],
      ['Gryphons', 'Shellbane gryphon'],
      ['Vampyres', 'Vyrewatch'],
      ['Vampyres', 'Vyrewatch Sentinel'],
      ['Lizards', 'Desert Lizard'],
    ]);
    for (const run of runs.filter((each) => each.label !== 'monster')) expect(run.monster, run.label).toBeNull();
    // … a run for a place its location, …
    expect(labelled('place').map((run) => [run.expect.name, run.section.value.location])).toEqual([['Wyrms', 'Karuulm Slayer Dungeon']]);
    for (const run of runs.filter((each) => each.label !== 'place')) expect(run.section.value.location, run.label).toBeNull();
    // … a run for an exemption the diaries that meet it, and every other run diaries of which none is done, …
    const done = { 'Kourend & Kebos': { easy: true, medium: true, hard: true, elite: true } };
    expect(labelled('exempt').map((run) => [run.expect.name, run.diaries])).toEqual([['Drakes', done], ['Hydras', done], ['Wyrms', done]]);
    for (const run of runs.filter((each) => each.label !== 'exempt')) {
      expect(run.diaries, run.label).toEqual({ 'Kourend & Kebos': { easy: false, medium: false, hard: false, elite: false } });
    }
    // … and a run for an entry that waits for a quest that quest, left open.
    expect(labelled('openQuest').map((run) => [run.expect.name, run.openQuests])).toEqual([['Sourhogs', ['A Porcine of Interest']]]);
    for (const run of runs.filter((each) => each.label !== 'openQuest')) expect(run.openQuests, run.label).toEqual([]);

    // The last run: a boss name left beside another task. The task is what must be shown.
    expect(runs.at(-1)).toMatchObject({
      label: 'leftOverBoss',
      section: { source: 'exporter', value: { task: 'Blue Dragons', bossName: 'Vorkath' } },
      expect: { name: 'Blue Dragons', state: 'task' },
    });
  });

  it('takes the lists of names, the boss-task names and the categories of Krystilia from the saved data and the tables', () => {
    const input = runInput();

    expect(Object.keys(input)).toEqual(['runeliteNames', 'exporterNames', 'bossTaskNames', 'krystiliaCategories', 'monsterRows', 'table']);
    expect(input.runeliteNames).toHaveLength(152);
    expect(input.exporterNames).toHaveLength(131);
    // Three rows of the boss table carry "Dagannoth Kings" and two "Venenatis": each once.
    expect(input.bossTaskNames).toHaveLength(36);
    expect(input.bossTaskNames.filter((name) => name === 'Dagannoth Kings')).toHaveLength(1);
    expect(input.krystiliaCategories).toEqual(['Abyssal Demons', 'Bears', 'Ghosts', 'Greater Demons', 'Lava Dragons', 'Revenants', 'Skeletons']);
    expect(input.table).toBe(fx.tables().slayerRequiredItems);

    // A table without rows asks for no extra run, and for no diary.
    const bare = slayerRuns({ runeliteNames: ['Trolls'], exporterNames: [], bossTaskNames: [], krystiliaCategories: [], monsterRows: [], table: { rows: [] } });
    expect(bare.map((run) => run.label)).toEqual(['runelite', 'leftOverBoss']);
    expect(bare[0].diaries).toEqual({});
  });
});

describe('dry run: the Slayer pass', () => {
  let dir = null;

  afterEach(async () => {
    vi.restoreAllMocks();
    if (dir !== null) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  // A dataset cache seeded from the fixtures, in a temp folder.
  async function seeded(raw = slayerRaw(), at = Date.now()) {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-dry-run-test-'));
    await writeDatasetCache(dir, await datasetValues(raw, { slices: true }), at);
    return dir;
  }

  it('dry run: every run has an account of its own', async () => {
    // Two runs in a row: a task the exporter wrote, then another from the RuneLite config.
    const runs = [runOf('category', 'Banshees'), runOf('runelite', 'Trolls')];

    const { stats, problems } = await measureSlayerPass({ cache: await seeded(), tables: fx.tables(), bankName: 'mid', runs });

    // The view of the second run shows the second task: Trolls has tables of its own (T1),
    // Banshees the general ones and no boss (T3).
    expect(problems).toEqual([]);
    expect(stats.runs).toBe(2);
    expect(stats.wrongName).toBe(0);
    expect(stats.tiers).toEqual({ boss: 0, T1: 1, T2: 0, T3: 1, T4: 0, none: 0 });

    // One account for both would show the first task twice: the account model keeps a fresh
    // section of the exporter when the RuneLite config brings another.
    const first = syntheticAccount('mid', fx.FIXTURE_NOW, fedBy(runs[0]));
    const second = syntheticAccount('mid', fx.FIXTURE_NOW, fedBy(runs[1]));
    expect(sectionValue(first, 'slayer').task).toBe('Banshees');
    expect(sectionValue(second, 'slayer').task).toBe('Trolls');
    expect(second.sections.slayer.source).toBe('runelite');
    expect(second.revision).toBe(1);
    const stacked = applyPartial(first, testAccount('mid', fx.FIXTURE_NOW, fedBy(runs[1])), fx.FIXTURE_NOW).account;
    expect(sectionValue(stacked, 'slayer').task).toBe('Banshees');
  });

  it('runs the view, every setup in both modes, the self check and the check of required items for each run', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const runs = [
      runOf('category', 'Blue Dragons'), // T2: the general tables, and Vorkath as a choice
      runOf('exporter', 'Boss'), // a boss task without its boss: no activity
      runOf('runelite', 'Vorkath'),
      runOf('bossForm', 'Vorkath'),
      runOf('runelite', 'Kurask'), // T1, with a weapon row
      runOf('monster', 'Lizardmen'), // the Lizardman shaman picked: the Shayzien set counts
      runOf('exempt', 'Hydras'),
      runOf('runelite', 'Aviansies'), // its category is none of the fixture rows: a task without data
    ];

    const { stats, problems } = await measureSlayerPass({ cache: await seeded(), tables: fx.tables(), bankName: 'mid', runs });

    expect(problems).toEqual([]);
    expect(Object.keys(stats)).toEqual([
      'runs', 'tiers', 'wrongName', 'wrongShown', 'setups', 'bossFormsDiffer', 'violations', 'required', 'noActivity', 'sharedAttribute',
      'attributesFromBucket', 'requests', 'ms',
    ]);
    expect(stats.runs).toBe(8);
    // "Boss" without a boss counts as the boss task it is, with the two forms of Vorkath. Blue
    // Dragons and Hydras each offer a boss the fixtures hold a page of (T2); Lizardmen offers
    // none here (T3), Kurask has tables of its own (T1).
    expect(stats.tiers).toEqual({ boss: 3, T1: 1, T2: 2, T3: 1, T4: 1, none: 0 });
    expect(stats).toMatchObject({ wrongName: 0, wrongShown: 0, bossFormsDiffer: 0, violations: 0, noActivity: 0, requests: 0 });
    // Every setup with a result was built on task, and none threw.
    expect(stats.setups.built).toBeGreaterThan(0);
    expect(stats.setups).toMatchObject({ offTask: 0, threw: 0 });
    // Rows of the table applied (dragonfire, the leaf-bladed weapons, the Shayzien set), some
    // were reported missing, and each as the table asks.
    expect(stats.required.applied).toBeGreaterThan(0);
    expect(stats.required.missing).toBeGreaterThan(0);
    expect(stats.required.notReported).toBe(0);
    // Of the runs for a category, Blue Dragons: every monster of it is a dragon.
    expect(stats.sharedAttribute).toBe(1);
    // The fixture monster rows carry their attributes, as a bucket answer with the field does.
    expect(stats.attributesFromBucket).toBe(1);
    // Every time was taken. How long each was is the machine's business, not this test's.
    expect(Object.keys(stats.ms)).toEqual(['slowestView', 'slowestSetup', 'kill']);
    for (const value of Object.values(stats.ms)) expect(value).toBeGreaterThan(0);

    // The verdict names the task without data and, on any machine, nothing else that was counted.
    const verdict = dryRunVerdict({ ...clean(), slayer: stats });
    expect(verdict.filter((line) => !/ took /.test(line))).toEqual(['the Slayer pass: 1 run has a task without data (T4)']);
    for (const line of dryRunReport({ ...clean(), slayer: stats })) expect(line).toMatch(LINE);
  });

  it('builds the setups of a run that picked a monster with that monster', async () => {
    // The row of the Shayzien set is limited to the Lizardman shaman. The edge bank holds three
    // of the five pieces: with the monster picked the row is reported as missing, without it
    // the row waits and nothing is missing.
    const picked = await measureSlayerPass({ cache: await seeded(), tables: fx.tables(), bankName: 'edge', runs: [runOf('monster', 'Lizardmen')] });
    const plain = await measureSlayerPass({ cache: dir, tables: fx.tables(), bankName: 'edge', runs: [runOf('category', 'Lizardmen')] });

    expect(picked.problems).toEqual([]);
    expect(plain.problems).toEqual([]);
    expect(picked.stats.setups.built).toBe(plain.stats.setups.built);
    expect(picked.stats.required.applied).toBe(plain.stats.required.applied);
    expect(picked.stats.required.missing).toBe(picked.stats.required.applied);
    expect(plain.stats.required.missing).toBe(0);
  });

  it('counts a boss task that the two forms show differently', async () => {
    // Made to disagree: under the name of Vorkath, a run from the RuneLite config that is fed Zulrah.
    const mislabelled = { ...runOf('runelite', 'Zulrah'), expect: { name: 'Vorkath', state: 'task' } };

    const { stats, problems } = await measureSlayerPass({ cache: await seeded(), tables: fx.tables(), bankName: 'mid', runs: [mislabelled, runOf('bossForm', 'Vorkath')] });

    expect(stats.bossFormsDiffer).toBe(1);
    expect(stats.wrongName).toBe(1);
    expect(problems).toContain('runelite "Vorkath": the view shows the state "task" and the name "Zulrah"');
    expect(problems.some((line) => line.startsWith('boss task "vorkath": the two forms show ') && line.includes('boss:zulrah') && line.includes('boss:vorkath'))).toBe(true);
    // A boss task with one form alone has nothing to differ from.
    const alone = await measureSlayerPass({ cache: dir, tables: fx.tables(), bankName: 'mid', runs: [runOf('bossForm', 'Vorkath')] });
    expect(alone.stats.bossFormsDiffer).toBe(0);
  });

  it('counts a category without a setup, a setup that threw and a request', async () => {
    // Without the wiki's general Slayer tables a task without tables of its own has no setup.
    const bare = await measureSlayerPass({ cache: await seeded(goldenRaw()), tables: fx.tables(), bankName: 'mid', runs: [runOf('category', 'Banshees'), runOf('runelite', 'Trolls')] });
    expect(bare.stats.noActivity).toBe(1);
    expect(bare.stats.setups.built).toBeGreaterThan(0);
    expect(bare.problems).toEqual([
      'category "Banshees": the category has no activity, or an activity without a setup',
      // The task a kill is measured on has no setup here either.
      'a kill: the account after the kill did not reach the view and the setup',
    ]);
    await rm(dir, { recursive: true, force: true });

    // A boss whose row of the boss table cannot be read: its task has a view, and its setup throws.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const tables = fx.tables();
    const rows = tables.bossKeys.rows.map((row) => (row.key !== 'vorkath' ? row : Object.defineProperty({ ...row }, 'strategyPage', {
      enumerable: true,
      get() {
        throw new Error('planted fault');
      },
    })));
    const faulty = await measureSlayerPass({ cache: await seeded(), tables: { ...tables, bossKeys: { ...tables.bossKeys, rows } }, bankName: 'mid', runs: [runOf('runelite', 'Vorkath')] });
    expect(faulty.stats.setups.built).toBe(0);
    expect(faulty.stats.setups.threw).toBeGreaterThan(0);
    expect(faulty.problems.some((line) => /^runelite "Vorkath": boss:vorkath as shown bank: threw: vorkath: the row could not be built: /.test(line))).toBe(true);
    expect(dryRunVerdict({ ...clean(), slayer: faulty.stats }).some((line) => /^the Slayer pass: \d+ calls? into the engines threw$/.test(line))).toBe(true);
    await rm(dir, { recursive: true, force: true });

    // Prices that are a day old: the registry asks for new ones, and the pass counts it.
    const stale = await measureSlayerPass({ cache: await seeded(slayerRaw(), Date.now() - 24 * 60 * 60 * 1000 - 1000), tables: fx.tables(), bankName: 'mid', runs: [runOf('runelite', 'Trolls')] });
    expect(stale.stats.requests).toBeGreaterThan(0);
    expect(dryRunVerdict({ ...clean(), slayer: stale.stats }).some((line) => /^the Slayer pass: \d+ requests? (was|were) attempted$/.test(line))).toBe(true);
  });

  it('says so when a kill could not be measured, and the verdict fails on it', async () => {
    // Without the wiki's general Slayer tables a Blue dragons task has no setup to ask for again.
    const { stats, problems } = await measureSlayerPass({ cache: await seeded(goldenRaw()), tables: fx.tables(), bankName: 'mid', runs: [] });

    expect(stats.runs).toBe(0);
    expect(stats.ms.kill).toBeNull();
    expect(problems).toEqual(['a kill: the account after the kill did not reach the view and the setup']);
    expect(dryRunVerdict({ ...clean(), slayer: stats })).toContain('the Slayer pass: a kill was not measured');
  });
});

// The check of required items, on made-up views: each is sound first and then wrong in one
// place. The table and the classes are the shipped ones, the item data the fixture slices; the
// bank is made up for each case.
describe('dry run: the check of required items', () => {
  const VARIANT = 'Made up#g0';
  // moreMonsters: monster rows made by hand, for a monster the fixture rows do not hold.
  const dataWith = (moreMonsters = []) => requiredCheckData(fx.tables(), {
    equipment: fx.equipment(),
    aliases: fx.aliases(),
    'item-index': { rows: fx.itemRows() },
    monsters: { rows: [...fx.monsterRows(), ...moreMonsters] },
  });
  // One `data` for the cases that need no more: the check keeps its lookups per object.
  const shared = dataWith();
  const data = () => shared;

  // The id of an equipment row by its name (and version), and of an item by its name.
  const gear = (name, version) => fx.equipment().find((row) => row.name === name && (version === undefined || row.version === version)).id;
  const item = (name) => fx.itemRows().find((row) => row.name === name).ids[0];
  // "Test Main" holding one of each id, with the sections a case gives it besides.
  const holding = (ids, more = {}) => fx.accountWith({ bank: ids.map((id) => ({ id, qty: 1 })), ...more });
  const NO_DIARY = { 'Kourend & Kebos': { easy: false, medium: false, hard: false, elite: false } };

  // A slot of bank mode that holds an id, with its primary reason.
  const slot = (ownedId, code = 'WIKI_TOP') => ({ pick: { ownedId }, reason: { code } });
  const locked = (ownedId) => slot(ownedId, 'REQUIRED');
  const empty = () => ({ pick: null, reason: { code: 'KEEP_EMPTY' } });
  const missing = (against, anyOf, more = {}) => reason('MISSING_REQUIRED', { against, anyOf, strength: 'required', ...more });
  const noted = (against, anyOf, more = {}) => reason('REQUIRED_NOTE', { against, anyOf, strength: 'required', conditional: false, ...more });
  // A line of "Required for this task".
  const line = (rowId, status, reasons = [], id = null) => ({ rowId, against: 'x', ref: id === null ? null : { wikiName: 'x', kind: 'item', id, image: null }, text: null, have: null, status, conditional: false, reasons });

  // A SetupView as the engines hand one out, cut to what the check reads. label: what the
  // variant is called; source: 'wikiGeneric' for a table of the wiki's general Slayer setup.
  function view(activity, { label = 'Melee', source = 'wikiGeneric', kind = 'table', mode = 'bank', onTask = true, slots = {}, blockers = [], notes = [], required = [] } = {}) {
    return {
      accountId: 'rsn:test main',
      activity: { pages: [], ...activity },
      mode,
      variants: [{ id: VARIANT, kind, label, tabLabel: label, style: null, source }],
      chosen: { variantId: VARIANT, by: 'default' },
      result: { activityId: activity.id, variantId: VARIANT, mode, context: { onTask, taskName: activity.title, bankKnown: true, bankAt: 1, bankSource: 'exporter' }, slots, blockers, notes, required },
    };
  }
  const task = (category) => ({ id: `slayer:${category.toLowerCase()}`, kind: 'slayerTask', title: category });
  const check = (made, account, run = null) => requiredProblems({ view: made, run, account, data: data() });

  const HELMETS = ['Slayer helmet (i)', 'Slayer helmet', 'Earmuffs'];
  const LEAF_BLADED = ['Leaf-bladed battleaxe', 'Leaf-bladed sword', 'Leaf-bladed spear'];
  const BROAD = ['Amethyst broad bolts', 'Broad bolts', 'Broad arrows'];
  const DRAGONFIRE = ['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield'];
  const POTIONS = { immunity: ['dragonfire immunity'], withShield: ['an antifire potion'] };

  it('dry run: a boss that is only fought on a Slayer task has its setups for one, without a switch, and any other boss has none', () => {
    const only = { hard: [{ t: 'all', of: [{ t: 'skill' }, { t: 'slayerTask', task: 'Kraken' }] }] };
    const made = ({ onTask = true, taskSwitch = false, notes = [reason('TASK_ONLY')] } = {}) => ({ ...view({ id: 'boss:kraken', title: 'Kraken' }, { onTask, notes }), taskSwitch });
    expect(taskOnlyProblems(made(), only)).toEqual([]);
    expect(taskOnlyProblems(made({ onTask: false }), only)).toEqual(['the setup is not for a task']);
    expect(taskOnlyProblems(made({ taskSwitch: true }), only)).toEqual(['the on-task switch is offered']);
    expect(taskOnlyProblems(made({ notes: [] }), only)).toEqual(['0 notes say that the boss is only fought on a task']);
    expect(taskOnlyProblems(made({ notes: [reason('TASK_ONLY'), reason('TASK_ONLY')] }), only)).toEqual(['2 notes say that the boss is only fought on a task']);
    // Without that requirement, also where a task is one way of two.
    for (const entry of [{ hard: [] }, { hard: [{ t: 'any', of: [{ t: 'skill' }, { t: 'slayerTask', task: 'Kraken' }] }] }, {}]) {
      expect(taskOnlyProblems(made({ onTask: false, taskSwitch: true, notes: [] }), entry)).toEqual([]);
      expect(taskOnlyProblems(made(), entry)).toEqual(['a note says that the boss is only fought on a task, and its entry does not']);
    }
    // A setup that was not built has nothing to judge.
    expect(taskOnlyProblems({ ...made(), result: null }, only)).toEqual([]);
  });

  it('dry run: the check of required items judges each kind of row', () => {
    // A worn row: Banshees ask for a Slayer helmet or Earmuffs on the head.
    const earmuffs = holding([gear('Earmuffs'), gear('Rune full helm')]);
    expect(check(view(task('Banshees'), { slots: { head: locked(gear('Earmuffs')) } }), earmuffs)).toEqual([]);
    expect(check(view(task('Banshees'), { slots: { head: locked(gear('Rune full helm')) } }), earmuffs)).toEqual([
      'row 1: the head slot does not hold an item of the row as required',
    ]);
    expect(check(view(task('Banshees'), { slots: { head: slot(gear('Earmuffs')) } }), earmuffs)).toEqual([
      'row 1: the head slot does not hold an item of the row as required',
    ]);
    // Nothing of the row in the bank: the blocker, and the head is the wiki's.
    const bare = holding([gear('Rune full helm')]);
    const reported = { blockers: [missing('Banshees', HELMETS)] };
    expect(check(view(task('Banshees'), { slots: { head: slot(gear('Rune full helm')) }, ...reported }), bare)).toEqual([]);
    expect(check(view(task('Banshees'), { slots: { head: slot(gear('Rune full helm')) } }), bare)).toEqual(['row 1: nothing of it counts, and no blocker says so']);
    expect(check(view(task('Banshees'), { slots: { head: locked(gear('Earmuffs')) }, ...reported }), earmuffs)).toEqual([
      'row 1: it is reported as missing, and the bank holds what it asks for',
    ]);
    // A Slayer helmet of the row goes before the plain item, and the imbued one before the other,
    // on and off a task.
    const [imbued, uncharged] = [gear('Slayer helmet (i)', ''), gear('Slayer helmet')];
    for (const onTask of [true, false]) {
      const worn = (id) => view(task('Banshees'), { onTask, slots: { head: locked(id) } });
      expect(check(worn(uncharged), holding([uncharged, gear('Earmuffs')]))).toEqual([]);
      expect(check(worn(gear('Earmuffs')), holding([uncharged, gear('Earmuffs')]))).toEqual(['row 1: a Slayer helmet is in the bank, and the head slot holds a plain item of the row']);
      expect(check(worn(imbued), holding([uncharged, imbued]))).toEqual([]);
      expect(check(worn(uncharged), holding([uncharged, imbued]))).toEqual(['row 1: an imbued Slayer helmet is in the bank, and the head slot holds one that is not']);
    }
    // A recoloured Slayer helmet is a Slayer helmet (i): the alias file sends it there.
    const recoloured = Number(Object.entries(fx.aliases()).find(([, base]) => base === gear('Slayer helmet (i)', ''))[0]);
    expect(check(view(task('Banshees'), { slots: { head: locked(recoloured) } }), holding([recoloured]))).toEqual([]);
    // Where nothing is picked, the note says what the slot would.
    const recommended = { mode: 'recommended', slots: {} };
    expect(check(view(task('Banshees'), { ...recommended, notes: [noted('Banshees', HELMETS)] }), earmuffs)).toEqual([]);
    expect(check(view(task('Banshees'), recommended), earmuffs)).toEqual(['row 1: nothing is picked, and no note says what the row asks for']);
    expect(check(view(task('Banshees'), { kind: 'example', slots: {} }), earmuffs)).toEqual(['row 1: nothing is picked, and no note says what the row asks for']);

    // A row that is not required leaves a table of the wiki's own its order, and says so in a
    // note when the wiki's pick is another item. A general table knows nothing of the task.
    const shellbane = { id: 'boss:shellbane-gryphon', kind: 'boss', title: 'Shellbane Gryphon' };
    const capes = holding([gear('Tortugan shield'), gear('Infernal cape', 'Normal')]);
    const tortugan = noted('Shellbane gryphon', ['Tortugan shield'], { strength: 'strong' });
    expect(check(view(shellbane, { source: 'wiki', slots: { cape: slot(gear('Infernal cape', 'Normal')) }, notes: [tortugan] }), capes)).toEqual([]);
    expect(check(view(shellbane, { source: 'wiki', slots: { cape: slot(gear('Tortugan shield')) } }), capes)).toEqual([]);
    expect(check(view(shellbane, { source: 'wiki', slots: { cape: slot(gear('Infernal cape', 'Normal')) } }), capes)).toEqual([
      'row 17: the cape slot holds another item, and no note names the row',
    ]);
    expect(check(view(shellbane, { source: 'wikiGeneric', slots: { cape: slot(gear('Infernal cape', 'Normal')) }, notes: [tortugan] }), capes)).toEqual([
      'row 17: the cape slot does not hold an item of the row as required',
    ]);

    // A row whose exemption is met: with the elite Kourend & Kebos diary the boots are not asked for.
    const exempt = holding([gear('Boots of stone'), gear('Dragon boots')], { diaries: { 'Kourend & Kebos': { easy: true, medium: true, hard: true, elite: true } } });
    expect(check(view(task('Hydras'), { slots: { feet: slot(gear('Dragon boots')) } }), exempt)).toEqual([]);
    expect(check(view(task('Hydras'), { slots: { feet: locked(gear('Boots of stone')) } }), exempt)).toEqual([
      'row 13: the account is exempt, and a slot is locked for the row',
    ]);
    expect(check(view(task('Hydras'), { slots: { feet: slot(gear('Dragon boots')) }, blockers: [missing('the heat of the Karuulm Slayer Dungeon', ['Boots of Brimstone', 'Granite boots', 'Boots of stone'])] }), exempt)).toEqual([
      'row 13: the account is exempt, and a sentence names the row',
    ]);
    // Diaries that are not done, and diaries that were never synced, exempt no one.
    for (const more of [{ diaries: NO_DIARY }, {}]) {
      expect(check(view(task('Hydras'), { slots: { feet: slot(gear('Dragon boots')) } }), holding([gear('Boots of stone'), gear('Dragon boots')], more))).toEqual([
        'row 13: the feet slot does not hold an item of the row as required',
      ]);
    }

    // A conditional row: the Ice cooler is for the Desert Lizard, which no one picked.
    const noCooler = holding([gear('Rune full helm')]);
    const cooler = missing('Desert Lizard', ['Ice cooler']);
    expect(check(view(task('Lizards'), { required: [line(21, 'missing')] }), noCooler)).toEqual([]);
    expect(check(view(task('Lizards'), { required: [line(21, 'missing')], blockers: [cooler] }), noCooler)).toEqual([
      'row 21: it is not known to count here, and it is reported as missing',
    ]);
    // With the monster picked the row counts, and what is missing must be said.
    const picked = { monster: 'Desert Lizard' };
    expect(check(view(task('Lizards'), { required: [line(21, 'missing')], blockers: [cooler] }), noCooler, picked)).toEqual([]);
    expect(check(view(task('Lizards'), { required: [line(21, 'missing')] }), noCooler, picked)).toEqual(['row 21: nothing of it counts, and no blocker says so']);
    // A monster of another task is no monster of this one.
    expect(check(view(task('Lizards'), { required: [line(21, 'missing')], blockers: [cooler] }), noCooler, { monster: 'Vorkath' })).toEqual([
      'row 21: it is not known to count here, and it is reported as missing',
    ]);
    // A place: the boots count for a Wyrms task in the Karuulm Slayer Dungeon, and for no other.
    const wyrms = (location) => holding([gear('Boots of stone')], { diaries: NO_DIARY, slayer: { ...runOf('place', 'Wyrms').section.value, location } });
    expect(check(view(task('Wyrms'), { slots: { feet: locked(gear('Boots of stone')) } }), wyrms('Karuulm Slayer Dungeon'))).toEqual([]);
    expect(check(view(task('Wyrms'), { slots: { feet: locked(gear('Boots of stone')) } }), wyrms(null))).toEqual([
      'row 14: it is not known to count here, and a slot is locked for it',
    ]);
    // The place of the account's own task says nothing of a setup for another task.
    const assumed = view(task('Wyrms'), { slots: { feet: slot(gear('Dragon boots')) } });
    assumed.result.context.ownTask = false;
    expect(check(assumed, wyrms('Karuulm Slayer Dungeon'))).toEqual([]);

    // An entry that counts only after a quest: a Slayer helmet against Sourhogs.
    const helmet = gear('Slayer helmet (i)', '');
    const sourhogs = (state) => holding([helmet], { quests: { 'A Porcine of Interest': state } });
    const goggles = missing('Sourhogs', ['Slayer helmet (i)', 'Slayer helmet', 'Reinforced goggles'], { held: true });
    expect(check(view(task('Sourhogs'), { slots: { head: empty() }, blockers: [goggles] }), sourhogs('NOT_STARTED'))).toEqual([]);
    expect(check(view(task('Sourhogs'), { slots: { head: locked(helmet) } }), sourhogs('NOT_STARTED'))).toEqual([
      'row 6: nothing of it counts, and no blocker says so',
      'row 6: nothing of it counts, and the head slot is locked for it',
    ]);
    expect(check(view(task('Sourhogs'), { slots: { head: locked(helmet) } }), sourhogs('FINISHED'))).toEqual([]);
    // A quest the account says nothing of is not a finished quest.
    expect(check(view(task('Sourhogs'), { slots: { head: locked(helmet) } }), holding([helmet]))).toHaveLength(2);

    // A named version: the Bug lantern counts only lit.
    const lantern = missing('Harpie Bug Swarms', ['Bug lantern (Lit)']);
    expect(check(view(task('Harpie Bug Swarms'), { slots: { shield: locked(gear('Bug lantern', 'Lit')) } }), holding([gear('Bug lantern', 'Lit')]))).toEqual([]);
    expect(check(view(task('Harpie Bug Swarms'), { slots: { shield: empty() }, blockers: [lantern] }), holding([gear('Bug lantern', 'Unlit')]))).toEqual([]);
    expect(check(view(task('Harpie Bug Swarms'), { slots: { shield: locked(gear('Bug lantern', 'Unlit')) } }), holding([gear('Bug lantern', 'Unlit')]))).toEqual([
      'row 15: nothing of it counts, and no blocker says so',
      'row 15: nothing of it counts, and the shield slot is locked for it',
    ]);

    // A weapon row, melee: only a leaf-bladed weapon harms a Turoth.
    const whip = gear('Abyssal whip');
    const sword = holding([gear('Leaf-bladed sword'), whip]);
    expect(check(view(task('Turoth'), { slots: { weapon: locked(gear('Leaf-bladed sword')) } }), sword)).toEqual([]);
    expect(check(view(task('Turoth'), { slots: { weapon: slot(whip) } }), sword)).toEqual(['row 18: a weapon of the row is in the bank, and the weapon is another']);
    expect(check(view(task('Turoth'), { slots: { weapon: slot(whip) }, blockers: [missing('Turoth', LEAF_BLADED)] }), holding([whip]))).toEqual([]);
    expect(check(view(task('Turoth'), { slots: { weapon: slot(whip) } }), holding([whip]))).toEqual(['row 18: nothing of it counts, and no blocker says so']);

    // Ranged: a bow or a crossbow with broad ammunition that it fires.
    const crossbow = gear('Rune crossbow');
    const bolts = holding([crossbow, gear('Broad bolts'), gear('Ruby bolts (e)'), gear('Toxic blowpipe', 'Charged')]);
    const ranged = { label: 'Ranged' };
    expect(check(view(task('Turoth'), { ...ranged, slots: { weapon: slot(crossbow, 'FILL_STAT'), ammo: locked(gear('Broad bolts')) } }), bolts)).toEqual([]);
    expect(check(view(task('Turoth'), { ...ranged, slots: { weapon: slot(crossbow, 'FILL_STAT'), ammo: slot(gear('Ruby bolts (e)')) } }), bolts)).toEqual([
      'row 18: the ammunition is none of the row',
    ]);
    expect(check(view(task('Turoth'), { ...ranged, slots: { weapon: slot(gear('Toxic blowpipe', 'Charged')), ammo: locked(gear('Broad bolts')) } }), bolts)).toEqual([
      "row 18: the weapon is of none of the row's categories",
    ]);
    // Broad arrows and a crossbow alone: nothing of the row can be fired.
    const arrows = holding([crossbow, gear('Broad arrows')]);
    const broad = missing('Turoth', BROAD, { held: true });
    expect(check(view(task('Turoth'), { ...ranged, slots: { weapon: slot(crossbow, 'FILL_STAT'), ammo: empty() }, blockers: [broad] }), arrows)).toEqual([]);
    expect(check(view(task('Turoth'), { ...ranged, slots: { weapon: slot(crossbow, 'FILL_STAT'), ammo: locked(gear('Broad arrows')) } }), arrows)).toEqual([
      'row 18: nothing of it counts, and no blocker says so',
    ]);
    // A row for every class asks its weapons of every table, whatever the table is called. The
    // fixture rows hold no Vyrewatch, so the monster row of the Sentinel is made by hand.
    const flail = holding([gear('Blisterwood flail'), whip]);
    const sentinel = { id: 'monster:vyrewatch-sentinel', kind: 'monster', title: 'Vyrewatch Sentinel' };
    const withSentinel = dataWith([{ page: 'Vyrewatch Sentinel', sub: 'Vyrewatch Sentinel', name: 'Vyrewatch Sentinel', categories: ['Vampyres'] }]);
    const atSentinel = (weapon) => requiredProblems({ view: view(sentinel, { label: 'Setup', source: 'wiki', slots: { weapon: slot(weapon) } }), account: flail, data: withSentinel });
    expect(atSentinel(gear('Blisterwood flail'))).toEqual([]);
    expect(atSentinel(whip)).toEqual(['row 19: a weapon of the row is in the bank, and the weapon is another']);
    // On the task itself the row waits until one of its monsters is picked.
    const vampyres = (run) => requiredProblems({ view: view(task('Vampyres'), { slots: { weapon: slot(whip) } }), run, account: flail, data: withSentinel });
    expect(vampyres(null)).toEqual([]);
    expect(vampyres({ monster: 'Vyrewatch Sentinel' })).toEqual(['row 19: a weapon of the row is in the bank, and the weapon is another']);

    // The row with two ways: a shield or a potion against dragonfire.
    const shield = gear('Anti-dragon shield');
    const antifire = item('Extended antifire(4)');
    const immunity = item('Extended super antifire(4)');
    const note = noted('dragonfire', DRAGONFIRE, { strength: 'recommended', ...POTIONS });
    const needsShield = reason('INV_NEEDS_SHIELD', { chosen: 'Extended antifire' });
    const both = holding([shield, antifire, gear('Dragon defender', 'Normal')]);
    const dragons = task('Blue Dragons');
    expect(check(view(dragons, { slots: { shield: locked(shield) }, required: [line(28, 'owned', [note], antifire)] }), both)).toEqual([]);
    expect(check(view(dragons, { slots: { shield: locked(shield) }, required: [line(28, 'owned', [note, needsShield], antifire)] }), both)).toEqual([
      'row 28: a shield of the row is in the bank, and a line says that a potion needs one',
    ]);
    expect(check(view(dragons, { slots: { shield: slot(gear('Dragon defender', 'Normal')) }, required: [line(28, 'owned', [note], antifire)] }), both)).toEqual([
      'row 28: a shield of the row is in the bank, and the shield slot does not hold one as required',
    ]);
    // A potion alone needs a shield, and the line must say so; a potion of immunity needs none.
    expect(check(view(dragons, { slots: { shield: empty() }, required: [line(28, 'owned', [note, needsShield], antifire)] }), holding([antifire]))).toEqual([]);
    expect(check(view(dragons, { slots: { shield: empty() }, required: [line(28, 'owned', [note], antifire)] }), holding([antifire]))).toEqual([
      'row 28: a potion that needs a shield is all the bank holds, and no line says so',
    ]);
    expect(check(view(dragons, { slots: { shield: slot(gear('Dragon defender', 'Normal')) }, required: [line(28, 'owned', [note], immunity)] }), holding([immunity, shield, gear('Dragon defender', 'Normal')]))).toEqual([]);
    expect(check(view(dragons, { slots: { shield: slot(gear('Dragon defender', 'Normal')) } }), holding([immunity, gear('Dragon defender', 'Normal')]))).toEqual([
      'row 28: a potion of immunity is in the bank, and no line shows one',
    ]);
    // Neither: one warning that names both ways.
    const neither = reason('MISSING_REQUIRED', { against: 'dragonfire', anyOf: DRAGONFIRE, strength: 'recommended', ...POTIONS });
    expect(check(view(dragons, { slots: { shield: empty() }, blockers: [neither] }), holding([whip]))).toEqual([]);
    expect(check(view(dragons, { slots: { shield: empty() } }), holding([whip]))).toEqual(['row 28: nothing of it counts, and no blocker says so']);
    // The row reaches a boss through the category of its monsters.
    const vorkath = { id: 'boss:vorkath', kind: 'boss', title: 'Vorkath' };
    expect(check(view(vorkath, { source: 'wiki', slots: { shield: empty() } }), holding([whip]))).toEqual(['row 28: nothing of it counts, and no blocker says so']);

    // Something to carry: Rockslugs need a Bag of salt.
    const salt = missing('Rockslugs', ['Bag of salt']);
    expect(check(view(task('Rockslugs'), { required: [line(20, 'owned')] }), holding([item('Bag of salt')]))).toEqual([]);
    expect(check(view(task('Rockslugs'), { required: [line(20, 'missing')], blockers: [salt] }), holding([whip]))).toEqual([]);
    expect(check(view(task('Rockslugs'), { required: [line(20, 'missing')] }), holding([whip]))).toEqual(['row 20: nothing of it counts, and no blocker says so']);
    expect(check(view(task('Rockslugs'), { required: [line(20, 'missing')], blockers: [salt] }), holding([item('Bag of salt')]))).toEqual([
      'row 20: it is reported as missing, and the bank holds what it asks for',
      'row 20: it has no one line that says "owned"',
    ]);
    // The empty sprayer is no Fungicide spray.
    const spray = missing('Mutated Zygomites', ['Fungicide spray']);
    expect(check(view(task('Mutated Zygomites'), { required: [line(22, 'missing')], blockers: [spray] }), holding([item('Fungicide spray 0')]))).toEqual([]);
    expect(check(view(task('Mutated Zygomites'), { required: [line(22, 'owned')] }), holding([item('Fungicide spray 7')]))).toEqual([]);
    // A reminder names no item: one line, and never a status or a blocker. The rope beside it
    // is an item like any other.
    const rope = reason('MISSING_REQUIRED', { against: 'Cave Bugs', anyOf: ['Rope'], strength: 'recommended' });
    expect(check(view(task('Cave Bugs'), { required: [line(29, null), line(30, 'missing')], blockers: [rope] }), holding([whip]))).toEqual([]);
    expect(check(view(task('Cave Bugs'), { required: [line(29, 'missing'), line(30, 'missing')], blockers: [rope] }), holding([whip]))).toEqual([
      'row 29: a reminder has one line, without a status',
    ]);
    // A row reaches a boss through its boss task too: the Grotesque Guardians need a rock hammer.
    const guardians = { id: 'boss:grotesque-guardians', kind: 'boss', title: 'Grotesque Guardians' };
    expect(check(view(guardians, { source: 'wiki', required: [line(23, 'owned')] }), holding([item('Rock hammer')]))).toEqual([]);
    expect(check(view(guardians, { source: 'wiki' }), holding([item('Rock hammer')]))).toEqual(['row 23: it has no one line that says "owned"']);
  });

  it('counts the rows that apply, those reported missing and the weapon rows it could not judge', () => {
    const whip = gear('Abyssal whip');
    const turoth = (more) => requiredCheck({ view: view(task('Turoth'), more), account: holding([whip]), data: data() });

    expect(turoth({ slots: { weapon: slot(whip) }, blockers: [missing('Turoth', LEAF_BLADED)] })).toEqual({ applied: 1, missing: 1, notJudged: 0, notReported: 0, problems: [] });
    expect(turoth({ slots: { weapon: slot(whip) } })).toEqual({ applied: 1, missing: 0, notJudged: 0, notReported: 1, problems: ['row 18: nothing of it counts, and no blocker says so'] });
    // A label that names no one combat class: the row applies, and is passed.
    for (const label of ['Setup', 'Melee and Ranged', 'Arrangement']) {
      expect(turoth({ label, slots: { weapon: slot(whip) } }), label).toEqual({ applied: 1, missing: 0, notJudged: 1, notReported: 0, problems: [] });
    }
    // "Range" and "Mage" name a class as "Ranged" and "Magic" do.
    expect(turoth({ label: 'Range', slots: { weapon: slot(whip) } }).problems).toEqual(['row 18: nothing of it counts, and no blocker says so']);
    expect(turoth({ label: 'Mage (Slayer Dart)', slots: { weapon: slot(whip) } }).notJudged).toBe(0);

    // An account that is exempt has no row applied; a row that waits for its monster is applied.
    const exempt = holding([whip], { diaries: { 'Kourend & Kebos': { easy: true, medium: true, hard: true, elite: true } } });
    expect(requiredCheck({ view: view(task('Hydras'), { slots: { feet: empty() } }), account: exempt, data: data() })).toMatchObject({ applied: 0, notReported: 0 });
    expect(requiredCheck({ view: view(task('Lizards'), { required: [line(21, 'missing')] }), account: holding([whip]), data: data() })).toMatchObject({ applied: 1, missing: 0 });
    // Two rows of one task: a reminder and the rope.
    expect(requiredCheck({ view: view(task('Cave Slimes'), { required: [line(29, null), line(30, 'owned')] }), account: holding([item('Rope')]), data: data() })).toMatchObject({ applied: 2, missing: 0, notReported: 0 });

    // A task no row names, a task without data, a setup without a result and an unknown bank
    // have nothing to judge.
    const nothing = { applied: 0, missing: 0, notJudged: 0, notReported: 0, problems: [] };
    expect(requiredCheck({ view: view(task('Trolls')), account: holding([whip]), data: data() })).toEqual(nothing);
    expect(requiredCheck({ view: view({ id: 'slayer:unknown', kind: 'slayerTask', title: 'Unknown task' }), account: holding([whip]), data: data() })).toEqual(nothing);
    expect(requiredCheck({ view: { ...view(task('Banshees')), result: null }, account: holding([whip]), data: data() })).toEqual(nothing);
    const unknownBank = view(task('Banshees'));
    unknownBank.result.context.bankKnown = false;
    expect(requiredCheck({ view: unknownBank, account: fx.accountWith({}), data: data() })).toEqual(nothing);
  });

  it('dry run: the check of required items does not call requiredFor, buildRequiredIndex or the item index', () => {
    // What the check is handed: the tables and the rows of the datasets, and nothing the app built.
    const given = data();
    expect(Object.keys(given)).toEqual(['table', 'classes', 'sets', 'bossKeys', 'equipment', 'aliases', 'itemRows', 'monsterRows']);
    expect(given.table).toBe(fx.tables().slayerRequiredItems);
    expect(given.classes).toBe(fx.tables().consumableClasses);
    // The gate sets of the sets table, each as the table writes it.
    expect(Object.keys(given.sets)).toEqual(['void', 'crystal', 'dharok', 'shayzien5']);
    for (const [id, set] of Object.entries(given.sets)) expect(set, id).toBe(fx.tables().equipmentSets.sets[id]);
    for (const value of Object.values(given)) expect(value instanceof Map || typeof value === 'function').toBe(false);

    for (const spy of [requiredFor, buildRequiredIndex, buildWikiItemIndex, buildItemIndex]) vi.mocked(spy).mockClear();
    // One setup per kind of row: worn, set, weapon (by its ammunition), two ways, to carry.
    const pieces = fx.tables().equipmentSets.sets.shayzien5.pieces;
    const shayzien = { id: 'monster:lizardman-shaman', kind: 'monster', title: 'Lizardman shaman' };
    const cases = [
      [view(task('Banshees'), { slots: { head: locked(gear('Earmuffs')) } }), [gear('Earmuffs')]],
      [view(shayzien, { slots: Object.fromEntries(pieces.map((piece) => [piece.slot, locked(gear(piece.anyOf[0]))])) }), pieces.map((piece) => gear(piece.anyOf[0]))],
      [view(task('Kurask'), { label: 'Range', source: 'wiki', slots: { weapon: slot(gear('Rune crossbow')), ammo: locked(gear('Broad bolts')) } }), [gear('Rune crossbow'), gear('Broad bolts')]],
      [view(task('Blue Dragons'), { slots: { shield: locked(gear('Anti-dragon shield')) } }), [gear('Anti-dragon shield')]],
      [view(task('Rockslugs'), { required: [line(20, 'owned')] }), [item('Bag of salt')]],
    ];
    for (const [made, ids] of cases) {
      expect(requiredCheck({ view: made, account: holding(ids), data: given }), made.activity.id).toMatchObject({ applied: 1, notReported: 0, problems: [] });
    }

    expect(requiredFor).not.toHaveBeenCalled();
    expect(buildRequiredIndex).not.toHaveBeenCalled();
    expect(buildWikiItemIndex).not.toHaveBeenCalled();
    expect(buildItemIndex).not.toHaveBeenCalled();
    // The module of the check cannot reach them either: of the app it imports the reader of an
    // account's sections, and nothing else from anywhere.
    expect([...codeOf(REQUIRED_SCRIPT).matchAll(/\bfrom '([^']+)'/g)].map(([, from]) => from)).toEqual(['../src/shared/account.js']);
    expect(codeOf(REQUIRED_SCRIPT)).not.toMatch(/\bimport\(|\brequire\(/);

    // The spies do see the app: the readiness of a boss asks what the table requires of each variant.
    fx.readinessFor('vorkath', holding([gear('Anti-dragon shield')]));
    expect(requiredFor).toHaveBeenCalled();
  });

  it('dryRunRequired: the Shayzien (5) row of the Lizardman shamans has its five pieces from the sets table', () => {
    // Row 16 asks for the set shayzien5, which lives in equipment-sets.json since the set
    // alternative plan's task 5; the condition table has no sets block to read it from.
    expect(Object.hasOwn(fx.tables().itemConditions, 'sets')).toBe(false);
    const shayzien = { id: 'monster:lizardman-shaman', kind: 'monster', title: 'Lizardman shaman' };
    const names = ['Shayzien helm (5)', 'Shayzien body (5)', 'Shayzien greaves (5)', 'Shayzien boots (5)', 'Shayzien gloves (5)'];
    const slots = ['head', 'body', 'legs', 'feet', 'hands'];
    expect(data().sets.shayzien5.pieces.map((piece) => [piece.slot, piece.anyOf])).toEqual(slots.map((slot, at) => [slot, [names[at]]]));

    // Each piece locked in its slot: the row is applied, nothing is missing.
    const wearing = view(shayzien, { slots: Object.fromEntries(slots.map((slot, at) => [slot, locked(gear(names[at]))])) });
    expect(requiredCheck({ view: wearing, account: holding(names.map((name) => gear(name))), data: data() })).toMatchObject({ applied: 1, missing: 0, notReported: 0, problems: [] });
    // Read from a data whose sets lack the set, the row has no pieces, and the check cannot hold
    // the locked slots to it.
    const without = { ...data(), sets: {} };
    expect(requiredCheck({ view: wearing, account: holding(names.map((name) => gear(name))), data: without }).problems).not.toEqual([]);
  });
});
