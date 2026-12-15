import { describe, expect, it, vi } from 'vitest';
import { createAutoUpdate, feedUrlFor } from '../../src/main/autoUpdate.js';

// A stand-in for Electron's autoUpdater: records the feed URL and the calls, and lets a test fire
// the events the real one emits.
function fakeAutoUpdater() {
  const handlers = {};
  return {
    feedUrl: null,
    checks: 0,
    installs: 0,
    throwOnCheck: false,
    setFeedURL(value) { this.feedUrl = typeof value === 'string' ? value : value?.url ?? null; },
    checkForUpdates() { this.checks += 1; if (this.throwOnCheck) throw new Error('no feed'); },
    quitAndInstall() { this.installs += 1; },
    on(event, cb) { (handlers[event] ??= []).push(cb); return this; },
    fire(event, ...args) { (handlers[event] ?? []).forEach((cb) => cb(...args)); },
  };
}

const build = (over = {}) => {
  const events = [];
  const autoUpdater = over.autoUpdater ?? fakeAutoUpdater();
  // Controllable watchdog timer: no real timers, so a test can fire the stall by hand and no 2-minute
  // handle is left dangling after the test.
  const timers = [];
  let nextId = 1;
  const setTimeoutImpl = (cb) => { const id = nextId; nextId += 1; timers.push({ id, cb }); return id; };
  const clearTimeoutImpl = (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); };
  const fireTimers = () => { timers.splice(0).forEach((t) => t.cb()); };
  const engine = createAutoUpdate({
    autoUpdater,
    currentVersion: '2.3.0',
    repo: 'urgehn/gearscape',
    platform: 'win32',
    arch: 'x64',
    emit: (event, payload) => events.push([event, payload]),
    logger: { error() {} },
    setTimeoutImpl,
    clearTimeoutImpl,
    ...over,
  });
  return {
    engine,
    autoUpdater,
    events,
    fireTimers,
    pendingTimers: () => timers.length,
    statuses: () => events.filter(([e]) => e === 'update-status').map(([, p]) => p.state),
  };
};

describe('feedUrlFor', () => {
  it('builds the update.electronjs.org feed from the repo, platform-arch and version', () => {
    expect(feedUrlFor('urgehn/gearscape', 'win32', 'x64', '2.3.0')).toBe('https://update.electronjs.org/urgehn/gearscape/win32-x64/2.3.0');
  });
});

describe('createAutoUpdate', () => {
  it('arm sets the feed URL', () => {
    const { engine, autoUpdater } = build();
    engine.arm();
    expect(autoUpdater.feedUrl).toBe('https://update.electronjs.org/urgehn/gearscape/win32-x64/2.3.0');
  });

  it('install asks the player is downloading, then checks for an update', () => {
    const { engine, autoUpdater, statuses } = build();
    engine.arm();
    engine.install();
    expect(statuses()).toEqual(['downloading']);
    expect(autoUpdater.checks).toBe(1);
  });

  it('installs and relaunches once the update has downloaded after a request', () => {
    const { engine, autoUpdater } = build();
    engine.arm();
    engine.install();
    expect(autoUpdater.installs).toBe(0);
    autoUpdater.fire('update-downloaded', {}, 'notes', 'v2.4.0');
    expect(autoUpdater.installs).toBe(1);
  });

  it('does not relaunch on a download that no request asked for; it reports ready', () => {
    const { engine, autoUpdater, statuses } = build();
    engine.arm();
    autoUpdater.fire('update-downloaded', {}, 'notes', 'v2.4.0');
    expect(autoUpdater.installs).toBe(0);
    expect(statuses()).toEqual(['ready']);
  });

  it('reports an error when the updater errors', () => {
    const { engine, autoUpdater, statuses } = build();
    engine.arm();
    autoUpdater.fire('error', new Error('boom'));
    expect(statuses()).toEqual(['error']);
  });

  it('reports an error when a requested check finds nothing or throws', () => {
    const a = build();
    a.engine.arm();
    a.engine.install();
    a.autoUpdater.fire('update-not-available');
    expect(a.statuses()).toEqual(['downloading', 'error']);

    const b = build({ autoUpdater: Object.assign(fakeAutoUpdater(), { throwOnCheck: true }) });
    b.engine.arm();
    b.engine.install();
    expect(b.statuses()).toEqual(['downloading', 'error']);
  });

  it('reports no update (not an error) when a check nobody requested finds nothing', () => {
    const { engine, autoUpdater, statuses } = build();
    engine.arm();
    autoUpdater.fire('update-not-available');
    expect(statuses()).toEqual(['none']);
  });

  it('never throws to the caller from install', () => {
    const { engine } = build({ autoUpdater: Object.assign(fakeAutoUpdater(), { throwOnCheck: true }) });
    engine.arm();
    expect(() => engine.install()).not.toThrow();
  });

  it('installs at once if the update was already downloaded before the request', () => {
    const { engine, autoUpdater } = build();
    engine.arm();
    autoUpdater.fire('update-downloaded', {}, 'notes', 'v2.4.0'); // ready, not requested
    engine.install();
    expect(autoUpdater.installs).toBe(1);
    expect(autoUpdater.checks).toBe(0); // no need to check again
  });

  it('falls back to error if a requested check neither succeeds nor errors in time', () => {
    const { engine, statuses, fireTimers } = build();
    engine.arm();
    engine.install();
    expect(statuses()).toEqual(['downloading']); // still waiting, no stall yet
    fireTimers(); // the watchdog fires
    expect(statuses()).toEqual(['downloading', 'error']);
  });

  it('a resolving event clears the watchdog, so no late error arrives', () => {
    const { engine, autoUpdater, statuses, fireTimers, pendingTimers } = build();
    engine.arm();
    engine.install();
    autoUpdater.fire('update-downloaded', {}, 'notes', 'v2.4.0'); // resolves before the stall
    expect(pendingTimers()).toBe(0);
    fireTimers(); // nothing left to fire
    expect(statuses()).toEqual(['downloading']); // no trailing 'error'
    expect(autoUpdater.installs).toBe(1);
  });
});
