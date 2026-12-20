// Setup doll: one setup drawn the way the wiki draws a setup on its strategy pages. On the left
// the equipment panel, with the eleven worn slots in the game's arrangement; beside it the
// inventory, as the wiki's grid of 28 with the rune pouch under it; beside those the details of
// a slot that was opened, or how the slots are used and, behind the panel's "Key", what their
// marks mean. Below them the other inventories of the page where the setup has none of its own,
// and, folded, the wiki's example loadouts (with the other inventories, where it has one), drawn
// the same way. This is the panel's default presentation; its switch "List" shows the full list
// of slot rows instead (setupPanel.js).
//
// "From my bank" draws only what the synced bank holds (amendment 10.6, 16.5): each inventory
// found-only, with the folded line of what was not found under it (foundOnly.js); no wiki
// example; the other inventories of the page only where the setup has none of its own, then in
// sight and found-only as well; and while the bank is not known nothing of the wiki. What it
// leaves out "Recommended (wiki)" shows, and the panel says so below it.
//
// Each item shows its picture and, in its corners, marks without words: found in the synced
// bank or not (Recommended, and the wiki's examples), the rank of a lower choice that was found
// (Recommended), a warning, an estimate, an item that is required, and in a Wilderness setup an
// item the game keeps when a player kills you. Under the pointer and the keyboard focus it shows a
// card (tipCard.js) with its name, the one reason of its slot, its warnings and, in a Wilderness
// setup, what it risks; for Recommended the wiki's ranked list of the slot, short, with what each
// item there costs to lose. A slot is a button: it opens the details of its slot, as the row of the
// full list does, through the same action.
//
// The doll only lays out. Every sentence is a reason of the catalogue (quiet, with the mark of
// its provenance); what it writes itself are the names of slots, headings and labels. The parts
// of the panel it shows as they are (the details of a slot, the label of a slot or of an
// inventory) are handed in by setupPanel.js.
//
// The equipment and each inventory are one stop of the Tab key; the arrow keys move between
// their items (roving.js).
import '../styles/blocks.css';
import '../styles/doll.css';
import { formatGp, formatNumber } from '../../shared/format.js';
import { PROVENANCE_LABELS } from '../../shared/setup/reasons.js';
import { html } from '../html.js';
import { STATUSES } from './inventoryGrid.js';
import { invPanel, packCaption, packLabel, stackText } from './invPanel.js';
import { isLive, setLive } from './liveGear.js';
import { spellbookNote } from './spellbookNote.js';
import { magicUsage } from './magicUsage.js';
import { fold } from './fold.js';
import { drawsAnything, foundOnly, notFoundFold, riskNotes, shownOfPage, tripLines } from './foundOnly.js';
import { prayerCard } from './prayerCard.js';
import { itemIcon } from './itemIcon.js';
import { PROVENANCE_CLASSES, quietReasonLine, reasonText } from './reasonLine.js';
import { slotSilhouette } from './slotIcon.js';
import { TIP_STATES, describedBy, tipCard, tipFor } from './tipCard.js';

// Where each worn slot stands in the equipment panel, as [column, row] of the game's
// arrangement: the head alone at the top; the cape, the neck and the ammunition below it; the
// weapon, the body and the shield; the legs under the body; the hands, the feet and the ring at
// the bottom. The cape and the ammunition stand a little inwards of the weapon and the shield,
// as in the game. In this order the slots are read and reached with the keyboard.
export const DOLL_SLOTS = Object.freeze({
  head: Object.freeze([2, 1]),
  cape: Object.freeze([1, 2]),
  neck: Object.freeze([2, 2]),
  ammo: Object.freeze([3, 2]),
  weapon: Object.freeze([1, 3]),
  body: Object.freeze([2, 3]),
  shield: Object.freeze([3, 3]),
  legs: Object.freeze([2, 4]),
  hands: Object.freeze([1, 5]),
  feet: Object.freeze([2, 5]),
  ring: Object.freeze([3, 5]),
});

// The class that puts a slot in its place. Written out in full: the stylesheet check looks for
// each class name in the source.
const PLACES = {
  head: 'doll-at-head',
  cape: 'doll-at-cape',
  neck: 'doll-at-neck',
  ammo: 'doll-at-ammo',
  weapon: 'doll-at-weapon',
  body: 'doll-at-body',
  shield: 'doll-at-shield',
  legs: 'doll-at-legs',
  hands: 'doll-at-hands',
  feet: 'doll-at-feet',
  ring: 'doll-at-ring',
};

// The lists of a gear table that have no slot in the panel, shown as slots of their own below
// it, with a caption.
const OTHER_LISTS = [['twoHanded', 'Two-handed'], ['special', 'Special']];

// The marks of a slot: [class, sign], for the eye only (the card names them in words, by
// TIP_STATES). Where each stands is the stylesheet's. The mark of a lower choice that was found
// shows the number of its row on the wiki's list instead of the sign, which the legend uses.
const MARKS = {
  found: ['doll-mark-found', '\u2713'],
  lower: ['doll-mark-lower', '#'],
  missing: ['doll-mark-missing', '\u2717'],
  warning: ['doll-mark-warning', '!'],
  estimate: ['doll-mark-estimate', '~'],
  required: ['doll-mark-required', '\u2691'],
  // A Wilderness setup: the game keeps it when a player kills you (pick.risk.kept).
  kept: ['doll-mark-kept', '\u25c6'],
};

// The marks the legend explains, in its order, and the statuses of an inventory cell; a switch is
// one GearScape adds to the wiki's grid of "Void with switches" (the set alternative plan, D28).
const LEGEND = ['found', 'lower', 'missing', 'warning', 'estimate', 'required', 'kept'];
const CELL_MARKS = ['partial', 'otherDose', 'substitute', 'placeholder', 'unresolved', 'switch'];
// The sources of a sentence, in the order the legend names them.
const SOURCES = ['WIKI', 'ACCOUNT', 'RULE', 'ESTIMATE'];

// The label under the legend: how the slots of the doll are used. It stands only beside the
// doll's own slots: the panel of a wiki example names its items and cannot be opened.
const HINT = {
  bank: 'Hover: why it was chosen \u00b7 Select: everything behind the choice',
  recommended: "Hover: the wiki's choices \u00b7 Select: the wiki's whole list",
};
// A Recommended card lists so many rows of a slot's list, and so many items of a row; the rest
// are in the details of the slot.
const RANKS_SHOWN = 6;
const ALTS_SHOWN = 3;
// How the answer to a condition of the wiki is worded, as the full list words it.
const CONDITION_ANSWERS = { met: 'yes', unmet: 'no', unknown: 'not known' };
// The details of a pick of a Wilderness setup its card shows besides its reason and warnings:
// that the game keeps it, and what it costs to lose (the Wilderness plan's D15). The details of
// the slot have the rest.
const RISK_DETAILS = ['RISK_KEPT', 'RISK_KEPT_FREE', 'RISK_LOSS', 'RISK_LOSS_PRICE', 'RISK_LOSS_UNKNOWN'];

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const pressed = (yes) => (yes ? 'true' : 'false');
const isOpen = (expanded, slot) => isRecord(expanded) && Object.hasOwn(expanded, slot) && expanded[slot] === true;

const silhouette = (slot) => slotSilhouette(slot, 'doll-silhouette');

// frame: what a slot holds (below). The lower choice's mark carries its row's number.
// 'live' is a glow on the whole slot (added by slotOf), not a corner mark, so it is left out here.
const marksOf = (frame) =>
  frame.marks.filter((key) => key !== 'live').map((key) => html`<span class="doll-mark ${MARKS[key][0]}" aria-hidden="true">${key === 'lower' && Number.isInteger(frame.lowerRow) ? String(frame.lowerRow) : MARKS[key][1]}</span>`);

// The tabindex of the items of one panel, in the order they are drawn: the one given as the
// stop (an open slot), else the first, is the stop of the Tab key; the others are reached with
// the arrow keys.
function tabStops(stop = null) {
  let first = stop === null;
  return (slot) => {
    const isStop = stop === null ? first : slot === stop;
    first = false;
    return isStop ? '0' : '-1';
  };
}

// === WHAT EACH SLOT HOLDS ===
// A frame: { item: { name, image }|null, name, qty, marks: [key of MARKS], lowerRow?, body }.
// `name` is what the card calls a slot that holds no item.

// Whether the game keeps an item of a Wilderness setup when a player kills you: its risk says so.
const isKept = (risk) => isRecord(risk) && risk.kept === true;

// From my bank: the pick of each slot, with its reason and its warnings; in a Wilderness setup
// also that the game keeps it, and what it costs to lose.
function bankFrame(entry, now) {
  const pick = isRecord(entry.pick) ? entry.pick : null;
  const warnings = listOf(entry.warnings).filter((warning) => reasonText(warning, now) !== '');
  const risk = listOf(entry.details).filter((detail) => RISK_DETAILS.includes(detail?.code));
  const marks = [];
  if (entry.reason?.code === 'REQUIRED') marks.push('required');
  else if (entry.reason?.provenance === 'ESTIMATE') marks.push('estimate');
  if (warnings.length > 0) marks.push('warning');
  if (isKept(pick?.risk)) marks.push('kept');
  // The owned item that fills the slot: it glows only when that exact item is on the player now,
  // not when a copy sits in the bank (liveIds leaves the bank out).
  if (isLive(pick?.ownedId)) marks.push('live');
  return {
    item: pick === null ? null : { name: pick.name, image: pick.image },
    name: 'Empty',
    qty: null,
    marks,
    body: [quietReasonLine(entry.reason, now), ...warnings.map((warning) => quietReasonLine(warning, now)), ...risk.map((detail) => quietReasonLine(detail, now))],
  };
}

// The first item of a list of the wiki: the first alternative of the first part of its first
// row; null for a list whose first row names no item ("None").
function firstAlt(list) {
  const [row] = listOf(list?.rows);
  return listOf(listOf(listOf(row?.parts)[0]?.tiers)[0]?.alts)[0] ?? null;
}

// What an item of the wiki's list costs, as the full list says it: nothing for one that was
// found, about its price for one that was not, or that it cannot be traded. A price that is not
// known is not shown, never as 0.
function priceOf(alt) {
  if (alt?.owned === true) return '';
  if (Number.isFinite(alt?.price) && alt.price > 0) return `about ${formatGp(alt.price)}`;
  return alt?.tradeable === false ? 'untradeable' : '';
}

// The items of a row of the wiki's list, one under the other, each after the sign the wiki
// writes before it: "+" before what is used together with the item above, ">" before what is
// preferred less, "/" before what is equal. \u2192 [[sign, alt]], the first with no sign.
function itemsOf(row) {
  const items = [];
  listOf(row?.parts).forEach((part, p) => {
    listOf(part?.tiers).forEach((tier, t) => {
      listOf(tier?.alts).forEach((alt, a) => {
        const first = items.length === 0;
        items.push([first ? '' : a > 0 ? '/' : t > 0 ? '>' : p > 0 ? '+' : '/', alt]);
      });
    });
  });
  return items;
}

// The answer to a condition of the wiki ("on task: no"); its text alone where it has none.
function conditionText(condition) {
  const answer = Object.hasOwn(CONDITION_ANSWERS, condition?.status) ? CONDITION_ANSWERS[condition.status] : null;
  return answer === null ? condition?.text ?? '' : `${condition.text}: ${answer}`;
}

// One item of a row of the card: the sign before it, its icon and name, a tick where it was found
// with the name of what was found where that is another, its price where it was not, in a
// Wilderness setup what it costs to lose (quiet, as the full list has it), the answer to each of its
// conditions (an item can be found and its condition not met), and a mark where the wiki writes a
// note on it, which the details of the slot show in full. now: epoch milliseconds.
function altOf([sign, alt], now) {
  const loss = quietReasonLine(alt?.risk?.reason, now);
  const price = priceOf(alt);
  const name = alt?.ref?.wikiName ?? '';
  const owned = alt?.owned === true;
  const as = owned && isText(alt.ownedName) && alt.ownedName !== name ? alt.ownedName : '';
  return html`<span class="tip-alt${owned ? ' tip-alt-found' : ''}"><span class="tip-sep">${sign}</span>${itemIcon({ name, image: alt?.ref?.image })}<span class="tip-alt-name">${name}</span>${
    owned ? html`<span class="tip-tick" role="img" aria-label="found">\u2713</span>` : ''
  }${as === '' ? '' : html`<span class="tip-as">as ${as}</span>`}${price === '' ? '' : html`<span class="tip-price">${price}</span>`}${
    loss === '' ? '' : html`<span class="rec-risk">${loss}</span>`
  }${
    listOf(alt?.conditions).map((condition) => html`<span class="tip-cond">${conditionText(condition)}</span>`)
  }${listOf(alt?.notes).length === 0 ? '' : html`<span class="tip-note">note</span>`}</span>`;
}

// The wiki's ranked list of a slot, short: each row by its number, its first items with their
// icons, and how many more it has; the rows past the first six are counted. The details of the
// slot have all of it, with the wiki's notes in full. now: epoch milliseconds.
function ranksOf(list, now) {
  const rows = listOf(list?.rows);
  const firstOwned = list?.firstOwned?.row ?? null;
  const shown = rows.slice(0, RANKS_SHOWN);
  const more = rows.length - shown.length;
  return html`<ol class="tip-ranks">${shown.map((row) => {
    const items = itemsOf(row);
    const extra = items.length - ALTS_SHOWN;
    return html`<li class="tip-rank${firstOwned !== null && row?.row === firstOwned ? ' tip-rank-found' : ''}"><span class="tip-rank-n">${row?.row}</span><span class="tip-rank-items">${
      items.length === 0 ? html`<span class="tip-alt-name">${row?.text ?? ''}</span>` : items.slice(0, ALTS_SHOWN).map((item) => altOf(item, now))
    }${extra > 0 ? html`<span class="tip-alt-more">+${extra} more</span>` : ''}</span></li>`;
  })}</ol>${more > 0 ? html`<div class="tip-more">+${more} ${more === 1 ? 'row' : 'rows'}</div>` : ''}`;
}

// Recommended: the wiki's first choice of each list, marked where the bank is known: found, the
// rank of the first row of which something lower was found, or not found.
function recommendedFrame(list, bankKnown, now) {
  const first = firstAlt(list);
  const lowerRow = list?.firstOwned?.row;
  const lower = first?.owned !== true && Number.isInteger(lowerRow);
  const marks = first === null ? [] : first.owned === true ? ['found'] : lower ? ['lower'] : bankKnown ? ['missing'] : [];
  if (isLive(first?.ownedId)) marks.push('live');
  const [row] = listOf(list?.rows);
  return {
    item: first === null ? null : { name: first.ref?.wikiName ?? '', image: first.ref?.image },
    name: isText(row?.text) ? row.text : 'Nothing listed',
    qty: null,
    marks,
    lowerRow: lower ? lowerRow : null,
    body: ranksOf(list, now),
  };
}

// An item of a wiki example, or one that is carried: its picture, the amount of a stack and a
// tick where it was found.
function itemFrame(ref, { qty = null, owned = false, ownedId = null } = {}) {
  // Glow by the owned item's id when there is one (a carried weapon, a wiki example's worn item);
  // otherwise by the item's own id, so a wiki example still glows what the player has on them.
  const liveId = Number.isInteger(ownedId) ? ownedId : ref?.id;
  return {
    item: { name: ref?.wikiName ?? '', image: ref?.image },
    name: ref?.wikiName ?? '',
    qty: Number.isInteger(qty) ? qty : null,
    marks: [...(owned === true ? ['found'] : []), ...(isLive(liveId) ? ['live'] : [])],
    body: '',
  };
}

// A special-attack weapon that is carried: as an item of a wiki example, and in a Wilderness setup
// marked where the game keeps it, its card saying what it risks (its reasons).
function carryFrame(entry, now) {
  const frame = itemFrame(entry?.ref, { owned: entry?.owned, ownedId: entry?.ownedId });
  return {
    ...frame,
    marks: isKept(entry?.risk) ? [...frame.marks, 'kept'] : frame.marks,
    body: listOf(entry?.reasons).map((reason) => quietReasonLine(reason, now)),
  };
}

// === DRAWING ===

// One slot. frame: what it holds, null for a slot the setup says nothing of (its silhouette and
// no more). key: what the id of its card starts with. toggles: whether it opens the details of
// its slot. tab: the tabindex of the panel's next item. place: the class that puts it in the
// panel, or nothing for a slot of its own.
function slotOf(slot, frame, { key, toggles, expanded, slotLabel, tab, place = '' }) {
  if (frame === null) {
    return html`<div class="doll-slot doll-slot-empty${place === '' ? '' : ` ${place}`}"><span class="doll-btn" aria-hidden="true">${silhouette(slot)}</span></div>`;
  }
  const id = `tip-${key}-${slot}`;
  const label = slotLabel(slot);
  const name = frame.item === null ? frame.name : frame.item.name;
  const open = toggles && isOpen(expanded, slot);
  const stack = stackText(frame.qty);
  const inside = html`${frame.item === null ? silhouette(slot) : itemIcon(frame.item)}${stack === '' ? '' : html`<span class="doll-qty">${stack}</span>`}${marksOf(frame)}`;
  const control = toggles
    ? html`<button type="button" class="doll-btn" id="doll-${slot}" data-action="setup-toggle" data-slot="${slot}" tabindex="${tab(slot)}" aria-expanded="${pressed(open)}" aria-label="${label}: ${name}" ${describedBy(id)}>${inside}</button>`
    : html`<span class="doll-btn" tabindex="${tab(slot)}" role="img" aria-label="${label}: ${name}" ${describedBy(id)}>${inside}</span>`;
  const card = tipCard(id, {
    icon: frame.item === null ? '' : itemIcon(frame.item),
    label,
    name,
    qty: frame.qty === null ? '' : `\u00d7 ${formatNumber(frame.qty)}`,
    // 'live' is a glow on the slot, not a tip state, so it is left out of the card's states.
    states: frame.marks.filter((key) => key !== 'live'),
    body: frame.body,
  });
  return html`<div class="doll-slot${place === '' ? '' : ` ${place}`}${frame.item === null ? ' doll-slot-empty' : ''}${open ? ' doll-slot-open' : ''}${frame.marks.includes('live') ? ' doll-live' : ''}" ${tipFor(id)}>${control}${card}</div>`;
}

// The equipment panel: the eleven worn slots, each in its place. frames: { [slot]: frame }.
function panelOf(frames, options) {
  return html`<div class="doll" role="group" aria-label="Equipment">${Object.keys(DOLL_SLOTS).map((slot) =>
    slotOf(slot, Object.hasOwn(frames, slot) ? frames[slot] : null, { ...options, place: PLACES[slot] }),
  )}</div>`;
}

// Slots of their own below the panel: [slot, frame, caption].
function othersOf(entries, options) {
  if (entries.length === 0) return '';
  return html`<div class="doll-others">${entries.map(([slot, frame, caption]) =>
    html`<div class="doll-other">${slotOf(slot, frame, options)}<span class="doll-caption">${caption}</span></div>`,
  )}</div>`;
}

// The equipment of the result: the panel and the slots of their own. → { markup, marks }, marks:
// the marks it shows, for the legend.
function equipmentOf(result, state, slotLabel) {
  const { now, expanded } = state;
  const slots = result.slots;
  const recommended = result.mode === 'recommended';
  const bankKnown = result.context?.bankKnown === true;
  const frameOf = (entry) => (recommended ? recommendedFrame(entry, bankKnown, now) : bankFrame(entry, now));
  const frames = Object.fromEntries(Object.keys(DOLL_SLOTS).filter((slot) => isRecord(slots[slot])).map((slot) => [slot, frameOf(slots[slot])]));
  // The stop of the Tab key is the first slot that is open, so the keyboard comes back to it.
  const toggled = [...Object.keys(frames), ...(recommended ? OTHER_LISTS.map(([slot]) => slot).filter((slot) => isRecord(slots[slot])) : [])];
  const opened = toggled.find((slot) => isOpen(expanded, slot)) ?? null;
  const options = { key: 'doll', toggles: true, expanded, slotLabel, tab: tabStops(opened) };
  // Recommended: the lists without a place in the panel. From my bank: the special-attack weapons
  // that were found, which are carried.
  const others = recommended
    ? OTHER_LISTS.filter(([slot]) => isRecord(slots[slot])).map(([slot, caption]) => [slot, frameOf(slots[slot]), caption])
    : listOf(result.special).map((entry, i) => [`carry${i}`, carryFrame(entry, now), 'Carry']);
  const carried = recommended ? options : { ...options, toggles: false, slotLabel: () => 'Special attack' };
  return {
    markup: html`${panelOf(frames, options)}${othersOf(others, carried)}`,
    marks: [...Object.values(frames), ...others.map(([, frame]) => frame)].flatMap((frame) => frame.marks),
  };
}

// A wiki example loadout as a panel of its own. Only what was found is marked: the example is
// the wiki's, and the old list ticked what was found and said nothing of the rest.
function loadoutOf(loadout, key, slotLabel) {
  const worn = isRecord(loadout?.worn) ? loadout.worn : {};
  const frames = Object.fromEntries(Object.keys(DOLL_SLOTS).filter((slot) => isRecord(worn[slot])).map((slot) => [slot, itemFrame(worn[slot].ref, worn[slot])]));
  // A slot the panel has no place for comes below it, under its own name.
  const others = Object.keys(worn).filter((slot) => !Object.hasOwn(DOLL_SLOTS, slot) && isRecord(worn[slot])).map((slot) => [slot, itemFrame(worn[slot].ref, worn[slot]), slotLabel(slot)]);
  const options = { key, toggles: false, expanded: null, slotLabel, tab: tabStops() };
  return html`${panelOf(frames, options)}${othersOf(others, options)}`;
}

// One inventory as the panel draws it: the wiki's grid with its pouch; in "From my bank" only
// what was found, with the folded line of what was not under it (foundOnly.js), and under that,
// in a Wilderness setup, what it risks. key: what the ids of its cards start with, and what tells
// its folded line from the others ('inv', 'x0'). notFound: whether the fold of what was not found
// is open.
function packOf(inventory, { now, bank, notFound }, key) {
  if (!bank) return invPanel(inventory, now, key);
  const shown = foundOnly(inventory);
  const line = notFoundFold(inventory, { open: notFound, key, now });
  const risk = riskNotes(inventory, now, quietReasonLine);
  // The lines close the panel, at the width of the grid; without a grid they stand alone. What the full
  // trip packed is said once above it.
  const after = line === '' && risk === '' ? '' : html`${line}${risk}`;
  return html`${tripLines(inventory, now, quietReasonLine)}${drawsAnything(shown) ? invPanel(shown, now, key, after) : after}`;
}

// The wiki inventories of the variant: the one chosen, with a tab for each where there are several,
// each named by its wiki label with the switches GearScape added to it, quietly (packLabel).
function inventoryOf(inventories, state) {
  if (inventories.length === 0) return '';
  const { inventoryTab } = state;
  const tab = Number.isInteger(inventoryTab) && inventoryTab >= 0 && inventoryTab < inventories.length ? inventoryTab : 0;
  return html`${
    inventories.length > 1
      ? html`<div class="setup-tabs">${inventories.map(
          (inventory, i) =>
            html`<button type="button" class="setup-seg" id="setup-inv-${i}" data-action="setup-inventory" data-index="${i}" aria-pressed="${pressed(i === tab)}">${packLabel(inventory)}</button>`,
        )}</div>`
      : packCaption(inventories[0])
  }${packOf(inventories[tab], state, 'inv')}`;
}

// The statuses the cells of an inventory show, for the legend.
const statusesOf = (inventory) => [...listOf(inventory?.cells), ...listOf(inventory?.overflow)].map((cell) => cell?.status).filter((status) => typeof status === 'string');

// How the doll's own slots are used, while no slot is open: a label beside the panel. Nothing
// beside the panel of a wiki example, which names its items and cannot be opened. mode: the
// result's mode, null for the panel of a wiki example.
const hintOf = (mode) => (mode === null ? '' : html`<p class="doll-hint">${HINT[mode === 'recommended' ? 'recommended' : 'bank']}</p>`);

// What the doll's marks mean, those it shows, and the marks of where a sentence comes from: the
// key, which the panel's control "Key" opens. The card of an item says the same in words.
// bank: the setup is "From my bank", which draws nothing that was not found, and so names no
// mark of it (amendment 10.6).
function legendOf(marks, statuses, bank = false) {
  const shown = new Set(marks);
  if (statuses.includes('owned') || statuses.includes('otherDose')) shown.add('found');
  if (statuses.includes('missing')) shown.add('missing');
  const doll = LEGEND.filter((key) => shown.has(key) && !(bank && key === 'missing'));
  const cells = CELL_MARKS.filter((key) => statuses.includes(key) && !(bank && key === 'unresolved'));
  const entry = (sign, className, label) => html`<li><span class="doll-key ${className}" aria-hidden="true">${sign}</span>${label}</li>`;
  // The mark of a lower choice shows the rank of the row that was found.
  const labelOf = (key) => (key === 'lower' ? `${TIP_STATES.lower[1]} (its rank)` : TIP_STATES[key][1]);
  return html`<div class="doll-legend">${
    doll.length + cells.length === 0
      ? ''
      : html`<ul class="doll-legend-marks">${doll.map((key) => entry(MARKS[key][1], MARKS[key][0], labelOf(key)))}${cells.map((key) =>
          entry(STATUSES[key][2], STATUSES[key][0], STATUSES[key][1]),
        )}</ul>`
  }<ul class="doll-legend-sources" aria-label="Sources">${SOURCES.map(
    (source) => html`<li><span class="reason-src ${PROVENANCE_CLASSES[source]}" aria-hidden="true"></span>${PROVENANCE_LABELS[source]}</li>`,
  )}</ul></div>`;
}

// The details of the slots that are open, in the order of the panel; while none is, how the
// slots are used. The key follows either while it is open. Each set of details is brought into
// sight when its slot was just opened (`data-reveal`, renderer/index.js): a narrow window puts it
// below the inventory.
function sideOf(result, state, parts, hint, legend) {
  const slots = result.slots;
  const open = [...Object.keys(DOLL_SLOTS), ...OTHER_LISTS.map(([slot]) => slot)].filter((slot) => isRecord(slots[slot]) && isOpen(state.expanded, slot));
  if (open.length === 0) return html`${hint}${legend}`;
  return html`${open.map((slot) => html`<section class="slot-card" data-reveal aria-label="${parts.slotLabel(slot)}">${parts.slotDetails(slot)}</section>`)}${legend}`;
}

// A column of the layout. rove: its items are one stop of the Tab key (roving.js).
const column = (className, title, content, rove = false) =>
  html`<div class="doll-col ${className}"${rove ? html` data-rove` : ''}><div class="setup-sub">${title}</div>${content}</div>`;

// view: a SetupView with a result. state: { now, expanded?, inventoryTab?, folds? }, the panel's
// state; folds: { key?, examples?, notFound? }, whether the key, the wiki's examples and the
// lists of what was not found are open (fold.js).
// parts: what setupPanel.js hands in:
//   slotLabel(slot)     the name of a slot or a list ("Weapon", "Two-handed weapon")
//   slotDetails(slot)   the details of a slot that is open, as markup
//   extraLabel(extra)   the name an inventory of the page stands under
// → markup: the equipment, the inventory and the details side by side; the inventories of the
// page where the setup has none of its own; then, folded, the wiki's other examples (and the
// other inventories beside one of its own).
export function setupDoll(view, state, parts) {
  // What the player has worn or in the inventory right now, for the live glow on this render.
  setLive(view?.liveIds);
  const { result } = view;
  const folds = isRecord(state?.folds) ? state.folds : {};
  // "From my bank" shows what the synced bank holds (amendment 10.6, 16.5): what of the page it
  // draws is shownOfPage's, and each inventory is drawn found-only.
  const bank = result.mode === 'bank';
  const panelState = {
    now: state?.now,
    expanded: isRecord(state?.expanded) ? state.expanded : {},
    inventoryTab: state?.inventoryTab,
    bank,
    notFound: folds.notFound === true,
  };
  const slots = isRecord(result.slots) ? result.slots : {};
  const ownInventory = listOf(result.inventories).some(isRecord);
  const { loadouts, inventories, extras } = shownOfPage(view);
  const withSlots = { ...result, slots };

  // The panel shows the picks or the wiki's lists; a setup without them (a wiki example, a bank
  // that is not known) shows its first example in their place, in Recommended.
  const hasSlots = Object.keys(slots).length > 0;
  const equipment = hasSlots ? equipmentOf(withSlots, panelState, parts.slotLabel) : null;
  const main = equipment !== null
    ? column('doll-gear', 'Equipment', equipment.markup, true)
    : loadouts.length > 0
      ? column('doll-gear', `Wiki example: ${loadouts[0].label ?? ''}`, loadoutOf(loadouts[0], 'load0', parts.slotLabel), true)
      : '';
  const below = equipment !== null ? loadouts : loadouts.slice(1);
  const offset = equipment !== null ? 0 : 1;
  const tab = Number.isInteger(panelState.inventoryTab) && panelState.inventoryTab >= 0 && panelState.inventoryTab < inventories.length ? panelState.inventoryTab : 0;
  const legend = folds.key === true ? legendOf(equipment?.marks ?? [], statusesOf(bank ? foundOnly(inventories[tab]) : inventories[tab]), bank) : '';
  const hint = hintOf(hasSlots ? result.mode : null);
  // What to pray against what the setup is fought for (P5), in the field between the equipment
  // and the inventory; '' where the activity has no prayer answer (prayerCard.js).
  const prayer = prayerCard(view);
  const note = spellbookNote(view);
  // The prayer column also carries the spellbook note (which book the rune pouch is for). When
  // there is a prayer it sits under its own sub-heading beneath it; when there is no prayer the
  // column is headed by the note alone, so it is never a "Prayer" heading over just a spellbook.
  // Both are pre-fight cues; keeping them together avoids a new grid column.
  const noteBlock = note === ''
    ? ''
    : html`<div class="doll-spellbook">${prayer === '' ? '' : html`<div class="setup-sub">Spellbook</div>`}${note}</div>`;
  const prayerBody = prayer === '' && note === '' ? '' : html`${prayer}${noteBlock}`;
  const prayerTitle = prayer === '' ? 'Spellbook' : 'Prayer';
  // Neither an equipment panel nor an inventory nor a prayer/spellbook answer (a bank that is not
  // known, and no wiki example): no layout, and no key of marks nothing shows. What stops the setup
  // says why, above.
  const layout = main === '' && inventories.length === 0 && prayerBody === ''
    ? ''
    : html`<div class="gear-layout"><div class="doll-layout${prayerBody === '' ? '' : ' has-prayer'}">${main}${
        prayerBody === '' ? '' : column('doll-prayer', prayerTitle, prayerBody)
      }${
        inventories.length === 0 ? '' : column('doll-pack', 'Inventory', inventoryOf(inventories, panelState))
      }<div class="doll-col doll-side">${hasSlots ? sideOf(withSlots, panelState, parts, hint, legend) : legend}</div></div></div>`;

  // The other inventories of the wiki's page, side by side as far as the width allows. Where the
  // setup has no inventory of its own they are what there is to pack, and stand in sight below
  // the layout ("From my bank" draws each found-only, so the bank still gives an inventory);
  // beside an inventory of its own they are the wiki's others, and fold with its examples.
  const pageInventories = extras.length === 0
    ? ''
    : html`<div class="doll-extras"><div class="setup-sub">${ownInventory ? 'Other inventories on this wiki page' : 'Inventories on this wiki page'}</div><div class="doll-more">${extras.map(
        (extra, i) => html`<div class="doll-col doll-extra"><div class="setup-label">${parts.extraLabel(extra)}</div>${packOf(extra, panelState, `x${i}`)}</div>`,
      )}</div></div>`;
  // The wiki's other example loadouts stand in one row below, folded: they are the wiki's, not
  // the setup on screen; so are the other inventories beside one of its own.
  const folded = below.length + (ownInventory ? extras.length : 0);
  const reference = folded === 0
    ? ''
    : html`<div class="doll-below">${
        below.length === 0
          ? ''
          : html`<div class="doll-more">${below.map((loadout, i) =>
              column('doll-example', `Wiki example: ${loadout.label ?? ''}`, loadoutOf(loadout, `load${i + offset}`, parts.slotLabel), true),
            )}</div>`
      }${ownInventory ? pageInventories : ''}</div>`;
  // How Magic is used here (the spells, what each rune is for, encounter notes), below the layout
  // so it has room and never crowds the inventory column. Reads the shown inventory's rune pouch
  // for the per-rune purposes; '' where the setup carries no magic-usage data.
  const magic = magicUsage(view, listOf(inventories[tab]?.runePouch?.runes));
  return html`${layout}${magic}${ownInventory || pageInventories === '' ? '' : html`<div class="doll-below">${pageInventories}</div>`}${
    fold('examples', `Wiki examples (${folded})`, folds.examples === true, reference, 'doll-reference')
  }`;
}
