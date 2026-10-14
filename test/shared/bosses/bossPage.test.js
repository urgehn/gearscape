// The Requirements column of the wiki page "Boss" (amendment 13.1): which rows the page has,
// how a requirement line is read, and how "or" and "and" at the end of a line join lines; the
// picture of each row; and its places (Getting there, D13). Page cases run on test/fixtures/setup/boss.wiki.txt, the whole page.
import { describe, expect, it } from 'vitest';
import { parseBossPage, scpOf } from '../../../src/shared/bosses/bossPage.js';
import { topLevel } from '../../../src/shared/setup/wikitext.js';
import { bossRows, bossWikitext } from '../setup/data.js';

const skill = (name, level) => ({ t: 'skill', skill: name, level });
const quest = (name, state = 'completed') => ({ t: 'quest', quest: name, state });
const item = (name) => ({ t: 'item', anyOf: [], names: [name] });
const firstTime = (name) => ({ t: 'any', of: [{ t: 'kc', boss: '$self', n: 1 }, item(name)] });
const any = (...of) => ({ t: 'any', of });
const all = (...of) => ({ t: 'all', of });
const manual = (text) => ({ t: 'manual', text });
const slayerTask = (...monsters) => ({ t: 'slayerTask', monsters });
const diary = (area, tier) => ({ t: 'diary', area, tier });

// The one row of the page that names a boss.
function row(name) {
  const rows = bossRows().filter((entry) => entry.names.includes(name));
  if (rows.length !== 1) throw new Error(`${rows.length} rows of the Boss page name "${name}"`);
  return rows[0];
}
const hard = (name) => row(name).hard;

// A page with one table of one boss, whose requirements cell is written as given.
const pageWith = (cell, header = 'Requirements') => [
  '==List of bosses==',
  '{| class="wikitable"',
  '!colspan=2 |Boss',
  `!${header}`,
  '|-',
  '|[[Test boss]]',
  '|[[File:Test boss.png|center]]',
  `|${cell}`,
  '|}',
].join('\n');
const read = (cell) => parseBossPage(pageWith(cell))[0];
const hardOf = (cell) => read(cell).hard;

// Every requirement of a list, those inside `any` and `all` included.
const flat = (reqs) => reqs.flatMap((req) => (req.t === 'any' || req.t === 'all' ? [req, ...flat(req.of)] : [req]));

describe('bossPage', () => {
  it('reads 97 rows in 12 tables', () => {
    const rows = bossRows();
    const sections = [...new Set(rows.map((entry) => entry.section))];

    expect(rows).toHaveLength(97);
    // Each table stands under a heading of its own.
    expect(sections).toEqual([
      'List of bosses > World bosses',
      'List of bosses > World bosses > Wilderness bosses',
      'List of bosses > Instanced bosses',
      'List of bosses > Instanced bosses > The Forgotten Four',
      'List of bosses > Instanced bosses > Sporadic bosses',
      'List of bosses > Slayer bosses',
      'List of bosses > Minigame bosses',
      'List of bosses > Skilling bosses',
      'List of bosses > Raids > Chambers of Xeric',
      'List of bosses > Raids > Theatre of Blood',
      'List of bosses > Raids > Tombs of Amascut',
      'Event bosses',
    ]);
    expect(sections.map((section) => rows.filter((entry) => entry.section === section).length)).toEqual([25, 9, 14, 5, 3, 8, 5, 3, 6, 6, 6, 7]);
    expect(Object.keys(rows[0])).toEqual(['names', 'section', 'lines', 'hard', 'image', 'locations']);
  });

  it('a row separator directly before a table end gives a row that names nothing', () => {
    const nameless = bossRows().filter((entry) => entry.names.length === 0);

    // Behind Yama (the 14th row of the instanced bosses) and behind Vardorvis (the 5th of the Forgotten Four).
    expect(nameless).toEqual([
      { names: [], section: 'List of bosses > Instanced bosses', lines: [], hard: [], image: null, locations: [] },
      { names: [], section: 'List of bosses > Instanced bosses > The Forgotten Four', lines: [], hard: [], image: null, locations: [] },
    ]);
    expect(bossRows()[47]).toBe(nameless[0]);
    expect(bossRows()[52]).toBe(nameless[1]);
  });

  it('names are the link targets of the first cell', () => {
    expect(bossRows().slice(0, 8).map((entry) => entry.names)).toEqual([
      ['Ahrim the Blighted'], ['Karil the Tainted'], ['Dharok the Wretched'], ['Guthan the Infested'],
      ['Torag the Corrupted'], ['Verac the Defiled'], ['Gemstone Crab'], ['Scurrius'],
    ]);
    // Two bosses in one row, joined by "&" over a line break or by "and".
    expect(row("Calvar'ion").names).toEqual(["Calvar'ion", "Vet'ion"]);
    expect(row('The Nightmare').names).toEqual(['The Nightmare', "Phosani's Nightmare"]);
    expect(row('Santa Claus').names).toEqual(['Santa Claus', 'Anti-Santa']);
    // The picture in the second cell names nobody.
    expect(bossRows().flatMap((entry) => entry.names).filter((name) => /^(file|image):|\.png$/i.test(name))).toEqual([]);
    // 95 rows name a boss and six of them name two: the three pairs of the Wilderness, Brutus,
    // The Nightmare and the two Santas.
    expect(bossRows().flatMap((entry) => entry.names)).toHaveLength(101);
  });

  it('tables without a Requirements column give no lines', () => {
    const without = [
      'List of bosses > World bosses > Wilderness bosses',
      'List of bosses > Raids > Chambers of Xeric',
      'List of bosses > Raids > Theatre of Blood',
      'List of bosses > Raids > Tombs of Amascut',
      'Event bosses',
    ];

    for (const name of ['Callisto', 'Chaos Fanatic', 'King Black Dragon', 'Great Olm', 'Verzik Vitur', "Elidinis' Warden", 'Durial321']) {
      expect(row(name), name).toMatchObject({ lines: [], hard: [] });
      expect(without, name).toContain(row(name).section);
    }
    // 9 + 6 + 6 + 6 + 7 rows stand in those five tables.
    expect(bossRows().filter((entry) => without.includes(entry.section))).toHaveLength(34);
    expect(bossRows().filter((entry) => without.includes(entry.section) && entry.lines.length + entry.hard.length > 0)).toEqual([]);
  });

  it('a quest', () => {
    expect(hard('Vorkath')).toEqual([quest('Dragon Slayer II')]);
    expect(hard('Zulrah')).toEqual([quest('Regicide')]);
    // The icon template is also written {{SCP|quest}}.
    expect(hard('Crystalline Hunllef')).toEqual([quest('Song of the Elves')]);
    expect(hard('Duke Sucellus')).toEqual([quest('Desert Treasure II - The Fallen Empire')]);
  });

  it('levels and items', () => {
    expect(hard("Kree'arra")).toEqual([skill('ranged', 70), item('Mith grapple')]);
    expect(hard("K'ril Tsutsaroth")).toEqual([skill('hitpoints', 70)]);
    expect(hard('Tempoross')).toEqual([skill('fishing', 35)]);
    // The item is named by the page the picture links to, not by the picture.
    expect(hard('Giant Mole')).toEqual([item('Light source'), item('Spade')]);
  });

  it('a styled cell and a first-time item', () => {
    expect(row('Commander Zilyana')).toMatchObject({
      lines: ['Agility 70', 'Rope (x2) (first time only)'],
      hard: [skill('agility', 70), firstTime('Rope')],
    });
    expect(hard('Obor')).toEqual([firstTime('Giant key')]);
    expect(hard('TzKal-Zuk')).toEqual([firstTime('Fire cape')]);
  });

  it('"or" chains', () => {
    expect(hard('General Graardor')).toEqual([skill('strength', 70), any(item('Hammer'), item('Dragon warhammer'), item('Elder maul'))]);
    expect(hard('Kalphite Queen')).toEqual([any(item('Rope'), diary('Desert', 'hard'))]);
    expect(hard('Sarachnis')).toEqual([any(item('Slash weapon'), item('Knife'), item('Aranea boots'))]);
  });

  it('"and" binds tighter than "or"', () => {
    const expected = [any(manual('Another player'), all(item('Pet rock'), item('Rune thrownaxe')), skill('agility', 85))];

    expect(row('Dagannoth Rex')).toMatchObject({
      lines: ['Another player, or', 'Pet rock and', 'Rune thrownaxe, or', 'Agility 85'],
      hard: expected,
    });
    expect(hard('Dagannoth Supreme')).toEqual(expected);
    expect(hard('Dagannoth Prime')).toEqual(expected);
  });

  it('a combat level with the waiver footnote is dropped', () => {
    expect(hard('Abyssal Sire')).toEqual([
      skill('slayer', 85),
      any(quest('Enter the Abyss'), quest('Fairytale II - Cure a Queen', 'started')),
      slayerTask('Abyssal demon', 'Abyssal Sire'),
    ]);
    // The line is still one of the lines the wiki lists; its footnote and that of the quest are not.
    expect(row('Abyssal Sire').lines).toEqual([
      'Slayer 85',
      'Combat 85',
      'Enter the Abyss or Fairytale II - Cure a Queen (partially)',
      'Abyssal demon or Abyssal Sire Slayer task',
    ]);
  });

  it('parseBossPage: the Alchemical Hydra keeps its combat level and the waived ones are dropped', () => {
    const combat = (entry) => flat(entry.hard).filter((req) => req.t === 'combat');
    const withLine = bossRows().filter((entry) => entry.lines.some((line) => /^Combat \d+$/.test(line)));

    // Seven Slayer bosses carry a combat level, each with a footnote. Six footnotes are the one
    // named "ignore-combat", which says that a Slayer master waives the level on request: the
    // Shellbane gryphon writes it out, the five others repeat it by its name.
    expect(withLine.map((entry) => entry.names[0])).toEqual([
      'Shellbane gryphon', 'Grotesque Guardians', 'Abyssal Sire', 'Kraken', 'Cerberus', 'Thermonuclear smoke devil', 'Alchemical Hydra',
    ]);
    expect(withLine.filter((entry) => combat(entry).length === 0)).toHaveLength(6);
    // The footnote of the Alchemical Hydra says who assigns the task. It waives nothing.
    expect(hard('Alchemical Hydra')).toEqual([skill('slayer', 95), { t: 'combat', level: 75 }, slayerTask('Hydra', 'Alchemical Hydra')]);
    expect(row('Alchemical Hydra').lines).toEqual(['Slayer 95', 'Combat 75', 'Hydra or Alchemical Hydra Slayer task']);
    // No other row of the page asks for a combat level.
    expect(bossRows().filter((entry) => combat(entry).length > 0).map((entry) => entry.names[0])).toEqual(['Alchemical Hydra']);
    expect(hard('Cerberus')).toEqual([skill('slayer', 91), slayerTask('Hellhound', 'Cerberus')]);
  });

  it('Slayer bosses', () => {
    expect(hard('Kraken')).toEqual([skill('slayer', 87), skill('magic', 50), slayerTask('Cave kraken', 'Kraken')]);
    expect(hard('Grotesque Guardians')).toEqual([
      skill('slayer', 75),
      quest('Priest in Peril'),
      firstTime('Brittle key'),
      slayerTask('Gargoyle', 'Grotesque Guardians'),
    ]);
    expect(hard('Shellbane gryphon')).toEqual([skill('slayer', 51), quest('Troubled Tortugans'), slayerTask('Gryphon')]);
    // The monsters are named as the page writes them, "spider" in lower case.
    expect(hard('Araxxor')).toEqual([skill('slayer', 92), quest('Priest in Peril'), slayerTask('Araxyte', 'spider')]);
    // Its combat level carries another footnote (who assigns the task), which waives nothing.
    expect(hard('Alchemical Hydra')).toEqual([skill('slayer', 95), { t: 'combat', level: 75 }, slayerTask('Hydra', 'Alchemical Hydra')]);
  });

  it('an unknown remark is manual', () => {
    expect(row('Brutus').names).toEqual(['Brutus', 'Demonic Brutus']);
    expect(hard('Brutus')).toEqual([quest('The Ides of Milk'), manual('Desert Treasure II (demonic)')]);
  });

  it('{{NA}} means none', () => {
    for (const name of ['Scurrius', 'Corporeal Beast', 'Royal Titans', 'TzTok-Jad']) expect(row(name), name).toMatchObject({ lines: [], hard: [] });
  });

  it('a footnote on another line is removed before reading', () => {
    expect(row('Hespori')).toMatchObject({ lines: ['Hespori seed', 'Farming 65'], hard: [item('Hespori seed'), skill('farming', 65)] });
  });

  it('counts 95 rows with a name and 57 with requirement lines', () => {
    const rows = bossRows();
    const withColumn = rows.filter((entry) => !/Wilderness|Raids|Event/.test(entry.section));

    // 97 rows, two of them the separators before a table end.
    expect(rows.filter((entry) => entry.names.length > 0)).toHaveLength(95);
    // The seven tables with the column hold 25 + 14 + 5 + 3 + 8 + 5 + 3 = 63 rows. Without lines
    // are the two nameless rows and the four whose cell is {{NA}}: Scurrius, Corporeal Beast,
    // Royal Titans and TzTok-Jad. 63 - 6 = 57.
    expect(withColumn).toHaveLength(63);
    expect(rows.filter((entry) => entry.lines.length > 0)).toHaveLength(57);
    expect(withColumn.filter((entry) => entry.lines.length === 0).map((entry) => entry.names[0] ?? null)).toEqual([
      'Scurrius', 'Corporeal Beast', 'Royal Titans', null, null, 'TzTok-Jad',
    ]);
  });

  it('only the Dagannoth Kings and Brutus hold a requirement the grammar cannot read', () => {
    const manuals = bossRows().filter((entry) => flat(entry.hard).some((req) => req.t === 'manual'));

    expect(manuals.map((entry) => entry.names[0])).toEqual(['Dagannoth Supreme', 'Dagannoth Rex', 'Dagannoth Prime', 'Brutus']);
    expect(new Set(flat(bossRows().flatMap((entry) => entry.hard)).map((req) => req.t))).toEqual(
      new Set(['quest', 'item', 'any', 'manual', 'all', 'skill', 'diary', 'kc', 'slayerTask', 'combat']),
    );
  });

  it('no string of a row holds markup', () => {
    const strings = (value) => (typeof value === 'string' ? [value] : value !== null && typeof value === 'object' ? Object.values(value).flatMap(strings) : []);
    const all97 = strings(bossRows());

    expect(all97.length).toBeGreaterThan(400);
    expect(all97.filter((text) => /\[\[|\]\]|\{\{|\}\}|<|\n/.test(text) || text !== text.trim() || text === '')).toEqual([]);
    // A section joins its headings with " > "; no other string holds that sign.
    expect(all97.filter((text) => text.includes('>')).every((text) => text.startsWith('List of bosses > '))).toBe(true);
  });

  it('reads the same rows twice, and none for a text without a table or for no text', () => {
    expect(parseBossPage(pageWith('{{plink|Spade}}'))).toEqual(parseBossPage(pageWith('{{plink|Spade}}')));
    expect(read('{{plink|Spade}}')).toEqual({ names: ['Test boss'], section: 'List of bosses', lines: ['Spade'], hard: [item('Spade')], image: 'Test boss.png', locations: [] });
    expect(['', 'The list moved to another page.', undefined, null, 7].map(parseBossPage)).toEqual([[], [], [], [], []]);
  });
});

// One row of the saved page as it is written there, from its first cell to the separator after
// it, in a table with the header of the table it stands in. edit: what is done to the row's text.
function cutRow(firstCell, edit = (text) => text) {
  const page = bossWikitext();
  const at = page.indexOf(`\n${firstCell}\n`);
  if (at === -1 || page.indexOf(`\n${firstCell}\n`, at + 1) !== -1) throw new Error(`the Boss page has not one row "${firstCell}"`);
  const table = page.lastIndexOf('\n{|', at);
  const header = page.slice(table + 1, page.indexOf('\n|-', table));
  const ends = ['\n|-', '\n|}'].map((mark) => page.indexOf(mark, at + 1)).filter((end) => end !== -1);
  const row = page.slice(at + 1, Math.min(...ends));
  return `==List of bosses==\n${header}\n|-\n${edit(row)}\n|}`;
}
const imageOf = (firstCell, edit) => parseBossPage(cutRow(firstCell, edit)).map((entry) => [entry.names, entry.image]);

describe('bossPage: the picture of a row', () => {
  it('is the file of the picture in the second cell under "Boss", without its options', () => {
    const vorkath = cutRow('|[[Vorkath]]');

    // The row as the saved page has it: the picture, and another one among the attack styles.
    expect(vorkath).toContain('|[[File:Vorkath.png|center|190x190px]]\n');
    expect(vorkath).toContain('[[File:Fire Surge.png]] [[Dragonfire]] (long-ranged)');
    expect(imageOf('|[[Vorkath]]')).toEqual([[['Vorkath'], 'Vorkath.png']]);
  });

  it('keeps the name of the file as it is, with its spaces and the version in brackets', () => {
    expect(imageOf('|[[Phantom Muspah]]')).toEqual([[['Phantom Muspah'], 'Phantom Muspah (ranged).png']]);
    expect(imageOf('|[[Zulrah]]')).toEqual([[['Zulrah'], 'Zulrah (serpentine).png']]);
    expect(imageOf("|[[Tumeken's Warden]]")).toEqual([[["Tumeken's Warden"], "Tumeken's Warden (level-489).png"]]);
    // The options may stand in any order; the wiki reads an underscore as a space.
    expect(cutRow('|[[Akkha]]')).toContain('|[[File:Akkha.png|150x150px|center]]');
    expect(imageOf('|[[Akkha]]')).toEqual([[['Akkha'], 'Akkha.png']]);
    expect(cutRow('|[[Gemstone Crab]]')).toContain('|[[File:Gemstone_Crab.png|center|150x150px]]');
    expect(imageOf('|[[Gemstone Crab]]')).toEqual([[['Gemstone Crab'], 'Gemstone Crab.png']]);
  });

  it('reads a picture under the old namespace "Image:" as well, in any case', () => {
    const named = (link) => (text) => text.replace('[[File:Vorkath.png|center|190x190px]]', link);

    expect(imageOf('|[[Vorkath]]', named('[[Image:Foo.png|center|190x190px]]'))).toEqual([[['Vorkath'], 'Foo.png']]);
    expect(imageOf('|[[Vorkath]]', named('[[image: Foo_bar.png]]'))).toEqual([[['Vorkath'], 'Foo bar.png']]);
    expect(imageOf('|[[Vorkath]]', named('[[FILE:Foo.png|150px]]'))).toEqual([[['Vorkath'], 'Foo.png']]);
  });

  it('a Barrows brother has a row and a picture of his own', () => {
    expect(imageOf('|[[Ahrim the Blighted]]')).toEqual([[['Ahrim the Blighted'], 'Ahrim the Blighted.png']]);
    expect(imageOf('|[[Verac the Defiled]]')).toEqual([[['Verac the Defiled'], 'Verac the Defiled.png']]);
  });

  it('a row of a group with several pictures takes the first', () => {
    expect(cutRow('|[[Royal Titans]]')).toContain('|[[File:Branda the Fire Queen.png|center|150x150px]]<br/>[[File:Eldric the Ice King.png|center|150x150px]]');
    expect(imageOf('|[[Royal Titans]]')).toEqual([[['Royal Titans'], 'Branda the Fire Queen.png']]);
    expect(imageOf('|[[Grotesque Guardians]]')).toEqual([[['Grotesque Guardians'], 'Dusk.png']]);
    // A row that names two bosses has the one picture the page shows, which is of the first.
    expect(imageOf("|[[Calvar'ion]] &<br/>[[Vet'ion]]")).toEqual([[["Calvar'ion", "Vet'ion"], "Calvar'ion.png"]]);
  });

  it('a row without a picture has none', () => {
    // Vorkath's row with its picture cell left empty: the picture among the attack styles is
    // no picture of the boss.
    const empty = (text) => text.replace('|[[File:Vorkath.png|center|190x190px]]', '|');
    expect(cutRow('|[[Vorkath]]', empty)).toContain('\n|\n');
    expect(imageOf('|[[Vorkath]]', empty)).toEqual([[['Vorkath'], null]]);
    // A picture cell with text only, and a table whose first header spans one column.
    expect(imageOf('|[[Vorkath]]', (text) => text.replace('[[File:Vorkath.png|center|190x190px]]', 'No picture yet'))).toEqual([[['Vorkath'], null]]);
    // A leading colon makes it a link to the page of the file, which the wiki shows as text.
    for (const link of ['[[:File:Vorkath.png|center|190x190px]]', '[[:File:Vorkath.png]]', '[[ :Image:Vorkath.png|the render]]']) {
      expect(imageOf('|[[Vorkath]]', (text) => text.replace('[[File:Vorkath.png|center|190x190px]]', link)), link).toEqual([[['Vorkath'], null]]);
    }
    const oneColumn = cutRow('|[[Vorkath]]').replace('!colspan=2 |Boss', '!Boss\n!Picture');
    expect(parseBossPage(oneColumn).map((entry) => entry.image)).toEqual([null]);
    // The separators before a table end name nobody and show nothing.
    expect(bossRows().filter((entry) => entry.names.length === 0).map((entry) => entry.image)).toEqual([null, null]);
  });

  it('every row of the saved page that names a boss has a picture, and no picture names a boss', () => {
    const named = bossRows().filter((entry) => entry.names.length > 0);

    expect(named).toHaveLength(95);
    expect(named.filter((entry) => entry.image === null)).toEqual([]);
    expect(named.every((entry) => /^[^:|[\]{}]+\.(?:png|gif)$/.test(entry.image))).toBe(true);
    expect(row('Wintertodt').image).toBe('Howling Snow Storm.gif');
  });
});

describe('bossPage: one line', () => {
  it('a combat level is a requirement unless its footnote is the one that waives it', () => {
    const combat75 = [{ t: 'combat', level: 75 }];
    const waiver = 'Combat level requirements can be ignored by Slayer masters when assigning tasks if requested.';

    expect(hardOf('{{SCP|Combat|75|link=yes}}')).toEqual(combat75);
    // The footnote by its name, written out or repeated, and by what it says.
    expect(hardOf('{{SCP|Combat|75|link=yes}}{{efn|name=ignore-combat}}')).toEqual([]);
    expect(hardOf(`{{SCP|Combat|75|link=yes}}{{efn|name=ignore-combat|${waiver}}}`)).toEqual([]);
    expect(hardOf('{{SCP|Combat|75}}{{Efn|name = "Ignore-Combat"}}')).toEqual([]);
    expect(hardOf(`{{SCP|Combat|75}}{{efn|${waiver}}}`)).toEqual([]);
    expect(hardOf('{{SCP|Combat|75}}{{efn|This level [[Slayer master|can be ignored]] on request.}}')).toEqual([]);
    // The same footnote written as a tag.
    expect(hardOf('{{SCP|Combat|75}}<ref>Can be ignored.</ref>')).toEqual([]);
    expect(hardOf('{{SCP|Combat|75}}<ref name="ignore-combat" />')).toEqual([]);
    expect(hardOf("{{SCP|Combat|75}}<ref name='ignore-combat'/>")).toEqual([]);
    expect(hardOf('{{SCP|Combat|75}}<ref name=ignore-combat></ref>')).toEqual([]);
    expect(read('{{SCP|Combat|75}}<ref>Can be ignored.</ref>').lines).toEqual(['Combat 75']);

    // Any other footnote leaves the level a requirement: who assigns the task, a remark, a name alone.
    expect(hardOf('{{SCP|Combat|75|link=yes}}{{efn|[[Konar quo Maten]] is the only Slayer master that can assign Hydras as a task.}}')).toEqual(combat75);
    expect(hardOf('{{SCP|Combat|75}}{{efn|name=Solo Moons}}')).toEqual(combat75);
    expect(hardOf('{{SCP|Combat|75}}{{efn|name=not-ignore-combat}}')).toEqual(combat75);
    expect(hardOf('{{SCP|Combat|75}}<ref name="ignore" />')).toEqual(combat75);
    expect(hardOf('{{SCP|Combat|75}}<ref>Only [[Konar quo Maten|Konar]] assigns it {{citation needed|date=2026}}.</ref>')).toEqual(combat75);
    expect(hardOf('{{SCP|Combat|75}}<ref group="n" />')).toEqual(combat75);
    // The footnote is no part of the line either way.
    expect(read('{{SCP|Combat|75}}{{efn|Only Konar assigns it.}}').lines).toEqual(['Combat 75']);
    expect(read('{{SCP|Combat|75}}<ref>Only Konar assigns it.</ref>').lines).toEqual(['Combat 75']);
    // A waiver on another line says nothing of this one.
    expect(hardOf('{{plink|Spade}}{{efn|name=ignore-combat}}<br/>{{SCP|Combat|75}}')).toEqual([item('Spade'), ...combat75]);
  });

  it('a footnote that is written out once waives wherever it is repeated by its name', () => {
    // Two rows of one page: one writes the footnote out under a name of its own, the other
    // repeats it. "ignore-combat" is the name the wiki gives it today; what the note says counts.
    const page = (first, second) => [
      '==List of bosses==',
      '{| class="wikitable"',
      '!Boss',
      '!Requirements',
      '|-',
      '|[[First boss]]',
      `|${first}`,
      '|-',
      '|[[Second boss]]',
      `|${second}`,
      '|}',
    ].join('\n');
    const hardOfBoth = (first, second) => parseBossPage(page(first, second)).map((entry) => entry.hard);

    expect(hardOfBoth(
      '{{SCP|Combat|60}}{{efn|name=waived|Combat level requirements can be ignored by Slayer masters if requested.}}',
      '{{SCP|Combat|85}}{{efn|name=waived}}',
    )).toEqual([[], []]);
    expect(hardOfBoth(
      '{{SCP|Combat|60}}<ref name="waived">Combat level requirements can be ignored.</ref>',
      '{{SCP|Combat|85}}<ref name="waived" />',
    )).toEqual([[], []]);
    // The row that repeats it may stand first.
    expect(hardOfBoth(
      '{{SCP|Combat|60}}<ref name="waived" />',
      '{{SCP|Combat|85}}<ref name="waived">Combat level requirements can be ignored.</ref>',
    )).toEqual([[], []]);
    // A name whose footnote says something else waives nothing.
    expect(hardOfBoth(
      '{{SCP|Combat|60}}{{efn|name=konar|Only Konar assigns the task.}}',
      '{{SCP|Combat|85}}{{efn|name=konar}}',
    )).toEqual([[{ t: 'combat', level: 60 }], [{ t: 'combat', level: 85 }]]);
  });

  it('a level is a whole number, with or without "+"', () => {
    expect(hardOf('{{SCP|Agility|70+}}')).toEqual([skill('agility', 70)]);
    expect(hardOf('{{SCP|Runecraft|1}}')).toEqual([skill('runecraft', 1)]);
    // Not a level, not a skill, or more than the level on the line.
    expect(hardOf('{{SCP|Agility|high}}')).toEqual([manual('SCP Agility high')]);
    expect(hardOf('{{SCP|Total|1500}}')).toEqual([manual('Total 1500')]);
    expect(hardOf('{{SCP|Magic|35}} for [[Wind Bolt]]')).toEqual([manual('Magic 35 for Wind Bolt')]);
  });

  it('a quest started far enough, and a quest with any other remark', () => {
    expect(hardOf('{{SCP|Quest}} [[Fairytale II - Cure a Queen|Fairytale II]] (partially)')).toEqual([quest('Fairytale II - Cure a Queen', 'started')]);
    expect(hardOf('{{SCP|Quest}} [[A]] or {{SCP|Quest}} [[B]] or {{SCP|Quest}} [[C]] (partially)')).toEqual([
      any(quest('A'), quest('B'), quest('C', 'started')),
    ]);
    expect(hardOf('{{SCP|Quest}} [[A]] (after the cutscene)')).toEqual([manual('A (after the cutscene)')]);
    // One of the two is no quest line, so the line is not read as two.
    expect(hardOf('{{SCP|Quest}} [[A]] or 50 [[quest points]]')).toEqual([manual('A or 50 quest points')]);
  });

  it('a diary is read from the label, else it is manual', () => {
    expect(hardOf('{{SCP|diary}} [[Kourend & Kebos Diary|Elite Kourend & Kebos Diary]]')).toEqual([diary('Kourend & Kebos', 'elite')]);
    expect(hardOf('{{SCP|Diary}} [[Wilderness Diary|medium Wilderness Diary]]')).toEqual([diary('Wilderness', 'medium')]);
    // No label, so no tier in front.
    expect(hardOf('{{SCP|diary}} [[Wilderness Hard Diary]]')).toEqual([manual('Wilderness Hard Diary')]);
    expect(hardOf('{{SCP|diary}} [[Desert Diary|Hard Desert Diary]] (for the shortcut)')).toEqual([manual('Hard Desert Diary (for the shortcut)')]);
  });

  it('an item takes "(x2)" and "(first time only)" and no other remark', () => {
    expect(hardOf('{{plink|Rope}} (x2)')).toEqual([item('Rope')]);
    expect(hardOf('{{Plink|Rope|pic=Rope (x2)|txt=Ropes}}')).toEqual([item('Rope')]);
    expect(hardOf('{{plink|Rope}} (first time only) (x2)')).toEqual([firstTime('Rope')]);
    expect(hardOf("{{plink|Slepey tablet}} (Phosani's only)")).toEqual([manual("Slepey tablet (Phosani's only)")]);
    expect(hardOf('{{plink|Rope}} or {{plink|Knife}}')).toEqual([manual('Rope or Knife')]);
  });

  it('a Slayer task names one monster or several', () => {
    expect(hardOf('[[Gryphon]] Slayer task')).toEqual([slayerTask('Gryphon')]);
    expect(hardOf('[[Hellhound|Hellhounds]], [[Cerberus]] or [[Boss Slayer|boss]] slayer task')).toEqual([slayerTask('Hellhound', 'Cerberus', 'Boss Slayer')]);
    expect(hardOf('[[Gryphon]] Slayer task (from [[Steve]])')).toEqual([manual('Gryphon Slayer task (from Steve)')]);
    expect(hardOf('A Slayer task')).toEqual([manual('A Slayer task')]);
  });

  it('anything else is manual, in the words a reader sees', () => {
    expect(hardOf('Level 3 [[Agility]] shortcut')).toEqual([manual('Level 3 Agility shortcut')]);
    expect(hardOf('{{Coins|100000}}')).toEqual([manual('Coins 100000')]);
    // A line that shows a reader nothing still asks for something: it is named by what it is written with.
    expect(hardOf('{{SCP|Quest}}')).toEqual([manual('SCP Quest')]);
    expect(hardOf('<script>alert(1)</script> [[x|<b>y</b>]]')).toEqual([manual('alert(1) y')]);
  });

  it('what is in a comment is not read', () => {
    expect(hardOf('{{plink|Spade}}<!-- <br/>{{plink|Old key}} -->')).toEqual([item('Spade')]);
  });
});

describe('bossPage: lines of one cell', () => {
  it('a line break is written in several ways', () => {
    expect(hardOf('{{plink|A}}<br>{{plink|B}}<BR />{{plink|C}}<br/>{{plink|D}}<br clear="all">{{plink|E}}</br>{{plink|F}}')).toEqual(
      ['A', 'B', 'C', 'D', 'E', 'F'].map(item),
    );
  });

  it('a line break inside a footnote cuts no line', () => {
    expect(read('{{plink|A}}{{efn|One line.<br/>Another.}}<br/>{{plink|B}}')).toMatchObject({ lines: ['A', 'B'], hard: [item('A'), item('B')] });
  });

  it('empty lines and footnotes alone are no lines', () => {
    expect(read('<br/> <br/>{{efn|A remark.}}<br/>{{plink|A}}<br/>')).toMatchObject({ lines: ['A'], hard: [item('A')] });
    // Markup that shows a reader nothing is an empty line as well, also next to a joining word.
    expect(read("&nbsp;<br/><small></small><br/>{{plink|A}}<br/>'''' or<br/>{{plink|B}}")).toMatchObject({
      lines: ['A', 'or', 'B'],
      hard: [any(item('A'), item('B'))],
    });
    expect(read('')).toMatchObject({ lines: [], hard: [] });
    expect(read('{{NA}}{{efn|Nothing is needed.}}')).toMatchObject({ lines: [], hard: [] });
  });

  it('lines joined by "and" alone are requirements of their own', () => {
    expect(hardOf('{{plink|A}} and<br/>{{plink|B}}, and<br/>{{SCP|Agility|70}}')).toEqual([item('A'), item('B'), skill('agility', 70)]);
  });

  it('a group ends with the first line that joins nothing', () => {
    expect(hardOf('{{plink|A}} or<br/>{{plink|B}}<br/>{{plink|C}} OR<br/>{{plink|D}} and<br/>{{plink|E}}')).toEqual([
      any(item('A'), item('B')),
      any(item('C'), all(item('D'), item('E'))),
    ]);
  });

  it('a word at the end of the last line joins nothing', () => {
    expect(hardOf('{{plink|A}} or')).toEqual([item('A')]);
    expect(hardOf('{{plink|A}} or<br/>{{plink|B}} or<br/>')).toEqual([any(item('A'), item('B'))]);
  });

  it('a word that only ends like one joins nothing', () => {
    expect(hardOf('Full armor<br/>{{plink|A}}')).toEqual([manual('Full armor'), item('A')]);
    expect(hardOf('A helping hand<br/>{{plink|A}}')).toEqual([manual('A helping hand'), item('A')]);
  });

  it('a joining word at the start of a line joins it to the line before', () => {
    expect(read('{{plink|A}}<br/>or {{plink|B}}<br/>Or, {{SCP|Agility|70}}')).toMatchObject({
      lines: ['A', 'or B', 'Or, Agility 70'],
      hard: [any(item('A'), item('B'), skill('agility', 70))],
    });
    expect(hardOf('{{plink|A}}<br/>and {{plink|B}}<br/>or{{plink|C}}')).toEqual([any(all(item('A'), item('B')), item('C'))]);
    // On a line of its own, and written at the end of one line and at the start of the next.
    expect(read('{{plink|A}}<br/>or<br/>{{plink|B}}')).toMatchObject({ lines: ['A', 'or', 'B'], hard: [any(item('A'), item('B'))] });
    expect(hardOf('{{plink|A}} or<br/>or {{plink|B}}')).toEqual([any(item('A'), item('B'))]);
    // The first line has no line before it, and "Orb" is no joining word.
    expect(hardOf('or {{plink|A}}')).toEqual([item('A')]);
    expect(hardOf('{{plink|A}}<br/>Orb of light')).toEqual([item('A'), manual('Orb of light')]);
  });

  it('a way that asks for nothing settles its group', () => {
    // The combat level can be waived, so either way in asks for nothing that could lock the boss.
    expect(hardOf('{{SCP|Combat|60}}{{efn|name=ignore-combat}} or<br/>{{plink|A}}')).toEqual([]);
    // Next to "and" the waived line just falls away.
    expect(hardOf('{{SCP|Combat|60}}{{efn|name=ignore-combat}} and<br/>{{plink|A}} or<br/>{{plink|B}}')).toEqual([any(item('A'), item('B'))]);
  });

  it('the Requirements column is found by its header, however that is written', () => {
    expect(parseBossPage(pageWith('{{plink|A}}', " '''requirements''' "))[0].hard).toEqual([item('A')]);
    expect(parseBossPage(pageWith('{{plink|A}}', 'Collection log'))[0]).toMatchObject({ lines: [], hard: [] });
  });
});

describe('bossPage: locations', () => {
  const place = (page, label = page, of = null) => ({ page, label, for: of });
  // A page with one table of two bosses, whose Location cell is written as given.
  const locationsOf = (cell, header = 'Location') => parseBossPage([
    '==List of bosses==',
    '{| class="wikitable"',
    `!Boss !! ${header}`,
    '|-',
    "|[[Calvar'ion]] &<br/>[[Vet'ion]]",
    `|${cell}`,
    '|}',
  ].join('\n'))[0].locations;

  it('Barrows is the place of the six brothers', () => {
    const brothers = ['Ahrim the Blighted', 'Karil the Tainted', 'Dharok the Wretched', 'Guthan the Infested', 'Torag the Corrupted', 'Verac the Defiled'];

    for (const name of brothers) expect(row(name).locations, name).toEqual([place('Barrows')]);
    expect(row('Vorkath').locations).toEqual([place('Ungael')]);
    // Two bosses of one row share its place.
    expect(row("Phosani's Nightmare").locations).toEqual([place('Sisterhood Sanctuary')]);
  });

  it('"Varrock Sewers (Optionally instanced)" is the label, Varrock Sewers the page', () => {
    // A line without a link below a line with one is its remark.
    expect(row('Scurrius').locations).toEqual([place('Varrock Sewers', 'Varrock Sewers (Optionally instanced)')]);
    expect(row('Nex').locations).toEqual([place('God Wars Dungeon', 'God Wars Dungeon (Publicly instanced)')]);
    // Words around the link, a link with a label, and an empty line after a break.
    expect(row('Chaos Fanatic').locations).toEqual([place('Lava Maze', 'West of the Lava Maze')]);
    expect(row('Crazy archaeologist').locations).toEqual([place('Ruins (west)', 'Dareeyak ruins')]);
    expect(row('Hespori').locations).toEqual([place('Farming Guild', 'The Farming Guild')]);
    expect(row('Araxxor').locations).toEqual([place('Morytania Spider Cave')]);
    // The first link is the page; the label is all the line shows.
    expect(row('The Mimic').locations).toEqual([place('Watson', "Watson's house in Hosidius")]);
  });

  it("Skeletal Tomb is Calvar'ion's and Vet'ion's Rest Vet'ion's", () => {
    expect(row("Calvar'ion").locations).toEqual([
      place('Skeletal Tomb', "Skeletal Tomb (Calvar'ion, with Wilderness Hard Diary)", ["Calvar'ion"]),
      place("Vet'ion's Rest", "Vet'ion's Rest (Vet'ion, with Wilderness Medium Diary)", ["Vet'ion"]),
    ]);
    expect(row('Callisto').locations.map((line) => line.for)).toEqual([['Artio'], ['Callisto']]);
    // A name inside a longer word is not named; one in no parenthesis neither.
    expect(locationsOf("[[Skeletal Tomb]] (Calvar'ionic)<br/>[[Vet'ion's Rest]]")).toEqual([
      place('Skeletal Tomb', "Skeletal Tomb (Calvar'ionic)"), place("Vet'ion's Rest"),
    ]);
    expect(locationsOf("[[Vet'ion's Rest]] (both: VET'ION and Calvar'ion)")).toEqual([
      place("Vet'ion's Rest", "Vet'ion's Rest (both: VET'ION and Calvar'ion)", ["Calvar'ion", "Vet'ion"]),
    ]);
  });

  it('a minigame boss takes its Minigame cell', () => {
    expect(row('Sol Heredit').locations).toEqual([place('Fortis Colosseum')]);
    // The icon shows nothing; the "s" behind the link is part of the label.
    expect(row('TzTok-Jad').locations).toEqual([place('TzHaar Fight Cave', 'TzHaar Fight Caves')]);
    expect(row('Corrupted Hunllef').locations).toEqual([place('The Corrupted Gauntlet')]);
    expect(locationsOf('{{SCP|minigame}} [[Tempoross Cove]]', " '''Minigame''' ")).toEqual([place('Tempoross Cove')]);
  });

  it('a raid has no location', () => {
    for (const name of ['Great Olm', 'Verzik Vitur', "Elidinis' Warden", 'Durial321']) expect(row(name).locations, name).toEqual([]);
    // 25 + 9 + 13 + 4 + 3 + 8 + 5 + 3 rows of the eight tables with the column, and in them the
    // two rows that name nobody have no place.
    const placed = bossRows().filter((entry) => entry.locations.length > 0);
    expect(placed).toHaveLength(70);
    expect(bossRows().filter((entry) => entry.names.length > 0 && entry.locations.length === 0)).toHaveLength(25);
    // A location of a row of another column header is none.
    expect(locationsOf('[[Barrows]]', 'Region')).toEqual([]);
  });

  it('every other field is as before', () => {
    expect(row('Vorkath')).toEqual({ names: ['Vorkath'], section: 'List of bosses > Instanced bosses', lines: ['Dragon Slayer II'], hard: [quest('Dragon Slayer II')], image: row('Vorkath').image, locations: [place('Ungael')] });
    // Footnotes are no part of a label.
    expect(locationsOf('[[Barrows]]<ref>Under the hills.</ref>{{efn|A note}}')).toEqual([place('Barrows')]);
    expect(locationsOf('')).toEqual([]);
  });
});

describe('scpOf', () => {
  const of = (text) => scpOf(topLevel(text)[0]);

  it('reads what the icon stands for and the level behind it', () => {
    expect(of('{{SCP|Ranged|70|link=yes}}')).toEqual({ what: 'ranged', level: 70 });
    expect(of('{{SCP|Slayer|87+}}')).toEqual({ what: 'slayer', level: 87 });
    expect(of('{{SCP|Quest}}')).toEqual({ what: 'quest', level: null });
    expect(of('{{SCP|Magic|link=yes}}')).toEqual({ what: 'magic', level: null });
    expect(of('{{SCP|Agility|1,000}}')).toEqual({ what: 'agility', level: null });
  });

  it('is null for anything else', () => {
    expect([of('{{plink|Rope}}'), of('[[Ranged]]'), of('Ranged 70'), scpOf(undefined), scpOf(null)]).toEqual([null, null, null, null, null]);
  });
});
