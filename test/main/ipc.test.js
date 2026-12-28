import { describe, expect, it, vi } from 'vitest';
import {
  CHANNELS,
  EVENTS,
  EXTERNAL_HOSTS,
  eventChannel,
  isAllowedExternal,
  registerIpc,
} from '../../src/main/ipc.js';
import { DEFAULT_SETTINGS } from '../../src/main/settings.js';
import { bankTagText, inventorySetupsText } from '../../src/shared/setup/exportSetup.js';
import { SKILL_KEYS } from '../../src/shared/skills.js';

const ID = '4081562397412265031';
const AT = 1_800_000_000_000;

const skill = (level) => ({ level, xp: null, rank: null });
const allSkills = (level) => Object.fromEntries(SKILL_KEYS.map((key) => [key, skill(level)]));

function account({ skills, source = 'hiscores' } = {}) {
  return {
    id: ID,
    rsn: 'Test Main',
    mode: 'main',
    modeSource: 'hiscores',
    sections: skills ? { skills: { value: skills, at: AT, source } } : {},
    manual: { owned: [], unlocks: {}, quests: {}, unusable: [], variantChoice: {}, slayerVariant: {} },
    revision: 3,
    updatedAt: AT,
  };
}

// An account with one field of its playstyle changed, for the store stand-ins to hand back.
const withPlaystyle = (acc, patch) => ({
  ...acc,
  manual: { ...acc.manual, playstyle: { preferences: {}, decisions: [], favourites: [], doing: [], ...patch } },
});

const STATUS = [{ name: 'prices', fetchedAt: AT, ttlMs: 300000, error: null }];
// What the stand-in engines know of progress: goals by id, and quests whose state can be set by hand
// (a part of Recipe for Disaster among them; not the quest itself, whose state is its parts').
const GOALS = ['quest:cook-s-assistant', 'diary:kourend-and-kebos:hard', 'slayer:current'];
const KNOWN_QUESTS = ["Cook's Assistant", "Recipe for Disaster - Another Cook's Quest", 'Dragon Slayer II'];
const SETTINGS = {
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
  tradingPrefs: { budget: 10000000, minProfit: 0, minTradeProfit: 1000000, minRoi: 0, minVolume: 0, maxPerItem: 0, style: 'balanced', riskTolerance: 'medium' },
  tradingAlerts: { enabled: true, drops: true, minutes: 15, minProfit: 0, minRoi: 0, minConfidence: 'medium', minVolume: 0 },
  tradingIntroSeen: false,
  portfolio: { watch: true, minValue: 1000000, idleDays: 30, moveShare: 0.15, moveGp: 1000000, alerts: false, alertRise: true, alertDrop: true, alertUnused: true },
};

// What the page gets of the settings: all but the raw license key.
const { unlock: _unlock, ...PAGE_SETTINGS } = SETTINGS;

// Registers the handlers against fakes of everything they reach. `call` invokes
// a handler the way Electron does for the app's own window; `callFrom` lets a
// test choose the event, to play a foreign sender.
// `others`: accounts the store holds besides `stored`. `saved`: settings that differ from the defaults.
function setup({ activeId = ID, stored = account({ skills: allSkills(99) }), saveFails = false, others = [], saved = {}, withLicensing = true, unlocked = false } = {}) {
  const handlers = new Map();
  const ipcMain = {
    handle: vi.fn((channel, handler) => {
      if (handlers.has(channel)) throw new Error(`second handler for ${channel}`);
      handlers.set(channel, handler);
    }),
  };

  const state = { activeId, mode: 'auto', reason: activeId ? 'last' : 'none', online: [] };
  const sync = {
    state: vi.fn(() => structuredClone(state)),
    select: vi.fn(async (id) => ({ ...state, activeId: id })),
    addByRsn: vi.fn(async () => ({ ok: true, id: 'rsn:iron tester' })),
    hide: vi.fn(async () => structuredClone(state)),
    show: vi.fn(async () => structuredClone(state)),
    remove: vi.fn(async () => structuredClone(state)),
    refresh: vi.fn(async () => structuredClone(state)),
  };
  const store = {
    list: vi.fn(() => [...(stored ? [stored] : []), ...others]),
    get: vi.fn((id) => (stored && id === stored.id ? stored : null)),
    setManual: vi.fn(async (id, patch) => ({ ...stored, manual: { ...stored.manual, ...patch } })),
    // As the store merges one mark: true sets it, null removes it.
    setUnlock: vi.fn(async (id, unlockId, have) => {
      if (!stored || id !== stored.id) return null;
      const unlocks = { ...stored.manual.unlocks };
      if (have === true) unlocks[unlockId] = true;
      else delete unlocks[unlockId];
      return { ...stored, manual: { ...stored.manual, unlocks } };
    }),
    // As the store sets one quest's state: a state stores it, null takes it back.
    setQuest: vi.fn(async (id, name, state) => {
      if (!stored || id !== stored.id) return null;
      const quests = { ...stored.manual.quests };
      if (state === null) delete quests[name];
      else quests[name] = state;
      return { ...stored, manual: { ...stored.manual, quests } };
    }),
    // As the store sets the focus: a target stores it, null clears it.
    setFocus: vi.fn(async (id, target) => {
      if (!stored || id !== stored.id) return null;
      const focus = target === null ? null : { v: 1, target, setAt: 1 };
      return { ...stored, manual: { ...stored.manual, focus } };
    }),
    // The playstyle setters. Each stand-in just records the call and returns an account whose
    // manual.playstyle reflects the one change, so a handler test can read the sub-object back.
    setPlaystylePreferences: vi.fn(async (id, patch) => (stored && id === stored.id ? withPlaystyle(stored, { preferences: { ...patch } }) : null)),
    appendPlaystyleDecision: vi.fn(async (id, decision) => (stored && id === stored.id ? withPlaystyle(stored, { decisions: [{ ...decision, ts: 1 }] }) : null)),
    removePlaystyleDecision: vi.fn(async (id) => (stored && id === stored.id ? withPlaystyle(stored, { decisions: [] }) : null)),
    setPlaystyleDoing: vi.fn(async (id, key, on) => (stored && id === stored.id ? withPlaystyle(stored, { doing: on ? [key] : [] }) : null)),
    setPlaystyleFavourites: vi.fn(async (id, keys) => (stored && id === stored.id ? withPlaystyle(stored, { favourites: Array.isArray(keys) ? keys : [] }) : null)),
    clearPlaystyle: vi.fn(async (id, scope) => (stored && id === stored.id ? withPlaystyle(stored, {}) : null)),
  };
  const order = [];
  const datasets = {
    status: vi.fn(() => {
      order.push('status');
      return STATUS;
    }),
    refresh: vi.fn(async () => {
      order.push('refresh');
    }),
  };
  const engines = {
    bank: vi.fn(async (id) => ({ accountId: id, slots: [] })),
    bosses: vi.fn(async (id) => ({ accountId: id, rows: [] })),
    setup: vi.fn(async (id, asked) => ({ accountId: id, asked })),
    chooseVariant: vi.fn(async (_id, _activityId, variantId) => variantId !== 'Vorkath/Strategies#gone'),
    slayer: vi.fn(async (id) => ({ accountId: id, state: 'noTask' })),
    chooseSlayerSetup: vi.fn(async (_id, choice) => choice !== 'boss:zulrah'),
    skills: vi.fn(async (id) => ({ accountId: id, skills: [] })),
    skill: vi.fn(async (id, skill) => (skill === 'mining' ? { accountId: id, skill: { key: skill } } : null)),
    upgrades: vi.fn(async (id) => ({ accountId: id, state: 'ok', groups: [] })),
    travel: vi.fn(async (id, asked) => ({ accountId: id, asked })),
    progress: vi.fn(async (id) => ({ accountId: id, groups: [] })),
    focus: vi.fn(async (id) => ({ accountId: id, optional: null })),
    // A goal the data has: one of GOALS.
    goal: vi.fn(async (id, goalId) => (GOALS.includes(goalId) ? { accountId: id, goal: { id: goalId }, panel: null } : null)),
    quests: vi.fn(async (id) => ({ accountId: id, rows: [] })),
    diaries: vi.fn(async (id) => ({ accountId: id, areas: [] })),
    combat: vi.fn(async (id) => ({ accountId: id, tiers: [] })),
    // A quest of the data without parts: one of KNOWN_QUESTS.
    questKnown: vi.fn(async (name) => KNOWN_QUESTS.includes(name)),
    // (accountId, target): known only when asked for the account the fake world holds, so a call
    // without the account id first answers false.
    focusTargetKnown: vi.fn(async (accountId, target) =>
      accountId === ID && ((target.kind === 'boss' && target.key === 'vorkath') || (target.kind === 'goal' && GOALS.includes(target.goalId)))),
    playstyle: vi.fn(async (id) => ({ accountId: id, preferences: {}, cold: true, lanes: { ready: [], almost: [], discovery: [], snoozed: [] }, counts: {} })),
    geTrading: vi.fn(async (id) => ({ accountId: id, rows: [] })),
    geTradingSeries: vi.fn(async (_id, itemId, lookback) => ({ id: itemId, lookback, timestep: 300, points: [] })),
    geTradingRefusal: vi.fn(() => null),
  };
  // A desk answers for the account it is asked for, so a test sees which one that was.
  const deskOf = (names) => Object.fromEntries(names.map((name) => [name, vi.fn(async (id) => ({ accountId: id }))]));
  const trading = deskOf(['item', 'search', 'trades', 'start', 'record', 'takeBack', 'finish', 'reopen', 'remove']);
  const portfolio = deskOf(['view', 'item', 'ownSave', 'record', 'remove', 'count', 'mark', 'notable', 'told']);
  const marketDesk = deskOf(['view', 'answer', 'undo', 'record', 'wantsListed', 'looked', 'changed']);
  const testAlert = vi.fn(async () => true);
  const saveCheckFile = vi.fn(async () => ({ saved: true }));
  let current = { ...SETTINGS, ...saved };
  const settings = {
    get: vi.fn(() => ({ ...current })),
    // Like the real settings: memory first, so a failed save still changes the session.
    set: vi.fn(async (patch) => {
      current = { ...current, ...patch };
      if (saveFails) throw new Error('EPERM: settings.json');
      return { ...current };
    }),
  };
  const openExternal = vi.fn(async () => {});
  const installUpdate = vi.fn();
  const checkUpdate = vi.fn();
  const copyText = vi.fn();
  const licensing = withLicensing
    ? {
        status: vi.fn(() => ({ unlocked: false, owner: false, hasLicense: false })),
        isUnlocked: vi.fn(() => unlocked),
        activate: vi.fn(async () => ({ ok: true, unlocked: true })),
        setOwnerOverride: vi.fn(() => ({ ok: true, owner: true, unlocked: true })),
      }
    : null;

  const ownWindow = { sender: { id: 1 } };
  registerIpc({
    ipcMain,
    isTrustedSender: (event) => event === ownWindow,
    sync,
    store,
    datasets,
    engines: { ...engines, trading, portfolio },
    marketDesk,
    settings,
    testAlert,
    saveCheckFile,
    openExternal,
    copyText,
    licensing,
    installUpdate,
    checkUpdate,
  });

  const callFrom = (event, channel, ...args) => handlers.get(channel)(event, ...args);
  const call = (channel, ...args) => callFrom(ownWindow, channel, ...args);
  return { ipcMain, handlers, sync, store, datasets, engines, trading, portfolio, marketDesk, testAlert, saveCheckFile, settings, openExternal, installUpdate, checkUpdate, copyText, licensing, order, call, callFrom };
}

describe('channel names', () => {
  it('ipc: the channel names', () => {
    expect(CHANNELS).toEqual({
      accountsList: 'gs:accounts:list',
      accountsState: 'gs:accounts:state',
      accountsSelect: 'gs:accounts:select',
      accountsAdd: 'gs:accounts:add',
      accountsHide: 'gs:accounts:hide',
      accountsShow: 'gs:accounts:show',
      accountsRemove: 'gs:accounts:remove',
      accountGet: 'gs:account:get',
      accountSetManual: 'gs:account:setManual',
      accountSetUnlock: 'gs:account:setUnlock',
      accountSetQuest: 'gs:account:setQuest',
      accountSetFocus: 'gs:account:setFocus',
      syncRefresh: 'gs:sync:refresh',
      dataStatus: 'gs:data:status',
      dataRefresh: 'gs:data:refresh',
      bankGet: 'gs:bank:get',
      bossesList: 'gs:bosses:list',
      setupGet: 'gs:setup:get',
      setupChoose: 'gs:setup:choose',
      setupCopy: 'gs:setup:copy',
      slayerGet: 'gs:slayer:get',
      slayerChoose: 'gs:slayer:choose',
      skillingList: 'gs:skilling:list',
      skillingGet: 'gs:skilling:get',
      upgradesGet: 'gs:upgrades:get',
      travelGet: 'gs:travel:get',
      progressNext: 'gs:progress:next',
      progressFocus: 'gs:progress:focus',
      progressGoal: 'gs:progress:goal',
      progressQuests: 'gs:progress:quests',
      progressDiaries: 'gs:progress:diaries',
      progressCombat: 'gs:progress:combat',
      playstyleGet: 'gs:playstyle:get',
      playstyleSetPreferences: 'gs:playstyle:setPreferences',
      playstyleDecide: 'gs:playstyle:decide',
      playstyleUndecide: 'gs:playstyle:undecide',
      playstyleSetDoing: 'gs:playstyle:setDoing',
      playstyleSetFavourites: 'gs:playstyle:setFavourites',
      playstyleClear: 'gs:playstyle:clear',
      settingsGet: 'gs:settings:get',
      settingsSet: 'gs:settings:set',
      licenseGet: 'gs:license:get',
      licenseActivate: 'gs:license:activate',
      licenseOverride: 'gs:license:override',
      openExternal: 'gs:openExternal',
      updateInstall: 'gs:update:install',
      updateCheck: 'gs:update:check',
      tradingGet: 'gs:trading:get',
      tradingSeries: 'gs:trading:series',
      tradingWatch: 'gs:trading:watch',
      tradingUnwatch: 'gs:trading:unwatch',
      tradingItem: 'gs:trading:item',
      tradingSearch: 'gs:trading:search',
      tradingTrades: 'gs:trading:trades',
      tradingStart: 'gs:trading:start',
      tradingRecord: 'gs:trading:record',
      tradingTakeBack: 'gs:trading:takeBack',
      tradingFinish: 'gs:trading:finish',
      tradingReopen: 'gs:trading:reopen',
      tradingRemove: 'gs:trading:remove',
      tradingTestAlert: 'gs:trading:testAlert',
      portfolioGet: 'gs:portfolio:get',
      portfolioItem: 'gs:portfolio:item',
      portfolioOwnSave: 'gs:portfolio:own-save',
      portfolioRecord: 'gs:portfolio:record',
      portfolioRemove: 'gs:portfolio:remove',
      portfolioCount: 'gs:portfolio:count',
      portfolioMark: 'gs:portfolio:mark',
      marketGet: 'gs:market:get',
      marketAnswer: 'gs:market:answer',
      marketUndo: 'gs:market:undo',
      marketRecord: 'gs:market:record',
      checkFileSave: 'gs:check-file:save',
    });
    expect(Object.keys(CHANNELS)).toHaveLength(73);
    expect(EVENTS).toEqual({
      accountChanged: 'gs:event:account-changed',
      syncStatus: 'gs:event:sync-status',
      dataStatus: 'gs:event:data-status',
      slayerTaskChanged: 'gs:event:slayer-task-changed',
      progressCompleted: 'gs:event:progress-completed',
      updateAvailable: 'gs:event:update-available',
      updateStatus: 'gs:event:update-status',
      tradingChecked: 'gs:event:trading-checked',
      tradingAlert: 'gs:event:trading-alert',
      tradingOpen: 'gs:event:trading-open',
      portfolioChecked: 'gs:event:portfolio-checked',
      portfolioOpen: 'gs:event:portfolio-open',
      marketChanged: 'gs:event:market-changed',
    });
    expect(EXTERNAL_HOSTS).toEqual(['oldschool.runescape.wiki', 'secure.runescape.com', 'runelite.net', 'github.com', 'gumroad.com']);
  });

  it('are all different', () => {
    const all = [...Object.values(CHANNELS), ...Object.values(EVENTS)];

    expect(new Set(all).size).toBe(all.length);
  });
});

describe('eventChannel', () => {
  it('maps the three event names of the services to their channels', () => {
    expect(eventChannel('account-changed')).toBe(EVENTS.accountChanged);
    expect(eventChannel('sync-status')).toBe(EVENTS.syncStatus);
    expect(eventChannel('data-status')).toBe(EVENTS.dataStatus);
  });

  it('ipc: eventChannel knows slayer-task-changed', () => {
    expect(eventChannel('slayer-task-changed')).toBe('gs:event:slayer-task-changed');
    expect(eventChannel('slayer-task-changed')).toBe(EVENTS.slayerTaskChanged);
    // The name of the event, not the key it has here or a spelling of its own.
    for (const other of ['slayerTaskChanged', 'slayer-task-change', 'Slayer-Task-Changed', 'slayer:task:changed']) {
      expect(eventChannel(other), other).toBeNull();
    }
    expect(Object.keys(EVENTS)).toHaveLength(13);
  });

  it('ipc: eventChannel knows progress-completed', () => {
    expect(eventChannel('progress-completed')).toBe('gs:event:progress-completed');
    expect(eventChannel('progress-completed')).toBe(EVENTS.progressCompleted);
    for (const other of ['progressCompleted', 'progress-complete', 'Progress-Completed', 'progress:completed']) {
      expect(eventChannel(other), other).toBeNull();
    }
  });

  it('ipc: eventChannel knows update-available', () => {
    expect(eventChannel('update-available')).toBe('gs:event:update-available');
    expect(eventChannel('update-available')).toBe(EVENTS.updateAvailable);
    for (const other of ['updateAvailable', 'update-avail', 'Update-Available', 'update:available']) {
      expect(eventChannel(other), other).toBeNull();
    }
  });

  it('ipc: eventChannel knows market-changed', () => {
    expect(eventChannel('market-changed')).toBe('gs:event:market-changed');
    expect(eventChannel('market-changed')).toBe(EVENTS.marketChanged);
    for (const other of ['marketChanged', 'market-change', 'Market-Changed', 'market:changed']) {
      expect(eventChannel(other), other).toBeNull();
    }
  });

  it.each([['engines-ready'], ['accounts:list'], [''], [undefined], [null], [7]])(
    'is null for %j, which is not an event',
    (name) => {
      expect(eventChannel(name)).toBeNull();
    },
  );
});

describe('isAllowedExternal', () => {
  it.each([
    ['https://oldschool.runescape.wiki/w/Vorkath', true],
    ['https://oldschool.runescape.wiki/w/Vorkath/Strategies?action=view#Equipment', true],
    ['https://secure.runescape.com/m=hiscore_oldschool/hiscorepersonal?user1=Test%20Main', true],
    ['https://runelite.net/plugin-hub/show/account-data-exporter', true],
    ['https://github.com/urgehn/gearscape/releases/tag/v2.3.0', true], // the update banner's link
    ['https://github.com/urgehn/gearscape/releases/latest', true],
    ['HTTPS://OldSchool.RuneScape.Wiki/w/Zulrah', true],
    ['https://raw.githubusercontent.com/urgehn/gearscape/main/x', false], // only github.com itself
    ['https://api.github.com/repos/urgehn/gearscape/releases/latest', false], // no subdomains
    ['https://gumroad.com/l/x', true],
    ['https://peachedition.gumroad.com/l/x', true], // a seller subdomain of Gumroad
    ['https://evilgumroad.com/l/x', false],
    ['https://gumroad.com.evil.com/l/x', false],
    ['https://www.github.com/', false], // only Gumroad takes subdomains
    ['https://sub.runelite.net/', false],
    ['http://peachedition.gumroad.com/l/x', false], // not https
    ['http://oldschool.runescape.wiki/w/Vorkath', false], // not https
    ['https://oldschool.runescape.wiki.evil.com/w/Vorkath', false], // lookalike host
    ['https://evil.com/oldschool.runescape.wiki', false],
    ['https://evil.com/?next=https://oldschool.runescape.wiki/', false],
    ['https://oldschool.runescape.wiki@evil.com/', false], // the allowed name is only the user part
    ['https://someone@oldschool.runescape.wiki/', false], // credentials are never needed
    ['https://oldschool.runescape.wiki:8443/', false], // only the standard port
    ['https://oldschool.runescape.wiki./w/Vorkath', false],
    ['https://www.runelite.net/', false], // no subdomains
    ['https://prices.runescape.wiki/api/v2/osrs/latest', false],
    ['https://sync.runescape.wiki/', false],
    ['https://example.com/', false],
    ['file:///C:/Windows/System32/calc.exe', false],
    ['javascript:alert(1)', false],
    ['ms-settings:privacy', false],
    ['//oldschool.runescape.wiki/w/Vorkath', false], // no scheme
    ['oldschool.runescape.wiki/w/Vorkath', false],
    ['', false],
  ])('%s -> %s', (url, allowed) => {
    expect(isAllowedExternal(url)).toBe(allowed);
  });

  it.each([[undefined], [null], [42], [{ href: 'https://runelite.net/' }], [['https://runelite.net/']]])(
    'refuses %j, which is not a string',
    (value) => {
      expect(isAllowedExternal(value)).toBe(false);
    },
  );
});

describe('registerIpc', () => {
  it('ipc: exactly one handler per channel', () => {
    const { ipcMain, handlers } = setup();

    expect(ipcMain.handle).toHaveBeenCalledTimes(Object.keys(CHANNELS).length);
    expect([...handlers.keys()].sort()).toEqual(Object.values(CHANNELS).sort());
    for (const handler of handlers.values()) expect(handler).toBeTypeOf('function');
  });

  it.each(Object.entries(CHANNELS))('%s refuses a sender that is not the app window', async (_name, channel) => {
    const { callFrom, sync, store, datasets, engines, trading, portfolio, marketDesk, settings, openExternal, testAlert } = setup();
    const stranger = { sender: { id: 2 } };

    await expect(callFrom(stranger, channel, 'https://runelite.net/')).rejects.toThrow('untrusted sender');

    // Refused before anything was read or done.
    for (const service of [sync, store, datasets, engines, trading, portfolio, marketDesk, settings]) {
      for (const method of Object.values(service)) expect(method).not.toHaveBeenCalled();
    }
    expect(openExternal).not.toHaveBeenCalled();
    expect(testAlert).not.toHaveBeenCalled();
  });
});

describe('accounts', () => {
  it('list gives a summary per account, not the snapshots', async () => {
    const { call } = setup();

    expect(await call(CHANNELS.accountsList)).toEqual([
      { id: ID, rsn: 'Test Main', mode: 'main', updatedAt: AT, has: { skills: true, bank: false, quests: false } },
    ]);
  });

  it('state gives the sync state', async () => {
    const { call } = setup();

    expect(await call(CHANNELS.accountsState)).toEqual({ activeId: ID, mode: 'auto', reason: 'last', online: [] });
  });

  it('select passes an id or null on and returns the new state', async () => {
    const { call, sync } = setup();

    expect(await call(CHANNELS.accountsSelect, 'rsn:iron tester')).toMatchObject({ activeId: 'rsn:iron tester' });
    expect(await call(CHANNELS.accountsSelect, null)).toMatchObject({ activeId: null });
    expect(sync.select.mock.calls).toEqual([['rsn:iron tester'], [null]]);
  });

  it.each([[undefined], [7], [true], [{ id: ID }], [[ID]]])('select refuses %j', async (value) => {
    const { call, sync } = setup();

    await expect(call(CHANNELS.accountsSelect, value)).rejects.toThrow(TypeError);
    expect(sync.select).not.toHaveBeenCalled();
  });

  it('add passes a name on and returns the outcome', async () => {
    const { call, sync } = setup();

    expect(await call(CHANNELS.accountsAdd, 'Iron Tester')).toEqual({ ok: true, id: 'rsn:iron tester' });
    expect(sync.addByRsn).toHaveBeenCalledWith('Iron Tester');
  });

  it.each([[undefined], [null], [7], [{ rsn: 'Iron Tester' }], [['Iron Tester']]])('add refuses %j', async (value) => {
    const { call, sync } = setup();

    await expect(call(CHANNELS.accountsAdd, value)).rejects.toThrow(TypeError);
    expect(sync.addByRsn).not.toHaveBeenCalled();
  });

  // "Remove from GearScape" and its way back: a removed account is hidden, and nothing lists it.
  it('list leaves out the accounts removed from GearScape', async () => {
    const iron = { ...account(), id: 'rsn:iron tester', rsn: 'Iron Tester' };
    const { call } = setup({ others: [iron], saved: { hiddenAccountIds: [ID], hiddenAccountNames: { [ID]: 'Test Main' } } });

    expect((await call(CHANNELS.accountsList)).map((summary) => summary.id)).toEqual(['rsn:iron tester']);
  });

  it.each([
    ['hide', 'accountsHide'],
    ['show', 'accountsShow'],
  ])('%s passes one account id or a list of them on, and returns the new state', async (method, key) => {
    const { call, sync } = setup();

    expect(await call(CHANNELS[key], ID)).toEqual({ activeId: ID, mode: 'auto', reason: 'last', online: [] });
    await call(CHANNELS[key], [ID, 'rsn:iron tester']);

    expect(sync[method].mock.calls).toEqual([[ID], [[ID, 'rsn:iron tester']]]);
  });

  const NO_IDS = [
    ['nothing', undefined],
    ['null', null],
    ['an empty id', ''],
    ['a number', 7],
    ['an object', { id: ID }],
    ['an empty list', []],
    ['a list with a number', [ID, 7]],
    ['a list with an empty id', [ID, '']],
    ['an id of 201 characters', 'x'.repeat(201)],
    ['a list of 501 ids', Array.from({ length: 501 }, (_, i) => String(i))],
  ];

  it.each(NO_IDS)('hide refuses %s', async (_label, value) => {
    const { call, sync } = setup();

    await expect(call(CHANNELS.accountsHide, value)).rejects.toThrow(TypeError);
    expect(sync.hide).not.toHaveBeenCalled();
  });

  it.each(NO_IDS)('show refuses %s', async (_label, value) => {
    const { call, sync } = setup();

    await expect(call(CHANNELS.accountsShow, value)).rejects.toThrow(TypeError);
    expect(sync.show).not.toHaveBeenCalled();
  });

  it('remove passes one account id on and returns the new state', async () => {
    const { call, sync } = setup();

    expect(await call(CHANNELS.accountsRemove, ID)).toEqual({ activeId: ID, mode: 'auto', reason: 'last', online: [] });
    expect(sync.remove.mock.calls).toEqual([[ID]]);
  });

  // An account is removed one at a time, each after the user said yes to it.
  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an empty id', ''],
    ['a number', 7],
    ['an object', { id: ID }],
    ['a list', [ID]],
    ['an id of 201 characters', 'x'.repeat(201)],
  ])('remove refuses %s', async (_label, value) => {
    const { call, sync } = setup();

    await expect(call(CHANNELS.accountsRemove, value)).rejects.toThrow(TypeError);
    expect(sync.remove).not.toHaveBeenCalled();
  });
});

describe('account:get', () => {
  it('returns the active account with its combat and total level', async () => {
    const stored = account({ skills: { ...allSkills(99), overall: { level: 2376, xp: 400_000_000, rank: 1234 } } });
    const { call } = setup({ stored });

    const result = await call(CHANNELS.accountGet);

    expect(result.account).toEqual(stored);
    expect(result.derived).toEqual({ combatLevel: 126, totalLevel: 2376 });
  });

  it('takes the total from the overall row when the hiscores left a skill out', async () => {
    const skills = { ...allSkills(70), overall: { level: 1611, xp: 20_000_000, rank: 99999 } };
    delete skills.runecraft; // unranked on the hiscores: unknown, but counted in the overall row
    const { call } = setup({ stored: account({ skills }) });

    expect((await call(CHANNELS.accountGet)).derived).toEqual({ combatLevel: 89, totalLevel: 1611 });
  });

  it('adds up the 24 skills when there is no overall row, as with the exporter', async () => {
    const skills = { ...allSkills(50), attack: skill(60), sailing: skill(1) };
    const { call } = setup({ stored: account({ skills, source: 'exporter' }) });

    expect((await call(CHANNELS.accountGet)).derived.totalLevel).toBe(22 * 50 + 60 + 1);
  });

  it('gives no total when a skill is unknown and there is no overall row', async () => {
    const skills = allSkills(50);
    delete skills.sailing;
    const { call } = setup({ stored: account({ skills, source: 'exporter' }) });

    // Sailing is not a combat skill, so the combat level is still known.
    expect((await call(CHANNELS.accountGet)).derived).toEqual({ combatLevel: 63, totalLevel: null });
  });

  it('gives no combat level when one of the seven combat skills is unknown', async () => {
    const skills = allSkills(50);
    delete skills.prayer;
    const { call } = setup({ stored: account({ skills, source: 'exporter' }) });

    expect((await call(CHANNELS.accountGet)).derived).toEqual({ combatLevel: null, totalLevel: null });
  });

  it('gives neither for an account without a skills section', async () => {
    const stored = account();
    const { call } = setup({ stored });

    expect(await call(CHANNELS.accountGet)).toEqual({ account: stored, derived: { combatLevel: null, totalLevel: null } });
  });

  it('is null while there is no active account', async () => {
    const { call, store } = setup({ activeId: null });

    expect(await call(CHANNELS.accountGet)).toBeNull();
    expect(store.get).not.toHaveBeenCalled();
  });

  it('is null when the active id is not in the store', async () => {
    const { call } = setup({ activeId: 'rsn:gone' });

    expect(await call(CHANNELS.accountGet)).toBeNull();
  });
});

// What is no account id: the argument names the account a view was drawn for, as a text of 1 to
// 200 characters.
const NO_ACCOUNT_IDS = [
  ['left out', undefined],
  ['null', null],
  ['a number', 4081562397412265000],
  ['an empty text', ''],
  ['a text of 201 characters', 'a'.repeat(201)],
  ['a list', [ID]],
  ['an object', { id: ID }],
];

// Electron writes what a call failed with to the log, and the page can show it.
describe('a call that fails', () => {
  it('names no file, and so no account', async () => {
    const { call, store } = setup();
    const failure = Object.assign(new Error(`EBUSY: resource busy or locked, rename 'C:\\GearScape\\accounts\\${ID}.json'`), { code: 'EBUSY', path: ID });
    store.setManual.mockRejectedValueOnce(failure);
    const failed = await call(CHANNELS.accountSetManual, { accountId: ID, patch: { owned: [4151] } }).catch((error) => error);
    expect([failed.message, failed.stack.includes(ID)]).toEqual(['EBUSY', false]);
    // Its stack would name the folder that the app runs from.
    expect(failed.stack).toBe('Error: EBUSY');
  });

  it('names no folder when a write to an open file fails, as on a full disk', async () => {
    const { call, store } = setup();
    // Such an error has no path, but its stack names the folder that the app runs from.
    store.setManual.mockRejectedValueOnce(Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC', syscall: 'write' }));
    const failed = await call(CHANNELS.accountSetManual, { accountId: ID, patch: { owned: [4151] } }).catch((error) => error);
    expect(failed.stack).toBe('Error: ENOSPC');
  });

  it('says a mistake in the code as it is', async () => {
    const { call, store } = setup();
    store.setManual.mockRejectedValueOnce(new RangeError('a mistake'));
    await expect(call(CHANNELS.accountSetManual, { accountId: ID, patch: { owned: [4151] } })).rejects.toThrow(new RangeError('a mistake'));
  });
});

describe('account:setManual', () => {
  it('applies the patch to the active account and returns it', async () => {
    const { call, store } = setup();
    const patch = { owned: [4151], unusable: [11802] };

    const result = await call(CHANNELS.accountSetManual, { accountId: ID, patch, stray: 'left behind' });

    // The id is the active account's own, and the patch goes on as it came.
    expect(store.setManual.mock.calls).toEqual([[ID, patch]]);
    expect(result.manual).toMatchObject(patch);
  });

  it('is null while there is no active account', async () => {
    const { call, store } = setup({ activeId: null });

    expect(await call(CHANNELS.accountSetManual, { accountId: ID, patch: { owned: [4151] } })).toBeNull();
    expect(store.setManual).not.toHaveBeenCalled();
  });

  it.each([[undefined], [null], ['owned'], [7], [[4151]], [new Map([['owned', [4151]]])]])(
    'refuses %j, which is not a plain object',
    async (value) => {
      const { call, store } = setup();

      await expect(call(CHANNELS.accountSetManual, value)).rejects.toThrow(TypeError);
      // As the patch, next to a good account id, it is refused too.
      await expect(call(CHANNELS.accountSetManual, { accountId: ID, patch: value })).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.accountSetManual, { accountId: ID, patch: value })).rejects.toThrow(CHANNELS.accountSetManual);
      expect(store.setManual).not.toHaveBeenCalled();
    },
  );

  it('refuses the patch alone, as stage 2a sent it', async () => {
    const { call, store } = setup();

    await expect(call(CHANNELS.accountSetManual, { unusable: [4151] })).rejects.toThrow(TypeError);
    expect(store.setManual).not.toHaveBeenCalled();
  });

  // Getting there, plan 5.1: the marks of "I have this" change through account:setUnlock alone.
  // Until now this call took any key, false and a map of any size, and replaced the whole map.
  it('ipc: account:setManual refuses a patch with unlocks and stores nothing', async () => {
    const { call, store } = setup();
    const nobody = setup({ activeId: null });

    for (const patch of [
      { unlocks: { 'travel:poh:jewellery-box': true } },
      { unlocks: {} },
      { unusable: [4151], unlocks: { piety: false } },
      { unlocks: null },
    ]) {
      await expect(call(CHANNELS.accountSetManual, { accountId: ID, patch }), JSON.stringify(patch)).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.accountSetManual, { accountId: ID, patch }), JSON.stringify(patch)).rejects.toThrow(CHANNELS.accountSetManual);
      // Refused before the active account is looked at.
      await expect(nobody.call(CHANNELS.accountSetManual, { accountId: ID, patch }), JSON.stringify(patch)).rejects.toThrow(TypeError);
    }
    expect(store.setManual).not.toHaveBeenCalled();
    expect(store.setUnlock).not.toHaveBeenCalled();
    // A patch without the key still goes through.
    await call(CHANNELS.accountSetManual, { accountId: ID, patch: { unusable: [4151] } });
    expect(store.setManual.mock.calls).toEqual([[ID, { unusable: [4151] }]]);
  });

  // The stage 3b part 1 plan, D10: a quest's state set by hand goes through account:setQuest alone,
  // which holds the name to the quests GearScape knows and refuses a quest with parts.
  it('ipc: account:setManual refuses a patch with quests and stores nothing', async () => {
    const { call, store } = setup();
    const nobody = setup({ activeId: null });

    for (const patch of [
      { quests: { 'Recipe for Disaster': 'FINISHED' } },
      { quests: {} },
      { unusable: [4151], quests: { "Cook's Assistant": 'FINISHED' } },
      { quests: null },
    ]) {
      await expect(call(CHANNELS.accountSetManual, { accountId: ID, patch }), JSON.stringify(patch)).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.accountSetManual, { accountId: ID, patch }), JSON.stringify(patch)).rejects.toThrow(CHANNELS.accountSetManual);
      await expect(nobody.call(CHANNELS.accountSetManual, { accountId: ID, patch }), JSON.stringify(patch)).rejects.toThrow(TypeError);
    }
    expect(store.setManual).not.toHaveBeenCalled();
    expect(store.setQuest).not.toHaveBeenCalled();
  });
});

// "I have this" of Getting there (plan 5.1, D12): one mark, for the account on screen alone.
describe('account:setUnlock', () => {
  const OTHER = 'rsn:iron tester';
  const PORTAL = 'travel:poh:portal@barrows';

  it('ipc: account:setUnlock stores a mark of the active account and answers with its marks', async () => {
    const { call, store } = setup();

    expect(await call(CHANNELS.accountSetUnlock, { accountId: ID, id: PORTAL, have: true, stray: 'left behind' })).toEqual({ [PORTAL]: true });
    // null takes the mark back.
    expect(await call(CHANNELS.accountSetUnlock, { accountId: ID, id: PORTAL, have: null })).toEqual({});
    expect(store.setUnlock.mock.calls).toEqual([[ID, PORTAL, true], [ID, PORTAL, null]]);
    expect(store.setManual).not.toHaveBeenCalled();

    // The forms of D12, and an id of exactly 200 characters.
    const taken = [
      'travel:partial:fairytale-ii-cure-a-queen', 'travel:ring-of-shadows:stranglewood', 'travel:poh:house@label-wilderness-level-31-35-near-vet-ion',
      'travel:poh:jewellery-box', "travel:drakan's medallion (slepe), a & b.", `travel:${'a'.repeat(193)}`,
    ];
    store.setUnlock.mockClear();
    for (const id of taken) await call(CHANNELS.accountSetUnlock, { accountId: ID, id, have: true });
    expect(store.setUnlock.mock.calls.map(([, id]) => id)).toEqual(taken);
  });

  it('ipc: account:setUnlock refuses another account, an id that is no UNLOCK_ID and a have that is not true or null', async () => {
    const { call, store } = setup();
    const nobody = setup({ activeId: null });

    // A view drawn for an account that is no longer the active one stores nothing, and looks nothing up.
    expect(await call(CHANNELS.accountSetUnlock, { accountId: OTHER, id: PORTAL, have: true })).toBeNull();
    expect(await nobody.call(CHANNELS.accountSetUnlock, { accountId: ID, id: PORTAL, have: true })).toBeNull();
    expect(store.setUnlock).not.toHaveBeenCalled();
    expect(store.get).not.toHaveBeenCalled();
    expect(nobody.store.setUnlock).not.toHaveBeenCalled();
    // The active account's id as the store does not hold it: null.
    const gone = setup({ stored: null });
    expect(await gone.call(CHANNELS.accountSetUnlock, { accountId: ID, id: PORTAL, have: true })).toBeNull();

    const ids = [
      'piety', 'manual:piety', 'travel:', 'travel:Poh:portal', 'TRAVEL:poh', 'travel:poh:portal@Barrows', 'travel:a@b@c', 'travel:poh\n',
      'travel:poh/portal', 'travel:<b>', ` ${PORTAL}`, `travel:${'a'.repeat(194)}`, '', 7, null, undefined, { id: PORTAL }, [PORTAL],
    ];
    const malformed = [
      undefined, null, PORTAL, [ID, PORTAL, true],
      ...ids.map((id) => ({ accountId: ID, id, have: true })),
      ...[false, 'yes', 1, undefined, {}, 'true'].map((have) => ({ accountId: ID, id: PORTAL, have })),
      { accountId: ID, id: PORTAL },
      // The mark alone names no account.
      { id: PORTAL, have: true },
      { accountId: '', id: PORTAL, have: true },
      { accountId: 'a'.repeat(201), id: PORTAL, have: true },
    ];
    for (const argument of malformed) {
      await expect(call(CHANNELS.accountSetUnlock, argument), JSON.stringify(argument)).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.accountSetUnlock, argument), JSON.stringify(argument)).rejects.toThrow(CHANNELS.accountSetUnlock);
      // Refused before the active account is looked at.
      await expect(nobody.call(CHANNELS.accountSetUnlock, argument), JSON.stringify(argument)).rejects.toThrow(TypeError);
    }
    expect(store.setUnlock).not.toHaveBeenCalled();
    expect(store.setManual).not.toHaveBeenCalled();
  });

  it('account:setUnlock passes a refusal of the store on', async () => {
    const { call, store } = setup();
    store.setUnlock.mockRejectedValueOnce(new TypeError('manual.unlocks holds 500 marks already'));

    await expect(call(CHANNELS.accountSetUnlock, { accountId: ID, id: PORTAL, have: true })).rejects.toThrow('500 marks');
  });

  // The marks of progress (the stage 3b part 1 plan, D8, D10): a milestone, a requirement only the
  // user can answer, a diary tier and a Combat Achievement tier, each where the sync cannot say.
  it('ipc: gs:account:setUnlock takes the diary and ca marks', async () => {
    const { call, store } = setup();
    const taken = [
      'progress:diary:kourend-and-kebos:hard', 'progress:diary:western-provinces:easy', 'progress:ca:grandmaster', 'progress:ca:easy',
      'progress:milestone:fairy-rings', 'progress:manual:the-ability-to-defeat-a-wyvern',
    ];
    for (const id of taken) expect(await call(CHANNELS.accountSetUnlock, { accountId: ID, id, have: true }), id).toEqual({ [id]: true });
    await call(CHANNELS.accountSetUnlock, { accountId: ID, id: 'progress:ca:easy', have: null });
    expect(store.setUnlock.mock.calls).toEqual([...taken.map((id) => [ID, id, true]), [ID, 'progress:ca:easy', null]]);

    // Another kind of progress mark, a mark of another form, or one for another account: nothing.
    store.setUnlock.mockClear();
    for (const id of ['progress:quest:cook-s-assistant', 'progress:diary', 'progress:ca:', 'progress:CA:easy', 'progress:diary:Kourend:hard', `progress:ca:${'a'.repeat(190)}`]) {
      await expect(call(CHANNELS.accountSetUnlock, { accountId: ID, id, have: true }), id).rejects.toThrow(TypeError);
    }
    expect(await call(CHANNELS.accountSetUnlock, { accountId: OTHER, id: 'progress:ca:easy', have: true })).toBeNull();
    expect(store.setUnlock).not.toHaveBeenCalled();
  });
});

// A quest's state set by hand (the stage 3b part 1 plan, D10, 5.9): one quest, for the account on
// screen, and only a quest of the quests dataset that has no parts.
describe('account:setQuest', () => {
  const OTHER = 'rsn:iron tester';
  const COOK = "Cook's Assistant";

  it('ipc: gs:account:setQuest stores for the active one and answers with its quest states', async () => {
    const { call, store, engines } = setup();

    expect(await call(CHANNELS.accountSetQuest, { accountId: ID, name: COOK, state: 'FINISHED', stray: 'left behind' })).toEqual({ [COOK]: 'FINISHED' });
    // Each of the three states, and null to take a state back.
    expect(await call(CHANNELS.accountSetQuest, { accountId: ID, name: 'Dragon Slayer II', state: 'IN_PROGRESS' })).toEqual({ 'Dragon Slayer II': 'IN_PROGRESS' });
    await call(CHANNELS.accountSetQuest, { accountId: ID, name: COOK, state: 'NOT_STARTED' });
    expect(await call(CHANNELS.accountSetQuest, { accountId: ID, name: COOK, state: null })).toEqual({});
    // A part of a quest with parts is a quest of its own.
    const part = "Recipe for Disaster - Another Cook's Quest";
    expect(await call(CHANNELS.accountSetQuest, { accountId: ID, name: part, state: 'FINISHED' })).toEqual({ [part]: 'FINISHED' });
    expect(store.setQuest.mock.calls).toEqual([
      [ID, COOK, 'FINISHED'], [ID, 'Dragon Slayer II', 'IN_PROGRESS'], [ID, COOK, 'NOT_STARTED'], [ID, COOK, null], [ID, part, 'FINISHED'],
    ]);
    expect(engines.questKnown.mock.calls.map(([name]) => name)).toEqual([COOK, 'Dragon Slayer II', COOK, COOK, part]);
    expect(store.setManual).not.toHaveBeenCalled();
  });

  it('ipc: gs:account:setQuest answers null for another account, for a quest the data has not and for Recipe for Disaster (a quest with parts)', async () => {
    const { call, store, engines } = setup();
    const nobody = setup({ activeId: null });
    const gone = setup({ stored: null });

    // A view drawn for an account that is no longer the active one stores nothing and asks nothing.
    expect(await call(CHANNELS.accountSetQuest, { accountId: OTHER, name: COOK, state: 'FINISHED' })).toBeNull();
    expect(await nobody.call(CHANNELS.accountSetQuest, { accountId: ID, name: COOK, state: 'FINISHED' })).toBeNull();
    expect(engines.questKnown).not.toHaveBeenCalled();
    expect(nobody.engines.questKnown).not.toHaveBeenCalled();
    // A quest the quests dataset does not have, and a quest with parts, whose state is its parts'.
    for (const name of ['Recipe for Disaster', 'Test Quest of No Dataset']) {
      expect(await call(CHANNELS.accountSetQuest, { accountId: ID, name, state: 'FINISHED' }), name).toBeNull();
    }
    expect(engines.questKnown.mock.calls).toEqual([['Recipe for Disaster'], ['Test Quest of No Dataset']]);
    expect(store.setQuest).not.toHaveBeenCalled();
    // The active account's id as the store does not hold it: null.
    expect(await gone.call(CHANNELS.accountSetQuest, { accountId: ID, name: COOK, state: 'FINISHED' })).toBeNull();
  });

  it('ipc: gs:account:setQuest refuses a state of another form, a malformed name and an argument without an account id', async () => {
    const { call, store, engines } = setup();
    const nobody = setup({ activeId: null });
    const malformed = [
      undefined, null, COOK, [ID, COOK, 'FINISHED'],
      ...['finished', 'DONE', 'UNKNOWN', '', false, true, 1, undefined, {}, ['FINISHED']].map((state) => ({ accountId: ID, name: COOK, state })),
      { accountId: ID, name: COOK },
      ...['', 'a'.repeat(121), 'Cook\u0000s', 'Cook\ns Assistant', 'Cook\u0085s', 7, null, undefined, [COOK], { name: COOK }].map((name) => ({ accountId: ID, name, state: 'FINISHED' })),
      ...NO_ACCOUNT_IDS.map(([, accountId]) => ({ accountId, name: COOK, state: 'FINISHED' })),
    ];
    for (const argument of malformed) {
      const what = String(JSON.stringify(argument));
      await expect(call(CHANNELS.accountSetQuest, argument), what).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.accountSetQuest, argument), what).rejects.toThrow(CHANNELS.accountSetQuest);
      // Refused before the active account is looked at.
      await expect(nobody.call(CHANNELS.accountSetQuest, argument), what).rejects.toThrow(TypeError);
    }
    expect(store.setQuest).not.toHaveBeenCalled();
    expect(engines.questKnown).not.toHaveBeenCalled();
    // The longest name the contract allows goes on to the engines, which say it is no quest they know.
    expect(await call(CHANNELS.accountSetQuest, { accountId: ID, name: 'a'.repeat(120), state: 'FINISHED' })).toBeNull();
    expect(engines.questKnown.mock.calls).toEqual([['a'.repeat(120)]]);
  });

  it('account:setQuest passes a refusal of the store on', async () => {
    const { call, store } = setup();
    store.setQuest.mockRejectedValueOnce(new TypeError('the account holds the states of 400 quests already'));

    await expect(call(CHANNELS.accountSetQuest, { accountId: ID, name: COOK, state: 'FINISHED' })).rejects.toThrow('400 quests');
  });
});

// The focus choice (Focus V1): a boss by key or a goal of stable id, for the account on screen.
describe('account:setFocus', () => {
  const BOSS = { kind: 'boss', key: 'vorkath' };
  const GOAL = { kind: 'goal', goalId: 'quest:cook-s-assistant' };

  it('ipc: gs:account:setFocus stores a known boss or goal for the active account and answers with manual.focus', async () => {
    const { call, store, engines } = setup();

    expect(await call(CHANNELS.accountSetFocus, { accountId: ID, target: BOSS, stray: 1 })).toEqual({ v: 1, target: BOSS, setAt: 1 });
    expect(await call(CHANNELS.accountSetFocus, { accountId: ID, target: GOAL })).toEqual({ v: 1, target: GOAL, setAt: 1 });
    expect(store.setFocus.mock.calls).toEqual([[ID, BOSS], [ID, GOAL]]);
    // The account id is the FIRST argument and the target the second (a one-argument call always misses).
    expect(engines.focusTargetKnown.mock.calls).toEqual([[ID, BOSS], [ID, GOAL]]);
  });

  it('ipc: gs:account:setFocus clears with null without asking the data', async () => {
    const { call, store, engines } = setup();

    expect(await call(CHANNELS.accountSetFocus, { accountId: ID, target: null })).toBeNull();
    expect(store.setFocus.mock.calls).toEqual([[ID, null]]);
    expect(engines.focusTargetKnown).not.toHaveBeenCalled();
  });

  it('ipc: gs:account:setFocus answers null for another account and for a target the data has not', async () => {
    const { call, store, engines } = setup();
    const gone = setup({ stored: null });

    expect(await call(CHANNELS.accountSetFocus, { accountId: 'rsn:iron tester', target: BOSS })).toBeNull();
    expect(engines.focusTargetKnown).not.toHaveBeenCalled();
    expect(await call(CHANNELS.accountSetFocus, { accountId: ID, target: { kind: 'boss', key: 'no-such-boss' } })).toBeNull();
    expect(await call(CHANNELS.accountSetFocus, { accountId: ID, target: { kind: 'goal', goalId: 'quest:no-such-quest' } })).toBeNull();
    expect(store.setFocus).not.toHaveBeenCalled();
    // The active account as the store does not hold it: null.
    expect(await gone.call(CHANNELS.accountSetFocus, { accountId: ID, target: BOSS })).toBeNull();
  });

  it('ipc: gs:account:setFocus refuses a malformed target, and a goal id that is not stable (learn:, farm:, ca:, skill:, slayer:)', async () => {
    const { call, store, engines } = setup();
    const nobody = setup({ activeId: null });
    const malformed = [
      undefined, null, 'vorkath', [BOSS],
      ...[undefined, 'vorkath', 7, [], { kind: 'boss' }, { kind: 'boss', key: '' }, { kind: 'boss', key: 7 }, { kind: 'goal' }, { kind: 'goal', goalId: 7 },
        { kind: 'goal', goalId: 'learn:vorkath' }, { kind: 'goal', goalId: 'farm:vorkath' }, { kind: 'goal', goalId: 'ca:easy' },
        { kind: 'goal', goalId: 'skill:mining' }, { kind: 'goal', goalId: 'slayer:current' }, { kind: 'goal', goalId: 'cook' }, { kind: 'other', key: 'x' },
      ].map((target) => ({ accountId: ID, target })),
      { accountId: ID },
      ...NO_ACCOUNT_IDS.map(([, accountId]) => ({ accountId, target: BOSS })),
    ];
    for (const argument of malformed) {
      const what = String(JSON.stringify(argument));
      await expect(call(CHANNELS.accountSetFocus, argument), what).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.accountSetFocus, argument), what).rejects.toThrow(CHANNELS.accountSetFocus);
      // Refused before the active account is looked at.
      await expect(nobody.call(CHANNELS.accountSetFocus, argument), what).rejects.toThrow(TypeError);
    }
    expect(store.setFocus).not.toHaveBeenCalled();
    expect(engines.focusTargetKnown).not.toHaveBeenCalled();
  });

  it('account:setFocus passes a refusal of the store on', async () => {
    const { call, store } = setup();
    store.setFocus.mockRejectedValueOnce(new TypeError('bad focus'));

    await expect(call(CHANNELS.accountSetFocus, { accountId: ID, target: BOSS })).rejects.toThrow('bad focus');
  });
});

// The skills of the active account (stage 3b part 2 plan, 5.1).
describe('skilling', () => {
  it('ipc: gs:skilling:list gives the skills of the active account and null without one', async () => {
    const { call, engines } = setup();
    const nobody = setup({ activeId: null });

    expect(await call(CHANNELS.skillingList, 'stray')).toEqual({ accountId: ID, skills: [] });
    expect(engines.skills.mock.calls).toEqual([[ID]]);
    expect(await nobody.call(CHANNELS.skillingList)).toBeNull();
    expect(nobody.engines.skills).not.toHaveBeenCalled();
  });

  it('ipc: gs:skilling:get takes the key of a skill and nothing else', async () => {
    const { call, engines } = setup();
    const nobody = setup({ activeId: null });

    expect(await call(CHANNELS.skillingGet, { skill: 'mining', stray: 'left behind' })).toEqual({ accountId: ID, skill: { key: 'mining' } });
    // A skill that is trained by fighting has no page: that is for the engines to say.
    expect(await call(CHANNELS.skillingGet, { skill: 'attack' })).toBeNull();
    expect(engines.skill.mock.calls).toEqual([[ID, 'mining'], [ID, 'attack']]);
    expect(await nobody.call(CHANNELS.skillingGet, { skill: 'mining' })).toBeNull();
    expect(nobody.engines.skill).not.toHaveBeenCalled();

    engines.skill.mockClear();
    const refused = ['Mining', 'skilling:mining', 'mining\n', '__proto__', '', 7, null, undefined, ['mining']];
    for (const argument of [undefined, null, 'mining', ['mining'], {}, ...refused.map((skill) => ({ skill }))]) {
      const what = String(JSON.stringify(argument));
      await expect(call(CHANNELS.skillingGet, argument), what).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.skillingGet, argument), what).rejects.toThrow(CHANNELS.skillingGet);
      await expect(nobody.call(CHANNELS.skillingGet, argument), what).rejects.toThrow(TypeError);
    }
    expect(engines.skill).not.toHaveBeenCalled();
  });
});

// The progress views of the active account (the stage 3b part 1 plan, D21, 5.9).
describe('progress', () => {
  const VIEWS = [
    ['progressNext', 'progress', { accountId: ID, groups: [] }],
    ['progressFocus', 'focus', { accountId: ID, optional: null }],
    ['progressQuests', 'quests', { accountId: ID, rows: [] }],
    ['progressDiaries', 'diaries', { accountId: ID, areas: [] }],
    ['progressCombat', 'combat', { accountId: ID, tiers: [] }],
  ];

  it.each(VIEWS)('ipc: %s gives the view of the active account and null without one', async (key, method, view) => {
    const { call, engines } = setup();
    const nobody = setup({ activeId: null });

    expect(await call(CHANNELS[key], 'stray')).toEqual(view);
    expect(engines[method].mock.calls).toEqual([[ID]]);
    expect(await nobody.call(CHANNELS[key])).toBeNull();
    expect(nobody.engines[method]).not.toHaveBeenCalled();
  });

  it('ipc: gs:progress:goal gives the goal of the active account, null without one or for a goal the data has not', async () => {
    const { call, engines } = setup();
    const nobody = setup({ activeId: null });

    expect(await call(CHANNELS.progressGoal, { goalId: 'quest:cook-s-assistant', stray: 'left behind' })).toEqual({ accountId: ID, goal: { id: 'quest:cook-s-assistant' }, panel: null });
    expect(await call(CHANNELS.progressGoal, { goalId: 'quest:test-quest-of-no-dataset' })).toBeNull();
    expect(engines.goal.mock.calls).toEqual([[ID, 'quest:cook-s-assistant'], [ID, 'quest:test-quest-of-no-dataset']]);
    expect(await nobody.call(CHANNELS.progressGoal, { goalId: 'slayer:current' })).toBeNull();
    expect(nobody.engines.goal).not.toHaveBeenCalled();
  });

  it('ipc: gs:progress:goal refuses an id of another form or length', async () => {
    const { call, engines } = setup();
    const nobody = setup({ activeId: null });
    // Every kind of goal id, and the longest one may be.
    const taken = [
      'quest:cook-s-assistant', 'quest:recipe-for-disaster-another-cook-s-quest', 'diary:kourend-and-kebos:hard', 'ca:elite', 'unlock:fairy-rings',
      'learn:vorkath', 'farm:kril-tsutsaroth', 'skill:agility', 'slayer:current', "unlock:a b:c'd(e),f.g&h/i-j", `quest:${'a'.repeat(160)}`, `skill:${'a'.repeat(160)}`,
    ];
    for (const goalId of taken) await call(CHANNELS.progressGoal, { goalId });
    expect(engines.goal.mock.calls).toEqual(taken.map((goalId) => [ID, goalId]));

    const refused = [
      'slayer:other', 'slayer:', 'slayer:current ', 'boss:vorkath', 'quest:', 'quest:Cook', 'quest:cook\n', ' quest:cook', 'Quest:cook', 'bossLearn:vorkath',
      'quest:<b>', 'quest:a;b', `quest:${'a'.repeat(161)}`, 'cook-s-assistant', '', 7, null, undefined, ['quest:cook'], { id: 'quest:cook' },
    ];
    const malformed = [undefined, null, 'quest:cook-s-assistant', ['quest:cook-s-assistant'], {}, ...refused.map((goalId) => ({ goalId }))];
    engines.goal.mockClear();
    for (const argument of malformed) {
      const what = String(JSON.stringify(argument));
      await expect(call(CHANNELS.progressGoal, argument), what).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.progressGoal, argument), what).rejects.toThrow(CHANNELS.progressGoal);
      await expect(nobody.call(CHANNELS.progressGoal, argument), what).rejects.toThrow(TypeError);
    }
    expect(engines.goal).not.toHaveBeenCalled();
  });
});

// The Upgrades page of the active account (stage 3b part 2 plan, 5.1, and the rulings of 2026-12-12).
describe('upgrades', () => {
  it('ipc: gs:upgrades:get gives the upgrades of the active account and null without one', async () => {
    const { call, engines } = setup();
    const nobody = setup({ activeId: null });

    expect(await call(CHANNELS.upgradesGet, 'stray')).toEqual({ accountId: ID, state: 'ok', groups: [] });
    expect(engines.upgrades.mock.calls).toEqual([[ID]]);
    expect(await nobody.call(CHANNELS.upgradesGet)).toBeNull();
    expect(nobody.engines.upgrades).not.toHaveBeenCalled();
  });
});

// A view is drawn for one account and can still be on screen when another becomes the active
// one. What it stores then must not land with the account it was not shown for.
describe('the account a stored choice belongs to', () => {
  const VORKATH = 'boss:vorkath';
  const MELEE = 'Vorkath/Strategies#g1';
  const OTHER = 'rsn:iron tester';

  it('ipc: setManual and setup:choose change nothing for an account that is not the active one', async () => {
    const { call, store, engines } = setup();

    expect(await call(CHANNELS.accountSetManual, { accountId: OTHER, patch: { unusable: [4151] } })).toBeNull();
    expect(await call(CHANNELS.setupChoose, { accountId: OTHER, activityId: VORKATH, variantId: MELEE })).toBe(false);

    expect(store.setManual).not.toHaveBeenCalled();
    expect(engines.chooseVariant).not.toHaveBeenCalled();
    // Nothing is looked up for the other account either.
    expect(store.get).not.toHaveBeenCalled();

    // The same two calls for the account on screen go through.
    expect(await call(CHANNELS.accountSetManual, { accountId: ID, patch: { unusable: [4151] } })).toMatchObject({ manual: { unusable: [4151] } });
    expect(await call(CHANNELS.setupChoose, { accountId: ID, activityId: VORKATH, variantId: MELEE })).toBe(true);
    expect(store.setManual.mock.calls).toEqual([[ID, { unusable: [4151] }]]);
    expect(engines.chooseVariant.mock.calls).toEqual([[ID, VORKATH, MELEE]]);
  });

  it('an id is compared as it is written', async () => {
    const { call, store, engines } = setup();

    for (const accountId of [` ${ID}`, `${ID} `, ID.slice(0, -1), 'RSN:IRON TESTER']) {
      expect(await call(CHANNELS.accountSetManual, { accountId, patch: { unusable: [] } }), accountId).toBeNull();
      expect(await call(CHANNELS.setupChoose, { accountId, activityId: VORKATH, variantId: MELEE }), accountId).toBe(false);
    }
    expect(store.setManual).not.toHaveBeenCalled();
    expect(engines.chooseVariant).not.toHaveBeenCalled();
  });

  it('the longest account id the contract allows is taken', async () => {
    const longest = 'a'.repeat(200);
    const { call, store, engines } = setup({ activeId: longest });

    await call(CHANNELS.accountSetManual, { accountId: longest, patch: { unusable: [] } });
    await call(CHANNELS.setupChoose, { accountId: longest, activityId: VORKATH, variantId: MELEE });

    expect(store.setManual.mock.calls).toEqual([[longest, { unusable: [] }]]);
    expect(engines.chooseVariant.mock.calls).toEqual([[longest, VORKATH, MELEE]]);
  });

  it('ipc: slayer:choose refuses another account and a malformed choice, and answers false without an active account', async () => {
    const { call, engines, store } = setup();
    const nobody = setup({ activeId: null });

    // The view was drawn for an account that is no longer the active one: nothing is stored.
    expect(await call(CHANNELS.slayerChoose, { accountId: OTHER, choice: VORKATH })).toBe(false);
    expect(await nobody.call(CHANNELS.slayerChoose, { accountId: ID, choice: VORKATH })).toBe(false);
    expect(engines.chooseSlayerSetup).not.toHaveBeenCalled();
    expect(nobody.engines.chooseSlayerSetup).not.toHaveBeenCalled();
    expect(store.get).not.toHaveBeenCalled();

    // For the account on screen the choice goes to the engines, which say whether the task offers it.
    expect(await call(CHANNELS.slayerChoose, { accountId: ID, choice: VORKATH, stray: 'left behind' })).toBe(true);
    expect(await call(CHANNELS.slayerChoose, { accountId: ID, choice: 'generic' })).toBe(true);
    expect(await call(CHANNELS.slayerChoose, { accountId: ID, choice: 'monster:basilisk-knight' })).toBe(true);
    expect(await call(CHANNELS.slayerChoose, { accountId: ID, choice: 'boss:zulrah' })).toBe(false);
    expect(engines.chooseSlayerSetup.mock.calls).toEqual([[ID, VORKATH], [ID, 'generic'], [ID, 'monster:basilisk-knight'], [ID, 'boss:zulrah']]);

    const malformed = [
      undefined,
      null,
      VORKATH,
      [ID, VORKATH],
      { accountId: ID },
      { accountId: ID, choice: null },
      { accountId: ID, choice: '' },
      { accountId: ID, choice: 'Generic' },
      { accountId: ID, choice: 'vorkath' },
      { accountId: ID, choice: 'boss:Vorkath' },
      { accountId: ID, choice: 'quest:vorkath' },
      { accountId: ID, choice: `boss:${'a'.repeat(81)}` },
      { accountId: ID, choice: 7 },
      { accountId: ID, choice: { id: VORKATH } },
      // The choice alone names no account.
      { choice: VORKATH },
      { accountId: '', choice: VORKATH },
      { accountId: 'a'.repeat(201), choice: VORKATH },
    ];
    engines.chooseSlayerSetup.mockClear();
    for (const argument of malformed) {
      await expect(call(CHANNELS.slayerChoose, argument), JSON.stringify(argument)).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.slayerChoose, argument), JSON.stringify(argument)).rejects.toThrow(CHANNELS.slayerChoose);
      // Refused before the active account is looked at.
      await expect(nobody.call(CHANNELS.slayerChoose, argument), JSON.stringify(argument)).rejects.toThrow(TypeError);
    }
    expect(engines.chooseSlayerSetup).not.toHaveBeenCalled();
  });

  it.each(NO_ACCOUNT_IDS)('ipc: setManual and setup:choose reject an argument without an account id: %s', async (_what, accountId) => {
    const { call, store, engines } = setup();
    const manual = { accountId, patch: { unusable: [4151] } };
    const choice = { accountId, activityId: VORKATH, variantId: MELEE };

    await expect(call(CHANNELS.accountSetManual, manual)).rejects.toThrow(TypeError);
    await expect(call(CHANNELS.accountSetManual, manual)).rejects.toThrow(CHANNELS.accountSetManual);
    await expect(call(CHANNELS.setupChoose, choice)).rejects.toThrow(TypeError);
    await expect(call(CHANNELS.setupChoose, choice)).rejects.toThrow(CHANNELS.setupChoose);

    expect(store.setManual).not.toHaveBeenCalled();
    expect(engines.chooseVariant).not.toHaveBeenCalled();
  });

  it('a malformed id is refused while no account is active, too', async () => {
    const { call } = setup({ activeId: null });

    await expect(call(CHANNELS.accountSetManual, { patch: { unusable: [] } })).rejects.toThrow(TypeError);
    await expect(call(CHANNELS.setupChoose, { activityId: VORKATH, variantId: MELEE })).rejects.toThrow(TypeError);
  });
});

describe('sync, data and bank', () => {
  it('sync:refresh runs a cycle and returns its state', async () => {
    const { call, sync } = setup();

    expect(await call(CHANNELS.syncRefresh)).toMatchObject({ activeId: ID });
    expect(sync.refresh).toHaveBeenCalledTimes(1);
  });

  it('data:status gives the dataset status', async () => {
    const { call, datasets } = setup();

    expect(await call(CHANNELS.dataStatus)).toEqual(STATUS);
    expect(datasets.refresh).not.toHaveBeenCalled();
  });

  it('data:refresh refreshes every dataset and then gives the status', async () => {
    const { call, datasets, order } = setup();

    expect(await call(CHANNELS.dataRefresh, 'prices')).toEqual(STATUS);
    expect(datasets.refresh).toHaveBeenCalledWith(); // all of them, whatever the renderer sent along
    expect(order).toEqual(['refresh', 'status']);
  });

  it('bank:get gives the bank view of the active account', async () => {
    const { call, engines } = setup();

    expect(await call(CHANNELS.bankGet)).toEqual({ accountId: ID, slots: [] });
    expect(engines.bank).toHaveBeenCalledWith(ID);
  });

  it('bank:get is null while there is no active account', async () => {
    const { call, engines } = setup({ activeId: null });

    expect(await call(CHANNELS.bankGet)).toBeNull();
    expect(engines.bank).not.toHaveBeenCalled();
  });
});

describe('bosses and setups', () => {
  const VORKATH = 'boss:vorkath';
  const MELEE = 'Vorkath/Strategies#g1';

  it('bosses:list gives the list of the active account and null without one', async () => {
    const { call, engines } = setup();
    const nobody = setup({ activeId: null });

    expect(await call(CHANNELS.bossesList, 'stray')).toEqual({ accountId: ID, rows: [] });
    expect(engines.bosses.mock.calls).toEqual([[ID]]);
    expect(await nobody.call(CHANNELS.bossesList)).toBeNull();
    expect(nobody.engines.bosses).not.toHaveBeenCalled();
  });

  it('ipc: slayer:get gives the view of the active account and null without one', async () => {
    const { call, engines } = setup();
    const nobody = setup({ activeId: null });

    expect(await call(CHANNELS.slayerGet, 'stray')).toEqual({ accountId: ID, state: 'noTask' });
    expect(engines.slayer.mock.calls).toEqual([[ID]]);
    expect(await nobody.call(CHANNELS.slayerGet)).toBeNull();
    expect(nobody.engines.slayer).not.toHaveBeenCalled();
  });

  it('setup:get passes its argument on', async () => {
    const { call, engines } = setup();

    expect(await call(CHANNELS.setupGet, { activityId: VORKATH, variantId: null, onTask: false, monster: null })).toEqual({
      accountId: ID,
      asked: { activityId: VORKATH, variantId: null, onTask: false, monster: null },
    });
    await call(CHANNELS.setupGet, { activityId: VORKATH, variantId: MELEE, onTask: true, monster: null, stray: 'left behind' });

    // Only the four fields the engines take, whatever else the page sent along.
    expect(engines.setup.mock.calls).toEqual([
      [ID, { activityId: VORKATH, variantId: null, onTask: false, monster: null }],
      [ID, { activityId: VORKATH, variantId: MELEE, onTask: true, monster: null }],
    ]);
  });

  it('setup:get is null while there is no active account', async () => {
    const { call, engines } = setup({ activeId: null });

    expect(await call(CHANNELS.setupGet, { activityId: VORKATH, variantId: null, onTask: false, monster: null })).toBeNull();
    expect(engines.setup).not.toHaveBeenCalled();
  });

  it('ipc: setup:get takes the four kinds of activity id and refuses any other', async () => {
    const { call, engines } = setup();
    const asking = (activityId) => ({ activityId, variantId: null, onTask: false, monster: null });
    // A boss, a Slayer category in lower case, the task without data, a special monster, a skill or a place.
    const taken = [
      VORKATH, 'slayer:blue dragons', 'slayer:unknown', 'slayer:tzhaar', 'monster:basilisk-knight',
      `boss:${'a'.repeat(80)}`, `monster:${'a'.repeat(80)}`, `slayer:${'a'.repeat(80)}`,
      'skilling:mining', 'skilling:shooting-stars', `skilling:${'a'.repeat(80)}`,
    ];
    const refused = [
      'skilling:', 'skilling:Mining', 'skilling:shooting stars', `skilling:${'a'.repeat(81)}`, 'skill:mining', 'slayer:Blue Dragons', 'quest:x', `slayer:${'a'.repeat(81)}`, `monster:${'a'.repeat(81)}`, 'monster:a b', 'boss:a b',
      'slayer:blue-dragons', 'slayer:', 'monster:', 'slayer:blue dragons\n', ' slayer:trolls', 'generic', 'Slayer:trolls', "monster:k'ril",
    ];

    for (const activityId of taken) await call(CHANNELS.setupGet, asking(activityId));
    expect(engines.setup.mock.calls.map(([, asked]) => asked.activityId)).toEqual(taken);

    engines.setup.mockClear();
    for (const activityId of refused) {
      await expect(call(CHANNELS.setupGet, asking(activityId)), activityId).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.setupGet, asking(activityId)), activityId).rejects.toThrow(CHANNELS.setupGet);
      // A stored choice names an activity by the same form.
      await expect(call(CHANNELS.setupChoose, { accountId: ID, activityId, variantId: MELEE }), activityId).rejects.toThrow(TypeError);
    }
    expect(engines.setup).not.toHaveBeenCalled();
    expect(engines.chooseVariant).not.toHaveBeenCalled();

    // setup:choose takes the same four kinds.
    for (const activityId of taken) await call(CHANNELS.setupChoose, { accountId: ID, activityId, variantId: MELEE });
    expect(engines.chooseVariant.mock.calls).toEqual(taken.map((activityId) => [ID, activityId, MELEE]));
  });

  it('ipc: setup:get passes a monster on and refuses one that is no text or longer than 120 characters', async () => {
    const { call, engines } = setup();
    const asking = (monster) => ({ activityId: 'slayer:lizards', variantId: null, onTask: false, monster });
    const longest = 'm'.repeat(120);

    await call(CHANNELS.setupGet, asking('Desert Lizard'));
    await call(CHANNELS.setupGet, asking(longest));
    await call(CHANNELS.setupGet, asking(null));
    // A page title is passed on as it is: whether it is a monster of the task is for the engines to say.
    await call(CHANNELS.setupGet, asking('<b>Vorkath</b>'));
    expect(engines.setup.mock.calls.map(([, asked]) => asked.monster)).toEqual(['Desert Lizard', longest, null, '<b>Vorkath</b>']);

    engines.setup.mockClear();
    for (const monster of ['', 'm'.repeat(121), 7, true, ['Desert Lizard'], { page: 'Desert Lizard' }, undefined]) {
      await expect(call(CHANNELS.setupGet, asking(monster)), String(monster)).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.setupGet, asking(monster)), String(monster)).rejects.toThrow(CHANNELS.setupGet);
    }
    // Left out, as stage 2a sent the argument, is refused as well.
    await expect(call(CHANNELS.setupGet, { activityId: VORKATH, variantId: null, onTask: false })).rejects.toThrow(TypeError);
    expect(engines.setup).not.toHaveBeenCalled();
  });

  it.each([
    ['no argument', undefined],
    ['an argument that is no plain object', [VORKATH, null, false, null]],
    ['an activity id that is no text', { activityId: 7, variantId: null, onTask: false, monster: null }],
    ['an activity id of another kind', { activityId: 'quest:vorkath', variantId: null, onTask: false, monster: null }],
    ['an activity id with other characters', { activityId: 'boss:Vorkath', variantId: null, onTask: false, monster: null }],
    ['an activity id without a key', { activityId: 'boss:', variantId: null, onTask: false, monster: null }],
    ['an activity id that is too long', { activityId: `boss:${'a'.repeat(81)}`, variantId: null, onTask: false, monster: null }],
    ['a variant id that is a number', { activityId: VORKATH, variantId: 1, onTask: false, monster: null }],
    ['a variant id that is left out', { activityId: VORKATH, onTask: false, monster: null }],
    ['an empty variant id', { activityId: VORKATH, variantId: '', onTask: false, monster: null }],
    ['a variant id that is too long', { activityId: VORKATH, variantId: 'v'.repeat(201), onTask: false, monster: null }],
    ['an onTask that is a text', { activityId: VORKATH, variantId: null, onTask: 'true', monster: null }],
    ['an onTask that is left out', { activityId: VORKATH, variantId: null, monster: null }],
  ])('setup:get rejects a bad activity id, a variant id that is not a string or null, and an onTask that is not a boolean: %s', async (_what, argument) => {
    const { call, engines } = setup();

    await expect(call(CHANNELS.setupGet, argument)).rejects.toThrow(TypeError);
    await expect(call(CHANNELS.setupGet, argument)).rejects.toThrow(CHANNELS.setupGet);
    expect(engines.setup).not.toHaveBeenCalled();
  });

  it('setup:get takes the longest ids the contract allows', async () => {
    const { call, engines } = setup();
    const longest = { activityId: `boss:${'a'.repeat(80)}`, variantId: 'v'.repeat(200), onTask: true, monster: 'm'.repeat(120) };

    await call(CHANNELS.setupGet, longest);

    expect(engines.setup).toHaveBeenCalledWith(ID, longest);
  });

  // A set tab of the set alternative (its D22) is asked for and stored by its id, a variant id
  // like any other: 'set:<setId>@<baseId>' and 'switches:void@<baseId>', up to 200 characters.
  it('ipc: a tab id of 200 characters passes setup.get and setup.choose', async () => {
    const { call, engines } = setup();
    const set = `set:void@${'v'.repeat(191)}`; // 9 + 191 = 200
    const switches = `switches:void@${'v'.repeat(186)}`; // 14 + 186 = 200
    const tabs = [set, switches, 'set:crystal@Vorkath/Strategies#g0'];
    expect([set.length, switches.length]).toEqual([200, 200]);

    for (const variantId of tabs) {
      await call(CHANNELS.setupGet, { activityId: VORKATH, variantId, onTask: false, monster: null });
      expect(await call(CHANNELS.setupChoose, { accountId: ID, activityId: VORKATH, variantId })).toBe(true);
    }
    expect(engines.setup.mock.calls).toEqual(tabs.map((variantId) => [ID, { activityId: VORKATH, variantId, onTask: false, monster: null }]));
    expect(engines.chooseVariant.mock.calls).toEqual(tabs.map((variantId) => [ID, VORKATH, variantId]));

    // One character more is refused, as for every variant id.
    engines.setup.mockClear();
    engines.chooseVariant.mockClear();
    for (const variantId of [`${set}v`, `${switches}v`]) {
      await expect(call(CHANNELS.setupGet, { activityId: VORKATH, variantId, onTask: false, monster: null })).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.setupChoose, { accountId: ID, activityId: VORKATH, variantId })).rejects.toThrow(TypeError);
    }
    expect(engines.setup).not.toHaveBeenCalled();
    expect(engines.chooseVariant).not.toHaveBeenCalled();
  });

  it('setup:choose answers true or false and false without an active account', async () => {
    const { call, engines } = setup();
    const nobody = setup({ activeId: null });

    expect(await call(CHANNELS.setupChoose, { accountId: ID, activityId: VORKATH, variantId: MELEE })).toBe(true);
    expect(await call(CHANNELS.setupChoose, { accountId: ID, activityId: VORKATH, variantId: 'Vorkath/Strategies#gone' })).toBe(false);
    expect(engines.chooseVariant.mock.calls).toEqual([[ID, VORKATH, MELEE], [ID, VORKATH, 'Vorkath/Strategies#gone']]);
    expect(await nobody.call(CHANNELS.setupChoose, { accountId: ID, activityId: VORKATH, variantId: MELEE })).toBe(false);
    expect(nobody.engines.chooseVariant).not.toHaveBeenCalled();
  });

  // Getting there, plan 5.1: the way to a boss or a Slayer task, with the monster picked for it.
  it('ipc: travel:get takes a boss or a Slayer activity id and refuses slayer:unknown, monster: ids and a malformed option', async () => {
    const { call, engines } = setup();
    const nobody = setup({ activeId: null });
    const asking = (activityId, options = {}) => ({ activityId, options });

    expect(await call(CHANNELS.travelGet, { ...asking(VORKATH), stray: 'left behind' })).toEqual({ accountId: ID, asked: { activityId: VORKATH, monster: null } });
    expect(await nobody.call(CHANNELS.travelGet, asking(VORKATH))).toBeNull();
    expect(nobody.engines.travel).not.toHaveBeenCalled();

    // A boss, a Slayer category in lower case, the longest of each; a monster up to 200 characters,
    // passed on as it is: whether it is a monster of the task is for the engines to say.
    engines.travel.mockClear();
    const taken = [
      asking(VORKATH), asking('slayer:blue dragons'), asking(`boss:${'a'.repeat(80)}`), asking(`slayer:${'a'.repeat(80)}`),
      asking('slayer:lizards', { monster: 'Grimy Lizard' }), asking('slayer:lizards', { monster: 'm'.repeat(200) }), asking(VORKATH, { monster: '<b>Vorkath</b>' }),
    ];
    for (const argument of taken) await call(CHANNELS.travelGet, argument);
    expect(engines.travel.mock.calls).toEqual(taken.map(({ activityId, options }) => [ID, { activityId, monster: options.monster ?? null }]));

    const refusedIds = [
      'slayer:unknown', 'monster:basilisk-knight', 'monster:vorkath', 'quest:x', 'slayer:Blue Dragons', 'slayer:blue-dragons', 'boss:a b', 'boss:Vorkath',
      `boss:${'a'.repeat(81)}`, `slayer:${'a'.repeat(81)}`, 'boss:', 'slayer:', 'generic', ' boss:vorkath', 'boss:vorkath\n', '', 7, null, undefined,
    ];
    const refusedOptions = [
      undefined, null, [], 'Grimy Lizard', new Map([['monster', 'Grimy Lizard']]),
      { monster: '' }, { monster: 'm'.repeat(201) }, { monster: 7 }, { monster: null }, { monster: ['Grimy Lizard'] }, { monster: { page: 'Grimy Lizard' } },
      // A key the call does not know is no option of it.
      { onTask: true }, { monster: 'Grimy Lizard', variantId: 'x' },
    ];
    const malformed = [
      undefined, null, VORKATH, [VORKATH, {}],
      { activityId: VORKATH },
      ...refusedIds.map((activityId) => asking(activityId)),
      ...refusedOptions.map((options) => ({ activityId: 'slayer:lizards', options })),
    ];
    engines.travel.mockClear();
    for (const argument of malformed) {
      const what = String(JSON.stringify(argument));
      await expect(call(CHANNELS.travelGet, argument), what).rejects.toThrow(TypeError);
      await expect(call(CHANNELS.travelGet, argument), what).rejects.toThrow(CHANNELS.travelGet);
      // Refused before the active account is looked at.
      await expect(nobody.call(CHANNELS.travelGet, argument), what).rejects.toThrow(TypeError);
    }
    expect(engines.travel).not.toHaveBeenCalled();
  });

  it('ipc: travel:get logs a failure once per subject and rethrows it', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { call, engines } = setup();
    engines.travel.mockRejectedValue(new Error('planted fault'));

    for (let i = 0; i < 3; i += 1) {
      await expect(call(CHANNELS.travelGet, { activityId: VORKATH, options: {} })).rejects.toThrow('planted fault');
    }
    await expect(call(CHANNELS.travelGet, { activityId: 'slayer:lizards', options: { monster: 'Grimy Lizard' } })).rejects.toThrow('planted fault');
    await expect(call(CHANNELS.travelGet, { activityId: 'slayer:lizards', options: {} })).rejects.toThrow('planted fault');

    // Once for the boss, once for the task whatever monster is picked.
    expect(logged.mock.calls).toEqual([
      ['Could not work out the way to boss:vorkath:', 'planted fault'],
      ['Could not work out the way to slayer:lizards:', 'planted fault'],
    ]);
    logged.mockRestore();
  });

  it.each([
    ['no argument', undefined],
    ['two texts in a list', [VORKATH, MELEE]],
    ['three texts in a list', [ID, VORKATH, MELEE]],
    ['a bad activity id', { accountId: ID, activityId: 'vorkath', variantId: MELEE }],
    ['no variant', { accountId: ID, activityId: VORKATH, variantId: null }],
    ['an empty variant id', { accountId: ID, activityId: VORKATH, variantId: '' }],
    ['a variant id that is too long', { accountId: ID, activityId: VORKATH, variantId: 'v'.repeat(201) }],
    ['the two ids alone, as stage 2a sent them', { activityId: VORKATH, variantId: MELEE }],
  ])('setup:choose rejects %s', async (_what, argument) => {
    const { call, engines } = setup();

    await expect(call(CHANNELS.setupChoose, argument)).rejects.toThrow(TypeError);
    await expect(call(CHANNELS.setupChoose, argument)).rejects.toThrow(CHANNELS.setupChoose);
    expect(engines.chooseVariant).not.toHaveBeenCalled();
  });
});

describe('settings', () => {
  it('get gives the settings', async () => {
    const { call } = setup();

    expect(await call(CHANNELS.settingsGet)).toEqual(PAGE_SETTINGS);
  });

  it('set applies the patch and returns the new settings', async () => {
    const { call, settings } = setup();

    expect(await call(CHANNELS.settingsSet, { assumePotions: false })).toEqual({ ...PAGE_SETTINGS, assumePotions: false });
    expect(settings.set).toHaveBeenCalledWith({ assumePotions: false });
  });

  // They change through accounts.hide, accounts.show and accounts.remove, which also take a hidden
  // account out of the accounts the user chose and settle the account shown.
  it('set does not take the hidden accounts from the page', async () => {
    const { call, settings } = setup();

    const answer = await call(CHANNELS.settingsSet, { hiddenAccountIds: [ID], hiddenAccountNames: { [ID]: 'Test Main' }, assumePotions: false });

    expect(settings.set.mock.calls).toEqual([[{ assumePotions: false }]]);
    expect(answer).toEqual({ ...PAGE_SETTINGS, assumePotions: false });
  });

  it('set does not take from the page which build runs here, and takes the news it put away', async () => {
    const { call, settings } = setup();

    await call(CHANNELS.settingsSet, { installed: { version: '9.9.9', builtAt: 1, since: 1, previous: null }, newsSeen: '2.1.0' });

    expect(settings.set.mock.calls).toEqual([[{ newsSeen: '2.1.0' }]]);
  });

  it('set does not take from the page which update is being installed', async () => {
    const { call, settings } = setup();

    await call(CHANNELS.settingsSet, { updateInstalling: '9.9.9', newsSeen: '2.1.0' });

    expect(settings.set.mock.calls).toEqual([[{ newsSeen: '2.1.0' }]]);
  });

  it('set does not take the unlock record or the owner override from the page', async () => {
    const { call, settings } = setup();

    await call(CHANNELS.settingsSet, { unlock: { key: 'forged' }, ownerUnlock: true, newsSeen: '2.1.0' });

    expect(settings.set.mock.calls).toEqual([[{ newsSeen: '2.1.0' }]]);
  });

  it('set drops a premium theme while locked, and keeps a free one', async () => {
    const { call, settings } = setup();

    await call(CHANNELS.settingsSet, { theme: 'ember', newsSeen: '2.1.0' });
    await call(CHANNELS.settingsSet, { theme: 'frost' });
    await call(CHANNELS.settingsSet, { theme: 'default' });

    expect(settings.set.mock.calls).toEqual([[{ newsSeen: '2.1.0' }], [{}], [{ theme: 'default' }]]);
  });

  it('set keeps a premium theme when unlocked, and without a licensing service (a smoke run)', async () => {
    for (const options of [{ unlocked: true }, { withLicensing: false }]) {
      const { call, settings } = setup(options);
      await call(CHANNELS.settingsSet, { theme: 'ember' });
      expect(settings.set.mock.calls).toEqual([[{ theme: 'ember' }]]);
    }
  });

  // sync.select refuses a hidden account. As the choice of the page it would say "Always using"
  // while nothing it names is shown, and come back unasked once the account is shown again.
  it('set leaves out a manual choice or a default that names a hidden account', async () => {
    const HIDDEN = '7300000000000000001';
    const { call, settings, sync } = setup({ saved: { hiddenAccountIds: [HIDDEN], hiddenAccountNames: { [HIDDEN]: 'Alt Account' } } });

    const answer = await call(CHANNELS.settingsSet, { selectedAccountId: HIDDEN, defaultAccountId: HIDDEN, assumePotions: false });

    expect(settings.set.mock.calls).toEqual([[{ assumePotions: false }]]);
    expect(answer).toMatchObject({ selectedAccountId: null, defaultAccountId: null });
    expect(sync.refresh).not.toHaveBeenCalled();
    // An account that is shown, and none, are taken as before.
    await call(CHANNELS.settingsSet, { selectedAccountId: null, defaultAccountId: ID });
    expect(settings.set).toHaveBeenLastCalledWith({ selectedAccountId: null, defaultAccountId: ID });
  });

  it.each([
    ['runeliteDir', 'D:\\Games\\RuneLite'],
    ['selectedAccountId', ID],
    ['defaultAccountId', ID],
  ])('set starts a sync cycle when %s changes', async (key, value) => {
    const { call, sync } = setup();

    await call(CHANNELS.settingsSet, { [key]: value });

    expect(sync.refresh).toHaveBeenCalledTimes(1);
  });

  it('set starts no sync cycle for a setting sync does not read', async () => {
    const { call, sync } = setup();

    await call(CHANNELS.settingsSet, { assumePotions: false });
    // How a setup is shown changes nothing about what is read from RuneLite.
    expect(await call(CHANNELS.settingsSet, { setupMode: 'recommended' })).toMatchObject({ setupMode: 'recommended' });
    await call(CHANNELS.settingsSet, { slayerAutoOpen: false });
    // Nor does the order the boss list is shown in.
    expect(await call(CHANNELS.settingsSet, { bossSort: 'state' })).toMatchObject({ bossSort: 'state' });

    expect(sync.refresh).not.toHaveBeenCalled();
  });

  // The settings of the Wilderness rule (the Wilderness plan's 5.8): the channel is unchanged and
  // hands them to the store, which keeps the valid ones. Nothing RuneLite is read from changes.
  it('ipc: settings.set passes the Wilderness settings to the store', async () => {
    const { call, settings, sync } = setup();
    const patch = { wildernessKept: 0, wildernessLimit: 50000, wildernessRiskOff: ['boss:vetion', 'slayer:greater demons'] };

    expect(await call(CHANNELS.settingsSet, patch)).toEqual({ ...PAGE_SETTINGS, ...patch });

    expect(settings.set.mock.calls).toEqual([[patch]]);
    expect(sync.refresh).not.toHaveBeenCalled();
  });

  it('set passes the bundle of the portfolio to the store, as it does that of the trade alerts', async () => {
    const { call, settings, sync } = setup();
    const patch = { portfolio: { ...SETTINGS.portfolio, alerts: true, idleDays: 60 }, tradingAlerts: { ...SETTINGS.tradingAlerts, enabled: true } };

    expect(await call(CHANNELS.settingsSet, patch)).toEqual({ ...PAGE_SETTINGS, ...patch });

    expect(settings.set.mock.calls).toEqual([[patch]]);
    expect(sync.refresh).not.toHaveBeenCalled();
  });

  // The fake above answers with this constant. If it drifts from what the app really stores,
  // these tests pass against settings no user has.
  it('are tested here in the shape the settings store gives them', () => {
    expect(SETTINGS).toEqual(DEFAULT_SETTINGS);
  });

  it('set starts no sync cycle when the value stays what it was', async () => {
    const { call, sync } = setup();

    await call(CHANNELS.settingsSet, { runeliteDir: null, selectedAccountId: null });

    expect(sync.refresh).not.toHaveBeenCalled();
  });

  it('set does not wait for the sync cycle it starts', async () => {
    const { call, sync } = setup();
    sync.refresh.mockReturnValue(new Promise(() => {})); // a cycle that never ends

    expect(await call(CHANNELS.settingsSet, { runeliteDir: 'D:\\Games\\RuneLite' })).toMatchObject({
      runeliteDir: 'D:\\Games\\RuneLite',
    });
  });

  it('set still starts the cycle when the file could not be saved, and reports the failure', async () => {
    const { call, sync } = setup({ saveFails: true });

    await expect(call(CHANNELS.settingsSet, { runeliteDir: 'D:\\Games\\RuneLite' })).rejects.toThrow('EPERM');
    // The change is in effect for this session, so sync has to see it.
    expect(sync.refresh).toHaveBeenCalledTimes(1);
  });

  it.each([[undefined], [null], ['runeliteDir'], [7], [[{ assumePotions: false }]]])(
    'set refuses %j, which is not a plain object',
    async (value) => {
      const { call, settings } = setup();

      await expect(call(CHANNELS.settingsSet, value)).rejects.toThrow(TypeError);
      expect(settings.set).not.toHaveBeenCalled();
    },
  );
});

describe('setup:copy', () => {
  const items = { worn: { weapon: 4151 }, inventory: [{ id: 385, qty: 1 }, ...Array(27).fill(null)], runes: [], rest: [] };

  it('copies a setup in either of the two forms for RuneLite', async () => {
    const { call, copyText } = setup();
    for (const text of [inventorySetupsText('Vorkath - Melee', items), bankTagText('Vorkath - Melee', items)]) {
      expect(await call(CHANNELS.setupCopy, text)).toBe(true);
      expect(copyText).toHaveBeenLastCalledWith(text);
    }
  });

  it.each([null, 7, '', 'some text', '{"setup":{}}', 'banktags,1,Name,4151', `${bankTagText('x', items)}\nmore`, '{"setup":'])('refuses %s', async (text) => {
    const { call, copyText } = setup();
    await expect(async () => call(CHANNELS.setupCopy, text)).rejects.toThrow(TypeError);
    expect(copyText).not.toHaveBeenCalled();
  });

  it('answers false where the clipboard refuses', async () => {
    const { call, copyText } = setup();
    copyText.mockImplementation(() => {
      throw new Error('the clipboard is in use');
    });
    expect(await call(CHANNELS.setupCopy, bankTagText('x', items))).toBe(false);
  });
});

describe('updateInstall', () => {
  it('runs the one-click update when asked', () => {
    const { call, installUpdate } = setup();

    call(CHANNELS.updateInstall);
    expect(installUpdate).toHaveBeenCalledTimes(1);
  });

  it('runs a manual update check when asked', () => {
    const { call, checkUpdate } = setup();

    call(CHANNELS.updateCheck);
    expect(checkUpdate).toHaveBeenCalledTimes(1);
  });
});

describe('openExternal', () => {
  it('opens an allowed URL in its normalised form and returns true', async () => {
    const { call, openExternal } = setup();

    expect(await call(CHANNELS.openExternal, 'https://oldschool.runescape.wiki/w/Abyssal whip')).toBe(true);
    expect(openExternal).toHaveBeenCalledWith('https://oldschool.runescape.wiki/w/Abyssal%20whip');
  });

  it.each([
    ['http://oldschool.runescape.wiki/w/Vorkath'],
    ['https://oldschool.runescape.wiki.evil.com/'],
    ['file:///C:/Windows/System32/calc.exe'],
    [undefined],
    [null],
    [{ url: 'https://runelite.net/' }],
  ])('returns false for %j and opens nothing', async (value) => {
    const { call, openExternal } = setup();

    expect(await call(CHANNELS.openExternal, value)).toBe(false);
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('returns false when the system could not open the URL', async () => {
    const { call, openExternal } = setup();
    openExternal.mockRejectedValue(new Error('no application is registered for https'));

    expect(await call(CHANNELS.openExternal, 'https://runelite.net/')).toBe(false);
  });
});

describe('licensing', () => {
  it('settingsGet does not hand the raw license key to the page', async () => {
    const { call } = setup({ saved: { unlock: { key: 'SECRET-KEY', verifiedAt: 1 }, ownerUnlock: true } });

    const answer = await call(CHANNELS.settingsGet);

    expect(JSON.stringify(answer)).not.toContain('SECRET-KEY');
    expect(answer).not.toHaveProperty('unlock');
    expect(answer.ownerUnlock).toBe(true);
  });

  it('licenseGet answers the status of the service', async () => {
    const { call, licensing } = setup();

    expect(await call(CHANNELS.licenseGet)).toEqual({ unlocked: false, owner: false, hasLicense: false });
    expect(licensing.status).toHaveBeenCalledTimes(1);
  });

  it('licenseActivate and licenseOverride hand their string to the service', async () => {
    const { call, licensing } = setup();

    expect(await call(CHANNELS.licenseActivate, 'KEY-1')).toEqual({ ok: true, unlocked: true });
    expect(await call(CHANNELS.licenseOverride, 'passphrase')).toEqual({ ok: true, owner: true, unlocked: true });
    expect(licensing.activate.mock.calls).toEqual([['KEY-1']]);
    expect(licensing.setOwnerOverride.mock.calls).toEqual([['passphrase']]);
  });

  it.each([[CHANNELS.licenseActivate], [CHANNELS.licenseOverride]])('%s refuses what is not a string', async (channel) => {
    const { call, licensing } = setup();

    for (const bad of [undefined, null, 5, { key: 'x' }, ['x']]) {
      await expect(call(channel, bad)).rejects.toThrow(TypeError);
    }
    expect(licensing.activate).not.toHaveBeenCalled();
    expect(licensing.setOwnerOverride).not.toHaveBeenCalled();
  });

  it('without a licensing service (a smoke run) the status is unlocked, like the engines, and unlocking does nothing', async () => {
    const { call } = setup({ withLicensing: false });

    expect(await call(CHANNELS.licenseGet)).toEqual({ unlocked: true, owner: false, hasLicense: false });
    expect(await call(CHANNELS.licenseActivate, 'KEY-1')).toEqual({ ok: false, reason: 'unavailable', unlocked: false });
    expect(await call(CHANNELS.licenseOverride, 'passphrase')).toEqual({ ok: false, owner: false, unlocked: false });
  });
});

describe('playstyle', () => {
  it('playstyle:get returns the advisor view for the active account, null with none', async () => {
    const { call, engines } = setup();
    expect(await call(CHANNELS.playstyleGet)).toMatchObject({ accountId: ID, lanes: { ready: [], almost: [], discovery: [], snoozed: [] } });
    expect(engines.playstyle).toHaveBeenCalledWith(ID);
    const nobody = setup({ activeId: null });
    expect(await nobody.call(CHANNELS.playstyleGet)).toBeNull();
  });

  it('setPreferences stores the patch for the active account and answers with the preferences', async () => {
    const { call, store } = setup();
    expect(await call(CHANNELS.playstyleSetPreferences, { accountId: ID, preferences: { style: 'magic' } })).toEqual({ style: 'magic' });
    expect(store.setPlaystylePreferences).toHaveBeenCalledWith(ID, { style: 'magic' });
  });

  it('setPreferences changes nothing for a non-active account', async () => {
    const { call, store } = setup();
    expect(await call(CHANNELS.playstyleSetPreferences, { accountId: 'rsn:other', preferences: { style: 'magic' } })).toBeNull();
    expect(store.setPlaystylePreferences).not.toHaveBeenCalled();
  });

  it('decide appends an accept/postpone and a reject with a reason', async () => {
    const { call, store } = setup();
    expect(await call(CHANNELS.playstyleDecide, { accountId: ID, target: 'zulrah', action: 'accept' })).toEqual([{ ts: 1, target: 'zulrah', action: 'accept' }]);
    expect(store.appendPlaystyleDecision).toHaveBeenCalledWith(ID, { target: 'zulrah', action: 'accept' });
    await call(CHANNELS.playstyleDecide, { accountId: ID, target: 'tob', action: 'reject', reason: 'taste' });
    expect(store.appendPlaystyleDecision).toHaveBeenLastCalledWith(ID, { target: 'tob', action: 'reject', reason: 'taste' });
  });

  it('decide refuses a bad target, a bad action, a reject with no/bad reason, and a reason on a non-reject', async () => {
    const { call, store } = setup();
    const channel = CHANNELS.playstyleDecide;
    await expect(call(channel, { accountId: ID, target: 'Not A Key!', action: 'accept' })).rejects.toThrow(TypeError);
    await expect(call(channel, { accountId: ID, target: 'zulrah', action: 'maybe' })).rejects.toThrow(TypeError);
    await expect(call(channel, { accountId: ID, target: 'zulrah', action: 'reject' })).rejects.toThrow(TypeError);
    await expect(call(channel, { accountId: ID, target: 'zulrah', action: 'reject', reason: 'nope' })).rejects.toThrow(TypeError);
    await expect(call(channel, { accountId: ID, target: 'zulrah', action: 'accept', reason: 'taste' })).rejects.toThrow(TypeError);
    expect(store.appendPlaystyleDecision).not.toHaveBeenCalled();
  });

  it('undecide removes a list of accept/postpone actions, and refuses anything else', async () => {
    const { call, store } = setup();
    const channel = CHANNELS.playstyleUndecide;
    expect(await call(channel, { accountId: ID, target: 'tob', actions: ['accept', 'postpone'] })).toEqual([]); // Bring back
    expect(store.removePlaystyleDecision).toHaveBeenCalledWith(ID, 'tob', ['accept', 'postpone']);
    await call(channel, { accountId: ID, target: 'zulrah', actions: ['accept'] }); // un-plan
    expect(store.removePlaystyleDecision).toHaveBeenLastCalledWith(ID, 'zulrah', ['accept']);
    // a reject is a firm fact; an empty list, a non-array, a bad element, or a bad target are refused
    await expect(call(channel, { accountId: ID, target: 'zulrah', actions: ['reject'] })).rejects.toThrow(TypeError);
    await expect(call(channel, { accountId: ID, target: 'zulrah', actions: [] })).rejects.toThrow(TypeError);
    await expect(call(channel, { accountId: ID, target: 'zulrah', actions: 'accept' })).rejects.toThrow(TypeError);
    await expect(call(channel, { accountId: ID, target: 'zulrah', actions: ['accept', 'maybe'] })).rejects.toThrow(TypeError);
    await expect(call(channel, { accountId: ID, target: 'Not A Key!', actions: ['accept'] })).rejects.toThrow(TypeError);
    expect(store.removePlaystyleDecision).toHaveBeenCalledTimes(2);
  });

  it('undecide changes nothing for a non-active account', async () => {
    const { call, store } = setup();
    expect(await call(CHANNELS.playstyleUndecide, { accountId: 'rsn:other', target: 'tob', actions: ['postpone'] })).toBeNull();
    expect(store.removePlaystyleDecision).not.toHaveBeenCalled();
  });

  it('setDoing toggles a boss key, and refuses a non-boolean', async () => {
    const { call, store } = setup();
    expect(await call(CHANNELS.playstyleSetDoing, { accountId: ID, key: 'zulrah', on: true })).toEqual(['zulrah']);
    expect(store.setPlaystyleDoing).toHaveBeenCalledWith(ID, 'zulrah', true);
    await expect(call(CHANNELS.playstyleSetDoing, { accountId: ID, key: 'zulrah', on: 'yes' })).rejects.toThrow(TypeError);
  });

  it('setFavourites writes the whole list and refuses a non-boss-key or an oversized list', async () => {
    const { call, store } = setup();
    expect(await call(CHANNELS.playstyleSetFavourites, { accountId: ID, keys: ['vorkath', 'zulrah'] })).toEqual(['vorkath', 'zulrah']);
    expect(store.setPlaystyleFavourites).toHaveBeenCalledWith(ID, ['vorkath', 'zulrah']);
    await expect(call(CHANNELS.playstyleSetFavourites, { accountId: ID, keys: ['Not A Key!'] })).rejects.toThrow(TypeError);
    await expect(call(CHANNELS.playstyleSetFavourites, { accountId: ID, keys: 'vorkath' })).rejects.toThrow(TypeError);
    // Bounded like the other array inputs: an over-cap list is refused before the store is touched.
    await expect(call(CHANNELS.playstyleSetFavourites, { accountId: ID, keys: Array.from({ length: 301 }, (_, i) => `boss-${i}`) })).rejects.toThrow(TypeError);
  });

  it('clear accepts the three scopes and refuses another', async () => {
    const { call, store } = setup();
    await call(CHANNELS.playstyleClear, { accountId: ID, scope: 'all' });
    expect(store.clearPlaystyle).toHaveBeenCalledWith(ID, 'all');
    await expect(call(CHANNELS.playstyleClear, { accountId: ID, scope: 'everything' })).rejects.toThrow(TypeError);
  });
});

describe('GE trading', () => {
  it('trading:get asks for the active account, whatever the page sends; null with none', async () => {
    const { call, engines } = setup();

    expect(await call(CHANNELS.tradingGet, { accountId: 'rsn:other' })).toEqual({ accountId: ID, rows: [] });
    expect(engines.geTrading.mock.calls).toEqual([[ID]]);
    const nobody = setup({ activeId: null });
    expect(await nobody.call(CHANNELS.tradingGet)).toBeNull();
    expect(nobody.engines.geTrading).not.toHaveBeenCalled();
  });

  it.each(['6h', '24h', '7d', '30d', '6m', '1y'])('trading:series passes a lookback of %s for the active account', async (lookback) => {
    const { call, engines } = setup();

    expect(await call(CHANNELS.tradingSeries, { accountId: 'rsn:other', id: 4151, lookback })).toEqual({ id: 4151, lookback, timestep: 300, points: [] });
    expect(engines.geTradingSeries.mock.calls).toEqual([[ID, 4151, lookback]]);
  });

  it('trading:series answers null with no active account', async () => {
    const { call, engines } = setup({ activeId: null });

    expect(await call(CHANNELS.tradingSeries, { id: 4151, lookback: '24h' })).toBeNull();
    expect(engines.geTradingSeries).not.toHaveBeenCalled();
  });

  it.each([
    ['no object', undefined],
    ['an id as text', { id: '4151', lookback: '24h' }],
    ['an id of 0', { id: 0, lookback: '24h' }],
    ['a negative id', { id: -1, lookback: '24h' }],
    ['a fraction', { id: 1.5, lookback: '24h' }],
    ['an unsafe id', { id: 2 ** 53, lookback: '24h' }],
    ['no lookback', { id: 4151 }],
    ['another lookback', { id: 4151, lookback: '2y' }],
    ['a lookback with more', { id: 4151, lookback: '24h&id=2' }],
  ])('trading:series refuses %s', async (_what, asked) => {
    const { call, engines } = setup();

    await expect(call(CHANNELS.tradingSeries, asked)).rejects.toThrow(TypeError);
    expect(engines.geTradingSeries).not.toHaveBeenCalled();
  });

  it('trading:series answers with an error and no points when the fetch fails', async () => {
    const { call, engines } = setup();
    engines.geTradingSeries.mockRejectedValueOnce(new Error('offline'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await call(CHANNELS.tradingSeries, { id: 4151, lookback: '7d' })).toEqual({ id: 4151, lookback: '7d', error: 'unavailable' });
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });
});

describe('GE trading watchlist', () => {
  const held = [{ id: 4151, addedAt: 1 }];
  const watching = (options) => {
    const made = setup(options);
    const answer = async () => ({ manual: { trading: { watchlist: held } } });
    made.store.setTradeWatch = vi.fn(answer);
    made.store.removeTradeWatch = vi.fn(answer);
    return made;
  };

  it('trading:watch writes to the active account, whatever the page sends', async () => {
    const { call, store } = watching();

    expect(await call(CHANNELS.tradingWatch, { accountId: 'rsn:other', itemId: 4151, addedAt: 5 })).toEqual(held);
    expect(store.setTradeWatch.mock.calls).toEqual([[ID, 4151, {}]]);
  });

  it('trading:watch passes on a note cut to 200 characters and targets of 0 or more, null to clear', async () => {
    const { call, store } = watching();

    await call(CHANNELS.tradingWatch, { itemId: 4151, note: 'x'.repeat(500), targetBuy: 0, targetSell: 3000000000 });
    await call(CHANNELS.tradingWatch, { itemId: 4151, note: null, targetBuy: null });
    await call(CHANNELS.tradingWatch, { itemId: 4151, note: 5, targetBuy: -1, targetSell: Infinity });
    expect(store.setTradeWatch.mock.calls.map((each) => each[2])).toEqual([
      { note: 'x'.repeat(200), targetBuy: 0, targetSell: 3000000000 },
      { note: null, targetBuy: null },
      {},
    ]);
  });

  it('trading:unwatch removes by item id from the active account', async () => {
    const { call, store } = watching();

    expect(await call(CHANNELS.tradingUnwatch, { accountId: 'rsn:other', itemId: 4151 })).toEqual(held);
    expect(store.removeTradeWatch.mock.calls).toEqual([[ID, 4151]]);
  });

  it.each(['tradingWatch', 'tradingUnwatch'])('%s refuses a bad item id and changes nothing', async (name) => {
    const { call, store } = watching();

    for (const asked of [undefined, {}, { itemId: '4151' }, { itemId: 0 }, { itemId: -1 }, { itemId: 1.5 }, { itemId: 2 ** 53 }]) {
      await expect(call(CHANNELS[name], asked)).rejects.toThrow(TypeError);
    }
    expect(store.setTradeWatch).not.toHaveBeenCalled();
    expect(store.removeTradeWatch).not.toHaveBeenCalled();
  });

  // The page of a locked app or of an ironman offers no star, but the channel can be called without it.
  it.each([
    ['tradingWatch', { locked: true }],
    ['tradingWatch', { ironman: true }],
    ['tradingWatch', { noPrices: { market: 'hardcore' } }],
    ['tradingUnwatch', { locked: true }],
    ['tradingUnwatch', { ironman: true }],
    ['tradingUnwatch', { noPrices: { market: 'unknown' } }],
  ])('%s answers %o for an account the engine refuses, and changes nothing', async (name, refusal) => {
    const { call, store, engines } = watching();
    engines.geTradingRefusal.mockReturnValue(refusal);

    expect(await call(CHANNELS[name], { accountId: 'rsn:other', itemId: 4151 })).toEqual(refusal);
    expect(engines.geTradingRefusal.mock.calls).toEqual([[ID]]);
    expect(store.setTradeWatch).not.toHaveBeenCalled();
    expect(store.removeTradeWatch).not.toHaveBeenCalled();
  });

  it.each(['tradingWatch', 'tradingUnwatch'])('%s answers null with no active account', async (name) => {
    const { call, store } = watching({ activeId: null });

    expect(await call(CHANNELS[name], { itemId: 4151 })).toBeNull();
    expect(store.setTradeWatch).not.toHaveBeenCalled();
    expect(store.removeTradeWatch).not.toHaveBeenCalled();
  });
});

describe('GE trading: one item, search and the recorded trades', () => {
  const OTHER = 'rsn:other';

  it('read for the active account, whatever the page sends', async () => {
    const { call, trading } = setup();

    await call(CHANNELS.tradingItem, { accountId: OTHER, itemId: 4151 });
    await call(CHANNELS.tradingSearch, 'whip');
    await call(CHANNELS.tradingTrades);
    await call(CHANNELS.tradingTrades, { accountId: OTHER, itemId: 4151, all: true, more: 1 });
    expect(trading.item.mock.calls).toEqual([[ID, 4151]]);
    expect(trading.search.mock.calls).toEqual([[ID, 'whip']]);
    await call(CHANNELS.tradingTrades, { tradeId: 't1' });
    expect(trading.trades.mock.calls).toEqual([[ID, { itemId: null, all: false, tradeId: null }], [ID, { itemId: 4151, all: true, tradeId: null }], [ID, { itemId: null, all: false, tradeId: 't1' }]]);
  });

  it('answer null with no active account', async () => {
    const { call, trading } = setup({ activeId: null });

    expect(await call(CHANNELS.tradingItem, { itemId: 4151 })).toBeNull();
    expect(await call(CHANNELS.tradingSearch, 'whip')).toBeNull();
    expect(await call(CHANNELS.tradingTrades)).toBeNull();
    for (const method of Object.values(trading)) expect(method).not.toHaveBeenCalled();
  });

  it('trading:trades says when the file cannot be read, and never answers with an empty list then', async () => {
    const { call, trading } = setup();
    trading.trades.mockRejectedValueOnce(Object.assign(new Error('C:/somewhere/secret.json'), { code: 'EBUSY' }));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await call(CHANNELS.tradingTrades)).toEqual({ error: 'unavailable' });
    expect(logged.mock.calls.flat().join(' ')).not.toContain('secret');
    logged.mockRestore();
  });

  it.each([
    ['tradingItem', undefined],
    ['tradingItem', { itemId: '4151' }],
    ['tradingSearch', undefined],
    ['tradingSearch', 5],
    ['tradingSearch', 'x'.repeat(101)],
    ['tradingTrades', 'all'],
    ['tradingTrades', { itemId: 0 }],
    ['tradingTrades', { all: 'yes' }],
    ['tradingTrades', { tradeId: 5 }],
  ])('%s refuses %j', async (name, asked) => {
    const { call, trading } = setup();

    await expect(call(CHANNELS[name], asked)).rejects.toThrow(TypeError);
    for (const method of Object.values(trading)) expect(method).not.toHaveBeenCalled();
  });

  const CHANGES = [
    ['tradingStart', 'start', { itemId: 4151, plan: { buy: 1000, sell: 1100, quantity: 5 } }],
    ['tradingStart', 'start', { itemId: 4151, plan: null }],
    ['tradingRecord', 'record', { tradeId: 't1', side: 'buy', quantity: 5, price: 1000 }],
    ['tradingRecord', 'record', { tradeId: 't1', side: 'sell', quantity: 5, price: 1000, at: 1_800_000_000_000 }],
    ['tradingTakeBack', 'takeBack', { tradeId: 't1', fillId: 'f1' }],
    ['tradingFinish', 'finish', { tradeId: 't1' }],
    ['tradingReopen', 'reopen', { tradeId: 't1' }],
    ['tradingRemove', 'remove', { tradeId: 't1' }],
  ];

  it.each(CHANGES)('%s passes on what it knows of, for the account the page names when that is the active one', async (name, method, asked) => {
    const { call, trading } = setup();

    expect(await call(CHANNELS[name], { accountId: ID, ...asked, more: 'stray' })).toEqual({ accountId: ID });
    expect(trading[method].mock.calls).toEqual([[ID, asked]]);
  });

  it.each(CHANGES)('%s changes nothing for another account, or without an active one', async (name, method, asked) => {
    const { call, trading } = setup();
    expect(await call(CHANNELS[name], { accountId: OTHER, ...asked })).toBeNull();
    expect(trading[method]).not.toHaveBeenCalled();

    const nobody = setup({ activeId: null });
    expect(await nobody.call(CHANNELS[name], { accountId: ID, ...asked })).toBeNull();
    expect(nobody.trading[method]).not.toHaveBeenCalled();
  });

  it.each([
    ['tradingStart', { itemId: 0, plan: null }],
    ['tradingStart', { itemId: 4151, plan: { buy: '1000', sell: 1100, quantity: 5 } }],
    ['tradingStart', { itemId: 4151, plan: [] }],
    ['tradingRecord', { tradeId: 't1', side: 'both', quantity: 5, price: 1000 }],
    ['tradingRecord', { tradeId: 't1', side: 'buy', quantity: '5', price: 1000 }],
    ['tradingRecord', { tradeId: 't1', side: 'buy', quantity: 5, price: null }],
    ['tradingRecord', { tradeId: 't1', side: 'buy', quantity: 5, price: 1000, at: 'now' }],
    ['tradingRecord', { tradeId: '', side: 'buy', quantity: 5, price: 1000 }],
    ['tradingTakeBack', { tradeId: 't1' }],
    ['tradingFinish', { tradeId: 5 }],
    ['tradingReopen', { tradeId: 'x'.repeat(101) }],
    ['tradingRemove', {}],
  ])('%s refuses %j', async (name, asked) => {
    const { call, trading } = setup();

    await expect(call(CHANNELS[name], { accountId: ID, ...asked })).rejects.toThrow(TypeError);
    await expect(call(CHANNELS[name], asked)).rejects.toThrow(TypeError);
    await expect(call(CHANNELS[name], undefined)).rejects.toThrow(TypeError);
    for (const method of Object.values(trading)) expect(method).not.toHaveBeenCalled();
  });

  it('trading:testAlert shows one alert, for an account that may use GE Trading alone', async () => {
    const { call, testAlert, engines } = setup();
    expect(await call(CHANNELS.tradingTestAlert, 'stray')).toEqual({ shown: true });
    expect(testAlert.mock.calls).toEqual([[]]);

    engines.geTradingRefusal.mockReturnValue({ locked: true });
    expect(await call(CHANNELS.tradingTestAlert)).toEqual({ locked: true });
    const nobody = setup({ activeId: null });
    expect(await nobody.call(CHANNELS.tradingTestAlert)).toBeNull();
    expect(testAlert).toHaveBeenCalledTimes(1);
    expect(nobody.testAlert).not.toHaveBeenCalled();
  });
});

describe('the portfolio', () => {
  const OTHER = 'rsn:other';

  it('is read for the active account, whatever the page sends', async () => {
    const { call, portfolio } = setup();

    expect(await call(CHANNELS.portfolioGet, { accountId: OTHER })).toEqual({ accountId: ID });
    expect(await call(CHANNELS.portfolioItem, { accountId: OTHER, key: "craw's bow" })).toEqual({ accountId: ID });
    expect(portfolio.view.mock.calls).toEqual([[ID]]);
    expect(portfolio.item.mock.calls).toEqual([[ID, "craw's bow"]]);
  });

  it('is null with no active account', async () => {
    const { call, portfolio } = setup({ activeId: null });

    expect(await call(CHANNELS.portfolioGet)).toBeNull();
    expect(await call(CHANNELS.portfolioItem, { key: 'abyssal whip' })).toBeNull();
    for (const method of Object.values(portfolio)) expect(method).not.toHaveBeenCalled();
  });

  it.each([[undefined], [null], ['abyssal whip'], [{}], [{ key: 4151 }], [{ key: '' }], [{ key: 'x'.repeat(201) }]])('portfolio:item refuses %j', async (asked) => {
    const { call, portfolio } = setup();

    await expect(call(CHANNELS.portfolioItem, asked)).rejects.toThrow(TypeError);
    expect(portfolio.item).not.toHaveBeenCalled();
  });

  const CHANGES = [
    ['portfolioRecord', 'record', { side: 'buy', itemId: 4151, quantity: 1, price: 1_200_000, day: '2026-10-12' }],
    ['portfolioRecord', 'record', { side: 'sell', itemId: 4151, quantity: 2, price: 1_300_000, day: null }],
    ['portfolioRemove', 'remove', { id: 'e1' }],
    ['portfolioCount', 'count', { id: 'e1', counted: 'auto' }],
    ['portfolioCount', 'count', { id: 'e1', counted: 'yes' }],
    ['portfolioCount', 'count', { id: 'e1', counted: 'no' }],
    ['portfolioMark', 'mark', { itemId: 4151, keep: true }],
    ['portfolioMark', 'mark', { itemId: 4151, keep: false, cost: 'forgotten' }],
    ['portfolioMark', 'mark', { itemId: 4151, cost: 'drop' }],
    ['portfolioMark', 'mark', { itemId: 4151, cost: null }],
  ];

  it.each(CHANGES)('%s passes on what it knows of, for the account the page names when that is the active one', async (name, method, asked) => {
    const { call, portfolio } = setup();

    expect(await call(CHANNELS[name], { accountId: ID, ...asked, more: 'stray' })).toEqual({ accountId: ID });
    expect(portfolio[method].mock.calls).toEqual([[ID, asked]]);
  });

  it.each(CHANGES)('%s changes nothing for another account, or without an active one', async (name, method, asked) => {
    const { call, portfolio } = setup();
    expect(await call(CHANNELS[name], { accountId: OTHER, ...asked })).toBeNull();
    expect(portfolio[method]).not.toHaveBeenCalled();

    const nobody = setup({ activeId: null });
    expect(await nobody.call(CHANNELS[name], { accountId: ID, ...asked })).toBeNull();
    expect(nobody.portfolio[method]).not.toHaveBeenCalled();
  });

  it('portfolio:own-save says that the newest snapshot is of the save of the account the page names, when that is the active one', async () => {
    const { call, portfolio } = setup();

    expect(await call(CHANNELS.portfolioOwnSave, { accountId: ID, more: 'stray' })).toEqual({ accountId: ID });
    expect(portfolio.ownSave.mock.calls).toEqual([[ID, { isOwn: true }]]);
    // And that it is not, which takes back what was said before.
    await call(CHANNELS.portfolioOwnSave, { accountId: ID, isOwn: false });
    await call(CHANNELS.portfolioOwnSave, { accountId: ID, isOwn: true });
    expect(portfolio.ownSave.mock.calls.slice(1)).toEqual([[ID, { isOwn: false }], [ID, { isOwn: true }]]);
    for (const isOwn of [null, 'no', 0, {}]) await expect(call(CHANNELS.portfolioOwnSave, { accountId: ID, isOwn })).rejects.toThrow(TypeError);
    expect(await call(CHANNELS.portfolioOwnSave, { accountId: OTHER })).toBeNull();
    for (const none of [undefined, null, ID, {}, { accountId: 5 }]) await expect(call(CHANNELS.portfolioOwnSave, none)).rejects.toThrow(TypeError);
    expect(portfolio.ownSave).toHaveBeenCalledTimes(3);

    const nobody = setup({ activeId: null });
    expect(await nobody.call(CHANNELS.portfolioOwnSave, { accountId: ID })).toBeNull();
    expect(nobody.portfolio.ownSave).not.toHaveBeenCalled();
  });

  // Whether an amount or a day can be is for the book to say, which answers with a reason the page can show.
  it('portfolio:record leaves the amounts and the day to the book', async () => {
    const { call, portfolio } = setup();
    const asked = { side: 'buy', itemId: 4151, quantity: 0, price: -5, day: '31 October' };

    await call(CHANNELS.portfolioRecord, { accountId: ID, ...asked });
    expect(portfolio.record.mock.calls).toEqual([[ID, asked]]);
  });

  const PURCHASE = { side: 'buy', itemId: 4151, quantity: 1, price: 1_200_000, day: null };

  it.each([
    ['portfolioRecord', { ...PURCHASE, side: 'both' }],
    ['portfolioRecord', { ...PURCHASE, itemId: '4151' }],
    ['portfolioRecord', { ...PURCHASE, itemId: 0 }],
    ['portfolioRecord', { ...PURCHASE, quantity: '1' }],
    ['portfolioRecord', { ...PURCHASE, price: null }],
    ['portfolioRecord', { ...PURCHASE, day: 20261012 }],
    ['portfolioRecord', { ...PURCHASE, day: undefined }],
    ['portfolioRemove', {}],
    ['portfolioRemove', { id: '' }],
    ['portfolioRemove', { id: 'x'.repeat(101) }],
    ['portfolioCount', { id: 5, counted: 'no' }],
    ['portfolioCount', { id: 'e1' }],
    ['portfolioCount', { id: 'e1', counted: true }],
    ['portfolioMark', { itemId: 1.5, keep: true }],
    ['portfolioMark', { itemId: 4151, keep: 'yes' }],
    ['portfolioMark', { itemId: 4151, keep: null }],
    ['portfolioMark', { itemId: 4151, cost: 'gift' }],
    ['portfolioMark', { itemId: 4151 }],
  ])('%s refuses %j', async (name, asked) => {
    const { call, portfolio } = setup();

    await expect(call(CHANNELS[name], { accountId: ID, ...asked })).rejects.toThrow(TypeError);
    for (const method of Object.values(portfolio)) expect(method).not.toHaveBeenCalled();
  });

  it.each(CHANGES.filter(([name], index) => CHANGES.findIndex(([other]) => other === name) === index))('%s refuses a call that names no account', async (name, method, asked) => {
    const { call, portfolio } = setup();

    for (const none of [undefined, null, [asked], asked, { ...asked, accountId: 5 }, { ...asked, accountId: '' }]) {
      await expect(call(CHANNELS[name], none)).rejects.toThrow(TypeError);
    }
    expect(portfolio[method]).not.toHaveBeenCalled();
  });
});

describe('where the active account plays', () => {
  const OTHER = 'rsn:other';
  const untouched = (marketDesk) => {
    for (const method of Object.values(marketDesk)) expect(method).not.toHaveBeenCalled();
  };

  it('is read for the active account, whatever the page sends', async () => {
    const { call, marketDesk } = setup();

    marketDesk.view.mockReturnValue({ name: 'Test Main', market: 'hardcore' });
    // The page asks for several things at once, and by the name of the account it tells whether this one is of the same.
    expect(await call(CHANNELS.marketGet, { accountId: OTHER })).toEqual({ accountId: ID, name: 'Test Main', market: 'hardcore' });
    expect(marketDesk.view.mock.calls).toEqual([[ID]]);
  });

  it('is null for an account the store does not have', async () => {
    const { call, marketDesk } = setup();

    marketDesk.view.mockReturnValue(null);
    expect(await call(CHANNELS.marketGet)).toBeNull();
  });

  it('is null with no active account', async () => {
    const { call, marketDesk } = setup({ activeId: null });

    expect(await call(CHANNELS.marketGet)).toBeNull();
    untouched(marketDesk);
  });

  const CHANGES = [
    ...['main', 'hardcore', 'unsure'].map((market) => ['marketAnswer', 'answer', { market, when: 'since' }]),
    ...['always', 'now', 'moved'].map((when) => ['marketAnswer', 'answer', { market: 'main', when }]),
    ['marketUndo', 'undo', { eventId: 'n1' }],
    ...['main', 'hardcore', null].map((market) => ['marketRecord', 'record', { recordId: 'o1', market }]),
  ];

  it.each(CHANGES)('%s passes on what it knows of, for the account the page names when that is the active one: %s %j', async (name, method, asked) => {
    const { call, marketDesk } = setup();

    expect(await call(CHANNELS[name], { accountId: ID, ...asked, more: 'stray' })).toEqual({ accountId: ID });
    expect(marketDesk[method].mock.calls).toEqual([[ID, asked]]);
  });

  // The page can still show the account before, and what is said there is not of the one that came after it.
  it.each(CHANGES)('%s changes nothing for another account, or without an active one: %s %j', async (name, _method, asked) => {
    const { call, marketDesk } = setup();
    expect(await call(CHANNELS[name], { accountId: OTHER, ...asked })).toBeNull();
    untouched(marketDesk);

    const nobody = setup({ activeId: null });
    expect(await nobody.call(CHANNELS[name], { accountId: ID, ...asked })).toBeNull();
    untouched(nobody.marketDesk);
  });

  it.each([
    ['marketAnswer', { market: 'other', when: 'since' }],
    ['marketAnswer', { market: 'unknown', when: 'since' }],
    ['marketAnswer', { market: null, when: 'since' }],
    ['marketAnswer', { when: 'always' }],
    ['marketAnswer', { market: 'main' }],
    ['marketAnswer', { market: 'unsure' }],
    ['marketAnswer', { market: 'main', when: 'yesterday' }],
    ['marketAnswer', { market: ['main'], when: 'since' }],
    ['marketUndo', {}],
    ['marketUndo', { eventId: '' }],
    ['marketUndo', { eventId: 5 }],
    ['marketUndo', { eventId: 'x'.repeat(101) }],
    ['marketRecord', { recordId: 'o1' }],
    ['marketRecord', { recordId: 'o1', market: 'unsure' }],
    ['marketRecord', { recordId: 'o1', market: '' }],
    ['marketRecord', { market: 'main' }],
    ['marketRecord', { recordId: '', market: 'main' }],
    ['marketRecord', { recordId: 'x'.repeat(101), market: null }],
  ])('%s refuses %j', async (name, asked) => {
    const { call, marketDesk } = setup();

    await expect(call(CHANNELS[name], { accountId: ID, ...asked })).rejects.toThrow(TypeError);
    untouched(marketDesk);
  });

  it.each(['marketAnswer', 'marketUndo', 'marketRecord'])('%s refuses a call that names no account', async (name) => {
    const { call, marketDesk } = setup();
    const [, , asked] = CHANGES.find(([other]) => other === name);

    for (const none of [undefined, null, [asked], asked, { ...asked, accountId: 5 }, { ...asked, accountId: '' }]) {
      await expect(call(CHANNELS[name], none)).rejects.toThrow(TypeError);
    }
    untouched(marketDesk);
  });
});

describe('the file for a test against the game', () => {
  const FROM = Date.UTC(2026, 11, 28, 12);
  const WEEK = 7 * 24 * 60 * 60_000;

  it('is made for the two times of the page and nothing else, whoever is the active account', async () => {
    for (const activeId of [ID, null]) {
      const { call, saveCheckFile } = setup({ activeId });
      expect(await call(CHANNELS.checkFileSave, { from: FROM, to: FROM + WEEK, place: 'C:/elsewhere' })).toEqual({ saved: true });
      expect(saveCheckFile.mock.calls).toEqual([[{ from: FROM, to: FROM + WEEK }]]);
    }
  });

  it.each([
    [undefined], [null], [[FROM, FROM + 1]], [{}], [{ from: FROM }], [{ to: FROM }], [{ from: FROM, to: FROM }], [{ from: FROM + 1, to: FROM }],
    [{ from: FROM, to: FROM + WEEK + 1 }], [{ from: `${FROM}`, to: FROM + 1 }], [{ from: FROM + 0.5, to: FROM + 1 }], [{ from: FROM, to: FROM + 0.5 }], [{ from: FROM, to: NaN }], [{ from: -Infinity, to: FROM }],
  ])('is not made for %j', async (asked) => {
    const { call, saveCheckFile } = setup();
    await expect(call(CHANNELS.checkFileSave, asked)).rejects.toThrow(TypeError);
    expect(saveCheckFile).not.toHaveBeenCalled();
  });
});
