// The table of required and protective Slayer items (amendment 11.5) as item ids: what
// buildRequiredIndex() makes of the shipped table over the fixture slices, and of a table whose
// names resolve to nothing. The table itself is pinned in test/shared/data/slayerTables.test.js.
// And requiredFor(): which rows apply to a setup, what of each was found, where a row decides
// its slot, and the one sentence each row gives.
import { describe, expect, it } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { againstOf, buildRequiredIndex, entryIds, requiredFor } from '../../../src/shared/setup/required.js';
import {
  accountWith,
  activityEnv,
  bank,
  callFor,
  classIndex,
  conditionIndex,
  contextFor,
  index,
  requiredIndex,
  slayerBoss,
  slayerCatalogue,
  slayerEntry,
  slayerFixtureActivities,
  syntheticPage,
  tables,
  taskCall,
  variantNamed,
} from './data.js';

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

const ABYSSAL_WHIP = 4151;
const ANTI_DRAGON_SHIELD = 1540;
const BOOTS_OF_STONE = 23037;
const BROAD_ARROWS = 4160;
const BROAD_BOLTS = 11875;
const BUG_LANTERN_UNLIT = 7051;
const BUG_LANTERN_LIT = 7053;
const DRAGONFIRE_SHIELD_UNCHARGED = 11284;
const DRAGONFIRE_WARD = 22002;
const EARMUFFS = 4166;
const EXTENDED_ANTIFIRE_4 = 11951;
const EXTENDED_SUPER_ANTIFIRE_4 = 22209;
const ICE_COOLER = 6696;
const INFERNAL_CAPE = 21295;
const IVANDIS_FLAIL = 22398;
const LEAF_BLADED_SWORD = 11902;
const MAGIC_SHORTBOW_I = 12788;
const MIRROR_SHIELD = 4156;
const REINFORCED_GOGGLES = 24942;
const ROCK_HAMMER = 4162;
const RUNE_CROSSBOW = 9185;
// The Slayer helmet (i) of the mid and late banks is the copy imbued at Emir's Arena.
const SLAYER_HELMET_I = 26674;
const TORTUGAN_SHIELD = 31398;

const NOTHING = { rows: [], worn: {}, set: null, weapon: null, twoWay: null, inventory: [], missing: [] };
const KOUREND = 'Kourend & Kebos';
const diaries = (elite) => ({ [KOUREND]: { easy: true, medium: true, hard: true, elite } });

const ofBank = (name, more = {}) => contextFor(accountWith({ bank: bank(name), ...more }));
// An account whose bank holds these: an id is one of the item, { id, qty } a stack.
const holding = (held, more = {}) => contextFor(accountWith({
  bank: held.map((entry) => (typeof entry === 'number' ? { id: entry, qty: 1 } : entry)),
  ...more,
}));
// The activity of a task. For a category whose monsters the fixture rows do not hold (Wyrms,
// Sourhogs, Harpie Bug Swarms) it is the general tables against no monster.
const task = (category) => slayerEntry(category).activity;
// What the rows ask of one table of an activity, for an account on that task: of the general
// "Melee" table unless another is named.
const asked = (ctx, activity, { label = 'Melee', ...options } = {}) => requiredFor(ctx, taskCall(activity, variantNamed(activity, label), options));
// The one row that applies.
const only = (required) => {
  expect(required.rows).toHaveLength(1);
  return required.rows[0];
};
const said = (state) => {
  const given = state.missing ?? state.note;
  return given === null ? null : reasonSentence(given);
};
const found = (state) => state.found.map((each) => index().nameOf(each.ownedId));

// One gear table written by hand, for the strategy page of one monster of a category.
const pageOf = (monster, category, slots, role = 'strategy') => buildActivity({
  id: `monster:${monster.toLowerCase().replaceAll(' ', '-')}`,
  kind: 'monster',
  title: monster,
  pages: [{ page: syntheticPage(slots), role }],
  monsters: [{ name: monster, version: '', page: monster }],
  categories: [category],
  slayer: null,
}, activityEnv());
const askedOf = (ctx, activity, options = {}) => requiredFor(ctx, callFor(activity, activity.variants[0], { onTask: true, taskName: activity.title, ...options }));

describe('requiredFor', () => {
  it('requiredFor: the Banshees row applies to a Banshees task and to no other', () => {
    const required = asked(ofBank('mid'), task('Banshees'));
    const row = only(required);

    expect(Object.keys(row)).toEqual([
      'row', 'kind', 'slot', 'against', 'conditional', 'lock', 'found', 'ids', 'complete', 'weapon', 'potion', 'state', 'item', 'reminder', 'held', 'missing', 'note',
    ]);
    expect(row).toMatchObject({
      kind: 'worn', slot: 'head', against: 'Banshees', conditional: false, lock: true, complete: null, weapon: null, potion: null, state: null, item: null, reminder: false, held: false, missing: null,
    });
    // The row is the one of the index, not a copy of it.
    expect(row.row).toBe(requiredIndex().rows.find((each) => each.id === 1));
    expect(required.worn).toEqual({ head: row });
    expect(required).toMatchObject({ set: null, weapon: null, twoWay: null, inventory: [], missing: [] });

    // No row names Trolls.
    expect(asked(ofBank('mid'), task('Trolls'), { label: 'Melee (Low level)' })).toEqual(NOTHING);
    // Every category gets the rows that name it, and no other. The mid bank has no diaries
    // section, so no row is gone for an exemption.
    const table = tables().slayerRequiredItems.rows;
    const applying = new Map();
    for (const category of slayerCatalogue().categories) {
      const activity = task(category);
      const ids = asked(ofBank('mid'), activity, { label: activity.variants[0].label }).rows.map((state) => state.row.id);
      expect(ids, category).toEqual(table.filter((each) => each.categories.includes(category)).map((each) => each.id));
      if (ids.length > 0) applying.set(category, ids);
    }
    expect(applying.get('Banshees')).toEqual([1]);
    expect(applying.get('Cave Horrors')).toEqual([9, 10]);
    expect(applying.get('Cave Bugs')).toEqual([29, 30]);
    expect([...applying].filter(([, ids]) => ids.includes(1))).toHaveLength(1);
    // The categories the 30 rows name, each once: 8 (rows 1 to 8) + 1 (9 and 10 share Cave
    // Horrors) + 2 (11, 12) + 2 (13) + 1 (14) + 3 (15 to 17) + 2 (18) + 1 (19) + 7 (20 to 26)
    // + 2 (27) + 7 (28) + 2 (29 and 30 share their two) = 38.
    expect(applying.size).toBe(38);

    // A category is compared without regard to case; without the table nothing is asked for.
    expect(asked(ofBank('mid'), { ...task('Banshees'), categories: ['BANSHEES'] }).rows.map((state) => state.row.id)).toEqual([1]);
    expect(asked(contextFor(accountWith({ bank: bank('mid') }), { requiredIndex: null }), task('Banshees'))).toEqual(NOTHING);
    expect(requiredFor(ofBank('mid'), { activity: null, variant: null })).toEqual(NOTHING);
  });

  it('requiredFor: the Gargoyles row applies to the Grotesque Guardians through their category and their boss task', () => {
    const guardians = slayerBoss('grotesque-guardians').activity;
    expect(guardians).toMatchObject({ kind: 'boss', categories: ['Gargoyles'], slayer: { taskNames: ['The Grotesque Guardians'] } });
    const rowsOf = (activity) => asked(ofBank('mid'), activity).rows.map((state) => [state.row.id, state.against]);

    expect(rowsOf(guardians)).toEqual([[23, 'Gargoyles']]);
    expect(rowsOf({ ...guardians, slayer: null })).toEqual([[23, 'Gargoyles']]);
    // By the boss task alone the row is named by its own first category.
    expect(rowsOf({ ...guardians, categories: [] })).toEqual([[23, 'Gargoyles']]);
    expect(rowsOf({ ...guardians, categories: [], slayer: { ...guardians.slayer, taskNames: ['the grotesque guardians'] } })).toEqual([[23, 'Gargoyles']]);
    expect(rowsOf({ ...guardians, categories: [], slayer: null })).toEqual([]);

    // Something to carry: nothing is locked, and what was found is counted.
    const hammer = only(asked(ofBank('mid'), guardians));
    expect(hammer).toMatchObject({ kind: 'inventory', slot: null, lock: false, found: [], item: { id: ROCK_HAMMER, have: 1 }, reminder: false, missing: null });
    expect(said(hammer)).toBe('Needed against Gargoyles: one of Rock hammer, Granite hammer, Rock thrownhammer.');
    const none = asked(ofBank('early'), guardians);
    expect(only(none)).toMatchObject({ item: null, note: null });
    expect(none.inventory).toEqual(none.rows);
    expect(none.missing.map((each) => reasonSentence(each))).toEqual([
      'Needed against Gargoyles: one of Rock hammer, Granite hammer, Rock thrownhammer. None was found in your synced bank.',
    ]);
  });

  it('requiredFor: the Hydras row applies to the Alchemical Hydra', () => {
    const hydra = slayerBoss('alchemical-hydra').activity;
    expect(hydra.categories).toEqual(['Hydras']);

    const boots = only(asked(ofBank('mid'), hydra));
    expect(boots).toMatchObject({ kind: 'worn', slot: 'feet', against: 'the heat of the Karuulm Slayer Dungeon', conditional: false, lock: true });
    expect(boots.row.id).toBe(13);
    expect(found(boots)).toEqual(['Boots of stone']);
    expect(boots.found[0]).toMatchObject({ ownedId: BOOTS_OF_STONE, cls: 'usable', marked: false });
    // The same row, by the same words, on a task of the category.
    expect(only(asked(ofBank('mid'), task('Hydras'))).note).toEqual(boots.note);
  });

  it('requiredFor: a row is gone for an account with the elite Kourend & Kebos diary, and stays when the diaries are not synced', () => {
    const hydras = task('Hydras');
    const sentence = 'Needed against the heat of the Karuulm Slayer Dungeon: one of Boots of Brimstone, Granite boots, Boots of stone.';

    // Known to be done: the row asks nothing, whatever the bank holds.
    expect(asked(ofBank('early', { diaries: diaries(true) }), hydras)).toEqual(NOTHING);
    expect(asked(ofBank('mid', { diaries: diaries(true) }), hydras)).toEqual(NOTHING);
    // Known not to be done, and not known: the row applies, and says what would free the account.
    for (const more of [{ diaries: diaries(false) }, {}, { diaries: { Varrock: { easy: true, medium: true, hard: true, elite: true } } }]) {
      const row = only(asked(ofBank('early', more), hydras));
      expect(row.note, JSON.stringify(more)).toBeNull();
      expect(said(row), JSON.stringify(more)).toBe(`${sentence} None was found in your synced bank. Not needed with Elite Kourend & Kebos Diary.`);
      expect(row.missing.params.unless).toBe('Elite Kourend & Kebos Diary');
    }
    // The exemption is said where the row is missing; a note says what is asked for.
    expect(said(only(asked(ofBank('mid'), hydras)))).toBe(sentence);
  });

  it('requiredFor: the Desert Lizard row is conditional until that monster is picked', () => {
    const lizards = task('Lizards');
    expect(lizards.monsters.map((monster) => monster.page)).toEqual(expect.arrayContaining(['Desert Lizard', 'Small Lizard', 'Lizard']));

    const open = asked(ofBank('mid'), lizards);
    const row = only(open);
    expect(row).toMatchObject({ kind: 'inventory', conditional: true, against: 'Desert Lizard', lock: false, item: null, missing: null });
    expect(row.row.id).toBe(21);
    expect(said(row)).toBe('If you fight Desert Lizard: Ice cooler is needed.');
    expect(row.note).toEqual(reason('REQUIRED_NOTE', { against: 'Desert Lizard', anyOf: ['Ice cooler'], strength: 'required', conditional: true }));
    expect(open.missing).toEqual([]);
    // What the bank holds is counted either way; nothing is called missing while the row may not count.
    expect(only(asked(holding([{ id: ICE_COOLER, qty: 250 }]), lizards))).toMatchObject({ conditional: true, item: { id: ICE_COOLER, have: 250 } });

    // Picked: the row counts.
    const picked = only(asked(ofBank('mid'), lizards, { monster: 'Desert Lizard' }));
    expect(picked).toMatchObject({ conditional: false, against: 'Desert Lizard', item: null, note: null });
    expect(said(picked)).toBe('Needed against Desert Lizard: Ice cooler. It was not found in your synced bank.');
    const carried = only(asked(holding([{ id: ICE_COOLER, qty: 250 }]), lizards, { monster: 'Desert Lizard' }));
    expect(carried).toMatchObject({ conditional: false, item: { id: ICE_COOLER, have: 250 }, missing: null });
    expect(said(carried)).toBe('Needed against Desert Lizard: Ice cooler.');

    // Another lizard of the task, a monster of another task and a name that is none leave it
    // open, and so does the monster of the row where the task does not have it.
    for (const monster of ['Lizard', 'Vorkath', '', 7, 'desert lizard']) {
      expect(only(asked(ofBank('mid'), lizards, { monster })).conditional, String(monster)).toBe(true);
    }
    const without = { ...lizards, monsters: lizards.monsters.filter((monster) => monster.page !== 'Desert Lizard') };
    expect(only(asked(ofBank('mid'), without, { monster: 'Desert Lizard' })).conditional).toBe(true);
  });

  it('requiredFor: the Wyrms row is conditional unless the location names the Karuulm Slayer Dungeon', () => {
    const wyrms = task('Wyrms');
    const boots = 'one of Boots of Brimstone, Granite boots, Boots of stone';

    for (const location of [null, undefined, '', 'Catacombs of Kourend']) {
      const row = only(asked(ofBank('mid'), wyrms, { location }));
      expect(row, String(location)).toMatchObject({ kind: 'worn', slot: 'feet', conditional: true, lock: false, against: 'Wyrms in the Karuulm Slayer Dungeon', missing: null });
      expect(said(row), String(location)).toBe(`If you fight Wyrms in the Karuulm Slayer Dungeon: ${boots} is needed.`);
      // The boots are found, and still nothing is locked for a place the task may not be in.
      expect(found(row)).toEqual(['Boots of stone']);
    }
    for (const location of ['Karuulm Slayer Dungeon', 'karuulm slayer dungeon', 'Mount Karuulm, Karuulm Slayer Dungeon']) {
      const row = only(asked(ofBank('mid'), wyrms, { location }));
      expect(row, location).toMatchObject({ conditional: false, lock: true, against: 'the heat of the Karuulm Slayer Dungeon' });
      expect(said(row), location).toBe(`Needed against the heat of the Karuulm Slayer Dungeon: ${boots}.`);
    }
    // A setup that is asked for without a task has no location.
    expect(only(asked(ofBank('mid'), wyrms, { onTask: false })).conditional).toBe(true);
    expect(only(asked(ofBank('early'), wyrms, { location: 'Karuulm Slayer Dungeon' })).missing.params).toMatchObject({
      against: 'the heat of the Karuulm Slayer Dungeon',
      unless: 'Elite Kourend & Kebos Diary',
    });
  });

  it('requiredFor: the Sourhogs row counts a Slayer helmet only for an account that has finished the quest', () => {
    const sourhogs = task('Sourhogs');
    const quest = (state) => ({ quests: { 'A Porcine of Interest': state } });
    const helmet = 'Needed against Sourhogs: one of Slayer helmet (i), Slayer helmet, Reinforced goggles.';

    // The mid bank holds a Slayer helmet (i) and no goggles.
    const done = only(asked(ofBank('mid', quest('FINISHED')), sourhogs));
    expect(done).toMatchObject({ lock: true, held: false, missing: null });
    expect(found(done)).toEqual(['Slayer helmet (i)']);
    expect(done.ids).toContain(SLAYER_HELMET_I);

    // Open, and not known: the helmet does not protect, and the bank holds a copy of it.
    for (const more of [quest('IN_PROGRESS'), quest('NOT_STARTED'), {}]) {
      const row = only(asked(ofBank('mid', more), sourhogs));
      expect(row, JSON.stringify(more)).toMatchObject({ lock: false, found: [], held: true, note: null });
      expect(said(row), JSON.stringify(more)).toBe(`${helmet} None that can be used was found in your synced bank.`);
      // The helmets are no items of the row for this account; the goggles are.
      expect(row.ids).toEqual([REINFORCED_GOGGLES]);
    }
    // The goggles count for everyone.
    const goggles = only(asked(holding([SLAYER_HELMET_I, REINFORCED_GOGGLES]), sourhogs));
    expect(found(goggles)).toEqual(['Reinforced goggles']);
    expect(goggles).toMatchObject({ lock: true, held: false });
    // With the quest both count, the helmet first.
    expect(found(only(asked(holding([REINFORCED_GOGGLES, SLAYER_HELMET_I], quest('FINISHED')), sourhogs)))).toEqual(['Slayer helmet (i)', 'Reinforced goggles']);
  });

  it('requiredFor: found means whole, not marked and of the named version', () => {
    // The Bug lantern counts only lit: the unlit one is another version of the same name.
    const swarms = task('Harpie Bug Swarms');
    const unlit = only(asked(holding([BUG_LANTERN_UNLIT]), swarms));
    expect(unlit).toMatchObject({ found: [], held: false, lock: false, ids: [BUG_LANTERN_LIT] });
    expect(said(unlit)).toBe('Needed against Harpie Bug Swarms: Bug lantern (Lit). It was not found in your synced bank.');
    const lit = only(asked(holding([BUG_LANTERN_UNLIT, BUG_LANTERN_LIT]), swarms));
    expect(lit.found.map((each) => each.ownedId)).toEqual([BUG_LANTERN_LIT]);
    expect(lit).toMatchObject({ lock: true, missing: null });

    // A copy the account marked "I can't use this" is held and is not found.
    const marked = only(asked(holding([EARMUFFS], { manual: { unusable: [EARMUFFS] } }), task('Banshees')));
    expect(marked).toMatchObject({ found: [], held: true, lock: false });
    expect(said(marked)).toBe('Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs. None that can be used was found in your synced bank.');
    expect(marked.missing).toEqual(reason('MISSING_REQUIRED', { against: 'Banshees', anyOf: ['Slayer helmet (i)', 'Slayer helmet', 'Earmuffs'], strength: 'required', held: true }));
    // Nothing held at all: none was found.
    expect(said(only(asked(ofBank('edge'), task('Banshees'))))).toBe('Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs. None was found in your synced bank.');

    // An uncharged copy is found, as on any pick: it is worn, with its warning.
    const uncharged = only(asked(holding([DRAGONFIRE_SHIELD_UNCHARGED]), task('Skeletal Wyverns')));
    expect(uncharged.row.id).toBe(27);
    expect(uncharged.found).toHaveLength(1);
    expect(uncharged.found[0]).toMatchObject({ ownedId: DRAGONFIRE_SHIELD_UNCHARGED, cls: 'uncharged', marked: false });
    expect(uncharged).toMatchObject({ lock: true, held: false, missing: null });
    // The Anti-dragon shield is no shield against a wyvern.
    expect(only(asked(holding([ANTI_DRAGON_SHIELD]), task('Skeletal Wyverns')))).toMatchObject({ found: [], held: false });
  });

  it('requiredFor: marking the locked item moves the lock to the next entry of the row, and then to a blocker', () => {
    const banshees = task('Banshees');
    const both = [SLAYER_HELMET_I, EARMUFFS];
    const marking = (unusable) => only(asked(holding(both, { manual: { unusable } }), banshees));

    expect(found(marking([]))).toEqual(['Slayer helmet (i)', 'Earmuffs']);
    expect(marking([])).toMatchObject({ lock: true, missing: null });
    // The helmet is marked: the Earmuffs have the slot.
    expect(found(marking([SLAYER_HELMET_I]))).toEqual(['Earmuffs']);
    expect(marking([SLAYER_HELMET_I])).toMatchObject({ lock: true, held: false, missing: null });
    // A mark is on the item, whichever version of it is held: 11865 is the plain Slayer helmet (i).
    expect(found(marking([11865]))).toEqual(['Earmuffs']);
    // Both marked: the row is missing, and the sentence says that copies are there.
    const none = marking(both);
    expect(none).toMatchObject({ lock: false, found: [], held: true, note: null });
    expect(said(none)).toMatch(/None that can be used was found in your synced bank\.$/);
  });

  it('requiredFor: a row that is not required locks on a general table and leaves the wiki\'s own list its order', () => {
    // Row 17, "strong": the Tortugan shield, a cape, against the Shellbane gryphon.
    const ctx = holding([INFERNAL_CAPE, TORTUGAN_SHIELD, ABYSSAL_WHIP]);
    const cape = (activity) => only(askedOf(ctx, activity));
    const general = pageOf('Shellbane gryphon', 'Gryphons', { cape: ['Infernal cape', 'Fire cape'], weapon: ['Abyssal whip'] }, 'generic');
    const unnamed = pageOf('Shellbane gryphon', 'Gryphons', { cape: ['Infernal cape', 'Fire cape'], weapon: ['Abyssal whip'] });
    const named = pageOf('Shellbane gryphon', 'Gryphons', { cape: ['Infernal cape', 'Fire cape', 'Tortugan shield'], weapon: ['Abyssal whip'] });
    expect([general, unnamed, named].map((activity) => activity.variants[0].source)).toEqual(['wikiGeneric', 'wiki', 'wiki']);

    for (const activity of [general, unnamed, named]) {
      expect(cape(activity)).toMatchObject({ kind: 'worn', slot: 'cape', conditional: false, against: 'Shellbane gryphon', ids: [TORTUGAN_SHIELD], missing: null });
      expect(cape(activity).row).toMatchObject({ id: 17, strength: 'strong' });
      expect(found(cape(activity))).toEqual(['Tortugan shield']);
    }
    // A general table knows nothing of this monster: the row decides.
    expect(cape(general).lock).toBe(true);
    // A table of the wiki's own that does not rank the shield: the row decides.
    expect(cape(unnamed).lock).toBe(true);
    // The wiki ranked the shield itself, below the Infernal cape: its order decides.
    expect(cape(named).lock).toBe(false);
    // In any part of any cell of the list, and without a cape list at all.
    expect(cape(pageOf('Shellbane gryphon', 'Gryphons', { cape: ['Infernal cape + Tortugan shield'] })).lock).toBe(false);
    expect(cape(pageOf('Shellbane gryphon', 'Gryphons', { weapon: ['Abyssal whip'] })).lock).toBe(true);
    // Another list that names it says nothing about the cape.
    expect(cape(pageOf('Shellbane gryphon', 'Gryphons', { cape: ['Infernal cape'], shield: ['Tortugan shield'] })).lock).toBe(true);
    // A required row locks on every table, also where the wiki ranks its item low.
    const knight = pageOf('Basilisk Knight', 'Basilisks', { shield: ['Dragon defender', 'Mirror shield'] });
    expect(only(askedOf(holding([MIRROR_SHIELD]), knight))).toMatchObject({ slot: 'shield', lock: true });
    // Nothing found: nothing is locked, on any table.
    for (const activity of [general, unnamed, named]) expect(only(askedOf(holding([INFERNAL_CAPE]), activity))).toMatchObject({ lock: false, found: [] });
  });

  it('requiredFor: the row with two ways has four states', () => {
    const dragons = task('Blue Dragons');
    const two = (ctx) => {
      const required = asked(ctx, dragons);
      expect(required.twoWay).toBe(only(required));
      expect(required.worn).toEqual({});
      return required.twoWay;
    };
    // The shields, or immunity; an antifire potion only together with a shield (amendment 10.4).
    const against = 'Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield, or dragonfire immunity (an antifire potion only together with one of these shields).';

    // The late bank holds an Extended super antifire: the potion alone meets the row, and the
    // shield slot is left to the wiki's list, although the bank holds a Dragonfire ward.
    const late = two(ofBank('late'));
    expect(late).toMatchObject({ kind: 'twoWay', slot: 'shield', against: 'dragonfire', state: 'immune', lock: false, missing: null });
    expect(late.potion).toEqual({ id: EXTENDED_SUPER_ANTIFIRE_4, have: 25, cls: 'superAntifire' });
    expect(late.found.map((each) => each.ownedId)).toEqual([DRAGONFIRE_WARD]);
    expect(said(late)).toBe(against);

    // The mid bank holds an Anti-dragon shield and an Extended antifire, the early bank the
    // shield alone: the shield is locked.
    const mid = two(ofBank('mid'));
    expect(mid).toMatchObject({ state: 'shield', lock: true, missing: null, ids: expect.arrayContaining([ANTI_DRAGON_SHIELD]) });
    expect(mid.potion).toEqual({ id: EXTENDED_ANTIFIRE_4, have: 8, cls: 'antifire' });
    expect(found(mid)).toEqual(['Anti-dragon shield']);
    expect(two(ofBank('early'))).toMatchObject({ state: 'shield', lock: true, potion: null, missing: null });

    // An antifire potion without a shield of the row protects in part: nothing is locked, and
    // nothing is missing.
    const potionOnly = two(holding([{ id: EXTENDED_ANTIFIRE_4, qty: 3 }, ABYSSAL_WHIP]));
    expect(potionOnly).toMatchObject({ state: 'potionOnly', lock: false, found: [], missing: null });
    expect(potionOnly.potion).toEqual({ id: EXTENDED_ANTIFIRE_4, have: 3, cls: 'antifire' });
    expect(said(potionOnly)).toBe(against);

    // The edge bank holds neither: one warning, which names both ways.
    const edge = asked(ofBank('edge'), dragons);
    expect(edge.twoWay).toMatchObject({ state: 'none', lock: false, found: [], potion: null, held: false, note: null });
    expect(edge.missing).toEqual([reason('MISSING_REQUIRED', {
      against: 'dragonfire',
      anyOf: ['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield'],
      strength: 'recommended',
      immunity: ['dragonfire immunity'],
      withShield: ['an antifire potion'],
    })]);
    expect(edge.missing[0].severity).toBe('warn');
    expect(reasonSentence(edge.missing[0])).toBe(`${against} None was found in your synced bank.`);

    // The shield is locked on every table, also where the wiki's own list ranks it low.
    const vorkath = slayerBoss('vorkath').activity;
    expect(vorkath.variants.map((variant) => variant.source)).toEqual(vorkath.variants.map(() => 'wiki'));
    for (const variant of vorkath.variants.filter((each) => each.kind === 'table')) {
      expect(requiredFor(ofBank('mid'), taskCall(vorkath, variant)).twoWay, variant.label).toMatchObject({ state: 'shield', lock: true });
      expect(requiredFor(ofBank('late'), taskCall(vorkath, variant)).twoWay, variant.label).toMatchObject({ state: 'immune', lock: false });
    }
  });

  it('requiredFor: a weapon row asks for the weapons of the combat class of the table', () => {
    const turoth = task('Turoth');
    const weapon = (ctx, label) => {
      const required = asked(ctx, turoth, { label });
      expect(required.weapon).toBe(only(required));
      return required.weapon;
    };
    const leafBladed = ['Leaf-bladed battleaxe', 'Leaf-bladed sword', 'Leaf-bladed spear'];
    const broad = ['Amethyst broad bolts', 'Broad bolts', 'Broad arrows'];
    const staves = ["Slayer's staff (e)", 'Toxic staff of the dead', 'Staff of the Dead', 'Staff of Light', 'Staff of Balance', "Slayer's staff"];

    // Melee: the leaf-bladed weapons, by name.
    const melee = weapon(holding([LEAF_BLADED_SWORD, ABYSSAL_WHIP]), 'Melee');
    expect(melee).toMatchObject({ kind: 'weapon', slot: null, against: 'Turoth', lock: false, missing: null });
    expect(melee.weapon).toEqual({ ids: [20727, 11902, 4158], categories: null, ammoIds: null, ammo: null });
    expect(found(melee)).toEqual(['Leaf-bladed sword']);
    expect(melee.note.params.anyOf).toEqual(leafBladed);
    expect(weapon(ofBank('mid'), 'Melee').missing.params).toEqual({ against: 'Turoth', anyOf: leafBladed, strength: 'required' });

    // Ranged: any bow or crossbow that fires broad ammunition the bank holds. The mid bank has
    // Broad bolts and a Rune crossbow; its Magic shortbow (i) fires arrows, of which it has none
    // that are broad; its Toxic blowpipe is neither.
    const ranged = weapon(ofBank('mid'), 'Ranged');
    expect(ranged.weapon).toMatchObject({ ids: null, categories: ['Bow', 'Crossbow'], ammoIds: [21316, BROAD_BOLTS, BROAD_ARROWS] });
    expect(ranged.weapon.ammo.map((each) => each.ownedId)).toEqual([BROAD_BOLTS]);
    expect(found(ranged)).toEqual(['Rune crossbow']);
    expect(ranged.ids).toEqual([]);
    expect(ranged.note.params.anyOf).toEqual(broad);
    // With broad arrows the bow counts as well.
    const withArrows = weapon(holding([...bank('mid'), { id: BROAD_ARROWS, qty: 500 }]), 'Ranged');
    expect(withArrows.found.map((each) => each.ownedId)).toEqual([RUNE_CROSSBOW, MAGIC_SHORTBOW_I]);
    expect(withArrows.weapon.ammo.map((each) => each.ownedId)).toEqual([BROAD_BOLTS, BROAD_ARROWS]);
    // No broad ammunition: none was found. Broad arrows and a crossbow alone: the ammunition is
    // there, and nothing can fire it.
    const noAmmo = weapon(holding([RUNE_CROSSBOW, MAGIC_SHORTBOW_I]), 'Ranged');
    expect(noAmmo).toMatchObject({ found: [], held: false });
    expect(said(noAmmo)).toBe('Needed against Turoth: one of Amethyst broad bolts, Broad bolts, Broad arrows. None was found in your synced bank.');
    const noBow = weapon(holding([RUNE_CROSSBOW, { id: BROAD_ARROWS, qty: 500 }]), 'Ranged');
    expect(noBow).toMatchObject({ found: [], held: true });
    expect(said(noBow)).toBe('Needed against Turoth: one of Amethyst broad bolts, Broad bolts, Broad arrows. None that can be used was found in your synced bank.');

    // Magic: the staves that cast Magic Dart.
    expect(weapon(ofBank('mid'), 'Magic (Barrage)').missing.params.anyOf).toEqual(staves);

    // A table whose class is not known is asked for every part of the row.
    const general = variantNamed(turoth, 'Melee');
    const classless = { ...general, combatClass: null, tabLabel: 'Setup', style: null };
    const every = only(requiredFor(holding([LEAF_BLADED_SWORD]), taskCall(turoth, classless)));
    expect(every.weapon).toMatchObject({ categories: ['Bow', 'Crossbow'], ammoIds: [21316, BROAD_BOLTS, BROAD_ARROWS] });
    expect(every.weapon.ids).toHaveLength(3 + 7);
    expect(every.note.params.anyOf).toEqual([...leafBladed, ...broad, ...staves]);
    // Where the weapon rows do not settle the class, the class the label names is the one.
    expect(only(requiredFor(ofBank('mid'), taskCall(turoth, { ...classless, tabLabel: 'Ranged' }))).weapon.ids).toBeNull();
  });

  it('requiredFor: a weapon row that names its weapons for every class counts whatever the table', () => {
    // Row 19: only five weapons harm a Vyrewatch. The fixture rows hold no vampyre, so the
    // monster's own page is written by hand.
    const vyrewatch = pageOf('Vyrewatch', 'Vampyres', { weapon: ['Abyssal whip'], head: ['Helm of Neitiznot'] });
    const flails = ['Blisterwood flail', 'Blisterwood sickle', 'Ivandis flail', 'Hallowed flail', 'Sunspear'];

    const withFlail = only(askedOf(holding([IVANDIS_FLAIL, ABYSSAL_WHIP]), vyrewatch));
    expect(withFlail).toMatchObject({ kind: 'weapon', against: 'Vyrewatch', conditional: false, lock: false, missing: null });
    expect(withFlail.weapon).toEqual({ ids: [24699, 24697, IVANDIS_FLAIL, 33718, 33722], categories: null, ammoIds: null, ammo: null });
    expect(found(withFlail)).toEqual(['Ivandis flail']);
    expect(said(withFlail)).toBe(`Needed against Vyrewatch: one of ${flails.join(', ')}.`);
    expect(said(only(askedOf(holding([ABYSSAL_WHIP]), vyrewatch)))).toBe(`Needed against Vyrewatch: one of ${flails.join(', ')}. None was found in your synced bank.`);

    // On a Vampyres task the row is for two of its monsters: it waits for one of them.
    const waiting = only(asked(holding([IVANDIS_FLAIL]), task('Vampyres')));
    expect(waiting).toMatchObject({ conditional: true, against: 'Vyrewatch or Vyrewatch Sentinel', missing: null });
    expect(said(waiting)).toBe(`If you fight Vyrewatch or Vyrewatch Sentinel: one of ${flails.join(', ')} is needed.`);
  });

  it('requiredFor: the set row is met by all five pieces alone', () => {
    const shaman = pageOf('Lizardman shaman', 'Lizardmen', { head: ['Helm of Neitiznot'], weapon: ['Abyssal whip'] }, 'generic');
    const pieces = ['Shayzien helm (5)', 'Shayzien body (5)', 'Shayzien greaves (5)', 'Shayzien boots (5)', 'Shayzien gloves (5)'];
    const five = [13379, 13381, 13380, 13378, 13377];

    const whole = askedOf(holding(five), shaman);
    expect(whole.set).toBe(only(whole));
    expect(whole.set).toMatchObject({ kind: 'set', slot: null, against: 'Lizardman shaman', conditional: false, complete: true, lock: true, missing: null, ids: five });
    expect(found(whole.set)).toEqual(pieces);
    expect(whole.set.note).toEqual(reason('REQUIRED_NOTE', { against: 'Lizardman shaman', anyOf: pieces, strength: 'recommended', conditional: false, all: true }));

    // The edge bank holds three of the five: found, and not complete.
    const three = askedOf(ofBank('edge'), shaman);
    expect(three.set).toMatchObject({ complete: false, lock: false, held: false, note: null });
    expect(found(three.set)).toEqual(pieces.slice(0, 3));
    expect(three.missing).toEqual([reason('MISSING_REQUIRED', { against: 'Lizardman shaman', anyOf: pieces, strength: 'recommended', all: true })]);
    expect(reasonSentence(three.missing[0])).toBe(`Recommended against Lizardman shaman: all of ${pieces.join(', ')}. Not all of them were found in your synced bank.`);
    // None of the five.
    expect(askedOf(ofBank('mid'), shaman).set).toMatchObject({ complete: false, found: [], lock: false });
    // A piece the account marked does not make the set.
    expect(askedOf(holding(five, { manual: { unusable: [13377] } }), shaman).set).toMatchObject({ complete: false, lock: false });

    // The wiki's own table: it decides once it names a piece of the set in one of its lists.
    const ranked = pageOf('Lizardman shaman', 'Lizardmen', { head: ['Slayer helmet (i)', 'Shayzien helm (5)'], weapon: ['Abyssal whip'] });
    expect(askedOf(holding(five), ranked).set).toMatchObject({ complete: true, lock: false, missing: null });
    const silent = pageOf('Lizardman shaman', 'Lizardmen', { head: ['Slayer helmet (i)'], weapon: ['Abyssal whip'] });
    expect(askedOf(holding(five), silent).set).toMatchObject({ complete: true, lock: true });
    // On the task the row waits for the shaman.
    expect(only(asked(holding(five), task('Lizardmen')))).toMatchObject({ conditional: true, lock: false, complete: true, missing: null });
    expect(only(asked(holding(five), task('Lizardmen'), { monster: 'Lizardman shaman' }))).toMatchObject({ conditional: false, lock: true, against: 'Lizardman shaman' });
  });

  it('requiredFor: a light source is a reminder: nothing is found, held or missing of it', () => {
    const horrors = asked(ofBank('edge'), task('Cave Horrors'));
    expect(horrors.rows.map((state) => [state.row.id, state.kind])).toEqual([[9, 'worn'], [10, 'inventory']]);
    const [icon, light] = horrors.rows;

    expect(light).toMatchObject({ reminder: true, conditional: false, lock: false, found: [], ids: [], item: null, held: false, missing: null, note: null });
    expect(light.against).toBe('Cave Horrors');
    expect(horrors.inventory).toEqual([light]);
    // The Witchwood icon of the same task is missing, and is the one thing reported.
    expect(horrors.missing).toEqual([icon.missing]);
    expect(said(icon)).toBe('Recommended against Cave Horrors: Witchwood icon. It was not found in your synced bank.');
    expect(icon.missing.severity).toBe('warn');
  });

  it('requiredFor: one reason per row, and a row with two ways is reported once', () => {
    const seen = new Set();
    let states = 0;
    for (const bankName of ['early', 'mid', 'late', 'edge']) {
      const ctx = ofBank(bankName);
      for (const activity of slayerFixtureActivities()) {
        for (const variant of activity.variants) {
          const required = requiredFor(ctx, taskCall(activity, variant));
          const where = `${activity.id}, ${variant.id}, ${bankName} bank`;
          for (const state of required.rows) {
            // Missing, or a note, and never both; neither for a reminder alone.
            expect(state.missing !== null && state.note !== null, `${where}, row ${state.row.id}`).toBe(false);
            expect(state.missing === null && state.note === null, `${where}, row ${state.row.id}`).toBe(state.reminder);
            seen.add(state.row.id);
            states += 1;
          }
          const ids = required.rows.map((state) => state.row.id);
          expect(new Set(ids).size, where).toBe(ids.length);
          expect(required.missing, where).toEqual(required.rows.map((state) => state.missing).filter((each) => each !== null));
          // Each row stands in the one place of its kind.
          const placed = [...Object.values(required.worn), required.set, required.weapon, required.twoWay, ...required.inventory].filter((state) => state !== null);
          expect(placed.map((state) => state.row.id).sort((a, b) => a - b), where).toEqual([...ids].sort((a, b) => a - b));
        }
      }
    }
    // Not vacuous: every row of the table applies to one of the activities.
    expect([...seen].sort((a, b) => a - b)).toEqual(tables().slayerRequiredItems.rows.map((row) => row.id));
    expect(states).toBeGreaterThan(800);
  });

  it('requiredFor: with an unknown bank nothing is found and nothing is missing', () => {
    // No bank section, also where the inventory is synced and holds the item.
    const accounts = [accountWith({}), accountWith({ inventory: [{ id: EARMUFFS, qty: 1 }, { id: ANTI_DRAGON_SHIELD, qty: 1 }, { id: ROCK_HAMMER, qty: 1 }] })];
    let rows = 0;
    for (const account of accounts) {
      const ctx = contextFor(account);
      expect(ctx.ownership.bankKnown).toBe(false);
      for (const activity of slayerFixtureActivities()) {
        const required = requiredFor(ctx, taskCall(activity, activity.variants[0], { monster: 'Lizardman shaman' }));
        expect(required.missing, activity.id).toEqual([]);
        for (const state of required.rows) {
          const where = `${activity.id}, row ${state.row.id}`;
          expect(state, where).toMatchObject({ lock: false, found: [], potion: null, state: null, item: null, held: false, missing: null });
          expect(state.complete, where).toBeNull();
          // What is asked for is still said, as a note.
          expect(state.note === null, where).toBe(state.reminder);
          rows += 1;
        }
      }
    }
    expect(rows).toBeGreaterThan(80);
    // The note of the Banshees row: the plain form, since the row counts.
    expect(said(only(asked(contextFor(accountWith({})), task('Banshees'))))).toBe('Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs.');
  });

  it('requiredFor: of two rows that decide one slot the first has it, and a conditional row decides nothing', () => {
    // A doctored table: a second head row for Banshees, and a third that waits for a monster.
    const [first] = tables().slayerRequiredItems.rows;
    const second = { ...first, id: 31, strength: 'recommended', ways: [{ kind: 'head', anyOf: [{ item: 'Nose peg' }] }] };
    const third = { ...first, id: 32, monsters: ['Twisted Banshee'], ways: [{ kind: 'head', anyOf: [{ item: 'Spiny helmet' }] }] };
    const doctored = buildRequiredIndex({ generatedAt: '2026-10-14', rows: [first, second, third] }, { index: index(), classIndex: classIndex(), conditionIndex: conditionIndex() });
    expect(doctored.problems).toEqual([]);
    const ctx = contextFor(accountWith({ bank: bank('early') }), { requiredIndex: doctored });

    const required = asked(ctx, task('Banshees'));
    // Row 31 would report a Nose peg as missing for a slot that row 1 has: it is left out.
    expect(required.rows.map((state) => [state.row.id, state.conditional])).toEqual([[1, false], [32, true]]);
    expect(required.worn.head.row.id).toBe(1);
    expect(required.missing).toEqual([]);
    // With its monster picked row 32 counts, and is the second for the slot.
    expect(asked(ctx, task('Banshees'), { monster: 'Twisted Banshee' }).rows.map((state) => state.row.id)).toEqual([1]);
    // A row with a strength the catalogue has no words for is passed over.
    const unworded = buildRequiredIndex({ generatedAt: '2026-10-14', rows: [{ ...first, strength: 'vital' }] }, { index: index() });
    expect(asked(contextFor(accountWith({ bank: bank('early') }), { requiredIndex: unworded }), task('Banshees'))).toEqual(NOTHING);
  });

  it('requiredFor: gives the same answer for the same context and call, and changes nothing it reads', () => {
    const ctx = ofBank('mid');
    const call = taskCall(task('Blue Dragons'), variantNamed(task('Blue Dragons'), 'Melee'));
    const before = JSON.stringify(call);

    const first = requiredFor(ctx, call);
    expect(requiredFor(ctx, call)).toEqual(first);
    expect(JSON.stringify(call)).toBe(before);
    // The reasons are plain data.
    expect(structuredClone(first.rows[0].note)).toEqual(first.rows[0].note);
  });
});

describe('againstOf', () => {
  const rowOf = (id) => requiredIndex().rows.find((row) => row.id === id);

  it('names a row by its monster, its category or its own words', () => {
    const banshees = slayerEntry('Banshees').activity;
    const gryphons = slayerEntry('Gryphons').activity;

    // The category the activity carries, in the row's spelling.
    expect(againstOf(rowOf(1), { activity: banshees })).toBe('Banshees');
    expect(againstOf(rowOf(18), { activity: slayerEntry('Kurask').activity })).toBe('Kurask');
    expect(againstOf(rowOf(18), { activity: slayerEntry('Turoth').activity })).toBe('Turoth');
    // A row with words of its own.
    expect(againstOf(rowOf(28), { activity: slayerEntry('Blue Dragons').activity })).toBe('dragonfire');
    expect(againstOf(rowOf(13), { activity: slayerEntry('Hydras').activity })).toBe('the heat of the Karuulm Slayer Dungeon');
    // A row limited to monsters: while none is picked, all of them; then the one picked.
    expect(againstOf(rowOf(17), { activity: gryphons, conditional: true })).toBe('Dire gryphon or Shellbane gryphon');
    expect(againstOf(rowOf(17), { activity: gryphons, monster: 'Dire gryphon' })).toBe('Dire gryphon');
    expect(againstOf(rowOf(17), { activity: gryphons, monster: 'Shellbane gryphon' })).toBe('Shellbane gryphon');
    // A row limited to a place: the category in that place while the place is open.
    expect(againstOf(rowOf(14), { activity: slayerEntry('Wyrms').activity, conditional: true })).toBe('Wyrms in the Karuulm Slayer Dungeon');
    expect(againstOf(rowOf(14), { activity: slayerEntry('Wyrms').activity })).toBe('the heat of the Karuulm Slayer Dungeon');
    // Matched by its boss task alone: its first category. Without an activity likewise.
    expect(againstOf(rowOf(23), { activity: { ...slayerBoss('grotesque-guardians').activity, categories: [] } })).toBe('Gargoyles');
    expect(againstOf(rowOf(23))).toBe('Gargoyles');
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
