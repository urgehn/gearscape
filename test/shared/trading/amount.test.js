import { describe, expect, it } from 'vitest';
import { parseAmount } from '../../../src/shared/trading/amount.js';

describe('an amount as a player types it', () => {
  it.each([
    ['1200', 1200], [' 1,200 ', 1200], ['1 200', 1200], ['1.200.000', 1200000], ['12k', 12000], ['1.5M', 1500000], ['1,5m', 1500000], ['2b', 2000000000],
    ['0.5k', 500], ['1200 gp', 1200], ['1.2345k', 1235], ['1,2k', 1200], ['1200k', 1200000], [1200, 1200],
    // These can be read one way only: no thousands begin with a 0, and nothing costs 1,525 billion.
    ['0.125m', 125000], ['0,750k', 750], ['1.525b', 1525000000], ['2,147b', 2147000000],
  ])('%j is %j', (typed, amount) => {
    expect(parseAmount(typed)).toBe(amount);
  });

  it.each(['', '  ', 'abc', '-5', '1.5', '1,5', '12kk', '1,20', '1e5', 'k', null, undefined, '9'.repeat(20), '1,200k', '12.500k', '1,250m'])('%j is none', (typed) => {
    expect(parseAmount(typed)).toBeNull();
  });
});
