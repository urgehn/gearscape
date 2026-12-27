// Which gear is shown, and in what order. A filter and the figure above the list that leads to it count the same gear, so
// what is counted is settled here and in shared/portfolio/view.js by the same words.
import { formatGp, formatNumber } from '../../../shared/format.js';
import { shortDay } from './words.js';

export const FILTERS = Object.freeze(['all', 'look', 'high', 'idle', 'down', 'up', 'missing']);
export const SORTS = Object.freeze([['value', 'Value'], ['name', 'A-Z'], ['change', 'Change'], ['fall', 'Price fall'], ['rise', 'Price rise']]);
// An ironman reads of value and use, and of no price that moved.
const IRONMAN_FILTERS = ['all', 'high', 'idle'];
const IRONMAN_SORTS = ['value', 'name'];
// Whether the account gets no prices, since it does not play in the main game, or nobody knows. Then nothing here can go by one.
export const isWithoutPrices = ({ noPrices }) => (noPrices ?? null) !== null;
// Whether what the player wrote down could be read. Without prices no item has a cost, so there that says nothing.
export const canReadBook = (view, { cost }) => (isWithoutPrices(view) ? !view.unread.includes('book') : cost !== null);

export function filtersOf(view) {
  if (isWithoutPrices(view)) return ['all'];
  return view.ironman ? IRONMAN_FILTERS : FILTERS;
}
export function sortsOf(view) {
  if (isWithoutPrices(view)) return SORTS.filter(([sort]) => sort === 'name');
  return SORTS.filter(([sort]) => !view.ironman || IRONMAN_SORTS.includes(sort));
}
// The order of the plain view, the first there is.
const plainSort = (view) => sortsOf(view)[0][0];
export const filterOf = (view, state) => (filtersOf(view).includes(state?.gearFilter) ? state.gearFilter : 'all');
export const sortOf = (view, state) => (sortsOf(view).some(([sort]) => sort === state?.sort) ? state.sort : plainSort(view));
export const searchOf = (state) => (typeof state?.filter === 'string' ? state.filter.trim() : '');

// The change the price filters and the price orders go by: over 30 days with premium, else since it was bought.
const priceChange = (view) => (view.premium ? ({ month }) => month : ({ bought }) => bought);

const LABELS = { all: 'All', look: 'Worth a look', high: 'High value', idle: 'Not seen in use', missing: 'No purchase price' };
export const filterLabel = (filter, { premium }) => LABELS[filter] ?? `Price ${filter}${premium ? ', 30 days' : ' since bought'}`;

const isHigh = ({ high }) => high === true;
const isIdle = (item) => isHigh(item) && item.use?.state === 'idle';
const isMissing = (item) => isHigh(item) && item.cost !== null && item.cost.known === 0 && !item.cost.inTrades && (item.mark?.cost ?? null) === null;
// The rule of looksOf() in shared/portfolio/view.js, without its limit of five.
const isToLookAt = ({ premium }) => (premium ? ({ advice }) => ['sell', 'review'].includes(advice?.state) : (item) => isIdle(item) && item.mark?.keep !== true);

const canLook = ({ premium, needs, unread, totals }) => totals.high !== null && !unread.includes('book') && (!premium || needs === 'ready');

const matcher = (view, filter) => ({
  all: () => true, look: canLook(view) ? isToLookAt(view) : () => false, high: isHigh, idle: isIdle, missing: isMissing,
  up: (item) => priceChange(view)(item)?.tone === 'up', down: (item) => priceChange(view)(item)?.tone === 'down',
})[filter];

const allGear = ({ bank }) => bank.slots.flatMap(({ items }) => items);
const withChange = (view) => allGear(view).filter(({ key }) => priceChange(view)(view.items[key]) !== null);
const gearMatching = (view, filter) => allGear(view).filter(({ key }) => matcher(view, filter)(view.items[key]));

// → { [filter]: how many it shows, null where that is not known }, for the filters the account has.
export function filterCounts(view) {
  const { totals, premium, month } = view;
  const moved = totals.high !== null && (!premium || month === 'ready') && withChange(view).length > 0;
  const known = { all: true, look: canLook(view), high: totals.high !== null, idle: totals.idle !== null, missing: totals.missing !== null, down: moved, up: moved };
  const counts = Object.fromEntries(filtersOf(view).map((filter) => [filter, known[filter] ? gearMatching(view, filter).length : null]));
  // A spare copy is worth a look whether or not its use is known. That there is nothing can only be said once it is.
  if (counts.look === 0 && totals.idle === null) counts.look = null;
  return counts;
}

// --- the order ------------------------------------------------------------------------------------

// English, whatever the language of the system: the names are the game's own.
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const byName = (a, b) => collator.compare(String(a.name), String(b.name));

// What an order goes by: the higher, the further up; null, which comes last, for what is not known.
const rankOf = (view, sort) => ({
  value: ({ value }) => value,
  change: ({ bought }) => (bought === null ? null : Math.abs(bought.gp)),
  rise: (item) => priceChange(view)(item)?.share ?? null,
  fall: (item) => (priceChange(view)(item) === null ? null : -priceChange(view)(item).share),
})[sort];

function ordered(view, items, sort) {
  if (sort === 'name') return items.toSorted(byName);
  const [rank, value] = [sort, 'value'].map((name) => rankOf(view, name));
  const before = (a, b) => (b ?? -Infinity) - (a ?? -Infinity) || 0;
  return items
    .map((item) => ({ item, rank: rank(view.items[item.key]), value: value(view.items[item.key]) }))
    .sort((a, b) => before(a.rank, b.rank) || before(a.value, b.value) || byName(a.item, b.item))
    .map(({ item }) => item);
}

// The slots that still hold an item whose name contains `query`, whatever the case. Slots are returned in the order given;
// the input is not changed.
export function filterSlots(slots, query) {
  const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';
  return slots
    .map(({ slot, items }) => ({ slot, items: needle === '' ? items : items.filter((item) => String(item.name).toLowerCase().includes(needle)) }))
    .filter(({ items }) => items.length > 0);
}

// → { items: all that is shown, slots: the sections it stands in, or null for one flat list }. The sections are those of the
// plain view: gear that was picked out or put in an order of its own is read from the top down. By value is by that of all
// copies, which is the figure on the card; the main process sends the gear by the price of one.
export function listedGear(view, state) {
  const [filter, sort] = [filterOf(view, state), sortOf(view, state)];
  const found = filterSlots(view.bank.slots, searchOf(state));
  if (filter === 'all' && sort === plainSort(view)) {
    const slots = found.map(({ slot, items }) => ({ slot, items: ordered(view, items, sort) }));
    return { slots, items: slots.flatMap(({ items }) => items) };
  }
  const matches = matcher(view, filter);
  return { slots: null, items: ordered(view, found.flatMap(({ items }) => items).filter(({ key }) => matches(view.items[key])), sort) };
}

// --- where a figure is not known, or a filter leaves nothing ----------------------------------------

// Why it cannot be counted how much valuable gear there is; null where it can.
function whyNoValues({ bank, totals }) {
  if (totals.high !== null) return null;
  return bank.pricesAt === null ? 'There are no prices yet' : 'Your bank was never read';
}

// Why it is not known how much valuable gear was not seen in use, short enough for a figure; null where it is known.
export function whyNoIdle(view) {
  const { watch, today, totals } = view;
  if (totals.idle !== null) return null;
  if (watch === null) return 'It could not be read';
  const reasons = {
    off: 'Noting is turned off', never: 'Nothing is noted yet', started: `From ${watch.readyOn === null ? 'later on' : shortDay(watch.readyOn, today)}`,
    stopped: `Nothing seen since ${watch.last === null ? 'the start' : shortDay(watch.last, today)}`, ready: 'Too few fights seen',
  };
  return whyNoValues(view) ?? reasons[watch.state];
}

// Why it is not known how much of it has no purchase price; null where it is.
export function whyNoMissing(view) {
  if (view.totals.missing !== null) return null;
  if (view.unread.includes('book')) return 'Your purchases could not be read';
  if (view.unread.includes('trades')) return 'My Trades could not be read';
  return whyNoValues(view) ?? 'Not known yet';
}

const worthWords = ({ settings }) => `${formatGp(settings.minValue)} or more`;
const cannotTell = (reason, isEarly = false) => `GearScape can't tell${isEarly ? ' yet' : ''}: ${reason[0].toLowerCase()}${reason.slice(1)}.`;
const none = (view) => `None of your gear is worth ${worthWords(view)}.`;

function noChangeText(view, filter) {
  const why = whyNoValues(view);
  if (why !== null) return cannotTell(why);
  if (view.premium && view.month === 'waiting') return 'The prices of 30 days ago are still loading.';
  if (view.premium && view.month !== 'ready') return 'The prices of 30 days ago could not be loaded.';
  const [all, known] = [allGear(view).length, withChange(view).length];
  const what = `The change ${view.premium ? 'over 30 days' : 'since bought'}`;
  if (known === 0) return `${what} isn't known for any of your gear.`;
  return `${what} is known for ${formatNumber(known)} of ${formatNumber(all)} ${all === 1 ? 'item' : 'items'}. None of them ${filter === 'down' ? 'fell' : 'rose'} by 1% or more.`;
}

// Why nobody can say which gear was not seen in use, as a sentence; null where that is known.
function idleUnknownText(view) {
  const why = whyNoIdle(view);
  return why === null ? null : cannotTell(why, view.watch?.state === 'started');
}

function noIdleText(view) {
  const unknown = idleUnknownText(view);
  if (unknown !== null) return unknown;
  const high = gearMatching(view, 'high');
  if (high.length === 0) return none(view);
  const seen = high.filter(({ key }) => view.items[key].use.state !== 'unknown').length;
  const have = `You have ${formatNumber(high.length)} ${high.length === 1 ? 'item' : 'items'} worth ${worthWords(view)}.`;
  if (seen === 0) return `${have} GearScape knows of none of them whether you use it.`;
  return seen === high.length ? `${have} GearScape saw ${seen === 1 ? 'it' : 'all of them'} in use.` : `${have} GearScape saw ${formatNumber(seen)} of them in use, and does not know of the rest.`;
}

function noLookText(view) {
  const why = whyNoValues(view);
  if (why !== null) return cannotTell(why);
  if (view.unread.includes('book')) return cannotTell('What you marked could not be read');
  if (view.premium && view.needs === 'failed') return cannotTell('Which bosses need your gear could not be worked out');
  if (view.premium && view.needs !== 'ready') return 'GearScape is still working out which bosses need your gear.';
  return idleUnknownText(view) ?? 'Nothing stands out right now.';
}

// What a filter that leaves nothing says, without a search.
export function noMatchText(view, state) {
  const filter = filterOf(view, state);
  if (filter === 'down' || filter === 'up') return noChangeText(view, filter);
  if (filter === 'idle') return noIdleText(view);
  if (filter === 'look') return noLookText(view);
  if (filter === 'high') return whyNoValues(view) === null ? none(view) : cannotTell(whyNoValues(view));
  if (whyNoMissing(view) !== null) return cannotTell(whyNoMissing(view));
  return view.totals.high === 0 ? none(view) : `All of your gear worth ${worthWords(view)} has a price, or you said that there is none.`;
}
