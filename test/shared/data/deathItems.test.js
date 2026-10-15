// The death table src/shared/data/death-items.json (Wilderness plan 5.3, W§7.2): what a player
// kill does to an item that cannot be traded. It is checked against the fixture slices, and held to
// the three pages it was read from ("(broken)", "(l)" and "Perdu") as the fixtures hold them;
// scripts/data/validate-curated.mjs runs the same check against the whole saved data.
import { describe, expect, it } from 'vitest';
import { tables } from '../../../src/shared/data/index.js';
import { brokenTable, lockableItems, mapLockable, perduLines, validateDeathItems } from '../../../src/shared/data/validate.js';
import { buildWikiItemIndex } from '../../../src/shared/items/wikiIndex.js';
import { aliases, deathItems, deathPages, equipment, index, itemRows, mapping } from '../setup/data.js';

const BROKEN = '(broken)';
const LOCKED = '(l)';
const PERDU = 'Perdu';

// The validator over the fixture slices; with the three pages when `withPages` is set.
const check = (table, { withPages = false, pages = undefined, at = index(), complete = true } = {}) => validateDeathItems(table, {
  index: at,
  pages: pages ?? (withPages ? deathPages() : null),
  complete,
});

// A copy of the table with one row changed, removed or added. A row is found by its first item.
const rowOf = (table, item) => table.rows.find((row) => row.items[0] === item);
const withRow = (item, change) => ({ ...deathItems(), rows: deathItems().rows.map((row) => (row.items[0] === item ? { ...row, ...change } : row)) });
const withoutRow = (item) => ({ ...deathItems(), rows: deathItems().rows.filter((row) => row.items[0] !== item) });
// The fixture pages with the text of one of them replaced.
const pagesWith = (title, edit) => new Map([...deathPages()].map(([name, text]) => [name, name === title ? edit(text) : text]));

describe('the death table', () => {
  it('death items: the table is well formed and every name resolves in the slices', () => {
    const table = deathItems();
    const kinds = table.rows.map((row) => row.kind);

    expect(check(table)).toEqual([]);
    // The app ships the table under this name (src/shared/data/index.js).
    expect(tables.deathItems).toEqual(table);
    expect(Object.keys(table)).toEqual(['generatedAt', 'rows', 'keepValues', 'keepByBroken', 'lockedMangled', 'mangledRepair', 'alwaysLost']);

    // 59 rows of "(broken)", 6 converted, 3 bought again, 54 of Perdu's list (its 58 lines but the
    // four "(broken)" lists as well), 1 always kept.
    expect(['broken', 'converted', 'rebuy', 'perdu', 'kept'].map((kind) => kinds.filter((each) => each === kind).length)).toEqual([59, 6, 3, 54, 1]);
    expect(rowOf(table, 'Fire cape')).toMatchObject({ kind: 'broken', repair: 150000, plusPriceOf: null, aboveLevel20: 'breaks', evidence: ['U1', 'U5', 'I1'] });
    expect(rowOf(table, 'Fighter torso')).toMatchObject({ kind: 'broken', repair: 150000, aboveLevel20: 'lost' });
    expect(rowOf(table, 'Blood ancient sceptre')).toMatchObject({ repair: 200000, plusPriceOf: 'Ancient staff', aboveLevel20: 'lost' });
    // D27: the scroll of the Magic shortbow (i) is lost with it; no other converted row adds a price.
    expect(rowOf(table, 'Magic shortbow (i)')).toEqual({
      kind: 'converted',
      items: ['Magic shortbow (i)'],
      to: ['Magic shortbow'],
      plusPriceOf: 'Magic shortbow scroll',
      source: 'https://oldschool.runescape.wiki/w/Magic_shortbow_(i)',
      evidence: ['I15'],
    });
    expect(table.rows.filter((row) => row.kind === 'converted' && row.plusPriceOf !== null)).toHaveLength(1);
    // Perdu names a family once; the table lists its members (the family-name trap of V10).
    expect(table.rows.find((row) => row.items.includes('Ardougne cloak 2'))).toMatchObject({ kind: 'perdu', items: ['Ardougne cloak 1', 'Ardougne cloak 2', 'Ardougne cloak 3', 'Ardougne cloak 4'], price: 200 });
    expect(table.rows.some((row) => row.items.includes('Ardougne cloak'))).toBe(false);
    // Ava's assembler and the three imbued god capes stand on both pages; they are broken rows only.
    for (const item of ["Ava's assembler", 'Imbued Guthix cape', 'Imbued Saradomin cape', 'Imbued Zamorak cape']) {
      expect(table.rows.filter((row) => row.items.includes(item)).map((row) => row.kind), item).toEqual(['broken']);
    }

    expect(table.keepValues.map((entry) => [entry.items, entry.value])).toEqual([[['Avernic defender'], 600000], [['Barrows gloves'], 74400]]);
    // D8: the 24 pieces of the six brothers.
    expect(table.keepByBroken.flatMap((entry) => entry.items)).toHaveLength(24);
    expect(table.keepByBroken.flatMap((entry) => entry.items)).toEqual(expect.arrayContaining(["Dharok's greataxe", "Ahrim's staff", "Karil's crossbow", "Verac's flail"]));
    // D25: the one item of the list of "(l)" that is neither a lost row nor a rune pouch.
    expect(table.lockedMangled).toEqual([{ items: ['Ancient sceptre'], source: 'https://oldschool.runescape.wiki/w/Ancient_sceptre', evidence: ['I32'] }]);
    expect(table.mangledRepair).toBe(500000);
    expect(table.alwaysLost.map((entry) => [entry.note, entry.items.length])).toEqual([['lootingBag', 1], ['runePouch', 2], ['ether', 6], ['ether', 1]]);
  });

  it('death items: the broken rows equal the table of "(broken)", and the table passes against all three pages', () => {
    const page = brokenTable(deathPages().get(BROKEN));
    const broken = deathItems().rows.filter((row) => row.kind === 'broken');

    expect(check(deathItems(), { withPages: true })).toEqual([]);
    expect(page).toHaveLength(59);
    // In the order of the page; a row of a set of pieces is listed by the name the page gives the set.
    expect(broken.map((row) => [row.listedAs ?? row.items[0], row.repair, row.plusPriceOf, row.aboveLevel20])).toEqual(
      page.map((row) => [row.name, row.repair, row.plusPriceOf, row.aboveLevel20]),
    );
  });

  it('death items: a repair cost changed by hand is a problem', () => {
    expect(check(withRow('Fire cape', { repair: 160000 }), { withPages: true })).toEqual([
      'broken row "Fire cape": the repair is 160000, the page "(broken)" gives 150000',
    ]);
    expect(check(withRow('Fighter torso', { aboveLevel20: 'breaks' }), { withPages: true })).toEqual([
      'broken row "Fighter torso": aboveLevel20 is breaks, the page "(broken)" gives lost',
      '"(l)" lists "Fighter torso (l)", whose row "Fighter torso" breaks above level 20 Wilderness',
      '"(l)" lists "Fighter torso (l)(or)", whose row "Fighter torso" breaks above level 20 Wilderness',
    ]);
    expect(check(withRow('Smoke ancient sceptre', { plusPriceOf: null }), { withPages: true })).toEqual([
      'broken row "Smoke ancient sceptre": plusPriceOf is null, the page "(broken)" gives "Ancient staff"',
    ]);
    // A row the page does not list, and a row of the page the table lacks.
    const renamed = withRow('Rune defender', { items: ['Rune kiteshield'] });
    expect(check(renamed, { withPages: true })).toEqual([
      'the page "(broken)" lists "Rune defender", which no broken row holds',
      'broken row "Rune kiteshield" is not on the page "(broken)"',
    ]);
  });

  it('death items: a perdu row with the family name instead of its members is a problem', () => {
    const family = withRow('Ardougne cloak 1', { items: ['Ardougne cloak'] });

    // The page's line "Ardougne cloak" is then a row of the table, so only the index sees the family.
    expect(check(family, { withPages: true, complete: false })).toEqual([
      'row "Ardougne cloak": "Ardougne cloak" is a family; list its members ("Ardougne cloak 1", …)',
    ]);
    // With the whole data the family name resolves to no item as well.
    expect(check(family, { withPages: true })).toEqual([
      'row "Ardougne cloak": "Ardougne cloak" resolves to no item',
      'row "Ardougne cloak": "Ardougne cloak" is a family; list its members ("Ardougne cloak 1", …)',
    ]);
    // A member missing, a price typed wrong, a line of the page left out, an item Perdu does not sell.
    expect(check(withRow('Ardougne cloak 1', { items: ['Ardougne cloak 1', 'Ardougne cloak 2', 'Ardougne cloak 4'] }), { withPages: true })).toEqual([
      'perdu row "Ardougne cloak 1": "Ardougne cloak 3" of the family "Ardougne cloak" is not listed',
    ]);
    expect(check(withRow('Unholy book', { price: 1200 }), { withPages: true })).toEqual([
      'perdu row "Unholy book": the price is 1200, Perdu sells "Unholy book" for 12000',
    ]);
    expect(check(withoutRow('Ectophial'), { withPages: true })).toEqual(['Perdu lists "Ectophial", which no perdu row holds']);
    expect(check(withRow('Ectophial', { items: ['Ectophial', 'Rune gloves (wrapped)'] }), { withPages: true })).toEqual([
      'perdu row "Ectophial": "Rune gloves (wrapped)" is not on the list of Perdu',
    ]);
  });

  it("death items: the StoreLines of Ava's assembler and the imbued god capes are their broken rows, and no problem", () => {
    const lines = perduLines(deathPages().get(PERDU));
    const named = (name) => lines.find((line) => line.name === name);

    expect(lines).toHaveLength(58);
    expect(named("Ava's assembler")).toEqual({ name: "Ava's assembler", price: 7000 });
    expect(named('Imbued Zamorak cape')).toEqual({ name: 'Imbued Zamorak cape', price: 250000 });
    expect(check(deathItems(), { withPages: true })).toEqual([]);
    // Without its broken row the line is no row of the table.
    expect(check(withoutRow("Ava's assembler"), { withPages: true })).toEqual([
      'the page "(broken)" lists "Ava\'s assembler", which no broken row holds',
      'Perdu lists "Ava\'s assembler", which no perdu row holds',
    ]);
  });

  it('death items: an item in two rows is a problem', () => {
    const twice = withRow('Rune gloves', { items: ['Rune gloves', 'Fire cape'] });
    expect(check(twice)).toEqual([
      '"Fire cape" stands in two entries: row "Fire cape" and row "Rune gloves"',
      'the item 6570 (Fire cape) is named by row "Fire cape" and row "Rune gloves"',
      'the item 20445 (Fire cape (broken)) is named by row "Fire cape" and row "Rune gloves"',
      'the item 24223 (Fire cape (l)) is named by row "Fire cape" and row "Rune gloves"',
    ]);
    // In a row and in lockedMangled.
    const locked = { ...deathItems(), lockedMangled: [{ ...deathItems().lockedMangled[0], items: ['Ancient sceptre', 'Fire cape'] }] };
    expect(check(locked)[0]).toBe('"Fire cape" stands in two entries: row "Fire cape" and lockedMangled "Ancient sceptre"');
    // keepValues and keepByBroken are lists of their own: a name stands in each once.
    const keepTwice = { ...deathItems(), keepValues: [...deathItems().keepValues, { ...deathItems().keepValues[0] }] };
    expect(check(keepTwice)).toEqual(['keepValues: "Avernic defender" is listed twice']);
  });

  it('death items: an id two entries reach only through their families is a problem', () => {
    // A doctored alias map sends the Fighter torso (or) to the Masori assembler, which the real
    // map sends to Ava's assembler: the copy is then reached through the families of both rows.
    const doctored = buildWikiItemIndex({ itemRows: itemRows(), equipment: equipment(), aliases: { ...aliases(), 28067: 27374 }, mapping: mapping() });

    expect(check(deathItems(), { at: doctored })).toEqual([
      'the item 28067 (Fighter torso (or)) is reached only through the families of row "Ava\'s assembler" and row "Masori assembler"',
    ]);
  });

  it('death items: a to item or a plusPriceOf that cannot be traded is a problem', () => {
    expect(check(withRow('Black mask (i)', { to: ['Fire cape'] }))).toEqual(['row "Black mask (i)": "Fire cape" cannot be traded']);
    expect(check(withRow('Magic shortbow (i)', { plusPriceOf: 'Fighter torso' }))).toEqual(['row "Magic shortbow (i)": "Fighter torso" cannot be traded']);
    expect(check(withRow('Blood ancient sceptre', { plusPriceOf: 'Fire cape' }))).toEqual(['row "Blood ancient sceptre": "Fire cape" cannot be traded']);
  });

  it('death items: a keepByBroken item whose page has no broken version is a problem', () => {
    const table = { ...deathItems(), keepByBroken: [...deathItems().keepByBroken, { ...deathItems().keepByBroken[0], items: ['Abyssal whip'] }] };
    expect(check(table)).toEqual(['keepByBroken: "Abyssal whip" has no broken version']);
    // The pieces of a set row are held to the same: each breaks.
    const set = deathItems().rows.find((row) => row.listedAs === 'Decorative armour');
    expect(set.items).toHaveLength(8);
    expect(check(withRow(set.items[0], { items: [...set.items, 'Abyssal whip'] }))).toEqual([
      'row "Decorative armour": "Abyssal whip" has no broken version',
    ]);
  });

  it('death items: a value of the wrong shape is a problem', () => {
    expect(check(null)).toEqual(['the table is not an object']);
    expect(check({})).toEqual([
      'generatedAt is not a date (YYYY-MM-DD)',
      'rows must be a list',
      'keepValues must be a list',
      'keepByBroken must be a list',
      'lockedMangled must be a list',
      'mangledRepair must be a whole number of at least 0',
      'alwaysLost must be a list',
    ]);
    const shaped = (item, change) => check(withRow(item, change), { complete: false });
    expect(shaped('Fire cape', { kind: 'lost' })).toEqual(['row "Fire cape": the kind must be broken, converted, rebuy, perdu or kept']);
    expect(shaped('Fire cape', { repair: 1.5 })).toEqual(['row "Fire cape": the repair must be a whole number of at least 0']);
    expect(shaped('Fire cape', { aboveLevel20: 'gone' })).toEqual(['row "Fire cape": aboveLevel20 must be breaks or lost']);
    expect(shaped('Fire cape', { plusPriceOf: undefined })).toEqual(['row "Fire cape": the fields must be kind, items, repair, plusPriceOf, aboveLevel20, source, evidence (and listedAs for a set)']);
    expect(shaped('Fire cape', { sentence: 'A cape.' })).toEqual(['row "Fire cape": the fields must be kind, items, repair, plusPriceOf, aboveLevel20, source, evidence (and listedAs for a set)']);
    expect(shaped('Fire cape', { evidence: [] })).toEqual(['row "Fire cape": evidence must be a list of ids of the evidence index (U1, I15)']);
    expect(shaped('Fire cape', { evidence: ['line 54'] })).toEqual(['row "Fire cape": evidence must be a list of ids of the evidence index (U1, I15)']);
    expect(shaped('Fire cape', { source: 'https://example.com/Fire_cape' })).toEqual(['row "Fire cape": the source is not a page of oldschool.runescape.wiki']);
    expect(shaped('Black mask (i)', { to: [] })).toEqual(['row "Black mask (i)": to must be a list of names']);
    expect(shaped('Barrows gloves', { price: -1 })).toEqual(['row "Barrows gloves": the price must be a whole number of at least 0']);
    expect(check({ ...deathItems(), rows: [...deathItems().rows, null] }, { complete: false })).toEqual(['row 124: is not an object']);
    expect(check({ ...deathItems(), mangledRepair: 500000.5 }, { complete: false })).toEqual(['mangledRepair must be a whole number of at least 0']);
    expect(check({ ...deathItems(), alwaysLost: [{ ...deathItems().alwaysLost[0], note: 'bag' }] }, { complete: false })).toEqual([
      'alwaysLost "Looting bag": the note must be lootingBag, runePouch or ether',
    ]);
    expect(check({ ...deathItems(), keepValues: [{ ...deathItems().keepValues[0], value: '600000' }] }, { complete: false })).toEqual([
      'keepValues "Avernic defender": the value must be a whole number of at least 0',
    ]);
  });

  it('death items: a name the slices lack is skipped unless the check is complete', () => {
    const unknown = withRow('Rune gloves', { items: ['Rune gloves', 'Gloves nobody has'] });
    expect(check(unknown, { complete: false })).toEqual([]);
    expect(check(unknown)).toEqual(['row "Rune gloves": "Gloves nobody has" resolves to no item']);
  });

  it('death items: a page that is not given is a problem', () => {
    const two = new Map([...deathPages()].filter(([title]) => title !== LOCKED));
    expect(check(deathItems(), { pages: two })).toEqual(['the page "(l)" is not among the pages']);
    // A page whose table is not there is no page the rows can be held to (W§7.3: at least 50 rows
    // of "PvP breakable items", at least 50 lines of Perdu's list).
    expect(check(deathItems(), { pages: pagesWith(BROKEN, () => 'No table.') })).toEqual([
      'the page "(broken)" holds 0 rows of its table "PvP breakable items", expected at least 50',
    ]);
    expect(check(deathItems(), { pages: pagesWith(PERDU, (text) => text.replaceAll('{{StoreLine', '{{Line')) })).toEqual([
      'the page "Perdu" holds 0 lines of its list, expected at least 50',
    ]);
    expect(check(deathItems(), { pages: pagesWith(LOCKED, () => '') })).toEqual(['the page "(l)" lists no lockable item']);
  });
});

describe('the three death pages', () => {
  it('brokenTable: reads the Fire cape at 150,000, breaking above level 20, and the Fighter torso lost above level 20', () => {
    const rows = brokenTable(deathPages().get(BROKEN));
    const named = (name) => rows.find((row) => row.name === name);

    expect(named('Fire cape')).toEqual({ name: 'Fire cape', repair: 150000, plusPriceOf: null, aboveLevel20: 'breaks' });
    expect(named('Fighter torso')).toEqual({ name: 'Fighter torso', repair: 150000, plusPriceOf: null, aboveLevel20: 'lost' });
    expect(named('Ice ancient sceptre')).toEqual({ name: 'Ice ancient sceptre', repair: 200000, plusPriceOf: 'Ancient staff', aboveLevel20: 'lost' });
    // A cell written "99,000 " and a row whose item is a set the page links by plinkp.
    expect(named('Imbued Guthix max cape').repair).toBe(99000);
    expect(named('Decorative armour')).toEqual({ name: 'Decorative armour', repair: 5000, plusPriceOf: null, aboveLevel20: 'breaks' });
    // Only the table "PvP breakable items": the moon armour above it has no cost.
    expect(rows.some((row) => /Moon/.test(row.name))).toBe(false);
    expect(brokenTable('')).toEqual([]);
    expect(brokenTable(null)).toEqual([]);
  });

  it('perduLines: reads the Unholy book at 12,000', () => {
    const lines = perduLines(deathPages().get(PERDU));

    expect(lines.find((line) => line.name === 'Unholy book')).toEqual({ name: 'Unholy book', price: 12000 });
    // A family is one line, with the name the page gives it.
    expect(lines.find((line) => line.name === 'Ardougne cloak')).toEqual({ name: 'Ardougne cloak', price: 200 });
    expect(perduLines('{{StoreLine|sell=5|name=Odd order}}')).toEqual([{ name: 'Odd order', price: 5 }]);
    expect(perduLines(null)).toEqual([]);
  });

  it('lockableItems: names the Fighter torso (l) and the Fighter torso (l)(or) as the page writes them', () => {
    const entries = lockableItems(deathPages().get(LOCKED));

    expect(entries).toHaveLength(30);
    expect(entries).toEqual(expect.arrayContaining(['Fighter torso (l)', 'Fighter torso (l)(or)', 'Rune pouch (l)', 'Ancient sceptre (l)']));
    expect(entries[0]).toBe('Rune pouch (l)');
    expect(lockableItems('')).toEqual([]);
  });

  it('death items: every entry of the fixture page "(l)" maps', () => {
    const mapped = mapLockable(deathItems(), { index: index(), text: deathPages().get(LOCKED) });
    const to = (entry) => mapped.find((each) => each.entry === entry);

    expect(mapped).toHaveLength(30);
    expect(to('Fighter torso (l)')).toEqual({ entry: 'Fighter torso (l)', ids: [24175], to: 'lost', entries: ['row "Fighter torso"'] });
    expect(to('Infernal cape (l)')).toMatchObject({ to: 'lost', entries: ['row "Infernal cape"'] });
    // Through the family: the copies on the pages "… (or)" that the alias map sends to the item.
    expect(to('Fighter torso (l)(or)')).toEqual({ entry: 'Fighter torso (l)(or)', ids: [28069], to: 'lost', entries: ['row "Fighter torso"'] });
    expect(to('Void knight top (l)(or)')).toEqual({ entry: 'Void knight top (l)(or)', ids: [27000], to: 'lost', entries: ['row "Void knight top"'] });
    expect(to('Rune pouch (l)')).toMatchObject({ to: 'runePouch', entries: ['alwaysLost "Rune pouch"'] });
    expect(to('Ancient sceptre (l)')).toEqual({ entry: 'Ancient sceptre (l)', ids: [27626], to: 'lockedMangled', entries: ['lockedMangled "Ancient sceptre"'] });
    // 27 lost rows (the nine "(l)(or)" through the family), the two rune pouches, the Ancient sceptre.
    expect(['lost', 'runePouch', 'lockedMangled'].map((kind) => mapped.filter((each) => each.to === kind).length)).toEqual([27, 2, 1]);
    expect(mapped.filter((each) => each.entry.endsWith('(l)(or)'))).toHaveLength(9);
  });

  it('death items: an entry whose row breaks above level 20 is a problem', () => {
    const fireCape = pagesWith(LOCKED, (text) => text.replace('|{{plinkt|Rune pouch (l)|pic=Rune pouch}}', '|{{plinkt|Fire cape (l)|pic=Fire cape}}\n|500,000\n|-\n|{{plinkt|Rune pouch (l)|pic=Rune pouch}}'));

    expect(lockableItems(fireCape.get(LOCKED))).toContain('Fire cape (l)');
    expect(check(deathItems(), { pages: fireCape })).toEqual([
      '"(l)" lists "Fire cape (l)", whose row "Fire cape" breaks above level 20 Wilderness',
    ]);
  });

  it('death items: an entry that maps to nothing is a problem', () => {
    const noSceptre = { ...deathItems(), lockedMangled: [] };

    expect(check(noSceptre, { withPages: true })).toEqual([
      '"(l)" lists "Ancient sceptre (l)", which maps to no lost row, rune pouch or item of lockedMangled',
    ]);
    const noPouch = { ...deathItems(), alwaysLost: deathItems().alwaysLost.filter((entry) => entry.note !== 'runePouch') };
    expect(check(noPouch, { withPages: true })).toEqual([
      '"(l)" lists "Rune pouch (l)", which maps to no lost row, rune pouch or item of lockedMangled',
      '"(l)" lists "Divine rune pouch (l)", which maps to no lost row, rune pouch or item of lockedMangled',
    ]);
  });
});
