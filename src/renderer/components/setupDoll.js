// Setup doll: one setup drawn the way the wiki draws a setup on its strategy pages. On the left
// the equipment panel, with the eleven worn slots in the game's arrangement; beside it the
// inventory, as the wiki's grid of 28 with the rune pouch under it; beside those the details of
// a slot that was opened. Below them the wiki's example loadouts and the other inventories of
// the page, drawn the same way. This is the panel's default presentation; its "Details" switch
// shows the full list of slot rows instead (setupPanel.js).
//
// Each item shows its picture and, in its corners, marks without words: found in the synced
// bank or not (Recommended, and the wiki's examples), a warning, an estimate, an item that is
// required. Under the pointer and the keyboard focus it shows a card (tipCard.js) with its name,
// the one reason of its slot and its warnings, or for Recommended the wiki's ranked list of the
// slot, short. A slot is a button: it opens the details of its slot, as the row of the full list
// does, through the same action.
//
// The doll only lays out. Every sentence is a reason of the catalogue (quiet, with the mark of
// its provenance); what it writes itself are the names of slots, headings, labels of marks and
// a line on how it is used. The parts of the panel it shows as they are (the details of a slot,
// the label of a slot or of an inventory) are handed in by setupPanel.js.
import '../styles/blocks.css';
import '../styles/doll.css';
import { formatGp, formatNumber } from '../../shared/format.js';
import { html } from '../html.js';
import { STATUSES } from './inventoryGrid.js';
import { invPanel, stackText } from './invPanel.js';
import { itemIcon, wikiImageUrl } from './itemIcon.js';
import { quietReasonLine, reasonText } from './reasonLine.js';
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

// The wiki's pictures of the empty slots of the game, drawn faint where a slot holds nothing.
const SILHOUETTES = {
  head: 'Head slot.png',
  cape: 'Cape slot.png',
  neck: 'Neck slot.png',
  ammo: 'Ammo slot.png',
  weapon: 'Weapon slot.png',
  body: 'Body slot.png',
  shield: 'Shield slot.png',
  legs: 'Legs slot.png',
  hands: 'Hands slot.png',
  feet: 'Feet slot.png',
  ring: 'Ring slot.png',
};

// The lists of a gear table that have no slot in the panel, shown as slots of their own below
// it, with a caption.
const OTHER_LISTS = [['twoHanded', 'Two-handed'], ['special', 'Special']];

// The marks of a slot: [class, sign], for the eye only (the card names them in words, by
// TIP_STATES). Where each stands is the stylesheet's.
const MARKS = {
  found: ['doll-mark-found', '\u2713'],
  missing: ['doll-mark-missing', '\u2717'],
  warning: ['doll-mark-warning', '!'],
  estimate: ['doll-mark-estimate', '~'],
  required: ['doll-mark-required', '\u2691'],
};

// The marks the legend explains, in its order, and the statuses of an inventory cell.
const LEGEND = ['found', 'missing', 'warning', 'estimate', 'required'];
const CELL_MARKS = ['partial', 'otherDose', 'substitute', 'placeholder', 'unresolved'];

// The line under the legend: how the doll is used.
const HINT = {
  bank: 'Point at an item for why it was chosen. Select a slot for everything behind the choice.',
  recommended: "Point at a slot for the wiki's choices. Select it for the wiki's whole list.",
};
// A Recommended card lists so many rows of a slot's list; the rest are in its details.
const RANKS_SHOWN = 6;

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const pressed = (yes) => (yes ? 'true' : 'false');
const isOpen = (expanded, slot) => isRecord(expanded) && Object.hasOwn(expanded, slot) && expanded[slot] === true;

function silhouette(slot) {
  if (!Object.hasOwn(SILHOUETTES, slot)) return '';
  return html`<img class="doll-silhouette" src="${wikiImageUrl(SILHOUETTES[slot])}" alt="" width="36" height="36" loading="lazy">`;
}

const marksOf = (keys) => keys.map((key) => html`<span class="doll-mark ${MARKS[key][0]}" aria-hidden="true">${MARKS[key][1]}</span>`);

// === WHAT EACH SLOT HOLDS ===
// A frame: { item: { name, image }|null, name, qty, marks: [key of MARKS], body }. `name` is
// what the card calls a slot that holds no item.

// From my bank: the pick of each slot, with its reason and its warnings.
function bankFrame(entry, now) {
  const pick = isRecord(entry.pick) ? entry.pick : null;
  const warnings = listOf(entry.warnings).filter((warning) => reasonText(warning, now) !== '');
  const marks = [];
  if (entry.reason?.code === 'REQUIRED') marks.push('required');
  else if (entry.reason?.provenance === 'ESTIMATE') marks.push('estimate');
  if (warnings.length > 0) marks.push('warning');
  return {
    item: pick === null ? null : { name: pick.name, image: pick.image },
    name: 'Empty',
    qty: null,
    marks,
    body: [quietReasonLine(entry.reason, now), ...warnings.map((warning) => quietReasonLine(warning, now))],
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

// The wiki's ranked list of a slot, short: each row by its number, its items with their icons,
// a tick on what was found and the price of what was not; the wiki's notes and conditions are
// left to the details.
function ranksOf(list) {
  const rows = listOf(list?.rows);
  const firstOwned = list?.firstOwned?.row ?? null;
  const shown = rows.slice(0, RANKS_SHOWN);
  const more = rows.length - shown.length;
  return html`<ol class="tip-ranks">${shown.map((row) => {
    const items = itemsOf(row).map(([sign, alt]) => {
      const price = priceOf(alt);
      return html`<span class="tip-alt${alt?.owned === true ? ' tip-alt-found' : ''}"><span class="tip-sep">${sign}</span>${itemIcon({ name: alt?.ref?.wikiName, image: alt?.ref?.image })}<span class="tip-alt-name">${alt?.ref?.wikiName ?? ''}</span>${
        alt?.owned === true ? html`<span class="tip-tick" role="img" aria-label="found">\u2713</span>` : ''
      }${price === '' ? '' : html`<span class="tip-price">${price}</span>`}</span>`;
    });
    return html`<li class="tip-rank${firstOwned !== null && row?.row === firstOwned ? ' tip-rank-found' : ''}"><span class="tip-rank-n">${row?.row}</span><span class="tip-rank-items">${
      items.length === 0 ? html`<span class="tip-alt-name">${row?.text ?? ''}</span>` : items
    }</span></li>`;
  })}</ol>${more > 0 ? html`<div class="tip-more">${more === 1 ? '1 more row' : `${more} more rows`} in the details of the slot</div>` : ''}`;
}

// Recommended: the wiki's first choice of each list, marked found or not where the bank is known.
function recommendedFrame(list, bankKnown) {
  const first = firstAlt(list);
  const marks = first === null ? [] : first.owned === true ? ['found'] : bankKnown ? ['missing'] : [];
  const [row] = listOf(list?.rows);
  return {
    item: first === null ? null : { name: first.ref?.wikiName ?? '', image: first.ref?.image },
    name: isText(row?.text) ? row.text : 'Nothing listed',
    qty: null,
    marks,
    body: ranksOf(list),
  };
}

// An item of a wiki example, or one that is carried: its picture, the amount of a stack and a
// tick where it was found.
function itemFrame(ref, { qty = null, owned = false } = {}) {
  return {
    item: { name: ref?.wikiName ?? '', image: ref?.image },
    name: ref?.wikiName ?? '',
    qty: Number.isInteger(qty) ? qty : null,
    marks: owned === true ? ['found'] : [],
    body: '',
  };
}

// === DRAWING ===

// One slot. frame: what it holds, null for a slot the setup says nothing of (its silhouette and
// no more). key: what the id of its card starts with. toggles: whether it opens the details of
// its slot. place: the class that puts it in the panel, or nothing for a slot of its own.
function slotOf(slot, frame, { key, toggles, expanded, slotLabel, place = '' }) {
  if (frame === null) {
    return html`<div class="doll-slot doll-slot-empty${place === '' ? '' : ` ${place}`}"><span class="doll-btn" aria-hidden="true">${silhouette(slot)}</span></div>`;
  }
  const id = `tip-${key}-${slot}`;
  const label = slotLabel(slot);
  const name = frame.item === null ? frame.name : frame.item.name;
  const open = toggles && isOpen(expanded, slot);
  const stack = stackText(frame.qty);
  const inside = html`${frame.item === null ? silhouette(slot) : itemIcon(frame.item)}${stack === '' ? '' : html`<span class="doll-qty">${stack}</span>`}${marksOf(frame.marks)}`;
  const control = toggles
    ? html`<button type="button" class="doll-btn" id="doll-${slot}" data-action="setup-toggle" data-slot="${slot}" aria-expanded="${pressed(open)}" aria-label="${label}: ${name}" ${describedBy(id)}>${inside}</button>`
    : html`<span class="doll-btn" tabindex="0" role="img" aria-label="${label}: ${name}" ${describedBy(id)}>${inside}</span>`;
  const card = tipCard(id, {
    icon: frame.item === null ? '' : itemIcon(frame.item),
    label,
    name,
    qty: frame.qty === null ? '' : `\u00d7 ${formatNumber(frame.qty)}`,
    states: frame.marks,
    body: frame.body,
  });
  return html`<div class="doll-slot${place === '' ? '' : ` ${place}`}${frame.item === null ? ' doll-slot-empty' : ''}${open ? ' doll-slot-open' : ''}" ${tipFor(id)}>${control}${card}</div>`;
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
  const frameOf = (entry) => (recommended ? recommendedFrame(entry, bankKnown) : bankFrame(entry, now));
  const frames = Object.fromEntries(Object.keys(DOLL_SLOTS).filter((slot) => isRecord(slots[slot])).map((slot) => [slot, frameOf(slots[slot])]));
  const options = { key: 'doll', toggles: true, expanded, slotLabel };
  // Recommended: the lists without a place in the panel. From my bank: the special-attack weapons
  // that were found, which are carried.
  const others = recommended
    ? OTHER_LISTS.filter(([slot]) => isRecord(slots[slot])).map(([slot, caption]) => [slot, frameOf(slots[slot]), caption])
    : listOf(result.special).map((entry, i) => [`carry${i}`, itemFrame(entry?.ref, { owned: entry?.owned }), 'Carry']);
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
  const options = { key, toggles: false, expanded: null, slotLabel };
  return html`${panelOf(frames, options)}${othersOf(others, options)}`;
}

// The wiki inventories of the variant: the one chosen, with a tab for each where there are several.
function inventoryOf(inventories, state) {
  if (inventories.length === 0) return '';
  const { inventoryTab, now } = state;
  const tab = Number.isInteger(inventoryTab) && inventoryTab >= 0 && inventoryTab < inventories.length ? inventoryTab : 0;
  return html`${
    inventories.length > 1
      ? html`<div class="setup-tabs">${inventories.map(
          (inventory, i) =>
            html`<button type="button" class="setup-seg" data-action="setup-inventory" data-index="${i}" aria-pressed="${pressed(i === tab)}">${inventory?.label ?? ''}</button>`,
        )}</div>`
      : html`<div class="setup-label">${inventories[0]?.label ?? ''}</div>`
  }${invPanel(inventories[tab], now, 'inv')}`;
}

// The statuses the cells of an inventory show, for the legend.
const statusesOf = (inventory) => [...listOf(inventory?.cells), ...listOf(inventory?.overflow)].map((cell) => cell?.status).filter((status) => typeof status === 'string');

// What the doll's marks mean, those it shows, and how it is used.
function legendOf(marks, statuses, mode) {
  const shown = new Set(marks);
  if (statuses.includes('owned') || statuses.includes('otherDose')) shown.add('found');
  if (statuses.includes('missing')) shown.add('missing');
  const doll = LEGEND.filter((key) => shown.has(key));
  const cells = CELL_MARKS.filter((key) => statuses.includes(key));
  const entry = (sign, className, label) => html`<li><span class="doll-key ${className}" aria-hidden="true">${sign}</span>${label}</li>`;
  return html`<div class="doll-legend">${
    doll.length + cells.length === 0
      ? ''
      : html`<ul class="doll-legend-marks">${doll.map((key) => entry(MARKS[key][1], MARKS[key][0], TIP_STATES[key][1]))}${cells.map((key) =>
          entry(STATUSES[key][2], STATUSES[key][0], STATUSES[key][1]),
        )}</ul>`
  }<p class="doll-hint">${HINT[mode === 'recommended' ? 'recommended' : 'bank']}</p></div>`;
}

// The details of the slots that are open, in the order of the panel; the legend while none is.
function sideOf(result, state, parts, legend) {
  const slots = result.slots;
  const open = [...Object.keys(DOLL_SLOTS), ...OTHER_LISTS.map(([slot]) => slot)].filter((slot) => isRecord(slots[slot]) && isOpen(state.expanded, slot));
  if (open.length === 0) return legend;
  return open.map((slot) => html`<section class="slot-card" aria-label="${parts.slotLabel(slot)}">${parts.slotDetails(slot)}</section>`);
}

const column = (className, title, content) => html`<div class="doll-col ${className}"><div class="setup-sub">${title}</div>${content}</div>`;

// view: a SetupView with a result. state: { now, expanded?, inventoryTab? }, the panel's state.
// parts: what setupPanel.js hands in:
//   slotLabel(slot)     the name of a slot or a list ("Weapon", "Two-handed weapon")
//   slotDetails(slot)   the details of a slot that is open, as markup
//   extraLabel(extra)   the name an inventory of the page stands under
// → markup: the equipment, the inventory and the details side by side, then the wiki's other
// examples and inventories.
export function setupDoll(view, state, parts) {
  const { result } = view;
  const panelState = { now: state?.now, expanded: isRecord(state?.expanded) ? state.expanded : {}, inventoryTab: state?.inventoryTab };
  const slots = isRecord(result.slots) ? result.slots : {};
  const loadouts = listOf(result.loadouts).filter(isRecord);
  const inventories = listOf(result.inventories).filter(isRecord);
  const extras = listOf(view.extras).filter(isRecord);
  const withSlots = { ...result, slots };

  // The panel shows the picks or the wiki's lists; a setup without them (a wiki example, a bank
  // that is not known) shows its first example in their place.
  const hasSlots = Object.keys(slots).length > 0;
  const equipment = hasSlots ? equipmentOf(withSlots, panelState, parts.slotLabel) : null;
  const main = equipment !== null
    ? column('doll-gear', 'Equipment', equipment.markup)
    : loadouts.length > 0
      ? column('doll-gear', `Wiki example: ${loadouts[0].label ?? ''}`, loadoutOf(loadouts[0], 'load0', parts.slotLabel))
      : '';
  const below = equipment !== null ? loadouts : loadouts.slice(1);
  const offset = equipment !== null ? 0 : 1;
  const tab = Number.isInteger(panelState.inventoryTab) && panelState.inventoryTab >= 0 && panelState.inventoryTab < inventories.length ? panelState.inventoryTab : 0;
  const legend = legendOf(equipment?.marks ?? [], statusesOf(inventories[tab]), result.mode);

  return html`<div class="doll-layout">${main}${
    inventories.length === 0 ? '' : column('doll-pack', 'Inventory', inventoryOf(inventories, panelState))
  }<div class="doll-col doll-side">${hasSlots ? sideOf(withSlots, panelState, parts, legend) : legend}</div></div>${
    below.length === 0
      ? ''
      : html`<div class="doll-more">${below.map((loadout, i) =>
          column('doll-example', `Wiki example: ${loadout.label ?? ''}`, loadoutOf(loadout, `load${i + offset}`, parts.slotLabel)),
        )}</div>`
  }${
    extras.length === 0
      ? ''
      : html`<div class="doll-extras"><div class="setup-sub">${inventories.length > 0 ? 'Other inventories on this wiki page' : 'Inventories on this wiki page'}</div><div class="doll-more">${extras.map(
          (extra, i) => html`<div class="doll-col doll-extra"><div class="setup-label">${parts.extraLabel(extra)}</div>${invPanel(extra, panelState.now, `x${i}`)}</div>`,
        )}</div></div>`
  }`;
}
