// Combat level from the seven combat skill levels.
//
//   base   = 0.25  * (defence + hitpoints + floor(prayer / 2))
//   melee  = 0.325 * (attack + strength)
//   ranged = 0.325 * floor(ranged * 1.5)
//   magic  = 0.325 * floor(magic * 1.5)
//   level  = floor(base + max(melee, ranged, magic))

const COMBAT_SKILLS = ['attack', 'strength', 'defence', 'hitpoints', 'prayer', 'ranged', 'magic'];

export function combatLevel(levels) {
  if (!levels) return null;
  for (const skill of COMBAT_SKILLS) {
    // A missing level is unknown. Guessing 1 for it would show a wrong combat level.
    if (typeof levels[skill] !== 'number' || Number.isNaN(levels[skill])) return null;
  }
  const { attack, strength, defence, hitpoints, prayer, ranged, magic } = levels;
  const base = defence + hitpoints + Math.floor(prayer / 2);
  const style = Math.max(
    attack + strength,
    Math.floor((ranged * 3) / 2),
    Math.floor((magic * 3) / 2),
  );
  // 0.25 = 10/40 and 0.325 = 13/40. Working in fortieths keeps the sum in whole numbers, so
  // the final floor cannot be thrown off by floating-point error.
  return Math.floor((10 * base + 13 * style) / 40);
}
