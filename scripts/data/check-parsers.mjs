// The parser check of amendment 18.3: reads every saved gear page with the parsers of the app
// and compares what comes out with the figures the amendment measured on the same data.
//
//   node scripts/data/check-parsers.mjs --saved <dir>
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout). Prints
// one line per figure (measured, expected, bound, ok), then every wiki name of the gear tables
// that resolved neither to an item nor to a group, then "OK". Exits with 1 when a figure is
// outside its bound. Run it after a parser was changed and after the saved data was renewed.
// Nothing is fetched and nothing is written.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveGroups, resolveName } from '../../src/shared/items/wikiIndex.js';
import { alignTables, inspectPage, normaliseGearBucketRows } from '../../src/shared/setup/page.js';
import { loadSaved, savedRoot } from './saved.mjs';
import { readTables, savedData } from './validate-curated.mjs';

// What the amendment counted on the saved pages (5.1, 5.2 and 5.7): the gear cells with their
// separators, the {{Inventory}} templates, and how many of those each pairing rule attached.
const EXPECTED = {
  cells: 14951,
  multiPart: 235,
  multiTier: 481,
  multiAlt: 2981,
  inventories: 342,
  rule1: 211,
  rule2: 8,
  rule3: 28,
  rule4: 13,
  unpaired: 82,
};
// From this figure on a count may differ by 5%; below it by 3, because 5% of 8 is less than one.
const SMALL = 60;
const SMALL_SLACK = 3;
const FELL_BACK_MOST = 3;
const TEXT_SHARE_BELOW = 0.01;

// → { low, high, text }: how far a count may lie from the figure it is compared with.
export function boundOf(expected) {
  if (expected >= SMALL) return { low: expected * 0.95, high: expected * 1.05, text: '5%' };
  return { low: Math.max(0, expected - SMALL_SLACK), high: expected + SMALL_SLACK, text: `±${SMALL_SLACK}` };
}

// saved: from loadSaved(). → one page entry of the gear-tables dataset per page the bucket
// names, in bucket order, as the loader of that dataset would hold it after a first download.
export function pageEntries({ pages, bucketRows }) {
  const { byPage, order } = normaliseGearBucketRows(bucketRows);
  return order.map((title) => {
    const page = pages.get(title);
    const content = page?.content ?? null;
    return {
      title,
      revid: page?.revid ?? null,
      timestamp: page?.timestamp ?? null,
      content,
      tables: byPage[title],
      checkedAt: null,
      stale: false,
      aligned: alignTables(content, byPage[title]).ok,
    };
  });
}

// entries: page entries. resolve: (wikiName, gearSlot) → ItemRef.
// → the counts of the check, and `unresolved`: [{ name, count, page }] for every wiki name of a
// gear table that stayed text, most frequent first, with the first page it stands on.
export function measure(entries, resolve) {
  const counts = {
    pages: entries.length, aligned: 0, tables: 0, cells: 0, textCells: 0, multiPart: 0, multiTier: 0, multiAlt: 0,
    inventories: 0, rule1: 0, rule2: 0, rule3: 0, rule4: 0, unpaired: 0, fellBack: 0, examples: 0, extras: 0,
    mentions: 0, textMentions: 0,
  };
  const stayedText = new Map();

  for (const entry of entries) {
    const { page, fellBack, pairing } = inspectPage(entry);
    if (page.crossCheck === 'ok') counts.aligned += 1;
    counts.fellBack += fellBack.length;
    counts.inventories += pairing.length;
    for (const { rule } of pairing) counts[rule === null ? 'unpaired' : `rule${rule}`] += 1;
    counts.extras += page.extras.length;

    for (const variant of page.variants) {
      if (variant.gear === null) {
        counts.examples += 1;
        continue;
      }
      counts.tables += 1;
      for (const [slot, cells] of Object.entries(variant.gear.slots)) {
        for (const cell of cells) {
          const tiers = cell.parts.flatMap((part) => part.tiers);
          counts.cells += 1;
          if (cell.parts.length === 0) counts.textCells += 1;
          if (cell.parts.length > 1) counts.multiPart += 1;
          if (cell.parts.some((part) => part.tiers.length > 1)) counts.multiTier += 1;
          if (tiers.some((tier) => tier.alts.length > 1)) counts.multiAlt += 1;

          for (const { wikiName } of tiers.flatMap((tier) => tier.alts)) {
            counts.mentions += 1;
            if (resolve(wikiName, slot).kind !== 'text') continue;
            counts.textMentions += 1;
            const seen = stayedText.get(wikiName) ?? { name: wikiName, count: 0, page: entry.title };
            seen.count += 1;
            stayedText.set(wikiName, seen);
          }
        }
      }
    }
  }
  // Map order is the order of first appearance, and the sort keeps it among equal counts.
  return { ...counts, unresolved: [...stayedText.values()].sort((a, b) => b.count - a.count) };
}

// → the lines of the check, [{ label, measured, expected, bound, ok }], from measure().
export function reportLines(measured) {
  const line = (label, value, expected, bound, ok) => ({ label, measured: value, expected, bound, ok });
  const count = (label, key) => {
    const { low, high, text } = boundOf(EXPECTED[key]);
    return line(label, measured[key], EXPECTED[key], text, measured[key] >= low && measured[key] <= high);
  };
  const { aligned, pages, fellBack, mentions, textMentions } = measured;
  const share = mentions === 0 ? 0 : textMentions / mentions;
  return [
    line('pages aligned', aligned, pages, 'every page', aligned === pages),
    count('gear cells', 'cells'),
    count('cells with more than one part', 'multiPart'),
    count('cells with more than one tier', 'multiTier'),
    count('cells with more than one alternative', 'multiAlt'),
    count('inventories', 'inventories'),
    count('inventories attached by rule 1 (same tab)', 'rule1'),
    count('inventories attached by rule 2 (same label)', 'rule2'),
    count('inventories attached by rule 3 (single table)', 'rule3'),
    count('inventories attached by rule 4 (same heading)', 'rule4'),
    count('inventories unpaired', 'unpaired'),
    line('slots whose rows fell back to 1, 2, 3', fellBack, 0, `0 to ${FELL_BACK_MOST}`, fellBack <= FELL_BACK_MOST),
    line(
      'item mentions that stay text',
      `${(share * 100).toFixed(2)}%`,
      `${textMentions} of ${mentions}`,
      `under ${TEXT_SHARE_BELOW * 100}%`,
      share < TEXT_SHARE_BELOW,
    ),
  ];
}

function printTable(lines) {
  const rows = [['', 'measured', 'expected', 'bound', 'ok']];
  for (const { label, measured, expected, bound, ok } of lines) {
    rows.push([label, String(measured), String(expected), bound, ok ? 'ok' : 'OUTSIDE']);
  }
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  // The label to the left, the figures to the right.
  const padded = (text, column) => (column === 0 ? text.padEnd(widths[0]) : text.padStart(widths[column]));
  for (const row of rows) console.log(row.map(padded).join('  '));
}

function main(argv) {
  const saved = loadSaved(savedRoot(argv));
  const { equipment, index } = savedData(saved);
  const curated = readTables();
  const groups = resolveGroups(curated.wikiGroups, equipment, curated.itemEquivalents);
  const measured = measure(pageEntries(saved), (wikiName, slot) => resolveName(index, groups, wikiName, slot));
  const lines = reportLines(measured);

  printTable(lines);
  console.log('');
  console.log(
    `For information: ${measured.tables} gear tables, ${measured.textCells} text cells, `
    + `${measured.examples} example loadouts that fit no table, `
    + `${measured.extras} inventories that fit no table and have no worn set.`,
  );
  // Wiki names, not account data: the list a person needs to extend wiki-groups.json.
  console.log(`Wiki names of the gear tables that are neither an item nor a group: ${measured.unresolved.length}`);
  for (const { name, count, page } of measured.unresolved) console.log(`${String(count).padStart(5)}  ${name}  (${page})`);
  console.log('');

  const outside = lines.filter((line) => !line.ok).length;
  console.log(outside === 0 ? 'OK' : `FAILED: ${outside} of ${lines.length} figures are outside their bound`);
  if (outside > 0) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
