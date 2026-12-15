import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { TASTE_BOSSES, isTasteBoss, PREMIUM_THEMES, isPremiumTheme } from '../../../src/shared/licensing/freeTier.js';

const bossKeys = new Set(
  JSON.parse(readFileSync(new URL('../../../src/shared/data/boss-keys.json', import.meta.url), 'utf8')).rows.map((r) => r.key),
);

describe('TASTE_BOSSES', () => {
  it('is a frozen, non-empty list of lowercase-kebab keys', () => {
    expect(Object.isFrozen(TASTE_BOSSES)).toBe(true);
    expect(TASTE_BOSSES.length).toBeGreaterThan(0);
    for (const k of TASTE_BOSSES) expect(k).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
  it('only names bosses that exist in boss-keys.json', () => {
    for (const k of TASTE_BOSSES) expect(bossKeys.has(k)).toBe(true);
  });
});

describe('isTasteBoss', () => {
  it('is true for a listed key', () => {
    expect(isTasteBoss(TASTE_BOSSES[0])).toBe(true);
  });
  it('is false for other keys and non-strings', () => {
    expect(isTasteBoss('vardorvis')).toBe(false);
    expect(isTasteBoss(null)).toBe(false);
    expect(isTasteBoss(undefined)).toBe(false);
    expect(isTasteBoss(42)).toBe(false);
  });
});

describe('premium themes', () => {
  it('lists the paid themes', () => {
    expect([...PREMIUM_THEMES]).toEqual(['ember', 'frost', 'midnight', 'verdant', 'rose']);
  });
  it('flags only the paid themes', () => {
    expect(isPremiumTheme('ember')).toBe(true);
    expect(isPremiumTheme('frost')).toBe(true);
    expect(isPremiumTheme('default')).toBe(false);
    expect(isPremiumTheme(null)).toBe(false);
    expect(isPremiumTheme(7)).toBe(false);
  });
});
