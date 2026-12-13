// The set that goes with the weapon in hand: crystal armour with a Bow of Faerdhinen or a crystal bow,
// obsidian armour with the weapons of the TzHaar. Such a set has a companion in the sets table, and is worth
// nothing with another weapon; with it, it is worth more than stronger armour. A list of the wiki that names
// the bow does not always name the armour (the rooms of the Tombs of Amascut name no armour at all), and a
// fill knows nothing of a set, so the walk of a setup asks here when it has its weapon (select.js).
//
// The set is worn
//   - where the wiki's lists leave all its slots open: the bank holds nothing they name there;
//   - where the note on the weapon asks for it ("Only with a full set of crystal armour"), before what the
//     lists place higher: that is there for the weapons of the higher rows;
//   - and, as every set, where the lists are covered better with it. A slot they leave open counts for
//     neither: at the Grotesque Guardians the list names the body, the legs and a Slayer helmet (i), and off
//     task the helm comes from the bank.
// It is worn only whole, but for crystal armour: there each piece has its bonus, and on a task the Slayer
// helmet stays with the body and the legs, as the wiki's lists have it.
//
// Everything here reads the slots of a walk; nothing is picked.

// "Each crystal armour piece has a bonus effect when equipped" (wiki, Crystal equipment).
const PER_PIECE = ['crystal'];
const listOf = (value) => (Array.isArray(value) ? value : []);

// Whether the set counts piece by piece, so that task headgear may stand for its helm.
export const isPerPiece = (set) => PER_PIECE.includes(set?.id);

// Whether the wiki's list gave a slot nothing: it holds a fill, or it is empty for want of an item. What the
// wiki leaves empty on purpose, and what stands there for a set or a row of required items, is not open.
export const isOpenSlot = ({ pick, reason: why }) => (pick === null ? why.code === 'KEEP_EMPTY' && !['wikiNone', 'twoHanded'].includes(why.params.why) : why.code === 'FILL_STAT');

// sets: the sets of the sets table that have a companion. family: the ids of the weapon in hand and its
// versions. → the set the weapon is the companion of, or null.
export const setOfWeapon = (sets, family) => sets.find(({ companion }) => listOf(family).some((id) => companion.ids.includes(id))) ?? null;

// set: what setOfWeapon() answered. slots: { [slot]: SlotBank } of a walk without the set.
// isLocked(slot): a row of required items has the slot. isHeadgear(id): the id is task headgear, which a walk
// wears on its task alone. → the slots the pieces take, or null where the set cannot be worn here.
export function slotsForSet(set, slots, { isLocked, isHeadgear }) {
  const taken = set.pieces.map(({ slot }) => slot);
  const others = taken.filter((slot) => isLocked(slot) || (slots[slot].pick !== null && isHeadgear(slots[slot].pick.ownedId)));
  if (others.length === 0) return taken;
  return isPerPiece(set) && others.length < taken.length ? taken.filter((slot) => !others.includes(slot)) : null;
}

// taken: what slotsForSet() answered. isAsked: the note on the weapon asks for the set. isNamed(slot): the
// slot's list names a piece that is held. better: the lists are covered better with the set than without.
// → whether the set is worn.
export function wearsSetOfWeapon(slots, taken, { isAsked, isNamed, better }) {
  if (isAsked || taken.every((slot) => isOpenSlot(slots[slot]))) return true;
  return better && taken.every((slot) => isNamed(slot) || isOpenSlot(slots[slot]));
}

// ctx: the SetupContext. slots: the SlotBank of each worn slot of a setup. → [{ slot, name, what }]: the pieces
// that are worn for a set though no list names them, where the setup does not wear that set: its weapon is
// not in hand, or a slot holds neither a piece nor, for a set that counts piece by piece, task headgear.
// checkSetup() asks it, and reads the sets table for itself.
export function piecesWithoutSet({ index, conditionIndex }, slots) {
  const idsIn = (slot) => listOf(slots[slot]?.pick ? index.family(slots[slot].pick.ownedId) : []);
  return Object.entries(slots).filter(([, { pick, reason: why }]) => pick && pick.wikiRow === null && why?.code === 'SET_PIECE').flatMap(([slot, { pick, reason: why }]) => {
    const set = Object.values(conditionIndex.allSets).find(({ label }) => label === why.params.set);
    const inHand = listOf(set?.companion?.ids).some((id) => idsIn('weapon').includes(id));
    const without = listOf(set?.pieces).filter((piece) => !listOf(piece.ids).some((id) => idsIn(piece.slot).includes(id))
      && !(isPerPiece(set) && idsIn(piece.slot).some((id) => conditionIndex.isTaskHeadgear(id))));
    const what = [...(inHand ? [] : ['the weapon in hand is none it goes with']), ...without.map((piece) => `${piece.slot} holds no piece of it`)];
    return what.map((each) => ({ slot, what: `${pick.name} is worn for the ${why.params.set} set, which no list of the setup names, and ${each}` }));
  });
}
