// Reading a price from an entry of the OSRS Wiki price data, { high, low }, and telling a price
// list of today's form from an older one.
// Pure logic with no Node, Electron or DOM imports: the main process uses it to
// parse the price answer, and the owned gear pool uses it to value an item.

// A side of a price is present only as a positive number; the API sends null
// for a side nobody has traded.
export function priceOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

// The price used for valuing an item: halfway between the last instant-buy and
// instant-sell, or whichever side exists. Not rounded, so it can end in .5.
// null when the entry is missing or has no side: no price is not a price of 0.
export function midPrice(entry) {
  const high = priceOrNull(entry?.high);
  const low = priceOrNull(entry?.low);
  if (high !== null && low !== null) return (high + low) / 2;
  return high ?? low;
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasTradeTimes = (entry) => isObject(entry) && Object.hasOwn(entry, 'highTime') && Object.hasOwn(entry, 'lowTime');

// Whether a list of the latest prices ({ [id]: entry }) is of the form parseLatest() gives today:
// every entry says when each side last traded, null for a side nobody has traded. A copy stored by
// a build before the trading assistant holds { high, low } alone. It still values an item, but how
// old its prices are cannot be known.
export function isCurrentPrices(value) {
  if (!isObject(value)) return false;
  const entries = Object.values(value);
  return entries.length > 0 && entries.every(hasTradeTimes);
}
