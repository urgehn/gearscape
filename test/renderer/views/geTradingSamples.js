// What the geTrading get call answers, for the tests of the GE Trading view. The rows come from the
// real engine (shared/trading/signals.js), so their fields are the ones the view is given.
import { TRADING_DEFAULTS } from '../../../src/shared/trading/prefs.js';
import { rankOpportunities } from '../../../src/shared/trading/signals.js';
import { MINUTE, NOW } from './samples.js';

// items: [{ id, name, low, high, volume?, ageMs?, limit?, icon?, lacks? }]. An item has 5-minute averages
// of its own, equal to its latest prices, but for the side it lacks: 'buy', 'sell' or 'both'.
export function tradingAnswer(items, { watched = [], stale = false, fetchedAt = NOW - 3 * MINUTE, volumesAt = NOW - 3 * MINUTE, volumesStale = false, volumesFailed = false, averages = {}, prefs = TRADING_DEFAULTS, now = NOW } = {}) {
  const latest = {};
  const avg5m = {};
  const avg1h = {};
  const mapping = {};
  for (const { id, name, low, high, volume = 500, ageMs = MINUTE, limit = 100, icon = `${name}.png`, lacks = null } of items) {
    const time = Math.floor((now - ageMs) / 1000);
    latest[id] = { low, high, lowTime: time, highTime: time };
    if (lacks !== 'both') avg5m[id] = { avgLowPrice: lacks === 'buy' ? null : low, avgHighPrice: lacks === 'sell' ? null : high, lowPriceVolume: 9, highPriceVolume: 9 };
    avg1h[id] = { avgLowPrice: low, avgHighPrice: high, lowPriceVolume: volume, highPriceVolume: volume };
    mapping[id] = { name, limit, icon };
  }
  // As the engine does it: nothing is ranked without current 5-minute averages.
  const recent = { fetchedAt: NOW - 3 * MINUTE, stale: false, failed: false, ...averages };
  recent.expiresAt = recent.fetchedAt === null ? null : recent.fetchedAt + 5 * MINUTE;
  const { rows: ranked, asOf } = rankOpportunities({ latest, avg5m, avg1h: volumesAt === null ? undefined : avg1h, mapping, prefs, now, watchlist: watched.map((id) => ({ id })) });
  const rows = recent.fetchedAt === null || recent.stale ? [] : ranked;
  const counts = { ranked: rows.length, watched: ranked.filter((row) => row.watched).length };
  return { asOf, prices: { fetchedAt, stale }, averages: recent, volumes: { fetchedAt: volumesAt, stale: volumesStale, failed: volumesFailed }, rows, prefs, counts };
}

// A liquid fresh item, a thin one with a far wider spread, and one more.
export const ITEMS = [
  { id: 561, name: 'Nature rune', low: 100, high: 130, volume: 5000, limit: 18000 },
  { id: 4151, name: 'Abyssal whip', low: 1500000, high: 1600000, volume: 400, limit: 70 },
  { id: 12, name: 'Thin relic', low: 1000000, high: 3000000, volume: 2, ageMs: 40 * MINUTE, limit: 8 },
];

// `count` items, the later the less profitable.
export const manyItems = (count) =>
  Array.from({ length: count }, (_, i) => ({ id: 1000 + i, name: `Item number ${i + 1}`, low: 1000, high: 2000 - i * 5, volume: 800 }));
