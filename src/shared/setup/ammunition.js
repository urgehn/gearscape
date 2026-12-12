// What the bank holds for a weapon to fire, and whether a weapon can fight with what the bank holds.
//
// A weapon without ammunition is an empty hand: it is worn only where the bank has no other weapon that is
// ready, and then it says what it lacks (pickWeapon() of select.js; the inventories do the same, takeover.js).
// What it fires is the strongest stack of the bank that it can fire. The wiki's list comes first, as for every
// slot, but plain ammunition of the list gives way to a stronger stack the list does not name: such a list
// counts what a player is likely to have, and arrows differ in nothing but their strength. Enchanted bolts are
// chosen for what they do beside it, and stay. Bolts with the tip of a gem that is not enchanted are no
// ammunition yet: an Onyx bolt costs about a hundred times a Runite bolt for 5 more strength, and none of the
// wiki's lists names such a bolt. They are fired where the bank holds nothing else.
//
// What a Dizana's quiver is loaded with is in no synced container. Who has one may well have the arrows in it,
// so there the weapon of the list stands (mayHoldAmmo()), and still says that none were found.

import { ammoFits, ammoTierKnown, weaponFacts } from './weapons.js';

// Ammunition that differs from the next in its strength alone. Broad bolts are plain here: where only they
// harm the monster a row of required items asks for them (required.js).
const PLAIN = /^(?:bronze|blurite|iron|steel|black|mithril|adamant|rune|runite|amethyst|dragon|broad|amethyst broad) (?:arrow|bolts?|javelin)$/i;

const TIPPED = /^(?:opal|jade|pearl|topaz|sapphire|emerald|ruby|diamond|dragonstone|onyx) (?:dragon )?bolts$/i;

// name: of a stack. Whether it is a bolt with a gem's tip that was not enchanted.
export const isOnlyTipped = (name) => TIPPED.test(name);

const strengthOf = (row) => (Number.isFinite(row?.bonuses?.ranged_str) ? row.bonuses.ranged_str : 0);

// ctx: the SetupContext. weaponRow: the equipment row of a weapon. → [held id]: the stacks of the bank it can
// fire, the strongest first; [] for a weapon that fires nothing of the ammunition slot.
export function stacksFor({ index, ownership }, weaponRow) {
  const held = ownership.inSlot('ammo')
    .filter((id) => ownership.qty(id) > 0 && !ownership.marked(id) && index.versionClass(id) !== 'broken' && ammoFits(index.equipmentFor(id), weaponRow))
    .sort((a, b) => strengthOf(index.equipmentFor(b)) - strengthOf(index.equipmentFor(a)) || a - b);
  const made = held.filter((id) => !isOnlyTipped(index.nameOf(id)));
  return made.length > 0 ? made : held;
}

// id: a held weapon. → what it is not ready for: 'charges', or 'ammo' where the bank holds nothing it fires;
// null where it is ready.
export function lacksOf(ctx, id) {
  if (ctx.index.versionClass(id) === 'uncharged') return 'charges';
  const row = ctx.index.equipmentFor(id);
  return row === null || weaponFacts(row).takes === null || stacksFor(ctx, row).length > 0 ? null : 'ammo';
}

// Whether the account has a quiver that holds ammunition of its own.
export const mayHoldAmmo = ({ index, ownership }) => ownership.inSlot('cape').some((id) => ownership.qty(id) > 0 && /\bdizana's\b/i.test(index.nameOf(id)));

// pickId: the held ammunition the list gave. weaponRow: the weapon in hand. mayTake(id): whether a held stack
// may take its place. → { id, value, than } of the strongest stack that is stronger than it, with the ranged
// strength of the two; null where there is none, or the pick is worn for more than its strength.
export function strongerStack(ctx, pickId, weaponRow, mayTake) {
  const { index } = ctx;
  if (!PLAIN.test(index.nameOf(pickId))) return null;
  const than = strengthOf(index.equipmentFor(pickId));
  const id = stacksFor(ctx, weaponRow).find((each) => each !== pickId && ammoTierKnown(index.equipmentFor(each), weaponRow) && mayTake(each));
  const value = id === undefined ? 0 : strengthOf(index.equipmentFor(id));
  return value > than ? { id, value, than } : null;
}
