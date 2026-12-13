// A setup as text for two RuneLite plugins (src/shared/setup/exportSetup.js). The forms are those the
// plugins read; the setups are written by hand, with ids of the game's items.
import { describe, expect, it } from 'vitest';
import { bankTagText, hasItems, inventorySetupsText, isRuneLiteText, itemsOf } from '../../../src/shared/setup/exportSetup.js';

const [WHIP, DEFENDER, FURY, SHARK, PRAYER_4, CLAWS, LAW, BOW] = [4151, 12954, 6585, 385, 2434, 13652, 563, 20997];
const ref = (id) => ({ wikiName: `Item ${id}`, kind: 'item', id, image: null });
const cell = (id, more = {}) => ({ ref: ref(id), qty: null, chosen: null, standIn: null, ...more });
const BANK = {
  mode: 'bank',
  slots: { weapon: { pick: { ownedId: WHIP } }, shield: { pick: { ownedId: DEFENDER } }, neck: { pick: { ownedId: FURY } }, ring: { pick: null } },
  special: [{ ownedId: CLAWS }, { ownedId: WHIP }],
};
const GRID = {
  cells: [cell(1, { chosen: ref(PRAYER_4) }), null, cell(SHARK), cell(2, { chosen: ref(3), standIn: { ownedId: 13271 } }), cell(LAW, { qty: 500 }), { raw: 'food', ref: null, chosen: null }],
  overflow: [cell(SHARK), cell(9075)],
  runePouch: { runes: [{ ref: ref(LAW), qty: null }, { ref: ref(562), qty: 100 }] },
};
const ITEMS = itemsOf(BANK, GRID);

describe('exportSetup', () => {
  it('exportSetup: takes what the setup shows: the ids the bank holds, and what is carried beside it once', () => {
    expect(ITEMS.worn).toEqual({ weapon: WHIP, shield: DEFENDER, neck: FURY });
    expect(ITEMS.inventory).toHaveLength(28);
    expect(ITEMS.inventory.slice(0, 7)).toEqual([{ id: PRAYER_4, qty: 1 }, null, { id: SHARK, qty: 1 }, { id: 13271, qty: 1 }, { id: LAW, qty: 500 }, null, null]);
    expect(ITEMS.runes).toEqual([{ id: LAW, qty: 1 }, { id: 562, qty: 100 }]);
    // The whip is worn and the shark is in the grid: of the rest only the claws and the item past the 28.
    expect(ITEMS.rest).toEqual([CLAWS, 9075]);
  });

  it('exportSetup: carries what the full trip packs in the slots the wiki leaves free, and a special-attack weapon it packs once', () => {
    // The cells of trip.js: no wiki item, the held item as chosen.
    const trip = (id) => ({ raw: null, ref: null, qty: null, chosen: ref(id), standIn: null, status: 'trip', held: 1 });
    const items = itemsOf(BANK, { cells: [cell(SHARK), trip(CLAWS), trip(PRAYER_4), trip(SHARK), cell(1, { raw: 'Raw moss lizard', chosen: ref(SHARK), status: 'trip' })], overflow: [] });
    expect(items.inventory.slice(0, 6)).toEqual([{ id: SHARK, qty: 1 }, { id: CLAWS, qty: 1 }, { id: PRAYER_4, qty: 1 }, { id: SHARK, qty: 1 }, { id: SHARK, qty: 1 }, null]);
    // The claws are in the grid: they are not carried beside it as well.
    expect(items.rest).toEqual([]);
  });

  it("exportSetup: of Recommended the first item of each list, a two-handed weapon without a shield, and the wiki's own cells", () => {
    const list = (...ids) => ({ rows: [{ parts: [] }, { parts: [{ tiers: [{ alts: ids.map((id) => ({ ref: ref(id) })) }] }] }] });
    const of = (slots, more = {}) => itemsOf({ mode: 'recommended', slots, ...more }, { cells: [cell(SHARK, { chosen: ref(PRAYER_4) }), { ref: null, chosen: ref(PRAYER_4) }] });
    expect(of({ weapon: list(null, WHIP), shield: list(DEFENDER) }).worn).toEqual({ weapon: WHIP, shield: DEFENDER });
    expect(of({ twoHanded: list(BOW), shield: list(DEFENDER), neck: list(FURY) }).worn).toEqual({ weapon: BOW, neck: FURY });
    expect(of({}).inventory.slice(0, 3)).toEqual([{ id: SHARK, qty: 1 }, { id: PRAYER_4, qty: 1 }, null]);
    // A setup of the wiki that is an example has a loadout and no lists.
    expect(of({}, { loadouts: [{ worn: { weapon: { ref: ref(BOW) } } }] }).worn).toEqual({ weapon: BOW });
  });

  it('exportSetup: the text of Inventory Setups', () => {
    const text = inventorySetupsText('Vorkath - Melee', ITEMS, { exactWorn: true });
    const { setup, layout } = JSON.parse(text);
    expect(setup.name).toBe('Vorkath - Melee');
    expect(setup.inv).toHaveLength(28);
    expect(setup.inv.slice(0, 5)).toEqual([{ id: PRAYER_4, f: true }, null, { id: SHARK, f: true }, { id: 13271, f: true }, { id: LAW, q: 500, f: true }]);
    // The fourteen places of the game's equipment.
    expect(setup.eq).toHaveLength(14);
    expect([setup.eq[2], setup.eq[3], setup.eq[5]]).toEqual([{ id: FURY }, { id: WHIP }, { id: DEFENDER }]);
    expect(setup.eq.filter((entry) => entry !== null)).toHaveLength(3);
    expect(setup.rp).toEqual([{ id: LAW, f: true }, { id: 562, q: 100, f: true }, null, null]);
    expect(setup.afi).toEqual({ [CLAWS]: { id: CLAWS, f: true }, 9075: { id: 9075, f: true } });
    // Worn on the left, the inventory in the four columns on the right.
    expect([layout[9], layout[16], layout[18]]).toEqual([FURY, WHIP, DEFENDER]);
    expect(layout.slice(4, 8)).toEqual([PRAYER_4, -1, SHARK, 13271]);
    expect(layout[12]).toBe(LAW);
    expect(layout.slice(40, 42)).toEqual([LAW, 562]);
    expect(layout.slice(56)).toEqual([CLAWS, 9075]);
    expect(isRuneLiteText(text)).toBe(true);
  });

  it('exportSetup: the text of Bank Tags', () => {
    const text = bankTagText('Nex: <solo>, 50/50', ITEMS);
    const fields = text.split(',');
    expect(fields.slice(0, 4)).toEqual(['banktags', '1', 'Nex solo 50 50', String(WHIP)]);
    const at = fields.indexOf('layout');
    expect(fields.slice(4, at)).toContain(String(-SHARK));
    expect(new Set(fields.slice(4, at)).size).toBe(at - 4);
    const pairs = fields.slice(at + 1);
    expect(pairs.length % 2).toBe(0);
    expect(pairs.slice(0, 2)).toEqual(['4', String(PRAYER_4)]);
    expect(isRuneLiteText(text)).toBe(true);
  });

  it('exportSetup: a name of at most 50 characters, and never none', () => {
    expect(JSON.parse(inventorySetupsText('x'.repeat(80), ITEMS)).setup.name).toHaveLength(50);
    expect(bankTagText('<:>', ITEMS).split(',')[2]).toBe('GearScape setup');
  });

  it('exportSetup: a setup without an item has nothing to copy', () => {
    expect(hasItems(itemsOf({ mode: 'bank', slots: {} }, null))).toBe(false);
    expect(hasItems(ITEMS)).toBe(true);
  });
});
