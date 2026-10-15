// The fixtures of Getting there (test/fixtures/travel, cut by scripts/fixtures/cut-travel-fixtures.mjs):
// which pages they hold, that each is whole, that none of it is account data, and that the
// loader hands out values no test can change.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findTemplates } from '../../../src/shared/setup/wikitext.js';
import { parseLocLines } from '../../../src/shared/travel/places.js';
import { transportSection } from '../../../src/shared/travel/sections.js';
import {
  MONSTER_TITLES, PLACE_TITLES, SOURCE_TITLES, SPELL_NAMES, STAND_IN_MONSTER_TITLES, STAND_IN_PLACE_TITLES, STAND_IN_SOURCE_TITLES,
  STAND_IN_SPELL_NAMES, STRATEGY_TITLES, TASK_TITLES, placePages, sourcePages, spellRows, standInMonsterPages, standInPlacePages,
  standInSourcePages, standInSpellRows, strategyPages, travelMonsterPages, travelPage, travelTaskPages,
} from './data.js';

const FIXTURE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/travel');
const PAGE_KEYS = ['title', 'revid', 'timestamp', 'content'];

describe('travel fixtures', () => {
  it('the pages are whole and hold no account data', () => {
    expect(strategyPages().map((page) => page.title)).toEqual(STRATEGY_TITLES);
    expect(travelTaskPages().map((page) => page.title)).toEqual(TASK_TITLES);
    for (const page of [...strategyPages(), ...travelTaskPages()]) {
      expect(Object.keys(page), page.title).toEqual(PAGE_KEYS);
      // Fetched without revision ids; the timestamp is the revision's.
      expect(page.revid, page.title).toBeNull();
      expect(page.timestamp, page.title).toMatch(/^2026-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
      expect(page.content.length, page.title).toBeGreaterThan(5000);
      // A whole page, not a section of one: it has headings of level 2.
      expect(page.content.match(/^==[^=].*==\s*$/gm)?.length, page.title).toBeGreaterThan(1);
    }
    // The task pages begin with their infobox; the gear pages carry their tables.
    for (const page of travelTaskPages()) expect(page.content, page.title).toMatch(/^\{\{Infobox Slayer/);
    expect(travelPage('Barrows/Strategies').content).toMatch(/==\s*Transportation\s*==/);

    const ACCOUNT_KEYS = ['rsn', 'accountHash', 'bank', 'inventory'];
    const keysOf = (value) => {
      if (value === null || typeof value !== 'object') return [];
      const own = Array.isArray(value) ? [] : Object.keys(value);
      return [...own, ...Object.values(value).flatMap(keysOf)];
    };
    const files = readdirSync(FIXTURE_DIR);
    expect(files.sort()).toEqual([
      'README.md', 'monster-pages.json', 'place-pages.json', 'sources.json', 'spells.json', 'stand-in-pages.json', 'stand-in-spells.json',
      'strategy-pages.json', 'task-pages.json',
    ]);
    for (const file of files.filter((name) => name.endsWith('.json'))) {
      const keys = new Set(keysOf(JSON.parse(readFileSync(path.join(FIXTURE_DIR, file), 'utf8'))));
      expect(ACCOUNT_KEYS.filter((key) => keys.has(key)), file).toEqual([]);
    }

    // Under 1 MB (0.91 MB as cut with the pages of Q1), and the README says what the cut measured.
    const bytes = files.reduce((sum, file) => sum + statSync(path.join(FIXTURE_DIR, file)).size, 0);
    expect(bytes).toBeGreaterThan(300_000);
    expect(bytes).toBeLessThan(1_000_000);
    const readme = readFileSync(path.join(FIXTURE_DIR, 'README.md'), 'utf8');
    expect(readme).toContain(`holds ${(bytes / 1_000_000).toFixed(2)} MB`);
    expect(readme).toMatch(/Nothing here is account data/);
  });

  it('reads the pages it does not copy where they lie', () => {
    // A task page of the Slayer fixtures, a golden page of the Setup Advisor and one of the Slayer fixtures.
    expect(travelPage('Slayer task/Blue dragons').content).toMatch(/dusty key/);
    expect(travelPage("K'ril Tsutsaroth/Strategies").content).toMatch(/God Wars Dungeon/);
    expect(travelPage('Grotesque Guardians/Strategies').content).toMatch(/Transportation/);
    expect(() => travelPage('No such dungeon')).toThrow('no fixture holds the page "No such dungeon"');
  });

  it('place pages and monster pages have their sections', () => {
    expect(placePages().map((page) => page.title)).toEqual(PLACE_TITLES);
    expect(travelMonsterPages().map((page) => page.title)).toEqual(MONSTER_TITLES);
    // Fourteen of the seventeen saved place pages have a section the reader finds, each headed
    // "Transportation"; Dragon Nest, Waterbirth Island Dungeon and Ungael have none.
    const headings = new Map(placePages().map((page) => [page.title, transportSection(page.content)?.heading ?? null]));
    expect([...headings].filter(([, heading]) => heading === null).map(([title]) => title)).toEqual(['Dragon Nest', 'Waterbirth Island Dungeon', 'Ungael']);
    expect(new Set([...headings.values()].filter((heading) => heading !== null))).toEqual(new Set(['Transportation']));
    // The pages written for the tests keep the other two headings.
    expect(standInPlacePages().map((page) => page.title)).toEqual(STAND_IN_PLACE_TITLES);
    expect(standInPlacePages().map((page) => transportSection(page.content)?.heading)).toEqual(['Transportation', 'Getting there', 'Travel']);
    // The reader reads every LocLine of a monster page; the superior Cockathrice and the
    // Bloodthirsty Cockathrice of a Leagues event list none.
    const locLines = new Map([...travelMonsterPages(), ...standInMonsterPages()].map((page) => {
      const written = findTemplates(page.content, 'LocLine').length;
      expect(parseLocLines(page.content), page.title).toHaveLength(written);
      return [page.title, written];
    }));
    expect([...locLines].filter(([, count]) => count === 0).map(([title]) => title)).toEqual(['Bloodthirsty Cockathrice', 'Cockathrice']);
    expect(standInMonsterPages().map((page) => page.title)).toEqual(STAND_IN_MONSTER_TITLES);
    // A place page is found by its title, like every other page, a stand-in among them.
    expect(travelPage('Taverley Dungeon').content).toMatch(/==\s*Transportation\s*==/);
    expect(travelPage('Test Dungeon').content).toMatch(/==Transportation==/);
  });

  it('the sources and the spells are those of question Q1, and the stand-ins stand apart', () => {
    expect(sourcePages().map((page) => page.title)).toEqual(SOURCE_TITLES);
    // Unlockable content as it was saved: the whole page, without revision data.
    const [unlockable] = sourcePages();
    expect(unlockable).toMatchObject({ title: 'Unlockable content', revid: null, timestamp: null });
    expect(Buffer.byteLength(unlockable.content)).toBe(54284);
    expect(unlockable.content).toMatch(/==\s*Transportation\s*==/);
    expect(spellRows().map((row) => row.page_name)).toEqual(SPELL_NAMES);
    for (const row of [...spellRows(), ...standInSpellRows()]) expect(Object.keys(row).sort()).toEqual(['json', 'page_name', 'page_name_sub', 'spellbook']);

    // The pages of Q1 are the wiki's, with its revision ids and times.
    for (const page of [...placePages(), ...travelMonsterPages(), ...sourcePages().slice(1)]) {
      expect(page.title, page.title).not.toMatch(/^(?:Test|Baby test)/);
      expect(page.revid, page.title).toBeGreaterThan(1_000_000);
      expect(page.timestamp, page.title).toMatch(/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    }
    // R1's rows carry the spell's data as JSON, its level among it.
    for (const row of spellRows()) expect(JSON.parse(row.json), row.page_name).toMatchObject({ level: expect.any(String) });

    // The stand-ins are written for the tests, under invented titles, and the README says so.
    expect(standInSourcePages().map((page) => page.title)).toEqual(STAND_IN_SOURCE_TITLES);
    expect(standInSpellRows().map((row) => row.page_name)).toEqual(STAND_IN_SPELL_NAMES);
    for (const page of [...standInPlacePages(), ...standInMonsterPages(), ...standInSourcePages()]) expect(page.title, page.title).toMatch(/^(?:Test|Baby test)/);
    const readme = readFileSync(path.join(FIXTURE_DIR, 'README.md'), 'utf8');
    const sectionOf = (file) => readme.slice(readme.indexOf(`## ${file}`)).split(/\n## /)[0];
    for (const file of ['place-pages.json', 'monster-pages.json', 'spells.json', 'sources.json']) {
      expect(sectionOf(file), file).toMatch(/R[123]/);
      expect(sectionOf(file), file).not.toMatch(/invented titles/);
    }
    for (const file of ['stand-in-pages.json', 'stand-in-spells.json']) expect(sectionOf(file), file).toMatch(/invented titles/);
  });

  it('hands out values that cannot be changed by a test', () => {
    expect(strategyPages()).toBe(strategyPages());
    expect(() => { strategyPages()[0].content = ''; }).toThrow(TypeError);
    expect(() => travelTaskPages().push({})).toThrow(TypeError);
    expect(() => { placePages()[0].content = ''; }).toThrow(TypeError);
    expect(() => { standInPlacePages()[0].content = ''; }).toThrow(TypeError);
    expect(() => { spellRows()[0].spellbook = 'Lunar'; }).toThrow(TypeError);
  });
});
