// What the wiki's lists say of an item and of the one worn in its place (src/shared/upgrades/order.js).
// The weapon order is the wiki's own, of the fixtures; the order of the necks is counted over lists
// written by hand.
import { describe, expect, it } from 'vitest';
import { listIdsOfName } from '../../../src/shared/items/wikiIndex.js';
import { buildGearOrder } from '../../../src/shared/setup/better.js';
import { losesTo, placed } from '../../../src/shared/upgrades/order.js';
import { contextFor, groups, index } from '../setup/data.js';

const WHIP = 4151;
const SCIMITAR = 4587;
const FURY = 6585;
const GLORY = 1704;
const STRENGTH = 1725;
const TORTURE = 19553;

const cell = (name) => `[[File:${name}.png|link=${name}]] [[${name}]]`;
// One list of necks, the best first.
const necks = (...names) => ({ slots: { neck: names.map(cell) } });
const orderOf = (...lists) => buildGearOrder(lists, (name, slot) => listIdsOfName(index(), groups(), name, slot));

describe('upgrades: what the lists of the wiki say of two items', () => {
  // Two of the three place the Amulet of strength above the glory, one places it below.
  const gearOrder = orderOf(
    necks('Amulet of fury', 'Amulet of strength', 'Amulet of glory'),
    necks('Amulet of strength', 'Amulet of glory'),
    necks('Amulet of glory', 'Amulet of strength'),
  );

  it('reads the order of the weapons for a weapon and the order of the gear for every other slot', () => {
    const ctx = contextFor(null, { gearOrder });

    expect(placed(ctx, 'neck', STRENGTH, GLORY)).toEqual({ shared: 3, aAbove: 2, bAbove: 1 });
    expect(placed(ctx, 'weapon', WHIP, SCIMITAR)).toEqual(ctx.weaponOrder.compare(WHIP, SCIMITAR));
    expect(placed(ctx, 'weapon', WHIP, SCIMITAR).aAbove).toBeGreaterThan(0);
  });

  it('an item loses to the one worn where more lists place that one above it than below it', () => {
    const ctx = contextFor(null, { gearOrder });

    expect(losesTo(ctx, 'neck', GLORY, STRENGTH)).toBe(true);
    expect(losesTo(ctx, 'neck', STRENGTH, GLORY)).toBe(false);
    expect(losesTo(ctx, 'weapon', SCIMITAR, WHIP)).toBe(true);
    expect(losesTo(ctx, 'weapon', WHIP, SCIMITAR)).toBe(false);
  });

  it('of two items that no list names together, or that the lists place as often either way, neither loses', () => {
    const ctx = contextFor(null, { gearOrder: orderOf(necks('Amulet of fury', 'Amulet of glory'), necks('Amulet of glory', 'Amulet of fury')) });

    expect(placed(ctx, 'neck', TORTURE, FURY)).toEqual({ shared: 0, aAbove: 0, bAbove: 0 });
    expect(losesTo(ctx, 'neck', TORTURE, FURY)).toBe(false);
    expect(losesTo(ctx, 'neck', FURY, GLORY)).toBe(false);
    expect(losesTo(ctx, 'neck', GLORY, FURY)).toBe(false);
  });

  it('without an order nothing is said of two items', () => {
    const ctx = contextFor(null, { weaponOrder: null, gearOrder: null });

    expect(placed(ctx, 'neck', GLORY, STRENGTH)).toEqual({ shared: 0, aAbove: 0, bAbove: 0 });
    expect(losesTo(ctx, 'weapon', SCIMITAR, WHIP)).toBe(false);
  });
});
