import { describe, expect, it } from 'vitest';
import { parseAmount } from '../../../src/shared/trading/amount.js';

describe('an amount as a player types it', () => {
  it.each([
    ['1200', 1200], [' 1,200 ', 1200], ['1 200', 1200], ['1.200.000', 1200000], ['12k', 12000], ['1.5M', 1500000], ['1,5m', 1500000], ['2b', 2000000000],
    ['0.5k', 500], ['1200 gp', 1200], ['1.2345k', 1235], ['1,2k', 1200], ['1200k', 1200000], [1200, 1200],
  ])('%j is %j', (typed, amount) => {
    expect(parseAmount(typed)).toBe(amount);
  });

  it.each(['', '  ', 'abc', '-5', '1.5', '1,5', '12kk', '1,20', '1e5', 'k', null, undefined, '9'.repeat(20), '1,200k', '12.500k', '1,250m'])('%j is none', (typed) => {
    expect(parseAmount(typed)).toBeNull();
  });
});
