// The saved wiki data of stages 2a and 3a (section 2 of each plan): where each file lies under
// the root folder and how its answer is unwrapped into raw rows and pages. This is the one
// module that knows those paths. It reads; it never writes, and it never asks the wiki for
// anything.
//
// The root is the stable copy made in task 0 of the 2a plan, which lies outside the repository;
// task 1 of the 3a plan added the folder stage-3a to it. Nothing in the app or in a test depends
// on it: the tests run on the fixtures cut from it.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const REVIEW = 'review-opus2-b41c/data';
const TOOLS = 'wiki-research-7f3a/dl';
const PRICES = 'wiki-research-7f3a/v2';
const PROGRESS = 'progress-research-7k2';
const RUNELITE = 'rl-research-7f3a';
const STAGE_3A = 'stage-3a/data';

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
  const pagesOf = (answer) => (answer.query?.pages ?? [])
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
  const wikiPages = (file) => pagesOf(json(file));
  // → Map<title, { title, timestamp, content }>. The pages of stages 2a and 3a were fetched
  // without revision ids, so a page has none here. The lead sections were fetched without a
  // timestamp as well; theirs is null.
  const byTitle = (pages) => new Map(pages.map(({ title, timestamp, content }) => [title, { title, timestamp, content }]));
  // Whether a file is there that exists only once someone has fetched it (3a plan, question Q1).
  const isSaved = (file) => existsSync(path.join(root, file));

  const gearAnswers = [0, 1, 2, 3].map((n) => json(`${REVIEW}/recpages_${n}.json`));
  const pages = byTitle(gearAnswers.flatMap(pagesOf));

  const [itemSetPage] = wikiPages('plan-2a/data/itemsets_0.json');
  if (!itemSetPage) throw new Error(`saved data: ${path.join(root, 'plan-2a/data/itemsets_0.json')} holds no page`);

  // The four answers of stage 3a and those of the gear-table pages, whole. The cutters of the
  // Slayer and the travel fixtures write their files in the shape they were fetched in, so they
  // are handed on as they are, under `fetched`.
  const taskListFile = `${STAGE_3A}/slayertask_pages.json`;
  const fetched = {
    // The four answers of the gear-table pages of stage 2a (`pages` holds the same pages).
    gearPages: gearAnswers,
    // The wiki's list of all pages under "Slayer task/".
    taskList: json(taskListFile),
    taskPages: [0, 1].map((n) => json(`${STAGE_3A}/stpages_${n}.json`)),
    sourcePages: json(`${STAGE_3A}/docs_0.json`),
    leadPages: json(`${STAGE_3A}/leads_0.json`),
  };
  const taskList = fetched.taskList.query?.allpages;
  if (!Array.isArray(taskList)) throw new Error(`saved data: ${path.join(root, taskListFile)} has no list of pages`);

  // The exporter's table of task names: "id=Name" lines below comment lines that begin with '#'.
  const namesFile = `${STAGE_3A}/ade_slayer_task_names.properties`;
  const exporterTaskNames = text(namesFile).split(/\r?\n/).flatMap((line, i) => {
    if (line.trim() === '' || line.startsWith('#')) return [];
    const name = /^-?\d+=(.+)$/.exec(line)?.[1].trim();
    if (!name) throw new Error(`saved data: ${path.join(root, namesFile)}: line ${i + 1} is no "id=Name" line`);
    return [name];
  });

  const itemPagesFile = `${STAGE_3A}/bane_0.json`;
  const attributesFile = `${STAGE_3A}/mon_attr.json`;
  // The item pages by title, each also under the titles that led to it: a title the wiki
  // normalised or redirected was asked for under the item's name, and is looked up by it.
  const itemPagesOf = (file) => {
    const answer = json(file);
    const byTitleOf = new Map(pagesOf(answer).map((page) => [page.title, page]));
    const hops = [...(answer.query?.normalized ?? []), ...(answer.query?.redirects ?? [])];
    // A title follows its hops to the page: normalised, then redirected.
    const pageOf = (title) => {
      let at = title;
      for (let hop = 0; hop <= hops.length && !byTitleOf.has(at); hop += 1) at = hops.find((each) => each.from === at)?.to ?? at;
      return byTitleOf.get(at) ?? null;
    };
    for (const { from } of [...hops].reverse()) {
      const page = pageOf(from);
      if (page !== null && !byTitleOf.has(from)) byTitleOf.set(from, page);
    }
    return byTitleOf;
  };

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

    // Stage 3a. The titles of the 85 Slayer task pages, in the order of the list answer, and the
    // wikitext of the 69 of them that have no gear table (the other 16 are among `pages`).
    taskTitles: taskList.map((page) => page.title),
    taskPages: byTitle(fetched.taskPages.flatMap(pagesOf)),
    // Template docs and the pages the curated tables were read from, "Slayer equipment" among them.
    sourcePages: byTitle(pagesOf(fetched.sourcePages)),
    // The lead sections of the monster and item pages the required-items rows name. A page
    // stands under the title the wiki answered with; `leadRedirects` names the asked titles
    // that led to another one.
    leadPages: byTitle(pagesOf(fetched.leadPages)),
    leadRedirects: (fetched.leadPages.query?.redirects ?? []).map(({ from, to }) => ({ from, to })),
    fetched,
    // The task names of the Account Data Exporter, in the order of its file, and the source of
    // RuneLite's Slayer plugin.
    exporterTaskNames,
    slayerPluginSource: text(`${STAGE_3A}/rl_SlayerPlugin.java`),
    // The two answers of question Q1, each null until its file is saved: the item pages as a
    // Map<title, { title, revid, timestamp, content }>, a page also under each title the wiki
    // normalised or redirected to it, and the monster rows with `attribute`.
    itemPages: isSaved(itemPagesFile) ? itemPagesOf(itemPagesFile) : null,
    monsterRowsWithAttributes: isSaved(attributesFile) ? bucket(attributesFile) : null,
  };
}
