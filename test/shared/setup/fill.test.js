// FILL_STAT (amendment 8.5): the wiki's own order of weapons counted from its weapon lists, the
// index that estimates a melee or ranged weapon, the fixed order of magic weapons, and the
// comparison of the items of any other slot. The weapon lists are those of every gear table of
// the wiki (weapon-lists.json); the rows are those of the equipment slice.
import { describe, expect, it } from 'vitest';
import {
  bestAmmoStrOf,
  buildWeaponOrder,
  comparedMetrics,
  fillSlot,
  fillWeapon,
  rankSlot,
  rankWeapons,
  resolveStaffOrder,
  slotMetric,
  weaponIndex,
} from '../../../src/shared/setup/fill.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { weaponFacts } from '../../../src/shared/setup/weapons.js';
import {
  accountWith,
  bank,
  equipment,
  index,
  ownershipOf,
  staffOrder,
  tables,
  weaponIds,
  weaponOrder,
  weaponTables,
} from './data.js';

const row = (id) => {
  const found = equipment().find((entry) => entry.id === id);
  if (!found) throw new Error(`the equipment slice has no row ${id}`);
  return found;
};
const named = (name) => {
  const found = equipment().find((entry) => entry.name === name);
  if (!found) throw new Error(`the equipment slice has no row named ${name}`);
  return found;
};

const ABYSSAL_WHIP = 4151;
const GRANITE_MAUL = 4153;
const DRAGON_SCIMITAR = 4587;
const ANCIENT_STAFF = 4675;
const DHAROKS_GREATAXE = 4718;
const DRAGON_DAGGER_PP = 5698;
const RUNE_CROSSBOW = 9185;
const RUNE_DART = 811;
const TRIDENT_OF_THE_SEAS = 11905;
const TRIDENT_OF_THE_SWAMP = 12899;
const IBANS_STAFF_U = 12658;
const MAGIC_SHORTBOW_I = 12788;
const TOXIC_BLOWPIPE = 12926;
const STAFF_OF_FIRE = 1387;
const KODAI_WAND = 21006;
const SANGUINESTI_STAFF = 22323;
const THAMMARONS_SCEPTRE = 22555;
const OSMUMTENS_FANG = 26219;
const TUMEKENS_SHADOW = 27275;
const ACCURSED_SCEPTRE = 27665;
const WARPED_SCEPTRE = 28585;
const EYE_OF_AYAK = 31113;

const ZEROS = { shared: 0, aAbove: 0, bAbove: 0 };

// A cell of a weapon list as the bucket holds it, written with the signs between the names.
const cell = (written) => written.replace(/[A-Z]\w*/g, (name) => `[[File:${name}.png|link=${name}]]`);
// An order over hand-written lists whose weapons are single letters: A is id 1, B is 2, …
const lettered = (...lists) => buildWeaponOrder(lists, (name) => (/^[A-Z]$/.test(name) ? [name.charCodeAt(0) - 64] : []));
const [A, B, C, D] = [1, 2, 3, 4];

const ownershipFor = (bankName) => ownershipOf(accountWith({ bank: bank(bankName) }));
// What fillWeapon() is given for an account: both orders, and the best ammunition it holds.
const envFor = (ownership, more = {}) => ({
  order: weaponOrder(),
  staffOrder: staffOrder(),
  bestAmmoStr: bestAmmoStrOf(ownership, index()),
  wilderness: false,
  ...more,
});
// An account that holds nothing: no ammunition adds to any weapon.
const bare = (more) => envFor(ownershipOf(accountWith({ bank: [] })), more);
// The rows of the weapons an account holds, in id order.
const weaponsOf = (ownership) => ownership.weapons().map((id) => index().equipmentFor(id));
const names = (rows) => rows.map((entry) => entry.name);

describe('weaponIndex', () => {
  it('the ten figures of §8.5', () => {
    // I = (S + 64) × √(A + 64) / T. The three ranged figures are given with their ammunition.
    expect(named('Rune dart').bonuses.ranged_str).toBe(26);
    expect(named('Amethyst arrow').bonuses.ranged_str).toBe(55);
    expect(named('Broad bolts').bonuses.ranged_str).toBe(100);

    const figures = [
      [ABYSSAL_WHIP, 0, 441.0], // (82 + 64) × √(82 + 64) / 4
      [OSMUMTENS_FANG, 0, 434.2], // (103 + 64) × √(105 + 64) / 5 = 167 × 13 / 5
      [11889, 0, 424.2], // Zamorakian hasta: (75 + 64) × √(85 + 64) / 4
      [DRAGON_SCIMITAR, 0, 372.0], // (66 + 64) × √(67 + 64) / 4
      [DHAROKS_GREATAXE, 0, 312.0], // (105 + 64) × √(103 + 64) / 7
      [1215, 0, 265.1], // Dragon dagger: (40 + 64) × √(40 + 64) / 4
      [GRANITE_MAUL, 0, 246.0], // (79 + 64) × √(81 + 64) / 7
      [TOXIC_BLOWPIPE, 26, 533.2], // (20 + 26 + 64) × √(30 + 64) / (3 − 1)
      [MAGIC_SHORTBOW_I, 55, 467.7], // (0 + 55 + 64) × √(75 + 64) / (4 − 1)
      [RUNE_CROSSBOW, 100, 407.0], // (0 + 100 + 64) × √(90 + 64) / (6 − 1)
    ];
    for (const [id, ammo, expected] of figures) {
      expect(Math.round(weaponIndex(row(id), ammo) * 10) / 10, row(id).name).toBe(expected);
    }
  });

  it('a ranged weapon is one tick faster, and less than one tick counts as one', () => {
    const thrown = (speed) => ({ id: 1, name: 'Test knife', category: 'Thrown', speed, offensive: { ranged: 0 }, bonuses: { ranged_str: 0 } });

    // (0 + 64) × √(0 + 64) = 512, over T.
    expect(weaponIndex(thrown(3), 0)).toBe(256);
    expect(weaponIndex(thrown(2), 0)).toBe(512);
    expect(weaponIndex(thrown(1), 0)).toBe(512);
    expect(weaponIndex({ ...thrown(4), category: 'Whip' }, 0)).toBe(128);
  });

  it('counts ammunition for a ranged weapon only, and answers for odd rows', () => {
    expect(weaponIndex(row(ABYSSAL_WHIP), 100)).toBe(weaponIndex(row(ABYSSAL_WHIP), 0));
    expect(weaponIndex(row(RUNE_CROSSBOW))).toBe(weaponIndex(row(RUNE_CROSSBOW), 0));
    // A staff is estimated by its melee bonuses; nothing ranks magic weapons by the index.
    expect(Math.round(weaponIndex(row(ANCIENT_STAFF), 0))).toBe(291); // (50 + 64) × √(40 + 64) / 4
    // An attack bonus below −64 cannot make the index something that is no number.
    const useless = { id: 1, name: 'Test', category: 'Whip', speed: 4, offensive: { stab: -100, slash: -100, crush: -100 }, bonuses: { str: 0 } };
    expect(weaponIndex(useless, 0)).toBe(0);
    expect(weaponIndex(null, 0)).toBe(0);
    expect(weaponIndex(undefined)).toBe(0);
  });
});

describe('weaponOrder', () => {
  const compare = (a, b) => weaponOrder().compare(a, b);

  it('reproduces the powered-staff counts of §8.5', () => {
    // The amendment counted the pictures of a cell. Three cells also name the Trident of the
    // Swamp by a plain link next to the Trident of the Seas, which the cell parser reads as an
    // alternative of the same tier ("Trident of the Seas/swamp"): row 4 of Rune dragon "Magic",
    // row 3 of Adamant dragon "Magic" and row 4 of Frost dragon "Magic". Each of the three
    // lists places a Sanguinesti staff above the two tridents: a row above them on the first
    // two pages, a tier before them in the same row on the third. Without those three links
    // the counts are the amendment's, to the list.
    const withoutPlainLinks = (cells) => cells.map((html) => html.replace(/\[\[(?!File:)[^[\]]*\]\]/g, ''));
    const pictures = buildWeaponOrder(
      weaponTables().map((table) => ({ weapon: withoutPlainLinks(table.weapon), twoHanded: withoutPlainLinks(table.twoHanded) })),
      weaponIds,
    );
    // The three cells are there, and they are what the two readings differ in.
    const swampLinks = weaponTables().flatMap((table) => table.weapon).filter((html) => /\[\[Trident of the Swamp\|/.test(html));
    expect(swampLinks).toHaveLength(3);
    expect(pictures.compare(TUMEKENS_SHADOW, EYE_OF_AYAK)).toEqual({ shared: 41, aAbove: 25, bAbove: 3 });
    expect(pictures.compare(EYE_OF_AYAK, SANGUINESTI_STAFF)).toEqual({ shared: 45, aAbove: 42, bAbove: 0 });
    expect(pictures.compare(SANGUINESTI_STAFF, TRIDENT_OF_THE_SWAMP)).toEqual({ shared: 46, aAbove: 32, bAbove: 0 });
    expect(pictures.compare(TRIDENT_OF_THE_SWAMP, TRIDENT_OF_THE_SEAS)).toEqual({ shared: 26, aAbove: 24, bAbove: 1 });
    expect(pictures.compare(TRIDENT_OF_THE_SEAS, WARPED_SCEPTRE)).toEqual({ shared: 15, aAbove: 15, bAbove: 0 });

    // The order the app builds reads the three links too.
    expect(compare(TUMEKENS_SHADOW, EYE_OF_AYAK)).toEqual({ shared: 41, aAbove: 25, bAbove: 3 });
    expect(compare(EYE_OF_AYAK, SANGUINESTI_STAFF)).toEqual({ shared: 45, aAbove: 42, bAbove: 0 });
    // 46 + 3 lists, and the staff is above the trident in each of the three: 32 + 3.
    expect(compare(SANGUINESTI_STAFF, TRIDENT_OF_THE_SWAMP)).toEqual({ shared: 49, aAbove: 35, bAbove: 0 });
    // 26 + 3 lists; in the three the two tridents stand in the same tier, so neither is above.
    expect(compare(TRIDENT_OF_THE_SWAMP, TRIDENT_OF_THE_SEAS)).toEqual({ shared: 29, aAbove: 24, bAbove: 1 });
    expect(compare(TRIDENT_OF_THE_SEAS, WARPED_SCEPTRE)).toEqual({ shared: 15, aAbove: 15, bAbove: 0 });
  });

  it('counts a weapon that stands in a later part of a cell', () => {
    const order = lettered({ weapon: [cell('A + B'), cell('C')], twoHanded: [] });

    expect(order.compare(B, C)).toEqual({ shared: 1, aAbove: 1, bAbove: 0 });
    expect(order.compare(C, B)).toEqual({ shared: 1, aAbove: 0, bAbove: 1 });
    expect(order.compare(A, C)).toEqual({ shared: 1, aAbove: 1, bAbove: 0 });
    // Two parts of one cell stand in the same row and tier: they share the list and no more.
    expect(order.compare(A, B)).toEqual({ shared: 1, aAbove: 0, bAbove: 0 });
  });

  it('an unknown pair shares nothing', () => {
    expect(compare(ABYSSAL_WHIP, 999999)).toEqual(ZEROS);
    expect(compare(999999, 999998)).toEqual(ZEROS);
    // The maul and the trident stand in no list together.
    expect(compare(GRANITE_MAUL, TRIDENT_OF_THE_SEAS)).toEqual(ZEROS);
    // A weapon shares nothing with itself.
    expect(compare(ABYSSAL_WHIP, ABYSSAL_WHIP)).toEqual(ZEROS);
    expect(compare(null, undefined)).toEqual(ZEROS);
  });

  it('places a weapon by row, then by tier', () => {
    const order = lettered({ weapon: [cell('A > B / C'), cell('D')], twoHanded: [] });

    expect(order.compare(A, B)).toEqual({ shared: 1, aAbove: 1, bAbove: 0 });
    expect(order.compare(B, C)).toEqual({ shared: 1, aAbove: 0, bAbove: 0 });
    // The second tier of row 1 is still above row 2.
    expect(order.compare(C, D)).toEqual({ shared: 1, aAbove: 1, bAbove: 0 });
  });

  it('takes the best place of a weapon that a list names twice', () => {
    const order = lettered({ weapon: [cell('A'), cell('B'), cell('C > A'), cell('B / D')], twoHanded: [] });

    expect(order.compare(A, B)).toEqual({ shared: 1, aAbove: 1, bAbove: 0 });
    expect(order.compare(B, C)).toEqual({ shared: 1, aAbove: 1, bAbove: 0 });
    expect(order.compare(B, D)).toEqual({ shared: 1, aAbove: 1, bAbove: 0 });
  });

  it('counts each list once, and the two lists of a table apart', () => {
    const order = lettered(
      { weapon: [cell('A'), cell('B')], twoHanded: [cell('C'), cell('A')] },
      { weapon: [cell('B'), cell('A')], twoHanded: [] },
      { weapon: [cell('A / B')] },
    );

    // Three weapon lists hold both: A above once, B above once, level once.
    expect(order.compare(A, B)).toEqual({ shared: 3, aAbove: 1, bAbove: 1 });
    // C stands in a two-handed list, B only in weapon lists.
    expect(order.compare(B, C)).toEqual(ZEROS);
    expect(order.compare(C, A)).toEqual({ shared: 1, aAbove: 1, bAbove: 0 });
  });

  it('knows a weapon by the smallest of its ids and answers for every one of them', () => {
    const ids = { Whip: [30, 10, 20], Bow: [7], Group: [], Whips: [20, 10, 30] };
    const order = buildWeaponOrder(
      [{ weapon: [cell('Whip'), cell('Bow'), cell('Group'), cell('Whips / Unknown')], twoHanded: [] }],
      (name) => ids[name] ?? [],
    );

    for (const id of [10, 20, 30]) {
      expect(order.compare(id, 7)).toEqual({ shared: 1, aAbove: 1, bAbove: 0 });
      expect(order.compare(7, id)).toEqual({ shared: 1, aAbove: 0, bAbove: 1 });
    }
    // Two names of one weapon are one weapon, and what resolves to nothing is no weapon.
    expect(order.compare(10, 30)).toEqual(ZEROS);

    // In the wiki's lists: the charged and the uncharged staff, and the holy recolour.
    expect(compare(27277, 31115)).toEqual(compare(TUMEKENS_SHADOW, EYE_OF_AYAK));
    expect(compare(EYE_OF_AYAK, 25731)).toEqual(compare(EYE_OF_AYAK, SANGUINESTI_STAFF));
  });

  it('says by which name the lists know an item', () => {
    const order = buildWeaponOrder(
      [{ weapon: [cell('Max cape of A'), cell('B')] }, { weapon: [cell('A'), cell('B')] }, { weapon: [cell('A'), '[[File:Red.png|link=Colours#Red]]'] }],
      (name) => ({ A: { ids: [1, 5], also: [9] }, 'Max cape of A': { ids: [1, 5], also: [] }, B: [2], 'Colours#Red': { ids: [3], also: [], name: 'Colours' } })[name] ?? [],
    );
    // The name most lists use, whichever was read first; the one it is shown by where that is another.
    for (const id of [1, 5, 9]) expect(order.nameOf(id), id).toBe('A');
    expect(order.nameOf(3)).toBe('Colours');
    expect(order.nameOf(4)).toBeNull();
  });

  it('an item that counts as a listed weapon has the place of that weapon', () => {
    // The corrupted Bow of Faerdhinen (25867) is in no weapon list of the wiki. It counts as the
    // Bow of Faerdhinen (25865), and is compared as that bow.
    const TWISTED_BOW = 20997;
    expect(weaponOrder().compare(25867, TWISTED_BOW)).toEqual(weaponOrder().compare(25865, TWISTED_BOW));
    expect(weaponOrder().compare(25867, TWISTED_BOW).shared).toBeGreaterThan(40);
    // Its recolour as well.
    expect(weaponOrder().compare(25886, TWISTED_BOW)).toEqual(weaponOrder().compare(25865, TWISTED_BOW));
    // A weapon that has lists of its own keeps them: the imbued shortbow counts as the plain
    // one where the wiki lists the plain one, and is still placed by its own name.
    const own = lettered({ weapon: [cell('A'), cell('B')] }, { weapon: [cell('A'), cell('B')] }, { weapon: [cell('A'), cell('B')] });
    expect(own.compare(A, B)).toEqual({ shared: 3, aAbove: 3, bAbove: 0 });
    const order = buildWeaponOrder(
      [{ weapon: [cell('A'), cell('B')] }, { weapon: [cell('A'), cell('B')] }, { weapon: [cell('A'), cell('B')] }, { weapon: [cell('B'), cell('C')] }],
      // C counts as A as well ({ also }), and has a name and lists of its own.
      (name) => ({ A: { ids: [1], also: [3, 4] }, B: [2], C: [3] })[name] ?? [],
    );
    expect(order.compare(3, 2)).toEqual({ shared: 1, aAbove: 0, bAbove: 1 });
    // D (4) has no name of its own: it is compared as A.
    expect(order.compare(4, 2)).toEqual({ shared: 3, aAbove: 3, bAbove: 0 });
    expect(order.compare(4, 1)).toEqual(ZEROS);
  });

  it('skips what is no list and no cell', () => {
    expect(buildWeaponOrder(null, weaponIds).compare(A, B)).toEqual(ZEROS);
    expect(buildWeaponOrder([null, {}, { weapon: 'A', twoHanded: [null, 7, ''] }], weaponIds).compare(A, B)).toEqual(ZEROS);
    // Without a resolver no name is a weapon.
    expect(buildWeaponOrder([{ weapon: [cell('A'), cell('B')] }], null).compare(A, B)).toEqual(ZEROS);
    // What a resolver answers besides ids is not one.
    const odd = buildWeaponOrder([{ weapon: [cell('A'), cell('B')] }], (name) => (name === 'A' ? [1.5, '2', null, 9] : 'B'));
    expect(odd.compare(9, B)).toEqual(ZEROS);
  });

  it('builds the same order twice', () => {
    const again = buildWeaponOrder(weaponTables(), weaponIds);

    for (const [a, b] of [[TUMEKENS_SHADOW, EYE_OF_AYAK], [ABYSSAL_WHIP, DRAGON_SCIMITAR], [TOXIC_BLOWPIPE, MAGIC_SHORTBOW_I]]) {
      expect(again.compare(a, b)).toEqual(compare(a, b));
      // Asking the other way round swaps the two counts.
      const { shared, aAbove, bAbove } = compare(a, b);
      expect(compare(b, a)).toEqual({ shared, aAbove: bAbove, bAbove: aAbove });
    }
  });
});

describe('resolveStaffOrder', () => {
  it('turns the names of the table into the ids of their rows and of their aliases', () => {
    // equipment.json has two or three rows per staff (charged, uncharged); the alias file sends
    // the ornamented tridents 33314 to 33328 to the plain ones, and they rank with them.
    expect(staffOrder()).toEqual({
      order: [
        [27275, 27277], // Tumeken's shadow
        [31113, 31115], // Eye of Ayak
        [22323, 22481, 25731, 25733], // Sanguinesti staff, Holy sanguinesti staff
        [12899, 12900, 22292, 22294, 33314, 33316, 33318, 33320], // Trident of the Swamp, and (e)
        [11905, 11907, 11908, 22288, 22290, 33322, 33326, 33328], // Trident of the Seas, and (e)
        [28583, 28585], // Warped sceptre
      ],
      wildernessFirst: [22552, 22555, 27662, 27665], // Thammaron's sceptre, Accursed sceptre
    });
  });

  it('keeps the place of a name it cannot find, and answers for a table that is none', () => {
    const table = { order: [['No such staff'], ["Tumeken's shadow", 'No such staff'], 'Eye of Ayak', null], wildernessFirst: ['Nothing'] };

    expect(resolveStaffOrder(table, index())).toEqual({ order: [[], [27275, 27277], [], []], wildernessFirst: [] });
    expect(resolveStaffOrder(null, index())).toEqual({ order: [], wildernessFirst: [] });
    expect(resolveStaffOrder({}, index())).toEqual({ order: [], wildernessFirst: [] });
    // The table itself is not written into.
    expect(tables().poweredStaffOrder.order[0]).toEqual(["Tumeken's shadow"]);
  });
});

describe('bestAmmoStr', () => {
  it('darts count for a blowpipe, arrows for a bow, nothing for a whip', () => {
    // The mid bank holds Rune darts (26), Rune arrows (49) and Amethyst arrows (55), and Ruby
    // (103), Diamond (105) and Broad (100) bolts.
    const mid = bestAmmoStrOf(ownershipFor('mid'), index());

    expect(mid(row(TOXIC_BLOWPIPE))).toBe(26);
    expect(mid(row(MAGIC_SHORTBOW_I))).toBe(55);
    expect(mid(row(RUNE_CROSSBOW))).toBe(105);
    expect(mid(row(ABYSSAL_WHIP))).toBe(0);
    // A dart that is thrown by hand takes nothing, and neither does a bow that makes its arrows.
    expect(mid(row(RUNE_DART))).toBe(0);
    expect(mid(named('Bow of Faerdhinen'))).toBe(0);
    // Nothing of the right kind is held: bolt racks, javelins.
    expect(mid(row(4734))).toBe(0);
    expect(mid(row(19481))).toBe(0);
    expect(mid(null)).toBe(0);

    // The late bank holds Dragon arrows (60) and two kinds of dragon bolts (122), and no dart.
    const late = bestAmmoStrOf(ownershipFor('late'), index());
    expect(late(row(20997))).toBe(60);
    expect(late(row(21012))).toBe(122);
    expect(late(row(TOXIC_BLOWPIPE))).toBe(0);

    // Without a bank nothing is found.
    expect(bestAmmoStrOf(ownershipOf(null), index())(row(TOXIC_BLOWPIPE))).toBe(0);
  });
});

describe('fillWeapon', () => {
  it('one candidate is chosen by the index', () => {
    const whip = row(ABYSSAL_WHIP);
    const result = fillWeapon([whip], bare());

    expect(result).toEqual({ row: whip, basis: 'index', params: { cls: 'melee', a: 82, s: 82, t: 4 }, others: [] });
    expect(result.row).toBe(whip);
    expect(reasonSentence(reason('FILL_STAT', { basis: result.basis, ...result.params }))).toBe(
      "Not on the wiki's list for this setup. Estimated as the strongest melee weapon found in your synced bank that this setup can use" +
      ' (attack bonus 82, strength bonus 82, speed 4 ticks).',
    );

    // The terms are those of the estimate: the darts in the pipe, and one tick less for ranged.
    const pipe = fillWeapon([row(TOXIC_BLOWPIPE)], envFor(ownershipFor('mid')));
    expect(pipe.params).toEqual({ cls: 'ranged', a: 30, s: 46, t: 2 });

    expect(fillWeapon([], bare())).toBeNull();
    expect(fillWeapon(null, bare())).toBeNull();
    expect(fillWeapon([null, undefined], bare())).toBeNull();
  });

  it('never fills with a weapon-slot item that is no weapon', () => {
    // By the bare index a greegree (speed -1, no bonus) is 64 × √64 / 1 = 512: above the Ghrazi
    // rapier (503) and the Dragon hunter lance. It is no weapon, and does not compete.
    const greegree = named('Ninja monkey greegree (medium)');
    const kruk = named('Kruk monkey greegree');
    const rapier = named('Ghrazi rapier');
    const lance = named('Dragon hunter lance');
    expect(weaponIndex(rapier, 0)).toBeGreaterThan(weaponIndex(lance, 0));

    // Without the wiki's order the index alone decides between the two that are weapons.
    const byIndex = bare({ order: null });
    const result = fillWeapon([greegree, kruk, rapier, lance], byIndex);
    expect(result.row).toBe(rapier);
    expect(result.others).toEqual([lance]);
    expect(names(rankWeapons([greegree, lance, kruk, rapier], byIndex))).toEqual(['Ghrazi rapier', 'Dragon hunter lance']);
    // With it, they are still the only two that compete.
    expect(names(rankWeapons([greegree, lance, kruk, rapier], bare())).sort()).toEqual(['Dragon hunter lance', 'Ghrazi rapier']);
    // Nothing but greegrees: no weapon at all.
    expect(fillWeapon([greegree, kruk], bare())).toBeNull();
    expect(rankWeapons([greegree, kruk], bare())).toEqual([]);
    // The inactive Bow of Faerdhinen has no bonus left and is none either.
    expect(fillWeapon([row(25862)], bare())).toBeNull();
  });

  it('the wiki order decides between weapons that share three lists', () => {
    const whip = row(ABYSSAL_WHIP);
    const scimitar = row(DRAGON_SCIMITAR);
    // 17 weapon lists of weapon-lists.json name both, found by searching the file for the two
    // link targets. The whip stands in a row above the scimitar in 16 of them, as whip row /
    // scimitar row: Nightmare Zone "Melee (Prayer)" 3/5; Barbarian Assault "Melee (mid level)"
    // 1/3; Green dragon "Melee" 3/5; Grotesque Guardians "Melee" 4/5; Revenants "Melee" 4/5;
    // Ultimate Ironman Guide/Equipment "Melee" 3/4; Ultimate Ironman Guide/Slayer 4/5; Slayer
    // task/Trolls "Melee (Low level)" 1/2 and "Melee (Mountain trolls)" 3/4; Scurrius "Melee
    // (mid level)" 1/3; Budget Cutter 1/3; Moons of Peril "Blood Moon weapon" 4/5; Royal Titans
    // "Melee (Low Level)" 2/4; Slayer task/Custodian stalker "Melee (Single combat)" 2/4;
    // Gemstone Crab "Lower Level" 1/3; Shellbane gryphon "Melee" 3/5. In the seventeenth,
    // Nightmare Zone "Melee (Absorption + AFK)", both stand in row 5 and the whip one tier earlier.
    expect(weaponOrder().compare(ABYSSAL_WHIP, DRAGON_SCIMITAR)).toEqual({ shared: 17, aAbove: 17, bAbove: 0 });

    const result = fillWeapon([scimitar, whip], bare());
    expect(result).toEqual({ row: whip, basis: 'wikiOrder', params: { other: 'Dragon scimitar', lists: 17 }, others: [scimitar] });
    expect(reasonSentence(reason('FILL_STAT', { basis: result.basis, ...result.params }))).toBe(
      "Not on the wiki's list for this setup. Chosen because the wiki places it above Dragon scimitar in 17 of its other weapon lists.",
    );
  });

  it('the wiki order wins over the index, and the index decides where the wiki is silent', () => {
    const whip = row(ABYSSAL_WHIP);
    const fang = row(OSMUMTENS_FANG);
    // By the index the whip is ahead: 441.0 against 434.2.
    expect(weaponIndex(whip, 0)).toBeGreaterThan(weaponIndex(fang, 0));
    // The wiki names both in 25 weapon lists and never the whip above the fang; in one of
    // them (Grotesque Guardians "Melee", row 4) the two are equal alternatives.
    expect(weaponOrder().compare(OSMUMTENS_FANG, ABYSSAL_WHIP)).toEqual({ shared: 25, aAbove: 24, bAbove: 0 });

    const result = fillWeapon([whip, fang], bare());
    expect(result.row).toBe(fang);
    expect(result.basis).toBe('wikiOrder');
    expect(result.params).toEqual({ other: 'Abyssal whip', lists: 24 });

    // Fewer than three shared lists say nothing: two lists that put B above A leave it to the index.
    const a = { id: 1, name: 'A', category: 'Whip', speed: 4, offensive: { slash: 80 }, bonuses: { str: 80 } };
    const b = { id: 2, name: 'B', category: 'Whip', speed: 4, offensive: { slash: 10 }, bonuses: { str: 10 } };
    const twoLists = lettered({ weapon: [cell('B'), cell('A')] }, { weapon: [cell('B'), cell('A')] });
    expect(fillWeapon([a, b], bare({ order: twoLists }))).toMatchObject({ row: a, basis: 'index' });
    // Three do.
    const threeLists = lettered({ weapon: [cell('B'), cell('A')] }, { weapon: [cell('B'), cell('A')] }, { weapon: [cell('B'), cell('A')] });
    expect(fillWeapon([a, b], bare({ order: threeLists }))).toMatchObject({ row: b, basis: 'wikiOrder', params: { other: 'A', lists: 3 } });
    // Level counts say nothing either, however many lists there are.
    const level = lettered({ weapon: [cell('B'), cell('A')] }, { weapon: [cell('A'), cell('B')] }, { weapon: [cell('A / B')] }, { weapon: [cell('A / B')] });
    expect(level.compare(A, B)).toEqual({ shared: 4, aAbove: 1, bAbove: 1 });
    expect(fillWeapon([a, b], bare({ order: level }))).toMatchObject({ row: a, basis: 'index' });
    // Without an order the index is all there is.
    expect(fillWeapon([b, a], bare({ order: null }))).toMatchObject({ row: a, basis: 'index', others: [b] });
  });

  it("the ranking of the mid bank's weapons", () => {
    const ownership = ownershipFor('mid');
    const env = envFor(ownership);
    const rows = weaponsOf(ownership);

    // The nine melee and ranged weapons of the bank; its three staves do not compete. Behind
    // each: how many of the other eight it beats, and its index with the best ammunition found
    // (Rune darts 26, Amethyst arrows 55, Diamond bolts (e) 105).
    // Pairs the wiki decides, as above-below/shared lists: blowpipe over shortbow 15-0/15 and
    // over crossbow 22-0/22; crossbow over shortbow 6-3/10; whip over scimitar 17-0/17. Every
    // other pair shares fewer than three lists and goes by the index. The shortbow, the whip
    // and the crossbow beat one another in a circle (index, index, wiki) and are level on six.
    // Of weapons that are level, the one the wiki's lists speak for comes first: the whip and
    // the crossbow each beat one weapon there, the shortbow none. Then the index.
    expect(names(rankWeapons(rows, env))).toEqual([
      'Toxic blowpipe', // 8, 533.2
      'Abyssal whip', // 6, one of them on the wiki's lists, 441.0
      'Rune crossbow', // 6, one of them on the wiki's lists, 419.4
      'Magic shortbow (i)', // 6, none on the wiki's lists, 467.7
      'Dragon scimitar', // 4, 372.0
      'Rune dart', // 3, 360.0
      "Dharok's greataxe", // 2, 312.0
      'Dragon dagger', // 1, 265.1
      'Granite maul', // 0, 246.0
    ]);
    // The wiki's lists do not place the blowpipe above the whip, which stands next. Its index is
    // the highest of the nine, so the index is what is said.
    expect(fillWeapon(rows, env)).toMatchObject({ row: row(TOXIC_BLOWPIPE), basis: 'index', params: { cls: 'ranged', a: 30, s: 46, t: 2 } });

    // Selection asks per combat class. Among the ranged weapons the crossbow stands before the
    // shortbow: it beats it on the wiki's lists and no whip stands between them.
    const ofClass = (cls) => rows.filter((entry) => weaponFacts(entry).cls === cls);
    expect(names(rankWeapons(ofClass('melee'), env))).toEqual(['Abyssal whip', 'Dragon scimitar', "Dharok's greataxe", 'Dragon dagger', 'Granite maul']);
    expect(names(rankWeapons(ofClass('ranged'), env))).toEqual(['Toxic blowpipe', 'Rune crossbow', 'Magic shortbow (i)', 'Rune dart']);
    expect(fillWeapon(ofClass('ranged'), env)).toMatchObject({ basis: 'wikiOrder', params: { other: 'Rune crossbow', lists: 22 } });
    // Tried only when no melee or ranged weapon is: the trident is the one staff of the curated
    // order; the other two have no magic damage and go by magic attack (15 and 10).
    expect(names(rankWeapons(ofClass('magic'), env))).toEqual(['Trident of the Seas', 'Ancient staff', "Iban's staff (u)"]);
  });

  it("the ranking of the late bank's weapons", () => {
    const ownership = ownershipFor('late');
    const env = envFor(ownership);
    const rows = weaponsOf(ownership);

    // The seventeen melee and ranged weapons of the bank. Behind each: how many of the other
    // sixteen it beats, and its index (the bank holds Dragon arrows 60 and dragon bolts 122,
    // and no dart for the blowpipe).
    // Pairs the wiki decides, as above-below/shared lists.
    //   Ranged: Twisted bow over Bow of Faerdhinen 40-3/44, over the blowpipe 19-8/39 and over
    //   the Dragon hunter crossbow 11-5/16; blowpipe over the bow 31-6/46 and over the
    //   crossbow 8-3/13; crossbow over the bow 13-2/16.
    //   Melee: Scythe over lance 10-0/11, rapier 26-3/30, Voidwaker 3-0/3, fang 32-2/34, whip
    //   21-0/21, Emberlight 3-2/5 and Arclight 3-2/5; lance over rapier 20-3/23, fang 15-5/23
    //   and whip 10-0/10; fang over rapier 30-17/49, Voidwaker 7-2/10 and whip 24-0/25; rapier
    //   over Voidwaker 10-0/10 and whip 29-0/29; Emberlight over rapier 4-0/4, fang 8-0/8, whip
    //   5-0/5 and Arclight 14-0/14; Arclight over rapier 3-0/4, fang 4-1/6 and whip 3-0/4.
    //   Across the classes: Scythe over blowpipe 6-0/6; bow 4-1/6 and blowpipe 4-0/6 over fang.
    // The Bandos godsword, the claws, the warhammer and the two tools share three lists with
    // nothing here, so the index alone places them. Four weapons are level on thirteen. Of
    // those the one the wiki's lists speak for most comes first: the Scythe beats eight
    // weapons there, the bow and the crossbow one each, the godsword none.
    const ranking = rankWeapons(rows, env);
    expect(names(ranking)).toEqual([
      'Scythe of Vitur', // 13, eight of them on the wiki's lists, 382.2
      'Bow of Faerdhinen', // 13, one, 588.9
      'Dragon hunter crossbow', // 13, one, 469.1
      'Bandos godsword', // 13, none, 457.3
      'Dragon hunter lance', // 11, 408.9
      'Ghrazi rapier', // 10, 502.6
      'Toxic blowpipe', // 9, three of them on the wiki's lists, 407.2
      'Twisted bow', // 9, three, 333.4
      'Voidwaker', // 9, none, 432.0
      "Osmumten's fang", // 8, 434.2
      'Abyssal whip', // 7, 441.0
      'Emberlight', // 6, 222.8
      'Dragon claws', // 5, 330.0
      'Dragon warhammer', // 4, 313.1
      'Arclight', // 3, 181.8
      'Dragon pickaxe', // 1, 214.1; the lower id of two with the same index
      'Crystal axe', // 1, 214.1
    ]);
    // The Scythe is not above the bow on the wiki's lists, and its index is not the highest
    // (the bow's is). What is true of it is said: the wiki places it above the lance.
    expect(fillWeapon(rows, env)).toMatchObject({ row: row(22325), basis: 'wikiOrder', params: { other: 'Dragon hunter lance', lists: 10 } });

    // Selection asks per combat class, and there the wiki's order shows: the Twisted bow
    // beats the three other ranged weapons, the blowpipe two, the crossbow one.
    const ofClass = (cls) => rows.filter((entry) => weaponFacts(entry).cls === cls);
    expect(names(rankWeapons(ofClass('ranged'), env))).toEqual(['Twisted bow', 'Toxic blowpipe', 'Dragon hunter crossbow', 'Bow of Faerdhinen']);
    expect(fillWeapon(ofClass('ranged'), env)).toMatchObject({ basis: 'wikiOrder', params: { other: 'Toxic blowpipe', lists: 19 } });
    // Among the thirteen melee weapons the godsword and the Scythe both beat eleven: the
    // godsword everything but the rapier, by its index of 457.3; the Scythe everything but the
    // godsword. The wiki lists the godsword among the special-attack weapons, so its weapon
    // lists say nothing about it; they place the Scythe above seven of the others. The Scythe
    // comes first. (By the index alone the godsword did, and was then called "the strongest
    // melee weapon found" although the rapier's index is higher.)
    expect(names(rankWeapons(ofClass('melee'), env))).toEqual([
      'Scythe of Vitur', // 11, seven of them on the wiki's lists
      'Bandos godsword', // 11, none
      'Dragon hunter lance', // 9
      "Osmumten's fang", // 7, three on the wiki's lists, 434.2
      'Ghrazi rapier', // 7, two, 502.6
      'Voidwaker', // 7, none, 432.0
      'Emberlight', // 6
      'Abyssal whip', // 5, 441.0
      'Dragon claws', // 5, 330.0
      'Dragon warhammer', // 4
      'Arclight', // 3
      'Dragon pickaxe', // 1
      'Crystal axe', // 1
    ]);
    const melee = fillWeapon(ofClass('melee'), env);
    expect(melee).toMatchObject({ row: row(22325), basis: 'wikiOrder', params: { other: 'Dragon hunter lance', lists: 10 } });
    expect(names(melee.others)).toEqual(['Bandos godsword', 'Dragon hunter lance']);
    // The staff of the curated order before the Sanguinesti staff; the wand has no place in it.
    expect(names(rankWeapons(ofClass('magic'), env))).toEqual(["Tumeken's shadow", 'Sanguinesti staff', 'Kodai wand']);
  });

  it('says "the strongest" only of the weapon with the highest index, and a true thing of any other', () => {
    const weapon = (id, name, attack) => ({ id, name, category: 'Whip', speed: 4, offensive: { slash: attack }, bonuses: { str: attack } });
    // By the index: X, P, V, Y, Z.
    const [p, x, y, z, v] = [weapon(1, 'P', 60), weapon(2, 'X', 90), weapon(3, 'Y', 20), weapon(4, 'Z', 10), weapon(5, 'V', 30)];
    const indexOf = (entry) => weaponIndex(entry, 0);
    expect([x, p, v, y, z].map(indexOf)).toEqual([...[x, p, v, y, z].map(indexOf)].sort((a, b) => b - a));
    // The wiki places Y and Z above X in three lists each, and says nothing about P and V.
    const lists = [1, 2, 3].flatMap(() => [{ weapon: [cell('Y'), cell('X')] }, { weapon: [cell('Z'), cell('X')] }]);
    const order = buildWeaponOrder(lists, (name) => ({ P: [1], X: [2], Y: [3], Z: [4], V: [5] })[name] ?? []);
    const env = bare({ order });

    // P beats V, Y and Z by its index and loses to X: three wins, the most. Y (X on the wiki's
    // lists, Z by the index), X (P and V by the index) and V (Y and Z) have two each; of those
    // the one with a win on the wiki's lists comes first, then the higher index. Z beats X alone.
    expect(names(rankWeapons([z, y, x, p, v], env))).toEqual(['P', 'Y', 'X', 'V', 'Z']);
    // P stands first, and no sentence of the catalogue is true of it: its index is not the
    // highest (X has it), and the wiki places it above nothing. Y is the first of which one is.
    const result = fillWeapon([z, y, x, p, v], env);
    expect(result).toMatchObject({ row: y, basis: 'wikiOrder', params: { other: 'X', lists: 3 } });
    expect(names(result.others)).toEqual(['P', 'X']);
    // Without X the index of P is the highest, and it is the pick.
    expect(fillWeapon([z, y, p, v], env)).toMatchObject({ row: p, basis: 'index' });
    // The weapon with the highest index is always one a sentence is true of: there is always a pick.
    expect(fillWeapon([x, p], env)).toMatchObject({ row: x, basis: 'index' });
  });

  it('the winner is the first of the ranking and the ranking does not depend on the order given', () => {
    const ownership = ownershipFor('mid');
    const env = envFor(ownership);
    const rows = weaponsOf(ownership);
    const ranking = rankWeapons(rows, env);

    expect(rankWeapons([...rows].reverse(), env)).toEqual(ranking);
    expect(fillWeapon(rows, env).row).toBe(ranking[0]);
    expect(fillWeapon([...rows].reverse(), env)).toEqual(fillWeapon(rows, env));
    // A row given twice competes once.
    expect(rankWeapons([...rows, ...rows], env)).toEqual(ranking);
    // The rows given are left as they were.
    expect(rows).toEqual(weaponsOf(ownership));
  });

  it('magic weapons compete only when no melee or ranged weapon is found', () => {
    const trident = row(TRIDENT_OF_THE_SEAS);
    const staff = row(ANCIENT_STAFF);
    const dagger = row(DRAGON_DAGGER_PP);

    // A dagger is all the melee there is: the two staves are not even "next".
    expect(fillWeapon([trident, staff, dagger], bare())).toEqual({
      row: dagger,
      basis: 'index',
      params: { cls: 'melee', a: 40, s: 40, t: 4 },
      others: [],
    });
    expect(names(rankWeapons([trident, staff, dagger], bare()))).toEqual(['Dragon dagger']);

    const magic = fillWeapon([staff, trident], bare());
    expect(magic).toEqual({ row: trident, basis: 'magicOrder', params: {}, others: [staff] });
    expect(reasonSentence(reason('FILL_STAT', { basis: magic.basis, ...magic.params }))).toBe(
      "Not on the wiki's list for this setup. Chosen by GearScape's fixed order of magic weapons.",
    );
  });

  it('magic weapons follow the powered-staff order', () => {
    const rows = [STAFF_OF_FIRE, ANCIENT_STAFF, TRIDENT_OF_THE_SEAS, IBANS_STAFF_U, KODAI_WAND, SANGUINESTI_STAFF, TUMEKENS_SHADOW, WARPED_SCEPTRE, EYE_OF_AYAK, TRIDENT_OF_THE_SWAMP].map(row);

    expect(names(rankWeapons(rows, bare()))).toEqual([
      // The six places of powered-staff-order.json.
      "Tumeken's shadow",
      'Eye of Ayak',
      'Sanguinesti staff',
      'Trident of the Swamp',
      'Trident of the Seas',
      'Warped sceptre',
      // Then by magic damage (the wand has 15%), then by magic attack: 15, 10 and 10, the
      // lower id first (Staff of fire 1387, Iban's staff (u) 12658).
      'Kodai wand',
      'Ancient staff',
      'Staff of fire',
      "Iban's staff (u)",
    ]);

    // Both members of a place rank alike: the holy staff, the enhanced trident, an alias.
    const holy = row(25731);
    const enhanced = row(22288);
    expect(names(rankWeapons([row(WARPED_SCEPTRE), enhanced, holy], bare()))).toEqual(['Holy sanguinesti staff', 'Trident of the Seas (e)', 'Warped sceptre']);
    const ornamented = { ...row(TRIDENT_OF_THE_SEAS), id: 33322, name: 'Trident of the Seas (or)' };
    expect(fillWeapon([row(WARPED_SCEPTRE), ornamented], bare()).row).toBe(ornamented);

    // A powered staff the table does not name comes after it, by magic attack, and before any
    // other magic weapon: the two sceptres (22 and 15) outside the Wilderness.
    const sceptres = [row(KODAI_WAND), row(THAMMARONS_SCEPTRE), row(ACCURSED_SCEPTRE), row(WARPED_SCEPTRE)];
    expect(names(rankWeapons(sceptres, bare()))).toEqual(['Warped sceptre', 'Accursed sceptre', "Thammaron's sceptre", 'Kodai wand']);
    // Without the table nothing is ranked by it: magic attack 22, 15 and 12.
    expect(names(rankWeapons(sceptres, bare({ staffOrder: null })))).toEqual(['Accursed sceptre', "Thammaron's sceptre", 'Warped sceptre', 'Kodai wand']);
  });

  it('a Wilderness sceptre comes first only when env.wilderness', () => {
    const rows = [row(TUMEKENS_SHADOW), row(THAMMARONS_SCEPTRE), row(ACCURSED_SCEPTRE), row(TRIDENT_OF_THE_SEAS)];

    expect(names(rankWeapons(rows, bare({ wilderness: true })))).toEqual(['Accursed sceptre', "Thammaron's sceptre", "Tumeken's shadow", 'Trident of the Seas']);
    expect(fillWeapon(rows, bare({ wilderness: true }))).toMatchObject({ row: row(ACCURSED_SCEPTRE), basis: 'magicOrder' });

    expect(names(rankWeapons(rows, bare()))).toEqual(["Tumeken's shadow", 'Trident of the Seas', 'Accursed sceptre', "Thammaron's sceptre"]);
    expect(fillWeapon(rows, bare()).row).toBe(row(TUMEKENS_SHADOW));
  });

  it('others are the next two', () => {
    const ownership = ownershipFor('mid');
    const env = envFor(ownership);
    const rows = weaponsOf(ownership);
    const [first, second, third] = rankWeapons(rows, env);
    const result = fillWeapon(rows, env);

    expect(result.row).toBe(first);
    expect(result.others).toEqual([second, third]);
    expect(result.others[0]).toBe(second);
    // Their names are what OTHER_CANDIDATES lists.
    expect(reasonSentence(reason('OTHER_CANDIDATES', { items: names(result.others) }))).toBe(
      `Next by the same estimate: ${second.name}, ${third.name}.`,
    );

    expect(fillWeapon([row(ABYSSAL_WHIP), row(DRAGON_SCIMITAR)], env).others).toEqual([row(DRAGON_SCIMITAR)]);
    const magic = fillWeapon([row(STAFF_OF_FIRE), row(ANCIENT_STAFF), row(KODAI_WAND), row(TRIDENT_OF_THE_SEAS)], env);
    expect(names([magic.row, ...magic.others])).toEqual(['Trident of the Seas', 'Kodai wand', 'Ancient staff']);
  });
});

describe('fillSlot', () => {
  const gloves = (name) => named(name);
  const inline = (id, offensive, bonuses, defensive = {}) => ({ id, name: `Test ${id}`, slot: 'hands', offensive, bonuses, defensive });

  it('melee compares strength first', () => {
    // Ferocious gloves: strength 14. Barrows gloves: strength 12.
    const rows = [gloves('Barrows gloves'), gloves('Ferocious gloves')];
    const env = { cls: 'melee', weaponRow: row(ABYSSAL_WHIP) };

    expect(fillSlot('hands', rows, env)).toEqual({ row: gloves('Ferocious gloves'), metric: 'strength bonus', value: 14 });
    expect(fillSlot('hands', [...rows].reverse(), env).row).toBe(gloves('Ferocious gloves'));
    expect(fillSlot('hands', [gloves('Barrows gloves'), gloves('Combat bracelet')], env)).toEqual({
      row: gloves('Barrows gloves'),
      metric: 'strength bonus',
      value: 12,
    });
  });

  it("melee then compares the attack bonus of the picked weapon's best type", () => {
    const stabby = inline(1, { stab: 10, slash: 0, crush: 0 }, { str: 4 });
    const slashy = inline(2, { stab: 0, slash: 10, crush: 0 }, { str: 4 });

    // The whip slashes (82); the fang stabs (105 against 75).
    expect(fillSlot('hands', [stabby, slashy], { cls: 'melee', weaponRow: row(ABYSSAL_WHIP) }).row).toBe(slashy);
    expect(fillSlot('hands', [stabby, slashy], { cls: 'melee', weaponRow: row(OSMUMTENS_FANG) }).row).toBe(stabby);
    // Without a weapon each row counts by its own best type, and a tie goes to the lower id.
    expect(fillSlot('hands', [slashy, stabby], { cls: 'melee', weaponRow: null }).row).toBe(stabby);
    expect(fillSlot('hands', [slashy, stabby], { cls: 'melee' }).row).toBe(stabby);
  });

  it('ranged and magic compare their own bonuses', () => {
    // Zaryte vambraces: ranged strength 2. Barrows gloves: ranged attack 12, against 11 of the vambraces.
    const hands = [gloves("Black d'hide vambraces"), gloves('Barrows gloves'), gloves('Zaryte vambraces'), gloves('Tormented bracelet')];

    expect(fillSlot('hands', hands, { cls: 'ranged', weaponRow: row(RUNE_CROSSBOW) })).toEqual({
      row: gloves('Zaryte vambraces'),
      metric: 'ranged strength',
      value: 2,
    });
    expect(fillSlot('hands', hands.slice(0, 2), { cls: 'ranged', weaponRow: null })).toEqual({
      row: gloves('Barrows gloves'),
      metric: 'ranged attack',
      value: 12,
    });
    // equipment.json holds magic damage in tenths of a percent: 50 is the 5% the game shows.
    expect(gloves('Tormented bracelet').bonuses.magic_str).toBe(50);
    expect(fillSlot('hands', hands, { cls: 'magic', weaponRow: row(TRIDENT_OF_THE_SEAS) })).toEqual({
      row: gloves('Tormented bracelet'),
      metric: 'magic damage',
      value: 5,
    });
    expect(fillSlot('hands', hands.slice(0, 3), { cls: 'magic', weaponRow: null })).toEqual({
      row: gloves('Barrows gloves'),
      metric: 'magic attack',
      value: 6,
    });
    // Ammunition: the highest ranged strength.
    expect(fillSlot('ammo', [named('Rune arrow'), named('Amethyst arrow')], { cls: 'ranged', weaponRow: row(MAGIC_SHORTBOW_I) })).toEqual({
      row: named('Amethyst arrow'),
      metric: 'ranged strength',
      value: 55,
    });
  });

  it('without a class compares prayer, then the defence bonuses', () => {
    expect(fillSlot('ammo', [named('Holy blessing'), named("Rada's blessing 4")], { cls: null, weaponRow: null })).toEqual({
      row: named("Rada's blessing 4"),
      metric: 'prayer bonus',
      value: 2,
    });
    // Void knight gloves: 6 + 6 + 6 + 4 + 6 = 28. Leather gloves: 0 + 1 + 2 + 0 + 0 = 3.
    expect(fillSlot('hands', [gloves('Leather gloves'), row(8842)], { cls: null })).toEqual({ row: row(8842), metric: 'total defence bonus', value: 28 });
    expect(fillSlot('hands', [gloves('Leather gloves'), row(8842)])).toEqual({ row: row(8842), metric: 'total defence bonus', value: 28 });
    // "mixed" is no class to compare by. Barrows gloves: 12 + 12 + 12 + 6 + 12 = 54.
    expect(fillSlot('hands', [gloves('Barrows gloves'), row(8842)], { cls: 'mixed' })).toEqual({
      row: gloves('Barrows gloves'),
      metric: 'total defence bonus',
      value: 54,
    });
  });

  it('returns null when nothing has a positive value', () => {
    // Graceful gloves have no bonus at all.
    expect(fillSlot('hands', [gloves('Graceful gloves')], { cls: 'melee', weaponRow: row(ABYSSAL_WHIP) })).toBeNull();
    expect(fillSlot('hands', [], { cls: 'melee', weaponRow: null })).toBeNull();
    expect(fillSlot('hands', null, { cls: 'melee', weaponRow: null })).toBeNull();
    // The best row by the comparison is the one looked at: with strength level, the bracelet
    // (melee attack 0) stands before the vambraces (−8), and it has nothing for melee.
    expect(fillSlot('hands', [inline(1, {}, {}), inline(2, { stab: -8, slash: -8, crush: -8 }, { prayer: 1 })], { cls: 'melee', weaponRow: null })).toBeNull();
    // A bonus below zero is no reason to wear a thing.
    expect(fillSlot('hands', [inline(1, { magic: -10 }, { str: -1 }, { stab: -3 })], { cls: 'magic' })).toBeNull();
  });

  it('names the metric that decided', () => {
    const melee = { cls: 'melee', weaponRow: row(ABYSSAL_WHIP) };

    // The first component in which the best row is above zero.
    expect(fillSlot('hands', [inline(1, { slash: 5 }, { str: 0, prayer: 3 })], melee)).toMatchObject({ metric: 'attack bonus', value: 5 });
    expect(fillSlot('hands', [inline(1, { slash: 0 }, { str: 0, prayer: 3 })], melee)).toMatchObject({ metric: 'prayer bonus', value: 3 });
    // Black d'hide vambraces give a melee setup nothing but defence: 4 + 5 + 5 + 8 + 0.
    expect(fillSlot('hands', [gloves("Black d'hide vambraces")], melee)).toEqual({
      row: gloves("Black d'hide vambraces"),
      metric: 'total defence bonus',
      value: 22,
    });
    // Every metric makes the sentence of the catalogue.
    const result = fillSlot('hands', [gloves('Barrows gloves')], melee);
    expect(reasonSentence(reason('FILL_STAT', { basis: 'slotStat', metric: result.metric, value: result.value }))).toBe(
      "Not on the wiki's list for this setup. Highest strength bonus among the items found in your synced bank that this setup can use (12).",
    );
    // Magic damage is given in percent, and the sentence says so.
    const magic = fillSlot('hands', [gloves('Tormented bracelet')], { cls: 'magic', weaponRow: row(TRIDENT_OF_THE_SEAS) });
    expect(reasonSentence(reason('FILL_STAT', { basis: 'slotStat', metric: magic.metric, value: magic.value }))).toBe(
      "Not on the wiki's list for this setup. Highest magic damage among the items found in your synced bank that this setup can use (5%).",
    );
  });

  it('names a metric the row leads in among the candidates', () => {
    // The sentence says "highest … among the items … that this setup can use": the bonus named
    // is one no other candidate has more of.
    // Helm of Neitiznot: ranged attack 0, prayer 3, defences 127. Proselyte sallet: ranged attack
    // −3, prayer 4, defences 74. For a ranged setup the helm without the penalty stands first,
    // but its prayer bonus is not the highest found. It leads in the defences.
    const ranged = { cls: 'ranged', weaponRow: row(RUNE_CROSSBOW) };
    const helms = [named('Proselyte sallet'), named('Helm of Neitiznot')];

    expect(fillSlot('head', helms, ranged)).toEqual({ row: named('Helm of Neitiznot'), metric: 'total defence bonus', value: 127 });
    // Alone, its prayer bonus is the highest there is.
    expect(fillSlot('head', [named('Helm of Neitiznot')], ranged)).toEqual({ row: named('Helm of Neitiznot'), metric: 'prayer bonus', value: 3 });
    // Level with another row is still the highest.
    const level = [inline(1, {}, { prayer: 3 }), inline(2, {}, { prayer: 3 })];
    expect(fillSlot('hands', level, { cls: 'ranged', weaponRow: null })).toMatchObject({ row: level[0], metric: 'prayer bonus', value: 3 });

    // A row can stand first for having no penalty and have more of nothing above zero than the
    // others. It is worn all the same: the best row by the ordered bonuses is the one to wear
    // (amendment 8.5). What is named is then the bonus that put it first, with the value it
    // has there. The early bank's shields for a ranged setup are the Rune kiteshield (ranged
    // attack −3, defences 183), the Anti-dragon shield (34) and the Mirror shield (45): the
    // kiteshield's penalty comes before its defences.
    const shields = [named('Mirror shield'), named('Anti-dragon shield'), named('Rune kiteshield')];
    expect(shields.map((shield) => shield.offensive.ranged)).toEqual([0, 0, -3]);
    expect(fillSlot('shield', shields, ranged)).toEqual({ row: named('Mirror shield'), metric: 'ranged attack', value: 0 });
    expect(fillSlot('shield', shields.slice(0, 2), ranged)).toEqual({ row: named('Mirror shield'), metric: 'total defence bonus', value: 45 });
    const plain = inline(1, {}, { prayer: 3 }, { stab: 5 });
    const penalised = inline(2, { ranged: -3 }, { prayer: 4 }, { stab: 9 });
    expect(fillSlot('hands', [plain, penalised], { cls: 'ranged', weaponRow: null })).toEqual({ row: plain, metric: 'ranged attack', value: 0 });
    // The row that is worn is always the first of the comparison, whatever is named.
    const strong = inline(3, { ranged: 9 }, { ranged_str: 2 });
    expect(fillSlot('hands', [plain, penalised, strong], { cls: 'ranged', weaponRow: null })).toEqual({ row: strong, metric: 'ranged strength', value: 2 });
  });

  it('compares the candidates alone, whatever else was found for the slot', () => {
    // The sentence speaks of the items the setup can use, which are the rows fillSlot is given.
    // Vorkath "Ranged" with the mid bank: the helms that may fill the slot are the Helm of
    // Neitiznot (prayer 3, defences 127) and the Proselyte sallet (ranged attack −3, prayer 4,
    // defences 74). The bank also holds Dharok's helm (defences 187), a piece of a set, which
    // is worn with its set or not at all: it is no row here and changes nothing.
    const ranged = { cls: 'ranged', weaponRow: row(RUNE_CROSSBOW) };
    const neitiznot = named('Helm of Neitiznot');
    const sallet = named('Proselyte sallet');
    const dharoks = row(4716);
    expect([neitiznot, sallet, dharoks].map((helm) => Object.values(helm.defensive).reduce((sum, value) => sum + value, 0))).toEqual([127, 74, 187]);
    expect([neitiznot, sallet, dharoks].map((helm) => helm.bonuses.prayer)).toEqual([3, 4, 0]);

    // The helm without the penalty stands first and leads in the defences.
    expect(fillSlot('head', [sallet, neitiznot], ranged)).toEqual({ row: neitiznot, metric: 'total defence bonus', value: 127 });
    // An env that names what else was found (as F7 of the plan's section 11 once read it) is
    // answered as one that does not: the best candidate is worn.
    expect(fillSlot('head', [sallet, neitiznot], { ...ranged, held: [sallet, neitiznot, dharoks] })).toEqual({ row: neitiznot, metric: 'total defence bonus', value: 127 });
    expect(fillSlot('head', [neitiznot], { ...ranged, held: [neitiznot, dharoks] })).toEqual({ row: neitiznot, metric: 'prayer bonus', value: 3 });

    const best = inline(1, { ranged: 9 }, { ranged_str: 2, prayer: 5 }, { stab: 50 });
    const lesser = inline(2, { ranged: 5 }, { ranged_str: 1, prayer: 1 }, { stab: 9 });
    expect(fillSlot('hands', [lesser], { cls: 'ranged', weaponRow: null, held: [best] })).toEqual({ row: lesser, metric: 'ranged strength', value: 1 });
    expect(fillSlot('hands', [lesser, best], { cls: 'ranged', weaponRow: null })).toEqual({ row: best, metric: 'ranged strength', value: 2 });
  });

  it('slotMetric gives the value a FILL_STAT sentence states', () => {
    const whip = row(ABYSSAL_WHIP);
    const gloveRow = gloves('Barrows gloves');

    expect(slotMetric('strength bonus')(gloveRow)).toBe(12);
    expect(slotMetric('ranged attack')(gloveRow)).toBe(12);
    expect(slotMetric('magic attack')(gloveRow)).toBe(6);
    expect(slotMetric('prayer bonus')(named('Proselyte sallet'))).toBe(4);
    expect(slotMetric('total defence bonus')(gloveRow)).toBe(54);
    // Magic damage as the game shows it, in percent.
    expect(slotMetric('magic damage')(gloves('Tormented bracelet'))).toBe(5);
    expect(slotMetric('ranged strength')(named('Amethyst arrow'))).toBe(55);
    // The attack bonus is that of the weapon's best type; without a weapon, the row's own best.
    const stabby = inline(1, { stab: 10, slash: 3, crush: 0 }, {});
    expect(slotMetric('attack bonus', whip)(stabby)).toBe(3);
    expect(slotMetric('attack bonus', row(OSMUMTENS_FANG))(stabby)).toBe(10);
    expect(slotMetric('attack bonus', null)(stabby)).toBe(10);
    expect(slotMetric('attack bonus')(stabby)).toBe(10);
    // Every metric fillSlot names is one of these, and no other word is.
    for (const cls of ['melee', 'ranged', 'magic', null]) {
      const { metric, value, row: worn } = fillSlot('hands', [gloveRow], { cls, weaponRow: whip });
      expect(slotMetric(metric, whip)(worn), String(cls)).toBe(value);
    }
    expect(slotMetric('defence')).toBeNull();
    expect(slotMetric('constructor')).toBeNull();
    expect(slotMetric(null)).toBeNull();
  });

  it('compares only what is worn in the slot', () => {
    const rows = [gloves('Ferocious gloves'), named('Amulet of fury'), gloves('Barrows gloves')];

    expect(fillSlot('neck', rows, { cls: 'melee', weaponRow: null })).toEqual({ row: named('Amulet of fury'), metric: 'strength bonus', value: 8 });
    expect(fillSlot('ring', rows, { cls: 'melee', weaponRow: null })).toBeNull();
    // A row given twice is one row, and the rows given are left as they were.
    expect(fillSlot('hands', [...rows, ...rows], { cls: 'melee', weaponRow: null }).row).toBe(gloves('Ferocious gloves'));
    expect(rows).toEqual([gloves('Ferocious gloves'), named('Amulet of fury'), gloves('Barrows gloves')]);
  });
});

// The Wilderness rule (its plan's D12 and D13) walks every fill a slot could take, in the order
// fillSlot() ranks them, and measures a keeper's gain in the bonuses fillSlot() compares.
describe('rankSlot and comparedMetrics', () => {
  const gloves = (name) => named(name);
  const inline = (id, offensive, bonuses, defensive = {}) => ({ id, name: `Test ${id}`, slot: 'hands', offensive, bonuses, defensive });

  it('fill: rankSlot ranks as fillSlot and leaves out rows without a positive compared bonus', () => {
    const melee = { cls: 'melee', weaponRow: row(ABYSSAL_WHIP) };
    // Strength first: Ferocious gloves 14, Barrows gloves 12, Combat bracelet 6; Graceful gloves
    // have no bonus at all and are left out.
    const hands = [gloves('Combat bracelet'), gloves('Graceful gloves'), gloves('Barrows gloves'), gloves('Ferocious gloves')];
    expect(names(rankSlot('hands', hands, melee))).toEqual(['Ferocious gloves', 'Barrows gloves', 'Combat bracelet']);
    // fillSlot takes the first of the same order, whatever order the rows come in.
    for (const given of [hands, [...hands].reverse()]) {
      expect(fillSlot('hands', given, melee).row).toBe(rankSlot('hands', given, melee)[0]);
    }
    // A row that stands first for having no penalty, and has nothing above zero, is no fill: it
    // is not ranked, and the next row is (fillSlot itself answers null for such a pool).
    const plain = inline(1, {}, {});
    const penalised = inline(2, { stab: -8, slash: -8, crush: -8 }, { prayer: 1 });
    expect(rankSlot('hands', [plain, penalised], { cls: 'melee', weaponRow: null })).toEqual([penalised]);
    expect(fillSlot('hands', [plain, penalised], { cls: 'melee', weaponRow: null })).toBeNull();
    // Only rows of the slot, each once; nothing for no rows.
    expect(rankSlot('neck', [...hands, named('Amulet of fury'), named('Amulet of fury')], melee)).toEqual([named('Amulet of fury')]);
    expect(rankSlot('hands', null, melee)).toEqual([]);
    expect(rankSlot('hands', [], melee)).toEqual([]);
    // A new array; the rows given are left as they were.
    const given = [gloves('Barrows gloves'), gloves('Ferocious gloves')];
    rankSlot('hands', given, melee).reverse();
    expect(names(given)).toEqual(['Barrows gloves', 'Ferocious gloves']);
  });

  it('fill: comparedMetrics names the bonuses of each class in order', () => {
    expect(comparedMetrics('melee')).toEqual(['strength bonus', 'attack bonus', 'prayer bonus', 'total defence bonus']);
    expect(comparedMetrics('ranged')).toEqual(['ranged strength', 'ranged attack', 'prayer bonus', 'total defence bonus']);
    expect(comparedMetrics('magic')).toEqual(['magic damage', 'magic attack', 'prayer bonus', 'total defence bonus']);
    // No class, or one that is none to compare by: prayer, then the defences.
    for (const cls of [null, undefined, 'mixed']) expect(comparedMetrics(cls), String(cls)).toEqual(['prayer bonus', 'total defence bonus']);
    // Where a skill is trained among players who attack, the wiki asks for magic defence first.
    expect(comparedMetrics('defence')).toEqual(['magic defence bonus', 'total defence bonus', 'prayer bonus']);
    // Each a bonus slotMetric() reads, and a new array each time.
    for (const cls of ['melee', 'ranged', 'magic', null]) {
      for (const metric of comparedMetrics(cls)) expect(slotMetric(metric), metric).not.toBeNull();
    }
    comparedMetrics('melee').pop();
    expect(comparedMetrics('melee')).toHaveLength(4);
  });
});
