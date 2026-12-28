// Owned gear pool: what the account has in its bank, inventory, worn equipment
// and storage plus manual entries, grouped by item family and valued in GP.
// Next to it ownedCounts(), the plain count per item id with nothing left out.
// Bank data is dirty (placeholders, noted items, empty slots), so everything
// that is not a positive count of a known item is skipped, never an error.

import { midPrice } from '../prices.js';
import { statScore } from './index.js';
import { expandItemSets } from './ownership.js';

export const COINS = 995;
export const PLATINUM_TOKEN = 13204;
const PLATINUM_TOKEN_GP = 1000;

// The three containers that have to be known before the pool is the whole account.
const CONTAINERS = ['bank', 'inventory', 'equipment'];
// Every section that holds items. Storage (seed vault, looting bag and the like) is one more
// place an item can be; an account without it is not missing anything the pool needs.
// `exchange` is what was bought and is in no container yet: no section of the store, but of one that was settled (portfolio/stock.js).
const ITEM_SECTIONS = [...CONTAINERS, 'storage', 'exchange'];
const LOCATIONS = [...ITEM_SECTIONS, 'manual'];

const isCount = (value) => Number.isInteger(value) && value > 0;

// The item list of a section, or null when the account does not have one: unknown, not empty.
function itemsOf(account, name) {
  const items = account?.sections?.[name]?.value?.items;
  return Array.isArray(items) ? items : null;
}

const manualIds = (account) => (Array.isArray(account?.manual?.owned) ? account.manual.owned : []);

// Whether bank, inventory and worn items are all known: the same rule as the pool's `complete`,
// for callers without an item index. Only then can an item that was not found be called
// missing; with one of the three unknown it may simply be in there.
export function poolComplete(account) {
  return CONTAINERS.every((name) => itemsOf(account, name) !== null);
}

// Quantity per item id over bank, inventory, worn items and storage, as a Map. Nothing is left
// out for not being gear, and coins and platinum tokens are counted as the items they are. An
// id the user added by hand counts as one, unless a section already holds it.
export function ownedCounts(account) {
  const counts = new Map();
  for (const name of ITEM_SECTIONS) {
    for (const item of itemsOf(account, name) ?? []) {
      const id = item?.id;
      const qty = item?.qty;
      if (isCount(id) && isCount(qty)) counts.set(id, (counts.get(id) ?? 0) + qty);
    }
  }
  for (const id of manualIds(account)) {
    if (isCount(id) && !counts.has(id)) counts.set(id, 1);
  }
  return counts;
}

// The two live containers the exporter rewrites within seconds of a change: what the player is
// wearing and what is in the inventory right now. Not the bank or storage, which are stored.
const LIVE_SECTIONS = ['inventory', 'equipment'];

// The item ids the account has on it at this moment — worn or in the inventory — as a Set, so a
// caller can mark what the player is already holding apart from what merely sits in the bank. Only
// a positive count of a known id is taken, as ownedCounts does. A set item held live (an unopened
// armour set in the inventory, say) counts as each of its pieces too, so a piece recommended by the
// wiki glows even when it is held only as the set — the same expansion ownedCounts does for the
// "found" tick. `sets` is resolveItemSets()'s map; without it no expansion happens. Empty when
// neither live section is known (the client is closed, or no sync yet), so nothing is wrongly
// marked as not-on-you.
export function liveIds(account, sets) {
  const live = new Map();
  for (const name of LIVE_SECTIONS) {
    for (const item of itemsOf(account, name) ?? []) {
      if (isCount(item?.id) && isCount(item?.qty)) live.set(item.id, (live.get(item.id) ?? 0) + item.qty);
    }
  }
  const { counts } = expandItemSets(live, sets);
  const ids = new Set();
  for (const [id, qty] of counts) if (qty > 0) ids.add(id);
  return ids;
}

// The first of the ids that has a price, or null.
function firstPriced(prices, ids) {
  if (!prices) return null;
  return ids.find((id) => midPrice(prices[id]) !== null) ?? null;
}

// index: from buildItemIndex(). prices: { [id]: { high, low } } or null when
// the dataset is unavailable. `mapping` is part of the agreed call shape and is
// accepted, but valuing needs only the prices.
// Of each family `counts` is { [location]: quantity } for every one of its locations, adding up to
// `qty`, and `priceId` the id whose price stands in `price`: not always one that is owned.
export function buildOwnedPool(account, index, { prices = null } = {}) {
  const owned = new Map(); // family key → { family, qty, ids, counts }
  const notGear = new Set();
  let gp = null;

  function add(id, qty, location) {
    const family = index.familyOf(id);
    if (!family) {
      notGear.add(id);
      return;
    }
    let entry = owned.get(family.key);
    if (!entry) {
      entry = { family, qty: 0, ids: new Set(), counts: new Map() };
      owned.set(family.key, entry);
    }
    // A manual entry says "I own this", not how many. It counts as one only
    // while no container holds the family; otherwise the value would double.
    const added = location !== 'manual' || entry.qty === 0 ? qty : 0;
    entry.qty += added;
    entry.ids.add(id);
    entry.counts.set(location, (entry.counts.get(location) ?? 0) + added);
  }

  for (const name of ITEM_SECTIONS) {
    const items = itemsOf(account, name);
    if (items === null) continue;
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
  for (const id of manualIds(account)) {
    if (!isCount(id) || id === COINS || id === PLATINUM_TOKEN) continue;
    add(id, 1, 'manual');
  }

  const families = [...owned.values()]
    .map(({ family, qty, ids, counts }) => {
      const ownedIds = [...ids].sort((a, b) => a - b);
      const locations = LOCATIONS.filter((location) => counts.has(location));
      // An alias with no row of its own is taken to be as good as the family's
      // best: there is no row that says otherwise.
      const bestOwned = ownedIds
        .map((id) => index.byId.get(id) ?? family.best)
        .reduce((best, row) => (statScore(row) > statScore(best) ? row : best));
      const weaker = statScore(bestOwned) < statScore(family.best);
      // Many gear ids are not tradeable as such (a charged scythe is sold
      // uncharged), so the price of another id in the family stands in.
      const priceId = firstPriced(prices, [...ownedIds, family.best.id, ...family.rows.map((row) => row.id)]);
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
        locations,
        counts: Object.fromEntries(locations.map((location) => [location, counts.get(location)])),
        price: priceId === null ? null : midPrice(prices[priceId]),
        priceId,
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
    complete: poolComplete(account),
    families,
    notGear: { count: notGear.size },
    // False while the price dataset is unavailable: then no family has a price and there is no total.
    pricesKnown: Boolean(prices),
    // Families the total leaves out because nothing in them has a price.
    unpriced: { count: families.length - priced.length },
    totalValue,
  };
}
