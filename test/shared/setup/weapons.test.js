// Weapon facts (amendment 8.5 and 8.6): the combat class of a weapon, whether it takes both
// hands, which ammunition it fires, and the class of any piece of gear by its bonuses. And the
// label hint (8.4): what the label of a setup says about the weapon it is written for. The
// rows are those of the equipment slice; a row no slice holds is written inline.
import { describe, expect, it } from 'vitest';
import { resolveName } from '../../../src/shared/items/wikiIndex.js';
import { parseBucketCell } from '../../../src/shared/setup/gearCell.js';
import {
  LABEL_HINT_IGNORE,
  ammoFits,
  ammoKindOf,
  ammoTierKnown,
  gearClass,
  isUsableWeapon,
  labelClass,
  labelHint,
  listedWeaponRows,
  weaponFacts,
} from '../../../src/shared/setup/weapons.js';
import { plainText } from '../../../src/shared/setup/wikitext.js';
import { activity, equipment, groups, index, syntheticActivity, weaponLists } from './data.js';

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

  it('the Venator bow fires arrows', () => {
    // It is not one of the bows that make their own. The wiki's gear tables write arrows for
    // it wherever they name it: "Dragon arrow (if using a venator bow)" on Fortis Colosseum,
    // "Any arrow (if using Venator bow)" at The Whisperer, Amethyst arrows in row 1 of "Ranged
    // (Venator bow)" for Jellies. A blessing is written for the blowpipe beside it.
    const VENATOR_BOW = 27610;
    expect(row(VENATOR_BOW)).toMatchObject({ name: 'Venator bow', category: 'Bow' });
    expect(weaponFacts(row(VENATOR_BOW))).toEqual({ cls: 'ranged', twoHanded: true, takes: 'arrow' });
    for (const entry of equipment().filter((each) => each.name === 'Venator bow')) expect(weaponFacts(entry).takes, entry.version).toBe('arrow');
    expect(ammoFits(equipment().find((entry) => entry.name === 'Dragon arrow'), row(VENATOR_BOW))).toBe(true);

    const budget = activity('Fortis Colosseum/Strategies').variants.find((variant) => variant.label === 'Budget');
    const ammo = budget.gear.slots.ammo.flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));
    expect(ammo.map((alt) => [alt.wikiName, alt.annotations])).toEqual([
      ['Dragon arrow', ['if using a venator bow']],
      ["Rada's blessing 4", ['if using a toxic blowpipe']],
    ]);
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

describe('isUsableWeapon', () => {
  const named = (name, version) => {
    const found = equipment().find((entry) => entry.name === name && (version === undefined || entry.version === version));
    if (!found) throw new Error(`the equipment slice has no row named ${name}`);
    return found;
  };

  it('a weapon to fight with has an attack speed and a bonus of its class', () => {
    for (const id of [ABYSSAL_WHIP, TOXIC_BLOWPIPE, RUNE_CROSSBOW, MAGIC_SHORTBOW_I, DHAROKS_GREATAXE, TRIDENT_OF_THE_SEAS, ANCIENT_STAFF, HEAVY_BALLISTA, ECLIPSE_ATLATL]) {
      expect(isUsableWeapon(row(id)), row(id).name).toBe(true);
    }
    // A dart has no attack bonus of its own; its ranged strength makes it a weapon.
    expect(named('Rune dart', 'Unpoisoned')).toMatchObject({ speed: 3, offensive: { ranged: 0 }, bonuses: { ranged_str: 26 } });
    expect(isUsableWeapon(named('Rune dart', 'Unpoisoned'))).toBe(true);
  });

  it('a greegree is worn in the weapon slot and is no weapon', () => {
    // equipment.json gives the greegrees a speed of -1 and no bonus at all. The index divides by
    // the speed, so without this rule a greegree would outrank a Ghrazi rapier.
    for (const name of ['Ninja monkey greegree (medium)', 'Ninja monkey greegree (small)', 'Kruk monkey greegree', 'Gorilla greegree']) {
      expect(named(name)).toMatchObject({ slot: 'weapon', speed: -1 });
      expect(isUsableWeapon(named(name)), name).toBe(false);
    }
  });

  it('asks for both: a speed without a bonus is none, and a bonus without a speed is none', () => {
    // The inactive Bow of Faerdhinen keeps its speed and has no bonus left.
    expect(named('Bow of Faerdhinen', 'Inactive')).toMatchObject({ speed: 5, offensive: { ranged: 0 }, bonuses: { ranged_str: 0 } });
    expect(isUsableWeapon(named('Bow of Faerdhinen', 'Inactive'))).toBe(false);
    expect(isUsableWeapon(named('Bow of Faerdhinen', 'Charged'))).toBe(true);

    const whip = row(ABYSSAL_WHIP);
    expect(isUsableWeapon({ ...whip, speed: 0 })).toBe(false);
    expect(isUsableWeapon({ ...whip, speed: -1 })).toBe(false);
    expect(isUsableWeapon({ ...whip, speed: 1 })).toBe(false);
    expect(isUsableWeapon({ ...whip, speed: 2 })).toBe(true);
    expect(isUsableWeapon({ ...whip, speed: undefined })).toBe(false);
    // The bonus must be one of the weapon's own class: a melee weapon with magic attack alone is none.
    const none = { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 };
    expect(isUsableWeapon({ ...whip, offensive: { ...none, magic: 5 }, bonuses: { str: 0, ranged_str: 0, magic_str: 0, prayer: 0 } })).toBe(false);
    expect(isUsableWeapon({ ...whip, offensive: none, bonuses: { str: 1, ranged_str: 0, magic_str: 0, prayer: 0 } })).toBe(true);
    expect(isUsableWeapon({ ...whip, offensive: none, bonuses: { str: 0, ranged_str: 0, magic_str: 0, prayer: 5 } })).toBe(false);
    expect(isUsableWeapon(null)).toBe(false);
    expect(isUsableWeapon(undefined)).toBe(false);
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

const DRAGON_HUNTER_CROSSBOW = 21012;
const ARMADYL_CROSSBOW = 11785;
const BOW_OF_FAERDHINEN = 25865;
const TWISTED_BOW = 20997;
const SCYTHE_OF_VITUR = 22325;
const TUMEKENS_SHADOW = 27275;
const EYE_OF_AYAK = 31113;
const OSMUMTENS_FANG = 26219;

// The one table variant of a hand-written gear table with these weapon rows and labels.
const written = (weapon, labels) => syntheticActivity({ weapon }, labels).variants[0];
// The hint of a variant, asked the way selection asks it.
const hintOf = (variant) => labelHint(variant, listedWeaponRows(variant, index()));

// A variant made of one entry of weapon-lists.json: its labels, and its two lists with every
// name resolved the way buildActivity() resolves the names of a gear table.
function listVariant(entry) {
  const cellsOf = (cells, slot) => cells.map((cellHtml, i) => ({
    row: i + 1,
    parts: parseBucketCell(cellHtml).parts.map((part) => ({
      tiers: part.tiers.map((tier) => ({
        alts: tier.alts.map((alt) => ({ wikiName: alt.wikiName, ref: resolveName(index(), groups(), alt.wikiName, slot) })),
      })),
    })),
  }));
  return {
    tabLabel: entry.tabLabel,
    // The bucket's style still holds a wiki link on eight tables; a variant has it as plain text.
    style: plainText(entry.style ?? '') || null,
    gear: { slots: { weapon: cellsOf(entry.weapon, 'weapon'), twoHanded: cellsOf(entry['2h'], 'twoHanded') } },
  };
}

describe('listedWeaponRows', () => {
  const vorkath = () => activity('Vorkath/Strategies').variants.find((variant) => variant.style === 'Ranged (crossbow)');

  it('gives the equipment rows of the weapons the two weapon lists name, each once', () => {
    const rows = listedWeaponRows(vorkath(), index());

    // The list: Dragon hunter crossbow, Toxic blowpipe, Bow of Faerdhinen, Armadyl crossbow /
    // Dragon crossbow, Rune crossbow. Every version of each is a row: the blowpipe charged and
    // empty, the bow charged and inactive, and the corrupted bow in its ten colours, which
    // counts as the Bow of Faerdhinen.
    expect([...new Set(rows.map((entry) => entry.name.replace(/ \(c\).*$/, ' (c)')))].sort()).toEqual([
      'Armadyl crossbow',
      'Bow of Faerdhinen',
      'Bow of Faerdhinen (c)',
      'Dragon crossbow',
      'Dragon hunter crossbow',
      'Rune crossbow',
      'Toxic blowpipe',
    ]);
    expect(new Set(rows.map((entry) => entry.id)).size).toBe(rows.length);
    for (const entry of rows) {
      expect(entry.slot).toBe('weapon');
      expect(index().equipmentRow(entry.id)).toBe(entry);
    }
    expect(rows.map((entry) => entry.id)).toContain(TOXIC_BLOWPIPE);
    expect(rows.map((entry) => entry.id)).toContain(12924); // the empty blowpipe
  });

  it('reads the weapon list and the two-handed list', () => {
    const variant = syntheticActivity({ weapon: ['Abyssal whip'], twoHanded: ['Scythe of vitur'] }).variants[0];
    const ids = listedWeaponRows(variant, index()).map((entry) => entry.id);

    expect(ids).toContain(ABYSSAL_WHIP);
    expect(ids).toContain(SCYTHE_OF_VITUR);
  });

  it('leaves out a name that is no item and an item that is no weapon', () => {
    // "Powered staff" is no item and no group, and the ward is worn as a shield.
    const variant = written(['Powered staff', 'Dragonfire ward', 'Abyssal whip + Rune crossbow']);

    expect(listedWeaponRows(variant, index()).map((entry) => entry.id)).toEqual([ABYSSAL_WHIP, RUNE_CROSSBOW]);
  });

  it('is empty for a variant without a gear table', () => {
    expect(listedWeaponRows({ gear: null }, index())).toEqual([]);
    expect(listedWeaponRows(null, index())).toEqual([]);
    expect(listedWeaponRows({ gear: { slots: {} } }, index())).toEqual([]);
  });
});

describe('labelHint', () => {
  it('Vorkath "Ranged (crossbow)"', () => {
    const variant = activity('Vorkath/Strategies').variants.find((entry) => entry.style === 'Ranged (crossbow)');
    expect(variant.tabLabel).toBe('Ranged');
    const hint = hintOf(variant);

    expect(hint).not.toBeNull();
    // The word came from the style, not from the tab label "Ranged".
    expect(hint.label).toBe('Ranged (crossbow)');
    // What a sentence says the setup was written for: the weapon, in words.
    expect(hint.weapon).toBe('a crossbow');
    expect(hint.test(row(RUNE_CROSSBOW))).toBe(true);
    expect(hint.test(row(DRAGON_HUNTER_CROSSBOW))).toBe(true);
    expect(hint.test(row(ARMADYL_CROSSBOW))).toBe(true);
    expect(hint.test(row(TOXIC_BLOWPIPE))).toBe(false);
    expect(hint.test(row(BOW_OF_FAERDHINEN))).toBe(false);
    // The other Vorkath table, "Melee", says nothing about a weapon.
    const melee = activity('Vorkath/Strategies').variants.find((entry) => entry.style === 'Melee');
    expect(hintOf(melee)).toBeNull();
  });

  it('"bow" does not match when the label says crossbow', () => {
    const weapons = ['Twisted bow', 'Rune crossbow', 'Toxic blowpipe'];

    const crossbow = hintOf(written(weapons, { style: 'Ranged (crossbow)' }));
    expect(crossbow.test(row(RUNE_CROSSBOW))).toBe(true);
    expect(crossbow.test(row(TWISTED_BOW))).toBe(false);

    const bow = hintOf(written(weapons, { style: 'Ranged (bow)' }));
    expect(bow.test(row(TWISTED_BOW))).toBe(true);
    expect(bow.test(row(RUNE_CROSSBOW))).toBe(false);
    expect(bow.test(row(TOXIC_BLOWPIPE))).toBe(false);

    // A label that says both is a crossbow label: the word "crossbow" switches the bow rule off.
    const both = hintOf(written(weapons, { tabLabel: 'Bow', style: 'Crossbow' }));
    expect(both.test(row(RUNE_CROSSBOW))).toBe(true);
    expect(both.test(row(TWISTED_BOW))).toBe(false);

    // "Tbow" and "Bowfa" are words of the bow rule.
    for (const style of ['Tbow', 'Bowfa', 'TBOW / BOWFA']) {
      const hint = hintOf(written(weapons, { style }));
      expect(hint.test(row(TWISTED_BOW)), style).toBe(true);
      expect(hint.test(row(BOW_OF_FAERDHINEN)), style).toBe(true);
      expect(hint.test(row(RUNE_CROSSBOW)), style).toBe(false);
    }
  });

  it('the first long word of a listed weapon', () => {
    const hint = hintOf(written(['Scythe of vitur', 'Abyssal whip'], { tabLabel: 'Scythe' }));

    expect(hint.label).toBe('Scythe');
    // The rule for the word "scythe" already takes the listed scythe: it is said once.
    expect(hint.weapon).toBe('a scythe');
    expect(hint.test(row(SCYTHE_OF_VITUR))).toBe(true);
    expect(hint.test(row(ABYSSAL_WHIP))).toBe(false);

    // No rule of the table knows the word "osmumten's": only the weapon's own name does.
    const fang = hintOf(written(["Osmumten's fang", 'Abyssal whip'], { style: "Melee (Osmumten's)" }));
    expect(fang.label).toBe("Melee (Osmumten's)");
    expect(fang.weapon).toBe("Osmumten's fang");
    expect(fang.test(row(OSMUMTENS_FANG))).toBe(true);
    expect(fang.test(row(ABYSSAL_WHIP))).toBe(false);

    // Six letters or more: "Toxic" and "Magic" are no hint, or every magic setup would ask for
    // a Magic shortbow.
    expect(hintOf(written(['Toxic blowpipe', 'Rune crossbow'], { style: 'Toxic' }))).toBeNull();
    expect(hintOf(written(['Magic shortbow (i)', 'Rune crossbow'], { style: 'Magic' }))).toBeNull();
    // Only the first word of the name counts.
    expect(hintOf(written(['Abyssal whip', 'Dragon scimitar'], { style: 'Scimitar' }))).toBeNull();
    expect(hintOf(written(['Abyssal whip', 'Dragon scimitar'], { style: 'Abyssal' })).test(row(ABYSSAL_WHIP))).toBe(true);
  });

  it('is null when no listed weapon matches', () => {
    expect(hintOf(written(['Abyssal whip', 'Toxic blowpipe'], { style: 'Crossbow' }))).toBeNull();
    expect(hintOf(written(['Abyssal whip'], { tabLabel: 'Shadow' }))).toBeNull();
    // A matching weapon the caller knows of is enough, whatever the lists hold.
    expect(labelHint({ style: 'Crossbow' }, [row(RUNE_CROSSBOW)])).not.toBeNull();
    expect(labelHint({ style: 'Crossbow' }, [])).toBeNull();
    expect(labelHint({ style: 'Crossbow' }, null)).toBeNull();
  });

  it('is null for "Melee"', () => {
    expect(hintOf(written(['Abyssal whip', 'Dragon scimitar'], { tabLabel: 'Melee', style: 'Melee' }))).toBeNull();
    expect(hintOf(written(['Abyssal whip'], {}))).toBeNull();
    expect(labelHint(null, [row(ABYSSAL_WHIP)])).toBeNull();
    expect(labelHint({}, [row(ABYSSAL_WHIP)])).toBeNull();
  });

  it('the label is the style when a matching word came from it, else the tab label', () => {
    const weapons = ['Rune crossbow', 'Toxic blowpipe'];

    expect(hintOf(written(weapons, { tabLabel: 'Crossbow', style: 'Ranged' })).label).toBe('Crossbow');
    expect(hintOf(written(weapons, { tabLabel: 'Ranged', style: 'Crossbow' })).label).toBe('Crossbow');
    expect(hintOf(written(weapons, { tabLabel: 'Crossbow & shield', style: 'Crossbow' })).label).toBe('Crossbow');
    expect(hintOf(written(weapons, { tabLabel: 'Blowpipe', style: 'Crossbow' })).label).toBe('Crossbow');
    expect(hintOf(written(weapons, { tabLabel: 'Blowpipe', style: null })).label).toBe('Blowpipe');
  });

  it('says the weapon the label asks for in words', () => {
    const weapons = ['Rune crossbow', 'Toxic blowpipe'];
    const atlatl = { id: 1, name: 'Eclipse atlatl', slot: 'weapon', category: 'Thrown' };
    const bulwark = { id: 2, name: "Dinh's bulwark", slot: 'weapon', category: 'Bulwark' };

    expect(hintOf(written(weapons, { tabLabel: 'Ranged', style: 'Ranged (crossbow)' })).weapon).toBe('a crossbow');
    expect(hintOf(written(weapons, { tabLabel: 'Blowpipe', style: null })).weapon).toBe('a blowpipe');
    // Two words, two weapons, in the order of the table of 8.4.
    expect(hintOf(written(weapons, { tabLabel: 'Blowpipe', style: 'Crossbow' })).weapon).toBe('a crossbow or a blowpipe');
    expect(labelHint({ tabLabel: 'Ranged', style: 'Ranged (Atlatl)' }, [atlatl]).weapon).toBe('an atlatl');
    expect(labelHint({ tabLabel: 'Bulwark', style: null }, [bulwark]).weapon).toBe("Dinh's bulwark");
    expect(hintOf(written(['Twisted bow', 'Rune crossbow'], { style: 'Ranged (Tbow)' })).weapon).toBe('a bow');
  });

  it('accepts what any matching rule accepts', () => {
    const hint = hintOf(written(['Rune crossbow', 'Toxic blowpipe', 'Twisted bow'], { tabLabel: 'Blowpipe', style: 'Crossbow' }));

    expect(hint.test(row(RUNE_CROSSBOW))).toBe(true);
    expect(hint.test(row(TOXIC_BLOWPIPE))).toBe(true);
    expect(hint.test(row(TWISTED_BOW))).toBe(false);
    expect(hint.test(null)).toBe(false);
    expect(hint.test({})).toBe(false);
  });

  it('knows the words of the table of 8.4', () => {
    // The names of the listed weapons a label asks for, or null when it gives no hint.
    const accepted = (style, weapons) => {
      const variant = written(weapons, { style });
      const hint = hintOf(variant);
      if (hint === null) return null;
      return [...new Set(listedWeaponRows(variant, index()).filter(hint.test).map((entry) => entry.name))].sort();
    };
    const others = ['Abyssal whip', 'Rune crossbow'];

    expect(accepted('Ranged (Blowpipe)', ['Toxic blowpipe', ...others])).toEqual(['Toxic blowpipe']);
    // The calculator files the atlatl under Bow; its name is what the rule reads.
    expect(accepted('Ranged (Atlatl)', ['Eclipse atlatl', 'Twisted bow', ...others])).toEqual(['Eclipse atlatl']);
    expect(accepted('Chin', ['Black chinchompa', ...others])).toEqual(['Black chinchompa']);
    expect(accepted('Chinchompa', ['Black chinchompa', ...others])).toEqual(['Black chinchompa']);
    expect(accepted('Melee (scythe)', ['Scythe of vitur', ...others])).toEqual(['Scythe of Vitur']);
    expect(accepted('Shadow', ["Tumeken's shadow", ...others])).toEqual(["Tumeken's shadow"]);
    expect(accepted('Bulwark', ["Dinh's bulwark", ...others])).toEqual(["Dinh's bulwark"]);
    // Every state of repair of the greataxe is the greataxe.
    expect(accepted('Dharok', ["Dharok's greataxe", ...others])).toEqual(["Dharok's greataxe"]);
    // The words are whole words: "bowl" is no bow and "shadowy" no shadow.
    expect(accepted('Bowl', ['Twisted bow', ...others])).toBeNull();
    expect(accepted('Shadowy', ["Tumeken's shadow", ...others])).toBeNull();
  });

  it('"Akkha\'s shadow" gives no hint', () => {
    const entry = weaponLists().find((list) => list.style === "Akkha's shadow");
    expect(entry.page_name).toBe('Tombs of Amascut/Strategies');
    expect(LABEL_HINT_IGNORE).toEqual(["akkha's shadow"]);
    expect(Object.isFrozen(LABEL_HINT_IGNORE)).toBe(true);

    // Akkha's Shadow is a monster. The list holds Tumeken's shadow in row 1.
    const variant = listVariant(entry);
    const rows = listedWeaponRows(variant, index());
    expect(rows.map((listed) => listed.id)).toContain(TUMEKENS_SHADOW);
    expect(labelHint(variant, rows)).toBeNull();
    // The wiki also writes the apostrophe as a typographic one, and in capitals.
    expect(labelHint({ ...variant, style: 'Akkha\u2019s Shadow' }, rows)).toBeNull();

    // A label that names the staff still asks for it.
    const staff = labelHint({ ...variant, style: "Tumeken's shadow" }, rows);
    expect(staff.label).toBe("Tumeken's shadow");
    expect(staff.weapon).toBe("Tumeken's shadow");
    expect(rows.filter(staff.test).map((listed) => listed.name)).toEqual(["Tumeken's shadow", "Tumeken's shadow"]);
    expect(staff.test(row(EYE_OF_AYAK))).toBe(false);
    // What is left of a label next to the phrase is still read.
    const withBow = labelHint({ ...variant, style: "Akkha's shadow (bowfa)" }, rows);
    expect(withBow.test(row(BOW_OF_FAERDHINEN))).toBe(true);
    expect(withBow.test(row(TUMEKENS_SHADOW))).toBe(false);
  });

  it('fires on exactly these tables', () => {
    // Every gear table of the wiki that has a weapon list, in the order of the bucket. A table
    // that is not here gets no SKIP_LABEL and no LABEL_MISMATCH; one that is here can.
    const firing = weaponLists()
      .map((entry) => [entry, listVariant(entry)])
      .filter(([, variant]) => hintOf(variant) !== null)
      .map(([entry, variant]) => [entry.page_name, variant.tabLabel, variant.style]);

    expect(firing).toEqual([
      ['Pay-to-play Prayer training', "Dinh's bulwark", "Dinh's bulwark"],
      ['Slayer training', 'Melee (Hallowfell)', 'Melee'],
      ['Hunter training', "Dinh's bulwark (low-risk)", "Dinh's bulwark"],
      ['TzHaar Fight Cave/Strategies', 'Ranged (Atlatl)', 'Ranged (Atlatl)'],
      ['King Black Dragon/Strategies', 'Twisted Bow / Bowfa', 'Ranged'],
      ['King Black Dragon/Strategies', 'Crossbow & shield', 'Crossbow'],
      ["Kree'arra/Strategies", "Tumeken's Shadow", 'Magic'],
      ["Kree'arra/Strategies", 'Tbow / Bowfa', 'Tbow / Bowfa'],
      ['Abyssal Sire/Strategies', "Magic - Tumeken's Shadow", 'Phase 2 Magic'],
      ['Maniacal monkey/Strategies', 'Melee', 'Melee with Hallowfell'],
      ['Giant Mole/Strategies', "Melee (Dharok's)", "Dharok's"],
      ['Vorkath/Strategies', 'Ranged', 'Ranged (crossbow)'],
      ['Sarachnis/Strategies', "Magic (Tumeken's shadow)", 'Magic'],
      ['Slayer task/Dust devils', 'Melee (Hallowfell)', 'Melee'],
      ['Slayer task/Jellies', 'Ranged (Venator bow)', 'Ranged'],
      ['Adamant dragon/Strategies', "Magic - Tumeken's Shadow", "Magic - Tumeken's Shadow"],
      ['The Leviathan/Strategies', "Mage (Tumeken's shadow)", 'Magic'],
      ['Gemstone Crab/Strategies', "Dharok's", "Melee (Dharok's)"],
      ['Gemstone Crab/Strategies', 'Atlatl', 'Ranged (Atlatl)'],
      ['Chaos Temple (church)/Strategies', "Dinh's bulwark", "Dinh's bulwark"],
    ]);
  });
});

describe('labelClass', () => {
  it('is the combat class the tab label or the style names', () => {
    expect(labelClass({ tabLabel: 'Melee', style: 'Melee' })).toBe('melee');
    expect(labelClass({ tabLabel: 'Ranged', style: null })).toBe('ranged');
    expect(labelClass({ tabLabel: 'Range Nylocas Vasilias', style: null })).toBe('ranged');
    expect(labelClass({ tabLabel: null, style: 'Magic' })).toBe('magic');
    // Tab and style may each write it their own way: "Magic" and "Mage" are one class.
    expect(labelClass({ tabLabel: 'Magic', style: 'Mage' })).toBe('magic');
    expect(labelClass({ tabLabel: 'Melee Punish', style: 'Melee punish' })).toBe('melee');
    expect(labelClass({ tabLabel: "Mage (Tumeken's shadow)", style: 'Magic' })).toBe('magic');
    expect(labelClass({ tabLabel: 'MAGIC (Diary kill)', style: null })).toBe('magic');
  });

  it('is null for a label that names no class, or more than one', () => {
    expect(labelClass({ tabLabel: 'Budget', style: 'Budget' })).toBeNull();
    expect(labelClass({ tabLabel: 'Larvae', style: 'clearing Demonic larvae' })).toBeNull();
    expect(labelClass({ tabLabel: 'Tribrid (Solo)', style: 'Tribrid (All Kings)' })).toBeNull();
    expect(labelClass({ tabLabel: 'Max Magic & Ranged', style: null })).toBeNull();
    expect(labelClass({ tabLabel: 'Ranged', style: 'Melee' })).toBeNull();
    // Whole words only: a "Ranger" is no "range", and "magical" no "magic".
    expect(labelClass({ tabLabel: 'Rangers', style: 'Magical' })).toBeNull();
    expect(labelClass({ tabLabel: 'constructor', style: 'toString' })).toBeNull();
    expect(labelClass({})).toBeNull();
    expect(labelClass(null)).toBeNull();
    expect(labelClass({ tabLabel: 7, style: ['Melee'] })).toBeNull();
  });

  it('names a class on these tables whose weapon rows name none or several', () => {
    // The two tables of the boss pages where the label is all that says which class the setup
    // is for: The Whisperer lists a bow "for souls" beside the staff in row 1, and Doom of
    // Mokhaiotl "Melee punish" has no row 1 in its only weapon list.
    const whisperer = weaponLists().find((list) => list.page_name === 'The Whisperer/Strategies');
    expect(whisperer).toMatchObject({ style: 'Magic', tabLabel: null });
    expect(labelClass(listVariant(whisperer))).toBe('magic');
    const punish = activity('Doom of Mokhaiotl/Strategies').variants[2];
    expect(punish).toMatchObject({ label: 'Melee Punish', combatClass: null });
    expect(labelClass(punish)).toBe('melee');
  });
});

describe('the tiers of ammunition', () => {
  const named = (name) => {
    const found = equipment().find((entry) => entry.name === name);
    if (!found) throw new Error(`the equipment slice has no "${name}"`);
    return found;
  };
  // A row the slice does not hold: of the weapons and the ammunition only the name and the kind count.
  const bowLike = (name) => ({ ...named('Maple shortbow'), name });
  const crossbowLike = (name) => ({ ...named('Rune crossbow'), name });
  const ammo = (name) => ({ ...named('Rune arrow'), name });

  it('a crossbow fires bolts up to its own metal, and dragon bolts need a dragon crossbow or better', () => {
    for (const name of ['Runite bolts', 'Ruby bolts (e)', 'Diamond bolts (e)', 'Broad bolts', 'Dragonstone bolts (e)', 'Onyx bolts (e)']) expect(ammoFits(ammo(name), crossbowLike('Rune crossbow')), name).toBe(true);
    for (const name of ['Dragon bolts', 'Ruby dragon bolts (e)', 'Diamond dragon bolts (e)']) {
      expect(ammoFits(ammo(name), crossbowLike('Rune crossbow')), name).toBe(false);
      for (const weapon of ['Dragon crossbow', 'Armadyl crossbow', 'Zaryte crossbow']) expect(ammoFits(ammo(name), crossbowLike(weapon)), `${name}, ${weapon}`).toBe(true);
    }
    expect(ammoFits(ammo('Ruby bolts (e)'), crossbowLike('Mithril crossbow'))).toBe(false);
    expect(ammoFits(ammo('Ruby bolts (e)'), crossbowLike('Adamant crossbow'))).toBe(true);
  });

  it('a wooden bow fires arrows up to the metal of its wood, and dragon arrows need a Twisted or a Dark bow', () => {
    expect(ammoFits(ammo('Rune arrow'), bowLike('Yew shortbow'))).toBe(true);
    expect(ammoFits(ammo('Amethyst arrow'), bowLike('Yew shortbow'))).toBe(false);
    expect(ammoFits(ammo('Amethyst arrow'), bowLike('Magic shortbow (i)'))).toBe(true);
    expect(ammoFits(ammo('Dragon arrow'), bowLike('Magic shortbow (i)'))).toBe(false);
    for (const weapon of ['Twisted bow', 'Dark bow', 'Venator bow']) expect(ammoFits(ammo('Dragon arrow'), bowLike(weapon)), weapon).toBe(true);
    expect(ammoFits(ammo('Adamant arrow'), bowLike('Maple shortbow'))).toBe(true);
    expect(ammoFits(ammo('Rune arrow'), bowLike('Maple shortbow'))).toBe(false);
  });

  it('another kind of ammunition never fits, and what is not known sets no limit', () => {
    expect(ammoFits(ammo('Rune arrow'), crossbowLike('Rune crossbow'))).toBe(false);
    expect(ammoFits(ammo('Runite bolts'), bowLike('Twisted bow'))).toBe(false);
    expect(ammoTierKnown(ammo('Runite bolts'), crossbowLike('Rune crossbow'))).toBe(true);
    expect(ammoTierKnown(ammo('Runite bolts'), crossbowLike('Phoenix crossbow'))).toBe(false);
    expect(ammoFits(ammo('Runite bolts'), crossbowLike('Phoenix crossbow'))).toBe(true);
    // A ballista fires javelins, which have no tiers here.
    expect(ammoTierKnown({ ...named('Rune arrow'), name: 'Dragon javelin' }, row(HEAVY_BALLISTA))).toBe(true);
  });
});
