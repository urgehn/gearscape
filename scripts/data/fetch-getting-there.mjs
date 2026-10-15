// The requests of question Q1 of the Getting there plan (its section 3.1), which add to the
// saved wiki data what the travel table and the travel pages are read from:
//
//   node scripts/data/fetch-getting-there.mjs --saved <dir> --step sources [--yes]
//   node scripts/data/fetch-getting-there.mjs --saved <dir> --step pages [--yes]
//
//   --step sources  R1, the infobox_spell bucket in one request → getting-there/data/spells_0.json,
//                   then R2, the text of the fifty pages that say what the transports need
//                   → getting-there/data/sources_0.json
//   --step pages    R3 on, the pages of src/shared/data/travel-pages.json, 50 titles a request in
//                   the list's order (places, then Konar's areas, then monster pages, each title
//                   once) → getting-there/data/pages_0.json, pages_1.json, …
//
// Without --yes it prints what it would send and sends nothing. Run it with --yes only after
// the user has agreed to Q1. The requests go to oldschool.runescape.wiki under the User-Agent of
// a dev run, one after the other. Every request sent is logged in getting-there/data/requests.json
// with its URL, its titles and the bytes of its answer, and the log holds the cap of Q1 over
// every run: no request is sent while it holds 30. An answer the wiki cut off is followed by its
// continuation, which counts too, and a batch is written as one file only once it is whole; a
// batch the cap cuts off is not written. An answer with an error field, an HTTP error, or an
// answer in which an asked title has neither a revision nor `missing` ends the run without a
// retry, and its file is not written. A file that exists is never asked for again.
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs reads the files back). The
// folder getting-there/data is made by the copies of task 2 (the saved Unlockable content and
// bucket schemas); a run refuses a root without it.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIKI_HOST, bucketSelect, bucketUrl, pagesUrl } from '../../src/main/wiki/api.js';
import { savedRoot } from './saved.mjs';

export const USER_AGENT = 'GearScape/2.0 (OSRS account helper; dev)';
// The most requests Q1 allows, over every run; a continuation counts as one.
export const CAP = 30;
export const FOLDER = 'getting-there/data';
export const LOG_FILE = `${FOLDER}/requests.json`;
export const FILES = Object.freeze({ spells: `${FOLDER}/spells_0.json`, sources: `${FOLDER}/sources_0.json` });
// → the file of the n-th batch of travel pages (from 0).
export const pagesFile = (n) => `${FOLDER}/pages_${n}.json`;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIST_FILE = path.resolve(HERE, '../../src/shared/data/travel-pages.json');
const USAGE = 'usage: node scripts/data/fetch-getting-there.mjs --saved <dir> --step sources|pages [--yes]';
const STEPS = ['sources', 'pages'];
const TITLES_PER_REQUEST = 50;
// The bucket holds about 200 spells; an answer of 500 rows may be one the limit cut off.
const SPELL_LIMIT = 500;
// As the app waits for the wiki's API: an answer of 50 pages can be a few MB.
const TIMEOUT_MS = 60000;

// R1: the spells, with their book and the row's data (level and the rest).
export const SPELL_QUERY = bucketSelect('infobox_spell', ['page_name', 'page_name_sub', 'spellbook', 'json'])(SPELL_LIMIT, 0);

// R2: the pages that say what the transports need, as question Q1 lists them. "Unlockable
// content" is saved already (task 2 copies it), so it is not among them.
export const SOURCE_TITLES = Object.freeze([
  'Konar quo Maten', 'Teleportation', 'Fairy rings', 'Spirit tree', 'Gnome glider', 'Charter ship', 'Quetzal Transport System',
  'Minigame Teleport', 'Lovakengj Minecart Network', 'Canoe', 'Balloon transport system', 'Eagle transport system',
  'Mycelium Transportation System', 'Wilderness Obelisk', 'Teleport to House', 'Portal chamber', 'Portal nexus', 'Jewellery box',
  'Slayer ring', 'Games necklace', 'Ring of dueling', 'Skills necklace', 'Amulet of glory', 'Combat bracelet', 'Necklace of passage',
  'Digsite pendant', 'Burning amulet', "Xeric's talisman", "Drakan's medallion", 'Ring of shadows', 'Pendant of Ates',
  "Kharedst's memoirs", 'Ardougne cloak', 'Morytania legs', "Explorer's ring", 'Fremennik sea boots', 'Desert amulet',
  'Karamja gloves', 'Kandarin headgear', 'Western banner', 'Wilderness sword', "Rada's blessing", 'Royal seed pod', 'Ectophial',
  'Enchanted lyre', 'Achievement diary cape', 'Ancient Magicks', 'Lunar spellbook', 'Arceuus spellbook', 'Standard spellbook',
]);

const PAGES_FORM = 'action=query, prop=revisions, rvprop=content|timestamp|ids, rvslots=main, redirects=1';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// → { saved, step, yes }. Throws on an argument the script does not know.
export function fetchArgs(argv) {
  const saved = savedRoot(argv);
  const at = argv.indexOf('--step');
  const step = at === -1 ? undefined : argv[at + 1];
  if (!STEPS.includes(step)) throw new Error(USAGE);
  for (const [i, arg] of argv.entries()) {
    if (['--saved', '--step', '--yes'].includes(arg) || ['--saved', '--step'].includes(argv[i - 1])) continue;
    throw new Error(`${USAGE}\nunknown argument: ${arg}`);
  }
  return { saved, step, yes: argv.includes('--yes') };
}

// list: travel-pages.json. → [title]: its places, then Konar's areas, then its monster pages,
// each title once, where the list first names it.
export function pageTitles(list) {
  const titles = [...(list?.places ?? []), ...(list?.konarAreas ?? []), ...(list?.monsterPages ?? [])];
  return [...new Set(titles.filter((title) => typeof title === 'string' && title !== ''))];
}

// → [[title]]: those titles, 50 to a request, in that order.
export function pageBatches(list) {
  const titles = pageTitles(list);
  const batches = [];
  for (let from = 0; from < titles.length; from += TITLES_PER_REQUEST) batches.push(titles.slice(from, from + TITLES_PER_REQUEST));
  return batches;
}

// A run stops: `message` is what is printed and returned as `failed`.
class Stop extends Error {}

// The parts of a page answer the wiki cut off, joined into one answer: every page once, in the
// order it was first listed, with its revision from the part that carries it; the renames of
// every part. A single part is the answer itself.
export function joined(parts) {
  if (parts.length === 1) return parts[0];
  const pages = new Map();
  const renames = { normalized: new Map(), redirects: new Map() };
  for (const part of parts) {
    for (const page of part.query.pages.filter(isObject)) {
      const held = pages.get(page.title);
      if (!held || (!Array.isArray(held.revisions) && Array.isArray(page.revisions))) pages.set(page.title, page);
    }
    for (const kind of ['normalized', 'redirects']) {
      for (const step of Array.isArray(part.query[kind]) ? part.query[kind] : []) {
        if (isObject(step) && !renames[kind].has(step.from)) renames[kind].set(step.from, step);
      }
    }
  }
  const query = {};
  for (const kind of ['normalized', 'redirects']) if (renames[kind].size > 0) query[kind] = [...renames[kind].values()];
  query.pages = [...pages.values()];
  return { batchcomplete: true, query };
}

// → the asked titles of a whole answer that came with neither a revision nor `missing`: the
// wiki left them out, and the answer is not what was asked for.
export function notAnswered(answer, titles) {
  const byTitle = new Map(answer.query.pages.filter(isObject).map((page) => [page.title, page]));
  const renamed = new Map();
  for (const step of [...(answer.query.normalized ?? []), ...(answer.query.redirects ?? [])]) {
    if (isObject(step) && typeof step.from === 'string' && typeof step.to === 'string') renamed.set(step.from, step.to);
  }
  return titles.filter((title) => {
    let own = title;
    for (let hop = 0; hop < 5 && !byTitle.has(own) && renamed.has(own); hop += 1) own = renamed.get(own);
    const page = byTitle.get(own);
    if (!page) return true;
    if (page.missing === true) return false;
    return !(Array.isArray(page.revisions) && typeof page.revisions[0]?.slots?.main?.content === 'string');
  });
}

// root: the folder of the saved data. step: 'sources' or 'pages'. yes: true sends the requests;
// anything else only says what would be asked. list: travel-pages.json, for the step pages.
// fetchImpl: the network; log: where the lines go; now: the clock of the log.
// → { requests, logged, written: [file], kept: [file], failed: string|null }
//   requests: how many this run sent; logged: how many the log holds after it. written: the files
//   written; kept: those that were there already, whose requests were not sent. failed: what
//   ended the run early (the cap among it), as it was printed, or null.
// Throws before anything is sent when the folder of the answers does not exist, and for the step
// pages without a list.
export async function fetchGettingThere({ root, step, yes, list = null, fetchImpl = fetch, log = console.log, now = () => new Date() }) {
  const folder = path.join(root, FOLDER);
  if (!existsSync(folder)) throw new Error(`saved data: ${folder} is missing; --saved names the stable copy that holds the folder ${FOLDER}`);
  if (!STEPS.includes(step)) throw new Error(USAGE);
  if (step === 'pages' && !isObject(list)) throw new Error('the step pages asks for the titles of src/shared/data/travel-pages.json; build it first');

  const logPath = path.join(root, LOG_FILE);
  const entries = existsSync(logPath) ? JSON.parse(readFileSync(logPath, 'utf8')) : [];
  if (!Array.isArray(entries)) throw new Error(`saved data: ${logPath} is no list of requests`);
  const result = { requests: 0, logged: entries.length, written: [], kept: [], failed: null };
  const exists = (file) => existsSync(path.join(root, file));

  // What this step asks for: { request, file, titles, url(continuation), label }.
  const jobs = step === 'sources'
    ? [
      { request: 'R1', file: FILES.spells, titles: null, label: `R1: ${SPELL_QUERY}`, url: () => bucketUrl(SPELL_QUERY) },
      { request: 'R2', file: FILES.sources, titles: [...SOURCE_TITLES], label: `R2: ${SOURCE_TITLES.length} titles, the text of each page (${PAGES_FORM})`, url: (continuation) => pagesUrl(SOURCE_TITLES, { content: true, continuation }) },
    ]
    : pageBatches(list).map((titles, n, all) => ({
      request: 'R3',
      file: pagesFile(n),
      titles,
      label: `R3 batch ${n + 1} of ${all.length}: ${titles.length} titles (${titles[0]} … ${titles.at(-1)}), the text of each page (${PAGES_FORM})`,
      url: (continuation) => pagesUrl(titles, { content: true, continuation }),
    }));

  const cap = `${result.logged} of ${CAP} requests`;
  if (yes !== true) {
    for (const job of jobs) {
      log(`${job.label} → ${job.file}${exists(job.file) ? ' (exists: not asked for again)' : ''}`);
      if (job.request === 'R2') log(`   ${job.titles.join(' | ')}`);
    }
    const toSend = jobs.filter((job) => !exists(job.file)).length;
    log(`${plural(toSend, 'request', 'requests')} would be sent, more if the wiki cuts an answer off; the log holds ${cap}.`);
    log(`nothing was sent. Run again with --yes once the user has agreed to the requests of question Q1 to ${WIKI_HOST}.`);
    return result;
  }

  const save = () => writeFileSync(logPath, `${JSON.stringify(entries, null, 2)}\n`);

  // Sends one request, logs it and prints it. → the answer as JSON. Throws a Stop for the cap,
  // for a request that failed, an HTTP error and an answer that is no JSON.
  const send = async (job, part, continuation) => {
    if (entries.length >= CAP) throw new Stop(`not sent: the log holds ${CAP} requests, the cap of Q1`);
    const url = job.url(continuation);
    const entry = { request: job.request, file: job.file, part, url, titles: job.titles, status: null, bytes: null, at: now().toISOString() };
    let body;
    try {
      const response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      entry.status = response.status;
      body = await response.text();
      entry.bytes = Buffer.byteLength(body);
    } catch (error) {
      entry.error = error instanceof Error ? error.name : 'Error';
    }
    entries.push(entry);
    save();
    result.requests += 1;
    result.logged = entries.length;
    const counted = `request ${entries.length} of ${CAP}`;
    if (body === undefined) throw new Stop(`${counted} (${job.request}, part ${part}) got no answer`);
    log(`${counted}: ${job.request}, ${job.file}, part ${part}: HTTP ${entry.status}, ${entry.bytes} bytes`);
    if (entry.status < 200 || entry.status > 299) throw new Stop(`${job.request} was answered with HTTP ${entry.status}`);
    try {
      return { answer: JSON.parse(body), body };
    } catch {
      throw new Stop(`${job.request}: the answer is no JSON`);
    }
  };

  // Runs one job: → true when its file is there afterwards.
  const runJob = async (job) => {
    if (exists(job.file)) {
      // A file of a batch stays only while it holds the titles the list gives that batch now.
      const asked = entries.find((entry) => entry.file === job.file && Array.isArray(entry.titles))?.titles;
      if (asked && JSON.stringify(asked) !== JSON.stringify(job.titles)) {
        throw new Stop(`${job.file} holds other titles than the list gives its batch now; nothing more is sent`);
      }
      log(`${job.label}: not sent, ${job.file} exists and is kept as it is`);
      result.kept.push(job.file);
      return true;
    }
    if (job.request === 'R1') {
      const { answer, body } = await send(job, 1, null);
      if (isObject(answer) && answer.error !== undefined) throw new Stop(`R1: ${WIKI_HOST} refused the bucket query`);
      if (!isObject(answer) || !Array.isArray(answer.bucket) || answer.bucket.length === 0) throw new Stop('R1: the answer holds no rows');
      if (answer.bucket.length >= SPELL_LIMIT) throw new Stop(`R1: ${answer.bucket.length} rows, the limit of the request: the bucket may hold more`);
      writeFileSync(path.join(root, job.file), body, { flag: 'wx' });
      log(`   ${answer.bucket.length} rows; written to ${job.file}`);
      result.written.push(job.file);
      return true;
    }

    const parts = [];
    let firstBody = null;
    let continuation = null;
    for (let part = 1; ; part += 1) {
      let sent;
      try {
        sent = await send(job, part, continuation);
      } catch (error) {
        if (error instanceof Stop && part > 1 && entries.length >= CAP) throw new Stop(`${error.message}: the rest of ${job.file} was not asked for, and the batch is not written`);
        throw error;
      }
      const { answer, body } = sent;
      if (isObject(answer) && answer.error !== undefined) throw new Stop(`${job.request}: ${WIKI_HOST} refused the page request for ${job.file}`);
      if (!isObject(answer) || !Array.isArray(answer.query?.pages)) throw new Stop(`${job.request}: the answer for ${job.file} holds no pages`);
      parts.push(answer);
      if (part === 1) firstBody = body;
      if (answer.continue === undefined) break;
      if (!isObject(answer.continue) || part > job.titles.length) throw new Stop(`${job.request}: ${WIKI_HOST} sent only a part of ${job.file}`);
      continuation = answer.continue;
    }
    const whole = joined(parts);
    const left = notAnswered(whole, job.titles);
    if (left.length > 0) throw new Stop(`${job.request}: the answer for ${job.file} holds neither a page nor "missing" for ${left.join(', ')}; it is not written`);
    writeFileSync(path.join(root, job.file), parts.length === 1 ? firstBody : JSON.stringify(whole), { flag: 'wx' });
    const held = whole.query.pages.filter((page) => Array.isArray(page.revisions)).length;
    log(`   ${job.titles.length} titles asked, ${held} pages with text${parts.length > 1 ? ` in ${parts.length} parts` : ''}; written to ${job.file}`);
    result.written.push(job.file);
    return true;
  };

  for (const job of jobs) {
    try {
      await runJob(job);
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      result.failed = `${job.file}: ${error.message}`;
      log(result.failed);
      const after = jobs.slice(jobs.indexOf(job) + (exists(job.file) ? 1 : 0)).filter((each) => !exists(each.file));
      if (after.length > 0) log(`not sent: ${after.map((each) => each.file).join(', ')}`);
      break;
    }
  }
  log(`${plural(result.requests, 'request was', 'requests were')} sent to ${WIKI_HOST}; the log holds ${result.logged} of ${CAP}.`);
  return result;
}

async function main(argv) {
  const { saved, step, yes } = fetchArgs(argv);
  const list = step === 'pages' && existsSync(LIST_FILE) ? JSON.parse(readFileSync(LIST_FILE, 'utf8')) : null;
  const { failed } = await fetchGettingThere({ root: saved, step, yes, list });
  if (failed !== null) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
