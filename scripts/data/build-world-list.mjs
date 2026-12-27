// Writes src/shared/market/worldList.js, the list of worlds the app ships, from the facts in scripts/data/worlds.json:
//
//   node scripts/data/build-world-list.mjs [--check]
//
// The facts were read by hand and are kept by hand. From where and when stands in docs/DATA-SOURCES.md under "The list of
// worlds", and only there. The owner accepted shipping them as the number of a world, its kind and two dates, and as nothing
// else. So worlds.json holds the time the list was read and a row for each world, and a row holds
//
//   world   its number
//   kind    ordinary, hardcore (Hardcore Worlds) or other (another save). A world whose kind proves nothing has no row,
//           which is the same as a world nobody listed
//   from    the moment from which the kind holds, null where none is known
//   until   the moment from which it holds no more, null where none is known
//
// The script refuses a row with any other field, so no name, activity, flag, note, source or address of a world gets into
// the app by way of this file. A moment is written "2026-11-04T11:00:00Z", whole and in UTC. Where only the day is known,
// whoever writes the row takes the moment that proves less. An ordinary or a Hardcore world needs a start, and none before
// Hardcore Worlds opened: what a world of the time before proves is not the business of this list. A world of another save
// takes no dates: it is one at any time, which keeps something out of an account and never lets anything in.
//
// The list is generated: never edit worldList.js by hand. A second run on the same facts changes no byte. With --check
// nothing is written, and a list that differs from what the facts make exits 1. Nothing is fetched.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HARDCORE_OPENED } from '../../src/shared/market/markets.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FACTS_FILE = path.resolve(HERE, 'worlds.json');
export const LIST_FILE = path.resolve(HERE, '../../src/shared/market/worldList.js');
const USAGE = 'usage: node scripts/data/build-world-list.mjs [--check]';

const FIELDS = ['world', 'kind', 'from', 'until'];
const KINDS = ['ordinary', 'hardcore', 'other'];
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const ONLY = 'a row holds world, kind, from and until, and nothing else';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// text: "2026-11-04T11:00:00Z". → its milliseconds, or null where it is no such moment: a day without a time, another
// zone, or a day its month does not have, which a computer would count on into the next one.
function momentOf(text) {
  if (typeof text !== 'string' || !MOMENT.test(text)) return null;
  const at = Date.parse(text);
  return Number.isNaN(at) || new Date(at).toISOString() !== text.replace('Z', '.000Z') ? null : at;
}

// fact: a row of worlds.json. → [world, kind, from, until], the times in milliseconds. Throws on what is no such row.
function rowOf(fact) {
  if (!isRecord(fact)) throw new Error(`${JSON.stringify(fact)}: a world is written as { world, kind, from, until }`);
  const { world, kind } = fact;
  if (!Number.isSafeInteger(world) || world < 1) throw new Error(`${JSON.stringify(world) ?? 'nothing'} is not the number of a world`);
  const strange = Object.keys(fact).filter((field) => !FIELDS.includes(field));
  if (strange.length > 0) throw new Error(`world ${world} has the field ${strange.join(', ')}: ${ONLY}`);
  const lacking = FIELDS.filter((field) => !Object.hasOwn(fact, field));
  if (lacking.length > 0) throw new Error(`world ${world} lacks ${lacking.join(', ')}: ${ONLY}`);
  if (!KINDS.includes(kind)) throw new Error(`world ${world} is of a kind that is none of ${KINDS.join(', ')}`);

  const [from, until] = ['from', 'until'].map((field) => {
    if (fact[field] === null) return null;
    const at = momentOf(fact[field]);
    if (at === null) throw new Error(`world ${world}: ${field} is no moment like "2026-11-04T11:00:00Z"`);
    return at;
  });
  // A world of another save is one at any time, so it stands without dates. The two kinds that can prove a market need
  // a start.
  const isDated = from !== null || until !== null;
  if (kind === 'other' && isDated) throw new Error(`world ${world} is of another save and takes no dates`);
  const lacksStart = kind !== 'other' && (from === null || from < HARDCORE_OPENED);
  if (lacksStart) throw new Error(`world ${world} needs a start, and none before Hardcore Worlds opened`);
  if (from !== null && until !== null && until <= from) throw new Error(`world ${world} ends before it begins`);
  return [world, kind, from, until];
}

// facts: { readAt, worlds }, as worlds.json holds them. → the text of worldList.js. Throws on a number that is there twice,
// on a kind it does not know, and on any field that is not one of the four, among the rows or beside them.
export function buildWorldList(facts) {
  if (!isRecord(facts) || !Array.isArray(facts.worlds)) throw new Error('the facts hold no list of worlds');
  const { readAt, worlds, ...more } = facts;
  const strange = Object.keys(more);
  if (strange.length > 0) throw new Error(`the facts have the field ${strange.join(', ')}: they hold readAt and worlds alone`);
  const readAtMs = momentOf(readAt);
  if (readAtMs === null) throw new Error('readAt is no moment like "2026-11-04T11:00:00Z"');

  const rows = worlds.map(rowOf).sort(([a], [b]) => a - b);
  const twice = rows.find(([world], index) => index > 0 && rows[index - 1][0] === world);
  if (twice !== undefined) throw new Error(`world ${twice[0]} is there twice`);

  const line = ([world, kind, from, until]) => `  [${world}, '${kind}', ${from}, ${until}],`;
  return `// The list of worlds: for each world that GearScape can place its number, its kind, and the moments from which and until
// which that kind holds, in milliseconds as Date counts them, null where none is known. The kinds are 'ordinary' (the main
// game), 'hardcore' (Hardcore Worlds) and 'other' (another save). A world without a row proves nothing. What a row says of
// a character that was seen in its world, and for how long the list may be believed, is the business of worlds.js.
//
// Written by scripts/data/build-world-list.mjs from scripts/data/worlds.json: never edit this file by hand. A row holds
// these four things and nothing else. The owner made that a condition of shipping the list (docs/DATA-SOURCES.md).

// When the list was read: ${readAt}.
export const LIST_READ_AT = ${readAtMs};

export const WORLD_ROWS = Object.freeze([
${rows.map(line).join('\n')}
].map((row) => Object.freeze(row)));
`;
}

// factsFile: worlds.json. listFile: worldList.js. check: compare and write nothing. log: where the lines go.
// → the exit code: 0, or 1 where the list is not what the facts make (check). Facts the script refuses throw, and
// nothing is written.
export function writeWorldList({ factsFile = FACTS_FILE, listFile = LIST_FILE, check = false, log = console.log } = {}) {
  const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
  const text = buildWorldList(facts);
  const count = (kind) => facts.worlds.filter((each) => each.kind === kind).length;
  log(`worlds: ${count('ordinary')} ordinary, ${count('hardcore')} Hardcore and ${count('other')} other`);

  if (!check) {
    writeFileSync(listFile, text);
    log(`written to ${listFile}`);
    return 0;
  }
  let existing = null;
  try {
    existing = readFileSync(listFile, 'utf8');
  } catch {
    log(`${listFile} is missing`);
    return 1;
  }
  log(existing === text ? 'the list is what the facts make' : 'the list differs from what the facts make: run the script without --check');
  return existing === text ? 0 : 1;
}

// argv: what stands after the name of the script. → { check }. Throws on anything but --check, so that a slip of the hand
// does not write the list where a check was meant.
export function argsOf(argv) {
  const unknown = argv.find((arg) => arg !== '--check');
  if (unknown !== undefined) throw new Error(`${USAGE}\nunknown argument: ${unknown}`);
  return { check: argv.includes('--check') };
}

function main(argv) {
  process.exitCode = writeWorldList(argsOf(argv));
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
