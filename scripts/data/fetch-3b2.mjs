// The requests of stage 3b part 2 (section 3.2 of its plan), which add to the saved wiki data what the
// skilling table, the training guides and the upgrades are written against:
//
//   node scripts/data/fetch-3b2.mjs --saved <dir> --step <step> [--yes]
//
//   --step pages     S1: the list `pages` of scripts/data/skilling-pages.json: the navigation box of
//                    the training guides, the base pages of the places whose saved page does not say
//                    what they ask for, warm clothing, the teleport crystals and the skilling tools
//                    no table of the wiki covers → stage-3b/data/skilling_pages_0.json
//   --step tools     S2: its list `tools`: hand tools and what stores the goods of a skill
//                    → skilling_tools_0.json
//   --step outfits   S3: its list `outfits`: the fifteen skilling outfits and the individual items
//                    without a saved text → skilling_outfits_0.json
//   --step groups    S3b: its list `groups`: the clothing a gear list names as a group (desert clothing,
//                    Hunter camouflage), and the two tables the skilling pages take over as templates
//                    → skilling_groups_0.json
//   --step guides    S4: the members' training guides, under the titles the navigation box of S1 gives
//                    them → training_guides_0.json. Refused while S1 is not saved.
//   --step upgrades  S5: the lead sections of the upgrade candidates of scripts/data/upgrade-pages.json,
//                    50 a request and at most 400 names → upgrade_leads_0.json, upgrade_leads_1.json, …
//                    Refused while that list, which task 6 of the plan writes, is missing.
//
// S1 to S4 ask for whole texts (S2 and S3 too, for which the plan names the lead sections: those do
// not name the pieces of an outfit, see skilling-pages.json); the number of requests is the same.
//
// Without --yes it prints what it would send, the titles among it, and which of them nothing in the
// saved data names, and sends nothing. What it sends goes into the one log of the stage,
// stage-3b/data/requests.json, with `by: "3b2"`. Nothing is sent once that log holds 15 wiki requests
// of part 2 or 30 of the stage; the rules of a request are those of scripts/data/stage-3b.mjs, which
// part 1's fetch-3b.mjs shares.
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs reads the files back).

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIKI_HOST } from '../../src/main/wiki/api.js';
import { loadSaved, savedRoot } from './saved.mjs';
import { FOLDER, PARTS, TITLES_PER_REQUEST, openStage, pagesJob, plural, titleBatches } from './stage-3b.mjs';

// The stage part whose script this is, as the log names it, and the part of the stage's requests
// it may spend.
export const PART = '3b2';
export const PART2_BUDGET = PARTS[PART].budget;
export const FILES = Object.freeze({
  pages: `${FOLDER}/skilling_pages_0.json`,
  tools: `${FOLDER}/skilling_tools_0.json`,
  outfits: `${FOLDER}/skilling_outfits_0.json`,
  groups: `${FOLDER}/skilling_groups_0.json`,
  guides: `${FOLDER}/training_guides_0.json`,
});
// → the file of the n-th batch of upgrade candidates (from 0).
export const upgradesFile = (n) => `${FOLDER}/upgrade_leads_${n}.json`;
// The most names S5 may ask for: eight requests.
export const MOST_UPGRADES = 400;

// The page S4 reads its titles from. Its group of members' guides had 23 entries when the design was
// written (its 12.3); a box that gives fewer than 20 has another form than the one read here.
export const GUIDES_BOX = 'Template:Training guides';
const FEWEST_GUIDES = 20;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILLING_PAGES_FILE = path.resolve(HERE, 'skilling-pages.json');
const UPGRADE_PAGES_FILE = path.resolve(HERE, 'upgrade-pages.json');
const STEPS = ['pages', 'tools', 'outfits', 'groups', 'guides', 'upgrades'];
const USAGE = `usage: node scripts/data/fetch-3b2.mjs --saved <dir> --step ${STEPS.join('|')} [--yes]`;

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

// box: the wikitext of Template:Training guides. → the pages of the members' guides, each once, in
// its order: the entries {{plink|<page>|…}} whose page is a training guide, without the free
// players'.
export function guideTitles(box) {
  const pages = [...String(box ?? '').matchAll(/\{\{\s*plink\s*\|([^|}]+)/gi)].map((match) => match[1].trim());
  return [...new Set(pages.filter((page) => /\btraining$/i.test(page) && !/^free-to-play\b/i.test(page)))];
}

// The wiki reads a title without regard to the case of its first letter, and "_" as a space.
const asTitle = (text) => {
  const title = text.replaceAll('_', ' ').trim();
  return title.charAt(0).toUpperCase() + title.slice(1);
};

// saved: loadSaved()'s answer. → Set of every title the saved data names: the pages of the
// infobox_item bucket, every saved page, and the links, {{plink}}s and templates of their text. A
// title that is not among them may still exist, but nothing vouches for it.
export function namedPages(saved) {
  const named = new Set();
  const add = (title) => { if (title.trim() !== '') named.add(asTitle(title)); };
  for (const row of Array.isArray(saved.itemRows) ? saved.itemRows : []) if (typeof row?.page_name === 'string') add(row.page_name);
  for (const pages of Object.values(saved)) {
    if (!(pages instanceof Map)) continue;
    for (const [title, page] of pages) {
      if (typeof page?.content !== 'string') continue;
      add(title);
      for (const [, target] of page.content.matchAll(/\[\[:?([^\]|#]+)/g)) add(target);
      for (const [, target] of page.content.matchAll(/\{\{\s*plink[pt]?\s*\|([^}|#]+)/gi)) add(target);
      for (const [, template] of page.content.matchAll(/\{\{([^{}|#:]+)/g)) add(`Template:${asTitle(template)}`);
    }
  }
  return named;
}
export const unnamedTitles = (titles, named) => titles.filter((title) => !named.has(asTitle(title)));

// root: the folder of the saved data. step: one of STEPS. yes: true sends the requests; anything else
// only says what would be asked. pages: skilling-pages.json, for S1 to S3. upgrades:
// upgrade-pages.json, for S5. named: namedPages() of the saved data, for the line that names the
// titles nothing vouches for, or null to print none. fetchImpl: the network; log: where the lines go;
// now: the clock of the log.
// → the result of the run (openStage() in stage-3b.mjs).
// Throws before anything is sent when the folder of the answers does not exist, and for a step
// without the list its titles come from, or with one longer than its requests may ask for.
export async function fetch3b2({ root, step, yes, pages = null, upgrades = null, named = null, fetchImpl = fetch, log = console.log, now = () => new Date() }) {
  const stage = openStage({ root, part: PART, fetchImpl, log, now });

  const listed = (request) => {
    const [titles = [], ...more] = titleBatches(pages?.[step]);
    if (titles.length === 0) throw new Error(`the step ${step} asks for the titles of the list "${step}" of scripts/data/skilling-pages.json`);
    if (more.length > 0) throw new Error(`the list "${step}" of scripts/data/skilling-pages.json has ${pages[step].length} titles, more than the ${TITLES_PER_REQUEST} of one request`);
    return [pagesJob(request, FILES[step], titles)];
  };
  const guides = () => {
    const file = path.join(root, FILES.pages);
    const answer = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    const box = answer?.query?.pages?.find((page) => page.title === GUIDES_BOX)?.revisions?.[0]?.slots?.main?.content;
    if (typeof box !== 'string') throw new Error(`the step guides reads its titles from ${GUIDES_BOX}, which --step pages saves to ${FILES.pages} first`);
    const titles = guideTitles(box);
    if (titles.length < FEWEST_GUIDES || titles.length > TITLES_PER_REQUEST) {
      throw new Error(`${GUIDES_BOX} gives ${titles.length} members' guides, not at least ${FEWEST_GUIDES} and at most ${TITLES_PER_REQUEST}: ${titles.join(' | ')}`);
    }
    return [pagesJob('S4', FILES.guides, titles)];
  };
  const candidates = () => {
    const batches = titleBatches(upgrades?.titles);
    const count = batches.flat().length;
    if (count === 0) throw new Error('the step upgrades asks for the titles of scripts/data/upgrade-pages.json, which task 6 of the plan writes');
    if (count > MOST_UPGRADES) throw new Error(`scripts/data/upgrade-pages.json has ${count} titles, more than the ${MOST_UPGRADES} the plan allows`);
    return batches.map((batch, n) => pagesJob('S5', upgradesFile(n), batch, { section: true }));
  };
  const jobsOf = { pages: () => listed('S1'), tools: () => listed('S2'), outfits: () => listed('S3'), groups: () => listed('S3b'), guides, upgrades: candidates }[step];
  if (jobsOf === undefined) throw new Error(USAGE);
  const jobs = jobsOf();

  if (yes === true) return stage.run(jobs);
  const toSend = stage.describe(jobs);
  if (named instanceof Set) {
    const asked = jobs.flatMap((job) => job.titles);
    const unnamed = unnamedTitles(asked, named);
    log(unnamed.length === 0 ? `every one of the ${asked.length} titles is named by the saved data.` : `named nowhere in the saved data: ${unnamed.join(' | ')}`);
  }
  log(`${plural(toSend, 'wiki request', 'wiki requests')} would be sent, more if the wiki cuts an answer off; the log holds ${stage.held()}.`);
  log(`nothing was sent. Run again with --yes to send the requests of section 3.2 of the plan to ${WIKI_HOST}.`);
  return stage.result;
}

const readList = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);

async function main(argv) {
  const { saved, step, yes } = fetchArgs(argv);
  const { failed } = await fetch3b2({
    root: saved,
    step,
    yes,
    pages: readList(SKILLING_PAGES_FILE),
    upgrades: readList(UPGRADE_PAGES_FILE),
    named: yes ? null : namedPages(loadSaved(saved)),
  });
  if (failed !== null) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
