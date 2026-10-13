// The curated Slayer tables under src/shared/data and their validators. The alias table is
// typed from amendment section 11.2; what is pinned here is what that section says, so a slip
// of the hand fails here. The validator runs against the Slayer fixtures in these tests (the
// 118 categories of the whole monster data, the 85 task pages, the 152 and the 131 task names);
// scripts/data/validate-slayer.mjs runs the same one against the whole saved wiki data.
import { describe, expect, it } from 'vitest';
import { tables } from '../../../src/shared/data/index.js';
import { validateSlayerAliases } from '../../../src/shared/data/validate.js';
import { taskKey } from '../../../src/shared/slayer/taskName.js';
import { categories, taskList, taskNames } from '../setup/data.js';

const WIKI = 'https://oldschool.runescape.wiki/w/';
const SOURCE = `${WIKI}Test_page`;

const { slayerTaskAliases, bossKeys } = tables;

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
