// Loader of the gear-tables dataset (amendment 3.1): the rows of the recommended_equipment
// bucket and, for every page the bucket names, the wikitext those rows were rendered from.
// A page is stored as a pair that lines up: as many gear-table templates as bucket tables, in
// the same styles. A pair that stops lining up keeps its last good state and is marked stale;
// a page that never lined up is stored with its bucket tables alone.
//
// A normal day costs the bucket, a revision check of the pages (4 requests) and the text of
// the pages that changed.

import { alignTables, normaliseGearBucketRows } from '../../shared/setup/page.js';
import { WIKI_HOST, WikiError, bucketAll, bucketSelect, fetchPages } from './api.js';

// The live bucket has 477 tables on 155 pages. Far fewer means a broken answer, and the last
// good copy is worth more than that. pageSize is the limit(5000) of amendment 17.6.
export const DEFAULT_LIMITS = Object.freeze({
  pageSize: 5000,
  minTables: 300,
  minPages: 100,
  // The share of bucket rows that may hold no table.
  maxDroppedShare: 0.05,
  minAligned: 100,
});

const SELECT = bucketSelect('recommended_equipment', ['page_name', 'page_name_sub', 'json']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// The pair the previous value holds for a page: its entry when that is a text with the tables
// it lined up with, else null. A stale pair is still a pair. Whatever else stands under the
// title (nothing, a page without text, a value from a damaged cache file) is none.
function pairOf(previous, title) {
  const entry = isObject(previous) && isObject(previous.pages) ? previous.pages[title] : null;
  return isObject(entry) && entry.aligned === true && typeof entry.content === 'string' && Array.isArray(entry.tables) ? entry : null;
}

// One page of the value. page: what the wiki answered when the page was asked for with its
// text, or undefined when it was not asked for and the text of the pair is still the newest.
function entryOf(title, tables, page, pair, now) {
  const held = pair ? { revid: pair.revid ?? null, timestamp: pair.timestamp ?? null, content: pair.content } : null;
  const newest = page === undefined ? held : page;
  if (typeof newest?.content === 'string' && alignTables(newest.content, tables).ok) {
    return { title, revid: newest.revid, timestamp: newest.timestamp, content: newest.content, tables, checkedAt: now, stale: false, aligned: true };
  }
  // The last good pair as it was: its text, its tables and the time it was checked.
  if (pair) return { ...pair, stale: true };
  return { title, revid: newest?.revid ?? null, timestamp: newest?.timestamp ?? null, content: null, tables, checkedAt: now, stale: false, aligned: false };
}

// bucket:   { byPage, order } from normaliseGearBucketRows()
// fetched:  Map<title, { revid, timestamp, content }> of the pages asked for with their text
// previous: the last good value of the dataset, or null
// → the dataset value { pages: { [title]: entry }, order: [title] }, with the pages of the
// bucket and no other. Neither `previous` nor anything in it is changed.
export function buildGearTables({ byPage, order }, fetched, previous, now) {
  const entries = order.map((title) => [title, entryOf(title, byPage[title], fetched.get(title), pairOf(previous, title), now)]);
  // fromEntries defines every key as a property of its own, also a page named "__proto__".
  return { pages: Object.fromEntries(entries), order: [...order] };
}

function checkBucket(rawCount, { byPage, order, dropped }, limits) {
  const tables = order.reduce((sum, title) => sum + byPage[title].length, 0);
  if (dropped > rawCount * limits.maxDroppedShare) {
    throw new WikiError(`${WIKI_HOST} sent ${rawCount} gear table rows of which ${dropped} cannot be read`);
  }
  if (tables < limits.minTables) throw new WikiError(`${WIKI_HOST} sent ${tables} gear tables, expected at least ${limits.minTables}`);
  if (order.length < limits.minPages) {
    throw new WikiError(`${WIKI_HOST} sent gear tables of ${order.length} pages, expected at least ${limits.minPages}`);
  }
}

// previous: the last good value, or null. now: the time the pairs are checked at.
export async function loadGearTables(http, { previous = null, now = Date.now() } = {}, limits = DEFAULT_LIMITS) {
  const raw = await bucketAll(http, SELECT, { pageSize: limits.pageSize });
  const bucket = normaliseGearBucketRows(raw);
  checkBucket(raw.length, bucket, limits);

  // Only a page with a pair has a revision to compare. A page needs its text when it has no
  // pair, and when the revision of the pair or of the wiki is unknown or they differ.
  const held = bucket.order.filter((title) => pairOf(previous, title) !== null);
  const current = held.length > 0 ? await fetchPages(http, held, { content: false }) : new Map();
  const wanted = bucket.order.filter((title) => {
    const kept = pairOf(previous, title)?.revid;
    const live = current.get(title)?.revid;
    return !Number.isInteger(kept) || !Number.isInteger(live) || kept !== live;
  });
  const fetched = wanted.length > 0 ? await fetchPages(http, wanted, { content: true }) : new Map();

  const value = buildGearTables(bucket, fetched, previous, now);
  // A stale pair counts: it is a page the app can show.
  const aligned = value.order.filter((title) => value.pages[title].aligned).length;
  if (aligned < limits.minAligned) {
    throw new WikiError(`${WIKI_HOST}: ${aligned} of ${value.order.length} gear pages line up with their tables, expected at least ${limits.minAligned}`);
  }
  return value;
}
