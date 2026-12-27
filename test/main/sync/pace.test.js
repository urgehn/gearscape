import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../src/main/http.js';
import { createPace } from '../../../src/main/sync/pace.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 27, 12);
const HISCORES = 'https://secure.runescape.com/m=hiscore_oldschool/index_lite.json?player=Test%20Main';

const refused = (status, retryAfterMs = null) => new HttpError('no', { url: HISCORES, status, kind: 'status', retryAfterMs });
const TIMEOUT = new HttpError('slow', { url: HISCORES, kind: 'timeout' });
const A_PAGE = new HttpError('html', { url: HISCORES, status: 200, kind: 'content-type' });
const NOT_JSON = new HttpError('garbled', { url: HISCORES, status: 200, kind: 'parse' });
const NO_NETWORK = new HttpError('offline', { url: HISCORES, kind: 'network' });

// A pace with a clock the test moves.
function paced() {
  let time = T0;
  const pace = createPace({ now: () => time });
  return { pace, at: (next) => { time = next; }, pass: (ms) => { time += ms; }, time: () => time };
}

// The minutes waited after each of `count` refusals in a row, each one coming the moment the wait before is over.
function waits(pace, pass, count, error = refused(429)) {
  return Array.from({ length: count }, () => {
    pace.failed(error);
    const wait = pace.waitMs();
    pass(wait);
    return wait / MINUTE;
  });
}

describe('createPace', () => {
  it('refuses to be built without a clock', () => {
    expect(() => createPace()).toThrow(TypeError);
    expect(() => createPace({})).toThrow(TypeError);
    expect(() => createPace({ now: T0 })).toThrow(TypeError);
  });

  it('asks at once while nothing went wrong', () => {
    const { pace, pass } = paced();
    expect(pace.waitMs()).toBe(0);
    pace.answered();
    pass(DAY);
    expect(pace.waitMs()).toBe(0);
  });

  it('waits 1, 2, 4, 8, 15, 15 minutes and starts again after an answer', () => {
    const { pace, pass } = paced();
    expect(waits(pace, pass, 7)).toEqual([1, 2, 4, 8, 15, 15, 15]);
    pace.answered();
    expect(pace.waitMs()).toBe(0);
    expect(waits(pace, pass, 2)).toEqual([1, 2]);
  });

  // The hiscores answered: they do not know that name.
  it('starts again after a 404, and does not wait after it', () => {
    const { pace, pass } = paced();
    expect(waits(pace, pass, 3)).toEqual([1, 2, 4]);
    pace.failed(refused(404));
    expect(pace.waitMs()).toBe(0);
    expect(waits(pace, pass, 1)).toEqual([1]);
  });

  // "Sync now" does not go past a wait, but a request that was under way when the no came can still be answered.
  it('an answer in the middle of a wait ends it', () => {
    for (const answer of [(pace) => pace.answered(), (pace) => pace.failed(refused(404))]) {
      const { pace, pass } = paced();
      pace.failed(refused(429, HOUR));
      pass(MINUTE);
      expect(pace.waitMs()).toBe(HOUR - MINUTE);
      answer(pace);
      expect(pace.waitMs()).toBe(0);
      expect(waits(pace, pass, 1)).toEqual([1]);
    }
  });

  it('counts the wait down, to the millisecond', () => {
    const { pace, pass } = paced();
    pace.failed(refused(503));
    expect(pace.waitMs()).toBe(MINUTE);
    pass(MINUTE - 1);
    expect(pace.waitMs()).toBe(1);
    pass(1);
    expect(pace.waitMs()).toBe(0);
    pass(DAY);
    expect(pace.waitMs()).toBe(0);
    // Long after the wait it is still the second no in a row.
    pace.failed(refused(503));
    expect(pace.waitMs()).toBe(2 * MINUTE);
  });

  it('takes every answer that is none for a no: a status, a timeout, a page, JSON that cannot be read', () => {
    for (const error of [refused(429), refused(403), refused(500), refused(503), TIMEOUT, A_PAGE, NOT_JSON]) {
      const { pace } = paced();
      pace.failed(error);
      expect(pace.waitMs(), `${error.kind} ${error.status}`).toBe(MINUTE);
    }
    const { pace, pass } = paced();
    expect([refused(429), TIMEOUT, A_PAGE, NOT_JSON, refused(500)].flatMap((error) => waits(pace, pass, 1, error))).toEqual([1, 2, 4, 8, 15]);
  });

  // Whatever went wrong that nobody thought of is no reason to ask more often.
  it('takes an error it does not know for a no as well', () => {
    for (const error of [new Error('boom'), new TypeError('bad json'), undefined, null, 'no', { kind: 'network' }]) {
      const { pace } = paced();
      pace.failed(error);
      expect(pace.waitMs(), String(error)).toBe(MINUTE);
    }
  });

  // Without a network nothing reached the hiscores, so they said nothing.
  it('leaves the pace alone when there is no network', () => {
    const { pace, pass } = paced();
    pace.failed(NO_NETWORK);
    expect(pace.waitMs()).toBe(0);
    pace.failed(refused(429));
    pass(20 * SECOND);
    pace.failed(NO_NETWORK);
    // Neither longer, nor shorter, nor a step further.
    expect(pace.waitMs()).toBe(40 * SECOND);
    pass(40 * SECOND);
    expect(waits(pace, pass, 1)).toEqual([2]);
  });

  it('Retry-After counts where it is longer, and has no cap', () => {
    const waitAfter = (retryAfterMs, earlier = 0) => {
      const { pace, pass } = paced();
      waits(pace, pass, earlier);
      pace.failed(refused(429, retryAfterMs));
      return pace.waitMs();
    };
    expect(waitAfter(120 * SECOND)).toBe(2 * MINUTE);
    expect(waitAfter(5 * SECOND)).toBe(MINUTE);
    expect(waitAfter(HOUR)).toBe(HOUR);
    expect(waitAfter(30 * DAY)).toBe(30 * DAY);
    // After four in a row the pace asks for fifteen minutes by itself.
    expect(waitAfter(10 * MINUTE, 4)).toBe(15 * MINUTE);
    expect(waitAfter(20 * MINUTE, 4)).toBe(20 * MINUTE);
    for (const nothing of [null, undefined, 0, -3 * SECOND, Number.NaN, Number.POSITIVE_INFINITY, '120000']) {
      expect(waitAfter(nothing), String(nothing)).toBe(MINUTE);
    }
  });

  it('goes a step further after a long Retry-After as after any other no', () => {
    const { pace, pass } = paced();
    pace.failed(refused(429, HOUR));
    pass(HOUR);
    expect(waits(pace, pass, 1)).toEqual([2]);
  });

  it('a clock set back ends the wait, and the next no is timed by the new clock', () => {
    const { pace, at } = paced();
    pace.failed(refused(429, HOUR));
    expect(pace.waitMs()).toBe(HOUR);
    at(T0 - DAY);
    expect(pace.waitMs()).toBe(0);
    pace.failed(refused(429));
    expect(pace.waitMs()).toBe(2 * MINUTE);
    at(T0 - DAY + 2 * MINUTE);
    expect(pace.waitMs()).toBe(0);
  });

  it('two paces know nothing of each other', () => {
    const [one, two] = [paced(), paced()];
    one.pace.failed(refused(429));
    expect(two.pace.waitMs()).toBe(0);
  });
});
