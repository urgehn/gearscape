// Cuts every file under test/fixtures/slayer/ from the saved wiki data of stages 2a and 3a
// (section 2 of each plan): five gear pages whole with their bucket rows, the list of the
// Slayer task pages, eight task pages, the Slayer categories of the monster data, the task
// names of RuneLite and of the exporter, the page "Slayer equipment", fourteen lead sections
// and the calculator's monsters. The fixtures are committed; run this only to re-cut them:
//
//   node scripts/fixtures/cut-slayer-fixtures.mjs --saved <dir> [--out <dir>]
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout); --out
// defaults to test/fixtures/slayer. Nothing is fetched. The cut is deterministic: rows keep the
// order of the saved data, and a second run changes no byte.
//
// The item, equipment, price and monster slices these pages need lie in test/fixtures/setup
// and are cut by cut-setup-fixtures.mjs, which names the five gear pages for that reason. Run
// that cutter as well after a change to SLAYER_GOLDEN.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normaliseMonsterRows } from '../../src/shared/bosses/monsters.js';
import { loadSaved, savedRoot } from '../data/saved.mjs';
import {
  SLAYER_CATEGORIES,
  SLAYER_GOLDEN,
  fixtureMonsterRows,
  gearPages,
  megabytes,
  pageSlug,
  rowsPerLine,
  withReadme,
  writeFiles,
} from './cut-setup-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.resolve(HERE, '../../test/fixtures/slayer');

// Task pages without a gear table: three whose monsters need a protective item (Banshees,
// Turoth, Basilisks), one with example loadouts (Cave horrors), one with a finishing item
// (Lizards), two whose category has a boss (Blue dragons, Hydras), and one that is a list of
// other task pages and no task (Dragons).
const TASK_PAGES = [
  'Slayer task/Banshees',
  'Slayer task/Turoth',
  'Slayer task/Cave horrors',
  'Slayer task/Lizards',
  'Slayer task/Blue dragons',
  'Slayer task/Basilisks',
  'Slayer task/Hydras',
  'Slayer task/Dragons',
];

// Monster pages whose lead section the tests of the required-items table read.
const LEAD_PAGES = [
  'Banshee', 'Smoke devil', 'Kurask', 'Turoth', 'Gargoyle', 'Hydra', 'Wyrm', 'Cave horror', 'Cave bug',
  'Desert Lizard', 'Basilisk', 'Rockslug', 'Sourhog', 'Lizardman shaman',
];

const SOURCE_PAGE = 'Slayer equipment';

// When the saved answers were fetched, by the dates of the saved files.
const FETCHED = {
  pages: '2026-10-13',
  gearBucket: '2026-10-12',
  monsterBucket: '2026-10-13',
  calculator: '2026-10-12',
};

// The pages of a fetched answer that carry one of `titles`, as the answer holds them and in
// its order. A title the answers do not have stops the cut.
function pick(answers, titles, what) {
  const pages = answers.flatMap((answer) => answer.query.pages).filter((page) => titles.includes(page.title) && Array.isArray(page.revisions));
  const missing = titles.filter((title) => !pages.some((page) => page.title === title));
  if (missing.length > 0) throw new Error(`the saved data has no ${what} "${missing.join('", "')}"`);
  return pages;
}

function cut(saved) {
  const { pages, bucketRows } = gearPages(saved, SLAYER_GOLDEN);

  // The redirects of the lead answer that led to a kept page; none does today.
  const leads = pick([saved.fetched.leadPages], LEAD_PAGES, 'lead section of');
  const leadRedirects = (saved.fetched.leadPages.query.redirects ?? []).filter((redirect) => LEAD_PAGES.includes(redirect.to));

  // Compared by name, as the app's mergeAttributes() looks a monster up.
  const monsterNames = new Set(normaliseMonsterRows(fixtureMonsterRows(saved.monsterRows)).rows.map((row) => row.name));
  const calcMonsters = saved.dpsMonsters
    .filter((monster) => monsterNames.has(monster.name))
    .map(({ name, version, attributes }) => ({ name, version, attributes }));

  return {
    pages,
    bucketRows,
    taskList: saved.fetched.taskList.query,
    taskPages: { pages: pick(saved.fetched.taskPages, TASK_PAGES, 'task page') },
    categories: normaliseMonsterRows(saved.monsterRows).categories,
    taskNames: { runelite: saved.rlTaskNames, exporter: saved.exporterTaskNames },
    slayerEquipment: { pages: pick([saved.fetched.sourcePages], [SOURCE_PAGE], 'page') },
    leadPages: leadRedirects.length > 0 ? { redirects: leadRedirects, pages: leads } : { pages: leads },
    calcMonsters,
    monsterRows: saved.monsterRows.length,
  };
}

// --- Files ----------------------------------------------------------------------------------

// A MediaWiki answer as a file: the answer's own keys, one row of each list on a line.
function answerFile(query) {
  const lists = Object.entries(query).map(([key, rows]) => `    ${JSON.stringify(key)}: [\n${rows.map((row) => `      ${JSON.stringify(row)}`).join(',\n')}\n    ]`);
  return `{\n  "batchcomplete": true,\n  "query": {\n${lists.join(',\n')}\n  }\n}\n`;
}

function readme(data, size) {
  const pageLines = data.pages.map((page) => {
    const tables = data.bucketRows.filter((row) => row.page_name === page.title).length;
    return `| ${page.title} | \`pages/${pageSlug(page.title)}.json\` | ${page.timestamp} | ${tables} |`;
  });
  return `# Slayer fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0, from its DPS
calculator, from RuneLite's Slayer plugin and from the Account Data Exporter plugin. Every file
here is cut from answers and files that were saved on ${FETCHED.gearBucket} and ${FETCHED.pages}; no test fetches
anything. Do not edit a file by hand. To cut them again from the saved copy, which lies outside
the repository:

    node scripts/fixtures/cut-slayer-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds ${size}. \`test/shared/slayer/fixtures.test.js\` keeps it under 0.60 MB.

**Nothing here is account data.** The files hold wiki pages, wiki data and the task names the
two plugins have in their source code. None of it is from a player's RuneLite folder, and no
file has a field for an account name, a bank or an inventory; a test checks that. The accounts
of the tests are invented in the tests themselves ("Test Main"), with the invented banks of
\`test/fixtures/setup/banks.json\`.

The item, equipment, price and monster data the tests read with these files lie in
\`test/fixtures/setup\`: \`scripts/fixtures/cut-setup-fixtures.mjs\` cuts them for both folders,
and its \`monster-rows.json\` holds every monster row of the ${SLAYER_CATEGORIES.length} Slayer categories the Slayer
tests use. \`test/shared/setup/data.js\` hands all of it to the tests.

## Gear pages

The wikitext of five gear-table pages, whole, as \`{ title, revid, timestamp, content }\`: the
wiki's general Slayer setup, a task page with gear tables of its own, the strategy page of a
special monster and those of two Slayer bosses. Saved in \`review-opus2-b41c/data/recpages_*.json\`
(fetched ${FETCHED.pages} without revision ids, so \`revid\` is \`null\`); \`timestamp\` is the time of the
revision that was fetched.

| Page | File | Revision | Gear tables |
| --- | --- | --- | --- |
${pageLines.join('\n')}

## The other files

| File | What it is | Saved file |
| --- | --- | --- |
| \`bucket-rows.json\` | The ${data.bucketRows.length} raw \`recommended_equipment\` bucket rows of the five pages, in the order of the bucket (fetched ${FETCHED.gearBucket}). The k-th row of a page is its k-th gear table. | \`critic-9c41/receq.json\` |
| \`task-list.json\` | The wiki's list of the pages under \`Slayer task/\`, as it answered: \`query.allpages[]: { pageid, ns, title }\`, ${data.taskList.allpages.length} titles (fetched ${FETCHED.pages}). | \`stage-3a/data/slayertask_pages.json\` |
| \`task-pages.json\` | ${data.taskPages.pages.length} of the 69 task pages that have no gear table, whole, in a MediaWiki answer of the shape they were fetched in: \`query.pages[]: { pageid, ns, title, revisions: [{ timestamp, slots: { main: { content } } }] }\`, in the order of the saved answers (fetched ${FETCHED.pages}, without revision ids). \`Slayer task/Dragons\` is a list of other task pages and has no Slayer infobox. | \`stage-3a/data/stpages_0.json\`, \`stpages_1.json\` |
| \`categories.json\` | The ${data.categories.length} Slayer categories of the wiki's monster data. Derived, not fetched: it is the list \`categories\` that the app's \`normaliseMonsterRows()\` (\`src/shared/bosses/monsters.js\`) returns for all ${data.monsterRows} rows of the saved \`infobox_monster\` bucket (fetched ${FETCHED.monsterBucket}): each category once, without footnote markers, without "No" and "None", sorted without regard to case. The monsters dataset of the app lists the same. | \`review-opus2-b41c/data/mon_all.json\` |
| \`task-names.json\` | \`{ runelite: [${data.taskNames.runelite.length} names], exporter: [${data.taskNames.exporter.length} names] }\`: the task names of RuneLite's Slayer plugin (its \`Task\` enum), and those of the Account Data Exporter (its table of the game's task names, in the order of that file, comment lines left out). The exporter names a boss task "Boss". | \`review-opus2-b41c/data/rl_task_names.json\`, \`stage-3a/data/ade_slayer_task_names.properties\` |
| \`slayer-equipment.json\` | The page \`${SOURCE_PAGE}\`, whole, in a MediaWiki answer of the shape it was fetched in (fetched ${FETCHED.pages}). | \`stage-3a/data/docs_0.json\` |
| \`lead-pages.json\` | The lead sections (section 0: the infobox and the text before the first heading) of ${data.leadPages.pages.length} monster pages, in a MediaWiki answer of the shape they were fetched in, in the order of the saved answer (fetched ${FETCHED.pages}, without revision ids and without timestamps). | \`stage-3a/data/leads_0.json\` |
| \`calc-monsters.json\` | ${data.calcMonsters.length} monsters of the DPS calculator's \`monsters.json\`, cut to \`{ name, version, attributes }\`, in the order of that file (fetched ${FETCHED.calculator}): every monster whose name a row of \`test/fixtures/setup/monster-rows.json\` has. | \`wiki-research-7f3a/dl/tools_monsters.json\` |

## Monster attributes

The saved \`infobox_monster\` answer was fetched without the field \`attribute\`, so the fixtures
take attributes from the calculator, in two readings. \`monsterRows()\` of
\`test/shared/setup/data.js\` reads \`test/fixtures/setup/monster-rows.json\`, where the cutter wrote
the field into every row whose monster the calculator lists: a row without it is then a monster
without attributes, as in a bucket answer that carries the field. \`monsterRows({ attributes: true })\`
is what the app holds when the bucket came without the field: the same rows with the attributes
the app's \`mergeAttributes()\` takes from \`calc-monsters.json\`, and \`null\`, not known, for a
monster the calculator does not have (a "Bloodthirsty" or "(Echo)" version, for example).
`;
}

function write(outDir, data) {
  const files = withReadme([
    ...data.pages.map((page) => [`pages/${pageSlug(page.title)}.json`, `${JSON.stringify(page, null, 2)}\n`]),
    ['bucket-rows.json', rowsPerLine(data.bucketRows)],
    ['task-list.json', answerFile(data.taskList)],
    ['task-pages.json', answerFile(data.taskPages)],
    ['categories.json', rowsPerLine(data.categories)],
    ['task-names.json', `${JSON.stringify(data.taskNames, null, 2)}\n`],
    ['slayer-equipment.json', answerFile(data.slayerEquipment)],
    ['lead-pages.json', answerFile(data.leadPages)],
    ['calc-monsters.json', rowsPerLine(data.calcMonsters)],
  ], (size) => readme(data, size));
  return writeFiles(outDir, files);
}

function main(argv) {
  const root = savedRoot(argv);
  const outAt = argv.indexOf('--out');
  const outDir = outAt === -1 ? DEFAULT_OUT : path.resolve(argv[outAt + 1] ?? '');

  const data = cut(loadSaved(root));
  const written = write(outDir, data);

  // Sizes in units of 1000, as the size limit of test/shared/slayer/fixtures.test.js counts.
  const kb = (bytes) => `${Math.round(bytes / 1000)} kB`;
  const pageBytes = data.pages.reduce((sum, page) => sum + written.sizeOf(`pages/${pageSlug(page.title)}.json`), 0);
  console.log(`pages/*.json              ${data.pages.length} pages, ${kb(pageBytes)}`);
  for (const [name, count] of [
    ['bucket-rows.json', `${data.bucketRows.length} rows`],
    ['task-list.json', `${data.taskList.allpages.length} titles`],
    ['task-pages.json', `${data.taskPages.pages.length} pages`],
    ['categories.json', `${data.categories.length} categories`],
    ['task-names.json', `${data.taskNames.runelite.length} and ${data.taskNames.exporter.length} names`],
    ['slayer-equipment.json', `${data.slayerEquipment.pages.length} page`],
    ['lead-pages.json', `${data.leadPages.pages.length} lead sections`],
    ['calc-monsters.json', `${data.calcMonsters.length} monsters`],
    ['README.md', 'written'],
  ]) {
    console.log(`${name.padEnd(25)} ${count}, ${kb(written.sizeOf(name))}`);
  }
  console.log(`${written.files} files, ${megabytes(written.bytes)} → ${outDir}`);
}

// Only when run as a script.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
