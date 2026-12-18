import { describe, it, expect } from 'vitest';
import { readyOrder } from '../../../src/shared/bosses/readyRank.js';
import { sortName as rendererSortName } from '../../../src/renderer/views/bossSearch.js';
import { sortName as sharedSortName } from '../../../src/shared/progress/rank.js';

const r = (key, extra = {}) => ({ key, name: key, onTask: false, tier: null, guide: null, ...extra });

describe('readyOrder (shared Ready comparator)', () => {
  it('on-task first, then hardest tier, then gp/hr, then name', () => {
    const rows = [
      r('z', { tier: 'Easy', guide: { gpPerHour: 100 } }),
      r('a', { tier: 'Grandmaster' }),
      r('task', { onTask: true, tier: 'Easy' }),
      r('rich', { tier: 'Easy', guide: { gpPerHour: 999 } }),
    ];
    expect(readyOrder(rows).map((x) => x.key)).toEqual(['task', 'a', 'rich', 'z']);
  });

  it('a known gp/hr sorts before an unknown one; name breaks the final tie', () => {
    const rows = [r('b', { tier: 'Easy' }), r('a', { tier: 'Easy', guide: { gpPerHour: 1 } })];
    expect(readyOrder(rows).map((x) => x.key)).toEqual(['a', 'b']);
  });

  it('falls back on a missing name (uses key) and a null tier (sorts last)', () => {
    const rows = [r('b', { name: undefined }), r('a', { name: undefined })];
    expect(readyOrder(rows).map((x) => x.key)).toEqual(['a', 'b']);
  });

  it('does not mutate the input array', () => {
    const rows = [r('b', { tier: 'Easy' }), r('a', { tier: 'Easy' })];
    const before = rows.map((x) => x.key);
    readyOrder(rows);
    expect(rows.map((x) => x.key)).toEqual(before);
  });

  it('among on-task rows the harder tier wins', () => {
    const rows = [r('e', { onTask: true, tier: 'Easy' }), r('m', { onTask: true, tier: 'Master' })];
    expect(readyOrder(rows).map((x) => x.key)).toEqual(['m', 'e']);
  });

  it('a tier outside the ladder sorts last, like a null tier', () => {
    const rows = [r('a', { tier: 't1' }), r('b', { tier: null }), r('c', { tier: 'Easy' })];
    expect(readyOrder(rows).map((x) => x.key)).toEqual(['c', 'a', 'b']);
  });

  it('a non-finite gp/hr is unknown and sorts after a known rate', () => {
    const rows = [
      r('a', { tier: 'Easy', guide: { gpPerHour: Infinity } }),
      r('b', { tier: 'Easy', guide: { gpPerHour: NaN } }),
      r('c', { tier: 'Easy', guide: { gpPerHour: 5 } }),
    ];
    expect(readyOrder(rows).map((x) => x.key)).toEqual(['c', 'a', 'b']);
  });

  it('a leading "The" is ignored in the name tie-break', () => {
    const rows = [r('beta', { name: 'Beta' }), r('alpha', { name: 'The Alpha' })];
    expect(readyOrder(rows).map((x) => x.key)).toEqual(['alpha', 'beta']);
  });

  it('shared sortName matches the renderer sortName the Dashboard used (parity linchpin)', () => {
    for (const name of ['The Nightmare', "K'ril Tsutsaroth", 'TzKal-Zuk', 'Corrupted  Gauntlet', "Vet'ion", 'Araxxor', 'Zalcano', 'Dagannoth Rex', 'the Leviathan', '']) {
      expect(sharedSortName(name)).toBe(rendererSortName(name));
    }
  });
});
