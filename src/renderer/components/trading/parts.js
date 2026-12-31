// The small pieces the parts of GE Trading share: amounts in words, a box with one figure, the two
// confidence labels, a field, and what a refused change is called.
import { formatAge, formatGp, formatNumber } from '../../../shared/format.js';
import { html } from '../../html.js';

export const percent = (fraction) => `${(fraction * 100).toFixed(1)}%`;
export const gp = (value) => `${formatNumber(value)} gp`;
// Rounded, with the exact amount under the pointer.
export const exact = (value) => html`<span title="${gp(value)}">${formatGp(value)}</span>`;
export const stat = (label, value, sub, tone = '') => html`<div class="stat-box"><div class="stat-label">${label}</div><div class="stat-val${tone}">${value}</div><div class="stat-sub">${sub}</div></div>`;
export const note = (title, text) => html`<div class="note-box" role="status"><strong>${title}.</strong> ${text}</div>`;

// A profit or a loss: its sign and its colour both say which.
export const toneOf = (value) => (value > 0 ? ' getrade-up' : value < 0 ? ' getrade-down' : '');
export const signed = (value) => html`<span title="${gp(value)}">${value > 0 ? '+' : ''}${formatGp(value)}</span>`;

const LEVELS = { high: ['High', 'badge-green'], medium: ['Medium', 'badge-orange'], low: ['Low', 'badge-muted'] };
export function levelBadge(level) {
  const [word, badge] = LEVELS[level] ?? LEVELS.low;
  return html`<span class="badge ${badge}">${word}</span>`;
}

// What speaks for a thing and against it. The mark is said in words to a screen reader.
const point = ({ good, text }) => html`<li class="getrade-point ${good ? 'is-good' : 'is-bad'}"><span class="getrade-mark" role="img" aria-label="${good ? 'For it' : 'Against it'}">${good ? '✓' : '!'}</span> ${text}</li>`;
export const confidence = (label, title, { level, factors }) => html`<div class="getrade-confidence"><h4 class="getrade-sub" title="${title}">${label} ${levelBadge(level)}</h4><ul class="getrade-points">${factors.map(point)}</ul></div>`;

export const lastTrades = ({ highAgeMs, lowAgeMs }, asOf, now) => {
  const age = (ms) => (Number.isFinite(ms) && Number.isFinite(asOf) ? formatAge(asOf - ms, now) : 'at an unknown time');
  return `Last bought ${age(highAgeMs)}, last sold ${age(lowAgeMs)}`;
};

// A text field with its name above it. A text field, not a number one: the view can be written anew while
// it is typed in, and only a text field keeps its caret through that.
export const field = ({ id, label, value, enter, hint = '' }) => html`<label class="getrade-filter">${label}<input type="text" inputmode="decimal" class="input-full" id="${id}" data-input="${id}" data-enter="${enter}" autocomplete="off" spellcheck="false" value="${value}">${hint === '' ? '' : html`<span class="getrade-hint">${hint}</span>`}</label>`;

// about: what it is for, said to a screen reader after the label, where the same label stands there many times.
export const button = (action, label, { id = action, primary = false, danger = false, small = false, data = {}, about = null } = {}) =>
  html`<button type="button" class="btn${small ? ' btn-sm' : ''}${primary ? ' btn-primary' : ''}${danger ? ' btn-danger' : ''}" id="${id}" data-action="${action}"${Object.entries(data).map(([key, value]) => html` data-${key}="${value}"`)}${about === null ? '' : html` aria-label="${label}, ${about}"`}>${label}</button>`;

// Why a trade that was written down by hand could not be deleted, by the code the main process gives.
const PROBLEMS = {
  'no-trade': 'This trade is no longer there.',
  'newer-file': 'These trades were saved by a newer version of PvMCore. Update PvMCore to change them.',
  'not-saved': 'It could not be saved on this computer, so nothing was changed. Try again.',
};
export const problemText = (code) => PROBLEMS[code] ?? 'That did not work, and nothing was changed. Try again.';
export const problem = (code) => (code === undefined ? '' : html`<div class="note-box getrade-problem" role="alert">${problemText(code)}</div>`);
