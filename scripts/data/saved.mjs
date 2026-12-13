// The saved wiki data of stages 2a and 3a, of Getting there and of the Wilderness design (section 2
// of each plan): where each file lies under the root folder and how its answer is unwrapped into
// raw rows and pages. This is the one module that knows those paths. It reads; it never writes,
// and it never asks the wiki for anything.
//
// The root is the stable copy made in task 0 of the 2a plan, which lies outside the repository;
// task 1 of the 3a plan added the folder stage-3a to it, task 2 of the Getting there plan the
// folder getting-there (the saved Unlockable content and bucket schemas, then the answers of its
// question Q1), the Wilderness design the folder wilderness (its pages and the wiki's item
// values, Wilderness plan section 2.1), and task 2 of the stage 3b part 1 plan the folder
// stage-3b (the answers of scripts/data/fetch-3b.mjs and the one log of the stage's requests), to
// which task 1 of the part 2 plan added its four answers (scripts/data/fetch-3b2.mjs) and its
// Upgrades half the lead sections of the upgrade candidates (question S5 of the same script), and
// task 4 of the set alternative plan the folder set-alternative (R1 of that plan, imported by
// scripts/data/fetch-sets.mjs, and the log of its requests), and the prayer rulings the monster
// bucket with the attack fields and the folder stage-3b/prayer-text (the pages of what to pray).
// Nothing in the app or in a test depends on it: the tests run on the fixtures cut from it.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { globalsText, readGlobals } from '../../src/shared/progress/globals.js';

const REVIEW = 'review-opus2-b41c/data';
const TOOLS = 'wiki-research-7f3a/dl';
const PRICES = 'wiki-research-7f3a/v2';
const PROGRESS = 'progress-research-7k2';
const RUNELITE = 'rl-research-7f3a';
const STAGE_3A = 'stage-3a/data';
const GETTING_THERE = 'getting-there/data';
// The answers of R3 of the Getting there plan's Q1: pages_0.json, pages_1.json, …
const TRAVEL_PAGE_FILE = /^pages_(\d+)\.json$/;
// The Wilderness design's folder: one text file per page, whose first line names the page
// ("<!-- (l) rev 15350283 2026-09-18T09:45:07Z -->"), and the id-to-value map of the four answers
// of the infobox_item bucket with the field value.
const WILDERNESS_WIKI = 'wilderness/wiki';
const WILDERNESS_PAGE_FILE = /\.wiki\.txt$/;
const WILDERNESS_PAGE_HEADER = /^<!-- (.+) rev (\d+) (\S+) -->$/;
const ITEM_VALUES_FILE = `${WILDERNESS_WIKI}/item-values.json`;
// Stage 3b (part 1 plan, section 2.3): the answers of scripts/data/fetch-3b.mjs and the one log of
// the stage's requests.
const STAGE_3B = 'stage-3b/data';
const STAGE_3B_FILES = {
  pages: `${STAGE_3B}/pages_0.json`,
  quests: `${STAGE_3B}/quests_0.json`,
  list: `${STAGE_3B}/questlist_0.json`,
  globals: `${STAGE_3B}/globals_0.json`,
  completion: `${STAGE_3B}/ca_completion_0.json`,
  caBucket: `${STAGE_3B}/ca_0.json`,
  commit: `${STAGE_3B}/rl_quest_commit.json`,
  questEnum: `${STAGE_3B}/rl_Quest.java`,
  requests: `${STAGE_3B}/requests.json`,
  // Part 2 (Skilling and Upgrades), its questions S1 to S4.
  skillingPages: `${STAGE_3B}/skilling_pages_0.json`,
  skillingTools: `${STAGE_3B}/skilling_tools_0.json`,
  skillingOutfits: `${STAGE_3B}/skilling_outfits_0.json`,
  skillingGroups: `${STAGE_3B}/skilling_groups_0.json`,
  trainingGuides: `${STAGE_3B}/training_guides_0.json`,
};
// The answers the skilling table is written from, in the order their pages are listed.
const SKILLING_ANSWERS = ['skillingPages', 'skillingTools', 'skillingOutfits', 'skillingGroups', 'trainingGuides'];
const LEADS_FILE = /^leads_(\d+)\.json$/;
// S5: the lead sections of the items the Upgrades part can offer (scripts/data/upgrade-pages.json).
const UPGRADE_LEADS_FILE = /^upgrade_leads_(\d+)\.json$/;
// The set alternative plan (2.3; the brief of 2026-10-16 names the folder, problem P2): the answer
// of R1 (or R2) and the log of the plan's requests, both written by scripts/data/fetch-sets.mjs.
const SET_ALTERNATIVE = 'set-alternative/data';
const SET_FILES = { pages: `${SET_ALTERNATIVE}/pages_0.json`, requests: `${SET_ALTERNATIVE}/requests.json` };
// The set pages the Wilderness design saved (its folder wilderness/wiki), which the sets table
// quotes beside the pages of R1, by their titles on the wiki.
const WILDERNESS_SET_PAGES = ['Void Knight equipment', 'Crystal equipment', 'Barrows equipment'];
// The prayer rulings (lead/rulings-prayer.md, "Sources"): the whole infobox_monster bucket with the
// fields attack_style and max_hit (12 Dec 2026), and one text file of wikitext per page the table
// of what to pray against a boss quotes, with index.json naming the file of each title.
const PRAYER_MONSTERS = `${STAGE_3B}/prayer_monsters_0.json`;
const PRAYER_TEXT = 'stage-3b/prayer-text';
const PRAYER_TEXT_INDEX = `${PRAYER_TEXT}/index.json`;
// The fields of a monster row that come from the bucket of the prayer rulings.
const ATTACK_FIELDS = ['attack_style', 'max_hit'];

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

// The wikitext R4 asks the wiki to expand, and the reading of the answer: the app's loader of
// progress-pages asks and reads the same (src/shared/progress/globals.js holds both).
export { globalsText, readGlobals };

// source: RuneLite's Quest.java (R8). → the display names of the enum's entries, in its order,
// read by the pattern CONSTANT(id, "Name", …). The cutter of the progress fixtures writes them
// into quest-enum.json, and validate-curated.mjs holds quest-names.json to them.
export function enumNames(source) {
  const at = source.search(/\benum\s+Quest\b/);
  if (at === -1) throw new Error('the saved Quest.java holds no enum Quest');
  return [...source.slice(at).matchAll(/^\s*[A-Z][A-Z0-9_]*\(\s*\d+\s*,\s*"((?:[^"\\]|\\.)*)"/gm)].map((match) => match[1].replace(/\\(.)/g, '$1'));
}

// source: the Account Data Exporter's SlayerBuilder.java (saved with the review of stage 3a). → the
// names under which it writes the Slayer reward unlocks of slayer.unlocks, in its order: the keys
// of `u.put("<name>", …)` in buildUnlocks(). validate-curated.mjs holds the Slayer unlocks of
// milestones.json to them.
export function exporterUnlockNames(source) {
  const start = source.search(/\bbuildUnlocks\s*\(\s*\)\s*\{/);
  if (start === -1) throw new Error('the saved SlayerBuilder.java holds no buildUnlocks()');
  const end = source.indexOf('return u;', start);
  if (end === -1) throw new Error('the buildUnlocks() of the saved SlayerBuilder.java does not end in return u;');
  return [...source.slice(start, end).matchAll(/\bu\.put\(\s*"([^"]+)"/g)].map((match) => match[1]);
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
  // are handed on as they are, under `fetched`; the answers of R2 and R3 of the Getting there
  // plan join them below (travelSources, travelPages: null until saved).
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
  // The pages of answers by title, each also under the titles that led to it: a title the wiki
  // normalised or redirected was asked for under its own name, and is looked up by it.
  const pagesWithHops = (answers) => {
    const byTitleOf = new Map(answers.flatMap(pagesOf).map((page) => [page.title, page]));
    const hops = answers.flatMap((answer) => [...(answer.query?.normalized ?? []), ...(answer.query?.redirects ?? [])]);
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
  const itemPagesOf = (file) => pagesWithHops([json(file)]);

  // Getting there. The bucket schemas the wiki held when they were saved, by the name a query
  // gives a bucket ("Bucket:Infobox spell" is infobox_spell).
  const defsFile = `${GETTING_THERE}/bucket_defs.json`;
  const bucketDefs = new Map(wikiPages(defsFile).map((page) => {
    let fields;
    try {
      fields = JSON.parse(page.content);
    } catch {
      throw new Error(`saved data: ${path.join(root, defsFile)}: the schema of "${page.title}" is not valid JSON`);
    }
    return [page.title.replace(/^Bucket:/, '').trim().toLowerCase().replaceAll(' ', '_'), { title: page.title, timestamp: page.timestamp, fields }];
  }));
  // The answers of Q1, each null until its file is saved.
  const spellsFile = `${GETTING_THERE}/spells_0.json`;
  const sourcesFile = `${GETTING_THERE}/sources_0.json`;
  const requestsFile = `${GETTING_THERE}/requests.json`;
  const travelPageFiles = isSaved(GETTING_THERE)
    ? readdirSync(path.join(root, GETTING_THERE))
      .filter((name) => TRAVEL_PAGE_FILE.test(name))
      .sort((a, b) => Number(TRAVEL_PAGE_FILE.exec(a)[1]) - Number(TRAVEL_PAGE_FILE.exec(b)[1]))
      .map((name) => `${GETTING_THERE}/${name}`)
    : [];
  fetched.travelSources = isSaved(sourcesFile) ? json(sourcesFile) : null;
  fetched.travelPages = travelPageFiles.length > 0 ? travelPageFiles.map(json) : null;
  const travelRequests = isSaved(requestsFile) ? json(requestsFile) : null;
  if (travelRequests !== null && !Array.isArray(travelRequests)) throw new Error(`saved data: ${path.join(root, requestsFile)} is no list of requests`);

  // The Wilderness design. A page file as { title, revid, timestamp, content }: the first line
  // names the page, the rest is its wikitext.
  const wildernessPage = (file) => {
    const content = text(file);
    const end = content.indexOf('\n');
    const header = WILDERNESS_PAGE_HEADER.exec(end === -1 ? content : content.slice(0, end));
    if (!header) throw new Error(`saved data: ${path.join(root, file)}: the first line is no "<!-- <title> rev <revid> <timestamp> -->" line`);
    const [, title, revid, timestamp] = header;
    return { title, revid: Number(revid), timestamp, content: end === -1 ? '' : content.slice(end + 1) };
  };
  // Its pages by title, in the order of their file names; null without the folder.
  const wildernessPages = isSaved(WILDERNESS_WIKI)
    ? new Map(readdirSync(path.join(root, WILDERNESS_WIKI))
      .filter((name) => WILDERNESS_PAGE_FILE.test(name))
      .sort()
      .map((name) => wildernessPage(`${WILDERNESS_WIKI}/${name}`))
      .map((page) => [page.title, page]))
    : null;
  // The wiki's value of every item id that has one, as a Map<itemId, number>; null until saved.
  // An entry whose value is null is an id without one.
  const readItemValues = () => {
    const entries = json(ITEM_VALUES_FILE);
    const wrong = () => new Error(`saved data: ${path.join(root, ITEM_VALUES_FILE)} is no map of item ids to values`);
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw wrong();
    const values = new Map();
    for (const [key, entry] of Object.entries(entries)) {
      if (!/^\d+$/.test(key) || !entry || typeof entry !== 'object') throw wrong();
      if (entry.value === null || entry.value === undefined) continue;
      if (typeof entry.value !== 'number' || !Number.isFinite(entry.value) || entry.value < 0) throw wrong();
      values.set(Number(key), entry.value);
    }
    return values;
  };
  const itemValues = isSaved(ITEM_VALUES_FILE) ? readItemValues() : null;

  // Stage 3b, each null until its file is saved.
  const stage3b = (name, read) => (isSaved(STAGE_3B_FILES[name]) ? read(STAGE_3B_FILES[name]) : null);
  // The answers of one question that took several requests, in the order of their numbers.
  const numbered = (pattern) => (isSaved(STAGE_3B)
    ? readdirSync(path.join(root, STAGE_3B))
      .filter((name) => pattern.test(name))
      .sort((a, b) => Number(pattern.exec(a)[1]) - Number(pattern.exec(b)[1]))
      .map((name) => `${STAGE_3B}/${name}`)
    : []);
  const leadFiles = numbered(LEADS_FILE);
  const upgradeLeadFiles = numbered(UPGRADE_LEADS_FILE);
  const questListOf = (file) => {
    const html = json(file).parse?.text;
    if (typeof html !== 'string') throw new Error(`saved data: ${path.join(root, file)} holds no rendered page`);
    return html;
  };
  const globalsOf = (file) => {
    const wikitext = json(file).expandtemplates?.wikitext;
    if (typeof wikitext !== 'string') throw new Error(`saved data: ${path.join(root, file)} holds no expanded text`);
    return readGlobals(wikitext);
  };
  const questEnumOf = () => {
    const commit = json(STAGE_3B_FILES.commit).commit;
    if (typeof commit !== 'string') throw new Error(`saved data: ${path.join(root, STAGE_3B_FILES.commit)} names no commit`);
    return { commit, source: text(STAGE_3B_FILES.questEnum) };
  };
  // The pages of the four answers of part 2 that are saved, one map over all of them; null while
  // none is.
  const skillingAnswers = SKILLING_ANSWERS.filter((name) => isSaved(STAGE_3B_FILES[name]));
  const stage3bRequests = stage3b('requests', json);
  if (stage3bRequests !== null && !Array.isArray(stage3bRequests)) throw new Error(`saved data: ${path.join(root, STAGE_3B_FILES.requests)} is no list of requests`);

  // The set alternative plan, each null until saved: the pages of R1 by the title the wiki answered
  // with, then the three set pages of the Wilderness design's folder that are saved.
  const setPages = isSaved(SET_FILES.pages)
    ? new Map([
      ...pagesOf(json(SET_FILES.pages)).map((page) => [page.title, page]),
      ...WILDERNESS_SET_PAGES.filter((title) => wildernessPages?.has(title)).map((title) => [title, wildernessPages.get(title)]),
    ])
    : null;
  const setRequests = isSaved(SET_FILES.requests) ? json(SET_FILES.requests) : null;
  if (setRequests !== null && !Array.isArray(setRequests)) throw new Error(`saved data: ${path.join(root, SET_FILES.requests)} is no list of requests`);
  // The prayer rulings, each null until saved: the rows of the bucket with the attack fields, and
  // the pages of prayer-text as a Map<title, { title, content }>.
  const attackRows = isSaved(PRAYER_MONSTERS) ? bucket(PRAYER_MONSTERS) : null;
  const readPrayerPages = () => {
    const index = json(PRAYER_TEXT_INDEX);
    const wrong = () => new Error(`saved data: ${path.join(root, PRAYER_TEXT_INDEX)} is no map of titles to files`);
    if (!index || typeof index !== 'object' || Array.isArray(index)) throw wrong();
    return new Map(Object.entries(index).map(([title, entry]) => {
      if (typeof entry?.file !== 'string' || entry.file.includes('/') || entry.file.includes('\\')) throw wrong();
      return [title, { title, content: text(`${PRAYER_TEXT}/${entry.file}`) }];
    }));
  };
  const prayerPages = isSaved(PRAYER_TEXT_INDEX) ? readPrayerPages() : null;
  // A raw monster row with the attack fields of its row in the bucket of the prayer rulings, behind
  // its own fields: the row of the same page_name_sub, of those the one with the same ids. A row the
  // later bucket does not have (a version renamed since) gets no field, as the bucket leaves an
  // empty field out; so does every row while that bucket is not saved.
  const attacksBySub = Map.groupBy(attackRows ?? [], (row) => row.page_name_sub);
  const sameIds = (a, b) => JSON.stringify(a.id ?? []) === JSON.stringify(b.id ?? []);
  const withAttacks = (row) => {
    const candidates = attacksBySub.get(row.page_name_sub) ?? [];
    const found = candidates.find((candidate) => sameIds(candidate, row)) ?? candidates[0];
    if (found === undefined) return row;
    return { ...row, ...Object.fromEntries(ATTACK_FIELDS.filter((field) => found[field] !== undefined).map((field) => [field, found[field]])) };
  };

  // A raw item row with the value of its first numeric id that has one, behind its own fields; a
  // row without such an id gets no field, as the bucket leaves it out (W§7.3). Without the map
  // the rows are as they were saved: those of stage 2a were fetched without the field.
  const withValue = (row) => {
    if (itemValues === null) return row;
    const id = (Array.isArray(row.item_id) ? row.item_id : []).find((each) => /^\d+$/.test(each) && itemValues.has(Number(each)));
    return id === undefined ? row : { ...row, value: itemValues.get(Number(id)) };
  };

  return {
    pages,
    bucketRows: bucket('critic-9c41/receq.json'),
    // The rows of the infobox_item bucket of stage 2a, each with its value once the Wilderness
    // design's values are saved (itemValues).
    itemRows: bucket(...[0, 1, 2, 3].map((n) => `${REVIEW}/items_${n}.json`)).map(withValue),
    // The rows of the infobox_monster bucket of stage 2a, each with the attack fields of the prayer
    // rulings once their bucket is saved (withAttacks).
    monsterRows: bucket(`${REVIEW}/mon_all.json`).map(withAttacks),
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
    // The Account Data Exporter's SlayerBuilder.java, which names the keys of slayer.unlocks
    // (exporterUnlockNames above); null where it is not saved.
    exporterSlayerSource: isSaved(`${REVIEW}/ade_SlayerBuilder.java`) ? text(`${REVIEW}/ade_SlayerBuilder.java`) : null,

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
    monsterRowsWithAttributes: isSaved(attributesFile) ? bucket(attributesFile).map(withAttacks) : null,

    // Getting there. The page "Unlockable content" as it was saved on 2026-10-12 (wikitext, read
    // without revision data), and the bucket schemas as a Map<bucket, { title, timestamp, fields }>.
    unlockable: text(`${GETTING_THERE}/unlockable.wiki`),
    bucketDefs,
    // The answers of question Q1 of the Getting there plan, each null until saved: the rows of the
    // infobox_spell bucket (R1); the pages of R2 and those of R3 on, each a Map<title, { title,
    // revid, timestamp, content }> with a page also under each title the wiki normalised or
    // redirected to it; and the log of every request sent (scripts/data/fetch-getting-there.mjs).
    // `sourcePages` above stays the docs pages of 3a.
    spellRows: isSaved(spellsFile) ? bucket(spellsFile) : null,
    travelSources: fetched.travelSources === null ? null : pagesWithHops([fetched.travelSources]),
    travelPageTexts: fetched.travelPages === null ? null : pagesWithHops(fetched.travelPages),
    travelRequests,

    // The Wilderness design (Wilderness plan section 2.1), each null until saved: its pages as a
    // Map<title, { title, revid, timestamp, content }>, and the wiki's item values as a
    // Map<itemId, number>, which the item rows above carry as well.
    wildernessPages,
    itemValues,

    // Stage 3b part 1 (its plan's 5.2), each null until saved by scripts/data/fetch-3b.mjs: the
    // pages of R1 as a Map<title, { title, revid, timestamp, content }>, a page also under each
    // title the wiki normalised or redirected to it; the raw rows of the quest bucket with every
    // field (R2); the quest list as the wiki renders it (R3's parse.text); the globals (R4) as
    // { [key]: number|null }; the lead sections of the milestone pages (R5, R6) by title, with
    // their hops; the raw answer of R7 (the completion pages, else the bucket again); RuneLite's
    // Quest enum with the commit it was read at (R8); and the one log of the stage's requests.
    progressPages: stage3b('pages', (file) => pagesWithHops([json(file)])),
    questRowsFull: stage3b('quests', bucket),
    questListHtml: stage3b('list', questListOf),
    globals: stage3b('globals', globalsOf),
    milestoneLeads: leadFiles.length > 0 ? pagesWithHops(leadFiles.map(json)) : null,
    caCompletion: stage3b('completion', json) ?? stage3b('caBucket', json),
    questEnum: isSaved(STAGE_3B_FILES.commit) && isSaved(STAGE_3B_FILES.questEnum) ? questEnumOf() : null,
    stage3bRequests,

    // Stage 3b part 2: the pages of its questions S1 to S4 (the pages of the skills and their
    // methods, the tools and containers, the outfits and worn items, the training guides) as one
    // Map<title, { title, revid, timestamp, content }>, a page also under each title the wiki
    // normalised or redirected to it; null until scripts/data/fetch-3b2.mjs saved one of them.
    skillingPages: skillingAnswers.length > 0 ? pagesWithHops(skillingAnswers.map((name) => json(STAGE_3B_FILES[name]))) : null,
    // The lead sections of S5, one page for each title of scripts/data/upgrade-pages.json, in the same
    // shape; null until saved.
    upgradeLeads: upgradeLeadFiles.length > 0 ? pagesWithHops(upgradeLeadFiles.map(json)) : null,

    // The set alternative plan (its 2.3), each null until scripts/data/fetch-sets.mjs saved it: the
    // pages the sets table quotes besides the gear pages and the docs pages of 3a, as a Map<title,
    // { title, revid, timestamp, content }> (the fifteen pages of R1, then Void Knight equipment,
    // Crystal equipment and Barrows equipment of the folder wilderness/wiki, without their first
    // line), and the log of the plan's requests.
    setPages,
    setRequests,

    // The prayer rulings: the pages the table of what to pray against a boss quotes (boss-prayers.json),
    // as a Map<title, { title, content }> under the wiki's titles ("Kraken/Strategies"); null until
    // saved. The rows of their monster bucket are in monsterRows above.
    prayerPages,
  };
}
