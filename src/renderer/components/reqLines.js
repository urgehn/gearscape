// Requirement lines (the stage 3b part 1 plan, 5.10): the leaves of a goal as its page lists them,
// each with its sentence (reqReason of the main process), the notes the wiki gives beside it
// (DIARY_LEVELS_NOTE, REQ_BOOSTABLE, REQ_TO_START) and, beside a leaf only the user can answer,
// "I have this" (a mark not held) or "Undo" (a mark held). The leaves of advice (`soft`, as a boss's
// recommended levels and a quest's lines of "ability to …") stand under a heading of their own, after
// what is required. The alternatives of a choice that is not met (a leaf's `choice`) stand together
// under the choice's own sentence, one of them being enough (the review of stage 3b part 1, finding 2).
// Every sentence is a reason of the catalogue; the words here are labels.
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
// quiet: the sentence too is quiet, its source a mark (a list), not a tag (a page).
function leafLine(leaf, i, now, prefix, quiet) {
  const mark = markOf(leaf.mark);
  const notes = listOf(leaf.notes).map((note) => quietReasonLine(note, now)).filter((line) => line !== '');
  return html`<div class="goal-req"><div class="goal-req-main">${quiet ? quietReasonLine(leaf.reason, now) : reasonLine(leaf.reason, now)}${mark === null ? '' : markButton(mark, `${prefix}-mark-${i}`)}</div>${
    notes.length === 0 ? '' : html`<div class="goal-req-notes">${notes}</div>`
  }</div>`;
}

// leaves: leaves in tree order. line: (leaf) → its markup. → the markup of each leaf outside every
// choice, and of each choice that is not met: its heading, then its alternatives.
function grouped(leaves, line, now, quiet) {
  const parts = [];
  let open = null;
  for (const leaf of leaves) {
    const choice = isRecord(leaf.choice) && isText(leaf.choice.key) ? leaf.choice : null;
    if (choice === null) {
      open = null;
      parts.push({ line: line(leaf) });
      continue;
    }
    if (open === null || open.key !== choice.key) {
      open = { key: choice.key, reason: isRecord(choice.reason) ? choice.reason : null, lines: [] };
      parts.push(open);
    }
    open.lines.push(line(leaf));
  }
  const heading = (said) => (said === null ? '' : quiet ? quietReasonLine(said, now) : reasonLine(said, now));
  return parts.map((part) => (part.lines === undefined ? part.line
    : html`<div class="goal-req-choice">${heading(part.reason)}<div class="goal-reqs goal-req-alts">${part.lines}</div></div>`));
}

// leaves: the leaves of a goal, in tree order. now: what an age is measured against. prefix: what the
// ids of the marks start with, so two lists on one page have ids of their own. quiet: true in a list
// (the tabs of Quests & Diaries), where a tag behind every line is noise; the page of a step says them
// in full.
// → markup: the required leaves, then the advice under its heading; nothing for no leaf.
export function reqLines(leaves, now, { prefix = 'req', quiet = false } = {}) {
  const all = listOf(leaves).filter(isRecord);
  const line = (leaf) => leafLine(leaf, all.indexOf(leaf), now, prefix, quiet === true);
  const hard = all.filter((leaf) => leaf.soft !== true);
  const soft = all.filter((leaf) => leaf.soft === true);
  return html`${hard.length === 0 ? '' : html`<div class="goal-reqs">${grouped(hard, line, now, quiet === true)}</div>`}${
    soft.length === 0 ? '' : html`<div class="goal-sub">${SOFT_TITLE}</div><div class="goal-reqs">${grouped(soft, line, now, quiet === true)}</div>`
  }`;
}
