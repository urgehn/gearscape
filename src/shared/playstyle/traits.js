// Honest, bounded boss trait tags for the Personal Playstyle Advisor, authored in GearScape's own
// words as an `estimate` — the same provenance milestones.json uses for its own tags, never copied
// from the wiki. The rule here is restraint: a tag is authored only where the community method is
// unambiguous. An axis left unset makes NO claim and gives a recommendation no boost; a fluently
// wrong tag ("this boss suits a magic player") is worse than silence, so most bosses carry nothing.
//
// Axes (all optional): style ∈ {melee,ranged,magic,mixed}, social ∈ {solo,group,either},
// length ∈ {short,long}, reward ⊆ {gp,uniques,pet,progression}.
//
// `wilderness` is deliberately NOT authored here. It is a fact, read from the boss row at ranking
// time (boss-keys.json → readiness row), so it is never guessed and never drifts from the source.
//
// A tag renders to the player only in the `guess` register, with hedged copy ("usually done with…"),
// never as a fact about the player or the account.

export const BOSS_TRAITS = Object.freeze({
  // Team content: the three raids and their harder variants, plus the bosses built for a group.
  // "group" here means the standard way in is with other players, not that it cannot be soloed.
  'chambers-of-xeric': { social: 'group' },
  'chambers-of-xeric-challenge-mode': { social: 'group' },
  'theatre-of-blood': { social: 'group' },
  'theatre-of-blood-hard-mode': { social: 'group' },
  'tombs-of-amascut': { social: 'group' },
  'tombs-of-amascut-expert-mode': { social: 'group' },
  'nex': { social: 'group' },
  'the-royal-titans': { social: 'group' },

  // Combat style, authored only where one method is the near-universal standard. "mixed" means the
  // fight itself demands two styles (phase/rotation switching), not that opinions differ.
  'kraken': { style: 'magic' },
  'zulrah': { style: 'mixed' },
  'alchemical-hydra': { style: 'mixed' },
  'vorkath': { style: 'ranged' },
  'tztok-jad': { style: 'ranged' },
  'tzkal-zuk': { style: 'ranged' },
});

// The authored traits for a boss key, or an empty object when none are authored (the common case).
// The caller merges in the boss row's `wilderness` fact separately.
export function traitsOf(key) {
  return BOSS_TRAITS[key] ?? {};
}

// Narrow, auditable manual↔catalogue overrides. An entry declares an INTENTIONAL disagreement:
// the manual value stays authoritative, and the recorded catalogue value + reason make it auditable.
// Shape: { [bossKey]: { [axis]: { manual, catalogue, reason } } }. Empty today (no disagreements).
// findTraitConflicts (catalogueTraits.js) fails CI on an undocumented conflict, a stale entry
// (no longer disagrees) or a mismatched entry (recorded values no longer match the data).
export const TRAIT_OVERRIDES = Object.freeze({});
