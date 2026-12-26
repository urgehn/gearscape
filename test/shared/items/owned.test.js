import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildItemIndex } from '../../../src/shared/items/index.js';
import { COINS, PLATINUM_TOKEN, buildOwnedPool, liveIds, ownedCounts, poolComplete } from '../../../src/shared/items/owned.js';
import { midPrice } from '../../../src/shared/prices.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`../../fixtures/${name}`, import.meta.url), 'utf8'));
const equipment = fixture('equipment-slice.json');
const index = buildItemIndex(equipment, fixture('equipment-aliases-slice.json'));
// The two price datasets in the shapes the app hands over: prices as
// parseLatest() returns them, the mapping keyed by id.
// The slice has far fewer rows than parseLatest() accepts, so its entries are cut down
// here to the shape parseLatest() returns.
const prices = Object.fromEntries(
  Object.entries(fixture('latest-slice.json').data).map(([id, { high, low }]) => [id, { high, low }]),
);
const mapping = Object.fromEntries(fixture('mapping-slice.json').map((row) => [row.id, row]));
const data = { mapping, prices };

// Expected prices are read from the fixture, so re-cutting it keeps the tests green.
const priceOf = (id) => midPrice(prices[id]);

const AT = 1_800_000_000_000;
const section = (items) => ({ value: { items }, at: AT, source: 'exporter' });

function account({ bank, inventory, equipment: worn, storage, manual = [] } = {}) {
  const sections = {};
  if (bank) sections.bank = section(bank);
  if (inventory) sections.inventory = section(inventory);
  if (worn) sections.equipment = section(worn);
  if (storage) sections.storage = section(storage);
  return {
    id: '4081562397412265031',
    rsn: 'Test Main',
    mode: 'main',
    modeSource: null,
    sections,
    manual: { owned: manual, unlocks: {}, quests: {}, unusable: [], variantChoice: {}, slayerVariant: {} },
    revision: 1,
    updatedAt: AT,
  };
}

const familyOf = (pool, key) => pool.families.find((family) => family.key === key);

describe('the fixtures', () => {
  it('keep the traps the pool has to handle', () => {
    // Charged variants are not Grand Exchange items; the uncharged ones are.
    expect(mapping[22325]).toBeUndefined();
    expect(mapping[22486].name).toBe('Scythe of Vitur (uncharged)');
    expect(prices[22325]).toBeUndefined();
    expect(prices[22486]).toBeDefined();
    expect(prices[12926]).toBeUndefined();
    expect(prices[12924]).toBeDefined();
    // A bank placeholder and a noted item are in neither dataset.
    for (const id of [14032, 4152]) {
      expect(index.byId.has(id)).toBe(false);
      expect(mapping[id]).toBeUndefined();
    }
    // A Shark is tradeable but is not equipment.
    expect(mapping[385].name).toBe('Shark');
    expect(index.byId.has(385)).toBe(false);
  });

  it('use the item ids for coins and platinum tokens', () => {
    expect(COINS).toBe(995);
    expect(PLATINUM_TOKEN).toBe(13204);
  });
});

describe('buildOwnedPool', () => {
  it('groups a bank into families sorted by name', () => {
    const pool = buildOwnedPool(account({
      bank: [{ id: 11212, qty: 5000 }, { id: 11832, qty: 1 }, { id: 4151, qty: 1 }, { id: 12006, qty: 1 }],
    }), index, data);

    expect(pool.families.map((family) => family.key)).toEqual(['abyssal tentacle', 'abyssal whip', 'bandos chestplate', 'dragon arrow']);
    expect(familyOf(pool, 'abyssal whip')).toEqual({
      key: 'abyssal whip',
      name: 'Abyssal whip',
      slot: 'weapon',
      qty: 1,
      image: 'Abyssal whip.png',
      ownedIds: [4151],
      weaker: false,
      bestName: 'Abyssal whip',
      locations: ['bank'],
      counts: { bank: 1 },
      price: priceOf(4151),
      priceId: 4151,
    });
    expect(familyOf(pool, 'dragon arrow')).toMatchObject({ slot: 'ammo', qty: 5000, price: priceOf(11212) });
  });

  // Review Focus 3: dirty bank contents.
  it('skips dirty bank contents, counts what is not gear, and does not throw', () => {
    const bank = [
      { id: 4151, qty: 1 }, // the one real piece of gear
      { id: 14032, qty: 1 }, // bank placeholder
      { id: 4152, qty: 30 }, // noted Abyssal whip
      { id: 385, qty: 200 }, // Shark: tradeable, not equipment
      { id: 987654, qty: 1 }, // id nothing knows
      { id: 4587, qty: 0 }, // zero quantity: not owned
      { id: 0, qty: 0 }, // the pair that ends a Quest Helper bank list
      { id: -1, qty: 0 }, // empty container slot
      { id: '11832', qty: 1 }, // string id
      { id: 11834, qty: '1' }, // string quantity
      { id: 6737, qty: -2 },
      { id: 13239, qty: 1.5 },
      { id: Number.NaN, qty: 1 },
      { id: 19553 },
      { qty: 4 },
      null,
      undefined,
      'junk',
      42,
      [4151, 1],
      { id: COINS, qty: 1_500_000 },
      { id: PLATINUM_TOKEN, qty: 250 },
    ];

    let pool;
    expect(() => {
      pool = buildOwnedPool(account({ bank }), index, data);
    }).not.toThrow();

    expect(pool.families.map((family) => family.key)).toEqual(['abyssal whip']);
    expect(familyOf(pool, 'abyssal whip').qty).toBe(1);
    // Placeholder, noted whip, Shark and the unknown id. Coins and tokens are not in this count.
    expect(pool.notGear).toEqual({ count: 4 });
    expect(pool.gp).toBe(1_500_000 + 250 * 1000);
  });

  it('counts an id that is not gear once, however many containers hold it', () => {
    const pool = buildOwnedPool(account({
      bank: [{ id: 385, qty: 500 }],
      inventory: [{ id: 385, qty: 1 }, { id: 385, qty: 1 }, { id: 4152, qty: 5 }],
    }), index, data);

    expect(pool.notGear).toEqual({ count: 2 });
    expect(pool.families).toEqual([]);
  });

  it.each([
    ['no account', null],
    ['an undefined account', undefined],
    ['an empty object', {}],
    ['sections: null', { sections: null }],
    ['a null section', { sections: { bank: null } }],
    ['a section without a value', { sections: { bank: { value: null, at: AT, source: 'exporter' } } }],
    ['items that are not a list', { sections: { bank: section('4151,1') } }],
    ['manual: null', { sections: {}, manual: null }],
    ['manual.owned that is not a list', { sections: {}, manual: { owned: '4151' } }],
  ])('returns an empty pool for %s', (_label, broken) => {
    expect(buildOwnedPool(broken, index, data)).toEqual({
      gp: null,
      complete: false,
      families: [],
      notGear: { count: 0 },
      pricesKnown: true,
      unpriced: { count: 0 },
      totalValue: null,
    });
  });

  describe('gp', () => {
    it('adds coins and platinum tokens at 1,000 each from every container', () => {
      const pool = buildOwnedPool(account({
        bank: [{ id: COINS, qty: 1_000_000 }, { id: PLATINUM_TOKEN, qty: 10 }],
        inventory: [{ id: COINS, qty: 5_000 }],
        equipment: [],
      }), index, data);

      expect(pool.gp).toBe(1_015_000);
      expect(pool.notGear.count).toBe(0);
      expect(pool.families).toEqual([]);
      expect(pool.totalValue).toBe(1_015_000);
    });

    // A looting bag holds coins too.
    it('adds the coins and platinum tokens kept in storage', () => {
      const pool = buildOwnedPool(account({
        bank: [{ id: COINS, qty: 1_000_000 }],
        storage: [{ id: COINS, qty: 40_000 }, { id: PLATINUM_TOKEN, qty: 2 }],
      }), index, data);

      expect(pool.gp).toBe(1_042_000);
      expect(pool.notGear.count).toBe(0);
    });

    it('is 0 when a container is known and holds no coins', () => {
      expect(buildOwnedPool(account({ bank: [{ id: 4151, qty: 1 }] }), index, data).gp).toBe(0);
      expect(buildOwnedPool(account({ inventory: [] }), index, data).gp).toBe(0);
      expect(buildOwnedPool(account({ storage: [] }), index, data).gp).toBe(0);
    });

    it('is null when no container is known', () => {
      expect(buildOwnedPool(account({ manual: [4151] }), index, data).gp).toBeNull();
    });
  });

  describe('complete', () => {
    const whip = [{ id: 4151, qty: 1 }];

    it('is true when bank, inventory and equipment are all known', () => {
      expect(buildOwnedPool(account({ bank: whip, inventory: [], equipment: [] }), index, data).complete).toBe(true);
    });

    it('is false when the equipment section is missing', () => {
      expect(buildOwnedPool(account({ bank: whip, inventory: [] }), index, data).complete).toBe(false);
    });

    it('is false when a section is present but carries no item list', () => {
      const broken = account({ bank: whip, inventory: [] });
      broken.sections.equipment = { value: {}, at: AT, source: 'exporter' };
      expect(buildOwnedPool(broken, index, data).complete).toBe(false);
    });

    // Storage is a fourth place an item can be, not a fourth thing that has to be known.
    it('is the same with and without a storage section', () => {
      expect(buildOwnedPool(account({ bank: whip, inventory: [], equipment: [], storage: whip }), index, data).complete).toBe(true);
      expect(buildOwnedPool(account({ bank: whip, storage: whip }), index, data).complete).toBe(false);
      expect(buildOwnedPool(account({ storage: whip }), index, data).complete).toBe(false);
    });
  });

  describe('storage', () => {
    it('lists a storage item with the location storage and stays complete', () => {
      const pool = buildOwnedPool(account({
        bank: [{ id: 4151, qty: 1 }],
        inventory: [],
        equipment: [],
        storage: [{ id: 11832, qty: 1 }, { id: 385, qty: 3 }],
      }), index, data);

      expect(pool.complete).toBe(true);
      expect(familyOf(pool, 'bandos chestplate')).toEqual({
        key: 'bandos chestplate',
        name: 'Bandos chestplate',
        slot: 'body',
        qty: 1,
        image: 'Bandos chestplate.png',
        ownedIds: [11832],
        weaker: false,
        bestName: 'Bandos chestplate',
        locations: ['storage'],
        counts: { storage: 1 },
        price: priceOf(11832),
        priceId: 11832,
      });
      expect(familyOf(pool, 'abyssal whip').locations).toEqual(['bank']);
      expect(pool.notGear).toEqual({ count: 1 }); // the sharks
      expect(pool.totalValue).toBe(priceOf(4151) + priceOf(11832));
    });

    it('lists gear kept in storage when nothing else is known', () => {
      const pool = buildOwnedPool(account({ storage: [{ id: 4151, qty: 2 }] }), index, data);

      expect(pool.families.map((family) => [family.key, family.qty, family.locations])).toEqual([['abyssal whip', 2, ['storage']]]);
      expect(pool.complete).toBe(false);
    });

    it('skips dirty storage contents and a storage section without an item list', () => {
      const dirty = account({ storage: [{ id: 4151, qty: 1 }, { id: 0, qty: 1 }, { id: 4587, qty: 0 }, null, { id: '11832', qty: 1 }] });
      expect(buildOwnedPool(dirty, index, data).families.map((family) => family.key)).toEqual(['abyssal whip']);

      const broken = account({ bank: [{ id: 4151, qty: 1 }] });
      broken.sections.storage = { value: { items: '4151' }, at: AT, source: 'exporter' };
      expect(buildOwnedPool(broken, index, data).families.map((family) => family.locations)).toEqual([['bank']]);
    });

    it('does not count a manual entry on top of an item kept in storage', () => {
      const pool = buildOwnedPool(account({ storage: [{ id: 4151, qty: 1 }], manual: [4151] }), index, data);

      expect(familyOf(pool, 'abyssal whip')).toMatchObject({ qty: 1, locations: ['storage', 'manual'] });
    });
  });

  describe('variants', () => {
    it('flags an uncharged scythe as weaker and names the version worth having', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 22486, qty: 1 }] }), index, data);

      expect(familyOf(pool, 'scythe of vitur')).toEqual({
        key: 'scythe of vitur',
        name: 'Scythe of Vitur',
        slot: 'weapon',
        qty: 1,
        image: 'Scythe of Vitur (uncharged).png',
        ownedIds: [22486],
        weaker: true,
        bestName: 'Scythe of Vitur (Charged)',
        locations: ['bank'],
        counts: { bank: 1 },
        price: priceOf(22486),
        priceId: 22486,
      });
    });

    it('does not flag the charged scythe', () => {
      const scythe = familyOf(buildOwnedPool(account({ bank: [{ id: 22325, qty: 1 }] }), index, data), 'scythe of vitur');

      expect(scythe).toMatchObject({ weaker: false, bestName: 'Scythe of Vitur', image: 'Scythe of Vitur.png', ownedIds: [22325] });
    });

    it('judges by the best variant owned when several are', () => {
      const scythe = familyOf(buildOwnedPool(account({
        bank: [{ id: 22486, qty: 1 }],
        equipment: [{ id: 22325, qty: 1 }],
      }), index, data), 'scythe of vitur');

      expect(scythe).toMatchObject({ qty: 2, ownedIds: [22325, 22486], weaker: false, image: 'Scythe of Vitur.png', locations: ['bank', 'equipment'] });
    });

    it('flags an empty blowpipe, an inactive crystal helm and a broken greataxe', () => {
      const pool = buildOwnedPool(account({
        bank: [{ id: 12924, qty: 1 }, { id: 23973, qty: 1 }, { id: 4890, qty: 1 }],
      }), index, data);

      expect(familyOf(pool, 'toxic blowpipe')).toMatchObject({ weaker: true, bestName: 'Toxic blowpipe (Charged)' });
      expect(familyOf(pool, 'crystal helm')).toMatchObject({ weaker: true, bestName: 'Crystal helm (Active)', image: 'Crystal helm (inactive).png' });
      expect(familyOf(pool, "dharok's greataxe")).toMatchObject({ weaker: true, bestName: "Dharok's greataxe (Undamaged)" });
    });

    it('does not flag a variant with the same stats as the best', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 20463, qty: 1 }, { id: 4886, qty: 1 }] }), index, data);

      expect(familyOf(pool, 'dragon defender')).toMatchObject({ weaker: false, bestName: 'Dragon defender', ownedIds: [20463] });
      expect(familyOf(pool, "dharok's greataxe")).toMatchObject({ weaker: false, bestName: "Dharok's greataxe" });
    });

    it('adds no version to bestName when the best row has none', () => {
      const blades = buildItemIndex([
        { id: 1, name: 'Test blade', version: '', slot: 'weapon', image: 'Test blade.png', offensive: { slash: 10 } },
        { id: 2, name: 'Test blade', version: 'Broken', slot: 'weapon', image: 'Test blade (broken).png', offensive: { slash: 0 } },
      ], {});
      const pool = buildOwnedPool(account({ bank: [{ id: 2, qty: 1 }] }), blades, data);

      expect(pool.families[0]).toMatchObject({ weaker: true, bestName: 'Test blade', image: 'Test blade (broken).png' });
    });
  });

  describe('aliases', () => {
    it('counts a recolour as owning the base item', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 26484, qty: 1 }] }), index, data);

      expect(pool.families).toEqual([{
        key: 'abyssal tentacle',
        name: 'Abyssal tentacle',
        slot: 'weapon',
        qty: 1,
        image: 'Abyssal tentacle (or).png',
        ownedIds: [26484],
        weaker: false,
        bestName: 'Abyssal tentacle',
        locations: ['bank'],
        counts: { bank: 1 },
        price: null,
        priceId: null,
      }]);
      expect(pool.notGear.count).toBe(0);
    });

    it('merges a base item and its alias into one family', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 1127, qty: 2 }, { id: 2615, qty: 1 }] }), index, data);

      expect(pool.families).toHaveLength(1);
      expect(pool.families[0]).toMatchObject({ key: 'rune platebody', qty: 3, ownedIds: [1127, 2615], image: 'Rune platebody.png' });
    });

    it('follows an alias of an alias', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 25376, qty: 1 }] }), index, data);

      expect(pool.families[0]).toMatchObject({ key: 'dragon pickaxe', ownedIds: [25376], weaker: false });
    });

    it('accepts an alias that has no equipment row of its own', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 26710, qty: 1 }] }), index, data);

      expect(pool.families[0]).toMatchObject({ key: 'dragon warhammer', ownedIds: [26710], weaker: false, image: 'Dragon warhammer.png', price: priceOf(13576) });
    });

    it('still flags an aliased variant whose own stats are weaker', () => {
      // Crystal helm (Hefin), inactive: an alias of the inactive Crystal helm.
      const pool = buildOwnedPool(account({ bank: [{ id: 27707, qty: 1 }] }), index, data);

      expect(pool.families[0]).toMatchObject({ key: 'crystal helm', weaker: true, bestName: 'Crystal helm (Active)' });
    });
  });

  describe('manual entries', () => {
    it('make a family owned when no container is known', () => {
      const pool = buildOwnedPool(account({ manual: [4151] }), index, data);

      expect(pool.gp).toBeNull();
      expect(pool.complete).toBe(false);
      expect(pool.families).toEqual([{
        key: 'abyssal whip',
        name: 'Abyssal whip',
        slot: 'weapon',
        qty: 1,
        image: 'Abyssal whip.png',
        ownedIds: [4151],
        weaker: false,
        bestName: 'Abyssal whip',
        locations: ['manual'],
        counts: { manual: 1 },
        price: priceOf(4151),
        priceId: 4151,
      }]);
      // No container is known, so the GP is unknown and a total would leave it out.
      expect(pool.totalValue).toBeNull();
    });

    it('do not add to the count of a family a container already holds', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 22486, qty: 1 }], manual: [22486, 22325] }), index, data);

      expect(familyOf(pool, 'scythe of vitur')).toMatchObject({ qty: 1, ownedIds: [22325, 22486], weaker: false, locations: ['bank', 'manual'] });
    });

    it('count one per family, skip junk, and send unknown ids to the not-gear count', () => {
      const pool = buildOwnedPool(account({ manual: [4151, 4151, '4587', null, 1.5, -3, COINS, PLATINUM_TOKEN, 14032, 22325, 22486] }), index, data);

      expect(pool.families.map((family) => [family.key, family.qty])).toEqual([['abyssal whip', 1], ['scythe of vitur', 1]]);
      expect(pool.notGear).toEqual({ count: 1 });
      expect(pool.gp).toBeNull();
    });
  });

  it('lists locations in the order bank, inventory, equipment, storage, manual and sums the quantities', () => {
    const pool = buildOwnedPool(account({
      storage: [{ id: 4151, qty: 4 }],
      equipment: [{ id: 4151, qty: 1 }],
      inventory: [{ id: 4151, qty: 1 }, { id: 4151, qty: 1 }],
      bank: [{ id: 4151, qty: 3 }],
      manual: [4151],
    }), index, data);

    // 3 in the bank, 2 carried, 1 worn, 4 in storage; the manual entry adds none.
    expect(familyOf(pool, 'abyssal whip')).toMatchObject({
      qty: 10,
      locations: ['bank', 'inventory', 'equipment', 'storage', 'manual'],
      ownedIds: [4151],
    });
  });

  describe('counts', () => {
    it('says how many each place holds, over every version of the family', () => {
      const pool = buildOwnedPool(account({
        bank: [{ id: 22486, qty: 2 }, { id: 4151, qty: 3 }],
        inventory: [{ id: 4151, qty: 1 }, { id: 4151, qty: 1 }],
        equipment: [{ id: 22325, qty: 1 }],
        storage: [{ id: 22325, qty: 1 }, { id: 22486, qty: 1 }],
      }), index, data);

      // Of the scythe two uncharged ones in the bank, a charged one worn, and one of each in storage.
      expect(familyOf(pool, 'scythe of vitur')).toMatchObject({ qty: 5, counts: { bank: 2, equipment: 1, storage: 2 } });
      expect(familyOf(pool, 'abyssal whip')).toMatchObject({ qty: 5, counts: { bank: 3, inventory: 2 } });
    });

    // "I own this" says not how many, so what the places hold adds up to the quantity.
    it('counts a manual entry as none where a place already holds the family, and as one where none does', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 22486, qty: 1 }], manual: [22486, 22325, 4151] }), index, data);

      expect(familyOf(pool, 'scythe of vitur')).toMatchObject({ qty: 1, counts: { bank: 1, manual: 0 } });
      expect(familyOf(pool, 'abyssal whip')).toMatchObject({ qty: 1, counts: { manual: 1 } });
    });
  });

  describe('price', () => {
    it('falls back through the family when the owned id is not tradeable', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 22325, qty: 1 }, { id: 12926, qty: 1 }, { id: 25376, qty: 1 }] }), index, data);

      // Charged scythe and blowpipe are sold uncharged; the recoloured pickaxe is valued as a Dragon pickaxe.
      expect(familyOf(pool, 'scythe of vitur').price).toBe(priceOf(22486));
      expect(familyOf(pool, 'toxic blowpipe').price).toBe(priceOf(12924));
      expect(familyOf(pool, 'dragon pickaxe').price).toBe(priceOf(11920));
    });

    // The price can be that of a version that is not held: whoever shows or sells by it has to know which.
    it('names the id whose price stands, held or not, and none without a price', () => {
      const bank = [{ id: 22325, qty: 1 }, { id: 22486, qty: 1 }, { id: 12926, qty: 1 }, { id: 7462, qty: 1 }];
      const pool = buildOwnedPool(account({ bank }), index, data);

      expect(familyOf(pool, 'scythe of vitur')).toMatchObject({ ownedIds: [22325, 22486], priceId: 22486 });
      expect(familyOf(pool, 'toxic blowpipe')).toMatchObject({ ownedIds: [12926], priceId: 12924 });
      expect(familyOf(pool, 'barrows gloves')).toMatchObject({ price: null, priceId: null });
      expect(buildOwnedPool(account({ bank }), index, {}).families.map((family) => family.priceId)).toEqual([null, null, null]);
    });

    it('prefers the price of the id that is owned', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 4890, qty: 1 }, { id: 2615, qty: 1 }] }), index, data);

      expect(familyOf(pool, "dharok's greataxe").price).toBe(priceOf(4890));
      expect(familyOf(pool, 'rune platebody').price).toBe(priceOf(2615));
      expect(priceOf(4890)).not.toBe(priceOf(4718));
      expect(priceOf(2615)).not.toBe(priceOf(1127));
    });

    it('tries the best row of the family before the other rows', () => {
      const blades = buildItemIndex([
        { id: 1, name: 'Test blade', version: 'Broken', slot: 'weapon', offensive: { slash: 0 } },
        { id: 2, name: 'Test blade', version: 'Normal', slot: 'weapon', offensive: { slash: 10 } },
        { id: 3, name: 'Test blade', version: 'Locked', slot: 'weapon', offensive: { slash: 10 } },
      ], {});
      const pool = buildOwnedPool(account({ bank: [{ id: 3, qty: 1 }] }), blades, { prices: { 1: { high: 10, low: 10 }, 2: { high: 100, low: 100 } } });

      expect(pool.families[0].price).toBe(100);
    });

    it('uses the one side of a price that exists', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 4151, qty: 1 }] }), index, { prices: { 4151: { high: null, low: 700_000 } } });

      expect(pool.families[0].price).toBe(700_000);
    });

    it('is null for a family nobody trades and when the price data is unavailable', () => {
      const bank = [{ id: 7462, qty: 1 }, { id: 4151, qty: 1 }];

      expect(familyOf(buildOwnedPool(account({ bank }), index, data), 'barrows gloves').price).toBeNull();
      for (const noPrices of [{ mapping: null, prices: null }, {}, undefined]) {
        const pool = buildOwnedPool(account({ bank }), index, noPrices);
        expect(pool.families.map((family) => family.price)).toEqual([null, null]);
      }
    });
  });

  describe('totalValue', () => {
    const cheap = { prices: { 4151: { high: 800_000, low: 700_000 }, 11212: { high: 2_000, low: null } } };

    it('is gp plus price times quantity for every priced family', () => {
      const pool = buildOwnedPool(account({
        bank: [{ id: COINS, qty: 2_000_000 }, { id: 4151, qty: 2 }, { id: 7462, qty: 1 }],
        inventory: [{ id: 11212, qty: 1_000 }, { id: PLATINUM_TOKEN, qty: 3 }],
      }), index, cheap);

      expect(pool.gp).toBe(2_003_000);
      // 2,003,000 gp + 2 whips at 750,000 + 1,000 arrows at 2,000; the gloves have no price.
      expect(pool.totalValue).toBe(2_003_000 + 2 * 750_000 + 1_000 * 2_000);
      expect(pool.pricesKnown).toBe(true);
      expect(pool.unpriced).toEqual({ count: 1 });
    });

    // Unknown is not zero: with no container known the GP is unknown, and a sum without it
    // would pass for what the account is worth.
    it('is null when gp is unknown, also when a family has a price', () => {
      const pool = buildOwnedPool(account({ manual: [4151, 7462] }), index, cheap);

      expect(pool.gp).toBeNull();
      expect(familyOf(pool, 'abyssal whip').price).toBe(750_000);
      expect(pool.totalValue).toBeNull();
      expect(pool.unpriced).toEqual({ count: 1 });
    });

    // Without the price dataset every family would count as 0 and the total would be the GP alone.
    it('is null when the price data is unavailable, and every family counts as unpriced', () => {
      const bank = [{ id: COINS, qty: 1_250_000 }, { id: 4151, qty: 1 }, { id: 7462, qty: 1 }];

      for (const noPrices of [{ mapping, prices: null }, { mapping: null, prices: null }, {}, undefined]) {
        const pool = buildOwnedPool(account({ bank }), index, noPrices);
        expect(pool.gp).toBe(1_250_000);
        expect(pool.totalValue).toBeNull();
        expect(pool.pricesKnown).toBe(false);
        expect(pool.unpriced).toEqual({ count: 2 });
      }
    });

    it('is a number when the price data is there but empty: nothing is traded, which is known', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: COINS, qty: 500 }, { id: 4151, qty: 1 }] }), index, { prices: {} });

      expect(pool.totalValue).toBe(500);
      expect(pool.pricesKnown).toBe(true);
      expect(pool.unpriced).toEqual({ count: 1 });
    });

    it('equals gp when nothing owned has a price, and says how many families it leaves out', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: COINS, qty: 123_456 }, { id: 7462, qty: 1 }] }), index, cheap);

      expect(pool.totalValue).toBe(123_456);
      expect(pool.unpriced).toEqual({ count: 1 });
    });

    it('counts a family as unpriced once, however many of it are owned', () => {
      const pool = buildOwnedPool(account({
        bank: [{ id: 4151, qty: 2 }, { id: 7462, qty: 3 }],
        equipment: [{ id: 7462, qty: 1 }],
      }), index, cheap);

      expect(pool.unpriced).toEqual({ count: 1 });
      expect(pool.totalValue).toBe(2 * 750_000);
    });

    it('leaves nothing out when every family has a price', () => {
      const pool = buildOwnedPool(account({ bank: [{ id: 4151, qty: 1 }, { id: 11212, qty: 10 }] }), index, cheap);

      expect(pool.unpriced).toEqual({ count: 0 });
    });
  });
});

// The plain count per item id that inventories and requirements are matched against. Unlike the
// pool it needs no item data and drops nothing for not being gear.
describe('ownedCounts', () => {
  const SHARK = 385;
  const PRAYER_POTION = 2434;
  const RANARR_SEED = 5295;
  const entries = (counts) => Object.fromEntries(counts);

  it('returns a Map from item id to quantity', () => {
    const counts = ownedCounts(account({ bank: [{ id: 4151, qty: 1 }] }));

    expect(counts).toBeInstanceOf(Map);
    expect([...counts]).toEqual([[4151, 1]]);
  });

  it('adds up bank, inventory, equipment and storage', () => {
    const counts = ownedCounts(account({
      bank: [{ id: SHARK, qty: 200 }, { id: 4151, qty: 1 }],
      inventory: [{ id: SHARK, qty: 12 }, { id: SHARK, qty: 3 }],
      equipment: [{ id: 4151, qty: 1 }],
      storage: [{ id: SHARK, qty: 5 }, { id: RANARR_SEED, qty: 15 }],
    }));

    // Sharks: 200 banked + 12 + 3 carried + 5 stored = 220. Whips: 1 banked + 1 worn = 2.
    expect(entries(counts)).toEqual({ [SHARK]: 220, 4151: 2, [RANARR_SEED]: 15 });
  });

  it('keeps coins, potions and other non-equipment', () => {
    const counts = ownedCounts(account({
      bank: [
        { id: COINS, qty: 1_250_000 },
        { id: PLATINUM_TOKEN, qty: 35 },
        { id: PRAYER_POTION, qty: 40 },
        { id: SHARK, qty: 200 },
        { id: 14032, qty: 1 }, // a bank placeholder: an id no dataset knows is kept as it is
        { id: 4152, qty: 30 }, // noted Abyssal whip
      ],
    }));

    expect(entries(counts)).toEqual({
      [COINS]: 1_250_000,
      [PLATINUM_TOKEN]: 35,
      [PRAYER_POTION]: 40,
      [SHARK]: 200,
      14032: 1,
      4152: 30,
    });
    // Platinum tokens are counted as tokens here, not turned into coins.
    expect(counts.get(COINS)).toBe(1_250_000);
  });

  it('counts a manual id as one only when no section holds it', () => {
    const counts = ownedCounts(account({
      bank: [{ id: 4151, qty: 3 }],
      storage: [{ id: 11832, qty: 1 }],
      manual: [4151, 11832, 22325, 22325],
    }));

    expect(entries(counts)).toEqual({ 4151: 3, 11832: 1, 22325: 1 });

    // Without any section the manual list is all there is.
    expect(entries(ownedCounts(account({ manual: [4151, 6570] })))).toEqual({ 4151: 1, 6570: 1 });
  });

  it('skips entries without a positive id and quantity', () => {
    const dirty = [
      { id: 4151, qty: 1 },
      { id: 0, qty: 0 }, // the pair that ends a Quest Helper bank list
      { id: -1, qty: 0 }, // empty container slot
      { id: 4587, qty: 0 },
      { id: 6737, qty: -2 },
      { id: 13239, qty: 1.5 },
      { id: '11832', qty: 1 },
      { id: 11834, qty: '1' },
      { id: Number.NaN, qty: 1 },
      { id: 19553 },
      { qty: 4 },
      null,
      undefined,
      'junk',
      42,
      [4151, 1],
    ];

    const counts = ownedCounts(account({ bank: dirty, inventory: dirty, equipment: dirty, storage: dirty, manual: ['4587', null, 1.5, -3, 0, 6570] }));

    expect(entries(counts)).toEqual({ 4151: 4, 6570: 1 });
  });

  it.each([
    ['no account', null],
    ['an undefined account', undefined],
    ['an empty object', {}],
    ['sections: null', { sections: null }],
    ['a null section', { sections: { bank: null } }],
    ['a section without a value', { sections: { bank: { value: null, at: AT, source: 'exporter' } } }],
    ['items that are not a list', { sections: { bank: section('4151,1'), storage: section({ 4151: 1 }) } }],
    ['manual: null', { sections: {}, manual: null }],
    ['manual.owned that is not a list', { sections: {}, manual: { owned: '4151' } }],
    ['an account that has nothing synced', account()],
  ])('is empty for an account without sections: %s', (_label, broken) => {
    const counts = ownedCounts(broken);

    expect(counts).toBeInstanceOf(Map);
    expect(counts.size).toBe(0);
  });

  it('does not change the account and gives the same answer again', () => {
    const subject = account({ bank: [{ id: 4151, qty: 3 }], storage: [{ id: 4151, qty: 1 }], manual: [6570] });
    const before = JSON.stringify(subject);

    const first = ownedCounts(subject);
    first.set(4151, 99);

    expect(JSON.stringify(subject)).toBe(before);
    expect([...ownedCounts(subject)]).toEqual([[4151, 4], [6570, 1]]);
  });
});

describe('poolComplete', () => {
  const whip = [{ id: 4151, qty: 1 }];

  it('needs bank, inventory and worn items and ignores storage', () => {
    expect(poolComplete(account({ bank: whip, inventory: [], equipment: [] }))).toBe(true);
    expect(poolComplete(account({ bank: whip }))).toBe(false);
    expect(poolComplete(account({ bank: whip, storage: whip }))).toBe(false);
    // Storage neither completes the pool nor is it needed for it.
    expect(poolComplete(account({ bank: whip, inventory: [], storage: whip }))).toBe(false);
    expect(poolComplete(account({ bank: whip, inventory: [], equipment: [], storage: whip }))).toBe(true);
  });

  it('is false for a section without an item list and for no account at all', () => {
    const broken = account({ bank: whip, inventory: [] });
    broken.sections.equipment = { value: {}, at: AT, source: 'exporter' };

    expect(poolComplete(broken)).toBe(false);
    expect(poolComplete(account())).toBe(false);
    expect(poolComplete(null)).toBe(false);
    expect(poolComplete(undefined)).toBe(false);
    expect(poolComplete({})).toBe(false);
  });

  // The pool's own answer and this one are the same rule; a caller without an item index asks here.
  it('agrees with the complete flag of the pool', () => {
    const cases = [
      account({ bank: whip, inventory: [], equipment: [] }),
      account({ bank: whip, inventory: [] }),
      account({ inventory: [], equipment: [], storage: whip }),
      account({ storage: whip }),
      account({ manual: [4151] }),
      account(),
    ];

    for (const subject of cases) {
      expect(poolComplete(subject)).toBe(buildOwnedPool(subject, index, data).complete);
    }
  });
});

describe('liveIds', () => {
  const ids = (account, sets) => [...liveIds(account, sets)].sort((a, b) => a - b);

  it('takes the ids worn and in the inventory, as a Set', () => {
    const live = liveIds(account({
      inventory: [{ id: 4151, qty: 1 }, { id: 995, qty: 5000 }],
      equipment: [{ id: 11832, qty: 1 }],
    }));
    expect(live).toBeInstanceOf(Set);
    expect([...live].sort((a, b) => a - b)).toEqual([995, 4151, 11832]);
  });

  it('ignores the bank and storage, which are stored rather than on the player', () => {
    expect(ids(account({
      bank: [{ id: 4151, qty: 1 }],
      storage: [{ id: 11832, qty: 1 }],
      inventory: [{ id: 995, qty: 100 }],
      equipment: [],
    }))).toEqual([995]);
  });

  it('is empty when neither live section is known (client closed, or no sync yet)', () => {
    expect(ids(account({ bank: [{ id: 4151, qty: 1 }] }))).toEqual([]);
    expect(ids(account())).toEqual([]);
  });

  it('is empty for a live section that is known but empty', () => {
    expect(ids(account({ inventory: [], equipment: [] }))).toEqual([]);
  });

  it('skips a row without a positive integer id or quantity', () => {
    expect(ids(account({
      inventory: [
        { id: 4151, qty: 1 },
        { id: 995, qty: 0 }, // nothing held
        { id: -5, qty: 1 }, // not a real id
        { id: 11832 }, // no quantity
        { qty: 3 }, // no id
      ],
      equipment: [],
    }))).toEqual([4151]);
  });

  it('does not count a manually-owned id, which is not worn or carried', () => {
    expect(ids(account({ inventory: [], equipment: [], manual: [4151] }))).toEqual([]);
  });

  it('counts a set item held live as each of its pieces, the bank aside', () => {
    // A set id that expands to two piece ids, as resolveItemSets() would give it.
    const sets = new Map([[13072, [8839, 8840]]]);
    expect(ids(account({ inventory: [{ id: 13072, qty: 1 }], equipment: [] }), sets)).toEqual([8839, 8840, 13072]);
    // A set only in the bank is not on the player, so its pieces do not glow.
    expect(ids(account({ bank: [{ id: 13072, qty: 1 }], inventory: [], equipment: [] }), sets)).toEqual([]);
    // A piece held directly still counts even when the set is not held.
    expect(ids(account({ inventory: [{ id: 8839, qty: 1 }], equipment: [] }), sets)).toEqual([8839]);
  });
});
