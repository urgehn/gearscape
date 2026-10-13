import { describe, expect, it } from 'vitest';
import {
  BOSS_ALIASES,
  BOSS_SORTS,
  bossSortOf,
  groupRows,
  matchesSearch,
  normaliseSearch,
  searchRank,
  searchRows,
  sortName,
  sortRows,
} from '../../../src/renderer/views/bossSearch.js';
import { filterRows } from '../../../src/renderer/views/bosses.js';
import { LADDER_TIERS } from '../../../src/shared/bosses/ladder.js';
import { bossList } from './samples.js';

// The 71 rows of the sample list, which carry the names and keys of the boss table.
const ROWS = bossList().rows;
const row = (key, name, more = {}) => ({ key, name, state: 'ready', tier: 'Hard', ...more });
const names = (rows) => rows.map((entry) => entry.name);
// What a search finds in the boss table, A to Z.
const found = (query) => names(sortRows(searchRows(ROWS, query), 'name'));

describe('normaliseSearch', () => {
  it('lowers the case and drops apostrophes, so a name is found without them', () => {
    expect(normaliseSearch("K'ril Tsutsaroth")).toBe('kril tsutsaroth');
    expect(normaliseSearch('K’ril')).toBe('kril');
    expect(normaliseSearch("Phosani's Nightmare")).toBe('phosanis nightmare');
    expect(normaliseSearch("Vet'ion")).toBe('vetion');
  });

  it('turns every other run of punctuation and of spaces into one space', () => {
    expect(normaliseSearch('TzKal-Zuk')).toBe('tzkal zuk');
    expect(normaliseSearch('Chambers of Xeric: Challenge Mode')).toBe('chambers of xeric challenge mode');
    expect(normaliseSearch('  The   Leviathan\t')).toBe('the leviathan');
    expect(normaliseSearch('cox / (cm)!')).toBe('cox cm');
  });

  it('drops accents', () => {
    expect(normaliseSearch('Zúlrah')).toBe('zulrah');
  });

  it('gives no text for what is none', () => {
    for (const value of [undefined, null, '', '   ', "'", '--', 42, {}, ['kril']]) expect(normaliseSearch(value)).toBe('');
  });
});

describe('matchesSearch', () => {
  const kril = row('kril-tsutsaroth', "K'ril Tsutsaroth");

  it('finds a name by any part of it, whatever the case', () => {
    for (const query of ['kril', 'KRIL', 'K\'ril', 'tsuts', 'roth', 'ril t', 'k ril']) expect(matchesSearch(kril, query), query).toBe(true);
    expect(matchesSearch(kril, 'krill')).toBe(false);
    expect(matchesSearch(kril, 'vorkath')).toBe(false);
  });

  it('finds a name written with or without its punctuation', () => {
    const zuk = row('tzkal-zuk', 'TzKal-Zuk');
    for (const query of ['tzkal-zuk', 'tzkal zuk', 'tzkalzuk', 'zuk', 'kal-z']) expect(matchesSearch(zuk, query), query).toBe(true);
    expect(matchesSearch(row('vetion', "Vet'ion"), 'vetion')).toBe(true);
    expect(matchesSearch(row('vetion', "Vet'ion"), "vet'ion")).toBe(true);
  });

  it('wants every word typed, in any order', () => {
    const hard = row('theatre-of-blood-hard-mode', 'Theatre of Blood: Hard Mode');
    expect(matchesSearch(hard, 'blood hard')).toBe(true);
    expect(matchesSearch(hard, 'hard blood')).toBe(true);
    expect(matchesSearch(hard, 'tob hard')).toBe(true);
    expect(matchesSearch(row('theatre-of-blood', 'Theatre of Blood'), 'tob hard')).toBe(false);
  });

  it('finds a boss by a short name, from the start of it', () => {
    const queen = row('kalphite-queen', 'Kalphite Queen');
    expect(matchesSearch(queen, 'kq')).toBe(true);
    expect(matchesSearch(queen, 'k')).toBe(true);
    // A short name is matched from its start: "q" alone is in the name, "x" is in neither.
    expect(matchesSearch(queen, 'q')).toBe(true);
    expect(matchesSearch(queen, 'x')).toBe(false);
    // Not from its middle: "ob" is a part of "tob" and of no name here.
    expect(matchesSearch(row('theatre-of-blood', 'Theatre of Blood'), 'ob')).toBe(false);
    expect(matchesSearch(row('theatre-of-blood', 'Theatre of Blood'), 'to')).toBe(true);
  });

  it('takes "the" in front of a name for no part of the search', () => {
    expect(matchesSearch(row('nightmare', 'Nightmare'), 'the nightmare')).toBe(true);
    expect(matchesSearch(row('the-leviathan', 'The Leviathan'), 'the leviathan')).toBe(true);
    expect(matchesSearch(row('the-leviathan', 'The Leviathan'), 'leviathan')).toBe(true);
    // Alone it is searched for like any other text.
    expect(matchesSearch(row('nightmare', 'Nightmare'), 'the')).toBe(false);
    expect(matchesSearch(row('theatre-of-blood', 'Theatre of Blood'), 'the')).toBe(true);
  });

  it('finds every row while nothing is typed', () => {
    for (const query of ['', '   ', "'", undefined, null, 7]) expect(matchesSearch(kril, query), String(query)).toBe(true);
  });

  it('finds a row without a key or a name by nothing but an empty search', () => {
    expect(matchesSearch({}, 'a')).toBe(false);
    expect(matchesSearch(null, 'a')).toBe(false);
    expect(matchesSearch({ key: 'constructor', name: 'Odd Boss' }, 'odd')).toBe(true);
    expect(matchesSearch({ key: '__proto__', name: 'Odd Boss' }, 'cox')).toBe(false);
  });
});

describe('searchRows over the boss table', () => {
  it('finds K\'ril Tsutsaroth by "kril"', () => {
    expect(found('kril')).toEqual(["K'ril Tsutsaroth"]);
    expect(found("k'ril")).toEqual(["K'ril Tsutsaroth"]);
  });

  it.each([
    ['cox', ['Chambers of Xeric', 'Chambers of Xeric: Challenge Mode']],
    ['cox cm', ['Chambers of Xeric: Challenge Mode']],
    ['cm', ['Chambers of Xeric: Challenge Mode']],
    ['tob', ['Theatre of Blood', 'Theatre of Blood: Hard Mode']],
    ['hmt', ['Theatre of Blood: Hard Mode']],
    ['toa', ['Tombs of Amascut', 'Tombs of Amascut: Expert Mode']],
    ['zuk', ['TzKal-Zuk']],
    ['inferno', ['TzKal-Zuk']],
    ['jad', ['TzTok-Jad']],
    ['fight caves', ['TzTok-Jad']],
    ['kq', ['Kalphite Queen']],
    ['kbd', ['King Black Dragon']],
    ['dks', ['Dagannoth Prime', 'Dagannoth Rex', 'Dagannoth Supreme']],
    ['bandos', ['General Graardor']],
    ['sara', ['Commander Zilyana', 'Sarachnis']],
    ['saradomin', ['Commander Zilyana']],
    ['arma', ['Kree\'arra']],
    ['zammy', ["K'ril Tsutsaroth"]],
    ['gwd', ['Commander Zilyana', 'General Graardor', "Kree'arra", "K'ril Tsutsaroth", 'Nex']],
    // Anywhere in the name: Scorpia holds "corp" too.
    ['corp', ['Corporeal Beast', 'Scorpia']],
    ['sire', ['Abyssal Sire']],
    ['hydra', ['Alchemical Hydra']],
    ['cerb', ['Cerberus']],
    ['nm', ['Nightmare']],
    ['pnm', ["Phosani's Nightmare"]],
    ['nightmare', ['Nightmare', "Phosani's Nightmare"]],
    ['cg', ['The Corrupted Gauntlet']],
    ['gauntlet', ['The Corrupted Gauntlet', 'The Gauntlet']],
    ['dt2', ['Duke Sucellus', 'The Leviathan', 'Vardorvis', 'The Whisperer']],
    ['thermy', ['Thermonuclear Smoke Devil']],
    ['moons', ['Lunar Chests']],
    ['colosseum', ['Sol Heredit']],
    ['mole', ['Giant Mole']],
    ['vork', ['Vorkath']],
    ['wt', ['Wintertodt']],
    ['raids', ['Chambers of Xeric', 'Chambers of Xeric: Challenge Mode', 'Theatre of Blood', 'Theatre of Blood: Hard Mode', 'Tombs of Amascut', 'Tombs of Amascut: Expert Mode']],
    ['raids 2', ['Theatre of Blood', 'Theatre of Blood: Hard Mode']],
  ])('finds by "%s"', (query, expected) => {
    expect(found(query)).toEqual(expected);
  });

  it('keeps the order given and makes a new list', () => {
    const rows = [row('zulrah', 'Zulrah'), row('vorkath', 'Vorkath'), row('zalcano', 'Zalcano')];

    expect(names(searchRows(rows, 'z'))).toEqual(['Zulrah', 'Zalcano']);
    expect(searchRows(rows, '')).toEqual(rows);
    expect(searchRows(rows, '')).not.toBe(rows);
    expect(searchRows(rows, 'vork')[0]).toBe(rows[1]);
  });

  it('finds nothing for text no boss has, and nothing in what is no list', () => {
    expect(found('no such boss')).toEqual([]);
    expect(found('zzz')).toEqual([]);
    expect(searchRows(null, 'a')).toEqual([]);
    expect(searchRows(undefined, '')).toEqual([]);
  });

  it('combines with the filters of the list', () => {
    const locked = filterRows(ROWS, { state: 'locked', tier: 'Elite', noKills: true });
    expect(names(locked)).toEqual(['General Graardor', "Kree'arra"]);

    // Both are bosses of the God Wars Dungeon; only one of them is Bandos.
    expect(names(searchRows(locked, 'gwd'))).toEqual(['General Graardor', "Kree'arra"]);
    expect(names(searchRows(locked, 'bandos'))).toEqual(['General Graardor']);
    expect(names(searchRows(locked, 'zammy'))).toEqual([]);
    // In the other order the result is the same.
    expect(names(filterRows(searchRows(ROWS, 'gwd'), { state: 'locked', tier: 'Elite', noKills: true }))).toEqual(['General Graardor', "Kree'arra"]);
  });
});

describe('BOSS_ALIASES', () => {
  it('names only bosses of the boss table, each by short names that are search text already', () => {
    const keys = ROWS.map((entry) => entry.key);

    expect(Object.isFrozen(BOSS_ALIASES)).toBe(true);
    for (const [key, aliases] of Object.entries(BOSS_ALIASES)) {
      expect(keys, key).toContain(key);
      expect(aliases.length, key).toBeGreaterThan(0);
      for (const alias of aliases) expect(normaliseSearch(alias), `${key}: ${alias}`).toBe(alias);
    }
  });

  it('holds no short name that the name of the boss already answers to', () => {
    for (const entry of ROWS) {
      const name = normaliseSearch(entry.name);
      for (const alias of BOSS_ALIASES[entry.key] ?? []) expect(name.includes(alias), `${entry.name}: ${alias}`).toBe(false);
    }
  });
});

describe('sortName', () => {
  it('leaves out a leading "The"', () => {
    expect(sortName('The Leviathan')).toBe('leviathan');
    expect(sortName('the whisperer')).toBe('whisperer');
    expect(sortName('The Corrupted Gauntlet')).toBe('corrupted gauntlet');
    // Only the word itself, and only in front of another one.
    expect(sortName('Theatre of Blood')).toBe('theatre of blood');
    expect(sortName('Thermonuclear Smoke Devil')).toBe('thermonuclear smoke devil');
    expect(sortName('The')).toBe('the');
  });

  it('is the name as a search reads it', () => {
    expect(sortName("K'ril Tsutsaroth")).toBe('kril tsutsaroth');
    expect(sortName('TzKal-Zuk')).toBe('tzkal zuk');
    expect(sortName(undefined)).toBe('');
  });
});

describe('bossSortOf', () => {
  it('knows the three orders and takes anything else for A to Z', () => {
    expect(BOSS_SORTS).toEqual(['name', 'tier', 'state']);
    for (const sort of BOSS_SORTS) expect(bossSortOf(sort)).toBe(sort);
    for (const value of [undefined, null, '', 'Name', 'difficulty', 0, true, ['tier'], { sort: 'tier' }]) expect(bossSortOf(value)).toBe('name');
  });
});

describe('sortRows', () => {
  it('by name: A to Z, with "The Leviathan" under L', () => {
    const rows = [
      row('zulrah', 'Zulrah'),
      row('the-leviathan', 'The Leviathan'),
      row('kraken', 'Kraken'),
      row('maggot-king', 'Maggot King'),
      row('lunar-chests', 'Lunar Chests'),
      row('abyssal-sire', 'Abyssal Sire'),
    ];

    expect(names(sortRows(rows, 'name'))).toEqual(['Abyssal Sire', 'Kraken', 'The Leviathan', 'Lunar Chests', 'Maggot King', 'Zulrah']);
  });

  it('by name: the whole boss table', () => {
    const sorted = names(sortRows(ROWS, 'name'));

    expect(sorted).toHaveLength(71);
    expect(sorted.slice(0, 4)).toEqual(['Abyssal Sire', 'Alchemical Hydra', 'Amoxliatl', 'Araxxor']);
    // An apostrophe does not move a name: K'ril stands where "Kril" would.
    expect(sorted.slice(sorted.indexOf('Kalphite Queen'), sorted.indexOf('Lunar Chests') + 1)).toEqual([
      'Kalphite Queen',
      'King Black Dragon',
      'Kraken',
      "Kree'arra",
      "K'ril Tsutsaroth",
      'The Leviathan',
      'Lunar Chests',
    ]);
    expect(sorted.indexOf('The Corrupted Gauntlet')).toBe(sorted.indexOf('Corporeal Beast') + 1);
    expect(sorted.indexOf('The Gauntlet')).toBe(sorted.indexOf('General Graardor') - 1);
    expect(sorted.indexOf('The Whisperer')).toBe(sorted.indexOf('Wintertodt') - 1);
    // "Theatre" is no "The".
    expect(sorted.slice(sorted.indexOf('Tempoross'), sorted.indexOf('TzKal-Zuk'))).toEqual([
      'Tempoross',
      'Theatre of Blood',
      'Theatre of Blood: Hard Mode',
      'Thermonuclear Smoke Devil',
      'Tombs of Amascut',
      'Tombs of Amascut: Expert Mode',
    ]);
    expect(sorted.at(-1)).toBe('Zulrah');
  });

  it('by name: without regard to case, and a number by its value', () => {
    const rows = [row('b', 'beta'), row('a10', 'Alpha 10'), row('a2', 'alpha 2'), row('a', 'Alpha')];

    expect(names(sortRows(rows, 'name'))).toEqual(['Alpha', 'alpha 2', 'Alpha 10', 'beta']);
  });

  it('by ladder tier: Easy to Grandmaster, a boss without a tier last, A to Z inside each', () => {
    const rows = [
      row('n', 'No Tier', { tier: null }),
      row('g', 'Grand', { tier: 'Grandmaster' }),
      row('e2', 'Easy Two', { tier: 'Easy' }),
      row('h', 'The Hard One', { tier: 'Hard' }),
      row('e1', 'Easy One', { tier: 'Easy' }),
      row('o', 'Odd Tier', { tier: 'Legendary' }),
      row('m', 'Medium', { tier: 'Medium' }),
    ];

    expect(names(sortRows(rows, 'tier'))).toEqual(['Easy One', 'Easy Two', 'Medium', 'The Hard One', 'Grand', 'No Tier', 'Odd Tier']);

    const table = sortRows(ROWS, 'tier');
    const places = table.map((entry) => (LADDER_TIERS.includes(entry.tier) ? LADDER_TIERS.indexOf(entry.tier) : LADDER_TIERS.length));
    expect(places).toEqual(places.toSorted((a, b) => a - b));
  });

  it('by readiness: ready, caution, locked, not known, A to Z inside each', () => {
    const rows = [
      row('u', 'Unknown B', { state: 'unknown' }),
      row('l', 'Locked', { state: 'locked' }),
      row('r2', 'The Ready Z', { state: 'ready' }),
      row('c', 'Caution', { state: 'caution' }),
      row('x', 'Almost', { state: 'almost' }),
      row('r1', 'Ready A', { state: 'ready' }),
    ];

    // A state the app does not know is not known.
    expect(names(sortRows(rows, 'state'))).toEqual(['Ready A', 'The Ready Z', 'Caution', 'Locked', 'Almost', 'Unknown B']);

    const table = sortRows(ROWS, 'state').map((entry) => entry.state);
    expect([...new Set(table)]).toEqual(['ready', 'caution', 'locked', 'unknown']);
  });

  it('keeps rows of the same name in the order given', () => {
    const rows = [row('b', 'Same', { tier: 'Easy' }), row('a', 'same', { tier: 'Easy' }), row('c', 'SAME', { tier: 'Easy' })];

    for (const sort of BOSS_SORTS) expect(sortRows(rows, sort).map((entry) => entry.key), sort).toEqual(['b', 'a', 'c']);
  });

  it('makes a new list of the same rows and leaves the one given as it is', () => {
    const rows = Object.freeze([row('b', 'Beta'), row('a', 'Alpha')]);

    const sorted = sortRows(rows, 'name');

    expect(sorted).not.toBe(rows);
    expect(sorted[0]).toBe(rows[1]);
    expect(names(rows)).toEqual(['Beta', 'Alpha']);
  });

  it('sorts by name for an order it does not know, and has nothing to sort in what is no list', () => {
    const rows = [row('b', 'Beta'), row('a', 'Alpha')];

    expect(names(sortRows(rows, 'kills'))).toEqual(['Alpha', 'Beta']);
    expect(names(sortRows(rows, undefined))).toEqual(['Alpha', 'Beta']);
    expect(sortRows(null, 'name')).toEqual([]);
    expect(sortRows(undefined, 'tier')).toEqual([]);
  });

  it('sorts a row without a name by its key', () => {
    const rows = [row('zulrah', undefined), row('vorkath', 'Vorkath'), row('araxxor', '')];

    expect(sortRows(rows, 'name').map((entry) => entry.key)).toEqual(['araxxor', 'vorkath', 'zulrah']);
  });
});

describe('searchRank', () => {
  const sire = row('abyssal-sire', 'Abyssal Sire');
  const zuk = row('tzkal-zuk', 'TzKal-Zuk');
  const zilyana = row('commander-zilyana', 'Commander Zilyana');

  it('is 0 where the search begins a word of the name, 1 where it only stands inside one', () => {
    for (const query of ['a', 'aby', 'abyssal', 'si', 'sire', 'abyssal s', 's a']) expect(searchRank(sire, query), query).toBe(0);
    for (const query of ['sa', 'byss', 'ire', 'ssal sire']) expect(searchRank(sire, query), query).toBe(1);
    // Every word typed has to begin something: one that does not makes the row a find inside a word.
    expect(searchRank(sire, 'abyssal ire')).toBe(1);
  });

  it('takes the name without its punctuation, and a short name, for a beginning too', () => {
    for (const query of ['tz', 'zuk', 'tzkal-zuk', 'tzkalz', 'inferno', 'inf']) expect(searchRank(zuk, query), query).toBe(0);
    for (const query of ['kal', 'uk']) expect(searchRank(zuk, query), query).toBe(1);
    for (const query of ['sara', 'god w', 'gwd', 'zil']) expect(searchRank(zilyana, query), query).toBe(0);
    // "the" in front of a name is no part of the search, as in matchesSearch.
    expect(searchRank(row('the-leviathan', 'The Leviathan'), 'the lev')).toBe(0);
    expect(searchRank(row('the-leviathan', 'The Leviathan'), 'lev')).toBe(0);
  });

  it('is 0 for every row while nothing is searched for', () => {
    for (const query of ['', '   ', undefined, null, "'", 7]) {
      expect(searchRank(sire, query)).toBe(0);
      expect(searchRank(null, query)).toBe(0);
    }
    expect(searchRank(null, 'a')).toBe(1);
  });
});

describe('sortRows under a search', () => {
  const ranked = (query, sort = 'name') => names(sortRows(searchRows(ROWS, query), sort, query));

  it('puts the names the search begins a word of first, each run A to Z', () => {
    // Without the rank Abyssal Sire ("aby-ssa-l") stood in front of every boss that begins with Sa.
    expect(found('sa').indexOf('Abyssal Sire')).toBe(0);

    const sa = ranked('sa');
    expect(sa.toSorted()).toEqual(found('sa').toSorted());
    expect(sa.slice(0, 2)).toEqual(['Commander Zilyana', 'Sarachnis']);
    const [first, rest] = [sa.filter((name) => searchRank(ROWS.find((entry) => entry.name === name), 'sa') === 0), sa.filter((name) => searchRank(ROWS.find((entry) => entry.name === name), 'sa') === 1)];
    expect(sa).toEqual([...first, ...rest]);
    expect(rest).toContain('Abyssal Sire');
    expect(first).toEqual(names(sortRows(ROWS.filter((entry) => first.includes(entry.name)), 'name')));
    expect(rest).toEqual(names(sortRows(ROWS.filter((entry) => rest.includes(entry.name)), 'name')));
  });

  it('leads the first letters typed to the names that begin with them', () => {
    expect(ranked('ka')).toEqual(['Kalphite Queen', 'TzKal-Zuk', 'Vorkath']);
    // A word of the name, or of a short name: Zilyana, Zammy (K'ril) and Zuk begin with Z too.
    expect(ranked('z')).toEqual(['Commander Zilyana', "K'ril Tsutsaroth", 'TzKal-Zuk', 'Zalcano', 'Zulrah', 'Crazy Archaeologist', 'Skotizo', 'TzTok-Jad']);
    expect(ranked('corp')).toEqual(['Corporeal Beast', 'Scorpia']);
    // "ar": Barrows Chests stood third, in front of the two Archaeologists and Arma.
    expect(found('ar')[2]).toBe('Barrows Chests');
    expect(ranked('ar').slice(0, 6)).toEqual(['Araxxor', 'Artio', 'Crazy Archaeologist', 'Deranged Archaeologist', "Kree'arra", 'Barrows Chests']);
  });

  it('keeps the groups of the other orders, and ranks inside each of them', () => {
    const rows = [
      row('a', 'Mid Karo', { tier: 'Easy' }),
      row('b', 'Karo', { tier: 'Hard' }),
      row('c', 'Askar', { tier: 'Easy' }),
      row('d', 'Kara', { tier: 'Easy' }),
    ];

    expect(names(sortRows(rows, 'name', 'ka'))).toEqual(['Kara', 'Karo', 'Mid Karo', 'Askar']);
    expect(names(sortRows(rows, 'tier', 'ka'))).toEqual(['Kara', 'Mid Karo', 'Askar', 'Karo']);
    expect(groupRows(sortRows(rows, 'tier', 'ka'), 'tier').map((group) => [group.heading, names(group.rows)])).toEqual([
      ['Easy', ['Kara', 'Mid Karo', 'Askar']],
      ['Hard', ['Karo']],
    ]);
  });

  it('is the plain order while nothing is searched for', () => {
    for (const sort of BOSS_SORTS) {
      for (const query of ['', '  ', undefined, "'"]) expect(sortRows(ROWS, sort, query), `${sort} "${query}"`).toEqual(sortRows(ROWS, sort));
    }
  });
});

describe('groupRows', () => {
  const rows = [
    row('a', 'Alpha', { state: 'locked', tier: 'Easy' }),
    row('b', 'Beta', { state: 'ready', tier: 'Hard' }),
    row('c', 'Gamma', { state: 'unknown', tier: null }),
    row('d', 'Delta', { state: 'caution', tier: 'Easy' }),
  ];
  const groups = (sort) => groupRows(sortRows(rows, sort), sort).map((group) => [group.heading, names(group.rows)]);

  it('by name: one group without a heading', () => {
    expect(groups('name')).toEqual([[null, ['Alpha', 'Beta', 'Delta', 'Gamma']]]);
  });

  it('by ladder tier: one group per tier that has a row, under the name of the tier', () => {
    expect(groups('tier')).toEqual([
      ['Easy', ['Alpha', 'Delta']],
      ['Hard', ['Beta']],
      ['No ladder tier', ['Gamma']],
    ]);
  });

  it('by readiness: the rows shown in full, then the others under "Not yet"', () => {
    expect(groups('state')).toEqual([
      [null, ['Beta', 'Delta']],
      ['Not yet', ['Alpha', 'Gamma']],
    ]);
  });

  it('leaves out a group that holds no row', () => {
    expect(groupRows([rows[1]], 'state').map((group) => group.heading)).toEqual([null]);
    expect(groupRows([rows[0]], 'state').map((group) => group.heading)).toEqual(['Not yet']);
    expect(groupRows([], 'name')).toEqual([]);
    expect(groupRows([], 'tier')).toEqual([]);
    expect(groupRows(null, 'state')).toEqual([]);
  });
});
