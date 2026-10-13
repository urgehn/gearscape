// The wiki page "Guide:Bossing Ladder" (amendment 13.1): the tier a row stands under, the
// bosses it names, its recommended levels as blocks of alternatives, and its quest gates.
// Page cases run on test/fixtures/setup/ladder.wiki.txt, the whole page.
import { describe, expect, it } from 'vitest';
import { LADDER_TIERS, parseLadder } from '../../../src/shared/bosses/ladder.js';
import { SKILL_KEYS } from '../../../src/shared/skills.js';
import { ladderRows } from '../setup/data.js';

const level = (skill, n) => ({ skill, level: n });

// The one row of the ladder with a label.
function row(label) {
  const rows = ladderRows().filter((entry) => entry.label === label);
  if (rows.length !== 1) throw new Error(`${rows.length} rows of the ladder are labelled "${label}"`);
  return rows[0];
}

// A page with one table of one row, under a heading.
const pageWith = (first, second, heading = '== {{Plinkp|Combat Achievements - easy tier icon}} Easy tier ==') => [
  heading,
  '{| class="wikitable lighttable"',
  '|+Easy Bosses',
  '!Boss',
  '!Skill Recommendations / Requirements',
  '|-',
  `|${first}`,
  `|${second}`,
  '|}',
].join('\n');
const read = (first, second, heading) => parseLadder(pageWith(first, second, heading));
const groupsOf = (second) => read('{{Plink|Test boss}}', second)[0].levelGroups;

describe('ladder', () => {
  it('six tiers with 7, 17, 20, 13, 8 and 6 rows', () => {
    const rows = ladderRows();

    expect(LADDER_TIERS).toEqual(['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster']);
    expect([...new Set(rows.map((entry) => entry.tier))]).toEqual(LADDER_TIERS);
    expect(LADDER_TIERS.map((tier) => rows.filter((entry) => entry.tier === tier).length)).toEqual([7, 17, 20, 13, 8, 6]);
    expect(rows).toHaveLength(71);
    expect(Object.keys(rows[0])).toEqual(['tier', 'names', 'label', 'levelGroups', 'quests']);
  });

  it('levels and a quest gate', () => {
    expect(row('Vorkath')).toEqual({
      tier: 'Elite',
      names: ['Vorkath'],
      label: 'Vorkath',
      levelGroups: [[[level('ranged', 80), level('defence', 75)]]],
      quests: ['Dragon Slayer II'],
    });
  });

  it('"or" makes alternatives', () => {
    expect(row('Giant Mole').levelGroups).toEqual([[[level('attack', 60), level('strength', 60)], [level('magic', 60)]]]);
    // Written without a comma, and with one in the wrong place.
    expect(row('Maggot King').levelGroups).toEqual([[
      [level('magic', 85)],
      [level('ranged', 85), level('attack', 85), level('strength', 85), level('defence', 75)],
    ]]);
    expect(row('Nex (Small teams)').levelGroups).toEqual([[[level('attack', 90), level('strength', 90)], [level('ranged', 90), level('magic', 80)]]]);
  });

  it('a blank line starts a new block', () => {
    expect(row('Scurrius').levelGroups).toEqual([
      [[level('attack', 40), level('strength', 40), level('defence', 40)], [level('ranged', 40)], [level('magic', 40)]],
      [[level('prayer', 43)]],
    ]);
    // The block behind the blank line holds the quest alone and is no block of levels.
    expect(row('Deranged archaeologist')).toMatchObject({ levelGroups: [[[level('magic', 50), level('prayer', 40)]]], quests: ['Bone Voyage'] });
  });

  it('"for" is not "or"', () => {
    expect(row('Barrows')).toMatchObject({ levelGroups: [[[level('magic', 35), level('prayer', 43)]]], quests: ['Priest in Peril'] });
  });

  it('a row can name two bosses', () => {
    expect(row('Obor & Bryophyta').names).toEqual(['Obor', 'Bryophyta']);
    expect(row('Crazy archaeologist & Chaos Fanatic').names).toEqual(['Crazy archaeologist', 'Chaos Fanatic']);
    // The second is a plain link.
    expect(row("The Nightmare & Phosani's Nightmare").names).toEqual(['The Nightmare', "Phosani's Nightmare"]);
    // The keys behind the levels are no levels.
    expect(row('Obor & Bryophyta').levelGroups).toEqual([[[level('attack', 40), level('strength', 40), level('defence', 40), level('prayer', 43)]]]);
  });

  it('a label keeps its remark', () => {
    const kril = ladderRows().find((entry) => entry.names.includes("K'ril Tsutsaroth"));

    expect(kril.label).toBe("K'ril Tsutsaroth (Solo)");
    expect(kril.levelGroups).toEqual([[[level('attack', 85), level('strength', 85)], [level('ranged', 85), level('defence', 80)]]]);
    // Written with and without a space in front of the bracket.
    expect(ladderRows().filter((entry) => entry.names.includes('Tombs of Amascut')).map((entry) => [entry.tier, entry.label])).toEqual([
      ['Master', 'Tombs of Amascut (300+ Raid level)'],
      ['Grandmaster', 'Tombs of Amascut (500+ Raid level)'],
    ]);
  });

  it('a label is the text the first Plink shows, and the names are what the row links to', () => {
    const named = (label) => row(label).names;

    expect(named("Vet'ion and Calvar'ion")).toEqual(["Vet'ion"]);
    expect(named('Callisto and Artio')).toEqual(['Callisto']);
    expect(named('Demonic gorillas')).toEqual(['Demonic gorilla']);
    expect(named('Challenge Mode Chambers of Xeric')).toEqual(['Chambers of Xeric/Challenge Mode']);
    expect(named("Yama's Contracts")).toEqual(['Yama#Contracts']);
    // Two rows link to The Gauntlet; the label tells them apart.
    expect(ladderRows().filter((entry) => entry.names.includes('The Gauntlet')).map((entry) => [entry.tier, entry.label])).toEqual([
      ['Hard', 'The Gauntlet'],
      ['Elite', 'The Corrupted Gauntlet'],
    ]);
    // The picture template in front names nothing; the link and the words behind it are the label.
    expect(row('God Wars Dungeon bosses (Teams)')).toMatchObject({ tier: 'Medium', names: ['God Wars Dungeon'] });
  });

  it('labels the 71 rows', () => {
    expect(ladderRows().map((entry) => entry.label)).toEqual([
      'Brutus', 'Wintertodt', 'Tempoross', 'Barrows', 'Obor & Bryophyta', 'Deranged archaeologist', 'Scurrius',
      'Shellbane Gryphon', 'Barbarian Assault', 'Amoxliatl', 'The Hueycoatl', 'Hespori', 'Giant Mole',
      'Crazy archaeologist & Chaos Fanatic', 'Kraken', 'Sarachnis', 'King Black Dragon', 'Zalcano', 'Thermonuclear smoke devil',
      'The Mimic', 'Royal Titans', 'Moons of Peril', 'Mad Angel', 'God Wars Dungeon bosses (Teams)',
      'Scorpia', 'Chaos Elemental', "Vet'ion and Calvar'ion", 'Venenatis and Spindel', 'Callisto and Artio', 'Dagannoth Kings',
      'Grotesque Guardians', 'Skotizo', 'TzTok-Jad', 'Demonic gorillas', 'Tormented Demon', 'The Gauntlet', 'Abyssal Sire',
      'Cerberus', 'Araxxor', 'Alchemical Hydra', 'Corporeal Beast', 'Kalphite Queen', 'Commander Zilyana (Solo)', "K'ril Tsutsaroth (Solo)",
      'Zulrah', 'Vorkath', 'Phantom Muspah', 'Duke Sucellus', 'Maggot King', "Kree'arra (Solo)", 'General Graardor (Solo)',
      'The Corrupted Gauntlet', 'The Whisperer', 'The Leviathan', 'Vardorvis', 'Nex (Small teams)', 'Yama',
      'Tombs of Amascut (300+ Raid level)', 'Chambers of Xeric', "The Nightmare & Phosani's Nightmare", 'Demonic Brutus',
      'Doom of Mokhaiotl', 'Theatre of Blood', 'Sol Heredit', 'TzKal-Zuk',
      'Challenge Mode Chambers of Xeric', 'Tombs of Amascut (500+ Raid level)', 'Hard Mode Theatre of Blood', "Yama's Contracts",
      'Awakened Desert Treasure II Bosses', 'Grandmaster Combat Achievements',
    ]);
  });

  it('a quest link target is kept in full', () => {
    // The page shows "Desert Treasure II"; the link goes to the quest's whole name.
    expect(row('Duke Sucellus').quests).toEqual(['Desert Treasure II - The Fallen Empire']);
    // Two quests on one row, each as the page links it.
    expect(row('Demonic Brutus')).toMatchObject({
      levelGroups: [[[level('attack', 80), level('strength', 80), level('defence', 80)]]],
      quests: ['Desert Treasure II - The Fallen Empire', 'Ides of milk'],
    });
  });

  it('a row without levels has no level groups', () => {
    expect(row('Zalcano')).toMatchObject({ tier: 'Medium', levelGroups: [], quests: ['Song of the Elves'] });
    // It is the only one.
    expect(ladderRows().filter((entry) => entry.levelGroups.length === 0).map((entry) => entry.label)).toEqual(['Zalcano']);
  });

  it('every level is a skill and a level of the game, and no string holds markup', () => {
    const levels = ladderRows().flatMap((entry) => entry.levelGroups.flat(2));
    const strings = ladderRows().flatMap((entry) => [entry.tier, entry.label, ...entry.names, ...entry.quests]);

    expect(levels.length).toBeGreaterThan(200);
    expect(levels.filter((entry) => !SKILL_KEYS.includes(entry.skill) || !Number.isInteger(entry.level) || entry.level < 1 || entry.level > 99)).toEqual([]);
    expect(ladderRows().flatMap((entry) => entry.levelGroups.flat()).filter((alternative) => alternative.length === 0)).toEqual([]);
    expect(strings.filter((text) => /\[\[|\]\]|\{\{|\}\}|<|>|\n/.test(text) || text !== text.trim() || text === '')).toEqual([]);
  });

  it('reads the same rows twice, and none for a text without a table or for no text', () => {
    expect(parseLadder(pageWith('{{Plink|Obor}}', '{{SCP|Attack|40}}'))).toEqual(parseLadder(pageWith('{{Plink|Obor}}', '{{SCP|Attack|40}}')));
    expect(['', '== Easy tier ==\nThe ladder moved.', undefined, null, 7].map(parseLadder)).toEqual([[], [], [], [], []]);
  });
});

describe('ladder: tiers', () => {
  const tierOf = (heading, before = '') => read('{{Plink|Obor}}', '', `${before}${heading}`).map((entry) => entry.tier);

  it('a level-2 heading that names a tier sets it', () => {
    expect(tierOf('== Easy tier ==')).toEqual(['Easy']);
    expect(tierOf('=={{Plinkp|Combat Achievements - grandmaster tier icon}} Grandmaster Tier==')).toEqual(['Grandmaster']);
    expect(tierOf('== The [[Combat Achievements|master]] tier ==')).toEqual(['Master']);
  });

  it('a deeper heading leaves the tier as it is', () => {
    expect(tierOf('=== Wilderness bosses of the hard tier ===', '== Medium tier ==\n')).toEqual(['Medium']);
  });

  it('a table under no tier is no part of the ladder', () => {
    expect(tierOf('')).toEqual([]);
    expect(tierOf('== See also ==', '== Easy tier ==\n')).toEqual([]);
    // "tier" without the name of one, and the name of one without "tier".
    expect(tierOf('== Tier list ==')).toEqual([]);
    expect(tierOf('== Hard bosses ==')).toEqual([]);
    expect(tierOf('=== Easy tier ===')).toEqual([]);
  });
});

describe('ladder: one row', () => {
  it('a level is a skill of the game with a level from 1 to 99', () => {
    expect(groupsOf('{{SCP|Slayer|87+}} {{SCP|Runecraft|1}} {{SCP|Hitpoints|99}}')).toEqual([[[level('slayer', 87), level('runecraft', 1), level('hitpoints', 99)]]]);
    expect(groupsOf('{{SCP|Combat|100}} {{SCP|Quest}} {{SCP|Magic}} {{SCP|Magic|150}} {{SCP|Magic|0}} {{SCP|Magic|high}} {{Plink|Fire cape}}')).toEqual([]);
  });

  it('an "or" inside a link or a template separates nothing', () => {
    expect(groupsOf('{{SCP|Attack|60}} [[Dead or Alive|x]] {{SCP|Magic|60}} {{Plink|Trick or treat}} {{SCP|Ranged|60}}')).toEqual([
      [[level('attack', 60), level('magic', 60), level('ranged', 60)]],
    ]);
    expect(groupsOf('{{SCP|Attack|60}}, Or {{SCP|Magic|60}}\nOR{{SCP|Ranged|60}}')).toEqual([[[level('attack', 60)], [level('magic', 60)], [level('ranged', 60)]]]);
  });

  it('alternatives and blocks without a level are left out', () => {
    expect(groupsOf('a rope or {{SCP|Attack|60}} or a friend\n\nor nothing\n\n{{SCP|Prayer|43}}')).toEqual([[[level('attack', 60)]], [[level('prayer', 43)]]]);
  });

  it('a quest is the link behind the quest icon, each once', () => {
    const quests = (second) => read('{{Plink|Test boss}}', second)[0].quests;

    expect(quests('{{SCP|Quest}} [[A]], {{SCP|quest}}[[B|b]] and {{SCP|Quest}} [[A]]')).toEqual(['A', 'B']);
    // An icon with no link behind it, and a link with no icon in front.
    expect(quests('{{SCP|Quest}} completion of [[A]], [[B]] {{SCP|Quest}}')).toEqual([]);
    expect(quests('{{SCP|Quest}} [[File:Quest point icon.png]] [[A]]')).toEqual([]);
  });

  it('a row names what its Plinks and plain links name, in the order of the cell', () => {
    const [entry] = read('[[File:Boss.png]] [[A_boss|the first]] and {{plink|B boss|pic=Rope}} / {{Plinkp|Rope}} {{Plink||txt=nothing}} [[C boss]] (Teams)', '');

    expect(entry.names).toEqual(['A boss', 'B boss', 'C boss']);
    expect(entry.label).toBe('A boss & B boss & C boss (Teams)');
  });

  it('hostile text in a label and a name comes out as text', () => {
    const [entry] = read("{{Plink|<b>Boss</b>|txt=<script>alert(1)</script> ''the'' [[x|<i>boss</i>]]}} <img src=x onerror=alert(1)> (Solo)", '');

    expect(entry.names).toEqual(['Boss']);
    expect(entry.label).toBe('alert(1) the boss (Solo)');
  });

  it('a row without cells names nothing', () => {
    const rows = parseLadder(['== Easy tier ==', '{|', '!Boss', '|-', '|{{Plink|Obor}}', '|{{SCP|Attack|40}}', '|-', '|}'].join('\n'));

    expect(rows).toEqual([
      { tier: 'Easy', names: ['Obor'], label: 'Obor', levelGroups: [[[level('attack', 40)]]], quests: [] },
      { tier: 'Easy', names: [], label: '', levelGroups: [], quests: [] },
    ]);
  });
});
