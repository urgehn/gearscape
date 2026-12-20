// The curated "rune pouch purpose" note for a boss: which spellbook the pouch's spells belong to
// and what they are for, shown by the setup near the prayer so the player knows which book to be on
// before the fight. The notes now live in the richer data/magic-usage.json (the single source for
// the Magic & Rune pouch guide); this module derives the small { spellbook, purpose } shape the
// existing setup view already consumes, so nothing downstream had to change. A boss the data does
// not pin to a spellbook (no standalone `spellbook` and `purpose`) is simply absent, and the setup
// then shows nothing. It never guesses a spellbook from the runes in the pouch, because the same
// runes (blood, death, …) serve several spellbooks.
//
// Most of these are a utility pouch while the boss is fought in melee or ranged — thralls on the
// Arceuus book add damage — not a magic attacking style. A few (the Leviathan, Abyssal Sire, K'ril
// Tsutsaroth) cast an Ancient spell as part of the fight.

import magicUsage from '../data/magic-usage.json';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';

// The spellbooks a note may name. A note's spellbook is always one of these.
export const SPELLBOOKS = Object.freeze(['Standard', 'Ancient', 'Lunar', 'Arceuus']);

// The { spellbook, purpose } notes, derived from the magic-usage setups that carry both a standalone
// spellbook and a preserved purpose string (the migrated legacy notes). Frozen so a caller cannot
// mutate the table.
const frozen = Object.freeze(
  Object.fromEntries(
    Object.entries(isObject(magicUsage?.setups) ? magicUsage.setups : {})
      .filter(([, entry]) => isObject(entry) && isObject(entry.spellbook) && isText(entry.spellbook.value) && isText(entry.purpose))
      .map(([key, entry]) => [key, Object.freeze({ spellbook: entry.spellbook.value, purpose: entry.purpose })]),
  ),
);

// The pouch note for a boss key (e.g. 'vardorvis'), or null where none is curated or the key is not
// a string. The key is the boss key the engine already uses (bossKeyOf); a non-boss activity has
// none, so it gets null.
export function pouchNoteOf(bossKey) {
  if (typeof bossKey !== 'string') return null;
  return frozen[bossKey] ?? null;
}
