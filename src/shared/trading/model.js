// The GE Trading Assistant's per-account data model: the watchlist, persisted by the account store
// under manual.trading. Everything here is pure: no Node built-ins, no I/O, so the preload may
// bundle it and the tests run it directly. A clone of the structure of shared/playstyle/model.js.

// Keeps a patch or a file from growing an account file without end. Over the cap, entries are
// dropped from the front.
export const MAX_WATCHLIST = 100;

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isItemId = (value) => Number.isSafeInteger(value) && value > 0;
const isTs = (value) => Number.isFinite(value) && value >= 0;

// The optional fields of a watchlist entry and what each may hold.
const OPTIONAL_FIELDS = Object.freeze({
  note: (value) => typeof value === 'string',
  targetBuy: Number.isFinite,
  targetSell: Number.isFinite,
});

// The empty trading state, the shape every account carries so the rest of the app can rely on it.
export function emptyTrading() {
  return { watchlist: [] };
}

// The well-formed parts of one watchlist entry, { id, addedAt, note?, targetBuy?, targetSell? }; null
// without a usable item id or timestamp. A wrong-typed optional field is left out, the entry stays.
export function cleanWatchEntry(value) {
  if (!isPlainObject(value) || !isItemId(value.id) || !isTs(value.addedAt)) return null;
  const entry = { id: value.id, addedAt: value.addedAt };
  for (const [field, valid] of Object.entries(OPTIONAL_FIELDS)) {
    if (valid(value[field])) entry[field] = value[field];
  }
  return entry;
}

// The well-formed entries, one per item id (the first seen), capped.
function watchList(list) {
  const byId = new Map();
  for (const value of Array.isArray(list) ? list : []) {
    const entry = cleanWatchEntry(value);
    if (entry && !byId.has(entry.id)) byId.set(entry.id, entry);
  }
  return [...byId.values()].slice(-MAX_WATCHLIST);
}

// The well-formed parts of a whole trading object (a file's or a patch's). Each field defaults to
// empty, so a legacy file with no trading revives to the empty shape.
export function cleanTrading(value) {
  const trading = emptyTrading();
  if (!isPlainObject(value)) return trading;
  trading.watchlist = watchList(value.watchlist);
  return trading;
}

// Folds an `rsn:` account's trading state (shadow) into the hash account's (target). IDEMPOTENT: it
// is re-run after a crash (accountStore.js), so it is a union by item id, never an append. Where both
// hold an item, the target's entry wins whole, in the target's place. Only shadow-only entries go in
// front, so over the cap nothing of the target's is ever dropped.
export function mergeTrading(target, shadow) {
  const t = cleanTrading(target);
  const s = cleanTrading(shadow);
  const own = new Set(t.watchlist.map((entry) => entry.id));
  return { watchlist: watchList([...s.watchlist.filter((entry) => !own.has(entry.id)), ...t.watchlist]) };
}
