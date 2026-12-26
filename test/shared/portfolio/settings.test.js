import { describe, expect, it } from 'vitest';
import {
  IDLE_DAYS, PORTFOLIO_DEFAULTS, isPortfolioSettings, keepPortfolioSettings, readPortfolioSettings,
} from '../../../src/shared/portfolio/settings.js';

const settings = (over) => ({ ...PORTFOLIO_DEFAULTS, ...over });

describe('portfolio settings', () => {
  it('note the days of use from the start, and tell of nothing until the player asks for it', () => {
    expect(PORTFOLIO_DEFAULTS).toEqual({
      watch: true, minValue: 1_000_000, idleDays: 30, moveShare: 0.15, moveGp: 1_000_000,
      alerts: false, alertRise: true, alertDrop: true, alertUnused: true,
    });
    expect(IDLE_DAYS).toEqual([14, 30, 60, 90]);
    expect(Object.isFrozen(PORTFOLIO_DEFAULTS)).toBe(true);
    expect(readPortfolioSettings({})).toEqual(PORTFOLIO_DEFAULTS);
    expect(readPortfolioSettings(undefined)).toEqual(PORTFOLIO_DEFAULTS);
  });

  it.each([
    ['nothing', null], ['a list', []], ['a part of it', { watch: false }],
    ['a number of days that is not offered', settings({ idleDays: 7 })], ['days as text', settings({ idleDays: '30' })],
    ['a negative value', settings({ minValue: -1 })], ['a value as text', settings({ minValue: '1m' })],
    ['a share that is no number', settings({ moveShare: Number.NaN })], ['an endless amount', settings({ moveGp: Infinity })],
    ['a word for on', settings({ watch: 'yes' })], ['a number for on', settings({ alerts: 1 })],
    ['a missing choice', settings({ alertRise: undefined })], ['no choice', settings({ alertDrop: null })], ['an empty choice', settings({ alertUnused: '' })],
  ])('refuses %s', (_label, value) => {
    expect(isPortfolioSettings(value)).toBe(false);
  });

  it('takes a complete bundle, each number of days that is offered and limits of 0', () => {
    for (const idleDays of IDLE_DAYS) expect(isPortfolioSettings(settings({ idleDays })), String(idleDays)).toBe(true);
    expect(isPortfolioSettings(settings({ watch: false, minValue: 0, moveShare: 0, moveGp: 0, alerts: true, alertRise: false }))).toBe(true);
  });

  it('keeps the known fields alone, in a copy that cannot be changed', () => {
    const given = settings({ idleDays: 60, extra: 1 });
    const kept = keepPortfolioSettings(given);
    expect(kept).toEqual(settings({ idleDays: 60 }));
    expect(kept).not.toBe(given);
    expect(Object.isFrozen(kept)).toBe(true);
  });

  it('reads a field that is not valid as its default', () => {
    expect(readPortfolioSettings({ portfolio: { ...settings(), idleDays: 31, minValue: 500_000, watch: false } }))
      .toEqual(settings({ minValue: 500_000, watch: false }));
  });
});
