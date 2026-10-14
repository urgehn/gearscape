// Cuts every file under test/fixtures/travel/ from the saved wiki data of stages 2a and 3a
// (section 2 of each plan, and section 2 of the Getting there plan): sixteen gear-table pages
// whole, whose sections about getting there and whose location lists the readers of
// src/shared/travel are tested on, and five Slayer task pages whole, whose location tables they
// are tested on. The fixtures are committed; run this only to re-cut them:
//
//   node scripts/fixtures/cut-travel-fixtures.mjs --saved <dir> [--out <dir>]
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout); --out
// defaults to test/fixtures/travel. Nothing is fetched. The cut is deterministic: pages keep the
// order of the saved answers, and a second run changes no byte.
//
// The task pages of test/fixtures/slayer/task-pages.json (Basilisks and Blue dragons among them),
// the golden pages of test/fixtures/setup/pages and slayer/pages, and the page Boss of
// test/fixtures/setup/boss.wiki.txt are read where they lie; they are not copied here.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSaved, savedRoot } from '../data/saved.mjs';
import { megabytes, withReadme, writeFiles } from './cut-setup-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.resolve(HERE, '../../test/fixtures/travel');

// The gear-table pages, each with what the tests read of it.
const STRATEGY_PAGES = [
  ['Barrows/Strategies', 'nine bullets, a sub-bullet, a line that is no bullet, the ways by BKR and by Kharyrll, a map whose caption holds bullets'],
  ['King Black Dragon/Strategies', 'numbered steps under each bullet, "Games necklace and Wilderness Obelisk", a closing paragraph'],
  ['Callisto/Strategies', 'ways that open with "With 90 Magic" and "Players who have completed the Hard or Elite Wilderness Diary"'],
  ['Corporeal Beast/Strategies', 'a section of paragraphs only'],
  ['Abyssal Sire/Strategies', 'a section of paragraphs only, with a fairy ring code'],
  ['Cerberus/Strategies', 'a section of paragraphs only, the first naming no method'],
  ['Chaos Elemental/Strategies', 'a way that opens with the hard Wilderness Diary, a map template'],
  ['Demonic gorilla/Strategies', 'a section of bullets'],
  ['Kalphite Queen/Strategies', 'a section of paragraphs only'],
  ['Zalcano/Strategies', 'a table in the section, a LocLine, a house tablet with a scroll of redirection'],
  ['Vardorvis/Strategies', 'the ring of shadows, chains by "From there", closing paragraphs'],
  ['Sarachnis/Strategies', 'two methods joined by a slash, a player-grown spirit tree'],
  ["Phosani's Nightmare/Strategies", 'Slepe by Drakan\'s medallion'],
  ['Royal Titans/Strategies', 'the spirit tree at Port Sarim, a paragraph directly above the bullets'],
  ['Slayer task/Drakes', 'the one task page with a "Transportation" section'],
  ['Slayer task/Dark beast', 'LocLines of two places'],
];

// The Slayer task pages without a gear table, each with what the tests read of it.
const TASK_PAGES = [
  ['Slayer task/Hellhounds', 'eleven rows, three in the Wilderness whose location cell begins with words before its link, notes with "Requires 76 Sailing"'],
  ['Slayer task/Elves', 'a Notes cell over two rows (rowspan), "Only available after starting … and until …"'],
  ['Slayer task/Lizardmen', 'a table under the heading of each monster, map templates over many lines'],
  ['Slayer task/Kalphites', 'a map template over many lines with pin titles'],
  ['Slayer task/Pyrefiends', 'the Smoke Dungeon\'s "Must have started Desert Treasure I", "Requires either …", a partial completion'],
];

// When the saved answers were fetched, by the dates of the saved files.
const FETCHED = { gearPages: '2026-10-13', taskPages: '2026-10-13' };

// The pages of fetched answers that carry one of `titles`, as the answers hold them and in their
// order. A title the answers do not have, or have without text, stops the cut.
function pick(answers, titles, what) {
  const pages = answers.flatMap((answer) => answer.query.pages).filter((page) => titles.includes(page.title));
  const missing = titles.filter((title) => !pages.some((page) => page.title === title && typeof page.revisions?.[0]?.slots?.main?.content === 'string'));
  if (missing.length > 0) throw new Error(`the saved data has no ${what} "${missing.join('", "')}"`);
  return pages;
}

function cut(saved) {
  return {
    strategyPages: { pages: pick(saved.fetched.gearPages, STRATEGY_PAGES.map(([title]) => title), 'gear-table page') },
    taskPages: { pages: pick(saved.fetched.taskPages, TASK_PAGES.map(([title]) => title), 'task page') },
  };
}

// --- Files ----------------------------------------------------------------------------------

// A MediaWiki answer as a file: the answer's own keys, one page on a line.
function answerFile(query) {
  const lists = Object.entries(query).map(([key, rows]) => `    ${JSON.stringify(key)}: [\n${rows.map((row) => `      ${JSON.stringify(row)}`).join(',\n')}\n    ]`);
  return `{\n  "batchcomplete": true,\n  "query": {\n${lists.join(',\n')}\n  }\n}\n`;
}

const tableOf = (listed, pages) => listed.map(([title, why]) => {
  const page = pages.find((each) => each.title === title);
  return `| ${title} | ${page.revisions[0].timestamp} | ${why} |`;
});

function readme(data, size) {
  return `# Travel fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0. Every file here
is cut from answers that were saved on ${FETCHED.gearPages}; no test fetches anything. Do not edit a
file by hand. To cut them again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-travel-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds ${size}. \`test/shared/travel/fixtures.test.js\` keeps it under 0.70 MB.

**Nothing here is account data.** The files hold wiki pages and nothing else. None of it is from a
player's RuneLite folder, and no file has a field for an account name, a bank or an inventory; a
test checks that. The accounts of the tests are invented in the tests themselves.

\`test/shared/travel/data.js\` hands the pages to the tests as \`{ title, revid, timestamp, content }\`,
frozen, together with the pages they read where those lie: the task pages of
\`test/fixtures/slayer/task-pages.json\` (Basilisks and Blue dragons among them), the golden pages
of \`test/fixtures/setup/pages\` and \`test/fixtures/slayer/pages\`, and the page Boss of
\`test/fixtures/setup/boss.wiki.txt\`.

## strategy-pages.json

${data.strategyPages.pages.length} gear-table pages, whole, in a MediaWiki answer of the shape they were fetched in:
\`query.pages[]: { pageid, ns, title, revisions: [{ timestamp, slots: { main: { contentmodel, contentformat, content } } }] }\`,
in the order of the saved answers \`review-opus2-b41c/data/recpages_*.json\` (fetched ${FETCHED.gearPages}
without revision ids, so \`revid\` is \`null\`); \`timestamp\` is the time of the revision that was fetched.

| Page | Revision | What the tests read of it |
| --- | --- | --- |
${tableOf(STRATEGY_PAGES, data.strategyPages.pages).join('\n')}

## task-pages.json

${data.taskPages.pages.length} Slayer task pages without a gear table, whole, in the same shape, in the order of the saved
answers \`stage-3a/data/stpages_0.json\` and \`stpages_1.json\` (fetched ${FETCHED.taskPages}, without revision ids).

| Page | Revision | What the tests read of it |
| --- | --- | --- |
${tableOf(TASK_PAGES, data.taskPages.pages).join('\n')}
`;
}

function write(outDir, data) {
  const files = withReadme([
    ['strategy-pages.json', answerFile(data.strategyPages)],
    ['task-pages.json', answerFile(data.taskPages)],
  ], (size) => readme(data, size));
  return writeFiles(outDir, files);
}

function main(argv) {
  const root = savedRoot(argv);
  const outAt = argv.indexOf('--out');
  const outDir = outAt === -1 ? DEFAULT_OUT : path.resolve(argv[outAt + 1] ?? '');

  const data = cut(loadSaved(root));
  const written = write(outDir, data);

  // Sizes in units of 1000, as the size limit of test/shared/travel/fixtures.test.js counts.
  const kb = (bytes) => `${Math.round(bytes / 1000)} kB`;
  console.log(`strategy-pages.json  ${data.strategyPages.pages.length} pages, ${kb(written.sizeOf('strategy-pages.json'))}`);
  console.log(`task-pages.json      ${data.taskPages.pages.length} pages, ${kb(written.sizeOf('task-pages.json'))}`);
  console.log(`README.md            written, ${kb(written.sizeOf('README.md'))}`);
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
