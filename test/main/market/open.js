// A gate before the prices for tests of what stands behind it: one market for every account, which a test can change.
import { createPriceGate } from '../../../src/main/market/gate.js';

const NO_SERIES = { get: async () => ({ timestep: null, points: [] }), held: () => null };
const NO_PAST = { ask: async () => false, held: () => null, state: () => 'waiting' };

// What the page is told of a character of that market (MarketView). Of an unknown one nothing is asked yet.
const viewOfMarket = (market) => ({
  name: 'Test Main', market, basis: market === 'unknown' ? null : 'seen', ask: market === 'unknown' ? 'waiting' : null, doubt: null, listed: false,
  isFirstSight: false, canUndo: null, periods: [], canSay: [], wasLost: false,
});

// → the gate of createPriceGate(), with set(market): what every account plays in from now on, and touch(): the market stays, but
// what counts for the records changed. Each change has a stamp of its own. datasets: one that cannot be renewed and has no
// states to tell will do. viewOver: () → what of the MarketView is not as it is for a character of one market alone.
export function openGate({ datasets, timeseries = NO_SERIES, pastPrices = NO_PAST, dayPrices = NO_PAST, market = 'main', viewOver = () => ({}) }) {
  let current = market;
  let changes = 0;
  const gate = createPriceGate({
    datasets: typeof datasets.status === 'function' && typeof datasets.refresh === 'function' ? datasets : { refresh: async () => {}, status: () => [], ...datasets },
    timeseries,
    pastPrices,
    dayPrices,
    marketOf: () => current,
    stampOf: () => `${current} ${changes}`,
    viewOf: () => ({ ...viewOfMarket(current), ...viewOver() }),
  });
  return {
    ...gate,
    set(next) {
      if (next === current) return;
      current = next;
      changes += 1;
    },
    touch() {
      changes += 1;
    },
  };
}
