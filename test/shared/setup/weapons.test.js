// Weapon facts (amendment 8.5 and 8.6): the combat class of a weapon, whether it takes both
// hands, which ammunition it fires, and the class of any piece of gear by its bonuses. The
// rows are those of the equipment slice; a row no slice holds is written inline.
import { describe, expect, it } from 'vitest';
import { ammoFits, ammoKindOf, gearClass, weaponFacts } from '../../../src/shared/setup/weapons.js';
import { equipment } from './data.js';

// The row of an id, or of a name with one version.
const row = (id) => {
  const found = equipment().find((entry) => entry.id === id);
  if (!found) throw new Error(`the equipment slice has no row ${id}`);
  return found;
};

const ABYSSAL_WHIP = 4151;
const TOXIC_BLOWPIPE = 12926;
const RUNE_CROSSBOW = 9185;
const MAGIC_SHORTBOW_I = 12788;
const DHAROKS_GREATAXE = 4718;
const TRIDENT_OF_THE_SEAS = 11905;
const KARILS_CROSSBOW = 4734;
const HEAVY_BALLISTA = 19481;
const ECLIPSE_ATLATL = 29000;
const ANCIENT_STAFF = 4675;
const IBANS_STAFF_U = 12658;

describe('weaponFacts', () => {
  it('Abyssal whip: melee, one-handed, takes nothing', () => {
    expect(weaponFacts(row(ABYSSAL_WHIP))).toEqual({ cls: 'melee', twoHanded: false, takes: null });
  });

  it('Toxic blowpipe: ranged, two-handed, takes nothing', () => {
    // Category Thrown: the darts are inside the pipe, not in the ammo slot.
    expect(weaponFacts(row(TOXIC_BLOWPIPE))).toEqual({ cls: 'ranged', twoHanded: true, takes: null });
  });

  it('Rune crossbow takes bolts and Magic shortbow (i) takes arrows', () => {
    expect(weaponFacts(row(RUNE_CROSSBOW))).toEqual({ cls: 'ranged', twoHanded: false, takes: 'bolt' });
    expect(weaponFacts(row(MAGIC_SHORTBOW_I))).toEqual({ cls: 'ranged', twoHanded: true, takes: 'arrow' });
  });

  it("Dharok's greataxe: melee, two-handed", () => {
    expect(weaponFacts(row(DHAROKS_GREATAXE))).toEqual({ cls: 'melee', twoHanded: true, takes: null });
  });

  it('Trident of the seas: magic', () => {
    expect(weaponFacts(row(TRIDENT_OF_THE_SEAS))).toEqual({ cls: 'magic', twoHanded: false, takes: null });
  });

  it("Karil's crossbow takes bolt racks", () => {
    expect(weaponFacts(row(KARILS_CROSSBOW)).takes).toBe('boltRack');
    // Every version of it: the name starts with "Karil's crossbow".
    const inline = { name: "Karil's crossbow", version: '100', category: 'Crossbow', isTwoHanded: true, offensive: { ranged: 84 } };
    expect(weaponFacts(inline)).toEqual({ cls: 'ranged', twoHanded: true, takes: 'boltRack' });
  });

  it('a ballista takes javelins and an atlatl takes atlatl darts, whatever their category', () => {
    // The calculator files the ballistas under Crossbow and the atlatl under Bow.
    expect(row(HEAVY_BALLISTA).category).toBe('Crossbow');
    expect(weaponFacts(row(HEAVY_BALLISTA)).takes).toBe('javelin');
    expect(row(ECLIPSE_ATLATL).category).toBe('Bow');
    expect(weaponFacts(row(ECLIPSE_ATLATL)).takes).toBe('atlatlDart');
  });

  it('a bow that makes its own arrows takes nothing', () => {
    const named = (name) => equipment().filter((entry) => entry.name === name);

    // Every version of each: charged and inactive, and the two Wilderness bows.
    for (const name of ['Bow of Faerdhinen', 'Crystal bow', "Craw's bow", 'Webweaver bow']) {
      expect(named(name).length, name).toBeGreaterThan(0);
      for (const entry of named(name)) {
        expect(entry.category, name).toBe('Bow');
        expect(weaponFacts(entry), `${name} ${entry.version}`).toEqual({ cls: 'ranged', twoHanded: true, takes: null });
      }
    }
    // The corrupted bow is an item of its own with the same start of the name.
    expect(weaponFacts({ name: 'Bow of Faerdhinen (c)', category: 'Bow', isTwoHanded: true }).takes).toBeNull();
    // Any other bow fires arrows: Twisted bow 20997.
    expect(weaponFacts(row(20997)).takes).toBe('arrow');
    expect(ammoFits(equipment().find((entry) => entry.name === 'Rune arrow'), named('Bow of Faerdhinen')[0])).toBe(false);
  });

  it('a staff is magic when its magic attack is at least a quarter of its best melee attack', () => {
    // Ancient staff: magic 15, crush 40. Iban's staff (u): magic 10, crush 40, which is exactly a quarter.
    expect(weaponFacts(row(ANCIENT_STAFF)).cls).toBe('magic');
    expect(weaponFacts(row(IBANS_STAFF_U)).cls).toBe('magic');

    const staff = (magic, crush) => ({ name: 'Test staff', category: 'Staff', offensive: { stab: 0, slash: 0, crush, magic, ranged: 0 } });
    // 17 is less than a quarter of 70 (17.5): a battlestaff that is swung.
    expect(weaponFacts(staff(17, 70)).cls).toBe('melee');
    expect(weaponFacts(staff(18, 70)).cls).toBe('magic');
    expect(weaponFacts(staff(0, 0)).cls).toBe('melee');
    expect(weaponFacts({ ...staff(25, 0), category: 'Powered Staff' }).cls).toBe('magic');
    expect(weaponFacts({ ...staff(25, 0), category: 'Bladed Staff' }).cls).toBe('magic');
    // The magic attack of a weapon that is no staff does not make it a magic weapon.
    expect(weaponFacts({ ...staff(25, 0), category: 'Slash Sword' }).cls).toBe('melee');
  });

  it('thrown weapons, chinchompas and salamanders are ranged', () => {
    for (const category of ['Bow', 'Crossbow', 'Thrown', 'Chinchompas', 'Salamander']) {
      expect(weaponFacts({ name: 'Test', category }).cls, category).toBe('ranged');
    }
    for (const category of ['Whip', 'Scythe', 'Bulwark', 'Unarmed', '']) {
      expect(weaponFacts({ name: 'Test', category }).cls, category).toBe('melee');
    }
  });

  it('answers for a row that is none', () => {
    expect(weaponFacts(null)).toEqual({ cls: 'melee', twoHanded: false, takes: null });
    expect(weaponFacts(undefined)).toEqual({ cls: 'melee', twoHanded: false, takes: null });
    // Two-handed only when the row says so.
    expect(weaponFacts({ name: 'Test', isTwoHanded: 'yes' }).twoHanded).toBe(false);
  });
});

describe('ammoKindOf', () => {
  const named = (name) => equipment().find((entry) => entry.name === name);

  it('names what an ammo-slot item is', () => {
    expect(ammoKindOf(named('Ruby bolts (e)'))).toBe('bolt');
    expect(ammoKindOf(named('Broad bolts'))).toBe('bolt');
    expect(ammoKindOf(named('Rune arrow'))).toBe('arrow');
    expect(ammoKindOf(named('Amethyst arrow'))).toBe('arrow');
    expect(ammoKindOf(named('Holy blessing'))).toBe('blessing');
    expect(ammoKindOf(named("Rada's blessing 4"))).toBe('blessing');
    expect(ammoKindOf(named('Dragon javelin'))).toBe('javelin');
    expect(ammoKindOf(named('Atlatl dart'))).toBe('atlatlDart');
  });

  it('a bolt rack is not a bolt', () => {
    expect(ammoKindOf(named('Bolt rack'))).toBe('boltRack');
    expect(ammoKindOf({ name: 'Bolt rack' })).toBe('boltRack');
  });

  it('is "other" for anything else', () => {
    expect(ammoKindOf({ name: 'Mith grapple' })).toBe('other');
    // A dart is thrown, not fired: it is no ammunition of any weapon the table of 8.6 names.
    expect(ammoKindOf(named('Dragon dart'))).toBe('other');
    expect(ammoKindOf(null)).toBe('other');
    expect(ammoKindOf({})).toBe('other');
  });
});

describe('ammoFits', () => {
  const named = (name) => equipment().find((entry) => entry.name === name);

  it('is true for the kind the weapon takes and for no other', () => {
    expect(ammoFits(named('Ruby bolts (e)'), row(RUNE_CROSSBOW))).toBe(true);
    expect(ammoFits(named('Rune arrow'), row(RUNE_CROSSBOW))).toBe(false);
    expect(ammoFits(named('Rune arrow'), row(MAGIC_SHORTBOW_I))).toBe(true);
    expect(ammoFits(named('Ruby bolts (e)'), row(MAGIC_SHORTBOW_I))).toBe(false);
    expect(ammoFits(named('Dragon javelin'), row(HEAVY_BALLISTA))).toBe(true);
    expect(ammoFits(named('Atlatl dart'), row(ECLIPSE_ATLATL))).toBe(true);
    expect(ammoFits(named('Rune arrow'), row(ECLIPSE_ATLATL))).toBe(false);
  });

  it("only Karil's crossbow fires a bolt rack, and it fires nothing else", () => {
    expect(ammoFits(named('Bolt rack'), row(KARILS_CROSSBOW))).toBe(true);
    expect(ammoFits(named('Bolt rack'), row(RUNE_CROSSBOW))).toBe(false);
    expect(ammoFits(named('Ruby bolts (e)'), row(KARILS_CROSSBOW))).toBe(false);
  });

  it('nothing fits a weapon that takes no ammunition', () => {
    expect(ammoFits(named('Holy blessing'), row(ABYSSAL_WHIP))).toBe(false);
    expect(ammoFits(named('Rune arrow'), row(TOXIC_BLOWPIPE))).toBe(false);
    expect(ammoFits(named('Holy blessing'), row(RUNE_CROSSBOW))).toBe(false);
    expect(ammoFits(null, null)).toBe(false);
  });
});

describe('gearClass', () => {
  const named = (name) => equipment().find((entry) => entry.name === name);

  it('is the class of the largest offensive bonus', () => {
    // Barrows gloves: melee 12 + 12 = 24, ranged 12 + 0, magic 6 + 0.
    expect(gearClass(named('Barrows gloves'))).toBe('melee');
    // Ava's accumulator: ranged attack 4 and nothing else.
    expect(gearClass(named("Ava's accumulator"))).toBe('ranged');
    // Occult necklace: magic attack 12 and magic damage 50, which counts ten times: 512.
    expect(gearClass(named('Occult necklace'))).toBe('magic');
    // Rune boots: strength 2; magic -3 and ranged -1.
    expect(gearClass(named('Rune boots'))).toBe('melee');
  });

  it('is null for a piece without a positive offensive bonus', () => {
    expect(gearClass(named('Anti-dragon shield'))).toBeNull();
    expect(gearClass({ offensive: { stab: -5, slash: -5, crush: -5, magic: -10, ranged: -3 }, bonuses: {} })).toBeNull();
    expect(gearClass(null)).toBeNull();
    expect(gearClass({})).toBeNull();
  });

  it('on a tie takes the first of melee, ranged, magic', () => {
    expect(gearClass({ offensive: { stab: 5, ranged: 5, magic: 5 } })).toBe('melee');
    // Slayer helmet (i): ranged attack 3 and magic attack 3, no melee bonus.
    expect(gearClass(named('Slayer helmet (i)'))).toBe('ranged');
  });

  it('counts the strength bonus with the best melee attack only', () => {
    // stab 10 + strength 4 = 14 against ranged 13.
    expect(gearClass({ offensive: { stab: 10, slash: 2, crush: 1, ranged: 13 }, bonuses: { str: 4 } })).toBe('melee');
    expect(gearClass({ offensive: { stab: 10, ranged: 13 }, bonuses: { str: 2, ranged_str: 0 } })).toBe('ranged');
    expect(gearClass({ offensive: { stab: 10 }, bonuses: { str: 2, ranged_str: 13 } })).toBe('ranged');
  });
});
