// The trades of an account as the Grand Exchange shows them. PvMCore reads the slots from RuneLite and writes every offer into the
// book of the account (portfolio/book.js); what comes of those offers, item by item, is worked out here. Nobody writes a trade
// down, and nothing of this is stored: the same book always gives the same trades, however often it is read.
//
// What an item cost and what selling it earned is not settled here but by positionOf() (portfolio/cost.js), which Bank goes by as
// well: weighted average cost, and the tax as it was when the sale was seen. What the player wrote down by hand in an earlier
// version is still in the history. Where PvMCore saw the same purchase or sale, what it saw is shown and the other is not. What such
// a trade earned stays what it was: it has an account of its own (settledBy()), in Bank as here.
//
// Pure, and of the main game alone: whoever calls sorts the records first (portfolio/byMarket.js).

import { netSell } from '../ge.js';
import { DAYS_AFTER, DAYS_BEFORE, DAYS_BEFORE_UNSEEN, NEAR_PRICE, apart, positionOf } from '../portfolio/cost.js';
import { dayOf, timeOfDay } from '../portfolio/days.js';
import { ownedCounts } from '../items/owned.js';
import { isTaxExempt } from './exempt.js';
import { breakEvenPrice, shareOf, tradeFigures } from './ledger.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const LIMIT_WINDOW_MS = 4 * HOUR_MS;
// A purchase could be written down before the first of it was there.
const WRITTEN_EARLY_MS = HOUR_MS;
// What was bought longer ago and still lies there is something the player keeps, and no trade that is under way.
const UNDER_WAY_MS = 7 * DAY_MS;
// For how long a trade that is over is still shown among those under way, with what it earned.
const JUST_OVER_MS = DAY_MS;

const sum = (list, amount) => list.reduce((total, each) => total + amount(each), 0);
const timeOf = ({ at, day }) => at ?? (day === null ? 0 : timeOfDay(day, 'noon'));

// --- what was written down by hand -----------------------------------------------------------------

const fillsOf = (trade) => [['buy', trade.buys], ['sell', trade.sells]].flatMap(([side, fills]) => fills.map((fill) => ({ ...fill, side, itemId: trade.itemId, tax: fill.tax ?? 0, trade })));

// From when to when an offer, or a purchase typed in Bank, can have been written down in My Trades too, and at which prices. What was
// written down there has its time. So where PvMCore saw an offer begin, it is not what was written down long before that, but the next one.
const seenOffer = (offer) => ({
  record: offer, units: offer.done, total: offer.spent, prices: [offer.spent / offer.done, offer.listed],
  from: offer.at - (offer.begun ? WRITTEN_EARLY_MS : DAYS_BEFORE_UNSEEN * DAY_MS), to: offer.lastAt + DAYS_AFTER * DAY_MS,
});
function typedEntry(entry) {
  const time = entry.day === null ? entry.recordedAt : timeOfDay(entry.day, 'noon');
  return { record: entry, units: entry.quantity, total: entry.price * entry.quantity, prices: [entry.price], from: time - DAYS_BEFORE * DAY_MS, to: time + DAYS_AFTER * DAY_MS };
}

// What the sales of one trade come to by its own purchases alone (tradeFigures()), put down to the records those units count in, so that
// they are not worked out again with whatever else was bought of the item. What is left of the trade are its newest purchases, at the
// average of the trade. partsOf(fill) → [{ id: of the record, units, gp: paid for them there }]. add(id, units, gp), as `settled` of positionOf()
function settledBy(trade, partsOf, add) {
  const { sold, held, kept, spent, heldCost, keptCost, sales } = tradeFigures(trade);
  if (sold === 0) return;
  const bought = trade.buys.toSorted((a, b) => b.at - a.at || b.seq - a.seq).flatMap(partsOf);
  let units = held + kept;
  // At what was really paid, where that was seen and is not what was written down.
  let gp = shareOf(heldCost + keptCost, sum(bought, (part) => part.gp), spent);
  for (const part of bought) {
    const left = Math.min(part.units, units);
    const cost = left === 0 ? 0 : shareOf(gp, left, units);
    add(part.id, part.units - left, part.gp - cost);
    units -= left;
    gp -= cost;
  }
  for (const { id, quantity, profit } of sales) {
    let [rest, earned] = [quantity, profit];
    for (const part of partsOf(trade.sells.find((fill) => fill.id === id))) {
      const share = shareOf(earned, part.units, rest);
      add(part.id, part.units, share);
      rest -= part.units;
      earned -= share;
    }
  }
}

// written: the purchases and sales of the trades that stand nowhere else, as entries for positionOf(). Those nobody else saw count whole,
// and of the others what is left of them. Every unit of another record stands for one written down at most. settled: see settledBy().
function writtenOnly(trades, { offers, entries }) {
  const fills = trades.flatMap(fillsOf);
  const others = [...offers.map(seenOffer), ...entries.map(typedEntry)];
  const pairs = fills.flatMap((fill) => others
    .filter(({ record, from, to }) => record.side === fill.side && record.itemId === fill.itemId && record.counted !== 'no' && fill.at >= from && fill.at <= to)
    .map((other) => ({ fill, other, price: Math.min(...other.prices.map((price) => apart(price, fill.price))), time: Math.abs((other.record.at ?? other.from) - fill.at) }))
    .filter(({ price }) => price <= NEAR_PRICE));
  const [left, free] = [new Map(fills.map((fill) => [fill, fill.quantity])), new Map(others.map((other) => [other, other.units]))];
  const parts = new Map(fills.map((fill) => [fill.id, []]));
  for (const { fill, other } of pairs.sort((a, b) => a.price - b.price || a.time - b.time)) {
    const units = Math.min(left.get(fill), free.get(other));
    if (units === 0) continue;
    left.set(fill, left.get(fill) - units);
    free.set(other, free.get(other) - units);
    parts.get(fill.id).push({ id: other.record.id, units, gp: shareOf(other.total, units, other.units) });
  }
  for (const [fill, units] of left) if (units > 0) parts.get(fill.id).push({ id: fill.id, units, gp: fill.price * units });
  const settled = new Map();
  const add = (id, units, gp) => {
    const before = settled.get(id) ?? { units: 0, gp: 0 };
    settled.set(id, { units: before.units + units, gp: before.gp + gp });
  };
  for (const trade of trades) settledBy(trade, ({ id }) => parts.get(id), add);
  const written = fills.filter((fill) => left.get(fill) > 0).map((fill) => {
    const { id, side, itemId, at, price, trade } = fill;
    const quantity = left.get(fill);
    const tax = shareOf(fill.tax, quantity, fill.quantity);
    return { id, side, itemId, quantity, price, tax, at, day: dayOf(at), recordedAt: at, ofOwned: 0, ownedThen: 0, counted: 'yes', trade };
  });
  return { written, settled };
}

// --- how many there are ---------------------------------------------------------------------------

// How many of an item lie in the containers of an account. sections: of the account, with what its offers say of them
// (settledSections() in portfolio/stock.js). keyOf(id) → the key of its family for gear, which is one item in whatever state it is, null
// for what is none. A bank note has the number after that of its item as a rule. Where that is another item there are too many here,
// never too few. → (itemId) → how many
export function countsOf(sections, keyOf) {
  const counts = ownedCounts({ sections });
  const byFamily = new Map();
  for (const [id, quantity] of counts) {
    const key = keyOf(id);
    if (key !== null) byFamily.set(key, (byFamily.get(key) ?? 0) + quantity);
  }
  return (itemId) => {
    const key = keyOf(itemId);
    const own = key === null ? counts.get(itemId) ?? 0 : byFamily.get(key) ?? 0;
    return own + (keyOf(itemId + 1) === null ? counts.get(itemId + 1) ?? 0 : 0);
  };
}

// How many there can be of those that were bought: no more than what the containers and the slots show. That holds only once the
// bank was opened after the last purchase or sale; until then nobody can say that something is gone, and all of it is taken to be there.
function mostThere(itemId, { offers, written, slots }, { countOf, bankAt }) {
  const times = [...offers.map(({ closedAt, lastAt }) => closedAt ?? lastAt), ...written.map(({ at }) => at)];
  if (countOf === null || bankAt === null || times.some((time) => time >= bankAt)) return Infinity;
  const toCollect = sum(offers, ({ side, inSlot, done }) => (side === 'buy' && inSlot ? done : 0));
  const forSale = sum(slots, ({ side, total, done }) => (side === 'sell' ? total - done : 0));
  return countOf(itemId) + toCollect + forSale;
}

// --- one item -------------------------------------------------------------------------------------

// What stands in the slots for one side of an item, null for nothing. price: asked for in the one that still runs.
function standing(slots, wanted) {
  const own = slots.filter(({ side }) => side === wanted);
  if (own.length === 0) return null;
  const running = own.filter(({ state }) => state === 'running');
  return { done: sum(own, ({ done }) => done), total: sum(own, ({ total }) => total), price: (running.at(-1) ?? own.at(-1)).listed, isRunning: running.length > 0 };
}

// The last round of an item: from the purchase before which there were none, up to now. rows: the oldest first. → null without a purchase or sale.
function lastRound(rows) {
  let [round, held] = [null, 0];
  for (const row of rows) {
    const isBuy = row.side === 'buy';
    if (round === null || (isBuy && held === 0)) round = { since: timeOf(row), bought: 0, sold: 0, earned: null, soldUnknown: 0 };
    held = isBuy ? held + row.counts : Math.max(0, held - row.counts);
    round[isBuy ? 'bought' : 'sold'] += row.counts;
    if (isBuy) continue;
    if (row.earned !== null) round.earned = (round.earned ?? 0) + row.earned;
    round.soldUnknown += row.counts - row.earnedOn;
  }
  return round;
}

// Those of a history that are shown: every offer that was seen and what was written down beside them. A purchase typed in Bank that
// is an offer as well is there once, as the offer.
function shownRows(history, written) {
  const isSeenToo = new Set(history.filter(({ kind, same }) => kind === 'offer' && same === 'typed').map(({ side }) => side));
  return history.filter(({ kind, id, side }) => kind === 'offer' || written.has(id) || !isSeenToo.has(side));
}

function sourceOf({ kind, id }, written) {
  if (kind === 'offer') return 'seen';
  return written.has(id) ? 'written' : 'bank';
}

function dealOf(itemId, { entries, offers, written, slots }, given) {
  const { infoOf, sellOf, twins, chosen, settled } = given;
  const byId = new Map(written.map((entry) => [entry.id, entry]));
  const info = infoOf(itemId) ?? written.map(({ trade }) => trade).find(({ name }) => name !== '') ?? { name: `Item ${itemId}`, icon: null };
  const about = { itemId, name: info.name, icon: info.icon ?? null };
  const counted = offers.filter((offer) => offer.counted !== 'no');
  const { known, cost, average, unaccounted, realized, soldUnknown, history } = positionOf({
    entries: [...entries, ...written], offers, trades: [], owned: mostThere(itemId, { offers: counted, written, slots }, given), bankAt: null, heldSince: null, isFollowed: true, settled,
  });
  const counts = history.filter((row) => row.counts > 0).toReversed();
  const [buys, sells] = ['buy', 'sell'].map((side) => counts.filter((row) => row.side === side));
  const gpOf = (row) => shareOf(row.total, row.counts, row.quantity);
  const taxOf = (row) => shareOf(row.tax, row.counts, row.quantity);
  const now = known > 0 ? sellOf(itemId) : null;
  const exempt = isTaxExempt(itemId);
  const seen = new Map(offers.map((offer) => [offer.id, offer]));
  const deal = {
    ...about,
    bought: sum(buys, (row) => row.counts), spent: sum(buys, gpOf),
    sold: sum(sells, (row) => row.counts), received: sum(sells, (row) => gpOf(row) - taxOf(row)), tax: sum(sells, taxOf),
    held: known, cost: cost ?? 0, average, gone: unaccounted, realized, soldUnknown,
    breakEven: known > 0 ? breakEvenPrice(Math.ceil(average), { exempt }) : null,
    now, paper: now === null ? null : known * netSell(now.sell, { exempt }) - cost,
    buying: standing(slots, 'buy'), selling: standing(slots, 'sell'),
    boughtAt: buys.length === 0 ? null : Math.max(...buys.map((row) => seen.get(row.id)?.lastAt ?? timeOf(row))),
    lastAt: counts.length === 0 ? null : Math.max(...counts.map((row) => seen.get(row.id)?.lastAt ?? timeOf(row))),
    round: lastRound(counts),
    earnings: sells.filter(({ earned }) => earned !== null).map((row) => ({ at: timeOf(row), gp: row.earned })),
  };
  const rows = shownRows(history, byId).map((row) => {
    const { id, side, quantity, price, total, tax, day, at, earned, earnedOn } = row;
    const offer = seen.get(id);
    const recordId = byId.get(id)?.trade.id ?? id;
    return {
      ...about, id, side, quantity, price, total, tax, day, at, earned, earnedOn, source: sourceOf(row, byId), recordId,
      wordId: chosen.get(recordId) ?? null, open: offer?.state === 'running' && offer.inSlot ? offer.total : null, isOut: row.counted === 'no', isTwin: twins.has(id) && row.counted === 'auto',
      lastAt: offer?.lastAt ?? at,
    };
  });
  return { deal, rows };
}

// --- all of them ----------------------------------------------------------------------------------

// Whether a slot says all of its offer. What the plugin could not read of one is null.
const isWhole = ({ itemId, side, listed, total }) => [itemId, side, listed, total].every((value) => (value ?? null) !== null);

// book, trades, repeats, twins, chosen: of sortByMarket() (portfolio/byMarket.js), for the main game.
// countOf: countsOf(), null where it is not known what the account has. bankAt: when its bank was last read, or null.
// slots: the filled slots at the newest look, null where there was none since PvMCore was started. An offer that look does not show and the
//   book still has in its slot counts as there: just after a login every slot looks empty for a moment.
// infoOf(itemId) → { name, icon } | null. sellOf(itemId) → { sell, ageMs } | null: what one could be sold for now.
// → { deals, log }
//   deals: one for each item with an offer or a trade that was written down, the last one touched first:
//     { itemId, name, icon, bought, spent, sold, received, tax: after tax and before it, held: how many of the bought ones are left,
//       cost, average: of those, gone: how many of them are neither there nor sold, realized: null while nothing was sold whose cost is
//       known, soldUnknown, breakEven, now, paper: what they would earn at the price of now, buying, selling: see standing(), boughtAt, lastAt,
//       round: see lastRound(), earnings: [{ at, gp }] }
//   log: every purchase and sale, the newest first: { id, itemId, name, icon, side, quantity, price, total, tax, day, at, lastAt, earned, earnedOn,
//       source: 'seen'|'written'|'bank', recordId: of the offer, the entry or the trade it is, wordId: by which what the player said of its market is taken back,
//       null where they said nothing, open: how many are asked for in an offer that goes on, else null, isOut, isTwin }
export function dealsOf({ book, trades, repeats, twins, chosen }, { countOf, bankAt, slots, infoOf, sellOf }) {
  const offers = book.offers.filter(({ id, done }) => done > 0 && repeats.get(id)?.isOut !== true);
  const { written, settled } = writtenOnly(trades, { offers, entries: book.entries });
  const shown = new Set((slots ?? []).map(({ slot }) => slot));
  const filled = [...(slots ?? []), ...offers.filter(({ inSlot, slot }) => inSlot && !shown.has(slot))].filter(isWhole);
  const itemOf = ({ itemId }) => itemId;
  const [byOffer, byWritten, byEntry, bySlot] = [offers, written, book.entries, filled].map((list) => Map.groupBy(list, itemOf));
  const found = [...new Set([...byOffer.keys(), ...byWritten.keys(), ...bySlot.keys()])].map((itemId) => dealOf(itemId, {
    entries: byEntry.get(itemId) ?? [], offers: byOffer.get(itemId) ?? [], written: byWritten.get(itemId) ?? [], slots: bySlot.get(itemId) ?? [],
  }, { countOf, bankAt, infoOf, sellOf, twins, chosen, settled }));
  return {
    deals: found.map(({ deal }) => deal).sort((a, b) => (b.lastAt ?? Infinity) - (a.lastAt ?? Infinity) || a.itemId - b.itemId),
    log: found.flatMap(({ rows }) => rows).sort((a, b) => timeOf(b) - timeOf(a) || Number(b.side === 'sell') - Number(a.side === 'sell')),
  };
}

const isInSlot = ({ buying, selling }) => buying !== null || selling !== null;

// Whether a trade in the item is under way, so that it is not to be recommended: something of it stands in a slot, or is left of
// what was bought in the last week.
export const isUnderWay = (deal, now) => isInSlot(deal) || (deal.held > 0 && deal.boughtAt !== null && now - deal.boughtAt < UNDER_WAY_MS);

// Those to follow on the page the trades are found on: the ones under way, and those that were sold out in the last day, with
// what stands in a slot first.
export const dealsToFollow = (deals, now) => deals
  .filter((deal) => isUnderWay(deal, now) || (deal.held === 0 && deal.round !== null && deal.round.sold > 0 && now - deal.lastAt < JUST_OVER_MS))
  .sort((a, b) => Number(isInSlot(b)) - Number(isInSlot(a)) || Number(b.held > 0) - Number(a.held > 0));

// What all of them come to. realized: by when it was sold: since midnight on this computer, in the last 7 and 30 times 24 hours, and in
// all. tiedUp: what is left cost so much. paper: what that would earn now, the ones without a price left out, unpriced being how many those are; null where that is all of them.
export function dealStatistics(deals, now) {
  const from = { today: new Date(now).setHours(0, 0, 0, 0), week: now - 7 * DAY_MS, month: now - 30 * DAY_MS, all: -Infinity };
  const earnings = deals.flatMap((deal) => deal.earnings);
  const held = deals.filter((deal) => deal.held > 0);
  const unpriced = held.filter(({ paper }) => paper === null).length;
  return {
    realized: Object.fromEntries(Object.entries(from).map(([span, start]) => [span, sum(earnings.filter(({ at }) => at >= start), ({ gp }) => gp)])),
    tiedUp: sum(held, ({ cost }) => cost),
    paper: held.length > 0 && unpriced === held.length ? null : sum(held, ({ paper }) => paper ?? 0),
    unpriced,
    soldUnknown: sum(deals, ({ soldUnknown }) => soldUnknown),
  };
}

// The purchases as limitUsed() (ledger.js) takes them. RuneLite tells how much an offer has filled and not when, so one that took longer
// than a limit lasts counts from when it last filled.
export const limitLedger = (log) => ({
  trades: log.filter(({ side, isOut, at }) => side === 'buy' && !isOut && at !== null)
    .map(({ itemId, at, lastAt, quantity }) => ({ itemId, buys: [{ at: lastAt - at < LIMIT_WINDOW_MS ? at : lastAt, quantity }] })),
});
