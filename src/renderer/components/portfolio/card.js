// The gear of the list: one card for each item, and the sections of the slots they stand in. A card says without being opened
// what the item is worth, what was paid, how its price moved and whether it was seen in use. Its figures stand in the same
// place on every card, so that many of them can be read down like a table.
import { formatGp, formatNumber, slugOf } from '../../../shared/format.js';
import { html } from '../../html.js';
import { emptyState } from '../emptyState.js';
import { itemIcon } from '../itemIcon.js';
import { slotSilhouette } from '../slotIcon.js';
import { changeLine, gearLine } from './change.js';
import { filterOf, isWithoutPrices, listedGear, noMatchText, searchOf } from './list.js';
import { LOCATION_LABELS, labelOf, useLine, wornDay } from './words.js';

const SLOT_LABELS = {
  weapon: 'Weapons',
  shield: 'Shields',
  head: 'Head',
  cape: 'Capes',
  neck: 'Neck',
  ammo: 'Ammunition',
  body: 'Body',
  legs: 'Legs',
  hands: 'Hands',
  feet: 'Feet',
  ring: 'Rings',
};

const NO_PRICE = 'No price is known for this item';
const BADGES = { review: ['badge-orange', 'Review'], sell: ['badge-gold', 'Consider selling'] };

// What the button is found by once the page was written anew: `gear-` and the item, with where it stands before it.
export const gearId = (key, from = null) => `gear-${from === null ? '' : `${from}-`}${slugOf(key)}`;

// The name of an item, which opens its page. from: where it stands, if not on a card.
export const gearName = (key, name, from = null) =>
  html`<button type="button" class="gear-name" id="${gearId(key, from)}" data-action="gear-open" data-key="${key}"${from === null ? '' : html` data-from="${from}"`} title="${name}">${name}</button>`;

export const quantityOf = (qty) => (qty > 1 ? html` <span class="gs-qty">\u00d7 ${formatNumber(qty)}</span>` : '');

// What a sale earned, with its sign.
export const earnedSpan = (gp) =>
  html`<span class="gear-change${gp > 0 ? ' is-up' : gp < 0 ? ' is-down' : ''}" title="${formatNumber(gp)} gp">${gp > 0 ? '+' : ''}${formatGp(gp)}</span>`;

// The two assessments that ask for a look. Until it is known which bosses need what, every item would have one.
export function adviceBadge({ needs }, advice) {
  if (needs !== 'ready' || !Object.hasOwn(BADGES, advice?.state)) return '';
  const [tone, word] = BADGES[advice.state];
  return html`<span class="badge ${tone}">${word}</span>`;
}

// The value of all copies, and that of one where there are more. A price that is not known is a dash, with the words under
// the pointer, never 0.
function priceOf({ price, qty }, value) {
  if (price === null) return html`<span class="gs-price gs-price-none" title="${NO_PRICE}">\u2014</span>`;
  const each = qty > 1 ? html` <span class="gs-each" title="${formatNumber(price)} gp each">${formatGp(price)} each</span>` : '';
  return html`<span class="gs-price" title="${formatNumber(value)} gp">${formatGp(value)}</span>${each}`;
}

// Where an item is, where that is not the bank alone: worn, in the inventory, in storage, added by hand. The bank is where
// gear is, so a tag for it says nothing on an item that is only there; on one that is also elsewhere it says where the rest
// is: "Bank, Worn", not "Worn", which read as if both were worn. What is worn and nowhere else says so in its line on use.
function placesOf({ locations }, use) {
  if (locations.length > 1) return locations;
  return locations.filter((location) => location !== 'bank' && !(location === 'equipment' && use?.state === 'worn'));
}

// How far an item's bar runs: its value against the highest of its section, in tenths. The classes stand written out so the
// stylesheet and the markup can be matched; an unpriced item has no bar.
const VALUE_STEPS = Object.freeze(['value-w-1', 'value-w-2', 'value-w-3', 'value-w-4', 'value-w-5', 'value-w-6', 'value-w-7', 'value-w-8', 'value-w-9', 'value-w-10']);
function valueBar(value, top) {
  if (value === null || value <= 0 || !(top > 0)) return '';
  const step = Math.min(VALUE_STEPS.length, Math.max(1, Math.ceil((value / top) * VALUE_STEPS.length)));
  return html`<span class="value-bar" aria-hidden="true"><span class="value-track"><span class="value-fill ${VALUE_STEPS[step - 1]}"></span></span></span>`;
}

// What was paid, or why that is not known.
function paidLine({ cost, mark }, qty) {
  const paid = (text, title) => gearLine('Paid', html`<span class="gear-line-val" title="${title}">${text}</span>`);
  const without = (text) => gearLine('Paid', html`<span class="gear-line-val is-unknown">${text}</span>`);
  if (cost === null) return without('Unknown');
  const { known, total, average, inTrades } = cost;
  if (known > 0 && known < qty) return paid(`Known for ${formatNumber(known)} of ${formatNumber(qty)}`, `${formatNumber(total)} gp for ${formatNumber(known)} of ${formatNumber(qty)}`);
  if (known > 0) return paid(`${formatGp(average)}${qty > 1 ? ' each' : ''}`, `${formatNumber(total)} gp`);
  if (mark?.cost === 'drop') return without('Not bought');
  return without(inTrades ? 'Recorded in My Trades' : 'No purchase price');
}

// The two changes stand on every card, so that each has its place. Where nobody can buy the gear there is nothing to compare.
function figureLines(view, { price, qty }, item) {
  if (view.ironman) return [];
  const untraded = price === null && view.bank.pricesAt !== null;
  if (untraded) return [item.cost?.known > 0 ? paidLine(item, qty) : '', gearLine('No market price', '')];
  return [
    paidLine(item, qty),
    changeLine('Since bought', item.bought),
    view.premium ? changeLine('30 days', item.month, { times: qty, missing: view.month === 'waiting' ? 'Loading' : 'Unknown' }) : '',
  ];
}

function itemCard(view, owned, top) {
  const item = view.items[owned.key];
  const { icon, said, text } = useLine(item.use, { today: view.today, idleDays: view.settings.idleDays, locations: owned.locations, wornOn: wornDay(view.bank) });
  const weaker = owned.weaker ? html`<span class="badge badge-orange" title="Best version: ${owned.bestName}">needs charges or repair</span>` : '';
  const hasPrices = !isWithoutPrices(view);
  // The card is a wide target for the pointer. For the keyboard and a screen reader the name is the button.
  return html`<div class="gear-slot item-card" data-action="gear-open" data-key="${owned.key}">
    ${itemIcon(owned)}
    <div class="gs-body">
      <div class="gs-item">${gearName(owned.key, owned.name)}${quantityOf(owned.qty)}</div>
      <div class="gs-meta">
        ${hasPrices ? priceOf(owned, item.value) : ''}
        ${placesOf(owned, item.use).map((location) => html`<span class="tag">${labelOf(LOCATION_LABELS, location)}</span>`)}
        ${weaker}${adviceBadge(view, item.advice)}
      </div>
      ${valueBar(item.value, top)}
    </div>
    ${view.ironman || !hasPrices ? '' : html`<div class="gear-lines">${figureLines(view, owned, item)}</div>`}
    <div class="gear-use"><span class="gear-use-icon" role="img" aria-label="${said}" title="${said}">${icon}</span> ${text}</div>
  </div>`;
}

// The highest value of a section; what the bars of its items are measured against.
const topValue = (view, items) => items.reduce((top, { key }) => Math.max(top, view.items[key].value ?? 0), 0);
const grid = (view, items) => {
  const top = topValue(view, items);
  return html`<div class="gear-layout">${items.map((item) => itemCard(view, item, top))}</div>`;
};

// The gear under the search, the filters and the order: the part of the page those replace.
export function gearList(view, state) {
  const { slots, items } = listedGear(view, state);
  if (items.length === 0) {
    const typed = searchOf(state);
    if (typed !== '') return emptyState('No gear matches', `Nothing owned has "${typed}" in its name${filterOf(view, state) === 'all' ? '' : ' under this filter'}.`);
    // Without item data a notice above already says why the list is empty.
    if (view.bank.dataAt === null) return '';
    if (filterOf(view, state) !== 'all') return emptyState('Nothing to show', noMatchText(view, state));
    return emptyState('No gear found', 'None of the items in the known containers is equipment.');
  }
  if (slots === null) return html`<section class="bank-slot">${grid(view, items)}</section>`;
  return slots.map((section) => html`<section class="bank-slot">
        <h3 class="slot-title">${slotSilhouette(section.slot)}${labelOf(SLOT_LABELS, section.slot)} <span class="slot-count">${section.items.length}</span></h3>
        ${grid(view, section.items)}
      </section>`);
}
