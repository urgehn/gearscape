import { describe, it, expect, vi, afterEach } from 'vitest';
import { formatNumber, formatGp, formatAge } from '../../src/shared/format.js';

const DASH = '\u2014';

describe('formatNumber', () => {
  it.each([
    [0, '0'],
    [7, '7'],
    [999, '999'],
    [1000, '1,000'],
    [1234567, '1,234,567'],
    [13034431, '13,034,431'],
    [200000000, '200,000,000'],
  ])('%i becomes %s', (n, text) => {
    expect(formatNumber(n)).toBe(text);
  });

  it('keeps a leading minus on negative numbers', () => {
    expect(formatNumber(-1234567)).toBe('-1,234,567');
    expect(formatNumber(-999)).toBe('-999');
  });

  it('rounds to a whole number', () => {
    expect(formatNumber(1234.5)).toBe('1,235');
    expect(formatNumber(-0.2)).toBe('0');
  });

  it.each([[null], [undefined], [Number.NaN], [Number.POSITIVE_INFINITY], ['12']])(
    'shows a dash for %s because unknown is not zero',
    (value) => {
      expect(formatNumber(value)).toBe(DASH);
    },
  );
});

describe('formatGp', () => {
  it.each([
    [0, '0'],
    [950, '950'],
    [999, '999'],
    [1000, '1K'],
    [1004, '1K'],
    [1005, '1.01K'],
    [12400, '12.4K'],
    [12449, '12.4K'],
    [12450, '12.5K'],
    [123456, '123K'],
    [999499, '999K'],
    [1000000, '1M'],
    [1005000, '1.01M'],
    [1250000, '1.25M'],
    [15000000, '15M'],
    [123456789, '123M'],
    [2100000000, '2.1B'],
    [2147483647, '2.15B'],
  ])('%i becomes %s', (n, text) => {
    expect(formatGp(n)).toBe(text);
  });

  it('moves up a unit when rounding reaches 1000 of the smaller one', () => {
    expect(formatGp(999500)).toBe('1M');
    expect(formatGp(999999)).toBe('1M');
    expect(formatGp(999999999)).toBe('1B');
    expect(formatGp(999.5)).toBe('1K');
  });

  it('has no unit above billions', () => {
    expect(formatGp(1500000000000)).toBe('1500B');
  });

  it('keeps a leading minus on negative amounts', () => {
    expect(formatGp(-950)).toBe('-950');
    expect(formatGp(-12400)).toBe('-12.4K');
    expect(formatGp(-1250000)).toBe('-1.25M');
  });

  it('never prints a negative zero', () => {
    expect(formatGp(-0.4)).toBe('0');
    expect(formatGp(-0)).toBe('0');
  });

  it.each([[null], [undefined], [Number.NaN], [Number.POSITIVE_INFINITY], ['950']])(
    'shows a dash for %s because unknown is not zero',
    (value) => {
      expect(formatGp(value)).toBe(DASH);
    },
  );
});

describe('formatAge', () => {
  const NOW = 1_760_000_000_000;
  const SECOND = 1000;
  const MINUTE = 60 * SECOND;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    [0, '<1 min ago'],
    [59 * SECOND + 999, '<1 min ago'],
    [MINUTE, '1 min ago'],
    [5 * MINUTE, '5 min ago'],
    [5 * MINUTE + 59 * SECOND, '5 min ago'],
    [59 * MINUTE + 59 * SECOND, '59 min ago'],
    [HOUR, '1 h ago'],
    [3 * HOUR, '3 h ago'],
    [23 * HOUR + 59 * MINUTE, '23 h ago'],
    [DAY, '1 d ago'],
    [2 * DAY, '2 d ago'],
    [400 * DAY, '400 d ago'],
  ])('an age of %i ms reads %s', (age, text) => {
    expect(formatAge(NOW - age, NOW)).toBe(text);
  });

  it.each([[null], [undefined], [0], [Number.NaN]])('reads never when the capture time is %s', (at) => {
    expect(formatAge(at, NOW)).toBe('never');
  });

  it('treats a capture time ahead of the clock as just now', () => {
    expect(formatAge(NOW + 5 * MINUTE, NOW)).toBe('<1 min ago');
  });

  it.each([[undefined], [null], [Number.NaN]])('reads the system clock when now is %s', (now) => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    expect(formatAge(NOW - 3 * HOUR, now)).toBe('3 h ago');
  });
});
