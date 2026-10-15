// The places of a Slayer task and of a monster (Getting there, D12, D14 to D16): the rows of a
// task page's location tables, the LocLines of a monster page, the access a note states, and
// the key a place is kept under. Page cases run on whole pages of test/fixtures/travel and of
// test/fixtures/slayer.
import { describe, expect, it } from 'vitest';
import { isUnlockId } from '../../../src/shared/account.js';
import { accessOf, goneOf, notInGameOf, parseLocLines, parseLocationTables, placeKey } from '../../../src/shared/travel/places.js';
import { bossRows, questNames, taskPages } from '../setup/data.js';
import { STRATEGY_TITLES, TASK_TITLES, travelText } from './data.js';

const quest = (name, state = 'completed') => ({ t: 'quest', quest: name, state });
const skill = (name, level) => ({ t: 'skill', skill: name, level });

// The rows of a fixture page, read with the saved quests.
const rowsOf = (title, monsterPages = []) => parseLocationTables(travelText(title), { monsterPages, quests: questNames() });
const byLabel = (rows, label) => {
  const found = rows.filter((row) => row.label === label);
  if (found.length !== 1) throw new Error(`${found.length} rows are labelled "${label}"`);
  return found[0];
};
// A task page with one location table of the given rows, under "Location comparison".
const tableOf = (rows, { heading = 'Location comparison', headers = ['Location', 'Map', 'Amount', 'Multicombat', 'Cannonable', 'Safespottable', 'Notes'] } = {}) => [
  `== ${heading} ==`,
  '{| class="wikitable"',
  ...headers.map((header) => `!${header}`),
  ...rows.flatMap((cells) => ['|-', ...cells.map((cell) => `|${cell}`)]),
  '|}',
].join('\n');
const read = (rows, options, monsterPages = []) => parseLocationTables(tableOf(rows, options), { monsterPages });

describe('parseLocationTables', () => {
  it('Hellhounds has 11 rows, and "Wilderness (Level 49-55), near the Resource Area" is the label of the page Resource Area', () => {
    const rows = rowsOf('Slayer task/Hellhounds');

    expect(rows).toHaveLength(11);
    expect(rows.map((row) => row.page)).toEqual([
      "Buccaneers' Laboratory", 'Catacombs of Kourend', 'Charred Dungeon', 'God Wars Dungeon', 'Karuulm Slayer Dungeon',
      'Stronghold Slayer Dungeon', 'Taverley Dungeon', 'Witchaven Dungeon', 'Resource Area', 'Wilderness Slayer Cave', "Vet'ion",
    ]);
    expect(rows[8]).toMatchObject({ page: 'Resource Area', label: 'Wilderness (Level 49-55), near the Resource Area', heading: null, monsters: null });
    expect(rows[10].label).toBe("Wilderness (Level 31-35), near Vet'ion");
    expect(Object.keys(rows[0])).toEqual(['page', 'label', 'heading', 'monsters', 'facts', 'access', 'notes']);
    expect(rows[0].facts).toEqual({ amount: '5', multicombat: true, cannon: true, safespot: false });
    // "Requires 76 Sailing to access the Island." is read; the rowboat and the cannon are advice.
    expect(rows[0]).toMatchObject({ access: skill('sailing', 76), notes: [] });
    // "Requires 60 Sailing to access. Discouraged due to few spawns." is two sentences: not read.
    expect(rows[2]).toMatchObject({ access: null, notes: ['Requires 60 Sailing to access. Discouraged due to few spawns.'] });
    expect(rows[7].notes).toEqual(['A short puzzle is required to access the Hellhounds area for the first time.']);
    expect(rows[5]).toMatchObject({ access: null, notes: [] });
  });

  it('a location cell without a link keeps its label and has no page', () => {
    const rows = read([
      ['Wilderness (Level 31-35), {{FloorNumber|uk=0}}', '{{NA}}', '4', '{{Yes}}', '{{Yes}}', '{{No}}', ''],
      ['[[File:Lair.png|50px]]', '', '2', '', '', '', ''],
      ['[[Fremennik Slayer Cave]] ({{Fairycode|ajr}})', '', '13', '', '', '', ''],
    ]);

    expect(rows.map((row) => [row.page, row.label])).toEqual([
      [null, 'Wilderness (Level 31-35),'],
      // A row whose cell shows nothing is no place.
      ['Fremennik Slayer Cave', 'Fremennik Slayer Cave (AJR)'],
    ]);
    // Brackets around a template that shows nothing are dropped; around a code they stay.
    expect(read([['[[Slayer Tower]] ({{FloorNumber|uk=1}})', '', '', '', '', '', '']])[0].label).toBe('Slayer Tower');
    // A link with a section names the page.
    expect(read([['[[God Wars Dungeon#Zamorak|Zamorak\'s fortress]]', '', '', '', '', '', '']])[0]).toMatchObject({ page: 'God Wars Dungeon', label: "Zamorak's fortress" });
  });

  it("the Basilisks' prison rows need The Fremennik Exiles", () => {
    const rows = parseLocationTables(taskPages().find((page) => page.title === 'Slayer task/Basilisks').content, { monsterPages: ['Basilisk', 'Basilisk Knight'], quests: questNames() });

    expect(rows.map((row) => [row.label, row.access])).toEqual([
      ['Fremennik Slayer Dungeon', null],
      ["Jormungand's Prison eastern rooms", quest('The Fremennik Exiles')],
      ["Jormungand's Prison southern rooms", quest('The Fremennik Exiles')],
    ]);
    expect(rows[1].page).toBe("Jormungand's Prison");
    // The amount's link and the map's pin titles name the monster of each row.
    expect(rows.map((row) => row.monsters)).toEqual([['Basilisk'], ['Basilisk'], ['Basilisk Knight']]);
    // A footnote behind {{Yes}} is no part of it.
    expect(rows[2].facts).toEqual({ amount: '20 Basilisk Knights', multicombat: false, cannon: false, safespot: true });
  });

  it("rows under a monster's heading are that monster's", () => {
    const rows = rowsOf('Slayer task/Lizardmen', ['Lizardman', 'Lizardman brute', 'Lizardman shaman']);

    // 7 rows under "Lizardman", 7 under "Lizardman Brute", 3 under "Lizardman Shaman"; the empty row
    // before the last table's end is none.
    expect(rows).toHaveLength(17);
    expect(rows.map((row) => row.heading)).toEqual([...Array(7).fill('Lizardman'), ...Array(7).fill('Lizardman Brute'), ...Array(3).fill('Lizardman Shaman')]);
    expect(rows.map((row) => row.monsters)).toEqual([...Array(7).fill(['Lizardman']), ...Array(7).fill(['Lizardman brute']), ...Array(3).fill(['Lizardman shaman'])]);
    // A map template over many lines is one cell: the columns behind it stand where they belong.
    expect(rows[0]).toMatchObject({ page: "Shayziens' Wall", facts: { amount: '16', multicombat: true, cannon: false, safespot: false } });
    expect(rows[16].label).toBe('Lizardman Temple, beneath Molch');
    // A heading that names no monster page of the task is a heading and no monster.
    expect(read([['[[Kebos Swamp]]', '', '7', '', '', '', '']], { heading: 'Location comparison' }, ['Lizardman'])[0]).toMatchObject({ heading: null, monsters: null });
    const kalphites = rowsOf('Slayer task/Kalphites', ['Kalphite Worker', 'Kalphite Soldier', 'Kalphite Guardian', 'Kalphite Queen']);
    expect(kalphites.map((row) => [row.label, row.facts.amount])).toEqual([['Kalphite Lair', '13 Workers 7 Soldiers 4 Guardians 1 Queen'], ['Kalphite Cave', '18 Workers 20 Soldiers 5 Guardians']]);
  });

  it("a row whose amount links a monster page is that monster's", () => {
    const blue = parseLocationTables(taskPages().find((page) => page.title === 'Slayer task/Blue dragons').content, {
      monsterPages: ['Blue dragon', 'Baby blue dragon', 'Brutal blue dragon'],
      quests: questNames(),
    });

    // "2 [[Brutal blue dragon|Brutals]]", and the pins of the map are titled "Brutal blue dragon".
    expect(byLabel(blue, 'Catacombs of Kourend').monsters).toEqual(['Brutal blue dragon']);
    // The pins name both kinds of dragon.
    expect(byLabel(blue, 'Isle of Souls Dungeon').monsters).toEqual(['Blue dragon', 'Baby blue dragon']);
    // A final "s" counts for nothing, and neither does the case.
    expect(read([['[[Taverley Dungeon]]', '', '3 [[blue dragons]]', '', '', '', '']], {}, ['Blue dragon'])[0].monsters).toEqual(['Blue dragon']);
    // The location cell's own link names a place, not a monster.
    expect(read([['[[Blue dragon]] lair', '', '3', '', '', '', '']], {}, ['Blue dragon'])[0].monsters).toBeNull();
  });

  it('a link in the Notes cell ties no row to a monster', () => {
    // Gargoyles: the roof of the Slayer Tower is the Grotesque Guardians' arena, "a brittle key,
    // a drop from regular [[gargoyle]]s": a word about a key, not a place of the gargoyles.
    const roof = ['[[Slayer Tower]] (roof)', '', '2', '', '', '', 'Requires a brittle key, a drop from regular [[gargoyle]]s.'];
    expect(read([roof], {}, ['Gargoyle'])[0].monsters).toBeNull();
    // The amount still ties a row (the map's pins and the heading as in the tests above).
    expect(read([['[[Slayer Tower]] (basement)', '', '12 [[gargoyle]]s', '', '', '', '']], {}, ['Gargoyle'])[0].monsters).toEqual(['Gargoyle']);
  });

  it('Yes and No are true and false, anything else null', () => {
    const facts = (cells) => read([['[[Taverley Dungeon]]', '', ...cells, '']])[0].facts;

    expect(facts(['5', '{{Yes}}', '{{no}}', 'Yes'])).toEqual({ amount: '5', multicombat: true, cannon: false, safespot: true });
    expect(facts(['', '{{Maybe}}', '{{NA|Unknown}}', '{{Yes}}/No'])).toEqual({ amount: null, multicombat: null, cannon: null, safespot: null });
    expect(facts(['4', '{{No}}{{efn|name=cannonable|Kurask are immune}}', '', '{{Yes}}<ref>Only north.</ref>'])).toEqual({ amount: '4', multicombat: false, cannon: null, safespot: true });
    // Without the columns nothing is known.
    expect(read([['[[Taverley Dungeon]]', 'x']], { headers: ['Location', 'Safespot'] })[0].facts).toEqual({ amount: null, multicombat: null, cannon: null, safespot: null });
    expect(read([['[[Taverley Dungeon]]', '9']], { headers: ['Location', 'Spawns'] })[0].facts).toEqual({ amount: '9', multicombat: null, cannon: null, safespot: null });
  });

  it('a label is at most 120 characters', () => {
    const words = Array.from({ length: 40 }, (_, i) => `place${i}`).join(' ');
    const [row] = read([[`[[Long Dungeon]] ${words}`, '', '', '', '', '', '']]);

    expect(row.label.length).toBeLessThanOrEqual(120);
    expect(row.label).toMatch(/^Long Dungeon place0 place1 .*…$/);
    expect(row.page).toBe('Long Dungeon');
  });

  it('the access-like lines of a note that are not read are the row\'s notes', () => {
    const blue = parseLocationTables(taskPages().find((page) => page.title === 'Slayer task/Blue dragons').content, { monsterPages: [], quests: questNames() });

    // "Blue dragons can only be killed here while on a Slayer task." is no access line.
    expect(byLabel(blue, 'Taverley Dungeon (upper level)')).toMatchObject({ page: 'Taverley Dungeon', access: null, notes: ['Requires level 70 Agility for a shortcut or a dusty key'] });
    expect(byLabel(blue, 'Taverley Dungeon').notes[0]).toBe('Requires dusty key or level 70 Agility.');
    expect(byLabel(blue, 'Corsair Cove Dungeon (Myths\' Guild Dungeon)').access).toEqual(quest('Dragon Slayer II'));
    expect(byLabel(blue, 'Ruins of Tapoyauik').notes[0]).toBe('Can be accessed after completing The Heart of Darkness.');
    // A table outside the headings of a location list is none: Pyrefiends' Safespots has none, Bloodveld's would.
    expect(parseLocationTables(tableOf([['[[Meiyerditch]]', 'the pillar']], { heading: 'Safespots', headers: ['Location', 'Safespot'] }), {})).toEqual([]);
    // Under such a heading only a table whose first header is "Location".
    expect(read([['x', '1']], { headers: ['Monster', 'Amount'] })).toEqual([]);
  });

  it('reads every task page of the fixtures without a fault, and a page without a table gives none', () => {
    for (const title of [...TASK_TITLES, ...taskPages().map((page) => page.title)]) {
      const rows = rowsOf(title);
      for (const row of rows) {
        expect(row.label, title).not.toBe('');
        expect(row.label.length, title).toBeLessThanOrEqual(120);
        for (const note of row.notes) expect(note.length, title).toBeLessThanOrEqual(300);
      }
    }
    // Counted on the pages: twelve rows of Elves (the camp, the dungeon, Lletya twice, the
    // headquarters, four gates, the tower twice, the market), six of Pyrefiends, two of Kalphites.
    expect([rowsOf('Slayer task/Elves').length, rowsOf('Slayer task/Pyrefiends').length, rowsOf('Slayer task/Kalphites').length]).toEqual([12, 6, 2]);
    expect(rowsOf('Slayer task/Elves').map((row) => row.label)).toContain('Lletya (upstairs)');
    // The Notes cell of Lletya spans the row below it.
    expect(byLabel(rowsOf('Slayer task/Elves'), 'Lletya (upstairs)').notes).toEqual(byLabel(rowsOf('Slayer task/Elves'), 'Lletya').notes);
    expect(byLabel(rowsOf('Slayer task/Elves'), 'Iorwerth Dungeon').access).toEqual(quest('Song of the Elves'));
    expect(parseLocationTables(travelText('Barrows/Strategies'), { monsterPages: [] })).toEqual([]);
    expect(parseLocationTables(null, {})).toEqual([]);
  });
});

describe('parseLocLines', () => {
  it('Dark beasts are in Iorwerth Dungeon and the Mourner Tunnels', () => {
    expect(parseLocLines(travelText('Slayer task/Dark beast'))).toEqual([
      { name: 'Dark beast', page: 'Iorwerth Dungeon', label: 'Iorwerth Dungeon', levels: '182', members: true },
      { name: 'Dark beast', page: 'Mourner Tunnels', label: 'Mourner Tunnels', levels: '182', members: true },
    ]);
  });

  it('Zalcano\'s label is "Volcanic caverns beneath Prifddinas" with the page Prifddinas', () => {
    expect(parseLocLines(travelText('Zalcano/Strategies'))).toEqual([
      { name: 'Zalcano', page: 'Prifddinas', label: 'Volcanic caverns beneath Prifddinas', levels: '336', members: true },
    ]);
    // What a LocLine leaves out is not known; a LocLine without a location is no place.
    expect(parseLocLines('{{LocLine|name=Goblin|location=[[Lumbridge]]|members=No}}{{LocLine|name=Imp}}')).toEqual([
      { name: 'Goblin', page: 'Lumbridge', label: 'Lumbridge', levels: null, members: false },
    ]);
    expect(parseLocLines('<!-- {{LocLine|location=[[Lumbridge]]}} -->')).toEqual([]);
  });
});

describe('accessOf', () => {
  it('reads a whole line in the forms of D15, and nothing else', () => {
    expect(accessOf('Requires completion of [[Song of the Elves]].')).toEqual({ req: quest('Song of the Elves'), notes: [] });
    expect(accessOf('*Only accessible after completion of [[The Fremennik Exiles]].').req).toEqual(quest('The Fremennik Exiles'));
    expect(accessOf('Only available after the completion of [[Regicide]]').req).toEqual(quest('Regicide'));
    expect(accessOf('Requires the completion of [[Regicide]].').req).toEqual(quest('Regicide'));
    expect(accessOf('* Requires 76 [[Sailing]] to access the Island.').req).toEqual(skill('sailing', 76));
    expect(accessOf('Requires level 70 [[Agility]]').req).toEqual(skill('agility', 70));
    expect(accessOf('Requires {{SCP|Agility|70}} to access the [[Taverley Dungeon]] shortcut.').req).toEqual(skill('agility', 70));
    expect(accessOf('Requires level {{SCP|Slayer|93|link=yes}}.').req).toEqual(skill('slayer', 93));
    // Not whole lines of those forms: each is kept as the wiki's words.
    for (const line of [
      'Requires completion of the [[Death to the Dorgeshuun]] quest.',
      'Entry to the dungeon requires completion of [[Death to the Dorgeshuun]].',
      'Requires 60 [[Sailing]] to access. Discouraged due to few spawns.',
      'Requires 76 [[Sailing]] and 50 [[Agility]].',
      'Requires level 150 [[Magic]].',
      'Requires 70 [[Coins]].',
      'Can be accessed after completing [[The Heart of Darkness]].',
    ]) {
      expect(accessOf(line), line).toEqual({ req: null, notes: [line.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')] });
    }
    // With the saved quests, a link to a page that is no quest is no quest requirement.
    expect(accessOf('Requires completion of [[Taverley Dungeon]].', { quests: questNames() }).req).toBeNull();
    expect(accessOf('Requires completion of [[Taverley Dungeon]].').req).toEqual(quest('Taverley Dungeon'));
  });

  it('partial completion is the state partial', () => {
    const god = byLabel(rowsOf('Slayer task/Pyrefiends'), 'God Wars Dungeon');

    // Since the review after Q1 (finding 3) its choice of levels is read beside the quest.
    expect(god.access).toEqual({ t: 'all', of: [quest('Troll Stronghold', 'partial'), { t: 'any', of: [skill('strength', 60), skill('agility', 60)] }] });
    expect(god.notes).toEqual(['A rope is required on the first visit.']);
    expect(accessOf('Only accessible after partial completion of [[Fairytale II - Cure a Queen]].').req).toEqual(quest('Fairytale II - Cure a Queen', 'partial'));
  });

  it('two lines are both asked for', () => {
    expect(accessOf('* Requires completion of [[Regicide]].\n* Requires 70 [[Agility]].<br/>Requires completion of [[Song of the Elves]]')).toEqual({
      req: { t: 'all', of: [quest('Regicide'), skill('agility', 70), quest('Song of the Elves')] },
      notes: [],
    });
    expect(accessOf('')).toEqual({ req: null, notes: [] });
    expect(accessOf(null)).toEqual({ req: null, notes: [] });
  });

  it('a line with "or" or "either" is not read and is a note', () => {
    const upper = 'Requires level 70 [[Agility]] for a shortcut or a [[dusty key]]';

    expect(accessOf(upper)).toEqual({ req: null, notes: ['Requires level 70 Agility for a shortcut or a dusty key'] });
    // A choice of other things than levels is a note.
    expect(accessOf('Requires either 60 [[Strength]] or a [[rope]].')).toEqual({ req: null, notes: ['Requires either 60 Strength or a rope.'] });
    // "Either" as a word only: "neither" is no choice, but this line is not of a form either.
    expect(accessOf('Requires completion of [[Regicide]] or [[Roving Elves]].').req).toBeNull();
    // A read line beside a line with a choice: the one is asked for, the other is a note.
    expect(accessOf(`Requires completion of [[Regicide]].<br/>${upper}`)).toEqual({ req: quest('Regicide'), notes: ['Requires level 70 Agility for a shortcut or a dusty key'] });
  });

  it('"Requires either 60 Strength or 60 Agility" is a choice of the two levels (review finding 3)', () => {
    // As Slayer task/Pyrefiends and Slayer task/Vampyres write it, linked or not, with what it is for.
    const either = { t: 'any', of: [skill('strength', 60), skill('agility', 60)] };
    for (const line of ['Requires either 60 [[Strength]] or 60 [[Agility]].', '* Requires either 60 Strength or 60 Agility to enter.', '*Requires either 60 [[strength]] or 60 [[agility]] to access.', 'Requires either {{SCP|Strength|60}} or {{SCP|Agility|60}}']) {
      expect(accessOf(line, { quests: questNames() }), line).toEqual({ req: either, notes: [] });
    }
    // On the Pyrefiends' page: the God Wars Dungeon row asks for one of the two, and Troll Stronghold.
    expect(byLabel(rowsOf('Slayer task/Pyrefiends'), 'God Wars Dungeon').access).toEqual({ t: 'all', of: [quest('Troll Stronghold', 'partial'), either] });
  });

  it('"Must have started [[Desert Treasure I]]" is a note, not a requirement', () => {
    const smoke = byLabel(rowsOf('Slayer task/Pyrefiends'), 'Smoke Dungeon');

    expect(smoke.access).toBeNull();
    expect(smoke.notes[0]).toBe('Must have started Desert Treasure I.');
    expect(accessOf('Only available after starting [[Mourning\'s End Part I]] and until the [[Ardougne Revolution]].').notes).toHaveLength(1);
    // A link to a saved quest makes a line access-like.
    expect(accessOf('During [[Desert Treasure I]].', { quests: questNames() }).notes).toEqual(['During Desert Treasure I.']);
    expect(accessOf('During [[Desert Treasure I]].').notes).toEqual([]);
  });

  it('advice is no note', () => {
    expect(accessOf('* Safespot by the two stalagmites south of the bank.\n* 80 [[Agility]] is highly recommended.\n* Close to a bank.')).toEqual({ req: null, notes: [] });
    // A note is at most 300 characters.
    const long = `Requires ${'a long way round '.repeat(30)}`;
    expect(accessOf(long).notes[0].length).toBeLessThanOrEqual(300);
    expect(accessOf(long).notes[0].endsWith('…')).toBe(true);
  });
});

describe('placeKey', () => {
  // UNLOCK_ID of plan 5.1: 'travel:' + what [+ '@' + placeKey], of lower-case letters, digits, space
  // and : ' ( ) , . & - only, one '@' at most, at most 200 characters.
  const UNLOCK_ID = /^travel:[a-z0-9 :'(),.&-]+(?:@[a-z0-9 :'(),.&-]+)?$/;

  it('a slug inside UNLOCK_ID for every place of the fixtures', () => {
    const places = [
      ...[...TASK_TITLES, ...taskPages().map((page) => page.title)].flatMap((title) => rowsOf(title)),
      ...STRATEGY_TITLES.flatMap((title) => parseLocLines(travelText(title))),
      ...bossRows().flatMap((row) => row.locations),
    ];

    // 11 + 12 + 2 + 17 + 6 rows of Hellhounds, Elves, Kalphites, Lizardmen and Pyrefiends, three
    // LocLines, and the 73 lines of the Boss page (70 rows have one, three of them two); and the
    // rows of the eight Slayer task pages.
    expect(places.length).toBeGreaterThan(48 + 3 + 73);
    for (const place of places) {
      const key = placeKey(place);
      expect(key, place.label).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(key.length, place.label).toBeLessThanOrEqual(80);
      const id = `travel:poh:portal@${key}`;
      expect(id, place.label).toMatch(UNLOCK_ID);
      expect(id.length).toBeLessThanOrEqual(200);
      // The check the account store and the IPC channel make (task 6).
      expect(isUnlockId(id), place.label).toBe(true);
      expect(isUnlockId(`travel:poh:house@${key}`), place.label).toBe(true);
    }
    expect(placeKey({ page: "Vet'ion's Rest", label: "Vet'ion's Rest (Vet'ion, with Wilderness Medium Diary)" })).toBe('vet-ion-s-rest');
    expect(placeKey({ page: 'Taverley Dungeon', label: 'Taverley Dungeon (upper level)' })).toBe('taverley-dungeon');
    expect(placeKey({ page: 'Barrows', label: 'Barrows' })).toBe('barrows');
  });

  it("a label without a page is 'label-' and its slug", () => {
    expect(placeKey({ page: null, label: "Wilderness (Level 31-35), near Vet'ion" })).toBe('label-wilderness-level-31-35-near-vet-ion');
    expect(placeKey({ page: null, label: 'x'.repeat(200) })).toBe(`label-${'x'.repeat(74)}`);
    // A page that is no slug at all falls back to the label.
    expect(placeKey({ page: '???', label: 'Somewhere' })).toBe('label-somewhere');
    expect(placeKey({ page: null, label: '–' })).toBe('label');
  });
});

describe('goneOf', () => {
  it('goneOf: a monster page whose lead holds the template Gone is gone, whatever its case and parameters', () => {
    // Bloodthirsty Cockathrice (saved by R3): "{{gone|update=Children of the Sun}}" above its
    // infobox, which says "removal = 10 January 2024" and "update = Leagues IV - Trailblazer
    // Reloaded". The Cockatrice and the Cockathrice, its superior, are in the game.
    expect(goneOf(travelText('Bloodthirsty Cockathrice'))).toBe(true);
    expect(goneOf(travelText('Cockatrice'))).toBe(false);
    expect(goneOf(travelText('Cockathrice'))).toBe(false);
    expect(goneOf('{{cache}}\n{{Gone}}\n{{Infobox Monster\n|name = Test removed monster\n}}\nIt was removed.\n==Drops==\n')).toBe(true);
    // The template below a heading speaks of one part of the page, not of the monster.
    expect(goneOf('{{Infobox Monster\n|name = Testmonster\n}}\n==History==\n{{gone}}\nAn old drop was removed.\n')).toBe(false);
    // A template whose name only begins like it is none, and a page that is no text is not gone.
    expect(goneOf('{{Gone fishing}}\n{{Infobox Monster}}')).toBe(false);
    expect(goneOf(null)).toBe(false);
  });

  it('notInGameOf: a monster page of no main-game place says why (review finding 5)', () => {
    // Pages written here in the shapes of the saved ones: the banner Gone; {{Deadman permanent}} in
    // the lead (Giant goblin, TzTok-Jad-Rek); a copy fought in the PvM Arena of the Clan Cups or in
    // the Nightmare Zone, by its title; a League's copy, whose infobox id begins with "override"
    // (Definitely Not Dusk: "override7882").
    const page = (title, content) => ({ title, content });
    expect(notInGameOf(page('Bloodthirst rockslug', '{{Gone}}\n{{Infobox Monster\n|name = Bloodthirst rockslug\n}}'))).toBe('gone');
    expect(notInGameOf(page('Test goblin', '{{Deadman permanent|content=yes}}\n{{Infobox Monster\n|name = Test goblin\n}}\nIt spawns in Deadman Mode.'))).toBe('deadman');
    expect(notInGameOf(page('Test boss (PvM Arena)', '{{Infobox Monster\n|name = Test boss\n}}'))).toBe('pvm-arena');
    expect(notInGameOf(page('Test boss (Nightmare Zone)', '{{Infobox Monster\n|name = Test boss\n}}'))).toBe('nightmare-zone');
    expect(notInGameOf(page('Definitely Not Test', '{{Infobox Monster\n|name = Definitely Not Test\n|id = override7882\n}}'))).toBe('league');
    expect(notInGameOf(page('Test echo', '{{Infobox Monster\n|version1 = A\n|id1 = 1234\n|id2 = override12\n}}'))).toBe('league');
    // The saved monster pages of the fixtures are in the game; a Deadman banner below a heading is a part's.
    for (const title of ['Cockatrice', 'Rockslug', 'Brutal blue dragon']) expect(notInGameOf(page(title, travelText(title))), title).toBeNull();
    expect(notInGameOf(page('Testmonster', '{{Infobox Monster\n|id = 99\n}}\n==Deadman==\n{{Deadman permanent}}'))).toBeNull();
    expect(notInGameOf(page('Testmonster', null))).toBeNull();
  });
});
