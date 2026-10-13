// The table of required and protective Slayer items (amendment 11.5) as item ids: what
// buildRequiredIndex() makes of the shipped table over the fixture slices, and of a table whose
// names resolve to nothing. The table itself is pinned in test/shared/data/slayerTables.test.js.
import { describe, expect, it } from 'vitest';
import { buildRequiredIndex, entryIds } from '../../../src/shared/setup/required.js';
import { classIndex, conditionIndex, index, tables } from './data.js';

const ascending = (ids) => [...ids].sort((a, b) => a - b);
const lookups = (more = {}) => ({ index: index(), classIndex: classIndex(), conditionIndex: conditionIndex(), ...more });
const built = (table = tables().slayerRequiredItems, more) => buildRequiredIndex(table, lookups(more));
const rowOf = (id, required = built()) => required.rows.find((row) => row.id === id);
// The shipped table with one row changed, and with one row more.
const withRow = (id, change) => ({ ...tables().slayerRequiredItems, rows: tables().slayerRequiredItems.rows.map((row) => (row.id === id ? { ...row, ...change } : row)) });
const tableOf = (...rows) => ({ generatedAt: '2026-10-14', rows });
const row = (change = {}) => ({
  id: 31,
  categories: ['Trolls'],
  monsters: null,
  bossTasks: [],
  place: null,
  against: null,
  strength: 'recommended',
  ways: [{ kind: 'head', anyOf: [{ item: 'Earmuffs' }] }],
  exempt: null,
  autoKill: null,
  source: 'https://oldschool.runescape.wiki/w/Test_page',
  checked: 'unverified',
  ...change,
});

describe('buildRequiredIndex', () => {
  it('resolves every row of the shipped table', () => {
    const required = built();

    expect(required.problems).toEqual([]);
    expect(required.rows.map((entry) => entry.id)).toEqual(tables().slayerRequiredItems.rows.map((entry) => entry.id));
    // A row is the table's row without what only the validation reads, its ways with ids.
    expect(Object.keys(rowOf(1))).toEqual(['id', 'categories', 'monsters', 'bossTasks', 'place', 'against', 'strength', 'exempt', 'autoKill', 'ways']);
    expect(rowOf(9)).toEqual({
      id: 9,
      categories: ['Cave Horrors'],
      monsters: null,
      bossTasks: [],
      place: null,
      against: null,
      strength: 'recommended',
      exempt: null,
      autoKill: null,
      // 8923 is the Witchwood icon.
      ways: [{ kind: 'neck', anyOf: [{ name: 'Witchwood icon', ids: [8923], version: null, when: null, cls: null, reminder: false }] }],
    });
    expect(rowOf(14)).toMatchObject({
      place: 'Karuulm Slayer Dungeon',
      against: 'the heat of the Karuulm Slayer Dungeon',
      exempt: { t: 'diary', area: 'Kourend & Kebos', tier: 'elite' },
    });
    expect(rowOf(17)).toMatchObject({ monsters: ['Dire gryphon', 'Shellbane gryphon'], bossTasks: ['The Shellbane Gryphon'] });
    expect(rowOf(21).autoKill).toBe('desertLizards');
  });

  it('a worn entry without a version counts every version and every recolour', () => {
    const [imbued, plain, earmuffs] = rowOf(1).ways[0].anyOf;

    // 11865, 25177 and 26674 are the three imbues of the Slayer helmet (i); 19641 is the black
    // one, which the alias file sends to 11865.
    expect(imbued.name).toBe('Slayer helmet (i)');
    expect(imbued.ids).toEqual(expect.arrayContaining([11865, 25177, 26674, 19641]));
    expect(imbued.ids).toEqual([...new Set([...index().equipmentIdsOfName('Slayer helmet (i)'), ...index().aliasesOf(11865)])]);
    expect(plain.ids).toEqual([11864, ...index().aliasesOf(11864)]);
    expect(plain.ids).toContain(19639);
    expect(plain.ids).not.toContain(11865);
    expect(earmuffs).toEqual({ name: 'Earmuffs', ids: [4166], version: null, when: null, cls: null, reminder: false });
    // A charged and an uncharged Dragonfire shield are both the shield.
    expect(rowOf(27).ways[0].anyOf[0]).toMatchObject({ name: 'Dragonfire shield', ids: [11283, 11284] });
  });

  it('an entry with a version is the one id of that version, and is named with it', () => {
    // 7053 is the lit Bug lantern, 7051 the unlit one.
    expect(rowOf(15).ways).toEqual([{ kind: 'shield', anyOf: [{ name: 'Bug lantern (Lit)', ids: [7053], version: 'Lit', when: null, cls: null, reminder: false }] }]);
    expect(index().equipmentIdsOfName('Bug lantern')).toEqual([7051, 7053]);
  });

  it('an entry keeps the requirement it counts under', () => {
    const quest = { t: 'quest', quest: 'A Porcine of Interest', state: 'completed' };

    expect(rowOf(6).ways[0].anyOf.map((entry) => [entry.name, entry.when])).toEqual([
      ['Slayer helmet (i)', quest],
      ['Slayer helmet', quest],
      ['Reinforced goggles', null],
    ]);
  });

  it('an inventory entry is an item name, else an item page without the names it excepts', () => {
    expect(rowOf(20).ways).toEqual([{ kind: 'inventory', anyOf: [{ name: 'Bag of salt', ids: [4161], version: null, when: null, cls: null, reminder: false }] }]);
    // The page "Fungicide spray" has eleven items; 7431 is the empty sprayer.
    const [spray] = rowOf(22).ways[0].anyOf;
    expect(spray.name).toBe('Fungicide spray');
    expect(ascending(spray.ids)).toEqual([7421, 7422, 7423, 7424, 7425, 7426, 7427, 7428, 7429, 7430]);
    expect(index().idsOfPage('Fungicide spray')).toContain(7431);
  });

  it('a class entry is every member of its class and is named by the words of the class', () => {
    const [shields, potions] = rowOf(28).ways;

    expect(shields.kind).toBe('shield');
    expect(shields.anyOf.map((entry) => entry.name)).toEqual(['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield']);
    expect(potions.kind).toBe('inventory');
    expect(potions.anyOf.map(({ name, cls, reminder }) => [name, cls, reminder])).toEqual([
      ['dragonfire immunity', 'superAntifire', false],
      ['an antifire potion', 'antifire', false],
    ]);
    expect(potions.anyOf[0].ids).toEqual(classIndex().members('superAntifire').flatMap((member) => member.ids));
    // 2452 is an Antifire potion(4), 11951 an Extended antifire(4).
    expect(potions.anyOf[1].ids).toEqual(expect.arrayContaining([2452, 11951]));
  });

  it('a reminder has no ids and is kept', () => {
    expect(rowOf(10).ways).toEqual([{ kind: 'inventory', anyOf: [{ name: 'a light source', ids: [], version: null, when: null, cls: null, reminder: true }] }]);
  });

  it('a set way holds the pieces of the set, each with its slot', () => {
    expect(rowOf(16).ways).toEqual([{
      kind: 'set',
      set: 'shayzien5',
      pieces: [
        { slot: 'head', name: 'Shayzien helm (5)', ids: [13379] },
        { slot: 'body', name: 'Shayzien body (5)', ids: [13381] },
        { slot: 'legs', name: 'Shayzien greaves (5)', ids: [13380] },
        { slot: 'feet', name: 'Shayzien boots (5)', ids: [13378] },
        { slot: 'hands', name: 'Shayzien gloves (5)', ids: [13377] },
      ],
    }]);
  });

  it('a weapon way lists its weapons, for every class or by class', () => {
    const [all] = rowOf(19).ways;
    expect(all.kind).toBe('weapon');
    expect(all.anyOf.map((entry) => [entry.name, entry.ids])).toEqual([
      ['Blisterwood flail', [24699]],
      ['Blisterwood sickle', [24697]],
      ['Ivandis flail', [22398]],
      ['Hallowed flail', [33718]],
      ['Sunspear', [33722]],
    ]);

    const [{ kind, byClass }] = rowOf(18).ways;
    expect(kind).toBe('weapon');
    expect(Object.keys(byClass)).toEqual(['melee', 'ranged', 'magic']);
    expect(byClass.melee.map((entry) => [entry.name, entry.ids])).toEqual([
      ['Leaf-bladed battleaxe', [20727]],
      ['Leaf-bladed sword', [11902]],
      ['Leaf-bladed spear', [4158]],
    ]);
    expect(byClass.ranged.categories).toEqual(['Bow', 'Crossbow']);
    expect(byClass.ranged.ammo.map((entry) => [entry.name, entry.ids])).toEqual([
      ['Amethyst broad bolts', [21316]],
      ['Broad bolts', [11875]],
      ['Broad arrows', [4160]],
    ]);
    // A Toxic staff of the dead counts charged (12904) and uncharged (12902).
    expect(byClass.magic.map((entry) => [entry.name, entry.ids])).toEqual([
      ["Slayer's staff (e)", [21255]],
      ['Toxic staff of the dead', [12902, 12904]],
      ['Staff of the Dead', [11791]],
      ['Staff of Light', [22296]],
      ['Staff of Balance', [24144]],
      ["Slayer's staff", [4170]],
    ]);
  });

  it('an entry that resolves to nothing is left out and named, and the row is kept', () => {
    const required = built(withRow(1, { ways: [{ kind: 'head', anyOf: [{ item: 'Slayer helmet (i)' }, { item: 'Earplugs' }, { item: 'Earmuffs' }] }] }));

    expect(required.problems).toEqual(['row 1: "Earplugs" resolves to no item']);
    expect(rowOf(1, required).ways[0].anyOf.map((entry) => entry.name)).toEqual(['Slayer helmet (i)', 'Earmuffs']);
    expect(required.rows).toHaveLength(30);
    // An equipment name is compared exactly, a version with it.
    expect(built(withRow(13, { ways: [{ kind: 'feet', anyOf: [{ item: 'Boots of brimstone' }, { item: 'Granite boots' }] }] })).problems).toEqual([
      'row 13: "Boots of brimstone" resolves to no item',
    ]);
    expect(built(tableOf(row({ ways: [{ kind: 'shield', anyOf: [{ item: 'Bug lantern', version: 'Burning' }, { item: 'Mirror shield' }] }] }))).problems).toEqual([
      'row 31: "Bug lantern (Burning)" resolves to no item',
    ]);
  });

  it('a row left without an entry in a way is dropped and named', () => {
    const dropped = (ways) => built(tableOf(row({ ways }), row({ id: 32 })));
    const kept = [32];

    const noItem = dropped([{ kind: 'inventory', anyOf: [{ item: 'Bag of pepper' }] }]);
    expect(noItem.problems).toEqual(['row 31: "Bag of pepper" resolves to no item', 'row 31: dropped, its inventory way has no entry left']);
    expect(noItem.rows.map((entry) => entry.id)).toEqual(kept);

    // Every name the entry excepts is taken from it.
    const excepted = dropped([{ kind: 'inventory', anyOf: [{ item: 'Bag of salt', except: ['Bag of salt'] }] }]);
    expect(excepted.problems).toEqual(['row 31: "Bag of salt" resolves to no item', 'row 31: dropped, its inventory way has no entry left']);

    const noClass = dropped([{ kind: 'shield', anyOf: [{ item: 'Mirror shield' }] }, { kind: 'inventory', anyOf: [{ cls: 'superDuper' }] }]);
    expect(noClass.problems).toEqual(['row 31: "superDuper" resolves to no item', 'row 31: dropped, its inventory way has no entry left']);
    expect(noClass.rows.map((entry) => entry.id)).toEqual(kept);

    const noSet = dropped([{ kind: 'set', set: 'shayzien9' }]);
    expect(noSet.problems).toEqual(['row 31: dropped, the condition table has no set "shayzien9"']);
    expect(noSet.rows.map((entry) => entry.id)).toEqual(kept);

    // One class of a weapon row without a weapon left takes the whole row along.
    const noMelee = dropped([{ kind: 'weapon', byClass: { melee: [{ item: 'Leaf-bladed mace' }], magic: [{ item: "Slayer's staff" }] } }]);
    expect(noMelee.problems).toEqual(['row 31: "Leaf-bladed mace" resolves to no item', 'row 31: dropped, its weapon way has no entry left']);
    const noAmmo = dropped([{ kind: 'weapon', byClass: { ranged: { categories: ['Bow'], ammo: [] } } }]);
    expect(noAmmo.problems).toEqual(['row 31: dropped, its weapon way has no entry left']);

    for (const ways of [undefined, [], [null], [{ kind: 'belt', anyOf: [{ item: 'Earmuffs' }] }], [{ kind: 'weapon' }]]) {
      expect(dropped(ways).rows.map((entry) => entry.id), JSON.stringify(ways)).toEqual(kept);
      expect(dropped(ways).problems, JSON.stringify(ways)).toHaveLength(1);
    }
  });

  it('a table that is missing reads as a table without rows', () => {
    for (const none of [null, undefined, {}, { rows: null }, 'table']) {
      expect(buildRequiredIndex(none, lookups())).toEqual({ rows: [], problems: [] });
    }
    // What is no row is passed over and named.
    expect(built(tableOf(null, row())).problems).toEqual(['row at position 1: is not an object']);
    expect(built(tableOf(null, row())).rows.map((entry) => entry.id)).toEqual([31]);
  });

  it('without a class table or a condition table their rows are dropped, and the others stay', () => {
    const required = built(undefined, { classIndex: null, conditionIndex: null });

    expect(required.rows.map((entry) => entry.id)).toEqual(tables().slayerRequiredItems.rows.map((entry) => entry.id).filter((id) => id !== 16 && id !== 28));
    expect(required.problems).toEqual([
      'row 16: dropped, the condition table has no set "shayzien5"',
      'row 28: "superAntifire" resolves to no item',
      'row 28: "antifire" resolves to no item',
      'row 28: dropped, its inventory way has no entry left',
    ]);
  });

  it('answers with frozen rows of its own and leaves the table as it was', () => {
    const table = structuredClone(tables().slayerRequiredItems);
    const before = structuredClone(table);
    const required = buildRequiredIndex(table, lookups());

    expect(table).toEqual(before);
    expect(Object.isFrozen(table.rows[0])).toBe(false);
    expect(Object.isFrozen(required.rows)).toBe(true);
    expect(Object.isFrozen(rowOf(6, required).ways[0].anyOf[0].when)).toBe(true);
    expect(rowOf(6, required).ways[0].anyOf[0].when).not.toBe(table.rows[5].ways[0].anyOf[0].when);
    // Built twice, the same.
    expect(buildRequiredIndex(table, lookups())).toEqual(required);
  });
});

describe('entryIds', () => {
  it('reads an entry by the kind of way it stands in', () => {
    const using = { index: index(), classIndex: classIndex() };

    // As a worn item "Rope" is nothing; as an inventory item it is every item of that name.
    expect(entryIds({ item: 'Rope' }, 'head', using)).toEqual([]);
    expect(entryIds({ item: 'Rope' }, 'inventory', using)).toEqual(index().idsOfName('Rope'));
    expect(entryIds({ item: 'Rope' }, 'inventory', using)).toContain(954);
    expect(entryIds({ item: 'Bug lantern' }, 'shield', using)).toEqual([7051, 7053]);
    expect(entryIds({ item: 'Bug lantern', version: 'Unlit' }, 'shield', using)).toEqual([7051]);
    expect(entryIds({ cls: 'antifire' }, 'inventory', using)).toEqual(classIndex().members('antifire').flatMap((member) => member.ids));
    expect(entryIds({ text: 'a light source', find: 'light source' }, 'inventory', using)).toEqual([]);
    // What is no entry is no item.
    for (const none of [null, {}, { item: 7 }, 'Earmuffs']) expect(entryIds(none, 'head', using)).toEqual([]);
  });
});
