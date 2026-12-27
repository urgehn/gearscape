// What GearScape saw of the Grand Exchange between two times, and what Bank made of it, as one file a player can hold against
// their own list of the offers they gave (scripts/ge-check). It is for a test against the game, and it is made only when the
// player asks for it. Pure: the notes, the books and the place of the file are the caller's.
//
//   readings  what stood in the slots at each look that was noted (notes.js), so that the looks can be played again
//   records   the offers in Bank's book that stood in a slot at some time between the two, as far as GearScape saw, each with
//             how sure Bank is of it (portfolio/states.js). They are as the book has them when the file is made.
//
// The file is meant to be shown to somebody else, so it says nothing of who played or when:
//   - a time is minutes since the first of the two times, with two decimals, and never a date;
//   - an account is 1, 2, … in the order they were first seen in that time;
//   - a world is its kind, 'ordinary', 'hardcore' or 'other', or null where the list does not place it;
//   - an item is its name.
// No name of a player, no account number, no experience, no world number and no id of a record is in it. Of an account the
// player removed or hid there is only how many readings were left out.
//
//   m       when the look was. last: the look before it in the same run of GearScape, null at the start of one. What changed lies
//           between the two.
//   login   the reading began a stay: a login, or another world. opened: it began a run of GearScape.
//   taken   'yes' where the notes say it was the account's own save, 'no' where it was taken for another one, 'waiting' where
//           nobody could tell. A reading that was refused by mistake is a fault a test must find, so those stay in.
//   closed  from the last look of a run to the first of the next, where GearScape looked at no account in between. It went on
//           looking between two readings of one run, also where the look before the second changed nothing and is no reading.
//
// Where GearScape was looking before the first time and went on, what it last saw before stands as the first reading of that
// account, at minute 0. The first reading of an account always begins a run here: the file knows of no look before it.

export const CHECK_KIND = 'gearscape-check';
export const CHECK_VERSION = 1;
export const CHECK_SPAN_MS = 7 * 24 * 60 * 60_000;

const KINDS = ['ordinary', 'hardcore', 'other'];

// How sure Bank is of a record: the four states of portfolio/states.js, written out here since nothing that keeps the notes
// reads from Bank (test/shell.test.js). A test holds the two lists to be the same.
export const CHECK_MARKS = Object.freeze(['confirmed', 'twice', 'missing', 'corrected']);

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;

// The spans in which nothing was looked at, between the first and the last of `spans`: [[start, end], …] of looking.
function gapsOf(spans) {
  const gaps = [];
  let end = null;
  for (const [start, stop] of spans.toSorted((a, b) => a[0] - b[0])) {
    if (end !== null && start > end) gaps.push([end, start]);
    end = end === null ? stop : Math.max(end, stop);
  }
  return gaps;
}

// accounts: [{ id, sights }], sights as readNotes() gives them. unread: how many lines of the notes could not be read.
// books: Map(account id → the offers of Bank's book, each with `mark`: its state).
// from, to: the two times, at most CHECK_SPAN_MS apart. nameOf(itemId) → the name of an item, or null.
// worldAt(world, at) → the kind of a world at that time, or null. isShown(id): the account is neither hidden nor removed.
// version: of GearScape. → the file as an object, or null where it would hold no reading.
export function checkFile({ accounts, unread, books }, { from, to, nameOf, worldAt, isShown, version }) {
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from >= to || to - from > CHECK_SPAN_MS) {
    throw new TypeError('checkFile: expected two times, the first before the second and at most seven days apart');
  }
  if ([nameOf, worldAt, isShown].some((given) => typeof given !== 'function')) throw new TypeError('checkFile: nameOf, worldAt and isShown must be functions');
  if (typeof version !== 'string' || version === '') throw new TypeError('checkFile: expected the version of GearScape');
  if (!Array.isArray(accounts) || accounts.some((account) => typeof account?.id !== 'string' || !Array.isArray(account.sights))) {
    throw new TypeError('checkFile: expected the sights of each account');
  }
  if (!isCount(unread)) throw new TypeError('checkFile: expected how many lines could not be read');
  if (!(books instanceof Map)) throw new TypeError('checkFile: expected the books by account');

  const minute = (at) => Math.round((Math.min(Math.max(at, from), to) - from) / 600) / 100;
  const isBetween = ({ at }) => at >= from && at <= to;
  const itemOf = (itemId) => (itemId === null ? null : nameOf(itemId) ?? `item ${itemId}`);
  const kindOf = (world, at) => {
    const kind = world === null ? null : worldAt(world, at) ?? null;
    if (kind !== null && !KINDS.includes(kind)) throw new TypeError('checkFile: a world is ordinary, hardcore or other');
    return kind;
  };

  // The looks of one account in that time, the oldest first. since: the reading before in the same run, the look itself at its start.
  const looksOf = (sights) => {
    const inOrder = sights.toSorted((a, b) => a.at - b.at);
    const between = inOrder.filter(isBetween);
    if (between.length === 0) return [];
    const before = inOrder.findLast(({ at }) => at < from);
    const isCarried = before !== undefined && between[0].at > from && between[0].last !== null;
    const carried = isCarried ? [{ ...before, at: from }] : [];
    return [...carried, ...between].map((sight, index, all) => {
      const last = index === 0 ? null : sight.last;
      return { ...sight, last, since: last === null ? sight.at : all[index - 1].at };
    });
  };

  const { true: shown = [], false: hidden = [] } = Object.groupBy(accounts, ({ id }) => isShown(id) === true);
  const seen = shown
    .map(({ id, sights }) => ({ id, looks: looksOf(sights) }))
    .filter(({ looks }) => looks.length > 0)
    .sort((a, b) => a.looks[0].at - b.looks[0].at)
    .map((account, index) => ({ ...account, number: index + 1 }));
  if (seen.length === 0) return null;

  const looks = seen
    .flatMap(({ number, looks: own }) => own.map((look) => ({ ...look, number })))
    .sort((a, b) => a.at - b.at);
  const records = seen
    .flatMap(({ id, number }) => (books.get(id) ?? []).map((offer) => ({ offer, number })))
    .filter(({ offer }) => offer.at <= to && (offer.inSlot || (offer.closedAt ?? offer.lastAt) >= from))
    .sort((a, b) => a.offer.at - b.offer.at || a.number - b.number || a.offer.slot - b.offer.slot);

  return {
    kind: CHECK_KIND,
    v: CHECK_VERSION,
    version,
    unread,
    leftOut: hidden.reduce((sum, { sights }) => sum + sights.filter(isBetween).length, 0),
    closed: gapsOf(looks.map(({ at, since }) => [since, at])).map(([start, end]) => [minute(start), minute(end)]),
    readings: looks.map(({ number, at, last, from: stayFrom, world, own, offers }) => ({
      account: number,
      m: minute(at),
      last: last === null ? null : minute(last),
      login: at === stayFrom,
      opened: last === null,
      world: kindOf(world, at),
      taken: own === true ? 'yes' : own === false ? 'no' : 'waiting',
      offers: offers.map(({ slot, side, itemId, listed, total, done, spent, state }) => ({
        slot, side, item: itemOf(itemId), price: listed, total, done, gp: spent, state,
      })),
    })),
    records: records.map(({ offer, number }) => {
      if (!CHECK_MARKS.includes(offer.mark)) throw new TypeError('checkFile: a record of Bank needs its state');
      return {
        account: number, m: minute(offer.at), last: minute(offer.lastAt), side: offer.side, item: itemOf(offer.itemId),
        price: offer.listed, total: offer.total, done: offer.done, gp: offer.spent, mark: offer.mark,
      };
    }),
  };
}
