// The grammar of requirement lines (stage 3b part 1 plan D7, 5.3). It moved out of bossPage.js,
// so the Boss page must read as it did before the move; then each form the diary pages and the
// quest bucket write is pinned on a line quoted from the fixtures.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseBossPage } from '../../../src/shared/bosses/bossPage.js';
import { isSoftLine, lineReq, linesReq } from '../../../src/shared/requirements/wikiReq.js';
import { topLevel } from '../../../src/shared/setup/wikitext.js';
import { diaryPage, questRows } from '../progress/data.js';
import { bossWikitext } from '../setup/data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const json = (...parts) => JSON.parse(readFileSync(path.resolve(HERE, ...parts), 'utf8'));
const BOSS_ROWS_BEFORE = json('../../fixtures/requirements/boss-rows.json');
const QUEST_NAMES = json('../../../src/shared/data/quest-names.json');
const BOSS_KEYS = json('../../../src/shared/data/boss-keys.json');

// The game's name of a page of the fixture quest rows (quest-names.json, else the page), null for
// a page that is no quest: how quests.js answers questName.
const PAGES = new Map(questRows().map((row) => [row.page_name.toLowerCase(), row.page_name]));
const GAME = new Map(QUEST_NAMES.rows.map((row) => [row.page.toLowerCase(), row.game]));
const questName = (page) => {
  const key = page.split('#')[0].toLowerCase();
  return PAGES.has(key) ? GAME.get(key) ?? PAGES.get(key) : null;
};
const options = { questName, bossKeys: BOSS_KEYS };
const read = (line, given = options) => lineReq(topLevel(line), given);
const quest = (name, state = 'completed') => ({ t: 'quest', quest: name, state });

// The fixture lines are quoted; each must stand on its page as written.
const westernProvinces = diaryPage('Western Provinces Diary').content;
const requirementsOf = (page) => questRows().find((row) => row.page_name === page).requirements;
const quoted = (text, line) => {
  expect(text).toContain(line);
  return line;
};

describe('wikiReq', () => {
  it('wikiReq: every row of the fixture Boss page reads as before the move', () => {
    // boss-rows.json is parseBossPage() of the same page at commit 7b1343a, before the move.
    expect(BOSS_ROWS_BEFORE).toHaveLength(97);
    expect(JSON.parse(JSON.stringify(parseBossPage(bossWikitext())))).toEqual(BOSS_ROWS_BEFORE);
  });

  it('wikiReq: each form of D7, on a line quoted from the fixtures', () => {
    // The quest icon of the Boss page, with "(partially)" for a quest that only has to be started.
    const boss = bossWikitext();
    expect(read(quoted(boss, '{{SCP|Quest}} [[Enter the Abyss]] or {{SCP|Quest}} [[Fairytale II - Cure a Queen]] (partially)'), {})).toEqual({
      t: 'any', of: [quest('Enter the Abyss'), quest('Fairytale II - Cure a Queen', 'started')],
    });

    // A bare link of a diary's quest table, and the Awowogei row by its link: the game's name.
    expect(read(quoted(westernProvinces, '|[[Big Chompy Bird Hunting]]').slice(1))).toEqual(quest('Big Chompy Bird Hunting'));
    expect(read(quoted(westernProvinces, '[[Recipe for Disaster/Freeing King Awowogei]] subquest'))).toEqual(quest('Recipe for Disaster - King Awowogei'));
    // "fully completed" behind a quest of a diary's quest table, here the quest with parts, whose
    // page the quest bucket holds as well (questName of quests.js knows it).
    const lumbridge = diaryPage('Lumbridge & Draynor Diary').content;
    const withParent = { ...options, questName: (page) => (page === 'Recipe for Disaster' ? page : questName(page)) };
    expect(read(quoted(lumbridge, '[[Recipe for Disaster]] fully completed'), withParent)).toEqual(quest('Recipe for Disaster'));
    expect(read('[[Recipe for Disaster]] fully completed', {})).toEqual({ t: 'manual', text: 'Recipe for Disaster fully completed' });
    // The same subquest as Monkey Madness II lists it, its link behind another label.
    expect(read(quoted(requirementsOf('Monkey Madness II'), '[[Recipe for Disaster/Freeing_King_Awowogei|Recipe for Disaster]] (Freeing King [[Awowogei]])')))
      .toEqual(quest('Recipe for Disaster - King Awowogei'));

    // "Completion of" and "Completed", with "quest" behind; the quest-point icon between is none.
    expect(read(quoted(requirementsOf('Nature Spirit'), 'Completion of [[Priest in Peril]]'))).toEqual(quest('Priest in Peril'));
    expect(read(quoted(requirementsOf('Ghosts Ahoy'), 'Completed [[The Restless Ghost]]'))).toEqual(quest('The Restless Ghost'));
    expect(read(quoted(requirementsOf('The Eyes of Glouphrie'), 'Completed [[The Grand Tree]] quest'))).toEqual(quest('The Grand Tree'));

    // Partial completion, alone and behind "and"; "Started"; "Started … up until" is partial.
    expect(read(quoted(westernProvinces, 'Partial completion of [[Monkey Madness I]]'))).toEqual(quest('Monkey Madness I', 'partial'));
    expect(read(quoted(westernProvinces, '{{SCP|Quest}} Completion of [[The Grand Tree]] and partial completion of [[One Small Favour]]'))).toEqual({
      t: 'all', of: [quest('The Grand Tree'), quest('One Small Favour', 'partial')],
    });
    expect(read(quoted(westernProvinces, 'Started [[Mourning\'s End Part I]]'))).toEqual(quest('Mourning\'s End Part I', 'started'));
    expect(read(quoted(requirementsOf('Curse of the Empty Lord'), 'Started [[Desert Treasure I]] and [[The Restless Ghost]]'))).toEqual({
      t: 'all', of: [quest('Desert Treasure I', 'started'), quest('The Restless Ghost', 'started')],
    });
    expect(read(quoted(requirementsOf('Recipe for Disaster'), 'Started [[Legends\' Quest]] up until gaining access to the [[Kharazi Jungle]]')))
      .toEqual(quest('Legends\' Quest', 'partial'));
    // A comma with words of no quest behind it is a remark, not a joint.
    expect(read(quoted(requirementsOf("The General's Shadow"), '[[Curse of the Empty Lord]], for full [[ghostly robes]]'))).toEqual(quest('Curse of the Empty Lord'));
    expect(read(quoted(requirementsOf("The General's Shadow"), 'Started [[Desert Treasure I]], for the [[ring of visibility]]'))).toEqual(quest('Desert Treasure I', 'started'));

    // "Defeat": one kill of a boss the boss table knows; without the table the line stays manual.
    expect(read(quoted(westernProvinces, 'Defeat [[Zulrah]]'))).toEqual({ t: 'kc', boss: 'zulrah', n: 1 });
    expect(read(quoted(westernProvinces, 'Defeat the [[Thermonuclear smoke devil]]'))).toEqual({ t: 'kc', boss: 'thermonuclear-smoke-devil', n: 1 });
    expect(read('Defeat [[Zulrah]]', { questName })).toEqual({ t: 'manual', text: 'Defeat Zulrah' });

    // The review of the built work, finding 5. "The [[Q]] quest is required …": the quest; without the
    // table of quests the link is no quest, and the line stays manual.
    expect(read(quoted(requirementsOf('Lair of Tarn Razorlor'), "The [[Haunted Mine]] quest is required to access [[Tarn's Lair]]."))).toEqual(quest('Haunted Mine'));
    expect(read("The [[Haunted Mine]] quest is required to access [[Tarn's Lair]].", {})).toEqual({ t: 'manual', text: "The Haunted Mine quest is required to access Tarn's Lair." });
    // Every quest, and a level in any skill, alone or as ways of one line (Elite Falador, as the
    // saved Falador Diary writes it); a way the phrases do not know is manual.
    expect(read('Completion of all [[quest]]s, discovery of all [[Music|music tracks]], or [[Skill mastery|level 99]] in any skill')).toEqual({
      t: 'any', of: [{ t: 'allQuests' }, { t: 'manual', text: 'discovery of all music tracks' }, { t: 'anySkill', level: 99 }],
    });
    expect(read('[[Quests/List|All quests]]')).toEqual({ t: 'allQuests' });
    expect(read('level 99 in any skill')).toEqual({ t: 'anySkill', level: 99 });
    // A line of ways none of which the phrases know stays manual whole.
    expect(read('Own a [[Jagex Account]], or set up the older [[RuneScape Authenticator]]')).toEqual({ t: 'manual', text: 'Own a Jagex Account, or set up the older RuneScape Authenticator' });

    // The chompy line, and lines the grammar does not know: manual, named by their words.
    expect(read(quoted(westernProvinces, 'Reach 30 [[chompy bird|chompy]] or [[jubbly bird]] kills'))).toEqual({ t: 'manual', text: 'Reach 30 chompy or jubbly bird kills' });
    expect(read(quoted(requirementsOf('Recipe for Disaster'), 'All prerequisite quest requirements'))).toEqual({ t: 'manual', text: 'All prerequisite quest requirements' });
    // A link that names no quest page is no quest, whatever words stand in front of it.
    expect(read(quoted(westernProvinces, 'Completion of the [[Gnome Restaurant tutorial]]'))).toEqual({ t: 'manual', text: 'Completion of the Gnome Restaurant tutorial' });
    // Words behind the quest that make it something else.
    expect(read(quoted(requirementsOf('Dragon Slayer II'), 'Started the [[Barbarian_Training#Pyre_ships|pyre ship]] portion of the [[Barbarian Training]] [[miniquest]] to gain access to the [[Ancient Cavern]]'))).toEqual({
      t: 'manual', text: 'Started the pyre ship portion of the Barbarian Training miniquest to gain access to the Ancient Cavern',
    });
  });

  it('wikiReq: without the table of quests a bare link is no quest, and a quest needs its words', () => {
    // The Boss page is read so: "{{SCP|Quest}} [[Desert Treasure II]] (demonic)" stays manual there.
    expect(read('[[Big Chompy Bird Hunting]]', {})).toEqual({ t: 'manual', text: 'Big Chompy Bird Hunting' });
    expect(read('{{SCP|Quest}} [[Desert Treasure II]] (demonic)', {})).toEqual({ t: 'manual', text: 'Desert Treasure II (demonic)' });
    expect(read('Completion of [[Priest in Peril]]', {})).toEqual(quest('Priest in Peril'));
    expect(read('[[Priest in Peril]] started', {})).toEqual({ t: 'manual', text: 'Priest in Peril started' });
    // An alternative in brackets is no remark: the line asks for one of two things.
    expect(read('[[Priest in Peril]] (or [[Nature Spirit]])')).toEqual({ t: 'manual', text: 'Priest in Peril (or Nature Spirit)' });
  });

  it('wikiReq: linesReq cuts a cell at its bullets and reads each line', () => {
    const cell = quoted(westernProvinces, '*{{SCP|Quest}} Completion of [[Big Chompy Bird Hunting]]\n*[[Ogre bellows]], ([[comp ogre bow|comp]]) [[ogre bow]], and [[ogre arrows|ogre]] or [[brutal arrows]]\n*30 [[chompy bird|chompy]] or [[jubbly bird]] kills');
    expect(linesReq(cell, options)).toEqual([
      quest('Big Chompy Bird Hunting'),
      { t: 'manual', text: 'Ogre bellows, (comp) ogre bow, and ogre or brutal arrows' },
      { t: 'manual', text: '30 chompy or jubbly bird kills' },
    ]);
    // A level, a quest and a combat level cut at <br>, as the Boss page writes a cell.
    expect(linesReq('{{SCP|Slayer|85|link=yes}}<br/>{{SCP|Quest}} [[Priest in Peril]]<br/>{{SCP|Combat|85}}', options)).toEqual([
      { t: 'skill', skill: 'slayer', level: 85 },
      quest('Priest in Peril'),
      { t: 'combat', level: 85 },
    ]);
    expect(linesReq('', options)).toEqual([]);
  });

  it('wikiReq: isSoftLine finds the ability lines and nothing else', () => {
    const soft = [
      quoted(requirementsOf('Dragon Slayer I'), 'The ability to defeat a level 83 [[Elvarg|dragon]]'),
      quoted(requirementsOf('Lunar Diplomacy'), 'The ability to kill multiple level 111 monsters.'),
      quoted(requirementsOf('Creature of Fenkenstrain'), 'Able to defeat a level 51 monster and run past level 72 monsters'),
      quoted(requirementsOf('Merlin\'s Crystal'), 'Must be able to defeat a level 39 enemy.'),
      quoted(requirementsOf('The Restless Ghost'), 'Capable of killing or running away from a [[combat level]] 13 [[skeleton]].'),
      quoted(requirementsOf('Monkey Madness II'), 'It is beneficial to have a high [[Combat]] and [[Agility]] level.'),
    ];
    for (const line of soft) expect(isSoftLine(line), line).toBe(true);

    const hard = [
      'Reach 30 [[chompy bird|chompy]] or [[jubbly bird]] kills',
      quoted(requirementsOf('Lunar Diplomacy'), 'Access to each of the elemental [[runic altars]]'),
      quoted(requirementsOf('While Guthix Sleeps'), 'Ability to enter the [[Warriors\' Guild]]'),
      'Completion of [[Priest in Peril]]',
      '',
    ];
    for (const line of hard) expect(isSoftLine(line), line).toBe(false);
    expect(isSoftLine(null)).toBe(false);
    expect(isSoftLine(7)).toBe(false);
  });
});
