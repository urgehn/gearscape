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
});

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
// so the caller can tell "not found" from "could not ask".
export async function fetchHiscores(http, rsn, now) {
  let json;
  try {
    json = await http.getJson(hiscoresUrl(rsn));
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
