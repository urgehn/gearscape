// The curated "rune pouch purpose" note for a boss: which spellbook the pouch's spells belong to
// and what they are for, shown by the setup near the prayer so the player knows which book to be on
// before the fight. It is a small hand-curated table (data/pouch-notes.json), taken from each boss's
// wiki strategy page; a boss the wiki does not pin to a spellbook is simply absent, and the setup
// then shows nothing. It never guesses a spellbook from the runes in the pouch, because the same
// runes (blood, death, …) serve several spellbooks.
//
// Most of these are a utility pouch while the boss is fought in melee or ranged — thralls on the
// Arceuus book add damage, Death Charge feeds special attacks — not a magic attacking style. A few
// (the Leviathan, Abyssal Sire, K'ril Tsutsaroth) cast an Ancient spell as part of the fight.

import notes from '../data/pouch-notes.json';

// The spellbooks a note may name. A note's spellbook is always one of these.
export const SPELLBOOKS = Object.freeze(['Standard', 'Ancient', 'Lunar', 'Arceuus']);

const frozen = Object.freeze(
  Object.fromEntries(Object.entries(notes).map(([key, value]) => [key, Object.freeze({ ...value })])),
);

// The pouch note for a boss key (e.g. 'vardorvis'), or null where none is curated or the key is not
// a string. The key is the boss key the engine already uses (bossKeyOf); a non-boss activity has
// none, so it gets null.
export function pouchNoteOf(bossKey) {
  if (typeof bossKey !== 'string') return null;
  return frozen[bossKey] ?? null;
}
