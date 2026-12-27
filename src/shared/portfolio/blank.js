// When the Grand Exchange looked empty and was not. After a login RuneLite fills the slots a moment later than it writes them
// down, so for a look or two all of them seem empty. A finished offer that stands there again after that was never collected.
// But a player who collects an offer and gives the same order again shows the very same, and does so far more often. Pure: the
// looks are the caller's (main/portfolio/watch.js), and what an offer has to be like to be the same one is the book's (book.js).
//
//   { since, until, filled, isOver, isLogin, vanished }   the newest while in which every slot was empty
//
// since, until: from its first look to the first one after it that showed something, until null while it lasts. What was there
// before the first look of a run is not known, so it counts as such a while. filled: the slots that were seen filled since.
// isOver: whether a look since then showed no slot filled that was not before: they had all come back, and what was still empty was.
// isLogin: whether its first look was the first one after a login, or after a while without any. Slots that were empty before a
// login were emptied in sight. vanished: the offers just before it that were still running, with something done.

import { asksTheSame } from './book.js';

const LONG_AGO = -Infinity;

export const NO_LOOK_YET = Object.freeze({ since: LONG_AGO, until: null, filled: Object.freeze([]), isOver: false, isLogin: true, vanished: Object.freeze([]) });

// What is known after one more look. offers: what stands in the slots. before: the offers of the look it follows on, null where it
// follows on none.
export function afterLook(blank, { at, offers, before }) {
  if (offers.length > 0) {
    const filled = [...new Set([...blank.filled, ...offers.map(({ slot }) => slot)])];
    return { ...blank, until: blank.until ?? at, filled, isOver: blank.isOver || filled.length === blank.filled.length };
  }
  if (blank.until === null) return blank;
  const vanished = (before ?? []).filter(({ state, done }) => state === 'running' && done > 0);
  return { since: at, until: null, filled: [], isOver: false, isLogin: before === null, vanished };
}

// One that runs can end and be collected between two looks, so that it was gone proves nothing. That it stands there again does,
// with as much done as it had: the same order given anew seldom has that at once. One with nothing done looks like any new order,
// and one at another price is another order.
const isBack = (gone, offers) => offers.some((offer) =>
  offer.slot === gone.slot && asksTheSame(offer, gone) && offer.done >= gone.done && offer.spent >= gone.spent);

// Whether an offer that was closed may have been in its slot all the time, seen from a look that shows the like of it there again.
// It has to have been closed while every slot looked empty, its slot not seen filled since nor left empty by the rest, and
// something has to say that they only looked so: a login, or an offer that ran before and is back too.
export function onlyLookedEmpty({ since, until, filled, isOver, isLogin, vanished }, { slot, closedAt }, { offers, before }) {
  if (isOver || closedAt < since || (until !== null && closedAt > until) || filled.includes(slot)) return false;
  return isLogin || before === null || vanished.some((gone) => isBack(gone, offers));
}
