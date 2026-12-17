// The Playstyle Advisor data model: validation, cleaning, folding and the idempotent merge the
// account store leans on. Pure, so these run under plain Node like the rest of the shared suite.
import { describe, expect, it } from 'vitest';
import {
  MAX_DECISIONS,
  addDecision,
  cleanDecisions,
  cleanPlaystyle,
  cleanPreferences,
  emptyPlaystyle,
  foldDecisions,
  isDecision,
  mergePlaystyle,
  removeDecision,
} from '../../../src/shared/playstyle/model.js';

const dec = (ts, target, action, reason) => ({ ts, target, action, ...(reason ? { reason } : {}) });

describe('isDecision', () => {
  it('accepts the three actions with a boss-key target', () => {
    expect(isDecision(dec(1, 'zulrah', 'accept'))).toBe(true);
    expect(isDecision(dec(1, 'zulrah', 'postpone'))).toBe(true);
    expect(isDecision(dec(1, 'zulrah', 'reject', 'taste'))).toBe(true);
  });

  it('rejects already_doing as an action (it is the doing state, not a decision)', () => {
    expect(isDecision(dec(1, 'zulrah', 'already_doing'))).toBe(false);
  });

  it('requires a valid reason exactly for reject', () => {
    expect(isDecision(dec(1, 'zulrah', 'reject'))).toBe(false);
    expect(isDecision(dec(1, 'zulrah', 'reject', 'nonsense'))).toBe(false);
    expect(isDecision({ ts: 1, target: 'zulrah', action: 'accept', reason: 'taste' })).toBe(false);
  });

  it('requires a well-formed boss-key target and a finite ts', () => {
    expect(isDecision(dec(1, 'Zulrah!', 'accept'))).toBe(false);
    expect(isDecision(dec(1, '', 'accept'))).toBe(false);
    expect(isDecision(dec(Number.NaN, 'zulrah', 'accept'))).toBe(false);
  });
});

describe('cleanPreferences', () => {
  it('keeps well-formed axes and drops the rest', () => {
    const clean = cleanPreferences({ style: 'ranged', social: 'group', length: 'short', avoidWilderness: true, rewards: ['pet', 'gp', 'bogus'], junk: 1 });
    expect(clean).toEqual({ style: 'ranged', social: 'group', length: 'short', avoidWilderness: true, rewards: ['gp', 'pet'] });
  });

  it('drops bad enum values and non-object input', () => {
    expect(cleanPreferences({ style: 'kungfu', social: 'duo' })).toEqual({});
    expect(cleanPreferences(null)).toEqual({});
    expect(cleanPreferences([1, 2])).toEqual({});
  });
});

describe('cleanDecisions', () => {
  it('drops malformed entries, dedups by identity, and sorts by ts', () => {
    const out = cleanDecisions([
      dec(3, 'vorkath', 'accept'),
      dec(1, 'zulrah', 'accept'),
      dec(1, 'zulrah', 'accept'), // duplicate identity
      { ts: 2, target: 'bad key', action: 'accept' }, // malformed target
      dec(2, 'zulrah', 'reject', 'taste'),
    ]);
    expect(out.map((d) => [d.ts, d.target, d.action])).toEqual([
      [1, 'zulrah', 'accept'],
      [2, 'zulrah', 'reject'],
      [3, 'vorkath', 'accept'],
    ]);
  });

  it('caps to the newest MAX_DECISIONS by ts', () => {
    const many = Array.from({ length: MAX_DECISIONS + 50 }, (_, i) => dec(i + 1, `boss-${i}`, 'accept'));
    const out = cleanDecisions(many);
    expect(out).toHaveLength(MAX_DECISIONS);
    expect(out[0].ts).toBe(51); // the oldest 50 were dropped
    expect(out[out.length - 1].ts).toBe(MAX_DECISIONS + 50);
  });
});

describe('cleanPlaystyle', () => {
  it('revives a legacy/absent playstyle to the empty shape, dropping nothing valid', () => {
    expect(cleanPlaystyle(undefined)).toEqual(emptyPlaystyle());
    const out = cleanPlaystyle({ preferences: { style: 'magic' }, decisions: [dec(1, 'zulrah', 'accept')], favourites: ['zulrah', 'zulrah', 'bad key'], doing: ['vorkath'] });
    expect(out.preferences).toEqual({ style: 'magic' });
    expect(out.favourites).toEqual(['zulrah']);
    expect(out.doing).toEqual(['vorkath']);
    expect(out.decisions).toHaveLength(1);
  });

  it('carries favouritesSeeded only when it is strictly true (an unseeded account has no such key)', () => {
    expect(cleanPlaystyle({ favouritesSeeded: true }).favouritesSeeded).toBe(true);
    expect('favouritesSeeded' in cleanPlaystyle({ favouritesSeeded: 1 })).toBe(false);
    expect('favouritesSeeded' in cleanPlaystyle({})).toBe(false);
    expect('favouritesSeeded' in emptyPlaystyle()).toBe(false);
  });
});

describe('addDecision', () => {
  it('appends a valid decision and keeps the log clean', () => {
    const out = addDecision([dec(1, 'zulrah', 'accept')], dec(2, 'vorkath', 'postpone'));
    expect(out.map((d) => d.target)).toEqual(['zulrah', 'vorkath']);
  });
  it('refuses a malformed decision, returning the cleaned existing log', () => {
    expect(addDecision([dec(1, 'zulrah', 'accept')], dec(2, 'vorkath', 'reject'))).toHaveLength(1);
  });
});

describe('removeDecision', () => {
  it('removes a boss\'s decisions of one action, leaving every other decision', () => {
    const log = [dec(1, 'zulrah', 'postpone'), dec(2, 'vorkath', 'accept'), dec(3, 'tob', 'reject', 'taste')];
    const out = removeDecision(log, 'zulrah', 'postpone');
    expect(out.map((d) => [d.target, d.action])).toEqual([['vorkath', 'accept'], ['tob', 'reject']]);
  });

  it('leaves the same boss\'s other actions in place (only the named action goes)', () => {
    const log = [dec(1, 'zulrah', 'accept'), dec(2, 'zulrah', 'postpone')];
    expect(removeDecision(log, 'zulrah', 'postpone')).toEqual([dec(1, 'zulrah', 'accept')]);
  });

  it('un-postpone returns the boss to its natural lane: no suppression, no taste, no accept', () => {
    const fold = foldDecisions(removeDecision([dec(1, 'tob', 'postpone')], 'tob', 'postpone'));
    expect(fold.postponed.has('tob')).toBe(false);
    expect(fold.suppressed.has('tob')).toBe(false);
    expect(fold.accepted.has('tob')).toBe(false);
  });

  it('un-plan removes the accept with no counter-decision left behind', () => {
    const out = removeDecision([dec(1, 'zulrah', 'accept')], 'zulrah', ['accept']);
    expect(out).toEqual([]);
    expect(foldDecisions(out).accepted.has('zulrah')).toBe(false);
  });

  it('bring-back clears a postpone AND an earlier accept, so the boss is neither snoozed nor Planned', () => {
    const log = [dec(1, 'tob', 'accept'), dec(2, 'tob', 'postpone')];
    const out = removeDecision(log, 'tob', ['accept', 'postpone']);
    expect(out).toEqual([]);
    const fold = foldDecisions(out);
    expect(fold.accepted.has('tob')).toBe(false);
    expect(fold.postponed.has('tob')).toBe(false);
  });

  it('a list leaves a different boss\'s matching action and the same boss\'s reject untouched', () => {
    const log = [dec(1, 'tob', 'reject', 'taste'), dec(2, 'tob', 'postpone'), dec(3, 'zulrah', 'accept')];
    const out = removeDecision(log, 'tob', ['accept', 'postpone']);
    expect(out.map((d) => [d.target, d.action])).toEqual([['tob', 'reject'], ['zulrah', 'accept']]); // tob's reject stays, zulrah untouched
  });

  it('is idempotent and safe on a missing boss or a non-array', () => {
    const log = [dec(1, 'zulrah', 'accept')];
    expect(removeDecision(log, 'vorkath', 'accept')).toEqual(log); // nothing matches
    expect(removeDecision(removeDecision(log, 'zulrah', 'accept'), 'zulrah', 'accept')).toEqual([]);
    expect(removeDecision(undefined, 'zulrah', 'accept')).toEqual([]);
  });
});

describe('foldDecisions', () => {
  it('takes the latest decision per target by ts, not by array position', () => {
    const fold = foldDecisions([dec(5, 'zulrah', 'reject', 'taste'), dec(9, 'zulrah', 'accept'), dec(1, 'zulrah', 'postpone')]);
    expect(fold.accepted.has('zulrah')).toBe(true);
    expect(fold.rejected.has('zulrah')).toBe(false);
    expect(fold.postponed.has('zulrah')).toBe(false);
  });

  it('postpone suppresses but is never a taste signal', () => {
    const fold = foldDecisions([dec(1, 'tob', 'postpone')]);
    expect(fold.postponed.has('tob')).toBe(true);
    expect(fold.suppressed.has('tob')).toBe(true);
    expect(fold.tasteRejections.has('tob')).toBe(false);
  });

  it('only a taste reject is a taste signal; a situational reject is not', () => {
    const fold = foldDecisions([dec(1, 'vorkath', 'reject', 'too_hard'), dec(1, 'zulrah', 'reject', 'taste')]);
    expect(fold.tasteRejections.has('zulrah')).toBe(true);
    expect(fold.tasteRejections.has('vorkath')).toBe(false);
    expect(fold.suppressed.has('vorkath')).toBe(true); // still suppressed, just not by taste
    expect(fold.rejected.has('vorkath')).toBe(true);
  });
});

describe('mergePlaystyle (absorb)', () => {
  const target = {
    preferences: { style: 'ranged' },
    decisions: [dec(2, 'zulrah', 'accept')],
    favourites: ['zulrah'],
    doing: ['vorkath'],
  };
  const shadow = {
    preferences: { style: 'magic', social: 'solo' }, // style loses to target; social is new
    decisions: [dec(1, 'vorkath', 'postpone'), dec(2, 'zulrah', 'accept')], // zulrah dup with target
    favourites: ['vorkath'],
    doing: ['vorkath', 'zulrah'],
  };

  it('prefers the hash account per preference key and unions the rest', () => {
    const merged = mergePlaystyle(target, shadow);
    expect(merged.preferences).toEqual({ style: 'ranged', social: 'solo' });
    expect(merged.decisions.map((d) => [d.ts, d.target])).toEqual([[1, 'vorkath'], [2, 'zulrah']]);
    expect(new Set(merged.favourites)).toEqual(new Set(['zulrah', 'vorkath']));
    expect(new Set(merged.doing)).toEqual(new Set(['vorkath', 'zulrah']));
  });

  it('is idempotent: folding the already-merged result again changes nothing (crash recovery)', () => {
    const once = mergePlaystyle(target, shadow);
    const twice = mergePlaystyle(once, shadow);
    expect(twice).toEqual(once);
    expect(twice.decisions).toHaveLength(2); // the shared zulrah accept is not duplicated
  });

  it('seeds the merge when either side is seeded (never un-seeds), and stays idempotent with the mark', () => {
    expect('favouritesSeeded' in mergePlaystyle(target, shadow)).toBe(false); // neither side seeded
    expect(mergePlaystyle({ ...target, favouritesSeeded: true }, shadow).favouritesSeeded).toBe(true);
    expect(mergePlaystyle(target, { ...shadow, favouritesSeeded: true }).favouritesSeeded).toBe(true);
    const once = mergePlaystyle({ ...target, favouritesSeeded: true }, shadow);
    expect(mergePlaystyle(once, shadow)).toEqual(once);
  });
});
