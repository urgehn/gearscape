import { describe, expect, it } from 'vitest';
import { ladderOf } from '../../../src/shared/skilling/ladder.js';
import { buildSkillIndex } from '../../../src/shared/skilling/skillIndex.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { accountWith, index, ownershipOf, skillIndex, tables } from '../setup/data.js';

const table = () => tables().skilling;
const kindsOf = (skill, slot, options) => ladderOf(table(), skill, slot, options).map((rung) => `${rung.kind}: ${rung.names[0]}`);
const idOf = (name) => index().equipmentIdsOfName(name)[0];
const held = (...names) => ownershipOf(accountWith({ bank: names.map((name) => ({ id: idOf(name), qty: 1 })) }));

describe('ladderOf', () => {
  it('orders the tool, the outfit, the single items and Graceful', () => {
    expect(kindsOf('mining', 'weapon').slice(0, 2)).toEqual(['tool: Crystal pickaxe', 'tool: Dragon pickaxe']);
    expect(kindsOf('mining', 'body')).toEqual(['outfit: Varrock armour 4', 'item: Varrock armour 3', 'item: Varrock armour 2', 'item: Varrock armour 1', 'weight: Graceful top']);
    expect(kindsOf('mining', 'ring')).toEqual(['item: Celestial signet', 'item: Celestial ring']);
    expect(kindsOf('woodcutting', 'weapon').every((each) => each.startsWith('tool: '))).toBe(true);
    // Nothing is made up for a skill the wiki lists nothing for.
    expect(WORN_SLOTS.flatMap((slot) => kindsOf('sailing', slot))).toEqual([]);
    expect(kindsOf('slayer', 'head')).toEqual([]);
  });

  it('Graceful is the last rung of the skills trained on the move, and the outfit of Agility', () => {
    expect(kindsOf('agility', 'legs')).toEqual(['outfit: Graceful legs']);
    expect(kindsOf('cooking', 'legs')).toEqual([]);
    const moving = table().skills.filter((row) => ladderOf(table(), row.skill, 'legs').some((rung) => rung.names[0] === 'Graceful legs')).map((row) => row.skill);
    expect(moving.sort()).toEqual(['agility', 'farming', 'firemaking', 'fishing', 'hunter', 'mining', 'runecraft', 'thieving', 'woodcutting']);
  });

  it('at a place only what helps everywhere stands, and nothing the wiki says does not work there', () => {
    const at = (skill, slot, place) => kindsOf(skill, slot, { place });

    expect(at('mining', 'body', 'skilling:shooting-stars')).toEqual(['outfit: Varrock armour 4', 'weight: Graceful top']);
    // The outfits of a smith and a rogue help at an anvil and with pockets.
    expect(at('smithing', 'body', 'skilling:blast-furnace')).toEqual([]);
    expect(at('thieving', 'head', 'skilling:sorceresss-garden')).toEqual(['weight: Graceful hood']);
    expect(kindsOf('thieving', 'head')).toEqual(['outfit: Rogue mask', 'weight: Graceful hood']);
    // Behind Graceful what weighs less than nothing and is of no outfit.
    expect(kindsOf('agility', 'feet')).toEqual(['outfit: Graceful boots', 'weight: Boots of lightness']);
    expect(kindsOf('crafting', 'feet')).toEqual([]);
    expect(at('fishing', 'ammo', 'skilling:fishing-trawler')).toHaveLength(4);
    expect(at('fishing', 'ammo', 'boss:tempoross')).toEqual([]);
  });

  it('a rung carries what it asks and why it is worn', () => {
    const [crystal] = ladderOf(table(), 'mining', 'weapon');
    expect(crystal.requires).toEqual({ t: 'all', of: [{ t: 'skill', skill: 'mining', level: 71 }, { t: 'quest', quest: 'Song of the Elves', state: 'completed' }] });
    expect(crystal.why).toEqual({ code: 'SKILL_TOOL', params: { kind: 'pickaxe', skill: 'Mining', level: 71 } });
    const [angler] = ladderOf(table(), 'fishing', 'head');
    expect(angler).toMatchObject({ names: ['Spirit angler headband', 'Angler hat'], requires: { level: 34 }, requiresOf: { 'Spirit angler headband': { level: 35 } } });
    expect(angler.why).toEqual({ code: 'SKILL_OUTFIT', params: { set: "Angler's outfit", skill: 'Fishing' }, sourceUrl: "https://oldschool.runescape.wiki/w/Angler's_outfit", outfit: 'angler' });
  });
});

describe('buildSkillIndex', () => {
  const placeOf = (id, skilling = true) => skillIndex().placeOf({ id, skilling });

  it('knows the skill and the place of an activity', () => {
    expect(placeOf('skilling:shooting-stars')).toEqual({ skills: ['mining'], place: 'skilling:shooting-stars', tool: 'pickaxe' });
    expect(placeOf('boss:wintertodt')).toEqual({ skills: ['firemaking'], place: 'boss:wintertodt', tool: null });
    expect(placeOf('boss:tempoross')).toMatchObject({ skills: ['fishing'], tool: 'harpoon' });
    expect(placeOf('skilling:cooking')).toEqual({ skills: ['cooking'], place: null, tool: null });
    expect(placeOf('boss:vorkath')).toBeNull();
    // A place that is fought at is a boss like any other.
    expect(placeOf('skilling:chaos-temple', false)).toBeNull();
    expect(buildSkillIndex(null, index())).toBeNull();
    expect(buildSkillIndex(table(), null)).toBeNull();
  });

  it('finds the items of a rung, in every version', () => {
    const [outfit] = skillIndex().ladder(placeOf('skilling:shooting-stars'), 'head');
    expect(outfit.itemIds['Prospector helmet']).toContain(idOf('Prospector helmet'));
    for (const row of table().skills) {
      for (const slot of WORN_SLOTS) {
        for (const rung of skillIndex().ladder({ skills: [row.skill], place: null }, slot)) {
          for (const name of rung.names) expect(rung.itemIds[name].length, name).toBeGreaterThan(0);
        }
      }
    }
  });

  it('counts the pieces found of an outfit, one for each slot', () => {
    const some = held('Prospector helmet', 'Golden prospector helmet', 'Varrock armour 4');
    expect(skillIndex().outfitFound('prospector', some)).toEqual({ found: 2, total: 4, missing: ['legs', 'feet'] });

    const [{ why }] = skillIndex().ladder(placeOf('skilling:shooting-stars'), 'head');
    expect(skillIndex().whyOf(why, some)).toMatchObject({ code: 'SKILL_OUTFIT', params: { set: 'Prospector kit', skill: 'Mining', found: 2, total: 4 } });
  });
});
