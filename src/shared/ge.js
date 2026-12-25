// Grand Exchange sell tax and what a flip would net per unit.
// Pure arithmetic with no imports. OSRS prices can exceed signed 32 bits, so
// this uses Math.floor only, never bitwise operators.

const TAX_RATE = 0.02;
const TAX_CAP = 5_000_000;
const TAX_FREE_BELOW = 50;

// The tax taken from one item sold at `price`, rounded down per item.
export function sellTax(price, { exempt = false } = {}) {
  if (!Number.isFinite(price) || price < TAX_FREE_BELOW || exempt) return 0;
  return Math.min(Math.floor(price * TAX_RATE), TAX_CAP);
}

// What the seller receives for one item sold at `price`.
export function netSell(price, opts) {
  if (!Number.isFinite(price) || price < 0) return 0;
  return price - sellTax(price, opts);
}

// Per-unit profit of buying at `buy` and selling at `sell`, after tax. null when
// either price is missing, which is not the same as a profit of 0.
export function scenarioProfit(buy, sell, opts) {
  if (!Number.isFinite(buy) || buy < 0 || !Number.isFinite(sell) || sell < 0) return null;
  return netSell(sell, opts) - buy;
}

// scenarioProfit per gp spent. null when there is no profit or nothing spent.
export function roi(buy, sell, opts) {
  const profit = scenarioProfit(buy, sell, opts);
  return profit !== null && buy > 0 ? profit / buy : null;
}
