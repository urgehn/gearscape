// scripts/data/build-travel-pages.mjs: the list of the pages the dataset travel-pages holds, built
// on the fixtures: the Boss page, the task pages of the Slayer and travel fixtures and the Slayer
// catalogue over the fixtures. Nothing here reads the saved data or the network.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { differences, konarAreasOf, tableText, travelPageList, writeTravelPages } from '../../scripts/data/build-travel-pages.mjs';
import { validateTravelPages } from '../../src/shared/data/validate.js';
import { bossWikitext, slayerCatalogue, taskPages } from '../shared/setup/data.js';
import { strategyPages, travelTaskPages, travelText } from '../shared/travel/data.js';

// Code-unit order, as the list is sorted.
const sorted = (titles) => [...titles].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

// Every task page of the fixtures with its text: the eight of the Slayer fixtures, the five of
// the travel fixtures and the two gear-table pages among the strategy fixtures that are task pages.
const fixtureTaskPages = () => [...taskPages(), ...travelTaskPages(), ...strategyPages().filter((page) => page.title.startsWith('Slayer task/'))]
  .map(({ title, content }) => ({ title, content }));
// The entries of the Slayer catalogue over the fixtures, as the script reads them.
const fixtureEntries = () => slayerCatalogue().categories.map((category) => {
  const entry = slayerCatalogue().entry(category);
  return { category, taskPage: entry.taskPage, monsterPages: entry.monsterPages.map((monster) => monster.page) };
});
const fixtureData = (more = {}) => ({ bossWikitext: bossWikitext(), taskPages: fixtureTaskPages(), entries: fixtureEntries(), konarText: null, generatedAt: '2026-10-15', ...more });

// A page in the shape of Konar's: a table of her assignments whose column "Locations" links the
// areas, each area on a line of its own, a picture and a footnote among them.
const KONAR = `Konar assigns tasks in a place.
==Slayer assignments==
{| class="wikitable sortable"
! Monster !! Amount !! Locations !! Weight
|-
| [[Test dragon|Test dragons]] || 30–50 || [[Test Dungeon]]<br/>[[Test Cave#Lower level|Test Cave]]<ref>A footnote naming [[Not an area]].</ref> || 9
|-
| [[Testmonster]]s || 40–60 || [[File:Map icon.png]] [[Test Dungeon]], [[test Tower]] || 7
|}
== Other ==
{| class="wikitable"
! Item !! Price
|-
| [[Test ring]] || 10
|}`;

describe('build-travel-pages', () => {
  it('build-travel-pages: lists the places of the Boss page and of the task tables, and every monster page of the catalogue\'s entries', () => {
    const { table, counts } = travelPageList(fixtureData());

    expect(Object.keys(table)).toEqual(['generatedAt', 'places', 'monsterPages', 'konarAreas', 'goneMonsterPages']);
    expect(table.generatedAt).toBe('2026-10-15');
    // Places of the Boss page: Barrows of the six brothers, the minigame of Sol Heredit, and a
    // place whose line begins with words before its link.
    expect(table.places).toEqual(expect.arrayContaining(['Barrows', 'Fortis Colosseum', 'Varrock Sewers', 'Lava Maze']));
    // Places of the task tables: Hellhounds' Wilderness row whose cell begins with words, the
    // Basilisks' prison and the dungeon of the Blue dragons.
    expect(table.places).toEqual(expect.arrayContaining(['Resource Area', "Jormungand's Prison", 'Taverley Dungeon']));
    // No list holds a monster page as a place, and a raid without a location adds none.
    expect(table.places).not.toContain('Chambers of Xeric');

    // Every monster page of every entry, the Cockatrice task among them, which has no task table.
    const monsterPages = new Set(fixtureEntries().flatMap((entry) => entry.monsterPages));
    expect(table.monsterPages).toEqual(sorted(monsterPages));
    expect(table.monsterPages).toEqual(expect.arrayContaining(['Basilisk', 'Basilisk Knight', 'Baby blue dragon', 'Brutal blue dragon', 'Lizardman shaman']));
    // Without Konar's page there are no areas, and the counts say the page is not there.
    expect(table.konarAreas).toEqual([]);
    expect(counts.konarAreas).toBeNull();

    // The counts add up: the places are the Boss page's and the tables', each once.
    expect(counts.places).toBe(table.places.length);
    expect(counts.bossPlaces + counts.taskPlaces).toBeGreaterThanOrEqual(counts.places);
    expect(counts.monsterPages).toBe(table.monsterPages.length);
    // Of the sixteen task pages with text, fourteen have a location table: Slayer task/Dragons
    // lists other task pages, and Slayer task/Drakes has no "Location" table.
    expect(counts.taskPages).toBe(16);
    expect(counts.taskPagesWithTable).toBe(14);
    // Entries of a task page with a table, and their monster pages, apart from the others.
    expect(counts.entriesWithTable + counts.entriesWithoutTable).toBe(counts.entries);
    expect(counts.entries).toBe(fixtureEntries().filter((entry) => entry.monsterPages.length > 0).length);
    const withTable = new Set(['Slayer task/Basilisks', 'Slayer task/Hydras', 'Slayer task/Blue dragons', 'Slayer task/Banshees', 'Slayer task/Lizards',
      'Slayer task/Cave horrors', 'Slayer task/Turoth', 'Slayer task/Hellhounds', 'Slayer task/Elves', 'Slayer task/Kalphites', 'Slayer task/Lizardmen',
      'Slayer task/Pyrefiends', 'Slayer task/Dark beast', 'Slayer task/Monkeys']);
    const pagesWith = new Set(fixtureEntries().filter((entry) => withTable.has(entry.taskPage)).flatMap((entry) => entry.monsterPages));
    expect(counts.monsterPagesWithTable).toBe(pagesWith.size);
    expect(counts.monsterPagesWithoutTable).toBe(new Set(fixtureEntries().filter((entry) => !withTable.has(entry.taskPage)).flatMap((entry) => entry.monsterPages)).size);
    expect(counts.total).toBe(table.places.length + table.monsterPages.length);
    // Without the saved monster pages no page is known to be gone.
    expect(table.goneMonsterPages).toEqual([]);
    expect(counts.goneMonsterPages).toBe(0);

    // The list is one the validator takes.
    expect(validateTravelPages(table)).toEqual([]);
  });

  it('build-travel-pages: a monster page whose saved text the wiki marks as gone is left out of the pages asked for and listed apart', () => {
    // The Rockslugs entry of the catalogue offers Rockslug, Giant rockslug and Bloodthirst rockslug;
    // Bloodthirst rockslug, a monster of Leagues IV, carries the banner Gone on its page (here a
    // page written in its shape), Rockslug its saved page (R3), and Giant rockslug no saved page.
    const monsterTexts = new Map([['Bloodthirst rockslug', '{{Gone}}\n{{Infobox Monster\n|name = Bloodthirst rockslug\n}}'], ['Rockslug', travelText('Rockslug')]]);
    const { table, counts } = travelPageList(fixtureData({ monsterTexts }));
    expect(table.monsterPages).toEqual(expect.arrayContaining(['Rockslug', 'Giant rockslug']));
    expect(table.monsterPages).not.toContain('Bloodthirst rockslug');
    expect(table.goneMonsterPages).toEqual(['Bloodthirst rockslug']);
    expect(counts.goneMonsterPages).toBe(1);
    expect(counts.total).toBe(table.places.length + table.monsterPages.length);
    expect(validateTravelPages(table)).toEqual([]);
    // The saved page of the Bloodthirsty Cockathrice is gone; the Cockatrice is not.
    const cockatrice = new Map([['Bloodthirsty Cockathrice', travelText('Bloodthirsty Cockathrice')], ['Cockatrice', travelText('Cockatrice')]]);
    const entries = [{ category: 'Test', taskPage: null, monsterPages: ['Cockatrice', 'Bloodthirsty Cockathrice'] }];
    const only = travelPageList(fixtureData({ entries, monsterTexts: cockatrice })).table;
    expect([only.monsterPages, only.goneMonsterPages]).toEqual([['Cockatrice'], ['Bloodthirsty Cockathrice']]);
  });

  it('build-travel-pages: a monster page of no main-game place is left out as a gone one is, its reason backed by its lead (review finding 5)', () => {
    // Written here in the shapes of the saved pages; the entry is the test's own.
    const monsterTexts = new Map([
      ['Test boss (PvM Arena)', '{{Infobox Monster\n|name = Test boss\n}}\nTest boss is one of the bosses fought in the PvM Arena, used for the 2014 and 2015 Clan Cups.'],
      ['Test boss (Nightmare Zone)', '{{Infobox Monster\n|name = Test boss\n}}\nTest boss is a boss that can be encountered in the Nightmare Zone.'],
      ['Definitely Not Test', '{{Infobox Monster\n|name = Definitely Not Test\n|id = override7882\n}}\nIt is summoned during a fight which was accessible during the Raging Echoes League and Demonic Pacts League.'],
      ['Test goblin', '{{Deadman permanent|content=yes}}\n{{Infobox Monster\n|name = Test goblin\n}}'],
      ['Rockslug', travelText('Rockslug')],
    ]);
    const entries = [{ category: 'Test', taskPage: null, monsterPages: [...monsterTexts.keys()] }];
    const { table, counts } = travelPageList(fixtureData({ entries, monsterTexts }));
    expect(table.monsterPages).toEqual(['Rockslug']);
    expect(table.goneMonsterPages).toEqual(['Definitely Not Test', 'Test boss (Nightmare Zone)', 'Test boss (PvM Arena)', 'Test goblin']);
    expect(counts.goneMonsterPages).toBe(4);
    expect(counts.notInGame).toEqual({ gone: 0, deadman: 1, 'pvm-arena': 1, 'nightmare-zone': 1, league: 1 });
    expect(counts.unbacked).toEqual([]);
    // A rule whose words the lead does not hold is named, and the list is refused.
    const bare = new Map([['Test boss (PvM Arena)', '{{Infobox Monster\n|name = Test boss\n}}\nA boss.']]);
    const unbacked = travelPageList(fixtureData({ entries: [{ category: 'Test', taskPage: null, monsterPages: ['Test boss (PvM Arena)'] }], monsterTexts: bare }));
    expect(unbacked.counts.unbacked).toEqual(['Test boss (PvM Arena): its lead does not say "used for the 2014 and 2015 Clan Cups"']);
  });

  it('build-travel-pages: sorted and without repeats', () => {
    // The Boss page and a task page name Taverley Dungeon; two entries share a monster page.
    const extraTask = { title: 'Slayer task/Test', content: '==Location==\n{| class="wikitable"\n! Location !! Amount\n|-\n| [[Taverley Dungeon]] || 5\n|-\n| [[taverley_Dungeon#Upper level|upper level]] || 5\n|-\n| [[Barrows]] || 1\n|}' };
    const entries = [...fixtureEntries(), { category: 'Test', taskPage: 'Slayer task/Test', monsterPages: ['Basilisk', 'Zzz test', 'Aaa test'] }];
    const { table, counts } = travelPageList(fixtureData({ taskPages: [...fixtureTaskPages(), extraTask], entries }));

    for (const list of [table.places, table.monsterPages, table.konarAreas]) {
      expect(list).toEqual(sorted(new Set(list)));
    }
    // A link written with a small first letter, an underscore and a section is the page.
    expect(table.places.filter((title) => title.toLowerCase().replaceAll('_', ' ') === 'taverley dungeon')).toEqual(['Taverley Dungeon']);
    expect(table.monsterPages.filter((title) => title === 'Basilisk')).toHaveLength(1);
    expect(table.monsterPages[0]).toBe('Aaa test');
    expect(table.monsterPages.at(-1)).toBe('Zzz test');
    expect(counts.taskPages).toBe(17);

    // Konar's areas, from the column of her locations: each once and sorted, without the
    // picture, the footnote and the other table.
    expect(konarAreasOf(KONAR)).toEqual(['Test Cave', 'Test Dungeon', 'Test Tower']);
    expect(konarAreasOf('No table here.')).toEqual([]);
    const withKonar = travelPageList(fixtureData({ konarText: KONAR }));
    expect(withKonar.table.konarAreas).toEqual(['Test Cave', 'Test Dungeon', 'Test Tower']);
    expect(withKonar.counts.konarAreas).toBe(3);
    expect(withKonar.counts.total).toBe(withKonar.table.places.length + withKonar.table.monsterPages.length + 3);
  });

  it('build-travel-pages: Konar\'s areas are read from the column "Possible locations" as her saved page writes it, and not from the alternatives', () => {
    // The shape of the page fetched by R2 (revision 15367337): a header with a sort value, the
    // areas as list items of one cell, a column "Alternative(s)" whose links name a place and a
    // monster of another task (neither is an area), and a row of totals at the foot.
    const page = `{| class="wikitable sortable lighttable"
!Monster
!data-sort-value=""|Possible locations
!Amount
!class="unsortable"|Alternative(s)
|-
|[[Test dragon]]s
|
*[[Test Dungeon]]
*[[Test Area|Test Cave]]
|120-170
|
*[[Test Dungeon]]: [[Test deviant]]
|-
|[[Testmonster]]
|
*[[Test Tower]]
|50
| {{NA|None}}
|-
!colspan="4" |Total [[task weight]]
!{{#var:weight}}
|}`;
    // The closing row spans the columns of the monster and of the locations: it is no assignment,
    // and its link to the page "Task weight" no area.
    expect(konarAreasOf(page)).toEqual(['Test Area', 'Test Dungeon', 'Test Tower']);
  });

  describe('the file', () => {
    let dir = null;
    let file = null;
    const log = vi.fn();
    beforeEach(() => {
      dir = mkdtempSync(path.join(os.tmpdir(), 'gearscape-travel-pages-'));
      file = path.join(dir, 'travel-pages.json');
      log.mockClear();
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('build-travel-pages: --check exits 1 on a difference', () => {
      expect(writeTravelPages({ data: fixtureData(), file, check: false, log })).toBe(0);
      const written = readFileSync(file, 'utf8');
      expect(written).toBe(tableText(travelPageList(fixtureData()).table));
      // One title on a line, two spaces in, LF line ends and a final line end.
      expect(written).toMatch(/^\{\n {2}"generatedAt": "2026-10-15",\n {2}"places": \[\n {4}"/);
      expect(written.endsWith('\n')).toBe(true);
      expect(written).not.toContain('\r');

      // A second run on the same data changes no byte but the date.
      expect(writeTravelPages({ data: fixtureData({ generatedAt: '2026-10-16' }), file, check: false, log })).toBe(0);
      expect(readFileSync(file, 'utf8')).toBe(written.replace('2026-10-15', '2026-10-16'));

      // --check: the same lists on another day are no difference, and nothing is written.
      expect(writeTravelPages({ data: fixtureData({ generatedAt: '2026-11-01' }), file, check: true, log })).toBe(0);
      expect(readFileSync(file, 'utf8')).toContain('2026-10-16');

      // A list that differs: exit 1, the difference said, nothing written.
      const table = JSON.parse(readFileSync(file, 'utf8'));
      const doctored = { ...table, places: table.places.filter((title) => title !== 'Barrows'), monsterPages: [...table.monsterPages, 'Zzz test'] };
      writeFileSync(file, tableText(doctored));
      log.mockClear();
      expect(writeTravelPages({ data: fixtureData(), file, check: true, log })).toBe(1);
      expect(readFileSync(file, 'utf8')).toBe(tableText(doctored));
      expect(differences(travelPageList(fixtureData()).table, doctored)).toEqual([
        'places: 1 in the data and not in the file: Barrows',
        'monsterPages: 1 in the file and not in the data: Zzz test',
      ]);
      expect(log.mock.calls.map(([line]) => line).join('\n')).toMatch(/places: 1 in the data and not in the file: Barrows/);

      // A file that is missing differs as well.
      rmSync(file);
      expect(writeTravelPages({ data: fixtureData(), file, check: true, log })).toBe(1);
    });

    it('build-travel-pages: refuses to write a list the validator refuses', () => {
      const many = Array.from({ length: 1501 }, (_, i) => `Testmonster ${String(i).padStart(4, '0')}`);
      const entries = [{ category: 'Test', taskPage: null, monsterPages: many }];
      expect(writeTravelPages({ data: fixtureData({ entries }), file, check: false, log })).toBe(1);
      expect(() => readFileSync(file)).toThrow();
      expect(log.mock.calls.map(([line]) => line).join('\n')).toMatch(/1,500/);
    });
  });
});
