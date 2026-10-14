import { describe, it, expect, vi, afterEach } from 'vitest';
import { formatNumber, formatGp, formatAge, formatDuration, formatSeconds, formatDay, slugOf } from '../../src/shared/format.js';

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

describe('formatDuration', () => {
  const SECOND = 1000;
  const MINUTE = 60 * SECOND;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  it.each([
    [0, '<1 min'],
    [59 * SECOND + 999, '<1 min'],
    [MINUTE, '1 min'],
    [12 * MINUTE + 59 * SECOND, '12 min'],
    [59 * MINUTE + 59 * SECOND, '59 min'],
    [HOUR, '1 h'],
    [3 * HOUR, '3 h'],
    [23 * HOUR + 59 * MINUTE, '23 h'],
    [DAY, '1 d'],
    [2 * DAY + 23 * HOUR, '2 d'],
    [400 * DAY, '400 d'],
  ])('%i ms reads %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });

  it('reads a negative length as under a minute', () => {
    expect(formatDuration(-5 * MINUTE)).toBe('<1 min');
  });

  it.each([[null], [undefined], [Number.NaN], [Number.POSITIVE_INFINITY], ['60000']])(
    'shows a dash for %s because unknown is not zero',
    (value) => {
      expect(formatDuration(value)).toBe(DASH);
    },
  );

  it('is the length formatAge puts in front of "ago"', () => {
    const now = 1_760_000_000_000;

    for (const age of [0, 5 * MINUTE, 3 * HOUR, 2 * DAY]) {
      expect(formatAge(now - age, now)).toBe(`${formatDuration(age)} ago`);
    }
  });
});

describe('formatSeconds', () => {
  it.each([
    [0, '0:00'],
    [9, '0:09'],
    [75, '1:15'],
    [139.2, '2:19.2'],
    [3725, '62:05'],
    [600, '10:00'],
    [0.6, '0:00.6'],
  ])('%d s reads %s', (seconds, text) => {
    expect(formatSeconds(seconds)).toBe(text);
  });

  it('shows one decimal, and only when the value has a fraction', () => {
    expect(formatSeconds(139)).toBe('2:19');
    expect(formatSeconds(139.25)).toBe('2:19.3');
    expect(formatSeconds(75.04)).toBe('1:15');
  });

  it('carries a fraction that rounds up into the next minute', () => {
    expect(formatSeconds(59.96)).toBe('1:00');
    expect(formatSeconds(119.99)).toBe('2:00');
  });

  it.each([[null], [undefined], [Number.NaN], [Number.POSITIVE_INFINITY], ['75'], [-1]])(
    'shows a dash for %s because unknown is not zero',
    (value) => {
      expect(formatSeconds(value)).toBe(DASH);
    },
  );
});

describe('formatDay', () => {
  it('gives the day as YYYY-MM-DD', () => {
    expect(formatDay(Date.UTC(2026, 9, 13))).toBe('2026-10-13');
    expect(formatDay(Date.UTC(2026, 0, 5, 12, 30))).toBe('2026-01-05');
  });

  it('reads the day in UTC, whatever the time zone of the machine', () => {
    expect(formatDay(Date.UTC(2026, 9, 13, 23, 59, 59))).toBe('2026-10-13');
    expect(formatDay(Date.UTC(2026, 9, 14, 0, 0, 0))).toBe('2026-10-14');
  });

  it.each([[null], [undefined], [Number.NaN], [Number.POSITIVE_INFINITY], ['2026-10-13'], [9e15]])(
    'shows a dash for %s because unknown is not a date',
    (value) => {
      expect(formatDay(value)).toBe(DASH);
    },
  );
});

describe('slugOf', () => {
  it('is the text in lower case with every run of characters that are no letter or digit one hyphen', () => {
    expect(slugOf('Barrows')).toBe('barrows');
    expect(slugOf('Fairytale II - Cure a Queen')).toBe('fairytale-ii-cure-a-queen');
    // Apostrophes, brackets, slashes and dashes of any kind are no letters.
    expect(slugOf("Wilderness (Level 31-35), near Vet'ion")).toBe('wilderness-level-31-35-near-vet-ion');
    expect(slugOf('Corsair Cove Dungeon / Myths’ Guild – #2')).toBe('corsair-cove-dungeon-myths-guild-2');
    // A letter with an accent is the letter.
    expect(slugOf('Ouraniá Altar')).toBe('ourania-altar');
  });

  it('has no hyphen at either end and is at most 80 characters, unless told otherwise', () => {
    expect(slugOf('  --The Stranglewood!  ')).toBe('the-stranglewood');
    const long = slugOf('a'.repeat(79) + ' b c');
    // 79 letters, then a hyphen at the 80th place, which is cut off.
    expect(long).toBe('a'.repeat(79));
    expect(slugOf('x'.repeat(200))).toHaveLength(80);
    expect(slugOf('Slepe teleport', 5)).toBe('slepe');
  });

  it('gives an empty text for anything that has no letter or digit', () => {
    expect(slugOf('– / ?')).toBe('');
    expect(slugOf(null)).toBe('');
    expect(slugOf(42)).toBe('');
  });
});
