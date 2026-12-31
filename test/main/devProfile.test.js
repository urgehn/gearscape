// The profile a development run can be given (src/main/devProfile.js), over real folders in the
// system's temp folder and a stand-in for Electron's app.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { APP_FOLDER, PROFILE_ENV, PROFILE_MARK, appIdOf, isInstalledBuild, profileReport, useDevProfile } from '../../src/main/devProfile.js';

const WINDOWS = process.platform === 'win32';

describe('the profile of a development run', () => {
  let base;
  let home;
  let normal;
  let source;

  beforeEach(() => {
    base = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'gearscape-dev-profile-test-')));
    home = path.join(base, 'home');
    normal = path.join(home, 'Roaming', 'GearScape');
    source = path.join(base, 'source');
    mkdirSync(normal, { recursive: true });
    mkdirSync(path.join(home, '.runelite'));
    mkdirSync(source);
    writeFileSync(path.join(normal, 'settings.json'), '{}');
  });

  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  // Electron's app, as far as this goes: setPath() throws for a folder that is not there, as the real one does.
  function fakeApp({ isPackaged = false, name = 'GearScape' } = {}) {
    const paths = { appData: path.join(home, 'Roaming'), userData: normal, sessionData: normal };
    const set = [];
    return {
      isPackaged,
      set,
      getName: () => name,
      getPath: (name) => paths[name],
      setPath(name, dir) {
        if (!existsSync(dir)) throw new Error('Failed to set path');
        set.push(name);
        paths[name] = dir;
      },
    };
  }
  const use = (asked, app = fakeApp()) => useDevProfile({ app, env: asked === undefined ? {} : { [PROFILE_ENV]: asked }, homedir: home, sourceDir: source });
  // Refused: it throws, no path of the app was moved and the normal profile is as it was.
  function expectRefused(asked, why) {
    const app = fakeApp();
    expect(() => use(asked, app)).toThrow(why);
    expect(app.set).toEqual([]);
    expect(readdirSync(normal)).toEqual(['settings.json']);
  }

  it('leaves the paths alone where none is asked for', () => {
    const app = fakeApp();

    expect(use(undefined, app)).toBeNull();
    expect(app.set).toEqual([]);
  });

  it('makes the folder, marks it, and moves the data of the app and of Chromium into it', () => {
    const app = fakeApp();
    const dir = path.join(base, 'new', 'first-use');

    expect(use(dir, app)).toBe(dir);
    expect(app.getPath('userData')).toBe(dir);
    expect(app.getPath('sessionData')).toBe(dir);
    expect(readdirSync(dir)).toEqual([PROFILE_MARK]);
    expect(readdirSync(normal)).toEqual(['settings.json']);
  });

  it('takes the same folder again, with what the last run left in it', () => {
    const dir = path.join(base, 'first-use');
    use(dir);
    writeFileSync(path.join(dir, 'settings.json'), '{"a":1}');

    expect(use(dir)).toBe(dir);
    expect(readdirSync(dir).sort()).toEqual([PROFILE_MARK, 'settings.json'].sort());
  });

  it('takes a folder that is there and empty', () => {
    const dir = path.join(base, 'empty');
    mkdirSync(dir);

    expect(use(dir)).toBe(dir);
  });

  it('is never used by a packaged build, whatever the variable says', () => {
    for (const asked of [path.join(base, 'elsewhere'), 'not a path', '']) {
      const app = fakeApp({ isPackaged: true });

      expect(use(asked, app)).toBeNull();
      expect(app.set).toEqual([]);
    }
    expect(readdirSync(base).sort()).toEqual(['home', 'source']);
  });

  // ELECTRON_FORCE_IS_PACKAGED makes a run from source say that it is packaged. Electron's own marker of
  // a run that was handed an app (process.defaultApp) tells the two apart.
  describe('a run from source that is told to act as a packaged build', () => {
    const forced = (asked, app = fakeApp({ isPackaged: true })) => useDevProfile({ app, env: { [PROFILE_ENV]: asked }, homedir: home, sourceDir: source, defaultApp: true });

    it('is no installed build', () => {
      expect(isInstalledBuild(fakeApp({ isPackaged: true }), undefined)).toBe(true);
      expect(isInstalledBuild(fakeApp({ isPackaged: true }), true)).toBe(false);
      expect(isInstalledBuild(fakeApp(), true)).toBe(false);
      expect(isInstalledBuild(fakeApp(), undefined)).toBe(false);
    });

    it('takes the folder it is given, or is refused, as any development run', () => {
      const dir = path.join(base, 'first-use');
      expect(forced(dir)).toBe(dir);
      expect(() => forced('first-use')).toThrow(/GEARSCAPE_USER_DATA_DIR/);
      expect(() => forced(normal)).toThrow(/normal GearScape profile/);
    });
  });

  it.each([
    ['nothing', ''],
    ['blanks', '   '],
    ['a relative folder', 'first-use'],
    ['a folder above', `..${path.sep}first-use`],
  ])('refuses %s', (_label, asked) => {
    expectRefused(asked, /GEARSCAPE_USER_DATA_DIR/);
    expect(existsSync(path.resolve(asked.trim() || 'x', PROFILE_MARK))).toBe(false);
  });

  it('refuses a path that steps up on its way', () => {
    expectRefused(`${base}${path.sep}x${path.sep}..${path.sep}first-use`, /\.\./);
  });

  it.runIf(WINDOWS).each([
    ['a path without its drive, as an unset variable leaves it', '\\GearScape-FirstUse'],
    ['a drive without a folder', 'C:first-use'],
    ['a network folder', '\\\\server\\share\\first-use'],
    ['a device path', '\\\\?\\C:\\first-use'],
    ['quotes that came along', '"C:\\first-use"'],
  ])('refuses %s', (_label, asked) => {
    expectRefused(asked, /GEARSCAPE_USER_DATA_DIR/);
  });

  it.runIf(WINDOWS).each([
    ['a variable that was not filled in', '$env:LOCALAPPDATA\\first-use'],
    ['a name Windows keeps for a device', 'first-use\\NUL'],
    ['a name Windows keeps for a device, with an ending', 'com1.txt\\first-use'],
    ['a name Windows would shorten', 'first-use.'],
    ['a name Windows would shorten, on its way', 'first \\use'],
  ])('refuses a folder with %s', (_label, asked) => {
    expectRefused(`${base}\\${asked}`, /GEARSCAPE_USER_DATA_DIR (?!cannot be used)/);
    expect(readdirSync(base).sort()).toEqual(['home', 'source']);
  });

  it('refuses the root of a drive', () => {
    expectRefused(path.parse(base).root, /GEARSCAPE_USER_DATA_DIR/);
  });

  it('refuses the normal profile, what is in it and what holds it', () => {
    for (const dir of [normal, path.join(normal, 'inside'), path.join(home, 'Roaming'), home]) expectRefused(dir, /normal GearScape profile/);
    expect(existsSync(path.join(normal, 'inside'))).toBe(false);
  });

  it('refuses the normal profile also where it does not exist yet', () => {
    rmSync(normal, { recursive: true });
    const app = fakeApp();

    expect(() => use(normal, app)).toThrow(/normal GearScape profile/);
    expect(existsSync(normal)).toBe(false);
  });

  // `electron dist/main/index.js` leaves the app the name Electron.
  it('knows the normal profile whatever name the app was started under', () => {
    const app = fakeApp({ name: 'Electron' });
    expect(() => use(path.join(normal, 'inside'), app)).toThrow(/normal GearScape profile/);
    expect(existsSync(path.join(normal, 'inside'))).toBe(false);
    expect(profileReport({ app, dir: null })).toMatch(/NORMAL profile/);

    app.setPath('userData', source);
    app.setPath('sessionData', source);
    expect(profileReport({ app, dir: null })).not.toMatch(/NORMAL profile/);
  });

  // A notification makes a shortcut named after the running program, which is Electron in a development run.
  // With the id of the installed app on it, Windows calls the installed app Electron from then on.
  it('has an id of its own, so that Windows never takes it for the installed app', () => {
    const installed = appIdOf(fakeApp({ isPackaged: true }), undefined);
    expect(readFileSync(new URL('../../electron-builder.yml', import.meta.url), 'utf8')).toMatch(new RegExp(`^appId: ${installed}$`, 'm'));
    for (const run of [[fakeApp(), true], [fakeApp(), undefined], [fakeApp({ isPackaged: true }), true]]) {
      expect(appIdOf(...run)).toBe(`${installed}.dev`);
    }
    expect(readFileSync(new URL('../../src/main/index.js', import.meta.url), 'utf8')).toContain('app.setAppUserModelId(appIdOf(app));');
  });

  it('goes by the name the data of the installed app is stored under', () => {
    const file = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');
    expect(JSON.parse(file('package.json')).productName).toBe(APP_FOLDER);
  });

  it.runIf(WINDOWS)('refuses a drive that leads to a network folder', () => {
    const realPathOf = (dir) => dir.replace(/^z:/i, '\\\\localhost\\C$');
    const app = fakeApp();
    expect(() => useDevProfile({ app, env: { [PROFILE_ENV]: 'Z:\\first-use' }, homedir: home, sourceDir: source, realPathOf })).toThrow(/network/);
    expect(app.set).toEqual([]);
  });

  it.runIf(WINDOWS)('refuses the normal profile in other letters', () => {
    expectRefused(normal.toUpperCase(), /normal GearScape profile/);
  });

  it('refuses a link that leads into the normal profile', () => {
    const link = path.join(base, 'link');
    symlinkSync(normal, link, 'junction');

    expectRefused(link, /normal GearScape profile/);
    expectRefused(path.join(link, 'inside'), /normal GearScape profile/);
    expect(existsSync(path.join(normal, 'inside'))).toBe(false);
  });

  it('refuses a link into a normal profile that is not there yet', () => {
    const link = path.join(base, 'link');
    symlinkSync(normal, link, 'junction');
    rmSync(normal, { recursive: true });

    for (const dir of [link, path.join(link, 'inside')]) expect(() => use(dir)).toThrow(/GEARSCAPE_USER_DATA_DIR/);
    expect(existsSync(normal)).toBe(false);
  });

  it('refuses the RuneLite folder and the source of the app', () => {
    expectRefused(path.join(home, '.runelite', 'gearscape'), /RuneLite/);
    expectRefused(path.join(source, 'profile'), /source/);
    expect(readdirSync(source)).toEqual([]);
  });

  // A copy of a real profile, or any folder with files of its own.
  it('refuses a folder with files in it that no development run has marked, and leaves it as it was', () => {
    const saved = path.join(base, 'gearscape-saved');
    mkdirSync(saved);
    writeFileSync(path.join(saved, 'settings.json'), '{}');

    expectRefused(saved, /files/);
    expect(readdirSync(saved)).toEqual(['settings.json']);
  });

  it('refuses a file', () => {
    const file = path.join(base, 'file');
    writeFileSync(file, '');

    expectRefused(file, /GEARSCAPE_USER_DATA_DIR/);
    expectRefused(path.join(file, 'inside'), /GEARSCAPE_USER_DATA_DIR/);
  });

  it('refuses where the app does not take the folder over', () => {
    const app = { ...fakeApp(), setPath: () => {} };

    expect(() => use(path.join(base, 'first-use'), app)).toThrow(/GEARSCAPE_USER_DATA_DIR/);
  });

  describe('what a development run prints', () => {
    const lines = (app, dir) => profileReport({ app, dir }).split('\n');

    it('names both folders in effect, and that they are isolated', () => {
      const app = fakeApp();
      const dir = use(path.join(base, 'first-use'), app);

      const text = lines(app, dir);
      expect(text[0]).toMatch(/isolated profile/);
      expect(text).toContain(`  userData:    ${dir}`);
      expect(text).toContain(`  sessionData: ${dir}`);
    });

    it('says so where it runs on the normal profile', () => {
      const text = lines(fakeApp(), null);

      expect(text[0]).toMatch(/NORMAL profile/);
      expect(text[0]).toContain(PROFILE_ENV);
      expect(text).toContain(`  userData:    ${normal}`);
    });

    // Electron throws for the folder of the application data where the user has none.
    it('does not keep a run from starting where the normal profile cannot be told', () => {
      const app = fakeApp();
      app.setPath('userData', source);
      const { getPath } = app;
      app.getPath = (name) => {
        if (name === 'appData') throw new Error("Failed to get 'appData' path");
        return getPath(name);
      };

      expect(lines(app, null)).toContain(`  userData:    ${source}`);
      expect(() => use(path.join(base, 'first-use'), app)).toThrow(/GEARSCAPE_USER_DATA_DIR cannot be used/);
    });

    it('knows the normal profile through a link', () => {
      const link = path.join(base, 'link');
      symlinkSync(normal, link, 'junction');
      const app = fakeApp();
      app.setPath('userData', link);
      app.setPath('sessionData', link);
      expect(lines(app, null)[0]).toMatch(/NORMAL profile/);
    });

    it('does not call a folder the normal profile that Electron was given another way', () => {
      const app = fakeApp();
      app.setPath('userData', source);
      app.setPath('sessionData', source);

      expect(lines(app, null)[0]).not.toMatch(/NORMAL|isolated profile/);
    });
  });
});
