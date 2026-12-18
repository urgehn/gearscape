import { describe, expect, it } from 'vitest';
import { catalogueTraitsOf, combinedTraits, provenanceOf, isRankable, findTraitConflicts } from '../../../src/shared/playstyle/catalogueTraits.js';
import { traitsOf } from '../../../src/shared/playstyle/traits.js';
import m from '../../../src/shared/data/boss-mechanics.json';

describe('catalogue-to-trait adapter', () => {
  it('maps catalogue social/length and the rewardGp fact; never style or rewardExtra (gated)', () => {
    const t = catalogueTraitsOf('abyssal-sire');
    expect(t.social).toBe('solo');
    expect(t.length).toBe('short');
    expect(t.rewardGp).toBe(true);
    expect(t).not.toHaveProperty('rewardExtra');
    expect(t).not.toHaveProperty('style');
  });

  it('unknown boss fabricates nothing; absent fields stay absent', () => {
    expect(catalogueTraitsOf('not-a-boss')).toEqual({});
    const noSocial = m.rows.find((r) => !Object.hasOwn(r, 'social')).key;
    expect(catalogueTraitsOf(noSocial)).not.toHaveProperty('social');
  });

  it('marks social/length as unreviewed estimates and rewardGp as derived', () => {
    expect(provenanceOf('abyssal-sire', 'social')).toBe('estimate');
    expect(provenanceOf('abyssal-sire', 'length')).toBe('estimate');
    expect(provenanceOf('abyssal-sire', 'rewardGp')).toBe('derived');
    expect(provenanceOf('zulrah', 'style')).toBe('manual');
  });

  it('keeps rewardExtra out of the permitted ranking interface while unreviewed', () => {
    for (const r of m.rows) {
      expect(provenanceOf(r.key, 'rewardExtra')).not.toBe('reviewed');
      expect(isRankable(r.key, 'rewardExtra')).toBe(false);
    }
  });

  it('the gate is provenance-driven: a synthetic reviewed rewardExtra becomes rankable', () => {
    const fake = { estimate: m.estimate, rows: [{ key: 'x', rewardGp: true, rewardExtra: ['uniques'], reviewed: ['rewardExtra'] }] };
    expect(provenanceOf('x', 'rewardExtra', fake)).toBe('reviewed');
    expect(catalogueTraitsOf('x', fake).rewardExtra).toEqual(['uniques']);
    expect(isRankable('x', 'rewardExtra', fake)).toBe(true);
  });

  it('preserves rewardGp true/false/unknown without defaulting absent to false', () => {
    expect(catalogueTraitsOf('abyssal-sire').rewardGp).toBe(true);
    const falseKey = m.rows.find((r) => r.rewardGp === false).key;
    expect(catalogueTraitsOf(falseKey).rewardGp).toBe(false);
    expect(catalogueTraitsOf('not-a-boss')).not.toHaveProperty('rewardGp');
    expect(provenanceOf('not-a-boss', 'rewardGp')).toBe('unknown');
  });

  it('is pure and deterministic', () => {
    expect(catalogueTraitsOf('abyssal-sire')).toEqual(catalogueTraitsOf('abyssal-sire'));
    const before = JSON.stringify(m.rows[0]);
    catalogueTraitsOf('abyssal-sire');
    expect(JSON.stringify(m.rows[0])).toBe(before);
  });

  it('manual wins; catalogue fills only where manual is silent', () => {
    expect(combinedTraits('zulrah').style).toBe('mixed');
    expect(combinedTraits('zulrah').social).toBe(catalogueTraitsOf('zulrah').social);
    expect(combinedTraits('tombs-of-amascut').social).toBe('group');
    expect(traitsOf('abyssal-sire')).toEqual({});
    expect(combinedTraits('not-a-boss')).toEqual({});
  });

  it('isRankable is true for manual and catalogue social/length/rewardGp, false for absent', () => {
    expect(isRankable('zulrah', 'style')).toBe(true);
    expect(isRankable('abyssal-sire', 'length')).toBe(true);
    expect(isRankable('abyssal-sire', 'style')).toBe(false);
    expect(isRankable('not-a-boss', 'social')).toBe(false);
  });

  it('findTraitConflicts: clean today; detects undocumented, stale and mismatched', () => {
    const clean = findTraitConflicts();
    expect(clean.undocumented).toEqual([]);
    expect(clean.stale).toEqual([]);
    expect(clean.mismatched).toEqual([]);
    const rows = [{ key: 'kraken', style: 'ranged' }];
    expect(findTraitConflicts({ kraken: { style: 'magic' } }, rows, {}).undocumented).toHaveLength(1);
    const ok = { kraken: { style: { manual: 'magic', catalogue: 'ranged', reason: 'intentional: GearScape standard' } } };
    const okRes = findTraitConflicts({ kraken: { style: 'magic' } }, rows, ok);
    expect(okRes.undocumented).toEqual([]);
    expect(okRes.mismatched).toEqual([]);
    const stale = { kraken: { style: { manual: 'magic', catalogue: 'magic', reason: 'x' } } };
    expect(findTraitConflicts({ kraken: { style: 'magic' } }, [{ key: 'kraken', style: 'magic' }], stale).stale).toHaveLength(1);
    const wrong = { kraken: { style: { manual: 'magic', catalogue: 'melee', reason: 'x' } } };
    expect(findTraitConflicts({ kraken: { style: 'magic' } }, rows, wrong).mismatched).toHaveLength(1);
    const noReason = { kraken: { style: { manual: 'magic', catalogue: 'ranged', reason: '' } } };
    expect(findTraitConflicts({ kraken: { style: 'magic' } }, rows, noReason).mismatched).toHaveLength(1);
  });

  it('flags orphaned, axis-less and blank-reason overrides', () => {
    const rows = [{ key: 'kraken', style: 'ranged' }];
    const orphan = { 'not-a-boss': { style: { manual: 'x', catalogue: 'y', reason: 'r' } } };
    const r1 = findTraitConflicts({ kraken: { style: 'magic' } }, rows, orphan);
    expect(r1.stale).toEqual([{ key: 'not-a-boss', axis: 'style' }]);
    expect(r1.undocumented).toHaveLength(1);
    const noAxis = { kraken: { social: { manual: 'solo', catalogue: 'group', reason: 'r' } } };
    expect(findTraitConflicts({ kraken: { style: 'magic' } }, rows, noAxis).stale).toHaveLength(1);
    const blank = { kraken: { style: { manual: 'magic', catalogue: 'ranged', reason: '  ' } } };
    const r3 = findTraitConflicts({ kraken: { style: 'magic' } }, rows, blank);
    expect(r3.mismatched).toHaveLength(1);
    expect(r3.stale).toEqual([]);
  });

  it('returns a copy of a reviewed rewardExtra, not the catalogue array', () => {
    const fake = { estimate: m.estimate, rows: [{ key: 'x', rewardGp: true, rewardExtra: ['uniques'], reviewed: ['rewardExtra'] }] };
    const got = catalogueTraitsOf('x', fake).rewardExtra;
    expect(got).not.toBe(fake.rows[0].rewardExtra);
    got.push('mutated');
    expect(fake.rows[0].rewardExtra).toEqual(['uniques']);
  });
});
