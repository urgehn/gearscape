// The Combat Achievements tab of Quests & Diaries (the stage 3b part 1 plan, 5.10, D16): the notice of
// wiki data not downloaded and what the sync does not say (no Combat Achievements, or no task list),
// then the points held and the next tier ("not known" without them) with the six tiers in a table (the
// points a task of each is worth, the points each requires, the tasks done of its tasks, whether it is
// reached, and "I have this" per tier where the sync has no Combat Achievements), then the open tasks at
// the bosses the account is ready for, ten at a time, each with "Setup", which opens its boss in the
// Bosses view, and every boss's tasks as a fold of its own. Every sentence is a reason of the
// catalogue; the words here are headings, labels of controls, of a table and of states.
import '../styles/progress.css';
import { formatNumber, slugOf } from '../../shared/format.js';
import { html } from '../html.js';
import { fold } from './fold.js';
import { stateBadge } from './goalPanel.js';
import { cardCount, datasetNotice, unknownCount } from './questList.js';
import { quietReasonLine, reasonList } from './reasonLine.js';
import { markButton, markOf } from './reqLines.js';

// How many open tasks the list shows at first, and how many more each "Show more" adds.
export const CA_SHOWN = 10;
// ready: with the exporter's task list, its open tasks; readyAll: without it, every task there, whose
// done state is not known (the review of stage 3b part 1, finding 11).
const TITLES = { points: 'Points', ready: 'Open tasks at bosses you are ready for', readyAll: 'Tasks at bosses you are ready for', groups: 'Tasks by boss' };
const COLUMNS = [['Tier', ''], ['Points a task', 'num'], ['Points required', 'num'], ['Done', 'num'], ['Tasks', 'num'], ['Reached', '']];
const REACHED = { true: 'Yes', false: 'No', null: 'Not known' };
const MARKED = 'Marked';
const NOT_KNOWN = 'not known';
const MORE_LABEL = 'Show more';
// The notes that stand in a card of their own: the rule of the points and a threshold not read with
// the tiers, the order with the tasks; the others above the tab.
const TIER_NOTES = ['CA_POINTS_RULE', 'CA_THRESHOLD_UNKNOWN'];
const ORDER_NOTE = 'CA_ORDER';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const records = (value) => listOf(value).filter(isRecord);
const notesOf = (view, codes) => records(view?.notes).filter((entry) => codes.includes(entry.code));

// view: a CombatView. → the key of each group's fold, in the order of the groups: the slug of its
// boss's key, else of its monster; a second group of the same slug gets its place behind it.
export function caGroupKeys(view) {
  const seen = new Set();
  return records(view?.groups).map((group, i) => {
    const base = slugOf(String(group.key ?? group.monster ?? group.name ?? '')).slice(0, 70) || 'group';
    const key = seen.has(base) ? `${base}-${i}` : base;
    seen.add(key);
    return key;
  });
}

const shownOf = (shown) => (Number.isInteger(shown) && shown >= CA_SHOWN ? shown : CA_SHOWN);
const groupOpen = (folds, key) => isRecord(folds?.caGroup) && Object.hasOwn(folds.caGroup, key) && folds.caGroup[key] === true;
const hasSetup = (boss) => isText(boss?.key) && isText(boss?.activityId);
const number = (value) => (Number.isInteger(value) ? formatNumber(value) : NOT_KNOWN);

// The way to a boss's setup in the Bosses view.
const setupButton = (key, id) => html`<button type="button" class="btn btn-sm" id="${id}" data-action="ca-setup" data-boss="${key}">Setup</button>`;

// --- The points and the tiers -----------------------------------------------------------------------

// A tier reached by a mark says so; one a higher tier's mark answers has no control of its own
// (finding 13).
function reachedCell(tier) {
  const mark = markOf(tier.mark);
  const word = tier.reachedFrom === 'mark' || (mark?.have === true && tier.reached !== true) ? MARKED : REACHED[tier.reached === true ? 'true' : tier.reached === false ? 'false' : 'null'];
  const control = mark === null || tier.mark.implied === true ? '' : markButton(mark, `ca-mark-${slugOf(tier.name)}`);
  return html`<td><span class="ca-reached">${word}</span>${control}</td>`;
}

function tierTable(tiers) {
  if (tiers.length === 0) return '';
  return html`<div class="table-scroll ca-tier-table"><table class="data-table"><thead><tr>${COLUMNS.map(([label, className]) => (className === '' ? html`<th>${label}</th>` : html`<th class="${className}">${label}</th>`))}</tr></thead><tbody>${tiers.map(
    (tier) => html`<tr class="ca-tier"><td>${tier.name}</td><td class="num">${number(tier.points)}</td><td class="num">${number(tier.threshold)}</td><td class="num">${number(tier.completed)}</td><td class="num">${number(tier.total)}</td>${reachedCell(tier)}</tr>`,
  )}</tbody></table></div>`;
}

function pointsCard(view, now) {
  const lines = reasonList(view.lines, now);
  const tierNotes = notesOf(view, TIER_NOTES).map((entry) => quietReasonLine(entry, now)).filter((line) => line !== '');
  return html`<section class="card ca-points" id="ca-points"><div class="card-header"><div class="card-title">${TITLES.points}</div></div>${
    lines === '' ? unknownCount('Points') : lines
  }${tierTable(records(view.tiers).filter((tier) => isText(tier.name)))}${tierNotes.length === 0 ? '' : html`<div class="progress-sub">${tierNotes}</div>`}</section>`;
}

// --- The open tasks at the bosses the account is ready for -------------------------------------------

// known: the exporter's task list is on, so every task listed is open; else each says that its done
// state is not known.
function readyRow(entry, i, now, known) {
  const lines = [entry.line, known ? null : entry.task?.doneLine, entry.task?.completionLine].filter(isRecord).map((line) => quietReasonLine(line, now)).filter((line) => line !== '');
  const { boss } = entry;
  return html`<div class="goal-row ca-task"><div class="goal-lines">${lines}</div><div class="goal-boss"><span class="goal-boss-name">${boss.name}</span>${stateBadge(boss.state)}${
    hasSetup(boss) ? setupButton(boss.key, `ca-setup-${i}`) : ''
  }</div></div>`;
}

function readyCard(view, now, shown) {
  const ready = records(view.ready).filter((entry) => isRecord(entry.boss) && isText(entry.boss.name));
  if (ready.length === 0) return '';
  const known = view.tasksKnown === true;
  const rows = ready.slice(0, shown);
  const order = notesOf(view, [ORDER_NOTE]).map((entry) => quietReasonLine(entry, now));
  return html`<section class="card ca-ready"><div class="card-header"><div class="card-title">${known ? TITLES.ready : TITLES.readyAll}${cardCount(ready.length)}</div></div>${
    order.length === 0 ? '' : html`<div class="progress-sub">${order}</div>`
  }<div class="goal-rows">${rows.map((entry, i) => readyRow(entry, i, now, known))}</div>${
    ready.length > rows.length ? html`<button type="button" class="btn btn-sm next-more" id="ca-more" data-action="ca-more">${MORE_LABEL}</button>` : ''
  }</section>`;
}

// --- The tasks by boss ------------------------------------------------------------------------------

function groupBody(group, key, now) {
  const lines = records(group.lines).map((line) => quietReasonLine(line, now)).filter((line) => line !== '');
  const tasks = records(group.tasks).map((task) => {
    const said = [task.line, task.doneLine, task.completionLine].filter(isRecord).map((line) => quietReasonLine(line, now)).filter((line) => line !== '');
    return html`<div class="ca-group-task">${said}</div>`;
  });
  return html`<div class="ca-group">${
    hasSetup(group) || isText(group.state) ? html`<div class="goal-boss">${isText(group.state) ? stateBadge(group.state) : ''}${hasSetup(group) ? setupButton(group.key, `ca-group-setup-${key}`) : ''}</div>` : ''
  }${lines.length === 0 ? '' : html`<div class="goal-lines">${lines}</div>`}<div class="ca-group-tasks">${tasks}</div></div>`;
}

function groupsCard(view, now, folds, orderShown) {
  const groups = records(view.groups);
  if (groups.length === 0) return '';
  const keys = caGroupKeys(view);
  const order = orderShown ? [] : notesOf(view, [ORDER_NOTE]).map((entry) => quietReasonLine(entry, now));
  return html`<section class="card ca-groups"><div class="card-header"><div class="card-title">${TITLES.groups}${cardCount(groups.length)}</div></div>${
    order.length === 0 ? '' : html`<div class="progress-sub">${order}</div>`
  }<div class="ca-group-list">${groups.map((group, i) => {
    const open = groupOpen(folds, keys[i]);
    // The fold is drawn closed without building what it holds.
    const body = open ? groupBody(group, keys[i], now) : html`<div class="ca-group"></div>`;
    return fold('caGroup', `${group.name} (${formatNumber(records(group.tasks).length)})`, open, body, 'ca-group-fold', keys[i]);
  })}</div></section>`;
}

// view: a CombatView (5.7). state: { now, folds, shown } — the open folds (openFolds of fold.js) and how
// many open tasks are shown. → the body of the Combat Achievements tab.
export function caList(view, state = {}) {
  const { now } = state;
  const folds = isRecord(state.folds) ? state.folds : {};
  const shown = shownOf(state.shown);
  const notes = reasonList(records(view?.notes).filter((entry) => ![...TIER_NOTES, ORDER_NOTE].includes(entry.code)), now);
  const ready = readyCard(view ?? {}, now, shown);
  return html`${datasetNotice(view?.missing)}${notes === '' ? '' : html`<div class="progress-notes">${notes}</div>`}${pointsCard(view ?? {}, now)}${ready}${groupsCard(view ?? {}, now, folds, ready !== '')}`;
}

// view: a CombatView. → the ids of the marks of the tiers, held or not, which the table shows where
// the sync has no Combat Achievements: the only ids "I have this" and "Undo" of the tab may send.
export function caMarksOnScreen(view) {
  return new Set(records(view?.tiers).filter((tier) => tier.mark?.implied !== true).map((tier) => markOf(tier.mark)).filter((mark) => mark !== null).map((mark) => mark.id));
}

// view: a CombatView. { folds, shown }: as caList takes them. → the keys of the bosses whose "Setup" is
// on screen: those of the open tasks shown, and of the groups open.
export function caBossesOnScreen(view, { folds = {}, shown = CA_SHOWN } = {}) {
  const ready = records(view?.ready).slice(0, shownOf(shown)).map((entry) => entry.boss);
  const keys = caGroupKeys(view);
  const groups = records(view?.groups).filter((group, i) => groupOpen(folds, keys[i]));
  return new Set([...ready, ...groups].filter(hasSetup).map((boss) => boss.key));
}

// view: a CombatView. shown: how many open tasks are shown. → how many open tasks the list holds, and
// how many it shows: what "Show more" of the view reads.
export function caReadyCounts(view, shown) {
  const total = records(view?.ready).length;
  return { total, shown: Math.min(total, shownOf(shown)) };
}
