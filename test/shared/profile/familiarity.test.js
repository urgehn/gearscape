// B7.9 Hybrid-Anchor Familiarity tests.
import { describe, it, expect } from 'vitest';
import { familiarAnchors, kcTier } from '../../../src/shared/profile/familiarity.js';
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

describe('kcTier', () => {
  it('maps observed KC magnitude to deterministic display tiers, never a quality gate', () => {
    expect(kcTier(0)).toBe('none');
    expect(kcTier(null)).toBe('none');
    expect(kcTier(1)).toBe('minimal');
    expect(kcTier(24)).toBe('minimal');
    expect(kcTier(25)).toBe('modest');
    expect(kcTier(99)).toBe('modest');
    expect(kcTier(100)).toBe('substantial');
    expect(kcTier(499)).toBe('substantial');
    expect(kcTier(500)).toBe('extensive');
    expect(kcTier(5000)).toBe('extensive');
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
    const { familiar } = familiarAnchors({ entries, account: acc, byKey });
    // cand-x 1.0@3 axes beats cand-y 0.5@4 axes; cand-w 0.0 is retained last.
    expect(familiar.map((c) => c.key)).toEqual(['cand-x', 'cand-y', 'cand-w']);
    expect(familiar[0].familiarity).toBeCloseTo(1.0, 10);
    expect(familiar[1].familiarity).toBeCloseTo(0.5, 10);
    expect(familiar[0].anchor.comparableAxes).toBe(3);
    expect(familiar[1].anchor.comparableAxes).toBe(4);
  });

  it('a 1.0 similarity over only 2 comparable axes is ineligible (insufficient), not ranked', () => {
    const { familiar, insufficient } = familiarAnchors({ entries, account: acc, byKey });
    expect(familiar.map((c) => c.key)).not.toContain('cand-z');
    const z = insufficient.find((c) => c.key === 'cand-z');
    expect(z).toBeDefined();
    expect(z.bestComparableAxes).toBe(2);
    expect(z).not.toHaveProperty('anchor');
  });

  it('a 0.0 similarity with sufficient comparison depth is a retained genuine poor match, not insufficient', () => {
    const { familiar, insufficient } = familiarAnchors({ entries, account: acc, byKey });
    const w = familiar.find((c) => c.key === 'cand-w');
    expect(w).toBeDefined();
    expect(w.familiarity).toBe(0);
    expect(w.anchor.relevant).toBe(false);
    expect(w.anchor.comparableAxes).toBeGreaterThanOrEqual(3);
    expect(insufficient.map((c) => c.key)).not.toContain('cand-w');
  });

  it('a candidate with no comparable pair has no anchor and goes to insufficient', () => {
    // one killed boss sharing nothing comparable with the candidate
    const loner = row({ key: 'loner', prayerStyles: ['melee'] }); // only prayerStyles knowable
    const cand = row({ key: 'cand-none', complexity: 'high', movement: 'high', positioning: 'high' }); // no overlap axis
    const b = mapOf([loner, cand]);
    const e = ['loner', 'cand-none'].map(entry);
    const { familiar, insufficient } = familiarAnchors({ entries: e, account: account({ loner: 50 }), byKey: b });
    expect(familiar).toHaveLength(0);
    expect(insufficient.map((c) => c.key)).toContain('cand-none');
  });

  it('ranks a candidate whose only anchor is a low-KC boss, flagged as limited experience (no KC floor)', () => {
    const { familiar } = familiarAnchors({ entries: [entry('boss-k'), entry('cand-x')], account: account({ 'boss-k': 3 }), byKey });
    const x = familiar.find((c) => c.key === 'cand-x');
    expect(x).toBeDefined();
    expect(x.anchor.kc).toBe(3);
    expect(x.anchor.kcTier).toBe('minimal');
    expect(x.familiarity).toBeCloseTo(1.0, 10);
  });

  it('corroboration counts other comparable pairs ≥0.5 and never the anchor twice', () => {
    const K1 = row({ key: 'k1', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
    const K2 = row({ key: 'k2', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
    const b = mapOf([K1, K2, X]);
    const { familiar } = familiarAnchors({ entries: [entry('k1'), entry('k2'), entry('cand-x')], account: account({ k1: 200, k2: 50 }), byKey: b });
    const x = familiar.find((c) => c.key === 'cand-x');
    expect(x.anchor.key).toBe('k1'); // higher KC breaks the sim tie
    expect(x.corroboration).toBe(1); // k2 corroborates; the anchor (k1) is not double-counted
    expect(x.corroboratingBosses.map((c) => c.key)).toEqual(['k2']);
  });

  it('comparisonDepth describes the anchor pair, not the deepest available comparison', () => {
    const C = row({ key: 'cand-c', complexity: 'high', movement: 'high', positioning: 'high', prayerSwitching: true, specialAttacks: true, gearSwitching: true, prayerStyles: ['magic', 'missiles'] });
    const kShallow = row({ key: 'k-shallow', prayerSwitching: true, specialAttacks: true, prayerStyles: ['magic', 'missiles'] }); // c3, sim 1.0
    const kDeep = row({ key: 'k-deep', complexity: 'low', movement: 'low', positioning: 'low', prayerSwitching: true, specialAttacks: false, gearSwitching: false, prayerStyles: ['magic', 'missiles'] }); // c5, sim 0.4
    const b = mapOf([C, kShallow, kDeep]);
    const { familiar } = familiarAnchors({ entries: ['cand-c', 'k-shallow', 'k-deep'].map(entry), account: account({ 'k-shallow': 100, 'k-deep': 100 }), byKey: b });
    const c = familiar.find((x) => x.key === 'cand-c');
    expect(c.anchor.key).toBe('k-shallow'); // higher similarity anchors
    expect(c.anchor.comparableAxes).toBe(3);
    expect(c.comparisonDepth).toBe('moderate'); // the anchor's depth (3), NOT k-deep's deeper 5
  });

  it('a genuine poor match (no matched mechanics) reports evidence confidence none', () => {
    const { familiar } = familiarAnchors({ entries, account: acc, byKey });
    const w = familiar.find((c) => c.key === 'cand-w');
    expect(w.evidence.confidence).toBe('none');
    expect(w.evidence.matchedDimensions).toEqual([]);
  });

  it('a match carried only by derived data (prayerStyles) reports evidence confidence derived', () => {
    const P = row({ key: 'cand-p', complexity: 'low', movement: 'low', positioning: 'low', prayerSwitching: false, specialAttacks: false, gearSwitching: false, prayerStyles: ['magic'] });
    const b = mapOf([K, P]);
    const { familiar } = familiarAnchors({ entries: ['boss-k', 'cand-p'].map(entry), account: account({ 'boss-k': 100 }), byKey: b });
    const p = familiar.find((x) => x.key === 'cand-p');
    expect(p.anchor.matchedAxes).toBe(1); // only prayerStyles matched
    expect(p.evidence.confidence).toBe('derived');
  });
});

// NOTE: these assert the CURRENT catalogue state. Several bosses here (doom-of-mokhaiotl, maggot-king,
// the-hueycoatl) are "no-feel" only because their mechanics are unreviewed estimates; the planned B7.8
// Problem-D catalogue review (adding feel data) will legitimately move them out of `insufficient`, and
// the exact familiarity numbers may shift. Update these snapshots when that review lands.
describe('familiarAnchors — real catalogue, B7.7 profiles', () => {
  const entries = mechanics.rows.map((r) => entry(r.key));
  const run = (kc, rlKc) => familiarAnchors({ entries, account: account(kc, rlKc), limit: 999 });

  it('Profile A: no-feel bosses cannot dilute — they fall to insufficient, not inflated into familiar', () => {
    const { familiar, insufficient } = run({ vardorvis: 58, yama: 108, zulrah: 274 });
    const insufKeys = insufficient.map((c) => c.key);
    // no-feel CANDIDATES fall to insufficient instead of being inflated by a 2-axis coincidence
    for (const k of ['doom-of-mokhaiotl', 'maggot-king', 'the-hueycoatl']) expect(insufKeys).toContain(k);
    const famKeys = familiar.map((c) => c.key);
    expect(famKeys).not.toContain('doom-of-mokhaiotl');
    // yama is killed experience, not a candidate; being no-feel it anchors no familiar candidate
    for (const c of familiar) expect(c.anchor.key).not.toBe('yama');
    // the-gauntlet pair anchors on Zulrah at 1.0
    const gauntlet = familiar.find((c) => c.key === 'the-gauntlet');
    expect(gauntlet.familiarity).toBeCloseTo(1.0, 10);
    expect(gauntlet.anchor.key).toBe('zulrah');
    // chambers familiarity is the ANCHOR similarity (0.9333), not the old comparability-blind mean (0.898)
    const cox = familiar.find((c) => c.key === 'chambers-of-xeric');
    expect(cox.familiarity).toBeCloseTo(0.9333, 3);
    expect(cox.anchor.key).toBe('zulrah');
  });

  it('Profile A: evidence confidence is independent of familiarity (high match, estimated evidence)', () => {
    const { familiar } = run({ vardorvis: 58, yama: 108, zulrah: 274 });
    const cox = familiar.find((c) => c.key === 'chambers-of-xeric');
    expect(cox.familiarity).toBeCloseTo(0.9333, 3); // strong match
    expect(cox.evidence.confidence).toBe('estimated'); // but it rests on unreviewed estimates
  });

  it('Profile C: cerberus anchors on callisto at 1.0 with three corroborating wilderness kills', () => {
    const { familiar } = run({ callisto: 100, artio: 50, venenatis: 100, spindel: 50 });
    const cerb = familiar.find((c) => c.key === 'cerberus');
    expect(cerb.familiarity).toBeCloseTo(1.0, 10);
    expect(cerb.anchor.key).toBe('callisto');
    expect(cerb.corroboration).toBe(3);
    // corroborating bosses are ordered by similarity desc (artio 1.0, spindel 0.75, venenatis 0.583)
    expect(cerb.corroboratingBosses.map((c) => c.key)).toEqual(['artio', 'spindel', 'venenatis']);
  });

  it('Profile D: a no-feel killed boss (tempoross) anchors nothing; a minimal-KC boss (scurrius) is flagged limited', () => {
    const { familiar } = run({ scurrius: 4, tempoross: 7 }, { obor: 0, bryophyta: 0, 'giant-mole': 0 });
    // tempoross is killed experience, not a candidate; being no-feel it can never be a candidate's anchor
    for (const c of familiar) expect(c.anchor.key).not.toBe('tempoross');
    const artio = familiar.find((c) => c.key === 'artio');
    expect(artio.familiarity).toBeCloseTo(0.625, 3);
    expect(artio.anchor.key).toBe('scurrius');
    expect(artio.anchor.kcTier).toBe('minimal');
    expect(artio.corroboration).toBe(0);
  });

  it('KC does not dominate ranking: a higher-KC no-feel boss (tempoross 7) never anchors over a lower-KC comparable one (scurrius 4)', () => {
    const { familiar } = run({ scurrius: 4, tempoross: 7 }, { obor: 0 });
    expect(familiar.length).toBeGreaterThan(0);
    for (const c of familiar) expect(c.anchor.key).toBe('scurrius'); // scurrius is the only comparable experience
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
    expect(familiarAnchors().familiar).toEqual([]);
    const empty = familiarAnchors({ entries, account: account({}) });
    // nothing killed → no candidate can anchor → all comparable candidates are insufficient, familiar empty
    expect(empty.familiar).toEqual([]);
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

  it('respects the limit on the familiar list', () => {
    const { familiar } = familiarAnchors({ entries, account: account({ zulrah: 274 }), limit: 3 });
    expect(familiar.length).toBeLessThanOrEqual(3);
  });
});
