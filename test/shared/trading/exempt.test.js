import { describe, expect, it } from 'vitest';
import { TAX_EXEMPT_IDS, canResell, isTaxExempt } from '../../../src/shared/trading/exempt.js';

describe('the items without Grand Exchange tax', () => {
  it('names each item once, by its id', () => {
    expect(new Set(TAX_EXEMPT_IDS).size).toBe(TAX_EXEMPT_IDS.length);
    expect(TAX_EXEMPT_IDS.every((id) => Number.isSafeInteger(id) && id > 0)).toBe(true);
    expect(TAX_EXEMPT_IDS).toHaveLength(48);
  });

  it('knows a bond, a chisel and a lobster, and no nature rune or poisoned arrow', () => {
    for (const id of [13190, 1755, 379]) expect(isTaxExempt(id)).toBe(true);
    for (const id of [561, 883, undefined, '13190']) expect(isTaxExempt(id)).toBe(false);
  });
});

describe('the items that cannot be sold on', () => {
  it('are bonds and nothing else', () => {
    expect(canResell(13190)).toBe(false);
    for (const id of TAX_EXEMPT_IDS.filter((each) => each !== 13190)) expect(canResell(id)).toBe(true);
  });
});
