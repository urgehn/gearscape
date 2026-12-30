// Which trades to recommend, if any. The rows of the ranking (signals.js) are a first guess; the best of
// them are checked against their own last week (check.js), and only those that pass every demand here are
// recommended. What the player wants a trade to bring at the least is a goal and no demand: it says which of
// the good trades come under which heading, and hides none of them. Those that did not pass are named as well, with why, the
// ones that look best on paper first: a margin on paper is mostly no good trade.

import { formatGp, formatNumber } from '../format.js';
import { DEMANDS, FALLING, OLD_MS, atLeast, checkedConfidence, lowerLevel, sharesOf } from './confidence.js';
import { CAPITAL_COST } from './rules.js';

// How many rows are checked at a time: each costs one request for a price history, of which the app holds 50. The next
// time the rows that did not pass make room for others, so that more of the list is looked at than this (desk.js).
export const SHORTLIST = 36;
// How many are shown behind the best one, and how many of those that did not pass.
const OTHERS = 11;
const AVOIDED = 6;
const MIN_TRIES = 20;

const NONE = new Set();

const isWorthALook = (row, open) => row.score > 0 && row.limitLeft !== 0 && !open.has(row.id);

// The rows worth a check, in the order of the ranking. open: the ids of the items the player has an open trade in. first:
// those that passed the last time, which keep their place. skip: those that did not pass a short while ago.
export function shortlist(rows, { open = NONE, first = NONE, skip = NONE, size = SHORTLIST } = {}) {
  const worth = rows.filter((row) => isWorthALook(row, open));
  return [...worth.filter(({ id }) => first.has(id)), ...worth.filter(({ id }) => !first.has(id) && !skip.has(id))].slice(0, size);
}

// What a trade has to be worth at the least, in gp: half a percent of the budget, from 1,000 to 5,000. Less is not worth
// the clicks, whatever it is listed under.
export const leastWorth = (budget) => Math.min(5_000, Math.max(1_000, budget * 0.005));

// Why a trade is not recommended: [what is said of one, what is said where most of those checked fail by it].
const REFUSALS = Object.freeze({
  open: ['You already have an open trade in this item.', 'You already have open trades in them.'],
  budget: ['One costs more than your budget.', 'They cost more than your budget.'],
  limit: ['You have used up its buy limit for now.', 'You have used up their buy limits for now.'],
  unchecked: ['Its last week could not be checked.', 'Their last week could not be checked.'],
  silent: ['It has not traded on both sides in the last three hours.', 'They have not traded on both sides in the last three hours.'],
  margin: ['At careful prices there is no profit left after tax.', 'At careful prices there was no profit left after tax.'],
  old: ['Its last trades are too old to go by.', 'Their last trades are too old to go by.'],
  falling: ['Its price is falling, so it may be worth less by the time you sell.', 'Their prices are falling, so they may be worth less by the time you sell.'],
  history: ['It would not have held up: over the last week too few such trades made a profit, or too little of it was left.', 'They would not have held up over the last week: too few such trades made a profit, or too little of it was left.'],
  fill: ['It trades too little to count on both buying and selling it in time.', 'They trade too little to count on both buying and selling them in time.'],
  new: ['Its margin is new: for most of the last week there was no profit in it.', 'Their margins are new: for most of the last week there was no profit in them.'],
  unmet: ['An offer at a price that leaves a profit was met too rarely in the last week.', 'Offers at prices that leave a profit were met too rarely in the last week.'],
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
  if (highAgeMs === null || lowAgeMs === null || Math.max(highAgeMs, lowAgeMs) > OLD_MS) return 'old';
  if (check.quantity < 1) return 'fill';
  if (check.trend <= FALLING) return 'falling';
  const { won, kept, acted } = sharesOf(check);
  if (check.tries < MIN_TRIES) return 'history';
  if (check.traded < check.tries * DEMANDS.medium.acted) return 'new';
  if (acted < DEMANDS.medium.acted) return 'unmet';
  if (won < DEMANDS.medium.won || kept < DEMANDS.medium.kept) return 'history';
  if (!atLeast(labels.fill.level, 'medium')) return 'fill';
  return worthOf(check) < leastWorth(budget) ? 'small' : null;
}

// The verdict on one item. check: what checkTrade() gave, undefined where it could not be made.
// → { good, code, text, profitConfidence, fillConfidence }; code and text say why not, null for a good one.
export function judge(row, check, { budget = Infinity, open = NONE } = {}) {
  const labels = check
    ? checkedConfidence({ ages: { high: row.freshness.highAgeMs, low: row.freshness.lowAgeMs }, averaged: row.averaged, limit: row.geLimit, limitLeft: row.limitLeft, affordable: priceOf(row, check) <= budget }, check)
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
  market: 'is about what one player can hope to get of that in half a day',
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
  if (sure !== 'high') return { level: sure === 'low' ? 'high' : 'medium', why: weak ? `${weak.text}.` : 'Such trades did not hold up at every moment of the last week.' };
  return { level: 'low', why: 'Both sides trade often, and such trades held up through the last week.' };
}

// A trade as the page and the alerts show it: the plan and the estimate of the check, with both labels. least: what the
// player wants a trade to bring; reaches: whether this one is expected to.
export function describeTrade(row, check, verdict, { least = 0 } = {}) {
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
    reaches: check.expectedProfit >= least,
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

// One that did not pass, for the list of those: what it promises on paper, and why it is not recommended.
function describeRefused(row, check, { code, text }) {
  const plan = check ?? row;
  const figures = code === 'history' && check.acted > 0 ? `Of ${formatNumber(check.acted)} such trades in the last week, ${formatNumber(check.wins)} would have made a profit.` : text;
  return { id: row.id, name: row.name, icon: row.icon, code, text: figures, buy: plan.buy, sell: plan.sell, netPerUnit: plan.netPerUnit, onPaper: Math.max(check?.potentialProfit ?? 0, row.potentialProfit ?? 0) };
}

// Whether a trade is there to be warned of: one the player is in already, or has bought up, is no bad one.
const isWarning = ({ code, onPaper }) => !['open', 'limit'].includes(code) && onPaper > 0;

// rows: those chosen for a check. checks: Map of item id to what checkTrade() gave; an id that is not in it could not be
// checked. → { good: [describeTrade()], the most profit first, refused: [describeRefused()] }
export function judgeTrades({ rows, checks, open = NONE, budget = Infinity, least = 0 }) {
  const good = [];
  const refused = [];
  for (const row of rows) {
    const check = checks.get(row.id);
    const verdict = judge(row, check, { budget, open });
    if (verdict.good) good.push(describeTrade(row, check, verdict, { least }));
    else if (verdict.code !== 'unchecked') refused.push(describeRefused(row, check, verdict));
  }
  return { good: good.sort((a, b) => b.worth - a.worth || a.id - b.id), refused };
}

const NOTHING_LISTED = 'No item within your budget and filters looks good enough right now. Items you already trade in, or whose buy limit you have used up, are left out.';
const NOT_CHECKED = 'The price history of the best candidates could not be fetched, so none of them can be recommended.';

function countsOf(refused) {
  const counts = {};
  for (const { code } of refused) counts[code] = (counts[code] ?? 0) + 1;
  return counts;
}

function reasonOf(counts, checked, listed) {
  const [code] = Object.entries(counts).toSorted((a, b) => b[1] - a[1])[0];
  const of = listed > checked ? ` out of ${formatNumber(listed)} flips` : '';
  return `${checked === 1 ? 'One candidate' : `The ${formatNumber(checked)} best candidates`}${of} ${checked === 1 ? 'was' : 'were'} checked, and none is good enough. ${REFUSALS[code][checked === 1 ? 0 : 1]}`;
}

const chosenFrom = (checked) => (checked === 1
  ? 'It is the one item that was checked, and it passed.'
  : `It came out best of the ${formatNumber(checked)} items checked against their last week.`);

// good, refused: of judgeTrades(), those of a short while ago with them. listed: how many flips there are in all. failed:
// how many could not be checked.
// → { state: 'ready' | 'none' | 'unavailable', best, alternatives, avoid, against, checked, refused: { [code]: count }, reason }
// alternatives: the other good ones. avoid: of those that did not pass, the ones that look best on paper.
// against: { [item id]: what speaks against it }, of all of those.
export function pickTrades({ good, refused, listed, failed = 0 }) {
  const checked = good.length + refused.length;
  const [first = null, ...rest] = good;
  const answer = {
    best: first && { ...first, why: [chosenFrom(checked), ...first.why] },
    alternatives: rest.slice(0, OTHERS),
    avoid: refused.filter(isWarning).toSorted((a, b) => b.onPaper - a.onPaper || a.id - b.id).slice(0, AVOIDED),
    against: Object.fromEntries(refused.filter(isWarning).map(({ id, text }) => [id, text])),
    checked,
    refused: countsOf(refused),
  };
  if (first !== null) return { state: 'ready', ...answer, reason: null };
  if (checked > 0) return { state: 'none', ...answer, reason: reasonOf(answer.refused, checked, listed) };
  return failed > 0 ? { state: 'unavailable', ...answer, reason: NOT_CHECKED } : { state: 'none', ...answer, reason: NOTHING_LISTED };
}
