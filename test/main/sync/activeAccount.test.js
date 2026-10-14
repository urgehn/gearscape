// Tests for src/main/sync/activeAccount.js: a truth table over the resolution order in spec section 4.
// While nobody is logged in, the default account comes before the account that was active last.
import { describe, it, expect } from 'vitest';
import { resolveActiveAccount } from '../../../src/main/sync/activeAccount.js';

// Invented account ids. A RuneLite account hash is a decimal string; an account added by name has an rsn: id.
const MAIN = '7300000000000000001';
const IRON = '7300000000000000002';
const ALT = 'rsn:test alt';
const STRANGER = '7300000000000000099'; // never stored, so never in knownIds

const KNOWN = new Set([MAIN, IRON, ALT]);

function resolve(overrides) {
  return resolveActiveAccount({
    selectedId: null,
    exporterOnline: [],
    windowOnline: [],
    currentId: null,
    lastActiveId: null,
    defaultId: null,
    knownIds: KNOWN,
    ...overrides,
  });
}

const online = (id, at) => ({ id, at });

describe('resolveActiveAccount', () => {
  it.each([
    // 1. Manual selection
    {
      name: 'manual selection beats every detected account',
      input: {
        selectedId: IRON,
        exporterOnline: [online(MAIN, 200)],
        windowOnline: [ALT],
        currentId: MAIN,
        lastActiveId: MAIN,
        defaultId: MAIN,
      },
      expected: { id: IRON, mode: 'manual', reason: 'manual', online: [MAIN, ALT] },
    },
    {
      name: 'manual selection holds when nothing is online',
      input: { selectedId: ALT, lastActiveId: MAIN, defaultId: IRON },
      expected: { id: ALT, mode: 'manual', reason: 'manual', online: [] },
    },
    {
      name: 'a manual selection that is not a known account is ignored',
      input: { selectedId: STRANGER, exporterOnline: [online(MAIN, 200)] },
      expected: { id: MAIN, mode: 'auto', reason: 'exporter', online: [MAIN] },
    },
    {
      name: 'an unknown manual selection with nothing else to go on resolves to none',
      input: { selectedId: STRANGER },
      expected: { id: null, mode: 'auto', reason: 'none', online: [] },
    },

    // 2. The online list
    {
      name: 'online lists exporter accounts newest first, then window accounts not already listed',
      input: { exporterOnline: [online(MAIN, 100), online(IRON, 300)], windowOnline: [MAIN, ALT] },
      expected: { id: IRON, mode: 'auto', reason: 'exporter', online: [IRON, MAIN, ALT] },
    },
    {
      name: 'accounts that are not known are left out of online',
      input: { exporterOnline: [online(STRANGER, 900), online(MAIN, 100)], windowOnline: [STRANGER, ALT] },
      expected: { id: MAIN, mode: 'auto', reason: 'exporter', online: [MAIN, ALT] },
    },
    {
      name: 'an account reported twice by the exporter is listed once, at its newest time',
      input: { exporterOnline: [online(MAIN, 100), online(IRON, 200), online(MAIN, 300)] },
      expected: { id: MAIN, mode: 'auto', reason: 'exporter', online: [MAIN, IRON] },
    },

    // 3. The current account stays while it is online
    {
      name: 'two accounts online: the current one stays although the other is newer',
      input: { exporterOnline: [online(MAIN, 100), online(IRON, 300)], currentId: MAIN },
      expected: { id: MAIN, mode: 'auto', reason: 'exporter', online: [IRON, MAIN] },
    },
    {
      name: 'the current account stays when only its window is seen and another account has exporter data',
      input: { exporterOnline: [online(IRON, 300)], windowOnline: [MAIN], currentId: MAIN },
      expected: { id: MAIN, mode: 'auto', reason: 'window', online: [IRON, MAIN] },
    },
    {
      name: 'a current account seen by both sources reports the exporter',
      input: { exporterOnline: [online(MAIN, 100)], windowOnline: [MAIN], currentId: MAIN },
      expected: { id: MAIN, mode: 'auto', reason: 'exporter', online: [MAIN] },
    },

    // 4. Otherwise the most recently detected account
    {
      name: 'the current account went offline: the newest exporter account takes over',
      input: { exporterOnline: [online(IRON, 100), online(ALT, 300)], currentId: MAIN },
      expected: { id: ALT, mode: 'auto', reason: 'exporter', online: [ALT, IRON] },
    },
    {
      name: 'an exporter account beats a window account',
      input: { exporterOnline: [online(IRON, 100)], windowOnline: [MAIN] },
      expected: { id: IRON, mode: 'auto', reason: 'exporter', online: [IRON, MAIN] },
    },
    {
      name: 'without exporter data the first window account is taken',
      input: { windowOnline: [ALT, MAIN] },
      expected: { id: ALT, mode: 'auto', reason: 'window', online: [ALT, MAIN] },
    },
    {
      name: 'an unknown window name is skipped for the next known one',
      input: { windowOnline: [STRANGER, MAIN] },
      expected: { id: MAIN, mode: 'auto', reason: 'window', online: [MAIN] },
    },

    // 5. Nothing online: the default account, then the last active one
    {
      name: 'nothing online: the default account wins over the last active one',
      input: { lastActiveId: IRON, defaultId: MAIN },
      expected: { id: MAIN, mode: 'auto', reason: 'default', online: [] },
    },
    {
      name: 'an offline current account is not kept for its own sake: the default decides',
      input: { currentId: MAIN, lastActiveId: MAIN, defaultId: ALT },
      expected: { id: ALT, mode: 'auto', reason: 'default', online: [] },
    },
    {
      name: 'a detected account still beats the default',
      input: { windowOnline: [IRON], lastActiveId: MAIN, defaultId: ALT },
      expected: { id: IRON, mode: 'auto', reason: 'window', online: [IRON] },
    },
    {
      name: 'no default account: the last active one',
      input: { lastActiveId: IRON },
      expected: { id: IRON, mode: 'auto', reason: 'last', online: [] },
    },
    {
      name: 'a default that is no longer known falls through to the last active account',
      input: { lastActiveId: IRON, defaultId: STRANGER },
      expected: { id: IRON, mode: 'auto', reason: 'last', online: [] },
    },
    {
      name: 'no last active account: the default',
      input: { defaultId: ALT },
      expected: { id: ALT, mode: 'auto', reason: 'default', online: [] },
    },
    {
      name: 'a default and a last active account that are both unknown resolve to none',
      input: { lastActiveId: STRANGER, defaultId: STRANGER },
      expected: { id: null, mode: 'auto', reason: 'none', online: [] },
    },
    {
      name: 'first run with nothing set resolves to none',
      input: {},
      expected: { id: null, mode: 'auto', reason: 'none', online: [] },
    },
  ])('$name', ({ input, expected }) => {
    expect(resolve(input)).toEqual(expected);
  });

  it('follows two logged-in clients across polls when its answer is fed back as currentId', () => {
    // Poll 1: both clients are logged in and the app was showing MAIN.
    let state = resolve({ exporterOnline: [online(MAIN, 1000), online(IRON, 1001)], currentId: MAIN });
    expect(state).toMatchObject({ id: MAIN, reason: 'exporter', online: [IRON, MAIN] });

    // Poll 2: IRON keeps writing newer snapshots. The shown account does not flip.
    state = resolve({ exporterOnline: [online(MAIN, 1000), online(IRON, 4000)], currentId: state.id });
    expect(state).toMatchObject({ id: MAIN, online: [IRON, MAIN] });

    // Poll 3: MAIN logs out. The app moves to the client that is still logged in.
    state = resolve({ exporterOnline: [online(IRON, 7000)], currentId: state.id, lastActiveId: MAIN });
    expect(state).toMatchObject({ id: IRON, reason: 'exporter', online: [IRON] });

    // Poll 4: MAIN logs back in with the newest snapshot. IRON is current now, so it stays.
    state = resolve({ exporterOnline: [online(IRON, 7000), online(MAIN, 9000)], currentId: state.id });
    expect(state).toMatchObject({ id: IRON, online: [MAIN, IRON] });

    // Poll 5: both log out. Without a default the account the caller stored as last active is shown.
    state = resolve({ currentId: state.id, lastActiveId: IRON });
    expect(state).toEqual({ id: IRON, mode: 'auto', reason: 'last', online: [] });

    // Poll 6: the user sets a default account in Settings. It is shown while nobody is logged in.
    state = resolve({ currentId: state.id, lastActiveId: IRON, defaultId: MAIN });
    expect(state).toEqual({ id: MAIN, mode: 'auto', reason: 'default', online: [] });
  });

  it('does not reorder or change the lists it is given', () => {
    const exporterOnline = Object.freeze([online(MAIN, 100), online(IRON, 300)]);
    const windowOnline = Object.freeze([ALT, MAIN]);

    const result = resolve({ exporterOnline, windowOnline });

    expect(result.online).toEqual([IRON, MAIN, ALT]);
    expect(exporterOnline.map((entry) => entry.id)).toEqual([MAIN, IRON]);
    expect(windowOnline).toEqual([ALT, MAIN]);
  });

  it('treats missing lists as empty', () => {
    const result = resolveActiveAccount({ lastActiveId: MAIN, knownIds: KNOWN });
    expect(result).toEqual({ id: MAIN, mode: 'auto', reason: 'last', online: [] });

    const nothingKnown = resolveActiveAccount({ selectedId: MAIN, windowOnline: [MAIN], defaultId: MAIN });
    expect(nothingKnown).toEqual({ id: null, mode: 'auto', reason: 'none', online: [] });
  });
});

// An account removed from GearScape is known to the store for as long as its snapshot is there,
// and RuneLite and the exporter go on naming it. It is passed over at every step, as if unknown.
describe('resolveActiveAccount with hidden accounts', () => {
  const hidden = (ids, overrides) => resolve({ hiddenIds: new Set(ids), ...overrides });

  it('passes over a hidden account at every step and takes the next rule', () => {
    // Chosen by hand: the app follows RuneLite instead.
    expect(hidden([IRON], { selectedId: IRON, exporterOnline: [online(MAIN, 200)] })).toEqual({ id: MAIN, mode: 'auto', reason: 'exporter', online: [MAIN] });
    // Logged in, by the exporter and by a window title: the next account that is.
    expect(hidden([MAIN], { exporterOnline: [online(MAIN, 300), online(IRON, 200)] })).toEqual({ id: IRON, mode: 'auto', reason: 'exporter', online: [IRON] });
    expect(hidden([MAIN], { windowOnline: [MAIN, ALT] })).toEqual({ id: ALT, mode: 'auto', reason: 'window', online: [ALT] });
    // The account shown until now: it is not kept on screen.
    expect(hidden([MAIN], { currentId: MAIN, exporterOnline: [online(MAIN, 300), online(IRON, 200)] })).toMatchObject({ id: IRON, reason: 'exporter' });
    // The default and the last active account.
    expect(hidden([IRON], { defaultId: IRON, lastActiveId: ALT })).toEqual({ id: ALT, mode: 'auto', reason: 'last', online: [] });
    expect(hidden([IRON, ALT], { defaultId: IRON, lastActiveId: ALT })).toEqual({ id: null, mode: 'auto', reason: 'none', online: [] });
  });

  it('removes the account logged in right now: nobody else online, so the default is shown', () => {
    const before = resolve({ currentId: MAIN, exporterOnline: [online(MAIN, 300)], windowOnline: [MAIN], defaultId: IRON, lastActiveId: MAIN });
    expect(before).toMatchObject({ id: MAIN, reason: 'exporter' });

    const after = hidden([MAIN], { currentId: MAIN, exporterOnline: [online(MAIN, 300)], windowOnline: [MAIN], defaultId: IRON, lastActiveId: MAIN });
    expect(after).toEqual({ id: IRON, mode: 'auto', reason: 'default', online: [] });
  });

  it('never lists a hidden account among those online', () => {
    const result = hidden([ALT], { selectedId: MAIN, exporterOnline: [online(IRON, 200)], windowOnline: [ALT] });

    expect(result).toEqual({ id: MAIN, mode: 'manual', reason: 'manual', online: [IRON] });
  });

  it('treats a missing or empty set of hidden accounts as none', () => {
    const input = { selectedId: IRON, defaultId: MAIN };
    expect(hidden([], input)).toEqual(resolve(input));
    expect(resolve({ ...input, hiddenIds: undefined })).toEqual(resolve(input));
    expect(resolve(input)).toMatchObject({ id: IRON, reason: 'manual' });
  });
});
