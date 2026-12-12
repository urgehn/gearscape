// What a weapon fires (src/shared/setup/ammunition.js, select.js, takeover.js): the strongest stack of the bank
// that it can fire, and no weapon without any while another can be used. The tables are written by hand; the
// items are those of the slices, the banks invented.
import { describe, expect, it } from 'vitest';
import { isOnlyTipped, stacksFor } from '../../../src/shared/setup/ammunition.js';
import { buildSetup, checkSetup } from '../../../src/shared/setup/buildSetup.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { swapFor } from '../../../src/shared/setup/takeover.js';
import { accountWith, callFor, contextFor, index, syntheticLoadouts, syntheticTables } from './data.js';

const idOf = (name) => index().equipmentIdsOfName(name).find((id) => index().nameOf(id) === name);
const accountOf = (held) => accountWith({ bank: held.map((each) => ({ id: typeof each === 'number' ? each : idOf(each), qty: 500 })) });

function setup(slots, held, { label = 'Ranged', call: more = {} } = {}) {
  const activity = syntheticTables([{ label, slots }]);
  const ctx = contextFor(accountOf(held));
  const call = { ...callFor(activity, activity.variants[0], more) };
  const result = buildSetup(ctx, call, 'bank');
  expect(checkSetup(result, ctx, call)).toEqual([]);
  const { weapon, ammo } = result.slots;
  return { ctx, call, result, weapon, ammo, worn: [weapon.pick?.name ?? null, ammo.pick?.name ?? null] };
}
const said = (slot) => slot.skipped.map(({ reason: why }) => why);

describe('ammunition: what the weapon in hand fires', () => {
  it('ammunition: a stack the list names for a later part, or with a note for another weapon, is fired before none or a weaker one', () => {
    const parts = { weapon: ['Rune crossbow'], ammo: ['Diamond dragon bolts (e) + Ruby dragon bolts (e)', 'Ruby bolts (e) + Diamond bolts (e)'] };
    const later = setup(parts, ['Rune crossbow', 'Diamond bolts (e)']);
    expect(later.worn).toEqual(['Rune crossbow', 'Diamond bolts (e)']);
    expect(later.ammo.reason).toEqual(reason('AMMO_FOR_WEAPON', { weapon: 'Rune crossbow', row: 2, of: 2 }));
    const noted = setup({ weapon: ['Twisted bow'], ammo: ['Rune arrow {if using twisted bow}'] }, ['Magic shortbow', 'Adamant arrow', 'Rune arrow']);
    expect(noted.worn).toEqual(['Magic shortbow', 'Rune arrow']);
    expect(said(noted.ammo)).toEqual([]);
  });

  it('ammunition: plain ammunition of the list gives way to a stronger stack, and enchanted bolts do not', () => {
    const table = { weapon: ['Rune crossbow'], ammo: ['Ruby bolts (e)', 'Broad bolts'] };
    const { ammo, result, ctx, call } = setup(table, ['Rune crossbow', 'Broad bolts', 'Diamond bolts (e)', 'Runite bolts']);
    expect(ammo.pick).toMatchObject({ name: 'Runite bolts', wikiRow: null, above: { name: 'Broad bolts', row: 2 } });
    expect(ammo.reason).toEqual(reason('AMMO_ABOVE', { weapon: 'Rune crossbow', other: 'Broad bolts', row: 2, of: 2, value: 115, than: 100 }));
    expect(setup(table, ['Rune crossbow', 'Ruby bolts (e)', 'Runite bolts']).worn[1]).toBe('Ruby bolts (e)');
    // Of two the list names side by side the stronger; a lower row stands where the wiki placed it.
    expect(setup({ weapon: ['Rune crossbow'], ammo: ['Broad bolts / Diamond bolts (e)'] }, ['Rune crossbow', 'Broad bolts', 'Diamond bolts (e)']).worn[1]).toBe('Diamond bolts (e)');
    expect(setup({ weapon: ['Rune crossbow'], ammo: ['Broad bolts', 'Runite bolts'] }, ['Rune crossbow', 'Broad bolts', 'Runite bolts']).worn[1]).toBe('Broad bolts');
    // What the weapon is not known to fire takes no place, nor does anything in the Wilderness, where the list is cheap.
    expect(setup({ weapon: ['Magic shortbow (i)'], ammo: ['Adamant arrow'] }, ['Magic shortbow (i)', 'Adamant arrow', 'Dragon arrow']).worn[1]).toBe('Adamant arrow');
    expect(setup(table, ['Rune crossbow', 'Broad bolts', 'Runite bolts'], { call: { zone: 'in', wilderness: true } }).worn[1]).toBe('Broad bolts');
    // checkSetup counts it again.
    const broken = (change) => {
      const copy = structuredClone(result);
      change(copy.slots.ammo);
      return checkSetup(copy, ctx, call);
    };
    expect(broken((slot) => { slot.reason.params.value = 120; })).toContain('ammo: Runite bolts is said to have 120 ranged strength against 100 of Broad bolts, and they have 115 and 100');
    expect(broken((slot) => { delete slot.pick.above; })).toContain('ammo: Runite bolts is said to replace a listed item, and the pick names none');
  });

  it('ammunition: the check does not hold bolts the crossbow cannot fire against those it does', () => {
    const { ammo } = setup({ weapon: ['Rune crossbow'] }, ['Rune crossbow', 'Ruby bolts (e)', 'Ruby dragon bolts (e)']);
    expect(ammo.pick.name).toBe('Ruby bolts (e)');
    expect(ammo.reason).toEqual(reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: 103 }));
  });

  it('ammunition: bolts that only have the tip of a gem are fired where there is nothing else', () => {
    // Nobody fires an Onyx bolt as it is, and no list of the wiki names one: it is made to be enchanted. The slices
    // hold none, so the strongest bolts of them take its name here.
    const onyx = idOf('Dragon bolts');
    const fired = (held) => {
      const ctx = contextFor(accountOf(held));
      const named = { ...ctx, index: { ...ctx.index, nameOf: (id) => (id === onyx ? 'Onyx bolts' : ctx.index.nameOf(id)) } };
      return stacksFor(named, index().equipmentFor(21902)).map(named.index.nameOf);
    };
    expect(index().nameOf(21902)).toBe('Dragon crossbow');
    expect(fired(['Dragon bolts', 'Adamant bolts', 'Runite bolts'])).toEqual(['Runite bolts', 'Adamant bolts']);
    expect(fired(['Dragon bolts'])).toEqual(['Onyx bolts']);
    for (const name of ['Onyx bolts', 'Ruby dragon bolts', 'Dragonstone bolts']) expect(isOnlyTipped(name), name).toBe(true);
    for (const name of ['Onyx bolts (e)', 'Ruby dragon bolts (e)', 'Dragon bolts', 'Runite bolts', 'Broad bolts']) expect(isOnlyTipped(name), name).toBe(false);
  });

  it('ammunition: a weapon without ammunition is not worn while another can be used', () => {
    const list = { weapon: ['Rune crossbow', 'Magic shortbow (i)'] };
    const { worn, weapon } = setup(list, ['Rune crossbow', 'Magic shortbow (i)', 'Rune arrow']);
    expect(worn).toEqual(['Magic shortbow (i)', 'Rune arrow']);
    expect(said(weapon)).toEqual([reason('SKIP_NOT_READY', { item: 'Rune crossbow', lacks: 'ammo', fires: 'bolt' })]);
    // Nor is a weapon that fills the slot.
    expect(setup({ weapon: ['Twisted bow'] }, ['Rune crossbow', 'Magic shortbow (i)', 'Rune arrow']).worn).toEqual(['Magic shortbow (i)', 'Rune arrow']);
    expect(setup({ weapon: ['Twisted bow'] }, ['Twisted bow', 'Toxic blowpipe']).worn[0]).toBe('Toxic blowpipe');
    // One that has no charges is no better off, and a quiver may hold arrows that no synced container shows.
    const inactive = index().equipmentIdsOfName('Bow of Faerdhinen').find((id) => index().versionClass(id) === 'uncharged');
    const bows = { weapon: ['Twisted bow', 'Bow of Faerdhinen'] };
    expect(setup(bows, ['Twisted bow', inactive]).worn[0]).toBe('Twisted bow');
    expect(setup(bows, ['Twisted bow', 'Toxic blowpipe', "Dizana's quiver"]).worn[0]).toBe('Twisted bow');
  });

  it('ammunition: where there is no other, the weapon says what it lacks', () => {
    const { worn, weapon, ammo } = setup({ weapon: ['Rune crossbow'], ammo: ['Ruby bolts (e)'] }, ['Rune crossbow', 'Rune arrow']);
    expect(worn).toEqual(['Rune crossbow', null]);
    expect(weapon.warnings).toEqual([reason('WEAPON_NO_AMMO', { weapon: 'Rune crossbow', fires: 'bolt' })]);
    expect(ammo.reason).toEqual(reason('KEEP_EMPTY', { why: 'noAmmo', weapon: 'Rune crossbow' }));
    // A setup the wiki wrote for a crossbow, with a bow: the crossbow was found, and nothing for it.
    const labelled = setup({ weapon: ['Rune crossbow'] }, ['Rune crossbow', 'Magic shortbow (i)', 'Rune arrow'], { label: 'Ranged (crossbow)' });
    expect(labelled.worn).toEqual(['Magic shortbow (i)', 'Rune arrow']);
    expect(labelled.result.notes).toContainEqual(reason('LABEL_MISMATCH', { label: 'a crossbow', lacks: 'ammo' }));
  });

  it('ammunition: checkSetup finds a weapon that is worn without ammunition and does not say so', () => {
    const { result, ctx, call } = setup({ weapon: ['Rune crossbow'] }, ['Rune crossbow']);
    const silent = structuredClone(result);
    silent.slots.weapon.warnings = [];
    expect(checkSetup(silent, ctx, call)).toContain('weapon: Rune crossbow is worn without ammunition, and does not say so');
  });

  it('ammunition: a weapon the inventory carries for another style says what it lacks', () => {
    const activity = syntheticTables([{ label: 'Magic', slots: { weapon: ['Trident of the Swamp'] } }, { label: 'Ranged', slots: { weapon: ['Rune crossbow'] } }]);
    const swap = (held) => {
      const ctx = contextFor(accountOf(held));
      return swapFor(ctx, callFor(activity, activity.variants[0]), activity.variants[1], 'weapon', () => null);
    };
    expect(swap(['Trident of the Swamp', 'Rune crossbow'])).toMatchObject({ kind: 'swap', ownedId: idOf('Rune crossbow'), lacks: 'ammo' });
    expect(swap(['Trident of the Swamp', 'Rune crossbow', 'Broad bolts'])).toMatchObject({ kind: 'swap', ownedId: idOf('Rune crossbow'), lacks: null });
  });

  it('ammunition: a weapon the inventory of the wiki packs, and the bank holds, says what it lacks', () => {
    const activity = syntheticLoadouts([{ label: 'Magic', slots: { weapon: ['Trident of the Swamp'] }, grids: [{ label: 'Magic', cells: ['Rune crossbow'] }] }]);
    const cell = (held) => {
      const ctx = contextFor(accountOf(held));
      const call = callFor(activity, activity.variants[0]);
      const result = buildSetup(ctx, call, 'bank');
      expect(checkSetup(result, ctx, call)).toEqual([]);
      return result.inventories[0].cells[0];
    };
    expect(cell(['Trident of the Swamp', 'Rune crossbow', 'Rune arrow'])).toMatchObject({ status: 'owned', warning: reason('INV_SWITCH_NO_AMMO', { chosen: 'Rune crossbow', fires: 'bolt' }) });
    expect(cell(['Trident of the Swamp', 'Rune crossbow', 'Broad bolts'])).toMatchObject({ status: 'owned', warning: null });
  });

  it('ammunition: a weapon of the special-attack list is not carried without its ammunition', () => {
    const list = { weapon: ['Toxic blowpipe'], special: ['Magic shortbow (i)', 'Dragon claws'] };
    const specials = (held) => setup(list, held).result.special.map((entry) => entry.ref.wikiName);
    expect(specials(['Toxic blowpipe', 'Magic shortbow (i)', 'Dragon claws', 'Broad bolts'])).toEqual(['Dragon claws']);
    expect(specials(['Toxic blowpipe', 'Magic shortbow (i)', 'Dragon claws', 'Rune arrow'])).toEqual(['Magic shortbow (i)', 'Dragon claws']);
  });
});
