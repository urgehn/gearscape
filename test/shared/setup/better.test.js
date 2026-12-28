// The rule that what the bank holds replaces an item the wiki's list names further down, where the
// wiki's other lists clearly place the held item higher (src/shared/setup/better.js). The order is
// counted over lists written by hand; the items are those of the slices, the banks invented.
import { describe, expect, it } from 'vitest';
import { listIdsOfName } from '../../../src/shared/items/wikiIndex.js';
import { CLEAR, MOSTLY, asksOrder, betterHeld, buildGearOrder, isOfWholeSet, listNameOf, mayGiveWay, placedAbove } from '../../../src/shared/setup/better.js';
import { buildSetup, checkSetup, otherInventories, summariseVariants } from '../../../src/shared/setup/buildSetup.js';
import { coverageOf } from '../../../src/shared/setup/coverage.js';
import { checkInventory } from '../../../src/shared/setup/inventory.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { createRoleBook } from '../../../src/shared/setup/switches.js';
import { takeOver } from '../../../src/shared/setup/takeover.js';
import { accountWith, callFor, contextFor, groups, index, slayerEntry, syntheticTables } from './data.js';

const ABYSSAL_WHIP = 4151;
const TOXIC_BLOWPIPE = 12926;
const ANGUISH = 19547;
const TORTURE = 19553;
const FURY = 6585;
const GLORY = 1712;
const RUPTURE = 33639;
const CLIMBING_BOOTS = 3105;
const DRAGON_BOOTS = 11840;
const PRIMORDIAL_BOOTS = 13239;
const PEGASIAN_BOOTS = 13237;
const ETERNAL_BOOTS = 13235;
const RANGER_BOOTS = 2577;
const GUARDIAN_BOOTS = 21733;
const BOOTS_OF_BRIMSTONE = 22951;
const HELM_OF_NEITIZNOT = 10828;
const GHRAZI_RAPIER = 22324;
const DRAGON_CHAINBODY = 3140;
const [TREADS, TREADS_PR, TREADS_MAX] = [31088, 31091, 31097];
const BARROWS_GLOVES = 7462;
const ZAMORAK_BRACERS = 10368;
const FEROCIOUS_GLOVES = 22981;
const DRAGONFIRE_SHIELD = 11283;
const DRAGON_DEFENDER = 12954;
const DRAGON_DEFENDER_T = 19722;
const TRIDENT_OF_THE_SWAMP = 12899;
const MALEDICTION_WARD = 11924;
const TOME_OF_FIRE = 20714;
const ELEMENTAL_AMULET = 34428;
const DRAGONBONE_NECKLACE = 22111;
const BONECRUSHER_NECKLACE = 22986;
const ARMADYL_HELMET = 11826;
const SLAYER_HELMET_I = 11865;
const ARANEA_BOOTS = 29806;
const SUPER_ANTIFIRE = 21978;
const JUSTICIAR = [22326, 22327, 22328];
const OATHPLATE_CHEST = 30753;
const OBSIDIAN = [21298, 21301, 21304];
const OATHPLATE_HELM = 30750;
const TOKTZ_XIL_AK = 6523;
const FIGHTER_TORSO = 10551;
const BLOOD_MOON = [29028, 29022, 29025];
const DUAL_MACUAHUITL = 28997;
const ZOMBIE_HELMET = 30321;
const TORVA_FULL_HELM = 26382;
const MASORI_MASK_F = 27235;
const ECLIPSE_ATLATL = 29000;
const ECLIPSE_CHESTPLATE = 29004;
const ARMADYL_CHESTPLATE = 11828;
const TORVA_PLATEBODY = 26384;
const TORVA_PLATELEGS = 26386;
const ECLIPSE_TASSETS = 29007;
const KARILS_LEATHERSKIRT = 4738;
const KARILS_LEATHERTOP = 4736;
const BLACK_DHIDE_BODY = 2503;
const SARADOMIN_DHIDE_BODY = 10386;
const MASORI_BODY = 27229;
const RUNE_FULL_HELM = 1163;
const ANCIENT_FULL_HELM = 12466;
const DEVOUT_BOOTS = 22954;
const AMULET_OF_STRENGTH = 1725;
const IRON_FULL_HELM = 1153;
const DWARVEN_HELMET = 11200;
const MYSTIC_HAT = 4089;
const ANCESTRAL_HAT = 21018;
const OBSIDIAN_HELMET = 21298;
const VIRTUS_MASK = 26241;
const NEITIZNOT_FACEGUARD = 24271;
const MONKS_ROBE_TOP = 544;
const BLACK_DHIDE_VAMBRACES = 2491;
const INQUISITORS_HAUBERK = 24420;
const INQUISITORS_MACE = 24417;
const BANDOS_CHESTPLATE = 11832;
const SARADOMIN_CAPE = 2412;
const IMBUED_SARADOMIN_CAPE = 21791;
const BLACK_SALAMANDER = 10148;
const FIRE_CAPE = 6570;
const ARDOUGNE_CLOAK_4 = 13124;
const INFERNAL_MAX_CAPE = 21285;
const INFERNAL_CAPE = 21295;
const IMBUED_ZAMORAK_MAX_CAPE = 21780;
const ACCUMULATOR_MAX_CAPE = 13337;
const ASSEMBLER_MAX_CAPE = 21898;
const AVAS_ASSEMBLER = 22109;
const DIZANAS_MAX_CAPE = 28902;
const MYTHICAL_MAX_CAPE = 24855;

const cell = (name) => `[[File:${name}.png|link=${name}]] [[${name}]]`;
// n lists of one slot with these names, the best first; names in an array stand side by side.
const lists = (n, slot, ...names) => Array.from({ length: n }, () => ({ slots: { [slot]: names.map((name) => [name].flat().map(cell).join(' / ')) } }));
const ordered = (tables) => buildGearOrder(tables, (name) => index().equipmentIdsOfName(name));
const ORDER = ordered([
  ...lists(66, 'neck', 'Necklace of anguish', 'Amulet of fury'),
  ...lists(2, 'neck', 'Amulet of fury', 'Necklace of anguish'),
  ...lists(40, 'neck', 'Amulet of torture', 'Amulet of fury'),
  ...lists(8, 'neck', 'Necklace of rupture', 'Necklace of anguish', 'Amulet of fury'),
  ...lists(21, 'feet', 'Primordial boots', 'Dragon boots', 'Climbing boots'),
  ...lists(20, 'hands', 'Ferocious gloves', 'Barrows gloves'),
  ...lists(34, 'shield', 'Dragon defender', 'Dragonfire shield'),
  ...lists(10, 'shield', 'Dragonfire shield', 'Dragon defender'),
]);

const holding = (...ids) => accountWith({ bank: ids.map((id) => ({ id, qty: 1 })) });
// One table of a page, with a bank. style: the style of the table, where it says more than its label.
// → { ctx, call, selection, slot(name) }
function worn(slots, held, { label = 'Ranged', style = null, order = ORDER, activity: changes = {}, call: more = {} } = {}) {
  const made = syntheticTables([{ label, slots }]);
  const activity = { ...made, ...changes };
  const ctx = contextFor(holding(...held), { gearOrder: order });
  const call = { ...callFor(activity, { ...activity.variants[0], style }), ...more };
  const selection = selectSlots(ctx, call);
  return { ctx, call, selection, slot: (name) => selection.slots[name] };
}
const RANGED = { weapon: ['Toxic blowpipe'], neck: ['Necklace of rupture', 'Amulet of fury', 'Amulet of glory'] };
const MELEE = { weapon: ['Abyssal whip'], feet: ['Avernic treads (max)', 'Dragon boots', 'Climbing boots'], hands: ['Barrows gloves'] };

describe('better: what the bank holds above a lower row', () => {
  it('better: a held item the list does not name replaces a listed one the wiki clearly places below it', () => {
    const { slot, ctx, call } = worn(RANGED, [TOXIC_BLOWPIPE, ANGUISH, FURY]);
    expect(slot('neck').pick).toMatchObject({ name: 'Necklace of anguish', ownedId: ANGUISH, wikiRow: null, above: { ownedId: FURY, name: 'Amulet of fury', row: 2, tier: 1, rows: 3 } });
    expect(slot('neck').reason).toEqual(reason('WIKI_ABOVE', { other: 'Amulet of fury', row: 2, of: 3, lists: 74, shared: 76 }));
    // What the list names higher and the bank lacks is still said.
    expect(slot('neck').skipped.map((skip) => skip.ref.wikiName)).toEqual(['Necklace of rupture']);
    // The whole setup is sound, and its check counts the order again.
    const result = buildSetup(ctx, call, 'bank');
    expect(result.slots.neck.pick.ownedId).toBe(ANGUISH);
    expect(checkSetup(result, ctx, call)).toEqual([]);
  });

  it('better: what the list names is worn as it says: a higher row held, or nothing better held', () => {
    expect(worn(RANGED, [TOXIC_BLOWPIPE, ANGUISH, FURY, RUPTURE]).slot('neck').pick).toMatchObject({ ownedId: RUPTURE, wikiRow: 1 });
    expect(worn(RANGED, [TOXIC_BLOWPIPE, FURY]).slot('neck').pick).toMatchObject({ ownedId: FURY, wikiRow: 2 });
    // Without an order nothing gives way.
    expect(worn(RANGED, [TOXIC_BLOWPIPE, ANGUISH, FURY], { order: null }).slot('neck').pick.ownedId).toBe(FURY);
  });

  it('better: an item of another style is no better', () => {
    // The amulet of torture stands above the fury too, in the lists of melee.
    expect(placedAbove(ORDER, 'neck', TORTURE, FURY)).toEqual({ lists: 40, shared: 40 });
    expect(worn(RANGED, [TOXIC_BLOWPIPE, TORTURE, FURY]).slot('neck').pick.ownedId).toBe(FURY);
    // Nor is one of another style that gives this one no more: a fury has the ranged attack of a glory.
    const order = ordered(lists(20, 'neck', 'Amulet of fury', 'Amulet of glory'));
    const glory = { ...RANGED, neck: ['Necklace of rupture', 'Amulet of glory'] };
    expect(worn(glory, [TOXIC_BLOWPIPE, FURY, GLORY], { order }).slot('neck').pick.ownedId).toBe(GLORY);
    expect(worn({ ...glory, weapon: ['Abyssal whip'] }, [ABYSSAL_WHIP, FURY, GLORY], { label: 'Melee', order }).slot('neck').pick.ownedId).toBe(FURY);
  });

  it('better: an item worn for two styles is judged by what it gives this one', () => {
    // The Avernic treads (max) have more magic than anything else, and more strength than Dragon boots.
    const order = ordered([...lists(20, 'feet', 'Avernic treads (max)', 'Ranger boots', 'Dragon boots'), ...lists(20, 'feet', 'Ranger boots', 'Dragon boots')]);
    const table = { ...MELEE, feet: ['Guardian boots', 'Dragon boots'] };
    const { ctx, call, slot } = worn(table, [ABYSSAL_WHIP, DRAGON_BOOTS, TREADS_MAX, RANGER_BOOTS], { label: 'Melee', order });
    expect(slot('feet').pick).toMatchObject({ ownedId: TREADS_MAX, above: { ownedId: DRAGON_BOOTS } });
    expect(checkSetup(buildSetup(ctx, call, 'bank'), ctx, call)).toEqual([]);
    // What the list names for its defence stays: neither chestplate is of melee, and the Eclipse Moon's has 3 strength.
    const chests = ordered(lists(20, 'body', 'Eclipse moon chestplate', "Karil's leathertop"));
    expect(worn({ ...MELEE, body: ['Torva platebody', "Karil's leathertop"] }, [ABYSSAL_WHIP, KARILS_LEATHERTOP, ECLIPSE_CHESTPLATE], { label: 'Melee', order: chests }).slot('body').pick.ownedId).toBe(KARILS_LEATHERTOP);
    // Aranea boots are no boots of melee either, and are there for their strength: 1 prayer does not hold them.
    const boots = ordered(lists(20, 'feet', 'Avernic treads (max)', 'Aranea boots'));
    expect(worn({ ...MELEE, feet: ['Guardian boots', 'Aranea boots'] }, [ABYSSAL_WHIP, ARANEA_BOOTS, TREADS_MAX], { label: 'Melee', order: boots }).slot('feet').pick.ownedId).toBe(TREADS_MAX);
    // Ranger boots give melee nothing.
    expect(worn(table, [ABYSSAL_WHIP, DRAGON_BOOTS, RANGER_BOOTS], { label: 'Melee', order }).slot('feet').pick.ownedId).toBe(DRAGON_BOOTS);
    // The helm of Neitiznot takes no magic away, which is not the same as giving some.
    const helms = ordered(lists(20, 'head', 'Helm of Neitiznot', 'Rune full helm'));
    expect(worn({ weapon: ['Trident of the Swamp'], head: ['Virtus mask', 'Rune full helm'] }, [TRIDENT_OF_THE_SWAMP, RUNE_FULL_HELM, HELM_OF_NEITIZNOT], { label: 'Magic', order: helms }).slot('head').pick.ownedId).toBe(RUNE_FULL_HELM);
    // The plain treads have more attack than the Primordial boots, and less strength.
    const plain = ordered(lists(20, 'feet', 'Avernic treads', 'Primordial boots'));
    expect(worn({ ...MELEE, feet: ['Guardian boots', 'Primordial boots'] }, [ABYSSAL_WHIP, PRIMORDIAL_BOOTS, TREADS], { label: 'Melee', order: plain }).slot('feet').pick.ownedId).toBe(PRIMORDIAL_BOOTS);
    // Devout boots are worn for their 5 prayer, of which the treads have none.
    const devout = ordered(lists(20, 'feet', 'Avernic treads (max)', 'Devout boots'));
    expect(worn({ ...MELEE, feet: ['Guardian boots', 'Devout boots'] }, [ABYSSAL_WHIP, DEVOUT_BOOTS, TREADS_MAX], { label: 'Melee', order: devout }).slot('feet').pick.ownedId).toBe(DEVOUT_BOOTS);
    // Barrows gloves are gloves of melee, and have 1 ranged attack more than the vambraces.
    const gloves = ordered(lists(20, 'hands', 'Barrows gloves', "Black d'hide vambraces"));
    const ranged = { ...RANGED, hands: ['Zaryte vambraces', "Black d'hide vambraces"] };
    expect(worn(ranged, [TOXIC_BLOWPIPE, BLACK_DHIDE_VAMBRACES, BARROWS_GLOVES], { order: gloves }).slot('hands').pick.ownedId).toBe(BARROWS_GLOVES);
  });

  it('better: the treads count as the boots that are in them', () => {
    const feet = (name, held, label = 'Melee') => worn({ feet: [name] }, held, { label }).slot('feet');
    expect(feet('Primordial boots', [TREADS_PR]).pick).toMatchObject({ ownedId: TREADS_PR, wikiRow: 1 });
    for (const name of ['Primordial boots', 'Pegasian boots', 'Eternal boots']) expect(feet(name, [TREADS_MAX]).pick).toMatchObject({ ownedId: TREADS_MAX, wikiRow: 1 });
    // Every form of them has the bonuses of the other two, and only the crystal brings those of the Primordial boots.
    for (const name of ['Pegasian boots', 'Eternal boots']) expect(feet(name, [TREADS]).pick).toMatchObject({ ownedId: TREADS, wikiRow: 1 });
    expect(feet('Primordial boots', [TREADS]).pick.wikiRow).toBe(null);
    // The boots themselves come first where both are held.
    expect(feet('Primordial boots', [PRIMORDIAL_BOOTS, TREADS_PR]).pick.ownedId).toBe(PRIMORDIAL_BOOTS);
    expect(feet('Pegasian boots', [PEGASIAN_BOOTS, TREADS_MAX], 'Ranged').pick.ownedId).toBe(PEGASIAN_BOOTS);
    expect(feet('Eternal boots', [ETERNAL_BOOTS, TREADS_MAX], 'Magic').pick.ownedId).toBe(ETERNAL_BOOTS);
  });

  it('better: the best of several, and only where the wiki is clear', () => {
    expect(worn(MELEE, [ABYSSAL_WHIP, CLIMBING_BOOTS, PRIMORDIAL_BOOTS], { label: 'Melee' }).slot('feet').pick.ownedId).toBe(PRIMORDIAL_BOOTS);
    const unlisted = { ...MELEE, feet: ['Avernic treads (max)', 'Climbing boots'] };
    expect(worn(unlisted, [ABYSSAL_WHIP, CLIMBING_BOOTS, DRAGON_BOOTS, PRIMORDIAL_BOOTS], { label: 'Melee' }).slot('feet').pick.ownedId).toBe(PRIMORDIAL_BOOTS);
    // Four lists are too few, and eight of ten are not clear.
    const few = ordered(lists(4, 'neck', 'Necklace of anguish', 'Amulet of fury'));
    const split = ordered([...lists(8, 'neck', 'Necklace of anguish', 'Amulet of fury'), ...lists(2, 'neck', 'Amulet of fury', 'Necklace of anguish')]);
    for (const order of [few, split]) expect(worn(RANGED, [TOXIC_BLOWPIPE, ANGUISH, FURY], { order }).slot('neck').pick.ownedId).toBe(FURY);
  });

  it('better: where too few lists name the two, an item that is worse in nothing is worn for its bonuses', () => {
    const named = lists(9, 'feet', 'Eternal boots', 'Pegasian boots', 'Ranger boots');
    const table = { weapon: ['Trident of the Swamp'], neck: ['Occult necklace'], feet: ['Mystic boots', 'Climbing boots'] };
    const feet = (tables, held = [CLIMBING_BOOTS, ETERNAL_BOOTS], slots = table) => {
      const { ctx, call, slot } = worn(slots, [TRIDENT_OF_THE_SWAMP, ...held], { label: 'Magic', order: ordered(tables.flat()) });
      const result = buildSetup(ctx, call, 'bank');
      expect(checkSetup(result, ctx, call)).toEqual([]);
      expect(result.slots.feet.reason).toEqual(slot('feet').reason);
      return slot('feet');
    };
    const eternal = feet(named);
    expect(eternal.pick).toMatchObject({ ownedId: ETERNAL_BOOTS, wikiRow: null, above: { ownedId: CLIMBING_BOOTS, row: 2 } });
    expect(eternal.reason).toEqual(reason('HELD_BETTER', { other: 'Climbing boots', row: 2, of: 2, metric: 'magic damage', value: 1, than: 0 }));
    // Four lists that agree are too few to speak of, and change nothing; five speak for themselves.
    const above = (n) => lists(n, 'feet', 'Eternal boots', 'Climbing boots');
    const beside = (n) => lists(n, 'feet', ['Eternal boots', 'Climbing boots']);
    expect(feet([named, above(4)]).reason.code).toBe('HELD_BETTER');
    expect(feet([named, above(5)]).reason.code).toBe('WIKI_ABOVE');
    // One list that says otherwise, or five that name the two side by side, do settle it.
    expect(feet([named, above(2), lists(1, 'feet', 'Climbing boots', 'Eternal boots')]).pick.ownedId).toBe(CLIMBING_BOOTS);
    expect(feet([named, beside(5)]).pick.ownedId).toBe(CLIMBING_BOOTS);
    // What no list names is left alone.
    expect(feet([lists(9, 'feet', 'Pegasian boots', 'Ranger boots')]).pick.ownedId).toBe(CLIMBING_BOOTS);
    // The wiki's first choice stands here as well.
    expect(feet(named, undefined, { ...table, feet: ['Climbing boots'] }).pick.ownedId).toBe(CLIMBING_BOOTS);
  });

  it('better: what stands above a higher row of the list stands above what the list places below that row', () => {
    const table = { ...MELEE, cape: ['Fire cape', 'Imbued god cape'] };
    const order = (...more) => buildGearOrder([...lists(20, 'cape', 'Infernal cape', 'Fire cape'), ...lists(1, 'cape', 'Imbued god cape'), ...more], (name, slot) => listIdsOfName(index(), groups(), name, slot));
    const held = [ABYSSAL_WHIP, INFERNAL_CAPE, IMBUED_SARADOMIN_CAPE];
    const through = { through: 'Fire cape', throughRow: 1 };
    const cape = (tables, changes = {}, slots = table) => {
      const { ctx, call } = worn(slots, held, { label: 'Melee', order: order(...tables), ...changes });
      const result = buildSetup(ctx, call, 'bank');
      expect(checkSetup(result, ctx, call)).toEqual([]);
      return result.slots.cape;
    };
    // The lists for magic place the god cape higher, and are no lists for melee: it gives melee nothing.
    for (const magic of [[], lists(7, 'cape', 'Imbued god cape', 'Infernal cape')]) {
      expect(cape(magic).pick).toMatchObject({ ownedId: INFERNAL_CAPE, above: { ownedId: IMBUED_SARADOMIN_CAPE, row: 2 } });
      expect(cape(magic).reason).toEqual(reason('WIKI_ABOVE', { other: 'Imbued god cape', row: 2, of: 2, lists: 20, shared: 20, ...through }));
    }
    // What the list names beside it or below it says nothing of it.
    expect(cape([], {}, { ...MELEE, cape: ['Mythical cape', 'Imbued god cape', 'Fire cape'] }).pick.ownedId).toBe(IMBUED_SARADOMIN_CAPE);
    expect(cape([], {}, { ...MELEE, cape: ['Mythical cape', 'Imbued god cape / Fire cape'] }).pick.ownedId).toBe(IMBUED_SARADOMIN_CAPE);
    expect(cape([], {}, { ...MELEE, cape: ['Fire cape > Imbued god cape'] }).reason).toEqual(reason('WIKI_ABOVE', { other: 'Imbued god cape', row: 1, of: 1, lists: 20, shared: 20, ...through }));
    // The higher item may be of another style by its own bonuses where it gives this one something, and the
    // lists speak before the bonuses do: the Primordial boots are better than Climbing boots in all.
    const boots = worn({ ...MELEE, feet: ['Aranea boots', 'Climbing boots'] }, [ABYSSAL_WHIP, CLIMBING_BOOTS, PRIMORDIAL_BOOTS], { label: 'Melee', order: order(...lists(20, 'feet', 'Primordial boots', 'Aranea boots')) }).slot('feet');
    expect(boots.reason).toEqual(reason('WIKI_ABOVE', { other: 'Climbing boots', row: 2, of: 2, lists: 20, shared: 20, through: 'Aranea boots', throughRow: 1 }));
    // It is called by the name the lists have for it.
    const magic = worn({ weapon: ['Trident of the Swamp'], cape: ['God cape', 'Fire cape'] }, [TRIDENT_OF_THE_SWAMP, FIRE_CAPE, IMBUED_SARADOMIN_CAPE], { label: 'Magic', order: order(...lists(20, 'cape', 'Imbued god cape', 'God cape')) }).slot('cape');
    expect(magic.reason.params).toMatchObject({ other: 'Fire cape', through: 'God cape', throughRow: 1 });
    // The order must be as clear as for the item itself.
    expect(cape(lists(3, 'cape', 'Fire cape', 'Infernal cape')).pick.ownedId).toBe(IMBUED_SARADOMIN_CAPE);
  });

  it('better: a higher row speaks only where it is there for its bonuses, and the lists of the two do not disagree', () => {
    const order = (...more) => ordered([
      ...lists(20, 'feet', 'Primordial boots', 'Dragon boots'), ...lists(20, 'feet', 'Primordial boots', 'Boots of brimstone'),
      ...lists(20, 'body', 'Oathplate chest', 'Bandos chestplate'), ...lists(20, 'body', 'Bandos chestplate', "Karil's leathertop"), ...more.flat(),
    ]);
    const feet = (list, ...more) => worn({ ...MELEE, feet: list }, [ABYSSAL_WHIP, GUARDIAN_BOOTS, PRIMORDIAL_BOOTS], { label: 'Melee', order: order(...more) }).slot('feet').pick.ownedId;
    const primordial = (n) => lists(n, 'feet', 'Primordial boots', 'Guardian boots');
    const guardian = (n) => lists(n, 'feet', 'Guardian boots', 'Primordial boots');
    const boots = ['Avernic treads (max)', 'Dragon boots', 'Guardian boots'];
    expect(feet(boots)).toBe(PRIMORDIAL_BOOTS);
    // Twice as many lists for it as against it are enough beside the higher row, and fewer are not.
    expect(feet(boots, primordial(8), guardian(4))).toBe(PRIMORDIAL_BOOTS);
    expect(feet(boots, primordial(7), guardian(4))).toBe(GUARDIAN_BOOTS);
    // Boots that keep off a lava floor stand in the list for that.
    expect(feet(['Boots of brimstone', 'Guardian boots'])).toBe(GUARDIAN_BOOTS);
    // So does a helm against venom, though it has 5 strength; a Mystic hat is there for its magic.
    const head = (label, weapon, list, ...held) => worn({ weapon: [weapon], head: list }, held, { label, order: ordered([...lists(20, 'head', 'Torva full helm', 'Serpentine helm'), ...lists(20, 'head', 'Virtus mask', 'Mystic hat')]) }).slot('head').pick.ownedId;
    expect(head('Melee', 'Abyssal whip', ['Serpentine helm', 'Neitiznot faceguard'], ABYSSAL_WHIP, NEITIZNOT_FACEGUARD, TORVA_FULL_HELM)).toBe(NEITIZNOT_FACEGUARD);
    expect(head('Magic', 'Trident of the Swamp', ['Mystic hat', 'Rune full helm'], TRIDENT_OF_THE_SWAMP, RUNE_FULL_HELM, VIRTUS_MASK)).toBe(VIRTUS_MASK);

    // Bandos armour leaves its wearer alone at General Graardor, and is no measure there.
    const bodySlot = (key, list, held) => worn({ ...MELEE, body: list }, [ABYSSAL_WHIP, ...held], { label: 'Melee', order: order(), activity: { id: `boss:${key}` } }).slot('body');
    const body = (...asked) => bodySlot(...asked).pick.ownedId;
    const chests = ['Bandos chestplate', 'Dragon chainbody'];
    expect(body('kalphite-queen', chests, [OATHPLATE_CHEST, DRAGON_CHAINBODY])).toBe(OATHPLATE_CHEST);
    expect(bodySlot('kalphite-queen', chests, [OATHPLATE_CHEST, DRAGON_CHAINBODY]).reason.code).toBe('WIKI_ABOVE');
    // The Oathplate chest is worn there all the same: it is of Zamorak, whose followers are there too (aggression.js).
    expect(bodySlot('general-graardor', chests, [OATHPLATE_CHEST, DRAGON_CHAINBODY])).toMatchObject({ pick: { ownedId: OATHPLATE_CHEST }, reason: { code: 'REQUIRED' } });
    // Nor is armour of another style: it gives melee nothing, and is there for its magic defence.
    expect(body('kalphite-queen', ["Karil's leathertop", 'Dragon chainbody'], [BANDOS_CHESTPLATE, DRAGON_CHAINBODY])).toBe(DRAGON_CHAINBODY);
  });

  it('better: an item that is worse in one bonus is not better in all', () => {
    const order = ordered([...lists(9, 'head', 'Virtus mask', 'Torva full helm', 'Neitiznot faceguard', 'Oathplate helm'), ...lists(9, 'body', 'Oathplate chest', 'Bandos chestplate')]);
    const pick = (slots, held, slot, label) => worn(slots, held, { label, order }).slot(slot);
    // The Virtus mask has the magic, and a Rune full helm keeps off more.
    const magic = { weapon: ['Trident of the Swamp'], neck: ['Occult necklace'], head: ["Ahrim's hood", 'Rune full helm'] };
    expect(pick(magic, [TRIDENT_OF_THE_SWAMP, RUNE_FULL_HELM, VIRTUS_MASK], 'head', 'Magic').pick.ownedId).toBe(RUNE_FULL_HELM);
    // The faceguard keeps off more than the helm in every way, and is stronger.
    const melee = { ...MELEE, head: ['Torva full helm', 'Rune full helm'] };
    expect(pick(melee, [ABYSSAL_WHIP, RUNE_FULL_HELM, NEITIZNOT_FACEGUARD], 'head', 'Melee').reason).toMatchObject({ code: 'HELD_BETTER', params: { metric: 'strength bonus', value: 6, than: 0 } });
    // Less prayer is worse as well.
    const robe = { ...MELEE, body: ['Torva platebody', "Monk's robe top"] };
    expect(pick(robe, [ABYSSAL_WHIP, MONKS_ROBE_TOP, BANDOS_CHESTPLATE], 'body', 'Melee').pick.ownedId).toBe(MONKS_ROBE_TOP);
    const helm = [ABYSSAL_WHIP, ANCIENT_FULL_HELM, OATHPLATE_HELM];
    expect(pick({ ...MELEE, head: ['Torva full helm', 'Ancient full helm'] }, helm, 'head', 'Melee').pick.ownedId).toBe(ANCIENT_FULL_HELM);
    expect(pick({ ...MELEE, head: ['Torva full helm', 'Rune full helm'] }, [ABYSSAL_WHIP, RUNE_FULL_HELM, OATHPLATE_HELM], 'head', 'Melee').pick.ownedId).toBe(OATHPLATE_HELM);
    // So is less strength, whatever the attack: 6 of the glory to the 10 of the Amulet of strength.
    const necks = { ...MELEE, neck: ['Amulet of torture', 'Amulet of strength'] };
    const glory = ordered(lists(9, 'neck', 'Amulet of torture', 'Amulet of glory'));
    expect(worn(necks, [ABYSSAL_WHIP, AMULET_OF_STRENGTH, GLORY], { label: 'Melee', order: glory }).slot('neck').pick.ownedId).toBe(AMULET_OF_STRENGTH);
    // A Dwarven helmet has 6 crush and no strength: it is better than an Iron full helm with what crushes alone.
    const dwarven = (weapon, id) => worn({ ...MELEE, weapon: [weapon], head: ['Torva full helm', 'Iron full helm'] }, [id, IRON_FULL_HELM, DWARVEN_HELMET], { label: 'Melee', order: ordered(lists(9, 'head', 'Torva full helm', 'Dwarven helmet')) }).slot('head').pick.ownedId;
    expect(dwarven('Abyssal whip', ABYSSAL_WHIP)).toBe(IRON_FULL_HELM);
    expect(dwarven("Inquisitor's mace", INQUISITORS_MACE)).toBe(DWARVEN_HELMET);
  });

  it('better: a list that names two side by side speaks for neither', () => {
    const above = (n) => lists(n, 'neck', 'Necklace of anguish', 'Amulet of fury');
    const below = (n) => lists(n, 'neck', 'Amulet of fury', 'Necklace of anguish');
    const beside = (n) => lists(n, 'neck', ['Necklace of anguish', 'Amulet of fury']);
    const neck = (...tables) => {
      const { ctx, call, slot } = worn(RANGED, [TOXIC_BLOWPIPE, ANGUISH, FURY], { order: ordered(tables.flat()) });
      // checkSetup holds the pick to the same.
      expect(checkSetup(buildSetup(ctx, call, 'bank'), ctx, call)).toEqual([]);
      return slot('neck').pick.ownedId;
    };
    expect(neck(above(50), below(1), beside(14))).toBe(ANGUISH);
    expect(neck(above(5), beside(4))).toBe(ANGUISH);
    // More than half of them must place it higher, and five of them must place the two at all.
    expect(neck(above(5), beside(5))).toBe(FURY);
    expect(neck(above(4), beside(2))).toBe(FURY);
    expect(neck(above(9), below(1), beside(2))).toBe(ANGUISH);
    expect(neck(above(17), below(2), beside(2))).toBe(FURY);
    // What checkSetup says of an order that is not as clear.
    const { ctx, call } = worn(RANGED, [TOXIC_BLOWPIPE, ANGUISH, FURY], { order: ordered(above(9)) });
    const result = buildSetup(ctx, call, 'bank');
    for (const [tables, lists, shared] of [[[above(5), beside(5)], 5, 10], [[above(4)], 4, 4], [[above(17), below(2)], 17, 19]]) {
      Object.assign(result.slots.neck.reason.params, { lists, shared });
      expect(checkSetup(result, { ...ctx, gearOrder: ordered(tables.flat()) }, call)).toEqual([`neck: Necklace of anguish is worn for Amulet of fury, which the wiki places below it in ${lists} of ${shared} lists alone`]);
    }
  });

  it('better: of several the one the wiki places above the others, and where it places none, the best by its bonuses', () => {
    const table = { ...MELEE, feet: ['Avernic treads (max)', 'Climbing boots'] };
    const held = [ABYSSAL_WHIP, CLIMBING_BOOTS, DRAGON_BOOTS, PRIMORDIAL_BOOTS];
    const feet = (...more) => worn(table, held, { label: 'Melee', order: ordered([...lists(20, 'feet', 'Primordial boots', 'Climbing boots'), ...lists(20, 'feet', 'Dragon boots', 'Climbing boots'), ...more]) }).slot('feet').pick.ownedId;
    // The primordial boots have the higher bonuses, and the higher id.
    expect(feet()).toBe(PRIMORDIAL_BOOTS);
    expect(feet(...lists(20, 'feet', 'Dragon boots', 'Primordial boots'))).toBe(DRAGON_BOOTS);
    // What is not as clear as the rule asks decides nothing between them either.
    expect(feet(...lists(4, 'feet', 'Dragon boots', 'Primordial boots'))).toBe(PRIMORDIAL_BOOTS);
    // By the bonuses of the style: the Virtus mask keeps off more than the Ancestral hat, and has less magic.
    const hats = ordered([...lists(20, 'head', 'Virtus mask', 'Mystic hat'), ...lists(20, 'head', 'Ancestral hat', 'Mystic hat')]);
    expect(worn({ weapon: ['Trident of the Swamp'], head: ["Ahrim's hood", 'Mystic hat'] }, [TRIDENT_OF_THE_SWAMP, MYSTIC_HAT, VIRTUS_MASK, ANCESTRAL_HAT], { label: 'Magic', order: hats }).slot('head').pick.ownedId).toBe(ANCESTRAL_HAT);
  });

  it("better: the wiki's first choice stands, but in a table for modest gear", () => {
    const held = [ABYSSAL_WHIP, BARROWS_GLOVES, FEROCIOUS_GLOVES];
    expect(worn(MELEE, held, { label: 'Melee' }).slot('hands').reason).toEqual(reason('WIKI_TOP'));
    for (const label of ['Melee (Budget)', 'Melee (Low level)']) {
      expect(worn(MELEE, held, { label }).slot('hands').reason, label).toEqual(reason('WIKI_ABOVE', { other: 'Barrows gloves', row: 1, of: 1, lists: 20, shared: 20 }));
    }
  });

  it('better: a table for modest gear that also saves prayer is open like any other for modest gear', () => {
    const held = [ABYSSAL_WHIP, BARROWS_GLOVES, FEROCIOUS_GLOVES];
    const hands = (label, style = null) => worn(MELEE, held, { label, style }).slot('hands').pick.ownedId;
    // The Giant Mole's "Melee (Budget)" has the style "Melee & Prayer Budget".
    expect(hands('Melee (Budget)', 'Melee & Prayer Budget')).toBe(FEROCIOUS_GLOVES);
    // Any other purpose closes it, and prayer closes a table that is not modest.
    expect(hands('Melee (Budget)', 'Tank')).toBe(BARROWS_GLOVES);
    expect(worn(MELEE, [ABYSSAL_WHIP, CLIMBING_BOOTS, PRIMORDIAL_BOOTS], { label: 'Melee (Prayer bonus)' }).slot('feet').pick.ownedId).toBe(CLIMBING_BOOTS);
  });

  it('better: each word for modest gear opens the first choice of a table, and each word for a purpose of its own closes it', () => {
    // As the tables of the wiki are called, where one has the word.
    const modest = ['Melee (Budget)', 'Melee (Low level)', 'Mid Level / Flinching 1', 'Entry level', 'Entry Mode', 'Early-game iron', 'Learner', 'First cape'];
    const gloves = [ABYSSAL_WHIP, BARROWS_GLOVES, FEROCIOUS_GLOVES];
    for (const label of modest) expect(worn(MELEE, gloves, { label }).slot('hands').pick.ownedId, label).toBe(FEROCIOUS_GLOVES);
    const own = [
      'Melee Tank', 'Tribrid (Solo)', 'Hybrid', 'Absorption', 'AFK', 'Melee (1 Defence)', 'Bulwark', 'Low risk', 'Melee BIS smuggle', 'Pure', 'Melee (free-to-play)',
      'Agility', 'Graceful', 'Diary kill', "Melee (Dharok's)", 'Obsidian', 'Blood Moon weapon', 'Blue Moon weapon', 'Eclipse Moon weapon', 'Void flares', 'Crystals', 'Prayer', 'Defence',
    ];
    const boots = [ABYSSAL_WHIP, CLIMBING_BOOTS, PRIMORDIAL_BOOTS];
    for (const label of own) expect(worn(MELEE, boots, { label }).slot('feet').pick.ownedId, label).toBe(CLIMBING_BOOTS);
    expect(worn(MELEE, boots, { label: 'Melee' }).slot('feet').pick.ownedId).toBe(PRIMORDIAL_BOOTS);
  });

  it("better: a table that speaks of the monster's defence is open, and one for the defence of the account is closed", () => {
    const feet = (label) => worn(MELEE, [ABYSSAL_WHIP, CLIMBING_BOOTS, PRIMORDIAL_BOOTS], { label }).slot('feet').pick.ownedId;
    for (const label of ['Melee - No defence reduction', 'Melee - Defence reduction']) expect(feet(label), label).toBe(PRIMORDIAL_BOOTS);
    for (const label of ['Defence', 'Melee (1 Defence)', 'Defence pure']) expect(feet(label), label).toBe(CLIMBING_BOOTS);
  });

  it('better: a table the curated rules call modest gives up its first choice too', () => {
    const { ctx, call } = worn(MELEE, [ABYSSAL_WHIP, BARROWS_GLOVES, FEROCIOUS_GLOVES], { label: 'Melee' });
    const hands = (modest) => selectSlots(ctx, { ...call, variant: { ...call.variant, modest } }).slots.hands.pick.ownedId;
    expect(hands(false)).toBe(BARROWS_GLOVES);
    expect(hands(true)).toBe(FEROCIOUS_GLOVES);
  });

  it('better: a table the curated rules close keeps what it lists, and a fill stays', () => {
    const table = { ...MELEE, feet: ['Avernic treads (max)', 'Climbing boots'], shield: ['Avernic defender'] };
    const held = [ABYSSAL_WHIP, CLIMBING_BOOTS, PRIMORDIAL_BOOTS, DRAGONFIRE_SHIELD, DRAGON_DEFENDER];
    const { ctx, call } = worn(table, held, { label: 'Melee' });
    const picks = (closed) => ['feet', 'shield'].map((name) => selectSlots(ctx, { ...call, variant: { ...call.variant, closed } }).slots[name].pick.ownedId);
    expect(picks(false)).toEqual([PRIMORDIAL_BOOTS, DRAGON_DEFENDER]);
    expect(picks(true)).toEqual([CLIMBING_BOOTS, DRAGONFIRE_SHIELD]);
  });

  it("better: what stands beside the wiki's first choice, or after it in its row, is no first choice", () => {
    const held = [TOXIC_BLOWPIPE, ANGUISH, FURY];
    const neck = (first) => worn({ ...RANGED, neck: [first, 'Amulet of glory'] }, held).slot('neck').pick;
    expect(neck('Amulet of fury').ownedId).toBe(FURY);
    expect(neck('Necklace of rupture / Amulet of fury').ownedId).toBe(FURY);
    expect(neck('Necklace of rupture > Amulet of fury')).toMatchObject({ ownedId: ANGUISH, above: { ownedId: FURY, row: 1, tier: 2 } });
  });

  it('better: only a table of a style that can be judged gives a pick away', () => {
    const { call } = worn(RANGED, [TOXIC_BLOWPIPE]);
    const given = (changes) => mayGiveWay({ ...call, variant: { ...call.variant, ...changes } }, { row: 2, tier: 1 }, 'Amulet of fury');
    expect(given({})).toBe(true);
    // An example loadout has no lower rows, and a table whose gear does not agree has no style.
    expect(given({ kind: 'example' })).toBe(false);
    expect(given({ combatClass: null })).toBe(false);
    expect(mayGiveWay({ ...call, variant: null }, { row: 2, tier: 1 }, 'Amulet of fury')).toBe(false);
  });

  it('better: in a table for switching styles the list stands', () => {
    // The gloves of such a table are chosen for every style at once.
    const switching = { ...MELEE, head: ['Torva full helm + Masori mask (f)'], body: ['Torva platebody + Masori body (f)'], legs: ['Torva platelegs + Masori chaps (f)'] };
    const held = [ABYSSAL_WHIP, CLIMBING_BOOTS, PRIMORDIAL_BOOTS];
    const { call, slot } = worn(switching, held, { label: 'Melee' });
    expect(call.variant.multiStyle).toBe(true);
    expect(slot('feet').pick.ownedId).toBe(CLIMBING_BOOTS);
    // Two weapons and what they fire are no switch of what is worn (Nex "Ranged").
    const weapons = { ...MELEE, weapon: ['Abyssal whip + Rune crossbow', 'Dragon scimitar + Magic shortbow'], ammo: ['Diamond bolts (e) + Rune arrow'] };
    const open = worn(weapons, held, { label: 'Melee' });
    expect(open.call.variant.multiStyle).toBe(true);
    expect(open.slot('feet').pick.ownedId).toBe(PRIMORDIAL_BOOTS);
  });

  it('better: never in the Wilderness, for a skilling boss, or in a table of its own purpose', () => {
    const held = [TOXIC_BLOWPIPE, ANGUISH, FURY];
    expect(worn(RANGED, held, { call: { wilderness: true } }).slot('neck').pick.ownedId).toBe(FURY);
    const skilling = worn(RANGED, held, { activity: { skilling: true } });
    expect(skilling.slot('neck').pick.ownedId).toBe(FURY);
    // A fill, too, is not asked about there.
    expect(asksOrder(skilling.ctx, skilling.call, 'shield')).toBe(false);
    for (const label of ['Ranged Tank', 'Ranged (Prayer bonus)', 'Pure', 'Tribrid (Solo)', 'Ranged (Void)']) expect(worn(RANGED, held, { label }).slot('neck').pick.ownedId, label).toBe(FURY);
  });

  it('better: a table, a way or a category of the Wilderness counts as the Wilderness', () => {
    const held = [TOXIC_BLOWPIPE, ANGUISH, FURY];
    const stays = (options, name) => {
      const { ctx, call, slot } = worn(RANGED, held, options);
      expect(slot('neck').pick.ownedId, name).toBe(FURY);
      // Nor does a fill give way there.
      expect(asksOrder(ctx, call, 'shield'), name).toBe(false);
    };
    stays({ label: 'Ranged (Wilderness Slayer)' }, 'the table');
    // The lair of the King Black Dragon is reached through it.
    stays({ call: { zone: 'approach' } }, 'the way');
    // Krystilia alone assigns Lava Dragons; others assign revenants too, and they live there alone.
    const of = (category) => ({ activity: { monsters: slayerEntry(category).activity.monsters, categories: [category] } });
    stays(of('Lava Dragons'), 'Lava Dragons');
    stays(of('Revenants'), 'Revenants');
    for (const category of ['Black Dragons', 'Bears', 'Greater Demons']) expect(worn(RANGED, held, of(category)).slot('neck').pick.ownedId, category).toBe(ANGUISH);
  });

  it('better: a table whose worn gear is hardly of its own style is left as it is', () => {
    // The Abyssal Sire's table has a bow for the first phase, and all else is for melee.
    const melee = { body: ['Torva platebody', 'Bandos chestplate'], legs: ['Torva platelegs', 'Bandos tassets'] };
    const held = [TOXIC_BLOWPIPE, ANGUISH, FURY];
    const { ctx, call, slot } = worn({ ...RANGED, ...melee }, held);
    expect(slot('neck').pick.ownedId).toBe(FURY);
    // Neither a listed pick nor a fill is asked about.
    expect(asksOrder(ctx, call, 'shield')).toBe(false);
    // One in four is enough: an Amulet of fury is listed in the tables of every style, and is of the
    // melee class by its bonuses.
    const own = { ...RANGED, ...melee, body: ['Masori body (f)', 'Bandos chestplate'] };
    expect(worn(own, held).slot('neck').pick.ownedId).toBe(ANGUISH);
  });

  it('better: armour that is hardly of the style of its table is chosen for its defence, and stays', () => {
    // Against the Corporeal Beast the list wears ranged armour in melee, for its magic defence.
    const order = ordered([...lists(20, 'body', 'Torva platebody', 'Eclipse moon chestplate'), ...lists(20, 'legs', 'Torva platelegs', 'Eclipse moon tassets'), ...lists(20, 'feet', 'Primordial boots', 'Climbing boots')]);
    const beast = { ...MELEE, body: ['Masori body (f)', 'Eclipse Moon chestplate', "Karil's leathertop"], legs: ['Masori chaps (f)', 'Eclipse Moon tassets', 'Bandos tassets'] };
    const held = [ABYSSAL_WHIP, CLIMBING_BOOTS, PRIMORDIAL_BOOTS, ECLIPSE_CHESTPLATE, ECLIPSE_TASSETS, TORVA_PLATEBODY, TORVA_PLATELEGS];
    const armour = (slots) => {
      const { ctx, call, slot } = worn({ ...beast, ...slots }, held, { label: 'Melee', order });
      expect(checkSetup(buildSetup(ctx, call, 'bank'), ctx, call)).toEqual([]);
      return ['body', 'legs', 'feet'].map((name) => slot(name).pick.ownedId);
    };
    // The other slots give way as ever.
    expect(armour({})).toEqual([ECLIPSE_CHESTPLATE, ECLIPSE_TASSETS, PRIMORDIAL_BOOTS]);
    // More than one in three of either slot for the style, and both are judged by it.
    expect(armour({ body: ['Masori body (f)', 'Eclipse Moon chestplate', 'Bandos chestplate', 'Fighter torso'] })).toEqual([TORVA_PLATEBODY, TORVA_PLATELEGS, PRIMORDIAL_BOOTS]);
    expect(armour({ legs: ['Masori chaps (f)', 'Eclipse Moon tassets', 'Bandos tassets', 'Obsidian platelegs'] })).toEqual([TORVA_PLATEBODY, TORVA_PLATELEGS, PRIMORDIAL_BOOTS]);
    // A list without one of the two says nothing of it.
    expect(armour({ legs: ['Any legs'] }).at(0)).toBe(TORVA_PLATEBODY);
    // A fill is an estimate of the bank's own, and goes by the order there too.
    const filled = (from) => worn({ ...beast, weapon: ["Inquisitor's mace"] }, [INQUISITORS_MACE, BANDOS_CHESTPLATE, OATHPLATE_CHEST], { label: 'Melee', order: from }).slot('body').pick.ownedId;
    expect(filled(null)).toBe(BANDOS_CHESTPLATE);
    expect(filled(ordered(lists(20, 'body', 'Oathplate chest', 'Bandos chestplate')))).toBe(OATHPLATE_CHEST);
  });

  it('better: with an atlatl or a salamander in hand nothing gives way', () => {
    for (const [name, id] of [['Eclipse atlatl', ECLIPSE_ATLATL], ['Black salamander', BLACK_SALAMANDER]]) {
      const { slot, ctx, call } = worn({ ...RANGED, weapon: [name] }, [id, ANGUISH, FURY]);
      expect(slot('weapon').pick.ownedId, name).toBe(id);
      expect(slot('neck').pick.ownedId, name).toBe(FURY);
      expect(asksOrder(ctx, call, 'neck', index().equipmentFor(id)), name).toBe(false);
      expect(asksOrder(ctx, call, 'neck', index().equipmentFor(TOXIC_BLOWPIPE)), name).toBe(true);
    }
  });

  it('better: what protects from something is not given up, nor what is worn for an effect', () => {
    const table = { weapon: ['Abyssal whip'], shield: ['Dragonfire ward', 'Dragonfire shield'] };
    expect(worn(table, [ABYSSAL_WHIP, DRAGONFIRE_SHIELD, DRAGON_DEFENDER], { label: 'Melee' }).slot('shield').pick.ownedId).toBe(DRAGONFIRE_SHIELD);
    const { ctx, call } = worn(RANGED, [TOXIC_BLOWPIPE]);
    const at = { row: 2, tier: 1 };
    // One name for each word of what is worn for what it keeps off, and a few with a job of their own.
    const kept = [
      'Dragonfire shield', 'Dragonfire ward', 'Anti-dragon shield', 'Ancient wyvern shield', 'Elemental shield', 'Mind shield', 'Mirror shield', "V's shield",
      'Serpentine helm', 'Tanzanite helm', 'Magma helm', 'Insulated boots', 'Granite boots', 'Boots of stone', 'Boots of brimstone', 'Earmuffs', 'Facemask', 'Nose peg',
      'Spiny helmet', 'Reinforced goggles', 'Slayer helmet', 'Slayer helmet (i)', 'Black slayer helmet (i)', 'Twisted slayer helmet (i)', 'Black mask (i)',
      'Lightbearer', 'Ring of wealth', 'Ring of dueling(8)', 'Holy book', 'Book of the Dead',
    ];
    for (const name of kept) expect(mayGiveWay(call, at, name), name).toBe(false);
    // What a table of gear names for its bonuses, though it has a teleport or a use besides.
    const given = ['Amulet of fury', 'Ardougne cloak 4', 'Mythical cape', 'Mythical max cape', 'Ring of shadows', "Explorer's ring 4"];
    for (const name of given) expect(mayGiveWay(call, at, name), name).toBe(true);
    // The weapon and what it fires are never judged.
    for (const slot of ['weapon', 'ammo']) expect(asksOrder(ctx, call, slot)).toBe(false);
  });

  it("better: a slot filled from outside the list goes by the wiki's order before a bonus", () => {
    // The dragonfire shield has 7 strength, the dragon defender 6.
    const table = { weapon: ['Abyssal whip'], shield: ['Avernic defender'] };
    const held = [ABYSSAL_WHIP, DRAGONFIRE_SHIELD, DRAGON_DEFENDER];
    const { slot, ctx, call } = worn(table, held, { label: 'Melee' });
    expect(slot('shield').pick).toMatchObject({ ownedId: DRAGON_DEFENDER, wikiRow: null });
    expect(slot('shield').pick.above).toBeUndefined();
    expect(slot('shield').reason).toEqual(reason('FILL_STAT', { basis: 'slotOrder', other: 'Dragonfire shield', lists: 34, shared: 44 }));
    const result = buildSetup(ctx, call, 'bank');
    expect(checkSetup(result, ctx, call)).toEqual([]);
    result.slots.shield.reason.params.lists = 29;
    expect(checkSetup(result, ctx, call)).toEqual(['shield: Dragon defender is said to stand above Dragonfire shield in 29 of 44 lists, and it does in 34 of 44']);
    // Enough to set aside a fill, and not a listed item.
    expect(placedAbove(ORDER, 'shield', DRAGON_DEFENDER, DRAGONFIRE_SHIELD, MOSTLY)).toEqual({ lists: 34, shared: 44 });
    expect(placedAbove(ORDER, 'shield', DRAGON_DEFENDER, DRAGONFIRE_SHIELD, CLEAR)).toBeNull();
    // Without an order, and in the Wilderness, the bonus decides.
    expect(worn(table, held, { label: 'Melee', order: null }).slot('shield').pick.ownedId).toBe(DRAGONFIRE_SHIELD);
    expect(worn(table, held, { label: 'Melee', call: { wilderness: true } }).slot('shield').reason.params.basis).toBe('slotStat');
  });

  it('better: a fill gives way to an order of fewer lists that is clear enough for a listed pick', () => {
    const table = { weapon: ['Abyssal whip'], shield: ['Avernic defender'] };
    const held = [ABYSSAL_WHIP, DRAGONFIRE_SHIELD, DRAGON_DEFENDER];
    const above = (n) => lists(n, 'shield', 'Dragon defender', 'Dragonfire shield');
    const below = (n) => lists(n, 'shield', 'Dragonfire shield', 'Dragon defender');
    const beside = (n) => lists(n, 'shield', ['Dragon defender', 'Dragonfire shield']);
    const shield = (order) => worn(table, held, { label: 'Melee', order }).slot('shield').pick.ownedId;
    expect(shield(ordered(above(5)))).toBe(DRAGON_DEFENDER);
    expect(shield(ordered(above(4)))).toBe(DRAGONFIRE_SHIELD);
    expect(shield(ordered([...above(5), ...beside(4)]))).toBe(DRAGON_DEFENDER);
    expect(shield(ordered([...above(8), ...below(1)]))).toBe(DRAGONFIRE_SHIELD);
    // checkSetup holds it to the same.
    const { ctx, call } = worn(table, held, { label: 'Melee', order: ordered(above(5)) });
    const result = buildSetup(ctx, call, 'bank');
    expect(result.slots.shield.reason.params).toMatchObject({ lists: 5, shared: 5 });
    expect(checkSetup(result, ctx, call)).toEqual([]);
    const four = structuredClone(result);
    Object.assign(four.slots.shield.reason.params, { lists: 4, shared: 4 });
    expect(checkSetup(four, { ...ctx, gearOrder: ordered(above(4)) }, call)).toEqual(['shield: Dragon defender fills the slot for Dragonfire shield, which the wiki places below it in 4 of 4 lists alone']);
  });

  it('better: a fill gives way to what most of at least ten lists place above it, and twice as many as below', () => {
    const table = { weapon: ['Abyssal whip'], shield: ['Avernic defender'] };
    const held = [ABYSSAL_WHIP, DRAGONFIRE_SHIELD, DRAGON_DEFENDER];
    const shield = (order) => worn(table, held, { label: 'Melee', order }).slot('shield').pick.ownedId;
    const above = (n) => lists(n, 'shield', 'Dragon defender', 'Dragonfire shield');
    const below = (n) => lists(n, 'shield', 'Dragonfire shield', 'Dragon defender');
    const beside = (n) => lists(n, 'shield', ['Dragon defender', 'Dragonfire shield']);
    expect(shield(ordered(above(10)))).toBe(DRAGON_DEFENDER);
    expect(shield(ordered([...above(9), ...beside(8)]))).toBe(DRAGON_DEFENDER);
    expect(shield(ordered([...above(8), ...beside(8)]))).toBe(DRAGONFIRE_SHIELD);
    expect(shield(ordered([...above(12), ...below(6)]))).toBe(DRAGON_DEFENDER);
    expect(shield(ordered([...above(11), ...below(6)]))).toBe(DRAGONFIRE_SHIELD);
    // checkSetup holds a fill to the same.
    const { ctx, call } = worn(table, held, { label: 'Melee' });
    const result = buildSetup(ctx, call, 'bank');
    Object.assign(result.slots.shield.reason.params, { lists: 8, shared: 16 });
    const weak = { ...ctx, gearOrder: ordered([...above(8), ...beside(8)]) };
    expect(checkSetup(result, weak, call)).toEqual(['shield: Dragon defender fills the slot for Dragonfire shield, which the wiki places below it in 8 of 16 lists alone']);
  });

  it('better: what helps the spells of one element alone replaces nothing', () => {
    const held = [TRIDENT_OF_THE_SWAMP, FURY, ELEMENTAL_AMULET, MALEDICTION_WARD, TOME_OF_FIRE];
    const table = { weapon: ['Trident of the Swamp'], neck: ['Occult necklace', 'Amulet of fury'], shield: ["Elidinis' ward (f)"] };
    const order = ordered([...lists(20, 'neck', 'Elemental amulet', 'Amulet of fury'), ...lists(20, 'shield', 'Tome of Fire', 'Malediction ward')]);
    const { slot } = worn(table, held, { label: 'Magic', order });
    expect(slot('neck').pick.ownedId).toBe(FURY);
    expect(slot('shield').pick.ownedId).toBe(MALEDICTION_WARD);
    const fire = ordered(lists(20, 'neck', 'Amulet of fire', 'Amulet of torture'));
    expect(worn({ ...table, neck: ['Occult necklace', 'Amulet of torture'] }, [TRIDENT_OF_THE_SWAMP, TORTURE, 34425], { label: 'Magic', order: fire }).slot('neck').pick.ownedId).toBe(TORTURE);
    // Each of them by its name, where the bank of the fixtures has it.
    for (const [name, id] of [['Tome of Fire', TOME_OF_FIRE], ['Tome of Water', 25574], ['Tome of Earth', 30064]]) {
      const tome = ordered([...lists(20, 'shield', name, 'Malediction ward'), ...lists(20, 'shield', name, 'Dragon defender')]);
      const options = { label: 'Magic', order: tome };
      expect(worn(table, [TRIDENT_OF_THE_SWAMP, MALEDICTION_WARD, id], options).slot('shield').pick.ownedId, name).toBe(MALEDICTION_WARD);
      expect(worn({ ...table, shield: ["Elidinis' ward (f)", 'Dragon defender'] }, [TRIDENT_OF_THE_SWAMP, DRAGON_DEFENDER, id], options).slot('shield').pick.ownedId, name).toBe(DRAGON_DEFENDER);
    }
    // It stays where the wiki lists it.
    const listed = { ...table, neck: ['Occult necklace', 'Elemental amulet'], shield: ['Tome of Fire'] };
    expect(worn(listed, held, { label: 'Magic', order }).slot('neck').pick.ownedId).toBe(ELEMENTAL_AMULET);
    expect(worn(listed, held, { label: 'Magic', order }).slot('shield').pick.ownedId).toBe(TOME_OF_FIRE);
  });

  it('better: what is weaker than the item it would replace, and stronger in nothing a fight is won with, replaces nothing', () => {
    // The Dragonbone necklace (2 strength, 12 prayer) stands above the fury (8 strength) for its prayer.
    const order = ordered([...lists(20, 'neck', 'Dragonbone necklace', 'Amulet of fury'), ...lists(20, 'head', 'Slayer helmet (i)', 'Armadyl helmet')]);
    expect(worn({ ...MELEE, neck: ['Amulet of torture', 'Amulet of fury'] }, [ABYSSAL_WHIP, FURY, DRAGONBONE_NECKLACE], { label: 'Melee', order }).slot('neck').pick.ownedId).toBe(FURY);
    // An item with a condition of its own does more than its bonuses say: the Slayer helmet (i) has 3
    // ranged attack, and on a task is worn before the 10 of the Armadyl helmet.
    const onTask = { taskCtx: { onTask: true, taskName: 'Abyssal demons', category: null } };
    const heads = { ...RANGED, head: ['Masori mask (f)', 'Armadyl helmet'] };
    expect(worn(heads, [TOXIC_BLOWPIPE, ARMADYL_HELMET, SLAYER_HELMET_I], { order, call: onTask }).slot('head').pick.ownedId).toBe(SLAYER_HELMET_I);
  });

  it('better: what hits no harder and no more often must keep off as much', () => {
    // Eclipse Moon tassets have the ranged attack of Karil's leatherskirt, and 107 defence to its 142: the
    // lists place them higher for their set. Inquisitor's armour is better with a weapon that crushes.
    const order = ordered([...lists(20, 'legs', 'Eclipse moon tassets', "Karil's leatherskirt"), ...lists(20, 'body', "Inquisitor's hauberk", 'Bandos chestplate')]);
    const legs = (listed) => worn({ ...RANGED, legs: ['Masori chaps (f)', ...listed] }, [TOXIC_BLOWPIPE, KARILS_LEATHERSKIRT, ECLIPSE_TASSETS], { order }).slot('legs').pick.ownedId;
    expect(legs(["Karil's leatherskirt"])).toBe(KARILS_LEATHERSKIRT);
    expect(legs([])).toBe(KARILS_LEATHERSKIRT);
    const body = (weapon, id) => worn({ ...MELEE, weapon: [weapon], body: ['Torva platebody', 'Bandos chestplate'] }, [id, BANDOS_CHESTPLATE, INQUISITORS_HAUBERK], { label: 'Melee', order }).slot('body').pick.ownedId;
    expect(body('Abyssal whip', ABYSSAL_WHIP)).toBe(BANDOS_CHESTPLATE);
    expect(body("Inquisitor's mace", INQUISITORS_MACE)).toBe(INQUISITORS_HAUBERK);
  });

  it('better: a piece of a set, without the set, must hit harder or keep off as much', () => {
    // An Eclipse Moon chestplate has 31 ranged attack to the 30 of Karil's leathertop, and 177 defence to 261.
    const order = ordered(lists(20, 'body', 'Eclipse moon chestplate', "Karil's leathertop", "Black d'hide body"));
    const body = (listed, ...held) => worn({ ...RANGED, body: ['Masori body (f)', listed] }, [TOXIC_BLOWPIPE, ...held], { order }).slot('body').pick.ownedId;
    expect(body("Karil's leathertop", KARILS_LEATHERTOP, ECLIPSE_CHESTPLATE)).toBe(KARILS_LEATHERTOP);
    expect(body("Black d'hide body", BLACK_DHIDE_BODY, KARILS_LEATHERTOP)).toBe(KARILS_LEATHERTOP);
    // In melee the Blood Moon chestplate hits harder than the leathertop does.
    const melee = ordered(lists(20, 'body', 'Blood moon chestplate', "Karil's leathertop"));
    const table = { ...MELEE, body: ['Torva platebody', "Karil's leathertop"] };
    expect(worn(table, [ABYSSAL_WHIP, KARILS_LEATHERTOP, BLOOD_MOON[1]], { label: 'Melee', order: melee }).slot('body').pick.ownedId).toBe(BLOOD_MOON[1]);
    // An obsidian helmet has 3 strength to the none of a Rune full helm, no more attack, and 98 defence to 118.
    const helm = ordered(lists(20, 'head', 'Obsidian helmet', 'Rune full helm'));
    expect(worn({ ...MELEE, head: ['Torva full helm', 'Rune full helm'] }, [ABYSSAL_WHIP, RUNE_FULL_HELM, OBSIDIAN_HELMET], { label: 'Melee', order: helm }).slot('head').pick.ownedId).toBe(OBSIDIAN_HELMET);
  });

  it('better: a cape that saves prayer gives way to one that hits harder alone', () => {
    const order = buildGearOrder([...lists(20, 'cape', 'God capes#Imbuing', 'God capes', 'Ardougne cloak 4')], (name, slot) => listIdsOfName(index(), groups(), name, slot));
    const cape = (...held) => worn({ weapon: ['Trident of the Swamp'], neck: ['Occult necklace'], cape: ['Soul cape', 'Ardougne cloak 4'] }, [TRIDENT_OF_THE_SWAMP, ARDOUGNE_CLOAK_4, ...held], { label: 'Magic', order }).slot('cape').pick.ownedId;
    // The god cape has 10 magic attack to the cloak's 6, and none of its 6 prayer.
    expect(cape(SARADOMIN_CAPE)).toBe(ARDOUGNE_CLOAK_4);
    expect(cape(SARADOMIN_CAPE, IMBUED_SARADOMIN_CAPE)).toBe(IMBUED_SARADOMIN_CAPE);
  });

  it('better: in a table for prayer a fill gives way to nothing that saves less', () => {
    const order = ordered(lists(20, 'body', 'Oathplate chest', 'Bandos chestplate'));
    // With a weapon that crushes the two hit alike, and the Bandos chestplate saves 1 prayer.
    const body = (label) => worn({ ...MELEE, weapon: ["Inquisitor's mace"], body: ['Torva platebody'] }, [INQUISITORS_MACE, BANDOS_CHESTPLATE, OATHPLATE_CHEST], { label, order }).slot('body').pick.ownedId;
    expect(body('Melee')).toBe(OATHPLATE_CHEST);
    expect(body('Melee (Prayer bonus)')).toBe(BANDOS_CHESTPLATE);
    // Modest gear that also saves prayer is judged as modest.
    expect(body('Melee & Prayer Budget')).toBe(OATHPLATE_CHEST);
    // What a Slayer helmet does on a task is worth more than the prayer of a mask.
    const heads = { label: 'Ranged (Prayer bonus)', order: ordered(lists(20, 'head', 'Slayer helmet (i)', 'Masori mask (f)')) };
    const head = (call) => worn(RANGED, [TOXIC_BLOWPIPE, MASORI_MASK_F, SLAYER_HELMET_I], { ...heads, call }).slot('head').pick.ownedId;
    expect(head({})).toBe(MASORI_MASK_F);
    expect(head({ taskCtx: { onTask: true, taskName: 'Abyssal demons', category: null } })).toBe(SLAYER_HELMET_I);
  });

  it('better: a max cape counts as the cape it is made from, for a listed name and for the order', () => {
    // The order as the engines count it, with the tables of what counts as what.
    const order = buildGearOrder([
      ...lists(20, 'cape', 'Infernal cape', 'Fire cape'),
      ...lists(20, 'cape', 'Infernal cape', 'Mythical cape'),
      ...lists(20, 'cape', "Ava's assembler", "Ava's accumulator"),
      // One list names the max cape itself.
      ...lists(1, 'cape', 'Assembler max cape', "Ava's accumulator"),
      ...lists(20, 'cape', "Dizana's quiver", "Ava's assembler"),
      ...lists(20, 'cape', 'God capes#Imbuing', 'Ardougne cloak 4'),
    ], (name, slot) => listIdsOfName(index(), groups(), name, slot));
    const cape = (weapon, weaponId, names, held, label) => {
      const { ctx, call, slot } = worn({ weapon: [weapon], cape: names }, [weaponId, ...held], { label, order });
      expect(checkSetup(buildSetup(ctx, call, 'bank'), ctx, call), names.join()).toEqual([]);
      return slot('cape');
    };
    const melee = (names, ...held) => cape('Abyssal whip', ABYSSAL_WHIP, names, held, 'Melee');
    const ranged = (names, ...held) => cape('Toxic blowpipe', TOXIC_BLOWPIPE, names, held, 'Ranged');
    const magic = (names, ...held) => cape('Trident of the Swamp', TRIDENT_OF_THE_SWAMP, names, held, 'Magic');

    // Where the list names the cape, the max cape is the wiki's choice, and the slot says so.
    const listed = melee(['Infernal cape', 'Fire cape'], FIRE_CAPE, INFERNAL_MAX_CAPE);
    expect(listed).toMatchObject({ pick: { ownedId: INFERNAL_MAX_CAPE, wikiRow: 1 }, reason: { code: 'WIKI_TOP' } });
    expect(listed.details).toContainEqual(reason('WIKI_EQUIVALENT', { ownedName: 'Infernal max cape', wikiName: 'Infernal cape' }));
    expect(magic(['God capes#Imbuing', 'God capes'], IMBUED_ZAMORAK_MAX_CAPE)).toMatchObject({ pick: { ownedId: IMBUED_ZAMORAK_MAX_CAPE, wikiRow: 1 } });

    // With both held it is the cape itself, and no sentence says what counts as it.
    const both = melee(['Infernal cape', 'Fire cape'], INFERNAL_MAX_CAPE, INFERNAL_CAPE);
    expect(both.pick).toMatchObject({ ownedId: INFERNAL_CAPE, wikiRow: 1 });
    expect(both.details.map((detail) => detail.code)).not.toContain('WIKI_EQUIVALENT');

    // Where it does not, the order places the max cape as the cape, and the sentence names the cape.
    const other = melee(['Max cape', 'Fire cape'], FIRE_CAPE, INFERNAL_MAX_CAPE);
    expect(other.pick.ownedId).toBe(INFERNAL_MAX_CAPE);
    expect(other.reason).toEqual(reason('WIKI_ABOVE', { other: 'Fire cape', row: 2, of: 2, lists: 20, shared: 20, as: 'Infernal cape' }));
    const assembler = ranged(['Ranging cape', "Ava's accumulator"], ACCUMULATOR_MAX_CAPE, ASSEMBLER_MAX_CAPE);
    expect(assembler.pick).toMatchObject({ ownedId: ASSEMBLER_MAX_CAPE, above: { ownedId: ACCUMULATOR_MAX_CAPE, name: 'Accumulator max cape' } });
    expect(assembler.reason).toEqual(reason('WIKI_ABOVE', { other: "Ava's accumulator", row: 2, of: 2, lists: 21, shared: 21, as: "Ava's assembler" }));
    expect(ranged(['Ranging cape', "Ava's assembler"], AVAS_ASSEMBLER, DIZANAS_MAX_CAPE).pick.ownedId).toBe(DIZANAS_MAX_CAPE);
    expect(magic(['Magic cape', 'Ardougne cloak 4', 'God capes'], ARDOUGNE_CLOAK_4, IMBUED_ZAMORAK_MAX_CAPE).reason.params.as).toBe('Imbued god cape');
    // Its own name needs no word about another.
    expect(ranged(['Ranging cape', "Ava's accumulator"], ACCUMULATOR_MAX_CAPE, AVAS_ASSEMBLER).reason.params.as).toBeUndefined();

    // A Mythical cape has a teleport, and a table of gear names it for its bonuses, as a max cape too.
    expect(melee(['Max cape', 'Mythical cape'], MYTHICAL_MAX_CAPE, INFERNAL_MAX_CAPE).pick.ownedId).toBe(INFERNAL_MAX_CAPE);
  });

  it("better: the blessed armour of the six gods is one armour to the order", () => {
    // No list names the body of Saradomin, and 20 name the Blessed body.
    const order = buildGearOrder(lists(20, 'body', 'Masori body (f)', 'Armadyl chestplate', 'Blessed body', "Black d'hide body"), (name, slot) => listIdsOfName(index(), groups(), name, slot));
    const body = (names, held) => {
      const { ctx, call, slot } = worn({ ...RANGED, body: names }, [TOXIC_BLOWPIPE, ...held], { order });
      expect(checkSetup(buildSetup(ctx, call, 'bank'), ctx, call), names.join()).toEqual([]);
      return slot('body');
    };
    const armadyl = body(['Masori body (f)', 'Blessed body'], [ARMADYL_CHESTPLATE, SARADOMIN_DHIDE_BODY]);
    expect(armadyl.pick).toMatchObject({ ownedId: ARMADYL_CHESTPLATE, above: { ownedId: SARADOMIN_DHIDE_BODY, row: 2 } });
    expect(armadyl.reason).toEqual(reason('WIKI_ABOVE', { other: 'Blessed body', row: 2, of: 2, lists: 20, shared: 20 }));
    // It has the ranged attack of black d'hide, and more defence.
    expect(body(['Masori body (f)', "Black d'hide body"], [BLACK_DHIDE_BODY, SARADOMIN_DHIDE_BODY]).reason).toEqual(reason('WIKI_ABOVE', { other: "Black d'hide body", row: 2, of: 2, lists: 20, shared: 20, as: 'Blessed body' }));
  });

  it('better: a fill the order chose says by which name the wiki places it', () => {
    // The trimmed defender is in no list: it is the Dragon defender in other colours.
    const order = buildGearOrder(lists(20, 'shield', 'Dragon defender', 'Dragonfire shield'), (name, slot) => listIdsOfName(index(), groups(), name, slot));
    const { ctx, call, slot } = worn({ weapon: ['Abyssal whip'], shield: ['Avernic defender'] }, [ABYSSAL_WHIP, DRAGONFIRE_SHIELD, DRAGON_DEFENDER_T], { label: 'Melee', order });
    expect(slot('shield').pick.ownedId).toBe(DRAGON_DEFENDER_T);
    expect(slot('shield').reason).toEqual(reason('FILL_STAT', { basis: 'slotOrder', other: 'Dragonfire shield', lists: 20, shared: 20, as: 'Dragon defender' }));
    const result = buildSetup(ctx, call, 'bank');
    expect(checkSetup(result, ctx, call)).toEqual([]);
    delete result.slots.shield.reason.params.as;
    expect(checkSetup(result, ctx, call)).toEqual(['shield: the lists know Dragon defender (t) as Dragon defender, and the reason does not say so']);
  });

  it('better: the name of an item is the one most lists write, and is said where it is not its own', () => {
    const resolve = (name, slot) => listIdsOfName(index(), groups(), name, slot);
    const capes = buildGearOrder([...lists(1, 'cape', 'Guthix cape'), ...lists(2, 'cape', 'God capes')], resolve);
    expect(capes.nameOf('cape', SARADOMIN_CAPE)).toBe('God cape');
    expect(capes.nameOf('cape', INFERNAL_CAPE)).toBeNull();
    const spelled = buildGearOrder([...lists(1, 'body', 'Blood moon chestplate'), ...lists(2, 'body', 'Blood Moon chestplate')], resolve);
    expect(spelled.nameOf('body', BLOOD_MOON[1])).toBe('Blood Moon chestplate');
    // A list that writes the item's own name with other capitals knows it by no other name.
    const known = (name) => listNameOf({ index: index(), gearOrder: { nameOf: () => name } }, 'cape', INFERNAL_CAPE);
    expect([known('infernal cape'), known('Fire cape'), known(null)]).toEqual([null, 'Fire cape', null]);
    // The lists write "Blood Moon chestplate", the equipment "Blood moon chestplate": that is no other name.
    const moon = buildGearOrder(lists(20, 'body', 'Blood Moon chestplate', "Karil's leathertop"), resolve);
    const chest = worn({ ...MELEE, body: ['Torva platebody', "Karil's leathertop"] }, [ABYSSAL_WHIP, KARILS_LEATHERTOP, BLOOD_MOON[1]], { label: 'Melee', order: moon }).slot('body');
    expect(chest.reason).toEqual(reason('WIKI_ABOVE', { other: "Karil's leathertop", row: 2, of: 2, lists: 20, shared: 20 }));
    // What a fill took the slot from is called by the name of the lists as well.
    const order = buildGearOrder(lists(20, 'cape', 'Ardougne cloak 4', 'Mythical cape'), resolve);
    const { ctx, call, slot } = worn({ weapon: ['Ghrazi rapier'] }, [GHRAZI_RAPIER, MYTHICAL_MAX_CAPE, ARDOUGNE_CLOAK_4], { label: 'Melee', order });
    expect(slot('cape').reason).toEqual(reason('FILL_STAT', { basis: 'slotOrder', other: 'Mythical cape', lists: 20, shared: 20 }));
    expect(checkSetup(buildSetup(ctx, call, 'bank'), ctx, call)).toEqual([]);
  });

  it('better: what the order is asked of is read from the table, the bank and the weapon', () => {
    const { ctx, call } = worn(MELEE, [ABYSSAL_WHIP, DRAGON_BOOTS], { label: 'Melee' });
    // A table whose gear agrees on no style has none of its own to count, and its fills are judged by the weapon.
    expect(asksOrder(ctx, { ...call, variant: { ...call.variant, combatClass: null } }, 'shield')).toBe(true);
    // Two items in one cell are a switch only in a table for several styles.
    const gear = worn({ ...MELEE, ring: ['Berserker ring (i) + Warrior ring (i)'] }, [], { label: 'Melee' }).call.variant.gear;
    for (const [multiStyle, given] of [[true, false], [false, true]]) expect(mayGiveWay({ ...call, variant: { ...call.variant, gear, multiStyle } }, { row: 2, tier: 1 }, 'Dragon boots')).toBe(given);
    // Wyrms ask for boots against the heat in one dungeon alone, and nothing says that the task is done there.
    const held = () => new Map([[index().equipmentFor(PRIMORDIAL_BOOTS), PRIMORDIAL_BOOTS]]);
    const order = ordered(lists(20, 'feet', 'Primordial boots', 'Boots of Brimstone'));
    const boots = (category) => {
      const at = worn({ weapon: ['Abyssal whip'] }, [ABYSSAL_WHIP, BOOTS_OF_BRIMSTONE, PRIMORDIAL_BOOTS], { label: 'Melee', order, activity: { categories: [category] } });
      return betterHeld(at.ctx, at.call, { slot: 'feet', pickId: BOOTS_OF_BRIMSTONE, held, cls: 'melee' })?.id ?? null;
    };
    expect(boots('Wyrms')).toBe(PRIMORDIAL_BOOTS);
    expect(boots('Drakes')).toBeNull();
  });

  it('better: a whole set is known by any form of its weapon, and by what is worn', () => {
    const { ctx } = worn(RANGED, []);
    const armour = { head: 23971, body: 23975, legs: 23979 };
    expect(isOfWholeSet(ctx, { ...armour, weapon: 23983 }, 'head')).toBe(true);
    // The crystal bow of another version is in the family of the one the set names.
    expect(isOfWholeSet(ctx, { ...armour, weapon: 24123 }, 'head')).toBe(true);
    expect(isOfWholeSet(ctx, { ...armour, weapon: TOXIC_BLOWPIPE }, 'head')).toBe(false);
    expect(isOfWholeSet(ctx, { ...armour, weapon: 23983, legs: undefined }, 'head')).toBe(false);
    // A piece that only fills its slot stays with the others too.
    const order = ordered(lists(20, 'head', 'Zombie helmet', 'Blood moon helm'));
    const table = { weapon: ['Dual macuahuitl'], body: ['Blood Moon chestplate'], legs: ['Blood Moon tassets'] };
    const head = (...held) => worn(table, [DUAL_MACUAHUITL, ZOMBIE_HELMET, ...held], { label: 'Melee', order }).slot('head').pick.ownedId;
    expect(head(...BLOOD_MOON)).toBe(BLOOD_MOON[0]);
    expect(head(...BLOOD_MOON.slice(0, 2))).toBe(ZOMBIE_HELMET);
  });

  it('better: the list is covered as well with it as with the item it replaces', () => {
    const listed = { neck: { wikiRow: 2, wikiTier: 1 } };
    const above = { neck: { wikiRow: null, wikiTier: null, above: { row: 2, tier: 1 } } };
    // The numbers are the same; how many of the slots hold something better is said beside them.
    expect(coverageOf(above, ['neck', 'weapon'], false)).toEqual({ ...coverageOf(listed, ['neck', 'weapon'], false), higher: 1 });
    expect(coverageOf(listed, ['neck', 'weapon'], false)).toMatchObject({ filled: 1, higher: 0, listed: 2 });
    // A slot the table has no list for is not counted there either.
    expect(coverageOf(above, ['weapon'], false)).toMatchObject({ filled: 0, higher: 0, listed: 1 });
    expect(coverageOf({ neck: { wikiRow: null } }, ['neck', 'weapon'], false).filled).toBe(0);
  });

  it('better: the sentences built on the count say how many of the slots hold something better', () => {
    const { ctx, call } = worn(RANGED, [TOXIC_BLOWPIPE, ANGUISH, FURY]);
    const result = buildSetup(ctx, call, 'bank');
    expect(summariseVariants(ctx, call)[0]).toMatchObject({ filled: 2, higher: 1, listed: 2 });
    expect(result.variantReason).toEqual(reason('VARIANT_DEFAULT', { filled: 2, listed: 2, higher: 1 }));
    expect(checkSetup(result, ctx, call)).toEqual([]);
    const said = (params) => checkSetup({ ...result, variantReason: reason('VARIANT_DEFAULT', params) }, ctx, call);
    expect(said({ filled: 2, listed: 2 })).toEqual(['variant reason: says that 2 of 2 slots are filled from the list, 0 of them with something better, and it is 2 of 2, 1 of them']);
    expect(said({ filled: 1, listed: 2, higher: 1 })).toEqual(['variant reason: says that 1 of 2 slots are filled from the list, 1 of them with something better, and it is 2 of 2, 1 of them']);
    // The wiki's own picks need no word more.
    const plain = worn(RANGED, [TOXIC_BLOWPIPE, FURY]);
    expect(buildSetup(plain.ctx, plain.call, 'bank').variantReason).toEqual(reason('VARIANT_DEFAULT', { filled: 2, listed: 2 }));
  });

  it('better: a shield that fills the slot keeps it against what it protects from', () => {
    // The list names one of the shields the row of wyverns asks for, so the row leaves the slot to the
    // list; the dragonfire shield fills it, and it is what keeps the player alive there.
    const table = { ...MELEE, shield: ['Ancient wyvern shield'] };
    const held = [ABYSSAL_WHIP, DRAGONFIRE_SHIELD, DRAGON_DEFENDER];
    const against = (category, more = []) => worn(table, [...held, ...more], { label: 'Melee', activity: { categories: [category] } }).slot('shield');
    expect(against('Skeletal Wyverns')).toMatchObject({ pick: { ownedId: DRAGONFIRE_SHIELD }, reason: { code: 'FILL_STAT', params: { basis: 'slotStat' } } });
    expect(against('Black Dragons').pick.ownedId).toBe(DRAGONFIRE_SHIELD);
    // Elsewhere the defender wins, and against dragons with a potion that gives immunity by itself.
    expect(against('Trolls').pick.ownedId).toBe(DRAGON_DEFENDER);
    expect(against('Black Dragons', [SUPER_ANTIFIRE]).pick.ownedId).toBe(DRAGON_DEFENDER);
  });

  it('better: no piece of a set that would be worn whole gives way', () => {
    const order = ordered([
      ...lists(20, 'body', 'Oathplate chest', ['Justiciar chestguard', 'Obsidian platebody', 'Blood moon chestplate']),
      ...lists(20, 'body', 'Fighter torso', 'Obsidian platebody'),
      ...lists(20, 'head', 'Torva full helm', 'Blood moon helm'),
    ]);
    const table = (weapon, helm, body, legs) => ({ weapon: [weapon], head: ['Inquisitor\'s great helm', helm], body: ['Inquisitor\'s hauberk', body], legs: ['Inquisitor\'s plateskirt', legs] });
    const body = (slots, held) => worn(slots, held, { label: 'Melee', order }).slot('body').pick.ownedId;

    const justiciar = table('Abyssal whip', 'Justiciar faceguard', 'Justiciar chestguard', 'Justiciar legguards');
    expect(body(justiciar, [ABYSSAL_WHIP, OATHPLATE_CHEST, ...JUSTICIAR])).toBe(JUSTICIAR[1]);
    // Without the faceguard the chestguard is an item like any other.
    expect(body(justiciar, [ABYSSAL_WHIP, OATHPLATE_CHEST, ...JUSTICIAR.slice(1)])).toBe(OATHPLATE_CHEST);

    // The obsidian armour works with a weapon of its own alone.
    const obsidian = (weapon) => table(weapon, 'Obsidian helmet', 'Obsidian platebody', 'Obsidian platelegs');
    expect(body(obsidian('Toktz-xil-ak'), [TOKTZ_XIL_AK, FIGHTER_TORSO, ...OBSIDIAN])).toBe(OBSIDIAN[1]);
    expect(body(obsidian('Abyssal whip'), [ABYSSAL_WHIP, FIGHTER_TORSO, ...OBSIDIAN])).toBe(FIGHTER_TORSO);
    // A whole set stays too where no list says which is better, and the bonuses do.
    const helms = ordered(lists(9, 'head', 'Oathplate helm', 'Neitiznot faceguard'));
    const helm = (weapon, id) => worn(obsidian(weapon), [id, OATHPLATE_HELM, ...OBSIDIAN], { label: 'Melee', order: helms }).slot('head');
    expect(helm('Toktz-xil-ak', TOKTZ_XIL_AK).pick.ownedId).toBe(OBSIDIAN[0]);
    expect(helm('Abyssal whip', ABYSSAL_WHIP)).toMatchObject({ pick: { ownedId: OATHPLATE_HELM }, reason: { code: 'HELD_BETTER' } });

    // The weapon of the Blood Moon set is a piece of it. Where two pieces would give way, neither does.
    const moon = (weapon) => table(weapon, 'Blood moon helm', 'Blood moon chestplate', 'Blood moon tassets');
    const held = [OATHPLATE_CHEST, TORVA_FULL_HELM, ...BLOOD_MOON];
    const { slot, ctx, call } = worn(moon('Dual macuahuitl'), [DUAL_MACUAHUITL, ...held], { label: 'Melee', order });
    expect(['head', 'body', 'legs'].map((name) => slot(name).pick.ownedId)).toEqual(BLOOD_MOON);
    expect(slot('body').reason.code).toBe('WIKI_RANK');
    expect(checkSetup(buildSetup(ctx, call, 'bank'), ctx, call)).toEqual([]);
    expect(body(moon('Abyssal whip'), [ABYSSAL_WHIP, ...held])).toBe(OATHPLATE_CHEST);
  });

  it('better: in the God Wars Dungeon an item of a god whose followers are there stays', () => {
    const order = ordered([...lists(20, 'head', 'Masori mask (f)', 'Armadyl helmet'), ...lists(20, 'body', 'Oathplate chest', 'Justiciar chestguard')]);
    const head = { ...RANGED, head: ["Karil's coif", 'Armadyl helmet'] };
    const helmetAt = (key) => worn(head, [TOXIC_BLOWPIPE, ARMADYL_HELMET, MASORI_MASK_F], { order, activity: { id: `boss:${key}` } }).slot('head').pick.ownedId;
    expect(helmetAt('kreearra')).toBe(ARMADYL_HELMET);
    for (const key of ['nex', 'kril-tsutsaroth', 'vorkath']) expect(helmetAt(key), key).toBe(MASORI_MASK_F);
    // The Justiciar armour counts as Saradomin's, though its name does not say so.
    const body = { ...MELEE, body: ['Torva platebody', 'Justiciar chestguard'] };
    const bodyAt = (key) => worn(body, [ABYSSAL_WHIP, JUSTICIAR[1], OATHPLATE_CHEST], { label: 'Melee', order, activity: { id: `boss:${key}` } }).slot('body').pick.ownedId;
    expect(bodyAt('commander-zilyana')).toBe(JUSTICIAR[1]);
    expect(bodyAt('general-graardor')).toBe(OATHPLATE_CHEST);

    // Whose followers are at each boss, by the body of each god.
    const there = { kreearra: ['Armadyl', 'Zamorak'], 'general-graardor': ['Bandos', 'Zamorak'], 'commander-zilyana': ['Saradomin', 'Zamorak'], 'kril-tsutsaroth': ['Zamorak'], nex: ['Ancient'], vorkath: [] };
    const bodies = { Ancient: 12492, Armadyl: 12508, Bandos: 12500, Saradomin: SARADOMIN_DHIDE_BODY, Zamorak: 10370 };
    const masori = ordered(Object.keys(bodies).flatMap((god) => lists(20, 'body', 'Masori body', `${god} d'hide body`)));
    for (const [key, gods] of Object.entries(there)) {
      for (const [god, id] of Object.entries(bodies)) {
        const { slot } = worn({ ...RANGED, body: ['Masori body (f)', `${god} d'hide body`] }, [TOXIC_BLOWPIPE, id, MASORI_BODY], { order: masori, activity: { id: `boss:${key}` } });
        expect(slot('body').pick.ownedId, `${god} at ${key}`).toBe(gods.includes(god) ? id : MASORI_BODY);
      }
    }
  });

  it('better: what is worn at one boss for more than its bonuses stays there, listed and for a switch', () => {
    // Aranea boots keep the player out of the webs of Sarachnis.
    const order = ordered([...lists(20, 'feet', 'Primordial boots', 'Aranea boots'), ...lists(20, 'feet', 'Dragon boots', 'Aranea boots')]);
    const at = (key) => ({ label: 'Melee (Low level)', order, activity: { id: `boss:${key}` } });
    const held = [ABYSSAL_WHIP, ARANEA_BOOTS, PRIMORDIAL_BOOTS];
    const listed = { ...MELEE, feet: ['Aranea boots', 'Dragon boots'] };
    expect(worn(listed, held, at('sarachnis')).slot('feet').reason).toEqual(reason('WIKI_TOP'));
    expect(worn(listed, held, at('the-royal-titans')).slot('feet').pick.ownedId).toBe(PRIMORDIAL_BOOTS);
    // As a switch they are brought, whatever boots are worn.
    const boots = [{ label: 'Magic', slots: { weapon: ['Trident of the Swamp'] } }, { label: 'Melee', slots: { weapon: ['Abyssal whip'], feet: ['Primordial boots', 'Aranea boots'] } }];
    const packed = (key) => switchOf(boots, 'Primordial boots', { worn: DRAGON_BOOTS, held: [ARANEA_BOOTS], order, changes: { id: `boss:${key}` } });
    expect(packed('sarachnis')).toEqual(['listed', ARANEA_BOOTS]);
    expect(packed('vorkath')).toEqual(['covered', DRAGON_BOOTS, 'worn']);
  });

  it('better: an inventory switch follows the same order', () => {
    const cellOf = (activity) => activity.extras[0].cells[0];
    const stand = (activity, ids, n = 0) => {
      const ctx = contextFor(holding(...ids), { gearOrder: ORDER });
      const call = callFor(activity, activity.variants[n]);
      const { ref } = cellOf(activity);
      const answer = takeOver(ctx, call, ref, createRoleBook(ctx, call, { worn: [], carried: [] }).roleOf(ref), () => null);
      return [answer.stand.kind, answer.stand.ownedId];
    };
    // No table of the page is for melee: the bank's best shield is the wiki's, not the one with the bonus.
    const ranged = syntheticTables([{ label: 'Ranged', slots: RANGED }], ['{{Inventory|Avernic defender}}']);
    expect(stand(ranged, [DRAGONFIRE_SHIELD, DRAGON_DEFENDER])).toEqual(['bank', DRAGON_DEFENDER]);
    // Two tables name the rupture. What one wears in the place of its lower row comes before the
    // fury the other has in a later row of its own.
    const armour = { head: ['Masori mask (f)'], body: ['Masori body (f)'], legs: ['Masori chaps (f)'], cape: ["Dizana's quiver"], feet: ['Avernic treads (max)'], hands: ['Zaryte vambraces'] };
    const both = syntheticTables([
      { label: 'Melee', slots: { weapon: ['Abyssal whip'] } },
      { label: 'Ranged', slots: { ...armour, ...RANGED } },
      { label: 'Ranged tank', slots: { ...armour, ...RANGED } },
    ], ['{{Inventory|Necklace of rupture}}']);
    expect(stand(both, [TOXIC_BLOWPIPE, ANGUISH, FURY])).toEqual(['fill', ANGUISH]);
  });

  // What the bank answers to a switch while the setup wears an item of its slot. tables, packed: the page and
  // what its inventory names. → the kind and the id of what stands in, or 'covered' and the id that does its job.
  const switchOf = (tables, packed, { worn: wearing, carried = [], held = [], order = ORDER, changes = {}, call: more = {} }) => {
    const activity = { ...syntheticTables(tables, [`{{Inventory|${packed}}}`]), ...changes };
    const ctx = contextFor(holding(wearing, ...carried, ...held), { gearOrder: order });
    const call = { ...callFor(activity, activity.variants[0]), ...more };
    const { ref } = activity.extras[0].cells[0];
    const use = (id) => (id === wearing ? 'worn' : carried.includes(id) ? 'carried' : null);
    const answer = takeOver(ctx, call, ref, createRoleBook(ctx, call, { worn: [wearing], carried: [] }).roleOf(ref), use);
    return answer === null ? null : answer.covered ? ['covered', answer.covered.ownedId, answer.covered.by] : [answer.stand.kind, answer.stand.ownedId];
  };
  it("better: the bank's best for a switch may be of another style by its own bonuses, where the order places it higher", () => {
    // The gladiator of the Colosseum: the page has a table for melee alone, and its inventory packs the gloves of a ranged switch.
    const melee = [{ label: 'Melee', slots: { weapon: ['Abyssal whip'], hands: ['Ferocious gloves'] } }];
    const order = ordered([...lists(51, 'hands', 'Barrows gloves', 'Zamorak bracers'), ...lists(1, 'hands', 'Zamorak bracers', 'Barrows gloves'), ...lists(60, 'hands', 'Ferocious gloves', 'Zamorak bracers')]);
    const bracers = { worn: FEROCIOUS_GLOVES, held: [ZAMORAK_BRACERS, BARROWS_GLOVES], order };
    expect(switchOf(melee, 'Zaryte vambraces', bracers)).toEqual(['bank', BARROWS_GLOVES]);
    // Worn, they do the job where they are.
    expect(switchOf(melee, 'Zaryte vambraces', { ...bracers, worn: BARROWS_GLOVES, held: [ZAMORAK_BRACERS] })).toEqual(['covered', BARROWS_GLOVES, 'worn']);
    // Where the order does not say it, the best of the style is brought.
    for (const none of [null, ordered(lists(4, 'hands', 'Barrows gloves', 'Zamorak bracers'))]) expect(switchOf(melee, 'Zaryte vambraces', { ...bracers, order: none })).toEqual(['bank', ZAMORAK_BRACERS]);
    // checkSetup passes it by the order alone.
    const activity = syntheticTables(melee, ['{{Inventory|Zaryte vambraces}}']);
    const ctx = contextFor(holding(ABYSSAL_WHIP, FEROCIOUS_GLOVES, ZAMORAK_BRACERS, BARROWS_GLOVES), { gearOrder: order });
    const call = callFor(activity, activity.variants[0]);
    const roles = createRoleBook(ctx, call, { worn: [ABYSSAL_WHIP, FEROCIOUS_GLOVES], carried: [] });
    const [below] = otherInventories(ctx, call, 'bank', { worn: [ABYSSAL_WHIP, FEROCIOUS_GLOVES], carried: [] });
    expect(below.cells[0].standIn).toMatchObject({ ownedId: BARROWS_GLOVES, kind: 'bank', cls: 'melee' });
    const faultsBy = (gearOrder) => checkInventory(below, activity.extras[0], { ...ctx, gearOrder }, { ...call, variant: null }, 'bank', { carried: [], roles, trip: true });
    expect(faultsBy(order)).toEqual([]);
    const higher = (n) => lists(n, 'hands', 'Barrows gloves', 'Zamorak bracers');
    const unclear = [
      higher(4), [...higher(8), ...lists(1, 'hands', 'Zamorak bracers', 'Barrows gloves')], [...higher(10), ...lists(10, 'hands', ['Barrows gloves', 'Zamorak bracers'])], [...higher(11), ...lists(6, 'hands', 'Zamorak bracers', 'Barrows gloves')],
      // What it stands above must be of the style of the switch.
      lists(20, 'hands', 'Barrows gloves', 'Ferocious gloves'),
    ];
    for (const tables of unclear) expect(faultsBy(ordered(tables))).toContain('slot 1: the stand-in Barrows gloves is melee, and Zaryte vambraces is ranged');
  });

  // The Corporeal Beast: one table without a shield list, whose setup wears the defender, and one that writes
  // the dragonfire shield beside the wiki's defender.
  const BEAST = [{ label: 'Stat Draining', style: 'Melee', slots: { weapon: ['Abyssal whip'] } }, { label: 'Quick-Pool', style: 'Melee', slots: { weapon: ['Abyssal whip'], shield: ['Avernic defender / Dragonfire shield', 'Dragon defender'] } }];

  it('better: a switch is covered where an item in use stands at least as high as what would stand in for it', () => {
    expect(switchOf(BEAST, 'Avernic defender', { worn: DRAGON_DEFENDER, held: [DRAGONFIRE_SHIELD] })).toEqual(['covered', DRAGON_DEFENDER, 'worn']);
    // Side by side is as high.
    const level = ordered([...lists(3, 'shield', 'Dragon defender', 'Dragonfire shield'), ...lists(3, 'shield', 'Dragonfire shield', 'Dragon defender')]);
    expect(switchOf(BEAST, 'Avernic defender', { worn: DRAGON_DEFENDER, held: [DRAGONFIRE_SHIELD], order: level })).toEqual(['covered', DRAGON_DEFENDER, 'worn']);
    // What stands higher is packed, and so is what too few lists place.
    const other = ordered([...lists(4, 'shield', 'Dragon defender', 'Dragonfire shield'), ...lists(6, 'shield', 'Dragonfire shield', 'Dragon defender')]);
    const few = ordered(lists(4, 'shield', 'Dragon defender', 'Dragonfire shield'));
    for (const order of [other, few]) expect(switchOf(BEAST, 'Avernic defender', { worn: DRAGON_DEFENDER, held: [DRAGONFIRE_SHIELD], order })).toEqual(['cell', DRAGONFIRE_SHIELD]);
  });

  it('better: only what is in use covers a switch, the worn before the carried', () => {
    const order = ordered([
      ...lists(20, 'shield', 'Dragon defender', 'Dragonfire shield'),
      ...lists(20, 'head', 'Slayer helmet (i)', 'Armadyl helmet'),
    ]);
    // A defender that lies in the bank does no job: what the wiki writes beside its own is brought.
    expect(switchOf(BEAST, 'Avernic defender', { worn: MALEDICTION_WARD, held: [DRAGONFIRE_SHIELD, DRAGON_DEFENDER], order })).toEqual(['cell', DRAGONFIRE_SHIELD]);
    expect(switchOf(BEAST, 'Avernic defender', { worn: MALEDICTION_WARD, carried: [DRAGON_DEFENDER], held: [DRAGONFIRE_SHIELD], order })).toEqual(['covered', DRAGON_DEFENDER, 'grid']);
    // Of two in use the worn one, though the other has the lower id.
    const two = ordered(['Dragon defender', 'Dragon defender (t)'].flatMap((name) => lists(20, 'shield', name, 'Dragonfire shield')));
    expect(switchOf(BEAST, 'Avernic defender', { worn: DRAGON_DEFENDER_T, carried: [DRAGON_DEFENDER], held: [DRAGONFIRE_SHIELD], order: two })).toEqual(['covered', DRAGON_DEFENDER_T, 'worn']);
    // What works on a task alone does no job without one.
    const heads = [{ label: 'Magic', slots: { weapon: ['Trident of the Swamp'] } }, { label: 'Ranged', slots: { weapon: ['Toxic blowpipe'], head: ['Masori mask (f)', 'Armadyl helmet'] } }];
    const onTask = { taskCtx: { onTask: true, taskName: 'Abyssal demons', category: null } };
    expect(switchOf(heads, 'Masori mask (f)', { worn: SLAYER_HELMET_I, held: [ARMADYL_HELMET], order })).toEqual(['listed', ARMADYL_HELMET]);
    expect(switchOf(heads, 'Masori mask (f)', { worn: SLAYER_HELMET_I, held: [ARMADYL_HELMET], order, call: onTask })).toEqual(['covered', SLAYER_HELMET_I, 'worn']);
    // Without an order nothing is covered by it.
    expect(switchOf(BEAST, 'Avernic defender', { worn: DRAGON_DEFENDER, held: [DRAGONFIRE_SHIELD], order: null })).toEqual(['cell', DRAGONFIRE_SHIELD]);
  });

  it('better: what is in use covers a switch only where it does the job', () => {
    const MAGES_BOOK = 6889;
    const order = ordered([
      ...lists(20, 'shield', 'Dragon defender', 'Dragonfire shield'),
      ...lists(20, 'shield', "Mage's book", 'Dragonfire shield'),
      ...lists(20, 'neck', 'Bonecrusher necklace', 'Amulet of fury'),
    ]);
    const shield = { held: [DRAGONFIRE_SHIELD], order };
    expect(switchOf(BEAST, 'Avernic defender', { ...shield, worn: DRAGON_DEFENDER })[0]).toBe('covered');
    // Of another style, whatever the lists place it above.
    expect(switchOf(BEAST, 'Avernic defender', { ...shield, worn: MAGES_BOOK })).toEqual(['cell', DRAGONFIRE_SHIELD]);
    // Against dragons the shield that stands in is what keeps the player alive.
    expect(switchOf(BEAST, 'Avernic defender', { ...shield, worn: DRAGON_DEFENDER, changes: { categories: ['Black Dragons'] } })).toEqual(['cell', DRAGONFIRE_SHIELD]);
    // Where the order is not asked, in the Wilderness, nothing is covered by it.
    expect(switchOf(BEAST, 'Avernic defender', { ...shield, worn: DRAGON_DEFENDER, changes: { categories: ['Revenants'] } })).toEqual(['cell', DRAGONFIRE_SHIELD]);
    // An item of the god of the place is brought for his followers.
    const masks = [{ label: 'Magic', slots: { weapon: ['Trident of the Swamp'] } }, { label: 'Ranged', slots: { weapon: ['Toxic blowpipe'], head: ["Karil's coif", 'Armadyl helmet'] } }];
    const coif = { worn: MASORI_MASK_F, held: [ARMADYL_HELMET], order: ordered(lists(20, 'head', 'Masori mask (f)', 'Armadyl helmet')) };
    expect(switchOf(masks, "Karil's coif", { ...coif, changes: { id: 'boss:kreearra' } })).toEqual(['listed', ARMADYL_HELMET]);
    expect(switchOf(masks, "Karil's coif", { ...coif, changes: { id: 'boss:vorkath' } })).toEqual(['covered', MASORI_MASK_F, 'worn']);
    // A piece of a set the bank holds whole, with its weapon, is brought for the set: the order places the
    // piece alone. Without the weapon it is a helm like any other.
    const helms = [{ label: 'Magic', slots: { weapon: ['Trident of the Swamp'] } }, { label: 'Melee', slots: { weapon: ['Dual macuahuitl', 'Abyssal whip'], head: ["Inquisitor's great helm", 'Blood Moon helm'], body: ['Blood Moon chestplate'], legs: ['Blood Moon tassets'], cape: ['Fire cape'], neck: ['Amulet of fury'], feet: ['Dragon boots'], hands: ['Barrows gloves'] } }];
    const heads = { worn: TORVA_FULL_HELM, order: ordered(lists(20, 'head', 'Torva full helm', 'Blood moon helm')) };
    expect(switchOf(helms, "Inquisitor's great helm", { ...heads, held: [...BLOOD_MOON, DUAL_MACUAHUITL] })).toEqual(['listed', BLOOD_MOON[0]]);
    expect(switchOf(helms, "Inquisitor's great helm", { ...heads, held: [...BLOOD_MOON, ABYSSAL_WHIP] })).toEqual(['covered', TORVA_FULL_HELM, 'worn']);
    // The set is that of the table the helm comes from, whatever the first table for the style wears.
    const two = [helms[0], { label: 'Melee', slots: { ...helms[1].slots, weapon: ['Abyssal whip'], head: ['Torva full helm'] } }, helms[1]];
    expect(switchOf(two, "Inquisitor's great helm", { ...heads, held: [...BLOOD_MOON, DUAL_MACUAHUITL] })).toEqual(['listed', BLOOD_MOON[0]]);
    // A helm that is no piece of the set is not brought for it, though the setup wears the set whole.
    const beside = helms.map((table) => ({ ...table, slots: { ...table.slots, ...(table.slots.head ? { head: ['Blood Moon helm', "Inquisitor's great helm / Helm of Neitiznot"] } : {}) } }));
    const neitiznot = { worn: TORVA_FULL_HELM, order: ordered(lists(20, 'head', 'Torva full helm', 'Helm of Neitiznot', 'Blood moon helm')) };
    expect(switchOf(beside, "Inquisitor's great helm", { ...neitiznot, held: [HELM_OF_NEITIZNOT, ...BLOOD_MOON, DUAL_MACUAHUITL] })).toEqual(['covered', TORVA_FULL_HELM, 'worn']);
    // Nor is what is brought for a weapon of no one style judged by a style.
    const bodies = [{ label: 'Magic', slots: { weapon: ['Trident of the Swamp'] } }, { label: 'Ranged', slots: { weapon: ['Eclipse atlatl', 'Toxic blowpipe'], body: ['Masori body (f)', 'Eclipse Moon chestplate'], legs: ['Masori chaps (f)'], head: ['Masori mask (f)'], cape: ["Dizana's quiver"], feet: ['Avernic treads (max)'], hands: ['Zaryte vambraces'] } }];
    const chests = { worn: ARMADYL_CHESTPLATE, order: ordered(lists(20, 'body', 'Armadyl chestplate', 'Eclipse moon chestplate')) };
    expect(switchOf(bodies, 'Masori body (f)', { ...chests, held: [ECLIPSE_CHESTPLATE, ECLIPSE_ATLATL] })[1]).toBe(ECLIPSE_CHESTPLATE);
    expect(switchOf(bodies, 'Masori body (f)', { ...chests, held: [ECLIPSE_CHESTPLATE, TOXIC_BLOWPIPE] })).toEqual(['covered', ARMADYL_CHESTPLATE, 'worn']);
    // A necklace that is placed higher for what it does besides the fight hits no harder than the fury.
    const necks = [{ label: 'Melee', slots: { weapon: ['Abyssal whip'], neck: ['Amulet of rancour', 'Amulet of fury'] } }];
    expect(switchOf(necks, 'Amulet of rancour', { worn: BONECRUSHER_NECKLACE, held: [FURY], order })).toEqual(['listed', FURY]);
  });

  it('better: checkSetup finds a pick that replaces what it may not', () => {
    const { ctx, call } = worn(RANGED, [TOXIC_BLOWPIPE, ANGUISH, FURY]);
    const sound = buildSetup(ctx, call, 'bank');
    const faults = (change, over = call) => {
      const result = structuredClone(sound);
      change(result.slots.neck);
      return checkSetup(result, ctx, over).filter((line) => line.startsWith('neck'));
    };
    expect(faults((slot) => { slot.reason.params.lists = 12; })).toEqual(['neck: Necklace of anguish is said to stand higher in 12 of 76 lists, and it does in 74 of 76']);
    expect(faults((slot) => { slot.pick.above = { ...slot.pick.above, ownedId: RUPTURE }; })[0]).toMatch(/^neck: Necklace of anguish is said to stand higher in 74 of 76 lists, and it does in 0 of 8$/);
    // The reason must be the one for it, and name the item it was worn for and its row.
    const silent = 'neck: Necklace of anguish is worn for Amulet of fury, and the reason does not say so';
    expect(faults((slot) => { slot.reason = reason('WIKI_TOP'); })).toContain(silent);
    expect(faults((slot) => { slot.reason.params.other = 'Amulet of glory'; })).toEqual([silent]);
    expect(faults((slot) => { slot.reason.params.row = 3; })).toEqual([silent]);
    expect(faults((slot) => { slot.reason.code = 'WIKI_RANK'; })).toContain(silent);
    for (const code of ['WIKI_ABOVE', 'HELD_BETTER']) expect(faults((slot) => { slot.reason.code = code; delete slot.pick.above; })).toContain('neck: Necklace of anguish is said to replace a listed item, and the pick names none');
    // What replaces a listed item is on no list itself, and the listed one is held.
    const alone = 'neck: Necklace of anguish is worn for Amulet of fury, and the list does not name the second alone, or it is not held';
    const naming = worn({ ...RANGED, neck: ['Necklace of anguish', 'Amulet of fury', 'Amulet of glory'] }, [TOXIC_BLOWPIPE]).call;
    expect(faults(() => {}, naming)).toContain(alone);
    const without = worn(RANGED, [TOXIC_BLOWPIPE, ANGUISH]).ctx;
    expect(checkSetup(structuredClone(sound), without, call)).toContain(alone);
    // The list names the fury in row 2, and not in row 3.
    expect(faults((slot) => { slot.pick.above = { ...slot.pick.above, row: 3 }; slot.reason.params.row = 3; })).toEqual(['neck: Necklace of anguish is worn for Amulet of fury, and the list does not name the second alone, or it is not held']);
    expect(faults((slot) => { delete slot.pick.above; })).toContain('neck: Necklace of anguish is said to replace a listed item, and the pick names none');
    expect(faults(() => {}, { ...call, wilderness: true })).toContain('neck: Necklace of anguish takes the place of Amulet of fury, in a setup for the Wilderness');
    expect(faults(() => {}, { ...call, activity: { ...call.activity, skilling: true } })).toEqual(['neck: Necklace of anguish takes the place of Amulet of fury, in a setup for a skilling activity']);
    expect(faults(() => {}, { ...call, variant: { ...call.variant, style: 'Tank' } })).toEqual(['neck: Necklace of anguish takes the place of Amulet of fury, in a table with a purpose of its own']);
    // A higher row it is said to be counted for is in the list, above the pick, and the count is that one's.
    const through = (changes) => faults((slot) => { Object.assign(slot.reason.params, { through: 'Necklace of rupture', throughRow: 1, lists: 20, shared: 20, ...changes }); });
    const by = 'neck: Necklace of anguish is worn for Amulet of fury by what the list places higher, and';
    expect(through({})).toEqual([`${by} it stands above Necklace of rupture in 0 of 8 lists, not in 20 of 20`, `${by} it stands above Necklace of rupture in 0 of 8 lists alone`]);
    expect(through({ through: 'Amulet of glory', throughRow: 3 })).toEqual([`${by} the list names no Amulet of glory above it`]);
    // A bonus it is said to be worn for.
    expect(faults((slot) => { slot.reason = reason('HELD_BETTER', { other: 'Amulet of fury', row: 2, of: 3, metric: 'ranged strength', value: 5, than: 0 }); }))
      .toEqual(expect.arrayContaining(['neck: Necklace of anguish is worn for Amulet of fury by its bonuses, and 76 lists name both, 2 of them the second higher']));
    // A fill is held to what holds for both.
    const filled = worn({ weapon: ['Abyssal whip'], shield: ['Avernic defender'] }, [ABYSSAL_WHIP, DRAGONFIRE_SHIELD, DRAGON_DEFENDER], { label: 'Melee' });
    const result = buildSetup(filled.ctx, filled.call, 'bank');
    expect(checkSetup(result, filled.ctx, { ...filled.call, variant: { ...filled.call.variant, style: 'Wilderness Slayer' } }).filter((line) => line.startsWith('shield')))
      .toEqual(['shield: Dragon defender takes the place of Dragonfire shield, in a setup for the Wilderness']);
    // It names an item this setup can use, and the lists are as many, and as clear, as a fill asks for.
    const fill = (change, tables = null) => {
      const changed = structuredClone(result);
      Object.assign(changed.slots.shield.reason.params, change);
      return checkSetup(changed, tables === null ? filled.ctx : { ...filled.ctx, gearOrder: ordered(tables) }, filled.call).filter((line) => line.startsWith('shield'));
    };
    const [above, below] = [['Dragon defender', 'Dragonfire shield'], ['Dragonfire shield', 'Dragon defender']].map((names) => (n) => lists(n, 'shield', ...names));
    expect(fill({ other: 'Rune defender' })).toEqual(['shield: Dragon defender is said to stand above Rune defender, which this setup cannot use']);
    expect(fill({ lists: 8, shared: 9 }, [...above(8), ...below(1)])).toEqual(['shield: Dragon defender fills the slot for Dragonfire shield, which the wiki places below it in 8 of 9 lists alone']);
    expect(fill({ lists: 9, shared: 9 }, above(9))).toEqual([]);
    expect(fill({ lists: 11, shared: 17 }, [...above(11), ...below(6)])).toEqual(['shield: Dragon defender fills the slot for Dragonfire shield, which the wiki places below it in 11 of 17 lists alone']);
    expect(fill({ lists: 12, shared: 18 }, [...above(12), ...below(6)])).toEqual([]);
  });
});
