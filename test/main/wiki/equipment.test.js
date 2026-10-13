import { describe, expect, it } from 'vitest';
import { EQUIPMENT_URLS, validateAliases, validateEquipment } from '../../../src/main/wiki/equipment.js';

// Two rows copied from the live file (a weapon and a piece of armour), then
// generated rows up to `length`.
function equipmentRows(length = 4000) {
  const real = [
    { name: 'Abyssal whip', id: 4151, weight: 0.453, version: '', slot: 'weapon', image: 'Abyssal whip.png', speed: 4, category: 'Whip', bonuses: { str: 82, ranged_str: 0, magic_str: 0, prayer: 0 }, offensive: { stab: 0, slash: 82, crush: 0, magic: 0, ranged: 0 }, defensive: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, isTwoHanded: false },
    // Like most armour this row has speed 0 and an empty category; it is still valid.
    { name: 'Crystal helm', id: 23973, weight: 0.5, version: 'Inactive', slot: 'head', image: 'Crystal helm (inactive).png', speed: 0, category: '', bonuses: { str: 0, ranged_str: 0, magic_str: 0, prayer: 0 }, offensive: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, defensive: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, isTwoHanded: false },
  ];
  const filler = Array.from({ length: length - real.length }, (_, i) => ({ id: 100000 + i, name: `Filler ${i}`, slot: 'ring' }));
  return [...real, ...filler];
}

function aliasEntries(count = 100) {
  return Object.fromEntries(Array.from({ length: count }, (_, i) => [String(200000 + i), 100000 + i]));
}

describe('EQUIPMENT_URLS', () => {
  it('lists the DPS calculator CDN first and its GitHub mirror second', () => {
    expect(EQUIPMENT_URLS).toEqual({
      equipment: [
        'https://tools.runescape.wiki/osrs-dps/cdn/json/equipment.json',
        'https://raw.githubusercontent.com/weirdgloop/osrs-dps-calc/main/cdn/json/equipment.json',
      ],
      aliases: [
        'https://tools.runescape.wiki/osrs-dps/cdn/json/equipment_aliases.json',
        'https://raw.githubusercontent.com/weirdgloop/osrs-dps-calc/main/cdn/json/equipment_aliases.json',
      ],
    });
  });
});

describe('validateEquipment', () => {
  it('returns the same array when it has 4000 valid rows', () => {
    const rows = equipmentRows(4000);
    expect(validateEquipment(rows)).toBe(rows);
  });

  it('throws when there are fewer than 4000 rows', () => {
    expect(() => validateEquipment(equipmentRows(3999))).toThrow(/3999 rows, expected at least 4000/);
    expect(() => validateEquipment([])).toThrow(/0 rows/);
  });

  it.each([
    ['no id', { name: 'Nameless', slot: 'head' }],
    ['a string id', { id: '4151', name: 'Abyssal whip', slot: 'weapon' }],
    ['no name', { id: 1, slot: 'head' }],
    ['an empty name', { id: 1, name: '', slot: 'head' }],
    ['no slot', { id: 1, name: 'Slotless' }],
    ['a null row', null],
  ])('throws when a row has %s', (_label, bad) => {
    const rows = equipmentRows(4000);
    rows[1234] = bad;
    expect(() => validateEquipment(rows)).toThrow('equipment: row 1234 lacks an id, name or slot');
  });

  it('throws when the response is not an array', () => {
    expect(() => validateEquipment({ error: 'not found' })).toThrow(/expected an array/);
    expect(() => validateEquipment(null)).toThrow(/expected an array/);
  });
});

describe('validateAliases', () => {
  it('returns variant id → base id', () => {
    const aliases = validateAliases({ ...aliasEntries(), 26484: 12006, 4890: 4718 });
    expect(aliases[26484]).toBe(12006);
    expect(aliases[4890]).toBe(4718);
    expect(Object.keys(aliases)).toHaveLength(102);
  });

  it('drops entries that are not id → id', () => {
    const aliases = validateAliases({
      ...aliasEntries(),
      abc: 1,
      '12.5': 2,
      300001: '12006',
      300002: null,
      300003: 1.5,
      300004: 300004,
    });
    expect(Object.keys(aliases)).toHaveLength(100);
    expect(aliases[300001]).toBeUndefined();
    expect(aliases[300004]).toBeUndefined();
  });

  it('throws when fewer than 100 usable entries remain', () => {
    expect(() => validateAliases(aliasEntries(99))).toThrow(/99 usable entries, expected at least 100/);
    expect(() => validateAliases({})).toThrow(/0 usable entries/);
    expect(() => validateAliases({ error: 'not found' })).toThrow(/0 usable entries/);
  });

  it('throws when the response is not an object', () => {
    expect(() => validateAliases([])).toThrow(/expected an object/);
    expect(() => validateAliases(null)).toThrow(/expected an object/);
    expect(() => validateAliases('<html>')).toThrow(/expected an object/);
  });
});
