// Whose save each file of the exporter shows, with the real accounts, market files and files of gear use in a folder of its
// own. Taken means what the sync makes of it: the partial of the verdict goes into the account store, and the account is read
// back. What a name says by itself is in names.test.js, and the rules one by one are in whose.test.js.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMarketStore } from '../../../src/main/market/store.js';
import { createPortfolioFiles } from '../../../src/main/portfolio/files.js';
import { createAccountStore } from '../../../src/main/sync/accountStore.js';
import { parseExporterSnapshot } from '../../../src/main/sync/exporter.js';
import { createJudge } from '../../../src/main/sync/judge.js';
import { dayOf } from '../../../src/shared/portfolio/days.js';
import { setSave } from '../../../src/shared/portfolio/use.js';
import { playsIn } from '../../shared/market/playsIn.js';
import { madeUpWorlds } from './worlds.js';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 10, 12);
const M = 1_000_000;

const [ORDINARY, HARDCORE, OTHER, UNLISTED] = [302, 634, 345, 999];
// 111 is the main and 222 a character of 2M.
const MAIN = { attack: 60 * M, magic: 40 * M };
const ALT = { attack: 1_500_000, magic: 500_000 };
const LEAGUE = { attack: 3 * M, magic: M };
const more = (skills, by = 10_000) => ({ ...skills, attack: skills.attack + by });

let dir;
let time;
let certain; // what a server says the time is: true for the clock of this test, false for "not known"
let files;
let useOf;
let store;
let markets;
let judge;
let settled;
let quiet; // whether nothing may be logged
const consoles = ['log', 'info', 'warn', 'error', 'debug'];

// Nothing was ever traded or noted here: where a character plays is in judgeMarket.test.js.
const noRecords = { hasRecords: async () => false, sightsOf: async () => [] };

// The app as it starts, which knows nothing of the run before but what the files hold.
async function start() {
  const mayJoin = (...ids) => judge?.mayJoin(...ids) ?? false;
  store = createAccountStore(path.join(dir, 'accounts'), { now: () => time, mayJoin });
  await store.load();
  files = createPortfolioFiles({ dir, mayJoin });
  useOf = vi.fn(async (account) => (await files.use.get(account)).save);
  judge = null;
  markets = createMarketStore({ dir, mayJoin, now: () => time });
  await markets.load(store.list());
  judge = createJudge({
    store, markets, useOf: (account) => useOf(account), ...noRecords, worlds: madeUpWorlds(), now: () => time,
    clock: { now: () => (certain ? time : null), isWrong: () => false }, onSettled: (...given) => settled.push(given),
  });
}

async function restart() {
  markets.close();
  await start();
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-judge-'));
  [time, certain, settled, quiet] = [T0, true, [], true];
  for (const name of consoles) vi.spyOn(console, name).mockImplementation(() => {});
  await start();
});

afterEach(async () => {
  // Nothing about a player goes to a log.
  if (quiet) for (const name of consoles) expect(console[name]).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

const sumOf = (skills) => Object.values(skills ?? {}).reduce((sum, xp) => sum + xp, 0);
const itemsOf = (ids) => ids.map((id) => ({ id, quantity: 1 }));
const held = (at, ids, isCopy) => ({ loaded: true, lastSeenTimestamp: at, fromCache: isCopy, items: itemsOf(ids) });

// A snapshot as the plugin writes it and exporter.js reads it. skills: null for a file without that block. bank: [when it was
// open, the items in it], the plugin's copy of it, or as it is where it was open at that very moment. json: more of the file.
function shot(rsn, at, skills = MAIN, { world = ORDINARY, total = sumOf(skills), state = 'LOGGED_IN', bank = null, json = {} } = {}) {
  const block = skills && Object.fromEntries(Object.entries(skills).map(([name, xp]) => [name, { level: 50, xp }]));
  const snapshot = parseExporterSnapshot({
    schemaVersion: '1.3.0', rsn, timestamp: at, gameState: state, world, totalXp: total, ...(block && { skills: block }),
    ...(bank && { bank: held(bank[0], bank[1], bank[0] !== at) }), ...json,
  });
  expect(snapshot.ok).toBe(true);
  return snapshot;
}

// The settings as readRuneliteConfig() gives them, each profile as [number or null, name], and what the sync does with them:
// the judge hears of them, and then the accounts with a number are stored.
const profiles = (list) => list.map(([accountHash, rsn, otherModes = false]) => ({
  accountHash, rsn, otherModes, tradedBefore: false, partial: { rsn, sections: {}, ...(accountHash !== null && { accountHash }) },
}));
async function saved(savedAt, ...list) {
  const accounts = profiles(list);
  const isNew = await judge.settings({ savedAt, accounts });
  for (const { partial } of accounts) {
    if (partial.accountHash === undefined) continue;
    await markets.know({ id: partial.accountHash, rsn: partial.rsn });
    await store.apply(partial);
  }
  return isNew;
}

// What the sync does with a snapshot. → the verdict. One that waits in an ordinary world is judged again in the same cycle, once
// the hiscores were asked. Here they give no answer, unless a test asked them before.
async function look(snapshot) {
  time = Math.max(time, snapshot.timestamp);
  let verdict = await judge.take(snapshot);
  if (verdict.why === 'not-asked' && certain && snapshot.live.world === ORDINARY) {
    await judge.heard({ id: verdict.accountId, rsn: snapshot.rsn }, null, 'main');
    verdict = await judge.take(snapshot);
  }
  if (verdict.use === 'take') await store.apply(verdict.partial);
  return verdict;
}
const see = (...given) => look(shot(...given));
const said = ({ use, why, accountId }) => [use, why, accountId];

// An answer of the hiscores, and what the sync does with it. skills: null where they do not know the name, or gave no answer.
function answerOf(rsn, skills, { at = time, overall = sumOf(skills) } = {}) {
  const row = (xp) => ({ level: 50, xp, rank: 1 });
  const value = { ...(overall !== null && { overall: row(overall) }), ...Object.fromEntries(Object.entries(skills).map(([name, xp]) => [name, row(xp)])) };
  return { rsn, sections: { skills: { value, at, source: 'hiscores' } } };
}
async function hear(id, skills, { table = 'main', rsn = 'Test Main', ...more } = {}) {
  const answer = await judge.heard({ id, rsn }, skills && answerOf(rsn, skills, more), table);
  if (answer.partial !== null) await store.apply({ ...answer.partial, accountId: id });
  return answer;
}

// An account as the version before left it: with skills of the exporter, and without a market file.
async function stored(id, rsn, skills = MAIN, at = T0 - DAY, sections = {}) {
  await markets.know({ id, rsn });
  const value = Object.fromEntries(Object.entries(skills).map(([name, xp]) => [name, { level: 50, xp, rank: null }]));
  return store.apply({ accountId: id, rsn, sections: { skills: { value, at, source: 'exporter' }, ...sections } });
}
const saveOf = (skills, at = time) => ({ xp: sumOf(skills), day: dayOf(at), skills, other: null, otherDay: null });
// What the version before remembered in the file of gear use.
const remembered = (id, skills, at = T0 - DAY) => files.use.change({ id }, (use) => ({ use: setSave(use, saveOf(skills, at)) }));

const bankOf = (id) => store.get(id)?.sections.bank?.value.items.map((item) => item.id) ?? null;
const attackOf = (id) => store.get(id)?.sections.skills?.value.attack.xp ?? null;
const marketFiles = () => fs.readdir(path.join(dir, 'market')).catch(() => []);

// The market file of an account as it is while another program holds it: there, and not to be read. Here a folder stands in its
// place. → what lets go of it. The app starts anew, since a file is read once.
async function lock(id) {
  markets.close();
  const target = path.join(dir, 'market', `${id.replace(/[: ]/g, '_')}.json`);
  await fs.rename(target, `${target}.held`);
  await fs.rename(`${target}.bak`, `${target}.bak.held`).catch(() => {});
  await fs.mkdir(target);
  await start();
  return async () => {
    await fs.rmdir(target);
    await fs.rename(`${target}.held`, target);
  };
}

describe('createJudge', () => {
  it('takes no stand-in for a part that is missing', () => {
    const parts = { store, markets, useOf, ...noRecords, clock: { now: () => null, isWrong: () => false } };
    expect(() => createJudge(parts)).not.toThrow();
    for (const name of Object.keys(parts)) expect(() => createJudge({ ...parts, [name]: undefined }), name).toThrow(TypeError);
    for (const more of [{ worlds: {} }, { worlds: { worldAt: () => null } }, { onSettled: null }, { clock: {} }, { clock: { now: () => null } }, { now: 5 }]) expect(() => createJudge({ ...parts, ...more })).toThrow(TypeError);
    expect(() => createJudge()).toThrow(TypeError);
  });
});

describe('a snapshot under a name the settings give to one number', () => {
  it('goes to that account in the first cycle, with a bank from before', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    const verdict = await see('Test Main', T0, MAIN, { bank: [T0 - DAY, [4151]] });
    expect(verdict).toMatchObject({
      use: 'take', why: null, accountId: '111', own: true, period: null, strangeAt: 0, leftOut: [],
      partial: { accountId: '111', accountHash: '111', rsn: 'Test Main' },
    });
    expect(store.list().map(({ id }) => id)).toEqual(['111']);
    expect([bankOf('111'), attackOf('111')]).toEqual([[4151], 60 * M]);
    expect(markets.held('111')).toMatchObject({
      save: saveOf(MAIN), strangeAt: 0, judgedAt: T0, periods: [], events: [], names: { 'test main': { last: T0, word: null, apart: false } },
    });
  });

  it('is remembered as seen once the name is sure in a listed world, and not before', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await stored('111', 'Test Main');
    await see('Test Main', T0);
    expect(markets.held('111').isSaveSeen).toBe(false);
    await saved(T0 + 2 * MIN, ['111', 'Test Main']);
    await see('Test Main', T0 + 90 * SEC, more(MAIN));
    expect(markets.held('111').isSaveSeen).toBe(true);
    // A later one that is not sure adds to what was seen.
    await see('Test Main', T0 + HOUR, more(MAIN, 20_000));
    expect(markets.held('111')).toMatchObject({ isSaveSeen: true, save: { xp: 100_020_000 } });
  });

  it('goes to an account by name where the settings have no number, and is the same account after a restart', async () => {
    const verdict = await see('Test Main', T0);
    expect(verdict.partial).not.toHaveProperty('accountHash');
    expect([said(verdict), store.list().map(({ id }) => id)]).toEqual([['take', null, 'rsn:test main'], ['rsn:test main']]);
    await restart();
    expect(said(await see('Test Main', T0 + DAY, more(MAIN)))).toEqual(['take', null, 'rsn:test main']);
  });

  it('of a time that is on no day is of nobody, and nothing is written', async () => {
    for (const at of [8.64e15, T0 + 0.5]) expect(said(await judge.take(shot('Test Main', at)))).toEqual(['hold', 'no-time', null]);
    expect([await marketFiles(), judge.isOther('rsn:test main'), settled]).toEqual([[], false, []]);
  });
});

describe('two names that were swapped', () => {
  beforeEach(async () => {
    await saved(T0 - 2 * DAY, ['111', 'Test Main'], ['222', 'Test Alt']);
    await see('Test Alt', T0 - DAY, ALT, { bank: [T0 - DAY, [1351]] });
    await see('Test Main', T0 - DAY + HOUR, MAIN, { bank: [T0 - DAY + HOUR, [4151]] });
  });

  it('are held until the settings are saved, and then each goes to its number', async () => {
    const before = [store.get('111'), store.get('222')];
    const files = [shot('Test Main', T0, more(ALT), { bank: [T0, [1351, 1511]] }), shot('Test Alt', T0 + 5 * SEC, more(MAIN), { bank: [T0 + 5 * SEC, [4151, 11802]] })];
    expect(said(await look(files[0]))).toEqual(['hold', 'two-names', '111']);
    expect(said(await look(files[1]))).toEqual(['hold', 'two-names', '222']);
    expect([store.get('111'), store.get('222')]).toEqual(before);

    await saved(T0 + 2 * MIN, ['222', 'Test Main'], ['111', 'Test Alt']);
    expect(said(await look(files[0]))).toEqual(['take', null, '222']);
    expect(said(await look(files[1]))).toEqual(['take', null, '111']);
    expect([bankOf('111'), bankOf('222'), attackOf('111'), attackOf('222')]).toEqual([[4151, 11802], [1351, 1511], 60_010_000, 1_510_000]);
  });

  // The plugin goes on giving the copy it has under the name, which is of the one who had it before.
  it('leave the bank of the other in the next file: it stays out, also after a restart', async () => {
    await saved(T0, ['222', 'Test Main'], ['111', 'Test Alt']);
    const first = await see('Test Main', T0 - MIN, more(ALT), { bank: [T0 - DAY + HOUR, [4151]] });
    expect([first.use, first.leftOut, first.strangeAt, bankOf('222')]).toEqual(['take', ['bank'], T0 - MIN, [1351]]);
    await restart();
    await saved(T0, ['222', 'Test Main'], ['111', 'Test Alt']);
    const next = await see('Test Main', T0 + DAY, more(ALT, 20_000), { bank: [T0 - DAY + HOUR, [4151]] });
    expect([next.use, next.leftOut, bankOf('222'), judge.keptOut('222')]).toEqual(['take', ['bank'], [1351], ['bank']]);
    // The bank as it is is the account's own.
    const open = await see('Test Main', T0 + DAY + MIN, more(ALT, 30_000), { bank: [T0 + DAY + MIN, [1511]] });
    expect([open.leftOut, bankOf('222'), judge.keptOut('222')]).toEqual([[], [1511], []]);
  });
});

describe('a name that two numbers carry', () => {
  beforeEach(() => saved(T0 - HOUR, ['111', 'Test Main'], ['222', 'Test Main']));

  it('is held, and both can say that it is theirs', async () => {
    const verdict = await see('Test Main', T0);
    expect(verdict).toMatchObject({ use: 'hold', why: 'two-names', accountId: null, partial: null, own: false });
    for (const id of ['111', '222']) expect(judge.isOther(id)).toEqual({ why: 'two-names', canClaim: true, isKnown: false, name: 'Test Main' });
    expect(judge.isOther('333')).toBe(false);
  });

  it('is settled by the word of the player, also after a restart, until settings that were saved later overrule it', async () => {
    await see('Test Main', T0);
    time = T0 + SEC;
    expect(await judge.claim('111')).toBe(true);
    expect([judge.isOther('111'), judge.ownSaid('111'), judge.ownSaid('222')]).toEqual([false, 'Test Main', null]);
    expect(said(await see('Test Main', T0 + 5 * SEC, more(MAIN)))).toEqual(['take', null, '111']);

    await restart();
    await saved(T0 - HOUR, ['111', 'Test Main'], ['222', 'Test Main']);
    expect(judge.ownSaid('111')).toBe('Test Main');
    expect(said(await see('Test Main', T0 + HOUR, more(MAIN, 20_000)))).toEqual(['take', null, '111']);

    time = T0 + 2 * HOUR;
    await saved(T0 + 2 * HOUR, ['222', 'Test Main'], ['111', 'New Name']);
    expect(said(await see('Test Main', T0 + 3 * HOUR, ALT))[2]).toBe('222');
    expect([judge.ownSaid('111'), markets.held('111').names['test main'].word]).toEqual([null, null]);
  });

  it('cannot be claimed by an account that does not carry it, or once the newest file is of somebody', async () => {
    await stored('333', 'Test Three', ALT);
    await see('Test Main', T0);
    expect([await judge.claim('333'), await judge.claim('rsn:test main'), await judge.claim('444')]).toEqual([false, false, false]);
    time = T0 + HOUR;
    await saved(T0 + HOUR, ['111', 'Test Main'], ['222', 'Other Name']);
    await see('Test Main', T0 + HOUR + 10 * SEC);
    expect([await judge.claim('222'), await judge.claim('111')]).toEqual([false, false]);
    expect(markets.held('222').claimed).toBeNull();
  });

  it('is of the one the player named last: an older word for another account goes', async () => {
    await saved(T0 - 30 * MIN, ['111', 'Test Main'], ['222', 'Other Name']);
    await markets.change({ id: '222' }, (file) => ({ ...file, names: { 'test main': { last: null, word: T0 - DAY, apart: false } } }));
    expect(said(await see('Test Main', T0))).toEqual(['hold', 'two-names', '111']);
    expect(await judge.claim('111')).toBe(true);
    expect([judge.ownSaid('111'), markets.held('222').names['test main'].word]).toEqual(['Test Main', null]);
  });
});

describe('the word of the player', () => {
  beforeEach(async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0 - 30 * MIN, MAIN, { bank: [T0 - 30 * MIN, [4151]] });
    settled.length = 0;
  });

  it('for the main lets nobody else in, with less in every skill or with more', async () => {
    await stored('222', 'Test Alt', { attack: 70 * M, magic: 45 * M });
    // The main itself, whose file the player has just vouched for.
    await markets.change({ id: '111' }, (file) => ({ ...file, names: { 'test main': { ...file.names['test main'], word: T0 - 20 * MIN } } }));
    expect(said(await see('Test Main', T0, ALT))).toEqual(['hold', 'experience', '111']);
    expect(markets.held('111').names['test main'].word).toBe(T0 - 20 * MIN);
    expect(said(await see('Test Main', T0 + HOUR, { attack: 71 * M, magic: 45 * M }))).toEqual(['hold', 'two-names', '111']);
    expect(markets.held('111').names['test main'].word).toBeNull();
    expect([attackOf('111'), bankOf('111')]).toEqual([60 * M, [4151]]);
  });

  it('can be wrong and be taken back: the memory from before returns, and no old copy is taken', async () => {
    expect(said(await see('Test Main', T0, ALT, { bank: [T0, [1351]] }))).toEqual(['hold', 'experience', '111']);
    expect(judge.isOther('111')).toEqual({ why: 'experience', canClaim: true, isKnown: true, name: 'Test Main' });
    time = T0 + SEC;
    expect(await judge.claim('111')).toBe(true);
    expect(markets.held('111')).toMatchObject({ save: { xp: 2 * M }, isSaveSeen: false, claimed: { name: 'test main', at: T0 + SEC, before: saveOf(MAIN, T0 - 30 * MIN) } });
    expect(said(await look(shot('Test Main', T0, ALT, { bank: [T0, [1351]] })))).toEqual(['take', null, '111']);
    expect([attackOf('111'), bankOf('111')]).toEqual([1_500_000, [1351]]);

    time = T0 + MIN;
    expect(await judge.unclaim('111')).toBe(true);
    expect(markets.held('111')).toMatchObject({ save: saveOf(MAIN, T0 - 30 * MIN), claimed: null, strangeAt: T0 + MIN, names: { 'test main': { word: null } } });
    expect([judge.ownSaid('111'), await judge.unclaim('111')]).toEqual([null, false]);
    expect(said(await see('Test Main', T0 + 65 * SEC, more(ALT)))).toEqual(['hold', 'experience', '111']);
    // The main is back, and its file holds the bank of the other as a copy.
    const back = await see('Test Main', T0 + HOUR, more(MAIN), { bank: [T0 + 10 * SEC, [1351, 1511]] });
    expect([back.use, back.leftOut, attackOf('111')]).toEqual(['take', ['bank'], 60_010_000]);
  });

  it('is told to the notes as the player\'s, with the time of the snapshot, and so is its taking back', async () => {
    await see('Test Main', T0, ALT);
    expect(settled).toEqual([]);
    time = T0 + MIN;
    await judge.claim('111');
    expect(settled).toEqual([['111', { at: T0, own: true, by: 'player' }]]);
    await judge.unclaim('111');
    expect(settled.slice(1)).toEqual([['111', { at: T0, own: false, by: 'player' }]]);
  });

  it('is not asked for in a world of another mode, also where two carry the name: such a save is never the own', async () => {
    await saved(T0 - MIN, ['111', 'Test Main'], ['222', 'Test Main']);
    expect(said(await see('Test Main', T0, LEAGUE, { world: OTHER }))).toEqual(['hold', 'two-names', null]);
    const before = markets.held('111');
    expect([judge.isOther('111').canClaim, await judge.claim('111')]).toEqual([false, false]);
    expect([markets.held('111'), attackOf('111')]).toEqual([before, 60 * M]);
  });

  it('is of no use against another account that wrote this very file, and leaves nothing behind then', async () => {
    await stored('222', 'Test Alt', ALT, T0);
    expect(said(await see('Test Main', T0, ALT))).toEqual(['hold', 'two-names', '111']);
    const before = markets.held('111');
    expect(await judge.claim('111')).toBe(false);
    expect(markets.held('111')).toEqual(before);
    expect([judge.ownSaid('111'), judge.isOther('111').why, settled]).toEqual([null, 'two-names', []]);
  });

  it('is not asked for where nothing is to be said', async () => {
    expect([await judge.claim('111'), await judge.unclaim('111')]).toEqual([false, false]);
    await see('Test Main', T0, LEAGUE, { world: OTHER });
    expect(judge.isOther('111')).toMatchObject({ why: 'other-mode', canClaim: false });
    expect(await judge.claim('111')).toBe(false);
  });

  // The skills are turned off in the plugin, and the total is not there yet.
  it('lets in a snapshot without experience, and those that follow on it', async () => {
    const without = (at) => shot('Test Main', at, null, { total: 0 });
    expect(said(await look(without(T0)))).toEqual(['hold', 'no-experience', '111']);
    expect(await judge.claim('111')).toBe(true);
    expect(said(await look(without(T0 + 5 * SEC)))).toEqual(['take', null, '111']);
    expect(markets.held('111').save).toMatchObject({ xp: 100 * M });
    expect(said(await look(without(T0 + HOUR)))).toEqual(['hold', 'no-experience', '111']);
  });

  it('is not offered for a snapshot without experience in a world that is not listed, where it could let nothing in', async () => {
    await hear('111', null);
    await see('Test Main', T0, null, { world: UNLISTED, total: 0 });
    expect(judge.isOther('111')).toMatchObject({ why: 'no-experience', canClaim: false });
    expect(await judge.claim('111')).toBe(false);
  });

  it('waits for the snapshot that is being judged, and goes by that one', async () => {
    const taken = judge.take(shot('Test Main', T0, ALT));
    const claimed = judge.claim('111');
    expect([said(await taken), await claimed]).toEqual([['hold', 'experience', '111'], true]);
  });

  it('is written down in the end where the disk says no at first: memory leads', async () => {
    await see('Test Main', T0, ALT);
    await fs.rm(path.join(dir, 'market'), { recursive: true, force: true });
    await fs.writeFile(path.join(dir, 'market'), 'in the way');
    expect(await judge.claim('111')).toBe(true);
    expect([judge.isOther('111'), judge.ownSaid('111')]).toEqual([false, 'Test Main']);
    await fs.rm(path.join(dir, 'market'));
    await restart();
    expect(judge.ownSaid('111')).toBe('Test Main');
  });

  // The settings are not saved again for as long as the player stays logged in.
  it('can be given from the first snapshot under a new name on, and lets in the one that lies there now', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main'], ['222', 'New Name']);
    // Nothing is remembered of this one, and it lies near the main.
    const first = await see('New Name', T0, more(MAIN, M));
    expect(said(first)).toEqual(['hold', 'two-names', '222']);
    expect(judge.isOther('222')).toMatchObject({ canClaim: true, name: 'New Name' });
    for (let seconds = 30; seconds <= 600; seconds += 30) expect((await see('New Name', T0 + seconds * SEC, more(MAIN, M))).use).toBe('hold');
    expect(await judge.claim('222')).toBe(true);
    expect(said(await look(shot('New Name', T0 + 10 * MIN, more(MAIN, M))))).toEqual(['take', null, '222']);
  });

  // By all that is known the file is the main's, who has the name of an account that was there before.
  it('is not offered where it would let nothing in, and the settings settle it in the end', async () => {
    await stored('222', 'New Name', ALT, T0 - 10 * DAY);
    expect(said(await see('New Name', T0, more(MAIN)))).toEqual(['hold', 'two-names', '222']);
    expect([judge.isOther('222').canClaim, await judge.claim('222')]).toEqual([false, false]);
    expect(attackOf('222')).toBe(1_500_000);
    await saved(T0 + 5 * MIN, ['111', 'New Name']);
    expect(said(await look(shot('New Name', T0, more(MAIN))))).toEqual(['take', null, '111']);
  });
});

describe('a League under the same name', () => {
  beforeEach(async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    // The hiscores knew it in an earlier run of the app, and say nothing in this one.
    await hear('111', MAIN, { at: T0 - 40 * MIN });
    await see('Test Main', T0 - 30 * MIN, MAIN, { bank: [T0 - 30 * MIN, [4151]] });
    await restart();
    await saved(T0 - HOUR, ['111', 'Test Main']);
    settled.length = 0;
  });

  it('is refused by its world, remembered as the other save, and nothing of the account changes', async () => {
    const before = store.get('111');
    const verdict = await see('Test Main', T0, LEAGUE, { world: OTHER, bank: [T0 - SEC, [1351]] });
    expect(verdict).toMatchObject({ use: 'refuse', why: 'other-mode', accountId: '111', partial: null, own: false, strangeAt: T0, leftOut: [] });
    expect(store.get('111')).toBe(before);
    expect(markets.held('111')).toMatchObject({ save: { xp: 100 * M, other: 4 * M }, strangeAt: T0 });
    expect(judge.isOther('111')).toEqual({ why: 'other-mode', canClaim: false, isKnown: true, name: 'Test Main' });
  });

  it('is of the newest of its containers where one is dated later than the snapshot', async () => {
    const { strangeAt } = await see('Test Main', T0, LEAGUE, { world: OTHER, bank: [T0 + 40 * SEC, [1351]] });
    expect(strangeAt).toBe(T0 + 40 * SEC);
  });

  it('leaves its bank in the next file of the main as a copy, which stays out with its name said', async () => {
    await see('Test Main', T0, LEAGUE, { world: OTHER });
    // It was opened after GearScape saw the League last.
    const back = await see('Test Main', T0 + HOUR, more(MAIN), { bank: [T0 + 30 * MIN, [1351]] });
    expect([back.use, back.leftOut, back.strangeAt, bankOf('111')]).toEqual(['take', ['bank'], T0, [4151]]);
    expect(judge.keptOut('111')).toEqual(['bank']);
  });

  // What was taken with no proof is none itself: it can have been the League.
  it('lets the main in only with the player\'s word or the hiscores where nothing ever proved it', async () => {
    await saved(T0 - HOUR, ['222', 'Test Alt']);
    const skills = { attack: 30 * M, magic: 20 * M };
    await see('Test Alt', T0 - 20 * MIN, skills);
    await see('Test Alt', T0, LEAGUE, { world: OTHER });
    expect(said(await see('Test Alt', T0 + HOUR, more(skills)))).toEqual(['hold', 'in-doubt', '222']);
    expect(judge.isOther('222')).toMatchObject({ why: 'in-doubt', canClaim: true });
    expect(await judge.claim('222')).toBe(true);
    expect((await see('Test Alt', T0 + 2 * HOUR, more(skills, 20_000))).use).toBe('take');
    // Said once, it holds for the next League too.
    await see('Test Alt', T0 + 3 * HOUR, LEAGUE, { world: OTHER });
    expect((await see('Test Alt', T0 + 4 * HOUR, more(skills, 30_000))).use).toBe('take');
  });

  it('does not keep out a bank that is opened and shut between two looks at the main', async () => {
    await see('Test Main', T0, LEAGUE, { world: OTHER });
    await see('Test Main', T0 + HOUR, more(MAIN));
    const next = await see('Test Main', T0 + HOUR + 20 * SEC, more(MAIN), { bank: [T0 + HOUR + 10 * SEC, [11802]] });
    expect([next.leftOut, bankOf('111')]).toEqual([[], [11802]]);
  });

  it('keeps out a bank that was opened between a look at it, still held, and one at the main', async () => {
    await see('Test Main', T0, LEAGUE, { world: OTHER });
    await restart();
    await saved(T0 - HOUR, ['111', 'Test Main']);
    // Nobody knows yet what this one is, and the main follows within the same minute.
    expect((await see('Test Main', T0 + HOUR, { attack: 10 * M, magic: 5 * M }, { world: UNLISTED })).why).toBe('not-asked');
    const back = await see('Test Main', T0 + HOUR + 60 * SEC, more(MAIN), { bank: [T0 + HOUR + 20 * SEC, [1351]] });
    expect([back.use, back.leftOut, bankOf('111')]).toEqual(['take', ['bank'], [4151]]);
  });

  it('is told apart after a restart in between too, and nothing of its skills, bank, quests, tasks or diaries stays', async () => {
    const block = {
      quests: { entries: [{ name: 'Dragon Slayer I', state: 'FINISHED' }], questPoints: 200 },
      slayer: { points: 5, currentTask: { hasTask: true, name: 'Hellhounds', amountRemaining: 9, initialAmount: 90 } },
      achievementDiaries: { regions: [{ name: 'Ardougne', easy: { complete: true }, medium: { complete: true }, hard: { complete: true }, elite: { complete: false } }] },
    };
    const league = {
      quests: { entries: [{ name: 'Dragon Slayer I', state: 'NOT_STARTED' }], questPoints: 1 },
      slayer: { points: 0, currentTask: { hasTask: true, name: 'Cows', amountRemaining: 1, initialAmount: 10 } },
      achievementDiaries: { regions: [{ name: 'Ardougne', easy: { complete: false }, medium: { complete: false }, hard: { complete: false }, elite: { complete: false } }] },
    };
    await see('Test Main', T0 - 20 * MIN, MAIN, { bank: [T0 - 30 * MIN, [4151]], json: block });
    const before = store.get('111').sections;
    expect(Object.keys(before).sort()).toEqual(['bank', 'diaries', 'questPoints', 'quests', 'skills', 'slayer']);
    for (const seconds of [0, 5]) await see('Test Main', T0 + seconds * SEC, LEAGUE, { world: OTHER, bank: [T0, [1351]], json: league });
    await restart();
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0 + HOUR, more(LEAGUE), { world: OTHER, bank: [T0 + HOUR, [1351]], json: league });
    expect(store.get('111').sections).toEqual(before);
    const back = await see('Test Main', T0 + 2 * HOUR, more(MAIN), { bank: [T0 + 90 * MIN, [1351]], json: block });
    expect([back.leftOut, bankOf('111')]).toEqual([['bank'], [4151]]);
  });

  it('is known by its world while it grows past the main in a world that is not listed', async () => {
    await hear('111', null);
    const total = (at, xp, world) => see('Test Main', at, null, { total: xp, world });
    expect(said(await total(T0, 100 * M - 1, UNLISTED))).toEqual(['refuse', 'experience', '111']);
    expect(said(await total(T0 + 5 * SEC, 100 * M + 1000, UNLISTED))).toEqual(['refuse', 'experience', '111']);
    expect(judge.isOther('111')).toMatchObject({ canClaim: true });
    // A total that lies nearer to that of the League is not taken for the main's in another world either.
    expect(said(await total(T0 + 10 * SEC, 100 * M + 2000, ORDINARY))).toEqual(['hold', 'experience', '111']);
  });
});

describe('a new install where the settings name a League beside the main', () => {
  // The first thing that is seen can be either of the two, and nothing of the account is known to hold it against.
  it('waits for the hiscores, or for the word of the player', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main', true]);
    const first = await see('Test Main', T0, MAIN, { bank: [T0, [4151]] });
    expect([said(first), bankOf('111')]).toEqual([['hold', 'first-sight', '111'], null]);
    expect(judge.isOther('111').canClaim).toBe(true);
    await hear('111', MAIN);
    expect((await see('Test Main', T0 + 5 * SEC, MAIN, { bank: [T0 + 5 * SEC, [4151]] })).use).toBe('take');
    expect(bankOf('111')).toEqual([4151]);
  });

  it('gets its bank once, and no older copy replaces it afterwards', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main', true]);
    await hear('111', MAIN);
    const first = await see('Test Main', T0, MAIN, { bank: [T0 - DAY, [4151]] });
    expect([first.leftOut, bankOf('111')]).toEqual([[], [4151]]);
    // Later than the one that is stored, and still from before this sitting: it can be the League's.
    const next = await see('Test Main', T0 + HOUR, more(MAIN), { bank: [T0 - HOUR, [1351]] });
    expect([next.leftOut, bankOf('111')]).toEqual([['bank'], [4151]]);
    const live = await see('Test Main', T0 + HOUR + MIN, more(MAIN), { bank: [T0 + HOUR + MIN, [11802]] });
    expect([live.leftOut, bankOf('111')]).toEqual([[], [11802]]);
  });

  it('keeps the copy out where a League was seen, and the verdict says so', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main', true]);
    await hear('111', MAIN);
    await see('Test Main', T0, LEAGUE, { world: OTHER });
    const next = await see('Test Main', T0 + HOUR, MAIN, { bank: [T0 + 10 * MIN, [1351]] });
    expect([next.use, next.leftOut, bankOf('111')]).toEqual(['take', ['bank'], null]);
  });

  it('goes by the settings anew once they name the League, and not by an empty answer after them', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await hear('111', MAIN);
    await see('Test Main', T0, MAIN, { bank: [T0 - DAY, [4151]] });
    await saved(T0 - HOUR, ['111', 'Test Main', true]);
    await saved(null);
    const next = await see('Test Main', T0 + HOUR, more(MAIN), { bank: [T0 - HOUR, [1351]] });
    expect([next.leftOut, bankOf('111')]).toEqual([['bank'], [4151]]);
  });

  // GearScape was closed all through October.
  it('keeps the stored bank with its old time where the bank was opened while GearScape was closed, until it sees it itself', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0, MAIN, { bank: [T0, [4151]] });
    await see('Test Main', T0 + HOUR, LEAGUE, { world: OTHER });
    await restart();
    await saved(T0 - HOUR, ['111', 'Test Main']);
    const next = await see('Test Main', T0 + 60 * DAY, more(MAIN), { bank: [T0 + 59 * DAY, [4151, 11802]] });
    expect([next.leftOut, store.get('111').sections.bank.at]).toEqual([['bank'], T0]);
    await see('Test Main', T0 + 60 * DAY + MIN, more(MAIN), { bank: [T0 + 60 * DAY + MIN, [11802]] });
    expect(bankOf('111')).toEqual([11802]);
  });
});

describe('without settings', () => {
  it('a League in a world of another mode never enters an account by name', async () => {
    await saved(null);
    await see('Test Main', T0 - HOUR);
    const before = store.get('rsn:test main');
    expect(said(await see('Test Main', T0, LEAGUE, { world: OTHER }))).toEqual(['refuse', 'other-mode', 'rsn:test main']);
    expect(store.get('rsn:test main')).toBe(before);
  });

  it('and with nothing known, a League makes no account', async () => {
    expect(said(await see('Test Main', T0, LEAGUE, { world: OTHER }))).toEqual(['refuse', 'other-mode', 'rsn:test main']);
    expect(store.list()).toEqual([]);
    expect(judge.isOther('rsn:test main')).toMatchObject({ isKnown: false });
  });

  it.each([
    ['are not there', () => saved(null)],
    ['could not be read', async () => {}],
  ])('that %s after a restart, the name means the account it had, and makes no second one', async (_label, read) => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0);
    await restart();
    await read();
    expect(said(await see('Test Main', T0 + HOUR, more(MAIN)))).toEqual(['take', null, '111']);
    expect(said(await see('Test Main', T0 + 2 * HOUR, ALT))).toEqual(['hold', 'experience', '111']);
    expect(store.list().map(({ id }) => id)).toEqual(['111']);
    expect((await marketFiles()).filter((name) => name.startsWith('rsn'))).toEqual([]);
  });

  it('takes the last file of a player who has no profile in them', async () => {
    await see('Test Main', T0 - 3 * DAY);
    await restart();
    await saved(T0 - HOUR, ['222', 'Test Alt']);
    expect(said(await see('Test Main', T0 - 2 * DAY, more(MAIN)))).toEqual(['take', null, 'rsn:test main']);
  });
});

describe('the file of an old name', () => {
  it('goes to nobody, also after a restart, and makes no account', async () => {
    await saved(T0 - 2 * DAY, ['111', 'Old Name']);
    await see('Old Name', T0 - DAY);
    await saved(T0, ['111', 'New Name']);
    const old = shot('Old Name', T0 - DAY + 5 * SEC, more(MAIN));
    expect(said(await look(old))).toEqual(['refuse', 'old-name', null]);
    await restart();
    await saved(T0, ['111', 'New Name']);
    expect(said(await look(old))).toEqual(['refuse', 'old-name', null]);
    expect(store.list().map(({ id }) => id)).toEqual(['111']);
    expect([judge.isOther('111'), judge.isOther('rsn:old name')]).toEqual([false, false]);
  });

  it('is not sure for whoever has the name now', async () => {
    await saved(T0 - 2 * DAY, ['111', 'Test Main'], ['222', 'Test Alt']);
    await see('Test Main', T0 - DAY);
    await saved(T0, ['222', 'Test Main'], ['111', 'New Name']);
    // The last file of the main under this name still lies there.
    expect(said(await look(shot('Test Main', T0 - DAY)))).toEqual(['hold', 'two-names', '222']);
    expect(attackOf('222')).toBeNull();
  });

  it('is judged where the clock went back two hours, and not taken for an old name', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0);
    time = T0 - 2 * HOUR;
    const verdict = await judge.take(shot('Test Main', T0 - 2 * HOUR, more(MAIN)));
    expect(said(verdict)).toEqual(['take', null, '111']);
  });
});

describe('a main who changed the name', () => {
  it('is not kept waiting, and is one account once the settings say so', async () => {
    await saved(T0 - DAY, ['111', 'Test Main']);
    await see('Test Main', T0 - HOUR, MAIN);
    expect(said(await see('New Name', T0, more(MAIN)))[2]).toBe('rsn:new name');
    await saved(T0 + MIN, ['111', 'New Name']);
    expect(judge.mayJoin('111', 'rsn:new name')).toBe(true);
    expect(said(await see('New Name', T0 + 2 * MIN, more(MAIN, 20_000)))).toEqual(['take', null, '111']);
  });
});

describe('a join of an account by name with one by number', () => {
  // Both were seen by the judge, and neither can be the other at another time.
  beforeEach(async () => {
    await see('Test Main', T0 - HOUR, { attack: 60 * M, magic: 40 * M });
    await markets.change({ id: 'rsn:test main' }, (file) => ({ ...file, isSaveSeen: true }));
    await stored('111', 'Some Name', { attack: 59 * M, magic: 41 * M });
    await markets.change({ id: '111' }, (file) => ({ ...file, save: saveOf({ attack: 59 * M, magic: 41 * M }), isSaveSeen: true }));
  });

  it('that was refused by what was seen is refused for good, until the player says otherwise', async () => {
    await saved(T0, ['111', 'Test Main']);
    expect(judge.mayJoin('111', 'rsn:test main')).toBe(false);
    // The number grows until the two would fit.
    expect(said(await see('Test Main', T0 + 5 * SEC, { attack: 70 * M, magic: 50 * M }))[2]).toBe('111');
    expect(markets.held('111').names['test main'].apart).toBe(true);
    expect(judge.mayJoin('111', 'rsn:test main')).toBe(false);
    await restart();
    await saved(T0, ['111', 'Test Main']);
    expect(judge.mayJoin('111', 'rsn:test main')).toBe(false);
    expect(store.list().map(({ id }) => id).sort()).toEqual(['111', 'rsn:test main']);
  });

  it('is not refused for good by a memory from before', async () => {
    await markets.change({ id: '111' }, (file) => ({ ...file, isSaveSeen: false }));
    await saved(T0, ['111', 'Test Main']);
    expect(judge.mayJoin('111', 'rsn:test main')).toBe(false);
    await see('Test Main', T0 + 5 * SEC, { attack: 70 * M, magic: 50 * M });
    expect(markets.held('111').names['test main'].apart).toBe(false);
    expect(judge.mayJoin('111', 'rsn:test main')).toBe(true);
  });
});

describe('a world that is not listed', () => {
  beforeEach(async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
  });

  it('waits until the hiscores were asked', async () => {
    const snapshot = shot('Test Main', T0, MAIN, { world: UNLISTED });
    expect(said(await look(snapshot))).toEqual(['hold', 'not-asked', '111']);
    expect([judge.waiting(), judge.isOther('111')]).toEqual([['111'], { why: 'not-asked', canClaim: false, isKnown: false, name: 'Test Main' }]);
    expect(settled).toEqual([]);
    // They know it, as it was a little before.
    expect(await hear('111', { attack: 59_990_000, magic: 40 * M }, { at: T0 - MIN })).toMatchObject({ hiscores: { xp: 99_990_000, at: T0 - MIN } });
    expect(judge.waiting()).toEqual([]);
    expect(said(await look(snapshot))).toEqual(['take', null, '111']);
    expect(settled).toEqual([['111', { at: T0, own: true, by: 'hiscores' }]]);
    expect(markets.held('111')).toMatchObject({ isSaveSeen: true, heard: { table: 'main', at: T0 - MIN } });
  });

  it('is judged by what is remembered once they were asked and gave nothing', async () => {
    const snapshot = shot('Test Main', T0, MAIN, { world: UNLISTED });
    await look(snapshot);
    await hear('111', null);
    expect(judge.waiting()).toEqual([]);
    expect(said(await look(snapshot))).toEqual(['hold', 'first-sight', '111']);
    expect(judge.isOther('111')).toMatchObject({ why: 'first-sight', canClaim: true });
    expect(await judge.claim('111')).toBe(true);
    expect(said(await look(snapshot))).toEqual(['take', null, '111']);

    // What is remembered now lets the next one in, and a League not, once they were asked again and gave nothing.
    expect(said(await see('Test Main', T0 + HOUR, more(MAIN), { world: UNLISTED }))).toEqual(['take', null, '111']);
    const league = shot('Test Main', T0 + 2 * HOUR, LEAGUE, { world: UNLISTED });
    expect(said(await look(league))).toEqual(['hold', 'not-asked', '111']);
    await hear('111', null);
    expect(said(await look(league))).toEqual(['refuse', 'experience', '111']);
    // They are not asked for each snapshot of it.
    expect(said(await see('Test Main', T0 + 2 * HOUR + 5 * SEC, LEAGUE, { world: UNLISTED }))).toEqual(['refuse', 'experience', '111']);
    expect(judge.waiting()).toEqual([]);
  });

  it('tells in which order they wait, each once, and leaves out one that was asked', async () => {
    await saved(T0, ['111', 'Test Main'], ['222', 'Test Alt']);
    await see('Test Alt', T0, ALT, { world: UNLISTED });
    await see('Test Main', T0 + SEC, MAIN, { world: UNLISTED });
    await see('Test Alt', T0 + 5 * SEC, ALT, { world: UNLISTED });
    expect(judge.waiting()).toEqual(['222', '111']);
    await hear('222', null, { rsn: 'Test Alt' });
    expect(judge.waiting()).toEqual(['111']);
  });

  it('is never a first sight for an account that has been there for months', async () => {
    await stored('111', 'Test Main', MAIN, T0 - 90 * DAY);
    await hear('111', { attack: 62 * M, magic: 41 * M }, { at: T0 + SEC });
    expect(said(await see('Test Main', T0, { attack: 62 * M, magic: 41 * M }, { world: UNLISTED }))).toEqual(['take', null, '111']);
  });

  it('is refused by the hiscores for certain, and the player cannot say otherwise', async () => {
    await stored('111', 'Test Main');
    await see('Test Main', T0 - HOUR);
    settled.length = 0;
    await hear('111', MAIN, { at: T0 - MIN });
    expect(said(await see('Test Main', T0, LEAGUE, { world: UNLISTED }))).toEqual(['refuse', 'experience', '111']);
    expect(judge.isOther('111')).toMatchObject({ why: 'experience', canClaim: false });
    expect([await judge.claim('111'), settled]).toEqual([false, [['111', { at: T0, own: false, by: 'hiscores' }]]]);
  });

  // It had more in every skill than the main, and nobody answered.
  it('takes no League by a guess, before the hiscores answer or after', async () => {
    await stored('111', 'Test Main', ALT);
    await see('Test Main', T0 - HOUR, ALT);
    await hear('111', null);
    const league = { attack: 30 * M, magic: 30 * M };
    expect(said(await see('Test Main', T0, league, { world: UNLISTED }))).toEqual(['hold', 'in-doubt', '111']);
    expect([markets.held('111').save.xp, attackOf('111')]).toEqual([2 * M, 1_500_000]);

    const { partial } = await hear('111', ALT, { at: T0 + MIN });
    expect(partial).not.toBeNull();
    expect(said(await see('Test Main', T0 + 2 * MIN, league, { world: UNLISTED }))).toEqual(['refuse', 'experience', '111']);
    const back = await see('Test Main', T0 + HOUR, more(ALT), { bank: [T0 + MIN, [1351]] });
    expect([back.use, back.leftOut, attackOf('111')]).toEqual(['take', ['bank'], 1_510_000]);
  });
});

// The list of worlds is up to 60 days old. A world that was an ordinary one when it was read can be given to a League since, and
// the number and the name are the same there. The hiscores are of the main game alone.
describe('a League in a world that the list still calls an ordinary one', () => {
  const SMALL = { attack: 3 * M, magic: 2 * M };
  const ABOVE = { attack: 35 * M, magic: 25 * M };
  const play = (at, skills, fields) => judge.take(shot('Test Main', at, skills, fields));
  // The same at the very moment of the snapshot.
  const playNow = (at, skills) => {
    time = at;
    return play(at, skills);
  };
  // The settings were saved after all of it, so the name is sure throughout.
  const nameIsSure = async () => {
    time = T0 + DAY;
    await saved(time, ['111', 'Test Main']);
  };

  it('waits for the hiscores as the first thing that is seen of an account, and stays out by their word', async () => {
    await nameIsSure();
    const league = shot('Test Main', T0, ABOVE, { bank: [T0, [1351]] });
    expect(said(await judge.take(league))).toEqual(['hold', 'not-asked', '111']);
    expect([judge.waiting(), settled]).toEqual([['111'], []]);
    expect((await hear('111', SMALL, { at: T0 + SEC })).partial).not.toBeNull();
    expect(judge.waiting()).toEqual([]);
    const held = await judge.take(league);
    expect([said(held), held.strangeAt, store.get('111').sections.bank]).toEqual([['hold', 'first-sight', '111'], T0, undefined]);
    // The main follows, with the bank of the League as a copy.
    const back = await see('Test Main', T0 + HOUR, SMALL, { bank: [T0 + MIN, [1351]] });
    expect([said(back), back.leftOut, bankOf('111')]).toEqual([['take', null, '111'], ['bank'], null]);
  });

  it.each([['less than the account', LEAGUE, MAIN, 'refuse'], ['far more than the account in every skill', ABOVE, SMALL, 'hold']])(
    'stays out with %s, also after a restart, and leaves nothing behind', async (_label, league, main, use) => {
      await nameIsSure();
      await stored('111', 'Test Main', main);
      await see('Test Main', T0 - HOUR, main, { bank: [T0 - HOUR, [4151]] });
      expect(said(await play(T0, league, { bank: [T0, [1351]] }))).toEqual(['hold', 'not-asked', '111']);
      await hear('111', main, { at: T0 + SEC });
      // An answer from after the file cannot say of it that it lacks something. Of the next one it can.
      expect(said(await play(T0, league, { bank: [T0, [1351]] }))).toEqual(['hold', 'experience', '111']);
      expect(said(await play(T0 + 5 * SEC, league, { bank: [T0, [1351]] }))).toEqual([use, 'experience', '111']);
      expect(markets.held('111')).toMatchObject({ save: { xp: sumOf(main) }, strangeAt: T0 + 5 * SEC });
      await restart();
      await nameIsSure();
      const back = await see('Test Main', T0 + HOUR, more(main), { bank: [T0 + MIN, [1351]] });
      expect([back.use, back.leftOut, bankOf('111')]).toEqual(['take', ['bank'], [4151]]);
    },
  );

  it('that was taken since nobody answered is given up once the hiscores do', async () => {
    await nameIsSure();
    expect((await see('Test Main', T0, ABOVE)).use).toBe('take');
    expect((await see('Test Main', T0 + 5 * SEC, more(ABOVE))).use).toBe('take');
    // It was a guess, however sure the name is.
    expect(markets.held('111').isSaveSeen).toBe(false);
    expect((await hear('111', SMALL, { at: T0 + MIN })).partial).not.toBeNull();
    expect(said(await play(T0 + 2 * MIN, more(ABOVE)))).toEqual(['hold', 'first-sight', '111']);
    const back = await see('Test Main', T0 + HOUR, more(SMALL), { bank: [T0 + 2 * MIN, [1351]] });
    expect([said(back), back.leftOut, attackOf('111')]).toEqual([['take', null, '111'], ['bank'], 3_010_000]);
    expect(markets.held('111')).toMatchObject({ save: { xp: 5_010_000 }, isSaveSeen: true });
  });

  it('that has far more than the account is held while nobody answers, and the account is what it was', async () => {
    await nameIsSure();
    await stored('111', 'Test Main', SMALL);
    await see('Test Main', T0 - HOUR, SMALL);
    expect(said(await see('Test Main', T0, ABOVE))).toEqual(['hold', 'in-doubt', '111']);
    expect(markets.held('111')).toMatchObject({ isSaveSeen: true, save: { xp: 5 * M } });
    await hear('111', SMALL, { at: T0 + MIN });
    expect(said(await play(T0 + 2 * MIN, more(ABOVE)))).toEqual(['hold', 'experience', '111']);
    expect((await see('Test Main', T0 + HOUR, more(SMALL))).use).toBe('take');
  });

  // Up to 20M above it, with no sign of another save, it can be the account that GearScape did not see for a while.
  it('that went on from the account is given up once the hiscores have less, and the account is what it was', async () => {
    const above = { attack: 13 * M, magic: 8 * M };
    await nameIsSure();
    await stored('111', 'Test Main', SMALL);
    await see('Test Main', T0 - HOUR, SMALL);
    expect(markets.held('111').isSaveSeen).toBe(true);
    expect((await see('Test Main', T0, above)).use).toBe('take');
    expect(markets.held('111').isSaveSeen).toBe(false);
    await hear('111', SMALL, { at: T0 + MIN });
    // It has grown past that by now, held against what went before the guess.
    expect(said(await play(T0 + 2 * MIN, ABOVE))).toEqual(['hold', 'experience', '111']);
    expect((await see('Test Main', T0 + HOUR, more(SMALL))).use).toBe('take');
    // What follows is held against that one, and no longer against what went before the guess.
    expect((await hear('111', { attack: 3_005_000, magic: 2_001_000 }, { at: T0 + 2 * HOUR })).partial).toBeNull();
  });

  // The first thing after a login shows no experience, and says nothing of whose it is. The League must not speak for itself then.
  it('does not get in again after a while without experience', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0, ABOVE);
    await hear('111', SMALL, { at: T0 + MIN });
    for (let at = T0 + HOUR; at <= T0 + HOUR + 10 * MIN; at += MIN) await playNow(at, null);
    expect((await playNow(T0 + HOUR + 11 * MIN, null)).use).toBe('take');
    expect(said(await playNow(T0 + HOUR + 12 * MIN, more(ABOVE)))).toEqual(['hold', 'not-asked', '111']);
    await hear('111', SMALL);
    expect(said(await playNow(T0 + HOUR + 13 * MIN, more(ABOVE)))).toEqual(['hold', 'first-sight', '111']);
  });

  // The computer slept. The answer from before that says nothing of what was gained since, by the account or by a League.
  it('waits for a new answer where the one there is came long before it', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await hear('111', SMALL);
    const [at, league] = [T0 + 21 * MIN, shot('Test Main', T0 + 21 * MIN, ABOVE)];
    expect(said(await playNow(T0 + 20 * MIN, ABOVE))).toEqual(['hold', 'first-sight', '111']);
    expect(judge.waiting()).toEqual([]);
    time = at;
    expect(said(await judge.take(league))).toEqual(['hold', 'not-asked', '111']);
    expect(judge.waiting()).toEqual(['111']);
    // They were asked and did not answer. It is held for good reason then, and the player can say whose it is.
    await hear('111', null);
    expect(judge.waiting()).toEqual([]);
    expect(said(await judge.take(league))).toEqual(['hold', 'first-sight', '111']);
    expect(judge.isOther('111').canClaim).toBe(true);
    expect(said(await playNow(at + 20 * MIN, more(ABOVE)))).toEqual(['hold', 'first-sight', '111']);
    // They are asked again once that is as long ago.
    const later = await playNow(at + 21 * MIN, more(ABOVE));
    expect([said(later), judge.waiting()]).toEqual([['hold', 'not-asked', '111'], ['111']]);
    expect((await hear('111', ABOVE)).partial).not.toBeNull();
    expect((await playNow(at + 21 * MIN, more(ABOVE))).use).toBe('take');
  });

  it('that grew by as much again is given up as a whole', async () => {
    await nameIsSure();
    await see('Test Main', T0, ABOVE);
    expect((await see('Test Main', T0 + HOUR, { attack: 45 * M, magic: 35 * M })).use).toBe('take');
    expect((await hear('111', SMALL, { at: T0 + 2 * HOUR })).partial).not.toBeNull();
  });

  it('is no doubt any more once the account is seen in a Hardcore world', async () => {
    await nameIsSure();
    await see('Test Main', T0, MAIN);
    expect((await see('Test Main', T0 + HOUR, more(MAIN), { world: HARDCORE })).use).toBe('take');
    expect((await hear('111', ALT, { at: T0 + 2 * HOUR })).partial).toBeNull();
  });

  it('is no reason to keep out an account that was played elsewhere for weeks', async () => {
    await nameIsSure();
    await stored('111', 'Test Main', SMALL);
    expect(said(await play(T0, ABOVE))).toEqual(['hold', 'not-asked', '111']);
    expect((await hear('111', ABOVE, { at: T0 + SEC })).partial).not.toBeNull();
    const back = await play(T0, ABOVE);
    expect([said(back), back.strangeAt]).toEqual([['take', null, '111'], 0]);
  });
});

describe('a time that is not known for certain', () => {
  it('leaves every world but one of another mode unlisted, and is judged anew once it is known', async () => {
    certain = false;
    await saved(T0 + HOUR, ['111', 'Test Main']);
    const snapshot = shot('Test Main', T0);
    expect(said(await look(snapshot))).toEqual(['hold', 'not-asked', '111']);
    expect(said(await see('Test Main', T0 + SEC, LEAGUE, { world: OTHER }))).toEqual(['refuse', 'other-mode', '111']);
    const next = shot('Test Main', T0 + 5 * SEC, more(MAIN));
    const held = await look(next);
    expect(await look(next)).toBe(held);
    certain = true;
    expect(said(await look(next))).toEqual(['take', null, '111']);
  });

  it('is judged anew too where it is no longer known', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await stored('111', 'Test Main');
    const snapshot = shot('Test Main', T0);
    expect((await judge.take(snapshot)).use).toBe('take');
    certain = false;
    expect((await judge.take(snapshot)).why).toBe('not-asked');
  });
});

describe('the same snapshot again', () => {
  beforeEach(async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0 - HOUR);
  });

  it('gets the same answer, without a write', async () => {
    const change = vi.spyOn(markets, 'change');
    const snapshot = shot('Test Main', T0, LEAGUE, { world: OTHER });
    const verdict = await look(snapshot);
    expect(change).toHaveBeenCalledTimes(1);
    settled.length = 0;
    for (let cycle = 0; cycle < 3; cycle += 1) {
      await saved(T0 - HOUR, ['111', 'Test Main']);
      expect(await judge.take(shot('Test Main', T0, LEAGUE, { world: OTHER }))).toBe(verdict);
    }
    expect([change.mock.calls.length, settled]).toEqual([1, []]);
  });

  it('gets the same answer where what it hangs on changed and said nothing new', async () => {
    const verdict = await see('Test Main', T0, LEAGUE, { world: OTHER });
    await hear('111', null);
    await saved(T0 - 10 * MIN, ['111', 'Test Main']);
    expect(await look(shot('Test Main', T0, LEAGUE, { world: OTHER }))).toBe(verdict);
  });

  it('is one snapshot of the sitting, and the settings can make its name sure', async () => {
    const snapshot = shot('Test Main', T0, ALT, { world: HARDCORE });
    expect((await look(snapshot)).why).toBe('experience');
    await saved(T0 + 59 * SEC, ['111', 'Test Main']);
    expect((await look(snapshot)).why).toBe('experience');
    await saved(T0 + 60 * SEC, ['111', 'Test Main']);
    const taken = await look(snapshot);
    // The name is the number's for certain, so this is a character that began anew.
    expect([said(taken), taken.strangeAt, markets.held('111').save.xp]).toEqual([['take', null, '111'], T0, 2 * M]);
  });
});

describe('an answer of the hiscores', () => {
  beforeEach(async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
  });

  it('that cannot be this character is not let through, and counts as asked', async () => {
    await stored('111', 'Test Main', ALT);
    await see('Test Main', T0, ALT);
    const verdict = await hear('111', { attack: 60 * M, magic: 30 * M });
    expect(verdict).toEqual({ partial: null, hiscores: null });
    expect(store.get('111').sections.skills.source).toBe('exporter');
    expect(markets.held('111').heard).toBeNull();
    expect(said(await see('Test Main', T0 + HOUR, more(ALT), { world: UNLISTED }))).toEqual(['take', null, '111']);
  });

  it.each([
    ['one skill higher and another lower than remembered', { attack: 60_100_000, magic: 39_900_000 }, false],
    ['ten millions behind', { attack: 50 * M, magic: 40 * M }, true],
    ['more than ten millions behind', { attack: 50 * M - 1, magic: 40 * M }, false],
    ['far above, when nobody plays it', { attack: 90 * M, magic: 90 * M }, true],
  ])('with %s', async (_label, skills, isLetThrough) => {
    await stored('111', 'Test Main');
    await see('Test Main', T0 - HOUR);
    time = T0;
    expect((await hear('111', skills)).partial !== null).toBe(isLetThrough);
  });

  it('may be little above a snapshot that stands, and no more', async () => {
    await stored('111', 'Test Main');
    await see('Test Main', T0);
    time = T0 + 150 * SEC;
    expect((await hear('111', { attack: 60_100_001, magic: 40 * M })).partial).toBeNull();
    expect((await hear('111', { attack: 60_100_000, magic: 40 * M })).partial).not.toBeNull();
    time = T0 + 150 * SEC + 1;
    expect((await hear('111', { attack: 60_100_001, magic: 40 * M })).partial).not.toBeNull();
  });

  // Nobody knows yet whose that snapshot is: this answer is to tell.
  it('is let through above a snapshot that waits for it', async () => {
    await see('Test Main', T0, LEAGUE, { world: UNLISTED });
    expect((await hear('111', MAIN)).partial).not.toBeNull();
    const league = await see('Test Main', T0 + SEC, LEAGUE, { world: UNLISTED });
    expect([said(league), league.strangeAt]).toEqual([['hold', 'first-sight', '111'], T0 + SEC]);
    expect([judge.isOther('111').canClaim, await judge.claim('111')]).toEqual([false, false]);
  });

  it('without a total is held against the skills it names', async () => {
    await stored('111', 'Test Main');
    await see('Test Main', T0 - HOUR);
    time = T0;
    // The skills it does not rank would make its sum less than what is remembered.
    expect((await hear('111', { attack: 61 * M }, { overall: null })).partial).not.toBeNull();
    expect((await hear('111', { attack: 49 * M }, { overall: null })).partial).toBeNull();
  });

  it('of another table takes the place of what the first one said, and is noted with its table', async () => {
    await hear('111', MAIN);
    expect(await hear('111', null)).toMatchObject({ partial: null, hiscores: { xp: 100 * M } });
    expect(await hear('111', null, { table: 'hardcoreWorlds' })).toEqual({ partial: null, hiscores: null });
    await hear('111', MAIN, { table: 'hardcoreWorlds', at: T0 + MIN });
    expect(markets.held('111').heard).toEqual({ table: 'hardcoreWorlds', at: T0 + MIN });
  });

  it('is held back while the market file cannot be read, and the next one is not', async () => {
    await see('Test Main', T0 - HOUR);
    const free = await lock('111');
    await saved(T0 - HOUR, ['111', 'Test Main']);
    expect(await hear('111', MAIN)).toEqual({ partial: null, hiscores: null });
    await free();
    await saved(T0 - HOUR, ['111', 'Test Main']);
    expect((await hear('111', MAIN)).partial).not.toBeNull();
  });
});

describe('what the files from before remember', () => {
  const inUnlisted = (at, skills) => see('Test Main', at, skills, { world: UNLISTED });

  it('comes from the use of the gear, and is asked for once', async () => {
    await remembered('111', MAIN);
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await hear('111', null);
    expect(said(await inUnlisted(T0, LEAGUE))).toEqual(['refuse', 'experience', '111']);
    expect(said(await inUnlisted(T0 + HOUR, more(MAIN)))).toEqual(['take', null, '111']);
    expect(useOf).toHaveBeenCalledTimes(1);
    expect(markets.held('111')).toMatchObject({ save: { xp: 100_010_000 }, isSaveSeen: false });
  });

  it('comes from what the exporter stored where the gear says nothing', async () => {
    await stored('111', 'Test Main');
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await hear('111', null);
    expect(said(await inUnlisted(T0, LEAGUE))).toEqual(['refuse', 'experience', '111']);
    expect(said(await inUnlisted(T0 + HOUR, more(MAIN)))).toEqual(['take', null, '111']);
  });

  it('is not taken for nothing where it cannot be read: held, and asked for again', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    const unreadable = path.join(dir, 'gear-use', '111.json');
    await fs.mkdir(unreadable, { recursive: true });
    const snapshot = shot('Test Main', T0);
    const held = await look(snapshot);
    expect(said(held)).toEqual(['hold', 'first-sight', '111']);
    expect(await look(snapshot)).toBe(held);
    await fs.rmdir(unreadable);
    expect(said(await look(snapshot))).toEqual(['take', null, '111']);
  });

  it('can be a League: the main is held with the button, and taken once the name is sure and the hiscores know it', async () => {
    await remembered('111', { attack: 30 * M, magic: 30 * M });
    await saved(T0 - HOUR, ['111', 'Test Main']);
    const main = { attack: 3 * M, magic: 2 * M };
    expect((await hear('111', main)).partial).toBeNull();
    expect(said(await see('Test Main', T0, main))).toEqual(['hold', 'experience', '111']);
    expect(judge.isOther('111')).toMatchObject({ canClaim: true });
    // While the name can be somebody else's, so can the answer.
    expect((await hear('111', main)).partial).toBeNull();
    await saved(T0 + 2 * MIN, ['111', 'Test Main']);
    expect(said(await see('Test Main', T0 + 10 * SEC, more(main)))).toEqual(['hold', 'experience', '111']);
    // One that is not of the snapshot either is still not let through: another player is ranked under the name.
    for (const skills of [{ attack: 4 * M, magic: M }, { attack: M, magic: M, defence: 9 * M }]) {
      expect((await hear('111', skills)).partial).toBeNull();
    }
    expect((await hear('111', main)).partial).not.toBeNull();
    expect(said(await see('Test Main', T0 + 15 * SEC, more(main)))).toEqual(['take', null, '111']);
    expect(markets.held('111')).toMatchObject({ save: { xp: 5_010_000, other: 60 * M }, isSaveSeen: true, strangeAt: T0 + 15 * SEC });
  });

  it('does not let the hiscores speak for a snapshot in a Hardcore world, or for one that was taken', async () => {
    await remembered('111', { attack: 30 * M, magic: 30 * M });
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0, { attack: 3 * M, magic: 2 * M }, { world: HARDCORE });
    await saved(T0 + 2 * MIN, ['111', 'Test Main']);
    expect((await hear('111', { attack: 3 * M, magic: 2 * M })).partial).toBeNull();
    await restart();
    await saved(T0 + 2 * MIN, ['111', 'Test Main']);
    await see('Test Main', T0 + HOUR, { attack: 30 * M, magic: 30 * M });
    expect((await hear('111', { attack: 3 * M, magic: 2 * M })).partial).toBeNull();
  });
});

describe('a market file that is there and cannot be read', () => {
  it('lets in nothing, and the next cycle tries again', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0 - 30 * MIN);
    const free = await lock('111');
    await saved(T0 - HOUR, ['111', 'Test Main']);
    const unsure = shot('Test Main', T0, more(MAIN), { bank: [T0 - 20 * MIN, [1351]] });
    const held = await look(unsure);
    expect([said(held), judge.isOther('111').canClaim, await judge.claim('111')]).toEqual([['hold', 'first-sight', '111'], false, false]);
    expect(await look(unsure)).toBe(held);

    await saved(T0 + 2 * MIN, ['111', 'Test Main']);
    // An ordinary world can be given to a League, and what would tell it from the account cannot be read.
    expect(said(await see('Test Main', T0 + 5 * SEC, more(MAIN)))).toEqual(['hold', 'first-sight', '111']);
    // Nor does a Hardcore world prove whose it is there, since that file is what says that the character is a main.
    expect(said(await see('Test Main', T0 + 10 * SEC, more(MAIN), { world: HARDCORE }))).toEqual(['hold', 'first-sight', '111']);
    expect(said(await see('Test Main', T0 + 20 * SEC, LEAGUE, { world: OTHER }))).toEqual(['refuse', 'other-mode', '111']);

    await free();
    await saved(T0 + 2 * MIN, ['111', 'Test Main']);
    expect((await see('Test Main', T0 + HOUR, more(MAIN, 20_000))).use).toBe('take');
    expect(markets.held('111').save.xp).toBe(100_020_000);
  });
});

describe('what is told of whose save it was', () => {
  it('is a guess where the world or the number decided, and nothing where it was held', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0);
    await see('Test Main', T0 + SEC, LEAGUE, { world: OTHER });
    await see('Test Main', T0 + HOUR, ALT);
    expect(settled).toEqual([['111', { at: T0, own: true, by: 'guess' }], ['111', { at: T0 + SEC, own: false, by: 'guess' }]]);
  });

  it('comes after the file was written, holds up no verdict, and an error in it is logged without a name', async () => {
    quiet = false;
    judge = createJudge({
      store, markets, useOf, ...noRecords, worlds: madeUpWorlds(), now: () => time, clock: { now: () => time, isWrong: () => false },
      onSettled: (id) => {
        settled.push(markets.held(id).judgedAt);
        throw Object.assign(new Error("EPERM: operation not permitted, open 'C:\\Users\\Some One\\Test Main.jsonl'"), { code: 'EPERM' });
      },
    });
    expect((await see('Test Main', T0)).use).toBe('take');
    expect(settled).toEqual([T0]);
    const logged = vi.mocked(console.error).mock.calls.flat().map(String).join(' ');
    expect(logged).toContain('EPERM');
    expect(logged).not.toMatch(/Test Main|Some One/);
  });
});

// On a new install, before anything is known of the account.
describe('a snapshot that was held and is never told whose it was', () => {
  const league = (at, skills = LEAGUE) => see('Test Main', at, skills, { world: UNLISTED, bank: [at, [1351]] });
  const main = (at, bankAt, skills = MAIN, world = ORDINARY) => see('Test Main', at, skills, { world, bank: [bankAt, [1351]] });
  beforeEach(() => saved(T0 - HOUR, ['111', 'Test Main', true]));

  it('leaves a copy behind that the next taken one does not bring in', async () => {
    expect((await league(T0)).why).toBe('not-asked');
    await hear('111', MAIN, { at: T0 + HOUR });
    const taken = await main(T0 + HOUR, T0);
    expect([taken.use, taken.leftOut, taken.strangeAt, bankOf('111')]).toEqual(['take', ['bank'], T0, null]);
  });

  it('counts too where a snapshot of the main was held after it', async () => {
    await league(T0);
    expect((await main(T0 + HOUR, T0, MAIN, UNLISTED)).why).toBe('not-asked');
    await hear('111', MAIN, { at: T0 + HOUR });
    const taken = await main(T0 + HOUR + 5 * SEC, T0, more(MAIN));
    expect([taken.use, taken.leftOut, taken.strangeAt]).toEqual(['take', ['bank'], T0]);
  });

  it('counts where the next one has less in one skill, though the totals are near', async () => {
    const next = { attack: 60_050_000, magic: 39_990_000 };
    await main(T0, T0, MAIN, UNLISTED);
    await hear('111', next, { at: T0 + 4 * SEC });
    const taken = await main(T0 + 5 * SEC, T0, next);
    expect([taken.use, taken.strangeAt]).toEqual(['take', T0]);
  });

  it('is no other save where the next one goes on from it', async () => {
    expect((await main(T0, T0 - DAY, MAIN, UNLISTED)).why).toBe('not-asked');
    await hear('111', MAIN, { at: T0 + SEC });
    const taken = await main(T0 + 5 * SEC, T0 - DAY, more(MAIN));
    expect([taken.use, taken.leftOut, taken.strangeAt, bankOf('111')]).toEqual(['take', [], 0, [1351]]);
  });
});

describe('a snapshot that follows on another one', () => {
  beforeEach(async () => {
    await saved(T0 - DAY, ['111', 'Test Main']);
    await see('Test Main', T0 - HOUR);
  });

  it('is held against the last one in the same world alone: in another one it is judged by itself', async () => {
    const less = { attack: 59 * M, magic: 40 * M };
    expect(said(await see('Test Main', T0, less))).toEqual(['hold', 'experience', '111']);
    // Without skills it could be either, and it goes on from the one that was held.
    expect((await see('Test Main', T0 + 5 * SEC, null, { total: 100 * M + 1000 })).why).toBe('experience');
    expect((await see('Test Main', T0 + 10 * SEC, null, { total: 100 * M + 1000, world: ORDINARY + 1 })).use).toBe('take');
  });

  it('says nothing against the next one where it was held for want of an answer', async () => {
    const unlock = await lock('111');
    expect(said(await see('Test Main', T0))).toEqual(['hold', 'first-sight', '111']);
    await unlock();
    expect((await see('Test Main', T0 + 5 * SEC, null, { total: 100 * M + 1000 })).use).toBe('take');
  });

  it('is of the row of taken ones, whose copies are the own ones since the first of it', async () => {
    await markets.change({ id: '111' }, (file) => ({ ...file, strangeAt: T0 - MIN }));
    await see('Test Main', T0);
    await see('Test Main', T0 + 30 * SEC);
    expect((await see('Test Main', T0 + MIN, MAIN, { bank: [T0 + 10 * SEC, [4151]] })).leftOut).toEqual([]);
    // After a while without any, somebody else can have been there.
    expect((await see('Test Main', T0 + 10 * MIN, MAIN, { bank: [T0 + 20 * SEC, [1351]] })).leftOut).toEqual(['bank']);
    expect(bankOf('111')).toEqual([4151]);
  });

  it('begins a new row after one that shows nobody logged in', async () => {
    await markets.change({ id: '111' }, (file) => ({ ...file, strangeAt: T0 - MIN }));
    await see('Test Main', T0);
    await see('Test Main', T0 + 20 * SEC, MAIN, { state: 'LOGIN_SCREEN' });
    expect((await see('Test Main', T0 + 40 * SEC, MAIN, { bank: [T0 + 10 * SEC, [1351]] })).leftOut).toEqual(['bank']);
  });

  it('is waited for ten minutes where a sitting shows no experience, and then it counts without', async () => {
    const bare = (at) => see('Test Main', at, null, { total: 0 });
    for (let at = T0; at < T0 + 10 * MIN; at += MIN) expect((await bare(at)).why, String(at - T0)).toBe('no-experience');
    expect((await bare(T0 + 10 * MIN)).use).toBe('take');
    // What is remembered is of the day it was seen, and the time of the last snapshot is another thing.
    expect(markets.held('111')).toMatchObject({ save: { xp: 100 * M }, judgedAt: T0 + 10 * MIN });
  });

  it('is nothing to the next one where the settings give the name to another account since', async () => {
    const LESS = { attack: 59 * M, magic: 40 * M };
    expect((await see('Test Main', T0, LESS)).why).toBe('experience');
    await markets.know({ id: '222', rsn: 'Test Main' });
    await markets.change({ id: '222' }, (file) => ({ ...file, save: saveOf(LESS, T0 - DAY) }));
    await saved(T0, ['222', 'Test Main'], ['111', 'New Name']);
    // The settings are of an earlier time than the file, so the experience has to fit as well.
    expect(said(await see('Test Main', T0 + 5 * SEC, null, { total: 99 * M + 1000 }))).toEqual(['take', null, '222']);
  });

  it('is of the newest name an account goes by', async () => {
    await restart();
    await saved(T0 - DAY, ['111', 'Test Main']);
    await see('Test Main', T0);
    await saved(T0 + MIN, ['111', 'New Name']);
    expect((await see('New Name', T0 + 30 * SEC, { attack: 59 * M, magic: 40 * M }, { world: UNLISTED })).why).toBe('not-asked');
    expect(judge.isOther('111')).toMatchObject({ why: 'not-asked', name: 'New Name' });
  });
});

describe('what the hiscores say of a snapshot that is held', () => {
  // They can list whoever had the name before, and in a Hardcore world they are not of that character at all.
  it('does not make another save of one in a Hardcore world', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await stored('111', 'Test Main');
    await hear('111', MAIN, { at: T0 - MIN });
    const held = await see('Test Main', T0, ALT, { world: HARDCORE });
    expect([said(held), held.strangeAt, markets.held('111').strangeAt]).toEqual([['hold', 'experience', '111'], 0, 0]);
    const other = await see('Test Main', T0 + HOUR, ALT);
    expect([said(other), other.strangeAt]).toEqual([['refuse', 'experience', '111'], T0 + HOUR]);
  });

  it('is not let through where it lies too far below that one as well', async () => {
    await remembered('111', { attack: 60 * M, magic: 50 * M });
    time = T0 + DAY;
    await saved(T0 + DAY, ['111', 'Test Main']);
    expect(said(await see('Test Main', T0, { attack: 30 * M, magic: 20 * M }))).toEqual(['hold', 'experience', '111']);
    expect((await hear('111', { attack: 10 * M, magic: 5 * M })).partial).toBeNull();
    // As much in all, in a skill the snapshot does not name: that says nothing of whose it is.
    expect((await hear('111', { cooking: 50 * M })).partial).toBeNull();
    expect((await hear('111', { attack: 29 * M, magic: 20 * M })).partial).not.toBeNull();
  });
});

describe('what the hiscores say of an account', () => {
  beforeEach(async () => {
    await saved(T0 - DAY, ['111', 'Test Main']);
    await stored('111', 'Test Main');
    await see('Test Main', T0 - HOUR);
  });

  it('is held against the total where they name one, and not only against the skills they rank', async () => {
    expect((await hear('111', { attack: 60 * M }, { overall: 80 * M })).partial).toBeNull();
    expect((await hear('111', { attack: 60 * M }, { overall: 95 * M })).partial).not.toBeNull();
    expect((await hear('111', { attack: 60 * M }, { overall: null })).partial).not.toBeNull();
  });

  it('is not of this character where they rank nothing of it', async () => {
    const kills = { rsn: 'Test Main', sections: { activities: { value: { Zulrah: 5 }, at: T0, source: 'hiscores' } } };
    expect(await judge.heard({ id: '111', rsn: 'Test Main' }, kills, 'main')).toEqual({ partial: null, hiscores: null });
    // Nothing is known of this one, so nothing speaks against it.
    expect((await judge.heard({ id: 'rsn:other name', rsn: 'Other Name' }, { ...kills, rsn: 'Other Name' }, 'main')).partial).not.toBeNull();
  });

  it('lets a snapshot in that they did not tell apart with their answer before', async () => {
    expect(await hear('111', null)).toEqual({ partial: null, hiscores: null });
    const less = { attack: 59 * M, magic: 40 * M };
    const file = shot('Test Main', T0, less, { world: UNLISTED });
    expect((await look(file)).use).toBe('refuse');
    expect((await hear('111', less, { at: T0 })).hiscores).toMatchObject({ xp: 99 * M });
    expect((await look(file)).use).toBe('take');
  });

  it('is not held against a snapshot that was taken by a guess, which can be of a League', async () => {
    await saved(T0, ['222', 'New One']);
    await judge.heard({ id: '222', rsn: 'New One' }, null, 'main');
    await stored('222', 'New One', LEAGUE, T0 - HOUR);
    expect((await see('New One', T0, more(LEAGUE), { world: UNLISTED })).use).toBe('take');
    expect((await hear('222', { attack: 60 * M, magic: 40 * M }, { rsn: 'New One' })).partial).not.toBeNull();
  });

  it('takes the place of the skills in the store, and what they said of the save is written down first', async () => {
    await stored('222', 'Other Name', ALT, T0 - 50 * DAY);
    expect(markets.held('222').save).toBeNull();
    // Of a character that may play elsewhere the levels are not taken (judgeMarket.test.js).
    await markets.change({ id: '222' }, (file) => ({ ...file, periods: playsIn(T0, ['main']).periods }));
    expect((await hear('222', more(ALT), { rsn: 'Other Name' })).partial).not.toBeNull();
    expect(store.get('222').sections.skills.source).toBe('hiscores');
    expect(markets.held('222').save).toMatchObject({ xp: 2 * M, skills: ALT });
  });
});

describe('what comes of a word', () => {
  const LESS = { attack: 59 * M, magic: 40 * M };
  beforeEach(async () => {
    await saved(T0 - DAY, ['111', 'Test Main']);
    await see('Test Main', T0 - HOUR);
    await markets.change({ id: '111' }, (file) => ({ ...file, isSaveSeen: true }));
    settled.length = 0;
  });

  it('counts for the one the player saw, also after others like it, and what it replaced was of another save', async () => {
    for (const seconds of [0, 5, 10]) expect((await see('Test Main', T0 + seconds * SEC, LESS)).why).toBe('experience');
    expect(await judge.claim('111')).toBe(true);
    expect(settled).toEqual([['111', { at: T0 + 10 * SEC, own: true, by: 'player' }]]);
    expect(markets.held('111')).toMatchObject({ isSaveSeen: false, strangeAt: T0 + 10 * SEC, save: { xp: 99 * M } });
    const next = await see('Test Main', T0 + 15 * SEC, LESS, { bank: [T0 - HOUR, [4151]] });
    expect([next.use, next.leftOut]).toEqual(['take', ['bank']]);
  });

  it('is taken back at once, and nobody is told of a snapshot that was not taken with it', async () => {
    await see('Test Main', T0, LESS);
    await judge.claim('111');
    settled.length = 0;
    expect(await judge.unclaim('111')).toBe(true);
    expect(judge.isOther('111')).toMatchObject({ why: 'experience' });
    expect(settled).toEqual([['111', { at: T0, own: false, by: 'player' }]]);

    await judge.claim('111');
    expect((await see('Test Main', T0 + 5 * SEC, { attack: 58 * M, magic: 40 * M })).why).toBe('experience');
    settled.length = 0;
    expect(await judge.unclaim('111')).toBe(true);
    expect(settled).toEqual([]);
  });
});

describe('what is written and who is told', () => {
  it('nothing is written of an account whose file cannot be read, and nothing is asked of it again meanwhile', async () => {
    await saved(T0 - DAY, ['111', 'Test Main']);
    await see('Test Main', T0 - HOUR);
    await lock('111');
    const change = vi.spyOn(markets, 'change');
    await see('Test Main', T0, more(MAIN), { world: UNLISTED });
    expect(change).not.toHaveBeenCalled();
  });

  it('a snapshot that is judged again with the same answer is told of once', async () => {
    await saved(T0 - DAY, ['111', 'Test Main']);
    const file = shot('Test Main', T0);
    const first = await look(file);
    await saved(T0 + HOUR, ['111', 'Test Main'], ['222', 'Other Name']);
    expect(await look(file)).toMatchObject({ use: 'take', accountId: first.accountId });
    expect(settled).toHaveLength(1);
  });

  it('a guess after a save that was seen is not seen itself', async () => {
    await saved(T0 - DAY, ['111', 'Test Main']);
    await judge.heard({ id: '111', rsn: 'Test Main' }, null, 'main');
    await see('Test Main', T0 - HOUR);
    await markets.change({ id: '111' }, (file) => ({ ...file, isSaveSeen: true, guess: null }));
    expect((await see('Test Main', T0, more(MAIN), { world: UNLISTED })).use).toBe('take');
    expect(markets.held('111').isSaveSeen).toBe(false);
  });

  it('whoever cannot take the news in a moment breaks nothing either', async () => {
    quiet = false;
    judge = createJudge({
      store, markets, useOf: (account) => useOf(account), ...noRecords, worlds: madeUpWorlds(), now: () => time, clock: { now: () => time, isWrong: () => false },
      onSettled: async () => { throw Object.assign(new Error('Test Main'), { code: 'EIO' }); },
    });
    await saved(T0 - DAY, ['111', 'Test Main']);
    expect((await see('Test Main', T0)).use).toBe('take');
    await vi.waitFor(() => expect(console.error).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(console.error.mock.calls)).toContain('EIO');
  });

  it('a profile of a League counts from the moment the settings have it, also where nobody knows when they were saved', async () => {
    await saved(NaN, ['111', 'Test Main']);
    const file = shot('Test Main', T0, MAIN, { bank: [T0 - DAY, [4151]] });
    await stored('111', 'Test Main', MAIN, T0 - HOUR, { bank: { value: { items: [{ id: 1351, quantity: 1 }] }, at: T0 - 2 * DAY, source: 'exporter' } });
    await saved(NaN, ['111', 'Test Main', true]);
    expect((await look(file)).leftOut).toEqual(['bank']);
    await saved(NaN, ['111', 'Test Main', false]);
    expect((await look(file)).leftOut).toEqual([]);
  });
});

describe('two accounts of one name', () => {
  const NAMED = 'rsn:test main';
  const answers = () => [judge.mayJoin('111', NAMED), judge.areApart('111', NAMED)];

  it('are one with the first snapshot that shows it, and what was written of that stays', async () => {
    await stored(NAMED, 'Test Main', MAIN);
    await saved(T0 - HOUR, ['111', 'Test Main']);
    expect([answers(), store.list().length]).toEqual([[false, false], 2]);
    expect((await see('Test Main', T0, more(MAIN))).use).toBe('take');
    expect(store.list().map(({ id }) => id)).toEqual(['111']);
    expect(markets.held('111').names['test main'].joined).toBe(true);
    await restart();
    expect(answers()).toEqual([true, false]);
  });

  it('are two with the first snapshot that shows that', async () => {
    await stored(NAMED, 'Test Main', MAIN);
    await saved(T0 - HOUR, ['111', 'Test Main']);
    expect((await see('Test Main', T0, { attack: 59 * M, magic: 41 * M })).use).toBe('take');
    expect([answers(), store.list().length]).toEqual([[false, true], 2]);
  });
});

describe('two calls at a time', () => {
  it('wait in line, also where the files are slow', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await stored('111', 'Test Main');
    const { change } = markets;
    vi.spyOn(markets, 'change').mockImplementation(async (...given) => {
      const answer = await change(...given);
      await new Promise((resolve) => { setTimeout(resolve, 20); });
      return answer;
    });
    const verdicts = await Promise.all([
      judge.take(shot('Test Main', T0)),
      judge.take(shot('Test Main', T0 + 5 * SEC, LEAGUE, { world: UNLISTED })),
      judge.heard({ id: '111', rsn: 'Test Main' }, answerOf('Test Main', MAIN), 'main'),
      judge.take(shot('Test Main', T0 + 5 * SEC, LEAGUE, { world: UNLISTED })),
      judge.settings({ savedAt: T0 + 2 * MIN, accounts: profiles([['111', 'New Name']]) }),
      judge.take(shot('Test Main', T0 + 6 * SEC)),
    ]);
    expect(verdicts.filter((one) => one?.use).map(said)).toEqual([
      ['take', null, '111'], ['hold', 'not-asked', '111'], ['refuse', 'experience', '111'], ['refuse', 'old-name', null],
    ]);
  });

  it('do not stop the next one where one of them failed', async () => {
    useOf = vi.fn().mockRejectedValueOnce(new TypeError('a mistake'));
    await expect(judge.take(shot('Test Main', T0))).rejects.toThrow('a mistake');
    useOf.mockResolvedValue(null);
    expect((await judge.take(shot('Test Main', T0))).why).toBe('not-asked');
  });
});

// The watch of the offers looks more often than the sync, and so before the judge has seen what it writes down.
describe('whom a sight is written down for before it is judged', () => {
  const notedAs = (rsn, at) => judge.notedAs({ rsn, timestamp: at });
  const NAMED = { id: 'rsn:test main', rsn: 'Test Main' };
  const OWN = { id: '111', rsn: 'Test Main' };

  it('is nobody before the judge has seen this sitting, also where the settings name a number', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    expect(notedAs('Test Main', T0)).toBeNull();
    await see('Test Main', T0);
    expect(notedAs('Test Main', T0 + 2 * SEC)).toEqual(OWN);
    // The next login can be of another character, and so can what comes after a gap.
    expect([notedAs('Test Main', T0 + 150 * SEC), notedAs('Test Main', T0 + 151 * SEC)]).toEqual([OWN, null]);
    await see('Test Main', T0 + MIN, MAIN, { state: 'LOGIN_SCREEN' });
    expect(notedAs('Test Main', T0 + MIN + 2 * SEC)).toBeNull();
  });

  it('is the number while the snapshot waits for the hiscores alone, or for more of the same character', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    expect(said(await judge.take(shot('Test Main', T0)))).toEqual(['hold', 'not-asked', '111']);
    expect(notedAs('Test Main', T0 + SEC)).toEqual(OWN);
  });

  it('is the name alone where two could be meant, and where another one may have it by now', async () => {
    await saved(T0 - 2 * DAY, ['111', 'Test Main'], ['222', 'Test Alt']);
    await see('Test Alt', T0 - DAY, ALT);
    await see('Test Main', T0 - DAY + HOUR, MAIN);
    expect(said(await see('Test Main', T0, more(ALT)))).toEqual(['hold', 'two-names', '111']);
    expect(notedAs('Test Main', T0 + SEC)).toEqual(NAMED);
    // The settings tell, and the same snapshot is judged anew.
    await saved(T0 + 2 * MIN, ['222', 'Test Main'], ['111', 'Test Alt']);
    await see('Test Main', T0, more(ALT));
    expect(notedAs('Test Main', T0 + SEC)).toEqual({ id: '222', rsn: 'Test Main' });
    await saved(T0 + 3 * MIN, ['222', 'Test Main'], ['111', 'Test Main']);
    await see('Test Main', T0 + 10 * SEC, more(ALT));
    expect(notedAs('Test Main', T0 + 11 * SEC)).toEqual(NAMED);
  });

  it('is the name alone where the name is not sure and what is seen does not fit the account', async () => {
    await stored('111', 'Test Main');
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0 - 30 * MIN);
    expect(said(await see('Test Main', T0, LEAGUE))).toEqual(['hold', 'experience', '111']);
    expect(notedAs('Test Main', T0 + SEC)).toEqual(NAMED);
  });

  it('is the name alone where the name is not sure and it can be another save that has all the account has', async () => {
    await stored('111', 'Test Main');
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0 - 30 * MIN);
    await hear('111', null, { at: T0 - MIN });
    expect(said(await see('Test Main', T0, { attack: 90 * M, magic: 70 * M }))).toEqual(['hold', 'in-doubt', '111']);
    expect(notedAs('Test Main', T0 + SEC)).toEqual(NAMED);
  });

  it('is the name alone where the hiscores do not know whom the number is of at first sight', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await hear('111', MAIN);
    expect(said(await see('Test Main', T0, LEAGUE, { world: UNLISTED }))).toEqual(['hold', 'first-sight', '111']);
    expect(notedAs('Test Main', T0 + SEC)).toEqual(NAMED);
  });

  it('is the number where the save alone is another one, which the notes are told of', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0 - 30 * MIN);
    // The name is sure: the settings were saved during this sitting.
    await saved(T0 + 2 * MIN, ['111', 'Test Main']);
    await see('Test Main', T0, LEAGUE);
    expect(said(await see('Test Main', T0 + 30 * SEC, LEAGUE))).toEqual(['hold', 'experience', '111']);
    expect(notedAs('Test Main', T0 + 31 * SEC)).toEqual(OWN);
  });

  it('is the number where the hiscores say for certain that it is another save, although the name is not sure', async () => {
    await stored('111', 'Test Main');
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0 - 30 * MIN);
    await hear('111', MAIN, { at: T0 - MIN });
    expect(said(await see('Test Main', T0, LEAGUE, { world: UNLISTED }))).toEqual(['refuse', 'experience', '111']);
    expect(notedAs('Test Main', T0 + SEC)).toEqual(OWN);
    expect(settled.at(-1)).toEqual(['111', { at: T0, own: false, by: 'hiscores' }]);
  });
});

describe('who is playing', () => {
  const NOBODY = { isPlaying: false, showsPlace: false, withoutProofMs: 0, settingsLooked: false };
  const place = { location: { regionId: 12850 } };

  it('is nobody the judge has not seen in this run', async () => {
    expect(judge.playing('111')).toEqual(NOBODY);
    await saved(null);
    expect(judge.playing('111')).toEqual({ ...NOBODY, settingsLooked: true });
  });

  it('is told for as long as the newest snapshot stands, with how long the sitting has gone on', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await see('Test Main', T0, MAIN, { json: place });
    expect(judge.playing('111')).toEqual({ isPlaying: true, showsPlace: true, withoutProofMs: 0, settingsLooked: true });
    await see('Test Main', T0 + 2 * MIN);
    expect(judge.playing('111')).toMatchObject({ isPlaying: true, showsPlace: false, withoutProofMs: 2 * MIN });
    time = T0 + 2 * MIN + 150 * SEC;
    expect(judge.playing('111').isPlaying).toBe(false);
    await see('Test Main', T0 + HOUR, MAIN, { state: 'LOGIN_SCREEN' });
    expect(judge.playing('111')).toMatchObject({ isPlaying: false, withoutProofMs: 0 });
  });

  it('is neither of two that the name may mean', async () => {
    await saved(T0 - HOUR, ['111', 'Test Main'], ['222', 'Test Main']);
    await see('Test Main', T0, MAIN, { json: place });
    expect(judge.playing('111')).toMatchObject({ isPlaying: false, showsPlace: false });
  });
});

// The courses of the watch of the gear (test/main/portfolio/watch.test.js), which judged by itself until now.
describe('a League in a world that is not listed, by what is remembered', () => {
  const own = (attack, magic) => ({ attack, magic });
  const total = (at, xp, world) => see('Test Main', at, null, { total: xp, world });
  beforeEach(async () => {
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await hear('111', null);
  });

  it('is told apart after a restart, also once it went past the main', async () => {
    await hear('111', {}, { overall: 200 * M });
    await total(T0, 200 * M, ORDINARY);
    await restart();
    await saved(T0 - HOUR, ['111', 'Test Main']);
    time = T0 + HOUR;
    await hear('111', null);
    expect((await total(T0 + HOUR, 150 * M, UNLISTED)).use).toBe('refuse');
    expect((await total(T0 + HOUR + 2 * MIN, 206 * M, UNLISTED)).use).toBe('refuse');
    await restart();
    await saved(T0 - HOUR, ['111', 'Test Main']);
    await hear('111', null);
    expect((await total(T0 + 3 * HOUR, 206_500_000, UNLISTED)).use).toBe('refuse');
    expect((await total(T0 + 4 * HOUR, 200_100_000, ORDINARY)).use).toBe('take');
    expect(markets.held('111').save).toMatchObject({ xp: 200_100_000, other: 206_500_000 });
  });

  it('is known by a skill it has less in, when it has more in all', async () => {
    await hear('111', own(40 * M, 20 * M));
    await see('Test Main', T0, own(40 * M, 20 * M));
    await restart();
    await saved(T0 - HOUR, ['111', 'Test Main']);
    time = T0 + DAY;
    await hear('111', null);
    expect(said(await see('Test Main', T0 + DAY, own(90 * M, 19 * M), { world: UNLISTED }))).toEqual(['refuse', 'experience', '111']);
    // With as much in every skill it can still be that one, and only a little more than the account had is the account.
    time = T0 + 2 * DAY;
    await hear('111', null);
    expect(said(await see('Test Main', T0 + 2 * DAY, own(91 * M, 20 * M), { world: UNLISTED }))).toEqual(['hold', 'in-doubt', '111']);
    expect(said(await see('Test Main', T0 + 3 * DAY, own(41 * M, 30 * M), { world: UNLISTED }))).toEqual(['take', null, '111']);
    expect(markets.held('111').save).toMatchObject({ xp: 71 * M, skills: own(41 * M, 30 * M), other: 109 * M });
  });

  it('comes between two snapshots of the main, also in the same world', async () => {
    const uses = [];
    await hear('111', MAIN, { at: T0 - HOUR });
    for (const [seconds, skills] of [[0, MAIN], [5, MAIN], [10, LEAGUE], [15, MAIN]]) {
      uses.push((await see('Test Main', T0 + seconds * SEC, skills, { world: UNLISTED })).use);
    }
    expect(uses).toEqual(['take', 'take', 'refuse', 'take']);
  });

  it('is not learned from a snapshot without experience, which says nothing of the next one either', async () => {
    await total(T0, 200 * M, ORDINARY);
    await total(T0 + HOUR, 5 * M, UNLISTED);
    expect((await see('Test Main', T0 + HOUR + 5 * SEC, null, { total: 0, world: UNLISTED })).why).toBe('no-experience');
    expect((await total(T0 + HOUR + 10 * SEC, 200 * M + 10, UNLISTED)).use).toBe('refuse');
    expect(markets.held('111').save.other).toBe(200 * M + 10);
  });

  it('is judged by the last seconds before a logout as little as by a guess: the hiscores may know more', async () => {
    await see('Test Main', T0, MAIN, { world: ORDINARY });
    await hear('111', more(MAIN, 200), { at: T0 + 6 * SEC });
    expect((await see('Test Main', T0 + 5 * SEC, more(MAIN, 80), { world: UNLISTED })).use).toBe('take');
  });
});

// An account of little experience, and a League under its number and name that has more in every skill. Nothing in a file of the
// plugin says which of the two it is of.
describe('a League that has all the account has, and more', () => {
  const LOW = { attack: 100_000, magic: 50_000, cooking: 20_000 };
  const PAST = { attack: 5 * M, magic: 2 * M, cooking: M };
  const settings = (savedAt, hasProfile = false) => saved(savedAt, ['111', 'Test Main', hasProfile]);
  // With an answer of the hiscores where it waits for one, null for none.
  async function seeWith(answer, at, skills, fields) {
    const snapshot = shot('Test Main', at, skills, fields);
    time = Math.max(time, at);
    let verdict = await judge.take(snapshot);
    if (verdict.why === 'not-asked') {
      await hear('111', answer);
      verdict = await judge.take(snapshot);
    }
    if (verdict.use === 'take') await store.apply(verdict.partial);
    return verdict;
  }

  it.each([
    ['a world that is not listed', UNLISTED, false], ['a world the list still calls an ordinary one, and RuneLite knows it', ORDINARY, true],
  ])('stays out in %s, and the account goes on as it was', async (_label, world, hasProfile) => {
    await settings(T0 - HOUR, hasProfile);
    await stored('111', 'Test Main', LOW);
    await see('Test Main', T0 - HOUR, LOW, { bank: [T0 - HOUR, [4151]] });
    for (const [answer, at] of [[null, T0], [LOW, T0 + 30 * MIN]]) {
      if (answer !== null) await hear('111', answer, { at });
      const league = await seeWith(answer, at + SEC, PAST, { world, bank: [at + SEC, [1351]] });
      expect(said(league)).toEqual(['hold', 'in-doubt', '111']);
      expect(judge.isOther('111')).toMatchObject({ why: 'in-doubt', canClaim: true, isKnown: true });
    }
    expect([bankOf('111'), attackOf('111'), markets.held('111').save.xp]).toEqual([[4151], 100_000, sumOf(LOW)]);
    const back = await seeWith(LOW, T0 + 2 * HOUR, more(LOW, 1000), { bank: [T0 + 31 * MIN, [1351]] });
    expect([back.use, back.leftOut, bankOf('111')]).toEqual(['take', ['bank'], [4151]]);
  });

  // It was refused with less than the account has, and it is the same sitting.
  it.each([[UNLISTED], [ORDINARY]])('is not taken for the account as it grows past it, in world %i', async (world) => {
    await settings(T0 - HOUR);
    await stored('111', 'Test Main', LOW);
    await hear('111', LOW, { at: T0 - MIN });
    const course = [
      { attack: 90_000, magic: 10_000, cooking: 5000 }, { attack: 300_000, magic: 40_000, cooking: 19_000 },
      { attack: 400_000, magic: 60_000, cooking: 21_000 }, { attack: 500_000, magic: 70_000, cooking: 30_000 },
    ];
    for (const [minute, skills] of course.entries()) {
      expect((await seeWith(LOW, T0 + minute * MIN, skills, { world })).use, `minute ${minute}`).not.toBe('take');
    }
    expect([attackOf('111'), markets.held('111').save.xp]).toEqual([100_000, sumOf(LOW)]);
  });

  // The first minutes of the first League ever: RuneLite writes a profile of it once a plugin has something to keep there.
  it('is given up once RuneLite names it, where it was taken since nothing spoke of it', async () => {
    await settings(T0 + SEC);
    expect((await seeWith(null, T0, PAST)).use).toBe('take');
    expect((await seeWith(null, T0 + MIN, more(PAST))).use).toBe('take');
    await settings(T0 + 90 * SEC, true);
    expect(said(await seeWith(null, T0 + 2 * MIN, more(PAST, 20_000)))).toEqual(['hold', 'first-sight', '111']);
    expect((await seeWith(LOW, T0 + HOUR, LOW)).use).toBe('take');
    expect(markets.held('111').save.xp).toBe(sumOf(LOW));
  });

  // What nothing proved is no proof of itself, and GearScape is not open all the time.
  describe.each([[false], [true]])('that was taken since nothing spoke of it, and GearScape started anew: %s', (isAnew) => {
    const goOn = async () => { if (isAnew) await restart(); };

    it('is given up once RuneLite names it, and the account is what it was', async () => {
      await settings(T0 - HOUR);
      await stored('111', 'Test Main', LOW);
      await see('Test Main', T0 - HOUR, LOW);
      expect((await seeWith(null, T0, PAST)).use).toBe('take');
      expect((await seeWith(null, T0 + MIN, more(PAST))).use).toBe('take');
      expect(markets.held('111')).toMatchObject({ save: { xp: sumOf(PAST) + 10_000 }, guess: { before: { xp: sumOf(LOW), skills: LOW } } });
      await goOn();
      await settings(T0 + 90 * SEC, true);
      expect(said(await seeWith(null, T0 + 2 * MIN, more(PAST, 20_000)))).toEqual(['hold', 'in-doubt', '111']);
      expect((await seeWith(null, T0 + HOUR, more(LOW))).use).toBe('take');
      expect(markets.held('111')).toMatchObject({ save: { xp: sumOf(LOW) + 10_000 }, guess: null });
      await goOn();
      await settings(T0 + HOUR + MIN, true);
      expect((await seeWith(null, T0 + 2 * HOUR, more(PAST, 30_000))).use).not.toBe('take');
      expect((await seeWith(null, T0 + 3 * HOUR, more(LOW, 20_000))).use).toBe('take');
    });

    it('is given up as the first thing that was seen of the account too', async () => {
      await settings(T0 - HOUR);
      expect((await seeWith(null, T0, PAST)).use).toBe('take');
      expect(markets.held('111').guess).toEqual({ before: null });
      await goOn();
      await settings(T0 + 90 * SEC, true);
      expect(said(await seeWith(null, T0 + 2 * MIN, more(PAST)))).toEqual(['hold', 'first-sight', '111']);
      expect((await seeWith(LOW, T0 + HOUR, LOW)).use).toBe('take');
      expect(markets.held('111')).toMatchObject({ save: { xp: sumOf(LOW) }, guess: null });
    });

    it('is given up once the hiscores have less, with no word of it in the settings', async () => {
      await settings(T0 - HOUR);
      await stored('111', 'Test Main', LOW);
      await see('Test Main', T0 - HOUR, LOW);
      expect((await seeWith(null, T0, PAST)).use).toBe('take');
      await goOn();
      expect((await hear('111', LOW, { at: T0 + HOUR })).partial).not.toBeNull();
      expect((await seeWith(LOW, T0 + HOUR + MIN, more(LOW))).use).toBe('take');
      expect(markets.held('111')).toMatchObject({ save: { xp: sumOf(LOW) + 10_000 }, guess: null });
    });

    it('is no more in doubt once the hiscores have it', async () => {
      await settings(T0 - HOUR);
      expect((await seeWith(null, T0, PAST)).use).toBe('take');
      await goOn();
      await hear('111', PAST, { at: T0 + HOUR });
      expect((await seeWith(PAST, T0 + HOUR + MIN, more(PAST))).use).toBe('take');
      expect(markets.held('111').guess).toBeNull();
      await goOn();
      await settings(T0 + 2 * HOUR, true);
      expect((await seeWith(null, T0 + 3 * HOUR, more(PAST, 20_000))).use).toBe('take');
    });
  });

  it('is as much in doubt as before when the player takes their word back', async () => {
    await settings(T0 - HOUR);
    await stored('111', 'Test Main', LOW);
    await see('Test Main', T0 - HOUR, LOW);
    expect((await seeWith(null, T0, PAST)).use).toBe('take');
    const { save, guess } = markets.held('111');
    expect(guess).toMatchObject({ before: { xp: sumOf(LOW) } });
    expect(said(await seeWith(null, T0 + HOUR, more(LOW)))).toEqual(['hold', 'experience', '111']);
    expect(await judge.claim('111')).toBe(true);
    expect(markets.held('111')).toMatchObject({ save: { xp: sumOf(LOW) + 10_000 }, guess: null, claimed: { before: save, guess } });
    expect(await judge.unclaim('111')).toBe(true);
    expect(markets.held('111')).toMatchObject({ save, guess, claimed: null });
    await settings(T0 + 2 * HOUR, true);
    expect((await seeWith(null, T0 + 3 * HOUR, more(PAST))).use).toBe('hold');
    expect((await seeWith(null, T0 + 4 * HOUR, more(LOW, 20_000))).use).toBe('take');
  });

  it('lets the player say that it is the account after all, and asks no more', async () => {
    await settings(T0 - HOUR, true);
    await stored('111', 'Test Main', LOW);
    await see('Test Main', T0 - HOUR, LOW);
    expect((await seeWith(LOW, T0, PAST)).use).toBe('hold');
    expect(await judge.claim('111')).toBe(true);
    for (const minutes of [1, 2, 60, 24 * 60]) expect((await seeWith(LOW, T0 + minutes * MIN, more(PAST, minutes))).use).toBe('take');
  });

  // The account may have been played elsewhere since they were asked, and a logout lies between.
  it('has the hiscores asked where they were not, and again where that is more than twenty minutes ago', async () => {
    await settings(T0 - HOUR, true);
    await stored('111', 'Test Main', LOW);
    const play = (at, skills) => {
      time = at;
      return judge.take(shot('Test Main', at, skills));
    };
    expect([(await play(T0, PAST)).why, judge.waiting()]).toEqual(['not-asked', ['111']]);
    await hear('111', LOW);
    expect([(await play(T0 + 20 * MIN, PAST)).why, judge.waiting()]).toEqual(['in-doubt', []]);
    expect([(await play(T0 + 21 * MIN, PAST)).why, judge.waiting()]).toEqual(['not-asked', ['111']]);
    await hear('111', PAST);
    expect((await play(T0 + 21 * MIN, PAST)).use).toBe('take');
  });

  // At some moment it has a little more than the account, and nothing else than what it had before tells that it is another one.
  describe('is not taken as it comes past the account within a sitting', () => {
    const course = async (answer, totals, fields = {}) => {
      const uses = [];
      for (const [minute, by] of totals.entries()) {
        const skills = more(LOW, by);
        // The name is sure by now, so that alone keeps nothing out.
        if (minute === 2) await settings(T0 + 100 * SEC, true);
        uses.push((await seeWith(answer, T0 + minute * MIN, fields.total ? null : skills, { ...fields, total: sumOf(skills) })).use);
      }
      return uses;
    };

    it.each([[true], [false]])('as it is remembered, by the total alone: %s', async (total) => {
      await settings(T0 - HOUR, true);
      await stored('111', 'Test Main', LOW);
      await see('Test Main', T0 - HOUR, LOW);
      expect(await course(null, [-40_000, -20_000, -500, 500, 1000], { total })).not.toContain('take');
      expect(markets.held('111').save.xp).toBe(sumOf(LOW));
    });

    it.each([[true], [false]])('as the hiscores have it at first sight, by the total alone: %s', async (total) => {
      await settings(T0 - HOUR, true);
      expect(await course(LOW, [-40_000, -20_000, -500, 500, 1000], { total })).not.toContain('take');
      expect(markets.held('111').save).toBeNull();
    });
  });

  // It is remembered, the account was told to be another one by it, and the next evening it shows again.
  it('is not proved by itself after it was taken by a guess', async () => {
    await settings(T0 - HOUR);
    expect((await seeWith(null, T0, PAST)).use).toBe('take');
    expect((await seeWith(null, T0 + HOUR, LOW, { world: UNLISTED })).use).toBe('refuse');
    await restart();
    await settings(T0 + DAY);
    expect(said(await seeWith(null, T0 + DAY, more(PAST)))).toEqual(['hold', 'in-doubt', '111']);
    await hear('111', LOW, { at: T0 + DAY + MIN });
    expect((await seeWith(LOW, T0 + 2 * DAY, more(LOW))).use).toBe('take');
  });

  it.each([['nothing', false], ['the account', true]])('changes nothing of what is remembered while it waits for the hiscores, where %s was known before the guess', async (_label, isKnownBefore) => {
    await settings(T0 - HOUR);
    if (isKnownBefore) {
      await hear('111', LOW, { at: T0 - HOUR });
      expect((await see('Test Main', T0 - HOUR + MIN, LOW)).use).toBe('take');
    }
    expect((await seeWith(null, T0, PAST)).use).toBe('take');
    expect(markets.held('111').guess).toMatchObject({ before: isKnownBefore ? { xp: sumOf(LOW) } : null });
    await restart();
    await settings(T0 + DAY, true);
    const { save, guess } = markets.held('111');
    time = T0 + DAY;
    expect((await judge.take(shot('Test Main', T0 + DAY, more(PAST)))).why).toBe('not-asked');
    expect(markets.held('111')).toMatchObject({ save, guess });
  });

  // The player's word stands for what was seen, and no answer of the hiscores brings back what was guessed before it.
  it('is the account for good once the player says so after a guess, in a world that is not listed too', async () => {
    await settings(T0 - HOUR);
    expect((await seeWith(null, T0, LOW)).use).toBe('take');
    expect((await seeWith(null, T0 + HOUR, PAST, { world: UNLISTED })).use).toBe('hold');
    expect(await judge.claim('111')).toBe(true);
    expect(markets.held('111')).toMatchObject({ save: { xp: sumOf(PAST) }, guess: null });
    await hear('111', LOW, { at: T0 + HOUR + MIN });
    expect((await seeWith(LOW, T0 + 2 * HOUR, more(PAST), { world: UNLISTED })).use).toBe('take');
  });

  // Two saves were seen under the name. That is no less so once the hiscores answer and what was guessed is given up.
  it('is not taken by an answer of the hiscores after both were seen', async () => {
    await settings(T0 - HOUR);
    expect((await seeWith(null, T0, PAST)).use).toBe('take');
    expect((await seeWith(null, T0 + HOUR, LOW, { world: UNLISTED })).use).toBe('refuse');
    await restart();
    await settings(T0 + DAY);
    const { save, guess } = markets.held('111');
    expect(said(await seeWith(LOW, T0 + DAY, more(PAST)))).toEqual(['hold', 'first-sight', '111']);
    expect(markets.held('111')).toMatchObject({ save, guess });
    expect((await seeWith(LOW, T0 + DAY + HOUR, more(LOW))).use).toBe('take');
    expect(markets.held('111')).toMatchObject({ save: { xp: sumOf(LOW) + 10_000, other: sumOf(PAST) }, guess: null });
    // Nothing keeps the account out afterwards, and the League stays where it is.
    expect((await seeWith(null, T0 + 2 * DAY, more(LOW, 20_000))).use).toBe('take');
    expect((await seeWith(null, T0 + 3 * DAY, more(PAST, 20_000))).use).toBe('hold');
  });

  // The account gained more since they were asked, so their answer has less than is known.
  it('is not the account because it has more than the hiscores had before the last sight of it', async () => {
    await settings(T0 - 2 * HOUR);
    await stored('111', 'Test Main', LOW);
    await hear('111', LOW);
    const gained = more(LOW, 30_000);
    expect((await see('Test Main', T0 + MIN, LOW)).use).toBe('take');
    expect((await see('Test Main', T0 + 10 * MIN, gained)).use).toBe('take');
    const league = shot('Test Main', T0 + 15 * MIN, more(LOW, 15_000));
    time = T0 + 15 * MIN;
    await settings(time);
    expect([(await judge.take(league)).why, judge.waiting()]).toEqual(['not-asked', ['111']]);
    // No answer is not that one.
    await hear('111', null);
    expect((await judge.take(league)).use).toBe('hold');
    await hear('111', gained);
    expect((await judge.take(league)).use).not.toBe('take');
    expect(markets.held('111').save.xp).toBe(sumOf(gained));
  });

  // The account came back with much more, which nothing proved yet. What the hiscores said before that cannot tell what it was.
  describe('is held against what was taken since the hiscores answered', () => {
    const GREW = { attack: 1.5 * M, magic: M, cooking: 100_000 };
    beforeEach(async () => {
      await settings(T0 - HOUR);
      await hear('111', LOW);
      expect((await see('Test Main', T0 + MIN, LOW)).use).toBe('take');
      expect((await see('Test Main', T0 + 10 * MIN, GREW)).use).toBe('take');
      expect(markets.held('111')).toMatchObject({ save: { xp: sumOf(GREW) }, guess: { before: { xp: sumOf(LOW) } } });
      time = T0 + 15 * MIN;
    });

    it.each([['near what they said', 10_000], ['above it', 60_000]])('%s', async (_label, by) => {
      const league = shot('Test Main', T0 + 15 * MIN, more(LOW, by));
      expect([(await judge.take(league)).why, judge.waiting()]).toEqual(['not-asked', ['111']]);
      await hear('111', null);
      expect((await judge.take(league)).use).toBe('hold');
      await hear('111', GREW);
      expect(said(await judge.take(league))).toEqual(['hold', 'in-doubt', '111']);
      expect(markets.held('111').strangeAt).toBe(league.timestamp);
      // The plugin gives a copy of the bank of the other one with the account.
      const back = await see('Test Main', T0 + 25 * MIN, more(GREW), { bank: [T0 + 14 * MIN, [1351]] });
      expect([back.use, back.leftOut]).toEqual(['take', ['bank']]);
      expect(markets.held('111')).toMatchObject({ save: { xp: sumOf(GREW) + 10_000 }, guess: null });
    });

    it('also where RuneLite names another mode by now', async () => {
      await settings(time, true);
      const league = shot('Test Main', T0 + 15 * MIN, more(LOW, 60_000));
      expect((await judge.take(league)).why).toBe('not-asked');
      await hear('111', GREW);
      expect((await judge.take(league)).use).toBe('hold');
    });
  });

  // It began near what was known, and from there on each one follows on the account's own.
  it('is no reason to stop an account that grows fast, in a world that is not listed', async () => {
    await settings(T0 - HOUR, true);
    await stored('111', 'Test Main', LOW);
    await see('Test Main', T0 - HOUR, LOW);
    for (const [minute, by] of [20_000, 60_000, 200_000, 900_000].entries()) {
      expect((await seeWith(null, T0 + minute * MIN, more(LOW, by), { world: UNLISTED })).use, `minute ${minute}`).toBe('take');
    }
    expect(markets.held('111').save.xp).toBe(sumOf(LOW) + 900_000);
  });

  // What was taken near the account turned out to be the other one. What is known of that one is not lost with the next snapshot.
  it('stays known once the hiscores told it from the account', async () => {
    const grown = more(MAIN, 50 * M);
    await settings(T0 - HOUR);
    await stored('111', 'Test Main');
    await see('Test Main', T0 - HOUR, MAIN);
    await hear('111', null, { at: T0 - MIN });
    expect((await see('Test Main', T0, more(MAIN, 50_000), { world: UNLISTED })).use).toBe('take');
    await hear('111', grown, { at: T0 + MIN });
    expect(said(await see('Test Main', T0 + 2 * MIN, more(MAIN, 60_000), { world: UNLISTED }))).toEqual(['refuse', 'experience', '111']);
    for (const minutes of [60, 61]) {
      expect((await seeWith(grown, T0 + minutes * MIN, more(grown, minutes), { world: UNLISTED })).use).toBe('take');
      expect(markets.held('111').save).toMatchObject({ xp: sumOf(grown) + minutes, other: sumOf(MAIN) + 60_000 });
    }
  });

  // The hiscores are told at every logout, so what was gained elsewhere is in them.
  it('is no reason to keep out an account that was played elsewhere', async () => {
    await settings(T0 - HOUR, true);
    await stored('111', 'Test Main', LOW);
    await see('Test Main', T0 - HOUR, LOW);
    await hear('111', PAST, { at: T0 - MIN });
    for (const world of [ORDINARY, UNLISTED]) expect((await seeWith(PAST, T0, more(PAST), { world })).use).toBe('take');
  });
});
