// Reads the tables of a wiki page ({| … |}) by column, for the parsers of the pages "Boss" and
// "Guide:Bossing Ladder". A cell is found by the column it stands in, so a header that spans
// two columns and a cell that spans two rows do not shift what stands behind them.
//
// Not read: a table inside a table, and a template that runs over several lines of a cell
// when one of those lines starts with a bar.

import { topLevel } from '../setup/wikitext.js';

const MAX_SPAN = 50;

// What a line of a table starts with: the table's own start and end, a row separator, a
// caption, a cell, a header cell.
const LINE = /^\s*(\{\||\|\}|\|-|\|\+|\||!)/;

// `style="white-space:nowrap"|` and `colspan=2 |` in front of a cell: attributes, then one bar.
const ATTRIBUTES = /^\s*((?:[a-z][\w-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s|"'[\]{}]+)\s*)+)\|(?!\|)/i;

function spanOf(attributes, name) {
  const written = new RegExp(`\\b${name}\\s*=\\s*["']?(\\d+)`, 'i').exec(attributes);
  return written ? Math.min(MAX_SPAN, Math.max(1, Number(written[1]))) : 1;
}

function cellOf(written, header) {
  const attributes = ATTRIBUTES.exec(written);
  return {
    header,
    text: attributes ? written.slice(attributes[0].length) : written,
    columns: attributes ? spanOf(attributes[1], 'colspan') : 1,
    rows: attributes ? spanOf(attributes[1], 'rowspan') : 1,
  };
}

// The cells written on one line: "a || b", and "A !! B" on a header line. Two bars inside a
// link or a template separate nothing.
function cellsOn(content, header) {
  const bars = header ? /\|\||!!/g : /\|\|/g;
  const cells = [];
  let from = 0;
  for (const piece of topLevel(content)) {
    if (piece.kind !== 'text') continue;
    for (const bar of piece.source.matchAll(bars)) {
      cells.push(content.slice(from, piece.start + bar.index));
      from = piece.start + bar.index + 2;
    }
  }
  cells.push(content.slice(from));
  return cells.map((written) => cellOf(written, header));
}

// Puts the cells of each row into their columns. → one list of texts per row; a column
// without a cell holds ''.
function byColumn(rows) {
  const above = []; // column → the cell that reaches down into the rows below, and for how many
  return rows.map((cells) => {
    const line = [];
    let column = 0;
    const takeFromAbove = () => {
      for (; above[column]?.left > 0; column += 1) {
        line[column] = above[column].text;
        above[column].left -= 1;
      }
    };
    for (const cell of cells) {
      takeFromAbove();
      const text = cell.text.trim();
      for (let i = 0; i < cell.columns; i += 1, column += 1) {
        line[column] = text;
        above[column] = { text, left: cell.rows - 1 };
      }
    }
    takeFromAbove();
    return Array.from(line, (text) => text ?? '');
  });
}

// The first row that has cells is the header row when it holds header cells only. Rows before
// the first cell are none: a separator there opens nothing.
function tableOf({ start, rows }) {
  const first = rows.findIndex((cells) => cells.length > 0);
  if (first < 0) return { start, headers: [], rows: [] };
  const hasHeaders = rows[first].every((cell) => cell.header);
  const [headers, ...body] = byColumn(rows.slice(first));
  return hasHeaders ? { start, headers, rows: body } : { start, headers: [], rows: [headers, ...body] };
}

// → [{ start, headers: [string], rows: [[string]] }] for every table of the text, in order.
// start is where the line of "{|" begins. headers and each row are indexed by column; a cell
// is its wikitext without attributes, trimmed, and a line that starts with neither a bar nor
// an exclamation mark continues the cell above it. A row separator opens a row also when no
// cell follows, so a separator directly before the table end gives a row without cells.
export function wikiTables(text) {
  const tables = [];
  if (typeof text !== 'string') return tables;
  let table = null;
  let cell = null; // the cell a following line continues
  let at = 0;

  for (const line of text.split('\n')) {
    const start = at;
    at += line.length + 1;
    const mark = LINE.exec(line)?.[1];

    if (table === null) {
      if (mark === '{|') table = { start, rows: [[]] };
    } else if (mark === '|}') {
      tables.push(tableOf(table));
      table = null;
    } else if (mark === '|-') {
      table.rows.push([]);
      cell = null;
    } else if (mark === '|+') {
      cell = null;
    } else if (mark === '|' || mark === '!') {
      const cells = cellsOn(line.slice(line.indexOf(mark) + 1), mark === '!');
      table.rows.at(-1).push(...cells);
      cell = cells.at(-1);
    } else if (cell !== null) {
      cell.text += `\n${line}`;
    }
  }
  if (table !== null) tables.push(tableOf(table));
  return tables;
}
