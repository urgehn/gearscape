// The Combat Achievements tab (the stage 3b part 1 plan, D16; 5.7; amendment 13.6): the account's
// points and the next tier, the six tiers with the points a task of each is worth and the points
// each requires, the tasks grouped by boss, and, with the exporter's task list, the open tasks at
// the bosses the account is ready for, most commonly completed first where the wiki gives a figure.
//
// Points come from the exporter's tier counts and the page's points per tier; without the ca
// section they and a tier's count are null, never 0, and a tier is reached only by the user's mark
// of it or of a higher tier (D8; the review of the built work, finding 13). Which task is done comes
// from the exporter's task list alone: without it no task is called open or done, and the tasks at
// the bosses the account is ready for are listed all the same, their done state not known
// (finding 11).

import { caMarkId, sectionValue } from '../account.js';
import { reason } from '../setup/reasons.js';
import { CA_TIERS, caPoints, joinTasks } from './combat.js';
import { caGroupBoss } from './panels.js';
import { byName } from './rank.js';

const STATE_ORDER = ['ready', 'caution'];
// The datasets this tab reads besides the account.
const DATASETS = ['progress-pages', 'combat-achievements'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const own = (record, key) => (isObject(record) && typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined);
const tierPlace = (tier) => CA_TIERS.indexOf(tier);
// The place of a group by its boss's state: ready, caution, then any other (finding 11).
const statePlace = (group) => (STATE_ORDER.includes(group.state) ? STATE_ORDER.indexOf(group.state) : STATE_ORDER.length);

// The order of the tasks (D16): by the wiki's completion figure, most commonly completed first;
// a task without a figure after those with one; then by tier, easiest first; then by the wiki's id.
export function caTaskOrder(a, b) {
  const [one, other] = [a.completion, b.completion];
  const hasOne = typeof one === 'number';
  const hasOther = typeof other === 'number';
  if (hasOne !== hasOther) return hasOne ? -1 : 1;
  if (hasOne && one !== other) return other - one;
  return tierPlace(a.tier) - tierPlace(b.tier) || a.id - b.id;
}

// A task as the tab lists it: its words (CA_TASK), whether it is done (CA_TASK_DONE: null where
// the task list does not say) and the wiki's figure (CA_COMPLETION, null without one).
function taskLine(task, done) {
  const state = typeof done === 'boolean' ? done : null;
  return {
    ...task,
    done: state,
    line: reason('CA_TASK', { name: task.name, tier: task.tier, task: task.task }),
    doneLine: reason('CA_TASK_DONE', { done: state }),
    completionLine: typeof task.completion === 'number' ? reason('CA_COMPLETION', { pct: task.completion }) : null,
  };
}

// account: the account. catalogue: the ProgressCatalogue. rows: the BossRows of the boss list
// (their state and activity, for the bosses the account is ready for and the way to a setup).
// → CombatView (5.7) { accountId, source, notes, points, next, lines, tiers, tasksKnown, order,
//   ready, groups, missing }:
//   lines: CA_POINTS, then CA_NEXT or CA_ALL; empty without the ca section.
//   tiers: [{ name, points, threshold, reached, reachedFrom, completed, total, mark }]: total the
//     wiki's count of tasks of the tier, else the exporter's, else null; reachedFrom 'sync' (the
//     points), 'mark' (without the section, the tier's mark or a higher one's) or null; mark
//     { id, have, implied } ("I have this" of a tier) only where the sync has no ca section, implied
//     where a higher tier's mark answers it (no control of its own).
//   ready: [{ task, line, boss }] the tasks at the bosses the account is ready for, then those in
//     caution: with the task list those open, without it every one (done not known), by caTaskOrder.
//   groups: [{ key, monster, name, state, activityId, tasks, lines }]: the bosses ready, then in
//     caution, then the others, each by name; tasks by caTaskOrder (the wiki's completion figure
//     first, D16 as amended); lines CA_GROUP_LEFT or CA_GROUP_UNKNOWN, and CA_NO_SETUP where the
//     group has no setup.
export function combatView({ account = null, catalogue = null, rows = [] } = {}) {
  const progress = catalogue ?? {};
  const section = sectionValue(account, 'ca');
  const sectionInfo = account?.sections?.ca;
  const caTiers = progress.caTiers ?? null;
  const tasks = listOf(progress.caTasks);
  const { known, done } = section === null ? { known: false, done: new Map() } : joinTasks(tasks, section);
  const points = section === null ? null : caPoints(section, caTiers);

  // The tiers. Without the section the highest tier marked reaches it and every tier below (D8).
  const exporterTiers = new Map(listOf(section?.tiers).filter(isObject).map((tier) => [lower(tier.name), tier]));
  const markedOf = (name) => own(account?.manual?.unlocks, caMarkId(name)) === true;
  const highestMarked = section === null ? Math.max(-1, ...CA_TIERS.map((name, at) => (markedOf(name) ? at : -1))) : -1;
  const tiers = listOf(caTiers?.tiers).map((tier) => {
    const threshold = Number.isInteger(tier.threshold) ? tier.threshold : null;
    const counted = exporterTiers.get(lower(tier.name));
    const wikiTotal = tasks.filter((task) => task.tier === tier.name).length;
    const mark = caMarkId(tier.name);
    const at = tierPlace(tier.name);
    const byMark = section === null && at !== -1 && at <= highestMarked;
    const reached = section !== null ? (points !== null && threshold !== null ? points >= threshold : null) : byMark ? true : null;
    return {
      name: tier.name,
      points: Number.isInteger(tier.points) ? tier.points : null,
      threshold,
      reached,
      reachedFrom: section !== null ? (reached === null ? null : 'sync') : byMark ? 'mark' : null,
      completed: section !== null && Number.isInteger(counted?.completed) ? counted.completed : null,
      total: wikiTotal > 0 ? wikiTotal : Number.isInteger(counted?.total) ? counted.total : null,
      mark: section === null && mark !== null ? { id: mark, have: markedOf(tier.name), implied: byMark && !markedOf(tier.name) } : null,
    };
  });

  // The next tier: the first not reached; not known where a threshold before it is not.
  let next = null;
  let allReached = points !== null && tiers.length > 0;
  for (const tier of tiers) {
    if (tier.reached === true) continue;
    allReached = false;
    if (tier.reached === false) next = { tier: tier.name, need: tier.threshold - points };
    break;
  }
  const lines = points === null ? [] : [
    reason('CA_POINTS', { points }),
    ...(next !== null ? [reason('CA_NEXT', { need: next.need, tier: next.tier })] : allReached ? [reason('CA_ALL')] : []),
  ];

  // The tasks by boss.
  const tierPoints = new Map(tiers.filter((tier) => tier.points !== null).map((tier) => [tier.name, tier.points]));
  const grouped = progress.caByGroup instanceof Map ? progress.caByGroup : new Map();
  const groups = [...grouped].map(([key, members]) => {
    const boss = caGroupBoss(key, members, rows);
    const listed = listOf(members).map((task) => taskLine(task, known ? done.get(task.id) : null)).sort(caTaskOrder);
    const open = listed.filter((task) => task.done === false);
    const worth = open.every((task) => tierPoints.has(task.tier)) ? open.reduce((sum, task) => sum + tierPoints.get(task.tier), 0) : null;
    const groupLines = [];
    if (known && open.length > 0 && worth !== null) groupLines.push(reason('CA_GROUP_LEFT', { n: open.length, points: worth }));
    if (!known && listed.length > 0) groupLines.push(reason('CA_GROUP_UNKNOWN', { n: listed.length }));
    if (boss.activityId === null && (boss.key !== null || boss.monster !== null)) groupLines.push(reason('CA_NO_SETUP', { monster: boss.name }));
    return { ...boss, tasks: listed, lines: groupLines };
  }).sort((a, b) => statePlace(a) - statePlace(b) || byName(a.name, b.name) || (a.key ?? '').localeCompare(b.key ?? ''));

  // The open tasks at the bosses the account is ready for, then at those it may be (caution); without
  // the task list every task there, its done state not known (finding 11).
  const ready = groups
    .filter((group) => STATE_ORDER.includes(group.state))
    .flatMap((group) => group.tasks.filter((task) => (known ? task.done === false : task.done === null)).map((task) => ({
      task,
      line: task.line,
      boss: { key: group.key, name: group.name, state: group.state, activityId: group.activityId },
    })))
    .sort((a, b) => STATE_ORDER.indexOf(a.boss.state) - STATE_ORDER.indexOf(b.boss.state) || caTaskOrder(a.task, b.task));

  const order = tasks.some((task) => typeof task.completion === 'number') ? 'completion' : 'tier';
  const notes = [];
  if (section === null) notes.push(reason('CA_UNKNOWN'));
  else if (!known) notes.push(reason('CA_TASKS_OFF'));
  for (const tier of tiers.filter((candidate) => candidate.threshold === null)) notes.push(reason('CA_THRESHOLD_UNKNOWN', { tier: tier.name }));
  if (tiers.length === CA_TIERS.length && tiers.every((tier) => tier.points !== null)) {
    const [easy, medium, hard, elite, master, grandmaster] = tiers.map((tier) => tier.points);
    notes.push(reason('CA_POINTS_RULE', { easy, medium, hard, elite, master, grandmaster }));
  }
  if (tasks.length > 0) notes.push(reason('CA_ORDER', { order }));

  return {
    accountId: account?.id ?? null,
    source: section === null ? null : { source: sectionInfo?.source ?? null, at: sectionInfo?.at ?? null },
    notes,
    points,
    next,
    lines,
    tiers,
    tasksKnown: known,
    order,
    ready,
    groups,
    missing: listOf(progress.missing).filter((name) => DATASETS.includes(name)),
  };
}
