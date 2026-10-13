import { describe, it, expect } from 'vitest';
import { combatLevel } from '../../src/shared/combat.js';

const FRESH = { attack: 1, strength: 1, defence: 1, hitpoints: 10, prayer: 1, ranged: 1, magic: 1 };
const MAXED = { attack: 99, strength: 99, defence: 99, hitpoints: 99, prayer: 99, ranged: 99, magic: 99 };

describe('combatLevel', () => {
  it('is 126 with every combat skill at 99', () => {
    expect(combatLevel(MAXED)).toBe(126);
  });

  it('is 3 for a fresh account', () => {
    expect(combatLevel(FRESH)).toBe(3);
  });

  it('uses attack and strength when melee is the strongest style', () => {
    const levels = { attack: 70, strength: 75, defence: 70, hitpoints: 75, prayer: 52, ranged: 60, magic: 55 };
    expect(combatLevel(levels)).toBe(89);
  });

  it('uses ranged when it beats melee and magic', () => {
    const levels = { attack: 40, strength: 40, defence: 45, hitpoints: 80, prayer: 44, ranged: 90, magic: 60 };
    expect(combatLevel(levels)).toBe(80);
  });

  it('uses magic when it beats melee and ranged', () => {
    const levels = { attack: 1, strength: 1, defence: 1, hitpoints: 70, prayer: 43, ranged: 1, magic: 94 };
    expect(combatLevel(levels)).toBe(68);
  });

  it('rounds one and a half times the ranged level down before weighting it', () => {
    // 75 * 1.5 = 112.5. Rounded down the level is 39; with the half kept it would be 40.
    expect(combatLevel({ ...FRESH, hitpoints: 12, prayer: 2, ranged: 75 })).toBe(39);
  });

  it('rounds one and a half times the magic level down before weighting it', () => {
    expect(combatLevel({ ...FRESH, hitpoints: 12, prayer: 2, magic: 75 })).toBe(39);
  });

  it('counts only whole pairs of prayer levels', () => {
    // Prayer 21 counts as 10, not 10.5: the level stays 5 until prayer 22.
    expect(combatLevel({ ...FRESH, prayer: 21 })).toBe(5);
    expect(combatLevel({ ...FRESH, prayer: 22 })).toBe(6);
  });

  it('ignores skills that do not count towards combat', () => {
    expect(combatLevel({ ...MAXED, slayer: 99, cooking: 1, overall: 2277 })).toBe(126);
  });

  it.each([
    ['attack'], ['strength'], ['defence'], ['hitpoints'], ['prayer'], ['ranged'], ['magic'],
  ])('is null when %s is missing', (skill) => {
    const levels = { ...MAXED };
    delete levels[skill];
    expect(combatLevel(levels)).toBeNull();
  });

  it.each([[null], [undefined], [Number.NaN], ['99']])('is null when a level is %s', (value) => {
    expect(combatLevel({ ...MAXED, prayer: value })).toBeNull();
  });

  it('is null when there are no levels at all', () => {
    expect(combatLevel(undefined)).toBeNull();
    expect(combatLevel(null)).toBeNull();
    expect(combatLevel({})).toBeNull();
  });
});
