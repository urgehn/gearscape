// Data preservation across the Squirrel -> NSIS migration (R1 Part 5). The installer changes; the
// userData folder does not. This pins the on-disk contract: a userData folder written by a
// previous build, holding settings and an account with Advisor and Focus data, loads intact
// through the real settings and account stores.
//
// The fixture is synthetic: built by hand below with made-up ids and values, in a temp folder.
// No real profile, RuneLite folder or saved data is read.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSettings } from '../../src/main/settings.js';
import { createAccountStore } from '../../src/main/sync/accountStore.js';

const ACCOUNT_ID = '1234567890123';
const SETTINGS = {
  theme: 'ember',
  selectedAccountId: ACCOUNT_ID,
  defaultAccountId: ACCOUNT_ID,
  updateChannel: 'stable',
  assumePotions: false,
  bossSort: 'tier',
  favoriteBosses: ['vorkath', 'zulrah'],
  hiddenAccountIds: ['9999'],
  hiddenAccountNames: { 9999: 'Hidden Alt' },
  liveGear: false,
};
const PLAYSTYLE = {
  preferences: { style: 'ranged', social: 'solo', length: 'short', avoidWilderness: true, rewards: ['gp', 'pet'] },
  decisions: [
    { ts: 1_700_000_000_000, target: 'vorkath', action: 'accept' },
    { ts: 1_700_000_100_000, target: 'zulrah', action: 'reject', reason: 'grind' },
    { ts: 1_700_000_200_000, target: 'cerberus', action: 'postpone' },
  ],
  favourites: ['vorkath', 'zulrah'],
  doing: ['vorkath'],
  favouritesSeeded: true,
};
const FOCUS = { v: 1, setAt: 1_700_000_300_000, target: { kind: 'boss', key: 'vorkath' } };

let userData;

beforeAll(() => {
  userData = mkdtempSync(path.join(os.tmpdir(), 'gs-preserve-'));
  mkdirSync(path.join(userData, 'accounts'));
  writeFileSync(path.join(userData, 'settings.json'), JSON.stringify(SETTINGS));
  const account = {
    id: ACCOUNT_ID,
    rsn: 'Test Player',
    mode: 'main',
    modeSource: 'hiscores',
    sections: {},
    manual: {
      owned: [4151, 11802],
      unlocks: {},
      quests: { 'Dragon Slayer II': 'FINISHED' },
      unusable: [],
      variantChoice: { 'boss:vorkath': 'budget' },
      slayerVariant: {},
      focus: FOCUS,
      playstyle: PLAYSTYLE,
    },
    revision: 7,
    updatedAt: 1_700_000_400_000,
  };
  writeFileSync(path.join(userData, 'accounts', `${ACCOUNT_ID}.json`), JSON.stringify(account));
});

afterAll(() => rmSync(userData, { recursive: true, force: true }));

describe('a userData folder from a previous build', () => {
  it('loads the settings unchanged', async () => {
    const settings = createSettings(path.join(userData, 'settings.json'));
    const loaded = await settings.load();
    for (const [key, value] of Object.entries(SETTINGS)) expect(loaded[key]).toEqual(value);
  });

  it('loads the account with its Advisor decisions, favourites and Focus target unchanged', async () => {
    const store = createAccountStore(path.join(userData, 'accounts'));
    await store.load();
    const account = store.get(ACCOUNT_ID);
    expect(account).not.toBeNull();
    expect(account.rsn).toBe('Test Player');
    expect(account.revision).toBe(7);
    expect(account.manual.playstyle).toEqual(PLAYSTYLE);
    expect(account.manual.playstyle.decisions).toHaveLength(3);
    expect(account.manual.playstyle.favourites).toEqual(['vorkath', 'zulrah']);
    expect(account.manual.focus).toEqual(FOCUS);
    expect(account.manual.owned).toEqual([4151, 11802]);
    expect(account.manual.quests).toEqual({ 'Dragon Slayer II': 'FINISHED' });
    expect(account.manual.variantChoice).toEqual({ 'boss:vorkath': 'budget' });
  });

  it('the selected account in the settings is one the store holds', async () => {
    const settings = createSettings(path.join(userData, 'settings.json'));
    const store = createAccountStore(path.join(userData, 'accounts'));
    const { selectedAccountId } = await settings.load();
    await store.load();
    expect(store.get(selectedAccountId)?.id).toBe(ACCOUNT_ID);
  });
});
