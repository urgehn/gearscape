// How sure Bank is of a record. Nothing of this is stored: it is worked out from the book each time it is read.
//
//   confirmed: seen in the Grand Exchange, and nothing speaks against it.
//   twice:     it may be there twice. It counts, and its row asks.
//   missing:   something may be missing with it: more was bought after GearScape last looked, or GearScape left it out by
//              itself.
//   corrected: the player wrote it, or said something of it. That word stands, whatever is seen later.
//
// These are four words for what GearScape knows, not a check against the game: a confirmed record has not been held
// against the game's own list of offers.

import { asksTheSame, REOPENED_MS } from './book.js';
import { slotsInOrder } from './repeats.js';

export const STATES = Object.freeze(['confirmed', 'twice', 'missing', 'corrected']);

// Whether B, the record just after A in its slot, may be A written down a second time: A had ended, and B was there, complete
// at first sight and just as A ended, up to five minutes after A left the slot. It may as well be the same order given again
// at once. Nobody can tell the two apart.
function looksTwice(a, b) {
  if (a.state === 'running' || a.closedAt === null || b.state === 'running' || b.at !== b.lastAt) return false;
  const sinceLeft = b.at - a.closedAt;
  return asksTheSame(a, b) && b.done === a.done && b.spent === a.spent && sinceLeft >= 0 && sinceLeft <= REOPENED_MS;
}

// Which record before own[index] in its slot it may be the same as, or null. It is asked about and counts until the player
// answers. One that was left out counts nowhere, so there is nothing it could be there twice with: then it is held against the
// one before that, which it may be the same as just as well. Without this, leaving out the second of three would take the
// question off the third. What becomes of one that was seen after the word about it is not this rule's (repeats.js).
function twinOf(own, index) {
  if (own[index].counted !== 'auto') return null;
  for (let before = index - 1; before >= 0 && looksTwice(own[before], own[before + 1]); before -= 1) {
    if (own[before].counted !== 'no') return own[before];
  }
  return null;
}

// offers: the offers of a whole book, of every item and market, as for repeatsOf().
// → Map(id → the id of the last one before it in its slot that counts and that it may be the same as)
export function twinsOf(offers) {
  if (!Array.isArray(offers)) throw new TypeError('twinsOf: expected the offers of a book');
  const found = new Map();
  for (const own of slotsInOrder(offers)) {
    own.forEach((offer, index) => {
      const twin = twinOf(own, index);
      if (twin !== null) found.set(offer.id, twin.id);
    });
  }
  return found;
}

// row: a row of the history (cost.js), of the kind 'typed', 'trade' or 'offer'.
// For a row of an offer: offer: the one of the book. repeat: what repeatsOf() says of it, or null. isTwin: whether twinsOf()
// names it. hasWord: whether the player chose a market for it.
// The first line that fits decides. What GearScape leaves out by itself is never called corrected, since the player said
// nothing of that record.
export function stateOf(row, { offer = null, repeat = null, isTwin: twin = false, hasWord = false } = {}) {
  if (row?.kind === 'typed' || row?.kind === 'trade') return 'corrected';
  if (row?.kind !== 'offer') throw new TypeError('stateOf: expected a row of the history');
  if (offer === null) throw new TypeError('stateOf: a row of an offer needs the offer of the book');
  if (row.counted !== 'auto' || hasWord) return 'corrected';
  if (repeat?.isOut === true) return 'missing';
  if (row.near || twin || repeat !== null) return 'twice';
  if (offer.state === 'running' && !offer.inSlot) return 'missing';
  return 'confirmed';
}
