// The Achievement Diary pages (stage 3b part 1 plan 5.3, D7, D15, D28), read from the four fixture
// pages cut from the saved answer of R1. Every tier pinned here is worked out by hand from the
// fixture page: its tab of the overview (DiarySkillStats, the table "Quest requirements" and the
// table "Additional requirements"), its own task table under ==<Tier>== and its ===Rewards===.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseExporterSnapshot } from '../../../src/main/sync/exporter.js';
import { DIARY_PAGES, readDiaryPage } from '../../../src/shared/progress/diaries.js';
import { readQuestList, readQuestRows } from '../../../src/shared/progress/quests.js';
import { findDiary } from '../../../src/shared/requirements/evaluate.js';
import { DIARY_TITLES } from '../../../scripts/data/fetch-3b.mjs';
import { DIARY_AREAS } from '../../../scripts/fixtures/cut-progress-fixtures.mjs';
import { diaryPage, globals, questListHtml, questRows } from './data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const json = (file) => JSON.parse(readFileSync(path.resolve(HERE, file), 'utf8'));
const names = json('../../../src/shared/data/quest-names.json');
const bossKeys = json('../../../src/shared/data/boss-keys.json');
const exporterFixture = json('../../fixtures/exporter-logged-in.json');

const quests = readQuestRows(questRows(), { names, bossKeys, list: readQuestList(questListHtml(), { names }) }).quests;
const options = { quests, bossKeys, globals: globals() };
const read = (title, given = options) => readDiaryPage(title, diaryPage(title).content, given);
const tierOf = (title, tier) => read(title).area.tiers[tier];

const quest = (name, state = 'completed') => ({ t: 'quest', quest: name, state });
const skill = (key, level, boostable) => ({ t: 'skill', skill: key, level, ...(boostable === undefined ? {} : { boostable }) });
const manual = (text) => ({ t: 'manual', text });
const kc = (boss) => ({ t: 'kc', boss, n: 1 });
const all = (...of) => ({ t: 'all', of });

describe('diaries', () => {
  it('diaries: DIARY_PAGES are the twelve pages of R1 in the order of the exporter, each area its name', () => {
    expect(DIARY_PAGES).toEqual(DIARY_TITLES);
    expect(DIARY_PAGES.map((title) => title.replace(/ Diary$/, ''))).toEqual(DIARY_AREAS);
    expect(Object.isFrozen(DIARY_PAGES)).toBe(true);
  });

  it('diaries: the four tiers of Western Provinces as worked out by hand from the fixture page', () => {
    const { area, problems } = read('Western Provinces Diary');
    expect(problems).toEqual([]);
    expect([area.area, area.page, Object.keys(area.tiers)]).toEqual(['Western Provinces', 'Western Provinces Diary', ['easy', 'medium', 'hard', 'elite']]);

    // Easy=: Mining 15, Ranged 30 (RangedNotes {{boostable|n}}), Cooking 30, Fletching 20, Hunter 9,
    // Combat 40; quests Big Chompy Bird Hunting, Rune Mysteries; "Reach 30 [[chompy bird|chompy]]
    // or [[jubbly bird]] kills". ==Easy== has 11 tasks.
    const { easy, medium, hard, elite } = area.tiers;
    expect(easy.requires).toEqual(all(
      skill('mining', 15), skill('ranged', 30, false), skill('cooking', 30), skill('fletching', 20), skill('hunter', 9),
      { t: 'combat', level: 40 },
      quest('Big Chompy Bird Hunting'), quest('Rune Mysteries'),
      manual('Reach 30 chompy or jubbly bird kills'),
    ));
    expect([easy.soft, easy.tasks]).toEqual([null, 11]);

    // Medium=: fifteen levels with Ranged not boostable, Combat 70; three quests; two partial
    // completions and the chompy line. ==Medium== has 13 tasks.
    expect(medium.requires).toEqual(all(
      skill('mining', 40), skill('agility', 37), skill('smithing', 30), skill('herblore', 18), skill('fishing', 46), skill('ranged', 30, false),
      skill('cooking', 42), skill('crafting', 25), skill('firemaking', 35), skill('magic', 46), skill('fletching', 20), skill('woodcutting', 35),
      skill('construction', 5), skill('hunter', 31),
      { t: 'combat', level: 70 },
      quest('Big Chompy Bird Hunting'), quest("Eagles' Peak"), quest('The Eyes of Glouphrie'),
      quest('Monkey Madness I', 'partial'), quest('One Small Favour', 'partial'),
      manual('Reach 125 chompy or jubbly bird kills'),
    ));
    expect([medium.soft, medium.tasks]).toEqual([null, 13]);

    // Hard=: sixteen levels, Combat 100, Quest 100; four quests, the Awowogei row by its link;
    // "Started [[Mourning's End Part I]]", "Defeat [[Zulrah]]", the chompy line. 13 tasks.
    expect(hard.requires).toEqual(all(
      skill('mining', 70), skill('agility', 56), skill('smithing', 45), skill('herblore', 18), skill('fishing', 62), skill('ranged', 70, false),
      skill('thieving', 75), skill('cooking', 70), skill('crafting', 40), skill('firemaking', 50), skill('magic', 66), skill('fletching', 20),
      skill('woodcutting', 50), skill('farming', 68), skill('construction', 65), skill('hunter', 69),
      { t: 'combat', level: 100 }, { t: 'qp', points: 100 },
      quest("Eagles' Peak"), quest('The Eyes of Glouphrie'), quest('Recipe for Disaster - King Awowogei'), quest('Swan Song'),
      quest("Mourning's End Part I", 'started'), kc('zulrah'), manual('Reach 300 chompy or jubbly bird kills'),
    ));
    expect([hard.soft, hard.tasks]).toEqual([null, 13]);

    // Elite=: twenty-two levels (Ranged and Slayer not boostable), Combat 100, Quest 100; the same
    // four quests; five additional lines. 7 tasks.
    expect(elite.requires).toEqual(all(
      skill('attack', 42), skill('hitpoints', 42), skill('mining', 70), skill('strength', 42), skill('agility', 85), skill('smithing', 45),
      skill('defence', 42), skill('herblore', 18), skill('fishing', 62), skill('ranged', 70, false), skill('thieving', 85), skill('cooking', 70),
      skill('prayer', 22), skill('crafting', 40), skill('firemaking', 50), skill('magic', 66), skill('fletching', 85), skill('woodcutting', 50),
      skill('slayer', 93, false), skill('farming', 75), skill('construction', 65), skill('hunter', 69),
      { t: 'combat', level: 100 }, { t: 'qp', points: 100 },
      quest("Eagles' Peak"), quest('The Eyes of Glouphrie'), quest('Recipe for Disaster - King Awowogei'), quest('Swan Song'),
      quest("Mourning's End Part I", 'started'), kc('thermonuclear-smoke-devil'), kc('zulrah'),
      manual('Reach 1,000 chompy or jubbly bird kills'), manual('Acquire and wear any complete void set'),
    ));
    expect([elite.soft, elite.tasks]).toEqual([null, 7]);
  });

  it('diaries: one tier of each of the three other fixture pages as worked out by hand', () => {
    // Kourend & Kebos Easy=: five levels (Construction not boostable), no Combat, no Quest; the
    // quest Druidic Ritual; no table of additional requirements. ==Easy== has 12 tasks (a row
    // separator before the table's end opens no task).
    const kourend = tierOf('Kourend & Kebos Diary', 'easy');
    expect(kourend.requires).toEqual(all(
      skill('mining', 15), skill('herblore', 12), skill('fishing', 20), skill('thieving', 25), skill('construction', 25, false),
      quest('Druidic Ritual'),
    ));
    expect([kourend.soft, kourend.forQuest, kourend.tasks]).toEqual([null, [], 12]);

    // Morytania Hard=: twenty levels, Combat 20, Quest 12; five quests; "Started [[The Great Brain
    // Robbery]]" and "Completion of the [[Knight Waves Training Grounds]]", a miniquest with no row of
    // the quest bucket and no name in RuneLite's enum, so manual. 10 tasks.
    const morytania = tierOf('Morytania Diary', 'hard');
    expect(morytania.requires).toEqual(all(
      skill('attack', 20), skill('mining', 55), skill('agility', 71), skill('smithing', 50, false), skill('defence', 70, false), skill('herblore', 22),
      skill('fishing', 50), skill('ranged', 40, false), skill('thieving', 53, false), skill('cooking', 40), skill('prayer', 70, false), skill('crafting', 45, false),
      skill('firemaking', 50), skill('magic', 66), skill('fletching', 10), skill('woodcutting', 50), skill('slayer', 58), skill('farming', 53),
      skill('construction', 50), skill('hunter', 29),
      { t: 'combat', level: 20 }, { t: 'qp', points: 12 },
      quest('Desert Treasure I'), quest('Dwarf Cannon'), quest('Ghosts Ahoy'), quest('In Aid of the Myreque'), quest('Lair of Tarn Razorlor'),
      quest('The Great Brain Robbery', 'started'), manual('Completion of the Knight Waves Training Grounds'),
    ));
    expect([morytania.soft, morytania.tasks]).toEqual([null, 10]);

    // Lumbridge & Draynor Elite=: twenty-four levels; the notes of Attack, Strength and Runecraft
    // are footnotes, not {{boostable}}, so those leaves say nothing of a boost; Combat 85;
    // `Quest = {{Globals|quest points}}`, 343 by R4; the quest row "[[Quests/List|All quests]]" is
    // every quest point, the same leaf, held once; one additional line. 6 tasks.
    const lumbridge = tierOf('Lumbridge & Draynor Diary', 'elite');
    expect(lumbridge.requires).toEqual(all(
      skill('attack', 50), skill('hitpoints', 50, false), skill('mining', 72), skill('strength', 70), skill('agility', 70, false), skill('smithing', 88),
      skill('defence', 65, false), skill('herblore', 70, false), skill('fishing', 62), skill('ranged', 70), skill('thieving', 78), skill('cooking', 72),
      skill('prayer', 52, false), skill('crafting', 70, false), skill('firemaking', 75, false), skill('magic', 75, false), skill('fletching', 70, false),
      skill('woodcutting', 75), skill('runecraft', 76), skill('slayer', 74, false), skill('farming', 70, false), skill('construction', 70, false),
      skill('hunter', 70, false), skill('sailing', 62, false),
      { t: 'combat', level: 85 }, { t: 'qp', points: 343 },
      manual('Access to the Bones to Peaches spell from the Mage Training Arena'),
    ));
    expect([lumbridge.soft, lumbridge.tasks]).toEqual([null, 6]);

    // Lumbridge & Draynor Hard=: "[[Recipe for Disaster]] fully completed" is the quest with parts,
    // by the game's name of the parent (D28).
    expect(tierOf('Lumbridge & Draynor Diary', 'hard').requires.of.filter((leaf) => leaf.t === 'quest')).toEqual([
      quest('Animal Magnetism'), quest('Another Slice of H.A.M.'), quest('Recipe for Disaster'), quest('Rune Mysteries'), quest('Tears of Guthix'),
      quest('Fairytale II - Cure a Queen', 'started'),
    ]);
  });

  it('diaries: each line form of Western Provinces', () => {
    const tiers = read('Western Provinces Diary').area.tiers;
    const leaves = (tier, t) => tiers[tier].requires.of.filter((leaf) => leaf.t === t);
    // The bare links of the quest table: completed quests, by the game's name.
    expect(leaves('easy', 'quest')).toEqual([quest('Big Chompy Bird Hunting'), quest('Rune Mysteries')]);
    // Medium's "Partial completion of [[Monkey Madness I]]" and "… of [[One Small Favour]]".
    expect(leaves('medium', 'quest').slice(3)).toEqual([quest('Monkey Madness I', 'partial'), quest('One Small Favour', 'partial')]);
    // The row `|- data-rowid="Recipe for Disaster/King Awowogei"` reads
    // "[[Recipe for Disaster/Freeing King Awowogei]] subquest": the subquest of the link, by the
    // fixture enum's name; the row id is not read.
    for (const tier of ['hard', 'elite']) {
      const names = leaves(tier, 'quest').map((leaf) => leaf.quest);
      expect(names).toContain('Recipe for Disaster - King Awowogei');
      expect(names).not.toContain('Recipe for Disaster/King Awowogei');
      expect(names).not.toContain('Recipe for Disaster/Freeing King Awowogei');
      // "Started [[Mourning's End Part I]]".
      expect(leaves(tier, 'quest').at(-1)).toEqual(quest("Mourning's End Part I", 'started'));
    }
    // "Defeat [[Zulrah]]" and "Defeat the [[Thermonuclear smoke devil]]": a kill of the boss's key.
    expect(leaves('hard', 'kc')).toEqual([kc('zulrah')]);
    expect(leaves('elite', 'kc')).toEqual([kc('thermonuclear-smoke-devil'), kc('zulrah')]);
    // Each chompy line is manual, one only the user can answer.
    expect(['easy', 'medium', 'hard', 'elite'].map((tier) => leaves(tier, 'manual')[0].text)).toEqual([
      'Reach 30 chompy or jubbly bird kills', 'Reach 125 chompy or jubbly bird kills', 'Reach 300 chompy or jubbly bird kills', 'Reach 1,000 chompy or jubbly bird kills',
    ]);
    // Without the boss table a "Defeat" line is manual.
    expect(readDiaryPage('Western Provinces Diary', diaryPage('Western Provinces Diary').content, { ...options, bossKeys: null }).area.tiers.hard.requires.of)
      .toContainEqual(manual('Defeat Zulrah'));
  });

  it('diaries: forQuest holds the levels no task of the tier names', () => {
    const tiers = read('Western Provinces Diary').area.tiers;
    // Easy: Ranged 30 and Cooking 30 (Big Chompy Bird Hunting's); the task table names Mining 15,
    // Fletching 20 and Hunter 9, each at the level of DiarySkillStats.
    expect(tiers.easy.forQuest).toEqual(['ranged', 'cooking']);
    // Medium: the table names Agility 37, Hunter 31, Fishing 46, Woodcutting 35, Firemaking 35,
    // Cooking 42 (and "29-42", at most 42) and Mining 40; nothing of Smithing, Herblore, Ranged,
    // Crafting, Magic, Fletching or Construction.
    expect(tiers.medium.forQuest).toEqual(['smithing', 'herblore', 'ranged', 'crafting', 'magic', 'fletching', 'construction']);
    // Hard: Agility 56 over the table's 48, Cooking 70 over 62, Magic 66 over 64; Smithing,
    // Herblore, Crafting and Fletching named by no task.
    expect(tiers.hard.forQuest).toEqual(['agility', 'smithing', 'herblore', 'cooking', 'crafting', 'magic', 'fletching']);
    // Elite: task 5 (the void set) names Combat 40, Prayer 22, Attack, Strength, Defence,
    // Hitpoints, Ranged and Magic 42, so Attack, Strength, Defence, Hitpoints and Prayer are named
    // at their level; Ranged 70 and Magic 66 are above 42; Mining, Smithing, Herblore, Fishing,
    // Cooking, Crafting, Firemaking, Woodcutting, Construction and Hunter are named by no task.
    expect(tiers.elite.forQuest).toEqual([
      'mining', 'smithing', 'herblore', 'fishing', 'ranged', 'cooking', 'crafting', 'firemaking', 'magic', 'woodcutting', 'construction', 'hunter',
    ]);
    // Every forQuest skill is one of the tier's skill leaves, which stay hard leaves.
    for (const tier of Object.values(tiers)) {
      const skills = tier.requires.of.filter((leaf) => leaf.t === 'skill').map((leaf) => leaf.skill);
      expect(tier.forQuest.filter((key) => !skills.includes(key))).toEqual([]);
    }

    // Morytania Hard: the table names Magic 66, Construction 50, Agility 71 and 65, Farming 47 and
    // 53, Woodcutting 50, Firemaking 50, Slayer 58, Prayer 70, Defence 70 and Mining 55.
    expect(tierOf('Morytania Diary', 'hard').forQuest).toEqual(['attack', 'smithing', 'herblore', 'fishing', 'ranged', 'thieving', 'cooking', 'crafting', 'fletching', 'hunter']);
    // Lumbridge & Draynor Elite: the table names Thieving 78, Agility, Ranged and Strength 70,
    // Woodcutting 75, Smithing 88 and Runecraft 76, 57 and 38.
    expect(tierOf('Lumbridge & Draynor Diary', 'elite').forQuest).toEqual([
      'attack', 'hitpoints', 'mining', 'defence', 'herblore', 'fishing', 'cooking', 'prayer', 'crafting', 'firemaking', 'magic', 'fletching', 'slayer',
      'farming', 'construction', 'hunter', 'sailing',
    ]);
  });

  it('diaries: the area of "Kourend & Kebos Diary" is "Kourend & Kebos", as findDiary of the exporter fixture finds it', () => {
    expect(read('Kourend & Kebos Diary').area.area).toBe('Kourend & Kebos');
    // The exporter fixture's own regions: Lumbridge & Draynor is found by the area's name.
    const synced = parseExporterSnapshot(exporterFixture).partial;
    expect(findDiary(synced, read('Lumbridge & Draynor Diary').area.area)).toEqual({ easy: true, medium: true, hard: true, elite: false });
    // The fixture with a region the exporter names "Kourend & Kebos" besides its own.
    const regions = [...exporterFixture.achievementDiaries.regions, {
      key: 'kourend', name: 'Kourend & Kebos',
      easy: { complete: true, value: 1 }, medium: { complete: false, value: 0 }, hard: { complete: false, value: 0 }, elite: { complete: false, value: 0 },
      completedTierCount: 1, totalTierCount: 4, allComplete: false,
    }];
    const withKourend = parseExporterSnapshot({ ...exporterFixture, achievementDiaries: { ...exporterFixture.achievementDiaries, regions } }).partial;
    expect(findDiary(withKourend, read('Kourend & Kebos Diary').area.area)).toEqual({ easy: true, medium: false, hard: false, elite: false });
    // Each fixture page's area is its title without " Diary".
    expect(['Western Provinces Diary', 'Morytania Diary', 'Lumbridge & Draynor Diary'].map((title) => read(title).area.area))
      .toEqual(['Western Provinces', 'Morytania', 'Lumbridge & Draynor']);
  });

  it("diaries: each tier's rewards are its own section's bullets", () => {
    const tiers = read('Western Provinces Diary').area.tiers;
    // ===Rewards=== under ==Easy==, every bullet with its level and its links. The review of the built
    // work, finding 12: a bullet that ends in a colon takes the bullets below it into its text, joined
    // by semicolons, with their links; a clause of a price the app does not work out ("worth a total
    // of {{NoCoins|…}} coins on the Grand Exchange") is left out with its links.
    expect(tiers.easy.rewards).toEqual([
      { text: 'Western banner 1: Depicts a chompy bird; No benefits aside from being a crush weapon', links: ['Western banner 1', 'Chompy bird', 'Crush weapon'], depth: 1, head: 'Western banner 1' },
      { text: 'Antique lamp worth 2,500 experience in any skill of at least level 30', links: ['Antique lamp (easy)'], depth: 1 },
      { text: '25% chance of two chompy birds appearing at once when chompy bird hunting', links: ['Chompy bird', 'Chompy bird hunting'], depth: 1 },
      { text: 'Rantz offers you 25 ogre arrows for free every day', links: ['Rantz', 'Ogre arrow'], depth: 1 },
    ]);
    // Each tier its own: Medium begins with its banner and ends with the crystal saw; Hard holds
    // eight bullets (its banner's two below it), Elite seven, which end before {{Reflist|group=h}}.
    expect([tiers.medium.rewards[0].text, tiers.medium.rewards.at(-1).text]).toEqual(['Western banner 2: Depicts King Awowogei', 'The crystal saw will now hold up to 56 charges, up from 28']);
    expect([tiers.hard.rewards.length, tiers.elite.rewards.length]).toEqual([8, 7]);
    expect(tiers.hard.rewards[0]).toEqual({ text: 'Western banner 3: Depicts a gnome child; One daily teleport to the Piscatoris Fishing Colony', links: ['Western banner 3', 'Gnome child', 'Piscatoris Fishing Colony'], depth: 1, head: 'Western banner 3' });
    expect(tiers.elite.rewards[0].links).toEqual(['Western banner 4', 'Elf', 'Piscatoris Fishing Colony']);
    // Bullets three levels deep (Morytania Hard: the benefits of Morytania legs 2 under legs 3), all
    // in the one of legs 3; a bullet below one that ends in no colon stays a bullet of its own.
    expect(tierOf('Morytania Diary', 'hard').rewards.slice(0, 3).map((reward) => [reward.text, reward.depth])).toEqual([
      ['Morytania legs 3: Unlimited teleports to Burgh de Rott; Plus the same benefits as Morytania legs 2: Five daily teleports to the Pool of Slime beneath the Ectofuntus; Acts as a ghostspeak amulet when worn', 1],
      ['Bonecrusher, claimable from a ghost disciple while wearing a ghostspeak amulet or Morytania legs 3+', 1],
      ['An additional item that, when carried, causes bones dropped from killed monsters to be automatically buried, granting half the usual Prayer experience that would have been granted for burying them normally', 2],
    ]);
    // A footnote is no part of a reward (an excerpt made for the test in the page's own markup).
    const content = diaryPage('Western Provinces Diary').content.replace('*[[Rantz]] offers you 25', '*[[Rantz]]<ref name="test">Test footnote words.</ref> offers you 25');
    expect(readDiaryPage('Western Provinces Diary', content, options).area.tiers.easy.rewards.at(-1).text).toBe('Rantz offers you 25 ogre arrows for free every day');
  });

  it('diaries: a page without the overview gives a problem and no area', () => {
    const { content } = diaryPage('Western Provinces Diary');
    const noOverview = readDiaryPage('Western Provinces Diary', content.replace('==Overview==', '==Summary=='), options);
    expect(noOverview.area).toBeNull();
    expect(noOverview.problems).toEqual([expect.stringMatching(/Western Provinces Diary.*overview/i)]);
    // An overview without one of its four tabs.
    const noElite = readDiaryPage('Western Provinces Diary', content.replace('\nElite=\n', '\nElite tier\n'), options);
    expect(noElite.area).toBeNull();
    expect(noElite.problems).toEqual([expect.stringMatching(/elite/i)]);
    // A tab without its DiarySkillStats.
    const noStats = readDiaryPage('Western Provinces Diary', content.replace('{{DiarySkillStats', '{{SkillStats'), options);
    expect(noStats.area).toBeNull();
    expect(noStats.problems).toEqual([expect.stringMatching(/easy.*DiarySkillStats/i)]);
    // Neither text nor a diary title: a problem, no throw.
    for (const [title, text] of [['Western Provinces Diary', null], ['Western Provinces Diary', 12], ['Western Provinces', content], [null, content]]) {
      const result = readDiaryPage(title, text, options);
      expect(result.area).toBeNull();
      expect(result.problems).toHaveLength(1);
    }
  });

  it('diaries: a task table or a rewards section the tier lacks gives a problem, and the tier still reads', () => {
    const { content } = diaryPage('Western Provinces Diary');
    const withoutTable = readDiaryPage('Western Provinces Diary', content.replace('data-diary-tier="Elite"', 'data-diary-tier="Other"'), options);
    // Without its task table no level of the tier is known to come from a task, and how many tasks
    // it has is not known: null, never 0.
    expect(withoutTable.area.tiers.elite.tasks).toBeNull();
    expect(withoutTable.area.tiers.elite.forQuest).toEqual([]);
    expect(withoutTable.problems).toEqual([expect.stringMatching(/elite.*task table/i)]);
    expect(withoutTable.area.tiers.elite.requires).toEqual(read('Western Provinces Diary').area.tiers.elite.requires);

    const withoutRewards = readDiaryPage('Western Provinces Diary', content.replace('===Rewards===\n*[[Western banner 1]]', '===Prizes===\n*[[Western banner 1]]'), options);
    expect(withoutRewards.area.tiers.easy.rewards).toEqual([]);
    expect(withoutRewards.problems).toEqual([expect.stringMatching(/easy.*rewards/i)]);
  });

  it('diaries: the additional lines of the ability to fight are soft, and the hard requirement does not hold them', () => {
    const { content } = diaryPage('Western Provinces Diary');
    // An excerpt made for the test in the page's own markup: a line the quests write as soft.
    const line = '|-\n|The ability to defeat a level 100 monster\n';
    const doctored = content.replace('|-\n|Reach 30 [[chompy bird|chompy]]', `${line}|-\n|Reach 30 [[chompy bird|chompy]]`);
    const easy = readDiaryPage('Western Provinces Diary', doctored, options).area.tiers.easy;
    expect(easy.soft).toEqual(all(manual('The ability to defeat a level 100 monster')));
    expect(easy.requires).toEqual(read('Western Provinces Diary').area.tiers.easy.requires);
  });

  it('diaries: without the quests no link is read as a quest, and without the globals the quest points are not known', () => {
    const { content } = diaryPage('Western Provinces Diary');
    const noQuests = readDiaryPage('Western Provinces Diary', content, { bossKeys, globals: globals() });
    expect(noQuests.problems).toEqual([expect.stringMatching(/no quests/i)]);
    expect(noQuests.area.tiers.easy.requires.of.slice(6)).toEqual([
      manual('Big Chompy Bird Hunting'), manual('Rune Mysteries'), manual('Reach 30 chompy or jubbly bird kills'),
    ]);

    // Lumbridge & Draynor Elite writes `Quest = {{Globals|quest points}}`: without the globals the
    // leaf has no number (null, never 0), and the row "All quests" is every quest, which the
    // evaluator answers by the catalogue's table of quest points (the review of the built work, finding 5).
    const lumbridge = readDiaryPage('Lumbridge & Draynor Diary', diaryPage('Lumbridge & Draynor Diary').content, { quests, bossKeys });
    const elite = lumbridge.area.tiers.elite.requires.of;
    expect(elite.filter((leaf) => leaf.t === 'qp')).toEqual([{ t: 'qp', points: null }]);
    expect(elite).toContainEqual({ t: 'allQuests' });
    expect(lumbridge.problems).toEqual([expect.stringMatching(/elite.*quest points/i)]);
  });

  it('diaries: the reading is plain data, the same twice', () => {
    const one = read('Western Provinces Diary');
    expect(read('Western Provinces Diary')).toEqual(one);
    expect(JSON.parse(JSON.stringify(one))).toEqual(one);
  });
});
