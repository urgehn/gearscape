// scripts/data/validate-slayer.mjs: the curated Slayer tables against the wiki data, and the
// tiers the Slayer catalogue works out from it. The script runs over the whole saved data; here
// its functions run over the Slayer fixtures, which hold the 118 categories, the 85 task pages
// and both lists of task names whole, and the monster rows and gear pages of some categories.
import { describe, expect, it } from 'vitest';
import { nameReport, readSlayerTables, savedCatalogue, slayerProblems, tierReport } from '../../scripts/data/validate-slayer.mjs';
import { tables } from '../../src/shared/data/index.js';
import { createSlayerCatalogue } from '../../src/shared/slayer/catalogue.js';
import {
  GOLDEN,
  SLAYER_GOLDEN,
  activityEnv,
  calcMonsters,
  categories,
  equipment,
  index,
  pageAs,
  rawBucketRows,
  rawMonsterRows,
  rawPage,
  slayerBucketRows,
  slayerCatalogue,
  slayerCatalogueInput,
  slayerCategories,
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

    expect(Object.keys(read)).toEqual(['slayerTaskAliases', 'bossKeys']);
    expect(read.slayerTaskAliases).toEqual(tables.slayerTaskAliases);
    expect(read.bossKeys).toEqual(tables.bossKeys);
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
    // The eight categories a boss or a monster of the fixtures has a gear page for. Vorkath's
    // rows carry "Blue Dragons" and "Zombies"; the three kings are one choice.
    expect(lines.filter((line) => line.startsWith('T2'))).toEqual([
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
    // pages of Greater Demons), five of dragons (Blue, Frost, Lava and Metal Dragons, Skeletal
    // Wyverns) and three of undead (the twelve revenants, which are Ghosts too, and Vorkath's
    // two rows as Zombies). Kalphite is not one: a Kalphite Queen (Echo) is no monster of the
    // calculator.
    expect(lines.map(named).filter((name) => name.endsWith(']'))).toEqual([
      'Abyssal Demons [demon]', 'Black Demons [demon]', 'Blue Dragons [dragon]', 'Frost Dragons [dragon]', 'Ghosts [undead]', 'Greater Demons [demon]',
      'Lava Dragons [dragon]', 'Metal Dragons [dragon]', 'Revenants [undead]', 'Skeletal Wyverns [dragon]', 'Zombies [undead]',
    ]);
    // 2 + 8 + 107 = 117.
    expect(totals).toEqual([
      'entries 117: T1 2, T2 8, T3 107',
      "the wiki's own table is a choice (Q3): none",
      'with a special: 8',
      'with a shared attribute: 11 (calculator)',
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
    expect(totals).toEqual([
      'entries 117: T1 2, T2 10, T3 105',
      "the wiki's own table is a choice (Q3): Frost Dragons, Metal Dragons",
      'with a special: 10',
      'with a shared attribute: 11 (bucket)',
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
    // The categories are those of the rows it was handed: the 32 the fixture rows carry, and
    // not the 118 of the whole monster data that the catalogue of the tests is given.
    const expected = createSlayerCatalogue({ ...slayerCatalogueInput(), categories: slayerCategories(), env: activityEnv() });

    // The bucket was saved without attributes: they come from the calculator.
    expect(attributes).toBe('calculator');
    expect(catalogue.categories).toEqual(slayerCategories().filter((category) => category !== 'Bosses'));
    expect(tierReport(catalogue, attributes)).toEqual(tierReport(expected, 'calculator'));
    // 32 categories without "Bosses"; the two T1 and the eight T2 entries all have fixture rows.
    expect(tierReport(catalogue, attributes).totals).toEqual([
      'entries 31: T1 2, T2 8, T3 21',
      "the wiki's own table is a choice (Q3): none",
      'with a special: 8',
      'with a shared attribute: 11 (calculator)',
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
    // A row without the field is then a monster without attributes, not an unknown one.
    expect(fromBucket.catalogue.entry('Kurask').monsters.map((row) => row.attributes)).toEqual([['leafy'], ['leafy'], ['leafy'], []]);
    // "Not known" has become "none": either way such a row shares nothing with the others.
    expect(tierReport(fromBucket.catalogue, fromBucket.attributes).totals.at(-1)).toBe('with a shared attribute: 11 (bucket)');

    // Neither source: nothing is known, and no entry is said to share an attribute.
    const neither = savedCatalogue(fixtureSaved({ dpsMonsters: null }), curated(), itemData());
    expect(neither.attributes).toBe('not known');
    expect(tierReport(neither.catalogue, neither.attributes).totals.at(-1)).toBe('with a shared attribute: 0 (not known)');
  });
});
