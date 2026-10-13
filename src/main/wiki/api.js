// Requests to the wiki's own API: bucket queries, paged, page revisions in batches with
// redirects mapped back to the titles asked for, and the list of the pages under a prefix.
// Requests of one call go out one after another. An answer that arrives but cannot be used is
// a WikiError; its message names the host and never repeats text the wiki sent. loadFirstValid,
// for a file that has a mirror, lives here too so that the registry and the loaders can both
// use it.

export const WIKI_HOST = 'oldschool.runescape.wiki';
export const WIKI_API = `https://${WIKI_HOST}/api.php`;

const GITHUB_RAW = 'https://raw.githubusercontent.com/';
// The most titles the wiki takes in one request.
const TITLES_PER_REQUEST = 50;
// The most pages the wiki lists in one answer.
const LIST_LIMIT = 500;
// A title is followed through this many renames and redirects, so a circle cannot hang a load.
const MAX_HOPS = 5;

const messageOf = (err) => (err instanceof Error ? err.message : String(err));
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// kind 'refused': the wiki answered with an error field (it does so with HTTP 200).
// kind 'invalid': the answer does not hold what was asked for, or too little of it.
export class WikiError extends Error {
  constructor(message, kind = 'invalid') {
    super(message);
    this.name = 'WikiError';
    this.kind = kind;
  }
}

// Tries each URL in order and returns the first response that validates.
// A response that fails validation counts as a failed URL, so a broken CDN
// file still falls through to the mirror.
export async function loadFirstValid(http, urls, validate) {
  const failures = [];
  for (const url of urls) {
    try {
      // GitHub raw serves JSON as text/plain, so only that host skips the content-type check.
      const json = await http.getJson(url, { anyContentType: url.startsWith(GITHUB_RAW) });
      return validate(json);
    } catch (err) {
      // HTTP errors already name their host; validation errors do not.
      const host = new URL(url).host;
      const message = messageOf(err);
      failures.push(message.includes(host) ? message : `${host}: ${message}`);
    }
  }
  throw new Error(failures.join('; '));
}

export function bucketUrl(query) {
  return `${WIKI_API}?action=bucket&format=json&formatversion=2&query=${encodeURIComponent(query)}`;
}

// → select(limit, offset): the query for one page of a bucket with these fields. The first
// page is asked for without an offset, which is the request the amendment gives for a bucket
// that fits one answer.
export function bucketSelect(bucket, fields) {
  const list = fields.map((field) => `'${field}'`).join(',');
  return (limit, offset) => `bucket('${bucket}').select(${list}).limit(${limit})${offset > 0 ? `.offset(${offset})` : ''}.run()`;
}

// A server that caps a page below what was asked for answers a round number of rows: the
// wiki's API has paged at 500 before. A short page of such a length is not taken as the end.
const ROUND_CAP = 500;

// select: (limit, offset) → the bucket query. Asks for page after page, each from the row
// after the last one received, until one is shorter than pageSize. A short page whose length
// is a multiple of 500 may be a page the server capped, so the next rows are asked for once
// more: an empty answer is then the end. → the raw rows of all pages. Throws a WikiError for
// an answer with an error field or without rows, and when maxPages requests have not reached
// the end of the bucket; a bucket is never returned cut short.
export async function bucketAll(http, select, { pageSize = 5000, maxPages = 8 } = {}) {
  const rows = [];
  for (let page = 0; page < maxPages; page += 1) {
    const answer = await http.getJson(bucketUrl(select(pageSize, rows.length)));
    if (isObject(answer) && answer.error !== undefined) throw new WikiError(`${WIKI_HOST} refused the bucket query`, 'refused');
    if (!isObject(answer) || !Array.isArray(answer.bucket)) throw new WikiError(`${WIKI_HOST} sent a bucket answer without rows`);
    rows.push(...answer.bucket);
    const got = answer.bucket.length;
    if (got < pageSize && (got === 0 || got % ROUND_CAP !== 0)) return rows;
  }
  throw new WikiError(`${WIKI_HOST}: the bucket did not end within ${maxPages} requests of ${pageSize} rows`);
}

// The `continue` object of an answer the wiki cut off, as parameters of the next request: its
// keys are sent along and ask for the rest of that answer.
function continued(continuation) {
  return Object.entries(isObject(continuation) ? continuation : {})
    .filter(([, value]) => typeof value === 'string' || typeof value === 'number')
    .map(([key, value]) => `&${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('');
}

// The request of amendment 3.1 for at most 50 titles: the newest revision of each page, with
// its text (content: true) or with its id and time only. continuation: the `continue` object
// of an answer the wiki cut off.
export function pagesUrl(titles, { content, continuation = null }) {
  if (titles.length === 0 || titles.length > TITLES_PER_REQUEST) {
    throw new RangeError(`pagesUrl: 1 to ${TITLES_PER_REQUEST} titles, got ${titles.length}`);
  }
  const props = content ? ['content', 'timestamp', 'ids'] : ['ids', 'timestamp'];
  return `${WIKI_API}?action=query&prop=revisions&rvprop=${props.join('%7C')}&rvslots=main&redirects=1`
    + `&format=json&formatversion=2&titles=${titles.map(encodeURIComponent).join('%7C')}${continued(continuation)}`;
}

// One page of an answer as the loaders read it. Without a page it is a missing one.
function pageOf(page, askedTitle) {
  if (!isObject(page) || page.missing === true || page.invalid === true) {
    return { title: askedTitle, revid: null, timestamp: null, content: null, missing: true };
  }
  const revision = Array.isArray(page.revisions) && isObject(page.revisions[0]) ? page.revisions[0] : {};
  const text = revision.slots?.main?.content;
  return {
    title: page.title,
    revid: Number.isInteger(revision.revid) ? revision.revid : null,
    timestamp: typeof revision.timestamp === 'string' ? revision.timestamp : null,
    content: typeof text === 'string' ? text : null,
    missing: false,
  };
}

// → Map<askedTitle, { title, revid: int|null, timestamp: string|null, content: string|null, missing }>
// with an entry for every title asked for, in that order. `title` is the page's own title,
// which differs from the one asked for after a redirect. `missing` is true for a page the wiki
// does not have or does not mention. revid is null when the answer gives none; content is null
// unless it was asked for and given. 50 titles per request, one request after another.
// An answer that grows too large is cut off by the wiki: the pages that did not fit come
// without a revision, and a `continue` key says how to ask for the rest. That is followed, one
// request after the other, until the answer is whole; at most one more request per title of
// the batch, so an answer that never becomes whole ends the call.
// Throws a WikiError for an error answer, for one without pages, and for one that stays cut off.
export async function fetchPages(http, titles, { content }) {
  const asked = [...new Set(titles)];
  const result = new Map();
  for (let from = 0; from < asked.length; from += TITLES_PER_REQUEST) {
    const batch = asked.slice(from, from + TITLES_PER_REQUEST);
    const byTitle = new Map();
    // The wiki first tidies a title ("item_sets" is "Item sets"), then follows its redirect.
    const renamed = new Map();

    let continuation = null;
    for (let request = 0; ; request += 1) {
      const answer = await http.getJson(pagesUrl(batch, { content, continuation }));
      if (isObject(answer) && answer.error !== undefined) throw new WikiError(`${WIKI_HOST} refused the page request`, 'refused');
      if (!isObject(answer) || !Array.isArray(answer.query?.pages)) throw new WikiError(`${WIKI_HOST} sent a page answer without pages`);

      const { pages, normalized, redirects } = answer.query;
      for (const page of pages.filter(isObject)) {
        // A page is listed in every part of a cut-off answer, and has its revision in one.
        const held = byTitle.get(page.title);
        if (!held || (!Array.isArray(held.revisions) && Array.isArray(page.revisions))) byTitle.set(page.title, page);
      }
      for (const step of [...(Array.isArray(normalized) ? normalized : []), ...(Array.isArray(redirects) ? redirects : [])]) {
        if (isObject(step) && typeof step.from === 'string' && typeof step.to === 'string') renamed.set(step.from, step.to);
      }

      if (answer.continue === undefined) break;
      if (!isObject(answer.continue) || request >= batch.length) throw new WikiError(`${WIKI_HOST} sent only a part of the pages asked for`);
      continuation = answer.continue;
    }

    for (const title of batch) {
      let own = title;
      for (let hop = 0; hop < MAX_HOPS && renamed.has(own); hop += 1) own = renamed.get(own);
      result.set(title, pageOf(byTitle.get(own), title));
    }
  }
  return result;
}

// The request of amendment 3.2: one list of the pages of the main namespace whose titles begin
// with `prefix`, redirects left out, at most `limit` of them. continuation: as for pagesUrl.
// Without a prefix the request would list every page of the wiki, so one is required.
export function allPagesUrl(prefix, { limit = LIST_LIMIT, continuation = null } = {}) {
  if (typeof prefix !== 'string' || prefix === '') throw new TypeError('allPagesUrl: a prefix is required');
  if (!Number.isInteger(limit) || limit < 1 || limit > LIST_LIMIT) {
    throw new RangeError(`allPagesUrl: a limit of 1 to ${LIST_LIMIT}, got ${String(limit)}`);
  }
  return `${WIKI_API}?action=query&list=allpages&apnamespace=0&apprefix=${encodeURIComponent(prefix)}&aplimit=${limit}`
    + `&apfilterredir=nonredirects&format=json&formatversion=2${continued(continuation)}`;
}

// → [title]: the pages under `prefix`, each once, in the order of the wiki's list. A list the
// wiki cuts off comes with a `continue` key; that is followed, one request after the other.
// Throws a WikiError for an error answer, for one without a list, and when maxRequests
// requests have not reached the end; a list is never returned cut short.
export async function fetchAllPages(http, prefix, { maxRequests = 4 } = {}) {
  const titles = new Set();
  let continuation = null;
  for (let request = 0; request < maxRequests; request += 1) {
    const answer = await http.getJson(allPagesUrl(prefix, { continuation }));
    if (isObject(answer) && answer.error !== undefined) throw new WikiError(`${WIKI_HOST} refused the request for a list of pages`, 'refused');
    if (!isObject(answer) || !Array.isArray(answer.query?.allpages)) throw new WikiError(`${WIKI_HOST} sent an answer without a list of pages`);

    for (const page of answer.query.allpages) {
      if (isObject(page) && typeof page.title === 'string' && page.title !== '') titles.add(page.title);
    }

    if (answer.continue === undefined) return [...titles];
    if (!isObject(answer.continue)) throw new WikiError(`${WIKI_HOST} sent only a part of the list of pages`);
    continuation = answer.continue;
  }
  throw new WikiError(`${WIKI_HOST}: the list of pages did not end within ${maxRequests} requests`);
}
