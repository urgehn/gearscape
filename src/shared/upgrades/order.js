// What the wiki's lists say of an item the account has not and of the one it wears in its place
// (the stage 3b part 2 plan, 6.1). The two orders are counted once over every gear table of the wiki:
// the weapons by buildWeaponOrder() of fill.js, the other worn slots by buildGearOrder() of better.js.
//
// The Upgrades page asks them only where the item worn now stands on no row of the list at hand. A list
// that names an item and not another says nothing of the other: no melee list names Ava's attractor, and a
// Fire cape is still the better cape there. So the two may never have met in a list, and the item passes.
// What the lists must not say is the opposite: at the Mimic the list names an Amulet of glory and no Amulet
// of strength, and 24 of the 40 lists that place the two place the strength higher.

const NOT_NAMED = Object.freeze({ shared: 0, aAbove: 0, bAbove: 0 });

// ctx: the SetupContext. slot: the worn slot of both. aId, bId: item ids. → { shared, aAbove, bAbove }: how
// many lists name both, and in how many of them each stands above the other.
export function placed(ctx, slot, aId, bId) {
  if (slot === 'weapon') return ctx.weaponOrder?.compare(aId, bId) ?? NOT_NAMED;
  return ctx.gearOrder?.compare(slot, aId, bId) ?? NOT_NAMED;
}

// → whether the wiki places the item worn now above the other one more often than below it.
export function losesTo(ctx, slot, id, wornId) {
  const { aAbove, bAbove } = placed(ctx, slot, id, wornId);
  return bAbove > aAbove;
}
