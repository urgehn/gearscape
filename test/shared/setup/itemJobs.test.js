// What an item is packed for where its slot and its style do not say it (itemJobs.js): tools, weapons
// that alone harm a monster, what a special attack does. Every name is one of the wiki's item pages.
import { describe, expect, it } from 'vitest';
import { gemOf, isPackedForSpecial, isPoweredStaff, jobOfItem, needsHalberd, specialJobOf } from '../../../src/shared/setup/itemJobs.js';

// The names of a list that do the job of an item, the best first.
const doers = (name, others) => {
  const job = jobOfItem(name);
  return others.filter(job.does).sort((a, b) => job.rank(a) - job.rank(b));
};

describe('itemJobs', () => {
  it('a tool is replaced by the best tool of its kind, and is no weapon', () => {
    expect(doers('Dragon pickaxe', ['Rune pickaxe', 'Crystal pickaxe', 'Dragon axe', 'Abyssal whip', 'Bronze pickaxe'])).toEqual(['Crystal pickaxe', 'Rune pickaxe', 'Bronze pickaxe']);
    expect(doers('Bronze axe', ['Dragon axe', 'Rune felling axe', 'Zombie axe', 'Rune pickaxe', 'Leaf-bladed battleaxe'])).toEqual(['Dragon axe', 'Rune felling axe']);
    expect(doers('Dramen staff', ['Lunar staff', 'Ancient staff'])).toEqual(['Lunar staff']);
    for (const name of ['Dragon pickaxe', 'Bronze axe', 'Harpoon', 'Machete', 'Dramen staff', 'Pet rock', 'Rune thrownaxe']) expect(jobOfItem(name)?.tool, name).toBe(true);
  });

  it('a weapon packed for what it does to one kind of monster is replaced by one that does the same', () => {
    expect(doers('Emberlight', ['Silverlight', 'Arclight', 'Abyssal whip', 'Darklight'])).toEqual(['Arclight', 'Darklight', 'Silverlight']);
    expect(doers('Keris partisan of amascut', ['Keris partisan', 'Abyssal dagger', 'Keris partisan of breaching'])).toEqual(['Keris partisan of breaching', 'Keris partisan']);
    // gear: a table that lists one as the weapon of a setup takes any other weapon of the style.
    expect(jobOfItem('Emberlight')).toMatchObject({ gear: true, tool: false });
    expect(jobOfItem('Keris partisan of the sun')).toMatchObject({ id: 'of its own', gear: false });
  });

  it('a halberd is replaced by a halberd first, and by another weapon where none is held', () => {
    expect(doers('Crystal halberd', ['Dragon halberd', 'Noxious halberd', 'Abyssal whip'])).toEqual(['Noxious halberd', 'Dragon halberd']);
    expect(jobOfItem('Crystal halberd')).toMatchObject({ also: true });
  });

  it('a Bronze crossbow is there for a grapple, and a Rune crossbow is a weapon', () => {
    expect(doers('Bronze crossbow', ['Rune crossbow', 'Zaryte crossbow', "Karil's crossbow", 'Twisted bow'])).toEqual(['Zaryte crossbow', 'Rune crossbow']);
    expect(jobOfItem('Rune crossbow')).toBeNull();
    expect(jobOfItem('Dragon crossbow')).toBeNull();
  });

  it('an item with an effect of its own is replaced by nothing', () => {
    for (const name of ['Book of the dead', 'Holy book', 'Lightbearer', 'Ring of dueling(8)', 'Ardougne cloak 2', "Rada's blessing 4", 'Pet rock', 'Ivandis flail', 'Mythical cape']) {
      const job = jobOfItem(name);
      expect(job, name).not.toBeNull();
      for (const other of [name, 'Abyssal whip', 'Fire cape', 'Berserker ring']) expect(job.does(other), `${other} for ${name}`).toBe(false);
    }
  });

  it('whatever is worn or wielded for its bonuses has no job of its own', () => {
    // A max cape does what the cape it is made from does.
    expect(jobOfItem('Mythical max cape')).toEqual(expect.objectContaining({ id: 'of its own', gear: true }));
    expect(jobOfItem('Mythical cape')?.id).toBe(jobOfItem('Mythical max cape')?.id);
    for (const name of ['Abyssal whip', 'Bandos godsword', 'Toxic blowpipe', 'Trident of the Swamp', 'Fire cape', 'Amulet of torture', 'Dragon boots', 'Zombie axe', 'Dragon battleaxe', null, undefined, 7, '']) expect(jobOfItem(name), String(name)).toBeNull();
  });

  it('a special attack is packed for one thing', () => {
    expect(['Dragon warhammer', 'Bandos godsword', 'Elder maul', 'Emberlight'].map(specialJobOf)).toEqual(['drain', 'drain', 'drain', 'drain']);
    expect(['Dragon claws', 'Voidwaker', 'Dragon dagger(p++)', 'Crystal halberd', 'Toxic blowpipe'].map(specialJobOf)).toEqual(['damage', 'damage', 'damage', 'damage', 'damage']);
    expect(['Saradomin godsword', 'Ancient mace', 'Zamorak godsword', 'Dragon pickaxe', 'Staff of the Dead'].map(specialJobOf)).toEqual(['heal', 'prayer', 'freeze', 'skill', 'skill']);
    expect(['Abyssal whip', 'Rune scimitar', null].map(specialJobOf)).toEqual([null, null, null]);
    expect(isPackedForSpecial('Dragon warhammer')).toBe(true);
    expect(isPackedForSpecial('Toxic blowpipe')).toBe(false);
  });

  it('the gem of an enchanted bolt, a staff that fires only its own attack, and the boss a halberd is needed for', () => {
    expect(['Ruby dragon bolts (e)', 'Diamond bolts (e)', 'Ruby bolts', 'Runite bolts', 'Amethyst arrow', null].map(gemOf)).toEqual(['ruby', 'diamond', null, null, null, null]);
    expect(isPoweredStaff({ category: 'Powered Staff' })).toBe(true);
    expect(isPoweredStaff({ category: 'Bladed Staff' })).toBe(false);
    expect(isPoweredStaff(null)).toBe(false);
    expect(needsHalberd('boss:zulrah')).toBe(true);
    expect(needsHalberd('boss:vorkath')).toBe(false);
  });
});
