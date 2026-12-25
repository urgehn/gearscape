import { describe, expect, it } from 'vitest';
import { fillHours, realisticQuantity } from '../../../src/shared/trading/rules.js';

describe('realisticQuantity', () => {
  const ample = { price: 100, budget: 1e9, limit: 1e6, maxPerItem: Infinity };

  it('is what a tenth of both sides fills in three hours, one after the other', () => {
    // 10% of 1,000 and of 1,000 an hour: 100 bought and then 100 sold take 2 hours, so 50 an hour.
    expect(realisticQuantity({ ...ample, low: 1000, high: 1000 })).toBe(150);
  });

  it('is held back by the slower side', () => {
    expect(realisticQuantity({ ...ample, low: 1e6, high: 100 })).toBe(29);
    expect(realisticQuantity({ ...ample, low: 100, high: 1e6 })).toBe(29);
    expect(realisticQuantity({ ...ample, low: 0, high: 1e6 })).toBe(0);
  });

  it('never passes the budget, the buy limit that is left or the player\'s own maximum', () => {
    const busy = { ...ample, low: 1e6, high: 1e6 };
    expect(realisticQuantity({ ...busy, budget: 5099 })).toBe(50);
    expect(realisticQuantity({ ...busy, limit: 7 })).toBe(7);
    expect(realisticQuantity({ ...busy, limit: 0 })).toBe(0);
    expect(realisticQuantity({ ...busy, maxPerItem: 3 })).toBe(3);
  });

  it('takes an unknown buy limit as none, and unknown volumes as an unknown quantity', () => {
    expect(realisticQuantity({ ...ample, limit: null, low: 1e4, high: 1e4 })).toBe(1500);
    expect(realisticQuantity({ ...ample, low: null, high: null })).toBeNull();
  });
});

describe('fillHours', () => {
  it('says how long each side takes at a tenth of the trades', () => {
    expect(fillHours(100, 1000, 500)).toEqual({ buy: 1, sell: 2 });
  });

  it('knows no time without trades', () => {
    expect(fillHours(100, 0, 500)).toEqual({ buy: null, sell: 2 });
    expect(fillHours(null, 1000, 500)).toEqual({ buy: null, sell: null });
  });
});
