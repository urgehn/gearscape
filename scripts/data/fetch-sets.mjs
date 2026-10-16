// The requests of the set alternative plan (section 2.3), which add to the saved wiki data the set
// pages the sets table (src/shared/data/equipment-sets.json) quotes and the saved data lacked:
//
//   node scripts/data/fetch-sets.mjs --saved <dir> --import <answer> --log <log line file>
//   node scripts/data/fetch-sets.mjs --saved <dir> [--yes]
//
//   --import, --log   R1, sent by the scout of the plan on 2026-10-15 and imported, not sent again:
//                     the answer as the scout saved it, and the one line the scout logged it with
//                     ("<time> GET <url> bytes=<n> status=<n>"). The answer must be the one that line
//                     logs (its bytes and status), for the fifteen titles of R1, with a page or
//                     "missing" for each and every page at the revision 2.3 names. It is written
//                     byte for byte to set-alternative/data/pages_0.json, and its line to the log
//                     with "by": "scout".
//   without --import  R2, only where R1 could not be imported: the same request, sent once with
//                     --yes and logged with "by": "fetch-sets". Without --yes it prints what it would
//                     send and sends nothing.
//
// At most 2 requests to the wiki for the whole plan, over every run, the scout's R1 the first of
// them: the script counts the log (set-alternative/data/requests.json) before every request and
// every import, and refuses once it holds 2. A request is single, under the User-Agent of a dev
// run; an answer the wiki cut off would need a third request for its continuation, so it is not
// written. An answer with an error field, an HTTP error, or an asked title with neither a revision
// nor "missing" ends the run without a retry. A file that exists is never asked for again.
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs reads the files back). The
// folder set-alternative/data is made by hand, with its README in set-alternative, before the first
// run (the brief of 2026-10-16 names the folder: the plan's section 12, problem P2); a run refuses a
// root without it.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIKI_HOST, pagesUrl } from '../../src/main/wiki/api.js';
import { notAnswered } from './fetch-getting-there.mjs';
import { savedRoot } from './saved.mjs';

export const USER_AGENT = 'GearScape/2.0 (OSRS account helper; dev)';
// The most requests to the wiki for the whole plan, over every run (rule 3).
export const BUDGET = 2;
export const FOLDER = 'set-alternative/data';
export const LOG_FILE = `${FOLDER}/requests.json`;
export const PAGES_FILE = `${FOLDER}/pages_0.json`;

// R1 as the scout asked for it, in its order (section 2.3).
export const R1_TITLES = Object.freeze([
  "Inquisitor's armour", 'Justiciar armour', 'Blood moon armour', 'Blue moon armour', 'Eclipse moon armour', 'Berserker necklace', 'Amulet of the damned',
  'Obsidian armour', 'Elite Void Knight equipment', 'Oathplate armour', 'Torva armour', 'Virtus robes', 'Sunfire fanatic armour', 'Bloodbark armour', "Inquisitor's mace",
]);
// The revision of each page of the scout's answer, by the title the wiki answered with.
export const R1_REVISIONS = Object.freeze({
  'Berserker necklace': 15182894,
  'Amulet of the Damned': 15322522,
  'Elite Void Knight equipment': 15364065,
  'Obsidian armour': 15161777,
  'Justiciar armour': 15317857,
  'Bloodbark armour': 15340143,
  "Inquisitor's armour": 15272741,
  "Inquisitor's mace": 15317314,
  'Virtus robes': 15315044,
  'Torva armour': 15208294,
  'Sunfire fanatic armour': 14911113,
  'Blood Moon armour': 15353080,
  'Blue Moon armour': 15347382,
  'Eclipse Moon armour': 15347390,
  'Oathplate armour': 15363591,
});

const USAGE = 'usage: node scripts/data/fetch-sets.mjs --saved <dir> [--import <answer> --log <log line file> | --yes]';
// As the app waits for the wiki's API.
const TIMEOUT_MS = 60000;
const PAGES_FORM = 'action=query, prop=revisions, rvprop=content|ids|timestamp, rvslots=main, redirects=1';
// The scout's log line.
const LOG_LINE = /^(\S+) (GET) (\S+) bytes=(\d+) status=(\d+)$/;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// → { saved, importFiles: { answer, log } | null, yes }. Throws on an argument the script does not
// know, on --import without --log, and on --import with --yes: an import sends nothing.
export function fetchSetsArgs(argv) {
  const saved = savedRoot(argv);
  const valueOf = (flag) => {
    const at = argv.indexOf(flag);
    return at === -1 ? undefined : argv[at + 1];
  };
  const valued = ['--saved', '--import', '--log'];
  for (const [i, arg] of argv.entries()) {
    if ([...valued, '--yes'].includes(arg) || valued.includes(argv[i - 1])) continue;
    throw new Error(`${USAGE}\nunknown argument: ${arg}`);
  }
  const answer = valueOf('--import');
  const log = valueOf('--log');
  if ((answer === undefined) !== (log === undefined)) throw new Error(`${USAGE}\n--import and --log go together`);
  if (answer !== undefined && argv.includes('--yes')) throw new Error(`${USAGE}\n--import sends nothing; leave out --yes`);
  return { saved, importFiles: answer === undefined ? null : { answer, log }, yes: argv.includes('--yes') };
}

// text: the scout's log, one line. → { at, method, url, bytes, status }, or null where it is not
// exactly one such line.
export function readLogLine(text) {
  const lines = String(text ?? '').split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length !== 1) return null;
  const match = LOG_LINE.exec(lines[0].trim());
  if (!match) return null;
  const [, at, method, url, bytes, status] = match;
  return { at, method, url, bytes: Number(bytes), status: Number(status) };
}

// log: the entries of the plan's log. → { all, byWho: { [by]: n } }: the requests to the wiki it
// holds, of every sender and by sender. An entry without a host counts as one to the wiki, and one
// without `by` under "unknown".
export function wikiRequests(log) {
  const counts = { all: 0, byWho: {} };
  for (const entry of Array.isArray(log) ? log : []) {
    if (isObject(entry) && typeof entry.host === 'string' && entry.host !== WIKI_HOST) continue;
    const by = isObject(entry) && typeof entry.by === 'string' ? entry.by : 'unknown';
    counts.all += 1;
    counts.byWho[by] = (counts.byWho[by] ?? 0) + 1;
  }
  return counts;
}

// Whether a URL is the request of R1: a page request of the wiki's API for the fifteen titles in
// their order, with the text, ids and time of each revision.
function isR1(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const params = parsed.searchParams;
  const rvprop = new Set((params.get('rvprop') ?? '').split('|'));
  return parsed.host === WIKI_HOST
    && parsed.pathname === '/api.php'
    && params.get('action') === 'query'
    && params.get('prop') === 'revisions'
    && ['content', 'ids', 'timestamp'].every((prop) => rvprop.has(prop))
    && params.get('rvslots') === 'main'
    && params.get('redirects') === '1'
    && params.get('format') === 'json'
    && params.get('formatversion') === '2'
    && JSON.stringify((params.get('titles') ?? '').split('|')) === JSON.stringify(R1_TITLES);
}

// The revision of each title's page in an answer, by the title it was asked under. → [problem]
function revisionProblems(answer) {
  const renamed = new Map([...(answer.query.normalized ?? []), ...(answer.query.redirects ?? [])].filter(isObject).map((step) => [step.from, step.to]));
  const byTitle = new Map(answer.query.pages.filter(isObject).map((page) => [page.title, page]));
  return R1_TITLES.flatMap((asked) => {
    const title = renamed.get(asked) ?? asked;
    const revid = byTitle.get(title)?.revisions?.[0]?.revid;
    const wanted = R1_REVISIONS[title];
    if (wanted === undefined) return [`"${asked}" was answered as "${title}", which 2.3 does not name`];
    return revid === wanted ? [] : [`"${title}" is at revision ${revid ?? 'none'} in the answer, not ${wanted}`];
  });
}

// A run stops: `message` is what is printed and returned as `failed`.
class Stop extends Error {}

// root: the folder of the saved data. yes: true sends R2; anything else only says what would be
// asked. importFiles: { answer, log }, the scout's two files, to import R1 instead; null for none.
// fetchImpl: the network; log: where the lines go; now: the clock of the log.
// → { requests, written: [file], kept: [file], failed: string|null, counts }
//   requests: how many this run sent. written: the files written; kept: those that were there
//   already, whose requests were neither sent nor imported. failed: what ended the run early (the
//   budget among it), as it was printed, or null. counts: the wikiRequests() of the log after it.
// Throws before anything is sent or written when the folder of the answers does not exist.
export async function fetchSets({ root, yes = false, importFiles = null, fetchImpl = fetch, log = console.log, now = () => new Date() }) {
  const folder = path.join(root, FOLDER);
  if (!existsSync(folder)) throw new Error(`saved data: ${folder} is missing; --saved names the stable copy that holds the folder ${FOLDER} (made by hand, with its README)`);

  const logPath = path.join(root, LOG_FILE);
  const pagesPath = path.join(root, PAGES_FILE);
  const readLog = () => {
    const entries = existsSync(logPath) ? JSON.parse(readFileSync(logPath, 'utf8')) : [];
    if (!Array.isArray(entries)) throw new Error(`saved data: ${logPath} is no list of requests`);
    return entries;
  };
  const appendLog = (entry) => {
    // The log is read again: another run may have appended to it meanwhile.
    const entries = readLog();
    entries.push(entry);
    writeFileSync(logPath, `${JSON.stringify(entries, null, 2)}\n`);
  };
  const held = () => `the log holds ${wikiRequests(readLog()).all} of the ${BUDGET} the plan allows`;
  const refusal = (what) => {
    const { all } = wikiRequests(readLog());
    return all >= BUDGET ? `${what}: the log holds ${all} wiki requests, the ${BUDGET} the plan allows` : null;
  };
  const result = { requests: 0, written: [], kept: [], failed: null, counts: wikiRequests(readLog()) };
  const write = (body) => {
    // 'wx': a file that appeared in the meantime is not written over either.
    writeFileSync(pagesPath, body, { flag: 'wx' });
    result.written.push(PAGES_FILE);
  };
  const finish = () => {
    result.counts = wikiRequests(readLog());
    return result;
  };
  const stop = (error) => {
    if (!(error instanceof Stop)) throw error;
    result.failed = `${PAGES_FILE}: ${error.message}`;
    log(result.failed);
    return finish();
  };

  if (existsSync(pagesPath)) {
    log(`${PAGES_FILE} exists and is kept as it is: neither R1 nor R2 is asked for again; ${held()}.`);
    result.kept.push(PAGES_FILE);
    return finish();
  }

  const label = `R2: ${plural(R1_TITLES.length, 'title', 'titles')} (${R1_TITLES[0]} … ${R1_TITLES.at(-1)}), the text of each page (${PAGES_FORM})`;

  // R1: the scout's answer and its log line.
  if (importFiles !== null) {
    try {
      const refused = refusal('not imported');
      if (refused !== null) throw new Stop(refused);
      const line = readLogLine(readFileSync(importFiles.log, 'utf8'));
      if (line === null) throw new Stop('R1: the log line is no line of the scout\'s log ("<time> GET <url> bytes=<n> status=<n>")');
      if (!isR1(line.url)) throw new Stop('R1: the log line is no request of R1');
      if (line.status !== 200) throw new Stop(`R1: the log line says HTTP ${line.status}`);
      const body = readFileSync(importFiles.answer);
      if (body.length !== line.bytes) throw new Stop(`R1: the answer has ${body.length} bytes, the log line says ${line.bytes}`);
      let answer;
      try {
        answer = JSON.parse(body.toString('utf8'));
      } catch {
        throw new Stop('R1: the answer is no JSON');
      }
      if (!isObject(answer) || !Array.isArray(answer.query?.pages) || answer.continue !== undefined) throw new Stop('R1: the answer is no whole answer of a page request');
      const left = notAnswered(answer, R1_TITLES);
      if (left.length > 0) throw new Stop(`R1: the answer holds neither a page nor "missing" for ${left.join(', ')}; it is not imported`);
      const [revision] = revisionProblems(answer);
      if (revision !== undefined) throw new Stop(`R1: ${revision}`);

      write(body);
      appendLog({ request: 'R1', file: PAGES_FILE, part: 1, url: line.url, titles: [...R1_TITLES], status: line.status, bytes: line.bytes, at: line.at, host: WIKI_HOST, by: 'scout' });
      log(`R1, sent by the scout at ${line.at}: HTTP ${line.status}, ${line.bytes} bytes, ${answer.query.pages.length} pages; imported to ${PAGES_FILE}; ${held()}.`);
      return finish();
    } catch (error) {
      return stop(error);
    }
  }

  // R2: the same request, sent once.
  if (yes !== true) {
    log(`${label} → ${PAGES_FILE}`);
    log(`   ${R1_TITLES.join(' | ')}`);
    log(`1 wiki request would be sent; ${held()}.`);
    log(`nothing was sent. Run again with --yes to send R2 to ${WIKI_HOST}, or import R1 with --import and --log.`);
    return finish();
  }
  try {
    const refused = refusal('not sent');
    if (refused !== null) throw new Stop(refused);
    const url = pagesUrl(R1_TITLES, { content: true });
    const entry = { request: 'R2', file: PAGES_FILE, part: 1, url, titles: [...R1_TITLES], status: null, bytes: null, at: now().toISOString(), host: WIKI_HOST, by: 'fetch-sets' };
    let body;
    try {
      const response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      entry.status = response.status;
      body = await response.text();
      entry.bytes = Buffer.byteLength(body);
    } catch (error) {
      entry.error = error instanceof Error ? error.name : 'Error';
    }
    appendLog(entry);
    result.requests += 1;
    if (body === undefined) throw new Stop('R2 got no answer');
    log(`wiki request ${wikiRequests(readLog()).all} of ${BUDGET}: R2, ${PAGES_FILE}: HTTP ${entry.status}, ${entry.bytes} bytes`);
    if (entry.status < 200 || entry.status > 299) throw new Stop(`R2 was answered with HTTP ${entry.status}`);
    let answer;
    try {
      answer = JSON.parse(body);
    } catch {
      throw new Stop('R2: the answer is no JSON');
    }
    if (isObject(answer) && answer.error !== undefined) throw new Stop(`R2: ${WIKI_HOST} refused the request`);
    if (!isObject(answer) || !Array.isArray(answer.query?.pages)) throw new Stop('R2: the answer holds no pages');
    if (answer.continue !== undefined) throw new Stop('R2: the wiki sent only a part of the answer; its continuation would be a third request, so nothing is written');
    const left = notAnswered(answer, R1_TITLES);
    if (left.length > 0) throw new Stop(`R2: the answer holds neither a page nor "missing" for ${left.join(', ')}; it is not written`);
    write(body);
    // The pages may have changed since the scout's request: the revisions are said, not held to 2.3.
    const changed = revisionProblems(answer);
    log(`   ${R1_TITLES.length} titles asked; written to ${PAGES_FILE}${changed.length > 0 ? `; newer than the scout's: ${changed.join('; ')}` : ''}`);
    return finish();
  } catch (error) {
    return stop(error);
  }
}

async function main(argv) {
  const { saved, importFiles, yes } = fetchSetsArgs(argv);
  const { failed } = await fetchSets({ root: saved, yes, importFiles });
  if (failed !== null) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
