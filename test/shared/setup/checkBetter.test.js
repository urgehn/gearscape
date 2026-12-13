// The conditions of the bank-beats-a-lower-row rule, read a second time for checkSetup()
// (src/shared/setup/checkBetter.js). The tables are written by hand, the items are those of the slices, the
// banks invented.
import { describe, expect, it } from 'vitest';
import { gatesPassed, lessInNothing, throughNone } from '../../../src/shared/setup/checkBetter.js';
import { accountWith, callFor, contextFor, index, slayerEntry, syntheticTables } from './data.js';

const ABYSSAL_WHIP = 4151;
const TOXIC_BLOWPIPE = 12926;
const ANGUISH = 19547;
const TORTURE = 19553;
const FURY = 6585;
const GLORY = 1712;
const ECLIPSE_ATLATL = 29000;
const BLACK_SALAMANDER = 10148;
const DRAGONFIRE_SHIELD = 11283;
const DRAGON_DEFENDER = 12954;
const MALEDICTION_WARD = 11924;
const TOME_OF_FIRE = 20714;
const SERPENTINE_HELM = 12931;
const SLAYER_HELMET_I = 11865;
const BLACK_MASK = 8901;
const MASORI_MASK_F = 27235;
const TORVA_FULL_HELM = 26382;
const BOOTS_OF_BRIMSTONE = 22951;
const PRIMORDIAL_BOOTS = 13239;
const CLIMBING_BOOTS = 3105;
const DRAGON_BOOTS = 11840;
const [TREADS, TREADS_MAX] = [31088, 31097];
const DEVOUT_BOOTS = 22954;
const [BLUE_MOON_HELM, FIGHTER_HAT, HELM_OF_NEITIZNOT] = [29019, 10548, 10828];
const [ECLIPSE_LEGS, KARILS_LEGS] = [29007, 4738];
const KARILS_BODY = 4736;
const [SARADOMIN_CAPE, IMBUED_CAPE, ARDOUGNE_CLOAK] = [2412, 21791, 13124];
const BANDOS_BODY = 11832;
const INQUISITORS_MACE = 24417;
const ARANEA_BOOTS = 29806;
const LIGHTBEARER = 25975;
const BERSERKER_RING_I = 11773;
const [RING_OF_SHADOWS, EXPLORERS_RING] = [28327, 13128];
const [INFERNAL_CAPE, MYTHICAL_CAPE] = [21295, 22114];
const SUPER_ANTIFIRE = 21978;
const OATHPLATE_CHEST = 30753;
const [ECLIPSE_CHEST, TORVA_BODY] = [29004, 26384];
const [BLOOD_HELM, BLOOD_CHEST, BLOOD_LEGS] = [29028, 29022, 29025];
const DUAL_MACUAHUITL = 28997;
const [OBSIDIAN_HELM, OBSIDIAN_BODY, OBSIDIAN_LEGS] = [21298, 21301, 21304];
const TOKTZ_XIL_AK = 6523;
const FIGHTER_TORSO = 10551;
const [RUNE_FULL_HELM, NEITIZNOT_FACEGUARD, VIRTUS_MASK] = [1163, 24271, 26241];
const TRIDENT_OF_THE_SWAMP = 12899;

const RANGED = { weapon: ['Toxic blowpipe'], neck: ['Necklace of rupture', 'Amulet of fury', 'Amulet of glory'] };

// What is wrong with an anguish in the place of a fury of row 2, in a table for ranged, or with what `asked`
// says instead. slots, label: the table. variant, activity, call: what is changed on them. held: the bank.
function faultsOf({ slots = RANGED, label = 'Ranged', variant = {}, activity: changes = {}, call: more = {}, held = [], ...asked } = {}) {
  const activity = { ...syntheticTables([{ label, slots }]), ...changes };
  const ctx = contextFor(accountWith({ bank: held.map((id) => ({ id, qty: 1 })) }));
  const call = { ...callFor(activity, { ...activity.variants[0], ...variant }), ...more };
  const { weapon = TOXIC_BLOWPIPE, slot = 'neck', id = ANGUISH, instead = FURY, place = { row: 2, tier: 1 }, before = {} } = asked;
  return gatesPassed(ctx, call, { slot, id, instead, place, weaponRow: index().equipmentFor(weapon), before: { weapon, [slot]: instead, ...before } });
}
// A fill is asked less: it has no place in a list.
const fill = { place: null };

describe('checkBetter: what took the place of an item may have', () => {
  it('checkBetter: a replacement the rule allows has nothing wrong with it', () => {
    expect(faultsOf()).toEqual([]);
    expect(faultsOf(fill)).toEqual([]);
  });

  it('checkBetter: no setup for the Wilderness', () => {
    const wrong = ['in a setup for the Wilderness'];
    for (const how of [{}, fill]) {
      expect(faultsOf({ ...how, call: { wilderness: true } })).toEqual(wrong);
      expect(faultsOf({ ...how, call: { zone: 'approach' } })).toEqual(wrong);
      expect(faultsOf({ ...how, label: 'Ranged (Wilderness Slayer)' })).toEqual(wrong);
      for (const category of ['Revenants', 'Lava Dragons']) expect(faultsOf({ ...how, activity: { monsters: slayerEntry(category).activity.monsters, categories: [category] } }), category).toEqual(wrong);
      expect(faultsOf({ ...how, activity: { monsters: slayerEntry('Bears').activity.monsters, categories: ['Bears'] } })).toEqual([]);
    }
    // The category says it where the monsters are not known.
    expect(faultsOf({ activity: { categories: ['Revenants'] } })).toEqual(wrong);
  });

  it('checkBetter: no skilling activity, no weapon of no one style, no table of other gear', () => {
    for (const how of [{}, fill]) {
      expect(faultsOf({ ...how, activity: { skilling: true } })).toEqual(['in a setup for a skilling activity']);
      for (const weapon of [ECLIPSE_ATLATL, BLACK_SALAMANDER]) expect(faultsOf({ ...how, weapon })[0]).toMatch(/^beside .*, which is of no one style$/);
      const melee = { ...RANGED, neck: ['Amulet of torture', 'Amulet of fury'], body: ['Torva platebody', 'Bandos chestplate'], legs: ['Torva platelegs', 'Bandos tassets'] };
      expect(faultsOf({ ...how, slots: melee })).toEqual(['in a table with 0 of 6 worn items of the style it is worn for']);
    }
  });

  it('checkBetter: nothing gives way in a table the curated rules close', () => {
    for (const how of [{}, fill]) expect(faultsOf({ ...how, variant: { closed: true } })).toEqual(['in a table whose items are chosen for something else']);
  });

  it('checkBetter: a listed pick stays in a table with a purpose of its own, for several styles, or of no one style', () => {
    const own = [
      'Ranged Tank', 'Tribrid (Solo)', 'Hybrid', 'Absorption', 'AFK', 'Ranged (1 Defence)', 'Bulwark', 'Low risk', 'Ranged BIS smuggle', 'Pure', 'Ranged (free-to-play)',
      'Agility', 'Graceful', 'Diary kill', "Dharok's", 'Obsidian', 'Blood Moon weapon', 'Blue Moon weapon', 'Eclipse Moon weapon', 'Void flares', 'Crystals', 'Defence', 'Ranged (Prayer bonus)',
    ];
    for (const label of own) expect(faultsOf({ label }), label).toEqual(['in a table with a purpose of its own']);
    for (const label of ['Ranged & Prayer Budget', 'Ranged - Defence reduction']) expect(faultsOf({ label }), label).toEqual([]);
    const head = { ...RANGED, head: ['Torva full helm + Masori mask (f)'], body: ['Torva platebody + Masori body (f)'], legs: ['Torva platelegs + Masori chaps (f)'] };
    expect(faultsOf({ slots: head })).toEqual(['in a table for switching between styles']);
    expect(faultsOf({ variant: { multiStyle: true } })).toEqual([]);
    for (const variant of [{ kind: 'example' }, { combatClass: null }]) expect(faultsOf({ variant })).toContain('in what is no table of one style');
    // A fill is an estimate of the bank's own, and gives way there too.
    expect(faultsOf({ ...fill, slots: head, label: 'Ranged Tank' })).toEqual([]);
  });

  it("checkBetter: the wiki's first choice stays, but in a table for modest gear", () => {
    const first = { place: { row: 1, tier: 1 } };
    expect(faultsOf(first)).toEqual(["which is the wiki's first choice"]);
    expect(faultsOf({ place: { row: 1, tier: 2 } })).toEqual([]);
    for (const label of ['Ranged (Budget)', 'Ranged (Low level)', 'Mid Level / Flinching 2', 'Entry level', 'Entry Mode', 'Early-game iron', 'Learner', 'First cape']) expect(faultsOf({ ...first, label }), label).toEqual([]);
    expect(faultsOf({ ...first, variant: { modest: true } })).toEqual([]);
  });

  it('checkBetter: what is worn for more than its bonuses stays where the wiki lists it', () => {
    const wrong = ['which is worn for more than its bonuses'];
    const melee = { label: 'Melee', slots: { weapon: ['Abyssal whip'] }, weapon: ABYSSAL_WHIP };
    expect(faultsOf({ ...melee, slot: 'head', id: TORVA_FULL_HELM, instead: SERPENTINE_HELM })).toEqual(wrong);
    for (const instead of [SLAYER_HELMET_I, BLACK_MASK]) expect(faultsOf({ slot: 'head', id: MASORI_MASK_F, instead }), String(instead)).toEqual(wrong);
    expect(faultsOf({ ...melee, slot: 'feet', id: PRIMORDIAL_BOOTS, instead: BOOTS_OF_BRIMSTONE })).toEqual(wrong);
    expect(faultsOf({ ...melee, slot: 'ring', id: BERSERKER_RING_I, instead: LIGHTBEARER })).toEqual(wrong);
    expect(faultsOf({ ...melee, ...fill, slot: 'shield', id: DRAGON_DEFENDER, instead: DRAGONFIRE_SHIELD })).toEqual([]);
    // A table of gear names these for their bonuses.
    for (const instead of [MYTHICAL_CAPE, ARDOUGNE_CLOAK]) expect(faultsOf({ ...melee, slot: 'cape', id: INFERNAL_CAPE, instead }), String(instead)).toEqual([]);
    for (const instead of [RING_OF_SHADOWS, EXPLORERS_RING]) expect(faultsOf({ ...melee, slot: 'ring', id: BERSERKER_RING_I, instead }), String(instead)).toEqual([]);
  });

  it('checkBetter: what replaces it is worn, of the style, and of use with any spell', () => {
    expect(faultsOf({ slot: 'weapon' })).toEqual(['in a slot the order is not asked for']);
    expect(faultsOf({ id: TORTURE })).toEqual(['and is of another style']);
    // A fill is of the style of the weapon in hand, where the table has none of its own.
    expect(faultsOf({ ...fill, id: TORTURE, weapon: ABYSSAL_WHIP })).toEqual([]);
    const magic = { label: 'Magic', slots: { weapon: ['Trident of the Swamp'] }, weapon: 12899 };
    expect(faultsOf({ ...magic, slot: 'shield', id: TOME_OF_FIRE, instead: MALEDICTION_WARD })).toContain('and helps the spells of one element alone');
  });

  it('checkBetter: what replaces it is no weaker, keeps off as much where it is level, and takes no prayer for accuracy', () => {
    const melee = { label: 'Melee', slots: { weapon: ['Abyssal whip'] }, weapon: ABYSSAL_WHIP };
    for (const how of [{}, fill]) {
      expect(faultsOf({ ...melee, ...how, slot: 'feet', id: CLIMBING_BOOTS, instead: DRAGON_BOOTS })).toEqual(['and is weaker than it']);
      expect(faultsOf({ ...how, slot: 'legs', id: ECLIPSE_LEGS, instead: KARILS_LEGS })).toEqual(['and hits like it and keeps off less']);
      expect(faultsOf({ ...how, slot: 'body', id: ECLIPSE_CHEST, instead: KARILS_BODY })).toEqual(['and is worth more in its set alone']);
      expect(faultsOf({ ...how, slot: 'body', id: KARILS_BODY, instead: 2503 })).toEqual([]);
      const cape = { ...how, label: 'Magic', slots: { weapon: ['Trident of the Swamp'] }, weapon: 12899, slot: 'cape', instead: ARDOUGNE_CLOAK };
      expect(faultsOf({ ...cape, id: SARADOMIN_CAPE })).toEqual(['and takes prayer away for accuracy alone']);
      expect(faultsOf({ ...cape, id: IMBUED_CAPE })).toEqual([]);
    }
    // An item of another style gives this one more than what it replaces, and where that gives it nothing, as much besides.
    expect(faultsOf({ ...melee, slot: 'feet', id: TREADS_MAX, instead: DRAGON_BOOTS })).toEqual([]);
    expect(faultsOf({ ...melee, slot: 'feet', id: TREADS_MAX, instead: ARANEA_BOOTS })).toEqual([]);
    expect(faultsOf({ slot: 'neck', id: FURY, instead: GLORY })).toEqual(['and is of another style']);
    expect(faultsOf({ ...melee, slot: 'body', id: ECLIPSE_CHEST, instead: KARILS_BODY })).toEqual(['and is of another style, with less of the defence or the prayer it is worn for']);
    expect(faultsOf({ ...melee, slot: 'feet', id: TREADS_MAX, instead: DEVOUT_BOOTS })).toEqual(['and is of another style, with less of the defence or the prayer it is worn for']);
    // Less strength or less attack of this one is too little of either, and to take nothing away is not to give.
    expect(faultsOf({ ...melee, slot: 'feet', id: TREADS, instead: PRIMORDIAL_BOOTS })).toEqual(['and is of another style']);
    expect(faultsOf({ ...melee, slot: 'head', id: BLUE_MOON_HELM, instead: FIGHTER_HAT })).toEqual(['and is of another style']);
    expect(faultsOf({ label: 'Magic', slots: { weapon: ['Trident of the Swamp'] }, weapon: TRIDENT_OF_THE_SWAMP, slot: 'head', id: HELM_OF_NEITIZNOT, instead: RUNE_FULL_HELM })).toEqual(['and is of another style']);
    // What a Slayer helmet does on a task is not in its bonuses.
    expect(faultsOf({ slot: 'head', id: SLAYER_HELMET_I, instead: MASORI_MASK_F })).toEqual([]);
    // A table for prayer holds a fill to it.
    const body = { ...fill, label: 'Melee (Prayer bonus)', slots: { weapon: ["Inquisitor's mace"] }, weapon: INQUISITORS_MACE, slot: 'body', id: OATHPLATE_CHEST, instead: BANDOS_BODY };
    expect(faultsOf(body)).toEqual(['and saves less prayer in a table for it']);
    expect(faultsOf({ ...body, label: 'Melee' })).toEqual([]);
  });

  it('checkBetter: what replaces it for its bonuses is worse in none of them, and the lists leave it open', () => {
    const counted = { shared: 0, aAbove: 0, bAbove: 0 };
    const wrongOf = ({ order = counted, known = 'Neitiznot faceguard', weapon = ABYSSAL_WHIP, said = {}, ...asked }) => {
      const ctx = contextFor(accountWith({ bank: [] }), { gearOrder: { compare: () => order, nameOf: () => known } });
      return lessInNothing(ctx, { slot: 'head', id: NEITIZNOT_FACEGUARD, instead: RUNE_FULL_HELM, cls: 'melee', weaponRow: index().equipmentFor(weapon), said: { metric: 'strength bonus', value: 6, than: 0, ...said }, ...asked });
    };
    expect(wrongOf({})).toEqual([]);
    expect(wrongOf({ order: { shared: 4, aAbove: 3, bAbove: 0 } })).toEqual([]);
    expect(wrongOf({ order: { shared: 5, aAbove: 3, bAbove: 0 } })).toEqual(['and 5 lists name both, 0 of them the second higher']);
    expect(wrongOf({ order: { shared: 2, aAbove: 1, bAbove: 1 } })).toEqual(['and 2 lists name both, 1 of them the second higher']);
    expect(wrongOf({ known: null })).toEqual(['and no list of the wiki names it']);
    for (const said of [{ metric: 'attack bonus' }, { value: 7 }, { than: 1 }]) expect(wrongOf({ said })).toEqual(['and the reason gives other bonuses']);
    // The mask has the magic, and keeps off less in four ways of five.
    const mask = { id: VIRTUS_MASK, cls: 'magic', weapon: TRIDENT_OF_THE_SWAMP, said: { metric: 'magic damage', value: 2, than: 0 } };
    expect(wrongOf(mask)).toEqual(['and has less stab defence', 'and has less slash defence', 'and has less crush defence', 'and has less ranged defence']);
    // The other way round everything is wrong that can be, the prayer among it.
    expect(wrongOf({ id: RUNE_FULL_HELM, instead: NEITIZNOT_FACEGUARD })).toEqual(expect.arrayContaining(['and has less strength bonus', 'and has less prayer bonus', 'and has less magic defence', 'and the reason gives other bonuses']));
  });

  it('checkBetter: the higher row it is counted for is in the list, is there for its bonuses, and the lists of the two do not disagree', () => {
    const [FIRE_CAPE, OTHER] = [6570, { shared: 11, aAbove: 3, bAbove: 7 }];
    // counts: what the lists say of the item beside each other, by its id.
    const wrongOf = ({ cape = ['Fire cape', 'Mythical cape', 'Imbued Saradomin cape'], place = { row: 3, tier: 1 }, counts = {}, said = {}, activity: id = 'boss:sarachnis', id: worn = INFERNAL_CAPE, instead = IMBUED_CAPE, slot = 'cape', slots = { weapon: ['Abyssal whip'], [slot]: cape } }) => {
      const order = { [FIRE_CAPE]: { shared: 140, aAbove: 128, bAbove: 12 }, [IMBUED_CAPE]: OTHER, ...counts };
      const ctx = contextFor(accountWith({ bank: [] }), { gearOrder: { compare: (_, a, b) => order[b] ?? { shared: 0, aAbove: 0, bAbove: 0 }, nameOf: () => null } });
      const activity = { ...syntheticTables([{ label: 'Melee', slots }]), id };
      return throughNone(ctx, callFor(activity, activity.variants[0]), { slot, id: worn, instead, place, said: { through: 'Fire cape', throughRow: 1, lists: 128, shared: 140, ...said } });
    };
    expect(wrongOf({})).toEqual([]);
    // On the list, above the pick: in a higher row, or before it in its own.
    expect(wrongOf({ said: { throughRow: 2 } })).toEqual(['and the list names no Fire cape above it']);
    expect(wrongOf({ cape: ['Mythical cape', 'Imbued Saradomin cape', 'Fire cape'], place: { row: 2, tier: 1 }, said: { throughRow: 3 } })).toEqual(['and the list names no Fire cape above it']);
    expect(wrongOf({ cape: ['Fire cape > Imbued Saradomin cape'], place: { row: 1, tier: 2 } })).toEqual([]);
    expect(wrongOf({ cape: ['Imbued Saradomin cape > Fire cape'], place: { row: 1, tier: 1 } })).toEqual(['and the list names no Fire cape above it']);
    // Counted right, and clear.
    expect(wrongOf({ said: { lists: 127 } })).toEqual(['and it stands above Fire cape in 128 of 140 lists, not in 127 of 140']);
    for (const [shared, aAbove, bAbove] of [[4, 4, 0], [20, 17, 3], [20, 10, 0]]) {
      expect(wrongOf({ counts: { [FIRE_CAPE]: { shared, aAbove, bAbove } }, said: { lists: aAbove, shared } })).toEqual([`and it stands above Fire cape in ${aAbove} of ${shared} lists alone`]);
    }
    // A helm against venom, and what is worn at the boss for its effect, are no measure; nor is what gives the style nothing.
    const feet = (name, id, more) => wrongOf({ slot: 'feet', cape: [name, 'Climbing boots'], id: PRIMORDIAL_BOOTS, instead: CLIMBING_BOOTS, place: { row: 2, tier: 1 }, counts: { [id]: { shared: 20, aAbove: 20, bAbove: 0 } }, said: { through: name, lists: 20, shared: 20 }, ...more });
    const helm = { slot: 'head', cape: ['Serpentine helm', 'Neitiznot faceguard'], id: TORVA_FULL_HELM, instead: NEITIZNOT_FACEGUARD, place: { row: 2, tier: 1 }, counts: { [SERPENTINE_HELM]: { shared: 20, aAbove: 20, bAbove: 0 } } };
    expect(wrongOf({ ...helm, said: { through: 'Serpentine helm', lists: 20, shared: 20 } })).toEqual(['and Serpentine helm is there for more than its bonuses']);
    expect(feet('Aranea boots', ARANEA_BOOTS)).toEqual(['and Aranea boots is there for more than its bonuses']);
    expect(feet('Aranea boots', ARANEA_BOOTS, { activity: 'boss:the-royal-titans' })).toEqual([]);
    expect(feet('Ranger boots', 2577)).toEqual(['and Ranger boots gives the style nothing']);
    // The lists of a pair of one style are asked, those of a god cape are not.
    const disagree = (aAbove, bAbove) => feet('Dragon boots', DRAGON_BOOTS, { counts: { [DRAGON_BOOTS]: { shared: 20, aAbove: 20, bAbove: 0 }, [CLIMBING_BOOTS]: { shared: 20, aAbove, bAbove } } });
    expect(disagree(8, 4)).toEqual([]);
    expect(disagree(7, 4)).toEqual(['and of the lists that name both 4 place the second higher, and 7 the first']);
  });

  it('checkBetter: what the monsters of the activity ask for stays, listed or not', () => {
    const shield = { ...fill, label: 'Melee', slots: { weapon: ['Abyssal whip'] }, weapon: ABYSSAL_WHIP, slot: 'shield', id: DRAGON_DEFENDER, instead: DRAGONFIRE_SHIELD, activity: { categories: ['Black Dragons'] } };
    expect(faultsOf({ ...shield, held: [DRAGONFIRE_SHIELD] })).toEqual(['which the monsters of the activity ask for']);
    expect(faultsOf({ ...shield, held: [DRAGONFIRE_SHIELD, SUPER_ANTIFIRE] })).toEqual([]);
    expect(faultsOf({ ...shield, held: [DRAGONFIRE_SHIELD], activity: { categories: ['Trolls'] } })).toEqual([]);
    // Wyrms ask for the boots in one dungeon alone, and nothing says that the task is done there.
    const boots = { ...shield, slot: 'feet', id: PRIMORDIAL_BOOTS, instead: BOOTS_OF_BRIMSTONE, held: [BOOTS_OF_BRIMSTONE] };
    expect(faultsOf({ ...boots, activity: { categories: ['Wyrms'] } })).toEqual([]);
    expect(faultsOf({ ...boots, activity: { categories: ['Drakes'] } })).toEqual(['which the monsters of the activity ask for']);
  });

  it('checkBetter: armour that is hardly of the style of its table stays', () => {
    const beast = { weapon: ['Abyssal whip'], body: ['Masori body (f)', 'Eclipse Moon chestplate', "Karil's leathertop"], legs: ['Masori chaps (f)', 'Eclipse Moon tassets', 'Bandos tassets'], neck: ['Amulet of torture', 'Amulet of fury'], ring: ['Berserker ring (i)'] };
    const body = { label: 'Melee', slots: beast, weapon: ABYSSAL_WHIP, slot: 'body', id: TORVA_BODY, instead: ECLIPSE_CHEST };
    expect(faultsOf(body)).toEqual(['in a table whose armour is for its defence, 0 of 3 of body and 1 of 3 of legs for the style']);
    // A fill is an estimate of the bank's own, and another slot is worn for the style.
    expect(faultsOf({ ...body, ...fill })).toEqual([]);
    expect(faultsOf({ ...body, slot: 'neck', id: TORTURE, instead: FURY })).toEqual([]);
    expect(faultsOf({ ...body, slots: { ...beast, legs: ['Masori chaps (f)', 'Bandos tassets'] } })).toEqual([]);
    expect(faultsOf({ ...body, slots: { ...beast, legs: ['Masori chaps (f)', 'Eclipse Moon tassets', "Karil's leatherskirt", 'Bandos tassets', 'Torva platelegs'] } })).toEqual([]);
    expect(faultsOf({ ...body, slots: { ...beast, body: ['Eclipse Moon chestplate', 'Bandos chestplate'] } })).toEqual([]);
  });

  it('checkBetter: what is worn at the boss for more than its bonuses stays there', () => {
    const boots = { label: 'Melee', slots: { weapon: ['Abyssal whip'] }, weapon: ABYSSAL_WHIP, slot: 'feet', id: PRIMORDIAL_BOOTS, instead: ARANEA_BOOTS };
    for (const how of [{}, fill]) {
      expect(faultsOf({ ...boots, ...how, activity: { id: 'boss:sarachnis' } })).toEqual(['which is worn there for more than its bonuses']);
      expect(faultsOf({ ...boots, ...how, activity: { id: 'boss:the-royal-titans' } })).toEqual([]);
    }
  });

  it('checkBetter: a piece of a set that would be worn whole stays', () => {
    const wrong = ['which is a piece of a set that would be worn whole'];
    const body = { label: 'Melee', slots: { weapon: ['Abyssal whip'] }, slot: 'body', instead: BLOOD_CHEST, id: OATHPLATE_CHEST };
    const moon = { head: BLOOD_HELM, legs: BLOOD_LEGS };
    for (const place of [{ row: 2, tier: 1 }, null]) {
      expect(faultsOf({ ...body, place, weapon: DUAL_MACUAHUITL, before: moon })).toEqual(wrong);
      expect(faultsOf({ ...body, place, weapon: DUAL_MACUAHUITL, before: { ...moon, head: TORVA_FULL_HELM } })).toEqual([]);
      expect(faultsOf({ ...body, place, weapon: ABYSSAL_WHIP, before: moon })).toEqual([]);
    }
    // The weapon of the obsidian armour is no piece of it, and is asked for all the same.
    const obsidian = { ...body, instead: OBSIDIAN_BODY, id: FIGHTER_TORSO, before: { head: OBSIDIAN_HELM, legs: OBSIDIAN_LEGS } };
    expect(faultsOf({ ...obsidian, weapon: TOKTZ_XIL_AK })).toEqual(wrong);
    expect(faultsOf({ ...obsidian, weapon: ABYSSAL_WHIP })).toEqual([]);
  });
});
