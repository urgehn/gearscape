// Which trades the player is told of while GE Trading is not on screen, and in what words. Only trades
// that pass every demand of the recommendation (best.js) come here; the limits below are the player's
// own on top of those. Pure: the timer and the notification are the main process's (main/trading/alerts.js).

import { formatDuration, formatNumber } from '../format.js';
import { atLeast } from './confidence.js';

export const ALERT_MINUTES = Object.freeze([15, 30, 60]);
export const ALERT_CONFIDENCE = Object.freeze(['medium', 'high']);

// minutes: how often is looked. minRoi: a share, as in the trading preferences. minVolume: trades an
// hour on the side that trades least.
export const ALERT_DEFAULTS = Object.freeze({ enabled: false, minutes: 30, minProfit: 0, minRoi: 0, minConfidence: 'medium', minVolume: 0 });

// The same item is told of again after this long, or as soon as it is this much better.
export const REPEAT_MS = 4 * 60 * 60 * 1000;
export const BETTER = 1.25;

const isAmount = (value) => Number.isFinite(value) && value >= 0;
const CHECKS = Object.freeze({
  enabled: (value) => typeof value === 'boolean',
  minutes: (value) => ALERT_MINUTES.includes(value),
  minProfit: isAmount,
  minRoi: isAmount,
  minConfidence: (value) => ALERT_CONFIDENCE.includes(value),
  minVolume: isAmount,
});

// Whether `value` is a complete bundle: the settings store does not merge a part into what it holds.
export function isAlertSettings(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(CHECKS).every(([field, isValid]) => isValid(value[field]));
}

// The known fields of a bundle alone.
export const keepAlertSettings = (value) => Object.freeze(Object.fromEntries(Object.keys(CHECKS).map((field) => [field, value[field]])));

// settings: what settings.get() answers (or nothing). → a bundle shaped as ALERT_DEFAULTS, each field
// that is not valid read as its default.
export function readAlertSettings(settings) {
  const stored = settings?.tradingAlerts;
  return Object.fromEntries(Object.entries(CHECKS).map(([field, isValid]) => [field, isValid(stored?.[field]) ? stored[field] : ALERT_DEFAULTS[field]]));
}

const slowSide = ({ volumePerHour: { low, high } }) => Math.min(low, high);

// trades: as describeTrade() gives them, best first. told: { [item id]: { at, expectedProfit } }, what
// was told of before. → those to tell of now
export function tradesToTell(trades, settings, told, now) {
  if (!settings.enabled) return [];
  return trades.filter((trade) => {
    if (trade.expectedProfit < settings.minProfit || trade.roi < settings.minRoi || slowSide(trade) < settings.minVolume) return false;
    if (!atLeast(trade.confidence, settings.minConfidence)) return false;
    const before = told[trade.id];
    if (before === undefined) return true;
    const since = now - before.at;
    return since < 0 || since >= REPEAT_MS || trade.expectedProfit >= before.expectedProfit * BETTER;
  });
}

// → { title, body }: a line each for what to do, how sure it is, how fresh it is and what can go wrong.
export function alertText(trade) {
  const { highAgeMs, lowAgeMs } = trade.freshness;
  return {
    title: `${trade.name}: about ${formatNumber(trade.expectedProfit)} gp expected`,
    body: [
      `Buy ${formatNumber(trade.quantity)} at ${formatNumber(trade.buy)} or less, sell at ${formatNumber(trade.sell)}.`,
      `Profit confidence ${trade.profitConfidence.level}, fill confidence ${trade.fillConfidence.level}.`,
      `About ${formatNumber(slowSide(trade))} trades an hour. Last trades up to ${formatDuration(Math.max(highAgeMs, lowAgeMs))} old.`,
      `Risk: ${trade.risks[0]}`,
    ].join('\n'),
  };
}
