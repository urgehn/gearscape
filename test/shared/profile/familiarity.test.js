// B7.9 Hybrid-Anchor Familiarity tests (B7.11 contract-hardened).
import { describe, it, expect } from 'vitest';
import { familiarAnchors, kcTier } from '../../../src/shared/profile/familiarity.js';
import { familiarBosses } from '../../../src/shared/profile/similarity.js';
import mechanics from '../../../src/shared/data/boss-mechanics.json';

// A minimal BossEntry (observed model reads key/name/hiscores/rlKey); KC is looked up by hiscores=key.
const entry = (key) => ({ key, name: key, hiscores: key, rlKey: key });
const account = (kc = {}, rlKc = {}) => {
  const sections = {};
  if (Object.keys(kc).length) sections.activities = { value: kc, at: 0, source: 'hiscores' };
  if (Object.keys(rlKc).length) sections.rlKillcount = { value: rlKc, at: 0, source: 'runelite' };
  return { id: 'acc', sections };
};
// A synthetic catalogue row: every axis unknown unless overridden.
const row = (o) => ({
  key: o.key,
  complexity: null, movement: null, positioning: null,
  prayerSwitching: null, specialAttacks: null, gearSwitching: null,
  prayerStyles: null, reviewed: [], ...o,
});
const mapOf = (rows) => new Map(rows.map((r) => [r.key, r]));

describe('kcTier — hardened (B7.11)', () => {
  it('maps a confirmed zero to none and positive magnitudes to deterministic display tiers', () => {
    expect(kcTier(0)).toBe('none'); // confirmed zero, distinct from unknown
    expect(kcTier(1)).toBe('minimal');
    expect(kcTier(24)).toBe('minimal');
    expect(kcTier(25)).toBe('modest');
    expect(kcTier(99)).toBe('modest');
    expect(kcTier(100)).toBe('substantial');
    expect(kcTier(499)).toBe('substantial');
    expect(kcTier(500)).toBe('extensive');
    expect(kcTier(5000)).toBe('extensive');
  });

  it('returns unknown (never none) for missing / invalid KC, so unknown stays distinct from a confirmed zero', () => {
    for (const bad of [null, undefined, NaN, Infinity, -Infinity, -1, -100, '100', {}, [], true]) {
      expect(kcTier(bad)).toBe('unknown');
    }
  });

  it('follows the numeric boundaries for fractional positive KC without rounding into another tier', () => {
    expect(kcTier(0.5)).toBe('minimal');
    expect(kcTier(3.5)).toBe('minimal');
    expect(kcTier(24.9)).toBe('minimal');
    expect(kcTier(25.0001)).toBe('modest');
    expect(kcTier(99.9)).toBe('modest');
    expect(kcTier(499.9)).toBe('substantial');
    expect(kcTier(500.0001)).toBe('extensive');
  });
});

describe('familiarAnchors — ranking contract & eligibility (synthetic)', () => {
  const K = row({ key: 'boss-k', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
  // cand-x: 1.0 over 3 comparable axes (prayerSwitching, specialAttacks, prayerStyles).
  const X = row({ key: 'cand-x', prayerSwitching: true, specialAttacks: true, prayerStyles: ['magic', 'missiles'] });
  // cand-y: 0.5 over 4 comparable axes (difficulty + prayerSwitching matched; specialAttacks, gearSwitching differ).
  const Y = row({ key: 'cand-y', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: false, gearSwitching: false });
  // cand-z: 1.0 over only 2 comparable axes → ineligible.
  const Z = row({ key: 'cand-z', prayerSwitching: true, prayerStyles: ['magic', 'missiles'] });
  // cand-w: 0.0 over 5 comparable axes → genuine poor match, retained (not insufficient).
  const W = row({ key: 'cand-w', complexity: 'low', movement: 'low', positioning: 'low', prayerSwitching: false, specialAttacks: false, gearSwitching: false, prayerStyles: ['melee'] });
  const byKey = mapOf([K, X, Y, Z, W]);
  const entries = ['boss-k', 'cand-x', 'cand-y', 'cand-z', 'cand-w'].map(entry);
  const acc = account({ 'boss-k': 100 });

  it('ranks by anchor similarity first — a deeper comparison never outranks a stronger similarity', () => {
    const { evaluated } = familiarAnchors({ entries, account: acc, byKey });
    // cand-x 1.0@3 axes beats cand-y 0.5@4 axes; cand-w 0.0 is retained last.
    expect(evaluated.map((c) => c.key)).toEqual(['cand-x', 'cand-y', 'cand-w']);
    expect(evaluated[0].familiarity).toBeCloseTo(1.0, 10);
    expect(evaluated[1].familiarity).toBeCloseTo(0.5, 10);
    expect(evaluated[0].anchor.comparableAxes).toBe(3);
    expect(evaluated[1].anchor.comparableAxes).toBe(4);
  });

  it('a 1.0 similarity over only 2 comparable axes is ineligible (insufficient), not evaluated', () => {
    const { evaluated, insufficient } = familiarAnchors({ entries, account: acc, byKey });
    expect(evaluated.map((c) => c.key)).not.toContain('cand-z');
    const z = insufficient.find((c) => c.key === 'cand-z');
    expect(z).toBeDefined();
    expect(z.bestComparableAxes).toBe(2);
    expect(z).not.toHaveProperty('anchor');
  });

  it('a 0.0 similarity with sufficient comparison depth is a retained genuine poor match, not insufficient', () => {
    const { evaluated, insufficient } = familiarAnchors({ entries, account: acc, byKey });
    const w = evaluated.find((c) => c.key === 'cand-w');
    expect(w).toBeDefined();
    expect(w.familiarity).toBe(0);
    expect(w.anchor.relevant).toBe(false);
    expect(w.recommendable).toBe(false);
    expect(w.anchor.comparableAxes).toBeGreaterThanOrEqual(3);
    expect(insufficient.map((c) => c.key)).not.toContain('cand-w');
  });

  it('a candidate with no comparable pair has no anchor and goes to insufficient', () => {
    const loner = row({ key: 'loner', prayerStyles: ['melee'] }); // only prayerStyles knowable
    const cand = row({ key: 'cand-none', complexity: 'high', movement: 'high', positioning: 'high' }); // no overlap axis
    const b = mapOf([loner, cand]);
    const e = ['loner', 'cand-none'].map(entry);
    const { evaluated, insufficient } = familiarAnchors({ entries: e, account: account({ loner: 50 }), byKey: b });
    expect(evaluated).toHaveLength(0);
    expect(insufficient.map((c) => c.key)).toContain('cand-none');
  });

  it('ranks a candidate whose only anchor is a low-KC boss, flagged as limited experience (no KC floor)', () => {
    const { evaluated } = familiarAnchors({ entries: [entry('boss-k'), entry('cand-x')], account: account({ 'boss-k': 3 }), byKey });
    const x = evaluated.find((c) => c.key === 'cand-x');
    expect(x).toBeDefined();
    expect(x.anchor.kc).toBe(3);
    expect(x.anchor.kcTier).toBe('minimal');
    expect(x.familiarity).toBeCloseTo(1.0, 10);
    expect(x.recommendable).toBe(true);
  });

  it('corroboration counts other comparable pairs ≥0.5 and never the anchor twice', () => {
    const K1 = row({ key: 'k1', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
    const K2 = row({ key: 'k2', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
    const b = mapOf([K1, K2, X]);
    const { evaluated } = familiarAnchors({ entries: [entry('k1'), entry('k2'), entry('cand-x')], account: account({ k1: 200, k2: 50 }), byKey: b });
    const x = evaluated.find((c) => c.key === 'cand-x');
    expect(x.anchor.key).toBe('k1'); // higher KC breaks the sim tie
    expect(x.corroboration).toBe(1); // k2 corroborates; the anchor (k1) is not double-counted
    expect(x.corroboratingBosses.map((c) => c.key)).toEqual(['k2']);
  });

  it('comparisonDepth describes the anchor pair, not the deepest available comparison', () => {
    const C = row({ key: 'cand-c', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
    const kShallow = row({ key: 'k-shallow', prayerSwitching: true, specialAttacks: true, prayerStyles: ['magic', 'missiles'] }); // c3, sim 1.0
    const kDeep = row({ key: 'k-deep', complexity: 'low', movement: 'low', positioning: 'low', prayerSwitching: true, specialAttacks: false, gearSwitching: false, prayerStyles: ['magic', 'missiles'] }); // c5, sim 0.4
    const b = mapOf([C, kShallow, kDeep]);
    const { evaluated } = familiarAnchors({ entries: ['cand-c', 'k-shallow', 'k-deep'].map(entry), account: account({ 'k-shallow': 100, 'k-deep': 100 }), byKey: b });
    const c = evaluated.find((x) => x.key === 'cand-c');
    expect(c.anchor.key).toBe('k-shallow'); // higher similarity anchors
    expect(c.anchor.comparableAxes).toBe(3);
    expect(c.comparisonDepth).toBe('moderate'); // the anchor's depth (3), NOT k-deep's deeper 5
  });
});

describe('familiarAnchors — recommendable invariant & shapes (B7.11)', () => {
  const K = row({ key: 'boss-k', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
  const X = row({ key: 'cand-x', prayerSwitching: true, specialAttacks: true, prayerStyles: ['magic', 'missiles'] }); // 1.0
  const Y = row({ key: 'cand-y', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: false, gearSwitching: false }); // 0.5
  const Z = row({ key: 'cand-z', prayerSwitching: true, prayerStyles: ['magic', 'missiles'] }); // c2 → insufficient
  const W = row({ key: 'cand-w', complexity: 'low', movement: 'low', positioning: 'low', prayerSwitching: false, specialAttacks: false, gearSwitching: false, prayerStyles: ['melee'] }); // 0.0
  const byKey = mapOf([K, X, Y, Z, W]);
  const entries = ['boss-k', 'cand-x', 'cand-y', 'cand-z', 'cand-w'].map(entry);
  const acc = account({ 'boss-k': 100 });

  it('recommendable === (familiarity > 0 && anchor.relevant) for every evaluated entry', () => {
    const { evaluated } = familiarAnchors({ entries, account: acc, byKey });
    expect(evaluated.length).toBeGreaterThan(0);
    for (const e of evaluated) {
      expect(e.recommendable).toBe(e.familiarity > 0 && e.anchor.relevant === true);
      // the three are mutually equivalent
      expect(e.familiarity > 0).toBe(e.anchor.relevant);
      expect(e.anchor.relevant).toBe(e.recommendable);
    }
    expect(evaluated.find((e) => e.key === 'cand-x').recommendable).toBe(true);
    expect(evaluated.find((e) => e.key === 'cand-w').recommendable).toBe(false);
  });

  it('the invariant also holds on the real catalogue', () => {
    const entriesAll = mechanics.rows.map((r) => entry(r.key));
    const { evaluated } = familiarAnchors({ entries: entriesAll, account: account({ zulrah: 274, vardorvis: 58 }), limit: 999 });
    expect(evaluated.length).toBeGreaterThan(0); // guard against a vacuous loop
    for (const e of evaluated) {
      expect(e.recommendable).toBe(e.familiarity > 0 && e.anchor.relevant === true);
    }
  });

  it('insufficient entries carry only {key,name,reason,bestComparableAxes} — no anchor/recommendable/familiarity/evidence', () => {
    const { insufficient } = familiarAnchors({ entries, account: acc, byKey });
    const z = insufficient.find((c) => c.key === 'cand-z');
    expect(Object.keys(z).sort()).toEqual(['bestComparableAxes', 'key', 'name', 'reason']);
    for (const prop of ['anchor', 'recommendable', 'familiarity', 'evidence', 'corroboration']) {
      expect(z).not.toHaveProperty(prop);
    }
  });
});

describe('familiarAnchors — counts, status, limit, insufficient ordering (B7.11)', () => {
  const K = row({ key: 'boss-k', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
  const X = row({ key: 'cand-x', prayerSwitching: true, specialAttacks: true, prayerStyles: ['magic', 'missiles'] }); // evaluated
  const W = row({ key: 'cand-w', complexity: 'low', movement: 'low', positioning: 'low', prayerSwitching: false, specialAttacks: false, gearSwitching: false, prayerStyles: ['melee'] }); // evaluated 0.0
  const Z = row({ key: 'cand-z', prayerSwitching: true, prayerStyles: ['magic', 'missiles'] }); // insufficient c2
  const byKey = mapOf([K, X, W, Z]);
  const entries = ['boss-k', 'cand-x', 'cand-w', 'cand-z'].map(entry);

  it('reports internally consistent counts with status "evaluated" when the account has kills', () => {
    const { status, counts } = familiarAnchors({ entries, account: account({ 'boss-k': 100 }), byKey });
    expect(status).toBe('evaluated');
    expect(counts.killed).toBe(1);
    expect(counts.candidates).toBe(3); // cand-x, cand-w, cand-z
    expect(counts.evaluated).toBe(2); // cand-x, cand-w
    expect(counts.insufficient).toBe(1); // cand-z
    expect(counts.returnedEvaluated).toBe(2);
    expect(counts.candidates).toBe(counts.evaluated + counts.insufficient); // invariant
  });

  it('reports status "cold-start" when the account has no killed boss', () => {
    const { status, counts, evaluated } = familiarAnchors({ entries, account: account({}), byKey });
    expect(status).toBe('cold-start');
    expect(counts.killed).toBe(0);
    expect(evaluated).toEqual([]);
    expect(counts.candidates).toBe(counts.evaluated + counts.insufficient);
  });

  it('reports status "evaluated" (not cold-start) when there is a kill but nothing passes the depth gate', () => {
    // a no-feel killed boss (only prayer axes) cannot give any candidate comparableAxes >= 3
    const kNoFeel = row({ key: 'k-nf', prayerSwitching: true, prayerStyles: ['melee'] });
    const cand = row({ key: 'cand', prayerSwitching: true, prayerStyles: ['melee'] });
    const b = mapOf([kNoFeel, cand]);
    const { status, counts, evaluated, insufficient } = familiarAnchors({ entries: ['k-nf', 'cand'].map(entry), account: account({ 'k-nf': 50 }), byKey: b });
    expect(status).toBe('evaluated'); // killed > 0, so NOT cold-start
    expect(counts.killed).toBe(1);
    expect(evaluated).toEqual([]);
    expect(insufficient.map((c) => c.key)).toContain('cand');
    expect(counts.candidates).toBe(counts.evaluated + counts.insufficient);
  });

  it('limit bounds only returnedEvaluated/evaluated.length — total counts and insufficient are untouched', () => {
    const entriesAll = mechanics.rows.map((r) => entry(r.key));
    const acc = account({ zulrah: 274 });
    const small = familiarAnchors({ entries: entriesAll, account: acc, limit: 1 });
    const big = familiarAnchors({ entries: entriesAll, account: acc, limit: 999 });
    expect(small.evaluated.length).toBe(1);
    expect(small.counts.returnedEvaluated).toBe(1);
    expect(small.counts.evaluated).toBe(big.counts.evaluated); // total unchanged by limit
    expect(small.counts.insufficient).toBe(big.counts.insufficient);
    expect(small.insufficient).toEqual(big.insufficient); // insufficient never truncated
    expect(big.counts.evaluated).toBeGreaterThan(1);
  });

  it('orders insufficient by bestComparableAxes desc, then key asc', () => {
    const entriesAll = mechanics.rows.map((r) => entry(r.key));
    const { insufficient } = familiarAnchors({ entries: entriesAll, account: account({ zulrah: 274, vardorvis: 58 }), limit: 999 });
    expect(insufficient.length).toBeGreaterThan(1);
    for (let i = 1; i < insufficient.length; i += 1) {
      const prev = insufficient[i - 1];
      const cur = insufficient[i];
      expect(prev.bestComparableAxes).toBeGreaterThanOrEqual(cur.bestComparableAxes);
      if (prev.bestComparableAxes === cur.bestComparableAxes) expect(prev.key < cur.key).toBe(true);
    }
  });
});

describe('familiarAnchors — KC is display + tie-breaker only, never a gate (B7.11)', () => {
  const entries = mechanics.rows.map((r) => entry(r.key));

  it('never emits kcTier none/unknown for an anchor or corroborator (killed KCs are always positive)', () => {
    const { evaluated } = familiarAnchors({ entries, account: account({ zulrah: 274, callisto: 100, vardorvis: 58 }), limit: 999 });
    expect(evaluated.length).toBeGreaterThan(0); // guard against a vacuous loop
    const tiers = ['minimal', 'modest', 'substantial', 'extensive'];
    for (const e of evaluated) {
      expect(tiers).toContain(e.anchor.kcTier);
      for (const cb of e.corroboratingBosses) expect(tiers).toContain(cb.kcTier);
    }
  });

  it('a candidate’s own KC never affects its placement or rank (candidate KC is not read)', () => {
    const K = row({ key: 'boss-k', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
    const X = row({ key: 'cand-x', prayerSwitching: true, specialAttacks: true, prayerStyles: ['magic', 'missiles'] });
    const byKey = mapOf([K, X]);
    const ents = [entry('boss-k'), entry('cand-x')];
    // cand-x is a candidate (unkilled) regardless of any stray value; its own KC is never consulted.
    const a = familiarAnchors({ entries: ents, account: account({ 'boss-k': 100 }), byKey });
    const b = familiarAnchors({ entries: ents, account: account({ 'boss-k': 100, 'cand-x': 0 }), byKey });
    expect(b.evaluated.map((e) => e.key)).toContain('cand-x'); // still a candidate, still evaluated
    expect(a.evaluated.find((e) => e.key === 'cand-x').familiarity).toBe(b.evaluated.find((e) => e.key === 'cand-x').familiarity);
  });

  it('KC magnitude does not dominate ranking: a weaker-similarity higher-KC anchor loses to a stronger-similarity lower-KC one', () => {
    // two killed bosses; the LOW-KC one gives the stronger match to the candidate
    const kHigh = row({ key: 'k-high', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: false, gearSwitching: false }); // 0.5@4 to cand
    const kLow = row({ key: 'k-low', prayerSwitching: true, specialAttacks: true, prayerStyles: ['magic', 'missiles'] }); // 1.0@3 to cand
    const cand = row({ key: 'cand', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
    const cand2 = row({ key: 'cand2', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: false, gearSwitching: false }); // only 0.5 via k-high
    const byKey = mapOf([kHigh, kLow, cand, cand2]);
    const ents = ['k-high', 'k-low', 'cand', 'cand2'].map(entry);
    const { evaluated } = familiarAnchors({ entries: ents, account: account({ 'k-high': 5000, 'k-low': 1 }), byKey });
    const c = evaluated.find((e) => e.key === 'cand');
    expect(c.anchor.key).toBe('k-low'); // 1.0@3 beats 0.5@4 even though k-high KC is 5000 vs 1
    expect(c.familiarity).toBeCloseTo(1.0, 10);
  });
});

describe('familiarAnchors — evidence.catalogueConfidence (B7.11 rename + all branches)', () => {
  const K = row({ key: 'boss-k', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });

  it('none — a genuine poor match has no matched mechanics to attest', () => {
    const W = row({ key: 'cand-w', complexity: 'low', movement: 'low', positioning: 'low', prayerSwitching: false, specialAttacks: false, gearSwitching: false, prayerStyles: ['melee'] });
    const b = mapOf([K, W]);
    const { evaluated } = familiarAnchors({ entries: ['boss-k', 'cand-w'].map(entry), account: account({ 'boss-k': 100 }), byKey: b });
    const w = evaluated.find((c) => c.key === 'cand-w');
    expect(w.evidence.catalogueConfidence).toBe('none');
    expect(w.evidence.matchedDimensions).toEqual([]);
    expect(w.evidence).not.toHaveProperty('confidence'); // renamed away
  });

  it('derived — a match carried only by prayerStyles (not an estimate axis)', () => {
    const P = row({ key: 'cand-p', complexity: 'low', movement: 'low', positioning: 'low', prayerSwitching: false, specialAttacks: false, gearSwitching: false, prayerStyles: ['magic'] });
    const b = mapOf([K, P]);
    const { evaluated } = familiarAnchors({ entries: ['boss-k', 'cand-p'].map(entry), account: account({ 'boss-k': 100 }), byKey: b });
    const p = evaluated.find((c) => c.key === 'cand-p');
    expect(p.anchor.matchedAxes).toBe(1); // only prayerStyles matched
    expect(p.evidence.catalogueConfidence).toBe('derived');
  });

  it('estimated — the common case (unreviewed authored estimates), on the real catalogue', () => {
    const entriesAll = mechanics.rows.map((r) => entry(r.key));
    const { evaluated } = familiarAnchors({ entries: entriesAll, account: account({ vardorvis: 58, zulrah: 274 }), limit: 999 });
    const cox = evaluated.find((c) => c.key === 'chambers-of-xeric');
    expect(cox.familiarity).toBeCloseTo(0.9333, 3);
    expect(cox.evidence.catalogueConfidence).toBe('estimated');
  });

  it('reviewed-estimate — the only matched estimate axis (gearSwitching) is reviewed on BOTH bosses', () => {
    // difficulty differs (a comparable difference, not matched); gearSwitching matched+reviewed-both; prayerStyles matched (derived)
    const anchor = row({ key: 'anchor-k', complexity: 'high', movement: 'high', positioning: 'high', gearSwitching: true, prayerStyles: ['magic'], reviewed: ['gearSwitching'] });
    const cand = row({ key: 'cand-r', complexity: 'low', movement: 'low', positioning: 'low', gearSwitching: true, prayerStyles: ['magic'], reviewed: ['gearSwitching'] });
    const b = mapOf([anchor, cand]);
    const { evaluated } = familiarAnchors({ entries: ['anchor-k', 'cand-r'].map(entry), account: account({ 'anchor-k': 100 }), byKey: b });
    const r = evaluated.find((c) => c.key === 'cand-r');
    const dims = r.evidence.matchedDimensions.map((d) => d.dimension);
    expect(dims).toContain('gearSwitching');
    expect(dims).toContain('prayerStyles');
    expect(r.evidence.catalogueConfidence).toBe('reviewed-estimate');
  });

  it('weaker-side rule — gearSwitching reviewed on only ONE boss falls back to estimated', () => {
    const anchor = row({ key: 'anchor-k', complexity: 'high', movement: 'high', positioning: 'high', gearSwitching: true, prayerStyles: ['magic'], reviewed: ['gearSwitching'] });
    const cand = row({ key: 'cand-r', complexity: 'low', movement: 'low', positioning: 'low', gearSwitching: true, prayerStyles: ['magic'], reviewed: [] }); // not reviewed on candidate
    const b = mapOf([anchor, cand]);
    const { evaluated } = familiarAnchors({ entries: ['anchor-k', 'cand-r'].map(entry), account: account({ 'anchor-k': 100 }), byKey: b });
    const r = evaluated.find((c) => c.key === 'cand-r');
    expect(r.evidence.catalogueConfidence).toBe('estimated');
  });

  it('within-difficulty all-axes rule — difficulty counts as reviewed only when ALL three level axes are reviewed on both', () => {
    // difficulty matches (agreement 1), but only complexity+movement reviewed (positioning missing) → difficulty.reviewed false
    const anchor = row({ key: 'anchor-k', complexity: 'high', movement: 'high', positioning: 'high', gearSwitching: true, prayerStyles: ['magic'], reviewed: ['complexity', 'movement'] });
    const cand = row({ key: 'cand-d', complexity: 'high', movement: 'high', positioning: 'high', gearSwitching: true, prayerStyles: ['magic'], reviewed: ['complexity', 'movement'] });
    const b = mapOf([anchor, cand]);
    const { evaluated } = familiarAnchors({ entries: ['anchor-k', 'cand-d'].map(entry), account: account({ 'anchor-k': 100 }), byKey: b });
    const d = evaluated.find((c) => c.key === 'cand-d');
    const difficulty = d.evidence.matchedDimensions.find((m) => m.dimension === 'difficulty');
    expect(difficulty).toBeDefined();
    expect(difficulty.reviewed).toBe(false); // 2 of 3 level axes reviewed is not enough
    expect(d.evidence.catalogueConfidence).toBe('estimated'); // difficulty estimated + unreviewed forces estimated
  });

  it('evidence confidence never reorders results (two equal-rank candidates stay key-ascending)', () => {
    // cand-a 1/3 via prayerSwitching (estimated); cand-b 1/3 via prayerStyles (derived); same anchor K, same corroboration 0, same anchor KC
    const A = row({ key: 'cand-a', prayerSwitching: true, specialAttacks: false, gearSwitching: false }); // pS matched, spec/gear differ → 1/3
    const B = row({ key: 'cand-b', prayerStyles: ['magic', 'missiles'], specialAttacks: false, gearSwitching: false }); // styles matched, spec/gear differ → 1/3
    const b = mapOf([K, A, B]);
    const { evaluated } = familiarAnchors({ entries: ['boss-k', 'cand-a', 'cand-b'].map(entry), account: account({ 'boss-k': 100 }), byKey: b });
    const a = evaluated.find((c) => c.key === 'cand-a');
    const bb = evaluated.find((c) => c.key === 'cand-b');
    expect(a.familiarity).toBeCloseTo(1 / 3, 10);
    expect(bb.familiarity).toBeCloseTo(1 / 3, 10);
    expect(a.evidence.catalogueConfidence).toBe('estimated');
    expect(bb.evidence.catalogueConfidence).toBe('derived');
    // key-ascending order holds regardless of evidence label
    expect(evaluated.map((c) => c.key)).toEqual(['cand-a', 'cand-b']);
  });
});

describe('familiarAnchors ↔ familiarBosses — intentional cross-model bucket differences (B7.11)', () => {
  const K = row({ key: 'boss-k', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
  // deep 0.0 (c5, matched 0): insufficient in B7.5, evaluated in B7.9
  const W = row({ key: 'cand-w', complexity: 'low', movement: 'low', positioning: 'low', prayerSwitching: false, specialAttacks: false, gearSwitching: false, prayerStyles: ['melee'] });
  // positive 2-axis (c2, matched 2): familiar in B7.5, insufficient in B7.9
  const Z = row({ key: 'cand-z', prayerSwitching: true, prayerStyles: ['magic', 'missiles'] });
  const byKey = mapOf([K, W, Z]);
  const entries = ['boss-k', 'cand-w', 'cand-z'].map(entry);
  const acc = account({ 'boss-k': 100 });

  it('a deep 0.0 comparison is insufficient in B7.5 but evaluated in B7.9', () => {
    const b75 = familiarBosses({ entries, account: acc, byKey });
    const b79 = familiarAnchors({ entries, account: acc, byKey });
    expect(b75.insufficient.map((c) => c.key)).toContain('cand-w');
    expect(b75.familiar.map((c) => c.key)).not.toContain('cand-w');
    expect(b79.evaluated.map((c) => c.key)).toContain('cand-w');
    expect(b79.evaluated.find((c) => c.key === 'cand-w').recommendable).toBe(false);
  });

  it('a positive 2-axis comparison is familiar in B7.5 but insufficient in B7.9', () => {
    const b75 = familiarBosses({ entries, account: acc, byKey });
    const b79 = familiarAnchors({ entries, account: acc, byKey });
    expect(b75.familiar.map((c) => c.key)).toContain('cand-z');
    expect(b79.insufficient.map((c) => c.key)).toContain('cand-z');
    expect(b79.evaluated.map((c) => c.key)).not.toContain('cand-z');
  });
});

// NOTE: these assert the CURRENT catalogue state. Several bosses here (doom-of-mokhaiotl, maggot-king,
// the-hueycoatl) are "no-feel" only because their mechanics are unreviewed estimates; the planned B7.12
// catalogue review (adding feel data) will legitimately move them out of `insufficient`, and the exact
// familiarity numbers may shift. Update these snapshots when that review lands.
describe('familiarAnchors — real catalogue, B7.7 profiles', () => {
  const entries = mechanics.rows.map((r) => entry(r.key));
  const run = (kc, rlKc) => familiarAnchors({ entries, account: account(kc, rlKc), limit: 999 });

  it('Profile A: no-feel bosses cannot dilute — they fall to insufficient, not inflated into evaluated-positive', () => {
    const { evaluated, insufficient } = run({ vardorvis: 58, yama: 108, zulrah: 274 });
    const insufKeys = insufficient.map((c) => c.key);
    for (const k of ['doom-of-mokhaiotl', 'maggot-king', 'the-hueycoatl']) expect(insufKeys).toContain(k);
    expect(evaluated.map((c) => c.key)).not.toContain('doom-of-mokhaiotl');
    for (const c of evaluated) expect(c.anchor.key).not.toBe('yama'); // yama killed+no-feel → anchors nothing
    const gauntlet = evaluated.find((c) => c.key === 'the-gauntlet');
    expect(gauntlet.familiarity).toBeCloseTo(1.0, 10);
    expect(gauntlet.anchor.key).toBe('zulrah');
    expect(gauntlet.recommendable).toBe(true);
    const cox = evaluated.find((c) => c.key === 'chambers-of-xeric');
    expect(cox.familiarity).toBeCloseTo(0.9333, 3); // anchor similarity, not the old 0.898 mean
    expect(cox.anchor.key).toBe('zulrah');
  });

  it('Profile A: evidence confidence is independent of familiarity (high match, estimated evidence)', () => {
    const { evaluated } = run({ vardorvis: 58, yama: 108, zulrah: 274 });
    const cox = evaluated.find((c) => c.key === 'chambers-of-xeric');
    expect(cox.familiarity).toBeCloseTo(0.9333, 3);
    expect(cox.evidence.catalogueConfidence).toBe('estimated');
  });

  it('Profile C: cerberus anchors on callisto at 1.0 with three corroborating wilderness kills', () => {
    const { evaluated } = run({ callisto: 100, artio: 50, venenatis: 100, spindel: 50 });
    const cerb = evaluated.find((c) => c.key === 'cerberus');
    expect(cerb.familiarity).toBeCloseTo(1.0, 10);
    expect(cerb.anchor.key).toBe('callisto');
    expect(cerb.corroboration).toBe(3);
    expect(cerb.corroboratingBosses.map((c) => c.key)).toEqual(['artio', 'spindel', 'venenatis']);
  });

  it('Profile D: a no-feel killed boss (tempoross) anchors nothing; a minimal-KC boss (scurrius) is flagged limited', () => {
    const { evaluated } = run({ scurrius: 4, tempoross: 7 }, { obor: 0, bryophyta: 0, 'giant-mole': 0 });
    for (const c of evaluated) expect(c.anchor.key).not.toBe('tempoross');
    const artio = evaluated.find((c) => c.key === 'artio');
    expect(artio.familiarity).toBeCloseTo(0.625, 3);
    expect(artio.anchor.key).toBe('scurrius');
    expect(artio.anchor.kcTier).toBe('minimal');
    expect(artio.corroboration).toBe(0);
  });
});

describe('familiarAnchors — purity, isolation, edges', () => {
  const entries = mechanics.rows.map((r) => entry(r.key));

  it('is deterministic (two calls deep-equal) and isolates accounts', () => {
    const accA = account({ zulrah: 274 });
    const accB = account({ callisto: 100, artio: 50 });
    const a1 = familiarAnchors({ entries, account: accA, limit: 999 });
    familiarAnchors({ entries, account: accB, limit: 999 });
    const a2 = familiarAnchors({ entries, account: accA, limit: 999 });
    expect(a1).toEqual(a2);
    expect(a1).not.toEqual(familiarAnchors({ entries, account: accB, limit: 999 }));
  });

  it('handles empty / no-arg / empty-account inputs without throwing', () => {
    expect(() => familiarAnchors()).not.toThrow();
    const none = familiarAnchors();
    expect(none.evaluated).toEqual([]);
    expect(none.status).toBe('cold-start');
    const empty = familiarAnchors({ entries, account: account({}) });
    expect(empty.evaluated).toEqual([]);
    expect(empty.status).toBe('cold-start');
    expect(empty.insufficient.length).toBeGreaterThan(0);
  });

  it('never mutates its inputs', () => {
    const deepFreeze = (o) => {
      if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); }
      return o;
    };
    const e = deepFreeze(structuredClone(entries));
    const acc = deepFreeze(structuredClone(account({ zulrah: 274, vardorvis: 58 })));
    const eSnap = structuredClone(entries);
    const accSnap = structuredClone(account({ zulrah: 274, vardorvis: 58 }));
    expect(() => familiarAnchors({ entries: e, account: acc, limit: 999 })).not.toThrow();
    expect(e).toEqual(eSnap);
    expect(acc).toEqual(accSnap);
  });

  it('respects the limit on the evaluated list', () => {
    const { evaluated, counts } = familiarAnchors({ entries, account: account({ zulrah: 274 }), limit: 3 });
    expect(evaluated.length).toBeLessThanOrEqual(3);
    expect(counts.returnedEvaluated).toBe(evaluated.length);
  });
});
