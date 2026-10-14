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
import { SKILL_KEYS } from '../shared/skills.js';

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
  syncRefresh: 'gs:sync:refresh',
  dataStatus: 'gs:data:status',
  dataRefresh: 'gs:data:refresh',
  bankGet: 'gs:bank:get',
  bossesList: 'gs:bosses:list',
  setupGet: 'gs:setup:get',
  setupChoose: 'gs:setup:choose',
  slayerGet: 'gs:slayer:get',
  slayerChoose: 'gs:slayer:choose',
  travelGet: 'gs:travel:get',
  settingsGet: 'gs:settings:get',
  settingsSet: 'gs:settings:set',
  openExternal: 'gs:openExternal',
});

// Main to renderer, one way (webContents.send).
export const EVENTS = Object.freeze({
  accountChanged: 'gs:event:account-changed',
  syncStatus: 'gs:event:sync-status',
  dataStatus: 'gs:event:data-status',
  // The active account has a new Slayer task, or has finished the one it had.
  slayerTaskChanged: 'gs:event:slayer-task-changed',
});

const EVENT_PREFIX = 'gs:event:';
const EVENT_CHANNELS = new Set(Object.values(EVENTS));

// The services and the renderer name events 'account-changed', 'sync-status',
// 'data-status' and 'slayer-task-changed'. Returns the channel for such a name,
// or null.
export function eventChannel(name) {
  const channel = `${EVENT_PREFIX}${name}`;
  return EVENT_CHANNELS.has(channel) ? channel : null;
}

// The only sites the app opens in the browser: wiki pages, hiscores pages and
// the RuneLite plugin page.
export const EXTERNAL_HOSTS = Object.freeze(['oldschool.runescape.wiki', 'secure.runescape.com', 'runelite.net']);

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
    EXTERNAL_HOSTS.includes(parsed.hostname) &&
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
// `slayer:unknown`) or the strategy page of a special monster (`monster:` and a key made like a
// boss's). For a Slayer task the monster picked from its list can be sent along, by the title
// of its wiki page. All of them come from the page, so each has a form and a length it must
// keep; whether the data has such an activity, variant or monster is for the engines to say.
const ACTIVITY_ID = /^(?:boss|monster):[a-z0-9-]{1,80}$|^slayer:[a-z0-9 ]{1,80}$/;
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
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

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

export function registerIpc({ ipcMain, isTrustedSender, sync, store, datasets, engines, settings, openExternal }) {
  const activeId = () => sync.state().activeId;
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
      // The marks of "I have this" change through account:setUnlock alone, one at a time.
      check(!Object.hasOwn(patch, 'unlocks'), channel, 'a patch without unlocks, which account:setUnlock stores');
      return accountId === activeId() ? store.setManual(accountId, patch) : null;
    },

    // One mark of "I have this" of Getting there: have true stores it, null takes it back.
    // → manual.unlocks of the account after the change; null, and nothing stored, when the
    // account is not the active one. The store refuses a mark beyond the 500 an account keeps.
    async [CHANNELS.accountSetUnlock](asked) {
      const channel = CHANNELS.accountSetUnlock;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, id, have } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isUnlockId(id), channel, 'the id of a mark of Getting there');
      check(have === true || have === null, channel, 'have as true or null');
      if (accountId !== activeId()) return null;
      const account = await store.setUnlock(accountId, id, have);
      return account === null ? null : { ...account.manual.unlocks };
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
          console.error(`Could not work out the way to ${activityId}:`, messageOf(error));
        }
        throw error;
      }
    },

    [CHANNELS.settingsGet]: () => settings.get(),

    async [CHANNELS.settingsSet](patch) {
      check(isPlainObject(patch), CHANNELS.settingsSet, 'an object');
      const before = settings.get();
      const hidden = new Set(before.hiddenAccountIds);
      const allowed = ([key, value]) => !ACCOUNT_LIST_SETTINGS.includes(key) && !(CHOSEN_ACCOUNT_SETTINGS.includes(key) && hidden.has(value));
      try {
        return await settings.set(Object.fromEntries(Object.entries(patch).filter(allowed)));
      } finally {
        // Compared after the attempt, not after a success: a change stays in
        // effect for the session even when the file could not be saved.
        const after = settings.get();
        // Not awaited: the cycle announces its result with a sync-status event.
        if (SYNC_SETTINGS.some((key) => after[key] !== before[key])) sync.refresh();
      }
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
      return handler(arg);
    });
  }
}
