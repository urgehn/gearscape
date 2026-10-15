// The wiki's own sections about getting somewhere (Getting there, D1, D2, D4, D24): which heading
// opens one, how its ways, their parts, their links and codes and the words between them are
// read, the opening condition of a way, the section's opening and closing paragraphs, and the
// text of a way. Page cases run on whole pages of test/fixtures/travel and on the golden pages.
import { describe, expect, it } from 'vitest';
import { TRAVEL_HEADINGS, parseWays, transportSection, wayText } from '../../../src/shared/travel/sections.js';
import { GOLDEN, SLAYER_GOLDEN, questNames } from '../setup/data.js';
import { STRATEGY_TITLES, travelText } from './data.js';

const link = (target, label = target) => ({ kind: 'link', target, label });
const code = (letters) => ({ kind: 'code', code: letters });
const skill = (name, level) => ({ t: 'skill', skill: name, level });
const diary = (area, tier) => ({ t: 'diary', area, tier });
const quest = (name) => ({ t: 'quest', quest: name, state: 'completed' });

// The section of a fixture page, read.
const waysOf = (title, options = { quests: questNames() }) => parseWays(transportSection(travelText(title)).body, options);
// A section written for a test.
const read = (lines, options) => parseWays(lines.join('\n'), options);

describe('transportSection', () => {
  it('finds "Transportation" on every strategy page of the fixtures and nothing on K\'ril Tsutsaroth\'s', () => {
    expect(TRAVEL_HEADINGS).toEqual(['Transportation', 'Getting there', 'Travel', 'Transport']);
    // Every gear page of the travel fixtures but Slayer task/Dark beast, whose places are LocLines,
    // and the six golden pages with a section.
    const withSection = [
      ...STRATEGY_TITLES.filter((title) => title !== 'Slayer task/Dark beast'),
      'Chambers of Xeric/Strategies', 'Doom of Mokhaiotl/Strategies', 'Zulrah/Strategies', 'Yama/Strategies',
      'Basilisk Knight/Strategies', 'Grotesque Guardians/Strategies',
    ];
    for (const title of withSection) {
      const section = transportSection(travelText(title));
      expect(section?.heading, title).toBe('Transportation');
      expect(section.body.trim().length, title).toBeGreaterThan(100);
    }
    // Vorkath's "Banking and transportation" is no heading of the list, and is read as below.
    const without = [...GOLDEN, ...SLAYER_GOLDEN, 'Slayer task/Dark beast'].filter((title) => !withSection.includes(title) && title !== 'Vorkath/Strategies');
    expect(without).toContain("K'ril Tsutsaroth/Strategies");
    expect(without).toHaveLength(11);
    for (const title of without) expect(transportSection(travelText(title)), title).toBeNull();
  });

  it('reads a heading that holds "transportation" among other words up to its first bullet', () => {
    // Vorkath: one paragraph of the ways there, then bullets about re-gearing, which are no ways there.
    const vorkath = transportSection(travelText('Vorkath/Strategies'));
    expect(vorkath.heading).toBe('Banking and transportation');
    expect(vorkath.body.trim()).toMatch(/^It is recommended to use \[\[Fremennik sea boots 4\]\];/);
    expect(vorkath.body).not.toContain("'''POH without pool'''");
    expect(parseWays(vorkath.body).ways).toEqual([]);
    expect(parseWays(vorkath.body).lead).toHaveLength(1);
    // A heading of the list comes first wherever it stands, and a word inside another is none.
    expect(transportSection('== Banking and transportation ==\nA.\n* b\n== Transportation ==\n* [[Games necklace]]').heading).toBe('Transportation');
    expect(transportSection('== Banking and transportation ==\nBy [[Games necklace]].\n\nOr a [[Charter ship]].\n* Bank at the chest.\n== Drops ==').body).toBe('\nBy [[Games necklace]].\n\nOr a [[Charter ship]].\n');
    expect(transportSection('== Transportations of old ==\n* x')).toBeNull();
    expect(transportSection('==== Banking and transportation ====\nBy boat.')).toBeNull();
  });

  it('stops at the next heading of its level', () => {
    const page = [
      'Intro.',
      '== Transportation ==',
      '* [[Games necklace]]',
      '=== By boat ===',
      '* [[Charter ship]]',
      '== Equipment ==',
      '* [[Abyssal whip]]',
    ].join('\n');
    const { heading, body } = transportSection(page);

    expect(heading).toBe('Transportation');
    expect(body).toBe('\n* [[Games necklace]]\n=== By boat ===\n* [[Charter ship]]\n');
    // A deeper heading of the same name inside another section is not read before its parent.
    expect(transportSection('== Strategy ==\nx\n=== Travel ===\n* [[Fairy ring]]\n=== Gear ===\ny').body).toBe('\n* [[Fairy ring]]\n');
    // A heading of level 4 is none.
    expect(transportSection('==== Transportation ====\n* [[Games necklace]]')).toBeNull();
    // Inside a comment the wiki shows no heading.
    expect(transportSection('<!--\n== Transportation ==\n-->\n== Location ==')).toBeNull();
    expect(transportSection(null)).toBeNull();
  });

  it('reads "Getting to Ynysdail" and a level-3 "Travel to Sophanem"', () => {
    expect(transportSection('== Getting to Ynysdail ==\n=== Rowboat ===\nWith 70 Construction …\n== Drops ==')).toEqual({
      heading: 'Getting to Ynysdail',
      body: '\n=== Rowboat ===\nWith 70 Construction …\n',
    });
    expect(transportSection('== Location ==\n=== Travel to Sophanem ===\n* [[Fairy ring]] code {{Fairycode|AKP}}\n== Drops ==')).toEqual({
      heading: 'Travel to Sophanem',
      body: '\n* [[Fairy ring]] code {{Fairycode|AKP}}\n',
    });
    expect(transportSection('==Getting there==\n* x')?.heading).toBe('Getting there');
    expect(transportSection("== '''Transport''' ==\n* x")?.heading).toBe('Transport');
  });
});

describe('parseWays', () => {
  it("Barrows' ways are its nine bullets in order, and the bullets of its map's caption are none", () => {
    const { lead, ways, notes } = waysOf('Barrows/Strategies');

    expect(ways.map((way) => way.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    // The caption of the map holds "(Red) Using the Barrows Teleport", "(Yellow) Using the BIP fairy ring" …
    expect(ways.map((way) => way.text).filter((text) => /\((Red|Blue|Pink|Yellow)/.test(text))).toEqual([]);
    expect(ways.map((way) => way.text.slice(0, 40))).toEqual([
      'Casting Barrows Teleport in the Arceuus ',
      "Using a Mort'ton teleport scroll and the",
      "Using Minigame Teleport to Shades of Mor",
      'Using the Morytania legs 3 or 4 to telep',
      'Using the fairy ring code BKR and runnin',
      'Kharyrll Teleport (requires completion o',
      'At 50 Agility, players can use the fairy',
      "Using Drakan's medallion, teleport to Ve",
      'Run east from Canifis, then south throug',
    ]);
    expect(ways[1].text).toBe("Using a Mort'ton teleport scroll and then running east to Barrows.");
    expect(lead.map((way) => way.text)).toEqual(['There are several different methods for travelling to Barrows. The best options, ordered from fast to slow, are:']);
    expect(notes).toEqual([]);
    // No heading inside the section.
    expect([...lead, ...ways].every((way) => way.heading === null)).toBe(true);
  });

  it('a sub-bullet joins the way above as an alt part, and so does a line that is no bullet', () => {
    const [first, second] = waysOf('Barrows/Strategies').ways;

    expect(first.parts.map((part) => part.kind)).toEqual(['way', 'alt']);
    // The sub-bullet about a portal, and below it the note about the bridge, which is no bullet.
    expect(first.parts[1].words).toMatch(/^alternatively, a portal can be built in the portal chamber or portal nexus .* or higher\. note: if not teleporting directly/);
    expect(first.parts[1].refs).toEqual([
      link('portal chamber'), link('portal nexus'), link('player-owned house'), link('Construction'), link('Agility'),
    ]);
    expect(first.text).toMatch(/right next to the entrance\. Alternatively, a portal can be built .* Note: If not teleporting directly/);
    expect(second.parts.map((part) => part.kind)).toEqual(['way']);

    const small = read(['* [[Games necklace]] to the [[Burthorpe]] games room', 'then run north', '** [[Combat bracelet]]', '*** or a [[Skills necklace]]', '* [[Fairy ring]]']);
    expect(small.ways.map((way) => way.parts.map((part) => part.kind))).toEqual([['way', 'alt', 'alt'], ['way']]);
    expect(small.ways[0].parts[0].words).toBe('games necklace to the burthorpe games room then run north');
  });

  it("King Black Dragon's numbered steps are step parts of one way", () => {
    const { lead, ways, notes } = waysOf('King Black Dragon/Strategies');

    // Five bullets: 3, 3, 2, 5 and 3 numbered steps under them.
    expect(ways.map((way) => way.parts.map((part) => part.kind).join(' '))).toEqual([
      'way step step step',
      'way step step step',
      'way step step',
      'way step step step step step',
      'way step step step',
    ]);
    expect(ways[3].parts[0].refs).toEqual([link('Games necklace'), link('Wilderness Obelisk'), link('Wilderness Diary', 'hard Wilderness Diary')]);
    // The diary's icon shows nothing.
    expect(ways[3].parts[0].joins).toEqual(['and', '- requires completion of the']);
    expect(ways[0].parts[1].words).toBe('use a burning amulet to teleport to the lava maze.');
    expect(ways[0].parts[1].refs).toEqual([link('Lava Maze')]);
    // The canoe's level stands in an icon template.
    expect(ways[4].parts[0].words).toBe('waka canoe - this requires a woodcutting axe as well as level 57 woodcutting or better.');
    // A step written ":#" is a step too.
    expect(read(['*[[Trollheim Teleport]]:', ':#Climb down the east side of [[Trollheim Mountain]].']).ways[0].parts.map((part) => part.kind)).toEqual(['way', 'step']);
    // Two paragraphs above the bullets (the map above them is dropped) and one below.
    expect(lead.map((way) => way.text.slice(0, 30))).toEqual(['The King Black Dragon resides ', 'Using any of the following met']);
    expect(notes).toEqual(['Down the stairs, there is a lever players can pull to enter the King Black Dragon Lair.']);
  });

  it('keeps every ref of a part in order with the words between each two', () => {
    const kharyrll = waysOf('Barrows/Strategies').ways[5];

    expect(kharyrll.parts).toHaveLength(1);
    expect(kharyrll.parts[0].refs).toEqual([
      link('Kharyrll Teleport'), link('Desert Treasure I'), link('Canifis'), link('Myreque Hideout'), link('Swamp Boaty', 'swamp boaty'), link("Mort'ton"),
    ]);
    expect(kharyrll.parts[0].joins).toEqual([
      '(requires completion of',
      ') to',
      ', use the',
      'shortcut south of the pub and run south to cross the rope bridge. continue running south until reaching the',
      ', then use the travel option to travel to',
    ]);
    // The way by the code BKR: the link to the rings, the code, the boaty.
    const bkr = waysOf('Barrows/Strategies').ways[4].parts[0];
    expect(bkr.refs).toEqual([link('Fairy rings', 'fairy ring'), code('BKR'), link('Swamp Boaty', 'swamp boaty')]);
    expect(bkr.joins).toEqual(['code', 'and running south-east until reaching the']);
    // A slash, an "or" and a list comma are words between two refs like any other.
    const sarachnis = waysOf('Sarachnis/Strategies').ways[1].parts[0];
    expect(sarachnis.refs.slice(0, 2)).toEqual([link("Kharedst's memoirs"), link('Book of the Dead')]);
    expect(sarachnis.joins[0]).toBe('/');
    expect(waysOf('Royal Titans/Strategies').ways[2].parts[0].joins).toEqual([', port sarim', ', and']);
    // A part without a ref has no joins.
    expect(read(['* Run east from the bank.']).ways[0].parts[0]).toEqual({ kind: 'way', refs: [], joins: [], words: 'run east from the bank.', text: 'Run east from the bank.' });
  });

  it('cuts nothing at "then"', () => {
    const bkr = waysOf('Barrows/Strategies').ways[4];

    // One part, with what follows the last ref: "then using the travel option to travel to Mort'ton".
    expect(bkr.parts).toHaveLength(1);
    expect(bkr.parts[0].words).toBe("using the fairy ring code bkr and running south-east until reaching the swamp boaty, then using the travel option to travel to mort'ton. run east from here.");
    const chain = read(['* [[Rada\'s blessing]] to the [[Kourend Woodland]]. From there, ride the [[Lovakengj Minecart Network]], then take the [[Mountain Guide]].']).ways[0];
    expect(chain.parts).toHaveLength(1);
    expect(chain.parts[0].refs).toHaveLength(4);
    expect(chain.parts[0].joins).toEqual(['to the', '. from there, ride the', ', then take the']);
  });

  it('the paragraphs before the first bullet are the lead, and every paragraph of a section without bullets', () => {
    // Prose only: one paragraph, two (with a code), four, four (with a map between two of them).
    expect(waysOf('Corporeal Beast/Strategies')).toMatchObject({ ways: [], notes: [] });
    expect(waysOf('Corporeal Beast/Strategies').lead.map((way) => way.text.slice(0, 31))).toEqual(['The Corporeal Beast can be foun']);
    const sire = waysOf('Abyssal Sire/Strategies');
    expect(sire.lead).toHaveLength(2);
    expect(sire.lead[0].parts[0].refs.slice(0, 2)).toEqual([link('Abyssal Nexus'), code('DIP')]);
    expect(waysOf('Cerberus/Strategies').lead.map((way) => way.index)).toEqual([0, 1, 2, 3]);
    expect(waysOf('Kalphite Queen/Strategies').lead).toHaveLength(4);
    // Three paragraphs, then three bullets.
    const gorilla = waysOf('Demonic gorilla/Strategies');
    expect(gorilla.lead.map((way) => way.text)).toEqual([
      'The entrance to the Crash Site Cavern may be found north-west of the Grand Tree through the opening in the fence. Once through the fence run north-east to enter the cavern.',
      'Note that some parts of the cavern are a multi-combat area, which solo players may wish to avoid.',
      'There are a few ways to get to the Grand Tree.',
    ]);
    expect(gorilla.ways).toHaveLength(3);
    // A paragraph directly above the bullets, without a blank line.
    const titans = waysOf('Royal Titans/Strategies');
    expect(titans.lead).toHaveLength(1);
    expect(titans.lead[0].parts[0].refs).toEqual([link('Tunnel (Asgarnian Ice Dungeon, level 60)', 'tunnel shortcut'), link('Agility'), link('giantsoul amulet')]);
    expect(titans.ways).toHaveLength(4);
    // A lead paragraph is a way of one part; a map alone is no paragraph (Callisto's).
    expect(sire.lead[0].parts.map((part) => part.kind)).toEqual(['way']);
    expect(waysOf('Callisto/Strategies').lead).toEqual([]);
  });

  it('the paragraphs after the last bullet are the notes', () => {
    const { lead, ways, notes } = waysOf('Vardorvis/Strategies');

    expect(lead).toHaveLength(1);
    expect(ways).toHaveLength(4);
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatch(/^During the quest, the player should have unlocked the shortcut from the temple grounds to the ritual site;/);
    expect(notes[1]).toMatch(/^Note: All routes will require player to traverse the Stranglewood, and players will be running past several Strangled/);
    // A paragraph between two lists speaks of the ways as well: it is a note, not a way.
    const between = read(['Teleport there using:', '', '* [[Amulet of glory]] to [[Edgeville]].', '', 'As all tasks are in the Wilderness, there are many options:', '', '* [[Games necklace]]', '', 'See the map.']);
    expect(between.lead.map((way) => way.text)).toEqual(['Teleport there using:']);
    expect(between.ways.map((way) => way.text)).toEqual(['Amulet of glory to Edgeville.', 'Games necklace']);
    expect(between.notes).toEqual(['As all tasks are in the Wilderness, there are many options:', 'See the map.']);
    // A line directly below the last bullet belongs to it.
    expect(read(['* [[Games necklace]]', 'Run north.']).notes).toEqual([]);
  });

  it('reads the opening conditions of D4', () => {
    expect(waysOf('Chaos Elemental/Strategies').ways.map((way) => way.condition)).toEqual([diary('Wilderness', 'hard'), null, null, null, null]);
    const barrows = waysOf('Barrows/Strategies').ways.map((way) => way.condition);
    expect(barrows[6]).toEqual(skill('agility', 50));
    expect(barrows.filter((condition) => condition !== null)).toHaveLength(1);
    // "With 90 Magic", "With 57 Woodcutting", none, and "the Hard or Elite Wilderness Diary": the lower tier.
    expect(waysOf('Callisto/Strategies').ways.map((way) => way.condition)).toEqual([
      skill('magic', 90), skill('woodcutting', 57), null, diary('Wilderness', 'hard'),
    ]);
    // A quest by its plain name, which the saved quests hold, and by its link.
    const quests = questNames();
    expect(read(['*After the completion of Monkey Madness II, players can use any [[Gnome glider|gnome gliders]] to Ape Atoll.'], { quests }).ways[0].condition).toEqual(quest('Monkey Madness II'));
    expect(read(['*After completion of [[Monkey Madness II]], players can use any gnome glider.'], { quests }).ways[0].condition).toEqual(quest('Monkey Madness II'));
    expect(read(["* If you have completed [[Icthlarin's Little Helper]], the [[magic carpet]] system can be used."], { quests }).ways[0].condition).toEqual(quest("Icthlarin's Little Helper"));
    // A diary whose tier stands in the link.
    expect(read(['* Players who have completed the [[Wilderness Diary|elite Wilderness Diary]] can use the sword.']).ways[0].condition).toEqual(diary('Wilderness', 'elite'));
    expect(read(['* If you have completed the [[Lumbridge & Draynor Diary#Elite|Elite Lumbridge & Draynor Diary]], no staff is needed.']).ways[0].condition).toEqual(diary('Lumbridge & Draynor', 'elite'));
    // An icon without a level shows nothing, and changes nothing.
    expect(read(['* If you have completed the {{SCP|Diary}} hard [[Wilderness Diary]], use the obelisk.']).ways[0].condition).toEqual(diary('Wilderness', 'hard'));
    expect(read(['* After the completion of {{SCP|Quest}} [[Desert Treasure I]], cast it.'], { quests }).ways[0].condition).toEqual(quest('Desert Treasure I'));
    // A lead paragraph is read as a way, with its condition.
    expect(read(['With 90 [[Magic]], cast [[Annakarl Teleport]].']).lead[0].condition).toEqual(skill('magic', 90));
  });

  it('an opening clause naming two quests with "or" is unread, and a condition inside a sentence is none', () => {
    const quests = questNames();
    const condition = (line) => read([line], { quests }).ways[0].condition;

    expect(condition('* After the completion of [[Desert Treasure I]] or [[Lunar Diplomacy]], players can teleport.')).toBe('unread');
    // A plain name that is no saved quest, and without the saved quests a plain name at all.
    expect(condition('* After the completion of The Secret Quest, players can teleport.')).toBe('unread');
    expect(read(['* After the completion of Monkey Madness II, players can use a glider.']).ways[0].condition).toBe('unread');
    // With quests to compare, a link to a page that is no quest is no quest either.
    expect(condition('* If you have completed [[Ferox Enclave]], run north.')).toBe('unread');
    // A diary without a tier, two diaries, two levels, a level of something that is no skill.
    expect(condition('* If you have completed the [[Wilderness Diary]], use the obelisk.')).toBe('unread');
    expect(condition('* Players who have completed the hard [[Wilderness Diary]] and the hard [[Desert Diary]] can do this.')).toBe('unread');
    expect(condition('* At 50 [[Agility]] and 60 [[Strength]], climb the wall.')).toBe('unread');
    expect(condition('* With 500 [[Coins]], take the boat.')).toBe('unread');
    // Words that open no form of D4.
    expect(condition('* Players who have not completed the quest will need a greegree.')).toBeNull();
    expect(condition('* If you have neither of these requirements, use the [[games necklace]].')).toBeNull();
    expect(condition('* With the [[ring of shadows]], teleport.')).toBeNull();
    // Barrows' first way: "…, which requires 83 Magic, or …" stands inside the sentence.
    expect(waysOf('Barrows/Strategies').ways[0].condition).toBeNull();
    // A condition is read from the start of the way's first part only.
    expect(read(['* Use a [[games necklace]]', '** With 90 [[Magic]], cast [[Annakarl Teleport]].']).ways[0].condition).toBeNull();
  });

  it("ways keep the wiki's order and index", () => {
    const { lead, ways } = read([
      'First paragraph.', '', 'Second paragraph.', '',
      '=== By teleport ===', '* [[Games necklace]]', '* [[Burning amulet]]',
      '=== On foot ===', '* Run north.',
    ]);

    expect(lead.map((way) => [way.index, way.text, way.heading])).toEqual([[0, 'First paragraph.', null], [1, 'Second paragraph.', null]]);
    expect(ways.map((way) => [way.index, way.text, way.heading])).toEqual([
      [0, 'Games necklace', 'By teleport'], [1, 'Burning amulet', 'By teleport'], [2, 'Run north.', 'On foot'],
    ]);
    // A bullet that shows nothing (a map alone) is no way, and the next one takes its index.
    expect(read(['* {{Map|1,2}}', '* [[Fairy ring]]']).ways.map((way) => [way.index, way.text])).toEqual([[0, 'Fairy ring']]);
  });

  it("a page's categories at the foot of its last section are no way and no note", () => {
    // Green dragon/Strategies ends its section with the page's categories.
    const { lead, ways, notes } = read(['Getting there is quite simple with a [[games necklace]].', '', '[[Category:Strategies]]', '[[Category:Wilderness]]']);
    expect([...lead, ...ways].map((way) => way.text)).toEqual(['Getting there is quite simple with a games necklace.']);
    expect(notes).toEqual([]);
    // A link to a category's page shows its words, and stays.
    expect(read(['* See the [[:Category:Teleports|teleports]] or a [[Games necklace]].']).ways[0].text).toBe('See the teleports or a Games necklace.');
  });

  it('reads a condition written after the method and a dash: "<method> - Requires …"', () => {
    const quests = questNames();
    // King Black Dragon: the house obelisk and the games necklace with the obelisk ask for the hard
    // Wilderness Diary "or better"; the Ghorrock Teleport for Desert Treasure I; the canoe's "This
    // requires … as well as …" names two things, and is not read.
    expect(waysOf('King Black Dragon/Strategies').ways.map((way) => way.condition)).toEqual([
      null, diary('Wilderness', 'hard'), quest('Desert Treasure I'), diary('Wilderness', 'hard'), null,
    ]);
    const condition = (line) => read([line], { quests }).ways[0].condition;
    expect(condition('* [[Fairy ring]] - Requires 76 [[Agility]].')).toEqual(skill('agility', 76));
    expect(condition('* [[Fairy ring]] – requires {{SCP|Agility|76}} to cross.')).toEqual(skill('agility', 76));
    // Two needs, or a need of a form D4 does not have, are not read: the way is not checked.
    expect(condition('* [[Spirit tree]] - Requires [[Tree Gnome Village]] or [[The Grand Tree]].')).toBe('unread');
    // A dash that is no condition, and "requires" without a dash, change nothing.
    expect(condition('* [[Games necklace]] - the fastest way.')).toBeNull();
    expect(condition('* A [[Charter ship]], requiring 3,200 coins.')).toBeNull();
  });

  it('reads what a way\'s words require, and says which "requir…" it does not read (review finding 3)', () => {
    const quests = questNames();
    const requires = (line, options = { quests }) => read([line], options).ways[0].requires;
    // Scabarites' AKP: "It requires 62 Agility to cross the river shortcut." A level, for something.
    expect(requires('* Fairy ring code {{Fairycode|AKP}} is south of Sophanem. It requires 62 [[Agility]] to cross the river shortcut.')).toEqual([
      { leaves: [{ req: skill('agility', 62), bare: false }], choice: false },
    ]);
    // Jatizso's DKS, in brackets; Barrows' "which requires 83 Magic, or …" in a sentence of a choice.
    expect(requires('* Fairy ring {{Fairycode|DKS}}, run west over the fence (requires 57 [[Agility]]), and then take the boat.')).toEqual([
      { leaves: [{ req: skill('agility', 57), bare: false }], choice: false },
    ]);
    expect(requires('* Casting [[Barrows Teleport]], which requires 83 [[Magic]], or using a [[Barrows teleport (tablet)|tablet]].')).toEqual([
      { leaves: [{ req: skill('magic', 83), bare: false }], choice: true },
    ]);
    // Leaves joined by "and": a level, a quest by its link or by its name, a tier of a diary.
    expect(requires('* [[Ardougne Teleport]] - requires level 51 [[Magic]] and completion of the [[Plague City]] quest.')[0].leaves.map((leaf) => leaf.req)).toEqual([skill('magic', 51), quest('Plague City')]);
    expect(requires('* Use the [[Enchanted lyre]] (requires completion of the [[Hard Fremennik Diary]]).')[0].leaves.map((leaf) => leaf.req)).toEqual([diary('Fremennik', 'hard')]);
    // Words that are no list of requirements are not read: "a spade", "… and installing two long
    // ropes", a passive "are required", the noun "requirement".
    for (const line of [
      '* A [[spade]] is needed; the cave requires a spade to access.',
      '* Run east via a shortcut that requires 63 [[Agility]] and installing two long ropes.',
      '* 48 [[Agility]] and a [[ninja monkey greegree]] are required to exit the course.',
      '* The minimum requirement is a fast teleport.',
    ]) {
      expect(requires(line).at(-1).leaves, line).toBeNull();
    }
    // Without the saved quests, a link alone may be no quest: it is bare.
    expect(requires('* [[Trollheim Teleport]] (requires 61 [[Magic]] and [[Eadgar\'s Ruse]]).', {})[0].leaves).toEqual([
      { req: skill('magic', 61), bare: false }, { req: quest("Eadgar's Ruse"), bare: true },
    ]);
  });

  it("reads what the opening words say entering the place takes: the God Wars Dungeon's \"Accessing it requires …\" (review finding 3)", () => {
    const gwd = waysOf('God Wars Dungeon');
    expect(gwd.access).toEqual({
      req: {
        t: 'all',
        of: [
          { t: 'any', of: [{ t: 'quest', quest: 'Troll Stronghold', state: 'partial' }, { t: 'ca', tier: 'Easy' }] },
          { t: 'any', of: [skill('strength', 60), skill('agility', 60)] },
        ],
      },
      text: expect.stringMatching(/^Accessing it requires partial completion of Troll Stronghold \(defeating Dad\) or full completion of the Easy Combat Achievements/),
    });
    // The same without the saved quests: the quest is read by its link after "completion of".
    expect(waysOf('God Wars Dungeon', {}).access.req).toEqual(gwd.access.req);
    // Words it cannot read all of are 'unread', with the sentence; a section without them has none.
    expect(read(['Accessing the cave requires a [[spade]] and a lit [[candle]].', '* Use a [[Games necklace]].']).access)
      .toEqual({ req: 'unread', text: 'Accessing the cave requires a spade and a lit candle.' });
    expect(waysOf('Barrows/Strategies').access).toBeNull();
  });

  it('a link to a file or a category is no ref', () => {
    const [way] = read(['* [[File:Necklace.png|link=Games necklace]] Use [[Category:Teleports|teleports]], [[:Category:Jewellery|jewellery]] or a [[Games necklace]] ([[Image:Map.png]])']).ways;

    expect(way.parts[0].refs).toEqual([link('Games necklace')]);
    expect(way.parts[0].joins).toEqual([]);
    expect(read(['* [[Template:Fairycode|codes]] and [[Help:Maps|maps]] and [[Guide:Travel|a guide]]']).ways[0].parts[0].refs).toEqual([]);
    // A link with a section keeps it; the target as the wiki compares it, '_' as a space.
    expect(read(['* [[Wilderness#Transportation|methods of transportation]] or [[Fairy_rings]]']).ways[0].parts[0].refs).toEqual([
      link('Wilderness#Transportation', 'methods of transportation'), link('Fairy rings'),
    ]);
  });

  it('a code ref is in capitals', () => {
    expect(waysOf('Barrows/Strategies').ways[6].parts[0].refs).toEqual([link('Agility'), code('BIP')]);
    expect(read(['* Use the code {{Fairycode|a k p}} or {{fairycode|cir}}.']).ways[0].parts[0].refs).toEqual([code('AKP'), code('CIR')]);
    // Other templates are no refs.
    expect(read(['* {{SCP|Agility|70}} and {{plink|Games necklace}}']).ways[0].parts[0].refs).toEqual([]);
  });

  it('a table in the section is not read', () => {
    const { lead, ways, notes } = waysOf('Zalcano/Strategies');

    // The paragraph above the table; the table of the map and the LocLine below it show no way.
    expect(ways).toEqual([]);
    expect(notes).toEqual([]);
    expect(lead).toHaveLength(1);
    expect(lead[0].parts[0].refs).toEqual([
      link('teleport crystal'), link('Eternal teleport crystal', 'eternal counterpart'), link('Prifddinas'),
      link('teleport to house'), link('scroll of redirection'), link('teleport to house (tablet)', 'tablet'),
    ]);
    // A bullet inside a table is no way, and a table splits two paragraphs.
    const tabled = read(['Above.', '{|', '|', '* [[Games necklace]]', '|}', 'Below.']);
    expect(tabled.ways).toEqual([]);
    expect(tabled.lead.map((way) => way.text)).toEqual(['Above.', 'Below.']);
  });
});

describe('wayText', () => {
  it('a fairy ring code survives', () => {
    expect(wayText('Using the [[Fairy rings|fairy ring]] code {{Fairycode|bkr}} and running south-east')).toBe('Using the fairy ring code BKR and running south-east');
    expect(wayText('{{fairycode|AIQ}} is south of the entrance')).toBe('AIQ is south of the entrance');
  });

  it('a link reads as its label, files, maps, footnotes and prices are dropped', () => {
    expect(wayText(
      '[[File:Barrows Map.png|thumb|right|295px|\n*(Red) Using the [[Barrows Teleport]]]]'
      + "Use a '''[[barrows teleport (tablet)|Barrows teleport tablet]]'''{{GEP|Barrows teleport (tablet)}}"
      + '{{Map|3565,3316|caption=The entrance}}<ref name="x">Since 2024.</ref>, which costs {{NoCoins|1500}}'
      + 'nothing.{{efn|A footnote}}<gallery>\nBarrows.png|The crypt\n</gallery>',
    )).toBe('Use a Barrows teleport tablet, which costs nothing.');
    // A level in an icon reads as the level and the skill; an icon alone reads as nothing.
    expect(wayText('This requires level {{SCP|Woodcutting|57}} or better and the {{SCP|Diary}} [[Wilderness Diary|hard Wilderness Diary]].'))
      .toBe('This requires level 57 Woodcutting or better and the hard Wilderness Diary.');
    expect(wayText('<!-- hidden -->[[Mort\'ton]]')).toBe("Mort'ton");
    expect(wayText(null)).toBe('');
  });

  it('caps at 800 characters at a word', () => {
    const words = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ');
    const text = wayText(words);

    expect(text.length).toBeLessThanOrEqual(800);
    expect(text.endsWith('…')).toBe(true);
    // Cut after a whole word: what stands before the ellipsis begins the text and ends a word of it.
    const kept = text.slice(0, -1);
    expect(words.startsWith(kept)).toBe(true);
    expect(words[kept.length]).toBe(' ');
    expect(kept.length).toBeGreaterThan(780);
    // A text of 800 characters is whole.
    expect(wayText('x'.repeat(800))).toBe('x'.repeat(800));
    expect(wayText(`${'x'.repeat(30)} ${'y'.repeat(30)}`, 40)).toBe(`${'x'.repeat(30)}…`);
  });
});
