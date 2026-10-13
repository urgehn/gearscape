// The table reader of the two boss page parsers: header cells, rows and cells of a wiki table
// by column, with the spans, attributes and continuation lines the pages "Boss" and
// "Guide:Bossing Ladder" are written with.
import { describe, expect, it } from 'vitest';
import { wikiTables } from '../../../src/shared/bosses/wikiTable.js';
import { bossWikitext, ladderWikitext } from '../setup/data.js';

const lines = (...text) => text.join('\n');
// The rows of the one table a text holds.
const rowsOf = (...text) => wikiTables(lines(...text))[0].rows;

describe('wikiTables', () => {
  it('reads header cells, rows and cells', () => {
    const text = lines('intro', '{| class="wikitable"', '!Boss', '!Level', '|-', '|[[Obor]]', '|106', '|-', '|[[Bryophyta]]', '|128', '|}', 'outro');

    // The table starts behind "intro" and its line end.
    expect(wikiTables(text)).toEqual([
      { start: 6, headers: ['Boss', 'Level'], rows: [['[[Obor]]', '106'], ['[[Bryophyta]]', '128']] },
    ]);
  });

  it('a line that starts with neither a bar nor an exclamation mark continues the cell', () => {
    const rows = rowsOf('{|', '|-', '|900 (normal)', '2700 (awakened)', '|{{SCP|Magic|50}} for [[Iban Blast]]', '{{SCP|Prayer|40+}}', '', '{{SCP|Quest}} [[Bone Voyage]]', '', '|}');

    expect(rows).toEqual([[
      '900 (normal)\n2700 (awakened)',
      // The blank line inside the cell stays, the one at its end does not.
      '{{SCP|Magic|50}} for [[Iban Blast]]\n{{SCP|Prayer|40+}}\n\n{{SCP|Quest}} [[Bone Voyage]]',
    ]]);
  });

  it('cuts the attributes off a cell, and nothing off a cell that has none', () => {
    const rows = rowsOf(
      '{|',
      '|-',
      '|style="white-space:nowrap"|{{SCP|Agility|70|link=yes}}<br/>{{plink|Rope}} (x2)',
      "| class='x' data-sort-value=5 | five",
      "|[[Watson|Watson's house]] in [[Hosidius]]",
      '|{{plink|Light source|pic=Bullseye lantern (lit)}}',
      '|pic=[[A|B]]',
      '|}',
    );

    expect(rows).toEqual([[
      '{{SCP|Agility|70|link=yes}}<br/>{{plink|Rope}} (x2)',
      'five',
      "[[Watson|Watson's house]] in [[Hosidius]]",
      '{{plink|Light source|pic=Bullseye lantern (lit)}}',
      'pic=[[A|B]]',
    ]]);
  });

  it('a header that spans two columns stands above both', () => {
    const [table] = wikiTables(lines('{|', '!colspan=2 |Boss', '!Level', '|-', '|[[Obor]]', '|[[File:Obor.png|centre]]', '|106', '|}'));

    expect(table.headers).toEqual(['Boss', 'Boss', 'Level']);
    expect(table.rows).toEqual([['[[Obor]]', '[[File:Obor.png|centre]]', '106']]);
  });

  it('a cell that spans two rows stands in both, and the cells behind it keep their column', () => {
    const rows = rowsOf('{|', '|-', '|A', '| rowspan="2" |shared', '|1', '|-', '|B', '|2', '|-', '|C', '|own', '|3', '|}');

    expect(rows).toEqual([['A', 'shared', '1'], ['B', 'shared', '2'], ['C', 'own', '3']]);
  });

  it('a cell that spans two columns stands in both', () => {
    expect(rowsOf('{|', '|-', '|colspan="2"|wide', '|3', '|-', '|1', '|2', '|3', '|}')).toEqual([['wide', 'wide', '3'], ['1', '2', '3']]);
  });

  it('reads the cells written on one line', () => {
    const [table] = wikiTables(lines('{|', '!A !! B || C', '|-', '|a || [[B|b || b]] || {{c|x||y}}', '|}'));

    expect(table.headers).toEqual(['A', 'B', 'C']);
    // Two bars inside a link or a template separate nothing.
    expect(table.rows).toEqual([['a', '[[B|b || b]]', '{{c|x||y}}']]);
  });

  it('a caption is no cell', () => {
    const [table] = wikiTables(lines('{| class="wikitable lighttable"', '|+Easy Bosses', 'over two lines', '!Boss', '|-', '|{{Plink|Brutus|pic=Beef}}', '|}'));

    expect(table).toMatchObject({ headers: ['Boss'], rows: [['{{Plink|Brutus|pic=Beef}}']] });
  });

  it('a line continues a cell only directly behind it', () => {
    // Neither the second line of a caption nor a line behind a row separator belongs to the
    // cell that stands above it.
    const [table] = wikiTables(lines('{|', '!Boss', '|+Easy Bosses', 'over two lines', '|-', '|[[Obor]]', '|-', 'stray words', '|[[Bryophyta]]', '|}'));

    expect(table).toEqual({ start: 0, headers: ['Boss'], rows: [['[[Obor]]'], ['[[Bryophyta]]']] });
  });

  it('a row separator directly before the end of the table opens a row without cells', () => {
    expect(rowsOf('{|', '!Boss', '|-', '|[[Yama]]', '|-', '|}')).toEqual([['[[Yama]]'], []]);
  });

  it('a row separator before the first cell opens no row', () => {
    const [table] = wikiTables(lines('{|', '|-', '!Boss', '|-', '|[[Yama]]', '|}'));

    expect(table).toMatchObject({ headers: ['Boss'], rows: [['[[Yama]]']] });
    expect(rowsOf('{|', '|-', '|-', '|[[Yama]]', '|}')).toEqual([['[[Yama]]']]);
    expect(rowsOf('{|', '|-', '|-', '|}')).toEqual([]);
  });

  it('a table that starts with cells has no headers, and a header cell in a later row is a cell', () => {
    const [table] = wikiTables(lines('{|', '|a', '|b', '|-', '!scope="row"|c', '|d', '|}'));

    expect(table.headers).toEqual([]);
    expect(table.rows).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('reads every table of a text, each with the place it starts at', () => {
    const text = lines('{|', '|a', '|}', '==Heading==', ' {|', '|b', '|}', 'text', '{|', '|c');

    // "{|\n|a\n|}\n==Heading==\n" is 21 characters, and " {|\n|b\n|}\ntext\n" 15 more. The
    // second table is indented and starts with its line. The third never closes and ends
    // with the text.
    expect(wikiTables(text).map(({ start, rows }) => [start, rows])).toEqual([[0, [['a']]], [21, [['b']]], [36, [['c']]]]);
  });

  it('a span of any size is taken as a small one', () => {
    const rows = rowsOf('{|', '|-', '|colspan=100000000|a', '|rowspan=0|b', '|-', '|c', '|}');

    // 50 columns at most, and a span of 0 is a span of 1.
    expect(rows[0]).toHaveLength(51);
    expect(rows[0].slice(49)).toEqual(['a', 'b']);
    expect(rows[1]).toEqual(['c']);
  });

  it('every row of the Boss page has a cell for every column', () => {
    const tables = wikiTables(bossWikitext());

    expect(tables).toHaveLength(12);
    expect(tables[0].headers).toEqual(['Boss', 'Boss', 'Level', 'Hitpoints', 'Attack style(s)', 'Location', 'Solo only', 'Requirements', 'Collection log']);
    for (const table of tables) {
      // The two rows without cells are the separators that stand directly before a table end.
      for (const row of table.rows.filter((cells) => cells.length > 0)) expect(row, row[0]).toHaveLength(table.headers.length);
    }
    expect(tables.flatMap((table) => table.rows).filter((cells) => cells.length === 0)).toHaveLength(2);
    // The two wardens of the Tombs of Amascut share one cell of notes.
    const [tumeken, elidinis] = tables[10].rows.slice(4);
    expect(tumeken[0]).toBe("[[Tumeken's Warden]]");
    expect(elidinis[0]).toBe("[[Elidinis' Warden]]");
    expect(elidinis[5]).toBe(tumeken[5]);
    expect(elidinis[5]).toMatch(/^Tumeken's Warden and Elidinis' Warden are fought in succession/);
  });

  it('every row of the ladder has four cells', () => {
    const tables = wikiTables(ladderWikitext());

    expect(tables.map((table) => table.rows.length)).toEqual([7, 17, 20, 13, 8, 6]);
    for (const table of tables) {
      expect(table.headers).toEqual(['Boss', 'Skill Recommendations / Requirements', 'Mechanics', 'Rewards']);
      for (const row of table.rows) expect(row, row[0]).toHaveLength(4);
    }
  });

  it('gives no table for a text without one and for anything that is no text', () => {
    expect(['', 'no table here\n|-\n|a', undefined, null, 7, ['{|']].map(wikiTables)).toEqual([[], [], [], [], [], []]);
  });
});
