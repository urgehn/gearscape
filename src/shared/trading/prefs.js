// The GE Trading Assistant's preferences: one bundle for the whole app, not one per account. The
// settings store keeps only a complete, valid bundle (isTradingPrefs()), and what reads them asks
// readTradingPrefs(), which checks each field again. Pure logic.

export const TRADING_STYLES = Object.freeze(['balanced', 'high-volume', 'high-margin']);
export const RISK_TOLERANCES = Object.freeze(['low', 'medium', 'high']);
// maxPerItem 0 means no cap on what goes into one item. minProfit is the least net profit on one unit, for the list of all
// flips; minTradeProfit the least that a whole trade is expected to leave after tax before it is recommended.
export const TRADING_DEFAULTS = Object.freeze({
  budget: 10000000,
  minProfit: 0,
  minTradeProfit: 1000000,
  minRoi: 0,
  minVolume: 0,
  maxPerItem: 0,
  style: 'balanced',
  riskTolerance: 'medium',
});

const isAmount = (value) => Number.isFinite(value) && value >= 0;
const CHECKS = Object.freeze({
  budget: isAmount,
  minProfit: isAmount,
  minTradeProfit: isAmount,
  minRoi: isAmount,
  minVolume: isAmount,
  maxPerItem: isAmount,
  style: (value) => TRADING_STYLES.includes(value),
  riskTolerance: (value) => RISK_TOLERANCES.includes(value),
});

// A field that came later: a bundle stored without it is whole, and has its default.
const LATER = Object.freeze(['minTradeProfit']);

// Whether `value` is a complete bundle. The store does not merge a part into what it holds.
export function isTradingPrefs(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(CHECKS).every(([field, isValid]) => isValid(value[field]) || (LATER.includes(field) && value[field] === undefined));
}

// The known fields of a bundle alone, each one there.
export const keepTradingPrefs = (value) => Object.freeze(readTradingPrefs({ tradingPrefs: value }));

// settings: what settings.get() answers (or nothing). → a bundle shaped as TRADING_DEFAULTS, each
// field that is not valid read as its default.
export function readTradingPrefs(settings) {
  const stored = settings?.tradingPrefs;
  return Object.fromEntries(
    Object.entries(CHECKS).map(([field, isValid]) => [field, isValid(stored?.[field]) ? stored[field] : TRADING_DEFAULTS[field]]),
  );
}
