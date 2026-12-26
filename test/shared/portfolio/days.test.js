import { describe, expect, it } from 'vitest';
import { addDays, dayOf, daysBetween, isDay, timeOfDay } from '../../../src/shared/portfolio/days.js';

describe('isDay', () => {
  it('takes a day that exists, written YYYY-MM-DD', () => {
    for (const day of ['2026-12-26', '2024-02-29', '2013-02-22']) expect(isDay(day), day).toBe(true);
  });

  it('takes nothing else', () => {
    for (const value of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-1-2', '26-12-2026', '2026-12-26T00:00', '', null, undefined, 20261226, {}]) {
      expect(isDay(value), String(value)).toBe(false);
    }
  });
});

describe('dayOf and timeOfDay', () => {
  it('names the day a moment falls on, on the clock of this computer', () => {
    expect(dayOf(new Date(2026, 11, 26, 0, 0, 0, 0).getTime())).toBe('2026-12-26');
    expect(dayOf(new Date(2026, 11, 26, 23, 59, 59, 999).getTime())).toBe('2026-12-26');
    expect(dayOf(new Date(2026, 0, 1, 12).getTime())).toBe('2026-01-01');
  });

  it('gives the start, the middle and the end of a day', () => {
    expect(timeOfDay('2026-12-26', 'start')).toBe(new Date(2026, 11, 26, 0, 0, 0, 0).getTime());
    expect(timeOfDay('2026-12-26', 'noon')).toBe(new Date(2026, 11, 26, 12, 0, 0, 0).getTime());
    expect(timeOfDay('2026-12-26', 'end')).toBe(new Date(2026, 11, 26, 23, 59, 59, 999).getTime());
  });

  it('answers null for what is no day and no time', () => {
    expect(timeOfDay('2026-02-30', 'start')).toBeNull();
    expect(dayOf(NaN)).toBeNull();
    expect(dayOf(undefined)).toBeNull();
  });
});

describe('addDays and daysBetween', () => {
  it('counts in calendar days over the ends of months and years', () => {
    expect(addDays('2026-12-26', 7)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-26', 0)).toBe('2026-12-26');
    expect(daysBetween('2026-11-26', '2026-12-26')).toBe(30);
    expect(daysBetween('2026-12-26', '2026-11-26')).toBe(-30);
  });

  it('is not put off by the hour that is added or taken away in spring and autumn', () => {
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
  });
});
