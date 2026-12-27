import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMarketStore } from '../../../src/main/market/store.js';
import { createAccountStore } from '../../../src/main/sync/accountStore.js';
import { parseExporterSnapshot } from '../../../src/main/sync/exporter.js';
import {
  areTwoCharacters, createNames, storedSave, withApart, withWord, withWriters, withoutWord,
} from '../../../src/main/sync/names.js';
import { cleanMarket, emptyMarket, hidesLoss } from '../../../src/shared/market/file.js';
import { dayOf } from '../../../src/shared/portfolio/days.js';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 10, 12);

// 111 is the main and 222 a character of 2M. 333 and 444 come in where a third is needed.
const MAIN = { attack: 60_000_000, magic: 40_000_000 };
const ALT = { attack: 1_500_000, magic: 500_000 };
const more = (skills, by = 10_000) => ({ ...skills, attack: skills.attack + by });

let dir;
let clock;
let store;
let markets;
let names;
const consoles = ['log', 'info', 'warn', 'error', 'debug'];

// The app as it starts: the accounts, their market files, and the names, which know nothing of the run before.
async function start() {
  store = createAccountStore(path.join(dir, 'accounts'), { now: () => clock, mayJoin: (...ids) => names.mayJoin(...ids) });
  await store.load();
  markets = createMarketStore({ dir, mayJoin: (...ids) => names.mayJoin(...ids), now: () => clock });
  names = createNames({ store, markets, now: () => clock });
  await markets.load(store.list());
}

async function restart() {
  markets.close();
  await start();
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-names-'));
  clock = T0;
  for (const name of consoles) vi.spyOn(console, name);
  await start();
});

afterEach(async () => {
  // Nothing about a player goes to a log.
  for (const name of consoles) expect(console[name]).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

const sumOf = (skills) => Object.values(skills ?? {}).reduce((sum, xp) => sum + xp, 0);

// A snapshot as the plugin writes it and exporter.js reads it. skills: null for a file without that block.
function shot(rsn, at, skills = MAIN, { state = 'LOGGED_IN', total = sumOf(skills) } = {}) {
  const block = skills && Object.fromEntries(Object.entries(skills).map(([name, xp]) => [name, { level: 50, xp }]));
  const snapshot = parseExporterSnapshot({
    schemaVersion: '1.3.0', rsn, timestamp: at, gameState: state, totalXp: total, ...(block && { skills: block }),
  });
  expect(snapshot.ok).toBe(true);
  return snapshot;
}

// The settings as readRuneliteConfig() gives them, each profile as [number or null, name].
const profiles = (list) => list.map(([accountHash, rsn]) => ({
  accountHash, rsn, otherModes: false, tradedBefore: false,
  partial: { rsn, sections: {}, ...(accountHash !== null && { accountHash }) },
}));
const settings = (savedAt, ...list) => names.settings({ savedAt, accounts: profiles(list) });

// What the sync does with settings it has read: the names first, and then the accounts of these settings, each with its
// market file read before the store has it.
async function saved(savedAt, ...list) {
  const isNew = await settings(savedAt, ...list);
  for (const { partial } of profiles(list)) {
    if (partial.accountHash) await markets.know({ id: partial.accountHash, rsn: partial.rsn });
    await store.apply(partial);
  }
  return isNew;
}

const saveOf = (skills, at = clock) => ({ xp: sumOf(skills), day: dayOf(at), skills, other: null, otherDay: null });
const remember = (id, skills, isSaveSeen = true) => markets.change({ id }, (file) => ({ ...file, save: saveOf(skills), isSaveSeen }));
const vouch = (id, name, at) => markets.change({ id }, (file) => withWord(file, name, at));
const namesOf = (id) => markets.held(id).names;

// An account as the version before left it: known, with skills of the exporter, and without a market file.
async function stored(id, rsn, skills = MAIN, at = T0 - DAY, source = 'exporter') {
  await markets.know({ id, rsn });
  const value = Object.fromEntries(Object.entries(skills).map(([name, xp]) => [name, { level: 50, xp, rank: null }]));
  return store.apply({ accountId: id, rsn, sections: { skills: { value, at, source } } });
}

// What the judge will do with a snapshot it takes: the account, its market file, and the sitting at last.
async function take(snapshot) {
  const said = names.nameOf(snapshot);
  const [id] = said.ids;
  await store.apply({ ...snapshot.partial, accountId: id });
  await markets.change({ id, rsn: snapshot.rsn }, (file) => ({
    ...(said.isApart ? withApart(withWriters(file, said.wrote), said.name) : withWriters(file, said.wrote)),
    save: saveOf(snapshot.live.skills, snapshot.timestamp), isSaveSeen: true, judgedAt: snapshot.timestamp,
  }));
  names.saw(snapshot, 'take');
  return said;
}

// The market file of an account as it is while another program holds it: there, and not to be read. Here a folder stands in
// its place. → what lets go of it. The app starts anew, since a file is read once.
async function lock(id) {
  markets.close();
  const target = path.join(dir, 'market', `${id.replace(/[: ]/g, '_')}.json`);
  await fs.rename(target, `${target}.held`);
  await fs.mkdir(target);
  await start();
  return async () => {
    await fs.rmdir(target);
    await fs.rename(`${target}.held`, target);
  };
}

describe('the sitting', () => {
  const SITTING = { since: T0, last: T0, count: 1, withoutXpSince: null };

  it('is none before a snapshot of the name was judged, and asking begins none', () => {
    names.nameOf(shot('Test Main', T0));
    names.accountOf('Test Main');
    expect(names.sittingOf('Test Main')).toBeNull();
    names.saw(shot('Test Main', T0), 'take');
    names.nameOf(shot('Test Main', T0 + SEC));
    expect(names.sittingOf('Test Main')).toEqual(SITTING);
    // The name counts, however it is spelled, and no other name.
    expect(names.sittingOf('test_main')).toEqual(SITTING);
    expect(names.sittingOf('Test Alt')).toBeNull();
    expect(names.sittingOf('')).toBeNull();
  });

  it('goes on with each snapshot at most 150 s after the one before', () => {
    names.saw(shot('Test Main', T0), 'take');
    names.saw(shot('Test Main', T0 + 150 * SEC), 'take');
    names.saw(shot('Test Main', T0 + 160 * SEC), 'hold');
    expect(names.sittingOf('Test Main')).toEqual({ ...SITTING, last: T0 + 160 * SEC, count: 3 });
    const late = T0 + 310 * SEC + 1;
    names.saw(shot('Test Main', late), 'take');
    expect(names.sittingOf('Test Main')).toEqual({ ...SITTING, since: late, last: late });
  });

  it('counts the same snapshot once', () => {
    for (const use of ['hold', 'hold', 'take']) names.saw(shot('Test Main', T0), use);
    expect(names.sittingOf('Test Main')).toEqual(SITTING);
  });

  it.each([
    ['one skill lower', { attack: 90_000_000, magic: 39_999_999 }, undefined],
    ['less in all, and no skill named', null, 99_999_999],
    ['no experience yet, as in the first moment of a login', { attack: 0, magic: 0 }, 0],
  ])('begins anew with %s', (_label, skills, total) => {
    names.saw(shot('Test Main', T0), 'take');
    names.saw(shot('Test Main', T0 + SEC, skills, { total }), 'take');
    expect(names.sittingOf('Test Main')).toMatchObject({ since: T0 + SEC, count: 1 });
  });

  it('holds a skill against the last snapshot that named it', () => {
    names.saw(shot('Test Main', T0), 'take');
    names.saw(shot('Test Main', T0 + SEC, null), 'take');
    expect(names.sittingOf('Test Main')).toMatchObject({ since: T0, count: 2 });
    names.saw(shot('Test Main', T0 + 2 * SEC, { attack: 110_000_000, magic: 1 }), 'take');
    expect(names.sittingOf('Test Main')).toMatchObject({ since: T0 + 2 * SEC, count: 1 });
    // And so with the experience in all.
    names.saw(shot('Test Main', T0 + 3 * SEC, { attack: 110_000_000, magic: 1 }, { total: 0 }), 'hold');
    expect(names.sittingOf('Test Main')).toMatchObject({ since: T0 + 2 * SEC, count: 2 });
    names.saw(shot('Test Main', T0 + 4 * SEC, null, { total: 110_000_000 }), 'take');
    expect(names.sittingOf('Test Main')).toMatchObject({ since: T0 + 4 * SEC, count: 1 });
  });

  it('ends with a refusal, and with a snapshot of nobody logged in', () => {
    names.saw(shot('Test Main', T0), 'take');
    names.saw(shot('Test Main', T0 + SEC), 'refuse');
    expect(names.sittingOf('Test Main')).toBeNull();
    names.saw(shot('Test Main', T0 + 2 * SEC), 'take');
    expect(names.sittingOf('Test Main')).toMatchObject({ since: T0 + 2 * SEC, count: 1 });
    names.saw(shot('Test Main', T0 + 3 * SEC, MAIN, { state: 'LOGIN_SCREEN' }), 'take');
    expect(names.sittingOf('Test Main')).toBeNull();
  });

  it('begins anew where the clock was set back', () => {
    names.saw(shot('Test Main', T0), 'take');
    names.saw(shot('Test Main', T0 - SEC), 'take');
    expect(names.sittingOf('Test Main')).toEqual({ ...SITTING, since: T0 - SEC, last: T0 - SEC });
  });

  it('says since when it has shown no experience, and forgets that with the first that shows some', () => {
    const without = (at) => shot('Test Main', at, null);
    names.saw(without(T0), 'hold');
    names.saw(without(T0 + 5 * SEC), 'hold');
    expect(names.sittingOf('Test Main')).toEqual({ since: T0, last: T0 + 5 * SEC, count: 2, withoutXpSince: T0 });
    names.saw(shot('Test Main', T0 + 6 * SEC), 'take');
    expect(names.sittingOf('Test Main').withoutXpSince).toBeNull();
    names.saw(without(T0 + 7 * SEC), 'hold');
    expect(names.sittingOf('Test Main').withoutXpSince).toBe(T0 + 7 * SEC);
  });

  it('stands in the answer with the snapshot in it, before that was judged', () => {
    names.saw(shot('Test Main', T0), 'take');
    expect(names.nameOf(shot('Test Main', T0 + SEC)).sitting).toEqual({ ...SITTING, last: T0 + SEC, count: 2 });
    expect(names.nameOf(shot('Test Main', T0)).sitting).toEqual(SITTING);
    expect(names.nameOf(shot('Test Main', T0 + HOUR)).sitting).toEqual({ ...SITTING, since: T0 + HOUR, last: T0 + HOUR });
  });
});

describe('who is meant by a name', () => {
  const idsOf = (rsn) => names.nameOf(shot(rsn, T0)).ids;

  it('is the number the settings give it, whatever the store calls who', async () => {
    await stored('111', 'Test Main');
    await stored('222', 'Test Alt');
    await settings(T0 - HOUR, ['111', 'Test Alt'], ['222', 'test_main']);
    expect([idsOf('Test Main'), idsOf('TEST ALT')]).toEqual([['222'], ['111']]);
  });

  // Not read yet, looked for and none there, and known without this name.
  it.each([
    ['were not read yet', async () => {}],
    ['are not there', () => settings(null)],
    ['do not have the name', () => settings(T0 + HOUR, ['222', 'Test Alt'])],
    ['have it without a number', () => settings(T0 + HOUR, [null, 'Test Main'])],
  ])('is the account the store has under it where the settings %s, and never for certain', async (_label, read) => {
    await stored('111', 'Test Main');
    clock = T0 + HOUR;
    await read();
    expect(names.nameOf(shot('Test Main', T0))).toMatchObject({ ids: ['111'], isSure: false, isOld: false, hasRival: false });
  });

  it('is nobody the settings call something else by now', async () => {
    await stored('111', 'Test Main');
    await settings(T0 - HOUR, ['111', 'New Name']);
    expect(idsOf('Test Main')).toEqual(['rsn:test main']);
  });

  it('is an account by name where no number has it', async () => {
    expect(idsOf('Test_Main')).toEqual(['rsn:test main']);
    await stored('rsn:test main', 'Test Main');
    expect(idsOf('Test Main')).toEqual(['rsn:test main']);
    // Beside a number of that name it is not meant, and does not make them two.
    await stored('222', 'Test Alt');
    await stored('rsn:test alt', 'Test Alt');
    expect(store.list().map(({ id }) => id).sort()).toEqual(['222', 'rsn:test alt', 'rsn:test main']);
    expect(idsOf('Test Alt')).toEqual(['222']);
  });

  it('is two where the settings give it to two, or the store has two', async () => {
    await stored('111', 'Test Main');
    await stored('333', 'Test Main');
    expect(idsOf('Test Main').sort()).toEqual(['111', '333']);
    expect(names.nameOf(shot('Test Main', T0)).hasRival).toBe(false);
    await settings(T0 + HOUR, ['111', 'Test Main'], ['222', 'Test Main']);
    expect(idsOf('Test Main')).toEqual(['111', '222']);
    expect(names.nameOf(shot('Test Main', T0)).isSure).toBe(false);
    // The third one wrote this very file. With two to choose from that is one doubt more, and nobody's rival.
    expect(names.nameOf(shot('Test Main', T0 - DAY))).toMatchObject({ ids: ['111', '222'], hasRival: false });
  });

  it('is nobody for a name of which nothing is left', async () => {
    await stored('111', '__');
    expect(names.nameOf(shot('__', T0))).toMatchObject({ ids: [], isSure: false, isOld: false, hasRival: false, word: null });
    names.saw(shot('__', T0), 'take');
    expect(names.accountOf('__')).toBeNull();
    expect(names.sittingOf('__')).toBeNull();
  });
});

describe('the settings of RuneLite', () => {
  it('are looked for once they were given, also where none are there', async () => {
    expect(names.hasLooked()).toBe(false);
    // Nothing was known of the names, and nothing is.
    expect(await settings(null)).toBe(false);
    expect(names.hasLooked()).toBe(true);
    await restart();
    expect(names.hasLooked()).toBe(false);
    expect(await settings(T0, ['111', 'Test Main'])).toBe(true);
    expect(names.hasLooked()).toBe(true);
  });

  it('say something new with another name, another number or another time, and nothing with the same content', async () => {
    const answers = [];
    for (const [savedAt, ...list] of [
      [T0 - HOUR, ['111', 'Test Main']], [T0 - HOUR, ['111', 'Test Main']],
      [T0 - HOUR, ['111', 'New Name']], [T0 - HOUR, ['222', 'New Name']], [T0, ['222', 'New Name']], [T0, ['222', 'New Name']],
    ]) answers.push(await settings(savedAt, ...list));
    expect(answers).toEqual([true, false, true, true, true, false]);
  });

  it('that vanish for one cycle change nothing', async () => {
    clock = T0 + HOUR;
    await saved(T0 + MIN, ['111', 'Test Main']);
    const before = names.nameOf(shot('Test Main', T0));
    expect(before).toMatchObject({ ids: ['111'], isSure: true });
    expect(await settings(null)).toBe(false);
    expect(names.nameOf(shot('Test Main', T0))).toEqual(before);
    // Nor does a file that was cut short, whatever its time.
    expect(await settings(T0 + 2 * MIN)).toBe(false);
    expect(names.nameOf(shot('Test Main', T0))).toEqual(before);
    expect(await settings(T0 + MIN, ['111', 'Test Main'])).toBe(false);
  });

  it('that are cut short change nothing either where they had one name only, and no number for it', async () => {
    expect(await settings(T0, [null, 'Old Name'])).toBe(true);
    expect(await settings(T0 + MIN)).toBe(false);
    expect(names.accountOf('old_name')).toEqual({ id: 'rsn:old name', rsn: 'Old Name', isSure: false });
  });

  it('that cannot be read, or are gone, after a restart: the name means the same account, never for certain', async () => {
    clock = T0 + HOUR;
    await saved(T0 + MIN, ['111', 'Test Main'], ['222', 'Test Alt']);
    await take(shot('Test Main', T0));
    for (const look of [async () => {}, () => settings(null)]) {
      await restart();
      await look();
      const said = { ids: ['111'], isSure: false, isOld: false, hasRival: false };
      expect(names.nameOf(shot('Test Main', T0))).toMatchObject(said);
      expect(names.nameOf(shot('Test Main', T0 + MIN, more(MAIN)))).toMatchObject(said);
      expect(names.accountOf('Test Main')).toEqual({ id: '111', rsn: 'Test Main', isSure: false });
      // The other one was never judged and has no file of its own.
      expect(names.nameOf(shot('Test Alt', T0 + SEC, ALT))).toMatchObject({ ...said, ids: ['222'] });
    }
    expect(store.list().map(({ id }) => id).sort()).toEqual(['111', '222']);
  });
});

describe('a name that is sure', () => {
  const isSure = (at, savedAt, rsn = 'Test Main') => names.nameOf(shot(rsn, at)).isSure;

  beforeEach(() => { clock = T0 + HOUR; });

  it('takes settings saved a minute after the only snapshot of a sitting', async () => {
    await settings(T0 + MIN, ['111', 'Test Main']);
    expect([isSure(T0), isSure(T0 + 1)]).toEqual([true, false]);
    // The time of a file has fractions.
    await settings(T0 + MIN - 0.5, ['111', 'Test Main']);
    expect(isSure(T0)).toBe(false);
  });

  it('takes settings saved at the second snapshot of a longer one, or later', async () => {
    await settings(T0 + 10 * SEC, ['111', 'Test Main']);
    names.saw(shot('Test Main', T0), 'hold');
    expect([isSure(T0), isSure(T0 + 10 * SEC), isSure(T0 + 10 * SEC + 1)]).toEqual([false, true, false]);
    names.saw(shot('Test Main', T0 + 10 * SEC), 'take');
    names.saw(shot('Test Main', T0 + 20 * SEC), 'take');
    // Whoever plays has not changed since, so the settings need not be saved again.
    expect(isSure(T0 + 100 * SEC)).toBe(true);
    // The next sitting can be somebody else's.
    expect(isSure(T0 + 20 * SEC + 151 * SEC)).toBe(false);
  });

  it('is judged by the snapshot alone where that shows nobody logged in', async () => {
    await settings(T0 + 10 * SEC, ['111', 'Test Main']);
    names.saw(shot('Test Main', T0), 'take');
    expect(names.nameOf(shot('Test Main', T0 + 10 * SEC, MAIN, { state: 'HOPPING' })).isSure).toBe(false);
  });

  it('is none where two numbers have it, or its number has another name too', async () => {
    await settings(T0 + 30 * MIN, ['111', 'Test Main'], ['222', 'Test Main'], ['333', 'One Name'], ['333', 'Two Names']);
    expect(['Test Main', 'One Name', 'Two Names'].map((rsn) => isSure(T0, null, rsn))).toEqual([false, false, false]);
    expect(names.nameOf(shot('One Name', T0)).ids).toEqual(['333']);
    await settings(T0 + 30 * MIN, ['111', 'Test Main'], ['333', 'One Name'], ['333', 'one_name']);
    expect(['Test Main', 'One Name'].map((rsn) => isSure(T0, null, rsn))).toEqual([true, true]);
  });

  it('is none where another account wrote the file at that time or later', async () => {
    await stored('111', 'Test Main', MAIN, T0);
    await remember('111', more(MAIN));
    await saved(T0 + 30 * MIN, ['111', 'New Name'], ['222', 'Test Main']);
    expect(namesOf('111')['test main'].last).toBe(T0);
    await stored('111', 'New Name', more(MAIN), T0 + MIN);
    for (const step of [async () => {}, async () => { await restart(); await settings(T0 + 30 * MIN, ['111', 'New Name'], ['222', 'Test Main']); }]) {
      await step();
      expect([T0 - MIN, T0, T0 + 1].map((at) => names.nameOf(shot('Test Main', at, ALT)).isSure)).toEqual([false, false, true]);
    }
  });

  it('is none where another account in the store holds skills of the exporter of exactly this time', async () => {
    await stored('111', 'New Name', MAIN, T0);
    await settings(T0 + 30 * MIN, ['111', 'New Name'], ['222', 'Test Main']);
    expect([T0 - 1, T0, T0 + 1].map((at) => names.nameOf(shot('Test Main', at, ALT)).isSure)).toEqual([true, false, true]);
    // Skills of the hiscores were in no file of the exporter.
    await stored('333', 'Somebody', MAIN, T0 + 5, 'hiscores');
    expect(isSure(T0 + 5)).toBe(true);
    // Its own do not count against it.
    await stored('222', 'Test Main', ALT, T0 + 9);
    expect(isSure(T0 + 9)).toBe(true);
  });

  it.each([
    ['later than now by more than ten minutes', 10 * MIN + 1, false],
    ['later than now by ten minutes', 10 * MIN, true],
  ])('takes no settings dated %s', async (_label, ahead, expected) => {
    clock = T0 + HOUR;
    await stored('111', 'Test Main');
    await settings(clock + ahead, ['222', 'Test Main']);
    // Who has the name they say all the same.
    expect(names.nameOf(shot('Test Main', T0, ALT))).toMatchObject({ ids: ['222'], isSure: expected });
  });

  it.each([[NaN], [null], [undefined], ['2026-12-10']])('takes no settings whose time is %s', async (savedAt) => {
    expect(await settings(savedAt, ['111', 'Test Main'])).toBe(true);
    expect(names.nameOf(shot('Test Main', T0))).toMatchObject({ ids: ['111'], isSure: false, isOld: false });
  });
});

describe('a clock that is set back two hours', () => {
  it('leaves a known name judged, neither sure nor old', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await take(shot('Test Main', T0 - 5 * SEC));
    await saved(T0, ['111', 'Test Main']);
    expect(names.nameOf(shot('Test Main', T0 - 5 * SEC)).sitting.count).toBe(1);

    const back = T0 - 2 * HOUR;
    clock = back + 5 * SEC;
    const said = names.nameOf(shot('Test Main', back, more(MAIN)));
    expect(said).toMatchObject({ ids: ['111'], isSure: false, isOld: false, hasRival: false });
    expect(said.sitting).toMatchObject({ since: back, count: 1 });
    await take(shot('Test Main', back, more(MAIN)));

    // The clock comes to the time of those settings again. They are no better for that.
    clock = T0 + MIN;
    expect(names.nameOf(shot('Test Main', T0 - 90 * MIN)).isSure).toBe(false);
    expect(await settings(T0, ['111', 'Test Main'])).toBe(false);
    expect(names.nameOf(shot('Test Main', T0 - 90 * MIN)).isSure).toBe(false);
    // The next ones are.
    await saved(T0 + 30 * SEC, ['111', 'Test Main']);
    expect(names.nameOf(shot('Test Main', T0 - 90 * MIN)).isSure).toBe(true);
  });

  it('leaves the settings of before without a time also where nobody asked for a name meanwhile', async () => {
    await settings(T0, ['111', 'Test Main']);
    clock = T0 - 2 * HOUR;
    expect(await settings(T0, ['111', 'Test Main'])).toBe(false);
    const isSure = () => names.nameOf(shot('Test Main', T0 - 90 * MIN)).isSure;
    clock = T0 + MIN;
    expect(isSure()).toBe(false);
    expect(await settings(T0, ['111', 'Test Main'])).toBe(false);
    expect(isSure()).toBe(false);
    // Only this run saw that they were dated ahead of the clock.
    await restart();
    await settings(T0, ['111', 'Test Main']);
    expect(isSure()).toBe(true);
  });

  it('makes no old name of one that somebody else has taken since', async () => {
    await saved(T0 - DAY, ['111', 'Old Name']);
    await take(shot('Old Name', T0 - MIN));
    await saved(T0, ['111', 'New Name']);
    clock = T0 - 2 * HOUR + 5 * SEC;
    // By the clock these settings are of later, and 111 wrote the file last. Both times are from before the clock was set back.
    expect(names.nameOf(shot('Old Name', T0 - 2 * HOUR, ALT))).toMatchObject({ ids: ['rsn:old name'], isOld: false, hasRival: false });
  });

  it('does not take the last file of another account for a later one', async () => {
    await saved(T0 - DAY, ['111', 'Test Main'], ['222', 'Test Alt']);
    await take(shot('Test Alt', T0 - HOUR, ALT));
    await take(shot('Test Main', T0));
    clock = T0 - 2 * HOUR;
    await saved(clock, ['222', 'Test Main'], ['111', 'Test Alt']);
    // Not sure as long as that file seems the later one, and to be told by its experience.
    expect(names.nameOf(shot('Test Main', clock - 2 * MIN, more(ALT)))).toMatchObject({ ids: ['222'], isSure: false, hasRival: false });
  });

  const judged = async () => {
    await saved(T0 - DAY, ['111', 'Test Main'], ['222', 'Test Alt']);
    await take(shot('Test Alt', T0 - HOUR, ALT));
    await take(shot('Test Main', T0));
  };
  const withoutFiles = async () => {
    await stored('222', 'Test Alt', ALT, T0 - HOUR);
    await stored('111', 'Test Main', MAIN, T0);
    // The store has the new names already as the clock is set back.
    await saved(T0 + MIN, ['222', 'Test Main'], ['111', 'Test Alt']);
  };
  const nobody = async () => {};
  it.each([
    ['where nobody asked meanwhile', judged, nobody],
    ['where somebody asked meanwhile', judged, async () => { names.nameOf(shot('Test Main', clock, ALT)); }],
    ['where the accounts have no market file yet', withoutFiles, nobody],
    ['where the app was started anew meanwhile', judged, async () => {
      await restart();
      await settings(clock, ['222', 'Test Main'], ['111', 'Test Alt']);
    }],
  ])(
    'does not take it for a later one either as the clock comes near its time again, %s',
    async (_label, before, meanwhile) => {
      await before();
      clock = T0 - 2 * HOUR;
      const swapped = [['222', 'Test Main'], ['111', 'Test Alt']];
      await saved(clock, ...swapped);
      await meanwhile();
      for (const ahead of [-10, -1, 0, 1]) {
        clock = T0 + ahead * MIN;
        await saved(clock - 30 * SEC, ...swapped);
        expect(names.nameOf(shot('Test Main', clock - 2 * MIN, more(ALT)))).toMatchObject({ ids: ['222'], hasRival: false });
      }
      // What the other one has written since is of a time like any other.
      names.saw(shot('Test Alt', T0 + 2 * MIN), 'take');
      await markets.change({ id: '111' }, (file) => withWriters(file, [['test main', T0 + 3 * MIN]]));
      expect(names.nameOf(shot('Test Main', T0 + 4 * MIN, more(ALT)))).toMatchObject({ ids: ['222'], hasRival: true });
    },
  );

  it.each([['nobody asked', false], ['somebody asked', true]])(
    'lets later settings overrule a word that was given before that, where %s meanwhile',
    async (_label, isAsked) => {
      await saved(T0 - DAY, ['111', 'Test Main'], ['222', 'Test Main']);
      await vouch('111', 'test main', T0);
      clock = T0 - 90 * MIN;
      const one = [['222', 'Test Main'], ['111', 'New Name']];
      await saved(T0 - 110 * MIN, ...one);
      const [said, early] = [{ ids: ['222'], word: null, wordIn: '111', isWordOver: true }, shot('Test Main', T0 - 115 * MIN, ALT)];
      if (isAsked) expect(names.nameOf(early)).toMatchObject(said);
      clock = T0 - 5 * MIN;
      expect(names.nameOf(early)).toMatchObject(said);
      // The snapshot counts for one after the word, also for those that follow.
      names.saw(early, 'hold');
      expect(names.nameOf(shot('Test Main', T0 - 6 * MIN, ALT))).toMatchObject(said);
      expect(names.accountOf('Test Main')).toMatchObject({ id: '222' });
    },
  );
});

describe('names that were swapped', () => {
  beforeEach(async () => {
    await saved(T0 - DAY, ['111', 'Test Main'], ['222', 'Test Alt']);
    await take(shot('Test Main', T0 - 2 * HOUR));
    await take(shot('Test Alt', T0 - HOUR, ALT));
    clock = T0 + HOUR;
  });

  it('are not sure before the settings are saved, and each goes to its number afterwards', async () => {
    const [ofAlt, ofMain] = [shot('Test Main', T0, more(ALT)), shot('Test Alt', T0 + 5 * SEC, more(MAIN))];
    expect(names.nameOf(ofAlt)).toMatchObject({ ids: ['111'], isSure: false, isOld: false, hasRival: true });
    expect(names.nameOf(ofMain)).toMatchObject({ ids: ['222'], isSure: false, isOld: false, hasRival: true });
    names.saw(ofAlt, 'hold');
    names.saw(ofMain, 'hold');

    expect(await settings(T0 + 2 * MIN, ['111', 'Test Alt'], ['222', 'Test Main'])).toBe(true);
    const isRight = () => {
      expect(names.nameOf(ofAlt)).toMatchObject({ ids: ['222'], isSure: true, isOld: false, hasRival: false });
      expect(names.nameOf(ofMain)).toMatchObject({ ids: ['111'], isSure: true, isOld: false, hasRival: false });
    };
    isRight();
    // The same once the accounts have the new names.
    expect(await saved(T0 + 2 * MIN, ['111', 'Test Alt'], ['222', 'Test Main'])).toBe(false);
    expect(store.get('111').rsn).toBe('Test Alt');
    isRight();
    expect(namesOf('111')['test main'].last).toBe(T0 - 2 * HOUR);
    expect(namesOf('222')['test alt'].last).toBe(T0 - HOUR);

    // After a restart the settings are read again, and what was held is judged as before.
    await restart();
    await settings(T0 + 2 * MIN, ['111', 'Test Alt'], ['222', 'Test Main']);
    isRight();
  });

  it('leave a file behind that is not of the new owner', async () => {
    const stale = shot('Test Main', T0 - 2 * HOUR);
    await saved(T0 + 2 * MIN, ['111', 'Test Alt'], ['222', 'Test Main']);
    expect(names.nameOf(stale)).toMatchObject({ ids: ['222'], isSure: false, isOld: false, hasRival: true });

    // Also once the account that wrote it has more than the file shows, so that its memory no longer fits.
    await take(shot('Test Alt', T0, more(MAIN)));
    await restart();
    await settings(T0 + 2 * MIN, ['111', 'Test Alt'], ['222', 'Test Main']);
    expect(names.nameOf(stale)).toMatchObject({ ids: ['222'], isSure: false, isOld: false, hasRival: true });
    // The next file is its own.
    expect(names.nameOf(shot('Test Main', T0 + SEC, more(ALT)))).toMatchObject({ ids: ['222'], isSure: true, hasRival: false });
  });

  it('leave one behind that was written while GearScape was closed, of which nobody noted when', async () => {
    const unseen = shot('Test Main', T0 - 30 * MIN, more(MAIN));
    const isLeft = () => expect(names.nameOf(unseen)).toMatchObject({ ids: ['222'], isSure: false, isOld: false, hasRival: true });
    await restart();
    await saved(T0 + 2 * MIN, ['111', 'Test Alt'], ['222', 'Test Main']);
    isLeft();
    // The same once the one that wrote it was judged under the new name and has more by now.
    await take(shot('Test Alt', T0, more(MAIN, 20_000)));
    isLeft();
    // And where nothing is remembered of the new owner.
    await saved(T0 + 3 * MIN, ['111', 'Test Alt'], ['333', 'Test Main']);
    expect(names.nameOf(unseen)).toMatchObject({ ids: ['333'], isSure: false, hasRival: true });
    expect(names.nameOf(shot('Test Main', T0 + SEC, more(ALT, 1)))).toMatchObject({ ids: ['333'], isSure: false, hasRival: true });
    // Far from both, and one that 111 can never have been: near in all, with more in one skill and less in the other.
    for (const other of [{ attack: 1000, magic: 1000 }, { attack: 99_000_000, magic: 1_000_000 }]) {
      expect(names.nameOf(shot('Test Main', T0 + SEC, other))).toMatchObject({ ids: ['333'], isSure: true, hasRival: false });
    }
  });

  it('are not sure for a snapshot without experience, which could be of either', async () => {
    await saved(T0 + 2 * MIN, ['111', 'Test Alt'], ['222', 'Test Main'], ['333', 'Third One']);
    expect(names.nameOf(shot('Test Main', T0 + SEC, null))).toMatchObject({ ids: ['222'], isSure: false, isOld: false, hasRival: false });
    expect(names.nameOf(shot('Third One', T0 + SEC, null))).toMatchObject({ ids: ['333'], isSure: true });
  });
});

// RuneLite hears of a new name at the login, so the profile of the one that gave it up has it until that logs in again.
describe('a name that two numbers had for a while', () => {
  const MID = { attack: 20_000_000, magic: 10_000_000 };

  beforeEach(async () => {
    await saved(T0 - DAY, ['222', 'Test Alt'], ['333', 'Third One']);
    await take(shot('Test Alt', T0 - DAY, ALT));
  });

  it('is not sure for a file of that time once one of the two has another name', async () => {
    await take(shot('Third One', T0 - DAY + 1, MID));
    await saved(T0 - HOUR, ['222', 'Test Alt'], ['333', 'Test Alt']);
    const file = shot('Test Alt', T0 - 30 * MIN, more(MID));
    expect(names.nameOf(file).ids).toEqual(['222', '333']);
    names.saw(file, 'hold');
    for (const step of [async () => {}, restart]) {
      await step();
      await saved(T0, ['222', 'Test Alt'], ['333', 'New Name']);
      expect(names.nameOf(file)).toMatchObject({ ids: ['222'], isSure: false, isOld: false, hasRival: true });
      expect(names.nameOf(shot('Test Alt', T0 - 30 * MIN, more(ALT)))).toMatchObject({ ids: ['222'], isSure: true, hasRival: false });
    }
  });

  it('is not sure for any file of before where nothing is remembered of the one that has another name', async () => {
    await saved(T0 - HOUR, ['222', 'Test Alt'], ['333', 'Test Alt']);
    await saved(T0 - 0.5, ['222', 'Test Alt'], ['333', 'New Name']);
    clock = T0 + HOUR;
    await settings(T0 + 30 * MIN, ['222', 'Test Alt'], ['333', 'New Name']);
    const said = (at) => names.nameOf(shot('Test Alt', at, MID));
    for (const at of [T0 - 30 * MIN, T0 - 1]) expect(said(at)).toMatchObject({ ids: ['222'], isSure: false, hasRival: true });
    // A file of after those settings can only be of the one that they give the name.
    expect(said(T0)).toMatchObject({ ids: ['222'], isSure: true, hasRival: false });
  });

  it('is sure again for a file of later also where those settings were dated by a clock that was set back since', async () => {
    await saved(T0 - HOUR, ['222', 'Test Alt'], ['333', 'Test Alt']);
    await saved(T0 + 5 * HOUR, ['222', 'Test Alt'], ['333', 'New Name']);
    clock = T0 + HOUR;
    await settings(T0 + 30 * MIN, ['222', 'Test Alt'], ['333', 'New Name']);
    expect([T0 - 1, T0].map((at) => names.nameOf(shot('Test Alt', at, MID)).isSure)).toEqual([false, true]);
  });

  it.each([
    ['', async () => {}],
    [', also by the name that the store has', restart],
  ])('is no surer where the two never had it at once, but for what is remembered of the one before%s', async (_label, step) => {
    const swapped = [['222', 'Third One'], ['333', 'New Name']];
    await step();
    await saved(T0, ...swapped);
    clock = T0 + HOUR;
    await settings(T0 + 30 * MIN, ...swapped);
    const said = (at) => names.nameOf(shot('Third One', at, more(ALT)));
    expect([T0 - 1, T0].map((at) => said(at).isSure)).toEqual([false, true]);
    expect(said(T0 - 1)).toMatchObject({ ids: ['222'], hasRival: true });
    // The same course with a file of 333 that was taken before.
    await restart();
    await settings(T0 - DAY, ['222', 'Test Alt'], ['333', 'Third One']);
    await stored('333', 'Third One', MID, T0 - DAY + 1);
    await settings(T0 + 30 * MIN, ...swapped);
    expect([T0 - 1, T0].map((at) => said(at).isSure)).toEqual([true, true]);
  });
});

describe('an old name', () => {
  const OLD = { ids: ['rsn:old name'], isSure: false, isOld: true };

  it('is of nobody, before the new one is stored, after it, and after a restart', async () => {
    const last = shot('Old Name', T0 - HOUR);
    await saved(T0 - DAY, ['111', 'Old Name']);
    await take(last);
    await settings(T0, ['111', 'New Name']);
    expect(names.nameOf(last)).toMatchObject(OLD);
    await saved(T0, ['111', 'New Name']);
    expect(store.get('111').rsn).toBe('New Name');
    expect(names.nameOf(last)).toMatchObject(OLD);
    await take(shot('New Name', T0, more(MAIN)));
    expect(names.nameOf(last)).toMatchObject(OLD);
    await restart();
    await settings(T0, ['111', 'New Name']);
    expect(names.nameOf(last)).toMatchObject(OLD);
    // A file from before the last one is as old, and so is one written while GearScape was closed.
    for (const at of [T0 - 2 * HOUR, T0 - MIN]) expect(names.nameOf(shot('Old Name', at))).toMatchObject(OLD);
    expect(store.list().map(({ id }) => id)).toEqual(['111']);
  });

  it('is known for one also where the first settings after the update bring the new name', async () => {
    const last = shot('Old Name', T0 - HOUR);
    await stored('111', 'Old Name', MAIN, T0 - HOUR);
    await saved(T0, ['111', 'New Name']);
    expect(names.nameOf(last)).toMatchObject(OLD);
    // The account gets its market file with the first snapshot that is taken, and what was known goes along.
    await take(shot('New Name', T0, more(MAIN)));
    await restart();
    await settings(T0, ['111', 'New Name']);
    expect(names.nameOf(last)).toMatchObject(OLD);
  });

  it.each([
    ['', () => saved(T0, ['111', 'New Name'])],
    [', also where that comes before the settings', async () => {}],
  ])('is known for one where the app ended before the new one was taken, by the skills left of its last file%s', async (_label, look) => {
    const last = shot('Old Name', T0 - HOUR);
    await stored('111', 'Old Name', MAIN, T0 - HOUR);
    await restart();
    await saved(T0, ['111', 'New Name']);
    // There is no market file yet, so nothing was written of the change. The store has the new name by now.
    await restart();
    await look();
    await take(shot('New Name', T0, more(MAIN)));
    await saved(T0, ['111', 'New Name']);
    expect(names.nameOf(last)).toMatchObject(OLD);
    // Judged once, it is known for good.
    names.saw(last, 'refuse');
    await take(shot('New Name', T0 + SEC, more(MAIN, 20_000)));
    await restart();
    await settings(T0, ['111', 'New Name']);
    expect(names.nameOf(last)).toMatchObject(OLD);
  });

  it('is known for one by the skills that were stored in this run, once later ones have taken their place', async () => {
    const last = shot('Old Name', T0 - HOUR);
    await settings(T0, ['111', 'New Name']);
    await stored('111', 'New Name', MAIN, T0 - 2 * HOUR);
    await settings(T0 + 1, ['111', 'New Name']);
    await stored('111', 'New Name', MAIN, T0 - HOUR);
    names.saw(last, 'refuse');
    await take(shot('New Name', T0, more(MAIN)));
    expect(names.nameOf(last)).toMatchObject(OLD);
  });

  it('takes settings saved after the snapshot', async () => {
    clock = T0 + HOUR;
    await stored('111', 'Old Name', MAIN, T0 - DAY);
    await saved(T0, ['111', 'New Name']);
    expect([T0 - 1, T0, T0 + 1].map((at) => names.nameOf(shot('Old Name', at)).isOld)).toEqual([true, false, false]);
  });

  it.each([[T0 + 10 * MIN + 1], [NaN]])('takes settings of a known time, and not of %s', async (savedAt) => {
    await stored('111', 'Old Name', MAIN, T0 - DAY);
    await saved(savedAt, ['111', 'New Name']);
    expect(names.nameOf(shot('Old Name', T0 - HOUR)).isOld).toBe(false);
  });

  it('is told by who wrote the file last, where the settings say nothing of that account', async () => {
    await stored('111', 'New Name', more(MAIN), T0 - MIN);
    await markets.change({ id: '111' }, (file) => withWriters(file, [['old name', T0 - HOUR]]));
    await settings(T0, ['222', 'Test Alt']);
    expect([T0 - 2 * HOUR, T0 - HOUR, T0 - HOUR + 1].map((at) => names.nameOf(shot('Old Name', at)).isOld)).toEqual([true, true, false]);
  });

  it('is told by an account that holds the skills of this very file', async () => {
    await stored('111', 'New Name', MAIN, T0 - HOUR);
    await settings(T0, ['222', 'Test Alt']);
    expect([T0 - HOUR, T0 - HOUR + 1].map((at) => names.nameOf(shot('Old Name', at)).isOld)).toEqual([true, false]);
  });

  // The settings were saved later and do not have the name. That alone says nothing.
  it('is none for a player without a profile in the settings: the last file still counts', async () => {
    await stored('111', 'Test Main', MAIN, T0 - HOUR);
    await stored('rsn:by name', 'By Name', ALT, T0 - 2 * HOUR);
    await settings(T0, ['222', 'Test Alt']);
    expect(names.nameOf(shot('Test Main', T0 - HOUR))).toMatchObject({ ids: ['111'], isSure: false, isOld: false, hasRival: false });
    expect(names.nameOf(shot('By Name', T0 - 2 * HOUR, ALT))).toMatchObject({ ids: ['rsn:by name'], isSure: false, isOld: false, hasRival: false });
    expect(names.nameOf(shot('Never Seen', T0 - 3 * HOUR))).toMatchObject({ ids: ['rsn:never seen'], isOld: false, hasRival: false });
  });

  it('is none where a profile without a number has it', async () => {
    await stored('111', 'Old Name');
    await settings(T0, ['111', 'New Name'], [null, 'Old Name']);
    expect(names.nameOf(shot('Old Name', T0 - HOUR))).toMatchObject({ ids: ['rsn:old name'], isOld: false });
  });

  it('is none where another number in the store has it by now, unless the file is of the one before', async () => {
    await stored('111', 'Old Name', MAIN, T0 - DAY);
    await remember('111', MAIN);
    await saved(T0 - HOUR, ['111', 'New Name'], ['333', 'Old Name']);
    await settings(T0, ['111', 'New Name']);
    expect(names.nameOf(shot('Old Name', T0 - MIN, ALT))).toMatchObject({ ids: ['333'], isOld: false });
    expect(names.nameOf(shot('Old Name', T0 - DAY))).toMatchObject({ ids: ['333'], isOld: true });
  });

  it('is none for the account the player said it is of', async () => {
    await stored('111', 'Old Name', MAIN, T0 - DAY);
    await stored('rsn:old name', 'Old Name', ALT, T0 - HOUR);
    await settings(T0, ['111', 'New Name']);
    expect(names.nameOf(shot('Old Name', T0 - HOUR, ALT)).isOld).toBe(true);
    await vouch('rsn:old name', 'old name', T0 - MIN);
    expect(names.nameOf(shot('Old Name', T0 - HOUR, ALT))).toMatchObject({ ids: ['rsn:old name'], isOld: false, word: 'rsn:old name' });
    // A word for the account that had the name does not make the file somebody else's.
    await markets.change({ id: 'rsn:old name' }, (file) => withoutWord(file, 'old name'));
    await vouch('111', 'old name', T0 - MIN);
    expect(names.nameOf(shot('Old Name', T0 - HOUR, ALT)).isOld).toBe(true);
  });

  it('is held, not refused, while the settings are not there to say it', async () => {
    await saved(T0 - DAY, ['111', 'Old Name']);
    await take(shot('Old Name', T0 - HOUR));
    await saved(T0, ['111', 'New Name']);
    await restart();
    expect(names.nameOf(shot('Old Name', T0 - HOUR))).toMatchObject({ ids: ['rsn:old name'], isOld: false, hasRival: true });
  });

  it('is held too where its last file is of later than anybody noted, until the settings or the player say whose it is', async () => {
    await saved(T0 - DAY, ['111', 'Old Name']);
    await take(shot('Old Name', T0 - HOUR));
    await saved(T0, ['111', 'New Name']);
    // Written while GearScape was closed.
    const unseen = shot('Old Name', T0 - 30 * MIN, more(MAIN));
    const held = { ids: ['rsn:old name'], isOld: false, hasRival: true };
    // Not read, not there, and there without a word of 111.
    for (const look of [async () => {}, () => settings(null), () => settings(T0 + MIN, ['222', 'Test Alt'])]) {
      await restart();
      await look();
      expect(names.nameOf(unseen)).toMatchObject(held);
      expect(names.nameOf(shot('Never Seen', T0))).toMatchObject({ ids: ['rsn:never seen'], hasRival: false });
    }
    // The store has no account by this name, since nothing was taken for it. The word counts all the same.
    await vouch('rsn:old name', 'old name', T0 + MIN);
    expect(names.nameOf(unseen)).toMatchObject({ ...held, hasRival: false, word: 'rsn:old name' });
    await markets.change({ id: 'rsn:old name' }, (file) => withoutWord(file, 'old name'));
    expect(names.nameOf(unseen)).toMatchObject(held);
    await settings(T0 + 2 * MIN, ['111', 'New Name']);
    expect(names.nameOf(unseen)).toMatchObject(OLD);
  });
});

describe('a main who changed the name', () => {
  it('is not kept waiting, and is one with the account of the number once the settings say so', async () => {
    await saved(T0 - DAY, ['111', 'Old Name']);
    await take(shot('Old Name', T0 - HOUR));
    // The new name is not in the settings yet.
    const said = await take(shot('New Name', T0, more(MAIN)));
    expect(said).toMatchObject({ ids: ['rsn:new name'], isSure: false, isOld: false, hasRival: false });
    clock = T0 + 5 * MIN;
    await settings(T0 + MIN, ['111', 'New Name']);
    expect(names.mayJoin('111', 'rsn:new name')).toBe(true);
    await store.apply(profiles([['111', 'New Name']])[0].partial);
    await markets.know(store.get('111'));
    expect(store.list().map(({ id }) => id)).toEqual(['111']);
    expect(markets.held('111').save).toEqual(saveOf(more(MAIN), T0));
    // Nothing of the account by name is left to speak against it.
    expect(names.nameOf(shot('New Name', T0, more(MAIN)))).toMatchObject({ ids: ['111'], isSure: true, hasRival: false });
    expect(names.accountOf('New Name')).toEqual({ id: '111', rsn: 'New Name', isSure: true });
    expect(names.nameOf(shot('Old Name', T0 - HOUR)).isOld).toBe(true);
  });
});

describe('another account that may be meant', () => {
  const hasRival = (snapshot) => names.nameOf(snapshot).hasRival;

  beforeEach(async () => {
    clock = T0 + HOUR;
    await stored('111', 'Test Main');
    await stored('222', 'Test Alt', ALT);
    await settings(T0 - MIN, ['111', 'Test Main'], ['222', 'Test Alt']);
  });

  it('is the one whose memory the snapshot goes on from, where that is the nearer one', async () => {
    expect(hasRival(shot('Test Main', T0, more(ALT)))).toBe(true);
    expect(hasRival(shot('Test Alt', T0, more(MAIN)))).toBe(true);
    // The account itself, which has all the other one has too.
    expect(hasRival(shot('Test Main', T0, more(MAIN)))).toBe(false);
    // Nearer to the other, but with one skill lower, or less in all, than that one has.
    expect(hasRival(shot('Test Main', T0, { attack: 3_000_000, magic: 499_999 }))).toBe(false);
    expect(hasRival(shot('Test Main', T0, null, { total: 1_999_999 }))).toBe(false);
    expect(hasRival(shot('Test Main', T0, null, { total: 2_000_000 }))).toBe(true);
    // As near to both: 51M lies 49M from the one and from the other.
    expect(hasRival(shot('Test Main', T0, { attack: 50_000_000, magic: 1_000_000 }))).toBe(false);
    expect(hasRival(shot('Test Main', T0, { attack: 49_999_999, magic: 1_000_000 }))).toBe(true);
    // No experience is nearer to nobody, not even to one who has none.
    expect(hasRival(shot('Test Main', T0, null))).toBe(false);
    await remember('222', { attack: 0, magic: 0 });
    expect(hasRival(shot('Test Main', T0, null))).toBe(false);
  });

  it('is found among the others also where a skill that is stored of one is damaged', async () => {
    const value = { attack: null, magic: { level: 50, xp: 90_000_000, rank: null } };
    await store.apply({ accountId: '222', rsn: 'Test Alt', sections: { skills: { value, at: T0 - HOUR, source: 'exporter' } } });
    expect(hasRival(shot('Test Main', T0, more(MAIN)))).toBe(false);
    expect(hasRival(shot('Test Main', T0, { attack: 1, magic: 90_000_000 }))).toBe(true);
  });

  it('goes by the market file before what the exporter stored', async () => {
    await remember('111', { attack: 2_000_000, magic: 600_000 });
    expect(hasRival(shot('Test Main', T0, { attack: 2_100_000, magic: 700_000 }))).toBe(false);
    await remember('222', { attack: 2_050_000, magic: 650_000 });
    expect(hasRival(shot('Test Main', T0, { attack: 2_100_000, magic: 700_000 }))).toBe(true);
  });

  it('is any that fits and is near where nothing is remembered of the one that is meant', async () => {
    await settings(T0 - MIN, ['333', 'Third One']);
    expect(hasRival(shot('Third One', T0, more(MAIN)))).toBe(true);
    expect(hasRival(shot('Third One', T0, { attack: 1000, magic: 1000 }))).toBe(false);
    // Twice as much as one has is not near any more.
    expect(hasRival(shot('Third One', T0, null, { total: 199_999_999 }))).toBe(true);
    expect(hasRival(shot('Third One', T0, null, { total: 200_000_000 }))).toBe(false);
  });

  it.each([['the main', ['333', '444']], ['the other one', ['444', '333']]])(
    'is none for two that are seen for the first time, %s first',
    async (_label, order) => {
      const [strong, weak] = [{ attack: 900_000_000, magic: 100_000_000 }, { attack: 3000, magic: 1000 }];
      await saved(T0 - HOUR, ['333', 'Third One'], ['444', 'Fourth One']);
      const files = { 333: shot('Third One', T0, strong), 444: shot('Fourth One', T0 + 1, weak) };
      for (const id of order) expect(await take(files[id])).toMatchObject({ ids: [id], isSure: false, hasRival: false });
    },
  );

  it('is none where the name is sure, or where an account by name is meant', async () => {
    expect(hasRival(shot('Test Main', T0 - 2 * MIN, more(ALT)))).toBe(false);
    expect(names.nameOf(shot('Test Main', T0 - 2 * MIN, more(ALT))).isSure).toBe(true);
    expect(hasRival(shot('New Name', T0, more(MAIN)))).toBe(false);
  });

  it('is none of those known by name, whose memory is somebody nobody knows the number of', async () => {
    const near = { attack: 70_000_000, magic: 35_000_000 };
    await stored('rsn:by name', 'By Name', near);
    expect(hasRival(shot('Test Main', T0, more(near)))).toBe(false);
    // Nor is the account by this very name, which stands beside the number.
    await stored('rsn:test main', 'Test Main', near);
    expect(store.list().map(({ id }) => id)).toContain('rsn:test main');
    await settings(T0 - MIN + 1, ['111', 'Test Main'], ['222', 'Test Alt']);
    expect(hasRival(shot('Test Main', T0, more(near)))).toBe(false);
    expect(names.nameOf(shot('Test Main', T0 - 2 * MIN, more(near))).isSure).toBe(true);
    // The same memory of a number is one.
    await stored('333', 'Third One', near);
    expect(hasRival(shot('Test Main', T0, more(near)))).toBe(true);
  });

  it('is the one that wrote the file last, at or after the time the settings were saved', async () => {
    // The memory fits the main, so that only the time can speak against it.
    const next = shot('Test Main', T0 + 10 * MIN, more(MAIN));
    const wrote = (id, at) => markets.change({ id }, (file) => withWriters(file, [['test main', at]]));
    await wrote('222', T0 - MIN - 1);
    expect(hasRival(next)).toBe(false);
    await wrote('222', T0 - MIN);
    expect(hasRival(next)).toBe(true);
    // The main has written it since.
    await wrote('111', T0);
    expect(hasRival(next)).toBe(false);
    await wrote('222', T0);
    expect(hasRival(next)).toBe(true);
  });

  it('is the one that wrote the file last where nobody knows when the settings were saved', async () => {
    await markets.change({ id: '222' }, (file) => withWriters(file, [['test main', T0 - DAY / 2]]));
    await settings(NaN, ['111', 'Test Main'], ['222', 'Test Alt']);
    expect(hasRival(shot('Test Main', T0, more(MAIN)))).toBe(true);
    await markets.change({ id: '111' }, (file) => withWriters(file, [['test main', T0 - HOUR]]));
    expect(hasRival(shot('Test Main', T0, more(MAIN)))).toBe(false);
  });

  it('is not the one before, where the store has skills from a later file of the name', async () => {
    // As it is after two were swapped, the app was closed before RuneLite saved again, and its settings are gone.
    await markets.change({ id: '222' }, (file) => withWriters(file, [['test main', T0 - 2 * DAY]]));
    await restart();
    expect(hasRival(shot('Test Main', T0, more(MAIN)))).toBe(false);
    await markets.change({ id: '222' }, (file) => withWriters(file, [['test main', T0 - DAY + 1]]));
    expect(hasRival(shot('Test Main', T0, more(MAIN)))).toBe(true);
  });

  it('is the one that holds the skills of this very file', async () => {
    await stored('222', 'Test Alt', more(ALT), T0 + 5);
    expect(hasRival(shot('Test Main', T0 + 5, more(MAIN)))).toBe(true);
    expect(hasRival(shot('Test Main', T0 + 6, more(MAIN)))).toBe(false);
  });
});

describe('the word of the player', () => {
  const TWO = [['111', 'Test Main'], ['222', 'Test Main']];
  const next = (at = T0, skills = more(MAIN)) => shot('Test Main', at, skills);

  beforeEach(async () => {
    clock = T0 + HOUR;
    await remember('111', MAIN);
    await saved(T0 - HOUR, ...TWO);
  });

  it('settles which of two is meant, and is there after a restart', async () => {
    expect(names.nameOf(next())).toMatchObject({ ids: ['111', '222'], word: null, wordIn: null, isWordOver: false });
    expect(names.accountOf('Test Main')).toBeNull();
    await vouch('111', 'test main', T0 - MIN);
    const settled = { ids: ['111'], isSure: false, isOld: false, hasRival: false, word: '111', wordIn: '111', isWordOver: false };
    expect(names.nameOf(next())).toMatchObject(settled);
    expect(names.accountOf('Test Main')).toMatchObject({ id: '111', isSure: false });
    await restart();
    // Also from what the store has, before the settings are read.
    expect(names.nameOf(next())).toMatchObject(settled);
    await settings(T0 - HOUR, ...TWO);
    expect(names.nameOf(next())).toMatchObject(settled);
    // It is about this name and no other.
    expect(names.nameOf(shot('Test Alt', T0)).word).toBeNull();
  });

  it('makes nothing sure, whenever the settings were saved', async () => {
    await vouch('111', 'test main', T0 - MIN);
    await settings(T0 + 30 * MIN, ...TWO);
    expect(names.nameOf(next())).toMatchObject({ ids: ['111'], isSure: false, word: '111' });
  });

  it('is the later one of two', async () => {
    await vouch('111', 'test main', T0 - 2 * MIN);
    await vouch('222', 'test main', T0 - MIN);
    expect(names.nameOf(next(T0, more(ALT)))).toMatchObject({ ids: ['222'], word: '222' });
    await vouch('111', 'test main', T0 - 30 * SEC);
    expect(names.nameOf(next())).toMatchObject({ ids: ['111'], word: '111' });
  });

  it('settles nothing for an account that is not one of the two', async () => {
    await stored('333', 'Third One', ALT);
    await vouch('333', 'test main', T0 - MIN);
    expect(names.nameOf(next())).toMatchObject({ ids: ['111', '222'], word: '333' });
  });

  it('lets no other account in whose memory fits better, and is over then', async () => {
    await vouch('111', 'test main', T0 - MIN);
    // The other one is not known yet, and has less in every skill. That is told by the experience.
    expect(names.nameOf(next(T0, ALT))).toMatchObject({ ids: ['111'], hasRival: false, word: '111', isWordOver: false });
    // It has more in every skill, and is known.
    const strong = { attack: 70_000_000, magic: 60_000_000 };
    await remember('222', strong);
    const over = names.nameOf(next(T0, more(strong)));
    expect(over).toMatchObject({ ids: ['111', '222'], isSure: false, word: null, wordIn: '111', isWordOver: true });
    // The account it was given for is still let in.
    expect(names.nameOf(next())).toMatchObject({ ids: ['111'], word: '111' });
    // What the answer said is written, and the word is gone, also after a restart.
    await markets.change({ id: over.wordIn }, (file) => withoutWord(file, over.name));
    await restart();
    await settings(T0 - HOUR, ...TWO);
    expect(names.nameOf(next())).toMatchObject({ ids: ['111', '222'], word: null, wordIn: null, isWordOver: false });
  });

  it('does not help against another memory where one number is meant either', async () => {
    await settings(T0 - HOUR, ['111', 'Test Main'], ['222', 'Test Alt']);
    await remember('222', ALT);
    await vouch('111', 'test main', T0 - MIN);
    expect(names.nameOf(next(T0, more(ALT)))).toMatchObject({ ids: ['111'], hasRival: true, word: null, wordIn: '111', isWordOver: true });
    expect(names.nameOf(next())).toMatchObject({ ids: ['111'], hasRival: false, word: '111', isWordOver: false });
    // Nor against an older file of the other one, which had the name. That does not speak against the word, so it stays.
    const older = next(T0, { attack: 1_400_000, magic: 500_000 });
    expect(names.nameOf(older)).toMatchObject({ ids: ['111'], hasRival: true, word: '111', isWordOver: false });
  });

  it('goes before the memories of others where nothing is remembered of the account it is for', async () => {
    const strong = { attack: 70_000_000, magic: 60_000_000 };
    await settings(T0 - HOUR, ['111', 'New Name'], ['333', 'Test Main']);
    expect(names.nameOf(next(T0, strong))).toMatchObject({ ids: ['333'], hasRival: true, word: null });
    await vouch('333', 'test main', T0 - MIN);
    const stands = { ids: ['333'], isSure: false, hasRival: false, word: '333', isWordOver: false };
    expect(names.nameOf(next(T0, strong))).toMatchObject(stands);
    await settings(T0 - HOUR, ['111', 'Test Main'], ['333', 'Test Main']);
    expect(names.nameOf(next(T0, strong))).toMatchObject(stands);
    // From then on it has a memory of its own, and the word goes no further than that.
    await remember('333', strong);
    expect(names.nameOf(next(T0, more(strong)))).toMatchObject(stands);
    expect(names.nameOf(next())).toMatchObject({ ids: ['111', '333'], word: null, wordIn: '333', isWordOver: true });
  });

  it('stands for an account by name, though a number has the nearer memory: it can be the same character', async () => {
    await stored('rsn:new name', 'New Name', ALT);
    await vouch('rsn:new name', 'new name', T0 - MIN);
    expect(names.nameOf(shot('New Name', T0, more(MAIN)))).toMatchObject({
      ids: ['rsn:new name'], hasRival: false, word: 'rsn:new name', isWordOver: false,
    });
  });

  it('does not help against another account that wrote the file last', async () => {
    await vouch('111', 'test main', T0 - MIN);
    await markets.change({ id: '222' }, (file) => withWriters(file, [['test main', T0 - 2 * MIN]]));
    expect(names.nameOf(next())).toMatchObject({ ids: ['111'], hasRival: true, word: '111', isWordOver: false });
  });

  describe('and settings that give the name to exactly one other number', () => {
    const ONE = [['222', 'Test Main'], ['111', 'New Name']];
    const OVER = { ids: ['222'], word: null, wordIn: '111', isWordOver: true };
    const STANDS = { ids: ['222'], isSure: false, hasRival: true, word: '111', isWordOver: false };

    beforeEach(() => vouch('111', 'test main', T0));

    it('overrule it once they were saved after a later snapshot', async () => {
      await settings(T0 + 10 * MIN, ...ONE);
      const [vouched, before, later, after] = [T0 - SEC, T0, T0 + MIN, T0 + 10 * MIN].map((at) => names.nameOf(next(at, ALT)));
      // The snapshot the word was given for is not a later one, and the settings are not of after the last.
      for (const said of [vouched, before, after]) expect(said).toMatchObject(STANDS);
      expect(later).toMatchObject({ ...OVER, isSure: true, hasRival: false });
    });

    it('overrule it for every snapshot after that', async () => {
      // The snapshot the word was given for is judged once more, and does not count for a later one.
      names.saw(next(T0, ALT), 'hold');
      names.saw(next(T0 + MIN, ALT), 'hold');
      names.saw(next(T0 + 2 * MIN, ALT), 'hold');
      await settings(T0 + 90 * SEC, ...ONE);
      expect(names.nameOf(next(T0 + 3 * MIN, ALT))).toMatchObject(OVER);
      expect(names.accountOf('Test Main')).toMatchObject({ id: '222' });
      // A word that was given since is a new one.
      await vouch('111', 'test main', T0 + 4 * MIN);
      expect(names.nameOf(next(T0 + 5 * MIN, ALT))).toMatchObject(STANDS);
      // It is overruled in its turn, by what was seen and saved after it.
      names.saw(next(T0 + 5 * MIN, ALT), 'hold');
      names.saw(next(T0 + 6 * MIN, ALT), 'hold');
      await settings(T0 + 5.5 * MIN, ...ONE);
      expect(names.nameOf(next(T0 + 7 * MIN, ALT))).toMatchObject(OVER);
    });

    it('leave it where they were saved before, have no known time, or name the same account or two', async () => {
      await settings(T0 - MIN, ...ONE);
      expect(names.nameOf(next(T0 + MIN, ALT))).toMatchObject(STANDS);
      await settings(NaN, ...ONE);
      expect(names.nameOf(next(T0 + MIN, ALT))).toMatchObject(STANDS);
      await settings(T0 + 10 * MIN, ...TWO);
      expect(names.nameOf(next(T0 + MIN))).toMatchObject({ ids: ['111'], word: '111', isWordOver: false });
      await settings(T0 + 10 * MIN, ['111', 'Test Main']);
      expect(names.nameOf(next(T0 + MIN))).toMatchObject({ ids: ['111'], isSure: true, word: '111', isWordOver: false });
    });
  });
});

describe('who wrote the file of a name last', () => {
  const marketFiles = () => fs.readdir(path.join(dir, 'market')).catch(() => []);
  const onDisk = async (id) => JSON.parse(await fs.readFile(path.join(dir, 'market', `${id}.json`), 'utf8'));

  it('is laid down before the accounts of the settings are applied, in the market file alone and nothing else in it', async () => {
    await stored('111', 'Old Name', MAIN, T0 - DAY);
    await remember('111', MAIN);
    const before = markets.held('111');
    await saved(T0, ['111', 'New Name']);
    expect(markets.held('111')).toEqual({
      ...before,
      names: { 'old name': { last: T0 - DAY, word: null, apart: false }, 'new name': { last: null, word: null, apart: false } },
    });
    expect((await onDisk('111')).names).toEqual(namesOf('111'));

    // The skills are still those of the old name's file, and the new name's was not written yet.
    await restart();
    await saved(T0 + 1, ['111', 'New Name']);
    expect(namesOf('111')).toEqual({
      'old name': { last: T0 - DAY, word: null, apart: false }, 'new name': { last: null, word: null, apart: false },
    });
    await take(shot('New Name', T0 + 2, more(MAIN)));
    await saved(T0 + 3, ['111', 'New Name']);
    expect(namesOf('111')['new name'].last).toBe(T0 + 2);
    expect(cleanMarket(markets.held('111'))).toEqual({ value: markets.held('111'), dropped: 0 });
  });

  it('is on disk with the settings that bring a new name, though the time only grew', async () => {
    await saved(T0 - DAY, ['111', 'Old Name']);
    await take(shot('Old Name', T0 - 2 * MIN));
    await settings(T0 - MIN, ['111', 'Old Name']);
    await take(shot('Old Name', T0, more(MAIN)));
    expect((await onDisk('111')).names['old name'].last).toBe(T0 - 2 * MIN);
    await saved(T0 + MIN, ['111', 'New Name']);
    // As it is where the app ends from here on without being closed.
    expect((await onDisk('111')).names['old name'].last).toBe(T0);
  });

  it('gives nobody a file because the app started', async () => {
    await stored('111', 'Test Main');
    await stored('rsn:by name', 'By Name', ALT);
    await saved(T0, ['111', 'Test Main'], ['222', 'Test Alt']);
    await saved(T0 + 1, ['111', 'New Name'], ['222', 'Test Alt']);
    markets.close();
    expect(await marketFiles()).toEqual([]);
  });

  it('is told with the name where there is no file to write it into', async () => {
    await stored('111', 'Old Name', MAIN, T0 - DAY);
    await saved(T0, ['111', 'New Name']);
    expect(names.nameOf(shot('New Name', T0)).wrote).toEqual([['old name', T0 - DAY], ['new name', null]]);
    // The skills are still those of the old name's file.
    await saved(T0 + 1, ['111', 'New Name']);
    expect(names.nameOf(shot('New Name', T0)).wrote).toEqual([['old name', T0 - DAY], ['new name', null]]);
    await settings(T0 + 2, ['111', 'New Name'], ['222', 'New Name']);
    expect(names.nameOf(shot('New Name', T0)).wrote).toEqual([]);
  });

  it('is written for an account that was judged, whatever the judge said', async () => {
    await stored('111', 'Test Main');
    await stored('222', 'Test Alt', ALT);
    names.saw(shot('Test Main', T0 - MIN), 'hold');
    await settings(T0, ['111', 'Test Main'], ['222', 'Test Alt']);
    expect(await marketFiles()).toEqual(['111.json']);
    expect(namesOf('111')).toEqual({ 'test main': { last: T0 - DAY, word: null, apart: false } });
  });

  it('is not written for the owner of an old name, or for one of two', async () => {
    await stored('111', 'Test Main', MAIN, T0 - DAY);
    await stored('222', 'Test Main', ALT, T0 - DAY + 1);
    names.saw(shot('Test Main', T0 - MIN), 'hold');
    await settings(T0, ['111', 'New Name'], ['222', 'Test Alt']);
    names.saw(shot('Test Main', T0 - MIN), 'refuse');
    // A third account has the name in the store by now, and the file is that of the first one.
    await store.apply({ accountId: '111', rsn: 'New Name' });
    await store.apply({ accountId: '222', rsn: 'Test Alt' });
    await stored('333', 'Test Main', ALT, T0 - MIN);
    expect(names.nameOf(shot('Test Main', T0 - DAY))).toMatchObject({ ids: ['333'], isOld: true });
    names.saw(shot('Test Main', T0 - DAY), 'refuse');
    await settings(T0 + 1, ['111', 'New Name'], ['222', 'Test Alt']);
    expect(await marketFiles()).toEqual([]);
  });

  it('is not written again with the same settings, nor by any other answer', async () => {
    await stored('111', 'Test Main');
    await remember('111', MAIN);
    await settings(T0, ['111', 'Test Main']);
    const [change, apply] = [vi.spyOn(markets, 'change'), vi.spyOn(store, 'apply')];
    const files = JSON.stringify(markets.held('111'));
    await settings(T0, ['111', 'Test Main']);
    await settings(null);
    names.nameOf(shot('Test Main', T0));
    names.saw(shot('Test Main', T0), 'take');
    names.accountOf('Test Main');
    names.mayJoin('111', 'rsn:test main');
    names.sittingOf('Test Main');
    expect(change).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
    expect(JSON.stringify(markets.held('111'))).toBe(files);
  });

  it('knows a snapshot that was taken, also one without skills, and forgets no later time', async () => {
    await saved(T0 - DAY, ['111', 'Test Main']);
    await remember('111', MAIN);
    names.saw(shot('Test Main', T0 - HOUR, null), 'take');
    await settings(T0 - MIN, ['111', 'Test Main']);
    expect(namesOf('111')['test main'].last).toBe(T0 - HOUR);
    names.saw(shot('Test Main', T0 - 2 * HOUR), 'take');
    names.saw(shot('Test Main', T0 - 30 * MIN), 'hold');
    names.saw(shot('Test Main', T0 - 20 * MIN), 'refuse');
    await settings(T0, ['111', 'Test Main']);
    expect(namesOf('111')['test main'].last).toBe(T0 - HOUR);
  });

  it('is a time that the market file can hold, or none', async () => {
    await stored('111', 'Test Main', MAIN, T0 - 0.5);
    await stored('222', 'Test Alt', ALT, 8e15);
    await stored('333', 'Third One', ALT, T0 - DAY, 'hiscores');
    for (const id of ['111', '222', '333']) await remember(id, MAIN);
    await settings(T0, ['111', 'Test Main']);
    expect(['111', '222', '333'].map((id) => Object.values(namesOf(id)))).toEqual(Array(3).fill([{ last: null, word: null, apart: false }]));
    expect(cleanMarket(markets.held('222')).dropped).toBe(0);
    // Nor can it hold a name of which nothing is left.
    await stored('444', '__');
    await remember('444', ALT);
    await settings(T0 + 1, ['111', 'Test Main']);
    expect(namesOf('444')).toEqual({});
    // Also where nothing is remembered of the account, and its next name is told.
    await stored('555', '__', {});
    await settings(T0 + 2, ['111', 'Test Main'], ['555', 'Fifth One']);
    expect(names.nameOf(shot('Fifth One', T0)).wrote).toEqual([['fifth one', null]]);
  });

  it('writes nothing under a name whose account went into that of its number', async () => {
    await take(shot('Test Main', T0 - HOUR));
    expect(store.list().map(({ id }) => id)).toEqual(['rsn:test main']);
    await saved(T0 - MIN, ['111', 'Test Main']);
    // Nothing is known of the number yet, so the two stand beside each other until a snapshot of it is taken.
    expect(store.list().map(({ id }) => id).sort()).toEqual(['111', 'rsn:test main']);
    await take(shot('Test Main', T0, more(MAIN)));
    await settings(T0, ['111', 'Test Main']);
    await store.apply(profiles([['111', 'Test Main']])[0].partial);
    await markets.know(store.get('111'));
    await settings(T0 + SEC, ['111', 'Test Main']);
    expect(store.list().map(({ id }) => id)).toEqual(['111']);
    expect((await marketFiles()).filter((name) => name.startsWith('rsn'))).toEqual([]);
    expect(namesOf('111')['test main'].last).toBe(T0);
  });

  it('goes on for the other accounts where one file cannot be read, and is tried again', async () => {
    await stored('111', 'Test Main');
    await stored('222', 'Test Alt', ALT);
    await fs.mkdir(path.join(dir, 'market'), { recursive: true });
    await fs.writeFile(path.join(dir, 'market', '111.json'), JSON.stringify({ version: 2, accountId: '111' }));
    await restart();
    await remember('222', ALT);
    names.saw(shot('Test Main', T0), 'hold');
    expect(await settings(T0, ['111', 'Test Main'], ['222', 'Test Alt'])).toBe(true);
    expect(namesOf('222')['test alt'].last).toBe(T0 - DAY);
    expect(await onDisk('111')).toEqual({ version: 2, accountId: '111' });
    // The version that wrote it is there again, or this one can read it.
    await fs.writeFile(path.join(dir, 'market', '111.json'), JSON.stringify({ version: 1, accountId: '111', ...emptyMarket() }));
    await restart();
    names.saw(shot('Test Main', T0), 'hold');
    await settings(T0, ['111', 'Test Main'], ['222', 'Test Alt']);
    expect(namesOf('111')).toEqual({ 'test main': { last: T0 - DAY, word: null, apart: false } });
    expect((await onDisk('111')).names).toEqual(namesOf('111'));
  });

  it.each([
    ['', async () => {}],
    [', and where somebody else has read it before', () => markets.know({ id: '111' })],
  ])('is written once the file can be read again, also with the same settings, and is there after a restart%s', async (_label, step) => {
    await saved(T0 - DAY, ['111', 'Test Main'], ['222', 'Test Alt']);
    await take(shot('Test Main', T0 - 2 * HOUR));
    const unlock = await lock('111');
    const list = [['111', 'New Name'], ['222', 'Test Alt']];
    names.saw(shot('Test Main', T0 - HOUR, more(MAIN)), 'take');
    expect(await settings(T0, ...list)).toBe(true);
    expect(await settings(T0, ...list)).toBe(false);
    expect(namesOf('111')).toEqual({});
    await unlock();
    await step();
    expect(await settings(T0, ...list)).toBe(true);
    const written = { 'test main': { last: T0 - HOUR, word: null, apart: false }, 'new name': { last: null, word: null, apart: false } };
    expect(namesOf('111')).toEqual(written);
    expect((await onDisk('111')).names).toEqual(written);
    expect(await settings(T0, ...list)).toBe(false);
    await restart();
    expect(namesOf('111')).toEqual(written);
  });
});

describe('a market file that cannot be read', () => {
  const swapped = [['111', 'Test Alt'], ['222', 'Test Main']];

  it('leaves a name unsure that its number may have had before', async () => {
    await saved(T0 - DAY, ['111', 'Test Main'], ['222', 'Test Alt']);
    await take(shot('Test Main', T0 - 2 * HOUR));
    await take(shot('Test Alt', T0 - HOUR, ALT));
    await saved(T0, ...swapped);
    clock = T0 + HOUR;
    const unlock = await lock('111');
    // By the store the account never had the name.
    await settings(T0 + 30 * MIN, ...swapped);
    expect(markets.isLoaded('111')).toBe(false);
    const next = shot('Test Main', T0 + SEC, more(ALT));
    const held = { ids: ['222'], isSure: false, isOld: false, hasRival: true };
    expect(names.nameOf(next)).toMatchObject(held);
    expect(names.nameOf(shot('Test Main', T0 - 2 * HOUR))).toMatchObject(held);
    // It is not known to be another one's, so the player can settle it.
    await vouch('222', 'test main', T0 + SEC);
    expect(names.nameOf(next)).toMatchObject({ ...held, hasRival: false, word: '222' });
    await markets.change({ id: '222' }, (file) => withoutWord(file, 'test main'));

    await unlock();
    expect(await settings(T0 + 30 * MIN, ...swapped)).toBe(true);
    expect(names.nameOf(next)).toMatchObject({ ids: ['222'], isSure: true, hasRival: false });
    expect(names.nameOf(shot('Test Main', T0 - 2 * HOUR))).toMatchObject(held);
  });

  it('does not keep the others waiting who wrote under their name before', async () => {
    await saved(T0 - DAY, ['111', 'Test Main'], ['222', 'Test Alt']);
    await take(shot('Test Main', T0 - 2 * HOUR));
    await take(shot('Test Alt', T0 - HOUR, ALT));
    clock = T0 + HOUR;
    await lock('222');
    await settings(T0 + 30 * MIN, ['111', 'Test Main'], ['222', 'Test Alt']);
    expect(names.nameOf(shot('Test Main', T0, more(MAIN)))).toMatchObject({ ids: ['111'], isSure: true, hasRival: false });
    expect(names.nameOf(shot('Test Main', T0 + 50 * MIN, more(MAIN)))).toMatchObject({ ids: ['111'], isSure: false, hasRival: false });
    // Its own file is none that could speak against it.
    expect(names.nameOf(shot('Test Alt', T0, more(ALT)))).toMatchObject({ ids: ['222'], isSure: true, hasRival: false });
  });

  it('makes no new account of an old name that its number had', async () => {
    await saved(T0 - DAY, ['111', 'Old Name']);
    const last = shot('Old Name', T0 - HOUR);
    await take(last);
    await saved(T0, ['111', 'New Name']);
    await take(shot('New Name', T0 + SEC, more(MAIN)));
    clock = T0 + HOUR;
    const unlock = await lock('111');
    await settings(T0, ['111', 'New Name']);
    expect(names.nameOf(last)).toMatchObject({ ids: ['rsn:old name'], isOld: false, hasRival: true });
    // One that is known by name goes on.
    await stored('rsn:by name', 'By Name', ALT, T0);
    expect(names.nameOf(shot('By Name', T0 + 2 * SEC, more(ALT)))).toMatchObject({ ids: ['rsn:by name'], hasRival: false });
    await unlock();
    expect(await settings(T0, ['111', 'New Name'])).toBe(true);
    expect(names.nameOf(last)).toMatchObject({ ids: ['rsn:old name'], isOld: true });
  });

  it.each([
    ['the settings give the name to', [T0 + 30 * MIN, ['111', 'Test Main']]],
    ['the store has under it', [null]],
  ])('keeps the name of its account waiting for the number %s, so that what speaks against the two is not lost', async (_label, given) => {
    const less = { attack: 59_000_000, magic: 41_000_000 };
    for (const [id, skills] of [['rsn:test main', MAIN], ['111', less]]) {
      await stored(id, 'Test Main', skills);
      await remember(id, skills);
    }
    expect(store.list().map(({ id }) => id).sort()).toEqual(['111', 'rsn:test main']);
    clock = T0 + HOUR;
    const unlock = await lock('rsn:test main');
    await settings(...given);
    const next = shot('Test Main', T0, { attack: 70_000_000, magic: 50_000_000 });
    expect(names.nameOf(next)).toMatchObject({ ids: ['111'], isSure: false, hasRival: true, isApart: false });
    await unlock();
    expect(await settings(...given)).toBe(true);
    await settings(T0 + 30 * MIN, ['111', 'Test Main']);
    expect(await take(next)).toMatchObject({ ids: ['111'], isSure: true, hasRival: false, isApart: true });
    expect(names.mayJoin('111', 'rsn:test main')).toBe(false);
  });

  it('changes nothing for a number whose own file cannot be read either: what it says stays as it is', async () => {
    for (const id of ['rsn:test main', '111']) {
      await stored(id, 'Test Main');
      await remember(id, MAIN);
    }
    clock = T0 + HOUR;
    await lock('111');
    await lock('rsn:test main');
    await settings(T0 + 30 * MIN, ['111', 'Test Main']);
    expect(['111', 'rsn:test main'].map((id) => markets.isLoaded(id))).toEqual([false, false]);
    expect(names.nameOf(shot('Test Main', T0, more(MAIN)))).toMatchObject({ ids: ['111'], isSure: true, hasRival: false });
  });

  it('says nothing of a number where it is of an account by another name', async () => {
    await stored('rsn:by name', 'By Name', ALT);
    await remember('rsn:by name', ALT);
    clock = T0 + HOUR;
    await lock('rsn:by name');
    await settings(T0 + 30 * MIN, ['333', 'Third One']);
    expect(store.list().map(({ id }) => id)).toEqual(['rsn:by name']);
    expect(markets.isLoaded('rsn:by name')).toBe(false);
    expect(names.nameOf(shot('Third One', T0))).toMatchObject({ ids: ['333'], isSure: true, hasRival: false });
  });

  it('is read for every number of the settings, also for one that the store does not have', async () => {
    await markets.change({ id: '444' }, (file) => ({ ...withWriters(file, [['test main', T0 - HOUR]]), save: saveOf(MAIN), isSaveSeen: true }));
    await restart();
    expect(markets.isLoaded('444')).toBe(false);
    clock = T0 + HOUR;
    expect(await settings(T0, ['444', 'Fourth One'], ['222', 'Test Main'])).toBe(true);
    expect(names.nameOf(shot('Test Main', T0 - HOUR))).toMatchObject({ ids: ['222'], isSure: false, hasRival: true });
    expect(names.nameOf(shot('Test Main', T0 - HOUR + 1, ALT))).toMatchObject({ ids: ['222'], isSure: true, hasRival: false });
  });
});

describe('whether an account by name and one by number are one', () => {
  const NAMED = 'rsn:test main';
  const [SIXTY, LESS, GROWN] = [[60, 40], [59, 41], [70, 50]].map(([a, m]) => ({ attack: a * 1e6, magic: m * 1e6 }));
  const mayJoin = () => names.mayJoin('111', NAMED);
  const period = (market) => ({
    id: 'p1', market, life: 1, from: { after: null, by: T0 - DAY }, to: null, basis: 'seen', last: T0 - DAY, watchedAt: null,
  });

  beforeEach(async () => {
    await remember(NAMED, SIXTY);
    await remember('111', SIXTY);
    await stored(NAMED, 'Test Main', SIXTY);
    await stored('111', 'Old Name', SIXTY);
  });

  // What the judge remembers of an account after a snapshot of that time.
  const known = (id, skills, at) => markets.change({ id }, (file) => ({ ...file, save: saveOf(skills, at), isSaveSeen: true, judgedAt: at }));

  it('is yes where the settings give the name to this number alone and their experience fits', async () => {
    await settings(T0 - HOUR, ['111', 'Test Main'], ['222', 'Test Alt']);
    expect(mayJoin()).toBe(true);
    // Settings without a known time say who has the name too.
    await settings(NaN, ['111', 'Test Main']);
    expect(mayJoin()).toBe(true);
    // The one that was seen later has more, whichever of the two it is.
    await known(NAMED, SIXTY, T0 - DAY);
    await known('111', GROWN, T0 - HOUR);
    expect(mayJoin()).toBe(true);
    await known(NAMED, SIXTY, T0 - 2 * HOUR);
    expect(mayJoin()).toBe(true);
    await known(NAMED, { attack: 80_000_000, magic: 50_000_000 }, T0 - MIN);
    expect(mayJoin()).toBe(true);
  });

  // The settings give the name to the number. That alone says nothing of who had it before.
  it('is not yes by the name alone, where nothing is known of what one of them was like', async () => {
    await settings(T0 - HOUR, ['111', 'Test Main']);
    await markets.change({ id: '111' }, () => emptyMarket());
    await store.dropSource('111', 'exporter');
    expect(mayJoin()).toBe(false);
    await known('111', SIXTY, T0);
    expect(mayJoin()).toBe(true);
    await markets.change({ id: NAMED }, () => emptyMarket());
    await store.dropSource(NAMED, 'exporter');
    expect(mayJoin()).toBe(false);
  });

  it.each([
    ['a new character under the name of a main', SIXTY, T0 - DAY, { attack: 59_000_000, magic: 39_000_000 }, T0 - HOUR],
    ['the same within one day', SIXTY, T0 - 2 * HOUR, { attack: 59_000_000, magic: 39_000_000 }, T0 - HOUR],
    ['a main under the name of a small character', ALT, T0 - DAY, MAIN, T0 - HOUR],
    ['one that has twice as much', { attack: 30_000_000, magic: 20_000_000 }, T0 - DAY, SIXTY, T0 - HOUR],
    ['one skill alone to go by', { attack: 60_000_000 }, T0 - DAY, SIXTY, T0 - HOUR],
    ['no skill at all', { attack: 0, magic: 0 }, T0 - DAY, { attack: 0, magic: 0 }, T0 - HOUR],
  ])('is no with %s', async (_label, before, then, skills, at) => {
    await known(NAMED, before, then);
    await known('111', skills, at);
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(false);
  });

  it('is no where the two are of one day and nobody knows which of them was later', async () => {
    await known(NAMED, SIXTY, T0 - HOUR);
    await remember('111', GROWN);
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(false);
  });

  // An account that was made by typing a name knows nothing but what the hiscores say of it.
  describe('with an account that the hiscores alone know', () => {
    const typed = async (skills, at) => {
      await markets.change({ id: NAMED }, () => emptyMarket());
      await store.dropSource(NAMED, 'exporter');
      const value = Object.fromEntries(Object.entries({ overall: 0, ...skills }).map(([name, xp]) => [name, { level: 50, xp, rank: 1 }]));
      return store.apply({ accountId: NAMED, rsn: 'Test Main', sections: { skills: { value, at, source: 'hiscores' } } });
    };
    beforeEach(async () => {
      await known('111', SIXTY, T0 - HOUR);
      await settings(T0 - HOUR, ['111', 'Test Main']);
    });

    it.each([
      ['they said less before', { attack: 59_000_000, magic: 40_000_000 }, T0 - DAY, true],
      ['they say a little less later, since they hear of a logout alone', { attack: 55_000_000, magic: 35_000_000 }, T0, true],
      ['they say much less later', { attack: 55_000_000, magic: 34_999_999 }, T0, false],
      ['they say more later', { attack: 61_000_000, magic: 40_000_000 }, T0, true],
      ['they said more before', { attack: 61_000_000, magic: 40_000_000 }, T0 - DAY, false],
      ['one skill is higher and another lower', { attack: 61_000_000, magic: 39_000_000 }, T0, false],
      ['they rank no skill', { attack: null, magic: null }, T0, false],
    ])('where %s', async (_label, skills, at, isYes) => {
      await typed(skills, at);
      expect(mayJoin()).toBe(isYes);
    });
  });

  // The hiscores are asked by name, so what they say of the number is what they say of whoever has the name on their list. Held
  // against an account of that name it always fits, also where the number is another character than they list.
  describe('with a number that the hiscores alone know', () => {
    const heard = (id, rsn, skills, at) => {
      const value = Object.fromEntries(Object.entries({ overall: 0, ...skills }).map(([name, xp]) => [name, { level: 50, xp, rank: 1 }]));
      return store.apply({ accountId: id, rsn, sections: { skills: { value, at, source: 'hiscores' } } });
    };
    beforeEach(async () => {
      await markets.change({ id: '111' }, () => emptyMarket());
      await store.dropSource('111', 'exporter');
      await settings(T0 - HOUR, ['111', 'Test Main']);
      await heard('111', 'Test Main', SIXTY, T0);
    });

    it('is not yes, whoever saw the one by name', async () => {
      expect([mayJoin(), names.areApart('111', NAMED)]).toEqual([false, false]);
      await markets.change({ id: NAMED }, () => emptyMarket());
      await store.dropSource(NAMED, 'exporter');
      await heard(NAMED, 'Test Main', SIXTY, T0 - MIN);
      expect([mayJoin(), names.areApart('111', NAMED)]).toEqual([false, false]);
    });

    it('is yes once a snapshot of the number fits, and by the word of the player', async () => {
      await vouch('111', 'test main', T0);
      expect(mayJoin()).toBe(true);
      await markets.change({ id: '111' }, () => emptyMarket());
      expect(mayJoin()).toBe(false);
      await known('111', SIXTY, T0);
      expect(mayJoin()).toBe(true);
    });

    // That they list another character than the one by name was is no proof either: they may list whoever had the name last.
    it('is not two by what they say', async () => {
      await heard('111', 'Test Main', ALT, T0 + MIN);
      expect([mayJoin(), names.areApart('111', NAMED)]).toEqual([false, false]);
    });
  });

  it('is yes by the word of the player where the experience cannot tell, and no where it speaks against it', async () => {
    await settings(T0 - HOUR, ['111', 'Test Main']);
    await markets.change({ id: '111' }, () => emptyMarket());
    await store.dropSource('111', 'exporter');
    expect(mayJoin()).toBe(false);
    await vouch('111', 'test main', T0);
    expect(mayJoin()).toBe(true);
    await known('111', LESS, T0);
    expect(mayJoin()).toBe(false);
    await known('111', { attack: 50_000_000, magic: 40_000_000 }, T0 + DAY);
    expect(mayJoin()).toBe(false);
  });

  // What proved it is gone once the account and the market file under the name are in the number, and there are more files.
  it('stays yes once it was, for whatever else lies under the name, also after a restart', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await markets.know(store.get('111'));
    expect([store.get(NAMED), markets.held(NAMED), namesOf('111')['test main'].joined]).toEqual([null, emptyMarket(), true]);
    expect(mayJoin()).toBe(true);
    await restart();
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(true);
    // RuneLite and its settings are gone. What is left under the name is of the number all the same.
    await names.settings({ savedAt: null, accounts: [] });
    expect(mayJoin()).toBe(true);
    // Somebody else has the name since, and nobody knows what they were like. Nothing of them is joined, now or later.
    await store.apply({ accountId: NAMED, rsn: 'Test Main', sections: {} });
    expect(mayJoin()).toBe(false);
    await settings(T0 - HOUR, ['111', 'Test Main']);
    await store.remove(NAMED);
    expect(mayJoin()).toBe(false);
    expect(namesOf('111')['test main'].joined).toBeUndefined();
  });

  it('goes by what is known of the one by name again where it is there again', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await store.apply({ accountId: NAMED, rsn: 'Test Main', sections: {} });
    await known(NAMED, SIXTY, T0 - DAY);
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect([mayJoin(), namesOf('111')['test main'].joined]).toEqual([true, true]);
    // The player removed it. What is remembered of it stays, and speaks against the two.
    await store.remove(NAMED);
    await markets.change({ id: NAMED }, (file) => ({ ...file, save: saveOf(LESS, T0 + DAY), judgedAt: T0 + DAY }));
    expect(mayJoin()).toBe(false);
  });

  it('is told from two that are known to be two characters', async () => {
    const areApart = () => names.areApart('111', NAMED);
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect([mayJoin(), areApart()]).toEqual([true, false]);
    await known(NAMED, SIXTY, T0 - DAY);
    await known('111', LESS, T0);
    expect([mayJoin(), areApart()]).toEqual([false, true]);
    // The last snapshot showed no experience, so the time is not that of what is remembered: only the day is known.
    await known(NAMED, SIXTY, T0 - DAY);
    await markets.change({ id: '111' }, (file) => ({ ...file, save: saveOf({ attack: 59_000_000, magic: 39_000_000 }, T0 - DAY), judgedAt: T0 }));
    expect([mayJoin(), areApart()]).toEqual([false, false]);
    // Nobody can tell.
    await markets.change({ id: '111' }, () => emptyMarket());
    await store.dropSource('111', 'exporter');
    expect([mayJoin(), areApart()]).toEqual([false, false]);
    await markets.change({ id: '111' }, (file) => withApart(file, 'test main'));
    expect([mayJoin(), areApart()]).toEqual([false, true]);
    expect([names.areApart('111', '222'), names.mayJoin('111', '222'), names.areApart(NAMED, NAMED)]).toEqual([false, false, false]);
  });

  it('is noted by the settings for an account by name that is there, and for no other', async () => {
    await settings(T0 - HOUR, ['111', 'Test Main'], ['222', 'Test Alt']);
    expect(namesOf('111')['test main'].joined).toBe(true);
    expect(namesOf('222')).toEqual({});
    // By the word of the player the two would be one, and there is nothing that could be joined.
    await vouch('222', 'test alt', T0);
    await settings(T0, ['111', 'Test Main'], ['222', 'Test Alt']);
    expect(namesOf('222')['test alt'].joined).toBeUndefined();
    await markets.change({ id: '111' }, (file) => withApart(file, 'test main'));
    expect(mayJoin()).toBe(false);
  });

  it('is no for the moment while the settings do not say so', async () => {
    expect(mayJoin()).toBe(false);
    await settings(null);
    expect(mayJoin()).toBe(false);
    for (const list of [[['222', 'Test Main']], [['111', 'Test Main'], ['222', 'Test Main']], [['111', 'Old Name']], [[null, 'Test Main']]]) {
      await settings(T0 - HOUR, ...list);
      expect(mayJoin()).toBe(false);
      expect(names.nameOf(shot('Test Main', T0)).isApart).toBe(false);
    }
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(true);
  });

  it.each([['111'], ['rsn_test_main']])('is no for the moment while the market file %s cannot be read', async (file) => {
    const target = path.join(dir, 'market', `${file}.json`);
    const text = await fs.readFile(target, 'utf8');
    await fs.writeFile(target, JSON.stringify({ ...JSON.parse(text), version: 2 }));
    await start();
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(false);
    expect(names.nameOf(shot('Test Main', T0)).isApart).toBe(false);
    await fs.writeFile(target, text);
    await start();
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(true);
  });

  it('is asked of a number and a name alone', async () => {
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect([names.mayJoin(NAMED, NAMED), names.mayJoin('111', '222'), names.mayJoin('111', 'rsn:old name')]).toEqual([false, false, false]);
    // A name can be the end of a number.
    await markets.know({ id: '12345678', rsn: '' });
    await settings(T0 - MIN, ['111', '5678']);
    expect(names.mayJoin('111', '12345678')).toBe(false);
  });

  it('is found to be no by the settings alone, and not by a name of the store', async () => {
    await remember('111', LESS);
    await stored('111', 'Test Main', LESS);
    expect(names.nameOf(shot('Test Main', T0, LESS))).toMatchObject({ ids: ['111'], isApart: false });
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(names.nameOf(shot('Test Main', T0, LESS))).toMatchObject({ ids: ['111'], isApart: true });
  });

  it('is kept to be found by the settings where they were not read yet: nothing is taken into the number till then', async () => {
    await remember('111', LESS);
    await stored('111', 'Test Main', LESS, T0 - HOUR);
    // The number has gained since, and the two still do not fit.
    const grown = shot('Test Main', T0, more(LESS));
    expect(names.nameOf(grown)).toMatchObject({ ids: ['111'], isSure: false, hasRival: true, isApart: false });
    await vouch('111', 'test main', T0);
    expect(names.nameOf(grown)).toMatchObject({ ids: ['111'], hasRival: false, word: '111' });
    await markets.change({ id: '111' }, (file) => withoutWord(file, 'test main'));

    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(await take(grown)).toMatchObject({ ids: ['111'], hasRival: false, isApart: true });
    expect(mayJoin()).toBe(false);
    // Written down, it needs no settings any more.
    await restart();
    expect(names.nameOf(shot('Test Main', T0 + SEC, more(LESS, 20_000)))).toMatchObject({ ids: ['111'], hasRival: false });
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(false);
  });

  // The judge writes what the answer says with the next change it makes anyway, here with a snapshot that is taken.
  it('stays no once it was no by what was seen, though the two would fit later', async () => {
    await known(NAMED, SIXTY, T0 - HOUR);
    await remember('111', LESS);
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(false);
    expect(await take(shot('Test Main', T0, GROWN))).toMatchObject({ ids: ['111'], isApart: true });
    expect(namesOf('111')['test main'].apart).toBe(true);
    expect(mayJoin()).toBe(false);
    await restart();
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(false);
    expect(markets.held(NAMED).save.xp).toBe(100e6);

    // The player says that the file is of this account.
    await vouch('111', 'test main', T0 + MIN);
    expect(mayJoin()).toBe(true);
  });

  it('stays no where the file of the name says so', async () => {
    await settings(T0 - HOUR, ['111', 'Test Main']);
    await markets.change({ id: NAMED }, (file) => withApart(file, 'test main'));
    expect(mayJoin()).toBe(false);
  });

  it.each([
    ['of the number', '111', LESS],
    ['of the name', NAMED, LESS],
  ])('is no for the moment by a memory %s that nobody has seen, which can be of a League', async (_label, id, skills) => {
    await known(NAMED, SIXTY, T0 - HOUR);
    await markets.change({ id }, (file) => ({ ...file, save: saveOf(skills), isSaveSeen: false }));
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(false);
    const { isApart } = await take(shot('Test Main', T0, GROWN));
    expect(isApart).toBe(false);
    expect(markets.held('111').names['test main']?.apart ?? false).toBe(false);
    expect(mayJoin()).toBe(true);
  });

  it('goes by the skills the exporter stored where the market file remembers none', async () => {
    await markets.change({ id: '111' }, (file) => ({ ...file, save: null, isSaveSeen: false }));
    await stored('111', 'Old Name', LESS, T0 - HOUR);
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(false);
    expect(names.nameOf(shot('Test Main', T0, GROWN)).isApart).toBe(false);
  });

  it('is no by their markets, and that is for good', async () => {
    await markets.change({ id: '111' }, (file) => ({ ...file, periods: [period('main')] }));
    await markets.change({ id: NAMED }, (file) => ({ ...file, periods: [period('hardcore')] }));
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(false);
    expect(names.nameOf(shot('Test Main', T0, GROWN)).isApart).toBe(true);
    // A word about a save says nothing of a market.
    await vouch('111', 'test main', T0);
    expect(mayJoin()).toBe(false);
  });

  // The market store keeps two files apart by the same rule. Whatever else is kept under the name goes by this answer.
  it('is no for the moment where the one says where it played and the other lost that', async () => {
    await markets.change({ id: '111' }, (file) => ({ ...file, periods: [period('main')] }));
    await markets.change({ id: NAMED }, (file) => ({ ...file, lostAt: T0 - HOUR }));
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(hidesLoss(markets.held('111'), markets.held(NAMED))).toBe(true);
    expect(mayJoin()).toBe(false);
    expect(names.nameOf(shot('Test Main', T0, GROWN)).isApart).toBe(false);
    // The loss under the number hides nothing: its own file is the one that says what is lost.
    await markets.change({ id: NAMED }, () => ({ ...emptyMarket(), periods: [period('main')] }));
    await markets.change({ id: '111' }, () => ({ ...emptyMarket(), lostAt: T0 - HOUR }));
    expect(mayJoin()).toBe(true);
  });

  it('knows no save from before by skills that were stored ahead of the last sight of another one', async () => {
    await markets.change({ id: '111' }, () => ({ ...emptyMarket(), strangeAt: T0 - DAY }));
    await settings(T0 - HOUR, ['111', 'Test Main']);
    expect(mayJoin()).toBe(false);
    await stored('111', 'Old Name', SIXTY, T0 - DAY + 1);
    expect(mayJoin()).toBe(true);
  });

  it('is the answer the market files are joined by', async () => {
    const account = { id: '111', rsn: 'Test Main' };
    await markets.change({ id: NAMED }, (file) => ({ ...file, periods: [period('main')] }));
    await markets.know(account);
    expect(markets.marketOf('111')).toBe('unknown');
    await settings(T0 - HOUR, ['111', 'Test Main']);
    await markets.know(account);
    expect(markets.marketOf('111')).toBe('main');
    // It stays the answer for the others that ask later, and the two are one already.
    expect(mayJoin()).toBe(true);
  });
});

describe('the account of a name alone', () => {
  beforeEach(async () => {
    clock = T0 + HOUR;
    await stored('111', 'Test Main');
  });

  it('is as sure as the newest snapshot of the name, and not before one was seen', async () => {
    await saved(T0 + 5 * MIN, ['111', 'Test Main']);
    const isSure = () => names.accountOf('test_main').isSure;
    expect(names.accountOf('test_main')).toEqual({ id: '111', rsn: 'Test Main', isSure: false });
    names.saw(shot('Test Main', T0), 'take');
    expect(isSure()).toBe(true);
    names.saw(shot('Test Main', T0 + 10 * MIN), 'take');
    expect(isSure()).toBe(false);
    // A refusal by the world says nothing against the name.
    await settings(T0 + 12 * MIN, ['111', 'Test Main']);
    expect(isSure()).toBe(true);
    names.saw(shot('Test Main', T0 + 10 * MIN + SEC), 'refuse');
    expect(isSure()).toBe(true);
  });

  it('is none for an old name once a file of it was seen, and for one that two have', async () => {
    await saved(T0 + 5 * MIN, ['111', 'New Name'], ['222', 'Shared'], ['333', 'Shared']);
    names.saw(shot('Test Main', T0), 'refuse');
    expect(names.accountOf('Test Main')).toBeNull();
    expect(names.accountOf('Shared')).toBeNull();
  });

  it('spells the name as the store does, else as the settings do, else as it was asked', async () => {
    await settings(T0, ['111', 'Test Main'], ['222', 'Test Alt']);
    expect(['test main', 'test alt', 'some BODY'].map((rsn) => names.accountOf(rsn))).toEqual([
      { id: '111', rsn: 'Test Main', isSure: false },
      { id: '222', rsn: 'Test Alt', isSure: false },
      { id: 'rsn:some body', rsn: 'some BODY', isSure: false },
    ]);
    // The store does not know the new name yet.
    await settings(T0, ['111', 'New Name']);
    expect(names.accountOf('new name').rsn).toBe('New Name');
  });

  it.each([[''], [' _ '], [undefined], [null], [7]])('is none for %j', (rsn) => {
    expect(names.accountOf(rsn)).toBeNull();
  });
});

describe('what the judge writes into a market file', () => {
  const file = Object.freeze({ ...emptyMarket(), names: Object.freeze({ x: Object.freeze({ last: 5, word: null, apart: false }) }) });

  it('puts in when a name was written last, and only what is later', () => {
    expect(withWriters(file, [['x', 5]])).toBe(file);
    expect(withWriters(file, [['x', 4]])).toBe(file);
    expect(withWriters(file, [['x', null]])).toBe(file);
    expect(withWriters(file, [])).toBe(file);
    expect(withWriters(file, [['x', 6], ['y', null]])).toEqual({
      ...file, names: { x: { last: 6, word: null, apart: false }, y: { last: null, word: null, apart: false } },
    });
  });

  it('puts in no time that a market file cannot hold, which would cost the whole entry of the name', () => {
    const vouched = withWord(file, 'x', 9);
    for (const at of [6.5, 8e15, -1, NaN, undefined]) {
      expect(withWriters(vouched, [['x', at]])).toBe(vouched);
      const written = withWriters(vouched, [['x', at], ['y', at]]);
      expect(written.names.y).toEqual({ last: null, word: null, apart: false });
      expect(cleanMarket(written)).toEqual({ value: written, dropped: 0 });
    }
  });

  it('puts in the word, which lifts what was found against it, and takes it back', () => {
    const apart = withApart(file, 'x');
    expect(apart.names.x).toEqual({ last: 5, word: null, apart: true });
    expect(withApart(apart, 'x')).toBe(apart);
    const vouched = withWord(apart, 'x', 9);
    expect(vouched.names.x).toEqual({ last: 5, word: 9, apart: false });
    expect(withWord(vouched, 'x', 9)).toBe(vouched);
    expect(withoutWord(vouched, 'x').names.x).toEqual({ last: 5, word: null, apart: false });
    expect(withoutWord(file, 'x')).toBe(file);
    expect(withoutWord(file, 'constructor')).toBe(file);
    expect(withApart(file, 'constructor').names.constructor).toEqual({ last: null, word: null, apart: true });
    expect(file.names).toEqual({ x: { last: 5, word: null, apart: false } });
  });

  it('is two characters by what was seen of both, and by nothing less', () => {
    const seen = (skills, isSaveSeen = true) => ({ ...emptyMarket(), save: saveOf(skills), isSaveSeen });
    const [one, other] = [{ attack: 60, magic: 40 }, { attack: 59, magic: 41 }];
    expect(areTwoCharacters(seen(one), seen(other))).toBe(true);
    expect(areTwoCharacters(seen(one, false), seen(other))).toBe(false);
    expect(areTwoCharacters(seen(one), seen(other, false))).toBe(false);
    expect(areTwoCharacters(seen(one), seen(more(one)))).toBe(false);
    expect(areTwoCharacters(emptyMarket(), seen(other))).toBe(false);
    // Both were seen, and one of them named no skill.
    expect(areTwoCharacters({ ...seen(one), save: { ...saveOf(one), skills: null } }, seen(other))).toBe(false);
  });

  it('is the save of the skills the exporter stored, where it stored any', async () => {
    const { account } = await stored('111', 'Test Main', MAIN, T0);
    expect(storedSave(account)).toEqual(saveOf(MAIN, T0));
    expect(storedSave((await stored('222', 'Test Alt', ALT, T0, 'hiscores')).account)).toBeNull();
    // The first moment of a login shows none.
    expect(storedSave((await stored('333', 'Third One', { attack: 0, magic: 0 }, T0)).account)).toBeNull();
    expect(storedSave(null)).toBeNull();
    // The store asks of a section only that it is there. What is damaged in it is left out.
    const damaged = { attack: null, magic: { level: 50, xp: 500_000, rank: null }, agility: { xp: '7' }, prayer: { xp: -7 }, mining: { xp: 0.5 }, cooking: 7 };
    const given = (value) => store.apply({ accountId: '444', rsn: 'Fourth One', sections: { skills: { value, at: T0, source: 'exporter' } } });
    expect(storedSave((await given(damaged)).account)).toEqual(saveOf({ magic: 500_000 }, T0));
    expect(storedSave((await given({ attack: null })).account)).toBeNull();
  });
});

describe('what else is said of a name', () => {
  it('that another account wrote its file before, where nobody knows when that was', async () => {
    await saved(T0 - DAY, ['222', 'Third One'], ['333', 'Shared']);
    expect(names.nameOf(shot('Shared', T0)).isAfterAnother).toBe(false);
    await markets.change({ id: '222' }, () => ({ ...emptyMarket(), names: { shared: { last: null, word: null, apart: false } } }));
    expect(names.nameOf(shot('Shared', T0)).isAfterAnother).toBe(true);
    await take(shot('Shared', T0));
    expect(names.nameOf(shot('Shared', T0 + SEC)).isAfterAnother).toBe(false);
  });

  it('whether another account wrote its file before this one did', async () => {
    const isAfterAnother = (at) => names.nameOf(shot('Test Main', at, null)).isAfterAnother;
    await saved(T0 - DAY, ['111', 'Test Main']);
    expect(isAfterAnother(T0 - 2 * HOUR)).toBe(false);
    await take(shot('Test Main', T0 - 2 * HOUR));
    expect(isAfterAnother(T0 - HOUR)).toBe(false);
    await saved(T0 - MIN, ['222', 'Test Main'], ['111', 'New Name']);
    expect(isAfterAnother(T0)).toBe(true);
    await take(shot('Test Main', T0, ALT));
    expect(isAfterAnother(T0 + SEC)).toBe(false);
    // Nobody knows when the one before wrote it, and this one never did.
    await saved(T0 + SEC, ['333', 'Test Main'], ['222', 'Third One']);
    await markets.change({ id: '111' }, () => emptyMarket());
    await markets.change({ id: '222' }, () => ({ ...emptyMarket(), names: { 'test main': { last: null, word: null, apart: false } } }));
    expect(isAfterAnother(T0 + HOUR)).toBe(true);
  });

  // The player typed the name before RuneLite was there. No file was ever read for that account.
  it('that nobody wrote its file before where only an account by name alone is there, of which no file was seen', async () => {
    await store.apply({ accountId: 'rsn:test main', rsn: 'Test Main', sections: { activities: { value: { Zulrah: 5 }, at: T0 - HOUR, source: 'hiscores' } } });
    await saved(T0 - MIN, ['111', 'Test Main']);
    expect(names.nameOf(shot('Test Main', T0)).isAfterAnother).toBe(false);
    await stored('rsn:test main', 'Test Main');
    expect(names.nameOf(shot('Test Main', T0)).isAfterAnother).toBe(true);
  });

  it('who has a word of the player about it, whether or not that counts', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main'], ['222', 'Test Main']);
    expect(names.nameOf(shot('Test Main', T0)).vouched).toEqual([]);
    await vouch('222', 'test main', T0 - DAY);
    await vouch('111', 'test main', T0 - HOUR);
    await vouch('111', 'other name', T0);
    expect(names.nameOf(shot('Test Main', T0))).toMatchObject({ ids: ['111'], vouched: ['111', '222'] });
  });

  it('what it would be if the player vouched for one of them now, with nothing written', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main'], ['222', 'Test Main']);
    await stored('111', 'Test Main');
    await vouch('111', 'test main', T0 - HOUR);
    const snapshot = shot('Test Main', T0, ALT);
    const before = names.nameOf(snapshot);
    expect(names.nameOf(snapshot, '222')).toMatchObject({ ids: ['222'], word: '222', isWordOver: false, hasRival: false });
    expect(names.nameOf(snapshot)).toEqual(before);
    expect(namesOf('222')).toEqual({});
    // The file is the main's by all that is known, and a word does not change that.
    await remember('222', ALT);
    expect(names.nameOf(shot('Test Main', T0, more(MAIN)), '222')).toMatchObject({ ids: ['111', '222'], word: null });
  });
});

describe('what it is made of', () => {
  it('takes no stand-in for a part that is missing', () => {
    const lacking = ['held', 'isLoaded', 'know', 'change'].map((part) => ({ store, markets: { ...markets, [part]: undefined } }));
    for (const parts of [undefined, {}, { store }, { markets }, { store: { list: store.list }, markets }, ...lacking, { store, markets, now: 7 }]) {
      expect(() => createNames(parts)).toThrow(TypeError);
    }
  });
});
