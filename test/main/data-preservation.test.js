// Data preservation across the Squirrel -> NSIS migration (R1 Part 5). The installer changes; the
// userData folder does not. This pins the on-disk contract: a userData folder written by a
// previous build, holding settings and an account with Advisor and Focus data, loads intact
// through the real settings and account stores. The same goes for the files that came later: what was paid for gear and
// the days it was used, which a folder of before does not have.
//
// The fixture is synthetic: built by hand below with made-up ids and values, in a temp folder.
// No real profile, RuneLite folder or saved data is read.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPortfolioFiles } from '../../src/main/portfolio/files.js';
import { createSettings } from '../../src/main/settings.js';
import { createAccountStore } from '../../src/main/sync/accountStore.js';
import { readPortfolioSettings } from '../../src/shared/portfolio/settings.js';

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

  // The limits of the Bank page are one bundle in the settings. A file of before has none.
  it('gives the limits of the Bank page as they are by default, and keeps every other setting when one is changed', async () => {
    const copy = path.join(userData, 'settings-copy.json');
    writeFileSync(copy, JSON.stringify(SETTINGS));
    const settings = createSettings(copy);
    const loaded = await settings.load();
    const limits = {
      watch: true, minValue: 1_000_000, idleDays: 30, moveShare: 0.15, moveGp: 1_000_000, alerts: false, alertRise: true, alertDrop: true, alertUnused: true,
    };
    expect(readPortfolioSettings(loaded)).toEqual(limits);
    await settings.set({ portfolio: { ...limits, watch: false } });
    expect(JSON.parse(readFileSync(copy, 'utf8'))).toMatchObject({ ...SETTINGS, portfolio: { ...limits, watch: false } });
    rmSync(copy);
  });

  it('knows no purchase and no day of use of its account, and is given no file for them by being looked at', async () => {
    const files = createPortfolioFiles({ dir: userData });
    const account = { id: ACCOUNT_ID, rsn: 'Test Player' };
    expect(await files.book.get(account)).toEqual({ entries: [], offers: [], marks: {} });
    expect(await files.use.get(account)).toEqual({ days: [], fights: [], bankDays: [], items: {}, told: {}, save: null });
    expect(readdirSync(userData).sort()).toEqual(['accounts', 'settings.json']);
  });
});

// Written out by hand, so that a later version that reads or writes them another way is told here.
const BOOK = {
  version: 1,
  accountId: ACCOUNT_ID,
  entries: [
    { id: 'e1', side: 'buy', itemId: 4151, quantity: 2, price: 1_650_000, day: '2026-11-02', tax: 0, recordedAt: 1_700_000_500_000, ofOwned: 1, ownedThen: 3, counted: 'auto' },
    { id: 'e2', side: 'buy', itemId: 6585, quantity: 1, price: 2_400_000, day: null, tax: 0, recordedAt: 1_700_000_600_000, ofOwned: 0, ownedThen: 1, counted: 'yes' },
    { id: 'e3', side: 'sell', itemId: 11804, quantity: 1, price: 18_400_000, day: '2026-11-20', tax: 368_000, recordedAt: 1_700_000_700_000, ofOwned: 0, ownedThen: 0, counted: 'auto' },
  ],
  offers: [{
    id: 'o1', slot: 2, side: 'buy', itemId: 4712, listed: 1_300_000, total: 1, done: 1, spent: 1_284_500, tax: 0, state: 'finished',
    at: 1_794_826_800_000, lastAt: 1_794_826_800_000, begun: true, inSlot: false, closedAt: 1_794_826_860_000, counted: 'no',
  }],
  marks: { 4714: { keep: true, cost: null }, 11905: { keep: false, cost: 'drop' } },
};
const USE = {
  version: 1,
  accountId: ACCOUNT_ID,
  days: ['2026-11-16', '2026-11-17', '2026-11-19'],
  fights: ['2026-11-17'],
  bankDays: ['2026-11-16'],
  items: {
    4151: { first: '2026-11-16', gone: null, banked: null, worn: ['2026-11-16', '2026-11-17'], fight: ['2026-11-17'], carried: [] },
    11804: { first: '2026-11-16', gone: null, banked: '2026-11-16', worn: [], fight: [], carried: [] },
    12926: { first: '2026-11-16', gone: '2026-11-19', banked: null, worn: [], fight: [], carried: ['2026-11-17'] },
  },
  told: { 'fall:abyssal whip': '2026-11-19' },
  save: { xp: 27_714_661, day: '2026-11-19', skills: { attack: 13_034_431, hitpoints: 14_680_230 }, other: null, otherDay: null },
};

describe('the purchases and the days of use of a previous build', () => {
  const FILES = [['portfolio', 'book', BOOK], ['gear-use', 'use', USE]];
  const account = { id: ACCOUNT_ID, rsn: 'Test Player' };
  let dir;

  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'gs-preserve-gear-'));
    for (const [folder, , content] of FILES) {
      mkdirSync(path.join(dir, folder));
      writeFileSync(path.join(dir, folder, `${ACCOUNT_ID}.json`), JSON.stringify(content));
    }
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it.each(FILES)('load unchanged from %s, whose file is not written by that', async (folder, name, { version, accountId, ...content }) => {
    const file = path.join(dir, folder, `${ACCOUNT_ID}.json`);
    const text = readFileSync(file, 'utf8');
    expect(await createPortfolioFiles({ dir })[name].get(account)).toEqual(content);
    expect(readFileSync(file, 'utf8')).toBe(text);
    expect(readdirSync(path.join(dir, folder))).toEqual([`${ACCOUNT_ID}.json`]);
  });

  it('are all still there after a change of one of them', async () => {
    const files = createPortfolioFiles({ dir });
    await files.book.change(account, (book) => ({ book: { ...book, marks: { ...book.marks, 4151: { keep: true, cost: null } } } }));
    const read = (folder) => JSON.parse(readFileSync(path.join(dir, folder, `${ACCOUNT_ID}.json`), 'utf8'));
    expect(read('portfolio')).toEqual({ ...BOOK, marks: { ...BOOK.marks, 4151: { keep: true, cost: null } } });
    expect(read('gear-use')).toEqual(USE);
  });

  // How many were owned when a purchase was typed, since when gear is in the bank and the skills of the save were not noted at first.
  it('lose nothing where they do not say yet what was noted later', async () => {
    const early = mkdtempSync(path.join(os.tmpdir(), 'gs-preserve-early-'));
    const without = (each, name) => Object.fromEntries(Object.entries(each).filter(([field]) => field !== name));
    const written = {
      portfolio: { ...BOOK, entries: BOOK.entries.map((entry) => without(entry, 'ownedThen')) },
      'gear-use': { ...USE, items: Object.fromEntries(Object.entries(USE.items).map(([id, item]) => [id, without(item, 'banked')])), save: without(USE.save, 'skills') },
    };
    for (const [folder, content] of Object.entries(written)) {
      mkdirSync(path.join(early, folder));
      writeFileSync(path.join(early, folder, `${ACCOUNT_ID}.json`), JSON.stringify(content));
    }
    const files = createPortfolioFiles({ dir: early });
    const { offers, marks } = BOOK;
    expect(await files.book.get(account)).toEqual({ entries: BOOK.entries.map((entry) => ({ ...entry, ownedThen: 0 })), offers, marks });
    const { version, accountId, ...use } = USE;
    expect(await files.use.get(account)).toEqual({
      ...use, items: Object.fromEntries(Object.entries(USE.items).map(([id, item]) => [id, { ...item, banked: null }])), save: { ...USE.save, skills: null },
    });
    // Nor was any of it taken for damage, of which a copy is kept.
    for (const folder of Object.keys(written)) expect(readdirSync(path.join(early, folder))).toEqual([`${ACCOUNT_ID}.json`]);
    rmSync(early, { recursive: true, force: true });
  });
});
