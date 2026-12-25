// The GE Trading Assistant's opportunity-ranking engine: the one place the
// owner's quality bar is enforced. `rankOpportunities` is a pure, deterministic
// function of its arguments and `now` — no Date.now(), no I/O, no Node/Electron
// imports — so the main process, the renderer and the tests all run the same code.
//
// The ranking is NEVER a raw-spread sort. A fat theoretical margin on a thin or
// stale item must not outrank a smaller, liquid, fresh one. The sort key is a
// bounded, scenario-adjusted score (conservative profit-per-cycle, compressed by
// log1p, times a liquidity factor and a freshness factor, each in [0,1]), so an
// illiquid item has liquidity -> 0 and sinks regardless of how wide its spread is.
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

// How much of the gross spread the conservative anchors give up, by risk
// tolerance. Low tolerance concedes the most; the value is split across the two
// sides. Bounded fractions keep the haircut small.
const RISK_HAIRCUTS = { low: 0.1, medium: 0.05, high: 0.02 };

// A base-vs-conservative net gap this wide marks the flip as fragile.
const WIDE_GAP = 0.5;

// Confidence label thresholds on liquidity x freshness x (1 - fragility).
const CONFIDENCE_HIGH = 0.5;
const CONFIDENCE_MEDIUM = 0.2;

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

// rankOpportunities({ latest, avg5m, avg1h, mapping, prefs, now, watchlist? })
//   -> { rows: Opportunity[], asOf }
// Iterates the mapping's ids; for each item with a usable both-side price it
// builds an Opportunity, keeps those that clear the pref gates, and returns them
// sorted DESC by score with a stable id-ascending tiebreak, those with both 5-minute
// averages of their own before those without.
// avg1h: null or undefined where there are no hourly figures at all. The volumes of every row are then
// null, not 0, as are those of an item that comes without its counts; neither passes a volume filter.
export function rankOpportunities({ latest, avg5m, avg1h, mapping, prefs, now, watchlist } = {}) {
  const nowMs = Number.isFinite(now) ? now : null;

  // Prefs arrive already validated; still tolerate a missing field as its neutral
  // default (no gate / no cap) without importing or re-running the prefs module.
  const budget = nonNegOrNull(prefs?.budget) ?? Infinity;
  const minProfit = nonNegOrNull(prefs?.minProfit) ?? 0;
  const minRoi = nonNegOrNull(prefs?.minRoi) ?? 0;
  const minVolume = nonNegOrNull(prefs?.minVolume) ?? 0;
  const maxPerItemRaw = nonNegOrNull(prefs?.maxPerItem) ?? 0;
  const maxPerItem = maxPerItemRaw > 0 ? Math.floor(maxPerItemRaw) : Infinity; // 0 means no cap
  const riskTolerance = RISK_HAIRCUTS[prefs?.riskTolerance] !== undefined ? prefs.riskTolerance : 'medium';

  const watched = new Set(
    (Array.isArray(watchlist) ? watchlist : [])
      .map((entry) => entry?.id)
      .filter((id) => Number.isFinite(id)),
  );

  const rows = [];
  for (const key of Object.keys(mapping ?? {})) {
    const opportunity = buildOpportunity({
      id: Number(key),
      map: mapping[key],
      latest: latest?.[key],
      avg5m: avg5m?.[key],
      avg1h: avg1h?.[key],
      volumesKnown: knowsVolumes(avg1h, key),
      nowMs,
      budget,
      maxPerItem,
      riskTolerance,
      watched,
    });
    if (!opportunity) continue;
    if (opportunity.netPerUnit < minProfit) continue;
    if ((opportunity.roi ?? 0) < minRoi) continue;
    if (Math.min(opportunity.volumeHigh ?? 0, opportunity.volumeLow ?? 0) < minVolume) continue;
    if (opportunity.unitsPerCycle < 1) continue;
    rows.push(opportunity);
  }

  rows.sort((a, b) => b.averaged - a.averaged || b.score - a.score || a.id - b.id);
  return { rows, asOf: nowMs };
}

// Whether the hourly figures say how much an item traded: they do for one they leave out (it did not
// trade), and not for one that comes without its counts.
function knowsVolumes(avg1h, key) {
  if ((avg1h ?? null) === null) return false;
  const entry = avg1h[key];
  return entry === undefined || (Number.isFinite(entry.highPriceVolume) && Number.isFinite(entry.lowPriceVolume));
}

// Build one Opportunity, or null when the item has no usable both-side price.
function buildOpportunity({ id, map, latest, avg5m, avg1h, volumesKnown, nowMs, budget, maxPerItem, riskTolerance, watched }) {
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
  const half = Math.max(0, Math.floor((grossSpread > 0 ? grossSpread : 0) * RISK_HAIRCUTS[riskTolerance] / 2));
  const buyC = adverseBuy + half;
  const sellC = adverseSell - half;

  const baseNet = scenarioProfit(buyBase, sellBase);
  const consNet = scenarioProfit(buyC, sellC);
  if (consNet === null || baseNet === null) return null; // anchors are finite; defensive

  const consRoi = roi(buyC, sellC);
  const baseRoi = roi(buyBase, sellBase);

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

  // The ranking key: log1p compresses the gp term so one whale item cannot
  // dominate, then the two bounded [0,1] factors gate it. Bounded and finite.
  const score = Math.log1p(Math.max(0, scenarioProfitPerCycle)) * liquidity * freshnessScore;

  // Momentum: latest mid versus the 1h average mid, a signed drift fraction.
  const mid1h = mid(asGp(avg1h?.avgHighPrice), asGp(avg1h?.avgLowPrice));
  const midLatest = mid(latestHigh, latestLow);
  const momentum = mid1h !== null && mid1h > 0 && midLatest !== null ? (midLatest - mid1h) / mid1h : 0;

  // Fragility: how much of the base net the conservative scenario gives back.
  const gapRatio = baseNet > 0 ? clamp01((baseNet - consNet) / baseNet) : 0;
  const confScore = liquidity * freshnessScore * (1 - gapRatio);
  // Where an average is missing the gap is unknown, not small, so nothing is read from it.
  const confidence = !averaged ? 'low' : confScore >= CONFIDENCE_HIGH ? 'high' : confScore >= CONFIDENCE_MEDIUM ? 'medium' : 'low';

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
    geLimit,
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
    tax: sellC - netSell(sellC),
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
    unitsPerCycle,
    scenarioProfitPerCycle,
    freshness: { highAgeMs: ages.high, lowAgeMs: ages.low, score: freshnessScore },
    momentum,
    averaged,
    confidence,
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
  reasons.push(`${groupThousands(ctx.scenarioProfitPerCycle)} gp per cycle at ${groupThousands(ctx.unitsPerCycle)}/buy`);

  if (ctx.unheld !== null) caveats.push(`no recent 5-min average to check the ${ctx.unheld} against`);
  if (!ctx.volumesKnown) caveats.push('hourly volume unknown');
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
