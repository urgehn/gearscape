// The full trip (trip.js, the rulings of part B): in "From my bank" an inventory of a fight leaves no slot
// free while the bank holds something a player would take. Inventories here are written by hand, as the
// wiki writes them, and go through the app's own template parsers, as in inventory.test.js; the banks
// are written for each case, with the ids of the fixture slices.
import { describe, expect, it } from 'vitest';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { annotateInventory, checkInventory } from '../../../src/shared/setup/inventory.js';
import { parseInventory } from '../../../src/shared/setup/invTemplates.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import { selectSlots } from '../../../src/shared/setup/select.js';
import { createRoleBook } from '../../../src/shared/setup/switches.js';
import { TOOL_GRID } from '../../../src/shared/skilling/cells.js';
import { packTrip, restoreShare, tripKind } from '../../../src/shared/setup/trip.js';
import { findTemplates } from '../../../src/shared/setup/wikitext.js';
import { accountWith, activityEnv, callFor, contextFor, index, syntheticPage } from './data.js';

const SHARK = 385;
const MANTA_RAY = 391;
const SARADOMIN_BREW_4 = 6685;
const SUPER_RESTORE_4 = 3024;
const PRAYER_POTION_4 = 2434;
const RANGING_POTION_4 = 2444;
const DIVINE_RANGING_4 = 23733;
const DIVINE_SUPER_COMBAT_4 = 23685;
const MAGIC_POTION_4 = 3040;
const IMBUED_HEART = 20724;
const EXTENDED_SUPER_ANTIFIRE_4 = 22209;
const TELEPORT_TO_HOUSE = 8013;
const ROCK_HAMMER = 4162;
const DRAGON_CLAWS = 13652;
const AHRIMS_STAFF = 4710;
const TRIDENT_OF_THE_SEAS = 11907;
const RUNE_POUCH = 12791;
const DIVINE_RUNE_POUCH = 27281;

const holding = (held, more = {}) => accountWith({ bank: held.map(([id, qty = 1]) => ({ id, qty })), ...more });
const view = (wikiName, id) => ({ wikiName, kind: 'item', id, image: index().imageOf(id) });
const times = (n, name) => Array.from({ length: n }, () => name);

// An activity with one gear table and one inventory, as inventory.test.js builds it: `written` is the
// inventory as the wiki writes it. kind: of the activity ('boss', 'slayerTask').
function activityWith(written, { kind = 'boss', env = activityEnv() } = {}) {
  const [template] = findTemplates(written, ['Inventory']);
  const page = syntheticPage({});
  page.variants[0].inventories.push({ label: 'Inventory 1', headingPath: [], ...parseInventory(template), runePouch: null, source: 'Inventory' });
  const spec = { id: `${kind}:synthetic`, kind, title: 'Synthetic', pages: [{ page, role: 'strategy' }], monsters: [], slayer: null };
  return buildActivity(spec, env);
}
const inventoryOf = (cells, options) => activityWith(`{{Inventory|${cells.join('|')}}}`, options);

// The inventory as buildSetup() asks for it in bank mode: with the special-attack weapons and the role
// book of the setup on screen, and the trip. more: what the call has beside (a style, a place).
// wearing: the ownedIds the setup wears, where they are not those its selection picks.
function packed(anActivity, account, { mode = 'bank', special = null, required = undefined, more = {}, variant = {}, wearing = null } = {}) {
  const ctx = contextFor(account);
  const call = { ...callFor(anActivity, { ...anActivity.variants[0], ...variant }), ...more, activity: { ...anActivity, ...more.activity } };
  const selection = mode === 'bank' ? selectSlots(ctx, call, { explain: false }) : null;
  const worn = wearing ?? (selection === null ? [] : WORN_SLOTS.map((slot) => selection.slots[slot].pick?.ownedId).filter(Number.isInteger));
  const carried = special ?? selection?.special ?? [];
  const roles = mode === 'bank' ? createRoleBook(ctx, call, { worn, carried }) : null;
  const trip = required === undefined ? true : { required };
  const grid = call.variant.inventories[0];
  const result = annotateInventory(grid, ctx, call, { mode, special: carried, roles, trip });
  return { result, check: () => checkInventory(result, grid, ctx, call, mode, { special: carried, roles, trip }) };
}
// What the 28 slots hold, by the name each is drawn as ('' for an empty slot).
const drawn = (result) => result.cells.map((cell) => (cell === null || cell.held === 0 ? '' : (cell.chosen ?? cell.heldAs ?? cell.ref).wikiName));
const tripped = (result) => result.cells.filter((cell) => cell?.status === 'trip');

describe('tripKind', () => {
  it('packs a trip for a boss and a Slayer task, none for skilling or the Gauntlet', () => {
    expect(tripKind({ activity: { id: 'boss:vorkath', kind: 'boss' } })).toBe('boss');
    expect(tripKind({ activity: { id: 'slayer:gargoyles', kind: 'slayerTask' } })).toBe('task');
    expect(tripKind({ activity: { id: 'monster:cave horror', kind: 'monster' } })).toBe('task');
    expect(tripKind({ activity: { id: 'boss:tempoross', kind: 'boss', skilling: true } })).toBeNull();
    expect(tripKind({ activity: { id: 'skilling:chaos-temple', kind: 'skilling', training: { goods: null } } })).toBeNull();
    expect(tripKind({ activity: { id: 'skilling:motherlode-mine', kind: 'skilling' } })).toBeNull();
    expect(tripKind({ activity: { id: 'boss:the-gauntlet', kind: 'boss', title: 'The Gauntlet' } })).toBeNull();
  });

  it('asks a third of the supplies to be restores at a boss, half on a task, one in six below Prayer 37', () => {
    expect(restoreShare(contextFor(holding([])), 'boss')).toBe(1 / 3);
    expect(restoreShare(contextFor(holding([])), 'task')).toBe(1 / 2);
    const low = holding([], { skills: { prayer: { level: 36, xp: 30000, rank: null } } });
    expect(restoreShare(contextFor(low), 'boss')).toBe(1 / 6);
    expect(restoreShare(contextFor(holding([], { skills: { prayer: { level: 37, xp: 30000, rank: null } } })), 'task')).toBe(1 / 2);
  });
});

describe('packTrip: the free slots', () => {
  it('fills what the wiki leaves free: a third restores, food the rest, the way out in the last slot', () => {
    const bank = holding([[SHARK, 50], [MANTA_RAY, 40], [SUPER_RESTORE_4, 20], [TELEPORT_TO_HOUSE, 5]]);
    const { result, check } = packed(inventoryOf(times(4, 'Shark')), bank);

    // 4 Shark the wiki packs and 23 slots of supplies: 9 of the 27 are restores.
    expect(drawn(result)).toEqual([
      ...times(4, 'Shark'), ...times(9, 'Super restore'), ...times(14, 'Manta ray'), 'Teleport to house (tablet)',
    ]);
    expect(result.cells[4]).toEqual({
      raw: null, ref: null, cls: null, clsText: null, qty: null, noted: false, need: null, have: null,
      status: 'trip', chosen: view('Super restore', SUPER_RESTORE_4), reason: reason('TRIP_SLOT', { what: 'restore', why: 'free' }),
      warning: null, held: 1, heldAs: null, standIn: null, coveredBy: null, switchOf: null,
    });
    expect(result.cells[27].reason).toEqual(reason('TRIP_SLOT', { what: 'out', why: 'free' }));
    // The full list has one line per item added: one of several slots says what they hold, not why each was free.
    expect(result.lines.filter((line) => line.status === 'trip').map((line) => [line.ref.wikiName, line.n, line.reason])).toEqual([
      ['Super restore', 9, reason('TRIP_SLOT', { what: 'restore' })],
      ['Manta ray', 14, reason('TRIP_SLOT', { what: 'food' })],
      ['Teleport to house (tablet)', 1, reason('TRIP_SLOT', { what: 'out', why: 'free' })],
    ]);
    expect(result.trip).toEqual({
      lines: [reason('TRIP_FILLED', { n: 24, items: ['9 Super restore', '14 Manta ray', '1 Teleport to house (tablet)'] })],
      added: [
        { ref: view('Super restore', SUPER_RESTORE_4), n: 9, what: 'restore' },
        { ref: view('Manta ray', MANTA_RAY), n: 14, what: 'food' },
        { ref: view('Teleport to house (tablet)', TELEPORT_TO_HOUSE), n: 1, what: 'out' },
      ],
    });
    expect(check()).toEqual([]);
  });

  it('fills a cell whose item the bank cannot give as a free one: a teleport it lacks makes room for the way out', () => {
    const bank = holding([[SHARK, 100], [SUPER_RESTORE_4, 50], [TELEPORT_TO_HOUSE, 5]]);
    const { result, check } = packed(inventoryOf([...times(26, 'Shark'), 'Zul-andra teleport', 'Ring of dueling(8)']), bank);

    // 26 Shark and 2 slots the bank has nothing for: the way out in the last, a restore before it.
    expect(drawn(result)).toEqual([...times(26, 'Shark'), 'Super restore', 'Teleport to house (tablet)']);
    expect(result.cells[26]).toMatchObject({ raw: 'Zul-andra teleport', status: 'trip', reason: reason('TRIP_SLOT', { what: 'restore', why: 'none', item: 'Zul-andra teleport' }) });
    expect(result.cells[27]).toMatchObject({ status: 'trip', reason: { params: { what: 'out', why: 'none' } } });
    expect(result.notFound.map((entry) => entry.raw)).toEqual(expect.arrayContaining(['Zul-andra teleport', 'Ring of dueling(8)']));
    // Slots that held an item of the wiki are not called free.
    expect(result.trip.lines).toEqual([reason('TRIP_FILLED', { n: 2, items: ['1 Super restore', '1 Teleport to house (tablet)'], replaced: true })]);
    expect(check()).toEqual([]);
  });

  it('says of a slot the bank ran out for that it holds no more of the wiki’s item', () => {
    const ZUL_ANDRA_TELEPORT = 12938;
    const bank = holding([[SHARK, 100], [SUPER_RESTORE_4, 50], [ZUL_ANDRA_TELEPORT, 1]]);
    const { result, check } = packed(inventoryOf([...times(26, 'Shark'), 'Zul-andra teleport', 'Zul-andra teleport']), bank);

    expect(drawn(result)[26]).toBe('Zul-andra teleport');
    expect(result.cells[27]).toMatchObject({ status: 'trip', reason: reason('TRIP_SLOT', { what: 'restore', why: 'short', item: 'Zul-andra teleport' }) });
    expect(check()).toEqual([]);
  });

  it('takes the restore the class puts first, Super restore, before the one the wiki names', () => {
    const bank = holding([[SHARK, 50], [PRAYER_POTION_4, 20], [SUPER_RESTORE_4, 20]]);
    const { result, check } = packed(inventoryOf(['Prayer potion(4)', 'Prayer potion(4)', ...times(10, 'Shark')]), bank);

    // 12 of the wiki's and 16 free: 28 supplies, 9 restores, 7 of them added.
    expect(drawn(result).filter((name) => name === 'Super restore')).toHaveLength(7);
    expect(drawn(result).slice(12, 19)).toEqual(times(7, 'Super restore'));
    expect(check()).toEqual([]);
  });

  it('packs half restores on a Slayer task, and one in six below Prayer 37', () => {
    const held = [[SHARK, 100], [SUPER_RESTORE_4, 100]];
    const task = packed(inventoryOf(['Shark'], { kind: 'slayerTask' }), holding(held));
    expect(drawn(task.result).filter((name) => name === 'Super restore')).toHaveLength(14);
    expect(task.check()).toEqual([]);

    const low = packed(inventoryOf(['Shark']), holding(held, { skills: { prayer: { level: 30, xp: 13363, rank: null } } }));
    // round(28 / 6) = 5.
    expect(drawn(low.result).filter((name) => name === 'Super restore')).toHaveLength(5);
    expect(low.check()).toEqual([]);
  });

  it('packs Saradomin brews where the wiki heals with them, with a restore to three brews', () => {
    const bank = holding([[SARADOMIN_BREW_4, 100], [SUPER_RESTORE_4, 100]], { skills: { prayer: { level: 30, xp: 13363, rank: null } } });
    const { result, check } = packed(inventoryOf(times(6, 'Saradomin brew(4)')), bank);

    // One in six of 28 is 5; brews 6 + 17 = 23 ask for 8 restores, and 7 restores leave 21 brews.
    const names = drawn(result);
    expect(names.filter((name) => name === 'Super restore')).toHaveLength(7);
    expect(names.filter((name) => name === 'Saradomin brew')).toHaveLength(15);
    expect(check()).toEqual([]);
  });

  it('heals with Saradomin brews where the bank has no other food, with a restore to three brews', () => {
    const bank = holding([[SARADOMIN_BREW_4, 200], [SUPER_RESTORE_4, 200]]);
    const { result, check } = packed(inventoryOf(times(10, 'Shark')), bank);

    // 28 supplies: a third are restores, 9; the 19 brews ask for 7.
    expect(drawn(result)).toEqual([...times(9, 'Super restore'), ...times(19, 'Saradomin brew')]);
    expect(check()).toEqual([]);
  });

  it('takes the other food before brews, and asks a restore for each three brews the bank gives, not more', () => {
    // Prayer 30: one in six of 28 is 5. The wiki packs 4 restores and a brew, the bank has a brew more.
    const bank = holding([[SUPER_RESTORE_4, 20], [SARADOMIN_BREW_4, 2], [SHARK, 100]], { skills: { prayer: { level: 30, xp: 13363, rank: null } } });
    const { result, check } = packed(inventoryOf([...times(4, 'Super restore(4)'), 'Saradomin brew(4)']), bank);

    expect(drawn(result)).toEqual([...times(4, 'Super restore(4)'), 'Saradomin brew(4)', 'Super restore', 'Saradomin brew', ...times(21, 'Shark')]);
    expect(check()).toEqual([]);

    // Where the wiki heals with food, brews come once the food is gone.
    const few = holding([[SHARK, 6], [SARADOMIN_BREW_4, 100], [SUPER_RESTORE_4, 100]]);
    const after = packed(inventoryOf(['Shark']), few);
    expect(drawn(after.result)).toEqual(['Shark', ...times(9, 'Super restore'), ...times(5, 'Shark'), ...times(13, 'Saradomin brew')]);
    expect(after.check()).toEqual([]);
  });

  it('packs no more restores than the share where the bank has no food, and says so', () => {
    const none = packed(inventoryOf(times(4, 'Shark')), holding([[SUPER_RESTORE_4, 100], [PRAYER_POTION_4, 100]]));
    // 28 supplies, 9 restores, and nothing to heal with.
    expect(drawn(none.result)).toEqual([...times(9, 'Super restore'), ...times(19, '')]);
    expect(none.result.trip.lines).toEqual([
      reason('TRIP_FILLED', { n: 9, items: ['9 Super restore'], replaced: true }),
      reason('TRIP_EMPTY', { n: 19, food: true, none: true }),
    ]);
    expect(none.check()).toEqual([]);

    // 27 slots: 9 restores, the 2 Shark left, and 16 free.
    const short = packed(inventoryOf(['Shark']), holding([[SHARK, 3], [SUPER_RESTORE_4, 100]]));
    expect(short.result.trip.lines).toEqual([
      reason('TRIP_FILLED', { n: 11, items: ['9 Super restore', '2 Shark'] }),
      reason('TRIP_EMPTY', { n: 16, food: true }),
    ]);
    expect(short.check()).toEqual([]);
  });

  it('says the bank has no food or restores where it never had any', () => {
    const { result, check } = packed(inventoryOf(['Shark']), holding([[4151, 1]]));
    expect(result.trip.lines).toEqual([reason('TRIP_EMPTY', { n: 28, none: true })]);
    expect(check()).toEqual([]);
  });

  it('leaves the rest free where the bank runs out of food and restores, and says so once', () => {
    const { result, check } = packed(inventoryOf(['Shark']), holding([[SHARK, 3], [SUPER_RESTORE_4, 2]]));

    expect(drawn(result).slice(0, 6)).toEqual(['Shark', 'Super restore', 'Super restore', 'Shark', 'Shark', '']);
    expect(result.trip.lines).toEqual([
      reason('TRIP_FILLED', { n: 4, items: ['2 Super restore', '2 Shark'] }),
      reason('TRIP_EMPTY', { n: 23 }),
    ]);
    expect(check()).toEqual([]);
  });

  // An inventory without a trip has no key of it: it is as it was before the trip.
  it('says nothing where the bag is full, and packs nothing in Recommended', () => {
    const full = packed(inventoryOf(times(28, 'Shark')), holding([[SHARK, 100], [SUPER_RESTORE_4, 50]]));
    expect(Object.hasOwn(full.result, 'trip')).toBe(false);
    expect(tripped(full.result)).toEqual([]);

    const recommended = packed(inventoryOf(['Shark']), holding([[SHARK, 100]]), { mode: 'recommended' });
    expect(Object.hasOwn(recommended.result, 'trip')).toBe(false);
    expect(recommended.result.cells.slice(1)).toEqual(times(27, null));
    expect(recommended.check()).toEqual([]);
  });

  it('packs nothing for a skilling boss, nor at a skilling place', () => {
    const boss = packed(inventoryOf(['Shark']), holding([[SHARK, 100]]), { more: { activity: { skilling: true } } });
    expect(Object.hasOwn(boss.result, 'trip')).toBe(false);
    expect(boss.result.cells.slice(1)).toEqual(times(27, null));
    expect(boss.check()).toEqual([]);
  });
});

describe('packTrip: what is added first', () => {
  it('packs the special-attack weapon of the setup first, and it has no line of its own then', () => {
    const special = [{ ref: view('Dragon claws', DRAGON_CLAWS), ownedId: DRAGON_CLAWS }];
    const { result, check } = packed(inventoryOf(['Shark']), holding([[SHARK, 100], [DRAGON_CLAWS, 1]]), { special, wearing: [] });

    expect(drawn(result)[1]).toBe('Dragon claws');
    expect(result.cells[1].reason).toEqual(reason('TRIP_SLOT', { what: 'special', why: 'free' }));
    expect(result.lines.some((line) => line.reason.code === 'INV_SWITCH')).toBe(false);
    expect(check()).toEqual([]);

    // Nor where the weapon held is a version of its page: Dragon dagger(p++) of the page Dragon dagger.
    const DAGGER_PP = 5698;
    const dagger = [{ ref: view('Dragon dagger', DAGGER_PP), ownedId: DAGGER_PP }];
    const poisoned = packed(inventoryOf(['Shark']), holding([[SHARK, 100], [DAGGER_PP, 1]]), { special: dagger, wearing: [] });
    expect(drawn(poisoned.result)[1]).toBe('Dragon dagger');
    expect(poisoned.result.lines.filter((line) => line.ref?.wikiName === 'Dragon dagger').map((line) => line.status)).toEqual(['trip']);
    expect(poisoned.check()).toEqual([]);
  });

  it('packs one boost of the style of the setup, a heart before a potion', () => {
    const bank = holding([[SHARK, 100], [MAGIC_POTION_4, 5], [IMBUED_HEART, 1], [SUPER_RESTORE_4, 50]]);
    const { result, check } = packed(inventoryOf(['Shark']), bank, { variant: { combatClass: 'magic' } });

    expect(drawn(result)[1]).toBe('Imbued heart');
    expect(drawn(result).filter((name) => name === 'Magic potion')).toEqual([]);
    expect(check()).toEqual([]);
  });

  it('packs the boost of the setup on screen in a grid below it, whose staff the weapon class calls melee', () => {
    // Ahrim's staff hits harder by crush than by magic, so its own class is melee; the Magic table that wears
    // it is a magic setup, and so is the trip of an example's grid shown below it (otherInventories()).
    const bank = holding([[SHARK, 100], [MAGIC_POTION_4, 5], [AHRIMS_STAFF, 1]]);
    const anActivity = inventoryOf(['Shark']);
    const ctx = contextFor(bank);
    const call = callFor(anActivity, { ...anActivity.variants[0], combatClass: 'magic' });
    const below = { ...call, variant: null };
    const roles = createRoleBook(ctx, call, { worn: [AHRIMS_STAFF], carried: [] });
    const grid = anActivity.variants[0].inventories[0];
    const trip = { required: undefined, style: 'magic' };
    const result = annotateInventory(grid, ctx, below, { mode: 'bank', special: [], roles, trip });

    expect(drawn(result)[1]).toBe('Magic potion');
    expect(checkInventory(result, grid, ctx, below, 'bank', { roles, trip })).toEqual([]);
  });

  it('says to bring the runes under a bag it packs for a staff that is not powered, and packs the rune pouch the bank holds', () => {
    const ctx = contextFor(holding([[SHARK, 100], [SUPER_RESTORE_4, 50], [AHRIMS_STAFF, 1], [TRIDENT_OF_THE_SEAS, 1]]));
    const anActivity = inventoryOf(['Shark']);
    const composed = { ...TOOL_GRID, label: 'Packed by GearScape', composed: true };
    const bagFor = (worn, combatClass, bank = ctx) => {
      const call = callFor(anActivity, { ...anActivity.variants[0], combatClass });
      const roles = createRoleBook(bank, call, { worn, carried: [] });
      const result = annotateInventory(composed, bank, call, { mode: 'bank', special: [], roles, trip: true });
      expect(checkInventory(result, composed, bank, call, 'bank', { roles, trip: true })).toEqual([]);
      return result;
    };
    // Ahrim's staff casts with runes; the setup is a magic one, whatever the staff's own class.
    expect(bagFor([AHRIMS_STAFF], 'magic').trip.lines).toContainEqual(reason('TRIP_RUNES'));
    // A powered staff casts its own spell.
    expect(bagFor([TRIDENT_OF_THE_SEAS], 'magic').trip.lines).not.toContainEqual(reason('TRIP_RUNES'));

    // The rune pouch the bank holds, the divine one first, is packed before the boost and the supplies: the
    // runes go in it, and the line says so.
    const pouches = contextFor(holding([[SHARK, 100], [SUPER_RESTORE_4, 50], [AHRIMS_STAFF, 1], [TRIDENT_OF_THE_SEAS, 1], [RUNE_POUCH, 1], [DIVINE_RUNE_POUCH, 1]]));
    const divine = bagFor([AHRIMS_STAFF], 'magic', pouches);
    expect(drawn(divine)[0]).toBe('Divine rune pouch');
    expect(divine.cells[0].reason).toEqual(reason('TRIP_SLOT', { what: 'runes', why: 'packed' }));
    expect(drawn(divine).filter((name) => /pouch/i.test(name))).toEqual(['Divine rune pouch']);
    expect(divine.trip.lines).toContainEqual(reason('TRIP_RUNES', { pouch: true }));
    const plain = bagFor([AHRIMS_STAFF], 'magic', contextFor(holding([[SHARK, 100], [AHRIMS_STAFF, 1], [RUNE_POUCH, 1]])));
    expect(drawn(plain)[0]).toBe('Rune pouch');
    // A setup that casts no spell with runes packs no pouch.
    expect(drawn(bagFor([TRIDENT_OF_THE_SEAS], 'magic', pouches)).filter((name) => /pouch/i.test(name))).toEqual([]);
  });

  it('packs no boost where the wiki packs one of the style already', () => {
    const bank = holding([[SHARK, 100], [DIVINE_RANGING_4, 5], [RANGING_POTION_4, 5]]);
    const { result } = packed(inventoryOf(['Ranging potion(4)', 'Shark']), bank, { variant: { combatClass: 'ranged' } });

    expect(drawn(result).filter((name) => /rang/i.test(name))).toEqual(['Ranging potion(4)']);
  });

  it('packs what the Slayer table asks to be carried, and the potion against dragonfire', () => {
    const required = {
      inventory: [{ kind: 'inventory', reminder: false, conditional: false, row: { strength: 'required', autoKill: 'gargoyle' }, item: { id: ROCK_HAMMER, have: 1 }, ids: [ROCK_HAMMER], against: 'Gargoyles' }],
      twoWay: { kind: 'twoWay', conditional: false, potion: { id: EXTENDED_SUPER_ANTIFIRE_4, have: 4, cls: 'superAntifire' } },
    };
    const bank = holding([[SHARK, 100], [ROCK_HAMMER, 1], [EXTENDED_SUPER_ANTIFIRE_4, 4]]);
    const { result, check } = packed(inventoryOf(['Shark']), bank, { required });

    expect(drawn(result).slice(0, 3)).toEqual(['Shark', 'Rock hammer', 'Extended super antifire']);
    expect(result.cells[1].reason).toEqual(reason('TRIP_SLOT', { what: 'required', why: 'free', against: 'Gargoyles' }));
    expect(check()).toEqual([]);
  });

  it('makes room for what is needed in the last slot of food of a full bag', () => {
    const required = {
      inventory: [{ kind: 'inventory', reminder: false, conditional: false, row: { strength: 'required', autoKill: 'gargoyle' }, item: { id: ROCK_HAMMER, have: 1 }, ids: [ROCK_HAMMER], against: 'Gargoyles' }],
      twoWay: null,
    };
    const { result, check } = packed(inventoryOf(times(28, 'Shark')), holding([[SHARK, 100], [ROCK_HAMMER, 1]]), { required });

    expect(drawn(result)).toEqual([...times(27, 'Shark'), 'Rock hammer']);
    expect(result.cells[27]).toMatchObject({ raw: 'Shark', reason: reason('TRIP_SLOT', { what: 'required', why: 'room', item: 'Shark', against: 'Gargoyles' }) });
    expect(check()).toEqual([]);
  });

  it('takes no tablet deep in the Wilderness, where it does not work', () => {
    const bank = holding([[SHARK, 100], [TELEPORT_TO_HOUSE, 5]]);
    const deep = packed(inventoryOf(['Shark']), bank, { more: { activity: { wilderness: { zone: 'in', minLevel: 30, maxLevel: 40 } } } });
    expect(drawn(deep.result)).not.toContain('Teleport to house (tablet)');

    const shallow = packed(inventoryOf(['Shark']), bank, { more: { activity: { wilderness: { zone: 'in', minLevel: 1, maxLevel: 15 } } } });
    expect(drawn(shallow.result)[27]).toBe('Teleport to house (tablet)');
  });

  it('takes no tablet into the Theatre of Blood, which no player may teleport out of', () => {
    // Theatre of Blood/Strategies: "players are not allowed to teleport out of the Theatre of Blood".
    const bank = holding([[SHARK, 100], [TELEPORT_TO_HOUSE, 5]]);
    for (const id of ['boss:theatre-of-blood', 'boss:theatre-of-blood-hard-mode']) {
      const { result, check } = packed(inventoryOf(['Shark']), bank, { more: { activity: { id } } });
      expect(drawn(result), id).toEqual(times(28, 'Shark'));
      expect(check(), id).toEqual([]);
    }
    // The Tombs of Amascut, which the page names as unlike it, keeps its tablet.
    expect(drawn(packed(inventoryOf(['Shark']), bank, { more: { activity: { id: 'boss:tombs-of-amascut' } } }).result)[27]).toBe('Teleport to house (tablet)');
  });
});

describe('packTrip: stand-ins and methods', () => {
  it('lets a boost that stands in for the wiki’s fill two slots at most; the wiki’s own stays as the wiki packs it', () => {
    const written = [...times(4, 'Divine ranging potion(4)'), 'Shark'];
    const standIn = packed(inventoryOf(written), holding([[SHARK, 100], [RANGING_POTION_4, 10], [SUPER_RESTORE_4, 50]]));
    expect(drawn(standIn.result).slice(0, 5)).toEqual(['Ranging potion', 'Ranging potion', 'Super restore', 'Super restore', 'Shark']);
    expect(standIn.result.cells[2]).toMatchObject({ raw: 'Divine ranging potion(4)', reason: reason('TRIP_SLOT', { what: 'restore', why: 'stand', item: 'Divine ranging potion(4)' }) });
    expect(standIn.check()).toEqual([]);

    const own = packed(inventoryOf(written), holding([[SHARK, 100], [DIVINE_RANGING_4, 10], [SUPER_RESTORE_4, 50]]));
    expect(drawn(own.result).slice(0, 4)).toEqual(times(4, 'Divine ranging potion(4)'));
  });

  it('packs a plain trip where the bank lacks the item of a method, and says what the method needs', () => {
    const written = [...times(6, 'Zamorak brew(4)'), 'Shark'];
    const bank = holding([[SHARK, 100], [DIVINE_SUPER_COMBAT_4, 30], [SUPER_RESTORE_4, 50]]);
    const { result, check } = packed(inventoryOf(written), bank);

    expect(result.trip.lines[0]).toEqual(reason('TRIP_METHOD', { item: 'Zamorak brew' }));
    expect(drawn(result).filter((name) => name === 'Divine super combat potion')).toEqual([]);
    expect(result.cells[0]).toMatchObject({ raw: 'Zamorak brew(4)', status: 'trip', reason: reason('TRIP_SLOT', { what: 'restore', why: 'method', item: 'Zamorak brew' }) });
    expect(result.notFound.map((entry) => entry.raw)).toContain('Zamorak brew(4)');
    expect(check()).toEqual([]);
  });

  it('takes a raw food for no method: it is cooked into what heals (moss lizards are caught and cooked at the Moons of Peril)', () => {
    const written = [...times(6, 'Raw shark'), 'Shark'];
    const { result, check } = packed(inventoryOf(written), holding([[SHARK, 100], [SUPER_RESTORE_4, 50]]));

    expect(result.trip.lines.map((line) => line.code)).not.toContain('TRIP_METHOD');
    expect(result.notFound.map((entry) => entry.raw)).toContain('Raw shark');
    // Its slots are free ones the bank has nothing for, packed as a plain trip.
    expect(result.cells.slice(0, 6).map((cell) => [cell.status, cell.reason.params.why])).toEqual(times(6, ['trip', 'none']));
    expect(check()).toEqual([]);
  });

  it('keeps the method where the bank has its item', () => {
    const written = [...times(6, 'Zamorak brew(4)'), 'Shark'];
    const { result } = packed(inventoryOf(written), holding([[SHARK, 100], [2450, 10]]));

    expect(drawn(result).slice(0, 6)).toEqual(times(6, 'Zamorak brew(4)'));
    expect(result.trip.lines.map((line) => line.code)).not.toContain('TRIP_METHOD');
  });
});

describe('packTrip: what the player cannot or may not take', () => {
  it('packs nothing the user marked as something they cannot use: the next restore, food, boost and way out', () => {
    const DIVINE_MAGIC_4 = 23745;
    const marked = [SUPER_RESTORE_4, MANTA_RAY, IMBUED_HEART, TELEPORT_TO_HOUSE];
    const held = [[SHARK, 100], [MANTA_RAY, 100], [SUPER_RESTORE_4, 50], [PRAYER_POTION_4, 50], [IMBUED_HEART, 1], [DIVINE_MAGIC_4, 5], [TELEPORT_TO_HOUSE, 5]];
    const { result, check } = packed(inventoryOf(['Shark']), holding(held, { manual: { unusable: marked } }), { variant: { combatClass: 'magic' } });

    const names = drawn(result);
    expect(names.filter((name) => ['Super restore', 'Manta ray', 'Imbued heart', 'Teleport to house (tablet)'].includes(name))).toEqual([]);
    expect(names[1]).toBe('Divine magic potion');
    expect(names.filter((name) => name === 'Prayer potion')).toHaveLength(9);
    expect(names.filter((name) => name === 'Shark')).toHaveLength(18);
    expect(check()).toEqual([]);
  });

  it('tries the next boost where the first costs more to lose than the Wilderness limit', () => {
    const bank = holding([[SHARK, 100], [SUPER_RESTORE_4, 50], [IMBUED_HEART, 1], [MAGIC_POTION_4, 20]]);
    const wilderness = { activity: { wilderness: { zone: 'in', minLevel: 1, maxLevel: 15 } }, risk: { zone: 'in', kept: 3, limit: 25000, on: true } };
    const { result, check } = packed(inventoryOf(['Shark']), bank, { variant: { combatClass: 'magic' }, more: wilderness });

    expect(drawn(result)[1]).toBe('Magic potion');
    expect(drawn(result)).not.toContain('Imbued heart');
    expect(result.trip.lines).toContainEqual(reason('TRIP_LIMIT', { item: 'Imbued heart', limit: 25000 }));
    expect(check()).toEqual([]);
  });
});

describe('packTrip: its own entry point', () => {
  it('answers null where the setup packs no trip', () => {
    const ctx = contextFor(holding([[SHARK, 10]]));
    expect(packTrip(ctx, { activity: { kind: 'boss', skilling: true } }, { grid: { cells: [] }, cells: times(28, null), takenOf: () => null, leftOf: () => 0 })).toBeNull();
  });
});

// checkInventory() holds the trip to the rulings by itself: each case breaks one rule of a sound result.
describe('checkInventory: the full trip', () => {
  const bank = () => holding([[SHARK, 50], [MANTA_RAY, 40], [SUPER_RESTORE_4, 20], [TELEPORT_TO_HOUSE, 5]]);
  const sound = () => packed(inventoryOf(times(4, 'Shark')), bank());
  const tripCell = (result, name) => result.cells.find((cell) => cell?.status === 'trip' && cell.chosen.wikiName === name);

  it('finds a slot left free while the bank has food or restores', () => {
    const { result, check } = sound();
    result.cells[20] = null;
    expect(check()).toEqual(expect.arrayContaining(['slot 21: the slot is free, and the bank has food left']));
  });

  it('finds more of an item than the bank holds, what the setup wears counted', () => {
    const { result, check } = packed(inventoryOf(['Shark']), holding([[SHARK, 100], [SUPER_RESTORE_4, 9]]));
    const restore = tripCell(result, 'Super restore');
    for (const at of [20, 21]) result.cells[at] = { ...restore };
    expect(check()).toEqual(expect.arrayContaining(['held: the setup holds 11 of Super restore, and 9 are in the bank']));
  });

  it('counts a cell of the wiki’s own item by every id its name stands for, as the cell does', () => {
    // The bank holds its coins under 617, the item "Coins" of the page Coins (Shilo Village).
    const COINS_617 = 617;
    const { result, check } = packed(inventoryOf(['Coins', 'Shark']), holding([[SHARK, 100], [SUPER_RESTORE_4, 50], [COINS_617, 1000]]));
    expect(drawn(result)[0]).toBe('Coins');
    expect(check()).toEqual([]);
  });

  it('finds a third slot of a boost that stands in', () => {
    const { result, check } = packed(inventoryOf([...times(4, 'Divine ranging potion(4)'), 'Shark']), holding([[SHARK, 100], [RANGING_POTION_4, 10], [SUPER_RESTORE_4, 50]]));
    result.cells[2] = { ...result.cells[1], raw: 'Divine ranging potion(4)' };
    expect(check()).toEqual(expect.arrayContaining(["grid: 3 slots of rangedBoost stand in for the wiki's, two at most"]));
  });

  it('finds food packed where the share asks for more restores, and restores where it asks for fewer', () => {
    const fewer = sound();
    const food = tripCell(fewer.result, 'Manta ray');
    fewer.result.cells[4] = { ...food };
    expect(fewer.check()).toEqual(expect.arrayContaining(['trip: 8 prayer restores of 27 supplies, and the share asks for 9']));

    const more = sound();
    more.result.cells[20] = { ...tripCell(more.result, 'Super restore') };
    expect(more.check()).toEqual(expect.arrayContaining(['trip: 10 prayer restores of 27 supplies, and the share asks for 9']));
  });

  it('finds what the Slayer table asks to be carried left out', () => {
    const required = {
      inventory: [{ kind: 'inventory', reminder: false, conditional: false, row: { strength: 'required', autoKill: 'gargoyle' }, item: { id: ROCK_HAMMER, have: 1 }, ids: [ROCK_HAMMER], against: 'Gargoyles' }],
      twoWay: null,
    };
    const { result, check } = packed(inventoryOf(['Shark']), holding([[SHARK, 100], [ROCK_HAMMER, 1]]), { required });
    result.cells[1] = { ...result.cells[2] };
    expect(check()).toEqual(expect.arrayContaining(['trip: Rock hammer is needed against Gargoyles, and is not packed']));
  });

  it('finds food a skilling setup packs', () => {
    const { result } = packed(inventoryOf(['Shark']), holding([[SHARK, 100]]));
    const ctx = contextFor(holding([[SHARK, 100]]));
    const anActivity = { ...inventoryOf(['Shark']), skilling: true };
    const call = callFor(anActivity, anActivity.variants[0]);
    expect(checkInventory(result, anActivity.variants[0].inventories[0], ctx, call, 'bank', { trip: true })).toEqual(expect.arrayContaining(['slot 2: food in an inventory of a skilling setup']));
  });

  it('finds the bag packed out of order, and a line that does not count the slots', () => {
    const { result, check } = sound();
    [result.cells[4], result.cells[26]] = [result.cells[26], result.cells[4]];
    result.trip.lines[0] = reason('TRIP_FILLED', { n: 23, items: ['9 Super restore', '14 Manta ray'] });
    expect(check()).toEqual(expect.arrayContaining([
      'slot 6: restore is packed after food',
      'trip: 24 slots are packed, and the line says 23',
    ]));
  });

  it('finds an item packed that the user marked as something they cannot use', () => {
    const { result } = sound();
    const ctx = contextFor(holding([[SHARK, 50], [MANTA_RAY, 40], [SUPER_RESTORE_4, 20], [TELEPORT_TO_HOUSE, 5]], { manual: { unusable: [MANTA_RAY] } }));
    const anActivity = inventoryOf(times(4, 'Shark'));
    const call = callFor(anActivity, anActivity.variants[0]);
    const at = result.cells.findIndex((cell) => cell?.status === 'trip' && cell.chosen.wikiName === 'Manta ray');
    expect(checkInventory(result, anActivity.variants[0].inventories[0], ctx, call, 'bank', { trip: true })).toEqual(expect.arrayContaining([
      `slot ${at + 1}: the trip packs Manta ray, which the user marked as something they cannot use`,
    ]));
  });

  it('finds a slot of the trip where none was asked for', () => {
    const { result } = sound();
    const ctx = contextFor(bank());
    const anActivity = inventoryOf(times(4, 'Shark'));
    const call = callFor(anActivity, anActivity.variants[0]);
    expect(checkInventory(result, anActivity.variants[0].inventories[0], ctx, call, 'bank')).toEqual(expect.arrayContaining([
      'slot 5: a slot of the trip where no trip was asked for',
      'trip: a trip where none was asked for',
    ]));
  });
});
