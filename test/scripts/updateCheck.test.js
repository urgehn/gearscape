// The parts of the update check (scripts/update-check.mjs) that decide something: where it may run,
// which two versions it takes, what counts as the user's data having survived, and what the result
// says. The check itself installs GearScape and drives it, which no test may do on the computer of
// a developer; it runs in the workflow update-check.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECKS as ALL_CHECKS, main } from '../../scripts/update-check.mjs';
import { readAsarFile, versionInAsar } from '../../scripts/update-check/asar.mjs';
import { changedFiles, gearFiles, plantGear, playedOn } from '../../scripts/update-check/gear.mjs';
import { appEnv, leftovers, notThrowaway } from '../../scripts/update-check/guard.mjs';
import { CHANGES, changesFor, compareProfiles, differences, readProfile, seedProfile, updateNoted } from '../../scripts/update-check/profile.mjs';
import { createReport, markdown, trail } from '../../scripts/update-check/report.mjs';
import { channelFileOf, checkInstaller, chooseVersions, compareVersions, feedVersion, readChannelFile, updateChannelFor } from '../../scripts/update-check/versions.mjs';
import { mainProcesses, smokeVerdict } from '../../scripts/update-check/windows.mjs';
import { createPortfolioFiles } from '../../src/main/portfolio/files.js';
import { createGearWatch } from '../../src/main/portfolio/watch.js';
import { createSettings } from '../../src/main/settings.js';
import { smokeReport } from '../../src/main/smoke.js';
import { createAccountStore } from '../../src/main/sync/accountStore.js';
import { readExporterSnapshots } from '../../src/main/sync/exporter.js';
import { createTrades } from '../../src/main/trades.js';
import { addEntry, emptyBook, setMark } from '../../src/shared/portfolio/book.js';
import { dayOf } from '../../src/shared/portfolio/days.js';

const RUNNER = Object.freeze({ GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted' });

describe('where the update check may run', () => {
  it('is a GitHub-hosted Windows runner', () => {
    expect(notThrowaway(RUNNER, 'win32')).toEqual([]);
  });

  it('is no developer computer, no runner of one\'s own and no other system', () => {
    expect(notThrowaway({}, 'win32')).toHaveLength(2);
    expect(notThrowaway({ GITHUB_ACTIONS: 'true' }, 'win32')).toEqual([expect.stringContaining('RUNNER_ENVIRONMENT')]);
    expect(notThrowaway({ GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'self-hosted' }, 'win32')).toEqual([expect.stringContaining('RUNNER_ENVIRONMENT')]);
    expect(notThrowaway({ RUNNER_ENVIRONMENT: 'github-hosted' }, 'win32')).toEqual([expect.stringContaining('GITHUB_ACTIONS')]);
    expect(notThrowaway({ ...RUNNER, GITHUB_ACTIONS: '1' }, 'win32')).toHaveLength(1);
    expect(notThrowaway(RUNNER, 'linux')).toEqual([expect.stringContaining('Windows')]);
  });

  it('holds no GearScape and no profile of it', () => {
    expect(leftovers({ installed: [], folders: [] })).toEqual([]);
    expect(leftovers({ installed: [{ name: 'GearScape 2.4.1' }], folders: [] })).toEqual([expect.stringContaining('GearScape 2.4.1')]);
    expect(leftovers({ installed: [], folders: ['C:\\x\\GearScape'] })).toEqual([expect.stringContaining('C:\\x\\GearScape')]);
  });

  it('is asked before anything is looked at, and nothing is run where it is refused', async () => {
    const look = vi.fn();
    const run = vi.fn();
    const say = vi.fn();
    expect(await main({ env: {}, platform: 'win32', look, run, say })).toBe(2);
    expect(look).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(say.mock.calls.flat().join('\n')).toMatch(/refuses to run/);
  });

  it('runs nothing where GearScape is installed or has a profile', async () => {
    const run = vi.fn();
    const look = async () => ({ installed: [{ name: 'GearScape 2.4.2' }], folders: [] });
    expect(await main({ env: RUNNER, platform: 'win32', look, run, say: () => {} })).toBe(2);
    expect(run).not.toHaveBeenCalled();
  });

  it('runs on a clean runner, and hands on whether the run was sound', async () => {
    const look = async () => ({ installed: [], folders: [] });
    expect(await main({ env: RUNNER, platform: 'win32', look, run: async () => true, say: () => {} })).toBe(0);
    expect(await main({ env: RUNNER, platform: 'win32', look, run: async () => false, say: () => {} })).toBe(1);
  });
});

describe('the environment the app is started in', () => {
  it('holds no token of the runner and none of the switches of a development or smoke run', () => {
    const env = appEnv({
      PATH: 'p', APPDATA: 'a', GH_TOKEN: 't', GITHUB_TOKEN: 't', gh_token: 't', ACTIONS_RUNTIME_TOKEN: 't', ACTIONS_ID_TOKEN_REQUEST_URL: 'u', NODE_AUTH_TOKEN: 't',
      ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: 'x', GEARSCAPE_SMOKE: '1', GEARSCAPE_USER_DATA_DIR: 'x', SOME_SECRET: 's',
    });
    expect(env).toEqual({ PATH: 'p', APPDATA: 'a' });
  });
});

const NSIS = ['GearScape-Setup.exe', 'GearScape-Setup.exe.blockmap'];
const release = (version, { draft = false, assets = [...NSIS, version.includes('-') ? 'beta.yml' : 'latest.yml'] } = {}) => ({
  tag_name: `v${version}`, draft, prerelease: version.includes('-'), assets: assets.map((name) => ({ name, browser_download_url: `https://example.test/${version}/${name}` })),
});
const PUBLIC = [release('2.4.2-beta.9'), release('2.4.2-beta.10'), release('2.4.2-beta.2'), release('2.4.1', { assets: ['GearScape-Setup.exe', 'RELEASES'] })];

describe('the order of versions', () => {
  it('counts beta numbers as numbers and puts a beta below its release', () => {
    const sorted = ['2.4.2', '2.4.2-beta.10', '2.4.10-beta.1', '2.4.2-beta.9', '2.4.1'].sort(compareVersions);
    expect(sorted).toEqual(['2.4.1', '2.4.2-beta.9', '2.4.2-beta.10', '2.4.2', '2.4.10-beta.1']);
    expect(compareVersions('2.4.2-beta.3', '2.4.2-beta.3')).toBe(0);
  });

  it('refuses what is no version of GearScape', () => {
    expect(() => compareVersions('2.4.2-rc.1', '2.4.2')).toThrow(/unsupported version/);
  });
});

describe('the two versions of a run', () => {
  const pick = (options) => {
    const { from, expect: to } = chooseVersions(options);
    return [from.version, to.version];
  };

  it('are the newest public release and the one before it', () => {
    expect(pick({ releases: PUBLIC })).toEqual(['2.4.2-beta.9', '2.4.2-beta.10']);
    expect(pick({ releases: PUBLIC, from: '', expect: '' })).toEqual(['2.4.2-beta.9', '2.4.2-beta.10']);
  });

  it('can be named, as a version or as a tag', () => {
    expect(pick({ releases: PUBLIC, from: 'v2.4.2-beta.2', expect: 'v2.4.2-beta.10' })).toEqual(['2.4.2-beta.2', '2.4.2-beta.10']);
    expect(pick({ releases: PUBLIC, expect: '2.4.2-beta.10' })).toEqual(['2.4.2-beta.9', '2.4.2-beta.10']);
  });

  it('are never a draft, nor a release without the installer or its update file', () => {
    const more = [
      ...PUBLIC,
      release('2.4.2-beta.13', { draft: true }),
      release('2.4.2-beta.12', { assets: NSIS }),
      release('2.4.2-beta.11', { assets: ['beta.yml'] }),
      { tag_name: 'nightly', draft: false, assets: [] },
    ];
    expect(pick({ releases: more })).toEqual(['2.4.2-beta.9', '2.4.2-beta.10']);
    expect(() => chooseVersions({ releases: more, expect: '2.4.2-beta.13' })).toThrow(/2\.4\.2-beta\.13 is not a public release/);
    // The first release under Squirrel has a setup, but nothing an update could start from.
    expect(() => chooseVersions({ releases: more, from: '2.4.1' })).toThrow(/2\.4\.1 is not a public release/);
  });

  it('go from a beta to the stable release it led to', () => {
    expect(pick({ releases: [...PUBLIC, release('2.4.2')] })).toEqual(['2.4.2-beta.10', '2.4.2']);
  });

  it('refuse a version that is not public, one the feed no longer offers, and a way back', () => {
    expect(() => chooseVersions({ releases: PUBLIC, expect: '2.4.2-beta.99' })).toThrow(/2\.4\.2-beta\.99 is not a public release/);
    expect(() => chooseVersions({ releases: PUBLIC, expect: '2.4.2-beta.9' })).toThrow(/offers 2\.4\.2-beta\.10/);
    expect(() => chooseVersions({ releases: PUBLIC, from: '2.4.2-beta.10' })).toThrow(/not older/);
    expect(() => chooseVersions({ releases: [release('2.4.2-beta.1')] })).toThrow(/no public release older/);
    expect(() => chooseVersions({ releases: [] })).toThrow(/no public release/);
  });

  it('are what a stable user is offered, where both are stable', () => {
    const both = [...PUBLIC, release('2.4.2'), release('2.4.3'), release('2.4.4-beta.1')];
    // A beta after it is not offered on the stable channel, so it does not stand in the way.
    expect(pick({ releases: both, from: '2.4.2', expect: '2.4.3' })).toEqual(['2.4.2', '2.4.3']);
    expect(() => chooseVersions({ releases: both, from: '2.4.2-beta.10', expect: '2.4.3' })).toThrow(/offers 2\.4\.4-beta\.1/);
  });

  it('follow the channel that is offered the new version', () => {
    expect(updateChannelFor('2.4.2-beta.9', '2.4.2-beta.10')).toBe('beta');
    expect(updateChannelFor('2.4.2-beta.10', '2.4.2')).toBe('beta');
    expect(updateChannelFor('2.4.2', '2.4.3-beta.1')).toBe('beta');
    expect(updateChannelFor('2.4.2', '2.4.3')).toBe('stable');
  });
});

describe('what the public feed offers', () => {
  const entry = (tag) => `<entry><id>x/${tag}</id><link rel="alternate" type="text/html" href="https://github.com/o/r/releases/tag/${tag}"/><title>t</title></entry>`;
  const feed = (...tags) => `<feed><link type="text/html" rel="alternate" href="https://github.com/o/r/releases"/>${tags.map(entry).join('')}</feed>`;

  it('is its first release, as the updater reads it', () => {
    expect(feedVersion(feed('v2.4.2-beta.10', 'v2.4.2-beta.9'))).toBe('2.4.2-beta.10');
    expect(feedVersion(feed('website', 'v2.4.2'))).toBe('2.4.2');
    expect(feedVersion(feed())).toBeNull();
    expect(feedVersion('')).toBeNull();
  });
});

describe('the update file of a release', () => {
  const yml = 'version: 2.4.2-beta.9\nfiles:\n  - url: GearScape-Setup.exe\n    sha512: AAAA==\n    size: 3\npath: GearScape-Setup.exe\nsha512: AAAA==\nreleaseDate: \'2026-12-21T00:56:45.498Z\'\n';

  it('is named by the channel of the version', () => {
    expect(channelFileOf('2.4.2-beta.9')).toBe('beta.yml');
    expect(channelFileOf('2.4.2')).toBe('latest.yml');
  });

  it('says the version, the checksum and the size', () => {
    expect(readChannelFile(yml)).toEqual({ version: '2.4.2-beta.9', sha512: 'AAAA==', size: 3 });
    expect(() => readChannelFile('Not Found')).toThrow(/no version, sha512 or size/);
  });

  it('is held against the installer', () => {
    const abc = Buffer.from('abc');
    const right = { version: '1.0.0', size: 3, sha512: '3a81oZNherrMQXNJriBBMRLm+k6JqX6iCp7u5ktV05ohkpkqJ0/BqDa6PCOj/uu9RU1EI2Q86A4qmslPpUyknw==' };
    expect(checkInstaller(abc, right, '1.0.0')).toEqual([]);
    expect(checkInstaller(abc, { ...right, sha512: 'x' }, '1.0.0')).toEqual([expect.stringContaining('sha512')]);
    expect(checkInstaller(abc, { ...right, size: 4 }, '1.0.0')).toEqual([expect.stringContaining('4 bytes')]);
    expect(checkInstaller(abc, right, '1.0.1')).toEqual([expect.stringContaining('1.0.0')]);
  });
});

describe('the version of the installed app', () => {
  // An archive as Electron packs one: two lengths in front of a header in JSON, then the files.
  function asar(files) {
    let offset = 0;
    const header = JSON.stringify({ files: Object.fromEntries(Object.entries(files).map(([name, text]) => {
      const item = { size: Buffer.byteLength(text), offset: String(offset) };
      offset += item.size;
      return [name, item];
    })) });
    const json = Buffer.from(header);
    const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4);
    json.copy(padded);
    const head = Buffer.alloc(16);
    head.writeUInt32LE(4, 0);
    head.writeUInt32LE(padded.length + 8, 4);
    head.writeUInt32LE(padded.length + 4, 8);
    head.writeUInt32LE(json.length, 12);
    return Buffer.concat([head, padded, ...Object.values(files).map((text) => Buffer.from(text))]);
  }
  let dir;
  beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'gearscape-asar-test-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is read from the package.json in its archive', () => {
    const file = path.join(dir, 'app.asar');
    writeFileSync(file, asar({ 'a.txt': 'æøå', 'package.json': '{"version":"2.4.2-beta.10"}' }));
    expect(readAsarFile(file, 'a.txt').toString()).toBe('æøå');
    expect(versionInAsar(file)).toBe('2.4.2-beta.10');
  });

  it('is not known while the installer replaces the archive', () => {
    const file = path.join(dir, 'app.asar');
    expect(versionInAsar(file)).toBeNull();
    writeFileSync(file, asar({ 'package.json': '{"version":"2.4.2"}' }).subarray(0, 40));
    expect(versionInAsar(file)).toBeNull();
    writeFileSync(file, '');
    expect(versionInAsar(file)).toBeNull();
  });
});

describe('the processes of the app', () => {
  const exe = 'C:\\Apps\\GearScape\\GearScape.exe';
  const list = [
    { pid: 1, path: 'c:\\apps\\gearscape\\GearScape.exe', command: `"${exe}" --updated` },
    { pid: 2, path: exe, command: `"${exe}" --type=renderer --x` },
    { pid: 3, path: 'C:\\cache\\GearScape-Setup.exe', command: 'GearScape-Setup.exe /S' },
    { pid: 4, path: null, command: null },
  ];
  it('are told from its helpers and from the installer', () => {
    expect(mainProcesses(list, exe).map(({ pid }) => pid)).toEqual([1]);
  });
});

describe('the verdict of the packaged smoke run', () => {
  it('is the line the app prints', () => {
    const ok = smokeReport({ ok: true, problems: [], counts: { images: 3, outbound: 0 } });
    const bad = smokeReport({ ok: false, problems: ['a', 'b'] });
    expect(smokeVerdict(`x\r\n${ok}\r\n`)).toEqual({ ok: true, line: ok });
    expect(smokeVerdict(`${bad}\n`)).toEqual({ ok: false, line: bad });
    expect(smokeVerdict('SMOKED\n')).toBeNull();
    expect(smokeVerdict('')).toBeNull();
  });
});

describe('the profile of the update check', () => {
  let dir;
  beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'gearscape-update-check-test-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('holds two invented accounts, settings, a watchlist, recorded trades and the data of the wiki, and no answers for a network stub', async () => {
    const profile = path.join(dir, 'profile');
    const seeded = await seedProfile({ profile, smokeProfile: path.join(dir, 'smoke'), updateChannel: 'beta' });
    expect(readdirSync(profile).sort()).toEqual(['accounts', 'settings.json', 'trades', 'wiki-cache']);

    const store = createAccountStore(path.join(profile, 'accounts'));
    await store.load();
    expect(store.list().map(({ id }) => id).sort()).toEqual([...seeded.accountIds].sort());
    // No player can have a name of more than twelve characters, so the hiscores know neither.
    for (const { rsn } of store.list()) expect(rsn.length).toBeGreaterThan(12);
    const main = store.get(seeded.accountIds[0]);
    expect(main.manual.trading.watchlist).toEqual(seeded.watchlist);
    expect(seeded.watchlist.length).toBeGreaterThan(1);
    expect(main.sections.bank.value.items.length).toBeGreaterThan(0);

    const { trades } = await createTrades({ dir: path.join(profile, 'trades') }).get(main);
    expect(trades).toEqual(seeded.trades);
    expect(trades.map(({ status, buys, sells }) => [status, buys.length, sells.length])).toEqual([['done', 1, 2], ['open', 1, 0]]);

    const settings = createSettings(path.join(profile, 'settings.json'));
    expect(await settings.load()).toMatchObject({ selectedAccountId: seeded.accountIds[0], updateChannel: 'beta', unlock: null, ownerUnlock: false });
    // The smoke profile is whole, for the packaged smoke run.
    expect(readdirSync(path.join(dir, 'smoke')).sort()).toEqual(['.runelite', 'accounts', 'answers', 'gear-use', 'portfolio', 'settings.json', 'trades', 'wiki-cache']);
  });

  it('is asked for changes that no fresh profile holds', async () => {
    const settings = createSettings(path.join(dir, 'settings.json'));
    const defaults = settings.get();
    const wanted = Object.assign({}, ...CHANGES.filter((change) => change.in === 'settings').map(({ expected }) => expected));
    expect(Object.keys(wanted).length).toBeGreaterThan(5);
    for (const [key, value] of Object.entries(wanted)) expect(defaults[key], key).not.toEqual(value);
    // Each is a value the store keeps.
    expect(await settings.set(wanted)).toMatchObject(wanted);
  });

  it('asks an old version for nothing it does not know yet', () => {
    const ids = (bridge) => changesFor(bridge).map(({ id }) => id);
    expect(ids(['account', 'geTrading', 'playstyle', 'portfolio', 'settings'])).toEqual(CHANGES.map(({ id }) => id));
    // 2.4.2-beta.11 has no purchases and marks, and a version before it no GE Trading either.
    expect(ids(['account', 'geTrading', 'playstyle', 'settings'])).toEqual(CHANGES.map(({ id }) => id).filter((id) => id !== 'a purchase and a mark'));
    expect(ids(['account', 'playstyle', 'settings'])).toEqual(['settings', 'what the player has', 'the focus', 'the advisor']);
  });

  it('is asked for a purchase and a mark that the app takes', () => {
    const { calls: [[record, [entry]], [mark, [{ itemId, ...marked }]]], expected } = CHANGES.find(({ needs }) => needs === 'portfolio');
    expect([record, mark]).toEqual(['portfolio.record', 'portfolio.mark']);
    const { book } = addEntry(emptyBook(), entry, { now: Date.UTC(2026, 11, 26), id: 'a' });
    expect(differences(expected, setMark(book, itemId, marked).book)).toEqual([]);
    expect(differences(expected, emptyBook())).toHaveLength(2);
  });

  describe('and the files of the gear', () => {
    let profile;
    let seeded;
    beforeEach(async () => {
      profile = path.join(dir, 'profile');
      seeded = await seedProfile({ profile, smokeProfile: path.join(dir, 'smoke'), updateChannel: 'beta' });
    });
    const plant = () => plantGear(profile, { account: readProfile(profile)['accounts/rsn_test_alt__fixture_.json'], smokeProfile: path.join(dir, 'smoke') });

    it('are put there for the account that is not shown, as the app writes them', async () => {
      const planted = await plant();
      expect(Object.keys(planted).filter((name) => name.endsWith('.json')).sort()).toEqual(['gear-use/rsn_test_alt__fixture_.json', 'portfolio/rsn_test_alt__fixture_.json']);
      const files = createPortfolioFiles({ dir: profile });
      const account = { id: seeded.accountIds[1], rsn: 'x' };
      expect((await files.book.get(account)).entries.length).toBeGreaterThan(1);
      expect((await files.use.get(account)).days.length).toBeGreaterThan(30);
      expect(gearFiles(profile)).toEqual(planted);
    });

    it('are the same only byte for byte', async () => {
      const planted = await plant();
      expect(changedFiles(planted, gearFiles(profile))).toEqual([]);
      const file = path.join(profile, 'portfolio', 'rsn_test_alt__fixture_.json');
      const text = readFileSync(file, 'utf8');
      // The same values, written another way.
      writeFileSync(file, JSON.stringify(JSON.parse(text), null, 3));
      expect(changedFiles(planted, gearFiles(profile))).toEqual(['portfolio/rsn_test_alt__fixture_.json is not what it was']);
      writeFileSync(file, text);
      rmSync(path.join(profile, 'gear-use'), { recursive: true });
      expect(changedFiles(planted, gearFiles(profile))).toEqual(['gear-use/rsn_test_alt__fixture_.json is gone']);
      // What was made beside them is no change of them.
      expect(changedFiles({}, gearFiles(profile))).toEqual([]);
    });

    it('are part of the comparison around the update, value by value', async () => {
      await plant();
      const before = readProfile(profile);
      const account = { id: seeded.accountIds[1], rsn: 'x' };
      await createPortfolioFiles({ dir: profile }).book.change(account, (book) => ({ book: { ...book, marks: {} } }));
      expect(compareProfiles(before, readProfile(profile)).lost).toEqual([expect.stringMatching(/^portfolio\/rsn_test_alt__fixture_\.json: marks\.\d+ was /), expect.stringContaining('is not there')]);
      rmSync(path.join(profile, 'gear-use'), { recursive: true });
      expect(compareProfiles(before, readProfile(profile)).lost).toContain('gear-use/rsn_test_alt__fixture_.json is gone');
    });

    // The account has no worn gear so far, so what the snapshot brings takes nothing of it away.
    it('are made anew for the first account from a snapshot that changes nothing else of it', async () => {
      const home = path.join(dir, 'home');
      mkdirSync(home);
      const account = readProfile(profile)['accounts/rsn_test_main__fixture_.json'];
      const game = playedOn(home, account);
      game.write();
      // Again and again, as the game does; but never where somebody has a RuneLite folder.
      game.write();
      expect(() => playedOn(home, account)).toThrow();
      const { worn } = game;
      const { snapshots: [snapshot] } = await readExporterSnapshots(path.join(home, '.runelite'));
      expect(snapshot).toMatchObject({ ok: true, loggedIn: true, rsn: account.rsn, live: { worn, fighting: false } });
      expect(dayOf(snapshot.timestamp)).toBe(dayOf(Date.now()));
      const brought = Object.keys(snapshot.partial.sections);
      expect(brought).toEqual(['inventory', 'equipment']);
      for (const name of brought) expect(account.sections).not.toHaveProperty(name);

      const store = createAccountStore(path.join(profile, 'accounts'));
      await store.load();
      const before = readProfile(profile);
      const { account: { id } } = await store.apply(snapshot.partial);
      expect(id).toBe(seeded.accountIds[0]);
      expect(compareProfiles(before, readProfile(profile)).lost).toEqual([]);

      // A day of use is noted by it, once the hiscores have answered that they know no such player.
      const files = createPortfolioFiles({ dir: profile });
      const watch = createGearWatch({ files, isGear: async () => (itemId) => worn.includes(itemId), isOn: () => true, isKnown: () => true });
      await watch.seen(store.get(id), snapshot, { hiscores: null });
      const use = readProfile(profile)['gear-use/rsn_test_main__fixture_.json'];
      expect(use.days).toEqual([dayOf(snapshot.timestamp)]);
      expect(use.items[worn[0]].worn).toEqual(use.days);
    });
  });

  // What an old version that knows the watchlist does to it: it reads the file and writes it anew
  // with the changes asked of it.
  it('keeps its watchlist when an account is changed by a version that knows it', async () => {
    const profile = path.join(dir, 'profile');
    const { accountIds: [id], watchlist } = await seedProfile({ profile, smokeProfile: path.join(dir, 'smoke'), updateChannel: 'beta' });
    const store = createAccountStore(path.join(profile, 'accounts'));
    await store.load();
    const before = readProfile(profile);
    await store.setManual(id, { owned: [4151] });
    const after = readProfile(profile);
    const name = 'accounts/rsn_test_main__fixture_.json';
    expect(after[name].revision).toBeGreaterThan(before[name].revision);
    expect(differences({ watchlist }, after[name].manual.trading)).toEqual([]);
    expect(compareProfiles(before, after).lost).toEqual(['accounts/rsn_test_main__fixture_.json: manual.owned was [] and is [4151]']);
  });

  it('says of the recorded trades what did not come through', async () => {
    const profile = path.join(dir, 'profile');
    const { accountIds: [id], trades } = await seedProfile({ profile, smokeProfile: path.join(dir, 'smoke'), updateChannel: 'beta' });
    const before = readProfile(profile);
    const name = Object.keys(before).find((each) => each.startsWith('trades/'));
    expect(before[name]).toMatchObject({ accountId: id, trades });
    await createTrades({ dir: path.join(profile, 'trades') }).change({ id, rsn: 'x' }, (ledger) => ({ ledger: { ...ledger, trades: ledger.trades.slice(1) } }));
    expect(compareProfiles(before, readProfile(profile)).lost).toEqual([expect.stringContaining(`${name}: trades was `)]);
  });

  const DAY = 24 * 60 * 60 * 1000;
  const files = ({ settings = {}, account = {}, cache = { fetchedAt: DAY, value: 'a' } } = {}) => ({
    'settings.json': { theme: 'default', bossSort: 'tier', installed: { version: '1.0.0', previous: null, since: 5 }, ...settings },
    'accounts/a.json': { id: 'a', revision: 3, updatedAt: 9, manual: { owned: [1, 2], trading: { watchlist: [{ id: 4151 }] } }, ...account },
    'wiki-cache/prices.json': cache,
  });

  it('is the same after an update that only adds to it', () => {
    const before = files();
    const after = files({ settings: { installed: { version: '1.0.1', previous: '1.0.0', since: 6 }, extra: true }, account: { revision: 4, updatedAt: 10 } });
    expect(compareProfiles(before, after)).toEqual({ lost: [], added: ['settings.json: extra'] });
  });

  it('is not the same where a value changed, went, or a file is gone', () => {
    const before = files();
    const lost = (after) => compareProfiles(before, after).lost;
    expect(lost(files({ settings: { bossSort: 'name' } }))).toEqual(['settings.json: bossSort was "tier" and is "name"']);
    expect(lost(files({ account: { manual: { owned: [1], trading: { watchlist: [] } } } }))).toEqual([
      'accounts/a.json: manual.owned was [1,2] and is [1]',
      'accounts/a.json: manual.trading.watchlist was [{"id":4151}] and is []',
    ]);
    const { 'accounts/a.json': gone, ...rest } = files();
    expect(gone).toBeDefined();
    expect(lost(rest)).toEqual(['accounts/a.json is gone']);
    expect(lost({ ...files(), 'accounts/a.json': null })).toEqual(['accounts/a.json cannot be read']);
    expect(lost(files({ account: { revision: 2 } }))).toEqual(['accounts/a.json: revision was 3 and is 2']);
  });

  it('may hold a newer download of the wiki, but no older one and no empty one', () => {
    const before = files();
    expect(compareProfiles(before, files({ cache: { fetchedAt: DAY + 1, value: 'b' } })).lost).toEqual([]);
    expect(compareProfiles(before, files({ cache: { fetchedAt: DAY, value: 'b' } })).lost).toEqual(['wiki-cache/prices.json changed without a new download']);
    expect(compareProfiles(before, files({ cache: { fetchedAt: DAY - 1, value: 'a' } })).lost).toEqual(['wiki-cache/prices.json is older than before']);
    expect(compareProfiles(before, files({ cache: { fetchedAt: DAY + 1 } })).lost).toEqual(['wiki-cache/prices.json holds no data']);
  });

  it('is read as it stands on the disk, without what Chromium keeps there', async () => {
    const profile = path.join(dir, 'profile');
    await seedProfile({ profile, smokeProfile: path.join(dir, 'smoke'), updateChannel: 'stable' });
    writeFileSync(path.join(profile, 'Preferences'), '{}');
    writeFileSync(path.join(profile, 'accounts', 'broken.json'), '{');
    const read = readProfile(profile);
    expect(Object.keys(read).filter((name) => !name.startsWith('wiki-cache/')).sort()).toEqual(['accounts/broken.json', 'accounts/rsn_test_alt__fixture_.json', 'accounts/rsn_test_main__fixture_.json', 'settings.json', 'trades/rsn_test_main__fixture_.json']);
    expect(read['accounts/broken.json']).toBeNull();
    expect(read['settings.json'].updateChannel).toBe('stable');
    expect(Object.keys(read).filter((name) => name.startsWith('wiki-cache/')).length).toBeGreaterThan(10);
  });

  it('says what of the wanted values is not held', () => {
    expect(differences({ a: 1, b: { c: [1] } }, { a: 1, b: { c: [1], d: 2 }, e: 3 })).toEqual([]);
    expect(differences({ a: 1, b: { c: [1] } }, { b: { c: [2] } })).toEqual(['a was 1 and is not there', 'b.c was [1] and is [2]']);
    expect(differences({ a: { b: 1 } }, null)).toEqual(['a was {"b":1} and is not there']);
    expect(differences({ a: null }, { a: null })).toEqual([]);
  });

  it('notes the update it came by', () => {
    const noted = { version: '2.4.2-beta.10', previous: '2.4.2-beta.9', since: 20, builtAt: 1 };
    const versions = { from: '2.4.2-beta.9', expect: '2.4.2-beta.10', clickedAt: 10 };
    expect(updateNoted(noted, versions)).toEqual([]);
    expect(updateNoted({ ...noted, version: '2.4.2-beta.9' }, versions)).toHaveLength(1);
    expect(updateNoted({ ...noted, previous: null }, versions)).toHaveLength(1);
    expect(updateNoted({ ...noted, since: 9 }, versions)).toHaveLength(1);
    expect(updateNoted(null, versions)).toEqual([expect.stringContaining('do not say')]);
  });
});

describe('the result of a run', () => {
  const CHECKS = [{ id: 'one', what: 'The first' }, { id: 'two', what: 'The second' }, { id: 'three', what: 'The third' }];

  it('is sound when every check passed or was left out for a stated reason', () => {
    const report = createReport(CHECKS);
    report.pass('one', 'seen');
    report.pass('two');
    expect(report.sound()).toBe(false);
    report.skip('three', 'the old version has none');
    expect(report.sound()).toBe(true);
    expect(report.result().checks).toEqual([
      { id: 'one', what: 'The first', status: 'passed', detail: 'seen' },
      { id: 'two', what: 'The second', status: 'passed', detail: '' },
      { id: 'three', what: 'The third', status: 'not run', detail: 'the old version has none' },
    ]);
  });

  it('is not sound after a failure, nor where the run ended before a check', () => {
    const failed = createReport(CHECKS);
    for (const { id } of CHECKS) failed.pass(id);
    failed.fail('two', 'gone');
    expect(failed.sound()).toBe(false);
    // What was seen to fail stays failed.
    failed.pass('two');
    expect(failed.result().checks[1]).toMatchObject({ status: 'failed', detail: 'gone' });

    const ended = createReport(CHECKS);
    ended.pass('one');
    expect(ended.sound()).toBe(false);
    expect(ended.result().checks[2]).toEqual({ id: 'three', what: 'The third', status: 'not run', detail: 'the run ended before this check' });
    expect(ended.result().sound).toBe(false);
  });

  it('knows its checks', () => {
    expect(() => createReport(CHECKS).pass('four')).toThrow(/four/);
  });

  it('runs a check, keeps what it says, and takes what it throws for a failure', async () => {
    const report = createReport(CHECKS);
    expect(await report.check('one', async () => 'fine')).toBe(true);
    expect(await report.check('two', async () => { throw new Error('broken'); })).toBe(false);
    await expect(report.need('three', async () => { throw new Error('no way on'); })).rejects.toThrow(/no way on/);
    expect(report.result().checks.map(({ status, detail }) => [status, detail])).toEqual([['passed', 'fine'], ['failed', 'broken'], ['failed', 'no way on']]);
  });

  it('is written as a table a person can read', () => {
    const report = createReport(CHECKS);
    report.pass('one', 'a | b\nc');
    report.fail('two', 'broken');
    report.note('Pressed the button twice.');
    Object.assign(report.facts, { from: '2.4.2-beta.9', expect: '2.4.2-beta.10' });
    const text = markdown(report.result());
    expect(text).toContain('2.4.2-beta.9 to 2.4.2-beta.10: FAILED');
    expect(text).toContain('| The first | passed | a \\| b c |');
    expect(text).toContain('| The second | **failed** | broken |');
    expect(text).toContain('| The third | not run | the run ended before this check |');
    expect(text).toContain('- Pressed the button twice.');
    expect(text).toMatch(/licence/);
  });

  it('tells the states of the updater in one line', () => {
    expect(trail([
      { state: 'checking' }, { state: 'checking' }, { state: 'update-available', version: '2.4.2' }, { state: 'downloading', percent: 3 }, { state: 'downloading', percent: 60 },
      { state: 'downloaded', version: '2.4.2' },
    ])).toBe('checking, update-available 2.4.2, downloading 3% to 60%, downloaded 2.4.2');
    expect(trail([{ state: 'downloading', percent: 5 }, { state: 'error' }, { state: 'checking' }])).toBe('downloading 5%, error, checking');
    expect(trail([])).toBe('none');
  });

  it('names the steps of the check in the order they are taken, each once', () => {
    const source = readFileSync(new URL('../../scripts/update-check.mjs', import.meta.url), 'utf8');
    const ids = [...source.matchAll(/\{ id: '([a-z-]+)', what: /g)].map(([, id]) => id);
    expect(ids.length).toBeGreaterThan(15);
    expect(new Set(ids).size).toBe(ids.length);
    // Each is come to, by its name.
    const steps = source.slice(source.indexOf('async function steps('));
    for (const { id } of ALL_CHECKS) expect(steps, id).toMatch(new RegExp(`(?:check|need|kept)\\('${id}'`));
  });
});
