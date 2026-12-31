// The second pass of the ranking: one trade held to what its item did over the last week.
//
// The trades are for a player who puts in an offer, goes on playing and comes back hours later. So the
// price to buy at is one the item came down to in the last day, and the price to sell at one it went up
// to: an offer at such a price waits, and is not outbid at once as one at the prices of this minute is.
//
// Whether that works is tried out. The same rule that gives the plan of now is tried from every other
// hour of the week, each time with only what was known by then, and played on through the hours that
// followed: an offer to buy gets a share of what others sold at its price or lower, for half of the time;
// what it got is offered for sale and gets the same share of what others bought at its price or higher;
// what is left at the end is sold at once at the low price. What those tries made is what the plan of
// now can expect, and never more: a margin that has only just appeared counts for what the week made
// without it.
//
// It is past trade data and no order book: it cannot see the offers ahead of ours, and the next day need
// not be like the last ones. Pure: no clock and no I/O.

import { netSell, roi, scenarioProfit, sellTax } from '../ge.js';
import { BUY_HOURS, TRADE_HOURS, boundOf, fillHours, haircutOf, realisticQuantity, shareOf } from './rules.js';

const HOUR_S = 3600;
const DAY_HOURS = 24;
const WEEK_HOURS = 7 * DAY_HOURS;
// A price is one of the last day: of the units sold on its side, a fifth went for the price to buy at or
// less, and a fifth for the price to sell at or more.
const LOW_PART = 0.2;
const HIGH_PART = 0.8;
// An item that did not trade on both sides in these last hours has no price of now.
const RECENT_HOURS = 3;
// The price of now is that of the last six hours, or of the last two where that is lower.
const NOW_HOURS = Object.freeze([6, 2]);
// What came before the last day, for a fall that has gone on for longer.
const BEFORE_HOURS = 3 * DAY_HOURS;
// A try starts every other hour, the first one after a day of history.
const TRY_EVERY = 2;
const FIRST_TRY = DAY_HOURS;
// What the items left over bring where nothing traded in the hours of a try.
const UNSOLD_VALUE = 0.95;

const LOW = Object.freeze({ price: 'avgLowPrice', volume: 'lowPriceVolume' });
const HIGH = Object.freeze({ price: 'avgHighPrice', volume: 'highPriceVolume' });

const traded = (point, side) => point !== null && point[side.price] > 0 && point[side.volume] > 0;

// The week as 168 hours that end with the last whole one, null for an hour without a trade.
function weekOf(points, now) {
  const end = Math.floor(now / 1000 / HOUR_S);
  const week = new Array(WEEK_HOURS).fill(null);
  for (const point of points) {
    const at = Math.floor(point.timestamp / HOUR_S) - (end - WEEK_HOURS);
    if (at >= 0 && at < WEEK_HOURS) week[at] = point;
  }
  return week;
}

// The price that `part` of the units on one side went for, or less.
function priceAt(points, side, part) {
  const sales = points.filter((point) => traded(point, side)).map((point) => [point[side.price], point[side.volume]]).sort((a, b) => a[0] - b[0]);
  const total = sales.reduce((sum, [, units]) => sum + units, 0);
  let seen = 0;
  for (const [price, units] of sales) {
    seen += units;
    if (seen >= total * part) return price;
  }
  return null;
}

const lastPrice = (points, side) => points.findLast((point) => traded(point, side))?.[side.price] ?? null;
const unitsOf = (points, side) => points.reduce((sum, point) => sum + (point?.[side.volume] ?? 0), 0);

// Units an hour on one side: the lower of the last day and of all that is known, so that neither a busy
// week nor a sudden rush is taken for what is to come.
function perHour(past, side) {
  const day = past.slice(-DAY_HOURS);
  return Math.min(unitsOf(day, side) / day.length, unitsOf(past, side) / past.length);
}

// The price between the two sides over these points, null where one of them has not traded.
function midPrice(points) {
  const [low, high] = [priceAt(points, LOW, 0.5), priceAt(points, HIGH, 0.5)];
  return low === null || high === null ? null : (low + high) / 2;
}

// Where the price has gone, as a share: from its level over the last day, or from that of the days before
// where it has come down further from there. Both count, since the prices of the plan are those of the last
// day: one that fell during it would be offered for sale at a price of before the fall. current: the price
// between the two sides by the 5-minute averages, null where there is none; no whole hour has a fall of this moment yet.
// Less than 1 gp is no change: it is the smallest step there is, and much of the price of a cheap item.
function trendOf(history, current) {
  const levels = [midPrice(history.slice(-DAY_HOURS)), midPrice(history.slice(-BEFORE_HOURS, -DAY_HOURS))].filter((price) => price !== null);
  const now = Math.min(...[...NOW_HOURS.map((hours) => midPrice(history.slice(-hours))), current].filter((price) => price !== null));
  return Math.min(...levels.map((level) => (Math.abs(now - level) < 1 ? 0 : (now - level) / level)));
}

// The prices the rule gives at the end of `past`. → null where one side has not traded in the last hours.
function pricesOf(past, risk) {
  const recent = past.slice(-RECENT_HOURS);
  if (lastPrice(recent, LOW) === null || lastPrice(recent, HIGH) === null) return null;
  const day = past.slice(-DAY_HOURS);
  const [buy, sell] = [Math.ceil(priceAt(day, LOW, LOW_PART)), Math.floor(priceAt(day, HIGH, HIGH_PART))];
  const half = haircutOf(buy, sell, risk);
  return { buy: buy + half, sell: sell - half };
}

// One try. hours: until it had bought all it could, and from then until all of it was sold or the time was
// over. → { profit, bought, left, hours: { buy, sell } }
function playOut(points, { buy, sell }, quantity, share, taxed) {
  const hours = { buy: 0, sell: 0 };
  let bought = 0;
  let step = 0;
  for (; step < BUY_HOURS && bought < quantity; step += 1) {
    const point = points[step];
    const got = traded(point, LOW) && point.avgLowPrice <= buy ? point.lowPriceVolume * share : 0;
    // The hour in which the last ones come in counts for the part of it that was needed.
    hours.buy += got > 0 ? Math.min(1, (quantity - bought) / got) : 1;
    bought = Math.min(quantity, bought + got);
  }
  bought = Math.floor(bought + 1e-9);
  let left = bought;
  for (; step < points.length && left > 0; step += 1) {
    const point = points[step];
    const gone = traded(point, HIGH) && point.avgHighPrice >= sell ? point.highPriceVolume * share : 0;
    hours.sell += gone > 0 ? Math.min(1, left / gone) : 1;
    left -= Math.min(left, gone);
  }
  left = Math.ceil(left - 1e-9);
  const lowAtEnd = points.findLast((point) => point !== null && point.avgLowPrice > 0)?.avgLowPrice ?? buy * UNSOLD_VALUE;
  const profit = (bought - left) * netSell(sell, taxed) + left * netSell(Math.floor(lowAtEnd), taxed) - bought * buy;
  return { profit, bought, left, hours };
}

const toMinute = (hours) => Math.round(hours * 60) / 60;

// row: a row of signals.js. points: its last seven days in steps of an hour, as parseTimeseries() gives
// them. budget, maxPerItem: the player's (Infinity where there is none). limitLeft: what is left of the buy
// limit; the row's own where not given. → null where the item has not traded on both sides in the last three
// hours, else the plan and how its tries ended:
// { buy, sell, netPerUnit, roi, tax, quantity, bound, share, capital, potentialProfit, expectedProfit, atRisk,
//   hours: { buy, sell }, volumePerHour: { low, high }, trend,
//   tries, acted, wins, kept, traded, filled, soldOut }
// bound: what held the quantity back (boundOf). share: of the trades of others that was counted on.
// hours: what the tries that bought something took on average, by the volumes alone where there is none.
// tries: how many were made; traded: those that had a profit to plan for; acted: those that bought anything;
// wins: those that ended with a profit; kept: what all of them made on average, as a share of the profit planned
// now, each held to 1 at the most and one that did nothing counted as 0 (0 as well where there is no
// profit now, which nothing is a share of); filled: how much of the quantity those with a plan bought; soldOut:
// how many of those sold everything. trend: see trendOf().
export function checkTrade({ row, points, now, budget = Infinity, maxPerItem = Infinity, risk, limitLeft = row.limitLeft }) {
  const week = weekOf(points, now);
  const first = week.findIndex((point) => point !== null);
  if (first === -1) return null;
  const history = week.slice(first);
  const plan = pricesOf(history, risk);
  if (plan === null) return null;

  const taxed = { exempt: row.exempt };
  const volumePerHour = { low: perHour(history, LOW), high: perHour(history, HIGH) };
  const netPerUnit = scenarioProfit(plan.buy, plan.sell, taxed);
  const share = shareOf(netPerUnit);
  const bounds = { price: plan.buy, budget, limit: limitLeft, maxPerItem };
  const quantity = realisticQuantity({ ...volumePerHour, ...bounds, share });
  const potentialProfit = netPerUnit * quantity;

  const sum = { tries: 0, planned: 0, acted: 0, wins: 0, kept: 0, filled: 0, soldOut: 0, buy: 0, sell: 0 };
  for (let start = FIRST_TRY; start + TRADE_HOURS <= history.length; start += TRY_EVERY) {
    sum.tries += 1;
    const then = quantity < 1 ? null : pricesOf(history.slice(0, start), risk);
    if (then === null || scenarioProfit(then.buy, then.sell, taxed) <= 0) continue;
    const { profit, bought, left, hours } = playOut(history.slice(start, start + TRADE_HOURS), then, quantity, share, taxed);
    sum.planned += 1;
    if (bought === 0) continue;
    sum.acted += 1;
    sum.filled += bought / quantity;
    sum.buy += hours.buy;
    sum.sell += hours.sell;
    if (left === 0) sum.soldOut += 1;
    if (profit > 0) sum.wins += 1;
    if (potentialProfit > 0) sum.kept += Math.min(1, profit / potentialProfit);
  }

  const kept = sum.tries > 0 ? sum.kept / sum.tries : 0;
  const lowNow = Math.min(row.lowNow, lastPrice(history.slice(-RECENT_HOURS), LOW) ?? Infinity);
  return {
    buy: plan.buy,
    sell: plan.sell,
    netPerUnit,
    roi: roi(plan.buy, plan.sell, taxed) ?? 0,
    tax: sellTax(plan.sell, taxed),
    quantity,
    bound: boundOf(quantity, bounds),
    share,
    capital: plan.buy * quantity,
    potentialProfit,
    // A plan without a profit is not made better by tries that lost as well.
    expectedProfit: potentialProfit > 0 ? Math.round(potentialProfit * kept) : potentialProfit,
    atRisk: Math.max(0, plan.buy - netSell(Math.floor(lowNow), taxed)) * quantity,
    hours: sum.acted > 0 ? { buy: toMinute(sum.buy / sum.acted), sell: toMinute(sum.sell / sum.acted) } : fillHours(quantity, volumePerHour.low, volumePerHour.high, share),
    volumePerHour,
    trend: trendOf(history, row.averaged ? (row.held.buy + row.held.sell) / 2 : null),
    tries: sum.tries,
    acted: sum.acted,
    wins: sum.wins,
    kept,
    traded: sum.planned,
    filled: sum.planned > 0 ? sum.filled / sum.planned : 0,
    soldOut: sum.soldOut,
  };
}
