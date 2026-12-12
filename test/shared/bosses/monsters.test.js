// Monster rows: what normaliseMonsterRows() keeps of a row of the infobox_monster bucket, how
// it cleans the Slayer fields (amendment 11.1), how mergeAttributes() fills attributes from the
// DPS calculator's monsters, and which attribute sharedAttribute() says a group of rows has in
// common (amendment 11.3). Fixture cases run on test/fixtures/setup/monster-rows.json.
import { describe, expect, it } from 'vitest';
import { mergeAttributes, normaliseMonsterRows, sharedAttribute } from '../../../src/shared/bosses/monsters.js';
import { monsterRows, rawMonsterRows } from '../setup/data.js';

// The placeholder the wiki leaves where a footnote stood, as the bucket delivers it.
const STRIP_MARKER = '\u007f\'"`UNIQ--ref-0000003A-QINU`"\'\u007f';

// One row of the infobox_monster bucket as the API returns it.
const rawRow = (page, extra = {}) => ({
  page_name: page,
  page_name_sub: page,
  name: page,
  id: ['1'],
  default_version: true,
  ...extra,
});

const only = (extra) => normaliseMonsterRows([rawRow('Monster', extra)]).rows[0];

describe('monsters', () => {
  it('cleans categories', () => {
    const { rows, categories } = normaliseMonsterRows([
      rawRow('Vyrewatch', { slayer_category: [`Vampyres${STRIP_MARKER}`] }),
      rawRow('Mourner', { slayer_category: ['No'] }),
      rawRow('Lesser demon (The Scar)', { slayer_category: ['None'] }),
      rawRow('Brine rat', { slayer_category: ['Brine Rats', 'Rats'] }),
      rawRow('Goblin'),
    ]);

    expect(rows.map((row) => row.categories)).toEqual([['Vampyres'], [], [], ['Brine Rats', 'Rats'], []]);
    expect(categories).toEqual(['Brine Rats', 'Rats', 'Vampyres']);
  });

  it('cuts a category at a strip marker that lost its control characters, and drops what is left empty', () => {
    expect(only({ slayer_category: ['Vampyres\'"`UNIQ--ref-0000-QINU`"\'', `${STRIP_MARKER}`, '  ', ' Cave Kraken '] }).categories).toEqual(['Vampyres', 'Cave Kraken']);
    expect(only({ slayer_category: ['none', 'NO', 'Nothing'] }).categories).toEqual(['Nothing']);
    expect(only({ slayer_category: ['Rats', 'Rats'] }).categories).toEqual(['Rats']);
    expect(only({ slayer_category: 'Rats' }).categories).toEqual(['Rats']);
    expect(only({ slayer_category: [7, null, 'Rats'] }).categories).toEqual(['Rats']);
  });

  it('lists the categories of the dataset once each, sorted without regard to case', () => {
    const { categories } = normaliseMonsterRows([
      rawRow('A', { slayer_category: ['TzHaar', 'bosses'] }),
      rawRow('B', { slayer_category: ['Abyssal Demons'] }),
      rawRow('C', { slayer_category: ['Bosses', 'abyssal demons', 'Trolls'] }),
    ]);

    // The first spelling of a category stands for it.
    expect(categories).toEqual(['Abyssal Demons', 'bosses', 'Trolls', 'TzHaar']);
  });

  it('keeps known masters in lower case', () => {
    expect(only({ assigned_by: ['Mortimer', 'mortimer', 'Konar quo Maten', 'None'] }).assignedBy).toEqual(['mortimer', 'konar']);
    expect(only({ assigned_by: ['No'] }).assignedBy).toEqual([]);
    expect(only({ assigned_by: ['Chaeldar', 'Bob the cat', ' nieve ', 'konar', 'Konar'] }).assignedBy).toEqual(['chaeldar', 'nieve', 'konar']);
    expect(only({}).assignedBy).toEqual([]);
  });

  it('knows the twelve masters the bucket names', () => {
    const masters = ['turael', 'spria', 'mazchna', 'vannaka', 'chaeldar', 'konar', 'nieve', 'steve', 'duradel', 'krystilia', 'mortimer', 'kuradal'];

    expect(only({ assigned_by: masters.map((master) => master.toUpperCase()) }).assignedBy).toEqual(masters);
  });

  it('reads a row: page, version, name, ids, levels and the default mark', () => {
    const [row] = normaliseMonsterRows([{
      slayer_experience: 1562.5,
      assigned_by: ['duradel'],
      id: ['8059', 'hist3272', '8061', 'removed', '8059', ' 12 '],
      default_version: true,
      name: 'Vorkath',
      slayer_level: 85,
      page_name_sub: 'Vorkath#Post-quest',
      page_name: 'Vorkath',
      combat_level: 732,
      slayer_category: ['Blue Dragons'],
    }]).rows;

    expect(row).toEqual({
      page: 'Vorkath',
      sub: 'Vorkath#Post-quest',
      name: 'Vorkath',
      ids: [8059, 8061],
      combatLevel: 732,
      slayerLevel: 85,
      slayerXp: 1562.5,
      categories: ['Blue Dragons'],
      assignedBy: ['duradel'],
      attributes: null,
      // The row has no attack_style: the wiki says nothing of what it attacks with.
      attacks: null,
      isDefault: true,
    });
  });

  it('gives null, not zero, for a level the row does not state', () => {
    const row = only({ id: undefined });

    expect(row.ids).toEqual([]);
    expect(row.combatLevel).toBeNull();
    expect(row.slayerLevel).toBeNull();
    expect(row.slayerXp).toBeNull();
    expect(only({ combat_level: '732', slayer_level: 85.5, slayer_experience: 'much' })).toMatchObject({ combatLevel: null, slayerLevel: null, slayerXp: null });
    expect(only({ combat_level: 0, slayer_level: 1, slayer_experience: 0 })).toMatchObject({ combatLevel: 0, slayerLevel: 1, slayerXp: 0 });
    expect(only({ default_version: 'true' }).isDefault).toBe(false);
  });

  it('falls back to the page for a missing version and a missing name, and shows a name as plain text', () => {
    expect(normaliseMonsterRows([{ page_name: 'Obor' }]).rows[0]).toMatchObject({ page: 'Obor', sub: 'Obor', name: 'Obor', isDefault: false });

    const sic = 'Zombies<sup class="noprint">&#91;<span class="fact-text" title="The preceding quoted material has been reproduced verbatim.">sic</span>&#93;</sup> Champion';
    expect(only({ name: sic }).name).toBe('Zombies[sic] Champion');
    expect(only({ name: "K'ril Tsutsaroth" }).name).toBe("K'ril Tsutsaroth");
  });

  // The bucket leaves a field without a value out of the row. So once any row of an answer
  // carries `attribute`, a row without it is a monster without attributes; when no row does,
  // the field was not asked for and nothing is known.
  it('reads attributes in lower case: none for a row without the field when the answer carries it, unknown when no row does', () => {
    const withField = normaliseMonsterRows([
      rawRow('Vorkath', { attribute: ['Dragon', 'undead', 'fiery', 'undead'] }),
      rawRow('Zulrah'),
      rawRow('Obor', { attribute: [] }),
    ]).rows;
    expect(withField.map((row) => row.attributes)).toEqual([['dragon', 'undead', 'fiery'], [], []]);

    const without = normaliseMonsterRows([rawRow('Vorkath'), rawRow('Zulrah')]).rows;
    expect(without.map((row) => row.attributes)).toEqual([null, null]);
  });

  it('leaves out what is no row and never throws on garbage', () => {
    const { rows, categories } = normaliseMonsterRows([null, 'Vorkath', 7, [], {}, { page_name: '' }, { page_name: 42 }, rawRow('Obor')]);

    expect(rows.map((row) => row.page)).toEqual(['Obor']);
    expect(categories).toEqual([]);
    for (const garbage of [undefined, null, 'rows', 7, {}]) expect(normaliseMonsterRows(garbage)).toEqual({ rows: [], categories: [] });
  });

  it('normalises the fixture rows without changing them', () => {
    // Vorkath's four attacks in the order of its infobox, with the max hits of the version.
    const vorkath = (melee, ranged, dragonfire) => [
      { kind: 'melee', label: 'Slash', max: melee, through: false },
      { kind: 'magic', label: 'Magic', max: 30, through: false },
      { kind: 'ranged', label: 'Ranged', max: ranged, through: false },
      { kind: 'dragonfire', label: 'Dragonfire', max: dragonfire, through: false },
    ];
    // The fixture is frozen: a normaliser that wrote into a row would throw here.
    const { rows, categories } = normaliseMonsterRows(rawMonsterRows());

    // 82 rows of the 28 chosen monster pages (74 of stage 3a and 8 of the six Wilderness bosses
    // of the Wilderness plan: Vet'ion 2, Calvar'ion 2, Callisto, Chaos Elemental, Crazy
    // archaeologist and the King Black Dragon 1 each), and 227 rows that carry one of the 21 Slayer
    // categories of stage 3a; 20 rows are both (those of Blue dragon, Gargoyle, K'ril
    // Tsutsaroth, Dawn, Dusk and Vorkath): 82 + 227 - 20.
    expect(rows).toHaveLength(289);
    expect(rows.filter((row) => row.page === 'Vorkath')).toEqual([
      {
        page: 'Vorkath', sub: 'Vorkath#Dragon Slayer II', name: 'Vorkath', ids: [8058, 8060], combatLevel: 392, slayerLevel: null, slayerXp: 460,
        categories: ['Blue Dragons', 'Zombies', 'Bosses'],
        assignedBy: ['turael', 'spria', 'mazchna', 'vannaka', 'chaeldar', 'konar', 'nieve', 'duradel'],
        attributes: ['dragon', 'undead', 'fiery'], attacks: vorkath(32, 28, 72), isDefault: false,
      },
      {
        page: 'Vorkath', sub: 'Vorkath#Post-quest', name: 'Vorkath', ids: [8059, 8061], combatLevel: 732, slayerLevel: null, slayerXp: 750,
        categories: ['Blue Dragons', 'Zombies', 'Bosses'],
        assignedBy: ['turael', 'spria', 'mazchna', 'vannaka', 'chaeldar', 'konar', 'nieve', 'duradel'],
        attributes: ['dragon', 'undead', 'fiery'], attacks: vorkath(32, 32, 80), isDefault: true,
      },
    ]);
    // The bucket writes "Mortimer" with a capital on this row; a master is kept in lower case.
    expect(rows.find((row) => row.sub === 'Abyssal demon#Standard').assignedBy).toEqual(['vannaka', 'chaeldar', 'konar', 'nieve', 'duradel', 'krystilia', 'mortimer']);
    expect(rows.every((row) => Array.isArray(row.attributes))).toBe(true);
    // The 14 categories of the 28 chosen pages (Abyssal Demons, Bears, Black Dragons, Blue
    // Dragons, Bosses, Cave Kraken, Dagannoth, Gargoyles, Greater Demons, Hill Giants, Moss Giants,
    // Skeletons, TzHaar, Zombies: Callisto is a bear, the King Black Dragon a black dragon, Vet'ion
    // and Calvar'ion skeletons), the 18 of the 21 Slayer categories that are not among those, and
    // three that rows of the 21 carry besides: Black Demons (Skotizo), Ghosts (the revenants),
    // Vampyres (the Venators).
    expect(categories).toEqual([
      'Abyssal Demons', 'Banshees', 'Basilisks', 'Bears', 'Black Demons', 'Black Dragons', 'Blue Dragons', 'Bosses', 'Cave Horrors', 'Cave Kraken',
      'Dagannoth', 'Frost Dragons', 'Gargoyles', 'Ghosts', 'Greater Demons', 'Gryphons', 'Hill Giants', 'Hydras', 'Kalphite', 'Kurask',
      'Lava Dragons', 'Lizardmen', 'Lizards', 'Metal Dragons', 'Moss Giants', 'Revenants', 'Rockslugs', 'Skeletal Wyverns', 'Skeletons', 'Trolls',
      'Turoth', 'TzHaar', 'Vampyres', 'Venators', 'Zombies',
    ]);
  });

  it('gives the same rows for the same input', () => {
    expect(normaliseMonsterRows(rawMonsterRows())).toEqual(normaliseMonsterRows(rawMonsterRows()));
  });
});

describe('mergeAttributes', () => {
  const row = (sub, name = sub.split('#')[0], attributes = null) => ({
    page: sub.split('#')[0], sub, name, ids: [1], combatLevel: null, slayerLevel: null, slayerXp: null, categories: [], assignedBy: [], attributes, isDefault: true,
  });
  const CALCULATOR = [
    { id: 8058, name: 'Vorkath', version: 'Dragon Slayer II', attributes: ['dragon', 'undead'] },
    { id: 8059, name: 'Vorkath', version: 'Post-quest', attributes: ['Dragon', 'undead', 'fiery'] },
    { id: 2042, name: 'Zulrah', version: 'Serpentine', attributes: [] },
    { id: 2043, name: 'Zulrah', version: 'Magma', attributes: ['fiery'] },
    { id: 7700, name: 'TzKal-Zuk', version: '', attributes: [] },
    { id: 415, name: 'Abyssal demon', version: 'Standard', attributes: ['demon'] },
  ];

  it('matches by name and version, then by name', () => {
    const merged = mergeAttributes([
      row('Vorkath#Post-quest'),
      row('Vorkath#Dragon Slayer II'),
      // No version "Tanzanite": the first Zulrah of the calculator stands in.
      row('Zulrah#Tanzanite'),
      // A row without a version is the calculator's monster with the version "".
      row('TzKal-Zuk'),
      row('Abyssal demon#Catacombs of Kourend'),
      row('Whirlpool'),
    ], CALCULATOR);

    expect(merged.map((monster) => monster.attributes)).toEqual([
      ['dragon', 'undead', 'fiery'],
      ['dragon', 'undead'],
      [],
      [],
      ['demon'],
      // The calculator has no monster of that name: unknown, not "none".
      null,
    ]);
  });

  it('matches by the name of the monster, not by its page', () => {
    const merged = mergeAttributes([row('Kraken#Whirlpool', 'Whirlpool'), row('Great Olm#Head', 'Zulrah')], CALCULATOR);

    expect(merged.map((monster) => monster.attributes)).toEqual([null, []]);
  });

  it('returns new rows and leaves a row it cannot match as it was', () => {
    const rows = Object.freeze([Object.freeze(row('Vorkath#Post-quest')), Object.freeze(row('Whirlpool', 'Whirlpool', ['spectral']))]);

    const merged = mergeAttributes(rows, CALCULATOR);

    expect(merged[0]).not.toBe(rows[0]);
    expect(merged[0]).toEqual({ ...rows[0], attributes: ['dragon', 'undead', 'fiery'] });
    expect(merged[1]).toEqual(rows[1]);
    expect(rows[0].attributes).toBeNull();
  });

  it('takes a calculator file that is no list, or holds no usable monster, as knowing nothing', () => {
    const rows = [row('Vorkath#Post-quest')];

    // The last one names the monster but has no attribute list: that says nothing about it.
    for (const garbage of [null, undefined, {}, 'monsters', [null, 7, { version: 'Post-quest' }, { name: 42 }, { name: 'Vorkath', version: 'Post-quest' }]]) {
      expect(mergeAttributes(rows, garbage).map((monster) => monster.attributes)).toEqual([null]);
    }
    expect(mergeAttributes(rows, [{ name: 'Vorkath', version: 'Post-quest', attributes: ['undead', 7, 'Undead', ''] }])[0].attributes).toEqual(['undead']);
    // A monster without a version field is the one without a version.
    expect(mergeAttributes([row('TzKal-Zuk')], [{ name: 'TzKal-Zuk', attributes: ['fiery'] }])[0].attributes).toEqual(['fiery']);
  });
});

describe('sharedAttribute', () => {
  const rowsOf = (category, rows = monsterRows({ attributes: true })) => rows.filter((row) => row.categories.includes(category));
  const withAttributes = (...lists) => lists.map((attributes) => ({ attributes }));

  it('sharedAttribute: every Blue Dragons row is a dragon; a row without the attribute, or with unknown attributes, gives none', () => {
    const blue = rowsOf('Blue Dragons');

    // 21 rows: twelve Blue dragons, five Baby blue dragons, two Brutal blue dragons and Vorkath's two.
    expect(blue).toHaveLength(21);
    // Vorkath's rows carry "dragon" and "undead": the others are no undead, so the answer is "dragon".
    expect(blue.filter((row) => row.attributes.includes('undead')).map((row) => row.page)).toEqual(['Vorkath', 'Vorkath']);
    expect(sharedAttribute(blue)).toBe('dragon');

    // One row that is no dragon (a Rockslug has no attribute at all).
    const [rockslug] = rowsOf('Rockslugs');
    expect(rockslug.attributes).toEqual([]);
    expect(sharedAttribute([...blue, rockslug])).toBeNull();
    // One row whose attributes are not known: it may be a dragon, and that is not yes.
    expect(sharedAttribute([...blue, { ...blue[0], attributes: null }])).toBeNull();
    // Four Kurask rows of the fixtures: three leafy, and a Bloodthirsty kurask the calculator lacks.
    expect(rowsOf('Kurask').map((row) => row.attributes)).toEqual([['leafy'], ['leafy'], ['leafy'], null]);
    expect(sharedAttribute(rowsOf('Kurask'))).toBeNull();
    expect(sharedAttribute(rowsOf('Kurask').slice(0, 3))).toBe('leafy');
  });

  it('answers for the five attributes a weapon is strong against, the first of them where rows share two', () => {
    for (const attribute of ['undead', 'demon', 'dragon', 'kalphite', 'leafy']) {
      expect(sharedAttribute(withAttributes([attribute], ['fiery', attribute])), attribute).toBe(attribute);
    }
    // Vorkath's two rows alone are both: undead comes first in the list.
    expect(sharedAttribute(rowsOf('Blue Dragons').filter((row) => row.page === 'Vorkath'))).toBe('undead');
    expect(sharedAttribute(withAttributes(['dragon', 'demon'], ['demon', 'dragon']))).toBe('demon');
    // An attribute outside the five is none, although every row has it.
    expect(sharedAttribute(withAttributes(['fiery'], ['fiery']))).toBeNull();
    expect(sharedAttribute(withAttributes(['vampyre3'], ['vampyre3']))).toBeNull();
    expect(sharedAttribute(withAttributes([], []))).toBeNull();
  });

  it('gives none for no rows and for what is no row', () => {
    for (const none of [[], null, undefined, 'dragon', {}]) expect(sharedAttribute(none), String(none)).toBeNull();
    expect(sharedAttribute([{ attributes: ['dragon'] }, null])).toBeNull();
    expect(sharedAttribute([{ attributes: ['dragon'] }, {}])).toBeNull();
    expect(sharedAttribute([{ attributes: 'dragon' }])).toBeNull();
  });
});
