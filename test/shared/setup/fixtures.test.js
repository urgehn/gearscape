// The fixtures under test/fixtures/setup and the helpers that hand them to the tests. The
// files are cut from saved wiki data by scripts/fixtures/cut-setup-fixtures.mjs; what is pinned
// here is what later tests rely on, so a re-cut that loses one of these fails here first.
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSaved, savedRoot } from '../../../scripts/data/saved.mjs';
import { pageSlug, reduceCell } from '../../../scripts/fixtures/cut-setup-fixtures.mjs';
import { SECTION_SOURCES } from '../../../src/shared/account.js';
import { ownedCounts, poolComplete } from '../../../src/shared/items/owned.js';
import {
  FIXTURE_NOW,
  GOLDEN,
  accountWith,
  aliases,
  bank,
  bossWikitext,
  equipment,
  ladderWikitext,
  parsedPage,
  questNames,
  rawBucketRows,
  rawCombatAchievements,
  rawItemRows,
  rawLatest,
  rawMapping,
  rawMoneyMaking,
  rawMonsterRows,
  rawPage,
  weaponLists,
} from './data.js';

const FIXTURE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/setup');
const HOUR = 60 * 60 * 1000;
const BANKS = ['early', 'mid', 'late', 'edge'];

// The link targets of a bucket cell's item tokens, in the order they stand in the cell.
const linkTargets = (cell) => [...cell.matchAll(/\|link=([^\]|]*)/g)].map((match) => match[1]);
const itemRowsOf = (id) => rawItemRows().filter((row) => (row.item_id ?? []).includes(String(id)));
const equipmentRowOf = (id) => equipment().find((row) => row.id === id) ?? null;

describe('fixtures', () => {
  it('the 12 golden pages are present with content', () => {
    const files = readdirSync(path.join(FIXTURE_DIR, 'pages')).sort();

    expect(GOLDEN).toHaveLength(12);
    expect(files).toEqual(GOLDEN.map((title) => `${pageSlug(title)}.json`).sort());
    for (const title of GOLDEN) {
      const page = rawPage(title);
      expect(Object.keys(page), title).toEqual(['title', 'revid', 'timestamp', 'content']);
      expect(page.title).toBe(title);
      // The pages were saved without revision ids.
      expect(page.revid, title).toBeNull();
      expect(page.timestamp, title).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
      expect(page.content.length, title).toBeGreaterThan(20000);
    }
  });

  it('a title that is not a golden page is an error, not an empty answer', () => {
    expect(() => rawPage('Vorkath')).toThrow(/Vorkath/);
    expect(() => rawBucketRows('Vorkath')).toThrow(/Vorkath/);
  });

  // Regex counts on the unmodified text, as
  // [Recommended equipment, Inventory, Equipment, Rune pouch, Loadout].
  const TEMPLATES = [
    /\{\{\s*Recommended[ _]equipment/gi,
    /\{\{\s*Inventory\s*\|/gi,
    /\{\{\s*Equipment\s*\|/gi,
    /\{\{\s*Rune[ _]pouch/gi,
    /\{\{\s*Loadout/gi,
  ];
  const TEMPLATE_COUNTS = [
    ['Fortis Colosseum/Strategies', [6, 6, 6, 6, 0]],
    ['Dagannoth Kings/Strategies', [3, 4, 4, 0, 0]],
    ['Inferno/Strategies', [3, 4, 4, 4, 0]],
    ['Chambers of Xeric/Strategies', [15, 5, 5, 0, 0]],
    ['Doom of Mokhaiotl/Strategies', [3, 2, 2, 2, 0]],
    ['Zulrah/Strategies', [4, 0, 0, 0, 5]],
    ['Vorkath/Strategies', [2, 3, 3, 3, 0]],
    ['Slayer task/Trolls', [5, 2, 0, 2, 0]],
    ['One-defence pure', [3, 0, 0, 0, 0]],
    ['Free-to-play Melee training', [1, 0, 0, 0, 0]],
    ["K'ril Tsutsaroth/Strategies", [5, 5, 0, 5, 0]],
    ['Yama/Strategies', [3, 13, 12, 12, 0]],
  ];

  it('template counts on the raw wikitext are the ones measured on 2026-10-13', () => {
    expect(TEMPLATE_COUNTS.map(([title]) => title)).toEqual(GOLDEN);
    for (const [title, counts] of TEMPLATE_COUNTS) {
      const { content } = rawPage(title);
      expect(TEMPLATES.map((pattern) => (content.match(pattern) ?? []).length), title).toEqual(counts);
    }
  });

  it('bucket rows per page', () => {
    // One row per gear table, so the first column of the table above.
    expect(GOLDEN.map((title) => rawBucketRows(title).length)).toEqual([6, 3, 3, 15, 3, 4, 2, 5, 3, 1, 5, 3]);
    expect(rawBucketRows()).toHaveLength(53);
    for (const row of rawBucketRows()) {
      expect(Object.keys(row).sort()).toEqual(['json', 'page_name', 'page_name_sub']);
      expect(GOLDEN).toContain(row.page_name);
      const table = JSON.parse(row.json);
      expect(table['Recommended Equipment'], row.page_name).toBeTypeOf('object');
      expect(table['Recommended Equipment']).not.toBeNull();
    }
  });

  it('bucket rows keep the order of the bucket, page by page', () => {
    // The k-th row of a page belongs to the k-th gear table of its wikitext (amendment 5.1 step 1).
    const styles = rawBucketRows('Fortis Colosseum/Strategies').map((row) => JSON.parse(row.json).style);

    expect(styles).toEqual(['Ranged', 'Mage', 'Budget', 'Melee', 'GM time', 'High efficiency']);
  });

  it('weapon lists cover 435 tables', () => {
    const lists = weaponLists();

    expect(lists).toHaveLength(435);
    for (const list of lists) {
      expect(Object.keys(list)).toEqual(['page_name', 'style', 'tabLabel', 'weapon', '2h']);
      expect(list.page_name).toBeTypeOf('string');
      expect(list.style === null || (typeof list.style === 'string' && list.style !== ''), list.page_name).toBe(true);
      expect(list.tabLabel === null || (typeof list.tabLabel === 'string' && list.tabLabel !== ''), list.page_name).toBe(true);
      expect(Array.isArray(list.weapon) && Array.isArray(list['2h']), list.page_name).toBe(true);
      expect(list.weapon.length + list['2h'].length, list.page_name).toBeGreaterThan(0);
    }
    // A table the wiki gives no style, or an empty one, is null here; a list it lacks is empty.
    expect(lists.filter((list) => list.style === null)).toHaveLength(20);
    expect(lists.filter((list) => list.weapon.length === 0)).toHaveLength(6);
  });

  it('the weapon lists carry the tab label of their table', () => {
    // The label parsePage() gives the table on its saved page; null for a table outside a tab.
    const vorkath = weaponLists().filter((list) => list.page_name === 'Vorkath/Strategies');

    expect(vorkath.map((list) => [list.style, list.tabLabel])).toEqual([['Ranged (crossbow)', 'Ranged'], ['Melee', 'Melee']]);
    // Counted in the re-cut file on 2026-10-13: 85 of the 435 tables stand outside a tab.
    expect(weaponLists().filter((list) => list.tabLabel === null)).toHaveLength(85);
    // On the golden pages the labels are the ones the page parser gives its table variants.
    for (const title of GOLDEN) {
      const withWeapons = parsedPage(title).variants.filter((variant) => variant.gear?.slots.weapon || variant.gear?.slots.twoHanded);
      const lists = weaponLists().filter((list) => list.page_name === title);
      expect(lists.map((list) => list.tabLabel), title).toEqual(withWeapons.map((variant) => variant.tabLabel));
    }
  });

  it('a reduced cell can hold two item tokens with nothing between them', () => {
    // Picture-only tokens stand side by side on the wiki. Read as written they are two items;
    // a parser that took the second for the link text of the first would lose one.
    const sideBySide = /\|link=[^\]|]*\]\]\[\[File:/;
    const yama = weaponLists().find((list) => list.page_name === 'Yama/Strategies' && list.style === 'Void flares');

    expect(yama.weapon[0]).toBe(
      '[[File:Purging staff.png|link=Purging staff]] & [[File:Occult necklace.png|link=Occult necklace]][[File:Tormented bracelet.png|link=Tormented bracelet]]',
    );
    expect(weaponLists().flatMap((list) => [...list.weapon, ...list['2h']]).filter((cell) => sideBySide.test(cell))).toHaveLength(8);
  });

  it('weapon list cells hold item tokens, text and line breaks only', () => {
    for (const cell of weaponLists().flatMap((list) => [...list.weapon, ...list['2h']])) {
      expect(cell).toBeTypeOf('string');
      expect(cell).not.toMatch(/UNIQ--/);
      expect(cell.replace(/<\/?br\s*\/?>/gi, '')).not.toMatch(/<\/?[a-z]/i);
      // Every picture link is a reduced item token.
      expect(cell.replace(/\[\[File:[^\]|]*\|link=[^\]|]*\]\]/g, '')).not.toMatch(/\[\[File:/);
    }
  });

  it('the reduced weapon cells of the golden pages name the items of the full cells, in order', () => {
    for (const title of GOLDEN) {
      const full = rawBucketRows(title)
        .map((row) => JSON.parse(row.json))
        .filter((table) => table['Recommended Equipment'].weapon || table['Recommended Equipment']['2h']);
      const reduced = weaponLists().filter((list) => list.page_name === title);

      expect(reduced.map((list) => list.style), title).toEqual(full.map((table) => table.style));
      full.forEach((table, i) => {
        for (const slot of ['weapon', '2h']) {
          const cells = table['Recommended Equipment'][slot] ?? [];
          expect(reduced[i][slot].map(linkTargets), `${title} ${slot}`).toEqual(cells.map(linkTargets));
        }
      });
    }
  });

  it('the anchor items are present', () => {
    for (const [id, name] of [[4151, 'Abyssal whip'], [385, 'Shark'], [2434, 'Prayer potion(4)']]) {
      expect(itemRowsOf(id).map((row) => row.item_name), name).toContain(name);
    }
  });

  it('item rows are whole pages in the raw shape of the bucket', () => {
    const rows = rawItemRows();
    const allowed = ['page_name', 'page_name_sub', 'item_name', 'item_id', 'version_anchor', 'default_version', 'tradeable'];

    for (const row of rows) {
      expect(Object.keys(row).filter((key) => !allowed.includes(key)), row.page_name_sub).toEqual([]);
      expect(row.page_name).toBeTypeOf('string');
    }
    // Every dose of a potion page, so that a name without a dose can mean any dose.
    const doses = rows.filter((row) => row.page_name === 'Prayer potion').flatMap((row) => row.item_id);
    expect(doses).toEqual(expect.arrayContaining(['2434', '139', '141', '143']));
    // The three names of amendment 6.2 that are not equipment.json names.
    for (const id of [20657, 9757, 5698]) expect(itemRowsOf(id), String(id)).not.toEqual([]);
  });

  it('every bank item has an item row or an equipment row', () => {
    for (const name of BANKS) {
      for (const { id } of bank(name)) {
        expect(itemRowsOf(id).length > 0 || equipmentRowOf(id) !== null, `${name} ${id}`).toBe(true);
      }
    }
  });

  it('every bank item has whole positive numbers and no id twice', () => {
    for (const name of BANKS) {
      const items = bank(name);
      expect(new Set(items.map((item) => item.id)).size, name).toBe(items.length);
      for (const item of items) {
        expect(Object.keys(item), name).toEqual(['id', 'qty']);
        expect(Number.isInteger(item.id) && item.id > 0 && Number.isInteger(item.qty) && item.qty > 0, name).toBe(true);
      }
    }
    expect(() => bank('rich')).toThrow(/rich/);
  });

  it('the three banks have the sizes of the saved file', () => {
    // Counted in the saved file on 2026-10-13.
    expect(['early', 'mid', 'late'].map((name) => bank(name).length)).toEqual([49, 77, 86]);
  });

  it('the edge bank holds the thirteen ids of rule 10a', () => {
    const edge = bank('edge');
    const byId = new Map(edge.map((item) => [item.id, item.qty]));
    const nameOf = (id) => equipmentRowOf(id)?.name ?? itemRowsOf(id)[0].item_name;
    const names = edge.map((item) => nameOf(item.id));

    expect([...byId.keys()].sort((a, b) => a - b)).toEqual(
      [385, 995, 1201, 2434, 4151, 4716, 4896, 4944, 11774, 13379, 13380, 13381, 33480],
    );
    expect([byId.get(385), byId.get(2434), byId.get(995)]).toEqual([50, 5, 100000]);
    expect(edge.filter((item) => ![385, 2434, 995].includes(item.id)).every((item) => item.qty === 1)).toBe(true);

    // Task headgear that is not a Slayer helmet.
    expect(equipmentRowOf(11774)).toMatchObject({ name: 'Black mask (i)', version: '(10)', slot: 'head' });
    expect(names.filter((name) => /slayer helmet/i.test(name))).toEqual([]);
    // Three of the five Shayzien (5) pieces.
    expect(names.filter((name) => name.startsWith('Shayzien')).sort()).toEqual(
      ['Shayzien body (5)', 'Shayzien greaves (5)', 'Shayzien helm (5)'],
    );
    // A Dharok set that is neither complete nor whole: the platebody is the broken copy.
    expect(equipmentRowOf(4716)).toMatchObject({ name: "Dharok's helm", version: 'Undamaged' });
    expect(equipmentRowOf(4896)).toMatchObject({ name: "Dharok's platebody", version: '0' });
    expect(byId.has(4720)).toBe(false);
    expect(equipmentRowOf(4720)).toMatchObject({ name: "Dharok's platebody", version: 'Undamaged' });
    expect(names.filter((name) => name.startsWith("Dharok's")).sort()).toEqual(["Dharok's helm", "Dharok's platebody"]);
    // A broken copy of an item the K'ril Tsutsaroth tables list.
    expect(equipmentRowOf(4944)).toMatchObject({ name: "Karil's leathertop", version: '0' });
  });

  it('id 33480 has an item row, no equipment row and no alias', () => {
    const rows = itemRowsOf(33480);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ page_name: 'Elite void top', item_name: 'Elite void top (l) (broken)' });
    expect(equipmentRowOf(33480)).toBeNull();
    expect(Object.hasOwn(aliases(), '33480')).toBe(false);
    expect(Object.values(aliases())).not.toContain(33480);
    // The usable copy of the same page is what its slot and stats are read from (D26).
    expect(equipmentRowOf(13072)).toMatchObject({ name: 'Elite void top', slot: 'body' });
  });

  it('equipment holds every version of an item it holds one version of', () => {
    const idsOf = (name) => equipment().filter((row) => row.name === name).map((row) => row.id).sort((a, b) => a - b);

    expect(idsOf("Dharok's platebody")).toEqual([4720, 4892, 4893, 4894, 4895, 4896]);
    expect(idsOf('Toxic blowpipe')).toEqual([12924, 12926]);
    expect(new Set(equipment().map((row) => row.id)).size).toBe(equipment().length);
  });

  it('aliases map an id to its base id, and the base of a kept row is kept', () => {
    const ids = new Set(equipment().map((row) => row.id));

    // The broken platebody reaches the row of the undamaged one through its alias.
    expect(aliases()['4896']).toBe(4720);
    for (const [key, target] of Object.entries(aliases())) {
      expect(key).toMatch(/^\d+$/);
      expect(Number.isInteger(target), key).toBe(true);
      // Every alias touches the slice, and a row that is an alias has its base beside it.
      expect(ids.has(Number(key)) || ids.has(target), key).toBe(true);
      if (ids.has(Number(key))) expect(ids.has(target), key).toBe(true);
    }
    // The other way round does not hold: a recolour that is only an alias key has no row here.
    expect(aliases()['26484']).toBe(12006);
    expect(equipmentRowOf(12006)).toMatchObject({ name: 'Abyssal tentacle' });
    expect(equipmentRowOf(26484)).toBeNull();
  });

  it('prices are in the shapes the API answers with', () => {
    const mapping = rawMapping();
    const latest = rawLatest();

    expect(Array.isArray(mapping)).toBe(true);
    expect(mapping.find((row) => row.id === 4151)).toMatchObject({ name: 'Abyssal whip', icon: 'Abyssal whip.png' });
    expect(Object.keys(latest)).toEqual(['data']);
    expect(latest.data['4151']).toMatchObject({ high: expect.any(Number), low: expect.any(Number) });
    // Not every item has a price: a charged blowpipe is not traded, the empty one is.
    expect(latest.data['12926']).toBeUndefined();
    expect(latest.data['12924']).toBeDefined();
  });

  it('monster rows carry the attributes the calculator lists', () => {
    const rows = rawMonsterRows();
    const pages = new Set(rows.map((row) => row.page_name));

    for (const page of ['Vorkath', 'Zulrah', "K'ril Tsutsaroth", 'Dagannoth Rex', 'TzKal-Zuk', 'Yama', 'Great Olm', 'Bryophyta', 'Obor', 'Kraken', 'Abyssal Sire', 'Gargoyle']) {
      expect(pages.has(page), page).toBe(true);
    }
    const vorkath = rows.filter((row) => row.page_name === 'Vorkath');
    expect(vorkath).toHaveLength(2);
    for (const row of vorkath) expect(row.attribute).toEqual(['dragon', 'undead', 'fiery']);
    // Listed by the calculator without an attribute: known to have none.
    expect(rows.find((row) => row.page_name === 'Zulrah').attribute).toEqual([]);
    // Not in the calculator at all: no field, which reads as unknown.
    const whirlpool = rows.find((row) => row.page_name === 'Kraken' && row.name === 'Whirlpool');
    expect(Object.hasOwn(whirlpool, 'attribute')).toBe(false);
  });

  it('the boss pages are whole', () => {
    expect(bossWikitext()).toContain('==List of bosses==');
    expect(bossWikitext().split('\n|-').length).toBeGreaterThan(40);
    expect(ladderWikitext().match(/^==[^=].*tier.*==\s*$/gim).length).toBeGreaterThanOrEqual(6);
    expect(bossWikitext()).not.toContain('\r');
    expect(ladderWikitext()).not.toContain('\r');
  });

  it('money making, combat achievements and quests are complete lists of small rows', () => {
    expect(rawMoneyMaking()).toHaveLength(642);
    for (const row of rawMoneyMaking()) {
      expect(Object.keys(row)).toEqual(['page_name', 'value']);
      // GP per hour as the bucket gives it: a decimal number in a string, below zero for a loss.
      expect(row.value).toMatch(/^-?\d+(\.\d+)?$/);
    }
    expect(rawCombatAchievements()).toHaveLength(655);
    for (const row of rawCombatAchievements()) expect(Object.keys(row)).toEqual(['name', 'tier', 'monster', 'id']);
    expect(questNames()).toHaveLength(232);
    expect(questNames()).toEqual(expect.arrayContaining(["Cook's Assistant", 'Dragon Slayer II', 'Desert Treasure II - The Fallen Empire']));
  });

  it('the folder stays under 3 MB', () => {
    const bytes = readdirSync(FIXTURE_DIR, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .reduce((sum, entry) => sum + statSync(path.join(entry.parentPath, entry.name)).size, 0);

    expect(bytes).toBeGreaterThan(1_000_000);
    expect(bytes).toBeLessThan(3_000_000);
  });

  it('hands out values that cannot be changed by a test', () => {
    expect(rawItemRows()).toBe(rawItemRows());
    expect(() => rawItemRows().push({})).toThrow(TypeError);
    expect(() => { bank('mid')[0].qty = 2; }).toThrow(TypeError);
    expect(() => { rawPage(GOLDEN[0]).content = ''; }).toThrow(TypeError);
  });
});

describe('data.js', () => {
  it('accountWith leaves out the sections it was not given', () => {
    const account = accountWith({ bank: bank('mid'), skills: { attack: { level: 80, xp: 1986068, rank: null } } });

    expect(account.rsn).toBe('Test Main');
    expect(Object.keys(account.sections).sort()).toEqual(['bank', 'skills']);
    expect(account.sections.bank).toEqual({ value: { items: bank('mid') }, at: FIXTURE_NOW - 3 * HOUR, source: 'exporter' });
    expect(account.sections.skills).toEqual({
      value: { attack: { level: 80, xp: 1986068, rank: null } },
      at: FIXTURE_NOW - 3 * HOUR,
      source: 'exporter',
    });
    expect(accountWith({}).sections).toEqual({});
    expect(accountWith({ bank: undefined, quests: null }).sections).toEqual({});
    // Only the bank is known, so the owned pool is not the whole account.
    expect(poolComplete(account)).toBe(false);
    expect(ownedCounts(account).get(4151)).toBe(1);
  });

  it('accountWith gives the bank the source it was asked for', () => {
    const fromFile = accountWith({ bank: bank('mid'), inventory: [] }, { bankSource: 'questhelper' });

    expect(fromFile.sections.bank.source).toBe('questhelper');
    expect(fromFile.sections.bank.at).toBe(FIXTURE_NOW - 3 * HOUR);
    expect(fromFile.sections.inventory.source).toBe('exporter');
    expect(accountWith({ bank: bank('mid') }).sections.bank.source).toBe('exporter');
    expect(() => accountWith({ bank: bank('mid') }, { bankSource: 'hiscores' })).toThrow(/hiscores/);
  });

  it('accountWith with an empty inventory and no worn items gives a complete owned pool', () => {
    const account = accountWith({ bank: bank('edge'), inventory: [], equipment: [] });

    expect(account.sections.inventory.value).toEqual({ items: [] });
    expect(poolComplete(account)).toBe(true);
    expect(ownedCounts(account).get(995)).toBe(100000);
  });

  it('accountWith stores every section under a source the account model allows for it', () => {
    const account = accountWith({
      bank: bank('early'),
      inventory: [],
      equipment: [],
      skills: { slayer: { level: 30, xp: 13363, rank: null } },
      quests: { "Cook's Assistant": 'FINISHED' },
      slayer: { task: null, amount: null, initialAmount: null, location: null, points: 120, streak: 14, bossName: null, master: null, unlocks: null, autoKill: null },
      ca: { tiers: [{ name: 'Easy', completed: 3, total: 38 }] },
      activities: { Vorkath: 50 },
    });

    for (const [name, section] of Object.entries(account.sections)) {
      expect(SECTION_SOURCES[name], name).toContain(section.source);
      expect(section.at, name).toBe(FIXTURE_NOW - 3 * HOUR);
    }
    expect(Object.keys(account.sections)).toHaveLength(8);
    // Kill counts come from the hiscores only; every other section here is the exporter's.
    expect(account.sections.activities.source).toBe('hiscores');
    expect(Object.values(account.sections).filter((section) => section.source === 'exporter')).toHaveLength(7);
  });

  it('accountWith merges manual entries into the empty ones and builds a new account every time', () => {
    const account = accountWith({ bank: bank('mid'), manual: { unusable: [4151], variantChoice: { vorkath: 'Vorkath/Strategies#g1' } } });

    expect(account.manual).toEqual({
      owned: [],
      unlocks: {},
      quests: {},
      unusable: [4151],
      variantChoice: { vorkath: 'Vorkath/Strategies#g1' },
      slayerVariant: {},
    });
    const other = accountWith({ bank: bank('mid') });
    account.sections.bank.value.items.push({ id: 1, qty: 1 });
    expect(other.sections.bank.value.items).toHaveLength(77);
    expect(bank('mid')).toHaveLength(77);
  });

  it('accountWith refuses a key that is neither a section nor manual', () => {
    expect(() => accountWith({ invetory: [] })).toThrow(/invetory/);
  });

  it('FIXTURE_NOW is noon UTC on 13 October 2026', () => {
    expect(new Date(FIXTURE_NOW).toISOString()).toBe('2026-10-13T12:00:00.000Z');
  });
});

describe('the fixture cutter', () => {
  it('names a page file by its title in lower case with dashes', () => {
    expect(pageSlug('Fortis Colosseum/Strategies')).toBe('fortis-colosseum-strategies');
    expect(pageSlug("K'ril Tsutsaroth/Strategies")).toBe('k-ril-tsutsaroth-strategies');
    expect(pageSlug('One-defence pure')).toBe('one-defence-pure');
    expect(pageSlug('Free-to-play Melee training')).toBe('free-to-play-melee-training');
  });

  const whip = '<span class="plink-template">[[File:Abyssal whip.png|link=Abyssal whip]]</span>[[Abyssal whip|Abyssal whip]]';
  const marker = '\'"`UNIQ--ref-000000AB-QINU`"\'';

  it('reduces an item token to its picture and link', () => {
    expect(reduceCell(whip)).toBe('[[File:Abyssal whip.png|link=Abyssal whip]]');
    expect(reduceCell('<span class="plinkp-template">[[File:Ghrazi rapier.png|link=Ghrazi rapier]]</span>')).toBe(
      '[[File:Ghrazi rapier.png|link=Ghrazi rapier]]',
    );
    expect(reduceCell('[[File:Rune sword.png|30px|link=Rune sword]]')).toBe('[[File:Rune sword.png|link=Rune sword]]');
  });

  it('keeps the text between tokens and every spelling of a line break', () => {
    const cell = `${whip} /<br>\n${whip} +</br>${whip}<br/>${whip} &gt; ${whip}<br />or ${whip}`;
    const token = '[[File:Abyssal whip.png|link=Abyssal whip]]';

    expect(reduceCell(cell)).toBe(`${token} /<br>\n${token} +</br>${token}<br/>${token} &gt; ${token}<br />or ${token}`);
  });

  it('removes strip markers and every other tag, and keeps what the tags enclose', () => {
    const cell = `${whip}${marker}<sup><span title="It is 1 > 0." style="cursor:help;">skip</span></sup> ><br>${whip} <small>([[Ruins of Camdozaal]])</small>`;

    expect(reduceCell(cell)).toBe(
      '[[File:Abyssal whip.png|link=Abyssal whip]]skip ><br>[[File:Abyssal whip.png|link=Abyssal whip]] ([[Ruins of Camdozaal]])',
    );
  });

  it('keeps a plain link after a token when it names something else', () => {
    // Both are real cells of Volcanic Mine: the link after the picture is not the picture's item.
    expect(reduceCell('<span class="plinkp-template">[[File:Dragon mace.png|link=Dragon mace]]</span>[[Mace]]s /')).toBe(
      '[[File:Dragon mace.png|link=Dragon mace]][[Mace]]s /',
    );
    expect(
      reduceCell('<span class="plinkp-template">[[File:Blisterwood flail.png|link=Blisterwood flail]]</span>[[Ivandis flail|Silver flail]]'),
    ).toBe('[[File:Blisterwood flail.png|link=Blisterwood flail]][[Ivandis flail|Silver flail]]');
    // A trailing link without a picture is one more alternative (amendment 5.1 step 7).
    expect(reduceCell(`${whip} /[[Rada's blessing 2|2]]`)).toBe("[[File:Abyssal whip.png|link=Abyssal whip]] /[[Rada's blessing 2|2]]");
    // Underscores are spaces in a link target.
    expect(reduceCell('[[File:Abyssal whip.png|link=Abyssal_whip]][[Abyssal whip|whip]]')).toBe('[[File:Abyssal whip.png|link=Abyssal_whip]]');
  });
});

describe('saved.mjs', () => {
  let warn;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  it('savedRoot reads the value after --saved', () => {
    expect(savedRoot(['node', 'script.mjs', '--saved', 'E:\\data\\gearscape-saved'])).toBe('E:\\data\\gearscape-saved');
    expect(savedRoot(['--out', 'x', '--saved', '/srv/saved'])).toBe('/srv/saved');
    expect(warn).not.toHaveBeenCalled();
  });

  it('savedRoot fails with a usage line when the folder is not given', () => {
    for (const argv of [[], ['--saved'], ['--saved', ''], ['--saved', '--out'], ['saved', 'x']]) {
      expect(() => savedRoot(argv), JSON.stringify(argv)).toThrow(/usage: .*--saved <dir>/);
    }
  });

  it('savedRoot refuses a path inside a RuneLite folder', () => {
    for (const dir of ['C:\\Users\\someone\\.runelite', '/home/someone/.runelite/profiles2', 'D:\\x\\.RuneLite\\y']) {
      expect(() => savedRoot(['--saved', dir]), dir).toThrow(/\.runelite/);
    }
  });

  it('savedRoot warns once when a folder of the path is named Temp or tmp', () => {
    for (const dir of ['C:\\Users\\someone\\AppData\\Local\\Temp\\claude\\scratchpad', '/tmp/saved', 'D:\\TEMP']) {
      warn.mockClear();
      expect(savedRoot(['--saved', dir])).toBe(dir);
      expect(warn, dir).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(/stable copy/);
    }
    // A folder that only contains the word is not a temp folder.
    warn.mockClear();
    savedRoot(['--saved', 'E:\\Koding\\temperature-data\\tmpfiles']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('loadSaved names the path of a file that is missing', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'gearscape-saved-'));
    try {
      expect(() => loadSaved(dir)).toThrow(new RegExp(`${path.basename(dir)}.*recpages_0\\.json`));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
