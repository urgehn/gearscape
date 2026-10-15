// Cuts every file under test/fixtures/travel/ from the saved wiki data of stages 2a and 3a and of
// Getting there (section 2 of each plan): sixteen gear-table pages whole, whose sections about
// getting there and whose location lists the readers of src/shared/travel are tested on; five
// Slayer task pages whole, whose location tables they are tested on; the place pages, monster
// pages, spells and source pages of question Q1 of the Getting there plan; and the pages and spell
// rows of travel-stand-ins.mjs, written for the tests under invented titles. The fixtures are
// committed; run this only to re-cut them:
//
//   node scripts/fixtures/cut-travel-fixtures.mjs --saved <dir> [--out <dir>]
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout); --out
// defaults to test/fixtures/travel. Nothing is fetched. The cut is deterministic: pages keep the
// order of the saved answers, and a second run changes no byte.
//
// The answers of Q1 were saved on 2026-10-15. Each of its files takes the saved answers where
// they are there; a copy of the saved data without them gives the pages of travel-stand-ins.mjs
// instead, and the README says which. The stand-ins are written in any case, into
// stand-in-pages.json and stand-in-spells.json: they hold shapes of a page (a "Getting there" or
// "Travel" heading, a LocLine without a link) that the tests of the readers keep.
//
// The task pages of test/fixtures/slayer/task-pages.json (Basilisks and Blue dragons among them),
// the golden pages of test/fixtures/setup/pages and slayer/pages, and the page Boss of
// test/fixtures/setup/boss.wiki.txt are read where they lie; they are not copied here.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normaliseMonsterRows } from '../../src/shared/bosses/monsters.js';
import { isTaskMonster } from '../../src/shared/slayer/catalogue.js';
import { parseLocationTables } from '../../src/shared/travel/places.js';
import { parseWays, transportSection } from '../../src/shared/travel/sections.js';
import { SPELL_QUERY } from '../data/fetch-getting-there.mjs';
import { loadSaved, savedRoot } from '../data/saved.mjs';
import { megabytes, withReadme, writeFiles } from './cut-setup-fixtures.mjs';
import { MONSTER_PAGES, PLACE_PAGES, SOURCE_PAGES, SPELL_ROWS, STAND_IN_TIMESTAMP } from './travel-stand-ins.mjs';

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
  ['Slayer task/Monkeys', 'Marim and its gates under the heading of Monkey Archer, read with the place page of Marim (the code CLR of a golden line)'],
];

// The pages of Q1 the fixtures take once they are saved (plan task 2, behaviour 5). The places of
// the Blue dragons task are added from its task page.
const PLACE_TITLES = [
  'Taverley Dungeon', 'Fremennik Slayer Dungeon', 'Slayer Tower', 'Catacombs of Kourend', 'Kalphite Lair', 'Karuulm Slayer Dungeon',
  'God Wars Dungeon', 'Stronghold Slayer Cave', "Jormungand's Prison", 'Waterbirth Island Dungeon', 'Ungael', 'Marim',
];
const MONSTER_CATEGORY = 'Cockatrice';
const MONSTER_TITLES = ['Rockslug', 'Killerwatt', 'Baby blue dragon', 'Brutal blue dragon'];
const SOURCE_TITLES = [
  'Fairy rings', 'Spirit tree', 'Gnome glider', 'Minigame Teleport', 'Konar quo Maten', 'Ring of shadows', "Drakan's medallion", "Xeric's talisman", "Rada's blessing",
];
// The saved page that stands first among the sources, whatever else is saved.
const UNLOCKABLE = 'Unlockable content';

// When the saved answers were fetched, by the dates of the saved files.
const FETCHED = { gearPages: '2026-10-13', taskPages: '2026-10-13', unlockable: '2026-10-12' };

// The pages of fetched answers that carry one of `titles`, as the answers hold them and in their
// order, each once (two titles of the list can lead to one page, fetched in two batches). A title
// the answers do not have, or have without text, stops the cut.
function pick(answers, titles, what) {
  const seen = new Set();
  const once = (page) => !seen.has(page.title) && Boolean(seen.add(page.title));
  const pages = answers.flatMap((answer) => answer.query.pages).filter((page) => titles.includes(page.title) && once(page));
  const missing = titles.filter((title) => !pages.some((page) => page.title === title && typeof page.revisions?.[0]?.slots?.main?.content === 'string'));
  if (missing.length > 0) throw new Error(`the saved data has no ${what} "${missing.join('", "')}"`);
  return pages;
}

// As pick(), for titles the wiki may have normalised or redirected: each title is followed to its
// page. → the pages in the order of the answers, each once.
function pickVia(answers, titles, what) {
  const hops = new Map(answers.flatMap((answer) => [...(answer.query.normalized ?? []), ...(answer.query.redirects ?? [])]).map(({ from, to }) => [from, to]));
  const own = titles.map((title) => {
    let at = title;
    for (let hop = 0; hop < 5 && hops.has(at); hop += 1) at = hops.get(at);
    return at;
  });
  return pick(answers, [...new Set(own)], what);
}

// A page in the shape of a fetched answer.
const answerPage = ({ title, content }, i, { revid = null, timestamp = null } = {}) => ({
  ...(revid === null ? {} : { pageid: 900001 + i }),
  ns: 0,
  title,
  revisions: [{ ...(revid === null ? {} : { revid, parentid: revid - 1 }), ...(timestamp === null ? {} : { timestamp }), slots: { main: { contentmodel: 'wikitext', contentformat: 'text/x-wiki', content } } }],
});
const standIns = (pages, first) => pages.map((page, i) => answerPage(page, first + i, { revid: 900101 + first + i, timestamp: STAND_IN_TIMESTAMP }));

// The link targets of the travel sections of pages, first letter in capitals.
function travelLinks(pages) {
  return new Set(pages.flatMap((page) => {
    const section = transportSection(page.revisions[0].slots.main.content);
    if (section === null) return [];
    const { lead, ways } = parseWays(section.body);
    return [...lead, ...ways].flatMap((way) => way.parts.flatMap((part) => part.refs))
      .filter((ref) => ref.kind === 'link')
      .map((ref) => `${ref.target[0].toUpperCase()}${ref.target.slice(1)}`);
  }));
}

export function cut(saved) {
  const strategyPages = pick(saved.fetched.gearPages, STRATEGY_PAGES.map(([title]) => title), 'gear-table page');
  const taskPages = pick(saved.fetched.taskPages, TASK_PAGES.map(([title]) => title), 'task page');

  // Q1, file by file: the saved answers where there are some, else the stand-ins.
  const pagesSaved = saved.fetched.travelPages !== null;
  let places = standIns(PLACE_PAGES, 0);
  let monsters = standIns(MONSTER_PAGES, 10);
  if (pagesSaved) {
    const blue = saved.taskPages.get('Slayer task/Blue dragons')?.content ?? '';
    const bluePlaces = parseLocationTables(blue).map((row) => row.page).filter((page) => typeof page === 'string');
    places = pickVia(saved.fetched.travelPages, [...PLACE_TITLES, ...bluePlaces], 'place page');
    const ofCategory = normaliseMonsterRows(saved.monsterRows).rows
      .filter((row) => row.categories.some((category) => category.toLowerCase() === MONSTER_CATEGORY.toLowerCase()) && isTaskMonster(row))
      .map((row) => row.page);
    monsters = pickVia(saved.fetched.travelPages, [...new Set([...ofCategory, ...MONSTER_TITLES])], 'monster page');
  }
  const spellsSaved = saved.spellRows !== null;
  const named = travelLinks(strategyPages);
  const spells = { bucketQuery: SPELL_QUERY, bucket: spellsSaved ? saved.spellRows.filter((row) => named.has(row.page_name)) : [...SPELL_ROWS] };
  const sourcesSaved = saved.fetched.travelSources !== null;
  const unlockable = answerPage({ title: UNLOCKABLE, content: saved.unlockable }, 0);
  const sources = [unlockable, ...(sourcesSaved ? pickVia([saved.fetched.travelSources], SOURCE_TITLES, 'source page') : standIns(SOURCE_PAGES, 20))];

  return {
    strategyPages: { pages: strategyPages },
    taskPages: { pages: taskPages },
    placePages: { pages: places },
    monsterPages: { pages: monsters },
    spells,
    sourcePages: { pages: sources },
    standInPages: { pages: [...standIns(PLACE_PAGES, 0), ...standIns(MONSTER_PAGES, 10), ...standIns(SOURCE_PAGES, 20)] },
    standInSpells: { bucketQuery: SPELL_QUERY, bucket: [...SPELL_ROWS] },
    saved: { pages: pagesSaved, spells: spellsSaved, sources: sourcesSaved },
  };
}

// --- Files ----------------------------------------------------------------------------------

// A MediaWiki answer as a file: the answer's own keys, one page on a line.
function answerFile(query) {
  const lists = Object.entries(query).map(([key, rows]) => `    ${JSON.stringify(key)}: [\n${rows.map((row) => `      ${JSON.stringify(row)}`).join(',\n')}\n    ]`);
  return `{\n  "batchcomplete": true,\n  "query": {\n${lists.join(',\n')}\n  }\n}\n`;
}

// A bucket answer as a file: one row on a line.
const bucketFile = ({ bucketQuery, bucket }) => `{\n  "bucketQuery": ${JSON.stringify(bucketQuery)},\n  "bucket": [\n${bucket.map((row) => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]\n}\n`;

const tableOf = (listed, pages) => listed.map(([title, why]) => {
  const page = pages.find((each) => each.title === title);
  return `| ${title} | ${page.revisions[0].timestamp} | ${why} |`;
});
const titlesOf = (pages) => pages.map((page) => page.title).join(', ');

// The README's words for a file of Q1 cut from a copy of the saved data without its answers, and
// for the two files of stand-ins, which every cut writes.
const WHY = 'because the answers of question Q1 of the Getting there plan are not saved in the copy this cut was made from. Nothing in them is copied from the wiki';
const STAND_IN = `written for the tests under invented titles, in the shapes of the plan's section 2.2, ${WHY}. Their links name real places and transports; the pages, their ids, revisions and times are made up (\`scripts/fixtures/travel-stand-ins.mjs\`). A cut from a copy that holds the answers takes the saved pages instead`;
const STAND_IN_ROWS = `written for the tests under invented titles, ${WHY}; the books are values the wiki uses, and the shape of \`json\` is a guess (\`scripts/fixtures/travel-stand-ins.mjs\`). A cut from a copy that holds the answers takes the saved rows instead`;
const STAND_IN_FILE = 'written for the tests under invented titles ("Test Dungeon", "Testmonster", "Test ring"), in the shapes of the plan\'s section 2.2. Nothing in them is copied from the wiki: their links name real places and transports, and the pages, their ids, revisions and times are made up (`scripts/fixtures/travel-stand-ins.mjs`). Every cut writes them, whether or not the answers of question Q1 are saved, since they keep shapes the tests of the readers are written on: a "Getting there" and a "Travel" heading, headings inside a section, a LocLine without a link, a Slayer master\'s table in a column "Locations"';

function readme(data, size) {
  const { saved } = data;
  return `# Travel fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0, except the pages
written for the tests that this README names. Every page from the wiki is cut from answers that
were saved; no test fetches anything. Do not edit a file by hand. To cut them again from the saved
copy, which lies outside the repository:

    node scripts/fixtures/cut-travel-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds ${size}. \`test/shared/travel/fixtures.test.js\` keeps it under 1.00 MB.

**Nothing here is account data.** The files hold wiki pages, pages written for the tests and
bucket rows of spells, and nothing else. None of it is from a player's RuneLite folder, and no file
has a field for an account name, a bank or an inventory; a test checks that. The accounts of the
tests are invented in the tests themselves.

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

## place-pages.json

${data.placePages.pages.length} place pages whose travel sections the tests read, in the same shape with revision ids: ${titlesOf(data.placePages.pages)}.
${saved.pages ? 'Cut from the saved answers `getting-there/data/pages_*.json` of R3 (question Q1 of the Getting there plan, fetched 2026-10-15), in their order, each page once: the places of the plan\'s task 2, behaviour 5, and every place of the Blue dragons task of `test/fixtures/slayer/task-pages.json`.' : `These are ${STAND_IN}: Taverley Dungeon, Fremennik Slayer Dungeon, Slayer Tower and the other places of the plan's task 2, behaviour 5.`}

## monster-pages.json

${data.monsterPages.pages.length} monster pages whose \`{{LocLine}}\` templates the tests read, in the same shape: ${titlesOf(data.monsterPages.pages)}.
${saved.pages ? 'Cut from the saved answers `getting-there/data/pages_*.json` of R3: the monster pages of the Cockatrice category (Bloodthirsty Cockathrice, a monster of a Leagues event, among them), Rockslug, Killerwatt, Baby blue dragon and Brutal blue dragon.' : `These are ${STAND_IN}: the Cockatrice and the other monster pages of its category, Rockslug, Killerwatt, Baby blue dragon and Brutal blue dragon.`}

## spells.json

${data.spells.bucket.length} rows of the \`infobox_spell\` bucket in the fields R1 selects (\`page_name\`, \`page_name_sub\`, \`spellbook\`, \`json\`), in a bucket answer:
${saved.spells ? 'the rows of the saved answer `getting-there/data/spells_0.json` of R1 whose page the travel sections of strategy-pages.json link.' : `rows ${STAND_IN_ROWS}: the rows of the spells the strategy fixtures name.`}

## sources.json

${data.sourcePages.pages.length} pages that say what a transport needs, in the same shape: ${titlesOf(data.sourcePages.pages)}.
"Unlockable content" is the page as it was saved on ${FETCHED.unlockable} (\`getting-there/data/unlockable.wiki\`, copied from the planning
session's \`progress-research-7k2/unlockable.wiki\`), whole and without revision data: \`revid\` and \`timestamp\` are \`null\`.
${saved.sources ? 'The others are cut from the saved answer `getting-there/data/sources_0.json` of R2; "Fairy rings" was asked for and redirects to "Fairy ring".' : `The others are pages ${STAND_IN}: Fairy rings, Spirit tree, Konar quo Maten, the Ring of shadows and the other sources of the plan's task 2, behaviour 5.`}

## stand-in-pages.json

${data.standInPages.pages.length} pages ${STAND_IN_FILE}. In the shape of a MediaWiki answer with revision ids: ${titlesOf(data.standInPages.pages)}.

## stand-in-spells.json

${data.standInSpells.bucket.length} rows of the \`infobox_spell\` bucket in the fields R1 selects, written for the tests under invented titles (${data.standInSpells.bucket.map((row) => row.page_name).join(', ')}): the books are values the wiki uses, and the shape of \`json\` is the guess made before R1 was saved (\`scripts/fixtures/travel-stand-ins.mjs\`).
`;
}

function write(outDir, data) {
  const files = withReadme([
    ['strategy-pages.json', answerFile(data.strategyPages)],
    ['task-pages.json', answerFile(data.taskPages)],
    ['place-pages.json', answerFile(data.placePages)],
    ['monster-pages.json', answerFile(data.monsterPages)],
    ['spells.json', bucketFile(data.spells)],
    ['sources.json', answerFile(data.sourcePages)],
    ['stand-in-pages.json', answerFile(data.standInPages)],
    ['stand-in-spells.json', bucketFile(data.standInSpells)],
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
  const from = (isSaved) => (isSaved ? 'saved' : 'stand-ins');
  console.log(`strategy-pages.json  ${data.strategyPages.pages.length} pages, ${kb(written.sizeOf('strategy-pages.json'))}`);
  console.log(`task-pages.json      ${data.taskPages.pages.length} pages, ${kb(written.sizeOf('task-pages.json'))}`);
  console.log(`place-pages.json     ${data.placePages.pages.length} pages (${from(data.saved.pages)}), ${kb(written.sizeOf('place-pages.json'))}`);
  console.log(`monster-pages.json   ${data.monsterPages.pages.length} pages (${from(data.saved.pages)}), ${kb(written.sizeOf('monster-pages.json'))}`);
  console.log(`spells.json          ${data.spells.bucket.length} rows (${from(data.saved.spells)}), ${kb(written.sizeOf('spells.json'))}`);
  console.log(`sources.json         ${data.sourcePages.pages.length} pages (Unlockable content saved, the rest ${from(data.saved.sources)}), ${kb(written.sizeOf('sources.json'))}`);
  console.log(`stand-in-pages.json  ${data.standInPages.pages.length} pages (invented), ${kb(written.sizeOf('stand-in-pages.json'))}`);
  console.log(`stand-in-spells.json ${data.standInSpells.bucket.length} rows (invented), ${kb(written.sizeOf('stand-in-spells.json'))}`);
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
