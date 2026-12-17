// Pure similarity foundation for the boss mechanics catalogue (B6.1).
// Operates only on a passed-in view object: no file reads, no data imports.
//
// Core invariant: POSITIVE PRESENCE ONLY. A token is emitted only for an
// explicit positive claim (true / non-empty string / array element). false,
// null, undefined, "" and [] emit nothing, so two bosses that merely share
// absence never look alike. (Extends traits.js: an unset axis makes no claim.)

// Mechanic axes describe how a fight is played; they must each outweigh every
// category axis (where / what it drops), which are only weak context.
const MECHANIC_WEIGHT = 3
const CATEGORY_WEIGHT = 1

export const WEIGHTS = Object.freeze({
  // MECHANIC (high)
  style: MECHANIC_WEIGHT,
  social: MECHANIC_WEIGHT,
  prayerSwitching: MECHANIC_WEIGHT,
  prayerStyles: MECHANIC_WEIGHT,
  complexity: MECHANIC_WEIGHT,
  movement: MECHANIC_WEIGHT,
  positioning: MECHANIC_WEIGHT,
  specialAttacks: MECHANIC_WEIGHT,
  gearSwitching: MECHANIC_WEIGHT,
  length: MECHANIC_WEIGHT,
  // CATEGORY (low)
  wilderness: CATEGORY_WEIGHT,
  rewardGp: CATEGORY_WEIGHT,
  rewardExtra: CATEGORY_WEIGHT,
  slayerTask: CATEGORY_WEIGHT,
})

const BOOLEAN_AXES = [
  'prayerSwitching', 'specialAttacks', 'gearSwitching',
  'rewardGp', 'slayerTask', 'wilderness',
]
const ENUM_AXES = ['style', 'social', 'length', 'complexity', 'movement', 'positioning']
// axis -> token prefix (stable, singular)
const ARRAY_AXES = { prayerStyles: 'prayerStyle', rewardExtra: 'rewardExtra' }

function add(map, token, axis) {
  const w = WEIGHTS[axis]
  if (Number.isFinite(w) && w > 0) map.set(token, w)
}

export function featuresOf(view) {
  const out = new Map()
  if (!view || typeof view !== 'object') return out
  for (const axis of BOOLEAN_AXES) {
    if (view[axis] === true) add(out, axis, axis)
  }
  for (const axis of ENUM_AXES) {
    const v = view[axis]
    if (typeof v === 'string' && v !== '') add(out, `${axis}:${v}`, axis)
  }
  for (const [axis, prefix] of Object.entries(ARRAY_AXES)) {
    const arr = view[axis]
    if (!Array.isArray(arr)) continue
    for (const el of arr) {
      if (typeof el === 'string' && el !== '') add(out, `${prefix}:${el}`, axis)
    }
  }
  return out
}

// Sum of weights of tokens present in BOTH maps (each counted once).
export function sharedWeight(aFeatures, bFeatures) {
  if (!aFeatures || !bFeatures) return 0
  let sum = 0
  for (const [token, w] of aFeatures) {
    if (bFeatures.has(token)) sum += w
  }
  return sum
}
