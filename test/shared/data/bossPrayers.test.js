// The table of what to pray against each boss (boss-prayers.json, the prayer rulings P2), its
// validator, and the levels src/shared/bosses/prayers.js gives the protection prayers, held to the
// pages of those prayers as test/fixtures/prayer holds them. The quotes of the table are held to the
// saved pages by scripts/data/validate-curated.mjs; here the validator meets pages of its own.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PRAYER_FIXTURE_LIMIT, PROTECT_PAGES } from '../../../scripts/fixtures/cut-prayer-fixtures.mjs';
import { bossPrayerLines, curatedProblems, readTables } from '../../../scripts/data/validate-curated.mjs';
import { PRAYERS, PRAYER_IDS, prayerAnswer, prayerRowOf } from '../../../src/shared/bosses/prayers.js';
import { tables } from '../../../src/shared/data/index.js';
import { validateBossPrayers } from '../../../src/shared/data/validate.js';
import { aliases, equipment, index, questNames } from '../setup/data.js';
import { fullTable } from './fullTables.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = path.resolve(HERE, '../../fixtures/prayer');
const protectPages = () => JSON.parse(readFileSync(path.join(FIXTURE_DIR, 'protect-pages.json'), 'utf8'));
const pageMap = (pages) => new Map(pages.map((page) => [page.title, page.content]));

const { bossKeys, bossPrayers } = tables;
// The shipped table ships without its quotes (licensing "2A"); this is the whole table, with the
// quotes put back from the evidence sidecar, for the checks that hold each quote's length and page.
const fullBossPrayers = fullTable('bossPrayers');
const DATE = '2026-12-12';

// A part and a row as the table writes them, with some of the fields replaced.
const QUOTE = 'Players should pray [[Protect from Melee]] against its claws.';
const part = (change = {}) => ({ name: null, pray: ['melee'], text: 'Keep it up against the claws.', quote: QUOTE, source: 'Test boss/Strategies', ...change });
const row = (change = {}) => ({ key: 'test-boss', parts: [part()], note: null, ...change });
const tableOf = (...rows) => ({ generatedAt: DATE, rows });
const TEST_KEYS = { rows: [{ key: 'test-boss' }, { key: 'other-boss' }] };
const TEST_PAGES = new Map([['Test boss/Strategies', `==Strategy==\n${QUOTE}\n`]]);
const check = (table, more = {}) => validateBossPrayers(table, { bossKeys: TEST_KEYS, ...more });

describe('boss-prayers.json', () => {
  it('is sound: every key is a boss of the boss table, once, and every part in its lengths', () => {
    expect(validateBossPrayers(fullBossPrayers, { bossKeys })).toEqual([]);
    expect(bossPrayers.generatedAt).toMatch(/^\d{4}-\d\d-\d\d$/);
    // Read the way a script reads it.
    expect(readTables().bossPrayers).toEqual(bossPrayers);
  });

  it('has a row for a boss of each kind to begin with, and the next ones fill it in: what is missing is said in one line', () => {
    for (const key of ['dagannoth-rex', 'kraken', 'scurrius']) expect(prayerRowOf(bossPrayers, key), key).not.toBeNull();
    const problems = validateBossPrayers(fullBossPrayers, { bossKeys, complete: true });
    const missing = bossKeys.rows.length - bossPrayers.rows.length;
    expect(problems).toEqual(missing === 0 ? [] : [expect.stringMatching(new RegExp(`^${missing} of the ${bossKeys.rows.length} bosses have no row: `))]);
  });

  it('the rows read as the reader of the setup takes them', () => {
    const kraken = prayerAnswer({ row: prayerRowOf(bossPrayers, 'kraken'), monsters: [], level: 50 });
    expect(kraken.parts).toEqual([{ name: null, pray: [], text: expect.stringContaining('Protect from Magic'), from: 'wiki', source: 'Kraken' }]);
    const scurrius = prayerAnswer({ row: prayerRowOf(bossPrayers, 'scurrius'), monsters: [], level: 38 });
    expect(scurrius.parts.map((each) => [each.name, each.pray.map((pray) => [pray.id, pray.lacks])])).toEqual([
      ['Above 30% health', [['melee', 5]]],
      ['Below 30% health', [['magic', null], ['missiles', 2]]],
    ]);
  });
});

describe('validateBossPrayers', () => {
  it('reports a table, a row or a part that is not what it should be instead of throwing', () => {
    for (const table of [null, [], 'table']) expect(validateBossPrayers(table)).toEqual(['the table is not an object']);
    expect(validateBossPrayers({ rows: [] })).toEqual(['generatedAt is not a date (YYYY-MM-DD)']);
    expect(validateBossPrayers({ generatedAt: DATE, rows: {} })).toEqual(['rows must be a list']);
    expect(check(tableOf(null, { parts: [] }, row({ parts: 'none' }), row({ key: 'other-boss', parts: [null, 7] })))).toEqual([
      'row at position 1: needs a key',
      'row at position 2: needs a key',
      'row "test-boss": parts must be a list',
      'row "other-boss": part 1: is not an object',
      'row "other-boss": part 2: is not an object',
    ]);
  });

  it('every boss key once, and only those of the boss table', () => {
    expect(check(tableOf(row(), row({ key: 'nobody' }), row()))).toEqual([
      'row "nobody": is no boss of the boss table',
      'row "test-boss": stands twice',
    ]);
    // Without the boss table no key is held to it.
    expect(validateBossPrayers(tableOf(row({ key: 'nobody' })))).toEqual([]);
    // Complete: every boss of the table has a row, said in one line.
    expect(check(tableOf(row()), { complete: true })).toEqual(['1 of the 2 bosses have no row: other-boss']);
    expect(check(tableOf(row(), row({ key: 'other-boss' })), { complete: true })).toEqual([]);
  });

  it('holds the fields and the lengths of a row and its parts', () => {
    const long = (n) => 'x'.repeat(n);
    expect(check(tableOf(row({ extra: 1, note: 7 })))).toEqual([
      'row "test-boss": extra is no field of a row',
      'row "test-boss": the note is null or words of at most 160 characters',
    ]);
    expect(check(tableOf(row({ note: long(161) })))).toHaveLength(1);
    expect(check(tableOf(row({ parts: Array.from({ length: 9 }, () => part()) })))).toEqual(['row "test-boss": has 9 parts, more than 8']);
    expect(check(tableOf(row({ parts: Array.from({ length: 8 }, () => part()) })))).toEqual([]);
    // A fight that is no fight: no parts, and a note that says why.
    expect(check(tableOf(row({ parts: [] })))).toEqual(['row "test-boss": a row without parts says why in its note']);
    expect(check(tableOf(row({ parts: [], note: 'A skilling boss: nothing attacks.' })))).toEqual([]);

    const problems = check(tableOf(row({
      parts: [
        part({ name: long(49), more: true }),
        part({ name: 'Phase 2', pray: ['ranged'] }),
        part({ pray: ['magic', 'magic'] }),
        part({ pray: 'melee' }),
        part({ text: long(111) }),
        part({ text: '' }),
        part({ quote: long(19) }),
        part({ quote: long(201) }),
        part({ source: '' }),
      ],
    })));
    expect(problems).toEqual([
      'row "test-boss": has 9 parts, more than 8',
      'row "test-boss": part 1: more is no field of a part',
      'row "test-boss": part 1: the name is null or words of at most 48 characters',
      'row "test-boss": part 2: pray must be a list of melee, magic, missiles, each once',
      'row "test-boss": part 3: pray must be a list of melee, magic, missiles, each once',
      'row "test-boss": part 4: pray must be a list of melee, magic, missiles, each once',
      'row "test-boss": part 5: the text is one sentence of at most 110 characters',
      'row "test-boss": part 6: the text is one sentence of at most 110 characters',
      'row "test-boss": part 7: the quote is 20 to 200 characters of the page',
      'row "test-boss": part 8: the quote is 20 to 200 characters of the page',
      'row "test-boss": part 9: the source is the title of a wiki page',
    ]);
    // Several prayers to switch between, and none.
    expect(check(tableOf(row({ parts: [part({ pray: ['magic', 'missiles', 'melee'] }), part({ pray: [] })] })))).toEqual([]);
  });

  it('a sentence of the table\'s own, never a copy of the wiki\'s', () => {
    expect(check(tableOf(row({ parts: [part({ text: 'Players should pray Protect from Melee against its claws.' })] })))).toEqual(['row "test-boss": part 1: the text is a copy of the quote']);
    expect(check(tableOf(row({ parts: [part({ text: 'pray protect from melee' })] })))).toEqual(['row "test-boss": part 1: the text is a copy of the quote']);
  });

  it('every quote stands in its page, markup and all, where the pages are given', () => {
    expect(check(tableOf(row()), { pages: TEST_PAGES })).toEqual([]);
    expect(check(tableOf(row({ parts: [part({ quote: 'Players should pray Protect from Melee against its claws.' })] })), { pages: TEST_PAGES })).toEqual([
      'row "test-boss": part 1: the page "Test boss/Strategies" does not hold the quote',
    ]);
    expect(check(tableOf(row({ parts: [part({ source: 'Test boss' })] })), { pages: TEST_PAGES })).toEqual(['row "test-boss": part 1: the page "Test boss" is not saved']);
  });
});

describe('the levels of the protection prayers', () => {
  it('stand on the pages of the prayers: 37 Magic, 40 Missiles, 43 Melee', () => {
    const pages = pageMap(protectPages());
    expect(PRAYER_IDS.map((id) => [PRAYERS[id].page, PRAYERS[id].level])).toEqual([['Protect from Melee', 43], ['Protect from Magic', 37], ['Protect from Missiles', 40]]);
    expect(validateBossPrayers(tableOf(), { pages, prayers: PRAYERS })).toEqual([]);
  });

  it('a level the page does not give is a problem, as is a page that is not saved or gives none', () => {
    const pages = pageMap(protectPages());
    const prayers = { ...PRAYERS, melee: { ...PRAYERS.melee, level: 40 } };
    expect(validateBossPrayers(tableOf(), { pages, prayers })).toEqual(['prayer "melee": the page "Protect from Melee" gives level 43, not 40']);
    const without = new Map([...pages].filter(([title]) => title !== 'Protect from Magic'));
    without.set('Protect from Missiles', 'A prayer without an infobox.');
    expect(validateBossPrayers(tableOf(), { pages: without, prayers: PRAYERS })).toEqual([
      'prayer "magic": the page "Protect from Magic" is not saved',
      'prayer "missiles": the page "Protect from Missiles" gives no level',
    ]);
    // Without the pages nothing is held to them.
    expect(validateBossPrayers(tableOf(), { prayers })).toEqual([]);
  });

  it('the fixture holds the three pages whole, and no account data, under its limit', () => {
    const pages = protectPages();
    expect(pages.map((page) => page.title)).toEqual(PROTECT_PAGES);
    for (const page of pages) {
      expect(Object.keys(page)).toEqual(['title', 'content']);
      expect(page.content).toMatch(/^\{\{Infobox Prayer$/m);
    }
    const readme = readFileSync(path.join(FIXTURE_DIR, 'README.md'), 'utf8');
    expect(readme).toMatch(/Nothing here is account data/);
    const bytes = readdirSync(FIXTURE_DIR).reduce((sum, file) => sum + statSync(path.join(FIXTURE_DIR, file)).size, 0);
    expect(PRAYER_FIXTURE_LIMIT).toBe(30_000);
    expect(bytes).toBeLessThan(PRAYER_FIXTURE_LIMIT);
  });
});

describe('validate-curated', () => {
  it('holds the table to the boss table and its quotes to the pages, with the other tables', () => {
    const quoted = tableOf(row());
    const data = { equipment: equipment(), aliases: aliases(), questNames: questNames(), index: index() };
    const problemsOf = (table, more) => curatedProblems({ ...tables, bossPrayers: table }, { ...data, ...more }, { complete: false }).filter((problem) => problem.startsWith('boss-prayers.json'));
    expect(problemsOf(quoted, { bossKeys: TEST_KEYS, prayerPages: new Map([...TEST_PAGES, ...pageMap(protectPages())]) })).toEqual([]);
    expect(problemsOf(quoted, { bossKeys: bossKeys, prayerPages: new Map() })).toEqual([
      'boss-prayers.json: row "test-boss": is no boss of the boss table',
      'boss-prayers.json: row "test-boss": part 1: the page "Test boss/Strategies" is not saved',
      'boss-prayers.json: prayer "melee": the page "Protect from Melee" is not saved',
      'boss-prayers.json: prayer "magic": the page "Protect from Magic" is not saved',
      'boss-prayers.json: prayer "missiles": the page "Protect from Missiles" is not saved',
    ]);
  });

  it('counts the rows, and says when the pages are not saved', () => {
    const table = tableOf(row(), row({ key: 'other-boss', parts: [], note: 'No fight.' }));
    expect(bossPrayerLines(table, TEST_KEYS, TEST_PAGES)).toEqual(['boss prayers: 2 of 2 bosses have a row; 1 parts, 1 name a prayer; 1 rows without parts']);
    expect(bossPrayerLines(table, TEST_KEYS, null)).toEqual([
      'boss prayers: 2 of 2 bosses have a row; 1 parts, 1 name a prayer; 1 rows without parts',
      'boss prayers: the pages are not saved',
    ]);
  });
});
