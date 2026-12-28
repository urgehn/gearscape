// Preload: the only bridge between the sandboxed renderer and the main process.
// It exposes named calls as window.gearscape, never ipcRenderer itself, and it
// hands event payloads to callbacks without the IPC event object.
//
// The file is bundled for the sandbox: it may import electron and modules
// that are pure JavaScript, but nothing that needs a Node built-in.
import { contextBridge, ipcRenderer } from 'electron';
import { CHANNELS, eventChannel } from './main/ipc.js';
import { READY_CHANNEL, SMOKE_STEP_CHANNEL, isSmokeRun } from './main/smoke.js';

// A call without an argument forwards none, and a call with one forwards
// exactly one, whatever the page passes: the handlers in main/ipc.js take one.
const call = (channel) => () => ipcRenderer.invoke(channel);
const callWith = (channel) => (argument) => ipcRenderer.invoke(channel, argument);

contextBridge.exposeInMainWorld('gearscape', {
  accounts: {
    list: call(CHANNELS.accountsList),
    state: call(CHANNELS.accountsState),
    select: callWith(CHANNELS.accountsSelect),
    add: callWith(CHANNELS.accountsAdd),
    // "Remove from GearScape" and its way back. hide and show take one account id or a list of
    // them, remove one id; each answers with the new sync state.
    hide: callWith(CHANNELS.accountsHide),
    show: callWith(CHANNELS.accountsShow),
    remove: callWith(CHANNELS.accountsRemove),
  },
  account: {
    get: call(CHANNELS.accountGet),
    // accountId: the account the view that stores the patch was drawn for. The main process
    // changes nothing when that is no longer the active one.
    setManual: (patch, accountId) => ipcRenderer.invoke(CHANNELS.accountSetManual, { accountId, patch }),
    // "I have this" of Getting there and of progress: id, a mark the view on screen offers; have,
    // true to store it or null to take it back. accountId: as for setManual.
    setUnlock: (id, have, accountId) => ipcRenderer.invoke(CHANNELS.accountSetUnlock, { accountId, id, have }),
    // A quest's state set by hand: name, the game's name of a quest the sync gives no state for;
    // state, 'NOT_STARTED', 'IN_PROGRESS' or 'FINISHED', or null to take it back. accountId: as for
    // setManual.
    setQuest: (name, state, accountId) => ipcRenderer.invoke(CHANNELS.accountSetQuest, { accountId, name, state }),
    // The focus: target, { kind: 'boss', key } or { kind: 'goal', goalId }, or null to clear it.
    // accountId: as for setManual.
    setFocus: (target, accountId) => ipcRenderer.invoke(CHANNELS.accountSetFocus, { accountId, target }),
  },
  sync: {
    refresh: call(CHANNELS.syncRefresh),
  },
  data: {
    status: call(CHANNELS.dataStatus),
    refresh: call(CHANNELS.dataRefresh),
  },
  bank: {
    get: call(CHANNELS.bankGet),
  },
  bosses: {
    list: call(CHANNELS.bossesList),
  },
  setup: {
    // A handler takes one argument, so the arguments are packed into one object. `options` is
    // { onTask: true } while the switch "I am on a Slayer task for this boss" is on, and
    // { monster } with the wiki page of the monster picked for a Slayer task.
    get: (activityId, variantId, options) =>
      ipcRenderer.invoke(CHANNELS.setupGet, {
        activityId,
        variantId: variantId ?? null,
        onTask: options?.onTask === true,
        monster: typeof options?.monster === 'string' ? options.monster : null,
      }),
    // accountId: as for account.setManual.
    choose: (activityId, variantId, accountId) => ipcRenderer.invoke(CHANNELS.setupChoose, { accountId, activityId, variantId }),
    // text: a setup as exportSetup.js writes it for RuneLite. → whether it is on the clipboard now.
    copy: callWith(CHANNELS.setupCopy),
  },
  slayer: {
    get: call(CHANNELS.slayerGet),
    // choice: 'generic' for the task's own setup, or the id of an activity the task offers.
    // accountId: as for account.setManual.
    choose: (choice, accountId) => ipcRenderer.invoke(CHANNELS.slayerChoose, { accountId, choice }),
  },
  skilling: {
    // The grid of skills, and the page of one: the setups it offers, which setup.get then builds.
    // skill: its key ('mining').
    list: call(CHANNELS.skillingList),
    get: (skill) => ipcRenderer.invoke(CHANNELS.skillingGet, { skill }),
  },
  upgrades: {
    // What the account should get next: the Upgrades page, built in the main process.
    get: call(CHANNELS.upgradesGet),
  },
  travel: {
    // Where a boss or a Slayer task is and the ways there (Getting there). activityId: 'boss:<key>'
    // or 'slayer:<category>'. options: { monster } with the wiki page of the monster picked for
    // the task; nothing else is sent.
    get: (activityId, options) =>
      ipcRenderer.invoke(CHANNELS.travelGet, {
        activityId,
        options: typeof options?.monster === 'string' ? { monster: options.monster } : {},
      }),
  },
  progress: {
    // Next steps, the page of one goal ('quest:<slug>', 'diary:<area>:<tier>', … or
    // 'slayer:current'), and the three tabs of Quests & Diaries, for the active account.
    next: call(CHANNELS.progressNext),
    focus: call(CHANNELS.progressFocus),
    goal: (goalId) => ipcRenderer.invoke(CHANNELS.progressGoal, { goalId }),
    quests: call(CHANNELS.progressQuests),
    diaries: call(CHANNELS.progressDiaries),
    combat: call(CHANNELS.progressCombat),
  },
  // The Personal Playstyle Advisor for the active account. accountId: as for account.setManual —
  // the view names the account it was drawn for, and a call for another account changes nothing.
  playstyle: {
    // → PlaystyleView | null: { accountId, preferences, favourites, cold, lanes, doing, counts }.
    get: call(CHANNELS.playstyleGet),
    // preferences: a patch of stated preferences ({ style?, social?, length?, rewards?, avoidWilderness? }).
    setPreferences: (preferences, accountId) => ipcRenderer.invoke(CHANNELS.playstyleSetPreferences, { accountId, preferences }),
    // One decision about a boss: action 'accept' | 'reject' | 'postpone'; reason only for a reject
    // ('taste' | 'too_hard' | 'grind' | 'have_drops'). → the stored decision log.
    decide: (target, action, reason, accountId) => ipcRenderer.invoke(CHANNELS.playstyleDecide, { accountId, target, action, reason }),
    // Undo a reversible per-boss intent by removing it from the decision log (never a counter-decision):
    // "un-plan" passes ['accept']; "Bring back" passes ['accept', 'postpone'] (clean un-snooze). →
    // the stored decision log.
    undecide: (target, actions, accountId) => ipcRenderer.invoke(CHANNELS.playstyleUndecide, { accountId, target, actions }),
    // "I'm already on this" / taking it back: key a boss key, on true/false. → the stored doing list.
    setDoing: (key, on, accountId) => ipcRenderer.invoke(CHANNELS.playstyleSetDoing, { accountId, key, on }),
    // Set the whole favourites list at once (the views star by toggling the effective list, so the
    // first per-account write imports the legacy global list this way). → the stored favourites.
    setFavourites: (keys, accountId) => ipcRenderer.invoke(CHANNELS.playstyleSetFavourites, { accountId, keys }),
    // Reset: scope 'preferences' | 'decisions' | 'all'. → the stored playstyle after the reset.
    clear: (scope, accountId) => ipcRenderer.invoke(CHANNELS.playstyleClear, { accountId, scope }),
  },
  // The GE Trading Assistant for the active account.
  geTrading: {
    // → { asOf, prices, volumes, rows, prefs, counts } | { locked: true } | { ironman: true } | null.
    get: call(CHANNELS.tradingGet),
    // payload: { id, lookback: '6h' | '24h' | '7d' | '30d' | '6m' | '1y' }. → { id, lookback, timestep, points },
    // { id, lookback, error: 'unavailable' } when it cannot be fetched, or as get().
    series: callWith(CHANNELS.tradingSeries),
    // The watchlist. payload: { itemId, note?, targetBuy?, targetSell? } to watch, { itemId } to stop.
    // → the stored watchlist, or null with no active account, or { locked: true } | { ironman: true }.
    watch: callWith(CHANNELS.tradingWatch),
    unwatch: callWith(CHANNELS.tradingUnwatch),
    // The plan for one item the player picked. payload: { itemId }.
    item: callWith(CHANNELS.tradingItem),
    // Items by a part of their name. → [{ id, name, icon }], or as get().
    search: callWith(CHANNELS.tradingSearch),
    // The trades the player recorded. payload: { itemId?, all?, tradeId? } or nothing; tradeId: one that is
    // in the answer whatever the others leave out.
    // → { accountId, open, finished, finishedCount, itemId, statistics } | { error: 'unavailable' }, or as get().
    trades: callWith(CHANNELS.tradingTrades),
    // Each change names the account it is for: { accountId, … }. → { trade } | { error: code } | null when
    // another account is in use, or as get(). start: { itemId, plan }; record: { tradeId, side, quantity,
    // price, at? }; takeBack: { tradeId, fillId }; the rest: { tradeId }.
    start: callWith(CHANNELS.tradingStart),
    record: callWith(CHANNELS.tradingRecord),
    takeBack: callWith(CHANNELS.tradingTakeBack),
    finish: callWith(CHANNELS.tradingFinish),
    reopen: callWith(CHANNELS.tradingReopen),
    remove: callWith(CHANNELS.tradingRemove),
    // Shows one alert as a trade alert looks. → { shown }, or as get().
    testAlert: call(CHANNELS.tradingTestAlert),
  },
  // What the gear of the active account cost, how its price moved and whether it is used.
  portfolio: {
    // → the PortfolioView of shared/portfolio/view.js | null. 'portfolio-checked' says when more of it is there.
    get: call(CHANNELS.portfolioGet),
    // One item of it, or one that was sold. payload: { key }, as in the view. → portfolioItem() of the same file | null.
    item: callWith(CHANNELS.portfolioItem),
    // What RuneLite shows now is the account's own save, or with isOwn: false not. payload: { accountId, isOwn? }
    // → { ok: true } | { error: 'not-now' } | null.
    ownSave: callWith(CHANNELS.portfolioOwnSave),
    // Each change names the account it is for: { accountId, … }. → { ok: true } | { error: code } | { ironman: true } |
    // null when another account is in use. record: { side: 'buy' | 'sell', itemId, quantity, price, day }, day
    // 'YYYY-MM-DD' or null; remove: { id }; count: { id, counted: 'auto' | 'yes' | 'no' };
    // mark: { itemId, keep?, cost?: 'drop' | 'forgotten' | null }, what is left out staying as it was.
    record: callWith(CHANNELS.portfolioRecord),
    remove: callWith(CHANNELS.portfolioRemove),
    count: callWith(CHANNELS.portfolioCount),
    mark: callWith(CHANNELS.portfolioMark),
  },
  // Where the active account plays: the main game or Hardcore Worlds, or that nobody knows.
  market: {
    // → { accountId, … the MarketView of shared/market/view.js } | null. 'market-changed' says when it is another one.
    get: call(CHANNELS.marketGet),
    // Each names the account it is about: { accountId, … }. → { ok: true } | { ok: false, error: code } | null when another
    // account is in use. After 'not-saved' it counts until GearScape closes, after any other code nothing was changed.
    // answer: { market: 'main' | 'hardcore' | 'unsure', when: 'always' | 'since' | 'now' | 'moved' }; undo: { eventId }, the
    // `canUndo` of the view; record, of which market one record is: { recordId, market: 'main' | 'hardcore' | null }, null
    // taking back what was said.
    answer: callWith(CHANNELS.marketAnswer),
    undo: callWith(CHANNELS.marketUndo),
    record: callWith(CHANNELS.marketRecord),
  },
  // The file for a test against the game: { from, to } → { saved } | { error: 'nothing-seen' | 'not-read' | 'not-saved' }, saved
  // false where the player picked no place for it.
  checkFile: {
    save: callWith(CHANNELS.checkFileSave),
  },
  settings: {
    get: call(CHANNELS.settingsGet),
    set: callWith(CHANNELS.settingsSet),
  },
  license: {
    // → { unlocked, owner, hasLicense }; activate(key) → { ok, reason?, unlocked };
    // override(passphrase) → { ok, owner, unlocked }, ok false for a wrong passphrase.
    get: call(CHANNELS.licenseGet),
    activate: callWith(CHANNELS.licenseActivate),
    override: callWith(CHANNELS.licenseOverride),
  },
  openExternal: callWith(CHANNELS.openExternal),

  update: {
    // "Update now": download the newer release and relaunch into it. Progress arrives as the
    // 'update-status' event. A no-op in a build with no update engine (development, not packaged).
    install: call(CHANNELS.updateInstall),
    // "Check for updates" now. The answer arrives as the 'update-status' event.
    check: call(CHANNELS.updateCheck),
  },

  // event: 'account-changed' | 'sync-status' | 'data-status' | 'slayer-task-changed' |
  // 'progress-completed' | 'update-available' | 'update-status' | 'trading-checked' | 'trading-alert' | 'trading-open' |
  // 'portfolio-checked' | 'portfolio-open' | 'market-changed'. Returns a function that ends the subscription.
  on(event, callback) {
    const channel = eventChannel(event);
    // A misspelt event name would otherwise be a subscription that never fires.
    if (channel === null) throw new TypeError(`window.gearscape.on: unknown event ${JSON.stringify(event)}`);
    if (typeof callback !== 'function') throw new TypeError('window.gearscape.on: the callback must be a function');
    const listener = (_ipcEvent, payload) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => {
      ipcRenderer.removeListener(channel, listener);
    };
  },

  // Tells the main process that the first render is done. Only a smoke run listens.
  ready: () => ipcRenderer.send(READY_CHANNEL),

  // True in a smoke run. The main process hands its --smoke flag on to this
  // process (webPreferences.additionalArguments); the renderer then opens
  // every view once before it reports ready.
  smoke: isSmokeRun(process.argv, process.env),

  // One of the two task changes of a seeded smoke run: 'new-task' or 'new-task-quiet'. The
  // main process answers it in a seeded smoke run only; anywhere else nothing answers, and
  // nothing calls it.
  smokeStep: callWith(SMOKE_STEP_CHANNEL),
});
