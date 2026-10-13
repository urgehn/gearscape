import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildItemIndex, statScore } from '../../../src/shared/items/index.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`../../fixtures/${name}`, import.meta.url), 'utf8'));
const equipment = fixture('equipment-slice.json');
const aliases = fixture('equipment-aliases-slice.json');
const rowOf = (id) => equipment.find((row) => row.id === id);

describe('statScore', () => {
  it('adds the best attack bonus, the strength bonuses, prayer and a tenth of the defences', () => {
    // Scythe of Vitur (charged): slash 125, str 75, defences -2 + 8 + 10 + 0 + 0 = 16
    expect(statScore(rowOf(22325))).toBeCloseTo(125 + 75 + 1.6, 10);
    // Amulet of torture: stab 15, str 10, prayer 2
    expect(statScore(rowOf(19553))).toBeCloseTo(15 + 10 + 2, 10);
    // Toxic blowpipe (charged): ranged 30, ranged_str 20
    expect(statScore(rowOf(12926))).toBeCloseTo(30 + 20, 10);
  });

  it('weights magic damage ten times', () => {
    const occult = rowOf(12002);
    expect(occult.offensive.magic).toBe(12);
    expect(occult.bonuses.magic_str).toBe(50);
    expect(statScore(occult)).toBeCloseTo(12 + 10 * 50 + 2, 10);
  });

  it('ranks the charged variant above the uncharged one', () => {
    expect(statScore(rowOf(22325))).toBeGreaterThan(statScore(rowOf(22486)));
    expect(statScore(rowOf(12926))).toBeGreaterThan(statScore(rowOf(12924)));
    expect(statScore(rowOf(23971))).toBeGreaterThan(statScore(rowOf(23973)));
    expect(statScore(rowOf(4718))).toBeGreaterThan(statScore(rowOf(4890)));
  });

  it('scores a row with missing stat blocks as 0 instead of throwing', () => {
    expect(statScore({ id: 1, name: 'Bare', slot: 'ring' })).toBe(0);
    expect(statScore({ offensive: { slash: 10 }, bonuses: { str: '5' } })).toBe(10);
    expect(statScore(null)).toBe(0);
  });
});

describe('buildItemIndex', () => {
  const index = buildItemIndex(equipment, aliases);

  it('indexes every row by id, including armour with speed 0', () => {
    expect(index.byId.size).toBe(equipment.length);
    expect(index.byId.get(4151)).toBe(rowOf(4151));
    expect(index.byId.get(23971).speed).toBe(0);
  });

  it('groups rows that share a name into one family keyed by the lower-case name', () => {
    const scythe = index.families.get('scythe of vitur');
    expect(scythe.key).toBe('scythe of vitur');
    expect(scythe.name).toBe('Scythe of Vitur');
    expect(scythe.slot).toBe('weapon');
    expect(scythe.rows.map((row) => row.id)).toEqual([22325, 22486]);
    expect(index.families.has('Scythe of Vitur')).toBe(false);
  });

  it('picks the highest scoring row as best', () => {
    expect(index.families.get('scythe of vitur').best.id).toBe(22325);
    expect(index.families.get('toxic blowpipe').best.version).toBe('Charged');
    expect(index.families.get('crystal helm').best.version).toBe('Active');
    expect(index.families.get('serpentine helm').best.id).toBe(12931);
    expect(index.families.get('twisted bow').best.isTwoHanded).toBe(true);
  });

  it('breaks a tie on score by the lowest id', () => {
    // Normal 12954, broken 20463 and locked 24143 have identical stats.
    expect(index.families.get('dragon defender').best.id).toBe(12954);
    // Undamaged 4718 and "100" 4886 have identical stats; "0" 4890 has none.
    const greataxe = index.families.get("dharok's greataxe");
    expect(greataxe.rows.map((row) => row.id)).toEqual([4718, 4886, 4890]);
    expect(greataxe.best.id).toBe(4718);
    expect(index.families.get('dragon arrow').best.version).toBe('Unpoisoned');
  });

  it('gives the same result whatever order the rows arrive in', () => {
    const reversed = buildItemIndex([...equipment].reverse(), aliases);
    expect(reversed.families.get('dragon defender').best.id).toBe(12954);
    expect(reversed.families.get("dharok's greataxe").rows.map((row) => row.id)).toEqual([4718, 4886, 4890]);
  });

  it('keeps a recolour with its own name as its own family', () => {
    expect(index.families.get('abyssal tentacle (or)').rows.map((row) => row.id)).toEqual([26484]);
    expect(index.families.get('abyssal tentacle').rows.map((row) => row.id)).toEqual([12006]);
  });

  describe('familyOf', () => {
    it('returns the family of a plain id', () => {
      expect(index.familyOf(4151).key).toBe('abyssal whip');
      expect(index.familyOf(22486)).toBe(index.families.get('scythe of vitur'));
    });

    it('resolves an alias to the family of its base item', () => {
      expect(index.familyOf(26484).key).toBe('abyssal tentacle');
      expect(index.familyOf(2615).key).toBe('rune platebody');
      expect(index.familyOf(27707).key).toBe('crystal helm');
    });

    it('follows an alias of an alias to the end', () => {
      // 25376 → 23677 → 11920
      expect(index.familyOf(25376).key).toBe('dragon pickaxe');
      expect(index.familyOf(23677).key).toBe('dragon pickaxe');
    });

    it('resolves an alias that has no equipment row of its own', () => {
      expect(index.byId.has(26710)).toBe(false);
      expect(index.familyOf(26710).key).toBe('dragon warhammer');
    });

    it('returns null for ids that are not equipment', () => {
      expect(index.familyOf(14032)).toBeNull(); // bank placeholder
      expect(index.familyOf(4152)).toBeNull(); // noted Abyssal whip
      expect(index.familyOf(385)).toBeNull(); // Shark
      expect(index.familyOf(995)).toBeNull(); // Coins
      expect(index.familyOf(26722)).toBeNull(); // alias whose target has no row either
      expect(index.familyOf('4151')).toBeNull();
      expect(index.familyOf(undefined)).toBeNull();
    });

    it('falls back to the own row when the alias target has no row', () => {
      const dangling = buildItemIndex(equipment, { 4151: 999999 });
      expect(dangling.familyOf(4151).key).toBe('abyssal whip');
    });

    it('does not hang on aliases that point at each other', () => {
      const looped = buildItemIndex(equipment, { 4151: 4587, 4587: 4151 });
      expect(looped.familyOf(4151)).not.toBeNull();
    });
  });

  it('skips rows without a usable name or id and keeps the first of a duplicate id', () => {
    const whip = rowOf(4151);
    const dirty = buildItemIndex([
      whip,
      { ...whip, id: 900001, name: '' },
      { ...whip, id: 900002, name: '   ' },
      { ...whip, id: 900003, name: undefined },
      { ...whip, id: '900004' },
      { ...whip, version: 'Duplicate' },
      null,
    ], {});
    expect([...dirty.byId.keys()]).toEqual([4151]);
    expect(dirty.byId.get(4151)).toBe(whip);
    expect([...dirty.families.keys()]).toEqual(['abyssal whip']);
  });

  it('builds an empty index when the datasets are unavailable', () => {
    const empty = buildItemIndex(null, null);
    expect(empty.byId.size).toBe(0);
    expect(empty.families.size).toBe(0);
    expect(empty.familyOf(4151)).toBeNull();
  });

  it('works without aliases', () => {
    const plain = buildItemIndex(equipment, undefined);
    expect(plain.familyOf(26484).key).toBe('abyssal tentacle (or)');
  });
});
