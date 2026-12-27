// The Advisor's recommendation core: pure, deterministic, and fed already-gathered data (boss rows
// plus the account's playstyle), so it has no dependency on how any of that was stored or fetched.
// It turns those inputs into four lanes and a snoozed list, each a list of recommendation objects
// carrying their own three-register explanation.
//
// Lanes (the Layer 2 design):
//   ready     — the player can do this now (readiness 'ready'), in the Dashboard's order
//               (shared readyRank: on-task, hardest tier, gp/hour, name), not by match score
//   almost    — nearly there (readiness 'caution', Easy/Medium/Hard or unknown tier), best match first
//   longTerm  — Elite+ 'caution': the stat floor is met but the gear, supplies and access are a big
//               climb, so it is a goal to build toward, not "nearly there". Easiest tier first.
//   discovery — a static, deterministic spread of what the lanes above do NOT cover. Since ready, almost and
//               longTerm absorb every row the player can do or is close to, discovery is drawn from the
//               remaining `unknown`/`locked` rows — longer-term GOALS to work toward (the view titles
//               the lane "Goals to work toward"), spread across difficulty tiers so it never collapses
//               onto one. Honestly labelled per card (a locked/unknown badge), never claimed as doable.
//   snoozed   — bosses the player postponed; kept visible and returnable, never hidden as "disliked"
//
// Decisions fold to the LATEST per boss (shared/playstyle/model.js): a reject removes a boss from
// every lane; a postpone moves it to snoozed; "already doing" removes it from suggestions entirely
// (it is a Layer-1 state, not a judgement). Scores order lanes only — they are never shown as a
// number and never presented as a measure of taste.

import { foldDecisions } from './model.js';
import { explainWhy, rewardMatches, socialMatches } from './explain.js';
import { combinedTraits, provenanceOf } from './catalogueTraits.js';
import { LADDER_TIERS } from '../bosses/ladder.js';
import { readyRank } from '../bosses/readyRank.js';

export const DISCOVERY_SIZE = 4;

// Index of the first tier (Elite) whose caution rows count as long-term goals rather than almost-there.
const ELITE_INDEX = LADDER_TIERS.indexOf('Elite');

// Internal ordering weights. Readiness dominates; the player's own signals (a star, an earlier yes,
// a stated preference that matches) nudge order within a lane; a stated wish to avoid the Wilderness
// pushes a Wilderness boss down. None of this is surfaced as a score.
const STATE_BASE = { ready: 100, caution: 60, unknown: 30, locked: 10 };
const W = { favourite: 50, accepted: 15, onTask: 25, style: 20, social: 5, length: 4, reward: 5, avoidWildernessPenalty: 40 };

const isEmptyPrefs = (p) => !p || Object.keys(p).length === 0;

// Whether the account has told the app nothing at all. At cold start the explanations show facts
// only (explain.js), so nothing is invented for a brand-new player.
export function isColdStart(playstyle = {}) {
  return (
    isEmptyPrefs(playstyle.preferences) &&
    (playstyle.decisions?.length ?? 0) === 0 &&
    (playstyle.favourites?.length ?? 0) === 0 &&
    (playstyle.doing?.length ?? 0) === 0
  );
}

// Preference-free ordering key for discovery: readiness state only. No style, social, length,
// Wilderness, star, earlier yes or Slayer task, so discovery never moves with what the player stated.
const selectionScoreOf = (row) => STATE_BASE[row?.state] ?? STATE_BASE.unknown;

function scoreOf(row, { preferences, traits, favourite, accepted }) {
  let score = STATE_BASE[row.state] ?? STATE_BASE.unknown;
  if (favourite) score += W.favourite;
  if (accepted) score += W.accepted;
  if (row.onTask === true) score += W.onTask;
  const p = preferences ?? {};
  if (p.style && traits.style === p.style) score += W.style;
  if (socialMatches(p.social, traits.social)) score += W.social;
  if (p.length && traits.length === p.length) score += W.length;
  if (rewardMatches(p, traits)) score += W.reward;
  if (p.avoidWilderness && row.wilderness) score -= W.avoidWildernessPenalty;
  return score;
}

const cmp = (a, b) => b.score - a.score || (a.name ?? a.key).localeCompare(b.name ?? b.key);

const cmpSelection = (a, b) => b.selectionScore - a.selectionScore || (a.name ?? a.key).localeCompare(b.name ?? b.key);

// A deterministic, diverse spread: round-robin across readiness tiers so discovery never collapses
// onto one tier, strongest readiness first within each tier (never by preference), stable by name. No randomness (the module is
// pure and must replay identically).
function diversify(candidates, size) {
  const buckets = new Map();
  for (const rec of candidates) {
    const t = String(rec.tier ?? '~');
    if (!buckets.has(t)) buckets.set(t, []);
    buckets.get(t).push(rec);
  }
  const tiers = [...buckets.keys()].sort();
  for (const arr of buckets.values()) arr.sort(cmpSelection);
  const out = [];
  let i = 0;
  while (out.length < size && tiers.some((t) => buckets.get(t).length)) {
    const arr = buckets.get(tiers[i % tiers.length]);
    if (arr.length) out.push(arr.shift());
    i += 1;
  }
  return out;
}

// Personalised Discovery (B8): reorder/select within the SAME eligible pool using a precomputed B7
// familiarity result. Familiar picks are anchor-round-robin'd (no anchor dominates), the remainder
// falls back to the tier spread. Reorders only; never changes membership, scores or readiness.
function personalisedDiscovery(pool, familiarity, size) {
  const evalByKey = new Map();
  for (const e of familiarity.evaluated ?? []) {
    if (e && e.recommendable === true && e.anchor && !evalByKey.has(e.key)) evalByKey.set(e.key, e);
  }
  const poolByKey = new Map(pool.map((r) => [r.key, r]));
  const familiar = [];
  for (const e of evalByKey.values()) if (poolByKey.has(e.key)) familiar.push(e);
  const byAnchor = new Map();
  for (const e of familiar) {
    if (!byAnchor.has(e.anchor.key)) byAnchor.set(e.anchor.key, []);
    byAnchor.get(e.anchor.key).push(e);
  }
  const queues = [...byAnchor.values()];
  // With a second anchor available, no single anchor may take more than half the slots.
  const cap = queues.length > 1 ? Math.ceil(size / 2) : size;
  const taken = new Array(queues.length).fill(0);
  const picked = [];
  let progressed = true;
  while (picked.length < size && progressed) {
    progressed = false;
    queues.forEach((q, i) => {
      if (picked.length >= size || !q.length || taken[i] >= cap) return;
      picked.push(q.shift());
      taken[i] += 1;
      progressed = true;
    });
  }
  const chosen = picked.map((e) => ({
    ...poolByKey.get(e.key),
    discovery: {
      anchorKey: e.anchor.key,
      anchorName: e.anchor.name,
      kcTier: e.anchor.kcTier,
      familiarity: e.familiarity,
      comparisonDepth: e.comparisonDepth,
      corroboration: e.corroboration,
      catalogueConfidence: e.evidence?.catalogueConfidence ?? 'none',
      matched: (e.anchor.reasons ?? []).map((r) => r.dimension),
    },
  }));
  if (chosen.length >= size) return chosen;
  const pickedKeys = new Set(picked.map((e) => e.key));
  const rest = pool.filter((r) => !pickedKeys.has(r.key));
  return [...chosen, ...diversify(rest, size - chosen.length)];
}

// Build the lanes from boss rows and the account's playstyle. `rows` are readiness rows
// (engines.bosses). `playstyle` is the stored { preferences, decisions, favourites, doing }.
// hasRates: false where the account gets no gp rates, since they are those of the main game. A stated wish for gp then moves
// nothing and no line speaks of it. It stays stored, and counts again once there are rates.
export function buildRecommendations({ rows = [], playstyle = {}, now = Date.now(), familiarity = null, hasRates = true } = {}) {
  const { preferences = {}, favourites = [], doing = [] } = playstyle;
  const fold = foldDecisions(playstyle.decisions);
  const favSet = new Set(favourites);
  const doingSet = new Set(doing);
  const cold = isColdStart(playstyle);

  const ready = [];
  const almost = [];
  const longTerm = [];
  const snoozed = [];
  const doingRecs = [];
  const discoveryPool = [];
  let suppressedCount = 0;

  for (const row of rows) {
    const key = row.key;
    // Already doing: never a suggestion, but surfaced in its own list so the player can un-mark it.
    if (doingSet.has(key)) { doingRecs.push({ key, name: row.name, image: row.image ?? null }); continue; }
    if (fold.rejected.has(key)) { suppressedCount += 1; continue; } // rejected: gone from every lane

    const traits = hasRates ? combinedTraits(key) : { ...combinedTraits(key), rewardGp: undefined };
    const favourite = favSet.has(key);
    const latestDecision = fold.latest.get(key) ?? null;
    const accepted = fold.accepted.has(key);
    const score = scoreOf(row, { preferences, traits, favourite, accepted });
    // Score-ordered lanes only (snoozed, and Almost/Long-term via caution). Ready and Discovery do not
    // order by preference, so a preference line must not appear there.
    const scored = fold.postponed.has(key) || row.state === 'caution';
    const rec = {
      key,
      name: row.name,
      image: row.image ?? null,
      tier: row.tier ?? null,
      state: row.state ?? 'unknown',
      wilderness: Boolean(row.wilderness),
      onTask: row.onTask === true, // the row's onTask may be 'unknown'; only a firm yes counts
      guide: row.guide ?? null, // readyRank reads guide.gpPerHour; without it gp/hour ordering is a no-op
      favourite,
      score,
      selectionScore: selectionScoreOf(row),
      provenance: { social: provenanceOf(key, 'social'), length: provenanceOf(key, 'length'), rewardGp: hasRates ? provenanceOf(key, 'rewardGp') : 'unknown' },
      decision: latestDecision,
      why: explainWhy({ row, cold, preferences, traits, favourite, doing: false, latestDecision, scored, now }),
    };

    if (fold.postponed.has(key)) { snoozed.push(rec); suppressedCount += 1; continue; }
    if (rec.state === 'ready') ready.push(rec);
    else if (rec.state === 'caution') (LADDER_TIERS.indexOf(rec.tier) >= ELITE_INDEX ? longTerm : almost).push(rec);
    discoveryPool.push(rec);
  }

  ready.sort(readyRank);
  almost.sort(cmp);
  longTerm.sort((a, b) => LADDER_TIERS.indexOf(a.tier) - LADDER_TIERS.indexOf(b.tier) || cmp(a, b));
  snoozed.sort(cmp);
  // Discovery draws from everything still eligible, minus what the lanes above already surface and
  // minus the player's own stars (already known), then spreads across tiers.
  const laneKeys = new Set([...ready, ...almost, ...longTerm].map((r) => r.key));
  const pool = discoveryPool.filter((r) => !laneKeys.has(r.key) && !r.favourite);
  const discovery = familiarity?.status === 'evaluated'
    ? personalisedDiscovery(pool, familiarity, DISCOVERY_SIZE)
    : diversify(pool, DISCOVERY_SIZE);

  doingRecs.sort((a, b) => (a.name ?? a.key).localeCompare(b.name ?? b.key));
  return {
    cold,
    lanes: { ready, almost, longTerm, discovery, snoozed },
    doing: doingRecs,
    counts: {
      ready: ready.length,
      almost: almost.length,
      longTerm: longTerm.length,
      discovery: discovery.length,
      snoozed: snoozed.length,
      doing: doingRecs.length,
      suppressed: suppressedCount,
    },
  };
}
