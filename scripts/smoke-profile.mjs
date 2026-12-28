// Builds the profile of the seeded smoke pass (scripts/smoke.mjs): a userData folder that
// holds a dataset cache, one account with the records of its gear (smoke-gear.mjs) and settings that
// select it, all made from the test fixtures. Started on a copy of it, the app shows a bank with what was
// paid for it, a boss list, a Slayer task, setups, the Skilling page and Getting there without asking
// anyone for anything. Its gear pages are
// those of the fixtures, the six of the Wilderness fixtures (withWildernessPages) and those of the
// skilling places (withSkillingPages) among them, and one stand-in
// (OWN_TABLE_STAND_IN); its travel pages are stand-ins as well
// (TRAVEL_STAND_INS). No real account is involved: the account is
// "Test Main" with one of the synthetic banks of the fixtures and an invented Slayer task.
//
//   node scripts/smoke-profile.mjs <dir>     writes the profile into <dir>
//
// The datasets are written by the functions the dry run seeds its cache with
// (scripts/data/seed-cache.mjs), the account by the app's account store and the settings by
// its settings store, so every file has the shape the app itself would have left.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSettings } from '../src/main/settings.js';
import { SMOKE_OPEN_QUESTS } from '../src/main/smoke.js';
import { createAccountStore } from '../src/main/sync/accountStore.js';
import { SECTION_SOURCES } from '../src/shared/account.js';
import { SKILL_KEYS, xpForLevel } from '../src/shared/skills.js';
import { shortlist } from '../src/shared/trading/best.js';
import { TRADING_DEFAULTS } from '../src/shared/trading/prefs.js';
import { rankOpportunities } from '../src/shared/trading/signals.js';
import * as progressData from '../test/shared/progress/data.js';
import * as fx from '../test/shared/setup/data.js';
import { standInPlacePages } from '../test/shared/travel/data.js';
import { datasetValues, readQuestNames, writeDatasetCache } from './data/seed-cache.mjs';
import { writeGear } from './smoke-gear.mjs';

// The levels each bank was put together for, as its description in banks.json states them.
// `base` is every skill the description does not name. The bank `edge` is a set of edge cases
// and no account; it gets the levels of the mid bank. The banks `void` and `sets` of the set
// alternative plan (5.2) stand at the levels of the late and the mid bank, and `skiller` of the stage
// 3b part 2 plan (section 8) at those of the mid bank; `skiller-low` is it with a Mining and an
// Attack level its Dragon pickaxe asks more than.
const MID_LEVELS = { base: 70, attack: 80, strength: 80, defence: 80, hitpoints: 80, ranged: 85, magic: 80, prayer: 70, slayer: 80 };
const LATE_LEVELS = { base: 99 };
const LEVELS = {
  early: { base: 50, attack: 60, strength: 60, defence: 60, hitpoints: 60, ranged: 60, magic: 55, prayer: 43, slayer: 30 },
  mid: MID_LEVELS,
  late: LATE_LEVELS,
  edge: MID_LEVELS,
  void: LATE_LEVELS,
  sets: MID_LEVELS,
  skiller: MID_LEVELS,
  'skiller-low': { ...MID_LEVELS, attack: 30, mining: 45 },
};

// One quest is left open, so that the boss list has rows a requirement locks.
const OPEN_QUEST = 'Desert Treasure II - The Fallen Empire';

// The Slayer task the seeded account is on, as the exporter writes a task that is on: its own
// name for the task, 87 of 130 left, no master and no place. Blue dragons is a T2 task with a row
// of the required items (the one against dragonfire): the real app then draws the general
// tables with their badge, Vorkath to choose, a locked shield, a required line and the default
// list of what to bring, which are the paths of most tasks. The two steps of the seeded smoke
// run go on from here to a Banshees and a Trolls task (src/main/smoke.js).
export const SMOKE_SLAYER_TASK = Object.freeze({
  task: 'Blue Dragons', amount: 87, initialAmount: 130, location: null, points: 0, streak: 0, bossName: null, master: null, unlocks: {}, autoKill: {},
});

// A stand-in for the wiki's own table of a task, on which the task opens (the ruling on question
// Q3, section 12 of the stage 3a plan). The fixtures hold the monster rows of Frost Dragons, whose
// one monster page has a strategy page of its own on the wiki, but not that page: the Basilisk
// Knight's page of the Slayer fixtures stands in for it under its title, with its bucket rows, as
// the tests of the catalogue and the engines let a page of the fixtures stand in (pageAs). On the
// profile a Frost Dragons task opens on "Frost dragon: wiki setup", with the general setup one
// choice away; the gear on that page is the Basilisk Knight's. The task of the profile and of the
// steps of the smoke run is another, so nothing the run counts changes for it; it is there for a
// look at the app on the profile (the screenshots of a pass over the UI).
export const OWN_TABLE_STAND_IN = Object.freeze({ title: 'Frost dragon/Strategies', from: 'Basilisk Knight/Strategies' });

// The travel pages of Getting there on the profile (Getting there plan, task 9): the page of every
// place the seeded run opens. `boss` is the boss the Bosses view's smoke steps open, the first row
// of the list with a setup outside the Wilderness: Vorkath. Its strategy page has no travel section of the plan's D1
// (as planned; since the review of 2026-10-15 its "Banking and transportation" is read, and gives
// the route of Ungael, its one place, which the profile still holds). The other
// places are those of the Blue dragons task's table, Ungael among them (the row of Vorkath). The
// answers of question Q1 of that plan are not saved, so the fixtures hold no page of these places:
// each place takes one of the three place pages written for the tests (test/fixtures/travel,
// invented titles) under its own title, as OWN_TABLE_STAND_IN lets a gear page stand in. A page's
// opening words still name the invented place it was written for. [title, the fixture page]
export const TRAVEL_STAND_INS = Object.freeze({
  boss: 'vorkath',
  pages: Object.freeze([
    ['Ungael', 'Test Dungeon'],
    ['Catacombs of Kourend', 'Test Cave'],
    ['Corsair Cove Dungeon', 'Test Tower'],
    ['Dragon Nest', 'Test Dungeon'],
    ["Heroes' Guild", 'Test Cave'],
    ['Isle of Souls Dungeon', 'Test Tower'],
    ['Ogre Enclave', 'Test Dungeon'],
    ['Ruins of Tapoyauik', 'Test Cave'],
    ['Taverley Dungeon', 'Test Tower'],
  ].map((pair) => Object.freeze(pair))),
});

// The fixtures in the shape scripts/data/saved.mjs hands the saved data over in: what
// datasetValues() takes. The gear pages are the thirteen golden pages and the five gear pages of
// the Slayer fixtures, the wiki's general Slayer setup ("Slayer training") among them. The
// fixtures hold no file of the calculator's monsters. Of the 85 Slayer task pages the wiki lists
// they hold eight whole, and two more among the gear pages (Trolls and Kurasks). The Combat
// Achievement rows are the whole bucket with every field (the progress fixtures), and the progress
// datasets are made of the progress fixtures: the quest rows, the quest list, the globals and the
// pages of R1 the fixtures hold (four diary pages, the guide, its notable unlocks and the Combat
// Achievements page) with the completion page among them.
export function fixtureRaw() {
  return {
    pages: new Map([...fx.GOLDEN.map((title) => [title, fx.rawPage(title)]), ...fx.SLAYER_GOLDEN.map((title) => [title, fx.slayerRawPage(title)])]),
    taskTitles: fx.taskList(),
    taskPages: new Map(fx.taskPages().map((page) => [page.title, page])),
    bucketRows: [...fx.rawBucketRows(), ...fx.slayerBucketRows()],
    itemRows: fx.rawItemRows(),
    monsterRows: fx.rawMonsterRows(),
    equipment: fx.equipment(),
    aliases: fx.aliases(),
    mapping: fx.rawMapping(),
    latest: fx.rawLatest(),
    dpsMonsters: null,
    bossWikitext: fx.bossWikitext(),
    ladderWikitext: fx.ladderWikitext(),
    moneyMaking: fx.rawMoneyMaking(),
    combatAchievements: progressData.caRows(),
    questRowsFull: progressData.questRows(),
    questListHtml: progressData.questListHtml(),
    globals: progressData.globals(),
    progressPages: new Map([
      ...progressData.DIARY_FIXTURES.map(progressData.diaryPage), progressData.guidePage(), progressData.unlocksPage(), progressData.caPage(), progressData.caCompletion(),
    ].map((page) => [page.title, page])),
  };
}

// → what one sync of the Account Data Exporter would hand the account store for the account
// "Test Main": the bank 'early', 'mid', 'late', 'edge', 'void', 'sets', 'skiller' or 'skiller-low',
// the levels that bank stands for, every quest of the fixtures finished but one, and a Slayer section without a task. Every
// section is dated `at`.
// The third argument is what a run of the dry run varies (scripts/dry-run.mjs); without it the
// account is the one above.
//   slayer: the value of the Slayer section; null for the section without a task.
//   slayerSource: where that section came from: 'exporter', or 'runelite' for a task as the
//     RuneLite config holds one.
//   diaries: the value of a diaries section; undefined for an account without one.
//   openQuests: quests to leave open besides the one above; a name the fixtures do not list is
//     added to the quests.
//   progress: what the exporter says of the account's progress (stage 3b part 1 plan, 5.2), from
//     the invented progress of the bank (test/fixtures/progress/sections.json):
//     'none'       nothing: the account above
//     'full'       its diaries section, a ca section as the exporter writes one with the option
//                  "Combat achievement task list" on (every task of the Combat Achievement rows of
//                  the fixtures under its tier, done where sections.json names its id), and its
//                  open quests left open as well
//     'tiersOnly'  as 'full', the ca section without the task lists
//     A diaries value given above outranks the one of sections.json.
//   questNames: quest-names.json; given, the quests are named as the exporter names them, by the
//     game's names (the stage 3b part 1 plan, D28): a part of Recipe for Disaster by its name in
//     RuneLite's list, and no page "Recipe for Disaster/Full guide", which is no quest. Left out,
//     they are named by the wiki's pages, as the fixtures list them.
export const PROGRESS_FORMS = Object.freeze(['none', 'full', 'tiersOnly']);
const CA_TIERS = ['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster'];

// → the value of a ca section of the bank's invented progress, with or without the task lists.
function caSection(bankName, withTasks) {
  const { caDone } = progressData.progressSections(bankName);
  return {
    tiers: CA_TIERS.map((name) => {
      const done = new Set(caDone[name]);
      const rows = progressData.caRows().filter((row) => row.tier === name);
      const tier = { name, completed: done.size, total: rows.length };
      return withTasks ? { ...tier, tasks: rows.map((row) => ({ id: row.id, name: row.name, completed: done.has(row.id) })) } : tier;
    }),
  };
}

// questNames: quest-names.json, or null. → (name) → the game's name of a quest of the fixtures, or
// null for a page that is no quest.
function gameNamer(questNames) {
  if (questNames === null) return (name) => name;
  const games = new Map((questNames?.rows ?? []).map((row) => [row.page, row.game]));
  return (name) => (/\/Full guide$/.test(name) ? null : games.get(name) ?? name);
}

export function testAccount(bankName, at, { slayer = null, slayerSource = 'exporter', diaries = undefined, openQuests = [], progress = 'none', questNames = null } = {}) {
  const { base, ...named } = LEVELS[bankName] ?? {};
  if (base === undefined) throw new Error(`no bank "${bankName}"; the banks are ${Object.keys(LEVELS).join(', ')}`);
  if (!SECTION_SOURCES.slayer.includes(slayerSource)) throw new Error(`the Slayer section cannot come from "${slayerSource}"`);
  if (!PROGRESS_FORMS.includes(progress)) throw new Error(`no progress form "${progress}"; the forms are ${PROGRESS_FORMS.join(', ')}`);

  const invented = progress === 'none' ? null : progressData.progressSections(bankName);
  const levelOf = (skill) => named[skill] ?? base;
  const leftOpen = [...openQuests, ...(invented?.openQuests ?? []).filter((name) => !openQuests.includes(name))];
  const open = new Set([OPEN_QUEST, ...leftOpen]);
  const diariesValue = diaries ?? invented?.diaries;
  const gameOf = gameNamer(questNames);
  const values = {
    bank: { items: fx.bank(bankName).map(({ id, qty }) => ({ id, qty })) },
    skills: Object.fromEntries(SKILL_KEYS.map((skill) => [skill, { level: levelOf(skill), xp: xpForLevel(levelOf(skill)), rank: null }])),
    quests: Object.fromEntries([...fx.questNames(), ...leftOpen]
      .filter((name) => gameOf(name) !== null)
      .map((name) => [gameOf(name), open.has(name) ? 'NOT_STARTED' : 'FINISHED'])),
    slayer: slayer ?? {
      task: null, amount: null, initialAmount: null, location: null, points: 0, streak: 0, bossName: null, master: null, unlocks: {}, autoKill: {},
    },
    ...(diariesValue === undefined ? {} : { diaries: structuredClone(diariesValue) }),
    ...(invented === null ? {} : { ca: caSection(bankName, progress === 'full') }),
  };
  const sourceOf = (name) => (name === 'slayer' ? slayerSource : 'exporter');
  return {
    rsn: 'Test Main',
    mode: 'main',
    modeSource: 'exporter',
    sections: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value, at, source: sourceOf(name) }])),
  };
}

// raw: the fixtures in the shape of fixtureRaw(). → the same with the six gear pages of the
// Wilderness fixtures among the gear pages, with their bucket rows (the Wilderness plan, D23):
// Vet'ion, Calvar'ion, Callisto, the Chaos Elemental, the Crazy archaeologist and the King Black
// Dragon then have a setup, picked for risk. The slices of the setup fixtures hold their items,
// prices and monster rows already. A new object; `raw` is not changed.
export function withWildernessPages(raw) {
  return {
    ...raw,
    pages: new Map([...raw.pages, ...fx.WILDERNESS_GOLDEN.map((title) => [title, fx.wildernessRawPage(title)])]),
    bucketRows: [...raw.bucketRows, ...fx.wildernessBucketRows()],
  };
}

// raw: as above. → the same with the pages of the nineteen skilling places among the gear pages, with
// their bucket rows (the stage 3b part 2 plan, task 4): the places of the Skilling page then have a
// setup. The strategy pages of the skilling bosses, which the fixtures hold as well, are left out: with
// them the first boss of the list is one the profile holds no travel page of. The slices hold the items
// and prices already. A new object; `raw` is not changed.
export function withSkillingPages(raw) {
  const titles = fx.tables().skilling.places.map((place) => place.page);
  return {
    ...raw,
    pages: new Map([...raw.pages, ...titles.map((title) => [title, fx.skillingRawPage(title)])]),
    bucketRows: [...raw.bucketRows, ...titles.flatMap((title) => fx.skillingBucketRows(title))],
  };
}

// fixtureRaw() with the stand-in above, the six Wilderness pages and the pages of the skilling places
// among the gear pages, and the travel pages of TRAVEL_STAND_INS as the saved pages of Q1 would be handed
// over: what the profile's cache is made of. The dataset travel-pages is then made by the app's loader asking for
// every title of the list the app ships with (src/shared/data/travel-pages.json), as a first
// download would; a title without a stand-in is a page the wiki does not have.
export function profileRaw() {
  const raw = withSkillingPages(withWildernessPages(fixtureRaw()));
  const { title, from } = OWN_TABLE_STAND_IN;
  const moved = (text) => (typeof text === 'string' && text.startsWith(from) ? `${title}${text.slice(from.length)}` : text);
  raw.pages.set(title, { ...fx.slayerRawPage(from), title });
  raw.bucketRows = [...raw.bucketRows, ...fx.slayerBucketRows(from).map((row) => ({ ...row, page_name: title, page_name_sub: moved(row.page_name_sub) }))];
  const places = new Map(standInPlacePages().map((page) => [page.title, page]));
  raw.travelPageTexts = new Map(TRAVEL_STAND_INS.pages.map(([place, page]) => {
    if (!places.has(page)) throw new Error(`no place page of the travel fixtures is called "${page}"`);
    return [place, { ...places.get(page), title: place }];
  }));
  return raw;
}

// How many items get a history: more than the app asks for at once, for the items that take the place
// of one the run starts a trade in.
const HISTORIES = 24;

// Writes the profile into `dir`: wiki-cache/<name>.json, fetched now, for every persisted dataset and
// for travel-pages (prices-5m and prices-1h are memory-only, so they are not seeded);
// answers/5m.json and answers/1h.json, what the app is given when it asks for those two (smokeAnswerFile),
// and answers/timeseries-<id>.json, the last 24 hours of the items most worth a check;
// accounts/<id>.json for "Test Main" with the bank 'skiller' (the mid bank with the
// tools and outfits of skills in it) on the Slayer task above, from the exporter, with the progress of
// that bank (its diaries, and its Combat Achievements with the task list) and the quests named as the exporter names them, every one finished but the two of
// SMOKE_OPEN_QUESTS (src/main/smoke.js, which a seeded run holds the Quests tab to); settings.json
// with that account selected; and the gear of that account: portfolio/, gear-use/, trades/, market/, a snapshot of the exporter
// under .runelite/ and the older prices among the answers (writeGear). market: where that account plays, the main game
// ('main') or Hardcore Worlds ('hardcore'), where it gets no prices. → { accountId, datasets: [name] }
export async function buildSmokeProfile(dir, { market = 'main' } = {}) {
  const now = Date.now();
  const values = await datasetValues(profileRaw(), { slices: true, now });
  // The saved prices with trades of right now: GE Trading trusts no old ones.
  const seconds = Math.floor(now / 1000);
  values.prices = Object.fromEntries(Object.entries(values.prices).map(([id, price]) => [id, { ...price, highTime: seconds, lowTime: seconds }]));
  const datasets = await writeDatasetCache(path.join(dir, 'wiki-cache'), values, now);
  // Every item trades at its latest prices, as often on both sides.
  const averages = Object.fromEntries(Object.entries(values.prices).map(([id, { high, low }]) => [id, { avgHighPrice: high, avgLowPrice: low, highPriceVolume: 500, lowPriceVolume: 500 }]));
  await mkdir(path.join(dir, 'answers'), { recursive: true });
  for (const name of ['5m', '1h']) await writeFile(path.join(dir, 'answers', `${name}.json`), JSON.stringify({ data: averages }));
  // A history that says the same all day long.
  const { rows } = rankOpportunities({ latest: values.prices, avg5m: averages, avg1h: averages, mapping: values.mapping, prefs: TRADING_DEFAULTS, now });
  for (const { id } of shortlist(rows, { size: HISTORIES })) {
    const data = Array.from({ length: 288 }, (_, i) => ({ timestamp: seconds - (287 - i) * 300, ...averages[id], highPriceVolume: 40, lowPriceVolume: 40 }));
    await writeFile(path.join(dir, 'answers', `timeseries-${id}.json`), JSON.stringify({ data }));
  }

  // A copy, so that the store holds no object of this module.
  const slayer = structuredClone(SMOKE_SLAYER_TASK);
  const openQuests = SMOKE_OPEN_QUESTS.filter((name) => name !== OPEN_QUEST);
  const seeded = testAccount('skiller', now, { slayer, progress: 'full', openQuests, questNames: readQuestNames() });
  const { account } = await createAccountStore(path.join(dir, 'accounts')).apply(seeded);
  await createSettings(path.join(dir, 'settings.json')).set({ selectedAccountId: account.id });
  await writeGear(dir, { account, equipment: values.equipment, aliases: values.aliases, prices: values.prices, now, market });
  return { accountId: account.id, datasets };
}

async function main([dir]) {
  if (typeof dir !== 'string' || dir === '' || dir.startsWith('--')) throw new Error('usage: node scripts/smoke-profile.mjs <dir>');
  const { datasets } = await buildSmokeProfile(dir);
  console.log(`smoke profile written to ${dir}: ${datasets.length} datasets, one account, settings`);
}

// Only when run as a script: scripts/smoke.mjs, the dry run and the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
