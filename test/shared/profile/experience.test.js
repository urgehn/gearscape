// B7.1 PvM Experience Profile — observed boss experience.
import { describe, it, expect } from 'vitest';
import {
  arrayExposure,
  boolExposure,
  buildCoreMechanics,
  buildEncounterContext,
  buildExperienceProfile,
  buildMotivation,
  buildObserved,
  enumExposure,
  kcStateOf,
  levelExposure,
  observedEvidenceOf,
  weightOf,
} from '../../../src/shared/profile/experience.js';
import { familiarBosses } from '../../../src/shared/profile/similarity.js';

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
    // majority signed off -> a reviewed estimate, but still an estimate: capped at medium, never high
    expect(r.confidence.evidenceStatus).toBe('reviewed-estimate');
    expect(r.confidence.confidence).toBe('medium');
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
    expect(core.style.confidence.catalogueCoverage).toBeLessThan(0.25); // sparsely authored catalogue-wide
    expect(core.style.confidence.confidence).toBe('low'); // sparse + unreviewed -> capped low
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

// ---- B7.3: Encounter Context & Player Motivation ----

describe('enumExposure (social, length)', () => {
  it('distributes social over solo/group/either, excluding unknown from the known denominator', () => {
    const killed = killedOf(['a', 2], ['b', 3], ['c', 5], ['d', 4]);
    const byKey = mechMap([
      ['a', { social: 'solo' }],
      ['b', { social: 'group' }],
      ['c', { social: 'solo' }],
      ['d', {}], // unknown
    ]);
    const r = enumExposure(killed, byKey, 'social', ['solo', 'group', 'either']);
    expect(r.knownWeight).toBe(10); // a + b + c
    expect(r.unknownWeight).toBe(4); // d
    expect(r.byValue).toEqual({ solo: 7 / 10, group: 3 / 10, either: 0 }); // shares over known only
  });

  it('treats an out-of-vocabulary social value as unknown, not a bucket', () => {
    const r = enumExposure(killedOf(['a', 2]), mechMap([['a', { social: 'duo' }]]), 'social', ['solo', 'group', 'either']);
    expect(r.knownWeight).toBe(0);
    expect(r.unknownWeight).toBe(2);
    expect(r.byValue).toEqual({ solo: 0, group: 0, either: 0 });
  });

  it('distributes length over short/long', () => {
    const r = enumExposure(killedOf(['a', 3], ['b', 1]), mechMap([['a', { length: 'short' }], ['b', { length: 'long' }]]), 'length', ['short', 'long']);
    expect(r.byValue).toEqual({ short: 0.75, long: 0.25 });
  });

  it('uses the same log1p weights as B7.1/B7.2', () => {
    const entries = [entry('vardorvis', 'Vardorvis'), entry('zulrah', 'Zulrah')];
    const { killed } = buildObserved({ entries, account: account({ Vardorvis: 58, Zulrah: 274 }) });
    const byKey = mechMap([['vardorvis', { social: 'solo' }], ['zulrah', { social: 'group' }]]);
    const r = enumExposure(killed, byKey, 'social', ['solo', 'group', 'either']);
    const total = Math.log1p(58) + Math.log1p(274);
    expect(r.byValue.solo).toBeCloseTo(Math.log1p(58) / total, 10);
    expect(r.byValue.group).toBeCloseTo(Math.log1p(274) / total, 10);
  });
});

describe('encounter booleans (wilderness, slayerTask)', () => {
  it('distinguishes true/false for wilderness and is a derived axis', () => {
    const r = boolExposure(killedOf(['a', 3], ['b', 1]), mechMap([['a', { wilderness: true }], ['b', { wilderness: false }]]), 'wilderness');
    expect(r.positiveWeight).toBe(3);
    expect(r.knownWeight).toBe(4);
    expect(r.exposure).toBe(0.75);
    expect(r.confidence.register).toBe('derived');
    expect(r.confidence.reviewedShare).toBeNull();
  });

  it('distinguishes true/false for slayerTask', () => {
    const r = boolExposure(
      killedOf(['a', 1], ['b', 1], ['c', 1]),
      mechMap([['a', { slayerTask: true }], ['b', { slayerTask: true }], ['c', { slayerTask: false }]]),
      'slayerTask',
    );
    expect(r.exposure).toBeCloseTo(2 / 3, 10);
    expect(r.knownWeight).toBe(3);
  });
});

describe('arrayExposure emptyIsKnown:false (rewardExtra)', () => {
  const RE = ['uniques', 'pet', 'progression'];

  it('treats [] as insufficient basis (unknown), never known absence', () => {
    const killed = killedOf(['a', 3], ['b', 2], ['c', 1]);
    const byKey = mechMap([
      ['a', { rewardExtra: ['uniques', 'pet'] }],
      ['b', { rewardExtra: [] }], // insufficient basis
      ['c', {}], // missing
    ]);
    const r = arrayExposure(killed, byKey, 'rewardExtra', RE, { emptyIsKnown: false });
    expect(r.knownWeight).toBe(3); // only a
    expect(r.knownEmptyWeight).toBe(0); // [] is NOT known-empty for rewardExtra
    expect(r.unknownWeight).toBe(3); // b ([]) + c (missing)
    expect(r.byValue).toEqual({ uniques: 1, pet: 1, progression: 0 });
  });

  it('diverges from prayerStyles, where [] IS known absence', () => {
    const killed = killedOf(['x', 4]);
    const asReward = arrayExposure(killed, mechMap([['x', { rewardExtra: [] }]]), 'rewardExtra', RE, { emptyIsKnown: false });
    const asPrayer = arrayExposure(killed, mechMap([['x', { prayerStyles: [] }]]), 'prayerStyles', ['melee', 'missiles', 'magic']);
    expect(asReward.unknownWeight).toBe(4);
    expect(asReward.knownEmptyWeight).toBe(0);
    expect(asPrayer.unknownWeight).toBe(0);
    expect(asPrayer.knownEmptyWeight).toBe(4);
  });

  it('missing reward data is never a negative signal and does not move the known shares', () => {
    const withMissing = arrayExposure(
      killedOf(['a', 2], ['b', 5]),
      mechMap([['a', { rewardExtra: ['pet'] }], ['b', {}]]),
      'rewardExtra',
      RE,
      { emptyIsKnown: false },
    );
    expect(withMissing.byValue.pet).toBe(1); // a alone determines the known share
    expect(withMissing.unknownWeight).toBe(5); // b missing → unknown, not negative
  });
});

describe('buildEncounterContext & buildMotivation (real catalogue + separation)', () => {
  const entries = [entry('zulrah', 'Zulrah'), entry('vardorvis', 'Vardorvis'), entry('tempoross', 'Tempoross')];
  const acc = account({ Zulrah: 274, Vardorvis: 58, Tempoross: 100 });

  it('encounterContext exposes exactly social/wilderness/slayerTask/length, length flagged secondary', () => {
    const ec = buildEncounterContext({ entries, account: acc });
    expect(Object.keys(ec).sort()).toEqual(['length', 'slayerTask', 'social', 'wilderness']);
    expect(ec.length.note).toMatch(/secondary/);
  });

  it('motivation exposes exactly gp + rewardExtra (uniques/pet/progression) + note', () => {
    const m = buildMotivation({ entries, account: acc });
    expect(Object.keys(m).sort()).toEqual(['gp', 'note', 'rewardExtra']);
    expect(Object.keys(m.rewardExtra.byValue).sort()).toEqual(['pet', 'progression', 'uniques']);
    expect(m.rewardExtra.knownEmptyWeight).toBe(0); // rewardExtra never has a known-empty bucket
  });

  it('keeps the three dimensions disjoint — no key leaks across core / context / motivation', () => {
    const core = buildCoreMechanics({ entries, account: acc });
    const ec = buildEncounterContext({ entries, account: acc });
    const m = buildMotivation({ entries, account: acc });
    for (const leaked of ['length', 'social', 'wilderness', 'slayerTask', 'rewardGp', 'rewardExtra', 'gp', 'skilling']) {
      expect(core).not.toHaveProperty(leaked);
    }
    for (const leaked of ['rewardExtra', 'gp', 'rewardGp', 'skilling']) expect(ec).not.toHaveProperty(leaked);
    for (const leaked of ['social', 'wilderness', 'slayerTask', 'length', 'skilling']) expect(m).not.toHaveProperty(leaked);
  });

  it('reward motivation is independent of encounter context', () => {
    const base = mechMap([['zulrah', { social: 'group', wilderness: false }]]);
    const withReward = mechMap([['zulrah', { social: 'group', wilderness: false, rewardGp: true, rewardExtra: ['uniques'] }]]);
    const killed = killedOf(['zulrah', 4]);
    expect(enumExposure(killed, withReward, 'social', ['solo', 'group', 'either'])).toEqual(
      enumExposure(killed, base, 'social', ['solo', 'group', 'either']),
    );
  });

  it('is deterministic and isolated per account', () => {
    expect(buildMotivation({ entries, account: acc })).toEqual(buildMotivation({ entries, account: acc }));
    expect(buildEncounterContext({ entries, account: acc })).toEqual(buildEncounterContext({ entries, account: acc }));
    expect(buildEncounterContext({ entries, account: account({ Zulrah: 1 }) })).not.toEqual(
      buildEncounterContext({ entries, account: acc }),
    );
  });

  it('tags each axis with the right register and a matching reviewedShare', () => {
    const ec = buildEncounterContext({ entries, account: acc });
    const m = buildMotivation({ entries, account: acc });
    // estimated axes carry no sign-off in the catalogue → reviewedShare is 0 (a number), never null
    expect(ec.social.confidence.register).toBe('estimated');
    expect(ec.social.confidence.reviewedShare).toBe(0);
    expect(ec.length.confidence.register).toBe('estimated');
    expect(ec.length.confidence.reviewedShare).toBe(0);
    expect(m.rewardExtra.confidence.register).toBe('estimated');
    expect(m.rewardExtra.confidence.reviewedShare).toBe(0);
    // derived axes need no human authoring → reviewedShare is not applicable (null)
    expect(ec.wilderness.confidence.register).toBe('derived');
    expect(ec.wilderness.confidence.reviewedShare).toBeNull();
    expect(ec.slayerTask.confidence.register).toBe('derived');
    expect(ec.slayerTask.confidence.reviewedShare).toBeNull();
    expect(m.gp.confidence.register).toBe('derived');
    expect(m.gp.confidence.reviewedShare).toBeNull();
  });
});

describe('B7.1/B7.2 unchanged by B7.3', () => {
  it('prayerStyles [] still counts as known absence (arrayExposure default is unchanged)', () => {
    const r = arrayExposure(killedOf(['c', 3]), mechMap([['c', { prayerStyles: [] }]]), 'prayerStyles', ['melee', 'missiles', 'magic']);
    expect(r.knownEmptyWeight).toBe(3);
    expect(r.unknownWeight).toBe(0);
  });
});

// ---- B7.4: Evidence & Confidence model ----

describe('B7.4 confidence model (coverage is not confidence)', () => {
  it('does not present full coverage with no review as high confidence (estimated axis)', () => {
    const killed = killedOf(['a', 5], ['b', 5], ['c', 5]);
    const byKey = mechMap([
      ['a', { prayerSwitching: true }],
      ['b', { prayerSwitching: false }],
      ['c', { prayerSwitching: true }],
    ]);
    const r = boolExposure(killed, byKey, 'prayerSwitching'); // prayerSwitching is estimated
    expect(r.confidence.coverage).toBe(1); // high coverage ...
    expect(r.confidence.reviewedShare).toBe(0); // ... but nothing reviewed ...
    expect(r.confidence.register).toBe('estimated');
    expect(r.confidence.evidenceStatus).toBe('estimated');
    expect(r.confidence.confidence).toBe('low'); // ... so NOT high — coverage never lifts an unreviewed estimate
  });

  it('a derived axis at full coverage reads higher than an unreviewed estimate at full coverage', () => {
    const killed = killedOf(['a', 5], ['b', 5]);
    const derived = boolExposure(killed, mechMap([['a', { wilderness: true }], ['b', { wilderness: false }]]), 'wilderness');
    const estimated = boolExposure(killed, mechMap([['a', { specialAttacks: true }], ['b', { specialAttacks: false }]]), 'specialAttacks');
    expect(derived.confidence.coverage).toBe(1);
    expect(estimated.confidence.coverage).toBe(1);
    expect(derived.confidence.evidenceStatus).toBe('documented');
    expect(derived.confidence.confidence).toBe('high');
    expect(estimated.confidence.evidenceStatus).toBe('estimated');
    expect(estimated.confidence.confidence).toBe('low');
  });

  it('promotes to reviewed-estimate (capped at medium) once a majority of known experience is signed off', () => {
    const killed = killedOf(['a', 6], ['b', 1]);
    const byKey = mechMap([
      ['a', { gearSwitching: true, reviewed: ['gearSwitching'] }],
      ['b', { gearSwitching: false, reviewed: [] }],
    ]);
    const r = boolExposure(killed, byKey, 'gearSwitching');
    expect(r.confidence.reviewedShare).toBeCloseTo(6 / 7, 10); // >= 0.5
    expect(r.confidence.evidenceStatus).toBe('reviewed-estimate');
    expect(r.confidence.confidence).toBe('medium'); // a reviewed estimate never reads as high
  });

  it('reviewedShare can never exceed knownWeight (sign-off on an unknown-value boss is ignored)', () => {
    const r = boolExposure(
      killedOf(['a', 3], ['b', 1]),
      mechMap([['a', { reviewed: ['gearSwitching'] }], ['b', { gearSwitching: true, reviewed: ['gearSwitching'] }]]),
      'gearSwitching',
    );
    expect(r.confidence.reviewedShare).toBe(1);
    expect(r.confidence.reviewedShare).toBeLessThanOrEqual(1);
  });

  it('an insufficient (zero-coverage) axis is none/insufficient, not a false zero', () => {
    const r = boolExposure(killedOf(['a', 4]), mechMap([['a', {}]]), 'prayerSwitching');
    expect(r.confidence.coverage).toBe(0);
    expect(r.confidence.evidenceStatus).toBe('insufficient');
    expect(r.confidence.confidence).toBe('none');
  });

  it('caps a catalogue-sparse axis (style) at low confidence regardless of account coverage', () => {
    const core = buildCoreMechanics({ entries: [entry('zulrah', 'Zulrah')], account: account({ Zulrah: 500 }) });
    expect(core.style.confidence.coverage).toBe(1); // the one killed boss has an authored style
    expect(core.style.confidence.catalogueCoverage).toBeLessThan(0.25);
    expect(core.style.confidence.confidence).toBe('low');
  });

  it('catalogueCoverage reflects how much of the catalogue authors each axis (account-independent)', () => {
    const core = buildCoreMechanics({ entries: [entry('zulrah', 'Zulrah')], account: account({ Zulrah: 50 }) });
    expect(core.style.confidence.catalogueCoverage).toBeCloseTo(6 / 71, 5);
    expect(core.prayerSwitching.confidence.catalogueCoverage).toBeCloseTo(70 / 71, 5);
  });

  it('pins the reviewed threshold at exactly 0.5 (inclusive)', () => {
    // one reviewed (w1) + one unreviewed (w1) known boss → reviewedShare exactly 0.5
    const r = boolExposure(
      killedOf(['a', 1], ['b', 1]),
      mechMap([['a', { gearSwitching: true, reviewed: ['gearSwitching'] }], ['b', { gearSwitching: false, reviewed: [] }]]),
      'gearSwitching',
    );
    expect(r.confidence.reviewedShare).toBe(0.5);
    expect(r.confidence.evidenceStatus).toBe('reviewed-estimate'); // >= 0.5 counts
    expect(r.confidence.confidence).toBe('medium');
  });

  it('pins the derived coverage bands at their exact boundaries (0.75→high, 0.4→medium, just below→lower)', () => {
    const w = (axisKnownWeight, unknownWeight) =>
      boolExposure(killedOf(['a', axisKnownWeight], ['b', unknownWeight]), mechMap([['a', { wilderness: true }], ['b', {}]]), 'wilderness');
    expect(w(3, 1).confidence.coverage).toBe(0.75); // exactly 0.75
    expect(w(3, 1).confidence.confidence).toBe('high');
    expect(w(74, 26).confidence.confidence).toBe('medium'); // 0.74 → just below high
    expect(w(2, 3).confidence.coverage).toBe(0.4); // exactly 0.4
    expect(w(2, 3).confidence.confidence).toBe('medium');
    expect(w(39, 61).confidence.confidence).toBe('low'); // 0.39 → just below medium
  });
});

describe('B7.4 observed KC evidence (its own nature)', () => {
  it('carries register "observed" and no reviewedShare, with KC coverage of the catalogue', () => {
    const observed = buildObserved({ entries: [entry('a', 'A'), entry('b', 'B'), entry('c', 'C')], account: account({ A: 10, B: 20 }, { c: 0 }) });
    const ev = observedEvidenceOf(observed);
    expect(ev.register).toBe('observed');
    expect(ev.reviewedShare).toBeNull(); // KC is observed, never an estimate -> no reviewedShare
    expect(ev.evidenceStatus).toBe('observed');
    expect(ev.kcCoverage).toBeCloseTo(3 / 3, 10); // a,b known + c zero = 3 of 3 have a known KC state
    expect(ev.knownBosses).toBe(2);
    expect(ev.zeroBosses).toBe(1);
    expect(ev.unknownBosses).toBe(0);
    expect(ev.confidence).toBe('high');
  });

  it('is insufficient/none and still carries no reviewedShare when no KC is known', () => {
    const ev = observedEvidenceOf(buildObserved({ entries: [entry('a', 'A')], account: account() }));
    expect(ev.evidenceStatus).toBe('insufficient');
    expect(ev.confidence).toBe('none');
    expect(ev.reviewedShare).toBeNull();
  });

  it('reads KC coverage through the band (half the catalogue known → medium)', () => {
    // 1 of 2 catalogue bosses has a known KC state → kcCoverage 0.5 → medium
    const ev = observedEvidenceOf(buildObserved({ entries: [entry('a', 'A'), entry('b', 'B')], account: account({ A: 30 }) }));
    expect(ev.kcCoverage).toBe(0.5);
    expect(ev.confidence).toBe('medium');
  });

  it('is deterministic', () => {
    const observed = buildObserved({ entries: [entry('a', 'A')], account: account({ A: 5 }) });
    expect(observedEvidenceOf(observed)).toEqual(observedEvidenceOf(observed));
  });
});

describe('B7.4 confidence descriptor present on all four model families', () => {
  const entries = [entry('zulrah', 'Zulrah'), entry('vardorvis', 'Vardorvis')];
  const acc = account({ Zulrah: 274, Vardorvis: 58 });
  const FIELDS = ['register', 'coverage', 'catalogueCoverage', 'reviewedShare', 'evidenceStatus', 'confidence'];

  it('coreMechanics, encounterContext and motivation axes all carry the full descriptor', () => {
    const core = buildCoreMechanics({ entries, account: acc });
    const ec = buildEncounterContext({ entries, account: acc });
    const m = buildMotivation({ entries, account: acc });
    for (const c of [core.prayerSwitching.confidence, core.complexity.confidence, ec.social.confidence, ec.wilderness.confidence, m.gp.confidence, m.rewardExtra.confidence]) {
      for (const field of FIELDS) expect(c).toHaveProperty(field);
    }
    // derived axes keep reviewedShare null; estimated axes keep it a number
    expect(ec.wilderness.confidence.reviewedShare).toBeNull();
    expect(m.gp.confidence.reviewedShare).toBeNull();
    expect(typeof ec.social.confidence.reviewedShare).toBe('number');
    expect(typeof m.rewardExtra.confidence.reviewedShare).toBe('number');
  });

  it('observed carries its own evidence descriptor alongside the three metadata families', () => {
    const obs = observedEvidenceOf(buildObserved({ entries, account: acc }));
    expect(obs.evidenceStatus).toBe('observed');
    expect(obs.reviewedShare).toBeNull();
    expect(obs).toHaveProperty('confidence');
    expect(obs).toHaveProperty('kcCoverage');
  });
});

describe('buildExperienceProfile (B7.6 top-level assembly)', () => {
  const entries = [
    entry('vardorvis', 'Vardorvis'),
    entry('yama', 'Yama'),
    entry('zulrah', 'Zulrah'),
    entry('kraken', 'Kraken'),
    entry('vorkath', 'Vorkath'),
  ];
  // Real accounts carry a stable id (src/shared/account.js emptyAccount); the test helper omits it,
  // so we add one here to exercise the accountId wire.
  const acc = { id: 'acc-1', ...account({ Vardorvis: 58, Yama: 108, Zulrah: 274 }) };

  it('assembles every dimension identical to the standalone builders, plus accountId', () => {
    // NOTE: this is a transform-guard (the same builder runs on both sides), NOT a preservation proof.
    // B7.1–B7.4 value preservation is guaranteed by append-only code + the existing hard-coded suite.
    const profile = buildExperienceProfile({ entries, account: acc });
    expect(profile.accountId).toBe('acc-1');
    expect(profile.observed).toEqual(buildObserved({ entries, account: acc }));
    expect(profile.coreMechanics).toEqual(buildCoreMechanics({ entries, account: acc }));
    expect(profile.encounterContext).toEqual(buildEncounterContext({ entries, account: acc }));
    expect(profile.motivation).toEqual(buildMotivation({ entries, account: acc }));
  });

  it('exposes evidence correctly: observed centralised, per-axis confidence left on each dimension', () => {
    const profile = buildExperienceProfile({ entries, account: acc });
    expect(profile.evidence.observed).toEqual(observedEvidenceOf(buildObserved({ entries, account: acc })));
    expect(profile.evidence.observed.register).toBe('observed');
    expect(profile.evidence.observed.reviewedShare).toBeNull();
    // per-axis evidence stays reachable on each dimension, not duplicated up to the evidence block
    expect(typeof profile.coreMechanics.prayerSwitching.confidence.register).toBe('string');
    expect(profile.coreMechanics.style.confidence).toBeDefined();
    expect(profile.encounterContext.social.confidence).toBeDefined();
    expect(profile.motivation.gp.confidence).toBeDefined();
  });

  it('describes the same observed data in evidence.observed as in profile.observed', () => {
    const profile = buildExperienceProfile({ entries, account: acc });
    expect(profile.evidence.observed.knownBosses).toBe(profile.observed.breadth.killed);
    expect(profile.evidence.observed.kcCoverage).toBe(profile.observed.breadth.coverage);
  });

  it('does not throw on an empty account, a no-arg call, or missing sections', () => {
    const empty = buildExperienceProfile({ entries, account: account({}) });
    expect(empty.observed.breadth.killed).toBe(0);
    expect(empty.evidence.observed.evidenceStatus).toBe('insufficient');
    expect(empty.accountId).toBeNull();
    expect(() => buildExperienceProfile()).not.toThrow();
    expect(() => buildExperienceProfile({})).not.toThrow();
    expect(buildExperienceProfile().observed.breadth.catalogueTotal).toBe(0);
  });

  it('passes partially-known catalogue data through unchanged: unknown stays unknown, never fabricated', () => {
    // style is authored on only a few bosses (catalogue-sparse); prayerSwitching is near-universally known.
    const profile = buildExperienceProfile({ entries, account: acc });
    expect(['none', 'low']).toContain(profile.coreMechanics.style.confidence.confidence);
    // prayerSwitching is an estimated, unreviewed axis — confidenceOf hard-caps it at 'low', so
    // 'medium'/'high' are unreachable; accepting them would let the assertion pass on a wrong value.
    expect(['none', 'low']).toContain(profile.coreMechanics.prayerSwitching.confidence.confidence);
    // an unknown axis never invents a value — every style share is a real number in [0,1]
    for (const share of Object.values(profile.coreMechanics.style.byValue)) {
      expect(share).toBeGreaterThanOrEqual(0);
      expect(share).toBeLessThanOrEqual(1);
    }
  });

  it('is deterministic: two calls with the same inputs are deep-equal', () => {
    expect(buildExperienceProfile({ entries, account: acc })).toEqual(buildExperienceProfile({ entries, account: acc }));
  });

  it('keeps accounts isolated: building one does not change another', () => {
    const accA = { id: 'A', ...account({ Zulrah: 274 }) };
    const accB = { id: 'B', ...account({ Vardorvis: 58, Yama: 108, Zulrah: 12, Kraken: 500 }) };
    const a1 = buildExperienceProfile({ entries, account: accA });
    buildExperienceProfile({ entries, account: accB });
    const a2 = buildExperienceProfile({ entries, account: accA });
    expect(a1).toEqual(a2);
    expect(a1.observed.breadth.killed).toBe(1);
    expect(buildExperienceProfile({ entries, account: accB }).observed.breadth.killed).toBe(4);
  });

  it('never mutates its inputs', () => {
    const deepFreeze = (o) => {
      if (o && typeof o === 'object') {
        Object.values(o).forEach(deepFreeze);
        Object.freeze(o);
      }
      return o;
    };
    const frozenEntries = deepFreeze(structuredClone(entries));
    const frozenAccount = deepFreeze(structuredClone(acc));
    const entriesSnap = structuredClone(entries);
    const accountSnap = structuredClone(acc);
    expect(() => buildExperienceProfile({ entries: frozenEntries, account: frozenAccount })).not.toThrow();
    expect(frozenEntries).toEqual(entriesSnap);
    expect(frozenAccount).toEqual(accountSnap);
  });

  it('introduces no combined score and no aggregated evidence verdict', () => {
    const profile = buildExperienceProfile({ entries, account: acc });
    for (const key of Object.keys(profile)) expect(key).not.toMatch(/score|overall|rating/i);
    // evidence holds exactly the observed descriptor and a note — no aggregate number
    expect(Object.keys(profile.evidence).sort()).toEqual(['note', 'observed']);
    expect(typeof profile.evidence.note).toBe('string');
    expect(typeof profile.evidence.observed).toBe('object');
  });

  it('stays separate from the B7.5 similarity engine', () => {
    const profile = buildExperienceProfile({ entries, account: acc });
    expect(profile).not.toHaveProperty('familiar');
    expect(profile).not.toHaveProperty('similarity');
    // similarity remains independently runnable on the same inputs (never coupled to the profile)
    const fam = familiarBosses({ entries, account: acc });
    expect(fam).toHaveProperty('familiar');
    expect(Array.isArray(fam.familiar)).toBe(true);
  });
});
