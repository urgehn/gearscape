// The requests of stage 3b part 1 (section 2.3 of its plan), which add to the saved wiki data what
// the progress readers, datasets and milestones are written against:
//
//   node scripts/data/fetch-3b.mjs --saved <dir> --step <step> [--titles <a|b|…>] [--yes]
//
//   --step pages       R1: the twelve diary pages, the Optimal quest guide and its notable unlocks,
//                      the Combat Achievements pages and two bucket schemas, with their text
//                      → stage-3b/data/pages_0.json
//   --step quests      R2: the quest bucket with every field → quests_0.json
//   --step list        R3: the rendered quest list (Quests/List) → questlist_0.json
//   --step globals     R4: the wiki's globals of quests and Combat Achievement points → globals_0.json
//   --step leads       R5, R6: the lead sections of scripts/data/milestone-pages.json, 50 titles a
//                      request → leads_0.json, leads_1.json
//   --step completion  R7, only where R1 shows one: the pages --titles names (the wiki's completion
//                      figures of the Combat Achievement tasks) → ca_completion_0.json; without
//                      --titles the combat_achievement bucket with every field of R1's schema
//                      → ca_0.json
//   --step runelite    R8, to GitHub: the commit at the head of RuneLite's master, then its Quest
//                      enum at that commit → rl_quest_commit.json, rl_Quest.java
//
// Without --yes it prints what it would send and sends nothing. The requests go out one after
// the other under the User-Agent of a dev run. Every request sent is logged in the one log of the
// stage, stage-3b/data/requests.json, which part 2's scripts append to as well: each entry names
// its host and the stage part whose script sent it (`by`). Before each request to the wiki the
// log is read afresh, and nothing is sent once it holds 30 wiki requests of any part (the cap of
// the stage) or 14 of part 1 (this part's budget, plan rule 3). The two requests of R8 go to
// GitHub; they are logged too and count against neither figure. An answer the wiki cut off is
// followed by its continuation, which counts, and a file is written once its answer is whole. An
// answer with an error field, an HTTP error, a bucket answer as long as its limit, an asked title
// with neither a revision nor `missing`, or an R8 file without `enum Quest` ends the run without a
// retry, and its file is not written. A file that exists is never asked for again.
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs reads the files back). The
// folder stage-3b/data is made by hand, with its README, before the first run; a run refuses a
// root without it.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIKI_API, WIKI_HOST, bucketSelect, bucketUrl, pagesUrl } from '../../src/main/wiki/api.js';
import { joined, notAnswered } from './fetch-getting-there.mjs';
import { globalsText, savedRoot } from './saved.mjs';

export const USER_AGENT = 'GearScape/2.0 (OSRS account helper; dev)';
// The most requests to the wiki for the whole stage, over every run and every script, and the
// part of them stage 3b part 1 may spend; a continuation counts as one.
export const CAP = 30;
export const PART1_BUDGET = 14;
// The stage part whose script this is, as the log names it.
export const PART = '3b1';
export const FOLDER = 'stage-3b/data';
export const LOG_FILE = `${FOLDER}/requests.json`;
export const FILES = Object.freeze({
  pages: `${FOLDER}/pages_0.json`,
  quests: `${FOLDER}/quests_0.json`,
  list: `${FOLDER}/questlist_0.json`,
  globals: `${FOLDER}/globals_0.json`,
  completion: `${FOLDER}/ca_completion_0.json`,
  caBucket: `${FOLDER}/ca_0.json`,
  commit: `${FOLDER}/rl_quest_commit.json`,
  questEnum: `${FOLDER}/rl_Quest.java`,
});
// → the file of the n-th batch of lead sections (from 0).
export const leadsFile = (n) => `${FOLDER}/leads_${n}.json`;

// R1, in the order of the plan's section 2.3: the twelve diary pages in the order of the
// exporter's regions, then the guide, its notable unlocks, the Combat Achievements pages and the
// bucket schemas.
export const DIARY_TITLES = Object.freeze([
  'Ardougne Diary', 'Desert Diary', 'Falador Diary', 'Fremennik Diary', 'Kandarin Diary', 'Karamja Diary', 'Kourend & Kebos Diary',
  'Lumbridge & Draynor Diary', 'Morytania Diary', 'Varrock Diary', 'Western Provinces Diary', 'Wilderness Diary',
]);
export const R1_TITLES = Object.freeze([
  ...DIARY_TITLES,
  'Optimal quest guide', 'Template:Optimal quest guide/Recommended Quests', 'Combat Achievements', 'Combat Achievements/All tasks',
  'Bucket:Quest', 'Bucket:Combat achievement',
]);

// R2: the quest bucket, every field of its schema. The bucket holds about 230 rows; an answer of
// 500, the limit, may be one the limit cut off.
const QUEST_LIMIT = 500;
export const QUEST_FIELDS = Object.freeze([
  'page_name', 'official_difficulty', 'official_length', 'requirements', 'ironman_concerns', 'enemies_to_defeat',
  'items_required', 'start_point', 'description', 'json',
]);
export const QUEST_QUERY = bucketSelect('quest', QUEST_FIELDS)(QUEST_LIMIT, 0);

// R3: the quest list as the wiki renders it.
export const QUEST_LIST_PAGE = 'Quests/List';
const listUrl = () => `${WIKI_API}?action=parse&format=json&formatversion=2&page=${encodeURIComponent(QUEST_LIST_PAGE)}&prop=text`;

// R4: the keys of {{Globals}}, each expanded between markers (saved.mjs reads them back). They are
// the keys the pages of R1 use: "quest points" (the Elite tier of the Lumbridge & Draynor Diary),
// and, per tier, the three of the table of the Combat Achievements page, "ca <tier> tasks" (# of
// tasks), "ca <tier> task points" (points in tier) and "ca <tier> points" (points required for
// rewards), with the Grandmaster tier written "gm"; "ca total tasks" (the All tasks page).
const CA_TIER_KEYS = ['easy', 'medium', 'hard', 'elite', 'master', 'gm'];
export const GLOBALS_KEYS = Object.freeze([
  'quests', 'quest points', 'ca total tasks',
  ...CA_TIER_KEYS.flatMap((tier) => [`ca ${tier} tasks`, `ca ${tier} task points`, `ca ${tier} points`]),
]);
const globalsUrl = () => `${WIKI_API}?action=expandtemplates&format=json&formatversion=2&prop=wikitext&text=${encodeURIComponent(globalsText(GLOBALS_KEYS))}`;

// R7 without titles: the combat_achievement bucket with the fields of R1's schema, in one answer.
const CA_LIMIT = 5000;

// R8: RuneLite's Quest enum, read at the commit at the head of master.
export const RUNELITE_QUEST = Object.freeze({ repository: 'runelite/runelite', file: 'runelite-api/src/main/java/net/runelite/api/Quest.java' });
const commitUrl = () => `https://api.github.com/repos/${RUNELITE_QUEST.repository}/commits/master`;
const enumUrl = (commit) => `https://raw.githubusercontent.com/${RUNELITE_QUEST.repository}/${commit}/${RUNELITE_QUEST.file}`;
const ENUM = /\benum\s+Quest\b/;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MILESTONE_PAGES_FILE = path.resolve(HERE, 'milestone-pages.json');
const STEPS = ['pages', 'quests', 'list', 'globals', 'leads', 'completion', 'runelite'];
const USAGE = `usage: node scripts/data/fetch-3b.mjs --saved <dir> --step ${STEPS.join('|')} [--titles <a|b|…>] [--yes]`;
const TITLES_PER_REQUEST = 50;
// As the app waits for the wiki's API: an answer of 50 pages can be a few MB.
const TIMEOUT_MS = 60000;
const PAGES_FORM = 'action=query, prop=revisions, rvprop=content|timestamp|ids, rvslots=main, redirects=1';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// → { saved, step, titles, yes }. titles: the list after --titles, split at "|", or null. Throws
// on an argument the script does not know.
export function fetchArgs(argv) {
  const saved = savedRoot(argv);
  const valueOf = (flag) => {
    const at = argv.indexOf(flag);
    return at === -1 ? undefined : argv[at + 1];
  };
  const step = valueOf('--step');
  if (!STEPS.includes(step)) throw new Error(USAGE);
  let titles = null;
  if (argv.includes('--titles')) {
    titles = String(valueOf('--titles') ?? '').split('|').map((title) => title.trim()).filter((title) => title !== '');
    if (titles.length === 0 || titles.length > TITLES_PER_REQUEST) throw new Error(`${USAGE}\n--titles takes 1 to ${TITLES_PER_REQUEST} titles, separated by "|"`);
  }
  const valued = ['--saved', '--step', '--titles'];
  for (const [i, arg] of argv.entries()) {
    if ([...valued, '--yes'].includes(arg) || valued.includes(argv[i - 1])) continue;
    throw new Error(`${USAGE}\nunknown argument: ${arg}`);
  }
  return { saved, step, titles, yes: argv.includes('--yes') };
}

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
// cap of the stage holds for every part, part 1's budget for part 1 alone.
export function wikiRefusal(log, part) {
  const { all, byPart } = wikiCounts(log);
  if (all >= CAP) return `not sent: the log holds ${all} wiki requests, the cap of ${CAP} for the stage`;
  if (part === PART && (byPart[PART] ?? 0) >= PART1_BUDGET) return `not sent: the log holds ${byPart[PART]} wiki requests of part 1, its budget of ${PART1_BUDGET}`;
  return null;
}

// pages: milestone-pages.json. → [[title]]: its titles, each once, 50 to a request, in its order.
export function leadBatches(pages) {
  const titles = [...new Set((Array.isArray(pages?.titles) ? pages.titles : []).filter((title) => typeof title === 'string' && title !== ''))];
  const batches = [];
  for (let from = 0; from < titles.length; from += TITLES_PER_REQUEST) batches.push(titles.slice(from, from + TITLES_PER_REQUEST));
  return batches;
}

// A run stops: `message` is what is printed and returned as `failed`.
class Stop extends Error {}

// root: the folder of the saved data. step: one of STEPS. yes: true sends the requests; anything
// else only says what would be asked. titles: the titles of the step completion, or null. pages:
// milestone-pages.json, for the step leads. caFields: the fields of R1's schema of the
// combat_achievement bucket, for the step completion without titles. fetchImpl: the network; log:
// where the lines go; now: the clock of the log.
// → { requests, github, written: [file], kept: [file], failed: string|null, counts }
//   requests: how many this run sent, github: how many of them went to GitHub. written: the files
//   written; kept: those that were there already, whose requests were not sent. failed: what ended
//   the run early (the cap and the budget among it), as it was printed, or null. counts: the
//   wikiCounts() of the log after the run.
// Throws before anything is sent when the folder of the answers does not exist, for the step leads
// without its list, and for the step completion with neither titles nor fields.
export async function fetch3b({ root, step, yes, titles = null, pages = null, caFields = null, fetchImpl = fetch, log = console.log, now = () => new Date() }) {
  const folder = path.join(root, FOLDER);
  if (!existsSync(folder)) throw new Error(`saved data: ${folder} is missing; --saved names the stable copy that holds the folder ${FOLDER} (made by hand, with its README)`);
  if (!STEPS.includes(step)) throw new Error(USAGE);
  if (step === 'leads' && !isObject(pages)) throw new Error('the step leads asks for the titles of scripts/data/milestone-pages.json');
  if (step === 'completion' && !(Array.isArray(titles) && titles.length > 0) && !(Array.isArray(caFields) && caFields.length > 0)) {
    throw new Error('the step completion asks for --titles, or for the fields of the schema of Bucket:Combat achievement that R1 saved');
  }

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
    return `${all} of ${CAP} wiki requests, ${byPart[PART] ?? 0} of part 1's ${PART1_BUDGET}`;
  };

  // What this step asks for: { request, kind, file, titles, label, url(continuation) }. kind is
  // 'pages', 'bucket', 'parse', 'expand' or 'github'.
  const pagesJob = (request, file, asked, { section = false } = {}) => ({
    request,
    kind: 'pages',
    file,
    titles: [...asked],
    label: `${request}: ${plural(asked.length, 'title', 'titles')} (${asked[0]} … ${asked.at(-1)}), the ${section ? 'lead section' : 'text'} of each page (${PAGES_FORM}${section ? ', rvsection=0' : ''})`,
    url: (continuation) => `${pagesUrl(asked, { content: true, continuation })}${section ? '&rvsection=0' : ''}`,
  });
  const jobsOf = () => {
    switch (step) {
      case 'pages': return [pagesJob('R1', FILES.pages, R1_TITLES)];
      case 'quests': return [{ request: 'R2', kind: 'bucket', file: FILES.quests, titles: null, limit: QUEST_LIMIT, label: `R2: ${QUEST_QUERY}`, url: () => bucketUrl(QUEST_QUERY) }];
      case 'list': return [{ request: 'R3', kind: 'parse', file: FILES.list, titles: null, label: `R3: action=parse, page=${QUEST_LIST_PAGE}, prop=text`, url: listUrl }];
      case 'globals': return [{ request: 'R4', kind: 'expand', file: FILES.globals, titles: null, label: `R4: action=expandtemplates, prop=wikitext, {{Globals}} of ${GLOBALS_KEYS.join(', ')}`, url: globalsUrl }];
      case 'leads': return leadBatches(pages).map((batch, n) => pagesJob(`R${5 + n}`, leadsFile(n), batch, { section: true }));
      case 'completion': {
        if (Array.isArray(titles) && titles.length > 0) return [pagesJob('R7', FILES.completion, titles)];
        const query = bucketSelect('combat_achievement', ['page_name', ...caFields.filter((field) => field !== 'page_name')])(CA_LIMIT, 0);
        return [{ request: 'R7', kind: 'bucket', file: FILES.caBucket, titles: null, limit: CA_LIMIT, label: `R7: ${query}`, url: () => bucketUrl(query) }];
      }
      default: return [{ request: 'R8', kind: 'github', file: FILES.questEnum, titles: null, label: `R8: ${commitUrl()}, then ${RUNELITE_QUEST.file} at that commit from raw.githubusercontent.com`, url: commitUrl }];
    }
  };
  const jobs = jobsOf();
  const filesOf = (job) => (job.kind === 'github' ? [FILES.questEnum, FILES.commit] : [job.file]);

  if (yes !== true) {
    for (const job of jobs) {
      log(`${job.label} → ${filesOf(job).join(' and ')}${filesOf(job).some(exists) ? ' (exists: not asked for again)' : ''}`);
      if (job.titles) log(`   ${job.titles.join(' | ')}`);
    }
    const toSend = jobs.filter((job) => !filesOf(job).some(exists)).length;
    const toGitHub = step === 'runelite';
    log(toGitHub ? `${plural(toSend * 2, 'GitHub request', 'GitHub requests')} would be sent, which count against neither figure; the log holds ${held()}.`
      : `${plural(toSend, 'wiki request', 'wiki requests')} would be sent, more if the wiki cuts an answer off; the log holds ${held()}.`);
    log(`nothing was sent. Run again with --yes to send the requests of section 2.3 of the plan to ${toGitHub ? 'GitHub' : WIKI_HOST}.`);
    return result;
  }

  // Sends one request, logs it in the log as it is now and prints it. → { answer, body }: the
  // answer as JSON (or as text, for a file of GitHub's raw host) and as it arrived. Throws a Stop
  // for the cap and the budget, for a request that failed, an HTTP error and an answer that is no
  // JSON.
  const send = async (job, part, url) => {
    const host = new URL(url).host;
    const toWiki = host === WIKI_HOST;
    if (toWiki) {
      const refusal = wikiRefusal(readLog(), PART);
      if (refusal !== null) throw new Stop(refusal);
    }
    const file = job.kind === 'github' && host === 'api.github.com' ? FILES.commit : job.file;
    const entry = { request: job.request, file, part, url, titles: job.titles, status: null, bytes: null, at: now().toISOString(), host, by: PART };
    let body;
    try {
      const accept = toWiki ? 'application/json' : host === 'api.github.com' ? 'application/vnd.github+json' : 'text/plain';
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
    const counted = toWiki ? `wiki request ${all} of ${CAP} (${byPart[PART]} of part 1's ${PART1_BUDGET})` : `GitHub request (counts against neither figure)`;
    if (body === undefined) throw new Stop(`${counted} (${job.request}, part ${part}) got no answer`);
    log(`${counted}: ${job.request}, ${file}, part ${part}: HTTP ${entry.status}, ${entry.bytes} bytes`);
    if (entry.status < 200 || entry.status > 299) throw new Stop(`${job.request} was answered with HTTP ${entry.status}`);
    if (host === 'raw.githubusercontent.com') return { answer: body, body };
    try {
      return { answer: JSON.parse(body), body };
    } catch {
      throw new Stop(`${job.request}: the answer is no JSON`);
    }
  };
  const write = (file, body) => {
    // 'wx': a file that appeared in the meantime is not written over either.
    writeFileSync(path.join(root, file), body, { flag: 'wx' });
    result.written.push(file);
  };
  const refused = (job, answer) => {
    if (isObject(answer) && answer.error !== undefined) throw new Stop(`${job.request}: ${WIKI_HOST} refused the request for ${job.file}`);
  };

  // Runs one job. Throws a Stop where it ends the run.
  const runJob = async (job) => {
    const present = filesOf(job).filter(exists);
    if (present.length > 0) {
      if (present.length < filesOf(job).length) {
        throw new Stop(`${present.join(', ')} exists without ${filesOf(job).filter((file) => !present.includes(file)).join(', ')}; neither is asked for again`);
      }
      // A file of a batch stays only while it holds the titles the list gives that batch now.
      const asked = readLog().find((entry) => entry.file === job.file && Array.isArray(entry.titles))?.titles;
      if (job.kind === 'pages' && asked && JSON.stringify(asked) !== JSON.stringify(job.titles)) {
        throw new Stop(`${job.file} holds other titles than the list gives its batch now; nothing more is sent`);
      }
      log(`${job.label}: not sent, ${present.join(' and ')} ${present.length === 1 ? 'exists and is' : 'exist and are'} kept as ${present.length === 1 ? 'it is' : 'they are'}`);
      result.kept.push(...present);
      return;
    }

    if (job.kind === 'bucket') {
      const { answer, body } = await send(job, 1, job.url());
      refused(job, answer);
      if (!isObject(answer) || !Array.isArray(answer.bucket) || answer.bucket.length === 0) throw new Stop(`${job.request}: the answer holds no rows`);
      if (answer.bucket.length >= job.limit) throw new Stop(`${job.request}: ${answer.bucket.length} rows, the limit of the request: the bucket may hold more`);
      write(job.file, body);
      log(`   ${answer.bucket.length} rows; written to ${job.file}`);
      return;
    }
    if (job.kind === 'parse') {
      const { answer, body } = await send(job, 1, job.url());
      refused(job, answer);
      if (!isObject(answer?.parse) || typeof answer.parse.text !== 'string' || answer.parse.text === '') throw new Stop(`${job.request}: the answer holds no rendered page`);
      write(job.file, body);
      // prop=text alone: the answer names the page, not its revision.
      log(`   ${answer.parse.title}, ${answer.parse.text.length} characters of HTML; written to ${job.file}`);
      return;
    }
    if (job.kind === 'expand') {
      const { answer, body } = await send(job, 1, job.url());
      refused(job, answer);
      if (typeof answer?.expandtemplates?.wikitext !== 'string') throw new Stop(`${job.request}: the answer holds no expanded text`);
      write(job.file, body);
      log(`   written to ${job.file}`);
      return;
    }
    if (job.kind === 'github') {
      const { answer: commit } = await send(job, 1, job.url());
      if (!isObject(commit) || typeof commit.sha !== 'string' || !/^[0-9a-f]{40}$/.test(commit.sha)) throw new Stop(`${job.request}: GitHub's answer names no commit`);
      const { body: source } = await send(job, 2, enumUrl(commit.sha));
      if (!ENUM.test(source)) throw new Stop(`${job.request}: ${RUNELITE_QUEST.file} at ${commit.sha} holds no enum Quest`);
      write(FILES.questEnum, source);
      const record = {
        repository: RUNELITE_QUEST.repository,
        ref: 'master',
        commit: commit.sha,
        date: typeof commit.commit?.committer?.date === 'string' ? commit.commit.committer.date : null,
        url: typeof commit.html_url === 'string' ? commit.html_url : null,
        file: RUNELITE_QUEST.file,
      };
      write(FILES.commit, `${JSON.stringify(record, null, 2)}\n`);
      log(`   the enum at ${commit.sha}; written to ${FILES.questEnum} and ${FILES.commit}`);
      return;
    }

    // Pages, with the continuations of an answer the wiki cut off.
    const parts = [];
    let firstBody = null;
    let continuation = null;
    for (let part = 1; ; part += 1) {
      let sent;
      try {
        sent = await send(job, part, job.url(continuation));
      } catch (error) {
        if (error instanceof Stop && part > 1) throw new Stop(`${error.message}: the rest of ${job.file} was not asked for, and the batch is not written`);
        throw error;
      }
      const { answer, body } = sent;
      refused(job, answer);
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
    write(job.file, parts.length === 1 ? firstBody : JSON.stringify(whole));
    const withText = whole.query.pages.filter((page) => Array.isArray(page.revisions)).length;
    log(`   ${job.titles.length} titles asked, ${withText} pages with text${parts.length > 1 ? ` in ${parts.length} parts` : ''}; written to ${job.file}`);
  };

  for (const job of jobs) {
    try {
      await runJob(job);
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
}

// The fields of Bucket:Combat achievement in the saved answer of R1, or null.
function caFieldsOf(root) {
  const file = path.join(root, FILES.pages);
  if (!existsSync(file)) return null;
  const page = JSON.parse(readFileSync(file, 'utf8')).query?.pages?.find((each) => each.title === 'Bucket:Combat achievement');
  const content = page?.revisions?.[0]?.slots?.main?.content;
  return typeof content === 'string' ? Object.keys(JSON.parse(content)) : null;
}

async function main(argv) {
  const { saved, step, titles, yes } = fetchArgs(argv);
  const pages = step === 'leads' && existsSync(MILESTONE_PAGES_FILE) ? JSON.parse(readFileSync(MILESTONE_PAGES_FILE, 'utf8')) : null;
  const caFields = step === 'completion' && titles === null ? caFieldsOf(saved) : null;
  const { failed } = await fetch3b({ root: saved, step, yes, titles, pages, caFields });
  if (failed !== null) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
