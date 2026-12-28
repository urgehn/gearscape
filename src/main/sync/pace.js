// How long to leave the hiscores alone after they said no. One no in a row asks for a minute, then two, four, eight, and
// fifteen from there on, so that an app that is left running does not go on asking a server that is busy or has shut it out.
// Where the answer itself says how long (Retry-After), that counts when it is longer. An answer starts it anew.
//
// One pace is for everything the app asks the hiscores, whichever account and table it is about: it is the server that
// says no, not the name. It is kept in memory only, so GearScape started again asks once and learns it anew.

import { HttpError } from '../http.js';

const MINUTE_MS = 60_000;
const STEPS_MS = [1, 2, 4, 8, 15].map((minutes) => minutes * MINUTE_MS);

const isAsked = (ms) => typeof ms === 'number' && Number.isFinite(ms) && ms > 0;

// now() → ms.
// → { waitMs(), answered(), failed(error) }
export function createPace({ now } = {}) {
  if (typeof now !== 'function') throw new TypeError('createPace: now must be a function');

  let inARow = 0; // how many times they said no since the last answer
  let wait = null; // { from, ms }: when the last of those came and how long to wait from then, null while none stands

  // They answered. That they do not know a name is an answer as well.
  function answered() {
    inARow = 0;
    wait = null;
  }

  return {
    // → for how many ms the hiscores are not to be asked, 0 when they may be asked now. A clock that was set back ends the
    // wait: by it the no has not come yet, and nobody knows how long ago it was.
    waitMs() {
      if (wait === null) return 0;
      const time = now();
      return time < wait.from ? 0 : Math.max(0, wait.from + wait.ms - time);
    },

    answered,

    // A request failed with that error. Without a network nothing reached the hiscores, so the pace stays as it is. Everything
    // else that is no answer is a no: a status, a timeout, a page instead of JSON, JSON that cannot be read, and what nobody
    // thought of, which is no reason to ask more often either.
    failed(error) {
      if (error instanceof HttpError && error.kind === 'network') return;
      if (error instanceof HttpError && error.status === 404) {
        answered();
        return;
      }
      const step = STEPS_MS[Math.min(inARow, STEPS_MS.length - 1)];
      const asked = error instanceof HttpError && isAsked(error.retryAfterMs) ? error.retryAfterMs : 0;
      inARow += 1;
      wait = { from: now(), ms: Math.max(step, asked) };
    },
  };
}
