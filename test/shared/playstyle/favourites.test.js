import { describe, expect, it } from 'vitest';
import { effectiveFavourites, toggleFavourite } from '../../../src/shared/playstyle/favourites.js';

describe('effectiveFavourites', () => {
  it('shows the account its own list when it has one', () => {
    expect(effectiveFavourites(['zulrah'], ['vorkath', 'kraken'])).toEqual(['zulrah']);
  });

  it('falls back to the legacy global list when the account has none', () => {
    expect(effectiveFavourites([], ['vorkath', 'kraken'])).toEqual(['vorkath', 'kraken']);
  });

  it('returns an empty list when neither has favourites', () => {
    expect(effectiveFavourites([], [])).toEqual([]);
    expect(effectiveFavourites(undefined, undefined)).toEqual([]);
  });

  it('returns a fresh array, never the stored one', () => {
    const per = ['zulrah'];
    const out = effectiveFavourites(per, []);
    expect(out).not.toBe(per);
    out.push('vorkath');
    expect(per).toEqual(['zulrah']);
  });

  it('a seeded account keeps its own empty list instead of resurrecting the legacy global list', () => {
    // Once the account has written its own favourites (seeded), an empty own list is a deliberate
    // zero, not "unmigrated": the legacy global list must not reappear.
    expect(effectiveFavourites([], ['vorkath', 'kraken'], true)).toEqual([]);
    // Unseeded and empty still falls back (the pre-first-write display).
    expect(effectiveFavourites([], ['vorkath', 'kraken'], false)).toEqual(['vorkath', 'kraken']);
    // A seeded account with its own list shows that list, untouched by the global one.
    expect(effectiveFavourites(['zulrah'], ['vorkath'], true)).toEqual(['zulrah']);
  });
});

describe('toggleFavourite', () => {
  it('adds a key that is absent, at the end', () => {
    expect(toggleFavourite(['zulrah'], 'vorkath')).toEqual(['zulrah', 'vorkath']);
  });

  it('removes a key that is present', () => {
    expect(toggleFavourite(['zulrah', 'vorkath'], 'zulrah')).toEqual(['vorkath']);
  });

  it('drops repeats and tolerates a non-array', () => {
    expect(toggleFavourite(['zulrah', 'zulrah'], 'vorkath')).toEqual(['zulrah', 'vorkath']);
    expect(toggleFavourite(undefined, 'zulrah')).toEqual(['zulrah']);
  });
});

describe('the first per-account write imports the legacy list', () => {
  it('starring one boss on an account with only legacy favourites keeps them all', () => {
    const global = ['vorkath', 'kraken'];
    const base = effectiveFavourites([], global); // account has none yet
    const next = toggleFavourite(base, 'zulrah');
    expect(next).toEqual(['vorkath', 'kraken', 'zulrah']);
  });

  it('unstarring a legacy favourite removes only it and keeps the rest', () => {
    const global = ['vorkath', 'kraken'];
    const base = effectiveFavourites([], global);
    expect(toggleFavourite(base, 'vorkath')).toEqual(['kraken']);
  });
});
