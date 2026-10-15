// Requirement lines (the stage 3b part 1 plan, 5.10): the leaves of a goal as its page lists them,
// each with its sentence (reqReason of the main process), the notes the wiki gives beside it
// (DIARY_LEVELS_NOTE, REQ_BOOSTABLE, REQ_TO_START) and, beside a leaf only the user can answer,
// "I have this" (a mark not held) or "Undo" (a mark held). The leaves of advice (`soft`, as a boss's
// recommended levels and a quest's lines of "ability to …") stand under a heading of their own, after
// what is required. Every sentence is a reason of the catalogue; the words here are labels.
import '../styles/progress.css';
import { html } from '../html.js';
import { quietReasonLine, reasonLine } from './reasonLine.js';

// The labels of the two positions of a mark, and the heading of the advice.
export const MARK_LABELS = Object.freeze({ yes: 'I have this', undo: 'Undo' });
export const SOFT_TITLE = 'Advice, not required';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';

// A mark as a leaf or a goal carries it ({ id, have }), or null for anything else.
export const markOf = (value) => (isRecord(value) && isText(value.id) && typeof value.have === 'boolean' ? value : null);

// The button of a mark: the action progress-mark with the mark's id, and whether it is stored ('yes',
// "I have this") or taken back ('undo', "Undo"). id: its own id, so the keyboard focus stays on it
// when the view is shown again around it and the label of the other position takes its place; null
// for none.
export function markButton(mark, id = null) {
  const held = mark.have === true;
  return html`<button type="button" class="btn btn-sm goal-mark"${isText(id) ? html` id="${id}"` : ''} data-action="progress-mark" data-mark="${mark.id}" data-have="${held ? 'undo' : 'yes'}">${held ? MARK_LABELS.undo : MARK_LABELS.yes}</button>`;
}

// leaves: the leaves of a goal (GoalRow.leaves, 5.6). → the ids of the marks they offer, held or not:
// the only ids "I have this" and "Undo" of these lines may send.
export function leafMarks(leaves) {
  return listOf(leaves).map((leaf) => markOf(leaf?.mark)).filter((mark) => mark !== null).map((mark) => mark.id);
}

// One leaf: its sentence, its notes quietly under it, and its mark. i: its place among the leaves.
function leafLine(leaf, i, now, prefix) {
  const mark = markOf(leaf.mark);
  const notes = listOf(leaf.notes).map((note) => quietReasonLine(note, now)).filter((line) => line !== '');
  return html`<div class="goal-req"><div class="goal-req-main">${reasonLine(leaf.reason, now)}${mark === null ? '' : markButton(mark, `${prefix}-mark-${i}`)}</div>${
    notes.length === 0 ? '' : html`<div class="goal-req-notes">${notes}</div>`
  }</div>`;
}

// leaves: the leaves of a goal, in tree order. now: what an age is measured against. prefix: what the
// ids of the marks start with, so two lists on one page have ids of their own.
// → markup: the required leaves, then the advice under its heading; nothing for no leaf.
export function reqLines(leaves, now, { prefix = 'req' } = {}) {
  const all = listOf(leaves).filter(isRecord);
  const line = (leaf) => leafLine(leaf, all.indexOf(leaf), now, prefix);
  const hard = all.filter((leaf) => leaf.soft !== true);
  const soft = all.filter((leaf) => leaf.soft === true);
  return html`${hard.length === 0 ? '' : html`<div class="goal-reqs">${hard.map(line)}</div>`}${
    soft.length === 0 ? '' : html`<div class="goal-sub">${SOFT_TITLE}</div><div class="goal-reqs">${soft.map(line)}</div>`
  }`;
}
