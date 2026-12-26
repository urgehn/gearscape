// App settings: one small JSON file in userData. Values are checked on the way
// in, from disk and from the renderer alike, so the rest of the app can rely on
// their types. Call load() once at startup, before the first set(): set() saves
// the settings held in memory and would otherwise replace the stored file with
// the defaults plus the patch.

import { PORTFOLIO_DEFAULTS, isPortfolioSettings, keepPortfolioSettings } from '../shared/portfolio/settings.js';
import { KEPT_SETTINGS, LIMIT_SETTINGS, RISK_DEFAULTS } from '../shared/setup/risk.js';
import { DEFAULT_THEME, THEME_IDS } from '../shared/themes.js';
import { ALERT_DEFAULTS, isAlertSettings, keepAlertSettings } from '../shared/trading/alerts.js';
import { TRADING_DEFAULTS, isTradingPrefs } from '../shared/trading/prefs.js';
import { readJson, writeJsonAtomic } from './jsonFile.js';

export const DEFAULT_SETTINGS = Object.freeze({
  runeliteDir: null, // null = the default .runelite folder in the user's home directory
  selectedAccountId: null, // account picked by hand; null = auto-detect
  defaultAccountId: null, // account to show when nothing is detected
  lastActiveAccountId: null,
  assumePotions: true,
  setupMode: 'bank', // how a setup is shown: 'bank' = picked from the synced bank, 'recommended' = as the wiki lists it
  slayerAutoOpen: true, // bring up the setup for a new Slayer task by itself
  bossSort: 'name', // the order of the boss list: 'name' = A to Z, 'tier' = by ladder tier, 'state' = by readiness
  favoriteBosses: Object.freeze([]), // boss keys the player starred, for quick access (Dashboard card + Bosses filter)
  theme: DEFAULT_THEME, // the look the app wears (shared/themes.js); the default is the built-in dark identity
  completionSound: true, // play a short sound when the active account finishes a task, diary, quest or Combat Achievement
  liveGear: true, // glow a setup's items the player is wearing or holding in the inventory right now (engines.js liveIds)
  // Accounts removed from GearScape: never listed, shown or synced again until shown again
  // (sync/index.js). With each, the name it was last known by, so Settings can list it.
  hiddenAccountIds: Object.freeze([]),
  hiddenAccountNames: Object.freeze({}), // id -> name
  // The Wilderness rule (the Wilderness plan's D5): the items the game keeps on a death (ruling 5),
  // the most an item may cost to lose when it is not kept (ruling 1), and the activities whose
  // switch "Wilderness risk mode" (ruling 4) is off. Only those that are off are stored, so a new
  // activity starts on.
  wildernessKept: RISK_DEFAULTS.kept,
  wildernessLimit: RISK_DEFAULTS.limit,
  wildernessRiskOff: Object.freeze([]), // activity ids
  // Which build runs here and since when, and the version whose news was put away (main/installed.js).
  installed: null,
  newsSeen: null,
  // The paywall: the cached Gumroad license activation, and the owner's override switch.
  unlock: null,
  ownerUnlock: false,
  // Which release line the updater follows: 'beta' (prereleases included) or 'stable'.
  updateChannel: 'beta',
  // The version an installation was begun of (updater.js), until it or a newer one runs.
  updateInstalling: null,
  // The GE Trading Assistant's preferences (shared/trading/prefs.js), for every account.
  tradingPrefs: TRADING_DEFAULTS,
  // Its alerts (shared/trading/alerts.js), and whether its short introduction was put away.
  tradingAlerts: ALERT_DEFAULTS,
  tradingIntroSeen: false,
  // The portfolio in the Bank view (shared/portfolio/settings.js): its limits, whether the days gear is used are
  // noted, and its alerts.
  portfolio: PORTFOLIO_DEFAULTS,
});

const KEYS = Object.keys(DEFAULT_SETTINGS);
const SETUP_MODES = ['bank', 'recommended'];
const BOSS_SORTS = ['name', 'tier', 'state'];
// What a list of hidden accounts may hold: more accounts than anyone plays, ids as long as the
// main process takes from the page, and names well past the twelve characters of the game.
const MAX_HIDDEN = 500;
const MAX_ACCOUNT_ID = 200;
const MAX_NAME = 64;
// What the list of switches that are off may hold: more Wilderness activities than the game has
// (eleven bosses, some forty Slayer categories of Krystilia's, with the special monsters among
// them, and the skilling places), each the id of an activity of the engines, which is far shorter than this.
const MAX_RISK_OFF = 300;
const MAX_ACTIVITY_ID = 120;
// What the list of starred bosses may hold: more entries than the game has bosses, each the key of
// a boss of the catalogue (boss-keys.json), which is a short slug far below this.
const MAX_FAVORITES = 300;
const MAX_BOSS_KEY = 80;
const ACTIVITY_PREFIXES = ['boss:', 'slayer:', 'monster:', 'skilling:'];
const CONTROL = /\p{Cc}/u;

// X.Y.Z, optionally followed by a SemVer prerelease suffix ("2.4.2-beta.1").
const VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[0-9A-Za-z][0-9A-Za-z.-]*)?$/;

// The update channel a fresh install follows when the player has not chosen one, decided by the
// running build's own version: a SemVer prerelease ("2.4.2-beta.1") is a beta build and defaults to
// 'beta'; a plain "2.4.2" (or anything unrecognised) is a stable build and defaults to 'stable'. So a
// public stable build never puts fresh installs on the beta line, while a beta build keeps beta. An
// explicitly stored 'beta'/'stable' always wins over this default. This is the beta/stable
// distinction at its source; the updater then maps 'beta'→beta and 'stable'→latest (updater.js) and
// never offers prereleases off the stable channel.
export function defaultChannelForVersion(version) {
  return typeof version === 'string' && /^\d+\.\d+\.\d+-/.test(version) ? 'beta' : 'stable';
}

const isStringOrNull = (value) => value === null || typeof value === 'string';
const isBoolean = (value) => typeof value === 'boolean';
const isText = (value, max) => typeof value === 'string' && value.length >= 1 && value.length <= max;
const isIdList = (value) => Array.isArray(value) && value.length <= MAX_HIDDEN && value.every((id) => isText(id, MAX_ACCOUNT_ID));
const isNameMap = (value) =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.keys(value).length <= MAX_HIDDEN &&
  Object.entries(value).every(([id, name]) => isText(id, MAX_ACCOUNT_ID) && isText(name, MAX_NAME));
// The id of an activity as the engines write it ("boss:vetion", "slayer:greater demons",
// "monster:basilisk-knight", "skilling:chaos-temple"): one of the prefixes and something after it, no control
// character, at most 120 characters in all.
const isActivityId = (value) =>
  isText(value, MAX_ACTIVITY_ID) && ACTIVITY_PREFIXES.some((prefix) => value.startsWith(prefix) && value.length > prefix.length) && !CONTROL.test(value);
const isActivityList = (value) => Array.isArray(value) && value.length <= MAX_RISK_OFF && value.every(isActivityId);
// A boss key in the shape the catalogue writes it ("cerberus", "thermonuclear-smoke-devil"): a
// slug of lowercase letters, digits and hyphens, at most 80 characters. This is a check of the
// shape, not of membership: it keeps control characters, spaces and other junk out of a list that
// a direct IPC call could otherwise fill, without tying the settings store to the boss catalogue.
// The list of starred bosses holds at most 300 of them.
const isBossKey = (value) => isText(value, MAX_BOSS_KEY) && /^[a-z0-9-]+$/.test(value);
const isBossKeyList = (value) => Array.isArray(value) && value.length <= MAX_FAVORITES && value.every(isBossKey);

const isVersionOrNull = (value) => value === null || (typeof value === 'string' && VERSION.test(value));
const isInstalled = (value) =>
  value === null ||
  (typeof value === 'object' &&
    typeof value.version === 'string' &&
    VERSION.test(value.version) &&
    Number.isFinite(value.builtAt) &&
    Number.isFinite(value.since) &&
    isVersionOrNull(value.previous ?? null));
// The cached license activation: the key as the player typed it, when it was last verified, and the
// signature that binds it to this build (licensing.js). The signature is optional in the store (an
// unsigned record is simply treated as no licence by licensing.js), but it is kept when present.
const isUnlock = (value) =>
  value === null ||
  (typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.key === 'string' &&
    value.key.length >= 1 &&
    Number.isFinite(value.verifiedAt) &&
    (value.sig === undefined || (typeof value.sig === 'string' && value.sig.length >= 1)));
// The owner override: false, or the signed token licensing.js writes (a 64-character hex HMAC). A
// bare `true` is refused, so the override cannot be turned on by editing the settings file by hand.
const isOwnerUnlock = (value) => value === false || (typeof value === 'string' && /^[0-9a-f]{64}$/.test(value));

// A list or a map is kept as a frozen copy of its own: neither the caller that passed it in nor one
// that get() handed it to can change the settings through it. The rest is kept as it is.
const KEEP = {
  hiddenAccountIds: (ids) => Object.freeze([...new Set(ids)]),
  hiddenAccountNames: (names) => Object.freeze({ ...names }),
  wildernessRiskOff: (ids) => Object.freeze([...new Set(ids)]),
  favoriteBosses: (keys) => Object.freeze([...new Set(keys)]),
  installed: (value) => (value === null ? null : Object.freeze({ version: value.version, builtAt: value.builtAt, since: value.since, previous: value.previous ?? null })),
  unlock: (value) =>
    value === null ? null : Object.freeze(typeof value.sig === 'string' ? { key: value.key, verifiedAt: value.verifiedAt, sig: value.sig } : { key: value.key, verifiedAt: value.verifiedAt }),
  tradingPrefs: (v) =>
    Object.freeze({
      budget: v.budget,
      minProfit: v.minProfit,
      minRoi: v.minRoi,
      minVolume: v.minVolume,
      maxPerItem: v.maxPerItem,
      style: v.style,
      riskTolerance: v.riskTolerance,
    }),
  tradingAlerts: keepAlertSettings,
  portfolio: keepPortfolioSettings,
};
const keep = (key, value) => (Object.hasOwn(KEEP, key) ? KEEP[key](value) : value);
// A list or a map counts as unchanged when it holds the same, in the same order.
const same = (a, b) => a === b || (typeof a === 'object' && a !== null && JSON.stringify(a) === JSON.stringify(b));

// Whether `value` is the full path of a folder on a local drive, by the rules
// of `platform` (a process.platform value). The sync cycle opens files under
// the RuneLite folder every 20 seconds, and that setting comes from the page
// and from a file anyone can edit. So two kinds of path are refused:
//  - a relative one, which would be read against wherever the app was started;
//  - one that starts with two separators: on Windows a UNC path
//    (\\server\share, //server/share) or a device path (\\?\..., \\.\...),
//    which would make the main process open a network share or a device.
// On Windows that leaves a drive letter, a colon and a separator; elsewhere a
// path that starts with one slash. This looks at the text only: it does not
// ask the disk, so a drive letter that is mapped to a share passes.
export function isLocalAbsolutePath(value, platform = process.platform) {
  if (typeof value !== 'string' || value.includes('\0')) return false;
  if (/^[\\/]{2}/.test(value)) return false;
  return platform === 'win32' ? /^[A-Za-z]:[\\/]/.test(value) : value.startsWith('/');
}

// The known keys of `input` that hold a valid value. Walking the known keys,
// not the input's, is what keeps unknown keys out.
function validEntries(input, validators) {
  const entries = {};
  if (input === null || typeof input !== 'object') return entries;
  for (const [key, isValid] of Object.entries(validators)) {
    if (Object.hasOwn(input, key) && isValid(input[key])) entries[key] = keep(key, input[key]);
  }
  return entries;
}

/**
 * Creates the settings store for `file`.
 * load() reads the file over the defaults; a missing or corrupt file gives the defaults.
 * get() returns the current settings (the defaults before load()).
 * set(patch) applies the valid part of the patch, saves, and resolves to the new settings.
 * A value that is not valid is left out, from the file and from a patch alike: that
 * setting stays what it was. For runeliteDir, valid is null or isLocalAbsolutePath(); for
 * hiddenAccountIds a list of at most 500 account ids, for hiddenAccountNames a map of at most
 * 500 of them to a name, and one entry that is not valid makes the whole list or map not valid.
 * wildernessKept is one of KEPT_SETTINGS and wildernessLimit one of LIMIT_SETTINGS (risk.js), each
 * a number; wildernessRiskOff a list of at most 300 activity ids, kept without repeats.
 * favoriteBosses is a list of at most 300 boss keys the player starred, kept without repeats.
 * theme is one of the ids of shared/themes.js (the look the app wears).
 * completionSound is a boolean: the sound played when the active account finishes something.
 * liveGear is a boolean: whether a setup glows the items the player is wearing or holding now.
 * installed is null or { version, builtAt, since, previous }, newsSeen null or a version.
 * unlock is null or { key, verifiedAt }: the cached license activation. ownerUnlock is a boolean: the owner override.
 * updateChannel is 'beta' or 'stable': the release line the updater follows. updateInstalling is null or a version.
 * tradingPrefs is a complete bundle of shared/trading/prefs.js; a part of one is not valid.
 * tradingAlerts is one of shared/trading/alerts.js, in the same way. tradingIntroSeen is a boolean.
 * portfolio is one of shared/portfolio/settings.js, in the same way.
 * Every call returns a fresh object, so callers can never change the store by accident.
 * `platform` is for tests; it decides what counts as a local path.
 */
export function createSettings(file, { platform = process.platform, defaultUpdateChannel } = {}) {
  // The build-derived default (from main/index.js via defaultChannelForVersion). An absent or
  // unrecognised value keeps the frozen default, so existing callers are unchanged.
  const channelDefault =
    defaultUpdateChannel === 'stable' ? 'stable' : defaultUpdateChannel === 'beta' ? 'beta' : DEFAULT_SETTINGS.updateChannel;
  const defaults = channelDefault === DEFAULT_SETTINGS.updateChannel ? DEFAULT_SETTINGS : { ...DEFAULT_SETTINGS, updateChannel: channelDefault };
  const validators = {
    runeliteDir: (value) => value === null || isLocalAbsolutePath(value, platform),
    selectedAccountId: isStringOrNull,
    defaultAccountId: isStringOrNull,
    lastActiveAccountId: isStringOrNull,
    assumePotions: isBoolean,
    setupMode: (value) => SETUP_MODES.includes(value),
    slayerAutoOpen: isBoolean,
    bossSort: (value) => BOSS_SORTS.includes(value),
    favoriteBosses: isBossKeyList,
    theme: (value) => THEME_IDS.includes(value),
    completionSound: isBoolean,
    liveGear: isBoolean,
    hiddenAccountIds: isIdList,
    hiddenAccountNames: isNameMap,
    wildernessKept: (value) => KEPT_SETTINGS.includes(value),
    wildernessLimit: (value) => LIMIT_SETTINGS.includes(value),
    wildernessRiskOff: isActivityList,
    installed: isInstalled,
    newsSeen: isVersionOrNull,
    unlock: isUnlock,
    ownerUnlock: isOwnerUnlock,
    updateChannel: (value) => value === 'beta' || value === 'stable',
    updateInstalling: isVersionOrNull,
    tradingPrefs: isTradingPrefs,
    tradingAlerts: isAlertSettings,
    tradingIntroSeen: isBoolean,
    portfolio: isPortfolioSettings,
  };
  let current = { ...defaults };

  return {
    async load() {
      current = { ...defaults, ...validEntries(await readJson(file), validators) };
      return { ...current };
    },

    get() {
      return { ...current };
    },

    async set(patch) {
      const next = { ...current, ...validEntries(patch, validators) };
      if (KEYS.every((key) => same(next[key], current[key]))) return { ...current };
      // Memory first: a second set() issued before this one is saved builds on
      // it, and when the disk is not writable the change still applies for this
      // session while the caller gets the rejection.
      current = next;
      await writeJsonAtomic(file, next);
      return { ...next };
    },
  };
}
