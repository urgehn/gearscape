// Where a boss or a Slayer task is, and the ways there for an account (Getting there, plan 5.5 and
// 5.6, D1, D12 to D17). The datasets are those of the fixtures: the Boss page and the boss
// catalogue of the Setup Advisor, the Slayer catalogue of 3a, the gear-table and task pages of
// both, and a travel-pages value of the place and monster pages written for the tests (Q1's
// default). Where no fixture entry has the shape a test needs, the test writes one and says so.
import { describe, expect, it } from 'vitest';
import { travelEntry } from '../../../src/main/wiki/travelPages.js';
import { ownedCounts, poolComplete } from '../../../src/shared/items/owned.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { SKILL_KEYS, xpForLevel } from '../../../src/shared/skills.js';
import { buildTravel, buildTravelShared, travelHint, wikiUrl } from '../../../src/shared/travel/travel.js';
import {
  FIXTURE_NOW,
  GOLDEN,
  SLAYER_GOLDEN,
  accountWith,
  bank,
  bossRows,
  catalogue,
  questNames,
  rawPage,
  slayerCatalogue,
  slayerRawPage,
  slayerTasksValue,
} from '../setup/data.js';
import { placePages, standInMonsterPages, standInPlacePages, strategyPages, transportTable, travelIndex, travelTaskPages } from './data.js';

// --- The datasets -------------------------------------------------------------------------------

const held = ({ title, revid, timestamp, content }) => ({ title, revid, timestamp, content, checkedAt: FIXTURE_NOW, stale: false });
// The gear tables: the sixteen pages of the travel fixtures, the golden pages and those of the
// Slayer fixtures, each with its text. pages: entries replaced or added.
function gearValue(pages = {}) {
  const all = [...strategyPages(), ...GOLDEN.map(rawPage), ...SLAYER_GOLDEN.map(slayerRawPage)].map(held);
  const byTitle = { ...Object.fromEntries(all.map((page) => [page.title, page])), ...pages };
  return { order: Object.keys(byTitle), pages: byTitle };
}
// The task pages of the Slayer fixtures, with the six of the travel fixtures.
function tasksValue() {
  const base = slayerTasksValue();
  return { ...base, pages: { ...base.pages, ...Object.fromEntries(travelTaskPages().map((page) => [page.title, held(page)])) } };
}
// A monster page written here, for a task whose monster pages the fixtures do not hold.
const HELLHOUND = {
  title: 'Hellhound',
  revid: 1,
  timestamp: '2026-10-14T08:00:00Z',
  content: [
    '==Locations==',
    '{{LocLine|name=Hellhound|location=[[Taverley Dungeon]]|levels=122|members=Yes|mapID=0|plane=0}}',
    '{{LocLine|name=Hellhound|location=[[Stronghold Slayer Dungeon]]|levels=122|members=Yes|mapID=0|plane=0}}',
    '{{LocLine|name=Hellhound|location=[[Test Cave]]|levels=122|members=Yes|mapID=0|plane=0}}',
  ].join('\n'),
};
// The travel pages: the place and monster pages of the fixtures, and the one above.
function travelValue(more = []) {
  const pages = [...standInPlacePages(), ...standInMonsterPages(), HELLHOUND, ...more];
  return { pages: Object.fromEntries(pages.map((page) => [page.title, travelEntry(page, [page.title])])), order: pages.map((page) => page.title), checkedAt: FIXTURE_NOW };
}
// The list of travel-pages: the pages above, and places of the fixtures whose pages it does not hold.
const LIST = {
  generatedAt: '2026-10-14',
  places: ['Barrows', "Callisto's Den", 'Taverley Dungeon', 'Test Cave', 'Test Dungeon', 'Test Tower'],
  monsterPages: ['Baby testmonster', 'Hellhound', 'Testmonster'],
  konarAreas: [],
};
// Two entries of the Slayer catalogue the fixtures do not have, of the shape createSlayerCatalogue
// gives: a task without a table whose monster pages are the test's own, and the Hellhounds task,
// whose page is a fixture, with the monster page written above.
const WRITTEN = {
  testmonsters: { category: 'Testmonsters', taskPage: null, monsterPages: [{ page: 'Testmonster' }, { page: 'Baby testmonster' }], specials: [] },
  hellhounds: { category: 'Hellhounds', taskPage: 'Slayer task/Hellhounds', monsterPages: [{ page: 'Hellhound' }], specials: [] },
};
const slayer = { entry: (category) => WRITTEN[String(category).toLowerCase()] ?? slayerCatalogue().entry(category) };

function sharedWith(more = {}) {
  return buildTravelShared({
    bossPage: bossRows(),
    catalogue: catalogue().bosses,
    slayer,
    gearTables: gearValue(),
    slayerTasks: tasksValue(),
    travelPages: travelValue(),
    tables: { transports: transportTable(), travelPages: LIST },
    index: travelIndex(),
    quests: questNames(),
    ...more,
  });
}

// --- Accounts -----------------------------------------------------------------------------------

const skillsAt = (level) => Object.fromEntries(SKILL_KEYS.map((key) => [key, { level, xp: xpForLevel(level), rank: null }]));
function account({ quests = {}, held: items = [], manual = {} } = {}) {
  return accountWith({ quests, skills: skillsAt(70), bank: items, inventory: [], equipment: [], manual });
}
const ctxOf = (subject) => ({ account: subject, counts: ownedCounts(subject), complete: poolComplete(subject), kcOf: () => null, onTaskFor: () => 'unknown' });
const travelOf = (subject, call = {}, shared = sharedWith()) => {
  const who = call.account ?? account();
  return buildTravel(shared, { subject, monster: call.monster ?? null, account: who, reqCtx: ctxOf(who), task: call.task ?? null });
};
const boss = (key, call, shared) => travelOf({ kind: 'boss', key }, call, shared);
const task = (category, call, shared) => travelOf({ kind: 'task', category }, call, shared);
const placesOf = (view) => view.groups.flatMap((group) => group.places);
const labels = (places) => places.map((place) => place.label);
const sentence = (line) => reasonSentence(line);
const konar = (location, master = 'Konar quo Maten') => ({ call: { name: 'x', tier: 'T1', master, location, unknownName: null } });

describe('travel: bosses', () => {
  it('travel: every Boss page line of a boss is a place', () => {
    for (const entry of catalogue().bosses) {
      const view = boss(entry.key);
      const shown = [...placesOf(view), ...view.lockedPlaces];
      if (entry.places.length === 0) continue;
      expect(shown.map((place) => [place.key, place.label]), entry.key).toEqual(entry.places.map((place) => [place.key, place.label]));
    }
    // Two lines of a row are two places.
    const two = buildTravelShared({ ...sharedInput(), catalogue: [{ key: 'test', name: 'Test boss', strategyPage: null, places: [
      { key: 'test-dungeon', page: 'Test Dungeon', label: 'Test Dungeon', for: null },
      { key: 'test-cave', page: 'Test Cave', label: 'Test Cave', for: null },
    ] }] });
    expect(labels(placesOf(boss('test', {}, two)))).toEqual(['Test Dungeon', 'Test Cave']);
  });

  it("travel: Calvar'ion has the Skeletal Tomb and not Vet'ion's Rest", () => {
    expect(labels(placesOf(boss('calvarion')))).toEqual(["Skeletal Tomb (Calvar'ion, with Wilderness Hard Diary)"]);
    expect(labels(placesOf(boss('vetion')))).toEqual(["Vet'ion's Rest (Vet'ion, with Wilderness Medium Diary)"]);
  });

  it('travel: a boss with a strategy section takes it for its first place', () => {
    const view = boss('barrows-chests');
    const [barrows] = placesOf(view);
    expect(barrows).toMatchObject({ key: 'barrows', page: 'Barrows', label: 'Barrows', wikiUrl: 'https://oldschool.runescape.wiki/w/Barrows' });
    expect(barrows.route.source).toEqual({ page: 'Barrows/Strategies', section: 'Transportation', checkedAt: FIXTURE_NOW });
    expect(view.subject).toEqual({ kind: 'boss', id: 'boss:barrows-chests', name: 'Barrows Chests', monster: null });
    expect(view.notes).toEqual([]);
    expect(view.missing).toEqual([]);
    // Vorkath's "Banking and transportation" is its strategy page's section (review of 2026-10-15,
    // finding 7): Ungael, its one place, takes it, and not the page of the place, which the list
    // does not name.
    const [ungael] = placesOf(boss('vorkath'));
    expect(ungael.route.empty).toBeNull();
    expect(ungael.route.source).toEqual({ page: 'Vorkath/Strategies', section: 'Banking and transportation', checkedAt: FIXTURE_NOW });
  });

  it('travel: a raid without a location shows its own route alone', () => {
    const view = boss('chambers-of-xeric');
    expect(view.groups).toHaveLength(1);
    const [alone] = placesOf(view);
    expect(alone).toMatchObject({ key: 'label-chambers-of-xeric', page: null, label: 'Chambers of Xeric', wikiUrl: null });
    expect(alone.route.source.page).toBe('Chambers of Xeric/Strategies');
    expect(view.notes).toEqual([]);
  });

  it("travel: a raid mode without a route of its own takes its base raid's places and route", () => {
    const view = boss('chambers-of-xeric-challenge-mode');
    expect(placesOf(view).map((place) => place.route.source.page)).toEqual(['Chambers of Xeric/Strategies']);
    expect(view.subject.name).toBe('Chambers of Xeric: Challenge Mode');
    expect(view.notes).toEqual([]);
  });

  it('travel: a boss with neither says PLACE_NONE', () => {
    for (const key of ['tombs-of-amascut', 'tombs-of-amascut-expert-mode']) {
      const view = boss(key);
      expect(view.groups, key).toEqual([]);
      expect(view.notes.map(sentence), key).toEqual([`The wiki pages GearScape reads name no place for ${view.subject.name}.`]);
    }
    // Without the gear tables or the Boss page nothing is said of a place: the view names what is missing.
    const noGear = boss('tombs-of-amascut', {}, sharedWith({ gearTables: null }));
    expect(noGear.notes).toEqual([]);
    expect(noGear.missing).toEqual(['gear-tables']);
    const noBossPage = boss('barrows-chests', {}, buildTravelShared({ ...sharedInput(), bossPage: null, catalogue: catalogue().bosses.map((entry) => ({ ...entry, places: null })) }));
    expect(noBossPage.notes).toEqual([]);
    expect(noBossPage.missing).toEqual(['boss-pages']);
    expect(placesOf(noBossPage).map((place) => place.route.source.page)).toEqual(['Barrows/Strategies']);
  });

  it('travel: a strategy page held without text gives the place\'s route, or ROUTE_PAGE_NOT_HELD, never ROUTE_NO_SECTION', () => {
    const blank = (title) => ({ [title]: { title, revid: null, timestamp: null, content: null, checkedAt: FIXTURE_NOW, stale: false } });
    const shared = sharedWith({
      gearTables: gearValue({ ...blank('Callisto/Strategies'), ...blank('Chambers of Xeric/Strategies') }),
      travelPages: travelValue([{ title: "Callisto's Den", revid: 2, timestamp: '2026-10-14T08:00:00Z', content: standInPlacePages()[0].content }]),
    });
    // Callisto has a place whose page the dataset holds: its route.
    const [den] = placesOf(boss('callisto', {}, shared));
    expect(den.route.source).toEqual({ page: "Callisto's Den", section: 'Transportation', checkedAt: FIXTURE_NOW });
    // Chambers of Xeric has none: the page it lacks.
    const raid = boss('chambers-of-xeric', {}, shared);
    expect(placesOf(raid)[0].route.empty).toEqual(reason('ROUTE_PAGE_NOT_HELD', { page: 'Chambers of Xeric/Strategies' }));
    expect(raid.notes).toEqual([reason('PLACE_NONE', { subject: 'Chambers of Xeric' })]);
    for (const view of [boss('callisto', {}, shared), raid]) expect(JSON.stringify(view)).not.toContain('ROUTE_NO_SECTION');
    // ROUTE_NO_SECTION is for a place's page the dataset holds without the section, and that alone:
    // Barrows, its strategy page held without text, and a page Barrows written here without one.
    const noSection = sharedWith({
      gearTables: gearValue(blank('Barrows/Strategies')),
      travelPages: travelValue([{ title: 'Barrows', revid: 3, timestamp: '2026-10-14T08:00:00Z', content: 'Barrows is a minigame. It has no words on getting there.' }]),
    });
    expect(placesOf(boss('barrows-chests', {}, noSection))[0].route.empty).toEqual(reason('ROUTE_NO_SECTION', { page: 'Barrows' }));
  });
});

describe("travel: a place's own access", () => {
  // The saved page God Wars Dungeon, whose section opens "Accessing it requires partial completion
  // of Troll Stronghold … or full completion of the Easy Combat Achievements … and either 60
  // Strength or 60 Agility" (review of 2026-10-15 after Q1, finding 3), and General Graardor with a
  // strategy page written here, so that the place takes the boss's own route.
  const gwd = placePages().find((page) => page.title === 'God Wars Dungeon');
  const graardor = 'General Graardor/Strategies';
  const shared = () => sharedWith({
    gearTables: gearValue({ [graardor]: { title: graardor, revid: 1, timestamp: '2026-10-14T08:00:00Z', content: '==Transportation==\n* Use the [[Minigame Teleport]] to the [[Burthorpe Games Room]] and run north.', checkedAt: FIXTURE_NOW, stale: false } }),
    travelPages: travelValue([gwd]),
    tables: { transports: transportTable(), travelPages: { ...LIST, places: [...LIST.places, 'God Wars Dungeon'].sort() } },
  });
  const at = (level, quests) => accountWith({ quests, skills: skillsAt(level), bank: [], inventory: [], equipment: [] });
  const keyOf = (name) => catalogue().bosses.find((entry) => entry.name === name).key;

  it("travel: what a place's own section says entering it takes is its access, under the boss's own route too (review finding 3)", () => {
    const key = keyOf('General Graardor');
    // 40 in every skill: neither level of the choice, so the place is folded with what it misses.
    const low = boss(key, { account: at(40, { 'Troll Stronghold': 'FINISHED' }) }, shared());
    expect(placesOf(low)).toEqual([]);
    expect(low.lockedPlaces.map((each) => each.page)).toEqual(['God Wars Dungeon']);
    expect(low.lockedPlaces[0].access.map(sentence)).toEqual(['Missing: Strength 60 or Agility 60.']);
    // Troll Stronghold not started, and the Combat Achievements no sync says: not known, in the list.
    const notStarted = boss(key, { account: at(70, { 'Troll Stronghold': 'NOT_STARTED' }) }, shared());
    const [place] = placesOf(notStarted);
    expect(place.access.map(sentence)).toEqual(['Not known: Troll Stronghold (partial completion) or Easy Combat Achievements.']);
    expect(place.route.source.page).toBe(graardor);
    // Finished, at 70: nothing is said of it.
    const open = boss(key, { account: at(70, { 'Troll Stronghold': 'FINISHED' }) }, shared());
    expect(placesOf(open)[0].access).toEqual([]);
    expect(placesOf(open)[0].route.suggested.index).toBe(0);
  });

  it('travel: a sentence of access GearScape cannot read all of is a note of the place', () => {
    const page = { ...gwd, content: gwd.content.replace('Accessing it requires partial completion of [[Troll Stronghold]]', 'Accessing it requires a [[rope]] and partial completion of [[Troll Stronghold]]') };
    const view = boss(keyOf('General Graardor'), { account: at(70, { 'Troll Stronghold': 'FINISHED' }) }, sharedWith({ travelPages: travelValue([page]), tables: { transports: transportTable(), travelPages: { ...LIST, places: [...LIST.places, 'God Wars Dungeon'].sort() } } }));
    const [place] = placesOf(view);
    expect(place.access).toEqual([]);
    expect(place.notes.map(sentence)).toEqual([expect.stringMatching(/^Accessing it requires a rope and partial completion of Troll Stronghold/)]);
  });
});

// The input of sharedWith() without building it.
function sharedInput() {
  return {
    bossPage: bossRows(),
    catalogue: catalogue().bosses,
    slayer,
    gearTables: gearValue(),
    slayerTasks: tasksValue(),
    travelPages: travelValue(),
    tables: { transports: transportTable(), travelPages: LIST },
    index: travelIndex(),
    quests: questNames(),
  };
}

describe('travel: Slayer tasks', () => {
  it("travel: Basilisks with the mid bank: Jormungand's Prison without The Fremennik Exiles is folded with what it misses", () => {
    const subject = accountWith({ quests: { 'The Fremennik Exiles': 'NOT_STARTED' }, skills: skillsAt(70), bank: bank('mid'), inventory: [], equipment: [] });
    const view = task('Basilisks', { account: subject });
    expect(labels(placesOf(view))).toEqual(['Fremennik Slayer Dungeon']);
    expect(view.groups.map((group) => group.label)).toEqual(['Basilisk']);
    expect(labels(view.lockedPlaces)).toEqual(["Jormungand's Prison eastern rooms", "Jormungand's Prison southern rooms"]);
    expect(view.lockedPlaces.map((place) => place.access.map(sentence))).toEqual([['Missing: The Fremennik Exiles.'], ['Missing: The Fremennik Exiles.']]);
    expect(sentence(view.lockedReason)).toBe('2 more places need unlocks.');
    expect(view.lockedPlaces[0].facts).toEqual({ amount: '12 Basilisks', multicombat: false, cannon: false, safespot: true });
    // With the quest not synced the prison is not known: it stays in the list and says so.
    const unknown = task('Basilisks', { account: account() });
    expect(unknown.lockedPlaces).toEqual([]);
    expect(placesOf(unknown).find((place) => place.label === "Jormungand's Prison eastern rooms").access.map(sentence)).toEqual(['Not known: The Fremennik Exiles.']);
    // Finished, nothing is said of it.
    const open = task('Basilisks', { account: account({ quests: { 'The Fremennik Exiles': 'FINISHED' } }) });
    expect(placesOf(open).every((place) => place.access.length === 0)).toBe(true);
  });

  it("travel: Taverley Dungeon's upper level stays in the list with its dusty key note", () => {
    const view = task('Blue Dragons');
    const upper = placesOf(view).find((place) => place.label === 'Taverley Dungeon (upper level)');
    expect(upper.access).toEqual([]);
    expect(upper.notes).toEqual([reason('PLACE_NOTE', { text: 'Requires level 70 Agility for a shortcut or a dusty key' })]);
    expect(view.lockedPlaces.map((place) => place.label)).not.toContain('Taverley Dungeon (upper level)');
  });

  it('travel: an unread access note is a PLACE_NOTE', () => {
    // Ungael, "Fought once during Dragon Slayer II, and afterwards requires completion of the quest."
    const ungael = placesOf(task('Blue Dragons')).find((place) => place.label === 'Ungael');
    expect(ungael.notes.map(sentence)).toEqual(['Fought once during Dragon Slayer II, and afterwards requires completion of the quest.']);
    expect(ungael.access).toEqual([]);
  });

  it("travel: a boss offered as a task's monster takes its strategy page's route for its first place, as its own page does (review finding 7)", () => {
    // Ungael, the Blue Dragons row of Vorkath: Vorkath/Strategies' "Banking and transportation"
    // is its route, as on the boss's page, whether Vorkath is picked or its group is shown.
    const picked = task('Blue Dragons', { monster: 'Vorkath' });
    const [ungael] = placesOf(picked);
    expect(ungael.label).toBe('Ungael');
    expect(ungael.route.source).toEqual({ page: 'Vorkath/Strategies', section: 'Banking and transportation', checkedAt: FIXTURE_NOW });
    expect(ungael.route).toEqual(placesOf(boss('vorkath'))[0].route);
    const grouped = task('Blue Dragons').groups.find((group) => group.monster === 'Vorkath');
    expect(grouped.places[0].route.source.page).toBe('Vorkath/Strategies');
    // A monster of no strategy page keeps the routes of its places' pages.
    const other = task('Blue Dragons').groups.find((group) => group.monster !== null && group.monster !== 'Vorkath');
    if (other) for (const place of other.places) expect(place.route.source?.page ?? null).not.toBe('Vorkath/Strategies');
  });

  it('travel: a picked monster without rows of its own shows its own page\'s places, with the facts of the matching rows', () => {
    // Every row of Hellhounds is for the whole task; the hellhound's own page (written here) lists
    // two of its places and one the table does not.
    const view = task('Hellhounds', { monster: 'Hellhound' });
    expect(view.subject.monster).toBe('Hellhound');
    expect(view.groups.map((group) => group.label)).toEqual(['Hellhound']);
    const shown = placesOf(view);
    expect(shown.map((place) => [place.label, place.facts.amount])).toEqual(expect.arrayContaining([
      ['Taverley Dungeon', '13'],
      ['Stronghold Slayer Dungeon', '13'],
      ['Test Cave', null],
    ]));
    expect(shown).toHaveLength(3);
    expect(view.notes).toEqual([]);
  });

  it('travel: a picked monster with neither rows nor LocLines shows the task\'s places with PLACE_TASK_WIDE', () => {
    const view = task('Basilisks', { monster: 'Monstrous basilisk', account: account({ quests: { 'The Fremennik Exiles': 'FINISHED' } }) });
    expect(view.notes).toEqual([reason('PLACE_TASK_WIDE', { monster: 'Monstrous basilisk' })]);
    expect(labels(placesOf(view))).toEqual(['Fremennik Slayer Dungeon', "Jormungand's Prison eastern rooms", "Jormungand's Prison southern rooms"]);
    expect(view.groups.map((group) => group.monster)).toEqual([null]);
  });

  it('travel: a monster that is no monster page of the task is ignored', () => {
    const view = task('Basilisks', { monster: 'Testmonster', account: account({ quests: { 'The Fremennik Exiles': 'FINISHED' } }) });
    expect(view.subject.monster).toBeNull();
    expect(view.notes).toEqual([]);
  });

  it('travel: Lizardmen are grouped by monster, the shaman picked shows its rows alone', () => {
    const view = task('Lizardmen');
    expect(view.groups.map((group) => [group.monster, group.label, group.places.length])).toEqual([
      ['Lizardman', 'Lizardman', 7],
      ['Lizardman brute', 'Lizardman brute', 7],
      ['Lizardman shaman', 'Lizardman shaman', 3],
    ]);
    const shaman = task('Lizardmen', { monster: 'Lizardman shaman' });
    expect(shaman.groups.map((group) => group.label)).toEqual(['Lizardman shaman']);
    expect(labels(placesOf(shaman))).toEqual(['Lizardman Canyon, west side', 'Lizardman Caves, underneath Lizardman Settlement', 'Lizardman Temple, beneath Molch']);
  });

  it('travel: a task without a table shows the monster pages\' places', () => {
    // Q1's stand-in: the invented Testmonsters task, whose monster pages are the test pages.
    const view = task('Testmonsters');
    expect(view.groups.map((group) => [group.label, labels(group.places)])).toEqual([
      ['Testmonster', expect.arrayContaining(['Test Dungeon', 'Test Cave (lower level)'])],
      ['Baby testmonster', expect.arrayContaining(['Test Tower', 'A field north of the tests'])],
    ]);
    const field = placesOf(view).find((place) => place.label === 'A field north of the tests');
    expect(field).toMatchObject({ page: null, wikiUrl: null, key: 'label-a-field-north-of-the-tests' });
    expect(field.route.empty).toEqual(reason('ROUTE_NO_PAGE', { place: 'A field north of the tests' }));
    // Picked, a monster shows its own.
    expect(labels(placesOf(task('Testmonsters', { monster: 'Baby testmonster' })))).toEqual(expect.arrayContaining(['Test Tower', 'A field north of the tests']));
  });

  it('travel: a Konar task shows its area alone with PLACE_ASSIGNED, and the other places behind PLACE_ELSEWHERE', () => {
    const view = task('Blue Dragons', { task: konar('Taverley Dungeon') });
    expect(view.notes).toEqual([reason('PLACE_ASSIGNED', { area: 'Taverley Dungeon', master: 'Konar quo Maten' })]);
    // Every row of the area stays in the list: the dungeon and its upper level (review of
    // 2026-10-15, finding 6); kills in either count.
    expect(labels(placesOf(view))).toEqual(['Taverley Dungeon', 'Taverley Dungeon (upper level)']);
    expect(view.elsewhere.places).toHaveLength(8);
    expect(view.elsewhere.places[0].label).toBe('Catacombs of Kourend');
    expect(view.elsewhere.places.some((place) => place.page === 'Taverley Dungeon')).toBe(false);
    expect(view.elsewhere.reason).toEqual(reason('PLACE_ELSEWHERE', { n: 8, area: 'Taverley Dungeon' }));
    expect(sentence(view.elsewhere.reason)).toBe('8 more places the wiki lists for this task. Only kills in Taverley Dungeon count.');
    // The hint names Konar's place when it has a suggestion; without one, none.
    expect(travelHint(view)).toBeNull();
  });

  it('travel: an area no row names is a place of its own', () => {
    const view = task('Blue Dragons', { task: konar('Test Dungeon', null) });
    expect(view.notes.map(sentence)).toEqual(['This task was assigned to Test Dungeon. Kills elsewhere do not count.']);
    const [area] = placesOf(view);
    expect(area).toMatchObject({ key: 'test-dungeon', page: 'Test Dungeon', label: 'Test Dungeon', wikiUrl: 'https://oldschool.runescape.wiki/w/Test_Dungeon' });
    expect(area.route.source.page).toBe('Test Dungeon');
    expect(view.elsewhere.places).toHaveLength(10);
    // An area the list does not name has no page and no route.
    const unknown = placesOf(task('Blue Dragons', { task: konar('Somewhere Else') }))[0];
    expect(unknown).toMatchObject({ page: null, label: 'Somewhere Else', key: 'label-somewhere-else' });
    expect(unknown.route.empty).toEqual(reason('ROUTE_NO_PAGE', { place: 'Somewhere Else' }));
  });

  it('travel: an area is tidied like a task name', () => {
    const view = task('Blue Dragons', { task: konar('  the   Taverley\tDungeon  ') });
    expect(view.notes[0].params.area).toBe('the Taverley Dungeon');
    expect(labels(placesOf(view))).toEqual(['Taverley Dungeon', 'Taverley Dungeon (upper level)']);
    // At most MAX_TASK_NAME (80) characters; markup stays text, which the renderer escapes.
    const long = task('Blue Dragons', { task: konar(`<b>${'x'.repeat(200)}</b>`) });
    expect(long.notes[0].params.area).toBe(`<b>${'x'.repeat(77)}`);
  });

  it('travel: places with a suggestion come first in each group', () => {
    // Testmonster: the Test Dungeon first in its page, the Test Cave second. With Tree Gnome
    // Village finished the cave's spirit tree is open, while nothing of the dungeon's ways is.
    const view = task('Testmonsters', { account: account({ quests: { 'Tree Gnome Village': 'FINISHED' } }) });
    const [group] = view.groups;
    expect(group.places.map((place) => [place.label, Boolean(place.route?.suggested)])).toEqual([
      ['Test Cave (lower level)', true],
      ['Test Dungeon', false],
    ]);
  });

  it('travel: without travel-pages a place has no route and the view names the dataset', () => {
    const view = task('Blue Dragons', {}, sharedWith({ travelPages: null }));
    const taverley = placesOf(view).find((place) => place.label === 'Taverley Dungeon');
    expect(taverley.route).toBeNull();
    expect(view.missing).toEqual(['travel-pages']);
    // A place the list does not name is no page GearScape reads, whether the dataset is there or not.
    expect(placesOf(view).find((place) => place.label === 'Dragon Nest').route.empty).toEqual(reason('ROUTE_NO_PAGE', { place: 'Dragon Nest' }));
    // A task without a table names no place it cannot know.
    const none = task('Testmonsters', {}, sharedWith({ travelPages: null }));
    expect(none.notes).toEqual([]);
    expect(none.missing).toEqual(['travel-pages']);
  });

  it('travel: a place the list does not hold says ROUTE_NO_PAGE', () => {
    const nest = placesOf(task('Blue Dragons')).find((place) => place.label === 'Dragon Nest');
    expect(nest.route).toEqual(expect.objectContaining({ empty: reason('ROUTE_NO_PAGE', { place: 'Dragon Nest' }), suggested: null, others: [], locked: [] }));
    // A page the list names that the dataset does not hold: the page GearScape lacks.
    const taverley = placesOf(task('Blue Dragons')).find((place) => place.label === 'Taverley Dungeon');
    expect(taverley.route.empty).toEqual(reason('ROUTE_PAGE_NOT_HELD', { page: 'Taverley Dungeon' }));
  });

  it("travel: a task page's own section is the route of the task's first place, or of the task alone", () => {
    // Slayer task/Drakes has a section and no location table. Written here: a Drakes entry whose
    // monster page is the test's Testmonster (two places), and one whose monster page is held by
    // nothing (no place).
    const entries = {
      drakes: { category: 'Drakes', taskPage: 'Slayer task/Drakes', monsterPages: [{ page: 'Testmonster' }], specials: [] },
      wyrms: { category: 'Wyrms', taskPage: 'Slayer task/Drakes', monsterPages: [{ page: 'Nobody' }], specials: [] },
    };
    const shared = buildTravelShared({ ...sharedInput(), slayer: { entry: (category) => entries[category.toLowerCase()] ?? null } });
    const [first, second] = placesOf(task('Drakes', {}, shared));
    expect(first.label).toBe('Test Dungeon');
    expect(first.route.source.page).toBe('Slayer task/Drakes');
    expect(second.route.source.page).toBe('Test Cave');
    const alone = task('Wyrms', {}, shared);
    expect(placesOf(alone).map((place) => [place.label, place.page, place.route.source.page])).toEqual([['Wyrms', null, 'Slayer task/Drakes']]);
    expect(alone.notes).toEqual([]);
  });

  it("travel: a task's own section goes to the place its words name, not always the first", () => {
    // Green dragon/Strategies: "… run west to reach the dragons, which are located north of the
    // Graveyard of Shadows", while the table lists the fortress first (review of 2026-10-15, finding 12).
    const page = {
      title: 'Slayer task/Test dragons',
      revid: 1,
      timestamp: '2026-10-14T08:00:00Z',
      content: [
        '== Location comparison ==',
        '{| class="wikitable"', '!Location', '!Map', '!Amount', '!Multicombat', '!Cannonable', '!Safespottable', '!Notes',
        '|-', "|[[Wilderness]] (West of Dark Warriors' Fortress)", '|', '|4', '|', '|', '|', '|',
        '|-', '|[[Wilderness]] (north of the Graveyard of Shadows)', '|', '|6', '|', '|', '|', '|',
        '|}',
        '== Transportation ==',
        "* Take a [[games necklace]] to the [[Corporeal Beast]]'s lair and run west to the dragons, north of the [[Graveyard of Shadows]].",
      ].join('\n'),
    };
    const entries = { 'test dragons': { category: 'Test dragons', taskPage: page.title, monsterPages: [{ page: 'Testmonster' }], specials: [] } };
    const shared = buildTravelShared({ ...sharedInput(), gearTables: gearValue({ [page.title]: held(page) }), slayer: { entry: (category) => entries[category.toLowerCase()] ?? null } });
    const [fortress, graveyard] = placesOf(task('Test dragons', {}, shared));
    expect(graveyard.label).toBe('Wilderness (north of the Graveyard of Shadows)');
    expect(graveyard.route.source.page).toBe('Slayer task/Test dragons');
    expect(fortress.route?.source?.page ?? null).not.toBe('Slayer task/Test dragons');
    // Words that name no place, or every place alike ("Wilderness"), leave it to the first.
    const plain = { ...page, content: page.content.replace('north of the [[Graveyard of Shadows]]', 'into the [[Wilderness]]') };
    const sharedPlain = buildTravelShared({ ...sharedInput(), gearTables: gearValue({ [page.title]: held(plain) }), slayer: { entry: (category) => entries[category.toLowerCase()] ?? null } });
    expect(placesOf(task('Test dragons', {}, sharedPlain)).find((place) => place.route?.source?.page === page.title)?.label).toBe("Wilderness (West of Dark Warriors' Fortress)");
  });

  it("travel: a task from Krystilia shows its places in the Wilderness, and the others behind a fold that says why", () => {
    // Hellhounds: three rows of the Wilderness, eight elsewhere (review of 2026-10-15, finding 5).
    const krystilia = { wilderness: true, call: { name: 'Hellhounds', tier: 'T1', master: 'Krystilia', location: null, unknownName: null } };
    const view = task('Hellhounds', { task: krystilia });
    expect(view.notes).toEqual([reason('WILDERNESS_TASK', { master: 'Krystilia' })]);
    const shown = placesOf(view);
    expect(shown).toHaveLength(3);
    expect(shown.every((place) => /wilderness/i.test(place.label))).toBe(true);
    expect(view.elsewhere.places).toHaveLength(8);
    expect(view.elsewhere.places.some((place) => /wilderness/i.test(`${place.label} ${place.page}`))).toBe(false);
    expect(view.elsewhere.reason).toEqual(reason('PLACE_OUTSIDE_WILDERNESS', { n: 8 }));
    // Another master's task shows every place, as before.
    expect(placesOf(task('Hellhounds')).length + task('Hellhounds').lockedPlaces.length).toBe(11);
    expect(task('Hellhounds').elsewhere).toBeNull();
  });

  it('travel: the Wilderness fold of a task without a master names no master', () => {
    // A Wilderness task whose master the sync does not name (the stage 3b part 1 plan, D3): the
    // places that name the Wilderness stay and the others are folded, and no sentence says that
    // Krystilia gave it.
    const unnamed = { wilderness: true, call: { name: 'Hellhounds', tier: 'T1', master: null, location: null, unknownName: null } };
    const view = task('Hellhounds', { task: unnamed });
    expect(placesOf(view)).toHaveLength(3);
    expect(view.elsewhere.reason).toEqual(reason('PLACE_OUTSIDE_WILDERNESS', { n: 8 }));
    expect(view.notes).toEqual([]);
    expect(JSON.stringify(view)).not.toContain('Krystilia');
  });

  it('travel: a picked monster of a task without a table and without places of its own says the places are its fellows\'', () => {
    const entries = { 'testmonster lords': { category: 'Testmonster lords', taskPage: null, monsterPages: [{ page: 'Testmonster' }, { page: 'Testmonster lord' }], specials: [] } };
    const shared = buildTravelShared({ ...sharedInput(), slayer: { entry: (category) => entries[category.toLowerCase()] ?? null } });
    const view = task('Testmonster lords', { monster: 'Testmonster lord' }, shared);
    expect(view.notes).toEqual([reason('PLACE_FROM_OTHER_MONSTERS', { monster: 'Testmonster lord' })]);
    expect(labels(placesOf(view))).toEqual(expect.arrayContaining(['Test Dungeon']));
    // While travel-pages has not arrived, nothing is said of the monster's own page: the dataset is named.
    const waiting = task('Basilisks', { monster: 'Monstrous basilisk', account: account({ quests: { 'The Fremennik Exiles': 'FINISHED' } }) }, sharedWith({ travelPages: null }));
    expect(waiting.notes).toEqual([]);
    expect(waiting.missing).toContain('travel-pages');
  });

  it('travel: a task with neither rows nor monster places says PLACE_NONE', () => {
    const shared = buildTravelShared({ ...sharedInput(), slayer: { entry: (category) => (category === 'Nothing' ? { category: 'Nothing', taskPage: null, monsterPages: [{ page: 'Nobody' }], specials: [] } : null) } });
    const view = task('Nothing', {}, shared);
    expect(view.notes).toEqual([reason('PLACE_NONE', { subject: 'Nothing' })]);
    expect(view.groups).toEqual([]);
    expect(view.subject).toEqual({ kind: 'task', id: 'slayer:nothing', name: 'Nothing', monster: null });
  });

  it('travel: every place key fits an unlock id, and the view holds plain data', () => {
    for (const view of [task('Blue Dragons'), task('Lizardmen'), task('Testmonsters'), task('Hellhounds'), boss('barrows-chests')]) {
      for (const place of [...placesOf(view), ...view.lockedPlaces]) expect(place.key).toMatch(/^[a-z0-9-]{1,80}$/);
      expect(JSON.parse(JSON.stringify(view))).toEqual(view);
    }
    expect(wikiUrl("Jormungand's Prison")).toBe("https://oldschool.runescape.wiki/w/Jormungand's_Prison");
    expect(wikiUrl('Slayer task/Blue dragons')).toBe('https://oldschool.runescape.wiki/w/Slayer_task/Blue_dragons');
  });
});

describe('travelHint', () => {
  it('travelHint: the first suggested place, Konar\'s when assigned, null without a suggestion; its methods are a list without connectors', () => {
    const subject = account({ quests: { 'Tree Gnome Village': 'FINISHED' } });
    const hint = travelHint(task('Testmonsters', { account: subject }));
    expect(hint).toEqual(reason('ROUTE_HINT', { methods: ['Spirit tree to the Tree Gnome Stronghold'], place: 'Test Cave (lower level)' }));
    expect(sentence(hint)).toBe('Suggested way to Test Cave (lower level): Spirit tree to the Tree Gnome Stronghold.');
    // Nothing open: none. (At 70 Magic the Varrock Teleport of Test Tower, validated by its row of
    // the bucket, is open; at 1 nothing is.)
    expect(travelHint(task('Testmonsters'))).toEqual(reason('ROUTE_HINT', { methods: ['Varrock Teleport'], place: 'Test Tower' }));
    const weak = accountWith({ quests: {}, skills: skillsAt(1), bank: [], inventory: [], equipment: [] });
    expect(travelHint(task('Testmonsters', { account: weak }))).toBeNull();
    // Konar's place decides, and it is the only one.
    expect(travelHint(task('Testmonsters', { account: subject, task: konar('Test Dungeon') }))).toBeNull();
    // A way whose second step is a connector names the first step's method alone: Vardorvis'
    // ring of shadows, marked, at the Stranglewood.
    const marked = account({ held: [{ id: 28327, qty: 1 }], manual: { unlocks: { 'travel:ring-of-shadows:stranglewood': true } } });
    expect(travelHint(boss('vardorvis', { account: marked }))).toEqual(reason('ROUTE_HINT', { methods: ['Ring of shadows to the Stranglewood'], place: 'The Stranglewood' }));
    // A connector is never named, even as the way's only method.
    const view = { groups: [{ places: [{ label: 'Somewhere', route: { suggested: { steps: [{ methods: [{ name: 'Charter ship', status: 'met', connector: true, code: null }] }] } } }] }] };
    expect(travelHint(view)).toBeNull();
    // A fairy ring is named with its code.
    const ring = { groups: [{ places: [{ label: 'Barrows', route: { suggested: { steps: [{ methods: [{ name: 'Fairy ring', status: 'met', connector: false, code: 'BKR' }] }, { methods: [{ name: 'Swamp boaty', status: 'met', connector: true, code: null }] }] } } }] }] };
    expect(sentence(travelHint(ring))).toBe('Suggested way to Barrows: Fairy ring BKR.');
  });
});
