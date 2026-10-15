// The quest bucket's rows and the quest list (stage 3b part 1 plan 5.3, D7, D9, D28), read from
// the fixtures cut from the saved answers of R2 and R3. Every requirement pinned here is worked out
// by hand from the fixture row it names; the row's lines stand beside the assertion.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { questPointsOf, readQuestList, readQuestRows } from '../../../src/shared/progress/quests.js';
import { questEnum, questListHtml, questRows } from './data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const json = (file) => JSON.parse(readFileSync(path.resolve(HERE, file), 'utf8'));
const names = json('../../../src/shared/data/quest-names.json');
const bossKeys = json('../../../src/shared/data/boss-keys.json');

const list = () => readQuestList(questListHtml(), { names });
const read = (rows = questRows(), given = {}) => readQuestRows(rows, { names, bossKeys, list: list(), ...given });
const entryOf = (page, quests = read().quests) => quests.find((quest) => quest.page === page);

const quest = (name, state = 'completed') => ({ t: 'quest', quest: name, state });
const skill = (key, level, boostable) => ({ t: 'skill', skill: key, level, ...(boostable === undefined ? {} : { boostable }) });
const manual = (text) => ({ t: 'manual', text });
const questLeaves = (req) => req.of.filter((leaf) => leaf.t === 'quest').map((leaf) => leaf.quest);

describe('quests', () => {
  it("quests: Dragon Slayer II's requirements as worked out by hand from the fixture row", () => {
    const entry = entryOf('Dragon Slayer II');
    // *200 Quest points [required to start]
    // *Magic 75, Smithing 70, Mining 68, Crafting 62, Agility 60, Thieving 60, Construction 50,
    //  Hitpoints 50, each [not boostable] [required to start]
    // *Completion of the following quests: the seven at the second bullet level (Legends' Quest,
    //  Dream Mentor, A Tail of Two Cats, Animal Magnetism, Ghosts Ahoy, Bone Voyage, Client of
    //  Kourend); the levels below them repeat their own prerequisites and are not read
    // *Started the pyre ship portion of the Barbarian Training miniquest …: no quest line, manual
    expect(entry.requires).toEqual({
      t: 'all',
      of: [
        { t: 'qp', points: 200 },
        skill('magic', 75, false), skill('smithing', 70, false), skill('mining', 68, false), skill('crafting', 62, false),
        skill('agility', 60, false), skill('thieving', 60, false), skill('construction', 50, false), skill('hitpoints', 50, false),
        quest("Legends' Quest"), quest('Dream Mentor'), quest('A Tail of Two Cats'), quest('Animal Magnetism'),
        quest('Ghosts Ahoy'), quest('Bone Voyage'), quest('Client of Kourend'),
        manual('Started the pyre ship portion of the Barbarian Training miniquest to gain access to the Ancient Cavern'),
      ],
    });
    // The first nine lines are marked "required to start".
    expect(entry.toStart).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(entry.soft).toBeNull();
    expect([entry.key, entry.page, entry.name, entry.parent, entry.difficulty, entry.length]).toEqual([
      'dragon slayer ii', 'Dragon Slayer II', 'Dragon Slayer II', null, 'Grandmaster', 'Very Long',
    ]);
    // The quest list's row: <td>136</td> … <td>5</td>, in the members' table.
    expect([entry.members, entry.qp]).toEqual([true, 5]);
    expect(entry.start).toBe("Talk to Alec Kincade outside the Myths' Guild.");
    expect(entry.enemies.slice(0, 4)).toEqual([
      { text: 'Vorkath (level 392)', link: 'Vorkath' },
      { text: 'Spawn (level 100)', link: 'Spawn (Dragon Slayer II)' },
      { text: 'Robert the Strong (level 224)', link: 'Robert the Strong' },
      { text: '2 Green dragon (level 79)', link: 'Green dragon' },
    ]);
    expect(entry.ironman).toBeNull();
  });

  it('quests: only the direct prerequisites are read', () => {
    // Secrets of the North lists its quests six bullet levels deep; the second level holds its own.
    const entry = entryOf('Secrets of the North');
    expect(questLeaves(entry.requires)).toEqual(['Making Friends with My Arm', "The General's Shadow", 'Devious Minds', 'Hazeel Cult']);
    expect(entry.requires.of.slice(0, 3)).toEqual([skill('agility', 69, false), skill('thieving', 64, false), skill('hunter', 56, false)]);
    // Desert Treasure I: five quests at the second level, Death Plateau at the third is Troll Stronghold's.
    expect(questLeaves(entryOf('Desert Treasure I').requires)).toEqual(['The Dig Site', 'Temple of Ikov', 'The Tourist Trap', 'Troll Stronghold', 'Priest in Peril', 'Waterfall Quest']);
  });

  it('quests: the top-level completion lines are prerequisites', () => {
    // * Completion of [[Priest in Peril]] / * Completion of [[The Restless Ghost]]
    expect(entryOf('Nature Spirit').requires).toEqual({ t: 'all', of: [quest('Priest in Peril'), quest('The Restless Ghost')] });
    // * Completed [[Priest in Peril]] / * Completed [[The Restless Ghost]] / * Agility 25, Cooking 20 [boostable]
    expect(entryOf('Ghosts Ahoy').requires).toEqual({
      t: 'all', of: [quest('Priest in Peril'), quest('The Restless Ghost'), skill('agility', 25, true), skill('cooking', 20, true)],
    });
    // *Completion of [[Cook's Assistant]], under "To start the quest and finish the first chapter:"
    expect(entryOf('Recipe for Disaster').requires.of.slice(0, 3)).toEqual([skill('cooking', 10, true), quest("Cook's Assistant"), manual('All prerequisite quest requirements')]);
    // *Completed [[The Grand Tree]] quest
    expect(entryOf('The Eyes of Glouphrie').requires.of[0]).toEqual(quest('The Grand Tree'));
    // * Completion of {quest point icon} [[Death Plateau]]: the icon is no word of the line.
    expect(entryOf('Troll Stronghold').requires.of[0]).toEqual(quest('Death Plateau'));
    // * Partial completion of [[The Restless Ghost]]
    expect(entryOf('Creature of Fenkenstrain').requires.of.slice(0, 2)).toEqual([quest('Priest in Peril'), quest('The Restless Ghost', 'partial')]);
    // Bare links at the top, one with a remark; the line below a quest is that quest's own:
    // *[[Curse of the Empty Lord]], for full [[ghostly robes]]
    // **Started [[Desert Treasure I]], for the [[ring of visibility]]
    // *[[Fight Arena]]
    expect(entryOf("The General's Shadow").requires).toEqual({ t: 'all', of: [quest('Curse of the Empty Lord'), quest('Fight Arena')] });
    // Below a manual line, the lines say how it is met: either holds.
    // *Access to [[Keldagrim]] / **[[The Giant Dwarf]] started (the shape of Ratcatchers' row)
    const access = readQuestRows([
      { page_name: 'The Giant Dwarf', requirements: 'None' },
      { page_name: 'Test Quest', requirements: '*Access to [[Keldagrim]]\n**[[The Giant Dwarf]] started' },
    ], { names, bossKeys }).quests[1];
    expect(access.requires).toEqual({ t: 'all', of: [{ t: 'any', of: [manual('Access to Keldagrim'), quest('The Giant Dwarf', 'started')] }] });
  });

  it("quests: an ability line is soft, and the quest's requires does not hold it", () => {
    // * 32 Quest points to enter the Champions' Guild / * The ability to defeat a level 83 dragon
    const dragon = entryOf('Dragon Slayer I');
    expect(dragon.requires).toEqual({ t: 'all', of: [{ t: 'qp', points: 32 }] });
    expect(dragon.soft).toEqual({ t: 'all', of: [manual('The ability to defeat a level 83 dragon')] });
    // Two lines without bullets: the first is soft, the second a note that asks for nothing.
    const merlin = entryOf("Merlin's Crystal");
    expect(merlin.requires).toEqual({ t: 'all', of: [] });
    expect(merlin.soft).toEqual({ t: 'all', of: [manual('Must be able to defeat a level 39 enemy.')] });
    // "None" asks for nothing.
    expect([entryOf("Cook's Assistant").requires, entryOf("Cook's Assistant").soft]).toEqual([{ t: 'all', of: [] }, null]);
    // A level with "or" behind it is one of two: the level, or what the line names instead.
    // * Slayer 10 [not boostable] [not required to start] '''or''' the [[gas mask]] from [[Plague City]]
    expect(entryOf('Desert Treasure I').requires.of.slice(-2)).toEqual([
      { t: 'any', of: [skill('slayer', 10, false), manual('Slayer 10 or the gas mask from Plague City')] },
      manual('Access to Morytania Graveyard'),
    ]);
  });

  it('quests: the rows of Recipe for Disaster/Full guide are no quest, and a subquest takes the name the fixture enum gives its page, with Recipe for Disaster as its parent', () => {
    const { quests, problems } = read();
    expect(problems).toEqual([]);
    expect(questRows().filter((row) => row.page_name === 'Recipe for Disaster/Full guide')).toHaveLength(11);
    expect(entryOf('Recipe for Disaster/Full guide', quests)).toBeUndefined();
    // One entry per page: the 135 pages of the fixture rows but the full guide.
    expect(quests).toHaveLength(134);
    expect(new Set(quests.map((entry) => entry.key)).size).toBe(134);

    const awowogei = entryOf('Recipe for Disaster/Freeing King Awowogei', quests);
    expect([awowogei.name, awowogei.key, awowogei.parent]).toEqual(['Recipe for Disaster - King Awowogei', 'recipe for disaster - king awowogei', 'Recipe for Disaster']);
    expect(questEnum().names).toContain(awowogei.name);
    const parts = quests.filter((entry) => entry.parent === 'Recipe for Disaster');
    expect(parts).toHaveLength(10);
    for (const part of parts) expect(questEnum().names, part.page).toContain(part.name);
    // The parent is the game's "Recipe for Disaster", a part of nothing, with the wiki's 10 points.
    expect([entryOf('Recipe for Disaster', quests).name, entryOf('Recipe for Disaster', quests).parent, entryOf('Recipe for Disaster', quests).qp]).toEqual(['Recipe for Disaster', null, 10]);
    // A prerequisite subquest is named as the game names it:
    // **[[Recipe for Disaster/Freeing_King_Awowogei|Recipe for Disaster]] (Freeing King [[Awowogei]])
    expect(questLeaves(entryOf('Monkey Madness II', quests).requires)).toContain('Recipe for Disaster - King Awowogei');
  });

  it('quests: "8 [[oak plank]]s" needs 8, "A [[pickaxe]]" needs 1, a bullet without a link is text', () => {
    const items = entryOf('Dragon Slayer II').items;
    expect(items.slice(0, 5)).toEqual([
      { text: 'A pickaxe', links: [{ title: 'Pickaxe', need: 1 }], depth: 1 },
      { text: 'An axe', links: [{ title: 'Axe', need: 1 }], depth: 1 },
      { text: '8 oak planks', links: [{ title: 'Oak plank', need: 8 }], depth: 1 },
      { text: '10 swamp paste', links: [{ title: 'Swamp paste', need: 10 }], depth: 1 },
      { text: 'At least 12 nails of any kind (Note: Bringing more is recommended; nails may bend!)', links: [{ title: 'Nail', need: 12 }], depth: 1 },
    ]);
    // The number stands before each link it counts.
    expect(items.at(-1)).toEqual({ text: 'Runes for 3 Fire Wave spells or 3 Fire Surge spells', links: [{ title: 'Fire Wave', need: 3 }, { title: 'Fire Surge', need: 3 }], depth: 1 });
    expect(entryOf('Nature Spirit').items).toEqual([
      { text: 'Silver sickle', links: [{ title: 'Silver sickle', need: 1 }], depth: 1 },
      { text: 'Ghostspeak amulet', links: [{ title: 'Ghostspeak amulet', need: 1 }], depth: 1 },
      { text: '6 empty inventory spaces', links: [], depth: 1 },
    ]);
    // A bullet a level down keeps its depth: ** 31 [[Ecto-token]]s (16 with [[Ring of Charos(a)]])
    expect(entryOf('Ghosts Ahoy').items[1]).toEqual({ text: '31 Ecto-tokens (16 with Ring of Charos(a))', links: [{ title: 'Ecto-token', need: 31 }, { title: 'Ring of Charos(a)', need: 1 }], depth: 2 });
    // "None" is no item.
    expect(entryOf("Cook's Assistant").enemies).toEqual([]);
    // The ironman notes as plain text, a level's icon as its words.
    expect(entryOf('Nature Spirit').ironman).toBe('Crafting 18 to craft a silver sickle using a silver bar on a furnace with a sickle mould in your inventory. The silver bar may be purchased from the Silver merchant in Ardougne.');
  });

  it('quests: a row without requirements, and one whose spans are malformed, give a problem and no throw', () => {
    const rows = [
      null,
      { page_name: 7, requirements: 'None' },
      { page_name: 'Test Quest One' },
      { page_name: 'Test Quest Two', requirements: '*<span class="scp" data-skill="Kudos" data-level="many">[[File:Kudos.png]] many</span>\n*Completion of [[Test Quest One]]' },
      { page_name: 'Test Quest Three', requirements: '*<span class="scp" data-skill="Magic" data-level="300">[[File:Magic icon.png]] 300 [[Magic]]</span>' },
    ];
    const { quests, problems } = readQuestRows(rows, { names, bossKeys });
    expect(problems).toEqual([
      'row 1: is not an object',
      'row 2: has no page name',
      '"Test Quest One": has no requirements, so it is read as no quest',
      '"Test Quest Two": the level "many" of Kudos is not read',
      '"Test Quest Three": the level "300" of Magic is not read',
    ]);
    // A line the reader cannot read stays manual; Test Quest One has no row, so it is no quest.
    expect(quests.map((entry) => [entry.page, entry.requires])).toEqual([
      ['Test Quest Two', { t: 'all', of: [manual('many'), manual('Completion of Test Quest One')] }],
      ['Test Quest Three', { t: 'all', of: [manual('Magic 300')] }],
    ]);
    // Without the quest list neither the points nor members are known.
    expect([quests[0].members, quests[0].qp, quests[0].difficulty, quests[0].items, quests[0].start]).toEqual([null, null, null, [], null]);
    expect(readQuestRows(null, {})).toEqual({ quests: [], problems: ['the rows are not a list'] });
  });

  it('quests: the quest list gives the fixture quests\' points and members as worked out by hand; a miniquest has 0 points; questPointsOf leaves Recipe for Disaster out and gives each of its parts 1', () => {
    const { rows, problems } = list();
    expect(problems).toEqual([]);
    // 14 free-to-play rows, 113 members' rows and 19 miniquests (the fixture's README).
    expect(rows.size).toBe(146);
    expect([...rows.values()].filter((row) => row.mini)).toHaveLength(19);
    // <tr data-rowid="Cook's Assistant"><td>1</td> … <td>1</td>, in the free-to-play table.
    expect(rows.get("cook's assistant")).toEqual({ page: "Cook's Assistant", qp: 1, members: false, number: '1', mini: false });
    expect(rows.get('dragon slayer ii')).toEqual({ page: 'Dragon Slayer II', qp: 5, members: true, number: '136', mini: false });
    expect(rows.get('nature spirit')).toEqual({ page: 'Nature Spirit', qp: 2, members: true, number: '55', mini: false });
    // A miniquest: no number and no points column; 0 points, members not stated by its table.
    expect(rows.get("alfred grimhand's barcrawl")).toEqual({ page: "Alfred Grimhand's Barcrawl", qp: 0, members: null, number: null, mini: true });
    // Recipe for Disaster: the parent's 10 and its ten parts of 1, by the game's names.
    expect(rows.get('recipe for disaster')).toEqual({ page: 'Recipe for Disaster', qp: 10, members: true, number: '100', mini: false });
    expect(rows.get('recipe for disaster - culinaromancer')).toEqual({ page: 'Recipe for Disaster/Defeating the Culinaromancer', qp: 1, members: true, number: '100.10', mini: false });

    const points = questPointsOf(list(), read().quests);
    expect(points.has('recipe for disaster')).toBe(false);
    const parts = [...points].filter(([key]) => key.startsWith('recipe for disaster - '));
    expect(parts).toHaveLength(10);
    // Ten parts of 1: 10, never 20 with the parent's 10 beside them.
    expect(parts.reduce((sum, [, qp]) => sum + qp, 0)).toBe(10);
    // Every row of the list but the parent.
    expect(points.size).toBe(145);
    expect(points.get("alfred grimhand's barcrawl")).toBe(0);
  });

  it('quests: the quest list without its tables gives problems and no throw', () => {
    expect(readQuestList('<p>Nothing here</p>', { names })).toEqual({
      rows: new Map(),
      problems: ['the quest list has no section "Free-to-play_quests"', 'the quest list has no section "Members\'_quests"', 'the quest list has no section "Miniquests"'],
    });
    expect(readQuestList(null, { names }).problems).toEqual(['the quest list is no text']);
    // The page sets a small table of counts beside each table of quests; it is passed over.
    const counts = '<table class="wikitable align-center-1 align-left-2" style="float:right">\n<tbody><tr>\n<th>Difficulty</th>\n<th>Quests</th></tr>\n<tr><td>Novice</td><td>12</td></tr></tbody></table>\n';
    const besides = questListHtml().replace('<h2 id="Free-to-play_quests">Free-to-play quests</h2></div>\n', (heading) => heading + counts);
    expect(besides).not.toBe(questListHtml());
    expect(readQuestList(besides, { names })).toEqual(list());
    // A section whose table has no column of points is a problem.
    const pointless = questListHtml().replace(/<th><span class="scp" data-skill="Quest points"[\s\S]*?<\/th>/, '<th>Points</th>');
    expect(readQuestList(pointless, { names }).problems).toEqual(['the quest list\'s section "Free-to-play_quests" has no table with a column of names and of quest points']);
    // A row whose points are not a number is left out, with a problem.
    const html = questListHtml().replace(/(<tr data-rowid="Dragon Slayer II">[\s\S]*?Very Long<\/td>\n<td>)5(<\/td>)/, '$1five$2');
    expect(html).not.toBe(questListHtml());
    const { rows, problems } = readQuestList(html, { names });
    expect(problems).toEqual(['the quest list\'s row "Dragon Slayer II": the points "five" are no whole number']);
    expect(rows.has('dragon slayer ii')).toBe(false);
  });
});
