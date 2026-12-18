// B7.5 Mechanics Similarity Engine.
import { describe, it, expect } from 'vitest';
import { bossSimilarity, familiarBosses } from '../../../src/shared/profile/similarity.js';
import mechanics from '../../../src/shared/data/boss-mechanics.json';

// A mechanics row is just a plain object of the fields the engine reads.
const row = (fields = {}) => fields;
const full = (over = {}) => ({
  complexity: 'high',
  movement: 'high',
  positioning: 'high',
  prayerSwitching: true,
  specialAttacks: true,
  gearSwitching: true,
  prayerStyles: ['magic'],
  ...over,
});

// Minimal BossEntry + account, mirroring the observed model's readers.
const entry = (key, hiscores = key, rlKey = key.toLowerCase()) => ({ key, name: key, hiscores, rlKey });
const account = (activities = {}) => ({ sections: Object.keys(activities).length ? { activities: { value: activities, at: 0, source: 'hiscores' } } : {} });

describe('bossSimilarity — per-dimension accumulation', () => {
  it('counts a shared positive boolean as a match and a one-sided boolean as a known difference', () => {
    const r = bossSimilarity(row({ prayerSwitching: true, specialAttacks: true }), row({ prayerSwitching: true, specialAttacks: false }));
    // prayerSwitching both true -> match+total; specialAttacks one-true -> total only
    expect(r.similarity).toBe(1 / 2);
    expect(r.comparableAxes).toBe(2);
    expect(r.matchedAxes).toBe(1);
    expect(r.reasons).toContainEqual({ dimension: 'prayerSwitching', shared: true });
    expect(r.differences).toContainEqual({ dimension: 'specialAttacks', a: true, b: false });
  });

  it('treats shared absence (both false) as neutral — contributes nothing', () => {
    const withAbsence = bossSimilarity(row({ prayerSwitching: true, gearSwitching: false }), row({ prayerSwitching: true, gearSwitching: false }));
    const without = bossSimilarity(row({ prayerSwitching: true }), row({ prayerSwitching: true }));
    expect(withAbsence.similarity).toBe(without.similarity); // both 1, gearSwitching both-false added nothing
    expect(withAbsence.comparableAxes).toBe(without.comparableAxes);
  });

  it('never treats unknown as a mismatch (adding an unknown axis leaves similarity unchanged)', () => {
    const base = bossSimilarity(row({ prayerSwitching: true }), row({ prayerSwitching: true }));
    const withUnknown = bossSimilarity(row({ prayerSwitching: true, specialAttacks: true }), row({ prayerSwitching: true })); // specialAttacks unknown on B
    expect(withUnknown.similarity).toBe(base.similarity);
    expect(withUnknown.comparableAxes).toBe(base.comparableAxes);
  });
});

describe('bossSimilarity — difficulty cluster', () => {
  const diff = (c, m, p) => row({ complexity: c, movement: m, positioning: p });

  it('is a graded agreement collapsed into one dimension', () => {
    expect(bossSimilarity(diff('high', 'high', 'high'), diff('high', 'high', 'high')).similarity).toBe(1);
    expect(bossSimilarity(diff('high', 'high', 'high'), diff('low', 'low', 'low')).similarity).toBe(0); // 2 apart each -> 0
    expect(bossSimilarity(diff('high', 'high', 'high'), diff('medium', 'medium', 'medium')).similarity).toBe(0.5); // one step each
  });

  it('pins the high/medium midpoint at 0.5 for a single level', () => {
    // two levels equal, one a single step apart -> (1 + 1 + 0.5) / 3
    const r = bossSimilarity(diff('high', 'high', 'high'), diff('high', 'high', 'medium'));
    expect(r.similarity).toBeCloseTo((1 + 1 + 0.5) / 3, 10);
    expect(r.comparableAxes).toBe(1); // the three levels are ONE dimension
  });

  it('is comparable only when all three levels are known on both sides', () => {
    const r = bossSimilarity(diff('high', 'high', 'high'), row({ complexity: 'high', movement: 'high' })); // positioning missing
    expect(r.similarity).toBeNull();
    expect(r.comparableAxes).toBe(0);
  });

  it('lists difficulty as a reason only when it agrees (>= 0.5), else as a difference', () => {
    const agree = bossSimilarity(diff('high', 'high', 'high'), diff('high', 'high', 'medium')); // 0.833
    expect(agree.reasons).toContainEqual({ dimension: 'difficulty', agreement: (1 + 1 + 0.5) / 3, levels: { complexity: ['high', 'high'], movement: ['high', 'high'], positioning: ['high', 'medium'] } });
    expect(agree.differences.some((d) => d.dimension === 'difficulty')).toBe(false);

    const disagree = bossSimilarity(diff('high', 'high', 'high'), diff('low', 'low', 'low')); // 0
    expect(disagree.reasons.some((r) => r.dimension === 'difficulty')).toBe(false);
    expect(disagree.differences.some((d) => d.dimension === 'difficulty')).toBe(true);
  });

  it('cannot dominate a shared standalone mechanic (difficulty is one dimension, not three)', () => {
    // X: difficulty fully shared, specialAttacks differs -> 1/2
    const x = bossSimilarity(full({ gearSwitching: undefined, prayerSwitching: undefined, prayerStyles: undefined, specialAttacks: true }), full({ gearSwitching: undefined, prayerSwitching: undefined, prayerStyles: undefined, specialAttacks: false }));
    // Y: difficulty fully opposed, specialAttacks shared -> 1/2
    const y = bossSimilarity(row({ complexity: 'high', movement: 'high', positioning: 'high', specialAttacks: true }), row({ complexity: 'low', movement: 'low', positioning: 'low', specialAttacks: true }));
    expect(x.similarity).toBe(0.5);
    expect(y.similarity).toBe(0.5); // equal: three difficulty fields weigh the same as one standalone mechanic
  });
});

describe('bossSimilarity — prayerStyles', () => {
  it('uses Jaccard over the overhead styles', () => {
    const r = bossSimilarity(row({ prayerStyles: ['magic', 'missiles'] }), row({ prayerStyles: ['melee', 'missiles'] }));
    expect(r.similarity).toBeCloseTo(1 / 3, 10); // intersection {missiles}, union {magic,missiles,melee}
    expect(r.reasons).toContainEqual({ dimension: 'prayerStyles', shared: ['missiles'] });
  });

  it('treats both-empty as neutral (skipped) and [] vs non-empty as a known difference', () => {
    const bothEmpty = bossSimilarity(row({ prayerStyles: [], prayerSwitching: true }), row({ prayerStyles: [], prayerSwitching: true }));
    expect(bothEmpty.comparableAxes).toBe(1); // only prayerSwitching; empty prayerStyles skipped
    const oneEmpty = bossSimilarity(row({ prayerStyles: [] }), row({ prayerStyles: ['magic'] }));
    expect(oneEmpty.similarity).toBe(0); // comparable, Jaccard 0
    expect(oneEmpty.comparableAxes).toBe(1);
    expect(oneEmpty.matchedAxes).toBe(0);
  });
});

describe('bossSimilarity — invariants', () => {
  it('is symmetric', () => {
    const a = full({ prayerStyles: ['magic', 'missiles'] });
    const b = full({ complexity: 'medium', gearSwitching: false, prayerStyles: ['melee', 'missiles'] });
    expect(bossSimilarity(a, b).similarity).toBe(bossSimilarity(b, a).similarity);
  });

  it('self-similarity is 1 for a boss with a presence axis, null for an absence-only boss', () => {
    // kraken: levels low/low/low (positive claims) -> 1
    const kraken = mechanics.rows.find((r) => r.key === 'kraken');
    expect(bossSimilarity(kraken, kraken).similarity).toBe(1);
    // wintertodt: prayerSwitching false + prayerStyles [] -> every known value is an absence -> null
    const wintertodt = mechanics.rows.find((r) => r.key === 'wintertodt');
    expect(bossSimilarity(wintertodt, wintertodt).similarity).toBeNull();
  });

  it('is null when nothing is comparable and exposes the axis counts', () => {
    const r = bossSimilarity(row({ prayerSwitching: false }), row({ prayerSwitching: false }));
    expect(r.similarity).toBeNull();
    expect(r.comparableAxes).toBe(0);
    expect(r.strength).toBe('none');
    expect(r.maxAxes).toBe(5);
  });

  it('reports strength from the number of comparable dimensions', () => {
    expect(bossSimilarity(full(), full()).strength).toBe('high'); // 5 comparable
    expect(bossSimilarity(row({ prayerSwitching: true, prayerStyles: ['magic'] }), row({ prayerSwitching: true, prayerStyles: ['magic'] })).strength).toBe('low'); // 2
    expect(bossSimilarity(row({ prayerSwitching: true, specialAttacks: true, gearSwitching: true }), row({ prayerSwitching: true, specialAttacks: true, gearSwitching: true })).strength).toBe('medium'); // 3
  });

  it('ignores excluded fields entirely (style/social/wilderness/slayerTask/length/reward)', () => {
    const base = bossSimilarity(row({ prayerSwitching: true }), row({ prayerSwitching: true }));
    const noisy = bossSimilarity(
      row({ prayerSwitching: true, style: 'magic', social: 'solo', wilderness: true, slayerTask: true, length: 'long', rewardGp: true, rewardExtra: ['uniques'] }),
      row({ prayerSwitching: true, style: 'ranged', social: 'group', wilderness: false, slayerTask: false, length: 'short', rewardGp: false, rewardExtra: ['pet'] }),
    );
    expect(noisy.similarity).toBe(base.similarity);
    expect(noisy.comparableAxes).toBe(base.comparableAxes);
  });

  it('keeps similarity within [0,1] (or null) and matchedAxes <= comparableAxes <= maxAxes over the real catalogue', () => {
    const rows = mechanics.rows;
    for (let i = 0; i < rows.length; i += 7) {
      for (let j = 0; j < rows.length; j += 11) {
        const r = bossSimilarity(rows[i], rows[j]);
        if (r.similarity !== null) {
          expect(r.similarity).toBeGreaterThanOrEqual(0);
          expect(r.similarity).toBeLessThanOrEqual(1);
        }
        expect(r.matchedAxes).toBeLessThanOrEqual(r.comparableAxes);
        expect(r.comparableAxes).toBeLessThanOrEqual(r.maxAxes);
      }
    }
  });
});

describe('familiarBosses', () => {
  // Synthetic catalogue for deterministic ranking/eligibility control.
  const BY = new Map([
    ['e', full({ prayerStyles: ['magic'] })], // the experienced boss
    ['broad', full({ positioning: 'medium', prayerStyles: ['magic'] })], // 5 comparable, ~0.97, high
    ['thin', row({ prayerSwitching: true, prayerStyles: ['magic'] })], // 2 comparable, 1.0, low
    ['one', row({ prayerStyles: ['magic'] })], // 1 comparable -> ineligible
    ['skill', row({ prayerSwitching: false, prayerStyles: [] })], // absence-only
  ]);
  const ENTRIES = [entry('e'), entry('broad'), entry('thin'), entry('one'), entry('skill')];

  it('ranks a broad high-strength match above a thin single-dimension 1.0 match', () => {
    const { familiar } = familiarBosses({ entries: ENTRIES, account: account({ e: 100 }), byKey: BY });
    const keys = familiar.map((f) => f.key);
    expect(keys.indexOf('broad')).toBeLessThan(keys.indexOf('thin')); // strength band wins over raw familiarity
    const broad = familiar.find((f) => f.key === 'broad');
    const thin = familiar.find((f) => f.key === 'thin');
    expect(broad.strength).toBe('high');
    expect(thin.strength).toBe('low');
    expect(thin.familiarity).toBeGreaterThan(broad.familiarity); // thin's raw value is higher, yet it ranks below
  });

  it('routes a single-comparable-axis candidate and an absence-only candidate to insufficient, never ranked', () => {
    const { familiar, insufficient } = familiarBosses({ entries: ENTRIES, account: account({ e: 100 }), byKey: BY });
    const insufficientKeys = insufficient.map((c) => c.key);
    expect(familiar.map((f) => f.key)).not.toContain('one');
    expect(familiar.map((f) => f.key)).not.toContain('skill');
    expect(insufficientKeys).toContain('one'); // 1 comparable axis -> not rankable
    expect(insufficientKeys).toContain('skill'); // no comparable positive -> not rankable
  });

  it('excludes bosses the account has already killed (only OTHER bosses)', () => {
    const { familiar, insufficient } = familiarBosses({ entries: ENTRIES, account: account({ e: 100 }), byKey: BY });
    expect([...familiar, ...insufficient].map((c) => c.key)).not.toContain('e');
  });

  it('explains each familiar boss with its KC-heavy driver', () => {
    const { familiar } = familiarBosses({ entries: ENTRIES, account: account({ e: 100 }), byKey: BY });
    const broad = familiar.find((f) => f.key === 'broad');
    expect(broad.basis[0].key).toBe('e');
    expect(broad.basis[0].reasons).toContainEqual({ dimension: 'prayerSwitching', shared: true });
  });

  it('skips a null (incomparable) pair from both sides of the weighted mean', () => {
    // candidate comparable to `e` (combat) but NOT to `pure` (absence-only, no comparable axis)
    const by = new Map([
      ['e', full({ prayerStyles: ['magic'] })],
      ['pure', row({ prayerSwitching: false, prayerStyles: [] })], // vs cand: prayerSwitching one-true + prayerStyles [] diff -> defined, but we make it incomparable instead
      ['cand', row({ specialAttacks: true, gearSwitching: true })], // vs e: 2 comparable both-true; vs pure: both unknown bool + arrays -> null
    ]);
    const entries = [entry('e'), entry('pure'), entry('cand')];
    const { familiar } = familiarBosses({ entries, account: account({ e: 50, pure: 9999 }), byKey: by });
    const cand = familiar.find((f) => f.key === 'cand');
    // cand is comparable only to e (sim 1.0 over specialAttacks+gearSwitching); the huge-KC `pure` is
    // incomparable (null) and must NOT drag the mean toward 0 -> familiarity stays 1.0.
    expect(cand).toBeDefined();
    expect(cand.familiarity).toBe(1);
    expect(cand.basis.map((b) => b.key)).toEqual(['e']);
  });

  it('weights familiarity by log1p KC — the heavy-KC experienced boss pulls the mean (not a plain mean)', () => {
    // cand matches k1 perfectly (sim 1.0) and k2 half (sim 0.5), both comparable on 2 axes
    const by = new Map([
      ['k1', row({ prayerSwitching: true, specialAttacks: true })],
      ['k2', row({ prayerSwitching: true, specialAttacks: false })],
      ['cand', row({ prayerSwitching: true, specialAttacks: true })],
    ]);
    const entries = [entry('k1'), entry('k2'), entry('cand')];
    const w = (kc) => Math.log1p(kc);
    const expected = (kc1, kc2) => (w(kc1) * 1.0 + w(kc2) * 0.5) / (w(kc1) + w(kc2));

    const heavyK1 = familiarBosses({ entries, account: account({ k1: 5000, k2: 1 }), byKey: by }).familiar.find((f) => f.key === 'cand');
    const heavyK2 = familiarBosses({ entries, account: account({ k1: 1, k2: 5000 }), byKey: by }).familiar.find((f) => f.key === 'cand');

    expect(heavyK1.familiarity).toBeCloseTo(expected(5000, 1), 10); // ~0.96, toward k1's 1.0
    expect(heavyK2.familiarity).toBeCloseTo(expected(1, 5000), 10); // ~0.54, toward k2's 0.5
    // a plain (unweighted) mean would give 0.75 for both — the weighting must move them apart
    expect(heavyK1.familiarity).toBeGreaterThan(0.75);
    expect(heavyK2.familiarity).toBeLessThan(0.75);
    // and the heavy-KC driver leads the basis
    expect(heavyK1.basis[0].key).toBe('k1');
    expect(heavyK2.basis[0].key).toBe('k2');
  });

  it('is deterministic and isolated per account', () => {
    const a = familiarBosses({ entries: ENTRIES, account: account({ e: 100 }), byKey: BY });
    const b = familiarBosses({ entries: ENTRIES, account: account({ e: 100 }), byKey: BY });
    expect(a).toEqual(b);
    const other = familiarBosses({ entries: ENTRIES, account: account({ e: 1 }), byKey: BY });
    expect(other.familiar.map((f) => f.key)).toEqual(a.familiar.map((f) => f.key)); // same ordering, independent run
  });

  it('runs on the real catalogue for the acceptance scenario and excludes the killed bosses', () => {
    const entries = mechanics.rows.map((r) => entry(r.key));
    const { familiar, insufficient } = familiarBosses({ entries, account: account({ zulrah: 274, vardorvis: 58, yama: 108 }) });
    const all = [...familiar, ...insufficient].map((c) => c.key);
    expect(all).not.toContain('zulrah');
    expect(all).not.toContain('vardorvis');
    expect(all).not.toContain('yama');
    expect(familiar.length).toBeGreaterThan(0);
    expect(familiar.every((f) => f.strength !== 'none' && f.basis.length > 0)).toBe(true);
    // every familiar boss cites a real driver and a defensible strength
    expect(familiar[0].basis[0].reasons.length).toBeGreaterThan(0);
  });

  it('gives a skilling-only account no confident familiar combat bosses', () => {
    const by = new Map([
      ['wt', row({ prayerSwitching: false, prayerStyles: [] })], // skilling boss, killed
      ['combat', full({ prayerStyles: ['magic'] })], // a real combat boss, candidate
    ]);
    const entries = [entry('wt'), entry('combat')];
    const { familiar, insufficient } = familiarBosses({ entries, account: account({ wt: 500 }), byKey: by });
    expect(familiar.map((f) => f.key)).not.toContain('combat'); // 0.0 defined, matchedAxes 0 -> not "familiar"
    expect(insufficient.map((c) => c.key)).toContain('combat');
  });
});
