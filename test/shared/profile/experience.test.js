// B7.1 PvM Experience Profile — observed boss experience.
import { describe, it, expect } from 'vitest';
import { buildObserved, kcStateOf, weightOf } from '../../../src/shared/profile/experience.js';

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
