// Ownership: what of a wiki name the account holds. Counts every item id over the synced
// containers, lets a Grand Exchange set item count as its pieces, and picks, for an ItemRef,
// the held copy worth wearing, with its state (usable, degraded, uncharged, broken) read from
// the id that is really held, before any alias is followed.
//
// "Held" is what the synced data shows. An id that is not found may still be on the account
// when a container is unknown; `bankKnown` and `poolComplete` say how much is known.

import { ownedCounts, poolComplete } from './owned.js';

export { variantClass } from './wikiIndex.js';

// The order find() prefers the copies of an item in.
const CLASS_RANK = { usable: 0, degraded: 1, uncharged: 2, broken: 3 };

// The piece a set lists: the page of that name, shown by its default version. The potion sets
// list a dose ("Super attack(4)"), which is an item name and no page.
function pieceId(index, name) {
  return index.displayId(name) ?? index.idsOfName(name)[0] ?? null;
}

// itemSets: the curated table { sets: [{ set, pieces: [itemName] }] }, or null.
// → Map<setItemId, [pieceId]>. A set whose name or any piece does not resolve is left out:
// half a set would count pieces the set item does not hold.
export function resolveItemSets(itemSets, index) {
  const sets = new Map();
  for (const entry of Array.isArray(itemSets?.sets) ? itemSets.sets : []) {
    const setIds = index.idsOfName(entry?.set);
    const pieces = (Array.isArray(entry?.pieces) ? entry.pieces : []).map((piece) => pieceId(index, piece));
    if (pieces.length === 0 || pieces.includes(null) || pieces.some((piece) => setIds.includes(piece))) continue;
    for (const id of setIds) {
      if (!sets.has(id)) sets.set(id, [...new Set(pieces)]);
    }
  }
  return sets;
}

// counts: Map<id, qty>. sets: from resolveItemSets, or nothing.
// → { counts, viaSet }: new counts in which every held set item also counts as each of its
// pieces, and, for a piece that is held in no other way, the set item it comes from.
export function expandItemSets(counts, sets) {
  const expanded = new Map(counts);
  const viaSet = new Map();
  for (const [setId, pieces] of sets ?? []) {
    const qty = counts.get(setId) ?? 0;
    if (qty <= 0) continue;
    for (const piece of pieces) {
      expanded.set(piece, (expanded.get(piece) ?? 0) + qty);
      if (!counts.has(piece) && !viaSet.has(piece)) viaSet.set(piece, setId);
    }
  }
  return { counts: expanded, viaSet };
}

// account: an Account, or null. index: from buildWikiItemIndex. sets: from resolveItemSets.
// The result holds Maps and stays in the main process.
export function createOwnership({ account, index, sets }) {
  const bank = account?.sections?.bank;
  const bankKnown = Array.isArray(bank?.value?.items);
  const { counts, viaSet } = expandItemSets(ownedCounts(account), sets);
  const unusable = new Set(Array.isArray(account?.manual?.unusable) ? account.manual.unusable : []);

  const qty = (id) => counts.get(id) ?? 0;

  // "I can't use this" is said of an item, so it holds for every version of it.
  const marked = (id) => unusable.size > 0 && (unusable.has(id) || index.family(id).some((member) => unusable.has(member)));

  // The held copy of a ref. A marked copy is only answered when no unmarked one is held, so
  // the caller can say why the item was passed over; a broken copy likewise. Of two copies that are as
  // good, the item the name names comes before one that only counts as it (ref.alsoIds).
  function find(ref) {
    const standIns = new Set(Array.isArray(ref?.alsoIds) ? ref.alsoIds : []);
    const held = [...new Set(Array.isArray(ref?.itemIds) ? ref.itemIds : [])]
      .filter((id) => qty(id) > 0)
      .map((id) => ({ id, qty: qty(id), marked: marked(id), cls: index.versionClass(id), loose: !index.hasRowOrAlias(id) }));
    if (held.length === 0) return null;

    held.sort((a, b) =>
      Number(a.marked) - Number(b.marked)
      || CLASS_RANK[a.cls] - CLASS_RANK[b.cls]
      || Number(a.loose) - Number(b.loose)
      || b.qty - a.qty
      || Number(standIns.has(a.id)) - Number(standIns.has(b.id))
      || a.id - b.id);

    const [best] = held;
    const ownRow = index.equipmentRow(best.id);
    const setId = viaSet.get(best.id) ?? null;
    return {
      ownedId: best.id,
      // What is really in a container: the set item when the piece was found through one.
      bankId: setId ?? best.id,
      qty: best.qty,
      cls: best.cls,
      version: (ownRow ? ownRow.version : index.row(best.id)?.anchor) ?? '',
      marked: best.marked,
      viaSet: setId,
    };
  }

  // Held ids by the slot each is worn in, read from the row it is worn as, in id order. Sorted
  // out once: selection asks for a slot again for every variant of every activity.
  let heldBySlot = null;
  function inSlot(slot) {
    if (heldBySlot === null) {
      heldBySlot = new Map();
      for (const id of [...counts.keys()].sort((a, b) => a - b)) {
        const worn = qty(id) > 0 ? index.equipmentFor(id)?.slot : undefined;
        if (worn === undefined) continue;
        if (!heldBySlot.has(worn)) heldBySlot.set(worn, []);
        heldBySlot.get(worn).push(id);
      }
    }
    return [...(heldBySlot.get(slot) ?? [])];
  }

  return {
    bankKnown,
    bankAt: bankKnown && Number.isFinite(bank.at) ? bank.at : null,
    bankSource: bankKnown && typeof bank.source === 'string' ? bank.source : null,
    qty,
    total: (ids) => [...new Set(ids)].reduce((sum, id) => sum + qty(id), 0),
    marked,
    poolComplete: poolComplete(account),
    counts,
    find,
    weapons: () => inSlot('weapon'),
    inSlot,
  };
}
