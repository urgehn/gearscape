// The loader of the gear-tables dataset: one bucket request, a revision check, the content of
// the pages that changed, and per page the pair of wikitext and bucket tables that line up.
// It runs against a fake wiki holding three golden pages and their bucket rows.
import { describe, expect, it } from 'vitest';
import { bucketUrl, pagesUrl } from '../../../src/main/wiki/api.js';
import { DEFAULT_LIMITS, buildGearTables, loadGearTables } from '../../../src/main/wiki/gearTables.js';
import { normaliseGearBucketRows, parsePage } from '../../../src/shared/setup/page.js';
import { rawBucketRows, rawPage } from '../../shared/setup/data.js';
import { fakeWiki } from './fakeWiki.js';

const KRIL = "K'ril Tsutsaroth/Strategies";
const F2P = 'Free-to-play Melee training';
const VORKATH = 'Vorkath/Strategies';
// In the order of the bucket rows.
const TITLES = [KRIL, F2P, VORKATH];
// The fixture pages were saved without revision ids.
const REVIDS = { [KRIL]: 501, [F2P]: 502, [VORKATH]: 503 };

const T0 = Date.UTC(2026, 9, 13, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;
const T1 = T0 + DAY;
const T2 = T1 + DAY;

// Amendment 17.6: one request with limit(5000).
const BUCKET_URL = bucketUrl("bucket('recommended_equipment').select('page_name','page_name_sub','json').limit(5000).run()");
// The three pages hold 5 + 1 + 2 = 8 gear tables.
const SMALL = { ...DEFAULT_LIMITS, minTables: 8, minPages: 3, minAligned: 2 };

const bucketRows = (titles = TITLES) => rawBucketRows().filter((row) => titles.includes(row.page_name));
const tablesOf = (title, rows = bucketRows()) => normaliseGearBucketRows(rows).byPage[title];
// The pages as the wiki holds them; `changes` replaces fields of single pages, null removes a page.
const wikiPages = (changes = {}) => TITLES
  .filter((title) => changes[title] !== null)
  .map((title) => ({ ...rawPage(title), revid: REVIDS[title], ...changes[title] }));
const wikiWith = ({ rows = bucketRows(), changes = {}, ...rest } = {}) => fakeWiki({ buckets: { recommended_equipment: rows }, pages: wikiPages(changes), ...rest });

const firstLoad = () => loadGearTables(wikiWith().http, { previous: null, now: T0 }, SMALL);
const goodEntry = (title, checkedAt = T0) => ({
  title,
  revid: REVIDS[title],
  timestamp: rawPage(title).timestamp,
  content: rawPage(title).content,
  tables: tablesOf(title),
  checkedAt,
  stale: false,
  aligned: true,
});

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the load to fail');
}

// A page the wiki has, but without any gear table.
const BLANKED = { revid: 600, timestamp: '2026-10-14T09:00:00Z', content: 'The gear moved to another page.' };

describe('gear-tables', () => {
  it('the first load fetches the bucket and every page', async () => {
    const wiki = wikiWith();

    const value = await loadGearTables(wiki.http, { previous: null, now: T0 }, SMALL);

    expect(wiki.urls).toEqual([BUCKET_URL, pagesUrl(TITLES, { content: true })]);
    expect(value.order).toEqual(TITLES);
    expect(Object.keys(value.pages)).toEqual(TITLES);
    for (const title of TITLES) expect(value.pages[title]).toEqual(goodEntry(title));
    expect(value.pages[KRIL].tables).toHaveLength(5);
    expect(value.pages[VORKATH].tables.map((table) => table.style)).toEqual(['Ranged (crossbow)', 'Melee']);

    // An entry is what the page parser takes.
    const parsed = parsePage(value.pages[VORKATH]);
    expect(parsed.crossCheck).toBe('ok');
    expect(parsed.variants.filter((variant) => variant.kind === 'table')).toHaveLength(2);
  });

  it('an unchanged day costs the bucket and the revision check only', async () => {
    const first = await firstLoad();
    const wiki = wikiWith();

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, SMALL);

    expect(wiki.urls).toEqual([BUCKET_URL, pagesUrl(TITLES, { content: false })]);
    expect(wiki.urls.filter((url) => url.includes('rvprop=content'))).toEqual([]);
    expect(second.order).toEqual(TITLES);
    // Every pair was checked again against the bucket rows of the day.
    for (const title of TITLES) expect(second.pages[title]).toEqual(goodEntry(title, T1));
  });

  it('only a page whose revision changed is fetched again', async () => {
    const first = await firstLoad();
    const edited = { revid: 600, timestamp: '2026-10-14T09:00:00Z', content: `${rawPage(VORKATH).content}\n<!-- edited -->` };
    const wiki = wikiWith({ changes: { [VORKATH]: edited } });

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, SMALL);

    expect(wiki.pageRequests()).toEqual([
      { content: false, titles: TITLES },
      { content: true, titles: [VORKATH] },
    ]);
    expect(second.pages[VORKATH]).toEqual({ ...goodEntry(VORKATH, T1), ...edited });
    expect(second.pages[KRIL]).toEqual(goodEntry(KRIL, T1));
    expect(second.pages[F2P]).toEqual(goodEntry(F2P, T1));
  });

  // Amendment 20.2: the revision check was never run in that form.
  it('an answer without revid fetches every page', async () => {
    const first = await firstLoad();
    const wiki = wikiWith({ revids: false });

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, SMALL);

    expect(wiki.pageRequests()).toEqual([
      { content: false, titles: TITLES },
      { content: true, titles: TITLES },
    ]);
    for (const title of TITLES) expect(second.pages[title]).toEqual({ ...goodEntry(title, T1), revid: null });

    // A pair stored without an id cannot be compared either: it is fetched again the next day.
    const next = wikiWith();
    const third = await loadGearTables(next.http, { previous: second, now: T2 }, SMALL);
    expect(next.pageRequests()[1]).toEqual({ content: true, titles: TITLES });
    for (const title of TITLES) expect(third.pages[title]).toEqual(goodEntry(title, T2));
  });

  it('new bucket rows with an unchanged revision are aligned without a content request', async () => {
    const first = await firstLoad();
    // The bucket was rebuilt: the first Vorkath table lists one ring fewer. Its style stays.
    const rows = bucketRows().map((row) => {
      if (row !== rawBucketRows(VORKATH)[0]) return row;
      const answer = JSON.parse(row.json);
      answer['Recommended Equipment'].ring = answer['Recommended Equipment'].ring.slice(0, 1);
      return { ...row, json: JSON.stringify(answer) };
    });
    const wiki = wikiWith({ rows });

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, SMALL);

    expect(wiki.pageRequests()).toEqual([{ content: false, titles: TITLES }]);
    expect(second.pages[VORKATH]).toEqual({ ...goodEntry(VORKATH, T1), tables: tablesOf(VORKATH, rows) });
    expect(second.pages[VORKATH].tables[0].slots.ring).toHaveLength(1);
    expect(first.pages[VORKATH].tables[0].slots.ring.length).toBeGreaterThan(1);
  });

  it('a page that stops aligning keeps its last good pair and is marked stale', async () => {
    const first = await firstLoad();
    const wiki = wikiWith({ changes: { [VORKATH]: BLANKED } });

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, SMALL);

    expect(wiki.pageRequests()[1]).toEqual({ content: true, titles: [VORKATH] });
    // The pair of the day before, as it was: its text, its tables, its revision and the day it was checked.
    expect(second.pages[VORKATH]).toEqual({ ...goodEntry(VORKATH, T0), stale: true });
    expect(second.pages[KRIL]).toEqual(goodEntry(KRIL, T1));
    const parsed = parsePage(second.pages[VORKATH]);
    expect(parsed.stale).toBe(true);
    expect(parsed.crossCheck).toBe('ok');

    // The next day the page is asked for again, because the wiki's revision is not the one kept.
    const stillBroken = wikiWith({ changes: { [VORKATH]: BLANKED } });
    const third = await loadGearTables(stillBroken.http, { previous: second, now: T2 }, SMALL);
    expect(stillBroken.pageRequests()[1]).toEqual({ content: true, titles: [VORKATH] });
    expect(third.pages[VORKATH]).toEqual({ ...goodEntry(VORKATH, T0), stale: true });

    // Once the page lines up again the pair is new and no longer stale.
    const repaired = { revid: 601, timestamp: '2026-10-15T09:00:00Z', content: `${rawPage(VORKATH).content}\n<!-- repaired -->` };
    const fixed = await loadGearTables(wikiWith({ changes: { [VORKATH]: repaired } }).http, { previous: third, now: T2 }, SMALL);
    expect(fixed.pages[VORKATH]).toEqual({ ...goodEntry(VORKATH, T2), ...repaired });
  });

  it('a page whose new bucket rows do not fit its text keeps its last good pair, without a content request', async () => {
    const first = await firstLoad();
    // The bucket lost the second Vorkath table; the page still has two.
    const rows = bucketRows().filter((row) => row !== rawBucketRows(VORKATH)[1]);
    const wiki = wikiWith({ rows });

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, { ...SMALL, minTables: 7 });

    expect(wiki.pageRequests()).toEqual([{ content: false, titles: TITLES }]);
    expect(second.pages[VORKATH]).toEqual({ ...goodEntry(VORKATH, T0), stale: true });
    expect(second.pages[VORKATH].tables).toHaveLength(2);
  });

  it('a page the wiki no longer has keeps its last good pair', async () => {
    const first = await firstLoad();
    const wiki = wikiWith({ changes: { [VORKATH]: null } });

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, SMALL);

    expect(second.pages[VORKATH]).toEqual({ ...goodEntry(VORKATH, T0), stale: true });
  });

  it('a page that never aligned is stored without wikitext', async () => {
    const wiki = wikiWith({ changes: { [F2P]: BLANKED, [VORKATH]: null } });

    const value = await loadGearTables(wiki.http, { previous: null, now: T0 }, { ...SMALL, minAligned: 1 });

    // The tables are the bucket's; the revision is the one that did not fit.
    expect(value.pages[F2P]).toEqual({
      title: F2P, revid: 600, timestamp: '2026-10-14T09:00:00Z', content: null, tables: tablesOf(F2P), checkedAt: T0, stale: false, aligned: false,
    });
    expect(value.pages[VORKATH]).toEqual({
      title: VORKATH, revid: null, timestamp: null, content: null, tables: tablesOf(VORKATH), checkedAt: T0, stale: false, aligned: false,
    });
    expect(value.pages[KRIL]).toEqual(goodEntry(KRIL));
    const parsed = parsePage(value.pages[F2P]);
    expect(parsed.crossCheck).toBe('bucketMismatch');
    expect(parsed.variants).toHaveLength(1);

    // Such a page has nothing to compare a revision with: its text is asked for on every load.
    const next = wikiWith();
    const second = await loadGearTables(next.http, { previous: value, now: T1 }, SMALL);
    expect(next.pageRequests()).toEqual([
      { content: false, titles: [KRIL] },
      { content: true, titles: [F2P, VORKATH] },
    ]);
    for (const title of TITLES) expect(second.pages[title]).toEqual(goodEntry(title, T1));
  });

  it('a page that left the bucket leaves the value', async () => {
    const first = await firstLoad();
    const wiki = wikiWith({ rows: bucketRows([KRIL, VORKATH]) });

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, { ...SMALL, minTables: 7, minPages: 2 });

    expect(second.order).toEqual([KRIL, VORKATH]);
    expect(Object.keys(second.pages)).toEqual([KRIL, VORKATH]);
    expect(wiki.pageRequests()).toEqual([{ content: false, titles: [KRIL, VORKATH] }]);
  });

  it('a page that is new in the bucket is fetched without a revision check of its own', async () => {
    const first = await loadGearTables(wikiWith({ rows: bucketRows([KRIL, VORKATH]) }).http, { previous: null, now: T0 }, { ...SMALL, minTables: 7, minPages: 2 });
    const wiki = wikiWith();

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, SMALL);

    expect(wiki.pageRequests()).toEqual([
      { content: false, titles: [KRIL, VORKATH] },
      { content: true, titles: [F2P] },
    ]);
    expect(second.order).toEqual(TITLES);
    expect(second.pages[F2P]).toEqual(goodEntry(F2P, T1));
  });

  it('a page the bucket names by a redirect is stored under the bucket\'s name', async () => {
    const moved = 'Vorkath/Strategy';
    const wiki = fakeWiki({
      buckets: { recommended_equipment: bucketRows() },
      pages: wikiPages().map((page) => (page.title === VORKATH ? { ...page, title: moved } : page)),
      redirects: { [VORKATH]: moved },
    });

    const value = await loadGearTables(wiki.http, { previous: null, now: T0 }, SMALL);

    expect(Object.keys(value.pages)).toEqual(TITLES);
    expect(value.pages[VORKATH]).toEqual(goodEntry(VORKATH));
  });

  it('an error field, too few tables or too few aligned pages fail the load', async () => {
    const refusing = fakeWiki({ pages: wikiPages() });
    const refused = await failure(loadGearTables(refusing.http, { previous: null, now: T0 }, SMALL));
    expect(refused.message).toBe('oldschool.runescape.wiki refused the bucket query');
    // Nothing else is asked for once the bucket has failed.
    expect(refusing.urls).toEqual([BUCKET_URL]);

    const few = wikiWith();
    const tooFew = await failure(loadGearTables(few.http, { previous: null, now: T0 }, { ...SMALL, minTables: 9 }));
    expect(tooFew.message).toBe('oldschool.runescape.wiki sent 8 gear tables, expected at least 9');
    expect(few.urls).toEqual([BUCKET_URL]);

    const fewPages = await failure(loadGearTables(wikiWith().http, { previous: null, now: T0 }, { ...SMALL, minPages: 4 }));
    expect(fewPages.message).toBe('oldschool.runescape.wiki sent gear tables of 3 pages, expected at least 4');

    const blank = wikiWith({ changes: { [KRIL]: BLANKED, [F2P]: BLANKED } });
    const unaligned = await failure(loadGearTables(blank.http, { previous: null, now: T0 }, SMALL));
    expect(unaligned.message).toBe('oldschool.runescape.wiki: 1 of 3 gear pages line up with their tables, expected at least 2');
  });

  it('more than one bucket row in twenty that holds no table fails the load', async () => {
    // 8 good rows and 1 that cannot be read: 1 of 9 is 11%.
    const rows = [...bucketRows(), { page_name: 'Zulrah/Strategies', page_name_sub: 'Zulrah/Strategies', json: '{"Recommended Equipment":' }];

    const dropped = await failure(loadGearTables(wikiWith({ rows }).http, { previous: null, now: T0 }, SMALL));
    expect(dropped.message).toBe('oldschool.runescape.wiki sent 9 gear table rows of which 1 cannot be read');

    const tolerant = await loadGearTables(wikiWith({ rows }).http, { previous: null, now: T0 }, { ...SMALL, maxDroppedShare: 0.2 });
    expect(tolerant.order).toEqual(TITLES);
  });

  it('a stale pair counts as an aligned page', async () => {
    const first = await firstLoad();
    const wiki = wikiWith({ changes: { [KRIL]: BLANKED, [F2P]: BLANKED } });

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, { ...SMALL, minAligned: 3 });

    expect(TITLES.map((title) => second.pages[title].stale)).toEqual([true, true, false]);
    expect(TITLES.map((title) => second.pages[title].aligned)).toEqual([true, true, true]);
  });

  it('never writes into the previous value', async () => {
    const first = deepFreeze(await firstLoad());
    const wiki = wikiWith({ changes: { [VORKATH]: BLANKED, [KRIL]: { revid: 700 } }, rows: bucketRows([KRIL, VORKATH]) });

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, { ...SMALL, minTables: 7, minPages: 2 });

    expect(second.pages[VORKATH].stale).toBe(true);
    expect(first.pages[VORKATH].stale).toBe(false);
    expect(Object.keys(first.pages)).toEqual(TITLES);
  });

  it('takes a previous value it cannot read as none', async () => {
    const good = await firstLoad();

    for (const previous of [undefined, 'pages', 7, [], {}, { pages: null }, { pages: 'x' }, { pages: { [KRIL]: null, [F2P]: 'text', [VORKATH]: { content: 7, tables: [], aligned: true } } }]) {
      const wiki = wikiWith();
      const value = await loadGearTables(wiki.http, { previous, now: T0 }, SMALL);
      expect(wiki.pageRequests()).toEqual([{ content: true, titles: TITLES }]);
      expect(value).toEqual(good);
    }
  });

  it('does not take a page named like a property of every object for a page it holds', async () => {
    const rows = [...bucketRows(), { ...rawBucketRows(F2P)[0], page_name: 'constructor', page_name_sub: 'constructor' }];
    const pages = [...wikiPages(), { ...rawPage(F2P), title: 'constructor', revid: 504 }];
    const first = await firstLoad();
    const wiki = fakeWiki({ buckets: { recommended_equipment: rows }, pages });

    const second = await loadGearTables(wiki.http, { previous: first, now: T1 }, SMALL);

    expect(wiki.pageRequests()).toEqual([
      { content: false, titles: TITLES },
      { content: true, titles: ['constructor'] },
    ]);
    expect(second.pages.constructor).toMatchObject({ title: 'constructor', revid: 504, aligned: true });
  });

  it('uses the clock when no time is given', async () => {
    const before = Date.now();
    const value = await loadGearTables(wikiWith().http, { previous: null }, SMALL);

    expect(value.pages[KRIL].checkedAt).toBeGreaterThanOrEqual(before);
    expect(value.pages[KRIL].checkedAt).toBeLessThanOrEqual(Date.now());
  });

  it('DEFAULT_LIMITS are the ones of this plan', () => {
    // 300 tables, 100 pages, 5% of the rows, 100 aligned pages; limit(5000) is amendment 17.6.
    expect(DEFAULT_LIMITS).toEqual({ pageSize: 5000, minTables: 300, minPages: 100, maxDroppedShare: 0.05, minAligned: 100 });
  });
});

describe('buildGearTables', () => {
  const fetched = () => new Map(wikiPages().map((page) => [page.title, { ...page, missing: false }]));

  it('pairs each page of the bucket with its text, as the loader does', async () => {
    const value = buildGearTables(normaliseGearBucketRows(bucketRows()), fetched(), null, T0);

    expect(value).toEqual(await firstLoad());
  });

  it('takes the text of the previous value for a page that was not fetched', async () => {
    const first = await firstLoad();
    const one = new Map([[VORKATH, { title: VORKATH, revid: 600, timestamp: '2026-10-14T09:00:00Z', content: rawPage(VORKATH).content, missing: false }]]);

    const value = buildGearTables(normaliseGearBucketRows(bucketRows()), one, first, T1);

    expect(value.pages[KRIL]).toEqual(goodEntry(KRIL, T1));
    expect(value.pages[VORKATH]).toEqual({ ...goodEntry(VORKATH, T1), revid: 600, timestamp: '2026-10-14T09:00:00Z' });
  });

  it('has no text for a page that was neither fetched nor held', () => {
    const value = buildGearTables(normaliseGearBucketRows(bucketRows()), new Map(), null, T0);

    expect(TITLES.map((title) => value.pages[title].aligned)).toEqual([false, false, false]);
    expect(value.pages[KRIL]).toEqual({ title: KRIL, revid: null, timestamp: null, content: null, tables: tablesOf(KRIL), checkedAt: T0, stale: false, aligned: false });
  });
});
