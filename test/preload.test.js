import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHANNELS, EVENTS } from '../src/main/ipc.js';
import { SMOKE_STEP_CHANNEL } from '../src/main/smoke.js';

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

  it('preload: the shape of window.gearscape', () => {
    const kind = (value) => (typeof value === 'object' ? Object.keys(value).sort() : typeof value);
    const shape = Object.fromEntries(Object.entries(api).map(([key, value]) => [key, kind(value)]));

    expect(shape).toEqual({
      accounts: ['add', 'hide', 'list', 'remove', 'select', 'show', 'state'],
      account: ['get', 'setFocus', 'setManual', 'setQuest', 'setUnlock'],
      sync: ['refresh'],
      data: ['refresh', 'status'],
      bank: ['get'],
      bosses: ['list'],
      setup: ['choose', 'copy', 'get'],
      slayer: ['choose', 'get'],
      skilling: ['get', 'list'],
      upgrades: ['get'],
      travel: ['get'],
      progress: ['combat', 'diaries', 'focus', 'goal', 'next', 'quests'],
      playstyle: ['clear', 'decide', 'get', 'setDoing', 'setFavourites', 'setPreferences', 'undecide'],
      settings: ['get', 'set'],
      license: ['activate', 'get', 'override'],
      geTrading: ['finish', 'get', 'item', 'record', 'remove', 'reopen', 'search', 'series', 'start', 'takeBack', 'testAlert', 'trades', 'unwatch', 'watch'],
      portfolio: ['count', 'get', 'item', 'mark', 'ownSave', 'record', 'remove'],
      market: ['answer', 'get', 'record', 'undo'],
      checkFile: ['save'],
      openExternal: 'function',
      update: ['check', 'install'],
      on: 'function',
      ready: 'function',
      smoke: 'boolean',
      smokeStep: 'function',
    });
    for (const group of [api.accounts, api.account, api.sync, api.data, api.bank, api.bosses, api.setup, api.slayer, api.skilling, api.upgrades, api.travel, api.progress, api.playstyle, api.settings, api.license, api.update, api.geTrading, api.portfolio, api.market, api.checkFile]) {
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
    ['bosses.list', () => api.bosses.list('stray'), CHANNELS.bossesList],
    ['slayer.get', () => api.slayer.get('stray'), CHANNELS.slayerGet],
    ['skilling.list', () => api.skilling.list('stray'), CHANNELS.skillingList],
    ['upgrades.get', () => api.upgrades.get('stray'), CHANNELS.upgradesGet],
    ['geTrading.get', () => api.geTrading.get('stray'), CHANNELS.tradingGet],
    ['geTrading.testAlert', () => api.geTrading.testAlert('stray'), CHANNELS.tradingTestAlert],
    ['portfolio.get', () => api.portfolio.get('stray'), CHANNELS.portfolioGet],
    ['market.get', () => api.market.get('stray'), CHANNELS.marketGet],
    ['progress.next', () => api.progress.next('stray'), CHANNELS.progressNext],
    ['progress.focus', () => api.progress.focus('stray'), CHANNELS.progressFocus],
    ['progress.quests', () => api.progress.quests('stray'), CHANNELS.progressQuests],
    ['progress.diaries', () => api.progress.diaries('stray'), CHANNELS.progressDiaries],
    ['progress.combat', () => api.progress.combat('stray'), CHANNELS.progressCombat],
    ['settings.get', () => api.settings.get('stray'), CHANNELS.settingsGet],
    ['license.get', () => api.license.get('stray'), CHANNELS.licenseGet],
    ['update.check', () => api.update.check('stray'), CHANNELS.updateCheck],
    ['update.install', () => api.update.install('stray'), CHANNELS.updateInstall],
  ])('%s invokes its channel without arguments', async (_name, call, channel) => {
    expect(await call()).toBe(`answer to ${channel}`);
    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([[channel]]);
  });

  it.each([
    ['accounts.select', (...args) => api.accounts.select(...args), CHANNELS.accountsSelect, 'rsn:iron tester'],
    ['accounts.select', (...args) => api.accounts.select(...args), CHANNELS.accountsSelect, null],
    ['accounts.add', (...args) => api.accounts.add(...args), CHANNELS.accountsAdd, 'Iron Tester'],
    ['accounts.hide', (...args) => api.accounts.hide(...args), CHANNELS.accountsHide, 'rsn:iron tester'],
    ['accounts.hide', (...args) => api.accounts.hide(...args), CHANNELS.accountsHide, ['rsn:iron tester', '-1234567890123456789']],
    ['accounts.show', (...args) => api.accounts.show(...args), CHANNELS.accountsShow, 'rsn:iron tester'],
    ['accounts.show', (...args) => api.accounts.show(...args), CHANNELS.accountsShow, ['rsn:iron tester', '-1234567890123456789']],
    ['accounts.remove', (...args) => api.accounts.remove(...args), CHANNELS.accountsRemove, 'rsn:iron tester'],
    ['settings.set', (...args) => api.settings.set(...args), CHANNELS.settingsSet, { assumePotions: false }],
    ['license.activate', (...args) => api.license.activate(...args), CHANNELS.licenseActivate, 'KEY-1'],
    ['license.override', (...args) => api.license.override(...args), CHANNELS.licenseOverride, 'passphrase'],
    ['openExternal', (...args) => api.openExternal(...args), CHANNELS.openExternal, 'https://runelite.net/'],
    ['geTrading.series', (...args) => api.geTrading.series(...args), CHANNELS.tradingSeries, { id: 4151, lookback: '24h' }],
    ['geTrading.watch', (...args) => api.geTrading.watch(...args), CHANNELS.tradingWatch, { itemId: 4151 }],
    ['geTrading.unwatch', (...args) => api.geTrading.unwatch(...args), CHANNELS.tradingUnwatch, { itemId: 4151 }],
    ['geTrading.item', (...args) => api.geTrading.item(...args), CHANNELS.tradingItem, { itemId: 4151 }],
    ['geTrading.search', (...args) => api.geTrading.search(...args), CHANNELS.tradingSearch, 'whip'],
    ['geTrading.trades', (...args) => api.geTrading.trades(...args), CHANNELS.tradingTrades, { itemId: 4151 }],
    ['geTrading.start', (...args) => api.geTrading.start(...args), CHANNELS.tradingStart, { accountId: 'a', itemId: 4151, plan: null }],
    ['geTrading.record', (...args) => api.geTrading.record(...args), CHANNELS.tradingRecord, { accountId: 'a', tradeId: 't1', side: 'buy', quantity: 1, price: 1 }],
    ['geTrading.takeBack', (...args) => api.geTrading.takeBack(...args), CHANNELS.tradingTakeBack, { accountId: 'a', tradeId: 't1', fillId: 'f1' }],
    ['geTrading.finish', (...args) => api.geTrading.finish(...args), CHANNELS.tradingFinish, { accountId: 'a', tradeId: 't1' }],
    ['geTrading.reopen', (...args) => api.geTrading.reopen(...args), CHANNELS.tradingReopen, { accountId: 'a', tradeId: 't1' }],
    ['geTrading.remove', (...args) => api.geTrading.remove(...args), CHANNELS.tradingRemove, { accountId: 'a', tradeId: 't1' }],
    ['portfolio.item', (...args) => api.portfolio.item(...args), CHANNELS.portfolioItem, { key: 'abyssal whip' }],
    ['portfolio.ownSave', (...args) => api.portfolio.ownSave(...args), CHANNELS.portfolioOwnSave, { accountId: 'a' }],
    ['portfolio.record', (...args) => api.portfolio.record(...args), CHANNELS.portfolioRecord, { accountId: 'a', side: 'buy', itemId: 4151, quantity: 1, price: 1, day: null }],
    ['portfolio.remove', (...args) => api.portfolio.remove(...args), CHANNELS.portfolioRemove, { accountId: 'a', id: 'e1' }],
    ['portfolio.count', (...args) => api.portfolio.count(...args), CHANNELS.portfolioCount, { accountId: 'a', id: 'e1', counted: 'no' }],
    ['portfolio.mark', (...args) => api.portfolio.mark(...args), CHANNELS.portfolioMark, { accountId: 'a', itemId: 4151, keep: true }],
    ['market.answer', (...args) => api.market.answer(...args), CHANNELS.marketAnswer, { accountId: 'a', market: 'main', when: 'since' }],
    ['market.undo', (...args) => api.market.undo(...args), CHANNELS.marketUndo, { accountId: 'a', eventId: 'n1' }],
    ['market.record', (...args) => api.market.record(...args), CHANNELS.marketRecord, { accountId: 'a', recordId: 'o1', market: null }],
    ['checkFile.save', (...args) => api.checkFile.save(...args), CHANNELS.checkFileSave, { from: 1, to: 2 }],
  ])('%s invokes its channel with its one argument (%#)', async (_name, call, channel, argument) => {
    expect(await call(argument, 'stray')).toBe(`answer to ${channel}`);
    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([[channel, argument]]);
  });

  it('bosses.list sends no argument', async () => {
    await api.bosses.list({ state: 'ready' }, 'stray');

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([[CHANNELS.bossesList]]);
  });

  // The handler takes one argument, so the preload packs the three of setup.get into one object.
  it('setup.get packs its arguments', async () => {
    expect(await api.setup.get('boss:vorkath')).toBe(`answer to ${CHANNELS.setupGet}`);
    await api.setup.get('boss:vorkath', 'Vorkath/Strategies#g1', { onTask: true });

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [CHANNELS.setupGet, { activityId: 'boss:vorkath', variantId: null, onTask: false, monster: null }],
      [CHANNELS.setupGet, { activityId: 'boss:vorkath', variantId: 'Vorkath/Strategies#g1', onTask: true, monster: null }],
    ]);
  });

  it('preload: setup.get packs a monster', async () => {
    await api.setup.get('slayer:lizards', null, { monster: 'Desert Lizard' }, 'stray');
    await api.setup.get('slayer:lizards', 'Slayer training#g0', { monster: 'Desert Lizard', onTask: true });

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [CHANNELS.setupGet, { activityId: 'slayer:lizards', variantId: null, onTask: false, monster: 'Desert Lizard' }],
      [CHANNELS.setupGet, { activityId: 'slayer:lizards', variantId: 'Slayer training#g0', onTask: true, monster: 'Desert Lizard' }],
    ]);
  });

  it.each([
    ['no options', undefined],
    ['null', null],
    ['options without a monster', { onTask: true }],
    ['a monster that is null', { monster: null }],
    ['a monster that is a number', { monster: 7 }],
    ['a monster that is an object', { monster: { page: 'Desert Lizard' } }],
  ])('setup.get sends no monster for %s', async (_what, options) => {
    await api.setup.get('slayer:lizards', null, options);

    expect(electron.ipcRenderer.invoke.mock.calls[0][1].monster).toBeNull();
  });

  it.each([
    ['no options', undefined],
    ['null', null],
    ['options without the switch', {}],
    ['a switch that is a text', { onTask: 'true' }],
    ['a switch that is a number', { onTask: 1 }],
    ['a switch that is off', { onTask: false }],
  ])('setup.get sends onTask false for %s', async (_what, options) => {
    await api.setup.get('boss:zulrah', undefined, options, 'stray');

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [CHANNELS.setupGet, { activityId: 'boss:zulrah', variantId: null, onTask: false, monster: null }],
    ]);
  });

  // What is stored for an account names the account the view was drawn for; the main process
  // checks it against the active one.
  it('preload: account.setManual and setup.choose pack the account id', async () => {
    const id = '-1234567890123456789';

    expect(await api.account.setManual({ unusable: [4151] }, id, 'stray')).toBe(`answer to ${CHANNELS.accountSetManual}`);
    expect(await api.setup.choose('boss:vorkath', 'Vorkath/Strategies#g1', id, 'stray')).toBe(`answer to ${CHANNELS.setupChoose}`);

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [CHANNELS.accountSetManual, { accountId: id, patch: { unusable: [4151] } }],
      [CHANNELS.setupChoose, { accountId: id, activityId: 'boss:vorkath', variantId: 'Vorkath/Strategies#g1' }],
    ]);
  });

  it('preload: setup.copy sends the text alone', async () => {
    expect(await api.setup.copy('banktags,1,x', 'stray')).toBe(`answer to ${CHANNELS.setupCopy}`);
    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([[CHANNELS.setupCopy, 'banktags,1,x']]);
  });

  it('account.setManual and setup.choose send no account id of their own making', async () => {
    await api.account.setManual({ unusable: [] });
    await api.setup.choose('boss:vorkath', 'Vorkath/Strategies#g1');
    await api.slayer.choose('boss:vorkath');

    // Left out by the page, it is left out here: the main process refuses the call.
    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [CHANNELS.accountSetManual, { accountId: undefined, patch: { unusable: [] } }],
      [CHANNELS.setupChoose, { accountId: undefined, activityId: 'boss:vorkath', variantId: 'Vorkath/Strategies#g1' }],
      [CHANNELS.slayerChoose, { accountId: undefined, choice: 'boss:vorkath' }],
    ]);
  });

  // Which setup of the task is shown is stored for the account the Slayer view was drawn for.
  it('preload: slayer.choose packs the choice and the account id', async () => {
    const id = '-1234567890123456789';

    expect(await api.slayer.choose('boss:vorkath', id, 'stray')).toBe(`answer to ${CHANNELS.slayerChoose}`);
    await api.slayer.choose('generic', id);

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [CHANNELS.slayerChoose, { accountId: id, choice: 'boss:vorkath' }],
      [CHANNELS.slayerChoose, { accountId: id, choice: 'generic' }],
    ]);
  });

  // Getting there (plan 5.1): the way to a boss or a Slayer task, and "I have this".
  it('preload: travel.get and account.setUnlock invoke their channels', async () => {
    const id = '-1234567890123456789';

    expect(await api.travel.get('boss:vorkath')).toBe(`answer to ${CHANNELS.travelGet}`);
    await api.travel.get('slayer:lizards', { monster: 'Grimy Lizard' }, 'stray');
    expect(await api.account.setUnlock('travel:poh:portal@barrows', true, id, 'stray')).toBe(`answer to ${CHANNELS.accountSetUnlock}`);
    await api.account.setUnlock('travel:poh:portal@barrows', null, id);

    // One argument each: the options hold the monster alone, and the mark names its account.
    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [CHANNELS.travelGet, { activityId: 'boss:vorkath', options: {} }],
      [CHANNELS.travelGet, { activityId: 'slayer:lizards', options: { monster: 'Grimy Lizard' } }],
      [CHANNELS.accountSetUnlock, { accountId: id, id: 'travel:poh:portal@barrows', have: true }],
      [CHANNELS.accountSetUnlock, { accountId: id, id: 'travel:poh:portal@barrows', have: null }],
    ]);
  });

  it.each([
    ['no options', undefined],
    ['null', null],
    ['options without a monster', { onTask: true }],
    ['a monster that is null', { monster: null }],
    ['a monster that is a number', { monster: 7 }],
    ['a monster that is an object', { monster: { page: 'Grimy Lizard' } }],
  ])('travel.get sends no monster for %s', async (_what, options) => {
    await api.travel.get('slayer:lizards', options);

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([[CHANNELS.travelGet, { activityId: 'slayer:lizards', options: {} }]]);
  });

  it('account.setUnlock sends no account id of its own making, and the mark as the page gave it', async () => {
    await api.account.setUnlock('travel:poh:jewellery-box', true);
    await api.account.setUnlock('travel:poh:jewellery-box', 'yes', 'rsn:iron tester');

    // The main process refuses both.
    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [CHANNELS.accountSetUnlock, { accountId: undefined, id: 'travel:poh:jewellery-box', have: true }],
      [CHANNELS.accountSetUnlock, { accountId: 'rsn:iron tester', id: 'travel:poh:jewellery-box', have: 'yes' }],
    ]);
  });

  it('preload: skilling.get packs the key of the skill', async () => {
    expect(await api.skilling.get('mining', 'stray')).toBe(`answer to ${CHANNELS.skillingGet}`);

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([[CHANNELS.skillingGet, { skill: 'mining' }]]);
  });

  // Progress (the stage 3b part 1 plan, D21, 5.9): the page of one goal, and a quest's state set by
  // hand for the account the view was drawn for.
  it('preload: progress and account.setQuest forward one argument each', async () => {
    const id = '-1234567890123456789';

    expect(await api.progress.goal('quest:cook-s-assistant', 'stray')).toBe(`answer to ${CHANNELS.progressGoal}`);
    await api.progress.goal('slayer:current');
    expect(await api.account.setQuest("Cook's Assistant", 'FINISHED', id, 'stray')).toBe(`answer to ${CHANNELS.accountSetQuest}`);
    await api.account.setQuest("Cook's Assistant", null, id);
    // Left out by the page, the account id is left out here, and the state as the page gave it: the
    // main process refuses both.
    await api.account.setQuest('Dragon Slayer II', 'IN_PROGRESS');
    await api.account.setQuest('Dragon Slayer II', 'done', id);

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [CHANNELS.progressGoal, { goalId: 'quest:cook-s-assistant' }],
      [CHANNELS.progressGoal, { goalId: 'slayer:current' }],
      [CHANNELS.accountSetQuest, { accountId: id, name: "Cook's Assistant", state: 'FINISHED' }],
      [CHANNELS.accountSetQuest, { accountId: id, name: "Cook's Assistant", state: null }],
      [CHANNELS.accountSetQuest, { accountId: undefined, name: 'Dragon Slayer II', state: 'IN_PROGRESS' }],
      [CHANNELS.accountSetQuest, { accountId: id, name: 'Dragon Slayer II', state: 'done' }],
    ]);
  });

  it('preload: account.setFocus packs the target and the account id into one object', async () => {
    const id = '-1234567890123456789';
    const target = { kind: 'boss', key: 'vorkath' };

    expect(await api.account.setFocus(target, id, 'stray')).toBe(`answer to ${CHANNELS.accountSetFocus}`);
    await api.account.setFocus(null, id);

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [CHANNELS.accountSetFocus, { accountId: id, target }],
      [CHANNELS.accountSetFocus, { accountId: id, target: null }],
    ]);
  });

  it('ready tells the main process the first render is done', () => {
    api.ready();

    expect(electron.ipcRenderer.send.mock.calls).toEqual([['gs:ready']]);
  });

  // The two task changes of a seeded smoke run (plan D37). Outside such a run the main process
  // has no handler for the channel, and nothing calls it.
  it("preload: smokeStep invokes the step channel with the step's name", async () => {
    expect(await api.smokeStep('new-task', 'stray')).toBe(`answer to ${SMOKE_STEP_CHANNEL}`);
    await api.smokeStep('new-task-quiet');

    expect(electron.ipcRenderer.invoke.mock.calls).toEqual([
      [SMOKE_STEP_CHANNEL, 'new-task'],
      [SMOKE_STEP_CHANNEL, 'new-task-quiet'],
    ]);
    expect(electron.ipcRenderer.send).not.toHaveBeenCalled();
  });
});

describe('window.gearscape.on', () => {
  it.each([
    ['account-changed', EVENTS.accountChanged, { activeId: 'rsn:iron tester' }],
    ['sync-status', EVENTS.syncStatus, { activeId: null, mode: 'auto' }],
    ['data-status', EVENTS.dataStatus, [{ name: 'prices', fetchedAt: null, ttlMs: 300000, error: null }]],
    ['portfolio-checked', EVENTS.portfolioChecked, { accountId: 'rsn:iron tester' }],
    ['portfolio-open', EVENTS.portfolioOpen, {}],
    ['market-changed', EVENTS.marketChanged, { accountId: 'rsn:iron tester', isNewMarket: true }],
  ])('%s hands the callback the payload and nothing else', (event, channel, payload) => {
    const callback = vi.fn();

    api.on(event, callback);
    electron.deliver(channel, payload);

    // The IPC event object carries the sender, which a page must never get hold of.
    expect(callback.mock.calls).toEqual([[payload]]);
  });

  it('preload: on() accepts slayer-task-changed', () => {
    const callback = vi.fn();
    const payload = {
      accountId: 'rsn:iron tester',
      kind: 'new',
      task: { name: 'Blue Dragons', amount: 120 },
      previous: { name: 'Trolls' },
      canLag: false,
      open: true,
      reasons: [{ code: 'SLAYER_TASK_CHANGED', params: { task: 'Blue Dragons', amount: 120 }, provenance: 'ACCOUNT', severity: 'info' }],
    };

    const unsubscribe = api.on('slayer-task-changed', callback);
    electron.deliver(EVENTS.slayerTaskChanged, payload);
    // Another event is not this one.
    electron.deliver(EVENTS.accountChanged, { activeId: 'rsn:iron tester' });

    expect(EVENTS.slayerTaskChanged).toBe('gs:event:slayer-task-changed');
    expect(callback.mock.calls).toEqual([[payload]]);
    unsubscribe();
    electron.deliver(EVENTS.slayerTaskChanged, payload);
    expect(callback).toHaveBeenCalledTimes(1);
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

// Last, because each test here loads the preload again and so replaces what it exposed.
describe('window.gearscape.smoke', () => {
  async function exposedWith({ argv = [], env = {} }) {
    const before = { argv: process.argv, smoke: process.env.GEARSCAPE_SMOKE };
    process.argv = ['electron.exe', ...argv];
    delete process.env.GEARSCAPE_SMOKE;
    Object.assign(process.env, env);
    vi.resetModules();
    try {
      await import('../src/preload.js');
    } finally {
      process.argv = before.argv;
      delete process.env.GEARSCAPE_SMOKE;
      if (before.smoke !== undefined) process.env.GEARSCAPE_SMOKE = before.smoke;
    }
    return electron.exposed.gearscape;
  }

  it('is false in a normal start', async () => {
    expect((await exposedWith({})).smoke).toBe(false);
  });

  it('is true when the main process handed the --smoke flag on', async () => {
    expect((await exposedWith({ argv: ['--type=renderer', '--smoke'] })).smoke).toBe(true);
  });

  it('is true when the smoke run was asked for through the environment', async () => {
    expect((await exposedWith({ env: { GEARSCAPE_SMOKE: '1' } })).smoke).toBe(true);
  });

  it('is a plain boolean, which the context bridge can hand to the page', async () => {
    expect(typeof (await exposedWith({ argv: ['--smoke'] })).smoke).toBe('boolean');
  });
});
