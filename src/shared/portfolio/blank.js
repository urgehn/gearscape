// When the Grand Exchange looked empty and was not. After a login RuneLite fills the slots a moment later than it writes them
// down, so for a look or two all of them seem empty. A finished offer that stands there again after that was never collected.
// But a player who collects an offer and gives the same order again shows the very same, and does so far more often. Pure: the
// looks are the caller's (main/portfolio/watch.js), and what an offer has to be like to be the same one is the book's (book.js).
//
//   { since, until, filled, isLogin, vanished }   the newest while in which every slot was empty
//
// since, until: from its first look to the first one after it that showed something, until null while it lasts. What was there
// before the first look of a run is not known, so it counts as such a while. filled: the slots that were seen filled since.
// isLogin: whether something after its beginning was the first look after a login, or after a while without any. vanished: the
// offers that were still running just before it.

const LONG_AGO = -Infinity;

export const NO_LOOK_YET = Object.freeze({ since: LONG_AGO, until: null, filled: Object.freeze([]), isLogin: true, vanished: Object.freeze([]) });

// What is known after one more look. offers: what stands in the slots. before: the offers of the look it follows on, null where it
// follows on none.
export function afterLook(blank, { at, offers, before }) {
  const isLogin = blank.isLogin || before === null;
  if (offers.length > 0) {
    return { ...blank, until: blank.until ?? at, filled: [...new Set([...blank.filled, ...offers.map(({ slot }) => slot)])], isLogin };
  }
  if (blank.until === null) return { ...blank, isLogin };
  return { since: at, until: null, filled: [], isLogin: before === null, vanished: (before ?? []).filter(({ state }) => state === 'running') };
}

// One that runs can end and be collected between two looks, so that it was gone proves nothing. That it stands there again does.
const isBack = (gone, offers) => offers.some(({ slot, side, itemId, done, spent }) =>
  slot === gone.slot && side === gone.side && itemId === gone.itemId && done >= gone.done && spent >= gone.spent);

// Whether an offer that was closed may have been in its slot all the time, seen from a look that shows the like of it there again.
// It has to have been closed while every slot looked empty, its slot not seen filled since, and something has to say that they
// only looked so: a login, or an offer that ran before and is back too.
export function onlyLookedEmpty({ since, until, filled, isLogin, vanished }, { slot, closedAt }, { offers, before }) {
  if (closedAt < since || (until !== null && closedAt > until) || filled.includes(slot)) return false;
  return isLogin || before === null || vanished.some((gone) => isBack(gone, offers));
}
