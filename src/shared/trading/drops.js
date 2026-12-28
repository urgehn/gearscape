// Items whose price fell unusually far in a day, and whether the fall has stopped. A fall is never a reason to buy: while the
// price goes down there is nothing to do but wait, and only where it has stood still for hours is a price to buy at named at
// all, with what the trade brings where the price comes back part of the way.
//
// It rests on past trades alone. Why a price fell, an update of the game above all, is not in them, and a price that has
// stood still can fall again. Pure: no clock and no I/O.

import { formatGp, formatNumber } from '../format.js';
import { roi, scenarioProfit } from '../ge.js';
import { midPrice } from '../prices.js';
import { SHARE, fillHours } from './rules.js';
import { budgetOf, describeItem, maxPerItemOf } from './signals.js';

const HOUR_S = 3600;
// The price is compared over blocks of six hours, in each of which most items trade on both sides.
const BLOCK_HOURS = 6;
const DAY_BLOCKS = 24 / BLOCK_HOURS;
// A fall counts from the highest block between one and two days ago.
const BEFORE_BLOCKS = Object.freeze([4, 5, 6, 7, 8]);
// Unusual: this much, and this many times what the item moves in a day.
export const LEAST_FALL = 0.08;
export const TIMES_USUAL = 3;
// So many moves of a day are needed to say what is usual.
const LEAST_MOVES = 6;
// The fall has stopped where the last six hours are no more than this below the six before, and the last two hours no more
// than NEW_LOW below those.
const STILL = 0.005;
const NEW_LOW = 0.01;
// Of the way back, how much the price to sell at counts on.
const WAY_BACK = 0.5;
// What such trades kept of the profit at that price. Looked up on 28 December 2026 over the 30 days before, for the 400 items
// that traded for the most gp: see docs/DATA-SOURCES.md. One month of one market, so it is put lower than it came out.
export const REBOUND_KEPT = 0.2;
// Buying may take this long and selling this long: days, not the hours of a flip.
const BUY_WITHIN_HOURS = 8;
const SELL_WITHIN_HOURS = 24;
// Fewer trades a block than this on one side say nothing of a price.
const LEAST_TRADES = 6;
// The day-old prices of all items are of a few hours only, so the first look asks for less than the check of an item does.
const FIRST_LOOK_FALL = 0.06;
const FIRST_LOOK_REACH = 0.5;
// How many items are checked: each costs one request for a price history.
export const DROPS_CHECKED = 8;

// The average of each side over the points of a stretch, by how many traded. → { high, low, traded } or null
function levelOf(points) {
  const side = (price, volume) => {
    const sold = points.filter((point) => point[price] > 0 && point[volume] > 0);
    const units = sold.reduce((sum, point) => sum + point[volume], 0);
    return units === 0 ? null : { price: sold.reduce((sum, point) => sum + point[price] * point[volume], 0) / units, units };
  };
  const [high, low] = [side('avgHighPrice', 'highPriceVolume'), side('avgLowPrice', 'lowPriceVolume')];
  return high === null || low === null ? null : { middle: (high.price + low.price) / 2, slower: Math.min(high.units, low.units) };
}

const median = (values) => values.toSorted((a, b) => a - b)[values.length >> 1] ?? null;

// points: the last days of an item as parseTimeseries() gives them, in steps of six hours at most, of a week or longer.
// → null where it did not fall unusually far, or trades too rarely to say so, else
// { state: 'falling' | 'steady', fall: share, usual: share, before, price: the middle prices of then and now,
//   volumePerHour: { low, high }: how many traded an hour on each side over the last day }
export function dropOf({ points, now }) {
  const end = now / 1000;
  const between = (from, to) => levelOf(points.filter(({ timestamp }) => timestamp > end - from * HOUR_S && timestamp <= end - to * HOUR_S));
  const oldest = points.length === 0 ? 0 : Math.floor((end - points[0].timestamp) / HOUR_S / BLOCK_HOURS) + 1;
  // Block 0 is the last six hours.
  const blocks = Array.from({ length: oldest }, (_, i) => between((i + 1) * BLOCK_HOURS, i * BLOCK_HOURS));
  const [last, previous] = blocks;
  if (!last || last.slower < LEAST_TRADES) return null;
  const before = Math.max(0, ...BEFORE_BLOCKS.map((i) => blocks[i]?.middle ?? 0));
  if (before === 0) return null;
  // What it moves in a day, of the days before the fall.
  const moves = blocks.slice(DAY_BLOCKS).flatMap((block, i) => {
    const dayBefore = blocks[i + 2 * DAY_BLOCKS];
    return block && dayBefore ? [Math.abs(block.middle / dayBefore.middle - 1)] : [];
  });
  if (moves.length < LEAST_MOVES) return null;
  const usual = median(moves);
  const latest = between(2, 0)?.middle ?? last.middle;
  const price = Math.min(last.middle, latest);
  const fall = 1 - price / before;
  if (fall < Math.max(LEAST_FALL, TIMES_USUAL * usual)) return null;
  const stands = previous !== null && previous !== undefined && last.middle >= previous.middle * (1 - STILL) && latest >= last.middle * (1 - NEW_LOW);
  const lastDay = points.filter(({ timestamp }) => timestamp > end - 24 * HOUR_S);
  const perHour = (volume) => lastDay.reduce((sum, point) => sum + (point[volume] ?? 0), 0) / 24;
  return { state: stands ? 'steady' : 'falling', fall, usual, before, price, volumePerHour: { low: perHour('lowPriceVolume'), high: perHour('highPriceVolume') } };
}

// What a trade brings that buys at `buy` now and sells once the price is back part of the way. → null without a profit in it
function wayBack({ buy, before, price, volumePerHour: { low, high }, exempt, limitLeft, budget, maxPerItem }) {
  const sell = Math.floor(price + (before - price) * WAY_BACK);
  const netPerUnit = scenarioProfit(buy, sell, { exempt });
  const quantity = Math.floor(Math.min(low * SHARE * BUY_WITHIN_HOURS, high * SHARE * SELL_WITHIN_HOURS, limitLeft ?? Infinity, budget / buy, maxPerItem));
  return netPerUnit > 0 && quantity >= 1 ? { sell, netPerUnit, quantity, potentialProfit: netPerUnit * quantity } : null;
}

const percent = (share) => `${Math.round(share * 100)}%`;
const NOT_KNOWN = 'Why it fell is not in the prices. An update of the game can lower a price for good.';
const NO_PLAN = Object.freeze({ buy: null, sell: null, netPerUnit: null, roi: null, quantity: null, capital: null, expectedProfit: null, potentialProfit: null, hours: null });

// row: of describeItem(). drop: of dropOf(). → null where the way back would leave nothing for the player, else
// { kind: 'steady' | 'falling', id, name, icon, fall, before, price, volumePerHour, freshness, riskLevel: { level, why }, why: [text],
//   reach: the profit if all of it is sold halfway back up,
//   buy, sell, netPerUnit, roi, quantity, capital, expectedProfit, potentialProfit, hours }
// A price that still falls has null for every figure of a trade: there is none to make.
export function describeDrop({ row, drop, budget = Infinity, maxPerItem = Infinity }) {
  const { state: kind, fall, usual, before, price, volumePerHour } = drop;
  const back = wayBack({ ...drop, buy: row.buy, exempt: row.exempt, limitLeft: row.limitLeft, budget, maxPerItem });
  if (back === null) return null;
  const fell = `It fell ${percent(fall)} within two days, from about ${formatNumber(before)} to ${formatNumber(price)} gp. It usually moves ${percent(usual)} in a day.`;
  const about = { kind, id: row.id, name: row.name, icon: row.icon, fall, before, price, volumePerHour, freshness: row.freshness, reach: back.potentialProfit };
  if (kind === 'falling') {
    return { ...about, ...NO_PLAN, riskLevel: { level: 'high', why: NOT_KNOWN }, why: [fell, 'It is still falling, and that is not a reason to buy. GearScape looks again, and tells you if it steadies.'] };
  }
  return {
    ...about,
    buy: row.buy,
    ...back,
    roi: roi(row.buy, back.sell, { exempt: row.exempt }) ?? 0,
    capital: row.buy * back.quantity,
    expectedProfit: Math.round(back.potentialProfit * REBOUND_KEPT),
    hours: fillHours(back.quantity, volumePerHour.low, volumePerHour.high),
    riskLevel: { level: 'high', why: `It can fall again. ${NOT_KNOWN}` },
    why: [
      fell,
      'It has stopped falling and held for hours, so it may be a buy.',
      `The price to sell at is halfway back up, which can take days. All of it sold there brings ${formatGp(back.potentialProfit)} gp after tax. Count on much less: of 172 such falls in the month to 28 December 2026, 4 in 10 did not get there within three days and lost about 4% instead.`,
    ],
  };
}

// The items worth a look at their last days, by what they cost a day ago: [item id], those with the most in them first.
// before: { [id]: { high, low } }, the prices of a day ago. least: what a trade has to bring. open: the items the player has an
// open trade in. The rest is what describeItem() takes.
export function dropCandidates({ before, least = 0, open = new Set(), ...given }) {
  const [budget, maxPerItem] = [budgetOf(given.prefs), maxPerItemOf(given.prefs)];
  const found = [];
  for (const [key, then] of Object.entries(before ?? {})) {
    const hour = given.avg1h?.[key];
    if (!(hour?.avgHighPrice > 0) || !(hour?.avgLowPrice > 0) || open.has(Number(key))) continue;
    const [was, is] = [midPrice(then), (hour.avgHighPrice + hour.avgLowPrice) / 2];
    if (was === null || 1 - is / was < FIRST_LOOK_FALL) continue;
    const row = describeItem(Number(key), given);
    if (row === null || row.limitLeft === 0) continue;
    const back = wayBack({ buy: row.buy, before: was, price: is, volumePerHour: { low: row.volumeLow ?? 0, high: row.volumeHigh ?? 0 }, exempt: row.exempt, limitLeft: row.limitLeft, budget, maxPerItem });
    if (back !== null && back.potentialProfit >= least * FIRST_LOOK_REACH) found.push({ id: row.id, reach: back.potentialProfit });
  }
  return found.sort((a, b) => b.reach - a.reach || a.id - b.id).slice(0, DROPS_CHECKED).map(({ id }) => id);
}
