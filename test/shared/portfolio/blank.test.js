import { describe, expect, it } from 'vitest';
import { NO_LOOK_YET, afterLook, onlyLookedEmpty } from '../../../src/shared/portfolio/blank.js';

const T0 = Date.UTC(2026, 11, 20, 12);
const offer = (slot, done, state = 'running') => ({ slot, side: 'buy', itemId: 4151 + slot, listed: 500, total: 10, done, spent: done * 500, state });
const BOUGHT = offer(0, 10, 'finished');
const LOGIN = Symbol('login');

// Look after look, five seconds apart. LOGIN stands between two that do not follow on each other. The last look is the one that is
// asked about. → whether the offer that was in slot 0 and closed at look `closed` may have been there all the time.
function asked(looks, closed) {
  let blank = NO_LOOK_YET;
  let before = null;
  let at = T0;
  const times = [];
  for (const [index, offers] of looks.entries()) {
    if (offers === LOGIN) {
      before = null;
      continue;
    }
    at = T0 + index * 5000;
    times[index] = at;
    if (index === looks.length - 1) return onlyLookedEmpty(blank, { slot: 0, closedAt: times[closed] ?? T0 - 1000 }, { offers, before });
    blank = afterLook(blank, { at, offers, before });
    before = offers;
  }
  throw new Error('the last look is missing');
}

describe('an offer that stands in its slot again', () => {
  it('may have been there all the time when the slots were empty after a login', () => {
    expect(asked([[BOUGHT], LOGIN, [], [], [BOUGHT]], 3)).toBe(true);
    expect(asked([[BOUGHT], LOGIN, [], [], [], [], [BOUGHT]], 3)).toBe(true);
  });

  it('may have been when this look is the first one after a login, or of the run', () => {
    expect(asked([[BOUGHT], [], [], LOGIN, [BOUGHT]], 2)).toBe(true);
    expect(asked([[BOUGHT]], null)).toBe(true);
    expect(asked([[], [BOUGHT]], null)).toBe(true);
  });

  // It was seen to go in a world where it had been seen to stand, so a login after that says nothing of it.
  it('was collected when the slots were empty before the login', () => {
    expect(asked([[BOUGHT], [], [], LOGIN, [], [BOUGHT]], 2)).toBe(false);
    expect(asked([[BOUGHT], [], LOGIN, [], [BOUGHT]], 3)).toBe(false);
    expect(asked([[BOUGHT], [], [], LOGIN, [offer(1, 0)], [BOUGHT, offer(1, 0)]], 2)).toBe(false);
  });

  // Beside slots that are filled, one that stays empty look after look is empty.
  it('was collected when the others stood there for more than one look without it', () => {
    const others = [offer(1, 4)];
    expect(asked([[BOUGHT, ...others], LOGIN, [], others, others, [BOUGHT, ...others]], 3)).toBe(false);
    expect(asked([[BOUGHT, ...others], [], others, others, [BOUGHT, ...others]], 2)).toBe(false);
    expect(asked([[BOUGHT, ...others], LOGIN, [], [], others, others, [BOUGHT, ...others]], 3)).toBe(false);
    // An order given since in another slot does not change that.
    expect(asked([[BOUGHT, ...others], LOGIN, [], [], others, others, [...others, offer(5, 1)], [BOUGHT, ...others, offer(5, 1)]], 3)).toBe(false);
    // One look can be the moment in which the slots are being filled, and so can each that shows another slot.
    expect(asked([[BOUGHT, ...others], LOGIN, [], [], others, [BOUGHT, ...others]], 3)).toBe(true);
    expect(asked([[BOUGHT], LOGIN, [], [offer(5, 1)], [offer(5, 1), offer(1, 4)], [BOUGHT, offer(5, 1), offer(1, 4)]], 3)).toBe(true);
  });

  it('may have been when the slots come back one by one', () => {
    expect(asked([[BOUGHT], LOGIN, [], [], [offer(5, 1)], [offer(5, 1), BOUGHT]], 3)).toBe(true);
  });

  it('was collected where nothing says that the slots only looked empty', () => {
    expect(asked([[BOUGHT], [], [], [BOUGHT]], 2)).toBe(false);
  });

  // One that runs can end and be collected between two looks, so that it is gone says nothing. That it is back does.
  it('may have been when an offer that was running went and came with it, and not when that one stays away', () => {
    const beside = (after) => asked([[BOUGHT, offer(1, 4)], [], [], [BOUGHT, ...after]], 2);
    expect(beside([offer(1, 4)])).toBe(true);
    expect(beside([offer(1, 10, 'finished')])).toBe(true);
    expect(beside([])).toBe(false);
    // Another order in that slot, or the same one from its beginning.
    expect(beside([{ ...offer(1, 4), itemId: 385 }])).toBe(false);
    expect(beside([{ ...offer(1, 4), side: 'sell' }])).toBe(false);
    expect(beside([offer(1, 3)])).toBe(false);
    expect(beside([{ ...offer(1, 4), spent: 1999 }])).toBe(false);
    expect(beside([{ ...offer(1, 4), slot: 2 }])).toBe(false);
    expect(beside([{ ...offer(1, 4), listed: 501 }])).toBe(false);
    expect(beside([{ ...offer(1, 4), total: 9 }])).toBe(false);
    // Fewer, for more gp each.
    expect(asked([[BOUGHT, { ...offer(1, 4), spent: 1400 }], [], [], [BOUGHT, offer(1, 3)]], 2)).toBe(false);
    // One with nothing done looks like any new order.
    expect(asked([[BOUGHT, offer(1, 0)], [], [], [BOUGHT, offer(1, 0)]], 2)).toBe(false);
    // One that had ended could be collected with it.
    expect(asked([[BOUGHT, offer(1, 10, 'finished')], [], [], [BOUGHT, offer(1, 10, 'finished')]], 2)).toBe(false);
  });

  it('was collected when it was closed while another slot was filled, also after a login', () => {
    expect(asked([[BOUGHT, offer(1, 4)], [offer(1, 4)], LOGIN, [BOUGHT, offer(1, 4)]], 1)).toBe(false);
    expect(asked([[BOUGHT, offer(1, 4)], [offer(1, 4)], LOGIN, [], [BOUGHT, offer(1, 4)]], 1)).toBe(false);
  });

  // GearScape was closed meanwhile, or the slots of a login came one by one. The first look showed another slot, so none was empty since.
  it('was collected when it was closed after the first look that showed something', () => {
    expect(asked([[offer(1, 4)], [offer(1, 4)], [BOUGHT, offer(1, 4)]], 1)).toBe(false);
  });

  it('was collected when its slot was seen filled since', () => {
    expect(asked([[BOUGHT], LOGIN, [], [], [offer(0, 0)], [BOUGHT]], 3)).toBe(false);
    expect(asked([[BOUGHT], LOGIN, [], [], [offer(0, 0)], LOGIN, [BOUGHT]], 3)).toBe(false);
  });

  it('knows only the newest time the slots were empty', () => {
    expect(asked([[BOUGHT], LOGIN, [], [], [offer(5, 1)], [], [], [BOUGHT]], 3)).toBe(false);
  });
});

describe('afterLook', () => {
  it('leaves alone what it was given', () => {
    const before = Object.freeze([offer(1, 4)]);
    const blank = Object.freeze(afterLook(NO_LOOK_YET, { at: T0, offers: before, before: null }));
    Object.freeze(blank.filled);
    afterLook(blank, { at: T0 + 5000, offers: [], before });
    afterLook(blank, { at: T0 + 5000, offers: [offer(2, 1)], before });
    expect(blank.filled).toEqual([1]);
    expect(NO_LOOK_YET.filled).toEqual([]);
  });
});
