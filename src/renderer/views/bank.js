// Bank view: the gear the active account owns, grouped by equipment slot, with
// what it is worth and where the data came from. The main process sends the
// finished view model (BankView); this file only lays it out and filters it.
import '../styles/blocks.css';
import '../styles/bank.css';
import { formatGp, formatNumber } from '../../shared/format.js';
import { emptyState } from '../components/emptyState.js';
import { freshnessChip } from '../components/freshnessChip.js';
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

function statBox(label, value, sub, title) {
  return html`<div class="stat-box"${title ? html` title="${title}"` : ''}>
    <div class="stat-label">${label}</div>
    <div class="stat-val">${value}</div>
    ${sub ? html`<div class="stat-sub">${sub}</div>` : ''}
  </div>`;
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

function totals(view) {
  // Without item data nothing can be told apart as gear, so there is no count.
  const gearCount = view.dataAt === null ? null : view.slots.reduce((sum, slot) => sum + slot.items.length, 0);
  return html`<div class="stats-grid">
    ${statBox('GP', formatGp(view.gp), 'coins and platinum tokens', view.gp === null ? '' : `${formatNumber(view.gp)} gp`)}
    ${statBox(totalValueLabel(view), formatGp(view.totalValue), totalValueText(view), view.totalValue === null ? '' : `${formatNumber(view.totalValue)} gp`)}
    ${statBox('Gear items', formatNumber(gearCount), notGearText(view.notGearCount))}
  </div>`;
}

function itemCard(item) {
  return html`<div class="gear-slot">
    ${itemIcon(item)}
    <div class="gs-body">
      <div class="gs-item">${item.name}${item.qty > 1 ? html` <span class="gs-qty">\u00d7 ${formatNumber(item.qty)}</span>` : ''}</div>
      <div class="gs-meta">
        ${
          item.price === null
            ? html`<span class="gs-price gs-price-none">no price</span>`
            : html`<span class="gs-price" title="${formatNumber(item.price)} gp each">${formatGp(item.price)}</span>`
        }
        ${item.locations.map((location) => html`<span class="tag">${labelOf(LOCATION_LABELS, location)}</span>`)}
        ${item.weaker ? html`<span class="badge badge-orange" title="Best version: ${item.bestName}">needs charges or repair</span>` : ''}
      </div>
    </div>
  </div>`;
}

// The slot sections under the search box. This is the part a search replaces.
function slotSections(view, query) {
  const slots = filterSlots(view.slots, query);
  if (slots.length > 0) {
    return slots.map(
      ({ slot, items }) => html`<section class="bank-slot">
        <h3 class="slot-title">${slotSilhouette(slot)}${labelOf(SLOT_LABELS, slot)} <span class="slot-count">${items.length}</span></h3>
        <div class="gear-layout">${items.map(itemCard)}</div>
      </section>`,
    );
  }
  const typed = typeof query === 'string' ? query.trim() : '';
  if (typed !== '') return emptyState('No gear matches', `Nothing owned has "${typed}" in its name.`);
  // Without item data the notice above the search box already says why the list is empty.
  if (view.dataAt === null) return '';
  return emptyState('No gear found', 'None of the items in the known containers is equipment.');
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

  // state: { now, filter? }
  render(view, state) {
    if (!view) {
      return emptyState(
        'No account',
        'The gear of an account is listed here once an account is detected or added.',
        html`<button type="button" class="btn" data-action="nav" data-view="account">Go to Account</button>`,
      );
    }
    // The notices below ask this set about bank, inventory and worn gear only. Storage is in it
    // when known, but says nothing about those three.
    const known = new Set(view.sources.map((source) => source.section));
    // Nothing is known about what the account owns: there is nothing to list or to add up.
    if (known.size === 0) return emptyState(BANK_UNKNOWN_TITLE, BANK_UNKNOWN_TEXT);

    return html`<div class="stack">
      ${totals(view)}
      <div class="chip-row">${view.sources.map((source) =>
        freshnessChip({ label: labelOf(CONTAINER_LABELS, source.section), source: source.source, at: source.at }, state.now),
      )}</div>
      ${notices(view, known)}
      <input type="search" class="input-full" data-input="filter" placeholder="Search gear by name"
        aria-label="Search gear by name" autocomplete="off" spellcheck="false" value="${state.filter ?? ''}">
      <div class="stack" id="bank-slots">${slotSections(view, state.filter)}</div>
    </div>`;
  },

  actions: {},

  inputs: {
    // Only the list is replaced, so the search box keeps the focus while typing.
    filter(ctx, value) {
      ctx.state.filter = value;
      if (ctx.data) ctx.patch('#bank-slots', slotSections(ctx.data, value));
    },
  },
};
