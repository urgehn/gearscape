// The page parser (amendment 5.1 steps 1, 2 and 9, and 5.5 to 5.7): bucket rows are lined up
// with the {{Recommended equipment}} templates of the wikitext, every table becomes a variant
// with its tab, style and heading, and inventories and example loadouts are attached to the
// tables they belong to. Real pages are the twelve golden ones; small synthetic pages show one
// rule each.
import { describe, expect, it } from 'vitest';
import { alignTables, inspectPage, normaliseGearBucketRows, parsePage } from '../../../src/shared/setup/page.js';
import { findTemplates, stripInert } from '../../../src/shared/setup/wikitext.js';
import { FIXTURE_NOW, GOLDEN, pageEntry, parsedPage, rawBucketRows, rawPage } from './data.js';

// An item as the bucket holds it, and a footnote placeholder: a strip marker between two DEL
// characters.
const token = (name) => `[[File:${name}.png|link=${name}]]`;
const DEL = String.fromCharCode(127);
const MARK = `${DEL}'"\`UNIQ--ref-0000003A-QINU\`"'${DEL}`;

// A page entry of the gear-tables dataset around synthetic wikitext and bucket tables.
const entryOf = (content, tables, more = {}) => ({
  title: 'Test page',
  revid: 12,
  timestamp: '2026-10-13T08:00:00Z',
  content,
  tables,
  checkedAt: FIXTURE_NOW,
  stale: false,
  aligned: true,
  ...more,
});
// One gear table with a head list, as wikitext and as the bucket table that goes with it.
const gearTemplate = (style, name = 'Rune full helm') => `{{Recommended equipment|style=${style}|head1={{plink|${name}}}}}`;
const gearTable = (style, name = 'Rune full helm') => ({ style, slots: { head: [token(name)] } });

const tablesOf = (page) => page.variants.filter((variant) => variant.kind === 'table');
const examplesOf = (page) => page.variants.filter((variant) => variant.kind === 'example');
const variantOf = (page, id) => page.variants.find((variant) => variant.id === `${page.title}#${id}`);
const altsOf = (cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts));
const namesOf = (cell) => cell.parts.map((part) => part.tiers.map((tier) => tier.alts.map((alt) => alt.wikiName)));
const rowsOf = (cells) => cells.map((cell) => cell.row);
const cellNames = (inventory) => inventory.cells.map((cell) => cell?.wikiName ?? null);
// Every inventory a page holds, wherever it ended up; each once.
const inventoriesOf = (page) => new Set([
  ...page.variants.flatMap((variant) => variant.inventories),
  ...page.variants.flatMap((variant) => variant.loadouts.map((loadout) => loadout.inventory).filter(Boolean)),
  ...page.extras,
]);

describe('normaliseGearBucketRows', () => {
  it('groups rows by page in bucket order and drops a row without tables', () => {
    const { byPage, order, dropped } = normaliseGearBucketRows(rawBucketRows());

    // The pages in the order the bucket first names them.
    expect(order).toEqual([
      "K'ril Tsutsaroth/Strategies",
      'Dagannoth Kings/Strategies',
      'Zulrah/Strategies',
      'Free-to-play Melee training',
      'Abyssal Sire/Strategies',
      'Chambers of Xeric/Strategies',
      'One-defence pure',
      'Vorkath/Strategies',
      'Inferno/Strategies',
      'Slayer task/Trolls',
      'Fortis Colosseum/Strategies',
      'Yama/Strategies',
      'Doom of Mokhaiotl/Strategies',
    ]);
    expect(Object.keys(byPage)).toEqual(order);
    expect(dropped).toBe(0);
    expect(GOLDEN.map((title) => byPage[title].length)).toEqual([6, 3, 3, 15, 3, 4, 2, 5, 3, 1, 5, 3, 8]);
    expect(byPage['Fortis Colosseum/Strategies'].map((table) => table.style)).toEqual([
      'Ranged', 'Mage', 'Budget', 'Melee', 'GM time', 'High efficiency',
    ]);
    // A table is its style and its cells by bucket slot, as the bucket gave them.
    const [crossbow] = byPage['Vorkath/Strategies'];
    const raw = JSON.parse(rawBucketRows('Vorkath/Strategies')[0].json);
    expect(Object.keys(crossbow)).toEqual(['style', 'slots']);
    expect(crossbow.style).toBe('Ranged (crossbow)');
    expect(crossbow.slots).toEqual(raw['Recommended Equipment']);

    // A row without tables is counted and leaves its page one table short.
    const [first, ...rest] = rawBucketRows();
    const short = normaliseGearBucketRows([{ ...first, json: JSON.stringify({ style: 'Ranged' }) }, ...rest]);
    expect(short.dropped).toBe(1);
    expect(short.order).toEqual(order);
    expect(short.byPage[first.page_name]).toHaveLength(byPage[first.page_name].length - 1);
  });

  it('drops and counts a row that holds no table', () => {
    const good = (page, table) => ({ page_name: page, page_name_sub: page, json: JSON.stringify(table) });
    const rows = [
      good('B', { 'Recommended Equipment': { head: [token('Coif')] }, style: 'Ranged' }),
      { page_name: 'A', json: '{not json' },
      good('A', { style: 'No table' }),
      good('A', { 'Recommended Equipment': null }),
      good('A', { 'Recommended Equipment': { weapon: [token('Whip')], '2h': [token('Godsword')], cabbage: ['x'] } }),
      good('B', { 'Recommended Equipment': { head: [token('Helm')] }, style: 'Melee' }),
      { json: JSON.stringify({ 'Recommended Equipment': { head: [token('Nobody')] } }) },
      null,
    ];

    expect(normaliseGearBucketRows(rows)).toEqual({
      byPage: {
        B: [
          { style: 'Ranged', slots: { head: [token('Coif')] } },
          { style: 'Melee', slots: { head: [token('Helm')] } },
        ],
        // A row without a style has the empty one; a key that is no slot of the bucket goes.
        A: [{ style: '', slots: { weapon: [token('Whip')], '2h': [token('Godsword')] } }],
      },
      order: ['B', 'A'],
      dropped: 5,
    });
    expect(normaliseGearBucketRows(undefined)).toEqual({ byPage: {}, order: [], dropped: 0 });
  });

  it('a page named like a property of every object is a page like any other', () => {
    const row = (page) => ({ page_name: page, json: JSON.stringify({ 'Recommended Equipment': { head: [token('Coif')] } }) });
    const { byPage, order } = normaliseGearBucketRows([row('__proto__'), row('constructor')]);

    expect(order).toEqual(['__proto__', 'constructor']);
    expect(Object.keys(byPage)).toEqual(order);
    expect(byPage.constructor).toHaveLength(1);
  });
});

describe('alignTables', () => {
  it('the 12 golden pages align', () => {
    for (const title of GOLDEN) {
      const { tables, content } = pageEntry(title);
      const aligned = alignTables(content, tables);

      expect([aligned.ok, aligned.reason], title).toEqual([true, null]);
      expect(aligned.templates.map((template) => template.name), title).toEqual(tables.map(() => 'Recommended equipment'));
    }
  });

  it('a style with a link aligns', () => {
    const { tables, content } = pageEntry('Free-to-play Melee training');
    const aligned = alignTables(content, tables);

    expect(tables.map((table) => table.style)).toEqual(['[[Melee]] gear']);
    expect(aligned.templates[0].named.style).toBe('[[Melee]] gear');
    expect(aligned.ok).toBe(true);
    // The brackets do not count, on either side.
    expect(alignTables(gearTemplate('[[Melee]] gear'), [gearTable('Melee gear')]).ok).toBe(true);
    expect(alignTables(gearTemplate(' Melee gear '), [gearTable('[[Melee]] gear')]).ok).toBe(true);
  });

  it('a missing template fails with a reason', () => {
    const { tables, content } = pageEntry('Vorkath/Strategies');
    const text = stripInert(content);
    const [, second] = findTemplates(text, 'Recommended equipment');
    const aligned = alignTables(text.slice(0, second.start) + text.slice(second.end), tables);

    expect(aligned.ok).toBe(false);
    expect(aligned.reason).toBe('the page has 1 gear table, the bucket has 2');
    expect(aligned.templates).toHaveLength(1);
  });

  it('a style that differs fails and names the table', () => {
    const content = `${gearTemplate('Melee')}\n${gearTemplate('Ranged')}`;

    expect(alignTables(content, [gearTable('Melee'), gearTable('Ranged')])).toMatchObject({ ok: true, reason: null });
    expect(alignTables(content, [gearTable('Melee'), gearTable('Magic')])).toMatchObject({
      ok: false,
      reason: 'gear table 2 has the style "Ranged" on the page and "Magic" in the bucket',
    });
    // A table in the wrong place is a mismatch as well: the k-th template is the k-th row.
    expect(alignTables(content, [gearTable('Ranged'), gearTable('Melee')]).ok).toBe(false);
  });

  it('a template inside a comment is no template', () => {
    const content = `<!-- ${gearTemplate('Old')} -->${gearTemplate('Melee')}`;

    expect(alignTables(content, [gearTable('Melee')])).toMatchObject({ ok: true, reason: null });
    expect(alignTables(content, [gearTable('Old'), gearTable('Melee')]).ok).toBe(false);
  });

  it('no wikitext and no tables', () => {
    expect(alignTables(null, [gearTable('Melee')])).toEqual({ ok: false, reason: 'the page has no wikitext', templates: [] });
    expect(alignTables('Nothing here.', [])).toEqual({ ok: true, reason: null, templates: [] });
    expect(alignTables(gearTemplate('Melee'), undefined).ok).toBe(false);
  });
});

describe('parsePage', () => {
  it('Vorkath', () => {
    const page = parsedPage('Vorkath/Strategies');
    const [crossbow, melee] = tablesOf(page);

    expect(page.crossCheck).toBe('ok');
    expect(tablesOf(page).map((variant) => variant.id)).toEqual(['Vorkath/Strategies#g0', 'Vorkath/Strategies#g1']);
    expect(crossbow).toMatchObject({
      page: 'Vorkath/Strategies',
      order: 0,
      kind: 'table',
      tabLabel: 'Ranged',
      style: 'Ranged (crossbow)',
      label: 'Ranged',
      headingPath: ['Equipment'],
    });
    expect(melee).toMatchObject({ order: 1, tabLabel: 'Melee', style: 'Melee', label: 'Melee' });

    // The inventories stand in a second tabber. The one in the tab "Ranged (crossbow)" finds
    // its table through the style, the one in the tab "Melee" through the tab label.
    expect(crossbow.inventories.map((inventory) => inventory.label)).toEqual(['Ranged (crossbow)']);
    expect(melee.inventories.map((inventory) => inventory.label)).toEqual(['Melee']);
    expect(inspectPage(pageEntry('Vorkath/Strategies')).pairing.map((pair) => pair.rule)).toEqual([2, null, 2]);
    // Each comes with the worn set next to it, as one example loadout.
    expect(crossbow.loadouts).toHaveLength(1);
    expect(crossbow.loadouts[0]).toMatchObject({ label: 'Ranged (crossbow)', source: 'Equipment' });
    expect(crossbow.loadouts[0].worn.weapon).toEqual({ wikiName: 'Dragon hunter crossbow', anchor: null, qty: null });
    expect(crossbow.loadouts[0].inventory).toBe(crossbow.inventories[0]);
    expect(melee.loadouts[0].worn.weapon.wikiName).toBe('Dragon hunter lance');

    // Each attached inventory has a rune pouch.
    const pouch = { runes: [{ wikiName: 'Law rune', qty: null }, { wikiName: 'Dust rune', qty: null }, { wikiName: 'Chaos rune', qty: null }], divine: false };
    expect(crossbow.inventories[0]).toMatchObject({ source: 'Inventory', orient: 'v', overflow: [], headingPath: ['Inventory setups'], runePouch: pouch });
    expect(melee.inventories[0].runePouch).toEqual(pouch);
    expect(crossbow.loadouts[0].runePouch).toEqual(pouch);

    // {{Cheap prayer}} in the slots 6 to 8, {{Cheap food}} in 10 to 14.
    const { cells } = crossbow.inventories[0];
    expect(cells).toHaveLength(28);
    expect(cells[0]).toMatchObject({ kind: 'item', wikiName: 'Diamond dragon bolts (e)' });
    expect(cells.slice(5, 8).map((cell) => [cell.kind, cell.cls])).toEqual(Array(3).fill(['class', 'prayerRestore']));
    expect(cells.slice(9, 14).map((cell) => [cell.kind, cell.cls])).toEqual(Array(5).fill(['class', 'food']));

    // The group in the tab "Ranged (blowpipe)" matches no table: an example of its own.
    expect(examplesOf(page)).toHaveLength(1);
    const [blowpipe] = examplesOf(page);
    expect(blowpipe).toMatchObject({
      id: 'Vorkath/Strategies#l0',
      order: 2,
      kind: 'example',
      label: 'Ranged (blowpipe)',
      tabLabel: 'Ranged (blowpipe)',
      style: null,
      gear: null,
    });
    expect(blowpipe.loadouts[0].worn.weapon.wikiName).toBe('Toxic blowpipe');
    expect(blowpipe.inventories).toEqual([blowpipe.loadouts[0].inventory]);
    expect(tablesOf(page).flatMap((variant) => variant.inventories)).not.toContain(blowpipe.inventories[0]);
    expect(page.extras).toEqual([]);
  });

  it('Zulrah', () => {
    const page = parsedPage('Zulrah/Strategies');

    expect(tablesOf(page).map((variant) => variant.label)).toEqual(['Magic', 'Ranged', 'Melee', 'Magic (Diary kill)']);
    for (const variant of tablesOf(page)) expect([variant.inventories, variant.loadouts], variant.id).toEqual([[], []]);

    const examples = examplesOf(page);
    expect(examples.map((variant) => variant.id)).toEqual([0, 1, 2, 3, 4].map((n) => `Zulrah/Strategies#l${n}`));
    expect(examples.map((variant) => variant.label)).toEqual([
      'Max Magic & Ranged', 'Void Mage and Ranged', 'Magic Only', 'Ranged Only', 'Melee Only',
    ]);
    expect(examples.map((variant) => variant.order)).toEqual([4, 5, 6, 7, 8]);
    for (const variant of examples) {
      expect(variant.gear, variant.id).toBeNull();
      expect(variant.loadouts, variant.id).toHaveLength(1);
      const [loadout] = variant.loadouts;
      expect(loadout.source).toBe('Loadout');
      expect(loadout.inventory.cells).toHaveLength(28);
      expect(loadout.inventory.source).toBe('Loadout');
      expect(loadout.inventory.runePouch).toEqual(loadout.runePouch);
      expect(variant.inventories).toEqual([loadout.inventory]);
    }
    // rune1 to rune4 as the five templates write them: 3, 2 (rune3 is empty), 2, 4 and 4 runes.
    expect(examples.map((variant) => variant.loadouts[0].runePouch.runes.length)).toEqual([3, 2, 2, 4, 4]);
    expect(examples.map((variant) => variant.loadouts[0].runePouch.divine)).toEqual([false, false, false, true, true]);
    // A loadout keeps the name the wiki gave it; the variant is named by its tab.
    expect(examples.map((variant) => variant.loadouts[0].label)).toEqual([
      'Zulrah (max hybrid)', 'Zulrah (hybrid)', 'Zulrah (magic)', 'Zulrah (ranged)', 'Zulrah (melee)',
    ]);
    expect(examples[0].loadouts[0].worn.weapon.wikiName).toBe('Eye of Ayak');
    expect(examples[0].loadouts[0].inventory.cells[0]).toMatchObject({ kind: 'item', wikiName: 'Twisted bow' });
    expect(examples[0].loadouts[0].runePouch).toEqual({
      runes: [{ wikiName: 'Fire rune', qty: null }, { wikiName: 'Blood rune', qty: null }, { wikiName: 'Cosmic rune', qty: null }],
      divine: false,
    });
    expect(page.extras).toEqual([]);
  });

  it("K'ril Tsutsaroth", () => {
    const page = parsedPage("K'ril Tsutsaroth/Strategies");
    const tables = tablesOf(page);

    expect(page.variants).toHaveLength(5);
    expect(tables.map((variant) => variant.label)).toEqual(['Ranged', 'Solo Melee', 'Melee Tank', 'Melee', 'Magic']);
    // "Melee Tank" has rows=6, and its weapon list six cells.
    const tank = tables[2];
    expect(rowsOf(tank.gear.slots.weapon)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(tables.filter((variant) => Object.values(variant.gear.slots).flat().some((cell) => cell.row === 6))).toEqual([tank]);
    for (const variant of tables) {
      expect(variant.inventories, variant.id).toHaveLength(1);
      expect(variant.inventories[0].runePouch.runes.length, variant.id).toBeGreaterThanOrEqual(3);
      // The page shows no worn sets next to its inventories.
      expect(variant.loadouts, variant.id).toEqual([]);
    }
    expect(page.extras).toEqual([]);
  });

  it('a hidden sixth parameter does not drop the footnotes', () => {
    const { content, tables } = pageEntry("K'ril Tsutsaroth/Strategies");
    const [template] = findTemplates(stripInert(content), 'Recommended equipment');
    const ranged = variantOf(parsedPage("K'ril Tsutsaroth/Strategies"), 'g0');
    const { body, legs } = ranged.gear.slots;

    // The template writes a sixth body and legs row, has no rows parameter, and the wiki shows five.
    expect([template.named.body6, template.named.legs6].every((value) => value.includes('plink'))).toBe(true);
    expect(template.named.rows).toBeUndefined();
    expect([tables[0].slots.body.length, tables[0].slots.legs.length]).toEqual([5, 5]);

    expect(rowsOf(body)).toEqual([1, 2, 3, 4, 5]);
    expect(rowsOf(legs)).toEqual([1, 2, 3, 4, 5]);
    expect(Object.values(ranged.gear.slots).flat().some((cell) => cell.row === 6)).toBe(false);
    const note = { text: 'With Bow of Faerdhinen and full crystal armour', name: 'bowfa' };
    expect(altsOf(body[2])).toEqual([{ wikiName: 'Crystal body', file: 'Crystal body.png', annotations: [], notes: [note] }]);
    expect(altsOf(legs[2])).toEqual([{ wikiName: 'Crystal legs', file: 'Crystal legs.png', annotations: [], notes: [note] }]);
    expect(inspectPage(pageEntry("K'ril Tsutsaroth/Strategies")).fellBack).toEqual([]);

    // The same on Dagannoth Kings "Magic (Rex only)", whose weapon list has a sixth parameter.
    expect(rowsOf(variantOf(parsedPage('Dagannoth Kings/Strategies'), 'g1').gear.slots.weapon)).toEqual([1, 2, 3, 4, 5]);
  });

  it('a rows parameter below five hides the rows above it', () => {
    const content = `{{Recommended equipment|style=Short|rows=4
|head1={{plink|A}}{{efn|first}}
|head2={{plink|B}}
|head3={{plink|C}}
|head4={{plink|D}}{{efn|fourth}}
|head5={{plink|E}}{{efn|fifth}}
}}`;
    const tables = [{ style: 'Short', slots: { head: [`${token('A')}${MARK}`, token('B'), token('C'), `${token('D')}${MARK}`] } }];
    const { page, fellBack } = inspectPage(entryOf(content, tables));
    const { head } = page.variants[0].gear.slots;

    expect(rowsOf(head)).toEqual([1, 2, 3, 4]);
    expect(head.map((cell) => altsOf(cell).map((alt) => [alt.wikiName, alt.notes]))).toEqual([
      [['A', [{ text: 'first', name: null }]]],
      [['B', []]],
      [['C', []]],
      [['D', [{ text: 'fourth', name: null }]]],
    ]);
    expect(fellBack).toEqual([]);
  });

  it('a rows parameter that is no whole number above 0 means five rows', () => {
    const template = (rows) => `{{Recommended equipment|rows=${rows}|head1={{plink|A}}|head5={{plink|E}}|head6={{plink|F}}|head7={{plink|G}}}}`;
    const rowsWith = (rows, cells) => rowsOf(parsePage(entryOf(template(rows), [{ style: '', slots: { head: cells.map(token) } }])).variants[0].gear.slots.head);

    for (const rows of ['', '0', '-2', 'six', '5.5']) expect(rowsWith(rows, ['A', 'E']), rows).toEqual([1, 5]);
    expect(rowsWith('7', ['A', 'E', 'F', 'G'])).toEqual([1, 5, 6, 7]);
    // A number no table has asks for nothing more than the parameters there are.
    expect(rowsWith('99999999999', ['A', 'E', 'F', 'G'])).toEqual([1, 5, 6, 7]);
  });

  it('a real mismatch still falls back to rows 1, 2, 3 without footnotes', () => {
    const content = `{{Recommended equipment|style=Odd
|head1={{plink|A}}{{efn|first}}
|head2={{plink|B}}
|head4={{plink|D}}
|neck1={{plink|N}}{{efn|kept}}
}}`;
    const tables = [{ style: 'Odd', slots: { head: [`${token('A')}${MARK}`, token('B')], neck: [`${token('N')}${MARK}`] } }];
    const { page, fellBack } = inspectPage(entryOf(content, tables));
    const { head, neck } = page.variants[0].gear.slots;

    // Three head rows on the page, two in the bucket: which is which is not known.
    expect(rowsOf(head)).toEqual([1, 2]);
    expect(head.flatMap(altsOf).map((alt) => [alt.wikiName, alt.notes])).toEqual([['A', []], ['B', []]]);
    // Only that slot: the neck list agrees and keeps its row and its note.
    expect(altsOf(neck[0])[0].notes).toEqual([{ text: 'kept', name: null }]);
    expect(fellBack).toEqual([{ id: 'Test page#g0', slot: 'head' }]);
    expect(page.crossCheck).toBe('ok');
  });

  it('an empty parameter is no row, and a slot key without a number is ignored', () => {
    const content = `{{Recommended equipment|style=Gaps
|weapon={{plink|Ignored}}
|weapon1=
|weapon2={{plink|Whip}}
|weapon4={{plink|Sword}}{{efn|fourth}}
|2h3={{plink|Godsword}}
}}`;
    const tables = [{ style: 'Gaps', slots: { weapon: [token('Whip'), `${token('Sword')}${MARK}`], '2h': [token('Godsword')] } }];
    const { gear } = parsePage(entryOf(content, tables)).variants[0];

    // Row numbers are kept as written.
    expect(rowsOf(gear.slots.weapon)).toEqual([2, 4]);
    expect(altsOf(gear.slots.weapon[1])[0].notes).toEqual([{ text: 'fourth', name: null }]);
    // The template's 2h list is the twoHanded list of a gear table.
    expect(Object.keys(gear.slots)).toEqual(['weapon', 'twoHanded']);
    expect(rowsOf(gear.slots.twoHanded)).toEqual([3]);
  });

  it('Dagannoth Kings — four inventories whose labels match no table go to extras', () => {
    const page = parsedPage('Dagannoth Kings/Strategies');
    const tables = tablesOf(page);

    expect(tables).toHaveLength(3);
    expect(tables[0]).toMatchObject({ tabLabel: 'Tribrid (Solo)', style: 'Tribrid (All Kings)', label: 'Tribrid (Solo)' });
    expect(tables.map((variant) => variant.tabLabel)).toEqual(['Tribrid (Solo)', 'Magic (Rex only)', 'Ranged (Prime only)']);
    for (const variant of tables) expect([variant.inventories, variant.loadouts], variant.id).toEqual([[], []]);

    // Each of the four groups is a worn set with its inventory: an example of its own.
    expect(examplesOf(page).map((variant) => variant.label)).toEqual([
      'Max Tribrid Setup', 'Mid-Level Tribrid Setup', 'Rex safespot setup', 'Early Ironman Rex safespot setup',
    ]);
    for (const variant of examplesOf(page)) {
      expect(variant.loadouts.map((loadout) => loadout.source), variant.id).toEqual(['Equipment']);
      expect(variant.inventories, variant.id).toEqual([variant.loadouts[0].inventory]);
      expect(variant.inventories[0].cells.filter(Boolean).length, variant.id).toBeGreaterThan(10);
    }
    expect(page.extras).toEqual([]);
    expect(inventoriesOf(page).size).toBe(4);
    expect(inspectPage(pageEntry('Dagannoth Kings/Strategies')).pairing.map((pair) => pair.rule)).toEqual([null, null, null, null]);
  });

  it('Slayer task/Trolls — two tables with the same style get different ids and labels', () => {
    const page = parsedPage('Slayer task/Trolls');
    const tables = tablesOf(page);

    expect(tables.map((variant) => variant.id)).toEqual([0, 1, 2, 3, 4].map((n) => `Slayer task/Trolls#g${n}`));
    expect([tables[1].style, tables[4].style]).toEqual(['Magic', 'Magic']);
    expect([tables[1].label, tables[4].label]).toEqual(['Magic (Low level)', 'Magic']);
    expect(tables.map((variant) => variant.label)).toEqual([
      'Melee (Low level)', 'Magic (Low level)', 'Melee (Ice trolls)', 'Melee (Mountain trolls)', 'Magic',
    ]);
    // Two inventories, each in the tab of its table.
    expect(tables.map((variant) => variant.inventories.length)).toEqual([0, 0, 1, 1, 0]);
    expect(tables[2].inventories[0].runePouch).not.toBeNull();
    expect(inspectPage(pageEntry('Slayer task/Trolls')).pairing.map((pair) => pair.rule)).toEqual([1, 1]);
    expect([examplesOf(page), page.extras]).toEqual([[], []]);
  });

  it('Chambers of Xeric', () => {
    const page = parsedPage('Chambers of Xeric/Strategies');
    const tables = tablesOf(page);

    expect(tables).toHaveLength(15);
    expect(tables.slice(0, 3).map((variant) => variant.tabLabel)).toEqual(['Melee', 'Ranged', 'Magic']);
    expect(tables.slice(3).map((variant) => variant.tabLabel)).toEqual(Array(12).fill(null));
    expect(tables.slice(3).map((variant) => variant.label)).toEqual([
      'Tekton', 'Vespula', 'Crystals', 'Melee Vanguard', 'Range Vanguard', 'Mage Vanguard', 'Guardians',
      'Baby Muttadile', 'Big Muttadile',
      'Great Olm Left Claw (Melee / 50 Defence)', 'Great Olm Right Claw (Magic)', 'Great Olm Head (Ranged)',
    ]);
    expect(tables.slice(3).map((variant) => variant.style)).toEqual(tables.slice(3).map((variant) => variant.label));
    expect(tables[3].headingPath).toEqual(['Combat', 'Tekton']);
    for (const variant of tables) expect([variant.inventories, variant.loadouts], variant.id).toEqual([[], []]);

    // The five inventories stand outside every tab, under a heading that has no gear table.
    const inventories = [...inventoriesOf(page)];
    expect(inventories).toHaveLength(5);
    expect(inventories.map((inventory) => inventory.headingPath)).toEqual(Array(5).fill(['Equipment', 'Setups']));
    expect(inspectPage(pageEntry('Chambers of Xeric/Strategies')).pairing.map((pair) => pair.rule)).toEqual(Array(5).fill(null));
    // The first and the fifth end in an empty 29th parameter.
    for (const inventory of [inventories[0], inventories[4]]) {
      expect(inventory.cells).toHaveLength(28);
      expect(inventory.overflow).toEqual([]);
    }
    expect(cellNames(inventories[0])[0]).toBe('Dragon crossbow');
    expect(cellNames(inventories[4]).slice(0, 2)).toEqual(['Twisted bow', 'Necklace of rupture']);
  });

  it('Chambers of Xeric — a row of worn sets above a row of inventories pairs them in order', () => {
    // The wiki lays the five setups out as a table: five {{Equipment}} in one row, their five
    // {{Inventory}} in the next. The last worn set and the first inventory are neighbours in
    // the text, but belong to different columns.
    const page = parsedPage('Chambers of Xeric/Strategies');
    const examples = examplesOf(page);

    expect(examples.map((variant) => variant.id)).toEqual([0, 1, 2, 3, 4].map((n) => `Chambers of Xeric/Strategies#l${n}`));
    // Each is named by the header of its column: under the same headings they would all read alike.
    expect(examples.map((variant) => variant.label)).toEqual(['Minimum', 'Standard', 'Bowfa', 'DHCB', 'Max'].map((column) => 'Equipment › Setups › ' + column));
    for (const variant of examples) expect([variant.loadouts[0].label, variant.inventories[0].label]).toEqual([variant.label, variant.label]);
    expect(examples.map((variant) => variant.loadouts[0].worn.head.wikiName)).toEqual([
      'Helm of Neitiznot', 'Blood Moon helm', 'Serpentine helm', 'Neitiznot faceguard', 'Torva full helm',
    ]);
    expect(examples.map((variant) => cellNames(variant.loadouts[0].inventory)[0])).toEqual([
      'Dragon crossbow', 'Dragon crossbow', 'Bow of Faerdhinen', 'Dragon hunter crossbow', 'Twisted bow',
    ]);
    for (const variant of examples) expect(variant.inventories).toEqual([variant.loadouts[0].inventory]);
    expect(page.extras).toEqual([]);
  });

  it('Chambers of Xeric — footnotes attach to the right item', () => {
    const [special] = variantOf(parsedPage('Chambers of Xeric/Strategies'), 'g0').gear.slots.special;
    const defence = {
      text: 'The special attack of this weapon is guaranteed to reduce the defensive stats of Tekton, regardless of whether or not a successful hit is rolled.',
      name: 'defence',
    };
    const bgs = { text: 'Additional special attacks granted by the Lightbearer allow the BGS to outperform Elder maul / DWH', name: 'bgs' };

    expect(special.row).toBe(1);
    expect(namesOf(special)).toEqual([[['Bandos godsword']], [['Elder maul'], ['Dragon warhammer']]]);
    // The wikitext writes: godsword{{efn|name=defence}}{{efn|…|name=bgs}} + maul{{efn|…|name=defence}}
    // > warhammer{{efn|name=defence}}. The first use comes before the definition.
    expect(altsOf(special).map((alt) => alt.notes)).toEqual([[defence, bgs], [defence], [defence]]);
  });

  it('Inferno', () => {
    const page = parsedPage('Inferno/Strategies');
    const [learner, onTask, mageTank] = tablesOf(page);

    expect([learner.tabLabel, learner.style]).toEqual(['Learner / First cape', 'First cape']);
    expect([onTask.tabLabel, onTask.style]).toEqual(['On-Task', 'On task']);
    expect([mageTank.tabLabel, mageTank.style]).toEqual(['Mage tank', 'Mage tank']);
    // The tab "On Task" of the inventories is the tab "On-Task" of the tables once only letters
    // and digits count.
    expect(onTask.inventories.map((inventory) => inventory.label)).toEqual(['On Task']);
    expect(mageTank.inventories.map((inventory) => inventory.label)).toEqual(['Mage tank']);
    expect(learner.inventories).toEqual([]);
    expect(examplesOf(page).map((variant) => variant.label)).toEqual(['Max Twisted bow', 'Bowfa']);
    expect(inspectPage(pageEntry('Inferno/Strategies')).pairing.map((pair) => pair.rule)).toEqual([null, null, 2, 2]);
    expect(inventoriesOf(page).size).toBe(4);
    for (const inventory of inventoriesOf(page)) expect(inventory.runePouch, inventory.label).not.toBeNull();
  });

  it('Doom of Mokhaiotl', () => {
    const page = parsedPage('Doom of Mokhaiotl/Strategies');
    const tables = tablesOf(page);

    expect(tables.map((variant) => [variant.tabLabel, variant.style])).toEqual([
      ['Ranged', 'Ranged'], ['Larvae', 'clearing Demonic larvae'], ['Melee Punish', 'Melee punish'],
    ]);
    expect(tables.map((variant) => variant.gear.slots.twoHanded.length)).toEqual([2, 2, 3]);
    // Only the second has a one-handed weapon list next to it.
    expect(tables.map((variant) => Object.hasOwn(variant.gear.slots, 'weapon'))).toEqual([false, true, false]);
    for (const variant of tables) expect([variant.inventories, variant.loadouts], variant.id).toEqual([[], []]);

    expect(examplesOf(page).map((variant) => variant.label)).toEqual(['Max Ranged', 'Budget']);
    expect(page.extras).toEqual([]);
    expect(inventoriesOf(page).size).toBe(2);
  });

  it('Fortis Colosseum', () => {
    const page = parsedPage('Fortis Colosseum/Strategies');
    const tables = tablesOf(page);

    expect(page.variants).toHaveLength(6);
    expect([tables[1].tabLabel, tables[1].style, tables[1].label]).toEqual(['Magic', 'Mage', 'Magic']);
    expect(tables.map((variant) => variant.style)).toEqual(['Ranged', 'Mage', 'Budget', 'Melee', 'GM time', 'High efficiency']);
    expect(tables[3].label).toBe('Melee only (not recommended for first quiver)');
    for (const variant of tables) {
      expect(variant.inventories, variant.id).toHaveLength(1);
      expect(variant.loadouts.map((loadout) => loadout.inventory), variant.id).toEqual(variant.inventories);
      expect(variant.inventories[0].runePouch, variant.id).not.toBeNull();
    }
    expect(inspectPage(pageEntry('Fortis Colosseum/Strategies')).pairing.map((pair) => pair.rule)).toEqual(Array(6).fill(1));
    expect(page.extras).toEqual([]);
  });

  it("Yama — two tables in one tab share the tab's inventories", () => {
    const page = parsedPage('Yama/Strategies');
    const [melee, flares, mage] = tablesOf(page);

    expect([melee.id, flares.id]).toEqual(['Yama/Strategies#g0', 'Yama/Strategies#g1']);
    expect([melee.tabLabel, flares.tabLabel]).toEqual(['Melee', 'Melee']);
    expect([melee.style, flares.style]).toEqual(['Melee', 'Void flares']);
    expect([melee.label, flares.label]).toEqual(['Melee', 'Melee']);
    expect(melee.inventories).toHaveLength(1);
    expect(melee.inventories[0].label).toBe('Melee');
    expect(flares.inventories).toEqual(melee.inventories);
    expect(flares.loadouts).toEqual(melee.loadouts);
    expect(flares.inventories[0]).toBe(melee.inventories[0]);
    // No inventory tab is called "Mage": "Max Mage" and "Learner (Mage)" are other setups.
    expect([mage.tabLabel, mage.inventories]).toEqual(['Mage', []]);
  });

  it('Yama — 13 inventories are distributed without loss', () => {
    const page = parsedPage('Yama/Strategies');
    const { content } = pageEntry('Yama/Strategies');

    expect(findTemplates(stripInert(content), 'Inventory')).toHaveLength(13);
    expect(inventoriesOf(page).size).toBe(13);
    // One with the two Melee tables, eleven with a worn set as examples, and the second
    // inventory of the tab "Oathplate/Harmony", which has no worn set of its own.
    expect(new Set(tablesOf(page).flatMap((variant) => variant.inventories)).size).toBe(1);
    expect(examplesOf(page).map((variant) => variant.label)).toEqual([
      'Max Mage', 'Melee and Mage', 'Learner (Mage)', 'Catalyst/Worm/Shard', 'Oathplate/Harmony', 'Forfeit Breath',
      'Glyphic Attenuation', 'Sensory Clouding', 'Divine Severance', 'Bloodied Blows', 'Contract of Forfeit Breath',
    ]);
    for (const variant of examplesOf(page)) expect(variant.inventories, variant.id).toHaveLength(1);
    expect(page.extras.map((inventory) => [inventory.label, inventory.source])).toEqual([['Oathplate/Harmony', 'Inventory']]);
    // Twelve rune pouches: every inventory but the untabbed last one has its own.
    expect([...inventoriesOf(page)].filter((inventory) => inventory.runePouch !== null)).toHaveLength(12);
    expect(examplesOf(page).at(-1).inventories[0].runePouch).toBeNull();
  });

  it('One-defence pure — a comment does not shift cells', () => {
    const page = parsedPage('One-defence pure');
    const { content, tables } = pageEntry('One-defence pure');
    const templates = findTemplates(stripInert(content), 'Recommended equipment');

    expect(page.variants.map((variant) => [variant.kind, variant.label])).toEqual([['table', 'Melee'], ['table', 'Ranged'], ['table', 'Magic']]);
    // The Ranged table holds a comment with four old ammo rows.
    expect(content).toContain('<!-- |ammo1 = {{plink|Dragon arrow}}s');
    templates.forEach((template, i) => {
      for (const [slot, cells] of Object.entries(tables[i].slots)) {
        const written = Object.keys(template.named).filter((key) => key.startsWith(slot) && template.named[key] !== '');
        expect(written.length, `${tables[i].style} ${slot}`).toBe(cells.length);
      }
    });
    expect(inspectPage(pageEntry('One-defence pure')).fellBack).toEqual([]);

    const { ammo } = page.variants[1].gear.slots;
    expect(rowsOf(ammo)).toEqual([1, 2, 3, 4]);
    expect(namesOf(ammo[0])).toEqual([[['Seeking dragon arrow', 'Dragon bolts', 'Moonlight antler bolts']]]);
    expect(altsOf(ammo[1]).map((alt) => alt.notes.map((note) => note.name))).toEqual([['seeking'], ['seeking'], [], [], []]);
    expect(page.variants.map((variant) => Object.hasOwn(variant.gear.slots, 'twoHanded'))).toEqual([true, true, false]);
    expect(page.variants.slice(0, 2).map((variant) => rowsOf(variant.gear.slots.twoHanded))).toEqual([[1, 2, 3, 4], [1, 2, 3]]);
  });

  it('Free-to-play Melee training — lead text and inline requirement annotations', () => {
    const page = parsedPage('Free-to-play Melee training');
    const [variant] = page.variants;

    expect(page.variants).toHaveLength(1);
    expect(variant).toMatchObject({
      id: 'Free-to-play Melee training#g0',
      kind: 'table',
      label: 'Melee gear',
      style: 'Melee gear',
      tabLabel: null,
      headingPath: ['Equipment choice'],
    });
    // body1 = Crush defence<br/>{{plink|Rune chainbody}} <small>(40 [[Defence]])</small><br/> Stab or slash defence<br/>…
    const [body] = variant.gear.slots.body;
    expect(body.lead).toBe('Crush defence');
    expect(altsOf(body)[0]).toMatchObject({ wikiName: 'Rune chainbody', annotations: ['40 Defence', 'Stab or slash defence'] });
    // weapon1 = {{plink|Rune scimitar}} <small>(40 [[Attack]])</small>
    expect(altsOf(variant.gear.slots.weapon[0])).toEqual([
      { wikiName: 'Rune scimitar', file: 'Rune scimitar.png', annotations: ['40 Attack'], notes: [] },
    ]);
    // neck5 is written and empty: four rows.
    expect(rowsOf(variant.gear.slots.neck)).toEqual([1, 2, 3, 4]);
    // A footnote defined in one cell (<ref name='dg'>…</ref>) and used again in another (<ref name='dg'/>).
    const gold = altsOf(variant.gear.slots.legs[1])[0];
    expect(gold.wikiName).toBe('Decorative armour (gold platelegs)');
    expect(gold.notes).toEqual([altsOf(variant.gear.slots.head[1])[0].notes[0]]);
    expect(gold.notes[0]).toMatchObject({ name: 'dg', text: expect.stringMatching(/^Gold decorative armour pieces/) });
  });

  it('mismatched counts give bucketMismatch and bucket-only tables', () => {
    const entry = pageEntry('Vorkath/Strategies');
    const text = stripInert(entry.content);
    const [, second] = findTemplates(text, 'Recommended equipment');
    const { page, fellBack, pairing } = inspectPage({ ...entry, content: text.slice(0, second.start) + text.slice(second.end) });

    expect(page.crossCheck).toBe('bucketMismatch');
    expect(page.variants.map((variant) => [variant.id, variant.kind, variant.label, variant.style, variant.tabLabel])).toEqual([
      ['Vorkath/Strategies#g0', 'table', 'Ranged (crossbow)', 'Ranged (crossbow)', null],
      ['Vorkath/Strategies#g1', 'table', 'Melee', 'Melee', null],
    ]);
    for (const variant of page.variants) {
      expect([variant.headingPath, variant.inventories, variant.loadouts], variant.id).toEqual([[], [], []]);
      for (const [slot, cells] of Object.entries(variant.gear.slots)) {
        expect(rowsOf(cells), `${variant.id} ${slot}`).toEqual(cells.map((_, i) => i + 1));
        expect(cells.flatMap(altsOf).flatMap((alt) => alt.notes), `${variant.id} ${slot}`).toEqual([]);
      }
    }
    // The cells themselves are read as on an aligned page.
    expect(namesOf(page.variants[0].gear.slots.head[0])).toEqual([[['Masori mask (f)', 'Void ranger helm']]]);
    expect([page.extras, fellBack, pairing]).toEqual([[], [], []]);
  });

  it('an entry without wikitext is built from the bucket alone', () => {
    const entry = pageEntry('Vorkath/Strategies');
    const bare = parsePage({ ...entry, content: null, aligned: false });

    expect(bare.crossCheck).toBe('bucketMismatch');
    expect(bare.variants.map((variant) => variant.label)).toEqual(['Ranged (crossbow)', 'Melee']);
    // aligned: false alone says the pair was never checked together: the wikitext is not used.
    expect(parsePage({ ...entry, aligned: false })).toEqual({ ...bare });
    // A table without a style is named by its place.
    const unnamed = parsePage(entryOf(null, [gearTable(''), gearTable('[[Melee]] gear'), gearTable('  ')], { aligned: false }));
    expect(unnamed.variants.map((variant) => [variant.label, variant.style])).toEqual([
      ['Setup 1', null], ['Melee gear', 'Melee gear'], ['Setup 3', null],
    ]);
  });

  it('a single table takes an untabbed inventory', () => {
    const content = `==Gear==
<tabber>
Melee=
${gearTemplate('Melee')}
</tabber>
==What to bring==
{{Inventory|Shark|Shark}}
{{Rune pouch|Law rune|Dust rune|Chaos rune}}`;
    const { page, pairing } = inspectPage(entryOf(content, [gearTable('Melee')]));
    const [variant] = page.variants;

    expect(page.variants).toHaveLength(1);
    expect(variant.inventories).toHaveLength(1);
    expect(variant.inventories[0]).toMatchObject({ label: 'What to bring', headingPath: ['What to bring'], source: 'Inventory' });
    expect(cellNames(variant.inventories[0]).slice(0, 3)).toEqual(['Shark', 'Shark', null]);
    expect(variant.inventories[0].runePouch.runes).toHaveLength(3);
    expect(pairing).toEqual([{ label: 'What to bring', rule: 3 }]);
    expect(page.extras).toEqual([]);

    // Only outside tabs: an inventory in a tab of another name is another setup.
    const tabbed = inspectPage(entryOf(`${content}\n<tabber>\nSafespot=\n{{Inventory|Lobster}}\n</tabber>`, [gearTable('Melee')]));
    expect(tabbed.pairing.map((pair) => pair.rule)).toEqual([3, null]);
    expect(tabbed.page.variants[0].inventories).toHaveLength(1);
    expect(tabbed.page.extras.map((inventory) => inventory.label)).toEqual(['Safespot']);
  });

  it("an untabbed inventory under a table's heading is attached to it", () => {
    const content = `==Melee==
${gearTemplate('Melee')}
{{Inventory|Shark}}
==Ranged==
===Gear===
${gearTemplate('Ranged')}
{{Equipment|weapon=Magic shortbow}}
{{Inventory|Manta ray}}
==Other==
{{Inventory|Lobster}}`;
    const { page, pairing } = inspectPage(entryOf(content, [gearTable('Melee'), gearTable('Ranged')]));
    const [melee, ranged] = page.variants;

    expect(melee.inventories.map(cellNames).map((names) => names[0])).toEqual(['Shark']);
    expect(ranged.inventories.map(cellNames).map((names) => names[0])).toEqual(['Manta ray']);
    expect(ranged.headingPath).toEqual(['Ranged', 'Gear']);
    // The worn set next to an inventory comes along as a loadout.
    expect(melee.loadouts).toEqual([]);
    expect(ranged.loadouts).toHaveLength(1);
    expect(ranged.loadouts[0]).toMatchObject({ label: 'Ranged › Gear', source: 'Equipment', worn: { weapon: { wikiName: 'Magic shortbow' } } });
    expect(ranged.loadouts[0].inventory).toBe(ranged.inventories[0]);
    expect(pairing.map((pair) => pair.rule)).toEqual([4, 4, null]);
    expect(page.extras.map((inventory) => inventory.label)).toEqual(['Other']);
  });

  it('an unpaired inventory is never attached', () => {
    const content = `==Equipment==
<tabber>
Melee=
${gearTemplate('Melee')}
|-|
Ranged=
${gearTemplate('Ranged')}
</tabber>
<tabber>
Safespot=
{{Inventory|Lobster}}
|-|
=
{{Inventory|Trout}}
</tabber>
==Other==
{{Inventory|Shark}}`;
    const { page, pairing } = inspectPage(entryOf(content, [gearTable('Melee'), gearTable('Ranged')]));

    // The two in tabs stand under the heading of the tables, but a tab of another name is
    // another setup: the heading counts only outside tabs.
    for (const variant of tablesOf(page)) expect([variant.inventories, variant.loadouts], variant.id).toEqual([[], []]);
    expect(examplesOf(page)).toEqual([]);
    // Each keeps a label of its own: its tab, else its headings.
    expect(page.extras.map((inventory) => [inventory.label, cellNames(inventory)[0]])).toEqual([
      ['Safespot', 'Lobster'], ['Equipment', 'Trout'], ['Other', 'Shark'],
    ]);
    expect(pairing.map((pair) => pair.rule)).toEqual([null, null, null]);
  });

  it('the first rule that finds a table decides, and it alone', () => {
    const content = `==Equipment==
<tabber>
Melee=
${gearTemplate('Melee')}
{{Inventory|Shark}}
|-|
Ranged=
${gearTemplate('Ranged')}
</tabber>
==Bosses==
<tabber>
Melee=
${gearTemplate('Boss melee')}
|-|
Ranged=
{{Inventory|Manta ray}}
</tabber>
${gearTemplate('Other')}
{{Inventory|Lobster}}`;
    const tables = ['Melee', 'Ranged', 'Boss melee', 'Other'].map((style) => gearTable(style));
    const { page, pairing } = inspectPage(entryOf(content, tables));
    const firstCells = page.variants.map((variant) => variant.inventories.map((inventory) => cellNames(inventory)[0]));

    // Shark shares a tab with the first table. The third table has a tab of that name too, but
    // the same tab comes before the same label.
    // Manta ray shares its tab with no table; its tab is called like the tab of the second.
    // Lobster stands outside every tab, under the headings of the third and fourth table.
    expect(firstCells).toEqual([['Shark'], ['Manta ray'], ['Lobster'], ['Lobster']]);
    expect(pairing).toEqual([{ label: 'Melee', rule: 1 }, { label: 'Ranged', rule: 2 }, { label: 'Bosses', rule: 4 }]);
    expect(page.extras).toEqual([]);
  });

  it('an inventory above every heading and tab is named by its place among the inventories', () => {
    const content = `{{Inventory|Shark}}
{{Equipment|head=Coif}}
${gearTemplate('Melee')}
${gearTemplate('Ranged')}
==Later==
{{Inventory|Lobster}}`;
    const page = parsePage(entryOf(content, [gearTable('Melee'), gearTable('Ranged')]));

    // No tab, no style, no heading: "Setup n" by the place in the list of variants.
    const bare = parsePage(entryOf('{{Recommended equipment|head1={{plink|Coif}}}}', [gearTable('', 'Coif')]));
    expect(bare.variants.map((variant) => [variant.label, variant.style, variant.tabLabel, variant.headingPath])).toEqual([['Setup 1', null, null, []]]);

    // Both tables stand above every heading as well, so the first inventory shares their
    // (empty) heading path and goes to both; the worn set next to it comes along.
    expect(page.variants.map((variant) => variant.inventories.map((inventory) => inventory.label))).toEqual([['Inventory 1'], ['Inventory 1']]);
    expect(page.variants[0].loadouts.map((loadout) => loadout.label)).toEqual(['Loadout 1']);
    expect(page.extras.map((inventory) => inventory.label)).toEqual(['Later']);
  });

  it('a worn set and an inventory form one loadout only when they stand close together in one place', () => {
    const filler = 'x'.repeat(200);
    const page = (between) => parsePage(entryOf(
      `${gearTemplate('Melee')}\n${gearTemplate('Ranged')}\n==Setups==\n{{Equipment|head=Coif}}${between}{{Inventory|Shark}}`,
      [gearTable('Melee'), gearTable('Ranged')],
    ));

    // 199 characters between the end of the one and the start of the other: one loadout.
    const near = page(filler.slice(1));
    expect(examplesOf(near)).toHaveLength(1);
    expect(examplesOf(near)[0].loadouts[0]).toMatchObject({ source: 'Equipment', worn: { head: { wikiName: 'Coif' } } });
    expect(cellNames(examplesOf(near)[0].inventories[0])[0]).toBe('Shark');
    expect(near.extras).toEqual([]);

    // 200: a worn set without an inventory, and an inventory by itself.
    const far = page(filler);
    expect(examplesOf(far).map((variant) => [variant.label, variant.loadouts[0].inventory, variant.inventories])).toEqual([['Setups', null, []]]);
    expect(far.extras.map((inventory) => cellNames(inventory)[0])).toEqual(['Shark']);

    // Close together, but under different headings.
    const apart = page('\n==Bring==\n');
    expect(examplesOf(apart)[0].loadouts[0].inventory).toBeNull();
    expect(apart.extras.map((inventory) => inventory.label)).toEqual(['Bring']);

    // The inventory may come first.
    const reversed = parsePage(entryOf(
      `${gearTemplate('Melee')}\n${gearTemplate('Ranged')}\n==Setups==\n{{Inventory|Shark}}\n{{Equipment|head=Coif}}`,
      [gearTable('Melee'), gearTable('Ranged')],
    ));
    expect(examplesOf(reversed).map((variant) => cellNames(variant.loadouts[0].inventory)[0])).toEqual(['Shark']);
    expect(reversed.extras).toEqual([]);
  });

  it('an inventory belongs to one worn set at most, and the one before it comes first', () => {
    const page = (setups) => parsePage(entryOf(
      `${gearTemplate('Melee')}\n${gearTemplate('Ranged')}\n==Setups==\n${setups}`,
      [gearTable('Melee'), gearTable('Ranged')],
    ));
    const worn = (name) => `{{Equipment|head=${name}}}`;
    const bring = (name) => `{{Inventory|${name}}}`;
    const pairs = (parsed) => examplesOf(parsed).map((variant) => [
      variant.loadouts[0].worn.head.wikiName,
      variant.loadouts[0].inventory ? cellNames(variant.loadouts[0].inventory)[0] : null,
    ]);

    // Two worn sets and one inventory: it goes with the one next to it.
    expect(pairs(page(`${worn('A')}${worn('B')}${bring('1')}`))).toEqual([['A', null], ['B', '1']]);
    // One worn set and two inventories: the second stands alone.
    const two = page(`${worn('A')}${bring('1')}${bring('2')}`);
    expect(pairs(two)).toEqual([['A', '1']]);
    expect(two.extras.map((inventory) => cellNames(inventory)[0])).toEqual(['2']);
    // Pairs in a row.
    expect(pairs(page(`${worn('A')}${bring('1')}${worn('B')}${bring('2')}`))).toEqual([['A', '1'], ['B', '2']]);
    // A row of three worn sets and then their three inventories: in order.
    expect(pairs(page(`${worn('A')}${worn('B')}${worn('C')}${bring('1')}${bring('2')}${bring('3')}`))).toEqual([['A', '1'], ['B', '2'], ['C', '3']]);
    // Three and two is no such table: only the neighbours pair.
    const uneven = page(`${worn('A')}${worn('B')}${worn('C')}${bring('1')}${bring('2')}`);
    expect(pairs(uneven)).toEqual([['A', null], ['B', null], ['C', '1']]);
    expect(uneven.extras.map((inventory) => cellNames(inventory)[0])).toEqual(['2']);
  });

  it('a rune pouch goes to the inventory of its tab', () => {
    const content = `<tabber>
Melee=
${gearTemplate('Melee')}
{{Inventory|Shark}}
{{Rune pouch|Law rune|Dust rune|Chaos rune}}
|-|
Ranged=
${gearTemplate('Ranged')}
{{Rune pouch|Fire rune|Blood rune|Cosmic rune|Death rune\\500}}
{{Inventory|Manta ray}}
{{Inventory|Anglerfish}}
|-|
Magic=
${gearTemplate('Magic')}
{{Inventory|Lobster}}
{{Inventory|Trout}}
{{Inventory|Bass}}
{{Rune pouch|1=Water rune|2=Death rune}}
{{Rune pouch|Air rune}}
|-|
Tank=
${gearTemplate('Tank')}
{{Rune pouch|Soul rune}}
</tabber>`;
    const tables = ['Melee', 'Ranged', 'Magic', 'Tank'].map((style) => gearTable(style));
    const [melee, ranged, magic, tank] = parsePage(entryOf(content, tables)).variants;
    const runesOf = (inventory) => inventory.runePouch?.runes.map((rune) => rune.wikiName) ?? null;

    expect(melee.inventories.map(runesOf)).toEqual([['Law rune', 'Dust rune', 'Chaos rune']]);
    expect(melee.inventories[0].runePouch.divine).toBe(false);
    // Before both inventories: it goes to the nearest one after it.
    expect(ranged.inventories.map(runesOf)).toEqual([['Fire rune', 'Blood rune', 'Cosmic rune', 'Death rune'], null]);
    expect(ranged.inventories[0].runePouch).toMatchObject({ divine: true, runes: expect.arrayContaining([{ wikiName: 'Death rune', qty: 500 }]) });
    // Behind all three: to the nearest one before it. An inventory keeps the first pouch it gets.
    expect(magic.inventories.map(runesOf)).toEqual([null, null, ['Water rune', 'Death rune']]);
    // A pouch without an inventory in its tab belongs to nothing.
    expect(tank.inventories).toEqual([]);
  });

  it('a row of inventories above a row of rune pouches pairs them in order', () => {
    // As the wiki lays out a table of setups: the inventories in one row, their pouches in the
    // next. Read by distance alone, every pouch would belong to the last inventory.
    const page = (setups) => parsePage(entryOf(`${gearTemplate('Melee')}\n==Setups==\n${setups}`, [gearTable('Melee')]));
    const bring = (name) => `{{Inventory|${name}}}`;
    const pouch = (rune) => `{{Rune pouch|${rune}}}`;
    const runesOf = (parsed) => parsed.variants[0].inventories.map((inventory) => [cellNames(inventory)[0], inventory.runePouch?.runes[0].wikiName ?? null]);

    expect(runesOf(page(`${bring('A')}${bring('B')}${bring('C')}\n${pouch('Law rune')}${pouch('Fire rune')}${pouch('Soul rune')}`))).toEqual([
      ['A', 'Law rune'], ['B', 'Fire rune'], ['C', 'Soul rune'],
    ]);
    // A pouch that names no rune keeps its place in the row and is no pouch.
    expect(runesOf(page(`${bring('A')}${bring('B')}\n${pouch('')}${pouch('Fire rune')}`))).toEqual([['A', null], ['B', 'Fire rune']]);
    // Two inventories and one pouch are no such table: the pouch goes to the one before it.
    expect(runesOf(page(`${bring('A')}${bring('B')}\n${pouch('Law rune')}`))).toEqual([['A', null], ['B', 'Law rune']]);
    // Each pouch behind its inventory is no such table either.
    expect(runesOf(page(`${bring('A')}${pouch('Law rune')}${bring('B')}${pouch('Fire rune')}`))).toEqual([['A', 'Law rune'], ['B', 'Fire rune']]);
  });

  it('outside tabs a rune pouch goes to an inventory under the same headings only', () => {
    const content = `${gearTemplate('Melee')}
${gearTemplate('Ranged')}
==First==
{{Inventory|Shark}}
==Second==
{{Rune pouch|Law rune}}
==Third==
{{Inventory|Lobster}}
{{Rune pouch|Fire rune}}`;
    const page = parsePage(entryOf(content, [gearTable('Melee'), gearTable('Ranged')]));

    expect(page.extras.map((inventory) => [inventory.label, inventory.runePouch?.runes[0].wikiName ?? null])).toEqual([
      ['First', null], ['Third', 'Fire rune'],
    ]);
  });

  it('stale and revid pass through', () => {
    const entry = entryOf(gearTemplate('Melee'), [gearTable('Melee')], { revid: 987654, stale: true, checkedAt: FIXTURE_NOW - 5 });
    const page = parsePage(entry);

    expect(Object.keys(page)).toEqual(['title', 'revid', 'timestamp', 'checkedAt', 'stale', 'crossCheck', 'variants', 'extras']);
    expect(page).toMatchObject({
      title: 'Test page',
      revid: 987654,
      timestamp: '2026-10-13T08:00:00Z',
      checkedAt: FIXTURE_NOW - 5,
      stale: true,
      crossCheck: 'ok',
    });
    expect(parsedPage('Vorkath/Strategies')).toMatchObject({
      title: 'Vorkath/Strategies',
      revid: null,
      timestamp: rawPage('Vorkath/Strategies').timestamp,
      checkedAt: FIXTURE_NOW,
      stale: false,
    });
    // What the entry does not say is unknown, not zero and not "stale".
    expect(parsePage({ title: 'Bare', content: gearTemplate('Melee'), tables: [gearTable('Melee')] })).toMatchObject({
      revid: null, timestamp: null, checkedAt: null, stale: false, crossCheck: 'ok',
    });
  });

  it('the 12 golden pages parse without throwing and give as many table variants as bucket rows', () => {
    for (const title of GOLDEN) {
      const page = parsedPage(title);

      expect(page.crossCheck, title).toBe('ok');
      expect(tablesOf(page), title).toHaveLength(rawBucketRows(title).length);
      // Tables first, in page order, then the examples; order is the place in that list.
      expect(page.variants.map((variant) => variant.order), title).toEqual(page.variants.map((_, i) => i));
      expect(page.variants.map((variant) => variant.kind).join(' '), title).toMatch(/^(table ?)+(example ?)*$/);
      expect(new Set(page.variants.map((variant) => variant.id)).size, title).toBe(page.variants.length);
      // Every bucket cell is there, in the list of its slot.
      const { tables } = pageEntry(title);
      tablesOf(page).forEach((variant, i) => {
        const lengths = Object.fromEntries(Object.entries(variant.gear.slots).map(([slot, cells]) => [slot === 'twoHanded' ? '2h' : slot, cells.length]));
        expect(lengths, variant.id).toEqual(Object.fromEntries(Object.entries(tables[i].slots).map(([slot, cells]) => [slot, cells.length])));
      });
      expect(inspectPage(pageEntry(title)).fellBack, title).toEqual([]);
    }
  });

  it('a variant has the fields of the contract and no other', () => {
    const page = parsedPage('Vorkath/Strategies');
    const keys = ['id', 'page', 'order', 'kind', 'label', 'tabLabel', 'style', 'headingPath', 'gear', 'loadouts', 'inventories'];

    for (const variant of page.variants) expect(Object.keys(variant), variant.id).toEqual(keys);
    const [table] = page.variants;
    expect(Object.keys(table.gear)).toEqual(['slots']);
    // The slots a table has, in the order of the template.
    expect(Object.keys(table.gear.slots)).toEqual(['head', 'neck', 'cape', 'body', 'legs', 'weapon', 'shield', 'ammo', 'hands', 'feet', 'ring', 'special']);
    expect(Object.keys(table.gear.slots.head[0])).toEqual(['row', 'parts', 'lead', 'text']);
    // An alternative carries its notes; the count of placeholders was only needed to place them.
    expect(Object.keys(altsOf(table.gear.slots.head[0])[0])).toEqual(['wikiName', 'file', 'annotations', 'notes']);
    expect(Object.keys(table.inventories[0])).toEqual(['label', 'headingPath', 'orient', 'cells', 'overflow', 'runePouch', 'source']);
    expect(Object.keys(table.loadouts[0])).toEqual(['label', 'source', 'worn', 'inventory', 'runePouch']);
  });

  it('a text cell keeps its row and its text', () => {
    const content = '{{Recommended equipment|style=Magic|shield1={{plink|Book of the dead}}|shield3=None|ammo2=See [[Ranged]]}}';
    const tables = [{ style: 'Magic', slots: { shield: [token('Book of the dead'), 'None'], ammo: ['See [[Ranged]]'] } }];
    const { slots } = parsePage(entryOf(content, tables)).variants[0].gear;

    expect(slots.shield[1]).toEqual({ row: 3, parts: [], lead: null, text: 'None' });
    expect(slots.ammo).toEqual([{ row: 2, parts: [], lead: null, text: 'See Ranged' }]);
  });

  it('no parsed label, name or note holds markup', () => {
    const marked = /<\/?[a-z]|\[\[|\]\]|UNIQ--|'''/i;
    const seen = [];
    const walk = (value, key) => {
      if (typeof value === 'string') {
        // `raw` is an inventory cell as the wiki wrote it, kept to be shown as text.
        if (key !== 'raw') seen.push(value);
      } else if (value !== null && typeof value === 'object') {
        for (const [name, inner] of Object.entries(value)) walk(inner, name);
      }
    };
    for (const title of GOLDEN) walk(parsedPage(title));

    expect(seen.length).toBeGreaterThan(5000);
    expect(seen.filter((text) => marked.test(text) || text.includes(DEL))).toEqual([]);
  });

  it('hostile text in a tab label, a style, a heading or a loadout name comes out as text', () => {
    const content = `==<b>Gear</b> [[File:x.png]]==
<tabber>
<b>Melee</b><br/>=
{{Recommended equipment|style=<script>alert(1)</script>Melee|head1={{plink|Coif}}}}
{{Loadout|loadoutname=<i>Max</i> [[setup]]|head=Coif|1=Shark}}
</tabber>`;
    const [variant] = parsePage(entryOf(content, [gearTable('<script>alert(1)</script>Melee', 'Coif')])).variants;

    expect(variant).toMatchObject({ tabLabel: 'Melee', style: 'alert(1)Melee', label: 'Melee', headingPath: ['Gear'] });
    expect(variant.loadouts[0].label).toBe('Max setup');
    expect(JSON.stringify(variant)).not.toMatch(/<\/?[a-z]/i);
  });

  it('never throws on a page it cannot read', () => {
    const broken = [
      '{{Recommended equipment|style=Melee|head1={{plink|Coif}}',
      '<tabber>\nMelee=\n{{Recommended equipment|style=Melee|head1={{plink|Coif}}}}\n{{Inventory|Shark',
      '</tabber>{{Recommended equipment|style=Melee}}<tabber><tabber>|-|',
      '{{Recommended equipment|style=Melee|head1=}}{{Equipment}}{{Inventory}}{{Rune pouch}}{{Loadout}}',
      '{{Recommended equipment|style=Melee|head1={{plink|Coif}}}}'.repeat(3),
    ];
    for (const content of broken) {
      const page = parsePage(entryOf(content, [gearTable('Melee', 'Coif')]));
      expect(page.variants.length, content).toBeGreaterThanOrEqual(1);
      expect(page.variants[0].gear.slots.head, content).toHaveLength(1);
    }
    for (const entry of [undefined, null, 7, 'page', {}, { title: 5, tables: 'none', content: {} }, { tables: [null, 3, {}, { slots: { head: 'x' } }] }]) {
      expect(() => parsePage(entry), JSON.stringify(entry)).not.toThrow();
    }
    expect(parsePage(undefined)).toEqual({
      title: '', revid: null, timestamp: null, checkedAt: null, stale: false, crossCheck: 'bucketMismatch', variants: [], extras: [],
    });
    // A table the bucket gives without cells is still a variant: the page has that table.
    expect(parsePage({ title: 'T', tables: [{}] }).variants.map((variant) => [variant.id, variant.label, variant.gear])).toEqual([
      ['T#g0', 'Setup 1', { slots: {} }],
    ]);
  });

  it('parsing the same entry twice gives the same page, and the entry is not changed', () => {
    for (const title of ['Yama/Strategies', 'Zulrah/Strategies']) {
      // pageEntry() is frozen: a parser that wrote into it would throw here.
      expect(parsePage(pageEntry(title)), title).toEqual(parsedPage(title));
    }
    expect(JSON.parse(JSON.stringify(parsedPage('Fortis Colosseum/Strategies')))).toEqual(parsedPage('Fortis Colosseum/Strategies'));
  });
});

describe('inspectPage', () => {
  it('gives the page of parsePage with what the parser check counts', () => {
    const entry = pageEntry('Yama/Strategies');
    const { page, fellBack, pairing } = inspectPage(entry);

    expect(page).toEqual(parsedPage('Yama/Strategies'));
    expect(fellBack).toEqual([]);
    // One line per {{Inventory}} of the page, in page order, with the rule that attached it.
    expect(pairing).toHaveLength(13);
    expect(pairing[0]).toEqual({ label: 'Melee', rule: 2 });
    expect(pairing.slice(1).map((pair) => pair.rule)).toEqual(Array(12).fill(null));
    // The inventory of a {{Loadout}} is no {{Inventory}}.
    expect(inspectPage(pageEntry('Zulrah/Strategies')).pairing).toEqual([]);
  });
});
