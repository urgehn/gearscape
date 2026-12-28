import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, createSettings, defaultChannelForVersion, isLocalAbsolutePath } from '../../src/main/settings.js';

// The folders in these tests are Windows paths. Whether a path is the full path of a local
// folder depends on the system, so the stores that are given one are told which system it is.
const WINDOWS = { platform: 'win32' };
const POSIX = { platform: 'linux' };

const DEFAULTS = {
  runeliteDir: null,
  selectedAccountId: null,
  defaultAccountId: null,
  lastActiveAccountId: null,
  assumePotions: true,
  setupMode: 'bank',
  slayerAutoOpen: true,
  bossSort: 'name',
  favoriteBosses: [],
  theme: 'default',
  completionSound: true,
  liveGear: true,
  hiddenAccountIds: [],
  hiddenAccountNames: {},
  wildernessKept: 3,
  wildernessLimit: 25000,
  wildernessRiskOff: [],
  installed: null,
  newsSeen: null,
  unlock: null,
  ownerUnlock: false,
  updateChannel: 'beta',
  updateInstalling: null,
  tradingPrefs: {
    budget: 10000000,
    minProfit: 0,
    minTradeProfit: 1000000,
    minRoi: 0,
    minVolume: 0,
    maxPerItem: 0,
    style: 'balanced',
    riskTolerance: 'medium',
  },
  tradingAlerts: { enabled: true, drops: true, minutes: 15, minProfit: 0, minRoi: 0, minConfidence: 'medium', minVolume: 0 },
  tradingIntroSeen: false,
  portfolio: {
    watch: true, minValue: 1000000, idleDays: 30, moveShare: 0.15, moveGp: 1000000,
    alerts: false, alertRise: true, alertDrop: true, alertUnused: true,
  },
};

let dir;
let file;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-settings-'));
  file = path.join(dir, 'settings.json');
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

async function readFromDisk() {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

describe('DEFAULT_SETTINGS', () => {
  it('holds the documented defaults and cannot be changed', () => {
    expect(DEFAULT_SETTINGS).toEqual(DEFAULTS);
    expect(Object.isFrozen(DEFAULT_SETTINGS)).toBe(true);
  });

  it('defaults hold setupMode \'bank\' and slayerAutoOpen true', () => {
    expect(DEFAULT_SETTINGS.setupMode).toBe('bank');
    expect(DEFAULT_SETTINGS.slayerAutoOpen).toBe(true);
    expect(createSettings(file).get()).toMatchObject({ setupMode: 'bank', slayerAutoOpen: true });
  });
});

describe('defaultChannelForVersion', () => {
  it('a SemVer prerelease version is a beta build', () => {
    expect(defaultChannelForVersion('2.4.2-beta.1')).toBe('beta');
    expect(defaultChannelForVersion('2.4.2-rc.3')).toBe('beta');
    expect(defaultChannelForVersion('10.0.0-alpha')).toBe('beta');
  });

  it('a plain X.Y.Z is a stable build', () => {
    expect(defaultChannelForVersion('2.4.2')).toBe('stable');
    expect(defaultChannelForVersion('10.0.0')).toBe('stable');
  });

  it('a missing or non-string version is treated as stable', () => {
    expect(defaultChannelForVersion(undefined)).toBe('stable');
    expect(defaultChannelForVersion(null)).toBe('stable');
    expect(defaultChannelForVersion(123)).toBe('stable');
  });
});

describe('createSettings update-channel default', () => {
  it("a beta build defaults a fresh install to 'beta'", async () => {
    const settings = createSettings(file, { defaultUpdateChannel: 'beta' });
    expect(settings.get().updateChannel).toBe('beta');
    await expect(settings.load()).resolves.toMatchObject({ updateChannel: 'beta' }); // no file on disk
  });

  it("a stable build defaults a fresh install to 'stable', not beta", async () => {
    const settings = createSettings(file, { defaultUpdateChannel: 'stable' });
    expect(settings.get().updateChannel).toBe('stable');
    await expect(settings.load()).resolves.toMatchObject({ updateChannel: 'stable' });
  });

  it("defaults to 'beta' when no build channel is given (existing callers unchanged)", () => {
    expect(createSettings(file).get().updateChannel).toBe('beta');
    expect(createSettings(file, { platform: 'win32' }).get().updateChannel).toBe('beta');
  });

  it('a stored channel always wins over the build default', async () => {
    await createSettings(file, { defaultUpdateChannel: 'stable' }).set({ updateChannel: 'beta' });
    await expect(createSettings(file, { defaultUpdateChannel: 'stable' }).load()).resolves.toMatchObject({ updateChannel: 'beta' });
  });
});

describe('createSettings().get', () => {
  it('returns the defaults before load() and does not read the file', async () => {
    await fs.writeFile(file, JSON.stringify({ assumePotions: false }));
    expect(createSettings(file).get()).toEqual(DEFAULTS);
  });

  it('returns a copy, so changing it does not change the settings', () => {
    const settings = createSettings(file);
    const copy = settings.get();
    copy.assumePotions = false;
    copy.runeliteDir = 'D:\\elsewhere';
    expect(settings.get()).toEqual(DEFAULTS);
    expect(DEFAULT_SETTINGS).toEqual(DEFAULTS);
  });
});

describe('createSettings().load', () => {
  it('yields the defaults when the file does not exist', async () => {
    const settings = createSettings(file);
    await expect(settings.load()).resolves.toEqual(DEFAULTS);
    expect(settings.get()).toEqual(DEFAULTS);
  });

  it('merges the file over the defaults', async () => {
    await fs.writeFile(file, JSON.stringify({ runeliteDir: 'D:\\Games\\runelite', assumePotions: false }));
    const settings = createSettings(file, WINDOWS);
    const expected = { ...DEFAULTS, runeliteDir: 'D:\\Games\\runelite', assumePotions: false };
    await expect(settings.load()).resolves.toEqual(expected);
    expect(settings.get()).toEqual(expected);
  });

  it('drops unknown keys and values of the wrong type', async () => {
    await fs.writeFile(
      file,
      JSON.stringify({
        runeliteDir: 42,
        selectedAccountId: ['1122334455667788'],
        defaultAccountId: 'rsn:test main',
        lastActiveAccountId: { id: '1122334455667788' },
        assumePotions: 'yes',
        theme: 'dark',
      }),
    );
    const settings = createSettings(file);
    await expect(settings.load()).resolves.toEqual({ ...DEFAULTS, defaultAccountId: 'rsn:test main' });
  });

  it('yields the defaults for a truncated file', async () => {
    const whole = JSON.stringify({ ...DEFAULTS, defaultAccountId: '1122334455667788', assumePotions: false });
    await fs.writeFile(file, whole.slice(0, Math.floor(whole.length / 2)));
    const settings = createSettings(file);
    await expect(settings.load()).resolves.toEqual(DEFAULTS);
    expect(settings.get()).toEqual(DEFAULTS);
  });

  it.each([
    ['an array', '["assumePotions", false]'],
    ['a string', '"assumePotions"'],
    ['a number', '7'],
    ['JSON null', 'null'],
  ])('yields the defaults when the file holds %s', async (_label, content) => {
    await fs.writeFile(file, content);
    await expect(createSettings(file).load()).resolves.toEqual(DEFAULTS);
  });

  // The file can be edited by hand, and a version before this rule may have stored anything.
  it('drops a stored RuneLite folder that is not the full path of a local folder, and keeps the rest', async () => {
    await fs.writeFile(file, JSON.stringify({ runeliteDir: '\\\\fileserver\\share\\runelite', assumePotions: false }));
    await expect(createSettings(file, WINDOWS).load()).resolves.toEqual({ ...DEFAULTS, assumePotions: false });
  });
});

describe('createSettings().set', () => {
  it('returns the new settings and makes them visible through get()', async () => {
    const settings = createSettings(file);
    await settings.load();
    const patch = { selectedAccountId: '1122334455667788', assumePotions: false };
    const expected = { ...DEFAULTS, ...patch };
    await expect(settings.set(patch)).resolves.toEqual(expected);
    expect(settings.get()).toEqual(expected);
  });

  it('persists every setting, so the next start loads the same values', async () => {
    const first = createSettings(file, WINDOWS);
    await first.load();
    const patch = { runeliteDir: 'D:\\Games\\runelite', lastActiveAccountId: 'rsn:iron tester' };
    await first.set(patch);

    const expected = { ...DEFAULTS, ...patch };
    expect(await readFromDisk()).toEqual(expected);
    await expect(createSettings(file, WINDOWS).load()).resolves.toEqual(expected);
  });

  it('writes atomically: only the settings file remains', async () => {
    const settings = createSettings(file);
    await settings.load();
    await settings.set({ assumePotions: false });
    expect(await fs.readdir(dir)).toEqual(['settings.json']);
  });

  it('accepts null to clear a value', async () => {
    const settings = createSettings(file);
    await settings.load();
    await settings.set({ selectedAccountId: '1122334455667788' });
    await expect(settings.set({ selectedAccountId: null })).resolves.toEqual(DEFAULTS);
    expect(await readFromDisk()).toEqual(DEFAULTS);
  });

  it('ignores unknown keys and wrong types but applies the valid part of a patch', async () => {
    const settings = createSettings(file);
    await settings.load();
    const result = await settings.set({
      runeliteDir: 42,
      selectedAccountId: 1122334455667788,
      defaultAccountId: undefined,
      lastActiveAccountId: 'rsn:test main',
      assumePotions: 0,
      theme: 'dark',
    });
    const expected = { ...DEFAULTS, lastActiveAccountId: 'rsn:test main' };
    expect(result).toEqual(expected);
    expect(await readFromDisk()).toEqual(expected);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'assumePotions'],
    ['a number', 7],
    ['an array', [['assumePotions', false]]],
  ])('ignores a patch that is %s', async (_label, patch) => {
    const settings = createSettings(file);
    await settings.load();
    await expect(settings.set(patch)).resolves.toEqual(DEFAULTS);
  });

  it('cannot be used to reach the object prototype', async () => {
    const settings = createSettings(file);
    await settings.load();
    // JSON.parse, unlike an object literal, creates "__proto__" as an ordinary own key.
    const patch = JSON.parse(
      '{ "__proto__": { "polluted": true }, "constructor": "x", "assumePotions": false }',
    );
    const result = await settings.set(patch);
    expect(result).toEqual({ ...DEFAULTS, assumePotions: false });
    expect(Object.keys(result).sort()).toEqual(Object.keys(DEFAULTS).sort());
    expect({}.polluted).toBeUndefined();
  });

  it('never mutates an object returned by an earlier get() or set()', async () => {
    const settings = createSettings(file, WINDOWS);
    await settings.load();
    const before = settings.get();
    const afterFirst = await settings.set({ assumePotions: false });
    await settings.set({ runeliteDir: 'D:\\Games\\runelite' });

    expect(before).toEqual(DEFAULTS);
    expect(afterFirst).toEqual({ ...DEFAULTS, assumePotions: false });
    expect(DEFAULT_SETTINGS).toEqual(DEFAULTS);
  });

  it('does not write when the patch changes nothing', async () => {
    const settings = createSettings(file);
    await settings.load();
    await settings.set({ assumePotions: true });
    await settings.set({ theme: 'dark' });
    await settings.set({});
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('merges calls made without waiting for each other', async () => {
    const settings = createSettings(file, WINDOWS);
    await settings.load();
    await Promise.all([
      settings.set({ runeliteDir: 'D:\\Games\\runelite' }),
      settings.set({ defaultAccountId: '1122334455667788' }),
      settings.set({ assumePotions: false }),
    ]);
    const expected = {
      ...DEFAULTS,
      runeliteDir: 'D:\\Games\\runelite',
      defaultAccountId: '1122334455667788',
      assumePotions: false,
    };
    expect(settings.get()).toEqual(expected);
    expect(await readFromDisk()).toEqual(expected);
  });

  it('rejects when the file cannot be written and keeps the change for this session', async () => {
    // A regular file where the parent directory should be makes every write fail.
    const blocker = path.join(dir, 'not-a-directory');
    await fs.writeFile(blocker, 'x');
    const settings = createSettings(path.join(blocker, 'settings.json'));

    await expect(settings.set({ assumePotions: false })).rejects.toThrow();

    expect(settings.get()).toEqual({ ...DEFAULTS, assumePotions: false });
  });
});

// How a setup is shown ("From my bank" or "Recommended (wiki)") and whether the setup of a new
// Slayer task comes up by itself. Both come from the page and from a file anyone can edit.
describe('the Setup Advisor settings', () => {
  it('set({ setupMode: \'recommended\' }) is stored', async () => {
    const settings = createSettings(file);
    await settings.load();

    await expect(settings.set({ setupMode: 'recommended' })).resolves.toEqual({ ...DEFAULTS, setupMode: 'recommended' });

    expect(settings.get().setupMode).toBe('recommended');
    expect(await readFromDisk()).toEqual({ ...DEFAULTS, setupMode: 'recommended' });
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, setupMode: 'recommended' });
    // And back again.
    expect((await settings.set({ setupMode: 'bank' })).setupMode).toBe('bank');
  });

  it('set({ setupMode: \'wiki\' }) changes nothing', async () => {
    const settings = createSettings(file);
    await settings.load();

    await expect(settings.set({ setupMode: 'wiki' })).resolves.toEqual(DEFAULTS);

    expect(settings.get()).toEqual(DEFAULTS);
    expect(await fs.readdir(dir)).toEqual([]); // nothing changed, so nothing was written
  });

  it.each([[''], ['Bank'], ['RECOMMENDED'], [null], [undefined], [true], [0], [['bank']], [{ mode: 'bank' }]])(
    'leaves the setup mode as it is when set() is given %j',
    async (value) => {
      const settings = createSettings(file);
      await settings.load();
      await settings.set({ setupMode: 'recommended' });

      const answer = await settings.set({ setupMode: value, assumePotions: false });

      // The rest of the patch is applied; the mode is what it was.
      expect(answer).toEqual({ ...DEFAULTS, setupMode: 'recommended', assumePotions: false });
    },
  );

  it('stores slayerAutoOpen as a boolean only', async () => {
    const settings = createSettings(file);
    await settings.load();

    expect((await settings.set({ slayerAutoOpen: false })).slayerAutoOpen).toBe(false);
    expect((await readFromDisk()).slayerAutoOpen).toBe(false);
    for (const value of ['true', 1, 0, null, undefined, 'off']) {
      expect((await settings.set({ slayerAutoOpen: value })).slayerAutoOpen).toBe(false);
    }
    expect((await settings.set({ slayerAutoOpen: true })).slayerAutoOpen).toBe(true);
  });

  it('stores the order of the boss list: A to Z by default, by ladder tier or by readiness', async () => {
    const settings = createSettings(file);
    await settings.load();
    expect(DEFAULT_SETTINGS.bossSort).toBe('name');

    for (const sort of ['tier', 'state', 'name']) {
      expect((await settings.set({ bossSort: sort })).bossSort).toBe(sort);
      expect((await readFromDisk()).bossSort).toBe(sort);
    }
    // The choice is read again by the next start of the app.
    await settings.set({ bossSort: 'state' });
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, bossSort: 'state' });
  });

  it.each([[''], ['Name'], ['difficulty'], ['readiness'], [null], [undefined], [true], [0], [['name']], [{ sort: 'name' }]])(
    'leaves the order of the boss list as it is when set() is given %j',
    async (value) => {
      const settings = createSettings(file);
      await settings.load();
      await settings.set({ bossSort: 'tier' });

      const answer = await settings.set({ bossSort: value, assumePotions: false });

      expect(answer).toEqual({ ...DEFAULTS, bossSort: 'tier', assumePotions: false });
    },
  );

  it('drops a stored boss list order the app does not have', async () => {
    await fs.writeFile(file, JSON.stringify({ bossSort: 'kills', assumePotions: false }));

    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, assumePotions: false });
  });

  it('stores the theme of the app: the default, or a premium one', async () => {
    const settings = createSettings(file);
    await settings.load();
    expect(DEFAULT_SETTINGS.theme).toBe('default');

    for (const theme of ['ember', 'frost', 'default']) {
      expect((await settings.set({ theme })).theme).toBe(theme);
      expect((await readFromDisk()).theme).toBe(theme);
    }
    // The choice is read again by the next start of the app.
    await settings.set({ theme: 'ember' });
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, theme: 'ember' });
  });

  it.each([[''], ['Ember'], ['sunrise'], [null], [undefined], [true], [0], [['ember']], [{ theme: 'ember' }]])(
    'leaves the theme as it is when set() is given %j',
    async (value) => {
      const settings = createSettings(file);
      await settings.load();
      await settings.set({ theme: 'ember' });

      const answer = await settings.set({ theme: value, assumePotions: false });

      expect(answer).toEqual({ ...DEFAULTS, theme: 'ember', assumePotions: false });
    },
  );

  it('drops a stored theme the app does not have', async () => {
    await fs.writeFile(file, JSON.stringify({ theme: 'sunrise', assumePotions: false }));

    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, assumePotions: false });
  });

  it('stores whether the completion sound plays, on by default', async () => {
    const settings = createSettings(file);
    await settings.load();
    expect(DEFAULT_SETTINGS.completionSound).toBe(true);

    expect((await settings.set({ completionSound: false })).completionSound).toBe(false);
    expect((await readFromDisk()).completionSound).toBe(false);
    expect((await settings.set({ completionSound: true })).completionSound).toBe(true);
    // A value that is not a boolean is left as it is.
    await settings.set({ completionSound: false });
    expect((await settings.set({ completionSound: 'yes', assumePotions: false })).completionSound).toBe(false);
  });

  it('stores whether the live-gear glow is on, on by default', async () => {
    const settings = createSettings(file);
    await settings.load();
    expect(DEFAULT_SETTINGS.liveGear).toBe(true);

    expect((await settings.set({ liveGear: false })).liveGear).toBe(false);
    expect((await readFromDisk()).liveGear).toBe(false);
    expect((await settings.set({ liveGear: true })).liveGear).toBe(true);
    // A value that is not a boolean is left as it is.
    await settings.set({ liveGear: false });
    expect((await settings.set({ liveGear: 'yes', assumePotions: false })).liveGear).toBe(false);
  });

  it('drops a stored value that is not valid and keeps the rest of the file', async () => {
    await fs.writeFile(file, JSON.stringify({ setupMode: 'wiki', slayerAutoOpen: 'yes', assumePotions: false }));
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, assumePotions: false });

    await fs.writeFile(file, JSON.stringify({ setupMode: 'recommended', slayerAutoOpen: false }));
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, setupMode: 'recommended', slayerAutoOpen: false });
  });

  // A settings file written by stage 1 has neither key.
  it('gives a stage 1 settings file the defaults for both', async () => {
    await fs.writeFile(
      file,
      JSON.stringify({ runeliteDir: null, selectedAccountId: null, defaultAccountId: 'rsn:test main', lastActiveAccountId: null, assumePotions: false }),
    );

    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, defaultAccountId: 'rsn:test main', assumePotions: false });
  });
});

// The sync cycle opens files under runeliteDir every 20 seconds. The value comes from the page
// and from a file anyone can edit, so only the full path of a folder on a local drive is taken:
// a relative path would be read against wherever the app was started, and a UNC or device path
// would make the main process open a network share.
describe('the RuneLite folder', () => {
  const REFUSED_ON_WINDOWS = [
    ['a relative path', 'runelite'],
    ['a path relative to the current folder', '.\\runelite'],
    ['a path that climbs out of the current folder', '..\\..\\runelite'],
    ['a path on the current drive without its letter', '\\Users\\tester\\.runelite'],
    ['a drive letter without a folder', 'D:'],
    ['a path relative to the current folder of a drive', 'D:runelite'],
    ['a UNC path', '\\\\fileserver\\share\\runelite'],
    ['a UNC path written with slashes', '//fileserver/share/runelite'],
    ['a UNC path with mixed separators', '\\/fileserver/share'],
    ['a UNC path by address', '\\\\192.0.2.7\\c$\\runelite'],
    ['a long-path prefix', '\\\\?\\D:\\Games\\runelite'],
    ['a long-path prefix for a share', '\\\\?\\UNC\\fileserver\\share'],
    ['a device path', '\\\\.\\pipe\\runelite'],
    ['a file URL', 'file:///D:/Games/runelite'],
    ['a POSIX path', '/home/tester/.runelite'],
    ['an empty string', ''],
    ['a path with a NUL character', 'D:\\Games\\rune\0lite'],
  ];
  const REFUSED_ON_POSIX = [
    ['a relative path', 'runelite'],
    ['a path relative to the current folder', './runelite'],
    ['a path relative to the home folder', '~/.runelite'],
    ['a path that starts with two slashes', '//fileserver/share/runelite'],
    ['a path that starts with two backslashes', '\\\\fileserver\\share'],
    ['a Windows path', 'D:\\Games\\runelite'],
    ['an empty string', ''],
    ['a path with a NUL character', '/home/tester/rune\0lite'],
  ];

  it.each([
    ['a folder on a drive', 'D:\\Games\\runelite'],
    ['the default place', 'C:\\Users\\tester\\.runelite'],
    ['a path written with slashes', 'd:/Games/runelite'],
    ['the top folder of a drive', 'E:\\'],
    ['a path with a space and a doubled separator further in', 'D:\\My Games\\\\runelite'],
  ])('takes %s on Windows', (_label, value) => {
    expect(isLocalAbsolutePath(value, 'win32')).toBe(true);
  });

  it.each(REFUSED_ON_WINDOWS)('refuses %s on Windows', (_label, value) => {
    expect(isLocalAbsolutePath(value, 'win32')).toBe(false);
  });

  it.each([
    ['a folder under the home folder', '/home/tester/.runelite'],
    ['a folder on a Mac', '/Users/tester/.runelite'],
    ['the top folder', '/'],
  ])('takes %s on other systems', (_label, value) => {
    expect(isLocalAbsolutePath(value, 'linux')).toBe(true);
    expect(isLocalAbsolutePath(value, 'darwin')).toBe(true);
  });

  it.each(REFUSED_ON_POSIX)('refuses %s on other systems', (_label, value) => {
    expect(isLocalAbsolutePath(value, 'linux')).toBe(false);
    expect(isLocalAbsolutePath(value, 'darwin')).toBe(false);
  });

  it.each([[null], [undefined], [42], [['D:\\Games']], [{ path: 'D:\\Games' }]])('refuses %j, which is no string', (value) => {
    expect(isLocalAbsolutePath(value, 'win32')).toBe(false);
    expect(isLocalAbsolutePath(value, 'linux')).toBe(false);
  });

  it('goes by the system the app runs on when it is not told one', () => {
    const here = path.resolve(dir);
    expect(isLocalAbsolutePath(here)).toBe(isLocalAbsolutePath(here, process.platform));
    expect(isLocalAbsolutePath(here)).toBe(true); // the temp folder of this machine
    expect(isLocalAbsolutePath('runelite')).toBe(false);
  });

  it('stores the full path of a local folder, and null to go back to the default', async () => {
    const settings = createSettings(file, WINDOWS);
    await settings.load();

    expect((await settings.set({ runeliteDir: 'D:\\Games\\runelite' })).runeliteDir).toBe('D:\\Games\\runelite');
    expect((await readFromDisk()).runeliteDir).toBe('D:\\Games\\runelite');
    expect((await settings.set({ runeliteDir: null })).runeliteDir).toBeNull();
  });

  it.each(REFUSED_ON_WINDOWS)('leaves the folder as it is when set() is given %s on Windows', async (_label, value) => {
    const settings = createSettings(file, WINDOWS);
    await settings.load();
    await settings.set({ runeliteDir: 'D:\\Games\\runelite' });

    const answer = await settings.set({ runeliteDir: value, assumePotions: false });

    // The rest of the patch is applied; the folder is what it was.
    expect(answer).toEqual({ ...DEFAULTS, runeliteDir: 'D:\\Games\\runelite', assumePotions: false });
    expect(await readFromDisk()).toEqual(answer);
  });

  it.each(REFUSED_ON_POSIX)('leaves the folder as it is when set() is given %s on another system', async (_label, value) => {
    const settings = createSettings(file, POSIX);
    await settings.load();
    await settings.set({ runeliteDir: '/home/tester/.runelite' });

    expect((await settings.set({ runeliteDir: value })).runeliteDir).toBe('/home/tester/.runelite');
    expect((await readFromDisk()).runeliteDir).toBe('/home/tester/.runelite');
  });

  it('does not touch the disk for a refused folder alone', async () => {
    const settings = createSettings(file, WINDOWS);
    await settings.load();

    await expect(settings.set({ runeliteDir: '\\\\fileserver\\share\\runelite' })).resolves.toEqual(DEFAULTS);
    expect(await fs.readdir(dir)).toEqual([]);
  });
});

// The accounts the user removed from GearScape (sync/index.js): their ids, and the name each was
// last known by, so Settings can list them to be shown again. Both come from the main process,
// which the page asks through accounts.hide and accounts.show, and from a file anyone can edit.
describe('the hidden accounts', () => {
  const MAIN = '-1234567890123456789';
  const IRON = 'rsn:iron tester';

  it('are none by default, as an empty list and an empty map that cannot be changed', () => {
    expect(DEFAULT_SETTINGS.hiddenAccountIds).toEqual([]);
    expect(DEFAULT_SETTINGS.hiddenAccountNames).toEqual({});
    expect(Object.isFrozen(DEFAULT_SETTINGS.hiddenAccountIds)).toBe(true);
    expect(Object.isFrozen(DEFAULT_SETTINGS.hiddenAccountNames)).toBe(true);
  });

  it('are stored, written to disk and read again by the next start', async () => {
    const settings = createSettings(file);
    await settings.load();
    const patch = { hiddenAccountIds: [MAIN, IRON], hiddenAccountNames: { [MAIN]: 'Test Main', [IRON]: 'Iron Tester' } };

    await expect(settings.set(patch)).resolves.toEqual({ ...DEFAULTS, ...patch });

    expect(await readFromDisk()).toEqual({ ...DEFAULTS, ...patch });
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, ...patch });
    // And back to none.
    await expect(settings.set({ hiddenAccountIds: [], hiddenAccountNames: {} })).resolves.toEqual(DEFAULTS);
  });

  it('keep an id once, however often the list names it', async () => {
    const settings = createSettings(file);
    await settings.load();

    expect((await settings.set({ hiddenAccountIds: [MAIN, IRON, MAIN] })).hiddenAccountIds).toEqual([MAIN, IRON]);
  });

  it('are handed out so that no caller can change them, also through the list it passed in', async () => {
    const settings = createSettings(file);
    await settings.load();
    const ids = [MAIN];
    const names = { [MAIN]: 'Test Main' };
    const answer = await settings.set({ hiddenAccountIds: ids, hiddenAccountNames: names });

    ids.push(IRON);
    names[IRON] = 'Iron Tester';
    expect(() => answer.hiddenAccountIds.push(IRON)).toThrow(TypeError);
    expect(() => {
      settings.get().hiddenAccountNames[IRON] = 'Iron Tester';
    }).toThrow(TypeError);

    expect(settings.get()).toMatchObject({ hiddenAccountIds: [MAIN], hiddenAccountNames: { [MAIN]: 'Test Main' } });
  });

  it('do not write when the list and the map are what they were', async () => {
    const settings = createSettings(file);
    await settings.load();
    await settings.set({ hiddenAccountIds: [], hiddenAccountNames: {} });
    expect(await fs.readdir(dir)).toEqual([]);

    await settings.set({ hiddenAccountIds: [MAIN], hiddenAccountNames: { [MAIN]: 'Test Main' } });
    await fs.rm(file);
    // Copies of what is stored, not the stored objects themselves.
    await settings.set({ hiddenAccountIds: [MAIN], hiddenAccountNames: { [MAIN]: 'Test Main' } });
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it.each([
    ['a string', MAIN],
    ['null', null],
    ['an object', { 0: MAIN }],
    ['a list with a number', [MAIN, 42]],
    ['a list with an empty id', [MAIN, '']],
    ['a list with null', [null]],
    ['a list with an id of 201 characters', ['x'.repeat(201)]],
    ['a list of 501 ids', Array.from({ length: 501 }, (_, i) => String(i))],
  ])('leave the hidden ids as they are when set() is given %s', async (_label, value) => {
    const settings = createSettings(file);
    await settings.load();
    await settings.set({ hiddenAccountIds: [IRON] });

    const answer = await settings.set({ hiddenAccountIds: value, assumePotions: false });

    expect(answer).toEqual({ ...DEFAULTS, hiddenAccountIds: [IRON], assumePotions: false });
  });

  it.each([
    ['a list', [MAIN]],
    ['null', null],
    ['a string', 'Test Main'],
    ['a map with a name that is no string', { [MAIN]: 7 }],
    ['a map with an empty name', { [MAIN]: '' }],
    ['a map with a name of 65 characters', { [MAIN]: 'x'.repeat(65) }],
    ['a map with an id of 201 characters', { ['x'.repeat(201)]: 'Test Main' }],
    ['a map of 501 names', Object.fromEntries(Array.from({ length: 501 }, (_, i) => [String(i), 'Name']))],
  ])('leave the names as they are when set() is given %s', async (_label, value) => {
    const settings = createSettings(file);
    await settings.load();
    await settings.set({ hiddenAccountNames: { [IRON]: 'Iron Tester' } });

    const answer = await settings.set({ hiddenAccountNames: value, assumePotions: false });

    expect(answer).toEqual({ ...DEFAULTS, hiddenAccountNames: { [IRON]: 'Iron Tester' }, assumePotions: false });
  });

  it('drop a stored list or map that is not valid and keep the rest of the file', async () => {
    await fs.writeFile(file, JSON.stringify({ hiddenAccountIds: [MAIN, 7], hiddenAccountNames: { [MAIN]: 'Test Main' }, assumePotions: false }));
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, hiddenAccountNames: { [MAIN]: 'Test Main' }, assumePotions: false });

    await fs.writeFile(file, JSON.stringify({ hiddenAccountIds: [MAIN], hiddenAccountNames: [MAIN] }));
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, hiddenAccountIds: [MAIN] });
  });

  it('keep a name map from reaching the object prototype', async () => {
    const settings = createSettings(file);
    await settings.load();
    const names = JSON.parse('{ "__proto__": "Test Main" }');

    await settings.set({ hiddenAccountNames: names });

    expect({}.polluted).toBeUndefined();
    expect(Object.getPrototypeOf(settings.get().hiddenAccountNames)).toBe(Object.prototype);
  });
});

// The Wilderness rule (the Wilderness plan's D5 and 5.8): the items the game keeps on a death (ruling
// 5), the most an item may cost to lose when it is not kept (ruling 1), and the activities whose
// switch "Wilderness risk mode" is off (ruling 4). They come from the page and from a file anyone
// can edit.
describe('the Wilderness settings', () => {
  it('settings: the defaults are 3, 25,000 and none off', async () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ wildernessKept: 3, wildernessLimit: 25000, wildernessRiskOff: [] });
    expect(Object.isFrozen(DEFAULT_SETTINGS.wildernessRiskOff)).toBe(true);
    // A settings file written before them gives the defaults.
    await fs.writeFile(file, JSON.stringify({ runeliteDir: null, setupMode: 'recommended', hiddenAccountIds: [] }));
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, setupMode: 'recommended' });
  });

  it('settings: accepts kept 0, 1, 3 and 4 and refuses 2 and 5; accepts the limits 10,000, 25,000, 50,000 and 100,000 and refuses 0, null, 30,000, −1 and 1.5', async () => {
    const settings = createSettings(file);
    await settings.load();

    for (const kept of [0, 1, 4, 3]) {
      expect((await settings.set({ wildernessKept: kept })).wildernessKept).toBe(kept);
      expect((await readFromDisk()).wildernessKept).toBe(kept);
    }
    for (const limit of [10000, 50000, 100000, 25000]) {
      expect((await settings.set({ wildernessLimit: limit })).wildernessLimit).toBe(limit);
      expect((await readFromDisk()).wildernessLimit).toBe(limit);
    }

    await settings.set({ wildernessKept: 4, wildernessLimit: 50000 });
    // The string a select hands over is no option: the view turns it into the number first.
    for (const kept of [2, 5, -1, 3.5, '3', null, undefined, true, [3]]) {
      expect((await settings.set({ wildernessKept: kept, assumePotions: false })).wildernessKept).toBe(4);
    }
    for (const limit of [0, null, 30000, -1, 1.5, '25000', 1e9, Infinity, undefined, [25000]]) {
      expect((await settings.set({ wildernessLimit: limit, assumePotions: false })).wildernessLimit).toBe(50000);
    }
    expect(settings.get()).toEqual({ ...DEFAULTS, wildernessKept: 4, wildernessLimit: 50000, assumePotions: false });
    // Read again by the next start; a stored value the rulings do not offer is dropped.
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, wildernessKept: 4, wildernessLimit: 50000, assumePotions: false });
    await fs.writeFile(file, JSON.stringify({ wildernessKept: 2, wildernessLimit: 0, assumePotions: false }));
    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, assumePotions: false });
  });

  it('settings: wildernessRiskOff keeps ids of the four forms without repeats, and refuses a 301st id and an id of another form', async () => {
    const settings = createSettings(file);
    await settings.load();
    const ids = ['boss:vetion', 'slayer:greater demons', 'monster:basilisk-knight', 'skilling:chaos-temple', 'boss:vetion'];
    const kept = ids.slice(0, 4);

    const answer = await settings.set({ wildernessRiskOff: ids });

    expect(answer.wildernessRiskOff).toEqual(kept);
    expect(await readFromDisk()).toEqual({ ...DEFAULTS, wildernessRiskOff: kept });
    await expect(createSettings(file).load()).resolves.toMatchObject({ wildernessRiskOff: kept });
    // Neither the list passed in nor the one handed out changes the settings.
    ids.push('boss:callisto');
    expect(() => answer.wildernessRiskOff.push('boss:callisto')).toThrow(TypeError);
    expect(() => settings.get().wildernessRiskOff.push('boss:callisto')).toThrow(TypeError);
    expect(settings.get().wildernessRiskOff).toHaveLength(4);

    // 300 ids are kept; a list of 301 is refused as a whole, as is a list with one id of another form.
    const many = Array.from({ length: 300 }, (_, i) => `boss:boss-${i}`);
    expect((await settings.set({ wildernessRiskOff: many })).wildernessRiskOff).toEqual(many);
    for (const refused of [
      [...many, 'boss:one-more'],
      ['boss:vetion', 'vetion'],
      ['zone:vetion'],
      ['Boss:vetion'],
      ['boss:'],
      [`boss:${'x'.repeat(116)}`],
      ['boss:vet\nion'],
      ['slayer:greater\u0000demons'],
      ['boss:vetion', 7],
      [null],
      'boss:vetion',
      null,
      { 0: 'boss:vetion' },
    ]) {
      expect((await settings.set({ wildernessRiskOff: refused, assumePotions: false })).wildernessRiskOff, JSON.stringify(refused)).toEqual(many);
    }
    // 120 characters in all is the longest id kept.
    const longest = `boss:${'x'.repeat(115)}`;
    expect((await settings.set({ wildernessRiskOff: [longest] })).wildernessRiskOff).toEqual([longest]);
    // And back to none.
    expect((await settings.set({ wildernessRiskOff: [] })).wildernessRiskOff).toEqual([]);
  });

  it('settings: a stored list of switches that is not valid is dropped, and the rest of the file kept', async () => {
    await fs.writeFile(file, JSON.stringify({ wildernessRiskOff: ['boss:vetion', 'elsewhere'], wildernessKept: 1, assumePotions: false }));

    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, wildernessKept: 1, assumePotions: false });
  });
});

describe('the favorite bosses', () => {
  it('settings: the default is none, frozen', () => {
    expect(DEFAULT_SETTINGS.favoriteBosses).toEqual([]);
    expect(Object.isFrozen(DEFAULT_SETTINGS.favoriteBosses)).toBe(true);
  });

  it('settings: keeps boss keys without repeats, refuses a 301st and a key that is not a clean short string', async () => {
    const settings = createSettings(file);
    await settings.load();
    const keys = ['cerberus', 'thermonuclear-smoke-devil', 'vorkath', 'cerberus'];
    const kept = keys.slice(0, 3);

    const answer = await settings.set({ favoriteBosses: keys });

    expect(answer.favoriteBosses).toEqual(kept);
    expect(await readFromDisk()).toEqual({ ...DEFAULTS, favoriteBosses: kept });
    await expect(createSettings(file).load()).resolves.toMatchObject({ favoriteBosses: kept });
    // Neither the list passed in nor the one handed out changes the settings.
    expect(() => answer.favoriteBosses.push('zulrah')).toThrow(TypeError);
    expect(() => settings.get().favoriteBosses.push('zulrah')).toThrow(TypeError);
    expect(settings.get().favoriteBosses).toHaveLength(3);

    // 300 keys are kept; a list of 301 is refused as a whole, as is a list with one bad key.
    const many = Array.from({ length: 300 }, (_, i) => `boss-${i}`);
    expect((await settings.set({ favoriteBosses: many })).favoriteBosses).toEqual(many);
    for (const refused of [
      [...many, 'one-more'],
      ['cerberus', ''],
      ['cerberus', `${'x'.repeat(81)}`],
      ['cerberus', 'ver\nkath'],
      ['cerberus', 'zul\u0000rah'],
      ['cerberus', 'Vorkath'],
      ['cerberus', 'giant mole'],
      ['cerberus', 'boss:vorkath'],
      ['cerberus', 7],
      [null],
      'cerberus',
      null,
      { 0: 'cerberus' },
    ]) {
      expect((await settings.set({ favoriteBosses: refused, assumePotions: false })).favoriteBosses, JSON.stringify(refused)).toEqual(many);
    }
    expect((await settings.set({ favoriteBosses: [] })).favoriteBosses).toEqual([]);
  });

  it('settings: a stored list of favorites that is not valid is dropped, and the rest of the file kept', async () => {
    await fs.writeFile(file, JSON.stringify({ favoriteBosses: ['cerberus', 7], bossSort: 'tier', assumePotions: false }));

    await expect(createSettings(file).load()).resolves.toEqual({ ...DEFAULTS, bossSort: 'tier', assumePotions: false });
  });
});

describe('which build runs here', () => {
  const INSTALLED = { version: '2.1.0', builtAt: 5_000, since: 9_000, previous: '2.0.0' };

  it('settings: installed and newsSeen are kept and read again; anything that is not their form is refused', async () => {
    const settings = createSettings(file);
    await settings.load();
    expect(await settings.set({ installed: { ...INSTALLED, extra: 1 }, newsSeen: '2.1.0' })).toEqual({ ...DEFAULTS, installed: INSTALLED, newsSeen: '2.1.0' });
    for (const refused of ['2.1.0', [], {}, { ...INSTALLED, version: 'new' }, { ...INSTALLED, builtAt: '5000' }, { ...INSTALLED, since: null }, { ...INSTALLED, previous: 2 }]) {
      expect((await settings.set({ installed: refused })).installed, JSON.stringify(refused)).toEqual(INSTALLED);
    }
    for (const refused of [2, '2.1', '<b>', '2.1.0\n']) expect((await settings.set({ newsSeen: refused })).newsSeen).toBe('2.1.0');
    await expect(createSettings(file).load()).resolves.toMatchObject({ installed: INSTALLED, newsSeen: '2.1.0' });
  });
});

describe('the update channel and prerelease versions', () => {
  it('updateChannel defaults to beta, takes stable, and refuses anything else', async () => {
    expect(DEFAULT_SETTINGS.updateChannel).toBe('beta');
    const settings = createSettings(file);
    await settings.load();
    expect((await settings.set({ updateChannel: 'stable' })).updateChannel).toBe('stable');
    expect((await readFromDisk()).updateChannel).toBe('stable');
    expect((await settings.set({ updateChannel: 'nightly' })).updateChannel).toBe('stable');
    expect((await createSettings(file).load()).updateChannel).toBe('stable');
  });

  it('a refused updateChannel leaves the default beta', async () => {
    const settings = createSettings(file);
    await settings.load();
    expect((await settings.set({ updateChannel: 'nightly' })).updateChannel).toBe('beta');
  });

  it('updateInstalling is null or a version, and anything else is refused', async () => {
    const settings = createSettings(file);
    await settings.load();
    expect((await settings.set({ updateInstalling: '2.4.2-beta.14' })).updateInstalling).toBe('2.4.2-beta.14');
    for (const refused of ['soon', 14, true, {}, undefined]) expect((await settings.set({ updateInstalling: refused })).updateInstalling).toBe('2.4.2-beta.14');
    await expect(createSettings(file).load()).resolves.toMatchObject({ updateInstalling: '2.4.2-beta.14' });
    expect((await settings.set({ updateInstalling: null })).updateInstalling).toBeNull();
  });

  it('installed and newsSeen accept a prerelease version', async () => {
    const settings = createSettings(file);
    await settings.load();
    const installed = { version: '2.4.2-beta.1', builtAt: 5_000, since: 9_000, previous: '2.4.1' };
    const answer = await settings.set({ installed, newsSeen: '2.4.2-beta.1' });
    expect(answer.installed).toEqual(installed);
    expect(answer.newsSeen).toBe('2.4.2-beta.1');
    expect((await settings.set({ installed: { ...installed, previous: '2.4.2-beta.0' } })).installed.previous).toBe('2.4.2-beta.0');
    expect((await settings.set({ newsSeen: '2.4.2-' })).newsSeen).toBe('2.4.2-beta.1');
  });
});

describe('the paywall settings', () => {
  const UNLOCK = { key: 'ABCD-1234', verifiedAt: 1_700_000_000 };

  it('settings: unlock and ownerUnlock start as null and false', () => {
    expect(DEFAULT_SETTINGS.unlock).toBeNull();
    expect(DEFAULT_SETTINGS.ownerUnlock).toBe(false);
  });

  it('settings: a valid unlock is kept, frozen, and read again', async () => {
    const settings = createSettings(file);
    await settings.load();
    const answer = await settings.set({ unlock: { ...UNLOCK, extra: 1 } });
    expect(answer.unlock).toEqual(UNLOCK);
    expect(Object.isFrozen(answer.unlock)).toBe(true);
    expect((await readFromDisk()).unlock).toEqual(UNLOCK);
    await expect(createSettings(file).load()).resolves.toMatchObject({ unlock: UNLOCK });
    expect((await settings.set({ unlock: null })).unlock).toBeNull();
  });

  it('settings: a signed unlock keeps its signature', async () => {
    const settings = createSettings(file);
    await settings.load();
    const signed = { ...UNLOCK, sig: 'a'.repeat(64) };
    expect((await settings.set({ unlock: signed })).unlock).toEqual(signed);
    expect(Object.isFrozen((await settings.get()).unlock)).toBe(true);
    expect((await readFromDisk()).unlock).toEqual(signed);
    await expect(createSettings(file).load()).resolves.toMatchObject({ unlock: signed });
  });

  it('settings: a malformed unlock is refused and the old one stays', async () => {
    const settings = createSettings(file);
    await settings.load();
    await settings.set({ unlock: UNLOCK });
    for (const refused of ['key', [], {}, { key: 'k' }, { verifiedAt: 1 }, { key: 7, verifiedAt: 1 }, { key: '', verifiedAt: 1 }, { key: 'k', verifiedAt: '1' }, { key: 'k', verifiedAt: NaN }, { key: 'k', verifiedAt: 1, sig: 7 }, { key: 'k', verifiedAt: 1, sig: '' }]) {
      expect((await settings.set({ unlock: refused })).unlock, JSON.stringify(refused)).toEqual(UNLOCK);
    }
  });

  it('settings: ownerUnlock takes false or a 64-hex token and refuses anything else (a hand-edited true)', async () => {
    const settings = createSettings(file);
    await settings.load();
    const token = 'a'.repeat(64);
    expect((await settings.set({ ownerUnlock: token })).ownerUnlock).toBe(token);
    expect((await readFromDisk()).ownerUnlock).toBe(token);
    // true, junk, a too-short or non-hex string are all refused, so the stored token stays.
    for (const refused of [true, 'yes', 1, null, undefined, 'a'.repeat(63), `${'a'.repeat(63)}X`]) {
      expect((await settings.set({ ownerUnlock: refused })).ownerUnlock, JSON.stringify(refused)).toBe(token);
    }
    expect((await settings.set({ ownerUnlock: false })).ownerUnlock).toBe(false);
  });
});

describe('trading preferences', () => {
  const PREFS = {
    budget: 2500000,
    minProfit: 1000,
    minTradeProfit: 250000,
    minRoi: 1.5,
    minVolume: 100,
    maxPerItem: 500000,
    style: 'high-margin',
    riskTolerance: 'high',
  };

  it('a fresh store holds the default bundle', async () => {
    const settings = createSettings(file);
    await settings.load();
    expect(settings.get().tradingPrefs).toEqual(DEFAULTS.tradingPrefs);
  });

  it('saves a valid bundle, drops stray keys and reads it back', async () => {
    const settings = createSettings(file);
    await settings.load();
    const result = await settings.set({ tradingPrefs: { ...PREFS, extra: 1 } });
    expect(result.tradingPrefs).toEqual(PREFS);
    expect(Object.isFrozen(result.tradingPrefs)).toBe(true);
    expect((await readFromDisk()).tradingPrefs).toEqual(PREFS);

    const reloaded = createSettings(file);
    await expect(reloaded.load()).resolves.toMatchObject({ tradingPrefs: PREFS });
  });

  it.each([
    ['null', null],
    ['partial', { budget: 5 }],
    ['negative', { ...PREFS, budget: -1 }],
    ['of an unknown style', { ...PREFS, style: 'reckless' }],
  ])('refuses a bundle that is %s and keeps the stored one', async (_label, bad) => {
    const settings = createSettings(file);
    await settings.load();
    await settings.set({ tradingPrefs: PREFS });
    const result = await settings.set({ tradingPrefs: bad });
    expect(result.tradingPrefs).toEqual(PREFS);
    expect((await readFromDisk()).tradingPrefs).toEqual(PREFS);
  });
});

describe('trading alerts and the introduction', () => {
  const ALERTS = { enabled: true, drops: false, minutes: 15, minProfit: 50000, minRoi: 0.02, minConfidence: 'high', minVolume: 10 };

  it('saves a valid bundle, drops stray keys and reads it back', async () => {
    const settings = createSettings(file);
    await settings.load();
    const result = await settings.set({ tradingAlerts: { ...ALERTS, extra: 1 }, tradingIntroSeen: true });
    expect(result).toMatchObject({ tradingAlerts: ALERTS, tradingIntroSeen: true });
    expect(Object.isFrozen(result.tradingAlerts)).toBe(true);
    expect((await readFromDisk()).tradingAlerts).toEqual(ALERTS);
    await expect(createSettings(file).load()).resolves.toMatchObject({ tradingAlerts: ALERTS, tradingIntroSeen: true });
  });

  it('refuses a part of a bundle, and anything but yes or no for the introduction', async () => {
    const settings = createSettings(file);
    await settings.load();
    await settings.set({ tradingAlerts: ALERTS });
    expect(await settings.set({ tradingAlerts: { enabled: false }, tradingIntroSeen: 'yes' })).toMatchObject({ tradingAlerts: ALERTS, tradingIntroSeen: false });
  });

  // Version 2.4.2-beta.16 stored both without the fields that came after it. Whoever set a budget there, or left the alerts off,
  // must find that as it was.
  it('keeps the budget and the alerts of a file from before the least profit of a trade and the alerts of falls', async () => {
    const { minTradeProfit, ...prefs } = { ...DEFAULTS.tradingPrefs, budget: 300_000_000, riskTolerance: 'low' };
    const { drops, ...alerts } = { ...DEFAULTS.tradingAlerts, enabled: false, minutes: 30 };
    await fs.writeFile(file, JSON.stringify({ ...DEFAULTS, theme: 'default', tradingPrefs: prefs, tradingAlerts: alerts }));
    const loaded = await createSettings(file).load();
    expect(loaded.tradingPrefs).toEqual({ ...prefs, minTradeProfit });
    expect(loaded.tradingAlerts).toEqual({ ...alerts, drops });
  });

  // What the version before this one stored is kept as it is: the new keys only come beside it.
  it('leaves the settings of the version before untouched', async () => {
    const { tradingAlerts, tradingIntroSeen, ...older } = { ...DEFAULTS, theme: 'default', tradingPrefs: { ...DEFAULTS.tradingPrefs, budget: 123 } };
    await fs.writeFile(file, JSON.stringify(older));
    const settings = createSettings(file);
    expect(await settings.load()).toEqual({ ...older, tradingAlerts, tradingIntroSeen });
    await settings.set({ tradingIntroSeen: true });
    expect(await readFromDisk()).toEqual({ ...older, tradingAlerts, tradingIntroSeen: true });
  });
});

describe('the settings of the portfolio', () => {
  const PORTFOLIO = {
    watch: false, minValue: 500000, idleDays: 60, moveShare: 0.1, moveGp: 250000,
    alerts: true, alertRise: false, alertDrop: true, alertUnused: false,
  };

  it('saves a valid bundle, drops stray keys and reads it back', async () => {
    const settings = createSettings(file);
    await settings.load();
    const result = await settings.set({ portfolio: { ...PORTFOLIO, extra: 1 } });
    expect(result.portfolio).toEqual(PORTFOLIO);
    expect(Object.isFrozen(result.portfolio)).toBe(true);
    expect((await readFromDisk()).portfolio).toEqual(PORTFOLIO);
    await expect(createSettings(file).load()).resolves.toMatchObject({ portfolio: PORTFOLIO });
  });

  it.each([
    ['null', null],
    ['a part of a bundle', { watch: false }],
    ['days the page does not offer', { ...PORTFOLIO, idleDays: 31 }],
    ['a value below nothing', { ...PORTFOLIO, minValue: -1 }],
  ])('refuses %s and keeps the stored one', async (_label, bad) => {
    const settings = createSettings(file);
    await settings.load();
    await settings.set({ portfolio: PORTFOLIO });
    expect((await settings.set({ portfolio: bad })).portfolio).toEqual(PORTFOLIO);
    expect((await readFromDisk()).portfolio).toEqual(PORTFOLIO);
  });

  it('leaves the settings of the version before untouched', async () => {
    const { portfolio, ...older } = { ...DEFAULTS, tradingPrefs: { ...DEFAULTS.tradingPrefs, budget: 123 } };
    await fs.writeFile(file, JSON.stringify(older));
    const settings = createSettings(file);
    expect(await settings.load()).toEqual({ ...older, portfolio });
  });
});
