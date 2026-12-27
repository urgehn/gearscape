import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccounts } from '../../src/main/accounts.js';
import { HttpError } from '../../src/main/http.js';
import { createSettings } from '../../src/main/settings.js';
import { createSync } from '../../src/main/sync/index.js';
import { addEntry } from '../../src/shared/portfolio/book.js';
import { observe } from '../../src/shared/portfolio/use.js';
import { startTrade } from '../../src/shared/trading/ledger.js';
import { madeUpWorlds } from './sync/worlds.js';

// Two accounts of one name: the one RuneLite names by its number, and one that is known by its name alone. What GearScape knows
// of an account lies in six places, each with files of its own, and each joins the two by itself. So all six go by one answer to
// whether the two are one player. Here they stand over one folder as the app puts them together, with the real judge, and with
// the sync that moves the page and the settings along. What each place does with the answer by itself is tested beside that
// place, and what the answer hangs on in sync/names.test.js.

// Taking a file away and giving it another name are wrapped, so that a test can end the app between the two files of a join.
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal();
  const wrapped = { rm: vi.fn(real.rm), rename: vi.fn(real.rename) };
  return { ...real, ...wrapped, default: { ...real.default, ...wrapped } };
});

const SECOND = 1000;
const DAY = 24 * 60 * 60 * SECOND;
const T0 = Date.UTC(2026, 11, 27, 12);
const NAME = 'Test Main';
const OLD_NAME = 'Old Name';
const MAIN = { id: '4821973650127784531', rsn: NAME };
const NAMED = { id: 'rsn:test main', rsn: NAME };
// What the numbered one has something of, and what the other has.
const [WHIP, BOW] = [4151, 20997];

// What the hiscores say of the player who typed the name, what RuneLite shows of that very character a little later, and of
// another one who has the name by now.
const M = 1_000_000;
const RANKED = { Attack: 50 * M, Magic: 40 * M };
const SAME = { Attack: 50 * M, Magic: 40 * M + 1000 };
const OTHER = { Attack: 60 * M, Magic: M };

let dir;
let clock;
let saves; // how often RuneLite saved its settings
let lookedAt; // the time of the newest look at the Grand Exchange
let open; // every app that was started
let rankedBefore; // what the hiscores say of the one with the old name
let rankedNow; // and of the one who has the name

const userData = () => path.join(dir, 'userData');
const home = () => path.join(dir, 'home');

const totalOf = (skills) => Object.values(skills).reduce((sum, xp) => sum + xp, 0);

// Every player is on the main table, and on no other: the one who typed the name, and under an old name whoever had that.
async function getJson(url) {
  if (url.includes('/m=hiscore_oldschool/')) {
    const ranked = new URL(url).searchParams.get('player') === OLD_NAME ? rankedBefore : rankedNow;
    const rows = Object.entries({ Overall: totalOf(ranked), ...ranked });
    return { skills: rows.map(([name, xp], id) => ({ id, name, rank: 5, level: 99, xp })), activities: [{ id: 0, name: 'Zulrah', rank: 5, score: 3 }] };
  }
  throw new HttpError('secure.runescape.com answered HTTP 404', { url, status: 404, kind: 'status' });
}

// RuneLite saves its settings, which give each name to its number.
async function saveRunelite(...given) {
  const file = path.join(home(), '.runelite', 'profiles2', '$rsprofile--1.properties');
  const profiles = (given.length === 0 ? [[MAIN.id, NAME]] : given).map(([id, rsn], index) => {
    const profile = `rsprofile.rsprofile.Aph4gRF${index}`;
    return `${profile}.displayName=${rsn}\n${profile}.type=STANDARD\n${profile}.accountHash=${id}\n`;
  });
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, profiles.join(''));
  saves += 1;
  const savedAt = new Date(T0 + saves * SECOND);
  await fs.utimes(file, savedAt, savedAt);
}

// Somebody plays under the name in RuneLite, in a world of the main game: the plugin writes what it sees of that character.
async function play(app, skills, rsn = NAME) {
  clock += 10 * SECOND;
  const file = path.join(home(), '.runelite', 'account-data-exporter', `${rsn}.json`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const rows = Object.entries(skills).map(([name, xp]) => [name, { level: 99, boostedLevel: 99, xp }]);
  await fs.writeFile(file, JSON.stringify({
    schemaVersion: '1.3.0', timestamp: clock, rsn, world: 302, gameState: 'LOGGED_IN', accountType: 0,
    totalXp: totalOf(skills), skills: Object.fromEntries(rows), inventory: [], equipment: [],
  }));
  await fs.utimes(file, new Date(clock), new Date(clock));
  await app.sync.refresh();
}

async function startApp() {
  const now = () => clock;
  const settings = createSettings(path.join(userData(), 'settings.json'));
  await settings.load();
  const accounts = createAccounts({ dir: userData(), app: '2.4.2-beta.16', clock: { now, isWrong: () => false }, worlds: madeUpWorlds(), now });
  await accounts.load();
  const { store, markets, notes, trades, judge, files: { book, use } } = accounts;
  const switches = []; // the accounts the page was told to show
  const sync = createSync({
    settings,
    store,
    markets,
    judge,
    tableOf: () => 'main',
    http: { getJson },
    homedir: home(),
    now,
    detectWindows: async () => ({ running: false, rsns: [] }),
    emit: (event, payload) => {
      if (event === 'account-changed') switches.push(payload.activeId);
    },
  });
  const app = { accounts, settings, store, markets, notes, book, use, trades, judge, sync, switches };
  open.push(app);
  return app;
}

function end({ sync, accounts }) {
  sync.stop();
  accounts.close();
}
const oneOf = ({ judge }) => judge.mayJoin(MAIN.id, NAMED.id);

function look({ notes }, account, offers) {
  lookedAt += 3 * SECOND;
  return notes.seen(account, { timestamp: lookedAt, live: { xp: 1000, skills: { attack: 1000 }, world: 302, outside: true, offers } });
}
const offerFor = (itemId) => ({ slot: 0, side: 'buy', itemId, listed: 700, total: 10, done: 1, spent: 690, state: 'running' });

// The six places. folder: where its files lie. note: something about an item is noted for an account. use: the account is used as
// the app does it, which is when two are joined. items: what the place holds something of, each as often as it is there.
const PLACES = {
  account: {
    folder: 'accounts',
    note: ({ store }, { id }, itemId) => store.setManual(id, { owned: [...store.get(id).manual.owned, itemId] }),
    use: async ({ sync }) => {
      await saveRunelite();
      await sync.refresh();
    },
    items: ({ store }, { id }) => store.get(id)?.manual.owned ?? [],
  },
  trades: {
    folder: 'trades',
    note: ({ trades }, account, itemId) =>
      trades.change(account, (ledger, { now, newId }) => startTrade(ledger, { itemId, name: 'An item' }, { now, id: newId() })),
    use: ({ trades }, account) => trades.get(account),
    items: async ({ trades }, account) => (await trades.get(account)).trades.map(({ itemId }) => itemId),
  },
  purchases: {
    folder: 'portfolio',
    note: ({ book }, account, itemId) =>
      book.change(account, (held, { now, newId }) => addEntry(held, { side: 'buy', itemId, quantity: 1, price: 2_000_000, day: '2026-12-01' }, { now, id: newId() })),
    use: ({ book }, account) => book.get(account),
    items: async ({ book }, account) => (await book.get(account)).entries.map(({ itemId }) => itemId),
  },
  'gear use': {
    folder: 'gear-use',
    note: ({ use }, account, itemId) =>
      use.change(account, (held) => ({
        use: observe(held, { day: '2026-12-26', worn: [itemId], carried: [], fighting: true, held: [itemId], bankDay: null }, { isGear: () => true }),
      })),
    use: ({ use }, account) => use.get(account),
    items: async ({ use }, account) => Object.keys((await use.get(account)).items).map(Number),
  },
  notes: {
    folder: 'ge-notes',
    note: (app, account, itemId) => look(app, account, [offerFor(itemId)]),
    use: (app, account) => look(app, account, []),
    items: async ({ notes }, { id }) => {
      const { accounts } = await notes.read({ from: T0 - 10 * DAY, to: T0 + DAY });
      const sights = accounts.filter((one) => one.id === id).flatMap((one) => one.sights);
      return [...new Set(sights.flatMap(({ offers }) => offers.map(({ itemId }) => itemId)))];
    },
  },
  market: {
    folder: 'market',
    note: ({ markets }, account, itemId) => {
      const about = { side: 'buy', itemId, price: 2_000_000, total: 1, at: T0 };
      return markets.change(account, (file) => ({ ...file, records: { ...file.records, [`r${itemId}`]: { leftOut: T0, about } } }));
    },
    use: ({ markets }, account) => markets.know(account),
    items: ({ markets }, { id }) => Object.values(markets.held(id).records).map(({ about }) => about.itemId),
  },
};
const ALL = Object.keys(PLACES);
const FOLDERS = Object.values(PLACES).map(({ folder }) => folder).sort();
const IN_ALL = (value) => Object.fromEntries(ALL.map((place) => [place, value]));

async function noteInAll(app, account, itemId) {
  for (const place of ALL) await PLACES[place].note(app, account, itemId);
}
async function useAll(app, account) {
  for (const place of ALL) await PLACES[place].use(app, account);
}
async function itemsOf(app, account) {
  const held = {};
  for (const place of ALL) held[place] = [...(await PLACES[place].items(app, account))].sort((a, b) => a - b);
  return held;
}

// Every file of the six places with its text, and those of the account by name alone: { '<folder>/<file>': text }.
async function bytes() {
  const found = {};
  for (const folder of FOLDERS) {
    const names = await fs.readdir(path.join(userData(), folder)).catch(() => []);
    for (const name of names.sort()) found[`${folder}/${name}`] = await fs.readFile(path.join(userData(), folder, name), 'utf8');
  }
  return found;
}
const underName = async () => Object.fromEntries(Object.entries(await bytes()).filter(([file]) => file.includes('/rsn_')));
// The same without the market files, in which the judge notes who had the name.
const untouched = async () => Object.fromEntries(Object.entries(await underName()).filter(([file]) => !file.startsWith('market/')));
const foldersOf = (files) => [...new Set(Object.keys(files).map((file) => file.split('/')[0]))].sort();

// The player typed the name, chose that account, and something is noted of it in all six places.
async function playByName(app) {
  await app.sync.addByRsn(NAME);
  await app.sync.select(NAMED.id);
  await app.sync.refresh();
  await noteInAll(app, NAMED, BOW);
  expect(foldersOf(await underName())).toEqual(FOLDERS);
}
const chosen = (id) => ({ selectedAccountId: id, defaultAccountId: id, lastActiveAccountId: id });

// The process ends between the two files of the join in that folder: what was written is there, and what would take a file away
// never comes back, so nothing after it is done either. Of the notes the first file gets its other name and the next one not.
// → reached: when the joining got that far; mend(): what the next process does goes through
async function breakInTheMiddle(folder) {
  const { rm, rename } = await vi.importActual('node:fs/promises');
  const isNamed = (file) => path.basename(path.dirname(String(file))) === folder && path.basename(String(file)).startsWith('rsn_');
  const end = Promise.withResolvers();
  const endAt = () => {
    end.resolve();
    return new Promise(() => {});
  };
  let moved = 0;
  vi.mocked(fs.rm).mockImplementation((file, ...rest) => (isNamed(file) ? endAt(file) : rm(file, ...rest)));
  vi.mocked(fs.rename).mockImplementation((from, to) => (isNamed(from) && (moved += 1) > 1 ? endAt(from) : rename(from, to)));
  return {
    reached: end.promise,
    mend() {
      vi.mocked(fs.rm).mockImplementation(rm);
      vi.mocked(fs.rename).mockImplementation(rename);
    },
  };
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-one-name-'));
  clock = T0 + 60 * SECOND;
  saves = 0;
  lookedAt = T0;
  open = [];
  rankedBefore = RANKED;
  rankedNow = RANKED;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  for (const app of open) end(app);
  // Nothing about a player goes to a log, whatever went wrong.
  for (const call of vi.mocked(console.error).mock.calls) expect(call.map(String).join(' ')).not.toMatch(/test.main|4821973650127784531/i);
  vi.mocked(console.error).mockRestore();
  await fs.rm(dir, { recursive: true, force: true });
});

describe('two accounts of one name', () => {
  it('two characters of one name stay two in all six places', async () => {
    const app = await startApp();
    await playByName(app);
    const before = await untouched();
    app.switches.length = 0;

    await saveRunelite();
    await play(app, OTHER);
    expect(oneOf(app)).toBe(false);
    await noteInAll(app, MAIN, WHIP);
    await useAll(app, MAIN);

    const areTwo = async (one) => {
      expect(await itemsOf(one, MAIN)).toEqual(IN_ALL([WHIP]));
      expect(await itemsOf(one, NAMED)).toEqual(IN_ALL([BOW]));
      expect(await untouched()).toEqual(before);
      // What the player chose is still the account that was chosen.
      expect(one.settings.get()).toMatchObject(chosen(NAMED.id));
      expect(one.sync.state()).toMatchObject({ activeId: NAMED.id, mode: 'manual' });
    };
    await areTwo(app);
    expect(app.switches).toEqual([]);

    // Used once more, not one file of either is written.
    const all = await bytes();
    await useAll(app, MAIN);
    expect(await bytes()).toEqual(all);

    end(app);
    const again = await startApp();
    await useAll(again, MAIN);
    await areTwo(again);
  });

  // The settings say who has the name now, and nothing of who had it before.
  it('they stay two as long as nothing is known of the one RuneLite names, though the name is the same', async () => {
    const app = await startApp();
    await playByName(app);
    const before = await untouched();
    await saveRunelite();
    await app.sync.refresh();
    await noteInAll(app, MAIN, WHIP);
    await useAll(app, MAIN);
    expect(oneOf(app)).toBe(false);
    expect([await itemsOf(app, MAIN), await itemsOf(app, NAMED)]).toEqual([IN_ALL([WHIP]), IN_ALL([BOW])]);
    expect(await untouched()).toEqual(before);
  });

  // The files of its records stay on the computer then, and there is no account by that name any more that would hold them back.
  it('they stay two where the one by name alone was removed from GearScape, and it finds its own once it is shown again', async () => {
    const app = await startApp();
    await playByName(app);
    await app.sync.remove(NAMED.id);
    const left = await underName();
    expect(foldersOf(left)).toEqual(FOLDERS.filter((folder) => folder !== 'accounts'));

    // RuneLite names an account of that name. Nobody can tell that it is another one than the player removed, so it stays out.
    await saveRunelite();
    await play(app, OTHER);
    expect(app.store.list()).toEqual([]);

    await app.sync.show(NAMED.id);
    await play(app, OTHER);
    await noteInAll(app, MAIN, WHIP);
    await useAll(app, MAIN);
    expect(await itemsOf(app, MAIN)).toEqual(IN_ALL([WHIP]));
    expect(Object.keys(await underName())).toEqual(expect.arrayContaining(Object.keys(left)));

    expect(app.store.get(NAMED.id)).toMatchObject(NAMED);
    expect(await itemsOf(app, NAMED)).toEqual({ ...IN_ALL([BOW]), account: [] });
  });

  it('a name typed before RuneLite was there joins its number with the first snapshot of that character, and the page moves with it', async () => {
    const app = await startApp();
    await playByName(app);
    expect(app.settings.get()).toMatchObject(chosen(NAMED.id));
    app.switches.length = 0;

    await saveRunelite();
    await play(app, SAME);
    expect(app.store.list().map(({ id }) => id)).toEqual([MAIN.id]);
    expect(app.sync.state()).toMatchObject({ activeId: MAIN.id, mode: 'manual' });
    expect(app.settings.get()).toMatchObject(chosen(MAIN.id));
    expect(app.switches).toEqual([MAIN.id]);

    await useAll(app, MAIN);
    expect(await underName()).toEqual({});
    expect(await itemsOf(app, MAIN)).toEqual(IN_ALL([BOW]));
    await noteInAll(app, MAIN, WHIP);
    expect(await itemsOf(app, MAIN)).toEqual(IN_ALL([WHIP, BOW]));
    expect(await itemsOf(app, NAMED)).toEqual(IN_ALL([]));
  });

  // One skill proves nothing. The settings of RuneLite are the same as before when the hiscores say more, and nothing new comes
  // of the number.
  it('are joined with the answer of the hiscores that proves it, though nothing of the number is read anew', async () => {
    const app = await startApp();
    rankedBefore = SAME;
    await saveRunelite([MAIN.id, OLD_NAME]);
    await play(app, SAME, OLD_NAME);
    rankedNow = { Attack: SAME.Attack };
    await playByName(app);
    await saveRunelite();
    await app.sync.refresh();
    expect(app.store.list().map(({ id }) => id).sort()).toEqual([MAIN.id, NAMED.id]);

    rankedNow = SAME;
    clock += 16 * 60 * SECOND;
    await app.sync.refresh();
    await app.sync.refresh();
    expect(app.store.list().map(({ id }) => id)).toEqual([MAIN.id]);
    expect(app.settings.get().selectedAccountId).toBe(MAIN.id);
  });

  // What proved it is gone with the account by name, and a place may be used for the first time weeks later.
  it('joined in one, joined in all, also where RuneLite and its settings are gone since', async () => {
    const app = await startApp();
    await playByName(app);
    await saveRunelite();
    await app.sync.refresh();
    await noteInAll(app, MAIN, WHIP);
    for (const place of ALL) await PLACES[place].use(app, MAIN);
    expect(foldersOf(await underName())).toEqual(FOLDERS);

    await play(app, SAME);
    expect(app.store.list().map(({ id }) => id)).toEqual([MAIN.id]);
    expect(foldersOf(await underName())).toEqual(expect.arrayContaining(['gear-use', 'portfolio', 'trades']));
    end(app);
    await fs.rm(home(), { recursive: true });

    const again = await startApp();
    await again.sync.refresh();
    for (const place of ALL.filter((name) => name !== 'account')) await PLACES[place].use(again, MAIN);
    expect(await underName()).toEqual({});
    expect(await itemsOf(again, MAIN)).toEqual(IN_ALL([WHIP, BOW]));
    expect(again.settings.get()).toMatchObject(chosen(MAIN.id));
    expect(again.sync.state().activeId).toBe(MAIN.id);
  });

  it.each(ALL)('a crash between the two files of the join of the %s leaves both, and the next start joins them', async (place) => {
    const app = await startApp();
    lookedAt = Date.UTC(2026, 10, 30, 12);
    await look(app, NAMED, [offerFor(BOW)]);
    lookedAt = T0;
    await playByName(app);
    await saveRunelite();
    await app.sync.refresh();
    await noteInAll(app, MAIN, WHIP);

    const { folder } = PLACES[place];
    const crash = await breakInTheMiddle(folder);
    const played = play(app, SAME);
    // The two that the sync itself joins end it there. The others are used once it is through.
    if (!['account', 'market'].includes(place)) {
      await played;
      void PLACES[place].use(app, MAIN);
    }
    await crash.reached;

    // Everything of the other is with the number by now, and it is still under the name as well.
    const torn = await bytes();
    expect(foldersOf(await underName())).toContain(folder);
    if (place === 'notes') {
      const noteFiles = Object.keys(torn).filter((file) => file.startsWith('ge-notes/'));
      expect(noteFiles).toEqual([`${MAIN.id}.2026-11.1`, `${MAIN.id}.2026-12`, 'rsn_test_main.2026-12'].map((name) => `ge-notes/${name}.jsonl`));
    } else {
      expect(torn[`${folder}/${MAIN.id}.json`]).toMatch(new RegExp(`${BOW}`));
      expect(torn[`${folder}/${MAIN.id}.json`]).toMatch(new RegExp(`${WHIP}`));
    }

    // The next one finds the files as they are.
    crash.mend();
    const again = await startApp();
    await play(again, SAME);
    await useAll(again, MAIN);
    expect(await underName()).toEqual({});
    // Each thing once, though a part of the join was done twice.
    expect(await itemsOf(again, MAIN)).toEqual(IN_ALL([WHIP, BOW]));
    expect(again.settings.get()).toMatchObject(chosen(MAIN.id));
    expect(again.sync.state()).toMatchObject({ activeId: MAIN.id, mode: 'manual' });
  });
});

// The player removed an account from GearScape, or hid it. RuneLite goes on naming it, also under a name that another account
// of GearScape has.
describe('a hidden account that has the name of another one by now', () => {
  const givenTo = (rsn) => saveRunelite([MAIN.id, rsn]);
  const hidden = ({ settings }) => settings.get().hiddenAccountIds;

  // The number was seen as the character it is, under its name of that time, and then taken out of sight.
  async function hideNumber(app, skills, how) {
    rankedBefore = skills;
    await givenTo(OLD_NAME);
    await play(app, skills, OLD_NAME);
    expect(app.store.get(MAIN.id)?.sections.skills.source).toBe('exporter');
    await app.sync[how](MAIN.id);
    expect(hidden(app)).toEqual([MAIN.id]);
  }

  it.each(['hide', 'remove'])('takes nothing of it, where the two are two characters: %s', async (how) => {
    const app = await startApp();
    await hideNumber(app, OTHER, how);
    await playByName(app);
    const before = await untouched();
    app.switches.length = 0;

    // It is renamed in the game, and plays on under the name.
    await givenTo(NAME);
    await app.sync.refresh();
    await play(app, OTHER);
    await play(app, OTHER);

    const isWhole = async (one) => {
      expect(await untouched()).toEqual(before);
      expect(await itemsOf(one, NAMED)).toEqual(IN_ALL([BOW]));
      expect(one.settings.get()).toMatchObject({ ...chosen(NAMED.id), hiddenAccountIds: [MAIN.id] });
      expect(one.sync.state()).toMatchObject({ activeId: NAMED.id, mode: 'manual', online: [] });
    };
    await isWhole(app);
    expect(app.switches).toEqual([]);
    end(app);
    const again = await startApp();
    await play(again, OTHER);
    await isWhole(again);
  });

  it.each(['hide', 'remove'])('takes nothing of it while nobody can tell whether the two are one: %s', async (how) => {
    const app = await startApp();
    // Nothing was ever seen of the number.
    await givenTo(OLD_NAME);
    await app.sync.refresh();
    await app.sync[how](MAIN.id);
    await playByName(app);
    const before = await untouched();
    await givenTo(NAME);
    await play(app, SAME);
    expect(await untouched()).toEqual(before);
    expect(app.settings.get()).toMatchObject({ ...chosen(NAMED.id), hiddenAccountIds: [MAIN.id] });
  });

  // The player typed the new name of an account they had hidden. It is the hidden account, and stays out of sight as one. But
  // what they noted meanwhile is theirs.
  it.each(['hide', 'remove'])('is the other one where that is proved: it takes in all that was noted, and nothing is lost: %s', async (how) => {
    const app = await startApp();
    await hideNumber(app, SAME, how);
    await playByName(app);
    await givenTo(NAME);
    await app.sync.refresh();

    expect(app.store.get(NAMED.id)).toBeNull();
    expect(hidden(app)).toEqual([MAIN.id]);
    expect(app.settings.get()).toMatchObject({ selectedAccountId: null, defaultAccountId: null });
    expect(app.sync.state().activeId).toBeNull();
    expect(app.switches.at(-1)).toBeNull();

    await app.sync.show(MAIN.id);
    await useAll(app, MAIN);
    expect(await itemsOf(app, MAIN)).toEqual(IN_ALL([BOW]));
    expect(await underName()).toEqual({});
  });

  // Names are given up and taken again. What the player hid is that character, and not whoever has its name of that time.
  it('does not keep out another number that has its old name', async () => {
    const other = { id: '7300125546018823941', rsn: OLD_NAME };
    const app = await startApp();
    await hideNumber(app, OTHER, 'remove');
    await saveRunelite([MAIN.id, NAME], [other.id, OLD_NAME]);
    await app.sync.refresh();
    expect(app.store.list()).toMatchObject([other]);
    expect(hidden(app)).toEqual([MAIN.id]);
  });

  // It was removed with the version before, which kept no more of it than its number and its name.
  it('is not made anew under that name where the settings of RuneLite are gone', async () => {
    const app = await startApp();
    await app.settings.set({ hiddenAccountIds: [MAIN.id], hiddenAccountNames: { [MAIN.id]: NAME } });
    await play(app, SAME);
    await play(app, SAME);
    expect(app.store.list()).toEqual([]);
    expect(hidden(app)).toEqual([MAIN.id]);
  });

  // Both were removed before anything said that they are one.
  describe('where both are hidden', () => {
    async function hideBoth(skills, how = 'remove') {
      const app = await startApp();
      await hideNumber(app, skills, how);
      await playByName(app);
      // It plays under the new name before RuneLite saves that, so what is seen is remembered of the name alone.
      await play(app, SAME);
      expect(app.store.get(NAMED.id).sections.skills.source).toBe('exporter');
      await app.sync.remove(NAMED.id);
      await givenTo(NAME);
      await app.sync.refresh();
      expect([app.store.get(NAMED.id), hidden(app)]).toEqual([null, [MAIN.id, NAMED.id]]);
      end(app);
      const again = await startApp();
      await again.sync.refresh();
      return again;
    }

    it.each([
      ['the number', MAIN, 'remove'], ['the name', NAMED, 'remove'], ['the number that is still stored', MAIN, 'hide'], ['the name of one that is still stored', NAMED, 'hide'],
    ])('%s is shown again with the other one, where they are one player', async (_, { id }, how) => {
      const app = await hideBoth(SAME, how);
      await app.sync.show(id);
      await app.sync.refresh();
      expect([app.store.list().map((one) => one.id), hidden(app)]).toEqual([[MAIN.id], []]);
      await useAll(app, MAIN);
      expect(await itemsOf(app, MAIN)).toEqual({ ...IN_ALL([BOW]), account: [] });
      expect(await underName()).toEqual({});
    });

    it.each([['the number', MAIN, NAMED], ['the name', NAMED, MAIN]])('%s is shown again alone, where they are two', async (_, { id }, other) => {
      const app = await hideBoth(OTHER);
      await app.sync.show(id);
      await play(app, OTHER);
      expect([app.store.list().map((one) => one.id), hidden(app)]).toEqual([[id], [other.id]]);
      expect(Object.keys(await underName()).length).toBeGreaterThan(3);
    });
  });
});

// The other way round: the player removed or hid an account that is known by its name alone, and RuneLite shows somebody who has
// that name.
describe('a number under the name of a hidden account that is known by its name alone', () => {
  const hidden = ({ settings }) => settings.get().hiddenAccountIds;

  async function hideNamed(how) {
    const app = await startApp();
    await playByName(app);
    await app.sync[how](NAMED.id);
    expect(hidden(app)).toEqual([NAMED.id]);
    return app;
  }

  it.each(['hide', 'remove'])('stays out as long as nobody can tell that it is another one: %s', async (how) => {
    const app = await hideNamed(how);
    const before = await untouched();
    await saveRunelite();
    await app.sync.refresh();
    expect(app.store.get(MAIN.id)).toBeNull();
    await play(app, SAME);
    expect(app.store.get(MAIN.id)).toBeNull();
    expect(await untouched()).toEqual(before);
    expect(hidden(app)).toEqual([NAMED.id]);

    // Shown again and opened, it is that number, with all that was noted.
    await app.sync.show(NAMED.id);
    await app.sync.select(NAMED.id);
    await play(app, SAME);
    await play(app, SAME);
    expect(app.store.list().map(({ id }) => id)).toEqual([MAIN.id]);
    await useAll(app, MAIN);
    expect(await itemsOf(app, MAIN)).toEqual(how === 'hide' ? IN_ALL([BOW]) : { ...IN_ALL([BOW]), account: [] });
  });

  // What the number is like is in its market file, by which the two are proved to be two.
  it('is made anew after the file of its snapshot was lost, where it is known to be another one', async () => {
    const app = await startApp();
    rankedBefore = OTHER;
    await saveRunelite([MAIN.id, OLD_NAME]);
    await play(app, OTHER, OLD_NAME);
    await playByName(app);
    await app.sync.hide(NAMED.id);
    const before = await untouched();
    end(app);
    await fs.rm(path.join(userData(), 'accounts', `${MAIN.id}.json`));

    await saveRunelite();
    const again = await startApp();
    expect(again.store.get(MAIN.id)).toBeNull();
    await again.sync.refresh();
    expect(again.store.get(MAIN.id)).toMatchObject(MAIN);
    expect(await untouched()).toEqual(before);
    expect(hidden(again)).toEqual([NAMED.id]);
  });
});

// Joined, there is one account left. An entry of the other one in the list of hidden accounts would bring back an empty one.
describe('a hidden account that is known by its name alone and proved to be a number', () => {
  const hiddenOf = ({ settings }) => [settings.get().hiddenAccountIds, settings.get().hiddenAccountNames];

  // The number is seen under its old name, and is given the name once the other one was taken out of sight. isSeen: it played
  // under the name before RuneLite saved that, so more is remembered of the other one than what the hiscores say.
  async function joinHidden(how, { isNumberHidden = false, isSeen = false } = {}) {
    const app = await startApp();
    rankedBefore = SAME;
    await saveRunelite([MAIN.id, OLD_NAME]);
    await play(app, SAME, OLD_NAME);
    await playByName(app);
    if (isSeen) await play(app, SAME);
    if (isNumberHidden) await app.sync.hide(MAIN.id);
    await app.sync[how](NAMED.id);
    await saveRunelite();
    await app.sync.refresh();
    return app;
  }

  it('goes into the one that is shown, with all that was noted, and out of the list of hidden ones', async () => {
    const app = await joinHidden('hide');
    expect(app.store.list().map(({ id }) => id)).toEqual([MAIN.id]);
    expect(hiddenOf(app)).toEqual([[], {}]);
    await useAll(app, MAIN);
    expect(await itemsOf(app, MAIN)).toEqual(IN_ALL([BOW]));
  });

  it('goes into the one that is hidden too, which stays hidden', async () => {
    const app = await joinHidden('hide', { isNumberHidden: true });
    expect(app.store.list().map(({ id }) => id)).toEqual([MAIN.id]);
    expect(hiddenOf(app)).toEqual([[MAIN.id], { [MAIN.id]: OLD_NAME }]);
    expect(app.sync.state()).toMatchObject({ activeId: null, online: [] });
    await app.sync.show(MAIN.id);
    await useAll(app, MAIN);
    expect(await itemsOf(app, MAIN)).toEqual(IN_ALL([BOW]));
  });

  it('is not made anew beside the one that is shown, where it had been removed', async () => {
    const app = await joinHidden('remove', { isSeen: true });
    expect(hiddenOf(app)).toEqual([[NAMED.id], { [NAMED.id]: NAME }]);
    app.switches.length = 0;
    await app.sync.show(NAMED.id);
    expect(app.store.list().map(({ id }) => id)).toEqual([MAIN.id]);
    expect(app.switches).toEqual([]);
    expect(hiddenOf(app)).toEqual([[], {}]);
    await useAll(app, MAIN);
    expect(await itemsOf(app, MAIN)).toEqual({ ...IN_ALL([BOW]), account: [] });
  });

  // At the start the market files of the accounts that are there are read, and one that was removed is not.
  it('has its market file read when it is shown again', async () => {
    const app = await startApp();
    await playByName(app);
    await app.sync.remove(NAMED.id);
    end(app);
    const again = await startApp();
    await again.sync.refresh();
    await again.sync.show(NAMED.id);
    expect(again.markets.isLoaded(NAMED.id)).toBe(true);
    expect(await PLACES.market.items(again, NAMED)).toEqual([BOW]);
  });

  // Of one that was removed, no experience is left. The player opens it, and the hiscores say whose it is.
  it('stands beside the one that is shown until the hiscores were asked, where nothing else proves it', async () => {
    const app = await joinHidden('remove');
    await app.sync.show(NAMED.id);
    await app.sync.refresh();
    expect(app.store.list().map(({ id }) => id).sort()).toEqual([MAIN.id, NAMED.id]);
    await app.sync.select(NAMED.id);
    await app.sync.refresh();
    await app.sync.refresh();
    expect(app.store.list().map(({ id }) => id)).toEqual([MAIN.id]);
    expect(app.sync.state()).toMatchObject({ activeId: MAIN.id, mode: 'manual' });
  });
});
