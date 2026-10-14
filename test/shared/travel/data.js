// Test data of Getting there: reads the fixtures under test/fixtures/travel (cut from saved wiki
// data by scripts/fixtures/cut-travel-fixtures.mjs) and hands every page the travel tests read
// as { title, revid, timestamp, content }, frozen: the sixteen gear-table pages and five task
// pages of that folder, the task pages of test/fixtures/slayer/task-pages.json and the golden
// pages of the Setup Advisor. Every value is built on first use and only once.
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

// → { title, revid, timestamp, content } of any page the travel tests read: a page of this folder,
// a task page of the Slayer fixtures, or a golden page. Throws for a title none of them holds.
export function travelPage(title) {
  const page = [...strategyPages(), ...travelTaskPages(), ...taskPages()].find((each) => each.title === title)
    ?? (GOLDEN.includes(title) ? rawPage(title) : SLAYER_GOLDEN.includes(title) ? slayerRawPage(title) : null);
  if (page === null) throw new Error(`no fixture holds the page "${title}"`);
  return page;
}

// → the wikitext of one of those pages.
export const travelText = (title) => travelPage(title).content;
