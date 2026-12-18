// B7.1 PvM Experience Profile — observed boss experience.
//
// A pure, offline, deterministic read-model. No I/O, no engine/IPC/renderer imports, and no
// Date: the model has no recency data, so it takes no time parameter and is deterministic by
// construction. It measures EXPOSURE — which boss encounters the account has kill counts for —
// and never the player's skill, enjoyment or preference.
//
// KC is three-valued: known (kc > 0), zero (a confirmed kc === 0), and unknown (kc === null).
// "Absent from the source" and "never synced" both collapse to null in the data (the Hiscores
// parse drops unranked rows), so they are not distinguishable and are both `unknown`. An unknown
// KC is never treated as a zero.

import { killCount } from '../bosses/readiness.js';
import { STYLES, LEVELS, SOCIAL, LENGTHS, REWARDS } from '../playstyle/model.js';
import mechanics from '../data/boss-mechanics.json';

// Top N bosses surfaced as the most-experienced list.
const MOST_EXPERIENCED = 5;

// The boss-mechanics catalogue (B6), consumed here for the first time. estimate[] names the
// hand-authored fields — an axis in it is an authored estimate, any other axis is derived from
// in-repo data. A per-row `reviewed` list names the estimate fields a human has signed off.
const MECHANICS_BY_KEY = new Map(mechanics.rows.map((row) => [row.key, row]));
const ESTIMATE_AXES = mechanics.estimate;

// prayerStyles holds the overhead-protection styles a boss attacks with (melee / missiles / magic),
// NOT the combat STYLES enum. Described as boss attack styles, never the player's own prayer use.
const PRAYER_STYLES = Object.freeze(['melee', 'missiles', 'magic']);

// The non-gp reward categories a boss can carry (REWARDS minus gp, which is the derived rewardGp
// boolean). Per the B6 rubric an empty or omitted rewardExtra means "insufficient basis" — unknown,
// NOT a known absence (unlike prayerStyles []). Handled with emptyIsKnown:false below.
const REWARD_EXTRA = Object.freeze(REWARDS.filter((reward) => reward !== 'gp'));

// --- B7.4 evidence & confidence model (thresholds, all documented in the B7.4 report) ---
// Ordered confidence levels, lowest first. minLevel takes the weaker of two.
const LEVEL_ORDER = Object.freeze(['none', 'low', 'medium', 'high']);
const minLevel = (a, b) => (LEVEL_ORDER.indexOf(a) <= LEVEL_ORDER.indexOf(b) ? a : b);
// A coverage share mapped to a coarse band. Used for coverage AND catalogue availability — never as
// the confidence by itself (coverage is not confidence).
const band = (share) => (share >= 0.75 ? 'high' : share >= 0.4 ? 'medium' : share > 0 ? 'low' : 'none');
// Share of known experience that must be human-signed-off for an estimate to count as reviewed.
const REVIEWED_ENOUGH = 0.5;
// Below this catalogue coverage an axis is too sparsely authored to read as strong evidence, however
// much of it a given account has killed (this is what keeps `style`, authored on 6/71, modest).
const SPARSE_CATALOGUE = 0.25;

// Per-axis "what counts as a known value", mirroring the exposure functions' own branches. Used only
// to measure how much of the catalogue authors each axis (catalogueCoverage) — an account-independent
// provenance property, kept separate from an account's own coverage.
const AXIS_SPEC = Object.freeze({
  prayerSwitching: { kind: 'bool' },
  specialAttacks: { kind: 'bool' },
  gearSwitching: { kind: 'bool' },
  wilderness: { kind: 'bool' },
  slayerTask: { kind: 'bool' },
  rewardGp: { kind: 'bool' },
  complexity: { kind: 'enum', values: LEVELS },
  movement: { kind: 'enum', values: LEVELS },
  positioning: { kind: 'enum', values: LEVELS },
  social: { kind: 'enum', values: SOCIAL },
  length: { kind: 'enum', values: LENGTHS },
  style: { kind: 'enum', values: STYLES },
  prayerStyles: { kind: 'array', emptyIsKnown: true },
  rewardExtra: { kind: 'array', emptyIsKnown: false },
});
const isKnownValue = (spec, value) => {
  if (!spec) return false;
  if (spec.kind === 'bool') return value === true || value === false;
  if (spec.kind === 'enum') return typeof value === 'string' && spec.values.includes(value);
  if (spec.kind === 'array') return Array.isArray(value) && (spec.emptyIsKnown || value.length > 0);
  return false;
};
const CATALOGUE_COVERAGE = Object.freeze(
  Object.fromEntries(
    Object.keys(AXIS_SPEC).map((axis) => {
      const known = mechanics.rows.filter((row) => isKnownValue(AXIS_SPEC[axis], row[axis])).length;
      return [axis, mechanics.rows.length > 0 ? known / mechanics.rows.length : 0];
    }),
  ),
);

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

// KC weight: log1p dampens a heavily farmed boss so it contributes meaningfully to the profile
// without dominating it (the acceptance scenario Vardorvis 58 / Yama 108 / Zulrah 274). The
// choice is parameter-free by decision — the logarithm base is irrelevant to relative shares,
// so there is no base or knee to tune. Only a known positive KC carries weight; a confirmed
// zero and an unknown carry none.
export function weightOf(kc) {
  return isNumber(kc) && kc > 0 ? Math.log1p(kc) : 0;
}

// The three-valued KC state of one boss for one account. Reuses killCount (the higher of the
// Hiscores and RuneLite counts, or null when neither source has the boss).
export function kcStateOf(entry, account) {
  const kc = killCount(entry, account);
  if (isNumber(kc) && kc > 0) return { kc, state: 'known' };
  if (kc === 0) return { kc: 0, state: 'zero' };
  // null (absent from the source or never synced), and any corrupt non-zero non-positive value,
  // stay unknown — an unknown KC is never reported as a confirmed zero.
  return { kc: null, state: 'unknown' };
}

// Sort killed bosses by kill count descending, then by name ascending for a stable order.
const byKcThenName = (a, b) => b.kc - a.kc || String(a.name ?? a.key).localeCompare(String(b.name ?? b.key));

// Observed boss experience over the catalogue for one account.
// coverage = the share of the catalogue we have a KNOWN kc state for (killed + confirmed zero);
// unknown bosses are excluded from coverage, never counted as zero.
export function buildObserved({ entries = [], account } = {}) {
  const killed = [];
  let knownZero = 0;
  let unknown = 0;
  for (const entry of entries) {
    const { kc, state } = kcStateOf(entry, account);
    if (state === 'known') {
      killed.push({ key: entry.key, name: entry.name ?? entry.key, kc, weight: weightOf(kc) });
    } else if (state === 'zero') {
      knownZero += 1;
    } else {
      unknown += 1;
    }
  }
  killed.sort(byKcThenName);
  const catalogueTotal = entries.length;
  const totalWeight = killed.reduce((sum, boss) => sum + boss.weight, 0);
  const coverage = catalogueTotal > 0 ? (killed.length + knownZero) / catalogueTotal : 0;
  return {
    killed,
    mostExperienced: killed.slice(0, MOST_EXPERIENCED).map(({ key, name, kc }) => ({ key, name, kc })),
    breadth: { killed: killed.length, knownZero, unknown, catalogueTotal, coverage },
    totalWeight,
  };
}

// B7.2 — Core mechanic exposure.
//
// For each mechanic axis, over the bosses the account has killed (kc>0, log1p-weighted), how much
// of that known boss experience involves the mechanic. This is a profile of the BOSSES the player
// has experience with — the mechanics those encounters involve — never a claim about the player's
// skill, enjoyment, preference, or actual in-fight execution.
//
// Data handling is strict and uniform:
//   - a positive claim (true / an enum value / a non-empty array membership) adds to positiveWeight
//     and knownWeight;
//   - a negative-but-known claim (false) adds to knownWeight only — never a negative signal;
//   - a known-empty array ([]) adds to knownWeight (and knownEmptyWeight) but emits no token;
//   - null, a missing field, or an unexpected value adds to unknownWeight and nothing else.
// unknown data never lowers an exposure and never creates a token.

const sumWeight = (killed) => killed.reduce((total, boss) => total + boss.weight, 0);
const rowOf = (byKey, boss) => byKey.get(boss.key);
const isReviewed = (row, axis) => Array.isArray(row?.reviewed) && row.reviewed.includes(axis);

// B7.4 — the evidence & confidence descriptor for one metadata axis. Coverage is NOT confidence:
// the two are reported separately, and evidence quality is driven by provenance and review, never by
// coverage alone (90% coverage of a 100%-estimated, 0%-reviewed axis is still low evidence).
//
//   register:          'derived' (from in-repo data) | 'estimated' (hand-authored judgement).
//   coverage:          share of this account's killed experience with a known value here (0..1).
//   catalogueCoverage: share of the whole catalogue that authors this axis (account-independent).
//   reviewedShare:     for an estimate, the known-and-signed-off share (0..1); for a derived axis it
//                      is not applicable (null) — derived data is never presented as human-reviewed.
//   evidenceStatus:    'insufficient' (no known value) | 'documented' (derived) |
//                      'reviewed-estimate' (estimate, majority signed off) | 'estimated' (otherwise).
//   confidence:        honest qualitative level none/low/medium/high. Derived may reach high on
//                      coverage; a reviewed estimate is capped at medium; an unreviewed estimate is
//                      capped at low (coverage can never lift it); a catalogue-sparse axis is capped
//                      at low whatever the account coverage.
// reviewedWeight is accumulated by the caller only on a known branch, so it is a subset of
// knownWeight and reviewedShare is always within [0,1].
function confidenceOf(axis, knownWeight, killedWeight, reviewedWeight) {
  const register = ESTIMATE_AXES.includes(axis) ? 'estimated' : 'derived';
  const coverage = killedWeight > 0 ? knownWeight / killedWeight : 0;
  const reviewedShare = register === 'derived' ? null : knownWeight > 0 ? reviewedWeight / knownWeight : 0;
  const catalogueCoverage = CATALOGUE_COVERAGE[axis] ?? null;

  let evidenceStatus;
  if (coverage === 0) evidenceStatus = 'insufficient';
  else if (register === 'derived') evidenceStatus = 'documented';
  else if (reviewedShare >= REVIEWED_ENOUGH) evidenceStatus = 'reviewed-estimate';
  else evidenceStatus = 'estimated';

  let confidence;
  if (coverage === 0) confidence = 'none';
  else if (register === 'derived') confidence = band(coverage);
  else if (evidenceStatus === 'reviewed-estimate') confidence = minLevel(band(coverage), 'medium');
  else confidence = minLevel(band(coverage), 'low'); // unreviewed estimate — coverage cannot lift it
  if (catalogueCoverage !== null && catalogueCoverage < SPARSE_CATALOGUE) confidence = minLevel(confidence, 'low');

  return { register, coverage, catalogueCoverage, reviewedShare, evidenceStatus, confidence };
}

// A boolean mechanic axis (prayerSwitching, specialAttacks, gearSwitching).
export function boolExposure(killed, byKey, axis) {
  let positiveWeight = 0;
  let knownWeight = 0;
  let unknownWeight = 0;
  let reviewedWeight = 0;
  for (const boss of killed) {
    const row = rowOf(byKey, boss);
    const value = row?.[axis];
    if (value === true || value === false) {
      knownWeight += boss.weight;
      if (value === true) positiveWeight += boss.weight;
      if (isReviewed(row, axis)) reviewedWeight += boss.weight;
    } else {
      unknownWeight += boss.weight;
    }
  }
  return {
    exposure: knownWeight > 0 ? positiveWeight / knownWeight : null,
    positiveWeight,
    knownWeight,
    unknownWeight,
    confidence: confidenceOf(axis, knownWeight, sumWeight(killed), reviewedWeight),
  };
}

// The KC-weighted distribution of one enum axis over `values`, as shares of known experience.
// A value outside `values` (and a missing field) is unknown, never a bucket.
function distributionOf(killed, byKey, axis, values) {
  const weightByValue = Object.fromEntries(values.map((value) => [value, 0]));
  let knownWeight = 0;
  let unknownWeight = 0;
  let reviewedWeight = 0;
  for (const boss of killed) {
    const row = rowOf(byKey, boss);
    const value = row?.[axis];
    if (typeof value === 'string' && Object.hasOwn(weightByValue, value)) {
      weightByValue[value] += boss.weight;
      knownWeight += boss.weight;
      if (isReviewed(row, axis)) reviewedWeight += boss.weight;
    } else {
      unknownWeight += boss.weight;
    }
  }
  const shares = Object.fromEntries(
    values.map((value) => [value, knownWeight > 0 ? weightByValue[value] / knownWeight : 0]),
  );
  return { shares, knownWeight, unknownWeight, reviewedWeight };
}

// A level mechanic axis (complexity, movement, positioning) as a low/medium/high distribution.
// Never collapsed to a single number that could read as a skill level.
export function levelExposure(killed, byKey, axis) {
  const { shares, knownWeight, unknownWeight, reviewedWeight } = distributionOf(killed, byKey, axis, LEVELS);
  return {
    byLevel: shares,
    knownWeight,
    unknownWeight,
    confidence: confidenceOf(axis, knownWeight, sumWeight(killed), reviewedWeight),
  };
}

// An array mechanic axis (prayerStyles). Each boss can carry several values, so a boss with
// ["melee","missiles"] adds its weight to BOTH — the total is a set of memberships, not one value.
// [] is a known absence of prayer styles: it is known data (and knownEmptyWeight), not unknown, and
// emits no token. null / a missing field is unknown.
// emptyIsKnown decides what [] means for THIS axis. true (prayerStyles): [] is a known absence of
// the values — it counts as known data (and knownEmptyWeight) but emits no token. false
// (rewardExtra, per its B6 rubric): [] is "insufficient basis" — unknown, exactly like a missing
// field. Never assume every empty array is a known absence; follow the field's rubric.
export function arrayExposure(killed, byKey, axis, values, { emptyIsKnown = true } = {}) {
  const weightByValue = Object.fromEntries(values.map((value) => [value, 0]));
  let knownWeight = 0;
  let knownEmptyWeight = 0;
  let unknownWeight = 0;
  let reviewedWeight = 0;
  for (const boss of killed) {
    const row = rowOf(byKey, boss);
    const value = row?.[axis];
    if (Array.isArray(value)) {
      if (value.length === 0) {
        if (emptyIsKnown) {
          knownWeight += boss.weight;
          knownEmptyWeight += boss.weight;
          if (isReviewed(row, axis)) reviewedWeight += boss.weight;
        } else {
          unknownWeight += boss.weight; // insufficient basis — treated as unknown, not known absence
        }
      } else {
        knownWeight += boss.weight;
        if (isReviewed(row, axis)) reviewedWeight += boss.weight;
        for (const token of value) {
          if (Object.hasOwn(weightByValue, token)) weightByValue[token] += boss.weight;
        }
      }
    } else {
      unknownWeight += boss.weight;
    }
  }
  const byValue = Object.fromEntries(
    values.map((value) => [value, knownWeight > 0 ? weightByValue[value] / knownWeight : 0]),
  );
  return {
    byValue,
    knownWeight,
    knownEmptyWeight,
    unknownWeight,
    confidence: confidenceOf(axis, knownWeight, sumWeight(killed), reviewedWeight),
  };
}

// Combat style (authored on only 6/71 bosses). An enum distribution over STYLES, built only from the
// explicit authored value — never inferred from absence — and flagged low-confidence so it cannot
// read as a certain pattern or dominate the core-mechanic profile.
function styleExposure(killed, byKey) {
  const { shares, knownWeight, unknownWeight, reviewedWeight } = distributionOf(killed, byKey, 'style', STYLES);
  return {
    byValue: shares,
    knownWeight,
    unknownWeight,
    confidence: confidenceOf('style', knownWeight, sumWeight(killed), reviewedWeight),
    note: 'style is authored on few bosses; low coverage, never inferred from absence',
  };
}

// Core mechanic exposure for one account: each axis computed separately (no overall score, no reuse
// of a flat combined similarity bag). Encounter context, player motivation, length and skilling are
// deliberately absent — they belong to other dimensions, not core mechanics.
export function buildCoreMechanics({ entries = [], account } = {}) {
  const { killed } = buildObserved({ entries, account });
  return {
    prayerSwitching: boolExposure(killed, MECHANICS_BY_KEY, 'prayerSwitching'),
    specialAttacks: boolExposure(killed, MECHANICS_BY_KEY, 'specialAttacks'),
    gearSwitching: boolExposure(killed, MECHANICS_BY_KEY, 'gearSwitching'),
    complexity: levelExposure(killed, MECHANICS_BY_KEY, 'complexity'),
    movement: levelExposure(killed, MECHANICS_BY_KEY, 'movement'),
    positioning: levelExposure(killed, MECHANICS_BY_KEY, 'positioning'),
    prayerStyles: arrayExposure(killed, MECHANICS_BY_KEY, 'prayerStyles', PRAYER_STYLES),
    style: styleExposure(killed, MECHANICS_BY_KEY),
  };
}

// B7.3 — Encounter context & player motivation. Two further dimensions, each built separately and
// never folded into core mechanics or into each other, and never an overall score. Every figure
// describes the BOSSES the account has killed — the encounter formats and reward profiles those
// bosses carry — not what the player actually did (solo vs group, on-task vs off-task) and not what
// they received (drops, gp) or prefer.

// A general enum axis as a KC-weighted distribution over `values`, as shares of known experience.
export function enumExposure(killed, byKey, axis, values) {
  const { shares, knownWeight, unknownWeight, reviewedWeight } = distributionOf(killed, byKey, axis, values);
  return {
    byValue: shares,
    knownWeight,
    unknownWeight,
    confidence: confidenceOf(axis, knownWeight, sumWeight(killed), reviewedWeight),
  };
}

// Encounter context: which encounter formats and activity classifications the account's boss
// experience spans. social/length are authored enums; wilderness/slayerTask are derived booleans.
// length is a SECONDARY property — its own distribution and coverage, never a strong match alone,
// and never part of core mechanics.
export function buildEncounterContext({ entries = [], account } = {}) {
  const { killed } = buildObserved({ entries, account });
  return {
    social: enumExposure(killed, MECHANICS_BY_KEY, 'social', SOCIAL),
    wilderness: boolExposure(killed, MECHANICS_BY_KEY, 'wilderness'),
    slayerTask: boolExposure(killed, MECHANICS_BY_KEY, 'slayerTask'),
    length: {
      ...enumExposure(killed, MECHANICS_BY_KEY, 'length', LENGTHS),
      note: 'length is a secondary encounter property; it has its own distribution and coverage and is never a strong mechanical match on its own',
    },
  };
}

// Player motivation: the reward profiles that recur among the bosses the account has killed. gp is
// the derived money-making boolean; rewardExtra is the authored non-gp profile (uniques / pet /
// progression). Per its B6 rubric an empty or omitted rewardExtra is insufficient basis (unknown),
// so emptyIsKnown is false — unknown reward data never becomes a negative reward signal. This is
// metadata about the bosses, not a claim that the player earned gp, received those drops, or
// prefers any of them.
export function buildMotivation({ entries = [], account } = {}) {
  const { killed } = buildObserved({ entries, account });
  return {
    gp: boolExposure(killed, MECHANICS_BY_KEY, 'rewardGp'),
    rewardExtra: arrayExposure(killed, MECHANICS_BY_KEY, 'rewardExtra', REWARD_EXTRA, { emptyIsKnown: false }),
    note: 'reward profiles of the bosses the account has experience with — metadata, not drops received or gp earned, and not a statement of preference',
  };
}

// The evidence descriptor for the observed (B7.1) model. Kill counts have a DIFFERENT evidential
// nature from authored boss metadata: they are observed from Hiscores/RuneLite, not estimated and
// not human-reviewed. So this carries its own register ('observed') and NO reviewedShare (null) —
// reviewedShare belongs to estimated metadata, never to KC. kcCoverage is the share of the catalogue
// we have a known KC state for (killed + confirmed zero); confidence reads that coverage, and is
// 'none' when nothing is known. Takes buildObserved's result and adds no exposure value — the
// observed exposure figures are left exactly as B7.1 produced them.
export function observedEvidenceOf(observed) {
  const breadth = observed?.breadth ?? { killed: 0, knownZero: 0, unknown: 0, catalogueTotal: 0, coverage: 0 };
  const knownBosses = breadth.killed;
  const kcCoverage = breadth.coverage;
  return {
    source: 'observed',
    register: 'observed', // kill counts, not derived or estimated boss metadata
    reviewedShare: null, // not applicable — KC is observed, never an estimate (per B7.4 §6)
    coverage: kcCoverage,
    kcCoverage,
    knownBosses,
    zeroBosses: breadth.knownZero,
    unknownBosses: breadth.unknown,
    catalogueTotal: breadth.catalogueTotal,
    evidenceStatus: knownBosses + breadth.knownZero === 0 ? 'insufficient' : 'observed',
    confidence: band(kcCoverage),
    note: 'kill counts are observed from Hiscores/RuneLite; they are not estimated or reviewed boss metadata, so they carry no reviewedShare',
  };
}

// B7.6 — Top-level assembly. One coherent, deterministic profile composing the four B7 sub-models
// (observed experience, core mechanics, encounter context, player motivation) plus the B7.4 evidence
// surface, with NO overall score. This is a THIN assembler: it calls the existing builders unchanged
// and nests their outputs. It adds no new calculation — the only new wire is surfacing
// observedEvidenceOf (the one B7.4 descriptor with no per-axis home).
//
// Decisions (see the B7.6 plan):
//   - Append-only composition: the sub-builders are called as-is and nested as values, so every
//     exposure figure is identical to the standalone builder — no field is spread, merged, reordered
//     or dropped, and no existing function changes.
//   - Accepted recomputation: each sub-builder recomputes buildObserved internally. buildObserved is
//     pure, Date-free and reads inputs read-only, so every recomputation in one call is value-identical.
//     `observed` is computed once here only for the observed block and observedEvidenceOf (which have no
//     builder of their own), so evidence.observed describes exactly the same observed data the profile
//     exposes. Eliminating the recomputation would mean injecting a shared `observed` into B7.2–B7.4 —
//     a refactor of three existing contracts, avoided deliberately; the cost is negligible at 71 rows.
//   - No `byKey`/catalogue injection is added to the assembler or the sub-builders (only B7.5
//     familiarBosses takes one); they stay hardwired to the real catalogue.
//   - accountId mirrors the sibling shared read-models (account?.id ?? null); it keys/captions/caches
//     the profile and is never sent anywhere — this module adds no I/O.
//   - Evidence is asymmetric by design: per-axis evidence stays on each dimension's own `confidence`
//     descriptor; only the observed-KC evidence is centralised. Centralising the per-axis descriptors
//     would duplicate or aggregate them, which the brief forbids. Nothing is collapsed into one number.
// B7.5 similarity is deliberately NOT imported or called here — it remains a separate operation a
// consumer can run on the same { entries, account } (or on profile.observed.killed).
export function buildExperienceProfile({ entries = [], account } = {}) {
  const observed = buildObserved({ entries, account });
  return {
    accountId: account?.id ?? null,
    observed,
    coreMechanics: buildCoreMechanics({ entries, account }),
    encounterContext: buildEncounterContext({ entries, account }),
    motivation: buildMotivation({ entries, account }),
    evidence: {
      observed: observedEvidenceOf(observed),
      note: 'per-dimension evidence lives on each axis as its own `confidence` descriptor (e.g. coreMechanics.<axis>.confidence); this block holds only the observed-KC evidence, which has no per-axis home. Nothing is aggregated into a single score.',
    },
  };
}
