// Builds src/shared/data/item-sets.json: the pieces each Grand Exchange set item stands for,
// read from the saved wiki page "Item set" (plan section 2). Run it when that page was saved anew:
//
//   node scripts/data/build-item-sets.mjs --saved <dir> [--out <file>]
//
// <dir> is the stable copy of the saved data; --out defaults to the file in src/shared/data.
// Nothing is fetched. A row whose set item or pieces the item index of the saved data does not
// know is left out and printed. The file is the same on every run over the same data.

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveItemSets } from '../../src/shared/items/ownership.js';
import { loadSaved, savedRoot } from './saved.mjs';
import { savedData } from './validate-curated.mjs';

const DEFAULT_OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data/item-sets.json');

// The page lists 132 sets today. Far fewer means its tables changed shape, and the table that
// is already there is worth more than what would be written.
const MIN_SETS = 100;

const SETS_HEADING = /^==[ \t]*Sets[ \t]*==[ \t]*$/m;
const LEVEL_2_HEADING = /^==[^=].*==[ \t]*$/m;
const TABLE_ROW = /^\|-.*$/m;
const SET_LINK = /\{\{\s*plinkt\s*\|\s*([^{}|]+?)\s*(?:\|[^{}]*)?\}\}/i;
const PRICED_ITEM = /\{\{\s*GEP\s*\|\s*([^{}|]+?)\s*\}\}/gi;

// → [{ set, pieces }] in the order of the page: the table rows between the heading "Sets" and
// the next heading of its level. The set of a row is its first {{plinkt|X}}; its pieces are the
// items the row prices with {{GEP|Y}}, other than the set itself, each once. Below that section
// the page lists the sets once more, by profit, and those rows are not read.
export function itemSetRows(wikitext) {
  const heading = SETS_HEADING.exec(wikitext);
  if (!heading) return [];
  const below = wikitext.slice(heading.index + heading[0].length);
  const next = LEVEL_2_HEADING.exec(below);
  const section = next ? below.slice(0, next.index) : below;

  const rows = [];
  for (const chunk of section.split(TABLE_ROW)) {
    // What stands before the first row of a table (its heading cells) names no set.
    const set = SET_LINK.exec(chunk)?.[1];
    if (!set) continue;
    const priced = [...chunk.matchAll(PRICED_ITEM)].map((match) => match[1]);
    rows.push({ set, pieces: [...new Set(priced.filter((name) => name !== set))] });
  }
  return rows;
}

// page: { title, timestamp, content } of the saved page. index: the wiki item index.
// → { table, skipped }: the table as item-sets.json holds it, sorted by set name, and the rows
// that were left out. A row is taken when the app's own resolver keeps it, so every set that
// is written is one the app can use; a second row for a set that is already taken is left out.
export function buildItemSets(page, index) {
  if (typeof page?.timestamp !== 'string') throw new Error('the saved Item set page has no revision time');

  const sets = [];
  const skipped = [];
  for (const row of itemSetRows(page.content)) {
    const usable = resolveItemSets({ sets: [row] }, index).size > 0 && !sets.some((taken) => taken.set === row.set);
    (usable ? sets : skipped).push(row);
  }
  // By code unit, not by the locale of the machine: the file must come out the same everywhere.
  sets.sort((a, b) => (a.set < b.set ? -1 : a.set > b.set ? 1 : 0));

  return {
    table: {
      // The day of the revision the sets were read from.
      generatedAt: page.timestamp.slice(0, 10),
      source: `https://oldschool.runescape.wiki/w/${page.title.replaceAll(' ', '_')}`,
      sets,
    },
    skipped,
  };
}

const names = (list) => `[${list.map((name) => JSON.stringify(name)).join(', ')}]`;

// One set per line, so that a renewed page shows in a diff as the sets that changed.
function fileText({ generatedAt, source, sets }) {
  const lines = sets.map(({ set, pieces }) => `    { "set": ${JSON.stringify(set)}, "pieces": ${names(pieces)} }`);
  return `{\n  "generatedAt": ${JSON.stringify(generatedAt)},\n  "source": ${JSON.stringify(source)},\n  "sets": [\n${lines.join(',\n')}\n  ]\n}\n`;
}

function main(argv) {
  const root = savedRoot(argv);
  const outAt = argv.indexOf('--out');
  const out = outAt === -1 ? DEFAULT_OUT : argv[outAt + 1];
  if (typeof out !== 'string' || out === '' || out.startsWith('--')) throw new Error('--out needs the file to write');

  const saved = loadSaved(root);
  const { table, skipped } = buildItemSets(saved.itemSetPage, savedData(saved).index);
  for (const row of skipped) console.log(`skipped: ${row.set} (${row.pieces.join(', ')})`);
  if (table.sets.length < MIN_SETS) {
    throw new Error(`${table.sets.length} sets read, expected at least ${MIN_SETS}; nothing written`);
  }

  writeFileSync(path.resolve(out), fileText(table));
  console.log(`${table.sets.length} sets written, ${skipped.length} rows skipped → ${path.resolve(out)}`);
}

// Only when run as a script: the tests import the two functions above without writing anything.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
