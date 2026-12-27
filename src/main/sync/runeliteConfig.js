// Reads account data from RuneLite's per-account config file
// (<runelite dir>/profiles2/$rsprofile--1.properties).
// Only the keys on the allow-list below are unescaped or kept in memory; every other line of
// the file is skipped unread. Nothing from the file is logged, cached or sent anywhere.
// The history of Grand Exchange trades is on that list for one question only: whether its oldest
// trades are from before Hardcore Worlds opened. It is answered while the file is read, and the
// answer is all that is kept of the history.

import fs from 'node:fs/promises';
import { CLOCK_SLACK_MS, SURELY_BEFORE } from '../../shared/market/markets.js';
import { parseJavaProperties } from './javaProperties.js';

// <group>.rsprofile.<profile key>.<name>. The name may contain dots itself.
const KEY_PATTERN = /^([^.]+)\.rsprofile\.([^.]+)\.(.+)$/;
const IDENTITY_NAMES = new Set(['displayName', 'type', 'accountHash']);
const ANY_NAME_GROUPS = new Set(['killcount', 'personalbest', 'slayer']);
const SLAYER_NAMES = ['taskName', 'amount', 'initialAmount', 'taskLocation', 'points', 'streak'];
const TRADE_HISTORY_GROUP = 'grandexchange';
const TRADE_HISTORY_NAME = 'tradeHistory';

// A number from here on is a time in milliseconds, a smaller one a time in seconds. No time of a
// trade is mistaken that way: this many seconds lie thousands of years ahead, and fewer
// milliseconds lie before 1973.
const FIRST_MILLISECONDS = 1e11;
// Old School RuneScape began in 2013. An earlier time is no time of a trade but a zero, or a
// number that means something else.
const EARLIEST_TRADE = Date.UTC(2013, 0, 1);
// How far apart two old trades have to lie before they prove anything.
const OLD_TRADES_SPAN_MS = 24 * 60 * 60_000;

const DECIMAL = /^\d+(\.\d+)?$/;
const SIGNED_INTEGER = /^-?\d+$/;
// Built from its code point so that this file stays plain ASCII.
const NBSP = String.fromCharCode(0xa0);

const RETRY_CODES = new Set(['EBUSY', 'EPERM', 'ENOENT']);
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 100;

export function isAllowedKey(key) {
  const match = KEY_PATTERN.exec(key);
  if (!match) return false;
  const [, group, , name] = match;
  if (group === 'rsprofile') return IDENTITY_NAMES.has(name);
  if (group === 'questhelper') return name === 'bankitems';
  // Not the buy limits, and not the offers, which stand in a group of their own.
  if (group === TRADE_HISTORY_GROUP) return name === TRADE_HISTORY_NAME;
  return ANY_NAME_GROUPS.has(group);
}

function parseDecimal(text) {
  if (text === undefined) return null;
  const trimmed = text.trim();
  return DECIMAL.test(trimmed) ? Number(trimmed) : null;
}

function textOrNull(text) {
  if (text === undefined) return null;
  const trimmed = text.trim();
  return trimmed === '' ? null : trimmed;
}

// The game client can hand RuneLite a name with non-breaking spaces.
function cleanName(text) {
  return text === undefined ? '' : text.replaceAll(NBSP, ' ').trim();
}

function cleanHash(text) {
  if (text === undefined) return null;
  const trimmed = text.trim();
  // RuneLite uses -1 for "no account hash".
  return SIGNED_INTEGER.test(trimmed) && trimmed !== '-1' ? trimmed : null;
}

// Quest Helper stores the bank as a flat [id, qty, id, qty, ..., 0, 0] array. It stores [] until
// the bank has been opened once and the text null when it had nothing to save; both mean the
// bank is unknown. Anything else that is not such an array is treated the same way.
function parseBankItems(text) {
  if (text === undefined) return null;
  let flat;
  try {
    flat = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(flat) || flat.length < 2 || flat.length % 2 !== 0) return null;
  if (!flat.every(Number.isInteger)) return null;
  const items = [];
  for (let i = 0; i < flat.length; i += 2) {
    const id = flat[i];
    const qty = flat[i + 1];
    // Drops the trailing 0,0 pair, empty slots (id -1) and zero quantities.
    if (id > 0 && qty > 0) items.push({ id, qty });
  }
  return items;
}

// Names come from the file, so the table is built with Object.fromEntries: a name such as
// "__proto__" becomes an ordinary property instead of touching the prototype.
function numberTable(entries) {
  const pairs = [];
  for (const [name, text] of entries) {
    const number = parseDecimal(text);
    if (number !== null) pairs.push([name, number]);
  }
  return pairs.length > 0 ? Object.fromEntries(pairs) : null;
}

function slayerState(entries) {
  if (!SLAYER_NAMES.some((name) => entries.has(name))) return null;
  return {
    task: textOrNull(entries.get('taskName')),
    amount: parseDecimal(entries.get('amount')),
    initialAmount: parseDecimal(entries.get('initialAmount')),
    location: textOrNull(entries.get('taskLocation')),
    points: parseDecimal(entries.get('points')),
    streak: parseDecimal(entries.get('streak')),
    // Known to the exporter only. RuneLite keeps the boss of a boss task as the task name itself.
    bossName: null,
    master: null,
    unlocks: null,
    autoKill: null,
  };
}

// One time as it is written in the trade history, in milliseconds, or null where it cannot be
// read. It may be a number of milliseconds, a number of seconds or { seconds, nanos }. The nanos
// are left out: they are less than a second and never move a time across a whole one.
function readTime(written) {
  if (typeof written === 'number') return written < FIRST_MILLISECONDS ? written * 1000 : written;
  if (written === null || typeof written !== 'object') return null;
  return typeof written.seconds === 'number' ? written.seconds * 1000 : null;
}

// The time of one entry of the trade history in milliseconds, or null where it has none. It
// stands under `t` or under `time`, and a name whose value is null counts as not there. RuneLite
// writes one of the two. An entry that has both is taken only where they give the same time: of
// two times that disagree nobody can say which is right, so neither proves anything.
function tradeTime(entry) {
  if (entry === null || typeof entry !== 'object') return null;
  const first = entry.t ?? null;
  const second = entry.time ?? null;
  if (first === null) return readTime(second);
  if (second === null) return readTime(first);
  const time = readTime(first);
  return readTime(second) === time ? time : null;
}

// Whether the history shows that the character traded before Hardcore Worlds opened. All that is
// known of a trade is the time the computer's clock gave it, so a yes takes all of this:
//   - two trades from at least a day before the opening (SURELY_BEFORE), a day or more apart. A
//     clock that lost its time and was put right after a while dates one such while wrong.
//   - no time that lies before one ahead of it. RuneLite writes the list newest last, so that
//     clock was set back in between, and then no time of the list can be relied on.
//   - no time from after the file was written: that clock has been set back since.
// writtenAt: when the file was written, by the same clock.
// One thing cannot be told from the list: a clock that was behind by more than a day for days on
// end, from the first trade on, and was put right later. Whoever uses the answer also asks whether
// the clock is right now (main/clock.js).
// Nothing else doubtful may give a yes either: a text that is no list of trades says no, and an
// entry whose time cannot be read is passed over. The text and what is parsed from it end here.
// The error of JSON.parse is not kept either, since it quotes the text.
function hasTradeBefore(text, writtenAt) {
  let history;
  try {
    history = JSON.parse(text);
  } catch {
    return false;
  }
  if (!Array.isArray(history)) return false;
  const times = history.map(tradeTime).filter((time) => time !== null && time > EARLIEST_TRADE);
  let latest = -Infinity;
  let latestOld = -Infinity;
  for (const time of times) {
    if (time < latest - CLOCK_SLACK_MS) return false;
    latest = Math.max(latest, time);
    if (time < SURELY_BEFORE) latestOld = Math.max(latestOld, time);
  }
  if (!Number.isFinite(writtenAt) || latest > writtenAt + CLOCK_SLACK_MS) return false;
  return latestOld - times[0] >= OLD_TRADES_SPAN_MS;
}

// The numbers of the profiles of another kind of world, such as a League or Deadman. A character
// that has one is known to RuneLite under the same number there and in the main game.
function otherModeHashes(profiles) {
  const hashes = new Set();
  for (const { rsprofile } of profiles.values()) {
    const type = rsprofile.get('type');
    const accountHash = cleanHash(rsprofile.get('accountHash'));
    if (type !== undefined && type !== 'STANDARD' && accountHash !== null) hashes.add(accountHash);
  }
  return hashes;
}

// `otherModes` and `tradedBefore` stand beside the partial and not in it: the partial is stored,
// and these two are only handed to whoever judges which market the character plays in. Both are
// said of a number alone. A profile without one is known by its name, and a name can belong to
// another character by now, so its history proves nothing.
function toAccount(profileKey, profile, at, otherHashes) {
  if (profile.rsprofile.get('type') !== 'STANDARD') return null;
  const rsn = cleanName(profile.rsprofile.get('displayName'));
  if (rsn === '') return null;
  const accountHash = cleanHash(profile.rsprofile.get('accountHash'));
  const otherModes = accountHash !== null && otherHashes.has(accountHash);
  const tradedBefore = accountHash !== null && profile.tradedBefore;

  const sections = {};
  const bankItems = parseBankItems(profile.questhelper.get('bankitems'));
  if (bankItems) sections.bank = { value: { items: bankItems }, at, source: 'questhelper' };
  const killCounts = numberTable(profile.killcount);
  if (killCounts) sections.rlKillcount = { value: killCounts, at, source: 'runelite' };
  const personalBests = numberTable(profile.personalbest);
  if (personalBests) sections.rlPersonalBest = { value: personalBests, at, source: 'runelite' };
  const slayer = slayerState(profile.slayer);
  if (slayer) sections.slayer = { value: slayer, at, source: 'runelite' };

  const partial = { rsn, sections };
  if (accountHash !== null) partial.accountHash = accountHash;
  return { accountHash, profileKey, rsn, partial, otherModes, tradedBefore };
}

export function parseRsProfile(text, fileMtimeMs) {
  // profile key -> group -> name -> value, and the one answer of the trade history beside them
  const profiles = new Map();
  for (const [key, value] of parseJavaProperties(text, isAllowedKey)) {
    const [, group, profileKey, name] = KEY_PATTERN.exec(key);
    let profile = profiles.get(profileKey);
    if (!profile) {
      profile = {
        rsprofile: new Map(),
        questhelper: new Map(),
        killcount: new Map(),
        personalbest: new Map(),
        slayer: new Map(),
        tradedBefore: false,
      };
      profiles.set(profileKey, profile);
    }
    // The history is the one name allowed of its group. It is answered here, so that its text is
    // not kept with the profile.
    if (group === TRADE_HISTORY_GROUP) profile.tradedBefore = hasTradeBefore(value, fileMtimeMs);
    else profile[group].set(name, value);
  }

  const otherHashes = otherModeHashes(profiles);
  const accounts = [];
  for (const [profileKey, profile] of profiles) {
    const account = toAccount(profileKey, profile, fileMtimeMs, otherHashes);
    if (account) accounts.push(account);
  }

  // A legacy profile (from before RuneLite keyed profiles by account hash) can linger next to the
  // current profile of the same character. Its data is old and would be merged into the same
  // account by name, so only the profile that carries the hash is returned.
  const hashedNames = new Set(
    accounts.filter((account) => account.accountHash !== null).map((account) => account.rsn.toLowerCase()),
  );
  return {
    accounts: accounts.filter((account) => account.accountHash !== null || !hashedNames.has(account.rsn.toLowerCase())),
  };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// RuneLite saves by writing a temporary file and moving it over this one. While that happens the
// file can be locked or absent for a moment, which is why those three errors are retried.
async function readWithRetry(file, fsImpl, sleep) {
  for (let retries = 0; ; retries++) {
    try {
      // stat comes first: if the file is replaced between the two calls, the time recorded is
      // the older one and the next poll reads the file again.
      const { mtimeMs } = await fsImpl.stat(file);
      // readFile opens, reads and closes in one call, so no handle outlives it.
      const text = await fsImpl.readFile(file, 'utf8');
      return { text, mtimeMs };
    } catch (error) {
      const code = error?.code;
      if (RETRY_CODES.has(code) && retries < MAX_RETRIES) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      if (code === 'ENOENT') return null;
      throw error;
    }
  }
}

/**
 * @param {string} file  path from findRsProfileFile
 * @param {{ fsImpl?: { stat: Function, readFile: Function }, sleep?: (ms: number) => Promise<void> }} [options]
 *   test seams; production callers pass only the path
 * @returns {Promise<{ accounts: object[], mtimeMs: number } | null>}  null when the file does not exist
 */
export async function readRuneliteConfig(file, { fsImpl = fs, sleep = wait } = {}) {
  const read = await readWithRetry(file, fsImpl, sleep);
  if (read === null) return null;
  const { accounts } = parseRsProfile(read.text, read.mtimeMs);
  return { accounts, mtimeMs: read.mtimeMs };
}
