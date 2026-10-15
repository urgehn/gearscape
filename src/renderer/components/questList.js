// The Quests tab of Quests & Diaries (the stage 3b part 1 plan, 5.10, D9, D10, D28): what the sync does
// not say, the quests finished and the quest points held ("at least" where a count is a lower bound,
// "not known" where there is none), then every quest in the order and with the filter chosen: its
// title, which opens its page, its state as a word, its difficulty and length, what of its requirement
// is missing or not known, and, only beside a quest whose state the sync does not give, the select of
// its state by hand. Every sentence is a reason of the catalogue; the words here are headings, labels
// of controls and of states.
import '../styles/progress.css';
import { formatNumber } from '../../shared/format.js';
import { byName } from '../../shared/progress/rank.js';
import { reason } from '../../shared/setup/reasons.js';
import { datasetLabel } from '../datasetLabels.js';
import { html } from '../html.js';
import { questStateSelect } from './goalRow.js';
import { quietReasonLine, reasonList } from './reasonLine.js';

// The orders of the list and its filters, as their positions name them; the first of each is the one
// in effect while none is chosen.
export const QUEST_ORDERS = Object.freeze([['guide', 'Optimal quest guide order'], ['name', 'A–Z'], ['state', 'State']]);
export const QUEST_FILTERS = Object.freeze([['open', 'Not finished'], ['all', 'All quests']]);
// The states of a quest as a row says them; a quest of no known state reads "Not known".
export const QUEST_STATE_LABELS = Object.freeze({ NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', FINISHED: 'Finished' });
const UNKNOWN_STATE = 'Not known';
// Written out in full: the stylesheet check looks for each class name in the source.
const STATE_BADGES = { NOT_STARTED: 'badge-muted', IN_PROGRESS: 'badge-orange', FINISHED: 'badge-green' };
// The order "State": what is under way first, then what is not started, not known, and done.
const STATE_ORDER = ['IN_PROGRESS', 'NOT_STARTED', null, 'FINISHED'];
const NOT_KNOWN = 'not known';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const records = (value) => listOf(value).filter(isRecord);
const pick = (options, value) => (options.some(([id]) => id === value) ? value : options[0][0]);

// → the order and the filter in effect: those given where they are of the lists above, else the first.
export const orderOf = (value) => pick(QUEST_ORDERS, value);
export const filterOf = (value) => pick(QUEST_FILTERS, value);

const stateOf = (row) => (Object.hasOwn(QUEST_STATE_LABELS, row.state ?? '') ? row.state : null);

// view: a QuestsView. { order, filter }: as the state holds them. → its rows as the list shows them:
// the filter "Not finished" leaves out the quests known finished (a quest of no known state stays);
// the guide's order is the view's own, A–Z by the name the views sort by, "State" by STATE_ORDER and
// the guide's order inside each state.
export function shownQuests(view, { order = null, filter = null } = {}) {
  const rows = records(view?.rows);
  const kept = filterOf(filter) === 'open' ? rows.filter((row) => stateOf(row) !== 'FINISHED') : rows;
  const place = new Map(rows.map((row, i) => [row, i]));
  switch (orderOf(order)) {
    case 'name': return kept.toSorted((a, b) => byName(String(a.name ?? ''), String(b.name ?? '')) || place.get(a) - place.get(b));
    case 'state': return kept.toSorted((a, b) => STATE_ORDER.indexOf(stateOf(a)) - STATE_ORDER.indexOf(stateOf(b)) || place.get(a) - place.get(b));
    default: return kept;
  }
}

// The parts the three tabs share (diaryList.js and caList.js draw them too).
// A count that is not known: its label and "not known", never 0.
export const unknownCount = (label) => html`<div class="progress-unknown"><span class="stat-label">${label}</span><span class="progress-unknown-value">${NOT_KNOWN}</span></div>`;

// What the app says about its own data above a tab: which wiki datasets it reads have not arrived.
export function datasetNotice(missing) {
  const names = listOf(missing).map(datasetLabel).join(', ');
  return names === '' ? '' : html`<div class="note-box">Some wiki data is not downloaded yet: ${names}. This page may be incomplete. Check the connection, then use Update wiki data under Settings.</div>`;
}

// The count of what a card holds, quietly after its title.
export const cardCount = (n) => html`<span class="card-count">${formatNumber(n)}</span>`;

// The quests finished and the quest points held: the catalogue's sentences, which say "at least" of a
// lower bound, or "not known".
function totals(view, now) {
  const lines = records(view.totals?.lines);
  const line = (code, label) => {
    const found = lines.find((entry) => entry.code === code);
    return found === undefined ? unknownCount(label) : reasonList([found], now);
  };
  return html`<section class="card quest-totals"><div class="card-header"><div class="card-title">Your quests</div></div><div class="quest-total-list">${line('QUEST_FINISHED', 'Quests finished')}${line('QUEST_POINTS_HELD', 'Quest points')}</div></section>`;
}

// A switch of positions in a track, the one in effect pressed; each position has an id, so the
// keyboard focus stays on it when the view is shown again.
function switchOf(label, options, chosen, action, field) {
  return html`<div class="boss-sort" role="group" aria-label="${label}"><span class="boss-sort-label">${label}</span><div class="boss-sort-track">${options.map(
    ([id, name]) => html`<button type="button" class="setup-seg" id="${action}-${id}" data-action="${action}" data-${field}="${id}" aria-pressed="${id === chosen ? 'true' : 'false'}">${name}</button>`,
  )}</div></div>`;
}

// One quest: its title (which opens its page), its state as a word, then quietly its difficulty and
// length, what of its requirement is missing or not known (not for a quest finished), its notes, and
// the select of its state where the sync gives none.
function questRow(row, i, now) {
  const state = stateOf(row);
  const word = state === null ? UNKNOWN_STATE : QUEST_STATE_LABELS[state];
  const badge = state === null ? 'badge-muted' : STATE_BADGES[state];
  const lines = [
    isText(row.difficulty) && isText(row.length) ? reason('QUEST_LENGTH', { difficulty: row.difficulty, length: row.length }) : null,
    state === 'FINISHED' ? null : row.line,
    ...listOf(row.notes),
  ].filter(isRecord).map((entry) => quietReasonLine(entry, now)).filter((entry) => entry !== '');
  const control = row.settable === true && isText(row.name) ? questStateSelect(row.name, row.name, `quest-state-${i}`, state ?? '') : '';
  return html`<div class="goal-row quest-row"><div class="goal-head"><button type="button" class="goal-name" id="quest-name-${i}" data-action="quests-open" data-goal="${row.goalId}">${row.name}</button><span class="badge ${badge}">${word}</span></div>${
    lines.length === 0 ? '' : html`<div class="goal-lines">${lines}</div>`
  }${control === '' ? '' : html`<div class="goal-control">${control}</div>`}</div>`;
}

// view: a QuestsView (5.7). state: { now, order, filter }. → the body of the Quests tab: the notice of
// wiki data not downloaded, the notes, the totals, and the card of the quests with the two switches.
export function questList(view, state = {}) {
  const { now } = state;
  const order = orderOf(state.order);
  const filter = filterOf(state.filter);
  const rows = shownQuests(view, { order, filter });
  const notes = reasonList(view?.notes, now);
  return html`${datasetNotice(view?.missing)}${notes === '' ? '' : html`<div class="progress-notes">${notes}</div>`}${totals(view ?? {}, now)}<section class="card quest-list" id="quest-list"><div class="card-header"><div class="card-title">Quests${cardCount(rows.length)}</div></div><div class="progress-bar">${switchOf('Order', QUEST_ORDERS, order, 'quests-order', 'order')}${switchOf('Show', QUEST_FILTERS, filter, 'quests-filter', 'filter')}</div>${
    rows.length === 0 ? '' : html`<div class="goal-rows">${rows.map((row, i) => questRow(row, i, now))}</div>`
  }</section>`;
}

// view: a QuestsView. state: { order, filter }. → the names of the quests whose state select the list
// shows: the only ones a state set by hand is sent for from the list.
export function settableShown(view, state = {}) {
  return new Set(shownQuests(view, state).filter((row) => row.settable === true && isText(row.name)).map((row) => row.name));
}
