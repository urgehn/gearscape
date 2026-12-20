import { describe, expect, it } from 'vitest';
import { createUpdater } from '../../src/main/updater.js';

// A stand-in for electron-updater's autoUpdater. It models the one behaviour that matters for
// correctness: assigning `channel` has the real v6 SIDE EFFECT of turning allowDowngrade ON (and it
// does NOT touch allowPrerelease). So a test fails unless the implementation forces
// allowDowngrade=false AFTER it has set the channel, not before. allowPrerelease starts TRUE to
// model electron-updater's auto-default when the running build carries a prerelease tag
// (2.4.2-beta.1): a test for the stable channel then only passes if the implementation sets
// allowPrerelease explicitly rather than leaving it at its default.
function fakeAutoUpdater() {
  const handlers = {};
  return {
    _channel: null,
    allowDowngrade: false,
    allowPrerelease: true,
    autoDownload: undefined,
    autoInstallOnAppQuit: undefined,
    checks: 0,
    installs: 0,
    installArgs: null,
    throwOnCheck: false,
    throwOnInstall: false,
    set channel(value) { this._channel = value; this.allowDowngrade = true; },
    get channel() { return this._channel; },
    checkForUpdates() { this.checks += 1; if (this.throwOnCheck) throw new Error('offline'); },
    quitAndInstall(isSilent, isForceRunAfter) {
      this.installs += 1;
      this.installArgs = { isSilent, isForceRunAfter };
      if (this.throwOnInstall) throw new Error('install spawn failed');
    },
    on(event, cb) { (handlers[event] ??= []).push(cb); return this; },
    fire(event, arg) { (handlers[event] ?? []).forEach((cb) => cb(arg)); },
  };
}

const RELEASES = 'https://github.com/urgehn/gearscape/releases';

const build = (over = {}) => {
  const events = [];
  const autoUpdater = over.autoUpdater ?? fakeAutoUpdater();
  const settings = over.settings ?? { get: () => ({ updateChannel: 'beta' }) };
  // Controllable timers: a test fires the scheduled check or the watchdog by hand, and no real
  // handle is left dangling after the test.
  const timers = [];
  let nextId = 1;
  const setTimeoutImpl = (cb) => { const id = nextId; nextId += 1; timers.push({ id, cb }); return id; };
  const clearTimeoutImpl = (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); };
  const fireTimers = () => { timers.splice(0).forEach((t) => t.cb()); };
  const updater = createUpdater({
    autoUpdater,
    settings,
    currentVersion: '2.4.2-beta.1',
    repo: 'urgehn/gearscape',
    emit: (event, payload) => events.push([event, payload]),
    logger: { error() {} },
    setTimeoutImpl,
    clearTimeoutImpl,
    ...over,
  });
  return {
    updater,
    autoUpdater,
    events,
    fireTimers,
    pendingTimers: () => timers.length,
    statuses: () => events.filter(([e]) => e === 'update-status').map(([, p]) => p),
    states: () => events.filter(([e]) => e === 'update-status').map(([, p]) => p.state),
    availables: () => events.filter(([e]) => e === 'update-available').map(([, p]) => p),
  };
};

describe('createUpdater — channel safety', () => {
  it('start() sets the beta channel first, then forces allowDowngrade off and allowPrerelease on', () => {
    const { updater, autoUpdater } = build({ settings: { get: () => ({ updateChannel: 'beta' }) } });
    updater.start();
    expect(autoUpdater.channel).toBe('beta');
    expect(autoUpdater.allowDowngrade).toBe(false); // proves channel was assigned BEFORE this was forced off
    expect(autoUpdater.allowPrerelease).toBe(true);
  });

  it('start() maps a stable setting to the latest channel, with prerelease forced off', () => {
    const { updater, autoUpdater } = build({ settings: { get: () => ({ updateChannel: 'stable' }) } });
    updater.start();
    expect(autoUpdater.channel).toBe('latest');
    expect(autoUpdater.allowDowngrade).toBe(false);
    expect(autoUpdater.allowPrerelease).toBe(false); // proves it was set explicitly, not left at its true default
  });

  it('treats an absent updateChannel as the latest channel', () => {
    const { updater, autoUpdater } = build({ settings: { get: () => ({}) } });
    updater.start();
    expect(autoUpdater.channel).toBe('latest');
    expect(autoUpdater.allowPrerelease).toBe(false);
  });

  it('changing the setting then calling checkNow() uses the new channel with the flags re-forced', () => {
    let channel = 'stable';
    const settings = { get: () => ({ updateChannel: channel }) };
    const { updater, autoUpdater } = build({ settings });
    updater.start();
    expect(autoUpdater.channel).toBe('latest');
    expect(autoUpdater.allowPrerelease).toBe(false);

    channel = 'beta';
    updater.checkNow();
    expect(autoUpdater.channel).toBe('beta');
    expect(autoUpdater.allowDowngrade).toBe(false);
    expect(autoUpdater.allowPrerelease).toBe(true);
  });
});

describe('createUpdater — start()', () => {
  it('turns on autoDownload and autoInstallOnAppQuit', () => {
    const { updater, autoUpdater } = build();
    updater.start();
    expect(autoUpdater.autoDownload).toBe(true);
    expect(autoUpdater.autoInstallOnAppQuit).toBe(true);
  });

  it('never throws when the scheduled check throws (offline), landing in error', () => {
    const { updater, autoUpdater, states, fireTimers } = build({ autoUpdater: Object.assign(fakeAutoUpdater(), { throwOnCheck: true }) });
    expect(() => updater.start()).not.toThrow();
    expect(() => fireTimers()).not.toThrow(); // the scheduled first check runs here and throws inside
    expect(autoUpdater.checks).toBe(1);
    expect(states().at(-1)).toBe('error');
  });
});

describe('createUpdater — the event state machine', () => {
  it('starts idle', () => {
    const { updater } = build();
    expect(updater.state()).toBe('idle');
  });

  it("checking-for-update -> { state: 'checking' }", () => {
    const { updater, autoUpdater, states } = build();
    updater.start();
    autoUpdater.fire('checking-for-update');
    expect(states().at(-1)).toBe('checking');
    expect(updater.state()).toBe('checking');
  });

  it("update-available -> { state: 'update-available', version } and an update-available event { version, url }", () => {
    const { updater, autoUpdater, statuses, availables } = build();
    updater.start();
    autoUpdater.fire('update-available', { version: '2.4.3-beta.1' });
    expect(statuses().at(-1)).toEqual({ state: 'update-available', version: '2.4.3-beta.1' });
    expect(availables()).toEqual([{ version: '2.4.3-beta.1', url: RELEASES }]);
  });

  it("download-progress { percent: 42.7 } -> { state: 'downloading', percent: 42 } (floored)", () => {
    const { updater, autoUpdater, statuses } = build();
    updater.start();
    autoUpdater.fire('download-progress', { percent: 42.7 });
    expect(statuses().at(-1)).toEqual({ state: 'downloading', percent: 42 });
  });

  it("update-downloaded -> { state: 'downloaded', version }", () => {
    const { updater, autoUpdater, statuses } = build();
    updater.start();
    autoUpdater.fire('update-downloaded', { version: '2.4.3-beta.1' });
    expect(statuses().at(-1)).toEqual({ state: 'downloaded', version: '2.4.3-beta.1' });
  });

  it("update-not-available -> { state: 'up-to-date' }", () => {
    const { updater, autoUpdater, states } = build();
    updater.start();
    autoUpdater.fire('update-not-available');
    expect(states().at(-1)).toBe('up-to-date');
  });

  it("error -> { state: 'error', url } pointing at the releases page", () => {
    const { updater, autoUpdater, statuses } = build();
    updater.start();
    autoUpdater.fire('error', new Error('boom'));
    expect(statuses().at(-1)).toEqual({ state: 'error', url: RELEASES });
  });
});

describe('createUpdater — install()', () => {
  it("from 'downloaded', emits { state: 'installing' } then calls quitAndInstall exactly once", () => {
    const { updater, autoUpdater, states } = build();
    updater.start();
    autoUpdater.fire('update-downloaded', { version: '2.4.3-beta.1' }); // -> 'downloaded'
    updater.install();
    expect(states().at(-1)).toBe('installing');
    expect(autoUpdater.installs).toBe(1);
  });

  it('installs silently and relaunches: quitAndInstall(isSilent=true, isForceRunAfter=true)', () => {
    // The update must install without the NSIS assisted-installer wizard (isSilent=true -> /S) and
    // relaunch afterwards (isForceRunAfter=true -> --force-run). electron-updater only honours
    // isForceRunAfter when isSilent is true, so both must be set. This keeps the build oneClick:false
    // for ordinary first installs while making the in-app update hands-off.
    const { updater, autoUpdater } = build();
    updater.start();
    autoUpdater.fire('update-downloaded', { version: '2.4.3-beta.1' });
    updater.install();
    expect(autoUpdater.installArgs).toEqual({ isSilent: true, isForceRunAfter: true });
  });

  it("surfaces a synchronous install failure as { state: 'error' } with the releases link", () => {
    const autoUpdater = fakeAutoUpdater();
    autoUpdater.throwOnInstall = true;
    const { updater, states, statuses } = build({ autoUpdater });
    updater.start();
    autoUpdater.fire('update-downloaded', { version: '2.4.3-beta.1' });
    updater.install();
    expect(states().at(-1)).toBe('error');
    expect(statuses().at(-1)).toEqual({ state: 'error', url: RELEASES });
  });

  it('ignores an install request before an update is downloaded, leaving the state untouched', () => {
    const { updater, autoUpdater, states } = build();
    updater.start(); // 'idle', nothing staged (the scheduled check is not fired)
    updater.install();
    expect(autoUpdater.installs).toBe(0); // never asked to quit with nothing downloaded
    expect(updater.state()).toBe('idle'); // not clobbered to 'installing'
    expect(states()).not.toContain('installing');
  });

  it("ignores an install request while still 'downloading'", () => {
    const { updater, autoUpdater } = build();
    updater.start();
    autoUpdater.fire('download-progress', { percent: 40 }); // -> 'downloading'
    updater.install();
    expect(autoUpdater.installs).toBe(0);
    expect(updater.state()).toBe('downloading');
  });

  it("ignores an install request from 'up-to-date'", () => {
    const { updater, autoUpdater } = build();
    updater.start();
    autoUpdater.fire('update-not-available'); // -> 'up-to-date'
    updater.install();
    expect(autoUpdater.installs).toBe(0);
    expect(updater.state()).toBe('up-to-date');
  });

  it('ignores a second install request once installing, so quitAndInstall is not called twice', () => {
    const { updater, autoUpdater } = build();
    updater.start();
    autoUpdater.fire('update-downloaded', { version: '2.4.3-beta.1' });
    updater.install(); // -> 'installing', quitAndInstall #1
    updater.install(); // state is 'installing', not 'downloaded' -> ignored
    expect(autoUpdater.installs).toBe(1);
  });
});

describe('createUpdater — the watchdog', () => {
  it("checkNow() with no resolving event within watchdogMs -> { state: 'error' }", () => {
    const { updater, autoUpdater, states, fireTimers } = build();
    updater.checkNow();
    expect(states()).toEqual(['checking']); // still waiting on the feed
    expect(autoUpdater.checks).toBe(1);
    fireTimers(); // the watchdog fires
    expect(states().at(-1)).toBe('error');
  });

  it('a resolving event clears the watchdog, so no late error arrives', () => {
    const { updater, autoUpdater, states, fireTimers, pendingTimers } = build();
    updater.checkNow(); // wires events and arms the watchdog on its own, without the periodic schedule
    autoUpdater.fire('update-not-available'); // resolves before the stall
    expect(pendingTimers()).toBe(0);
    fireTimers(); // nothing left to fire
    expect(states().at(-1)).toBe('up-to-date'); // no trailing 'error'
  });
});

describe('createUpdater — checkNow() leaves an in-flight update alone', () => {
  it('starts no new check while an update is downloaded and waiting to restart (no network re-check, no clobber to checking)', () => {
    const { updater, autoUpdater, states } = build();
    updater.start();
    autoUpdater.fire('update-downloaded', { version: '2.4.3-beta.1' }); // -> 'downloaded', the "Restart to update" prompt
    expect(updater.state()).toBe('downloaded');
    const checksBefore = autoUpdater.checks;

    updater.checkNow(); // the 6-hourly timer or the Settings button would call this

    expect(updater.state()).toBe('downloaded'); // the ready-to-restart prompt stands
    expect(autoUpdater.checks).toBe(checksBefore); // no re-check was started
    expect(states()).not.toContain('checking'); // and 'checking' never overwrote 'downloaded'
  });

  it('re-announces the downloaded offer on a guarded check, so a manual "Check for updates" that optimistically showed "checking" re-syncs to "Restart to update"', () => {
    // The Settings button sets the renderer to 'checking' the instant it is pressed. If the main
    // process is already 'downloaded', checkNow() must re-emit that state WITH the version, so the
    // renderer rebuilds the "Restart to update" offer — otherwise its banner is stuck on "Checking…"
    // forever, because the guard starts no new check and so no later status ever arrives.
    const { updater, autoUpdater, statuses } = build();
    updater.start();
    autoUpdater.fire('update-available', { version: '2.4.3-beta.1' }); // the renderer learns version + url
    autoUpdater.fire('update-downloaded', { version: '2.4.3-beta.1' }); // -> 'downloaded'
    const before = statuses().length;

    updater.checkNow();

    expect(statuses().slice(before)).toEqual([{ state: 'downloaded', version: '2.4.3-beta.1', url: RELEASES }]);
    expect(autoUpdater.checks).toBe(0); // still no network re-check
  });

  it('still checks normally from idle and again from up-to-date', () => {
    const { updater, autoUpdater, states } = build();
    updater.checkNow(); // from idle
    expect(autoUpdater.checks).toBe(1);
    expect(states().at(-1)).toBe('checking');

    autoUpdater.fire('update-not-available'); // -> 'up-to-date'
    expect(updater.state()).toBe('up-to-date');

    updater.checkNow(); // from up-to-date: not in flight, so it runs
    expect(autoUpdater.checks).toBe(2);
    expect(states().at(-1)).toBe('checking');
  });
});
