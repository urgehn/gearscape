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

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIKI_API, WIKI_HOST, bucketSelect, bucketUrl } from '../../src/main/wiki/api.js';
import { globalsText, savedRoot } from './saved.mjs';
import { CAP, FOLDER, LOG_FILE, PARTS, Stop, TITLES_PER_REQUEST, USER_AGENT, openStage, pagesJob, plural, titleBatches, wikiCounts, wikiRefusal } from './stage-3b.mjs';

// The log of the stage and its figures, as the scripts of both parts hold to them.
export { CAP, FOLDER, LOG_FILE, USER_AGENT, wikiCounts, wikiRefusal };
// The stage part whose script this is, as the log names it, and the part of the stage's requests
// it may spend.
export const PART = '3b1';
export const PART1_BUDGET = PARTS[PART].budget;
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
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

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

// pages: milestone-pages.json. → [[title]]: its titles, each once, 50 to a request, in its order.
export const leadBatches = (pages) => titleBatches(pages?.titles);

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
  const stage = openStage({ root, part: PART, fetchImpl, log, now });
  if (!STEPS.includes(step)) throw new Error(USAGE);
  if (step === 'leads' && !isObject(pages)) throw new Error('the step leads asks for the titles of scripts/data/milestone-pages.json');
  if (step === 'completion' && !(Array.isArray(titles) && titles.length > 0) && !(Array.isArray(caFields) && caFields.length > 0)) {
    throw new Error('the step completion asks for --titles, or for the fields of the schema of Bucket:Combat achievement that R1 saved');
  }

  // What this step asks for: { request, kind, file, files, titles, label, url(continuation) }. kind
  // is 'pages', 'bucket', 'parse', 'expand' or 'github'; files: every file of a job that has two.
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
      default: return [{ request: 'R8', kind: 'github', file: FILES.questEnum, files: [FILES.questEnum, FILES.commit], titles: null, label: `R8: ${commitUrl()}, then ${RUNELITE_QUEST.file} at that commit from raw.githubusercontent.com`, url: commitUrl }];
    }
  };
  const jobs = jobsOf();

  if (yes !== true) {
    const toSend = stage.describe(jobs);
    const toGitHub = step === 'runelite';
    log(toGitHub ? `${plural(toSend * 2, 'GitHub request', 'GitHub requests')} would be sent, which count against neither figure; the log holds ${stage.held()}.`
      : `${plural(toSend, 'wiki request', 'wiki requests')} would be sent, more if the wiki cuts an answer off; the log holds ${stage.held()}.`);
    log(`nothing was sent. Run again with --yes to send the requests of section 2.3 of the plan to ${toGitHub ? 'GitHub' : WIKI_HOST}.`);
    return stage.result;
  }

  // Runs one job. Throws a Stop where it ends the run.
  const runJob = async (job) => {
    if (job.kind === 'bucket') {
      const { answer, body } = await stage.send(job, 1, job.url());
      if (!isObject(answer) || !Array.isArray(answer.bucket) || answer.bucket.length === 0) throw new Stop(`${job.request}: the answer holds no rows`);
      if (answer.bucket.length >= job.limit) throw new Stop(`${job.request}: ${answer.bucket.length} rows, the limit of the request: the bucket may hold more`);
      stage.write(job.file, body);
      log(`   ${answer.bucket.length} rows; written to ${job.file}`);
      return;
    }
    if (job.kind === 'parse') {
      const { answer, body } = await stage.send(job, 1, job.url());
      if (!isObject(answer?.parse) || typeof answer.parse.text !== 'string' || answer.parse.text === '') throw new Stop(`${job.request}: the answer holds no rendered page`);
      stage.write(job.file, body);
      // prop=text alone: the answer names the page, not its revision.
      log(`   ${answer.parse.title}, ${answer.parse.text.length} characters of HTML; written to ${job.file}`);
      return;
    }
    if (job.kind === 'expand') {
      const { answer, body } = await stage.send(job, 1, job.url());
      if (typeof answer?.expandtemplates?.wikitext !== 'string') throw new Stop(`${job.request}: the answer holds no expanded text`);
      stage.write(job.file, body);
      log(`   written to ${job.file}`);
      return;
    }
    if (job.kind === 'github') {
      const { answer: commit } = await stage.send(job, 1, job.url(), { file: FILES.commit, accept: 'application/vnd.github+json' });
      if (!isObject(commit) || typeof commit.sha !== 'string' || !/^[0-9a-f]{40}$/.test(commit.sha)) throw new Stop(`${job.request}: GitHub's answer names no commit`);
      const { body: source } = await stage.send(job, 2, enumUrl(commit.sha), { accept: 'text/plain', text: true });
      if (!ENUM.test(source)) throw new Stop(`${job.request}: ${RUNELITE_QUEST.file} at ${commit.sha} holds no enum Quest`);
      stage.write(FILES.questEnum, source);
      const record = {
        repository: RUNELITE_QUEST.repository,
        ref: 'master',
        commit: commit.sha,
        date: typeof commit.commit?.committer?.date === 'string' ? commit.commit.committer.date : null,
        url: typeof commit.html_url === 'string' ? commit.html_url : null,
        file: RUNELITE_QUEST.file,
      };
      stage.write(FILES.commit, `${JSON.stringify(record, null, 2)}\n`);
      log(`   the enum at ${commit.sha}; written to ${FILES.questEnum} and ${FILES.commit}`);
      return;
    }

    await stage.runPages(job);
  };

  return stage.run(jobs, runJob);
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
