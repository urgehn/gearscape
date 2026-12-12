// The wiki item index: infobox_item rows joined with equipment.json, its alias map and the price
// mapping, the group table, and resolveName(), which turns a name as the wiki writes it into
// item ids. Fixture cases run on the slices under test/fixtures/setup; a rule that needs a
// shape the slices do not hold is tested on a few inline rows.
import { describe, expect, it } from 'vitest';
import { variantClass as variantClassOfOwnership } from '../../../src/shared/items/ownership.js';
import {
  buildWikiItemIndex,
  directIdsOfName,
  familyIdsOfName,
  familyOwners,
  listIdsOfName,
  normaliseItemRows,
  resolveGroups,
  resolveName,
  variantClass,
} from '../../../src/shared/items/wikiIndex.js';
import { aliases, equipment, index, itemRows, mapping, rawItemRows, tables } from '../setup/data.js';

// One row of the infobox_item bucket as the API returns it.
const rawRow = (page, ids, extra = {}) => ({
  page_name: page,
  page_name_sub: page,
  item_name: page,
  item_id: ids,
  default_version: true,
  tradeable: true,
  ...extra,
});

// One normalised ItemRow.
const itemRow = (page, ids, extra = {}) => ({
  page,
  sub: page,
  name: page,
  ids,
  anchor: null,
  isDefault: true,
  tradeable: true,
  ...extra,
});

const equipmentRow = (id, name, extra = {}) => ({ id, name, version: '', slot: 'weapon', image: `${name}.png`, ...extra });

describe('normaliseItemRows', () => {
  it('drops non-numeric ids and rows without an id', () => {
    const { rows, stats } = normaliseItemRows([
      rawRow('Old item', ['N/A']),
      rawRow('Scythe of vitur', ['hist22722', '22325']),
      rawRow('Two ids', ['10', '11']),
      { page_name: 'RuneScape:Templates', page_name_sub: 'RuneScape:Templates', default_version: true },
    ]);

    expect(rows.map((row) => [row.page, row.ids])).toEqual([
      ['Scythe of vitur', [22325]],
      ['Two ids', [10, 11]],
    ]);
    // "N/A" and "hist22722" are the two values that are not all digits. The first row is left
    // without an id and the last never had one.
    expect(stats).toEqual({ raw: 4, noId: 2, nonNumeric: 2 });
  });

  it('keeps the anchor, the default mark and the tradeable mark, and null where the wiki gave none', () => {
    const { rows } = normaliseItemRows([
      rawRow('Prayer potion', ['2434'], { page_name_sub: 'Prayer potion#(4)', item_name: 'Prayer potion(4)', version_anchor: '4 dose' }),
      { page_name: 'Sliding piece', page_name_sub: 'Sliding piece#24', item_id: ['20306'], version_anchor: '24', default_version: false },
    ]);

    expect(rows).toEqual([
      { page: 'Prayer potion', sub: 'Prayer potion#(4)', name: 'Prayer potion(4)', ids: [2434], anchor: '4 dose', isDefault: true, tradeable: true, value: null },
      { page: 'Sliding piece', sub: 'Sliding piece#24', name: null, ids: [20306], anchor: '24', isDefault: false, tradeable: null, value: null },
    ]);
  });

  it('normaliseItemRows: keeps value, and null for a row without one or with one that is no number', () => {
    const values = [65007, 0, 2.5, undefined, null, '65007', -5, Number.NaN, Number.POSITIVE_INFINITY, [100], true];
    const { rows } = normaliseItemRows(values.map((value, i) => rawRow(`Item ${i}`, [String(i + 1)], value === undefined ? {} : { value })));

    // A finite number of at least 0, as the bucket answers it; everything else is not known,
    // never 0. The bucket leaves the field out of a row that has no value.
    expect(rows.map((row) => row.value)).toEqual([65007, 0, 2.5, null, null, null, null, null, null, null, null]);
    // The field stands last; the other fields are what they were.
    expect(Object.keys(rows[0])).toEqual(['page', 'sub', 'name', 'ids', 'anchor', 'isDefault', 'tradeable', 'value']);
  });

  it('keeps an id once per row and takes item id 0 as an id', () => {
    const { rows, stats } = normaliseItemRows([rawRow('Dwarf remains', ['0']), rawRow('Twice', ['7', '7'])]);

    expect(rows.map((row) => row.ids)).toEqual([[0], [7]]);
    expect(stats).toEqual({ raw: 2, noId: 0, nonNumeric: 0 });
  });

  it('reads the fixture slice without losing a row that has an id', () => {
    const { rows, stats } = normaliseItemRows(rawItemRows());
    const withId = rawItemRows().filter((row) => (row.item_id ?? []).some((value) => /^\d+$/.test(value)));

    expect(stats.raw).toBe(rawItemRows().length);
    expect(rows).toHaveLength(withId.length);
    expect(stats.noId).toBe(stats.raw - rows.length);
    expect(itemRows()).toEqual(rows);
  });

  it('answers a value that is not a list of rows with no rows', () => {
    expect(normaliseItemRows(null)).toEqual({ rows: [], stats: { raw: 0, noId: 0, nonNumeric: 0 } });
    expect(normaliseItemRows([null, 'row', { item_id: ['5'] }])).toEqual({ rows: [], stats: { raw: 3, noId: 0, nonNumeric: 0 } });
  });
});

describe('index', () => {
  it('the anchors resolve', () => {
    expect(index().partial).toBe(false);
    expect(index().nameOf(4151)).toBe('Abyssal whip');
    expect(index().idsOfName('shark')).toContain(385);
    expect(index().idsOfName('Prayer potion(4)')).toContain(2434);
  });

  it('a page holds every dose', () => {
    expect(index().idsOfPage('prayer potion')).toEqual(expect.arrayContaining([2434, 139, 141, 143]));
    expect(index().dose(139)).toBe(3);
    expect(index().dose(2434)).toBe(4);
    expect(index().dose(4151)).toBeNull();
    expect(index().dose(999999)).toBeNull();
  });

  it('a name shared by several pages gives every id', () => {
    const coins = index().idsOfName('coins');

    expect(coins).toContain(995);
    expect(coins.length).toBeGreaterThan(1);
    // The page that carries the name itself comes first, so it is the one a name is shown by.
    expect(coins[0]).toBe(995);
    expect(index().idsOfPage('Coins')).toEqual([995]);
  });

  it('family adds aliased ids, through a chain', () => {
    const small = buildWikiItemIndex({
      itemRows: [itemRow('Dragon pickaxe', [10]), itemRow('Other', [40])],
      equipment: [],
      aliases: { 30: 20, 20: 10 },
      mapping: null,
    });

    expect(small.family(10)).toEqual([10, 20, 30]);
    expect(small.family(40)).toEqual([40]);
    // An id the index does not know is its own family.
    expect(small.family(777)).toEqual([777]);
  });

  it('family is the whole page, every version of it', () => {
    expect(index().family(12924)).toEqual(expect.arrayContaining([12924, 12926]));
    expect(index().family(2434)).toEqual(expect.arrayContaining([2434, 139, 141, 143]));
    expect(index().family(2434)).not.toContain(385);
  });

  it('collisions keep the default version', () => {
    const contested = buildWikiItemIndex({
      itemRows: [
        itemRow('Echo orb', [5], { sub: 'Echo orb#Old league', anchor: 'Old league', isDefault: false }),
        itemRow('Echo orb', [5], { sub: 'Echo orb#New league', anchor: 'New league', isDefault: true }),
        itemRow('Clue scroll - b', [6, 7], { isDefault: false }),
        itemRow('Clue scroll - a', [6], { isDefault: false }),
      ],
      equipment: null,
      aliases: null,
      mapping: null,
    });

    expect(contested.row(5).anchor).toBe('New league');
    // Neither row of 6 is the default version: the first by sub keeps it.
    expect(contested.row(6).page).toBe('Clue scroll - a');
    expect(contested.row(7).page).toBe('Clue scroll - b');
    // Two ids are claimed twice; each counts once.
    expect(contested.collisions).toBe(2);
    // The lookups by name and page stay one-to-many.
    expect(contested.idsOfPage('clue scroll - b')).toEqual([6, 7]);
  });

  it('gives the same answers whatever order the rows arrive in', () => {
    const reversed = buildWikiItemIndex({
      itemRows: [...itemRows()].reverse(),
      equipment: [...equipment()].reverse(),
      aliases: aliases(),
      mapping: mapping(),
    });

    for (const page of ['Prayer potion', 'Black mask (i)', 'Elite void top', 'Ring of suffering (i)']) {
      expect(reversed.idsOfPage(page), page).toEqual(index().idsOfPage(page));
      expect(reversed.displayId(page), page).toBe(index().displayId(page));
    }
    expect(reversed.idsOfName('Coins')).toEqual(index().idsOfName('Coins'));
    expect(reversed.equipmentIdsOfName("Dharok's platebody")).toEqual(index().equipmentIdsOfName("Dharok's platebody"));
    expect(reversed.collisions).toBe(index().collisions);
  });

  it('displayId is the first id of the default version', () => {
    expect(index().displayId('Prayer potion')).toBe(2434);
    expect(index().displayId('toxic blowpipe')).toBe(12926);
    expect(index().displayId('Graceful hood')).toBe(11850);
    // Three rows of this page are default versions (one per imbue source, all with the sub
    // "Black mask (i)#Uncharged": ids 11784, 25276, 26781). The lowest id is the display id.
    expect(index().displayId('Black mask (i)')).toBe(11784);
    expect(index().displayId('No such page')).toBeNull();
  });

  it("wiki index: valueOf gives the row's value; null for an id it does not know, for a row without a value and for a stand-in index", () => {
    const small = buildWikiItemIndex({
      itemRows: [
        itemRow('Fire cape', [6570], { value: 65007 }),
        itemRow('Toolkit', [1], { value: 0 }),
        itemRow('No value', [40], { value: null }),
        itemRow('Never asked', [41]),
        // Two rows claim 50: the default version keeps it, with its value.
        itemRow('Shared', [50], { isDefault: false, sub: 'Shared#b', value: 7 }),
        itemRow('Shared', [50, 51], { sub: 'Shared#a', value: 9 }),
      ],
      equipment: [],
      aliases: { 6571: 6570 },
      mapping: null,
    });

    expect(small.valueOf(6570)).toBe(65007);
    expect(small.valueOf(1)).toBe(0);
    expect(small.valueOf(40)).toBeNull();
    expect(small.valueOf(41)).toBeNull();
    expect(small.valueOf(50)).toBe(9);
    expect(small.valueOf(51)).toBe(9);
    // An id the index does not know, the alias map's included: the value of the base is not its own.
    expect(small.valueOf(6571)).toBeNull();
    expect(small.valueOf(999999)).toBeNull();

    // A stand-in index has no item rows, so it knows no value.
    const partial = buildWikiItemIndex({ itemRows: null, equipment: [equipmentRow(6570, 'Fire cape', { slot: 'cape' })], aliases: null, mapping: { 4151: { name: 'Abyssal whip' } } });
    expect(partial.partial).toBe(true);
    expect(partial.valueOf(6570)).toBeNull();
    expect(partial.valueOf(4151)).toBeNull();

    // The fixture slice carries the wiki's values (plan section 2.1).
    expect(index().valueOf(6570)).toBe(65007);
    expect(index().valueOf(7462)).toBe(100000);
  });

  it('row gives the item-index facts of an id', () => {
    expect(index().row(2434)).toEqual({
      id: 2434,
      page: 'Prayer potion',
      name: 'Prayer potion(4)',
      anchor: '4 dose',
      isDefault: true,
      tradeable: true,
      dose: 4,
    });
    expect(index().row(999999)).toBeNull();
    expect(index().isTradeable(4151)).toBe(true);
    expect(index().isTradeable(13072)).toBe(false);
    expect(index().isTradeable(999999)).toBeNull();
  });

  it('built without item rows it is partial and resolves equipment names', () => {
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });

    expect(partial.partial).toBe(true);
    expect(partial.collisions).toBe(0);
    expect(partial.idsOfName('abyssal whip')).toContain(4151);
    // Every version of an equipment name.
    expect(partial.idsOfName('Toxic blowpipe')).toEqual(expect.arrayContaining([12924, 12926]));
    expect(partial.family(12924)).toEqual(expect.arrayContaining([12924, 12926]));
    // A usable version is the one a name is shown by, not the lowest id.
    expect(partial.displayId('Toxic blowpipe')).toBe(12926);
    expect(partial.displayId("Dharok's platebody")).toBe(4720);
    // Names of the price mapping resolve too, for items that are no equipment as well.
    expect(partial.idsOfName('Dragon dagger(p++)')).toEqual([5698]);
    expect(partial.idsOfName('Shark')).toEqual([385]);
    expect(partial.nameOf(385)).toBe('Shark');
    expect(partial.equipmentFor(4151).slot).toBe('weapon');
  });

  it('a partial index does not know item pages, so it is unfit for inventories', () => {
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });

    // The mapping only has the dosed names; the page "Prayer potion" is nothing it can know.
    expect(partial.idsOfName('Prayer potion(4)')).toEqual([2434]);
    expect(partial.idsOfName('Prayer potion')).toEqual([]);
    expect(partial.idsOfPage('Prayer potion')).toEqual([]);
    expect(partial.dose(2434)).toBeNull();
    expect(resolveName(partial, null, 'Prayer potion', null).kind).toBe('text');
    expect(index().idsOfPage('Prayer potion').length).toBeGreaterThan(0);
  });

  it('builds an empty index when no dataset is there', () => {
    const empty = buildWikiItemIndex({ itemRows: null, equipment: null, aliases: null, mapping: null });

    expect(empty.partial).toBe(true);
    expect(empty.idsOfName('Abyssal whip')).toEqual([]);
    expect(empty.row(4151)).toBeNull();
    expect(empty.equipmentFor(4151)).toBeNull();
    expect(empty.nameOf(4151)).toBe('Item 4151');
    expect(empty.imageOf(4151)).toBeNull();
    expect(empty.versionClass(4151)).toBe('usable');
    expect(empty.family(4151)).toEqual([4151]);
  });

  it('equipmentRow does not follow aliases, equipmentFor does', () => {
    // 4896 is Dharok's platebody "0", which the alias map sends to the undamaged 4720.
    expect(aliases()[4896]).toBe(4720);
    expect(index().equipmentRow(4896).version).toBe('0');
    expect(index().equipmentFor(4896).version).toBe('0');

    const small = buildWikiItemIndex({
      itemRows: [itemRow('Dragon pickaxe', [10, 20, 30])],
      equipment: [equipmentRow(10, 'Dragon pickaxe')],
      aliases: { 30: 20, 20: 10 },
      mapping: null,
    });
    expect(small.equipmentRow(30)).toBeNull();
    expect(small.equipmentFor(30).id).toBe(10);
    expect(small.equipmentFor(20).id).toBe(10);
    expect(small.hasRowOrAlias(10)).toBe(true);
    expect(small.hasRowOrAlias(30)).toBe(true);
    expect(small.hasRowOrAlias(40)).toBe(false);
  });

  it('does not hang on aliases that point at each other', () => {
    const looped = buildWikiItemIndex({
      itemRows: [itemRow('Loop', [1, 2])],
      equipment: [],
      aliases: { 1: 2, 2: 1 },
      mapping: null,
    });

    expect(looped.aliasesOf(1)).toEqual([2]);
    expect(looped.family(1)).toEqual([1, 2]);
    expect(looped.equipmentFor(1)).toBeNull();
  });

  it('an id without a row or an alias takes slot and stats from its page', () => {
    // 33480 is "Elite void top (l) (broken)": on the page of the Elite void top, in no equipment row.
    expect(index().equipmentRow(33480)).toBeNull();
    expect(index().hasRowOrAlias(33480)).toBe(false);
    expect(index().pageBaseId(33480)).toBe(13072);
    expect(index().equipmentFor(33480).slot).toBe('body');
    expect(index().equipmentFor(33480).id).toBe(13072);
    // An id with a row of its own has no page base, whatever else its page holds: the empty
    // blowpipe 12924 next to the charged one, the broken platebody 4896 with row and alias.
    expect(index().pageBaseId(4151)).toBeNull();
    expect(index().pageBaseId(12924)).toBeNull();
    expect(index().pageBaseId(4896)).toBeNull();
    expect(index().pageBaseId(999999)).toBeNull();
    // Not equipment at all: nothing on the page has a row.
    expect(index().pageBaseId(385)).toBeNull();
    expect(index().equipmentFor(385)).toBeNull();
  });

  it("the page base is found when the page's default id is the one without a row", () => {
    // The bank holds Graceful hood as 11850; equipment.json only has the worn id 11851.
    expect(index().displayId('Graceful hood')).toBe(11850);
    expect(index().pageBaseId(11850)).toBe(11851);
    expect(index().equipmentFor(11850).slot).toBe('head');
    expect(index().versionClass(11850)).toBe('usable');
  });

  it('the page base is a usable version before any other, the default version first', () => {
    const page = buildWikiItemIndex({
      itemRows: [
        itemRow('Cape', [1], { sub: 'Cape#Broken', anchor: 'Broken', isDefault: true }),
        itemRow('Cape', [2], { sub: 'Cape#Normal', anchor: 'Normal', isDefault: false }),
        itemRow('Cape', [3], { sub: 'Cape#Locked', anchor: 'Locked', isDefault: false }),
        itemRow('Cape', [4], { sub: 'Cape#Locked and broken', anchor: 'Locked and broken', isDefault: false }),
        itemRow('Cape', [5], { sub: 'Cape#Other', anchor: 'Other', isDefault: false }),
        itemRow('Cape', [6], { sub: 'Cape#Inventory', anchor: 'Inventory', isDefault: false }),
        itemRow('Cape', [7], { sub: 'Cape#Aliased', anchor: 'Aliased', isDefault: false }),
      ],
      equipment: [
        equipmentRow(1, 'Cape', { version: 'Broken', slot: 'cape' }),
        equipmentRow(2, 'Cape', { version: 'Normal', slot: 'cape' }),
        equipmentRow(3, 'Cape', { version: 'Locked', slot: 'cape' }),
      ],
      // 7 has an alias, but it points at an id without a row: nothing to be worn as.
      aliases: { 7: 99 },
      mapping: null,
    });

    // 1 is the default version but broken; of the usable 2 and 3, "Cape#Locked" sorts first.
    // 6 and 7 sort before both and are usable, but lead to no equipment row.
    expect(page.pageBaseId(4)).toBe(3);
    expect(page.pageBaseId(5)).toBe(3);
    expect(page.pageBaseId(6)).toBe(3);
    expect(page.equipmentFor(6).id).toBe(3);
    expect(page.pageBaseId(7)).toBeNull();
    expect(page.equipmentFor(7)).toBeNull();

    const brokenOnly = buildWikiItemIndex({
      itemRows: [itemRow('Cape', [1], { anchor: 'Broken' }), itemRow('Cape', [4], { sub: 'Cape#x', anchor: 'Locked and broken', isDefault: false })],
      equipment: [equipmentRow(1, 'Cape', { version: 'Broken', slot: 'cape' })],
      aliases: {},
      mapping: null,
    });
    expect(brokenOnly.pageBaseId(4)).toBe(1);
  });

  it('versionClass reads the own row, else the anchor', () => {
    const inline = buildWikiItemIndex({
      itemRows: [
        itemRow('Hood', [1], { anchor: 'Inventory' }),
        itemRow('Bow', [2], { anchor: 'Inactive' }),
        itemRow('Barrows', [3], { anchor: 'Unbroken' }),
        itemRow('Barrows', [4], { anchor: 'Undamaged' }),
        itemRow('Torva', [5], { anchor: 'Damaged' }),
        itemRow('Quiver', [6], { anchor: 'Locked + Uncharged' }),
        itemRow('Void', [7], { anchor: 'Locked and mangled' }),
        itemRow('Plain', [8]),
        // With a row of its own the anchor is not read.
        itemRow('Whip', [9], { anchor: 'Broken' }),
        // The alias map sends 10 to the charged 9, and 11 (a row of its own, version "0") too.
        itemRow('Whip', [10], { sub: 'Whip#Recoloured and broken', anchor: 'Recoloured and broken', isDefault: false }),
        itemRow('Whip', [11], { sub: 'Whip#0', anchor: '0', isDefault: false }),
      ],
      equipment: [equipmentRow(9, 'Whip', { version: 'Charged' }), equipmentRow(11, 'Whip', { version: '0' })],
      aliases: { 10: 9, 11: 9 },
      mapping: null,
    });

    // The state is that of the id itself, never of the id its alias points at.
    expect(inline.versionClass(10)).toBe('broken');
    expect(inline.versionClass(11)).toBe('broken');
    expect(inline.equipmentFor(10).id).toBe(9);
    expect(index().versionClass(4896)).toBe('broken'); // row version "0"
    expect(index().versionClass(33480)).toBe('broken'); // anchor "Locked and broken"
    expect(inline.versionClass(1)).toBe('usable');
    expect(inline.versionClass(2)).toBe('uncharged');
    expect(inline.versionClass(3)).toBe('usable');
    expect(inline.versionClass(4)).toBe('usable');
    expect(inline.versionClass(5)).toBe('broken');
    expect(inline.versionClass(6)).toBe('uncharged');
    expect(inline.versionClass(7)).toBe('broken');
    expect(inline.versionClass(8)).toBe('usable');
    expect(inline.versionClass(9)).toBe('usable');
    expect(inline.versionClass(999999)).toBe('usable');
  });

  it('equipmentIdsOfName gives every version of an equipment name', () => {
    expect(index().equipmentIdsOfName("Dharok's platebody")).toEqual([4720, 4892, 4893, 4894, 4895, 4896]);
    // A wiki name, not an equipment name: equipment.json calls 20657 "Ring of suffering (i)".
    expect(index().equipmentIdsOfName('Ring of suffering (ri)')).toEqual([]);
    expect(index().equipmentIdsOfName('Ring of suffering (i)')).toContain(20657);
    // The curated tables write equipment names exactly.
    expect(index().equipmentIdsOfName("dharok's platebody")).toEqual([]);
  });

  it('aliasesOf follows chains', () => {
    const small = buildWikiItemIndex({ itemRows: [], equipment: [], aliases: { 30: 20, 20: 10, 50: 40 }, mapping: null });

    expect(small.aliasesOf(10)).toEqual([20, 30]);
    expect(small.aliasesOf(20)).toEqual([30]);
    expect(small.aliasesOf(30)).toEqual([]);
    // The recolours of the fixture slice that the alias map sends to the plain Slayer helmet (i).
    expect(index().aliasesOf(11865)).toContain(26674);
  });

  it('nameOf prefers the wiki item name, then the equipment name, then the mapping name', () => {
    const named = buildWikiItemIndex({
      itemRows: [itemRow('Ring of suffering (i)', [1], { name: 'Ring of suffering (ri)' }), itemRow('Sliding piece', [4], { name: null })],
      equipment: [equipmentRow(1, 'Ring of suffering (i)'), equipmentRow(2, 'Only equipment')],
      aliases: {},
      mapping: { 1: { id: 1, name: 'Mapped ring', icon: 'Mapped.png' }, 3: { id: 3, name: 'Only mapped', icon: 'Mapped only.png' } },
    });

    expect(named.nameOf(1)).toBe('Ring of suffering (ri)');
    expect(named.nameOf(2)).toBe('Only equipment');
    expect(named.nameOf(3)).toBe('Only mapped');
    expect(named.nameOf(4)).toBe('Item 4');
    expect(named.imageOf(1)).toBe('Ring of suffering (i).png');
    expect(named.imageOf(3)).toBe('Mapped only.png');
    expect(named.imageOf(4)).toBeNull();
  });

  it('imageOf falls back to the picture of the row an id is worn as', () => {
    // 11850 has no row and is not in the price mapping; its page base 11851 has the picture.
    expect(index().imageOf(4151)).toBe('Abyssal whip.png');
    expect(index().imageOf(385)).toBe('Shark.png');
    expect(index().imageOf(11850)).toBe('Graceful hood.png');
  });

  it('does not change the rows it is given', () => {
    // The fixture values are frozen; building on them would throw if the index wrote to them.
    expect(Object.isFrozen(equipment())).toBe(true);
    expect(Object.isFrozen(itemRows())).toBe(true);
    const ids = index().idsOfPage('Prayer potion');
    ids.push(1);
    expect(index().idsOfPage('Prayer potion')).not.toContain(1);
  });
});

describe('familyIdsOfName', () => {
  // The alias map of the slices sends the ornamented, locked and recoloured copies on pages of
  // their own to the base item (Wilderness plan D25): 28067 Fighter torso (or) and 28069 Fighter
  // torso (l)(or) to 10551, 19722 Dragon defender (t) and 27008 Dragon defender (l)(t) to 12954, and
  // the recoloured Slayer helmet (i) ids, 19641 and 25179 Black slayer helmet (i) among them, to 11865.
  it('familyIdsOfName: the Fighter torso stands for 28067 and 28069 too, the Dragon defender for 19722, the Slayer helmet (i) for its recoloured ids; a name that is nothing gives []', () => {
    const torso = familyIdsOfName(index(), 'Fighter torso');
    // The five versions of the page "Fighter torso" and the two copies of the page "Fighter torso (or)".
    expect(torso).toEqual([...index().idsOfPage('Fighter torso'), 28067, 28069].sort((a, b) => a - b));
    expect(torso).toEqual(expect.arrayContaining([10551, 24175, 28067, 28069]));
    expect(familyIdsOfName(index(), 'Dragon defender')).toEqual(expect.arrayContaining([12954, 19722, 27008]));

    const recoloured = Object.entries(aliases()).filter(([, base]) => base === 11865).map(([id]) => Number(id));
    expect(recoloured).toEqual(expect.arrayContaining([19641, 25179]));
    expect(familyIdsOfName(index(), 'Slayer helmet (i)')).toEqual(expect.arrayContaining([11865, ...recoloured]));
    // The plain Slayer helmet's family holds none of them: 11865 is a page of its own.
    expect(familyIdsOfName(index(), 'Slayer helmet')).not.toContain(19641);

    // Each id once, ascending.
    for (const name of ['Fighter torso', 'Dragon defender', 'Slayer helmet (i)']) {
      const ids = familyIdsOfName(index(), name);
      expect(ids, name).toEqual([...new Set(ids)].sort((a, b) => a - b));
    }
    expect(familyIdsOfName(index(), 'No such item')).toEqual([]);
    expect(familyIdsOfName(index(), '')).toEqual([]);
    expect(familyIdsOfName(index(), null)).toEqual([]);
  });

  it('familyIdsOfName: a page name and an equipment name both count, with their families', () => {
    const small = buildWikiItemIndex({
      itemRows: [itemRow('Alpha', [1, 2]), itemRow('Alpha (or)', [3])],
      equipment: [equipmentRow(1, 'Alpha'), equipmentRow(9, 'Only equipment')],
      aliases: { 3: 1 },
      mapping: null,
    });

    expect(directIdsOfName(small, 'Alpha')).toEqual([1, 2]);
    expect(familyIdsOfName(small, 'Alpha')).toEqual([1, 2, 3]);
    // An equipment id without an item row is its own family.
    expect(familyIdsOfName(small, 'Only equipment')).toEqual([9]);
    // The copy's own page stands for itself; the alias goes one way.
    expect(familyIdsOfName(small, 'Alpha (or)')).toEqual([3]);
  });

  it('familyOwners: an id named directly belongs to its entry, one reached only through families to the one entry that reaches it', () => {
    // 2 on the page Beta is sent to 1 on the page Alpha, and 3 on the page Gamma to 2: the
    // family of Alpha reaches 2 and 3, that of Beta reaches 3.
    const small = buildWikiItemIndex({
      itemRows: [itemRow('Alpha', [1]), itemRow('Beta', [2]), itemRow('Gamma', [3]), itemRow('Delta', [4]), itemRow('Delta (or)', [5])],
      equipment: [],
      aliases: { 2: 1, 3: 2, 5: 4 },
      mapping: null,
    });

    const { owner, clashes } = familyOwners(small, [
      { key: 'a', names: ['Alpha'] },
      { key: 'b', names: ['Beta'] },
      { key: 'd', names: ['Delta', 'Delta'] },
    ]);
    expect(owner.get(1)).toBe('a');
    // Named directly by b, reached by a's family too: b's.
    expect(owner.get(2)).toBe('b');
    expect(owner.get(4)).toBe('d');
    // Reached through d's family alone.
    expect(owner.get(5)).toBe('d');
    // Reached through the families of a and b, and named by neither.
    expect(clashes).toEqual([{ id: 3, keys: ['a', 'b'], through: 'family' }]);

    // Two entries that name the same page.
    expect(familyOwners(small, [{ key: 'x', names: ['Delta'] }, { key: 'y', names: ['Delta'] }]).clashes).toEqual([
      { id: 4, keys: ['x', 'y'], through: 'name' },
      { id: 5, keys: ['x', 'y'], through: 'family' },
    ]);
    expect(familyOwners(small, []).owner.size).toBe(0);
  });
});

describe('item equivalents', () => {
  const equivalents = (...rows) => ({ generatedAt: '2026-10-13', rows });
  const withTable = () => resolveGroups(null, equipment(), tables().itemEquivalents);
  const read = (name, slot, groups = withTable()) => resolveName(index(), groups, name, slot);
  const idsNamed = (name) => equipment().filter((row) => row.name === name).map((row) => row.id).sort((a, b) => a - b);
  const BOW = 25865;
  const BOW_INACTIVE = 25862;
  const BOW_C = 25867;
  const BOW_C_IORWERTH = 25886;

  it('the corrupted Bow of Faerdhinen counts as the Bow of Faerdhinen, and the name stays the item it was', () => {
    const plain = resolveName(index(), resolveGroups(null, equipment()), 'Bow of Faerdhinen', 'weapon');
    const bow = read('Bow of Faerdhinen', 'weapon');

    // Without the table the name reaches its own page and nothing else.
    expect([...plain.itemIds].sort((a, b) => a - b)).toEqual([BOW_INACTIVE, BOW]);
    expect(plain.alsoIds).toEqual([]);
    // With it: the corrupted bow, and the recolour the alias file sends to that.
    expect(bow.itemIds).toEqual(expect.arrayContaining([BOW, BOW_INACTIVE, BOW_C, BOW_C_IORWERTH]));
    expect(bow.alsoIds).toEqual(expect.arrayContaining([BOW_C, BOW_C_IORWERTH]));
    expect(bow.alsoIds).not.toContain(BOW);
    // It is still an item, shown and priced as before: kind, exact ids and display id are its own.
    expect(bow).toMatchObject({ wikiName: 'Bow of Faerdhinen', kind: 'item', exactIds: plain.exactIds, displayId: plain.displayId, slotOk: true });
    expect(bow.itemIds.slice(0, plain.itemIds.length)).toEqual(plain.itemIds);
  });

  it('an equivalent goes one way: the lesser name is not reached from the better one', () => {
    // "Salve amulet (e)" is satisfied by the imbued (ei); "Salve amulet(ei)" by nothing but itself.
    expect(read('Salve amulet (e)', 'neck').itemIds).toEqual(expect.arrayContaining([10588, 12018, 25278, 26782]));
    expect(read('Salve amulet(ei)', 'neck').itemIds).not.toContain(10588);
    expect(read('Salve amulet(ei)', 'neck').alsoIds).toEqual([]);
    // The plain amulet by all three better ones.
    expect(read('Salve amulet', 'neck').itemIds).toEqual(expect.arrayContaining([4081, 10588, 12017, 12018]));
    expect(read('Magic shortbow', 'weapon').itemIds).toEqual([861, 12788]);
    expect(read('Magic shortbow (i)', 'weapon').itemIds).toEqual([12788]);
    // Where the table names both directions, each reaches the other.
    expect(read("Iban's staff", 'weapon').itemIds).toEqual(expect.arrayContaining(idsNamed("Iban's staff (u)")));
    expect(read("Iban's staff (u)", 'weapon').itemIds).toEqual(expect.arrayContaining(idsNamed("Iban's staff")));
  });

  it('takes every version and every recolour of an equivalent', () => {
    // The ornamented trident has a row of its own (33323) and one the alias file sends to the
    // plain trident (33322); the enhanced one has its ornamented copies as aliases.
    const trident = read('Trident of the Seas', 'weapon');
    expect(trident.itemIds).toEqual(expect.arrayContaining([11905, 11907, 11908, 22288, 22290, 33323, 33326, 33328]));
    expect(new Set(trident.itemIds).size).toBe(trident.itemIds.length);
    // An id of the name's own family is no equivalent of it.
    expect(trident.alsoIds).not.toContain(11905);
    expect(trident.alsoIds).not.toContain(33322);
  });

  it('answers nothing for a name the table does not have, and for a table that is none', () => {
    expect(read('Abyssal whip', 'weapon').alsoIds).toEqual([]);
    expect(read('Barrows gloves', 'hands').itemIds).not.toContain(27112);
    expect(resolveGroups(null, equipment(), null).also('Bow of Faerdhinen')).toEqual([]);
    expect(resolveGroups(null, equipment()).also('Bow of Faerdhinen')).toEqual([]);
    expect(withTable().also('bow_of_faerdhinen')).toEqual(idsNamed('Bow of Faerdhinen (c)'));
    // A group and a name that is no item have no equivalents.
    expect(read('Gnome hat', 'head')).toMatchObject({ kind: 'text', itemIds: [], alsoIds: [] });
    const groups = resolveGroups(tables().wikiGroups, equipment(), tables().itemEquivalents);
    expect(read('God blessing', 'ammo', groups)).toMatchObject({ kind: 'group', alsoIds: [] });
  });

  it('finds an item that is not worn by the pages of its equivalents, and draws it as the item it was', () => {
    const crystal = read('eternal teleport crystal', null);

    // The eternal crystal, then the five with charges; the item of the same name of The Gauntlet (23904) is none.
    expect(crystal).toMatchObject({ kind: 'item', exactIds: [23946], displayId: 23946 });
    expect(crystal.itemIds[0]).toBe(23946);
    expect([...crystal.alsoIds].sort((a, b) => a - b)).toEqual([6099, 6100, 6101, 6102, 13102]);
    expect(read('Teleport crystal', null).itemIds).toEqual(expect.arrayContaining([6099, 13102, 23946]));
    expect(withTable().alsoPages('Eternal teleport crystal')).toEqual(['Teleport crystal']);
    expect(withTable().alsoPages('Abyssal whip')).toEqual([]);
    expect(withTable().problems).toEqual([]);
  });

  it('a max cape counts as the cape it is made from', () => {
    const groups = resolveGroups(tables().wikiGroups, equipment(), tables().itemEquivalents);
    const INFERNAL_CAPE = 21295;
    const INFERNAL_MAX_CAPE = 21285;
    const infernal = read('Infernal cape', 'cape', groups);
    // Its locked and its broken version as well; the name stays the cape.
    expect(infernal.alsoIds).toEqual(expect.arrayContaining(idsNamed('Infernal max cape')));
    expect(infernal).toMatchObject({ wikiName: 'Infernal cape', kind: 'item', slotOk: true });
    // Not the other way round: a list that names the max cape means that one.
    expect(read('Infernal max cape', 'cape', groups).itemIds).not.toContain(INFERNAL_CAPE);
    expect(read('Fire cape', 'cape', groups).itemIds).not.toContain(INFERNAL_MAX_CAPE);
    for (const [name, max] of [["Ava's accumulator", 'Accumulator max cape'], ["Ava's assembler", 'Masori assembler max cape'], ['Mythical cape', 'Mythical max cape'], ["Dizana's quiver", "Dizana's max cape"]]) {
      expect(read(name, 'cape', groups).itemIds, name).toEqual(expect.arrayContaining(idsNamed(max)));
    }
    // The god capes are groups, and their max capes are members.
    expect(read('God capes#Imbuing', 'cape', groups)).toMatchObject({ wikiName: 'Imbued god cape', kind: 'group' });
    expect(read('God capes#Imbuing', 'cape', groups).itemIds).toEqual(expect.arrayContaining(idsNamed('Imbued Zamorak max cape')));
    expect(read('God cape', 'cape', groups).itemIds).toEqual(expect.arrayContaining(idsNamed('Guthix max cape')));
  });

  it('listIdsOfName: a list knows an item by one set of ids, under whichever of its names', () => {
    const groups = resolveGroups(tables().wikiGroups, equipment(), tables().itemEquivalents);
    const read = (name, slot = 'cape') => listIdsOfName(index(), groups, name, slot);
    const set = ({ ids }) => [...ids].sort((a, b) => a - b);
    // The names of one item: the cape, its max cape, and for the quiver its blessing.
    for (const names of [
      ['Infernal cape', 'Infernal max cape'], ["Ava's assembler", 'Assembler max cape', 'Masori assembler'], ["Dizana's quiver", "Blessed Dizana's quiver", "Dizana's max cape"],
      ['God capes#Imbuing', 'Imbued god cape', 'Imbued Saradomin cape', 'Imbued Guthix max cape'],
    ]) {
      for (const name of names.slice(1)) expect(set(read(name)), name).toEqual(set(read(names[0])));
      expect(read(names[0]).also, names[0]).toEqual([]);
    }
    expect(set(read('Fire cape'))).not.toEqual(set(read('Infernal cape')));
    // A copy the alias map sends to one of them is that item too.
    expect(read('God capes#Imbuing').ids).toEqual(expect.arrayContaining([29613, 29615, 29617]));
    // The name the sentence of an order says, without the anchor of the link.
    expect(read('God capes#Imbuing').name).toBe('Imbued god cape');
    expect(read('God capes').name).toBe('God cape');
    expect(read('Infernal cape').name).toBe('Infernal cape');
    // What only counts as the item stays beside it, and a group of different items is none.
    const bow = read('Bow of Faerdhinen', 'weapon');
    expect(bow.ids).toContain(BOW);
    expect(bow.ids).not.toContain(BOW_C);
    expect(bow.also).toEqual(expect.arrayContaining([BOW_C, BOW_C_IORWERTH]));
    expect(read('God book', 'shield')).toBeNull();
    expect(read('Ardougne cloak')).toBeNull();
    expect(read('Gnome hat', 'head')).toBeNull();
  });

  it('reports an equivalent that has no equipment row', () => {
    const broken = resolveGroups(null, equipment(), equivalents({ name: 'Abyssal whip', also: ['Abyssal wip', 'Dragon scimitar'] }));

    expect(broken.problems).toEqual(['equivalents of "Abyssal whip": "Abyssal wip" has no equipment row']);
    expect(broken.also('Abyssal whip')).toEqual([4587]);
  });
});

describe('resolveGroups', () => {
  const table = (...groups) => ({ generatedAt: '2026-10-13', groups });
  const idsNamed = (name) => equipment().filter((row) => row.name === name).map((row) => row.id).sort((a, b) => a - b);

  it('members take every version of a name', () => {
    const groups = resolveGroups(table({ names: ['Imbued god cape'], members: ['Imbued Saradomin cape', 'Imbued Zamorak cape'] }), equipment());
    const group = groups.lookup('Imbued god cape');

    // Broken 24236, Locked 24248, Normal 21791: every version, not only the one worth wearing.
    expect(idsNamed('Imbued Saradomin cape')).toEqual([21791, 24236, 24248]);
    expect(group.ids('cape')).toEqual([...idsNamed('Imbued Saradomin cape'), ...idsNamed('Imbued Zamorak cape')]);
    expect(group.slotDependent).toBe(false);
    expect(group.name).toBe('Imbued god cape');
    expect(groups.problems).toEqual([]);
  });

  it('a rule takes rows by ending and version', () => {
    const groups = resolveGroups(
      table(
        { names: ['Cape of Accomplishment (t)'], rule: { nameEndsWith: ' cape', versions: ['Trimmed'] } },
        { names: ['Cape of Accomplishment', 'Cape of accomplishment'], rule: { nameEndsWith: ' cape', versions: ['Trimmed', 'Untrimmed'] } },
      ),
      equipment(),
    );

    // The slice holds twelve skill capes, the Agility cape under two pairs of ids, and the Achievement
    // diary cape: Ranging (9757 trimmed), Runecraft (9766) and Hitpoints (9769) as before, and those the
    // skilling table and the skilling gear pages name: Agility (9772, 13341), Herblore (9775), Thieving
    // (9778), Construction (9790), Mining (9793), Smithing (9796), Cooking (9802), Firemaking (9805),
    // Woodcutting (9808), Farming (9811) and the diary cape (13069).
    expect(groups.lookup('cape of accomplishment (t)').ids('cape')).toEqual([9757, 9766, 9769, 9772, 9775, 9778, 9790, 9793, 9796, 9802, 9805, 9808, 9811, 13069, 13341]);
    expect(groups.lookup('Cape of accomplishment').ids('cape')).toEqual([
      9756, 9757, 9765, 9766, 9768, 9769, 9771, 9772, 9774, 9775, 9777, 9778, 9789, 9790, 9792, 9793, 9795, 9796, 9801, 9802, 9804, 9805, 9807, 9808, 9810, 9811,
      13069, 13340, 13341, 19476,
    ]);
    // Every spelling is a key, and a group answers under its first one.
    expect(groups.lookup('Cape_of_Accomplishment').name).toBe('Cape of Accomplishment');
    expect(groups.problems).toEqual([]);
  });

  it('bySlot answers per table slot', () => {
    const groups = resolveGroups(
      table({ names: ['Barrows equipment'], bySlot: { body: ["Dharok's platebody", "Guthan's platebody"], head: ["Dharok's helm"] } }),
      equipment(),
    );
    const group = groups.lookup('Barrows equipment');

    expect(group.slotDependent).toBe(true);
    expect(group.ids('body')).toEqual([...idsNamed("Dharok's platebody"), ...idsNamed("Guthan's platebody")]);
    expect(group.ids('head')).toEqual(idsNamed("Dharok's helm"));
    expect(group.ids('ring')).toEqual([]);
    expect(group.ids('legs')).toEqual([]);
    // Where no slot is asked (an inventory cell, a special-attack list) the name stands for every list.
    expect(group.ids(null)).toEqual([...group.ids('head'), ...group.ids('body')].sort((a, b) => a - b));
    expect(group.ids('special')).toEqual(group.ids(null));
  });

  it('items without an equipment row are found by their page, in the slot the table says they are worn in', () => {
    const groups = resolveGroups(
      table(
        { names: ['Hunter camo top'], items: { body: ['Polar camo top', 'Wood camo top'] } },
        { names: ['Warm clothing'], bySlot: { shield: ['Tome of Fire'], neck: ['Gnome scarf'] }, items: { shield: ['Lit bug lantern'] } },
      ),
      equipment(),
    );
    const read = (name, slot) => resolveName(index(), groups, name, slot);

    expect(groups.problems).toEqual([]);
    expect(groups.lookup('Hunter camo top').pages('body')).toEqual(['Polar camo top', 'Wood camo top']);
    // Each camouflage top has an id in the inventory and one worn.
    expect(read('Hunter camo top', 'body')).toMatchObject({ wikiName: 'Hunter camo top', kind: 'group', slotOk: true, displayId: 10065 });
    expect([...read('Hunter camo top', 'body').itemIds].sort((a, b) => a - b)).toEqual([10053, 10065, 28839, 28857]);
    expect(read('Hunter camo top', 'legs')).toMatchObject({ itemIds: [], slotOk: false });
    // Behind the members with a row; an item whose page has another name by its own (7053).
    expect(read('Warm clothing#Shield slot', 'shield').itemIds).toEqual([...idsNamed('Tome of Fire'), 7053]);
    expect(read('Warm clothing#Neck slot', 'neck')).toMatchObject({ wikiName: 'Warm clothing', itemIds: idsNamed('Gnome scarf') });
    expect(read('Warm clothing#Ring slot', 'ring')).toMatchObject({ itemIds: [], slotOk: false });
  });

  it('an unknown member is a problem', () => {
    const groups = resolveGroups(
      table(
        { names: ['God blessing'], members: ['Holy blessing', 'Ancient blesing'] },
        { names: ['Nothing'], rule: { nameEndsWith: ' no such ending', versions: ['Trimmed'] } },
        { names: ['By slot'], bySlot: { head: ['No such helm'] } },
      ),
      equipment(),
    );

    expect(groups.lookup('God blessing').ids('ammo')).toEqual([20220]);
    expect(groups.problems).toHaveLength(3);
    expect(groups.problems[0]).toMatch(/God blessing.*Ancient blesing/);
    expect(groups.problems[1]).toMatch(/Nothing/);
    expect(groups.problems[2]).toMatch(/By slot.*No such helm/);
  });

  it('a name that is no group is null, and a missing table is an empty index', () => {
    const groups = resolveGroups(table({ names: ['God blessing'], members: ['Holy blessing'] }), equipment());

    expect(groups.lookup('Abyssal whip')).toBeNull();
    expect(groups.lookup(undefined)).toBeNull();
    expect(resolveGroups(null, equipment()).lookup('God blessing')).toBeNull();
    expect(resolveGroups(null, equipment()).problems).toEqual([]);
    expect(resolveGroups(table({ names: ['God blessing'], members: ['Holy blessing'] }), null).lookup('God blessing').ids('ammo')).toEqual([]);
  });
});

describe('resolveName', () => {
  const noGroups = resolveGroups(null, equipment());
  const ref = (name, slot = null, groups = noGroups) => resolveName(index(), groups, name, slot);

  it('the three names of §6.2 resolve by id', () => {
    // None of the three is an equipment.json name: it calls them "Ring of suffering (i)",
    // "Ranging cape" and "Dragon dagger".
    expect(ref('Ring of suffering (ri)', 'ring')).toMatchObject({ kind: 'item', slotOk: true });
    expect(ref('Ring of suffering (ri)', 'ring').itemIds).toContain(20657);
    expect(ref('Ranging cape(t)', 'cape').itemIds).toContain(9757);
    expect(ref('Ranging cape(t)', 'cape').exactIds).toEqual([9757]);
    expect(ref('Dragon dagger(p++)', 'weapon').itemIds).toContain(5698);
    expect(ref('Dragon dagger(p++)', 'weapon').exactIds).toEqual([5698]);
  });

  it('underscores and case do not matter', () => {
    const whip = ref('abyssal_whip', 'weapon');

    expect(whip).toMatchObject({ wikiName: 'abyssal whip', kind: 'item', displayId: 4151, slotOk: true });
    // The page "Abyssal whip" comes first; two more pages carry the same item name (the copies
    // of a quest and of Last Man Standing), and the alias map adds the three recolours of 4151.
    expect(whip.exactIds[0]).toBe(4151);
    expect(whip.itemIds[0]).toBe(4151);
    expect(whip.itemIds).toEqual(expect.arrayContaining([4151, 12773, 12774, 26482]));
    expect(ref('  Abyssal   whip ', 'weapon')).toEqual({ ...whip, wikiName: 'Abyssal whip' });
  });

  it('a name several pages carry is shown by the page of that name', () => {
    // "Prayer potion(4)" is the item name of a row of "Prayer potion" and of the Last Man
    // Standing copy (20393); the shorter page name is the item itself.
    expect(ref('Prayer potion(4)').exactIds).toEqual([2434, 20393]);
    expect(ref('Prayer potion(4)').displayId).toBe(2434);
    expect(ref("Dharok's platebody", 'body').displayId).toBe(4720);
    expect(ref('Coins').displayId).toBe(995);
  });

  it('a group name with an anchor wins over the name without', () => {
    const groups = resolveGroups(
      {
        groups: [
          { names: ['God capes#Imbuing', 'Imbued god cape'], members: ['Imbued Saradomin cape'] },
          { names: ['God capes', 'God cape'], members: ['Saradomin cape'] },
        ],
      },
      equipment(),
    );

    const imbued = ref('God capes#Imbuing', 'cape', groups);
    // The link with its anchor finds the group; it is shown by the group's first spelling that is no such link.
    expect(imbued).toMatchObject({ wikiName: 'Imbued god cape', kind: 'group', slotOk: true });
    expect(groups.lookup('God capes#Imbuing').name).toBe('Imbued god cape');
    // A spelling without an anchor is shown as written.
    expect(ref('Imbued god cape', 'cape', groups).wikiName).toBe('Imbued god cape');
    expect(ref('God cape', 'cape', groups).wikiName).toBe('God cape');
    expect(imbued.itemIds).toEqual([21791, 24236, 24248]);
    expect(imbued.exactIds).toEqual(imbued.itemIds);
    expect(imbued.displayId).toBe(21791);
    expect(ref('God_capes#imbuing', 'cape', groups).itemIds).toEqual(imbued.itemIds);
    expect(ref('God capes', 'cape', groups).itemIds).toEqual([2412]);
    // An anchor no group is written with falls back to the name without it.
    expect(ref('God capes#Equipment bonuses', 'cape', groups).itemIds).toEqual([2412]);
    // A group is looked up before the item index.
    expect(ref('God cape', 'cape', groups).kind).toBe('group');
  });

  it('exactIds keeps the dose, itemIds the family', () => {
    const fourDose = ref('Prayer potion(4)');

    expect(fourDose.kind).toBe('item');
    expect(fourDose.exactIds).toContain(2434);
    expect(fourDose.exactIds).not.toContain(139);
    expect(fourDose.itemIds).toEqual(expect.arrayContaining([2434, 139, 141, 143]));
    expect(fourDose.displayId).toBe(2434);

    // The page name is no item name: every dose is what the name itself stands for.
    const anyDose = ref('Prayer potion');
    expect([...anyDose.exactIds].sort((a, b) => a - b)).toEqual([139, 141, 143, 2434]);
    expect(anyDose.itemIds).toEqual(anyDose.exactIds);
    expect(anyDose.displayId).toBe(2434);
  });

  it('resolveName: an anchor on an item page still narrows the match', () => {
    expect(ref('Prayer potion#3 dose').exactIds).toEqual([139]);
    // The name of an item keeps the anchor that says which version it is.
    expect(ref('Prayer potion#3 dose')).toMatchObject({ wikiName: 'Prayer potion#3 dose', kind: 'item' });
    expect(ref('Toxic blowpipe#Empty')).toMatchObject({ wikiName: 'Toxic blowpipe#Empty', kind: 'item' });
    expect(ref('Prayer_potion#3_DOSE').exactIds).toEqual([139]);
    expect(ref('Prayer potion#3 dose').itemIds).toEqual(expect.arrayContaining([2434, 139, 141, 143]));
    // An anchor no version carries narrows nothing.
    expect(ref('Prayer potion#Uses').exactIds).toHaveLength(4);
    // A match by item name is not narrowed: the name already says which version.
    expect(ref('Toxic blowpipe#Empty').exactIds).toEqual([12926]);
  });

  it('a name that matches nothing is kind text with no ids', () => {
    expect(ref('Powered staff', 'weapon')).toEqual({
      alsoIds: [],
      wikiName: 'Powered staff',
      kind: 'text',
      itemIds: [],
      exactIds: [],
      displayId: null,
      slotOk: false,
    });
    expect(ref('', 'head').kind).toBe('text');
    expect(ref(undefined, 'head')).toMatchObject({ wikiName: '', kind: 'text', itemIds: [] });
  });

  it('resolveName: a name that is no item is shown without its anchor', () => {
    // The anchor is where the wiki's link leads on its page. It is no part of a name.
    expect(ref('Warm clothing#Cape slot', 'cape')).toEqual({
      wikiName: 'Warm clothing',
      kind: 'text',
      itemIds: [],
      exactIds: [],
      displayId: null,
      slotOk: false,
      alsoIds: [],
    });
    expect(ref('Warm clothing#Head slot', 'head')).toMatchObject({ wikiName: 'Warm clothing', kind: 'text', itemIds: [], slotOk: false });
    expect(ref('Autocast#Arceuus_spellbook', 'shield')).toMatchObject({ wikiName: 'Autocast', kind: 'text' });
    expect(ref(' warm_clothing # Cape slot ').wikiName).toBe('warm clothing');
    // Cut at the first "#", as a link is.
    expect(ref('Warmth#Warm clothing#Cape slot').wikiName).toBe('Warmth');
    // An anchor alone would leave nothing to show: it stays as given.
    expect(ref('#Cape slot', 'cape')).toMatchObject({ wikiName: '#Cape slot', kind: 'text', itemIds: [] });
    // A name without an anchor is shown as written, as before.
    expect(ref('Warm clothing', 'cape').wikiName).toBe('Warm clothing');
    expect(ref('Warm clothing#', 'cape').wikiName).toBe('Warm clothing');

    // A group that is linked with an anchor keeps the name of its group.
    const groups = resolveGroups({ groups: [{ names: ['God capes#Imbuing', 'Imbued god cape'], members: ['Imbued Saradomin cape'] }] }, equipment());
    expect(ref('God capes#Imbuing', 'cape', groups)).toMatchObject({ wikiName: 'Imbued god cape', kind: 'group' });
    // Another section of that page is no group and no item: the page's name, without the section.
    expect(ref('God capes#Equipment bonuses', 'cape', groups)).toMatchObject({ wikiName: 'God capes', kind: 'text' });
  });

  it('slotOk is false for an item in the wrong list', () => {
    expect(ref('Toxic blowpipe', 'ammo')).toMatchObject({ kind: 'item', slotOk: false });
    expect(ref('Toxic blowpipe', 'weapon').slotOk).toBe(true);
    expect(ref('Toxic blowpipe', 'twoHanded').slotOk).toBe(true);
    // An item, but nothing that can be worn.
    expect(ref('Trouver parchment', 'cape')).toMatchObject({ kind: 'item', slotOk: false });
    expect(ref('Trouver parchment', 'cape').itemIds).toEqual([24187]);
  });

  it('slotOk is not asked where there is no slot', () => {
    expect(ref('Toxic blowpipe', null).slotOk).toBe(true);
    expect(ref('Toxic blowpipe', 'special').slotOk).toBe(true);
    expect(ref('Trouver parchment', null).slotOk).toBe(true);
  });

  it('an id without an equipment row is wearable where its page is', () => {
    // "Elite void top" resolves to its page: the locked and broken 33480 is one of the ids.
    const top = ref('Elite void top', 'body');

    expect(top.itemIds).toEqual(expect.arrayContaining([13072, 33480]));
    expect(top.exactIds).toEqual([13072]);
    expect(top.slotOk).toBe(true);
    expect(ref('Graceful hood', 'head')).toMatchObject({ kind: 'item', displayId: 11850, slotOk: true });
  });

  it('adds the ids the alias map sends to the family', () => {
    // 26674 is a Slayer helmet (i) of the page itself; the recoloured helmets are other pages
    // that the alias map sends to 11865.
    const helmet = ref('Slayer helmet (i)', 'head');

    expect(helmet.itemIds).toEqual(expect.arrayContaining([11865, 25177, 26674, ...index().aliasesOf(11865)]));
    expect(helmet.displayId).toBe(11865);
  });

  it('a slot-dependent group is not wearable in a slot it has no list for', () => {
    const groups = resolveGroups({ groups: [{ names: ['Barrows equipment'], bySlot: { body: ["Dharok's platebody"] } }] }, equipment());

    expect(ref('Barrows equipment', 'body', groups)).toMatchObject({ kind: 'group', slotOk: true, displayId: 4720 });
    expect(ref('Barrows equipment', 'ring', groups)).toMatchObject({ kind: 'group', itemIds: [], displayId: null, slotOk: false });
  });

  it('works without a group table', () => {
    expect(resolveName(index(), null, 'Abyssal whip', 'weapon')).toEqual(ref('Abyssal whip', 'weapon'));
    expect(resolveName(index(), undefined, 'God blessing', 'ammo').kind).toBe('text');
  });
});

describe('imageOf', () => {
  it("names the file the data gives, else the wiki's own name for an item's picture, and none for an id it does not know", () => {
    // The gear, and the prices for what is sold.
    expect(index().imageOf(4151)).toBe('Abyssal whip.png');
    expect(index().imageOf(385)).toBe('Shark.png');
    // Nobody wears a Rune pouch or sells it.
    const [pouch] = index().idsOfPage('Rune pouch');
    expect(index().equipmentFor(pouch)).toBeNull();
    expect(index().imageOf(pouch)).toBe('Rune pouch.png');
    expect(index().imageOf(99999999)).toBeNull();
  });
});

describe('variantClass', () => {
  it.each([
    ['Broken', 'broken'],
    ['0', 'broken'],
    ['Uncharged', 'uncharged'],
    ['Empty', 'uncharged'],
    ['Inactive', 'uncharged'],
    ['Unlit', 'uncharged'],
    ['25', 'degraded'],
    ['50', 'degraded'],
    ['75', 'degraded'],
    ['100', 'degraded'],
    ['Locked', 'usable'],
    ['', 'usable'],
    ['Charged', 'usable'],
    ['Undamaged', 'usable'],
  ])('version %j is %s', (version, cls) => {
    expect(variantClass({ id: 1, name: 'Item', version })).toBe(cls);
  });

  it('a missing row or version is usable', () => {
    expect(variantClass(null)).toBe('usable');
    expect(variantClass(undefined)).toBe('usable');
    expect(variantClass({ id: 1, name: 'Item' })).toBe('usable');
  });

  it('is the same function from the ownership module', () => {
    expect(variantClassOfOwnership).toBe(variantClass);
  });
});
