// Conditions (amendment 7): the condition table with its sets resolved to item ids, the
// conditions read from wiki notes and remarks, whether a set is complete in a bank, and the
// three-valued answer to one condition. The table is the real one; the items, banks and
// monsters are the fixture slices.
import { describe, expect, it } from 'vitest';
import { buildWikiItemIndex, resolveName } from '../../../src/shared/items/wikiIndex.js';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildSetup } from '../../../src/shared/setup/buildSetup.js';
import {
  buildConditionIndex,
  conditionsFromText,
  enhancerNoteOf,
  enhancerNoted,
  evaluateCondition,
  namesSet,
  setStatus,
} from '../../../src/shared/setup/conditions.js';
import { fillCandidates } from '../../../src/shared/setup/select.js';
import { SKILL_KEYS } from '../../../src/shared/skills.js';
import {
  accountWith,
  activity,
  activityEnv,
  aliases,
  bank,
  callFor,
  conditionIndex,
  contextFor,
  equipment,
  groups,
  index,
  itemRows,
  mapping,
  monsterRows,
  ownershipOf,
  slayerParsedPage,
  syntheticActivity,
  syntheticPage,
  tables,
  variantNamed,
} from './data.js';

const WIKI = 'https://oldschool.runescape.wiki/w/';
const ascending = (ids) => [...ids].sort((a, b) => a - b);

// The gate sets as the condition index resolved them from the sets block of
// item-conditions.json at 18cba0a, before that block moved to equipment-sets.json (the set
// alternative plan, task 5): the label, the ids of each piece group by its slot, in the order of
// the pieces, and withWeapon. Pinned from that index at the start of the task.
const GATE_SETS_BEFORE = {
  void: {
    label: 'Void Knight',
    pieces: [
      ['hands', [8842, 20475, 24182, 26467, 27002, 33492, 33494]],
      ['body', [8839, 13072, 20465, 20467, 24177, 24178, 26463, 26469, 27000, 27003, 33476, 33478, 33480, 33482]],
      ['legs', [8840, 13073, 20469, 20471, 24179, 24180, 26465, 26471, 27001, 27004, 33484, 33486, 33488, 33490]],
      ['head', {
        melee: [11665, 20481, 24185, 26477, 27007, 33464, 33466],
        ranged: [11664, 20479, 24184, 26475, 27006, 33472, 33474],
        magic: [11663, 20477, 24183, 26473, 27005, 33468, 33470],
      }],
    ],
    withWeapon: [],
  },
  crystal: {
    label: 'crystal armour',
    pieces: [
      ['head', [23971, 23973, 27705, 27707, 27717, 27719, 27729, 27731, 27741, 27743, 27753, 27755, 27765, 27767, 27777, 27779, 33031, 33033]],
      ['body', [23975, 23977, 27697, 27699, 27709, 27711, 27721, 27723, 27733, 27735, 27745, 27747, 27757, 27759, 27769, 27771, 33023, 33025]],
      ['legs', [23979, 23981, 27701, 27703, 27713, 27715, 27725, 27727, 27737, 27739, 27749, 27751, 27761, 27763, 27773, 27775, 33027, 33029]],
    ],
    withWeapon: [23983, 25862, 25865, 25867, 25884, 25886, 25888, 25890, 25892, 25894, 25896, 33021],
  },
  dharok: {
    label: 'Dharok',
    pieces: [
      ['head', [4716, 4880, 4881, 4882, 4883, 4884]],
      ['body', [4720, 4892, 4893, 4894, 4895, 4896]],
      ['legs', [4722, 4898, 4899, 4900, 4901, 4902]],
      ['weapon', [4718, 4886, 4887, 4888, 4889, 4890]],
    ],
    withWeapon: [],
  },
  shayzien5: {
    label: 'tier-5 Shayzien',
    pieces: [['head', [13379]], ['body', [13381]], ['legs', [13380]], ['feet', [13378]], ['hands', [13377]]],
    withWeapon: [],
  },
};
// The fourteen sets of equipment-sets.json, in its order.
const SET_IDS = ['void', 'crystal', 'dharok', 'shayzien5', 'justiciar', 'obsidian', 'ahrim', 'karil', 'guthan', 'torag', 'verac', 'bloodMoon', 'blueMoon', 'eclipseMoon'];
const KARILS_COIF = 4732;
// Every id a wiki name stands for as a weapon, ascending.
const weaponIds = (...names) => ascending(names.flatMap((name) => resolveName(index(), groups(), name, 'weapon').itemIds));

describe('conditionIndex', () => {
  const rowIds = (id, conditions = conditionIndex()) => conditions.rowsOf(id).map((row) => row.id);

  it('Slayer helmet (i) is task headgear in every version', () => {
    // 11865 is the Nightmare Zone imbue, 25177 the Soul Wars one and 26674 the Emir's Arena one.
    for (const id of [11865, 25177, 26674]) {
      expect(conditionIndex().isTaskHeadgear(id), String(id)).toBe(true);
      expect(rowIds(id), String(id)).toEqual([1]);
    }
    expect(conditionIndex().rowsOf(11865)).toEqual([{
      id: 1,
      rule: 'A Slayer helmet only gives its bonus on a Slayer task.',
      condition: { t: 'onTask', source: 'table', sourceUrl: `${WIKI}Slayer_helmet` },
      effect: {
        melee: 'On your Slayer task this gives 16.67% accuracy and damage with melee.',
        rangedMagicImbued: 'On your Slayer task this gives 15% accuracy and damage with Ranged and Magic.',
      },
      validated: true,
    }]);
    // The plain helmet, and a Black mask with and without its charges.
    expect(rowIds(11864)).toEqual([1]);
    expect(rowIds(8901)).toEqual([2]);
    expect(rowIds(8921)).toEqual([2]);
    expect(rowIds(11774)).toEqual([2]);
    expect(conditionIndex().isTaskHeadgear(11774)).toBe(true);
  });

  it('a recolour reaches the row through its alias', () => {
    // The alias file sends 21264 (a purple slayer helmet) to 11864 and 19641 to 11865.
    expect(rowIds(21264)).toEqual([1]);
    expect(rowIds(19641)).toEqual([1]);
    expect(conditionIndex().isTaskHeadgear(21264)).toBe(true);

    // An alias of an alias, and an alias of an item whose row does not take aliases (row 3).
    const withAliases = buildWikiItemIndex({
      itemRows: itemRows(),
      equipment: equipment(),
      aliases: { ...aliases(), 900001: 900000, 900000: 11865, 900002: 12018 },
      mapping: mapping(),
    });
    const conditions = buildConditionIndex(tables().itemConditions, withAliases);

    expect(rowIds(900001, conditions)).toEqual([1]);
    expect(conditions.isTaskHeadgear(900001)).toBe(true);
    expect(rowIds(900002, conditions)).toEqual([]);
    expect(conditions.isSalve(900002)).toBe(false);
  });

  it('Salve amulet(ei) is a salve; Void ranger helm is a void piece; Crystal helm a crystal piece', () => {
    // 12018 is the Nightmare Zone imbue; the mid and late banks hold 26782.
    for (const id of [4081, 10588, 12017, 12018, 26782]) expect(conditionIndex().isSalve(id), String(id)).toBe(true);
    expect(conditionIndex().rowsOf(26782)).toEqual([{
      id: 3,
      rule: 'A Salve amulet only gives its bonus against undead monsters.',
      condition: { t: 'targetAttribute', attr: 'undead', source: 'table', sourceUrl: `${WIKI}Salve_amulet` },
      effect: null,
      validated: true,
    }]);
    expect(conditionIndex().isTaskHeadgear(26782)).toBe(false);

    expect(conditionIndex().setOf(11664)).toBe('void');
    expect(conditionIndex().rowsOf(11664)).toEqual([{
      id: 4,
      rule: 'Void Knight equipment only gives its set bonus when the gloves, a top, a robe and a helm are all worn.',
      condition: { t: 'setComplete', set: 'void', source: 'table', sourceUrl: `${WIKI}Void_Knight_equipment` },
      effect: null,
      validated: true,
    }]);
    expect(conditionIndex().setOf(23971)).toBe('crystal');
    expect(rowIds(23971)).toEqual([5]);
    // The inactive helm, and a recolour the alias file sends to the helm.
    expect(conditionIndex().setOf(23973)).toBe('crystal');
    expect(conditionIndex().setOf(27705)).toBe('crystal');
    expect(conditionIndex().setOf(4716)).toBe('dharok');
    expect(conditionIndex().setOf(4718)).toBe('dharok');
    expect(conditionIndex().setOf(13379)).toBe('shayzien5');
  });

  it('answers nothing for an item no row names', () => {
    // Abyssal whip, Rune crossbow, and an id nothing knows.
    for (const id of [4151, 9185, 999999]) {
      expect(conditionIndex().rowsOf(id)).toEqual([]);
      expect(conditionIndex().setOf(id)).toBeNull();
      expect(conditionIndex().isTaskHeadgear(id)).toBe(false);
      expect(conditionIndex().isSalve(id)).toBe(false);
    }
    // The bow of the crystal set is its weapon, not one of its pieces.
    expect(conditionIndex().setOf(25865)).toBeNull();
  });

  it('a weapon whose strength hangs on the monster carries its row, validated on its item pages', () => {
    // Lance, crossbow and wand of the dragon hunter; Arclight and its inactive copy; Emberlight;
    // a Keris and a partisan; a Bone staff; the Barronite mace; the Gadderhammer.
    const attributeOf = (id) => conditionIndex().rowsOf(id).map((row) => [row.id, row.condition.t, row.condition.attr]);
    expect([22978, 21012, 30070].map(attributeOf)).toEqual(Array.from({ length: 3 }, () => [[9, 'targetAttribute', 'dragon']]));
    expect([19675, 30305, 29589].map(attributeOf)).toEqual(Array.from({ length: 3 }, () => [[10, 'targetAttribute', 'demon']]));
    expect([10581, 25979].map(attributeOf)).toEqual(Array.from({ length: 2 }, () => [[11, 'targetAttribute', 'kalphite']]));
    expect(attributeOf(28796)).toEqual([[12, 'targetAttribute', 'rat']]);
    expect(attributeOf(25641)).toEqual([[13, 'targetAttribute', 'golem']]);
    expect(attributeOf(7668)).toEqual([[14, 'targetAttribute', 'shade']]);
    // The two ornamented crossbows reach the row through the alias file.
    expect(rowIds(25916)).toEqual([9]);
    expect(rowIds(25918)).toEqual([9]);

    expect(conditionIndex().rowsOf(22978)).toEqual([{
      id: 9,
      rule: 'A dragon hunter weapon only gives its bonus against dragons.',
      condition: { t: 'targetAttribute', attr: 'dragon', source: 'table', sourceUrl: `${WIKI}Dragon_hunter_lance` },
      effect: { any: 'Against dragons this gives extra accuracy and damage.' },
      validated: true,
    }]);
    // None of them is a salve or task headgear, and none a piece of a set.
    for (const id of [22978, 19675, 10581, 28796, 25641, 7668]) {
      expect(conditionIndex().isSalve(id), String(id)).toBe(false);
      expect(conditionIndex().isTaskHeadgear(id), String(id)).toBe(false);
      expect(conditionIndex().setOf(id), String(id)).toBeNull();
    }
  });

  it('every entry says whether its row is validated, and a row without the word is not', () => {
    // One item of each row: Slayer helmet, Black mask, Salve amulet, Void knight gloves, Crystal
    // helm, Dharok's helm, Shayzien helm (5); then Craw's bow of row 8 and the weapons of rows 9 to
    // 14. Every row of the shipped table is validated.
    const validated = (id, conditions = conditionIndex()) => conditions.rowsOf(id).map((row) => row.validated);
    for (const id of [11864, 8901, 4081, 8842, 23971, 4716, 13379, 22550, 22978, 19675, 10581, 28796, 25641, 7668]) {
      expect(validated(id), String(id)).toEqual([true]);
    }

    // Only the word `true` validates a row.
    const { rows } = tables().itemConditions;
    const planted = (value) => buildConditionIndex({
      ...tables().itemConditions,
      rows: rows.map((row) => (row.id === 9 ? { ...row, validated: value } : row)),
    }, index());
    expect(validated(22978, planted(true))).toEqual([true]);
    expect(validated(22978, planted(undefined))).toEqual([false]);
    expect(validated(22978, planted('true'))).toEqual([false]);
    expect(validated(22978, planted(1))).toEqual([false]);
  });

  it('rows and sets are resolved by equipment name', () => {
    const { rows } = tables().itemConditions;
    const pieceNames = Object.values(tables().equipmentSets.sets).flatMap((set) => [
      ...set.pieces.flatMap((piece) => piece.anyOf ?? Object.values(piece.byClass).flat()),
      ...(set.companion?.anyOf ?? []),
      ...(set.enhancer?.anyOf ?? []),
    ]);
    for (const name of [...rows.flatMap((row) => row.items), ...pieceNames]) {
      expect(index().equipmentIdsOfName(name).length, name).toBeGreaterThan(0);
    }

    // The wiki's spelling of the recoil-imbued ring is no equipment name: equipment.json calls
    // every imbue "Ring of suffering (i)". A row written in the wiki's spelling reaches no id.
    const planted = {
      ...tables().itemConditions,
      rows: [{ id: 1, items: ['Ring of suffering (ri)'], withAliases: true, condition: { t: 'onTask' }, effect: null, source: `${WIKI}Test` }],
    };
    const conditions = buildConditionIndex(planted, index());
    const ring = resolveName(index(), groups(), 'Ring of suffering (ri)', 'ring');

    expect(ring.itemIds).toContain(20657);
    for (const id of ring.itemIds) expect(conditions.rowsOf(id), String(id)).toEqual([]);
  });

  it('an id without a row or an alias has the rows of its page', () => {
    // 33480 is "Elite void top (l) (broken)": no equipment row, no alias. Its page is Elite void top.
    expect(index().hasRowOrAlias(33480)).toBe(false);
    expect(index().pageBaseId(33480)).toBe(13072);
    expect(rowIds(33480)).toEqual([4]);
    expect(conditionIndex().setOf(33480)).toBe('void');
  });

  it('holds every set with the ids of its piece groups', () => {
    const { sets } = conditionIndex();

    expect(Object.keys(sets)).toEqual(['void', 'crystal', 'dharok', 'shayzien5']);
    expect(sets.shayzien5).toEqual({
      label: 'tier-5 Shayzien',
      pieces: [
        { slot: 'head', names: ['Shayzien helm (5)'], ids: [13379] },
        { slot: 'body', names: ['Shayzien body (5)'], ids: [13381] },
        { slot: 'legs', names: ['Shayzien greaves (5)'], ids: [13380] },
        { slot: 'feet', names: ['Shayzien boots (5)'], ids: [13378] },
        { slot: 'hands', names: ['Shayzien gloves (5)'], ids: [13377] },
      ],
      withWeapon: [],
    });
    // Every version of a Dharok's piece: undamaged, 100, 75, 50, 25 and 0.
    expect(sets.dharok.label).toBe('Dharok');
    expect(sets.dharok.pieces.map((piece) => [piece.slot, piece.ids])).toEqual([
      ['head', [4716, 4880, 4881, 4882, 4883, 4884]],
      ['body', [4720, 4892, 4893, 4894, 4895, 4896]],
      ['legs', [4722, 4898, 4899, 4900, 4901, 4902]],
      ['weapon', [4718, 4886, 4887, 4888, 4889, 4890]],
    ]);
    // Crystal bow 23983, Bow of Faerdhinen 25862 (inactive) and 25865, and the corrupted bow
    // 25867 with the nine recolours the alias file sends to it.
    expect(sets.crystal.label).toBe('crystal armour');
    expect(sets.crystal.withWeapon).toEqual([23983, 25862, 25865, 25867, 25884, 25886, 25888, 25890, 25892, 25894, 25896, 33021]);
    // A crystal piece counts in every colour: the alias file sends eight recolours to the helm.
    expect(sets.crystal.pieces[0].ids).toEqual(expect.arrayContaining([23971, 23973, 27705, 33031]));
  });

  it('gives the helm of the Void set one list per combat class', () => {
    const { pieces, label } = conditionIndex().sets.void;
    const [gloves, top, robe, helm] = pieces;

    expect(label).toBe('Void Knight');
    expect(gloves).toMatchObject({ slot: 'hands', names: ['Void knight gloves'] });
    // In the order of the sets table: Elite before plain.
    expect(top).toMatchObject({ slot: 'body', names: ['Elite void top', 'Void knight top'] });
    expect(robe).toMatchObject({ slot: 'legs', names: ['Elite void robe', 'Void knight robe'] });
    expect(helm.slot).toBe('head');
    expect(helm.names).toEqual({ melee: ['Void melee helm'], ranged: ['Void ranger helm'], magic: ['Void mage helm'] });
    // Normal, broken, locked, and the two ornamented copies the alias file knows.
    expect(helm.byClass.melee).toEqual(expect.arrayContaining([11665, 20481, 24185]));
    expect(helm.byClass.ranged).toEqual(expect.arrayContaining([11664, 20479, 24184, 26475, 27006]));
    expect(helm.byClass.magic).toEqual(expect.arrayContaining([11663, 20477, 24183]));
    expect(helm.byClass.ranged).not.toContain(11665);
    // The copies that have neither a row nor an alias stand with their page: both locked and
    // broken Elite void tops, and the two of the Void knight top.
    expect(top.ids).toEqual(expect.arrayContaining([8839, 13072, 24177, 24178, 33476, 33478, 33480, 33482]));
    for (const piece of [gloves, top, robe]) expect(piece.ids).toEqual(ascending(piece.ids));
  });

  it('builds an empty index from a table that is none', () => {
    for (const table of [null, undefined, {}, { rows: 'x' }, { rows: [null, { id: 9 }] }]) {
      for (const sets of [null, undefined, {}, { sets: [] }, { sets: { odd: null } }]) {
        const conditions = buildConditionIndex(table, index(), sets);

        expect(conditions.rowsOf(11865)).toEqual([]);
        expect(conditions.setOf(11664)).toBeNull();
        expect(conditions.setsOf(11664)).toEqual([]);
        expect(conditions.isTaskHeadgear(11865)).toBe(false);
        expect(conditions.sets).toEqual({});
        expect(conditions.allSets).toEqual({});
      }
    }
  });

  it('conditions: the gate sets resolve to the same ids, labels and withWeapon as before', () => {
    const { sets } = conditionIndex();
    const shapeOf = (set) => ({
      label: set.label,
      pieces: set.pieces.map((piece) => [piece.slot, piece.byClass ?? piece.ids]),
      withWeapon: set.withWeapon,
    });

    expect(Object.keys(sets)).toEqual(['void', 'crystal', 'dharok', 'shayzien5']);
    expect(Object.fromEntries(Object.entries(sets).map(([id, set]) => [id, shapeOf(set)]))).toEqual(GATE_SETS_BEFORE);
    // The corrupted bow (25867, with the nine recolours the alias file sends to it) is no name of
    // the sets table: it comes with the Bow of Faerdhinen through the table of equivalents (D14).
    expect(tables().equipmentSets.sets.crystal.companion.anyOf).not.toContain('Bow of Faerdhinen (c)');
    expect(conditionIndex().setWeaponOf(25867)).toBe('crystal');
    // Without that table the companion is its own names alone: Crystal bow 23983, Bow of
    // Faerdhinen 25862 (inactive) and 25865.
    const bare = buildConditionIndex(tables().itemConditions, index(), tables().equipmentSets);
    expect(bare.sets.crystal.withWeapon).toEqual([23983, 25862, 25865]);
    expect(bare.setWeaponOf(25867)).toBeNull();
    // The pieces are the same with or without it.
    expect(bare.sets.crystal.pieces).toEqual(sets.crystal.pieces);
  });

  it('conditions: allSets holds the fourteen; setOf answers for gate pieces alone; setsOf names Karil\'s coif\'s set', () => {
    const { allSets, sets } = conditionIndex();

    expect(Object.keys(allSets)).toEqual(SET_IDS);
    expect(SET_IDS.filter((id) => allSets[id].kind === 'gate')).toEqual(Object.keys(sets));
    // A gate set has the pieces of `sets`, and its companion is what `sets` calls withWeapon.
    for (const id of Object.keys(sets)) {
      expect(allSets[id].pieces, id).toEqual(sets[id].pieces);
      expect(allSets[id].companion?.ids ?? [], id).toEqual(sets[id].withWeapon);
      expect(allSets[id].label, id).toBe(sets[id].label);
    }

    // Karil's, a bonus set: its pieces in every version (undamaged, 100, 75, 50, 25 and 0, the
    // alias file sending the five worn ones to the item), the Amulet of the Damned (12851 full,
    // 12853) as its enhancer, and the first source, the page of its first quote.
    expect(allSets.karil).toEqual({
      id: 'karil',
      label: 'Karil',
      tabLabel: "Karil's",
      kind: 'bonus',
      styles: ['ranged'],
      pieces: [
        { slot: 'head', names: ["Karil's coif"], ids: [4732, 4928, 4929, 4930, 4931, 4932] },
        { slot: 'body', names: ["Karil's leathertop"], ids: [4736, 4940, 4941, 4942, 4943, 4944] },
        { slot: 'legs', names: ["Karil's leatherskirt"], ids: [4738, 4946, 4947, 4948, 4949, 4950] },
        { slot: 'weapon', names: ["Karil's crossbow"], ids: [4734, 4934, 4935, 4936, 4937, 4938] },
      ],
      companion: null,
      enhancer: { slot: 'neck', names: ['Amulet of the Damned'], ids: [12851, 12853], sourceUrl: `${WIKI}Amulet_of_the_Damned` },
      clashes: ['taskHeadgear'],
      effect: { any: "Tainted Shot: Successful ranged attacks have a 25% chance of lowering the enemy's Agility level by 20%." },
      enhancedEffect: '25% chance of hitting twice with one attack. The second hit will deal half the damage of the first hit.',
      upgrade: null,
      sourceUrl: `${WIKI}Barrows_equipment`,
    });
    // The Elite pieces of Void, the upgrade of two of its pieces, with the page their line is on.
    const { upgrade } = allSets.void;
    expect(upgrade).toMatchObject({ label: 'Elite Void Knight', sourceUrl: `${WIKI}Elite_Void_Knight_equipment` });
    expect(upgrade.pieces.map(({ slot, names }) => [slot, names])).toEqual([['body', ['Elite void top']], ['legs', ['Elite void robe']]]);
    expect(upgrade.pieces[0].ids).toContain(13072);
    expect(upgrade.pieces[0].ids).not.toContain(8839);
    expect(Object.keys(upgrade.effect.byClass)).toEqual(['ranged', 'magic']);
    // Obsidian's companions: Toktz-xil-ak 6523, Toktz-xil-ek 6525, Tzhaar-ket-em 6527 and
    // Tzhaar-ket-om 6528, with 23235, the (t) the alias file sends to the maul.
    expect(allSets.obsidian.companion).toEqual({
      slot: 'weapon', names: ['Toktz-xil-ak', 'Toktz-xil-ek', 'Tzhaar-ket-em', 'Tzhaar-ket-om'], ids: [6523, 6525, 6527, 6528, 23235],
    });
    expect(allSets.crystal.companion).toEqual({ slot: 'weapon', names: ['Bow of Faerdhinen', 'Crystal bow'], ids: sets.crystal.withWeapon });
    // The effect by class of Void, and the source of a set read from one page.
    expect(Object.keys(allSets.void.effect.byClass)).toEqual(['melee', 'ranged', 'magic']);
    expect(allSets.void.sourceUrl).toBe(`${WIKI}Void_Knight_equipment`);
    expect(allSets.justiciar).toMatchObject({ kind: 'bonus', styles: ['melee'], companion: null, enhancer: null, enhancedEffect: null, sourceUrl: `${WIKI}Justiciar_armour` });

    // setOf answers for the pieces of a gate set alone; a bonus piece stays an item of its own.
    expect(conditionIndex().setOf(KARILS_COIF)).toBeNull();
    expect(conditionIndex().setOf(4940)).toBeNull();
    expect(conditionIndex().setOf(11664)).toBe('void');
    // setsOf names every set the id is a piece of, gate or bonus.
    expect(conditionIndex().setsOf(KARILS_COIF)).toEqual(['karil']);
    expect(conditionIndex().setsOf(4932)).toEqual(['karil']);
    expect(conditionIndex().setsOf(11664)).toEqual(['void']);
    // A broken copy that stands with its page: 33480, the locked and broken Elite void top.
    expect(conditionIndex().setsOf(33480)).toEqual(['void']);
    // A companion, an enhancer and an item of no set are pieces of none.
    for (const id of [25865, 6528, 12851, 4151]) expect(conditionIndex().setsOf(id), String(id)).toEqual([]);
    expect(conditionIndex().setWeaponOf(6528)).toBeNull();
  });
});

describe('conditionsFromText', () => {
  const CATEGORIES = ['Blue Dragons', 'Bosses', 'Fire Giants', 'Fossil Island Wyverns', 'Ice Giants', 'Kalphite', 'Spiders', 'Wyrms', 'Zombies'];
  const env = (more = {}) => ({
    namesOnTable: () => null,
    category: null,
    categories: CATEGORIES,
    resolve: (name) => resolveName(index(), groups(), name, 'weapon'),
    ...more,
  });
  // The one condition a text gives.
  const read = (text, more, source = 'footnote') => {
    const conditions = conditionsFromText(text, source, env(more));
    expect(conditions, text).toHaveLength(1);
    return conditions[0];
  };

  it("a condition from a note carries the note's text, whichever row matched", () => {
    expect(read('Only on a slayer task')).toEqual({ t: 'onTask', source: 'footnote', text: 'Only on a slayer task' });
    expect(read('Set to crush')).toEqual({ t: 'text', source: 'footnote', text: 'Set to crush' });
    expect(read('if using a crossbow', {}, 'annotation')).toEqual({
      t: 'withWeapon',
      category: ['Crossbow'],
      source: 'annotation',
      text: 'if using a crossbow',
    });
  });

  it.each([
    'Only on a slayer task',
    '(on task)',
    'on task',
    'task only',
    'if on task',
    'If on a Slayer task',
    'Only while on a Slayer task.',
    'When assigned as a Slayer task',
    'Only when on slayer task. Adjust risk accordingly.',
    'on Slayer tasks',
    'On task only',
    'Only use with a Slayer task.',
    'If on a slayer task to kill this monster',
    'While on slayer task',
    'Only if on a Zulrah boss slayer task',
  ])('"%s" is a task condition', (text) => {
    expect(read(text)).toEqual({ t: 'onTask', source: 'footnote', text });
    expect(read(text, { item: { taskHeadgear: true, sets: [] } }).t).toBe('onTask');
  });

  it('the word "task" alone is no task condition', () => {
    // It needs one of on, while, when, if, only, assigned next to it.
    expect(read('Extends the task').t).toBe('text');
    expect(read('Best in slot for this taskmaster on Mondays').t).toBe('text');
    expect(read('Set to crush only').t).toBe('text');
  });

  it('a task condition names the Slayer category its text names', () => {
    expect(read('Only on a Wyrm slayer task').category).toBe('Wyrms');
    expect(read('only on Fossil island wyvern task').category).toBe('Fossil Island Wyverns');
    expect(read('on kalphite task only').category).toBe('Kalphite');
    // "boss" is not the category "Bosses", which says nothing about the monster.
    expect(read('On a spider or boss slayer task').category).toBe('Spiders');
    expect(read('Only on a bosses task')).not.toHaveProperty('category');
    // Without a category in the text: the activity's own, when it has one.
    expect(read('on task', { category: 'Trolls' }).category).toBe('Trolls');
    expect(read('Only on a Wyrm slayer task', { category: 'Trolls' }).category).toBe('Wyrms');
    expect(read('on task')).not.toHaveProperty('category');
    expect(read('Only on a Wyrm slayer task', { categories: [] })).not.toHaveProperty('category');
    // The longer category is the one that is named: a wyvern of Fossil Island is no "Wyvern".
    const nested = { categories: ['Wyverns', 'Fossil Island Wyverns'] };
    expect(read('only on Fossil island wyvern task', nested).category).toBe('Fossil Island Wyverns');
    expect(read('only on a wyvern task', nested).category).toBe('Wyverns');
  });

  it('a text that names several categories names none', () => {
    // Vorkath is a blue dragon and a zombie: either task counts, so no single one is asked for.
    const vorkath = 'DPS is slightly higher in max melee gear. Only on a blue dragon, zombie, or Vorkath slayer task.';
    expect(read(vorkath)).toEqual({ t: 'onTask', source: 'footnote', text: vorkath });

    const titans = 'If on a Fire giant or Ice giant task, will work against the respective boss only';
    expect(read(titans)).toEqual({ t: 'onTask', source: 'footnote', text: titans });
    expect(read(titans, { category: 'Trolls' }).category).toBe('Trolls');
  });

  it.each([
    // Each of these holds the word "task" and one of on, when, if, only, and stands on an item
    // that is no Slayer helmet: an amulet, gloves, a weapon, a bracelet. None of them says that
    // its item only works on a Slayer task; two say the opposite.
    'Downgrade to an amulet of glory if bringing a Slayer helmet (i) on task.',
    'Players might want to extend their Cerberus tasks by using or switching to a Bracelet of slaughter when the boss is almost dead.',
    'Soulreaper axe has similar dps to Emberlight in Bandos/Oathplate-tier gear on-task but is worse in max melee and off-task.',
    'If the player wishes to complete the task as quickly as possible, swap to just before finishing each kill.',
    'With bloodmoon set effect, when fighting off-task',
    'If on task, or have 8 ranged strength aside from BP & darts, even Amethyst Darts surpass Bowfa/Crystal',
    'With set effect, off-task. On a slayer task, using a Slayer helm and a slash weapon is superior',
    'DPS is slightly higher in max melee gear. Only on a blue dragon, zombie, or Vorkath slayer task.',
  ])('"%s" is a task condition only on task headgear', (text) => {
    const other = { item: { taskHeadgear: false, sets: [] } };
    expect(read(text, other)).toEqual({ t: 'text', source: 'footnote', text });
    // Whoever cannot say what the item is gets the plain reading of the words.
    expect(read(text).t).toBe('onTask');
  });

  it('reads the four sets', () => {
    expect(read('Requires full Void Knight equipment')).toMatchObject({ t: 'setComplete', set: 'void' });
    expect(read('With full void')).toMatchObject({ t: 'setComplete', set: 'void' });
    expect(read('With full Elite Void.')).toMatchObject({ t: 'setComplete', set: 'void' });
    expect(read('Only use with the full set of Void knight armour.')).toMatchObject({ t: 'setComplete', set: 'void' });
    expect(read('full Dharok')).toMatchObject({ t: 'setComplete', set: 'dharok' });
    expect(read("With full Dharok's equipment. Only if Hitpoints level is above 85.")).toMatchObject({ t: 'setComplete', set: 'dharok' });
    expect(read('full Shayzien')).toMatchObject({ t: 'setComplete', set: 'shayzien5' });
    expect(read("Full tier-5 Shayzien armour will nullify the shamans' acid.")).toMatchObject({ t: 'setComplete', set: 'shayzien5' });
    expect(read('Requires full Void Knight equipment')).toEqual({
      t: 'setComplete',
      set: 'void',
      source: 'footnote',
      text: 'Requires full Void Knight equipment',
    });
    // Whole words: a voidwaker is no Void.
    expect(read('Use the full voidwaker special').t).toBe('text');
  });

  it('full crystal asks for the set and for one of its bows', () => {
    // Crystal bow 23983 with its two other versions, Bow of Faerdhinen 25862 and 25865, and the
    // corrupted bow with its recolours, which counts as the Bow of Faerdhinen.
    const bows = [23983, 23985, 24123, 25862, 25865, 25867, 25884, 25886, 25888, 25890, 25892, 25894, 25896, 33021];
    expect(weaponIds('Crystal bow', 'Bow of Faerdhinen')).toEqual(bows);

    for (const text of ['Only with full crystal', 'Only with a full set of crystal armour.', 'Quiver or Crystal set']) {
      expect(read(text), text).toEqual({
        t: 'all',
        of: [{ t: 'setComplete', set: 'crystal' }, { t: 'withWeapon', anyOf: bows }],
        source: 'footnote',
        text,
      });
    }
    // Without a lookup for the bows the set alone is asked for.
    expect(conditionsFromText('Only with full crystal', 'footnote', {})).toEqual([
      { t: 'setComplete', set: 'crystal', source: 'footnote', text: 'Only with full crystal' },
    ]);
  });

  it('a set is read only on an item of that set, when the caller can say', () => {
    // "Quiver or Crystal set" stands on a blessing, and the second note on a blowpipe.
    const blowpipe = 'Blowpipe outperforms full crystal + bow of Faerdhinen setup only with full masori and amethyst or dragon darts.';
    const other = { item: { taskHeadgear: false, sets: [] } };
    expect(read('Quiver or Crystal set', other)).toEqual({ t: 'text', source: 'footnote', text: 'Quiver or Crystal set' });
    expect(read(blowpipe, other).t).toBe('text');
    expect(read('With full void', other).t).toBe('text');

    const crystalPiece = { item: { taskHeadgear: false, sets: ['crystal'] } };
    expect(read('Only with full crystal', crystalPiece).t).toBe('all');
    expect(read('With full void', crystalPiece).t).toBe('text');
    expect(read('full Dharok', { item: { taskHeadgear: false, sets: ['dharok'] } }).t).toBe('setComplete');
    expect(read('full Shayzien', { item: { taskHeadgear: false, sets: ['shayzien5'] } }).t).toBe('setComplete');
    // A row that may not match leaves the text to the rows after it.
    expect(read('full void, only on task', { item: { taskHeadgear: false, sets: ['void'] } }).t).toBe('setComplete');
    expect(read('With full void if using a crossbow', other)).toMatchObject({ t: 'withWeapon', category: ['Crossbow'] });
  });

  it('reads the weapon an item is meant for', () => {
    expect(read('if using a crossbow')).toMatchObject({ t: 'withWeapon', category: ['Crossbow'] });
    expect(read('if using crossbows')).toMatchObject({ t: 'withWeapon', category: ['Crossbow'] });
    expect(read('Only with a bow.')).toMatchObject({ t: 'withWeapon', category: ['Bow'] });
    expect(read('only with Twisted bow')).toMatchObject({ t: 'withWeapon', anyOf: [20997] });
    expect(read('If using a Twisted bow')).toMatchObject({ t: 'withWeapon', anyOf: [20997] });
    // Charged 12926, empty 12924, and the two blazing copies the alias file knows.
    expect(read('only with blowpipe')).toMatchObject({ t: 'withWeapon', anyOf: [12924, 12926, 28687, 28688] });
    expect(read('if using a toxic blowpipe')).toMatchObject({ t: 'withWeapon', anyOf: [12924, 12926, 28687, 28688] });
    expect(read('only if bringing a two-handed weapon')).toMatchObject({ t: 'withWeapon', hands: 2 });
    expect(read('If using a 1-handed weapon')).toMatchObject({ t: 'withWeapon', hands: 1 });
    expect(read('if using one-handed weapon')).toMatchObject({ t: 'withWeapon', hands: 1 });
    expect(read('Only when using a crossbow')).toMatchObject({ t: 'withWeapon', category: ['Crossbow'] });

    // Nothing but what the text gives: a category asks for no id and no number of hands.
    expect(read('if using a crossbow')).toEqual({ t: 'withWeapon', category: ['Crossbow'], source: 'footnote', text: 'if using a crossbow' });
    expect(read('only with Twisted bow')).toEqual({ t: 'withWeapon', anyOf: [20997], source: 'footnote', text: 'only with Twisted bow' });
  });

  it('reads a weapon of the same table by its name', () => {
    const asked = [];
    const namesOnTable = (name) => {
      asked.push(name);
      return name === 'rune crossbow' ? resolveName(index(), groups(), 'Rune crossbow', 'weapon') : null;
    };

    // The ids of the name on the table, not every crossbow.
    expect(read('if using a rune crossbow', { namesOnTable })).toEqual({
      t: 'withWeapon',
      anyOf: weaponIds('Rune crossbow'),
      source: 'footnote',
      text: 'if using a rune crossbow',
    });
    expect(asked).toEqual(['rune crossbow']);
    // A weapon the table does not list is still a weapon by its name.
    expect(read('If using Inquisitor\'s mace.')).toMatchObject({ t: 'withWeapon', anyOf: weaponIds("Inquisitor's mace") });
  });

  it('a single word is a weapon only when the table lists it', () => {
    // "Staff", "Scythe" and "Harpoon" are also the names of plain items; in a note they are kinds
    // of weapons. This lookup would find an item for any name.
    const looked = [];
    const resolve = (name) => {
      looked.push(name);
      return { wikiName: name, kind: 'item', itemIds: [1379], exactIds: [1379], displayId: 1379, slotOk: true };
    };

    for (const text of ['if using a staff', 'If using a scythe', 'only with a harpoon', 'if using Voidwaker']) {
      expect(read(text, { resolve }), text).toEqual({ t: 'text', source: 'footnote', text });
    }
    expect(looked).toEqual([]);
    expect(read('if using a magic staff', { resolve })).toMatchObject({ t: 'withWeapon', anyOf: [1379] });
    expect(looked).toEqual(['magic staff']);

    // On the table's own weapon list the word is that item.
    const namesOnTable = (name) => (name === 'voidwaker' ? resolveName(index(), groups(), 'Voidwaker', 'weapon') : null);
    expect(read('if using Voidwaker', { resolve, namesOnTable })).toMatchObject({ t: 'withWeapon', anyOf: weaponIds('Voidwaker') });
  });

  it('reads a list of weapons as alternatives', () => {
    const three = 'Only if bringing a bow of Faerdhinen, toxic blowpipe, or crystal bow.';
    expect(read(three)).toEqual({
      t: 'withWeapon',
      anyOf: weaponIds('Bow of Faerdhinen', 'Toxic blowpipe', 'Crystal bow'),
      source: 'footnote',
      text: three,
    });
    expect(read('if using twisted bow or magic shortbow (i)').anyOf).toEqual(weaponIds('Twisted bow', 'Magic shortbow (i)'));
    expect(read('If using crystal bow/Bow of Faerdhinen').anyOf).toEqual(weaponIds('Crystal bow', 'Bow of Faerdhinen'));
    expect(read('if using a crossbow or a twisted bow')).toMatchObject({ t: 'withWeapon', category: ['Crossbow'], anyOf: [20997] });
    expect(read('if using a bow or a crossbow')).toMatchObject({ t: 'withWeapon', category: ['Bow', 'Crossbow'] });
    // One-handed or two-handed is every weapon: that asks for nothing.
    expect(read('if using a one-handed weapon or a two-handed weapon').t).toBe('text');
  });

  it.each([
    // One of the alternatives is no weapon, so the list cannot be read as "one of these weapons".
    "Only when using bow of Faerdhinen, toxic blowpipe, or Dizana's quiver",
    'If using a blowpipe or other weapon that does not consume ammunition from the ammo slot',
    'If using the Serpentine helm, antipoisons are not needed as you will be immune to poison.',
    'If using a bow of Faerdhinen, ensure all pieces are protected equipment',
    'If using Voidwaker/Claws',
    'If using a slash weapon',
    'If using Blood Barrage.',
    'Only with Crystal armour',
    'If using full set',
    'Only with spec weapon',
    // The words stand in the middle of a sentence about something else.
    'When using a two-handed weapon, it is advisable to bring a one-handed weapon if using the spectral spirit shield as it cannot be worn with a two-handed weapon.',
    // A remark that begins with a separating sign is the rest of the cell: "or nothing, if …".
    '/ None if using a two-handed weapon',
    '/ See Melee',
  ])('"%s" stays text', (text) => {
    expect(read(text)).toEqual({ t: 'text', source: 'footnote', text });
  });

  it('reads the Elite Kourend diary', () => {
    expect(read('Elite Kourend')).toEqual({ t: 'diary', area: 'Kourend & Kebos', tier: 'elite', source: 'footnote', text: 'Elite Kourend' });
    expect(read('After completing the elite Kourend & Kebos Achievement diary')).toMatchObject({ t: 'diary', tier: 'elite' });
    expect(read('Use only with the Elite Kourend diary else you will take constant damage')).toMatchObject({ t: 'diary', tier: 'elite' });
  });

  it('the first matching row wins', () => {
    expect(read('full void, only on task').t).toBe('onTask');
    // A set before a weapon, a weapon before the diary.
    expect(read('Only with full void, better than 1% magic damage bonus gear').t).toBe('setComplete');
    expect(read('if using a crossbow. Elite Kourend').t).toBe('withWeapon');
  });

  it('gives no condition for a text that is none', () => {
    for (const text of ['', '   ', null, undefined, 12]) expect(conditionsFromText(text, 'footnote', env())).toEqual([]);
    // An env that lacks a lookup reads what it can.
    expect(conditionsFromText('on task', 'annotation', {})).toEqual([{ t: 'onTask', source: 'annotation', text: 'on task' }]);
    expect(conditionsFromText('only with Twisted bow', 'annotation', undefined)).toEqual([{ t: 'text', source: 'annotation', text: 'only with Twisted bow' }]);
  });
});

describe('setStatus', () => {
  const { sets } = conditionIndex();
  const holding = (items, manual) => ownershipOf(accountWith({ bank: items, manual }));
  // The late bank with some ids taken out and others put in.
  const late = ({ without = [], and = [] } = {}) => [
    ...bank('late').filter((item) => !without.includes(item.id)),
    ...and.map((id) => ({ id, qty: 1 })),
  ];

  it('the late bank has void for every class', () => {
    const owned = holding(bank('late'));

    for (const cls of ['melee', 'ranged', 'magic', 'mixed', null]) {
      const status = setStatus(sets.void, owned, cls);
      expect(status.complete, String(cls)).toBe(true);
      expect(status.missing, String(cls)).toEqual([]);
    }
    // Elite void top 13072, Elite void robe 13073, Void knight gloves 8842, Void ranger helm 11664.
    const { bySlot } = setStatus(sets.void, owned, 'ranged');
    expect(Object.keys(bySlot).sort()).toEqual(['body', 'hands', 'head', 'legs']);
    expect(bySlot.head).toMatchObject({ ownedId: 11664, cls: 'usable', marked: false });
    expect(bySlot.body.ownedId).toBe(13072);
    expect(bySlot.legs.ownedId).toBe(13073);
    expect(bySlot.hands.ownedId).toBe(8842);
    // For a mixed setup any helm counts: the first that is found.
    expect([11663, 11664, 11665]).toContain(setStatus(sets.void, owned, 'mixed').bySlot.head.ownedId);
  });

  it("void without a helm of the variant's class is incomplete", () => {
    const owned = holding(late({ without: [11664] }));

    expect(setStatus(sets.void, owned, 'ranged')).toMatchObject({ complete: false, missing: ['Void ranger helm'] });
    expect(setStatus(sets.void, owned, 'ranged').bySlot).not.toHaveProperty('head');
    expect(setStatus(sets.void, owned, 'melee').complete).toBe(true);
    expect(setStatus(sets.void, owned, 'magic').complete).toBe(true);
    expect(setStatus(sets.void, owned, 'mixed').complete).toBe(true);
    expect(setStatus(sets.void, owned, null).complete).toBe(true);
    // Without any helm a mixed setup misses "a helm"; the group is named by its first.
    const noHelm = holding(late({ without: [11663, 11664, 11665] }));
    expect(setStatus(sets.void, noHelm, 'mixed')).toMatchObject({ complete: false, missing: ['Void melee helm'] });
  });

  it('a broken piece does not count', () => {
    // 20481 is the broken Void melee helm.
    const owned = holding(late({ without: [11665], and: [20481] }));

    expect(owned.find({ itemIds: [20481] }).cls).toBe('broken');
    expect(setStatus(sets.void, owned, 'melee')).toMatchObject({ complete: false, missing: ['Void melee helm'] });
    expect(setStatus(sets.void, owned, 'ranged').complete).toBe(true);
  });

  it('a piece marked as unusable does not count', () => {
    const owned = holding(bank('late'), { unusable: [8842] });

    expect(setStatus(sets.void, owned, 'ranged')).toMatchObject({ complete: false, missing: ['Void knight gloves'] });
  });

  it('an inactive crystal piece counts', () => {
    // 23973 is the inactive Crystal helm.
    const owned = holding(late({ without: [23971], and: [23973] }));
    const status = setStatus(sets.crystal, owned, 'ranged');

    expect(status.complete).toBe(true);
    expect(status.bySlot.head).toMatchObject({ ownedId: 23973, cls: 'uncharged' });
    expect(setStatus(sets.crystal, holding(late({ without: [23971] })), 'ranged')).toMatchObject({
      complete: false,
      missing: ['Crystal helm'],
    });
  });

  it('is incomplete while the bank is unknown', () => {
    // The pieces are worn, but what the bank holds was never synced.
    const worn = ownershipOf(accountWith({ equipment: bank('late') }));
    const status = setStatus(sets.void, worn, 'ranged');

    expect(worn.bankKnown).toBe(false);
    expect(status.complete).toBe(false);
    // Nothing is called missing while the bank was not looked at.
    expect(status.missing).toEqual([]);
    expect(setStatus(sets.dharok, ownershipOf(accountWith({})), null)).toEqual({ complete: false, missing: [], bySlot: {} });
  });

  it('the edge bank has no complete set', () => {
    const owned = holding(bank('edge'));

    // Held: the helm (4716) and a platebody at 0 (4896), which is broken.
    const dharok = setStatus(sets.dharok, owned, 'melee');
    expect(dharok.complete).toBe(false);
    expect(dharok.missing).toEqual(["Dharok's platebody", "Dharok's platelegs", "Dharok's greataxe"]);
    expect(Object.keys(dharok.bySlot)).toEqual(['head']);

    // Held: helm, body and greaves.
    const shayzien = setStatus(sets.shayzien5, owned, 'melee');
    expect(shayzien.complete).toBe(false);
    expect(shayzien.missing).toEqual(['Shayzien boots (5)', 'Shayzien gloves (5)']);

    // Held: 33480, a locked and broken Elite void top. It is found, and it is no top.
    expect(owned.find({ itemIds: conditionIndex().sets.void.pieces[1].ids })).toMatchObject({ ownedId: 33480, cls: 'broken' });
    const voidSet = setStatus(sets.void, owned, 'melee');
    expect(voidSet.complete).toBe(false);
    expect(voidSet.missing).toEqual(['Void knight gloves', 'Void knight top', 'Void knight robe', 'Void melee helm']);
    expect(voidSet.bySlot).toEqual({});
  });

  it('answers for a set that is none', () => {
    expect(setStatus(undefined, holding(bank('late')), 'melee')).toEqual({ complete: false, missing: [], bySlot: {} });
    expect(setStatus(null, holding(bank('late')), 'melee')).toEqual({ complete: false, missing: [], bySlot: {} });
  });
});

// The set alternative plan, task 6 (D14, D16): whether a table names a set, and whether a note
// of the table asks for the set's enhancer.
describe('namesSet and enhancerNoted', () => {
  const { allSets } = conditionIndex();
  const zulrah = () => activity('Zulrah/Strategies');

  it('conditions: namesSet reads every piece group in any row, part or tier, the helm of the class, and no special list', () => {
    // Zulrah's Ranged table lists Void (row 5 of the head, body, legs and hands lists), crystal
    // (row 2 of head, body and legs) and Karil's (row 4 of head, body, legs and weapon). Its lists
    // hold no Ahrim's hood, no Justiciar piece, no Obsidian helmet and no Dharok's piece.
    const ranged = variantNamed(zulrah(), 'Ranged');
    expect(ranged.combatClass).toBe('ranged');
    for (const setId of ['void', 'crystal', 'karil']) expect(namesSet(ranged, allSets[setId], 'ranged'), setId).toBe(true);
    for (const setId of ['ahrim', 'justiciar', 'obsidian', 'dharok']) expect(namesSet(ranged, allSets[setId], 'ranged'), setId).toBe(false);

    // The Void helm of the table's class: the Magic table lists the Void mage helm alone (head
    // row 5), so it names Void for magic, and for a table of mixed or no class, where any helm
    // counts; not for ranged or melee.
    const magic = variantNamed(zulrah(), 'Magic');
    expect(namesSet(magic, allSets.void, 'magic')).toBe(true);
    expect(namesSet(magic, allSets.void, 'ranged')).toBe(false);
    expect(namesSet(magic, allSets.void, 'melee')).toBe(false);
    expect(namesSet(magic, allSets.void, 'mixed')).toBe(true);
    expect(namesSet(magic, allSets.void, null)).toBe(true);
    // The Melee table lists the Obsidian platelegs (legs row 4) and no other obsidian piece.
    expect(namesSet(variantNamed(zulrah(), 'Melee'), allSets.obsidian, 'melee')).toBe(false);

    // A piece in a later row, in a later tier (">"), in a later part ("+") or behind another
    // alternative ("/") counts: either piece of a group of two, the plain robe for the robe.
    const written = syntheticActivity({
      weapon: ['Twisted bow'],
      head: ['Masori mask (f)', 'Void ranger helm'],
      body: ['Masori body (f) > Elite void top'],
      legs: ['Masori chaps (f) + Void knight robe'],
      hands: ['Zaryte vambraces / Void knight gloves'],
    }).variants[0];
    expect(written.combatClass).toBe('ranged');
    expect(namesSet(written, allSets.void, 'ranged')).toBe(true);
    // A weapon piece is named by the two-handed list as well.
    const dharok = syntheticActivity({ twoHanded: ["Dharok's greataxe"], head: ["Dharok's helm"], body: ["Dharok's platebody"], legs: ["Dharok's platelegs"] }).variants[0];
    expect(namesSet(dharok, allSets.dharok, 'melee')).toBe(true);
    // The special-attack list counts for nothing: a piece named there alone is carried, not worn.
    const special = syntheticActivity({
      weapon: ['Twisted bow'],
      body: ['Elite void top'],
      legs: ['Elite void robe'],
      hands: ['Void knight gloves'],
      special: ['Void ranger helm'],
    }).variants[0];
    expect(namesSet(special, allSets.void, 'ranged')).toBe(false);
    // No set, or a variant without lists, names nothing.
    expect(namesSet(written, undefined, 'ranged')).toBe(false);
    expect(namesSet({ gear: null }, allSets.void, 'ranged')).toBe(false);
  });

  it('conditions: enhancerNoted holds for Zulrah Ranged\'s Karil\'s crossbow, and not for a table without the note', () => {
    // Zulrah's Ranged table: Karil's crossbow (weapon row 4) carries the footnote "With Karil's
    // crossbow, full set of Karil's armour, and Amulet of the Damned. …".
    const ranged = variantNamed(zulrah(), 'Ranged');
    expect(enhancerNoted(ranged, allSets.karil)).toBe(true);
    expect(enhancerNoteOf(ranged, allSets.karil)).toBe("Karil's crossbow");
    // No piece of Ahrim's stands in its lists, and Void has no enhancer.
    expect(enhancerNoted(ranged, allSets.ahrim)).toBe(false);
    expect(enhancerNoted(ranged, allSets.void)).toBe(false);
    expect(enhancerNoteOf(ranged, allSets.void)).toBeNull();
    // "Magic (Diary kill)" lists Ahrim's hood, robetop, robeskirt and staff without a note.
    expect(enhancerNoted(variantNamed(zulrah(), 'Magic (Diary kill)'), allSets.ahrim)).toBe(false);

    // A table written by hand: the note is read on a piece in any case, and on no other item.
    const karils = (head) => syntheticActivity({
      weapon: ["Karil's crossbow"], head, body: ["Karil's leathertop"], legs: ["Karil's leatherskirt"], neck: ['Amulet of fury / Amulet of the Damned'],
    }).variants[0];
    expect(enhancerNoted(karils(["Karil's coif"]), allSets.karil)).toBe(false);
    expect(enhancerNoteOf(karils(["Karil's coif [Only with the full set and an amulet of the damned]"]), allSets.karil)).toBe("Karil's coif");
    expect(enhancerNoted(karils(["Blessed coif [With an Amulet of the Damned]", "Karil's coif"]), allSets.karil)).toBe(false);
    // A note on the enhancer itself is no note on a piece of the set.
    const onAmulet = syntheticActivity({ weapon: ["Karil's crossbow"], neck: ["Amulet of the Damned [With full Karil's]"] }).variants[0];
    expect(enhancerNoted(onAmulet, allSets.karil)).toBe(false);
    expect(enhancerNoted(ranged, undefined)).toBe(false);
  });
});

describe('evaluateCondition', () => {
  // One table written for the test, as the activity of a boss (in its zone, or null for none)
  // and as that of a Slayer task.
  const builtWith = (spec, slots) => buildActivity({
    title: 'Synthetic', pages: [{ page: syntheticPage(slots), role: 'strategy' }], monsters: [], slayer: null, ...spec,
  }, activityEnv());
  const bossActivity = (slots, wilderness) => builtWith({ id: 'boss:synthetic', kind: 'boss', wilderness }, slots);
  const slayerActivity = (slots) => builtWith({ id: 'slayer:synthetic', kind: 'slayerTask' }, slots);
  const vorkath = () => activity('Vorkath/Strategies');
  const ranged = () => vorkath().variants[0];
  const lateAccount = (more = {}) => accountWith({ bank: bank('late'), ...more });
  const noState = { sets: {}, weapon: null, wikiListed: false };
  // The answer for the Vorkath "Ranged" table and the late bank, unless a part is given.
  const answer = (cond, { ctx = contextFor(lateAccount()), call = callFor(vorkath(), ranged()), state = noState } = {}) =>
    evaluateCondition(cond, ctx, call, state);
  const onTask = (taskCtx) => ({ call: callFor(vorkath(), ranged(), taskCtx) });
  const weapon = (id) => ({ state: { ...noState, weapon: { id, row: index().equipmentFor(id) } } });

  it('onTask follows the task context of the call', () => {
    expect(answer({ t: 'onTask' }, onTask({ onTask: true }))).toBe('met');
    expect(answer({ t: 'onTask' }, onTask({ onTask: false }))).toBe('unmet');
    expect(answer({ t: 'onTask' }, onTask({ onTask: 'unknown' }))).toBe('unknown');
    // A call without a task context says nothing about the task.
    expect(answer({ t: 'onTask' }, { call: { activity: vorkath(), variant: ranged() } })).toBe('unknown');
  });

  it("an onTask condition with a category needs the task's category to match when both are known", () => {
    const wyrms = { t: 'onTask', category: 'Wyrms' };

    expect(answer(wyrms, onTask({ onTask: true, category: 'Blue Dragons' }))).toBe('unmet');
    expect(answer(wyrms, onTask({ onTask: true, category: 'Wyrms' }))).toBe('met');
    expect(answer(wyrms, onTask({ onTask: true, category: 'wyrm' }))).toBe('met');
    // The match was not made through a category: the boss's own task match is all there is.
    expect(answer(wyrms, onTask({ onTask: true, category: null }))).toBe('met');
    expect(answer({ t: 'onTask' }, onTask({ onTask: true, category: 'Blue Dragons' }))).toBe('met');
    expect(answer({ t: 'onTask' }, onTask({ onTask: true, category: 'Wyrms' }))).toBe('met');
    // The category never turns "not on task" or "not known" into anything else.
    expect(answer(wyrms, onTask({ onTask: false, category: 'Wyrms' }))).toBe('unmet');
    expect(answer(wyrms, onTask({ onTask: 'unknown', category: 'Wyrms' }))).toBe('unknown');
    expect(answer({ t: 'onTask', category: 'Kalphite' }, onTask({ onTask: true, category: 'Kalphites' }))).toBe('met');
  });

  it('setComplete reads the set status the walk holds', () => {
    const cond = { t: 'setComplete', set: 'void' };
    const sets = (complete) => ({ state: { ...noState, sets: { void: { complete, missing: [], bySlot: {} } } } });

    expect(answer(cond, sets(true))).toBe('met');
    expect(answer(cond, sets(false))).toBe('unmet');
    // While the bank is unknown nothing is said, whatever the walk holds.
    const unknownBank = contextFor(accountWith({ equipment: bank('late') }));
    expect(answer(cond, { ctx: unknownBank, ...sets(true) })).toBe('unknown');
    expect(answer(cond, { ctx: unknownBank })).toBe('unknown');
  });

  it("setComplete works the status out when the walk holds none, for the variant's class", () => {
    // The late bank has every Void piece; without the ranger helm the ranged table has no set.
    expect(ranged().combatClass).toBe('ranged');
    expect(answer({ t: 'setComplete', set: 'void' })).toBe('met');
    const noRangerHelm = contextFor(accountWith({ bank: bank('late').filter((item) => item.id !== 11664) }));
    expect(answer({ t: 'setComplete', set: 'void' }, { ctx: noRangerHelm })).toBe('unmet');
    expect(answer({ t: 'setComplete', set: 'void' }, { ctx: noRangerHelm, call: callFor(vorkath(), vorkath().variants[1]) })).toBe('met');
    expect(answer({ t: 'setComplete', set: 'dharok' })).toBe('unmet');
    expect(answer({ t: 'setComplete', set: 'no such set' })).toBe('unknown');
  });

  it('withWeapon is unknown before a weapon is picked', () => {
    expect(answer({ t: 'withWeapon', category: ['Crossbow'] })).toBe('unknown');
    expect(answer({ t: 'withWeapon', anyOf: [20997] })).toBe('unknown');
    expect(answer({ t: 'withWeapon', hands: 2 })).toBe('unknown');
  });

  it('withWeapon matches the picked weapon by id, category or hands', () => {
    // Rune crossbow 9185 is a one-handed crossbow; Toxic blowpipe 12926 is thrown and two-handed.
    expect(answer({ t: 'withWeapon', category: ['Crossbow'] }, weapon(9185))).toBe('met');
    expect(answer({ t: 'withWeapon', category: ['Bow'] }, weapon(9185))).toBe('unmet');
    expect(answer({ t: 'withWeapon', category: ['Bow', 'Crossbow'] }, weapon(9185))).toBe('met');
    expect(answer({ t: 'withWeapon', hands: 1 }, weapon(9185))).toBe('met');
    expect(answer({ t: 'withWeapon', hands: 2 }, weapon(9185))).toBe('unmet');
    expect(answer({ t: 'withWeapon', hands: 2 }, weapon(12926))).toBe('met');
    expect(answer({ t: 'withWeapon', anyOf: [12926] }, weapon(12926))).toBe('met');
    expect(answer({ t: 'withWeapon', anyOf: [20997] }, weapon(12926))).toBe('unmet');
    // By family: the empty blowpipe 12924 is a blowpipe.
    expect(answer({ t: 'withWeapon', anyOf: [12926] }, weapon(12924))).toBe('met');
    // One of the three is enough.
    expect(answer({ t: 'withWeapon', anyOf: [20997], category: ['Crossbow'] }, weapon(9185))).toBe('met');
    expect(answer({ t: 'withWeapon', anyOf: [20997], category: ['Bow'], hands: 2 }, weapon(9185))).toBe('unmet');
    // A condition that asks for nothing is not met by anything.
    expect(answer({ t: 'withWeapon' }, weapon(9185))).toBe('unmet');
  });

  it('targetAttribute holds for an item the wiki lists, and else follows the monsters', () => {
    const undead = { t: 'targetAttribute', attr: 'undead' };
    const listed = { state: { ...noState, wikiListed: true } };

    // Both rows of Vorkath are dragon, undead and fiery.
    expect(answer(undead)).toBe('met');
    expect(answer({ t: 'targetAttribute', attr: 'Undead' })).toBe('met');
    expect(answer({ t: 'targetAttribute', attr: 'demon' })).toBe('unmet');
    expect(answer({ t: 'targetAttribute', attr: 'demon' }, listed)).toBe('met');

    // Zulrah has no attribute: with Vorkath, some have it.
    const both = { ...vorkath(), monsters: [...vorkath().monsters, { name: 'Zulrah', version: 'Serpentine', page: 'Zulrah' }] };
    expect(answer(undead, { call: callFor(both, ranged()) })).toBe('unknown');
    expect(answer(undead, { call: callFor(activity('Zulrah/Strategies'), ranged()) })).toBe('unmet');

    // An activity that is about no monster, and one whose monsters the data does not have.
    expect(answer(undead, { call: callFor(activity('One-defence pure'), ranged()) })).toBe('unknown');
    expect(answer(undead, { call: callFor(null, ranged()) })).toBe('unknown');
    expect(answer(undead, { call: callFor(activity('One-defence pure'), ranged()), ...listed })).toBe('met');
  });

  it('targetAttribute is unknown for rows whose attributes are not known', () => {
    const unknownRows = monsterRows().map((row) => (row.page === 'Vorkath' && row.isDefault ? { ...row, attributes: null } : row));
    const ctx = contextFor(lateAccount(), { monsters: unknownRows });

    expect(answer({ t: 'targetAttribute', attr: 'undead' }, { ctx })).toBe('unknown');
    expect(answer({ t: 'targetAttribute', attr: 'demon' }, { ctx })).toBe('unknown');
  });

  it("conditions: on a generic variant the wiki's listing does not answer for the monsters", () => {
    // The wiki's general Slayer setup is written for every task. Its "Magic (Barrage)" table
    // names the Dragon hunter wand as an equal of the Ancient sceptre, whatever is fought (D11).
    const withRole = (role, monsters) => buildActivity({
      id: 'slayer:test',
      kind: 'boss',
      title: 'Test task',
      pages: [{ page: slayerParsedPage('Slayer training'), role }],
      monsters,
      slayer: null,
    }, activityEnv());
    const general = (monsters) => withRole('generic', monsters);
    const pagesOf = (rows) => [...new Set(rows.map((row) => row.page))].map((page) => ({ name: page, page }));
    const ofCategory = (category) => monsterRows().filter((row) => row.categories.includes(category));
    const listed = { ...noState, wikiListed: true };
    const wandOf = (anActivity) => {
      const barrage = variantNamed(anActivity, 'Magic (Barrage)');
      const wand = barrage.gear.slots.weapon.flatMap((cell) => cell.parts[0].tiers[0].alts).find((alt) => alt.ref.wikiName === 'Dragon hunter wand');
      return { call: callFor(anActivity, barrage), cond: wand.conditions[0], barrage };
    };
    const answerFor = (anActivity, ctx, state = listed) => {
      const { call, cond } = wandOf(anActivity);
      return evaluateCondition(cond, ctx, call, state);
    };

    const none = general([]);
    expect(wandOf(none).barrage.source).toBe('wikiGeneric');
    expect(wandOf(none).cond).toEqual({ t: 'targetAttribute', attr: 'dragon', source: 'table', sourceUrl: `${WIKI}Dragon_hunter_lance` });

    // The fixture's Kalphite rows, with the attribute written on the two rows of the Echo
    // version that the calculator does not list.
    const kalphites = ofCategory('Kalphite').map((row) => ({ ...row, attributes: ['kalphite'] }));
    expect(kalphites).toHaveLength(13);
    const amongKalphites = contextFor(lateAccount(), { monsters: kalphites });
    expect(answerFor(general(pagesOf(kalphites)), amongKalphites)).toBe('unmet');

    // Every row of the category Blue Dragons is a dragon.
    const dragons = ofCategory('Blue Dragons');
    expect(dragons).toHaveLength(21);
    expect(dragons.every((row) => row.attributes.includes('dragon'))).toBe(true);
    expect(answerFor(general(pagesOf(dragons)), contextFor(lateAccount()))).toBe('met');

    // No monster named, some dragons, and a row whose attributes are not known: not known.
    expect(answerFor(none, contextFor(lateAccount()))).toBe('unknown');
    expect(answerFor(general(pagesOf([...dragons, ...ofCategory('Kalphite')])), contextFor(lateAccount()))).toBe('unknown');
    const oneUnknown = contextFor(lateAccount(), { monsters: dragons.map((row, i) => (i === 0 ? { ...row, attributes: null } : row)) });
    expect(answerFor(general(pagesOf(dragons)), oneUnknown)).toBe('unknown');
    // Listed or not makes no difference there.
    expect(answerFor(general(pagesOf(kalphites)), amongKalphites, noState)).toBe('unmet');

    // A table the wiki wrote for the monster itself answers as before: the same table as a
    // strategy page, and the Dragon hunter crossbow in row 1 of Vorkath's own.
    const own = withRole('strategy', pagesOf(kalphites));
    expect(wandOf(own).barrage.source).toBe('wiki');
    expect(answerFor(own, amongKalphites)).toBe('met');
    expect(answerFor(own, amongKalphites, noState)).toBe('unmet');
    const crossbow = ranged().gear.slots.weapon[0].parts[0].tiers[0].alts[0];
    expect(crossbow.ref.wikiName).toBe('Dragon hunter crossbow');
    expect(crossbow.conditions).toEqual([{ t: 'targetAttribute', attr: 'dragon', source: 'table', sourceUrl: `${WIKI}Dragon_hunter_lance` }]);
    expect(answer(crossbow.conditions[0], { state: listed })).toBe('met');
    // A variant that is none says nothing of its source: the listing answers.
    expect(answer(crossbow.conditions[0], { call: callFor(activity('Zulrah/Strategies'), null), state: listed })).toBe('met');
  });

  it('location is never unknown', () => {
    const wilderness = { t: 'location', area: 'wilderness' };

    expect(answer(wilderness)).toBe('unmet');
    expect(answer(wilderness, { state: { ...noState, wikiListed: true } })).toBe('met');
    expect(answer(wilderness, { call: { ...callFor(vorkath(), ranged()), wilderness: true } })).toBe('met');
    // Also not while nothing about the account is known.
    expect(answer(wilderness, { ctx: contextFor(accountWith({})), call: callFor(vorkath(), ranged(), { onTask: 'unknown' }) })).toBe('unmet');
    expect(answer(wilderness, { call: callFor(vorkath(), null) })).toBe('unmet');

    // Off a boss, a table that itself lists a Wilderness weapon is a Wilderness setup.
    const revenants = slayerActivity({ weapon: ["Craw's bow / Magic shortbow (i)"], head: ['Rune full helm'] });
    expect(answer(wilderness, { call: callFor(revenants, revenants.variants[0]) })).toBe('met');
    const twoHanded = slayerActivity({ twoHanded: ['Abyssal whip', "Viggora's chainmace"] });
    expect(answer(wilderness, { call: callFor(twoHanded, twoHanded.variants[0]) })).toBe('met');
    // In another list it says nothing about where the setup is used.
    const special = slayerActivity({ weapon: ['Abyssal whip'], special: ["Craw's bow"] });
    expect(answer(wilderness, { call: callFor(special, special.variants[0]) })).toBe('unmet');
  });

  it('conditions: at a boss the location condition is met exactly in the Wilderness, whatever its weapon lists hold', () => {
    const wilderness = { t: 'location', area: 'wilderness' };
    const VIGGORAS_CHAINMACE = 22545;
    // A boss variant that lists an Ursine chainmace, as the tables of nine bosses far from the
    // Wilderness do (the Wilderness spec's 3.2, fourth signal), and the same boss in the zones.
    const slots = { weapon: ['Ursine chainmace / Abyssal whip'], head: ['Rune full helm'] };
    const far = bossActivity(slots, null);
    const inside = bossActivity(slots, { zone: 'in', minLevel: 35, maxLevel: 40, source: `${WIKI}Wilderness#Bosses` });
    const lair = bossActivity(slots, { zone: 'approach', minLevel: 42, maxLevel: 42, source: `${WIKI}Wilderness#Bosses` });
    const answerAt = (anActivity, more = {}) => answer(wilderness, { call: callFor(anActivity, anActivity.variants[0], more) });

    expect(answerAt(far)).toBe('unmet');
    expect(answerAt(inside)).toBe('met');
    expect(answerAt(lair)).toBe('unmet');
    // A boss shown for Krystilia's task is in the Wilderness by the task; one with a zone of its
    // own keeps it, whatever the task.
    expect(answerAt(far, { wildernessTask: true })).toBe('met');
    expect(answerAt(lair, { wildernessTask: true })).toBe('unmet');
    // What the wiki lists for this very setup is the wiki's word, wherever the boss is.
    expect(answer(wilderness, { call: callFor(far, far.variants[0]), state: { ...noState, wikiListed: true } })).toBe('met');
    // A Slayer activity with the same lists keeps the reading of its weapon lists.
    const task = slayerActivity(slots);
    expect(answerAt(task)).toBe('met');

    // So a held Viggora's chainmace is no fill outside the Wilderness, and may be one in it.
    const ctx = contextFor(accountWith({ bank: [{ id: VIGGORAS_CHAINMACE, qty: 1 }] }));
    const fills = (anActivity, more = {}) => [...fillCandidates(ctx, callFor(anActivity, anActivity.variants[0], more), 'weapon').values()];
    expect(fills(far)).toEqual([]);
    expect(fills(lair)).toEqual([]);
    expect(fills(inside)).toEqual([VIGGORAS_CHAINMACE]);
    expect(fills(task)).toEqual([VIGGORAS_CHAINMACE]);
    const weaponOf = (anActivity) => buildSetup(ctx, callFor(anActivity, anActivity.variants[0]), 'bank').slots.weapon.pick;
    expect(weaponOf(far)).toBeNull();
    expect(weaponOf(inside)).toMatchObject({ ownedId: VIGGORAS_CHAINMACE });
  });

  it('quest, skill, diary and unlock are answered from the account', () => {
    const ctx = contextFor(lateAccount({
      quests: { 'Desert Treasure I': 'FINISHED', 'Dragon Slayer II': 'IN_PROGRESS' },
      skills: { slayer: { level: 80, xp: 1986068 } },
      diaries: { 'Kourend & Kebos': { easy: true, medium: true, hard: true, elite: false }, Varrock: { easy: true, medium: true, hard: true, elite: true } },
      manual: { unlocks: { 'broader-fletching': true, 'bigger-and-badder': false } },
    }));
    const of = (cond) => answer(cond, { ctx });

    expect(of({ t: 'quest', quest: 'Desert Treasure I', source: 'label' })).toBe('met');
    expect(of({ t: 'quest', quest: 'Dragon Slayer II' })).toBe('unmet');
    expect(of({ t: 'quest', quest: 'Dragon Slayer II', state: 'started' })).toBe('met');
    expect(of({ t: 'quest', quest: 'Monkey Madness II' })).toBe('unknown');
    expect(of({ t: 'skill', skill: 'slayer', level: 75 })).toBe('met');
    expect(of({ t: 'skill', skill: 'slayer', level: 85 })).toBe('unmet');
    expect(of({ t: 'skill', skill: 'agility', level: 70 })).toBe('unknown');
    expect(of({ t: 'diary', area: 'Kourend & Kebos', tier: 'elite', source: 'footnote', text: 'Elite Kourend' })).toBe('unmet');
    expect(of({ t: 'diary', area: 'Varrock', tier: 'elite' })).toBe('met');
    expect(of({ t: 'diary', area: 'Karamja', tier: 'elite' })).toBe('unknown');
    expect(of({ t: 'unlock', id: 'broader-fletching' })).toBe('met');
    expect(of({ t: 'unlock', id: 'bigger-and-badder' })).toBe('unmet');
    expect(of({ t: 'unlock', id: 'like-a-boss' })).toBe('unknown');

    // The sections are missing: nothing is known.
    expect(answer({ t: 'quest', quest: 'Desert Treasure I' })).toBe('unknown');
    expect(answer({ t: 'skill', skill: 'slayer', level: 75 })).toBe('unknown');
    expect(answer({ t: 'diary', area: 'Varrock', tier: 'elite' })).toBe('unknown');
  });

  it('a combat level is answered from the levels of the seven fighting skills, alone and among what an item asks of its wearer', () => {
    // The Black mask: "It requires 20 Strength, 10 Defence, and 40 Combat to equip."
    const mask = tables().wearRequirements.rows.find((row) => row.names.includes('Black mask')).requires;
    expect(mask.of.map((leaf) => leaf.t)).toEqual(['skill', 'skill', 'combat']);
    const levels = (level, more = {}) => Object.fromEntries(Object.entries({
      ...Object.fromEntries(['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'prayer', 'magic'].map((skill) => [skill, level])), ...more,
    }).map(([skill, value]) => [skill, { level: value, xp: 0 }]));
    const at = (skills) => ({ ctx: contextFor(lateAccount({ skills })) });

    // Seven times 40 is a combat level of 51, seven times 20 one of 25.
    expect(answer({ t: 'combat', level: 40 }, at(levels(40)))).toBe('met');
    expect(answer({ t: 'combat', level: 40 }, at(levels(20)))).toBe('unmet');
    expect(answer(mask, at(levels(40)))).toBe('met');
    expect(answer(mask, at(levels(20)))).toBe('unmet');
    expect(answer(mask, at(levels(40, { strength: 19 })))).toBe('unmet');
    // A skill that is not known leaves the combat level open.
    const { prayer, ...withoutPrayer } = levels(40);
    expect(prayer).toBeDefined();
    expect(answer(mask, at(withoutPrayer))).toBe('unknown');
    expect(answer({ t: 'combat', level: 40 })).toBe('unknown');
  });

  it('every wear requirement has an answer where the levels and the quests are known', () => {
    const asked = tables().wearRequirements.rows.filter((row) => row.requires !== null);
    const leaves = asked.flatMap((row) => row.requires.of ?? [row.requires]);
    const names = [...new Set(leaves.filter((leaf) => leaf.t === 'quest').map((leaf) => leaf.quest))];
    const at = (level, state) => ({
      ctx: contextFor(lateAccount({ skills: Object.fromEntries(SKILL_KEYS.map((skill) => [skill, { level, xp: 0 }])), quests: Object.fromEntries(names.map((name) => [name, state])) })),
    });
    const answers = (where) => new Set(asked.map((row) => answer(row.requires, where)));
    expect(asked).toHaveLength(342);
    expect([...answers(at(99, 'FINISHED'))]).toEqual(['met']);
    // Level 1 is enough for the Leather body alone.
    expect(asked.filter((row) => answer(row.requires, at(1, 'NOT_STARTED')) !== 'unmet').map((row) => row.page)).toEqual(['Leather body']);
  });

  it('any, all and not are three-valued', () => {
    const met = { t: 'onTask' };
    const unmet = { t: 'withWeapon', category: ['Bow'] };
    const unknown = { t: 'text', text: 'Set to crush' };
    const at = { call: callFor(vorkath(), ranged(), { onTask: true }), ...weapon(9185) };
    const of = (cond) => answer(cond, at);

    expect([of(met), of(unmet), of(unknown)]).toEqual(['met', 'unmet', 'unknown']);
    expect(of({ t: 'all', of: [met, met] })).toBe('met');
    expect(of({ t: 'all', of: [met, unknown] })).toBe('unknown');
    expect(of({ t: 'all', of: [met, unknown, unmet] })).toBe('unmet');
    expect(of({ t: 'all', of: [] })).toBe('met');
    expect(of({ t: 'any', of: [unmet, unmet] })).toBe('unmet');
    expect(of({ t: 'any', of: [unmet, unknown] })).toBe('unknown');
    expect(of({ t: 'any', of: [unmet, unknown, met] })).toBe('met');
    expect(of({ t: 'any', of: [] })).toBe('unmet');
    expect(of({ t: 'not', of: met })).toBe('unmet');
    expect(of({ t: 'not', of: unmet })).toBe('met');
    expect(of({ t: 'not', of: unknown })).toBe('unknown');
    expect(of({ t: 'not', of: { t: 'not', of: met } })).toBe('met');
    // Nested: crystal armour with its bow, as a note gives it.
    expect(of({ t: 'all', of: [{ t: 'setComplete', set: 'crystal' }, { t: 'withWeapon', anyOf: [25865] }] })).toBe('unmet');
  });

  it('text is never evaluated, and neither is a condition this code does not know', () => {
    expect(answer({ t: 'text', text: 'Set to crush', source: 'footnote' })).toBe('unknown');
    expect(answer({ t: 'moonPhase', phase: 'full' })).toBe('unknown');
    expect(answer({ t: 'location', area: 'Catacombs of Kourend' })).toBe('unknown');
    expect(answer(null)).toBe('unknown');
    expect(answer(undefined)).toBe('unknown');
    expect(answer({ t: 'not' })).toBe('unknown');
    expect(answer({ t: 'all' })).toBe('met');
    // The walk's state may be missing: nothing is picked yet and nothing is known to be listed.
    expect(evaluateCondition({ t: 'withWeapon', hands: 1 }, contextFor(lateAccount()), callFor(vorkath(), ranged()), undefined)).toBe('unknown');
  });

  it('takes the pair of 5.10', () => {
    const ctx = contextFor(lateAccount());

    // The task context comes from call.taskCtx.
    const call = (onTaskValue) => callFor(vorkath(), ranged(), { onTask: onTaskValue });
    expect(evaluateCondition({ t: 'onTask' }, ctx, call(true), noState)).toBe('met');
    expect(evaluateCondition({ t: 'onTask' }, ctx, call(false), noState)).toBe('unmet');

    // The monsters come from ctx.monstersOf(call.activity), and from nowhere else.
    const asked = [];
    const demons = { ...ctx, monstersOf: (anActivity) => asked.push(anActivity) && [{ attributes: ['demon'] }] };
    expect(evaluateCondition({ t: 'targetAttribute', attr: 'demon' }, demons, call(false), noState)).toBe('met');
    expect(evaluateCondition({ t: 'targetAttribute', attr: 'undead' }, demons, call(false), noState)).toBe('unmet');
    expect(asked).toEqual([vorkath(), vorkath()]);

    // Requirements read the account of the context.
    const finished = contextFor(lateAccount({ quests: { 'Desert Treasure I': 'FINISHED' } }));
    const quest = { t: 'quest', quest: 'Desert Treasure I' };
    expect(evaluateCondition(quest, finished, call(false), noState)).toBe('met');
    expect(evaluateCondition(quest, ctx, call(false), noState)).toBe('unknown');
  });
});
