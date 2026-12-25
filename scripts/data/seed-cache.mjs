// Fills a dataset cache folder from wiki data that was saved earlier, without asking the wiki
// for anything:
//
//   node scripts/data/seed-cache.mjs --saved <dir> --out <dir>
//
// <dir> after --saved is the stable copy of the saved data (scripts/data/saved.mjs knows its
// layout). Every dataset is made by the loader the app downloads it with. The loader is handed
// a client that answers each request from the saved data, in the shape the wiki answers in, so
// a value goes through the same checks and lands in the cache exactly as a download would have
// left it; a value a loader refuses stops the run with the loader's own message. The dry run
// seeds its cache with this, and the smoke profile does the same from the test fixtures.
//
// travel-pages (Getting there, D18) is seeded once its pages are saved (question Q1 of the plan,
// loadSaved().travelPageTexts): its loader asks for the titles of src/shared/data/travel-pages.json,
// and its revision checks and texts are answered from those pages. Until then nothing is seeded
// for it, and the run says "travel-pages: not saved".
//
// The progress datasets (stage 3b part 1 plan, 5.4) are answered from the saved answers of
// scripts/data/fetch-3b.mjs: the quest bucket (R2), the rendered quest list (R3, the loader
// holding it to src/shared/data/quest-names.json), the pages of R1 with the completion page of R7,
// and the wiki's globals (R4), with which an expanded text is answered.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCache } from '../../src/main/cache.js';
import { WIKI_HOST } from '../../src/main/wiki/api.js';
import {
  BOSS_PAGE_TITLES,
  DEFAULT_LIMITS as BOSS_LIMITS,
  loadBossPages,
  loadCombatAchievements,
  loadMoneyMaking,
} from '../../src/main/wiki/bossSources.js';
import { EQUIPMENT_URLS } from '../../src/main/wiki/equipment.js';
import { DEFAULT_LIMITS as GEAR_LIMITS, loadGearTables } from '../../src/main/wiki/gearTables.js';
import { DATASETS, datasetDefinitions } from '../../src/main/wiki/index.js';
import { DEFAULT_LIMITS as ITEM_LIMITS, loadItemIndex } from '../../src/main/wiki/itemIndex.js';
import { DEFAULT_LIMITS as MONSTER_LIMITS, MONSTERS_URLS, loadMonsters } from '../../src/main/wiki/monsters.js';
import { PRICES_BASE } from '../../src/main/wiki/prices.js';
import { DEFAULT_LIMITS as PROGRESS_LIMITS, QUEST_LIST_PAGE, loadProgressPages, loadQuestList, loadQuests } from '../../src/main/wiki/progressSources.js';
import { DEFAULT_LIMITS as TASK_LIMITS, loadSlayerTasks } from '../../src/main/wiki/slayerTasks.js';
import { DEFAULT_LIMITS as TRAVEL_LIMITS, loadTravelPages, travelPageTitles } from '../../src/main/wiki/travelPages.js';
import { priceOrNull } from '../../src/shared/prices.js';
import { globalKey } from '../../src/shared/progress/globals.js';
import { loadSaved, savedRoot } from './saved.mjs';

const USAGE = 'usage: node scripts/data/seed-cache.mjs --saved <dir> --out <dir>';
const TRAVEL_LIST_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data/travel-pages.json');
const QUEST_NAMES_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data/quest-names.json');

// The nine datasets of DATASETS that come from the wiki's own API, each with its loader and the
// limits it checks.
const WIKI_LOADERS = {
  'gear-tables': [loadGearTables, GEAR_LIMITS],
  'item-index': [loadItemIndex, ITEM_LIMITS],
  monsters: [loadMonsters, MONSTER_LIMITS],
  'boss-pages': [loadBossPages, BOSS_LIMITS],
  'money-making': [loadMoneyMaking, BOSS_LIMITS],
  'combat-achievements': [loadCombatAchievements, BOSS_LIMITS],
  'slayer-tasks': [loadSlayerTasks, TASK_LIMITS],
  quests: [loadQuests, PROGRESS_LIMITS],
  'progress-pages': [loadProgressPages, PROGRESS_LIMITS],
};

// The datasets of DATASETS no answer is saved for. They are seeded as no item at all. Both are
// held in memory only (persist: false), so no file of them is written: the app asks for the data
// itself (a smoke run, with the network off, goes without).
const UNSAVED = new Set(['prices-5m', 'prices-1h']);

const BUCKET_QUERY = /^bucket\('([^']+)'\)\.select\([^)]*\)\.limit\((\d+)\)(?:\.offset\((\d+)\))?\.run\(\)$/;

const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
// What a limits object is without its minimum counts: what the loaders ask of an answer besides
// a count stays in force for slices too.
const withoutMinimums = (limits) => Object.fromEntries(Object.entries(limits).map(([key, value]) => [key, key.startsWith('min') ? 0 : value]));

// The pages of a saved MediaWiki answer that came with their text (the completion page of R7).
const answerPages = (answer) => (Array.isArray(answer?.query?.pages) ? answer.query.pages : []).flatMap((page) => {
  const revision = Array.isArray(page?.revisions) ? page.revisions[0] : null;
  const content = revision?.slots?.main?.content;
  return typeof content === 'string' ? [{ title: page.title, revid: revision.revid ?? null, timestamp: revision.timestamp ?? null, content }] : [];
});

// A client for the loaders that answers from `raw` and never from the network.
// raw: what loadSaved() returns, or the same shape built from other saved answers.
// → { getJson(url) }; a request the data has no answer for is a failed request.
function savedWiki(raw) {
  const buckets = {
    recommended_equipment: raw.bucketRows,
    infobox_item: raw.itemRows,
    // The rows with the field `attribute` once they are saved (3a plan, Q1), as the app's
    // loader asks for them; until then the rows saved without it.
    infobox_monster: raw.monsterRowsWithAttributes ?? raw.monsterRows,
    money_making_guide: raw.moneyMaking,
    combat_achievement: raw.combatAchievements,
    // The quest bucket with every field (R2 of stage 3b).
    quest: raw.questRowsFull,
  };
  // The Slayer task pages that have a gear table are among the gear pages; the others were
  // saved apart.
  const pages = new Map([...(raw.taskPages ?? []), ...raw.pages]);
  pages.set(BOSS_PAGE_TITLES.boss, { title: BOSS_PAGE_TITLES.boss, content: raw.bossWikitext });
  pages.set(BOSS_PAGE_TITLES.ladder, { title: BOSS_PAGE_TITLES.ladder, content: raw.ladderWikitext });
  // The progress pages of R1 (a page also under each title that led to it), and the completion
  // page of R7: saved as the wiki's answer, or, in the fixtures, among the pages.
  for (const [title, page] of raw.progressPages instanceof Map ? raw.progressPages : []) pages.set(title, page);
  for (const page of answerPages(raw.caCompletion)) pages.set(page.title, page);
  // The files that are no answer of the wiki's API, each under the first address it is asked at.
  const files = new Map([
    [`${PRICES_BASE}/mapping`, raw.mapping],
    [`${PRICES_BASE}/latest`, raw.latest],
    [EQUIPMENT_URLS.equipment[0], raw.equipment],
    [EQUIPMENT_URLS.aliases[0], raw.aliases],
    [MONSTERS_URLS[0], raw.dpsMonsters],
  ]);

  // A row is answered whole: it holds the fields it was saved with and no other.
  function bucketAnswer(query) {
    const [, name, limit, offset = '0'] = BUCKET_QUERY.exec(query) ?? [];
    if (!Array.isArray(buckets[name])) throw new Error(`the saved data has no rows of the bucket asked for (${name ?? 'unreadable query'})`);
    return { bucketQuery: query, bucket: buckets[name].slice(Number(offset), Number(offset) + Number(limit)) };
  }

  function pagesAnswer(params) {
    const withText = (params.get('rvprop') ?? '').split('|').includes('content');
    const answered = (params.get('titles') ?? '').split('|').map((title) => {
      const page = pages.get(title);
      if (typeof page?.content !== 'string') return { title, missing: true };
      const revision = { timestamp: page.timestamp ?? null };
      // The gear pages were saved without revision ids.
      if (Number.isInteger(page.revid)) revision.revid = page.revid;
      if (withText) revision.slots = { main: { contentmodel: 'wikitext', content: page.content } };
      return { title, revisions: [revision] };
    });
    return { batchcomplete: true, query: { pages: answered } };
  }

  // The one rendered page that was saved is the quest list (R3).
  function parseAnswer(params) {
    if (params.get('page') !== QUEST_LIST_PAGE || typeof raw.questListHtml !== 'string') throw new Error('the saved data has no rendered page of the page asked for');
    return { parse: { title: QUEST_LIST_PAGE, pageid: 0, text: raw.questListHtml } };
  }

  // A text expanded with the saved globals (R4): each {{Globals|<key>}} the number saved under its
  // key; a key not saved, or saved without a number, expands to nothing, which is read as none.
  function expandAnswer(params) {
    const saved = isObject(raw.globals) ? raw.globals : {};
    const numberOf = (key) => Object.entries(saved).find(([name]) => globalKey(name) === globalKey(key))?.[1];
    const wikitext = (params.get('text') ?? '').replace(/\{\{Globals\|([^}]*)\}\}/g, (_, key) => (Number.isFinite(numberOf(key)) ? String(numberOf(key)) : ''));
    return { expandtemplates: { wikitext } };
  }

  // The one list that was saved is that of the Slayer task pages. It fits one answer.
  function listAnswer(params) {
    if (!Array.isArray(raw.taskTitles)) throw new Error('the saved data has no list of the pages asked for');
    const prefix = params.get('apprefix') ?? '';
    return { batchcomplete: true, query: { allpages: raw.taskTitles.filter((title) => title.startsWith(prefix)).map((title) => ({ ns: 0, title })) } };
  }

  async function getJson(url) {
    if (files.has(url) && files.get(url) !== null && files.get(url) !== undefined) return files.get(url);
    const { host, pathname, searchParams } = new URL(url);
    if (host === WIKI_HOST && pathname === '/api.php') {
      if (searchParams.get('action') === 'bucket') return bucketAnswer(searchParams.get('query') ?? '');
      if (searchParams.get('action') === 'query' && searchParams.get('list') === 'allpages') return listAnswer(searchParams);
      if (searchParams.get('action') === 'query') return pagesAnswer(searchParams);
      if (searchParams.get('action') === 'parse') return parseAnswer(searchParams);
      if (searchParams.get('action') === 'expandtemplates') return expandAnswer(searchParams);
    }
    throw new Error(`the saved data has no answer for a request to ${host}`);
  }

  return { getJson };
}

// → the list of travel pages the app ships with (src/shared/data/travel-pages.json).
export function readTravelList() {
  return JSON.parse(readFileSync(TRAVEL_LIST_FILE, 'utf8'));
}

// → the table of quest names the app ships with (src/shared/data/quest-names.json), which the
// loader of the quest list reads (datasetDefinitions).
export function readQuestNames() {
  return JSON.parse(readFileSync(QUEST_NAMES_FILE, 'utf8'));
}

// A client for the loader of travel-pages that answers from the saved pages and never from the
// network. texts: loadSaved().travelPageTexts, a Map<title, { title, revid, timestamp, content }>
// with a page also under each title the wiki normalised or redirected to it. A page is answered
// under its own title, with the hop from the title asked for, as the wiki answers; a revision
// check without the text. A title it does not hold is a page the wiki does not have.
// → { getJson(url) }; a request of another kind is a failed request.
export function travelWiki(texts) {
  function pagesAnswer(params) {
    const withText = (params.get('rvprop') ?? '').split('|').includes('content');
    const redirects = [];
    const answered = new Map();
    for (const asked of (params.get('titles') ?? '').split('|')) {
      const page = texts.get(asked);
      if (typeof page?.content !== 'string') {
        answered.set(asked, { title: asked, missing: true });
        continue;
      }
      if (page.title !== asked) redirects.push({ from: asked, to: page.title });
      const revision = { timestamp: page.timestamp ?? null };
      if (Number.isInteger(page.revid)) revision.revid = page.revid;
      if (withText) revision.slots = { main: { contentmodel: 'wikitext', content: page.content } };
      answered.set(page.title, { title: page.title, revisions: [revision] });
    }
    const query = { pages: [...answered.values()] };
    if (redirects.length > 0) query.redirects = redirects;
    return { batchcomplete: true, query };
  }

  async function getJson(url) {
    const { host, pathname, searchParams } = new URL(url);
    if (host === WIKI_HOST && pathname === '/api.php' && searchParams.get('action') === 'query' && searchParams.get('prop') === 'revisions') {
      return pagesAnswer(searchParams);
    }
    throw new Error(`the saved data has no answer for a request to ${host}`);
  }

  return { getJson };
}

// The four files of the calculator and of the price API, cut to slices: their rows in the
// shapes the app's parsers return, without those parsers' minimum counts.
function sliceValues(raw) {
  const mapping = {};
  for (const row of raw.mapping) {
    if (!row || !Number.isInteger(row.id) || typeof row.name !== 'string') continue;
    mapping[row.id] = {
      id: row.id,
      name: row.name,
      icon: typeof row.icon === 'string' ? row.icon : null,
      members: typeof row.members === 'boolean' ? row.members : null,
      limit: numberOrNull(row.limit),
      highalch: numberOrNull(row.highalch),
    };
  }
  const prices = {};
  for (const [id, entry] of Object.entries(raw.latest.data)) {
    if (!/^\d+$/.test(id) || !entry || typeof entry !== 'object') continue;
    const price = { high: priceOrNull(entry.high), low: priceOrNull(entry.low), highTime: numberOrNull(entry.highTime), lowTime: numberOrNull(entry.lowTime) };
    if (price.high !== null || price.low !== null) prices[id] = price;
  }
  return { mapping, prices, equipment: raw.equipment, aliases: raw.aliases };
}

// raw: what loadSaved() returns, or the same shape built from the test fixtures (pages as a
// Map<title, { title, timestamp, content }>, the bucket rows, the calculator and price files,
// the two boss pages as text, the titles of the Slayer task pages and, as a Map like `pages`,
// those of them that are no gear pages; dpsMonsters may be null; travelPageTexts, the saved
// travel pages, may be null or left out).
// → { [datasetName]: value } for the fifteen datasets of DATASETS, in its order, then quest-list,
// and travel-pages after them when raw holds its pages (the order of datasetDefinitions).
// slices: the data are cuts of the real answers (the fixtures). The minimum counts of the
// loaders are then not applied, and equipment, aliases, mapping and prices are taken in the
// shapes their parsers return, because those parsers have minimum counts of their own.
// now: the time the gear pages, the Slayer task pages and the travel pages count as checked at.
// travelTitles: the list of travel pages to ask for, in the shape of travel-pages.json; by
// default the one the app ships with. questNames: the table of quest names the loader of the
// quest list reads; by default the one the app ships with.
export async function datasetValues(raw, { slices = false, now = Date.now(), travelTitles = undefined, questNames = undefined } = {}) {
  const http = savedWiki(raw);
  const context = { previous: null, now };
  const cut = slices ? sliceValues(raw) : {};

  const values = {};
  for (const name of Object.keys(DATASETS)) {
    if (UNSAVED.has(name)) values[name] = {};
    else if (Object.hasOwn(cut, name)) values[name] = cut[name];
    else if (!slices) values[name] = await DATASETS[name].load(http, context);
    else {
      const [load, limits] = WIKI_LOADERS[name];
      values[name] = await load(http, context, withoutMinimums(limits));
    }
  }

  // The quest list, through the loader the app downloads it with, held to the table of quest names.
  const names = questNames ?? readQuestNames();
  values['quest-list'] = slices
    ? await loadQuestList(http, { ...context, names }, withoutMinimums(PROGRESS_LIMITS))
    : await datasetDefinitions({ travelTitles: travelTitles ?? readTravelList(), questNames: names })['quest-list'].load(http, context);

  // The travel pages, once they are saved, through the loader the app downloads them with.
  if (raw.travelPageTexts instanceof Map) {
    const list = travelTitles ?? readTravelList();
    const travel = travelWiki(raw.travelPageTexts);
    values['travel-pages'] = slices
      ? await loadTravelPages(travel, { ...context, titles: travelPageTitles(list) }, withoutMinimums(TRAVEL_LIMITS))
      : await datasetDefinitions({ travelTitles: list, questNames: names })['travel-pages'].load(travel, context);
  }
  return values;
}

// raw: as for datasetValues(). → { quests, 'quest-list', 'progress-pages', 'combat-achievements' }:
// the four datasets progress is built from, each made by the loader the app downloads it with and
// held to its limits (none of the minimums with slices). What scripts/data/check-parsers.mjs reads
// the progress readers over.
export async function progressValues(raw, { slices = false, now = Date.now(), questNames = undefined } = {}) {
  const http = savedWiki(raw);
  const context = { previous: null, now };
  const limits = (given) => (slices ? withoutMinimums(given) : given);
  return {
    quests: await loadQuests(http, context, limits(PROGRESS_LIMITS)),
    'quest-list': await loadQuestList(http, { ...context, names: questNames ?? readQuestNames() }, limits(PROGRESS_LIMITS)),
    'progress-pages': await loadProgressPages(http, context, limits(PROGRESS_LIMITS)),
    'combat-achievements': await loadCombatAchievements(http, context, limits(BOSS_LIMITS)),
  };
}

// names: what writeDatasetCache() wrote. out: the folder. → the lines a run prints.
export function seedLines(names, out) {
  const lines = [`${names.length} datasets written to ${out}`];
  if (!names.includes('travel-pages')) lines.push('travel-pages: not saved');
  return lines;
}

// Writes one <name>.json per persisted dataset into `dir`, as the app's dataset cache holds them.
// → the names written.
export async function writeDatasetCache(dir, values, fetchedAt) {
  const cache = createCache(dir);
  const names = Object.keys(values).filter((name) => DATASETS[name]?.persist !== false);
  for (const name of names) await cache.set(name, values[name], fetchedAt);
  return names;
}

async function main(argv) {
  const at = argv.indexOf('--out');
  const out = at === -1 ? undefined : argv[at + 1];
  if (typeof out !== 'string' || out === '' || out.startsWith('--')) throw new Error(USAGE);

  const names = await writeDatasetCache(out, await datasetValues(loadSaved(savedRoot(argv))), Date.now());
  for (const line of seedLines(names, out)) console.log(line);
}

// Only when run as a script: the dry run, the smoke profile and the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
