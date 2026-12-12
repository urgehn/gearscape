// The two requests of question Q1 of the stage 3a plan (its section 3.1), which add to the
// saved wiki data what the stage could not be planned with:
//
//   node scripts/data/fetch-3a.mjs --saved <dir>          says what it would ask, sends nothing
//   node scripts/data/fetch-3a.mjs --saved <dir> --yes    sends the two requests
//
//   1. the pages of the weapons whose strength hangs on the monster or on the Wilderness, of the
//      four Salve amulets, and of Artio and Calvar'ion: 32 titles, with their text, in one
//      request → <dir>/stage-3a/data/bane_0.json
//   2. the infobox_monster bucket with the field `attribute`, one page of 5,000 rows
//      → <dir>/stage-3a/data/mon_attr.json
//
// Run it with --yes only after the user has agreed to these two requests. They go to
// oldschool.runescape.wiki under the User-Agent of a dev run, one after the other, and there is
// never a third: an answer that did not fit one request is reported and not asked for again. A
// request that failed ends the run. An answer is written as the wiki sent it, and a file that
// exists is never written over: its request is not sent at all.
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs reads the two files back).

import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHttp } from '../../src/main/http.js';
import { WIKI_HOST, bucketAll, bucketSelect, fetchPages } from '../../src/main/wiki/api.js';
import { savedRoot } from './saved.mjs';

export const USER_AGENT = 'GearScape/2.0 (OSRS account helper; dev)';

const USAGE = 'usage: node scripts/data/fetch-3a.mjs --saved <dir> [--yes]';
const FOLDER = 'stage-3a/data';
// Where the two answers go, under the root of the saved data.
export const FILES = Object.freeze({ pages: `${FOLDER}/bane_0.json`, monsters: `${FOLDER}/mon_attr.json` });

// The titles of the first request, as question Q1 lists them: the items of rows 9 to 14 of
// item-conditions.json, of its row 8 and of its row 3, and two bosses whose boss-task name
// task 4 reads on their pages. A test holds the list against the table.
export const TITLES = Object.freeze([
  'Dragon hunter lance', 'Dragon hunter crossbow', 'Dragon hunter wand',
  'Arclight', 'Emberlight', 'Darklight', 'Silverlight', 'Scorching bow', 'Purging staff',
  'Keris', 'Keris partisan', 'Keris partisan of breaching', 'Keris partisan of corruption', 'Keris partisan of the sun', 'Keris partisan of amascut',
  'Bone mace', 'Bone shortbow', 'Bone staff',
  'Barronite mace',
  'Gadderhammer',
  "Craw's bow", 'Webweaver bow', "Viggora's chainmace", 'Ursine chainmace', "Thammaron's sceptre", 'Accursed sceptre',
  'Salve amulet', 'Salve amulet (e)', 'Salve amulet(i)', 'Salve amulet(ei)',
  'Artio', "Calvar'ion",
]);

// The fields the loader of the monsters dataset selects, with `attribute` (and, since the prayer
// rulings, without the attack fields: the loader's query after a refusal of its first). A test
// holds this query against the loader's own.
const MONSTER_FIELDS = [
  'page_name', 'page_name_sub', 'name', 'slayer_category', 'slayer_level', 'slayer_experience', 'assigned_by', 'default_version', 'id', 'combat_level',
  'attribute',
];
const MONSTER_PAGE_SIZE = 5000;
// The bucket has 3,275 rows. Far fewer is not the bucket.
const MIN_MONSTER_ROWS = 3000;
const MONSTER_SELECT = bucketSelect('infobox_monster', MONSTER_FIELDS);
// As the app waits for the wiki's API: the bucket answer is about 0.7 MB.
const TIMEOUT_MS = 60000;

const PAGES_FORM = 'item pages (action=query, prop=revisions, rvprop=content|timestamp|ids, redirects=1)';
const MONSTERS_FORM = `infobox_monster with the field attribute, one page of ${MONSTER_PAGE_SIZE}`;

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// → { saved, yes }. Throws on an argument the script does not know.
export function fetchArgs(argv) {
  const saved = savedRoot(argv);
  for (const [i, arg] of argv.entries()) {
    if (arg === '--saved' || argv[i - 1] === '--saved' || arg === '--yes') continue;
    throw new Error(`${USAGE}\nunknown argument: ${arg}`);
  }
  return { saved, yes: argv.includes('--yes') };
}

// root: the folder of the saved data. yes: true sends the requests; anything else only says
// what would be asked. fetchImpl: the network; log: where the lines go.
// → { requests: int, written: [file], kept: [file], failed: string|null }
//   requests: how many were sent. written: the files of FILES that were written, kept: those
//   that were there already and whose request was therefore not sent. failed: what ended the
//   run early, as it was printed, or null.
// Throws before anything is sent when the folder for the answers does not exist.
export async function fetch3a({ root, yes, fetchImpl = fetch, log = console.log }) {
  const folder = path.join(root, FOLDER);
  if (!existsSync(folder)) throw new Error(`saved data: ${folder} is missing; --saved names the stable copy that holds the folder stage-3a`);

  log(`1. ${PAGES_FORM}, ${TITLES.length} titles → ${FILES.pages}`);
  log(`   ${TITLES.join(' | ')}`);
  log(`2. ${MONSTERS_FORM} → ${FILES.monsters}`);
  log(`   ${MONSTER_SELECT(MONSTER_PAGE_SIZE, 0)}`);
  const result = { requests: 0, written: [], kept: [], failed: null };
  if (yes !== true) {
    log(`nothing was sent. Run again with --yes once the user has agreed to these two requests to ${WIKI_HOST}.`);
    return result;
  }

  // One request per step, and the text of its answer as it arrived. A second request within a
  // step is refused before it leaves: the answer did not fit one, and Q1 allows no more.
  let allowed = 0;
  let overBudget = false;
  let body = null;
  const counted = async (url, init) => {
    if (allowed === 0) {
      overBudget = true;
      throw new Error('one request per step');
    }
    allowed -= 1;
    result.requests += 1;
    const response = await fetchImpl(url, init);
    const text = await response.text();
    body = text;
    return { ok: response.ok, status: response.status, headers: response.headers, text: async () => text };
  };
  const http = createHttp({ fetchImpl: counted, userAgent: USER_AGENT, timeoutMs: TIMEOUT_MS, maxConcurrent: 1 });

  // Runs one step. ask() sends the request and answers { summary, problem }: what is printed of
  // the answer, and why it is not what was asked for (null when it is).
  const step = async (number, form, file, ask) => {
    if (existsSync(path.join(root, file))) {
      log(`request ${number}: ${form}: not sent, ${file} exists and is kept as it is`);
      result.kept.push(file);
      return true;
    }
    allowed = 1;
    overBudget = false;
    body = null;
    let failure;
    try {
      const { summary, problem, more = [] } = await ask();
      if (problem === null) {
        // 'wx': a file that appeared in the meantime is not written over either.
        writeFileSync(path.join(root, file), body, { flag: 'wx' });
        log(`request ${number}: ${form}: ${summary}, ${Buffer.byteLength(body)} bytes; written to ${file}`);
        for (const line of more) log(`   ${line}`);
        result.written.push(file);
        return true;
      }
      failure = `${summary}: ${problem}`;
    } catch (error) {
      failure = overBudget ? 'the answer did not fit one request, and a second one is not sent' : error.message;
    }
    result.failed = `request ${number}: ${form}: ${failure}; nothing was written to ${file}`;
    log(result.failed);
    return false;
  };

  const sent = () => log(`${plural(result.requests, 'request was', 'requests were')} sent to ${WIKI_HOST}`);

  const pagesDone = await step(1, PAGES_FORM, FILES.pages, async () => {
    const pages = await fetchPages(http, TITLES, { content: true });
    const without = TITLES.filter((title) => typeof pages.get(title)?.content !== 'string');
    return {
      summary: `${TITLES.length} titles asked, ${TITLES.length - without.length} with text`,
      problem: without.length === TITLES.length ? 'no title came with a page' : null,
      more: without.length > 0 ? [`without a page: ${without.join(', ')}`] : [],
    };
  });
  if (!pagesDone) {
    sent();
    return result;
  }

  await step(2, MONSTERS_FORM, FILES.monsters, async () => {
    const rows = await bucketAll(http, MONSTER_SELECT, { pageSize: MONSTER_PAGE_SIZE, maxPages: 1 });
    const withAttribute = rows.filter((row) => Array.isArray(row?.attribute) && row.attribute.length > 0).length;
    const summary = `${rows.length} rows, ${withAttribute} with attributes`;
    if (rows.length < MIN_MONSTER_ROWS) return { summary, problem: `fewer than ${MIN_MONSTER_ROWS} rows is not the bucket` };
    return { summary, problem: withAttribute === 0 ? 'no row carries the field' : null };
  });
  sent();
  return result;
}

async function main(argv) {
  const { saved, yes } = fetchArgs(argv);
  const { failed } = await fetch3a({ root: saved, yes });
  if (failed !== null) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
