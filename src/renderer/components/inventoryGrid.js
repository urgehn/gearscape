// Inventory grid: one wiki inventory, drawn as the wiki lays it out. The 28 slots stay in
// wiki order; nothing is rearranged or re-planned. Each cell shows its item (what was chosen
// for it, when something was), a mark for what the synced bank holds of it, and its reason
// sentence as the title. Under the grid stand what the wiki lists past the 28 slots, one line
// per item with what is held and what is needed, the warnings, and the rune pouch.
//
// An inventory that was not annotated (the bank is unknown, or the item names have not been
// downloaded) is drawn as the wiki writes it and says nothing about the account.
import '../styles/blocks.css';
import '../styles/setup.css';
import { formatNumber } from '../../shared/format.js';
import { html, raw } from '../html.js';
import { itemIcon } from './itemIcon.js';
import { isLive } from './liveGear.js';
import { reasonLine, reasonText } from './reasonLine.js';

const NO_ITEM_NAMES = 'Item names are not downloaded yet, so this inventory is shown as the wiki writes it.';

// status: [class, what the mark says to someone who does not see it, the mark]. The classes
// are written out in full: the stylesheet check looks for each name in the source. The
// inventory panel of the setup doll (invPanel.js) marks its cells with the same. A switch is one
// GearScape adds to the wiki's grid of "Void with switches" (the set alternative plan, D28): "+",
// the sign the wiki writes before a switch, which no arrow is, so it is told from the substitute's
// at the smallest size.
export const STATUSES = {
  owned: ['inv-owned', 'found', raw('&#10003;')],
  partial: ['inv-partial', 'partly found', raw('&#189;')],
  otherDose: ['inv-other-dose', 'other dose', raw('&#8776;')],
  substitute: ['inv-substitute', 'substitute', raw('&#8644;')],
  placeholder: ['inv-placeholder', 'placeholder', raw('&#9671;')],
  missing: ['inv-missing', 'not found', raw('&#10007;')],
  unresolved: ['inv-unresolved', 'not matched', raw('?')],
  // More to heal with in a slot that has nothing of its own to hold (INV_SPARE).
  spare: ['inv-substitute', 'more healing', raw('&#8644;')],
  // What GearScape packs from the bank in a slot the wiki leaves free (the full trip, TRIP_SLOT): the mark of
  // the spare slot, which it is one of.
  trip: ['inv-substitute', 'from your bank', raw('&#8644;')],
  switch: ['inv-switch', 'switch', raw('+')],
};

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object';
const statusOf = (key) => (typeof key === 'string' && Object.hasOwn(STATUSES, key) ? STATUSES[key] : null);

const mark = ([, text, sign]) => html`<span class="inv-mark" role="img" aria-label="${text}">${sign}</span>`;
// "have / need". A count that is not known is a dash, never 0.
const counts = (have, need) => `${formatNumber(have)} / ${formatNumber(need)}`;

// The amount a cell draws: the one the wiki gives, or the stack a switch GearScape adds holds. A
// weapon or a shield GearScape adds is one item (the set alternative plan, D25), drawn as the wiki
// draws a cell it gives no amount for: without one. → an amount, or null for none.
export function amountOf(cell) {
  const qty = Number.isInteger(cell?.qty) ? cell.qty : null;
  return isRecord(cell?.switchOf) && cell.switchOf.part !== 'ammo' && qty === 1 ? null : qty;
}

// What a cell is shown by: the item chosen for it, else its own item. A class placeholder
// nothing was chosen for is shown by its words ("any good food"), and a cell that names no
// item by the text the wiki wrote. → { name, image }
export function shownOf(cell) {
  const shown = cell.chosen ?? (cell.ref?.kind === 'text' ? null : cell.ref) ?? null;
  return shown ? { name: shown.wikiName, image: shown.image } : { name: cell.clsText ?? cell.raw ?? '', image: null };
}

// The id of the item a cell is shown by: the one chosen for it, else its own, but never a text
// placeholder's. Used to tell whether the player has that exact item on them (liveGear.js).
export const cellId = (cell) => cell?.chosen?.id ?? (cell?.ref?.kind === 'text' ? null : cell?.ref?.id) ?? null;

function box(cell, now) {
  if (!isRecord(cell)) return html`<div class="inv-cell inv-cell-empty"></div>`;
  const { name, image } = shownOf(cell);
  const status = statusOf(cell.status);
  const sentence = reasonText(cell.reason, now);
  return html`<div class="inv-cell${status === null ? '' : ` ${status[0]}`}${
    cell.reason?.severity === 'warn' ? ' inv-warn' : ''
  }${isLive(cellId(cell)) ? ' inv-live' : ''}" title="${sentence === '' ? name : sentence}">${
    typeof image === 'string' && image !== '' ? itemIcon({ name, image }) : html`<span class="inv-text">${name}</span>`
  }${status === null ? '' : mark(status)}${
    amountOf(cell) === null ? '' : html`<span class="inv-amount">${formatNumber(amountOf(cell))}</span>`
  }${cell.noted === true ? html`<span class="inv-noted">noted</span>` : ''}</div>`;
}

// One line per item of the inventory: its picture, what is held of it, what the wiki packs, and
// why. A line that counts nothing (a substitute of "From my bank", foundOnly.js) has no count; one of
// what the trip packs says how many slots it takes ("× 15").
const slotsOf = (line) => (Number.isInteger(line?.n) && line.n > 1 ? html`<span class="inv-count">× ${formatNumber(line.n)}</span>` : '');
function linesOf(lines, now) {
  if (lines.length === 0) return '';
  return html`<ul class="inv-lines">${lines.map((line) => {
    const status = statusOf(line?.status);
    // The item's picture, where it has one, so a line is found by it as well as by its name.
    const image = line?.ref?.image;
    return html`<li class="inv-line${status === null ? '' : ` ${status[0]}`}${isLive(line?.ref?.id) ? ' inv-live' : ''}">${status === null ? '' : mark(status)}${
      typeof image === 'string' && image !== '' ? itemIcon({ name: line.ref.wikiName, image }) : ''
    }<span class="inv-name">${
      line?.ref?.wikiName ?? line?.clsText ?? ''
    }</span>${Number.isInteger(line?.need) ? html`<span class="inv-count">${counts(line.have, line.need)}</span>` : slotsOf(line)}${reasonLine(line?.reason, now)}</li>`;
  })}</ul>`;
}

// The warnings of the cells. Cells that name the same item carry the same warning: it is said once.
function warningsOf(cells, now) {
  const said = new Set();
  const lines = [];
  for (const cell of cells) {
    const sentence = reasonText(cell?.warning, now);
    if (sentence === '' || said.has(sentence)) continue;
    said.add(sentence);
    lines.push(reasonLine(cell.warning, now));
  }
  return lines.length === 0 ? '' : html`<div class="inv-warnings">${lines}</div>`;
}

// The runes the wiki puts in the pouch. Annotated, each with what is held and what is needed,
// and the pouch that was found; else with the wiki's amounts alone.
function pouchOf(pouch, annotated, now) {
  if (!isRecord(pouch)) return '';
  const found =
    pouch.pouchFound === 'divine' ? ['Divine rune pouch', STATUSES.owned]
      : pouch.pouchFound === 'rune' ? ['Rune pouch', STATUSES.owned]
        : pouch.pouchFound === false ? ['Rune pouch', STATUSES.missing]
          : null;
  return html`<div class="inv-pouch"><div class="setup-sub">Rune pouch</div>${reasonLine(pouch.reason, now)}<ul class="inv-runes">${
    listOf(pouch.runes).map((rune) => html`<li class="inv-rune${isLive(rune?.ref?.id) ? ' inv-live' : ''}">${itemIcon({ name: rune?.ref?.wikiName, image: rune?.ref?.image })}<span class="inv-name">${
      rune?.ref?.wikiName ?? ''
    }</span><span class="inv-count">${annotated ? counts(rune?.have, rune?.need) : formatNumber(rune?.need)}</span></li>`)
  }</ul>${
    annotated && found !== null
      ? html`<div class="inv-pouch-item ${found[1][0]}"><span class="inv-name">${found[0]}</span>${mark(found[1])}</div>`
      : ''
  }</div>`;
}

// inventory: an InventoryResult. now: epoch milliseconds, for a sentence that states an age.
// → markup; nothing for an inventory that is none.
export function inventoryGrid(inventory, now) {
  if (!isRecord(inventory) || !Array.isArray(inventory.cells)) return '';
  const annotated = inventory.annotated === true;
  const overflow = listOf(inventory.overflow);
  return html`<div class="inv">${
    // An unknown bank needs no line here: the setup above already says so.
    inventory.why === 'noItemIndex' ? html`<div class="note-box">${NO_ITEM_NAMES}</div>` : ''
  }<div class="inv-grid ${inventory.orient === 'h' ? 'inv-grid-h' : 'inv-grid-v'}">${inventory.cells.map((cell) => box(cell, now))}</div>${
    overflow.length === 0
      ? ''
      : html`<div class="inv-overflow"><div class="setup-sub">Also listed by the wiki</div><div class="inv-row">${overflow.map((cell) => box(cell, now))}</div></div>`
  }${linesOf(listOf(inventory.lines), now)}${warningsOf([...inventory.cells, ...overflow], now)}${pouchOf(inventory.runePouch, annotated, now)}</div>`;
}
