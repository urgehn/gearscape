// How many of an item the account has, where the containers alone cannot say it. The bank is only read while it is open, and a
// tackle box, a looting bag and the like only when they are: until then RuneLite gives an older copy of them. So what was sold
// out of a box would still be in it, and what was bought and went into a closed bank would be nowhere. The offers GearScape saw
// tell the difference. A newer reading always wins: once a container was read after the last offer, it alone counts.
//
// A start is how many there were just before an offer was given: from there on it is that number, with what was bought and
// without what was sold. The book (book.js) keeps them, by item id:
//   stock: { [itemId]: { at, count, isSeen? } }
//   at: when the offer was first seen. count: how many there were before it. isSeen: all of it was seen in a container since, so
//   what is missing from then on was used, lost or given away.
// Where nobody saw what was there before an offer there is no start, and nothing is added for it. The page says so (cost.js).

const HERE = ['bank', 'inventory', 'equipment'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isCount = (value) => Number.isSafeInteger(value) && value > 0;
const isAmount = (value) => Number.isSafeInteger(value) && value >= 0;
const between = (value, least, most) => Math.min(most, Math.max(least, value));

const itemsOf = (sections, name) => {
  const items = sections?.[name]?.value?.items;
  return Array.isArray(items) ? items.filter((item) => isCount(item?.id) && isCount(item?.qty)) : [];
};
const copiesOf = (sections) => {
  const copies = sections?.storage?.value?.copies;
  return Array.isArray(copies) ? copies.filter((copy) => Number.isFinite(copy?.at) && Array.isArray(copy.items)) : [];
};

// → { bankAt, of(id) → { here: in what was read as it is, the bank among it, copied: in older copies of storage, copyAt: the
//     newest time of those that hold it, or null }, namesOf(id) → the names of the containers those are copies of }
function readingOf(sections) {
  const [here, copied, copyAt, names] = [new Map(), new Map(), new Map(), new Map()];
  const add = (counts, id, qty) => counts.set(id, (counts.get(id) ?? 0) + qty);
  for (const name of [...HERE, 'storage']) for (const { id, qty } of itemsOf(sections, name)) add(here, id, qty);
  for (const { name, at, items } of copiesOf(sections)) {
    for (const { id, qty } of items) {
      add(copied, id, qty);
      add(here, id, -qty);
      copyAt.set(id, Math.max(at, copyAt.get(id) ?? at));
      names.set(id, [...new Set([...(names.get(id) ?? []), name])]);
    }
  }
  return {
    bankAt: sections?.bank?.at ?? null,
    namesOf: (id) => names.get(id) ?? [],
    of: (id) => ({ here: Math.max(0, here.get(id) ?? 0), copied: copied.get(id) ?? 0, copyAt: copyAt.get(id) ?? null }),
  };
}

const unitsOf = (offers, side) => offers.reduce((sum, offer) => sum + (offer.side === side ? offer.done : 0), 0);
// When an offer was last known to hold something: in its slot it still may.
const leftAt = ({ inSlot, closedAt, lastAt }) => (inSlot ? Infinity : closedAt ?? lastAt);

// offers: those of the item that count. → { qty, unseen: how many of them no container shows, less: how many a copy shows too many }
function settle({ here, copied, copyAt }, { offers, start, bankAt }) {
  const visible = here + copied;
  const isSoldSince = copied > 0 && offers.some(({ side, lastAt }) => side === 'sell' && lastAt > copyAt);
  if (start === null) {
    // Nobody saw where the ones that were sold came from. Out of the copy they came where there are no others.
    if (!isSoldSince || here > 0) return { qty: visible, unseen: 0, less: 0 };
    const since = offers.filter(({ at }) => at > copyAt);
    const less = between(unitsOf(since, 'sell') - unitsOf(since, 'buy'), 0, copied);
    return { qty: visible - less, unseen: 0, less };
  }
  const expected = expectedOf(start, offers);
  const coming = start.isSeen === true ? [] : offers.filter((offer) => offer.side === 'buy' && (bankAt === null || leftAt(offer) > bankAt));
  const unseen = between(expected - visible, 0, unitsOf(coming, 'buy'));
  const less = isSoldSince ? between(visible - expected, 0, copied) : 0;
  return { qty: visible + unseen - less, unseen, less };
}

function expectedOf({ at, count }, offers) {
  const since = offers.filter((offer) => offer.at >= at);
  return Math.max(0, count + unitsOf(since, 'buy') - unitsOf(since, 'sell'));
}

// A start by which there are `qty` now, with all that is known of these offers, and by which those that still run go on counting.
function startNow(at, qty, offers) {
  const from = Math.min(at, ...offers.filter(({ inSlot }) => inSlot).map((offer) => offer.at));
  const since = offers.filter((offer) => offer.at >= from);
  return { at: from, count: Math.max(0, qty - unitsOf(since, 'buy') + unitsOf(since, 'sell')) };
}

// → (id) → those of these offers that are for that item.
function byItemOf(offers) {
  const byItem = Map.groupBy(offers, ({ itemId }) => itemId);
  return (id) => byItem.get(id) ?? [];
}

const startOf = ({ stock }, id) => (Object.hasOwn(stock ?? {}, id) ? stock[id] : null);

// sections: of an account as the store has it, null for none. counted: { offers, stock }, the offers that count of a book
// (countedOffers() in aside.js) and its starts. → (id) → as settle() has it.
function stockOf(sections, counted) {
  const [reading, offersOf] = [readingOf(sections), byItemOf(counted.offers)];
  return (id) => settle(reading.of(id), { offers: offersOf(id), start: startOf(counted, id), bankAt: reading.bankAt });
}

// --- what the Bank view counts --------------------------------------------------------------------

// → { sections: those of the account with the storage as it is after what was sold, and what no container shows under `exchange`,
//     less: Map(id → { units, at, names }), how many were taken off a copy, of when that is and of which containers }. The same sections where nothing is to be said.
// counted: as for stockOf().
export function settledSections(sections, counted) {
  const [stock, reading] = [stockOf(sections, counted), readingOf(sections)];
  const ids = new Set(counted.offers.map(({ itemId }) => itemId));
  const found = [...ids].map((id) => ({ id, ...stock(id) })).filter(({ unseen, less }) => unseen > 0 || less > 0);
  if (found.length === 0) return { sections, less: new Map() };
  const taken = new Map(found.filter(({ less }) => less > 0).map(({ id, less }) => [id, less]));
  const next = { ...sections };
  if (taken.size > 0) {
    const items = itemsOf(sections, 'storage').map(({ id, qty }) => ({ id, qty: qty - (taken.get(id) ?? 0) })).filter(({ qty }) => qty > 0);
    next.storage = { ...sections.storage, value: { ...sections.storage.value, items } };
  }
  const unseen = found.filter((item) => item.unseen > 0).map((item) => ({ id: item.id, qty: item.unseen }));
  if (unseen.length > 0) next.exchange = { value: { items: unseen } };
  return { sections: next, less: new Map([...taken].map(([id, units]) => [id, { units, at: reading.of(id).copyAt, names: reading.namesOf(id) }])) };
}

// Whether the count of an item goes by its offers, so that none of them is still to come (cost.js).
export const isFollowed = ({ stock }, ids) => ids.some((id) => Object.hasOwn(stock ?? {}, id));

// --- following it ---------------------------------------------------------------------------------

// Whether an offer was given between two looks.
function isJustGiven(seen, before) {
  const then = before.offers.find(({ slot }) => slot === seen.slot);
  return then === undefined || then.side !== seen.side || then.itemId !== seen.itemId || then.done > seen.done || (then.state !== 'running' && seen.state === 'running');
}

// The start once the containers were read again: gone where they alone tell, marked where all of it was seen.
function after(start, { id, offers, isOpen, reading }) {
  if (isOpen) return start;
  const [held, since] = [reading.of(id), offers.filter(({ at }) => at >= start.at)];
  const isCopyOld = offers.some(({ side, lastAt }) => side === 'sell' && held.copyAt !== null && lastAt > held.copyAt);
  const last = Math.max(start.at, ...offers.map(leftAt));
  if (!isCopyOld && reading.bankAt !== null && reading.bankAt >= last) return null;
  if (start.isSeen === true || since.length === 0 || held.here + held.copied < expectedOf(start, offers)) return start;
  return { ...start, isSeen: true };
}

// One look at the exchange. book: with what seeOffers() made of that look, was: the book before it. seen: { at, offers, sections }
// of the look, before: { offers, sections } of the one before, null where none belongs to it or where that one says nothing of the
// slots. isGear(itemId): what is followed. countedOf(book): → the offers of it that count.
// → the book, the same object where nothing changed.
export function followStock(book, was, { at, offers, sections }, { before, isGear, countedOf }) {
  const counted = { offers: countedOf(book), stock: book.stock };
  const next = new Map(Object.entries(book.stock ?? {}).map(([id, start]) => [Number(id), start]));
  const [now, offersOf, reading] = [stockOf(sections, counted), byItemOf(counted.offers), readingOf(sections)];
  const isOpen = (id, look) => look.offers.some(({ itemId }) => itemId === id);
  for (const seen of offers) {
    const id = seen.itemId;
    if (!isGear(id)) continue;
    const known = next.get(id) ?? null;
    if (before !== null && isJustGiven(seen, before)) {
      const isGoingOn = known !== null && (isOpen(id, before) || known.at === at || !offersOf(id).some((offer) => offer.at >= known.at && offer.at < at));
      if (!isGoingOn) next.set(id, { at, count: stockOf(before.sections, { offers: countedOf(was), stock: was.stock })(id).qty });
    } else if (before === null && (known === null || known.isSeen === true) && seen.side === 'buy' && seen.done === 0) {
      next.set(id, startNow(at, now(id).qty, offersOf(id)));
    }
  }
  // What was sold out of a copy before anybody followed it stays taken off, whatever comes into the bank later.
  for (const id of new Set(copiesOf(sections).flatMap(({ items }) => items.map((item) => item.id)))) {
    if (!next.has(id) && isGear(id) && now(id).less > 0) next.set(id, startNow(at, now(id).qty, offersOf(id)));
  }
  for (const [id, start] of next) {
    const kept = after(start, { id, offers: offersOf(id), isOpen: isOpen(id, { offers }), reading });
    if (kept === null) next.delete(id);
    else next.set(id, kept);
  }
  return withStock(book, Object.fromEntries(next));
}

const isSameStart = (a, b) => a !== undefined && a.at === b.at && a.count === b.count && a.isSeen === b.isSeen;

// The book with these starts, and without any where there are none: a file of an older version has none either.
export function withStock(book, stock) {
  const [old, ids] = [book.stock ?? {}, Object.keys(stock)];
  if (ids.length === Object.keys(old).length && ids.every((id) => isSameStart(old[id], stock[id]))) return book;
  const { stock: _old, ...rest } = book;
  return ids.length === 0 ? rest : { ...rest, stock };
}

// The well-formed starts of whatever a file held.
export function cleanStock(raw) {
  if (!isObject(raw)) return {};
  return Object.fromEntries(Object.entries(raw)
    .filter(([id, start]) => /^[1-9]\d*$/.test(id) && isObject(start) && isAmount(start.at) && isAmount(start.count))
    .map(([id, { at, count, isSeen }]) => [id, { at, count, ...(isSeen === true && { isSeen }) }]));
}
