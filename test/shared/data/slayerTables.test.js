// The curated Slayer tables under src/shared/data and their validators. The alias table is
// typed from amendment section 11.2 and the table of required items from section 11.5; what is
// pinned here is what those sections say, so a slip of the hand fails here. The validators run
// against the fixtures in these tests (the 118 categories of the whole monster data, the 85
// task pages, the 152 and the 131 task names, the item and equipment slices and the monster
// rows of 21 categories); scripts/data/validate-slayer.mjs runs the same ones against the
// whole saved wiki data.
import { describe, expect, it } from 'vitest';
import { tables } from '../../../src/shared/data/index.js';
import { validateSlayerAliases, validateSlayerCombatClasses, validateSlayerRequired } from '../../../src/shared/data/validate.js';
import { buildRequiredIndex } from '../../../src/shared/setup/required.js';
import { taskKey } from '../../../src/shared/slayer/taskName.js';
import { categories, classIndex, conditionIndex, equipment, index, monsterRows, questNames, taskList, taskNames } from '../setup/data.js';
import { fullTable } from './fullTables.js';

const WIKI = 'https://oldschool.runescape.wiki/w/';
const SOURCE = `${WIKI}Test_page`;

const { slayerTaskAliases, slayerRequiredItems, equipmentSets, bossKeys } = tables;

// The boss tasks of the Slayer skill, as the boss table names them: 36 names.
const bossTaskNames = () => [...new Set(bossKeys.rows.map((row) => row.slayerTaskName).filter((name) => name !== null))];
const data = (more = {}) => ({
  categories: categories(),
  taskPageTitles: taskList(),
  taskNames: [...taskNames().runelite, ...taskNames().exporter],
  bossTaskNames: bossTaskNames(),
  complete: true,
  ...more,
});
const check = (table, more) => validateSlayerAliases(table, data(more));

// The shipped table with other category rows, or other page rows.
const withCategories = (...rows) => ({ ...slayerTaskAliases, categories: rows });
const withPages = (...rows) => ({ ...slayerTaskAliases, pages: rows });
const row = (change = {}) => ({ task: 'frost wyrms', category: 'Wyrms', basis: 'monsterCategory', source: SOURCE, ...change });
const page = (change = {}) => ({ category: 'Wyrms', page: 'Slayer task/Wyrms', source: SOURCE, ...change });
// Without the task names: a table cut down to one row leaves most of them without a row.
const checkRows = (table, more) => check(table, { taskNames: null, ...more });

describe('slayer aliases', () => {
  it('slayer aliases: the shipped table is sound', () => {
    expect(check(slayerTaskAliases)).toEqual([]);
    // Against lists that are not whole, and against none at all.
    expect(check(slayerTaskAliases, { complete: false })).toEqual([]);
    expect(validateSlayerAliases(slayerTaskAliases, { categories: categories() })).toEqual([]);
    expect(validateSlayerAliases(slayerTaskAliases, { categories: null })).toEqual([]);
    expect(slayerTaskAliases.generatedAt).toMatch(/^\d{4}-\d\d-\d\d$/);
  });

  it('the category rows are the fifteen of §11.2: five spellings, ten sub-task names', () => {
    expect(slayerTaskAliases.categories.map(({ task, category, basis }) => [task, category, basis])).toEqual([
      ['aquanites', 'Aquanite', 'spelling'],
      ['aviansies', 'Aviansie', 'spelling'],
      ['kalphites', 'Kalphite', 'spelling'],
      ['custodian stalkers', 'Custodian Stalker', 'spelling'],
      ['fleshcrawlers', 'Flesh Crawlers', 'spelling'],
      ['bronze dragons', 'Metal Dragons', 'monsterCategory'],
      ['iron dragons', 'Metal Dragons', 'monsterCategory'],
      ['steel dragons', 'Metal Dragons', 'monsterCategory'],
      ['mithril dragons', 'Metal Dragons', 'monsterCategory'],
      ['adamant dragons', 'Metal Dragons', 'monsterCategory'],
      ['rune dragons', 'Metal Dragons', 'monsterCategory'],
      ['brutal black dragons', 'Black Dragons', 'monsterCategory'],
      ['temple spiders', 'Spiders', 'monsterCategory'],
      ['sulphur lizards', 'Lizards', 'monsterCategory'],
      ['sand crabs', 'Crabs', 'monsterCategory'],
    ]);
    for (const entry of slayerTaskAliases.categories) {
      expect(Object.keys(entry), entry.task).toEqual(['task', 'category', 'basis', 'source']);
      expect(entry.task, entry.task).toBe(taskKey(entry.task));
      expect(categories(), entry.task).toContain(entry.category);
    }
    // The five spellings are the names of RuneLite's list that are no category; the exporter's
    // list has those and the ten sub-task names.
    const isCategory = (name) => categories().some((category) => category.toLowerCase() === taskKey(name));
    const isBossTask = (name) => taskKey(name) === 'boss' || bossTaskNames().some((task) => taskKey(task) === taskKey(name));
    const needsRow = (names) => names.filter((name) => !isCategory(name) && !isBossTask(name)).map(taskKey).sort();
    expect(needsRow(taskNames().runelite)).toEqual(slayerTaskAliases.categories.filter((entry) => entry.basis === 'spelling').map((entry) => entry.task).sort());
    expect(needsRow(taskNames().exporter)).toEqual(slayerTaskAliases.categories.map((entry) => entry.task).sort());
  });

  it('the page rows are the eight of §11.2', () => {
    expect(slayerTaskAliases.pages.map((entry) => [entry.category, entry.page])).toEqual([
      ['Suqahs', 'Slayer task/Suqah'],
      ['Aquanite', 'Slayer task/Aquanites'],
      ['Kalphite', 'Slayer task/Kalphites'],
      ['Cave Kraken', 'Slayer task/Cave krakens'],
      ['Pirates', 'Slayer task/Pirate'],
      ['Lesser Demons', 'Slayer task/Lesser demon'],
      ['Mutated Zygomites', 'Slayer task/Zygomites'],
      ['Wall Beasts', 'Slayer task/Wall beast'],
    ]);
    for (const entry of slayerTaskAliases.pages) {
      expect(Object.keys(entry), entry.category).toEqual(['category', 'page', 'source']);
      expect(taskList(), entry.category).toContain(entry.page);
      // The page itself is where the row was read.
      expect(entry.source, entry.category).toBe(`${WIKI}${entry.page.replaceAll(' ', '_')}`);
    }
  });

  it('every row has a source on oldschool.runescape.wiki', () => {
    const sources = [...slayerTaskAliases.categories, ...slayerTaskAliases.pages].map((entry) => entry.source);

    // 15 category rows and 8 page rows.
    expect(sources).toHaveLength(23);
    for (const source of sources) {
      expect(source).toMatch(/^https:\/\/oldschool\.runescape\.wiki\/w\/[^\s?]+$/);
      expect(new URL(source).hostname).toBe('oldschool.runescape.wiki');
    }
    // A sub-task name was read on the page of its monster.
    expect(slayerTaskAliases.categories.find((entry) => entry.task === 'sand crabs').source).toBe(`${WIKI}Sand_Crab`);
  });

  it('slayer aliases: a task that is a category already is reported', () => {
    expect(checkRows(withCategories(row({ task: 'blue dragons', category: 'Blue Dragons' })))).toEqual([
      'task "blue dragons": is a category of the monster data already and needs no row',
    ]);
    // Also where the lists are not said to be whole: the category is there.
    expect(checkRows(withCategories(row({ task: 'trolls' })), { complete: false })).toHaveLength(1);
    // A boss task is read before any row.
    expect(checkRows(withCategories(row({ task: 'vorkath' })))).toEqual(['task "vorkath": is a boss task, so the row would never be read']);
    expect(checkRows(withCategories(row({ task: 'abyssal sire' })))).toEqual(['task "abyssal sire": is a boss task, so the row would never be read']);
    expect(checkRows(withCategories(row({ task: 'bosses' })))).toEqual(['task "bosses": is a boss task, so the row would never be read']);
  });

  it('slayer aliases: a category the data does not have is reported', () => {
    expect(checkRows(withCategories(row({ category: 'Ice Wyrms' })))).toEqual(['task "frost wyrms": the monster data has no category "Ice Wyrms"']);
    expect(checkRows(withPages(page({ category: 'Ice Wyrms' })))).toEqual(['page of "Ice Wyrms": the monster data has no category "Ice Wyrms"']);
    // A slice of the data may lack it; a list that is not given is not checked against.
    expect(checkRows(withCategories(row({ category: 'Ice Wyrms' })), { complete: false })).toEqual([]);
    expect(checkRows(withCategories(row({ category: 'Ice Wyrms' })), { categories: null })).toEqual([]);
    // The category is written as the monster data spells it, whether the data is whole or not.
    expect(checkRows(withCategories(row({ category: 'wyrms' })), { complete: false })).toEqual(['task "frost wyrms": the monster data spells the category "Wyrms"']);
    // "Bosses" is a value of the monster data and no Slayer entry.
    expect(checkRows(withCategories(row({ category: 'Bosses' })))).toEqual(['task "frost wyrms": "Bosses" is no category a task leads to']);
    expect(checkRows(withPages(page({ category: 'Bosses' })))).toEqual(['page of "Bosses": "Bosses" is no category a task leads to']);
  });

  it('slayer aliases: a page the wiki does not have is reported', () => {
    expect(checkRows(withPages(page({ page: 'Slayer task/Wyrm' })))).toEqual(['page of "Wyrms": the wiki has no page "Slayer task/Wyrm"']);
    expect(checkRows(withPages(page({ page: 'Slayer task/Wyrm' })), { complete: false })).toEqual([]);
    expect(checkRows(withPages(page({ page: 'Slayer task/Wyrm' })), { taskPageTitles: null })).toEqual([]);
    expect(checkRows(withPages(page({ page: 'Wyrm' })))).toEqual(['page of "Wyrms": the page must be a page under "Slayer task/"']);
    // A page named like its category is found without a row.
    expect(checkRows(withPages(page()))).toEqual(['page of "Wyrms": the page is named like the category and is found without a row']);
    expect(checkRows(withPages(page({ page: 'Slayer task/Wyrm' }), page({ page: 'Slayer task/Drakes' })), { complete: false })).toEqual([
      'page of "Wyrms": the category has two rows',
    ]);
  });

  it('slayer aliases: a name that resolves to nothing is reported', () => {
    expect(check(slayerTaskAliases, { taskNames: ['Blue dragons', 'Kalphites', 'The Abyssal Sire', 'Boss', 'Bosses', 'Frost wyrms', 'Vorkath', 'Frost Wyrms'] })).toEqual([
      'the task name "Frost wyrms" is no boss task and no category, and has no row',
    ]);
    // Without its row a spelling of RuneLite's list resolves to nothing, once for both lists.
    const without = withCategories(...slayerTaskAliases.categories.filter((entry) => entry.task !== 'kalphites'));
    expect(check(without)).toEqual(['the task name "Kalphites" is no boss task and no category, and has no row']);
    // "Bosses" is no category a name could be.
    expect(check(slayerTaskAliases, { taskNames: ['Bosses'], bossTaskNames: [] })).toEqual([]);
    // A boss's task is one only by the names it is given, and nothing is judged without the categories.
    expect(check(slayerTaskAliases, { taskNames: ['Vorkath'], bossTaskNames: [] })).toEqual(['the task name "Vorkath" is no boss task and no category, and has no row']);
    expect(check(slayerTaskAliases, { taskNames: ['Frost wyrms'], categories: null })).toEqual([]);
  });

  it('a task is written as taskKey() gives it and stands once', () => {
    for (const task of ['Frost wyrms', ' frost wyrms', 'frost  wyrms', 'the frost wyrms']) {
      expect(checkRows(withCategories(row({ task }))), task).toEqual([`task "${task}": the task must be lower case with single spaces and without a leading "the"`]);
    }
    expect(checkRows(withCategories(row(), row({ category: 'Drakes' })))).toEqual(['task "frost wyrms": the task stands twice']);
  });

  it('wants a basis and a source on every row, and rows that are rows', () => {
    expect(checkRows(withCategories(row({ basis: 'guess' })))).toEqual(['task "frost wyrms": the basis must be spelling or monsterCategory']);
    expect(checkRows(withCategories(row({ source: 'https://example.com/w/Wyrm' })))).toEqual(['task "frost wyrms": the source is not a page of oldschool.runescape.wiki']);
    expect(checkRows(withPages(page({ page: 'Slayer task/Wyrm', source: undefined })), { complete: false })).toEqual([
      'page of "Wyrms": the source is not a page of oldschool.runescape.wiki',
    ]);
    expect(checkRows(withCategories(null, { task: 'frost wyrms' }, { category: 'Wyrms' }))).toEqual([
      'category row at position 1: needs a task and a category',
      'category row at position 2: needs a task and a category',
      'category row at position 3: needs a task and a category',
    ]);
    expect(checkRows(withPages(null, { category: 'Wyrms' }))).toEqual([
      'page row at position 1: needs a category and a page',
      'page row at position 2: needs a category and a page',
    ]);
  });

  it('reports a table that is none by its date and its missing lists', () => {
    for (const none of [null, [], 'table']) expect(validateSlayerAliases(none, data())).toEqual(['the table is not an object']);
    expect(validateSlayerAliases({}, data({ taskNames: null }))).toEqual([
      'generatedAt is not a date (YYYY-MM-DD)',
      'categories must be a list',
      'pages must be a list',
    ]);
    expect(validateSlayerAliases({ ...slayerTaskAliases, pages: undefined }, data())).toEqual(['pages must be a list']);
    // Called with nothing to check against, it still reads the table.
    expect(validateSlayerAliases(slayerTaskAliases)).toEqual([]);
  });
});

describe('required items', () => {
  // What the table is checked against: the fixture slices, the gate sets of the sets table with
  // the slots of their pieces, and the boss tasks of the boss table.
  const gateSets = Object.entries(equipmentSets.sets).filter(([, set]) => set.kind === 'gate');
  const requiredData = (more = {}) => ({
    categories: categories(),
    monsterRows: monsterRows(),
    index: index(),
    equipment: equipment(),
    classIndex: classIndex(),
    setIds: gateSets.map(([id]) => id),
    setSlots: Object.fromEntries(gateSets.map(([id, set]) => [id, set.pieces.map((piece) => piece.slot)])),
    bossTaskNames: bossTaskNames(),
    questNames: questNames(),
    ...more,
  });
  const checkRequired = (table, more) => validateSlayerRequired(table, requiredData(more));

  const rowOf = (id) => slayerRequiredItems.rows.find((entry) => entry.id === id);
  // The shipped table with one row changed, and with rows of the test's own behind its thirty.
  const withRow = (id, change) => ({ ...slayerRequiredItems, rows: slayerRequiredItems.rows.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)) });
  const withMore = (...rows) => ({ ...slayerRequiredItems, rows: [...slayerRequiredItems.rows, ...rows] });
  // A sound row no row of the table meets: nothing else asks anything of a Trolls task.
  const extra = (change = {}) => ({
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
    source: SOURCE,
    checked: 'unverified',
    ...change,
  });
  const head = (...items) => [{ kind: 'head', anyOf: items.map((item) => ({ item })) }];
  const inventory = (...entries) => [{ kind: 'inventory', anyOf: entries }];

  // Every item entry of a way with the slot its item is worn in: the way's own slot, the weapon
  // slot, and the ammunition slot for what a bow or a crossbow fires.
  const wornEntries = (way) => {
    if (way.kind === 'inventory' || way.kind === 'set') return [];
    if (way.kind !== 'weapon') return way.anyOf.map((entry) => [entry, way.kind]);
    const { melee = [], magic = [], ranged = { ammo: [] } } = way.byClass ?? {};
    return [...(way.anyOf ?? []), ...melee, ...magic].map((entry) => [entry, 'weapon']).concat(ranged.ammo.map((entry) => [entry, 'ammo']));
  };

  it('required items: the shipped table is sound against the fixture data', () => {
    expect(checkRequired(slayerRequiredItems)).toEqual([]);
    expect(slayerRequiredItems.generatedAt).toMatch(/^\d{4}-\d\d-\d\d$/);
    // Without monster rows, and without a quest list, those are not checked against.
    expect(checkRequired(slayerRequiredItems, { monsterRows: null, questNames: null, categories: null, setSlots: null })).toEqual([]);
    // Said to be whole, the fixture rows lack the two pages of the Vampyres row: no row of the
    // slice carries that category.
    expect(checkRequired(slayerRequiredItems, { complete: true })).toEqual([
      'row 19: the monster data has no page "Vyrewatch"',
      'row 19: the monster data has no page "Vyrewatch Sentinel"',
    ]);
  });

  it('required items: thirty rows; every category is a category of the data, and none is "Bosses"', () => {
    const kindOf = (entry) => entry.ways.map((way) => way.kind).join(' or ');

    // The table of plan task 7 rule 1: the id, the categories, the way, the strength and where
    // the row was checked.
    expect(slayerRequiredItems.rows.map((entry) => [entry.id, entry.categories.join(', '), kindOf(entry), entry.strength, entry.checked])).toEqual([
      [1, 'Banshees', 'head', 'required', 'slayerEquipment'],
      [2, 'Aberrant Spectres', 'head', 'required', 'slayerEquipment'],
      [3, 'Dust Devils', 'head', 'required', 'slayerEquipment'],
      [4, 'Smoke Devils', 'head', 'required', 'lead'],
      [5, 'Wall Beasts', 'head', 'required', 'slayerEquipment'],
      [6, 'Sourhogs', 'head', 'required', 'slayerEquipment'],
      [7, 'Basilisks', 'shield', 'required', 'slayerEquipment'],
      [8, 'Cockatrice', 'shield', 'strong', 'slayerEquipment'],
      [9, 'Cave Horrors', 'neck', 'recommended', 'slayerEquipment'],
      [10, 'Cave Horrors', 'inventory', 'required', 'lead'],
      [11, 'Killerwatts', 'feet', 'recommended', 'slayerEquipment'],
      [12, 'Fever Spiders', 'hands', 'required', 'slayerEquipment'],
      [13, 'Drakes, Hydras', 'feet', 'required', 'lead'],
      [14, 'Wyrms', 'feet', 'required', 'lead'],
      [15, 'Harpie Bug Swarms', 'shield', 'required', 'slayerEquipment'],
      [16, 'Lizardmen', 'set', 'recommended', 'slayerEquipment'],
      [17, 'Gryphons', 'cape', 'strong', 'slayerEquipment'],
      [18, 'Turoth, Kurask', 'weapon', 'required', 'slayerEquipment'],
      [19, 'Vampyres', 'weapon', 'required', 'lead'],
      [20, 'Rockslugs', 'inventory', 'required', 'slayerEquipment'],
      [21, 'Lizards', 'inventory', 'required', 'slayerEquipment'],
      [22, 'Mutated Zygomites', 'inventory', 'required', 'slayerEquipment'],
      [23, 'Gargoyles', 'inventory', 'required', 'slayerEquipment'],
      [24, 'Mogres', 'inventory', 'required', 'slayerEquipment'],
      [25, 'Molanisks', 'inventory', 'required', 'slayerEquipment'],
      [26, 'Warped Creatures', 'inventory', 'required', 'slayerEquipment'],
      [27, 'Skeletal Wyverns, Fossil Island Wyverns', 'shield', 'strong', 'lead'],
      [28, 'Black Dragons, Blue Dragons, Red Dragons, Green Dragons, Metal Dragons, Lava Dragons, Frost Dragons', 'shield or inventory', 'recommended', 'unverified'],
      [29, 'Cave Bugs, Cave Slimes', 'inventory', 'required', 'lead'],
      [30, 'Cave Bugs, Cave Slimes', 'inventory', 'recommended', 'lead'],
    ]);
    // 21 rows were read on the page Slayer equipment, 8 on a lead, and one on neither: 21 + 8 + 1 = 30.
    const checkedOn = (where) => slayerRequiredItems.rows.filter((entry) => entry.checked === where).map((entry) => entry.id);
    expect(checkedOn('slayerEquipment')).toHaveLength(21);
    expect(checkedOn('lead')).toEqual([4, 10, 13, 14, 19, 27, 29, 30]);
    expect(checkedOn('unverified')).toEqual([28]);

    const named = slayerRequiredItems.rows.flatMap((entry) => entry.categories);
    for (const category of named) expect(categories(), category).toContain(category);
    expect(named).not.toContain('Bosses');
    // 38 categories have a row: no category stands in two rows of one kind.
    expect(new Set(named).size).toBe(38);

    for (const entry of slayerRequiredItems.rows) {
      expect(Object.keys(entry), `row ${entry.id}`).toEqual([
        'id', 'categories', 'monsters', 'bossTasks', 'place', 'against', 'strength', 'ways', 'exempt', 'autoKill', 'source', 'checked',
      ]);
    }
  });

  it('what a row is limited to and what it says are those of §11.5', () => {
    const limited = (field) => slayerRequiredItems.rows.filter((entry) => (Array.isArray(entry[field]) ? entry[field].length > 0 : entry[field] !== null)).map((entry) => [entry.id, entry[field]]);

    expect(limited('monsters')).toEqual([
      [16, ['Lizardman shaman']],
      [17, ['Dire gryphon', 'Shellbane gryphon']],
      [19, ['Vyrewatch', 'Vyrewatch Sentinel']],
      [21, ['Desert Lizard']],
    ]);
    expect(limited('bossTasks')).toEqual([[17, ['The Shellbane Gryphon']], [23, ['The Grotesque Guardians']]]);
    expect(limited('place')).toEqual([[14, 'Karuulm Slayer Dungeon']]);
    // Only these three have a wording of their own; every other row is named by what it was matched by.
    expect(limited('against')).toEqual([
      [13, 'the heat of the Karuulm Slayer Dungeon'],
      [14, 'the heat of the Karuulm Slayer Dungeon'],
      [28, 'dragonfire'],
    ]);
    const eliteDiary = { t: 'diary', area: 'Kourend & Kebos', tier: 'elite' };
    expect(limited('exempt')).toEqual([[13, eliteDiary], [14, eliteDiary]]);
    expect(limited('autoKill')).toEqual([[20, 'rockslugs'], [21, 'desertLizards'], [22, 'zygomites'], [23, 'gargoyles']]);
  });

  it('the entries stand in the order the app prefers', () => {
    const names = (id, way = 0) => rowOf(id).ways[way].anyOf.map((entry) => entry.item ?? entry.cls ?? entry.text);

    // In a head row the helmets stand first: the account is on the task, and the helmet protects
    // and carries the task bonus.
    for (const [id, own] of [[1, 'Earmuffs'], [2, 'Nose peg'], [3, 'Facemask'], [4, 'Facemask'], [5, 'Spiny helmet'], [6, 'Reinforced goggles']]) {
      expect(names(id), `row ${id}`).toEqual(['Slayer helmet (i)', 'Slayer helmet', own]);
    }
    expect(names(7)).toEqual(['Mirror shield', "V's shield"]);
    expect(names(8)).toEqual(names(7));
    expect(names(13)).toEqual(['Boots of Brimstone', 'Granite boots', 'Boots of stone']);
    expect(names(14)).toEqual(names(13));
    expect(names(19)).toEqual(['Blisterwood flail', 'Blisterwood sickle', 'Ivandis flail', 'Hallowed flail', 'Sunspear']);
    expect(names(23)).toEqual(['Rock hammer', 'Granite hammer', 'Rock thrownhammer']);
    expect(names(27)).toEqual(['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Elemental shield', 'Mind shield']);
    // Either way meets the dragonfire row: a shield, or a potion.
    expect(names(28, 0)).toEqual(['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield']);
    expect(names(28, 1)).toEqual(['superAntifire', 'antifire']);
    // On a Sourhogs task a Slayer helmet protects only once the quest is done.
    const quest = { t: 'quest', quest: 'A Porcine of Interest', state: 'completed' };
    expect(rowOf(6).ways[0].anyOf.map((entry) => entry.when ?? null)).toEqual([quest, quest, null]);

    const { melee, ranged, magic } = rowOf(18).ways[0].byClass;
    expect(melee.map((entry) => entry.item)).toEqual(['Leaf-bladed battleaxe', 'Leaf-bladed sword', 'Leaf-bladed spear']);
    expect(ranged).toEqual({ categories: ['Bow', 'Crossbow'], ammo: [{ item: 'Amethyst broad bolts' }, { item: 'Broad bolts' }, { item: 'Broad arrows' }] });
    expect(magic.map((entry) => entry.item)).toEqual(["Slayer's staff (e)", 'Toxic staff of the dead', 'Staff of the Dead', 'Staff of Light', 'Staff of Balance', "Slayer's staff"]);
    expect(rowOf(16).ways).toEqual([{ kind: 'set', set: 'shayzien5' }]);
  });

  it('a light source is a reminder, and each reminder stands alone in a required row', () => {
    const reminders = slayerRequiredItems.rows.filter((entry) => entry.ways.some((way) => (way.anyOf ?? []).some((item) => item.text !== undefined)));

    expect(reminders.map((entry) => entry.id)).toEqual([10, 29]);
    for (const entry of reminders) {
      expect(entry.ways, `row ${entry.id}`).toEqual([{ kind: 'inventory', anyOf: [{ text: 'a light source', find: 'light source' }] }]);
      expect([entry.strength, entry.monsters, entry.place], `row ${entry.id}`).toEqual(['required', null, null]);
    }
  });

  it('required items: every worn item and weapon is an equipment row of exactly that name, in the slot of its way', () => {
    const slotsOf = (name) => equipment().filter((entry) => entry.name === name).map((entry) => entry.slot);
    const worn = slayerRequiredItems.rows.flatMap((entry) => entry.ways.flatMap(wornEntries));

    // 6 head rows of 3, 3 shield rows of 2, 2 and 1, 1 neck, 1 feet, 1 hands, 2 feet rows of 3,
    // 1 cape, 3 + 3 + 6 of the Turoth row, 5 flails and spears, 5 + 4 shields:
    // 18 + 5 + 3 + 6 + 1 + 12 + 5 + 9 = 59.
    expect(worn).toHaveLength(59);
    for (const [entry, slot] of worn) {
      expect(slotsOf(entry.item), entry.item).not.toEqual([]);
      expect(new Set(slotsOf(entry.item)), entry.item).toEqual(new Set([slot]));
    }
    // The Tortugan shield is no shield: it is worn on the back.
    expect(rowOf(17).ways).toEqual([{ kind: 'cape', anyOf: [{ item: 'Tortugan shield' }] }]);
    expect(slotsOf('Tortugan shield')).toEqual(['cape']);
    // The four names the equipment data writes with capitals the wiki's item pages do not have.
    for (const name of ['Boots of Brimstone', 'Staff of the Dead', 'Staff of Light', 'Staff of Balance']) expect(slotsOf(name), name).toHaveLength(1);

    const feet = (...items) => [{ kind: 'feet', anyOf: items.map((item) => ({ item })) }];
    expect(checkRequired(withRow(13, { ways: feet('Boots of brimstone', 'Granite boots', 'Boots of stone') }))).toEqual([
      'row 13: the feet way: "Boots of brimstone" has no equipment row',
    ]);
    const magic = [{ item: 'Staff of the dead' }, { item: "Slayer's staff" }];
    expect(checkRequired(withRow(18, { ways: [{ kind: 'weapon', byClass: { magic } }] }))).toEqual([
      'row 18: the weapon way: "Staff of the dead" has no equipment row',
    ]);
    // A weapon is a weapon, and what a bow fires is ammunition.
    expect(checkRequired(withRow(19, { ways: [{ kind: 'weapon', anyOf: [{ item: 'Sunspear' }, { item: 'Mirror shield' }] }] }))).toEqual([
      'row 19: the weapon way: "Mirror shield" is worn in the shield slot, not in weapon',
    ]);
    const ranged = { categories: ['Bow', 'Crossbow'], ammo: [{ item: 'Broad bolts' }, { item: 'Leaf-bladed sword' }] };
    expect(checkRequired(withRow(18, { ways: [{ kind: 'weapon', byClass: { ranged } }] }))).toEqual([
      'row 18: the weapon way: "Leaf-bladed sword" is worn in the weapon slot, not in ammo',
    ]);
  });

  it('required items: the Bug lantern counts only lit, and the Fungicide spray not empty', () => {
    const required = buildRequiredIndex(slayerRequiredItems, { index: index(), classIndex: classIndex(), conditionIndex: conditionIndex() });
    const entriesOf = (id) => required.rows.find((entry) => entry.id === id).ways[0].anyOf;

    expect(required.problems).toEqual([]);
    expect(required.rows).toHaveLength(30);

    const [lantern] = entriesOf(15);
    expect(rowOf(15).ways[0].anyOf).toEqual([{ item: 'Bug lantern', version: 'Lit' }]);
    expect(lantern.ids).toHaveLength(1);
    expect(index().equipmentRow(lantern.ids[0])).toMatchObject({ name: 'Bug lantern', version: 'Lit' });
    // The unlit lantern is a row of the same name.
    expect(equipment().filter((entry) => entry.name === 'Bug lantern').map((entry) => entry.version).sort()).toEqual(['Lit', 'Unlit']);

    const [spray] = entriesOf(22);
    const filled = Array.from({ length: 10 }, (_, i) => `Fungicide spray ${i + 1}`);
    expect(rowOf(22).ways[0].anyOf).toEqual([{ item: 'Fungicide spray', except: ['Fungicide spray 0'] }]);
    expect(spray.ids).toHaveLength(10);
    expect([...spray.ids].sort((a, b) => a - b)).toEqual(filled.flatMap((name) => index().idsOfName(name)).sort((a, b) => a - b));
    expect(index().idsOfName('Fungicide spray 0')).toHaveLength(1);
    expect(spray.ids).not.toContain(index().idsOfName('Fungicide spray 0')[0]);
    // Without the exception the empty sprayer would count: the page has eleven items.
    expect(index().idsOfPage('Fungicide spray')).toHaveLength(11);
  });

  it('required items: an entry that is no item is reported', () => {
    expect(checkRequired(withRow(1, { ways: head('Slayer helmet (i)', 'Earplugs') }))).toEqual(['row 1: the head way: "Earplugs" has no equipment row']);
    expect(checkRequired(withRow(20, { ways: inventory({ item: 'Bag of pepper' }) }))).toEqual(['row 20: the inventory way: "Bag of pepper" resolves to no item']);
    // An inventory item is an item name or an item page, in any case, as the item index reads them.
    expect(checkRequired(withRow(20, { ways: inventory({ item: 'bag of salt' }) }))).toEqual([]);
    expect(checkRequired(withRow(28, { ways: [rowOf(28).ways[0], ...inventory({ cls: 'superDuper' })] }))).toEqual([
      'row 28: the inventory way: "superDuper" is no class of consumables with a member',
    ]);
    expect(checkRequired(withRow(16, { ways: [{ kind: 'set', set: 'shayzien9' }] }))).toEqual(['row 16: the sets table has no gate set "shayzien9"']);
    // A version is one a row of that name has.
    expect(checkRequired(withRow(15, { ways: [{ kind: 'shield', anyOf: [{ item: 'Bug lantern', version: 'Burning' }] }] }))).toEqual([
      'row 15: the shield way: "Bug lantern" has no version "Burning"',
    ]);
    // What is no entry at all.
    expect(checkRequired(withRow(1, { ways: [{ kind: 'head', anyOf: [{ item: 'Earmuffs', cls: 'food' }, {}, null, { item: 7 }] }] }))).toEqual([
      'row 1: the head way: an entry needs exactly one of item, cls and text',
      'row 1: the head way: an entry needs exactly one of item, cls and text',
      'row 1: the head way: an entry needs exactly one of item, cls and text',
      'row 1: the head way: item must be a name',
    ]);
    expect(checkRequired(withRow(1, { ways: [{ kind: 'head', anyOf: [] }] }))).toEqual(['row 1: the head way: needs a list of entries']);
    // A class and a reminder are things to carry.
    expect(checkRequired(withRow(1, { ways: [{ kind: 'head', anyOf: [{ cls: 'food' }, { text: 'a helmet', find: 'helmet' }] }] }))).toEqual([
      'row 1: the head way: a class stands in an inventory way only',
      'row 1: the head way: a reminder stands in an inventory way only',
    ]);
  });

  it('an except name must be an item of its entry and leave an item over', () => {
    const spray = (except, more = {}) => withRow(22, { ways: inventory({ item: 'Fungicide spray', except, ...more }) });

    expect(checkRequired(spray(['Fungicide spray 0', 'Fungicide spray 11']))).toEqual(['row 22: the inventory way: "Fungicide spray 11" is no item of "Fungicide spray"']);
    expect(checkRequired(spray(['Bag of salt']))).toEqual(['row 22: the inventory way: "Bag of salt" is no item of "Fungicide spray"']);
    expect(checkRequired(spray(Array.from({ length: 11 }, (_, i) => `Fungicide spray ${i}`)))).toEqual([
      'row 22: the inventory way: the names of except leave "Fungicide spray" without an item',
    ]);
    expect(checkRequired(spray('Fungicide spray 0'))).toEqual(['row 22: the inventory way: "Fungicide spray": except must be a list of item names']);
    // A version and an exception each belong to one kind of entry.
    expect(checkRequired(spray(['Fungicide spray 0'], { version: '10' }))).toEqual([
      'row 22: the inventory way: "Fungicide spray": a version belongs to a worn item or a weapon',
    ]);
    expect(checkRequired(withRow(1, { ways: [{ kind: 'head', anyOf: [{ item: 'Earmuffs', except: ['Earmuffs'] }] }] }))).toEqual([
      'row 1: the head way: "Earmuffs": except belongs to an inventory entry',
    ]);
  });

  it('required items: a worn entry in the wrong slot is reported', () => {
    expect(checkRequired(withRow(1, { ways: head('Earmuffs', 'Mirror shield') }))).toEqual(['row 1: the head way: "Mirror shield" is worn in the shield slot, not in head']);
    expect(checkRequired(withRow(17, { ways: [{ kind: 'shield', anyOf: [{ item: 'Tortugan shield' }] }] }))).toEqual([
      'row 17: the shield way: "Tortugan shield" is worn in the cape slot, not in shield',
    ]);
    expect(checkRequired(withRow(17, { ways: [{ kind: 'back', anyOf: [{ item: 'Tortugan shield' }] }] }))).toEqual(['row 17: "back" is no kind of way']);
  });

  it('required items: two rows that lock one slot for one category are reported', () => {
    expect(checkRequired(withMore(extra({ categories: ['Banshees'] })))).toEqual(['rows 1 and 31: both lock the head slot for the category "Banshees"']);
    // A row with two ways decides the shield.
    const mirror = [{ kind: 'shield', anyOf: [{ item: 'Mirror shield' }] }];
    expect(checkRequired(withMore(extra({ categories: ['blue dragons', 'Trolls'], ways: mirror }))).slice(1)).toEqual([
      'rows 28 and 31: both lock the shield slot for the category "Blue Dragons"',
    ]);
    // Other slots of one category, and one slot of two categories, meet nowhere.
    expect(checkRequired(withMore(extra({ categories: ['Banshees'], ways: mirror })))).toEqual([]);
    expect(checkRequired(withMore(extra(), extra({ id: 32, categories: ['Ogres'] })))).toEqual([]);

    // Rows limited to monsters that share none are for two fights.
    const shaman = extra({ categories: ['Lizardmen'], monsters: ['Lizardman shaman'], ways: head('Earmuffs') });
    expect(checkRequired(withMore(shaman))).toEqual(['rows 16 and 31: both lock the head slot for the category "Lizardmen"']);
    expect(checkRequired(withMore({ ...shaman, monsters: ['Lizardman brute'] }))).toEqual([]);
    expect(checkRequired(withMore({ ...shaman, monsters: null }))).toEqual(['rows 16 and 31: both lock the head slot for the category "Lizardmen"']);
    // The neck is no slot of the Shayzien set; and without the slots of the sets a set meets only a set.
    expect(checkRequired(withMore({ ...shaman, ways: [{ kind: 'neck', anyOf: [{ item: 'Witchwood icon' }] }] }))).toEqual([]);
    expect(checkRequired(withMore(shaman), { setSlots: null })).toEqual([]);
    expect(checkRequired(withMore({ ...shaman, ways: [{ kind: 'set', set: 'void' }] }), { setSlots: null })).toEqual([
      'rows 16 and 31: both lock a set for the category "Lizardmen"',
    ]);

    // One weapon row per category, and one row per boss task and slot.
    const flail = [{ kind: 'weapon', anyOf: [{ item: 'Ivandis flail' }] }];
    expect(checkRequired(withMore(extra({ categories: ['Kurask'], ways: flail })))).toEqual(['rows 18 and 31: both lock the weapon slot for the category "Kurask"']);
    const cape = [{ kind: 'cape', anyOf: [{ item: 'Tortugan shield' }] }];
    expect(checkRequired(withMore(extra({ bossTasks: ['The Shellbane Gryphon'], ways: cape })))).toEqual([
      'rows 17 and 31: both lock the cape slot for the boss task "The Shellbane Gryphon"',
    ]);
    // Rows that only ask for something to carry lock nothing: Cave Bugs has two.
    expect(checkRequired(withMore(extra({ categories: ['Rockslugs'], ways: inventory({ item: 'Rope' }) })))).toEqual([]);
  });

  it('required items: a category with a weapon row and a row that can lock the shield is reported', () => {
    // A locked shield leaves no hand for a two-handed weapon, and a weapon row may ask for one:
    // the Leaf-bladed spear of row 18 takes both hands.
    const mirror = [{ kind: 'shield', anyOf: [{ item: 'Mirror shield' }] }];
    const weapon = [{ kind: 'weapon', anyOf: [{ item: 'Ivandis flail' }] }];
    const twoWays = [{ kind: 'shield', anyOf: [{ item: 'Anti-dragon shield' }] }, { kind: 'inventory', anyOf: [{ cls: 'antifire' }] }];

    // The shipped table has none: rows 18 and 19 share no category with rows 7, 8, 15, 27 and 28.
    expect(checkRequired(slayerRequiredItems)).toEqual([]);
    // A shield row for Turoth, next to its weapon row.
    expect(checkRequired(withMore(extra({ categories: ['Turoth'], ways: mirror })))).toEqual([
      'rows 18 and 31: a weapon row and a row that can lock the shield for the category "Turoth"',
    ]);
    // A weapon row for Basilisks, next to its shield row; and next to the row with two ways,
    // which locks the shield as well.
    expect(checkRequired(withMore(extra({ categories: ['Basilisks'], ways: weapon })))).toEqual([
      'rows 7 and 31: a weapon row and a row that can lock the shield for the category "Basilisks"',
    ]);
    expect(checkRequired(withMore(extra({ categories: ['Blue Dragons'], ways: weapon })))).toEqual([
      'rows 28 and 31: a weapon row and a row that can lock the shield for the category "Blue Dragons"',
    ]);
    expect(checkRequired(withMore(extra({ categories: ['Kurask'], ways: twoWays, strength: 'recommended' })))).toEqual([
      'rows 18 and 31: a weapon row and a row that can lock the shield for the category "Kurask"',
    ]);
    // Through a boss task they share, too.
    const onBoss = (ways, id) => extra({ id, categories: [id === 31 ? 'Trolls' : 'Ogres'], bossTasks: ['The Grotesque Guardians'], ways });
    expect(checkRequired(withMore(onBoss(mirror, 31), onBoss(weapon, 32)))).toEqual([
      'rows 31 and 32: a weapon row and a row that can lock the shield for the boss task "The Grotesque Guardians"',
    ]);
    // Another slot leaves the weapon alone; and rows for two fights of one category never meet.
    expect(checkRequired(withMore(extra({ categories: ['Turoth'], ways: head('Earmuffs') })))).toEqual([]);
    const vyrewatch = { categories: ['Vampyres'], monsters: ['Venator'], ways: mirror };
    expect(checkRequired(withMore(extra(vyrewatch)))).toEqual([]);
    expect(checkRequired(withMore(extra({ ...vyrewatch, monsters: null })))).toEqual([
      'rows 19 and 31: a weapon row and a row that can lock the shield for the category "Vampyres"',
    ]);
  });

  it('required items: a strength, an autoKill key and a checked value outside the lists are reported', () => {
    expect(checkRequired(withRow(9, { strength: 'useful' }))).toEqual(['row 9: the strength must be required, strong or recommended']);
    expect(checkRequired(withRow(20, { autoKill: 'rockSlugs' }))).toEqual(['row 20: autoKill must be null or one of desertLizards, gargoyles, rockslugs, zygomites']);
    expect(checkRequired(withRow(20, { autoKill: undefined }))).toEqual(['row 20: autoKill must be null or one of desertLizards, gargoyles, rockslugs, zygomites']);
    expect(checkRequired(withRow(9, { checked: 'wiki' }))).toEqual(['row 9: checked must be slayerEquipment, lead or unverified']);
  });

  it('required items: a row with three ways, and two ways that are not a shield and an inventory way, are reported', () => {
    const [shield, potion] = rowOf(28).ways;
    const neck = { kind: 'neck', anyOf: [{ item: 'Witchwood icon' }] };

    expect(checkRequired(withRow(28, { ways: [shield, potion, neck] }))).toEqual(['row 28: ways must be a list of one or two ways']);
    for (const none of [[], undefined, [null], 'head']) expect(checkRequired(withRow(28, { ways: none })), String(none)).toEqual(['row 28: ways must be a list of one or two ways']);
    expect(checkRequired(withRow(28, { ways: [shield, neck] }))).toEqual(['row 28: two ways must be a shield way and then an inventory way']);
    expect(checkRequired(withRow(28, { ways: [neck, potion] }))).toEqual(['row 28: two ways must be a shield way and then an inventory way']);
    // The shields are named first, so they stand first.
    expect(checkRequired(withRow(28, { ways: [potion, shield] }))).toEqual(['row 28: two ways must be a shield way and then an inventory way']);
  });

  it('required items: a reminder beside an item, or in a row that is not required, is reported', () => {
    const light = { text: 'a light source', find: 'light source' };

    expect(checkRequired(withRow(29, { ways: inventory(light, { item: 'Rope' }) }))).toEqual(['row 29: a reminder stands alone: one way with one entry']);
    expect(checkRequired(withRow(28, { strength: 'required', checked: 'lead', ways: [rowOf(28).ways[0], ...inventory(light)] }))).toEqual([
      'row 28: a reminder stands alone: one way with one entry',
    ]);
    expect(checkRequired(withRow(29, { strength: 'strong' }))).toEqual(['row 29: a row with a reminder is required']);
    expect(checkRequired(withRow(10, { place: 'Mos Le\'Harmless Cave' }))).toEqual(['row 10: a row with a reminder is not limited to monsters or a place']);
    expect(checkRequired(withMore(extra({ categories: ['Lizards'], monsters: ['Desert Lizard'], strength: 'required', checked: 'lead', ways: inventory(light) })))).toEqual([
      'row 31: a row with a reminder is not limited to monsters or a place',
    ]);
    // It needs its words, and the words it is looked for by on the wiki.
    expect(checkRequired(withRow(29, { ways: inventory({ text: 'a light source' }) }))).toEqual(['row 29: the inventory way: a reminder needs a text and the words to find it by']);
  });

  it('required items: a required row that is unverified is reported', () => {
    expect(checkRequired(withRow(28, { strength: 'required' }))).toEqual(['row 28: a row that is unverified cannot be required; write it as strong']);
    expect(checkRequired(withRow(28, { strength: 'strong' }))).toEqual([]);
    expect(checkRequired(withRow(1, { checked: 'unverified' }))).toEqual(['row 1: a row that is unverified cannot be required; write it as strong']);
  });

  it('required items: Frost Dragons stand in the dragonfire row and not in the wyvern row', () => {
    expect(rowOf(28).categories).toContain('Frost Dragons');
    expect(rowOf(28).against).toBe('dragonfire');
    expect(rowOf(27).categories).toEqual(['Skeletal Wyverns', 'Fossil Island Wyverns']);
    // So an Anti-dragon shield counts for a frost dragon, and an Elemental shield does not.
    const shields = (id) => rowOf(id).ways[0].anyOf.map((entry) => entry.item);
    expect(shields(28)).toContain('Anti-dragon shield');
    expect(shields(28)).not.toContain('Elemental shield');
    expect(shields(27)).not.toContain('Anti-dragon shield');
    // In both rows it would have two rows for its shield.
    expect(checkRequired(withRow(27, { categories: [...rowOf(27).categories, 'Frost Dragons'] }))).toEqual([
      'rows 27 and 28: both lock the shield slot for the category "Frost Dragons"',
    ]);
  });

  it('a category, a monster page and a boss task are those of the data', () => {
    expect(checkRequired(withMore(extra({ categories: ['Ice Trolls'] })), { complete: true }).at(-1)).toBe('row 31: the monster data has no category "Ice Trolls"');
    // A slice may lack it; the spelling of one it has is checked either way.
    expect(checkRequired(withMore(extra({ categories: ['Ice Trolls'] })))).toEqual([]);
    expect(checkRequired(withMore(extra({ categories: ['trolls'] })))).toEqual(['row 31: the monster data spells the category "Trolls"']);
    expect(checkRequired(withMore(extra({ categories: ['Bosses'] })))).toEqual(['row 31: "Bosses" is no category a task leads to']);
    expect(checkRequired(withMore(extra({ categories: ['Trolls', 'Trolls'] })))).toEqual(['row 31: names the category "Trolls" twice']);
    expect(checkRequired(withMore(extra({ categories: [] })))).toEqual(['row 31: categories must be a list of Slayer categories']);

    // Vorkath is a monster of the fixture rows, and no troll.
    expect(checkRequired(withMore(extra({ monsters: ['Vorkath'] })))).toEqual(['row 31: no row of the page "Vorkath" carries a category of the row']);
    expect(checkRequired(withMore(extra({ monsters: ['Mountain troll'] })))).toEqual([]);
    expect(checkRequired(withMore(extra({ monsters: ['Hill troll'] })))).toEqual([]);
    expect(checkRequired(withMore(extra({ monsters: ['Hill troll'] })), { complete: true }).at(-1)).toBe('row 31: the monster data has no page "Hill troll"');
    expect(checkRequired(withMore(extra({ monsters: [] })))).toEqual(['row 31: monsters must be null or a list of monster pages']);

    expect(checkRequired(withRow(23, { bossTasks: ['Grotesque Guardians'] }))).toEqual(['row 23: "Grotesque Guardians" is no boss task of the boss table']);
    expect(checkRequired(withRow(23, { bossTasks: null }))).toEqual(['row 23: bossTasks must be a list of boss-task names']);
  });

  it('an exemption and the condition of an entry are requirements the account can be asked', () => {
    expect(checkRequired(withRow(13, { exempt: { t: 'diary', area: 'Kourend & Kebos', tier: 'master' } }))).toEqual([
      'row 13: exempt: a diary requirement names an area and the tier easy, medium, hard or elite',
    ]);
    expect(checkRequired(withRow(13, { exempt: 'the elite diary' }))).toEqual(['row 13: exempt: a requirement is an object']);
    expect(checkRequired(withRow(13, { exempt: undefined }))).toEqual(['row 13: exempt: a requirement is an object']);

    const goggles = (when) => withRow(6, { ways: [{ kind: 'head', anyOf: [{ item: 'Slayer helmet', when }, { item: 'Reinforced goggles' }] }] });
    expect(checkRequired(goggles({ t: 'quest', quest: 'A Porcine of Interest' }))).toEqual([
      'row 6: the head way: "Slayer helmet": when: a quest requirement names its quest, started, partial or completed',
    ]);
    // A quest the wiki does not list could never be finished.
    const unlisted = { t: 'quest', quest: 'A Bovine of Interest', state: 'completed' };
    expect(checkRequired(goggles(unlisted))).toEqual(['row 6: the head way: "Slayer helmet": when: the quest "A Bovine of Interest" is not in the quest list']);
    expect(checkRequired(goggles(unlisted), { questNames: null })).toEqual([]);
    expect(checkRequired(withRow(13, { exempt: { t: 'any', of: [unlisted, { t: 'diary', area: 'Kourend & Kebos', tier: 'elite' }] } }))).toEqual([
      'row 13: exempt: the quest "A Bovine of Interest" is not in the quest list',
    ]);
  });

  it('a weapon way lists its weapons for every class, or by class', () => {
    const weapon = (way) => withRow(19, { ways: [{ kind: 'weapon', ...way }] });
    const flail = [{ item: 'Ivandis flail' }];

    expect(checkRequired(weapon({}))).toEqual(['row 19: the weapon way: needs exactly one of anyOf and byClass']);
    expect(checkRequired(weapon({ anyOf: flail, byClass: { melee: flail } }))).toEqual(['row 19: the weapon way: needs exactly one of anyOf and byClass']);
    expect(checkRequired(weapon({ byClass: {} }))).toEqual(['row 19: the weapon way: byClass takes weapons for melee, magic and ranged']);
    expect(checkRequired(weapon({ byClass: { melee: flail, mixed: flail } }))).toEqual(['row 19: the weapon way: byClass takes weapons for melee, magic and ranged']);
    expect(checkRequired(weapon({ byClass: { melee: [] } }))).toEqual(['row 19: the weapon way: needs a list of entries']);
    expect(checkRequired(weapon({ byClass: { melee: flail } }))).toEqual([]);

    const ammo = [{ item: 'Broad arrows' }];
    expect(checkRequired(weapon({ byClass: { ranged: { ammo } } }))).toEqual(['row 19: the weapon way: ranged needs the categories of its weapons']);
    expect(checkRequired(weapon({ byClass: { ranged: { categories: ['Bow', 'Longbow'], ammo } } }))).toEqual([
      'row 19: the weapon way: no weapon of the equipment data has the category "Longbow"',
    ]);
    expect(checkRequired(weapon({ byClass: { ranged: { categories: ['Bow'] } } }))).toEqual(['row 19: the weapon way: needs a list of entries']);
    expect(checkRequired(weapon({ byClass: { ranged: 'bows' } }))).toEqual([
      'row 19: the weapon way: ranged needs the categories of its weapons',
      'row 19: the weapon way: needs a list of entries',
    ]);
  });

  it('wants an id of its own, a source and every field on each row', () => {
    expect(checkRequired(withMore(extra({ id: 30 })))).toEqual(['row 30: the id is used twice']);
    for (const id of [0, 1.5, '31', null]) expect(checkRequired(withMore(extra({ id }))), String(id)).toEqual(['row at position 31: the id must be a whole number above 0']);
    expect(checkRequired(withRow(9, { source: 'https://example.com/w/Cave_horror' }))).toEqual(['row 9: the source is not a page of oldschool.runescape.wiki']);
    // An empty text names nothing in a sentence.
    expect(checkRequired(withRow(13, { against: '' }))).toEqual(['row 13: against must be null or the words a sentence names it by']);
    expect(checkRequired(withRow(13, { against: undefined }))).toEqual(['row 13: against must be null or the words a sentence names it by']);
    expect(checkRequired(withRow(14, { place: '' }))).toEqual(['row 14: place must be null or the name of a place']);
    expect(checkRequired(withMore(null, 7))).toEqual(['row at position 31: is not an object', 'row at position 32: is not an object']);
  });

  it('reports a table that is none by its date and its missing list', () => {
    for (const none of [null, [], 'table']) expect(checkRequired(none)).toEqual(['the table is not an object']);
    expect(checkRequired({})).toEqual(['generatedAt is not a date (YYYY-MM-DD)', 'rows must be a list']);
    expect(checkRequired({ ...slayerRequiredItems, generatedAt: 'today' })).toEqual(['generatedAt is not a date (YYYY-MM-DD)']);
    // Called with nothing but the item data, it still reads the table.
    expect(validateSlayerRequired(slayerRequiredItems, { index: index(), equipment: equipment(), classIndex: classIndex(), setIds: ['shayzien5'], bossTaskNames: bossTaskNames() })).toEqual([]);
  });

  it('every row has a source on oldschool.runescape.wiki, and the dragonfire row names the pages it was read on', () => {
    for (const entry of slayerRequiredItems.rows) {
      for (const source of [entry.source].flat()) {
        expect(source, `row ${entry.id}`).toMatch(/^https:\/\/oldschool\.runescape\.wiki\/w\/[^\s?]+$/);
        expect(new URL(source).hostname).toBe('oldschool.runescape.wiki');
      }
      // A row checked on the page Slayer equipment names that page first.
      if (entry.checked === 'slayerEquipment') expect([entry.source].flat()[0], `row ${entry.id}`).toBe(`${WIKI}Slayer_equipment`);
      else expect([entry.source].flat(), `row ${entry.id}`).not.toContain(`${WIKI}Slayer_equipment`);
    }
    // No lead of one of these dragons is saved: four task pages and three strategy pages.
    expect(rowOf(28).source).toEqual([
      `${WIKI}Slayer_task/Black_dragons`,
      `${WIKI}Slayer_task/Blue_dragons`,
      `${WIKI}Slayer_task/Red_dragons`,
      `${WIKI}Slayer_task/Metal_dragons`,
      `${WIKI}Green_dragon/Strategies`,
      `${WIKI}Lava_dragon/Strategies`,
      `${WIKI}Frost_dragon/Strategies`,
    ]);
  });
});

describe('combat classes', () => {
  // Ships stripped of its quotes; reconstructed from the evidence sidecar for the shape and quote checks.
  const slayerCombatClasses = fullTable('slayerCombatClasses');
  const classRow = (change = {}) => ({
    category: 'Aviansie',
    classes: ['ranged', 'magic'],
    except: null,
    page: 'Slayer task/Aviansie',
    quote: 'They can only be harmed with ranged and magic.',
    source: `${WIKI}Slayer_task/Aviansie`,
    ...change,
  });
  const withRows = (...rows) => ({ generatedAt: '2026-10-14', rows });
  const checkClasses = (table, more = {}) => validateSlayerCombatClasses(table, { categories: categories(), complete: true, ...more });

  it('combat classes: two categories, each with the classes its task page says harm the monsters', () => {
    // Slayer task/Aviansie: "Their flying height means that they can only be harmed with ranged
    // and magic, although salamanders and halberds are an exception as a direct target."
    // Slayer task/Cave krakens: "The Noxious Halberd can reach them, however it will deal no
    // damage." They take reduced damage from ranged attacks, which is damage.
    expect(slayerCombatClasses.rows.map(({ category, classes, except, page }) => [category, classes, except, page])).toEqual([
      ['Aviansie', ['ranged', 'magic'], 'a halberd or a salamander', 'Slayer task/Aviansie'],
      ['Cave Kraken', ['ranged', 'magic'], null, 'Slayer task/Cave krakens'],
    ]);
    expect(checkClasses(slayerCombatClasses)).toEqual([]);
    expect(validateSlayerCombatClasses(slayerCombatClasses, { categories: null })).toEqual([]);
    expect(slayerCombatClasses.generatedAt).toMatch(/^\d{4}-\d\d-\d\d$/);
  });

  it('combat classes: a row that names what no category is, or no class, is reported', () => {
    expect(checkClasses(withRows(classRow()))).toEqual([]);
    expect(checkClasses(withRows(classRow({ category: 'Aviansies' })))).toEqual(['row 1: the monster data has no category "Aviansies"']);
    expect(checkClasses(withRows(classRow({ category: 'Aviansies' })), { complete: false })).toEqual([]);
    expect(checkClasses(withRows(classRow({ category: 'aviansie' })))).toEqual(['row 1: the monster data spells the category "Aviansie"']);
    expect(checkClasses(withRows(classRow({ category: 'Bosses' })))).toEqual(['row 1: "Bosses" is no category a task leads to']);
    expect(checkClasses(withRows(classRow({ category: '' })))).toEqual(['row at position 1: needs a category']);
    expect(checkClasses(withRows(classRow(), classRow()))).toEqual(['row 2: the category "Aviansie" stands twice']);
    // Classes: some of the three, each once, and not all of them: a row that names all three says nothing.
    for (const classes of [[], ['melee', 'ranged', 'magic'], ['ranged', 'ranged'], ['range'], 'magic']) {
      expect(checkClasses(withRows(classRow({ classes }))), JSON.stringify(classes)).toEqual(['row 1: classes must be one or two of melee, ranged and magic, each once']);
    }
    expect(checkClasses(withRows(classRow({ except: '' })))).toEqual(['row 1: except must be words or null']);
    expect(checkClasses(withRows(classRow({ page: 'Aviansie' })))).toEqual(['row 1: the page must be a page under "Slayer task/"']);
    expect(checkClasses(withRows(classRow({ quote: ' ' })))).toEqual(['row 1: the quote must be a sentence of the page']);
    expect(checkClasses(withRows(classRow({ source: 'https://example.com/' })))).toEqual(['row 1: the source is not a page of oldschool.runescape.wiki']);
    expect(checkClasses({ rows: [] })).toEqual(['generatedAt is not a date (YYYY-MM-DD)']);
    expect(checkClasses({ generatedAt: '2026-10-14' })).toEqual(['rows must be a list']);
    expect(checkClasses(null)).toEqual(['the table is not an object']);
  });
});
