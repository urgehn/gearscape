// scripts/data/validate-slayer.mjs: the curated Slayer tables against the wiki data, the tiers
// the Slayer catalogue works out from it, and where each row of the required-items table can be
// read on the wiki. The script runs over the whole saved data; here its functions run over the
// Slayer fixtures, which hold the 118 categories, the 85 task pages and both lists of task names
// whole, the page "Slayer equipment", the leads of fourteen monster pages, and the monster rows
// and gear pages of some categories.
import { describe, expect, it } from 'vitest';
import {
  checkedOn,
  combatClassProblems,
  nameReport,
  readSlayerTables,
  requiredData,
  requiredProblems,
  requiredReport,
  savedCatalogue,
  slayerEquipmentRows,
  slayerProblems,
  tierReport,
} from '../../scripts/data/validate-slayer.mjs';
import { tables } from '../../src/shared/data/index.js';
import { fullTable } from '../shared/data/fullTables.js';
import { createSlayerCatalogue } from '../../src/shared/slayer/catalogue.js';
import {
  GOLDEN,
  SLAYER_GOLDEN,
  activityEnv,
  calcMonsters,
  categories,
  classIndex,
  equipment,
  index,
  leadPages,
  monsterRows,
  pageAs,
  questNames,
  rawBucketRows,
  rawMonsterRows,
  rawPage,
  slayerBucketRows,
  slayerCatalogue,
  slayerCatalogueInput,
  slayerCategories,
  slayerEquipmentPage,
  slayerPages,
  slayerRawPage,
  taskList,
  taskNames,
  taskPages,
} from '../shared/setup/data.js';

const data = (more = {}) => ({ categories: categories(), taskPageTitles: taskList(), taskNames: taskNames(), ...more });

describe('validate-slayer', () => {
  it('reads the tables from their files, as the app holds them', () => {
    const read = readSlayerTables();

    expect(Object.keys(read)).toEqual(['slayerTaskAliases', 'bossKeys', 'slayerRequiredItems', 'slayerCombatClasses']);
    // readSlayerTables puts the quotes back from the evidence sidecar; the bundle ships them stripped.
    expect(read.slayerCombatClasses).toEqual(fullTable('slayerCombatClasses'));
    expect(read.slayerTaskAliases).toEqual(tables.slayerTaskAliases);
    expect(read.bossKeys).toEqual(tables.bossKeys);
    expect(read.slayerRequiredItems).toEqual(tables.slayerRequiredItems);
  });

  it('validate-slayer: every task name of the two saved lists resolves', () => {
    const read = readSlayerTables();

    expect(slayerProblems(read, data())).toEqual([]);
    const { lines, counts } = nameReport(read, data());
    // What amendment 11.2 counted; the script stops being right the day one of these moves.
    expect(counts).toEqual([
      '152 RuneLite names: 36 boss tasks, 111 categories, 5 aliases',
      '131 exporter names: 3 boss tasks, 1 Boss, 112 categories, 15 aliases',
    ]);
    // One line per name that needs a row: the five spellings both lists have, then the ten
    // sub-task names of the exporter's list, each in the order it is first met.
    expect(lines).toEqual([
      'Aquanites → Aquanite   (spelling; RuneLite, exporter)',
      'Aviansies → Aviansie   (spelling; RuneLite, exporter)',
      'Custodian Stalkers → Custodian Stalker   (spelling; RuneLite, exporter)',
      'Fleshcrawlers → Flesh Crawlers   (spelling; RuneLite, exporter)',
      'Kalphites → Kalphite   (spelling; RuneLite, exporter)',
      'Bronze Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Iron Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Steel Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Mithril Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Adamant Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Rune Dragons → Metal Dragons   (monsterCategory; exporter)',
      'Temple Spiders → Spiders   (monsterCategory; exporter)',
      'Sulphur Lizards → Lizards   (monsterCategory; exporter)',
      'Brutal Black Dragons → Black Dragons   (monsterCategory; exporter)',
      'Sand Crabs → Crabs   (monsterCategory; exporter)',
    ]);
  });

  it('names a task name that resolves to nothing, in the report and among the problems', () => {
    const read = readSlayerTables();
    const names = { runelite: ['Vorkath', 'Blue dragons', 'Kalphites', 'Frost wyrms'], exporter: ['Boss', 'Frost wyrms', 'Sand Crabs'] };
    const { lines, counts } = nameReport(read, data({ taskNames: names }));

    expect(counts).toEqual([
      '4 RuneLite names: 1 boss tasks, 1 categories, 1 aliases, 1 unknown',
      '3 exporter names: 0 boss tasks, 1 Boss, 0 categories, 1 aliases, 1 unknown',
    ]);
    expect(lines).toEqual([
      'Kalphites → Kalphite   (spelling; RuneLite)',
      'Frost wyrms → nothing: it needs a row   (RuneLite, exporter)',
      'Sand Crabs → Crabs   (monsterCategory; exporter)',
    ]);
    expect(slayerProblems(read, data({ taskNames: names }))).toEqual([
      'slayer-task-aliases.json: the task name "Frost wyrms" is no boss task and no category, and has no row',
    ]);
  });

  it('reports a row the data does not back, with the file it is in', () => {
    const read = readSlayerTables();
    const doctored = {
      ...read,
      slayerTaskAliases: {
        ...read.slayerTaskAliases,
        categories: read.slayerTaskAliases.categories.map((row) => (row.task === 'sand crabs' ? { ...row, category: 'Sand Crabs' } : row)),
      },
    };

    expect(slayerProblems(doctored, data())).toEqual(['slayer-task-aliases.json: task "sand crabs": the monster data has no category "Sand Crabs"']);
    // Over a slice of the data a category it lacks is no problem.
    expect(slayerProblems(doctored, data(), { complete: false })).toEqual([]);
  });

  it('holds the table of combat classes against the data and its quotes against the task pages', () => {
    const read = readSlayerTables();
    const doctored = { ...read, slayerCombatClasses: { ...read.slayerCombatClasses, rows: [{ ...read.slayerCombatClasses.rows[0], classes: ['melee', 'ranged', 'magic'] }] } };
    expect(slayerProblems(doctored, data())).toEqual(['slayer-combat-classes.json: row 1: classes must be one or two of melee, ranged and magic, each once']);

    // Made-up pages that say what the rows quote, in the wiki's markup and with other spaces.
    const pages = new Map([
      [
        'Slayer task/Aviansie',
        '{{Infobox Slayer|name=Aviansie}}\nTheir flying height means that they can only be harmed with [[ranged]] and [[magic]], although\n'
          + '[[salamander]]s and [[halberd]]s are an exception as a direct target.',
      ],
      ['Slayer task/Cave krakens', 'The [[Noxious Halberd]] can reach them, however it will   deal no damage.'],
    ]);
    expect(combatClassProblems(read.slayerCombatClasses, pages)).toEqual([]);
    const other = new Map([...pages, ['Slayer task/Cave krakens', 'They are fought with Magic.']]);
    expect(combatClassProblems(read.slayerCombatClasses, other)).toEqual(['slayer-combat-classes.json: row 2: the page "Slayer task/Cave krakens" does not hold the quote']);
    const missing = new Map([...pages].filter(([title]) => title !== 'Slayer task/Aviansie'));
    expect(combatClassProblems(read.slayerCombatClasses, missing)).toEqual(['slayer-combat-classes.json: row 1: the page "Slayer task/Aviansie" is not saved']);
  });
});

describe('validate-slayer: the tiers', () => {
  // The curated tables the catalogue is built with, as the app holds them.
  const curated = () => ({ ...tables, ...readSlayerTables() });
  // The fixtures in the shape loadSaved() hands the saved data over in: the seventeen gear pages
  // with their bucket rows, the monster rows as the bucket was saved (without the field
  // `attribute`), the calculator's monsters, the list of the task pages and the eight of them
  // that are no gear page.
  const fixtureSaved = (more = {}) => ({
    pages: new Map([...GOLDEN.map((title) => [title, rawPage(title)]), ...SLAYER_GOLDEN.map((title) => [title, slayerRawPage(title)])]),
    bucketRows: [...rawBucketRows(), ...slayerBucketRows()],
    monsterRows: rawMonsterRows().map(({ attribute, ...row }) => row),
    monsterRowsWithAttributes: null,
    dpsMonsters: calcMonsters(),
    taskTitles: taskList(),
    taskPages: new Map(taskPages().map((page) => [page.title, page])),
    ...more,
  });
  const itemData = () => ({ equipment: equipment(), index: index() });
  // What a line says of its entry besides the tier and the choices: the category, and the
  // attribute where there is one.
  const named = (line) => line.replace(/^T\d {2}/, '').replace(/ {2}→.*$/, '');

  it('prints the tier of every entry, with the attribute its monsters share and the choices it offers', () => {
    const { lines, totals, problems } = tierReport(slayerCatalogue(), 'calculator');

    // One line per entry, in the order of the data.
    expect(lines).toHaveLength(117);
    expect(lines.map((line) => named(line).replace(/ \[\w+\]$/, ''))).toEqual(slayerCatalogue().categories);
    expect(lines.filter((line) => line.startsWith('T1'))).toEqual(['T1  Kurask', 'T1  Trolls']);
    expect(lines).toContain('T3  Banshees');
    // The nine categories a boss or a monster of the fixtures has a gear page for. Vorkath's
    // rows carry "Blue Dragons" and "Zombies"; the three kings are one choice; the Abyssal Sire,
    // whose page is the thirteenth golden page, is the boss of Abyssal Demons.
    expect(lines.filter((line) => line.startsWith('T2'))).toEqual([
      'T2  Abyssal Demons [demon]  →  Abyssal Sire (boss): wiki setup',
      'T2  Basilisks  →  Basilisk Knight: wiki setup',
      'T2  Blue Dragons [dragon]  →  Vorkath (boss): wiki setup',
      'T2  Dagannoth  →  Dagannoth Kings (boss): wiki setup',
      'T2  Gargoyles  →  Grotesque Guardians (boss): wiki setup',
      "T2  Greater Demons [demon]  →  K'ril Tsutsaroth (boss): wiki setup",
      'T2  Hydras  →  Alchemical Hydra (boss): wiki setup',
      'T2  TzHaar  →  TzKal-Zuk (boss): wiki setup',
      'T2  Zombies [undead]  →  Vorkath (boss): wiki setup',
    ]);
    // The entries whose rows, as far as the fixtures hold them, are all known to carry one of
    // the five attributes: three of demons (Abyssal demon and Abyssal Sire; Skotizo; the nine
    // pages of Greater Demons), six of dragons (Black Dragons, whose one fixture row is the King
    // Black Dragon of the Wilderness fixtures; Blue, Frost, Lava and Metal Dragons, Skeletal
    // Wyverns), one of kalphites and four of undead (the twelve revenants, which are Ghosts too,
    // Vet'ion's and Calvar'ion's two rows each as Skeletons, and Vorkath's two rows as Zombies).
    // Kalphite is one since a Kalphite Queen (Echo), which the calculator does not list, is no
    // monster of a task. Bears, whose one fixture row is Callisto, share none: the calculator
    // lists Callisto without an attribute.
    expect(lines.map(named).filter((name) => name.endsWith(']'))).toEqual([
      'Abyssal Demons [demon]', 'Black Demons [demon]', 'Black Dragons [dragon]', 'Blue Dragons [dragon]', 'Frost Dragons [dragon]', 'Ghosts [undead]',
      'Greater Demons [demon]', 'Kalphite [kalphite]', 'Lava Dragons [dragon]', 'Metal Dragons [dragon]', 'Revenants [undead]', 'Skeletal Wyverns [dragon]',
      'Skeletons [undead]', 'Zombies [undead]',
    ]);
    // 2 + 9 + 106 = 117.
    expect(totals).toEqual([
      'entries 117: T1 2, T2 9, T3 106',
      "the wiki's own table is a choice (Q3): none",
      'with a special: 9',
      'with a shared attribute: 14 (calculator)',
    ]);
    expect(problems).toEqual([]);
  });

  it("names the categories whose choice is the wiki's own table for the task, and marks that choice", () => {
    const own = ['Frost dragon/Strategies', 'Metal dragons/Strategies'];
    const pages = (title) => (own.includes(title) ? pageAs(title, slayerPages('Basilisk Knight/Strategies')) : slayerPages(title));
    const catalogue = createSlayerCatalogue({ ...slayerCatalogueInput(), gearTitles: [...slayerCatalogueInput().gearTitles, ...own], pages });
    const { lines, totals } = tierReport(catalogue, 'bucket');

    expect(lines).toContain("T2  Frost Dragons [dragon]  →  Frost dragon: wiki setup (the task's own table)");
    expect(lines).toContain("T2  Metal Dragons [dragon]  →  Metal dragons: wiki setup (the task's own table)");
    // The nine of the test above and these two: 2 + 11 + 104 = 117.
    expect(totals).toEqual([
      'entries 117: T1 2, T2 11, T3 104',
      "the wiki's own table is a choice (Q3): Frost Dragons, Metal Dragons",
      'with a special: 11',
      'with a shared attribute: 14 (bucket)',
    ]);
  });

  it('an entry without an activity, and a problem of the catalogue, are problems', () => {
    const noGeneral = createSlayerCatalogue({
      ...slayerCatalogueInput(),
      categories: ['Trolls', 'Banshees', 'Unknown'],
      pages: (title) => (title === 'Slayer training' ? null : slayerPages(title)),
    });

    expect(tierReport(noGeneral, 'calculator').problems).toEqual([
      'slayer catalogue: the category "Unknown" has the activity id of an unknown task',
      'slayer catalogue: the category "Banshees" has no activity',
      'slayer catalogue: the category "Unknown" has no activity',
    ]);
    expect(tierReport(noGeneral, 'calculator').totals[0]).toBe('entries 3: T1 1, T2 0, T3 2');
  });

  it('builds the catalogue from saved data as the app builds it from its datasets', () => {
    const { catalogue, attributes } = savedCatalogue(fixtureSaved(), curated(), itemData());
    // The categories are those of the rows it was handed: the 35 the fixture rows carry (32, and
    // Bears, Black Dragons and Skeletons since the rows of the six Wilderness bosses), and not the
    // 118 of the whole monster data that the catalogue of the tests is given.
    // As the app builds it, the monster pages the list of travel pages names as gone are no monster
    // of a task (the Bloodthirsty monsters of Leagues IV among the fixture rows).
    const expected = createSlayerCatalogue({ ...slayerCatalogueInput(), categories: slayerCategories(), env: activityEnv(), gonePages: tables.travelPages.goneMonsterPages });

    // The bucket was saved without attributes: they come from the calculator.
    expect(attributes).toBe('calculator');
    expect(catalogue.categories).toEqual(slayerCategories().filter((category) => category !== 'Bosses'));
    expect(tierReport(catalogue, attributes)).toEqual(tierReport(expected, 'calculator'));
    // 35 categories without "Bosses"; the two T1 and the nine T2 entries all have fixture rows.
    expect(tierReport(catalogue, attributes).totals).toEqual([
      'entries 34: T1 2, T2 9, T3 23',
      "the wiki's own table is a choice (Q3): none",
      'with a special: 9',
      // 18: without the monsters the wiki marks as gone (Bloodthirsty rows whose attributes are not
      // known), Banshees share undead, Hydras dragon, Kurask and Turoth leafy; and the 14 of the
      // test above, Black Dragons and Skeletons among them.
      'with a shared attribute: 18 (calculator)',
    ]);
    // Entry by entry what a catalogue over the fixture values themselves holds, but for the
    // time a page was checked at: saved data has none.
    const undated = (entry) => ({ ...entry, activity: { ...entry.activity, wikiPages: entry.activity.wikiPages.map((page) => ({ ...page, fetchedAt: null })) } });
    for (const category of ['Trolls', 'Kurask', 'Blue Dragons', 'Cave Horrors', 'Dagannoth', 'Kalphite']) {
      expect(catalogue.entry(category), category).toEqual(undated(expected.entry(category)));
    }
    expect(catalogue.unknown().activity.variants).toHaveLength(5);
  });

  it('reads the attributes from the bucket once it was saved with them, and says where they came from', () => {
    // The fixture rows carry the field as the cutter wrote it: a bucket answer with attributes.
    const fromBucket = savedCatalogue(fixtureSaved({ monsterRowsWithAttributes: rawMonsterRows() }), curated(), itemData());
    expect(fromBucket.attributes).toBe('bucket');
    // A row without the field is then a monster without attributes, not an unknown one; the
    // Bloodthirsty kurask, gone, is no monster of the task.
    expect(fromBucket.catalogue.entry('Kurask').monsters.map((row) => row.attributes)).toEqual([['leafy'], ['leafy'], ['leafy']]);
    expect(fromBucket.catalogue.entry('Kurask').monsters.map((row) => row.page)).not.toContain('Bloodthirsty kurask');
    // "Not known" has become "none": either way such a row shares nothing with the others.
    expect(tierReport(fromBucket.catalogue, fromBucket.attributes).totals.at(-1)).toBe('with a shared attribute: 18 (bucket)');

    // Neither source: nothing is known, and no entry is said to share an attribute.
    const neither = savedCatalogue(fixtureSaved({ dpsMonsters: null }), curated(), itemData());
    expect(neither.attributes).toBe('not known');
    expect(tierReport(neither.catalogue, neither.attributes).totals.at(-1)).toBe('with a shared attribute: 0 (not known)');
  });
});

describe('validate-slayer: the required items', () => {
  const PAGE = 'Slayer equipment';
  // The curated tables the check reads, as the app holds them.
  const curated = () => ({ ...tables, ...readSlayerTables() });
  const rowOf = (id) => tables.slayerRequiredItems.rows.find((row) => row.id === id);
  // The tables with other rows in the table of required items.
  const withRows = (...rows) => ({ ...curated(), slayerRequiredItems: { ...tables.slayerRequiredItems, rows } });

  const leads = () => new Map(leadPages().map((page) => [page.title, page.content]));
  // The gate sets of the sets table, the sets a row of required items can ask for.
  const gateSets = () => Object.fromEntries(Object.entries(tables.equipmentSets.sets).filter(([, set]) => set.kind === 'gate'));
  // What a row is looked for in: the table of the page, the leads, the monster rows, the sets.
  const sources = (more = {}) => ({
    tableRows: slayerEquipmentRows(slayerEquipmentPage().content),
    leads: leads(),
    monsterRows: monsterRows(),
    sets: gateSets(),
    ...more,
  });
  // The same as the report takes it: the page itself instead of its rows.
  const data = (more = {}) => ({ equipmentPage: slayerEquipmentPage().content, leads: leads(), monsterRows: monsterRows(), ...more });
  // The fixture rows hold no monster of the Smoke Devils; this is the page of the one the lead is about.
  const withSmokeDevil = () => [...monsterRows(), { page: 'Smoke devil', categories: ['Smoke Devils'] }];
  const tableRow = (item) => sources().tableRows.find((row) => row.items.includes(item));
  const onTable = (item, link) => ({ checked: 'slayerEquipment', page: PAGE, item, link });
  const NOWHERE = { checked: 'unverified', page: null, item: null };

  // The fixtures in the shape loadSaved() hands the saved data over in, as far as the check of
  // the required items reads it.
  const saved = (more = {}) => ({
    monsterRows: rawMonsterRows(),
    sourcePages: new Map([[PAGE, slayerEquipmentPage()]]),
    leadPages: new Map(leadPages().map((page) => [page.title, page])),
    leadRedirects: [],
    ...more,
  });
  const items = () => ({ equipment: equipment(), index: index(), questNames: questNames() });

  it('validate-slayer: the Earmuffs row is checked on Slayer equipment, which links Banshee', () => {
    const rows = slayerEquipmentRows(slayerEquipmentPage().content);

    // The page has one table, of 41 rows.
    expect(rows).toHaveLength(41);
    expect(tableRow('Earmuffs')).toEqual({ items: ['Earmuffs'], pics: [], links: ['Banshee'] });
    // The row of the helmets links what they are made of, and no monster.
    expect(rows.find((row) => row.items.includes('Slayer helmet (i)'))).toEqual({
      items: ['Slayer helmet', 'Slayer helmet (i)'],
      pics: [],
      links: ['spiny helmet', 'facemask', 'earmuffs', 'nosepeg', 'black mask', 'enchanted gem', 'Crafting', 'reinforced goggles', 'A Porcine of Interest', 'rune full helm'],
    });
    expect(checkedOn(rowOf(1), sources())).toEqual(onTable('Earmuffs', 'Banshee'));
    // Row by row, a link of the last cell alone counts: the Mirror shield is for two monsters.
    expect(tableRow('Mirror shield').links).toEqual(['Basilisk', 'Cockatrice']);
    expect(checkedOn(rowOf(7), sources())).toEqual(onTable('Mirror shield', 'Basilisk'));
    expect(checkedOn(rowOf(8), sources())).toEqual(onTable('Mirror shield', 'Cockatrice'));
    expect(checkedOn(rowOf(18), sources())).toEqual(onTable('Leaf-bladed spear', 'Turoth'));
  });

  it('validate-slayer: "Rock slug" in the table is the monster Rockslug, "Mutated Zygomite" the category Mutated Zygomites', () => {
    expect(tableRow('Bag of salt').links).toEqual(['Rock slug']);
    expect(checkedOn(rowOf(20), sources())).toEqual(onTable('Bag of salt', 'Rock slug'));
    // By the monster alone, for a row that is limited to it; and by the category alone, without
    // a monster row.
    expect(checkedOn({ ...rowOf(20), monsters: ['Rockslug'] }, sources())).toEqual(onTable('Bag of salt', 'Rock slug'));
    expect(checkedOn(rowOf(20), sources({ monsterRows: [] }))).toEqual(onTable('Bag of salt', 'Rock slug'));
    expect(checkedOn({ ...rowOf(20), monsters: ['Giant rockslug'] }, sources())).toEqual(NOWHERE);

    // The monsters of the category are the pages Zygomite and Ancient Zygomite, which the
    // fixture rows do not hold: the link is the category in the singular.
    expect(tableRow('Fungicide spray').links).toEqual(['Mutated Zygomite']);
    expect(checkedOn(rowOf(22), sources())).toEqual(onTable('Fungicide spray', 'Mutated Zygomite'));
    expect(checkedOn(rowOf(21), sources())).toEqual(onTable('Ice cooler', 'Desert lizard'));
    // A final "s" is all that is bridged.
    expect(checkedOn({ ...rowOf(22), categories: ['Zygomites'] }, sources())).toEqual(NOWHERE);
  });

  it('validate-slayer: the Bug lantern is found under the name of its lit version, the Shayzien set by the picture of its table row', () => {
    expect(tableRow('Lit bug lantern')).toEqual({ items: ['Lit bug lantern'], pics: [], links: ['Harpie Bug Swarm', 'Firemaking'] });
    expect(checkedOn(rowOf(15), sources())).toEqual(onTable('Lit bug lantern', 'Harpie Bug Swarm'));
    // An unlit lantern is another row's item.
    const unlit = { ...rowOf(15), ways: [{ kind: 'shield', anyOf: [{ item: 'Bug lantern', version: 'Unlit' }] }] };
    expect(checkedOn(unlit, sources())).toEqual(NOWHERE);

    // The table names the armour as a whole and shows one piece of it.
    expect(tableRow('Shayzien armour')).toEqual({ items: ['Shayzien armour'], pics: ['Shayzien body (5)'], links: ['lizardman shaman', 'Defence', 'steel armour', 'black armour'] });
    expect(checkedOn(rowOf(16), sources())).toEqual(onTable('Shayzien armour', 'lizardman shaman'));
    expect(checkedOn({ ...rowOf(16), ways: [{ kind: 'set', set: 'dharok' }] }, sources())).toEqual(NOWHERE);
  });

  it('validateSlayer: the set ids and slots of the required items come from the sets table', () => {
    // Row 16 asks for the tier-5 Shayzien set, a gate set of equipment-sets.json; the condition
    // table holds no sets any more.
    expect(rowOf(16).ways).toEqual([{ kind: 'set', set: 'shayzien5' }]);
    expect(Object.hasOwn(tables.itemConditions, 'sets')).toBe(false);
    const problemsOf = (tablesOf) => requiredProblems(tablesOf, requiredData(saved(), tablesOf, items()), { complete: false });
    expect(problemsOf(curated())).toEqual([]);
    // A bonus set is no set a row can ask for, and without the sets table none is known.
    expect(problemsOf(withRows({ ...rowOf(16), ways: [{ kind: 'set', set: 'karil' }] }))).toContain('slayer-required-items.json: row 16: the sets table has no gate set "karil"');
    const { equipmentSets, ...withoutSets } = curated();
    expect(equipmentSets).toBe(tables.equipmentSets);
    expect(problemsOf(withoutSets)).toContain('slayer-required-items.json: row 16: the sets table has no gate set "shayzien5"');

    // The pieces a row is looked for by are those of the sets table: the Shayzien body (5) the
    // table of Slayer equipment pictures in the row of the armour.
    expect(requiredReport(withRows(rowOf(16)), data()).lines).toEqual(['row 16: Slayer equipment: the row of Shayzien armour links lizardman shaman']);
    expect(requiredReport({ ...withoutSets, slayerRequiredItems: { ...tables.slayerRequiredItems, rows: [rowOf(16)] } }, data()).lines).toEqual([
      'row 16: neither the page Slayer equipment nor a saved lead',
    ]);
  });

  it('validate-slayer: the Tortugan shield row links the Dire gryphon and the Shellbane gryphon, the two monsters of its row', () => {
    expect(tableRow('Tortugan shield')).toEqual({ items: ['Tortugan shield'], pics: [], links: ['Dire gryphon', 'Shellbane gryphon'] });
    expect(rowOf(17).monsters).toEqual(['Dire gryphon', 'Shellbane gryphon']);
    expect(checkedOn(rowOf(17), sources())).toEqual(onTable('Tortugan shield', 'Dire gryphon'));
    expect(checkedOn({ ...rowOf(17), monsters: ['Shellbane gryphon'] }, sources())).toEqual(onTable('Tortugan shield', 'Shellbane gryphon'));
    // The table does not link the gryphon a normal task is about.
    expect(checkedOn({ ...rowOf(17), monsters: ['Gryphon'] }, sources())).toEqual(NOWHERE);
    expect(checkedOn({ ...rowOf(17), monsters: null }, sources())).toEqual(onTable('Tortugan shield', 'Dire gryphon'));
  });

  it('validate-slayer: a reminder is checked by its words in the lead', () => {
    const sentence = 'Killing them requires the completion of Cabin Fever, level 58 Slayer, a witchwood icon or protect from melee, and a light source (unless a fire of eternal light is lit).';

    expect(checkedOn(rowOf(10), sources())).toEqual({ checked: 'lead', page: 'Cave horror', item: 'light source', quote: sentence });
    // Words the lead does not hold: the row is found nowhere, and a required row cannot stay so.
    const doctored = { ...rowOf(10), ways: [{ kind: 'inventory', anyOf: [{ text: 'a light source', find: 'bullseye lantern' }] }] };
    expect(checkedOn(doctored, sources())).toEqual(NOWHERE);
    expect(requiredReport(withRows(doctored), data()).problems).toEqual([
      'slayer-required-items.json: row 10: checked says lead, the wiki pages say unverified',
      'slayer-required-items.json: row 10: is required, and neither Slayer equipment nor a saved lead states it',
    ]);
    expect(requiredProblems(withRows({ ...doctored, checked: 'unverified' }), requiredData(saved(), curated(), items()), { complete: false })).toEqual([
      'slayer-required-items.json: row 10: a row that is unverified cannot be required; write it as strong',
    ]);
    // The words count in any case, and only in what a reader of the lead sees.
    const shouted = { ...rowOf(10), ways: [{ kind: 'inventory', anyOf: [{ text: 'a light source', find: 'LIGHT SOURCE' }] }] };
    expect(checkedOn(shouted, sources())).toMatchObject({ checked: 'lead', page: 'Cave horror' });
    const hidden = new Map([['Cave horror', '{{Infobox Monster|name=Cave horror|examine=It hates a light source.}}\nA horror. <!-- light source -->']]);
    expect(checkedOn(rowOf(10), sources({ leads: hidden }))).toEqual(NOWHERE);
  });

  it('validate-slayer: a row marked as checked on Slayer equipment, whose item the table lists for another monster, is refused', () => {
    // Earmuffs for Trolls: the table has the item, and links the Banshee.
    const trolls = { ...rowOf(1), id: 31, categories: ['Trolls'], strength: 'recommended', ways: [{ kind: 'head', anyOf: [{ item: 'Earmuffs' }] }] };

    expect(trolls.checked).toBe('slayerEquipment');
    expect(checkedOn(trolls, sources())).toEqual(NOWHERE);
    expect(requiredReport(withRows(trolls), data()).problems).toEqual(['slayer-required-items.json: row 31: checked says slayerEquipment, the wiki pages say unverified']);
    // The other way round: a monster the table links, for an item it names in another row.
    const noses = { ...rowOf(1), ways: [{ kind: 'head', anyOf: [{ item: 'Nose peg' }] }] };
    expect(checkedOn(noses, sources({ leads: new Map() }))).toEqual(NOWHERE);
  });

  it('validate-slayer: a row whose item the table lists for another monster is checked on the lead of its own', () => {
    const lead = { checked: 'lead', page: 'Smoke devil', item: 'Slayer helmet (i)', quote: 'A slayer helmet, slayer helmet (i), or a facemask is required to kill these.' };

    expect(tableRow('Facemask').links).toEqual(['Smoke Dungeon', 'Dust devil']);
    expect(checkedOn(rowOf(3), sources())).toEqual(onTable('Facemask', 'Dust devil'));
    expect(checkedOn(rowOf(4), sources({ monsterRows: withSmokeDevil() }))).toEqual(lead);
    // The table comes first: a row it holds is not looked for in a lead.
    expect(checkedOn(rowOf(1), sources())).toEqual(onTable('Earmuffs', 'Banshee'));
    const banshee = { checked: 'lead', page: 'Banshee', item: 'Slayer helmet', quote: expect.stringContaining('Players must wear earmuffs or a Slayer helmet while fighting them') };
    expect(checkedOn(rowOf(1), sources({ tableRows: [] }))).toEqual(banshee);
    // A lead is that of a monster of the row: of its monsters, else of the pages of its categories.
    expect(checkedOn(rowOf(13), sources())).toMatchObject({ checked: 'lead', page: 'Hydra', item: 'Boots of Brimstone' });
    expect(checkedOn({ ...rowOf(13), monsters: ['Alchemical Hydra'] }, sources())).toEqual(NOWHERE);
    expect(checkedOn(rowOf(4), sources())).toEqual(NOWHERE);

    const report = requiredReport(withRows(rowOf(4)), data({ monsterRows: withSmokeDevil() }));
    expect(report.lines).toEqual(['row 4: the lead of Smoke devil: "A slayer helmet, slayer helmet (i), or a facemask is required to kill these."']);
    expect(report.problems).toEqual([]);
    // Marked as read on the table, it is refused: the Facemask row links no smoke devil.
    expect(requiredReport(withRows({ ...rowOf(4), checked: 'slayerEquipment' }), data({ monsterRows: withSmokeDevil() })).problems).toEqual([
      'slayer-required-items.json: row 4: checked says slayerEquipment, the wiki pages say lead',
    ]);
  });

  it('validate-slayer: a row neither source holds must be marked unverified', () => {
    expect(checkedOn(rowOf(28), sources())).toEqual(NOWHERE);

    const report = requiredReport(withRows(rowOf(28)), data());
    expect(report.lines).toEqual(['row 28: neither the page Slayer equipment nor a saved lead']);
    expect(report.total).toBe('0 on Slayer equipment, 0 on a lead, 1 unverified');
    expect(report.problems).toEqual([]);
    // A person reads it, on the pages the row names.
    expect(report.needsPerson).toEqual([
      `row 28 (recommended; Black Dragons, Blue Dragons, Red Dragons, Green Dragons, Metal Dragons, Lava Dragons, Frost Dragons): ${rowOf(28).source.join(', ')}`,
    ]);
    expect(requiredReport(withRows({ ...rowOf(28), checked: 'lead' }), data()).problems).toEqual([
      'slayer-required-items.json: row 28: checked says lead, the wiki pages say unverified',
    ]);
  });

  it('validate-slayer: a page Slayer equipment with fewer than 35 table rows, or whose Earmuffs row does not link Banshee, is not trusted', () => {
    const page = slayerEquipmentPage().content;
    // The table as its pieces: what stands before the header row, the header row, the 41 rows.
    const pieces = page.split('\n|-\n');
    const cutTo = (rows) => `${pieces.slice(0, rows + 2).join('\n|-\n')}\n|}`;
    const NOT_TRUSTED = 'Slayer equipment: the saved page is not trusted: it must hold one table of at least 35 rows whose Earmuffs row links Banshee';

    expect(pieces).toHaveLength(43);
    expect(slayerEquipmentRows(cutTo(35))).toHaveLength(35);
    expect(slayerEquipmentRows(cutTo(34))).toBeNull();
    expect(slayerEquipmentRows(page.replace('Protecting against [[Banshee]]s', 'Protecting against [[Troll]]s'))).toBeNull();
    expect(slayerEquipmentRows(page.replace('{{plinkt|Earmuffs}}', '{{plinkt|Ear plugs}}'))).toBeNull();
    // One table: with two of that size the page is another page than the one that was read.
    expect(slayerEquipmentRows(`${page}\n${page}`)).toBeNull();
    for (const none of [null, undefined, '', 'No table here.', 7]) expect(slayerEquipmentRows(none), String(none)).toBeNull();

    // The check then stops, with that as its one problem.
    for (const equipmentPage of [cutTo(34), null]) {
      expect(requiredReport(curated(), data({ equipmentPage }))).toEqual({ lines: [], total: null, needsPerson: [], problems: [NOT_TRUSTED] });
    }
  });

  it('prints one line per row with what it found and the page it found it on', () => {
    const report = requiredReport(withRows(rowOf(1), rowOf(10), rowOf(16), rowOf(20), rowOf(28)), data());

    expect(report.lines).toEqual([
      'row 1: Slayer equipment: the row of Earmuffs links Banshee',
      'row 10: the lead of Cave horror: "Killing them requires the completion of Cabin Fever, level 58 Slayer, a witchwood icon or protect from melee, and a light source (unless a fire of eternal light is lit)."',
      'row 16: Slayer equipment: the row of Shayzien armour links lizardman shaman',
      'row 20: Slayer equipment: the row of Bag of salt links Rock slug',
      'row 28: neither the page Slayer equipment nor a saved lead',
    ]);
    // 1, 16 and 20; 10; 28.
    expect(report.total).toBe('3 on Slayer equipment, 1 on a lead, 1 unverified');
    expect(report.needsPerson).toHaveLength(1);
    expect(report.problems).toEqual([]);
  });

  it('reads a row that is malformed as far as it goes, and leaves what is wrong with it to the validator', () => {
    const broken = [
      { id: 31, checked: 'unverified', strength: 'strong' },
      { id: 32, categories: ['Banshees'], monsters: 'Banshee', ways: [null, { kind: 'head', anyOf: [null, 'Earmuffs', { item: 7 }, { item: 'Earmuffs' }] }], checked: 'slayerEquipment' },
      { id: 33, categories: 'Lizardmen', ways: [{ kind: 'set', set: 'shayzien9' }, { kind: 'weapon', byClass: 'melee' }], checked: 'lead', source: [7, 'https://oldschool.runescape.wiki/w/Lizardman'] },
    ];
    const report = requiredReport(withRows(null, ...broken), data());

    expect(report.lines).toEqual([
      'row 31: neither the page Slayer equipment nor a saved lead',
      'row 32: Slayer equipment: the row of Earmuffs links Banshee',
      'row 33: neither the page Slayer equipment nor a saved lead',
    ]);
    expect(report.needsPerson).toEqual(['row 31 (strong; ): ', 'row 33 (undefined; ): https://oldschool.runescape.wiki/w/Lizardman']);
    expect(report.problems).toEqual(['slayer-required-items.json: row 33: checked says lead, the wiki pages say unverified']);
    for (const none of [null, {}, { rows: 'rows' }]) {
      expect(requiredReport({ ...curated(), slayerRequiredItems: none }, data())).toEqual({ lines: [], total: '0 on Slayer equipment, 0 on a lead, 0 unverified', needsPerson: [], problems: [] });
    }
  });

  it('finds every row of the shipped table whose monsters the fixtures hold where the table says it was checked', () => {
    // The fixture monster rows lack the pages of five categories whose rows were read on a lead
    // (Smoke Devils, Wyrms, Vampyres, Cave Bugs and Cave Slimes), and the fixture leads those of
    // the wyverns; row 26 was read on the table by the pages of the Warped Creatures.
    const beyond = [4, 14, 19, 26, 27, 29, 30];
    const within = tables.slayerRequiredItems.rows.filter((row) => !beyond.includes(row.id));

    // 30 - 7 = 23.
    expect(within).toHaveLength(23);
    for (const row of within) expect(checkedOn(row, sources()).checked, `row ${row.id}`).toBe(row.checked);
    for (const id of beyond) expect(checkedOn(rowOf(id), sources()), `row ${id}`).toEqual(NOWHERE);
    expect(requiredReport(withRows(...within), data()).problems).toEqual([]);
    // 20 of the 21 rows read on the table, 2 of the 8 read on a lead (10 and 13), and row 28.
    expect(requiredReport(withRows(...within), data()).total).toBe('20 on Slayer equipment, 2 on a lead, 1 unverified');
  });

  it('takes what the table is checked against from the saved data', () => {
    const read = requiredData(saved(), curated(), items());

    expect(Object.keys(read)).toEqual(['categories', 'monsterRows', 'index', 'equipment', 'questNames', 'classIndex', 'equipmentPage', 'leads']);
    expect(read.categories).toEqual(slayerCategories());
    expect(read.monsterRows).toEqual(monsterRows());
    expect(read.index).toBe(index());
    expect(read.equipment).toBe(equipment());
    expect(read.questNames).toBe(questNames());
    expect(read.classIndex.members('antifire')).toEqual(classIndex().members('antifire'));
    expect(read.equipmentPage).toBe(slayerEquipmentPage().content);
    expect([...read.leads]).toEqual(leadPages().map((page) => [page.title, page.content]));
    // Without the page the check has nothing to trust.
    expect(requiredData(saved({ sourcePages: new Map() }), curated(), items()).equipmentPage).toBeNull();
    // A lead that was asked for under another title is found under both.
    const redirected = requiredData(saved({ leadRedirects: [{ from: 'Cave Horror', to: 'Cave horror' }, { from: 'Nothing', to: 'Nowhere' }] }), curated(), items());
    expect(redirected.leads.get('Cave Horror')).toBe(redirected.leads.get('Cave horror'));
    expect(redirected.leads.has('Nothing')).toBe(false);
  });

  it('checks the table with the validator of the app, and names the file', () => {
    const read = requiredData(saved(), curated(), items());

    expect(requiredProblems(curated(), read, { complete: false })).toEqual([]);
    const doctored = withRows(...tables.slayerRequiredItems.rows.map((row) => (row.id === 13 ? { ...row, ways: [{ kind: 'feet', anyOf: [{ item: 'Boots of brimstone' }] }] } : row)));
    expect(requiredProblems(doctored, read, { complete: false })).toEqual(['slayer-required-items.json: row 13: the feet way: "Boots of brimstone" has no equipment row']);
    // The sets and their slots are those of the condition table, the boss tasks those of the boss table.
    const second = { ...rowOf(16), id: 31, monsters: null, ways: [{ kind: 'feet', anyOf: [{ item: 'Insulated boots' }] }] };
    expect(requiredProblems(withRows(...tables.slayerRequiredItems.rows, second), read, { complete: false })).toEqual([
      'slayer-required-items.json: rows 16 and 31: both lock the feet slot for the category "Lizardmen"',
    ]);
    expect(requiredProblems(withRows({ ...rowOf(23), bossTasks: ['Grotesque Guardians'] }), read, { complete: false })).toEqual([
      'slayer-required-items.json: row 23: "Grotesque Guardians" is no boss task of the boss table',
    ]);
    // The fixture rows are a slice: said to be whole, they lack the two pages of the Vampyres
    // row, and the categories of the rows no fixture monster carries.
    expect(requiredProblems(curated(), { ...read, categories: categories() })).toEqual([
      'slayer-required-items.json: row 19: the monster data has no page "Vyrewatch"',
      'slayer-required-items.json: row 19: the monster data has no page "Vyrewatch Sentinel"',
    ]);
    expect(requiredProblems(curated(), read)).toContain('slayer-required-items.json: row 2: the monster data has no category "Aberrant Spectres"');
  });
});
