// The recommendation core: lanes, suppression, ordering and deterministic discovery. Pure, so it
// runs on synthetic rows with no store or engine behind it.
import { describe, expect, it } from 'vitest';
import { reason } from '../../../src/shared/setup/reasons.js';
import { DISCOVERY_SIZE, buildRecommendations, isColdStart } from '../../../src/shared/playstyle/recommend.js';

const row = (key, state, extra = {}) => ({ key, name: key, state, tier: extra.tier ?? 't1', wilderness: false, onTask: false, ...extra });
const dec = (ts, target, action, reason) => ({ ts, target, action, ...(reason ? { reason } : {}) });
const laneKeys = (lane) => lane.map((r) => r.key);

describe('isColdStart', () => {
  it('is cold only when preferences, decisions, favourites and doing are all empty', () => {
    expect(isColdStart({})).toBe(true);
    expect(isColdStart({ preferences: { style: 'magic' } })).toBe(false);
    expect(isColdStart({ decisions: [dec(1, 'zulrah', 'accept')] })).toBe(false);
    expect(isColdStart({ favourites: ['zulrah'] })).toBe(false);
    expect(isColdStart({ doing: ['zulrah'] })).toBe(false);
  });
});

describe('lanes by readiness', () => {
  const rows = [row('a', 'ready'), row('b', 'caution'), row('c', 'unknown'), row('d', 'locked')];
  it('splits ready and caution into their lanes', () => {
    const { lanes } = buildRecommendations({ rows });
    expect(laneKeys(lanes.ready)).toEqual(['a']);
    expect(laneKeys(lanes.almost)).toEqual(['b']);
  });
});

describe('decision suppression', () => {
  const rows = [row('a', 'ready'), row('b', 'ready'), row('c', 'ready')];

  it('a reject removes a boss from every lane', () => {
    const { lanes, counts } = buildRecommendations({ rows, playstyle: { decisions: [dec(1, 'b', 'reject', 'taste')] } });
    const everywhere = [...lanes.ready, ...lanes.almost, ...lanes.discovery, ...lanes.snoozed].map((r) => r.key);
    expect(everywhere).not.toContain('b');
    expect(counts.suppressed).toBe(1);
  });

  it('a postpone moves a boss to snoozed, out of the active lanes', () => {
    const { lanes } = buildRecommendations({ rows, playstyle: { decisions: [dec(1, 'b', 'postpone')] } });
    expect(laneKeys(lanes.ready)).not.toContain('b');
    expect(laneKeys(lanes.discovery)).not.toContain('b');
    expect(laneKeys(lanes.snoozed)).toEqual(['b']);
  });

  it('the latest decision wins: a later accept un-rejects', () => {
    const { lanes } = buildRecommendations({ rows, playstyle: { decisions: [dec(1, 'b', 'reject', 'taste'), dec(5, 'b', 'accept')] } });
    expect(laneKeys(lanes.ready)).toContain('b');
  });

  it('already doing is excluded from suggestions but listed in its own doing list', () => {
    const { lanes, doing, counts } = buildRecommendations({ rows, playstyle: { doing: ['b'] } });
    const everywhere = [...lanes.ready, ...lanes.almost, ...lanes.discovery, ...lanes.snoozed].map((r) => r.key);
    expect(everywhere).not.toContain('b');
    expect(doing.map((d) => d.key)).toEqual(['b']);
    expect(counts.doing).toBe(1);
  });
});

describe('ordering within a lane', () => {
  it('a starred boss ranks above an unstarred one of the same readiness', () => {
    const rows = [row('a', 'ready'), row('b', 'ready')];
    const { lanes } = buildRecommendations({ rows, playstyle: { favourites: ['b'] } });
    expect(laneKeys(lanes.ready)).toEqual(['b', 'a']);
  });

  it('a wilderness boss ranks below a safe one when the player chose to avoid the Wilderness', () => {
    const rows = [row('wild', 'ready', { wilderness: true }), row('safe', 'ready')];
    const { lanes } = buildRecommendations({ rows, playstyle: { preferences: { avoidWilderness: true } } });
    expect(laneKeys(lanes.ready)).toEqual(['safe', 'wild']);
  });
});

describe('onTask normalisation', () => {
  it("treats a row onTask of 'unknown' as not on task", () => {
    const rows = [row('a', 'ready', { onTask: 'unknown' })];
    const { lanes } = buildRecommendations({ rows });
    expect(lanes.ready[0].onTask).toBe(false);
    expect(lanes.ready[0].why.some((l) => /Slayer task/.test(l.text))).toBe(false);
  });
});

describe('cold start explanations', () => {
  it('a fresh account gets fact-only why lines', () => {
    const rows = [row('a', 'ready', { onTask: true })];
    const { cold, lanes } = buildRecommendations({ rows, playstyle: {} });
    expect(cold).toBe(true);
    expect(lanes.ready[0].why.every((l) => l.register === 'fact')).toBe(true);
  });
});

describe('discovery', () => {
  it('is capped, excludes favourites and the active-lane picks, and spreads across tiers', () => {
    const rows = [
      row('r1', 'ready'), // ready lane
      row('f1', 'ready'), // favourite → excluded from discovery
      row('u1', 'unknown', { tier: 't1' }),
      row('u2', 'unknown', { tier: 't2' }),
      row('u3', 'unknown', { tier: 't3' }),
      row('l1', 'locked', { tier: 't1' }),
      row('l2', 'locked', { tier: 't2' }),
    ];
    const { lanes } = buildRecommendations({ rows, playstyle: { favourites: ['f1'] } });
    const disco = laneKeys(lanes.discovery);
    expect(disco.length).toBeLessThanOrEqual(DISCOVERY_SIZE);
    expect(disco).not.toContain('f1'); // favourite excluded
    expect(disco).not.toContain('r1'); // already in the ready lane
    // spread: the first picks come from distinct tiers (round-robin), not all from t1
    const tiers = lanes.discovery.map((r) => r.tier);
    expect(new Set(tiers).size).toBeGreaterThan(1);
  });

  it('is deterministic across identical calls', () => {
    const rows = [row('u1', 'unknown', { tier: 't1' }), row('u2', 'unknown', { tier: 't2' }), row('u3', 'unknown', { tier: 't1' })];
    const a = buildRecommendations({ rows });
    const b = buildRecommendations({ rows });
    expect(laneKeys(a.lanes.discovery)).toEqual(laneKeys(b.lanes.discovery));
  });
});

describe('why lines from the row reasons', () => {
  it('carries the blocker sentence into the card and survives a malformed reason', () => {
    const good = row('g', 'locked', { blockers: [reason('REQ_MISSING', { text: '70 Agility' })] });
    const bad = row('b', 'locked', { blockers: [{ code: 'NOT_A_REAL_CODE' }] });
    let out;
    expect(() => { out = buildRecommendations({ rows: [good, bad], now: 1 }); }).not.toThrow();
    const all = [...out.lanes.discovery];
    const g = all.find((r) => r.key === 'g');
    expect(g).toBeTruthy();
    expect(g.why.some((l) => /70 Agility/.test(l.text))).toBe(true);
  });
});

describe('long-term goals lane (Elite+ caution)', () => {
  const out = (rows) => buildRecommendations({ rows, now: 1 });
  it('routes an Elite+ caution to longTerm, not almost', () => {
    const { lanes, counts } = out([row('gm', 'caution', { tier: 'Grandmaster' }), row('el', 'caution', { tier: 'Elite' })]);
    expect(laneKeys(lanes.longTerm).sort()).toEqual(['el', 'gm']);
    expect(laneKeys(lanes.almost)).toEqual([]);
    expect(counts.longTerm).toBe(2);
  });
  it('keeps an Easy/Medium/Hard or null-tier caution in almost', () => {
    const { lanes } = out([row('h', 'caution', { tier: 'Hard' }), row('n', 'caution', { tier: null })]);
    expect(laneKeys(lanes.almost).sort()).toEqual(['h', 'n']);
    expect(laneKeys(lanes.longTerm)).toEqual([]);
  });
  it('keeps locked and unknown rows in discovery only, and longTerm out of discovery', () => {
    const { lanes } = out([
      row('l', 'locked', { tier: 'Grandmaster' }), row('u', 'unknown', { tier: 'Master' }), row('gm', 'caution', { tier: 'Grandmaster' }),
    ]);
    expect(laneKeys(lanes.discovery).sort()).toEqual(['l', 'u']);
    expect(laneKeys(lanes.almost)).toEqual([]);
    expect(laneKeys(lanes.longTerm)).toEqual(['gm']);
  });
  it('orders longTerm easiest tier first', () => {
    const { lanes } = out([row('a', 'caution', { tier: 'Grandmaster' }), row('b', 'caution', { tier: 'Elite' }), row('c', 'caution', { tier: 'Master' })]);
    expect(laneKeys(lanes.longTerm)).toEqual(['b', 'c', 'a']);
  });
});
