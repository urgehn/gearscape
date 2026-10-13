import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHANNELS, EVENTS } from '../src/main/ipc.js';

// The preload runs inside Electron. Here electron is replaced by a fake that
// records what the preload exposes and lets a test play the main process.
const electron = vi.hoisted(() => {
  const exposed = {};
  const listeners = new Map(); // channel -> Set of listeners
  return {
    exposed,
    listeners,
    // Delivers a message the way Electron does: the IPC event first, then the payload.
    deliver(channel, payload) {
      for (const listener of [...(listeners.get(channel) ?? [])]) listener({ sender: 'ipc event' }, payload);
    },
    contextBridge: {
      exposeInMainWorld(key, api) {
        exposed[key] = api;
      },
    },
    ipcRenderer: {
      invoke: vi.fn(async (channel) => `answer to ${channel}`),
      send: vi.fn(),
      on: vi.fn((channel, listener) => {
        if (!listeners.has(channel)) listeners.set(channel, new Set());
        listeners.get(channel).add(listener);
      }),
      removeListener: vi.fn((channel, listener) => {
        listeners.get(channel)?.delete(listener);
      }),
    },
  };
});

vi.mock('electron', () => ({ contextBridge: electron.contextBridge, ipcRenderer: electron.ipcRenderer }));

await import('../src/preload.js');
const api = electron.exposed.gearscape;

beforeEach(() => {
  electron.ipcRenderer.invoke.mockClear();
  electron.ipcRenderer.send.mockClear();
  electron.listeners.clear();
});

describe('window.gearscape', () => {
  it('is the only thing the preload exposes', () => {
    expect(Object.keys(electron.exposed)).toEqual(['gearscape']);
  });

  it('has exactly the calls of the contract, plus ready for the smoke check', () => {
    const shape = Object.fromEntries(
      Object.entries(api).map(([key, value]) => [key, typeof value === 'function' ? 'function' : Object.keys(value).sort()]),
    );

    expect(shape).toEqual({
      accounts: ['add', 'list', 'select', 'state'],
      account: ['get', 'setManual'],
      sync: ['refresh'],
      data: ['refresh', 'status'],
      bank: ['get'],
      settings: ['get', 'set'],
      openExternal: 'function',
      on: 'function',
      ready: 'function',
    });
    for (const group of [api.accounts, api.account, api.sync, api.data, api.bank, api.settings]) {
      for (const call of Object.values(group)) expect(call).toBeTypeOf('function');
    }
  });

  it.each([
    ['accounts.list', () => api.accounts.list('stray'), CHANNELS.accountsList],
    ['accounts.state', () => api.accounts.state('stray'), CHANNELS.accountsState],
    ['account.get', () => api.account.get('stray'), CHANNELS.accountGet],
    ['sync.refresh', () => api.sync.refresh('stray'), CHANNELS.syncRefresh],
    ['data.status', () => api.data.status('stray'), CHANNELS.dataStatus],
    ['data.refresh', () => api.data.refresh('stray'), CHANNELS.dataRefresh],
    ['bank.get', () => api.bank.get('stray'), CHANNELS.bankGet],
    ['settings.get', () => api.settings.get('stray'), CHANNELS.settingsGet],
  ])('%s invokes its channel without arguments', async (_name, call, channel) => {
    expect(await call()).toBe(`answer to ${channel}`);
    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([[channel]]);
  });

  it.each([
    ['accounts.select', (...args) => api.accounts.select(...args), CHANNELS.accountsSelect, 'rsn:iron tester'],
    ['accounts.select', (...args) => api.accounts.select(...args), CHANNELS.accountsSelect, null],
    ['accounts.add', (...args) => api.accounts.add(...args), CHANNELS.accountsAdd, 'Iron Tester'],
    ['account.setManual', (...args) => api.account.setManual(...args), CHANNELS.accountSetManual, { owned: [4151] }],
    ['settings.set', (...args) => api.settings.set(...args), CHANNELS.settingsSet, { assumePotions: false }],
    ['openExternal', (...args) => api.openExternal(...args), CHANNELS.openExternal, 'https://runelite.net/'],
  ])('%s invokes its channel with its one argument (%#)', async (_name, call, channel, argument) => {
    expect(await call(argument, 'stray')).toBe(`answer to ${channel}`);
    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([[channel, argument]]);
  });

  it('ready tells the main process the first render is done', () => {
    api.ready();

    expect(electron.ipcRenderer.send.mock.calls).toEqual([['gs:ready']]);
  });
});

describe('window.gearscape.on', () => {
  it.each([
    ['account-changed', EVENTS.accountChanged, { activeId: 'rsn:iron tester' }],
    ['sync-status', EVENTS.syncStatus, { activeId: null, mode: 'auto' }],
    ['data-status', EVENTS.dataStatus, [{ name: 'prices', fetchedAt: null, ttlMs: 300000, error: null }]],
  ])('%s hands the callback the payload and nothing else', (event, channel, payload) => {
    const callback = vi.fn();

    api.on(event, callback);
    electron.deliver(channel, payload);

    // The IPC event object carries the sender, which a page must never get hold of.
    expect(callback.mock.calls).toEqual([[payload]]);
  });

  it('returns a function that ends the subscription', () => {
    const callback = vi.fn();

    const unsubscribe = api.on('sync-status', callback);
    electron.deliver(EVENTS.syncStatus, 1);
    unsubscribe();
    electron.deliver(EVENTS.syncStatus, 2);

    expect(callback.mock.calls).toEqual([[1]]);
    expect(electron.listeners.get(EVENTS.syncStatus).size).toBe(0);
  });

  it('keeps subscriptions apart', () => {
    const first = vi.fn();
    const second = vi.fn();

    const unsubscribeFirst = api.on('data-status', first);
    api.on('data-status', second);
    unsubscribeFirst();
    electron.deliver(EVENTS.dataStatus, 'status');
    electron.deliver(EVENTS.syncStatus, 'not for these');

    expect(first).not.toHaveBeenCalled();
    expect(second.mock.calls).toEqual([['status']]);
  });

  it.each([['engines-ready'], [EVENTS.syncStatus], [CHANNELS.accountsList], ['gs:ready'], [undefined]])(
    'throws for %j, which is not an event, and listens to nothing',
    (event) => {
      expect(() => api.on(event, () => {})).toThrow(TypeError);
      expect(() => api.on(event, () => {})).toThrow('unknown event');
      expect(electron.listeners.size).toBe(0);
    },
  );

  it('throws when the callback is not a function', () => {
    expect(() => api.on('sync-status', 'callback')).toThrow(TypeError);
    expect(() => api.on('sync-status', 'callback')).toThrow('callback must be a function');
    expect(electron.listeners.size).toBe(0);
  });
});
