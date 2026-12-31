// The parts of the update check (scripts/update-check.mjs) that decide something: where it may run,
// which two versions it takes, what counts as the user's data having survived, and what the result
// says. The check itself installs GearScape and drives it, which no test may do on the computer of
// a developer; it runs in the workflow update-check.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECKS as ALL_CHECKS, hasEnded, main } from '../../scripts/update-check.mjs';
import { readAsarFile, versionInAsar } from '../../scripts/update-check/asar.mjs';
import { KEPT, builtHere, checksOfBuild, commitOfBuild, downloadByBlockMap, handOver, keepBlockMap, leftOut } from '../../scripts/update-check/built.mjs';
import { changedFiles, gearFiles, keepsMarket, keepsNotes, lastNoted, marketNoted, plantGear, playedOn } from '../../scripts/update-check/gear.mjs';
import { appEnv, leftovers, notThrowaway } from '../../scripts/update-check/guard.mjs';
import { main as giveNumber, numbered } from '../../scripts/update-check/old-version.mjs';
import { CHANGES, changesFor, compareProfiles, differences, readProfile, seedProfile, updateNoted } from '../../scripts/update-check/profile.mjs';
import { createReport, markdown, trail } from '../../scripts/update-check/report.mjs';
import { INSTALLER, channelFileOf, checkInstaller, chooseVersions, compareVersions, feedVersions, installerIn, isOffered, productOf, readChannelFile, updateChannelFor } from '../../scripts/update-check/versions.mjs';
import { mainProcesses, smokeVerdict } from '../../scripts/update-check/windows.mjs';
import { createExchangeNotes } from '../../src/main/exchange/notes.js';
import { createPortfolioFiles } from '../../src/main/portfolio/files.js';
import { createGearWatch } from '../../src/main/portfolio/watch.js';
import { createSettings } from '../../src/main/settings.js';
import { smokeReport } from '../../src/main/smoke.js';
import { createAccountStore } from '../../src/main/sync/accountStore.js';
import { readExporterSnapshots } from '../../src/main/sync/exporter.js';
import { createTrades } from '../../src/main/trades.js';
import { addEntry, emptyBook, setMark } from '../../src/shared/portfolio/book.js';
import { dayOf } from '../../src/shared/portfolio/days.js';
import { openApp } from '../main/app.js';

const RUNNER = Object.freeze({ GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted' });
// A commit, and the first of it, by which the texts name it.
const SHA = '0123456789abcdef0123456789abcdef01234567';
const SHORT = '0123456';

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

  // The app was called GearScape up to 2.4.2-beta.17, and its installer with it.
  it('may have an installer of either name, which says what Windows calls the version', () => {
    const renamed = release('2.4.2-beta.11', { assets: ['PvMCore-Setup.exe', 'PvMCore-Setup.exe.blockmap', 'beta.yml'] });
    const chosen = chooseVersions({ releases: [...PUBLIC, renamed] });
    expect([chosen.from, chosen.expect].map(({ version, assets }) => [version, installerIn(assets), productOf(installerIn(assets))])).toEqual([
      ['2.4.2-beta.10', 'GearScape-Setup.exe', 'GearScape'],
      ['2.4.2-beta.11', 'PvMCore-Setup.exe', 'PvMCore'],
    ]);
    expect(readFileSync(new URL('../../electron-builder.yml', import.meta.url), 'utf8')).toContain(`artifactName: ${INSTALLER.replace('.exe', '.${ext}')}\n`);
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

  it('are the versions in it, in its own order', () => {
    expect(feedVersions(feed('v2.4.2-beta.12', 'website', 'v2.4.2-beta.11'))).toEqual(['2.4.2-beta.12', '2.4.2-beta.11']);
    expect(feedVersions(feed())).toEqual([]);
    expect(feedVersions('')).toEqual([]);
  });

  it('is the first of them to a public version, and any of them to the build of a commit', () => {
    const listed = ['2.4.2-beta.12', '2.4.2-beta.11'];
    expect(isOffered(listed, '2.4.2-beta.12', { anywhere: false })).toBe(true);
    expect(isOffered(listed, '2.4.2-beta.11', { anywhere: false })).toBe(false);
    expect(isOffered(listed, '2.4.2-beta.11', { anywhere: true })).toBe(true);
    for (const anywhere of [false, true]) {
      expect(isOffered(listed, '2.4.2-beta.1', { anywhere })).toBe(false);
      expect(isOffered([], '2.4.2-beta.12', { anywhere })).toBe(false);
    }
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
    const tree = { files: {} };
    for (const [name, text] of Object.entries(files)) {
      const folders = name.split('/');
      const last = folders.pop();
      const at = folders.reduce((folder, part) => (folder.files[part] ??= { files: {} }), tree);
      at.files[last] = { size: Buffer.byteLength(text), offset: String(offset) };
      offset += at.files[last].size;
    }
    const header = JSON.stringify(tree);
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

  it('stands beside the files in its folders', () => {
    const file = path.join(dir, 'app.asar');
    writeFileSync(file, asar({ 'package.json': '{"version":"2.4.2"}', 'dist/main/index.js': 'the main process', 'dist/preload/index.js': 'the bridge' }));
    expect(readAsarFile(file, 'dist/main/index.js').toString()).toBe('the main process');
    expect(readAsarFile(file, 'dist/preload/index.js').toString()).toBe('the bridge');
    expect(() => readAsarFile(file, 'dist/renderer/index.html')).toThrow();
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
    expect(readdirSync(path.join(dir, 'smoke')).sort()).toEqual(['.runelite', 'accounts', 'answers', 'gear-use', 'market', 'portfolio', 'settings.json', 'trades', 'wiki-cache']);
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
    const plant = (options) => plantGear(profile, { account: readProfile(profile)['accounts/rsn_test_alt__fixture_.json'], smokeProfile: path.join(dir, 'smoke'), ...options });

    it('are put there for the account that is not shown, as the app writes them', async () => {
      const planted = await plant();
      expect(Object.keys(planted).filter((name) => name.endsWith('.json')).sort()).toEqual(['gear-use/rsn_test_alt__fixture_.json', 'portfolio/rsn_test_alt__fixture_.json']);
      const files = createPortfolioFiles({ dir: profile });
      const account = { id: seeded.accountIds[1], rsn: 'x' };
      expect((await files.book.get(account)).entries.length).toBeGreaterThan(1);
      expect((await files.use.get(account)).days.length).toBeGreaterThan(30);
      expect(gearFiles(profile)).toEqual(planted);
      // The notes of the Grand Exchange offers beside them: an offer that was seen to fill.
      const notes = Object.keys(planted).filter((name) => name.startsWith('ge-notes/'));
      expect(notes.length).toBeGreaterThan(0);
      for (const name of notes) expect(name).toMatch(/^ge-notes\/rsn_test_alt__fixture_\.\d{4}-\d{2}\.jsonl$/);
      expect(lastNoted(profile, account.id)).toEqual({ world: 302, broken: 0, offers: [{ slot: 0, side: 'buy', itemId: 385, listed: 700, total: 100, done: 100, spent: 69_000, state: 'finished' }] });
      expect(lastNoted(profile, seeded.accountIds[0])).toBeNull();
    });

    // Without them the check would find that nothing of them had changed.
    it('are not put there in silence without the notes of the offers', async () => {
      const said = vi.spyOn(console, 'error').mockImplementation(() => {});
      writeFileSync(path.join(profile, 'ge-notes'), 'no folder');
      await expect(plant()).rejects.toThrow('The notes of the Grand Exchange offers could not be put into the profile');
      said.mockRestore();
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
      const notes = Object.keys(planted).filter((name) => name.startsWith('ge-notes/'));
      rmSync(path.join(profile, 'ge-notes'), { recursive: true });
      expect(changedFiles(planted, gearFiles(profile))).toEqual(['gear-use/rsn_test_alt__fixture_.json is gone', ...notes.map((name) => `${name} is gone`)]);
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

      // A day of use is noted by it, once the judge took it for the account's own.
      const files = createPortfolioFiles({ dir: profile });
      const watch = createGearWatch({ files, isGear: async () => (itemId) => worn.includes(itemId), isOn: () => true, isKnown: () => true });
      await watch.seen(store.get(id), snapshot, { use: 'take', partial: snapshot.partial, period: null, strangeAt: 0 });
      const use = readProfile(profile)['gear-use/rsn_test_main__fixture_.json'];
      expect(use.days).toEqual([dayOf(snapshot.timestamp)]);
      expect(use.items[worn[0]].worn).toEqual(use.days);

      // And the offer it shows, which is of no gear.
      const notes = createExchangeNotes({ dir: profile, app: '1', isKnown: () => true });
      await notes.seen(store.get(id), snapshot);
      notes.close();
      expect(lastNoted(profile, id)).toEqual({ world: 302, broken: 0, offers: [game.offer] });
      expect(game.offer).toMatchObject({ itemId: 385, total: 100, done: 40, spent: 27_600, state: 'running' });
      // It is written down among the purchases all the same.
      expect(readProfile(profile)['portfolio/rsn_test_main__fixture_.json'].offers).toMatchObject([{ itemId: 385, done: 40, spent: 27_600, inSlot: true }]);
    });

    // Such a version leaves the file of an account nobody plays alone, as it does the others.
    it('hold where the account plays too, where the old version keeps that', async () => {
      const planted = await plant({ hasMarket: true });
      expect(Object.keys(planted)).toContain('market/rsn_test_alt__fixture_.json');
      expect(marketNoted(profile, seeded.accountIds[1])).toEqual({ market: 'main', basis: 'player', periods: 1 });
      expect(readProfile(profile)).toHaveProperty(['market/rsn_test_alt__fixture_.json']);
      rmSync(path.join(profile, 'market'), { recursive: true });
      expect(changedFiles(planted, gearFiles(profile))).toEqual(['market/rsn_test_alt__fixture_.json is gone']);
      expect(marketNoted(profile, seeded.accountIds[1])).toBeNull();
    });

    // The app of this version over the profile an older one left, as the check has it: one account is played, the other is not.
    describe('in the hands of this version', () => {
      const [PLAYED, OTHER] = ['rsn_test_main__fixture_.json', 'rsn_test_alt__fixture_.json'];
      const FURY = 6585;
      let app;
      const start = async () => { app = await openApp({ dir: profile, now: Date.now }); };
      afterEach(() => app?.quit());

      it('get where the played account plays from the game, and nothing for the one that is not played', async () => {
        const planted = await plant();
        const home = path.join(profile, 'home');
        mkdirSync(home);
        const game = playedOn(home, readProfile(profile)[`accounts/${PLAYED}`]);
        game.write();
        await start();
        expect(marketNoted(profile, seeded.accountIds[0])).toBeNull();
        for (let look = 0; look < 3; look += 1) {
          game.write();
          await app.look();
        }
        expect(marketNoted(profile, seeded.accountIds[0])).toEqual({ market: 'main', basis: 'seen', periods: 1 });
        expect(readdirSync(path.join(profile, 'market')).filter((name) => name.endsWith('.json'))).toEqual([PLAYED]);
        expect(changedFiles(planted, gearFiles(profile))).toEqual([]);
      });

      // The old version had made its file of purchases. While it is played, the new one adds every offer it sees to it.
      it('add the offers of the played account to its purchases, and lose nothing that was there', async () => {
        const name = `portfolio/${PLAYED}`;
        const account = { id: seeded.accountIds[0], rsn: 'x' };
        const files = createPortfolioFiles({ dir: profile });
        const old = { id: 'old', slot: 1, side: 'buy', itemId: FURY, listed: 5, total: 1, done: 1, spent: 5, tax: 0, state: 'finished', at: 5, lastAt: 5, begun: true, inSlot: false, closedAt: 6, counted: 'auto' };
        await files.book.change(account, (book) => ({ book: { ...book, offers: [old] } }));
        const before = readProfile(profile);
        expect(before[name].offers).toHaveLength(1);
        const home = path.join(profile, 'home');
        mkdirSync(home);
        const game = playedOn(home, before[`accounts/${PLAYED}`]);
        await start();
        for (let look = 0; look < 3; look += 1) {
          game.write();
          await app.look();
        }
        const after = readProfile(profile);
        const [, added] = after[name].offers;
        expect(added).toMatchObject({ itemId: 385, done: 40 });
        const ofBook = ({ lost, added: more }) => [lost, more].map((list) => list.filter((text) => text.startsWith(name)));
        expect(ofBook(compareProfiles(before, after))).toEqual([[], [`${name}: offers.${added.id}`]]);
        // One that is gone, or says something else, is no addition.
        const having = (offers) => ({ ...after, [name]: { ...after[name], offers } });
        expect(ofBook(compareProfiles(before, having([added])))[0]).toEqual([expect.stringMatching(/offers\.old was .* and is not there$/)]);
        expect(ofBook(compareProfiles(before, having([{ ...old, spent: 6 }, added])))[0]).toEqual([`${name}: offers.old.spent was 5 and is 6`]);
      });

      // Somebody who updates and has RuneLite closed: there are no prices yet, and what they paid is all there.
      it('show what was paid before anybody has settled where the account plays', async () => {
        await plant();
        const book = readProfile(profile)[`portfolio/${OTHER}`];
        await start();
        await app.look();
        await app.ask('accountsSelect', seeded.accountIds[1]);
        const [view, item] = [await app.ask('portfolioGet'), await app.ask('portfolioItem', { accountId: seeded.accountIds[1], key: 'amulet of fury' })];
        expect(view.noPrices).toMatchObject({ market: 'unknown' });
        const paid = book.entries.filter(({ itemId }) => itemId === FURY).map(({ price }) => price);
        expect(paid.length).toBeGreaterThan(0);
        expect(item.history.map(({ price }) => price)).toEqual(paid);
        expect(view.watch.days).toBe(readProfile(profile)[`gear-use/${OTHER}`].days.length);
      });
    });

    it('are asked where an account plays only of a version that keeps it', () => {
      for (const version of ['2.4.2-beta.16', '2.4.2-beta.17', '2.4.2', '2.5.0-beta.1']) expect(keepsMarket(version), version).toBe(true);
      for (const version of ['2.4.1', '2.4.2-beta.9', '2.4.2-beta.15']) expect(keepsMarket(version), version).toBe(false);
    });

    it('are asked for only of a version that keeps notes of the offers', () => {
      for (const version of ['2.4.2-beta.15', '2.4.2-beta.16', '2.4.2', '2.5.0-beta.1']) expect(keepsNotes(version), version).toBe(true);
      for (const version of ['2.4.1', '2.4.2-beta.9', '2.4.2-beta.14']) expect(keepsNotes(version), version).toBe(false);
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

  it('tells which version is being published and what an error was of', () => {
    expect(trail([
      { state: 'checking' }, { state: 'preparing', version: '2.4.2-beta.14' }, { state: 'preparing', version: '2.4.2-beta.14' }, { state: 'preparing', version: '2.4.2-beta.15' },
      { state: 'error', reason: 'check', url: 'https://example.test' }, { state: 'error', reason: 'check', url: 'https://example.test' }, { state: 'error', reason: 'download', url: 'https://example.test' },
    ])).toBe('checking, preparing 2.4.2-beta.14, preparing 2.4.2-beta.15, error (check), error (download)');
    // An app that says its version only the second time says the same twice.
    expect(trail([{ state: 'downloading', percent: 5 }, { state: 'downloading', version: '2.4.2', percent: 9 }])).toBe('downloading 5% to 9%');
  });

  it('knows when a check of the updater has ended', () => {
    const after = (...states) => hasEnded(states.map((state) => ({ state })));
    for (const state of ['error', 'up-to-date', 'preparing']) expect(after('checking', state), state).toBe(true);
    for (const state of ['checking', 'update-available', 'downloading', 'downloaded', 'installing']) expect(after('checking', state), state).toBe(false);
    // One that began again after it has not.
    expect(after('preparing', 'checking')).toBe(false);
    expect(after()).toBe(false);
  });

  it('names the steps of the check in the order they are taken, each once', () => {
    const source = readFileSync(new URL('../../scripts/update-check.mjs', import.meta.url), 'utf8');
    const ids = [...source.matchAll(/\{ id: '([a-z-]+)', what: /g)].map(([, id]) => id);
    expect(ids.length).toBeGreaterThan(15);
    expect(new Set(ids).size).toBe(ids.length);
    // Each is come to, by its name.
    const steps = source.slice(source.indexOf('async function steps('));
    for (const { id } of checksOfBuild(ALL_CHECKS, SHA)) expect(steps, id).toMatch(new RegExp(`(?:check|need|kept)\\('${id}'`));
  });
});

// It is started on a machine where no package is installed.
it('the update check needs nothing but Node', () => {
  const seen = new Set();
  const outside = [];
  const look = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, name] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s(?:[^'"`;()]*?\sfrom\s)?['"]([^'"\n]+)['"]/gm)) {
      if (/^\.\.?\//.test(name) && /\.m?js$/.test(name)) look(path.resolve(path.dirname(file), name));
      else if (!name.startsWith('node:')) outside.push(`${path.basename(file)}: ${name}`);
    }
  };
  look(path.resolve(import.meta.dirname, '../../scripts/update-check.mjs'));
  look(path.resolve(import.meta.dirname, '../../scripts/update-check/old-version.mjs'));
  expect([...seen].map((file) => path.basename(file))).toEqual(expect.arrayContaining(['built.mjs', 'versions.mjs', 'settings.js', 'accountStore.js']));
  expect(outside).toEqual([]);
});

// The other way to run it (UPDATE_BUILT): the old version is no public one, but a build of the pushed commit.
describe('a version that was built here', () => {
  let dir;
  beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'gearscape-built-test-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is there only where its folder is named', () => {
    expect(builtHere({ GITHUB_SHA: SHA })).toBeNull();
    expect(builtHere({ GITHUB_SHA: SHA, UPDATE_BUILT: '' })).toBeNull();
    expect(builtHere({ GITHUB_SHA: SHA, UPDATE_BUILT: 'D:/a/out' })).toEqual({ folder: 'D:/a/out', commit: SHA });
  });

  it('carries the number of the public version before the newest one', () => {
    const pkg = { name: 'gearscape', version: '2.4.2-beta.11', main: 'x' };
    const news = ['2.4.2-beta.11', '2.4.2-beta.10', '2.4.2-beta.9', '2.4.1'].map((version) => ({ version, date: '2026-12-20', changes: [`Of ${version}.`] }));
    const given = numbered({ releases: PUBLIC, pkg, news, today: '2026-12-26' });
    expect(given.pkg).toEqual({ ...pkg, version: '2.4.2-beta.9' });
    expect(given.news).toEqual(news.slice(2));
    expect(given.outputs).toEqual({ version: '2.4.2-beta.9', releaseType: 'prerelease', publishChannel: 'beta' });

    // A number the list does not have gets an entry like the others.
    const without = numbered({ releases: PUBLIC, pkg, news: news.filter(({ version }) => version !== '2.4.2-beta.9'), today: '2026-12-26' });
    expect(without.news.map(({ version }) => version)).toEqual(['2.4.2-beta.9', '2.4.1']);
    expect(without.news[0]).toEqual({ version: '2.4.2-beta.9', date: '2026-12-26', changes: [expect.any(String)] });

    // Where the version before is a stable one, so is the build.
    const stable = numbered({ releases: [...PUBLIC, release('2.4.2'), release('2.4.3')], pkg, news, today: '2026-12-26' });
    expect(stable.outputs).toEqual({ version: '2.4.2', releaseType: 'release', publishChannel: 'latest' });
    expect(() => numbered({ releases: [release('2.4.2')], pkg, news, today: '2026-12-26' })).toThrow(/no public release older/);
  });

  describe('gets its number in the sources', () => {
    const files = () => [path.join(dir, 'package.json'), path.join(dir, 'src', 'shared', 'releases.json')];
    let env;
    beforeEach(() => {
      mkdirSync(path.join(dir, 'src', 'shared'), { recursive: true });
      // The files of the app themselves, whatever version they are of.
      for (const [i, name] of ['package.json', 'src/shared/releases.json'].entries()) writeFileSync(files()[i], readFileSync(new URL(`../../${name}`, import.meta.url)));
      writeFileSync(path.join(dir, 'public.json'), JSON.stringify(PUBLIC));
      env = { ...RUNNER, RELEASES_FILE: path.join(dir, 'public.json'), GITHUB_OUTPUT: path.join(dir, 'output') };
    });

    it('on the machine of GitHub, where both files then say the same', () => {
      const say = vi.fn();
      expect(giveNumber({ env, platform: 'win32', root: dir, say })).toBe(0);
      const [pkg, news] = files().map((file) => JSON.parse(readFileSync(file, 'utf8')));
      expect(pkg).toMatchObject({ name: 'gearscape', version: '2.4.2-beta.9' });
      expect(news[0]).toMatchObject({ version: '2.4.2-beta.9', changes: [expect.any(String)] });
      expect(news.length).toBeGreaterThan(5);
      expect(news.map(({ version }) => version)).toEqual(news.map(({ version }) => version).sort((a, b) => compareVersions(b, a)));
      expect(readFileSync(env.GITHUB_OUTPUT, 'utf8')).toBe('version=2.4.2-beta.9\nreleaseType=prerelease\npublishChannel=beta\n');
      expect(say.mock.calls.flat().join('\n')).toContain('2.4.2-beta.9');
    });

    it('and nowhere else, where the sources are somebody\'s own', () => {
      const before = files().map((file) => readFileSync(file, 'utf8'));
      for (const [other, platform] of [[{ RELEASES_FILE: env.RELEASES_FILE }, 'win32'], [{ ...env, RUNNER_ENVIRONMENT: 'self-hosted' }, 'win32']]) {
        const say = vi.fn();
        expect(giveNumber({ env: other, platform, root: dir, say })).toBe(2);
        expect(say.mock.calls.flat().join('\n')).toMatch(/refuses/);
      }
      expect(files().map((file) => readFileSync(file, 'utf8'))).toEqual(before);
    });
  });

  it('is told by the commit in its main bundle', () => {
    // As webpack leaves the stamp, and as it would without a minimizer.
    expect(commitOfBuild('x=1,g={at:1798293637950,commit:"0123456"},k=2')).toBe('0123456');
    expect(commitOfBuild('const stamp = {"at":1798293637950,"commit":"0123456789"};')).toBe('0123456789');
    expect(commitOfBuild('g={at:1798293637950,commit:null}')).toBeNull();
    expect(commitOfBuild('')).toBeNull();
    // The data of the app names a commit as well, that of its source.
    const data = '{"source":{"commit":"e98399f931c60bfa8e42f924da850f508ec8e00d"}}';
    expect(commitOfBuild(data)).toBeNull();
    expect(commitOfBuild(`${data};g={at:17982936e5,commit:"0123456"}`)).toBe('0123456');
  });

  describe('and the files its updater keeps', () => {
    const require = createRequire(import.meta.url);
    const updater = require.resolve('electron-updater');
    const near = createRequire(updater);
    const source = (name) => readFileSync(path.join(path.dirname(updater), name), 'utf8');

    it('lie where the installer and electron-updater have them', () => {
      const { AppInfo } = require('app-builder-lib/out/appInfo.js');
      const metadata = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
      expect(KEPT.folder).toBe(new AppInfo({ metadata, config: {} }, null).updaterCacheDirName);
      expect(KEPT.installer).toBe(near('builder-util-runtime').CURRENT_APP_INSTALLER_FILE_NAME);
      expect(source('AppUpdater.js')).toContain(`path.join(cacheDir, "${KEPT.blockMap}")`);
    });

    it('are the installer that was built and its block map', () => {
      const built = path.join(dir, 'out');
      const kept = path.join(dir, 'local', KEPT.folder);
      for (const folder of [built, kept]) mkdirSync(folder, { recursive: true });
      const installer = Buffer.from('the installer');
      writeFileSync(path.join(built, 'PvMCore-Setup.exe.blockmap'), 'its block map');
      const keep = () => keepBlockMap({ local: path.join(dir, 'local'), folder: built, installer });
      expect(keep).toThrow(/installer\.exe/);
      writeFileSync(path.join(kept, 'installer.exe'), 'another one');
      expect(keep).toThrow(/not the one/);
      expect(readdirSync(kept)).toEqual(['installer.exe']);
      writeFileSync(path.join(kept, 'installer.exe'), installer);
      keep();
      expect(readFileSync(path.join(kept, 'current.blockmap'), 'utf8')).toBe('its block map');
    });

    // The words are electron-updater's own, so its own code has to say them here.
    it('show in its output whether they were used', async () => {
      const { GenericDifferentialDownloader } = near('./differentialDownloader/GenericDifferentialDownloader.js');
      const [oldFile, newFile] = ['old', 'new'].map((name) => path.join(dir, name));
      const bytes = Buffer.alloc(4096, 7);
      writeFileSync(oldFile, bytes);
      const lines = [];
      const say = (text) => lines.push(text);
      const map = { version: '2', files: [{ name: 'file', offset: 0, sizes: [bytes.length], checksums: ['a'] }] };
      const info = { size: bytes.length, sha512: createHash('sha512').update(bytes).digest('base64') };
      const options = { oldFile, newFile, newUrl: new URL('https://example.test/GearScape-Setup.exe'), requestHeaders: {}, isUseMultipleRangeRequest: false, logger: { info: say, warn: say, error: say } };
      // Every block is in the old file, so nothing is asked of a server.
      await new GenericDifferentialDownloader(info, null, options).download(map, map);
      expect(readFileSync(newFile).equals(bytes)).toBe(true);
      expect(downloadByBlockMap(lines.join('\r\n'))).toBe('Full: 4 KB, To download: 0 KB (0%)');

      const fallback = 'Cannot download differentially, fallback to full download: Error: sha512 checksum mismatch';
      expect(source('AppUpdater.js')).toContain('Cannot download differentially, fallback to full download: ${');
      expect(() => downloadByBlockMap([...lines, fallback, '    at x'].join('\n'))).toThrow(/as a whole.*sha512 checksum mismatch$/);
      expect(() => downloadByBlockMap('Checking for update\nFound version 2.4.2')).toThrow(/does not say/);
      // A block map none of whose blocks fit leads to the whole installer too, and electron-updater does not mind.
      expect(() => downloadByBlockMap('Full: 121,073.98 KB, To download: 121,073.98 KB (100%)')).toThrow(/as a whole/);
      expect(downloadByBlockMap('Full: 121,073.98 KB, To download: 9,000.1 KB (7%)')).toMatch(/\(7%\)$/);
    });
  });

  it('says that its own finder handed the new version over', () => {
    const log = 'Checking for update\r\nUpdate check: 2.4.2-beta.10 is complete and is handed to the updater.\r\nFound version 2.4.2-beta.10\r\n';
    expect(handOver(log, '2.4.2-beta.10')).toBe('Update check: 2.4.2-beta.10 is complete and is handed to the updater.');
    expect(handOver(log, '2.4.2-beta.1')).toBeNull();
    expect(handOver('Found version 2.4.2-beta.10', '2.4.2-beta.10')).toBeNull();
    // A newer tag without its release is passed over, and is no fault.
    expect(handOver(`Update check: 2.4.2-beta.11 is not complete, it has no beta.yml.\n${log}`, '2.4.2-beta.10')).not.toBeNull();
  });

  // The finder takes a version at its second look also where it could not see all of its files. So a first
  // look that failed is a failure here: it may be one that fails for everybody.
  it('is not taken to have found it where a look at GitHub failed before', () => {
    const over = 'Update check: 2.4.2-beta.10 is complete and is handed to the updater.';
    expect(() => handOver(`The update check failed: HttpError: github.com answered HTTP 403\n    at x\n${over}`, '2.4.2-beta.10')).toThrow(/HTTP 403/);
    expect(handOver(`${over}\nThe update check failed: x`, '2.4.2-beta.10')).toBe(over);
  });

  it('says both in the words the check looks for', () => {
    const updater = readFileSync(new URL('../../src/main/updater.js', import.meta.url), 'utf8');
    expect(updater).toContain('`Update check: ${info.version} is complete and is handed to the updater.`');
    expect(updater).toContain("logger.error('The update check failed:', inLog(error))");
  });

  it('may know settings that the public version, which is older code, leaves out', () => {
    expect(leftOut({ theme: 'a', updateInstalling: null }, { theme: 'b', installed: null })).toEqual(['updateInstalling']);
    expect(leftOut({ theme: 'a' }, { theme: 'a' })).toEqual([]);
    // A file that cannot be read has left nothing out: that is a loss, and the comparison tells it.
    expect(leftOut({ theme: 'a' }, null)).toEqual([]);
  });

  describe('is never called a public one', () => {
    const checks = checksOfBuild(ALL_CHECKS, SHA);

    it('in the names of the checks, which are those of a public one and three more', () => {
      const ids = checks.map(({ id }) => id);
      expect(ids.filter((id) => !ALL_CHECKS.some((check) => check.id === id))).toEqual(['commit', 'handed', 'block-map']);
      expect(ids.filter((id) => ALL_CHECKS.some((check) => check.id === id))).toEqual(ALL_CHECKS.map(({ id }) => id));
      expect(new Set(ids).size).toBe(ids.length);
      const before = (first, second) => expect(ids.indexOf(first), `${first} before ${second}`).toBeLessThan(ids.indexOf(second));
      before('install', 'commit');
      before('commit', 'old-version');
      before('found', 'handed');
      before('downloaded', 'block-map');
      before('block-map', 'clicked');

      for (const { id, what } of checks) {
        expect(what, id).not.toMatch(/old version|both versions|its release/i);
        // Whatever is said of the version that is updated names the commit.
        if (['versions', 'installer', 'install', 'commit', 'old-version', 'old-writes', 'handed'].includes(id)) expect(what, id).toContain(SHORT);
      }
      expect(checks.find(({ id }) => id === 'versions').what).toMatch(/only carries an old number/);
    });

    it('in the summary, which says what it is', () => {
      const text = markdown({ sound: true, facts: { from: '2.4.2-beta.9', expect: '2.4.2-beta.10', commit: SHA }, notes: [], checks: [] });
      expect(text.split('\n')[0]).toBe(`## Update check of the build of ${SHORT}, numbered 2.4.2-beta.9, to 2.4.2-beta.10: passed`);
      expect(text).toContain(`was built from the commit ${SHA} and only carries the number 2.4.2-beta.9`);
    });

    it('while the summary of a public one says nothing of a build', () => {
      const facts = { from: '2.4.2-beta.9', expect: '2.4.2-beta.10' };
      const text = markdown({ sound: true, facts, notes: [], checks: ALL_CHECKS.map(({ what }) => ({ what, status: 'passed', detail: '' })) });
      expect(text.split('\n').slice(0, 3)).toEqual(['## Update check 2.4.2-beta.9 to 2.4.2-beta.10: passed', '', '| Check | Result | What was seen |']);
      expect(text).not.toMatch(/built from|build of|commit/);
    });
  });
});
