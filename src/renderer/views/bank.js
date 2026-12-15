// Bank view: the gear the active account owns, grouped by equipment slot, with what it is worth.
// The main process sends the finished view model (BankView); this file lays it out, searches it
// and orders it. From top to bottom: the search and the order, what is not known, one line that
// sums the bank up, and the sections of the slots. Where the data came from is said by a chip only
// where it is older than a day: the Sources panel of the top bar lists it always.
import '../styles/blocks.css';
import '../styles/bank.css';
import { formatGp, formatNumber } from '../../shared/format.js';
import { emptyState } from '../components/emptyState.js';
import { staleChip } from '../components/freshnessChip.js';
import { connectPointer } from '../components/getConnected.js';
import { itemIcon } from '../components/itemIcon.js';
import { slotSilhouette } from '../components/slotIcon.js';
import { html } from '../html.js';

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

// Storage is the seed vault, the looting bag and the other small containers the exporter reads.
const CONTAINER_LABELS = { bank: 'Bank', inventory: 'Inventory', equipment: 'Worn gear', storage: 'Storage' };
const LOCATION_LABELS = { bank: 'Bank', inventory: 'Inventory', equipment: 'Worn', storage: 'Storage', manual: 'Added by hand' };

const labelOf = (labels, key) => (Object.hasOwn(labels, key) ? labels[key] : String(key));

// The orders of the gear as the switch names them: by value, as the main process sends the items
// (the dearest first), and A to Z.
const BANK_SORTS = [['value', 'Value'], ['name', 'A-Z']];
const sortOf = (state) => (BANK_SORTS.some(([sort]) => sort === state?.sort) ? state.sort : BANK_SORTS[0][0]);
// English, whatever the language of the system: the names are the game's own.
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const NO_PRICE = 'No price is known for this item';

// The slots that still hold an item whose name contains `query`, whatever the
// case. Slots are returned in the order given; the input is not changed.
export function filterSlots(slots, query) {
  const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';
  return slots
    .map(({ slot, items }) => ({
      slot,
      items: needle === '' ? items : items.filter((item) => String(item.name).toLowerCase().includes(needle)),
    }))
    .filter(({ items }) => items.length > 0);
}

function notGearText(count) {
  if (count === null) return 'How many items are not gear is not known';
  return count === 1 ? '1 item is not gear' : `${formatNumber(count)} items are not gear`;
}

// The heading of the sum. "Total value" is a claim about the whole account, so it stands only
// over a sum that leaves nothing out: every container known and every gear item priced. A sum
// that is missing a container or an unpriced item is the value of what is known. What is
// missing is said under the sum (items without a price) and in the notices (containers).
function totalValueLabel(view) {
  return view.complete === true && !(view.unpricedCount > 0) ? 'Total value' : 'Value of known items';
}

// What stands under the sum: why there is none, or what it is made of and what it leaves out.
function totalValueText(view) {
  if (view.dataAt === null) return 'Item data not available yet';
  if (view.pricesAt === null) return 'Prices not available yet';
  const text = 'GP plus gear at wiki prices';
  if (!(view.unpricedCount > 0)) return text;
  return view.unpricedCount === 1
    ? `${text}. 1 item without a price not included`
    : `${text}. ${formatNumber(view.unpricedCount)} items without a price not included`;
}

// One fact of the summary: a label, and the number, with the exact amount under the pointer.
function fact(label, value, title = '') {
  return html`<span class="bank-fact"><span class="bank-fact-label">${label}</span><span class="bank-fact-val"${title ? html` title="${title}"` : ''}>${value}</span></span>`;
}

// The bank in one line: GP, what it is worth and how many gear items it holds, and under it in
// one quiet line what the sum is made of and what it leaves out.
function summary(view) {
  // Without item data nothing can be told apart as gear, so there is no count.
  const gearCount = view.dataAt === null ? null : view.slots.reduce((sum, slot) => sum + slot.items.length, 0);
  return html`<div class="bank-summary"><div class="bank-facts">${fact('GP', formatGp(view.gp), view.gp === null ? '' : `${formatNumber(view.gp)} gp in coins and platinum tokens`)}${
    fact(totalValueLabel(view), formatGp(view.totalValue), view.totalValue === null ? '' : `${formatNumber(view.totalValue)} gp`)
  }${fact('Gear items', formatNumber(gearCount))}</div><div class="bank-summary-note">${totalValueText(view)} \u00b7 ${notGearText(view.notGearCount)}</div></div>`;
}

// The price of an item: of one, with "ea" behind it for a stack, and the exact amount under the
// pointer. A price that is not known is a dash, with the words under the pointer, never 0.
function priceOf(item) {
  if (item.price === null) return html`<span class="gs-price gs-price-none" title="${NO_PRICE}">\u2014</span>`;
  return html`<span class="gs-price" title="${formatNumber(item.price)} gp each">${formatGp(item.price)}${item.qty > 1 ? ' ea' : ''}</span>`;
}

// Where an item is, where that is not the bank alone: worn, in the inventory, in storage, added by
// hand. The bank is where gear is, so a tag for it says nothing on an item that is only there; on
// one that is also elsewhere it says where the rest is: "× 2 · Bank · Worn", not "× 2 · Worn",
// which read as if both were worn.
const placesOf = (item) => (item.locations.length > 1 ? item.locations : item.locations.filter((location) => location !== 'bank'));

// How far an item's bar runs: its price against the dearest of its section, in tenths. The classes
// stand written out so the stylesheet and the markup can be matched; an unpriced item has no bar.
const VALUE_STEPS = Object.freeze(['value-w-1', 'value-w-2', 'value-w-3', 'value-w-4', 'value-w-5', 'value-w-6', 'value-w-7', 'value-w-8', 'value-w-9', 'value-w-10']);
function valueBar(item, top) {
  if (item.price === null || item.price <= 0 || !(top > 0)) return '';
  const step = Math.min(VALUE_STEPS.length, Math.max(1, Math.ceil((item.price / top) * VALUE_STEPS.length)));
  return html`<span class="value-bar" aria-hidden="true"><span class="value-track"><span class="value-fill ${VALUE_STEPS[step - 1]}"></span></span></span>`;
}

function itemCard(item, top) {
  return html`<div class="gear-slot item-card">
    ${itemIcon(item)}
    <div class="gs-body">
      <div class="gs-item">${item.name}${item.qty > 1 ? html` <span class="gs-qty">\u00d7 ${formatNumber(item.qty)}</span>` : ''}</div>
      <div class="gs-meta">
        ${priceOf(item)}
        ${placesOf(item).map((location) => html`<span class="tag">${labelOf(LOCATION_LABELS, location)}</span>`)}
        ${item.weaker ? html`<span class="badge badge-orange" title="Best version: ${item.bestName}">needs charges or repair</span>` : ''}
      </div>
      ${valueBar(item, top)}
    </div>
  </div>`;
}

// The dearest price of a section; what the bars of its items are measured against.
const topPrice = (items) => items.reduce((top, item) => (typeof item.price === 'number' && item.price > top ? item.price : top), 0);

// The items of a section in the order chosen: as the main process sends them (the dearest
// first), or A to Z by name.
const ordered = (items, sort) => (sort === 'name' ? items.toSorted((a, b) => collator.compare(String(a.name), String(b.name))) : items);

// The slot sections under the search box. This is the part a search replaces.
function slotSections(view, query, sort = 'value') {
  const slots = filterSlots(view.slots, query);
  if (slots.length > 0) {
    return slots.map(
      ({ slot, items }, _at, _all, top = topPrice(items)) => html`<section class="bank-slot">
        <h3 class="slot-title">${slotSilhouette(slot)}${labelOf(SLOT_LABELS, slot)} <span class="slot-count">${items.length}</span></h3>
        <div class="gear-layout">${ordered(items, sort).map((item) => itemCard(item, top))}</div>
      </section>`,
    );
  }
  const typed = typeof query === 'string' ? query.trim() : '';
  if (typed !== '') return emptyState('No gear matches', `Nothing owned has "${typed}" in its name.`);
  // Without item data the notice above the search box already says why the list is empty.
  if (view.dataAt === null) return '';
  return emptyState('No gear found', 'None of the items in the known containers is equipment.');
}

// The search and the order of the gear, on one line at the top of the view. Each position of the
// order has an id, so the keyboard focus is found again after the view was shown anew.
function searchBar(state) {
  const sort = sortOf(state);
  return html`<div class="bank-bar"><input type="search" class="input-full" data-input="filter" placeholder="Search gear by name"
        aria-label="Search gear by name" autocomplete="off" spellcheck="false" value="${state.filter ?? ''}"><div class="boss-sort" role="group" aria-label="Order of the gear"><span class="boss-sort-label">Sort</span><div class="boss-sort-track">${BANK_SORTS.map(
    ([name, label]) =>
      html`<button type="button" class="setup-seg filter-btn" id="bank-sort-${name}" data-action="bank-sort" data-sort="${name}" aria-pressed="${name === sort ? 'true' : 'false'}">${label}</button>`,
  )}</div></div></div>`;
}

const BANK_UNKNOWN_TITLE = 'Bank unknown';
const BANK_UNKNOWN_TEXT = 'Open your bank once in RuneLite, then log out or install Account Data Exporter.';
const WORN_UNKNOWN_TEXT =
  'Worn and carried items are unknown. Install the Account Data Exporter plugin in RuneLite to include them.';
const NO_ITEM_DATA_TEXT =
  'Item data from the OSRS Wiki is not available yet, so gear cannot be listed. ' +
  'Check the connection, then use Update wiki data under Settings.';
const NO_PRICE_DATA_TEXT =
  'Prices from the OSRS Wiki are not available yet, so no item has a price and there is no total value. ' +
  'Check the connection, then use Update wiki data under Settings.';

function notices(view, known) {
  return html`${
    known.has('bank') ? '' : html`<div class="note-box"><strong>${BANK_UNKNOWN_TITLE}.</strong> ${BANK_UNKNOWN_TEXT}</div>`
  }${
    !view.complete && known.has('bank')
      ? html`<div class="note-box">${WORN_UNKNOWN_TEXT}</div>`
      : ''
  }${
    view.dataAt === null
      ? html`<div class="note-box">${NO_ITEM_DATA_TEXT}</div>`
      : ''
  }${
    // Without item data there is nothing to price, and the notice above covers it.
    view.dataAt !== null && view.pricesAt === null
      ? html`<div class="note-box">${NO_PRICE_DATA_TEXT}</div>`
      : ''
  }`;
}

export default {
  id: 'bank',
  title: 'Bank',
  // The gear list is built from the wiki datasets, so it changes when they arrive.
  reloadOn: ['data-status'],

  // Resolves to a BankView, or to null while no account is active.
  load(api) {
    return api.bank.get();
  },

  // state: { now, filter?, sort?: 'value'|'name' }
  render(view, state) {
    if (!view) return connectPointer('The gear of an account is listed here once an account is connected.');
    // The notices below ask this set about bank, inventory and worn gear only. Storage is in it
    // when known, but says nothing about those three.
    const known = new Set(view.sources.map((source) => source.section));
    // Nothing is known about what the account owns: there is nothing to list or to add up.
    if (known.size === 0) return emptyState(BANK_UNKNOWN_TITLE, BANK_UNKNOWN_TEXT);

    // A container whose data is older than a day says so; the Sources panel says it of all.
    const chips = view.sources
      .map((source) => staleChip({ label: labelOf(CONTAINER_LABELS, source.section), source: source.source, at: source.at }, state.now))
      .filter((chip) => chip !== '');
    return html`<div class="stack">
      ${searchBar(state)}
      ${chips.length === 0 ? '' : html`<div class="chip-row">${chips}</div>`}
      ${notices(view, known)}
      ${summary(view)}
      <div class="stack" id="bank-slots">${slotSections(view, state.filter, sortOf(state))}</div>
    </div>`;
  },

  actions: {
    // The order of the gear, for the session. Choosing the order the gear is in does nothing.
    'bank-sort'(ctx, dataset) {
      if (!BANK_SORTS.some(([sort]) => sort === dataset.sort) || sortOf(ctx.state) === dataset.sort) return undefined;
      ctx.state.sort = dataset.sort;
      return ctx.reload();
    },
  },

  inputs: {
    // Only the list is replaced, so the search box keeps the focus while typing.
    filter(ctx, value) {
      ctx.state.filter = value;
      if (ctx.data) ctx.patch('#bank-slots', slotSections(ctx.data, value, sortOf(ctx.state)));
    },
  },
};
