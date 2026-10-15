// The Combat Achievements (stage 3b part 1 plan 5.3, D16): the tiers of the Combat Achievements
// page with the points of a task and the points a tier requires, the tasks of the bucket with the
// wiki's completion figures, the account's points and the join of its task list, read from the
// fixtures cut from the saved answers of R1, R4 and R7 and the exporter fixture.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseExporterSnapshot } from '../../../src/main/sync/exporter.js';
import { CA_TIERS, caPoints, joinTasks, readCaCompletion, readCaPage, readCaTasks } from '../../../src/shared/progress/combat.js';
import { caCompletion, caPage, caRows, globals } from './data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const exporterFixture = JSON.parse(readFileSync(path.resolve(HERE, '../../fixtures/exporter-logged-in.json'), 'utf8'));
// The ca section the exporter adapter makes of the fixture: { tiers: [{ name, completed, total, tasks? }] }.
const exporterCa = () => parseExporterSnapshot(exporterFixture).partial.sections.ca.value;
const pageTiers = () => readCaPage(caPage().content, { globals: globals() }).tiers;

// The table of tiers in the page's own markup, its rows written by the test.
const tiersTable = (head, rows) => [
  '==Tiers==',
  '{| class=wikitable style="text-align:center;"',
  ...head,
  ...rows.flatMap((cells) => ['|-', ...cells]),
  '|}',
].join('\n');
const HEAD = ['!colspan=2|Tier', '! # of tasks', '!Points per task', '!Points in tier', '!Points required for rewards'];
const tierCell = (tier) => `|{{plinkt|Combat Achievements/${tier}|txt=${tier}|pic=Combat Achievements - ${tier.toLowerCase()} tier icon}}`;

describe('combat', () => {
  it('combat: the six tiers of the fixture page, their points and thresholds as the page writes them', () => {
    const { tiers, problems } = readCaPage(caPage().content, { globals: globals() });
    expect(problems).toEqual([]);
    // "Points per task" is written 1 to 6; "Points required for rewards" is {{Globals|ca <tier>
    // points}}, the Grandmaster tier "ca gm points", which R4 expanded to these.
    expect(tiers).toEqual({
      tiers: [
        { name: 'Easy', points: 1, threshold: 41 },
        { name: 'Medium', points: 2, threshold: 169 },
        { name: 'Hard', points: 3, threshold: 436 },
        { name: 'Elite', points: 4, threshold: 1100 },
        { name: 'Master', points: 5, threshold: 1965 },
        { name: 'Grandmaster', points: 6, threshold: 2697 },
      ],
    });
    expect(CA_TIERS).toEqual(['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster']);
  });

  it("combat: the page's points agree with the bucket, and its thresholds are the sums the wiki states", () => {
    // The dev check of D16: a tier's points per task times its tasks in the bucket are R4's
    // "ca <tier> task points" (41, 128, 267, 664, 865, 732).
    const keys = ['easy', 'medium', 'hard', 'elite', 'master', 'gm'];
    const tiers = pageTiers().tiers;
    const count = (name) => caRows().filter((row) => row.tier === name).length;
    expect(tiers.map((tier) => tier.points * count(tier.name))).toEqual(keys.map((key) => globals()[`ca ${key} task points`]));
    // The page states the points a tier requires as the sum of every task's points of that tier and
    // those below (its column "Points required for rewards" and its rewards' "Required points",
    // both {{Globals|ca <tier> points}}; the footnote of Master and Grandmaster says a group
    // ironman needs fewer, those without the tasks of larger teams). So the thresholds read from
    // that column equal the cumulative sums, and they are not read from "Points in tier".
    let sum = 0;
    const cumulative = tiers.map((tier) => { sum += tier.points * count(tier.name); return sum; });
    expect(tiers.map((tier) => tier.threshold)).toEqual(cumulative);
    expect(tiers.map((tier) => tier.threshold)).not.toEqual(keys.map((key) => globals()[`ca ${key} task points`]));
  });

  it('combat: a threshold the page does not give is null', () => {
    // Without the globals the page's templates hold no number: every threshold is null, never one
    // worked out from sums; the points per task are written as numbers and stay.
    const bare = readCaPage(caPage().content);
    expect(bare.tiers.tiers.map((tier) => [tier.points, tier.threshold])).toEqual([[1, null], [2, null], [3, null], [4, null], [5, null], [6, null]]);
    expect(bare.problems).toEqual([expect.stringMatching(/ca easy points/)]);
    // A global the wiki could not expand (null in R4's answer) is not known either.
    const failed = readCaPage(caPage().content, { globals: { ...globals(), 'ca gm points': null } });
    expect(failed.tiers.tiers.map((tier) => tier.threshold)).toEqual([41, 169, 436, 1100, 1965, null]);
    // A row whose cell of the points required is empty.
    const rows = CA_TIERS.map((tier, i) => [tierCell(tier), '|10', `|${i + 1}`, `|${10 * (i + 1)}`, tier === 'Hard' ? '|' : `|${100 * (i + 1)}`]);
    expect(readCaPage(tiersTable(HEAD, rows)).tiers.tiers.map((tier) => tier.threshold)).toEqual([100, 200, null, 400, 500, 600]);
    // A page without the table, or without one of the six tiers, has no tiers.
    expect(readCaPage('==Tiers==\nNo table here.')).toEqual({ tiers: null, problems: [expect.stringMatching(/table of tiers/i)] });
    expect(readCaPage(tiersTable(HEAD, rows.slice(0, 5))).tiers).toBeNull();
    for (const text of [null, 12, '']) expect(readCaPage(text).tiers).toBeNull();
  });

  it('combat: the threshold is the points required, not the total', () => {
    // An excerpt made for the test in the page's own markup, in which each tier's points required
    // for rewards (28, 120, …) are below the points of the tier and below the sum of every task's
    // points (33, 115, …).
    const rows = [
      ['Easy', 33, 1, 28], ['Medium', 41, 2, 120], ['Hard', 63, 3, 300], ['Elite', 141, 4, 800], ['Master', 159, 5, 1400], ['Grandmaster', 110, 6, 2000],
    ].map(([tier, tasks, points, required]) => [tierCell(tier), `|${tasks}`, `|${points}`, `|${tasks * points}`, `|${required}`]);
    expect(readCaPage(tiersTable(HEAD, rows)).tiers.tiers.map((tier) => [tier.name, tier.points, tier.threshold])).toEqual([
      ['Easy', 1, 28], ['Medium', 2, 120], ['Hard', 3, 300], ['Elite', 4, 800], ['Master', 5, 1400], ['Grandmaster', 6, 2000],
    ]);
    // The columns are found by their headings, in whatever order the page sets them.
    const swapped = ['!colspan=2|Tier', '! # of tasks', '!Points per task', '!Points required for rewards', '!Points in tier'];
    const swappedRows = rows.map(([tier, tasks, points, total, required]) => [tier, tasks, points, required, total]);
    expect(readCaPage(tiersTable(swapped, swappedRows)).tiers.tiers.map((tier) => tier.threshold)).toEqual([28, 120, 300, 800, 1400, 2000]);
    // The same with the globals: "ca easy points" is read, "ca easy task points" never.
    const viaGlobals = readCaPage(caPage().content, { globals: { ...globals(), 'ca easy points': 33, 'ca easy task points': 41 } });
    expect(viaGlobals.tiers.tiers[0].threshold).toBe(33);
    // A table without a column of the points required gives no threshold, though it has a total.
    const noRequired = rows.map((cells) => cells.slice(0, 4));
    const totalOnly = readCaPage(tiersTable(HEAD.slice(0, 4), noRequired));
    expect(totalOnly.tiers.tiers.map((tier) => tier.threshold)).toEqual([null, null, null, null, null, null]);
    expect(totalOnly.problems).toEqual([expect.stringMatching(/points required/i)]);
  });

  it("combat: the rewards' required points must agree with the table of tiers", () => {
    // The fixture page's table of rewards writes the same templates: no problem.
    expect(readCaPage(caPage().content, { globals: globals() }).problems).toEqual([]);
    // Where the two tables disagree on a tier, its threshold is not known.
    const doctored = caPage().content.replace(/(!style="width:50x"\|Required points[\s\S]*?)\{\{Globals\|ca hard points\}\}/, '$1500');
    const { tiers, problems } = readCaPage(doctored, { globals: globals() });
    expect(tiers.tiers.map((tier) => tier.threshold)).toEqual([41, 169, null, 1100, 1965, 2697]);
    expect(problems).toEqual([expect.stringMatching(/Hard.*436.*500/)]);
  });

  it('combat: 655 tasks with monster, type and words; completion null without R7', () => {
    const tasks = readCaTasks(caRows());
    expect(tasks).toHaveLength(655);
    expect(tasks[0]).toEqual({ id: 0, name: 'Noxious Foe', tier: 'Easy', monster: 'Aberrant Spectre', type: 'Kill Count', task: 'Kill an Aberrant Spectre.', completion: null });
    expect(tasks.every((task) => task.completion === null)).toBe(true);
    expect(new Set(tasks.map((task) => task.id)).size).toBe(655);
    // The words as a reader sees them: a link is its label, the wiki's "[sic]" note is gone.
    expect(tasks.find((task) => task.id === 315).task).toBe('Clear the Crystal Crabs room without wasting an orb after the first crystal has been activated.');
    expect(tasks.find((task) => task.id === 18).task).toBe('Kill General Graardor whilst he is immobilized.');
    // By tier as the bucket holds them (2.1).
    expect(CA_TIERS.map((tier) => tasks.filter((task) => task.tier === tier).length)).toEqual([41, 64, 89, 166, 173, 122]);

    // With R7's figures, each task its percentage.
    const { figures, problems } = readCaCompletion(caCompletion().content);
    expect(problems).toEqual([]);
    expect(Object.keys(figures)).toHaveLength(655);
    const withFigures = readCaTasks(caRows(), figures);
    expect(withFigures[0].completion).toBe(69.9);
    expect(withFigures.every((task) => typeof task.completion === 'number' && task.completion > 0 && task.completion <= 100)).toBe(true);
  });

  it('combat: a row or a figure that cannot be read is left out, without a throw', () => {
    const rows = [
      { id: 900, name: 'Invented Task', tier: 'Easy', monster: '', type: 'Speed', task: 'Do it.' },
      { id: -1, name: 'Bad id', tier: 'Easy' },
      { id: 901, name: '', tier: 'Easy' },
      { id: 902, name: 'Bad tier', tier: 'Legendary' },
      null,
    ];
    expect(readCaTasks(rows)).toEqual([{ id: 900, name: 'Invented Task', tier: 'Easy', monster: null, type: 'Speed', task: 'Do it.', completion: null }]);
    expect(readCaTasks(null)).toEqual([]);
    expect(readCaTasks(rows, { 900: 12.5 })[0].completion).toBe(12.5);

    expect(readCaCompletion('{ "1": 50, "2": "x", "3": 101, "a": 4 }')).toEqual({ figures: { 1: 50 }, problems: [expect.any(String), expect.any(String), expect.any(String)] });
    expect(readCaCompletion('not json')).toEqual({ figures: null, problems: [expect.stringMatching(/JSON/)] });
    expect(readCaCompletion(null).figures).toBeNull();
  });

  it('combat: the points of the exporter fixture are 33 × 1 + 12 × 2 + 3 × 3 = 66, with or without its task list', () => {
    // The fixture's tiers: Easy 33, Medium 12, Hard 3 completed, the others 0.
    expect(caPoints(exporterCa(), pageTiers())).toBe(66);
    const withoutTasks = { tiers: exporterCa().tiers.map(({ tasks, ...tier }) => tier) };
    expect(withoutTasks.tiers.some((tier) => 'tasks' in tier)).toBe(false);
    expect(caPoints(withoutTasks, pageTiers())).toBe(66);
    // The page's points without its thresholds count as well.
    expect(caPoints(exporterCa(), readCaPage(caPage().content).tiers)).toBe(66);
  });

  it('combat: the points are null without the section, without the tiers, or with a tier not known', () => {
    expect(caPoints(null, pageTiers())).toBeNull();
    expect(caPoints(exporterCa(), null)).toBeNull();
    // A tier the section does not state: its count is not known, so neither is the sum.
    expect(caPoints({ tiers: exporterCa().tiers.slice(0, 5) }, pageTiers())).toBeNull();
    // A tier with tasks done whose points the page does not give.
    const noPoints = { tiers: pageTiers().tiers.map((tier) => (tier.name === 'Medium' ? { ...tier, points: null } : tier)) };
    expect(caPoints(exporterCa(), noPoints)).toBeNull();
    // No task done at all is 0 points, which is known.
    expect(caPoints({ tiers: exporterCa().tiers.map((tier) => ({ ...tier, completed: 0 })) }, pageTiers())).toBe(0);
  });

  it('combat: tasks are joined by name and tier, a task of the same id and another name is not joined', () => {
    const tasks = readCaTasks(caRows());
    // The exporter fixture lists two Easy tasks and no list for the other tiers.
    const fixture = joinTasks(tasks, exporterCa());
    expect(fixture.known).toBe(false);
    // Noxious Foe (id 0) done; Barrows Novice not done, joined by its name to the bucket's id.
    const barrowsNovice = tasks.find((task) => task.name === 'Barrows Novice');
    expect(barrowsNovice.tier).toBe('Easy');
    expect([...fixture.done]).toEqual([[0, true], [barrowsNovice.id, false]]);

    // A list for every tier: the account's ids are not read, the names and tiers are.
    const easy = tasks.filter((task) => task.tier === 'Easy');
    const section = {
      tiers: CA_TIERS.map((tier) => ({
        name: tier, completed: 0, total: 0,
        tasks: tier === 'Easy'
          ? [
            { id: easy[1].id, name: easy[0].name.toUpperCase(), completed: true },
            { id: easy[2].id, name: 'Invented Task', completed: true },
            { id: 999, name: tasks.find((task) => task.tier === 'Hard').name, completed: true },
          ]
          : [],
      })),
    };
    const joined = joinTasks(tasks, section);
    expect(joined.known).toBe(true);
    // easy[0] by its name in another case; easy[2]'s id with another name is not easy[2]; the Hard
    // task's name under Easy is no Easy task.
    expect([...joined.done]).toEqual([[easy[0].id, true]]);

    expect(joinTasks(tasks, null)).toEqual({ known: false, done: new Map() });
    expect(joinTasks(null, section)).toEqual({ known: false, done: new Map() });
  });
});
