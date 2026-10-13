import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJavaProperties } from '../../../src/main/sync/javaProperties.js';
import { isAllowedKey, parseRsProfile, readRuneliteConfig } from '../../../src/main/sync/runeliteConfig.js';

const FIXTURE = fileURLToPath(new URL('../../fixtures/rsprofile.properties', import.meta.url));
const MTIME = 1760300000000;

const readFixture = () => fs.readFile(FIXTURE, 'utf8');
const byRsn = (accounts, rsn) => accounts.find((account) => account.rsn === rsn);

// Text of one STANDARD profile (key AbCdEf12, name "Test Main") plus the given lines.
function profileText(...lines) {
  return [
    'rsprofile.rsprofile.AbCdEf12.displayName=Test Main',
    'rsprofile.rsprofile.AbCdEf12.type=STANDARD',
    'rsprofile.rsprofile.AbCdEf12.accountHash=1234567890123',
    ...lines,
  ].join('\n');
}
const sectionsOf = (...lines) => parseRsProfile(profileText(...lines), MTIME).accounts[0].partial.sections;

describe('isAllowedKey', () => {
  it.each([
    'rsprofile.rsprofile.AbCdEf12.displayName',
    'rsprofile.rsprofile.AbCdEf12.type',
    'rsprofile.rsprofile.AbCdEf12.accountHash',
    'questhelper.rsprofile.AbCdEf12.bankitems',
    'killcount.rsprofile.AbCdEf12.barrows chests',
    'killcount.rsprofile.-yDLXX6-.tzkal-zuk',
    'killcount.rsprofile.Qm7_xK2a.name.with.dots',
    'personalbest.rsprofile.AbCdEf12.theatre of blood 4 players',
    'slayer.rsprofile.AbCdEf12.taskName',
    'slayer.rsprofile.AbCdEf12.points',
  ])('allows %s', (key) => {
    expect(isAllowedKey(key)).toBe(true);
  });

  it.each([
    'rsprofile.rsprofile.AbCdEf12.loginHash',
    'rsprofile.rsprofile.AbCdEf12.loginSalt',
    'rsprofile.rsprofile.AbCdEf12.displayname',
    'questhelper.rsprofile.AbCdEf12.bankitems2',
    'questhelper.rsprofile.AbCdEf12.sidebarOrder',
    'grandexchange.rsprofile.AbCdEf12.tradeHistory',
    'loottracker.rsprofile.AbCdEf12.drops_NPC_Vorkath',
    'timetracking.rsprofile.AbCdEf12.11062.4774',
    'cachedbank.rsprofile.AbCdEf12.contents',
    'slayer.highlightTargets',
    'killcount.vorkath',
    'killcount.rsprofile.AbCdEf12',
    'killcount.rsprofile.AbCdEf12.',
    'rsprofile.AbCdEf12.displayName',
    'Killcount.rsprofile.AbCdEf12.vorkath',
    'xkillcount.rsprofile.AbCdEf12.vorkath',
    'other.killcount.rsprofile.AbCdEf12.vorkath',
    'dinkplugin.discordWebhook',
    '',
  ])('rejects %j', (key) => {
    expect(isAllowedKey(key)).toBe(false);
  });
});

describe('parseRsProfile on the fixture', () => {
  let accounts;

  beforeEach(async () => {
    ({ accounts } = parseRsProfile(await readFixture(), MTIME));
  });

  it('returns exactly the three STANDARD accounts with their hashes and profile keys', () => {
    const summary = accounts.map(({ rsn, accountHash, profileKey }) => ({ rsn, accountHash, profileKey }));
    summary.sort((a, b) => a.rsn.localeCompare(b.rsn));
    expect(summary).toEqual([
      { rsn: 'Iron Tester', accountHash: '-7300125546018823941', profileKey: '-yDLXX6-' },
      { rsn: 'Legacy One', accountHash: null, profileKey: 'Qm7_xK2a' },
      { rsn: 'Test Main', accountHash: '4821190337705318402', profileKey: 'Aph4gRFP' },
    ]);
  });

  it('ignores the GRID_MASTER profile of the same account', () => {
    expect(accounts.some((account) => account.profileKey === 'DJh4gRFP')).toBe(false);
    expect(byRsn(accounts, 'Test Main').partial.sections.rlKillcount.value.vorkath).toBe(212);
  });

  it('puts rsn and accountHash on the partial and leaves accountHash out for a legacy profile', () => {
    expect(byRsn(accounts, 'Test Main').partial).toMatchObject({ rsn: 'Test Main', accountHash: '4821190337705318402' });
    const legacy = byRsn(accounts, 'Legacy One').partial;
    expect(legacy.rsn).toBe('Legacy One');
    expect('accountHash' in legacy).toBe(false);
  });

  it('cleans the Quest Helper bank: no trailing 0,0 pair, no empty slot, no zero quantity', () => {
    expect(byRsn(accounts, 'Test Main').partial.sections.bank).toEqual({
      value: {
        items: [
          { id: 995, qty: 1250000 },
          { id: 4151, qty: 1 },
          { id: 20997, qty: 1 },
          { id: 13204, qty: 3 },
          { id: 2434, qty: 14 },
        ],
      },
      at: MTIME,
      source: 'questhelper',
    });
  });

  it('reads kill counts under unescaped RuneLite boss names', () => {
    expect(byRsn(accounts, 'Test Main').partial.sections.rlKillcount).toEqual({
      value: {
        vorkath: 212,
        'barrows chests': 85,
        'tzkal-zuk': 1,
        "k'ril tsutsaroth": 12,
        'tombs of amascut: expert mode': 4,
      },
      at: MTIME,
      source: 'runelite',
    });
  });

  it('reads personal bests as seconds', () => {
    const { rlPersonalBest } = byRsn(accounts, 'Test Main').partial.sections;
    expect(rlPersonalBest).toEqual({
      value: { vorkath: 139.2, zulrah: 75, 'theatre of blood 4 players': 1234.2 },
      at: MTIME,
      source: 'runelite',
    });
    expect(typeof rlPersonalBest.value.zulrah).toBe('number');
  });

  it('maps the slayer keys onto the slayer section', () => {
    expect(byRsn(accounts, 'Test Main').partial.sections.slayer).toEqual({
      value: {
        task: 'Abyssal demons',
        amount: 87,
        initialAmount: 140,
        location: 'Catacombs of Kourend',
        points: 1265,
        streak: 312,
        bossName: null,
        master: null,
        unlocks: null,
        autoKill: null,
      },
      at: MTIME,
      source: 'runelite',
    });
  });

  it('gives no bank section when Quest Helper stored the text null', () => {
    expect(byRsn(accounts, 'Iron Tester').partial.sections).toEqual({});
  });

  it('gives a legacy profile only the sections it has', () => {
    expect(byRsn(accounts, 'Legacy One').partial.sections).toEqual({
      rlKillcount: { value: { zulrah: 40 }, at: MTIME, source: 'runelite' },
    });
  });

  it('reads the same accounts from the CRLF file RuneLite writes on Windows', async () => {
    const lf = (await readFixture()).replace(/\r\n/g, '\n');
    const crlf = lf.replace(/\n/g, '\r\n');
    expect(parseRsProfile(crlf, MTIME)).toEqual(parseRsProfile(lf, MTIME));
    expect(parseRsProfile(crlf, MTIME).accounts).toHaveLength(3);
  });

  it('never stores or returns the keys outside the allow-list', async () => {
    const text = await readFixture();
    const everything = parseJavaProperties(text);
    const stored = parseJavaProperties(text, isAllowedKey);
    expect(everything.size).toBe(36);
    expect(stored.size).toBe(29);
    for (const key of stored.keys()) {
      expect(key).not.toMatch(/loginHash|loginSalt|grandexchange|loottracker|cachedbank|timetracking|highlightTargets/);
    }
    const output = JSON.stringify(accounts);
    for (const decoy of ['decoy-login', '1450000', '21295', '1700000000', '2026-01-01T00']) {
      expect(output).not.toContain(decoy);
    }
  });
});

describe('parseRsProfile bank handling', () => {
  it('drops the trailing 0,0 pair, zero quantities and non-positive ids', () => {
    const { bank } = sectionsOf('questhelper.rsprofile.AbCdEf12.bankitems=[4151,1,11840,0,-1,0,0,5,6570,-2,995,1250000,0,0]');
    expect(bank.value).toEqual({ items: [{ id: 4151, qty: 1 }, { id: 995, qty: 1250000 }] });
  });

  it('reads [0,0] as a bank that is known to be empty', () => {
    const { bank } = sectionsOf('questhelper.rsprofile.AbCdEf12.bankitems=[0,0]');
    expect(bank).toEqual({ value: { items: [] }, at: MTIME, source: 'questhelper' });
  });

  it('reads [] as unknown: Quest Helper stores it before the bank was ever opened', () => {
    expect(sectionsOf('questhelper.rsprofile.AbCdEf12.bankitems=[]')).toEqual({});
  });

  it.each([
    ['cut-off JSON', '[4151,1,'],
    ['plain text', 'not json'],
    ['an empty value', ''],
    ['the text null', 'null'],
    ['an object', '{"id":4151,"qty":1}'],
    ['a JSON string', '"[4151,1,0,0]"'],
    ['a quantity as text', '[4151,"1",0,0]'],
    ['a fractional quantity', '[4151,1.5,0,0]'],
    ['an odd number of entries', '[4151,1,995]'],
    ['nested pairs', '[[4151,1],[0,0]]'],
  ])('gives no bank section and does not throw for %s', (_label, value) => {
    expect(sectionsOf(`questhelper.rsprofile.AbCdEf12.bankitems=${value}`)).toEqual({});
  });
});

describe('parseRsProfile kill counts and personal bests', () => {
  it('keeps the entries that are numbers and drops the rest', () => {
    const sections = sectionsOf(
      'killcount.rsprofile.AbCdEf12.vorkath=212',
      'killcount.rsprofile.AbCdEf12.zulrah=many',
      'killcount.rsprofile.AbCdEf12.kraken=',
      'killcount.rsprofile.AbCdEf12.cerberus=-3',
      'personalbest.rsprofile.AbCdEf12.vorkath=75.0',
      'personalbest.rsprofile.AbCdEf12.zulrah=0.6',
      'personalbest.rsprofile.AbCdEf12.kraken=NaN',
      'personalbest.rsprofile.AbCdEf12.cerberus=Infinity',
    );
    expect(sections.rlKillcount.value).toEqual({ vorkath: 212 });
    expect(sections.rlPersonalBest.value).toEqual({ vorkath: 75, zulrah: 0.6 });
  });

  it('gives no section when no entry is a number', () => {
    const sections = sectionsOf('killcount.rsprofile.AbCdEf12.vorkath=many', 'personalbest.rsprofile.AbCdEf12.vorkath=');
    expect(sections).toEqual({});
  });

  it('keeps a boss name that collides with an object property as plain data', () => {
    const { rlKillcount } = sectionsOf('killcount.rsprofile.AbCdEf12.__proto__=5', 'killcount.rsprofile.AbCdEf12.constructor=6');
    expect(Object.keys(rlKillcount.value).sort()).toEqual(['__proto__', 'constructor']);
    expect(Object.getPrototypeOf(rlKillcount.value)).toBe(Object.prototype);
  });
});

describe('parseRsProfile slayer', () => {
  // What only the exporter knows. RuneLite keeps the boss of a boss task as the task name itself.
  const EXPORTER_ONLY = { bossName: null, master: null, unlocks: null, autoKill: null };

  it('fills missing values with null', () => {
    const { slayer } = sectionsOf('slayer.rsprofile.AbCdEf12.taskName=Fire giants', 'slayer.rsprofile.AbCdEf12.amount=12');
    expect(slayer).toEqual({
      value: { task: 'Fire giants', amount: 12, initialAmount: null, location: null, points: null, streak: null, ...EXPORTER_ONLY },
      at: MTIME,
      source: 'runelite',
    });
  });

  it('has the four new fields as null', () => {
    const { value } = sectionsOf(
      'slayer.rsprofile.AbCdEf12.taskName=Vorkath',
      'slayer.rsprofile.AbCdEf12.amount=35',
      // Keys of that name are not ones the Slayer plugin writes, and are not read as its answer.
      'slayer.rsprofile.AbCdEf12.bossName=Vorkath',
      'slayer.rsprofile.AbCdEf12.master=Duradel',
      'slayer.rsprofile.AbCdEf12.unlocks={"bosses":1}',
      'slayer.rsprofile.AbCdEf12.autoKill={"gargoyles":1}',
    ).slayer;

    expect(value).toMatchObject({ task: 'Vorkath', amount: 35, ...EXPORTER_ONLY });
    expect(Object.keys(value)).toEqual([
      'task', 'amount', 'initialAmount', 'location', 'points', 'streak', 'bossName', 'master', 'unlocks', 'autoKill',
    ]);
  });

  it('reads the empty task name RuneLite stores after a finished task as no task', () => {
    const { slayer } = sectionsOf(
      'slayer.rsprofile.AbCdEf12.taskName=',
      'slayer.rsprofile.AbCdEf12.amount=0',
      'slayer.rsprofile.AbCdEf12.initialAmount=0',
      'slayer.rsprofile.AbCdEf12.points=40',
      'slayer.rsprofile.AbCdEf12.streak=7',
    );
    expect(slayer.value).toEqual({ task: null, amount: 0, initialAmount: 0, location: null, points: 40, streak: 7, ...EXPORTER_ONLY });
  });

  it('gives no section without any of the six slayer keys', () => {
    expect(sectionsOf('slayer.rsprofile.AbCdEf12.expeditious=30')).toEqual({});
  });
});

describe('parseRsProfile account identity', () => {
  const parse = (...lines) => parseRsProfile(lines.join('\n'), MTIME).accounts;

  it('returns no accounts for empty text', () => {
    expect(parseRsProfile('', MTIME)).toEqual({ accounts: [] });
  });

  it('ignores a profile without a display name or without a type', () => {
    expect(parse('rsprofile.rsprofile.AbCdEf12.type=STANDARD', 'killcount.rsprofile.AbCdEf12.vorkath=5')).toEqual([]);
    expect(parse('rsprofile.rsprofile.AbCdEf12.displayName=Test Main', 'rsprofile.rsprofile.AbCdEf12.accountHash=77')).toEqual([]);
    expect(parse('rsprofile.rsprofile.AbCdEf12.displayName=', 'rsprofile.rsprofile.AbCdEf12.type=STANDARD')).toEqual([]);
  });

  it.each(['BETA', 'QUEST_SPEEDRUNNING', 'DEADMAN', 'PVP_ARENA', 'RAGING_ECHOES_LEAGUE', 'GRID_MASTER', 'standard'])(
    'ignores a profile of type %s',
    (type) => {
      expect(parse('rsprofile.rsprofile.AbCdEf12.displayName=Test Main', `rsprofile.rsprofile.AbCdEf12.type=${type}`)).toEqual([]);
    },
  );

  it.each([
    ['a missing hash', null],
    ['RuneLite\'s "no hash" value -1', '-1'],
    ['text that is not a number', 'abc'],
    ['a fractional number', '12.5'],
  ])('reports accountHash null for %s', (_label, hash) => {
    const lines = ['rsprofile.rsprofile.AbCdEf12.displayName=Test Main', 'rsprofile.rsprofile.AbCdEf12.type=STANDARD'];
    if (hash !== null) lines.push(`rsprofile.rsprofile.AbCdEf12.accountHash=${hash}`);
    const [account] = parse(...lines);
    expect(account.accountHash).toBeNull();
    expect('accountHash' in account.partial).toBe(false);
  });

  it('hands on a display name with a non-breaking space as a plain-space name', () => {
    const nbsp = String.fromCodePoint(0xa0);
    const [account] = parse(`rsprofile.rsprofile.AbCdEf12.displayName=Test${nbsp}Main`, 'rsprofile.rsprofile.AbCdEf12.type=STANDARD');
    expect(account.rsn).toBe('Test Main');
    expect(account.partial.rsn).toBe('Test Main');
  });

  it('drops a legacy profile whose name is also on a profile with an account hash', () => {
    const accounts = parse(
      'rsprofile.rsprofile.Qm7_xK2a.displayName=test main',
      'rsprofile.rsprofile.Qm7_xK2a.type=STANDARD',
      'killcount.rsprofile.Qm7_xK2a.vorkath=3',
      'rsprofile.rsprofile.AbCdEf12.displayName=Test Main',
      'rsprofile.rsprofile.AbCdEf12.type=STANDARD',
      'rsprofile.rsprofile.AbCdEf12.accountHash=1234567890123',
      'killcount.rsprofile.AbCdEf12.vorkath=212',
    );
    expect(accounts).toHaveLength(1);
    expect(accounts[0].profileKey).toBe('AbCdEf12');
    expect(accounts[0].partial.sections.rlKillcount.value).toEqual({ vorkath: 212 });
  });
});

describe('readRuneliteConfig', () => {
  let tmp;
  const noSleep = async () => {};

  beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-rlconfig-'));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(tmp, { recursive: true, force: true });
  });

  function failure(code) {
    return Object.assign(new Error(`${code}: simulated`), { code });
  }

  // A file system that fails `failures` times with `code` before it serves `text`.
  // It offers only stat and readFile, so the reader cannot keep a file handle open.
  function flakyFs(text, failures, code) {
    let left = failures;
    return {
      stat: vi.fn(async () => ({ mtimeMs: MTIME })),
      readFile: vi.fn(async () => {
        if (left-- > 0) throw failure(code);
        return text;
      }),
    };
  }

  it('returns null for a file that does not exist', async () => {
    const sleep = vi.fn(noSleep);
    expect(await readRuneliteConfig(path.join(tmp, 'missing.properties'), { sleep })).toBeNull();
    expect(sleep.mock.calls).toEqual([[100], [100], [100]]);
  });

  it('reads a copy of the fixture and reports the file modification time', async () => {
    const file = path.join(tmp, '$rsprofile--1.properties');
    await fs.copyFile(FIXTURE, file);
    await fs.utimes(file, new Date(MTIME), new Date(MTIME));

    const result = await readRuneliteConfig(file);

    expect(result.mtimeMs).toBe((await fs.stat(file)).mtimeMs);
    expect(Math.abs(result.mtimeMs - MTIME)).toBeLessThan(2000);
    expect(result.accounts.map((account) => account.rsn).sort()).toEqual(['Iron Tester', 'Legacy One', 'Test Main']);
    expect(byRsn(result.accounts, 'Test Main').partial.sections.bank.at).toBe(result.mtimeMs);
    // Nothing is left open: on Windows an open handle would make this removal fail.
    await fs.rm(file);
  });

  it.each(['EBUSY', 'EPERM', 'ENOENT'])('retries after %s and then succeeds', async (code) => {
    const fsImpl = flakyFs(profileText('killcount.rsprofile.AbCdEf12.vorkath=212'), 2, code);
    const sleep = vi.fn(noSleep);

    const result = await readRuneliteConfig('C:/fake/$rsprofile--1.properties', { fsImpl, sleep });

    expect(result.mtimeMs).toBe(MTIME);
    expect(result.accounts[0].partial.sections.rlKillcount.value).toEqual({ vorkath: 212 });
    expect(fsImpl.readFile).toHaveBeenCalledTimes(3);
    expect(fsImpl.readFile).toHaveBeenLastCalledWith('C:/fake/$rsprofile--1.properties', 'utf8');
    expect(sleep.mock.calls).toEqual([[100], [100]]);
  });

  it('gives up after three retries and rethrows the last error', async () => {
    const fsImpl = flakyFs('', Infinity, 'EBUSY');
    const sleep = vi.fn(noSleep);

    await expect(readRuneliteConfig('C:/fake/file.properties', { fsImpl, sleep })).rejects.toMatchObject({ code: 'EBUSY' });
    expect(fsImpl.readFile).toHaveBeenCalledTimes(4);
    expect(sleep).toHaveBeenCalledTimes(3);
  });

  it('returns null when the file is still missing after the retries', async () => {
    const fsImpl = flakyFs('', Infinity, 'ENOENT');
    expect(await readRuneliteConfig('C:/fake/file.properties', { fsImpl, sleep: noSleep })).toBeNull();
    expect(fsImpl.readFile).toHaveBeenCalledTimes(4);
  });

  it('does not retry other errors', async () => {
    const fsImpl = flakyFs('', Infinity, 'EACCES');
    const sleep = vi.fn(noSleep);

    await expect(readRuneliteConfig('C:/fake/file.properties', { fsImpl, sleep })).rejects.toMatchObject({ code: 'EACCES' });
    expect(fsImpl.readFile).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('rejects, without retrying, a file that java.util.Properties would refuse', async () => {
    const fsImpl = flakyFs('rsprofile.rsprofile.AbCdEf12.displayName=Test \\uZZZZ', 0, 'EBUSY');
    const sleep = vi.fn(noSleep);

    await expect(readRuneliteConfig('C:/fake/file.properties', { fsImpl, sleep })).rejects.toThrow('Malformed \\uxxxx encoding');
    expect(fsImpl.readFile).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('writes nothing to the console', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
    const file = path.join(tmp, '$rsprofile--1.properties');
    await fs.copyFile(FIXTURE, file);

    await readRuneliteConfig(file);
    await readRuneliteConfig(path.join(tmp, 'missing.properties'), { sleep: noSleep });

    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
