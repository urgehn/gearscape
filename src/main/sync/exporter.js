// Adapter for the Plugin Hub plugin "Account Data Exporter", which writes one JSON snapshot per
// account into its folder in the RuneLite directory (latest.json and <RSN>.json; runeliteDir.js knows
// where that folder can be). This is the only module that knows that format: it checks the schema version and turns a snapshot into a Partial
// for the account store, and into what it says of this very moment (`live`), which is not stored.
// Beside them it says which containers are older copies of the plugin's (`cached`), and withoutCopies() keeps those out of a Partial.
// It only ever reads; nothing is written inside the RuneLite directory.
//
// What keeps bad data out: only schema major 1 is read; a section the file does not carry produces
// no section; and a container the plugin has not seen yet (a bank that was never opened) produces
// no section either, so it can never replace a bank known from another source with an empty one.

import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { normaliseRsn } from '../../shared/account.js';
import { exporterDirs } from './runeliteDir.js';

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
// Those of them that are on the player, which the client knows of without anything being opened.
const ON_PLAYER = ['inventory', 'equipment'];
// Smaller containers of the same shape, which together make the one `storage` section.
const STORAGE_CONTAINERS = ['seedVault', 'lootingBag', 'seedBox', 'tackleBox', 'forestryKit', 'huntsmansKit'];
// Each section that is made of containers, with the containers of the file it is made of.
const CONTAINER_SECTIONS = new Map([...CONTAINERS.map((name) => [name, [name]]), ['storage', STORAGE_CONTAINERS]]);
// The keys of slayer.autoKill, as the plugin's SlayerBuilder writes them.
const AUTO_KILL_KEYS = ['desertLizards', 'gargoyles', 'rockslugs', 'zygomites'];
const QUEST_STATES = new Set(['NOT_STARTED', 'IN_PROGRESS', 'FINISHED']);
const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];
// The game's words for a Grand Exchange slot. An empty one the plugin leaves out.
const OFFER_STATES = new Map([
  ['BUYING', { side: 'buy', state: 'running' }],
  ['BOUGHT', { side: 'buy', state: 'finished' }],
  ['CANCELLED_BUY', { side: 'buy', state: 'cancelled' }],
  ['SELLING', { side: 'sell', state: 'running' }],
  ['SOLD', { side: 'sell', state: 'finished' }],
  ['CANCELLED_SELL', { side: 'sell', state: 'cancelled' }],
]);
// The lists of items a saved setup of the plugin "Inventory Setups" is made of.
const SETUP_LISTS = ['inventory', 'equipment', 'runePouch', 'boltPouch', 'quiver'];
// Without all of these nothing can be said of a day of use (shared/portfolio/use.js).
const USE_BLOCKS = ['inventory', 'equipment', 'combat'];
// A container whose own time is further back than this was not on the player when the snapshot was taken.
const LIVE_MS = 60_000;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function countOrNull(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
}

function textOrNull(value) {
  return typeof value === 'string' && value !== '' ? value : null;
}

// For a number that is never 0: 0 stands where the plugin did not have it yet.
function positiveOrNull(value) {
  return Number.isInteger(value) && value > 0 ? value : null;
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

// Every storage container the plugin has seen, as one item list. Each is opened or checked on
// its own, so each has its own capture time; the section carries the newest. A container that
// does not count adds neither items nor a time, and with none that counts there is no section.
// copies: those of them that are older copies, each with its own time: what was sold since may still be in them
// (shared/portfolio/stock.js). It is there only where there are any. A live one changes its time with every file, and the section
// would be a new one each time, so of those nothing is said.
function parseStorage(json) {
  const quantities = new Map();
  const copies = [];
  let at = null;
  for (const name of STORAGE_CONTAINERS) {
    const container = parseContainer(json[name]);
    if (!container) continue;
    at = at === null ? container.at : Math.max(at, container.at);
    if (copyTime(json[name]) !== null && container.value.items.length > 0) copies.push({ name, at: container.at, items: container.value.items });
    for (const { id, qty } of container.value.items) quantities.set(id, (quantities.get(id) ?? 0) + qty);
  }
  if (at === null) return null;
  return { value: { items: Array.from(quantities, ([id, qty]) => ({ id, qty })), ...(copies.length > 0 && { copies }) }, at };
}

// Until a container is opened again the plugin gives the one it saw last, with the time it had then, and says so with
// `fromCache`. After a League that copy is the League's. → the time of a container that counts and that the file does not
// call live, else null. Only the word false calls one live: a file that does not say it is not taken to mean it.
function copyTime(container) {
  const parsed = parseContainer(container);
  return parsed === null || container.fromCache === false ? null : parsed.at;
}

// Whether the file holds an older copy of what the player has on them, while they were logged in. The client is told of the
// inventory and the worn gear at every login, but holds nothing at all for one of them that is empty since. The plugin cannot
// tell that from a container it did not get, and gives its last copy. So the container is empty: counted beside a bank of this
// minute, what went from one to the other since would be there twice, and what was sold would still be there. That nothing
// means empty is what plugins go by; RuneLite's own description says only that it can be missing. Only the word true calls a
// container a copy here.
const isEmptySince = (json, name) => ON_PLAYER.includes(name) && json.gameState === 'LOGGED_IN'
  && parseContainer(json[name]) !== null && json[name].fromCache === true;

// → { [section]: [ms] }: for each section that holds such copies, the time of each of them. A section without one is not
// named. It is of the file and not of the account, so it is no part of the Partial.
function parseCached(json) {
  const cached = {};
  for (const [section, names] of CONTAINER_SECTIONS) {
    const times = names.filter((name) => !isEmptySince(json, name)).map((name) => copyTime(json[name])).filter((at) => at !== null);
    if (times.length > 0) cached[section] = times;
  }
  return cached;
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

// The game's own count of the account's quest points (the stage 3b part 1 plan, D9): quests.questPoints
// as a whole number of at least 0. The saved schema does not name the field, and a file without it
// gives no section: the count is then worked out from the quest states, as a bound where some are
// not known.
function parseQuestPoints(quests) {
  const points = isRecord(quests) ? countOrNull(quests.questPoints) : null;
  return points === null ? null : { points };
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

// The tasks of one tier, or null. The plugin writes them only while its task-list option is on,
// so a tier without a usable list says nothing about its tasks: it gets no `tasks` key at all.
function parseTasks(tasks) {
  if (!Array.isArray(tasks)) return null;
  const valid = [];
  for (const task of tasks) {
    if (!isRecord(task) || countOrNull(task.id) === null) continue;
    if (textOrNull(task.name) === null || typeof task.completed !== 'boolean') continue;
    valid.push({ id: task.id, name: task.name, completed: task.completed });
  }
  return valid.length > 0 ? valid : null;
}

function parseCombatAchievements(combatAchievements) {
  if (!isRecord(combatAchievements) || !Array.isArray(combatAchievements.tiers)) return null;
  const tiers = [];
  for (const tier of combatAchievements.tiers) {
    if (!isRecord(tier) || typeof tier.name !== 'string') continue;
    if (countOrNull(tier.completed) === null || countOrNull(tier.total) === null) continue;
    const tasks = parseTasks(tier.tasks);
    tiers.push({ name: tier.name, completed: tier.completed, total: tier.total, ...(tasks ? { tasks } : {}) });
  }
  return tiers.length > 0 ? { tiers } : null;
}

// slayer.unlocks maps a reward-shop unlock to its varbit value, which is not zero once bought.
// The names are the file's, so the table is built with Object.fromEntries: a name such as
// "__proto__" becomes an ordinary property.
function parseUnlocks(unlocks) {
  if (!isRecord(unlocks)) return null;
  return Object.fromEntries(
    Object.entries(unlocks)
      .filter(([, value]) => Number.isFinite(value))
      .map(([name, value]) => [name, value !== 0]),
  );
}

function parseAutoKill(autoKill) {
  if (!isRecord(autoKill)) return null;
  return Object.fromEntries(
    AUTO_KILL_KEYS.map((name) => [name, Number.isFinite(autoKill[name]) && autoKill[name] !== 0]),
  );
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
    // The plugin resolves the task name from the task id and the boss from an id of its own, so
    // a boss task can arrive as the task "Boss" with the boss named only here.
    bossName: active ? textOrNull(current.bossName) : null,
    master: active ? textOrNull(current.assignedMasterName) : null,
    unlocks: parseUnlocks(slayer.unlocks),
    autoKill: parseAutoKill(slayer.autoKill),
  };
}

// The filled slots of the Grand Exchange. A slot whose offer cannot be read stays in the list, with null for what
// is not known: left out it would look empty, which ends the offer it held. For the same reason one slot
// without a number leaves the whole list unknown.
function parseOffers(grandExchange) {
  if (!isRecord(grandExchange) || grandExchange.loaded !== true || !Array.isArray(grandExchange.offers)) return null;
  const { offers } = grandExchange;
  if (!offers.every((offer) => isRecord(offer) && countOrNull(offer.slot) !== null)) return null;
  return offers.map((offer) => {
    const { side, state } = OFFER_STATES.get(offer.state) ?? { side: null, state: null };
    return {
      slot: offer.slot,
      side,
      itemId: positiveOrNull(offer.itemId),
      listed: countOrNull(offer.listedPrice),
      total: countOrNull(offer.totalQuantity),
      done: countOrNull(offer.completedQuantity),
      spent: countOrNull(offer.spent),
      state,
    };
  });
}

// "In combat" is a hit within the last ten seconds, also one of poison while the player talks to a banker. So the
// target has to be one that can be fought: a player, or something that shows its health.
function parseFighting(combat) {
  if (!isRecord(combat) || typeof combat.inCombat !== 'boolean') return null;
  const { inCombat, target } = combat;
  return inCombat && isRecord(target) && (target.type === 'player' || target.healthPresent === true);
}

// The ids in a container, null when it is not known or when the plugin served an older copy of it.
function liveIds(json, timestamp) {
  const container = parseContainer(json);
  if (container === null || timestamp - container.at > LIVE_MS) return null;
  return container.value.items.map(({ id }) => id);
}

// The setups saved in RuneLite: each name with every item in it, whatever it is saved for.
function parseSetups(inventorySetups) {
  if (!isRecord(inventorySetups) || !Array.isArray(inventorySetups.setups)) return null;
  return inventorySetups.setups
    .filter((setup) => isRecord(setup) && textOrNull(setup.name) !== null)
    .map((setup) => {
      const listed = SETUP_LISTS.flatMap((list) => (Array.isArray(setup[list]) ? setup[list] : [])).map((item) => item?.id);
      const more = Array.isArray(setup.additionalItemIds) ? setup.additionalItemIds : [];
      return { name: setup.name, ids: [...new Set([...listed, ...more])].filter((id) => positiveOrNull(id) !== null) };
    });
}

// { [skill]: experience } of the skills whose experience the file says, or null.
function parseExperience(skills) {
  const known = Object.entries(parseSkills(skills) ?? {}).filter(([, { xp }]) => xp !== null);
  return known.length > 0 ? Object.fromEntries(known.map(([name, { xp }]) => [name, xp])) : null;
}

// The map is cut into pieces of 64 by 64 squares, numbered 256 × column + row. The surface ends with row 63. Dungeons and
// places with an entrance of their own lie in rows behind it. Death's Office is thought to be one of them, which nobody
// checked in the game.
const SURFACE_ROWS = 64;
const isOutside = (region) => (positiveOrNull(region) === null ? null : region % 256 < SURFACE_ROWS);

// The map has 256 columns, so no piece of it has a number from here on.
const MAP_PIECES = 256 * 256;
// → the number of a piece of the map, or null. 0 stands where the plugin did not have the place yet, and a number past the
// map is of a broken file. Neither is taken for a place: the next real piece would look like a walk away from it.
const pieceOrNull = (region) => (positiveOrNull(region) !== null && region < MAP_PIECES ? region : null);

// Tutorial Island, where a new character is thought to begin, a Hardcore one too and in an ordinary world: the pieces in
// columns 47 to 49 and rows 47 to 49. The square was worked out from where the island lies on the map and was not checked in
// the game, and no list of its pieces could be checked against a source. So the whole square is taken, which may hold more
// than the island: one that is too large only proves less.
const TUTORIAL_SQUARE = [47, 48, 49]; // the columns, and the rows as well
const isTutorial = (region) =>
  pieceOrNull(region) === null ? null : [Math.floor(region / 256), region % 256].every((place) => TUTORIAL_SQUARE.includes(place));

// What the snapshot says of the moment it was taken, for whoever follows the account from one to the next. It is
// no section and is not stored. Each part is null when its block is missing, not loaded or malformed. xp, skills: the
// experience in all and in each skill, which tells whose save this is. outside: whether the player stands on the surface of
// the game's map. tutorial: whether the player stands in the square taken for Tutorial Island, which may hold more than the
// island: true proves nothing and is no sign of a new character. region: the number of the piece of the map the player
// stands in, as the file gives it, for whoever has to see that the player walked from one piece into another. Both are null
// where the file names no piece of the map. region is for memory alone: nobody writes it down or logs it, and nothing else
// is taken of where. bankIsLive: whether the file holds the bank as it is. Else there is none, or the plugin's last copy of
// one, which after a League is the League's. leftOut: which of the blocks a day of use needs are not in the file at all, as
// they are turned off in the plugin.
function parseLive(json, timestamp) {
  const region = json.location?.regionId;
  return {
    xp: positiveOrNull(json.totalXp),
    skills: parseExperience(json.skills),
    world: positiveOrNull(json.world),
    outside: isOutside(region),
    tutorial: isTutorial(region),
    region: pieceOrNull(region),
    offers: parseOffers(json.grandExchange),
    fighting: parseFighting(json.combat),
    worn: liveIds(json.equipment, timestamp),
    carried: liveIds(json.inventory, timestamp),
    bankIsLive: parseContainer(json.bank) !== null && json.bank.fromCache === false,
    setups: parseSetups(json.inventorySetups),
    leftOut: USE_BLOCKS.filter((name) => (json[name] ?? null) === null),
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
    // A bank can be older than the snapshot: the plugin serves its last copy with the old time.
    if (isEmptySince(json, name)) add(name, { items: [] }, timestamp);
    else if (container) add(name, container.value, container.at);
  }
  const storage = parseStorage(json);
  if (storage) add('storage', storage.value, storage.at);
  add('quests', parseQuests(json.quests), timestamp);
  add('questPoints', parseQuestPoints(json.quests), timestamp);
  add('diaries', parseDiaries(json.achievementDiaries), timestamp);
  add('ca', parseCombatAchievements(json.combatAchievements), timestamp);
  add('slayer', parseSlayer(json.slayer), timestamp);

  const mode = modeFor(json.accountTypeName);
  const partial = mode ? { rsn, mode, modeSource: SOURCE, sections } : { rsn, sections };

  // The store is handed the partial alone. Which of its sections hold an older copy stands beside it.
  const cached = parseCached(json);
  return { ok: true, rsn, loggedIn: json.gameState === 'LOGGED_IN', timestamp, partial, cached, live: parseLive(json, timestamp) };
}

// Keeps the older copies of a snapshot out of its Partial, for whoever has reason to think that they are of another save.
// partial, cached: as parseExporterSnapshot() gives them. from, until: the start of the sitting, which is the row of
// snapshots this one belongs to, and the time of this snapshot. stored(section): that section as the account has it stored,
// of which the time (`at`) and where it came from (`source`) are read, null where the account has none. mayFill: whether a
// copy may fill a section the account does not have.
// → { partial, leftOut }: the names of the sections that were kept out, and the partial without them. Where none is kept out
// it is the partial that was given. That one is never changed: the parser's answer is remembered and handed out again.
//
// A copy is of the sitting where its time lies between the start of the sitting and the snapshot, both included: the plugin
// saw that container while this sitting was played, and it always counts. Every other copy is an older one: one from before
// the start, and one dated after the snapshot it lies in, which is what a clock that was set back leaves. Where the start or
// the time of the snapshot is not known, no copy is taken to be of the sitting. A time of 0 or less is not known, as
// everywhere in this file.
//
// A section stays out where one of its copies is an older one, and
//   nothing is stored and mayFill is not true, or
//   the exporter stored what is there, and that copy is newer than it, or
//   what is there came from another source, or does not say where from or when.
// An older copy that is not newer than what the exporter stored is in it already, so one looting bag opened last week does
// not keep the live seed vault out for good. That is true of the exporter's own sections alone. A bank can also be stored
// from Quest Helper, with the time of RuneLite's settings file, and an older copy is not in that one: let in, it would take
// its place whatever mayFill says, since the store ranks the exporter above Quest Helper.
export function withoutCopies(partial, cached, { from, until, stored, mayFill }) {
  const isOfSitting = (at) => Number.isFinite(from) && from > 0 && Number.isFinite(until) && at >= from && at <= until;
  const leftOut = [...CONTAINER_SECTIONS.keys()].filter((section) => {
    if (!Object.hasOwn(partial.sections, section)) return false;
    const old = (cached[section] ?? []).filter((at) => !isOfSitting(at));
    if (old.length === 0) return false;
    const kept = stored(section) ?? null;
    if (kept === null) return mayFill !== true;
    if (kept.source !== SOURCE || !Number.isFinite(kept.at)) return true;
    return old.some((at) => at > kept.at);
  });
  if (leftOut.length === 0) return { partial, leftOut };
  const sections = Object.fromEntries(Object.entries(partial.sections).filter(([name]) => !leftOut.includes(name)));
  return { partial: { ...partial, sections }, leftOut };
}

// readFile opens, reads and closes in one call, so no handle stays open on a file the plugin
// replaces every few seconds. → the text, or null for a file that cannot be read.
async function readText(file) {
  try {
    return await readFile(file, 'utf8');
  } catch {
    return null;
  }
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// → { mtimeMs, size } of a file, or null for what cannot be stat-ed or is no file.
async function fileStamp(file) {
  try {
    const stats = await stat(file);
    return stats.isFile() ? { mtimeMs: stats.mtimeMs, size: stats.size } : null;
  } catch {
    return null;
  }
}

// → the paths of the JSON files in a folder, or null when there is no such folder.
async function jsonFilesIn(dir) {
  try {
    const names = await readdir(dir);
    return names.filter((name) => name.toLowerCase().endsWith('.json')).map((name) => path.join(dir, name));
  } catch {
    return null;
  }
}

// Reads the snapshots of the exporter, from both places its folder can be in: after a move the old
// one can still hold accounts that were not played since. → { snapshots, schemaError, read }: one
// snapshot per account, the newest first; the message for a file of a schema that is not supported,
// or null; and the number of files whose text was read in this call.
//
// cache: a Map the caller keeps between calls, path of a file → { mtimeMs, size, parsed }. With it a
// file is read only when its size or its modification time is not that of its entry; else the
// entry's parsed snapshot is used. That is what lets the folder be looked at every five seconds.
// An entry is kept only for a file that gave a snapshot, or the answer that its schema is not
// supported. A file that cannot be stat-ed, read or parsed has no entry afterwards, so it is
// read again on the next call: the plugin may be replacing it at this moment. An entry whose
// file is gone is removed. Without a cache every file is read.
export async function readExporterSnapshots(runeliteDir, { cache = null } = {}) {
  const seen = cache instanceof Map ? cache : null;
  const empty = { snapshots: [], schemaError: null, read: 0 };
  // No folder: the plugin is not installed or has never run. Nothing of it is remembered.
  const nothing = () => {
    seen?.clear();
    return empty;
  };
  if (typeof runeliteDir !== 'string' || runeliteDir === '') return nothing();

  const folders = (await Promise.all(exporterDirs(runeliteDir).map(jsonFilesIn))).filter((files) => files !== null);
  if (folders.length === 0) return nothing();
  const files = folders.flat().sort();
  for (const file of [...(seen?.keys() ?? [])]) {
    if (!files.includes(file)) seen.delete(file);
  }

  // latest.json repeats one of the <RSN>.json files, and an account can have files under two
  // spellings of its name, so keep one snapshot per normalised name: the newest.
  const newestByRsn = new Map();
  let schemaError = null;
  let read = 0;
  for (const file of files) {
    // Taken before the read: when the file changes in between, the entry carries the older
    // stamp and the next call reads the file again.
    const stamp = seen ? await fileStamp(file) : null;
    const entry = seen?.get(file);
    let parsed;
    if (stamp && entry && entry.mtimeMs === stamp.mtimeMs && entry.size === stamp.size) {
      parsed = entry.parsed;
    } else {
      const text = await readText(file);
      if (text !== null) read += 1;
      parsed = parseExporterSnapshot(text === null ? null : parseJson(text));
      if (seen && stamp && (parsed.ok || parsed.error === 'schema')) seen.set(file, { ...stamp, parsed });
      else seen?.delete(file);
    }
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
  return { snapshots, schemaError, read };
}
