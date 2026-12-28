// Official OSRS hiscores provider: builds the lookup URL, parses an index_lite.json response and
// turns it into a Partial for the account store. Also probes the ironman tables for the account mode.
//
// The hiscores report a skill or kill count the player is not ranked in as rank -1 with a filler
// level 1 or score -1/0. Those rows are dropped here, so "not ranked" stays unknown downstream.

import { HttpError } from '../http.js';

export const HISCORE_TABLES = Object.freeze({
  main: 'hiscore_oldschool',
  ironman: 'hiscore_oldschool_ironman',
  hardcore: 'hiscore_oldschool_hardcore_ironman',
  ultimate: 'hiscore_oldschool_ultimate',
  // The table of the Hardcore Worlds, by the name Jagex' documentation of the hiscores gives that instance. Its key here is
  // not "hardcore": that is the mode of ironman, and the two have nothing to do with each other.
  hardcoreWorlds: 'hiscore_oldschool_hardcore_mains',
});

// The table that lists a character of that market (shared/market/markets.js). One whose market is not known is asked for in
// the main table, as every account was before there were two.
export const tableOfMarket = (market) => (market === 'hardcore' ? 'hardcoreWorlds' : 'main');

// Most restrictive first: an ultimate or hardcore ironman is also listed on the plain ironman table.
const PROBE_ORDER = ['ultimate', 'hardcore', 'ironman'];

const HOST = 'https://secure.runescape.com';
const SOURCE = 'hiscores';

export function hiscoresUrl(rsn, table = 'main') {
  if (!Object.hasOwn(HISCORE_TABLES, table)) {
    throw new RangeError(`Unknown hiscores table: ${table}`);
  }
  // RuneLite can report a name with non-breaking spaces; the hiscores expect plain ones.
  const player = String(rsn).replace(/\u00a0/g, ' ').trim();
  return `${HOST}/m=${HISCORE_TABLES[table]}/index_lite.json?player=${encodeURIComponent(player)}`;
}

function isRankedRow(row) {
  return (
    row !== null &&
    typeof row === 'object' &&
    typeof row.name === 'string' &&
    Number.isInteger(row.rank) &&
    row.rank > 0
  );
}

export function parseHiscores(json) {
  if (!json || !Array.isArray(json.skills) || !Array.isArray(json.activities)) {
    throw new TypeError('Hiscores response has no skills or activities list');
  }

  const skills = {};
  for (const row of json.skills) {
    if (!isRankedRow(row) || !Number.isInteger(row.level) || row.level < 1) continue;
    const xp = Number.isFinite(row.xp) && row.xp >= 0 ? row.xp : null;
    skills[row.name.toLowerCase()] = { level: row.level, xp, rank: row.rank };
  }

  const activities = {};
  for (const row of json.activities) {
    if (!isRankedRow(row) || !Number.isFinite(row.score) || row.score < 0) continue;
    activities[row.name] = row.score;
  }

  return { skills, activities };
}

function isNotFound(error) {
  return error instanceof HttpError && error.status === 404;
}

// Returns null when the hiscores do not know the player (HTTP 404). Every other failure is thrown,
// so the caller can tell "not found" from "could not ask". table: a key of HISCORE_TABLES.
export async function fetchHiscores(http, rsn, now, table = 'main') {
  let json;
  try {
    json = await http.getJson(hiscoresUrl(rsn, table));
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }

  const { skills, activities } = parseHiscores(json);
  const sections = {};
  if (Object.keys(skills).length > 0) {
    sections.skills = { value: skills, at: now, source: SOURCE };
  }
  if (Object.keys(activities).length > 0) {
    sections.activities = { value: activities, at: now, source: SOURCE };
  }
  return { rsn, sections };
}

// The experience a partial of fetchHiscores() says the player has at least: { xp, skills }, that in all and { [skill]: xp } of
// the skills that are ranked. In all it is that of "Overall", or of those skills where that is not ranked. null when it says
// nothing of it.
export function experienceOf({ sections }) {
  const { overall, ...rows } = sections.skills?.value ?? {};
  const ranked = Object.entries(rows).filter(([, { xp }]) => xp !== null).map(([name, { xp }]) => [name, xp]);
  const xp = overall?.xp ?? (ranked.length > 0 ? ranked.reduce((sum, [, each]) => sum + each, 0) : null);
  return xp === null ? null : { xp, skills: Object.fromEntries(ranked) };
}

const NEAR_XP = 100_000;
// What a new character has: level 10 in Hitpoints and nothing else.
const NEW_CHARACTER_XP = 1154;

const isXp = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isNear = (a, b) => Math.abs(a - b) <= NEAR_XP;

// Whether the table of the Hardcore Worlds lists the character a snapshot shows. It is support for a question to the
// player, never proof of a market: an entry stays in that table when the character is gone from those worlds.
// there, main: what that table and the main one said, as experienceOf() gives it, null where a table does not know the name.
// live: { xp, skills } of the snapshot, skills null where it names none.
// True only where all of this holds. The total there is within 100,000 of the snapshot's, up or down, and so is every skill
// both of them name: an entry that was left behind does not grow while the character that is played does, so 100,000 parts
// the two within minutes of play. And the main table does not know the name, or with no more than a new character has: a
// name is one character on each table, and where the main one has grown as well, the hiscores cannot say which of the two
// is played. What an entry shows after a death is not known, so there is no rule for it here.
export function isListedThere(there, main, live) {
  if (!isXp(there?.xp) || !isXp(live?.xp) || !isNear(there.xp, live.xp)) return false;
  if (main !== null && !(isXp(main?.xp) && main.xp <= NEW_CHARACTER_XP)) return false;
  const [listed, seen] = [there.skills ?? {}, live.skills ?? {}];
  return Object.keys(listed).every((skill) => !isXp(listed[skill]) || !isXp(seen[skill]) || isNear(listed[skill], seen[skill]));
}

// The mode tables answer 404 for an account that is not of that mode, so the first table that
// answers is the mode. Requests run one after another to keep a single request in flight.
export async function probeMode(http, rsn) {
  for (const mode of PROBE_ORDER) {
    try {
      await http.getJson(hiscoresUrl(rsn, mode));
      return mode;
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }
  return 'main';
}
