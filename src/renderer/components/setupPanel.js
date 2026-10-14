// Setup panel: one setup of an activity, as the main process sends it (a SetupView). From top
// to bottom: the switch between "From my bank" and "Recommended (wiki)", the strip of the
// wiki's setups, what stops the setup, the notes above the slots, the slots, what to carry,
// what the task asks the player to bring, the wiki's example loadouts, the inventory (or, where
// the wiki has none, GearScape's default list), and the other inventories of the wiki page.
//
// The panel only lays out. Every sentence about the account is a reason of the catalogue;
// what the panel writes itself are headings, labels of controls and notices about the app's
// own data. Its buttons name actions that the hosting view defines.
//
// The slots, the inventories and the wiki's examples are drawn in one of two ways. By default
// as the wiki draws a setup (setupDoll.js): the equipment panel, the inventory grid and the
// details of a slot that is opened, with the lines above them kept short. With the switch
// "Full list" (state.details) as the full list of slot rows below (listBody). What both show
// stands outside that choice.
import '../styles/blocks.css';
import '../styles/setup.css';
import { formatDay, formatGp, formatNumber } from '../../shared/format.js';
import { WORN_SLOTS } from '../../shared/setup/gearCell.js';
import { datasetLabel } from '../datasetLabels.js';
import { html, raw } from '../html.js';
import { inventoryGrid } from './inventoryGrid.js';
import { itemIcon } from './itemIcon.js';
import { quietReasonLine, reasonLine } from './reasonLine.js';
import { setupDoll } from './setupDoll.js';

const WIKI_PAGES = 'https://oldschool.runescape.wiki/w/';

// The two positions of the mode switch, [mode, label], in the order they are shown. The
// Settings view offers the same two.
export const SETUP_MODES = Object.freeze([
  Object.freeze(['bank', 'From my bank']),
  Object.freeze(['recommended', 'Recommended (wiki)']),
]);

// The lists of a gear table and the slots an item is worn in, as headings.
const SLOT_LABELS = {
  weapon: 'Weapon',
  twoHanded: 'Two-handed weapon',
  shield: 'Shield',
  head: 'Head',
  cape: 'Cape',
  neck: 'Neck',
  ammo: 'Ammunition',
  body: 'Body',
  legs: 'Legs',
  hands: 'Hands',
  feet: 'Feet',
  ring: 'Ring',
  special: 'Special attack',
};

const NO_DATA_TEXT =
  'Setup data from the OSRS Wiki is not available yet. Check the connection, then use Refresh data under Settings.';
const TO_RECOMMENDED = "Show the wiki's recommendation";
const ON_TASK_SWITCH = 'I am on a Slayer task for this boss';
const CANT_USE = "I can't use this";
// The switch between the wiki's way of drawing a setup and the full list of its slot rows.
// "Details" is the button of a slot row, and of a boss without a setup.
const DETAILS_SWITCH = 'Full list';
const REQUIRED_TITLE = 'Required for this task';
const CONDITIONAL_TITLE = 'Only for some monsters of this task';

// A row shows at most this many of the items that were passed over (amendment 16.3).
const SKIPPED_SHOWN = 3;
// The notes that speak of the wiki page. They stand last and take the place of the source line.
const PAGE_NOTES = ['CROSSCHECK_MISMATCH', 'PAGE_STALE'];
const TASK_NOTES = ['ON_TASK', 'ON_TASK_UNKNOWN'];
// How the answer of a condition is worded. A condition without an answer is shown by its text.
const CONDITION_ANSWERS = { met: 'yes', unmet: 'no', unknown: 'not known' };

const TICK = html`<span class="tick" role="img" aria-label="found">&#10003;</span>`;
// The marks of a line of what the task asks the player to bring: status → [class, what the
// mark says to someone who does not see it, the mark]. A line without a status has none: a
// reminder, and anything said while the bank is not known. The classes are written out in
// full: the stylesheet check looks for each name in the source.
const REQUIRED_MARKS = {
  owned: ['req-owned', 'found', raw('&#10003;')],
  missing: ['req-missing', 'not found', raw('&#10007;')],
};
// Holds the place of an icon in a slot that is empty.
const NO_ICON = html`<span class="item-icon item-icon-none"></span>`;

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object';
const isText = (value) => typeof value === 'string' && value !== '';
const pressed = (yes) => (yes ? 'true' : 'false');
const slotLabel = (slot) => (Object.hasOwn(SLOT_LABELS, slot) ? SLOT_LABELS[slot] : String(slot));
const iconOf = (ref) => itemIcon({ name: ref?.wikiName, image: ref?.image });

// One line per reason, each drawn by `line` (reasonLine, or quietReasonLine above the doll), in
// the order given; nothing for a list without a sentence. Drawn with reasonLine it is
// reasonList() of reasonLine.js.
function reasonsOf(reasons, now, line = reasonLine) {
  const lines = listOf(reasons).map((reason) => line(reason, now)).filter((drawn) => drawn !== '');
  return lines.length === 0 ? '' : html`<div class="reason-list">${lines}</div>`;
}

// How the user reads a setup: as the wiki draws it, or as the full list of its slot rows (the
// switch "Full list"). It is one choice for every view that shows a setup, for the session:
// renderer/index.js gives the state of every view the same object `shared`, and the choice is
// its `setupDetails`. A state without that object reads as the doll.
export const fullListOf = (state) => isRecord(state?.shared) && state.shared.setupDetails === true;

// Turns the switch "Full list" over in `state.shared`; a state without that object is given one.
export function toggleFullList(state) {
  const shared = isRecord(state.shared) ? state.shared : {};
  shared.setupDetails = !fullListOf(state);
  state.shared = shared;
}

// → the address of a wiki page: its title with underscores for spaces, each part of the path
// percent-encoded; null for a title that is none. Whatever the title holds, the address stays
// on the wiki.
export function wikiPageUrl(title) {
  if (!isText(title)) return null;
  return WIKI_PAGES + title.replaceAll(' ', '_').split('/').map(encodeURIComponent).join('/');
}

// The place of a variant in the strip (D36): gear tables, then special-purpose ones, then
// those the account is known not to meet a requirement of, then the tables that list only a
// part of a setup, then the wiki's examples. A requirement that is not known moves nothing.
const STRIP_GROUPS = [0, 1, 2, 3, 4];
function stripGroup(variant) {
  if (variant?.kind === 'example') return 4;
  if (variant?.partial === true) return 3;
  if (listOf(variant?.requires).some((entry) => entry?.status === 'unmet')) return 2;
  return variant?.special === true ? 1 : 0;
}

// variants: [VariantSummary] in wiki order. → the same summaries in the order of the strip,
// as a new list; inside a group the wiki's order stays.
export function stripOrder(variants) {
  const summaries = listOf(variants);
  return STRIP_GROUPS.flatMap((group) => summaries.filter((variant) => stripGroup(variant) === group));
}

function modeSwitch(current) {
  return html`<div class="setup-modes" role="group" aria-label="Setup mode">${SETUP_MODES.map(
    ([mode, label]) =>
      html`<button type="button" class="setup-seg" data-action="setup-mode" data-mode="${mode}" aria-pressed="${pressed(mode === current)}">${label}</button>`,
  )}</div>`;
}

// Pressed, the setup is shown as the full list of its slot rows.
const detailsSwitch = (details) =>
  html`<button type="button" class="setup-seg setup-view-toggle" data-action="setup-details" aria-pressed="${pressed(details)}">${DETAILS_SWITCH}</button>`;

function variantButton(variant, chosenId) {
  const { label, style } = variant;
  // The style only where it says more than the label does.
  const styled = isText(style) && style.toLowerCase() !== String(label).toLowerCase();
  const covered = Number.isInteger(variant.filled) && Number.isInteger(variant.listed);
  return html`<button type="button" class="setup-variant" data-action="setup-variant" data-variant="${variant.id}" aria-pressed="${pressed(variant.id === chosenId)}"><span class="setup-variant-label">${label}</span>${
    styled ? html`<span class="setup-variant-style">${style}</span>` : ''
  }${covered ? html`<span class="setup-variant-cover">${variant.filled} of ${variant.listed} slots</span>` : ''}${
    // "default" is the variant that opens while the user has chosen none.
    variant.isDefault === true ? html`<span class="badge badge-gold">default</span>` : ''
  }${
    // One of the tables of the wiki's page on Slayer training, written for every task.
    variant.source === 'wikiGeneric' ? html`<span class="badge badge-blue">wiki general</span>` : ''
  }${variant.special === true ? html`<span class="badge badge-purple">special purpose</span>` : ''}${
    // A table that lists one weapon for one room of a raid, not what to wear.
    variant.partial === true ? html`<span class="badge badge-muted">part of a setup</span>` : ''
  }${
    listOf(variant.requires)
      .filter((entry) => entry?.status === 'unmet')
      .map((entry) => html`<span class="badge badge-orange">needs ${entry.text}</span>`)
  }${variant.kind === 'example' ? html`<span class="badge badge-muted">wiki example</span>` : ''}</button>`;
}

function variantStrip(view) {
  const variants = stripOrder(view.variants).filter(isRecord);
  if (variants.length === 0) return '';
  return html`<div class="setup-strip" role="group" aria-label="Wiki setups">${variants.map((variant) => variantButton(variant, view.chosen?.variantId))}</div>`;
}

// What stops the setup. With an unknown bank, the way to the view that needs none. line: how a
// sentence is drawn (reasonLine, or quietReasonLine above the doll).
function blockersOf(result, now, line = reasonLine) {
  const blockers = listOf(result.blockers);
  if (blockers.length === 0) return '';
  const bankUnknown = result.mode === 'bank' && blockers.some((entry) => entry?.code === 'BANK_UNKNOWN');
  return html`<div class="setup-blockers">${blockers.map((entry) => line(entry, now))}${
    bankUnknown
      ? html`<button type="button" class="btn btn-sm" data-action="setup-mode" data-mode="recommended">${TO_RECOMMENDED}</button>`
      : ''
  }</div>`;
}

// "From the wiki page …": the page the chosen variant stands on, and the day it was last read.
function sourceLine(view) {
  const summary = listOf(view.variants).find((variant) => variant?.id === view.chosen?.variantId);
  const url = wikiPageUrl(summary?.page);
  if (url === null) return '';
  const page = listOf(view.activity?.pages).find((entry) => entry?.title === summary.page);
  return html`<button type="button" class="link" data-action="open-external" data-url="${url}">From the wiki page ${summary.page}, tab ${summary.label}${
    Number.isFinite(page?.checkedAt) ? `, read ${formatDay(page.checkedAt)}` : ''
  }</button>`;
}

// The lines above the slots (amendment 16.6): the reason of the variant, then the notes in
// the order the main process sends them. Nothing is sorted here. Two things are added at
// fixed places: the on-task switch and the source line. line: how a sentence is drawn.
function notesOf(view, state, line = reasonLine) {
  const { result } = view;
  const { now } = state;
  const context = isRecord(result.context) ? result.context : {};
  const notes = listOf(result.notes);
  const codes = notes.map((note) => note?.code);

  // Next to the line about the task; without one, where it would stand: behind what the
  // setup needs. An account that is on a task of its own has nothing to switch.
  const taskAt = codes.findIndex((code) => TASK_NOTES.includes(code));
  const afterNeeds = codes.findIndex((code) => code !== 'VARIANT_REQUIRES');
  const switchAt = taskAt !== -1 ? taskAt + 1 : afterNeeds === -1 ? notes.length : afterNeeds;
  const switchedOn = state.onTask === true;
  // Drawn only where it switches something: the boss can be a Slayer task and the table on
  // screen lists an item that works on a task alone. The main process says so. A Slayer task
  // and a monster's page have the account's own task, and there is nothing to switch.
  const taskSwitch = view.taskSwitch === true && view.activity?.kind === 'boss' && (context.onTask !== true || switchedOn)
    ? html`<button type="button" class="setup-seg" data-action="setup-on-task" aria-pressed="${pressed(switchedOn)}">${ON_TASK_SWITCH}</button>`
    : '';

  // A note about the wiki page stands last and takes the place of the source line.
  const pageAt = codes.findIndex((code) => PAGE_NOTES.includes(code));

  const lines = [];
  for (let i = 0; i <= notes.length; i += 1) {
    if (i === switchAt) lines.push(taskSwitch);
    if (i < notes.length) lines.push(line(notes[i], now));
  }
  return html`<div class="setup-notes">${line(result.variantReason, now)}${lines}${pageAt === -1 ? sourceLine(view) : ''}</div>`;
}

// One item of a list under the slots: the slot it is worn in (where that is said), its icon
// and wiki name, the amount of a stack, and a tick when it was found.
function itemLine(ref, { slot = null, qty = null, owned = false } = {}) {
  return html`<li class="setup-item">${slot === null ? '' : html`<span class="setup-item-slot">${slotLabel(slot)}</span>`}${iconOf(ref)}<span class="setup-item-name">${
    ref?.wikiName ?? ''
  }</span>${Number.isInteger(qty) ? html`<span class="setup-item-qty">${formatNumber(qty)}</span>` : ''}${owned === true ? TICK : ''}</li>`;
}

// The sentence about an item that was passed over or is the alternative, behind its icon, so
// the item is found by its picture as well as by its name. Nothing without a sentence.
function itemReason(icon, reason, now) {
  const line = reasonLine(reason, now);
  return line === '' ? '' : html`<div class="setup-item-reason">${icon}${line}</div>`;
}

// What an expanded row shows, in the order of amendment 16.3.
function slotMore(slotResult, now) {
  const { pick, alternative } = slotResult;
  const skipped = listOf(slotResult.skipped).slice(0, SKIPPED_SHOWN);
  const switches = listOf(slotResult.switches);
  return html`<div class="setup-slot-more">${reasonsOf(slotResult.details, now)}${
    skipped.length === 0 ? '' : html`<div class="setup-sub">Passed over</div>${skipped.map((entry) => itemReason(iconOf(entry?.ref), entry?.reason, now))}`
  }${isRecord(alternative) ? html`<div class="setup-sub">Alternative</div>${itemReason(itemIcon(alternative.pick), alternative.reason, now)}` : ''}${
    switches.length === 0
      ? ''
      : html`<div class="setup-sub">Switch items</div><ul class="setup-items">${switches.map((entry) => itemLine(entry?.ref, { owned: entry?.owned }))}</ul>`
  }${
    // Marks the copy that was found, so the next setup is built without it.
    isRecord(pick) && Number.isInteger(pick.ownedId)
      ? html`<button type="button" class="btn btn-sm" data-action="setup-unusable" data-item="${pick.ownedId}">${CANT_USE}</button>`
      : ''
  }</div>`;
}

// slot: a worn slot. slotResult: its SlotBank. state: the panel's state; read are now and
// expanded. → markup of one row of bank mode, with the id 'setup-slot-<slot>': the icon, the
// item or "Empty", the one reason why, and every warning. Expanded, what is behind the choice.
export function slotRow(slot, slotResult, state) {
  if (!isRecord(slotResult)) return '';
  const { now, expanded } = isRecord(state) ? state : {};
  const { pick } = slotResult;
  const open = isRecord(expanded) && Object.hasOwn(expanded, slot) && expanded[slot] === true;
  return html`<div class="setup-slot" id="setup-slot-${slot}"><div class="setup-slot-main"><div class="setup-slot-name">${slotLabel(slot)}</div>${
    isRecord(pick) ? itemIcon(pick) : NO_ICON
  }<div class="setup-slot-body">${
    isRecord(pick) ? html`<div class="setup-slot-item">${pick.name}</div>` : html`<div class="setup-slot-item setup-slot-empty">Empty</div>`
  }${reasonLine(slotResult.reason, now)}${listOf(slotResult.warnings).map((warning) => reasonLine(warning, now))}</div><button type="button" class="btn btn-sm" data-action="setup-toggle" data-slot="${slot}" aria-expanded="${pressed(open)}">${
    open ? 'Hide' : 'Details'
  }</button></div>${open ? slotMore(slotResult, now) : ''}</div>`;
}

const separator = (sign) => html`<span class="rec-sep">${sign}</span>`;
const joined = (items, sign) => items.flatMap((entry, i) => (i === 0 ? [entry] : [separator(sign), entry]));

function conditionText(condition) {
  const answer = Object.hasOwn(CONDITION_ANSWERS, condition?.status) ? CONDITION_ANSWERS[condition.status] : null;
  return answer === null ? condition?.text ?? '' : `${condition.text}: ${answer}`;
}

// One alternative of a wiki row: icon and wiki name; a tick when it was found, with the name
// of what was found where that is another; for one that was not found its price, or that it
// cannot be traded; every wiki note in full; and the answer to each condition.
function alternative(alt) {
  const owned = alt?.owned === true;
  // A price that is not known is not shown at all, never as 0.
  const priced = Number.isFinite(alt?.price) && alt.price > 0;
  const price = owned ? '' : priced ? `about ${formatGp(alt.price)}` : alt?.tradeable === false ? 'untradeable' : '';
  return html`<span class="rec-alt${owned ? ' rec-alt-owned' : ''}">${iconOf(alt?.ref)}<span class="rec-name">${alt?.ref?.wikiName ?? ''}</span>${
    owned ? html`${TICK}${isText(alt.ownedName) ? html`<span class="rec-as">${alt.ownedName}</span>` : ''}` : ''
  }${price === '' ? '' : html`<span class="rec-price">${price}</span>`}${listOf(alt?.notes).map((note) => html`<span class="rec-note">${note}</span>`)}${
    listOf(alt?.conditions).map((condition) => html`<span class="rec-cond">${conditionText(condition)}</span>`)
  }</span>`;
}

// One list of the wiki's gear table, as the wiki writes it: "+" between what is used
// together, ">" between what is preferred, "/" between what is equal. Nothing is added up.
function recommendedList(slot, list) {
  const first = list?.firstOwned?.row ?? null;
  return html`<section class="rec-list"><h4 class="setup-sub">${slotLabel(slot)}</h4><ol class="rec-rows">${listOf(list?.rows).map((row) => {
    const parts = listOf(row?.parts).map((part) => joined(listOf(part?.tiers).map((tier) => joined(listOf(tier?.alts).map(alternative), '/')), '>'));
    return html`<li class="rec-row${first !== null && row?.row === first ? ' rec-row-first' : ''}" value="${row?.row}">${
      isText(row?.lead) ? html`<span class="rec-lead">${row.lead}</span>` : ''
    }${parts.length === 0 ? html`<span class="rec-text">${row?.text ?? ''}</span>` : joined(parts, '+')}</li>`;
  })}</ol></section>`;
}

// The slots of a result: the rows of bank mode in slot order, or the wiki's lists in the
// order of the table. Nothing for an example loadout, and in bank mode with an unknown bank.
function slotsOf(result, state) {
  const slots = isRecord(result.slots) ? result.slots : {};
  if (result.mode === 'recommended') {
    const lists = Object.entries(slots);
    return lists.length === 0 ? '' : html`<div class="setup-rec">${lists.map(([slot, list]) => recommendedList(slot, list))}</div>`;
  }
  const worn = WORN_SLOTS.filter((slot) => Object.hasOwn(slots, slot));
  return worn.length === 0 ? '' : html`<div class="setup-slots">${worn.map((slot) => slotRow(slot, slots[slot], state))}</div>`;
}

const block = (title, content) => html`<div class="setup-block"><div class="setup-sub">${title}</div>${content}</div>`;

// The special-attack weapons that were found: carried, not worn.
function carryBlock(result) {
  const special = listOf(result.special);
  if (result.mode !== 'bank' || special.length === 0) return '';
  return block('Carry', html`<ul class="setup-items">${special.map((entry) => itemLine(entry?.ref, { owned: entry?.owned }))}</ul>`);
}

// One line of what the task asks the player to bring (a RequiredLine): the item with its icon,
// or the words of a reminder; what the bank holds of it where that is known; a mark where its
// status says found or not found; and its sentences, each drawn by `draw`.
function requiredLine(line, now, draw) {
  const mark = Object.hasOwn(REQUIRED_MARKS, line.status) ? REQUIRED_MARKS[line.status] : null;
  const ref = isRecord(line.ref) ? line.ref : null;
  return html`<li class="req-line${mark === null ? '' : ` ${mark[0]}`}">${
    mark === null ? '' : html`<span class="req-mark" role="img" aria-label="${mark[1]}">${mark[2]}</span>`
  }${ref === null ? html`<span class="req-text">${line.text ?? ''}</span>` : html`${iconOf(ref)}<span class="req-name">${ref.wikiName ?? ''}</span>`}${
    Number.isInteger(line.have) ? html`<span class="req-have">${formatNumber(line.have)}</span>` : ''
  }${reasonsOf(line.reasons, now, draw)}</li>`;
}

// What the task asks the player to bring (amendment 10.3, 16.5), once above the inventories,
// whatever tab of them is open. A line that counts only against some monsters of the task, of
// which none was picked, stands under a heading of its own. line: how a sentence is drawn
// (reasonLine, or quietReasonLine above the doll).
function requiredBlock(result, now, line = reasonLine) {
  const lines = listOf(result.required).filter(isRecord);
  if (lines.length === 0) return '';
  const plain = lines.filter((line) => line.conditional !== true);
  const conditional = lines.filter((line) => line.conditional === true);
  const list = (some) => html`<ul class="req-lines">${some.map((entry) => requiredLine(entry, now, line))}</ul>`;
  return block(REQUIRED_TITLE, html`${plain.length === 0 ? '' : list(plain)}${
    conditional.length === 0 ? '' : html`<div class="setup-sub">${CONDITIONAL_TITLE}</div>${list(conditional)}`
  }`);
}

// GearScape's default list (amendment 10.5), in the place of an inventory the wiki does not
// have: a list under its heading sentence, never a grid. A line names its class in words, the
// item that was found for it, and its sentence; one that is not annotated names its class alone.
// The class is a label of the list, with a capital first letter ("Food", "Prayer restore"); the
// sentences of the line keep the noun as it is.
const classLabel = (line) => {
  const text = String(line.clsText ?? line.cls ?? '');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
// line: how a sentence is drawn (reasonLine, or quietReasonLine after the doll).
function checklistBlock(checklist, now, line = reasonLine) {
  if (!isRecord(checklist)) return '';
  return block('Inventory', html`${line(checklist.heading, now)}<ul class="checklist">${listOf(checklist.lines).filter(isRecord).map(
    (entry) => html`<li class="checklist-line"><span class="checklist-class">${classLabel(entry)}</span>${
      isRecord(entry.ref) ? html`${iconOf(entry.ref)}<span class="checklist-item">${entry.ref.wikiName ?? ''}</span>` : ''
    }${line(entry.reason, now)}</li>`,
  )}</ul>`);
}

function loadoutBlock(loadout) {
  const worn = isRecord(loadout?.worn) ? loadout.worn : {};
  // In slot order; a slot the app has no place for comes after them.
  const slots = [...WORN_SLOTS.filter((slot) => Object.hasOwn(worn, slot)), ...Object.keys(worn).filter((slot) => !WORN_SLOTS.includes(slot))];
  return block(
    `Wiki example: ${loadout?.label ?? ''}`,
    html`<ul class="setup-items">${slots.map((slot) => itemLine(worn[slot]?.ref, { slot, qty: worn[slot]?.qty, owned: worn[slot]?.owned }))}</ul>`,
  );
}

// The wiki inventories of the variant: the first, with a tab for each when it has several.
function inventoryBlock(inventories, state) {
  if (inventories.length === 0) return '';
  const { inventoryTab } = state;
  const tab = Number.isInteger(inventoryTab) && inventoryTab >= 0 && inventoryTab < inventories.length ? inventoryTab : 0;
  return block('Inventory', html`${
    inventories.length > 1
      ? html`<div class="setup-tabs">${inventories.map(
          (inventory, i) =>
            html`<button type="button" class="setup-seg" data-action="setup-inventory" data-index="${i}" aria-pressed="${pressed(i === tab)}">${inventory?.label ?? ''}</button>`,
        )}</div>`
      : html`<div class="setup-label">${inventories[0]?.label ?? ''}</div>`
  }${inventoryGrid(inventories[tab], state.now)}`);
}

// The name an inventory of the page stands under: that of the wiki example it belongs to,
// with its own where that says more, or its own alone.
function extraLabel(extra) {
  const label = isText(extra?.label) ? extra.label : '';
  if (!isText(extra?.from)) return label;
  return `Wiki example: ${extra.from}${label !== '' && label.toLowerCase() !== extra.from.toLowerCase() ? ` \u00b7 ${label}` : ''}`;
}

// The inventories of the wiki page that are not the variant's own (amendment 16.5): every one
// in full, one below the other, annotated like the variant's. Nothing here is folded away or
// put behind a tab: an inventory the page packs must not be missed. hasOwn: whether the
// variant has an inventory of its own above, which these are then "other" than.
function extrasBlock(extras, hasOwn, now) {
  if (extras.length === 0) return '';
  return block(
    hasOwn ? 'Other inventories on this wiki page' : 'Inventories on this wiki page',
    extras.map((extra) => html`<div class="setup-label">${extraLabel(extra)}</div>${inventoryGrid(extra, now)}`),
  );
}

// The parts of the panel the doll shows as they are: the name of a slot, the details of a slot
// that is opened (the row of the full list, opened, or the wiki's list of the slot with the
// button that closes it) and the name of an inventory of the page.
function dollParts(result, now) {
  const slots = isRecord(result.slots) ? result.slots : {};
  return {
    slotLabel,
    extraLabel,
    slotDetails(slot) {
      const entry = Object.hasOwn(slots, slot) ? slots[slot] : null;
      if (!isRecord(entry)) return '';
      if (result.mode !== 'recommended') return slotRow(slot, entry, { now, expanded: { [slot]: true } });
      return html`${recommendedList(slot, entry)}<button type="button" class="btn btn-sm" data-action="setup-toggle" data-slot="${slot}" aria-expanded="true">Hide</button>`;
    },
  };
}

// The slots, what to carry, the wiki's examples and the inventories, as the full list of slot
// rows: what the switch "Full list" shows in the place of the doll.
function listBody(view, state) {
  const { result } = view;
  const inventories = listOf(result.inventories);
  return html`${slotsOf(result, state)}${carryBlock(result)}${requiredBlock(result, state.now)}${listOf(result.loadouts).map(loadoutBlock)}${
    inventories.length > 0 ? inventoryBlock(inventories, state) : checklistBlock(result.checklist, state.now)
  }${extrasBlock(listOf(view.extras), inventories.length > 0, state.now)}`;
}

// view: a SetupView. state: { now, expanded?: { [slot]: boolean }, inventoryTab?: int,
// onTask?: boolean, details?: boolean }: the panel's own state, which the hosting view derives
// from its own. details: true shows the full list of slot rows instead of the doll (the hosting
// view reads it with fullListOf).
// → markup; nothing for a view that is none.
export function setupPanel(view, state) {
  if (!isRecord(view)) return '';
  const panelState = isRecord(state) ? state : {};
  const { now } = panelState;
  const { result } = view;
  const missing = listOf(view.missing).map(datasetLabel).join(', ');

  if (!isRecord(result)) {
    return html`<div class="setup-panel">${modeSwitch(view.mode)}<div class="note-box">${NO_DATA_TEXT}${
      missing === '' ? '' : ` Not downloaded yet: ${missing}.`
    }</div></div>`;
  }

  const details = panelState.details === true;
  const inventories = listOf(result.inventories);
  // Above the doll the lines are kept short: where a sentence comes from is a mark.
  const line = details ? reasonLine : quietReasonLine;
  return html`<div class="setup-panel${details ? '' : ' setup-panel-doll'}">
    ${modeSwitch(view.mode)}
    ${detailsSwitch(details)}
    ${variantStrip(view)}
    ${blockersOf(result, now, line)}
    ${
      missing === ''
        ? ''
        : html`<div class="note-box">Some wiki data is not downloaded yet: ${missing}. Parts of this setup are shown as the wiki writes them.</div>`
    }
    ${notesOf(view, panelState, line)}
    ${
      // What the task asks the player to bring, and GearScape's default list where the wiki has
      // no inventory, belong to both presentations: above the doll and after it, or in their
      // places of the full list.
      details
        ? listBody(view, panelState)
        : html`${requiredBlock(result, now, line)}${setupDoll(view, panelState, dollParts(result, now))}${
            inventories.length === 0 ? checklistBlock(result.checklist, now, line) : ''
          }`
    }
  </div>`;
}
