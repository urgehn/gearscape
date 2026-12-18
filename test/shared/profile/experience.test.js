// B7.1 PvM Experience Profile — observed boss experience.
import { describe, it, expect } from 'vitest';
import {
  arrayExposure,
  boolExposure,
  buildCoreMechanics,
  buildObserved,
  kcStateOf,
  levelExposure,
  weightOf,
} from '../../../src/shared/profile/experience.js';

// A minimal BossEntry: the observed model only reads key, name, hiscores and rlKey.
const entry = (key, hiscores = key, rlKey = key.toLowerCase()) => ({ key, name: key, hiscores, rlKey });

// A minimal account: sections map name -> { value, at, source }. An empty section is omitted,
// mirroring the real sync (a section is never stored when its table would be empty).
const account = (activities = {}, rlKillcount = {}) => {
  const sections = {};
  if (Object.keys(activities).length) sections.activities = { value: activities, at: 0, source: 'hiscores' };
  if (Object.keys(rlKillcount).length) sections.rlKillcount = { value: rlKillcount, at: 0, source: 'runelite' };
  return { sections };
};

describe('weightOf', () => {
  it('uses log1p for positive KC and gives zero/unknown no weight', () => {
    expect(weightOf(58)).toBeCloseTo(Math.log1p(58), 10);
    expect(weightOf(1)).toBeCloseTo(Math.log1p(1), 10);
    expect(weightOf(0)).toBe(0);
    expect(weightOf(null)).toBe(0);
    expect(weightOf(-5)).toBe(0);
  });
});

describe('kcStateOf', () => {
  it('maps the higher of the two sources to a three-valued state', () => {
    expect(kcStateOf(entry('zulrah', 'Zulrah'), account({ Zulrah: 274 }))).toEqual({ kc: 274, state: 'known' });
    // a confirmed zero (explicit RuneLite 0) is known, not unknown
    expect(kcStateOf(entry('zulrah', 'Zulrah'), account({}, { zulrah: 0 }))).toEqual({ kc: 0, state: 'zero' });
    // absent from both sources is unknown, never a zero
    expect(kcStateOf(entry('yama', 'Yama'), account({ Zulrah: 5 }))).toEqual({ kc: null, state: 'unknown' });
    // the higher source wins
    expect(kcStateOf(entry('vorkath', 'Vorkath'), account({ Vorkath: 10 }, { vorkath: 40 })).kc).toBe(40);
  });
});

describe('buildObserved', () => {
  it('weights the acceptance scenario so Zulrah contributes without overwhelming', () => {
    const entries = [entry('vardorvis', 'Vardorvis'), entry('yama', 'Yama'), entry('zulrah', 'Zulrah')];
    const { killed, totalWeight } = buildObserved({ entries, account: account({ Vardorvis: 58, Yama: 108, Zulrah: 274 }) });
    expect(killed.map((b) => b.key)).toEqual(['zulrah', 'yama', 'vardorvis']); // kc descending
    const share = (key) => killed.find((b) => b.key === key).weight / totalWeight;
    expect(share('zulrah')).toBeGreaterThan(0.35);
    expect(share('zulrah')).toBeLessThan(0.45);
    expect(share('yama')).toBeGreaterThan(0.25);
    expect(share('vardorvis')).toBeGreaterThan(0.25);
    // raw-kc share for Zulrah would be ~0.60; the log1p damping must pull it well under that.
    expect(share('zulrah')).toBeLessThan(274 / (58 + 108 + 274));
  });

  it('does not let a heavily farmed boss dominate the profile', () => {
    const entries = ['a', 'b', 'c', 'd'].map((k) => entry(k, k.toUpperCase()));
    const { killed, totalWeight } = buildObserved({ entries, account: account({ A: 10000, B: 50, C: 50, D: 50 }) });
    const aShare = killed.find((b) => b.key === 'a').weight / totalWeight;
    expect(aShare).toBeLessThan(0.5); // raw share would be 10000/10150 ≈ 0.985
  });

  it('keeps an unknown KC distinct from a confirmed zero', () => {
    const entries = [entry('vardorvis', 'Vardorvis'), entry('yama', 'Yama'), entry('zulrah', 'Zulrah')];
    const acc = account({ Vardorvis: 5 }, { zulrah: 0 }); // yama is in neither source
    const obs = buildObserved({ entries, account: acc });
    expect(obs.killed.map((b) => b.key)).toEqual(['vardorvis']);
    expect(obs.breadth).toEqual({ killed: 1, knownZero: 1, unknown: 1, catalogueTotal: 3, coverage: 2 / 3 });
  });

  it('reports breadth and coverage; broad experience covers more than concentrated', () => {
    const entries = ['a', 'b', 'c', 'd', 'e'].map((k) => entry(k, k.toUpperCase()));
    const broad = buildObserved({ entries, account: account({ A: 10, B: 20, C: 30 }, { d: 0 }) });
    expect(broad.breadth).toEqual({ killed: 3, knownZero: 1, unknown: 1, catalogueTotal: 5, coverage: 0.8 });
    const concentrated = buildObserved({ entries, account: account({ A: 500 }) });
    expect(concentrated.breadth).toEqual({ killed: 1, knownZero: 0, unknown: 4, catalogueTotal: 5, coverage: 0.2 });
    expect(broad.breadth.killed).toBeGreaterThan(concentrated.breadth.killed);
  });

  it('caps mostExperienced at the top five by kill count, carrying {key,name,kc} only', () => {
    const entries = Array.from({ length: 8 }, (_, i) => entry(`b${i}`, `B${i}`));
    const acc = account(Object.fromEntries(entries.map((e, i) => [e.hiscores, (i + 1) * 10])));
    const { mostExperienced } = buildObserved({ entries, account: acc });
    expect(mostExperienced).toHaveLength(5);
    expect(mostExperienced[0].kc).toBe(80);
    expect(mostExperienced.every((b) => Object.keys(b).sort().join() === 'kc,key,name')).toBe(true);
  });

  it('is deterministic and takes no time parameter', () => {
    const entries = ['a', 'b', 'c'].map((k) => entry(k, k.toUpperCase()));
    const acc = account({ A: 10, B: 20, C: 30 });
    expect(buildObserved({ entries, account: acc })).toEqual(buildObserved({ entries, account: acc }));
  });

  it('never mutates the account and handles an empty catalogue', () => {
    const acc = account({ A: 5 }, { b: 10 });
    const before = JSON.parse(JSON.stringify(acc));
    buildObserved({ entries: [entry('a', 'A'), entry('b', 'B')], account: acc });
    expect(acc).toEqual(before); // account, including nested sections, is deep-unchanged
    expect(buildObserved({ entries: [], account: acc })).toEqual({
      killed: [],
      mostExperienced: [],
      breadth: { killed: 0, knownZero: 0, unknown: 0, catalogueTotal: 0, coverage: 0 },
      totalWeight: 0,
    });
  });
});

// Synthetic killed list + mechanics map: the exposure functions read only boss.key and boss.weight,
// so explicit weights pin the arithmetic independently of the real catalogue.
const killedOf = (...pairs) => pairs.map(([key, weight]) => ({ key, name: key, kc: 1, weight }));
const mechMap = (entries) => new Map(entries);

describe('boolExposure', () => {
  it('counts true in positiveWeight+knownWeight, false in knownWeight only, null/absent in unknownWeight', () => {
    const killed = killedOf(['a', 3], ['b', 1], ['c', 6]);
    const byKey = mechMap([
      ['a', { prayerSwitching: true }],
      ['b', { prayerSwitching: false }],
      ['c', {}], // field absent → unknown
    ]);
    const r = boolExposure(killed, byKey, 'prayerSwitching');
    expect(r.positiveWeight).toBe(3);
    expect(r.knownWeight).toBe(4); // true + false
    expect(r.unknownWeight).toBe(6); // absent
    expect(r.exposure).toBe(3 / 4); // false never lowers it below its own absence; it is just known-not-positive
  });

  it('exposure is null when nothing is known, and null KC data never becomes a false', () => {
    const r = boolExposure(killedOf(['a', 2]), mechMap([['a', { gearSwitching: null }]]), 'gearSwitching');
    expect(r.exposure).toBeNull();
    expect(r.knownWeight).toBe(0);
    expect(r.unknownWeight).toBe(2);
  });

  it('an unknown-axis boss adds only to unknownWeight and never moves the exposure', () => {
    const byKey = mechMap([['a', { specialAttacks: true }], ['x', {}]]);
    const withoutUnknown = boolExposure(killedOf(['a', 2]), byKey, 'specialAttacks');
    const withUnknown = boolExposure(killedOf(['a', 2], ['x', 9]), byKey, 'specialAttacks');
    expect(withUnknown.exposure).toBe(withoutUnknown.exposure); // missing data is not a negative signal
    expect(withUnknown.unknownWeight).toBe(9);
  });

  it('ties mechanic exposure to the log1p observation weights (Vardorvis/Yama/Zulrah)', () => {
    const entries = [entry('vardorvis', 'Vardorvis'), entry('yama', 'Yama'), entry('zulrah', 'Zulrah')];
    const { killed } = buildObserved({ entries, account: account({ Vardorvis: 58, Yama: 108, Zulrah: 274 }) });
    const byKey = mechMap([
      ['vardorvis', { prayerSwitching: false }],
      ['yama', { prayerSwitching: false }],
      ['zulrah', { prayerSwitching: true }],
    ]);
    const r = boolExposure(killed, byKey, 'prayerSwitching');
    const expected = Math.log1p(274) / (Math.log1p(58) + Math.log1p(108) + Math.log1p(274));
    expect(r.exposure).toBeCloseTo(expected, 10);
    expect(r.exposure).toBeGreaterThan(0.35);
    expect(r.exposure).toBeLessThan(0.45);
  });

  it('ignores reward fields entirely (reward never affects core mechanics)', () => {
    const killed = killedOf(['a', 2]);
    const plain = mechMap([['a', { prayerSwitching: true }]]);
    const withReward = mechMap([['a', { prayerSwitching: true, rewardGp: true, rewardExtra: ['pet', 'uniques'] }]]);
    expect(boolExposure(killed, withReward, 'prayerSwitching')).toEqual(boolExposure(killed, plain, 'prayerSwitching'));
  });
});

describe('levelExposure', () => {
  it('builds a normalized low/medium/high distribution, not a single score', () => {
    const killed = killedOf(['a', 2], ['b', 3], ['c', 5], ['d', 1]);
    const byKey = mechMap([
      ['a', { complexity: 'low' }],
      ['b', { complexity: 'high' }],
      ['c', { complexity: 'high' }],
      ['d', {}], // unknown
    ]);
    const r = levelExposure(killed, byKey, 'complexity');
    expect(r.knownWeight).toBe(10);
    expect(r.unknownWeight).toBe(1);
    expect(r.byLevel).toEqual({ low: 0.2, medium: 0, high: 0.8 }); // shares sum to 1 over known
    expect(typeof r.byLevel).toBe('object'); // never collapsed to a scalar skill level
  });

  it('is empty (all zero shares) when the axis is unknown for every killed boss', () => {
    const r = levelExposure(killedOf(['a', 4]), mechMap([['a', {}]]), 'movement');
    expect(r.byLevel).toEqual({ low: 0, medium: 0, high: 0 });
    expect(r.knownWeight).toBe(0);
    expect(r.unknownWeight).toBe(4);
  });

  it('treats an out-of-range level value as unknown, not a bucket', () => {
    const r = levelExposure(killedOf(['a', 2]), mechMap([['a', { complexity: 'extreme' }]]), 'complexity');
    expect(r.knownWeight).toBe(0);
    expect(r.unknownWeight).toBe(2);
    expect(r.byLevel).toEqual({ low: 0, medium: 0, high: 0 });
  });
});

describe('arrayExposure (prayerStyles)', () => {
  const STYLES = ['melee', 'missiles', 'magic'];

  it('handles multi-value arrays, known-empty [], and absent fields distinctly', () => {
    const killed = killedOf(['a', 4], ['b', 2], ['c', 3], ['d', 1]);
    const byKey = mechMap([
      ['a', { prayerStyles: ['melee', 'missiles'] }], // one boss, two memberships
      ['b', { prayerStyles: ['magic'] }],
      ['c', { prayerStyles: [] }], // known absence
      ['d', {}], // absent → unknown
    ]);
    const r = arrayExposure(killed, byKey, 'prayerStyles', STYLES);
    expect(r.knownWeight).toBe(9); // a + b + c (the [] boss is known data)
    expect(r.knownEmptyWeight).toBe(3); // c
    expect(r.unknownWeight).toBe(1); // d
    // a contributes its full weight to BOTH melee and missiles — not split, not merged into one value
    expect(r.byValue.melee).toBeCloseTo(4 / 9, 10);
    expect(r.byValue.missiles).toBeCloseTo(4 / 9, 10);
    expect(r.byValue.magic).toBeCloseTo(2 / 9, 10);
  });

  it('treats [] as known absence with no positive tokens (not unknown)', () => {
    const r = arrayExposure(killedOf(['c', 3]), mechMap([['c', { prayerStyles: [] }]]), 'prayerStyles', STYLES);
    expect(r.byValue).toEqual({ melee: 0, missiles: 0, magic: 0 });
    expect(r.knownWeight).toBe(3);
    expect(r.knownEmptyWeight).toBe(3);
    expect(r.unknownWeight).toBe(0);
  });

  it('is a derived axis: reviewedShare is not applicable (null)', () => {
    const r = arrayExposure(killedOf(['a', 1]), mechMap([['a', { prayerStyles: ['magic'] }]]), 'prayerStyles', STYLES);
    expect(r.confidence.register).toBe('derived');
    expect(r.confidence.reviewedShare).toBeNull();
  });

  it('ignores an out-of-vocabulary token while still counting the non-empty array as known', () => {
    const r = arrayExposure(killedOf(['a', 2]), mechMap([['a', { prayerStyles: ['ranged'] }]]), 'prayerStyles', STYLES);
    expect(r.knownWeight).toBe(2); // the array is a real, known claim
    expect(r.knownEmptyWeight).toBe(0); // it is non-empty, just carries no recognised token
    expect(r.byValue).toEqual({ melee: 0, missiles: 0, magic: 0 });
  });
});

describe('confidence underlay', () => {
  it('computes reviewedShare for an estimate axis from the per-field reviewed list', () => {
    const killed = killedOf(['a', 3], ['b', 1]);
    const byKey = mechMap([
      ['a', { gearSwitching: true, reviewed: ['gearSwitching'] }], // reviewed
      ['b', { gearSwitching: false, reviewed: [] }], // unreviewed
    ]);
    const r = boolExposure(killed, byKey, 'gearSwitching');
    expect(r.confidence.register).toBe('estimated');
    expect(r.confidence.reviewedShare).toBeCloseTo(3 / 4, 10); // reviewed weight / known weight
    expect(r.confidence.coverage).toBe(1); // both known
    expect(r.confidence.level).toBe('high');
  });

  it('separates reviewed from unreviewed estimates in the underlay without blending them into exposure', () => {
    const killed = killedOf(['a', 1], ['b', 1]);
    const reviewed = boolExposure(killed, mechMap([
      ['a', { specialAttacks: true, reviewed: ['specialAttacks'] }],
      ['b', { specialAttacks: true, reviewed: ['specialAttacks'] }],
    ]), 'specialAttacks');
    const unreviewed = boolExposure(killed, mechMap([
      ['a', { specialAttacks: true, reviewed: [] }],
      ['b', { specialAttacks: true, reviewed: [] }],
    ]), 'specialAttacks');
    expect(reviewed.exposure).toBe(unreviewed.exposure); // review status never changes the exposure value
    expect(reviewed.confidence.reviewedShare).toBe(1);
    expect(unreviewed.confidence.reviewedShare).toBe(0);
  });

  it('counts a sign-off only for a boss with a known value, so reviewedShare stays within [0,1]', () => {
    const killed = killedOf(['a', 3], ['b', 1]);
    const byKey = mechMap([
      ['a', { reviewed: ['gearSwitching'] }], // signed off but value absent → unknown, must not count
      ['b', { gearSwitching: true, reviewed: ['gearSwitching'] }], // known and signed off
    ]);
    const r = boolExposure(killed, byKey, 'gearSwitching');
    expect(r.knownWeight).toBe(1); // only b
    expect(r.confidence.reviewedShare).toBe(1); // reviewedWeight 1 (b) / known 1 — not (3+1)/1
  });
});

describe('buildCoreMechanics (real catalogue)', () => {
  const entries = [
    entry('zulrah', 'Zulrah'),
    entry('vardorvis', 'Vardorvis'),
    entry('tempoross', 'Tempoross'), // skilling boss: prayerStyles [], no feel axes
  ];
  const acc = account({ Zulrah: 274, Vardorvis: 58, Tempoross: 100 });

  it('exposes exactly the eight core-mechanic axes and no other dimension', () => {
    const core = buildCoreMechanics({ entries, account: acc });
    expect(Object.keys(core).sort()).toEqual(
      ['complexity', 'gearSwitching', 'movement', 'positioning', 'prayerStyles', 'prayerSwitching', 'specialAttacks', 'style'].sort(),
    );
    for (const leaked of ['social', 'wilderness', 'slayerTask', 'length', 'rewardGp', 'rewardExtra', 'skilling']) {
      expect(core).not.toHaveProperty(leaked);
    }
  });

  it('counts a skilling boss only through its mechanic fields, never a skilling category', () => {
    const core = buildCoreMechanics({ entries, account: acc });
    expect(core.prayerStyles.knownEmptyWeight).toBeGreaterThan(0); // tempoross's [] is known absence
  });

  it('flags combat style as low-coverage, never a certain pattern', () => {
    const core = buildCoreMechanics({ entries, account: acc });
    expect(core.style.confidence.register).toBe('estimated');
    expect(core.style.confidence.level).toBe('low');
    expect(core.style.note).toMatch(/low coverage|never inferred/);
  });

  it('distributes style over the combat STYLES vocabulary, distinct from prayerStyles', () => {
    const core = buildCoreMechanics({ entries, account: acc });
    expect(Object.keys(core.style.byValue).sort()).toEqual(['magic', 'melee', 'mixed', 'ranged']);
    // only one of the three bosses has an authored style, so exactly one bucket holds the full known share
    expect(Object.values(core.style.byValue).filter((share) => share === 1)).toHaveLength(1);
    // prayerStyles keeps its own protection-style vocabulary (includes "missiles", excludes "mixed")
    expect(Object.keys(core.prayerStyles.byValue).sort()).toEqual(['magic', 'melee', 'missiles']);
  });

  it('is deterministic and isolated per account', () => {
    expect(buildCoreMechanics({ entries, account: acc })).toEqual(buildCoreMechanics({ entries, account: acc }));
    const other = buildCoreMechanics({ entries, account: account({ Zulrah: 1 }) });
    expect(other).not.toEqual(buildCoreMechanics({ entries, account: acc }));
  });
});
