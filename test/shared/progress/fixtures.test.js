// The fixtures under test/fixtures/progress and the helpers that hand them to the tests. The files
// are cut from saved wiki data by scripts/fixtures/cut-progress-fixtures.mjs; what is pinned here
// is what later tests rely on, so a re-cut that loses one of these fails here first.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BANK_PROGRESS, CHOSEN_QUESTS, DIARY_AREAS, DIARY_FIXTURES as CUTTER_DIARIES, bankSections, enumNames, milestoneQuests, questClosure, questListSlice,
} from '../../../scripts/fixtures/cut-progress-fixtures.mjs';
import {
  DIARY_FIXTURES, PROGRESS_BANKS, caCompletion, caPage, caRows, diaryPage, globals, guidePage, milestoneLeads, progressSections, questEnum, questListHtml,
  questRows, unlockableContent, unlocksPage,
} from './data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, '../../fixtures/progress');
const MILESTONE_PAGES = JSON.parse(readFileSync(path.resolve(HERE, '../../../scripts/data/milestone-pages.json'), 'utf8'));
const EXTRA = JSON.parse(readFileSync(path.resolve(HERE, '../../../scripts/fixtures/setup-extra-names.json'), 'utf8'));
const MILESTONES = JSON.parse(readFileSync(path.resolve(HERE, '../../../src/shared/data/milestones.json'), 'utf8'));
const TIERS = ['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster'];

// The test's own reading of a link: the target without its fragment, spaces for underscores, the
// first letter upper case.
const target = (link) => {
  const plain = link.split('#')[0].replaceAll('_', ' ').trim();
  return plain[0].toUpperCase() + plain.slice(1);
};
const linksIn = (text) => [...text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map((match) => target(match[1]));
const decode = (text) => text.replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');

// The quests a row of the quest bucket names as prerequisites: the links of the bullets under
// "Completion of the following quests", and the top-level lines "Completion of [[X]]" and
// "Completed [[X]]".
function prerequisitesOf(row) {
  const lines = String(row.requirements).split('\n');
  const found = [];
  let under = false;
  for (const line of lines) {
    const depth = /^\*+/.exec(line)?.[0].length ?? 0;
    if (depth === 1) under = /Completion of the following quests/i.test(line);
    if (under && depth >= 2) found.push(...linksIn(line));
    if (depth === 1 && /^\*\s*(?:Completion of|Completed)\s*\[\[/i.test(line)) found.push(...linksIn(line).slice(0, 1));
  }
  return found;
}
// The quests of a diary page's "Quest requirements" tables: the link of the row after each
// `|- data-rowid="…"`.
function diaryQuests(content) {
  return [...content.matchAll(/^\|- data-rowid="[^"]*"\n\|\[\[([^\]|]+)/gm)].map((match) => target(match[1]));
}

describe('progress fixtures', () => {
  it('fixtures: four diary pages, each with its header line and four tabs', () => {
    expect(DIARY_FIXTURES).toEqual(CUTTER_DIARIES);
    // Revisions of R1 (2026-10-15), as the saved answer gives them.
    expect(DIARY_FIXTURES.map((title) => [diaryPage(title).title, diaryPage(title).revid, diaryPage(title).timestamp])).toEqual([
      ['Western Provinces Diary', 15366405, '2026-10-05T23:23:48Z'],
      ['Morytania Diary', 15372067, '2026-10-13T17:16:21Z'],
      ['Lumbridge & Draynor Diary', 15362921, '2026-10-03T16:11:45Z'],
      ['Kourend & Kebos Diary', 15366020, '2026-10-05T20:28:32Z'],
    ]);
    for (const title of DIARY_FIXTURES) {
      const { content } = diaryPage(title);
      expect(content, title).toContain(`{{Infobox Achievement Diary\n|name = ${title}\n`);
      expect(content, title).toContain('==Overview==');
      expect(content, title).toMatch(/<tabber>[\s\S]*\|-\|\nEasy=[\s\S]*\|-\|\nMedium=[\s\S]*\|-\|\nHard=[\s\S]*\|-\|\nElite=/);
      for (const tier of ['Easy', 'Medium', 'Hard', 'Elite']) expect(content, `${title} ${tier}`).toMatch(new RegExp(`^==${tier}==$`, 'm'));
      expect(content.match(/\{\{DiarySkillStats/g), title).toHaveLength(4);
    }
    expect(() => diaryPage('Varrock Diary')).toThrow(/no diary page/);

    // The other pages of R1, whole, with their revisions.
    expect([guidePage(), unlocksPage(), caPage()].map((page) => [page.title, page.revid])).toEqual([
      ['Optimal quest guide', 15358869],
      ['Template:Optimal quest guide/Recommended Quests', 15302834],
      ['Combat Achievements', 15372533],
    ]);
    expect(guidePage().content.match(/^\|- data-rowid=/gm).length).toBeGreaterThan(200);
    expect(unlocksPage().content).toMatch(/^====Skills and training methods====$/m);
    // The page's table of tiers, whose last column is the points required for rewards.
    expect(caPage().content).toContain('!Points required for rewards');
    expect(unlockableContent()).toMatch(/==Transportation==/);

    // R4's globals: every {{Globals|<key>}} the Combat Achievements page and the diary pages write
    // has its number (the 21 keys of GLOBALS_KEYS in fetch-3b.mjs).
    expect(Object.keys(globals())).toHaveLength(21);
    expect(Object.values(globals()).every((value) => Number.isInteger(value) && value > 0)).toBe(true);
    const written = [caPage(), ...DIARY_FIXTURES.map(diaryPage)].flatMap((page) => [...page.content.matchAll(/\{\{Globals\|([^}|]+)\}\}/g)].map((match) => match[1]));
    expect(written.length).toBeGreaterThan(20);
    expect(written.filter((key) => !Object.hasOwn(globals(), key))).toEqual([]);
    expect([globals()['quest points'], globals()['ca easy points'], globals()['ca gm points']]).toEqual([343, 41, 2697]);
  });

  it('fixtures: the quest rows hold every quest the fixture quests and diary pages name as a prerequisite', () => {
    const rows = questRows();
    const pages = new Set(rows.map((row) => row.page_name));
    // The chosen quests; "Recipe for Disaster" as the rows of its pages: the ten subquests and the
    // eleven rows of its full guide.
    for (const name of CHOSEN_QUESTS.filter((each) => each !== 'Recipe for Disaster')) expect(pages.has(name), name).toBe(true);
    expect(rows.filter((row) => row.page_name === 'Recipe for Disaster/Full guide')).toHaveLength(11);
    expect([...pages].filter((page) => page.startsWith('Recipe for Disaster/') && page !== 'Recipe for Disaster/Full guide')).toHaveLength(10);
    // Every field of the bucket's schema (ironman_concerns only where the wiki wrote one).
    for (const row of rows) {
      expect(Object.keys(row).sort().filter((key) => key !== 'ironman_concerns'), row.page_name)
        .toEqual(['description', 'enemies_to_defeat', 'items_required', 'json', 'official_difficulty', 'official_length', 'page_name', 'requirements', 'start_point'].filter((key) => Object.hasOwn(row, key)));
      expect(typeof row.requirements, row.page_name).toBe('string');
    }
    expect(rows.find((row) => row.page_name === 'Dragon Slayer II').items_required).toContain('*8 [[oak plank]]s');

    // The closure, by the test's own reading of the requirements and of the diary tables. A link
    // there names a quest when RuneLite's enum holds its name or it is a page of Recipe for
    // Disaster; the bullets under "Completion of the following quests" link other things too
    // ("100 [[Kudos]]", "[[Balloon transport system#Grand Tree|Balloon flight route]]").
    const gameNames = new Set(questEnum().names.map((name) => name.toLowerCase()));
    const isQuest = (link) => gameNames.has(link.toLowerCase()) || link.startsWith('Recipe for Disaster/');
    const named = new Set([...rows.flatMap(prerequisitesOf), ...DIARY_FIXTURES.flatMap((title) => diaryQuests(diaryPage(title).content))].filter(isQuest));
    expect(named.size).toBeGreaterThan(60);
    expect(named.has('Recipe for Disaster/Freeing King Awowogei')).toBe(true);
    const lowerPages = new Set([...pages].map((page) => page.toLowerCase()));
    expect([...named].filter((quest) => !lowerPages.has(quest.toLowerCase()))).toEqual([]);
    // The cutter's closure over the fixtures, with the quests of the milestones, gives the fixtures again.
    expect(questClosure(rows, DIARY_FIXTURES.map(diaryPage), milestoneQuests(MILESTONES))).toEqual(rows);
  });

  it('fixtures: the quest rows hold every quest the fixture milestones name, with its prerequisites', () => {
    const rows = questRows();
    const pages = new Set(rows.map((row) => row.page_name.toLowerCase()));
    const named = milestoneQuests(MILESTONES);
    // The quests of the requires and have trees of every row of milestones.json, each once: 29, in
    // the table's order King's Ransom (Chivalry), Mage Arena I, Animal Magnetism, Dragon Slayer II,
    // Recipe for Disaster, The Eyes of Glouphrie, Monkey Madness I, The Fremennik Isles, The
    // Fremennik Exiles, Underground Pass, Cabin Fever, Fairytale I, Lost City, Desert Treasure I,
    // Lunar Diplomacy, A Kingdom Divided, Fairytale II, Tree Gnome Village, Monkey Madness II, Ghosts
    // Ahoy, The Grand Tree, Eagles' Peak, Enlightened Journey, A Taste of Hope, Client of Kourend,
    // Troll Stronghold, Song of the Elves, Bone Voyage and Enter the Abyss.
    expect(named).toHaveLength(29);
    expect(named).toEqual(expect.arrayContaining(["King's Ransom", 'Recipe for Disaster', 'Mage Arena I', 'The Fremennik Exiles', 'A Kingdom Divided', 'Enter the Abyss']));
    expect(named.filter((quest) => !pages.has(quest.toLowerCase()))).toEqual([]);
    // The prerequisites of each, by the test's own reading of their rows (the closure follows them
    // further down).
    const gameNames = new Set(questEnum().names.map((name) => name.toLowerCase()));
    const own = rows.filter((row) => named.some((quest) => quest.toLowerCase() === row.page_name.toLowerCase()));
    const prerequisites = own.flatMap(prerequisitesOf).filter((link) => gameNames.has(link.toLowerCase()));
    // The Fremennik Exiles needs Mountain Daughter, which only a milestone's quest brings.
    expect(prerequisites).toContain('Mountain Daughter');
    expect(prerequisites.filter((quest) => !pages.has(quest.toLowerCase()))).toEqual([]);
    // Six pages came with the milestones (task 6): five quests and the miniquest Mage Arena I; their
    // rows stand in the bucket's order with the others.
    const without = questClosure(rows, DIARY_FIXTURES.map(diaryPage)).map((row) => row.page_name);
    expect(rows.map((row) => row.page_name).filter((page) => !without.includes(page))).toEqual([
      'Mountain Daughter', 'The Fremennik Isles', 'Mage Arena I', 'A Taste of Hope', 'The Fremennik Exiles', 'A Kingdom Divided',
    ]);
    // The rule on a table written for the test: quests of either tree, each once; a quest the
    // bucket lacks stops the cut.
    const table = { rows: [{ requires: { t: 'all', of: [{ t: 'quest', quest: 'Lost City' }, { t: 'skill', skill: 'crafting', level: 31 }] }, have: null }, { requires: { t: 'quest', quest: 'Lost City' }, have: { t: 'quest', quest: 'Nature Spirit' } }] };
    expect(milestoneQuests(table)).toEqual(['Lost City', 'Nature Spirit']);
    expect(milestoneQuests(null)).toEqual([]);
    expect(() => questClosure(rows, [], ['Test Lost Quest'])).toThrow(/no row of the milestones' quest "Test Lost Quest"/);
  });

  it('fixtures: the quest list holds every miniquest row, and the rows of the fixture quests', () => {
    const html = questListHtml();
    const sections = html.split('<div class="mw-heading mw-heading2">').slice(1);
    expect(sections.map((section) => /<h2 id="([^"]+)"/.exec(section)[1])).toEqual(['Free-to-play_quests', "Members'_quests", 'Miniquests']);
    const rowsOf = (section) => [...section.matchAll(/<tr data-rowid="([^"]*)">/g)].map((match) => decode(match[1]));
    const [free, members, mini] = sections.map(rowsOf);
    // The wiki's list holds 19 miniquests (its own words: "There are a total of 19 miniquests").
    expect(mini).toHaveLength(19);
    expect(mini).toEqual(expect.arrayContaining(["Alfred Grimhand's Barcrawl", 'Enter the Abyss']));
    // The quest tables keep a quest-point column; the miniquest table has none.
    expect(sections[0]).toContain('data-skill="Quest points"');
    expect(sections[2]).not.toContain('data-skill="Quest points"');
    // The rows of the quest tables are those of the fixture quests and Recipe for Disaster itself.
    const pages = new Set(questRows().map((row) => row.page_name));
    expect([...free, ...members].filter((id) => !pages.has(id) && id !== 'Recipe for Disaster')).toEqual([]);
    for (const quest of ["Cook's Assistant", 'Dragon Slayer II', 'Recipe for Disaster', 'Recipe for Disaster/Freeing Evil Dave', 'Monkey Madness II', 'Song of the Elves']) {
      expect([...free, ...members], quest).toContain(quest);
    }
    // 14 free-to-play rows, 118 members' rows and the 19 miniquests.
    expect([free.length, members.length, mini.length]).toEqual([14, 118, 19]);
    // The cutter's slice of the slice is the slice.
    expect(questListSlice(html, (id) => pages.has(id) || id === 'Recipe for Disaster')).toBe(html);
  });

  it("fixtures: quest-enum.json names the commit and holds the names in the enum's order", () => {
    const { commit, file, names } = questEnum();
    // R8: the commit at the head of RuneLite's master on 2026-10-15.
    expect(commit).toBe('e98399f931c60bfa8e42f924da850f508ec8e00d');
    expect(file).toBe('runelite-api/src/main/java/net/runelite/api/Quest.java');
    expect(names).toHaveLength(213);
    expect(new Set(names).size).toBe(213);
    expect(names.slice(0, 3)).toEqual(['Animal Magnetism', 'Another Slice of H.A.M.', 'The Ascent of Arceuus']);
    expect(names.at(-1)).toBe('Crab Quest');
    // The parent and its ten parts, as the game names them.
    expect(names.filter((name) => name.startsWith('Recipe for Disaster'))).toEqual([
      'Recipe for Disaster',
      "Recipe for Disaster - Another Cook's Quest", 'Recipe for Disaster - Mountain Dwarf', 'Recipe for Disaster - Wartface & Bentnoze',
      'Recipe for Disaster - Pirate Pete', 'Recipe for Disaster - Lumbridge Guide', 'Recipe for Disaster - Evil Dave',
      'Recipe for Disaster - Skrach Uglogwee', 'Recipe for Disaster - Sir Amik Varze', 'Recipe for Disaster - King Awowogei',
      'Recipe for Disaster - Culinaromancer',
    ]);
    // The cutter's pattern on a source in the enum's shape: escapes read, other members ignored.
    expect(enumNames('class X {}\npublic enum Quest\n{\n\tA_B(1, "A \\"B\\""),\n\tC(2, "C", 3),\n\t;\n\tprivate final int id;\n}\n')).toEqual(['A "B"', 'C']);
    expect(() => enumNames('public class Other {}')).toThrow(/enum Quest/);
  });

  it('fixtures: the Combat Achievement rows are 655, with the completion figure of each', () => {
    const rows = caRows();
    expect(rows).toHaveLength(655);
    expect(rows.map((row) => row.id)).toEqual(Array.from({ length: 655 }, (_, i) => i));
    for (const row of rows) expect(Object.keys(row).sort(), String(row.id)).toEqual(['id', 'monster', 'name', 'page_name', 'task', 'tier', 'type']);
    // By tier, as plan section 2.1 counted them.
    expect(TIERS.map((tier) => rows.filter((row) => row.tier === tier).length)).toEqual([41, 64, 89, 166, 173, 122]);
    // The wiki's completion figures: one per task id, a percentage.
    const completion = caCompletion();
    expect([completion.title, completion.revid, completion.timestamp]).toEqual(['Module:Combat Achievements/completion.json', 15325694, '2026-08-31T00:44:46Z']);
    const figures = JSON.parse(completion.content);
    expect(Object.keys(figures).map(Number).sort((a, b) => a - b)).toEqual(rows.map((row) => row.id));
    expect(Object.values(figures).every((value) => typeof value === 'number' && value >= 0 && value <= 100)).toBe(true);
    expect(figures['0']).toBe(69.9);
  });

  it('fixtures: sections.json has the eight banks, twelve areas each, and task ids of the rows', () => {
    expect(PROGRESS_BANKS).toEqual(Object.keys(BANK_PROGRESS));
    const tierIds = (tier) => caRows().filter((row) => row.tier === tier).map((row) => row.id);
    const doneTiers = (bank, tier) => Object.entries(progressSections(bank).diaries).filter(([, tiers]) => tiers[tier]).map(([area]) => area);
    for (const bank of PROGRESS_BANKS) {
      const sections = progressSections(bank);
      expect(Object.keys(sections), bank).toEqual(['diaries', 'caDone', 'openQuests']);
      expect(Object.keys(sections.diaries), bank).toEqual(DIARY_AREAS);
      for (const tiers of Object.values(sections.diaries)) expect(Object.keys(tiers)).toEqual(['easy', 'medium', 'hard', 'elite']);
      expect(Object.keys(sections.caDone), bank).toEqual(TIERS);
      // The lowest ids of each tier.
      for (const tier of TIERS) expect(sections.caDone[tier], `${bank} ${tier}`).toEqual(tierIds(tier).slice(0, sections.caDone[tier].length));
    }
    // The four diary areas of the fixtures are areas of the exporter.
    expect(DIARY_FIXTURES.map((title) => title.replace(/ Diary$/, '')).every((area) => DIARY_AREAS.includes(area))).toBe(true);

    expect(TIERS.map((tier) => progressSections('early').caDone[tier].length)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(['easy', 'medium', 'hard', 'elite'].map((tier) => doneTiers('early', tier).length)).toEqual([0, 0, 0, 0]);
    // mid: Easy and Medium of eight areas, Hard of Varrock and Lumbridge & Draynor; Combat
    // Achievements Easy and Medium complete and 30 Hard tasks.
    expect(['easy', 'medium', 'hard', 'elite'].map((tier) => doneTiers('mid', tier).length)).toEqual([8, 8, 2, 0]);
    expect(doneTiers('mid', 'hard')).toEqual(['Lumbridge & Draynor', 'Varrock']);
    expect(progressSections('mid').diaries['Western Provinces']).toEqual({ easy: false, medium: false, hard: false, elite: false });
    expect(TIERS.map((tier) => progressSections('mid').caDone[tier].length)).toEqual([41, 64, 30, 0, 0, 0]);
    // late: every Hard, five Elites; up to Master complete and 40 Grandmaster tasks.
    expect(['easy', 'medium', 'hard', 'elite'].map((tier) => doneTiers('late', tier).length)).toEqual([12, 12, 12, 5]);
    expect(TIERS.map((tier) => progressSections('late').caDone[tier].length)).toEqual([41, 64, 89, 166, 173, 40]);
    // edge: as mid, with two quests open.
    expect({ ...progressSections('edge'), openQuests: [] }).toEqual(progressSections('mid'));
    expect(progressSections('edge').openQuests).toEqual(['Monkey Madness II', 'Song of the Elves']);
    for (const bank of ['early', 'mid', 'late']) expect(progressSections(bank).openQuests, bank).toEqual([]);
    // void and sets, the banks of the set alternative plan (task 4, problem P1): the progress of the
    // bank at whose levels each stands, late and mid.
    expect(progressSections('void')).toEqual(progressSections('late'));
    expect(progressSections('sets')).toEqual(progressSections('mid'));
    // The banks of the stage 3b part 2 plan stand at the progress of the mid bank.
    for (const bank of ['skiller', 'skiller-low']) expect(progressSections(bank), bank).toEqual(progressSections('mid'));
    // The cutter's rule over the fixture rows gives the file.
    expect(bankSections(caRows())).toEqual(Object.fromEntries(PROGRESS_BANKS.map((bank) => [bank, progressSections(bank)])));
    expect(() => progressSections('main')).toThrow(/no bank/);
  });

  it('fixtures: the lead sections of every milestone page, and the items of the fixture quests in the setup list', () => {
    const leads = milestoneLeads();
    for (const title of MILESTONE_PAGES.titles) {
      const page = leads.get(title);
      expect(page, title).toBeDefined();
      expect(typeof page.content, title).toBe('string');
      expect(Number.isInteger(page.revid), title).toBe(true);
    }
    // Three Slayer unlocks lead to one page.
    expect(leads.get('Malevolent masquerade')).toBe(leads.get('Slayer Rewards'));
    expect(new Set(MILESTONE_PAGES.titles.map((title) => leads.get(title).title)).size).toBe(71);
    // A lead section: the page's text up to its first heading.
    expect([...leads.values()].every((page) => !/^==[^=]/m.test(page.content))).toBe(true);

    // Every item the setup list holds for the quests is an item link of a fixture quest.
    const itemLinks = new Set(questRows().flatMap((row) => linksIn(String(row.items_required ?? ''))).map((name) => name.toLowerCase()));
    expect(EXTRA.questItems.length).toBeGreaterThan(400);
    expect(EXTRA.questItems.filter((name) => !itemLinks.has(name.toLowerCase()))).toEqual([]);
    for (const name of ['Oak plank', 'Swamp paste', 'Ghostspeak amulet', 'Egg', 'Pot of flour']) expect(EXTRA.questItems, name).toContain(name);
  });

  it('fixtures: no file holds account data, and the values cannot be changed by a test', () => {
    const ACCOUNT_KEYS = ['rsn', 'accountHash', 'displayName', 'bank', 'inventory'];
    const keysOf = (value) => {
      if (value === null || typeof value !== 'object') return [];
      return [...(Array.isArray(value) ? [] : Object.keys(value)), ...Object.values(value).flatMap(keysOf)];
    };
    const files = readdirSync(DIR, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    expect(files.map((entry) => path.relative(DIR, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort()).toEqual([
      'README.md', 'ca-completion.json', 'ca-rows.json', 'combat-achievements.wiki.txt',
      'diaries/kourend-kebos-diary.wiki.txt', 'diaries/lumbridge-draynor-diary.wiki.txt', 'diaries/morytania-diary.wiki.txt', 'diaries/western-provinces-diary.wiki.txt',
      'globals.json', 'milestone-leads.json', 'optimal-quest-guide.wiki.txt', 'quest-enum.json', 'quest-list.html', 'quest-rows.json', 'recommended-quests.wiki.txt',
      'sections.json', 'unlockable-content.wiki.txt',
    ]);
    for (const entry of files.filter((each) => each.name.endsWith('.json'))) {
      const keys = new Set(keysOf(JSON.parse(readFileSync(path.join(entry.parentPath, entry.name), 'utf8'))));
      expect(ACCOUNT_KEYS.filter((key) => keys.has(key)), entry.name).toEqual([]);
    }
    expect(readFileSync(path.join(DIR, 'README.md'), 'utf8')).toMatch(/sections\.json` is invented/);

    expect(questRows()).toBe(questRows());
    expect(() => questRows().push({})).toThrow(TypeError);
    expect(() => { caRows()[0].tier = 'Master'; }).toThrow(TypeError);
    expect(() => { diaryPage('Morytania Diary').content = ''; }).toThrow(TypeError);
    expect(() => { progressSections('mid').diaries.Varrock.easy = false; }).toThrow(TypeError);
  });
});
