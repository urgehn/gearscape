import { describe, expect, it } from 'vitest';
import { netSell, roi, scenarioProfit, sellTax } from '../../src/shared/ge.js';

describe('sellTax', () => {
  it('takes nothing below 50 gp', () => {
    expect(sellTax(49)).toBe(0);
    expect(sellTax(50)).toBe(1);
  });

  it('takes 2% of the sale price, rounded down', () => {
    expect(sellTax(99)).toBe(1);
    expect(sellTax(149)).toBe(2);
    expect(sellTax(2499)).toBe(49);
    expect(sellTax(2500)).toBe(50);
  });

  it('caps at 5,000,000 gp per item', () => {
    expect(sellTax(249_999_999)).toBe(4_999_999);
    expect(sellTax(250_000_000)).toBe(5_000_000);
    expect(sellTax(250_000_050)).toBe(5_000_000);
    expect(sellTax(300_000_000)).toBe(5_000_000);
  });

  it('handles a price beyond 32 bits', () => {
    expect(sellTax(3_000_000_000)).toBe(5_000_000);
  });

  it('takes nothing from an exempt item', () => {
    expect(sellTax(1000, { exempt: true })).toBe(0);
  });

  it.each([
    ['NaN', Number.NaN],
    ['infinity', Number.POSITIVE_INFINITY],
    ['a negative number', -1000],
    ['null', null],
    ['undefined', undefined],
  ])('reads %s as no tax', (_label, value) => {
    expect(sellTax(value)).toBe(0);
  });
});

describe('netSell', () => {
  it('is the price minus the tax', () => {
    expect(netSell(1000)).toBe(980);
    expect(netSell(1000, { exempt: true })).toBe(1000);
    expect(netSell(3_000_000_000)).toBe(2_995_000_000);
  });

  it.each([
    ['NaN', Number.NaN],
    ['infinity', Number.POSITIVE_INFINITY],
    ['a negative number', -1000],
    ['null', null],
  ])('reads %s as nothing received', (_label, value) => {
    expect(netSell(value)).toBe(0);
  });
});

describe('scenarioProfit', () => {
  it('is the taxed sale minus the buy price', () => {
    expect(scenarioProfit(500, 1000)).toBe(480);
    expect(scenarioProfit(1000, 500)).toBe(-510);
    expect(scenarioProfit(500, 1000, { exempt: true })).toBe(500);
  });

  it.each([
    ['a missing buy', null, 1000],
    ['a missing sell', 500, undefined],
    ['a negative buy', -1, 1000],
    ['a negative sell', 500, -1],
    ['an infinite sell', 500, Number.POSITIVE_INFINITY],
  ])('is null with %s', (_label, buy, sell) => {
    expect(scenarioProfit(buy, sell)).toBeNull();
  });
});

describe('roi', () => {
  it('is the profit per gp spent', () => {
    expect(roi(500, 1000)).toBeCloseTo(0.96);
    expect(roi(1000, 500)).toBeCloseTo(-0.51);
    expect(roi(500, 1000, { exempt: true })).toBeCloseTo(1);
  });

  it('is null without a positive buy price or a profit', () => {
    expect(roi(0, 1000)).toBeNull();
    expect(roi(null, 1000)).toBeNull();
    expect(roi(500, null)).toBeNull();
  });
});
