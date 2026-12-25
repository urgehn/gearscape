// The fixtures under test/fixtures/setup and the helpers that hand them to the tests. The
// files are cut from saved wiki data by scripts/fixtures/cut-setup-fixtures.mjs; what is pinned
// here is what later tests rely on, so a re-cut that loses one of these fails here first.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSaved, savedRoot } from '../../../scripts/data/saved.mjs';
import { emptyPlaystyle } from '../../../src/shared/playstyle/model.js';
import { emptyTrading } from '../../../src/shared/trading/model.js';
import {
  SKILLING_GOLDEN as SKILLING_GOLDEN_OF_THE_CUTTER,
  WILDERNESS_GOLDEN as WILDERNESS_GOLDEN_OF_THE_CUTTER,
  allBanks,
  extraProblems,
  pageSlug,
  reduceCell,
  skillingNames,
} from '../../../scripts/fixtures/cut-setup-fixtures.mjs';
import { SKILLING_FIXTURE_LIMIT, TOOL_PAGES } from '../../../scripts/fixtures/cut-skilling-fixtures.mjs';
import { WILDERNESS_FIXTURE_LIMIT } from '../../../scripts/fixtures/cut-wilderness-fixtures.mjs';
import { SECTION_SOURCES } from '../../../src/shared/account.js';
import { ownedCounts, poolComplete } from '../../../src/shared/items/owned.js';
import { resolveName } from '../../../src/shared/items/wikiIndex.js';
import {
  FIXTURE_NOW,
  GOLDEN,
  SKILLING_GOLDEN,
  SLAYER_GOLDEN,
  WILDERNESS_GOLDEN,
  accountWith,
  aliases,
  bank,
  bossWikitext,
  deathItems,
  deathPages,
  equipment,
  groups,
  index,
  ladderWikitext,
  parsedPage,
  questNames,
  rawBucketRows,
  rawCombatAchievements,
  rawDeathPages,
  rawItemRows,
  rawLatest,
  rawMapping,
  rawMoneyMaking,
  rawMonsterRows,
  rawPage,
  skillingBucketRows,
  skillingPageEntry,
  skillingParsedPage,
  skillingRawPage,
  toolPages,
  weaponLists,
  wildernessBucketRows,
  wildernessParsedPage,
  wildernessRawPage,
} from './data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = path.resolve(HERE, '../../fixtures/setup');
// The names the slices must hold besides those the pages name, as the cutter reads them.
const EXTRA = JSON.parse(readFileSync(path.resolve(HERE, '../../../scripts/fixtures/setup-extra-names.json'), 'utf8'));
const HOUR = 60 * 60 * 1000;
const BANKS = ['early', 'mid', 'late', 'edge', 'void', 'sets', 'skiller', 'skiller-low'];

// The link targets of a bucket cell's item tokens, in the order they stand in the cell.
const linkTargets = (cell) => [...cell.matchAll(/\|link=([^\]|]*)/g)].map((match) => match[1]);
const itemRowsOf = (id) => rawItemRows().filter((row) => (row.item_id ?? []).includes(String(id)));
const equipmentRowOf = (id) => equipment().find((row) => row.id === id) ?? null;

describe('fixtures', () => {
  it('the 13 golden pages are present with content', () => {
    const files = readdirSync(path.join(FIXTURE_DIR, 'pages')).sort();

    // The twelve of stage 2a and the Abyssal Sire (the set alternative plan, task 1).
    expect(GOLDEN).toHaveLength(13);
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

  it('the thirteen golden pages and their bucket rows are those of stage 2a and the Abyssal Sire', () => {
    // The five gear pages of stage 3a lie in test/fixtures/slayer: nothing here counts them.
    const pageDir = path.join(FIXTURE_DIR, 'pages');
    const titles = readdirSync(pageDir).map((file) => JSON.parse(readFileSync(path.join(pageDir, file), 'utf8')).title);
    const bucketPages = [...new Set(rawBucketRows().map((row) => row.page_name))];

    expect(titles.sort()).toEqual([...GOLDEN].sort());
    expect(bucketPages.sort()).toEqual([...GOLDEN].sort());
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
    // Counted on the cut of 2026-10-16: eight gear tables, the one inventory "Melee and ranged"
    // with its rune pouch, no worn gear and no loadout.
    ['Abyssal Sire/Strategies', [8, 1, 0, 1, 0]],
  ];

  it('template counts on the raw wikitext are the ones measured on 2026-10-13 and 2026-10-16', () => {
    expect(TEMPLATE_COUNTS.map(([title]) => title)).toEqual(GOLDEN);
    for (const [title, counts] of TEMPLATE_COUNTS) {
      const { content } = rawPage(title);
      expect(TEMPLATES.map((pattern) => (content.match(pattern) ?? []).length), title).toEqual(counts);
    }
  });

  it('bucket rows per page', () => {
    // One row per gear table, so the first column of the table above.
    expect(GOLDEN.map((title) => rawBucketRows(title).length)).toEqual([6, 3, 3, 15, 3, 4, 2, 5, 3, 1, 5, 3, 8]);
    // 53 of the twelve pages of stage 2a and the Sire's 8.
    expect(rawBucketRows()).toHaveLength(61);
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
    const allowed = ['page_name', 'page_name_sub', 'item_name', 'item_id', 'version_anchor', 'default_version', 'tradeable', 'value'];

    for (const row of rows) {
      expect(Object.keys(row).filter((key) => !allowed.includes(key)), row.page_name_sub).toEqual([]);
      expect(row.page_name).toBeTypeOf('string');
      // As the bucket answers: a number where the wiki has a value, no field where it has none.
      if (Object.hasOwn(row, 'value')) expect(row.value, row.page_name_sub).toBeTypeOf('number');
    }
    // Every dose of a potion page, so that a name without a dose can mean any dose.
    const doses = rows.filter((row) => row.page_name === 'Prayer potion').flatMap((row) => row.item_id);
    expect(doses).toEqual(expect.arrayContaining(['2434', '139', '141', '143']));
    // The three names of amendment 6.2 that are not equipment.json names.
    for (const id of [20657, 9757, 5698]) expect(itemRowsOf(id), String(id)).not.toEqual([]);
  });

  it("fixtures: the item rows carry the wiki's values", () => {
    // The values of plan section 2.1 (SAVED\wilderness\wiki\item-values.json), each of an item
    // the slice holds: untradeable items have one as well.
    for (const [id, name, value] of [[6570, 'Fire cape', 65007], [10551, 'Fighter torso', 65006], [12954, 'Dragon defender', 68007], [7462, 'Barrows gloves', 100000]]) {
      const rows = itemRowsOf(id);
      expect(rows.map((row) => row.item_name), name).toEqual([name]);
      expect(rows[0].value, name).toBe(value);
      expect(rows[0].tradeable, name).toBe(false);
    }
    // Every row with a numeric id carries one (README): 3543 of the 3607; the 64 without an id have
    // none. (2140 of 2191 before the items of the progress fixtures' quests, 2026-10-15; 2830 of
    // 2894 before the quests of the milestones joined them, task 6; 2861 of 2925 before the Abyssal
    // Sire, whose page adds four rows with an id: Bloodbark gauntlets, Ash sanctifier and the two of
    // Sailors' amulet, charged and inert; 2865 of 2929 before the sets table, whose names add one row
    // with an id, Tzhaar-ket-em, the one companion of obsidian armour the slices lacked; 2866 of 2930
    // before the pages the classes of consumables name since the bank takes over the empty cells; 2879
    // of 2943 before the skilling gear pages and the items of the skilling table; 3495 of 3559 before what
    // the skilling places pack; 3538 of 3602 before the crossbows of the Hallowed Sepulchre.)
    const withId = rawItemRows().filter((row) => (row.item_id ?? []).some((id) => /^\d+$/.test(id)));
    expect(rawItemRows()).toHaveLength(3607);
    expect(withId).toHaveLength(3543);
    expect(withId.every((row) => Number.isFinite(row.value))).toBe(true);
    expect(rawItemRows().filter((row) => !withId.includes(row)).some((row) => Object.hasOwn(row, 'value'))).toBe(false);
  });

  it('every name of setup-extra-names.json has an item row, and every equipment name an equipment row of exactly that spelling', () => {
    const slices = { itemRows: rawItemRows(), equipment: equipment() };
    const equipmentNames = new Set(equipment().map((row) => row.name));
    const itemNames = new Set(rawItemRows().flatMap((row) => [row.item_name ?? '', row.page_name]).map((name) => name.toLowerCase()));

    expect(Object.keys(EXTRA).sort()).toEqual(['bankItems', 'equipment', 'extraBanks', 'ids', 'names', 'questItems']);
    // By the cutter's own rule, over the slices it cut; the quest items among them.
    expect(extraProblems(EXTRA, slices)).toEqual([]);
    for (const name of EXTRA.equipment) expect(equipmentNames.has(name), name).toBe(true);
    expect(new Set(EXTRA.equipment).size).toBe(EXTRA.equipment.length);
    expect(new Set(EXTRA.names).size).toBe(EXTRA.names.length);
    // The quest items once each in lower case, sorted (cut-progress-fixtures.mjs writes them so).
    expect(new Set(EXTRA.questItems.map((name) => name.toLowerCase())).size).toBe(EXTRA.questItems.length);
    expect([...EXTRA.questItems].sort((a, b) => a.localeCompare(b, 'en'))).toEqual(EXTRA.questItems);
    for (const name of EXTRA.questItems) expect(itemNames.has(name.toLowerCase()), name).toBe(true);

    // equipment.json spells four names with capitals the wiki's item rows do not have. The
    // curated tables resolve a worn item by its exact equipment name, so the wiki's spelling
    // would resolve to nothing; the item rows, compared in lower case, cannot tell the two apart.
    for (const [written, wiki] of [
      ['Boots of Brimstone', 'Boots of brimstone'],
      ['Staff of the Dead', 'Staff of the dead'],
      ['Staff of Light', 'Staff of light'],
      ['Staff of Balance', 'Staff of balance'],
    ]) {
      expect(EXTRA.equipment, written).toContain(written);
      expect(equipmentNames.has(written), written).toBe(true);
      expect(equipmentNames.has(wiki), wiki).toBe(false);
      expect(itemNames.has(wiki.toLowerCase()), wiki).toBe(true);
      expect(extraProblems({ equipment: [wiki], names: [], ids: [] }, slices), wiki).toEqual([`no equipment row is named "${wiki}"`]);
    }

    // The inventory items the required-items table names (plan task 7), by item row.
    for (const name of ['Bag of salt', 'Ice cooler', 'Fungicide spray', 'Rock hammer', 'Rock thrownhammer', 'Granite hammer', 'Fishing explosive', 'Slayer bell', 'Crystal chime', 'Rope']) {
      expect(EXTRA.names, name).toContain(name);
    }
    // "Fungicide spray" is a page: its eleven item rows are the sprayer with 0 to 10 charges.
    expect(rawItemRows().filter((row) => row.page_name === 'Fungicide spray').map((row) => row.item_name).sort()).toEqual(
      [0, 1, 10, 2, 3, 4, 5, 6, 7, 8, 9].map((charges) => `Fungicide spray ${charges}`),
    );
    // Both versions of an equipment name are kept: only the lit lantern protects.
    expect(equipment().filter((row) => row.name === 'Bug lantern').map((row) => [row.id, row.version, row.slot])).toEqual([
      [7053, 'Lit', 'shield'],
      [7051, 'Unlit', 'shield'],
    ]);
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

  it('the edge bank holds the thirteen ids of rule 10a and the Fighter torso (or)', () => {
    const edge = bank('edge');
    const byId = new Map(edge.map((item) => [item.id, item.qty]));
    const nameOf = (id) => equipmentRowOf(id)?.name ?? itemRowsOf(id)[0].item_name;
    const names = edge.map((item) => nameOf(item.id));

    expect([...byId.keys()].sort((a, b) => a - b)).toEqual(
      [385, 995, 1201, 2434, 4151, 4716, 4896, 4944, 11774, 13379, 13380, 13381, 28067, 33480],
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

  it('fixtures: the edge bank holds the Fighter torso (or)', () => {
    // An ornamented copy on a page of its own, which the death table reaches only through the
    // alias family of the Fighter torso (Wilderness plan D25). The cutter appends it to the bank
    // from the bankItems of setup-extra-names.json.
    expect(EXTRA.bankItems).toEqual({ edge: [{ id: 28067, qty: 1, name: 'Fighter torso (or)' }] });
    expect(bank('edge').at(-1)).toEqual({ id: 28067, qty: 1 });
    expect(itemRowsOf(28067)).toEqual([expect.objectContaining({ page_name: 'Fighter torso (or)', item_name: 'Fighter torso (or)', tradeable: false })]);
    expect(equipmentRowOf(28067)).toMatchObject({ name: 'Fighter torso (or)', slot: 'body' });
    expect(aliases()['28067']).toBe(10551);
    expect(equipmentRowOf(10551)).toMatchObject({ name: 'Fighter torso' });
    // Not the name of the death table: the copy's own page is not the Fighter torso's.
    expect(itemRowsOf(28067)[0].page_name).not.toBe('Fighter torso');
    const banks = JSON.parse(readFileSync(path.join(FIXTURE_DIR, 'banks.json'), 'utf8'));
    expect(banks.edge.describe).toMatch(/an ornamented copy on a page of its own\.$/);
    expect(banks.edge.items.at(-1)).toEqual({ id: 28067, qty: 1, name: 'Fighter torso (or)' });
  });

  it('fixtures: banks.json holds early, mid, late, edge, void, sets, skiller and skiller-low, and every item of a bank has a row', () => {
    const banks = JSON.parse(readFileSync(path.join(FIXTURE_DIR, 'banks.json'), 'utf8'));
    // The three of the saved file, the cutter's own edge bank, then the four of the extra file
    // (set alternative plan, task 4; stage 3b part 2 plan, task 1), in that order.
    expect(Object.keys(banks)).toEqual(BANKS);
    expect(Object.keys(EXTRA.extraBanks)).toEqual(['void', 'sets', 'skiller', 'skiller-low']);
    for (const name of ['void', 'sets']) {
      expect(banks[name], name).toEqual(EXTRA.extraBanks[name]);
      expect(bank(name), name).toEqual(EXTRA.extraBanks[name].items.map(({ id, qty }) => ({ id, qty })));
      // Each id is named as an item row of the slices names it.
      for (const { id, name: itemName } of banks[name].items) expect(itemRowsOf(id).map((row) => row.item_name), `${name} ${id}`).toContain(itemName);
    }
    const namesOf = (name) => banks[name].items.map((item) => item.name);

    // void: plain Void with the melee and ranger helms and no mage helm; Inquisitor's with its mace;
    // obsidian with its maul and the Berserker necklace; Justiciar; full Ahrim's with the Amulet of
    // the Damned; the switches of the Abyssal Sire (blowpipe, trident, claws, accumulator, Dramen
    // staff); food and prayer potions.
    expect(namesOf('void')).toEqual([
      'Void knight top', 'Void knight robe', 'Void knight gloves', 'Void melee helm', 'Void ranger helm',
      "Inquisitor's great helm", "Inquisitor's hauberk", "Inquisitor's plateskirt", "Inquisitor's mace",
      'Obsidian helmet', 'Obsidian platebody', 'Obsidian platelegs', 'Tzhaar-ket-om', 'Berserker necklace',
      'Justiciar faceguard', 'Justiciar chestguard', 'Justiciar legguards',
      "Ahrim's hood", "Ahrim's robetop", "Ahrim's robeskirt", "Ahrim's staff", 'Amulet of the Damned (full)',
      'Toxic blowpipe', 'Dragon dart', 'Trident of the Seas (full)', 'Abyssal whip', 'Dragon defender', 'Dragon claws', "Ava's accumulator", 'Dramen staff',
      'Slayer helmet (i)', 'Salve amulet(ei)', 'Fire cape', 'Barrows gloves', 'Shark', 'Prayer potion(4)',
    ]);
    expect(namesOf('void').filter((name) => name.startsWith('Void mage'))).toEqual([]);
    // sets: a mixed set of the Elite top and the plain robe with the three helms, the ranger helm as
    // its (or) version; inactive crystal armour and Bow of Faerdhinen; full Karil's with bolt racks
    // and no Amulet of the Damned; Blood Moon with its chestplate broken; Eclipse Moon without atlatl
    // darts; Dharok's helm alone, at 100; Torva; raid weapons; food and prayer potions.
    expect(namesOf('sets')).toEqual([
      'Elite void top', 'Void knight robe', 'Void knight gloves', 'Void melee helm', 'Void ranger helm (or)', 'Void mage helm',
      'Crystal helm (inactive)', 'Crystal body (inactive)', 'Crystal legs (inactive)', 'Bow of Faerdhinen (inactive)',
      "Karil's coif", "Karil's leathertop", "Karil's leatherskirt", "Karil's crossbow", 'Bolt rack',
      'Blood Moon helm', 'Blood Moon tassets', 'Blood Moon chestplate (broken)', 'Dual macuahuitl',
      'Eclipse Moon helm', 'Eclipse Moon chestplate', 'Eclipse Moon tassets', 'Eclipse atlatl',
      "Dharok's helm 100",
      'Torva full helm', 'Torva platebody', 'Torva platelegs',
      'Twisted bow', 'Sanguinesti staff', 'Scythe of Vitur', 'Dragon claws', "Ava's accumulator", 'Shark', 'Prayer potion(4)',
    ]);
    expect(namesOf('sets').some((name) => /amulet of the damned|atlatl dart/i.test(name))).toBe(false);
    // The copies the rules must tell apart, by their versions.
    expect(equipmentRowOf(26475)).toMatchObject({ name: 'Void ranger helm (or)', slot: 'head' });
    expect(aliases()['26475']).toBe(11664);
    expect(equipmentRowOf(29067)).toMatchObject({ name: 'Blood moon chestplate', version: 'Broken' });
    expect(equipmentRowOf(23973)).toMatchObject({ name: 'Crystal helm', version: 'Inactive' });
    expect(equipmentRowOf(25862)).toMatchObject({ name: 'Bow of Faerdhinen', version: 'Inactive' });
    expect(equipmentRowOf(4880)).toMatchObject({ name: "Dharok's helm", version: '100' });
    // Stacks: darts, bolt racks, food and potions; every other item once.
    for (const name of ['void', 'sets']) {
      expect(banks[name].items.filter((item) => item.qty !== 1).map((item) => [item.id, item.qty]), name).toEqual(
        name === 'void' ? [[11230, 2000], [385, 100], [2434, 20]] : [[4740, 500], [385, 100], [2434, 20]],
      );
    }
    // At the levels of the late and the mid bank (scripts/smoke-profile.mjs, LEVELS).
    expect(banks.void.describe).toMatch(/^Invented, Void-centred, at the levels of the late bank/);
    expect(banks.sets.describe).toMatch(/^Invented, many kinds of sets, at the levels of the mid bank/);
  });

  it('fixtures: the banks skiller and skiller-low are the mid bank with skilling gear', () => {
    const banks = JSON.parse(readFileSync(path.join(FIXTURE_DIR, 'banks.json'), 'utf8'));
    const { skiller, 'skiller-low': low } = banks;
    const own = skiller.items.slice(banks.mid.items.length);
    expect(skiller.items.slice(0, banks.mid.items.length)).toEqual(banks.mid.items);
    // Section 8 of the stage 3b part 2 plan, in its order.
    expect(own.map((item) => item.name)).toEqual([
      'Rune pickaxe', 'Dragon axe', 'Graceful hood', 'Graceful cape', 'Graceful top', 'Graceful legs', 'Graceful gloves', 'Graceful boots',
      'Prospector helmet', 'Prospector jacket', 'Angler hat', 'Angler top', 'Varrock armour 2', 'Mining gloves', 'Amulet of glory(4)', 'Coal bag',
      'Harpoon', 'Hammer', 'Knife', 'Chisel', 'Tinderbox',
    ]);
    expect(own.every((item) => item.qty === 1)).toBe(true);
    expect(low.items).toEqual([...skiller.items, { id: 11920, qty: 1, name: 'Dragon pickaxe' }]);
    for (const { id, name } of low.items.slice(banks.mid.items.length)) expect(itemRowsOf(id).map((row) => row.item_name), name).toContain(name);
    // Graceful lies in a bank under the id of its inventory version; equipment.json has the worn one.
    expect(itemRowsOf(11850)).toEqual([expect.objectContaining({ page_name_sub: 'Graceful hood#Inventory' })]);
    expect(equipmentRowOf(11850)).toBeNull();
    expect(equipmentRowOf(11851)).toMatchObject({ name: 'Graceful hood', version: 'Worn', slot: 'head' });
    expect(skiller.describe).toMatch(/^Invented, for skilling, at the levels of the mid bank: /);
    expect(low.describe).toMatch(/^Invented, for skilling, at the levels of the mid bank but Mining 45 and Attack 30: /);
  });

  it('fixtures: an extra bank that is like another holds its items first, and is refused where that cannot be', () => {
    const shark = { id: 385, qty: 5, name: 'Shark' };
    const coins = { id: 995, qty: 100, name: 'Coins' };
    const knife = { id: 946, qty: 1, name: 'Knife' };
    const written = { small: { describe: 'One.', items: [shark] } };
    expect(allBanks(written, { bankItems: { small: [coins] }, extraBanks: { more: { describe: 'Two.', like: 'small', items: [knife] } } })).toEqual({
      small: { describe: 'One.', items: [shark, coins] },
      more: { describe: 'Two.', items: [shark, coins, knife] },
    });
    expect(allBanks(written, {})).toEqual(written);
    expect(() => allBanks(written, { extraBanks: { small: { describe: 'Two.', items: [knife] } } })).toThrow('extraBanks names a bank that exists already: "small"');
    expect(() => allBanks(written, { extraBanks: { more: { describe: 'Two.', like: 'large', items: [knife] } } })).toThrow('the bank "more" is like "large", which is no bank before it');
    expect(() => allBanks(written, { extraBanks: { more: { describe: 'Two.', like: 'small', items: [shark] } } })).toThrow('the bank "more" holds 385 twice, its own and those of "small"');
    expect(() => allBanks(written, { bankItems: { large: [knife] } })).toThrow('bankItems names no bank "large"');
    const slices = { itemRows: rawItemRows(), equipment: equipment() };
    expect(extraProblems({ names: [], ids: [], extraBanks: { more: { describe: 'Two.', like: 7, items: [knife] } } }, slices)).toEqual(['extraBanks.more: like is the name of a bank']);
  });

  it('fixtures: the extra list names every piece, companion and enhancer of the sets table', () => {
    const { sets } = JSON.parse(readFileSync(path.resolve(HERE, '../../../src/shared/data/equipment-sets.json'), 'utf8'));
    const names = Object.values(sets).flatMap((set) => [
      ...set.pieces.flatMap((piece) => piece.anyOf ?? Object.values(piece.byClass).flat()), ...(set.companion?.anyOf ?? []), ...(set.enhancer?.anyOf ?? []),
    ]);
    for (const name of names) expect(EXTRA.equipment, name).toContain(name);
    for (const name of names) expect(equipment().some((row) => row.name === name), name).toBe(true);
  });

  it('fixtures: the slices hold every item the skilling table names, which the cutter reads off the table', () => {
    const table = JSON.parse(readFileSync(path.resolve(HERE, '../../../src/shared/data/skilling.json'), 'utf8'));
    const names = skillingNames(table);
    expect(names).toEqual(expect.arrayContaining(['Dragon axe (or)', 'Harpoon', "Amy's saw (off-hand)", 'Knife', 'Graceful hood (Trailblazer)', 'Mining gloves', 'Coal bag']));
    // The page's name of an item with an equipment row of another name gives that row's name.
    expect(names).not.toContain('Dragon pickaxe (or) (Trailblazer Reloaded)');
    expect(names).toContain('Dragon pickaxe (or) (Trailblazer)');
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(index().idsOfName(name).length + index().idsOfPage(name).length, name).toBeGreaterThan(0);
    expect(skillingNames(null)).toEqual([]);
  });

  it('fixtures: the slices hold every item the six pages name', () => {
    // Every item token of the bucket rows of the six Wilderness pages names an item or a group of
    // the slices: 238 names, counted after the cut of 2026-10-15.
    const targets = new Set(wildernessBucketRows().flatMap((row) => Object.values(JSON.parse(row.json)['Recommended Equipment'] ?? {}).flat()).flatMap(linkTargets));
    expect(targets.size).toBe(238);
    for (const name of targets) expect(resolveName(index(), groups(), name, null).kind, name).not.toBe('text');
    // The items the selection tests of W§8 name, among them.
    for (const name of [
      'Proselyte sallet', 'Helm of Neitiznot', 'Fire cape', 'Ardougne cloak 2', 'Fighter torso', "Black d'hide body", 'Rune boots',
      "Explorer's ring 2", 'Salve amulet(ei)', "Black d'hide chaps", 'Dragon defender', 'Unholy book', 'Barrows gloves', 'Combat bracelet',
      'Trident of the Seas', 'Occult necklace', "Ahrim's robetop", 'Scythe of Vitur', 'Ultor ring', 'Torva full helm', 'Infernal cape',
      'Ferocious gloves', 'Sanguinesti staff', "Elidinis' ward (f)", 'Book of the Dead', 'Voidwaker', 'Dragon claws', 'Bow of Faerdhinen',
      "Viggora's chainmace",
    ]) {
      expect(index().idsOfName(name).length + index().idsOfPage(name).length, name).toBeGreaterThan(0);
    }
    // Their bosses' monster rows.
    const pages = new Set(rawMonsterRows().map((row) => row.page_name));
    for (const page of ["Vet'ion", "Calvar'ion", 'Callisto', 'Chaos Elemental', 'Crazy archaeologist', 'King Black Dragon']) expect(pages.has(page), page).toBe(true);
    // And the copies the Wilderness tests hold with their alias rows (task 3 of the plan).
    for (const id of [24175, 24223, 24186, 28067, 19722, 19641, 12924, 12926, 12788, 861, 12786, 4890, 27000]) {
      expect(itemRowsOf(id).length, String(id)).toBeGreaterThan(0);
    }
    for (const [copy, base] of [[28069, 10551], [19722, 12954], [27008, 12954], [19641, 11865], [25179, 11865], [27000, 8839]]) {
      expect(aliases()[String(copy)], String(copy)).toBe(base);
    }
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

  it('the folder stays under 3.6 MB', () => {
    const bytes = readdirSync(FIXTURE_DIR, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .reduce((sum, entry) => sum + statSync(path.join(entry.parentPath, entry.name)).size, 0);

    // 3.53 MB as cut on 2026-12-12 with the members of the groups of clothing (0.11 MB), 3.42 MB with
    // the items of the skilling gear pages and the skilling table;
    // 3.20 MB as cut on 2026-10-16 with the set pages (0.13 MB) and the banks void and sets (3.07 MB
    // before them, with the Abyssal Sire; 2.99 MB before it, with the items of the progress fixtures'
    // quests, the list questItems); the README states the limit.
    expect(bytes).toBeGreaterThan(1_000_000);
    expect(bytes).toBeLessThan(3_600_000);
    expect(readFileSync(path.join(FIXTURE_DIR, 'README.md'), 'utf8')).toContain('keeps\nit under 3.6 MB');
  });

  it('hands out values that cannot be changed by a test', () => {
    expect(rawItemRows()).toBe(rawItemRows());
    expect(() => rawItemRows().push({})).toThrow(TypeError);
    expect(() => { bank('mid')[0].qty = 2; }).toThrow(TypeError);
    expect(() => { rawPage(GOLDEN[0]).content = ''; }).toThrow(TypeError);
  });
});

describe('wilderness fixtures', () => {
  const WILDERNESS_DIR = path.resolve(HERE, '../../fixtures/wilderness');
  const filesOf = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  const GEAR_TABLE = /\{\{\s*Recommended[ _]equipment/gi;

  it('wilderness fixtures: the six pages are whole, parse into variants, and hold no account data', () => {
    const files = readdirSync(path.join(WILDERNESS_DIR, 'pages')).sort();

    expect(WILDERNESS_GOLDEN).toEqual([
      "Vet'ion/Strategies",
      "Calvar'ion/Strategies",
      'Callisto/Strategies',
      'Chaos Elemental/Strategies',
      'Crazy archaeologist/Strategies',
      'King Black Dragon/Strategies',
    ]);
    // The cutter of the slices names the same six pages.
    expect(WILDERNESS_GOLDEN_OF_THE_CUTTER).toEqual([...WILDERNESS_GOLDEN]);
    expect(files).toEqual(WILDERNESS_GOLDEN.map((title) => `${pageSlug(title)}.json`).sort());
    expect(WILDERNESS_GOLDEN.filter((title) => GOLDEN.includes(title))).toEqual([]);

    // The {{Recommended equipment}} templates of each raw page, and as many bucket rows; the
    // lengths are those of plan section 2.2.
    const tables = [1, 1, 2, 2, 1, 5];
    const lengths = [18266, 19542, 16199, 21654, 6177, 37442];
    WILDERNESS_GOLDEN.forEach((title, i) => {
      const page = wildernessRawPage(title);
      expect(Object.keys(page), title).toEqual(['title', 'revid', 'timestamp', 'content']);
      expect(page.title).toBe(title);
      // The gear pages were saved without revision ids.
      expect(page.revid, title).toBeNull();
      expect(page.timestamp, title).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
      expect(page.content.length, title).toBe(lengths[i]);
      expect((page.content.match(GEAR_TABLE) ?? []).length, title).toBe(tables[i]);
      expect(wildernessBucketRows(title), title).toHaveLength(tables[i]);

      const parsed = wildernessParsedPage(title);
      expect(parsed.crossCheck, title).toBe('ok');
      expect(parsed.variants.filter((variant) => variant.kind === 'table'), title).toHaveLength(tables[i]);
    });
    expect(wildernessBucketRows()).toHaveLength(12);
    expect(wildernessParsedPage("Vet'ion/Strategies").variants.map((variant) => variant.label)).toContain('Melee');
    expect(wildernessParsedPage('Callisto/Strategies').variants.filter((variant) => variant.kind === 'table').map((variant) => variant.label)).toEqual(['Ranged', 'Magic']);

    // No file holds a field of account data, at any depth.
    const ACCOUNT_KEYS = ['rsn', 'accountHash', 'displayName', 'bank', 'inventory'];
    const keysOf = (value) => {
      if (value === null || typeof value !== 'object') return [];
      return [...(Array.isArray(value) ? [] : Object.keys(value)), ...Object.values(value).flatMap(keysOf)];
    };
    const jsonFiles = filesOf(WILDERNESS_DIR).filter((entry) => entry.name.endsWith('.json'));
    // Six pages, their bucket rows and the death pages.
    expect(jsonFiles).toHaveLength(8);
    for (const entry of jsonFiles) {
      const keys = new Set(keysOf(JSON.parse(readFileSync(path.join(entry.parentPath, entry.name), 'utf8'))));
      expect(ACCOUNT_KEYS.filter((key) => keys.has(key)), entry.name).toEqual([]);
    }
    expect(filesOf(WILDERNESS_DIR).filter((entry) => !entry.name.endsWith('.json')).map((entry) => entry.name)).toEqual(['README.md']);
  });

  it('wilderness fixtures: the three death pages are whole, with their revisions', () => {
    // The revisions of plan section 2.1; the first line of the saved file is not part of the text.
    expect(rawDeathPages().map((page) => [page.title, page.revid, page.timestamp])).toEqual([
      ['(broken)', 15368866, '2026-10-08T22:16:15Z'],
      ['(l)', 15350283, '2026-09-18T09:45:07Z'],
      ['Perdu', 15367239, '2026-10-06T23:03:33Z'],
    ]);
    for (const page of rawDeathPages()) {
      expect(page.content, page.title).not.toMatch(/^<!--/);
      expect(page.content, page.title).not.toContain('\r');
    }
    expect(deathPages().get('(broken)')).toContain('==PvP breakable items==');
    expect(deathPages().get('(l)')).toContain('==Items==');
    // 58 lines of Perdu's list (plan section 2.1).
    expect(deathPages().get('Perdu').match(/\{\{StoreLine\|/g)).toHaveLength(58);
    // A new Map on every call.
    expect(deathPages()).not.toBe(deathPages());
  });

  it('wilderness fixtures: a title that is not one of the six is an error, not an empty answer', () => {
    expect(() => wildernessRawPage('Vorkath/Strategies')).toThrow(/Vorkath/);
    expect(() => wildernessBucketRows('Artio/Strategies')).toThrow(/Artio/);
  });

  it('wilderness fixtures: the folder stays under its limit', () => {
    const bytes = filesOf(WILDERNESS_DIR).reduce((sum, entry) => sum + statSync(path.join(entry.parentPath, entry.name)).size, 0);

    // 0.24 MB as cut on 2026-10-15; the README states the limit.
    expect(WILDERNESS_FIXTURE_LIMIT).toBe(300_000);
    expect(bytes).toBeGreaterThan(200_000);
    expect(bytes).toBeLessThan(WILDERNESS_FIXTURE_LIMIT);
    expect(readFileSync(path.join(WILDERNESS_DIR, 'README.md'), 'utf8')).toContain('keeps it under 0.30 MB');
  });

  it('wilderness fixtures: hand out values that cannot be changed by a test', () => {
    expect(() => { wildernessRawPage(WILDERNESS_GOLDEN[0]).content = ''; }).toThrow(TypeError);
    expect(() => wildernessBucketRows().push({})).toThrow(TypeError);
    expect(() => { rawDeathPages()[0].content = ''; }).toThrow(TypeError);
    expect(() => { deathItems().rows[0].repair = 0; }).toThrow(TypeError);
  });
});

describe('skilling fixtures', () => {
  const SKILLING_DIR = path.resolve(HERE, '../../fixtures/skilling');
  const filesOf = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  const GEAR_TABLE = /\{\{\s*Recommended[ _]equipment/gi;

  it('skilling fixtures: the twenty-three pages are whole, parse into variants, and hold no account data', () => {
    // The nineteen places of the skilling table, then the strategy pages of the four skilling bosses.
    expect(SKILLING_GOLDEN).toHaveLength(23);
    expect(SKILLING_GOLDEN.slice(19)).toEqual(['Tempoross/Strategies', 'Wintertodt/Strategies', 'Zalcano/Strategies', 'Hespori/Strategies']);
    // The cutter of the slices names the same pages, and no other folder holds one of them.
    expect(SKILLING_GOLDEN_OF_THE_CUTTER).toEqual([...SKILLING_GOLDEN]);
    expect(SKILLING_GOLDEN.filter((title) => [...GOLDEN, ...SLAYER_GOLDEN, ...WILDERNESS_GOLDEN].includes(title))).toEqual([]);
    expect(readdirSync(path.join(SKILLING_DIR, 'pages')).sort()).toEqual(SKILLING_GOLDEN.map((title) => `${pageSlug(title)}.json`).sort());

    // The {{Recommended equipment}} templates of each raw page, and as many bucket rows.
    const tables = [1, 1, 1, 1, 1, 2, 2, 1, 1, 1, 2, 1, 2, 1, 1, 1, 1, 1, 2, 5, 1, 1, 3];
    SKILLING_GOLDEN.forEach((title, i) => {
      const page = skillingRawPage(title);
      expect(Object.keys(page), title).toEqual(['title', 'revid', 'timestamp', 'content']);
      expect(page.title).toBe(title);
      // The gear pages were saved without revision ids.
      expect(page.revid, title).toBeNull();
      expect(page.timestamp, title).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
      expect((page.content.match(GEAR_TABLE) ?? []).length, title).toBe(tables[i]);
      expect(skillingBucketRows(title), title).toHaveLength(tables[i]);

      const parsed = skillingParsedPage(title);
      expect(parsed.crossCheck, title).toBe('ok');
      expect(parsed.variants.filter((variant) => variant.kind === 'table'), title).toHaveLength(tables[i]);
    });
    expect(skillingBucketRows()).toHaveLength(34);
    expect(skillingPageEntry('Volcanic Mine')).toMatchObject({ title: 'Volcanic Mine', checkedAt: FIXTURE_NOW, stale: false, aligned: true });
    expect(skillingParsedPage('Volcanic Mine').variants.map((variant) => variant.label)).toEqual(['Group', 'Solo']);

    // No file holds a field of account data, at any depth.
    const ACCOUNT_KEYS = ['rsn', 'accountHash', 'displayName', 'bank', 'inventory'];
    const keysOf = (value) => {
      if (value === null || typeof value !== 'object') return [];
      return [...(Array.isArray(value) ? [] : Object.keys(value)), ...Object.values(value).flatMap(keysOf)];
    };
    const jsonFiles = filesOf(SKILLING_DIR).filter((entry) => entry.name.endsWith('.json'));
    // The pages, their bucket rows and the two pages of the tools.
    expect(jsonFiles).toHaveLength(25);
    for (const entry of jsonFiles) {
      const keys = new Set(keysOf(JSON.parse(readFileSync(path.join(entry.parentPath, entry.name), 'utf8'))));
      expect(ACCOUNT_KEYS.filter((key) => keys.has(key)), entry.name).toEqual([]);
    }
    expect(filesOf(SKILLING_DIR).filter((entry) => !entry.name.endsWith('.json')).map((entry) => entry.name)).toEqual(['README.md']);
  });

  it('skilling fixtures: the slices hold the items the gear tables name', () => {
    const targets = new Set(skillingBucketRows().flatMap((row) => Object.values(JSON.parse(row.json)['Recommended Equipment'] ?? {}).flat()).flatMap(linkTargets));
    expect(targets.size).toBe(418);
    // Wintertodt's "Warm clothing" by slot, the Desert clothing of the sandstone rocks and Hunter camo are
    // groups of wiki-groups.json. "Crossbow (weapon)" is a page no item row is on, and "Defence" is a
    // link to the skill.
    const unknown = [...targets].filter((name) => resolveName(index(), groups(), name, null).kind === 'text').sort();
    expect(unknown).toEqual(['Crossbow (weapon)', 'Defence']);
    expect([...targets].filter((name) => resolveName(index(), groups(), name, null).kind === 'group' && /clothing|camo/.test(name)).sort()).toEqual([
      'Desert clothing', 'Hunter camo legs', 'Hunter camo top',
      ...['Body', 'Cape', 'Feet', 'Hands', 'Head', 'Leg', 'Neck', 'Ring', 'Shield'].map((slot) => `Warm clothing#${slot} slot`),
    ]);
  });

  it('skilling fixtures: the pages "Axe" and "Pickaxe", whole, for the levels of the tools', () => {
    expect(TOOL_PAGES).toEqual(['Axe', 'Pickaxe']);
    expect([...toolPages().keys()]).toEqual(TOOL_PAGES);
    expect(toolPages().get('Axe')).toContain('==Felling axes==');
    expect(toolPages().get('Pickaxe')).toContain('!Ticks between rolls');
    // A new Map on every call.
    expect(toolPages()).not.toBe(toolPages());
  });

  it('skilling fixtures: a title that is not one of them is an error, not an empty answer', () => {
    expect(() => skillingRawPage('Vorkath/Strategies')).toThrow(/Vorkath/);
    expect(() => skillingBucketRows('Axe')).toThrow(/Axe/);
  });

  it('skilling fixtures: the folder stays under its limit', () => {
    const bytes = filesOf(SKILLING_DIR).reduce((sum, entry) => sum + statSync(path.join(entry.parentPath, entry.name)).size, 0);

    // 0.75 MB as cut on 2026-12-12; the README states the limit.
    expect(SKILLING_FIXTURE_LIMIT).toBe(900_000);
    expect(bytes).toBeGreaterThan(600_000);
    expect(bytes).toBeLessThan(SKILLING_FIXTURE_LIMIT);
    expect(readFileSync(path.join(SKILLING_DIR, 'README.md'), 'utf8')).toContain('keeps it under 0.90 MB');
  });

  it('skilling fixtures: hand out values that cannot be changed by a test', () => {
    expect(() => { skillingRawPage(SKILLING_GOLDEN[0]).content = ''; }).toThrow(TypeError);
    expect(() => skillingBucketRows().push({})).toThrow(TypeError);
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
      focus: null,
      playstyle: emptyPlaystyle(),
      trading: emptyTrading(),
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

  it('stops on a name of the extra list that the saved data does not have', () => {
    const slices = { itemRows: rawItemRows(), equipment: equipment() };

    expect(extraProblems({ equipment: ['Abyssal whip'], names: ['Shark', 'shark', 'Prayer potion'], ids: [33480] }, slices)).toEqual([]);
    // An item name is compared in lower case and may be the name of an item page; an equipment
    // name is compared as it is written.
    expect(extraProblems({ equipment: ['Abyssal Whip', 'Sharc'], names: ['Sharc'], ids: [1, 33480] }, slices)).toEqual([
      'no equipment row is named "Abyssal Whip"',
      'no equipment row is named "Sharc"',
      'no item row carries "Sharc"',
      'no item row carries the id 1',
    ]);
    // A file of stage 2a, without the list of equipment names, is read as before.
    expect(extraProblems({ names: ['Shark'], ids: [] }, slices)).toEqual([]);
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

  // A page as a saved MediaWiki answer holds it; `revision` is what the answer says besides the text.
  const wikiPage = (title, content, revision = {}) => ({
    pageid: 1, ns: 0, title, revisions: [{ ...revision, slots: { main: { contentmodel: 'wikitext', content } } }],
  });
  const wikiAnswer = (pages, more = {}) => ({ batchcomplete: true, query: { ...more, pages } });
  const noRows = { bucket: [] };

  // Every file loadSaved() reads, each as small as its shape allows, with made-up content.
  const SAVED_FILES = {
    'review-opus2-b41c/data/recpages_0.json': wikiAnswer([wikiPage('Vorkath/Strategies', 'gear', { timestamp: '2026-10-08T15:09:45Z' })]),
    'review-opus2-b41c/data/recpages_1.json': wikiAnswer([]),
    'review-opus2-b41c/data/recpages_2.json': wikiAnswer([]),
    'review-opus2-b41c/data/recpages_3.json': wikiAnswer([]),
    'plan-2a/data/itemsets_0.json': wikiAnswer([wikiPage('Item set', 'sets', { revid: 7, timestamp: '2026-10-01T00:00:00Z' })]),
    'critic-9c41/receq.json': noRows,
    'review-opus2-b41c/data/items_0.json': noRows,
    'review-opus2-b41c/data/items_1.json': noRows,
    'review-opus2-b41c/data/items_2.json': noRows,
    'review-opus2-b41c/data/items_3.json': noRows,
    'review-opus2-b41c/data/mon_all.json': { bucket: [{ page_name: 'Vorkath', name: 'Vorkath' }] },
    'wiki-research-7f3a/dl/tools_equipment.json': [],
    'wiki-research-7f3a/dl/tools_equipment_aliases.json': {},
    'wiki-research-7f3a/dl/tools_monsters.json': [],
    'wiki-research-7f3a/v2/mapping.json': [],
    'wiki-research-7f3a/v2/latest.json': { data: {} },
    'progress-research-7k2/boss.wiki': 'boss',
    'progress-research-7k2/bossing_ladder.wiki': 'ladder',
    'progress-research-7k2/mmg1.json': noRows,
    'progress-research-7k2/mmg2.json': noRows,
    'progress-research-7k2/ca_0.json': noRows,
    'progress-research-7k2/ca_500.json': noRows,
    'progress-research-7k2/quest_bucket.json': noRows,
    'review-opus2-b41c/data/fixture-banks.json': {},
    'rl-research-7f3a/ChatCommandsPlugin.java': 'class ChatCommandsPlugin {}',
    'review-opus2-b41c/data/rl_task_names.json': ['Banshees'],
    // Stage 3a.
    'stage-3a/data/slayertask_pages.json': {
      batchcomplete: true,
      query: {
        allpages: [
          { pageid: 3, ns: 0, title: 'Slayer task/Trolls' },
          { pageid: 1, ns: 0, title: 'Slayer task/Banshees' },
          { pageid: 2, ns: 0, title: 'Slayer task/Turoth' },
        ],
      },
    },
    'stage-3a/data/stpages_0.json': wikiAnswer([wikiPage('Slayer task/Banshees', 'banshees', { timestamp: '2026-09-12T12:05:34Z' })]),
    'stage-3a/data/stpages_1.json': wikiAnswer([wikiPage('Slayer task/Turoth', 'turoth', { timestamp: '2026-10-06T00:08:40Z' })]),
    'stage-3a/data/docs_0.json': wikiAnswer(
      [wikiPage('Slayer equipment', 'earmuffs', { timestamp: '2026-09-24T05:45:02Z' }), wikiPage('Axe', 'axes', { timestamp: '2026-09-29T15:22:05Z' })],
      { redirects: [{ from: 'Skilling outfit', to: 'Skilling equipment' }] },
    ),
    'stage-3a/data/leads_0.json': wikiAnswer(
      [wikiPage('Banshee', 'a banshee'), { ns: 0, title: 'No such page', missing: true }],
      { redirects: [{ from: 'Crystal armour', to: 'Crystal equipment', tofragment: 'Crystal armour' }, { from: 'Spitting wyvern', to: 'Spitting Wyvern' }] },
    ),
    'stage-3a/data/ade_slayer_task_names.properties': '# id -> display name\r\n# a second comment\n-1=The Maggot King\r\n\n98=Boss\n  \n7=Name = with a sign\n',
    'stage-3a/data/rl_SlayerPlugin.java': 'class SlayerPlugin {}\n',
    // Getting there: the copies task 2 of its plan makes.
    'getting-there/data/unlockable.wiki': '==Transportation==\n|[[Fairy rings]]\n',
    'getting-there/data/bucket_defs.json': wikiAnswer([
      wikiPage('Bucket:Infobox spell', '{"spellbook": {"type": "TEXT"}, "json": {"type": "TEXT", "index": false}}', { timestamp: '2025-08-15T16:09:20Z' }),
      wikiPage('Bucket:Locline', '{"mapid": {"type": "INTEGER"}}', { timestamp: '2025-11-15T13:41:11Z' }),
    ]),
  };
  // The two answers task 3 of the stage 3a plan saves once the user has agreed to its requests.
  const Q1_FILES = {
    'stage-3a/data/bane_0.json': wikiAnswer([wikiPage('Arclight', 'demonbane', { revid: 41, timestamp: '2026-10-02T09:00:00Z' })]),
    'stage-3a/data/mon_attr.json': { bucket: [{ page_name: 'Vorkath', name: 'Vorkath', attribute: ['dragon', 'undead', 'fiery'] }] },
  };

  // Runs `test` on a folder that holds `files`, and removes the folder.
  function withSaved(files, test) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'gearscape-saved-'));
    try {
      for (const [name, content] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
        writeFileSync(path.join(dir, name), typeof content === 'string' ? content : JSON.stringify(content));
      }
      return test(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('loadSaved reads the files of stage 3a', () => {
    withSaved(SAVED_FILES, (dir) => {
      const saved = loadSaved(dir);

      // The titles in the order of the list answer, not sorted again.
      expect(saved.taskTitles).toEqual(['Slayer task/Trolls', 'Slayer task/Banshees', 'Slayer task/Turoth']);
      // The pages of both files in one Map, in the shape of `pages`.
      expect(saved.taskPages).toBeInstanceOf(Map);
      expect([...saved.taskPages]).toEqual([
        ['Slayer task/Banshees', { title: 'Slayer task/Banshees', timestamp: '2026-09-12T12:05:34Z', content: 'banshees' }],
        ['Slayer task/Turoth', { title: 'Slayer task/Turoth', timestamp: '2026-10-06T00:08:40Z', content: 'turoth' }],
      ]);
      expect([...saved.sourcePages.keys()]).toEqual(['Slayer equipment', 'Axe']);
      expect(saved.sourcePages.get('Slayer equipment')).toEqual({ title: 'Slayer equipment', timestamp: '2026-09-24T05:45:02Z', content: 'earmuffs' });
      // The leads were fetched without a timestamp; a title the wiki does not have is no page.
      expect([...saved.leadPages]).toEqual([['Banshee', { title: 'Banshee', timestamp: null, content: 'a banshee' }]]);
      expect(saved.leadRedirects).toEqual([{ from: 'Crystal armour', to: 'Crystal equipment' }, { from: 'Spitting wyvern', to: 'Spitting Wyvern' }]);
      // File order, without comment lines and empty lines; a name is everything behind the first "=".
      expect(saved.exporterTaskNames).toEqual(['The Maggot King', 'Boss', 'Name = with a sign']);
      expect(saved.slayerPluginSource).toBe('class SlayerPlugin {}\n');
      // The exporter's SlayerBuilder.java is read only where it was saved (milestones, task 6 of
      // the stage 3b part 1 plan).
      expect(saved.exporterSlayerSource).toBeNull();
      // The four answers as they were fetched, and those of the gear pages, for the cutters that
      // write fixtures in that shape.
      expect(saved.fetched).toEqual({
        gearPages: [0, 1, 2, 3].map((n) => SAVED_FILES[`review-opus2-b41c/data/recpages_${n}.json`]),
        taskList: SAVED_FILES['stage-3a/data/slayertask_pages.json'],
        taskPages: [SAVED_FILES['stage-3a/data/stpages_0.json'], SAVED_FILES['stage-3a/data/stpages_1.json']],
        sourcePages: SAVED_FILES['stage-3a/data/docs_0.json'],
        leadPages: SAVED_FILES['stage-3a/data/leads_0.json'],
        travelSources: null,
        travelPages: null,
      });
      // What stage 2a reads is read as before.
      expect(saved.rlTaskNames).toEqual(['Banshees']);
      expect([...saved.pages.keys()]).toEqual(['Vorkath/Strategies']);
    });
  });

  it('loadSaved reads the two answers of question Q1 only when their files are there', () => {
    withSaved(SAVED_FILES, (dir) => {
      const saved = loadSaved(dir);

      expect(saved.itemPages).toBeNull();
      expect(saved.monsterRowsWithAttributes).toBeNull();
    });
    withSaved({ ...SAVED_FILES, ...Q1_FILES }, (dir) => {
      const saved = loadSaved(dir);

      expect(saved.itemPages).toBeInstanceOf(Map);
      expect([...saved.itemPages]).toEqual([['Arclight', { title: 'Arclight', revid: 41, timestamp: '2026-10-02T09:00:00Z', content: 'demonbane' }]]);
      expect(saved.monsterRowsWithAttributes).toEqual([{ page_name: 'Vorkath', name: 'Vorkath', attribute: ['dragon', 'undead', 'fiery'] }]);
      // The rows that were saved without the field stay what they were.
      expect(saved.monsterRows).toEqual([{ page_name: 'Vorkath', name: 'Vorkath' }]);
    });
    // A title the wiki answered under another one stands under both: the validator looks a page
    // up by the name of the item, which is the title that was asked for.
    const redirected = wikiAnswer([wikiPage('Salve amulet(ei)', 'undead', { revid: 42, timestamp: '2026-10-03T09:00:00Z' })], {
      normalized: [{ from: 'salve amulet (ei)', to: 'Salve amulet (ei)' }],
      redirects: [{ from: 'Salve amulet (ei)', to: 'Salve amulet(ei)' }],
    });
    withSaved({ ...SAVED_FILES, ...Q1_FILES, 'stage-3a/data/bane_0.json': redirected }, (dir) => {
      const saved = loadSaved(dir);
      const page = { title: 'Salve amulet(ei)', revid: 42, timestamp: '2026-10-03T09:00:00Z', content: 'undead' };

      expect([...saved.itemPages]).toEqual([['Salve amulet(ei)', page], ['Salve amulet (ei)', page], ['salve amulet (ei)', page]]);
    });
    // A file that is there and cannot be read as what it should be is an error, not "not saved".
    withSaved({ ...SAVED_FILES, 'stage-3a/data/mon_attr.json': '{ "bucket": ' }, (dir) => {
      expect(() => loadSaved(dir)).toThrow(/^saved data: .*mon_attr\.json is not valid JSON$/);
    });
  });

  // The folder of the Wilderness design (plan section 2.1): wikitext pages with a first line that
  // names title, revision and time, and the map of item values made from four bucket answers.
  const WILDERNESS_FILES = {
    'wilderness/wiki/_l_.wiki.txt': "<!-- (l) rev 15350283 2026-09-18T09:45:07Z -->\n'''(l)''' is a suffix.\nSecond line.\n",
    'wilderness/wiki/Perdu.wiki.txt': '<!-- Perdu rev 15367239 2026-10-01T10:00:00Z -->\n{{StoreLine|name=Test cape}}',
    // Not a page: an answer of a request, which the pages are not read from.
    'wilderness/wiki/req1.json': wikiAnswer([]),
    'wilderness/wiki/item-values.json': {
      10: { name: 'Test cape', page: 'Test cape', value: 65007, highAlch: null, tradeable: false },
      11: { name: 'Test cape (broken)', page: 'Test cape', value: 0, highAlch: null, tradeable: false },
      12: { name: 'Test crate', page: 'Test crate', value: null, highAlch: null, tradeable: null },
      13: { name: 'Test sword', page: 'Test sword', value: 300, highAlch: 180, tradeable: true },
    },
  };
  const ITEM_FILE = {
    'review-opus2-b41c/data/items_0.json': {
      bucket: [
        { page_name: 'Test cape', page_name_sub: 'Test cape#Normal', item_name: 'Test cape', item_id: ['10'], default_version: true, tradeable: false },
        // The first id with a value gives the row its value: 12 has none, 13 has one.
        { page_name: 'Test crate', page_name_sub: 'Test crate', item_name: 'Test crate', item_id: ['N/A', '12', '13'], default_version: true },
        { page_name: 'Test crate', page_name_sub: 'Test crate#2', item_name: 'Test crate', item_id: ['12'], default_version: false },
        { page_name: 'RuneScape:Templates', page_name_sub: 'RuneScape:Templates', default_version: true },
      ],
    },
  };

  it('saved: loadSaved reads the folder wilderness: its pages, the item values, and the value of each raw item row', () => {
    withSaved({ ...SAVED_FILES, ...ITEM_FILE, ...WILDERNESS_FILES }, (dir) => {
      const saved = loadSaved(dir);

      // By title, in the order of the file names; the first line is no part of the content.
      expect(saved.wildernessPages).toBeInstanceOf(Map);
      expect([...saved.wildernessPages]).toEqual([
        ['Perdu', { title: 'Perdu', revid: 15367239, timestamp: '2026-10-01T10:00:00Z', content: '{{StoreLine|name=Test cape}}' }],
        ['(l)', { title: '(l)', revid: 15350283, timestamp: '2026-09-18T09:45:07Z', content: "'''(l)''' is a suffix.\nSecond line.\n" }],
      ]);
      // Id to value, for the ids that have one: 0 is a value, null none.
      expect(saved.itemValues).toBeInstanceOf(Map);
      expect([...saved.itemValues]).toEqual([[10, 65007], [11, 0], [13, 300]]);
      // Each raw row as it was saved, with the value of its first id that has one behind its fields;
      // a row without such an id has no field, as the bucket answers it.
      const [cape, crate, second, templates] = ITEM_FILE['review-opus2-b41c/data/items_0.json'].bucket;
      expect(saved.itemRows).toEqual([{ ...cape, value: 65007 }, { ...crate, value: 300 }, second, templates]);
      expect(Object.keys(saved.itemRows[0]).at(-1)).toBe('value');
    });
  });

  it('saved: without the folder wilderness its pages and values are null and the item rows are as saved', () => {
    withSaved({ ...SAVED_FILES, ...ITEM_FILE }, (dir) => {
      const saved = loadSaved(dir);

      expect(saved.wildernessPages).toBeNull();
      expect(saved.itemValues).toBeNull();
      expect(saved.itemRows).toEqual(ITEM_FILE['review-opus2-b41c/data/items_0.json'].bucket);
    });
    // A page whose first line names no title and revision, or a map that is none, is an error.
    withSaved({ ...SAVED_FILES, ...WILDERNESS_FILES, 'wilderness/wiki/Perdu.wiki.txt': '{{StoreLine|name=Test cape}}\n' }, (dir) => {
      expect(() => loadSaved(dir)).toThrow(/^saved data: .*Perdu\.wiki\.txt: the first line is no "<!-- <title> rev <revid> <timestamp> -->" line$/);
    });
    for (const values of [[1, 2], { hist5: { value: 1 } }, { 5: 300 }, { 5: { value: -1 } }, { 5: { value: '300' } }]) {
      withSaved({ ...SAVED_FILES, ...WILDERNESS_FILES, 'wilderness/wiki/item-values.json': values }, (dir) => {
        expect(() => loadSaved(dir), JSON.stringify(values)).toThrow(/^saved data: .*item-values\.json is no map of item ids to values$/);
      });
    }
  });

  // The answers of question Q1 of the Getting there plan, once the user has agreed to its requests.
  const TRAVEL_FILES = {
    'getting-there/data/spells_0.json': { bucketQuery: 'q', bucket: [{ page_name: 'Test Teleport', page_name_sub: 'Test Teleport', spellbook: 'Standard', json: '{}' }] },
    'getting-there/data/sources_0.json': wikiAnswer(
      [wikiPage('Fairy ring', 'rings', { revid: 51, timestamp: '2026-10-15T08:00:00Z' }), wikiPage('Konar quo Maten', 'konar', { revid: 52, timestamp: '2026-10-15T08:00:00Z' })],
      { redirects: [{ from: 'Fairy rings', to: 'Fairy ring' }] },
    ),
    'getting-there/data/pages_0.json': wikiAnswer([wikiPage('Test Dungeon', 'dungeon', { revid: 61, timestamp: '2026-10-15T08:01:00Z' }), { ns: 0, title: 'No such place', missing: true }]),
    'getting-there/data/pages_1.json': wikiAnswer(
      [wikiPage('Testmonster', 'monster', { revid: 62, timestamp: '2026-10-15T08:02:00Z' })],
      { normalized: [{ from: 'testmonster', to: 'Testmonster' }] },
    ),
    'getting-there/data/requests.json': [{ request: 'R1', file: 'getting-there/data/spells_0.json', part: 1, url: 'u', titles: null, status: 200, bytes: 9, at: '2026-10-15T08:00:00.000Z' }],
  };

  it('saved: sourcePages stays the docs pages of 3a, and travelSources and travelPageTexts are null until saved', () => {
    withSaved(SAVED_FILES, (dir) => {
      const saved = loadSaved(dir);

      // The copies of task 2: the page Unlockable content as text, the schemas by bucket.
      expect(saved.unlockable).toBe('==Transportation==\n|[[Fairy rings]]\n');
      expect([...saved.bucketDefs.keys()]).toEqual(['infobox_spell', 'locline']);
      expect(saved.bucketDefs.get('infobox_spell')).toEqual({
        title: 'Bucket:Infobox spell', timestamp: '2025-08-15T16:09:20Z', fields: { spellbook: { type: 'TEXT' }, json: { type: 'TEXT', index: false } },
      });
      // Nothing of Q1 is saved.
      expect(saved.spellRows).toBeNull();
      expect(saved.travelSources).toBeNull();
      expect(saved.travelPageTexts).toBeNull();
      expect(saved.travelRequests).toBeNull();
      expect([...saved.sourcePages.keys()]).toEqual(['Slayer equipment', 'Axe']);
    });
    withSaved({ ...SAVED_FILES, ...TRAVEL_FILES }, (dir) => {
      const saved = loadSaved(dir);

      expect(saved.spellRows).toEqual(TRAVEL_FILES['getting-there/data/spells_0.json'].bucket);
      // A page also under the title that led to it, as the item pages of 3a.
      const ring = { title: 'Fairy ring', revid: 51, timestamp: '2026-10-15T08:00:00Z', content: 'rings' };
      expect([...saved.travelSources]).toEqual([['Fairy ring', ring], ['Konar quo Maten', { ...ring, title: 'Konar quo Maten', revid: 52, content: 'konar' }], ['Fairy rings', ring]]);
      // The pages of every file of R3 in one Map; a missing page is none.
      expect([...saved.travelPageTexts.keys()]).toEqual(['Test Dungeon', 'Testmonster', 'testmonster']);
      expect(saved.travelPageTexts.get('testmonster')).toEqual({ title: 'Testmonster', revid: 62, timestamp: '2026-10-15T08:02:00Z', content: 'monster' });
      expect(saved.travelRequests).toEqual(TRAVEL_FILES['getting-there/data/requests.json']);
      // The answers as they were fetched, for the cutter of the travel fixtures.
      expect(saved.fetched.travelSources).toEqual(TRAVEL_FILES['getting-there/data/sources_0.json']);
      expect(saved.fetched.travelPages).toEqual([TRAVEL_FILES['getting-there/data/pages_0.json'], TRAVEL_FILES['getting-there/data/pages_1.json']]);
      // The docs pages of 3a are what they were.
      expect([...saved.sourcePages.keys()]).toEqual(['Slayer equipment', 'Axe']);
    });
    // Files of R3 are read in the order of their number, pages_10 after pages_2.
    const numbered = Object.fromEntries([0, 2, 10].map((n) => [`getting-there/data/pages_${n}.json`, wikiAnswer([wikiPage(`Place ${n}`, 'x', { revid: n, timestamp: '2026-10-15T08:00:00Z' })])]));
    withSaved({ ...SAVED_FILES, ...numbered }, (dir) => {
      expect([...loadSaved(dir).travelPageTexts.keys()]).toEqual(['Place 0', 'Place 2', 'Place 10']);
    });
  });

  it('loadSaved names a file of Getting there that is missing or is not what it should be', () => {
    for (const name of ['getting-there/data/unlockable.wiki', 'getting-there/data/bucket_defs.json']) {
      const others = Object.fromEntries(Object.entries(SAVED_FILES).filter(([file]) => file !== name));
      withSaved(others, (dir) => {
        const file = path.basename(name).replaceAll('.', '\\.');
        expect(() => loadSaved(dir), name).toThrow(new RegExp(`^saved data: .*${file} is missing$`));
      });
    }
    withSaved({ ...SAVED_FILES, 'getting-there/data/requests.json': { requests: [] } }, (dir) => {
      expect(() => loadSaved(dir)).toThrow(/^saved data: .*requests\.json is no list of requests$/);
    });
    withSaved({ ...SAVED_FILES, 'getting-there/data/bucket_defs.json': wikiAnswer([wikiPage('Bucket:Broken', '{ "a": ')]) }, (dir) => {
      expect(() => loadSaved(dir)).toThrow(/^saved data: .*bucket_defs\.json: the schema of "Bucket:Broken" is not valid JSON$/);
    });
  });

  it('loadSaved names a file of stage 3a that is missing or is not what it should be', () => {
    const stage3a = Object.keys(SAVED_FILES).filter((file) => file.startsWith('stage-3a/'));

    expect(stage3a).toHaveLength(7);
    for (const name of stage3a) {
      const others = Object.fromEntries(Object.entries(SAVED_FILES).filter(([file]) => file !== name));
      withSaved(others, (dir) => {
        const file = path.basename(name).replaceAll('.', '\\.');
        expect(() => loadSaved(dir), name).toThrow(new RegExp(`^saved data: .*${path.basename(dir)}.*${file} is missing$`));
      });
    }
    withSaved({ ...SAVED_FILES, 'stage-3a/data/slayertask_pages.json': { query: {} } }, (dir) => {
      expect(() => loadSaved(dir)).toThrow(/^saved data: .*slayertask_pages\.json has no list of pages$/);
    });
    withSaved({ ...SAVED_FILES, 'stage-3a/data/ade_slayer_task_names.properties': '1=Monkeys\nGoblins\n' }, (dir) => {
      expect(() => loadSaved(dir)).toThrow(/^saved data: .*ade_slayer_task_names\.properties: line 2 is no "id=Name" line$/);
    });
  });

  // The folder stage-3b of the stage 3b part 1 plan (its 5.2): the answers of fetch-3b.mjs, each
  // as the server sent it, with invented content, and the one log of the stage.
  const STAGE_3B_FILES = {
    'stage-3b/data/pages_0.json': wikiAnswer(
      [wikiPage('Test Diary', '==Overview==', { revid: 51, timestamp: '2026-10-14T00:00:00Z' }), wikiPage('Bucket:Quest', '{"json": {"type": "TEXT"}}', { revid: 52, timestamp: '2025-08-15T17:11:24Z' })],
      { redirects: [{ from: 'Test diary', to: 'Test Diary' }] },
    ),
    'stage-3b/data/quests_0.json': { bucketQuery: "bucket('quest')", bucket: [{ page_name: 'Test Quest', requirements: 'None' }] },
    'stage-3b/data/questlist_0.json': { parse: { title: 'Quests/List', pageid: 7, text: '<table><tr data-rowid="Test Quest"></tr></table>' } },
    'stage-3b/data/globals_0.json': { expandtemplates: { wikitext: '@@GS quests@@184@@/GS@@\n@@GS ca easy points@@1,100@@/GS@@\n@@GS ca gm points@@<strong class="error">Lua error</strong>@@/GS@@' } },
    'stage-3b/data/leads_0.json': wikiAnswer([wikiPage('Test cape', "The '''Test cape''' is a cape.", { revid: 61, timestamp: '2026-10-01T00:00:00Z' })], { redirects: [{ from: 'Test capes', to: 'Test cape' }] }),
    'stage-3b/data/leads_1.json': wikiAnswer([wikiPage('Test prayer', 'A prayer.', { revid: 62, timestamp: '2026-10-02T00:00:00Z' })]),
    'stage-3b/data/ca_completion_0.json': wikiAnswer([wikiPage('Module:Test completion.json', '{"0": 50.5}', { revid: 71, timestamp: '2026-08-31T00:44:46Z' })]),
    'stage-3b/data/rl_quest_commit.json': { repository: 'runelite/runelite', ref: 'master', commit: '0123456789abcdef0123456789abcdef01234567', date: null, url: null, file: 'Quest.java' },
    'stage-3b/data/rl_Quest.java': 'public enum Quest\n{\n\tTEST_QUEST(1, "Test Quest"),\n}\n',
    'stage-3b/data/requests.json': [{ request: 'R1', file: 'stage-3b/data/pages_0.json', part: 1, url: 'https://oldschool.runescape.wiki/api.php', titles: ['Test Diary'], status: 200, bytes: 10, at: '2026-10-15T00:00:00Z', host: 'oldschool.runescape.wiki', by: '3b1' }],
  };

  it('saved: loadSaved reads the folder stage-3b, each answer only when its file is there', () => {
    withSaved(SAVED_FILES, (dir) => {
      const saved = loadSaved(dir);

      for (const key of ['progressPages', 'questRowsFull', 'questListHtml', 'globals', 'milestoneLeads', 'caCompletion', 'questEnum', 'stage3bRequests']) {
        expect(saved[key], key).toBeNull();
      }
    });
    withSaved({ ...SAVED_FILES, ...STAGE_3B_FILES }, (dir) => {
      const saved = loadSaved(dir);
      const diary = { title: 'Test Diary', revid: 51, timestamp: '2026-10-14T00:00:00Z', content: '==Overview==' };

      // The pages of R1 by title, a page also under the title that led to it.
      expect(saved.progressPages).toBeInstanceOf(Map);
      expect([...saved.progressPages.keys()]).toEqual(['Test Diary', 'Bucket:Quest', 'Test diary']);
      expect(saved.progressPages.get('Test diary')).toEqual(diary);
      expect(saved.questRowsFull).toEqual([{ page_name: 'Test Quest', requirements: 'None' }]);
      expect(saved.questListHtml).toBe('<table><tr data-rowid="Test Quest"></tr></table>');
      // A number where the wiki gave one, null where it gave an error.
      expect(saved.globals).toEqual({ quests: 184, 'ca easy points': 1100, 'ca gm points': null });
      // Both answers of the leads, in the order of their files.
      expect([...saved.milestoneLeads.keys()]).toEqual(['Test cape', 'Test prayer', 'Test capes']);
      expect(saved.caCompletion).toEqual(STAGE_3B_FILES['stage-3b/data/ca_completion_0.json']);
      expect(saved.questEnum).toEqual({ commit: '0123456789abcdef0123456789abcdef01234567', source: STAGE_3B_FILES['stage-3b/data/rl_Quest.java'] });
      expect(saved.stage3bRequests).toEqual(STAGE_3B_FILES['stage-3b/data/requests.json']);
    });
    // R7 without titles saves the bucket again, under its own file.
    const { 'stage-3b/data/ca_completion_0.json': completion, ...withoutCompletion } = STAGE_3B_FILES;
    expect(completion).toBeDefined();
    withSaved({ ...SAVED_FILES, ...withoutCompletion, 'stage-3b/data/ca_0.json': { bucket: [{ id: 0, test_completion: 1 }] } }, (dir) => {
      expect(loadSaved(dir).caCompletion).toEqual({ bucket: [{ id: 0, test_completion: 1 }] });
    });
    // The enum only with its commit.
    const { 'stage-3b/data/rl_quest_commit.json': commit, ...withoutCommit } = STAGE_3B_FILES;
    expect(commit).toBeDefined();
    withSaved({ ...SAVED_FILES, ...withoutCommit }, (dir) => {
      expect(loadSaved(dir).questEnum).toBeNull();
    });
    // A file that is there and is not what it should be is an error, not "not saved".
    for (const [name, content, message] of [
      ['stage-3b/data/questlist_0.json', { parse: {} }, /questlist_0\.json holds no rendered page$/],
      ['stage-3b/data/globals_0.json', { batchcomplete: true }, /globals_0\.json holds no expanded text$/],
      ['stage-3b/data/requests.json', { requests: [] }, /requests\.json is no list of requests$/],
      ['stage-3b/data/quests_0.json', { error: 'x' }, /quests_0\.json has no bucket rows$/],
    ]) {
      withSaved({ ...SAVED_FILES, ...STAGE_3B_FILES, [name]: content }, (dir) => {
        expect(() => loadSaved(dir), name).toThrow(message);
      });
    }
  });

  it('saved: loadSaved reads the lead sections of the upgrade candidates beside the other leads, null until saved', () => {
    withSaved({ ...SAVED_FILES, ...STAGE_3B_FILES }, (dir) => {
      expect(loadSaved(dir).upgradeLeads).toBeNull();
    });
    const lead = (n, hops) => wikiAnswer([wikiPage(`Test helm ${n}`, `It requires ${n} [[Defence]] to wear.`, { revid: 80 + n, timestamp: '2026-12-12T00:00:00Z' })], hops);
    withSaved({
      ...SAVED_FILES,
      ...STAGE_3B_FILES,
      'stage-3b/data/upgrade_leads_10.json': lead(10),
      'stage-3b/data/upgrade_leads_2.json': lead(2, { redirects: [{ from: 'Old helm', to: 'Test helm 2' }] }),
      'stage-3b/data/upgrade_leads_0.json': lead(0),
    }, (dir) => {
      const saved = loadSaved(dir);

      // In the order of the numbers, a page also under the title that led to it.
      expect([...saved.upgradeLeads.keys()]).toEqual(['Test helm 0', 'Test helm 2', 'Test helm 10', 'Old helm']);
      expect(saved.upgradeLeads.get('Old helm')).toEqual({ title: 'Test helm 2', revid: 82, timestamp: '2026-12-12T00:00:00Z', content: 'It requires 2 [[Defence]] to wear.' });
      // The leads of the milestones are another question's answer.
      expect([...saved.milestoneLeads.keys()]).toEqual(['Test cape', 'Test prayer', 'Test capes']);
    });
  });

  // The set alternative plan (2.3, problem P2): R1 imported by scripts/data/fetch-sets.mjs, and the
  // set pages the Wilderness design saved.
  const SET_FILES = {
    'set-alternative/data/pages_0.json': wikiAnswer(
      [wikiPage('Test armour', 'set effect', { revid: 71, timestamp: '2026-10-15T20:00:00Z' }), wikiPage('Test Moon armour', 'moon', { revid: 72, timestamp: '2026-10-15T20:00:00Z' })],
      { redirects: [{ from: 'Test moon armour', to: 'Test Moon armour' }] },
    ),
    'set-alternative/data/requests.json': [{ request: 'R1', file: 'set-alternative/data/pages_0.json', part: 1, url: 'u', titles: ['Test armour'], status: 200, bytes: 9, at: '2026-10-15T20:28:36Z', host: 'oldschool.runescape.wiki', by: 'scout' }],
    'wilderness/wiki/Void_Knight_equipment.wiki.txt': '<!-- Void Knight equipment rev 15363192 2026-10-03T18:10:12Z -->\n| +10% to melee damage and accuracy\n',
    'wilderness/wiki/Fire_cape.wiki.txt': '<!-- Fire cape rev 1 2026-10-01T00:00:00Z -->\nNo set.\n',
  };

  it('saved: loadSaved reads the folder set-alternative: the pages of R1 and the set pages of wilderness/wiki, null until saved', () => {
    withSaved({ ...SAVED_FILES, ...WILDERNESS_FILES, 'wilderness/wiki/Void_Knight_equipment.wiki.txt': SET_FILES['wilderness/wiki/Void_Knight_equipment.wiki.txt'] }, (dir) => {
      const saved = loadSaved(dir);
      expect(saved.setPages).toBeNull();
      expect(saved.setRequests).toBeNull();
    });
    withSaved({ ...SAVED_FILES, ...WILDERNESS_FILES, ...SET_FILES }, (dir) => {
      const saved = loadSaved(dir);

      // By the title the wiki answered with, then the three set pages of the Wilderness design's
      // folder that are saved (here one), each without its first line; no other page of that folder.
      expect(saved.setPages).toBeInstanceOf(Map);
      expect([...saved.setPages]).toEqual([
        ['Test armour', { title: 'Test armour', revid: 71, timestamp: '2026-10-15T20:00:00Z', content: 'set effect' }],
        ['Test Moon armour', { title: 'Test Moon armour', revid: 72, timestamp: '2026-10-15T20:00:00Z', content: 'moon' }],
        ['Void Knight equipment', { title: 'Void Knight equipment', revid: 15363192, timestamp: '2026-10-03T18:10:12Z', content: '| +10% to melee damage and accuracy\n' }],
      ]);
      expect(saved.setRequests).toEqual(SET_FILES['set-alternative/data/requests.json']);
    });
    withSaved({ ...SAVED_FILES, ...SET_FILES, 'set-alternative/data/requests.json': { requests: [] } }, (dir) => {
      expect(() => loadSaved(dir)).toThrow(/requests\.json is no list of requests$/);
    });
  });

  // The prayer rulings ("Sources"): the whole monster bucket with the attack fields, which the rows of
  // stage 2a take by page_name_sub, and the pages of what to pray, one text file each.
  const PRAYER_FILES = {
    'review-opus2-b41c/data/mon_all.json': {
      bucket: [
        { page_name: 'Vorkath', page_name_sub: 'Vorkath#Post-quest', name: 'Vorkath', id: ['8061'] },
        { page_name: 'Vorkath', page_name_sub: 'Vorkath#Dragon Slayer II', name: 'Vorkath', id: ['8058'] },
        { page_name: 'Test imp', page_name_sub: 'Test imp', name: 'Test imp' },
      ],
    },
    'stage-3b/data/prayer_monsters_0.json': {
      bucketQuery: "bucket('infobox_monster')",
      bucket: [
        { page_name: 'Vorkath', page_name_sub: 'Vorkath#Post-quest', id: ['9999'], attack_style: ['Ranged'], max_hit: ['1'] },
        { page_name: 'Vorkath', page_name_sub: 'Vorkath#Post-quest', id: ['8061'], attack_style: ['Stab', 'Dragonfire'], max_hit: ['32 (Melee)'] },
        { page_name: 'Vorkath', page_name_sub: 'Vorkath#Dragon Slayer II', id: ['1'], attack_style: ['Magic'] },
      ],
    },
    'stage-3b/prayer-text/index.json': { 'Test boss/Strategies': { file: 'Test boss_Strategies.txt', from: 'stage-3b/data/prayer_pages_0.json', chars: 27 } },
    'stage-3b/prayer-text/Test boss_Strategies.txt': 'Pray [[Protect from Melee]].\n',
  };

  it('saved: loadSaved reads the bucket and the pages of the prayer rulings, null until saved', () => {
    withSaved({ ...SAVED_FILES, 'review-opus2-b41c/data/mon_all.json': PRAYER_FILES['review-opus2-b41c/data/mon_all.json'] }, (dir) => {
      const saved = loadSaved(dir);
      expect(saved.prayerPages).toBeNull();
      // Without the bucket the rows are as they were saved.
      expect(saved.monsterRows).toEqual(PRAYER_FILES['review-opus2-b41c/data/mon_all.json'].bucket);
    });
    withSaved({ ...SAVED_FILES, ...PRAYER_FILES }, (dir) => {
      const saved = loadSaved(dir);
      const [postQuest, dragonSlayer, imp] = PRAYER_FILES['review-opus2-b41c/data/mon_all.json'].bucket;

      expect(saved.monsterRows).toEqual([
        // Of two rows of its page_name_sub, the one with its ids.
        { ...postQuest, attack_style: ['Stab', 'Dragonfire'], max_hit: ['32 (Melee)'] },
        // Of one with other ids, that one; a field the bucket left out stays out.
        { ...dragonSlayer, attack_style: ['Magic'] },
        // A row the bucket does not have gets no field.
        imp,
      ]);
      expect(saved.prayerPages).toBeInstanceOf(Map);
      expect([...saved.prayerPages]).toEqual([['Test boss/Strategies', { title: 'Test boss/Strategies', content: 'Pray [[Protect from Melee]].\n' }]]);
    });
    // An index that is no map of titles to files of the folder is an error, not "not saved".
    for (const index of [['Test boss/Strategies'], { 'Test boss/Strategies': { file: '../escape.txt' } }, { 'Test boss/Strategies': 'Test boss_Strategies.txt' }]) {
      withSaved({ ...SAVED_FILES, ...PRAYER_FILES, 'stage-3b/prayer-text/index.json': index }, (dir) => {
        expect(() => loadSaved(dir), JSON.stringify(index)).toThrow(/index\.json is no map of titles to files$/);
      });
    }
  });
});
