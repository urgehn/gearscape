// Found only: a wiki inventory as "From my bank" draws it (amendment 10.6). The position of the
// mode switch that shows what the synced bank holds draws nothing it did not find: a cell of the
// wiki's grid is drawn where the bank fills it with its item, another dose of it, a part of what
// is needed, a substitute or a member of a placeholder's class (`held`: what is held is counted
// once, so 6 Prayer potions fill 6 of the 9 cells the wiki packs), and is an empty slot
// otherwise, with no mark. A filled cell shows the item the bank holds: the substitute, the
// member of the class, the other dose or the other pouch (`heldAs`), never an item the bank
// does not hold; the rune pouch holds the runes of which something was found. Under the grid one quiet folded
// line says how many items of the wiki's inventory were not found and opens the list of them,
// each with its price. "Recommended (wiki)" draws every cell the wiki wrote, with its marks.
//
// The two presentations of a setup (the panel of setupDoll.js with invPanel.js, and the full
// list with inventoryGrid.js) draw what foundOnly() leaves of an inventory as they draw any
// other: what is not found is simply not there.
import { formatGp, formatNumber } from '../../shared/format.js';
import { reason } from '../../shared/setup/reasons.js';
import { html } from '../html.js';
import { fold } from './fold.js';
import { itemIcon } from './itemIcon.js';
import { reasonText } from './reasonLine.js';

// The statuses of a cell or a line of which something was found; a placeholder is found where a
// member of its class was. A switch GearScape adds to the wiki's grid of "Void with switches" is a
// copy the bank holds (the set alternative plan, D28): drawn as a found item, with its own mark. The
// main process lists the rest in `notFound` (shared/setup/inventory.js).
const FOUND = ['owned', 'partial', 'otherDose', 'substitute', 'spare', 'switch', 'trip'];
// Holds the place of an icon where what was not found is no item: a placeholder of the wiki.
const NO_ICON = html`<span class="item-icon item-icon-none"></span>`;

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isFound = (entry) => isRecord(entry) && (FOUND.includes(entry.status) || (entry.status === 'placeholder' && entry.have > 0));
// Whether a cell is drawn: something was found for it, and the bank fills this cell.
const isFilled = (cell) => isFound(cell) && cell.held !== 0;
const nameOf = (entry) => String(entry?.ref?.wikiName ?? entry?.clsText ?? entry?.raw ?? '').toLowerCase();
const isFoundRune = (rune) => Number.isFinite(rune?.have) && rune.have > 0;
// Whether two wiki names are the same item: cells that name the same item are one line.
const sameItem = (a, b) => isRecord(a) && isRecord(b) && String(a.wikiName).toLowerCase() === String(b.wikiName).toLowerCase();

// inventory: an InventoryResult. → the inventory as "From my bank" draws it: the cells the bank
// does not fill are empty slots (null), in their places; what the wiki lists past the 28 keeps
// the cells the bank fills, and the lines under the grid the items of which it fills a cell; the line of a substitute is named by the item
// that stands in, and a substitute counts nothing (its count is that of the wiki's item, 0); the
// pouch keeps its runes of which something was found, says nothing of a pouch that was not
// found, and leaves out the sentence that names every rune the wiki puts in it; a pouch of which
// no rune was found is none. An inventory that was not annotated (nothing was looked for) is
// given back as it is.
export function foundOnly(inventory) {
  if (!isRecord(inventory) || inventory.annotated !== true) return inventory;
  const pouch = isRecord(inventory.runePouch) ? inventory.runePouch : null;
  const runes = listOf(pouch?.runes).filter(isFoundRune);
  const cells = [...listOf(inventory.cells), ...listOf(inventory.overflow)];
  // A substitute is the item that stands in, as its cell draws it: its line is named by that
  // item, and neither says what is held of the wiki's item, which is none. A cell of the wiki's
  // own item that the bank fills with another dose, another version or the other pouch is drawn
  // as what the bank holds (`heldAs`), and so is its line; its mark still says what the wiki asked.
  const chosenFor = (line) => cells.find((cell) => cell?.status === 'substitute' && isRecord(cell.chosen) && sameItem(cell.ref, line.ref))?.chosen ?? null;
  const shownCell = (cell) => {
    if (['substitute', 'spare', 'trip'].includes(cell.status)) return { ...cell, have: null, need: null };
    return isRecord(cell.heldAs) ? { ...cell, chosen: cell.heldAs } : cell;
  };
  const shownLine = (line) => {
    // What fills the cells the wiki's items leave is named by itself already.
    if (line.fills === true) return line;
    if (line.status === 'substitute') return { ...line, ref: chosenFor(line) ?? line.ref, have: null, need: null };
    return isRecord(line.heldAs) ? { ...line, ref: line.heldAs } : line;
  };
  // An item of which the bank fills no cell is among what was not found, and has no line. So is
  // the wiki's item of a cell a stand-in fills (the set alternative plan, 5.1), whose line stays:
  // it is named by the item that stands in.
  const notFound = new Set(listOf(inventory.notFound).filter((entry) => isRecord(entry) && entry.inPouch !== true).map(nameOf));
  const standsIn = (line) => line.status === 'substitute' && cells.some((cell) => isFilled(cell) && isRecord(cell.standIn) && sameItem(cell.ref, line.ref));
  return {
    ...inventory,
    cells: listOf(inventory.cells).map((cell) => (isFilled(cell) ? shownCell(cell) : null)),
    overflow: listOf(inventory.overflow).filter(isFilled).map(shownCell),
    lines: listOf(inventory.lines).filter((line) => line?.fills === true || isFound(line) && (!notFound.has(nameOf(line)) || standsIn(line))).map(shownLine),
    runePouch: runes.length === 0 ? null : { ...pouch, runes, pouchFound: pouch.pouchFound === false ? null : pouch.pouchFound, reason: null },
  };
}

// view: a SetupView with a result. → what of the wiki's page the setup draws, in both
// presentations: { loadouts, inventories, extras, left }, the example loadouts of the variant,
// its inventories and the page's other inventories, each a list of what the result holds; left
// is the line that says what was left to "Recommended (wiki)" (SHOWN_IN_RECOMMENDED), or null.
// Recommended draws all of it. "From my bank" (amendment 16.5) draws no example loadout, the
// inventories of the variant (found-only), and the page's other inventories only where the
// variant has none of its own (found-only too, so the bank still gives an inventory); while the
// bank is not known it draws nothing of the wiki, and the blocker above says why, with the way
// to the Recommended view, so no line says it again.
export function shownOfPage(view) {
  const { result } = view;
  const loadouts = listOf(result?.loadouts).filter(isRecord);
  const inventories = listOf(result?.inventories).filter(isRecord);
  const extras = listOf(view?.extras).filter(isRecord);
  if (result?.mode !== 'bank') return { loadouts, inventories, extras, left: null };
  if (result.context?.bankKnown !== true) return { loadouts: [], inventories: [], extras: [], left: null };
  const examples = loadouts.length > 0;
  const others = inventories.length > 0 && extras.length > 0;
  const what = examples && others ? 'both' : examples ? 'examples' : others ? 'inventories' : null;
  return { loadouts: [], inventories, extras: inventories.length > 0 ? [] : extras, left: what === null ? null : reason('SHOWN_IN_RECOMMENDED', { what }) };
}

// Whether an inventory draws anything: a cell, something past the 28, or a rune of its pouch.
// One of which "From my bank" found nothing draws no grid, only its folded line. The inventory GearScape
// packs for a skill is drawn with nothing in it too, where nothing is missing: its free slots are for what
// the skill makes.
export const drawsAnything = (inventory) =>
  (inventory?.source === 'gearscape' && listOf(inventory.notFound).length === 0) || listOf(inventory?.cells).some(isRecord) || listOf(inventory?.overflow).length > 0 || isRecord(inventory?.runePouch);

// What an item that was not found costs, as the Recommended lists say it: about its price, that
// it cannot be traded, or nothing where neither is known. A price that is not known is no 0.
function priceText(entry) {
  if (Number.isFinite(entry.price) && entry.price > 0) return `about ${formatGp(entry.price)}`;
  return entry.tradeable === false ? 'untradeable' : '';
}

// One item that was not found: its icon (none for a placeholder of the wiki), its name, the
// amount the wiki packs where that is more than one, its price, and that it goes in the rune pouch.
function notFoundItem(entry) {
  const name = entry.ref?.wikiName ?? entry.clsText ?? entry.raw ?? '';
  const price = priceText(entry);
  return html`<li class="setup-item">${isRecord(entry.ref) ? itemIcon({ name, image: entry.ref.image }) : NO_ICON}<span class="setup-item-name">${name}</span>${
    Number.isInteger(entry.need) && entry.need > 1 ? html`<span class="setup-item-qty">× ${formatNumber(entry.need)}</span>` : ''
  }${entry.inPouch === true ? html`<span class="setup-item-slot">Rune pouch</span>` : ''}${price === '' ? '' : html`<span class="rec-price">${price}</span>`}</li>`;
}

// inventory: an InventoryResult as the main process sent it. now: epoch milliseconds. line: how a
// sentence is drawn (reasonLine in the full list, quietReasonLine in the panel). → markup: what the
// inventory of a Wilderness setup risks (risk.notes: what its found items are worth, an item over
// the limit, the looting bag, the rune pouch; the Wilderness plan's 5.7), under its grid; nothing
// for an inventory that says none. Only "From my bank" has them.
export function riskNotes(inventory, now, line) {
  const notes = isRecord(inventory?.risk) ? listOf(inventory.risk.notes) : [];
  const lines = notes.map((note) => line(note, now)).filter((drawn) => drawn !== '');
  return lines.length === 0 ? '' : html`<div class="inv-risk">${lines}</div>`;
}

// inventory: an InventoryResult as the main process sent it. now: epoch milliseconds. line: how a
// sentence is drawn (reasonLine in the full list, quietReasonLine in the panel). → markup: the quiet lines
// above the grid of what the full trip packed (trip.lines: what was added, a method the bank lacks, that
// the bank ran out, that the wiki gives no inventory); nothing for an inventory without a trip.
export function tripLines(inventory, now, line) {
  const lines = isRecord(inventory?.trip) ? listOf(inventory.trip.lines).map((each) => line(each, now)).filter((drawn) => drawn !== '') : [];
  return lines.length === 0 ? '' : html`<div class="inv-trip">${lines}</div>`;
}

// inventory: an InventoryResult as the main process sent it. open: whether the fold `notFound`
// is open (one fold for every inventory of the view, a way of reading as the key is). key: what
// tells this line from the others of the view ('inv', 'x0'). now: epoch milliseconds.
// → markup: the folded line under a found-only inventory, INV_NOT_FOUND, which opens the list of
// what was not found; nothing where everything was found, or nothing was looked for.
export function notFoundFold(inventory, { open = false, key, now } = {}) {
  const entries = listOf(inventory?.notFound).filter(isRecord);
  if (inventory?.annotated !== true || entries.length === 0) return '';
  // The inventory of a tab with switches is the wiki's, which GearScape adds to.
  const bring = inventory.source === 'gearscape' && !(inventory.switches > 0) ? { bring: true } : {};
  const label = reasonText(reason('INV_NOT_FOUND', { n: entries.length, ...bring }), now);
  return fold('notFound', label, open === true, html`<ul class="setup-items">${entries.map(notFoundItem)}</ul>`, 'inv-not-found', key);
}
