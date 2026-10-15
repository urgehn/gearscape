// The game's names of the wiki's quest pages, quest-names.json (stage 3b part 1 plan D28, 5.3),
// and its validator. The shipped table is held to the fixture enum here and to the saved enum by
// scripts/data/validate-curated.mjs; the complete check is pinned on a table made for the test.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { tables } from '../../../src/shared/data/index.js';
import { validateQuestNames } from '../../../src/shared/data/validate.js';
import { readQuestList } from '../../../src/shared/progress/quests.js';
import { questEnum, questListHtml, questRows } from '../progress/data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const shipped = JSON.parse(readFileSync(path.resolve(HERE, '../../../src/shared/data/quest-names.json'), 'utf8'));

// What the table is held to, from the fixtures: the enum's names and commit, the pages of the
// quest rows and the pages of the quest list's rows.
const fixtureData = () => ({
  enumNames: questEnum().names,
  commit: questEnum().commit,
  pages: [...new Set(questRows().map((row) => row.page_name))],
  listNames: [...readQuestList(questListHtml(), { names: shipped }).rows.values()].map((row) => row.page),
});
const withRows = (...rows) => ({ ...shipped, rows });
const rowOf = (page) => shipped.rows.find((row) => row.page === page);

describe('questNames', () => {
  it('questNames: the shipped table is the one the app gets, a row for each part of Recipe for Disaster and for Vale Totems', () => {
    expect(tables.questNames).toEqual(shipped);
    expect(shipped.source).toEqual({ file: 'rl_Quest.java', commit: questEnum().commit });
    expect(shipped.rows.filter((row) => row.parent === 'Recipe for Disaster')).toHaveLength(10);
    expect(rowOf('Recipe for Disaster/Freeing the Goblin generals')).toEqual({ page: 'Recipe for Disaster/Freeing the Goblin generals', game: 'Recipe for Disaster - Wartface & Bentnoze', parent: 'Recipe for Disaster' });
    expect(rowOf('Vale Totems (miniquest)')).toEqual({ page: 'Vale Totems (miniquest)', game: 'Vale Totems', parent: null });
  });

  it('questNames: the shipped table passes against the fixture enum; a game name the enum lacks, a page the bucket lacks, a duplicate page and (complete) an enum name matched by nothing are each a problem', () => {
    expect(validateQuestNames(shipped, fixtureData())).toEqual([]);

    const evil = rowOf('Recipe for Disaster/Freeing Evil Dave');
    expect(validateQuestNames(withRows({ ...evil, game: 'Recipe for Disaster - Evil Davey' }), fixtureData())).toEqual([
      'row "Recipe for Disaster/Freeing Evil Dave": the game name "Recipe for Disaster - Evil Davey" is no name of RuneLite\'s Quest enum',
    ]);
    expect(validateQuestNames(withRows({ ...evil, parent: 'Recipe for Catastrophe' }), fixtureData())).toEqual([
      'row "Recipe for Disaster/Freeing Evil Dave": the parent "Recipe for Catastrophe" is no name of RuneLite\'s Quest enum',
    ]);
    expect(validateQuestNames(withRows(evil, { ...evil }), fixtureData())).toEqual([
      'row "Recipe for Disaster/Freeing Evil Dave": the page stands in the table twice',
    ]);
    // The fixtures hold a slice of the quests, so a page is held to them only with complete.
    const davey = { ...evil, page: 'Recipe for Disaster/Freeing Evil Davey' };
    expect(validateQuestNames(withRows(davey), fixtureData())).toEqual([]);
    expect(validateQuestNames(withRows(davey), { ...fixtureData(), complete: true })).toContain(
      'row "Recipe for Disaster/Freeing Evil Davey": the page is no page of the quest bucket and no row of the quest list',
    );

    // complete, on data made for the test: every name of the enum must be met by a page or a row.
    const data = { enumNames: ['Test Quest', 'Test Saga', 'Test Saga - Part Two'], pages: ['Test Quest', 'Test Saga', 'Test Saga/Part Two'], listNames: [], complete: true };
    const part = { page: 'Test Saga/Part Two', game: 'Test Saga - Part Two', parent: 'Test Saga' };
    expect(validateQuestNames(withRows(part), data)).toEqual([]);
    expect(validateQuestNames(withRows(), data)).toEqual(['the enum\'s "Test Saga - Part Two" is met by no page and no row of the table']);
    // Above, the page "Test Saga" is the short form of two names of the enum, so it meets only the
    // one it equals. A page that is the short form of one name alone meets that name.
    expect(validateQuestNames(withRows(), { ...data, enumNames: ['Test Quest - The Long Name'], pages: ['Test Quest'] })).toEqual([]);
  });

  it('questNames: a row the page alone would find, a source of another commit and a malformed table are problems', () => {
    const data = fixtureData();
    expect(validateQuestNames(withRows({ page: 'Dragon Slayer II', game: 'Dragon Slayer II', parent: null }), data)).toEqual([
      'row "Dragon Slayer II": the page names the game\'s quest already, so the row is not needed',
    ]);
    expect(validateQuestNames({ ...shipped, source: { file: 'rl_Quest.java', commit: '0'.repeat(40) } }, data)).toEqual([
      `the source's commit ${'0'.repeat(40)} is not the saved enum's ${questEnum().commit}`,
    ]);
    expect(validateQuestNames({ ...shipped, source: { file: 'Quest.java' } }, data)).toEqual(['the source must name rl_Quest.java and the commit it was read at']);
    expect(validateQuestNames({ ...shipped, generatedAt: 'today' }, data)).toEqual(['generatedAt is not a date (YYYY-MM-DD)']);
    expect(validateQuestNames(null, data)).toEqual(['the table is not an object']);
    expect(validateQuestNames({ ...shipped, rows: null }, data)).toEqual(['rows must be a list']);
    expect(validateQuestNames(withRows(null, { page: 'Test Quest', game: '', parent: 7 }), data)).toEqual([
      'row 1: is not an object',
      'row "Test Quest": needs a page, a game name and a parent that is a name or null',
    ]);
    // Without the enum only the table's shape is held.
    expect(validateQuestNames(shipped, {})).toEqual([]);
  });
});
