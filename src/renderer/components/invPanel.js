// Inventory panel: one wiki inventory drawn as the wiki draws it in a setup (the setup doll,
// setupDoll.js). The 28 slots of the game's inventory, four across (seven where the wiki lays
// the inventory on its side), each with its item's icon, the amount of a stack and the mark of
// what the synced bank holds of it; what the wiki lists past the 28; the warnings; and the rune
// pouch with the icons of its runes. Nothing is rearranged or re-planned: the cells stay in
// wiki order and carry what inventoryGrid() shows, with the reason of a cell and what is held
// of it against what the wiki packs in its card.
//
// An inventory that was not annotated (the bank is unknown, or the item names have not been
// downloaded) is drawn as the wiki writes it and marks nothing.
//
// The panel is one stop of the Tab key; the arrow keys move between its items (roving.js).
import '../styles/blocks.css';
import '../styles/doll.css';
import { formatNumber } from '../../shared/format.js';
import { html } from '../html.js';
import { STATUSES, amountOf, cellId, shownOf } from './inventoryGrid.js';
import { itemIcon } from './itemIcon.js';
import { isLive } from './liveGear.js';
import { quietReasonLine, reasonText } from './reasonLine.js';
import { describedBy, tipCard, tipFor } from './tipCard.js';

const NO_ITEM_NAMES = 'Item names are not downloaded yet, so this inventory is shown as the wiki writes it.';

// What a status of a cell is called on its card: a key of TIP_STATES. A switch is one GearScape
// adds to the wiki's grid of "Void with switches" (the set alternative plan, D28).
const TIP_STATE_OF = {
  owned: 'found',
  partial: 'partial',
  otherDose: 'otherDose',
  substitute: 'substitute',
  placeholder: 'placeholder',
  missing: 'missing',
  unresolved: 'unresolved',
  spare: 'spare',
  switch: 'switch',
  trip: 'trip',
};

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object';
const statusOf = (key) => (typeof key === 'string' && Object.hasOwn(STATUSES, key) ? STATUSES[key] : null);
const hasImage = (image) => typeof image === 'string' && image !== '';
const isSet = (value) => value !== null && value !== undefined;
// What a rune's card says where the wiki puts a rune in the pouch without an amount.
const NO_AMOUNT = 'not given';

// The amount of a stack as the game writes it on the item: in full below 100,000, then in
// thousands, from ten million in millions. The card says it in full.
export function stackText(qty) {
  if (!Number.isInteger(qty) || qty < 0) return '';
  if (qty < 100000) return String(qty);
  if (qty < 10000000) return `${Math.floor(qty / 1000)}K`;
  return `${Math.floor(qty / 1000000)}M`;
}

// The name a wiki inventory stands under, over its grid or on its tab: its wiki label, and where
// GearScape added switches in front of it ("Void with switches", the set alternative plan, D28 and
// its 5.6) how many, quietly after it: "+ 3 switches". A label, never a sentence; the grid's own
// cells keep the wiki's marks.
export function packLabel(inventory) {
  const label = typeof inventory?.label === 'string' ? inventory.label : '';
  const added = inventory?.switches;
  if (!Number.isInteger(added) || added <= 0) return label;
  return html`${label}<span class="inv-switch-count">+ ${added} ${added === 1 ? 'switch' : 'switches'}</span>`;
}

// The name over an inventory that stands alone; nothing over one that GearScape packed itself for a skill,
// which the heading "Inventory" names already. One it packs for a fight the wiki gives none for (the full
// trip) says so: "Packed by GearScape".
export const packCaption = (inventory) => (inventory?.source === 'gearscape' && !(inventory.switches > 0) && !isRecord(inventory.trip) ? '' : html`<div class="setup-label">${packLabel(inventory)}</div>`);

// The mark of a status, for the eye: the card of the item names the status in words.
const mark = ([, , sign]) => html`<span class="inv-mark" aria-hidden="true">${sign}</span>`;

// Counts on a card: [label, value]; a value that is not known is a dash, never 0, and one that
// is text (the amount the wiki does not give) is said as it is.
const countsOf = (entries) =>
  html`<div class="tip-counts">${entries.map(([label, value]) => html`<span class="tip-count"><span class="tip-count-label">${label}</span> ${typeof value === 'string' ? value : formatNumber(value)}</span>`)}</div>`;

// The tabindex of the items of one panel, in the order they are drawn: the first is the stop of
// the Tab key, the others are reached with the arrow keys.
function tabStops() {
  let first = true;
  return () => {
    const stop = first ? '0' : '-1';
    first = false;
    return stop;
  };
}

// One slot. key: the id of its card. tab: the tabindex of the panel's next item. A slot that
// holds nothing is a slot and no more.
function slot(cell, key, now, tab) {
  if (!isRecord(cell)) return html`<div class="inv-slot inv-slot-empty"></div>`;
  const { name, image } = shownOf(cell);
  const status = statusOf(cell.status);
  // An edge for a warning of its own (a potion that protects only with a shield, say). What
  // was not found is said by its mark.
  const warned = reasonText(cell.warning, now) !== '';
  const drawn = amountOf(cell);
  const amount = stackText(drawn);
  const states = [TIP_STATE_OF[cell.status], warned ? 'warning' : null].filter(Boolean);
  const qty = drawn !== null ? `\u00d7 ${formatNumber(drawn)}${cell.noted === true ? ' noted' : ''}` : cell.noted === true ? 'noted' : '';
  // What is held of the item against what the wiki packs of it, as the full list's line says;
  // nothing in an inventory that was not annotated.
  const counted = isSet(cell.have) || isSet(cell.need);
  const card = tipCard(key, {
    icon: itemIcon({ name, image }),
    name,
    qty,
    states,
    body: [quietReasonLine(cell.reason, now), quietReasonLine(cell.warning, now), counted ? countsOf([['found', cell.have], ['needed', cell.need]]) : ''],
  });
  // An item without a picture shows its initials, as everywhere in the doll; the card names it.
  return html`<div class="inv-slot${status === null ? '' : ` ${status[0]}`}${warned ? ' inv-warn' : ''}${isLive(cellId(cell)) ? ' inv-live' : ''}" ${tipFor(key)}><span class="inv-hit" tabindex="${tab()}" role="img" aria-label="${name}" ${describedBy(key)}>${
    itemIcon({ name, image: hasImage(image) ? image : null })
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
// found. key: the start of the ids of their cards. tab: the tabindex of the panel's next item.
// The amount of a rune is drawn on it only where the wiki gives one (`qty`): the wiki's own
// pouch shows none, and a number it did not give would read as a fact.
function pouchOf(pouch, annotated, key, now, tab) {
  if (!isRecord(pouch) || listOf(pouch.runes).length === 0) return '';
  const found = !annotated ? null
    : pouch.pouchFound === 'divine' ? ['Divine rune pouch', 'owned']
      : pouch.pouchFound === 'rune' ? ['Rune pouch', 'owned']
        : pouch.pouchFound === false ? ['Rune pouch', 'missing']
          : null;
  const headKey = `${key}-pouch`;
  const head = html`<div class="inv-pouch-head" ${tipFor(headKey)}><span class="setup-sub inv-pouch-title" tabindex="${tab()}" ${describedBy(headKey)}>Rune pouch</span>${
    found === null ? '' : mark(STATUSES[found[1]])
  }${tipCard(headKey, { name: found === null ? 'Rune pouch' : found[0], states: found === null ? [] : [TIP_STATE_OF[found[1]]], body: quietReasonLine(pouch.reason, now) })}</div>`;
  return html`<div class="inv-pouch-row">${head}<div class="inv-pouch-runes">${listOf(pouch.runes).map((rune, i) => {
    const name = rune?.ref?.wikiName ?? '';
    const runeKey = `${key}-rune${i}`;
    const status = statusOf(runeStatus(rune, annotated));
    const amount = Number.isInteger(rune?.qty) ? rune.qty : null;
    const needed = amount === null ? ['amount', NO_AMOUNT] : ['needed', amount];
    return html`<div class="inv-rune-slot${status === null ? '' : ` ${status[0]}`}${isLive(rune?.ref?.id) ? ' inv-live' : ''}" ${tipFor(runeKey)}><span class="inv-hit" tabindex="${tab()}" role="img" aria-label="${name}" ${describedBy(runeKey)}>${
      itemIcon({ name, image: rune?.ref?.image })
    }${amount === null ? '' : html`<span class="inv-stack">${stackText(amount)}</span>`}${status === null ? '' : mark(status)}</span>${
      tipCard(runeKey, { icon: itemIcon({ name, image: rune?.ref?.image }), label: 'Rune pouch', name, states: status === null ? [] : [TIP_STATE_OF[runeStatus(rune, annotated)]], body: countsOf(annotated ? [['found', rune?.have], needed] : [needed]) })
    }</div>`;
  })}</div></div>`;
}

// inventory: an InventoryResult. now: epoch milliseconds, for a sentence that states an age.
// key: what the ids of the cards of this panel start with; unique on the page ('inv0', 'x2').
// after: markup that closes the panel and takes the width of the grid as the warnings do: the
// folded line of what "From my bank" did not find (foundOnly.js).
// → markup; nothing for an inventory that is none.
export function invPanel(inventory, now, key, after = '') {
  if (!isRecord(inventory) || !Array.isArray(inventory.cells)) return '';
  const annotated = inventory.annotated === true;
  const overflow = listOf(inventory.overflow);
  const prefix = `tip-${key}`;
  const tab = tabStops();
  return html`<div class="inv-panel" data-rove>${
    // An unknown bank needs no line here: the setup above already says so.
    inventory.why === 'noItemIndex' ? html`<div class="note-box">${NO_ITEM_NAMES}</div>` : ''
  }<div class="inventory-grid"><div class="inv-pack ${inventory.orient === 'h' ? 'inv-pack-h' : 'inv-pack-v'}">${inventory.cells.map((cell, i) => slot(cell, `${prefix}-${i}`, now, tab))}</div></div>${
    overflow.length === 0
      ? ''
      : html`<div class="inv-panel-more"><div class="setup-sub">Also listed by the wiki</div><div class="inv-pack-row">${overflow.map((cell, i) => slot(cell, `${prefix}-more${i}`, now, tab))}</div></div>`
  }${pouchOf(inventory.runePouch, annotated, prefix, now, tab)}${warningsOf([...inventory.cells, ...overflow], now)}${after}</div>`;
}
