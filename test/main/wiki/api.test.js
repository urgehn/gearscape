// The requests to the wiki's own API: bucket queries with paging, page requests in batches of
// 50 with redirects mapped back, the list of the pages under a prefix, and loadFirstValid for a
// file that has a mirror. Each case runs against a fake http whose getJson answers from a table
// of URL → answer.
import { describe, expect, it, vi } from 'vitest';
import {
  WIKI_API,
  WikiError,
  allPagesUrl,
  bucketAll,
  bucketSelect,
  bucketUrl,
  fetchAllPages,
  fetchPages,
  loadFirstValid,
  pagesUrl,
} from '../../../src/main/wiki/api.js';
import { fakeWiki } from './fakeWiki.js';

const API = 'https://oldschool.runescape.wiki/api.php';

// Answers each URL from the table and records the URLs in the order they were asked for.
function tableHttp(table) {
  const urls = [];
  return {
    urls,
    getJson: vi.fn(async (url) => {
      urls.push(url);
      if (!Object.hasOwn(table, url)) throw new Error(`no answer in the table for ${url}`);
      return table[url];
    }),
  };
}

// Resolves with the error a promise rejects with, and fails the test when it does not reject.
async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the call to fail');
}

const rowsOf = (count, from = 0) => Array.from({ length: count }, (_, i) => ({ page_name: `Page ${from + i}` }));
const select = (limit, offset) => `bucket('infobox_item').select('page_name').limit(${limit}).offset(${offset}).run()`;

// Bucket requests.
describe('api', () => {
  it('WIKI_API is the API of the Old School wiki', () => {
    expect(WIKI_API).toBe(API);
  });

  it('bucketUrl encodes the query', () => {
    const query = "bucket('infobox_item').select('page_name','item_id').limit(5000).offset(0).run()";

    expect(bucketUrl(query)).toBe(
      `${API}?action=bucket&format=json&formatversion=2&query=bucket('infobox_item').select('page_name'%2C'item_id').limit(5000).offset(0).run()`,
    );
    // Signs that would end the parameter or change its value arrive as written.
    const awkward = "bucket('x').where('page_name','Law & Order #1 + 50%').run()";
    expect(bucketUrl(awkward)).not.toMatch(/[&#+ ]Order|#1/);
    expect(new URL(bucketUrl(awkward)).searchParams.get('query')).toBe(awkward);
  });

  it('bucketSelect writes the request of the amendment, and an offset from the second page on', () => {
    const monsters = bucketSelect('infobox_monster', [
      'page_name', 'page_name_sub', 'name', 'slayer_category', 'slayer_level', 'slayer_experience', 'assigned_by', 'default_version', 'id', 'combat_level', 'attribute',
    ]);

    // Amendment 3.5, word for word.
    expect(monsters(5000, 0)).toBe(
      "bucket('infobox_monster').select('page_name','page_name_sub','name','slayer_category','slayer_level','slayer_experience','assigned_by','default_version','id','combat_level','attribute').limit(5000).run()",
    );
    expect(bucketSelect('recommended_equipment', ['page_name', 'page_name_sub', 'json'])(5000, 5000)).toBe(
      "bucket('recommended_equipment').select('page_name','page_name_sub','json').limit(5000).offset(5000).run()",
    );
  });

  it('bucketAll stops at the first short page', async () => {
    const http = tableHttp({
      [bucketUrl(select(5000, 0))]: { bucket: rowsOf(5000) },
      [bucketUrl(select(5000, 5000))]: { bucket: rowsOf(5000, 5000) },
      [bucketUrl(select(5000, 10000))]: { bucket: rowsOf(1900, 10000) },
    });
    const asked = vi.fn(select);

    const rows = await bucketAll(http, asked);

    expect(asked.mock.calls).toEqual([[5000, 0], [5000, 5000], [5000, 10000]]);
    expect(http.urls).toEqual([0, 5000, 10000].map((offset) => bucketUrl(select(5000, offset))));
    // 5000 + 5000 + 1900
    expect(rows).toHaveLength(11900);
    expect(rows[0]).toEqual({ page_name: 'Page 0' });
    expect(rows[11899]).toEqual({ page_name: 'Page 11899' });
  });

  it('bucketAll asks once when the first page is short, and takes an empty bucket as no rows', async () => {
    const http = tableHttp({ [bucketUrl(select(700, 0))]: { bucket: rowsOf(699) } });
    expect(await bucketAll(http, select, { pageSize: 700 })).toHaveLength(699);
    expect(http.urls).toHaveLength(1);

    expect(await bucketAll(tableHttp({ [bucketUrl(select(5000, 0))]: { bucket: [] } }), select)).toEqual([]);
  });

  it('bucketAll asks once more after a short page of a round length, which may be a cap of the server', async () => {
    // The server answered 500 rows where 5000 were asked for. That is the end of a bucket of 500
    // rows, or a server that caps a page at 500. One more request at that offset tells them apart.
    const capped = tableHttp({
      [bucketUrl(select(5000, 0))]: { bucket: rowsOf(500) },
      [bucketUrl(select(5000, 500))]: { bucket: rowsOf(155, 500) },
    });
    const rows = await bucketAll(capped, select);
    // 500 + 155
    expect(rows).toHaveLength(655);
    expect(rows[654]).toEqual({ page_name: 'Page 654' });
    expect(capped.urls).toEqual([0, 500].map((offset) => bucketUrl(select(5000, offset))));

    // A cap of 500 on a bucket of 1000 rows: 500, 500, and an empty answer that ends it.
    const twice = tableHttp({
      [bucketUrl(select(5000, 0))]: { bucket: rowsOf(500) },
      [bucketUrl(select(5000, 500))]: { bucket: rowsOf(500, 500) },
      [bucketUrl(select(5000, 1000))]: { bucket: [] },
    });
    expect(await bucketAll(twice, select)).toHaveLength(1000);
    expect(twice.urls).toHaveLength(3);

    // A bucket that really ends at 1000 rows costs one request more, which comes back empty.
    const whole = tableHttp({ [bucketUrl(select(5000, 0))]: { bucket: rowsOf(1000) }, [bucketUrl(select(5000, 1000))]: { bucket: [] } });
    expect(await bucketAll(whole, select)).toHaveLength(1000);
    expect(whole.urls).toHaveLength(2);

    // Any other short page is the end: 499 and 501 rows are asked for once.
    for (const count of [499, 501, 1250]) {
      const plain = tableHttp({ [bucketUrl(select(5000, 0))]: { bucket: rowsOf(count) } });
      expect(await bucketAll(plain, select)).toHaveLength(count);
      expect(plain.urls).toHaveLength(1);
    }

    // A capped bucket that does not end within maxPages requests fails; it is never cut short.
    const endless = tableHttp(Object.fromEntries([0, 500, 1000].map((offset) => [bucketUrl(select(5000, offset)), { bucket: rowsOf(500, offset) }])));
    const error = await failure(bucketAll(endless, select, { maxPages: 3 }));
    expect(error).toBeInstanceOf(WikiError);
    expect(error.message).toBe('oldschool.runescape.wiki: the bucket did not end within 3 requests of 5000 rows');
  });

  it('bucketAll asks for one page after the other, never two at a time', async () => {
    let finishFirst;
    const http = {
      getJson: vi.fn()
        .mockImplementationOnce(() => new Promise((resolve) => {
          finishFirst = () => resolve({ bucket: rowsOf(2) });
        }))
        .mockResolvedValueOnce({ bucket: rowsOf(1, 2) }),
    };

    const loading = bucketAll(http, select, { pageSize: 2 });
    await new Promise((resolve) => setImmediate(resolve));
    expect(http.getJson).toHaveBeenCalledTimes(1);

    finishFirst();
    expect(await loading).toHaveLength(3);
    expect(http.getJson).toHaveBeenCalledTimes(2);
  });

  it('bucketAll fails on an error field, on a missing bucket array and after maxPages', async () => {
    // The Bucket API answers a failed query with HTTP 200 and an error field.
    const refused = await failure(bucketAll(tableHttp({ [bucketUrl(select(5000, 0))]: { error: "attempt to index global 'Bucket' (a nil value)" } }), select));
    expect(refused).toBeInstanceOf(WikiError);
    expect(refused.kind).toBe('refused');
    expect(refused.message).toBe('oldschool.runescape.wiki refused the bucket query');

    for (const answer of [{}, { bucket: 'rows' }, { bucket: null }, null, 'text', []]) {
      const shapeless = await failure(bucketAll(tableHttp({ [bucketUrl(select(5000, 0))]: answer }), select));
      expect(shapeless).toBeInstanceOf(WikiError);
      expect(shapeless.kind).toBe('invalid');
      expect(shapeless.message).toBe('oldschool.runescape.wiki sent a bucket answer without rows');
    }

    // Three full pages with maxPages 3: the bucket has more rows than the loader was built for.
    const full = tableHttp(Object.fromEntries([0, 2, 4].map((offset) => [bucketUrl(select(2, offset)), { bucket: rowsOf(2, offset) }])));
    const endless = await failure(bucketAll(full, select, { pageSize: 2, maxPages: 3 }));
    expect(endless.kind).toBe('invalid');
    expect(endless.message).toBe('oldschool.runescape.wiki: the bucket did not end within 3 requests of 2 rows');
    expect(full.urls).toHaveLength(3);
  });

  it('bucketAll lets a failed request through as it is', async () => {
    const unreachable = new Error('Could not reach oldschool.runescape.wiki');
    const http = { getJson: vi.fn().mockRejectedValue(unreachable) };

    expect(await failure(bucketAll(http, select))).toBe(unreachable);
  });
});

// Page requests.
describe('api', () => {
  const page = (title, revid = 10) => ({ title, revid, timestamp: '2026-10-08T15:09:45Z', content: `text of ${title}` });

  it('pagesUrl asks for content or for revisions only', () => {
    const titles = ['Vorkath/Strategies', "K'ril Tsutsaroth/Strategies", 'Guide:Bossing Ladder'];
    const joined = "Vorkath%2FStrategies%7CK'ril%20Tsutsaroth%2FStrategies%7CGuide%3ABossing%20Ladder";

    expect(pagesUrl(titles, { content: true })).toBe(
      `${API}?action=query&prop=revisions&rvprop=content%7Ctimestamp%7Cids&rvslots=main&redirects=1&format=json&formatversion=2&titles=${joined}`,
    );
    expect(pagesUrl(titles, { content: false })).toBe(
      `${API}?action=query&prop=revisions&rvprop=ids%7Ctimestamp&rvslots=main&redirects=1&format=json&formatversion=2&titles=${joined}`,
    );
    // What the wiki reads from it is the request of amendment 3.1.
    const params = new URL(pagesUrl(titles, { content: true })).searchParams;
    expect(params.get('rvprop')).toBe('content|timestamp|ids');
    expect(params.get('titles')).toBe("Vorkath/Strategies|K'ril Tsutsaroth/Strategies|Guide:Bossing Ladder");
  });

  it('pagesUrl takes 1 to 50 titles', () => {
    const titles = Array.from({ length: 51 }, (_, i) => `Page ${i}`);

    expect(() => pagesUrl(titles, { content: true })).toThrow(RangeError);
    expect(() => pagesUrl([], { content: true })).toThrow(RangeError);
    expect(new URL(pagesUrl(titles.slice(0, 50), { content: false })).searchParams.get('titles').split('|')).toHaveLength(50);
  });

  it('fetchPages sends 50 titles per request, in order', async () => {
    const titles = Array.from({ length: 120 }, (_, i) => `Page ${i}`);
    const wiki = fakeWiki({ pages: titles.map((title, i) => page(title, 500 + i)) });

    const pages = await fetchPages(wiki.http, titles, { content: true });

    // 120 titles: 50 + 50 + 20
    expect(wiki.pageRequests().map((request) => request.titles)).toEqual([titles.slice(0, 50), titles.slice(50, 100), titles.slice(100)]);
    expect(wiki.urls).toEqual([0, 50, 100].map((from) => pagesUrl(titles.slice(from, from + 50), { content: true })));
    expect([...pages.keys()]).toEqual(titles);
    expect(pages.get('Page 119')).toEqual({ title: 'Page 119', revid: 619, timestamp: '2026-10-08T15:09:45Z', content: 'text of Page 119', missing: false });
  });

  it('fetchPages asks for one batch after the other, never two at a time', async () => {
    const titles = Array.from({ length: 60 }, (_, i) => `Page ${i}`);
    const wiki = fakeWiki({ pages: titles.map((title) => page(title)) });
    let finishFirst;
    const http = {
      getJson: vi.fn()
        .mockImplementationOnce((url) => new Promise((resolve) => {
          finishFirst = () => resolve(wiki.answer(url));
        }))
        .mockImplementation(async (url) => wiki.answer(url)),
    };

    const loading = fetchPages(http, titles, { content: false });
    await new Promise((resolve) => setImmediate(resolve));
    expect(http.getJson).toHaveBeenCalledTimes(1);

    finishFirst();
    expect((await loading).size).toBe(60);
    expect(http.getJson).toHaveBeenCalledTimes(2);
  });

  it('fetchPages reads the revision id, the time and the content, and no content when none was asked for', async () => {
    const wiki = fakeWiki({ pages: [page('Boss', 15346704)] });

    expect((await fetchPages(wiki.http, ['Boss'], { content: true })).get('Boss')).toEqual({
      title: 'Boss', revid: 15346704, timestamp: '2026-10-08T15:09:45Z', content: 'text of Boss', missing: false,
    });
    expect((await fetchPages(wiki.http, ['Boss'], { content: false })).get('Boss')).toEqual({
      title: 'Boss', revid: 15346704, timestamp: '2026-10-08T15:09:45Z', content: null, missing: false,
    });
    expect(wiki.pageRequests().map((request) => request.content)).toEqual([true, false]);
  });

  // Amendment 20.2: the request without content was never run; an answer may lack the id.
  it('fetchPages gives revid null for an answer without one', async () => {
    const wiki = fakeWiki({ pages: [page('Boss')], revids: false });

    expect((await fetchPages(wiki.http, ['Boss'], { content: false })).get('Boss')).toEqual({
      title: 'Boss', revid: null, timestamp: '2026-10-08T15:09:45Z', content: null, missing: false,
    });
    // A page the wiki lists without any revision is known to exist and nothing more.
    const bare = tableHttp({ [pagesUrl(['Boss'], { content: false })]: { query: { pages: [{ pageid: 7, ns: 0, title: 'Boss' }] } } });
    expect((await fetchPages(bare, ['Boss'], { content: false })).get('Boss')).toEqual({ title: 'Boss', revid: null, timestamp: null, content: null, missing: false });
  });

  it('fetchPages maps a redirect back to the requested title', async () => {
    const wiki = fakeWiki({
      pages: [page('Pay-to-play Melee training', 77), page('Boss', 78)],
      redirects: { 'Pay-to-play melee training': 'Pay-to-play Melee training' },
    });

    const pages = await fetchPages(wiki.http, ['Pay-to-play melee training', 'Boss'], { content: true });

    expect([...pages.keys()]).toEqual(['Pay-to-play melee training', 'Boss']);
    expect(pages.get('Pay-to-play melee training')).toEqual({
      title: 'Pay-to-play Melee training', revid: 77, timestamp: '2026-10-08T15:09:45Z', content: 'text of Pay-to-play Melee training', missing: false,
    });
    expect(pages.has('Pay-to-play Melee training')).toBe(false);
  });

  it('fetchPages follows a normalised title and then its redirect', async () => {
    const answer = {
      batchcomplete: true,
      query: {
        normalized: [{ fromencoded: false, from: 'item_sets', to: 'Item sets' }],
        redirects: [{ from: 'Item sets', to: 'Item set' }],
        pages: [{ pageid: 42799, ns: 0, title: 'Item set', revisions: [{ revid: 15346704, parentid: 15296141, timestamp: '2026-09-16T17:04:31Z' }] }],
      },
    };
    const http = tableHttp({ [pagesUrl(['item_sets', 'Item set'], { content: false })]: answer });

    const pages = await fetchPages(http, ['item_sets', 'Item set'], { content: false });

    const expected = { title: 'Item set', revid: 15346704, timestamp: '2026-09-16T17:04:31Z', content: null, missing: false };
    expect(pages.get('item_sets')).toEqual(expected);
    expect(pages.get('Item set')).toEqual(expected);
  });

  it('fetchPages does not follow redirects in a circle', async () => {
    const answer = { query: { redirects: [{ from: 'A', to: 'B' }, { from: 'B', to: 'A' }], pages: [] } };

    const pages = await fetchPages(tableHttp({ [pagesUrl(['A'], { content: false })]: answer }), ['A'], { content: false });

    expect(pages.get('A').missing).toBe(true);
  });

  it('fetchPages marks a missing page', async () => {
    const wiki = fakeWiki({ pages: [page('Boss')] });

    const pages = await fetchPages(wiki.http, ['Grand Exchange item sets', 'Boss'], { content: true });
    expect(pages.get('Grand Exchange item sets')).toEqual({ title: 'Grand Exchange item sets', revid: null, timestamp: null, content: null, missing: true });
    expect(pages.get('Boss').missing).toBe(false);

    // A title the answer does not mention at all is missing too.
    const silent = tableHttp({ [pagesUrl(['Boss', 'Special:Search'], { content: true })]: wiki.answer(pagesUrl(['Boss'], { content: true })) });
    expect((await fetchPages(silent, ['Boss', 'Special:Search'], { content: true })).get('Special:Search')).toEqual({
      title: 'Special:Search', revid: null, timestamp: null, content: null, missing: true,
    });
  });

  it('pagesUrl carries what a cut-off answer says to continue with', () => {
    const plain = pagesUrl(['Boss', 'Zulrah'], { content: true });

    expect(pagesUrl(['Boss', 'Zulrah'], { content: true, continuation: null })).toBe(plain);
    expect(pagesUrl(['Boss', 'Zulrah'], { content: true, continuation: {} })).toBe(plain);
    // The wiki's own keys and values, written so that they arrive as they were sent.
    const next = pagesUrl(['Boss', 'Zulrah'], { content: true, continuation: { rvcontinue: '42799|15346704', continue: '||' } });
    expect(next).toBe(`${plain}&rvcontinue=42799%7C15346704&continue=%7C%7C`);
    expect(new URL(next).searchParams.get('rvcontinue')).toBe('42799|15346704');
    expect(new URL(next).searchParams.get('continue')).toBe('||');
    expect(new URL(next).searchParams.get('titles')).toBe('Boss|Zulrah');
  });

  it('fetchPages follows a continue key until the answer is whole', async () => {
    // The wiki cuts an answer that grows too large: the pages it could not fit come without a
    // revision, and `continue` says how to ask for the rest. Three pages in three answers.
    const titles = ['Boss', 'Zulrah', 'Vorkath'];
    const wiki = fakeWiki({ pages: titles.map((title, i) => page(title, 100 + i)) });
    const whole = wiki.answer(pagesUrl(titles, { content: true }));
    const only = (kept) => whole.query.pages.map((entry) => (kept.includes(entry.title) ? entry : { pageid: entry.pageid, ns: 0, title: entry.title }));
    const first = { continue: { rvcontinue: '1001|101', continue: '||' }, query: { pages: only(['Boss']) } };
    const second = { continue: { rvcontinue: '1002|102', continue: '||' }, query: { pages: only(['Zulrah']) } };
    const third = { batchcomplete: true, query: { pages: only(['Vorkath']) } };
    const http = tableHttp({
      [pagesUrl(titles, { content: true })]: first,
      [pagesUrl(titles, { content: true, continuation: first.continue })]: second,
      [pagesUrl(titles, { content: true, continuation: second.continue })]: third,
    });

    const pages = await fetchPages(http, titles, { content: true });

    expect(http.urls).toHaveLength(3);
    expect([...pages.keys()]).toEqual(titles);
    for (const [i, title] of titles.entries()) {
      expect(pages.get(title)).toEqual({ title, revid: 100 + i, timestamp: '2026-10-08T15:09:45Z', content: `text of ${title}`, missing: false });
    }
    // One request after the other: the second is asked for only when the first has answered.
    expect(http.getJson.mock.invocationCallOrder).toEqual([...http.getJson.mock.invocationCallOrder].sort((a, b) => a - b));
  });

  it('fetchPages keeps redirects and missing pages across a continued answer', async () => {
    const titles = ['Old name', 'Gone', 'Boss'];
    const first = {
      continue: { rvcontinue: '7|8', continue: '||' },
      query: {
        redirects: [{ from: 'Old name', to: 'New name' }],
        pages: [{ ns: 0, title: 'Gone', missing: true }, { pageid: 1, ns: 0, title: 'New name', revisions: [{ revid: 5, timestamp: 't', slots: { main: { content: 'new' } } }] }, { pageid: 2, ns: 0, title: 'Boss' }],
      },
    };
    const second = {
      batchcomplete: true,
      query: { pages: [{ ns: 0, title: 'Gone', missing: true }, { pageid: 1, ns: 0, title: 'New name' }, { pageid: 2, ns: 0, title: 'Boss', revisions: [{ revid: 6, timestamp: 'u', slots: { main: { content: 'boss' } } }] }] },
    };
    const http = tableHttp({
      [pagesUrl(titles, { content: true })]: first,
      [pagesUrl(titles, { content: true, continuation: first.continue })]: second,
    });

    const pages = await fetchPages(http, titles, { content: true });

    expect(pages.get('Old name')).toEqual({ title: 'New name', revid: 5, timestamp: 't', content: 'new', missing: false });
    expect(pages.get('Gone')).toMatchObject({ missing: true });
    expect(pages.get('Boss')).toEqual({ title: 'Boss', revid: 6, timestamp: 'u', content: 'boss', missing: false });
  });

  it('fetchPages gives up on an answer that never becomes whole', async () => {
    // A `continue` that leads nowhere: the same cut-off answer again and again. No more
    // requests than the batch has titles are spent on it.
    const titles = ['Boss', 'Zulrah'];
    const stuck = { continue: { rvcontinue: '1|1', continue: '||' }, query: { pages: [{ pageid: 1, ns: 0, title: 'Boss' }, { pageid: 2, ns: 0, title: 'Zulrah' }] } };
    const http = { getJson: vi.fn(async () => stuck) };

    const cut = await failure(fetchPages(http, titles, { content: true }));

    expect(cut).toBeInstanceOf(WikiError);
    expect(cut.kind).toBe('invalid');
    expect(cut.message).toBe('oldschool.runescape.wiki sent only a part of the pages asked for');
    // The first request and one more for each title.
    expect(http.getJson).toHaveBeenCalledTimes(3);
    // A `continue` that is no object says nothing to continue with.
    const odd = { ...stuck, continue: 'yes' };
    expect((await failure(fetchPages({ getJson: vi.fn(async () => odd) }, titles, { content: true }))).message).toBe(cut.message);
  });

  it('fetchPages fails on an error answer and on an answer without pages', async () => {
    const url = pagesUrl(['Boss'], { content: true });

    const refused = await failure(fetchPages(tableHttp({ [url]: { error: { code: 'toomanyvalues', info: 'Too many values supplied for parameter "titles".' } } }), ['Boss'], { content: true }));
    expect(refused.kind).toBe('refused');
    expect(refused.message).toBe('oldschool.runescape.wiki refused the page request');

    for (const answer of [{}, { query: {} }, { query: { pages: {} } }, null, []]) {
      const shapeless = await failure(fetchPages(tableHttp({ [url]: answer }), ['Boss'], { content: true }));
      expect(shapeless.kind).toBe('invalid');
      expect(shapeless.message).toBe('oldschool.runescape.wiki sent a page answer without pages');
    }
  });

  it('fetchPages asks for a title once and for nothing when there are no titles', async () => {
    const wiki = fakeWiki({ pages: [page('Boss')] });

    expect([...(await fetchPages(wiki.http, ['Boss', 'Boss'], { content: false })).keys()]).toEqual(['Boss']);
    expect(wiki.pageRequests()).toEqual([{ content: false, titles: ['Boss'] }]);

    expect((await fetchPages(wiki.http, [], { content: true })).size).toBe(0);
    expect(wiki.urls).toHaveLength(1);
  });
});

// The list of the pages under a prefix.
describe('api', () => {
  const PREFIX = 'Slayer task/';
  // Amendment 3.2, word for word.
  const LIST_URL = `${API}?action=query&list=allpages&apnamespace=0&apprefix=Slayer%20task%2F&aplimit=500&apfilterredir=nonredirects&format=json&formatversion=2`;
  const listed = (...names) => names.map((name, i) => ({ pageid: 298000 + i, ns: 0, title: `${PREFIX}${name}` }));
  const titles = (...names) => names.map((name) => `${PREFIX}${name}`);

  it('allPagesUrl asks for the pages under a prefix, without redirects', () => {
    expect(allPagesUrl(PREFIX)).toBe(LIST_URL);
    expect(allPagesUrl(PREFIX, {})).toBe(LIST_URL);
    expect(allPagesUrl(PREFIX, { limit: 500, continuation: null })).toBe(LIST_URL);

    const params = new URL(LIST_URL).searchParams;
    expect(params.get('apprefix')).toBe('Slayer task/');
    expect(params.get('apnamespace')).toBe('0');
    expect(params.get('apfilterredir')).toBe('nonredirects');

    // Signs that would end the parameter or change its value arrive as written.
    const awkward = 'Law & Order #1 + 50%/';
    expect(new URL(allPagesUrl(awkward)).searchParams.get('apprefix')).toBe(awkward);
    expect(new URL(allPagesUrl(awkward)).searchParams.get('aplimit')).toBe('500');
  });

  it('allPagesUrl carries a limit and what a cut-off list says to continue with', () => {
    expect(new URL(allPagesUrl(PREFIX, { limit: 50 })).searchParams.get('aplimit')).toBe('50');
    expect(allPagesUrl(PREFIX, { continuation: {} })).toBe(LIST_URL);

    // The wiki's own keys and values, written so that they arrive as they were sent.
    const next = allPagesUrl(PREFIX, { continuation: { apcontinue: 'Slayer_task/Dust_devils', continue: '-||' } });
    expect(next).toBe(`${LIST_URL}&apcontinue=Slayer_task%2FDust_devils&continue=-%7C%7C`);
    expect(new URL(next).searchParams.get('apcontinue')).toBe('Slayer_task/Dust_devils');
    expect(new URL(next).searchParams.get('continue')).toBe('-||');
    expect(new URL(next).searchParams.get('apprefix')).toBe('Slayer task/');
  });

  // Without a prefix the request would list the whole wiki, 500 pages at a time.
  it('allPagesUrl takes a prefix that is a text and a limit of 1 to 500', () => {
    for (const prefix of ['', undefined, null, 7, ['Slayer task/']]) expect(() => allPagesUrl(prefix), String(prefix)).toThrow(TypeError);
    for (const limit of [0, 501, -1, 1.5, '50', null, NaN]) expect(() => allPagesUrl(PREFIX, { limit }), String(limit)).toThrow(RangeError);
    expect(new URL(allPagesUrl(PREFIX, { limit: 1 })).searchParams.get('aplimit')).toBe('1');
  });

  it('fetchAllPages reads the titles of a list that fits one answer', async () => {
    const http = tableHttp({ [LIST_URL]: { batchcomplete: true, query: { allpages: listed('Aberrant spectres', 'Abyssal demons', 'Ankou') } } });

    expect(await fetchAllPages(http, PREFIX)).toEqual(titles('Aberrant spectres', 'Abyssal demons', 'Ankou'));
    expect(http.urls).toEqual([LIST_URL]);

    // A list without a page is a list; what the caller makes of it is the caller's business.
    expect(await fetchAllPages(tableHttp({ [LIST_URL]: { batchcomplete: true, query: { allpages: [] } } }), PREFIX)).toEqual([]);
  });

  it('fetchAllPages follows a continue key and stops at maxRequests', async () => {
    const first = { continue: { apcontinue: 'Slayer_task/Bats', continue: '-||' }, query: { allpages: listed('Aberrant spectres', 'Ankou') } };
    const second = { continue: { apcontinue: 'Slayer_task/Cows', continue: '-||' }, query: { allpages: listed('Bats', 'Bears') } };
    const third = { batchcomplete: true, query: { allpages: listed('Cows') } };
    const table = {
      [LIST_URL]: first,
      [allPagesUrl(PREFIX, { continuation: first.continue })]: second,
      [allPagesUrl(PREFIX, { continuation: second.continue })]: third,
    };
    const http = tableHttp(table);

    expect(await fetchAllPages(http, PREFIX)).toEqual(titles('Aberrant spectres', 'Ankou', 'Bats', 'Bears', 'Cows'));
    expect(http.urls).toEqual(Object.keys(table));
    // One request after the other: the second is asked for only when the first has answered.
    expect(http.getJson.mock.invocationCallOrder).toEqual([...http.getJson.mock.invocationCallOrder].sort((a, b) => a - b));

    // Three requests are just enough for this list.
    expect(await fetchAllPages(tableHttp(table), PREFIX, { maxRequests: 3 })).toHaveLength(5);
    // With two it has not ended: the list is never returned cut short, and no third is sent.
    const short = tableHttp(table);
    const cut = await failure(fetchAllPages(short, PREFIX, { maxRequests: 2 }));
    expect(cut).toBeInstanceOf(WikiError);
    expect(cut.kind).toBe('invalid');
    expect(cut.message).toBe('oldschool.runescape.wiki: the list of pages did not end within 2 requests');
    expect(short.urls).toHaveLength(2);
  });

  it('fetchAllPages gives up after four requests on a list that never ends', async () => {
    // A `continue` that leads nowhere: the same part of the list again and again.
    const stuck = { continue: { apcontinue: 'Slayer_task/Bats', continue: '-||' }, query: { allpages: listed('Aberrant spectres') } };
    const http = { getJson: vi.fn(async () => stuck) };

    const endless = await failure(fetchAllPages(http, PREFIX));

    expect(endless.message).toBe('oldschool.runescape.wiki: the list of pages did not end within 4 requests');
    expect(http.getJson).toHaveBeenCalledTimes(4);
    // A `continue` that is no object says nothing to continue with.
    const odd = await failure(fetchAllPages({ getJson: vi.fn(async () => ({ ...stuck, continue: 'yes' })) }, PREFIX));
    expect(odd).toBeInstanceOf(WikiError);
    expect(odd.message).toBe('oldschool.runescape.wiki sent only a part of the list of pages');
  });

  it('fetchAllPages lists a title once and skips an entry without one', async () => {
    const allpages = [...listed('Bats'), { pageid: 4, ns: 0 }, null, 'Slayer task/Cows', { title: 7 }, { title: '' }, ...listed('Bats', 'Bears')];

    expect(await fetchAllPages(tableHttp({ [LIST_URL]: { query: { allpages } } }), PREFIX)).toEqual(titles('Bats', 'Bears'));
  });

  it('fetchAllPages refuses an answer with an error field', async () => {
    const refused = await failure(fetchAllPages(tableHttp({ [LIST_URL]: { error: { code: 'invalidparammix', info: 'The "apprefix" parameter is wrong.' } } }), PREFIX));
    expect(refused).toBeInstanceOf(WikiError);
    expect(refused.kind).toBe('refused');
    expect(refused.message).toBe('oldschool.runescape.wiki refused the request for a list of pages');

    // An answer to another question: pages, or nothing at all.
    for (const answer of [{}, { query: {} }, { query: { allpages: {} } }, { query: { pages: [] } }, null, 'text', []]) {
      const shapeless = await failure(fetchAllPages(tableHttp({ [LIST_URL]: answer }), PREFIX));
      expect(shapeless).toBeInstanceOf(WikiError);
      expect(shapeless.kind).toBe('invalid');
      expect(shapeless.message).toBe('oldschool.runescape.wiki sent an answer without a list of pages');
    }
  });

  it('fetchAllPages lets a failed request through as it is, and asks for nothing without a prefix', async () => {
    const unreachable = new Error('Could not reach oldschool.runescape.wiki');
    expect(await failure(fetchAllPages({ getJson: vi.fn().mockRejectedValue(unreachable) }, PREFIX))).toBe(unreachable);

    const http = { getJson: vi.fn() };
    expect(await failure(fetchAllPages(http, ''))).toBeInstanceOf(TypeError);
    expect(http.getJson).not.toHaveBeenCalled();
  });

  it('fetchAllPages pages through the stand-in for the wiki as through the wiki', async () => {
    const names = ['Aberrant spectres', 'Ankou', 'Bats', 'Bears', 'Cows'];
    const wiki = fakeWiki({ listed: [...titles(...names), 'Boss'], listCap: 2 });

    expect(await fetchAllPages(wiki.http, PREFIX)).toEqual(titles(...names));
    // Five titles, two per answer: three requests, each from where the last one ended.
    expect(wiki.listRequests()).toEqual([
      { prefix: PREFIX, from: null },
      { prefix: PREFIX, from: 'Slayer_task/Bats' },
      { prefix: PREFIX, from: 'Slayer_task/Cows' },
    ]);
    expect(wiki.pageRequests()).toEqual([]);
  });
});

// A file with a mirror.
describe('api', () => {
  const CDN = 'https://tools.runescape.wiki/osrs-dps/cdn/json/monsters.json';
  const MIRROR = 'https://raw.githubusercontent.com/weirdgloop/osrs-dps-calc/main/cdn/json/monsters.json';
  const atLeastTwo = (json) => {
    if (!Array.isArray(json) || json.length < 2) throw new Error('monsters: too few rows');
    return json;
  };

  it('loadFirstValid takes the first answer that validates and names the hosts that failed', async () => {
    const rows = [{ name: 'Vorkath' }, { name: 'Zulrah' }];

    const first = { getJson: vi.fn(async () => rows) };
    expect(await loadFirstValid(first, [CDN, MIRROR], atLeastTwo)).toBe(rows);
    expect(first.getJson).toHaveBeenCalledExactlyOnceWith(CDN, { anyContentType: false });

    // An answer that does not validate counts as a failed URL; GitHub raw serves JSON as text/plain.
    const second = { getJson: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce(rows) };
    expect(await loadFirstValid(second, [CDN, MIRROR], atLeastTwo)).toBe(rows);
    expect(second.getJson).toHaveBeenNthCalledWith(2, MIRROR, { anyContentType: true });

    // An HTTP error names its host already; a validation error gets the host added.
    const none = { getJson: vi.fn().mockRejectedValueOnce(new Error('tools.runescape.wiki answered HTTP 503')).mockResolvedValueOnce([]) };
    await expect(loadFirstValid(none, [CDN, MIRROR], atLeastTwo)).rejects.toHaveProperty(
      'message',
      'tools.runescape.wiki answered HTTP 503; raw.githubusercontent.com: monsters: too few rows',
    );
  });

  it('loadFirstValid returns what the validator returns and reports a failure that is not an Error', async () => {
    const http = { getJson: vi.fn(async () => ({ rows: 3 })) };
    expect(await loadFirstValid(http, [CDN], (json) => json.rows)).toBe(3);

    const broken = { getJson: vi.fn().mockRejectedValue('boom') };
    await expect(loadFirstValid(broken, [CDN], atLeastTwo)).rejects.toHaveProperty('message', 'tools.runescape.wiki: boom');
  });
});
