import { describe, expect, it } from 'vitest';
import { RISK_TOLERANCES, TRADING_DEFAULTS, TRADING_STYLES, isTradingPrefs, keepTradingPrefs, readTradingPrefs } from '../../../src/shared/trading/prefs.js';

const CUSTOM = Object.freeze({
  budget: 2500000,
  minProfit: 1000,
  minTradeProfit: 250000,
  minRoi: 1.5,
  minVolume: 100,
  maxPerItem: 500000,
  style: 'high-volume',
  riskTolerance: 'low',
});
const NUMERIC = ['budget', 'minProfit', 'minTradeProfit', 'minRoi', 'minVolume', 'maxPerItem'];

describe('trading preference constants', () => {
  it('offers the styles and risk tolerances, frozen', () => {
    expect(TRADING_STYLES).toEqual(['balanced', 'high-volume', 'high-margin']);
    expect(RISK_TOLERANCES).toEqual(['low', 'medium', 'high']);
    expect(Object.isFrozen(TRADING_STYLES)).toBe(true);
    expect(Object.isFrozen(RISK_TOLERANCES)).toBe(true);
  });

  it('defaults to exactly the eight fields, frozen, and to a million a trade', () => {
    expect(TRADING_DEFAULTS).toEqual({
      budget: 10000000,
      minProfit: 0,
      minTradeProfit: 1000000,
      minRoi: 0,
      minVolume: 0,
      maxPerItem: 0,
      style: 'balanced',
      riskTolerance: 'medium',
    });
    expect(Object.isFrozen(TRADING_DEFAULTS)).toBe(true);
  });
});

describe('isTradingPrefs', () => {
  it('accepts the defaults and a complete custom bundle', () => {
    expect(isTradingPrefs(TRADING_DEFAULTS)).toBe(true);
    expect(isTradingPrefs(CUSTOM)).toBe(true);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'balanced'],
    ['a number', 7],
    ['an array', Object.assign([], TRADING_DEFAULTS)],
  ])('rejects %s', (_label, value) => {
    expect(isTradingPrefs(value)).toBe(false);
  });

  it.each(['style', 'riskTolerance'])('rejects a bad %s', (field) => {
    expect(isTradingPrefs({ ...TRADING_DEFAULTS, [field]: 'reckless' })).toBe(false);
  });

  it.each(NUMERIC)('rejects a %s that is not a finite number of 0 or more', (field) => {
    for (const bad of [-1, Number.NaN, Infinity, '5', null]) {
      expect(isTradingPrefs({ ...TRADING_DEFAULTS, [field]: bad })).toBe(false);
    }
  });

  // A bundle stored before there was a least profit for a trade is whole all the same: the player's budget must not go with it.
  it('takes a bundle of before the least profit of a trade, and fills it in', () => {
    const { minTradeProfit, ...older } = CUSTOM;
    expect(isTradingPrefs(older)).toBe(true);
    expect(keepTradingPrefs(older)).toEqual({ ...CUSTOM, minTradeProfit: 1000000 });
    expect(keepTradingPrefs({ ...CUSTOM, extra: 1 })).toEqual(CUSTOM);
    expect(Object.isFrozen(keepTradingPrefs(CUSTOM))).toBe(true);
    expect(minTradeProfit).toBe(250000);
  });

  it.each(Object.keys(TRADING_DEFAULTS).filter((field) => field !== 'minTradeProfit'))('rejects a bundle missing %s', (field) => {
    const partial = { ...TRADING_DEFAULTS };
    delete partial[field];
    expect(isTradingPrefs(partial)).toBe(false);
  });
});

describe('readTradingPrefs', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['empty', {}],
    ['a null bundle', { tradingPrefs: null }],
    ['a junk bundle', { tradingPrefs: 'junk' }],
  ])('answers the defaults for settings that are %s', (_label, settings) => {
    expect(readTradingPrefs(settings)).toEqual(TRADING_DEFAULTS);
  });

  it('answers the stored values when they are valid, without stray keys', () => {
    expect(readTradingPrefs({ tradingPrefs: { ...CUSTOM, extra: 1 } })).toEqual(CUSTOM);
  });

  it.each(Object.keys(TRADING_DEFAULTS))('falls back for an invalid %s and keeps the other fields', (field) => {
    const stored = { ...CUSTOM, [field]: -1 };
    expect(readTradingPrefs({ tradingPrefs: stored })).toEqual({ ...CUSTOM, [field]: TRADING_DEFAULTS[field] });
  });
});
