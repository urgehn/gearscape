// Tip card: what an item of a setup says while the pointer rests on it or the keyboard focus is
// on it (renderer/tooltips.js decides when). The card is written with the view, next to its
// item, as a popover that is out of the layout until it is shown.
//
// The card only lays out what it is given: its sentences are reasons of the catalogue, drawn
// by the caller; what it writes itself are the name of a slot and short labels of a state.
import '../styles/doll.css';
import { html } from '../html.js';

// The states an item can be marked with, as [class, label]. The classes are written out in
// full: the stylesheet check looks for each name in the source.
export const TIP_STATES = Object.freeze({
  found: ['tip-state-found', 'found'],
  lower: ['tip-state-partial', 'lower choice found'],
  missing: ['tip-state-missing', 'not found'],
  partial: ['tip-state-partial', 'partly found'],
  otherDose: ['tip-state-found', 'other dose'],
  substitute: ['tip-state-other', 'substitute'],
  placeholder: ['tip-state-other', 'placeholder'],
  unresolved: ['tip-state-unknown', 'not matched'],
  warning: ['tip-state-warning', 'warning'],
  estimate: ['tip-state-other', 'estimate'],
  required: ['tip-state-required', 'required'],
  // A pick of a Wilderness setup the game keeps when a player kills you, at GearScape's prices.
  kept: ['tip-state-kept', 'kept on death'],
  // A switch GearScape adds to the wiki's grid of "Void with switches" (the set alternative plan, D28).
  switch: ['tip-state-other', 'switch'],
  // More to heal with in a slot that has nothing of its own to hold (INV_SPARE).
  spare: ['tip-state-other', 'more healing'],
  // What GearScape packs from the bank in a slot of the full trip (TRIP_SLOT).
  trip: ['tip-state-other', 'from your bank'],
});

// → the attributes that tie an element to its card: the id of the card in data-tip, which
// renderer/index.js looks for, and in aria-describedby, which a screen reader reads.
export function tipFor(id) {
  return html`data-tip="${id}"`;
}

export function describedBy(id) {
  return html`aria-describedby="${id}"`;
}

// Whether what a card would say below the name is nothing: '' and lists of nothing. Markup made
// by html counts as something.
const isEmpty = (part) => part === '' || part === null || part === undefined || (Array.isArray(part) && part.every(isEmpty));

// The small labels of what an item is marked with. states: keys of TIP_STATES; unknown keys are
// left out, and each label is said once.
function stateChips(states) {
  const labels = [...new Set((Array.isArray(states) ? states : []).filter((key) => Object.hasOwn(TIP_STATES, key)))];
  if (labels.length === 0) return '';
  return html`<span class="tip-states">${labels.map((key) => html`<span class="tip-state ${TIP_STATES[key][0]}">${TIP_STATES[key][1]}</span>`)}</span>`;
}

// id: the id of the card. icon: the item's icon (markup). label: the name of the slot, or
// nothing. name: the item. qty: the amount of a stack, as text, or nothing. states: what the
// item is marked with (keys of TIP_STATES). body: the sentences and lists below the name
// (markup). → the card, hidden until renderer/index.js shows it.
export function tipCard(id, { icon = '', label = '', name = '', qty = '', states = [], body = '' } = {}) {
  return html`<div class="tip" id="${id}" role="tooltip" popover="manual"><div class="tip-head">${icon}<div class="tip-title">${
    label === '' ? '' : html`<span class="tip-label">${label}</span>`
  }<span class="tip-name">${name}${qty === '' ? '' : html` <span class="tip-qty">${qty}</span>`}</span>${stateChips(states)}</div></div>${
    isEmpty(body) ? '' : html`<div class="tip-body">${body}</div>`
  }</div>`;
}
