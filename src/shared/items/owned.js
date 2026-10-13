// Owned gear pool: what the account has in its bank, inventory and worn
// equipment plus manual entries, grouped by item family and valued in GP.
// Bank data is dirty (placeholders, noted items, empty slots), so everything
// that is not a positive count of a known item is skipped, never an error.

import { midPrice } from '../prices.js';
import { statScore } from './index.js';

export const COINS = 995;
export const PLATINUM_TOKEN = 13204;
const PLATINUM_TOKEN_GP = 1000;

const CONTAINERS = ['bank', 'inventory', 'equipment'];
const LOCATIONS = [...CONTAINERS, 'manual'];

const isCount = (value) => Number.isInteger(value) && value > 0;

function firstPrice(prices, ids) {
  if (!prices) return null;
  for (const id of ids) {
    const price = midPrice(prices[id]);
    if (price !== null) return price;
  }
  return null;
}

// index: from buildItemIndex(). prices: { [id]: { high, low } } or null when
// the dataset is unavailable. `mapping` is part of the agreed call shape and is
// accepted, but valuing needs only the prices.
export function buildOwnedPool(account, index, { prices = null } = {}) {
  const owned = new Map(); // family key → { family, qty, ids, locations }
  const notGear = new Set();
  let gp = null;
  let known = 0;

  function add(id, qty, location) {
    const family = index.familyOf(id);
    if (!family) {
      notGear.add(id);
      return;
    }
    let entry = owned.get(family.key);
    if (!entry) {
      entry = { family, qty: 0, ids: new Set(), locations: new Set() };
      owned.set(family.key, entry);
    }
    // A manual entry says "I own this", not how many. It counts as one only
    // while no container holds the family; otherwise the value would double.
    if (location !== 'manual' || entry.qty === 0) entry.qty += qty;
    entry.ids.add(id);
    entry.locations.add(location);
  }

  for (const name of CONTAINERS) {
    const items = account?.sections?.[name]?.value?.items;
    if (!Array.isArray(items)) continue;
    known += 1;
    gp ??= 0;
    for (const item of items) {
      const id = item?.id;
      const qty = item?.qty;
      if (!isCount(id) || !isCount(qty)) continue;
      if (id === COINS) gp += qty;
      else if (id === PLATINUM_TOKEN) gp += qty * PLATINUM_TOKEN_GP;
      else add(id, qty, name);
    }
  }

  // Manual entries go last so add() can tell whether a container already has the family.
  const manual = Array.isArray(account?.manual?.owned) ? account.manual.owned : [];
  for (const id of manual) {
    if (!isCount(id) || id === COINS || id === PLATINUM_TOKEN) continue;
    add(id, 1, 'manual');
  }

  const families = [...owned.values()]
    .map(({ family, qty, ids, locations }) => {
      const ownedIds = [...ids].sort((a, b) => a - b);
      // An alias with no row of its own is taken to be as good as the family's
      // best: there is no row that says otherwise.
      const bestOwned = ownedIds
        .map((id) => index.byId.get(id) ?? family.best)
        .reduce((best, row) => (statScore(row) > statScore(best) ? row : best));
      const weaker = statScore(bestOwned) < statScore(family.best);
      return {
        key: family.key,
        name: family.name,
        slot: family.slot,
        qty,
        image: bestOwned.image ?? null,
        ownedIds,
        weaker,
        // Names the version worth having ("Scythe of Vitur (Charged)") only when it is not the one owned.
        bestName: weaker && family.best.version ? `${family.best.name} (${family.best.version})` : family.best.name,
        locations: LOCATIONS.filter((location) => locations.has(location)),
        // Many gear ids are not tradeable as such (a charged scythe is sold
        // uncharged), so the price of another id in the family stands in.
        price: firstPrice(prices, [...ownedIds, family.best.id, ...family.rows.map((row) => row.id)]),
      };
    })
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const priced = families.filter((family) => family.price !== null);
  // Unknown is not zero. Without price data every family would count as nothing, and without
  // a known container the GP would: either way the sum would be a number that means nothing.
  const totalValue = gp === null || !prices
    ? null
    : priced.reduce((sum, family) => sum + family.price * family.qty, gp);

  return {
    gp,
    complete: known === CONTAINERS.length,
    families,
    notGear: { count: notGear.size },
    // False while the price dataset is unavailable: then no family has a price and there is no total.
    pricesKnown: Boolean(prices),
    // Families the total leaves out because nothing in them has a price.
    unpriced: { count: families.length - priced.length },
    totalValue,
  };
}
