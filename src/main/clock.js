// What time it is for certain. The clock of the computer can be set to anything, by hand or by a battery that ran out, and
// one that stands months back would keep an old list of worlds alive (shared/market/worlds.js) and date a trade before the
// opening of Hardcore Worlds. So a time only counts here where two agree on it: a server the app got an answer from anyway,
// and the computer. No request is made for the sake of the time, and nothing is written down: every run of the app has to
// hear it anew. Imports no electron, so plain Node tests can use it.

import { CLOCK_SLACK_MS } from '../shared/market/markets.js';

const isTime = (value) => Number.isSafeInteger(value) && value > 0;

// wall() → what the clock of the computer shows. steady() → milliseconds on a clock that nobody can set, from any beginning.
export function createClock({ wall = Date.now, steady = () => performance.now() } = {}) {
  // The newest answer: when it was sent, and what the steady clock showed when it came. null before the first.
  let answer = null;
  let isWrong = false;

  // The time by the last answer, counted on by the steady clock.
  const byAnswer = () => Math.round(answer.sentAt + (steady() - answer.cameAt));
  const agrees = () => Math.abs(wall() - byAnswer()) <= CLOCK_SLACK_MS;

  // sentAt: when a server sent the answer that came just now, by its own clock. As http.js tells it (onServerTime).
  function heard(sentAt) {
    if (!isTime(sentAt)) return;
    answer = { sentAt, cameAt: steady() };
    isWrong = !agrees();
  }

  return {
    heard,
    // → the time in Unix milliseconds, or null where it is not known: no server has answered in this run, or the clock of the
    // computer shows something else than it should by that answer. It may have been set since, or the steady clock stood still
    // while the computer slept, as it does on some. The next answer tells.
    now: () => (answer !== null && agrees() ? byAnswer() : null),
    // Whether the last answer showed the clock of the computer to be wrong. Not known is not wrong.
    isWrong: () => isWrong,
  };
}
