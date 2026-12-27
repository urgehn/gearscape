// Where a character plays, as the judge concludes it from what RuneLite shows, with the real accounts, market files, purchases,
// trades and notes in a folder of their own (main/accounts.js). Whose save a snapshot shows is in judge.test.js, and the rules
// of a market one by one are in shared/market/settle.test.js. Here it is held to that nothing settles a market but a snapshot
// that is taken for the account, and that no snapshot of the other market gets into a main.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccounts } from '../../../src/main/accounts.js';
import { parseExporterSnapshot } from '../../../src/main/sync/exporter.js';
import { SURELY_BEFORE } from '../../../src/shared/market/markets.js';
import { answer } from '../../../src/shared/market/settle.js';
import { addEntry, seeOffers } from '../../../src/shared/portfolio/book.js';
import { startTrade } from '../../../src/shared/trading/ledger.js';
import { madeUpWorlds } from './worlds.js';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const M = 1_000_000;
const T0 = Date.UTC(2026, 11, 28, 12);

const [ORDINARY, HARDCORE, OTHER, UNLISTED] = [302, 634, 345, 999];
// Pieces of the map: two on the surface, a house, a cave, and the island a new character begins on.
const [TOWN, FIELD, HOUSE, CAVE, ISLAND] = [12850, 12853, 7513, 12442, 12336];

const MAIN = { attack: 60 * M, magic: 40 * M };
const HARD = { attack: 15 * M, magic: 10 * M };
const NAME = 'Test Main';

let dir;
let time;
let certain; // whether a server said what time it is
let isWrong; // whether it said that the clock of the computer is wrong
let worlds;
let accounts;
let changes; // what the market files told
let quiet;
const consoles = ['log', 'info', 'warn', 'error', 'debug'];

async function start() {
  accounts = createAccounts({
    dir, app: '2.4.2-beta.16', worlds, now: () => time, clock: { now: () => (certain ? time : null), isWrong: () => isWrong },
    onMarketChange: (...given) => changes.push(given),
  });
  await accounts.load();
}
async function restart() {
  accounts.close();
  await start();
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-judge-market-'));
  [time, certain, isWrong, worlds, changes, quiet] = [T0, true, false, madeUpWorlds(), [], true];
  for (const name of consoles) vi.spyOn(console, name).mockImplementation(() => {});
  await start();
});

afterEach(async () => {
  accounts.close();
  if (quiet) for (const name of consoles) expect(console[name]).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

const sumOf = (skills) => Object.values(skills).reduce((sum, xp) => sum + xp, 0);
const more = (skills, by = 10_000) => ({ ...skills, attack: skills.attack + by });

function shot(rsn, at, skills, { world = ORDINARY, region = TOWN, state = 'LOGGED_IN', bank = null, json = {} } = {}) {
  const snapshot = parseExporterSnapshot({
    schemaVersion: '1.3.0', rsn, timestamp: at, gameState: state, world, location: { regionId: region }, totalXp: sumOf(skills),
    skills: Object.fromEntries(Object.entries(skills).map(([name, xp]) => [name, { level: 50, xp }])),
    ...(bank && { bank: { loaded: true, lastSeenTimestamp: at, fromCache: false, items: bank.map((id) => ({ id, quantity: 1 })) } }), ...json,
  });
  expect(snapshot.ok).toBe(true);
  return snapshot;
}

// The settings of RuneLite, as the sync has them judged and stored. older: the numbers with a trade from before the opening.
async function saved(savedAt, list, { older = [] } = {}) {
  const given = list.map(([accountHash, rsn]) => ({
    accountHash, rsn, otherModes: false, tradedBefore: older.includes(accountHash), partial: { accountHash, rsn, sections: {} },
  }));
  await accounts.judge.settings({ savedAt, accounts: given });
  for (const { partial } of given) {
    await accounts.markets.know({ id: partial.accountHash, rsn: partial.rsn });
    await accounts.store.apply(partial);
  }
}

// What the sync does with a snapshot, asking the hiscores where it waits for them. ranked: what they say, null for nobody.
async function look(snapshot, ranked = null) {
  time = Math.max(time, snapshot.timestamp);
  let verdict = await accounts.judge.take(snapshot);
  if (verdict.why === 'not-asked') {
    await hear(verdict.accountId, ranked, { rsn: snapshot.rsn });
    verdict = await accounts.judge.take(snapshot);
  }
  if (verdict.use === 'take') await accounts.store.apply(verdict.partial);
  return verdict;
}
async function hear(id, skills, { rsn = NAME, at = time, table = 'main' } = {}) {
  const row = (xp) => ({ level: 50, xp, rank: 1 });
  const value = skills && { overall: row(sumOf(skills)), ...Object.fromEntries(Object.entries(skills).map(([name, xp]) => [name, row(xp)])) };
  const bosses = { value: { zulrah: 3 }, at, source: 'hiscores' };
  const answer = await accounts.judge.heard({ id, rsn }, skills && { rsn, sections: { skills: { value, at, source: 'hiscores' }, bosses } }, table);
  if (answer.partial !== null) await accounts.store.apply({ ...answer.partial, accountId: id });
  return answer;
}

// A character that walks from one piece of the map into another, thirty seconds later. → the verdict of the second look.
async function walk(rsn, at, skills, { regions = [TOWN, FIELD], ...rest } = {}) {
  let verdict = null;
  for (const [index, region] of regions.entries()) verdict = await look(shot(rsn, at + index * 30 * SEC, skills, { ...rest, region }));
  return verdict;
}

const marketOf = (id = '111') => accounts.markets.marketOf(id);
const fileOf = (id = '111') => accounts.markets.held(id);
const periodsOf = (id) => fileOf(id).periods.map(({ market, basis }) => [market, basis]);
const kindsOf = (id) => fileOf(id).events.map(({ kind }) => kind);
const say = (id, given) => accounts.markets.change({ id }, given);
// The player says where the account plays, as the market desk writes it down.
const answers = (market, when = 'since') => say('111', (file, { newId }) => answer(file, { market, when }, { now: time, newId }).file);
const isRefused = { use: 'refuse', why: 'hardcore-on-main', partial: null, period: null };

// What is stored of an account, all of it, by the names of its files.
async function stored(id) {
  const found = {};
  for (const folder of ['accounts', 'market', 'portfolio', 'gear-use', 'trades']) {
    for (const name of await fs.readdir(path.join(dir, folder)).catch(() => [])) {
      if (name.startsWith(id)) found[`${folder}/${name}`] = await fs.readFile(path.join(dir, folder, name), 'utf8');
    }
  }
  return found;
}

describe('a character of whom nothing is known yet', () => {
  beforeEach(() => saved(T0 - HOUR, [['111', NAME]]));

  it('that walks about in an ordinary world plays in the main game', async () => {
    const first = await look(shot(NAME, T0, MAIN));
    expect([first.use, first.period, marketOf()]).toEqual(['take', null, 'unknown']);
    const second = await look(shot(NAME, T0 + 30 * SEC, MAIN, { region: FIELD }));
    expect([second.use, marketOf(), periodsOf('111')]).toEqual(['take', 'main', [['main', 'seen']]]);
    // It reaches into the open past, so no offer is cut because of it.
    expect(second.period).toEqual({ id: fileOf().periods[0].id, since: null });
    expect(fileOf().periods[0]).toMatchObject({ from: { after: null, by: T0 + 30 * SEC }, last: T0 + 30 * SEC });
    expect(changes).toEqual([['111', { isNewMarket: true, isNewStamp: true }]]);
    // Each one of the same stay is a proof from here on.
    await look(shot(NAME, T0 + MIN, MAIN, { region: FIELD }));
    expect(fileOf().periods[0].last).toBe(T0 + MIN);
  });

  it('that walks about in a Hardcore world plays there', async () => {
    const verdict = await walk(NAME, T0, HARD, { world: HARDCORE });
    expect([verdict.use, marketOf(), verdict.period.since]).toEqual(['take', 'hardcore', null]);
  });

  it('is of the main game or of Hardcore Worlds after a restart as well', async () => {
    await walk(NAME, T0, HARD, { world: HARDCORE });
    await restart();
    expect([marketOf(), periodsOf('111')]).toEqual(['hardcore', [['hardcore', 'seen']]]);
    expect(changes.length).toBe(1);
  });

  // Death's Office may lie on any piece of the map, and the island is where a Hardcore character begins too.
  it.each([
    ['one place', { regions: [TOWN, TOWN, TOWN] }], ['a house', { regions: [HOUSE, HOUSE + 1] }], ['a cave', { regions: [CAVE, CAVE + 1] }],
    ['the island', { regions: [ISLAND, ISLAND + 1] }], ['the island and one place', { regions: [ISLAND, TOWN] }], ['a house and one place', { regions: [HOUSE, TOWN] }],
    ['no known place', { regions: [null, null] }], ['a world nobody listed', { world: UNLISTED }],
  ])('that is seen in %s alone settles nothing', async (_name, given) => {
    await hear('111', HARD);
    const verdict = await walk(NAME, T0, HARD, given);
    expect([verdict.use, verdict.period, marketOf(), fileOf().periods]).toEqual(['take', null, 'unknown', []]);
  });

  it('has to be seen in both places during one stay in the world', async () => {
    const sees = (at, region, given = {}) => look(shot(NAME, at, HARD, { region, ...given }));
    await sees(T0, TOWN);
    // More than the plugin leaves between two files of one who is logged in.
    await sees(T0 + 151 * SEC, FIELD);
    expect(marketOf()).toBe('unknown');
    await sees(T0 + 3 * MIN, TOWN, { world: 303 });
    await sees(T0 + 4 * MIN, TOWN, { world: 303 });
    await sees(T0 + 5 * MIN, FIELD, { state: 'LOGIN_SCREEN' });
    await sees(T0 + 6 * MIN, TOWN);
    expect(marketOf()).toBe('unknown');
    // The place before the cave still counts, since they stayed in the world.
    await sees(T0 + 7 * MIN, CAVE);
    expect(marketOf()).toBe('unknown');
    await sees(T0 + 8 * MIN, FIELD);
    expect(marketOf()).toBe('main');
  });

  it('is not settled by two characters who stood in two places', async () => {
    await saved(T0 + 5 * MIN, [['111', NAME]]);
    // The hiscores knew it in an earlier run of the app, and say nothing in this one.
    await hear('111', MAIN);
    await look(shot(NAME, T0 - HOUR, MAIN));
    await restart();
    await saved(T0 + 5 * MIN, [['111', NAME]]);
    await look(shot(NAME, T0, MAIN));
    const other = await look(shot(NAME, T0 + 30 * SEC, HARD, { region: FIELD }));
    expect([other.use, marketOf()]).toEqual(['hold', 'unknown']);
    const third = await look(shot(NAME, T0 + MIN, more(MAIN), { region: FIELD }));
    expect([third.use, marketOf()]).toEqual(['take', 'unknown']);
  });

  it('is settled by the same file once it is known what time it is', async () => {
    certain = false;
    await walk(NAME, T0, HARD, { world: HARDCORE });
    expect(marketOf()).toBe('unknown');
    certain = true;
    const verdict = await look(shot(NAME, T0 + 30 * SEC, HARD, { world: HARDCORE, region: FIELD }));
    expect([verdict.use, marketOf()]).toEqual(['take', 'hardcore']);
  });

  it('is not settled by levels, a rank or a mode', async () => {
    await hear('111', HARD);
    expect((await look(shot(NAME, T0, HARD, { world: UNLISTED, json: { accountType: 'HARDCORE_IRONMAN' } }))).use).toBe('take');
    expect(marketOf()).toBe('unknown');
    // A hardcore ironman of the main game is a main.
    await walk(NAME, T0 + HOUR, HARD, { json: { accountType: 'HARDCORE_IRONMAN' } });
    expect(marketOf()).toBe('main');
  });

  it('is settled at first sight on Hardcore Worlds also where the hiscores have an older main of that name', async () => {
    await saved(T0 + 2 * MIN, [['111', NAME]]);
    await hear('111', { attack: 50 * M, magic: 40 * M });
    const verdict = await walk(NAME, T0, HARD, { world: HARDCORE });
    expect([verdict.use, marketOf()]).toEqual(['take', 'hardcore']);
  });
});

describe('a main', () => {
  beforeEach(async () => {
    await saved(T0 - HOUR, [['111', NAME]]);
    await walk(NAME, T0 - 30 * MIN, MAIN, { bank: [4151] });
    await saved(T0 + HOUR, [['111', NAME]]);
    changes.length = 0;
  });

  // The number of one player has a save of its own there, and a sure name in a Hardcore world would let anything in.
  it('takes nothing from a Hardcore world: not at first sight, not after a walk, not after a restart', async () => {
    expect(marketOf()).toBe('main');
    const before = [accounts.store.get('111'), fileOf()];
    for (const again of [async () => {}, restart, async () => {}]) {
      await again();
      await saved(T0 + HOUR, [['111', NAME]]);
      time += MIN;
      expect(await walk(NAME, time, HARD, { world: HARDCORE, bank: [1511] })).toMatchObject(isRefused);
    }
    expect(accounts.store.get('111')).toEqual(before[0]);
    const { strangeAt, names, ...rest } = fileOf();
    expect(rest).toEqual(Object.fromEntries(Object.entries(before[1]).filter(([key]) => !['strangeAt', 'names'].includes(key))));
    expect([strangeAt, changes]).toEqual([time, []]);
  });

  it('is asked by nobody whether that is its own save: it is not', async () => {
    await walk(NAME, T0, HARD, { world: HARDCORE });
    expect(accounts.judge.isOther('111')).toMatchObject({ why: 'hardcore-on-main', canClaim: false });
    expect(await accounts.judge.claim('111')).toBe(false);
  });

  it('is a main still when it walks about in an ordinary world again, and what was seen last is noted', async () => {
    await walk(NAME, T0, HARD, { world: HARDCORE });
    const { period } = await walk(NAME, T0 + 10 * MIN, more(MAIN));
    expect([periodsOf('111'), kindsOf('111'), fileOf().periods[0].last]).toEqual([[['main', 'seen']], [], T0 + 10 * MIN + 30 * SEC]);
    expect(period.since).toBeNull();
    expect(changes).toEqual([]);
  });

  it('that a newer list of worlds would call something else stays what it is after a restart', async () => {
    const { stamp, file } = { stamp: accounts.markets.stampOf('111'), file: fileOf() };
    worlds = madeUpWorlds({ hardcore: [ORDINARY] });
    await restart();
    await saved(T0 + HOUR, [['111', NAME]]);
    // The last file lies there still.
    await look(shot(NAME, T0 - 30 * MIN + 30 * SEC, MAIN, { region: FIELD, bank: [4151] }));
    expect([fileOf().periods, accounts.markets.stampOf('111')]).toEqual([file.periods, stamp]);
  });

  it('is not taken for another one while its market file cannot be read', async () => {
    accounts.close();
    const file = path.join(dir, 'market', '111.json');
    await fs.rename(file, `${file}.held`);
    await fs.rename(`${file}.bak`, `${file}.bak.held`).catch(() => {});
    await fs.mkdir(file);
    quiet = false;
    await start();
    await saved(T0 + HOUR, [['111', NAME]]);
    const verdict = await walk(NAME, T0 + 2 * HOUR, HARD, { world: HARDCORE, bank: [1511] });
    expect([verdict.use, verdict.partial, accounts.store.get('111').sections.bank.value.items[0].id]).toEqual(['hold', null, 4151]);
  });
});

describe('a main that was started anew on Hardcore Worlds', () => {
  const FEW = { attack: 30_000, magic: 10_000 };
  const NONE = { attack: 800, magic: 100 };
  const begin = async (skills = FEW) => {
    await saved(T0 - HOUR, [['111', NAME]]);
    await walk(NAME, T0 - 30 * MIN, skills);
    await saved(T0 + 5 * MIN, [['111', NAME]]);
    expect(marketOf()).toBe('main');
  };

  it('has so little that the first conclusion is put right', async () => {
    await begin();
    // Until it has walked about there it is taken for somebody else.
    expect(await look(shot(NAME, T0, NONE, { world: HARDCORE }))).toMatchObject(isRefused);
    const verdict = await look(shot(NAME, T0 + 30 * SEC, NONE, { world: HARDCORE, region: FIELD }));
    expect([verdict.use, periodsOf('111'), kindsOf('111')]).toEqual(['take', [['hardcore', 'seen']], ['correction']]);
    expect(accounts.store.get('111').sections.skills.value.attack.xp).toBe(800);
  });

  it.each([
    ['one purchase was written down', FEW, NONE, () => accounts.files.book.change({ id: '111' }, (book) => addEntry(book, { side: 'buy', itemId: 4151, quantity: 1, price: 2 * M, day: null }, { now: T0, id: 'e1' }))],
    ['one trade was started', FEW, NONE, () => accounts.trades.change({ id: '111' }, (ledger) => startTrade(ledger, { itemId: 4151, name: 'Abyssal whip', plan: null }, { now: T0, id: 't1' }))],
    ['one offer was seen', FEW, NONE, () => accounts.files.book.change({ id: '111' }, (book) => ({ book: seeOffers(book, {
      at: T0 - MIN, offers: [{ slot: 1, side: 'sell', itemId: 385, listed: 700, total: 100, done: 10, spent: 7000, state: 'running' }],
    }, { before: [], loginBefore: false, isGear: () => true, newId: () => 'o1' }) }))],
    ['it had more than that before', { attack: 90_001, magic: 10_000 }, NONE, async () => {}],
    ['it has more than that now', FEW, { attack: 90_001, magic: 10_000 }, async () => {}],
  ])('is another character where %s', async (_name, before, now, prepare) => {
    await begin(before);
    await prepare();
    expect(await walk(NAME, T0, now, { world: HARDCORE })).toMatchObject(isRefused);
    expect(periodsOf('111')).toEqual([['main', 'seen']]);
  });

  it('is another character where its records cannot be read', async () => {
    await begin();
    await fs.mkdir(path.join(dir, 'portfolio', '111.json'), { recursive: true });
    quiet = false;
    expect(await walk(NAME, T0, NONE, { world: HARDCORE })).toMatchObject(isRefused);
  });
});

describe('a character of Hardcore Worlds', () => {
  beforeEach(async () => {
    await saved(T0 - HOUR, [['111', NAME]]);
    await walk(NAME, T0 - 30 * MIN, HARD, { world: HARDCORE });
    await saved(T0 + HOUR, [['111', NAME]]);
    changes.length = 0;
  });

  it('that is seen in an ordinary world plays nobody knows where, until the player says it', async () => {
    const verdict = await walk(NAME, T0, more(HARD));
    expect([verdict.use, marketOf(), periodsOf('111'), kindsOf('111')]).toEqual(['take', 'unknown', [['hardcore', 'seen'], [null, 'seen']], ['left-hardcore']]);
    // What it does from here on is of a period of its own, which begins with that sight.
    expect(verdict.period).toEqual({ id: fileOf().periods[1].id, since: T0 + 30 * SEC });
    expect(changes).toEqual([['111', { isNewMarket: true, isNewStamp: true }]]);
    // Ordinary worlds say nothing more, however often.
    await walk(NAME, T0 + HOUR, more(HARD, 20_000));
    expect([marketOf(), kindsOf('111')]).toEqual(['unknown', ['left-hardcore']]);
  });

  it('that is seen on both in one evening is there again', async () => {
    await walk(NAME, T0, more(HARD));
    const back = await walk(NAME, T0 + HOUR, more(HARD, 20_000), { world: HARDCORE });
    expect([marketOf(), periodsOf('111').map(([market]) => market)]).toEqual(['hardcore', ['hardcore', null, 'hardcore']]);
    expect(back.period.since).toBe(T0 + HOUR + 30 * SEC);
  });
});

describe('what the player said', () => {
  beforeEach(() => saved(T0 + 5 * MIN, [['111', NAME]]));

  it('main: the next walk on a Hardcore world puts it in doubt, and what is seen before that walk is not taken', async () => {
    await answers('main');
    expect(await look(shot(NAME, T0 + MIN, HARD, { world: HARDCORE }))).toMatchObject(isRefused);
    expect(marketOf()).toBe('main');
    const verdict = await look(shot(NAME, T0 + 90 * SEC, HARD, { world: HARDCORE, region: FIELD }));
    expect([verdict.use, marketOf(), kindsOf('111')]).toEqual(['take', 'unknown', ['doubt']]);
  });

  it('main, once more in that doubt: it is the last word, and Hardcore Worlds stay out', async () => {
    await answers('main');
    await walk(NAME, T0 + MIN, HARD, { world: HARDCORE });
    time += SEC;
    await answers('main');
    expect(marketOf()).toBe('main');
    expect(await walk(NAME, T0 + HOUR, HARD, { world: HARDCORE })).toMatchObject(isRefused);
    expect([marketOf(), kindsOf('111')]).toEqual(['main', ['doubt', 'correction']]);
  });

  it('counts for the file that was refused, without a new one', async () => {
    await walk(NAME, T0 - 10 * MIN, MAIN);
    const snapshot = shot(NAME, T0, HARD, { world: HARDCORE });
    expect(await look(snapshot)).toMatchObject(isRefused);
    time += SEC;
    await answers('hardcore', 'now');
    const verdict = await look(snapshot);
    expect([verdict.use, verdict.period]).toEqual(['take', { id: fileOf().periods[1].id, since: T0 + SEC }]);
    expect(await look(snapshot)).toBe(verdict);
  });
});

describe('proof that a character is older than Hardcore Worlds', () => {
  it('is a trade RuneLite has of it, also while nobody plays, and it is written down once', async () => {
    await saved(T0, [['111', NAME], ['222', 'Test Alt']], { older: ['111'] });
    expect([marketOf('111'), marketOf('222')]).toEqual(['unknown', 'unknown']);
    // The account is there from the first look on, and is settled by the next, also while the settings cannot be read.
    await accounts.judge.settings({ savedAt: null, accounts: [] });
    expect([periodsOf('111'), marketOf('222')]).toEqual([[['main', 'history']], 'unknown']);
    const { periods } = fileOf('111');
    await saved(T0 + MIN, [['111', NAME], ['222', 'Test Alt']], { older: ['111'] });
    expect(fileOf('111').periods).toBe(periods);
  });

  it('counts only once it is known what time it is, also for the file that is judged in that very moment', async () => {
    certain = false;
    for (let time2 = 0; time2 < 2; time2 += 1) await saved(T0, [['111', NAME]], { older: ['111'] });
    expect(marketOf()).toBe('unknown');
    certain = true;
    await look(shot(NAME, T0 - HOUR, HARD, { world: HARDCORE }));
    expect([marketOf(), accounts.store.get('111').sections.skills]).toEqual(['main', undefined]);
  });

  it('makes no file for an account that is not there, as one the player removed', async () => {
    await accounts.judge.settings({ savedAt: T0, accounts: [{ accountHash: '111', rsn: NAME, otherModes: false, tradedBefore: true }] });
    expect(await fs.readdir(path.join(dir, 'market')).catch(() => [])).toEqual([]);
  });

  it('is a snapshot from before they opened, wherever it was taken', async () => {
    await saved(T0, [['111', NAME]]);
    const verdict = await look(shot(NAME, SURELY_BEFORE - DAY, MAIN, { region: HOUSE, world: UNLISTED }), MAIN);
    expect([verdict.use, periodsOf('111')]).toEqual(['take', [['main', 'history']]]);
  });

  it.each([
    ['of the last day before', { at: SURELY_BEFORE }], ['of a League', { at: SURELY_BEFORE - DAY, world: OTHER }],
    ['of a name that is not sure', { at: SURELY_BEFORE - DAY, savedAt: SURELY_BEFORE - 2 * DAY }], ['by a clock nobody vouched for', { at: SURELY_BEFORE - DAY, isCertain: false }],
  ])('is no snapshot %s', async (_name, { at, savedAt = T0, isCertain = true, ...given }) => {
    certain = isCertain;
    await saved(savedAt, [['111', NAME]]);
    const { use } = await look(shot(NAME, at, MAIN, { region: HOUSE, world: UNLISTED, ...given }), MAIN);
    expect([use, marketOf()]).toEqual([given.world === OTHER ? 'refuse' : 'take', 'unknown']);
  });
});

describe('the notes of the version before', () => {
  // As beta.15 wrote them: every look at the Grand Exchange, with the world and whether the character was on the surface.
  const noted = async (at, world) => {
    await accounts.notes.seen({ id: '111', rsn: NAME }, shot(NAME, at, HARD, { world, json: { grandExchange: { loaded: true, activeCount: 0, offers: [] } } }));
    await accounts.notes.answered('111', { at, own: true, by: 'guess' });
  };

  it('are read once, and a character that was seen in ordinary worlds alone is a main', async () => {
    await noted(T0 - DAY, ORDINARY);
    await saved(T0 - HOUR, [['111', NAME]]);
    const read = vi.spyOn(accounts.notes, 'read');
    for (let index = 0; index < 20; index += 1) await look(shot(NAME, T0 + index * MIN, HARD, { region: index % 2 === 0 ? TOWN : FIELD }));
    expect([marketOf(), read.mock.calls.length]).toEqual(['main', 1]);
  });

  it('with a Hardcore world in them have the player asked, and that evening is of Hardcore Worlds', async () => {
    await noted(T0 - DAY, HARDCORE);
    await saved(T0 - HOUR, [['111', NAME]]);
    const verdict = await walk(NAME, T0, HARD);
    expect([marketOf(), periodsOf('111'), kindsOf('111')]).toEqual(['unknown', [['hardcore', 'seen'], [null, 'seen']], ['left-hardcore']]);
    expect(verdict.period.id).toBe(fileOf().periods[1].id);
  });

  it('are held against the first word of the player too, also where nobody plays, and not against the next one', async () => {
    await saved(T0 - HOUR, [['111', NAME]]);
    await noted(T0 - DAY, HARDCORE);
    await answers('main');
    await vi.waitFor(() => expect([marketOf(), periodsOf('111')]).toEqual(['unknown', [['hardcore', 'seen'], [null, 'player']]]));
    await answers('main', 'always');
    const read = vi.spyOn(accounts.notes, 'read');
    for (const again of [async () => {}, restart]) {
      await again();
      await accounts.judge.lookBack('111');
      expect(periodsOf('111')).toEqual([['main', 'player'], ['main', 'player']]);
    }
    expect(read).not.toHaveBeenCalled();
  });

  it('are no question for whoever put it right already, and are read once where they say nothing', async () => {
    await saved(T0 - HOUR, [['111', NAME], ['222', 'Test Alt']]);
    await noted(T0 - DAY, HARDCORE);
    await answers('hardcore');
    await answers('main', 'always');
    await accounts.judge.lookBack('111');
    expect(periodsOf('111')).toEqual([['main', 'player']]);

    const read = vi.spyOn(accounts.notes, 'read');
    await say('222', (file, { newId }) => answer(file, { market: 'main', when: 'since' }, { now: time, newId }).file);
    for (let index = 0; index < 5; index += 1) await look(shot('Test Alt', T0 + index * MIN, HARD));
    // What stands in them is of the other account.
    expect([periodsOf('222'), read.mock.calls.length]).toEqual([[['main', 'player']], 1]);
  });

  it('are not asked again of a main that was seen', async () => {
    await saved(T0 - HOUR, [['111', NAME]]);
    await walk(NAME, T0, HARD);
    await restart();
    const read = vi.spyOn(accounts.notes, 'read');
    await saved(T0 - HOUR, [['111', NAME]]);
    await walk(NAME, T0 + HOUR, more(HARD));
    expect([marketOf(), read.mock.calls.length]).toEqual(['main', 0]);
  });

  it('count too where they are still under the name of the account, and only where that is the same player', async () => {
    const seenAs = async (rsn, skills) => {
      await look(shot(rsn, T0 - DAY, skills), skills);
      const id = `rsn:${rsn.toLowerCase()}`;
      await accounts.notes.seen({ id, rsn }, shot(rsn, T0 - DAY, skills, { world: HARDCORE, json: { grandExchange: { loaded: true, activeCount: 0, offers: [] } } }));
    };
    await seenAs(NAME, HARD);
    await seenAs('Test Alt', MAIN);
    await saved(T0 - HOUR, [['111', NAME], ['222', 'Test Alt']]);
    await walk(NAME, T0, more(HARD));
    await walk('Test Alt', T0 + 5 * MIN, { attack: 2 * M, magic: 50 * M });
    expect([accounts.judge.mayJoin('111', 'rsn:test main'), marketOf('111')]).toEqual([true, 'unknown']);
    expect([accounts.judge.mayJoin('222', 'rsn:test alt'), marketOf('222')]).toEqual([false, 'main']);
  });

  it('say nothing against the word of the player with what came after it', async () => {
    await saved(T0 - HOUR, [['111', NAME]]);
    await answers('main');
    // A snapshot that was held, so nobody knows whose it was.
    await accounts.notes.seen({ id: '111', rsn: NAME }, shot(NAME, T0 + MIN, HARD, { world: HARDCORE, json: { grandExchange: { loaded: true, activeCount: 0, offers: [] } } }));
    time = T0 + HOUR;
    await restart();
    await accounts.judge.lookBack('111');
    expect([periodsOf('111'), kindsOf('111')]).toEqual([[['main', 'player']], []]);
  });

  it('are asked before the snapshot is judged, where the player has said nothing but main', async () => {
    await noted(T0 - DAY, HARDCORE);
    await saved(T0 - HOUR, [['111', NAME]]);
    vi.spyOn(accounts.notes, 'read').mockRejectedValueOnce(Object.assign(new Error('busy'), { code: 'EBUSY' }));
    quiet = false;
    await answers('main');
    await vi.waitFor(() => expect(console.error).toHaveBeenCalledTimes(1));
    expect(periodsOf('111')).toEqual([['main', 'player']]);
    await walk(NAME, T0, HARD);
    expect(periodsOf('111')).toEqual([['hardcore', 'seen'], [null, 'player']]);
  });

  it('say nothing against a main that is older than Hardcore Worlds', async () => {
    await noted(T0 - DAY, HARDCORE);
    for (let index = 0; index < 2; index += 1) await saved(T0 - HOUR, [['111', NAME]], { older: ['111'] });
    await walk(NAME, T0, HARD);
    expect(periodsOf('111')).toEqual([['main', 'seen']]);
  });

  it('that cannot be read settle nothing for now', async () => {
    await saved(T0 - HOUR, [['111', NAME]]);
    const read = vi.spyOn(accounts.notes, 'read').mockRejectedValueOnce(Object.assign(new Error('busy'), { code: 'EBUSY' }));
    quiet = false;
    expect((await walk(NAME, T0, HARD)).use).toBe('take');
    expect(marketOf()).toBe('unknown');
    expect(console.error.mock.calls).toEqual([[expect.stringMatching(/notes/), expect.stringMatching(/EBUSY/)]]);
    await look(shot(NAME, T0 + MIN, HARD));
    expect([marketOf(), read.mock.calls.length]).toEqual(['main', 2]);
  });
});

describe('a snapshot of somebody else', () => {
  // The settings are from before the two names were swapped.
  it('moves nobody: neither the one it is held against nor the one it is of', async () => {
    await saved(T0 - 2 * DAY, [['111', NAME], ['222', 'Test Alt']]);
    await walk(NAME, T0 - DAY, MAIN);
    await look(shot('Test Alt', T0 - DAY + HOUR, HARD));
    const before = [await stored('111'), await stored('222')];
    expect([marketOf('111'), marketOf('222')]).toEqual(['main', 'unknown']);
    const [one, other] = [await walk(NAME, T0, more(HARD), { world: HARDCORE }), await walk('Test Alt', T0 + 5 * MIN, more(MAIN))];
    for (const verdict of [one, other]) expect([verdict.use === 'take', verdict.period]).toEqual([false, null]);
    expect([marketOf('111'), marketOf('222'), fileOf('222').periods, fileOf('111').events]).toEqual(['main', 'unknown', [], []]);
    accounts.close();
    const after = [await stored('111'), await stored('222')];
    for (const index of [0, 1]) for (const name of Object.keys(before[index]).filter((key) => key.startsWith('accounts/'))) expect(after[index][name], name).toBe(before[index][name]);
  });
});

describe('a clock that is wrong', () => {
  beforeEach(() => saved(T0 - HOUR, [['111', NAME]]));
  const off = () => fileOf().clockOff;

  it('is noted with the times it gave, those from before it was known to be wrong too', async () => {
    await hear('111', HARD);
    certain = false;
    await look(shot(NAME, T0, HARD));
    await look(shot(NAME, T0 + MIN, HARD));
    expect(off()).toEqual([]);
    isWrong = true;
    // The very file that lies there tells it.
    await look(shot(NAME, T0 + MIN, HARD));
    expect(off()).toEqual([{ after: T0, by: T0 + MIN }]);
    await look(shot(NAME, T0 + 2 * MIN, HARD));
    expect(off()).toEqual([{ after: T0, by: T0 + 2 * MIN }]);
  });

  it('is not noted where it turned out to be right, or was put right', async () => {
    await hear('111', HARD);
    certain = false;
    await look(shot(NAME, T0, HARD));
    certain = true;
    await look(shot(NAME, T0 + MIN, HARD));
    [certain, isWrong] = [false, true];
    await look(shot(NAME, T0 + 2 * MIN, HARD));
    expect(off()).toEqual([{ after: T0 + 2 * MIN, by: T0 + 2 * MIN }]);
    // The last answer still said that it is wrong, and by now it agrees with that answer.
    certain = true;
    await look(shot(NAME, T0 + 3 * MIN, HARD));
    expect(off()).toEqual([{ after: T0 + 2 * MIN, by: T0 + 2 * MIN }]);
  });

  it('is not noted for a snapshot that is not taken', async () => {
    await look(shot(NAME, T0, MAIN));
    [certain, isWrong] = [false, true];
    expect((await look(shot(NAME, T0 + HOUR, HARD, { world: OTHER }))).use).toBe('refuse');
    expect(off()).toEqual([]);
  });
});

describe('levels of the hiscores', () => {
  const attack = () => accounts.store.get('111').sections.skills.value.attack.xp;
  beforeEach(() => saved(T0 - HOUR, [['111', NAME]]));

  it('are shown for a main, so that whoever played on a phone sees them grow', async () => {
    await walk(NAME, T0, MAIN);
    time = T0 + 25 * HOUR;
    await hear('111', more(MAIN, M));
    expect(attack()).toBe(61 * M);
  });

  it('stay out while nobody knows where the character plays, and the rest of the answer does not', async () => {
    await look(shot(NAME, T0, MAIN));
    time = T0 + 25 * HOUR;
    const { partial } = await hear('111', more(MAIN, M));
    expect([attack(), Object.keys(partial.sections)]).toEqual([60 * M, ['bosses']]);
  });

  it('are shown for an unknown market where the game showed none', async () => {
    await hear('111', MAIN);
    expect([marketOf(), attack()]).toEqual(['unknown', 60 * M]);
    time = T0 + HOUR;
    await hear('111', more(MAIN, M));
    expect(attack()).toBe(61 * M);
  });
});
