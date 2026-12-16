// The authored boss trait tags. These tests are the honesty guard: every authored key must be a
// real boss, every value a valid enum, and no wilderness is authored here (it is a data fact). A
// typo in a key would otherwise sit silently and never match a boss.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { BOSS_TRAITS, traitsOf } from '../../../src/shared/playstyle/traits.js';
import { LENGTHS, REWARDS, SOCIAL, STYLES } from '../../../src/shared/playstyle/model.js';

const require = createRequire(import.meta.url);
const bossKeys = new Set(require('../../../src/shared/data/boss-keys.json').rows.map((r) => r.key));

describe('boss traits', () => {
  it('returns authored traits for a known boss and {} for an unknown one', () => {
    expect(traitsOf('zulrah')).toEqual({ style: 'mixed' });
    expect(traitsOf('tombs-of-amascut')).toEqual({ social: 'group' });
    expect(traitsOf('abyssal-sire')).toEqual({}); // unset: no claim
    expect(traitsOf('not-a-boss')).toEqual({});
  });

  it('only authors keys that are real boss keys (typo guard)', () => {
    for (const key of Object.keys(BOSS_TRAITS)) {
      expect(bossKeys.has(key), `${key} is not a boss key`).toBe(true);
    }
  });

  it('only authors valid enum values on known axes, and never authors wilderness', () => {
    for (const [key, traits] of Object.entries(BOSS_TRAITS)) {
      expect(Object.prototype.hasOwnProperty.call(traits, 'wilderness'), `${key} must not author wilderness`).toBe(false);
      if ('style' in traits) expect(STYLES, key).toContain(traits.style);
      if ('social' in traits) expect(SOCIAL, key).toContain(traits.social);
      if ('length' in traits) expect(LENGTHS, key).toContain(traits.length);
      if ('reward' in traits) {
        expect(Array.isArray(traits.reward), key).toBe(true);
        for (const r of traits.reward) expect(REWARDS, key).toContain(r);
      }
    }
  });
});
