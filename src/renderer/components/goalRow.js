// One step of Next steps as a row (the stage 3b part 1 plan, 5.10): its title, which opens its page,
// a quiet label of its kind, and quietly the sentences the main process gave it: what is missing or not
// known (its line), whether the sync can say it is done (GOAL_STATE_UNKNOWN), its own facts (a quest's
// QUEST_LENGTH, a boss's kill count and rate, the Slayer task's amount), why it stands where it does
// (GOAL_WHY), what it leads to and what it gives. A step whose state the sync cannot give carries
// the control only the user can answer it with: a quest's state, or "I have this" of a diary tier or a
// milestone. The Dashboard draws the same rows. Every sentence is a reason of the catalogue; the words
// here are labels.
import '../styles/progress.css';
import { html } from '../html.js';
import { quietReasonLine } from './reasonLine.js';
import { markButton, markOf } from './reqLines.js';

// The kinds of a step as their label names them (GoalRow.type, 5.6).
export const GOAL_TYPE_LABELS = Object.freeze({
  quest: 'Quest',
  diary: 'Achievement Diary',
  ca: 'Combat Achievements',
  unlock: 'Unlock',
  bossLearn: 'Boss to learn',
  bossFarm: 'Boss to farm',
  skill: 'Skill',
  slayer: 'Slayer task',
});

// The states a quest can be set to by hand (D10), as the select names them; '' takes the state back.
export const QUEST_STATE_OPTIONS = Object.freeze([
  ['', 'Not set'],
  ['NOT_STARTED', 'Not started'],
  ['IN_PROGRESS', 'In progress'],
  ['FINISHED', 'Finished'],
]);
// The name of the input of that select, which the views that draw it define.
export const QUEST_STATE_INPUT = 'goal-quest-state';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);

// The dot before a title, tinted by the kind of the step. The classes stand written out so the
// stylesheet and the markup can be matched.
const STATUS_DOTS = Object.freeze({
  quest: 'goal-status-quest',
  diary: 'goal-status-diary',
  ca: 'goal-status-ca',
  unlock: 'goal-status-unlock',
  bossLearn: 'goal-status-bossLearn',
  bossFarm: 'goal-status-bossFarm',
  skill: 'goal-status-skill',
  slayer: 'goal-status-slayer',
});
const statusDot = (type) => html`<span class="goal-status ${typeof type === 'string' && Object.hasOwn(STATUS_DOTS, type) ? STATUS_DOTS[type] : 'goal-status-other'}" aria-hidden="true"></span>`;

// The label of a kind; a kind the app does not know has none.
const typeLabel = (type) => (typeof type === 'string' && Object.hasOwn(GOAL_TYPE_LABELS, type) ? GOAL_TYPE_LABELS[type] : '');

// The select of a quest's state: it is drawn only where the sync gives no state. title: the quest's
// name, which names the select to a screen reader. id: its own id, or null. value: the state set by
// hand ("Not set" for none, or for a value that is no state).
export function questStateSelect(name, title, id = null, value = '') {
  const chosen = QUEST_STATE_OPTIONS.some(([option]) => option === value) ? value : '';
  return html`<select class="input-full input-inline goal-state"${isText(id) ? html` id="${id}"` : ''} data-input="${QUEST_STATE_INPUT}" data-quest="${name}" aria-label="State of ${title}">${QUEST_STATE_OPTIONS.map(
    ([option, label]) => html`<option value="${option}"${option === chosen ? html` selected` : ''}>${label}</option>`,
  )}</select>`;
}

// The control of a step whose state the sync cannot give (GoalRow.control): a quest's state, or a
// mark. Nothing for any other step. id: the control's own id, or null.
export function goalControl(goal, id = null) {
  const control = goal?.control;
  if (!isRecord(control)) return '';
  if (control.kind === 'questState' && isText(control.name)) return questStateSelect(control.name, goal.title, id);
  const mark = control.kind === 'mark' ? markOf(control) : null;
  return mark === null ? '' : markButton(mark, id);
}

// What a step says of itself: its line, whether its state is known, and its own facts. The Slayer
// task says its own line (GOAL_SLAYER): "every requirement is met" says nothing of a task.
const ownLines = (goal) => [goal.type === 'slayer' ? null : goal.line, goal.state, ...listOf(goal.extra)].filter(isRecord);
// Why it stands where it does, what it leads to and what it gives.
const whyLines = (goal) => [goal.why, goal.leads, goal.rewards].filter(isRecord);

// The sentences of a step in the order its page says them.
export const goalLines = (goal) => [...ownLines(goal), ...whyLines(goal)];

const quietLines = (reasons, now, className) => {
  const lines = reasons.map((line) => quietReasonLine(line, now)).filter((line) => line !== '');
  return lines.length === 0 ? '' : html`<div class="${className}">${lines}</div>`;
};

// goal: a GoalRow. now: what an age is measured against. ids: { name, control } the ids of the title
// and of the control, where the view gives them (so the keyboard focus can be put back on them).
// advice: true where the view takes the marks of advice (Next steps): a step that only advice not
// known keeps out of Do now carries "I have this" of that advice (GoalRow.advice; the review of
// stage 3b part 1, finding 6), where it has no control of its own.
// What the step says of itself comes first; why it stands there, what it leads to and gives follow,
// a size smaller.
export function goalRow(goal, now, { ids = {}, advice = false } = {}) {
  const label = typeLabel(goal.type);
  const own = goalControl(goal, isText(ids.control) ? ids.control : null);
  const adviceMark = advice === true && own === '' ? markOf(goal?.advice) : null;
  const control = adviceMark === null ? own : markButton(adviceMark, isText(ids.control) ? ids.control : null);
  return html`<div class="goal-row"><div class="goal-head">${statusDot(goal.type)}<button type="button" class="goal-name"${isText(ids.name) ? html` id="${ids.name}"` : ''} data-action="open-goal" data-goal="${goal.id}">${goal.title}</button>${
    label === '' ? '' : html`<span class="goal-type">${label}</span>`
  }</div>${quietLines(ownLines(goal), now, 'goal-lines')}${quietLines(whyLines(goal), now, 'goal-why')}${control === '' ? '' : html`<div class="goal-control">${control}</div>`}</div>`;
}
