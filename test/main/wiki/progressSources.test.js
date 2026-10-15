// The loaders of the three progress datasets (stage 3b part 1 plan 5.4, D6): the quest bucket, the
// rendered quest list and the progress pages with the wiki's globals they write. They run against
// a fake wiki that holds the progress fixtures, and, where a loader's minimum asks for more than
// the fixtures hold, rows and pages written for the test in the wiki's own markup (invented names).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WikiError, bucketUrl } from '../../../src/main/wiki/api.js';
import {
  DEFAULT_LIMITS,
  QUEST_FIELDS,
  expandUrl,
  loadProgressPages,
  loadQuestList,
  loadQuests,
  parseUrl,
} from '../../../src/main/wiki/progressSources.js';
import { PROGRESS_PAGES, PROGRESS_PAGE_TITLES } from '../../../src/shared/progress/catalogue.js';
import { DIARY_PAGES } from '../../../src/shared/progress/diaries.js';
import { globalsText } from '../../../src/shared/progress/globals.js';
import {
  DIARY_FIXTURES, caCompletion, caPage, diaryPage, globals, guidePage, questListHtml, questListMarkup, questRows, unlocksPage,
} from '../../shared/progress/data.js';
import { fakeWiki } from './fakeWiki.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const names = JSON.parse(readFileSync(path.resolve(HERE, '../../../src/shared/data/quest-names.json'), 'utf8'));

async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the load to fail');
}

// ── The quest bucket ─────────────────────────────────────────────────────────────────────────

// n rows of invented quests in the bucket's shape, each with every field the bucket has.
const inventedRows = (n) => Array.from({ length: n }, (_, i) => ({
  page_name: `Test Quest ${i + 1}`,
  official_difficulty: 'Novice',
  official_length: 'Short',
  requirements: 'None',
  ironman_concerns: 'None',
  enemies_to_defeat: 'None',
  items_required: 'None',
  start_point: 'Talk to the Test Guide.',
  description: 'An invented quest.',
  json: '{}',
}));
const questWiki = (rows) => fakeWiki({ buckets: { quest: rows } });

// ── The quest list ───────────────────────────────────────────────────────────────────────────

// A quest list in the page's own markup (questListMarkup of the progress test data).
const listHtml = questListMarkup;

// Recipe for Disaster as the wiki lists it: the quest itself with its 10 points, and its ten parts
// with 1 each, under their pages (quest-names.json).
const RFD = [['Recipe for Disaster', 10], ...names.rows.filter((row) => row.parent === 'Recipe for Disaster').map((row) => [row.page, 1])];
// count invented quests whose points sum to `points`: two each, the last the rest.
const invented = (count, points) => Array.from({ length: count }, (_, i) => [`Test Quest ${i + 1}`, i === count - 1 ? points - 2 * (count - 1) : 2]);
const listWiki = (html) => fakeWiki({ rendered: { 'Quests/List': html } });

// ── The progress pages ───────────────────────────────────────────────────────────────────────

// The twelve diary pages: the four of the fixtures under their own titles, the other eight with
// the text of the Western Provinces page standing in under theirs (as a page of the fixtures
// stands in for another in the smoke profile). The page "Combat Achievements/All tasks" is a line
// written for the test that writes its one global, as the saved page does.
const ALL_TASKS = { title: PROGRESS_PAGES.caTasks, revid: 15270940, timestamp: '2026-08-01T00:00:00Z', content: 'The list holds all {{Globals|ca total tasks}} tasks.\n{{#invoke:Combat Achievements|list}}' };
function progressPages({ without = [], replace = {} } = {}) {
  const diaries = DIARY_PAGES.map((title, i) => {
    const own = DIARY_FIXTURES.includes(title) ? diaryPage(title) : { ...diaryPage('Western Provinces Diary'), revid: 800 + i };
    return { ...own, title };
  });
  return [...diaries, guidePage(), unlocksPage(), caPage(), ALL_TASKS, caCompletion()]
    .filter((page) => !without.includes(page.title))
    .map((page) => (Object.hasOwn(replace, page.title) ? { ...page, ...replace[page.title] } : page));
}
const pagesWiki = (options = {}, given = globals()) => fakeWiki({ pages: progressPages(options), globals: given });

// The keys of {{Globals}} the pages write, in the order they first stand: the quest points of
// Lumbridge & Draynor Elite (the eighth diary page), then the table of tiers of the Combat
// Achievements page, three a tier, and the count of every task beneath it; the page of all tasks
// writes that count again.
const TIER_KEYS = ['easy', 'medium', 'hard', 'elite', 'master', 'gm'];
const KEYS = ['quest points', ...TIER_KEYS.flatMap((tier) => [`ca ${tier} tasks`, `ca ${tier} task points`, `ca ${tier} points`]), 'ca total tasks'];
const ASKED = [...PROGRESS_PAGE_TITLES, PROGRESS_PAGES.completion];

// The guide with its rows from the 200th on cut away: 199 rows.
function shortGuide() {
  const { content } = guidePage();
  const starts = [...content.matchAll(/^\|- data-rowid=/gm)].map((match) => match.index);
  return content.slice(0, starts[199]) + content.slice(content.indexOf('\n|}', starts[199]));
}

describe('progressSources', () => {
  it('progressSources: DEFAULT_LIMITS are the minimums of 5.4', () => {
    // 232 rows of the bucket today, 194 quests and 343 points on the list, 238 rows of the guide;
    // every one of the sixteen pages.
    expect(DEFAULT_LIMITS).toEqual({ pageSize: 5000, minQuestRows: 220, minQuests: 170, minQuestPoints: 330, minPages: 16, minGuideRows: 200 });
    expect(Object.isFrozen(DEFAULT_LIMITS)).toBe(true);
    expect(PROGRESS_PAGE_TITLES).toHaveLength(16);
    expect(QUEST_FIELDS).toEqual(['page_name', 'official_difficulty', 'official_length', 'requirements', 'ironman_concerns', 'enemies_to_defeat', 'items_required', 'start_point']);
  });

  it('progressSources: each loader asks the URLs of its request once', async () => {
    // The quest bucket: one request of the fields the readers read. The 145 rows of the fixtures and
    // 75 invented ones reach the minimum of 220.
    const rows = [...questRows(), ...inventedRows(75)];
    const quests = questWiki(rows);
    const value = await loadQuests(quests.http, { previous: null });
    expect(quests.urls).toEqual([bucketUrl(`bucket('quest').select(${QUEST_FIELDS.map((field) => `'${field}'`).join(',')}).limit(5000).run()`)]);
    expect(Object.keys(value)).toEqual(['rows']);
    expect(value.rows).toHaveLength(220);
    // A row holds the fields asked for and no other: the description and the copy of every field
    // in `json` are not asked for.
    expect(value.rows[145]).toEqual({
      page_name: 'Test Quest 1', official_difficulty: 'Novice', official_length: 'Short', requirements: 'None',
      ironman_concerns: 'None', enemies_to_defeat: 'None', items_required: 'None', start_point: 'Talk to the Test Guide.',
    });

    // The quest list: one rendered page.
    const list = listWiki(listHtml([...RFD, ...invented(159, 320)]));
    expect(await loadQuestList(list.http, { previous: null, names })).toEqual({ html: listHtml([...RFD, ...invented(159, 320)]) });
    expect(list.urls).toEqual([parseUrl('Quests/List')]);
    expect(parseUrl('Quests/List')).toBe('https://oldschool.runescape.wiki/api.php?action=parse&format=json&formatversion=2&page=Quests%2FList&prop=text');

    // The progress pages: the sixteen pages and the completion page with their text in one request,
    // then the globals they write, expanded in one request.
    const pages = pagesWiki();
    const held = await loadProgressPages(pages.http, { previous: null });
    expect(pages.pageRequests()).toEqual([{ content: true, titles: ASKED }]);
    expect(pages.expandRequests()).toEqual([globalsText(KEYS)]);
    expect(pages.urls).toHaveLength(2);
    expect(pages.urls[1]).toBe(expandUrl(globalsText(KEYS)));
    expect(expandUrl('{{Globals|quests}}')).toBe('https://oldschool.runescape.wiki/api.php?action=expandtemplates&format=json&formatversion=2&prop=wikitext&text=%7B%7BGlobals%7Cquests%7D%7D');

    expect(Object.keys(held)).toEqual(['pages', 'order', 'globals']);
    expect(held.order).toEqual(ASKED);
    expect(held.pages['Combat Achievements']).toEqual({ revid: caPage().revid, timestamp: caPage().timestamp, content: caPage().content });
    expect(held.pages['Ardougne Diary'].content).toBe(diaryPage('Western Provinces Diary').content);
    expect(held.pages[PROGRESS_PAGES.completion]).toEqual({ revid: 15325694, timestamp: '2026-08-31T00:44:46Z', content: caCompletion().content });
    // The globals as the wiki expanded them (R4's numbers): 343 quest points, 41 … 2,697 points.
    expect(held.globals).toEqual(Object.fromEntries(KEYS.map((key) => [key, globals()[key]])));
    expect(held.globals).toMatchObject({ 'quest points': 343, 'ca easy points': 41, 'ca gm points': 2697 });
  });

  it('progressSources: refuses 219 quest rows, a row without a page name or requirements, and an error field', async () => {
    const refused = async (rows) => failure(loadQuests(questWiki(rows).http, { previous: null }));

    const few = await refused(inventedRows(219));
    expect(few).toBeInstanceOf(WikiError);
    expect(few.kind).toBe('invalid');
    expect(few.message).toBe('oldschool.runescape.wiki sent 219 quest rows, expected at least 220');
    await expect(loadQuests(questWiki(inventedRows(220)).http, { previous: null })).resolves.toMatchObject({ rows: expect.any(Array) });

    const [first, second, ...rest] = inventedRows(222);
    const { requirements, ...noRequirements } = first;
    const { page_name: pageName, ...noPage } = second;
    expect((await refused([noRequirements, noPage, ...rest])).message).toBe('oldschool.runescape.wiki sent 2 quest rows without a page name or requirements');

    expect((await failure(loadQuests(fakeWiki().http, { previous: null }))).message).toBe('oldschool.runescape.wiki refused the bucket query');
  });

  it('progressSources: refuses a quest list of 169 quests, one without its miniquest table, and one whose points counted once sum to 329', async () => {
    const refused = async (html) => failure(loadQuestList(listWiki(html).http, { previous: null, names }));

    // 11 rows of Recipe for Disaster and 159 invented quests are 170 quests; one fewer is 169.
    // Their points: 10 parts at 1 and 320 invented, 330 counted once (the quest's own 10 left
    // out, D9).
    await expect(loadQuestList(listWiki(listHtml([...RFD, ...invented(159, 320)])).http, { previous: null, names })).resolves.toEqual(expect.any(Object));
    const few = await refused(listHtml([...RFD, ...invented(158, 320)]));
    expect(few).toBeInstanceOf(WikiError);
    expect(few.kind).toBe('invalid');
    expect(few.message).toBe('oldschool.runescape.wiki: the quest list has 169 quests, expected at least 170');

    expect((await refused(listHtml([...RFD, ...invented(159, 320)], null))).message).toBe('oldschool.runescape.wiki: the quest list has no table of miniquests');
    // A table of miniquests without a row is none either.
    expect((await refused(listHtml([...RFD, ...invented(159, 320)], []))).message).toBe('oldschool.runescape.wiki: the quest list has no table of miniquests');

    // 10 parts at 1 and 319 invented are 329 counted once; counted twice (the quest's own 10
    // beside its parts) they would be 339 and pass.
    const once = await refused(listHtml([...RFD, ...invented(159, 319)]));
    expect(once.message).toBe('oldschool.runescape.wiki: the quests of the quest list are worth 329 quest points, expected at least 330');

    // The wiki's answer for a page it does not have, and an answer without the page's text.
    const missing = await failure(loadQuestList(fakeWiki().http, { previous: null, names }));
    expect(missing.kind).toBe('refused');
    expect(missing.message).toBe('oldschool.runescape.wiki refused the request for the quest list');
    const empty = fakeWiki({ others: { [parseUrl('Quests/List')]: { parse: { title: 'Quests/List', pageid: 1 } } } });
    expect((await failure(loadQuestList(empty.http, { previous: null, names }))).message).toBe('oldschool.runescape.wiki sent no rendered quest list');

    // The fixture list (127 quests) is a slice: it passes without the minimums.
    const slice = listWiki(questListHtml());
    const noMinimums = { ...DEFAULT_LIMITS, minQuests: 0, minQuestPoints: 0 };
    await expect(loadQuestList(slice.http, { previous: null, names }, noMinimums)).resolves.toEqual({ html: questListHtml() });
  });

  it('progressSources: refuses a page not answered, a diary page without four tiers, a guide of 199 rows and a Combat Achievements page without six tiers', async () => {
    const refused = async (options, given) => failure(loadProgressPages(pagesWiki(options, given).http, { previous: null }));

    const unanswered = await refused({ without: ['Wilderness Diary'] });
    expect(unanswered).toBeInstanceOf(WikiError);
    expect(unanswered.kind).toBe('invalid');
    expect(unanswered.message).toBe('oldschool.runescape.wiki sent 15 of the 16 progress pages asked for, expected at least 16');
    // The page of all tasks is one of the sixteen.
    expect((await refused({ without: [PROGRESS_PAGES.caTasks] })).message).toBe('oldschool.runescape.wiki sent 15 of the 16 progress pages asked for, expected at least 16');

    // Western Provinces without its tab "Elite=".
    const lacking = diaryPage('Western Provinces Diary').content.replace(/\|-\|\s*Elite=/, '|-|\nElder=');
    expect((await refused({ replace: { 'Western Provinces Diary': { content: lacking } } })).message).toBe('oldschool.runescape.wiki: the page Western Provinces Diary has no four tiers');

    expect((await refused({ replace: { 'Optimal quest guide': { content: shortGuide() } } })).message).toBe('oldschool.runescape.wiki: the page Optimal quest guide has 199 rows, expected at least 200');

    // The table of tiers with a tier of another name in the place of Grandmaster.
    const fiveTiers = caPage().content.replace('|{{plinkt|Combat Achievements/Grandmaster|txt=Grandmaster', '|{{plinkt|Combat Achievements/Legend|txt=Legend');
    expect(fiveTiers).not.toBe(caPage().content);
    expect((await refused({ replace: { 'Combat Achievements': { content: fiveTiers } } })).message).toBe('oldschool.runescape.wiki: the page Combat Achievements has no table of its six tiers');

    // A global the wiki cannot expand: no number is put in its place.
    const { 'ca gm points': gm, ...lessGlobals } = globals();
    expect((await refused({}, lessGlobals)).message).toBe('oldschool.runescape.wiki: 1 of the 20 globals the progress pages write has no number');
  });

  it('progressSources: the completion page may be missing or unreadable, and is then left out', async () => {
    const without = await loadProgressPages(pagesWiki({ without: [PROGRESS_PAGES.completion] }).http, { previous: null });
    expect(without.order).toEqual(PROGRESS_PAGE_TITLES);
    expect(Object.hasOwn(without.pages, PROGRESS_PAGES.completion)).toBe(false);

    const unreadable = await loadProgressPages(pagesWiki({ replace: { [PROGRESS_PAGES.completion]: { content: 'not JSON' } } }).http, { previous: null });
    expect(unreadable.order).toEqual(PROGRESS_PAGE_TITLES);

    // The pages of a cut (the slices of the fixtures) pass without the minimums: what the wiki
    // does not have is left out.
    const slice = await loadProgressPages(pagesWiki({ without: DIARY_PAGES.filter((title) => !DIARY_FIXTURES.includes(title)) }).http, { previous: null }, { ...DEFAULT_LIMITS, minPages: 0, minGuideRows: 0 });
    expect(slice.order).toEqual([...DIARY_PAGES.filter((title) => DIARY_FIXTURES.includes(title)), ...ASKED.slice(12)]);
  });

  it('progressSources: asks the text again only of a page whose revision changed', async () => {
    const first = await loadProgressPages(pagesWiki().http, { previous: null });

    // A day later the Combat Achievements page has a new revision; nothing else changed.
    const edited = { revid: caPage().revid + 1, timestamp: '2026-10-16T00:00:00Z', content: `${caPage().content}\n<!-- edited -->` };
    const wiki = pagesWiki({ replace: { 'Combat Achievements': edited } });
    const later = await loadProgressPages(wiki.http, { previous: first });

    // A revision check of the seventeen titles, the text of the one that changed, the globals.
    expect(wiki.pageRequests()).toEqual([{ content: false, titles: ASKED }, { content: true, titles: ['Combat Achievements'] }]);
    expect(wiki.expandRequests()).toHaveLength(1);
    expect(later.pages['Combat Achievements']).toEqual(edited);
    expect(later).toEqual({ ...first, pages: { ...first.pages, 'Combat Achievements': edited } });

    // Nothing changed: the revision check and the globals, no text.
    const quiet = pagesWiki();
    expect(await loadProgressPages(quiet.http, { previous: first })).toEqual(first);
    expect(quiet.pageRequests()).toEqual([{ content: false, titles: ASKED }]);
    expect(quiet.urls).toHaveLength(2);

    // A previous value that cannot be read (a damaged cache file) holds nothing: every text again,
    // without a revision check, as on a first load.
    const damaged = pagesWiki();
    expect(await loadProgressPages(damaged.http, { previous: { pages: { 'Combat Achievements': { revid: 'x' } } } })).toEqual(first);
    expect(damaged.pageRequests()).toEqual([{ content: true, titles: ASKED }]);

    // A page held without a revision id is asked for again: nothing shows it did not change.
    const unknown = pagesWiki();
    const { revid, ...noRevid } = first.pages['Combat Achievements'];
    await loadProgressPages(unknown.http, { previous: { ...first, pages: { ...first.pages, 'Combat Achievements': { ...noRevid, revid: null } } } });
    expect(unknown.pageRequests()).toEqual([{ content: false, titles: ASKED }, { content: true, titles: ['Combat Achievements'] }]);
  });
});
