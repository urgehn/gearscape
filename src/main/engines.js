// Engines: turn an account snapshot plus the wiki datasets into the view models
// the renderer shows. For now that is the Bank view: owned gear grouped by slot.
// Results are cached, because a view asks again on every account or data event.

import { buildItemIndex } from '../shared/items/index.js';
import { buildOwnedPool } from '../shared/items/owned.js';

// The slot names of equipment.json, in the order the gear grid shows them.
export const SLOT_ORDER = Object.freeze([
  'weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring',
]);

// The sections whose items the Bank view lists, in the order their sources are shown: the
// three containers, then storage (seed vault, looting bag and the like).
const ITEM_SECTIONS = ['bank', 'inventory', 'equipment', 'storage'];
const DATASET_NAMES = ['equipment', 'aliases', 'mapping', 'prices'];

// Without equipment data nothing is known to be gear. The pool is still run
// against this, because GP and "which containers are known" need no item data.
const NO_ITEMS = buildItemIndex(null, null);

const fetchedAt = (entry) => entry?.fetchedAt ?? null;

// Most valuable first; an item without a price cannot be ranked and goes last.
// `key` is the lower-case name, so ties are in name order whatever the case.
function byPriceThenName(a, b) {
  if (a.price !== b.price) {
    if (a.price === null) return 1;
    if (b.price === null) return -1;
    return b.price - a.price;
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function groupBySlot(families) {
  const bySlot = new Map(SLOT_ORDER.map((slot) => [slot, []]));
  for (const family of families) {
    if (!bySlot.has(family.slot)) bySlot.set(family.slot, []);
    bySlot.get(family.slot).push(family);
  }
  // A slot a future game update adds is shown rather than dropped.
  const added = [...bySlot.keys()].filter((slot) => !SLOT_ORDER.includes(slot)).sort();
  return [...SLOT_ORDER, ...added].map((slot) => ({ slot, items: bySlot.get(slot).sort(byPriceThenName) }));
}

// Where each known container came from and when it was captured. A container
// counts as known by the same rule the owned pool uses: it has an item list.
// Storage is listed so that its items have a source and an age on the page too;
// whether the pool is complete does not depend on it.
function containerSources(account) {
  return ITEM_SECTIONS.filter((name) => Array.isArray(account.sections[name]?.value?.items)).map((name) => ({
    section: name,
    source: account.sections[name].source,
    at: account.sections[name].at,
  }));
}

export function createEngines({ datasets, store }) {
  let indexCache = null; // { equipmentAt, aliasesAt, index }
  let viewCache = null; // { key, view }: the last bank view, which is the active account's

  // Building the index walks every equipment row, so it is kept until new
  // equipment data or a new alias file arrives.
  function indexFor(equipment, aliases) {
    const equipmentAt = equipment.fetchedAt;
    const aliasesAt = fetchedAt(aliases);
    if (!indexCache || indexCache.equipmentAt !== equipmentAt || indexCache.aliasesAt !== aliasesAt) {
      indexCache = { equipmentAt, aliasesAt, index: buildItemIndex(equipment.value, aliases?.value ?? null) };
    }
    return indexCache.index;
  }

  function bankView(account, { equipment, aliases, mapping, prices }) {
    const base = { accountId: account.id, sources: containerSources(account), pricesAt: fetchedAt(prices) };
    if (!equipment) {
      const { gp, complete } = buildOwnedPool(account, NO_ITEMS, {});
      return {
        ...base,
        gp,
        complete,
        // Unknown, not zero: what is gear and what it is worth cannot be told yet.
        totalValue: null,
        notGearCount: null,
        unpricedCount: null,
        slots: SLOT_ORDER.map((slot) => ({ slot, items: [] })),
        dataAt: null,
      };
    }
    const pool = buildOwnedPool(account, indexFor(equipment, aliases), {
      mapping: mapping?.value ?? null,
      prices: prices?.value ?? null,
    });
    return {
      ...base,
      gp: pool.gp,
      complete: pool.complete,
      // null while the price data is missing: the pool does not pass GP alone off as the total.
      totalValue: pool.totalValue,
      notGearCount: pool.notGear.count,
      unpricedCount: pool.unpriced.count,
      slots: groupBySlot(pool.families),
      dataAt: equipment.fetchedAt,
    };
  }

  async function bank(accountId) {
    const account = store.get(accountId);
    if (!account) return null;

    // Asked every time: the registry answers from memory and is the one that
    // decides when a dataset is stale and has to be fetched again. A stale
    // copy comes back at once while the registry fetches a new one; the
    // data-status event that follows makes the Bank view ask again.
    const [equipment, aliases, mapping, prices] = await Promise.all(DATASET_NAMES.map((name) => datasets.get(name)));
    const data = { equipment, aliases, mapping, prices };

    // The view depends on nothing but the account and the four datasets, and
    // each of those changes its revision or fetch time when its content does.
    // The fetch time in the key is what turns that second call into a new view.
    const key = JSON.stringify([account.id, account.revision, ...DATASET_NAMES.map((name) => fetchedAt(data[name]))]);
    if (viewCache?.key !== key) viewCache = { key, view: bankView(account, data) };
    return viewCache.view;
  }

  return { bank };
}
