// Loaders of the three progress datasets (stage 3b part 1 plan 5.4, D6): the quest bucket, the
// wiki's rendered quest list, and the progress pages (the twelve diary pages, the Optimal quest
// guide and its notable unlocks, the Combat Achievements pages and the wiki's completion figures
// of the tasks) with the numbers of the wiki's {{Globals}} those pages write. Each answer is read
// with the reader the app reads it with, and refused (WikiError, kind 'invalid') where what comes
// out is far less than the wiki holds: the last good copy is then kept.
//
// quests       one bucket request a day, of the fields the readers read (the bucket's `description`
//              and `json`, a copy of the other fields, are half the answer and read by nothing)
// quest-list   one rendered page a week. A rendered page can change without a new revision of
//              its own (its tables come from templates), so it is asked for whole, never checked
// progress-pages  a revision check of the seventeen titles a day, the text of the pages that
//              changed, and the globals the pages write, expanded in one request: a quiet day is
//              two requests. The globals are asked for every time, since they change without an
//              edit of the pages that write them (a new task changes "ca gm points")

import { readCaCompletion, readCaPage } from '../../shared/progress/combat.js';
import { PROGRESS_PAGES, PROGRESS_PAGE_TITLES } from '../../shared/progress/catalogue.js';
import { DIARY_PAGES, readDiaryPage } from '../../shared/progress/diaries.js';
import { globalKey, globalKeys, globalsText, readGlobals } from '../../shared/progress/globals.js';
import { readGuide } from '../../shared/progress/questGuide.js';
import { questPointsOf, readQuestList } from '../../shared/progress/quests.js';
import { WIKI_API, WIKI_HOST, WikiError, bucketAll, bucketSelect, fetchPages } from './api.js';

// The bucket holds 232 quest rows, the list 194 quests worth 343 points (Recipe for Disaster
// counted once), the guide 238 rows; every one of the sixteen pages is needed. Far fewer means a
// page or a bucket that changed shape, or a broken answer.
export const DEFAULT_LIMITS = Object.freeze({
  pageSize: 5000,
  minQuestRows: 220,
  minQuests: 170,
  minQuestPoints: 330,
  minPages: PROGRESS_PAGE_TITLES.length,
  minGuideRows: 200,
});

// The fields of the quest bucket the readers read (quests.js).
export const QUEST_FIELDS = Object.freeze([
  'page_name', 'official_difficulty', 'official_length', 'requirements', 'ironman_concerns', 'enemies_to_defeat', 'items_required', 'start_point',
]);
const QUESTS = bucketSelect('quest', QUEST_FIELDS);

export const QUEST_LIST_PAGE = 'Quests/List';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';

// The request of a page as the wiki renders it (its HTML).
export function parseUrl(page) {
  return `${WIKI_API}?action=parse&format=json&formatversion=2&page=${encodeURIComponent(page)}&prop=text`;
}

// The request of a wikitext expanded by the wiki (its templates replaced by what they give).
export function expandUrl(text) {
  return `${WIKI_API}?action=expandtemplates&format=json&formatversion=2&prop=wikitext&text=${encodeURIComponent(text)}`;
}

// → { rows }: the raw rows of the quest bucket, each with the fields of QUEST_FIELDS it has and no
// other, in the bucket's order. Refused below the minimum, and where a row has no page name or
// no requirements (every quest has a text there, "None" at the least: such a row is a bucket that
// changed shape).
export async function loadQuests(http, _context, limits = DEFAULT_LIMITS) {
  const raw = await bucketAll(http, QUESTS, { pageSize: limits.pageSize });
  const rows = raw.filter(isObject).map((row) => Object.fromEntries(QUEST_FIELDS.filter((field) => Object.hasOwn(row, field)).map((field) => [field, row[field]])));
  if (rows.length < limits.minQuestRows) throw new WikiError(`${WIKI_HOST} sent ${rows.length} quest rows, expected at least ${limits.minQuestRows}`);
  const broken = rows.filter((row) => !isText(row.page_name) || typeof row.requirements !== 'string').length;
  if (broken > 0) throw new WikiError(`${WIKI_HOST} sent ${broken} quest rows without a page name or requirements`);
  return { rows };
}

// names: quest-names.json, which says which quests have parts (Recipe for Disaster), so that a
// quest's own points are not counted beside those of its parts (D9).
// → { html }: the quest list as the wiki renders it. Refused where its tables give fewer quests
// than the minimum, no miniquest (the table that gives a miniquest its 0 points), or points that
// sum, each quest counted once, to less than the minimum.
export async function loadQuestList(http, { names = null } = {}, limits = DEFAULT_LIMITS) {
  const answer = await http.getJson(parseUrl(QUEST_LIST_PAGE));
  if (isObject(answer) && answer.error !== undefined) throw new WikiError(`${WIKI_HOST} refused the request for the quest list`, 'refused');
  const html = isObject(answer?.parse) ? answer.parse.text : undefined;
  if (!isText(html)) throw new WikiError(`${WIKI_HOST} sent no rendered quest list`);

  const list = readQuestList(html, { names });
  const rows = [...list.rows.values()];
  const quests = rows.filter((row) => !row.mini).length;
  if (quests < limits.minQuests) throw new WikiError(`${WIKI_HOST}: the quest list has ${quests} quests, expected at least ${limits.minQuests}`);
  if (!rows.some((row) => row.mini)) throw new WikiError(`${WIKI_HOST}: the quest list has no table of miniquests`);
  const points = [...questPointsOf(list, Array.isArray(names?.rows) ? names.rows : []).values()].reduce((sum, qp) => sum + qp, 0);
  if (points < limits.minQuestPoints) throw new WikiError(`${WIKI_HOST}: the quests of the quest list are worth ${points} quest points, expected at least ${limits.minQuestPoints}`);
  return { html };
}

const isPage = (page) => isObject(page) && typeof page.content === 'string';

// → Map<title, { revid, timestamp, content }> of the pages the previous value holds with their
// text. What cannot be read (nothing, a value from a damaged cache file) holds none.
function heldPages(previous) {
  const pages = isObject(previous) && isObject(previous.pages) ? previous.pages : {};
  return new Map(Object.entries(pages).filter(([, page]) => isPage(page)).map(([title, page]) => [title, {
    revid: Number.isInteger(page.revid) ? page.revid : null,
    timestamp: typeof page.timestamp === 'string' ? page.timestamp : null,
    content: page.content,
  }]));
}

// Whether the text of a title is to be asked for after the revision check: for a page the wiki
// has that is not held, or whose revision is not known on either side, or differs.
function wants(title, held, current) {
  const live = current.get(title);
  if (live.missing) return false;
  const kept = held.get(title);
  return !kept || !Number.isInteger(kept.revid) || !Number.isInteger(live.revid) || kept.revid !== live.revid;
}

// The globals the pages write, expanded by the wiki. → { [key]: number }, the keys as the pages
// write them. Refused where the wiki gives one of them no number: a number is never put in its
// place.
async function loadGlobals(http, pages) {
  const keys = [];
  const seen = new Set();
  for (const { content } of pages.values()) {
    for (const key of globalKeys(content)) {
      if (seen.has(globalKey(key))) continue;
      seen.add(globalKey(key));
      keys.push(key);
    }
  }
  if (keys.length === 0) return {};

  const answer = await http.getJson(expandUrl(globalsText(keys)));
  if (isObject(answer) && answer.error !== undefined) throw new WikiError(`${WIKI_HOST} refused to expand the globals of the progress pages`, 'refused');
  const wikitext = isObject(answer?.expandtemplates) ? answer.expandtemplates.wikitext : undefined;
  if (typeof wikitext !== 'string') throw new WikiError(`${WIKI_HOST} sent no expanded text of the globals of the progress pages`);
  const expanded = readGlobals(wikitext);
  const unknown = keys.filter((key) => !Number.isFinite(expanded[key])).length;
  if (unknown > 0) {
    throw new WikiError(`${WIKI_HOST}: ${unknown} of the ${keys.length} globals the progress pages write ${unknown === 1 ? 'has' : 'have'} no number`);
  }
  return Object.fromEntries(keys.map((key) => [key, expanded[key]]));
}

// Each page read as the app reads it; a page that changed shape refuses the whole.
function checkPages(pages, globals, limits) {
  for (const title of DIARY_PAGES) {
    if (pages.has(title) && readDiaryPage(title, pages.get(title).content, { globals }).area === null) {
      throw new WikiError(`${WIKI_HOST}: the page ${title} has no four tiers`);
    }
  }
  if (pages.has(PROGRESS_PAGES.guide)) {
    const rows = readGuide(pages.get(PROGRESS_PAGES.guide).content).rows.length;
    if (rows < limits.minGuideRows) throw new WikiError(`${WIKI_HOST}: the page ${PROGRESS_PAGES.guide} has ${rows} rows, expected at least ${limits.minGuideRows}`);
  }
  if (pages.has(PROGRESS_PAGES.ca) && readCaPage(pages.get(PROGRESS_PAGES.ca).content, { globals }).tiers === null) {
    throw new WikiError(`${WIKI_HOST}: the page ${PROGRESS_PAGES.ca} has no table of its six tiers`);
  }
}

// previous: the last good value, or null.
// → { pages: { [title]: { revid, timestamp, content } }, order: [title], globals: { [key]: number } }:
// the pages under the titles they were asked by, in the order of PROGRESS_PAGE_TITLES, then the
// completion page; the globals they write. Refused where fewer of the sixteen pages are answered
// (with their text, or held and unchanged) than the minimum, where a page does not read (a diary
// page without its four tiers, a guide below the minimum of rows, a Combat Achievements page
// without its six tiers) and where a global has no number. The completion figures order the open
// tasks and nothing else: without the page, or with one that does not read, it is left out and
// the tasks are ordered by tier.
export async function loadProgressPages(http, { previous = null } = {}, limits = DEFAULT_LIMITS) {
  const asked = [...PROGRESS_PAGE_TITLES, PROGRESS_PAGES.completion];
  const held = heldPages(previous);
  // With nothing held there is nothing to compare: every text is asked for.
  const current = held.size > 0 ? await fetchPages(http, asked, { content: false }) : null;
  const wanted = current === null ? asked : asked.filter((title) => wants(title, held, current));
  const fetched = wanted.length > 0 ? await fetchPages(http, wanted, { content: true }) : new Map();

  const pages = new Map();
  for (const title of asked) {
    const page = fetched.get(title);
    if (isPage(page)) pages.set(title, { revid: page.revid, timestamp: page.timestamp, content: page.content });
    else if (!fetched.has(title) && current !== null && !current.get(title).missing && held.has(title)) pages.set(title, held.get(title));
  }
  const completion = pages.get(PROGRESS_PAGES.completion);
  if (completion !== undefined && readCaCompletion(completion.content).figures === null) pages.delete(PROGRESS_PAGES.completion);

  const answered = PROGRESS_PAGE_TITLES.filter((title) => pages.has(title)).length;
  if (answered < limits.minPages) {
    throw new WikiError(`${WIKI_HOST} sent ${answered} of the ${PROGRESS_PAGE_TITLES.length} progress pages asked for, expected at least ${limits.minPages}`);
  }
  const globals = await loadGlobals(http, pages);
  checkPages(pages, globals, limits);
  // fromEntries defines every key as a property of its own, also a title named "__proto__".
  return { pages: Object.fromEntries(pages), order: [...pages.keys()], globals };
}
