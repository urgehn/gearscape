// Task card: the account's current Slayer task, as the main process sends it in a SlayerView. The
// Slayer view shows it as a card (taskCard), the Dashboard as one line (taskStrip). Both know the
// four states of amendment 11.7 (no Slayer data, no task, a boss task whose boss is not known
// yet, a task). The card shows of a task its name, what is left of it, the tier in words, one line
// of facts (master, location, points, streak), the unlocks where the account has some, and the
// way to the wiki; the line shows the name, what is left, the location and the master, and the way
// to the setup. Where the Slayer data came from is said by a chip only where it is older than a
// day: the Sources panel of the top bar lists it always.
//
// A task name, a master, a location and an unlock come from a file on the user's disk: they
// are data, and go through the html tag like any other value.
import '../styles/blocks.css';
import '../styles/slayer.css';
import { formatNumber } from '../../shared/format.js';
import { isTasteBoss } from '../../shared/licensing/freeTier.js';
import { reason } from '../../shared/setup/reasons.js';
import { html } from '../html.js';
import { bossIconImg, bossIconOf } from './bossIcon.js';
import { emptyState } from './emptyState.js';
import { staleChip } from './freshnessChip.js';
import { quietReasonLine, reasonLine } from './reasonLine.js';

// What the tier of a task means for the setup it opens on. The words describe the tier and the
// setup the task opens with, not the one the user chose since: a choice is pressed in the row
// that picks the setup.
export const TIER_LABELS = Object.freeze({
  T1: 'Task setup from the wiki',
  T2: 'General setup; boss or monster setups can be chosen',
  T3: 'General setup',
  T4: 'No data for this task',
  boss: 'Boss task',
});
// The tier in words of a task that opens on the wiki's own table for it, one of its choices
// (the ruling on question Q3 of the stage 3a plan): a T2 task that does not open on the general
// setup. Worded so it stays true after the user chose another of the setups.
export const OWN_TABLE_LABEL = "Opens on the wiki's setup for this task; other setups can be chosen";

const BOSS_PREFIX = 'boss:';

const TITLE = 'Slayer task';
const NOT_SYNCED_TITLE = 'Slayer data not synced';
const NOT_SYNCED_TEXT =
  'The task appears here after RuneLite has saved its settings, which can take up to five minutes, or within seconds with the Account Data Exporter plugin.';
const NO_TASK = 'No current task';
const BOSS_UNNAMED = 'Boss task; the boss is not known yet';
const OPEN_SETUP = 'Open setup';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const isCount = (value) => Number.isInteger(value) && value >= 0;
// A number of the section as it is shown: a dash for one that is not known, never 0.
const countText = (value) => formatNumber(isCount(value) ? value : null);

// amount, initialAmount: what is left of the task and what it was. → "87 of 140 left", or
// "87 left" where the initial amount is not known.
function leftText(amount, initialAmount) {
  return isCount(initialAmount) ? `${countText(amount)} of ${formatNumber(initialAmount)} left` : `${countText(amount)} left`;
}

// An unlock by its key in words: "redDragons" is "Red dragons".
function unlockWords(key) {
  const words = String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// One fact of the line: a muted label and its value.
const fact = (label, value) => html`<span class="task-fact"><span class="task-fact-label">${label}</span>${value}</span>`;

// Master and location where they are known (a task from RuneLite's settings names neither),
// then points and streak, which are shown with a dash when they are not known: one line.
function facts(view, task) {
  return html`<div class="task-facts task-stat-grid">${isText(task?.master) ? fact('Master', task.master) : ''}${
    isText(task?.location) ? fact('Location', task.location) : ''
  }${fact('Points', countText(view.points))}${fact('Streak', countText(view.streak))}</div>`;
}

// The unlocks the account has bought, where it has some. The settings of RuneLite do not hold
// them: not known is said as such, and is neither "none" nor nothing.
function unlocks(view) {
  if (Array.isArray(view.unlocks) && view.unlocks.length === 0) return '';
  const text = Array.isArray(view.unlocks) ? view.unlocks.map(unlockWords).join(', ') : 'not known';
  return html`<div class="task-unlocks"><span class="task-fact-label">Unlocks</span><span class="task-unlock-list">${text}</span></div>`;
}

// The tier of a task in words: OWN_TABLE_LABEL where it opens on another activity than its own
// (the wiki's own table for it), else that of TIER_LABELS; null for a task without a tier.
function tierText(task) {
  if (task.tier === 'T2' && isText(task.opens) && isText(task.activityId) && task.opens !== task.activityId) return OWN_TABLE_LABEL;
  return Object.hasOwn(TIER_LABELS, task.tier) ? TIER_LABELS[task.tier] : null;
}

// A boss task names its boss with RuneLite's icon of it in front of the name, as the boss list
// and the kill counts do: the boss the task opens (components/bossIcon.js). Nothing for any other
// task, and for a boss RuneLite has no icon of. Decoration: the name stands next to it. A task
// that several bosses share opens the first of them, named like the task where one is (Callisto,
// Vet'ion, Venenatis); the Dagannoth Kings task, which none is named like, opens Dagannoth
// Prime's setup and shows his icon, the icon of the setup that opens.
function bossMark(task) {
  if (task.tier !== 'boss' || !isText(task.activityId) || !task.activityId.startsWith(BOSS_PREFIX)) return '';
  const icon = bossIconOf(task.activityId.slice(BOSS_PREFIX.length));
  return icon === null ? '' : html`<span class="task-boss-icon" aria-hidden="true">${bossIconImg(icon)}</span>`;
}

// A task, or a boss task whose boss is not known yet: its name, what is left, the tier in words
// where it has one, the facts, the unlocks, and the sentence about the delay of RuneLite's
// settings where the task came from them.
function taskBody(view, task, name, now) {
  const tier = tierText(task);
  return html`<div class="task-head">${bossMark(task)}<div class="task-name">${name}</div><div class="task-left">${leftText(task.amount, task.initialAmount)}</div></div>${
    tier === null ? '' : html`<div class="task-tier">${tier}</div>`
  }${facts(view, task)}${unlocks(view)}${task.canLag === true ? reasonLine(reason('SLAYER_LAG'), now) : ''}`;
}

// Whether the view holds a task that has a setup: one the account has, with an activity.
const withSetupOf = (view, task) => view.state === 'task' && isText(task?.activityId);

// The chip of the Slayer data: only where it is older than a day.
const chipOf = (view, now) => (view.state !== 'noSection' && (isText(view.source) || Number.isFinite(view.at)) ? staleChip({ source: view.source, at: view.at }, now) : '');

// view: a SlayerView. now: epoch milliseconds, which the age of the Slayer data is measured
// against. Options:
//   setupButton  end a task that has a setup with the button "Open setup" (the global action
//                'open-slayer')
//   wiki         { label, url } of the page the task's Wiki button opens, for a task that has a
//                setup; url is one wikiPageUrl() gave
//   after        markup at the foot of the card, before its actions (the monsters of the task)
// → markup; nothing for a view that is none, or in a state it does not know.
export function taskCard(view, now, { setupButton = false, wiki = null, after = '' } = {}) {
  if (!isRecord(view)) return '';
  const task = isRecord(view.task) ? view.task : null;
  let body;
  if (view.state === 'noSection') body = emptyState(NOT_SYNCED_TITLE, NOT_SYNCED_TEXT);
  else if (view.state === 'noTask') body = html`<div class="task-head"><div class="task-name">${NO_TASK}</div></div>${facts(view, null)}${unlocks(view)}`;
  else if (view.state === 'bossUnnamed' && task !== null) body = taskBody(view, task, BOSS_UNNAMED, now);
  else if (view.state === 'task' && task !== null) body = taskBody(view, task, task.name ?? '', now);
  else return '';

  const withSetup = withSetupOf(view, task);
  const setup = setupButton === true && withSetup
    ? html`<div class="task-actions"><button type="button" class="btn btn-primary" data-action="open-slayer">${OPEN_SETUP}</button></div>`
    : '';
  // The way to the wiki stands at the head of the card, as the Wiki button of a boss does.
  const page = withSetup && isRecord(wiki) && isText(wiki.url) && isText(wiki.label)
    ? html`<button type="button" class="btn btn-sm" data-action="open-external" data-url="${wiki.url}" title="${wiki.label} on the wiki">Wiki</button>`
    : '';
  const chip = chipOf(view, now);
  return html`<section class="card task-card"><div class="card-header"><div class="card-title">${TITLE}</div>${
    chip === '' && page === '' ? '' : html`<div class="task-card-end">${chip}${page}</div>`
  }</div>${body}${after}${setup}</section>`;
}

// The hint of Getting there (SlayerView.travelHint, ROUTE_HINT): the suggested way to the task's
// first place, as a quiet line after the facts. Nothing without one.
function travelHintOf(view, now) {
  const line = isRecord(view.travelHint) ? quietReasonLine(view.travelHint, now) : '';
  return line === '' ? '' : html`<div class="task-strip-hint">${line}</div>`;
}

// view: a SlayerView. now: epoch milliseconds. → the task as one line, for the Dashboard: its
// name (with the icon of a boss task), what is left, the location and the master, the suggested
// way there where Getting there has one, and "Open setup" for a task that has a setup. Points, the
// streak and the unlocks stay on the Slayer view. Nothing for a view that is none, or in a state
// it does not know.
// Whether a task is a boss task whose boss is paid, so its setup and route are locked while the
// account is. UX only: the engines are the real gate (a slip here leaks nothing, it only leaves a
// button that lands on a nudge).
function lockedPaidBoss(task, unlocked) {
  if (unlocked !== false || !isRecord(task) || !isText(task.activityId) || !task.activityId.startsWith(BOSS_PREFIX)) return false;
  return !isTasteBoss(task.activityId.slice(BOSS_PREFIX.length));
}

// unlocked: whether the account has the paid version (default true); where it is false, a paid
// boss task shows neither "Open setup" nor the route hint.
export function taskStrip(view, now, unlocked = true) {
  if (!isRecord(view)) return '';
  const task = isRecord(view.task) ? view.task : null;
  let line;
  if (view.state === 'noSection') line = html`<span class="task-name">${NOT_SYNCED_TITLE}</span><span class="task-strip-note">${NOT_SYNCED_TEXT}</span>`;
  else if (view.state === 'noTask') line = html`<span class="task-name">${NO_TASK}</span>`;
  else if ((view.state === 'bossUnnamed' || view.state === 'task') && task !== null) {
    line = html`${bossMark(task)}<span class="task-name">${view.state === 'task' ? task.name ?? '' : BOSS_UNNAMED}</span><span class="task-left">${leftText(task.amount, task.initialAmount)}</span>${
      isText(task.location) ? fact('Location', task.location) : ''
    }${isText(task.master) ? fact('Master', task.master) : ''}`;
  } else return '';
  const locked = lockedPaidBoss(task, unlocked);
  const setup = withSetupOf(view, task) && !locked ? html`<button type="button" class="btn btn-primary btn-sm" data-action="open-slayer">${OPEN_SETUP}</button>` : '';
  return html`<section class="card task-strip" aria-label="${TITLE}"><span class="task-strip-label">${TITLE}</span>${line}${locked ? '' : travelHintOf(view, now)}<span class="task-strip-end">${chipOf(view, now)}${setup}</span></section>`;
}
