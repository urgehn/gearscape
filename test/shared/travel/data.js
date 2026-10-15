// Test data of Getting there: reads the fixtures under test/fixtures/travel (cut from saved wiki
// data by scripts/fixtures/cut-travel-fixtures.mjs) and hands every page the travel tests read
// as { title, revid, timestamp, content }, frozen: the sixteen gear-table pages and six task
// pages of that folder, its place, monster and source pages and its spell rows, the task pages of
// test/fixtures/slayer/task-pages.json and the golden pages of the Setup Advisor. Every value is
// built on first use and only once. For the route tests it also holds the shipped table of
// transport methods and an item index that knows the transport items the fixture ways name.
//
// The place pages, the monster pages, the spell rows and the source pages are those the answers of
// question Q1 of the plan saved (2026-10-15). The pages and spell rows written for the tests under
// invented titles ("Test Dungeon", "Testmonster", "Test ring", "Test Teleport") before Q1 was
// answered stand apart, in stand-in-pages.json and stand-in-spells.json, for the tests of shapes the
// saved pages do not show; the README of the folder says so.
//
// The file stays importable under plain Node: fixtures are read with readFileSync, and nothing
// here imports a JSON file or vitest.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWikiItemIndex, normaliseItemRows } from '../../../src/shared/items/wikiIndex.js';
import { buildTransportIndex } from '../../../src/shared/travel/transports.js';
import { GOLDEN, SLAYER_GOLDEN, aliases, equipment, itemRows, mapping, rawPage, slayerRawPage, taskPages } from '../setup/data.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/travel');
const TABLES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src/shared/data');

// The pages of strategy-pages.json and of task-pages.json, in the order of the files, which is
// that of the saved answers.
export const STRATEGY_TITLES = Object.freeze([
  'Barrows/Strategies', 'Corporeal Beast/Strategies', 'Callisto/Strategies', 'Cerberus/Strategies',
  'Demonic gorilla/Strategies', 'Abyssal Sire/Strategies', 'Chaos Elemental/Strategies', 'King Black Dragon/Strategies',
  'Kalphite Queen/Strategies', 'Sarachnis/Strategies', "Phosani's Nightmare/Strategies", 'Royal Titans/Strategies',
  'Slayer task/Dark beast', 'Slayer task/Drakes', 'Vardorvis/Strategies', 'Zalcano/Strategies',
]);
export const TASK_TITLES = Object.freeze([
  'Slayer task/Hellhounds', 'Slayer task/Elves', 'Slayer task/Kalphites', 'Slayer task/Lizardmen', 'Slayer task/Monkeys', 'Slayer task/Pyrefiends',
]);
// The pages of place-pages.json, monster-pages.json and sources.json, and the spells of
// spells.json, in the order of the files (the order of the saved answers).
export const PLACE_TITLES = Object.freeze([
  'Catacombs of Kourend', 'Corsair Cove Dungeon', 'Fremennik Slayer Dungeon', 'God Wars Dungeon', 'Dragon Nest', 'Kalphite Lair',
  "Heroes' Guild", 'Karuulm Slayer Dungeon', "Jormungand's Prison", 'Isle of Souls Dungeon', 'Marim', 'Ogre Enclave', 'Slayer Tower',
  'Taverley Dungeon', 'Stronghold Slayer Cave', 'Ruins of Tapoyauik', 'Waterbirth Island Dungeon', 'Ungael',
]);
export const MONSTER_TITLES = Object.freeze([
  'Baby blue dragon', 'Brutal blue dragon', 'Bloodthirsty Cockathrice', 'Cockatrice', 'Cockathrice', 'Killerwatt', 'Moonlight Cockatrice', 'Rockslug',
]);
export const SOURCE_TITLES = Object.freeze([
  'Unlockable content', 'Spirit tree', 'Fairy ring', 'Gnome glider', "Xeric's talisman", 'Minigame Teleport', "Drakan's medallion",
  'Konar quo Maten', "Rada's blessing", 'Ring of shadows',
]);
export const SPELL_NAMES = Object.freeze(['Ghorrock Teleport', 'Kharyrll Teleport', 'Annakarl Teleport', 'Barrows Teleport', 'Minigame Teleport', 'Battlefront Teleport']);
// The pages and spell rows written for the tests (stand-in-pages.json, stand-in-spells.json).
export const STAND_IN_PLACE_TITLES = Object.freeze(['Test Dungeon', 'Test Cave', 'Test Tower']);
export const STAND_IN_MONSTER_TITLES = Object.freeze(['Testmonster', 'Baby testmonster']);
export const STAND_IN_SOURCE_TITLES = Object.freeze(['Test ring', 'Test transport system', 'Test slayer master']);
export const STAND_IN_SPELL_NAMES = Object.freeze(['Test Teleport', 'Test Ancient Teleport']);

const built = new Map();

function once(key, build) {
  if (!built.has(key)) built.set(key, build());
  return built.get(key);
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

// The pages of a fixture file that is a MediaWiki answer, each as { title, revid, timestamp,
// content }. The answers were fetched without revision ids, so revid is null.
const answerPages = (file) => once(file, () => deepFreeze(JSON.parse(readFileSync(path.join(DIR, file), 'utf8')).query.pages.map((page) => {
  const [revision] = page.revisions;
  return { title: page.title, revid: revision.revid ?? null, timestamp: revision.timestamp ?? null, content: revision.slots.main.content };
})));

// → [{ title, revid, timestamp, content }]: the sixteen gear-table pages, in STRATEGY_TITLES order.
export const strategyPages = () => answerPages('strategy-pages.json');
// → [{ title, revid, timestamp, content }]: the six task pages, in TASK_TITLES order.
export const travelTaskPages = () => answerPages('task-pages.json');
// → [{ title, revid, timestamp, content }]: the place pages, in PLACE_TITLES order.
export const placePages = () => answerPages('place-pages.json');
// → [{ title, revid, timestamp, content }]: the monster pages, in MONSTER_TITLES order.
export const travelMonsterPages = () => answerPages('monster-pages.json');
// → [{ title, revid, timestamp, content }]: the pages that say what a transport needs, in
// SOURCE_TITLES order; "Unlockable content" first, without revid and timestamp.
export const sourcePages = () => answerPages('sources.json');
// → [{ page_name, page_name_sub, spellbook, json }]: the rows of the infobox_spell bucket.
export const spellRows = () => once('spells.json', () => deepFreeze(JSON.parse(readFileSync(path.join(DIR, 'spells.json'), 'utf8')).bucket));

// The pages written for the tests: → [{ title, revid, timestamp, content }] in the order of their
// STAND_IN_*_TITLES.
const standInPages = () => answerPages('stand-in-pages.json');
const standInsOf = (titles) => once(`stand-ins ${titles.join('|')}`, () => deepFreeze(titles.map((title) => standInPages().find((page) => page.title === title))));
export const standInPlacePages = () => standInsOf(STAND_IN_PLACE_TITLES);
export const standInMonsterPages = () => standInsOf(STAND_IN_MONSTER_TITLES);
export const standInSourcePages = () => standInsOf(STAND_IN_SOURCE_TITLES);
// → the spell rows written for the tests, in STAND_IN_SPELL_NAMES order.
export const standInSpellRows = () => once('stand-in-spells.json', () => deepFreeze(JSON.parse(readFileSync(path.join(DIR, 'stand-in-spells.json'), 'utf8')).bucket));

// → { title, revid, timestamp, content } of any page the travel tests read: a page of this folder
// (a gear-table, task, place, monster or source page, or one written for the tests), a task page of
// the Slayer fixtures, or a golden page. Throws for a title none of them holds.
export function travelPage(title) {
  const page = [...strategyPages(), ...travelTaskPages(), ...placePages(), ...travelMonsterPages(), ...sourcePages(), ...standInPages(), ...taskPages()].find((each) => each.title === title)
    ?? (GOLDEN.includes(title) ? rawPage(title) : SLAYER_GOLDEN.includes(title) ? slayerRawPage(title) : null);
  if (page === null) throw new Error(`no fixture holds the page "${title}"`);
  return page;
}

// → the wikitext of one of those pages.
export const travelText = (title) => travelPage(title).content;

// → the shipped table of transport methods (src/shared/data/transports.json), frozen.
export const transportTable = () => once('transports', () => deepFreeze(JSON.parse(readFileSync(path.join(TABLES_DIR, 'transports.json'), 'utf8'))));

// The transport items the ways of the fixtures name that the item slice of the Setup Advisor
// does not hold, as bucket rows of the app's own making (the ids are the game's): the item
// index of the travel tests is that slice with these rows added.
const bucketRow = (page, name, id, sub = page) => ({ page_name: page, page_name_sub: sub, item_name: name, item_id: [String(id)], default_version: true, tradeable: false });
const TRAVEL_ITEMS = Object.freeze([
  bucketRow("Drakan's medallion", "Drakan's medallion", 22400),
  bucketRow("Xeric's talisman", "Xeric's talisman", 13393),
  bucketRow('Dramen staff', 'Dramen staff', 772),
  bucketRow('Barrows teleport (tablet)', 'Barrows teleport', 19629),
  bucketRow("Kharedst's memoirs", "Kharedst's memoirs", 21760),
  bucketRow('Annakarl teleport (tablet)', 'Annakarl teleport', 12775),
  bucketRow('Ninja monkey greegree (small)', 'Ninja monkey greegree', 4024),
  bucketRow('Ninja monkey greegree (medium)', 'Ninja monkey greegree', 4025),
  bucketRow('Kruk monkey greegree', 'Kruk monkey greegree', 19525),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => bucketRow('Games necklace', `Games necklace(${n})`, 3869 - 2 * n, `Games necklace#${n}`)),
]);
// Their ids, by name, for the banks of the tests.
export const TRAVEL_IDS = Object.freeze({
  drakansMedallion: 22400,
  xericsTalisman: 13393,
  dramenStaff: 772,
  barrowsTablet: 19629,
  kharedstsMemoirs: 21760,
  gamesNecklace8: 3853,
  ninjaGreegree: 4024,
});

// → the item rows of the travel tests ({ name, page, ids, … } as the item-index dataset holds
// them): the fixture slice with TRAVEL_ITEMS.
export const travelItemRows = () => once('travel item rows', () => deepFreeze([...itemRows(), ...normaliseItemRows(TRAVEL_ITEMS).rows]));

// → the wiki item index of the travel tests: the fixture slice with TRAVEL_ITEMS.
export const travelIndex = () => once('travel index', () => buildWikiItemIndex({
  itemRows: travelItemRows(),
  equipment: equipment(),
  aliases: aliases(),
  mapping: mapping(),
}));

// table: a table of transport methods (the shipped one without an argument).
// → TransportIndex over travelIndex().
export const travelTransports = (table) => (table === undefined
  ? once('travel transports', () => buildTransportIndex(transportTable(), { index: travelIndex() }))
  : buildTransportIndex(table, { index: travelIndex() }));
