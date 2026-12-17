// Favourites were a single global list (settings.favoriteBosses); Layer 2a makes them per-account
// (manual.playstyle.favourites). The two reconcile without losing the legacy list: an account with
// no per-account favourites yet shows the legacy global list, and the first per-account write imports
// that list wholesale (effectiveFavourites then toggleFavourite, written as a whole), after which the
// account's own list stands alone. The global list is never written again, so an older build still
// finds it — a downgrade keeps the favourites it last knew.

const listOf = (value) => (Array.isArray(value) ? value : []);

// The favourites to show for an account: its own per-account list when it has one, otherwise the
// legacy global list. Always a fresh array, never the stored one.
export function effectiveFavourites(perAccount, globalFavourites) {
  const own = listOf(perAccount);
  return own.length > 0 ? [...own] : [...listOf(globalFavourites)];
}

// Toggle one boss key in a favourites list: remove it when present, add it at the end when not.
// Order is otherwise kept and repeats are dropped, so the result is a clean list either way.
export function toggleFavourite(current, key) {
  const list = [...new Set(listOf(current))];
  return list.includes(key) ? list.filter((item) => item !== key) : [...list, key];
}
