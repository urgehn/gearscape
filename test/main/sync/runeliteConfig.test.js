import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJavaProperties } from '../../../src/main/sync/javaProperties.js';
import { isAllowedKey, parseRsProfile, readRuneliteConfig } from '../../../src/main/sync/runeliteConfig.js';
import { CLOCK_SLACK_MS, HARDCORE_OPENED, SURELY_BEFORE } from '../../../src/shared/market/markets.js';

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
    'grandexchange.rsprofile.AbCdEf12.tradeHistory',
    'grandexchange.rsprofile.x.tradeHistory',
  ])('allows %s', (key) => {
    expect(isAllowedKey(key)).toBe(true);
  });

  it.each([
    'rsprofile.rsprofile.AbCdEf12.loginHash',
    'rsprofile.rsprofile.AbCdEf12.loginSalt',
    'rsprofile.rsprofile.AbCdEf12.displayname',
    'questhelper.rsprofile.AbCdEf12.bankitems2',
    'questhelper.rsprofile.AbCdEf12.sidebarOrder',
    // Of the Grand Exchange only the history is read, under that one name and for a profile.
    'grandexchange.rsprofile.x.buylimit.4151',
    'geoffer.rsprofile.x.0',
    'grandexchange.rsprofile.AbCdEf12.tradehistory',
    'grandexchange.rsprofile.AbCdEf12.tradeHistory2',
    'grandexchange.rsprofile.AbCdEf12.tradeHistory.old',
    'grandexchange.rsprofile.AbCdEf12.old.tradeHistory',
    'grandexchange.tradeHistory',
    'geoffer.rsprofile.AbCdEf12.tradeHistory',
    'rsprofile.rsprofile.AbCdEf12.tradeHistory',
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

  it('a League profile of the same number sets otherModes, and gives no account', () => {
    expect(accounts.some((account) => account.profileKey === 'DJh4gRFP')).toBe(false);
    const ofThatNumber = accounts.filter((account) => account.accountHash === '4821190337705318402');
    expect(ofThatNumber).toHaveLength(1);
    expect(ofThatNumber[0].otherModes).toBe(true);
    expect(ofThatNumber[0].partial.sections.rlKillcount.value.vorkath).toBe(212);
    // Nobody has a profile of another kind with the number of these two.
    expect(byRsn(accounts, 'Iron Tester').otherModes).toBe(false);
    expect(byRsn(accounts, 'Legacy One').otherModes).toBe(false);
  });

  it('says of each account whether its history holds a trade from before Hardcore Worlds', () => {
    expect(byRsn(accounts, 'Test Main').tradedBefore).toBe(true);
    expect(byRsn(accounts, 'Iron Tester').tradedBefore).toBe(false);
    expect(byRsn(accounts, 'Legacy One').tradedBefore).toBe(false);
  });

  it('keeps both answers out of the partial, which is what gets stored', () => {
    const ACCOUNT_KEYS = ['accountHash', 'otherModes', 'partial', 'profileKey', 'rsn', 'tradedBefore'];
    for (const account of accounts) {
      expect(Object.keys(account).sort()).toEqual(ACCOUNT_KEYS);
      expect(Object.keys(account.partial).filter((key) => key !== 'accountHash').sort()).toEqual(['rsn', 'sections']);
    }
    const { sections } = byRsn(accounts, 'Test Main').partial;
    expect(Object.keys(sections).sort()).toEqual(['bank', 'rlKillcount', 'rlPersonalBest', 'slayer']);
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
    expect(stored.size).toBe(30);
    for (const key of stored.keys()) {
      expect(key).not.toMatch(/loginHash|loginSalt|loottracker|cachedbank|timetracking|highlightTargets/);
    }
    // The trade history is the one key of the Grand Exchange that is read, and only by the parser.
    const ofTheExchange = [...stored.keys()].filter((key) => key.includes('grandexchange'));
    expect(ofTheExchange).toEqual(['grandexchange.rsprofile.Aph4gRFP.tradeHistory']);
    const output = JSON.stringify(accounts);
    const decoys = ['decoy-login', '1450000', '21295', '1700000000', '2026-01-01T00'];
    for (const decoy of [...decoys, '1760000000', 'tradeHistory', 'grandexchange']) {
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

  const OTHER_TYPES = ['BETA', 'QUEST_SPEEDRUNNING', 'DEADMAN', 'PVP_ARENA', 'RAGING_ECHOES_LEAGUE', 'GRID_MASTER', 'standard'];

  it.each(OTHER_TYPES)('ignores a profile of type %s', (type) => {
    expect(parse('rsprofile.rsprofile.AbCdEf12.displayName=Test Main', `rsprofile.rsprofile.AbCdEf12.type=${type}`)).toEqual([]);
  });

  // The lines of a second profile (key ZyXwVu98) beside the main of profileText().
  const besideMain = (...lines) => parse(profileText(), ...lines.map((line) => `rsprofile.rsprofile.ZyXwVu98.${line}`));

  it.each(OTHER_TYPES)('a profile of type %s with the number of a main sets its otherModes, and gives no account', (type) => {
    const accounts = besideMain('displayName=Test Main', `type=${type}`, 'accountHash=1234567890123');
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ profileKey: 'AbCdEf12', otherModes: true });
  });

  it('leaves otherModes false where the other profile has another number', () => {
    const accounts = besideMain('displayName=Test Main', 'type=GRID_MASTER', 'accountHash=1234567890124');
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ profileKey: 'AbCdEf12', otherModes: false });
  });

  it('needs no name on the other profile, and takes its number with blanks around it', () => {
    expect(besideMain('type=DEADMAN', 'accountHash=1234567890123 ')[0].otherModes).toBe(true);
  });

  it('counts a type that is there but empty as another kind', () => {
    expect(besideMain('type=', 'accountHash=1234567890123')[0].otherModes).toBe(true);
  });

  it('finds the other profile wherever it stands in the file', () => {
    const accounts = parse(
      'rsprofile.rsprofile.ZyXwVu98.accountHash=1234567890123',
      'rsprofile.rsprofile.ZyXwVu98.type=GRID_MASTER',
      profileText(),
    );
    expect(accounts).toHaveLength(1);
    expect(accounts[0].otherModes).toBe(true);
  });

  it.each([
    ['is alone', []],
    ['stands beside a second main of the same number', ['displayName=Test Main', 'type=STANDARD', 'accountHash=1234567890123']],
    ['stands beside a profile without a type', ['displayName=Test Main', 'accountHash=1234567890123']],
    ['stands beside a League profile without a number', ['displayName=Test Main', 'type=GRID_MASTER']],
    ['stands beside a League profile with "no hash"', ['displayName=Test Main', 'type=GRID_MASTER', 'accountHash=-1']],
  ])('leaves otherModes false for a main that %s', (_label, lines) => {
    const main = besideMain(...lines).find((account) => account.profileKey === 'AbCdEf12');
    expect(main.otherModes).toBe(false);
  });

  it('never matches two profiles without a number by their name', () => {
    const accounts = parse(
      'rsprofile.rsprofile.AbCdEf12.displayName=Test Main',
      'rsprofile.rsprofile.AbCdEf12.type=STANDARD',
      'rsprofile.rsprofile.ZyXwVu98.displayName=Test Main',
      'rsprofile.rsprofile.ZyXwVu98.type=GRID_MASTER',
    );
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ accountHash: null, otherModes: false });
  });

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

describe('parseRsProfile trade history', () => {
  const HISTORY = 'grandexchange.rsprofile.AbCdEf12.tradeHistory';
  // Three weeks before Hardcore Worlds opened, and the first moment of 2013, from where a time counts.
  const BEFORE = 1791828000000;
  const YEAR_2013 = Date.UTC(2013, 0, 1);

  const DAY = 24 * 60 * 60_000;
  // When the file was written: after every trade a test puts in it, unless the test says otherwise.
  const WRITTEN = HARDCORE_OPENED + 50 * DAY;

  const accountsWith = (history) => parseRsProfile(profileText(`${HISTORY}=${history}`), WRITTEN).accounts;
  const tradedBefore = (...entries) => accountsWith(JSON.stringify(entries))[0].tradedBefore;
  // A made-up trade: one abyssal whip, with a price no other number of these tests contains.
  const trade = (time, under = 't') => ({ b: true, i: 4151, q: 1, p: 7654321, [under]: time });
  // The oldest trade of a history. It takes a second one, a day younger, to prove anything.
  const FIRST = trade(BEFORE - 3 * DAY);
  const OLD = [FIRST, trade(BEFORE)];

  // The ways a time may be written, each from milliseconds.
  const WRITINGS = [
    ['milliseconds', (ms) => ms],
    ['seconds', (ms) => ms / 1000],
    ['seconds and nanos', (ms) => ({ seconds: ms / 1000, nanos: 0 })],
  ];
  const WRITTEN_UNDER = WRITINGS.flatMap(([label, write]) => [[label, 't', write], [label, 'time', write]]);

  it('two entries before the opening set tradedBefore, whatever their times are written as', () => {
    expect(accountsWith('[{"b":true,"i":4151,"q":1,"p":1,"t":1791741600000},{"b":true,"i":4151,"q":1,"p":1,"t":1791828000000}]')[0].tradedBefore).toBe(true);
    expect(accountsWith('[{"b":true,"i":4151,"q":1,"p":1,"t":1791741600},{"b":true,"i":4151,"q":1,"p":1,"t":1791828000}]')[0].tradedBefore).toBe(true);
    expect(accountsWith('[{"b":true,"i":4151,"q":1,"p":1,"t":{"seconds":1791741600,"nanos":0}},{"b":true,"i":4151,"q":1,"p":1,"t":{"seconds":1791828000,"nanos":0}}]')[0].tradedBefore).toBe(true);
  });

  it.each(WRITTEN_UNDER)('an entry before the opening counts, its time in %s under %s', (_label, under, write) => {
    expect(tradedBefore(FIRST, trade(write(BEFORE), under))).toBe(true);
    expect(tradedBefore(FIRST, trade(write(SURELY_BEFORE - 1000), under))).toBe(true);
    expect(tradedBefore(trade(write(BEFORE), under), trade(SURELY_BEFORE - 1000))).toBe(true);
  });

  // The time of a trade is what the computer's clock said. A clock that is an hour behind dates a trade of the first evening
  // of Hardcore Worlds before the opening, and that must not make a Hardcore character a main.
  it.each(WRITTEN_UNDER)('an entry of the last day before the opening proves nothing, its time in %s under %s', (_label, under, write) => {
    expect(tradedBefore(FIRST, trade(write(HARDCORE_OPENED - 1000), under))).toBe(false);
    expect(tradedBefore(FIRST, trade(write(HARDCORE_OPENED - 30 * 60_000), under))).toBe(false);
    expect(tradedBefore(FIRST, trade(write(SURELY_BEFORE), under))).toBe(false);
  });

  it.each(WRITTEN_UNDER)('an entry from the opening on does not count, its time in %s under %s', (_label, under, write) => {
    expect(tradedBefore(FIRST, trade(write(HARDCORE_OPENED + 1000), under))).toBe(false);
    expect(tradedBefore(FIRST, trade(write(HARDCORE_OPENED), under))).toBe(false);
    expect(tradedBefore(trade(write(HARDCORE_OPENED), under), trade(write(HARDCORE_OPENED + 5 * DAY), under))).toBe(false);
  });

  it('draws the line a day before the opening, to the millisecond', () => {
    expect(SURELY_BEFORE).toBe(HARDCORE_OPENED - 24 * 60 * 60_000);
    expect(tradedBefore(FIRST, trade(SURELY_BEFORE - 1))).toBe(true);
    expect(tradedBefore(FIRST, trade(SURELY_BEFORE))).toBe(false);
    expect(tradedBefore(FIRST, trade(HARDCORE_OPENED - 1))).toBe(false);
    expect(tradedBefore(FIRST, trade({ seconds: SURELY_BEFORE / 1000 - 1, nanos: 999999999 }))).toBe(true);
    expect(tradedBefore(FIRST, trade({ seconds: SURELY_BEFORE / 1000, nanos: 0 }))).toBe(false);
  });

  it.each(WRITTEN_UNDER)('only a time after 1 January 2013 counts, written in %s under %s', (_label, under, write) => {
    expect(tradedBefore(trade(write(YEAR_2013 + 1000), under), trade(BEFORE))).toBe(true);
    expect(tradedBefore(trade(write(YEAR_2013), under), trade(BEFORE))).toBe(false);
    expect(tradedBefore(trade(write(YEAR_2013 - 1000), under), trade(BEFORE))).toBe(false);
    expect(tradedBefore(trade(write(0), under), trade(BEFORE))).toBe(false);
    expect(tradedBefore(trade(write(-BEFORE), under), trade(BEFORE))).toBe(false);
  });

  // A computer whose clock lost its time starts at an old date, often years back, and is put right minutes later. A trade of
  // those minutes carries the old date. So one trade proves nothing, and neither do several of one such while: it takes two
  // that lie a day or more apart.
  it('takes two old trades a day or more apart, since one wrong start of the clock can date one', () => {
    const later = trade(HARDCORE_OPENED + 6 * DAY);
    const start = Date.UTC(2020, 0, 1);
    expect(tradedBefore(trade(start), later)).toBe(false);
    expect(tradedBefore(trade(start), trade(start + 60_000), trade(start + 8 * 60 * 60_000), later)).toBe(false);
    expect(tradedBefore(trade(BEFORE), later)).toBe(false);
    expect(tradedBefore(trade(BEFORE), trade(BEFORE + DAY - 1), later)).toBe(false);
    expect(tradedBefore(trade(BEFORE), trade(BEFORE + DAY), later)).toBe(true);
    expect(tradedBefore(trade(BEFORE), trade(BEFORE), trade(BEFORE + DAY), later)).toBe(true);
    // One old trade and one of the last day before the opening are a day apart, but only one of them is surely old.
    expect(tradedBefore(trade(SURELY_BEFORE - 1), trade(SURELY_BEFORE + DAY - 1), later)).toBe(false);
  });

  // The file was written after every trade in it. A trade from later than that was dated by a clock that has been set back
  // since, and such a clock proves nothing.
  it('proves nothing by a history with a trade from after the file was written', () => {
    expect(WRITTEN).toBeGreaterThan(HARDCORE_OPENED);
    expect(tradedBefore(...OLD, trade(WRITTEN))).toBe(true);
    expect(tradedBefore(...OLD, trade(WRITTEN + CLOCK_SLACK_MS))).toBe(true);
    expect(tradedBefore(...OLD, trade(WRITTEN + CLOCK_SLACK_MS + 1))).toBe(false);
    expect(tradedBefore(...OLD, trade(WRITTEN + 90 * DAY))).toBe(false);
    // Without the time of the file nothing can be said of that.
    for (const written of [undefined, null, NaN, String(WRITTEN)]) {
      expect(parseRsProfile(profileText(`${HISTORY}=${JSON.stringify(OLD)}`), written).accounts[0].tradedBefore, String(written)).toBe(false);
    }
  });

  it('tells seconds from milliseconds by the size of the number', () => {
    // As milliseconds this is January 1970, as seconds October 2026.
    expect(tradedBefore(FIRST, trade(1791828000))).toBe(true);
    // As seconds this lies fifty thousand years ahead, as milliseconds in October 2026.
    expect(tradedBefore(FIRST, trade(1791828000000))).toBe(true);
    // Around 10^11, where the one ends and the other begins, a number is no time of a trade either way.
    expect(tradedBefore(FIRST, trade(1e11 - 1))).toBe(false);
    expect(tradedBefore(FIRST, trade(1e11))).toBe(false);
    // The seconds of { seconds } are seconds whatever their size.
    expect(tradedBefore(FIRST, trade({ seconds: BEFORE }))).toBe(false);
  });

  describe('the place of an entry in the list', () => {
    // RuneLite writes the list newest last, so a time never lies before the one that stands ahead of it.
    const later = trade(HARDCORE_OPENED + 86400000);
    const NO_TIMES = [null, 'text', { i: 4151 }, trade(0), trade('text')];

    it('needs no more than the two oldest entries to be from before the opening', () => {
      expect(tradedBefore(later, later)).toBe(false);
      expect(tradedBefore(...OLD, later, later)).toBe(true);
    });

    it('proves nothing where one time lies before an earlier one: the clock was set back', () => {
      expect(tradedBefore(later, ...OLD)).toBe(false);
      expect(tradedBefore(trade(HARDCORE_OPENED + 6 * DAY), trade(HARDCORE_OPENED + 7 * DAY), ...OLD)).toBe(false);
      expect(tradedBefore(later, ...OLD, later)).toBe(false);
      expect(tradedBefore(...OLD, later, trade(BEFORE + 1000), later)).toBe(false);
      expect(tradedBefore(...OLD, FIRST)).toBe(false);
      expect(tradedBefore(...OLD, later, trade(HARDCORE_OPENED + 1000))).toBe(false);
      expect(tradedBefore(later, null, 'text', { i: 4151 }, later, ...OLD)).toBe(false);
      // The opening itself is later already, and so is the last day before it.
      expect(tradedBefore(trade(HARDCORE_OPENED), ...OLD)).toBe(false);
      expect(tradedBefore(trade(HARDCORE_OPENED - 60 * 60_000), ...OLD)).toBe(false);
    });

    // A clock is put right by a few seconds all the time.
    it('minds no step back of ten minutes or less, counted from the latest time before it', () => {
      expect(CLOCK_SLACK_MS).toBe(10 * 60_000);
      expect(tradedBefore(...OLD, trade(BEFORE - CLOCK_SLACK_MS), later)).toBe(true);
      expect(tradedBefore(...OLD, trade(BEFORE - CLOCK_SLACK_MS - 1), later)).toBe(false);
      // Two small steps make one that is too long.
      expect(tradedBefore(...OLD, trade(BEFORE - 6 * 60_000), trade(BEFORE - 12 * 60_000), later)).toBe(false);
    });

    it('passes over an entry without a time, which says nothing of the clock', () => {
      expect(tradedBefore(...NO_TIMES, ...OLD, later)).toBe(true);
      expect(tradedBefore(FIRST, ...NO_TIMES, trade(BEFORE), later)).toBe(true);
      expect(tradedBefore(...NO_TIMES, later, ...OLD)).toBe(false);
      expect(tradedBefore(...OLD, ...NO_TIMES)).toBe(true);
    });
  });

  it('takes an entry with a time under both names only where the two agree', () => {
    // A name whose value is null counts as not there.
    expect(tradedBefore(FIRST, { t: null, time: BEFORE })).toBe(true);
    expect(tradedBefore(FIRST, { t: BEFORE, time: null })).toBe(true);
    // The same time counts, in whatever way each is written.
    expect(tradedBefore(FIRST, { t: BEFORE, time: BEFORE })).toBe(true);
    expect(tradedBefore(FIRST, { t: BEFORE, time: { seconds: BEFORE / 1000, nanos: 0 } })).toBe(true);
    // Of two times that disagree nobody can say which is right, so neither proves anything.
    expect(tradedBefore(FIRST, { t: HARDCORE_OPENED + 1000, time: BEFORE })).toBe(false);
    expect(tradedBefore(FIRST, { t: BEFORE, time: HARDCORE_OPENED + 1000 })).toBe(false);
    expect(tradedBefore(FIRST, { t: BEFORE, time: BEFORE + 1000 })).toBe(false);
    expect(tradedBefore(FIRST, { t: 0, time: BEFORE })).toBe(false);
    expect(tradedBefore(FIRST, { t: 'text', time: BEFORE })).toBe(false);
    expect(tradedBefore(FIRST, { t: BEFORE, time: 'text' })).toBe(false);
  });

  it.each([
    ['an empty value', ''],
    ['a cut-off object', '{'],
    ['a cut-off list', '[{"b":true,"i":4151,"q":1,"p":7654321,"t":1791828000000'],
    ['plain text', 'not json'],
    ['an empty object', '{}'],
    ['an empty list', '[]'],
    ['the text null', 'null'],
    ['a bare time', '1791828000000'],
    ['a JSON string of a history', JSON.stringify('[{"t":1791828000000}]')],
    ['a list of other things', '[1,null]'],
    ['a list of bare times', '[1791828000000,1791828000]'],
    ['a trade as the whole value', '{"b":true,"i":4151,"t":1791828000000}'],
    ['a list inside an object', '{"trades":[{"t":1791828000000}]}'],
    ['a list inside the list', '[[{"t":1791828000000}]]'],
    ['a trade inside an entry', '[{"trade":{"t":1791828000000}}]'],
    ['an entry without a time', '[{"b":true,"i":4151,"q":1,"p":1791828000000}]'],
    ['a time of 0', '[{"b":true,"i":4151,"q":1,"p":1,"t":0}]'],
    ['a time as text', '[{"t":"1791828000000"},{"time":"2026-10-12T18:00:00Z"}]'],
    ['a time that is null', '[{"t":null}]'],
    ['a time under `time` that is null', '[{"time":null}]'],
    ['both times null', '[{"t":null,"time":null}]'],
    ['a time that is true', '[{"t":true}]'],
    ['a time that is a list', '[{"t":[1791828000000]}]'],
    ['a time under another name', '[{"T":1791828000000,"Time":1791828000000,"timestamp":1791828000000,"ts":1791828000000}]'],
    ['an object without seconds', '[{"t":{"nanos":0}},{"t":{}},{"t":{"millis":1791828000000}}]'],
    ['seconds as text', '[{"t":{"seconds":"1791828000","nanos":0}}]'],
    ['seconds inside seconds', '[{"t":{"seconds":{"seconds":1791828000}}}]'],
    ['a number too large to be one', '[{"t":1e999},{"t":-1e999},{"t":{"seconds":1e999}}]'],
  ])('a history that is no list, or has no times, says nothing: %s', (_label, history) => {
    const accounts = accountsWith(history);
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ rsn: 'Test Main', accountHash: '1234567890123', tradedBefore: false });
  });

  it('reads a history of any length', () => {
    const many = Array.from({ length: 200_000 }, (_, index) => ({ t: BEFORE - 3 * DAY + index * 1000 }));
    expect(tradedBefore(...many.slice(0, 80_000))).toBe(false);
    expect(accountsWith(JSON.stringify(many))[0].tradedBefore).toBe(true);
  });

  it('says no for an account without a history', () => {
    expect(parseRsProfile(profileText(), WRITTEN).accounts[0].tradedBefore).toBe(false);
  });

  it('keeps the history of one profile from every other', () => {
    const accounts = parseRsProfile(
      [
        profileText(`${HISTORY}=${JSON.stringify([trade(HARDCORE_OPENED + 1000)])}`),
        'rsprofile.rsprofile.Second22.displayName=Second Main',
        'rsprofile.rsprofile.Second22.type=STANDARD',
        'rsprofile.rsprofile.Second22.accountHash=2222222222222',
        `grandexchange.rsprofile.Second22.tradeHistory=${JSON.stringify(OLD)}`,
        // A League character of the first main. What it traded there says nothing of the main game.
        'rsprofile.rsprofile.League33.displayName=Test Main',
        'rsprofile.rsprofile.League33.type=GRID_MASTER',
        'rsprofile.rsprofile.League33.accountHash=1234567890123',
        `grandexchange.rsprofile.League33.tradeHistory=${JSON.stringify(OLD)}`,
        // A history without a profile to belong to gives no account.
        `grandexchange.rsprofile.Nobody44.tradeHistory=${JSON.stringify(OLD)}`,
      ].join('\n'),
      WRITTEN,
    ).accounts;

    expect(accounts.map(({ rsn, tradedBefore: traded, otherModes }) => ({ rsn, traded, otherModes }))).toEqual([
      { rsn: 'Test Main', traded: false, otherModes: true },
      { rsn: 'Second Main', traded: true, otherModes: false },
    ]);
  });

  describe('a profile without a number', () => {
    // A STANDARD profile (key Qm7_xK2a) that has a name and an old history, and the given lines.
    const namedOnly = (name, ...lines) => [
      `rsprofile.rsprofile.Qm7_xK2a.displayName=${name}`,
      'rsprofile.rsprofile.Qm7_xK2a.type=STANDARD',
      `grandexchange.rsprofile.Qm7_xK2a.tradeHistory=${JSON.stringify(OLD)}`,
      ...lines,
    ].join('\n');

    // A name can belong to another character by now, so only a number says whose trades these were.
    it.each([
      ['no number at all', []],
      ['RuneLite\'s "no hash" value -1', ['rsprofile.rsprofile.Qm7_xK2a.accountHash=-1']],
      ['a number that cannot be read', ['rsprofile.rsprofile.Qm7_xK2a.accountHash=abc']],
    ])('proves nothing by its history, with %s', (_label, lines) => {
      const { accounts } = parseRsProfile(namedOnly('Old Name', ...lines), WRITTEN);
      expect(accounts).toHaveLength(1);
      expect(accounts[0]).toMatchObject({ accountHash: null, rsn: 'Old Name', tradedBefore: false });
    });

    it('proves by the same history once it has its number', () => {
      const { accounts } = parseRsProfile(namedOnly('Old Name', 'rsprofile.rsprofile.Qm7_xK2a.accountHash=77'), WRITTEN);
      expect(accounts[0]).toMatchObject({ accountHash: '77', rsn: 'Old Name', tradedBefore: true });
    });

    it.each([
      ['before it in the file', (old, numbered) => [old, numbered]],
      ['behind it in the file', (old, numbered) => [numbered, old]],
    ])('says nothing of a numbered profile of the same name, standing %s', (_label, order) => {
      const { accounts } = parseRsProfile(order(namedOnly('test main'), profileText()).join('\n'), WRITTEN);
      expect(accounts).toHaveLength(1);
      expect(accounts[0]).toMatchObject({ accountHash: '1234567890123', profileKey: 'AbCdEf12', tradedBefore: false });
    });
  });

  it('reads the history as RuneLite writes it, with its colons escaped', () => {
    const escaped = JSON.stringify(OLD).replaceAll(':', '\\:');
    expect(accountsWith(escaped)[0].tradedBefore).toBe(true);
  });

  it('nothing of the history is in the answer', () => {
    const history = JSON.stringify([FIRST, trade({ seconds: 1791828000, nanos: 0 }), trade(HARDCORE_OPENED + 1000, 'time')]);
    const answer = parseRsProfile(profileText(`${HISTORY}=${history}`), WRITTEN);

    // The whole of the account: its name, its number, an empty partial and the two answers.
    expect(answer).toEqual({
      accounts: [
        {
          accountHash: '1234567890123',
          profileKey: 'AbCdEf12',
          rsn: 'Test Main',
          partial: { rsn: 'Test Main', accountHash: '1234567890123', sections: {} },
          otherModes: false,
          tradedBefore: true,
        },
      ],
    });
    const output = JSON.stringify(answer);
    for (const part of ['4151', 'tradeHistory', 'grandexchange', '7654321', '1791828000', String(HARDCORE_OPENED + 1000), 'nanos']) {
      expect(output).not.toContain(part);
    }
  });

  it('nothing of a history that cannot be read is in an error, and nothing is written to the console', () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
    try {
      // Broken in the middle: there the parser of JSON quotes the text around the place in its own error. A text that is
      // only cut off is not quoted. The first check holds this test to that: should a later Node quote nothing, it fails.
      const broken = '[{"b":true,"i":4151,"q":1,"t":1791828000000,"p":7654321},oops]';
      expect(() => JSON.parse(broken)).toThrow(/7654321/);

      let accounts = null;
      expect(() => {
        accounts = accountsWith(broken);
      }).not.toThrow();
      // Its first entry is whole and old, but a list that is broken is no list.
      expect(accounts).toHaveLength(1);
      expect(accounts[0].tradedBefore).toBe(false);
      expect(JSON.stringify(accounts)).not.toMatch(/4151|7654321|1791828000|oops/);

      // A value java.util.Properties refuses stops the whole file, as it does for every key that is read.
      let refusal = null;
      try {
        accountsWith('[{"i":4151,"p":7654321,"t":1791828000000,"n":"\\uZZZZ"}]');
      } catch (error) {
        refusal = error;
      }
      expect(refusal).toBeInstanceOf(Error);
      expect(refusal.message).toBe('Malformed \\uxxxx encoding.');
      expect(`${refusal.stack}${JSON.stringify(refusal)}${String(refusal.cause)}`).not.toMatch(/4151|7654321|1791828000/);

      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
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

  it('hands on both answers of the settings, and nothing of the trade history', async () => {
    const history = '[{"b":true,"i":4151,"q":1,"p":7654321,"t":1760000000000},{"b":true,"i":4151,"q":1,"p":7654321,"t":1760200000000}]';
    const text = [
      profileText(`grandexchange.rsprofile.AbCdEf12.tradeHistory=${history}`),
      'rsprofile.rsprofile.ZyXwVu98.type=GRID_MASTER',
      'rsprofile.rsprofile.ZyXwVu98.accountHash=1234567890123',
    ].join('\n');

    const result = await readRuneliteConfig('C:/fake/file.properties', { fsImpl: flakyFs(text, 0, 'EBUSY'), sleep: noSleep });

    expect(result.accounts).toHaveLength(1);
    expect(result.accounts[0]).toMatchObject({ rsn: 'Test Main', otherModes: true, tradedBefore: true });
    expect(JSON.stringify(result)).not.toMatch(/4151|7654321|1760000000|1760200000|tradeHistory|grandexchange/);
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
