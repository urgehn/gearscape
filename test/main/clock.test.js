// What time it is for certain: the time a server gave, counted on by a clock that nobody can set, and only for as long as the
// computer's own clock agrees with it.
import { describe, expect, it } from 'vitest';
import { createClock } from '../../src/main/clock.js';
import { CLOCK_SLACK_MS } from '../../src/shared/market/markets.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const T = Date.UTC(2026, 11, 27, 12);

// A computer that has been on for five hours. wall: what its clock shows. pass(ms): time goes by, awake. set(to): somebody
// sets the clock.
function computer(wall = T) {
  const state = { wall, steady: 5 * HOUR + 0.25 };
  const clock = createClock({ wall: () => state.wall, steady: () => state.steady });
  return {
    clock,
    wall: () => state.wall,
    pass: (ms) => { state.wall += ms; state.steady += ms; },
    sleep: (ms) => { state.wall += ms; },
    set: (to) => { state.wall = to; },
  };
}

describe('createClock', () => {
  it('knows no time before a server has given one', () => {
    const { clock, pass } = computer();
    expect(clock.now()).toBeNull();
    pass(3 * DAY);
    expect(clock.now()).toBeNull();
    // Not known is not wrong.
    expect(clock.isWrong()).toBe(false);
  });

  it('counts on from the time a server gave', () => {
    const { clock, pass } = computer(T + 2000);
    clock.heard(T);
    expect(clock.now()).toBe(T);
    pass(90 * MINUTE);
    expect(clock.now()).toBe(T + 90 * MINUTE);
    pass(70 * DAY);
    expect(clock.now()).toBe(T + 70 * DAY + 90 * MINUTE);
    expect(clock.isWrong()).toBe(false);
  });

  it('goes by the newest answer', () => {
    const { clock, pass } = computer();
    clock.heard(T);
    pass(HOUR);
    clock.heard(T + HOUR + 3000);
    expect(clock.now()).toBe(T + HOUR + 3000);
  });

  it.each([
    ['months back', T - 90 * DAY],
    ['a year back', T - 365 * DAY],
    ['an hour back', T - HOUR],
    ['an hour ahead', T + HOUR],
    ['months ahead', T + 90 * DAY],
  ])('finds a clock that is %s at the first answer', (_label, wall) => {
    const { clock, pass } = computer(wall);
    clock.heard(T);
    expect(clock.now()).toBeNull();
    expect(clock.isWrong()).toBe(true);
    // It stays so for as long as it is wrong, with each new answer too.
    pass(6 * HOUR);
    expect(clock.now()).toBeNull();
    clock.heard(T + 6 * HOUR);
    expect(clock.now()).toBeNull();
    expect(clock.isWrong()).toBe(true);
  });

  it('allows ten minutes either way, and no more', () => {
    for (const [off, isKnown] of [[CLOCK_SLACK_MS, true], [-CLOCK_SLACK_MS, true], [CLOCK_SLACK_MS + 1, false], [-CLOCK_SLACK_MS - 1, false]]) {
      const { clock } = computer(T + off);
      clock.heard(T);
      expect(clock.now(), String(off)).toBe(isKnown ? T : null);
      expect(clock.isWrong(), String(off)).toBe(!isKnown);
    }
  });

  it('knows no time from the moment the clock is set back, without a new answer', () => {
    const { clock, pass, set } = computer();
    clock.heard(T);
    pass(HOUR);
    set(T - 60 * DAY);
    expect(clock.now()).toBeNull();
    pass(HOUR);
    expect(clock.now()).toBeNull();
    clock.heard(T + 2 * HOUR);
    expect(clock.now()).toBeNull();
    expect(clock.isWrong()).toBe(true);
  });

  it('knows the time again once the clock is put right', () => {
    const { clock, pass, set } = computer(T - 90 * DAY);
    clock.heard(T);
    pass(HOUR);
    set(T + HOUR);
    expect(clock.now()).toBe(T + HOUR);
    clock.heard(T + HOUR);
    expect(clock.isWrong()).toBe(false);
  });

  // The steady clock stands still on some computers while they sleep. Then the two disagree, though nobody set anything.
  it('waits for a new answer after a sleep the steady clock slept through, and calls no clock wrong', () => {
    const { clock, sleep } = computer();
    clock.heard(T);
    sleep(8 * HOUR);
    expect(clock.now()).toBeNull();
    expect(clock.isWrong()).toBe(false);
    clock.heard(T + 8 * HOUR);
    expect(clock.now()).toBe(T + 8 * HOUR);
  });

  it('gives whole milliseconds, as every time it is held against', () => {
    const { clock, pass } = computer();
    clock.heard(T);
    pass(0.6);
    expect(Number.isSafeInteger(clock.now())).toBe(true);
  });

  it('takes nothing but a time for one', () => {
    const { clock } = computer();
    for (const time of [null, undefined, NaN, Infinity, 0, -T, '1798372800000', new Date(T)]) clock.heard(time);
    expect(clock.now()).toBeNull();
    clock.heard(T);
    for (const time of [null, undefined, NaN, Infinity, 0, -T, '1798372800000', new Date(T)]) clock.heard(time);
    expect(clock.now()).toBe(T);
  });

  it('works with the clocks of the computer when it is given none', () => {
    const clock = createClock();
    const at = Date.now();
    clock.heard(at);
    const now = clock.now();
    expect(now).toBeGreaterThanOrEqual(at);
    expect(now).toBeLessThan(at + CLOCK_SLACK_MS);
  });
});
