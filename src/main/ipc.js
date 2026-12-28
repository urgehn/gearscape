// IPC surface of the main process: the channel names, one handler per channel,
// and the checks every call from the renderer goes through before it reaches a
// service. Nothing here trusts its caller: the sender is checked first, then
// the argument.
//
// The preload bundles this file for the channel names, and it runs sandboxed.
// So this file and everything it imports must stay free of Node built-ins and
// of electron; what a handler needs from them arrives as an argument.

import { accountSummary, isUnlockId, sectionValue } from '../shared/account.js';
import { combatLevel } from '../shared/combat.js';
import { CHECK_SPAN_MS } from '../shared/exchange/checkFile.js';
import { isPremiumTheme } from '../shared/licensing/freeTier.js';
import { DECISION_ACTIONS, MAX_FAVOURITES, REJECT_REASONS } from '../shared/playstyle/model.js';
import { isRuneLiteText } from '../shared/setup/exportSetup.js';
import { SKILL_KEYS } from '../shared/skills.js';
import { inLog } from './inLog.js';

// Renderer to main, request and answer (ipcRenderer.invoke).
export const CHANNELS = Object.freeze({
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
  // The file for a test against the game (main/checkFile.js).
  checkFileSave: 'gs:check-file:save',
  settingsGet: 'gs:settings:get',
  settingsSet: 'gs:settings:set',
  licenseGet: 'gs:license:get',
  licenseActivate: 'gs:license:activate',
  licenseOverride: 'gs:license:override',
  openExternal: 'gs:openExternal',
  // "Update now": the main process downloads the newer release and relaunches into it (updater.js).
  updateInstall: 'gs:update:install',
  // "Check for updates": run a manual check now (updater.js); the answer arrives as 'update-status'.
  updateCheck: 'gs:update:check',
});

// Main to renderer, one way (webContents.send).
export const EVENTS = Object.freeze({
  accountChanged: 'gs:event:account-changed',
  syncStatus: 'gs:event:sync-status',
  dataStatus: 'gs:event:data-status',
  // The active account has a new Slayer task, or has finished the one it had.
  slayerTaskChanged: 'gs:event:slayer-task-changed',
  // The active account has finished something — a quest, a diary tier or a Combat Achievement task.
  progressCompleted: 'gs:event:progress-completed',
  // A newer version can be had and is being downloaded (updater.js): { version, url }.
  updateAvailable: 'gs:event:update-available',
  // How an update is going (updater.js): { state, version?, percent?, url?, reason?, failedBefore? }, state one
  // of checking, up-to-date, preparing, update-available, downloading, downloaded, installing, error.
  updateStatus: 'gs:event:update-status',
  // The price histories behind the best trade have arrived, or could not be fetched: { accountId }.
  tradingChecked: 'gs:event:trading-checked',
  // A trade alert was sent: { accountId, alert }, alert as alertOf() of shared/trading/alerts.js gives it.
  tradingAlert: 'gs:event:trading-alert',
  // The player clicked a trade alert: the page opens GE Trading.
  tradingOpen: 'gs:event:trading-open',
  // The prices of 30 days ago or the needs of the account have arrived, or could not be had: { accountId }.
  portfolioChecked: 'gs:event:portfolio-checked',
  // The player clicked an alert of the gear: the page opens Bank.
  portfolioOpen: 'gs:event:portfolio-open',
  // Where an account plays, or only the question about it, is another one now (market/desk.js): { accountId, isNewMarket }.
  marketChanged: 'gs:event:market-changed',
});

const EVENT_PREFIX = 'gs:event:';
const EVENT_CHANNELS = new Set(Object.values(EVENTS));

// The services and the renderer name events 'account-changed', 'sync-status',
// 'data-status', 'slayer-task-changed', 'trading-checked' and so on. Returns the
// channel for such a name, or null.
export function eventChannel(name) {
  const channel = `${EVENT_PREFIX}${name}`;
  return EVENT_CHANNELS.has(channel) ? channel : null;
}

// The only sites the app opens in the browser: wiki pages, hiscores pages, the RuneLite plugin
// page, the GitHub release page the update banner links to (update.js), and the Gumroad product
// page of the Buy button. This list gates openExternal only: the license check (licensing.js)
// is a request of the main process and does not pass here.
export const EXTERNAL_HOSTS = Object.freeze(['oldschool.runescape.wiki', 'secure.runescape.com', 'runelite.net', 'github.com', 'gumroad.com']);

// Exact match for every listed host. The one exception is Gumroad, whose product pages are often
// served from a seller subdomain (<seller>.gumroad.com/l/<slug>), so it also takes its subdomains.
function isExternalHost(hostname) {
  return EXTERNAL_HOSTS.includes(hostname) || hostname.endsWith('.gumroad.com');
}

function parseExternal(url) {
  if (typeof url !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const allowed =
    parsed.protocol === 'https:' &&
    isExternalHost(parsed.hostname) &&
    parsed.port === '' &&
    parsed.username === '' &&
    parsed.password === '';
  return allowed ? parsed : null;
}

export function isAllowedExternal(url) {
  return parseExternal(url) !== null;
}

// Settings the sync cycle reads. A change to one of them takes effect in the next cycle.
const SYNC_SETTINGS = ['runeliteDir', 'selectedAccountId', 'defaultAccountId'];

const isString = (value) => typeof value === 'string';
// Arguments arrive through structured clone, which can also deliver arrays,
// Maps and Dates. Only an object literal is a patch.
const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

function check(ok, channel, expected) {
  if (!ok) throw new TypeError(`${channel}: expected ${expected}`);
}

// A setup is asked for by the id of its activity and the id of one of its variants (a wiki
// page title with the place of the table on it). An activity is a boss (`boss:` and the key of
// a row of the boss table), a Slayer task (`slayer:` and the wiki's category in lower case, or
// `slayer:unknown`), the strategy page of a special monster (`monster:` and a key made like a
// boss's), or a skill or skilling place (`skilling:` and such a key). For a Slayer task the monster picked from its list can be sent along, by the title
// of its wiki page. All of them come from the page, so each has a form and a length it must
// keep; whether the data has such an activity, variant or monster is for the engines to say.
const ACTIVITY_ID = /^(?:boss|monster|skilling):[a-z0-9-]{1,80}$|^slayer:[a-z0-9 ]{1,80}$/;
const MAX_VARIANT_ID = 200;
const MAX_MONSTER = 120;
const isActivityId = (value) => isString(value) && ACTIVITY_ID.test(value);
const isVariantId = (value) => isString(value) && value.length >= 1 && value.length <= MAX_VARIANT_ID;
const isMonster = (value) => isString(value) && value.length >= 1 && value.length <= MAX_MONSTER;
// Which setup of a Slayer task is shown: the task's own, or the activity of one of the bosses
// and special monsters it offers.
const OWN_SETUP = 'generic';
const isSlayerChoice = (value) => value === OWN_SETUP || isActivityId(value);

// Getting there (plan 5.1) is asked for a boss or a Slayer category: not for the setup of a task
// without data, which has no place, nor for the strategy page of a special monster. The monster
// picked for a task is the title of its wiki page; the options hold nothing else.
const TRAVEL_ID = /^boss:[a-z0-9-]{1,80}$|^slayer:[a-z0-9 ]{1,80}$/;
const UNKNOWN_TASK = 'slayer:unknown';
const MAX_TRAVEL_MONSTER = 200;
const TRAVEL_OPTIONS = ['monster'];
const isTravelId = (value) => isString(value) && TRAVEL_ID.test(value) && value !== UNKNOWN_TASK;
const isTravelOptions = (value) =>
  isPlainObject(value) &&
  Object.keys(value).every((key) => TRAVEL_OPTIONS.includes(key)) &&
  (value.monster === undefined || (isString(value.monster) && value.monster.length >= 1 && value.monster.length <= MAX_TRAVEL_MONSTER));
// A way that cannot be worked out is said once per subject in a session, and no more than this
// many subjects are remembered as said.
const MAX_LOGGED_SUBJECTS = 200;

// Progress (the stage 3b part 1 plan, D21, 5.9). A goal is asked for by its id: its type and the
// slug of what it is (a quest, a diary area and tier, a Combat Achievement tier, a milestone, a boss
// to learn or to farm, a skill), or the account's current Slayer task. A quest's state set by hand
// names the quest by the game's name and one of the three states, or null to take it back. Both
// come from the page; whether the data has such a goal or quest is for the engines to say.
const GOAL_ID = /^(?:quest|diary|ca|unlock|learn|farm|skill):[a-z0-9 :'(),.&/-]{1,160}$/;
const SLAYER_GOAL = 'slayer:current';
const isGoalId = (value) => isString(value) && (value === SLAYER_GOAL || GOAL_ID.test(value));
// The focus choice (Focus V1): a boss by its key, or a goal that has a stable id (a quest, a diary
// tier, an unlock). Not isGoalId: learn:/farm: ids move with the data, so they are never stored.
const FOCUS_GOAL = /^(?:quest|diary|unlock):/;
const isFocusTarget = (value) => {
  if (value === null) return true;
  if (!isPlainObject(value)) return false;
  if (value.kind === 'boss') return isString(value.key) && value.key.length > 0;
  if (value.kind === 'goal') return isString(value.goalId) && FOCUS_GOAL.test(value.goalId);
  return false;
};
const QUEST_STATES = ['NOT_STARTED', 'IN_PROGRESS', 'FINISHED'];
const MAX_QUEST_NAME = 120;
const CONTROL = /\p{Cc}/u;
const isQuestName = (value) => isString(value) && value.length >= 1 && value.length <= MAX_QUEST_NAME && !CONTROL.test(value);
const isQuestState = (value) => value === null || QUEST_STATES.includes(value);

// A boss key as the catalogue spells it, the one id space the Playstyle Advisor uses for a decision
// target, an "already doing" and a favourite (same form the store accepts, shared/playstyle/model.js).
const isBossKey = (value) => isString(value) && /^[a-z0-9-]{1,80}$/.test(value);
const PLAYSTYLE_SCOPES = ['preferences', 'decisions', 'all'];
// The two reversible per-boss intents the player can undo: "Bring back" removes a postpone, "un-plan"
// removes an accept. A reject is a firm fact and is never undone this way, so it is not listed here.
const UNDECIDE_ACTIONS = ['accept', 'postpone'];

// How far back the price history of an item can be asked for (wiki/index.js, createTimeseriesCache).
// The value goes into the address of the request, so nothing else passes.
const LOOKBACKS = ['6h', '24h', '7d', '30d', '6m', '1y'];
const isItemId = (value) => Number.isSafeInteger(value) && value > 0;
// The recorded trades. Whether an amount can be is for the ledger to say, which answers with a reason the
// page can show; here it only has to be a number.
const isNumber = (value) => typeof value === 'number';
// The id of a trade, of one of its buys or sales, of a record of the portfolio, or of an answer of the player.
const MAX_RECORD_ID = 100;
const isRecordId = (value) => isString(value) && value.length >= 1 && value.length <= MAX_RECORD_ID;
const isPlan = (value) => value === null || (isPlainObject(value) && isNumber(value.buy) && isNumber(value.sell) && isNumber(value.quantity));
const MAX_SEARCH = 100;
// The portfolio. An item is asked for by the key of its family, a name of the wiki in lower case. Whether there is
// such a family is for the desk to say, and whether a day can be for the book, as with the amounts.
const MAX_FAMILY_KEY = 200;
const isFamilyKey = (value) => isString(value) && value.length >= 1 && value.length <= MAX_FAMILY_KEY;
const COUNTED = ['auto', 'yes', 'no'];
const COST_MARKS = ['drop', 'forgotten', null];
// What the player can say of where a character plays and from when on it is so (shared/market/settle.js), and of which market a
// record is, null to take that back.
const MARKET_ANSWERS = ['main', 'hardcore', 'unsure'];
const MARKET_TIMES = ['always', 'since', 'now', 'moved'];
const RECORD_MARKETS = ['main', 'hardcore', null];
// What a watchlist entry may hold beside its item. The store does not cap a note, so it is cut here.
// null clears a field; anything else that is not of its kind is left out, and the field stays as it is.
const MAX_WATCH_NOTE = 200;
function watchDetails({ note, targetBuy, targetSell }) {
  const details = {};
  if (note === null) details.note = null;
  else if (isString(note)) details.note = note.slice(0, MAX_WATCH_NOTE);
  for (const [field, value] of Object.entries({ targetBuy, targetSell })) {
    if (value === null || (Number.isFinite(value) && value >= 0)) details[field] = value;
  }
  return details;
}

// A call that stores something for an account names the account its view was drawn for. A view
// can outlive its account: RuneLite logs another one in while a setup is on screen. Such a
// call is checked against the active account and changes nothing when it names another.
const MAX_ACCOUNT_ID = 200;
const isAccountId = (value) => isString(value) && value.length >= 1 && value.length <= MAX_ACCOUNT_ID;
// Accounts are hidden and shown again one at a time or many at once ("Show all"), up to as many
// as the settings keep hidden.
const MAX_ACCOUNT_IDS = 500;
const isAccountIds = (value) =>
  isAccountId(value) || (Array.isArray(value) && value.length >= 1 && value.length <= MAX_ACCOUNT_IDS && value.every(isAccountId));
// The settings that change through accounts.hide, accounts.show and accounts.remove alone, which
// also take a hidden account out of the accounts the user chose and settle the account shown.
const ACCOUNT_LIST_SETTINGS = ['hiddenAccountIds', 'hiddenAccountNames'];
// What the main process alone writes: which build runs here (main/installed.js), which update was being
// installed (updater.js), and the unlock record and owner override (licensing.js). A page that could set the
// last two would unlock itself.
const OWN_SETTINGS = ['installed', 'updateInstalling', 'unlock', 'ownerUnlock'];
// What the licence calls answer while there is no licensing service (a smoke run): the status is unlocked, as the engines are; activating and overriding do nothing.
const NO_LICENSE_STATUS = Object.freeze({ unlocked: true, owner: false, hasLicense: false });
const NO_LICENSE_ACTIVATE = Object.freeze({ ok: false, reason: 'unavailable', unlocked: false });
const NO_LICENSE_OVERRIDE = Object.freeze({ ok: false, owner: false, unlocked: false });
// The accounts the user chose, which never name a hidden account: one that does is left out of a
// patch, so the menu never says "Always using" while nothing it names is shown, and the choice
// does not come back unasked when the account is shown again.
const CHOSEN_ACCOUNT_SETTINGS = ['selectedAccountId', 'defaultAccountId'];

// Levels worked out from the skills section. Unknown stays unknown: a skill
// that is not in the section is never counted as level 1.
function deriveLevels(account) {
  const skills = sectionValue(account, 'skills') ?? {};
  const levelOf = (key) => (Number.isInteger(skills[key]?.level) ? skills[key].level : null);
  const levels = Object.fromEntries(SKILL_KEYS.map((key) => [key, levelOf(key)]));
  const known = Object.values(levels).every((level) => level !== null);
  const sum = known ? Object.values(levels).reduce((total, level) => total + level, 0) : null;
  return {
    combatLevel: combatLevel(levels),
    // The hiscores send the total as a row of its own, and it also counts
    // skills the player is not ranked in. The exporter sends no such row.
    totalLevel: levelOf('overall') ?? sum,
  };
}

// The settings as the page sees them: without the raw license key, which stays in the main process.
function forPage(all) {
  const { unlock, ...rest } = all;
  return rest;
}

export function registerIpc({ ipcMain, isTrustedSender, sync, store, datasets, engines, marketDesk, settings, openExternal, copyText, licensing = null, testAlert = async () => false, saveCheckFile = async () => ({ error: 'not-saved' }), installUpdate = () => {}, checkUpdate = () => {} }) {
  const activeId = () => sync.state().activeId;
  // A change of the recorded trades, of the portfolio or of where a character plays: what was asked, once it names
  // an account; and the change itself, done for the account in use alone.
  const changeAsked = (channel, asked) => {
    check(isPlainObject(asked), channel, 'an object');
    check(isAccountId(asked.accountId), channel, 'an account id');
    return asked;
  };
  const forActive = ({ accountId }, work) => (accountId === activeId() ? work(accountId) : null);
  // The subjects whose way could not be worked out, said once each.
  const loggedTravel = new Set();

  // One entry per channel. Each takes the single argument the preload sends.
  const handlers = {
    // An account removed from GearScape is listed nowhere (Settings lists it from the settings).
    [CHANNELS.accountsList]() {
      const hidden = new Set(settings.get().hiddenAccountIds);
      return store.list().filter((account) => !hidden.has(account.id)).map(accountSummary);
    },

    [CHANNELS.accountsState]: () => sync.state(),

    [CHANNELS.accountsSelect](id) {
      check(id === null || isString(id), CHANNELS.accountsSelect, 'an account id or null');
      return sync.select(id);
    },

    [CHANNELS.accountsAdd](rsn) {
      check(isString(rsn), CHANNELS.accountsAdd, 'a player name');
      return sync.addByRsn(rsn);
    },

    [CHANNELS.accountsHide](ids) {
      check(isAccountIds(ids), CHANNELS.accountsHide, 'an account id or a list of them');
      return sync.hide(ids);
    },

    [CHANNELS.accountsShow](ids) {
      check(isAccountIds(ids), CHANNELS.accountsShow, 'an account id or a list of them');
      return sync.show(ids);
    },

    [CHANNELS.accountsRemove](id) {
      check(isAccountId(id), CHANNELS.accountsRemove, 'an account id');
      return sync.remove(id);
    },

    [CHANNELS.accountGet]() {
      const id = activeId();
      const account = id === null ? null : store.get(id);
      return account ? { account, derived: deriveLevels(account) } : null;
    },

    [CHANNELS.accountSetManual](asked) {
      const channel = CHANNELS.accountSetManual;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, patch } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isPlainObject(patch), channel, 'a patch that is an object');
      // The marks of "I have this" change through account:setUnlock alone, one at a time, and the
      // states of quests set by hand through account:setQuest, which holds each to the quests known.
      check(!Object.hasOwn(patch, 'unlocks'), channel, 'a patch without unlocks, which account:setUnlock stores');
      check(!Object.hasOwn(patch, 'quests'), channel, 'a patch without quests, which account:setQuest stores');
      return accountId === activeId() ? store.setManual(accountId, patch) : null;
    },

    // One mark of "I have this", of Getting there or of progress: have true stores it, null takes it back.
    // → manual.unlocks of the account after the change; null, and nothing stored, when the
    // account is not the active one. The store refuses a mark beyond the 500 an account keeps.
    async [CHANNELS.accountSetUnlock](asked) {
      const channel = CHANNELS.accountSetUnlock;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, id, have } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isUnlockId(id), channel, 'the id of a mark of Getting there or of progress');
      check(have === true || have === null, channel, 'have as true or null');
      if (accountId !== activeId()) return null;
      const account = await store.setUnlock(accountId, id, have);
      return account === null ? null : { ...account.manual.unlocks };
    },

    // One quest's state set by hand (D10): a state stores it, null takes it back. → manual.quests of
    // the account after the change; null, and nothing stored, when the account is not the active
    // one, or the quest is none the quests dataset has, or one with parts, whose state is its
    // parts' (engines.questKnown). The store refuses a quest beyond the 400 an account keeps.
    async [CHANNELS.accountSetQuest](asked) {
      const channel = CHANNELS.accountSetQuest;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, name, state } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isQuestName(name), channel, `the name of a quest, of 1 to ${MAX_QUEST_NAME} characters`);
      check(isQuestState(state), channel, `a state of ${QUEST_STATES.join(', ')} or null`);
      if (accountId !== activeId()) return null;
      if ((await engines.questKnown(name)) !== true) return null;
      const account = await store.setQuest(accountId, name, state);
      return account === null ? null : { ...account.manual.quests };
    },

    // The account's focus (a boss or a goal) set, or null to clear it. → manual.focus after the
    // change; null, and nothing stored, when the account is not the active one or the target is
    // none the data has (engines.focusTargetKnown(accountId, target)). Clearing is always allowed.
    async [CHANNELS.accountSetFocus](asked) {
      const channel = CHANNELS.accountSetFocus;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, target } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isFocusTarget(target), channel, 'a focus target or null');
      if (accountId !== activeId()) return null;
      if (target !== null && (await engines.focusTargetKnown(accountId, target)) !== true) return null;
      const account = await store.setFocus(accountId, target);
      return account === null ? null : account.manual.focus;
    },

    [CHANNELS.syncRefresh]: () => sync.refresh(),

    [CHANNELS.dataStatus]: () => datasets.status(),

    async [CHANNELS.dataRefresh]() {
      await datasets.refresh();
      return datasets.status();
    },

    [CHANNELS.bankGet]() {
      const id = activeId();
      return id === null ? null : engines.bank(id);
    },

    [CHANNELS.bossesList]() {
      const id = activeId();
      return id === null ? null : engines.bosses(id);
    },

    [CHANNELS.setupGet](asked) {
      const channel = CHANNELS.setupGet;
      check(isPlainObject(asked), channel, 'an object');
      const { activityId, variantId, onTask, monster } = asked;
      check(isActivityId(activityId), channel, 'the id of an activity');
      check(variantId === null || isVariantId(variantId), channel, 'a variant id or null');
      check(typeof onTask === 'boolean', channel, 'onTask as true or false');
      check(monster === null || isMonster(monster), channel, 'the page of a monster or null');
      const id = activeId();
      return id === null ? null : engines.setup(id, { activityId, variantId, onTask, monster });
    },

    [CHANNELS.setupChoose](asked) {
      const channel = CHANNELS.setupChoose;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, activityId, variantId } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isActivityId(activityId), channel, 'the id of an activity');
      check(isVariantId(variantId), channel, 'a variant id');
      return accountId === activeId() ? engines.chooseVariant(accountId, activityId, variantId) : false;
    },

    // A setup as text for RuneLite, put on the clipboard: only the two forms exportSetup.js writes.
    // Never throws for a clipboard that refuses: the renderer gets false.
    [CHANNELS.setupCopy](text) {
      check(isRuneLiteText(text), CHANNELS.setupCopy, 'a setup as text for RuneLite');
      try {
        copyText(text);
        return true;
      } catch {
        return false;
      }
    },

    [CHANNELS.slayerGet]() {
      const id = activeId();
      return id === null ? null : engines.slayer(id);
    },

    [CHANNELS.slayerChoose](asked) {
      const channel = CHANNELS.slayerChoose;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, choice } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isSlayerChoice(choice), channel, `"${OWN_SETUP}" or the id of an activity`);
      return accountId === activeId() ? engines.chooseSlayerSetup(accountId, choice) : false;
    },

    [CHANNELS.skillingList]() {
      const id = activeId();
      return id === null ? null : engines.skills(id);
    },

    [CHANNELS.skillingGet](asked) {
      const channel = CHANNELS.skillingGet;
      check(isPlainObject(asked), channel, 'an object');
      const { skill } = asked;
      check(SKILL_KEYS.includes(skill), channel, 'the key of a skill');
      const id = activeId();
      return id === null ? null : engines.skill(id, skill);
    },

    // What the active account should get next (the Upgrades page). The list is built when it is
    // first asked for and kept until the bank, the marks, the settings or the prices change.
    [CHANNELS.upgradesGet]() {
      const id = activeId();
      return id === null ? null : engines.upgrades(id);
    },

    // Where a boss or a Slayer task is and the ways there for the active account. A fault of the
    // code is said once per subject and handed on, so the view shows its notice in the card.
    async [CHANNELS.travelGet](asked) {
      const channel = CHANNELS.travelGet;
      check(isPlainObject(asked), channel, 'an object');
      const { activityId, options } = asked;
      check(isTravelId(activityId), channel, 'the id of a boss or of a Slayer task');
      check(isTravelOptions(options), channel, `options that hold at most the page of a monster, of at most ${MAX_TRAVEL_MONSTER} characters`);
      const id = activeId();
      if (id === null) return null;
      try {
        return await engines.travel(id, { activityId, monster: options.monster ?? null });
      } catch (error) {
        if (!loggedTravel.has(activityId) && loggedTravel.size < MAX_LOGGED_SUBJECTS) {
          loggedTravel.add(activityId);
          console.error(`Could not work out the way to ${activityId}:`, inLog(error));
        }
        throw error;
      }
    },

    // Progress of the active account: Next steps, the page of one goal, and the three tabs of
    // Quests & Diaries. null while no account is active.
    [CHANNELS.progressNext]() {
      const id = activeId();
      return id === null ? null : engines.progress(id);
    },

    // The plan of the focus of the active account, its optional upgrade line resolved.
    [CHANNELS.progressFocus]() {
      const id = activeId();
      return id === null ? null : engines.focus(id);
    },

    [CHANNELS.progressGoal](asked) {
      const channel = CHANNELS.progressGoal;
      check(isPlainObject(asked), channel, 'an object');
      const { goalId } = asked;
      check(isGoalId(goalId), channel, `the id of a goal, or "${SLAYER_GOAL}"`);
      const id = activeId();
      return id === null ? null : engines.goal(id, goalId);
    },

    [CHANNELS.progressQuests]() {
      const id = activeId();
      return id === null ? null : engines.quests(id);
    },

    [CHANNELS.progressDiaries]() {
      const id = activeId();
      return id === null ? null : engines.diaries(id);
    },

    [CHANNELS.progressCombat]() {
      const id = activeId();
      return id === null ? null : engines.combat(id);
    },

    // The Personal Playstyle Advisor's view for the active account (engines.playstyle): the lanes,
    // counts and freshness. Reading it never busts the boss cache.
    [CHANNELS.playstyleGet]() {
      const id = activeId();
      return id === null ? null : engines.playstyle(id);
    },

    // The GE Trading Assistant for the active account: the ranked opportunities, or why there are
    // none to show (engines.geTrading). It takes no argument, so no account can be named.
    [CHANNELS.tradingGet]() {
      const id = activeId();
      return id === null ? null : engines.geTrading(id);
    },

    // The price history of one item. A fetch that fails is answered with error and no points, so
    // the view cannot take it for a history without trades.
    async [CHANNELS.tradingSeries](asked) {
      const channel = CHANNELS.tradingSeries;
      check(isPlainObject(asked), channel, 'an object');
      const { id: itemId, lookback } = asked;
      check(isItemId(itemId), channel, 'the id of an item');
      check(LOOKBACKS.includes(lookback), channel, `a lookback of ${LOOKBACKS.join(', ')}`);
      const id = activeId();
      if (id === null) return null;
      try {
        return await engines.geTradingSeries(id, itemId, lookback);
      } catch (error) {
        console.error(`Could not get the price history of item ${itemId}:`, inLog(error));
        return { id: itemId, lookback, error: 'unavailable' };
      }
    },

    // Watches an item, or changes the entry of a watched one, or stops watching it. Always for the
    // active account: an account the page names is not read. → the stored watchlist, or null with no
    // active account, or why the account may not use it, as trading:get says it, and nothing stored.
    async [CHANNELS.tradingWatch](asked) {
      const channel = CHANNELS.tradingWatch;
      check(isPlainObject(asked), channel, 'an object');
      check(isItemId(asked.itemId), channel, 'the id of an item');
      const id = activeId();
      if (id === null) return null;
      const refused = engines.geTradingRefusal(id);
      if (refused !== null) return refused;
      const account = await store.setTradeWatch(id, asked.itemId, watchDetails(asked));
      return account === null ? null : account.manual.trading.watchlist;
    },

    async [CHANNELS.tradingUnwatch](asked) {
      const channel = CHANNELS.tradingUnwatch;
      check(isPlainObject(asked), channel, 'an object');
      check(isItemId(asked.itemId), channel, 'the id of an item');
      const id = activeId();
      if (id === null) return null;
      const refused = engines.geTradingRefusal(id);
      if (refused !== null) return refused;
      const account = await store.removeTradeWatch(id, asked.itemId);
      return account === null ? null : account.manual.trading.watchlist;
    },

    // The plan for one item, whatever the filters of the list say. For the active account.
    [CHANNELS.tradingItem](asked) {
      const channel = CHANNELS.tradingItem;
      check(isPlainObject(asked), channel, 'an object');
      check(isItemId(asked.itemId), channel, 'the id of an item');
      const id = activeId();
      return id === null ? null : engines.trading.item(id, asked.itemId);
    },

    [CHANNELS.tradingSearch](text) {
      check(isString(text) && text.length <= MAX_SEARCH, CHANNELS.tradingSearch, `a text of up to ${MAX_SEARCH} characters`);
      const id = activeId();
      return id === null ? null : engines.trading.search(id, text);
    },

    // The trades the player recorded for the active account. { error } where they cannot be read, so the
    // view cannot take that for having none.
    async [CHANNELS.tradingTrades](asked = {}) {
      const channel = CHANNELS.tradingTrades;
      check(isPlainObject(asked), channel, 'an object or nothing');
      const { itemId = null, all = false, tradeId = null } = asked;
      check(itemId === null || isItemId(itemId), channel, 'the id of an item or null');
      check(tradeId === null || isRecordId(tradeId), channel, 'the id of a trade or null');
      check(typeof all === 'boolean', channel, 'all as true or false');
      const id = activeId();
      if (id === null) return null;
      try {
        return await engines.trading.trades(id, { itemId, all, tradeId });
      } catch (error) {
        // By its code alone: the message of a file error names the account.
        console.error('Could not read the recorded trades:', error?.code ?? 'unknown');
        return { error: 'unavailable' };
      }
    },

    // The changes of a recorded trade. Each names the account it is for, and does nothing when another
    // one has come into use since the page was drawn. → null then, or as the desk answers (trading/desk.js).
    [CHANNELS.tradingStart](asked) {
      const { itemId, plan = null } = changeAsked(CHANNELS.tradingStart, asked);
      check(isItemId(itemId), CHANNELS.tradingStart, 'the id of an item');
      check(isPlan(plan), CHANNELS.tradingStart, 'a plan of buy, sell and quantity, or null');
      return forActive(asked, (id) => engines.trading.start(id, { itemId, plan: plan && { buy: plan.buy, sell: plan.sell, quantity: plan.quantity } }));
    },

    [CHANNELS.tradingRecord](asked) {
      const channel = CHANNELS.tradingRecord;
      const { tradeId, side, quantity, price, at } = changeAsked(channel, asked);
      check(isRecordId(tradeId), channel, 'the id of a trade');
      check(side === 'buy' || side === 'sell', channel, 'a side of buy or sell');
      check(isNumber(quantity) && isNumber(price), channel, 'a quantity and a price');
      check(at === undefined || isNumber(at), channel, 'a time or none');
      return forActive(asked, (id) => engines.trading.record(id, { tradeId, side, quantity, price, ...(at === undefined ? {} : { at }) }));
    },

    [CHANNELS.tradingTakeBack](asked) {
      const channel = CHANNELS.tradingTakeBack;
      const { tradeId, fillId } = changeAsked(channel, asked);
      check(isRecordId(tradeId) && isRecordId(fillId), channel, 'the id of a trade and of one of its buys or sales');
      return forActive(asked, (id) => engines.trading.takeBack(id, { tradeId, fillId }));
    },

    ...Object.fromEntries(
      [[CHANNELS.tradingFinish, 'finish'], [CHANNELS.tradingReopen, 'reopen'], [CHANNELS.tradingRemove, 'remove']].map(([channel, method]) => [
        channel,
        (asked) => {
          const { tradeId } = changeAsked(channel, asked);
          check(isRecordId(tradeId), channel, 'the id of a trade');
          return forActive(asked, (id) => engines.trading[method](id, { tradeId }));
        },
      ]),
    ),

    // Shows one alert, so the player knows that Windows lets them through. → { shown }, or as trading:get.
    async [CHANNELS.tradingTestAlert]() {
      const id = activeId();
      if (id === null) return null;
      return engines.geTradingRefusal(id) ?? { shown: await testAlert() };
    },

    // The portfolio of the active account: what its gear cost, how the price moved and whether it is used.
    [CHANNELS.portfolioGet]() {
      const id = activeId();
      return id === null ? null : engines.portfolio.view(id);
    },

    [CHANNELS.portfolioItem](asked) {
      const channel = CHANNELS.portfolioItem;
      check(isPlainObject(asked), channel, 'an object');
      check(isFamilyKey(asked.key), channel, 'the key of a family of items');
      const id = activeId();
      return id === null ? null : engines.portfolio.item(id, asked.key);
    },

    // The player says that what RuneLite shows now is the account's own save, and no League or the like. isOwn: false takes that
    // back. → { ok: true }, { error: 'not-now' } or null.
    [CHANNELS.portfolioOwnSave](asked) {
      const channel = CHANNELS.portfolioOwnSave;
      const { isOwn = true } = changeAsked(channel, asked);
      check(typeof isOwn === 'boolean', channel, 'whether the save is the own one');
      return forActive(asked, (id) => engines.portfolio.ownSave(id, { isOwn }));
    },

    // The changes of its records, in the way of those of a recorded trade. → null, or as the desk answers
    // (portfolio/desk.js).
    [CHANNELS.portfolioRecord](asked) {
      const channel = CHANNELS.portfolioRecord;
      const { side, itemId, quantity, price, day } = changeAsked(channel, asked);
      check(side === 'buy' || side === 'sell', channel, 'a side of buy or sell');
      check(isItemId(itemId), channel, 'the id of an item');
      check(isNumber(quantity) && isNumber(price), channel, 'a quantity and a price');
      check(day === null || isString(day), channel, 'a day or null');
      return forActive(asked, (id) => engines.portfolio.record(id, { side, itemId, quantity, price, day }));
    },

    [CHANNELS.portfolioRemove](asked) {
      const { id: recordId } = changeAsked(CHANNELS.portfolioRemove, asked);
      check(isRecordId(recordId), CHANNELS.portfolioRemove, 'the id of a record');
      return forActive(asked, (id) => engines.portfolio.remove(id, { id: recordId }));
    },

    [CHANNELS.portfolioCount](asked) {
      const channel = CHANNELS.portfolioCount;
      const { id: recordId, counted } = changeAsked(channel, asked);
      check(isRecordId(recordId), channel, 'the id of a record');
      check(COUNTED.includes(counted), channel, 'counted as auto, yes or no');
      return forActive(asked, (id) => engines.portfolio.count(id, { id: recordId, counted }));
    },

    // What is left out of a mark stays as it was, so it is not passed on: null takes the word on the cost back.
    [CHANNELS.portfolioMark](asked) {
      const channel = CHANNELS.portfolioMark;
      const { itemId, keep, cost } = changeAsked(channel, asked);
      check(isItemId(itemId), channel, 'the id of an item');
      check(keep !== undefined || cost !== undefined, channel, 'keep or cost');
      check(keep === undefined || typeof keep === 'boolean', channel, 'keep as true or false');
      check(cost === undefined || COST_MARKS.includes(cost), channel, 'cost as drop, forgotten or null');
      const mark = { itemId, ...(keep === undefined ? {} : { keep }), ...(cost === undefined ? {} : { cost }) };
      return forActive(asked, (id) => engines.portfolio.mark(id, mark));
    },

    // Where the active account plays, as the page asks and shows it, with the account it is told of.
    [CHANNELS.marketGet]() {
      const id = activeId();
      const view = id === null ? null : marketDesk.view(id);
      return view === null ? null : { accountId: id, ...view };
    },

    // What the player says of it, or takes back, in the way of the changes above. → null, or as the desk answers
    // (market/desk.js).
    [CHANNELS.marketAnswer](asked) {
      const channel = CHANNELS.marketAnswer;
      const { market, when } = changeAsked(channel, asked);
      check(MARKET_ANSWERS.includes(market), channel, 'a market of main, hardcore or unsure');
      check(MARKET_TIMES.includes(when), channel, 'a time of always, since, now or moved');
      return forActive(asked, (id) => marketDesk.answer(id, { market, when }));
    },

    [CHANNELS.marketUndo](asked) {
      const { eventId } = changeAsked(CHANNELS.marketUndo, asked);
      check(isRecordId(eventId), CHANNELS.marketUndo, 'the id of an answer');
      return forActive(asked, (id) => marketDesk.undo(id, { eventId }));
    },

    [CHANNELS.marketRecord](asked) {
      const channel = CHANNELS.marketRecord;
      const { recordId, market } = changeAsked(channel, asked);
      check(isRecordId(recordId), channel, 'the id of a record');
      check(RECORD_MARKETS.includes(market), channel, 'a market of main or hardcore, or null');
      return forActive(asked, (id) => marketDesk.record(id, { recordId, market }));
    },

    // Of every account that is shown. The page names two times, and hears neither where the file went nor what is in it.
    [CHANNELS.checkFileSave](asked) {
      const channel = CHANNELS.checkFileSave;
      check(isPlainObject(asked), channel, 'an object');
      const { from, to } = asked;
      const isSpan = Number.isSafeInteger(from) && Number.isSafeInteger(to) && from < to && to - from <= CHECK_SPAN_MS;
      check(isSpan, channel, 'two times, the first before the second and at most seven days apart');
      return saveCheckFile({ from, to });
    },

    // The player's stated preferences, merged key by key. → the stored preferences, or null when
    // the call names an account that is not the active one.
    async [CHANNELS.playstyleSetPreferences](asked) {
      const channel = CHANNELS.playstyleSetPreferences;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, preferences } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isPlainObject(preferences), channel, 'a preferences patch');
      if (accountId !== activeId()) return null;
      const account = await store.setPlaystylePreferences(accountId, preferences);
      return account === null ? null : account.manual.playstyle.preferences;
    },

    // One decision about a boss: accept, reject (with a reason) or postpone. The store stamps the
    // time and appends it. → the stored decision log, or null for a non-active account.
    async [CHANNELS.playstyleDecide](asked) {
      const channel = CHANNELS.playstyleDecide;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, target, action, reason } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isBossKey(target), channel, 'a boss key');
      check(DECISION_ACTIONS.includes(action), channel, 'accept, reject or postpone');
      if (action === 'reject') check(REJECT_REASONS.includes(reason), channel, 'a reject reason');
      else check(reason === undefined || reason === null, channel, 'no reason unless rejecting');
      if (accountId !== activeId()) return null;
      const decision = { target, action, ...(action === 'reject' ? { reason } : {}) };
      const account = await store.appendPlaystyleDecision(accountId, decision);
      return account === null ? null : account.manual.playstyle.decisions;
    },

    // Undo a reversible per-boss intent: "un-plan" removes the accept (['accept']); "Bring back"
    // un-snoozes to a clean slate (['accept', 'postpone']). The store removes that boss's decisions of
    // those actions — never a counter-decision, so the log gains no false accept. A reject is refused
    // here (it stays a firm fact). → the stored decision log, or null for a non-active account.
    async [CHANNELS.playstyleUndecide](asked) {
      const channel = CHANNELS.playstyleUndecide;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, target, actions } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isBossKey(target), channel, 'a boss key');
      check(Array.isArray(actions) && actions.length > 0 && actions.every((a) => UNDECIDE_ACTIONS.includes(a)), channel, 'a list of accept/postpone');
      if (accountId !== activeId()) return null;
      const account = await store.removePlaystyleDecision(accountId, target, actions);
      return account === null ? null : account.manual.playstyle.decisions;
    },

    // "I'm already on this" / taking that back — the doing state, not a decision. → the stored
    // doing list, or null for a non-active account.
    async [CHANNELS.playstyleSetDoing](asked) {
      const channel = CHANNELS.playstyleSetDoing;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, key, on } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isBossKey(key), channel, 'a boss key');
      check(typeof on === 'boolean', channel, 'on as true or false');
      if (accountId !== activeId()) return null;
      const account = await store.setPlaystyleDoing(accountId, key, on);
      return account === null ? null : account.manual.playstyle.doing;
    },

    // The whole favourites list set at once (the Advisor/Bosses/Dashboard views import the legacy
    // global list on the first per-account write this way). Bounded like the other array inputs that
    // cross this boundary (isAccountIds), so a buggy renderer can't make us walk an oversized list. →
    // the stored favourites, or null.
    async [CHANNELS.playstyleSetFavourites](asked) {
      const channel = CHANNELS.playstyleSetFavourites;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, keys } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(Array.isArray(keys) && keys.length <= MAX_FAVOURITES && keys.every(isBossKey), channel, 'a list of boss keys');
      if (accountId !== activeId()) return null;
      const account = await store.setPlaystyleFavourites(accountId, keys);
      return account === null ? null : account.manual.playstyle.favourites;
    },

    // Reset playstyle: 'preferences', 'decisions', or 'all'. → the stored playstyle after the reset,
    // or null for a non-active account.
    async [CHANNELS.playstyleClear](asked) {
      const channel = CHANNELS.playstyleClear;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, scope } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(PLAYSTYLE_SCOPES.includes(scope), channel, 'preferences, decisions or all');
      if (accountId !== activeId()) return null;
      const account = await store.clearPlaystyle(accountId, scope);
      return account === null ? null : account.manual.playstyle;
    },

    // The raw license key stays in the main process: the page asks license:get for the lock status.
    [CHANNELS.settingsGet]: () => forPage(settings.get()),

    async [CHANNELS.settingsSet](patch) {
      check(isPlainObject(patch), CHANNELS.settingsSet, 'an object');
      const before = settings.get();
      const hidden = new Set(before.hiddenAccountIds);
      const allowed = ([key, value]) => !ACCOUNT_LIST_SETTINGS.includes(key) && !OWN_SETTINGS.includes(key) && !(CHOSEN_ACCOUNT_SETTINGS.includes(key) && hidden.has(value));
      // A premium theme is paid: while locked it is never stored, whatever the page asks.
      const locked = licensing !== null && !licensing.isUnlocked();
      const unpaid = ([key, value]) => !(locked && key === 'theme' && isPremiumTheme(value));
      try {
        return forPage(await settings.set(Object.fromEntries(Object.entries(patch).filter(allowed).filter(unpaid))));
      } finally {
        // Compared after the attempt, not after a success: a change stays in
        // effect for the session even when the file could not be saved.
        const after = settings.get();
        // Not awaited: the cycle announces its result with a sync-status event.
        if (SYNC_SETTINGS.some((key) => after[key] !== before[key])) sync.refresh();
      }
    },

    // Lock status of the app, and the two ways to unlock it. With no licensing service (a smoke
    // run) the app reports unlocked, as the engines are, and unlocking does nothing.
    [CHANNELS.licenseGet]: () => (licensing ? licensing.status() : { ...NO_LICENSE_STATUS }),

    [CHANNELS.licenseActivate](key) {
      check(isString(key), CHANNELS.licenseActivate, 'a license key');
      return licensing ? licensing.activate(key) : { ...NO_LICENSE_ACTIVATE };
    },

    [CHANNELS.licenseOverride](passphrase) {
      check(isString(passphrase), CHANNELS.licenseOverride, 'a passphrase');
      return licensing ? licensing.setOwnerOverride(passphrase) : { ...NO_LICENSE_OVERRIDE };
    },

    // "Update now". The main process runs the download/install/relaunch (updater.js); a build
    // that has no engine (development, or not packaged) does nothing. Progress comes back as the
    // 'update-status' event, not as a return value.
    [CHANNELS.updateInstall]() {
      installUpdate();
    },

    // "Check for updates". Fire and forget; the result is the 'update-status' event.
    [CHANNELS.updateCheck]() {
      checkUpdate();
    },

    // Never throws: the renderer gets false for anything that was not opened.
    async [CHANNELS.openExternal](url) {
      const target = parseExternal(url);
      if (target === null) return false;
      try {
        // The parsed form, so the browser gets exactly the URL that was checked.
        await openExternal(target.href);
        return true;
      } catch {
        return false;
      }
    },
  };

  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (event, arg) => {
      if (!isTrustedSender(event)) throw new Error('untrusted sender');
      try {
        return await handler(arg);
      } catch (error) {
        // Electron writes it to the log and hands it to the page. That of a file names the file, and so the account.
        if (typeof error?.path !== 'string' && typeof error?.syscall !== 'string') throw error;
        const told = new Error(inLog(error));
        told.stack = String(told);
        throw told;
      }
    });
  }
}
