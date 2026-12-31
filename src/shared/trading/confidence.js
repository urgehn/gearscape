// How far a trade can be trusted, as two labels: whether there is a profit in it at all (profit), and
// whether the quantity can be both bought and sold (fill). Each comes with what speaks for it and
// against it, in words the page shows as they are. A label is a reading of past trades, never a promise.
//
// → { level: 'high' | 'medium' | 'low', factors: [{ good: boolean, text }] }

import { formatDuration, formatNumber } from '../format.js';
import { isTight } from './rules.js';

const LEVELS = ['low', 'medium', 'high'];
const MINUTE_MS = 60 * 1000;
export const FRESH_MS = 10 * MINUTE_MS;
export const USABLE_MS = 30 * MINUTE_MS;
// Fewer trades an hour than this on one side say little of the next hour.
const THIN_VOLUME = 30;
// One side trading more than this many times as much as the other.
const LOPSIDED = 5;
// The 5-minute averages leave less than half of the margin of the latest prices.
const WIDE_GAP = 0.5;
// The last trade on a side may be this old for an item to be recommended. An offer waits for hours anyway, and its
// price is one of the last day, but after a longer silence nobody knows what the item costs now.
export const OLD_MS = 2 * 60 * MINUTE_MS;
// The price is this far below what it was before: a trade that buys now buys into a fall. The check
// against the last week cannot see that, since its tries began before the fall did.
export const FALLING = -0.03;

// What the check against the last week has to give for a label. won: of the tries that bought something, those that made a
// profit. kept: of the profit planned now, what all tries made on average. acted: of all tries, those that bought
// something. sold: of those, the ones that sold everything again. Walked forward over the week to 30 December 2026, trades
// that met the lower ones made 96% of what was expected of them, and 9 in 10 a profit (docs/DATA-SOURCES.md).
export const DEMANDS = Object.freeze({
  high: Object.freeze({ won: 0.9, kept: 0.4, acted: 0.8, sold: 0.8 }),
  medium: Object.freeze({ won: 0.7, kept: 0.1, acted: 0.5, sold: 0.5 }),
});

export const atLeast = (level, wanted) => LEVELS.indexOf(level) >= LEVELS.indexOf(wanted);
export const lowerLevel = (a, b) => (atLeast(a, b) ? b : a);
const stepDown = (level) => LEVELS[Math.max(0, LEVELS.indexOf(level) - 1)];

const factor = (good, text) => ({ good, text });
const percent = (share) => `${Math.round(share * 100)}%`;
const UNCHECKED = factor(false, 'Its last week has not been checked');

// --- What both readings share -------------------------------------------------------------------

// ages: { high, low } in ms, null where the time of the last trade is not known.
function ageFactor({ high, low }) {
  if (high === null || low === null) return factor(false, 'When it last traded is not known');
  const worst = Math.max(high, low);
  return worst <= USABLE_MS
    ? factor(worst <= FRESH_MS, `Both sides have traded within the last ${worst < MINUTE_MS ? 'minute' : formatDuration(worst)}`)
    : factor(false, `One side last traded ${formatDuration(worst)} ago`);
}

const worstAge = ({ high, low }) => (high === null || low === null ? Infinity : Math.max(high, low));

// gap: null where the latest prices leave no profit, and there is nothing to compare.
const gapFactor = (gap) => (gap >= WIDE_GAP
  ? factor(false, 'The 5-minute average leaves less than half of the profit the latest price shows')
  : factor(true, 'The latest price and the 5-minute average agree'));

const timesAsMany = (low, high) => (Math.min(low, high) > 0 ? Math.max(low, high) / Math.min(low, high) : Infinity);
function averagesFactors(averaged, gap) {
  if (!averaged) return [factor(false, 'It has no 5-minute average on both sides, so its latest prices could not be checked')];
  return gap === null ? [] : [gapFactor(gap)];
}
const lopsided = (low, high) => timesAsMany(low, high) > LOPSIDED;
// Which side is the slow one tells the player where the wait will be.
function sidesFactor(low, high) {
  if (Math.min(low, high) === 0) return factor(false, `Nobody ${high === 0 ? 'bought' : 'sold'} any in that time`);
  return factor(false, `${high < low ? 'Selling' : 'Buying'} may take long: the other side trades ${formatNumber(timesAsMany(low, high))} times as many`);
}
// Why not even one can be counted on.
function emptyFactor(limitLeft, affordable) {
  if (limitLeft === 0) return factor(false, 'You have used up its buy limit for now');
  return factor(false, affordable ? 'It trades too rarely to count on buying and selling even one' : 'One costs more than your budget');
}
const limitFactor = factor(false, 'The buy limit is not known');
const tightFactor = factor(false, 'There is only 1 gp in it, so you cannot offer more than others do: your offer waits behind theirs');

// --- From the lists of all items ----------------------------------------------------------------

// ages, gap: as above. averaged: both sides have a 5-minute average of their own. hourNet: the profit per
// item at prices also held to those of the last hour. low, high: units an hour on each side, null where
// not known. quantity: the realistic one. limit: the buy limit, or null; limitLeft: what is left of it.
// affordable: whether the budget covers one. tight: whether the profit is too small to outbid anyone.
export function listConfidence({ ages, gap, averaged, hourNet, low, high, quantity, limit, limitLeft = limit, affordable = true, tight = false }) {
  const volumes = low !== null && high !== null;
  const doubted = !averaged || worstAge(ages) > USABLE_MS || gap >= WIDE_GAP || (volumes && !(hourNet > 0));
  const profit = [
    ageFactor(ages),
    ...averagesFactors(averaged, gap),
    ...(volumes ? [factor(hourNet > 0, hourNet > 0 ? 'There is a profit in it at the prices of the last hour too' : 'At the prices of the last hour there is no profit in it')] : []),
    UNCHECKED,
  ];
  return {
    profit: { level: doubted ? 'low' : 'medium', factors: profit },
    fill: listFill({ volumes, low, high, quantity, limit, limitLeft, affordable, tight }),
  };
}

function listFill({ volumes, low, high, quantity, limit, limitLeft, affordable, tight }) {
  if (!volumes) return { level: 'low', factors: [factor(false, 'How much it trades is not known yet')] };
  const slower = Math.min(low, high);
  const thin = slower < THIN_VOLUME;
  const factors = [
    quantity < 1
      ? emptyFactor(limitLeft, affordable)
      : factor(!thin, `${thin ? 'Only' : 'About'} ${formatNumber(slower)} an hour trade on the slower side`),
    ...(slower > 0 && lopsided(low, high) ? [sidesFactor(low, high)] : []),
    ...(quantity >= 1 && tight ? [tightFactor] : []),
    ...(limit === null ? [limitFactor] : []),
    UNCHECKED,
  ];
  return { level: quantity < 1 || thin || lopsided(low, high) ? 'low' : 'medium', factors };
}

// --- From the check against the last week (check.js) ----------------------------------------------

function levelOf(meets) {
  if (meets(DEMANDS.high)) return 'high';
  return meets(DEMANDS.medium) ? 'medium' : 'low';
}

const shareIn = (part, whole) => (whole > 0 ? part / whole : 0);

// How the tries of the check ended, as the shares the demands are made of.
export const sharesOf = ({ tries, acted, wins, kept, soldOut }) => ({ won: shareIn(wins, acted), kept, acted: shareIn(acted, tries), sold: shareIn(soldOut, acted) });

// ages, averaged, limit, limitLeft: of the row (signals.js). check: what checkTrade() gives.
export function checkedConfidence({ ages, averaged = true, limit, limitLeft = limit, affordable = true }, check) {
  const { tries, acted, wins, kept, soldOut, volumePerHour: { low, high }, trend, quantity, netPerUnit } = check;
  const shares = sharesOf(check);
  const age = worstAge(ages);

  let profit = levelOf((demand) => shares.won >= demand.won && kept >= demand.kept);
  if (age > OLD_MS) profit = 'low';
  else if (age > FRESH_MS || !averaged) profit = lowerLevel(profit, 'medium');
  if (trend <= FALLING) profit = stepDown(profit);

  let fill = quantity < 1 ? 'low' : levelOf((demand) => shares.acted >= demand.acted && shares.sold >= demand.sold);
  if (limit === null || isTight(netPerUnit) || lopsided(low, high)) fill = lowerLevel(fill, 'medium');

  return {
    profit: { level: profit, factors: [
      factor(shares.won >= DEMANDS.medium.won, `Of ${formatNumber(acted)} such trades in the last week, ${formatNumber(wins)} would have made a profit`),
      ...(netPerUnit > 0 ? [factor(kept >= DEMANDS.medium.kept, kept < 0 ? 'On average they lost money' : `On average they made ${percent(kept)} of the profit planned now`)] : []),
      ageFactor(ages),
      ...averagesFactors(averaged, null),
      ...(trend <= FALLING ? [factor(false, `The price is falling: ${percent(-trend)} lower than it was`)] : []),
    ] },
    fill: { level: fill, factors: [
      ...(quantity < 1 ? [emptyFactor(limitLeft, affordable)] : [
        factor(shares.acted >= DEMANDS.medium.acted, `An offer at this kind of price was met in ${formatNumber(acted)} of ${formatNumber(tries)} tries`),
        factor(shares.sold >= DEMANDS.medium.sold, `Everything was sold again in time in ${formatNumber(soldOut)} of those ${formatNumber(acted)}`),
      ]),
      ...(lopsided(low, high) ? [sidesFactor(low, high)] : []),
      ...(quantity >= 1 && netPerUnit > 0 && isTight(netPerUnit) ? [tightFactor] : []),
      ...(limit === null ? [limitFactor] : []),
    ] },
  };
}
