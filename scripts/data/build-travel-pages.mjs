// Writes src/shared/data/travel-pages.json, the titles of the wiki pages the dataset
// travel-pages holds (Getting there, D18), from the saved wiki data:
//
//   node scripts/data/build-travel-pages.mjs --saved <dir> [--check]
//
//   places        the page of every Boss page Location or Minigame line, and of every task
//                 table's location cell (the first link of each)
//   monsterPages  every monster page the row "Killing" of the Slayer view offers: the monster
//                 pages of every entry of the Slayer catalogue
//   konarAreas    Konar's areas, the links of the column of her locations, once her page is
//                 saved (question Q1, R2); none until then
//   goneMonsterPages  the monster pages of the catalogue whose saved text (R3) carries the
//                 banner Gone in its lead (goneOf): left out of monsterPages, so neither the
//                 dataset asks for them nor the row "Killing" offers them (review of 2026-10-15,
//                 finding 15); none while the monster pages are not saved
//
// Each list sorted, each title once, at most 1,500 titles in the three lists asked for. The list is generated: never
// edit the file by hand. A second run on the same data changes no byte but `generatedAt`; with
// --check nothing is written, and a list that differs from the file exits 1. Nothing is fetched.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBossPage } from '../../src/shared/bosses/bossPage.js';
import { wikiTables } from '../../src/shared/bosses/wikiTable.js';
import { validateTravelPages } from '../../src/shared/data/validate.js';
import { plainText, stripInert, topLevel } from '../../src/shared/setup/wikitext.js';
import { notInGameOf, parseLocationTables } from '../../src/shared/travel/places.js';
import { loadSaved, savedRoot } from './saved.mjs';
import { readTables } from './validate-curated.mjs';
import { readSlayerTables, savedCatalogue } from './validate-slayer.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TABLE_FILE = path.resolve(HERE, '../../src/shared/data/travel-pages.json');
// The page of Konar's assignments, one of the sources of R2.
export const KONAR_PAGE = 'Konar quo Maten';
const LISTS = ['places', 'monsterPages', 'konarAreas', 'goneMonsterPages'];
const USAGE = 'usage: node scripts/data/build-travel-pages.mjs --saved <dir> [--check]';

const FOOTNOTES = /<ref\b[^<>]*\/>|<ref\b[^<>]*>[\s\S]*?<\/ref\s*>/gi;
// A link into another namespace names no page of a place.
const OTHER_NAMESPACE = /^\s*[a-z ]+\s*:/i;

// Code-unit order: the same on every machine, whatever its locale.
const byCodeUnits = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sortedSet = (titles) => [...new Set(titles)].sort(byCodeUnits);
const isText = (value) => typeof value === 'string' && value.trim() !== '';

// A title as the wiki keeps it: '_' as a space, single spaces, the first letter in capitals.
function titleOf(page) {
  const title = String(page).replaceAll('_', ' ').replace(/\s+/g, ' ').trim();
  return title === '' ? '' : `${title[0].toUpperCase()}${title.slice(1)}`;
}

// A header of the column of her locations: "Location(s)" as a word of its own, as the page
// fetched by R2 writes it ("Possible locations").
const LOCATION_HEADER = /(^|\s)locations?$/;

// wikitext: Konar's page. → [title]: every page the column of her locations links (a column
// whose header ends in the word "Location" or "Locations"), in no other column or table and in no
// footnote, sorted, each once.
export function konarAreasOf(wikitext) {
  if (typeof wikitext !== 'string') return [];
  const areas = wikiTables(stripInert(wikitext)).flatMap((table) => {
    const column = table.headers.findIndex((header) => LOCATION_HEADER.test(plainText(header).trim().toLowerCase()));
    if (column < 0) return [];
    // A row whose one cell spans the column of the monster and that of the locations (the row of
    // totals at the foot of her table) is no assignment.
    const assignments = table.rows.filter((cells) => column === 0 || cells[0] !== cells[column]);
    return assignments.flatMap((cells) => topLevel(String(cells[column] ?? '').replace(FOOTNOTES, ''))
      .filter((piece) => piece.kind === 'link' && !OTHER_NAMESPACE.test(piece.target))
      .map((piece) => titleOf(plainText(piece.target.split('#')[0]))));
  });
  return sortedSet(areas.filter(isText));
}

// The reasons notInGameOf gives a monster page that is left out, each with the words of the wiki
// that back it on the page's lead (review of 2026-10-15 after Q1, finding 5: the PvM Arena's
// bosses "used for the 2014 and 2015 Clan Cups", Definitely Not Dusk "accessible during the Raging
// Echoes League and Demonic Pacts League"); null where a banner of the page is the evidence itself.
export const NOT_IN_GAME = Object.freeze({
  gone: null,
  deadman: null,
  'pvm-arena': 'used for the 2014 and 2015 Clan Cups',
  'nightmare-zone': 'the Nightmare Zone',
  league: 'accessible during the Raging Echoes League and Demonic Pacts League',
});
const quoteKey = (text) => String(text ?? '').toLowerCase().replace(/\s+/g, '');
const leadText = (wikitext) => {
  const text = stripInert(String(wikitext ?? ''));
  const heading = text.search(/^=+[^=\n]+=+\s*$/m);
  return heading < 0 ? text : text.slice(0, heading);
};

// bossWikitext: the page Boss. taskPages: [{ title, content }], every task page with its text.
// entries: [{ category, taskPage: title|null, monsterPages: [title] }], the entries of the Slayer
// catalogue. konarText: Konar's page, or null while it is not saved. monsterTexts: Map<title,
// wikitext> of the saved monster pages (R3), a page also under every title that led to it, or null
// while they are not saved. generatedAt: the day.
// → { table: travel-pages.json, counts }
//   counts: { bossPlaces, taskPlaces, taskPages, taskPagesWithTable, places, konarAreas (null
//   without her page), entries, entriesWithTable, entriesWithoutTable, monsterPages,
//   monsterPagesWithTable, monsterPagesWithoutTable, goneMonsterPages, total }; entries counts the
//   entries that offer a monster page, "with table" those whose task page has a location table;
//   the monster pages are those asked for, without the pages that are gone; total counts the three
//   lists asked for.
export function travelPageList({ bossWikitext, taskPages, entries, konarText = null, monsterTexts = null, generatedAt }) {
  const bossPlaces = parseBossPage(bossWikitext).flatMap((row) => row.locations.map((line) => line.page)).filter(isText).map(titleOf);

  const withTable = new Set();
  const taskPlaces = (taskPages ?? []).flatMap(({ title, content }) => {
    const rows = typeof content === 'string' ? parseLocationTables(content) : [];
    if (rows.length > 0) withTable.add(title);
    return rows.map((row) => row.page).filter(isText).map(titleOf);
  });

  const offering = (entries ?? []).filter((entry) => (entry.monsterPages ?? []).length > 0);
  const tabled = (entry) => withTable.has(entry.taskPage);
  const textOf = (title) => (monsterTexts instanceof Map ? monsterTexts.get(title)?.content ?? monsterTexts.get(title) ?? null : null);
  // Why a monster page is left out (notInGameOf: the banner Gone, a Deadman page, a copy of the PvM
  // Arena, of the Nightmare Zone or of a League; review of 2026-10-15 after Q1, finding 5), or null.
  const whyOut = (title) => notInGameOf({ title, content: typeof textOf(title) === 'string' ? textOf(title) : null });
  const isGone = (title) => whyOut(title) !== null;
  const offered = (list) => sortedSet(list.flatMap((entry) => entry.monsterPages).filter(isText).map(titleOf));
  const pagesOf = (list) => offered(list).filter((title) => !isGone(title));
  const konarAreas = konarText === null ? null : konarAreasOf(konarText);

  const table = {
    generatedAt,
    places: sortedSet([...bossPlaces, ...taskPlaces]),
    monsterPages: pagesOf(offering),
    konarAreas: konarAreas ?? [],
    goneMonsterPages: offered(offering).filter(isGone),
  };
  // Each page a rule leaves out, by its rule, and those whose lead does not say what the rule's
  // words in NOT_IN_GAME say.
  const notInGame = Object.fromEntries(Object.keys(NOT_IN_GAME).map((why) => [why, 0]));
  const unbacked = [];
  for (const title of table.goneMonsterPages) {
    const why = whyOut(title);
    notInGame[why] += 1;
    const words = NOT_IN_GAME[why];
    if (words !== null && !quoteKey(plainText(leadText(textOf(title)))).includes(quoteKey(words))) unbacked.push(`${title}: its lead does not say "${words}"`);
  }
  return {
    table,
    counts: {
      notInGame,
      unbacked,
      bossPlaces: new Set(bossPlaces).size,
      taskPlaces: new Set(taskPlaces).size,
      taskPages: (taskPages ?? []).filter(({ content }) => typeof content === 'string').length,
      taskPagesWithTable: withTable.size,
      places: table.places.length,
      konarAreas: konarAreas === null ? null : konarAreas.length,
      entries: offering.length,
      entriesWithTable: offering.filter(tabled).length,
      entriesWithoutTable: offering.filter((entry) => !tabled(entry)).length,
      monsterPages: table.monsterPages.length,
      monsterPagesWithTable: pagesOf(offering.filter(tabled)).length,
      monsterPagesWithoutTable: pagesOf(offering.filter((entry) => !tabled(entry))).length,
      goneMonsterPages: table.goneMonsterPages.length,
      total: table.places.length + table.monsterPages.length + table.konarAreas.length,
    },
  };
}

// The file: one title on a line, LF line ends, a final line end.
export const tableText = (table) => `${JSON.stringify(table, null, 2)}\n`;

// → [string]: how the lists of `built` differ from those of `existing`, list by list; the date
// is no difference. [] when they are the same.
export function differences(built, existing) {
  return LISTS.flatMap((list) => {
    const ours = Array.isArray(built?.[list]) ? built[list] : [];
    const theirs = Array.isArray(existing?.[list]) ? existing[list] : [];
    const added = ours.filter((title) => !theirs.includes(title));
    const gone = theirs.filter((title) => !ours.includes(title));
    const lines = [];
    if (added.length > 0) lines.push(`${list}: ${added.length} in the data and not in the file: ${added.join(', ')}`);
    if (gone.length > 0) lines.push(`${list}: ${gone.length} in the file and not in the data: ${gone.join(', ')}`);
    if (lines.length === 0 && JSON.stringify(ours) !== JSON.stringify(theirs)) lines.push(`${list}: the same titles in another order`);
    return lines;
  });
}

// data: what travelPageList() takes. file: the table's file. check: compare and write nothing.
// log: where the lines go. → the exit code: 0, or 1 for a difference (check) or a list the
// validator refuses (then nothing is written).
export function writeTravelPages({ data, file = TABLE_FILE, check = false, log = console.log }) {
  const { table, counts } = travelPageList(data);
  log(`places: ${counts.places} (Boss page ${counts.bossPlaces}, task tables ${counts.taskPlaces}, from ${counts.taskPagesWithTable} of ${counts.taskPages} task pages with a location table)`);
  log(counts.konarAreas === null ? `Konar's areas: none, her page "${KONAR_PAGE}" is not saved` : `Konar's areas: ${counts.konarAreas} from her page`);
  log(`monster pages: ${counts.monsterPages} of ${counts.entries} entries; ${counts.monsterPagesWithTable} of the ${counts.entriesWithTable} entries with a task table, ${counts.monsterPagesWithoutTable} of the ${counts.entriesWithoutTable} without one`);
  log(`monster pages of no main-game place, left out: ${counts.goneMonsterPages} (${Object.entries(counts.notInGame).map(([why, n]) => `${why} ${n}`).join(', ')})`);
  log(`titles in all: ${counts.total}`);

  const problems = [...validateTravelPages(table), ...counts.unbacked];
  if (problems.length > 0) {
    for (const problem of problems) log(`problem: ${problem}`);
    return 1;
  }
  if (!check) {
    writeFileSync(file, tableText(table));
    log(`written to ${file}`);
    return 0;
  }
  let existing = null;
  try {
    existing = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    log(`${file} is missing or no JSON`);
    return 1;
  }
  const lines = differences(table, existing);
  for (const line of lines) log(line);
  log(lines.length === 0 ? 'the file holds the lists of the data' : 'the file differs from the data');
  return lines.length === 0 ? 0 : 1;
}

// saved: from loadSaved(). → what travelPageList() takes, but the day.
export function savedTravelData(saved) {
  const { catalogue } = savedCatalogue(saved, { ...readTables(), ...readSlayerTables() });
  const entries = catalogue.categories.map((category) => {
    const entry = catalogue.entry(category);
    return { category, taskPage: entry.taskPage, monsterPages: entry.monsterPages.map((monster) => monster.page) };
  });
  const taskPages = saved.taskTitles.map((title) => ({ title, content: (saved.taskPages.get(title) ?? saved.pages.get(title))?.content ?? null }));
  return {
    bossWikitext: saved.bossWikitext,
    taskPages,
    entries,
    konarText: saved.travelSources?.get(KONAR_PAGE)?.content ?? null,
    monsterTexts: saved.travelPageTexts ?? null,
  };
}

function main(argv) {
  const root = savedRoot(argv);
  for (const [i, arg] of argv.entries()) {
    if (arg === '--saved' || argv[i - 1] === '--saved' || arg === '--check') continue;
    throw new Error(`${USAGE}\nunknown argument: ${arg}`);
  }
  const data = { ...savedTravelData(loadSaved(root)), generatedAt: new Date().toISOString().slice(0, 10) };
  process.exitCode = writeTravelPages({ data, check: argv.includes('--check') });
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
