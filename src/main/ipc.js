// IPC surface of the main process: the channel names, one handler per channel,
// and the checks every call from the renderer goes through before it reaches a
// service. Nothing here trusts its caller: the sender is checked first, then
// the argument.
//
// The preload bundles this file for the channel names, and it runs sandboxed.
// So this file and everything it imports must stay free of Node built-ins and
// of electron; what a handler needs from them arrives as an argument.

import { accountSummary, sectionValue } from '../shared/account.js';
import { combatLevel } from '../shared/combat.js';
import { SKILL_KEYS } from '../shared/skills.js';

// Renderer to main, request and answer (ipcRenderer.invoke).
export const CHANNELS = Object.freeze({
  accountsList: 'gs:accounts:list',
  accountsState: 'gs:accounts:state',
  accountsSelect: 'gs:accounts:select',
  accountsAdd: 'gs:accounts:add',
  accountGet: 'gs:account:get',
  accountSetManual: 'gs:account:setManual',
  syncRefresh: 'gs:sync:refresh',
  dataStatus: 'gs:data:status',
  dataRefresh: 'gs:data:refresh',
  bankGet: 'gs:bank:get',
  bossesList: 'gs:bosses:list',
  setupGet: 'gs:setup:get',
  setupChoose: 'gs:setup:choose',
  settingsGet: 'gs:settings:get',
  settingsSet: 'gs:settings:set',
  openExternal: 'gs:openExternal',
});

// Main to renderer, one way (webContents.send).
export const EVENTS = Object.freeze({
  accountChanged: 'gs:event:account-changed',
  syncStatus: 'gs:event:sync-status',
  dataStatus: 'gs:event:data-status',
});

const EVENT_PREFIX = 'gs:event:';
const EVENT_CHANNELS = new Set(Object.values(EVENTS));

// The services and the renderer name events 'account-changed', 'sync-status'
// and 'data-status'. Returns the channel for such a name, or null.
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

// A setup is asked for by the id of its activity (`boss:` and the key of a row of the boss
// table) and the id of one of its variants (a wiki page title with the place of the table on
// it). Both come from the page, so both have a form and a length they must keep.
const ACTIVITY_ID = /^boss:[a-z0-9-]{1,80}$/;
const MAX_VARIANT_ID = 200;
const isActivityId = (value) => isString(value) && ACTIVITY_ID.test(value);
const isVariantId = (value) => isString(value) && value.length >= 1 && value.length <= MAX_VARIANT_ID;

// A call that stores something for an account names the account its view was drawn for. A view
// can outlive its account: RuneLite logs another one in while a setup is on screen. Such a
// call is checked against the active account and changes nothing when it names another.
const MAX_ACCOUNT_ID = 200;
const isAccountId = (value) => isString(value) && value.length >= 1 && value.length <= MAX_ACCOUNT_ID;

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

  // One entry per channel. Each takes the single argument the preload sends.
  const handlers = {
    [CHANNELS.accountsList]: () => store.list().map(accountSummary),

    [CHANNELS.accountsState]: () => sync.state(),

    [CHANNELS.accountsSelect](id) {
      check(id === null || isString(id), CHANNELS.accountsSelect, 'an account id or null');
      return sync.select(id);
    },

    [CHANNELS.accountsAdd](rsn) {
      check(isString(rsn), CHANNELS.accountsAdd, 'a player name');
      return sync.addByRsn(rsn);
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
      return accountId === activeId() ? store.setManual(accountId, patch) : null;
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
      const { activityId, variantId, onTask } = asked;
      check(isActivityId(activityId), channel, 'the id of a boss activity');
      check(variantId === null || isVariantId(variantId), channel, 'a variant id or null');
      check(typeof onTask === 'boolean', channel, 'onTask as true or false');
      const id = activeId();
      return id === null ? null : engines.setup(id, { activityId, variantId, onTask });
    },

    [CHANNELS.setupChoose](asked) {
      const channel = CHANNELS.setupChoose;
      check(isPlainObject(asked), channel, 'an object');
      const { accountId, activityId, variantId } = asked;
      check(isAccountId(accountId), channel, 'an account id');
      check(isActivityId(activityId), channel, 'the id of a boss activity');
      check(isVariantId(variantId), channel, 'a variant id');
      return accountId === activeId() ? engines.chooseVariant(accountId, activityId, variantId) : false;
    },

    [CHANNELS.settingsGet]: () => settings.get(),

    async [CHANNELS.settingsSet](patch) {
      check(isPlainObject(patch), CHANNELS.settingsSet, 'an object');
      const before = settings.get();
      try {
        return await settings.set(patch);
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
