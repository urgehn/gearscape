// The GE Trading Assistant's opportunity-ranking engine: the one place the
// owner's quality bar is enforced. `rankOpportunities` is a pure, deterministic
// function of its arguments and `now` — no Date.now(), no I/O, no Node/Electron
// imports — so the main process, the renderer and the tests all run the same code.
//
// The ranking is NEVER a raw-spread sort, and neither one by the profit of a full buy limit, which few
// can buy and sell. A fat theoretical margin on a thin or stale item must not outrank a smaller, liquid,
// fresh one. The sort key is what the trade is worth at a size that can realistically be bought and sold
// (rules.js): the profit per item at prices also held to those of the last hour, less a charge for the
// money it ties up, times that quantity, times a freshness factor in [0,1]. An item that trades too
// rarely for one unit is worth 0, however wide its spread is. This is the first pass, over every item;
// the best rows are then checked against their own last 24 hours (check.js, best.js).
//
// The prices of an item are held to its own 5-minute averages. One that lacks an average, of either
// side, did not trade there in those five minutes: its latest price is held to nothing, which says less
// of it, not that it is a worse flip. It keeps its prices and its score, but it is said so, its
// confidence is low, and it is listed after every item that has both.
//
// Units contract: Wiki trade timestamps highTime/lowTime are Unix SECONDS (see
// src/main/wiki/prices.js); `now` is Unix MILLISECONDS (Date.now()). Ages are
// reported in ms (freshness.highAgeMs/lowAgeMs). Prices can exceed signed 32-bit,
// so this uses Number/Math only, never bitwise operators.

import { netSell, roi, scenarioProfit } from '../ge.js';
import { priceOrNull } from '../prices.js';
import { listConfidence, lowerLevel } from './confidence.js';
import { canResell, isTaxExempt } from './exempt.js';
import { CAPITAL_COST, fillHours, haircutOf, isTight, realisticQuantity, riskOf, shareOf } from './rules.js';

// --- tunable constants (documented, bounded) ----------------------------------

// The per-hour bottleneck volume treated as "fully liquid". The volume factor
// saturates on a log curve so a commodity and a whale item both land in [0,1].
const LIQUID_REF_VOLUME = 1000;

// Freshness decays on a short half-life (a flip wants a recent trade); the
// liquidity recency discount decays on a longer one (an hour-old volume figure
// is still worth something, just less).
const FRESH_HALF_LIFE_MS = 6 * 60 * 1000;
const RECENCY_HALF_LIFE_MS = 30 * 60 * 1000;

// A missing timestamp is unknown, so NOT fresh: a low floor, not zero.
const UNKNOWN_AGE_FACTOR = 0.1;

// Below this freshness the engine surfaces a "prices N old" / unknown-time caveat.
const STALE_FRESHNESS = 0.5;

// A per-hour side volume below this earns a thin-side caveat.
const THIN_VOLUME = 30;

// A base-vs-conservative net gap this wide marks the flip as fragile.
const WIDE_GAP = 0.5;

// --- small pure helpers --------------------------------------------------------

const clamp01 = (value) => (!Number.isFinite(value) ? 0 : value < 0 ? 0 : value > 1 ? 1 : value);

// A price in whole gp: a finite, positive number floored. null otherwise.
// Averaged prices arrive as 2dp floats; latest prices are already integers.
const asGp = (value) => {
  const price = priceOrNull(value);
  return price === null ? null : Math.floor(price);
};

// A volume as a whole count; a missing or bad count reads as 0, but 0 is a real
// "nothing traded" count, not "unknown".
const asCount = (value) => (Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);

// `price` held to the average of the last hour, as `worse` has it. Less than 1 gp apart they are the same price: that is the
// smallest step there is, and an average of 5.64 comes of sales at 5 and at 6.
function heldTo(price, average, worse) {
  const hour = priceOrNull(average);
  return hour === null || Math.abs(hour - price) < 1 ? price : worse(hour);
}

const nonNegOrNull = (value) => (Number.isFinite(value) && value >= 0 ? value : null);

// Grouped thousands, locale-independent so output is identical on every machine.
const groupThousands = (value) => {
  const whole = Math.trunc(value);
  const text = String(Math.abs(whole)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return whole < 0 ? `-${text}` : text;
};

// A short, deterministic age label: "45s", "12m", "3h".
function formatAge(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 90) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes}m`;
  return `${Math.round(minutes / 60)}h`;
}

// Exponential decay in [0,1] for a given age against a half-life.
const decay = (ageMs, halfLifeMs) => {
  if (!Number.isFinite(ageMs)) return UNKNOWN_AGE_FACTOR;
  if (ageMs <= 0) return 1;
  return clamp01(Math.pow(0.5, ageMs / halfLifeMs));
};

// The mid of two optional prices, or whichever side exists, or null.
const mid = (high, low) => {
  if (high !== null && low !== null) return (high + low) / 2;
  return high ?? low;
};

// --- the engine ----------------------------------------------------------------

// rankOpportunities({ latest, avg5m, avg1h, mapping, prefs, now, watchlist?, limitUsed? })
//   -> { rows: Opportunity[], asOf }
// Iterates the mapping's ids; for each item with a usable both-side price it
// builds an Opportunity, keeps those that clear the pref gates, and returns them
// sorted DESC by score with a stable id-ascending tiebreak, those with both 5-minute
// averages of their own before those without.
// avg1h: null or undefined where there are no hourly figures at all. The volumes of every row are then
// null, not 0, as are those of an item that comes without its counts; neither passes a volume filter.
// limitUsed: { [id]: { quantity } }, what the player has bought of an item within its buy limit.
export function rankOpportunities({ mapping, prefs, now, ...given } = {}) {
  // Prefs arrive already validated; still tolerate a missing field as its neutral
  // default (no gate / no cap) without importing or re-running the prefs module.
  const minProfit = nonNegOrNull(prefs?.minProfit) ?? 0;
  const minRoi = nonNegOrNull(prefs?.minRoi) ?? 0;
  const minVolume = nonNegOrNull(prefs?.minVolume) ?? 0;

  const rows = [];
  const read = reader({ mapping, prefs, now, ...given });
  for (const key of Object.keys(mapping ?? {})) {
    const opportunity = read(key);
    if (!opportunity) continue;
    if (opportunity.netPerUnit < minProfit) continue;
    if ((opportunity.roi ?? 0) < minRoi) continue;
    if (Math.min(opportunity.volumeHigh ?? 0, opportunity.volumeLow ?? 0) < minVolume) continue;
    if (opportunity.unitsPerCycle < 1) continue;
    rows.push(opportunity);
  }

  rows.sort((a, b) => b.averaged - a.averaged || b.score - a.score || a.id - b.id);
  return { rows, asOf: Number.isFinite(now) ? now : null };
}

// One item as a row, whatever the filters say and whether or not there is a profit in it: for a trade
// the player picks by name. Takes what rankOpportunities() takes. → null without a price on both sides.
export function describeItem(id, given) {
  return Object.hasOwn(given?.mapping ?? {}, id) ? reader(given)(String(id)) : null;
}

export const budgetOf = (prefs) => nonNegOrNull(prefs?.budget) ?? Infinity;
// 0 means no cap.
export const maxPerItemOf = (prefs) => (nonNegOrNull(prefs?.maxPerItem) ?? 0 ? Math.floor(prefs.maxPerItem) : Infinity);

// → (key of the mapping) → a row or null
function reader({ latest, avg5m, avg1h, mapping, prefs, now, watchlist, limitUsed } = {}) {
  const shared = {
    nowMs: Number.isFinite(now) ? now : null,
    budget: budgetOf(prefs),
    maxPerItem: maxPerItemOf(prefs),
    riskTolerance: riskOf(prefs?.riskTolerance),
    watched: new Set((Array.isArray(watchlist) ? watchlist : []).map((entry) => entry?.id).filter((id) => Number.isFinite(id))),
  };
  return (key) => buildOpportunity({
    ...shared,
    id: Number(key),
    map: mapping[key],
    latest: latest?.[key],
    avg5m: avg5m?.[key],
    avg1h: avg1h?.[key],
    volumesKnown: knowsVolumes(avg1h, key),
    used: asCount(limitUsed?.[key]?.quantity),
  });
}

// Whether the hourly figures say how much an item traded: they do for one they leave out (it did not
// trade), and not for one that comes without its counts.
function knowsVolumes(avg1h, key) {
  if ((avg1h ?? null) === null) return false;
  const entry = avg1h[key];
  return entry === undefined || (Number.isFinite(entry.highPriceVolume) && Number.isFinite(entry.lowPriceVolume));
}

// Build one Opportunity, or null when the item has no usable both-side price or cannot be sold on.
function buildOpportunity({ id, map, latest, avg5m, avg1h, volumesKnown, nowMs, budget, maxPerItem, riskTolerance, watched, used }) {
  if (!canResell(id)) return null;
  const exempt = isTaxExempt(id);
  const taxed = { exempt };
  const latestLow = asGp(latest?.low);
  const latestHigh = asGp(latest?.high);
  const avgLow5 = asGp(avg5m?.avgLowPrice);
  const avgHigh5 = asGp(avg5m?.avgHighPrice);

  // You BUY near the low and SELL near the high. Prefer the latest price; fall
  // back to the 5m average only when a latest side is missing. No usable buy or
  // sell anchor means the item is not tradeable right now.
  const buyBase = latestLow ?? avgLow5;
  const sellBase = latestHigh ?? avgHigh5;
  if (buyBase === null || sellBase === null) return null;

  const grossSpread = sellBase - buyBase;

  // Conservative, adverse-movement-aware anchors: you may have to bid up to the
  // higher of (latest low, 5m average low), and you may receive only the lower of
  // (latest high, 5m average high). A risk-tolerance haircut then widens both
  // sides by a bounded fraction of the gross spread (low tolerance -> larger).
  // A side without an average of its own is held to nothing but the haircut.
  const averaged = avgLow5 !== null && avgHigh5 !== null;
  const adverseBuy = avgLow5 === null ? buyBase : Math.max(buyBase, avgLow5);
  const adverseSell = avgHigh5 === null ? sellBase : Math.min(sellBase, avgHigh5);
  const half = haircutOf(buyBase, sellBase, riskTolerance);
  const buyC = adverseBuy + half;
  const sellC = adverseSell - half;

  const baseNet = scenarioProfit(buyBase, sellBase, taxed);
  const consNet = scenarioProfit(buyC, sellC, taxed);
  if (consNet === null || baseNet === null) return null; // anchors are finite; defensive

  const consRoi = roi(buyC, sellC, taxed);
  const baseRoi = roi(buyBase, sellBase, taxed);

  // Liquidity is never volume alone: the bottleneck (min) 1h side saturates on a
  // log curve, then a recency factor discounts a stale market.
  const volumeHigh = volumesKnown ? asCount(avg1h?.highPriceVolume) : null; // instant-buys -> your sell-through
  const volumeLow = volumesKnown ? asCount(avg1h?.lowPriceVolume) : null; // instant-sells -> your buy-in
  const bottleneck = volumesKnown ? Math.min(volumeHigh, volumeLow) : 0; // unknown counts for nothing in the score

  const ages = sideAges(latest, nowMs);
  const freshnessScore = Math.min(
    ages.high === null ? UNKNOWN_AGE_FACTOR : decay(ages.high, FRESH_HALF_LIFE_MS),
    ages.low === null ? UNKNOWN_AGE_FACTOR : decay(ages.low, FRESH_HALF_LIFE_MS),
  );
  const recencyFactor = Math.min(
    ages.high === null ? UNKNOWN_AGE_FACTOR : decay(ages.high, RECENCY_HALF_LIFE_MS),
    ages.low === null ? UNKNOWN_AGE_FACTOR : decay(ages.low, RECENCY_HALF_LIFE_MS),
  );
  const liquidity = clamp01(volumeFactor(bottleneck) * recencyFactor);

  // Units per cycle: whichever of the GE buy limit, the budget and the per-item
  // cap bites first. An item that cannot buy one whole unit is not executable.
  const geLimit = asCount(map?.limit) > 0 ? asCount(map.limit) : null;
  const limitCap = geLimit ?? Infinity;
  const budgetCap = Math.floor(budget / buyC);
  const unitsPerCycle = Math.max(0, Math.min(limitCap, budgetCap, maxPerItem));

  const scenarioProfitPerCycle = consNet * unitsPerCycle;

  // What can realistically be bought and sold, of what the player has left of the buy limit.
  const limitLeft = geLimit === null ? null : Math.max(0, geLimit - used);
  const quantity = realisticQuantity({ low: volumeLow, high: volumeHigh, price: buyC, budget, limit: limitLeft, maxPerItem, share: shareOf(consNet) });

  // The ranking key (see the top of the file). A side that has no price of its own in the last hour did
  // not trade in it, and the quantity is then 0.
  const hourNet = scenarioProfit(heldTo(buyC, avg1h?.avgLowPrice, (hour) => Math.max(buyC, Math.ceil(hour))), heldTo(sellC, avg1h?.avgHighPrice, (hour) => Math.min(sellC, Math.floor(hour))), taxed);
  const worth = Math.max(0, hourNet - buyC * CAPITAL_COST) * (quantity ?? 0);
  const score = worth * recencyFactor;

  // Momentum: latest mid versus the 1h average mid, a signed drift fraction.
  const mid1h = mid(asGp(avg1h?.avgHighPrice), asGp(avg1h?.avgLowPrice));
  const midLatest = mid(latestHigh, latestLow);
  const momentum = mid1h !== null && mid1h > 0 && midLatest !== null ? (midLatest - mid1h) / mid1h : 0;

  // Fragility: how much of the base net the conservative scenario gives back.
  const gapRatio = baseNet > 0 ? clamp01((baseNet - consNet) / baseNet) : 0;
  // How much of it the 5-minute averages alone take back, without the haircut, which is our own caution.
  // null without a profit to take from.
  const gap = baseNet > 0 ? clamp01((baseNet - scenarioProfit(adverseBuy, adverseSell, taxed)) / baseNet) : null;
  // Where an average is missing the gap is unknown, not small; the labels then go by its absence.
  const { profit: profitConfidence, fill: fillConfidence } = listConfidence({ ages, gap, averaged, hourNet, low: volumeLow, high: volumeHigh, quantity, limit: geLimit, limitLeft, affordable: buyC <= budget, tight: isTight(consNet) });

  const nearLimit = geLimit !== null && limitCap <= budgetCap && limitCap <= maxPerItem && unitsPerCycle === limitCap;
  const adversePulled = (avgHigh5 !== null && avgHigh5 < sellBase) || (avgLow5 !== null && avgLow5 > buyBase);

  const { reasons, caveats } = explain({
    consNet,
    volumesKnown,
    volumeHigh,
    volumeLow,
    bottleneck,
    ages,
    freshnessScore,
    scenarioProfitPerCycle,
    unitsPerCycle,
    quantity,
    potentialProfit: quantity === null ? null : consNet * quantity,
    geLimit,
    limitLeft,
    nearLimit,
    gapRatio,
    adversePulled,
    unheld: averaged ? null : avgLow5 !== null ? 'sell price' : avgHigh5 !== null ? 'buy price' : 'prices',
  });

  return {
    id,
    name: map?.name ?? `Item ${id}`,
    icon: map?.icon ?? null,
    buy: buyC,
    sell: sellC,
    spread: grossSpread,
    tax: sellC - netSell(sellC, taxed),
    netPerUnit: consNet,
    roi: consRoi ?? 0,
    scenarios: {
      conservative: { buy: buyC, sell: sellC, netPerUnit: consNet, roi: consRoi ?? 0 },
      base: { buy: buyBase, sell: sellBase, netPerUnit: baseNet, roi: baseRoi ?? 0 },
    },
    volumeHigh,
    volumeLow,
    liquidity,
    geLimit,
    limitLeft,
    exempt,
    unitsPerCycle,
    scenarioProfitPerCycle,
    // At the realistic size: null while the volumes are not known.
    quantity,
    capital: quantity === null ? null : buyC * quantity,
    potentialProfit: quantity === null ? null : consNet * quantity,
    hours: fillHours(quantity, volumeLow, volumeHigh, shareOf(consNet)),
    // For the check against the last 24 hours: the prices before the haircut, and the low one to sell at now.
    held: { buy: adverseBuy, sell: adverseSell },
    lowNow: Math.min(buyBase, avgLow5 ?? buyBase),
    gap,
    freshness: { highAgeMs: ages.high, lowAgeMs: ages.low, score: freshnessScore },
    momentum,
    averaged,
    profitConfidence,
    fillConfidence,
    confidence: lowerLevel(profitConfidence.level, fillConfidence.level),
    score,
    reasons,
    caveats,
    watched: watched.has(id),
  };
}

// Per-side trade ages in ms, or null when the timestamp is missing. Seconds in,
// ms out — the engine's unit contract.
function sideAges(latest, nowMs) {
  const age = (timeSec) => {
    if (nowMs === null || !Number.isFinite(timeSec)) return null;
    return nowMs - Math.floor(timeSec) * 1000;
  };
  return { high: age(latest?.highTime), low: age(latest?.lowTime) };
}

// The bottleneck-volume saturation: 0 at no volume, approaching 1 near the
// reference. A one-sided market has bottleneck 0 and so zero liquidity.
function volumeFactor(bottleneck) {
  if (!(bottleneck > 0)) return 0;
  return clamp01(Math.log1p(bottleneck) / Math.log1p(LIQUID_REF_VOLUME));
}

// Human-readable drivers (why it ranked) and risks (what could go wrong). Wording
// is stable so the view can show it without re-deriving the engine.
function explain(ctx) {
  const reasons = [];
  const caveats = [];

  reasons.push(`conservative net ${groupThousands(ctx.consNet)} gp/ea after tax`);
  if (ctx.volumesKnown) reasons.push(`~${groupThousands(ctx.volumeHigh)} bought / ${groupThousands(ctx.volumeLow)} sold per hour`);
  const freshestAge = freshest(ctx.ages);
  if (freshestAge !== null) reasons.push(`last traded ${formatAge(freshestAge)} ago`);
  if (ctx.quantity === null) reasons.push(`${groupThousands(ctx.scenarioProfitPerCycle)} gp per cycle at ${groupThousands(ctx.unitsPerCycle)}/buy`);
  else if (ctx.quantity >= 1) reasons.push(`${groupThousands(ctx.potentialProfit)} gp if all ${groupThousands(ctx.quantity)} are bought and sold`);

  if (ctx.unheld !== null) caveats.push(`no recent 5-min average to check the ${ctx.unheld} against`);
  if (!ctx.volumesKnown) caveats.push('hourly volume unknown');
  if (ctx.limitLeft === 0) caveats.push('you have used up its buy limit for now');
  else if (ctx.quantity === 0) caveats.push('trades too rarely to count on buying and selling even one');
  if (ctx.volumesKnown && ctx.volumeHigh < THIN_VOLUME) caveats.push(`thin sell side — only ${groupThousands(ctx.volumeHigh)}/hr`);
  if (ctx.volumesKnown && ctx.volumeLow < THIN_VOLUME) caveats.push(`thin buy side — only ${groupThousands(ctx.volumeLow)}/hr`);
  if (ctx.freshnessScore < STALE_FRESHNESS) {
    const timeMissing = ctx.ages.high === null || ctx.ages.low === null;
    caveats.push(timeMissing ? 'last trade time unknown' : `prices ${formatAge(worst(ctx.ages))} old`);
  }
  if (ctx.nearLimit) caveats.push(`limited by the GE buy limit (${groupThousands(ctx.geLimit)}/cycle)`);
  if (ctx.gapRatio >= WIDE_GAP) caveats.push('wide spread — the high may not hold');
  if (ctx.adversePulled) caveats.push('recent 5-min average is worse than the latest price');

  return { reasons, caveats };
}

const freshest = (ages) => {
  const present = [ages.high, ages.low].filter((age) => age !== null);
  return present.length ? Math.min(...present) : null;
};
const worst = (ages) => {
  const present = [ages.high, ages.low].filter((age) => age !== null);
  return present.length ? Math.max(...present) : null;
};
