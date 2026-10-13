// The loader of the slayer-tasks dataset (amendment 3.2): the list of the pages under
// "Slayer task/", asked for once a week, and the wikitext of every page of it, kept up to date by
// a revision check. It runs against a fake wiki that lists the 85 titles of the saved list.
import { describe, expect, it, vi } from 'vitest';
import { allPagesUrl, pagesUrl, WikiError } from '../../../src/main/wiki/api.js';
import { DATASETS, createDatasets } from '../../../src/main/wiki/index.js';
import { DEFAULT_LIMITS, LIST_TTL_MS, TASK_PAGE_PREFIX, buildSlayerTasks, loadSlayerTasks } from '../../../src/main/wiki/slayerTasks.js';
import { rawPage, slayerRawPage, taskList, taskPages } from '../../shared/setup/data.js';
import { fakeWiki } from './fakeWiki.js';

const BANSHEES = 'Slayer task/Banshees';
const TROLLS = 'Slayer task/Trolls';
// A list of other task pages, with no Slayer infobox.
const DRAGONS = 'Slayer task/Dragons';
const ZYGOMITES = 'Slayer task/Zygomites';

// The 85 titles, in the order of the wiki's list.
const TITLES = taskList();
// The fixtures hold ten of the pages whole: eight that have no gear table, and two gear pages.
const WHOLE = new Map([...taskPages(), rawPage(TROLLS), slayerRawPage('Slayer task/Kurasks')].map((page) => [page.title, page]));
// The other 75 are stand-ins written here: the infobox a task page is known by, and one line.
const standIn = (title) => ({
  title,
  timestamp: '2026-10-01T08:00:00Z',
  content: `{{Infobox Slayer\n|name = ${title.slice(TASK_PAGE_PREFIX.length)}\n}}\nA stand-in for the text of this page.`,
});
// The fixture pages were saved without revision ids.
const REVIDS = Object.fromEntries(TITLES.map((title, i) => [title, 7000 + i]));

const T0 = Date.UTC(2026, 9, 14, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;
const T1 = T0 + DAY;
const T2 = T1 + DAY;

const LIST_URL = allPagesUrl(TASK_PAGE_PREFIX);
// 85 titles at 50 per request.
const FIRST = TITLES.slice(0, 50);
const REST = TITLES.slice(50);

// The pages as the wiki holds them; `changes` replaces fields of single pages, null removes a page.
const wikiPages = (changes = {}) => TITLES
  .filter((title) => changes[title] !== null)
  .map((title) => ({ ...(WHOLE.get(title) ?? standIn(title)), revid: REVIDS[title], ...changes[title] }));
// The wiki lists the 85 titles whatever pages it holds, unless a test hands it another list.
const wikiWith = ({ changes = {}, listed = TITLES, ...rest } = {}) => fakeWiki({ pages: wikiPages(changes), listed, ...rest });

const firstLoad = () => loadSlayerTasks(wikiWith().http, { previous: null, now: T0 });
const goodEntry = (title, checkedAt = T0) => {
  const { timestamp, content } = WHOLE.get(title) ?? standIn(title);
  return { title, revid: REVIDS[title], timestamp, content, checkedAt, stale: false };
};
const EDITED = { revid: 9000, timestamp: '2026-10-15T09:00:00Z', content: '{{Infobox Slayer\n|name = Banshees\n}}\nThe page after an edit.' };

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

describe('slayer-tasks', () => {
  it('the fixture is the list of the 85 task pages, ten of them whole', () => {
    expect(TITLES).toHaveLength(85);
    expect(TITLES.every((title) => title.startsWith('Slayer task/'))).toBe(true);
    expect(new Set(TITLES).size).toBe(85);
    // 8 pages of task-pages.json, and the gear pages of Trolls and Kurasks.
    expect([...WHOLE.keys()].every((title) => TITLES.includes(title))).toBe(true);
    expect(WHOLE.size).toBe(10);
    // Every page but the list of dragon tasks holds the infobox: 9 whole pages and 75 stand-ins.
    expect(wikiPages().filter((page) => page.content.includes('{{Infobox Slayer')).map((page) => page.title)).toEqual(TITLES.filter((title) => title !== DRAGONS));
  });

  it('a first load asks for the list and for every page with content', async () => {
    const wiki = wikiWith();

    const value = await loadSlayerTasks(wiki.http, { previous: null, now: T0 });

    // The list, and 85 titles at 50 per request.
    expect(wiki.urls).toEqual([LIST_URL, pagesUrl(FIRST, { content: true }), pagesUrl(REST, { content: true })]);
    expect(Object.keys(value)).toEqual(['titles', 'listAt', 'pages']);
    expect(value.titles).toEqual(TITLES);
    expect(value.listAt).toBe(T0);
    expect(Object.keys(value.pages)).toEqual(TITLES);
    for (const title of TITLES) expect(value.pages[title], title).toEqual(goodEntry(title));
    expect(value.pages[BANSHEES].content).toBe(taskPages().find((page) => page.title === BANSHEES).content);
    expect(value.pages[BANSHEES].revid).toBe(REVIDS[BANSHEES]);
    expect(value.pages[TROLLS].content).toBe(rawPage(TROLLS).content);
    // The value is plain data: it is what the cache file gives back.
    expect(JSON.parse(JSON.stringify(value))).toEqual(value);
  });

  it('a load a day later checks revisions and fetches only what changed', async () => {
    const first = await firstLoad();
    const wiki = wikiWith({ changes: { [BANSHEES]: EDITED } });

    const second = await loadSlayerTasks(wiki.http, { previous: first, now: T1 });

    // No list, two requests without content and one with content for the page that changed.
    expect(wiki.listRequests()).toEqual([]);
    expect(wiki.pageRequests()).toEqual([
      { content: false, titles: FIRST },
      { content: false, titles: REST },
      { content: true, titles: [BANSHEES] },
    ]);
    expect(second.pages[BANSHEES]).toEqual({ title: BANSHEES, ...EDITED, checkedAt: T1, stale: false });
    // Every other page keeps its text and was checked today.
    for (const title of TITLES.filter((other) => other !== BANSHEES)) {
      expect(second.pages[title], title).toEqual(goodEntry(title, T1));
      expect(second.pages[title].content, title).toBe(first.pages[title].content);
    }
    // The list is the one of the first load, and so is its time.
    expect(second.titles).toEqual(TITLES);
    expect(second.listAt).toBe(T0);
  });

  it('an unchanged day costs the revision check only', async () => {
    const first = await firstLoad();
    const wiki = wikiWith();

    const second = await loadSlayerTasks(wiki.http, { previous: first, now: T1 });

    expect(wiki.urls).toEqual([pagesUrl(FIRST, { content: false }), pagesUrl(REST, { content: false })]);
    expect(second).toEqual({ titles: TITLES, listAt: T0, pages: Object.fromEntries(TITLES.map((title) => [title, goodEntry(title, T1)])) });
  });

  it('the list is asked for again after seven days, not before', async () => {
    const first = await firstLoad();
    expect(LIST_TTL_MS).toBe(7 * DAY);

    const early = wikiWith();
    const sixth = await loadSlayerTasks(early.http, { previous: first, now: T0 + 7 * DAY - 1 });
    expect(early.listRequests()).toEqual([]);
    expect(sixth.listAt).toBe(T0);

    const due = wikiWith();
    const seventh = await loadSlayerTasks(due.http, { previous: sixth, now: T0 + 7 * DAY });
    // Three requests once a week: the list, and the revision check.
    expect(due.urls).toEqual([LIST_URL, pagesUrl(FIRST, { content: false }), pagesUrl(REST, { content: false })]);
    expect(seventh.listAt).toBe(T0 + 7 * DAY);
    expect(seventh.titles).toEqual(TITLES);

    // A list from the future is the list of a clock that was set back: it is not trusted.
    const back = wikiWith();
    const earlier = await loadSlayerTasks(back.http, { previous: first, now: T0 - DAY });
    expect(back.listRequests()).toEqual([{ prefix: 'Slayer task/', from: null }]);
    expect(earlier.listAt).toBe(T0 - DAY);
  });

  // Amendment 20.2: the revision check was never run in that form.
  it('a response without a revision id counts as changed', async () => {
    const first = await firstLoad();
    const wiki = wikiWith({ revids: false });

    const second = await loadSlayerTasks(wiki.http, { previous: first, now: T1 });

    expect(wiki.pageRequests()).toEqual([
      { content: false, titles: FIRST },
      { content: false, titles: REST },
      { content: true, titles: FIRST },
      { content: true, titles: REST },
    ]);
    for (const title of TITLES) expect(second.pages[title], title).toEqual({ ...goodEntry(title, T1), revid: null });

    // A text stored without an id has nothing to compare: the next day it is fetched again, and
    // no revision check is spent on it.
    const next = wikiWith();
    const third = await loadSlayerTasks(next.http, { previous: second, now: T2 });
    expect(next.pageRequests()).toEqual([{ content: true, titles: FIRST }, { content: true, titles: REST }]);
    for (const title of TITLES) expect(third.pages[title], title).toEqual(goodEntry(title, T2));

    // One page stored without an id among 84 with one: the 84 are checked, the one is fetched.
    const mixed = { ...third, pages: { ...third.pages, [BANSHEES]: { ...third.pages[BANSHEES], revid: null } } };
    const day = wikiWith();
    const fourth = await loadSlayerTasks(day.http, { previous: mixed, now: T2 + DAY });
    const compared = TITLES.filter((title) => title !== BANSHEES);
    expect(day.pageRequests()).toEqual([
      { content: false, titles: compared.slice(0, 50) },
      { content: false, titles: compared.slice(50) },
      { content: true, titles: [BANSHEES] },
    ]);
    expect(fourth.pages[BANSHEES]).toEqual(goodEntry(BANSHEES, T2 + DAY));
  });

  it('a page the wiki no longer has keeps its text and is stale', async () => {
    const first = await firstLoad();
    const wiki = wikiWith({ changes: { [BANSHEES]: null } });

    const second = await loadSlayerTasks(wiki.http, { previous: first, now: T1 });

    expect(wiki.pageRequests()[2]).toEqual({ content: true, titles: [BANSHEES] });
    // The entry of the day before, as it was: its text, its revision and the day it was checked.
    expect(second.pages[BANSHEES]).toEqual({ ...goodEntry(BANSHEES, T0), stale: true });
    expect(second.pages[TROLLS]).toEqual(goodEntry(TROLLS, T1));
    expect(second.titles).toEqual(TITLES);

    // The next day the page is asked for again, and stays as it is while the wiki has none.
    const stillGone = wikiWith({ changes: { [BANSHEES]: null } });
    const third = await loadSlayerTasks(stillGone.http, { previous: second, now: T2 });
    expect(stillGone.pageRequests()[2]).toEqual({ content: true, titles: [BANSHEES] });
    expect(third.pages[BANSHEES]).toEqual({ ...goodEntry(BANSHEES, T0), stale: true });

    // Once the wiki has the page again the entry is new and no longer stale.
    const back = await loadSlayerTasks(wikiWith({ changes: { [BANSHEES]: EDITED } }).http, { previous: third, now: T2 });
    expect(back.pages[BANSHEES]).toEqual({ title: BANSHEES, ...EDITED, checkedAt: T2, stale: false });
    // Back under the revision that is held, the text is the newest again without a download.
    const same = wikiWith();
    const restored = await loadSlayerTasks(same.http, { previous: third, now: T2 });
    expect(same.pageRequests().filter((request) => request.content)).toEqual([]);
    expect(restored.pages[BANSHEES]).toEqual(goodEntry(BANSHEES, T2));
  });

  it('a new revision without text keeps the last good text and is stale', async () => {
    const first = await firstLoad();
    const wiki = wikiWith({ changes: { [BANSHEES]: { revid: 9000, content: null } } });

    const second = await loadSlayerTasks(wiki.http, { previous: first, now: T1 });

    expect(wiki.pageRequests()[2]).toEqual({ content: true, titles: [BANSHEES] });
    expect(second.pages[BANSHEES]).toEqual({ ...goodEntry(BANSHEES, T0), stale: true });
  });

  it('a page that never had a text is stored without one and asked for on every load', async () => {
    const value = await loadSlayerTasks(wikiWith({ changes: { [BANSHEES]: null, [TROLLS]: { revid: 9001, content: null } } }).http, { previous: null, now: T0 });

    // No text is no stale text: there is nothing older to show.
    expect(value.pages[BANSHEES]).toEqual({ title: BANSHEES, revid: null, timestamp: null, content: null, checkedAt: T0, stale: false });
    expect(value.pages[TROLLS]).toEqual({ title: TROLLS, revid: 9001, timestamp: rawPage(TROLLS).timestamp, content: null, checkedAt: T0, stale: false });
    expect(Object.keys(value.pages)).toEqual(TITLES);

    // Such a page has nothing to compare a revision with.
    const next = wikiWith();
    const second = await loadSlayerTasks(next.http, { previous: value, now: T1 });
    const held = TITLES.filter((title) => title !== BANSHEES && title !== TROLLS);
    expect(next.pageRequests()).toEqual([
      { content: false, titles: held.slice(0, 50) },
      { content: false, titles: held.slice(50) },
      { content: true, titles: [BANSHEES, TROLLS] },
    ]);
    for (const title of TITLES) expect(second.pages[title], title).toEqual(goodEntry(title, T1));
  });

  it('a title that left the list is dropped', async () => {
    const first = await firstLoad();
    const listed = TITLES.filter((title) => title !== BANSHEES);
    const wiki = wikiWith({ listed });

    // Within the week the list is not asked for, and the page stays.
    const sameWeek = await loadSlayerTasks(wikiWith({ listed }).http, { previous: first, now: T1 });
    expect(Object.keys(sameWeek.pages)).toEqual(TITLES);

    const second = await loadSlayerTasks(wiki.http, { previous: first, now: T0 + 7 * DAY });

    expect(second.titles).toEqual(listed);
    expect(Object.keys(second.pages)).toEqual(listed);
    expect(Object.hasOwn(second.pages, BANSHEES)).toBe(false);
    // 84 titles are checked; the one that left is asked for nowhere.
    expect(wiki.pageRequests()).toEqual([
      { content: false, titles: listed.slice(0, 50) },
      { content: false, titles: listed.slice(50) },
    ]);
  });

  it('a title that is new in the list is fetched without a revision check of its own', async () => {
    const before = TITLES.filter((title) => title !== ZYGOMITES);
    const first = await loadSlayerTasks(wikiWith({ listed: before }).http, { previous: null, now: T0 });
    expect(Object.keys(first.pages)).toEqual(before);
    const wiki = wikiWith();

    const second = await loadSlayerTasks(wiki.http, { previous: first, now: T0 + 7 * DAY });

    expect(wiki.pageRequests()).toEqual([
      { content: false, titles: before.slice(0, 50) },
      { content: false, titles: before.slice(50) },
      { content: true, titles: [ZYGOMITES] },
    ]);
    expect(second.titles).toEqual(TITLES);
    expect(second.pages[ZYGOMITES]).toEqual(goodEntry(ZYGOMITES, T0 + 7 * DAY));
  });

  it('keeps a listed title once, and only one under "Slayer task/"', async () => {
    const wiki = wikiWith({ listed: [...TITLES, 'Slayer task/', 'Slayer training', BANSHEES] });

    const value = await loadSlayerTasks({ getJson: async (url) => {
      // The stand-in lists by prefix as the wiki does; this answer names pages it was not asked for.
      const answer = wiki.answer(url);
      if (url === LIST_URL) answer.query.allpages.push({ pageid: 1, ns: 0, title: 'Slayer training' }, { pageid: 2, ns: 0, title: 'constructor' });
      return answer;
    } }, { previous: null, now: T0 });

    expect(value.titles).toEqual(TITLES);
    expect(Object.keys(value.pages)).toEqual(TITLES);
  });

  it('fewer than 70 titles, or fewer than 60 pages with the Slayer infobox, fail the load', async () => {
    const few = wikiWith({ listed: TITLES.slice(0, 69) });
    const tooFew = await failure(loadSlayerTasks(few.http, { previous: null, now: T0 }));
    expect(tooFew).toBeInstanceOf(WikiError);
    expect(tooFew.kind).toBe('invalid');
    expect(tooFew.message).toBe('oldschool.runescape.wiki lists 69 Slayer task pages, expected at least 70');
    // Nothing else is asked for once the list has failed.
    expect(few.urls).toEqual([LIST_URL]);

    const enough = await loadSlayerTasks(wikiWith({ listed: TITLES.slice(0, 70) }).http, { previous: null, now: T0 });
    expect(enough.titles).toHaveLength(70);

    // 84 of the 85 pages hold the infobox. Without it on 25 more, 59 are left.
    const withBox = TITLES.filter((title) => title !== DRAGONS);
    const blank = (count) => Object.fromEntries(withBox.slice(0, count).map((title) => [title, { content: 'The task moved to another page.' }]));
    const noBox = await failure(loadSlayerTasks(wikiWith({ changes: blank(25) }).http, { previous: null, now: T0 }));
    expect(noBox).toBeInstanceOf(WikiError);
    expect(noBox.kind).toBe('invalid');
    expect(noBox.message).toBe('oldschool.runescape.wiki sent 59 Slayer task pages with the Slayer infobox, expected at least 60');

    // 84 - 24 = 60 is enough.
    const sixty = await loadSlayerTasks(wikiWith({ changes: blank(24) }).http, { previous: null, now: T0 });
    expect(Object.values(sixty.pages).filter((page) => page.content.includes('{{Infobox Slayer'))).toHaveLength(60);
  });

  it('a stale page counts as a page with the infobox', async () => {
    const first = await firstLoad();
    const withBox = TITLES.filter((title) => title !== DRAGONS);
    // 30 pages are gone from the wiki: their texts of the day before still count.
    const gone = Object.fromEntries(withBox.slice(0, 30).map((title) => [title, null]));

    const second = await loadSlayerTasks(wikiWith({ changes: gone }).http, { previous: first, now: T1 });

    expect(Object.values(second.pages).filter((page) => page.stale)).toHaveLength(30);
    // On a first load the same wiki has 54 pages with the infobox, and the load fails.
    const fresh = await failure(loadSlayerTasks(wikiWith({ changes: gone }).http, { previous: null, now: T1 }));
    expect(fresh.message).toBe('oldschool.runescape.wiki sent 54 Slayer task pages with the Slayer infobox, expected at least 60');
  });

  it('an error field or an answer without a list fails the load before a page is asked for', async () => {
    const refusing = wikiWith({ others: { [LIST_URL]: { error: { code: 'readapidenied', info: 'You need read permission to use this module.' } } } });
    const refused = await failure(loadSlayerTasks(refusing.http, { previous: null, now: T0 }));
    expect(refused).toBeInstanceOf(WikiError);
    expect(refused.kind).toBe('refused');
    expect(refused.message).toBe('oldschool.runescape.wiki refused the request for a list of pages');
    expect(refusing.urls).toEqual([LIST_URL]);

    const shapeless = await failure(loadSlayerTasks(wikiWith({ others: { [LIST_URL]: { batchcomplete: true } } }).http, { previous: null, now: T0 }));
    expect(shapeless.kind).toBe('invalid');

    // A list that fails once a week fails the load; the registry then keeps the copy it has.
    const first = await firstLoad();
    const offline = wikiWith({ others: { [LIST_URL]: new Error('Could not reach oldschool.runescape.wiki') } });
    await expect(loadSlayerTasks(offline.http, { previous: first, now: T0 + 7 * DAY })).rejects.toThrow('Could not reach oldschool.runescape.wiki');
    expect(offline.urls).toEqual([LIST_URL]);
  });

  it('never writes into the previous value', async () => {
    const first = deepFreeze(await firstLoad());
    const listed = TITLES.filter((title) => title !== ZYGOMITES);
    const wiki = wikiWith({ listed, changes: { [BANSHEES]: null, [TROLLS]: EDITED } });

    const second = await loadSlayerTasks(wiki.http, { previous: first, now: T0 + 7 * DAY });

    expect(second.pages[BANSHEES].stale).toBe(true);
    expect(first.pages[BANSHEES].stale).toBe(false);
    expect(second.pages[TROLLS].revid).toBe(9000);
    expect(first.pages[TROLLS].revid).toBe(REVIDS[TROLLS]);
    expect(second.titles).toEqual(listed);
    expect(first.titles).toEqual(TITLES);
    expect(Object.keys(first.pages)).toEqual(TITLES);
    // The new value shares no list with the old one.
    expect(second.titles).not.toBe(first.titles);
    expect(second.pages).not.toBe(first.pages);
  });

  it('takes a previous value it cannot read as none', async () => {
    const good = await firstLoad();

    for (const previous of [undefined, null, 'pages', 7, [], {}, { titles: null, listAt: T0, pages: {} }, { titles: [], listAt: T0 }, { titles: [7, null, 'Boss'], listAt: T0 }]) {
      const wiki = wikiWith();
      const value = await loadSlayerTasks(wiki.http, { previous, now: T0 });
      expect(wiki.urls, JSON.stringify(previous)?.slice(0, 40)).toEqual([LIST_URL, pagesUrl(FIRST, { content: true }), pagesUrl(REST, { content: true })]);
      expect(value).toEqual(good);
    }

    // A list that can be read stands; pages that cannot be read are fetched as on a first load.
    for (const pages of [undefined, null, 'x', [], { [BANSHEES]: null, [TROLLS]: 'text', [ZYGOMITES]: { content: 7, revid: 1 } }]) {
      const wiki = wikiWith();
      const value = await loadSlayerTasks(wiki.http, { previous: { titles: TITLES, listAt: T0, pages }, now: T0 });
      expect(wiki.urls).toEqual([pagesUrl(FIRST, { content: true }), pagesUrl(REST, { content: true })]);
      expect(value).toEqual(good);
    }

    // A list without a time it was read at is asked for again; the texts under it are kept.
    for (const listAt of [undefined, null, '7', NaN, Infinity]) {
      const wiki = wikiWith();
      const value = await loadSlayerTasks(wiki.http, { previous: { ...good, listAt }, now: T1 });
      expect(wiki.urls).toEqual([LIST_URL, pagesUrl(FIRST, { content: false }), pagesUrl(REST, { content: false })]);
      expect(value.listAt).toBe(T1);
      expect(value.pages[BANSHEES]).toEqual(goodEntry(BANSHEES, T1));
    }
  });

  it('uses the clock when no time is given, and the limits of the amendment when none are', async () => {
    const before = Date.now();
    const value = await loadSlayerTasks(wikiWith().http);

    expect(value.listAt).toBeGreaterThanOrEqual(before);
    expect(value.listAt).toBeLessThanOrEqual(Date.now());
    expect(value.pages[BANSHEES].checkedAt).toBe(value.listAt);

    // Amendment 3.2: at least 70 titles; 83 of the 85 pages had the infobox when it was written.
    expect(DEFAULT_LIMITS).toEqual({ minTitles: 70, minInfobox: 60 });
    expect(Object.isFrozen(DEFAULT_LIMITS)).toBe(true);
    expect(TASK_PAGE_PREFIX).toBe('Slayer task/');
    // Other limits are taken as given: a cut of the pages loads without a minimum.
    const small = await loadSlayerTasks(wikiWith({ listed: [BANSHEES, DRAGONS] }).http, { previous: null, now: T0 }, { minTitles: 0, minInfobox: 0 });
    expect(small.titles).toEqual([BANSHEES, DRAGONS]);
  });

  it('through the registry the first download is three requests and the next one two', async () => {
    const wiki = wikiWith();
    const files = new Map();
    const cache = { get: async (name) => files.get(name) ?? null, set: async (name, value, fetchedAt) => files.set(name, { value, fetchedAt }) };
    const shared = { getJson: vi.fn() };
    const datasets = createDatasets({ http: shared, wikiHttp: wiki.http, cache, defs: { 'slayer-tasks': DATASETS['slayer-tasks'] } });

    await datasets.refresh('slayer-tasks');
    expect(wiki.urls).toHaveLength(3);
    expect(datasets.status()).toMatchObject([{ name: 'slayer-tasks', ttlMs: DAY, error: null }]);
    expect(files.get('slayer-tasks').value.titles).toEqual(TITLES);

    // The registry hands the loader its last good value: the list and the texts are kept.
    await datasets.refresh('slayer-tasks');
    expect(wiki.urls.slice(3)).toEqual([pagesUrl(FIRST, { content: false }), pagesUrl(REST, { content: false })]);
    expect(shared.getJson).not.toHaveBeenCalled();
  });
});

describe('buildSlayerTasks', () => {
  const fetched = () => new Map(wikiPages().map((page) => [page.title, { ...page, missing: false }]));

  it('gives every title its fetched page, as the loader does', async () => {
    expect(buildSlayerTasks(TITLES, T0, fetched(), null, T0)).toEqual(await firstLoad());
  });

  it('takes the text of the previous value for a page that was not fetched', async () => {
    const first = await firstLoad();
    const one = new Map([[BANSHEES, { title: BANSHEES, ...EDITED, missing: false }]]);

    const value = buildSlayerTasks(TITLES, T0, one, first, T1);

    expect(value.listAt).toBe(T0);
    expect(value.pages[BANSHEES]).toEqual({ title: BANSHEES, ...EDITED, checkedAt: T1, stale: false });
    expect(value.pages[TROLLS]).toEqual(goodEntry(TROLLS, T1));
    // A page that was fetched and is missing keeps the text it had.
    const gone = new Map([[BANSHEES, { title: BANSHEES, revid: null, timestamp: null, content: null, missing: true }]]);
    expect(buildSlayerTasks(TITLES, T0, gone, first, T1).pages[BANSHEES]).toEqual({ ...goodEntry(BANSHEES, T0), stale: true });
  });

  it('has no text for a page that was neither fetched nor held, and no page outside the titles', async () => {
    const value = buildSlayerTasks([BANSHEES, DRAGONS], T0, new Map(), null, T1);

    expect(value).toEqual({
      titles: [BANSHEES, DRAGONS],
      listAt: T0,
      pages: {
        [BANSHEES]: { title: BANSHEES, revid: null, timestamp: null, content: null, checkedAt: T1, stale: false },
        [DRAGONS]: { title: DRAGONS, revid: null, timestamp: null, content: null, checkedAt: T1, stale: false },
      },
    });
    // The pages of a previous value that are no titles any more are left behind.
    expect(Object.keys(buildSlayerTasks([BANSHEES], T0, fetched(), await firstLoad(), T1).pages)).toEqual([BANSHEES]);
  });

  it('is the same value for the same input, and changes nothing it was given', async () => {
    const titles = Object.freeze([BANSHEES, TROLLS]);
    const first = deepFreeze(await firstLoad());
    const pages = new Map([[BANSHEES, Object.freeze({ title: BANSHEES, ...EDITED, missing: false })]]);

    const value = buildSlayerTasks(titles, T0, pages, first, T1);

    expect(value).toEqual(buildSlayerTasks(titles, T0, pages, first, T1));
    expect(value.titles).toEqual(titles);
    expect(value.titles).not.toBe(titles);
    expect([...pages.keys()]).toEqual([BANSHEES]);
  });
});
