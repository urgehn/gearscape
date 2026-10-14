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
  MONSTER_TITLES, PLACE_TITLES, SOURCE_TITLES, SPELL_NAMES, STRATEGY_TITLES, TASK_TITLES,
  placePages, sourcePages, spellRows, strategyPages, travelMonsterPages, travelPage, travelTaskPages,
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
    expect(files.sort()).toEqual(['README.md', 'monster-pages.json', 'place-pages.json', 'sources.json', 'spells.json', 'strategy-pages.json', 'task-pages.json']);
    for (const file of files.filter((name) => name.endsWith('.json'))) {
      const keys = new Set(keysOf(JSON.parse(readFileSync(path.join(FIXTURE_DIR, file), 'utf8'))));
      expect(ACCOUNT_KEYS.filter((key) => keys.has(key)), file).toEqual([]);
    }

    // Under 700 kB, and the README says what the cut measured.
    const bytes = files.reduce((sum, file) => sum + statSync(path.join(FIXTURE_DIR, file)).size, 0);
    expect(bytes).toBeGreaterThan(300_000);
    expect(bytes).toBeLessThan(700_000);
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
    // Every place page has a section the reader finds, each under another of the headings.
    expect(placePages().map((page) => transportSection(page.content)?.heading)).toEqual(['Transportation', 'Getting there', 'Travel']);
    // Every monster page has at least one LocLine, and the reader reads each.
    for (const page of travelMonsterPages()) {
      const written = findTemplates(page.content, 'LocLine').length;
      expect(written, page.title).toBeGreaterThan(0);
      expect(parseLocLines(page.content), page.title).toHaveLength(written);
    }
    // A place page is found by its title, like every other page.
    expect(travelPage('Test Dungeon').content).toMatch(/==Transportation==/);
  });

  it('the sources and the spells are those of question Q1, or its stand-ins', () => {
    expect(sourcePages().map((page) => page.title)).toEqual(SOURCE_TITLES);
    // Unlockable content as it was saved: the whole page, without revision data.
    const [unlockable] = sourcePages();
    expect(unlockable).toMatchObject({ title: 'Unlockable content', revid: null, timestamp: null });
    expect(Buffer.byteLength(unlockable.content)).toBe(54284);
    expect(unlockable.content).toMatch(/==\s*Transportation\s*==/);
    expect(spellRows().map((row) => row.page_name)).toEqual(SPELL_NAMES);
    for (const row of spellRows()) expect(Object.keys(row)).toEqual(['page_name', 'page_name_sub', 'spellbook', 'json']);

    // Until Q1 is answered the other pages are written for the tests, under invented titles, and
    // the README says so for each of those files.
    const invented = [...placePages(), ...travelMonsterPages(), ...sourcePages().slice(1)];
    for (const page of invented) expect(page.title, page.title).toMatch(/^(?:Test|Baby test)/);
    for (const row of spellRows()) expect(row.page_name).toMatch(/^Test /);
    const readme = readFileSync(path.join(FIXTURE_DIR, 'README.md'), 'utf8');
    for (const file of ['place-pages.json', 'monster-pages.json', 'spells.json', 'sources.json']) {
      const section = readme.slice(readme.indexOf(`## ${file}`)).split(/\n## /)[0];
      expect(section, file).toMatch(/invented titles/);
      expect(section, file).toMatch(/question Q1/);
    }
  });

  it('hands out values that cannot be changed by a test', () => {
    expect(strategyPages()).toBe(strategyPages());
    expect(() => { strategyPages()[0].content = ''; }).toThrow(TypeError);
    expect(() => travelTaskPages().push({})).toThrow(TypeError);
    expect(() => { placePages()[0].content = ''; }).toThrow(TypeError);
    expect(() => { spellRows()[0].spellbook = 'Lunar'; }).toThrow(TypeError);
  });
});
