// A stand-in for the wiki's API in the loader tests. It holds bucket rows and pages, reads a
// request URL the way the wiki would, and answers in the shapes the saved answers have: a
// bucket answer is { bucketQuery, bucket } or { error }, a page answer, the answer to a list
// of pages, a rendered page and an expanded text are the MediaWiki formatversion 2 answers. Every
// URL asked for is recorded. Nothing here touches the network.

export const WIKI_HOST = 'oldschool.runescape.wiki';

const quoted = (text) => [...text.matchAll(/'([^']*)'/g)].map((match) => match[1]);
const numberIn = (query, call) => {
  const match = new RegExp(`\\.${call}\\((\\d+)\\)`).exec(query);
  return match ? Number(match[1]) : null;
};

// What a bucket query asks for: bucket('name').select('a','b').limit(n).offset(m).run()
function readBucketQuery(query) {
  const match = /^bucket\('([^']+)'\)\.select\(([^)]*)\)((?:\.(?:limit|offset)\(\d+\))*)\.run\(\)$/.exec(query);
  if (!match) return null;
  return { bucket: match[1], fields: quoted(match[2]), limit: numberIn(match[3], 'limit'), offset: numberIn(match[3], 'offset') ?? 0 };
}

// buckets:   { [bucketName]: [row] }; a row is answered with the selected fields it has
// pages:     [{ title, revid, timestamp, content }]; a title that is not listed is a missing page
// redirects: { [from]: to }
// refuse:    field names; a bucket query that selects one is answered with an error
// revids:    false leaves the revision id out of every page answer
// listed:    [title]: what a list of pages names, in this order; without it, the titles of `pages`
// listCap:   the most titles one list answer holds, as a server that pages below what was asked for
// rendered:  { [page]: html }: what action=parse answers for a page (prop=text); another page is a
//            missing one, which the wiki answers with an error field
// globals:   { [key]: value }: what action=expandtemplates expands {{Globals|<key>}} to; a key
//            that is not listed expands to the wiki's Lua error, as the wiki does
// others:    { [url]: json | Error } for requests to other hosts, or in place of an answer of this one
export function fakeWiki({ buckets = {}, pages = [], redirects = {}, refuse = [], revids = true, listed = null, listCap = Infinity, rendered = {}, globals = {}, others = {} } = {}) {
  const urls = [];

  // A rendered page (action=parse, formatversion 2).
  function parseAnswer(params) {
    const page = params.get('page') ?? '';
    if (!Object.hasOwn(rendered, page)) return { error: { code: 'missingtitle', info: "The page you specified doesn't exist." } };
    return { parse: { title: page, pageid: 3000, text: rendered[page] } };
  }

  // The text with each {{Globals|<key>}} expanded (action=expandtemplates, prop=wikitext).
  function expandAnswer(params) {
    const text = params.get('text') ?? '';
    const wikitext = text.replace(/\{\{Globals\|([^}]*)\}\}/g, (_, key) => (Object.hasOwn(globals, key)
      ? String(globals[key])
      : `<strong class="error"><span class="scribunto-error">Lua error in Module:Globals at line 30: no such global "${key}".</span></strong>`));
    return { expandtemplates: { wikitext } };
  }

  function bucketAnswer(query) {
    const asked = readBucketQuery(query);
    if (!asked || asked.limit === null || !Object.hasOwn(buckets, asked.bucket) || asked.fields.some((field) => refuse.includes(field))) {
      // The wiki's own words for a failed query. No message of the app may repeat them.
      return { error: "attempt to index global 'Bucket' (a nil value)" };
    }
    const rows = buckets[asked.bucket].slice(asked.offset, asked.offset + asked.limit);
    return {
      bucketQuery: query,
      bucket: rows.map((row) => Object.fromEntries(asked.fields.filter((field) => Object.hasOwn(row, field)).map((field) => [field, row[field]]))),
    };
  }

  function pagesAnswer(params) {
    const props = (params.get('rvprop') ?? '').split('|');
    const used = [];
    const answered = new Map();
    for (const asked of (params.get('titles') ?? '').split('|')) {
      const title = Object.hasOwn(redirects, asked) ? redirects[asked] : asked;
      if (title !== asked) used.push({ from: asked, to: title });
      const page = pages.find((candidate) => candidate.title === title);
      if (!page) {
        answered.set(title, { ns: 0, title, missing: true });
        continue;
      }
      const revision = {};
      if (props.includes('ids') && revids) Object.assign(revision, { revid: page.revid, parentid: 1 });
      if (props.includes('timestamp')) revision.timestamp = page.timestamp;
      if (props.includes('content')) revision.slots = { main: { contentmodel: 'wikitext', contentformat: 'text/x-wiki', content: page.content } };
      answered.set(title, { pageid: 1000 + pages.indexOf(page), ns: 0, title, revisions: [revision] });
    }
    const query = { pages: [...answered.values()] };
    if (used.length > 0) query.redirects = used;
    return { batchcomplete: true, query };
  }

  // The pages under a prefix (list=allpages). An answer that does not hold them all names, as
  // the wiki does, the title the next one starts at, written with underscores.
  function listAnswer(params) {
    const under = (listed ?? pages.map((page) => page.title)).filter((title) => title.startsWith(params.get('apprefix') ?? ''));
    const from = params.get('apcontinue');
    const start = from === null ? 0 : Math.max(0, under.findIndex((title) => title.replaceAll(' ', '_') === from));
    const end = start + Math.min(Number(params.get('aplimit') ?? 10), listCap);
    const answer = { batchcomplete: true, query: { allpages: under.slice(start, end).map((title, i) => ({ pageid: 2000 + start + i, ns: 0, title })) } };
    if (end < under.length) answer.continue = { apcontinue: under[end].replaceAll(' ', '_'), continue: '-||' };
    return answer;
  }

  // → the JSON the request is answered with. Throws for a host that is not known here.
  function answer(url) {
    urls.push(url);
    if (Object.hasOwn(others, url)) {
      if (others[url] instanceof Error) throw others[url];
      return others[url];
    }
    const { host, pathname, searchParams } = new URL(url);
    if (host !== WIKI_HOST || pathname !== '/api.php') throw new Error(`Could not reach ${host}`);
    if (searchParams.get('format') !== 'json' || searchParams.get('formatversion') !== '2') throw new Error(`${host} sent text/html instead of JSON`);
    if (searchParams.get('action') === 'bucket') return bucketAnswer(searchParams.get('query') ?? '');
    if (searchParams.get('action') === 'query' && searchParams.get('prop') === 'revisions') return pagesAnswer(searchParams);
    if (searchParams.get('action') === 'query' && searchParams.get('list') === 'allpages') return listAnswer(searchParams);
    if (searchParams.get('action') === 'parse' && searchParams.get('prop') === 'text') return parseAnswer(searchParams);
    if (searchParams.get('action') === 'expandtemplates' && searchParams.get('prop') === 'wikitext') return expandAnswer(searchParams);
    throw new Error(`${host} answered HTTP 400`);
  }

  return {
    urls,
    answer,
    http: { getJson: async (url) => answer(url) },
    // The bucket queries, the page requests and the list requests asked for so far, read back
    // from the URLs.
    bucketQueries: () => urls.map((url) => new URL(url).searchParams.get('query')).filter((query) => query !== null),
    pageRequests: () => urls
      .map((url) => new URL(url).searchParams)
      .filter((params) => params.get('action') === 'query' && params.get('prop') === 'revisions')
      .map((params) => ({ content: params.get('rvprop').split('|').includes('content'), titles: params.get('titles').split('|') })),
    listRequests: () => urls
      .map((url) => new URL(url).searchParams)
      .filter((params) => params.get('action') === 'query' && params.get('list') === 'allpages')
      .map((params) => ({ prefix: params.get('apprefix'), from: params.get('apcontinue') })),
    // The texts asked to be expanded (action=expandtemplates).
    expandRequests: () => urls
      .map((url) => new URL(url).searchParams)
      .filter((params) => params.get('action') === 'expandtemplates')
      .map((params) => params.get('text')),
  };
}
