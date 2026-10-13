// Reads account data from RuneLite's per-account config file
// (<runelite dir>/profiles2/$rsprofile--1.properties).
// Only the keys on the allow-list below are unescaped or kept in memory; every other line of
// the file is skipped unread. Nothing from the file is logged, cached or sent anywhere.

import fs from 'node:fs/promises';
import { parseJavaProperties } from './javaProperties.js';

// <group>.rsprofile.<profile key>.<name>. The name may contain dots itself.
const KEY_PATTERN = /^([^.]+)\.rsprofile\.([^.]+)\.(.+)$/;
const IDENTITY_NAMES = new Set(['displayName', 'type', 'accountHash']);
const ANY_NAME_GROUPS = new Set(['killcount', 'personalbest', 'slayer']);
const SLAYER_NAMES = ['taskName', 'amount', 'initialAmount', 'taskLocation', 'points', 'streak'];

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

function toAccount(profileKey, profile, at) {
  if (profile.rsprofile.get('type') !== 'STANDARD') return null;
  const rsn = cleanName(profile.rsprofile.get('displayName'));
  if (rsn === '') return null;
  const accountHash = cleanHash(profile.rsprofile.get('accountHash'));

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
  return { accountHash, profileKey, rsn, partial };
}

export function parseRsProfile(text, fileMtimeMs) {
  // profile key -> group -> name -> value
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
      };
      profiles.set(profileKey, profile);
    }
    profile[group].set(name, value);
  }

  const accounts = [];
  for (const [profileKey, profile] of profiles) {
    const account = toAccount(profileKey, profile, fileMtimeMs);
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
