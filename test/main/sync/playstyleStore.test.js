// The account store's Personal Playstyle Advisor setters, and the cache-key guarantee that lets
// them run without busting the boss/setup caches: accountDataKey must ignore manual.playstyle and
// must never mutate the shared account object.
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { emptyAccount } from '../../../src/shared/account.js';
import { createAccountStore } from '../../../src/main/sync/accountStore.js';
import { accountDataKey } from '../../../src/main/engines.js';

const T0 = Date.UTC(2026, 11, 17, 12, 0, 0);

describe('accountDataKey excludes manual.playstyle', () => {
  it('does not mutate the shared account, and strips playstyle for the digest', () => {
    const account = emptyAccount('hash-1', 'Tester');
    account.manual.playstyle.decisions.push({ ts: 1, target: 'zulrah', action: 'accept' });
    const before = JSON.stringify(account.manual.playstyle);
    accountDataKey(account);
    // The playstyle data is still there afterwards — a shallow clone, never a delete on the live object.
    expect(JSON.stringify(account.manual.playstyle)).toBe(before);
  });

  it('two accounts that differ only in playstyle hash the same', () => {
    const a = emptyAccount('hash-2', 'Tester');
    const b = emptyAccount('hash-2', 'Tester');
    b.manual.playstyle.preferences.style = 'ranged';
    b.manual.playstyle.decisions.push({ ts: 5, target: 'vorkath', action: 'reject', reason: 'taste' });
    b.manual.playstyle.favourites.push('zulrah');
    expect(accountDataKey(a)).toBe(accountDataKey(b));
  });

  it('an account with no playstyle key hashes the same as one with the empty playstyle (legacy back-compat)', () => {
    const legacy = emptyAccount('hash-3', 'Tester');
    delete legacy.manual.playstyle; // a file written before Layer 2a
    const current = emptyAccount('hash-3', 'Tester');
    expect(accountDataKey(legacy)).toBe(accountDataKey(current));
  });

  it('still changes when a non-playstyle manual field changes (cache stays correct)', () => {
    const a = emptyAccount('hash-4', 'Tester');
    const b = emptyAccount('hash-4', 'Tester');
    b.manual.unusable = [4151];
    expect(accountDataKey(a)).not.toBe(accountDataKey(b));
  });
});

describe('playstyle store setters', () => {
  let dir;
  let clock;
  let store;
  const newStore = () => createAccountStore(dir, { now: () => clock });

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-playstyle-'));
    clock = T0;
    store = newStore();
    await store.load();
    await store.apply({ accountHash: 'hash-9', rsn: 'Main' });
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const playstyle = () => store.get('hash-9').manual.playstyle;

  it('merges stated preferences per key and persists across a reload', async () => {
    await store.setPlaystylePreferences('hash-9', { style: 'magic', social: 'solo' });
    await store.setPlaystylePreferences('hash-9', { style: 'ranged' }); // style changes, social stays
    expect(playstyle().preferences).toEqual({ style: 'ranged', social: 'solo' });

    const reloaded = newStore();
    await reloaded.load();
    expect(reloaded.get('hash-9').manual.playstyle.preferences).toEqual({ style: 'ranged', social: 'solo' });
  });

  it('clears a single preference axis when the patch gives it as null', async () => {
    await store.setPlaystylePreferences('hash-9', { style: 'magic', social: 'solo' });
    await store.setPlaystylePreferences('hash-9', { style: null }); // "No preference" for style
    expect(playstyle().preferences).toEqual({ social: 'solo' });
  });

  it('appends a stamped decision and refuses a malformed one', async () => {
    clock = T0 + 1000;
    await store.appendPlaystyleDecision('hash-9', { target: 'zulrah', action: 'accept' });
    clock = T0 + 2000;
    await store.appendPlaystyleDecision('hash-9', { target: 'vorkath', action: 'reject', reason: 'taste' });
    const before = playstyle().decisions.length;
    await store.appendPlaystyleDecision('hash-9', { target: 'tob', action: 'reject' }); // no reason → refused
    expect(playstyle().decisions.length).toBe(before);
    expect(playstyle().decisions).toEqual([
      { ts: T0 + 1000, target: 'zulrah', action: 'accept' },
      { ts: T0 + 2000, target: 'vorkath', action: 'reject', reason: 'taste' },
    ]);
  });

  it('removePlaystyleDecision un-snoozes a boss with no false accept, and persists across a reload', async () => {
    clock = T0 + 10;
    await store.appendPlaystyleDecision('hash-9', { target: 'zulrah', action: 'accept' });
    clock = T0 + 20;
    await store.appendPlaystyleDecision('hash-9', { target: 'tob', action: 'postpone' });
    await store.removePlaystyleDecision('hash-9', 'tob', ['accept', 'postpone']); // "Bring back"
    // tob's postpone is gone and the log never gained an accept for tob; zulrah's accept is untouched.
    expect(playstyle().decisions).toEqual([{ ts: T0 + 10, target: 'zulrah', action: 'accept' }]);
    expect(playstyle().decisions.some((d) => d.target === 'tob')).toBe(false);

    const reloaded = newStore();
    await reloaded.load();
    expect(reloaded.get('hash-9').manual.playstyle.decisions).toEqual([{ ts: T0 + 10, target: 'zulrah', action: 'accept' }]);
  });

  it('bring-back clears a postpone AND an earlier accept on the SAME boss (never Planned, never a "yes")', async () => {
    clock = T0 + 10;
    await store.appendPlaystyleDecision('hash-9', { target: 'tob', action: 'accept' }); // was Planned
    clock = T0 + 20;
    await store.appendPlaystyleDecision('hash-9', { target: 'tob', action: 'postpone' }); // then set aside
    await store.removePlaystyleDecision('hash-9', 'tob', ['accept', 'postpone']); // Bring back = clean slate
    expect(playstyle().decisions).toEqual([]); // no lingering accept, no postpone, no false decision
  });

  it('removePlaystyleDecision un-plans by removing the accept, leaving no counter-decision', async () => {
    clock = T0 + 10;
    await store.appendPlaystyleDecision('hash-9', { target: 'zulrah', action: 'accept' });
    await store.removePlaystyleDecision('hash-9', 'zulrah', ['accept']); // "Planned ✓" undo
    expect(playstyle().decisions).toEqual([]);
  });

  it('removePlaystyleDecision is a no-op (no new revision) when nothing matches', async () => {
    clock = T0 + 10;
    await store.appendPlaystyleDecision('hash-9', { target: 'zulrah', action: 'accept' });
    const before = store.get('hash-9').revision;
    await store.removePlaystyleDecision('hash-9', 'vorkath', ['accept']); // no such entry
    await store.removePlaystyleDecision('hash-9', 'zulrah', ['postpone']); // wrong action for zulrah
    expect(store.get('hash-9').revision).toBe(before);
    expect(playstyle().decisions).toEqual([{ ts: T0 + 10, target: 'zulrah', action: 'accept' }]);
  });

  it('keeps a stored rewards preference when another axis is set (hidden-control back-compat)', async () => {
    // Rewards has no control in 2a, but a legacy/stored value must survive a later preference edit:
    // setPlaystylePreferences merges per key, so a style patch leaves rewards in place.
    await store.setPlaystylePreferences('hash-9', { rewards: ['pet', 'gp'] }); // cleanPreferences sorts to ['gp', 'pet']
    await store.setPlaystylePreferences('hash-9', { style: 'magic' });
    expect(playstyle().preferences).toEqual({ rewards: ['gp', 'pet'], style: 'magic' });
    const reloaded = newStore();
    await reloaded.load();
    expect(reloaded.get('hash-9').manual.playstyle.preferences.rewards).toEqual(['gp', 'pet']);
  });

  it('toggles the doing set, and refuses a removal of one not present', async () => {
    await store.setPlaystyleDoing('hash-9', 'zulrah', true);
    await store.setPlaystyleDoing('hash-9', 'zulrah', true); // idempotent
    expect(playstyle().doing).toEqual(['zulrah']);
    await store.setPlaystyleDoing('hash-9', 'zulrah', false);
    expect(playstyle().doing).toEqual([]);
  });

  it('sets the whole favourites list at once, cleaned, marks the account seeded, and persists across a reload', async () => {
    // A wholesale write replaces the list (how the Advisor/Bosses/Dashboard import the legacy global
    // list), dropping repeats and anything that is not a boss key.
    await store.setPlaystyleFavourites('hash-9', ['vorkath', 'vorkath', 'kraken', 'Not A Key!']);
    expect(playstyle().favourites).toEqual(['vorkath', 'kraken']);
    expect(playstyle().favouritesSeeded).toBe(true); // a per-account write seeds the account

    const reloaded = newStore();
    await reloaded.load();
    expect(reloaded.get('hash-9').manual.playstyle.favourites).toEqual(['vorkath', 'kraken']);
    expect(reloaded.get('hash-9').manual.playstyle.favouritesSeeded).toBe(true); // the mark survives a reload

    // Unstarring everything leaves an empty list that STICKS: the account stays seeded, so the read
    // (shared/playstyle/favourites.js) will not fall back to the legacy global list and resurrect it.
    await store.setPlaystyleFavourites('hash-9', 'nonsense'); // a non-array clears the list
    expect(playstyle().favourites).toEqual([]);
    expect(playstyle().favouritesSeeded).toBe(true);
  });

  it('clears by scope', async () => {
    await store.setPlaystylePreferences('hash-9', { style: 'magic' });
    clock = T0 + 10;
    await store.appendPlaystyleDecision('hash-9', { target: 'zulrah', action: 'accept' });
    await store.clearPlaystyle('hash-9', 'preferences');
    expect(playstyle().preferences).toEqual({});
    expect(playstyle().decisions).toHaveLength(1); // decisions untouched
    await store.clearPlaystyle('hash-9', 'all');
    expect(playstyle()).toEqual({ preferences: {}, decisions: [], favourites: [], doing: [] });
  });

  it('a no-op setter does not bump the revision', async () => {
    const before = store.get('hash-9').revision;
    await store.setPlaystyleDoing('hash-9', 'zulrah', false); // removing one not present
    expect(store.get('hash-9').revision).toBe(before);
  });

  it('a setter for an unknown account returns null', async () => {
    expect(await store.setPlaystylePreferences('nope', { style: 'magic' })).toBeNull();
    expect(await store.removePlaystyleDecision('nope', 'zulrah', ['accept'])).toBeNull();
  });
});

describe('absorb folds playstyle on an rsn → hash merge', () => {
  let dir;
  let clock;
  const newStore = () => createAccountStore(dir, { now: () => clock });

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'gearscape-playstyle-merge-'));
    clock = T0;
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('unions decisions, favourites and doing; prefers the hash account preferences', async () => {
    const store = newStore();
    await store.load();
    // An rsn-only account first learns the player's taste.
    await store.apply({ rsn: 'Iron Main' }); // id rsn:iron main
    await store.setPlaystylePreferences('rsn:iron main', { style: 'magic', social: 'solo' });
    clock = T0 + 10;
    await store.appendPlaystyleDecision('rsn:iron main', { target: 'zulrah', action: 'accept' });
    // Then the exporter reports the same player under a stable hash, which folds the rsn account in.
    clock = T0 + 20;
    await store.apply({ accountHash: 'hash-merge', rsn: 'Iron Main' });
    await store.setPlaystylePreferences('hash-merge', { style: 'ranged' }); // hash account's own pref
    clock = T0 + 30;
    await store.appendPlaystyleDecision('hash-merge', { target: 'vorkath', action: 'postpone' });
    // A second sync under the hash re-runs the merge path; nothing is lost or duplicated.
    clock = T0 + 40;
    const { account } = await store.apply({ accountHash: 'hash-merge', rsn: 'Iron Main' });
    const ps = account.manual.playstyle;
    expect(ps.preferences).toEqual({ style: 'ranged', social: 'solo' });
    expect(new Set(ps.decisions.map((d) => d.target))).toEqual(new Set(['zulrah', 'vorkath']));
    expect(ps.decisions).toHaveLength(2);
  });
});
