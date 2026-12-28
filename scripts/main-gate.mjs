// The gate to the prices (src/main/market/gate.js) for the scripts that build the engines over accounts they made up: every one of
// them plays in the main game. There is no price history here, nor are there prices of the past.
import { createPriceGate } from '../src/main/market/gate.js';

export const mainGate = (datasets) => createPriceGate({
  datasets,
  timeseries: { get: async () => ({ timestep: null, points: [] }), held: () => null },
  pastPrices: { ask: async () => false, held: () => null, state: () => 'failed' },
  marketOf: () => 'main',
  stampOf: () => '',
  viewOf: () => null,
});
