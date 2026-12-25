// The profile a development run can be given (src/main/devProfile.js), over real folders in the
// system's temp folder and a stand-in for Electron's app.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PROFILE_ENV, PROFILE_MARK, profileReport, useDevProfile } from '../../src/main/devProfile.js';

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
  function fakeApp({ isPackaged = false } = {}) {
    const paths = { appData: path.join(home, 'Roaming'), userData: normal, sessionData: normal };
    const set = [];
    return {
      isPackaged,
      set,
      getName: () => 'GearScape',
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
    ['a variable that was not filled in', 'C:\\$env:LOCALAPPDATA\\first-use'],
    ['a name Windows would shorten', 'C:\\first-use.'],
    ['a name Windows would shorten, on its way', 'C:\\first \\use'],
  ])('refuses %s', (_label, asked) => {
    expectRefused(asked, /GEARSCAPE_USER_DATA_DIR/);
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

    it('does not call a folder the normal profile that Electron was given another way', () => {
      const app = fakeApp();
      app.setPath('userData', source);
      app.setPath('sessionData', source);

      expect(lines(app, null)[0]).not.toMatch(/NORMAL|isolated profile/);
    });
  });
});
