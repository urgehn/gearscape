// A stand-in for the wiki's API in the loader tests. It holds bucket rows and pages, reads a
// request URL the way the wiki would, and answers in the shapes the saved answers have: a
// bucket answer is { bucketQuery, bucket } or { error }, a page answer is the MediaWiki
// formatversion 2 answer. Every URL asked for is recorded. Nothing here touches the network.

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
// others:    { [url]: json | Error } for requests to other hosts
export function fakeWiki({ buckets = {}, pages = [], redirects = {}, refuse = [], revids = true, others = {} } = {}) {
  const urls = [];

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
    throw new Error(`${host} answered HTTP 400`);
  }

  return {
    urls,
    answer,
    http: { getJson: async (url) => answer(url) },
    // The bucket queries and the page requests asked for so far, read back from the URLs.
    bucketQueries: () => urls.map((url) => new URL(url).searchParams.get('query')).filter((query) => query !== null),
    pageRequests: () => urls
      .map((url) => new URL(url).searchParams)
      .filter((params) => params.get('action') === 'query')
      .map((params) => ({ content: params.get('rvprop').split('|').includes('content'), titles: params.get('titles').split('|') })),
  };
}
