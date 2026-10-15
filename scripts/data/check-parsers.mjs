// The parser check of amendment 18.3: reads every saved gear page with the parsers of the app
// and compares what comes out with the figures the amendment measured on the same data.
//
//   node scripts/data/check-parsers.mjs --saved <dir>
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout). Prints
// one line per figure (measured, expected, bound, ok), then every wiki name of the gear tables
// that resolved neither to an item nor to a group; then the readers of progress (stage 3b part 1
// plan, 5.4) over the saved answers of stage 3b, made into the four progress datasets by the
// loaders the app downloads them with (which refuse what is below their minimums) and into the
// progress catalogue: one line per count (measured, the least it may be, ok), counts only and no
// name; then "OK". Exits with 1 when a figure is outside its bound, a count is below its least,
// or a reader or a loader throws. Run it after a parser was changed and after the saved data was
// renewed. Nothing is fetched and nothing is written.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveGroups, resolveName } from '../../src/shared/items/wikiIndex.js';
import { buildProgressCatalogue } from '../../src/shared/progress/catalogue.js';
import { questKey } from '../../src/shared/requirements/evaluate.js';
import { alignTables, inspectPage, normaliseGearBucketRows } from '../../src/shared/setup/page.js';
import { enumNames, loadSaved, savedRoot } from './saved.mjs';
import { progressValues } from './seed-cache.mjs';
import { readTables, savedData } from './validate-curated.mjs';

const BOSS_KEYS_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data/boss-keys.json');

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

// The leaves of a requirement tree, in tree order.
const leavesOf = (req) => (req === null || req === undefined ? [] : req.t === 'all' || req.t === 'any' ? (Array.isArray(req.of) ? req.of : []).flatMap(leavesOf) : [req]);

// catalogue: buildProgressCatalogue(). names: the display names of RuneLite's Quest enum, or null.
// → the counts of the progress check: how much each reader gave, and what it left to the user or
// could not join (plan 5.4, task 5). Counts alone: no name of the wiki stands in them.
export function progressCounts(catalogue, { names = null } = {}) {
  const tiers = catalogue.diaries.flatMap((area) => Object.values(area.tiers));
  const questLeaves = catalogue.quests.flatMap((quest) => leavesOf(quest.requires));
  const diaryLeaves = tiers.flatMap((tier) => leavesOf(tier.requires));
  const unjoined = [...questLeaves, ...diaryLeaves].filter((leaf) => leaf.t === 'quest' && !catalogue.byKey.has(questKey(leaf.quest))).length;
  // A line left manual whose words name a quest of the catalogue (the review of the built work,
  // finding 5): a form the grammar may have to learn, as it learnt "The [[Q]] quest is required …".
  const questNames = catalogue.quests.map((quest) => quest.name.toLowerCase()).filter((name) => name.length > 3);
  const isLetter = (char) => char !== undefined && /[a-z0-9]/.test(char);
  const named = (text, name) => {
    for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) if (!isLetter(text[at - 1]) && !isLetter(text[at + name.length])) return true;
    return false;
  };
  const namesQuest = (leaf) => leaf.t === 'manual' && questNames.some((name) => named(String(leaf.text).toLowerCase(), name));
  // A reader's problem names the page it is of: 'quest bucket: "<page>": …'.
  const withProblem = new Set(catalogue.problems.flatMap((problem) => /^quest bucket: "([^"]+)":/.exec(problem)?.[1] ?? []));
  const points = catalogue.questPoints === null ? null : [...catalogue.questPoints.values()].reduce((sum, qp) => sum + qp, 0);
  return {
    quests: catalogue.quests.length,
    questsWithProblem: withProblem.size,
    prerequisitesWithoutEntry: unjoined,
    questsWithPoints: catalogue.quests.filter((quest) => Number.isInteger(quest.qp)).length,
    questPoints: points,
    questLinesManual: questLeaves.filter((leaf) => leaf.t === 'manual').length,
    diaryAreas: catalogue.diaries.length,
    diaryTiers: tiers.length,
    diaryLinesManual: diaryLeaves.filter((leaf) => leaf.t === 'manual').length,
    manualNamingQuest: [...questLeaves, ...diaryLeaves].filter(namesQuest).length,
    guideRows: catalogue.guide === null ? null : catalogue.guide.length,
    notableUnlocks: catalogue.unlocks === null ? null : [...catalogue.unlocks.values()].reduce((sum, list) => sum + list.length, 0),
    caTiersWithThreshold: catalogue.caTiers === null ? 0 : catalogue.caTiers.tiers.filter((tier) => tier.threshold !== null).length,
    caTasks: catalogue.caTasks === null ? 0 : catalogue.caTasks.length,
    caTasksWithCompletion: catalogue.caTasks === null ? 0 : catalogue.caTasks.filter((task) => task.completion !== null).length,
    enumNamesWithoutEntry: Array.isArray(names) ? names.filter((name) => !catalogue.byKey.has(questKey(name))).length : null,
    problems: catalogue.problems.length,
  };
}

// The least of each count, where the plan's 5.4 or a loader sets one: the quests of the list, the
// points counted once, the twelve diary areas with their four tiers, the rows of the guide, the
// six tiers of the Combat Achievements page and the tasks of the bucket.
const PROGRESS_LEAST = {
  quests: 170, questPoints: 330, diaryAreas: 12, diaryTiers: 48, guideRows: 200, caTiersWithThreshold: 6, caTasks: 620,
};
const PROGRESS_LABELS = [
  ['quests', 'quests'],
  ['questsWithProblem', 'quests with a problem'],
  ['prerequisitesWithoutEntry', 'prerequisite quests without an entry'],
  ['questsWithPoints', 'quests with quest points'],
  ['questPoints', 'quest points of every quest, each counted once'],
  ['questLinesManual', 'quest requirement lines left manual'],
  ['diaryAreas', 'diary areas'],
  ['diaryTiers', 'diary tiers'],
  ['diaryLinesManual', 'diary requirement lines left manual'],
  ['manualNamingQuest', 'requirement lines left manual that name a quest'],
  ['guideRows', 'rows of the Optimal quest guide'],
  ['notableUnlocks', 'notable quest unlocks'],
  ['caTiersWithThreshold', 'Combat Achievement tiers with a threshold'],
  ['caTasks', 'Combat Achievement tasks'],
  ['caTasksWithCompletion', 'Combat Achievement tasks with a completion figure'],
  ['enumNamesWithoutEntry', "names of RuneLite's quest enum without an entry"],
  ['problems', 'reader problems'],
];

// The most of a count that flags what the grammar should learn: the lines left manual that name a
// quest (the review of the built work, finding 5), as many as the saved data of 2026-10-16 holds
// (the gas mask of Plague City, Barbarian Training's pyre ships). A new one makes the check fail, so
// that its form is read or it is let through here on purpose.
const PROGRESS_MOST = { manualNamingQuest: 2 };

// counts: progressCounts(). → [{ label, measured, least, most, ok }], one per count: least and most
// null where no bound holds it; a count not known (null) is no count that keeps its bound.
export function progressLines(counts) {
  return PROGRESS_LABELS.map(([key, label]) => {
    const least = PROGRESS_LEAST[key] ?? null;
    const most = PROGRESS_MOST[key] ?? null;
    const measured = counts[key];
    const known = Number.isFinite(measured);
    return { label, measured, least, most, ok: (least === null || (known && measured >= least)) && (most === null || (known && measured <= most)) };
  });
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

function printProgress(lines) {
  const bound = ({ least, most }) => (least !== null ? String(least) : most !== null ? `at most ${most}` : '');
  const rows = [['', 'measured', 'least', 'ok'], ...lines.map((line) => [line.label, String(line.measured ?? 'not known'), bound(line), line.ok ? 'ok' : line.most !== null ? 'ABOVE' : 'BELOW'])];
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  for (const row of rows) console.log(row.map((text, column) => (column === 0 ? text.padEnd(widths[0]) : text.padStart(widths[column]))).join('  '));
}

// The progress check over the saved data: null where stage 3b is not saved.
async function progressCheck(saved, { index, questNames }) {
  if (saved.questRowsFull === null || saved.questListHtml === null || saved.progressPages === null) return null;
  const values = await progressValues(saved, { questNames });
  const catalogue = buildProgressCatalogue({
    quests: values.quests,
    questList: values['quest-list'],
    pages: values['progress-pages'],
    caTasks: values['combat-achievements'],
    questNames,
    bossKeys: JSON.parse(readFileSync(BOSS_KEYS_FILE, 'utf8')),
    index,
  });
  return progressLines(progressCounts(catalogue, { names: saved.questEnum ? enumNames(saved.questEnum.source) : null }));
}

async function main(argv) {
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

  const progress = await progressCheck(saved, { index, questNames: curated.questNames });
  if (progress === null) console.log('progress: the saved data of stage 3b is not there; nothing of progress is checked');
  else printProgress(progress);
  console.log('');

  const outside = lines.filter((line) => !line.ok).length;
  const below = (progress ?? []).filter((line) => !line.ok).length;
  if (outside === 0 && below === 0) console.log('OK');
  if (outside > 0) console.log(`FAILED: ${outside} of ${lines.length} figures are outside their bound`);
  if (below > 0) console.log(`FAILED: ${below} of ${progress.length} progress counts are below their least`);
  if (outside > 0 || below > 0) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
