// The Combat Achievements (stage 3b part 1 plan 5.3, D16; amendment 13.6): the tiers of the page
// "Combat Achievements" with the points of a task and the points a tier requires, the tasks of the
// combat_achievement bucket with the wiki's completion figures, the account's points and the join
// of its task list with the tasks.
//
// The page's table of tiers has the columns "# of tasks", "Points per task", "Points in tier" (what
// every task of the tier is worth together) and "Points required for rewards"; its table of
// rewards repeats the last as "Required points". A tier's threshold is read from the points
// required and from nowhere else: never from the points in the tier, and never worked out from
// sums. The page writes most of these numbers as {{Globals|<key>}}, whose numbers come from the
// globals given (globals.js); a threshold no number answers is null. As the page states it (and
// its footnote on a group ironman's lower threshold says why), the points a tier requires are
// those of every task of that tier and the tiers below; points of any tier count towards it.
//
// The account's points are its tier counts times each tier's points: the exporter's counts are
// exact without its task list. Its tasks are joined to the bucket's by name and tier, as the boss
// list does (readiness.js): the exporter's ids are RuneLite's and are not read.

import { wikiTables } from '../bosses/wikiTable.js';
import { findTemplates, plainText, stripInert } from '../setup/wikitext.js';
import { cellNumber } from './globals.js';

export const CA_TIERS = Object.freeze(['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster']);

const MAX_TASK_POINTS = 10;
const MAX_THRESHOLD = 100000;
const SUP = /<sup\b[^>]*>[\s\S]*?<\/sup>/gi;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const lower = (text) => String(text).trim().toLowerCase();
const listOf = (value) => (Array.isArray(value) ? value : []);
const isWithin = (number, low, high) => Number.isInteger(number) && number >= low && number <= high;
// A tier's name as the page, the bucket and the exporter write it, in the case of CA_TIERS; null
// for a name that is none of the six.
const tierName = (name) => CA_TIERS.find((tier) => tier.toLowerCase() === lower(name ?? '')) ?? null;
const textOrNull = (value) => (isText(value) ? plainText(value) || null : null);

// A tier's cell: "{{plinkt|Combat Achievements/Easy|txt=Easy|pic=…}}", which the wiki draws as
// two cells (the picture and the link). → the tier it names, or null.
function tierOfCell(cell) {
  const [plinkt] = findTemplates(cell, 'plinkt');
  return tierName(plinkt ? plinkt.named.txt ?? plainText(plinkt.positional[0] ?? '').split('/').pop() : plainText(cell));
}

// The rows of a table with each {{plinkt}} cell counted as the two columns it is drawn as, so that
// a row's cells stand under the headings of their columns.
function drawnRows(table) {
  return table.rows.map((row) => row.flatMap((cell) => (/^\s*\{\{\s*plinkt\s*\|[\s\S]*\}\}\s*$/i.test(cell) ? [cell, cell] : [cell])));
}

// The first table whose headings hold `wanted` (plain text, case not counted); null without one.
function tableWith(tables, wanted) {
  return tables.find((table) => table.headers.some((header) => lower(plainText(header)) === wanted)) ?? null;
}
const columnOf = (table, wanted) => table.headers.findIndex((header) => lower(plainText(header)) === wanted);

// The number of a cell (a plain number or a global); the global of an unknown one is noted.
function numberOf(cell, globals, unknown) {
  const { value, key } = cellNumber(cell ?? '', globals);
  if (value === null && key !== null) unknown.add(key);
  return value;
}

// The table of rewards: Map<tier, threshold|null> of its "Required points"; null without it.
function rewardThresholds(tables, globals, unknown) {
  const table = tableWith(tables, 'required points');
  if (table === null) return null;
  const at = columnOf(table, 'required points');
  const found = new Map();
  for (const row of drawnRows(table)) {
    const tier = tierOfCell(row[0] ?? '');
    if (tier !== null && !found.has(tier)) found.set(tier, numberOf(row[at], globals, unknown));
  }
  return found;
}

// wikitext: the page "Combat Achievements". globals: { [key]: number|null }, the wiki's {{Globals}}
// (R4); without them a threshold written as a global is null.
// → { tiers: CaTiers|null, problems: [string] }. CaTiers { tiers: [{ name, points, threshold }] }:
// the six tiers, Easy to Grandmaster; points: what a task of the tier is worth; threshold: the
// points the tier requires (the column "Points required for rewards"), null where the page gives
// none or its two tables disagree. null without the table of tiers or without one of the six.
export function readCaPage(wikitext, { globals = null } = {}) {
  if (!isText(wikitext)) return { tiers: null, problems: ['the Combat Achievements page is no text'] };
  const problems = [];
  const tables = wikiTables(stripInert(wikitext));
  const table = tableWith(tables, 'points per task');
  if (table === null) return { tiers: null, problems: ['the Combat Achievements page has no table of tiers (no column "Points per task")'] };

  const pointsAt = columnOf(table, 'points per task');
  const requiredAt = columnOf(table, 'points required for rewards');
  if (requiredAt === -1) problems.push('the table of tiers has no column "Points required for rewards", so no threshold is known');
  const unknown = new Set();
  const read = new Map();
  for (const row of drawnRows(table)) {
    const tier = tierOfCell(row[0] ?? '');
    if (tier === null || read.has(tier)) continue;
    const points = numberOf(row[pointsAt], globals, unknown);
    const threshold = requiredAt === -1 ? null : numberOf(row[requiredAt], globals, unknown);
    if (points !== null && !isWithin(points, 1, MAX_TASK_POINTS)) problems.push(`the tier ${tier}: ${points} points a task are not read`);
    if (threshold !== null && !isWithin(threshold, 1, MAX_THRESHOLD)) problems.push(`the tier ${tier}: ${threshold} points required are not read`);
    read.set(tier, {
      name: tier,
      points: isWithin(points, 1, MAX_TASK_POINTS) ? points : null,
      threshold: isWithin(threshold, 1, MAX_THRESHOLD) ? threshold : null,
    });
  }

  // The table of rewards says the same; where it says another number, neither is taken.
  const rewards = rewardThresholds(tables, globals, unknown);
  for (const tier of read.values()) {
    const other = rewards?.get(tier.name) ?? null;
    if (tier.threshold !== null && other !== null && other !== tier.threshold) {
      problems.push(`the tier ${tier.name} requires ${tier.threshold} points by the table of tiers and ${other} by the table of rewards`);
      tier.threshold = null;
    }
  }
  if (unknown.size > 0) problems.push(`no number is given for the globals ${[...unknown].join(', ')}, so what they hold is not known`);

  const lacking = CA_TIERS.filter((tier) => !read.has(tier));
  if (lacking.length > 0) return { tiers: null, problems: [...problems, `the table of tiers has no tier ${lacking.join(', ')}`] };
  return { tiers: { tiers: CA_TIERS.map((tier) => read.get(tier)) }, problems };
}

// content: the text of the page "Module:Combat Achievements/completion.json" (R7): a JSON object
// of the share of players who completed each task, in percent, by the task's id.
// → { figures: { [id]: number } | null, problems }: a figure that is no percentage, or a key that
// is no id, is left out.
export function readCaCompletion(content) {
  if (typeof content !== 'string') return { figures: null, problems: ['the completion figures are no text'] };
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    return { figures: null, problems: ['the completion figures are no valid JSON'] };
  }
  if (!isRecord(parsed)) return { figures: null, problems: ['the completion figures are no JSON object'] };
  const problems = [];
  const figures = {};
  for (const [id, value] of Object.entries(parsed)) {
    if (!/^\d+$/.test(id)) problems.push(`the completion figure of "${id}" is of no task id`);
    else if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) problems.push(`the completion figure of task ${id} is no percentage`);
    else figures[id] = value;
  }
  return { figures, problems };
}

// The figure of a task id in what readCaCompletion() gives (or a Map of the same), else null.
function figureOf(completion, id) {
  const value = completion instanceof Map ? completion.get(id) ?? completion.get(String(id)) : isRecord(completion) ? completion[id] : undefined;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

// rows: the raw rows of the combat_achievement bucket. completion: readCaCompletion().figures, or
// null. → [CaTask { id, name, tier, monster, type, task, completion }] in the bucket's order: the
// words of the task as a reader sees them, monster and type null where the row has none, completion
// the wiki's figure, null without one. A row without an id, a name or one of the six tiers is
// left out.
export function readCaTasks(rows, completion = null) {
  return listOf(rows).flatMap((row) => {
    if (!isRecord(row) || !Number.isInteger(row.id) || row.id < 0 || !isText(row.name)) return [];
    const tier = tierName(row.tier);
    if (tier === null) return [];
    return [{
      id: row.id,
      name: row.name.trim(),
      tier,
      monster: textOrNull(row.monster),
      type: textOrNull(row.type),
      task: isText(row.task) ? plainText(row.task.replace(SUP, '')) || null : null,
      completion: figureOf(completion, row.id),
    }];
  });
}

// The tiers of an account's ca section ({ tiers: [{ name, completed, total, tasks? }] }) by tier.
function sectionTiers(caSection) {
  const tiers = new Map();
  for (const tier of listOf(caSection?.tiers)) {
    const name = isRecord(tier) ? tierName(tier.name) : null;
    if (name !== null && !tiers.has(name)) tiers.set(name, tier);
  }
  return tiers;
}

// caSection: the value of the account's section ca. caTiers: readCaPage().tiers.
// → the account's Combat Achievement points, Σ completed × the tier's points; null without either,
// where a tier of the page is missing from the section or has no count, and where a tier with tasks
// done has no points on the page. 0 is an answer: no task done.
export function caPoints(caSection, caTiers) {
  if (!isRecord(caSection) || !Array.isArray(caTiers?.tiers)) return null;
  const counts = sectionTiers(caSection);
  let sum = 0;
  for (const tier of caTiers.tiers) {
    const completed = counts.get(tierName(tier?.name))?.completed;
    if (!Number.isInteger(completed) || completed < 0) return null;
    if (completed === 0) continue;
    if (!Number.isInteger(tier.points)) return null;
    sum += completed * tier.points;
  }
  return sum;
}

// tasks: readCaTasks(). caSection: the value of the account's section ca, whose tiers carry
// `tasks` ([{ id, name, completed }]) while the exporter's option "Combat achievement task list" is on.
// → { known, done: Map<task id, boolean> }: done holds each task found by its name in the list of
// its own tier, without regard to case; a task of no list, or not in its tier's list, is not in
// it (not known). known: every tier the tasks are of has a list.
export function joinTasks(tasks, caSection) {
  const done = new Map();
  const lists = new Map();
  for (const [name, tier] of sectionTiers(caSection)) {
    if (!Array.isArray(tier.tasks)) continue;
    const byName = new Map();
    for (const task of tier.tasks) {
      if (isRecord(task) && isText(task.name) && typeof task.completed === 'boolean' && !byName.has(lower(task.name))) byName.set(lower(task.name), task.completed);
    }
    lists.set(name, byName);
  }
  const all = listOf(tasks).filter((task) => isRecord(task) && Number.isInteger(task.id));
  for (const task of all) {
    const completed = lists.get(tierName(task.tier))?.get(lower(task.name ?? ''));
    if (typeof completed === 'boolean') done.set(task.id, completed);
  }
  return { known: all.length > 0 && all.every((task) => lists.has(tierName(task.tier))), done };
}
