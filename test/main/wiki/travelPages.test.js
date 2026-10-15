// The loader of the travel-pages dataset (Getting there, D18): of every page of the list of
// travel pages, the section about getting there and the LocLine templates, with the revision.
// The first load asks for every text, 50 titles to a request; every load after it is a revision
// check of every title and the text of the pages that changed or are not held. It runs against
// the fake wiki of the loader tests, which holds the place and monster pages of the travel
// fixtures (invented titles: "Test Dungeon", "Testmonster") and stand-ins written here.
import { describe, expect, it, vi } from 'vitest';
import { WikiError, pagesUrl } from '../../../src/main/wiki/api.js';
import { createDatasets, datasetDefinitions } from '../../../src/main/wiki/index.js';
import { DEFAULT_LIMITS, TRAVEL_PAGES_TTL_MS, loadTravelPages, travelEntry, travelPageTitles } from '../../../src/main/wiki/travelPages.js';
import { findTemplates } from '../../../src/shared/setup/wikitext.js';
import { transportSection } from '../../../src/shared/travel/sections.js';
import { standInMonsterPages, standInPlacePages } from '../../shared/travel/data.js';
import { fakeWiki } from './fakeWiki.js';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 9, 15, 12, 0, 0);
const T1 = T0 + 7 * DAY;

const pad = (n) => String(n).padStart(2, '0');
// The three place pages of the fixtures and 52 stand-ins; the two monster pages and 8 stand-ins.
// Konar's area names a place that is in the places already: it is asked for once.
const STAND_IN_PLACES = Array.from({ length: 52 }, (_, i) => `Test place ${pad(i + 1)}`);
const STAND_IN_MONSTERS = Array.from({ length: 8 }, (_, i) => `Testmonster ${i + 1}`);
const LIST = Object.freeze({
  generatedAt: '2026-10-15',
  places: ['Test Cave', 'Test Dungeon', 'Test Tower', ...STAND_IN_PLACES],
  monsterPages: ['Baby testmonster', 'Testmonster', ...STAND_IN_MONSTERS],
  konarAreas: ['Test Dungeon'],
});
// Places, then Konar's areas, then monster pages, each once: 55 + 0 + 10 = 65, so 50 and 15.
const TITLES = [...LIST.places, ...LIST.monsterPages];
const FIRST = TITLES.slice(0, 50);
const REST = TITLES.slice(50);

const standInPlace = (title, i) => ({
  title,
  revid: 910000 + i,
  timestamp: '2026-10-01T08:00:00Z',
  content: `The '''${title}''' is a place written for the tests.\n\n==Transportation==\n* [[Games necklace]] to the [[Barbarian Outpost]], then run to ${title}.\n\n==History==\nNone.\n`,
});
const standInMonster = (title, i) => ({
  title,
  revid: 920000 + i,
  timestamp: '2026-10-01T08:00:00Z',
  content: `A '''${title}''' is a monster written for the tests.\n\n==Locations==\n{{LocTableHead}}\n{{LocLine\n|name = ${title}\n|location = [[Test place ${pad(i + 1)}]]\n|levels = 50\n|members = Yes\n|mapID = 0\n|plane = 0\n|x:3000,y:3000\n}}\n{{LocTableBottom}}\n`,
});
const PAGES = [
  ...standInPlacePages(),
  ...STAND_IN_PLACES.map(standInPlace),
  ...standInMonsterPages(),
  ...STAND_IN_MONSTERS.map(standInMonster),
];
const PAGE = new Map(PAGES.map((page) => [page.title, page]));

// The pages as the wiki holds them; `changes` replaces fields of single pages, null removes one.
const wikiPages = (changes = {}) => PAGES.filter((page) => changes[page.title] !== null).map((page) => ({ ...page, ...changes[page.title] }));
const wikiWith = ({ changes = {}, ...rest } = {}) => fakeWiki({ pages: wikiPages(changes), ...rest });

const firstLoad = (wiki = wikiWith()) => loadTravelPages(wiki.http, { previous: null, now: T0, titles: TITLES });
// What the value keeps of a page of the wiki, asked for under its own title.
const keptOf = (title) => travelEntry({ ...PAGE.get(title), missing: false }, [title]);

async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the load to fail');
}

describe('travel-pages', () => {
  it('travelPages: the list is its places, then Konar\'s areas, then its monster pages, each once', () => {
    expect(travelPageTitles(LIST)).toEqual(TITLES);
    expect(TITLES).toHaveLength(65);
    expect(travelPageTitles({ places: ['B', 'A'], konarAreas: ['C', 'B'], monsterPages: ['A', 'D', ''] })).toEqual(['B', 'A', 'C', 'D']);
    // A list that is not there, or a list of something else, asks for nothing.
    expect(travelPageTitles(null)).toEqual([]);
    expect(travelPageTitles({ places: 'Barrows', monsterPages: [3, null] })).toEqual([]);
  });

  it('travelPages: asks for the titles 50 at a time, with their text, on the first load', async () => {
    const wiki = wikiWith();

    const value = await firstLoad(wiki);

    // No revision check: there is nothing held to compare.
    expect(wiki.urls).toEqual([pagesUrl(FIRST, { content: true }), pagesUrl(REST, { content: true })]);
    expect(Object.keys(value)).toEqual(['pages', 'order', 'checkedAt']);
    expect(value.order).toEqual(TITLES);
    expect(Object.keys(value.pages)).toEqual(TITLES);
    expect(value.checkedAt).toBe(T0);
    for (const title of TITLES) expect(value.pages[title], title).toEqual(keptOf(title));
    // The value is plain data: it is what the cache file gives back.
    expect(JSON.parse(JSON.stringify(value))).toEqual(value);
  });

  it('travelPages: keeps only the section and the LocLines of a page', async () => {
    const value = await firstLoad();

    // A place page: its "Transportation" section, from the heading to the next one of its level.
    const dungeon = value.pages['Test Dungeon'];
    expect(Object.keys(dungeon)).toEqual(['title', 'asked', 'revid', 'timestamp', 'section', 'locLines']);
    expect(dungeon).toMatchObject({ title: 'Test Dungeon', asked: ['Test Dungeon'], revid: 900101, timestamp: '2026-10-15T00:00:00Z', locLines: [] });
    expect(dungeon.section).toEqual(transportSection(PAGE.get('Test Dungeon').content));
    expect(dungeon.section.heading).toBe('Transportation');
    expect(dungeon.section.body).toContain('{{Fairycode|AJR}}');
    expect(dungeon.section.body).toContain('All routes end at the same door');
    // Nothing of the rest of the page: not its infobox, not its other sections.
    expect(JSON.stringify(dungeon)).not.toContain('Infobox Location');
    expect(JSON.stringify(dungeon)).not.toContain('==Monsters==');
    // The other headings the wiki gives such a section.
    expect(value.pages['Test Cave'].section.heading).toBe('Getting there');
    expect(value.pages['Test Tower'].section.heading).toBe('Travel');
    expect(value.pages['Test Tower'].section.body).toContain('===Walking===');

    // A monster page: no section, and the wikitext of each LocLine, whole, in page order.
    const monster = value.pages.Testmonster;
    expect(monster.section).toBeNull();
    expect(monster.locLines).toEqual(findTemplates(PAGE.get('Testmonster').content, 'LocLine').map((line) => line.source));
    expect(monster.locLines).toHaveLength(2);
    expect(monster.locLines[0]).toMatch(/^\{\{LocLine\n\|name = Testmonster\n\|location = \[\[Test Dungeon\]\]/);
    expect(monster.locLines[1]).toContain('|location = [[Test Cave]] (lower level)');
    expect(JSON.stringify(monster)).not.toContain('Infobox Monster');
    expect(JSON.stringify(monster)).not.toContain('LocTableHead');
    // The value holds far less than the texts: no field of a page carries its whole text.
    expect(Object.values(value.pages).some((page) => Object.hasOwn(page, 'content'))).toBe(false);

    // A template in a comment is no LocLine, and a heading in a comment is no section.
    const hidden = travelEntry({ title: 'Test Hidden', revid: 1, timestamp: null, content: '<!--\n==Transportation==\n{{LocLine|location=[[Test Cave]]}}\n-->\nText.', missing: false }, ['Test Hidden']);
    expect(hidden).toEqual({ title: 'Test Hidden', asked: ['Test Hidden'], revid: 1, timestamp: null, section: null, locLines: [] });
  });

  it('travelPages: a redirect keeps the asked title in asked', async () => {
    // "Test dungeon" leads to the page "Test Dungeon"; "Test caves" to "Test Cave", which is not
    // asked for under its own title.
    const titles = ['Test Dungeon', 'Test caves', 'Test dungeon', 'Testmonster'];
    const wiki = wikiWith({ redirects: { 'Test dungeon': 'Test Dungeon', 'Test caves': 'Test Cave' } });

    const value = await loadTravelPages(wiki.http, { previous: null, now: T0, titles });

    // The page stands under the title the wiki answered with, in the place of the first title
    // that led to it, and lists every title that did.
    expect(value.order).toEqual(['Test Dungeon', 'Test Cave', 'Testmonster']);
    expect(value.pages['Test Dungeon']).toEqual(travelEntry({ ...PAGE.get('Test Dungeon'), missing: false }, ['Test Dungeon', 'Test dungeon']));
    expect(value.pages['Test Cave'].asked).toEqual(['Test caves']);
    expect(value.pages['Test Cave'].section.heading).toBe('Getting there');
    expect(Object.hasOwn(value.pages, 'Test caves')).toBe(false);

    // A week later the revision check follows the redirects as well: nothing changed, so no text
    // is asked for, and both pages keep what they hold.
    const later = wikiWith({ redirects: { 'Test dungeon': 'Test Dungeon', 'Test caves': 'Test Cave' } });
    const again = await loadTravelPages(later.http, { previous: value, now: T1, titles });
    expect(later.pageRequests()).toEqual([{ content: false, titles }]);
    expect(again).toEqual({ ...value, checkedAt: T1 });

    // A redirect that now leads elsewhere is a page that changed: its text is asked for.
    const moved = wikiWith({ redirects: { 'Test dungeon': 'Test Tower', 'Test caves': 'Test Cave' } });
    const third = await loadTravelPages(moved.http, { previous: value, now: T1, titles });
    expect(moved.pageRequests()).toEqual([{ content: false, titles }, { content: true, titles: ['Test dungeon'] }]);
    expect(third.order).toEqual(['Test Dungeon', 'Test Cave', 'Test Tower', 'Testmonster']);
    expect(third.pages['Test Dungeon'].asked).toEqual(['Test Dungeon']);
    expect(third.pages['Test Tower'].asked).toEqual(['Test dungeon']);
  });

  it('travelPages: the weekly refresh is a revision check, with text only for the pages that changed', async () => {
    const first = await firstLoad();
    // One page was edited; one page is not held (the cache lost it).
    const edited = { revid: 990001, timestamp: '2026-10-20T09:00:00Z', content: '==Transportation==\n* [[Fairy ring]] {{Fairycode|CKS}}.\n' };
    const previous = { ...first, pages: Object.fromEntries(Object.entries(first.pages).filter(([title]) => title !== 'Test place 07')) };
    const wiki = wikiWith({ changes: { 'Test Tower': edited } });

    const value = await loadTravelPages(wiki.http, { previous, now: T1, titles: TITLES });

    // Every title is checked without its text, 50 at a time; then one request with the text of
    // the page that changed and of the page that is not held, in the list's order.
    expect(wiki.pageRequests()).toEqual([
      { content: false, titles: FIRST },
      { content: false, titles: REST },
      { content: true, titles: ['Test Tower', 'Test place 07'] },
    ]);
    expect(value.pages['Test Tower']).toEqual({
      title: 'Test Tower', asked: ['Test Tower'], revid: 990001, timestamp: '2026-10-20T09:00:00Z',
      section: { heading: 'Transportation', body: '\n* [[Fairy ring]] {{Fairycode|CKS}}.\n' }, locLines: [],
    });
    expect(value.pages['Test place 07']).toEqual(keptOf('Test place 07'));
    // A page whose revision is unchanged keeps what is held, as it is.
    for (const title of TITLES.filter((other) => other !== 'Test Tower')) expect(value.pages[title], title).toEqual(first.pages[title]);
    expect(value.pages['Test Dungeon'].section).toBe(first.pages['Test Dungeon'].section);
    expect(value.order).toEqual(TITLES);
    expect(value.checkedAt).toBe(T1);

    // An unchanged week costs the revision check alone.
    const quiet = wikiWith({ changes: { 'Test Tower': edited } });
    expect(await loadTravelPages(quiet.http, { previous: value, now: T1 + 7 * DAY, titles: TITLES })).toEqual({ ...value, checkedAt: T1 + 7 * DAY });
    expect(quiet.urls).toEqual([pagesUrl(FIRST, { content: false }), pagesUrl(REST, { content: false })]);

    // An answer without revision ids cannot show what is unchanged: every text is asked for again.
    const blind = wikiWith({ revids: false });
    await loadTravelPages(blind.http, { previous: first, now: T1, titles: TITLES });
    expect(blind.pageRequests()).toEqual([
      { content: false, titles: FIRST },
      { content: false, titles: REST },
      { content: true, titles: FIRST },
      { content: true, titles: REST },
    ]);

    // Nothing that was handed in is changed.
    expect(first.pages['Test Tower']).toEqual(keptOf('Test Tower'));
  });

  it('travelPages: a page the wiki does not have is left out', async () => {
    // Two titles of the list are no pages of the wiki.
    const wiki = wikiWith({ changes: { 'Test Cave': null, 'Testmonster 3': null } });

    const value = await firstLoad(wiki);

    const held = TITLES.filter((title) => title !== 'Test Cave' && title !== 'Testmonster 3');
    expect(value.order).toEqual(held);
    expect(Object.keys(value.pages)).toEqual(held);

    // A page the wiki removed since: the revision check says it is missing, it leaves the value,
    // and its text is not asked for.
    const later = wikiWith({ changes: { 'Test Cave': null, 'Testmonster 3': null, 'Test Tower': null } });
    const again = await loadTravelPages(later.http, { previous: value, now: T1, titles: TITLES });
    expect(later.pageRequests()).toEqual([{ content: false, titles: FIRST }, { content: false, titles: REST }]);
    expect(again.order).toEqual(held.filter((title) => title !== 'Test Tower'));
    expect(Object.hasOwn(again.pages, 'Test Tower')).toBe(false);
  });

  it('travelPages: too few pages keeps the last good copy', async () => {
    // 65 titles: at least 60 % of them, 39, must come with their text or be held unchanged.
    expect(DEFAULT_LIMITS).toEqual({ minShare: 0.6 });
    expect(Object.isFrozen(DEFAULT_LIMITS)).toBe(true);
    const gone = (count) => Object.fromEntries(TITLES.slice(0, count).map((title) => [title, null]));

    // 39 of 65 pages: enough. 38: the answer is refused as one the app cannot use.
    expect((await firstLoad(wikiWith({ changes: gone(26) }))).order).toHaveLength(39);
    const refused = await failure(firstLoad(wikiWith({ changes: gone(27) })));
    expect(refused).toBeInstanceOf(WikiError);
    expect(refused.kind).toBe('invalid');
    expect(refused.message).toBe('oldschool.runescape.wiki sent 38 of the 65 travel pages asked for, expected at least 39');

    // Through the registry: a good copy, then a week later a wiki that has lost most pages. The
    // load fails, the copy stays and is still what get() answers, and the error is said.
    let wiki = wikiWith();
    const files = new Map();
    const cache = { get: async (name) => files.get(name) ?? null, set: async (name, value, fetchedAt) => files.set(name, { value, fetchedAt }) };
    const clock = { now: T0 };
    const shared = { getJson: vi.fn() };
    const datasets = createDatasets({
      http: shared,
      wikiHttp: { getJson: (url) => wiki.http.getJson(url) },
      cache,
      now: () => clock.now,
      // A table of quest names without rows: travel-pages reads none.
      defs: { 'travel-pages': datasetDefinitions({ travelTitles: LIST, questNames: { rows: [] } })['travel-pages'] },
    });
    const good = (await datasets.get('travel-pages')).value;
    expect(good.order).toEqual(TITLES);

    wiki = wikiWith({ changes: gone(40) });
    clock.now = T1;
    await datasets.refresh('travel-pages');

    expect(datasets.status()).toEqual([{
      name: 'travel-pages', fetchedAt: T0, ttlMs: 7 * DAY, stale: true,
      error: 'oldschool.runescape.wiki sent 25 of the 65 travel pages asked for, expected at least 39',
    }]);
    expect((await datasets.get('travel-pages')).value).toEqual(good);
    expect(files.get('travel-pages')).toEqual({ value: good, fetchedAt: T0 });
    expect(shared.getJson).not.toHaveBeenCalled();
  });

  it('travelPages: a page that comes without its text keeps what is held, and counts as not answered', async () => {
    const first = await firstLoad();
    // The revision check says the page changed; the answer with text then has no text for it.
    const wiki = fakeWiki({ pages: wikiPages({ 'Test Tower': { revid: 990002 } }) });
    const real = wiki.http.getJson;
    const http = {
      getJson: async (url) => {
        const answer = await real(url);
        for (const page of answer.query?.pages ?? []) {
          if (page.title === 'Test Tower' && page.revisions?.[0]?.slots) delete page.revisions[0].slots;
        }
        return answer;
      },
    };

    const value = await loadTravelPages(http, { previous: first, now: T1, titles: TITLES });

    expect(value.pages['Test Tower']).toEqual(first.pages['Test Tower']);
    // Without anything held such a page is left out.
    const bare = await loadTravelPages(http, { previous: null, now: T0, titles: TITLES });
    expect(Object.hasOwn(bare.pages, 'Test Tower')).toBe(false);
    expect(bare.order).toHaveLength(64);
  });

  it('travelPages: takes a previous value it cannot read as none, and a page named like a property of every object as a page', async () => {
    for (const previous of [null, 'text', { pages: null }, { pages: { 'Test Dungeon': { title: 'Test Dungeon' } } }]) {
      const wiki = wikiWith();
      const value = await loadTravelPages(wiki.http, { previous, now: T0, titles: TITLES });
      // Nothing usable is held: a first load.
      expect(wiki.pageRequests().every((request) => request.content), JSON.stringify(previous)).toBe(true);
      expect(value.order).toEqual(TITLES);
    }

    const titles = ['__proto__', 'constructor', 'Test Dungeon'];
    const pages = [
      { title: '__proto__', revid: 1, timestamp: null, content: '==Travel==\n* Walk.\n' },
      { title: 'constructor', revid: 2, timestamp: null, content: 'No section.' },
      PAGE.get('Test Dungeon'),
    ];
    const value = await loadTravelPages(fakeWiki({ pages }).http, { previous: null, now: T0, titles });
    expect(value.order).toEqual(titles);
    expect(Object.keys(value.pages)).toEqual(titles);
    expect(value.pages.__proto__.section).toEqual({ heading: 'Travel', body: '\n* Walk.\n' });
    // Held a week later, under the same names.
    const later = fakeWiki({ pages });
    expect(await loadTravelPages(later.http, { previous: JSON.parse(JSON.stringify(value)), now: T1, titles })).toEqual({ ...value, checkedAt: T1 });
    expect(later.pageRequests()).toEqual([{ content: false, titles }]);
  });

  it('travelPages: refuses a list without titles, and uses the clock when no time is given', async () => {
    const wiki = wikiWith();
    await expect(loadTravelPages(wiki.http, { previous: null, titles: [] })).rejects.toThrow('travel-pages: the list of travel pages holds no title');
    expect(wiki.urls).toEqual([]);

    const before = Date.now();
    const value = await loadTravelPages(wikiWith().http, { titles: ['Test Dungeon'] });
    expect(value.checkedAt).toBeGreaterThanOrEqual(before);
    expect(value.checkedAt).toBeLessThanOrEqual(Date.now());

    // Other limits are taken as given: a cut of the pages loads without a minimum.
    const none = await loadTravelPages(wikiWith().http, { previous: null, now: T0, titles: ['Test Nowhere'] }, { minShare: 0 });
    expect(none).toEqual({ pages: {}, order: [], checkedAt: T0 });
  });

  it('travelPages: pauses between two of its requests, and not before the first or after the last', async () => {
    // The app's first load (895 titles: 18 requests) and its weekly check run in the background
    // and give the wiki's one lane a rest between two requests, so a view's own request (a gear
    // page) goes between them and the wiki gets no burst. Here: two requests of text on a first
    // load, a pause between them; two of the revision check and one of text a week later, a pause
    // between each two.
    const events = [];
    const wiki = wikiWith();
    const http = { getJson: (url) => { events.push(url.includes('rvprop=content') ? 'text' : 'check'); return wiki.http.getJson(url); } };
    const sleep = (ms) => { events.push(`pause ${ms}`); return Promise.resolve(); };
    const first = await loadTravelPages(http, { previous: null, now: T0, titles: TITLES, pauseMs: 1500, sleep });
    expect(events).toEqual(['text', 'pause 1500', 'text']);
    expect(first).toEqual(await firstLoad());

    events.length = 0;
    const previous = { ...first, pages: Object.fromEntries(Object.entries(first.pages).filter(([title]) => title !== 'Test place 07')) };
    await loadTravelPages(http, { previous, now: T1, titles: TITLES, pauseMs: 1500, sleep });
    expect(events).toEqual(['check', 'pause 1500', 'check', 'pause 1500', 'text']);

    // Without a pause (the default: scripts and tests) nothing waits.
    events.length = 0;
    await loadTravelPages(http, { previous: null, now: T0, titles: TITLES, sleep });
    expect(events).toEqual(['text', 'text']);
  });

  it('travelPages: is fresh for seven days', () => {
    expect(TRAVEL_PAGES_TTL_MS).toBe(7 * DAY);
  });
});
