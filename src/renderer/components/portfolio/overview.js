// The top of the Bank view: what the account is worth, what was paid for how many items and what became of it, the figures that
// lead to a filter, what is not known, how far the noting of use has come, and what may be worth a look.
import { formatAge, formatGp, formatNumber } from '../../../shared/format.js';
import { html } from '../../html.js';
import { ageText, isStale } from '../freshnessChip.js';
import { itemIcon } from '../itemIcon.js';
import { leftOutText, otherSaveLine, otherSaveText } from '../otherSave.js';
import { adviceBadge, gearName, quantityOf } from './card.js';
import { changeValue } from './change.js';
import { filterCounts, isWithoutPrices, whyNoIdle, whyNoMissing } from './list.js';
import { watchLine } from './words.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// A bank read longer ago than this may no longer be what the account has.
const OLD_BANK_DAYS = 3;

export const BANK_UNKNOWN_TITLE = 'Bank unknown';
const BANK_UNKNOWN_TEXT = 'Open your bank once in RuneLite, then log out or install Account Data Exporter.';
// What brings the bank in. That is another thing where a look at it was kept out: the next one would be too.
export const bankUnknownText = ({ watch }) => leftOutText(watch?.keptOut) || BANK_UNKNOWN_TEXT;
const WORN_UNKNOWN_TEXT = 'Worn and carried items are unknown. Install the Account Data Exporter plugin in RuneLite to include them.';
const PLUGIN_USE_TEXT = ' It also shows GearScape which gear you use.';
const NO_ITEM_DATA_TEXT = 'Item data from the OSRS Wiki is not available yet, so gear cannot be listed. Check the connection, then use Update wiki data under Settings.';
const NO_PRICE_DATA_TEXT = 'Prices from the OSRS Wiki are not available yet, so no item has a price and there is no total value. Check the connection, then use Update wiki data under Settings.';
const UNREAD_TEXTS = Object.freeze({
  book: 'GearScape could not read your purchases and marks, so what you paid is unknown and there is nothing under Worth a look.',
  use: 'GearScape could not read the days you used your gear, so its use is unknown.',
  trades: 'GearScape could not read My Trades, so purchases recorded there are missing.',
});

const sourceOf = ({ sources }, name) => sources.find(({ section }) => section === name) ?? null;
const itemsText = (count) => `${formatNumber(count)} ${count === 1 ? 'item' : 'items'}`;

// --- what it is all worth -------------------------------------------------------------------------

function notGearText(count) {
  if (count === null) return 'How many items are not gear is not known';
  return count === 1 ? '1 item is not gear' : `${formatNumber(count)} items are not gear`;
}

// The heading of the sum. "Total value" is a claim about the whole account, so it stands only over a sum that leaves nothing
// out: every container known and every gear item priced. A sum that is missing a container or an unpriced item is the value of
// what is known. What is missing is said under the sum (items without a price) and in the notices (containers).
function totalValueLabel(bank) {
  return bank.complete === true && !(bank.unpricedCount > 0) ? 'Total value' : 'Value of known items';
}

// What stands under the sum: why there is none, or that it is an estimate, what it is made of and what it leaves out.
function totalValueText(bank) {
  if (bank.dataAt === null) return 'Item data not available yet';
  if (bank.pricesAt === null) return 'Prices not available yet';
  const text = 'An estimate: GP plus gear at wiki prices';
  if (!(bank.unpricedCount > 0)) return text;
  return bank.unpricedCount === 1
    ? `${text}. 1 item without a price not included`
    : `${text}. ${formatNumber(bank.unpricedCount)} items without a price not included`;
}

// One fact of the summary: a label, and the number, with the exact amount under the pointer.
function fact(label, value, title = '') {
  return html`<span class="bank-fact"><span class="bank-fact-label">${label}</span><span class="bank-fact-val"${title ? html` title="${title}"` : ''}>${value}</span></span>`;
}

export const isOldBank = (bank, now) => now - bank.at > OLD_BANK_DAYS * DAY_MS;

const age = (text, isOld) => html`<span class="gear-age${isOld ? ' is-old' : ''}">${text}</span>`;

// How old the bank is, by when it was read, or by when it changed where the source tells no more than that.
function bankAge(bank, now) {
  if (bank === null) return '';
  const ago = ageText(bank.source, bank.at, now);
  return age(`Bank ${ago.startsWith('changed') ? ago : `read ${ago}`}`, isOldBank(bank, now));
}

// How old the market prices are, wherever a figure comes from them. Without a connection those of days ago are still used.
export const pricesAge = ({ pricesAt }, now, word = 'Prices') => (pricesAt === null ? '' : age(`${word} from ${formatAge(pricesAt, now)}`, isStale(pricesAt, now)));

function worthOf(view, now) {
  const { bank } = view;
  const hasPrices = !isWithoutPrices(view);
  // Without item data nothing can be told apart as gear, so there is no count.
  const gearCount = bank.dataAt === null ? null : bank.slots.reduce((sum, slot) => sum + slot.items.length, 0);
  return html`<div class="bank-summary"><div class="bank-facts">${
    hasPrices ? fact(totalValueLabel(bank), formatGp(bank.totalValue), bank.totalValue === null ? '' : `${formatNumber(bank.totalValue)} gp`) : ''
  }${fact('GP', formatGp(bank.gp), bank.gp === null ? '' : `${formatNumber(bank.gp)} gp in coins and platinum tokens`)}${
    fact('Gear items', formatNumber(gearCount))
  }<span class="gear-ages">${bankAge(sourceOf(bank, 'bank'), now)} ${pricesAge(bank, now)}</span></div><div class="bank-summary-note">${hasPrices ? `${totalValueText(bank)} \u00b7 ` : ''}${notGearText(bank.notGearCount)}</div></div>`;
}

// --- what was paid --------------------------------------------------------------------------------

const amount = (value) => html`<strong title="${formatNumber(value)} gp">${formatGp(value)}</strong>`;

// Paid, worth and the change are of the same items, so they stand in one sentence with how many those are: beside the total
// value of everything the eye would subtract the wrong two.
function paidText(view) {
  const { totals, ironman } = view;
  const { paid, paidItems, worth, change } = totals;
  if (ironman || paidItems === null || isWithoutPrices(view)) return '';
  if (paidItems === 0) {
    const add = totals.missing > 0 ? html` <button type="button" class="btn btn-sm" id="gear-add-prices" data-action="gear-filter" data-filter="missing">Add purchase prices</button>` : '';
    return html`<p class="gear-paid">No purchase prices yet. GearScape writes down what you buy from now on. You can add what you paid before.</p>${add}`;
  }
  const begin = html`You paid ${amount(paid)} for ${itemsText(paidItems)}.`;
  if (worth === null) return html`<p class="gear-paid">${begin} What ${paidItems === 1 ? 'it is' : 'they are'} worth now isn't known without prices.</p>`;
  return html`<p class="gear-paid">${begin} ${paidItems === 1 ? 'It is' : 'They are'} worth about ${amount(worth)} now. ${changeValue(change)}, an estimate before tax.</p>`;
}

// --- the figures ----------------------------------------------------------------------------------

// One figure: a button where a filter shows what it counts.
function figure(label, value, sub, { filter = null, tone = '' } = {}) {
  const body = html`<span class="gear-figure-label">${label}</span><span class="gear-figure-val${tone}">${value}</span><span class="gear-figure-sub">${sub}</span>`;
  return filter === null
    ? html`<div class="gear-figure">${body}</div>`
    : html`<button type="button" class="gear-figure" id="gear-figure-${filter}" data-action="gear-filter" data-filter="${filter}">${body}</button>`;
}

const toneOf = (value) => (value > 0 ? ' is-up' : value < 0 ? ' is-down' : '');
const counted = (count) => (count === null ? 'Unknown' : formatNumber(count));

function figures(view, now) {
  const { totals, bank, ironman, settings } = view;
  const limit = `Worth ${formatGp(settings.minValue)} or more`;
  const worn = sourceOf(bank, 'equipment');
  const unknown = totals.unknownSold > 0 ? formatNumber(totals.unknownSold) : null;
  const earned = totals.realized === null
    ? (unknown === null ? '' : figure('Earned by selling', 'Unknown', `${unknown} sold, cost unknown`))
    : figure('Earned by selling', html`<span title="${formatNumber(totals.realized)} gp">${totals.realized > 0 ? '+' : ''}${formatGp(totals.realized)}</span>`, unknown === null ? 'After tax' : `After tax. ${unknown} more sold, cost unknown`, { tone: toneOf(totals.realized) });
  const lastWorn = figure('Worn at last sync', counted(totals.worn), worn === null ? 'Worn gear was never read' : `Read ${formatAge(worn.at, now)}`);
  if (isWithoutPrices(view)) return html`<div class="gear-figures">${lastWorn}</div>`;
  return html`<div class="gear-figures">${[
    earned,
    ironman ? figure('High value', counted(totals.high), limit, { filter: 'high' }) : '',
    lastWorn,
    figure('Not seen in use', counted(totals.idle), whyNoIdle(view) ?? limit, { filter: 'idle' }),
    ironman ? '' : figure('No purchase price', counted(totals.missing), whyNoMissing(view) ?? limit, { filter: 'missing' }),
  ]}</div>`;
}

export function summary(view, now) {
  return html`<section class="card gear-top">${worthOf(view, now)}${view.bank.dataAt === null ? '' : html`${paidText(view)}${figures(view, now)}`}</section>`;
}

// --- what is not known ----------------------------------------------------------------------------

const box = (text) => html`<div class="note-box">${text}</div>`;

// The list and the page of an item both show what may have left the bank since.
export function oldBank({ bank }, now) {
  const source = sourceOf(bank, 'bank');
  if (source === null || !isOldBank(source, now)) return '';
  const ago = formatAge(source.at, now);
  const what = ageText(source.source, source.at, now) === ago ? `Your bank was last read ${ago}` : `Your bank last changed ${ago}, as far as GearScape can tell`;
  return box(`${what}. What you see may be out of date: open your bank in RuneLite.`);
}

// Worn and carried gear is unknown, and so is how it is used: the same plugin is missing for both, so one box asks for it.
const wornUnknown = ({ bank }) => !bank.complete && sourceOf(bank, 'bank') !== null;
// While another save is shown nothing of it is counted, whatever the noting is set to, so that is said in place of how far it is.
const isElsewhere = ({ watch }) => otherSaveText(watch?.otherSave) !== '';
const asksOnce = (view) => wornUnknown(view) && !isElsewhere(view) && watchLine(view)?.needsPlugin === true;

export function notices(view, now) {
  const { bank, unread } = view;
  return [
    sourceOf(bank, 'bank') !== null ? '' : box(html`<strong>${BANK_UNKNOWN_TITLE}.</strong> ${bankUnknownText(view)}`),
    wornUnknown(view) ? box(`${WORN_UNKNOWN_TEXT}${asksOnce(view) ? PLUGIN_USE_TEXT : ''}`) : '',
    bank.dataAt === null ? box(NO_ITEM_DATA_TEXT) : '',
    // Without item data there is nothing to price, and the notice above covers it. An account that gets no prices is told why.
    bank.dataAt !== null && bank.pricesAt === null && !isWithoutPrices(view) ? box(NO_PRICE_DATA_TEXT) : '',
    oldBank(view, now),
    ...unread.map((name) => box(UNREAD_TEXTS[name])),
  ];
}

const MONTH_TEXTS = { waiting: 'Loading the prices of 30 days ago.', failed: 'The prices of 30 days ago could not be loaded.' };
const NEEDS_TEXTS = {
  waiting: 'Working out which bosses need your gear.', renewing: 'Checking again which bosses need your gear.',
  failed: 'It could not be worked out which bosses need your gear, so there is nothing under Worth a look.',
};

// What of the page is not there yet, or could not be had.
export function statusLine({ month, needs }) {
  const texts = [MONTH_TEXTS[month], NEEDS_TEXTS[needs]].filter((text) => text !== undefined);
  return texts.length === 0 ? '' : html`<p class="gear-status" role="status">${texts.join(' ')}</p>`;
}

// That RuneLite shows another save than the own one, or that the word of the player on it could not be taken. The page of an item
// says it too: what stands there of its use, and where it is, is from before that. A character that is seen for the first time is
// asked about once: where it plays, and that answer says whose save it is as well.
export const otherSave = ({ watch, noPrices }, state) =>
  otherSaveLine(watch?.otherSave, state, { isAsked: noPrices?.isFirstSight === true && noPrices.ask === 'now' });

// How far the noting of use has come. Something the player can do about it stands in a box, the rest is said quietly.
export function recording(view, state) {
  const line = watchLine(view);
  const refused = otherSave(view, state);
  if (line === null || isElsewhere(view) || asksOnce(view)) return refused;
  const turnOn = line.canTurnOn ? html` <button type="button" class="link" id="gear-watch-on" data-action="gear-watch-on">Turn it on</button>` : '';
  return html`<div class="gear-watch-line${line.isQuiet ? '' : ' note-box'}"><span>${line.text}${turnOn}</span>${refused}</div>`;
}

// --- worth a look ---------------------------------------------------------------------------------

export function worthALook(view) {
  if (view.look.length === 0) return '';
  const owned = new Map(view.bank.slots.flatMap(({ items }) => items).map((item) => [item.key, item]));
  const rows = view.look.map(({ key, why }) => {
    const { name, image, qty } = owned.get(key);
    const { value, advice } = view.items[key];
    return html`<li class="gear-look-row">${itemIcon({ name, image })}<div class="gear-look-body"><div class="gear-look-head">${gearName(key, name, 'look')}${quantityOf(qty)}${adviceBadge(view, advice)}</div><div class="gear-look-why">${why}</div></div><span class="gear-look-value" title="${formatNumber(value)} gp">${formatGp(value)}</span></li>`;
  });
  const { look: all } = filterCounts(view);
  const more = all > view.look.length ? html`<button type="button" class="btn btn-sm" id="gear-look-all" data-action="gear-filter" data-filter="look">Show all ${formatNumber(all)}</button>` : '';
  return html`<section class="card gear-look"><div class="gear-look-top"><h2 class="card-title">Worth a look</h2>${more}</div><ul class="gear-look-list">${rows}</ul></section>`;
}
