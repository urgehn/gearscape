// What the fetch scripts of stage 3b share (fetch-3b.mjs for part 1, fetch-3b2.mjs for part 2): the
// one log of the stage's requests and the two figures no run goes past, the sending and logging of
// one request, and the page request with its continuations.
//
// The log is stage-3b/data/requests.json under the folder of the saved data. Each entry names its
// host and the stage part whose script sent it (`by`). Before each request to the wiki the log is
// read afresh, and nothing is sent once it holds 30 wiki requests of any part (the cap of the stage)
// or as many of the part as its own budget. A request to another host is logged too and counts
// against neither figure. An answer the wiki cut off is followed by its continuation, which counts,
// and a file is written once its answer is whole. Nothing is tried a second time, and a file that
// exists is never asked for again.
//
// The module sends only through the function it is handed: it names no network of its own.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { WIKI_HOST, pagesUrl } from '../../src/main/wiki/api.js';
import { joined, notAnswered } from './fetch-getting-there.mjs';

export const USER_AGENT = 'GearScape/2.0 (OSRS account helper; dev)';
// The most requests to the wiki for the whole stage, over every run and every script; a
// continuation counts as one.
export const CAP = 30;
// The parts of the stage as the log names them, each with its name in a message and the most of the
// stage's requests it may spend.
export const PARTS = Object.freeze({
  '3b1': Object.freeze({ name: 'part 1', budget: 14 }),
  '3b2': Object.freeze({ name: 'part 2', budget: 15 }),
});
export const FOLDER = 'stage-3b/data';
export const LOG_FILE = `${FOLDER}/requests.json`;
export const TITLES_PER_REQUEST = 50;
// As the app waits for the wiki's API: an answer of 50 pages can be a few MB.
const TIMEOUT_MS = 60000;
const PAGES_FORM = 'action=query, prop=revisions, rvprop=content|timestamp|ids, rvslots=main, redirects=1';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// log: the entries of the stage's log. → { all, byPart: { [part]: n } }: the requests to the wiki
// it holds, of every part and by part. An entry without a host is counted as one to the wiki, and
// one without `by` under "unknown".
export function wikiCounts(log) {
  const counts = { all: 0, byPart: {} };
  for (const entry of Array.isArray(log) ? log : []) {
    if (isObject(entry) && typeof entry.host === 'string' && entry.host !== WIKI_HOST) continue;
    const by = isObject(entry) && typeof entry.by === 'string' ? entry.by : 'unknown';
    counts.all += 1;
    counts.byPart[by] = (counts.byPart[by] ?? 0) + 1;
  }
  return counts;
}

// → why a script of `part` may not send another request to the wiki, or null while it may: the
// cap of the stage holds for every part, the budget of a part for that part alone.
export function wikiRefusal(log, part) {
  const { all, byPart } = wikiCounts(log);
  if (all >= CAP) return `not sent: the log holds ${all} wiki requests, the cap of ${CAP} for the stage`;
  const { name, budget } = PARTS[part];
  if ((byPart[part] ?? 0) >= budget) return `not sent: the log holds ${byPart[part]} wiki requests of ${name}, its budget of ${budget}`;
  return null;
}

// titles: a list of page titles. → [[title]]: each once, 50 to a request, in its order.
export function titleBatches(titles) {
  const each = [...new Set((Array.isArray(titles) ? titles : []).filter((title) => typeof title === 'string' && title !== ''))];
  const batches = [];
  for (let from = 0; from < each.length; from += TITLES_PER_REQUEST) batches.push(each.slice(from, from + TITLES_PER_REQUEST));
  return batches;
}

// A request for the text of at most 50 pages, or for their lead sections alone. → { request, kind:
// 'pages', file, titles, label, url(continuation) }, a job as openStage() takes it.
export const pagesJob = (request, file, asked, { section = false } = {}) => ({
  request,
  kind: 'pages',
  file,
  titles: [...asked],
  label: `${request}: ${plural(asked.length, 'title', 'titles')} (${asked[0]} … ${asked.at(-1)}), the ${section ? 'lead section' : 'text'} of each page (${PAGES_FORM}${section ? ', rvsection=0' : ''})`,
  url: (continuation) => `${pagesUrl(asked, { content: true, continuation })}${section ? '&rvsection=0' : ''}`,
});

// A run stops: `message` is what is printed and returned as `failed`.
export class Stop extends Error {}

// The files of a job: its own list where it has one, else its one file.
const filesOf = (job) => job.files ?? [job.file];

// root: the folder of the saved data. part: the key of PARTS whose script this is. fetchImpl: the
// network; log: where the lines go; now: the clock of the log. Throws when the folder of the
// answers does not exist.
// → the run of one script: {
//   result: { requests, github, written: [file], kept: [file], failed: string|null, counts }
//     requests: how many this run sent, github: how many of them went to another host than the
//     wiki. written: the files written; kept: those that were there already, whose requests were
//     not sent. failed: what ended the run early (the cap and the budget among it), as it was
//     printed, or null. counts: the wikiCounts() of the log.
//   held()               what the log holds of the two figures, as a message says it
//   exists(file)         whether a file of the saved data is there
//   describe(jobs)       prints what the jobs ask for → how many of them have no file yet
//   send(job, n, url)    sends one request, part n of its answer → { answer, body }
//   write(file, body)    writes a file that does not exist yet
//   run(jobs, runJob)    runs the jobs one after another until one stops → result
//   runPages(job)        runs a job of pagesJob()
// }
export function openStage({ root, part, fetchImpl, log, now }) {
  const folder = path.join(root, FOLDER);
  if (!existsSync(folder)) throw new Error(`saved data: ${folder} is missing; --saved names the stable copy that holds the folder ${FOLDER} (made by hand, with its README)`);
  const { name, budget } = PARTS[part];

  const logPath = path.join(root, LOG_FILE);
  const readLog = () => {
    const entries = existsSync(logPath) ? JSON.parse(readFileSync(logPath, 'utf8')) : [];
    if (!Array.isArray(entries)) throw new Error(`saved data: ${logPath} is no list of requests`);
    return entries;
  };
  const exists = (file) => existsSync(path.join(root, file));
  const result = { requests: 0, github: 0, written: [], kept: [], failed: null, counts: wikiCounts(readLog()) };
  const held = () => {
    const { all, byPart } = wikiCounts(readLog());
    return `${all} of ${CAP} wiki requests, ${byPart[part] ?? 0} of ${name}'s ${budget}`;
  };

  const describe = (jobs) => {
    for (const job of jobs) {
      log(`${job.label} → ${filesOf(job).join(' and ')}${filesOf(job).some(exists) ? ' (exists: not asked for again)' : ''}`);
      if (job.titles) log(`   ${job.titles.join(' | ')}`);
    }
    return jobs.filter((job) => !filesOf(job).some(exists)).length;
  };

  // Sends one request, logs it in the log as it is now and prints it. file: the file the log names,
  // the job's own unless told otherwise; accept: the Accept header; text: the answer is no JSON.
  // → { answer, body }: the answer as JSON (or as text) and as it arrived. Throws a Stop for the cap
  // and the budget, for a request that failed, an HTTP error and an answer that is no JSON.
  const send = async (job, n, url, { file = job.file, accept = 'application/json', text = false } = {}) => {
    const host = new URL(url).host;
    const toWiki = host === WIKI_HOST;
    if (toWiki) {
      const refusal = wikiRefusal(readLog(), part);
      if (refusal !== null) throw new Stop(refusal);
    }
    const entry = { request: job.request, file, part: n, url, titles: job.titles, status: null, bytes: null, at: now().toISOString(), host, by: part };
    let body;
    try {
      const response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: accept }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      entry.status = response.status;
      body = await response.text();
      entry.bytes = Buffer.byteLength(body);
    } catch (error) {
      entry.error = error instanceof Error ? error.name : 'Error';
    }
    // The log is read again: another script may have appended to it meanwhile.
    const entries = readLog();
    entries.push(entry);
    writeFileSync(logPath, `${JSON.stringify(entries, null, 2)}\n`);
    result.requests += 1;
    if (!toWiki) result.github += 1;
    const { all, byPart } = wikiCounts(entries);
    const counted = toWiki ? `wiki request ${all} of ${CAP} (${byPart[part]} of ${name}'s ${budget})` : 'GitHub request (counts against neither figure)';
    if (body === undefined) throw new Stop(`${counted} (${job.request}, part ${n}) got no answer`);
    log(`${counted}: ${job.request}, ${file}, part ${n}: HTTP ${entry.status}, ${entry.bytes} bytes`);
    if (entry.status < 200 || entry.status > 299) throw new Stop(`${job.request} was answered with HTTP ${entry.status}`);
    if (text) return { answer: body, body };
    let answer;
    try {
      answer = JSON.parse(body);
    } catch {
      throw new Stop(`${job.request}: the answer is no JSON`);
    }
    // The wiki answers a request it refuses with an error field, and with HTTP 200.
    if (toWiki && isObject(answer) && answer.error !== undefined) throw new Stop(`${job.request}: ${WIKI_HOST} refused the request for ${job.file}`);
    return { answer, body };
  };
  const write = (file, body) => {
    // 'wx': a file that appeared in the meantime is not written over either.
    writeFileSync(path.join(root, file), body, { flag: 'wx' });
    result.written.push(file);
  };

  // Whether the files of a job are there, so that its request is not sent. Throws a Stop where only
  // some of them are, and for a file of pages that were asked for under other titles.
  const kept = (job) => {
    const present = filesOf(job).filter(exists);
    if (present.length === 0) return false;
    if (present.length < filesOf(job).length) {
      throw new Stop(`${present.join(', ')} exists without ${filesOf(job).filter((file) => !present.includes(file)).join(', ')}; neither is asked for again`);
    }
    const asked = readLog().find((entry) => entry.file === job.file && Array.isArray(entry.titles))?.titles;
    if (job.kind === 'pages' && asked && JSON.stringify(asked) !== JSON.stringify(job.titles)) {
      throw new Stop(`${job.file} holds other titles than the list gives its batch now; nothing more is sent`);
    }
    log(`${job.label}: not sent, ${present.join(' and ')} ${present.length === 1 ? 'exists and is' : 'exist and are'} kept as ${present.length === 1 ? 'it is' : 'they are'}`);
    result.kept.push(...present);
    return true;
  };

  // Pages, with the continuations of an answer the wiki cut off.
  const runPages = async (job) => {
    const parts = [];
    let firstBody = null;
    let continuation = null;
    for (let n = 1; ; n += 1) {
      let sent;
      try {
        sent = await send(job, n, job.url(continuation));
      } catch (error) {
        if (error instanceof Stop && n > 1) throw new Stop(`${error.message}: the rest of ${job.file} was not asked for, and the batch is not written`);
        throw error;
      }
      const { answer, body } = sent;
      if (!isObject(answer) || !Array.isArray(answer.query?.pages)) throw new Stop(`${job.request}: the answer for ${job.file} holds no pages`);
      parts.push(answer);
      if (n === 1) firstBody = body;
      if (answer.continue === undefined) break;
      if (!isObject(answer.continue) || n > job.titles.length) throw new Stop(`${job.request}: ${WIKI_HOST} sent only a part of ${job.file}`);
      continuation = answer.continue;
    }
    const whole = joined(parts);
    const left = notAnswered(whole, job.titles);
    if (left.length > 0) throw new Stop(`${job.request}: the answer for ${job.file} holds neither a page nor "missing" for ${left.join(', ')}; it is not written`);
    write(job.file, parts.length === 1 ? firstBody : JSON.stringify(whole));
    const withText = whole.query.pages.filter((page) => Array.isArray(page.revisions)).length;
    log(`   ${job.titles.length} titles asked, ${withText} pages with text${parts.length > 1 ? ` in ${parts.length} parts` : ''}; written to ${job.file}`);
    const missing = whole.query.pages.filter((page) => page.missing === true).map((page) => page.title);
    if (missing.length > 0) log(`   the wiki has no page for ${missing.join(', ')}`);
  };

  const run = async (jobs, runJob = runPages) => {
    for (const job of jobs) {
      try {
        if (!kept(job)) await runJob(job);
      } catch (error) {
        if (!(error instanceof Stop)) throw error;
        result.failed = `${job.file}: ${error.message}`;
        log(result.failed);
        const after = jobs.slice(jobs.indexOf(job) + 1).filter((each) => !filesOf(each).some(exists));
        if (after.length > 0) log(`not sent: ${after.map((each) => each.file).join(', ')}`);
        break;
      }
    }
    result.counts = wikiCounts(readLog());
    log(`${plural(result.requests, 'request was', 'requests were')} sent (${result.requests - result.github} to ${WIKI_HOST}, ${result.github} to GitHub); the log holds ${held()}.`);
    return result;
  };

  return { result, held, exists, describe, send, write, run, runPages };
}
