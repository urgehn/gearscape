// Which trade to recommend, if any. The rows of the ranking (signals.js) are a first guess; the best few
// are checked against their own last 24 hours (check.js), and only one that passes every demand here can
// be the best trade right now or one of the alternatives. Where none passes, that is the answer: a
// margin on paper is mostly no good trade (the design of 2.0, section 3).

import { formatNumber } from '../format.js';
import { DEMANDS, FALLING, USABLE_MS, atLeast, checkedConfidence, lowerLevel } from './confidence.js';
import { CAPITAL_COST } from './rules.js';

// How many rows are checked: each costs one request for a price history.
export const SHORTLIST = 12;
const ALTERNATIVES = 3;
const MIN_TRIES = 20;

const NONE_OPEN = new Set();

// The rows worth a check, best first. open: the ids of the items the player has an open trade in.
export function shortlist(rows, { open = NONE_OPEN, size = SHORTLIST } = {}) {
  return rows.filter((row) => row.score > 0 && row.averaged && row.limitLeft !== 0 && !open.has(row.id)).slice(0, size);
}

// What a trade has to be worth at the least, in gp: half a percent of the budget, from 1,000 to 10,000.
export const leastWorth = (budget) => Math.min(10_000, Math.max(1_000, budget * 0.005));

// Why a trade is not recommended: [what is said of one, what is said where most of those checked fail by it].
const REFUSALS = Object.freeze({
  open: ['You already have an open trade in this item.', 'You already have open trades in them.'],
  budget: ['One costs more than your budget.', 'They cost more than your budget.'],
  limit: ['You have used up its buy limit for now.', 'You have used up their buy limits for now.'],
  unchecked: ['Its last 24 hours could not be checked.', 'Their last 24 hours could not be checked.'],
  silent: ['It has not traded on both sides in the last two hours.', 'They have not traded on both sides in the last two hours.'],
  unaveraged: ['It did not trade on both sides in the last few minutes, so its prices could not be checked.', 'They did not trade on both sides in the last few minutes, so their prices could not be checked.'],
  margin: ['At careful prices there is no profit left after tax.', 'At careful prices there was no profit left after tax.'],
  old: ['Its last trades are too old to go by.', 'Their last trades are too old to go by.'],
  falling: ['Its price is falling, so it may be worth less by the time you sell.', 'Their prices are falling, so they may be worth less by the time you sell.'],
  gap: ['The 5-minute average does not bear out its latest price.', 'Their 5-minute averages do not bear out their latest prices.'],
  history: ['It would not have held up: over the last 24 hours too few such trades made a profit, or too little of it was left.', 'They would not have held up over the last 24 hours: too few such trades made a profit, or too little of it was left.'],
  fill: ['It is not likely that all of it can be bought and sold in time.', 'It is not likely that they can be bought and sold in time.'],
  small: ['The profit to expect is too small for the money and the time.', 'The profit to expect was too small for the money and the time.'],
});

// What a checked trade is worth: the profit to expect less the charge for the money it ties up.
export const worthOf = (check) => check.expectedProfit - check.capital * CAPITAL_COST;

// What one costs: at the price of the plan where there is one, which can be above the last cheap sale.
const priceOf = (row, check) => check?.buy ?? row.buy;

function refusalOf(row, check, labels, { budget, open }) {
  if (open.has(row.id)) return 'open';
  if (row.limitLeft === 0) return 'limit';
  if (priceOf(row, check) > budget) return 'budget';
  if (check === undefined) return 'unchecked';
  if (check === null) return 'silent';
  if (!(check.netPerUnit > 0)) return 'margin';
  const { highAgeMs, lowAgeMs } = row.freshness;
  if (highAgeMs === null || lowAgeMs === null || Math.max(highAgeMs, lowAgeMs) > USABLE_MS) return 'old';
  if (!row.averaged) return 'unaveraged';
  if (check.quantity < 1) return 'fill';
  if (check.tries < MIN_TRIES || check.wins / check.tries < DEMANDS.medium.won || check.kept < DEMANDS.medium.kept) return 'history';
  if (check.trend <= FALLING) return 'falling';
  if (!atLeast(labels.fill.level, 'medium')) return 'fill';
  // The day was good enough and the price holds: what is left to lower the label is the gap.
  if (!atLeast(labels.profit.level, 'medium')) return 'gap';
  return worthOf(check) < leastWorth(budget) ? 'small' : null;
}

// The verdict on one item. check: what checkTrade() gave, undefined where it could not be made.
// → { good, code, text, profitConfidence, fillConfidence }; code and text say why not, null for a good one.
export function judge(row, check, { budget = Infinity, open = NONE_OPEN } = {}) {
  const labels = check
    ? checkedConfidence({ ages: { high: row.freshness.highAgeMs, low: row.freshness.lowAgeMs }, gap: row.gap, averaged: row.averaged, limit: row.geLimit, limitLeft: row.limitLeft, affordable: priceOf(row, check) <= budget }, check)
    : { profit: row.profitConfidence, fill: row.fillConfidence };
  const code = refusalOf(row, check, labels, { budget, open });
  return { good: code === null, code, text: code === null ? null : REFUSALS[code][0], profitConfidence: labels.profit, fillConfidence: labels.fill };
}

const gp = (value) => `${formatNumber(value)} gp`;
// "45 min", "2 h", "1 h 30 min": the player plans by it, so it is not cut down to whole hours.
function hoursText(hours) {
  const minutes = Math.max(1, Math.ceil(hours * 60 - 1e-6));
  const rest = minutes % 60;
  return [...(minutes >= 60 ? [`${Math.floor(minutes / 60)} h`] : []), ...(rest > 0 ? [`${rest} min`] : [])].join(' ');
}

// Why it is so many and no more.
const SIZES = Object.freeze({
  limit: 'is all its buy limit lets you buy now',
  own: 'is the most of one item you have set',
  budget: 'is what your budget covers',
  market: 'is about what one player can hope to get of that in a few hours',
});

function whyOf(check) {
  const { netPerUnit, roi, volumePerHour, quantity, bound } = check;
  return [
    `It leaves about ${gp(netPerUnit)} on each after tax, ${(roi * 100).toFixed(1)}% of what you pay.`,
    `About ${formatNumber(volumePerHour.low)} are sold and ${formatNumber(volumePerHour.high)} bought an hour. ${formatNumber(quantity)} ${SIZES[bound]}.`,
  ];
}

function risksOf(row, check, labels) {
  const bad = [...labels.profit.factors, ...labels.fill.factors].filter(({ good }) => !good).map(({ text }) => `${text}.`);
  return [
    ...bad,
    ...(check.atRisk > 0 ? [`If you had to sell everything at once, you would lose about ${gp(check.atRisk)}.`] : []),
    ...(row.limitLeft !== null && row.limitLeft < row.geLimit ? [`You have bought ${formatNumber(row.geLimit - row.limitLeft)} of its buy limit of ${formatNumber(row.geLimit)} already.`] : []),
    'Prices can move before your offers fill.',
  ];
}

// A trade as the page and the alerts show it: the plan and the estimate of the check, with both labels.
export function describeTrade(row, check, verdict) {
  const labels = { profit: verdict.profitConfidence, fill: verdict.fillConfidence };
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    exempt: row.exempt,
    watched: row.watched,
    geLimit: row.geLimit,
    limitLeft: row.limitLeft,
    freshness: row.freshness,
    ...check,
    worth: worthOf(check),
    profitConfidence: verdict.profitConfidence,
    fillConfidence: verdict.fillConfidence,
    confidence: lowerLevel(verdict.profitConfidence.level, verdict.fillConfidence.level),
    timeText: check.hours.buy === null || check.hours.sell === null ? null : `${hoursText(check.hours.buy)} to buy, ${hoursText(check.hours.sell)} to sell`,
    why: whyOf(check),
    risks: risksOf(row, check, labels),
  };
}

const NOTHING_LISTED = 'No item within your budget and filters looks good enough right now. Items you already trade in, or whose buy limit you have used up, are left out.';
const NOT_CHECKED = 'The price history of the best candidates could not be fetched, so none of them can be recommended.';

function reasonOf(refused, checked) {
  const [code] = Object.entries(refused).toSorted((a, b) => b[1] - a[1])[0];
  return `${checked === 1 ? 'One candidate was' : `${formatNumber(checked)} candidates were`} checked, and none is good enough. ${REFUSALS[code][checked === 1 ? 0 : 1]}`;
}

const chosenFrom = (checked) => (checked === 1
  ? 'It is the one item that was checked, and it passed.'
  : `It came out best of the ${formatNumber(checked)} items checked against their last 24 hours.`);

// rows: the ranking. checks: Map of item id to what checkTrade() gave; an id of the short list that is not
// in it could not be checked.
// → { state: 'ready' | 'none' | 'unavailable', best, alternatives, checked, refused: { [code]: count }, reason }
export function pickTrades({ rows, checks, open = NONE_OPEN, budget = Infinity }) {
  const candidates = shortlist(rows, { open });
  const refused = {};
  const good = [];
  for (const row of candidates) {
    const check = checks.get(row.id);
    const verdict = judge(row, check, { budget, open });
    if (verdict.good) good.push(describeTrade(row, check, verdict));
    else if (verdict.code !== 'unchecked') refused[verdict.code] = (refused[verdict.code] ?? 0) + 1;
  }
  const checked = candidates.filter((row) => checks.has(row.id)).length;
  const [first = null, ...rest] = good.toSorted((a, b) => b.worth - a.worth || a.id - b.id);
  const best = first && { ...first, why: [chosenFrom(checked), ...first.why] };
  const answer = { best, alternatives: rest.slice(0, ALTERNATIVES), checked, refused };
  if (best !== null) return { state: 'ready', ...answer, reason: null };
  if (candidates.length === 0) return { state: 'none', ...answer, reason: NOTHING_LISTED };
  if (checked === 0) return { state: 'unavailable', ...answer, reason: NOT_CHECKED };
  return { state: 'none', ...answer, reason: reasonOf(refused, checked) };
}
