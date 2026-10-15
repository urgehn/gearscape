// The fixtures under test/fixtures/slayer and the helpers that hand them to the tests. The
// files are cut from saved wiki data by scripts/fixtures/cut-slayer-fixtures.mjs; what is pinned
// here is what the Slayer tests rely on, so a re-cut that loses one of these fails here first.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pageSlug } from '../../../scripts/fixtures/cut-setup-fixtures.mjs';
import { alignTables, normaliseGearBucketRows } from '../../../src/shared/setup/page.js';
import {
  GOLDEN,
  SLAYER_GOLDEN,
  calcMonsters,
  categories,
  leadPages,
  monsterRows,
  rawMonsterRows,
  slayerBucketRows,
  slayerEquipmentPage,
  slayerRawPage,
  taskList,
  taskNames,
  taskPages,
} from '../setup/data.js';

const FIXTURE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/slayer');

// A fixture file as it lies on disk, for what is asked of the file and not of its loader.
const fileJson = (name) => JSON.parse(readFileSync(path.join(FIXTURE_DIR, name), 'utf8'));
const filesOf = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());

const GEAR_TABLE = /\{\{\s*Recommended[ _]equipment/gi;
const SLAYER_INFOBOX = /\{\{\s*Infobox[ _]Slayer/i;
const TIMESTAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const PAGE_KEYS = ['title', 'revid', 'timestamp', 'content'];

// The 21 categories whose monster rows the fixtures hold whole, with the rows and the monster
// pages of each. Counted on 2026-10-13 in the saved bucket (3,275 rows) with
// normaliseMonsterRows(): the rows whose cleaned categories hold the name.
const CATEGORY_ROWS = [
  ['Trolls', 58, 34],
  ['Kurask', 4, 3],
  ['Turoth', 6, 3],
  ['Banshees', 6, 6],
  ['Lizards', 11, 6],
  ['Cave Horrors', 7, 3],
  ['Basilisks', 13, 12],
  ['Hydras', 7, 4],
  ['Gargoyles', 10, 8],
  ['Blue Dragons', 21, 4],
  ['Rockslugs', 4, 3],
  ['Kalphite', 13, 7],
  ['Greater Demons', 19, 9],
  ['Lizardmen', 11, 6],
  ['Gryphons', 4, 4],
  // The six whose special is the wiki's own table for the task (plan question Q3).
  ['Frost Dragons', 1, 1],
  ['Lava Dragons', 1, 1],
  ['Skeletal Wyverns', 4, 1],
  ['Venators', 5, 1],
  ['Metal Dragons', 10, 6],
  ['Revenants', 12, 12],
];

const rowsOf = (rows, category) => rows.filter((row) => row.categories.includes(category));
const pagesOf = (rows) => [...new Set(rows.map((row) => row.page))];

describe('slayer fixtures', () => {
  it('five gear pages, each with as many bucket rows as tables', () => {
    const files = readdirSync(path.join(FIXTURE_DIR, 'pages')).sort();

    expect(SLAYER_GOLDEN).toEqual([
      'Slayer training',
      'Slayer task/Kurasks',
      'Basilisk Knight/Strategies',
      'Alchemical Hydra/Strategies',
      'Grotesque Guardians/Strategies',
    ]);
    expect(files).toEqual(SLAYER_GOLDEN.map((title) => `${pageSlug(title)}.json`).sort());
    // The two lists are apart: a page is cut once.
    expect(SLAYER_GOLDEN.filter((title) => GOLDEN.includes(title))).toEqual([]);

    // The {{Recommended equipment}} templates of the raw wikitext, counted with a regex.
    const tables = [5, 3, 3, 2, 2];
    SLAYER_GOLDEN.forEach((title, i) => {
      const page = slayerRawPage(title);
      expect(Object.keys(page), title).toEqual(PAGE_KEYS);
      expect(page.title).toBe(title);
      // The pages were saved without revision ids.
      expect(page.revid, title).toBeNull();
      expect(page.timestamp, title).toMatch(TIMESTAMP);
      expect((page.content.match(GEAR_TABLE) ?? []).length, title).toBe(tables[i]);

      const rows = slayerBucketRows(title);
      expect(rows, title).toHaveLength(tables[i]);
      expect(alignTables(page.content, normaliseGearBucketRows(rows).byPage[title]), title).toMatchObject({ ok: true, reason: null });
    });

    // 5 + 3 + 3 + 2 + 2 rows, in the order of the bucket.
    expect(slayerBucketRows()).toHaveLength(15);
    expect([...new Set(slayerBucketRows().map((row) => row.page_name))].sort()).toEqual([...SLAYER_GOLDEN].sort());
    for (const row of slayerBucketRows()) expect(Object.keys(row).sort()).toEqual(['json', 'page_name', 'page_name_sub']);
    // The styles of the bucket are not the tab labels of the page: two tables are "Melee" here.
    expect(slayerBucketRows('Slayer training').map((row) => JSON.parse(row.json).style)).toEqual([
      'Melee', 'Melee', 'Magic (Barrage)', 'Ranged', 'Ranged (Wilderness)',
    ]);
  });

  it('a title that is not one of the five is an error, not an empty answer', () => {
    expect(() => slayerRawPage('Vorkath/Strategies')).toThrow(/Vorkath/);
    expect(() => slayerBucketRows('Slayer task/Trolls')).toThrow(/Trolls/);
  });

  it('the task list has 85 titles, all under "Slayer task/"', () => {
    const titles = taskList();

    expect(titles).toHaveLength(85);
    expect(new Set(titles).size).toBe(85);
    for (const title of titles) expect(title).toMatch(/^Slayer task\/\S/);
    // The page of a golden gear page, of a Slayer gear page and of a task page of the fixtures.
    expect(titles).toEqual(expect.arrayContaining(['Slayer task/Trolls', 'Slayer task/Kurasks', 'Slayer task/Banshees']));

    // The file is the list answer as it was fetched, and the loader hands out its titles in order.
    const answer = fileJson('task-list.json');
    expect(Object.keys(answer.query)).toEqual(['allpages']);
    for (const page of answer.query.allpages) expect(Object.keys(page)).toEqual(['pageid', 'ns', 'title']);
    expect(answer.query.allpages.map((page) => page.title)).toEqual(titles);
  });

  it('the eight task pages have their text, and seven of them the Slayer infobox', () => {
    const pages = taskPages();
    const titles = [
      'Slayer task/Banshees', 'Slayer task/Turoth', 'Slayer task/Cave horrors', 'Slayer task/Lizards',
      'Slayer task/Blue dragons', 'Slayer task/Basilisks', 'Slayer task/Hydras', 'Slayer task/Dragons',
    ];

    expect(pages.map((page) => page.title).sort()).toEqual([...titles].sort());
    for (const page of pages) {
      expect(Object.keys(page), page.title).toEqual(PAGE_KEYS);
      expect(taskList(), page.title).toContain(page.title);
      expect(page.revid, page.title).toBeNull();
      expect(page.timestamp, page.title).toMatch(TIMESTAMP);
      expect(page.content.length, page.title).toBeGreaterThan(200);
      // None of them is a gear page: that is what tells them from the sixteen that are.
      expect(page.content.match(GEAR_TABLE), page.title).toBeNull();
    }
    // "Slayer task/Dragons" is a list of the dragon tasks, with no infobox and no monsters.
    expect(pages.filter((page) => SLAYER_INFOBOX.test(page.content)).map((page) => page.title).sort()).toEqual(
      titles.filter((title) => title !== 'Slayer task/Dragons').sort(),
    );
    expect(pages.find((page) => page.title === 'Slayer task/Dragons').content).toContain('[[Slayer task/Blue dragons]]');
    // The one task page of the eight with example loadouts.
    expect(pages.find((page) => page.title === 'Slayer task/Cave horrors').content).toMatch(/\{\{\s*Equipment\s*\|/);

    // The file is a MediaWiki answer in the shape it was fetched in.
    const [first] = fileJson('task-pages.json').query.pages;
    expect(Object.keys(first)).toEqual(['pageid', 'ns', 'title', 'revisions']);
    expect(Object.keys(first.revisions[0])).toEqual(['timestamp', 'slots']);
    expect(first.revisions[0].slots.main.content).toBe(pages[0].content);
  });

  it('118 categories, none of them "No", "None" or "Bosses" with a marker', () => {
    const all = categories();

    expect(all).toHaveLength(118);
    expect(new Set(all.map((category) => category.toLowerCase())).size).toBe(118);
    for (const category of all) {
      expect(category).not.toMatch(/^(no|none)$/i);
      // No footnote placeholder of the wiki, and nothing around the name.
      expect(category).not.toMatch(/UNIQ|\u007f/);
      expect(category).toBe(category.trim());
    }
    expect(all.filter((category) => /bosses/i.test(category))).toEqual(['Bosses']);
    expect(all).toEqual(expect.arrayContaining(['Blue Dragons', 'Kalphite', 'Flesh Crawlers', 'Metal Dragons']));
    // Sorted without regard to case, as the monsters dataset lists them.
    expect(all).toEqual([...all].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1)));
    // Every category a fixture monster row carries is one of them.
    const carried = new Set(monsterRows().flatMap((row) => row.categories));
    expect([...carried].filter((category) => !all.includes(category))).toEqual([]);
  });

  it('152 names of RuneLite and 131 of the exporter', () => {
    const { runelite, exporter } = taskNames();

    expect(Object.keys(taskNames())).toEqual(['runelite', 'exporter']);
    expect(runelite).toHaveLength(152);
    expect(exporter).toHaveLength(131);
    expect(new Set(runelite).size).toBe(152);
    expect(new Set(exporter).size).toBe(131);
    for (const name of [...runelite, ...exporter]) {
      expect(name).toBeTypeOf('string');
      // A name, not a comment line or an "id=Name" line of the exporter's file.
      expect(name).toMatch(/^[^#=\s][^=]*$/);
      expect(name).toBe(name.trim());
    }
    // The exporter names a boss task "Boss" and the boss beside it; RuneLite names the boss.
    expect(exporter).toEqual(expect.arrayContaining(['Boss', 'Undead Druids']));
    expect(runelite).toContain('The Abyssal Sire');
    expect(runelite).not.toContain('Boss');
    // The exporter's list keeps the order of its file, which begins with the id -1.
    expect(exporter.slice(0, 3)).toEqual(['The Maggot King', 'Monkeys', 'Goblins']);
  });

  it("the monster rows of the 21 categories are there, with attributes for the calculator's monsters", () => {
    const rows = monsterRows({ attributes: true });

    expect(CATEGORY_ROWS).toHaveLength(21);
    for (const [category, count, pages] of CATEGORY_ROWS) {
      expect(categories(), category).toContain(category);
      expect(rowsOf(rows, category), category).toHaveLength(count);
      expect(pagesOf(rowsOf(rows, category)), category).toHaveLength(pages);
    }

    // The calculator has every Blue Dragons row, Vorkath's two among them.
    const blue = rowsOf(rows, 'Blue Dragons');
    for (const row of blue) expect(row.attributes, row.sub).toContain('dragon');
    expect(pagesOf(blue).sort()).toEqual(['Baby blue dragon', 'Blue dragon', 'Brutal blue dragon', 'Vorkath']);

    expect(['Frost Dragons', 'Lava Dragons', 'Skeletal Wyverns', 'Venators'].map((category) => pagesOf(rowsOf(rows, category)))).toEqual([
      ['Frost dragon'], ['Lava dragon'], ['Skeletal Wyvern'], ['Venator'],
    ]);
    expect(pagesOf(rowsOf(rows, 'Gryphons'))).toHaveLength(4);
    expect(pagesOf(rowsOf(rows, 'Gryphons'))).toEqual(expect.arrayContaining(['Dire gryphon', 'Shellbane gryphon']));
  });

  it('monsterRows({ attributes: true }) differs from monsterRows() only where the calculator has no such monster', () => {
    const raw = rawMonsterRows();
    const asBucket = monsterRows();
    const asCalculator = monsterRows({ attributes: true });

    expect(asCalculator).toHaveLength(asBucket.length);
    expect(asCalculator).toBe(monsterRows({ attributes: true }));
    expect(monsterRows({ attributes: false })).toBe(asBucket);
    asCalculator.forEach((row, i) => {
      // The cutter wrote `attribute` into the raw row for every monster the calculator lists.
      const known = Object.hasOwn(raw[i], 'attribute');
      expect(row, row.sub).toEqual({ ...asBucket[i], attributes: known ? asBucket[i].attributes : null });
      // Where the calculator does not have the monster, the bucket form says "none".
      if (!known) expect(asBucket[i].attributes, row.sub).toEqual([]);
    });
    // Not known is not "none": a Bloodthirsty kurask is in the bucket and not in the calculator.
    const bloodthirsty = asCalculator.find((row) => row.page === 'Bloodthirsty kurask');
    expect(bloodthirsty.attributes).toBeNull();
    expect(asCalculator.find((row) => row.page === 'Kurask').attributes).toEqual(['leafy']);
    // Listed by the calculator without an attribute: known to have none.
    expect(asCalculator.find((row) => row.page === 'Zulrah').attributes).toEqual([]);
  });

  it("the calculator's monsters are those a fixture monster row is named after", () => {
    const names = new Set(monsterRows().map((row) => row.name));

    // Counted in the cut file on 2026-10-13: 217 of the calculator's 2,860 monsters; 225 since the
    // slice holds the rows of the six Wilderness bosses (2026-10-15): one entry of the calculator
    // for each of their 8 rows.
    expect(calcMonsters()).toHaveLength(225);
    for (const monster of calcMonsters()) {
      expect(Object.keys(monster)).toEqual(['name', 'version', 'attributes']);
      expect(names.has(monster.name), monster.name).toBe(true);
      expect(monster.version).toBeTypeOf('string');
      expect(Array.isArray(monster.attributes), monster.name).toBe(true);
    }
    // In the order of the calculator's file.
    expect(calcMonsters().filter((monster) => monster.name === 'Vorkath').map((monster) => [monster.version, monster.attributes])).toEqual([
      ['Dragon Slayer II', ['dragon', 'undead', 'fiery']],
      ['Post-quest', ['dragon', 'undead', 'fiery']],
    ]);
  });

  it('the page "Slayer equipment" is whole', () => {
    const page = slayerEquipmentPage();

    expect(Object.keys(page)).toEqual(PAGE_KEYS);
    expect(page.title).toBe('Slayer equipment');
    expect(page.revid).toBeNull();
    expect(page.timestamp).toMatch(TIMESTAMP);
    // The length of the saved page, as the plan states it (section 2).
    expect(page.content).toHaveLength(9495);
    for (const item of ['Earmuffs', 'Mirror shield', 'Rock hammer', 'Bag of salt']) expect(page.content, item).toContain(item);
  });

  it('the lead pages are the first sections of fourteen monster pages', () => {
    const pages = leadPages();

    expect(pages.map((page) => page.title).sort()).toEqual([
      'Banshee', 'Basilisk', 'Cave bug', 'Cave horror', 'Desert Lizard', 'Gargoyle', 'Hydra', 'Kurask',
      'Lizardman shaman', 'Rockslug', 'Smoke devil', 'Sourhog', 'Turoth', 'Wyrm',
    ]);
    for (const page of pages) {
      expect(Object.keys(page), page.title).toEqual(PAGE_KEYS);
      // The leads were fetched without revision ids and without timestamps.
      expect([page.revid, page.timestamp], page.title).toEqual([null, null]);
      expect(page.content.length, page.title).toBeGreaterThan(1000);
      // A lead is section 0: the infobox and the first paragraphs, before the first heading.
      expect(page.content, page.title).toMatch(/\{\{\s*Infobox[ _]Monster/i);
      expect(page.content, page.title).not.toMatch(/^==[^=].*==\s*$/m);
    }
    expect(pages.find((page) => page.title === 'Banshee').content).toMatch(/earmuffs/i);
  });

  it('the folder stays under 600 kB', () => {
    const bytes = filesOf(FIXTURE_DIR).reduce((sum, entry) => sum + statSync(path.join(entry.parentPath, entry.name)).size, 0);

    expect(bytes).toBeGreaterThan(200_000);
    expect(bytes).toBeLessThan(600_000);
  });

  it('no file holds account data', () => {
    const ACCOUNT_KEYS = ['rsn', 'accountHash', 'displayName', 'bank', 'inventory'];
    // Every key of a value, at any depth.
    const keysOf = (value) => {
      if (value === null || typeof value !== 'object') return [];
      const own = Array.isArray(value) ? [] : Object.keys(value);
      return [...own, ...Object.values(value).flatMap(keysOf)];
    };
    const jsonFiles = filesOf(FIXTURE_DIR).filter((entry) => entry.name.endsWith('.json'));

    // 5 gear pages, their bucket rows and the seven other files.
    expect(jsonFiles).toHaveLength(13);
    for (const entry of jsonFiles) {
      const file = path.join(entry.parentPath, entry.name);
      const keys = new Set(keysOf(JSON.parse(readFileSync(file, 'utf8'))));
      expect(ACCOUNT_KEYS.filter((key) => keys.has(key)), entry.name).toEqual([]);
    }
    // And no file but the JSON files and the README.
    expect(filesOf(FIXTURE_DIR).filter((entry) => !entry.name.endsWith('.json')).map((entry) => entry.name)).toEqual(['README.md']);
  });

  it('hands out values that cannot be changed by a test', () => {
    expect(taskList()).toBe(taskList());
    expect(() => taskList().push('Slayer task/Nothing')).toThrow(TypeError);
    expect(() => { taskPages()[0].content = ''; }).toThrow(TypeError);
    expect(() => { slayerRawPage(SLAYER_GOLDEN[0]).content = ''; }).toThrow(TypeError);
    expect(() => taskNames().exporter.push('Boss')).toThrow(TypeError);
    expect(() => { monsterRows({ attributes: true })[0].attributes = []; }).toThrow(TypeError);
    expect(() => calcMonsters().push({})).toThrow(TypeError);
  });
});
