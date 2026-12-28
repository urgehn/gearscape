// Which trade to recommend, if any. The rows of the ranking (signals.js) are a first guess; the best few
// are checked against their own last 24 hours (check.js), and only one that passes every demand here can
// be the best trade right now or one of the alternatives. Where none passes, that is the answer: a
// margin on paper is mostly no good trade (the design of 2.0, section 3).

import { formatGp, formatNumber } from '../format.js';
import { DEMANDS, FALLING, USABLE_MS, atLeast, checkedConfidence, lowerLevel } from './confidence.js';
import { CAPITAL_COST } from './rules.js';

// How many rows are checked: each costs one request for a price history, of which the app holds 50 at a time.
export const SHORTLIST = 36;
// A row can be worth a check where a full trade in it would bring this much of the least profit by the last hour alone, which
// may have been a quiet one.
const IN_REACH = 0.5;
const ALTERNATIVES = 3;
const MIN_TRIES = 20;

const NONE_OPEN = new Set();

const isWorthALook = (row, open) => row.score > 0 && row.averaged && row.limitLeft !== 0 && !open.has(row.id);

// The rows worth a check, those with the most profit in gp first. open: the ids of the items the player has an open trade in.
// least: the least profit of a trade: a row that cannot bring it takes no place from one that can.
export function shortlist(rows, { open = NONE_OPEN, least = 0, size = SHORTLIST } = {}) {
  return rows.filter((row) => isWorthALook(row, open) && (least === 0 || row.potentialProfit >= least * IN_REACH)).slice(0, size);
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
  unaveraged: ['It has no 5-minute average on both sides, so its latest prices could not be checked.', 'They have no 5-minute averages on both sides, so their latest prices could not be checked.'],
  margin: ['At careful prices there is no profit left after tax.', 'At careful prices there was no profit left after tax.'],
  old: ['Its last trades are too old to go by.', 'Their last trades are too old to go by.'],
  falling: ['Its price is falling, so it may be worth less by the time you sell.', 'Their prices are falling, so they may be worth less by the time you sell.'],
  gap: ['The 5-minute average does not bear out its latest price.', 'Their 5-minute averages do not bear out their latest prices.'],
  history: ['It would not have held up: over the last 24 hours too few such trades made a profit, or too little of it was left.', 'They would not have held up over the last 24 hours: too few such trades made a profit, or too little of it was left.'],
  fill: ['It is not likely that all of it can be bought and sold in time.', 'It is not likely that they can be bought and sold in time.'],
  small: ['The profit to expect is too small for the money and the time.', 'The profit to expect was too small for the money and the time.'],
  least: ['The profit to expect is below the least you want from a trade.', 'The profit to expect was below the least you want from a trade.'],
});

// What a checked trade is worth: the profit to expect less the charge for the money it ties up.
export const worthOf = (check) => check.expectedProfit - check.capital * CAPITAL_COST;

// What one costs: at the price of the plan where there is one, which can be above the last cheap sale.
const priceOf = (row, check) => check?.buy ?? row.buy;

function refusalOf(row, check, labels, { budget, open, least }) {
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
  if (check.expectedProfit < least) return 'least';
  return worthOf(check) < leastWorth(budget) ? 'small' : null;
}

// The verdict on one item. least: the least profit the player wants a trade to be expected to bring. check: what checkTrade() gave, undefined where it could not be made.
// → { good, code, text, profitConfidence, fillConfidence }; code and text say why not, null for a good one.
export function judge(row, check, { budget = Infinity, open = NONE_OPEN, least = 0 } = {}) {
  const labels = check
    ? checkedConfidence({ ages: { high: row.freshness.highAgeMs, low: row.freshness.lowAgeMs }, gap: row.gap, averaged: row.averaged, limit: row.geLimit, limitLeft: row.limitLeft, affordable: priceOf(row, check) <= budget }, check)
    : { profit: row.profitConfidence, fill: row.fillConfidence };
  const code = refusalOf(row, check, labels, { budget, open, least });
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

// How much can go wrong, in one word and with the reason. Low is never said of a trade that would lose more, sold at once, than
// it is expected to bring.
function riskOf(check, labels) {
  const weak = [...labels.profit.factors, ...labels.fill.factors].find(({ good }) => !good);
  const sure = lowerLevel(labels.profit.level, labels.fill.level);
  if (check.atRisk > 0 && check.atRisk >= check.expectedProfit) {
    return { level: check.atRisk >= 3 * check.expectedProfit || sure === 'low' ? 'high' : 'medium', why: `If you had to sell everything at once, you would lose about ${formatGp(check.atRisk)} gp, against ${formatGp(check.expectedProfit)} gp expected.` };
  }
  if (sure !== 'high') return { level: sure === 'low' ? 'high' : 'medium', why: weak ? `${weak.text}.` : 'Such trades did not hold up at every moment of the last 24 hours.' };
  return { level: 'low', why: 'Both sides trade often, and such trades held up through the last 24 hours.' };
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
    // Of the time the money is tied up, buying and selling.
    profitPerHour: check.hours.buy + check.hours.sell > 0 ? Math.round(check.expectedProfit / (check.hours.buy + check.hours.sell)) : null,
    riskLevel: riskOf(check, labels),
    profitConfidence: verdict.profitConfidence,
    fillConfidence: verdict.fillConfidence,
    confidence: lowerLevel(verdict.profitConfidence.level, verdict.fillConfidence.level),
    timeText: check.hours.buy === null || check.hours.sell === null ? null : `${hoursText(check.hours.buy)} to buy, ${hoursText(check.hours.sell)} to sell`,
    why: whyOf(check),
    risks: risksOf(row, check, labels),
  };
}

const NOTHING_LISTED = 'No item within your budget and filters looks good enough right now. Items you already trade in, or whose buy limit you have used up, are left out.';
// A least profit that is this much of the whole budget is more than a flip mostly brings.
const MUCH_OF_BUDGET = 0.02;
const NOT_CHECKED = 'The price history of the best candidates could not be fetched, so none of them can be recommended.';

function reasonOf(refused, checked, listed) {
  const [code] = Object.entries(refused).toSorted((a, b) => b[1] - a[1])[0];
  const of = listed > checked ? ` out of ${formatNumber(listed)} flips` : '';
  return `${checked === 1 ? 'One candidate' : `The ${formatNumber(checked)} best candidates`}${of} ${checked === 1 ? 'was' : 'were'} checked, and none is good enough. ${REFUSALS[code][checked === 1 ? 0 : 1]}`;
}

const chosenFrom = (checked) => (checked === 1
  ? 'It is the one item that was checked, and it passed.'
  : `It came out best of the ${formatNumber(checked)} items checked against their last 24 hours.`);

// Why no row could bring the least profit, with what the best of them could.
function outOfReach(rows, { open, least, budget }) {
  const listed = rows.filter((row) => isWorthALook(row, open));
  if (least === 0 || listed.length === 0) return NOTHING_LISTED;
  const most = Math.max(...listed.map(({ potentialProfit }) => potentialProfit));
  const share = least / budget;
  const held = share >= MUCH_OF_BUDGET ? ` With your budget of ${formatGp(budget)} gp that takes a return of ${(share * 100).toFixed(1)}% on one trade. Set the budget you really trade with, or a lower least profit, in the fields below.` : '';
  const looked = rows.length === 1 ? 'One flip was looked through, and it cannot' : `${formatNumber(rows.length)} flips were looked through, and none can`;
  return `${looked} bring the ${formatGp(least)} gp after tax you want at a size that really trades. The most to be had is about ${formatGp(most)} gp, if all of it is sold.${held}`;
}

// rows: the ranking, or those of it that were chosen for a check, `listed` being how many there are in all. least: the least
// profit the player wants a trade to be expected to bring. checks: Map of item id to what checkTrade() gave; an id of the short list that is not
// in it could not be checked.
// → { state: 'ready' | 'none' | 'unavailable', best, alternatives, checked, refused: { [code]: count }, reason }
export function pickTrades({ rows, checks, open = NONE_OPEN, budget = Infinity, least = 0, listed = rows.length }) {
  const candidates = shortlist(rows, { open, least });
  const refused = {};
  const good = [];
  for (const row of candidates) {
    const check = checks.get(row.id);
    const verdict = judge(row, check, { budget, open, least });
    if (verdict.good) good.push(describeTrade(row, check, verdict));
    else if (verdict.code !== 'unchecked') refused[verdict.code] = (refused[verdict.code] ?? 0) + 1;
  }
  const checked = candidates.filter((row) => checks.has(row.id)).length;
  const [first = null, ...rest] = good.toSorted((a, b) => b.worth - a.worth || a.id - b.id);
  const best = first && { ...first, why: [chosenFrom(checked), ...first.why] };
  const answer = { best, alternatives: rest.slice(0, ALTERNATIVES), checked, refused };
  if (best !== null) return { state: 'ready', ...answer, reason: null };
  if (candidates.length === 0) return { state: 'none', ...answer, reason: outOfReach(rows, { open, least, budget }) };
  if (checked === 0) return { state: 'unavailable', ...answer, reason: NOT_CHECKED };
  return { state: 'none', ...answer, reason: reasonOf(refused, checked, listed) };
}
