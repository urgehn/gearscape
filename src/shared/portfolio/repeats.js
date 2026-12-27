// An offer the player left out, written down a second time. After a login every slot of the Grand Exchange looks empty for
// a moment. GearScape then takes the offers for gone, and writes down as new what still stands there a little later. The
// new record knows nothing of what the player said of the old one, and would count again. This finds such records when the
// book is read. Nothing is stored for them: undo the word about the first, and they all count again.
//
// It goes by slot, since there is one offer in a slot at a time. B, the record just after A in its slot, is A seen again
// where A was left out by the player (or is left out by this rule itself), B has no answer of its own, and B is what A
// would look like now. Whether it is then left out as well hangs on what else is known:
//   - B was there before the player left A out: it counts. Of two rows the player left out one, and the other stays.
//   - B was first seen within five minutes of A leaving its slot, asking the same, and it looks like a login: it is left out too.
//     A login empties all slots at once and brings all of them back. So A stood in its slot when the player left it out, no other
//     slot was filled at the look that showed it gone, and of the others that went with it at least one came back as well.
//   - As soon as that, but nothing like a login: most likely the same order given again. It counts, and its row asks.
//   - Later than that, and GearScape did not see it begin: it may be the old offer after a long time away, or the same
//     order given again. It counts, and its row asks. The same holds where the times cannot be trusted, and where a
//     running offer comes back asking another price. So nothing real goes without a question.
//   - Later, and seen to begin: it is a new order, and counts.
// What comes after a B that counts is not left out by it.

import { asksTheSame, isEndUnseen, REOPENED_MS } from './book.js';

const isTime = (value) => Number.isSafeInteger(value) && value >= 0;

// The offers of each slot in the order they stood there: as they were first seen, and the one that stands in the slot now
// last, whatever its time says, since the clock of the computer can have been set back since. The order of the book will
// not do: two books of one account that were joined have what the other one saw at the end, however old.
export const slotsInOrder = (offers) => [...Map.groupBy(offers, ({ slot }) => slot).values()]
  .map((own) => own.toSorted((a, b) => Number(a.inSlot) - Number(b.inSlot) || a.at - b.at || a.lastAt - b.lastAt));

// Whether B is what A would look like when written down anew. One that had ended comes back just as it was, complete at
// first sight. One that was running has gone on in between at most: the same item on the same side, with no less done.
function looksLike(a, b) {
  if (a.side !== b.side || a.itemId !== b.itemId) return false;
  if (a.state === 'running') return b.done >= a.done && b.spent >= a.spent;
  return asksTheSame(a, b) && b.state !== 'running' && b.at === b.lastAt && b.done === a.done && b.spent === a.spent;
}

// → (a) → whether all that is known of the moment A left its slot fits a login: what the look itself showed, and whether of the other
// offers that left at that very look one came back within five minutes. Where no other left then, nothing speaks against it.
function loginFinder(slots) {
  const next = new Map(slots.flatMap((own) => own.map((offer, index) => [offer, own[index + 1] ?? null])));
  const leftAt = Map.groupBy([...next.keys()], ({ closedAt }) => closedAt);
  const cameBack = (offer) => {
    const back = next.get(offer);
    return back !== null && looksLike(offer, back) && back.at >= offer.closedAt && back.at - offer.closedAt <= REOPENED_MS;
  };
  return (a) => {
    if (a.leftAlone === true) return false;
    const others = leftAt.get(a.closedAt).filter((offer) => offer !== a);
    return others.length === 0 || others.some(cameBack);
  };
}

// What B is, that looks like the A before it, where the first of the chain was left out at `word`. → isOut, or null where
// it is an offer of its own.
function judge(a, b, word, isLogin) {
  const same = asksTheSame(a, b);
  const sinceLeft = a.closedAt === null ? null : b.at - a.closedAt;
  const isSoon = sinceLeft !== null && sinceLeft >= 0 && sinceLeft <= REOPENED_MS;
  // A running offer has one price. With another one it is another order, unless it came while the slots looked empty.
  if (!same && !isSoon) return null;
  // B stands after A, and its time says it was there before A left: the clock was set back, and no time here says anything.
  if (b.at < (a.closedAt ?? a.at)) return false;
  if (b.at <= word) return null;
  if (isSoon) return same && a.closedAt > word && isLogin(a);
  return b.begun ? null : false;
}

// offers: the offers of a whole book, of every item and market, since "the record just before it in its slot" is asked of
//   them all.
// leftOutAt(offer) → ms | null: when the player left that offer out. null where nobody knows, as for a word of the version
//   before: then nothing is taken for that offer seen again.
// → Map(id → { of, isOut }) of the records that look like one that was left out. of: the id of that one, the first of the
//   chain. isOut: true where the record is left out as well, false where it counts and its row asks.
export function repeatsOf(offers, { leftOutAt } = {}) {
  if (!Array.isArray(offers)) throw new TypeError('repeatsOf: expected the offers of a book');
  if (typeof leftOutAt !== 'function') throw new TypeError('repeatsOf: leftOutAt must be a function');
  const found = new Map();
  const firsts = new Map(); // id of one that is out by this rule → the offer the player left out
  const slots = slotsInOrder(offers);
  let isLogin = null; // worked out where it is asked for: few books have an offer that was left out
  for (const own of slots) {
    for (let index = 1; index < own.length; index += 1) {
      const [a, b] = [own[index - 1], own[index]];
      const first = a.counted === 'no' ? a : firsts.get(a.id);
      // An end that was not seen means that something else stood in the slot since: whatever stands there now came after it.
      if (first === undefined || b.counted !== 'auto' || isEndUnseen(a) || !looksLike(a, b)) continue;
      const word = leftOutAt(first);
      const isOut = isTime(word) ? judge(a, b, word, (offer) => (isLogin ??= loginFinder(slots))(offer)) : null;
      if (isOut === null) continue;
      found.set(b.id, { of: first.id, isOut });
      if (isOut) firsts.set(b.id, first);
    }
  }
  return found;
}
