// Loader of the slayer-tasks dataset (amendment 3.2): the wiki's pages under "Slayer task/",
// one for each kind of task a Slayer master assigns, with their wikitext. The list of the
// pages is asked for once a week. The texts are kept up to date as those of the gear tables
// are: a revision check, and the text of the pages that changed. A page the wiki no longer
// delivers keeps its last good text and is marked stale.
//
// The first run costs the list and two requests with text (85 titles, 50 to a request), a
// normal day the two requests of the revision check and the text of the pages that changed.

import { WIKI_HOST, WikiError, fetchAllPages, fetchPages } from './api.js';

export const TASK_PAGE_PREFIX = 'Slayer task/';
export const LIST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// The live list has 85 pages, and 83 of them hold the infobox of a task. Far fewer means a
// broken answer or pages that changed shape, and the last good copy is worth more than that.
export const DEFAULT_LIMITS = Object.freeze({ minTitles: 70, minInfobox: 60 });

// What a task page is known by.
const INFOBOX = '{{Infobox Slayer';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// The task pages among the titles of a list: each title under the prefix once, in its place.
function taskTitles(titles) {
  const under = (Array.isArray(titles) ? titles : [])
    .filter((title) => typeof title === 'string' && title.startsWith(TASK_PAGE_PREFIX) && title.length > TASK_PAGE_PREFIX.length);
  return [...new Set(under)];
}

// The list the previous value holds, while it is less than a week old: { titles, listAt },
// else null. A list from the future was read by a clock that has been set back since; such a
// list is not trusted, and neither is one without a title.
function heldList(previous, now) {
  if (!isObject(previous) || !Number.isFinite(previous.listAt)) return null;
  const age = now - previous.listAt;
  const titles = taskTitles(previous.titles);
  return age >= 0 && age < LIST_TTL_MS && titles.length > 0 ? { titles, listAt: previous.listAt } : null;
}

// The entry the previous value holds for a page, when that entry has a text; else null. A
// stale entry still has one. Whatever else stands under the title (nothing, a page without
// text, a value from a damaged cache file) is none.
function heldPage(previous, title) {
  const pages = isObject(previous) && isObject(previous.pages) ? previous.pages : null;
  const entry = pages !== null && Object.hasOwn(pages, title) ? pages[title] : null;
  return isObject(entry) && typeof entry.content === 'string' ? entry : null;
}

// One page of the value. page: what the wiki answered when the page was asked for with its
// text, or undefined when it was not asked for and the text that is held is still the newest.
function entryOf(title, page, held, now) {
  const kept = held === null ? null : {
    title,
    revid: Number.isInteger(held.revid) ? held.revid : null,
    timestamp: typeof held.timestamp === 'string' ? held.timestamp : null,
    content: held.content,
  };
  if (page === undefined && kept) return { ...kept, checkedAt: now, stale: false };
  if (typeof page?.content === 'string') {
    return { title, revid: page.revid ?? null, timestamp: page.timestamp ?? null, content: page.content, checkedAt: now, stale: false };
  }
  // The last good text as it was: its revision and the time it was checked.
  if (kept) return { ...kept, checkedAt: Number.isFinite(held.checkedAt) ? held.checkedAt : now, stale: true };
  return { title, revid: page?.revid ?? null, timestamp: page?.timestamp ?? null, content: null, checkedAt: now, stale: false };
}

// titles:   the task pages of the wiki's list, in its order
// listAt:   when that list was read
// fetched:  Map<title, { revid, timestamp, content }> of the pages asked for with their text
// previous: the last good value of the dataset, or null
// → the dataset value { titles, listAt, pages: { [title]: entry } }, with the pages of the list
// and no other. Nothing that was handed in is changed.
export function buildSlayerTasks(titles, listAt, fetched, previous, now) {
  const entries = titles.map((title) => [title, entryOf(title, fetched.get(title), heldPage(previous, title), now)]);
  return { titles: [...titles], listAt, pages: Object.fromEntries(entries) };
}

// previous: the last good value, or null. now: the time the list and the pages are checked at.
export async function loadSlayerTasks(http, { previous = null, now = Date.now() } = {}, limits = DEFAULT_LIMITS) {
  const list = heldList(previous, now) ?? { titles: taskTitles(await fetchAllPages(http, TASK_PAGE_PREFIX)), listAt: now };
  if (list.titles.length < limits.minTitles) {
    throw new WikiError(`${WIKI_HOST} lists ${list.titles.length} Slayer task pages, expected at least ${limits.minTitles}`);
  }

  // Only a text that is held with its revision has something to compare. A page needs its text
  // when none is held, and when the revision held or the wiki's is unknown or they differ.
  const heldRevid = (title) => heldPage(previous, title)?.revid;
  const compared = list.titles.filter((title) => Number.isInteger(heldRevid(title)));
  const current = compared.length > 0 ? await fetchPages(http, compared, { content: false }) : new Map();
  const wanted = list.titles.filter((title) => {
    const kept = heldRevid(title);
    const live = current.get(title)?.revid;
    return !Number.isInteger(kept) || !Number.isInteger(live) || kept !== live;
  });
  const fetched = wanted.length > 0 ? await fetchPages(http, wanted, { content: true }) : new Map();

  const value = buildSlayerTasks(list.titles, list.listAt, fetched, previous, now);
  // A stale page counts: it is a text the app can show.
  const withInfobox = list.titles.filter((title) => value.pages[title].content?.includes(INFOBOX)).length;
  if (withInfobox < limits.minInfobox) {
    throw new WikiError(`${WIKI_HOST} sent ${withInfobox} Slayer task pages with the Slayer infobox, expected at least ${limits.minInfobox}`);
  }
  return value;
}
