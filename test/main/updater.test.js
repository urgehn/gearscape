// The updates of the app (main/updater.js), with stand-ins for GitHub and electron-updater. The same
// with the real electron-updater is in updateFlow.test.js.
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUpdater } from '../../src/main/updater.js';

const RELEASES = 'https://github.com/urgehn/gearscape/releases';
const MINUTE = 60 * 1000;
const FIRST = 10_000;
const NEW = '2.4.2-beta.14';
const NEWER = '2.4.2-beta.15';

const infoOf = (version) => ({ version, tag: `v${version}`, files: [{ url: 'GearScape-Setup.exe', sha512: 'x', size: 1 }] });
const ready = (version = NEW) => ({ state: 'ready', info: infoOf(version) });
const preparing = (version = NEW) => ({ state: 'preparing', version });
const none = { state: 'none' };

// A stand-in for electron-updater's autoUpdater. It asks the source it was given and says what it
// found, as the real one does, and leaves the download to the test (fire). Assigning `channel` has the
// real side effect of turning allowDowngrade ON, so a test fails unless the updater forces it off
// AFTER it has set the channel. allowPrerelease starts true, as in the real one when the running
// build is a beta: the stable channel must turn it off.
function fakeAutoUpdater() {
  const handlers = {};
  return {
    _channel: null,
    allowDowngrade: false,
    allowPrerelease: true,
    checks: 0,
    offered: [], // the versions it was given
    installs: [],
    cancelled: 0,
    closed: 0,
    finds: 'update-available', // or 'update-not-available', 'error', 'nothing' (no event), 'silence' (no answer either)
    netSession: { closeAllConnections: async () => { fake.closed += 1; } },
    httpExecutor: { createRequest: (options, callback) => Object.assign(new EventEmitter(), { answer: callback, abort: vi.fn() }) },
    set channel(value) { this._channel = value; this.allowDowngrade = true; },
    get channel() { return this._channel; },
    setFeedURL(options) { this.feed = options; },
    async checkForUpdates() {
      this.checks += 1;
      const info = await new this.feed.updateProvider({}, this, {}).getLatestVersion();
      this.offered.push(info.version);
      if (this.finds === 'silence') return new Promise(() => {});
      if (this.finds === 'error') {
        const error = new Error('offline');
        this.fire('error', error);
        throw error;
      }
      if (this.finds !== 'nothing') this.fire(this.finds, info);
      if (this.finds !== 'update-available') return { isUpdateAvailable: false };
      return { isUpdateAvailable: true, cancellationToken: { cancel: () => { this.cancelled += 1; } }, downloadPromise: new Promise((resolve, reject) => { this.failDownload = reject; }) };
    },
    quitAndInstall(...flags) {
      this.installs.push(flags);
      if (this.throwOnInstall) throw new Error('install spawn failed');
    },
    on(event, handler) { (handlers[event] ??= []).push(handler); return this; },
    fire(event, arg) { (handlers[event] ?? []).forEach((handler) => handler(arg)); },
  };
}
let fake;

// answers: what the finder says, one after another; the last one stays. An Error is thrown, a function is called.
function build(answers = [none], { stored = {}, currentVersion = '2.4.2-beta.13', isThere = () => true, saves = true } = {}) {
  fake = fakeAutoUpdater();
  const left = [...answers];
  const asked = [];
  const releases = {
    async newest(what) {
      asked.push(what);
      const answer = left.length > 1 ? left.shift() : left[0];
      if (answer instanceof Error) throw answer;
      return typeof answer === 'function' ? answer() : answer;
    },
  };
  const kept = { updateChannel: 'beta', updateInstalling: null, ...stored };
  const settings = { get: () => ({ ...kept }), set: vi.fn(async (patch) => { if (!saves) throw new Error('disk full'); Object.assign(kept, patch); }) };
  const events = [];
  const said = [];
  const log = (...words) => said.push(words.join(' '));
  const updater = createUpdater({
    autoUpdater: fake,
    Provider: class {},
    releases,
    settings,
    currentVersion,
    repo: 'urgehn/gearscape',
    emit: (event, payload) => events.push([event, payload]),
    logger: { info: log, error: log },
    isThere,
  });
  const statuses = () => events.filter(([event]) => event === 'update-status').map(([, payload]) => payload);
  return {
    updater, asked, kept, settings, said, statuses,
    states: () => statuses().map(({ state }) => state),
    last: () => statuses().at(-1),
    offers: () => events.filter(([event]) => event === 'update-available').map(([, payload]) => payload),
    clear: () => { events.length = 0; },
  };
}

// Lets the promises that are ready run, without any time going by.
const settle = () => vi.advanceTimersByTimeAsync(0);
const pass = (ms) => vi.advanceTimersByTimeAsync(ms);
async function check(app) {
  app.updater.checkNow();
  await settle();
}
async function downloaded(app, version = NEW) {
  await check(app);
  fake.fire('update-downloaded', { version, downloadedFile: 'C:/cache/GearScape-Setup.exe' });
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('names no file in what it writes out', async () => {
  const app = build([Object.assign(new Error("EPERM: operation not permitted, open 'C:\\Users\\Some One\\x'"), { code: 'EPERM' })]);
  await check(app);
  expect(app.said).toEqual(['The update check failed: EPERM']);
});

it('writes out what was behind a failed check, so a certificate is not taken for a mistake of the app', async () => {
  const cause = new Error('net::ERR_CERT_AUTHORITY_INVALID\n    at C:\\Users\\Some One\\x.js');
  const app = build([new Error('Could not reach github.com', { cause })]);
  await check(app);
  expect(app.said).toEqual(['The update check failed: Could not reach github.com', 'What was behind it: net::ERR_CERT_AUTHORITY_INVALID']);
});

describe('what a check ends in', () => {
  it('starts idle', () => {
    expect(build().updater.state()).toBe('idle');
  });

  it('nothing newer: up to date, and electron-updater is not asked', async () => {
    const app = build([none]);
    await check(app);
    expect(app.statuses()).toEqual([{ state: 'checking' }, { state: 'up-to-date' }]);
    expect(app.asked).toEqual([{ current: '2.4.2-beta.13', channel: 'beta' }]);
    expect(fake.checks).toBe(0);
  });

  it('a version whose files are not all there: preparing, no offer and no error', async () => {
    const app = build([preparing()]);
    await check(app);
    expect(app.statuses()).toEqual([{ state: 'checking' }, { state: 'preparing', version: NEW }]);
    expect(app.offers()).toEqual([]);
    expect(fake.checks).toBe(0);
  });

  it('GitHub not reachable: an error of the check', async () => {
    const app = build([new Error('offline')]);
    await check(app);
    expect(app.last()).toEqual({ state: 'error', reason: 'check', url: RELEASES });
    expect(fake.checks).toBe(0);
  });

  it('a version that will not get its files any more: an error of the check that says so', async () => {
    const app = build([Object.assign(new Error('its installer has another size'), { unfit: true })]);
    await check(app);
    expect(app.last()).toEqual({ state: 'error', reason: 'check', url: RELEASES, unfit: true });
  });

  it('a complete version: exactly that one is handed to electron-updater, offered, downloaded and ready', async () => {
    const app = build([ready()]);
    await check(app);
    expect(fake.feed.provider).toBe('custom');
    expect(fake.offered).toEqual([NEW]);
    expect(app.said).toContain(`Update check: ${NEW} is complete and is handed to the updater.`);
    expect(app.offers()).toEqual([{ version: NEW, url: RELEASES }]);
    fake.fire('download-progress', { percent: 42.7 });
    fake.fire('update-downloaded', { version: NEW });
    expect(app.statuses()).toEqual([{ state: 'checking' }, { state: 'update-available', version: NEW }, { state: 'downloading', percent: 42 }, { state: 'downloaded', version: NEW }]);
  });

  it('a version electron-updater does not want (another Windows, a staged release): up to date', async () => {
    const app = build([ready()]);
    fake.finds = 'update-not-available';
    await check(app);
    expect(app.last()).toEqual({ state: 'up-to-date' });
  });

  it.each([['error'], ['nothing']])('electron-updater failing over a version (%s): one error of the check', async (finds) => {
    const app = build([ready()]);
    fake.finds = finds;
    await check(app);
    expect(app.statuses()).toEqual([{ state: 'checking' }, { state: 'error', reason: 'check', url: RELEASES }]);
  });

  it('electron-updater throwing at once: an error of the check, and nothing is thrown', async () => {
    const app = build([ready()]);
    fake.checkForUpdates = () => { throw new Error('broken'); };
    await check(app);
    expect(app.last()).toEqual({ state: 'error', reason: 'check', url: RELEASES });
  });
});

describe('the channel', () => {
  const of = async (updateChannel) => {
    const app = build([ready()], { stored: { updateChannel } });
    await check(app);
    return { channel: app.asked[0].channel, set: fake.channel, downgrade: fake.allowDowngrade, prerelease: fake.allowPrerelease };
  };

  it('beta asks for betas, and never leads back to an older version', async () => {
    expect(await of('beta')).toEqual({ channel: 'beta', set: 'beta', downgrade: false, prerelease: true });
  });

  it('stable, or none, asks for stable versions only', async () => {
    expect(await of('stable')).toEqual({ channel: 'latest', set: 'latest', downgrade: false, prerelease: false });
    expect(await of(undefined)).toEqual({ channel: 'latest', set: 'latest', downgrade: false, prerelease: false });
  });

  it('start() sets it too', () => {
    const app = build([none], { stored: { updateChannel: 'stable' } });
    app.updater.start();
    expect([fake.channel, fake.allowDowngrade, fake.allowPrerelease]).toEqual(['latest', false, false]);
    expect([fake.autoDownload, fake.autoInstallOnAppQuit]).toEqual([true, true]);
  });

  it.each([['a version'], ['an error']])('changed while a check runs: %s of the old one is dropped and the new one asked, within the same check', async (what) => {
    const app = build([() => { app.kept.updateChannel = 'stable'; if (what === 'an error') throw new Error('offline'); return ready(); }, none]);
    await check(app);
    expect(app.asked.map(({ channel }) => channel)).toEqual(['beta', 'latest']);
    expect(app.states()).toEqual(['checking', 'up-to-date']);
    expect(fake.checks).toBe(0);
  });
});

describe('one check and one download at a time', () => {
  it('asking again while GitHub is asked starts nothing, and the one answer answers both', async () => {
    let answer;
    const app = build([() => new Promise((resolve) => { answer = resolve; })]);
    for (let i = 0; i < 5; i += 1) await check(app);
    expect(app.asked).toHaveLength(1);
    answer(ready());
    await settle();
    expect(fake.checks).toBe(1);
    expect(app.states()).toEqual(['checking', 'update-available']);
  });

  it('asking again while it downloads says again where it is, with all the page needs, and downloads nothing twice', async () => {
    const app = build([ready()]);
    await check(app);
    await check(app);
    expect(app.last()).toEqual({ state: 'update-available', version: NEW, url: RELEASES });
    fake.fire('download-progress', { percent: 30 });
    await check(app);
    expect(app.last()).toEqual({ state: 'downloading', percent: 30, version: NEW, url: RELEASES });
    expect([app.asked.length, fake.checks]).toEqual([1, 1]);
  });

  it('asking again when it is ready keeps "Restart to update" and asks nobody', async () => {
    const app = build([ready()]);
    await downloaded(app);
    app.clear();
    await check(app);
    expect(app.statuses()).toEqual([{ state: 'downloaded', version: NEW, url: RELEASES }]);
    expect([app.asked.length, fake.checks]).toEqual([1, 1]);
  });

  it('somebody asking while a check runs in the background is told that it is checking', async () => {
    let answer;
    const app = build([() => new Promise((resolve) => { answer = resolve; })]);
    app.updater.start();
    await pass(FIRST);
    expect(app.states()).toEqual([]);
    await check(app);
    expect(app.states()).toEqual(['checking']);
    answer(none);
    await settle();
    expect(app.states()).toEqual(['checking', 'up-to-date']);
    expect(app.asked).toHaveLength(1);
  });
});

describe('trying again', () => {
  // The minutes between the checks of an app that is left alone.
  async function gaps(app, minutes) {
    const at = [];
    let seen = app.asked.length;
    for (let minute = 1; minute <= minutes; minute += 1) {
      await pass(MINUTE);
      if (app.asked.length > seen) at.push(minute);
      seen = app.asked.length;
    }
    return at.map((minute, i) => minute - (at[i - 1] ?? 0));
  }

  it.each([['a version that is being published', preparing()], ['GitHub not reachable', new Error('offline')]])('after %s: soon, then less and less often, then only with the regular check', async (what, answer) => {
    const app = build([answer]);
    await check(app);
    expect(await gaps(app, 300)).toEqual([2, 5, 10, 20, 30, 60]);
  });

  it('says nothing of checking, and offers the version once it is complete', async () => {
    const app = build([preparing(), preparing(), ready()]);
    await check(app);
    app.clear();
    await pass(7 * MINUTE);
    expect(app.states()).toEqual(['preparing', 'update-available']);
    expect(fake.offered).toEqual([NEW]);
  });

  it('gets there by itself when GitHub answers again', async () => {
    const app = build([new Error('503'), none]);
    await check(app);
    await pass(2 * MINUTE);
    expect(app.states()).toEqual(['checking', 'error', 'up-to-date']);
    expect(await gaps(app, 300)).toEqual([]);
  });

  it('pressing the button does not use the retries up, and never leaves two of them waiting', async () => {
    const app = build([preparing()]);
    for (let i = 0; i < 10; i += 1) await check(app);
    expect(app.asked).toHaveLength(10);
    expect(await gaps(app, 300)).toEqual([2, 5, 10, 20, 30, 60]);
  });

  it('starts anew for another version, and after an answer', async () => {
    const other = build([preparing(), preparing(), preparing(), preparing(NEWER)]);
    await check(other);
    expect((await gaps(other, 30)).slice(0, 5)).toEqual([2, 5, 10, 2, 5]);
    const answered = build([new Error('x'), new Error('x'), none, new Error('x')]);
    await check(answered);
    await pass(7 * MINUTE);
    await check(answered);
    expect((await gaps(answered, 10)).slice(0, 2)).toEqual([2, 5]);
  });

  it('checks shortly after the start and every six hours, without a word of checking', async () => {
    const app = build([none]);
    app.updater.start();
    expect(app.asked).toHaveLength(0);
    await pass(FIRST);
    expect(app.asked).toHaveLength(1);
    await pass(12 * 60 * MINUTE);
    expect(app.asked).toHaveLength(3);
    expect(new Set(app.states())).toEqual(new Set(['up-to-date']));
  });
});

describe('a check that hangs', () => {
  it('is given up after two minutes, tried again, and what it still finds is ignored', async () => {
    let late;
    const app = build([() => new Promise((resolve) => { late = resolve; }), none]);
    await check(app);
    await pass(2 * MINUTE);
    expect(app.last()).toEqual({ state: 'error', reason: 'check', url: RELEASES });
    late(ready());
    await settle();
    expect(fake.checks).toBe(0);
    await pass(2 * MINUTE);
    expect(app.last()).toEqual({ state: 'up-to-date' });
  });

  it('is given up inside electron-updater too, and an offer that comes after all still counts', async () => {
    const app = build([ready()]);
    fake.finds = 'silence';
    await check(app);
    await pass(2 * MINUTE);
    expect(app.last()).toMatchObject({ state: 'error', reason: 'check' });
    fake.fire('update-available', { version: NEW });
    expect(app.last()).toEqual({ state: 'update-available', version: NEW });
    // The download is under way, so the retry that was waiting is not needed.
    await pass(5 * MINUTE);
    expect(app.asked).toHaveLength(1);
  });

  it('has no hold on a check that has ended', async () => {
    const app = build([ready()]);
    await check(app);
    fake.fire('download-progress', { percent: 1 });
    await pass(3 * MINUTE);
    expect(app.last()).toEqual({ state: 'downloading', percent: 1 });
  });
});

describe('a download that fails', () => {
  const failed = { state: 'error', reason: 'download', url: RELEASES };

  it('is told once, and progress that still comes in does not bring it back', async () => {
    const app = build([ready()]);
    await check(app);
    fake.fire('download-progress', { percent: 10 });
    app.clear();
    fake.fire('error', new Error('sha512 checksum mismatch'));
    fake.failDownload(new Error('sha512 checksum mismatch'));
    fake.fire('download-progress', { percent: 11 });
    fake.fire('update-downloaded', { version: NEW });
    await settle();
    expect(app.statuses()).toEqual([failed]);
  });

  it('is tried again after 5 and 30 minutes, and then only with the regular check', async () => {
    const app = build([ready()]);
    await check(app);
    fake.fire('error', new Error('x'));
    await pass(5 * MINUTE);
    expect(fake.checks).toBe(2);
    fake.fire('error', new Error('x'));
    await pass(29 * MINUTE);
    expect(fake.checks).toBe(2);
    await pass(MINUTE);
    expect(fake.checks).toBe(3);
    fake.fire('error', new Error('x'));
    await pass(5 * 60 * MINUTE);
    expect(fake.checks).toBe(3);
  });

  it('is counted for each version by itself', async () => {
    const app = build([ready(), ready(), ready(), ready(NEWER)]);
    await check(app);
    for (const minutes of [5, 30]) {
      fake.fire('error', new Error('x'));
      await pass(minutes * MINUTE);
    }
    fake.fire('error', new Error('x'));
    await check(app);
    expect(fake.offered.at(-1)).toBe(NEWER);
    fake.fire('error', new Error('x'));
    await pass(5 * MINUTE);
    expect(fake.checks).toBe(5);
  });

  it('can be tried again by hand at once', async () => {
    const app = build([ready()]);
    await check(app);
    fake.fire('error', new Error('x'));
    await downloaded(app);
    expect(app.last()).toEqual({ state: 'downloaded', version: NEW });
  });

  // electron-updater asks for something, and its answer is read by nobody but the watch on it.
  function request() {
    const asked = fake.httpExecutor.createRequest({}, () => {});
    const failedWith = vi.fn();
    asked.on('error', failedWith);
    return { asked, failedWith, response: Object.assign(new EventEmitter(), { destroy: vi.fn() }) };
  }

  it('is one of which nothing arrives for ten minutes: its request is ended and its connections are closed', async () => {
    const app = build([ready()]);
    await check(app);
    const { asked, failedWith } = request();
    await pass(10 * MINUTE - 1);
    expect(app.last()).toEqual({ state: 'update-available', version: NEW });
    await pass(1);
    expect(app.last()).toEqual(failed);
    expect([fake.cancelled, fake.closed]).toEqual([1, 1]);
    expect(asked.abort).toHaveBeenCalledOnce();
    expect(String(failedWith.mock.calls[0][0])).toContain('Nothing came in for 10 minutes');
    await pass(5 * MINUTE);
    expect(fake.checks).toBe(2);
  });

  // electron-updater tells no progress where the answer does not say how long it is.
  it('is none as long as something arrives, also without a word on its progress', async () => {
    const app = build([ready()]);
    await check(app);
    const { asked, response } = request();
    asked.answer(response);
    for (let i = 0; i < 5; i += 1) {
      await pass(9 * MINUTE);
      response.emit('data', Buffer.from('x'));
    }
    await pass(10 * MINUTE - 1);
    expect(app.last()).toEqual({ state: 'update-available', version: NEW });
    await pass(1);
    expect(app.last()).toEqual(failed);
    expect(response.destroy).toHaveBeenCalledOnce();
  });

  it('gets no new time from what arrives when it is over', async () => {
    const app = build([ready()]);
    await check(app);
    const { asked, response } = request();
    asked.answer(response);
    fake.fire('error', new Error('x'));
    response.emit('data', Buffer.from('x'));
    await pass(4 * MINUTE);
    await downloaded(app);
    response.emit('data', Buffer.from('x'));
    await pass(60 * MINUTE);
    expect(app.last()).toEqual({ state: 'downloaded', version: NEW });
  });

  it('is none once it is ready: a later error changes nothing, nor does time', async () => {
    const app = build([ready()]);
    await downloaded(app);
    fake.fire('error', new Error('something else'));
    await pass(60 * MINUTE);
    expect(app.last()).toEqual({ state: 'downloaded', version: NEW });
    expect(app.said.join('\n')).toContain('something else');
  });
});

describe('installing', () => {
  const failed = { state: 'error', reason: 'install', url: RELEASES };

  it('is silent and starts the new version, and notes what it installs before the app quits', async () => {
    const app = build([ready()]);
    await downloaded(app);
    fake.quitAndInstall = vi.fn(() => { expect(app.kept.updateInstalling).toBe(NEW); });
    await app.updater.install();
    expect(fake.quitAndInstall.mock.calls).toEqual([[true, true]]);
    expect(app.last()).toEqual({ state: 'installing', version: NEW });
  });

  it('happens once, however often it is asked for', async () => {
    const app = build([ready()]);
    await downloaded(app);
    await Promise.all([app.updater.install(), app.updater.install()]);
    expect(fake.installs).toEqual([[true, true]]);
  });

  it('is refused while there is nothing to install', async () => {
    const app = build([ready()]);
    await app.updater.install();
    expect(app.updater.state()).toBe('idle');
    await check(app);
    fake.fire('download-progress', { percent: 40 });
    await app.updater.install();
    expect(app.updater.state()).toBe('downloading');
    expect(fake.installs).toEqual([]);
  });

  it('goes on when the note cannot be saved', async () => {
    const app = build([ready()], { saves: false });
    await downloaded(app);
    await app.updater.install();
    expect(fake.installs).toHaveLength(1);
  });

  it('fails with the app open when the installer is gone, and can be had again', async () => {
    const isThere = vi.fn(() => false);
    const app = build([ready()], { isThere });
    await downloaded(app);
    await app.updater.install();
    expect(isThere).toHaveBeenCalledWith('C:/cache/GearScape-Setup.exe');
    expect(app.last()).toEqual(failed);
    expect(fake.installs).toEqual([]);
    expect(app.kept.updateInstalling).toBeNull();
    // Nothing by itself: that would only fail in the same way.
    await pass(5 * 60 * MINUTE);
    expect(fake.checks).toBe(1);
    await check(app);
    expect(app.last()).toEqual({ state: 'update-available', version: NEW });
  });

  it.each([['at once', () => { fake.throwOnInstall = true; }], ['a moment later', () => { fake.quitAndInstall = () => fake.fire('error', new Error('no installer')); }]])('that fails %s is an error of the installation', async (when, prepare) => {
    const app = build([ready()]);
    await downloaded(app);
    prepare();
    await app.updater.install();
    expect(app.last()).toEqual(failed);
  });
});

describe('an installation that failed after the app had quit', () => {
  it('is told when the same version is ready again', async () => {
    const app = build([ready()], { stored: { updateInstalling: NEW } });
    app.updater.start();
    await downloaded(app);
    expect(app.last()).toEqual({ state: 'downloaded', version: NEW, failedBefore: true });
    await check(app);
    expect(app.last()).toEqual({ state: 'downloaded', version: NEW, failedBefore: true, url: RELEASES });
    expect(app.kept.updateInstalling).toBe(NEW);
  });

  it('is not told of another version', async () => {
    const app = build([ready(NEWER)], { stored: { updateInstalling: NEW } });
    app.updater.start();
    await downloaded(app, NEWER);
    expect(app.last()).toEqual({ state: 'downloaded', version: NEWER });
  });

  it.each([[NEW], [NEWER]])('is forgotten once %s runs', async (currentVersion) => {
    const app = build([none], { stored: { updateInstalling: NEW }, currentVersion });
    app.updater.start();
    await settle();
    expect(app.kept.updateInstalling).toBeNull();
  });

  it('writes nothing at a start without such a note, and survives a disk that cannot be written', async () => {
    const without = build();
    without.updater.start();
    await settle();
    expect(without.settings.set).not.toHaveBeenCalled();
    const full = build([none], { stored: { updateInstalling: NEW }, currentVersion: NEW, saves: false });
    full.updater.start();
    await pass(FIRST);
    expect(full.last()).toEqual({ state: 'up-to-date' });
  });
});
