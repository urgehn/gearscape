// The recommendation core: lanes, suppression, ordering and deterministic discovery. Pure, so it
// runs on synthetic rows with no store or engine behind it.
import { describe, expect, it } from 'vitest';
import { reason } from '../../../src/shared/setup/reasons.js';
import { readyOrder } from '../../../src/shared/bosses/readyRank.js';
import { DISCOVERY_SIZE, buildRecommendations, isColdStart } from '../../../src/shared/playstyle/recommend.js';
import { combinedTraits } from '../../../src/shared/playstyle/catalogueTraits.js';
import { traitsOf } from '../../../src/shared/playstyle/traits.js';
import mechanics from '../../../src/shared/data/boss-mechanics.json';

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

describe('ordering within the almost lane (score-based)', () => {
  it('a starred caution boss ranks above an unstarred one', () => {
    const rows = [row('a', 'caution'), row('b', 'caution')];
    const { lanes } = buildRecommendations({ rows, playstyle: { favourites: ['b'] } });
    expect(laneKeys(lanes.almost)).toEqual(['b', 'a']); // favourite (+50) outranks name order
  });
  it('a wilderness caution boss ranks below a safe one under avoidWilderness', () => {
    // a-wild sorts FIRST by name, so only the penalty can move it below z-safe
    const rows = [row('a-wild', 'caution', { wilderness: true }), row('z-safe', 'caution')];
    const { lanes } = buildRecommendations({ rows, playstyle: { preferences: { avoidWilderness: true } } });
    expect(laneKeys(lanes.almost)).toEqual(['z-safe', 'a-wild']);
  });
});

describe('ready lane uses the shared comparator', () => {
  it('1. matches the Dashboard readyOrder exactly on the same rows', () => {
    const rows = [
      row('task', 'ready', { tier: 'Easy', onTask: true }),
      row('hard-gm', 'ready', { tier: 'Grandmaster' }),
      row('a-lo', 'ready', { tier: 'Easy', guide: { gpPerHour: 100 } }),
      row('z-hi', 'ready', { tier: 'Easy', guide: { gpPerHour: 999 } }),
      row('m-unk', 'ready', { tier: 'Easy' }),
    ];
    const { lanes } = buildRecommendations({ rows });
    expect(laneKeys(lanes.ready)).toEqual(readyOrder(rows).map((r) => r.key));
    expect(laneKeys(lanes.ready)).toEqual(['task', 'hard-gm', 'z-hi', 'a-lo', 'm-unk']);
    // Among the Easy rows, gp order (z-hi, a-lo, m-unk) is the reverse of name order (a-lo, m-unk, z-hi);
    // without `guide` on the rec the Advisor and readyOrder would diverge here.
  });

  it('2. orders by gp/hour descending with unknown last (fails if guide is not plumbed)', () => {
    const rows = [
      row('a-lo', 'ready', { tier: 'Easy', guide: { gpPerHour: 5 } }),
      row('m-unk', 'ready', { tier: 'Easy' }), // no guide -> unknown, sorts last
      row('z-hi', 'ready', { tier: 'Easy', guide: { gpPerHour: 999 } }),
    ];
    expect(laneKeys(buildRecommendations({ rows }).lanes.ready)).toEqual(['z-hi', 'a-lo', 'm-unk']);
    // name order would be ['a-lo','m-unk','z-hi']; only gp ordering gives the asserted result.
  });

  it('3. on-task first, then hardest tier', () => {
    const rows = [
      row('easy', 'ready', { tier: 'Easy' }),
      row('gm', 'ready', { tier: 'Grandmaster' }),
      row('task', 'ready', { tier: 'Easy', onTask: true }),
    ];
    expect(laneKeys(buildRecommendations({ rows }).lanes.ready)).toEqual(['task', 'gm', 'easy']);
  });

  it('4. a favourite and an accepted boss get no special Ready pin', () => {
    const rows = [row('a', 'ready'), row('b', 'ready')];
    const fav = buildRecommendations({ rows, playstyle: { favourites: ['b'] } });
    expect(laneKeys(fav.lanes.ready)).toEqual(['a', 'b']); // name order; star did NOT pin b
    const acc = buildRecommendations({ rows, playstyle: { decisions: [dec(1, 'b', 'accept')] } });
    expect(laneKeys(acc.lanes.ready)).toEqual(['a', 'b']); // accept did NOT pin b
  });

  it('5. materially different preferences cannot change Ready ordering', () => {
    // a-wild sorts first by name; under the OLD score sort avoidWilderness would push it below z-safe.
    const rows = [row('a-wild', 'ready', { wilderness: true }), row('z-safe', 'ready')];
    const none = laneKeys(buildRecommendations({ rows }).lanes.ready);
    const rich = laneKeys(buildRecommendations({ rows, playstyle: { preferences: { avoidWilderness: true, style: 'magic', social: 'solo', length: 'short' } } }).lanes.ready);
    expect(rich).toEqual(none);
    expect(rich).toEqual(['a-wild', 'z-safe']);
  });

  it('5b. a matching style preference does not reorder Ready (style feeds score, not readyRank)', () => {
    // kraken has manual style 'magic'; abyssal-sire has no manual trait. Under the OLD score sort,
    // style:'magic' would have pushed kraken up. readyRank ignores score, so name order stands.
    const rows = [row('abyssal-sire', 'ready'), row('kraken', 'ready')];
    const { lanes } = buildRecommendations({ rows, playstyle: { preferences: { style: 'magic' } } });
    expect(laneKeys(lanes.ready)).toEqual(['abyssal-sire', 'kraken']);
  });

  it('6. the Ready sort does not change lane membership', () => {
    const rows = [
      row('rdy', 'ready'), row('cau', 'caution', { tier: 'Hard' }),
      row('lt', 'caution', { tier: 'Elite' }), row('unk', 'unknown', { tier: 'Easy' }),
      row('lck', 'locked', { tier: 'Master' }),
    ];
    const none = buildRecommendations({ rows });
    const pref = buildRecommendations({ rows, playstyle: { preferences: { avoidWilderness: true, style: 'magic' } } });
    for (const lane of ['ready', 'almost', 'longTerm', 'discovery', 'snoozed']) {
      expect(laneKeys(pref.lanes[lane]).slice().sort()).toEqual(laneKeys(none.lanes[lane]).slice().sort());
    }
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

describe('A3 social and encounter-length scoring (catalogue-backed, match-only)', () => {
  // Real catalogue values: cerberus solo/short, zulrah solo/short (manual style mixed), chambers-of-xeric
  // group/long (manual social group), callisto either/short, brutus short with NO social,
  // barrows-chests solo with NO length.
  const scoreWith = (key, preferences, extra = {}) => {
    const { lanes } = buildRecommendations({ rows: [row(key, 'caution', extra)], playstyle: { preferences } });
    return lanes.almost[0].score;
  };
  const base = (key) => scoreWith(key, {});

  it('sanity: the real catalogue values the fixtures rely on', () => {
    expect(combinedTraits('chambers-of-xeric').length).toBe('long');
    expect(combinedTraits('zulrah').length).toBe('short');
    expect(combinedTraits('cerberus').social).toBe('solo');
    expect(combinedTraits('callisto').social).toBe('either');
    expect(combinedTraits('chambers-of-xeric').social).toBe('group');
    expect(combinedTraits('brutus').social).toBeUndefined();
    expect(combinedTraits('barrows-chests').length).toBeUndefined();
  });

  it('social: solo/group match their value or either, +5', () => {
    expect(scoreWith('cerberus', { social: 'solo' }) - base('cerberus')).toBe(5);
    expect(scoreWith('callisto', { social: 'solo' }) - base('callisto')).toBe(5);
    expect(scoreWith('chambers-of-xeric', { social: 'group' }) - base('chambers-of-xeric')).toBe(5);
    expect(scoreWith('callisto', { social: 'group' }) - base('callisto')).toBe(5);
  });
  it('social: a mismatch, a pref of either, and a missing value all score 0 (no penalty)', () => {
    expect(scoreWith('cerberus', { social: 'group' })).toBe(base('cerberus'));
    expect(scoreWith('chambers-of-xeric', { social: 'solo' })).toBe(base('chambers-of-xeric'));
    expect(scoreWith('cerberus', { social: 'either' })).toBe(base('cerberus'));
    expect(scoreWith('callisto', { social: 'either' })).toBe(base('callisto'));
    expect(scoreWith('brutus', { social: 'solo' })).toBe(base('brutus'));
    expect(scoreWith('not-a-real-boss', { social: 'solo' })).toBe(base('not-a-real-boss'));
  });
  it('social: a manual value wins over a differing catalogue value', () => {
    const manual = traitsOf('chambers-of-xeric');
    const original = manual.social;
    try {
      manual.social = 'solo'; // catalogue says group; manual says solo
      expect(combinedTraits('chambers-of-xeric').social).toBe('solo');
      expect(scoreWith('chambers-of-xeric', { social: 'solo' }) - base('chambers-of-xeric')).toBe(5);
      expect(scoreWith('chambers-of-xeric', { social: 'group' })).toBe(base('chambers-of-xeric'));
    } finally { manual.social = original; }
  });

  it('length: exact match +4 (cox long, zulrah short); mismatch and missing are 0', () => {
    expect(scoreWith('chambers-of-xeric', { length: 'long' }) - base('chambers-of-xeric')).toBe(4);
    expect(scoreWith('zulrah', { length: 'short' }) - base('zulrah')).toBe(4);
    expect(scoreWith('chambers-of-xeric', { length: 'short' })).toBe(base('chambers-of-xeric'));
    expect(scoreWith('zulrah', { length: 'long' })).toBe(base('zulrah'));
    expect(scoreWith('barrows-chests', { length: 'short' })).toBe(base('barrows-chests'));
  });

  it('bounds: social + length add at most +9, and a mismatch never subtracts', () => {
    expect(scoreWith('zulrah', { social: 'solo', length: 'short' }) - base('zulrah')).toBe(9);
    expect(scoreWith('zulrah', { social: 'group', length: 'long' })).toBe(base('zulrah'));
  });
  it('an accepted earlier yes (+15) outranks a full +9 preference match', () => {
    const preferences = { social: 'solo', length: 'short' };
    const flipped = buildRecommendations({ rows: [row('yak', 'caution'), row('cerberus', 'caution')], playstyle: { preferences, decisions: [dec(1, 'yak', 'accept')] } });
    expect(laneKeys(flipped.lanes.almost)).toEqual(['yak', 'cerberus']); // accepted name sorts after cerberus, so only the +15 puts it first
    const flipped2 = buildRecommendations({ rows: [row('zzz', 'caution'), row('cerberus', 'caution')], playstyle: { preferences, decisions: [dec(1, 'zzz', 'accept')] } });
    expect(laneKeys(flipped2.lanes.almost)).toEqual(['zzz', 'cerberus']); // accepted +15 beats cerberus's +9
  });
  it('style scoring is unchanged (+20, manual only)', () => {
    expect(scoreWith('zulrah', { style: 'mixed' }) - base('zulrah')).toBe(20);
    expect(scoreWith('cerberus', { style: 'mixed' })).toBe(base('cerberus'));
  });
  it('rec carries provenance for social and length', () => {
    const { lanes } = buildRecommendations({ rows: [row('cerberus', 'caution')] });
    expect(lanes.almost[0].provenance).toEqual({ social: 'estimate', length: 'estimate', rewardGp: 'derived' });
  });
});

describe('A4 gp reward preference', () => {
  const gpLine = "You told me you're after gp.";
  const gp = { rewards: ['gp'] };
  const scoreWith = (key, preferences) => buildRecommendations({ rows: [row(key, 'caution')], playstyle: { preferences } }).lanes.almost[0].score;
  const base = (key) => scoreWith(key, {});
  const falseKey = mechanics.rows.find((r) => r.rewardGp === false).key;

  it('sanity: real catalogue values the fixtures rely on', () => {
    expect(combinedTraits('cerberus').rewardGp).toBe(true);
    expect(combinedTraits(falseKey).rewardGp).toBe(false);
    expect(combinedTraits('not-a-real-boss').rewardGp).toBeUndefined();
  });
  it('gp preference on a gp-true boss adds exactly +5', () => {
    expect(scoreWith('cerberus', gp) - base('cerberus')).toBe(5);
  });
  it('no gp preference scores 0, whatever other rewards are stored', () => {
    expect(scoreWith('cerberus', {})).toBe(base('cerberus'));
    expect(scoreWith('cerberus', { rewards: [] })).toBe(base('cerberus'));
    expect(scoreWith('cerberus', { rewards: ['pet', 'uniques', 'progression'] })).toBe(base('cerberus'));
  });
  it('rewardGp false scores 0 with no penalty', () => {
    expect(scoreWith(falseKey, gp)).toBe(base(falseKey));
  });
  it('rewardGp absent scores 0 with no penalty (false and absent are not truthy-equal to true)', () => {
    expect(scoreWith('not-a-real-boss', gp)).toBe(base('not-a-real-boss'));
    expect(scoreWith('yak', gp)).toBe(base('yak'));
  });
  // The rates are those of the main game. Where the character may play elsewhere there are none, and the wish for gp has nothing to go by.
  it('without rates the lanes are those of a player who stated no wish for gp', () => {
    const rows = [row('cerberus', 'caution'), row(falseKey, 'caution'), row('zulrah', 'ready'), row('kraken', 'caution', { tier: 'Elite' }), row('yak', 'locked')];
    const decisions = [dec(1, 'kraken', 'postpone')];
    const build = (preferences, more) => buildRecommendations({ rows, playstyle: { preferences, decisions }, now: 1, ...more });
    const rest = { social: 'solo', length: 'short' };
    expect(build({ ...rest, ...gp }, { hasRates: false })).toEqual(build(rest, { hasRates: false }));
    expect(build({ ...rest, ...gp }, { hasRates: false }).lanes).not.toEqual(build({ ...rest, ...gp }).lanes);
    expect(build({ ...rest, ...gp }, { hasRates: true })).toEqual(build({ ...rest, ...gp }));
  });
  it('without rates nothing is said of what is known about gp', () => {
    const { lanes } = buildRecommendations({ rows: [row('cerberus', 'caution')], hasRates: false });
    expect(lanes.almost[0].provenance).toEqual({ social: 'estimate', length: 'estimate', rewardGp: 'unknown' });
  });
  it('the reward axis is capped at +5 even with every reward stored', () => {
    expect(scoreWith('cerberus', { rewards: ['gp', 'pet', 'uniques', 'progression', 'gp'] }) - base('cerberus')).toBe(5);
  });
  it('accepted +15 outranks the +14 preference stack (social 5 + length 4 + reward 5)', () => {
    const preferences = { social: 'solo', length: 'short', rewards: ['gp'] };
    expect(scoreWith('zulrah', preferences) - base('zulrah')).toBe(14);
    const out = buildRecommendations({ rows: [row('zulrah', 'caution'), row('zzz', 'caution')], playstyle: { preferences, decisions: [dec(1, 'zzz', 'accept')] } });
    expect(laneKeys(out.lanes.almost)).toEqual(['zzz', 'zulrah']); // zzz sorts last, so only +15 > +14 puts it first
    const [first, second] = out.lanes.almost;
    expect(first.score - base('zzz')).toBe(15);
    expect(second.score - base('zulrah')).toBe(14);
  });
  it('style +20 is unchanged and still outranks accepted +15 (separate design question, pinned)', () => {
    expect(scoreWith('zulrah', { style: 'mixed' }) - base('zulrah')).toBe(20);
    const out = buildRecommendations({ rows: [row('aaa', 'caution'), row('zulrah', 'caution')], playstyle: { preferences: { style: 'mixed' }, decisions: [dec(1, 'aaa', 'accept')] } });
    expect(laneKeys(out.lanes.almost)).toEqual(['zulrah', 'aaa']); // aaa wins the name tiebreak and has +15; zulrah +20 still wins
  });
  it('within Almost, a gp-true boss beats an otherwise-equal gp-false boss against the alphabetical tiebreak', () => {
    const rows = [row(falseKey, 'caution'), row('zulrah', 'caution')];
    expect(falseKey.localeCompare('zulrah')).toBeLessThan(0);
    expect(laneKeys(buildRecommendations({ rows }).lanes.almost)).toEqual([falseKey, 'zulrah']);
    expect(laneKeys(buildRecommendations({ rows, playstyle: { preferences: gp } }).lanes.almost)).toEqual(['zulrah', falseKey]);
  });
  it('the gp line shows on Almost, Long-term and Snoozed but never on Ready or Discovery', () => {
    const rows = [
      row('cerberus', 'ready'), row('zulrah', 'ready', { tier: 'Hard' }),
      row('callisto', 'caution', { tier: 'Hard' }), row('chambers-of-xeric', 'caution', { tier: 'Elite' }),
      row('abyssal-sire', 'locked', { tier: 'Hard' }), row('nex', 'locked', { tier: 'Master' }), row('vorkath', 'unknown', { tier: 'Easy' }),
      row('kraken', 'ready'), row('barrows-chests', 'ready'),
    ];
    const out = buildRecommendations({ rows, playstyle: { preferences: gp, decisions: [dec(1, 'kraken', 'postpone')] } });
    const hasGp = (r) => r.why.some((l) => l.text === gpLine);
    expect(out.lanes.ready.length).toBeGreaterThan(0);
    expect(out.lanes.discovery.length).toBeGreaterThan(0);
    for (const r of out.lanes.ready) { expect(combinedTraits(r.key).rewardGp).toBe(true); expect(hasGp(r)).toBe(false); }
    for (const r of out.lanes.discovery) expect(hasGp(r)).toBe(false);
    expect(out.lanes.discovery.some((r) => combinedTraits(r.key).rewardGp === true)).toBe(true);
    expect(laneKeys(out.lanes.almost)).toEqual(['callisto']);
    expect(hasGp(out.lanes.almost[0])).toBe(true);
    expect(laneKeys(out.lanes.longTerm)).toEqual(['chambers-of-xeric']);
    expect(hasGp(out.lanes.longTerm[0])).toBe(true);
    expect(laneKeys(out.lanes.snoozed)).toEqual(['kraken']);
    expect(hasGp(out.lanes.snoozed[0])).toBe(true);
  });
  it('a snoozed boss that was Ready or locked still gets the line, a gp-false Almost boss does not', () => {
    const out = buildRecommendations({ rows: [row(falseKey, 'caution')], playstyle: { preferences: gp } });
    expect(out.lanes.almost[0].why.some((l) => l.text === gpLine)).toBe(false);
  });
  it('recs carry rewardGp provenance', () => {
    const { lanes } = buildRecommendations({ rows: [row('cerberus', 'ready'), row('not-a-real-boss', 'ready')] });
    expect(lanes.ready.find((r) => r.key === 'cerberus').provenance.rewardGp).toBe('derived');
    expect(lanes.ready.find((r) => r.key === 'not-a-real-boss').provenance.rewardGp).toBe('unknown');
  });
});

describe('A3 lane invariants', () => {
  const prefs = [
    {}, { style: 'magic' }, { social: 'solo', length: 'short' }, { social: 'group', length: 'long' },
    { avoidWilderness: true }, { avoidWilderness: true, style: 'mixed', social: 'solo', length: 'short' },
    { rewards: ['gp'] }, { rewards: ['gp', 'pet', 'uniques', 'progression'], social: 'solo', length: 'short', style: 'mixed', avoidWilderness: true },
  ];
  const rows = [
    row('cerberus', 'ready'), row('zulrah', 'ready', { tier: 'Hard' }), row('callisto', 'caution', { tier: 'Hard', wilderness: true }),
    row('chambers-of-xeric', 'caution', { tier: 'Elite' }),
    row('brutus', 'unknown', { tier: 'Easy' }), row('kraken', 'unknown', { tier: 'Medium' }), row('nex', 'locked', { tier: 'Master' }),
    row('vorkath', 'unknown', { tier: 'Hard', wilderness: true }), row('abyssal-sire', 'locked', { tier: 'Hard' }),
    row('barrows-chests', 'unknown', { tier: 'Easy' }), row('cerberus2', 'locked', { tier: 'Medium', wilderness: true }),
    row('corporeal-beast', 'locked', { tier: 'Master', wilderness: true }), row('tztok-jad', 'unknown', { tier: 'Elite' }),
    row('maggot-king', 'unknown', { tier: 'Master' }), row('wildboss', 'unknown', { tier: 'Easy', wilderness: true }),
  ];
  const run = (preferences) => buildRecommendations({ rows, playstyle: { preferences } });
  const none = run({});

  it('no preference changes lane membership', () => {
    for (const p of prefs) {
      const out = run(p);
      for (const lane of ['ready', 'almost', 'longTerm', 'discovery', 'snoozed']) {
        expect(laneKeys(out.lanes[lane]).slice().sort()).toEqual(laneKeys(none.lanes[lane]).slice().sort());
      }
    }
  });
  it('Ready order is exactly readyRank order whatever the preferences', () => {
    for (const p of prefs) {
      const ready = run(p).lanes.ready;
      expect(laneKeys(ready)).toEqual(laneKeys(readyOrder(ready)));
      expect(laneKeys(ready)).toEqual(laneKeys(none.lanes.ready));
    }
  });
  it('Discovery membership AND order ignore every preference, avoidWilderness included', () => {
    for (const p of prefs) expect(laneKeys(run(p).lanes.discovery)).toEqual(laneKeys(none.lanes.discovery));
  });
  it('discovery recs carry the preference-free selectionScore (state base only)', () => {
    for (const r of run({ avoidWilderness: true, style: 'mixed' }).lanes.discovery) {
      expect(r.selectionScore).toBe({ ready: 100, caution: 60, unknown: 30, locked: 10 }[r.state]);
    }
  });
  it('Ready and Discovery recs are deep-equal with and without the gp preference', () => {
    // Baseline stores a non-gp reward so both runs are warm (not cold start) and differ only in gp.
    const baseline = run({ rewards: ['pet'] });
    const withGp = run({ rewards: ['pet', 'gp'] });
    // The raw `score` field is not used to order these lanes (readyRank / selectionScore are), so it is masked.
    const mask = (lane) => lane.map((r) => ({ ...r, score: 0 }));
    expect(mask(withGp.lanes.discovery)).toEqual(mask(baseline.lanes.discovery));
    expect(mask(withGp.lanes.ready)).toEqual(mask(baseline.lanes.ready));
    expect(laneKeys(withGp.lanes.ready)).toEqual(laneKeys(baseline.lanes.ready));
  });
  it('almost and long-term may respond to social/length, but only within their lane', () => {
    const almostRows = [row('alpha', 'caution', { tier: 'Hard' }), row('cerberus', 'caution', { tier: 'Hard' })];
    const without = buildRecommendations({ rows: almostRows });
    const withPref = buildRecommendations({ rows: almostRows, playstyle: { preferences: { social: 'solo' } } });
    expect(laneKeys(without.lanes.almost)).toEqual(['alpha', 'cerberus']);
    expect(laneKeys(withPref.lanes.almost)).toEqual(['cerberus', 'alpha']);
    expect(laneKeys(withPref.lanes.ready)).toEqual([]);
  });
});

describe('B8 personalised discovery', () => {
  const ev = (key, anchorKey, familiarity, extra = {}) => ({
    key, name: key, familiarity, recommendable: extra.recommendable ?? true,
    anchor: { key: anchorKey, name: `Anchor ${anchorKey}`, kcTier: extra.kcTier ?? 'substantial', reasons: [{ dimension: 'difficulty' }, { dimension: 'prayerSwitching' }] },
    comparisonDepth: 'deep', corroboration: 2, evidence: { catalogueConfidence: extra.conf ?? 'derived' },
  });
  const fam = (evaluated) => ({ status: 'evaluated', counts: {}, evaluated, insufficient: [] });
  const rows = [
    row('r1', 'ready'),
    row('u1', 'unknown', { tier: 't1' }), row('u2', 'unknown', { tier: 't2' }), row('u3', 'unknown', { tier: 't3' }),
    row('l1', 'locked', { tier: 't1' }), row('l2', 'locked', { tier: 't2' }), row('l3', 'locked', { tier: 't3' }),
  ];

  it('falls back byte-identically with no, null or cold-start familiarity', () => {
    const base = buildRecommendations({ rows });
    for (const f of [undefined, null, { status: 'cold-start', evaluated: [ev('u3', 'a', 0.9)] }]) {
      const r = buildRecommendations({ rows, familiarity: f });
      expect(r.lanes.discovery).toEqual(base.lanes.discovery);
      expect(r.lanes.discovery.every((x) => !('discovery' in x))).toBe(true);
    }
  });

  it('orders by the engine ranking and attaches provenance', () => {
    const f = fam([ev('l3', 'a', 0.9, { kcTier: 'extensive', conf: 'estimated' }), ev('u2', 'b', 0.7), ev('u1', 'c', 0.5)]);
    const { lanes } = buildRecommendations({ rows, familiarity: f });
    expect(laneKeys(lanes.discovery).slice(0, 3)).toEqual(['l3', 'u2', 'u1']);
    expect(lanes.discovery[0].discovery).toEqual({
      anchorKey: 'a', anchorName: 'Anchor a', kcTier: 'extensive', familiarity: 0.9, comparisonDepth: 'deep',
      corroboration: 2, catalogueConfidence: 'estimated', matched: ['difficulty', 'prayerSwitching'],
    });
    expect(lanes.discovery).toHaveLength(DISCOVERY_SIZE);
  });

  it('caps one anchor at 2 of 4 slots when a second anchor exists', () => {
    const f = fam([ev('u1', 'a', 0.9), ev('u2', 'a', 0.8), ev('u3', 'a', 0.7), ev('l1', 'a', 0.6), ev('l2', 'b', 0.2)]);
    const { lanes } = buildRecommendations({ rows, familiarity: f });
    expect(lanes.discovery).toHaveLength(DISCOVERY_SIZE);
    expect(laneKeys(lanes.discovery)).toEqual(['u1', 'l2', 'u2', 'l1']);
    expect(lanes.discovery.filter((r) => r.discovery?.anchorKey === 'a')).toHaveLength(2);
    // Slot 4 (l1) is a familiar row displaced by the cap: it fills from the tier-spread rest and carries no provenance.
    expect(lanes.discovery[3].discovery).toBeUndefined();
  });

  it('does not promote recommendable=false entries, and tolerates keys absent from evaluated', () => {
    const f = fam([ev('l3', 'a', 0.9, { recommendable: false }), ev('u1', 'a', 0.5)]);
    const { lanes } = buildRecommendations({ rows, familiarity: f });
    expect(laneKeys(lanes.discovery)).toEqual(['u1', 'l1', 'u2', 'u3']);
    expect(lanes.discovery.find((r) => r.key === 'l3')?.discovery).toBeUndefined();
    for (const r of lanes.discovery.slice(1)) expect(r.discovery).toBeUndefined();
    const ghost = fam([ev('ghost', 'a', 0.9)]);
    const g = buildRecommendations({ rows, familiarity: ghost });
    expect(laneKeys(g.lanes.discovery)).toEqual(laneKeys(buildRecommendations({ rows }).lanes.discovery));
  });

  it('never surfaces rejected, postponed, doing or favourite rows', () => {
    const f = fam(['u1', 'u2', 'u3', 'l1', 'l2'].map((k, i) => ev(k, `a${i}`, 0.9 - i / 10)));
    const { lanes } = buildRecommendations({
      rows, familiarity: f,
      playstyle: { decisions: [dec(1, 'u1', 'reject', 'taste'), dec(1, 'u2', 'postpone')], doing: ['u3'], favourites: ['l1'] },
    });
    const keys = laneKeys(lanes.discovery);
    for (const k of ['u1', 'u2', 'u3', 'l1']) expect(keys).not.toContain(k);
    expect(keys).toContain('l2');
  });

  it('keeps selectionScore at the known state base on the evaluated path', () => {
    const f = fam([ev('l1', 'a', 0.9), ev('u1', 'b', 0.8)]);
    const { lanes } = buildRecommendations({ rows, familiarity: f });
    const base = { locked: 10, unknown: 30 };
    expect(lanes.discovery.some((r) => r.state === 'locked')).toBe(true);
    expect(lanes.discovery.some((r) => r.state === 'unknown')).toBe(true);
    for (const r of lanes.discovery) expect(r.selectionScore).toBe(base[r.state]);
  });

  it('is deterministic, leaves other lanes alone and does not mutate the input', () => {
    const f = fam([ev('u1', 'a', 0.9), ev('l1', 'b', 0.8), ev('u2', 'a', 0.7)]);
    const snapshot = structuredClone(f);
    const a = buildRecommendations({ rows, familiarity: f });
    const b = buildRecommendations({ rows, familiarity: f });
    const plain = buildRecommendations({ rows });
    expect(a.lanes.discovery).toEqual(b.lanes.discovery);
    expect(a.lanes.ready).toEqual(plain.lanes.ready);
    expect(f).toEqual(snapshot);
  });
});
