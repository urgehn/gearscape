// What the player is told of while GearScape runs, and in what words: a trade that passes every demand of the recommendation
// (best.js), a price that fell unusually far, and one that has steadied after such a fall (drops.js). The limits below are the
// player's own on top of those. A fall is never worded as a reason to buy. Pure: the timer and the notification are the main
// process's (main/trading/alerts.js).

import { formatGp, formatNumber } from '../format.js';
import { atLeast } from './confidence.js';

export const ALERT_MINUTES = Object.freeze([15, 30, 60]);
export const ALERT_CONFIDENCE = Object.freeze(['medium', 'high']);

// On until the player turns them off. minutes: how often is looked. drops: whether falls are told of as well. minProfit: of the
// profit to expect. minRoi: a share, as in the trading preferences. minVolume: trades an hour on the side that trades least.
export const ALERT_DEFAULTS = Object.freeze({ enabled: true, drops: true, minutes: 15, minProfit: 0, minRoi: 0, minConfidence: 'medium', minVolume: 0 });

// An item is told of once for as long as it stays what it was told as. Once it was gone in between, it is told of again after
// this long: a flip when its buy limit is new, a fall a day later.
export const REPEAT_MS = 4 * 60 * 60 * 1000;
export const DROP_REPEAT_MS = 24 * 60 * 60 * 1000;

const isAmount = (value) => Number.isFinite(value) && value >= 0;
const isSwitch = (value) => typeof value === 'boolean';
const CHECKS = Object.freeze({
  enabled: isSwitch,
  drops: isSwitch,
  minutes: (value) => ALERT_MINUTES.includes(value),
  minProfit: isAmount,
  minRoi: isAmount,
  minConfidence: (value) => ALERT_CONFIDENCE.includes(value),
  minVolume: isAmount,
});
// A field that came later: a bundle stored without it is whole, and has its default.
const LATER = Object.freeze(['drops']);

// Whether `value` is a complete bundle: the settings store does not merge a part into what it holds.
export function isAlertSettings(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(CHECKS).every(([field, isValid]) => isValid(value[field]) || (LATER.includes(field) && value[field] === undefined));
}

// settings: what settings.get() answers (or nothing). → a bundle shaped as ALERT_DEFAULTS, each field
// that is not valid read as its default.
export function readAlertSettings(settings) {
  const stored = settings?.tradingAlerts;
  return Object.fromEntries(Object.entries(CHECKS).map(([field, isValid]) => [field, isValid(stored?.[field]) ? stored[field] : ALERT_DEFAULTS[field]]));
}

// The known fields of a bundle alone, each one there.
export const keepAlertSettings = (value) => Object.freeze(readAlertSettings({ tradingAlerts: value }));

const slowSide = ({ volumePerHour: { low, high } }) => Math.min(low, high);
// A clock that was set back past what was told says nothing of how long ago that was.
const isOver = (before, ms, now) => now - before.at < 0 || now - before.at >= ms;

// --- What was told -------------------------------------------------------------------------------

// told: { [item id]: { kind, at, gone } }, of flips and of falls apart. → the same with `gone` set for those that are not among
// `current` any more, as trades or as falls of that kind.
export function stillTold(told, current) {
  const there = new Set(current.map(({ id, kind }) => `${id} ${kind ?? 'flip'}`));
  return Object.fromEntries(Object.entries(told).map(([id, entry]) => [id, { ...entry, gone: entry.gone || !there.has(`${id} ${entry.kind}`) }]));
}

export const asTold = (told, { id, kind = 'flip' }, now) => ({ ...told, [id]: { kind, at: now, gone: false } });

// trades: as describeTrade() gives them, best first. told: of flips. → those to tell of now
export function tradesToTell(trades, settings, told, now) {
  if (!settings.enabled) return [];
  return trades.filter((trade) => {
    if (trade.expectedProfit < settings.minProfit || trade.roi < settings.minRoi || slowSide(trade) < settings.minVolume) return false;
    if (!atLeast(trade.confidence, settings.minConfidence)) return false;
    const before = told[trade.id];
    return before === undefined || (before.gone && isOver(before, REPEAT_MS, now));
  });
}

// drops: as describeDrop() gives them. told: of falls. → those to tell of now. A price that falls again after it was called
// steady is always told of; anything else about the same item waits.
export function dropsToTell(drops, settings, told, now) {
  if (!settings.enabled || !settings.drops) return [];
  return drops.filter((drop) => {
    if (slowSide(drop) < settings.minVolume) return false;
    if (drop.kind === 'steady' && (drop.expectedProfit < settings.minProfit || drop.roi < settings.minRoi)) return false;
    const before = told[drop.id];
    if (before === undefined) return true;
    if (before.kind !== drop.kind) return drop.kind === 'falling' || isOver(before, REPEAT_MS, now);
    return before.gone && isOver(before, DROP_REPEAT_MS, now);
  });
}

// --- The words -----------------------------------------------------------------------------------

const gp = (value) => `${formatGp(value)} gp`;
const percent = (share) => `${(share * 100).toFixed(1)}%`;
const whole = (share) => `${Math.round(share * 100)}%`;
const RISK_WORDS = { low: 'Low risk', medium: 'Medium risk', high: 'High risk' };
const tradesAnHour = (subject) => `About ${formatNumber(slowSide(subject))} trades an hour`;

const TITLES = {
  flip: (trade) => `${trade.name}: about ${gp(trade.expectedProfit)} expected`,
  falling: (drop) => `${drop.name} fell ${whole(drop.fall)} and is still falling`,
  steady: (drop) => `${drop.name} has steadied after falling ${whole(drop.fall)}`,
};
const deal = ({ quantity, buy, sell, netPerUnit }) => `Buy ${formatNumber(quantity)} at ${formatNumber(buy)} or less, sell at ${formatNumber(sell)}: ${formatNumber(netPerUnit)} on each after tax.`;
const LINES = {
  flip: (trade) => [
    deal(trade),
    `If all of it sells: ${gp(trade.potentialProfit)}. ROI ${percent(trade.roi)}.`,
    `${tradesAnHour(trade)}. ${RISK_WORDS[trade.riskLevel.level]}: ${trade.riskLevel.why}`,
  ],
  falling: (drop) => [
    `From about ${formatNumber(drop.before)} to ${formatNumber(drop.price)} gp within two days.`,
    'Not a reason to buy. GearScape tells you if it steadies.',
    `${tradesAnHour(drop)}. High risk.`,
  ],
  steady: (drop) => [
    `A possible buy. ${deal(drop)}`,
    `If it climbs halfway back: ${gp(drop.potentialProfit)}. Count on about ${gp(drop.expectedProfit)}. ROI ${percent(drop.roi)}.`,
    `${tradesAnHour(drop)}. High risk: it can fall again.`,
  ],
};

// → { title, body }: what a notification of the computer holds.
export function alertText(subject) {
  const kind = subject.kind ?? 'flip';
  return { title: TITLES[kind](subject), body: LINES[kind](subject).join('\n') };
}

// What is shown in GearScape itself: the same words with every figure, null where there is none to give.
// → { key, kind, itemId, name, icon, at, title, buy, sell, netPerUnit, quantity, capital, expectedProfit, potentialProfit, roi,
//     volumePerHour, riskLevel: { level, why }, reason }
export function alertOf(subject, at) {
  const { id, kind = 'flip', name, icon = null, buy, sell, netPerUnit, quantity, capital, expectedProfit, potentialProfit, roi, volumePerHour, riskLevel, why } = subject;
  return {
    key: `${kind}-${id}-${at}`, kind, itemId: id, name, icon, at, title: alertText(subject).title,
    buy, sell, netPerUnit, quantity, capital, expectedProfit, potentialProfit, roi, volumePerHour, riskLevel, reason: why.join(' '),
  };
}
