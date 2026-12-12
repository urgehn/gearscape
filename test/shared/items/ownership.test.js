// Ownership: which id of a wiki name the account holds, in what state, and whether it was
// found as the piece of a Grand Exchange set. Runs on the fixture banks and slices.
import { describe, expect, it } from 'vitest';
import { createOwnership, expandItemSets, resolveItemSets } from '../../../src/shared/items/ownership.js';
import { buildWikiItemIndex, resolveName } from '../../../src/shared/items/wikiIndex.js';
import { FIXTURE_NOW, accountWith, aliases, bank, equipment, index, itemSets, mapping, ownershipOf } from '../setup/data.js';

const HOUR = 60 * 60 * 1000;
const DHAROK_SET = 12877;

const ref = (name, slot = null) => resolveName(index(), null, name, slot);
// A ref made by hand, for ids that no single wiki name holds together.
const refOf = (...itemIds) => ({ wikiName: 'By hand', kind: 'group', itemIds, exactIds: itemIds, displayId: itemIds[0], slotOk: true });
const holding = (items, manual) => ownershipOf(accountWith({ bank: items, manual }));

describe('resolveItemSets', () => {
  const table = (...sets) => ({ generatedAt: '2026-10-13', source: 'https://oldschool.runescape.wiki/w/Item_set', sets });

  it('resolves a set item to the display ids of its pieces', () => {
    // Each piece is the default (undamaged) version of its page: helm, platebody, platelegs, greataxe.
    expect([...itemSets()]).toEqual([[DHAROK_SET, [4716, 4720, 4722, 4718]]]);
  });

  it('leaves out a set whose name or piece does not resolve', () => {
    const sets = resolveItemSets(
      table(
        { set: 'No such set', pieces: ["Dharok's helm"] },
        { set: "Dharok's armour set", pieces: ["Dharok's helm", 'No such piece'] },
        { set: 'Rune pouch', pieces: [] },
        { set: 'Shark', pieces: ['Shark'] },
      ),
      index(),
    );

    expect(sets.size).toBe(0);
    expect(resolveItemSets(null, index()).size).toBe(0);
  });

  it('takes a piece that is no page by its item name', () => {
    // The potion sets list a dose ("Super attack(4)"), which is an item name and not a page.
    // Two pages carry "Prayer potion(4)" (the Last Man Standing copy is 20393); the piece is
    // the item itself, 2434.
    const sets = resolveItemSets(table({ set: "Dharok's armour set", pieces: ['Prayer potion(4)', 'Shark', 'Shark'] }), index());

    expect(sets.get(DHAROK_SET)).toEqual([2434, 385]);
  });
});

describe('expandItemSets', () => {
  const sets = new Map([[100, [1, 2]], [200, [2, 3]]]);

  it('adds the quantity of a held set item to each of its pieces', () => {
    const counts = new Map([[100, 2], [1, 5], [7, 1]]);
    const expanded = expandItemSets(counts, sets);

    expect([...expanded.counts].sort((a, b) => a[0] - b[0])).toEqual([[1, 7], [2, 2], [7, 1], [100, 2]]);
    // Piece 1 is also held on its own, so it is not found through the set.
    expect([...expanded.viaSet]).toEqual([[2, 100]]);
    // The counts it was given are left as they were.
    expect([...counts]).toEqual([[100, 2], [1, 5], [7, 1]]);
  });

  it('names the first set when two sets hold the same piece', () => {
    const expanded = expandItemSets(new Map([[100, 1], [200, 3]]), sets);

    expect(expanded.counts.get(2)).toBe(4);
    expect(expanded.viaSet.get(2)).toBe(100);
    expect(expanded.viaSet.get(3)).toBe(200);
  });

  it('changes nothing without a held set item or without sets', () => {
    const counts = new Map([[1, 5]]);

    expect([...expandItemSets(counts, sets).counts]).toEqual([[1, 5]]);
    expect(expandItemSets(counts, sets).viaSet.size).toBe(0);
    expect([...expandItemSets(counts, null).counts]).toEqual([[1, 5]]);
  });
});

describe('ownership', () => {
  it('finds a held item', () => {
    const mid = holding(bank('mid'));

    expect(mid.find(ref('Abyssal whip', 'weapon'))).toEqual({
      ownedId: 4151,
      bankId: 4151,
      qty: 1,
      cls: 'usable',
      version: '',
      marked: false,
      viaSet: null,
    });
    expect(mid.qty(4151)).toBe(1);
    expect(mid.qty(999999)).toBe(0);
    // 200 Shark, 40 Prayer potion(4) and 7 Prayer potion(3).
    expect(mid.total([385, 2434, 139])).toBe(247);
    expect(mid.total([385, 385])).toBe(200);
  });

  it('finds nothing where nothing is held', () => {
    const mid = holding(bank('mid'));

    expect(mid.find(ref('Twisted bow', 'twoHanded'))).toBeNull();
    // A name that stayed text has no ids and is never found.
    expect(mid.find(ref('Powered staff', 'weapon'))).toBeNull();
    expect(mid.find(null)).toBeNull();
    expect(holding([]).find(ref('Abyssal whip', 'weapon'))).toBeNull();
  });

  it('finds the id the bank really holds for a name', () => {
    // The banks hold the Emir's Arena version of the helmet (26674), not the base id 11865.
    expect(holding(bank('mid')).find(ref('Slayer helmet (i)', 'head'))).toMatchObject({ ownedId: 26674, cls: 'usable', version: "Emir's Arena" });
    // The Ring of suffering (ri) of the late bank is the "Recoil" version of "Ring of suffering (i)".
    expect(holding(bank('late')).find(ref('Ring of suffering (ri)', 'ring'))).toMatchObject({ ownedId: 20657, version: 'Recoil' });
  });

  it("a broken Dharok's platebody is found as broken, read before aliasing", () => {
    const found = holding([{ id: 4896, qty: 1 }]).find(ref("Dharok's platebody", 'body'));

    // The alias map sends 4896 to the undamaged 4720; the version is that of 4896 itself.
    expect(found).toMatchObject({ ownedId: 4896, bankId: 4896, cls: 'broken', version: '0' });
  });

  it('an empty blowpipe is uncharged', () => {
    const found = holding([{ id: 12924, qty: 1 }]).find(ref('Toxic blowpipe', 'weapon'));

    expect(found).toMatchObject({ ownedId: 12924, cls: 'uncharged', version: 'Empty' });
  });

  it('prefers usable over uncharged over broken, then an id with a row, then the higher quantity, then the lower id', () => {
    // Usable before uncharged, whatever the quantities: charged 12926 against five empty 12924.
    expect(holding([{ id: 12924, qty: 5 }, { id: 12926, qty: 1 }]).find(ref('Toxic blowpipe', 'weapon')).ownedId).toBe(12926);
    // Dharok's platebody: undamaged 4720, "100" 4892 (degraded), "0" 4896 (broken).
    const platebody = ref("Dharok's platebody", 'body');
    expect(holding([{ id: 4896, qty: 9 }, { id: 4892, qty: 1 }]).find(platebody)).toMatchObject({ ownedId: 4892, cls: 'degraded', version: '100' });
    expect(holding([{ id: 4896, qty: 9 }, { id: 4892, qty: 5 }, { id: 4720, qty: 1 }]).find(platebody)).toMatchObject({ ownedId: 4720, cls: 'usable' });
    // Degraded before uncharged before broken.
    expect(holding([{ id: 12924, qty: 1 }, { id: 4892, qty: 1 }]).find(refOf(12924, 4892)).ownedId).toBe(4892);
    expect(holding([{ id: 4896, qty: 5 }, { id: 12924, qty: 1 }]).find(refOf(4896, 12924)).ownedId).toBe(12924);
    // Same class: the id with an equipment row (Graceful hood as worn, 11851) before the one
    // without (the inventory id 11850), although more of the second are held.
    expect(holding([{ id: 11850, qty: 3 }, { id: 11851, qty: 1 }]).find(ref('Graceful hood', 'head'))).toMatchObject({ ownedId: 11851, qty: 1 });
    // Same class, both with a row: the higher quantity, then the lower id.
    expect(holding([{ id: 4151, qty: 1 }, { id: 4587, qty: 2 }]).find(refOf(4151, 4587)).ownedId).toBe(4587);
    expect(holding([{ id: 4587, qty: 2 }, { id: 4151, qty: 2 }]).find(refOf(4587, 4151)).ownedId).toBe(4151);
  });

  it('of the same class and quantity, the item the wiki names before one that counts as it', () => {
    // The Infernal max cape (21285) counts as the Infernal cape (21295), and has the lower id.
    const infernal = { ...refOf(21285, 21295), alsoIds: [21285] };
    expect(holding([{ id: 21285, qty: 1 }, { id: 21295, qty: 1 }]).find(infernal).ownedId).toBe(21295);
    expect(holding([{ id: 21285, qty: 1 }]).find(infernal).ownedId).toBe(21285);
    // A usable copy still comes first (21287 is the broken cape).
    expect(holding([{ id: 21285, qty: 1 }, { id: 21287, qty: 1 }]).find({ ...refOf(21285, 21287), alsoIds: [21285] }).ownedId).toBe(21285);
  });

  it('a locked and broken Void piece without an equipment row is found as broken', () => {
    const found = holding(bank('edge')).find(ref('Elite void top', 'body'));

    expect(found).toMatchObject({ ownedId: 33480, bankId: 33480, cls: 'broken', version: 'Locked and broken', viaSet: null });
  });

  it('a usable copy with a row wins over a copy without one', () => {
    const found = holding([{ id: 13072, qty: 1 }, { id: 33480, qty: 1 }]).find(ref('Elite void top', 'body'));

    expect(found).toMatchObject({ ownedId: 13072, cls: 'usable', version: 'Normal' });
  });

  it('an id without a row that is neither broken nor uncharged stays usable', () => {
    // The inventory id of the Graceful hood: its version comes from the item index.
    expect(holding([{ id: 11850, qty: 1 }]).find(ref('Graceful hood', 'head'))).toMatchObject({ ownedId: 11850, cls: 'usable', version: 'Inventory' });
    // Not equipment at all, and a page without versions: no version to name.
    expect(holding([{ id: 385, qty: 3 }]).find(ref('Shark'))).toMatchObject({ ownedId: 385, qty: 3, cls: 'usable', version: '' });
  });

  it('a marked item is found with marked true', () => {
    const mid = holding(bank('mid'), { unusable: [4151] });

    expect(mid.find(ref('Abyssal whip', 'weapon'))).toMatchObject({ ownedId: 4151, marked: true });
    expect(mid.marked(4151)).toBe(true);
    expect(mid.marked(4587)).toBe(false);
  });

  it('a mark holds for every version of the item', () => {
    // 12924 (empty) and 12926 (charged) are one page; the mark was set on the empty one.
    const blowpipes = holding([{ id: 12926, qty: 1 }], { unusable: [12924] });

    expect(blowpipes.marked(12926)).toBe(true);
    expect(blowpipes.find(ref('Toxic blowpipe', 'weapon'))).toMatchObject({ ownedId: 12926, marked: true });
    // An id the index does not know can still be marked.
    expect(holding([], { unusable: [999999] }).marked(999999)).toBe(true);
  });

  it('an unmarked member of a group wins over a marked one', () => {
    // Two different items of the mid bank: 2000 Barrows gloves (7462) and one Abyssal whip (4151).
    const group = refOf(7462, 4151);

    expect(holding(bank('mid'), { unusable: [7462] }).find(group)).toMatchObject({ ownedId: 4151, marked: false });
    expect(holding(bank('mid'), { unusable: [7462, 4151] }).find(group)).toMatchObject({ ownedId: 7462, marked: true });
    // Unmarked comes before the class: a marked usable copy loses to an unmarked uncharged one.
    expect(holding([{ id: 4151, qty: 1 }, { id: 12924, qty: 1 }], { unusable: [4151] }).find(refOf(4151, 12924))).toMatchObject({ ownedId: 12924, cls: 'uncharged', marked: false });
  });

  it('poolComplete and counts are exposed', () => {
    const bankOnly = ownershipOf(accountWith({ bank: [{ id: DHAROK_SET, qty: 2 }, { id: 4151, qty: 1 }] }));
    const everything = ownershipOf(accountWith({ bank: bank('mid'), inventory: [{ id: 385, qty: 5 }], equipment: [] }));

    expect(bankOnly.poolComplete).toBe(false);
    expect(everything.poolComplete).toBe(true);
    expect(everything.counts.get(385)).toBe(205);
    expect(everything.qty(385)).toBe(205);
    // The set item stays in the counts and each of its four pieces is held twice.
    expect([...bankOnly.counts].sort((a, b) => a[0] - b[0])).toEqual([[4151, 1], [4716, 2], [4718, 2], [4720, 2], [4722, 2], [DHAROK_SET, 2]]);
  });

  it('a Grand Exchange set counts as its pieces', () => {
    const withSet = holding([{ id: DHAROK_SET, qty: 1 }]);

    expect(withSet.find(ref("Dharok's helm", 'head'))).toEqual({
      ownedId: 4716,
      bankId: DHAROK_SET,
      qty: 1,
      cls: 'usable',
      version: 'Undamaged',
      marked: false,
      viaSet: DHAROK_SET,
    });
    // A helm held on its own is found as itself, also next to a set.
    expect(holding([{ id: DHAROK_SET, qty: 1 }, { id: 4716, qty: 1 }]).find(ref("Dharok's helm", 'head'))).toMatchObject({ ownedId: 4716, bankId: 4716, qty: 2, viaSet: null });
    // Without the set table the set item is only itself.
    const noSets = createOwnership({ account: accountWith({ bank: [{ id: DHAROK_SET, qty: 1 }] }), index: index(), sets: new Map() });
    expect(noSets.find(ref("Dharok's helm", 'head'))).toBeNull();
    expect(createOwnership({ account: accountWith({ bank: [{ id: 4716, qty: 1 }] }), index: index() }).qty(4716)).toBe(1);
  });

  it('the bank is unknown without a bank section, even with an inventory', () => {
    const carried = ownershipOf(accountWith({ inventory: [{ id: 4151, qty: 1 }] }));

    expect(carried.bankKnown).toBe(false);
    expect(carried.bankAt).toBeNull();
    expect(carried.bankSource).toBeNull();
    expect(carried.poolComplete).toBe(false);
    // What is known to be carried is still found.
    expect(carried.find(ref('Abyssal whip', 'weapon')).ownedId).toBe(4151);

    const nothing = ownershipOf(accountWith({}));
    expect(nothing.bankKnown).toBe(false);
    expect(nothing.counts.size).toBe(0);
    expect(createOwnership({ account: null, index: index(), sets: itemSets() }).bankKnown).toBe(false);
  });

  it('says where the bank data comes from and when it was read', () => {
    const exported = ownershipOf(accountWith({ bank: [] }));
    const logout = ownershipOf(accountWith({ bank: [] }, { bankSource: 'questhelper' }));

    expect(exported).toMatchObject({ bankKnown: true, bankAt: FIXTURE_NOW - 3 * HOUR, bankSource: 'exporter' });
    expect(logout.bankSource).toBe('questhelper');
    expect(exported.counts.size).toBe(0);
  });

  it('counts an item the user added by hand', () => {
    const manual = ownershipOf(accountWith({ bank: [], manual: { owned: [4151] } }));

    expect(manual.find(ref('Abyssal whip', 'weapon'))).toMatchObject({ ownedId: 4151, qty: 1 });
  });

  it('weapons() and inSlot() list held ids by slot', () => {
    const mid = holding(bank('mid'));

    expect(mid.weapons()).toEqual(expect.arrayContaining([4151, 12926]));
    expect(mid.weapons()).toEqual(mid.inSlot('weapon'));
    expect(mid.weapons()).not.toContain(1201); // Rune kiteshield
    expect(mid.inSlot('shield')).toEqual(expect.arrayContaining([1201, 12954]));
    expect(mid.inSlot('weapon')).toEqual([...mid.inSlot('weapon')].sort((a, b) => a - b));
    // Each answer is a list of its own.
    mid.weapons().push(1);
    expect(mid.weapons()).not.toContain(1);
    // Food and potions are in no slot.
    for (const slot of ['weapon', 'shield', 'head', 'ammo']) expect(mid.inSlot(slot)).not.toContain(385);
  });

  it('inSlot() places an id without a row where its page is worn, and the pieces of a set', () => {
    // Graceful hood as the bank holds it (11850) has no equipment row; its page is a head item.
    expect(holding([{ id: 11850, qty: 1 }]).inSlot('head')).toEqual([11850]);
    expect(holding([{ id: DHAROK_SET, qty: 1 }]).inSlot('head')).toEqual([4716]);
    expect(holding([{ id: DHAROK_SET, qty: 1 }]).weapons()).toEqual([4718]);
  });

  it('works on a partial index, by equipment name', () => {
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });
    const owned = createOwnership({ account: accountWith({ bank: bank('mid') }), index: partial, sets: new Map() });

    expect(owned.find(resolveName(partial, null, 'Abyssal whip', 'weapon'))).toMatchObject({ ownedId: 4151, cls: 'usable' });
    expect(owned.weapons()).toContain(12926);
  });
});
