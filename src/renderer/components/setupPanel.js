// Setup panel: one setup of an activity, as the main process sends it (a SetupView). The gear
// comes first: from top to bottom the controls (the switch between "From my bank" and
// "Recommended (wiki)", the on-task switch with the line that says what it means, the switch
// "Wilderness risk mode" of a Wilderness setup with its line, the switch between the panel and the
// list, the key), one row that picks the setup, what stops the setup, the warnings and every note
// that changes how the setup is read (in the Wilderness the figure and what qualifies it), folded
// the wiki's rules of a death in the Wilderness, what the task asks the player to bring, the slots
// and the inventory (or, where the wiki has none, GearScape's default list), the wiki's other
// examples, and last, folded, why this setup is the one shown.
//
// The panel only lays out. Every sentence about the account is a reason of the catalogue;
// what the panel writes itself are headings, labels of controls and notices about the app's
// own data. Its buttons name actions that the hosting view defines.
//
// The slots, the inventories and the wiki's examples are drawn in one of two ways. By default
// as the wiki draws a setup (setupDoll.js): the equipment panel, the inventory grid and the
// details of a slot that is opened, with the lines above them kept short. With the switch
// "Full list" (state.details) as the full list of slot rows below (listBody). What both show
// stands outside that choice. "From my bank" draws in both only what the synced bank holds
// (foundOnly.js): no wiki example, each inventory found-only with a folded line of what was not
// found, and below, one line that says what is in "Recommended (wiki)".
import '../styles/blocks.css';
import '../styles/setup.css';
import { formatDay, formatGp, formatNumber } from '../../shared/format.js';
import { WORN_SLOTS } from '../../shared/setup/gearCell.js';
import { reason } from '../../shared/setup/reasons.js';
// The order of the strip (D36), and which setups stand behind "More setups": the special-purpose
// tables, the tables that list a part of a setup, the wiki's examples and the set tabs. One
// function for the engines and the panel (the set alternative plan, 5.4).
import { inMore, isTab, stripOrder } from '../../shared/setup/strip.js';
import { datasetLabel } from '../datasetLabels.js';
import { html, raw } from '../html.js';
import { aggressionBlock } from './aggressionBlock.js';
import { COPY_LABEL, copyBody } from './copySetup.js';
import { fold, foldToggle } from './fold.js';
import { drawsAnything, foundOnly, notFoundFold, riskNotes, shownOfPage, tripLines } from './foundOnly.js';
import { inventoryGrid } from './inventoryGrid.js';
import { packCaption, packLabel } from './invPanel.js';
import { isLive, setLive } from './liveGear.js';
import { SMOKE_REASON_SIGHT, marketNotice, marketQuestion } from './market/question.js';
import { spellbookNote } from './spellbookNote.js';
import { itemIcon } from './itemIcon.js';
import { prayerCard } from './prayerCard.js';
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
  'Setup data from the OSRS Wiki is not available yet. Check the connection, then use Update wiki data under Settings.';
const TO_RECOMMENDED = "Show the wiki's recommendation";
const ON_TASK_SWITCH = 'I am on a Slayer task for this boss';
// The switch of a Wilderness setup (the Wilderness plan's ruling 4): the setup picked to be cheap
// to lose, or as GearScape picks it anywhere else. A label of a control.
export const RISK_SWITCH = 'Wilderness risk mode';
// What stands in the place of a Wilderness setup that is held back, since nobody could check what
// it would cost to lose (result.withheld of buildSetup()): by why there are no prices, and below it
// the one way to a setup all the same. A reason that is not named here is said as the first is.
const NO_CHECK_TEXT = "There's no setup here, because GearScape can't check what you'd lose without prices.";
const NOT_LOADED_TEXT = "The prices haven't loaded yet, so GearScape can't check what you'd lose. The setup comes when they have.";
const WITHOUT_CHECK_TEXT = `To see a setup without that check, turn off ${RISK_SWITCH}.`;
// The label of the fold of the wiki's rules of a death in the Wilderness, with how many it holds.
const RISK_RULES_LABEL = 'Wilderness rules';
const CANT_USE = "I can't use this";
// The switch between the wiki's way of drawing a setup and the full list of its slot rows, as
// [position, label]: the panel of the wiki, or the list. "Details" is the button of a slot row,
// and of a boss without a setup.
const DISPLAYS = [['panel', 'Panel'], ['list', 'List']];
const KEY_LABEL = 'Key';
const WHY_LABEL = 'Why this setup';
const REQUIRED_TITLE = 'Required for this task';
// The heading of what a boss asks the player to bring, on the page of a boss: there is no task.
const BRING_TITLE = 'Bring';
const CONDITIONAL_TITLE = 'Only for some monsters of this task';

// A row shows at most this many of the items that were passed over (amendment 16.3).
const SKIPPED_SHOWN = 3;
// The notes that speak of the wiki page. They stand last and take the place of the source line.
const PAGE_NOTES = ['CROSSCHECK_MISMATCH', 'PAGE_STALE'];
// The notes that say why the setup is the one shown and where its data comes from, and change
// nothing about how it is read: that the table is the wiki's general one, that wearing is not
// checked, how old the bank is, when the wiki page was read. They are folded under "Why this
// setup" at the foot of the panel, with the reason of the variant and the source line. Every
// other note stays above the slots, quiet: a warning or a blocker, what the required items ask
// for, two items that do not stack, switch items under each slot, what every monster of the task
// is, that the account is on a task (beside the on-task switch, where there is one), that the setup
// is for a task whatever the account is on (TASK_ONLY, TASK_FOR). A note the catalogue gains later is shown, not folded, until it is named here.
// A set tab or "Void with switches" (the set alternative plan, D20 and its 5.6) folds what it is and
// what the wiki says of the set (SET_TAB, SWITCHES_TAB, SET_EFFECT), a class it carries no weapon for
// (SWITCH_MISSING), and that the wiki lists the Void set nowhere on the page (VOID_NOT_LISTED). What
// the tab cannot do (SET_NO_COMPARE), a bonus it leaves out on a task (SET_TASK_HELM), the setups
// offered on a table (SET_OFFERED, SWITCHES_OFFERED) and items moved below the grid
// (SWITCHES_OVERFLOW) stay above. What the free slots of a skill's inventory are for (INV_FREE) is
// folded: the grid shows that they are free.
export const FOLDED_NOTES = Object.freeze(['VARIANT_GENERIC', 'WEAR_NOT_CHECKED', 'BANK_AGE', 'PAGE_STALE', 'SET_TAB', 'SWITCHES_TAB', 'SET_EFFECT', 'SWITCH_MISSING', 'VOID_NOT_LISTED', 'INV_FREE']);
// The notes that say what the on-task switch is set to mean: beside the switch, where it is drawn.
const TASK_NOTES = ['ON_TASK', 'ON_TASK_UNKNOWN'];
// The notes that say what the switch "Wilderness risk mode" is set to mean, and with the switch off
// that prices are missing: beside the switch, where it is drawn (the Wilderness plan's D15, D28).
// With the switch on and no prices none stands there: the box says it (heldBackBox()).
export const RISK_SWITCH_NOTES = Object.freeze(['RISK_MODE', 'RISK_MODE_OFF', 'RISK_NO_PRICES']);
// The wiki's background rules of a death in the Wilderness and the special-attack weapons left in
// the bank: reference material, folded under "Wilderness rules (N)" right below the notes above
// the panel, quiet. Every other note of a Wilderness setup (where the boss is, the figure, what it
// leaves out, the weapon that is not kept, the warnings of the game) stands above, as every note
// that changes how a setup is read (D15).
export const RISK_FOLDED_NOTES = Object.freeze(['RISK_KEPT_RULE', 'RISK_PVM_DEATH', 'RISK_REVENANT_DEATH', 'RISK_SPECIAL_LEFT']);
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
// switch "Panel | List"). It is one choice for every view that shows a setup, for the session:
// renderer/index.js gives the state of every view the same object `shared`, and the choice is
// its `setupDetails`. A state without that object reads as the doll.
export const fullListOf = (state) => isRecord(state?.shared) && state.shared.setupDetails === true;

// Sets the switch "Panel | List" in `state.shared`; a state without that object is given one.
// show: 'list' or 'panel', the position that was chosen; anything else turns the switch over.
export function toggleFullList(state, show = null) {
  const shared = isRecord(state.shared) ? state.shared : {};
  shared.setupDetails = show === 'list' ? true : show === 'panel' ? false : !fullListOf(state);
  state.shared = shared;
}

// → the address of a wiki page: its title with underscores for spaces, each part of the path
// percent-encoded; null for a title that is none. Whatever the title holds, the address stays
// on the wiki.
export function wikiPageUrl(title) {
  if (!isText(title)) return null;
  return WIKI_PAGES + title.replaceAll(' ', '_').split('/').map(encodeURIComponent).join('/');
}

// Each position of a switch of the panel has an id, so the keyboard focus is found again on it
// once the view was shown anew for the choice (frame.js, focusSelector).
function modeSwitch(current, tabs = false) {
  return html`<div class="setup-modes${tabs ? ' setup-tabs' : ''}" role="group" aria-label="Setup mode">${SETUP_MODES.map(
    ([mode, label]) =>
      html`<button type="button" class="setup-seg" id="setup-mode-${mode}" data-action="setup-mode" data-mode="${mode}" aria-pressed="${pressed(mode === current)}">${label}</button>`,
  )}</div>`;
}

// The switch between the panel of the wiki and the full list of slot rows. Each position sets
// what it names (data-show), so a click on the one in effect changes nothing.
function displaySwitch(details) {
  return html`<div class="setup-display" role="group" aria-label="Show the setup as">${DISPLAYS.map(
    ([show, label]) =>
      html`<button type="button" class="setup-seg" id="setup-show-${show}" data-action="setup-details" data-show="${show}" aria-pressed="${pressed((show === 'list') === details)}">${label}</button>`,
  )}</div>`;
}

// The quiet words of a setup GearScape builds on a table of the wiki (the set alternative plan, D18
// and its 5.6): a set tab wears a full set, "Void with switches" carries switches, and neither is
// the wiki's. A tab is never "default": nothing can say a set is worth more without a damage
// calculation, so a tab never opens by itself.
const TAB_WORDS = Object.freeze({ set: Object.freeze(['full set', 'made by GearScape']), switches: Object.freeze(['switches', 'made by GearScape']) });

// What the badges of a setup said, as quiet words: the style where it says more than the label,
// "default" for the setup that opens while the user has chosen none, "wiki general" for a table
// of the wiki's page on Slayer training, "special purpose", "part of a setup" for a table that
// lists one weapon for one room of a raid, and "wiki example"; a tab has its own (TAB_WORDS).
// Labels, never sentences.
function wordsOf(variant) {
  if (isTab(variant)) return [...TAB_WORDS[variant.kind]];
  const { label, style } = variant;
  const styled = isText(style) && style.toLowerCase() !== String(label).toLowerCase();
  return [
    styled ? style : null,
    variant.isDefault === true ? DEFAULT_WORD : null,
    variant.source === 'wikiGeneric' ? 'wiki general' : null,
    variant.special === true ? 'special purpose' : null,
    variant.partial === true ? 'part of a setup' : null,
    variant.kind === 'example' ? 'wiki example' : null,
  ].filter((word) => word !== null);
}

// What a setup needs that the account is known not to have: "needs Dragon Slayer II".
const needsOf = (variant) => listOf(variant.requires).filter((entry) => entry?.status === 'unmet').map((entry) => `needs ${entry.text}`);

// How many tabs of the strip are built on a table, as the quiet count on its button in the row:
// "+1 setup", "+2 setups" (D18). Its tabs stand under "More setups", right after it.
const tabCountOf = (n) => `+${n} ${n === 1 ? 'setup' : 'setups'}`;

// One setup to pick: its name and how many of its slots the bank fills ("8/11"), what it needs
// that the account does not have, and its quiet words. In the row "default" stays in sight,
// quietly, so the setup GearScape opens with is known also once another one is chosen, and the
// other words are under the pointer; in the list of "More setups" all of them stand beside the
// name. place: its place in the order of the strip, which names its id: the id of a variant is no
// name an id can carry, and the place stays the same whichever setup is chosen and whether the
// list is open. tabs: how many tabs are built on it, counted quietly on its button in the row
// before "default" (the list draws them right after it).
const DEFAULT_WORD = 'default';
function pickButton(variant, chosenId, place, inList = false, tabs = 0) {
  const covered = Number.isInteger(variant.filled) && Number.isInteger(variant.listed);
  const words = wordsOf(variant);
  const marked = !inList && words.includes(DEFAULT_WORD);
  const titled = inList ? '' : words.filter((word) => word !== DEFAULT_WORD).join(' · ');
  return html`<button type="button" class="setup-seg setup-pick" id="setup-pick-${place}" data-action="setup-variant" data-variant="${variant.id}" aria-pressed="${pressed(variant.id === chosenId)}"${
    titled === '' ? '' : html` title="${titled}"`
  }><span class="setup-pick-label">${variant.label}</span>${covered ? html`<span class="setup-pick-cover">${variant.filled}/${variant.listed}</span>` : ''}${
    needsOf(variant).map((need) => html`<span class="setup-pick-need">${need}</span>`)
  }${!inList && tabs > 0 ? html`<span class="setup-pick-tabs">${tabCountOf(tabs)}</span>` : ''}${
    marked ? html`<span class="setup-pick-default">${DEFAULT_WORD}</span>` : ''
  }${inList && words.length > 0 ? html`<span class="setup-pick-word">${words.join(' · ')}</span>` : ''}</button>`;
}

// Whether GearScape put the setup together, as it does the general setup of a skill: the setup has no page
// of the wiki it was read from, and is the only one of its activity.
const isComposed = (view) => listOf(view.activity?.pages).some((page) => page?.role === 'composed');

// The one row that picks the setup: every whole gear table of the page in the order of the
// strip, then "More setups (N)", which opens the rest as a list below the row: the set tabs, each
// right after the table it is built on (the set alternative plan, D18), among them. The setup on
// screen is pressed, and stands in the row also where it is one of the rest and the list is
// closed. A table with tabs counts them quietly on its button in the row. open: whether the list
// is open. named: the hosting view has named the setup in a row of its own, so that one table alone is no
// choice. Nothing for a setup that GearScape put together.
function picker(view, open, named = false) {
  const variants = stripOrder(view.variants).filter(isRecord);
  const chosen = view.chosen?.variantId;
  const placeOf = (variant) => variants.indexOf(variant);
  const tabsOn = (variant) => (isTab(variant) ? 0 : variants.filter((tab) => isTab(tab) && tab.baseId === variant.id).length);
  const more = variants.filter(inMore);
  const row = variants.filter((variant) => !inMore(variant) || (variant.id === chosen && !open));
  if (variants.length === 0 || (named && variants.length === 1) || isComposed(view)) return '';
  return html`<div class="setup-picker">${
    row.length === 0 ? '' : html`<div class="setup-picks" role="group" aria-label="Wiki setups">${row.map((variant) => pickButton(variant, chosen, placeOf(variant), false, tabsOn(variant)))}</div>`
  }${more.length === 0 ? '' : foldToggle('setups', `More setups (${more.length})`, open, 'setup-more-toggle')}${
    open && more.length > 0
      ? html`<div class="setup-more-list" role="group" aria-label="More setups">${more.map((variant) => pickButton(variant, chosen, placeOf(variant), true))}</div>`
      : ''
  }</div>`;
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

// "From the wiki page …": the page the chosen variant stands on, and the day it was last read. A
// set tab is built on a table of the wiki, which it names: the tab itself is GearScape's. Nothing for a
// setup that stands on no page.
function sourceLine(view) {
  const variants = listOf(view.variants);
  const chosen = variants.find((variant) => variant?.id === view.chosen?.variantId);
  const summary = isTab(chosen) ? variants.find((variant) => variant?.id === chosen.baseId) ?? null : chosen;
  const url = wikiPageUrl(summary?.page);
  if (url === null || isComposed(view)) return '';
  const page = listOf(view.activity?.pages).find((entry) => entry?.title === summary.page);
  return html`<button type="button" class="link" data-action="open-external" data-url="${url}">From the wiki page ${summary.page}, tab ${summary.label}${
    Number.isFinite(page?.checkedAt) ? `, read ${formatDay(page.checkedAt)}` : ''
  }</button>`;
}

// Whether the on-task switch of a boss is drawn. It is drawn only where it switches something:
// the boss can be a Slayer task and be fought without one, and the table on screen lists an item that
// works on a task alone. The main process says so; of a boss that is only fought on a task the note
// TASK_ONLY says why there is none. A Slayer task and a monster's page have the account's own task, and
// there is nothing to switch; neither has an account that is on a task of its own.
function hasTaskSwitch(view, state) {
  const context = isRecord(view.result?.context) ? view.result.context : {};
  return view.taskSwitch === true && view.activity?.kind === 'boss' && (context.onTask !== true || state.onTask === true);
}

// The on-task switch, with the line that says what it is set to mean beside it (ON_TASK, or
// ON_TASK_UNKNOWN), where the notes hold one. `note`: that line, drawn.
function taskSwitchOf(state, note) {
  return html`<span class="setup-task"><button type="button" class="setup-seg" id="setup-task-switch" data-action="setup-on-task" aria-pressed="${pressed(state.onTask === true)}">${ON_TASK_SWITCH}</button>${note}</span>`;
}

// Whether the switch "Wilderness risk mode" is drawn: a setup of "From my bank" that has a risk
// profile, that is one of a Wilderness activity (the main process says so with result.risk), and
// where the switch changes what is on screen: the rule ran (why null), the switch is off ('off'), or
// prices are missing ('noPrices'), each with its line beside it (RISK_SWITCH_NOTES) but for the setup
// that is held back without prices, whose rule can always be turned off here. Recommended picks
// nothing, and neither does an example loadout ('example') or a bank that is not known
// ('bankUnknown'): there the switch would change nothing on screen, and flipping it would still
// take the rule from the boss's tables (review of the Wilderness work, finding 2).
// Without prices the switch does change what an example shows, since the rule holds it back. One that is
// not held back then has its rule off, and the switch is drawn there too: gone the moment it was used, it
// would leave the rule off for every table of the boss, with no way back on that page.
const RISK_SWITCH_WHY = Object.freeze([null, 'off', 'noPrices']);
function hasRiskSwitch(view) {
  const { mode, risk } = view.result;
  if (mode !== 'bank' || !isRecord(risk)) return false;
  return RISK_SWITCH_WHY.includes(risk.why) || (risk.why === 'example' && lacksPrices(view));
}

// Whether a setup was built without prices: they are among the data that has not arrived, or the view
// says why the character has none (noPrices).
const lacksPrices = (view) => listOf(view.missing).includes('prices') || isRecord(view.noPrices);

// The switch "Wilderness risk mode", pressed while the setup is picked for risk, with the lines
// that say what it is set to mean beside it (RISK_SWITCH_NOTES). `notes`: those lines, drawn. Its
// id keeps the keyboard focus on it once the view was shown again for the change.
function riskSwitchOf(result, notes) {
  return html`<span class="setup-risk"><button type="button" class="setup-seg" id="setup-risk-switch" data-action="setup-risk" aria-pressed="${pressed(result.risk.on === true)}">${RISK_SWITCH}</button>${notes}</span>`;
}

// The box in the place of a setup that is held back; nothing for any other setup.
function heldBackBox(result) {
  if (!isRecord(result.withheld)) return '';
  const text = result.withheld.why === 'not-downloaded' ? NOT_LOADED_TEXT : NO_CHECK_TEXT;
  return html`<div class="note-box"><div>${text}</div><div>${WITHOUT_CHECK_TEXT}</div></div>`;
}

// Below that box, on a page that has no other place for it: where the character plays, since that is why there are no prices.
// market: the state of the view, with what is open of the question; nothing without it. What came of the answer is said here
// too, with the setup that is there by then. One that only waits for the prices to arrive has no noPrices, and asks nothing.
function whereItPlays(view, market) {
  if (!isRecord(market)) return '';
  return isRecord(view.result.withheld) ? marketQuestion(view.noPrices, market) : marketNotice(market);
}

// ctx: the handler context of the view the setup is on (its api, reload). setup: the SetupView on
// screen, as that view checked it is the one of what it shows; null while none is. Flips the
// switch "Wilderness risk mode" of that setup's activity and of no other: the settings keep the
// activities whose switch is off (wildernessRiskOff), so the id of the activity is added where the
// switch on screen is on and taken out where it is off; the others stay as they are. The view is
// shown again even when saving failed, as the mode switch does, and the error is passed on. Nothing
// for a setup without a Wilderness risk profile, nor for one that draws no switch (hasRiskSwitch).
export async function toggleRiskMode(ctx, setup) {
  const id = setup?.activity?.id;
  if (!isText(id) || !isRecord(setup.result) || !hasRiskSwitch(setup)) return;
  const on = setup.result.risk.on === true;
  try {
    const settings = await ctx.api.settings.get();
    const off = listOf(settings?.wildernessRiskOff).filter((entry) => isText(entry) && entry !== id);
    await ctx.api.settings.set({ wildernessRiskOff: on ? [...off, id] : off });
  } finally {
    await ctx.reload();
  }
}

// What the smoke steps of a seeded run must see on the page of a Wilderness setup (the Wilderness
// plan, task 9): in "From my bank" the switch "Wilderness risk mode" and a line beside it (its
// RISK_MODE or RISK_MODE_OFF), in "Recommended (wiki)" the loss of an alternative.
// [mode, what is missing where it is not seen, selector], in that order. They are the sights of a character
// that gets prices.
export const SMOKE_RISK_SIGHTS = Object.freeze([
  Object.freeze(['bank', 'switch', '#setup-risk-switch']),
  Object.freeze(['bank', 'risk note', '.setup-risk .reason']),
  Object.freeze(['recommended', 'loss of an alternative', '.rec-risk']),
]);

// The same for a character that gets none, in "From my bank": with the switch on the setup is held back, a box in its place
// (heldBackBox()), and with it off the setup is there, with a line beside the switch. ['on'|'off', what, selector]
const SMOKE_HELD_SIGHTS = Object.freeze([
  Object.freeze(['on', 'switch', '#setup-risk-switch']),
  Object.freeze(['on', 'setup that is held back', '.setup-panel .note-box']),
  Object.freeze(['off', 'switch', '#setup-risk-switch']),
  Object.freeze(['off', 'risk note', '.setup-risk .reason']),
]);

// ctx: the handler context of the moment, whose seen(selector) says whether the page on screen
// holds such an element. mode: the mode the setup on screen is in. where: the words that name the
// page. hasPrices: whether the character gets prices. isOn: whether the switch is on. Logs one line, which fails a smoke run,
// for each sight of that mode the page does not show, and for a loss where there are no prices to count it by.
export function smokeSeesRisk(ctx, mode, where, { hasPrices = true, isOn = true } = {}) {
  const sees = (selector) => ctx?.seen?.(selector) === true;
  const failed = (what) => console.error(`The smoke steps of the Wilderness failed: ${where} shows ${what} in ${mode} mode`);
  if (hasPrices) {
    for (const [of, what, selector] of SMOKE_RISK_SIGHTS) if (of === mode && !sees(selector)) failed(`no ${what}`);
    return;
  }
  if (!sees(SMOKE_REASON_SIGHT)) failed('no reason why there are no prices');
  if (mode !== 'bank') {
    if (sees('.rec-risk')) failed('a loss without prices');
    return;
  }
  for (const [of, what, selector] of SMOKE_HELD_SIGHTS) if (of === (isOn ? 'on' : 'off') && !sees(selector)) failed(`no ${what}`);
}

// The notes of the setup (amendment 16.6), in the order the main process sends them, in five
// parts. `task`: the line of the on-task switch, beside it, where the switch is drawn. `risk`: the
// lines of the switch "Wilderness risk mode" (RISK_SWITCH_NOTES), beside it, where it is drawn.
// `above`: every note that changes how the setup is read, quiet, above the slots. `rules`: the
// wiki's rules of a death in the Wilderness (RISK_FOLDED_NOTES), quiet, with how many they are,
// for the fold right below the notes above. `why`: the reason of the variant, the notes of
// FOLDED_NOTES and the source line, which say why this setup is the one shown and are folded at
// the foot of the panel. A note about the wiki page takes the place of the source line, wherever
// it stands. line: how a sentence is drawn. besideSwitch: whether the on-task switch is drawn.
// besideRisk: whether the switch "Wilderness risk mode" is drawn.
function notesOf(view, state, line = reasonLine, besideSwitch = false, besideRisk = false) {
  const { result } = view;
  const { now } = state;
  const notes = listOf(result.notes);
  const pageNote = notes.some((note) => PAGE_NOTES.includes(note?.code));
  const lines = (some) => some.map((note) => line(note, now)).filter((drawn) => drawn !== '');
  const atSwitch = (note) => besideSwitch && TASK_NOTES.includes(note?.code);
  const atRisk = (note) => besideRisk && RISK_SWITCH_NOTES.includes(note?.code);
  const rule = (note) => RISK_FOLDED_NOTES.includes(note?.code);
  const folded = (note) => FOLDED_NOTES.includes(note?.code);
  const above = lines(notes.filter((note) => !atSwitch(note) && !atRisk(note) && !rule(note) && !folded(note)));
  const rules = lines(notes.filter(rule));
  const why = [line(result.variantReason, now), ...lines(notes.filter(folded)), pageNote ? '' : sourceLine(view)].filter((drawn) => drawn !== '');
  return {
    task: lines(notes.filter(atSwitch)),
    risk: lines(notes.filter(atRisk)),
    above: above.length === 0 ? '' : html`<div class="setup-notes">${above}</div>`,
    rules: { count: rules.length, body: rules.length === 0 ? '' : html`<div class="setup-notes">${rules}</div>` },
    why: why.length === 0 ? '' : html`<div class="setup-notes">${why}</div>`,
  };
}

// Whether the player has an item on them right now (liveGear.js), for the green glow. The owned id
// is what they actually hold; it is the right id to match, since a RefView's id is the wiki's
// display id, which a worn variant (a dose, a charged form) need not share. Falls back to the
// display id where there is no owned id, so a plain wiki item still glows.
const liveFor = (ownedId, ref) => isLive(Number.isInteger(ownedId) ? ownedId : ref?.id);

// One item of a list under the slots: the slot it is worn in (where that is said), its icon
// and wiki name, the amount of a stack, and a tick when it was found. reasons: what it risks in
// the Wilderness (a weapon that is carried), drawn under it; the line then has a class of its own.
// live: whether the player has this item on them now, for the glow.
function itemLine(ref, { slot = null, qty = null, owned = false, reasons = '', live = false } = {}) {
  return html`<li class="setup-item${reasons === '' ? '' : ' setup-carry'}${live ? ' setup-live' : ''}">${slot === null ? '' : html`<span class="setup-item-slot">${slotLabel(slot)}</span>`}${iconOf(ref)}<span class="setup-item-name">${
    ref?.wikiName ?? ''
  }</span>${Number.isInteger(qty) ? html`<span class="setup-item-qty">${formatNumber(qty)}</span>` : ''}${owned === true ? TICK : ''}${reasons}</li>`;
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
      : html`<div class="setup-sub">Switch items</div><ul class="setup-items">${switches.map((entry) => itemLine(entry?.ref, { owned: entry?.owned, live: liveFor(entry?.ownedId, entry?.ref) }))}</ul>`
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
  // The glow when the player is wearing the picked item now, by its owned id (the exact copy).
  const live = isRecord(pick) && isLive(pick.ownedId);
  return html`<div class="setup-slot gear-slot${live ? ' setup-live' : ''}" id="setup-slot-${slot}"><div class="setup-slot-main"><div class="setup-slot-name">${slotLabel(slot)}</div>${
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
// cannot be traded; in a Wilderness setup what it costs to lose (alt.risk, ruling 9), quietly,
// found or not; every wiki note in full; and the answer to each condition. now: epoch milliseconds.
function alternative(alt, now) {
  const owned = alt?.owned === true;
  // A price that is not known is not shown at all, never as 0.
  const priced = Number.isFinite(alt?.price) && alt.price > 0;
  const price = owned ? '' : priced ? `about ${formatGp(alt.price)}` : alt?.tradeable === false ? 'untradeable' : '';
  const loss = quietReasonLine(alt?.risk?.reason, now);
  return html`<span class="rec-alt${owned ? ' rec-alt-owned' : ''}">${iconOf(alt?.ref)}<span class="rec-name">${alt?.ref?.wikiName ?? ''}</span>${
    owned ? html`${TICK}${isText(alt.ownedName) ? html`<span class="rec-as">${alt.ownedName}</span>` : ''}` : ''
  }${price === '' ? '' : html`<span class="rec-price">${price}</span>`}${loss === '' ? '' : html`<span class="rec-risk">${loss}</span>`}${listOf(alt?.notes).map((note) => html`<span class="rec-note">${note}</span>`)}${
    listOf(alt?.conditions).map((condition) => html`<span class="rec-cond">${conditionText(condition)}</span>`)
  }</span>`;
}

// One list of the wiki's gear table, as the wiki writes it: "+" between what is used
// together, ">" between what is preferred, "/" between what is equal. Nothing is added up.
// now: epoch milliseconds.
function recommendedList(slot, list, now) {
  const first = list?.firstOwned?.row ?? null;
  return html`<section class="rec-list"><h4 class="setup-sub">${slotLabel(slot)}</h4><ol class="rec-rows">${listOf(list?.rows).map((row) => {
    const parts = listOf(row?.parts).map((part) => joined(listOf(part?.tiers).map((tier) => joined(listOf(tier?.alts).map((alt) => alternative(alt, now)), '/')), '>'));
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
    return lists.length === 0 ? '' : html`<div class="setup-rec">${lists.map(([slot, list]) => recommendedList(slot, list, state.now))}</div>`;
  }
  const worn = WORN_SLOTS.filter((slot) => Object.hasOwn(slots, slot));
  return worn.length === 0 ? '' : html`<div class="setup-slots">${worn.map((slot) => slotRow(slot, slots[slot], state))}</div>`;
}

const block = (title, content) => html`<div class="setup-block"><div class="setup-sub">${title}</div>${content}</div>`;

// The special-attack weapons that were found: carried, not worn. In a Wilderness setup each with
// what it risks under it, quiet (its reasons: that the game keeps it, what it costs to lose).
function carryBlock(result, now) {
  const special = listOf(result.special);
  if (result.mode !== 'bank' || special.length === 0) return '';
  return block('Carry', html`<ul class="setup-items">${special.map((entry) => itemLine(entry?.ref, { owned: entry?.owned, reasons: reasonsOf(entry?.reasons, now, quietReasonLine), live: liveFor(entry?.ownedId, entry?.ref) }))}</ul>`);
}

// One line of what the task asks the player to bring (a RequiredLine): the item with its icon,
// or the words of a reminder; what the bank holds of it where that is known; a mark where its
// status says found or not found; and its sentences, each drawn by `draw`. bank: the panel is in
// "From my bank", which draws no item the synced bank was not found to hold (amendment 10.6): a
// line of an item that was not found is words alone, the sentence that it was not found before
// what it is needed for, with no picture, no cross and no count. It stays: it is a requirement.
function requiredLine(line, now, draw, bank = false) {
  const ref = isRecord(line.ref) ? line.ref : null;
  if (bank && line.status === 'missing') {
    const name = ref?.wikiName ?? line.text ?? '';
    return html`<li class="req-line">${reasonsOf([reason('KIT_ITEM', { item: name, found: false }), ...listOf(line.reasons)], now, draw)}</li>`;
  }
  const mark = Object.hasOwn(REQUIRED_MARKS, line.status) ? REQUIRED_MARKS[line.status] : null;
  return html`<li class="req-line${mark === null ? '' : ` ${mark[0]}`}">${
    mark === null ? '' : html`<span class="req-mark" role="img" aria-label="${mark[1]}">${mark[2]}</span>`
  }${ref === null ? html`<span class="req-text">${line.text ?? ''}</span>` : html`${iconOf(ref)}<span class="req-name">${ref.wikiName ?? ''}</span>`}${
    Number.isInteger(line.have) ? html`<span class="req-have">${formatNumber(line.have)}</span>` : ''
  }${reasonsOf(line.reasons, now, draw)}</li>`;
}

// What the task asks the player to bring (amendment 10.3, 16.5), once above the inventories,
// whatever tab of them is open. A line that counts only against some monsters of the task, of
// which none was picked, stands under a heading of its own. line: how a sentence is drawn
// (reasonLine, or quietReasonLine above the doll). bring: the panel stands on the page of a
// boss, where the heading is "Bring": there is no task.
function requiredBlock(result, now, line = reasonLine, bring = false) {
  const lines = listOf(result.required).filter(isRecord);
  if (lines.length === 0) return '';
  const plain = lines.filter((line) => line.conditional !== true);
  const conditional = lines.filter((line) => line.conditional === true);
  const bank = result.mode === 'bank';
  const list = (some) => html`<ul class="req-lines">${some.map((entry) => requiredLine(entry, now, line, bank))}</ul>`;
  return block(bring ? BRING_TITLE : REQUIRED_TITLE, html`${plain.length === 0 ? '' : list(plain)}${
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
    // Glow by the item actually held (heldAs), falling back to the wiki item's display id.
    (entry) => html`<li class="checklist-line${liveFor(entry.heldAs?.id, entry.ref) && isRecord(entry.ref) ? ' setup-live' : ''}"><span class="checklist-class">${classLabel(entry)}</span>${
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
    html`<ul class="setup-items">${slots.map((slot) => itemLine(worn[slot]?.ref, { slot, qty: worn[slot]?.qty, owned: worn[slot]?.owned, live: liveFor(worn[slot]?.ownedId, worn[slot]?.ref) }))}</ul>`,
  );
}

// One inventory as the full list draws it: the wiki's grid, with what is listed past it, the
// lines and the rune pouch; in "From my bank" only what was found, with the folded line of what
// was not under it (amendment 10.6). key: what tells its folded line from the others ('inv',
// 'x0'). show: { now, bank, notFound }, notFound whether the fold of what was not found is open.
function gridOf(inventory, { now, bank, notFound }, key) {
  if (!bank) return inventoryGrid(inventory, now);
  const shown = foundOnly(inventory);
  // In a Wilderness setup what the inventory risks stands under it, and under its folded line. What the
  // full trip packed is said once above it.
  return html`${tripLines(inventory, now, reasonLine)}${drawsAnything(shown) ? inventoryGrid(shown, now) : ''}${notFoundFold(inventory, { open: notFound, key, now })}${riskNotes(inventory, now, reasonLine)}`;
}

// The wiki inventories of the variant: the first, with a tab for each when it has several. Each is
// named by its wiki label, with the switches GearScape added to it, quietly (packLabel).
function inventoryBlock(inventories, state, show) {
  if (inventories.length === 0) return '';
  const { inventoryTab } = state;
  const tab = Number.isInteger(inventoryTab) && inventoryTab >= 0 && inventoryTab < inventories.length ? inventoryTab : 0;
  return block('Inventory', html`${
    inventories.length > 1
      ? html`<div class="setup-tabs">${inventories.map(
          (inventory, i) =>
            html`<button type="button" class="setup-seg" id="setup-inv-${i}" data-action="setup-inventory" data-index="${i}" aria-pressed="${pressed(i === tab)}">${packLabel(inventory)}</button>`,
        )}</div>`
      : packCaption(inventories[0])
  }${gridOf(inventories[tab], show, 'inv')}`);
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
// variant has an inventory of its own above, which these are then "other" than. show: as
// gridOf's; "From my bank" draws these only where the variant has no inventory of its own,
// each found-only.
function extrasBlock(extras, hasOwn, show) {
  if (extras.length === 0) return '';
  return block(
    hasOwn ? 'Other inventories on this wiki page' : 'Inventories on this wiki page',
    extras.map((extra, i) => html`<div class="setup-label">${extraLabel(extra)}</div>${gridOf(extra, show, `x${i}`)}`),
  );
}

// The line below the setup that says what "From my bank" left to the other position of the
// switch; nothing where it left nothing. line: how the sentence is drawn.
function leftOut(view, now, line) {
  const drawn = line(shownOfPage(view).left, now);
  return drawn === '' ? '' : html`<div class="setup-notes">${drawn}</div>`;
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
      return html`${recommendedList(slot, entry, now)}<button type="button" class="btn btn-sm" data-action="setup-toggle" data-slot="${slot}" aria-expanded="true">Hide</button>`;
    },
  };
}

// The slots, what to carry, the wiki's examples and the inventories, as the full list of slot
// rows: what the switch "List" shows in the place of the panel. "From my bank" draws of the
// wiki's page what shownOfPage() says, each inventory found-only, and says below what it left
// to the other position of the switch.
function listBody(view, state) {
  const { result } = view;
  const own = listOf(result.inventories).length > 0;
  const { loadouts, inventories, extras } = shownOfPage(view);
  const show = { now: state.now, bank: result.mode === 'bank', notFound: isRecord(state.folds) && state.folds.notFound === true };
  // Prayer leads the list, as it leads the field between the doll and the inventory (P5); the
  // spellbook note (which book the rune pouch is for) follows it, both pre-fight cues.
  const prayer = prayerCard(view);
  const note = spellbookNote(view);
  return html`${prayer === '' ? '' : block('Prayer', prayer)}${note === '' ? '' : block('Spellbook', note)}${slotsOf(result, state)}${carryBlock(result, state.now)}${requiredBlock(result, state.now, reasonLine, state.bring === true)}${loadouts.map(loadoutBlock)}${
    own ? inventoryBlock(inventories, state, show) : checklistBlock(result.checklist, state.now)
  }${extrasBlock(extras, own, show)}${leftOut(view, state.now, reasonLine)}`;
}

// The line of controls at the head of the panel: the mode, the on-task switch where it switches
// something (with its line beside it), the switch "Wilderness risk mode" of a Wilderness setup
// (with its lines beside it), and at its end the switch between the panel and the list, with
// "Copy to RuneLite" (copySetup.js), which opens a line of its own below, and the key of the panel
// beside it. `withKey`: the panel has marks to explain. `task`: the on-task
// switch and its line, or nothing. `risk`: the risk switch and its lines, or nothing.
function controlsOf(view, state, details, withKey, task, risk = '') {
  const folds = isRecord(state.folds) ? state.folds : {};
  return html`<div class="setup-controls">${modeSwitch(view.mode, state.bring === true)}${task}${risk}<span class="setup-controls-end">${
    foldToggle('copy', COPY_LABEL, folds.copy === true)
  }${
    details || !withKey ? '' : keyToggle(folds.key === true)
  }${displaySwitch(details)}</span></div>${folds.copy === true ? copyBody() : ''}`;
}

// The control of the key beside the switch of the panel: what the marks of the panel mean.
const keyToggle = (open) => foldToggle('key', KEY_LABEL, open, 'setup-key');

// Whether the panel of the wiki draws anything the key explains: an equipment panel, a wiki
// example in its place, or an inventory (of what "From my bank" draws of them, shownOfPage).
function drawsPanel(view) {
  const { loadouts, inventories } = shownOfPage(view);
  return Object.keys(isRecord(view.result.slots) ? view.result.slots : {}).length > 0 || loadouts.length > 0 || inventories.length > 0;
}

// view: a SetupView. state: the panel's own state, which the hosting view derives from its own:
//   now           epoch milliseconds
//   expanded      { [slot]: boolean }, the slots that are open
//   inventoryTab  the inventory that is chosen
//   onTask        the on-task switch of a boss
//   details       true shows the full list of slot rows instead of the panel (fullListOf)
//   folds         { why?, key?, examples?, setups?, notFound?, risk? }: the folds that are open (fold.js)
//   bring         the panel stands on the page of a boss: what to bring is headed "Bring"
//   named         the hosting view names the setup in a row of its own: one gear table is no choice
//   market        the state of the hosting view, where its page asks here where the character plays (whereItPlays)
// → markup; nothing for a view that is none.
export function setupPanel(view, state) {
  if (!isRecord(view)) return '';
  // What the player has worn or in the inventory right now, for the live glow on this render.
  setLive(view.liveIds);
  const panelState = isRecord(state) ? state : {};
  const { now } = panelState;
  const { result } = view;
  const missing = listOf(view.missing).map(datasetLabel).join(', ');
  const folds = isRecord(panelState.folds) ? panelState.folds : {};

  if (!isRecord(result)) {
    return html`<div class="setup-panel"><div class="setup-controls">${modeSwitch(view.mode)}</div><div class="note-box">${NO_DATA_TEXT}${
      missing === '' ? '' : ` Not downloaded yet: ${missing}.`
    }</div></div>`;
  }

  const details = panelState.details === true;
  const inventories = listOf(result.inventories);
  // Above the panel the lines are kept short: where a sentence comes from is a mark.
  const line = details ? reasonLine : quietReasonLine;
  const switchable = hasTaskSwitch(view, panelState);
  const riskSwitch = hasRiskSwitch(view);
  const notes = notesOf(view, panelState, line, switchable, riskSwitch);
  const bring = panelState.bring === true;
  // The wiki's rules of a death in the Wilderness, folded right below the notes above the panel.
  const rules = fold('risk', `${RISK_RULES_LABEL} (${notes.rules.count})`, folds.risk === true, notes.rules.body, 'setup-risk-rules');
  return html`<div class="setup-panel${details ? '' : ' setup-panel-doll'}">
    ${controlsOf(view, panelState, details, drawsPanel(view), switchable ? taskSwitchOf(panelState, notes.task) : '', riskSwitch ? riskSwitchOf(result, notes.risk) : '')}
    ${picker(view, folds.setups === true, panelState.named === true)}
    ${blockersOf(result, now, line)}
    ${
      missing === ''
        ? ''
        : html`<div class="note-box">Some wiki data is not downloaded yet: ${missing}.${isRecord(result.withheld) ? '' : ' Parts of this setup are shown as the wiki writes them.'}</div>`
    }
    ${notes.above}${rules}${heldBackBox(result)}${whereItPlays(view, panelState.market)}${aggressionBlock(result)}
    ${
      // What the task asks the player to bring, and GearScape's default list where the wiki has
      // no inventory, belong to both presentations: above the panel and after it, or in their
      // places of the full list.
      details
        ? listBody(view, panelState)
        : html`${requiredBlock(result, now, line, bring)}${setupDoll(view, panelState, dollParts(result, now))}${
            inventories.length === 0 ? checklistBlock(result.checklist, now, line) : ''
          }${leftOut(view, now, line)}`
    }
    ${fold('why', WHY_LABEL, folds.why === true, notes.why, 'setup-why')}
  </div>`;
}
