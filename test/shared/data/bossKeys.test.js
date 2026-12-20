// The boss catalogue table src/shared/data/boss-keys.json (one row for each boss activity of
// the official hiscores), its validator, and the script that proposes and checks the table.
// The table is typed by a person from the wiki data; what is pinned here is what the plan and
// the amendment (sections 11.2 and 13) say of it, so a slip of the hand fails here. The
// validator runs against the fixtures in these tests; scripts/data/build-boss-keys.mjs runs
// the same one against the whole saved wiki data.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BOSS_TASK_NAMES,
  checkTable,
  pageHard,
  proposeRow,
  readBossKeys,
  referenceLists,
  rlKeyOf,
  rlKeyProblems,
} from '../../../scripts/data/build-boss-keys.mjs';
import { tables } from '../../../src/shared/data/index.js';
import { bossKey, validateBossKeys } from '../../../src/shared/data/validate.js';
import { bossRows, ladderRows, monsterRows, rawCombatAchievements, rawMoneyMaking, weaponLists } from '../setup/data.js';

const WIKI = 'https://oldschool.runescape.wiki/w/';
const GUIDE = 'Money making guide/';

const HISCORES = JSON.parse(readFileSync(new URL('../../fixtures/hiscores-main.json', import.meta.url), 'utf8'));
const ACTIVITIES = HISCORES.activities.map((activity) => activity.name);
// The 71 boss activities; the 20 before them (Grid Points to Collections Logged) are no bosses.
const BOSSES = ACTIVITIES.slice(ACTIVITIES.indexOf('Abyssal Sire'));

// The boss tasks of the Slayer skill as amendment 11.2 lists them: eight whose strategy page
// needs an exception, then the 28 that map by the rule alone.
const BOSS_TASKS = [
  'The Cave Kraken Boss', 'TzTok-Jad', 'TzKal-Zuk', 'Barrows Brothers', 'Crazy Archaeologists', 'Deranged Archaeologist',
  'The Thermonuclear Smoke Devil', 'The Shellbane Gryphon',
  'The Abyssal Sire', 'The Alchemical Hydra', 'Araxxor', 'Callisto', 'Cerberus', 'The Chaos Elemental', 'The Chaos Fanatic',
  'Dagannoth Kings', 'Duke Sucellus', 'General Graardor', 'The Giant Mole', 'The Grotesque Guardians', 'The Kalphite Queen',
  'The King Black Dragon', "Kree'arra", "K'ril Tsutsaroth", 'The Maggot King', 'The Phantom Muspah', 'Sarachnis', 'Scorpia',
  'The Leviathan', 'The Whisperer', 'Vardorvis', 'Venenatis', "Vet'ion", 'Vorkath', 'Commander Zilyana', 'Zulrah',
];

const { bossKeys } = tables;
const rowOf = (hiscores) => {
  const rows = bossKeys.rows.filter((row) => row.hiscores === hiscores);
  if (rows.length !== 1) throw new Error(`${rows.length} rows of the table are for "${hiscores}"`);
  return rows[0];
};

// What the fixtures hold of the wiki data the table points into. The Boss page, the ladder, the
// Combat Achievements and the money making guides are whole; the gear pages are the 152 of the
// 155 that have a weapon list; the monster rows are those of 150 pages (22 chosen pages, and
// every monster of 21 Slayer categories).
const lists = () => ({
  hiscoresNames: ACTIVITIES,
  gearPages: [...new Set(weaponLists().map((list) => list.page_name))],
  monsterRows: monsterRows(),
  bossPageNames: bossRows().flatMap((row) => row.names),
  ladderNames: ladderRows().flatMap((row) => [...row.names, row.label]),
  caMonsters: rawCombatAchievements().map((task) => task.monster),
  moneyMakingPages: rawMoneyMaking().map((guide) => guide.page_name),
  slayerBossTaskNames: BOSS_TASKS,
});
const check = (table, more = {}) => validateBossKeys(table, { ...lists(), complete: false, ...more });
// Everything but the monster rows is checked as if the lists were whole.
const checkWhole = (table) => validateBossKeys(table, { ...lists(), monsterRows: null, complete: true });

// The real table with one row replaced, taken out (change null) or added.
const withRow = (hiscores, change) => ({
  ...bossKeys,
  rows: bossKeys.rows.flatMap((row) => (row.hiscores !== hiscores ? [row] : change === null ? [] : [{ ...row, ...change }])),
});
const withMore = (...rows) => ({ ...bossKeys, rows: [...bossKeys.rows, ...rows] });

// The ladder row a boss gets: the row labelled like the table's `ladder`, else the first row that links to it.
const ladderRowOf = (hiscores) => {
  const { ladder } = rowOf(hiscores);
  return ladderRows().find((row) => row.label.toLowerCase() === ladder.toLowerCase()) ?? ladderRows().find((row) => row.names.includes(ladder));
};

describe('boss-keys', () => {
  it('every hiscores activity from "Abyssal Sire" on has exactly one row', () => {
    expect(BOSSES).toHaveLength(71);
    expect(BOSSES[0]).toBe('Abyssal Sire');
    expect(BOSSES.at(-1)).toBe('Zulrah');
    // One row each, in the order of the hiscores.
    expect(bossKeys.rows.map((row) => row.hiscores)).toEqual(BOSSES);

    const others = ACTIVITIES.slice(0, ACTIVITIES.indexOf('Abyssal Sire'));
    expect(others).toHaveLength(20);
    expect([others[0], others.at(-1)]).toEqual(['Grid Points', 'Collections Logged']);
    for (const name of others) expect(bossKeys.rows.some((row) => row.hiscores === name), name).toBe(false);
  });

  it('keys are unique slugs of the hiscores names', () => {
    const keys = bossKeys.rows.map((row) => row.key);

    expect(new Set(keys).size).toBe(71);
    for (const row of bossKeys.rows) {
      expect(row.key, row.hiscores).toBe(bossKey(row.hiscores));
      expect(row.key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
    expect(rowOf("K'ril Tsutsaroth").key).toBe('kril-tsutsaroth');
    expect(rowOf("Kree'Arra").key).toBe('kreearra');
    expect(rowOf('Chambers of Xeric: Challenge Mode').key).toBe('chambers-of-xeric-challenge-mode');
    expect(rowOf('TzKal-Zuk').key).toBe('tzkal-zuk');
  });

  it('the table is sound against the fixture slices', () => {
    expect(check(bossKeys)).toEqual([]);
  });

  it('every reference into a source the fixtures hold whole is followed', () => {
    // The Boss page, the ladder, the Combat Achievements and the guides are whole in the fixtures,
    // and every page the table names for a setup is among the 152 gear pages with a weapon list.
    expect(checkWhole(bossKeys)).toEqual([]);

    // Of the monster pages of the slice, the table names these: 23 of the 28 chosen pages (the six
    // Wilderness bosses of the Wilderness fixtures among them), and four bosses whose rows came in
    // with their Slayer category (the Alchemical Hydra with Hydras, the Kalphite Queen with
    // Kalphite, the Shellbane gryphon with Gryphons and Skotizo with Greater Demons).
    const held = new Set(monsterRows().map((row) => row.page));
    const named = bossKeys.rows.flatMap((row) => row.monsters.map((monster) => monster.page));
    expect(named.filter((page) => held.has(page))).toEqual([
      'Abyssal Sire', 'Alchemical Hydra', 'Bryophyta', 'Callisto', "Calvar'ion", 'Chaos Elemental', 'Crazy archaeologist', 'Dagannoth Prime',
      'Dagannoth Rex', 'Dagannoth Supreme', 'Doom of Mokhaiotl', 'Dusk', 'Dawn', 'Kalphite Queen', 'King Black Dragon', 'Kraken', "K'ril Tsutsaroth",
      'Obor', 'Shellbane gryphon', 'Skotizo', 'Sol Heredit', 'TzKal-Zuk', 'TzTok-Jad', "Vet'ion", 'Vorkath', 'Yama', 'Zulrah',
    ]);
  });

  it('the three Dagannoth Kings share one strategy page and one Slayer task name', () => {
    for (const king of ['Dagannoth Prime', 'Dagannoth Rex', 'Dagannoth Supreme']) {
      const row = rowOf(king);
      expect(row.strategyPage).toBe('Dagannoth Kings/Strategies');
      expect(row.slayerTaskName).toBe('Dagannoth Kings');
      expect(row.ladder).toBe('Dagannoth Kings');
      // Each king is a monster, a row of the page Boss and a Combat Achievement monster of its own.
      expect([row.wikiPage, row.monsters, row.bossPageNames, row.caMonsters]).toEqual([king, [{ page: king, subs: null }], [king], [king]]);
    }
    expect(rowOf('Dagannoth Rex').moneyMaking).toEqual([
      `${GUIDE}Killing Dagannoth Kings (Rex only)`,
      `${GUIDE}Killing Dagannoth Kings (Solo tribrid)`,
    ]);
    expect(rowOf('Dagannoth Prime').moneyMaking).toEqual([`${GUIDE}Killing Dagannoth Kings (Solo tribrid)`]);
  });

  it('TzKal-Zuk points at Inferno/Strategies and Sol Heredit at Fortis Colosseum/Strategies', () => {
    expect(rowOf('TzKal-Zuk').strategyPage).toBe('Inferno/Strategies');
    expect(rowOf('TzKal-Zuk').wikiPage).toBe('TzKal-Zuk');
    expect(rowOf('Sol Heredit').strategyPage).toBe('Fortis Colosseum/Strategies');
    expect(rowOf('Sol Heredit').caMonsters).toEqual(['Fortis Colosseum']);
    expect(rowOf('TzTok-Jad').strategyPage).toBe('TzHaar Fight Cave/Strategies');
  });

  it('Bryophyta, Obor and the two Gauntlets have no strategy page', () => {
    const without = bossKeys.rows.filter((row) => row.strategyPage === null);

    expect(without.map((row) => row.hiscores)).toEqual(['Bryophyta', 'Obor', 'The Gauntlet', 'The Corrupted Gauntlet']);
    for (const row of without) expect(row.morePages).toEqual([]);
    // Both Gauntlets are one wiki page; each has its own boss, ladder row and achievements.
    expect(rowOf('The Gauntlet')).toMatchObject({
      wikiPage: 'The Gauntlet',
      monsters: [{ page: 'Crystalline Hunllef', subs: null }],
      bossPageNames: ['Crystalline Hunllef'],
      caMonsters: ['Crystalline Hunllef'],
    });
    expect(rowOf('The Corrupted Gauntlet')).toMatchObject({
      wikiPage: 'The Gauntlet',
      monsters: [{ page: 'Corrupted Hunllef', subs: null }],
      bossPageNames: ['Corrupted Hunllef'],
      caMonsters: ['Corrupted Hunllef'],
    });
  });

  it('every other strategy page is the one the plan names', () => {
    const NOT_BY_NAME = {
      'Crazy Archaeologist': 'Crazy archaeologist/Strategies',
      'Deranged Archaeologist': 'Deranged archaeologist/Strategies',
      "Kree'Arra": "Kree'arra/Strategies",
      'Shellbane Gryphon': 'Shellbane gryphon/Strategies',
      'Thermonuclear Smoke Devil': 'Thermonuclear smoke devil/Strategies',
      Mimic: 'The Mimic/Strategies',
      Nightmare: 'The Nightmare/Strategies',
      'The Royal Titans': 'Royal Titans/Strategies',
      'Barrows Chests': 'Barrows/Strategies',
      'Dagannoth Prime': 'Dagannoth Kings/Strategies',
      'Dagannoth Rex': 'Dagannoth Kings/Strategies',
      'Dagannoth Supreme': 'Dagannoth Kings/Strategies',
      'Lunar Chests': 'Moons of Peril/Strategies',
      'Sol Heredit': 'Fortis Colosseum/Strategies',
      'TzKal-Zuk': 'Inferno/Strategies',
      'TzTok-Jad': 'TzHaar Fight Cave/Strategies',
      'Chambers of Xeric: Challenge Mode': 'Chambers of Xeric/Challenge Mode/Strategies',
      'Theatre of Blood: Hard Mode': 'Theatre of Blood/Hard Mode',
      'Tombs of Amascut: Expert Mode': 'Tombs of Amascut/Strategies',
      Bryophyta: null,
      Obor: null,
      'The Gauntlet': null,
      'The Corrupted Gauntlet': null,
    };
    const byName = bossKeys.rows.filter((row) => !Object.hasOwn(NOT_BY_NAME, row.hiscores));

    // 71 rows: 48 pages titled like the hiscores name, 19 titled otherwise, 4 bosses without one.
    expect(byName).toHaveLength(48);
    for (const row of byName) expect(row.strategyPage, row.hiscores).toBe(`${row.hiscores}/Strategies`);
    for (const [hiscores, page] of Object.entries(NOT_BY_NAME)) expect(rowOf(hiscores).strategyPage, hiscores).toBe(page);

    const more = bossKeys.rows.filter((row) => row.morePages.length > 0);
    expect(more.map((row) => [row.hiscores, row.morePages])).toEqual([
      ['Chambers of Xeric: Challenge Mode', ['Chambers of Xeric/Challenge Mode']],
    ]);
    // The two modes of the Tombs of Amascut share their page.
    expect(rowOf('Tombs of Amascut').strategyPage).toBe(rowOf('Tombs of Amascut: Expert Mode').strategyPage);
  });

  it('all 36 boss-task names of §11.2 are assigned', () => {
    expect(new Set(BOSS_TASKS).size).toBe(36);
    for (const task of BOSS_TASKS) {
      expect(bossKeys.rows.some((row) => row.slayerTaskName === task), task).toBe(true);
    }

    // 36 names on 41 rows: the three Dagannoth Kings share theirs, and Spindel, Artio and
    // Calvar'ion carry those of Venenatis, Callisto and Vet'ion.
    const assigned = bossKeys.rows.filter((row) => row.slayerTaskName !== null);
    expect(assigned).toHaveLength(41);
    for (const row of assigned) expect(BOSS_TASKS, row.hiscores).toContain(row.slayerTaskName);

    expect(Object.fromEntries(
      ['Kraken', 'TzTok-Jad', 'TzKal-Zuk', 'Barrows Chests', 'Crazy Archaeologist', 'Deranged Archaeologist', 'Thermonuclear Smoke Devil',
        'Shellbane Gryphon', 'Abyssal Sire', 'The Leviathan', "Kree'Arra"].map((hiscores) => [hiscores, rowOf(hiscores).slayerTaskName]),
    )).toEqual({
      Kraken: 'The Cave Kraken Boss',
      'TzTok-Jad': 'TzTok-Jad',
      'TzKal-Zuk': 'TzKal-Zuk',
      'Barrows Chests': 'Barrows Brothers',
      'Crazy Archaeologist': 'Crazy Archaeologists',
      'Deranged Archaeologist': 'Deranged Archaeologist',
      'Thermonuclear Smoke Devil': 'The Thermonuclear Smoke Devil',
      'Shellbane Gryphon': 'The Shellbane Gryphon',
      'Abyssal Sire': 'The Abyssal Sire',
      'The Leviathan': 'The Leviathan',
      "Kree'Arra": "Kree'arra",
    });
    // The other names are the boss's own, with or without "The ".
    for (const row of assigned) {
      if (['Kraken', 'Barrows Chests', 'Crazy Archaeologist', 'Dagannoth Prime', 'Dagannoth Rex', 'Dagannoth Supreme', 'Spindel', 'Artio', "Calvar'ion"].includes(row.hiscores)) continue;
      expect(row.slayerTaskName.replace(/^The /, '').toLowerCase(), row.hiscores).toBe(row.hiscores.replace(/^The /, '').toLowerCase());
    }
    // A boss the task list does not name has none.
    for (const hiscores of ['Nex', 'Corporeal Beast', 'Chambers of Xeric']) {
      expect(rowOf(hiscores).slayerTaskName, hiscores).toBeNull();
    }
  });

  it('boss-keys: Spindel carries the boss task of Venenatis, and each of the 36 names stands on a row', () => {
    // Its own strategy page lists the Slayer helmet "If on a Venenatis or spider Slayer task".
    expect(rowOf('Spindel')).toMatchObject({ slayerTaskName: 'Venenatis', strategyPage: 'Spindel/Strategies' });
    expect(rowOf('Venenatis').slayerTaskName).toBe('Venenatis');
    // The pages saved for Q1 say it of the two other weaker forms: "Killing Artio counts as a
    // Callisto alternative for a slayer Boss task", and the same of Calvar'ion and Vet'ion.
    expect(rowOf('Artio')).toMatchObject({ slayerTaskName: 'Callisto', source: 'https://oldschool.runescape.wiki/w/Artio' });
    expect(rowOf("Calvar'ion")).toMatchObject({ slayerTaskName: "Vet'ion", source: "https://oldschool.runescape.wiki/w/Calvar'ion" });

    // A name may stand on several rows: only these four do.
    const rowsOf = (task) => bossKeys.rows.filter((row) => row.slayerTaskName === task).map((row) => row.hiscores);
    const shared = BOSS_TASKS.filter((task) => rowsOf(task).length > 1);
    expect(Object.fromEntries(shared.map((task) => [task, rowsOf(task)]))).toEqual({
      Callisto: ['Artio', 'Callisto'],
      'Dagannoth Kings': ['Dagannoth Prime', 'Dagannoth Rex', 'Dagannoth Supreme'],
      Venenatis: ['Spindel', 'Venenatis'],
      "Vet'ion": ["Calvar'ion", "Vet'ion"],
    });
    for (const task of BOSS_TASKS) expect(rowsOf(task).length, task).toBeGreaterThanOrEqual(1);

    // The validator takes the table as it is, and still misses a name that is on no row.
    expect(check(bossKeys)).toEqual([]);
    expect(check(withRow('Spindel', { slayerTaskName: null }))).toEqual([]);
    expect(check({ ...bossKeys, rows: bossKeys.rows.map((row) => (row.slayerTaskName === 'Venenatis' ? { ...row, slayerTaskName: null } : row)) })).toEqual([
      'rows: the boss task "Venenatis" is on no row',
    ]);
    expect(check(withRow('Spindel', { slayerTaskName: 'Spiders' }))).toEqual(['row "spindel": "Spiders" is no boss task of the Slayer skill']);
  });

  it('the Vorkath row', () => {
    expect(rowOf('Vorkath')).toEqual({
      key: 'vorkath',
      name: 'Vorkath',
      hiscores: 'Vorkath',
      rlKey: 'vorkath',
      rlKeyVerified: true,
      wikiPage: 'Vorkath',
      strategyPage: 'Vorkath/Strategies',
      morePages: [],
      monsters: [{ page: 'Vorkath', subs: null }],
      bossPageNames: ['Vorkath'],
      ladder: 'Vorkath',
      slayerTaskName: 'Vorkath',
      caMonsters: ['Vorkath'],
      moneyMaking: [
        `${GUIDE}Killing Vorkath (Toxic blowpipe)`,
        `${GUIDE}Killing Vorkath (Dragon hunter crossbow)`,
        `${GUIDE}Killing Vorkath (Dragon hunter lance)`,
      ],
      skilling: false,
      hardOverride: null,
      portrait: null,
      wilderness: null,
      source: `${WIKI}Vorkath`,
    });
    expect(Object.keys(rowOf('Vorkath'))).toEqual(Object.keys(rowOf('Zulrah')));
  });

  it('a portrait where the page "Boss" shows no picture of the boss, or not its own, and one that stands still', () => {
    const portraits = Object.fromEntries(bossKeys.rows.filter((row) => row.portrait !== null).map((row) => [row.key, row.portrait]));
    expect(portraits).toEqual({
      callisto: 'Callisto.png',
      // A raid has no row of its own on the page, which lists it by its rooms: the table gives it a
      // representative encounter model instead, the same model for each of the raid's modes.
      'chambers-of-xeric': 'Great Olm.png',
      'chambers-of-xeric-challenge-mode': 'Great Olm.png',
      kraken: 'Kraken.png',
      // The one picture of another boss: Phosani's Nightmare is The Nightmare's model in the game.
      'phosanis-nightmare': 'The Nightmare.png',
      'theatre-of-blood': 'Verzik Vitur.png',
      'theatre-of-blood-hard-mode': 'Verzik Vitur.png',
      'tombs-of-amascut': "Tumeken's Warden.png",
      'tombs-of-amascut-expert-mode': "Tumeken's Warden.png",
      venenatis: 'Venenatis.png',
      vetion: "Vet'ion.png",
      wintertodt: 'Wintertodt icon (mobile).png',
    });
    const pageRows = bossRows();
    const shownFirst = (name) => pageRows.find((row) => row.names[0] === name)?.image ?? null;
    // The second boss of a row of the page has no picture of its own there: the row shows the first.
    for (const [first, second] of [['Artio', 'Callisto'], ["Calvar'ion", "Vet'ion"], ['Spindel', 'Venenatis'], ['The Nightmare', "Phosani's Nightmare"]]) {
      const row = pageRows.find((entry) => entry.names.includes(second));
      expect(row.names, second).toEqual([first, second]);
      expect(shownFirst(second), second).toBeNull();
    }
    // A raid has no row of its own on the page, which lists it by its rooms: the picture of the
    // boss of one room is not the raid's. The table gives it a representative encounter model as
    // its portrait instead, the same model for each of the raid's modes.
    for (const [raid, other, model] of [
      ['Chambers of Xeric', 'Chambers of Xeric: Challenge Mode', 'Great Olm.png'],
      ['Theatre of Blood', 'Theatre of Blood: Hard Mode', 'Verzik Vitur.png'],
      ['Tombs of Amascut', 'Tombs of Amascut: Expert Mode', "Tumeken's Warden.png"],
    ]) {
      expect(pageRows.filter((row) => row.section === `List of bosses > Raids > ${raid}`).length, raid).toBeGreaterThan(4);
      for (const mode of [raid, other]) {
        expect(rowOf(mode).bossPageNames, mode).toEqual([]);
        expect(rowOf(mode).portrait, mode).toBe(model);
        expect(rowOf(mode).source, mode).not.toContain(`${WIKI}Boss`);
      }
    }
    // The page shows the Slayer monster Cave kraken for the Kraken, and a GIF that loops for Wintertodt.
    expect(shownFirst('Kraken')).toBe('Cave kraken.png');
    expect(shownFirst('Wintertodt')).toBe('Howling Snow Storm.gif');
    for (const portrait of Object.values(portraits)) expect(portrait).toMatch(/^[^:|[\]{}#<>/]+\.png$/);
  });

  it('the three skilling bosses are marked, and no other row', () => {
    for (const row of bossKeys.rows) expect(typeof row.skilling, row.key).toBe('boolean');
    expect(bossKeys.rows.filter((row) => row.skilling).map((row) => row.hiscores)).toEqual(['Tempoross', 'Wintertodt', 'Zalcano']);
    // They are the rows the page "Boss" lists under "Skilling bosses": their gear tables name
    // tools and outfits, not combat gear.
    const section = bossRows().filter((row) => row.section === 'List of bosses > Skilling bosses').flatMap((row) => row.names);
    expect(section).toEqual(['Tempoross', 'Wintertodt', 'Zalcano']);
    for (const row of bossKeys.rows) {
      expect(row.bossPageNames.some((name) => section.includes(name)), row.key).toBe(row.skilling);
    }
    // Hespori is a Farming boss that is fought: its tables list weapons and armour.
    expect(rowOf('Hespori').skilling).toBe(false);
    // Row 1 of their weapon lists: an axe, harpoons, a pickaxe.
    const firstWeapons = (page) => weaponLists().filter((list) => list.page_name === page).map((list) => list.weapon[0].match(/link=([^\]|]*)/)[1]);
    expect(firstWeapons('Wintertodt/Strategies')).toEqual(['Infernal axe']);
    expect(firstWeapons('Zalcano/Strategies')).toEqual(['Crystal pickaxe']);
    expect(firstWeapons('Tempoross/Strategies')).toEqual(['Crystal harpoon', 'Steam battlestaff', 'Infernal harpoon', 'Dragon harpoon', 'Crystal harpoon']);
  });

  it('boss keys: ten rows are fought in the Wilderness, one is reached through it, sixty are neither', () => {
    // The Wilderness spec's 3.1, with the levels the page Wilderness gives (its L2 to L4 and L6):
    // the six of the three pairs in their lairs, the four others where they stand, and the lever
    // to the lair of the King Black Dragon, which lies outside the Wilderness.
    const at = (zone, minLevel, maxLevel) => ({ zone, minLevel, maxLevel, source: `${WIKI}Wilderness#Bosses` });
    const zoned = Object.fromEntries(bossKeys.rows.filter((row) => row.wilderness !== null).map((row) => [row.key, row.wilderness]));
    expect(zoned).toEqual({
      artio: at('in', 21, 29),
      callisto: at('in', 35, 40),
      calvarion: at('in', 21, 29),
      // "and deeper": the page gives no upper level.
      'chaos-elemental': at('in', 50, null),
      'chaos-fanatic': at('in', 42, 42),
      'crazy-archaeologist': at('in', 23, 23),
      'king-black-dragon': at('approach', 42, 42),
      scorpia: at('in', 53, 55),
      spindel: at('in', 21, 29),
      venenatis: at('in', 35, 40),
      vetion: at('in', 35, 40),
    });
    // Every other row says so: the column is on all 71.
    for (const row of bossKeys.rows) expect(Object.hasOwn(row, 'wilderness'), row.key).toBe(true);
    expect(bossKeys.rows.filter((row) => row.wilderness === null)).toHaveLength(60);
    // The cave of the Corporeal Beast lies outside the Wilderness, though its entrance is in it.
    expect(rowOf('Corporeal Beast').wilderness).toBeNull();
    // Of the page Boss's section "Wilderness bosses", only Revenant maledictus has no row.
    const section = bossRows().filter((row) => row.section.endsWith('Wilderness bosses')).flatMap((row) => row.names);
    const named = bossKeys.rows.filter((row) => row.bossPageNames.some((name) => section.includes(name))).map((row) => row.key);
    expect(named.sort()).toEqual(Object.keys(zoned).sort());
    expect(section.filter((name) => !bossKeys.rows.some((row) => row.bossPageNames.includes(name)))).toEqual(['Revenant maledictus']);
    expect(bossKeys.generatedAt).toBe('2026-10-15');
  });

  it('every row has a source on oldschool.runescape.wiki', () => {
    for (const row of bossKeys.rows) {
      const urls = Array.isArray(row.source) ? row.source : [row.source];
      expect(urls.length, row.key).toBeGreaterThan(0);
      for (const url of urls) {
        expect(url, row.key).toMatch(/^https:\/\/oldschool\.runescape\.wiki\/w\/[^\s?]+$/);
        expect(new URL(url).hostname).toBe('oldschool.runescape.wiki');
      }
      // The first source is the boss's own page.
      expect(urls[0], row.key).toBe(`${WIKI}${row.wikiPage.replaceAll(' ', '_')}`);
    }
    expect(bossKeys.generatedAt).toMatch(/^\d{4}-\d\d-\d\d$/);
    // A row with a decision in it also names the pages the decision was read from: Spindel's
    // boss-task name stands on its strategy page.
    expect(bossKeys.rows.filter((row) => Array.isArray(row.source)).map((row) => row.key)).toEqual([
      'brutus', 'giant-mole', 'spindel', 'tombs-of-amascut-expert-mode',
    ]);
    expect(rowOf('Spindel').source).toEqual([`${WIKI}Spindel`, `${WIKI}Spindel/Strategies`]);
  });

  it('a name is the hiscores name, and the wiki page the boss\'s own', () => {
    for (const row of bossKeys.rows) {
      if (row.hiscores !== "Kree'Arra") expect(row.name, row.key).toBe(row.hiscores);
    }
    // The hiscores write this one name unlike the game, the wiki and the Slayer task.
    expect(rowOf("Kree'Arra").name).toBe("Kree'arra");

    const other = bossKeys.rows.filter((row) => row.wikiPage !== row.hiscores).map((row) => [row.hiscores, row.wikiPage]);
    expect(Object.fromEntries(other)).toEqual({
      'Barrows Chests': 'Barrows',
      'Chambers of Xeric: Challenge Mode': 'Chambers of Xeric/Challenge Mode',
      'Crazy Archaeologist': 'Crazy archaeologist',
      'Deranged Archaeologist': 'Deranged archaeologist',
      "Kree'Arra": "Kree'arra",
      'Lunar Chests': 'Moons of Peril',
      Mimic: 'The Mimic',
      Nightmare: 'The Nightmare',
      'Shellbane Gryphon': 'Shellbane gryphon',
      'The Corrupted Gauntlet': 'The Gauntlet',
      'The Royal Titans': 'Royal Titans',
      'Theatre of Blood: Hard Mode': 'Theatre of Blood/Hard Mode',
      'Thermonuclear Smoke Devil': 'Thermonuclear smoke devil',
      'Tombs of Amascut: Expert Mode': 'Tombs of Amascut',
    });
  });

  it('the monsters are the boss\'s own rows', () => {
    const pagesOf = (hiscores) => rowOf(hiscores).monsters.map((monster) => monster.page);

    expect(pagesOf('Grotesque Guardians')).toEqual(['Dusk', 'Dawn']);
    expect(pagesOf('Barrows Chests')).toEqual([
      'Ahrim the Blighted', 'Dharok the Wretched', 'Guthan the Infested', 'Karil the Tainted', 'Torag the Corrupted', 'Verac the Defiled',
    ]);
    expect(rowOf('Barrows Chests').bossPageNames).toEqual(pagesOf('Barrows Chests'));
    expect(pagesOf('Lunar Chests')).toEqual(['Blood Moon', 'Blue Moon', 'Eclipse Moon']);
    expect(rowOf('Lunar Chests').bossPageNames).toEqual(pagesOf('Lunar Chests'));
    expect(pagesOf('The Royal Titans')).toEqual(['Branda the Fire Queen', 'Eldric the Ice King']);
    expect(pagesOf('Nightmare')).toEqual(['The Nightmare']);
    expect(pagesOf("Kree'Arra")).toEqual(["Kree'arra"]);

    // A raid is no monster, and two skilling bosses have no monster row.
    expect(bossKeys.rows.filter((row) => row.monsters.length === 0).map((row) => row.hiscores)).toEqual([
      'Chambers of Xeric', 'Chambers of Xeric: Challenge Mode', 'Tempoross', 'Theatre of Blood', 'Theatre of Blood: Hard Mode',
      'Tombs of Amascut', 'Tombs of Amascut: Expert Mode', 'Wintertodt',
    ]);

    // Two pages hold another monster beside the boss: the Kraken's whirlpool, the Hueycoatl's body and tail.
    const versions = bossKeys.rows.flatMap((row) => row.monsters.filter((monster) => monster.subs !== null));
    expect(versions).toEqual([
      { page: 'Kraken', subs: ['Kraken#Kraken'] },
      { page: 'The Hueycoatl', subs: ['The Hueycoatl#Normal', 'The Hueycoatl#Shielded', 'The Hueycoatl#Defeated'] },
    ]);
    // In the monster slice the Kraken's page has both rows, so the choice is a real one.
    expect(monsterRows().filter((row) => row.page === 'Kraken').map((row) => [row.sub, row.name])).toEqual([
      ['Kraken#Kraken', 'Kraken'],
      ['Kraken#Whirlpool', 'Whirlpool'],
    ]);
  });

  it('a boss is named on the ladder by its link, and by the label where two rows share one', () => {
    for (const row of bossKeys.rows) expect(ladderRowOf(row.hiscores), row.hiscores).toBeDefined();

    const other = bossKeys.rows.filter((row) => row.ladder !== row.wikiPage).map((row) => [row.hiscores, row.ladder]);
    expect(Object.fromEntries(other)).toEqual({
      Artio: 'Callisto',
      "Calvar'ion": "Vet'ion",
      Spindel: 'Venenatis',
      'Dagannoth Prime': 'Dagannoth Kings',
      'Dagannoth Rex': 'Dagannoth Kings',
      'Dagannoth Supreme': 'Dagannoth Kings',
      'Shellbane Gryphon': 'Shellbane Gryphon',
      'The Corrupted Gauntlet': 'The Corrupted Gauntlet',
      'Tombs of Amascut: Expert Mode': 'Tombs of Amascut (500+ Raid level)',
    });

    const tierOf = (hiscores) => [ladderRowOf(hiscores).tier, ladderRowOf(hiscores).label];
    expect(tierOf('The Gauntlet')).toEqual(['Hard', 'The Gauntlet']);
    expect(tierOf('The Corrupted Gauntlet')).toEqual(['Elite', 'The Corrupted Gauntlet']);
    expect(tierOf('Tombs of Amascut')).toEqual(['Master', 'Tombs of Amascut (300+ Raid level)']);
    expect(tierOf('Tombs of Amascut: Expert Mode')).toEqual(['Grandmaster', 'Tombs of Amascut (500+ Raid level)']);
    expect(tierOf('Chambers of Xeric: Challenge Mode')).toEqual(['Grandmaster', 'Challenge Mode Chambers of Xeric']);
    expect(tierOf('Theatre of Blood: Hard Mode')).toEqual(['Grandmaster', 'Hard Mode Theatre of Blood']);
    expect(tierOf('Lunar Chests')).toEqual(['Medium', 'Moons of Peril']);
    expect(tierOf('Barrows Chests')).toEqual(['Easy', 'Barrows']);
    expect(tierOf('Artio')).toEqual(['Hard', 'Callisto and Artio']);
    // Its own row, not the one of its contracts; and the solo row, not the one for teams.
    expect(tierOf('Yama')).toEqual(['Elite', 'Yama']);
    expect(tierOf("Kree'Arra")).toEqual(['Elite', "Kree'arra (Solo)"]);
    expect(tierOf('Bryophyta')).toEqual(['Easy', 'Obor & Bryophyta']);
  });

  it('the Combat Achievement monsters are the bucket\'s own spellings', () => {
    const other = bossKeys.rows
      .filter((row) => row.caMonsters.length !== 1 || row.caMonsters[0] !== row.hiscores)
      .map((row) => [row.hiscores, row.caMonsters]);
    expect(Object.fromEntries(other)).toEqual({
      Artio: [],
      "Calvar'ion": [],
      Spindel: [],
      'Barrows Chests': ['Barrows'],
      "Kree'Arra": ["Kree'arra"],
      'Lunar Chests': ['Moons of Peril'],
      Mimic: ['The Mimic'],
      Nightmare: ['The Nightmare'],
      'Shellbane Gryphon': ['Shellbane gryphon'],
      'Sol Heredit': ['Fortis Colosseum'],
      'The Gauntlet': ['Crystalline Hunllef'],
      'The Corrupted Gauntlet': ['Corrupted Hunllef'],
      'The Leviathan': ['Leviathan'],
      'The Royal Titans': ['Royal Titans'],
      'The Whisperer': ['Whisperer'],
    });

    // No monster of the bucket is on two rows, and the ones on no row are no hiscores boss.
    const named = bossKeys.rows.flatMap((row) => row.caMonsters);
    expect(new Set(named).size).toBe(named.length);
    const unnamed = [...new Set(rawCombatAchievements().map((task) => task.monster))].filter((monster) => !named.includes(monster));
    expect(unnamed.sort()).toEqual([
      'Aberrant Spectre', 'Basilisk Knight', 'Black Dragon', 'Bloodveld', 'Brutal Black Dragon', 'Demonic Gorilla', 'Fire Giant',
      'Fragment of Seren', 'Galvek', 'Gargoyle', 'Giants', 'Glough', 'Greater Demon', 'Hellhound', 'Kurask', 'Lizardman Shaman', 'None',
      'Skeletal Wyvern', 'Theatre of Blood: Entry Mode', 'Tombs of Amascut: Entry Mode', 'Tormented Demon', "TzHaar-Ket-Rak's Challenges",
      'Wyrm',
    ]);
    // Vorkath's tasks, as the catalogue will join them.
    expect(rawCombatAchievements().filter((task) => rowOf('Vorkath').caMonsters.includes(task.monster))).toHaveLength(11);
  });

  it('the money making guides are those of the boss and its mode', () => {
    const guides = (hiscores) => rowOf(hiscores).moneyMaking.map((page) => page.slice(GUIDE.length));

    for (const row of bossKeys.rows) {
      for (const page of row.moneyMaking) expect(page.startsWith(GUIDE), page).toBe(true);
    }
    expect(guides('Barrows Chests')).toEqual(['Barrows']);
    expect(guides('Lunar Chests')).toEqual(['Moons of Peril', 'Killing Blood Moon']);
    expect(guides('Chambers of Xeric')).toEqual(['Chambers of Xeric (Normal Mode)']);
    expect(guides('Chambers of Xeric: Challenge Mode')).toEqual(['Chambers of Xeric (Challenge Mode)']);
    // Every guide for the Tombs of Amascut is written for a raid level of 300 or more, which is Expert Mode.
    expect(guides('Tombs of Amascut')).toEqual([]);
    expect(guides('Tombs of Amascut: Expert Mode')).toEqual([
      'Tombs of Amascut (Expert)', 'Tombs of Amascut (solo 450 raid level)', 'Tombs of Amascut (solo 545 raid level)',
    ]);
    // Wave 1 of the Colosseum is no fight with Sol Heredit; a contract is not the plain fight with Yama.
    expect(guides('Sol Heredit')).toEqual(['Completing the Fortis Colosseum (Wave 12)']);
    expect(guides('Yama')).toEqual(['Killing Yama (solo)']);
    expect(guides('Nightmare')).toEqual(['Killing The Nightmare']);
    expect(guides('The Royal Titans')).toEqual(['Looting Branda the Fire Queen', 'Looting Eldric the Ice King']);
    expect(guides('The Gauntlet')).toEqual(['Completing The Gauntlet']);
    expect(guides('The Corrupted Gauntlet')).toEqual(['Completing The Corrupted Gauntlet']);

    expect(bossKeys.rows.filter((row) => row.moneyMaking.length === 0).map((row) => row.hiscores)).toEqual([
      'Brutus', 'Deranged Archaeologist', 'Hespori', 'Mimic', 'Obor', 'Shellbane Gryphon', 'Skotizo', 'Theatre of Blood: Hard Mode',
      'Tombs of Amascut', 'TzKal-Zuk', 'TzTok-Jad', 'Wintertodt',
    ]);
  });

  it('the RuneLite keys are lower case, and those the plugin does not name are marked', () => {
    const other = bossKeys.rows.filter((row) => row.rlKey !== row.hiscores.toLowerCase()).map((row) => [row.hiscores, row.rlKey]);
    expect(Object.fromEntries(other)).toEqual({
      // The plugin's settings take no colon.
      'Chambers of Xeric: Challenge Mode': 'chambers of xeric challenge mode',
      'Theatre of Blood: Hard Mode': 'theatre of blood hard mode',
      'Tombs of Amascut: Expert Mode': 'tombs of amascut expert mode',
      // The game's kill message names these otherwise than the hiscores do.
      'Lunar Chests': 'lunar chest',
      'The Gauntlet': 'gauntlet',
      'The Corrupted Gauntlet': 'corrupted gauntlet',
      'The Hueycoatl': 'hueycoatl',
      'The Leviathan': 'leviathan',
      'The Whisperer': 'whisperer',
    });
    for (const row of bossKeys.rows.filter((entry) => Object.fromEntries(other)[entry.hiscores])) expect(row.rlKeyVerified, row.key).toBe(true);

    expect(bossKeys.rows.filter((row) => !row.rlKeyVerified).map((row) => row.hiscores)).toEqual([
      'Araxxor', 'Artio', 'Brutus', 'Bryophyta', 'Callisto', 'Chaos Fanatic', 'Hespori', 'Kraken', 'Mad Angel', 'Maggot King', 'Mimic', 'Nex',
      'Obor', 'Sarachnis', 'Scorpia', 'Scurrius', 'Shellbane Gryphon', 'Skotizo', 'Spindel', 'The Royal Titans', 'Yama', 'Zalcano', 'Zulrah',
    ]);
    expect(rowOf('Barrows Chests')).toMatchObject({ rlKey: 'barrows chests', rlKeyVerified: true });
    expect(rowOf('The Royal Titans')).toMatchObject({ rlKey: 'the royal titans', rlKeyVerified: false });
  });

  it('three rows replace what the wiki pages give', () => {
    const replaced = bossKeys.rows.filter((row) => row.hardOverride !== null);

    expect(replaced.map((row) => row.hiscores)).toEqual(['Brutus', 'Giant Mole', 'Tombs of Amascut: Expert Mode']);
    // The page's line "Desert Treasure II (demonic)" is about Demonic Brutus, a boss of its own on the ladder.
    expect(rowOf('Brutus').hardOverride).toEqual([{ t: 'quest', quest: 'The Ides of Milk', state: 'completed' }]);
    expect(rowOf('Brutus').source).toEqual([`${WIKI}Brutus`, `${WIKI}Boss`, `${WIKI}Guide:Bossing_Ladder`]);
    // The page's "Light source" is no single item; the spade is.
    expect(rowOf('Giant Mole').hardOverride).toEqual([{ t: 'item', anyOf: [952], names: ['Spade'] }]);
    expect(rowOf('Giant Mole').source).toEqual([`${WIKI}Giant_Mole`, `${WIKI}Boss`]);

    // The raid has no row on the page Boss, and of its two ladder rows only the first names the
    // quest that opens the raid. Without the override Expert Mode would ask for nothing.
    const [plain, expert] = ['Tombs of Amascut', 'Tombs of Amascut: Expert Mode'].map(ladderRowOf);
    expect([plain.quests, expert.quests]).toEqual([['Beneath Cursed Sands'], []]);
    expect(rowOf('Tombs of Amascut').hardOverride).toBeNull();
    expect(rowOf('Tombs of Amascut: Expert Mode').hardOverride).toEqual([{ t: 'quest', quest: 'Beneath Cursed Sands', state: 'completed' }]);
    expect(rowOf('Tombs of Amascut: Expert Mode').source).toEqual([`${WIKI}Tombs_of_Amascut`, `${WIKI}Guide:Bossing_Ladder`]);
    expect(rowOf('Tombs of Amascut: Expert Mode').bossPageNames).toEqual([]);
  });

  it('validateBossKeys: reports a missing boss, a duplicate key, a key that is not the slug, an unknown strategy page, an unknown monster row and an unassigned boss-task name', () => {
    expect(check(withRow('Wintertodt', null))).toEqual(['rows: the hiscores activity "Wintertodt" has no row']);

    expect(check(withMore(rowOf('Wintertodt')))).toEqual([
      'rows: the hiscores activity "Wintertodt" has 2 rows',
      'row "wintertodt": the key is used twice',
      'row "wintertodt": the rlKey "wintertodt" is also that of another row',
    ]);

    expect(check(withRow("K'ril Tsutsaroth", { key: 'k-ril-tsutsaroth' }))).toEqual([
      'row "k-ril-tsutsaroth": the key of "K\'ril Tsutsaroth" is "kril-tsutsaroth"',
    ]);

    // The fixtures hold 152 of the 155 gear pages, so a page they lack is skipped unless they are said to be whole.
    const strategy = withRow('Vorkath', { strategyPage: 'Vorkath/Strategy' });
    expect(check(strategy)).toEqual([]);
    expect(checkWhole(strategy)).toEqual(['row "vorkath": "Vorkath/Strategy" is no page with a gear table']);

    // A monster page the slice holds is held whole.
    expect(check(withRow('Kraken', { monsters: [{ page: 'Kraken', subs: ['Kraken#Krakn'] }] }))).toEqual([
      'row "kraken": "Kraken#Krakn" is no monster row of the page "Kraken"',
    ]);
    const page = withRow('Kraken', { monsters: [{ page: 'Krakn', subs: null }] });
    expect(check(page)).toEqual([]);
    expect(check(page, { complete: true })).toContain('row "kraken": the page "Krakn" has no monster row');

    expect(check(withRow('Vorkath', { slayerTaskName: null }))).toEqual(['rows: the boss task "Vorkath" is on no row']);
  });

  it('validateBossKeys: reports a name the Boss page, the ladder, the Combat Achievements or the guides do not have', () => {
    expect(checkWhole(withRow('Nightmare', { bossPageNames: ['Nightmare'] }))).toEqual(['row "nightmare": "Nightmare" is no name on the page Boss']);
    expect(checkWhole(withRow('The Corrupted Gauntlet', { ladder: 'Corrupted Gauntlet' }))).toEqual([
      'row "the-corrupted-gauntlet": "Corrupted Gauntlet" is no row of the Bossing Ladder',
    ]);
    expect(checkWhole(withRow('The Leviathan', { caMonsters: ['The Leviathan'] }))).toEqual([
      'row "the-leviathan": "The Leviathan" is no monster of the Combat Achievements',
    ]);
    expect(checkWhole(withRow('Zulrah', { moneyMaking: ['Killing Zulrah'] }))).toEqual(['row "zulrah": "Killing Zulrah" is no money making guide']);
  });
});

// A cut of RuneLite's ChatCommandsPlugin.java, in the shape of the file: the renames of the kill
// message, longBossName() with some of its cases, and the method that follows it.
const PLUGIN = `
	private static final Map<String, String> KILLCOUNT_RENAMES = ImmutableMap.of(
		"Barrows chest", "Barrows Chests"
	);

	private static String longBossName(String boss)
	{
		String lowerBoss = boss.toLowerCase();
		if (lowerBoss.endsWith(" (echo)"))
		{
			String actualBoss = lowerBoss.substring(0, lowerBoss.length() - " (echo)".length());
			return longBossName(actualBoss) + " (Echo)";
		}

		switch (lowerBoss)
		{
			case "vork":
				return "Vorkath";

			case "arma":
			case "kree":
			case "kreearra":
				return "Kree'arra";

			// Chambers of Xeric Challenge Mode
			case "chambers of xeric: challenge mode":
			case "cox cm":
				return "Chambers of Xeric Challenge Mode";

			// The Gauntlet
			case "gaunt":
			case "the gauntlet":
				return "Gauntlet";

			case "lunar chests":
			case "moons of peril":
				return "Lunar Chest";

			default:
				return WordUtils.capitalize(boss);
		}
	}

	private static String longSkillName(String skill)
	{
		switch (skill.toUpperCase())
		{
			case "ATK":
				return "Attack";
			default:
				return skill;
		}
	}
`;

// An item index that knows every item the page Boss names but the two that are no single item.
const itemIndex = {
  idsOfName: (name) => (['Light source', 'Slash weapon'].includes(name) ? [] : name === 'Spade' ? [952] : [20000 + name.length]),
  idsOfPage: () => [],
};
// The wiki data as the script hands it to its functions, here from the fixtures. The fixtures
// hold the text of no gear page.
const wikiData = (more = {}) => ({
  hiscores: HISCORES,
  gearPages: lists().gearPages,
  gearPageTexts: null,
  monsterRows: monsterRows(),
  bossRows: bossRows(),
  ladderRows: ladderRows(),
  combatAchievements: rawCombatAchievements(),
  moneyMaking: rawMoneyMaking(),
  index: itemIndex,
  pluginSource: null,
  rlTaskNames: null,
  ...more,
});
// What the Wilderness checks of checkTable cannot see in the fixtures: the category of the
// eleven rows with a zone (no page text), and Krystilia's word on the 37 rows whose monster
// pages the slice does not hold (of the other 34, 26 have their pages there, the six Wilderness
// bosses of the fixtures among them, and 8 name none).
const FIXTURE_GAPS = "; not checked for want of data: the category Wilderness for 11 rows, Krystilia's monster rows for 37 rows";

// The ten rows the Wilderness spec's 3.1 puts in the Wilderness.
const IN_WILDERNESS = ['artio', 'callisto', 'calvarion', 'chaos-elemental', 'chaos-fanatic', 'crazy-archaeologist', 'scorpia', 'spindel', 'venenatis', 'vetion'];
// The data of the three Wilderness checks (W§3.2), written for the test: the strategy page of
// each of the eleven rows with a zone in the category Wilderness and that of the Corporeal Beast
// in none, and one monster row for each of the twelve, which Krystilia assigns for the ten in
// the Wilderness. The page Boss is the fixture's, whose section "Wilderness bosses" lists the eleven.
const wildernessData = (more = {}) => {
  const keys = [...IN_WILDERNESS, 'king-black-dragon', 'corporeal-beast'];
  const row = (key) => bossKeys.rows.find((candidate) => candidate.key === key);
  const text = (key) => (key === 'corporeal-beast' ? '==Strategy==\n[[Category:Strategies]]' : '==Strategy==\n[[Category:Strategies]]\n[[Category:Wilderness]]');
  const monster = (key) => {
    const { page } = row(key).monsters[0];
    const assignedBy = IN_WILDERNESS.includes(key) ? ['duradel', 'krystilia'] : key === 'king-black-dragon' ? ['duradel'] : [];
    return { page, sub: page, name: page, ids: [], combatLevel: null, slayerLevel: null, slayerXp: null, categories: [], assignedBy, attributes: null, isDefault: true };
  };
  return wikiData({
    gearPageTexts: new Map(keys.map((key) => [row(key).strategyPage, text(key)])),
    monsterRows: [...monsterRows(), ...keys.map(monster)],
    ...more,
  });
};

describe('build-boss-keys', () => {
  it('reads the table the app bundles', () => {
    expect(readBossKeys()).toEqual(bossKeys);
  });

  it('holds the 36 boss tasks of amendment 11.2', () => {
    expect([...BOSS_TASK_NAMES].sort()).toEqual([...BOSS_TASKS].sort());
    expect(Object.isFrozen(BOSS_TASK_NAMES)).toBe(true);
  });

  it('referenceLists gives the validator its lists from the parsed wiki data', () => {
    const made = referenceLists(wikiData());

    expect(Object.keys(made)).toEqual([
      'hiscoresNames', 'gearPages', 'monsterRows', 'bossPageNames', 'ladderNames', 'caMonsters', 'moneyMakingPages', 'slayerBossTaskNames',
    ]);
    expect(made.hiscoresNames).toEqual(ACTIVITIES);
    expect(made.gearPages).toEqual(lists().gearPages);
    expect(made.monsterRows).toBe(monsterRows());
    for (const name of ['bossPageNames', 'ladderNames', 'caMonsters', 'moneyMakingPages']) {
      expect(new Set(made[name]), name).toEqual(new Set(lists()[name]));
      expect(new Set(made[name]).size, name).toBe(made[name].length);
    }
    // A ladder row can be named by a link target or by its label.
    expect(made.ladderNames).toEqual(expect.arrayContaining(['The Gauntlet', 'The Corrupted Gauntlet', 'Callisto', 'Callisto and Artio']));
    expect(made.slayerBossTaskNames).toEqual([...BOSS_TASK_NAMES]);
    expect(validateBossKeys(bossKeys, { ...made, complete: false })).toEqual([]);
  });

  it('rlKeyOf reads the name the Chat Commands plugin keeps a kill count under', () => {
    // A name the plugin's method answers with stands for itself.
    expect(rlKeyOf(PLUGIN, 'Vorkath')).toEqual({ rlKey: 'vorkath', rlKeyVerified: true });
    expect(rlKeyOf(PLUGIN, "Kree'Arra")).toEqual({ rlKey: "kree'arra", rlKeyVerified: true });
    // A hiscores name the method is asked with gives its answer; a colon is not kept.
    expect(rlKeyOf(PLUGIN, 'The Gauntlet')).toEqual({ rlKey: 'gauntlet', rlKeyVerified: true });
    expect(rlKeyOf(PLUGIN, 'Lunar Chests')).toEqual({ rlKey: 'lunar chest', rlKeyVerified: true });
    expect(rlKeyOf(PLUGIN, 'Chambers of Xeric: Challenge Mode')).toEqual({ rlKey: 'chambers of xeric challenge mode', rlKeyVerified: true });
    // The name a kill message is renamed to, not the one it is renamed from.
    expect(rlKeyOf(PLUGIN, 'Barrows Chests')).toEqual({ rlKey: 'barrows chests', rlKeyVerified: true });
    expect(rlKeyOf(PLUGIN, 'Barrows chest')).toEqual({ rlKey: 'barrows chest', rlKeyVerified: false });
    // The file does not name these: the hiscores name, without a colon, not verified.
    expect(rlKeyOf(PLUGIN, 'Zulrah')).toEqual({ rlKey: 'zulrah', rlKeyVerified: false });
    expect(rlKeyOf(PLUGIN, 'The Royal Titans')).toEqual({ rlKey: 'the royal titans', rlKeyVerified: false });
    expect(rlKeyOf(PLUGIN, 'Theatre of Blood: Hard Mode')).toEqual({ rlKey: 'theatre of blood hard mode', rlKeyVerified: false });
    // What stands behind the method is not read.
    expect(rlKeyOf(PLUGIN, 'Attack')).toEqual({ rlKey: 'attack', rlKeyVerified: false });

    expect(() => rlKeyOf('class ChatCommandsPlugin {}', 'Vorkath')).toThrow('ChatCommandsPlugin.java: the method longBossName was not found');
  });

  it('rlKeyProblems names a row whose key is not the one the plugin gives', () => {
    const row = (hiscores, rlKey, rlKeyVerified) => ({ key: bossKey(hiscores), hiscores, rlKey, rlKeyVerified });

    expect(rlKeyProblems({ rows: [row('Vorkath', 'vorkath', true), row('The Gauntlet', 'gauntlet', true), row('Zulrah', 'zulrah', false)] }, PLUGIN)).toEqual([]);
    expect(rlKeyProblems({ rows: [row('The Gauntlet', 'the gauntlet', true), row('Zulrah', 'zulrah', true), row('Vorkath', 'vorkath', false)] }, PLUGIN)).toEqual([
      'row "the-gauntlet": ChatCommandsPlugin.java gives the rlKey "gauntlet", verified',
      'row "zulrah": ChatCommandsPlugin.java does not name this boss, so the rlKey is "zulrah", not verified',
      'row "vorkath": ChatCommandsPlugin.java gives the rlKey "vorkath", verified',
    ]);
  });

  it('proposeRow lists what the wiki data offers for a boss', () => {
    expect(proposeRow('Vorkath', wikiData({ pluginSource: PLUGIN }))).toEqual({
      key: 'vorkath',
      rlKey: 'vorkath',
      rlKeyVerified: true,
      strategyPages: ['Vorkath/Strategies'],
      monsters: [{ page: 'Vorkath', subs: ['Vorkath#Dragon Slayer II', 'Vorkath#Post-quest'] }],
      bossPageNames: ['Vorkath'],
      ladder: [{ name: 'Vorkath', label: 'Vorkath', tier: 'Elite' }],
      caMonsters: ['Vorkath'],
      moneyMaking: rowOf('Vorkath').moneyMaking,
    });

    // The wiki and the hiscores differ in case and in "The".
    const nightmare = proposeRow('Nightmare', wikiData());
    expect(nightmare.strategyPages).toEqual(['The Nightmare/Strategies']);
    expect(nightmare.bossPageNames).toEqual(['The Nightmare']);
    expect(nightmare.ladder).toEqual([{ name: 'The Nightmare', label: "The Nightmare & Phosani's Nightmare", tier: 'Master' }]);
    expect(nightmare.caMonsters).toEqual(['The Nightmare']);
    expect(proposeRow('The Leviathan', wikiData()).caMonsters).toEqual(['Leviathan']);
    expect(proposeRow("Kree'Arra", wikiData()).strategyPages).toEqual(["Kree'arra/Strategies"]);
    expect(proposeRow('Kraken', wikiData()).monsters).toEqual([{ page: 'Kraken', subs: ['Kraken#Kraken', 'Kraken#Whirlpool'] }]);
    // Two rows of the ladder link to The Gauntlet; a person chooses.
    expect(proposeRow('The Gauntlet', wikiData()).ladder).toEqual([
      { name: 'The Gauntlet', label: 'The Gauntlet', tier: 'Hard' },
      { name: 'The Gauntlet', label: 'The Corrupted Gauntlet', tier: 'Elite' },
    ]);

    // What is named otherwise on the wiki is not found by name, and without the plugin's source no key is verified.
    expect(proposeRow('Barrows Chests', wikiData())).toEqual({
      key: 'barrows-chests',
      rlKey: 'barrows chests',
      rlKeyVerified: false,
      strategyPages: [],
      monsters: [],
      bossPageNames: [],
      ladder: [],
      caMonsters: [],
      moneyMaking: [],
    });
  });

  it('pageHard gives the requirements of the page Boss with ids and the boss\'s own key', () => {
    const hard = (hiscores) => pageHard(rowOf(hiscores), bossRows(), itemIndex);
    const item = (name) => ({ t: 'item', anyOf: itemIndex.idsOfName(name), names: [name] });

    expect(hard('Vorkath')).toEqual([{ t: 'quest', quest: 'Dragon Slayer II', state: 'completed' }]);
    expect(hard('Obor')).toEqual([{ t: 'any', of: [{ t: 'kc', boss: 'obor', n: 1 }, item('Giant key')] }]);
    expect(hard("Kree'Arra")).toEqual([{ t: 'skill', skill: 'ranged', level: 70 }, item('Mith grapple')]);
    // An item name that is no item becomes a requirement the app cannot check.
    expect(hard('Giant Mole')).toEqual([{ t: 'manual', text: 'Light source' }, item('Spade')]);
    expect(hard('Sarachnis')).toEqual([{ t: 'any', of: [{ t: 'manual', text: 'Slash weapon' }, item('Knife'), item('Aranea boots')] }]);
    // The six brothers ask for the same quest: once.
    expect(hard('Barrows Chests')).toEqual([{ t: 'quest', quest: 'Priest in Peril', state: 'completed' }]);
    // A row of the page with two bosses counts for the one the table names.
    expect(hard('Nightmare')).toEqual(hard("Phosani's Nightmare"));
    expect(hard('Chambers of Xeric')).toEqual([]);
    expect(hard('Scurrius')).toEqual([]);

    // The ids of a page stand in where no item has the name.
    const byPage = { idsOfName: () => [], idsOfPage: (name) => (name === 'Spade' ? [952] : []) };
    expect(pageHard(rowOf('Giant Mole'), bossRows(), byPage)[1]).toEqual({ t: 'item', anyOf: [952], names: ['Spade'] });
    // Nothing of the parser's rows is changed.
    expect(bossRows().find((row) => row.names.includes('Obor')).hard[0].of[0].boss).toBe('$self');
  });

  it('checkTable prints what the page Boss asks of each row and counts the rows that need a decision', () => {
    const checked = checkTable(bossKeys, wikiData(), { complete: false });

    expect(checked.problems).toEqual([]);
    expect(checked.decisions).toBe(0);
    expect(checked.summary).toBe(`71 rows, 0 problems, 0 rows need a decision${FIXTURE_GAPS}`);
    expect(checked.lines).toHaveLength(71);
    expect(checked.lines).toEqual(expect.arrayContaining([
      'vorkath: Dragon Slayer II',
      'obor: 1 kill or Giant key',
      'general-graardor: Strength 70; Hammer or Dragon warhammer or Elder maul',
      'scurrius: nothing on the page Boss',
      'brutus: The Ides of Milk; Desert Treasure II (demonic)   [replaced by the hardOverride: The Ides of Milk]',
      'giant-mole: Light source; Spade   [replaced by the hardOverride: Spade]',
      // A requirement the app cannot check that is one way of several needs no decision.
      'dagannoth-rex: Another player or Pet rock and Rune thrownaxe or Agility 85',
      'sarachnis: Slash weapon or Knife or Aranea boots',
    ]));
    expect(checked.unverified).toHaveLength(23);
    expect(checked.unverified.slice(0, 3)).toEqual(['araxxor', 'artio', 'brutus']);

    expect(checked.lines).toContain('tombs-of-amascut-expert-mode: nothing on the page Boss   [replaced by the hardOverride: Beneath Cursed Sands]');

    // Without its override a row with a requirement the app cannot check needs a decision.
    const bare = checkTable(withRow('Brutus', { hardOverride: null }), wikiData(), { complete: false });
    expect(bare.lines).toContain('brutus: The Ides of Milk; Desert Treasure II (demonic)   <- needs a decision');
    expect([bare.decisions, bare.problems]).toEqual([1, []]);
    // Brutus and the Giant Mole; the page says nothing of the Tombs of Amascut, so nothing there is flagged.
    const none = { ...bossKeys, rows: bossKeys.rows.map((row) => ({ ...row, hardOverride: null })) };
    expect(checkTable(none, wikiData(), { complete: false }).summary).toBe(`71 rows, 0 problems, 2 rows need a decision${FIXTURE_GAPS}`);
  });

  it('checkTable adds what only the script can check', () => {
    const problemsOf = (table, more) => checkTable(table, wikiData(more), { complete: false }).problems;

    // The key RuneLite uses, against the plugin's source.
    expect(problemsOf(withRow('The Gauntlet', { rlKey: 'the gauntlet' }), { pluginSource: PLUGIN })).toContain(
      'row "the-gauntlet": ChatCommandsPlugin.java gives the rlKey "gauntlet", verified',
    );
    // The boss tasks, against RuneLite's task names.
    expect(problemsOf(bossKeys, { rlTaskNames: [...BOSS_TASK_NAMES] })).toEqual([]);
    expect(problemsOf(bossKeys, { rlTaskNames: BOSS_TASK_NAMES.filter((name) => name !== 'Zulrah') })).toEqual([
      '"Zulrah" is no task name of RuneLite\'s Slayer plugin',
    ]);
    // An item id typed into an override, against the item index.
    expect(problemsOf(withRow('Giant Mole', { hardOverride: [{ t: 'item', anyOf: [952, 953], names: ['Spade'] }] }))).toEqual([
      'row "giant-mole": hardOverride: 953 is no id of Spade',
    ]);
    // The boss's own page, which nothing else reads back.
    expect(problemsOf(withRow('Zulrah', { source: `${WIKI}Zulra` }))).toEqual(['row "zulrah": the first source is not the page "Zulrah"']);
    expect(checkTable(withRow('Zulrah', { wikiPage: 'Zulra', source: `${WIKI}Zulra` }), wikiData(), { complete: true }).problems).toContain(
      'row "zulrah": no monster, row of the page Boss, ladder row or gear page is named "Zulra"',
    );

    // A table the validator refuses is not read further.
    expect(checkTable(null, wikiData(), { complete: false })).toEqual({
      lines: [],
      problems: ['the table is not an object'],
      decisions: 0,
      unverified: [],
      summary: '0 rows, 1 problems, 0 rows need a decision',
    });
    expect(() => checkTable({ generatedAt: '2026-10-13', rows: [null, { key: 'x' }] }, wikiData(), { complete: false })).not.toThrow();
  });

  // The three checks of the Wilderness spec's 3.2, as the lines of a problem.
  const LISTED_NO_ZONE = (key) => `row "${key}": wilderness: the page Boss lists it under "Wilderness bosses", and it has no zone`;
  const ZONE_NOT_LISTED = (key) => `row "${key}": wilderness: it has a zone, and the page Boss does not list it under "Wilderness bosses"`;
  const NO_CATEGORY = (key) => `row "${key}": wilderness: no page of the row is in the category Wilderness`;
  const IN_WITHOUT_KRYSTILIA = (key) => `row "${key}": wilderness: zone "in", and Krystilia assigns none of its monster rows`;
  const KRYSTILIA_NOT_IN = (key) => `row "${key}": wilderness: Krystilia assigns one of its monster rows, and its zone is not "in"`;
  const zoneOf = (key) => bossKeys.rows.find((row) => row.key === key).wilderness;
  const problemsWith = (hiscores, change, more = {}) => checkTable(withRow(hiscores, change), wildernessData(more), { complete: false }).problems;

  it('checkTable: the King Black Dragon typed as in is check 3', () => {
    // The shipped table passes all three on the data of the test.
    const checked = checkTable(bossKeys, wildernessData(), { complete: false });
    expect(checked.problems).toEqual([]);
    // Krystilia's word is still not known for the 31 other rows whose monster pages the slice lacks.
    expect(checked.summary).toBe("71 rows, 0 problems, 0 rows need a decision; not checked for want of data: Krystilia's monster rows for 31 rows");

    // The section lists it and its page is in the category; Krystilia assigns none of its rows.
    expect(problemsWith('King Black Dragon', { wilderness: { ...zoneOf('king-black-dragon'), zone: 'in' } })).toEqual([IN_WITHOUT_KRYSTILIA('king-black-dragon')]);
    // Without a zone it still stands in the section.
    expect(problemsWith('King Black Dragon', { wilderness: null })).toEqual([LISTED_NO_ZONE('king-black-dragon')]);
  });

  it('checkTable: the Corporeal Beast typed as in is checks 1 and 2', () => {
    const wilderness = { zone: 'in', minLevel: 19, maxLevel: 20, source: `${WIKI}Wilderness#Bosses` };
    // Krystilia assigns none of its rows either, so a zone "in" is also check 3; "approach" is checks 1 and 2 alone.
    expect(problemsWith('Corporeal Beast', { wilderness })).toEqual([
      ZONE_NOT_LISTED('corporeal-beast'), NO_CATEGORY('corporeal-beast'), IN_WITHOUT_KRYSTILIA('corporeal-beast'),
    ]);
    expect(problemsWith('Corporeal Beast', { wilderness: { ...wilderness, zone: 'approach' } })).toEqual([ZONE_NOT_LISTED('corporeal-beast'), NO_CATEGORY('corporeal-beast')]);
  });

  it('checkTable: each Wilderness check reads its own signal', () => {
    // Vet'ion without its zone: the section lists it, and Krystilia assigns its rows.
    expect(problemsWith("Vet'ion", { wilderness: null })).toEqual([LISTED_NO_ZONE('vetion'), KRYSTILIA_NOT_IN('vetion')]);
    expect(problemsWith("Vet'ion", { wilderness: { ...zoneOf('vetion'), zone: 'approach' } })).toEqual([KRYSTILIA_NOT_IN('vetion')]);
    // Its page taken out of the category; a sort key in the link is the same category.
    const texts = (text) => new Map([...wildernessData().gearPageTexts, ["Vet'ion/Strategies", text]]);
    expect(problemsWith("Vet'ion", {}, { gearPageTexts: texts('[[Category:Strategies]]') })).toEqual([NO_CATEGORY('vetion')]);
    expect(problemsWith("Vet'ion", {}, { gearPageTexts: texts('[[Category:Wilderness bosses]]') })).toEqual([NO_CATEGORY('vetion')]);
    expect(problemsWith("Vet'ion", {}, { gearPageTexts: texts("[[ category : Wilderness | Vet'ion ]]") })).toEqual([]);
    // A further page of the row in the category is enough: "a page of the row".
    expect(problemsWith("Vet'ion", { morePages: ['Callisto/Strategies'] }, { gearPageTexts: texts('[[Category:Strategies]]') })).toEqual([]);
    // Krystilia's rows on a boss of no zone.
    const assigned = [...wildernessData().monsterRows.filter((row) => row.page !== 'Corporeal Beast'),
      { page: 'Corporeal Beast', sub: 'Corporeal Beast', name: 'Corporeal Beast', categories: [], assignedBy: ['krystilia'] }];
    expect(problemsWith('Corporeal Beast', {}, { monsterRows: assigned })).toEqual([KRYSTILIA_NOT_IN('corporeal-beast')]);
  });

  it('checkTable: a Wilderness check that lacks its data is skipped and says so', () => {
    // No page texts and the fixture's monster rows.
    const bare = checkTable(bossKeys, wikiData(), { complete: false });
    expect(bare.problems).toEqual([]);
    expect(bare.summary).toBe(`71 rows, 0 problems, 0 rows need a decision${FIXTURE_GAPS}`);
    // What lacks its data finds nothing wrong: a zone on the Kraken, whose monster rows the slice holds, is still check 1.
    const kraken = checkTable(withRow('Kraken', { wilderness: zoneOf('vetion') }), wikiData(), { complete: false });
    expect(kraken.problems).toEqual([ZONE_NOT_LISTED('kraken'), IN_WITHOUT_KRYSTILIA('kraken')]);
    expect(kraken.summary).toBe("71 rows, 2 problems, 0 rows need a decision; not checked for want of data: the category Wilderness for 12 rows, Krystilia's monster rows for 37 rows");
    // Without monster rows, check 3 is run only for the eight rows that name no monster page.
    expect(checkTable(bossKeys, wildernessData({ monsterRows: [] }), { complete: false }).summary).toBe(
      "71 rows, 0 problems, 0 rows need a decision; not checked for want of data: Krystilia's monster rows for 63 rows",
    );
    // A page of the row without its text: the row is not checked against the category.
    const halfTexts = new Map([...wildernessData().gearPageTexts].filter(([title]) => title !== "Vet'ion/Strategies"));
    const half = checkTable(bossKeys, wildernessData({ gearPageTexts: halfTexts }), { complete: false });
    expect(half.problems).toEqual([]);
    expect(half.summary).toBe("71 rows, 0 problems, 0 rows need a decision; not checked for want of data: the category Wilderness for 1 row, Krystilia's monster rows for 31 rows");
  });
});

// A small table of its own: three bosses, each row sound against LISTS.
const NAMES = ['Collections Logged', 'Abyssal Sire', 'Kraken', "K'ril Tsutsaroth"];
const LISTS = {
  hiscoresNames: NAMES,
  gearPages: ['Abyssal Sire/Strategies', 'Kraken/Strategies', "K'ril Tsutsaroth/Strategies", 'Slayer task/Abyssal demons'],
  monsterRows: [
    { page: 'Abyssal Sire', sub: 'Abyssal Sire#Phase 1' },
    { page: 'Abyssal Sire', sub: 'Abyssal Sire#Phase 2' },
    { page: 'Kraken', sub: 'Kraken#Kraken' },
    { page: 'Kraken', sub: 'Kraken#Whirlpool' },
    { page: "K'ril Tsutsaroth", sub: "K'ril Tsutsaroth" },
  ],
  bossPageNames: ['Abyssal Sire', 'Kraken', "K'ril Tsutsaroth"],
  ladderNames: ['Abyssal Sire', 'Kraken', "K'ril Tsutsaroth", "K'ril Tsutsaroth (Solo)"],
  caMonsters: ['Abyssal Sire', 'Kraken', "K'ril Tsutsaroth"],
  moneyMakingPages: [`${GUIDE}Killing the Abyssal Sire`, `${GUIDE}Killing the Kraken`],
  slayerBossTaskNames: ['The Abyssal Sire', 'The Cave Kraken Boss', "K'ril Tsutsaroth"],
};
const smallRow = (hiscores, change = {}) => ({
  key: bossKey(hiscores),
  name: hiscores,
  hiscores,
  rlKey: hiscores.toLowerCase(),
  rlKeyVerified: true,
  wikiPage: hiscores,
  strategyPage: `${hiscores}/Strategies`,
  morePages: [],
  monsters: [{ page: hiscores, subs: null }],
  bossPageNames: [hiscores],
  ladder: hiscores,
  slayerTaskName: { 'Abyssal Sire': 'The Abyssal Sire', Kraken: 'The Cave Kraken Boss' }[hiscores] ?? hiscores,
  caMonsters: [hiscores],
  moneyMaking: [],
  skilling: false,
  hardOverride: null,
  portrait: null,
  wilderness: null,
  source: `${WIKI}${hiscores.replaceAll(' ', '_')}`,
  ...change,
});
const small = (...changes) => ({
  generatedAt: '2026-10-13',
  rows: NAMES.slice(1).map((hiscores, at) => smallRow(hiscores, changes[at] ?? {})),
});
// The problems of the small table when its Kraken row is changed.
const kraken = (change, more = {}) => validateBossKeys(small({}, change), { ...LISTS, complete: true, ...more });

describe('validateBossKeys', () => {
  it('finds nothing in a sound table', () => {
    expect(validateBossKeys(small(), { ...LISTS, complete: true })).toEqual([]);
    expect(validateBossKeys(small(), { ...LISTS, complete: false })).toEqual([]);
  });

  it('reports a table or a row that is no object instead of throwing', () => {
    for (const table of [null, undefined, [], 'table', 7]) {
      expect(validateBossKeys(table, LISTS)).toEqual(['the table is not an object']);
    }
    expect(validateBossKeys({ generatedAt: '13 October', rows: {} }, LISTS)).toEqual([
      'generatedAt is not a date (YYYY-MM-DD)',
      'rows must be a list',
    ]);
    expect(validateBossKeys({ ...small(), rows: [...small().rows, null, 'Zulrah'] }, { ...LISTS, complete: true })).toEqual([
      'row at position 4: is not an object',
      'row at position 5: is not an object',
    ]);
    // Nothing at all to check against: every row is then for an activity that is not known.
    expect(() => validateBossKeys(small())).not.toThrow();
    expect(validateBossKeys(small(), {})[0]).toBe('rows: the hiscores names hold no "Abyssal Sire", so the boss activities are not known');
  });

  it('takes the activities from "Abyssal Sire" on as the bosses', () => {
    // "Collections Logged" stands before it in the list and needs no row.
    expect(validateBossKeys(small(), { ...LISTS, complete: true })).toEqual([]);

    const without = { ...small(), rows: small().rows.slice(0, 2) };
    expect(validateBossKeys(without, { ...LISTS, complete: true })).toEqual([
      'rows: the hiscores activity "K\'ril Tsutsaroth" has no row',
      'rows: the boss task "K\'ril Tsutsaroth" is on no row',
    ]);

    const twice = { ...small(), rows: [...small().rows, smallRow('Kraken')] };
    expect(validateBossKeys(twice, { ...LISTS, complete: true })).toEqual([
      'rows: the hiscores activity "Kraken" has 2 rows',
      'row "kraken": the key is used twice',
      'row "kraken": the rlKey "kraken" is also that of another row',
    ]);

    const other = smallRow('Collections Logged', { strategyPage: null, monsters: [], bossPageNames: [], ladder: null, slayerTaskName: null, caMonsters: [] });
    expect(validateBossKeys({ ...small(), rows: [...small().rows, other] }, { ...LISTS, complete: true })).toEqual([
      'row "collections-logged": "Collections Logged" is no boss activity of the hiscores',
    ]);
  });

  it('wants the key to be the slug of the hiscores name', () => {
    expect(bossKey("K'ril Tsutsaroth")).toBe('kril-tsutsaroth');
    expect(bossKey("Kree'Arra")).toBe('kreearra');
    expect(bossKey('Chambers of Xeric: Challenge Mode')).toBe('chambers-of-xeric-challenge-mode');
    expect(bossKey('TzKal-Zuk')).toBe('tzkal-zuk');
    expect(bossKey("Phosani's Nightmare")).toBe('phosanis-nightmare');
    expect(bossKey('  (The Mimic!)  ')).toBe('the-mimic');
    expect(bossKey(null)).toBe('');

    expect(kraken({ key: 'the-kraken' })).toEqual(['row "the-kraken": the key of "Kraken" is "kraken"']);
    expect(kraken({ key: 7 })).toEqual(['row at position 2: the key of "Kraken" is "kraken"']);
  });

  it('checks the shape of every field', () => {
    expect(kraken({ name: ' ' })).toEqual(['row "kraken": name must be text']);
    expect(kraken({ wikiPage: null })).toEqual(['row "kraken": wikiPage must be text']);
    expect(kraken({ hiscores: undefined })).toEqual([
      'rows: the hiscores activity "Kraken" has no row',
      'row "kraken": hiscores must be text',
    ]);
    expect(kraken({ strategyPage: '' })).toEqual(['row "kraken": strategyPage must be a page title or null']);
    expect(kraken({ morePages: null })).toEqual(['row "kraken": morePages must be a list of page titles']);
    expect(kraken({ monsters: [{ page: 'Kraken' }] })).toEqual([
      'row "kraken": monsters must be a list of { page, subs }, subs a list of monster rows or null',
    ]);
    expect(kraken({ monsters: [{ page: 'Kraken', subs: [] }] })).toHaveLength(1);
    expect(kraken({ monsters: 'Kraken' })).toHaveLength(1);
    expect(kraken({ bossPageNames: 'Kraken' })).toEqual(['row "kraken": bossPageNames must be a list of names']);
    expect(kraken({ ladder: 5 })).toEqual(['row "kraken": ladder must be a name or null']);
    expect(kraken({ slayerTaskName: undefined })).toEqual([
      'row "kraken": slayerTaskName must be a name or null',
      'rows: the boss task "The Cave Kraken Boss" is on no row',
    ]);
    expect(kraken({ caMonsters: [''] })).toEqual(['row "kraken": caMonsters must be a list of names']);
    expect(kraken({ moneyMaking: {} })).toEqual(['row "kraken": moneyMaking must be a list of page names']);
    expect(kraken({ rlKeyVerified: 'yes' })).toEqual(['row "kraken": rlKeyVerified must be true or false']);
    expect(kraken({ skilling: 'no' })).toEqual(['row "kraken": skilling must be true or false']);
    expect(kraken({ skilling: undefined })).toEqual(['row "kraken": skilling must be true or false']);
    expect(kraken({ skilling: true })).toEqual([]);
    expect(kraken({ source: 'https://example.com/w/Kraken' })).toEqual(['row "kraken": the source is not a page of oldschool.runescape.wiki']);
    expect(kraken({ source: [`${WIKI}Kraken`, `${WIKI}Boss`] })).toEqual([]);
    // A portrait is the file name of a still picture, as a link to it writes it without "File:".
    for (const portrait of ['Kraken.png', "Tumeken's Warden (level-489).png", 'Wintertodt icon (mobile).png', 'Kraken.JPG', 'Kraken.jpeg']) {
      expect(kraken({ portrait }), portrait).toEqual([]);
    }
    for (const portrait of ['Howling Snow Storm.gif', 'File:Kraken.png', 'Kraken', '', ' Kraken.png', 'Kraken.png|150px', '../Kraken.png', 'Kraken.webp', 7, undefined, ['Kraken.png']]) {
      expect(kraken({ portrait }), String(portrait)).toEqual(['row "kraken": portrait must be null or the file name of a still picture of the wiki (.png or .jpg), without "File:"']);
    }
    // A field the table does not have is a slip of the hand.
    expect(kraken({ slayerTaskname: 'The Cave Kraken Boss' })).toEqual(['row "kraken": "slayerTaskname" is no field of a row']);
  });

  it('boss keys: a value of wilderness of the wrong shape is a problem', () => {
    const PLACE = { zone: 'in', minLevel: 35, maxLevel: 40, source: `${WIKI}Wilderness#Bosses` };
    const SHAPE = 'row "kraken": wilderness must be null or { zone, minLevel, maxLevel, source }: the zone "in" or "approach", '
      + 'minLevel a whole number of at least 1, maxLevel null or a whole number not below minLevel, source a page of oldschool.runescape.wiki';

    for (const wilderness of [null, PLACE, { ...PLACE, zone: 'approach' }, { ...PLACE, minLevel: 42, maxLevel: 42 }, { ...PLACE, minLevel: 50, maxLevel: null }]) {
      expect(kraken({ wilderness }), JSON.stringify(wilderness)).toEqual([]);
    }
    const wrong = [
      { ...PLACE, zone: 'deep' },
      { ...PLACE, zone: undefined },
      { ...PLACE, maxLevel: 34 },
      // lairFee left the column with ruling 8.
      { ...PLACE, lairFee: true },
      { zone: 'in', minLevel: 35, maxLevel: 40 },
      { ...PLACE, source: 'https://example.com/w/Wilderness' },
      { ...PLACE, source: [PLACE.source] },
      { ...PLACE, minLevel: 0 },
      { ...PLACE, minLevel: 21.5 },
      { ...PLACE, maxLevel: undefined },
      'in', true, 0, [], undefined,
    ];
    for (const wilderness of wrong) expect(kraken({ wilderness }), JSON.stringify(wilderness) ?? 'undefined').toEqual([SHAPE]);
    // A row without the field is told so, as of every field a row has.
    const { wilderness: _left, ...bare } = smallRow('Kraken');
    const table = { ...small(), rows: small().rows.map((row) => (row.key === 'kraken' ? bare : row)) };
    expect(validateBossKeys(table, { ...LISTS, complete: true })).toEqual([SHAPE]);
  });

  it('wants a lower-case rlKey without a colon, on one row only', () => {
    expect(kraken({ rlKey: 'Kraken' })).toEqual(['row "kraken": rlKey must be lower-case text without a colon']);
    expect(kraken({ rlKey: 'kraken: hard mode' })).toHaveLength(1);
    expect(kraken({ rlKey: '' })).toHaveLength(1);
    expect(kraken({ rlKey: 'abyssal sire' })).toEqual(['row "kraken": the rlKey "abyssal sire" is also that of another row']);
  });

  it('wants the pages with gear tables to exist, and none without a strategy page', () => {
    expect(kraken({ strategyPage: 'Kraken/Strategy' })).toEqual(['row "kraken": "Kraken/Strategy" is no page with a gear table']);
    expect(kraken({ morePages: ['Slayer task/Abyssal demons', 'Slayer task/Cave kraken'] })).toEqual([
      'row "kraken": "Slayer task/Cave kraken" is no page with a gear table',
    ]);
    expect(kraken({ strategyPage: null, morePages: ['Slayer task/Abyssal demons'] })).toEqual([
      'row "kraken": a row without a strategy page has no further pages',
    ]);
    expect(kraken({ strategyPage: null })).toEqual([]);
    expect(kraken({ morePages: ['Kraken/Strategies'] })).toEqual(['row "kraken": morePages names the strategy page again']);
    expect(kraken({ morePages: ['Slayer task/Abyssal demons', 'Slayer task/Abyssal demons'] })).toEqual([
      'row "kraken": morePages names "Slayer task/Abyssal demons" twice',
    ]);
  });

  it('wants every monster page and every monster row to exist', () => {
    expect(kraken({ monsters: [{ page: 'Kraken', subs: ['Kraken#Kraken'] }] })).toEqual([]);
    expect(kraken({ monsters: [] })).toEqual([]);
    expect(kraken({ monsters: [{ page: 'Cave kraken', subs: null }] })).toEqual(['row "kraken": the page "Cave kraken" has no monster row']);
    expect(kraken({ monsters: [{ page: 'Kraken', subs: ['Kraken#Kraken', 'Kraken#Krakn', 'Whirlpool'] }] })).toEqual([
      'row "kraken": "Kraken#Krakn" is no monster row of the page "Kraken"',
      'row "kraken": "Whirlpool" is no monster row of the page "Kraken"',
    ]);
    expect(kraken({ monsters: [{ page: 'Kraken', subs: null }, { page: 'Kraken', subs: ['Kraken#Kraken'] }] })).toEqual([
      'row "kraken": monsters names the page "Kraken" twice',
    ]);
  });

  it('wants the names on the Boss page, the ladder, the Combat Achievements and the guides to exist', () => {
    expect(kraken({ bossPageNames: ['Kraken', 'Cave Kraken'] })).toEqual(['row "kraken": "Cave Kraken" is no name on the page Boss']);
    expect(kraken({ bossPageNames: [] })).toEqual([]);
    expect(kraken({ ladder: 'The Kraken' })).toEqual(['row "kraken": "The Kraken" is no row of the Bossing Ladder']);
    expect(kraken({ ladder: null })).toEqual([]);
    // A row of the ladder can be named by its label.
    expect(validateBossKeys(small({}, {}, { ladder: "K'ril Tsutsaroth (Solo)" }), { ...LISTS, complete: true })).toEqual([]);
    expect(kraken({ caMonsters: ['Cave Kraken'] })).toEqual(['row "kraken": "Cave Kraken" is no monster of the Combat Achievements']);
    expect(kraken({ moneyMaking: [`${GUIDE}Killing the Kraken`, 'Killing the Kraken'] })).toEqual([
      'row "kraken": "Killing the Kraken" is no money making guide',
    ]);
    expect(kraken({ caMonsters: ['Kraken', 'Kraken'] })).toEqual(['row "kraken": caMonsters names "Kraken" twice']);
  });

  it('wants every boss task of the Slayer skill on a row, and no other name', () => {
    expect(kraken({ slayerTaskName: 'Kraken' })).toEqual([
      'row "kraken": "Kraken" is no boss task of the Slayer skill',
      'rows: the boss task "The Cave Kraken Boss" is on no row',
    ]);
    expect(kraken({ slayerTaskName: 'The Abyssal Sire' })).toEqual(['rows: the boss task "The Cave Kraken Boss" is on no row']);
    expect(kraken({}, { slayerBossTaskNames: [...LISTS.slayerBossTaskNames, 'Zulrah'] })).toEqual(['rows: the boss task "Zulrah" is on no row']);
    // Without the list no name is a boss task.
    expect(kraken({}, { slayerBossTaskNames: undefined })).toHaveLength(3);
  });

  it('wants a hardOverride to be a list of well-formed requirements', () => {
    const override = (...reqs) => kraken({ hardOverride: reqs });
    const said = (problem) => [`row "kraken": hardOverride: ${problem}`];

    expect(kraken({ hardOverride: [] })).toEqual(['row "kraken": hardOverride must be null or a list of requirements']);
    expect(kraken({ hardOverride: { t: 'manual', text: 'x' } })).toHaveLength(1);
    expect(kraken({ hardOverride: undefined })).toHaveLength(1);

    expect(override(
      { t: 'skill', skill: 'slayer', level: 87 },
      { t: 'combat', level: 80 },
      { t: 'quest', quest: 'Regicide', state: 'completed' },
      { t: 'quest', quest: 'Fairytale II - Cure a Queen', state: 'started' },
      { t: 'diary', area: 'Desert', tier: 'hard' },
      { t: 'item', anyOf: [952], names: ['Spade'] },
      { t: 'slayerTask', monsters: ['Cave kraken', 'Kraken'] },
      { t: 'manual', text: 'Another player' },
      { t: 'any', of: [{ t: 'kc', boss: 'kraken', n: 1 }, { t: 'all', of: [{ t: 'gp', amount: 100000 }, { t: 'unlock', id: 'x' }] }] },
      { t: 'qp', points: 32 },
      { t: 'ca', tier: 'Elite' },
    )).toEqual([]);

    expect(override({ t: 'skill', skill: 'slaying', level: 87 })).toEqual(said('a skill requirement names a skill and a level of 1 to 99'));
    expect(override({ t: 'skill', skill: 'slayer', level: 100 })).toHaveLength(1);
    expect(override({ t: 'combat', level: 2 })).toEqual(said('a combat requirement has a level of 3 to 126'));
    expect(override({ t: 'quest', quest: 'Regicide', state: 'done' })).toEqual(said('a quest requirement names its quest, started, partial or completed'));
    expect(override({ t: 'quest', quest: '' })).toHaveLength(1);
    expect(override({ t: 'diary', area: 'Desert', tier: 'Hard' })).toEqual(said('a diary requirement names an area and the tier easy, medium, hard or elite'));
    // The catalogue takes an override as it is, so an item needs its ids.
    expect(override({ t: 'item', anyOf: [], names: ['Spade'] })).toEqual(said('an item requirement lists item ids and the names of the items'));
    expect(override({ t: 'item', anyOf: [952] })).toHaveLength(1);
    expect(override({ t: 'kc', boss: '$self', n: 1 })).toEqual(said('a kill requirement names the key of a row and a number of kills'));
    expect(override({ t: 'kc', boss: 'kraken', n: 0 })).toHaveLength(1);
    expect(override({ t: 'slayerTask', monsters: [] })).toEqual(said('a Slayer-task requirement lists its monsters'));
    expect(override({ t: 'manual', text: ' ' })).toEqual(said('a manual requirement has a text'));
    expect(override({ t: 'any', of: [] })).toEqual(said('the requirement any needs a list of requirements'));
    expect(override({ t: 'all', of: [{ t: 'manual', text: 'x' }, { t: 'wish' }] })).toEqual(said('"wish" is no requirement type'));
    expect(override(null)).toEqual(said('a requirement is an object'));
    expect(override({ t: 'gp', amount: -5 })).toEqual(said('a gp requirement has an amount above 0'));
    expect(override({ t: 'qp', points: 1.5 })).toEqual(said('a quest-point requirement has a whole number of points'));
    expect(override({ t: 'ca', tier: '' })).toEqual(said('a Combat Achievement requirement names a tier'));
    expect(override({ t: 'unlock' })).toEqual(said('an unlock requirement has an id, and words where it has them'));
  });

  it('validate: a partial quest and an unlock with text are well formed', () => {
    const override = (...reqs) => kraken({ hardOverride: reqs });
    const said = (problem) => [`row "kraken": hardOverride: ${problem}`];

    expect(override(
      { t: 'quest', quest: 'Fairytale II - Cure a Queen', state: 'partial' },
      { t: 'unlock', id: 'travel:drakans-medallion:slepe', text: "the Slepe teleport of Drakan's medallion" },
      { t: 'unlock', id: 'travel:mountain-guide' },
    )).toEqual([]);
    expect(override({ t: 'quest', quest: 'Fairytale II - Cure a Queen', state: 'partially' }))
      .toEqual(said('a quest requirement names its quest, started, partial or completed'));
    // The words of an unlock, where it has them, are a text a sentence can name it by.
    expect(override({ t: 'unlock', id: 'travel:mountain-guide', text: ' ' }))
      .toEqual(said('an unlock requirement has an id, and words where it has them'));
    expect(override({ t: 'unlock', id: 'travel:mountain-guide', text: 7 })).toHaveLength(1);
    expect(override({ t: 'unlock', text: 'the Mountain Guide' })).toEqual(said('an unlock requirement has an id, and words where it has them'));
  });

  it('skips a reference its list does not hold unless the lists are complete', () => {
    const elsewhere = {
      strategyPage: 'Cave kraken/Strategies',
      morePages: ['Slayer task/Cave kraken'],
      monsters: [{ page: 'Cave kraken', subs: ['Cave kraken#Cave kraken'] }],
      bossPageNames: ['Cave kraken'],
      ladder: 'Cave kraken',
      caMonsters: ['Cave Kraken'],
      moneyMaking: [`${GUIDE}Killing cave kraken`],
    };

    expect(validateBossKeys(small({}, elsewhere), { ...LISTS, complete: false })).toEqual([]);
    expect(validateBossKeys(small({}, elsewhere), LISTS)).toEqual([]);
    expect(validateBossKeys(small({}, elsewhere), { ...LISTS, complete: true })).toEqual([
      'row "kraken": "Cave kraken/Strategies" is no page with a gear table',
      'row "kraken": "Slayer task/Cave kraken" is no page with a gear table',
      'row "kraken": the page "Cave kraken" has no monster row',
      'row "kraken": "Cave kraken" is no name on the page Boss',
      'row "kraken": "Cave kraken" is no row of the Bossing Ladder',
      'row "kraken": "Cave Kraken" is no monster of the Combat Achievements',
      `row "kraken": "${GUIDE}Killing cave kraken" is no money making guide`,
    ]);

    // A monster page the rows do hold is checked in full, complete or not.
    const half = { monsters: [{ page: 'Kraken', subs: ['Kraken#Krakn'] }] };
    expect(validateBossKeys(small({}, half), { ...LISTS, complete: false })).toEqual([
      'row "kraken": "Kraken#Krakn" is no monster row of the page "Kraken"',
    ]);
    // Keys, coverage, boss tasks and shapes are checked in full either way.
    expect(validateBossKeys(small({}, { key: 'krakn', slayerTaskName: null, rlKey: 'KRAKEN' }), { ...LISTS, complete: false })).toEqual([
      'row "krakn": the key of "Kraken" is "kraken"',
      'row "krakn": rlKey must be lower-case text without a colon',
      'rows: the boss task "The Cave Kraken Boss" is on no row',
    ]);
  });

  it('does not check against a list that is not given', () => {
    const elsewhere = {
      strategyPage: 'Cave kraken/Strategies',
      monsters: [{ page: 'Cave kraken', subs: ['Cave kraken#Cave kraken'] }],
      bossPageNames: ['Cave kraken'],
      ladder: 'Cave kraken',
      caMonsters: ['Cave Kraken'],
      moneyMaking: [`${GUIDE}Killing cave kraken`],
    };
    const none = { gearPages: null, monsterRows: null, bossPageNames: undefined, ladderNames: null, caMonsters: null, moneyMakingPages: null };

    expect(validateBossKeys(small({}, elsewhere), { ...LISTS, ...none, complete: true })).toEqual([]);
    expect(validateBossKeys(small({}, elsewhere), { ...LISTS, ...none, ladderNames: LISTS.ladderNames, complete: true })).toEqual([
      'row "kraken": "Cave kraken" is no row of the Bossing Ladder',
    ]);
  });
});
