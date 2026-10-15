// The progress catalogue (stage 3b part 1 plan 5.4, D9, D28), built from the progress fixtures in
// the shapes of the four datasets: the quest rows, the quest list, the pages with the wiki's
// globals, and the Combat Achievement rows as the loader keeps them. The counts pinned here are
// worked out from the fixtures (their README says what each holds); the working stands beside
// each.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PROGRESS_PAGES, PROGRESS_PAGE_TITLES, buildProgressCatalogue } from '../../../src/shared/progress/catalogue.js';
import { DIARY_PAGES } from '../../../src/shared/progress/diaries.js';
import { readQuestList, readQuestRows } from '../../../src/shared/progress/quests.js';
import { questKey } from '../../../src/shared/requirements/evaluate.js';
import { index } from '../setup/data.js';
import {
  DIARY_FIXTURES, caCompletion, caPage, caRows, diaryPage, globals, guidePage, questEnum, questListHtml as fixtureList, questRows, unlocksPage,
} from './data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const json = (file) => JSON.parse(readFileSync(path.resolve(HERE, file), 'utf8'));
const names = json('../../../src/shared/data/quest-names.json');
const bossKeys = json('../../../src/shared/data/boss-keys.json');

// The value of progress-pages over the fixture pages: the four diary pages, the guide, its
// notable unlocks, the Combat Achievements page and the completion figures, with the globals.
function pagesValue(pages = [...DIARY_FIXTURES.map(diaryPage), guidePage(), unlocksPage(), caPage(), caCompletion()]) {
  return {
    pages: Object.fromEntries(pages.map((page) => [page.title, { revid: page.revid, timestamp: page.timestamp, content: page.content }])),
    order: pages.map((page) => page.title),
    globals: globals(),
  };
}
// The rows of combat-achievements as its loader keeps them.
const caValue = () => ({ tasks: caRows().map(({ name, tier, monster, id, type, task }) => ({ name, tier, monster, id, type, task })) });
const datasets = () => ({ quests: { rows: questRows() }, questList: { html: fixtureList() }, pages: pagesValue(), caTasks: caValue() });
const build = (given = {}) => buildProgressCatalogue({ ...datasets(), questNames: names, bossKeys, index: index(), ...given });

describe('catalogue', () => {
  it('catalogue: PROGRESS_PAGE_TITLES are the sixteen pages of R1 besides the bucket schemas', () => {
    expect(PROGRESS_PAGE_TITLES).toEqual([...DIARY_PAGES, 'Optimal quest guide', 'Template:Optimal quest guide/Recommended Quests', 'Combat Achievements', 'Combat Achievements/All tasks']);
    expect(PROGRESS_PAGES.completion).toBe('Module:Combat Achievements/completion.json');
    expect(Object.isFrozen(PROGRESS_PAGES)).toBe(true);
    expect(Object.isFrozen(PROGRESS_PAGE_TITLES)).toBe(true);
  });

  it('catalogue: built from the fixtures, it holds the fixture quests, four areas, the guide, six tiers and 655 tasks', () => {
    const catalogue = build();

    // 151 rows on 141 pages, of which "Recipe for Disaster/Full guide" (11 rows) is no quest: 140
    // entries, every one a row of the fixture list (132 quests and 8 of its 19 miniquests).
    expect(catalogue.quests).toHaveLength(140);
    expect(catalogue.quests.map((quest) => quest.key)).toEqual(readQuestRows(questRows(), { names, bossKeys, list: readQuestList(fixtureList(), { names }) }).quests.map((quest) => quest.key));
    expect(catalogue.quests.filter((quest) => quest.qp === 0)).toHaveLength(8);
    expect(catalogue.byKey.size).toBe(140);
    expect(catalogue.byKey.get(questKey('Dragon Slayer II')).page).toBe('Dragon Slayer II');
    // The four diary pages, in the exporter's order of regions.
    expect(catalogue.diaries.map((area) => area.area)).toEqual(['Kourend & Kebos', 'Lumbridge & Draynor', 'Morytania', 'Western Provinces']);
    // Lumbridge & Draynor Elite's "All quests" is the global "quest points" (343, R4).
    expect(catalogue.diaries[1].tiers.elite.requires.of).toContainEqual({ t: 'qp', points: 343 });
    expect(catalogue.guide).toHaveLength(238);
    expect(catalogue.unlocks).toBeInstanceOf(Map);
    // The thresholds of the column "Points required for rewards", the globals of R4.
    expect(catalogue.caTiers.tiers.map((tier) => [tier.name, tier.points, tier.threshold])).toEqual([
      ['Easy', 1, 41], ['Medium', 2, 169], ['Hard', 3, 436], ['Elite', 4, 1100], ['Master', 5, 1965], ['Grandmaster', 6, 2697],
    ]);
    // Every task of the bucket, each with the wiki's figure of the completion page.
    expect(catalogue.caTasks).toHaveLength(655);
    expect(catalogue.caTasks.every((task) => typeof task.completion === 'number')).toBe(true);
    expect(catalogue.caTasks[0]).toMatchObject({ id: 0, name: 'Noxious Foe', tier: 'Easy', monster: 'Aberrant Spectre', type: 'Kill Count', task: 'Kill an Aberrant Spectre.' });
    expect(catalogue.milestones).toEqual([]);
    expect(catalogue.problems).toEqual([]);
    expect(catalogue.missing).toEqual([]);
  });

  it('catalogue: a missing dataset leaves its part null and its name in missing', () => {
    const noList = build({ questList: null });
    expect(noList.missing).toEqual(['quest-list']);
    expect(noList.questPoints).toBeNull();
    // Without the list no entry has points, and none can be told to be no quest of the game.
    expect(noList.quests).toHaveLength(140);
    expect(noList.quests.every((quest) => quest.qp === null)).toBe(true);

    const noQuests = build({ quests: null });
    expect(noQuests.missing).toEqual(['quests']);
    expect(noQuests.quests).toEqual([]);
    expect(noQuests.byKey.size).toBe(0);
    // No quest link of a diary page can be read as a quest without them: no area.
    expect(noQuests.diaries).toEqual([]);
    // The points come from the list alone.
    expect(noQuests.questPoints).toEqual(build().questPoints);

    const noPages = build({ pages: null });
    expect(noPages.missing).toEqual(['progress-pages']);
    expect(noPages).toMatchObject({ guide: null, unlocks: null, diaries: [], caTiers: null });
    // Without the completion figures the tasks have none.
    expect(noPages.caTasks.every((task) => task.completion === null)).toBe(true);

    const noTasks = build({ caTasks: null });
    expect(noTasks.missing).toEqual(['combat-achievements']);
    expect(noTasks.caTasks).toBeNull();
    expect(noTasks.caByGroup.size).toBe(0);
    // A copy cached before the tasks carried their ids holds none the catalogue reads: not known,
    // never an empty list.
    const old = build({ caTasks: { tasks: caRows().map(({ name, tier, monster }) => ({ name, tier, monster })) } });
    expect(old.caTasks).toBeNull();
    expect(old.missing).toEqual(['combat-achievements']);

    const none = buildProgressCatalogue({ questNames: names, bossKeys });
    expect(none.missing).toEqual(['quests', 'quest-list', 'progress-pages', 'combat-achievements']);
    expect(none).toMatchObject({ quests: [], questPoints: null, guide: null, unlocks: null, diaries: [], caTiers: null, caTasks: null, milestones: [] });
    // The parts of a quest come from the table the app ships with, not from a dataset.
    expect(none.questParts).toEqual(build().questParts);
  });

  it('catalogue: a page of the diary dataset that is not held is no area, and the others stand', () => {
    const pages = pagesValue([diaryPage('Morytania Diary'), diaryPage('Western Provinces Diary'), caPage()]);
    const catalogue = build({ pages });
    expect(catalogue.diaries.map((area) => area.area)).toEqual(['Morytania', 'Western Provinces']);
    expect(catalogue.guide).toBeNull();
    expect(catalogue.missing).toEqual([]);
  });

  it('catalogue: Recipe for Disaster is counted once', () => {
    const catalogue = build();
    const parts = names.rows.filter((row) => row.parent === 'Recipe for Disaster').map((row) => row.game);

    // Its ten parts by the names of RuneLite's enum (the fixture's), 1 point each, and not the
    // quest itself, whose 10 the list shows beside them.
    expect(parts).toHaveLength(10);
    expect(parts.every((part) => questEnum().names.includes(part))).toBe(true);
    for (const part of parts) expect(catalogue.questPoints.get(questKey(part)), part).toBe(1);
    expect(catalogue.questPoints.has(questKey('Recipe for Disaster'))).toBe(false);
    expect(catalogue.byKey.get(questKey('Recipe for Disaster')).qp).toBe(10);
    expect(catalogue.questParts).toEqual({ [questKey('Recipe for Disaster')]: parts });
    expect(Object.keys(catalogue.questParts)).toEqual(['recipe for disaster']);
    // The points of the fixture list: every row but the quest's own, counted once. The list holds
    // 151 rows (132 quests, 19 miniquests at 0); without Recipe for Disaster's own row, 150.
    expect(catalogue.questPoints.size).toBe(150);
    const listed = [...readQuestList(fixtureList(), { names }).rows.values()];
    const sum = (rows) => rows.reduce((total, row) => total + row.qp, 0);
    expect([...catalogue.questPoints.values()].reduce((total, qp) => total + qp, 0)).toBe(sum(listed) - 10);
  });

  it('catalogue: a page of the bucket that is no quest of the list is left out', () => {
    // An invented page of the bucket, as the eight pages of the saved bucket that neither the
    // enum nor the list names ("Rogue Trader", …): no sync ever names it.
    const rows = [...questRows(), { page_name: 'Test Unlisted Quest', official_length: 'Short', requirements: 'None' }];
    const catalogue = build({ quests: { rows } });

    expect(catalogue.quests).toHaveLength(140);
    expect(catalogue.byKey.has(questKey('Test Unlisted Quest'))).toBe(false);
    expect(catalogue.problems).toEqual(['quests: 1 pages of the quest bucket are no quest of the quest list and are left out']);
    // Without the list it stands, since nothing says it is none.
    expect(build({ quests: { rows }, questList: null }).byKey.has(questKey('Test Unlisted Quest'))).toBe(true);
  });

  it("catalogue: a Combat Achievement task's monster joins its boss through caMonsters, a monster of no row is a group of its own", () => {
    const catalogue = build();

    // 91 monsters, each a group: 68 of them a boss of boss-keys.json, 23 of none.
    expect(catalogue.caByGroup.size).toBe(91);
    const vorkath = bossKeys.rows.find((row) => row.key === 'vorkath');
    expect(catalogue.caByGroup.get('vorkath').map((task) => task.monster)).toEqual(Array(11).fill('Vorkath'));
    expect(vorkath.caMonsters).toEqual(['Vorkath']);
    // The Aberrant Spectre is no boss: its one task is a group of its own, under its page.
    expect(catalogue.caByGroup.get('monster:Aberrant Spectre').map((task) => task.name)).toEqual(['Noxious Foe']);
    expect([...catalogue.caByGroup.keys()].filter((key) => key.startsWith('monster:'))).toHaveLength(23);
    // Every task stands in one group.
    expect([...catalogue.caByGroup.values()].flat()).toHaveLength(655);
  });

  it('catalogue: the milestones are the validated rows, their items by the item index', () => {
    // Rows written for the test in the shape of milestones.json (5.5).
    const row = (id, requires, have, validated = true) => ({ id, name: id, page: id, kind: 'equipment', requires, have, weight: 3, tags: [], evidence: [], validated, source: `https://oldschool.runescape.wiki/w/${id}` });
    const item = (name) => ({ t: 'item', names: [name] });
    const milestones = {
      rows: [
        row('test-gloves', { t: 'quest', quest: 'Recipe for Disaster' }, item('Barrows gloves')),
        row('test-not-validated', { t: 'skill', skill: 'attack', level: 60 }, item('Dragon defender'), false),
        row('test-unknown-item', { t: 'all', of: [{ t: 'skill', skill: 'attack', level: 60 }, item('Test Nothing')] }, null),
        row('test-gate', { t: 'quest', quest: 'Dragon Slayer II' }, null),
      ],
    };

    const catalogue = build({ milestones });

    expect(catalogue.milestones.map((milestone) => milestone.id)).toEqual(['test-gloves', 'test-gate']);
    // Barrows gloves are items 7462 and 23593 of the fixture index.
    expect(catalogue.milestones[0].have).toEqual({ t: 'item', anyOf: [7462, 23593], names: ['Barrows gloves'] });
    expect(catalogue.milestones[1].have).toBeNull();
    expect(catalogue.problems).toEqual(['milestones: "test-unknown-item" is left out: no item of the item index is called "Test Nothing"']);
    // Without the index no item resolves: a row with one is left out.
    expect(build({ milestones, index: null }).milestones.map((milestone) => milestone.id)).toEqual(['test-gate']);
    // The table's rows are not changed.
    expect(milestones.rows[0].have).toEqual(item('Barrows gloves'));
  });

  it('catalogue: an item a diary tier needs carries the ids of the index, and one the index does not know is manual', () => {
    // Western Provinces Easy with two lines written for the test in its table of additional
    // requirements: an item the fixture index holds, and one it does not.
    const page = diaryPage('Western Provinces Diary');
    const chompy = '|Reach 30 [[chompy bird|chompy]] or [[jubbly bird]] kills\n|}';
    const content = page.content.replace(chompy, `${chompy.slice(0, -3)}\n|-\n|{{plink|Barrows gloves}}\n|-\n|{{plink|Test Nothing}}\n|}`);
    expect(content).not.toBe(page.content);
    const pages = pagesValue([{ ...page, content }]);

    const easy = build({ pages }).diaries[0].tiers.easy.requires.of;

    expect(easy.slice(-2)).toEqual([{ t: 'item', anyOf: [7462, 23593], names: ['Barrows gloves'] }, { t: 'manual', text: 'Test Nothing' }]);
    // Without the index the item is read as the page writes it: not known.
    expect(build({ pages, index: null }).diaries[0].tiers.easy.requires.of.slice(-2)).toEqual([
      { t: 'item', anyOf: [], names: ['Barrows gloves'] }, { t: 'item', anyOf: [], names: ['Test Nothing'] },
    ]);
  });

  it('catalogue: the same datasets give equal catalogues', () => {
    expect(build()).toEqual(build());
  });
});
