import { beforeEach, describe, expect, it } from 'vitest';
import { isLive, setLive } from '../../../src/renderer/components/liveGear.js';

describe('liveGear', () => {
  // Each test starts from an empty set, so one test's live ids never leak into the next. A setup
  // render always calls setLive first, so this mirrors how the module is used.
  beforeEach(() => setLive([]));

  it('marks an id in the set and nothing else', () => {
    setLive([4151, 11802]);
    expect(isLive(4151)).toBe(true);
    expect(isLive(11802)).toBe(true);
    expect(isLive(4152)).toBe(false);
  });

  it('accepts a Set as well as an array', () => {
    setLive(new Set([995]));
    expect(isLive(995)).toBe(true);
  });

  it('marks nothing for an empty set, and clears a set when given an empty one', () => {
    expect(isLive(995)).toBe(false);
    setLive([995]);
    expect(isLive(995)).toBe(true);
    setLive([]);
    expect(isLive(995)).toBe(false);
  });

  it('clears the set when given something that is not a list', () => {
    setLive([995]);
    for (const bad of [null, undefined, 'x', 7, {}]) {
      setLive(bad);
      expect(isLive(995)).toBe(false);
    }
  });

  it('is false for anything that is not an integer id', () => {
    setLive([995]);
    expect(isLive('995')).toBe(false);
    expect(isLive(995.5)).toBe(false);
    expect(isLive(null)).toBe(false);
    expect(isLive(undefined)).toBe(false);
    expect(isLive(NaN)).toBe(false);
  });
});
