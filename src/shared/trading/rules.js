// What the GE Trading Assistant takes for realistic, in one place: the ranking, the check against the
// last week and the recommendation all go by these. They were set against live prices, the times below on
// 30 December 2026 (docs/DATA-SOURCES.md), so they are careful guesses and no facts about the market.

// The share of the trades of others an own offer is thought to get.
export const SHARE = 0.1;
// With a profit of 1 gp nobody can offer more than the others and still earn something: every offer stands
// at the same price and waits its turn, so an own one is thought to get half as much.
export const isTight = (netPerUnit) => netPerUnit <= 1;
export const shareOf = (netPerUnit) => (isTight(netPerUnit) ? SHARE / 2 : SHARE);
// A trade is sized to be bought and sold in this time, and judged after TRADE_HOURS, of which buying
// may take BUY_HOURS. Half a day is for a player who puts in an offer and comes back later: longer trades
// looked better on paper, and lost what they won to prices that moved meanwhile.
export const FILL_HOURS = 6;
export const BUY_HOURS = 6;
export const TRADE_HOURS = 12;
// What a trade has to earn for tying up money, as a share of what is paid.
export const CAPITAL_COST = 0.001;

// How much of the gross spread the cautious prices give up, by risk tolerance, half on each side.
export const RISK_HAIRCUTS = Object.freeze({ low: 0.1, medium: 0.05, high: 0.02 });
export const riskOf = (risk) => (Object.hasOwn(RISK_HAIRCUTS, risk) ? risk : 'medium');
export const haircutOf = (buy, sell, risk) => Math.max(0, Math.floor(((sell - buy) * RISK_HAIRCUTS[riskOf(risk)]) / 2));

const isRate = (value) => Number.isFinite(value) && value >= 0;

// How many units can realistically be bought and then sold. low, high: how many units an hour others
// sell at the low price (what a buyer gets) and buy at the high one (what a seller gets). limit: what is
// left of the buy limit, null where it is not known. share: see shareOf(). → null when the volumes are not known.
export function realisticQuantity({ low, high, price, budget, limit = null, maxPerItem = Infinity, share = SHARE }) {
  if (!isRate(low) || !isRate(high)) return null;
  const perHour = low > 0 && high > 0 ? share / (1 / low + 1 / high) : 0;
  const units = Math.min(Math.floor(perHour * FILL_HOURS), Math.floor(budget / price), limit ?? Infinity, maxPerItem);
  return Math.max(0, units);
}

// What held such a quantity back: → 'limit' | 'own' (the player's own maximum) | 'budget' | 'market'
export function boundOf(quantity, { price, budget, limit = null, maxPerItem = Infinity }) {
  if (quantity === limit) return 'limit';
  if (quantity === maxPerItem) return 'own';
  return quantity === Math.floor(budget / price) ? 'budget' : 'market';
}

// How long buying and then selling so many takes, in hours. null for a side nobody trades on.
export function fillHours(quantity, low, high, share = SHARE) {
  const hours = (rate) => (Number.isFinite(quantity) && isRate(rate) && rate > 0 ? quantity / (rate * share) : null);
  return { buy: hours(low), sell: hours(high) };
}
