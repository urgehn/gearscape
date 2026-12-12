import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { SKILLING_SKILLS, SKILLS, SKILL_KEYS, xpForLevel, levelForXp, skillIconUrl } from '../../src/shared/skills.js';

const HISCORES_ORDER = [
  'Attack', 'Defence', 'Strength', 'Hitpoints', 'Ranged', 'Prayer', 'Magic', 'Cooking',
  'Woodcutting', 'Fletching', 'Fishing', 'Firemaking', 'Crafting', 'Smithing', 'Mining',
  'Herblore', 'Agility', 'Thieving', 'Slayer', 'Farming', 'Runecraft', 'Hunter',
  'Construction', 'Sailing',
];

describe('SKILLS', () => {
  it('lists the 24 skills in hiscores order', () => {
    expect(SKILLS.map((skill) => skill.name)).toEqual(HISCORES_ORDER);
  });

  it('uses the lower-case name as the key', () => {
    for (const skill of SKILLS) {
      expect(skill.key).toBe(skill.name.toLowerCase());
    }
  });

  it('does not contain the overall row', () => {
    expect(SKILL_KEYS).not.toContain('overall');
  });

  it('exposes the keys in the same order as SKILL_KEYS', () => {
    expect(SKILL_KEYS).toEqual(HISCORES_ORDER.map((name) => name.toLowerCase()));
  });

  it('cannot be modified by a caller', () => {
    expect(Object.isFrozen(SKILLS)).toBe(true);
    expect(Object.isFrozen(SKILLS[0])).toBe(true);
    expect(Object.isFrozen(SKILL_KEYS)).toBe(true);
  });
});

describe('xpForLevel', () => {
  it.each([
    [1, 0],
    [2, 83],
    [3, 174],
    [10, 1154],
    [50, 101333],
    [92, 6517253],
    [99, 13034431],
  ])('level %i starts at %i xp', (level, xp) => {
    expect(xpForLevel(level)).toBe(xp);
  });

  it('rises with every level', () => {
    for (let level = 2; level <= 99; level += 1) {
      expect(xpForLevel(level)).toBeGreaterThan(xpForLevel(level - 1));
    }
  });

  it('clamps levels outside 1..99', () => {
    expect(xpForLevel(0)).toBe(0);
    expect(xpForLevel(-5)).toBe(0);
    expect(xpForLevel(100)).toBe(13034431);
    expect(xpForLevel(126)).toBe(13034431);
  });

  it('ignores the fraction of a level', () => {
    expect(xpForLevel(50.9)).toBe(101333);
  });

  it.each([[undefined], [null], [Number.NaN], ['50']])('throws for %s instead of guessing a level', (value) => {
    expect(() => xpForLevel(value)).toThrow(TypeError);
  });
});

describe('levelForXp', () => {
  it.each([
    [0, 1],
    [82, 1],
    [83, 2],
    [173, 2],
    [174, 3],
    [101332, 49],
    [101333, 50],
    [13034430, 98],
    [13034431, 99],
    [200000000, 99],
  ])('%i xp is level %i', (xp, level) => {
    expect(levelForXp(xp)).toBe(level);
  });

  it('agrees with xpForLevel on both sides of every level boundary', () => {
    for (let level = 2; level <= 99; level += 1) {
      expect(levelForXp(xpForLevel(level))).toBe(level);
      expect(levelForXp(xpForLevel(level) - 1)).toBe(level - 1);
    }
  });

  it('treats negative xp as level 1', () => {
    expect(levelForXp(-1)).toBe(1);
  });

  it.each([[undefined], [null], [Number.NaN], ['83']])('throws for %s instead of answering level 1', (value) => {
    expect(() => levelForXp(value)).toThrow(TypeError);
  });
});

describe('SKILLING_SKILLS', () => {
  it('are the skills the skilling table has a row of: the ones that are not trained by fighting', () => {
    const table = JSON.parse(readFileSync(new URL('../../src/shared/data/skilling.json', import.meta.url), 'utf8'));
    expect([...SKILLING_SKILLS].sort()).toEqual(table.skills.map((row) => row.skill).sort());
    expect(Object.isFrozen(SKILLING_SKILLS)).toBe(true);
  });
});

describe('skillIconUrl', () => {
  it('points at the wiki icon of the skill', () => {
    expect(skillIconUrl('Attack')).toBe('https://oldschool.runescape.wiki/images/Attack_icon.png');
    expect(skillIconUrl('Runecraft')).toBe('https://oldschool.runescape.wiki/images/Runecraft_icon.png');
  });

  it('accepts a skill key as well as a name', () => {
    expect(skillIconUrl('sailing')).toBe('https://oldschool.runescape.wiki/images/Sailing_icon.png');
  });

  it('builds a working url for every skill', () => {
    for (const skill of SKILLS) {
      expect(skillIconUrl(skill.key)).toBe(skillIconUrl(skill.name));
      expect(skillIconUrl(skill.name)).toBe(`https://oldschool.runescape.wiki/images/${skill.name}_icon.png`);
    }
  });
});
