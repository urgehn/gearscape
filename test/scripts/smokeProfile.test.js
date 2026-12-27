// The seeded smoke profile (scripts/smoke-profile.mjs) and the cache seeding it shares with the
// dry run (scripts/data/seed-cache.mjs). Both are run here on the test fixtures and into temp
// folders; the saved wiki data, which the dry run seeds from, is read by no test.
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { datasetValues, progressValues, readQuestNames, readTravelList, seedLines, travelWiki, writeDatasetCache } from '../../scripts/data/seed-cache.mjs';
import { readTables } from '../../scripts/data/validate-curated.mjs';
import { readTravelTables, travelCheck, travelCheckData } from '../../scripts/dry-run-travel.mjs';
import { slayerEntriesOf } from '../../scripts/dry-run.mjs';
import { wildernessCheck, wildernessCheckData } from '../../scripts/dry-run-wilderness.mjs';
import { mainGate } from '../../scripts/main-gate.mjs';
import { OWN_TABLE_STAND_IN, TRAVEL_STAND_INS, buildSmokeProfile, fixtureRaw, profileRaw, testAccount, withSkillingPages, withWildernessPages } from '../../scripts/smoke-profile.mjs';
import { passVerdict, smokeSummary } from '../../scripts/smoke.mjs';
import { assemble } from '../../src/main/assemble.js';
import { createCache } from '../../src/main/cache.js';
import { createEngines } from '../../src/main/engines.js';
import { createHttp } from '../../src/main/http.js';
import { createPortfolioFiles } from '../../src/main/portfolio/files.js';
import { createPastPrices } from '../../src/main/portfolio/past.js';
import { createSettings } from '../../src/main/settings.js';
import { SMOKE_CA_POINTS, SMOKE_GEAR, SMOKE_OPEN_QUESTS, SMOKE_SAVED_SETUP, SMOKE_SKILL_COUNT, seededRunProblems, smokeAnswerFile } from '../../src/main/smoke.js';
import { createAccountStore } from '../../src/main/sync/accountStore.js';
import { parseExporterSnapshot } from '../../src/main/sync/exporter.js';
import { createTrades } from '../../src/main/trades.js';
import { DATASETS, createDatasets, createTimeseriesCache, datasetDefinitions } from '../../src/main/wiki/index.js';
import { loadTravelPages, travelEntry, travelPageTitles } from '../../src/main/wiki/travelPages.js';
import { applyPartial, emptyAccount, sectionValue } from '../../src/shared/account.js';
import { addDays, dayOf } from '../../src/shared/portfolio/days.js';
import { checkProgress } from '../../src/shared/progress/check.js';
import { SKILL_KEYS } from '../../src/shared/skills.js';
import { fakeWiki } from '../main/wiki/fakeWiki.js';
import * as progress from '../shared/progress/data.js';
import * as fx from '../shared/setup/data.js';
import { standInMonsterPages, standInPlacePages } from '../shared/travel/data.js';

// The fifteen datasets of DATASETS and the quest list, which the seed makes from every set of
// data; travel-pages, which it makes once its pages are saved.
const SEEDED = [...Object.keys(DATASETS), 'quest-list'];
const ALL = [...SEEDED, 'travel-pages'];
// What a seeded cache holds: not the datasets the app keeps in memory only.
const onDisk = (names) => names.filter((name) => DATASETS[name]?.persist !== false);
const FETCHED_AT = fx.FIXTURE_NOW;

// The datasets of the app's registry (datasetDefinitions). travel-pages loads with a failure at
// once and asks nothing: where the cache holds no fresh copy of it, the engines see a dataset that
// has not arrived, and a load that was tried is no request that left.
function appDefinitions() {
  const defs = datasetDefinitions({ travelTitles: readTravelList(), questNames: readQuestNames() });
  return { ...defs, 'travel-pages': { ...defs['travel-pages'], load: async () => { throw new Error('travel-pages: not saved'); } } };
}

// The curated tables as src/main/index.js hands them to the engines: those of the Setup Advisor and
// of progress (the game's names of quests, the milestones), those of the Slayer fixtures and the boss
// table, and the two of Getting there.
const appTables = () => ({ ...readTables(), ...fx.tables(), ...readTravelTables() });

// The answer of the profile to a request of the app, as src/main/index.js gives it in a seeded run.
async function profileAnswer(at, url) {
  const file = smokeAnswerFile(url);
  if (file === null) throw new Error('the network is switched off');
  return new Response(await readFile(path.join(at, file)), { headers: { 'content-type': 'application/json' } });
}

// The app's own stores, sync and engines over a profile written into `dir`, with a network that is not
// there. → { engines, sync, store, settings, fetchImpl }, fetchImpl being that of the wiki alone.
async function profileServices(at) {
  const offline = async () => {
    throw new Error('the network is switched off');
  };
  const fetchImpl = vi.fn(offline);
  const http = createHttp({ fetchImpl, userAgent: 'GearScape/test' });
  const datasets = createDatasets({
    http,
    cache: createCache(path.join(at, 'wiki-cache')),
    defs: appDefinitions(),
  });
  const settings = createSettings(path.join(at, 'settings.json'));
  await settings.load();
  // Put together as the app does it. Offline from the start, so no server has said what time it is.
  const { engines, sync, store, markets, load } = assemble({
    dir: at, app: '0.0.0', clock: { now: () => null, isWrong: () => false }, settings, tables: appTables(), datasets, timeseries: createTimeseriesCache({ http }), pastPrices: createPastPrices({ http }),
    hiscoresHttp: createHttp({ fetchImpl: offline, userAgent: 'GearScape/test' }), homedir: at, detectWindows: async () => ({ running: false, rsns: [] }), isUnlocked: () => true, emit: () => {},
    pickFile: async () => null, writeFile: async () => {}, onSync: () => {},
  });
  await load();
  return { engines, sync, store, settings, markets, fetchImpl };
}

// What a run on the profile asks the wiki for: the hours of 30 days ago, which no dataset holds.
const isPastHour = ([url]) => smokeAnswerFile(url) === 'answers/1h-past.json';

// The places of a TravelView: those drawn with their routes (the groups, a Konar task's other
// places), and those that need an unlock.
const routedPlaces = (view) => [...view.groups.flatMap((group) => group.places), ...(view.elsewhere?.places ?? [])];
const placesOf = (view) => [...routedPlaces(view), ...view.lockedPlaces];

let dir;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-seed-test-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const readJsonFile = async (...parts) => JSON.parse(await readFile(path.join(dir, ...parts), 'utf8'));

describe('seed cache', () => {
  it('builds the sixteen dataset values from the fixtures', async () => {
    const values = await datasetValues(fixtureRaw(), { slices: true, now: FETCHED_AT });

    expect(Object.keys(values)).toEqual(SEEDED);
    expect(SEEDED).toHaveLength(16);

    // Each value is what the app holds after a download of the same answers.
    expect(values.equipment).toEqual(fx.equipment());
    expect(values.aliases).toEqual(fx.aliases());
    expect(values.mapping).toEqual(fx.mapping());
    expect(values.prices).toEqual(fx.prices());
    // No averaged prices are saved: seeded as no item, so that the app asks for none.
    expect([values['prices-5m'], values['prices-1h']]).toEqual([{}, {}]);
    expect(values['item-index'].rows).toEqual(fx.itemRows());
    expect(values['item-index'].stats.raw).toBe(fx.rawItemRows().length);
    expect(values.monsters).toEqual({ rows: fx.monsterRows(), categories: fx.slayerCategories(), attributesFrom: 'bucket' });
    expect(values['boss-pages'].boss.content).toBe(fx.bossWikitext());
    expect(values['boss-pages'].ladder.content).toBe(fx.ladderWikitext());
    expect(values['money-making']).toEqual(Object.fromEntries(fx.rawMoneyMaking().map((row) => [row.page_name, Number(row.value)])));
    // The whole bucket with every field: the rows of the setup fixtures with their type and words.
    expect(values['combat-achievements']).toEqual({ tasks: progress.caRows().map(({ name, tier, monster, id, type, task }) => ({ name, tier, monster, id, type, task })) });
    expect(values['combat-achievements'].tasks.map(({ name, tier, monster }) => ({ name, tier, monster }))).toEqual(fx.rawCombatAchievements().map(({ name, tier, monster }) => ({ name, tier, monster })));

    // The gear pages are pairs that line up, checked at the time given: the thirteen golden pages
    // (twelve of stage 2a and the Abyssal Sire) and the five gear pages of the Slayer fixtures,
    // the wiki's general Slayer setup among them.
    const gear = values['gear-tables'];
    expect(gear.order).toEqual([...new Set([...fx.rawBucketRows(), ...fx.slayerBucketRows()].map((row) => row.page_name))]);
    expect([...gear.order].sort()).toEqual([...fx.gearTitles()].sort());
    expect(gear.order).toHaveLength(13 + 5);
    for (const title of fx.GOLDEN) {
      expect(gear.pages[title], title).toEqual({ ...fx.pageEntry(title), checkedAt: FETCHED_AT });
      expect(gear.pages[title].aligned, title).toBe(true);
    }
    for (const title of fx.SLAYER_GOLDEN) {
      expect(gear.pages[title], title).toEqual({ ...fx.slayerPageEntry(title), checkedAt: FETCHED_AT });
      expect(gear.pages[title].aligned, title).toBe(true);
    }

    // The Slayer task pages: the list of the 85 titles, read at the time given, and under it the
    // text of the pages the fixtures hold. Those are the eight task pages and the two gear pages
    // that are task pages, "Slayer task/Trolls" and "Slayer task/Kurasks" (8 + 2); a title the
    // fixtures have no page for is a page without text.
    const tasks = values['slayer-tasks'];
    expect(Object.keys(tasks)).toEqual(['titles', 'listAt', 'pages']);
    expect(tasks.titles).toEqual(fx.taskList());
    expect(tasks.listAt).toBe(FETCHED_AT);
    expect(Object.keys(tasks.pages)).toEqual(fx.taskList());
    const whole = [...fx.taskPages(), fx.rawPage('Slayer task/Trolls'), fx.slayerRawPage('Slayer task/Kurasks')];
    for (const page of whole) expect(tasks.pages[page.title], page.title).toEqual({ ...page, checkedAt: FETCHED_AT, stale: false });
    expect(Object.values(tasks.pages).filter((page) => page.content !== null).map((page) => page.title).sort()).toEqual(whole.map((page) => page.title).sort());
    expect(whole).toHaveLength(10);
    expect(tasks.pages['Slayer task/Zygomites']).toEqual({
      title: 'Slayer task/Zygomites', revid: null, timestamp: null, content: null, checkedAt: FETCHED_AT, stale: false,
    });
  });

  it('answers the list and the pages of the Slayer tasks from the saved shape', async () => {
    // As scripts/data/saved.mjs hands the saved data over: the titles of the list, the task pages
    // that have no gear table as a Map, and the others among the gear pages.
    const raw = fixtureRaw();
    expect(raw.taskTitles).toEqual(fx.taskList());
    expect(raw.taskPages).toBeInstanceOf(Map);
    expect([...raw.taskPages.keys()]).toEqual(fx.taskPages().map((page) => page.title));
    expect(raw.taskPages.has('Slayer task/Trolls')).toBe(false);
    expect(raw.pages.has('Slayer task/Trolls')).toBe(true);
    expect(raw.pages.has('Slayer task/Kurasks')).toBe(true);

    // The gear tables read the gear pages alone: a task page without a gear table is none.
    const gear = (await datasetValues(raw, { slices: true, now: FETCHED_AT }))['gear-tables'];
    expect([...gear.order].sort()).toEqual([...fx.gearTitles()].sort());

    // Only the titles under the prefix asked for are listed.
    const listed = (await datasetValues({ ...raw, taskTitles: ['Slayer task/Banshees', 'Slayer training', 'Slayer task/Trolls'] }, { slices: true }))['slayer-tasks'];
    expect(listed.titles).toEqual(['Slayer task/Banshees', 'Slayer task/Trolls']);
  });

  it('writes one { fetchedAt, value } file per dataset', async () => {
    const values = await datasetValues(fixtureRaw(), { slices: true, now: FETCHED_AT });

    expect(await writeDatasetCache(dir, values, FETCHED_AT)).toEqual(onDisk(SEEDED));

    expect((await readdir(dir)).sort()).toEqual(onDisk(SEEDED).map((name) => `${name}.json`).sort());
    for (const name of onDisk(SEEDED)) {
      const file = await readJsonFile(`${name}.json`);
      expect(Object.keys(file).sort(), name).toEqual(['fetchedAt', 'value']);
      expect(file.fetchedAt, name).toBe(FETCHED_AT);
      // What the app's cache reads back is the value that went in.
      expect((await createCache(dir).get(name)).value, name).toEqual(JSON.parse(JSON.stringify(values[name])));
    }
  });

  it('applies the limits of the loaders unless the data are slices', async () => {
    // The mapping is the first dataset of the registry, and the slice is far below its minimum.
    await expect(datasetValues(fixtureRaw())).rejects.toThrow(/^item mapping: \d+ usable rows, expected at least 3000$/);
  });

  it('refuses slices a loader cannot read, with the message of the loader', async () => {
    // Without a minimum count the item index still needs the three items it knows by id.
    const raw = { ...fixtureRaw(), itemRows: fx.rawItemRows().filter((row) => row.item_name !== 'Shark') };

    await expect(datasetValues(raw, { slices: true })).rejects.toThrow('oldschool.runescape.wiki sent item rows without Shark as item 385');
  });

  it('fails for a dataset the data hold nothing of', async () => {
    const raw = { ...fixtureRaw(), moneyMaking: undefined };

    await expect(datasetValues(raw, { slices: true })).rejects.toThrow('the saved data has no rows of the bucket asked for (money_making_guide)');

    // The same for the list of the Slayer task pages. Without the task pages themselves the
    // list still loads: a title without a page is a page without text.
    await expect(datasetValues({ ...fixtureRaw(), taskTitles: undefined }, { slices: true })).rejects.toThrow('the saved data has no list of the pages asked for');
    const bare = (await datasetValues({ ...fixtureRaw(), taskPages: undefined }, { slices: true }))['slayer-tasks'];
    expect(Object.values(bare.pages).filter((page) => page.content !== null).map((page) => page.title)).toEqual(['Slayer task/Kurasks', 'Slayer task/Trolls']);
  });

  it('takes the attributes of the monsters from the calculator rows when the bucket rows have none', async () => {
    const monsterRows = fx.rawMonsterRows().map(({ attribute, ...row }) => row);
    const dpsMonsters = [{ name: 'Vorkath', version: 'Post-quest', attributes: ['dragon', 'undead'] }];

    const withCalculator = (await datasetValues({ ...fixtureRaw(), monsterRows, dpsMonsters }, { slices: true })).monsters;
    expect(withCalculator.attributesFrom).toBe('dpsCalc');
    expect(withCalculator.rows.find((row) => row.sub === 'Vorkath#Post-quest').attributes).toEqual(['dragon', 'undead']);
    expect(withCalculator.rows.find((row) => row.page === 'Zulrah').attributes).toBeNull();

    // Without the calculator's file nothing is known, and nothing is asked for in its place.
    const without = (await datasetValues({ ...fixtureRaw(), monsterRows }, { slices: true })).monsters;
    expect(without.attributesFrom).toBeNull();
    expect(without.rows.every((row) => row.attributes === null)).toBe(true);
  });

  it('takes the monster rows that were saved with their attributes over those saved without', async () => {
    // loadSaved() hands both over once the answer of Q1 is saved (3a plan): the rows of stage 2a
    // without the field, and those of the bucket request with it.
    const monsterRows = fx.rawMonsterRows().map(({ attribute, ...row }) => row);
    const dpsMonsters = [{ name: 'Vorkath', version: 'Post-quest', attributes: ['dragon'] }];

    const values = (await datasetValues({ ...fixtureRaw(), monsterRows, dpsMonsters, monsterRowsWithAttributes: fx.rawMonsterRows() }, { slices: true })).monsters;
    expect(values).toEqual({ rows: fx.monsterRows(), categories: fx.slayerCategories(), attributesFrom: 'bucket' });
    // Not saved: the rows without the field, as before.
    const before = (await datasetValues({ ...fixtureRaw(), monsterRows, dpsMonsters, monsterRowsWithAttributes: null }, { slices: true })).monsters;
    expect(before.attributesFrom).toBe('dpsCalc');
  });

  it('seed-cache: answers travel-pages from the saved pages, and says when they are not saved', async () => {
    // As loadSaved() hands over the pages of R3 once they are saved: a Map by title, a page also
    // under each title the wiki normalised or redirected to it ("Test dungeon").
    const texts = new Map([...standInPlacePages(), ...standInMonsterPages()].map((page) => [page.title, page]));
    texts.set('Test dungeon', texts.get('Test Dungeon'));
    // A list in the shape of travel-pages.json; "Test Nowhere" is a title the wiki does not have.
    const travelTitles = {
      generatedAt: '2026-10-15',
      places: ['Test Cave', 'Test Dungeon', 'Test Nowhere', 'Test Tower', 'Test dungeon'],
      monsterPages: ['Baby testmonster', 'Testmonster'],
      konarAreas: [],
    };

    const values = await datasetValues({ ...fixtureRaw(), travelPageTexts: texts }, { slices: true, now: FETCHED_AT, travelTitles });

    expect(Object.keys(values)).toEqual(ALL);
    // What the app's loader makes of the same pages from the wiki itself.
    const wiki = fakeWiki({ pages: [...standInPlacePages(), ...standInMonsterPages()], redirects: { 'Test dungeon': 'Test Dungeon' } });
    const titles = travelPageTitles(travelTitles);
    const travel = values['travel-pages'];
    expect(travel).toEqual(await loadTravelPages(wiki.http, { previous: null, now: FETCHED_AT, titles }));
    expect(travel.order).toEqual(['Test Cave', 'Test Dungeon', 'Test Tower', 'Baby testmonster', 'Testmonster']);
    expect(travel.pages['Test Dungeon'].asked).toEqual(['Test Dungeon', 'Test dungeon']);
    expect(travel.pages['Test Dungeon'].section.heading).toBe('Transportation');
    expect(travel.pages.Testmonster.locLines).toHaveLength(2);
    expect(travel.checkedAt).toBe(FETCHED_AT);

    // The revision checks of the weeks after are answered from the saved pages too: nothing
    // changed, so no text is asked for, and the copy stays as it is.
    const saved = travelWiki(texts);
    const getJson = vi.fn((url) => saved.getJson(url));
    const later = await loadTravelPages({ getJson }, { previous: travel, now: FETCHED_AT + 1, titles });
    expect(later).toEqual({ ...travel, checkedAt: FETCHED_AT + 1 });
    expect(getJson).toHaveBeenCalledTimes(1);
    expect(new URL(getJson.mock.calls[0][0]).searchParams.get('rvprop')).toBe('ids|timestamp');
    await expect(saved.getJson('https://prices.runescape.wiki/api/v1/osrs/latest')).rejects.toThrow('the saved data has no answer for a request to prices.runescape.wiki');

    // Slices are loaded without the loader's minimum: 2 of the 4 titles are pages.
    const whole = await datasetValues({ ...fixtureRaw(), travelPageTexts: texts }, { slices: true, now: FETCHED_AT, travelTitles: { ...travelTitles, places: ['Test Nowhere', 'Test Nowhere 2'] } });
    expect(whole['travel-pages'].order).toEqual(['Baby testmonster', 'Testmonster']);

    // Not saved: nothing is seeded for it, and the run says so.
    const without = await datasetValues(fixtureRaw(), { slices: true, now: FETCHED_AT });
    expect(Object.keys(without)).toEqual(SEEDED);
    expect(seedLines(Object.keys(without), 'D:\\cache')).toEqual(['16 datasets written to D:\\cache', 'travel-pages: not saved']);
    expect(seedLines(Object.keys(values), 'D:\\cache')).toEqual(['17 datasets written to D:\\cache']);
    // The list the app ships with is the one asked for when no other is given.
    expect(readTravelList()).toEqual(JSON.parse(await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data/travel-pages.json'), 'utf8')));
  });

  it("smoke profile: the profile's cache holds the four progress datasets made from the fixtures", async () => {
    const values = await datasetValues(fixtureRaw(), { slices: true, now: FETCHED_AT });

    // Each by the loader the app downloads it with, without the loaders' minimums.
    expect(await progressValues(fixtureRaw(), { slices: true, now: FETCHED_AT })).toEqual({
      quests: values.quests,
      'quest-list': values['quest-list'],
      'progress-pages': values['progress-pages'],
      'combat-achievements': values['combat-achievements'],
    });
    // The 151 quest rows of the fixtures, with the fields the readers read.
    expect(values.quests.rows).toHaveLength(151);
    expect(values.quests.rows.every((row) => !Object.hasOwn(row, 'json') && !Object.hasOwn(row, 'description'))).toBe(true);
    expect(values['quest-list']).toEqual({ html: progress.questListHtml() });
    // The pages of R1 the fixtures hold, in the order of the dataset; the eight other diary pages
    // and the page of all tasks are pages the saved data does not have, which slices may lack.
    const pages = values['progress-pages'];
    expect(pages.order).toEqual([
      'Kourend & Kebos Diary', 'Lumbridge & Draynor Diary', 'Morytania Diary', 'Western Provinces Diary',
      'Optimal quest guide', 'Template:Optimal quest guide/Recommended Quests', 'Combat Achievements', 'Module:Combat Achievements/completion.json',
    ]);
    expect(pages.pages['Combat Achievements']).toEqual({ revid: progress.caPage().revid, timestamp: progress.caPage().timestamp, content: progress.caPage().content });
    // The globals the pages write (the quest points of Lumbridge & Draynor Elite and the table of
    // the Combat Achievements page), with the numbers of R4.
    expect(Object.keys(pages.globals)).toHaveLength(20);
    expect(pages.globals).toMatchObject({ 'quest points': 343, 'ca easy points': 41, 'ca gm points': 2697 });

    // Saved as the wiki answered R7, the completion page is answered as well; the quest list is
    // held to the table of quest names the app ships with.
    const { 'Module:Combat Achievements/completion.json': completion, ...rest } = Object.fromEntries(fixtureRaw().progressPages);
    const caCompletion = { query: { pages: [{ title: completion.title, revisions: [{ revid: completion.revid, timestamp: completion.timestamp, slots: { main: { contentmodel: 'json', content: completion.content } } }] }] } };
    const saved = await progressValues({ ...fixtureRaw(), progressPages: new Map(Object.entries(rest)), caCompletion }, { slices: true, now: FETCHED_AT });
    expect(saved['progress-pages']).toEqual(pages);
    expect(readQuestNames()).toEqual(JSON.parse(await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/shared/data/quest-names.json'), 'utf8')));
    // With the loaders' minimums the slices are refused: 151 quest rows are fewer than 220.
    await expect(progressValues(fixtureRaw())).rejects.toThrow('oldschool.runescape.wiki sent 151 quest rows, expected at least 220');
  });

  it('touches no network', async () => {
    const network = vi.spyOn(globalThis, 'fetch');

    await datasetValues(fixtureRaw(), { slices: true });

    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
  });
});

describe('testAccount', () => {
  it('is "Test Main" with the bank asked for, its levels, the quests and no Slayer task', () => {
    const partial = testAccount('mid', FETCHED_AT);

    expect(partial).toMatchObject({ rsn: 'Test Main', mode: 'main', modeSource: 'exporter' });
    expect(Object.keys(partial.sections).sort()).toEqual(['bank', 'quests', 'skills', 'slayer']);
    for (const section of Object.values(partial.sections)) expect(section).toMatchObject({ at: FETCHED_AT, source: 'exporter' });

    expect(partial.sections.bank.value.items).toEqual(fx.bank('mid'));
    expect(Object.keys(partial.sections.skills.value)).toEqual([...SKILL_KEYS]);
    // "80 melee stats, 85 Ranged, 80 Magic, 70 Prayer, 80 Slayer" (banks.json, mid).
    expect(partial.sections.skills.value).toMatchObject({
      attack: { level: 80 }, strength: { level: 80 }, defence: { level: 80 }, ranged: { level: 85 }, magic: { level: 80 }, prayer: { level: 70 }, slayer: { level: 80 },
    });
    expect(partial.sections.skills.value.ranged).toEqual({ level: 85, xp: 3258594, rank: null });

    const quests = partial.sections.quests.value;
    // The list of the fixtures names one page eleven times; a quest stands once.
    expect(Object.keys(quests)).toEqual([...new Set(fx.questNames())]);
    expect(Object.values(quests).filter((state) => state !== 'FINISHED')).toEqual(['NOT_STARTED']);
    expect(quests['Desert Treasure II - The Fallen Empire']).toBe('NOT_STARTED');
    expect(partial.sections.slayer.value).toMatchObject({ task: null, bossName: null });
  });

  it('knows the eight banks and no other', () => {
    expect(testAccount('early', 1).sections.skills.value.slayer.level).toBe(30);
    expect(testAccount('late', 1).sections.skills.value.slayer.level).toBe(99);
    expect(testAccount('edge', 1).sections.bank.value.items).toEqual(fx.bank('edge'));
    expect(() => testAccount('rich', 1)).toThrow('no bank "rich"; the banks are early, mid, late, edge, void, sets, skiller, skiller-low');
  });

  it('smokeProfile: testAccount builds the banks void and sets', () => {
    // void at the levels of the late bank, sets at those of the mid bank, as their descriptions in
    // banks.json say (the set alternative plan, 5.2).
    for (const [bank, like] of [['void', 'late'], ['sets', 'mid']]) {
      const partial = testAccount(bank, FETCHED_AT);
      expect(partial.sections.bank.value.items, bank).toEqual(fx.bank(bank));
      expect(partial.sections.skills.value, bank).toEqual(testAccount(like, FETCHED_AT).sections.skills.value);
      expect(partial.sections.quests, bank).toEqual(testAccount(like, FETCHED_AT).sections.quests);
      // The invented progress of the bank it stands beside (test/fixtures/progress/sections.json).
      const full = testAccount(bank, FETCHED_AT, { progress: 'full' });
      expect({ ...full.sections, bank: null }, bank).toEqual({ ...testAccount(like, FETCHED_AT, { progress: 'full' }).sections, bank: null });
    }
    expect(testAccount('void', 1).sections.skills.value.magic.level).toBe(99);
    expect(testAccount('sets', 1).sections.skills.value.ranged.level).toBe(85);
  });

  it('smokeProfile: testAccount builds the banks skiller and skiller-low', () => {
    // Both hold the mid bank and more, at its levels and its progress; skiller-low has the Mining and
    // the Attack level that its Dragon pickaxe asks more than (the stage 3b part 2 plan, section 8).
    const mid = testAccount('mid', FETCHED_AT, { progress: 'full' });
    for (const bank of ['skiller', 'skiller-low']) {
      const partial = testAccount(bank, FETCHED_AT, { progress: 'full' });
      expect(partial.sections.bank.value.items, bank).toEqual(fx.bank(bank));
      expect(partial.sections.bank.value.items.slice(0, fx.bank('mid').length), bank).toEqual(fx.bank('mid'));
      expect({ ...partial.sections, bank: null, skills: null }, bank).toEqual({ ...mid.sections, bank: null, skills: null });
    }
    expect(testAccount('skiller', FETCHED_AT).sections.skills.value).toEqual(testAccount('mid', FETCHED_AT).sections.skills.value);
    const low = testAccount('skiller-low', FETCHED_AT).sections.skills.value;
    expect([low.mining.level, low.attack.level, low.woodcutting.level, low.strength.level]).toEqual([45, 30, 70, 80]);
  });

  it('smoke profile: testAccount takes a Slayer section, its source, a diaries section and quests to leave open; without them it answers as before', () => {
    const plain = testAccount('mid', FETCHED_AT);
    expect(testAccount('mid', FETCHED_AT, {})).toEqual(plain);
    expect(testAccount('mid', FETCHED_AT, { slayer: null, slayerSource: 'exporter', diaries: undefined, openQuests: [] })).toEqual(plain);

    // A task as the RuneLite config holds one: no boss, no master, and nothing known of the unlocks.
    const task = {
      task: 'Blue dragons', amount: 87, initialAmount: 130, location: null, points: 120, streak: 14, bossName: null, master: null, unlocks: null, autoKill: null,
    };
    const diaries = { 'Kourend & Kebos': { easy: true, medium: true, hard: true, elite: true } };
    const partial = testAccount('mid', FETCHED_AT, { slayer: task, slayerSource: 'runelite', diaries, openQuests: ['A Porcine of Interest'] });

    expect(Object.keys(partial.sections)).toEqual(['bank', 'skills', 'quests', 'slayer', 'diaries']);
    expect(partial.sections.slayer).toEqual({ value: task, at: FETCHED_AT, source: 'runelite' });
    expect(partial.sections.diaries).toEqual({ value: diaries, at: FETCHED_AT, source: 'exporter' });
    // The quest of stage 2a stays open, and the one asked for is open besides.
    const open = Object.entries(partial.sections.quests.value).filter(([, state]) => state !== 'FINISHED');
    expect(open).toEqual([['A Porcine of Interest', 'NOT_STARTED'], ['Desert Treasure II - The Fallen Empire', 'NOT_STARTED']]);
    expect(Object.keys(partial.sections.quests.value)).toEqual(Object.keys(plain.sections.quests.value));
    // Nothing else moved.
    for (const name of ['bank', 'skills']) expect(partial.sections[name]).toEqual(plain.sections[name]);
    expect(partial).toMatchObject({ rsn: 'Test Main', mode: 'main', modeSource: 'exporter' });

    // A quest the fixtures do not list is still a quest the account has not started.
    const unlisted = testAccount('mid', FETCHED_AT, { openQuests: ['A Quest Of Tomorrow'] }).sections.quests.value;
    expect(unlisted['A Quest Of Tomorrow']).toBe('NOT_STARTED');
    expect(Object.keys(unlisted)).toHaveLength(Object.keys(plain.sections.quests.value).length + 1);

    // The account model takes every section as it is given: a task from the RuneLite config on
    // an account that has no other.
    const { account } = applyPartial(emptyAccount('rsn:test main', 'Test Main'), partial, FETCHED_AT);
    expect(sectionValue(account, 'slayer')).toEqual(task);
    expect(account.sections.slayer.source).toBe('runelite');
    expect(sectionValue(account, 'diaries')).toEqual(diaries);

    // A source the account model would not store for the section is refused here.
    expect(() => testAccount('mid', FETCHED_AT, { slayerSource: 'hiscores' })).toThrow('the Slayer section cannot come from "hiscores"');
  });

  it("smoke profile: testAccount with progress 'none' is today's account; 'full' adds diaries and ca with tasks; 'tiersOnly' ca without tasks", () => {
    const TIERS = ['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster'];
    const rowsOf = (tier) => progress.caRows().filter((row) => row.tier === tier);
    for (const bank of ['early', 'mid', 'late', 'edge']) {
      const plain = testAccount(bank, FETCHED_AT);
      expect(testAccount(bank, FETCHED_AT, { progress: 'none' }), bank).toEqual(plain);
      expect(Object.keys(plain.sections), bank).toEqual(['bank', 'skills', 'quests', 'slayer']);

      const sections = progress.progressSections(bank);
      const full = testAccount(bank, FETCHED_AT, { progress: 'full' });
      expect(Object.keys(full.sections), bank).toEqual(['bank', 'skills', 'quests', 'slayer', 'diaries', 'ca']);
      expect(full.sections.diaries, bank).toEqual({ value: sections.diaries, at: FETCHED_AT, source: 'exporter' });
      // Each tier as the exporter writes one: its name, the tasks done, the tasks it holds and,
      // with the task list on, every task of the tier with whether it is done.
      const ca = full.sections.ca;
      expect([ca.at, ca.source], bank).toEqual([FETCHED_AT, 'exporter']);
      expect(ca.value.tiers.map((tier) => tier.name), bank).toEqual(TIERS);
      for (const tier of ca.value.tiers) {
        const done = new Set(sections.caDone[tier.name]);
        expect(tier.completed, `${bank} ${tier.name}`).toBe(done.size);
        expect(tier.total, `${bank} ${tier.name}`).toBe(rowsOf(tier.name).length);
        expect(tier.tasks, `${bank} ${tier.name}`).toEqual(rowsOf(tier.name).map((row) => ({ id: row.id, name: row.name, completed: done.has(row.id) })));
      }
      // The quests of sections.json are open besides the profile's one; nothing else moved.
      const open = Object.entries(full.sections.quests.value).filter(([, state]) => state !== 'FINISHED').map(([name]) => name).sort();
      expect(open, bank).toEqual([...sections.openQuests, 'Desert Treasure II - The Fallen Empire'].sort());
      for (const name of ['bank', 'skills', 'slayer']) expect(full.sections[name], `${bank} ${name}`).toEqual(plain.sections[name]);

      const tiersOnly = testAccount(bank, FETCHED_AT, { progress: 'tiersOnly' });
      expect(tiersOnly.sections.ca.value.tiers, bank).toEqual(ca.value.tiers.map(({ tasks, ...tier }) => tier));
      expect({ ...tiersOnly.sections, ca: null }, bank).toEqual({ ...full.sections, ca: null });
    }
    // The counts of the mid bank, worked out from sections.json: Easy and Medium complete (41 and
    // 64 of the rows), 30 Hard tasks of 89.
    const mid = testAccount('mid', FETCHED_AT, { progress: 'full' }).sections.ca.value.tiers;
    expect(mid.map((tier) => [tier.completed, tier.total])).toEqual([[41, 41], [64, 64], [30, 89], [0, 166], [0, 173], [0, 122]]);
    // The edge bank leaves Monkey Madness II and Song of the Elves open.
    const edge = testAccount('edge', FETCHED_AT, { progress: 'full' }).sections.quests.value;
    expect([edge['Monkey Madness II'], edge['Song of the Elves']]).toEqual(['NOT_STARTED', 'NOT_STARTED']);
    // A diaries section given by hand outranks the one of sections.json; quests asked for are open too.
    const diaries = { Varrock: { easy: true, medium: false, hard: false, elite: false } };
    const both = testAccount('mid', FETCHED_AT, { progress: 'full', diaries, openQuests: ['A Porcine of Interest'] });
    expect(both.sections.diaries.value).toEqual(diaries);
    expect(both.sections.quests.value['A Porcine of Interest']).toBe('NOT_STARTED');
    // The account model stores the two sections as given.
    const { account } = applyPartial(emptyAccount('rsn:test main', 'Test Main'), testAccount('late', FETCHED_AT, { progress: 'full' }), FETCHED_AT);
    expect(sectionValue(account, 'ca').tiers.map((tier) => tier.completed)).toEqual([41, 64, 89, 166, 173, 40]);
    expect(sectionValue(account, 'diaries')).toEqual(progress.progressSections('late').diaries);

    expect(() => testAccount('mid', FETCHED_AT, { progress: 'all' })).toThrow('no progress form "all"; the forms are none, full, tiersOnly');
  });
});

describe('smoke profile', () => {
  it('writes the fifteen persisted datasets, one account and the settings', async () => {
    const before = Date.now();
    const made = await buildSmokeProfile(dir);

    // The fifteen datasets of DATASETS, the quest list, and travel-pages with the pages of
    // TRAVEL_STAND_INS.
    expect(made).toEqual({ accountId: 'rsn:test main', datasets: onDisk(ALL) });
    expect((await readdir(dir)).sort()).toEqual(['.runelite', 'accounts', 'answers', 'gear-use', 'market', 'portfolio', 'settings.json', 'trades', 'wiki-cache']);

    expect((await readdir(path.join(dir, 'wiki-cache'))).sort()).toEqual(onDisk(ALL).map((name) => `${name}.json`).sort());
    for (const name of onDisk(ALL)) {
      const file = await readJsonFile('wiki-cache', `${name}.json`);
      expect(Object.keys(file).sort(), name).toEqual(['fetchedAt', 'value']);
      expect(file.fetchedAt, name).toBeGreaterThanOrEqual(before);
    }

    // One account file, which the app's own store reads back.
    expect(await readdir(path.join(dir, 'accounts'))).toHaveLength(1);
    const store = createAccountStore(path.join(dir, 'accounts'));
    await store.load();
    const [account] = store.list();
    expect(store.list()).toHaveLength(1);
    expect(account).toMatchObject({ id: 'rsn:test main', rsn: 'Test Main', mode: 'main' });
    expect(sectionValue(account, 'bank').items).toEqual(fx.bank('skiller'));
    expect(Object.keys(account.sections).sort()).toEqual(['bank', 'ca', 'diaries', 'quests', 'skills', 'slayer']);

    // The settings select it, and are settings the app accepts as they are.
    const settings = createSettings(path.join(dir, 'settings.json'));
    expect((await settings.load()).selectedAccountId).toBe('rsn:test main');
    expect(await readJsonFile('settings.json')).toEqual(settings.get());
  });

  // Its snapshot says no place, so nothing that is seen in the run would settle it, and without prices half of a run has nothing to show.
  it('smoke profile: the account plays the main game, as its player said', async () => {
    const { accountId } = await buildSmokeProfile(dir);
    const { markets } = await profileServices(dir);
    expect(markets.held(accountId).periods).toEqual([expect.objectContaining({ market: 'main', basis: 'player' })]);
    markets.close();
  });

  // The other market: no price anywhere, and every page still has something to say.
  it('smoke profile: the seeded run of a character of Hardcore Worlds finds the reason where the prices would be', async () => {
    const { accountId } = await buildSmokeProfile(dir, { market: 'hardcore' });
    const { engines, sync, settings, markets, fetchImpl } = await profileServices(dir);
    fetchImpl.mockImplementation((url) => profileAnswer(dir, url));
    expect(markets.held(accountId).periods).toEqual([expect.objectContaining({ market: 'hardcore', basis: 'player' })]);

    expect(await seededRunProblems({ sync, engines, settings, market: 'hardcore' })).toEqual([]);
    const { noPrices, totals } = await engines.portfolio.view(accountId);
    expect(noPrices).toMatchObject({ market: 'hardcore' });
    expect(totals).toMatchObject({ value: null, paid: null, worth: null });
    // Held to what a character of the main game has, it fails at every place the prices would be.
    const problems = await seededRunProblems({ sync, engines, settings });
    expect(problems).toEqual(expect.arrayContaining([
      'the boss list says that the account plays "hardcore", not "main"',
      'the portfolio says that the account plays "hardcore", not "main"',
      expect.stringMatching(/^the Wilderness boss ".+" has no figure in bank mode$/),
    ]));
    markets.close();
  });

  it('smoke profile: brings the averaged prices as answers the app takes, so that GE Trading lists flips and recommends one', async () => {
    const { accountId } = await buildSmokeProfile(dir);
    const { engines, fetchImpl } = await profileServices(dir);
    fetchImpl.mockImplementation((url) => profileAnswer(dir, url));

    const view = await engines.geTrading(accountId);
    expect(view.averages).toMatchObject({ stale: false, failed: false });
    expect(view.volumes.fetchedAt).not.toBeNull();
    expect(view.rows.length).toBeGreaterThan(0);
    // The histories come with it, so that one is recommended too.
    await vi.waitFor(async () => expect((await engines.geTrading(accountId)).best.state).toBe('ready'));
    const { best, alternatives } = (await engines.geTrading(accountId)).best;
    expect(alternatives.map(({ id }) => id)).not.toContain(best.id);
  });

  it('smoke profile: the gear of the account has records of every kind, days of use and a snapshot of right now', async () => {
    await buildSmokeProfile(dir);
    const store = createAccountStore(path.join(dir, 'accounts'));
    await store.load();
    const [account] = store.list();
    const today = dayOf(Date.now());

    // What was typed, what was seen in the Grand Exchange and what was marked.
    const files = createPortfolioFiles({ dir });
    const { entries, offers, marks } = await files.book.get(account);
    expect(entries.map(({ side, itemId, quantity, price, day }) => [side, itemId, quantity, price, day])).toEqual([
      ['buy', 6585, 1, 2_400_000, addDays(today, -60)], ['buy', 6733, 1, 3_100_000, addDays(today, -50)], ['buy', 4151, 1, 1_650_000, null],
      ['buy', 11804, 1, 17_200_000, addDays(today, -70)], ['sell', 11804, 1, 18_400_000, addDays(today, -20)],
    ]);
    expect(offers).toMatchObject([{ itemId: 4712, side: 'buy', done: 1, spent: 1_284_500, state: 'finished', begun: true, inSlot: false }]);
    expect(marks).toEqual({ 4714: { keep: true, cost: null }, 11905: { keep: false, cost: 'drop' } });
    const { trades } = await createTrades({ dir: path.join(dir, 'trades') }).get(account);
    expect(trades).toMatchObject([{ itemId: 6737, name: 'Berserker ring', status: 'done', buys: [{ quantity: 1, price: 3_400_000 }], sells: [] }]);

    // Forty days up to yesterday, with a fight on every second one. The archers ring was in use on none of them and lay in the bank on
    // each, as Dharok's greataxe did once the whip was worn in its place.
    const use = await files.use.get(account);
    expect([use.days.length, use.days[0], use.days.at(-1)]).toEqual([40, addDays(today, -40), addDays(today, -1)]);
    expect(use.fights).toHaveLength(20);
    expect(use.items[6733]).toEqual({ first: addDays(today, -40), gone: null, banked: addDays(today, -40), worn: [], fight: [], carried: [] });
    expect([4718, 4151].map((id) => use.items[id].banked)).toEqual([addDays(today, -35), null]);
    expect(use.items[4151].worn).toHaveLength(35);

    // The snapshot as the plugin writes it: the same gear, some of it worn and carried, and an offer for more. It
    // names no skill, quest or task, so those of the account stay.
    const snapshot = parseExporterSnapshot(await readJsonFile('.runelite', 'account-data-exporter', 'Test Main.json'));
    expect(snapshot).toMatchObject({ ok: true, rsn: 'Test Main', loggedIn: true });
    expect(Object.keys(snapshot.partial.sections)).toEqual(['bank', 'inventory', 'equipment']);
    const owned = new Map();
    for (const { value } of Object.values(snapshot.partial.sections)) for (const { id, qty } of value.items) owned.set(id, (owned.get(id) ?? 0) + qty);
    expect(owned).toEqual(new Map(fx.bank('skiller').map(({ id, qty }) => [id, qty])));
    expect(snapshot.live).toMatchObject({ fighting: false, bankIsLive: true, leftOut: [], offers: [{ side: 'buy', itemId: 4724, done: 1 }] });
    expect(snapshot.live.worn).toContain(4151);
    expect(snapshot.live.setups.map(({ name }) => name)).toEqual([SMOKE_SAVED_SETUP]);
    // It is the save the days are of.
    const skills = Object.fromEntries(Object.entries(sectionValue(account, 'skills')).map(([name, { xp }]) => [name, xp]));
    const xp = Object.values(skills).reduce((sum, each) => sum + each, 0);
    expect(snapshot.live.xp).toBe(xp);
    expect(use.save).toEqual({ xp, day: addDays(today, -1), skills, other: null, otherDay: null });
  });

  it('smoke profile: brings invented prices of 30 days ago, and a year of them for the gear with a page of its own', async () => {
    await buildSmokeProfile(dir);
    // Any hour that is asked for gets the same answer, so it may not say which one it is of.
    const past = await readJsonFile('answers', '1h-past.json');
    expect(Object.keys(past)).toEqual(['data']);
    const now = (await readJsonFile('wiki-cache', 'prices.json')).value;
    const ids = Object.keys(past.data);
    expect(ids.length).toBeGreaterThan(100);
    // Each moved by its own part, by 20 % at most: 6585 is 25 past a multiple of 41 and so was 5 % up on now, 2,860,000 x 1.05.
    expect(6585 % 41).toBe(25);
    expect(past.data[6585]).toEqual({ avgHighPrice: 3_003_000, avgLowPrice: 2_992_500, highPriceVolume: 20, lowPriceVolume: 20 });
    expect(new Set(ids.map((id) => (past.data[id].avgHighPrice / now[id].high).toFixed(2))).size).toBeGreaterThan(20);

    const { data } = await readJsonFile('answers', 'timeseries-4718.json');
    expect(data).toHaveLength(365);
    expect(data[1].timestamp - data[0].timestamp).toBe(24 * 60 * 60);
    expect(new Set(data.map(({ avgHighPrice }) => avgHighPrice)).size).toBeGreaterThan(100);
  });

  it('smoke profile: the seeded run finds its gear on the Bank page', async () => {
    const { accountId } = await buildSmokeProfile(dir);
    const { engines, sync, settings, fetchImpl } = await profileServices(dir);
    fetchImpl.mockImplementation((url) => profileAnswer(dir, url));

    expect(await seededRunProblems({ sync, engines, settings })).toEqual([]);
    const view = await engines.portfolio.view(accountId);
    // Of the seven worth 1M or more what three cost is not known. The page's steps give the first of them a price and
    // take it back.
    expect(view.totals).toMatchObject({ high: 7, missing: 3 });
    expect(['toxic blowpipe', "dharok's greataxe", "ahrim's robeskirt"].map((key) => view.items[key].cost.known)).toEqual([0, 0, 0]);
    expect(view.look.map(({ key }) => key)).toEqual(["dharok's greataxe"]);
    // The snapshot is one more reading of the bank, and of the save the days are of.
    expect(view.items[SMOKE_GEAR.idle].use).toMatchObject({ bankedSince: addDays(view.today, -40), bankReads: 41 });
    expect(view.watch.otherSave).toBe(false);
    // Sold for 18,400,000 less 2 % tax, 368,000, after it was bought for 17,200,000.
    expect(view.past).toMatchObject([{ key: 'bandos godsword', realized: 832_000 }]);
    // Opening it asks for its price history, which the profile has: the steps of the page miss one that does not come.
    const { chart } = await engines.portfolio.item(accountId, 'toxic blowpipe');
    expect((await engines.geTradingSeries(accountId, chart.itemId, chart.lookback)).points.length).toBeGreaterThan(50);
    // A saved setup and the bosses speak for the whip.
    expect((await engines.portfolio.item(accountId, SMOKE_GEAR.worn)).saved).toEqual([SMOKE_SAVED_SETUP]);
  });

  it('smoke profile: the seeded account has diaries, ca with tasks and two fixture quests open', async () => {
    await buildSmokeProfile(dir);
    const store = createAccountStore(path.join(dir, 'accounts'));
    await store.load();
    const [account] = store.list();

    // The invented progress of the bank (sections.json), the mid bank's: its diaries, and its Combat Achievements
    // as the exporter writes them with the option "Combat achievement task list" on.
    expect(sectionValue(account, 'diaries')).toEqual(progress.progressSections('skiller').diaries);
    const { tiers } = sectionValue(account, 'ca');
    expect(tiers.map((tier) => [tier.name, tier.completed, tier.tasks.length])).toEqual([
      ['Easy', 41, 41], ['Medium', 64, 64], ['Hard', 30, 89], ['Elite', 0, 166], ['Master', 0, 173], ['Grandmaster', 0, 122],
    ]);
    // Every quest of the fixtures by the game's name, finished but the two the seeded run holds the
    // Quests tab to; no "Full guide" page, which is no quest.
    const quests = sectionValue(account, 'quests');
    expect(Object.entries(quests).filter(([, state]) => state !== 'FINISHED').map(([name]) => name).sort()).toEqual([...SMOKE_OPEN_QUESTS].sort());
    expect(Object.keys(quests).some((name) => name.endsWith('/Full guide'))).toBe(false);
    expect(quests['Recipe for Disaster - Evil Dave']).toBe('FINISHED');
    expect(quests['Recipe for Disaster/Freeing Evil Dave']).toBeUndefined();
    for (const name of SMOKE_OPEN_QUESTS) expect(progress.questRows().some((row) => row.page_name === name), name).toBe(true);

    // The engines of the profile answer the progress views as the seeded run holds them, with the
    // rules of Next steps (src/shared/progress/check.js) handed in as src/main/index.js hands them.
    const { engines, sync, settings, fetchImpl } = await profileServices(dir);
    fetchImpl.mockImplementation((url) => profileAnswer(dir, url));
    expect(await seededRunProblems({ sync, engines, settings, checkProgress })).toEqual([]);
    const combat = await engines.combat(account.id);
    expect(combat).toMatchObject({ points: SMOKE_CA_POINTS, tasksKnown: true });
  });

  it('smoke profile: the seeded account is on a Blue dragons task, and the profile holds the general Slayer page', async () => {
    const before = Date.now();
    await buildSmokeProfile(dir);

    const store = createAccountStore(path.join(dir, 'accounts'));
    await store.load();
    const [account] = store.list();
    // As the exporter writes a task that is on: its name for the task, what is left of the
    // amount, no master and no place.
    expect(sectionValue(account, 'slayer')).toEqual({
      task: 'Blue Dragons', amount: 87, initialAmount: 130, location: null, points: 0, streak: 0, bossName: null, master: null, unlocks: {}, autoKill: {},
    });
    expect(account.sections.slayer.source).toBe('exporter');
    expect(account.sections.slayer.at).toBeGreaterThanOrEqual(before);
    // The mid bank with the tools and outfits of skills in it, and the diaries of its invented progress.
    expect(sectionValue(account, 'bank').items).toEqual(fx.bank('skiller'));
    expect(sectionValue(account, 'diaries')).toEqual(progress.progressSections('skiller').diaries);

    // The gear pages of the cache: the thirteen golden pages, the five of the Slayer fixtures, the
    // six of the Wilderness fixtures, the skilling places and the stand-in for the wiki's own table of
    // Frost Dragons.
    const gear = (await readJsonFile('wiki-cache', 'gear-tables.json')).value;
    expect([...gear.order].sort()).toEqual([...fx.gearTitles(), ...fx.WILDERNESS_GOLDEN, ...fx.tables().skilling.places.map((place) => place.page), OWN_TABLE_STAND_IN.title].sort());
    expect(gear.pages['Slayer training']).toMatchObject({ title: 'Slayer training', aligned: true });
    expect(gear.pages['Slayer training'].tables.length).toBeGreaterThan(0);
    // The task page of the second smoke step (Trolls) is there with its text.
    const tasks = (await readJsonFile('wiki-cache', 'slayer-tasks.json')).value;
    expect(tasks.pages['Slayer task/Trolls'].content).toBe(fx.rawPage('Slayer task/Trolls').content);
    expect(tasks.pages['Slayer task/Banshees'].content).toBe(fx.taskPages().find((page) => page.title === 'Slayer task/Banshees').content);
  });

  it("smoke profile: the profile holds the travel pages of the seeded task's places and of the first boss", async () => {
    const { accountId } = await buildSmokeProfile(dir);

    // The profile's copy of travel-pages holds every stand-in once, each a place page of the travel
    // fixtures under its own title (an invented page: the answers of Q1 are not saved), as the
    // app's loader keeps a page: its travel section and its LocLines.
    const travel = (await readJsonFile('wiki-cache', 'travel-pages.json')).value;
    const titles = TRAVEL_STAND_INS.pages.map(([title]) => title);
    expect(new Set(titles).size).toBe(titles.length);
    expect([...travel.order].sort()).toEqual([...titles].sort());
    for (const [title, from] of TRAVEL_STAND_INS.pages) {
      const page = standInPlacePages().find((each) => each.title === from);
      expect(page, from).toBeDefined();
      expect(travel.pages[title], title).toEqual(travelEntry({ ...page, title }, [title]));
      expect(travel.pages[title].section, title).not.toBeNull();
    }
    // The list the app ships with names each of them: a place takes its route only from a page of it.
    const shipped = readTravelList();
    for (const title of titles) expect(shipped.places, title).toContain(title);

    // They are the places the seeded run opens: of the boss the Bosses view's smoke steps open (the
    // first row of the list with a setup outside the Wilderness) and of the Blue dragons task,
    // without a monster picked and with the first of its row "Killing", as the Slayer view's smoke
    // steps pick it.
    const { engines, fetchImpl } = await profileServices(dir);
    const first = (await engines.bosses(accountId)).rows.find((row) => row.hasSetup && row.wilderness === null);
    expect(first).toMatchObject({ key: 'vorkath', name: 'Vorkath' });
    expect(TRAVEL_STAND_INS.boss).toBe(first.key);
    const { task } = await engines.slayer(accountId);
    expect(task.monsters[0].page).toBe('Blue dragon');
    const views = [
      await engines.travel(accountId, { activityId: `boss:${first.key}` }),
      await engines.travel(accountId, { activityId: task.activityId }),
      await engines.travel(accountId, { activityId: task.activityId, monster: task.monsters[0].page }),
    ];
    expect([...new Set(views.flatMap(placesOf).map((place) => place.page))].sort()).toEqual([...titles].sort());
    // Vorkath's strategy page holds its way there under "Banking and transportation" (review of
    // 2026-10-15, finding 7), so Ungael, its one place, takes that route.
    expect(placesOf(views[0]).map((place) => place.page)).toEqual(['Ungael']);
    expect(placesOf(views[0])[0].route.source.page).toBe('Vorkath/Strategies');
    // Every place is drawn with a route, the boss's first place with its strategy page's and the
    // task's with that of their own pages, but Ungael, the first place of Vorkath, a boss offered as
    // a monster of the task, which takes Vorkath/Strategies' as on the boss's page (review of
    // 2026-10-15 after Q1, finding 7); and nothing is missing.
    for (const view of views) {
      expect(view.missing).toEqual([]);
      expect(view.lockedPlaces).toEqual([]);
      for (const place of routedPlaces(view)) {
        expect(place.route.empty, place.label).toBeNull();
        if (view !== views[0]) expect(place.route.source.page, place.label).toBe(place.page === 'Ungael' ? 'Vorkath/Strategies' : place.page);
      }
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('the engines find a boss with a setup in it, and the Slayer task with its setup', async () => {
    const { accountId } = await buildSmokeProfile(dir);

    // The app's own stores over the written folder, and a network that is not there but for the answers of the profile.
    const { engines, sync, store, settings, fetchImpl } = await profileServices(dir);
    fetchImpl.mockImplementation((url) => profileAnswer(dir, url));

    const list = await engines.bosses(accountId);
    expect(list.rows).toHaveLength(71);
    expect(list.errors).toBe(0);
    expect(list.missing).toEqual([]);
    expect(list.bank).toMatchObject({ known: true, source: 'exporter' });
    expect(list.rows.some((row) => row.hasSetup)).toBe(true);
    // The open quest locks a boss, so the list of the smoke run shows every kind of row.
    expect(new Set(list.rows.map((row) => row.state))).toEqual(new Set(['ready', 'caution', 'unknown', 'locked']));
    // Vorkath counts for the Blue dragons task (amendment 11.4), and its row says so.
    expect(list.rows.find((row) => row.key === 'vorkath').onTask).toBe(true);

    // The task the Slayer view shows: T2, its general setup, and Vorkath to choose.
    const view = await engines.slayer(accountId);
    expect(view).toMatchObject({ state: 'task', source: 'exporter', missing: [] });
    expect(view.task).toMatchObject({ name: 'Blue Dragons', amount: 87, initialAmount: 130, master: null, tier: 'T2', category: 'Blue Dragons', shown: 'slayer:blue dragons', canLag: false });
    expect(view.task.choices.map((choice) => choice.id)).toEqual(['generic', 'boss:vorkath']);

    // What the main process of a seeded run asks of it finds nothing, and the mode is put back.
    expect(await seededRunProblems({ sync, engines, settings })).toEqual([]);
    expect(settings.get().setupMode).toBe('bank');

    // Getting there of the boss and of the task with its first monster picked, as the run asks for
    // them, holds against the check of the dry run (plan task 8), which reads the table of transport
    // methods and the item rows itself and asks the route code for nothing but the view: a method
    // shown as met is open, nothing the ways name is dropped, every place is one of the data.
    const values = Object.fromEntries(await Promise.all(onDisk(ALL).map(async (name) => [name, (await readJsonFile('wiki-cache', `${name}.json`)).value])));
    const data = { ...travelCheckData(appTables(), values, { entries: slayerEntriesOf(values, appTables()) }), account: store.get(accountId), area: null };
    const first = list.rows.find((row) => row.hasSetup && row.wilderness === null);
    const shown = [
      await engines.travel(accountId, { activityId: `boss:${first.key}` }),
      await engines.travel(accountId, { activityId: view.task.activityId, monster: view.task.monsters[0].page }),
    ];
    for (const travel of shown) {
      const checked = travelCheck(travel, data);
      expect(checked.problems, travel.subject.id).toEqual([]);
      expect(Object.values(checked.faults).every((count) => count === 0)).toBe(true);
      // Both have a way on the page of a place the profile holds.
      expect(checked.pages.length).toBeGreaterThan(0);
    }
    // Every dataset was fresh in the cache: nothing was asked for but the prices of 30 days ago.
    expect(fetchImpl.mock.calls).toHaveLength(3);
    expect(fetchImpl.mock.calls.every(isPastHour)).toBe(true);
  });

  it('smoke profile: the profile holds the six Wilderness pages, and its first Wilderness boss is picked for risk', async () => {
    // The six gear pages of the Wilderness fixtures whole, with their bucket rows; the fixtures the
    // dry run's tests seed from (fixtureRaw) do not hold them.
    const raw = profileRaw();
    for (const title of fx.WILDERNESS_GOLDEN) {
      expect(raw.pages.get(title), title).toEqual(fx.wildernessRawPage(title));
      expect(raw.bucketRows.filter((row) => row.page_name === title), title).toEqual(fx.wildernessBucketRows(title));
      expect(fixtureRaw().pages.has(title), title).toBe(false);
    }
    expect(withWildernessPages(fixtureRaw()).pages.size).toBe(fixtureRaw().pages.size + 6);

    const { accountId } = await buildSmokeProfile(dir);
    const gear = (await readJsonFile('wiki-cache', 'gear-tables.json')).value;
    for (const title of fx.WILDERNESS_GOLDEN) expect(gear.pages[title], title).toMatchObject({ title, aligned: true });

    // The six bosses have a setup and a zone in the list; the first of them is what the run opens.
    const { engines, settings, store, fetchImpl } = await profileServices(dir);
    const list = await engines.bosses(accountId);
    const zoned = list.rows.filter((row) => row.hasSetup && row.wilderness !== null);
    expect(zoned.map((row) => row.key).sort()).toEqual(['callisto', 'calvarion', 'chaos-elemental', 'crazy-archaeologist', 'king-black-dragon', 'vetion']);
    const [first] = zoned;
    // With the bank and the prices of the profile the setup is picked for risk with a figure,
    // and in Recommended every alternative that names an item or a group says what it costs to
    // lose; the check of the dry run finds nothing in either.
    const values = Object.fromEntries(await Promise.all(onDisk(ALL).map(async (name) => [name, (await readJsonFile('wiki-cache', `${name}.json`)).value])));
    const data = wildernessCheckData(appTables(), values);
    for (const mode of ['bank', 'recommended']) {
      await settings.set({ setupMode: mode });
      const view = await engines.setup(accountId, { activityId: `boss:${first.key}`, variantId: null, onTask: false, monster: null });
      expect(view.result.risk, mode).toMatchObject({ zone: first.wilderness.zone, kept: 3, limit: 25000, on: true, active: mode === 'bank' });
      if (mode === 'bank') expect(typeof view.result.risk.total).toBe('number');
      const checked = wildernessCheck(view, settings.get(), data, { zone: first.wilderness.zone, account: store.get(accountId) });
      expect(checked.problems, mode).toEqual([]);
    }
    await settings.set({ setupMode: 'bank' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('smoke profile: the profile holds the gear pages of Skilling, and the skills the run opens have open places with a setup', async () => {
    // The pages of the skilling places whole, with their bucket rows; the fixtures the dry run's tests seed
    // from (fixtureRaw) do not hold them. The pages of the skilling bosses are left out: the first boss of
    // the list stays the one whose travel page the profile holds.
    const raw = profileRaw();
    const places = fx.tables().skilling.places.map((place) => place.page);
    expect(places).toHaveLength(19);
    for (const title of places) {
      expect(raw.pages.get(title), title).toEqual(fx.skillingRawPage(title));
      expect(raw.bucketRows.filter((row) => row.page_name === title), title).toEqual(fx.skillingBucketRows(title));
      expect(fixtureRaw().pages.has(title), title).toBe(false);
    }
    expect(withSkillingPages(fixtureRaw()).pages.size).toBe(fixtureRaw().pages.size + places.length);
    for (const title of fx.SKILLING_GOLDEN.filter((each) => !places.includes(each))) expect(raw.pages.has(title), title).toBe(false);

    const { accountId } = await buildSmokeProfile(dir);
    const { engines, settings, fetchImpl } = await profileServices(dir);
    const { skills } = await engines.skills(accountId);
    expect(skills).toHaveLength(SMOKE_SKILL_COUNT);
    // The run opens three skills and, of the first two with one, the first place open to the account.
    const open = [];
    for (const key of ['mining', 'woodcutting', 'cooking']) {
      const { choices } = await engines.skill(accountId, key);
      const place = choices.find((choice) => choice.kind === 'place' && choice.state === 'open');
      if (place !== undefined) open.push(place.activityId);
    }
    expect(open.length).toBeGreaterThanOrEqual(2);
    for (const activityId of open) {
      for (const mode of ['bank', 'recommended']) {
        await settings.set({ setupMode: mode });
        expect((await engines.setup(accountId, { activityId })).result, `${activityId} ${mode}`).toMatchObject({ mode });
      }
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("smoke profile: a Frost Dragons task opens on the stand-in for the wiki's own table of the task", async () => {
    // The Basilisk Knight's page under the title of the Frost dragon's, with its bucket rows; the
    // fixtures and the dry run over them do not hold it.
    expect(OWN_TABLE_STAND_IN).toEqual({ title: 'Frost dragon/Strategies', from: 'Basilisk Knight/Strategies' });
    const raw = profileRaw();
    expect(raw.pages.get('Frost dragon/Strategies')).toEqual({ ...fx.slayerRawPage('Basilisk Knight/Strategies'), title: 'Frost dragon/Strategies' });
    expect(raw.bucketRows.filter((row) => row.page_name === 'Frost dragon/Strategies')).toHaveLength(fx.slayerBucketRows('Basilisk Knight/Strategies').length);
    expect(fixtureRaw().pages.has('Frost dragon/Strategies')).toBe(false);
    const page = (await datasetValues(raw, { slices: true, now: FETCHED_AT }))['gear-tables'].pages['Frost dragon/Strategies'];
    expect(page).toMatchObject({ title: 'Frost dragon/Strategies', aligned: true });

    const { accountId } = await buildSmokeProfile(dir);
    const datasets = createDatasets({
      http: createHttp({ fetchImpl: async () => { throw new Error('the network is switched off'); }, userAgent: 'GearScape/test' }),
      cache: createCache(path.join(dir, 'wiki-cache')),
      defs: appDefinitions(),
    });
    const store = createAccountStore(path.join(dir, 'accounts'));
    await store.load();
    const settings = createSettings(path.join(dir, 'settings.json'));
    await settings.load();
    const engines = createEngines({ gate: mainGate(datasets), store, settings, tables: fx.tables() });
    const task = { task: 'Frost Dragons', amount: 40, initialAmount: 60, location: null, points: 0, streak: 0, bossName: null, master: null, unlocks: {}, autoKill: {} };
    await store.apply({ rsn: 'Test Main', sections: { slayer: { value: task, source: 'exporter', at: Date.now() } } });

    const view = await engines.slayer(accountId);
    expect(view.task).toMatchObject({ name: 'Frost Dragons', tier: 'T2', activityId: 'slayer:frost dragons', opens: 'monster:frost-dragon', shown: 'monster:frost-dragon' });
    expect(view.task.choices.map((choice) => choice.id)).toEqual(['generic', 'monster:frost-dragon']);
    const own = await engines.setup(accountId, { activityId: view.task.shown });
    expect(own.activity).toMatchObject({ id: 'monster:frost-dragon', kind: 'monster', title: 'Frost dragon' });
    expect(own.result.notes.map((note) => note.code)).not.toContain('VARIANT_GENERIC');
  });
});

// How scripts/smoke.mjs reads the output of a pass and sums the passes up.
describe('smoke script', () => {
  it('finds the verdict line of the app in its output', () => {
    expect(passVerdict('SMOKE OK (images 12, outbound 0)')).toBe('SMOKE OK (images 12, outbound 0)');
    expect(passVerdict('  SMOKE OK (images 0, outbound 0)  ')).toBe('SMOKE OK (images 0, outbound 0)');
    expect(passVerdict('SMOKE OK')).toBe('SMOKE OK');
    expect(passVerdict('SMOKE FAIL: no item icon was asked for')).toBe('SMOKE FAIL: no item icon was asked for');
    expect(passVerdict('App threw an error during load')).toBe('SMOKE FAIL: the main process threw while loading');
  });

  it('takes no other line for a verdict', () => {
    expect(passVerdict('webpack compiled successfully')).toBeNull();
    expect(passVerdict('SMOKE OKAY')).toBeNull();
    expect(passVerdict('the run printed SMOKE OK (images 1, outbound 0)')).toBeNull();
    expect(passVerdict('[fresh] SMOKE OK (images 0, outbound 0)')).toBeNull();
    expect(passVerdict('')).toBeNull();
  });

  it('is SMOKE OK only when every pass is', () => {
    const fresh = { name: 'fresh', verdict: 'SMOKE OK (images 0, outbound 0)' };
    const seeded = { name: 'seeded', verdict: 'SMOKE OK (images 31, outbound 0)' };
    const failed = { name: 'seeded', verdict: 'SMOKE FAIL: no item icon was asked for' };

    expect(smokeSummary([fresh, seeded])).toBe('SMOKE OK');
    expect(smokeSummary([fresh, failed])).toBe('SMOKE FAIL: [seeded] no item icon was asked for');
    expect(smokeSummary([{ name: 'fresh', verdict: 'SMOKE FAIL: console error: x' }, failed])).toBe(
      'SMOKE FAIL: [fresh] console error: x; [seeded] no item icon was asked for',
    );
    // Without a pass nothing was proven.
    expect(smokeSummary([])).toBe('SMOKE FAIL: no pass was run');
  });
});
