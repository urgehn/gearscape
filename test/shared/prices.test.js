import { describe, expect, it } from 'vitest';
import { midPrice, priceOrNull } from '../../src/shared/prices.js';

describe('priceOrNull', () => {
  it('keeps a positive number', () => {
    expect(priceOrNull(1)).toBe(1);
    expect(priceOrNull(790237)).toBe(790237);
    expect(priceOrNull(0.5)).toBe(0.5);
  });

  it.each([
    ['zero', 0],
    ['a negative number', -5],
    ['null', null],
    ['undefined', undefined],
    ['a number in a string', '100'],
    ['NaN', Number.NaN],
    ['infinity', Number.POSITIVE_INFINITY],
  ])('reads %s as no price', (_label, value) => {
    expect(priceOrNull(value)).toBeNull();
  });
});

describe('midPrice', () => {
  it('averages both sides without rounding', () => {
    expect(midPrice({ high: 800, low: 700 })).toBe(750);
    expect(midPrice({ high: 790237, low: 782016 })).toBe(786126.5);
  });

  it('uses the one side that is present', () => {
    expect(midPrice({ high: 50000, low: null })).toBe(50000);
    expect(midPrice({ high: null, low: 20001 })).toBe(20001);
    // A side of 0 is "nobody traded", not a price of nothing.
    expect(midPrice({ high: 0, low: 300 })).toBe(300);
  });

  it('returns null when there is no price', () => {
    expect(midPrice({ high: null, low: null })).toBeNull();
    expect(midPrice({ high: 0, low: 0 })).toBeNull();
    expect(midPrice({})).toBeNull();
    expect(midPrice(undefined)).toBeNull();
    expect(midPrice(null)).toBeNull();
  });
});
