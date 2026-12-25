// The second pass of the ranking: one trade held to what its item did over the last 24 hours.
//
// The same rule that gives the plan of now is tried from every half hour of the day, each time with only
// what was known by then, and played on through the hours that followed: an offer to buy gets a share of
// what others sold at its price or lower, for two hours at most; what it got is offered for sale and
// gets the same share of what others bought at its price or higher; what is left after four hours is
// sold at once at the low price. What those tries made is what the plan of now can expect, and never
// more: a margin that has only just appeared counts for what the day made without it.
//
// It is past trade data and no order book: it cannot see the offers ahead of ours, and tomorrow need not
// be like today. Pure: no clock and no I/O.

import { netSell, roi, scenarioProfit, sellTax } from '../ge.js';
import { BUY_HOURS, TRADE_HOURS, boundOf, fillHours, haircutOf, realisticQuantity, shareOf } from './rules.js';

const STEP_S = 300;
const PER_HOUR = 3600 / STEP_S;
const DAY_STEPS = 24 * PER_HOUR;
// A price is the middle one of the last two hours, and held to the last trade of the last half hour.
const MIDDLE_STEPS = 2 * PER_HOUR;
const LAST_STEPS = PER_HOUR / 2;
// A price stands still where it was no more than this above the one of now in any of so many hours.
const STILL = -0.01;
const STILL_HOURS = 6;
const VOLUME_HOURS = 3;
// A try starts every half hour, the first one after an hour of history.
const TRY_EVERY = PER_HOUR / 2;
const FIRST_TRY = PER_HOUR;
const WINDOW = TRADE_HOURS * PER_HOUR;
const BUY_STEPS = BUY_HOURS * PER_HOUR;
// What the items left over bring where nothing traded in the hours of a try.
const UNSOLD_VALUE = 0.95;

const LOW = Object.freeze({ price: 'avgLowPrice', volume: 'lowPriceVolume' });
const HIGH = Object.freeze({ price: 'avgHighPrice', volume: 'highPriceVolume' });

const traded = (point, side) => point !== null && point[side.price] > 0 && point[side.volume] > 0;

// The day as 288 steps of five minutes that end now, null for a step without a trade.
function dayOf(points, now) {
  const end = Math.floor(now / 1000 / STEP_S);
  const day = new Array(DAY_STEPS).fill(null);
  for (const point of points) {
    const at = Math.floor(point.timestamp / STEP_S) - (end - DAY_STEPS);
    if (at >= 0 && at < DAY_STEPS) day[at] = point;
  }
  return day;
}

// The price in the middle of what traded on one side: half of the units went for it or less.
function middlePrice(points, side) {
  const sales = points.filter((point) => traded(point, side)).map((point) => [point[side.price], point[side.volume]]).sort((a, b) => a[0] - b[0]);
  const total = sales.reduce((sum, [, units]) => sum + units, 0);
  let seen = 0;
  for (const [price, units] of sales) {
    seen += units;
    if (seen * 2 >= total) return price;
  }
  return null;
}

const lastPrice = (points, side) => points.slice(-LAST_STEPS).findLast((point) => traded(point, side))?.[side.price] ?? null;
const unitsOf = (points, side) => points.reduce((sum, point) => sum + (point?.[side.volume] ?? 0), 0);

// Units an hour on one side: the lower of the last three hours and of all that is known, so that
// neither a busy morning nor a sudden rush is taken for what is to come.
function perHour(past, side) {
  const recent = past.slice(-VOLUME_HOURS * PER_HOUR);
  return Math.min(unitsOf(recent, side) / (recent.length / PER_HOUR), unitsOf(past, side) / (past.length / PER_HOUR));
}

// The price between the two sides over these points, null where one of them has not traded.
function midPrice(points) {
  const [low, high] = [middlePrice(points, LOW), middlePrice(points, HIGH)];
  return low === null || high === null ? null : (low + high) / 2;
}

// Where the price has gone from its level over the day, as a share. Of the last two hours and the last half
// hour the lower one counts: a fall is a fall when it begins, and also when it has gone on for a while.
// A price that came down in the morning and has stood still for hours does not fall any more, and the tries
// since then began at it. Less than 1 gp is no change: it is the smallest step there is, and much of the price of a
// cheap item.
function trendOf(history) {
  const day = midPrice(history);
  const twoHours = midPrice(history.slice(-MIDDLE_STEPS));
  const now = Math.min(twoHours, midPrice(history.slice(-LAST_STEPS)) ?? twoHours);
  const since = (level) => (Math.abs(now - level) < 1 ? 0 : (now - level) / level);
  const hours = Array.from({ length: STILL_HOURS }, (_, hour) => midPrice(history.slice(-(hour + 1) * PER_HOUR, -hour * PER_HOUR || undefined)));
  const highest = Math.max(now, ...hours.filter((price) => price !== null));
  return since(highest) > STILL ? Math.max(since(day), since(highest)) : since(day);
}

// The prices the rule gives at the end of `past`. held: { buy, sell } that they must not be better than.
// → null where one side has not traded in the two hours before.
function pricesOf(past, risk, held = null) {
  const recent = past.slice(-MIDDLE_STEPS);
  const low = middlePrice(recent, LOW);
  const high = middlePrice(recent, HIGH);
  if (low === null || high === null) return null;
  const buy = Math.max(Math.ceil(low), Math.ceil(lastPrice(past, LOW) ?? 0), held?.buy ?? 0);
  const sell = Math.min(Math.floor(high), Math.floor(lastPrice(past, HIGH) ?? Infinity), held?.sell ?? Infinity);
  const half = haircutOf(buy, sell, risk);
  return { buy: buy + half, sell: sell - half };
}

// One try. → { profit, bought, left }
function playOut(points, { buy, sell }, quantity, share, taxed) {
  let bought = 0;
  let step = 0;
  for (; step < BUY_STEPS && bought < quantity; step += 1) {
    const point = points[step];
    if (point !== null && traded(point, LOW) && point.avgLowPrice <= buy) bought = Math.min(quantity, bought + point.lowPriceVolume * share);
  }
  bought = Math.floor(bought + 1e-9);
  let left = bought;
  for (; step < points.length && left > 0; step += 1) {
    const point = points[step];
    if (point !== null && traded(point, HIGH) && point.avgHighPrice >= sell) left -= Math.min(left, point.highPriceVolume * share);
  }
  left = Math.ceil(left - 1e-9);
  const lowAtEnd = points.findLast((point) => point !== null && point.avgLowPrice > 0)?.avgLowPrice ?? buy * UNSOLD_VALUE;
  const profit = (bought - left) * netSell(sell, taxed) + left * netSell(Math.floor(lowAtEnd), taxed) - bought * buy;
  return { profit, bought, left };
}

// row: a row of signals.js. points: its last 24 hours, as parseTimeseries() gives them. budget,
// maxPerItem: the player's (Infinity where there is none). limitLeft: what is left of the buy limit; the
// row's own where not given. → null where the item has not traded on both sides in the last two hours,
// else the plan and how its tries ended:
// { buy, sell, netPerUnit, roi, tax, quantity, bound, share, capital, potentialProfit, expectedProfit, atRisk,
//   hours: { buy, sell }, volumePerHour: { low, high }, trend,
//   tries, wins, kept, traded, filled, soldOut }
// bound: what held the quantity back (boundOf). share: of the trades of others that was counted on.
// tries: how many were made; wins: those that ended with a profit; kept: what they made on average, as a
// share of the profit planned now, each try held to 1 at the most and one that had no profit to plan for
// counted as 0 (0 as well where there is no profit now, which nothing is a share of); traded: the tries that did plan one; filled: how much of the quantity those bought; soldOut: how
// many of those sold everything. trend: see trendOf().
export function checkTrade({ row, points, now, budget = Infinity, maxPerItem = Infinity, risk, limitLeft = row.limitLeft }) {
  const day = dayOf(points, now);
  const first = day.findIndex((point) => point !== null);
  if (first === -1) return null;
  const history = day.slice(first);
  const plan = pricesOf(history, risk, row.held);
  if (plan === null) return null;

  const taxed = { exempt: row.exempt };
  const volumePerHour = { low: perHour(history, LOW), high: perHour(history, HIGH) };
  const netPerUnit = scenarioProfit(plan.buy, plan.sell, taxed);
  const share = shareOf(netPerUnit);
  const bounds = { price: plan.buy, budget, limit: limitLeft, maxPerItem };
  const quantity = realisticQuantity({ ...volumePerHour, ...bounds, share });
  const potentialProfit = netPerUnit * quantity;

  let tries = 0;
  let wins = 0;
  let kept = 0;
  let planned = 0;
  let filled = 0;
  let soldOut = 0;
  for (let start = FIRST_TRY; start + WINDOW <= history.length; start += TRY_EVERY) {
    tries += 1;
    const then = quantity < 1 ? null : pricesOf(history.slice(0, start), risk);
    const net = then === null ? 0 : scenarioProfit(then.buy, then.sell, taxed);
    if (net <= 0) continue;
    const { profit, bought, left } = playOut(history.slice(start, start + WINDOW), then, quantity, share, taxed);
    planned += 1;
    filled += bought / quantity;
    if (bought > 0 && left === 0) soldOut += 1;
    if (profit > 0) wins += 1;
    if (potentialProfit > 0) kept += Math.min(1, profit / potentialProfit);
  }

  const keptShare = tries > 0 ? kept / tries : 0;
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
    expectedProfit: potentialProfit > 0 ? Math.round(potentialProfit * keptShare) : potentialProfit,
    atRisk: Math.max(0, plan.buy - netSell(Math.floor(Math.min(row.lowNow, lastPrice(history, LOW) ?? Infinity)), taxed)) * quantity,
    hours: fillHours(quantity, volumePerHour.low, volumePerHour.high, share),
    volumePerHour,
    trend: trendOf(history),
    tries,
    wins,
    kept: keptShare,
    traded: planned,
    filled: planned > 0 ? filled / planned : 0,
    soldOut,
  };
}
