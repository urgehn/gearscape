// B7.5 Mechanics Similarity Engine — which other bosses may feel mechanically familiar.
//
// A pure, offline, deterministic read-model. No I/O, no engine/IPC/renderer imports, and no
// Date/now. It answers: given the bosses a player has observed experience with (log1p-weighted kill
// counts, from B7.1 buildObserved), which OTHER bosses have combat MECHANICS that may feel familiar,
// and why?
//
// Principles (from the B7.5 plan / overnight mission):
//   - Similarity is computed from MECHANICS only — never shared rewards, location, encounter context,
//     or combat style. The five dimensions are: difficulty (the collapsed complexity/movement/
//     positioning cluster), prayerSwitching, prayerStyles, specialAttacks, gearSwitching.
//   - Unknown is NEVER a mismatch: an unknown dimension is skipped (not in the denominator).
//   - Shared absence is NEVER similarity: both-false, or both prayerStyles [], contribute nothing.
//   - Weak evidence weakens AND gates conclusions: a thin or absence-only match is never surfaced as
//     a confident "familiar" ranking.
//   - Every match is explained (reasons).
//   - KC is observed experience, never enjoyment / preference / skill.
// This does NOT reuse mechanicsFeatures.featuresOf/sharedWeight: those co-mingle mechanic and category
// tiers into one flat, unnormalised bag with no graded levels and no unknown handling.

import { buildObserved } from './experience.js';
import mechanics from '../data/boss-mechanics.json';

const MECHANICS_BY_KEY = new Map(mechanics.rows.map((row) => [row.key, row]));

// The three level axes collapse into one `difficulty` dimension so the correlated, co-authored
// execution-difficulty cluster does not get triple weight against a standalone mechanic.
const LEVEL_AXES = Object.freeze(['complexity', 'movement', 'positioning']);
const LEVEL_INDEX = Object.freeze({ low: 0, medium: 1, high: 2 });
const BOOLEAN_AXES = Object.freeze(['prayerSwitching', 'specialAttacks', 'gearSwitching']);
// The overhead protection styles a boss can attack with; only these count toward prayerStyles Jaccard
// (mirrors the vocabulary discipline of the B7.2 arrayExposure — an out-of-vocab token makes no claim).
const PRAYER_STYLE_TOKENS = Object.freeze(['melee', 'missiles', 'magic']);
const MAX_AXES = 5; // difficulty + prayerSwitching + prayerStyles + specialAttacks + gearSwitching
const DIFFICULTY_REASON_THRESHOLD = 0.5; // list a difficulty reason only when it meaningfully agrees
const RANK_SCALE = 1e9; // round familiarity to 1e-9 (the reciprocal) before the float tie-break

const isBool = (value) => value === true || value === false;
const isString = (value) => typeof value === 'string';
const isLevel = (value) => isString(value) && Object.hasOwn(LEVEL_INDEX, value);
const levelsKnown = (row) => !!row && LEVEL_AXES.every((axis) => isLevel(row[axis]));
const LEVEL_ORDER = Object.freeze(['none', 'low', 'medium', 'high']);
const strengthRank = (level) => LEVEL_ORDER.indexOf(level);

// Agreement between two known levels: 1 equal, 0.5 one step apart, 0 two apart.
const levelAgreement = (a, b) => 1 - Math.abs(LEVEL_INDEX[a] - LEVEL_INDEX[b]) / 2;

function pairStrength(comparableAxes, similarity) {
  if (similarity === null || comparableAxes === 0) return 'none';
  if (comparableAxes <= 2) return 'low';
  if (comparableAxes === 3) return 'medium';
  return 'high';
}

// Mechanical similarity of two boss rows, over the five dimensions. Symmetric; similarity in [0,1]
// or null when nothing is comparable. comparableAxes = dimensions that entered the denominator;
// matchedAxes = dimensions with a positive match; reasons explain the positive matches; differences
// record known (both-known) disagreements, for honesty.
export function bossSimilarity(rowA, rowB) {
  let match = 0;
  let total = 0;
  let comparableAxes = 0;
  let matchedAxes = 0;
  const reasons = [];
  const differences = [];

  // difficulty (collapsed level cluster) — comparable only when all three levels are known on both
  if (levelsKnown(rowA) && levelsKnown(rowB)) {
    const agreement =
      LEVEL_AXES.reduce((sum, axis) => sum + levelAgreement(rowA[axis], rowB[axis]), 0) / LEVEL_AXES.length;
    total += 1;
    comparableAxes += 1;
    if (agreement > 0) {
      match += agreement;
      matchedAxes += 1;
    }
    const levels = Object.fromEntries(LEVEL_AXES.map((axis) => [axis, [rowA[axis], rowB[axis]]]));
    if (agreement >= DIFFICULTY_REASON_THRESHOLD) reasons.push({ dimension: 'difficulty', agreement, levels });
    else differences.push({ dimension: 'difficulty', agreement, levels });
  }

  // boolean mechanics
  for (const axis of BOOLEAN_AXES) {
    const a = rowA ? rowA[axis] : undefined;
    const b = rowB ? rowB[axis] : undefined;
    if (!isBool(a) || !isBool(b)) continue; // unknown on either side — skip, never a mismatch
    if (a === true && b === true) {
      total += 1;
      comparableAxes += 1;
      match += 1;
      matchedAxes += 1;
      reasons.push({ dimension: axis, shared: true });
    } else if (a === false && b === false) {
      // shared absence — neutral, contributes nothing
    } else {
      total += 1; // a known difference (one requires the mechanic, the other does not)
      comparableAxes += 1;
      differences.push({ dimension: axis, a, b });
    }
  }

  // prayerStyles — Jaccard over the overhead protection styles
  const inVocab = (style) => isString(style) && PRAYER_STYLE_TOKENS.includes(style);
  const aStyles = rowA && Array.isArray(rowA.prayerStyles) ? rowA.prayerStyles.filter(inVocab) : null;
  const bStyles = rowB && Array.isArray(rowB.prayerStyles) ? rowB.prayerStyles.filter(inVocab) : null;
  if (aStyles && bStyles) {
    const setA = new Set(aStyles);
    const setB = new Set(bStyles);
    const union = new Set([...setA, ...setB]);
    if (union.size > 0) {
      // both [] is an empty union — shared absence, skipped
      total += 1;
      comparableAxes += 1;
      const intersection = [...setA].filter((style) => setB.has(style)).sort();
      const jaccard = intersection.length / union.size;
      if (jaccard > 0) {
        match += jaccard;
        matchedAxes += 1;
        reasons.push({ dimension: 'prayerStyles', shared: intersection });
      } else {
        differences.push({ dimension: 'prayerStyles', a: [...setA].sort(), b: [...setB].sort() });
      }
    }
  }

  const similarity = total > 0 ? match / total : null;
  return { similarity, comparableAxes, matchedAxes, maxAxes: MAX_AXES, strength: pairStrength(comparableAxes, similarity), reasons, differences };
}

// Familiarity-level strength, from the account's best contributing pair for a candidate.
function familiarStrength(pair) {
  if (pair.comparableAxes >= 4 && pair.matchedAxes >= 2) return 'high';
  if (pair.comparableAxes >= 3) return 'medium';
  return 'low';
}

const roundForRank = (value) => Math.round(value * RANK_SCALE) / RANK_SCALE;

// Which OTHER bosses (ones the account has not killed) have mechanics that may feel familiar, given
// where the account's observed experience is concentrated. byKey is injectable for testing; it
// defaults to the real B6 catalogue. Returns two lists: `familiar` (ranked, defensible matches) and
// `insufficient` (candidates with too little comparable mechanical overlap to rank — surfaced, never
// presented as confident). Experience weighting is log1p KC: observed experience, not preference.
export function familiarBosses({ entries = [], account, limit = 10, byKey = MECHANICS_BY_KEY } = {}) {
  const { killed } = buildObserved({ entries, account });
  const killedKeys = new Set(killed.map((boss) => boss.key));
  const candidates = entries.filter((entry) => !killedKeys.has(entry.key));

  const familiar = [];
  const insufficient = [];

  for (const candidate of candidates) {
    const candidateRow = byKey.get(candidate.key);
    const name = candidate.name ?? candidate.key;
    const pairs = [];
    for (const experienced of killed) {
      const pair = bossSimilarity(candidateRow, byKey.get(experienced.key));
      if (pair.similarity === null) continue; // not comparable — excluded from both sums
      pairs.push({ key: experienced.key, name: experienced.name, weight: experienced.weight, similarity: pair.similarity, pair });
    }

    if (pairs.length === 0) {
      insufficient.push({ key: candidate.key, name, familiarity: null, strength: 'none', basis: [], reason: 'no comparable mechanics' });
      continue;
    }

    const weightSum = pairs.reduce((sum, p) => sum + p.weight, 0);
    const familiarity = weightSum > 0 ? pairs.reduce((sum, p) => sum + p.weight * p.similarity, 0) / weightSum : 0;
    const eligible = pairs.some((p) => p.pair.comparableAxes >= 2 && p.pair.matchedAxes >= 1);
    if (!eligible) {
      insufficient.push({ key: candidate.key, name, familiarity, strength: 'none', basis: [], reason: 'matches are too thin or absence-based' });
      continue;
    }

    const matchedPairs = pairs.filter((p) => p.pair.matchedAxes >= 1);
    const best = matchedPairs.reduce((a, b) => (b.weight * b.similarity > a.weight * a.similarity ? b : a));
    const basis = [...matchedPairs]
      .sort((a, b) => b.weight * b.similarity - a.weight * a.similarity || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map((p) => ({ key: p.key, name: p.name, kcWeight: p.weight, similarity: p.similarity, reasons: p.pair.reasons }));

    familiar.push({ key: candidate.key, name, familiarity, strength: familiarStrength(best.pair), basis });
  }

  familiar.sort(
    (a, b) =>
      strengthRank(b.strength) - strengthRank(a.strength) ||
      roundForRank(b.familiarity) - roundForRank(a.familiarity) ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );

  return { familiar: familiar.slice(0, limit), insufficient };
}
