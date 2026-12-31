// Sample-data builder for the opportunity-engine tests. Pure, sidecar-free: it
// invents prices, never reads evidence or fixtures from disk.
//
// Units contract (mirrors the engine): the Wiki trade timestamps highTime/lowTime
// are Unix SECONDS (see src/main/wiki/prices.js), while `now` is Unix
// MILLISECONDS, as Date.now() gives it. A spec may set an age in ms through
// highAgeMs/lowAgeMs and the builder turns it into the right seconds stamp.

export const NOW = 1_700_000_000_000; // a fixed ms epoch so every run is identical
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;

// A complete, valid prefs bundle; override any field per test.
export const BASE_PREFS = Object.freeze({
  budget: 100_000_000,
  minProfit: 0,
  minTradeProfit: 0,
  minRoi: 0,
  minVolume: 0,
  maxPerItem: 0,
  style: 'balanced',
  riskTolerance: 'medium',
});

export const prefs = (over = {}) => ({ ...BASE_PREFS, ...over });

// A seconds timestamp `ageMs` milliseconds before `now`.
export const secAgo = (ageMs, now = NOW) => Math.floor((now - ageMs) / SECOND);

// One /1h or /5m averaged entry.
export const avg = (avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume) => ({
  avgHighPrice,
  avgLowPrice,
  highPriceVolume,
  lowPriceVolume,
});

function resolveTime(spec, side, now) {
  const timeKey = `${side}Time`;
  const ageKey = `${side}AgeMs`;
  if (timeKey in spec) return spec[timeKey]; // explicit seconds, or null for "missing"
  if (ageKey in spec) return secAgo(spec[ageKey], now);
  return secAgo(0, now); // default: traded right now
}

// Turn a list of item specs into the four maps the engine reads.
//   spec: { id, name?, icon?, limit?, high?, low?,
//           highTime?/highAgeMs?, lowTime?/lowAgeMs?,
//           latest? (false omits the latest entry entirely),
//           avg5m?, avg1h? }
export function inputs(items, now = NOW) {
  const latest = {};
  const avg5m = {};
  const avg1h = {};
  const mapping = {};
  for (const spec of items) {
    const { id } = spec;
    mapping[id] = {
      id,
      name: spec.name ?? `Item ${id}`,
      icon: spec.icon === undefined ? `${id}.png` : spec.icon,
      members: spec.members ?? true,
      limit: spec.limit === undefined ? null : spec.limit,
      highalch: null,
    };
    if (spec.latest !== false) {
      latest[id] = {
        high: spec.high === undefined ? null : spec.high,
        low: spec.low === undefined ? null : spec.low,
        highTime: resolveTime(spec, 'high', now),
        lowTime: resolveTime(spec, 'low', now),
      };
    }
    if (spec.avg5m !== undefined) avg5m[id] = spec.avg5m;
    if (spec.avg1h !== undefined) avg1h[id] = spec.avg1h;
  }
  return { latest, avg5m, avg1h, mapping, now };
}

// The last 24 hours of an item in steps of five minutes, oldest first, as parseTimeseries() gives them.
// at(i): what traded in step i of 288, an avg(...), or null for a step without a trade.
export function series(at, now = NOW) {
  const last = Math.floor(now / SECOND / 300) - 1;
  return Array.from({ length: 288 }, (_, i) => ({ step: last - 287 + i, traded: at(i) }))
    .filter(({ traded }) => traded !== null)
    .map(({ step, traded }) => ({ timestamp: step * 300, ...traded }));
}

// The last seven days of an item in steps of an hour, oldest first, as parseTimeseries() gives them.
// at(i): what traded in hour i of 168, an avg(...), or null for an hour without a trade.
export const WEEK = 168;
export function week(at, now = NOW) {
  const last = Math.floor(now / SECOND / 3600) - 1;
  return Array.from({ length: WEEK }, (_, i) => ({ hour: last - WEEK + 1 + i, traded: at(i) }))
    .filter(({ traded }) => traded !== null)
    .map(({ hour, traded }) => ({ timestamp: hour * 3600, ...traded }));
}
