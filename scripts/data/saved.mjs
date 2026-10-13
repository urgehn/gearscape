// The saved wiki data of stage 2a (plan section 2): where each file lies under the root folder
// and how its answer is unwrapped into raw rows and pages. This is the one module that knows
// those paths. It reads; it never writes, and it never asks the wiki for anything.
//
// The root is the stable copy made in task 0 of the plan, which lies outside the repository.
// Nothing in the app or in a test depends on it: the tests run on the fixtures cut from it.

import { readFileSync } from 'node:fs';
import path from 'node:path';

const REVIEW = 'review-opus2-b41c/data';
const TOOLS = 'wiki-research-7f3a/dl';
const PRICES = 'wiki-research-7f3a/v2';
const PROGRESS = 'progress-research-7k2';
const RUNELITE = 'rl-research-7f3a';

const USAGE = 'usage: node <script> --saved <dir>   (<dir> is the stable copy of the saved wiki data, plan section 2)';

// The folder given after --saved. A dev script never hard-codes it.
export function savedRoot(argv) {
  const at = argv.indexOf('--saved');
  const dir = at === -1 ? undefined : argv[at + 1];
  if (typeof dir !== 'string' || dir === '' || dir.startsWith('--')) throw new Error(USAGE);

  if (dir.toLowerCase().includes('.runelite')) {
    throw new Error(`${USAGE}\nrefused: "${dir}" names a .runelite folder, which no dev script reads`);
  }
  const folders = dir.split(/[\\/]+/).map((folder) => folder.toLowerCase());
  if (folders.includes('temp') || folders.includes('tmp')) {
    console.warn(`warning: "${dir}" is a temp folder; the stable copy of the saved data is meant, not the session scratchpad`);
  }
  return dir;
}

export function loadSaved(root) {
  const text = (file) => {
    const full = path.join(root, file);
    try {
      return readFileSync(full, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error(`saved data: ${full} is missing`);
      throw new Error(`saved data: ${full} cannot be read (${error.code ?? error.message})`);
    }
  };
  const json = (file) => {
    const content = text(file);
    try {
      return JSON.parse(content);
    } catch {
      throw new Error(`saved data: ${path.join(root, file)} is not valid JSON`);
    }
  };
  // The rows of one bucket, which was saved as one answer or as several pages of answers.
  const bucket = (...files) => files.flatMap((file) => {
    const rows = json(file).bucket;
    if (!Array.isArray(rows)) throw new Error(`saved data: ${path.join(root, file)} has no bucket rows`);
    return rows;
  });
  // The pages of a MediaWiki answer that have content; a title the wiki does not have has none.
  const wikiPages = (file) => (json(file).query?.pages ?? [])
    .filter((page) => Array.isArray(page.revisions) && page.revisions.length > 0)
    .map((page) => {
      const [revision] = page.revisions;
      return {
        title: page.title,
        revid: revision.revid ?? null,
        timestamp: revision.timestamp ?? null,
        content: revision.slots.main.content,
      };
    });

  // The gear-table pages were fetched without revision ids, so a page has none here.
  const pages = new Map();
  for (const file of [0, 1, 2, 3].map((n) => `${REVIEW}/recpages_${n}.json`)) {
    for (const { title, timestamp, content } of wikiPages(file)) pages.set(title, { title, timestamp, content });
  }

  const [itemSetPage] = wikiPages('plan-2a/data/itemsets_0.json');
  if (!itemSetPage) throw new Error(`saved data: ${path.join(root, 'plan-2a/data/itemsets_0.json')} holds no page`);

  return {
    pages,
    bucketRows: bucket('critic-9c41/receq.json'),
    itemRows: bucket(...[0, 1, 2, 3].map((n) => `${REVIEW}/items_${n}.json`)),
    monsterRows: bucket(`${REVIEW}/mon_all.json`),
    equipment: json(`${TOOLS}/tools_equipment.json`),
    aliases: json(`${TOOLS}/tools_equipment_aliases.json`),
    mapping: json(`${PRICES}/mapping.json`),
    latest: json(`${PRICES}/latest.json`),
    dpsMonsters: json(`${TOOLS}/tools_monsters.json`),
    bossWikitext: text(`${PROGRESS}/boss.wiki`),
    ladderWikitext: text(`${PROGRESS}/bossing_ladder.wiki`),
    moneyMaking: bucket(`${PROGRESS}/mmg1.json`, `${PROGRESS}/mmg2.json`),
    combatAchievements: bucket(`${PROGRESS}/ca_0.json`, `${PROGRESS}/ca_500.json`),
    quests: bucket(`${PROGRESS}/quest_bucket.json`).map((row) => row.page_name),
    banks: json(`${REVIEW}/fixture-banks.json`),
    itemSetPage,
    // Two files of RuneLite's own source: the plugin that names the kill counts it stores, and
    // the task names of its Slayer plugin.
    chatCommandsSource: text(`${RUNELITE}/ChatCommandsPlugin.java`),
    rlTaskNames: json(`${REVIEW}/rl_task_names.json`),
  };
}
