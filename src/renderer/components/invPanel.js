// Inventory panel: one wiki inventory drawn as the wiki draws it in a setup (the setup doll,
// setupDoll.js). The 28 slots of the game's inventory, four across (seven where the wiki lays
// the inventory on its side), each with its item's icon, the amount of a stack and the mark of
// what the synced bank holds of it; what the wiki lists past the 28; the warnings; and the rune
// pouch with the icons of its runes. Nothing is rearranged or re-planned: the cells stay in
// wiki order and carry what inventoryGrid() shows, with the reason of a cell in its card.
//
// An inventory that was not annotated (the bank is unknown, or the item names have not been
// downloaded) is drawn as the wiki writes it and marks nothing.
import '../styles/blocks.css';
import '../styles/doll.css';
import { formatNumber } from '../../shared/format.js';
import { html } from '../html.js';
import { STATUSES, shownOf } from './inventoryGrid.js';
import { itemIcon } from './itemIcon.js';
import { quietReasonLine, reasonText } from './reasonLine.js';
import { describedBy, tipCard, tipFor } from './tipCard.js';

const NO_ITEM_NAMES = 'Item names are not downloaded yet, so this inventory is shown as the wiki writes it.';

// What a status of a cell is called on its card: a key of TIP_STATES.
const TIP_STATE_OF = {
  owned: 'found',
  partial: 'partial',
  otherDose: 'otherDose',
  substitute: 'substitute',
  placeholder: 'placeholder',
  missing: 'missing',
  unresolved: 'unresolved',
};

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object';
const statusOf = (key) => (typeof key === 'string' && Object.hasOwn(STATUSES, key) ? STATUSES[key] : null);
const hasImage = (image) => typeof image === 'string' && image !== '';

// The amount of a stack as the game writes it on the item: in full below 100,000, then in
// thousands, from ten million in millions. The card says it in full.
export function stackText(qty) {
  if (!Number.isInteger(qty) || qty < 0) return '';
  if (qty < 100000) return String(qty);
  if (qty < 10000000) return `${Math.floor(qty / 1000)}K`;
  return `${Math.floor(qty / 1000000)}M`;
}

// The mark of a status, for the eye: the card of the item names the status in words.
const mark = ([, , sign]) => html`<span class="inv-mark" aria-hidden="true">${sign}</span>`;

// One slot. key: the id of its card. A slot that holds nothing is a slot and no more.
function slot(cell, key, now) {
  if (!isRecord(cell)) return html`<div class="inv-slot inv-slot-empty"></div>`;
  const { name, image } = shownOf(cell);
  const status = statusOf(cell.status);
  // An edge for a warning of its own (a potion that protects only with a shield, say). What
  // was not found is said by its mark.
  const warned = reasonText(cell.warning, now) !== '';
  const amount = stackText(cell.qty);
  const states = [TIP_STATE_OF[cell.status], warned ? 'warning' : null].filter(Boolean);
  const qty = Number.isInteger(cell.qty) ? `\u00d7 ${formatNumber(cell.qty)}${cell.noted === true ? ' noted' : ''}` : cell.noted === true ? 'noted' : '';
  const card = tipCard(key, {
    icon: itemIcon({ name, image }),
    name,
    qty,
    states,
    body: [quietReasonLine(cell.reason, now), quietReasonLine(cell.warning, now)],
  });
  return html`<div class="inv-slot${status === null ? '' : ` ${status[0]}`}${warned ? ' inv-warn' : ''}" ${tipFor(key)}><span class="inv-hit" tabindex="0" role="img" aria-label="${name}" ${describedBy(key)}>${
    hasImage(image) ? itemIcon({ name, image }) : html`<span class="inv-text">${name}</span>`
  }${amount === '' ? '' : html`<span class="inv-stack">${amount}</span>`}${cell.noted === true ? html`<span class="inv-note-mark">noted</span>` : ''}${
    status === null ? '' : mark(status)
  }</span>${card}</div>`;
}

// The warnings of the cells, each once: cells that name the same item carry the same warning.
function warningsOf(cells, now) {
  const said = new Set();
  const lines = [];
  for (const cell of cells) {
    const sentence = reasonText(cell?.warning, now);
    if (sentence === '' || said.has(sentence)) continue;
    said.add(sentence);
    lines.push(quietReasonLine(cell.warning, now));
  }
  return lines.length === 0 ? '' : html`<div class="inv-panel-warnings">${lines}</div>`;
}

// The status of a rune: what was found against what the wiki puts in the pouch. Nothing where
// the inventory was not annotated or the count is not known.
function runeStatus(rune, annotated) {
  if (!annotated || !Number.isFinite(rune?.have) || !Number.isFinite(rune?.need)) return null;
  if (rune.have >= rune.need) return 'owned';
  return rune.have > 0 ? 'partial' : 'missing';
}

// The runes of the pouch, each in a round slot as the wiki draws them, with the pouch that was
// found. key: the start of the ids of their cards.
function pouchOf(pouch, annotated, key, now) {
  if (!isRecord(pouch) || listOf(pouch.runes).length === 0) return '';
  const found = !annotated ? null
    : pouch.pouchFound === 'divine' ? ['Divine rune pouch', 'owned']
      : pouch.pouchFound === 'rune' ? ['Rune pouch', 'owned']
        : pouch.pouchFound === false ? ['Rune pouch', 'missing']
          : null;
  const headKey = `${key}-pouch`;
  const head = html`<div class="inv-pouch-head" ${tipFor(headKey)}><span class="setup-sub inv-pouch-title" tabindex="0" ${describedBy(headKey)}>Rune pouch</span>${
    found === null ? '' : mark(STATUSES[found[1]])
  }${tipCard(headKey, { name: found === null ? 'Rune pouch' : found[0], states: found === null ? [] : [TIP_STATE_OF[found[1]]], body: quietReasonLine(pouch.reason, now) })}</div>`;
  return html`<div class="inv-pouch-row">${head}<div class="inv-pouch-runes">${listOf(pouch.runes).map((rune, i) => {
    const name = rune?.ref?.wikiName ?? '';
    const runeKey = `${key}-rune${i}`;
    const status = statusOf(runeStatus(rune, annotated));
    const counts = annotated
      ? html`<span class="tip-count"><span class="tip-count-label">found</span> ${formatNumber(rune?.have)}</span><span class="tip-count"><span class="tip-count-label">needed</span> ${formatNumber(rune?.need)}</span>`
      : html`<span class="tip-count"><span class="tip-count-label">needed</span> ${formatNumber(rune?.need)}</span>`;
    return html`<div class="inv-rune-slot${status === null ? '' : ` ${status[0]}`}" ${tipFor(runeKey)}><span class="inv-hit" tabindex="0" role="img" aria-label="${name}" ${describedBy(runeKey)}>${
      itemIcon({ name, image: rune?.ref?.image })
    }${Number.isInteger(rune?.need) ? html`<span class="inv-stack">${stackText(rune.need)}</span>` : ''}${status === null ? '' : mark(status)}</span>${
      tipCard(runeKey, { icon: itemIcon({ name, image: rune?.ref?.image }), label: 'Rune pouch', name, states: status === null ? [] : [TIP_STATE_OF[runeStatus(rune, annotated)]], body: html`<div class="tip-counts">${counts}</div>` })
    }</div>`;
  })}</div></div>`;
}

// inventory: an InventoryResult. now: epoch milliseconds, for a sentence that states an age.
// key: what the ids of the cards of this panel start with; unique on the page ('inv0', 'x2').
// → markup; nothing for an inventory that is none.
export function invPanel(inventory, now, key) {
  if (!isRecord(inventory) || !Array.isArray(inventory.cells)) return '';
  const annotated = inventory.annotated === true;
  const overflow = listOf(inventory.overflow);
  const prefix = `tip-${key}`;
  return html`<div class="inv-panel">${
    // An unknown bank needs no line here: the setup above already says so.
    inventory.why === 'noItemIndex' ? html`<div class="note-box">${NO_ITEM_NAMES}</div>` : ''
  }<div class="inv-pack ${inventory.orient === 'h' ? 'inv-pack-h' : 'inv-pack-v'}">${inventory.cells.map((cell, i) => slot(cell, `${prefix}-${i}`, now))}</div>${
    overflow.length === 0
      ? ''
      : html`<div class="inv-panel-more"><div class="setup-sub">Also listed by the wiki</div><div class="inv-pack-row">${overflow.map((cell, i) => slot(cell, `${prefix}-more${i}`, now))}</div></div>`
  }${pouchOf(inventory.runePouch, annotated, prefix, now)}${warningsOf([...inventory.cells, ...overflow], now)}</div>`;
}
