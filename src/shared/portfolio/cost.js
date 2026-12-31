// What the owned items of one family cost, and what selling others earned: weighted average cost over three kinds
// of record. The player types some, My Trades holds some, and GearScape saw some as Grand Exchange offers
// (book.js, trading/ledger.js). The same purchase can stand in all three, so they are matched first, and every
// unit counts once. Nothing here depends on the order of the lists.

import { shareOf, tradeFigures } from '../trading/ledger.js';
import { addDays, dayOf, daysBetween, isDay, timeOfDay } from './days.js';

// How far two prices of one purchase lie apart at most, as a part of the larger. Up to NEAR_PRICE the player is
// asked instead.
const SAME_PRICE = 0.02;
export const NEAR_PRICE = 0.25;

// Days between a purchase and its record: people write things down late, and rarely with the exact day.
export const DAYS_BEFORE = 3;
export const DAYS_AFTER = 7;
// The same for an offer that was not seen to begin, which can have stood there for a while.
export const DAYS_BEFORE_UNSEEN = 14;

const SOURCES = ['typed', 'trade', 'offer'];

const compare = (a, b) => (a < b ? -1 : Number(a > b));
const isSale = ({ side }) => side === 'sell';

// --- the records as rows ------------------------------------------------------------------------
//
// A row is what the history shows of a record, and beside it:
//   time, order: where it counts among the others. key: its own among all rows.
//   seenOn: the day that stands for it when it is matched, null for none.
//   onTheWay: how many of those it stands for are on their way: in the Grand Exchange still, as far as is known.
//   notYet: how many of these are surely not among the owned ones yet.
//   ownedThen, ofOwned: how many were owned when it was typed, and of how many of these it gives the price.
//   settled: what a trade with an account of its own has done with already, see positionOf().
// market: which one the record is of. What is worked out here is of the main game alone.

const dayAt = (ms) => {
  const day = dayOf(ms);
  return isDay(day) ? day : null;
};

function rowOf(kind, { id, side, itemId, quantity, price, tax, counted }, { tradeId = null, total, day, at, ...rest }) {
  return {
    kind, id, tradeId, side, itemId, quantity, price, total, tax, day, at,
    counts: counted === 'no' ? 0 : quantity, same: null, near: false, counted, onTheWay: 0, notYet: 0, ownedThen: 0, ofOwned: 0,
    settled: { units: 0, gp: 0 }, market: 'main', key: [kind, tradeId, id].join(' '), ...rest,
  };
}

// A typed purchase counts from the start of its day, and without one first of all. A typed sale counts at the end of its
// day, but no later than when it was typed.
function typedTime({ side, day, recordedAt }) {
  if (side === 'sell') return day === null ? recordedAt : Math.min(timeOfDay(day, 'end'), recordedAt);
  return day === null ? -Infinity : timeOfDay(day, 'start');
}

// One with a time of its own (at) was written down in My Trades and held against the others there already (trading/deals.js).
const typedRow = (entry) => rowOf('typed', entry, {
  total: entry.price * entry.quantity, day: entry.day, at: entry.at ?? null, time: entry.at ?? typedTime(entry), order: entry.recordedAt,
  seenOn: entry.at === undefined ? entry.day ?? dayAt(entry.recordedAt) : null, ownedThen: entry.ownedThen, ofOwned: entry.ofOwned,
});

// A purchase counts when it was first seen, a sale when it last grew: so what it sold was there by then. What was
// bought is on its way as long as the offer stands in its slot, and until the bank was read after it last grew. What was
// there on an earlier day is not what comes from it then. isFollowed: what was bought is among the owned ones from the start
// (stock.js), so none of it is on its way.
const offerRow = ({ bankAt, heldSince, isFollowed = false }) => (offer) => {
  const { side, done, spent, at, lastAt, inSlot } = offer;
  const time = side === 'sell' ? lastAt : at;
  const isOnTheWay = side === 'buy' && !isFollowed && (inSlot || (bankAt !== null && lastAt > bankAt));
  return rowOf('offer', { ...offer, quantity: done, price: spent / done }, {
    total: spent, day: dayAt(time), at: time, time, order: time, offer,
    isOnTheWay, isNotYet: isOnTheWay && heldSince !== null && earliestDay(offer, 0) > heldSince,
  });
};

// The first day something of an offer can have been bought, or written down up to `before` days too early.
const earliestDay = ({ at, begun }, before) => addDays(dayAt(at), -(begun ? before : DAYS_BEFORE_UNSEEN));

const fillRow = (trade, side) => (fill) => {
  const { quantity, price, at, tax = 0 } = fill;
  const day = dayAt(at);
  return rowOf('trade', { id: fill.id, side, itemId: trade.itemId, quantity, price, tax, counted: null }, {
    tradeId: trade.id, total: price * quantity, day, at, time: at, order: fill.seq, seenOn: day,
  });
};

// By time, purchases before sales of the same moment.
const inOrder = (a, b) =>
  compare(a.time, b.time) || Number(isSale(a)) - Number(isSale(b)) || compare(a.order, b.order) || compare(a.key, b.key);

// --- the same purchase in two records -----------------------------------------------------------

export const apart = (a, b) => Math.abs(a - b) / Math.max(a, b);

// Which of two pairs { row, record, price, days } goes first. price, days: how far the prices and the times are apart.
const nearestFirst = (a, b) =>
  compare(a.price, b.price) || compare(a.days, b.days) || compare(a.record.key, b.record.key) || compare(a.row.key, b.row.key);

// How far a typed record is from the day of a fill. One without a day goes with any, but after those that have one.
const daysToFill = (row, fill) => (row.day === null ? Infinity : Math.abs(daysBetween(row.day, fill.seenOn)));
const isInTime = (days) => days <= DAYS_BEFORE || days === Infinity;

// The fills of one trade, one after the other, that add up to `quantity`. A lone one of that quantity is one too.
function runsOf(fills, quantity) {
  const runs = [];
  let [first, sum] = [0, 0];
  fills.forEach((fill, last) => {
    sum += fill.quantity;
    while (sum > quantity) {
      sum -= fills[first].quantity;
      first += 1;
    }
    if (sum === quantity) runs.push(fills.slice(first, last + 1));
  });
  return runs;
}

// A typed record is a purchase or a sale of My Trades at most a few days away: the fill of the same quantity, or fills of
// one trade that add up to it. trades: the fills of each trade and side, in the order of their time.
function matchTyped(typed, trades) {
  const used = new Set();
  // Every run of fills that no other record is, and a typed record that is none of them yet.
  const pairs = () => typed.filter(({ same }) => same === null).flatMap((row) => trades.flatMap((fills) => {
    if (fills[0].side !== row.side) return [];
    return runsOf(fills.filter((fill) => !used.has(fill) && isInTime(daysToFill(row, fill))), row.quantity).map((run) => ({
      row, run, record: run[0],
      price: apart(row.total, run.reduce((sum, { total }) => sum + total, 0)),
      days: Math.max(...run.map((fill) => daysToFill(row, fill))),
    }));
  }));
  const take = (found) => {
    for (const { row, run } of found.filter(({ price }) => price <= SAME_PRICE).sort(nearestFirst)) {
      if (row.same !== null || run.some((fill) => used.has(fill))) continue;
      for (const fill of run) used.add(fill);
      row.counts = 0;
      row.same = 'trade';
    }
  };
  // Lone fills first, as a run would use up those of other records.
  take(pairs().filter(({ run }) => run.length === 1));
  take(pairs());
  for (const { row, price } of pairs()) if (price <= NEAR_PRICE) row.near = true;
}

// Days from the time an offer was seen to a day outside of it.
function daysFrom({ at, lastAt }, day) {
  if (day < dayAt(at)) return daysBetween(day, dayAt(at));
  return day > dayAt(lastAt) ? daysBetween(dayAt(lastAt), day) : 0;
}

// An offer is what was written down around the time it was seen, at the price it was filled for or asked for.
const offerPairs = (offers, records) => offers.flatMap((row) => {
  const { offer } = row;
  const from = earliestDay(offer, DAYS_BEFORE);
  const to = addDays(dayAt(offer.lastAt), DAYS_AFTER);
  return records
    .filter((record) => record.side === row.side && record.seenOn !== null && record.seenOn >= from && record.seenOn <= to)
    .map((record) => ({
      row, record,
      // Over all of the offer, as its average need not be a whole number.
      price: Math.min(apart(record.price * offer.done, offer.spent), apart(record.price, offer.listed)),
      days: daysFrom(offer, record.seenOn),
    }));
});

// What is settled of an offer goes along with the units that count in the record from now on.
function passOnSettled(row, record) {
  const units = row.settled.units - row.counts;
  if (units <= 0) return;
  const gp = shareOf(row.settled.gp, units, row.settled.units);
  row.settled = { units: row.counts, gp: row.settled.gp - gp };
  record.settled = { units: record.settled.units + units, gp: record.settled.gp + gp };
}

// Lets the units of an offer go with the units of the records, each once. What is left of it counts as its own. A record
// whose price is too far apart to be sure is only noted.
function matchOffers(offers, records) {
  const taken = new Map();
  const freeOf = (row) => row.quantity - (taken.get(row) ?? 0);
  for (const { row, record, price } of offerPairs(offers, records).filter((pair) => pair.price <= NEAR_PRICE).sort(nearestFirst)) {
    const units = Math.min(freeOf(row), freeOf(record));
    if (units === 0) continue;
    if (price > SAME_PRICE) {
      row.near = true;
      continue;
    }
    taken.set(row, (taken.get(row) ?? 0) + units);
    taken.set(record, (taken.get(record) ?? 0) + units);
    row.counts -= units;
    row.same ??= record.kind;
    passOnSettled(row, record);
    if (row.isOnTheWay) record.onTheWay += units;
    if (row.isNotYet) record.notYet += units;
  }
}

const isAuto = ({ counted }) => counted === 'auto';

// Works out how many units of each typed record and each offer count as their own. A fill of My Trades always
// counts. A typed record that is one of them stands for nothing any more, so it is no match for an offer either. One that
// the player counts beside My Trades still is. trades: the fills of each trade and side.
function matchAll(typed, trades, offers) {
  const dated = trades.map((fills) => fills.filter(({ seenOn }) => seenOn !== null).sort(inOrder)).filter((fills) => fills.length > 0);
  matchTyped(typed.filter(isAuto), dated);
  matchOffers(offers.filter(isAuto), [...dated.flat(), ...typed.filter(({ counted, same }) => counted !== 'no' && same === null)]);
  for (const row of offers) Object.assign(row, { onTheWay: row.isOnTheWay ? row.counts : 0, notYet: row.isNotYet ? row.counts : 0 });
}

// --- what counts, in the order of its time ------------------------------------------------------

// Its own part of the gp of a row, without what is settled: paid for a purchase, brought in after tax by a sale.
function ownPart(row) {
  const units = row.counts - row.settled.units;
  const gpOf = (count) => shareOf(row.total - row.tax, count, row.quantity);
  return { row, units, gp: isSale(row) ? gpOf(Math.max(0, units)) : gpOf(row.counts) - row.settled.gp };
}

// What a trade still holds, at its average cost and at the times of its newest purchases that add up to it: what it
// sold were the ones before them. buys: the rows of its purchases.
function heldParts({ held, kept, heldCost, keptCost }, buys) {
  let [units, gp] = [held + kept, heldCost + keptCost];
  const parts = [];
  for (const row of buys.toSorted((a, b) => inOrder(b, a))) {
    if (units === 0) break;
    const part = { row, units: Math.min(row.quantity, units) };
    part.gp = shareOf(gp, part.units, units);
    units -= part.units;
    gp -= part.gp;
    parts.push(part);
  }
  return parts;
}

// Where the units of a part are: not on their way, on their way, or that and surely not among the owned ones yet.
const [HERE, ON_THE_WAY, NOT_YET] = [0, 1, 2];

// A part as one for each place some of its units are at, those that are here first.
function splitPart({ row, units, gp }) {
  const parts = [];
  let [left, rest] = [units, gp];
  for (const [place, most] of [[NOT_YET, row.notYet], [ON_THE_WAY, row.onTheWay - row.notYet], [HERE, units]]) {
    const count = Math.min(most, left);
    if (count === 0) continue;
    const share = shareOf(rest, count, left);
    parts.unshift({ row, units: count, gp: share, place });
    left -= count;
    rest -= share;
  }
  return parts;
}

// A typed row in the order of when it was typed.
const onceTyped = (row) => ({ ...row, time: row.order });

// The order parts go into the pool in.
const entryOf = (part) => part.enters ?? part.row;
const byEntry = (a, b) => inOrder(entryOf(a), entryOf(b));

// The parts, with those that a row prices for owned ones counting from when it was typed. What else the row holds counts
// as it does.
function splitOwned(parts, row) {
  let left = row.ofOwned;
  return parts.flatMap((part) => {
    const units = part.row === row ? Math.min(left, part.units) : 0;
    if (units === 0) return [part];
    left -= units;
    const owned = { ...part, units, gp: shareOf(part.gp, units, part.units), enters: onceTyped(row) };
    return units === part.units ? [owned] : [owned, { ...part, units: part.units - units, gp: part.gp - owned.gp }];
  });
}

// A price that was typed for owned ones is theirs where the records were short at that moment: more were there, or had been
// sold, than had been bought by what is recorded now. They count from then on, so that no sale from before uses the price up.
// parts: of the typed and the seen rows. fills: the rows of the trades.
function pricedLater(parts, fills) {
  const others = fills.map(ownPart);
  const prices = [...new Set(parts.map(({ row }) => row))].filter(({ ofOwned }) => ofOwned > 0);
  // From the newest to the oldest: ones that count from later on do not make up for what was short before.
  return prices.sort((a, b) => b.order - a.order).reduce((all, row) => {
    const then = onceTyped(row);
    const until = [...all, ...others].filter((part) => inOrder(entryOf(part), then) <= 0);
    const short = until.reduce((sum, part) => sum + (isSale(part.row) ? part.units : -part.units), row.ownedThen);
    return short > 0 ? splitOwned(all, row) : all;
  }, parts);
}

// Buys go into a pool, and a sale takes its share of the gp out at the average of that moment. What the pool
// does not hold was bought without a record: its cost is not known, and it earns nothing here.
// earned: Map(row of a sale → { units, gp }), how many of it had a known cost, and what those earned.
// layers: what is left of each purchase, in the order they came in. A sale at the average takes the same part of every one of
//   them, so these are no whole numbers; units and cost of the pool are, and exact.
function pool(parts) {
  let [units, cost, soldUnknown] = [0, 0, 0];
  const earned = new Map();
  let realized = null;
  let layers = [];
  for (const { row, units: count, gp, place } of parts) {
    if (!isSale(row)) {
      units += count;
      cost += gp;
      layers.push({ row, units: count, cost: gp, place });
      continue;
    }
    const known = Math.min(count, units);
    soldUnknown += count - known;
    if (known === 0) continue;
    const taken = shareOf(cost, known, units);
    const gain = shareOf(gp, known, count) - taken;
    const before = earned.get(row) ?? { units: 0, gp: 0 };
    earned.set(row, { units: before.units + known, gp: before.gp + gain });
    realized = (realized ?? 0) + gain;
    const left = (units - known) / units;
    layers = left === 0 ? [] : layers.map((layer) => ({ ...layer, units: layer.units * left, cost: layer.cost * left }));
    units -= known;
    cost -= taken;
  }
  return { units, cost, realized, soldUnknown, layers, earned };
}

// The newest purchases that add up to `owned`, for a pool that holds more: what is on its way is not among the owned
// ones yet, and what left without a record is taken for the oldest. → { cost, rows }
function newestOf({ cost, layers }, owned) {
  let [missing, sum] = [owned, 0];
  const rows = [];
  for (const layer of layers.toSorted((a, b) => a.place - b.place || inOrder(b.row, a.row))) {
    // Not 0: parts that make up a whole number can add up to a hair less.
    if (missing <= owned * 1e-12) break;
    const part = Math.min(1, missing / layer.units);
    missing -= layer.units * part;
    sum += layer.cost * part;
    rows.push(layer.row);
  }
  return { cost: Math.min(cost, Math.round(sum)), rows };
}

const HISTORY_FIELDS = ['kind', 'id', 'tradeId', 'side', 'itemId', 'quantity', 'price', 'total', 'tax', 'day', 'at', 'counts', 'same', 'near', 'counted', 'market'];
// earned: what a sale earned after tax, on the `earnedOn` units of it whose cost is known: null and 0 where none is, for a purchase,
// and for a sale in My Trades, which is worked out for the whole trade.
const historyRow = (row) => ({ ...Object.fromEntries(HISTORY_FIELDS.map((field) => [field, row[field]])), earned: row.earned ?? null, earnedOn: row.earnedOn ?? 0 });

// The rows of any records as the page shows them: the newest first and the undated last.
export const historyOf = (rows) => rows.toSorted((a, b) => Number(a.day === null) - Number(b.day === null) || inOrder(b, a)).map(historyRow);

const fillsOf = (trade) => ({ buys: trade.buys.map(fillRow(trade, 'buy')), sells: trade.sells.map(fillRow(trade, 'sell')) });

// The rows of records that are to be shown and to count for nothing (aside.js). They are held against no other record, and of the
// tax of a sale nothing is said.
export const uncountedRows = ({ entries, offers, trades, bankAt }) =>
  [...entries.map(typedRow), ...offers.map(offerRow({ bankAt, heldSince: null })), ...trades.map(fillsOf).flatMap(({ buys, sells }) => [...buys, ...sells])]
    .map((row) => ({ ...row, counts: 0, tax: null }));

// entries, offers: of the book. trades: of the ledger, [] where they may not be used. All of one family.
// owned: how many of it there are now. bankAt: when the bank was last read, null where that is not known. heldSince: the
// day it was first seen on the account (`first` of useOf() in use.js), null where that is not known. isFollowed: whether `owned` has
// what was bought in it already (stock.js). aside: rows of uncountedRows(), which are in the history and nowhere else.
// settled: Map(id of an entry or an offer → { units, gp }), what a trade with an account of its own has done with (trading/deals.js): how many
// it sold of a purchase and what those cost, or how many a sale has of it and what they earned. The rest goes by the average.
//   known, missing: of how many owned ones the records tell the cost, and of how many not. onTheWay, unaccounted: how
//     many more were bought than are owned or were sold: those that are not in the bank yet, and those that are gone.
//   cost, average: of the known ones; null where there is none. average is not rounded.
//   realized: earned by selling, after tax, the sales inside a trade included; null while nothing was sold whose cost
//     is known. soldUnknown: how many were sold without a known cost. Both follow from the records alone: a copy that is
//     lost, or stands unsold in the Grand Exchange, changes nothing of them.
//   firstBought, lastBought, sources: of the purchases that make up the known ones.
//   history: every record, the newest first and the undated last. counts: how many of it count as its own, as the
//     others stand in the record named in `same`. near: there is a record that may be the same one.
export function positionOf({ entries, offers, trades, owned, bankAt, heldSince, isFollowed = false, aside = [], settled = new Map() }) {
  const typed = entries.map(typedRow);
  const seen = offers.map(offerRow({ bankAt, heldSince, isFollowed }));
  const traded = trades.map((trade) => ({ figures: tradeFigures(trade), ...fillsOf(trade) }));
  const fills = traded.flatMap(({ buys, sells }) => [buys, sells]);
  for (const row of [...typed, ...seen]) row.settled = settled.get(row.id) ?? row.settled;
  matchAll(typed, fills, seen);

  const own = [...typed, ...seen].map(ownPart).filter(({ units }) => units > 0).flatMap(splitPart);
  const held = traded.flatMap(({ figures, buys }) => heldParts(figures, buys)).flatMap(splitPart);
  const parts = [...pricedLater(own, fills.flat()), ...held];
  const unitsFrom = (first) => parts.reduce((sum, { units, place }) => sum + (place >= first ? units : 0), 0);
  const all = pool(parts.toSorted(byEntry));
  for (const [row, { units, gp }] of all.earned) Object.assign(row, { earned: gp, earnedOn: units });
  const done = [...typed, ...seen].filter((row) => isSale(row) && row.settled.units > 0);
  for (const row of done) Object.assign(row, { earned: (row.earned ?? 0) + row.settled.gp, earnedOn: Math.min(row.counts, (row.earnedOn ?? 0) + row.settled.units) });

  // Also where fewer are recorded than are owned: the owned ones may have no record at all, and what is surely not
  // among them yet says nothing of their price.
  const known = Math.max(0, Math.min(all.units - unitsFrom(NOT_YET), owned));
  const { cost, rows } = known === all.units ? { cost: all.cost, rows: all.layers.map(({ row }) => row) } : newestOf(all, known);
  const over = all.units - known;
  const onTheWay = Math.min(over, unitsFrom(ON_THE_WAY));
  const days = rows.map(({ day }) => day).filter((day) => day !== null).sort();
  const earned = traded.filter(({ figures }) => figures.sold > 0).map(({ figures }) => figures.realized);
  if (all.realized !== null) earned.push(all.realized);
  earned.push(...done.map((row) => row.settled.gp));

  return {
    known,
    cost: known > 0 ? cost : null,
    average: known > 0 ? cost / known : null,
    missing: owned - known,
    onTheWay,
    unaccounted: over - onTheWay,
    realized: earned.length > 0 ? earned.reduce((sum, gp) => sum + gp, 0) : null,
    soldUnknown: all.soldUnknown,
    firstBought: days[0] ?? null,
    lastBought: days.at(-1) ?? null,
    sources: SOURCES.filter((source) => rows.some(({ kind }) => kind === source)),
    history: historyOf([...typed, ...fills.flat(), ...seen, ...aside]),
  };
}
