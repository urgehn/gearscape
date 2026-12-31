// Puts the portfolio of an account together over its Bank view: what the gear cost, how its price moved, whether it
// is used, and what may be worth a look. Pure: the desk (main/portfolio/desk.js) brings all that was read.
//
// What the account may not see is not worked out. Everything here begins with all of its fields empty and is filled
// in step by step, first for everybody, then for who may trade, then for premium: what is forgotten is then missing
// from the page, and not given away.
//
// given: {
//   accountId, access: one of ACCESS, today, now: ms, settings: a bundle of settings.js,
//   bank: the BankView, index: of buildItemIndex(), mapping, latest: the items and prices of the Grand Exchange, each by id or null,
//   skilling: Set of the names of skilling tools, in lower case,
//   use: of use.js, book: of book.js, trades: [trade] of My Trades, each null where its file could not be read. Of the records only
//     those of the main game are in them,
//   aside: the rows of all others, of asideRows() (aside.js): they are shown, and no figure is made of them,
//   repeats: of repeatsOf() (repeats.js), twins: of twinsOf() (states.js), chosen: Map(id of a purchase, a sale or an offer the player named a market
//     for, be it of a part of it → id of the record the word was said of). All three are of the whole book, whatever the market of its records is, and count as empty where they are not given,
//   noPrices: why the account gets no prices, the MarketView of its market, or null where it does. Then latest and past are null, every
//     record is in `aside`, and the book holds the marks alone. marketView: that MarketView, also where nothing is withheld,
//   leftOut: what the plugin leaves out, slots: the filled slots of the Grand Exchange, setups: [{ name, ids }] saved in RuneLite, each null where no snapshot says,
//   otherSave: whether what RuneLite shows now is another save than the own one of the account: false, or { why, canClaim, isKnown, name } as
//     the judge has it (main/sync/judge.js), canClaim: whether the player may know better,
//   keptOut: the sections of the newest snapshot that were not taken, since they may be copies from another save,
//   past: { [id]: { high, low } } of 30 days ago | null,
//   needs: Map(family key → [{ activityId, name, slayer, how, wanted }]) | null, unchecked: [boss name],
//   states: { month, needs }: how far those two are. Needs that are 'renewing' are of the bank as it was,
//   unread: [name of a file that could not be read] }
//
// What goes to the page, where null stands for what is not known, or not for this account:
//
// portfolioView(): {
//   accountId, today, ironman, premium: whether what costs premium is in it, settings,
//   bank: the BankView itself, with pricesAt: ms, when the prices behind every figure of now were fetched, also where they are a copy
//     that an earlier run left; null while there are none,
//   watch: { state: 'off'|'never'|'started'|'ready'|'stopped', since, last, days, readyOn: of watchOf(), leftOut: [block]|null,
//     otherSave, keptOut: as above }, null where the days of use could not be read,
//   hasWorn: whether worn gear was ever read, items: { [family key]: an item, as below },
//   totals: { value, paid, paidItems, worth, change, realized, unknownSold, worn, idle, missing, high }, look: [{ key, why }],
//     realized: earned by selling after tax, of all items, gear or not, unknownSold: how many were sold whose cost is not known, which are not in it,
//   dealings: { rows, count }, the newest purchases and sales of all items and how many there are, null for an ironman and where the records could not
//     be read or nothing is known to be gear. A row: { id, kind, side, key: of the family, null for what is no gear, itemId, name, image, quantity, price, total,
//     tax, day, at, earned, earnedOn: as in a history, market, state: one of STATES, open: how many were asked for in an order that goes on, else null, isOut: whether
//     the player left it out. One that stands in another record is not among them, nor gear that was left out, which its own page has,
//   marketView, noPrices: as above. With the second there is neither a value nor a cost, and of the totals only `worn`,
//   past: [{ key, itemId, name, image, realized, soldUnknown, isAside: whether none of its records counts }], month, needs: 'ready'|'renewing'|'waiting'|'failed'|'off', unread }
// an item: { itemId: the id to record it by, value, high, use, mark: { keep, cost }|null, cost, bought, month, advice: { state, about, line } }
//   use: of useOf(), with more reasons in `lacks`: see judgeable(). judgedFrom() of use.js tells from which day on one that lacks 'new' can be judged.
//     In it bankedSince: day, since when every reading of the bank had it there, null where the newest did not or none is noted,
//     and bankReads: on how many days the bank was read since then, 0 with that null,
//   cost: null for an ironman, without prices, and where the records could not be read, else {
//     known, missing: of how many owned ones it is known what they cost, and of how many not,
//     onTheWay: how many more were bought in the Grand Exchange and lie there still, or were not in the bank yet when that was last read,
//     unaccounted: how many more were bought and are gone without a sale, null while a container is unread. A sale took the average of
//       all that was bought until then, these included,
//     total, average: paid for the known ones, null where there is none; average is not rounded,
//     realized: earned by selling others, after tax, null while nothing was sold whose cost is known, soldUnknown: how many were sold without one,
//     sources: ['typed'|'trade'|'offer'], inTrades: whether a copy bought in My Trades does not count, as that takes premium }
//   bought: how the value of the known ones moved since, month: how the price of one did in 30 days, each { gp, share, tone }
// portfolioItem(): { accountId, key, name, slot, image, qty, locations, counts, price, lessCopy: { units, at, names }|null: how many that were sold
//   were taken off an older copy of storage, of when that is and of which containers, the fields of an item, its advice with reasons and missing,
//   needs: [{ activityId, name, slayer, how, wanted }], saved: [name of a RuneLite setup],
//   sale: of saleOf(), of one sold now, with gain: { gp, share }, what it brings after tax against the average paid, null where that is not known,
//   history: of positionOf(), or of the rows put aside alone, each row with
//     state: how sure Bank is of it, one of STATES (states.js),
//     repeats: 'out' where it looks like one the player left out and is left out with it, so that it counts nothing though `counted` says what is
//       stored, 'asked' where it counts and may be that one, else null,
//     without: for one that may be there twice, what the figures were if it did not count: paid for what is there, or earned by selling. null where
//       there is no such sum, and for all but the newest 20 of them.
//     wordId: the id of the record the player named a market for, by which that is taken back, null where they did not. One of My Trades has none
//       here, since it is said of the whole trade.
//     A row that is put aside counts in no figure, so nothing is asked of it: `repeats` and `without` are null.
//   chart: { itemId, lookback } }

import { dayWords } from '../format.js';
import { midPrice } from '../prices.js';
import { tradeFigures } from '../trading/ledger.js';
import { adviseOn } from './advice.js';
import { historyOf, positionOf } from './cost.js';
import { dayOf, daysBetween } from './days.js';
import { blindFamily, isSpent } from './scope.js';
import { stateOf } from './states.js';
import { isFollowed } from './stock.js';
import { changeOf, lookbackFor, moveOf, saleOf } from './trend.js';
import { useOf, watchOf, watchedFrom } from './use.js';

// Who sees more than the one before.
export const ACCESS = Object.freeze(['ironman', 'free', 'premium']);

const LOOKS = 5;
// For how many records of an item that may be there twice it is worked out what the figures were without them.
const WITHOUT_ROWS = 20;
// How many purchases and sales the page is given, the newest of them.
const DEALINGS = 200;
// The assessments that ask for a look, in the order they are shown.
const TO_LOOK_AT = ['sell', 'review'];

const compare = (a, b) => (a < b ? -1 : Number(a > b));
const byValue = (a, b) => b.value - a.value || compare(a.key, b.key);
const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);
const isKnown = (value) => value !== null;

// What the player said of an item, out of the marks under each id of its family; null where that is nothing.
export function joinMarks(marks) {
  if (marks.length === 0) return null;
  return { keep: marks.some(({ keep }) => keep), cost: marks.map(({ cost }) => cost).find(isKnown) ?? null };
}

// needed: of neededAt() (needs.js), by the id that is picked. places: those it was asked for, in their order. keyOf(id): the key of its
// family, or null. → Map(family key → the same by family), each place once: 'worn' where one of the ids is worn there.
export function needsByFamily(needed, places, keyOf) {
  const families = new Map();
  for (const [id, needs] of needed) {
    const key = keyOf(id);
    if (key === null) continue;
    const byPlace = families.get(key) ?? new Map();
    families.set(key, byPlace);
    for (const need of needs) if (byPlace.get(need.activityId)?.how !== 'worn') byPlace.set(need.activityId, need);
  }
  return new Map([...families].map(([key, byPlace]) => [key, places.map(({ activityId }) => byPlace.get(activityId)).filter((need) => need !== undefined)]));
}

// --- how sure Bank is of a record ----------------------------------------------------------------

// What is known of the offers of the book beside what is stored of them. Whoever has none of it leaves it out.
const doubtsOf = ({ repeats = new Map(), twins = new Map(), chosen = new Map() }) => ({ repeats, twins, chosen });
const NO_DOUBTS = doubtsOf({});

const uncounted = (offer) => ({ ...offer, counted: 'no' });
// The offers as they count: one that is left out by itself counts as if the player had said so.
const asTheyCount = (offers, { repeats }) => offers.map((offer) => (repeats.get(offer.id)?.isOut === true ? uncounted(offer) : offer));

const byId = (offers) => new Map(offers.map((offer) => [offer.id, offer]));

// Whether all of an offer stands in what the player wrote down, so that it counts nothing beside that.
const isWritten = ({ same, counts }) => same !== null && counts === 0;

// Whether one of two offers that may be one counts too much, if they are. It does where the second counts, or would leave what the player wrote
// down to the first, which then counts no more beside that. It does not where the player wrote down both, where they count the first beside what
// they wrote down, or where the first is of another market (undefined, or a row that counts nothing): there is nothing to ask then, and "Leave
// out" would change no figure.
const countsTwice = (row, first) => !isWritten(row) || (first !== undefined && first.counts > 0 && first.counted === 'auto');

// A row of the history with its state, whether it repeats one that was left out, and the answer of the player as it is stored. offers: by id, as they
// are stored. rows: the rows of the offers beside it, by id.
// What is left out by itself is never put down to the player, also where they named its market: they did not say that it is to be left out.
function judged(row, { offers, rows }, { repeats, twins, chosen }) {
  const { id, kind } = row;
  if (kind !== 'offer') return { ...row, state: stateOf(row), repeats: null };
  const offer = offers.get(id);
  const stored = { ...row, counted: offer.counted };
  const repeat = isWritten(row) ? null : repeats.get(id) ?? null;
  const isOut = repeat?.isOut === true;
  const isTwin = twins.has(id) && countsTwice(row, rows.get(twins.get(id)));
  const hasWord = chosen.has(id) && !isOut;
  return { ...stored, state: stateOf(stored, { offer, repeat, isTwin, hasWord }), repeats: repeat === null ? null : isOut ? 'out' : 'asked' };
}

const offersOf = (history) => history.filter(({ kind }) => kind === 'offer');

// What the player paid for what is there, or earned by selling, if that one did not count. records: what positionOf() was given.
function figureWithout(records, { id, side }) {
  const { cost, realized } = positionOf({ ...records, offers: records.offers.map((offer) => (offer.id === id ? uncounted(offer) : offer)) });
  const gp = side === 'buy' ? cost : realized;
  return gp !== null && gp > 0 ? gp : null;
}

// The history of an item as its page shows it. position, records, aside: of describe().
function historyWith(given, { position, records, aside }) {
  const doubts = doubtsOf(given);
  const history = position?.history ?? historyOf(aside);
  const known = { offers: byId([...(given.book?.offers ?? []), ...aside.flatMap(({ offer }) => offer ?? [])]), rows: byId(offersOf(history)) };
  let sums = WITHOUT_ROWS;
  return history.map((each) => {
    const row = { ...each, wordId: doubts.chosen.get(each.id) ?? null };
    if (position === null || row.market !== 'main') return { ...judged(row, known, { ...NO_DOUBTS, chosen: doubts.chosen }), without: null };
    const told = judged(row, known, doubts);
    // What may be another record, or one that was left out, is asked about as that alone.
    const isTwin = told.state === 'twice' && !told.near && told.repeats === null;
    if (isTwin) sums -= 1;
    return { ...told, without: isTwin && sums >= 0 ? figureWithout(records, row) : null };
  });
}

// The offers of a book of one market, each with how sure Bank is of it: the same as on the page of its item. access, index, book, trades and the
// three of repeats, twins and chosen: as for portfolioView(), the book here never null. → Map(id of an offer → one of STATES)
export function marksOf({ access, index, book, trades, ...more }) {
  const doubts = doubtsOf(more);
  // What is no gear any more, or not known to be any, is only itself.
  const keyOf = ({ itemId }) => index.familyOf(itemId)?.key ?? itemId;
  const [entries, traded] = [Map.groupBy(book.entries, keyOf), Map.groupBy(access === 'premium' ? trades ?? [] : [], keyOf)];
  const stored = byId(book.offers);
  return new Map([...Map.groupBy(asTheyCount(book.offers, doubts), keyOf)].flatMap(([key, offers]) => {
    const { history } = positionOf({ entries: entries.get(key) ?? [], offers, trades: traded.get(key) ?? [], owned: 0, bankAt: null, heldSince: null });
    const known = { offers: stored, rows: byId(offersOf(history)) };
    return offersOf(history).map((row) => [row.id, judged(row, known, doubts).state]);
  }));
}

// --- by family ----------------------------------------------------------------------------------

// Whether a trade still accounts for a copy: one that is to be sold, or one that was kept when it was finished.
const isHeldBy = (trade) => {
  const { held, kept } = tradeFigures(trade);
  return held + kept > 0;
};

// When a container was last read, by the Bank view, or null where that is not known.
export const readAt = (bank, name) => bank?.sources.find(({ section }) => section === name)?.at ?? null;

// Everything that is told by item id, by the family the id is of. Records of what is no gear any more go under null.
function sortOut(given) {
  const { access, bank, index, use, book, trades, setups, aside } = given;
  const keyOf = (id) => index.familyOf(id)?.key ?? null;
  const byFamily = (list, idOf) => Map.groupBy(list, (each) => keyOf(idOf(each)));
  const itemOf = ({ itemId }) => itemId;

  const found = {
    bankAt: readAt(bank, 'bank'), wornAt: readAt(bank, 'equipment'), noted: byFamily(Object.keys(use?.items ?? {}).map(Number), (id) => id),
    marks: new Map(), entries: new Map(), offers: new Map(), trades: new Map(), aside: new Map(), hidden: new Set(), saved: null,
  };
  if (access === 'ironman') return found;

  // A trade that is only planned bought nothing.
  const traded = byFamily((trades ?? []).filter(({ buys }) => buys.length > 0), itemOf);
  Object.assign(found, {
    marks: byFamily(Object.entries(book?.marks ?? {}), ([id]) => Number(id)), entries: byFamily(book?.entries ?? [], itemOf), offers: byFamily(asTheyCount(book?.offers ?? [], doubtsOf(given)), itemOf),
    aside: byFamily(aside.filter(({ kind }) => kind !== 'trade' || access === 'premium'), itemOf),
  });
  // One of which all was sold says nothing of what is there now.
  if (access !== 'premium') return { ...found, hidden: new Set([...traded].filter(([, list]) => list.some(isHeldBy)).map(([key]) => key)) };

  const saved = setups === null ? null : Map.groupBy(
    setups.flatMap(({ name, ids }) => [...new Set(ids.map(keyOf))].map((key) => ({ key, name }))),
    ({ key }) => key,
  );
  return { ...found, trades: traded, saved };
}

// What was bought and sold and is no gear, each item by itself: it is on no list of what the account has. → [{ key: null, itemId, name, image, position, aside }]
function othersOf(given, found) {
  if (given.access === 'ironman') return [];
  const itemOf = ({ itemId }) => itemId;
  const [entries, offers, trades, aside] = [found.entries, found.offers, found.trades, found.aside].map((records) => Map.groupBy(records.get(null) ?? [], itemOf));
  const ids = new Set([entries, offers, trades, aside].flatMap((records) => [...records.keys()]));
  return [...ids].map((itemId) => {
    const records = { entries: entries.get(itemId) ?? [], offers: offers.get(itemId) ?? [], trades: trades.get(itemId) ?? [], aside: aside.get(itemId) ?? [] };
    const canCount = given.noPrices === null && given.book !== null;
    const position = canCount ? positionOf({ ...records, owned: 0, bankAt: null, heldSince: null }) : null;
    return { key: null, itemId, name: given.mapping?.[itemId]?.name ?? `Item ${itemId}`, image: given.mapping?.[itemId]?.icon ?? null, position, aside: records.aside };
  });
}

const recordedKeys = ({ entries, offers, trades, aside }) => new Set([entries, offers, trades, aside].flatMap((records) => [...records.keys()]).filter(isKnown));

// A family of which there is no copy, in the form the Bank view gives one that there is.
function goneFamily({ index, latest }, key) {
  const { name, slot, rows, best } = index.families.get(key);
  const priceId = [best, ...rows].map(({ id }) => id).find((id) => midPrice(latest?.[id]) !== null) ?? null;
  return { key, name, slot, image: best.image ?? null, qty: 0, ownedIds: [], locations: [], counts: {}, priceId, price: midPrice(latest?.[priceId]) };
}

// --- one item -----------------------------------------------------------------------------------

// That gear was not seen in use says nothing where GearScape could not have seen it, however long it watched. So for such gear
// it is not known, and `lacks` says for what reason: 'spent', or that of blindFamily().
function judgeable(use, { spent, blind }) {
  if (!spent && blind === null) return use;
  return ['idle', 'unknown'].includes(use.state) ? { ...use, state: 'unknown', lacks: spent ? 'spent' : blind } : use;
}

// The id the item is traded by: a charged weapon is sold as the uncharged one. null for what cannot be traded.
const tradedId = ({ ownedIds, priceId }, family, mapping) =>
  [priceId, ...ownedIds, family?.best.id, ...(family?.rows ?? []).map(({ id }) => id)].find((id) => Number.isInteger(id) && Object.hasOwn(mapping ?? {}, id)) ?? priceId;

const costOf = ({ known, missing, unaccounted, onTheWay, cost, average, realized, soldUnknown, sources }, { complete, inTrades }) => ({
  known,
  missing,
  // Copies can lie in what was not read.
  unaccounted: complete ? unaccounted : null,
  onTheWay,
  total: cost,
  average,
  realized,
  soldUnknown,
  sources,
  inTrades,
});

// What one sold now brings, beside what one cost. average: of positionOf(), or null.
function saleBeside(sale, average) {
  if (sale === null) return null;
  const change = changeOf(average, sale.net);
  return { ...sale, gain: change === null ? null : { gp: Math.round(change.gp), share: change.share } };
}

// owned: a family of the Bank view, or of goneFamily(). → what the list and the page of the item show of it, and beside
// that: isWorn, blind, seen: its use before judgeable(), position: of cost.js, records: what that was worked out from.
function describe(given, found, owned) {
  const { access, today, now, settings, bank, index, mapping, latest } = given;
  const { key, qty, price, priceId } = owned;
  const family = index.families.get(key);
  const rows = family?.rows ?? [];
  const [spent, blind] = [rows.some(isSpent), blindFamily(rows, given)];
  const value = price === null ? null : price * qty;
  const isWorn = owned.locations.includes('equipment');
  const seen = given.use === null ? null : useOf(given.use, found.noted.get(key) ?? [], {
    today, idleDays: settings.idleDays, watching: settings.watch, wornOn: isWorn ? dayOf(found.wornAt) : null,
  });
  const tradeId = tradedId(owned, family, mapping);

  const item = {
    ...owned, tradeId, itemId: tradeId ?? owned.ownedIds[0] ?? family.best.id, value, high: value === null ? null : value >= settings.minValue,
    isWorn, spent, blind, seen, use: seen === null ? null : judgeable(seen, { spent, blind }),
    mark: null, aside: found.aside.get(key) ?? [], records: null, position: null, cost: null, bought: null, month: null, advice: null, needs: null, saved: null, sale: null,
  };
  if (access === 'ironman') return item;

  item.mark = joinMarks((found.marks.get(key) ?? []).map(([, mark]) => mark));
  // Nothing below can be known without prices, or would add up records of two markets.
  if (given.noPrices !== null) return item;
  const trades = found.trades.get(key) ?? [];
  if (given.book !== null) {
    item.records = {
      entries: found.entries.get(key) ?? [], offers: found.offers.get(key) ?? [], trades, owned: qty, bankAt: found.bankAt, heldSince: seen?.first ?? null,
      isFollowed: isFollowed(given.book, rows.map(({ id }) => id)), aside: item.aside,
    };
    const position = positionOf(item.records);
    item.position = position;
    item.cost = costOf(position, { complete: bank.complete, inTrades: found.hidden.has(key) });
    item.bought = position.cost === null || price === null ? null : changeOf(position.cost, price * position.known);
  }
  if (access !== 'premium') return item;

  item.month = moveOf(given.past?.[priceId], latest?.[priceId]);
  item.needs = given.needs === null ? null : given.needs.get(key) ?? [];
  item.saved = found.saved === null ? null : [...new Set((found.saved.get(key) ?? []).map(({ name }) => name))];
  item.sale = saleBeside(saleOf(latest?.[priceId], { itemId: priceId, now }), item.position?.average ?? null);
  if (seen === null) return item;
  const lastBought = item.position?.lastBought ?? null;
  item.advice = adviseOn({
    price, qty, spent, blind, mark: item.mark, use: seen,
    boughtDaysAgo: lastBought === null ? null : daysBetween(lastBought, today),
    inTrade: given.trades === null ? null : isForSale(given, found, key),
    isRecorded: given.book !== null, needs: item.needs, isRenewing: given.states.needs === 'renewing', unchecked: given.unchecked, saved: item.saved, sale: item.sale,
    bankAgeMs: ageOf(given, found), bought: item.bought, month: item.month, today,
  }, settings);
  return item;
}

// Whether an offer to sell it stands in the Grand Exchange: by the slots as they were last seen, or by the book where nobody looked yet.
const isForSale = ({ slots, index }, { offers }, key) => (slots === null
  ? (offers.get(key) ?? []).filter(({ inSlot }) => inSlot)
  : slots.filter(({ itemId }) => itemId !== null && index.familyOf(itemId)?.key === key)).some(({ side, state }) => side === 'sell' && state === 'running');

const ageOf = ({ now }, { bankAt }) => (bankAt === null ? null : now - bankAt);

const listed = ({ itemId, value, high, use, mark, cost, bought, month, advice }) => ({
  itemId, value, high, use, mark, cost, bought, month,
  advice: advice === null ? null : { state: advice.state, about: advice.about, line: advice.line },
});

// --- all of them --------------------------------------------------------------------------------

const familiesOf = ({ bank }) => bank.slots.flatMap(({ items }) => items);

// How many valuable items were not seen in use, null where it is too early to tell. What came lately does not hold the
// count up; too few fights do, as they are those of the account.
function countIdle(high, watch) {
  if (watch?.state !== 'ready' || high.some(({ use }) => ['fights', 'spread'].includes(use.lacks))) return null;
  return high.filter(({ use }) => use.state === 'idle').length;
}

function totalsOf(given, found, watch, { owned, gone, others }) {
  const { access, bank, latest, book, trades, noPrices } = given;
  const totals = {
    value: bank.totalValue, paid: null, paidItems: null, worth: null, change: null, realized: null, unknownSold: null, worn: null, idle: null, missing: null, high: null,
  };
  // Without the item data nothing is known to be gear.
  if (bank.dataAt === null) return totals;

  if (found.wornAt !== null) totals.worn = owned.filter(({ isWorn }) => isWorn).length;
  if (noPrices !== null) return totals;
  const high = owned.filter((item) => item.high);
  // Without the bank or the prices there is more than what would be counted.
  const canCount = latest !== null && found.bankAt !== null;
  if (canCount) Object.assign(totals, { high: high.length, idle: countIdle(high, watch) });
  if (access === 'ironman' || book === null) return totals;

  // What was paid, what it is worth and the change are read together, so they are of the same items.
  const paid = owned.filter(({ position, price }) => position.cost !== null && (latest === null || price !== null));
  totals.paidItems = paid.length;
  if (paid.length > 0) {
    totals.paid = sum(paid.map(({ position }) => position.cost));
    totals.worth = latest === null ? null : sum(paid.map(({ position, price }) => position.known * price));
    totals.change = changeOf(totals.paid, totals.worth);
  }
  const positions = [...owned, ...gone, ...others].map(({ position }) => position);
  const earned = positions.map(({ realized }) => realized).filter(isKnown);
  // My Trades counts with premium, so without its file the sum is not known there.
  if (access === 'free' || trades !== null) {
    if (earned.length > 0) totals.realized = sum(earned);
    totals.unknownSold = sum(positions.map(({ soldUnknown }) => soldUnknown));
  }
  if (canCount && trades !== null) {
    totals.missing = high.filter(({ cost, mark }) => cost.known === 0 && !cost.inTrades && (mark?.cost ?? null) === null).length;
  }
  return totals;
}

// The newest first. What only has a day stands before what was seen on it, and what has none is last.
const newestFirst = (a, b) => Number(a.day === null) - Number(b.day === null) || compare(b.day, a.day) || (b.at ?? Infinity) - (a.at ?? Infinity);

// items: [{ key, itemId, name, image, position, aside }], each with records of its own. → as at the head of this file
function dealingsOf(given, items) {
  const { access, bank, book } = given;
  if (access === 'ironman' || book === null || bank.dataAt === null) return null;
  const doubts = doubtsOf(given);
  const stored = byId([...book.offers, ...given.aside.flatMap(({ offer }) => offer ?? [])]);
  const rows = items.flatMap(({ key, itemId, name, image, position, aside }) => {
    const history = position?.history ?? historyOf(aside);
    const known = { offers: stored, rows: byId(offersOf(history)) };
    return history.map((row) => {
      const offer = row.kind === 'offer' ? stored.get(row.id) : null;
      const { state } = judged(row, known, row.market === 'main' ? doubts : { ...NO_DOUBTS, chosen: doubts.chosen });
      return {
        ...dealing(row), key, itemId: key === null ? itemId : row.itemId, name, image, state,
        open: offer?.state === 'running' && offer.inSlot ? offer.total : null, isOut: (offer ?? row).counted === 'no', counts: row.counts,
      };
    });
  }).filter(({ counts, market, isOut, key }) => counts > 0 || market !== 'main' || (isOut && key === null));
  return { rows: rows.sort(newestFirst).slice(0, DEALINGS).map(({ counts: _counts, ...row }) => row), count: rows.length };
}
const dealing = ({ id, kind, side, quantity, price, total, tax, day, at, earned, earnedOn, market }) =>
  ({ id, kind, side, quantity, price, total, tax, day, at, earned, earnedOn, market });

function lastSeen(use) {
  const { lastWorn, lastFight, watchedDays } = use;
  if (lastWorn === null && lastFight === null) return `Not seen in use on any of the ${watchedDays} days PvMCore watched since ${dayWords(watchedFrom(use))}.`;
  const wasWorn = lastFight === null || (lastWorn !== null && lastFight <= lastWorn);
  return `Last seen ${wasWorn ? 'worn' : 'with you in a fight'} on ${dayWords(wasWorn ? lastWorn : lastFight)}.`;
}

function looksOf({ access, states, book, noPrices }, owned) {
  // Without the marks any of it may be what the player keeps.
  if (access === 'ironman' || book === null || noPrices !== null) return [];
  if (access === 'free') {
    return owned.filter(({ high, use, mark }) => high && use?.state === 'idle' && !mark?.keep).sort(byValue)
      .slice(0, LOOKS).map(({ key, use }) => ({ key, why: lastSeen(use) }));
  }
  // Until it is known which bosses need what, all of it would be up for a look; and after a sale those from before are
  // no ground to advise the next one by.
  if (states.needs !== 'ready') return [];
  const rankOf = ({ advice }) => TO_LOOK_AT.indexOf(advice?.state);
  return owned.filter((item) => rankOf(item) !== -1).sort((a, b) => rankOf(a) - rankOf(b) || byValue(a, b))
    .slice(0, LOOKS).map(({ key, advice }) => ({ key, why: advice.line }));
}

// Whether an item with records and without a copy is no longer there. One that was only bought, and just now, is not there
// yet. While a container is unread a copy may lie in it, unless the records say that all were sold.
function isPast(item, { complete }) {
  const { position, aside } = item;
  if (!hasOwnRecords(item)) return isPastAside(aside, complete);
  const { realized, soldUnknown, onTheWay, unaccounted } = position;
  const isComing = onTheWay > 0 && unaccounted === 0 && realized === null && soldUnknown === 0;
  return !isComing && (complete || unaccounted === 0);
}

const hasOwnRecords = ({ position }) => position?.history.some(({ market }) => market === 'main') === true;

// The same where no record counts, by how many were bought and sold.
function isPastAside(rows, complete) {
  const unitsOf = (asked) => sum(rows.filter(({ side }) => side === asked).map(({ quantity }) => quantity));
  const isComing = unitsOf('sell') === 0 && rows.some(({ isOnTheWay }) => isOnTheWay);
  return !isComing && (complete || unitsOf('sell') >= unitsOf('buy'));
}

// → the PortfolioView, whose fields stand at the head of this file.
export function portfolioView(given) {
  const { accountId, access, today, settings, bank, use, states, unread, noPrices, marketView } = given;
  const found = sortOut(given);
  const families = familiesOf(given);
  const held = new Set(families.map(({ key }) => key));
  const owned = families.map((family) => describe(given, found, family));
  const gone = [...recordedKeys(found)].filter((key) => !held.has(key)).map((key) => describe(given, found, goneFamily(given, key)));
  const others = othersOf(given, found);
  const watch = use === null ? null : watchOf(use, { today, idleDays: settings.idleDays, watching: settings.watch });

  return {
    accountId,
    today,
    bank,
    noPrices,
    marketView,
    ironman: access === 'ironman',
    premium: access === 'premium',
    settings,
    watch: watch === null ? null : { ...watch, leftOut: given.leftOut, otherSave: given.otherSave, keptOut: given.keptOut },
    hasWorn: found.wornAt !== null,
    items: Object.fromEntries(owned.map((item) => [item.key, listed(item)])),
    totals: totalsOf(given, found, watch, { owned, gone, others }),
    dealings: dealingsOf(given, [...owned, ...gone, ...others]),
    look: looksOf(given, owned),
    past: gone.filter((item) => (item.position !== null || item.aside.length > 0) && isPast(item, bank)).sort((a, b) => compare(a.key, b.key))
      .map((item) => {
        const { key, itemId, name, image, position } = item;
        return { key, itemId, name, image, realized: position?.realized ?? null, soldUnknown: position?.soldUnknown ?? 0, isAside: !hasOwnRecords(item) };
      }),
    month: access === 'premium' ? states.month : 'off',
    needs: access === 'premium' ? states.needs : 'off',
    unread,
  };
}

// The first purchase that is known, else the first day the item was seen, else null. The prices are those of the main game, so a
// purchase in another market says nothing.
const sinceWhen = ({ position, seen }) =>
  position?.firstBought ?? position?.history.findLast(({ side, day, market }) => side === 'buy' && day !== null && market === 'main')?.day ?? seen?.first ?? null;

// key: of a family that the account has, or has records of; null for any other. → what its page shows of it: see the head of this file.
export function portfolioItem(given, key) {
  const found = sortOut(given);
  const owned = familiesOf(given).find((family) => family.key === key) ?? (recordedKeys(found).has(key) ? goneFamily(given, key) : null);
  if (owned === null) return null;
  const item = describe(given, found, owned);
  const { name, slot, image, qty, locations, counts, price, advice, needs, saved, sale, tradeId } = item;
  return {
    accountId: given.accountId, key, name, slot, image, qty, locations, counts, price, lessCopy: owned.lessCopy ?? null, ...listed(item), advice, needs, saved, sale,
    history: historyWith(given, item),
    chart: given.access === 'premium' && tradeId !== null && given.noPrices === null ? { itemId: tradeId, lookback: lookbackFor(sinceWhen(item), given.today) } : null,
  };
}

// → the gear the account has, as worthTelling() of alerts.js asks for it. It reads nothing of the needs.
export function portfolioNews(given) {
  const found = sortOut(given);
  return familiesOf(given).map((family) => describe(given, found, family)).map(({ key, name, qty, value, seen, month, blind, spent, mark }) => ({
    key, name, value, use: seen, month, monthGp: month === null ? null : month.gp * qty, blind, spent, keep: given.book === null ? null : mark?.keep === true,
  }));
}
