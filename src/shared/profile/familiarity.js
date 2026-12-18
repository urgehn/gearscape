// B7.9 Hybrid-Anchor Familiarity — which bosses a player has actually experienced give the strongest
// MEANINGFUL mechanical basis for recommending a candidate boss.
//
// A pure, offline, deterministic read-model. No I/O, no engine/IPC/renderer imports, and no Date/now.
// It is a self-contained EXTENSION of the B7 profile architecture: it reuses the UNCHANGED B7.5
// `bossSimilarity` primitive and the B7.1 `buildObserved` observed model, and it does not modify any
// B7.1–B7.6 behaviour (the earlier `familiarBosses` KC-weighted mean is left intact; this module is the
// approved hybrid-anchor replacement, to be selected at a future integration step).
//
// Why this exists (B7.7 validation finding): the old familiarity was a comparability-BLIND KC-weighted
// mean. A pair comparable on 2 axes counted like one comparable on 5, so no-feel bosses (only
// prayerSwitching + prayerStyles known) could score ~0.89 and outrank genuine 5-axis matches, and a
// data-thin high-KC boss could dominate the denominator. The hybrid anchor fixes that by answering a
// best-known-neighbour question instead of averaging.
//
// ── Core model (B7.8 Approach C, approved) ───────────────────────────────────────────────────────
//   - PAIR (candidate vs a killed boss), from bossSimilarity: similarity ∈ [0,1]|null, comparableAxes
//     (0..5), matchedAxes. KC weight of the killed boss = log1p(kc) (B7.1 weightOf).
//   - COMPARABLE pair: comparableAxes >= 3 (enough mechanics overlap in the DATA to compare honestly).
//   - RELEVANT pair: comparable AND matchedAxes >= 1 (i.e. a positive match; equivalently similarity>0).
//   - ANCHOR: the comparable pair with the highest similarity (ties: higher KC weight, then higher
//     comparableAxes, then boss key). familiarity = anchor.similarity.
//   - CORROBORATION: how many OTHER comparable pairs reach similarity >= 0.5 (never counts the anchor).
//
// ── Insufficient vs genuine-poor-match (resolves a spec tension) ───────────────────────────────────
// The brief's decision 2 defines a "relevant pair" as comparableAxes>=3 AND matchedAxes>=1, and the
// aggregation note says "a candidate with no relevant pair → insufficient". Taken literally that would
// bucket a 0.0-similarity-but-deeply-compared candidate (matchedAxes 0) as insufficient — but the
// brief's REQUIRED adversarial case says a 0.0 similarity with sufficient comparison depth must be
// RETAINED as a genuine poor match, not insufficient (decision 7: insufficient must stay distinguishable
// from genuine zero similarity). The explicit requirement wins: the eligibility gate keys on comparison
// DEPTH (>=1 comparable pair, comparableAxes>=3); matchedAxes>=1 governs anchor POSITIVITY and
// corroboration, not the bucket. So:
//   - no comparable pair (nothing reached comparableAxes>=3) → `insufficient` (never compared deeply).
//   - >=1 comparable pair, best similarity 0 (no relevant pair) → `familiar`, familiarity 0, anchor.relevant
//     false: a GENUINE POOR MATCH, compared deeply and matched nothing — retained, ranked last.
//   - >=1 relevant pair → `familiar`, familiarity = strongest relevant similarity.
//
// ── Ranking contract (do NOT let depth outrank a stronger similarity) ──────────────────────────────
// Eligible (`familiar`) candidates are ordered by, in strict priority:
//   1. anchor similarity — the PRIMARY quality signal (rounded to 1e-9 to ignore float noise), desc;
//   2. corroboration count (secondary context), desc;
//   3. anchor KC weight = log1p(kc) (late tie-breaker — "you know the anchor better"), desc;
//   4. boss key, asc (deterministic, stable).
// Comparison depth is an ELIGIBILITY GATE ONLY (>=3) and is NEVER a ranking key, so a deeper-but-weaker
// match never outranks a shallower-but-stronger one (e.g. 0.95@3 axes beats 0.65@4 axes). Evidence
// confidence is reported but NEVER enters similarity or the ordering.
//
// ── Mechanics-only / separation of concepts ───────────────────────────────────────────────────────
// Similarity is mechanics-only (bossSimilarity already excludes length/social/wilderness/reward/style).
// The five concepts stay separate and are never collapsed into one score: pairSimilarity, comparisonDepth,
// playerFamiliarity (+anchor KC tier + corroboration), evidenceConfidence (B7.4 provenance), explainability
// (reasons/differences). KC is observed experience, shown as a tier — never enjoyment, never a quality gate.

import { buildObserved, weightOf } from './experience.js';
import { bossSimilarity } from './similarity.js';
import mechanics from '../data/boss-mechanics.json';

const MECHANICS_BY_KEY = new Map(mechanics.rows.map((row) => [row.key, row]));
// The catalogue's own provenance declaration (same input B7.4 reads) — used only to LABEL a match's
// evidence, never to recompute B7.4's coverage/reviewedShare bands.
const ESTIMATE_AXES = new Set(mechanics.estimate);

const COMPARABLE_AXES = 3; // eligibility gate: a pair must compare on at least this many dimensions
const CORROBORATION_SIMILARITY = 0.5; // an "other" comparable pair at/above this corroborates the anchor
const RANK_SCALE = 1e9; // round similarity/KC weight to 1e-9 before float comparisons for stable order

// Underlying catalogue axes behind each similarity dimension (difficulty is the collapsed level cluster).
const DIMENSION_AXES = Object.freeze({
  difficulty: ['complexity', 'movement', 'positioning'],
  prayerSwitching: ['prayerSwitching'],
  specialAttacks: ['specialAttacks'],
  gearSwitching: ['gearSwitching'],
  prayerStyles: ['prayerStyles'],
});

// KC tiers — observed experience magnitude for DISPLAY only. Never an eligibility gate, never mixed into
// similarity or evidence confidence. Boundaries are round, memorable, roughly log-spaced (×~4–5 steps:
// 25 / 100 / 500), matching the log1p spirit: a few kills is still learning, tens are comfortable,
// hundreds are experienced, 500+ is highly practised. Low KC reads as LIMITED experience, never as strong.
export function kcTier(kc) {
  if (!(typeof kc === 'number' && Number.isFinite(kc) && kc > 0)) return 'none';
  if (kc < 25) return 'minimal';
  if (kc < 100) return 'modest';
  if (kc < 500) return 'substantial';
  return 'extensive';
}

const roundRank = (value) => Math.round(value * RANK_SCALE) / RANK_SCALE;
const isReviewed = (row, axis) => Array.isArray(row?.reviewed) && row.reviewed.includes(axis);

// Evidence confidence for a match: the catalogue provenance of the dimensions that actually matched.
// Reuses the catalogue's `estimate` list + per-row `reviewed` lists (the same provenance B7.4 uses);
// it does NOT recompute B7.4's confidence bands. A match is only as reviewed as its WEAKER side, so a
// dimension counts as reviewed only when every underlying axis is reviewed on BOTH boss rows.
function evidenceOf(reasons, candidateRow, anchorRow) {
  const matchedDimensions = reasons.map((reason) => {
    const axes = DIMENSION_AXES[reason.dimension] ?? [];
    const estimated = axes.some((axis) => ESTIMATE_AXES.has(axis));
    const reviewed = axes.length > 0 && axes.every((axis) => isReviewed(candidateRow, axis) && isReviewed(anchorRow, axis));
    return { dimension: reason.dimension, estimated, reviewed };
  });
  if (matchedDimensions.length === 0) {
    return { confidence: 'none', matchedDimensions, note: 'no matched mechanics to attest' };
  }
  const estimated = matchedDimensions.filter((dimension) => dimension.estimated);
  let confidence;
  if (estimated.length === 0) confidence = 'derived'; // only derived dimensions matched (e.g. prayerStyles)
  else if (estimated.every((dimension) => dimension.reviewed)) confidence = 'reviewed-estimate';
  else confidence = 'estimated'; // the common case — the match rests on unreviewed authored estimates
  const note =
    confidence === 'estimated'
      ? 'match rests on authored estimates that are not yet human-reviewed'
      : confidence === 'reviewed-estimate'
        ? 'estimated mechanics behind this match are human-reviewed on both bosses'
        : 'match rests only on data derived from in-repo sources';
  return { confidence, matchedDimensions, note };
}

// Build every comparable/relevant pair for one candidate against the killed bosses.
function pairsFor(candidateRow, killed, byKey) {
  const pairs = [];
  for (const boss of killed) {
    const sim = bossSimilarity(candidateRow, byKey.get(boss.key));
    if (sim.similarity === null) continue; // nothing comparable at all — not a pair
    pairs.push({
      key: boss.key,
      name: boss.name,
      kc: boss.kc,
      weight: boss.weight,
      similarity: sim.similarity,
      comparableAxes: sim.comparableAxes,
      matchedAxes: sim.matchedAxes,
      reasons: sim.reasons,
      differences: sim.differences,
    });
  }
  return pairs;
}

// Choose the anchor: the comparable pair (comparableAxes >= 3) with the highest similarity.
// Ties: higher KC weight, then higher comparableAxes, then boss key ascending.
function pickAnchor(comparablePairs) {
  return comparablePairs.reduce((best, pair) => {
    if (roundRank(pair.similarity) !== roundRank(best.similarity)) return pair.similarity > best.similarity ? pair : best;
    if (roundRank(pair.weight) !== roundRank(best.weight)) return pair.weight > best.weight ? pair : best;
    if (pair.comparableAxes !== best.comparableAxes) return pair.comparableAxes > best.comparableAxes ? pair : best;
    return pair.key < best.key ? pair : best;
  });
}

// Which bosses the account has NOT killed have a strong, honest mechanical basis for recommendation,
// anchored on a boss the account actually knows. byKey is injectable for testing; it defaults to the
// real B6 catalogue. Returns `familiar` (ranked, eligible) and `insufficient` (no comparable pair).
export function familiarAnchors({ entries = [], account, limit = 10, byKey = MECHANICS_BY_KEY } = {}) {
  const { killed } = buildObserved({ entries, account });
  const killedKeys = new Set(killed.map((boss) => boss.key));
  const candidates = entries.filter((entry) => !killedKeys.has(entry.key));

  const familiar = [];
  const insufficient = [];

  for (const candidate of candidates) {
    const candidateRow = byKey.get(candidate.key);
    const name = candidate.name ?? candidate.key;
    const pairs = pairsFor(candidateRow, killed, byKey);
    const comparable = pairs.filter((pair) => pair.comparableAxes >= COMPARABLE_AXES);

    if (comparable.length === 0) {
      const bestComparableAxes = pairs.reduce((max, pair) => Math.max(max, pair.comparableAxes), 0);
      insufficient.push({ key: candidate.key, name, reason: 'not comparable on enough mechanics', bestComparableAxes });
      continue;
    }

    const anchorPair = pickAnchor(comparable);
    const anchorRow = byKey.get(anchorPair.key);
    const relevant = anchorPair.matchedAxes >= 1; // false ⇒ a genuine poor match (deep compare, 0 match)
    const corroborating = comparable
      .filter((pair) => pair !== anchorPair && roundRank(pair.similarity) >= CORROBORATION_SIMILARITY)
      .sort((a, b) => roundRank(b.similarity) - roundRank(a.similarity) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .map((pair) => ({ key: pair.key, name: pair.name, kc: pair.kc, kcTier: kcTier(pair.kc), similarity: pair.similarity }));

    familiar.push({
      key: candidate.key,
      name,
      familiarity: anchorPair.similarity, // anchor pair similarity; 0 for a genuine poor match
      anchor: {
        key: anchorPair.key,
        name: anchorPair.name,
        kc: anchorPair.kc,
        kcTier: kcTier(anchorPair.kc),
        comparableAxes: anchorPair.comparableAxes,
        matchedAxes: anchorPair.matchedAxes,
        similarity: anchorPair.similarity,
        relevant,
        reasons: anchorPair.reasons,
        differences: anchorPair.differences,
      },
      // Comparison depth describes the ANCHOR pair (the match being surfaced), per the B7.8 design —
      // a gate descriptor, never a quality score. Not the deepest available pair, which could mislabel.
      comparisonDepth: anchorPair.comparableAxes >= 4 ? 'deep' : 'moderate',
      corroboration: corroborating.length,
      corroboratingBosses: corroborating,
      evidence: evidenceOf(anchorPair.reasons, candidateRow, anchorRow),
    });
  }

  // Ranking contract: similarity (primary) → corroboration → anchor KC weight → key. Depth is NOT here.
  familiar.sort(
    (a, b) =>
      roundRank(b.familiarity) - roundRank(a.familiarity) ||
      b.corroboration - a.corroboration ||
      roundRank(weightOf(b.anchor.kc)) - roundRank(weightOf(a.anchor.kc)) ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );

  return { familiar: familiar.slice(0, limit), insufficient };
}
