// How the price of gear moved, and what selling it would bring. Prices come in as the caller holds them,
// and nothing here keeps one. Unknown is null, never 0.

import { sellTax } from '../ge.js';
import { midPrice, priceOrNull } from '../prices.js';
import { isTaxExempt } from '../trading/exempt.js';
import { dayOf, daysBetween } from './days.js';

// A price that moved by less than this share is called stable.
export const FLAT = 0.01;

const toneOf = (share) => (share >= FLAT ? 'up' : share <= -FLAT ? 'down' : 'flat');

// → { gp, share, tone: 'up'|'down'|'flat' }, or null where either is unknown.
export function changeOf(before, after) {
  if (!Number.isFinite(before) || before <= 0 || !Number.isFinite(after)) return null;
  const gp = after - before;
  return { gp, share: gp / before, tone: toneOf(gp / before) };
}

// The sides of a price that are known in the other one too.
const sharedWith = (other, price) => Object.fromEntries(['high', 'low'].map((side) => [side, priceOrNull(other?.[side]) === null ? null : price?.[side]]));

// then, now: { high, low }, a side null where nobody traded at it. → how the price moved, as changeOf() gives it:
// the middle of both sides, or the one side known at both times. The high of then against the middle of now
// would show half of the spread as a fall. null where they have no side in common.
export const moveOf = (then, now) => changeOf(midPrice(sharedWith(now, then)), midPrice(sharedWith(then, now)));

// A share as it is read: "12%", "12.3%". Without a sign: the words beside it say which way.
export const percentOf = (share) => `${Math.round(Math.abs(share) * 1000) / 10}%`;

// The average of one side over several hours, by how many traded in each. A price without its count traded
// once at least.
function weighed(entries, price, volume) {
  let [worth, count] = [0, 0];
  for (const entry of entries) {
    if (priceOrNull(entry[price]) === null) continue;
    const traded = Math.max(1, entry[volume] ?? 1);
    worth += entry[price] * traded;
    count += traded;
  }
  return count > 0 ? worth / count : null;
}

const bothSides = (entries) => ({
  high: weighed(entries, 'avgHighPrice', 'highPriceVolume'),
  low: weighed(entries, 'avgLowPrice', 'lowPriceVolume'),
});

// hours: [{ [id]: { avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume } }], as parse1h() gives them.
// → { [id]: { high, low } }. An item that did not trade in any of them is left out: no price is not a stable one.
export function combineHours(hours) {
  const ids = new Set(hours.flatMap((hour) => Object.keys(hour)));
  const combined = [...ids].map((id) => [id, bothSides(hours.map((hour) => hour[id]).filter((entry) => entry !== undefined))]);
  return Object.fromEntries(combined.filter(([, price]) => midPrice(price) !== null));
}

// points: of parseTimeseries(), their times in seconds. → { high, low } of the points on that day, or on the
// nearest day with a price, `within` days off at most; null without one. Made to be given to moveOf().
export function priceNear(points, day, { within = 2 } = {}) {
  const traded = points
    .filter(({ avgHighPrice, avgLowPrice }) => (avgHighPrice ?? avgLowPrice) !== null)
    .map((point) => ({ point, off: Math.abs(daysBetween(day, dayOf(point.timestamp * 1000))) }));
  const nearest = Math.min(...traded.map(({ off }) => off));
  if (nearest > within) return null; // Infinity where nothing traded
  return bothSides(traded.filter(({ off }) => off === nearest).map(({ point }) => point));
}

// The periods the price history is asked for, by the days each is sure to hold: half a year can be 181 days,
// and the first day of a period is not whole.
const PERIODS = [['30d', 29], ['6m', 180]];

// → the shortest period with `day` in it. No history goes back further than a year.
export function lookbackFor(day, today) {
  const age = day === null ? 0 : daysBetween(day, today);
  return PERIODS.find(([, days]) => age <= days)?.[0] ?? '1y';
}

// price: a row of the latest prices, its times in seconds. now: ms.
// → { sell, tax, net, buyBack, loss, ageMs } of ONE item sold at once: what comes in after tax, what buying it
// back at once costs, the share of that lost on changing one's mind, and how old the sale is that the price
// comes from. null without such a sale; buyBack and loss are null where nobody has bought at once.
export function saleOf(price, { itemId, now }) {
  const sell = priceOrNull(price?.low);
  if (sell === null) return null;
  const buyBack = priceOrNull(price.high);
  const tax = sellTax(sell, { exempt: isTaxExempt(itemId) });
  const net = sell - tax;
  return {
    sell,
    tax,
    net,
    buyBack,
    loss: buyBack === null ? null : (buyBack - net) / buyBack,
    ageMs: Number.isFinite(price.lowTime) ? now - price.lowTime * 1000 : null,
  };
}
