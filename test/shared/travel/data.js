// Test data of Getting there: reads the fixtures under test/fixtures/travel (cut from saved wiki
// data by scripts/fixtures/cut-travel-fixtures.mjs) and hands every page the travel tests read
// as { title, revid, timestamp, content }, frozen: the sixteen gear-table pages and five task
// pages of that folder, its place, monster and source pages and its spell rows, the task pages of
// test/fixtures/slayer/task-pages.json and the golden pages of the Setup Advisor. Every value is
// built on first use and only once.
//
// Until the answers of question Q1 of the plan are saved, the place pages, the monster pages, the
// spell rows and every source page but "Unlockable content" are pages written for the tests under
// invented titles ("Test Dungeon", "Testmonster", "Test ring"); the README of the folder says so.
//
// The file stays importable under plain Node: fixtures are read with readFileSync, and nothing
// here imports a JSON file or vitest.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GOLDEN, SLAYER_GOLDEN, rawPage, slayerRawPage, taskPages } from '../setup/data.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/travel');

// The pages of strategy-pages.json and of task-pages.json, in the order of the files, which is
// that of the saved answers.
export const STRATEGY_TITLES = Object.freeze([
  'Barrows/Strategies', 'Corporeal Beast/Strategies', 'Callisto/Strategies', 'Cerberus/Strategies',
  'Demonic gorilla/Strategies', 'Abyssal Sire/Strategies', 'Chaos Elemental/Strategies', 'King Black Dragon/Strategies',
  'Kalphite Queen/Strategies', 'Sarachnis/Strategies', "Phosani's Nightmare/Strategies", 'Royal Titans/Strategies',
  'Slayer task/Dark beast', 'Slayer task/Drakes', 'Vardorvis/Strategies', 'Zalcano/Strategies',
]);
export const TASK_TITLES = Object.freeze([
  'Slayer task/Hellhounds', 'Slayer task/Elves', 'Slayer task/Kalphites', 'Slayer task/Lizardmen', 'Slayer task/Pyrefiends',
]);
// The pages of place-pages.json, monster-pages.json and sources.json, and the spells of
// spells.json, in the order of the files.
export const PLACE_TITLES = Object.freeze(['Test Dungeon', 'Test Cave', 'Test Tower']);
export const MONSTER_TITLES = Object.freeze(['Testmonster', 'Baby testmonster']);
export const SOURCE_TITLES = Object.freeze(['Unlockable content', 'Test ring', 'Test transport system', 'Test slayer master']);
export const SPELL_NAMES = Object.freeze(['Test Teleport', 'Test Ancient Teleport']);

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
// → [{ title, revid, timestamp, content }]: the five task pages, in TASK_TITLES order.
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

// → { title, revid, timestamp, content } of any page the travel tests read: a page of this folder
// (a gear-table, task, place, monster or source page), a task page of the Slayer fixtures, or a
// golden page. Throws for a title none of them holds.
export function travelPage(title) {
  const page = [...strategyPages(), ...travelTaskPages(), ...placePages(), ...travelMonsterPages(), ...sourcePages(), ...taskPages()].find((each) => each.title === title)
    ?? (GOLDEN.includes(title) ? rawPage(title) : SLAYER_GOLDEN.includes(title) ? slayerRawPage(title) : null);
  if (page === null) throw new Error(`no fixture holds the page "${title}"`);
  return page;
}

// → the wikitext of one of those pages.
export const travelText = (title) => travelPage(title).content;
