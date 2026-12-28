// What every item was worth 30 days ago, for the change over 30 days of the Bank view and its alerts, or one day ago, by which
// the trade alerts know a fall (main/index.js makes one of each).
// The wiki's prices API gives the averages of any past hour, all items in one answer. Three hours of
// that day are asked for, because many items do not trade in every hour. What comes is held in memory
// only, and kept out of Chromium's cache on disk (noStore): GearScape stores no history of prices.

import { combineHours } from '../../shared/portfolio/trend.js';
import { PRICES_BASE, parse1h } from '../wiki/prices.js';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

// The hours asked for, counted from the one `days` ago.
const HOURS = [-8, 0, 8];
// Prices of 30 days ago hardly change in half a day.
const KEPT_MS = 12 * HOUR_MS;
// While no newer ones come, the old ones serve for this long. Older, they are of 31 days ago and more.
const HELD_MS = DAY_MS;
// The page is loaded again on every try that ended and on every change of the account, so without a
// pause an app that is offline would ask without end.
const RETRY_MS = 10 * MINUTE_MS;
const MAX_RETRY_MS = 2 * HOUR_MS;

// What is of one day ago is out of date sooner.
export const DAY_AGO = Object.freeze({ days: 1, hours: Object.freeze([-2, 0, 2]), keptMs: 2 * HOUR_MS, heldMs: 4 * HOUR_MS });

// http: the client of the datasets, whose limit on requests under way it then shares.
// → ask(): fetches the prices, unless some are held that were asked for less than 12 hours ago or the
//     last try failed a moment ago (keptMs; those of a day ago less long). → true once a try is over, however it ended, and false where none
//     was made: only a try is something to tell a page about. All who ask during a try get the same
//     promise. It never rejects.
//   held() → { at, prices: { [id]: { high, low } } } | null. at: when they were asked for, not the
//     time they are of.
//   state(): 'ready' (some are held, also while newer ones are fetched or did not come), 'failed' (none
//     are, and the last try brought none), 'waiting' (none are, and a try runs or none was made).
export function createPastPrices({ http, now = Date.now, days = 30, hours: around = HOURS, keptMs = KEPT_MS, heldMs = HELD_MS }) {
  let copy = null; // what held() answers, however old
  let trying = null; // the promise of the try that runs
  let failedAt = null;
  let pauseMs = 0; // how long after failedAt nothing is asked for

  // A time in the future means that the clock was set back: nothing is measured from it.
  function isWithin(ms, since) {
    if (since === null) return false;
    const age = now() - since;
    return age >= 0 && age < ms;
  }

  async function hourOf(at) {
    const timestamp = at / 1000;
    const json = await http.getJson(`${PRICES_BASE}/1h?timestamp=${timestamp}`, { noStore: true });
    // Prices of another hour, of now above all, would say that nothing had moved.
    if (Number.isFinite(json?.timestamp) && json.timestamp !== timestamp) throw new Error('past prices: the answer is of another hour');
    return parse1h(json);
  }

  async function load() {
    const at = now();
    const middle = Math.floor(at / HOUR_MS) * HOUR_MS - days * DAY_MS;
    const hours = [];
    for (const hour of around) {
      try {
        hours.push(await hourOf(middle + hour * HOUR_MS));
      } catch {
        // The other hours count without it.
      }
    }
    if (hours.length === 0) {
      failedAt = now();
      pauseMs = pauseMs === 0 ? RETRY_MS : Math.min(pauseMs * 2, MAX_RETRY_MS);
    } else {
      copy = { at, prices: combineHours(hours) };
      failedAt = null;
      pauseMs = 0;
    }
    return true;
  }

  function ask() {
    if (trying !== null) return trying;
    if (isWithin(keptMs, copy?.at ?? null) || isWithin(pauseMs, failedAt)) return Promise.resolve(false);
    trying = load().finally(() => {
      trying = null;
    });
    return trying;
  }

  const held = () => (isWithin(heldMs, copy?.at ?? null) ? copy : null);

  function state() {
    if (held() !== null) return 'ready';
    return trying === null && failedAt !== null ? 'failed' : 'waiting';
  }

  return { ask, held, state };
}
