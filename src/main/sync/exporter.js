// Adapter for the Plugin Hub plugin "Account Data Exporter", which writes one JSON snapshot per
// account into <runelite dir>/account-data-exporter/ (latest.json and <RSN>.json). This is the only
// module that knows that format: it checks the schema version and turns a snapshot into a Partial
// for the account store. It only ever reads; nothing is written inside the RuneLite directory.
//
// What keeps bad data out: only schema major 1 is read; a section the file does not carry produces
// no section; and a container the plugin has not seen yet (a bank that was never opened) produces
// no section either, so it can never replace a bank known from another source with an empty one.

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { normaliseRsn } from '../../shared/account.js';

const SOURCE = 'exporter';
const SUPPORTED_MAJOR = 1;

// accountTypeName slugs. Every "*group_ironman" slug maps to 'group' and is handled separately.
const MODE_BY_ACCOUNT_TYPE = new Map([
  ['normal', 'main'],
  ['ironman', 'ironman'],
  ['hardcore_ironman', 'hardcore'],
  ['ultimate_ironman', 'ultimate'],
]);

const CONTAINERS = ['bank', 'inventory', 'equipment'];
const QUEST_STATES = new Set(['NOT_STARTED', 'IN_PROGRESS', 'FINISHED']);
const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];

export function exporterDir(runeliteDir) {
  return path.join(runeliteDir, 'account-data-exporter');
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function countOrNull(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
}

// schemaVersion is a semver string such as "1.3.0"; files from before that scheme carry the integer 1.
function schemaMajor(version) {
  if (Number.isInteger(version)) return version;
  if (typeof version !== 'string') return null;
  const match = /^(\d+)(?:[.+-]|$)/.exec(version.trim());
  return match ? Number(match[1]) : null;
}

function modeFor(accountTypeName) {
  if (typeof accountTypeName !== 'string') return null;
  if (accountTypeName.endsWith('group_ironman')) return 'group';
  return MODE_BY_ACCOUNT_TYPE.get(accountTypeName) ?? null;
}

function parseSkills(skills) {
  if (!isRecord(skills)) return null;
  const value = {};
  for (const [name, stat] of Object.entries(skills)) {
    const key = name.toLowerCase();
    if (key === 'overall' || !isRecord(stat)) continue;
    if (!Number.isInteger(stat.level) || stat.level < 1) continue;
    value[key] = { level: stat.level, xp: countOrNull(stat.xp), rank: null };
  }
  return Object.keys(value).length > 0 ? value : null;
}

// A container counts only once the plugin has really seen it: `loaded` true and a capture time.
// Until the bank is opened the plugin writes { loaded: false, lastSeenTimestamp: 0, items: [] }.
function parseContainer(container) {
  if (!isRecord(container) || container.loaded !== true) return null;
  const at = container.lastSeenTimestamp;
  if (!Number.isFinite(at) || at <= 0 || !Array.isArray(container.items)) return null;

  // The inventory holds unstackable items as one row per slot; merge them into one row per id.
  const quantities = new Map();
  for (const item of container.items) {
    if (!isRecord(item)) continue;
    const { id, quantity } = item;
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(quantity) || quantity <= 0) continue;
    quantities.set(id, (quantities.get(id) ?? 0) + quantity);
  }
  return { value: { items: Array.from(quantities, ([id, qty]) => ({ id, qty })) }, at };
}

function parseQuests(quests) {
  if (!isRecord(quests) || !Array.isArray(quests.entries)) return null;
  const value = {};
  for (const entry of quests.entries) {
    if (!isRecord(entry) || typeof entry.name !== 'string' || entry.name === '') continue;
    if (!QUEST_STATES.has(entry.state)) continue;
    value[entry.name] = entry.state;
  }
  return Object.keys(value).length > 0 ? value : null;
}

function parseDiaries(diaries) {
  if (!isRecord(diaries) || !Array.isArray(diaries.regions)) return null;
  const value = {};
  for (const region of diaries.regions) {
    if (!isRecord(region) || typeof region.name !== 'string' || region.name === '') continue;
    // A tier the file does not state is unknown, not "not done", so such a region is left out.
    if (!DIARY_TIERS.every((tier) => typeof region[tier]?.complete === 'boolean')) continue;
    value[region.name] = Object.fromEntries(DIARY_TIERS.map((tier) => [tier, region[tier].complete]));
  }
  return Object.keys(value).length > 0 ? value : null;
}

function parseCombatAchievements(combatAchievements) {
  if (!isRecord(combatAchievements) || !Array.isArray(combatAchievements.tiers)) return null;
  const tiers = [];
  for (const tier of combatAchievements.tiers) {
    if (!isRecord(tier) || typeof tier.name !== 'string') continue;
    if (countOrNull(tier.completed) === null || countOrNull(tier.total) === null) continue;
    tiers.push({ name: tier.name, completed: tier.completed, total: tier.total });
  }
  return tiers.length > 0 ? { tiers } : null;
}

function parseSlayer(slayer) {
  if (!isRecord(slayer) || !isRecord(slayer.currentTask)) return null;
  const current = slayer.currentTask;
  if (typeof current.hasTask !== 'boolean') return null;

  // The plugin keeps the name and amounts of the finished task in the file; hasTask says it is over.
  const active = current.hasTask && typeof current.name === 'string' && current.name !== '';
  const hasArea = active && typeof current.areaName === 'string' && current.areaName !== '';
  return {
    task: active ? current.name : null,
    amount: active ? countOrNull(current.amountRemaining) : null,
    initialAmount: active ? countOrNull(current.initialAmount) : null,
    location: hasArea ? current.areaName : null,
    points: countOrNull(slayer.points),
    streak: countOrNull(slayer.tasksCompletedStreak),
  };
}

export function parseExporterSnapshot(json) {
  if (!isRecord(json)) return { ok: false, error: 'invalid' };

  // The version is checked before anything else: a future major may have moved every other field.
  const major = schemaMajor(json.schemaVersion);
  if (major === null) return { ok: false, error: 'invalid' };
  if (major !== SUPPORTED_MAJOR) {
    return { ok: false, error: 'schema', schemaVersion: json.schemaVersion };
  }

  const { rsn, timestamp } = json;
  if (typeof rsn !== 'string' || rsn.trim() === '') return { ok: false, error: 'invalid' };
  if (!Number.isFinite(timestamp) || timestamp <= 0) return { ok: false, error: 'invalid' };

  const sections = {};
  const add = (name, value, at) => {
    if (value !== null) sections[name] = { value, at, source: SOURCE };
  };

  add('skills', parseSkills(json.skills), timestamp);
  for (const name of CONTAINERS) {
    const container = parseContainer(json[name]);
    // A container can be older than the snapshot: the plugin serves its last copy with the old time.
    if (container) add(name, container.value, container.at);
  }
  add('quests', parseQuests(json.quests), timestamp);
  add('diaries', parseDiaries(json.achievementDiaries), timestamp);
  add('ca', parseCombatAchievements(json.combatAchievements), timestamp);
  add('slayer', parseSlayer(json.slayer), timestamp);

  const mode = modeFor(json.accountTypeName);
  const partial = mode ? { rsn, mode, modeSource: SOURCE, sections } : { rsn, sections };

  return { ok: true, rsn, loggedIn: json.gameState === 'LOGGED_IN', timestamp, partial };
}

// readFile opens, reads and closes in one call, so no handle stays open on a file the plugin
// replaces every few seconds. A file that cannot be read or parsed is skipped: the next poll retries.
async function readJsonFile(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

export async function readExporterSnapshots(runeliteDir) {
  const empty = { snapshots: [], schemaError: null };
  if (typeof runeliteDir !== 'string' || runeliteDir === '') return empty;

  const dir = exporterDir(runeliteDir);
  let names;
  try {
    names = await readdir(dir);
  } catch {
    return empty; // no folder: the plugin is not installed or has never run
  }

  // latest.json repeats one of the <RSN>.json files, and an account can have files under two
  // spellings of its name, so keep one snapshot per normalised name: the newest.
  const newestByRsn = new Map();
  let schemaError = null;
  for (const name of names.sort()) {
    if (!name.toLowerCase().endsWith('.json')) continue;
    const parsed = parseExporterSnapshot(await readJsonFile(path.join(dir, name)));
    if (!parsed.ok) {
      if (parsed.error === 'schema') {
        schemaError = `Account Data Exporter schema ${parsed.schemaVersion} is not supported`;
      }
      continue;
    }
    const key = normaliseRsn(parsed.rsn);
    const known = newestByRsn.get(key);
    if (!known || parsed.timestamp > known.timestamp) newestByRsn.set(key, parsed);
  }

  const snapshots = [...newestByRsn.values()].sort((a, b) => b.timestamp - a.timestamp);
  return { snapshots, schemaError };
}
