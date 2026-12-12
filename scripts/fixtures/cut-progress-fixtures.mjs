// Cuts every file under test/fixtures/progress/ from the saved wiki data (stage 3b part 1 plan,
// D25 and 5.2). The fixtures are committed; run this only to re-cut them:
//
//   node scripts/fixtures/cut-progress-fixtures.mjs --saved <dir> [--out <dir>]
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout); --out
// defaults to test/fixtures/progress. Nothing is fetched. The cut is deterministic: rows keep the
// order of the saved data, and a second run changes no byte.
//
// What it cuts: four diary pages whole, the Optimal quest guide and its notable unlocks, the
// Combat Achievements page with the wiki's globals its tables and a diary page write as
// {{Globals|<key>}} (R4), the combat_achievement bucket whole with the wiki's completion figures
// of its tasks, the quest bucket's rows of a chosen set of quests and of the quests the rows of
// src/shared/data/milestones.json name, with the closure of their prerequisites, the quest list's rows of those quests and every miniquest row in the page's own
// table markup, the names of RuneLite's Quest enum, the lead sections of the milestone pages, the
// saved page "Unlockable content", and sections.json, the invented diary tiers, Combat Achievement
// tasks and open quests of the eight synthetic banks.
//
// The items the fixture quests need lie in test/fixtures/setup, cut by cut-setup-fixtures.mjs from
// the list `questItems` of setup-extra-names.json. This cutter holds that list to the quests it
// cuts: where they differ it says what the list should be and writes nothing. Run the setup
// cutter after a change to the list.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enumNames, loadSaved, savedRoot } from '../data/saved.mjs';
import { megabytes, pageSlug, rowsPerLine, withReadme, writeFiles } from './cut-setup-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.resolve(HERE, '../../test/fixtures/progress');
const EXTRA_NAMES_FILE = path.join(HERE, 'setup-extra-names.json');
// The table of milestones (task 6): the quests its rows name join the closure.
const MILESTONES_FILE = path.resolve(HERE, '../../src/shared/data/milestones.json');

// The four diary pages, whole (D25).
export const DIARY_FIXTURES = Object.freeze(['Western Provinces Diary', 'Morytania Diary', 'Lumbridge & Draynor Diary', 'Kourend & Kebos Diary']);
// The quests the closure starts from (D25), as the quest bucket names their pages. "Recipe for
// Disaster" has no row of its own in the bucket: it stands for the rows of its pages
// ("Recipe for Disaster/…", the eleven rows of its full guide among them).
export const CHOSEN_QUESTS = Object.freeze([
  'Dragon Slayer II', 'Recipe for Disaster', 'Monkey Madness II', 'Desert Treasure II - The Fallen Empire', 'Song of the Elves',
  'Lunar Diplomacy', 'Animal Magnetism', 'Nature Spirit', 'Ghosts Ahoy', "Cook's Assistant",
]);
const PARTS_OF = 'Recipe for Disaster';
// The twelve areas as the exporter names them, in the order of its regions: the diary pages'
// titles without " Diary" (fetch-3b.mjs, DIARY_TITLES).
export const DIARY_AREAS = Object.freeze([
  'Ardougne', 'Desert', 'Falador', 'Fremennik', 'Kandarin', 'Karamja', 'Kourend & Kebos', 'Lumbridge & Draynor', 'Morytania', 'Varrock',
  'Western Provinces', 'Wilderness',
]);
const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];
const CA_TIERS = ['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster'];
const COMPLETION_PAGE = 'Module:Combat Achievements/completion.json';

// The invented progress of the eight synthetic banks (5.2): which diary tiers are done, which
// Combat Achievement tiers are complete and how many of the next tier's tasks (the lowest ids),
// and which quests are open besides the profile's one open quest. The banks void and sets of the
// set alternative plan (task 4, its problem P1) take the progress of the bank at whose levels each
// stands: late and mid. So do skiller and skiller-low of the stage 3b part 2 plan: mid.
const MID_DIARIES = {
  easy: ['Ardougne', 'Desert', 'Falador', 'Fremennik', 'Kandarin', 'Lumbridge & Draynor', 'Morytania', 'Varrock'],
  medium: ['Ardougne', 'Desert', 'Falador', 'Fremennik', 'Kandarin', 'Lumbridge & Draynor', 'Morytania', 'Varrock'],
  hard: ['Varrock', 'Lumbridge & Draynor'],
  elite: [],
};
const MID_PROGRESS = { diaries: MID_DIARIES, caComplete: ['Easy', 'Medium'], caPartial: { tier: 'Hard', tasks: 30 }, openQuests: [] };
const LATE_PROGRESS = {
  diaries: { easy: DIARY_AREAS, medium: DIARY_AREAS, hard: DIARY_AREAS, elite: ['Ardougne', 'Desert', 'Falador', 'Lumbridge & Draynor', 'Varrock'] },
  caComplete: ['Easy', 'Medium', 'Hard', 'Elite', 'Master'],
  caPartial: { tier: 'Grandmaster', tasks: 40 },
  openQuests: [],
};
export const BANK_PROGRESS = Object.freeze({
  early: { diaries: { easy: [], medium: [], hard: [], elite: [] }, caComplete: [], caPartial: null, openQuests: [] },
  mid: MID_PROGRESS,
  late: LATE_PROGRESS,
  edge: { ...MID_PROGRESS, openQuests: ['Monkey Madness II', 'Song of the Elves'] },
  void: LATE_PROGRESS,
  sets: MID_PROGRESS,
  skiller: MID_PROGRESS,
  'skiller-low': MID_PROGRESS,
});

// When the saved answers were fetched, by the log of the stage and the dates of the saved files.
const FETCHED = {
  stage3b: '2026-10-15',
  caBucket: '2026-10-12',
  unlockable: '2026-10-12',
};

// A link target as a page title: no fragment, spaces for underscores, the first letter upper case.
const titleOf = (target) => {
  const plain = target.split('#')[0].replaceAll('_', ' ').replace(/\s+/g, ' ').trim();
  return plain === '' ? '' : plain[0].toUpperCase() + plain.slice(1);
};
const linkTargets = (text) => [...String(text ?? '').matchAll(/\[\[(?!File:|Category:)([^\]|]*)(?:\|[^\]]*)?\]\]/gi)].map((match) => titleOf(match[1]));
const decode = (text) => text.replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

// rows: the quest bucket's rows. → the pages of every row whose page some text links to, read
// case-insensitively: the bucket's page names by the lower case of their title.
function questPagesIn(text, pagesByKey) {
  return linkTargets(text).map((title) => pagesByKey.get(title.toLowerCase())).filter((page) => page !== undefined);
}

// table: milestones.json. → the quests its rows name, in its requires and have trees (every row,
// validated or not), each once, in the order of the table (D25: the fixture milestones' quests join
// the closure).
export function milestoneQuests(table) {
  const leaves = (req) => (req === null || typeof req !== 'object' ? [] : req.t === 'all' || req.t === 'any' ? (req.of ?? []).flatMap(leaves) : [req]);
  const rows = Array.isArray(table?.rows) ? table.rows : [];
  return [...new Set(rows.flatMap((row) => [...leaves(row.requires), ...leaves(row.have)]).filter((leaf) => leaf.t === 'quest').map((leaf) => leaf.quest))];
}

// → the rows of the chosen quests, of the quests the milestones name (extraQuests, as the bucket
// names their pages, case not counted) and of every quest their requirements, or the four diary
// pages, link to, again and again until no row adds one: in the order of the bucket.
export function questClosure(rows, diaryPages, extraQuests = []) {
  const pagesByKey = new Map(rows.map((row) => [row.page_name.toLowerCase(), row.page_name]));
  const wanted = new Set();
  const queue = [];
  const add = (page) => {
    if (wanted.has(page)) return;
    wanted.add(page);
    queue.push(page);
  };
  for (const name of CHOSEN_QUESTS) {
    const own = rows.filter((row) => row.page_name === name || (name === PARTS_OF && row.page_name.startsWith(`${PARTS_OF}/`)));
    if (own.length === 0) throw new Error(`the saved quest bucket has no row of "${name}"`);
    for (const row of own) add(row.page_name);
  }
  for (const name of extraQuests) {
    const page = pagesByKey.get(String(name).toLowerCase());
    if (page === undefined) throw new Error(`the saved quest bucket has no row of the milestones' quest "${name}"`);
    add(page);
  }
  for (const page of diaryPages) for (const quest of questPagesIn(page.content, pagesByKey)) add(quest);
  while (queue.length > 0) {
    const page = queue.shift();
    for (const row of rows.filter((each) => each.page_name === page)) {
      for (const quest of questPagesIn(row.requirements, pagesByKey)) add(quest);
    }
  }
  return rows.filter((row) => wanted.has(row.page_name));
}

// → [name]: the item links of the rows' items_required that name an item the saved item rows
// carry (by item name or page, in lower case, as the setup cutter matches a name), each once in
// lower case (the first spelling in sorted order stands), sorted.
export function questItemNames(questRows, itemRows) {
  const known = new Set(itemRows.flatMap((row) => [row.item_name, row.page_name]).filter((name) => typeof name === 'string').map((name) => name.toLowerCase()));
  const names = new Set();
  for (const row of questRows) {
    for (const title of linkTargets(row.items_required)) if (known.has(title.toLowerCase())) names.add(title);
  }
  const byKey = new Map();
  for (const name of [...names].sort((a, b) => a.localeCompare(b, 'en'))) if (!byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
  return [...byKey.values()];
}

// html: the quest list as the wiki renders it. keep(id): whether a row of a quest table stays.
// → the page's three tables of quests (free-to-play, members, miniquests), each behind its
// heading, in the page's own markup: the table's tag and its header row, then the rows kept, every
// row of the miniquest table among them.
export function questListSlice(html, keep) {
  const sections = [...html.matchAll(/<div class="mw-heading mw-heading2"><h2 id="([^"]+)">[\s\S]*?<\/div>/g)];
  const wantedSections = ['Free-to-play_quests', "Members'_quests", 'Miniquests'];
  const parts = [];
  for (const id of wantedSections) {
    const at = sections.findIndex((section) => section[1] === id);
    if (at === -1) throw new Error(`the saved quest list has no section "${id}"`);
    const start = sections[at].index;
    const end = at + 1 < sections.length ? sections[at + 1].index : html.length;
    const body = html.slice(start, end);
    const tableAt = body.search(/<table class="[^"]*oqg-table[^"]*"/);
    if (tableAt === -1) throw new Error(`the section "${id}" of the saved quest list has no table of quests`);
    const tableEnd = body.indexOf('</table>', tableAt);
    const table = body.slice(tableAt, tableEnd);
    const firstRow = table.indexOf('<tr data-rowid=');
    const rows = [...table.matchAll(/<tr data-rowid="([^"]*)">[\s\S]*?<\/tr>/g)];
    const kept = rows.filter((row) => id === 'Miniquests' || keep(decode(row[1])));
    parts.push(sections[at][0], `${table.slice(0, firstRow)}${kept.map((row) => row[0]).join('\n')}\n</tbody></table>`);
  }
  return `${parts.join('\n')}\n`;
}

// The display names of RuneLite's Quest enum (saved.mjs reads them for the cutter and for
// validate-curated.mjs alike).
export { enumNames };

// caRows: the combat_achievement bucket. → sections.json: per bank the twelve areas with their
// tiers done, the ids of the tasks done per tier (the lowest of each), and the open quests.
export function bankSections(caRows) {
  const idsOf = (tier) => caRows.filter((row) => row.tier === tier).map((row) => row.id).sort((a, b) => a - b);
  return Object.fromEntries(Object.entries(BANK_PROGRESS).map(([bank, progress]) => {
    const diaries = Object.fromEntries(DIARY_AREAS.map((area) => [area, Object.fromEntries(DIARY_TIERS.map((tier) => [tier, progress.diaries[tier].includes(area)]))]));
    const caDone = Object.fromEntries(CA_TIERS.map((tier) => {
      if (progress.caComplete.includes(tier)) return [tier, idsOf(tier)];
      if (progress.caPartial?.tier === tier) return [tier, idsOf(tier).slice(0, progress.caPartial.tasks)];
      return [tier, []];
    }));
    return [bank, { diaries, caDone, openQuests: [...progress.openQuests] }];
  }));
}

const pageText = (page) => `<!-- ${page.title} rev ${page.revid} ${page.timestamp} -->\n${page.content}`;

function cut(saved, extra, milestones) {
  const missing = ['progressPages', 'questRowsFull', 'questListHtml', 'globals', 'milestoneLeads', 'questEnum', 'caCompletion'].filter((key) => saved[key] === null);
  if (missing.length > 0) throw new Error(`the saved data has no ${missing.join(', ')} under stage-3b/data: run scripts/data/fetch-3b.mjs first`);

  const page = (title) => {
    const found = saved.progressPages.get(title);
    if (!found || typeof found.content !== 'string') throw new Error(`the saved pages of R1 have no "${title}"`);
    return found;
  };
  const diaries = DIARY_FIXTURES.map(page);
  const questRows = questClosure(saved.questRowsFull, diaries, milestoneQuests(milestones));
  const pages = new Set(questRows.map((row) => row.page_name));
  const questList = questListSlice(saved.questListHtml, (id) => pages.has(id) || id === PARTS_OF);

  const items = questItemNames(questRows, saved.itemRows);
  const listed = [...(extra.questItems ?? [])];
  if (JSON.stringify(listed) !== JSON.stringify(items)) {
    const lacks = items.filter((name) => !listed.includes(name));
    const over = listed.filter((name) => !items.includes(name));
    throw new Error(`setup-extra-names.json: its list questItems is not the items of the fixture quests${lacks.length > 0 ? `; it lacks ${JSON.stringify(lacks)}` : ''}${over.length > 0 ? `; it has more: ${JSON.stringify(over)}` : ''}. The list should be:\n${JSON.stringify(items)}`);
  }

  const completionAnswer = saved.caCompletion;
  const completion = completionAnswer.query?.pages?.find((each) => each.title === COMPLETION_PAGE);
  const revision = completion?.revisions?.[0];
  if (typeof revision?.slots?.main?.content !== 'string') throw new Error(`the saved answer of R7 holds no "${COMPLETION_PAGE}"`);

  // The lead pages once each, in the order of the saved answers, and the titles that led to them.
  const leadPages = [];
  const redirects = [];
  for (const [title, lead] of saved.milestoneLeads) {
    if (title === lead.title) leadPages.push(lead);
    else redirects.push({ from: title, to: lead.title });
  }

  return {
    diaries,
    guide: page('Optimal quest guide'),
    unlocks: page('Template:Optimal quest guide/Recommended Quests'),
    caPage: page('Combat Achievements'),
    globals: saved.globals,
    caRows: saved.combatAchievements,
    completion: { title: COMPLETION_PAGE, revid: revision.revid, timestamp: revision.timestamp, content: revision.slots.main.content },
    questRows,
    questList,
    questListRows: (questList.match(/<tr data-rowid=/g) ?? []).length,
    questEnum: { commit: saved.questEnum.commit, file: 'runelite-api/src/main/java/net/runelite/api/Quest.java', names: enumNames(saved.questEnum.source) },
    leads: { pages: leadPages, redirects },
    unlockable: saved.unlockable,
    sections: bankSections(saved.combatAchievements),
    items,
  };
}

// --- Files ----------------------------------------------------------------------------------

const diaryFile = (title) => `diaries/${pageSlug(title)}.wiki.txt`;

function readme(data, size) {
  const pageLine = (file, page) => `| ${page.title} | \`${file}\` | ${page.revid} | ${page.timestamp} | ${page.content.length} |`;
  const tierCounts = (bank) => Object.entries(data.sections[bank].caDone).map(([tier, ids]) => `${tier} ${ids.length}`).join(', ');
  const diaryCounts = (bank) => ['easy', 'medium', 'hard', 'elite'].map((tier) => `${tier} ${Object.values(data.sections[bank].diaries).filter((tiers) => tiers[tier]).length}`).join(', ');
  return `# Progress fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0, and the names of
RuneLite's \`Quest\` enum (BSD 2-Clause License). Every file here is cut from answers saved on
${FETCHED.stage3b} by \`scripts/data/fetch-3b.mjs\` (the folder \`stage-3b/data\` of the saved
copy), the Combat Achievement bucket saved on ${FETCHED.caBucket} and the page "Unlockable content"
saved on ${FETCHED.unlockable}; no test fetches anything. Do not edit a file by hand. To cut them
again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-progress-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds ${size}.

**Nothing here is account data.** The files hold wiki pages, wiki bucket rows and the names of a
source file. \`sections.json\` is invented: the diary tiers, Combat Achievement tasks and open
quests of the eight synthetic banks of \`test/fixtures/setup/banks.json\`, which are no account
either. \`test/shared/progress/data.js\` hands all of it to the tests.

## Pages

Each \`.wiki.txt\` page file begins with the line \`<!-- <title> rev <revid> <timestamp> -->\`, which
is no part of the page's text.

| Page | File | Revision | Revision time | Characters |
| --- | --- | --- | --- | --- |
${data.diaries.map((page) => pageLine(diaryFile(page.title), page)).join('\n')}
${pageLine('optimal-quest-guide.wiki.txt', data.guide)}
${pageLine('recommended-quests.wiki.txt', data.unlocks)}
${pageLine('combat-achievements.wiki.txt', data.caPage)}
${pageLine('ca-completion.json', data.completion)}

## The other files

| File | What it is | Saved file |
| --- | --- | --- |
| \`globals.json\` | The wiki's globals the pages above write as \`{{Globals|<key>}}\`, as R4 expanded them: \`{ [key]: number }\`, ${Object.keys(data.globals).length} keys ("quest points", "quests", "ca total tasks", and per Combat Achievement tier "ca <tier> tasks", "ca <tier> task points" and "ca <tier> points", the Grandmaster tier written "gm"). | \`stage-3b/data/globals_0.json\` (R4) |
| \`ca-rows.json\` | The ${data.caRows.length} rows of the \`combat_achievement\` bucket, whole, every field it was fetched with (\`page_name\`, \`id\`, \`name\`, \`tier\`, \`monster\`, \`type\`, \`task\`), in the order of the bucket. | \`progress-research-7k2/ca_0.json\`, \`ca_500.json\` |
| \`ca-completion.json\` | The page "${COMPLETION_PAGE}" as \`{ title, revid, timestamp, content }\`: the wiki's completion figure of each task (a percentage), keyed by the task's id, as the page's JSON text. The list of every task (\`{{Combat Achievements list}}\`, which invokes Module:Combat Achievements) reads it. | \`stage-3b/data/ca_completion_0.json\` (R7) |
| \`quest-rows.json\` | ${data.questRows.length} raw rows of the \`quest\` bucket, every field: those of ${CHOSEN_QUESTS.map((name) => `"${name}"`).join(', ')} (the last as the rows of its pages "${PARTS_OF}/…", the eleven of its full guide among them), of every quest the four diary pages link to, of every quest a row of \`src/shared/data/milestones.json\` names, and of every quest the requirements of a row kept link to, until no row adds one (the closure). In the order of the bucket. | \`stage-3b/data/quests_0.json\` (R2) |
| \`quest-list.html\` | The rendered quest list (\`Quests/List\`), cut to its three tables of quests in the page's own markup, each behind its heading: the free-to-play and the members' table with the rows of the quests of \`quest-rows.json\` and of "${PARTS_OF}", and the miniquest table with every row. ${data.questListRows} rows. | \`stage-3b/data/questlist_0.json\` (R3) |
| \`quest-enum.json\` | \`{ commit, file, names }\`: the ${data.questEnum.names.length} display names of RuneLite's \`Quest\` enum in its order, read by the cutter's own pattern from the source at commit ${data.questEnum.commit}. | \`stage-3b/data/rl_Quest.java\`, \`rl_quest_commit.json\` (R8) |
| \`milestone-leads.json\` | \`{ pages, redirects }\`: the lead sections of the ${data.leads.pages.length} pages of \`scripts/data/milestone-pages.json\` as \`{ title, revid, timestamp, content }\`, and the ${data.leads.redirects.length} titles the wiki led to another page. | \`stage-3b/data/leads_0.json\`, \`leads_1.json\` (R5, R6) |
| \`unlockable-content.wiki.txt\` | The page "Unlockable content", whole, as Getting there saved it (without revision data, so without a first line naming it). | \`getting-there/data/unlockable.wiki\` |
| \`sections.json\` | Invented. Per bank: \`diaries\` (the twelve areas as the exporter names them, each tier done or not), \`caDone\` (the ids of the Combat Achievement tasks done, per tier: the lowest ids of the tier in \`ca-rows.json\`), \`openQuests\` (quests left open besides the one \`scripts/smoke-profile.mjs\` leaves open). | — |

The banks of \`sections.json\`:

| Bank | Diary tiers done (areas) | Combat Achievement tasks done |
| --- | --- | --- |
${Object.keys(data.sections).map((bank) => `| ${bank} | ${diaryCounts(bank)} | ${tierCounts(bank)} |`).join('\n')}

\`edge\` is \`mid\` with ${BANK_PROGRESS.edge.openQuests.map((name) => `"${name}"`).join(' and ')} open. \`void\` and \`sets\`, the banks of the set alternative plan, are \`late\` and \`mid\`;
\`skiller\` and \`skiller-low\` of the stage 3b part 2 plan are \`mid\`.

The ${data.items.length} items the fixture quests need (the item links of their \`items_required\` that the saved
item rows carry) are in the list \`questItems\` of \`scripts/fixtures/setup-extra-names.json\`, so the
slices of \`test/fixtures/setup\` hold them; this cutter refuses to cut while that list differs.
`;
}

function write(outDir, data) {
  const files = withReadme([
    ...data.diaries.map((page) => [diaryFile(page.title), pageText(page)]),
    ['optimal-quest-guide.wiki.txt', pageText(data.guide)],
    ['recommended-quests.wiki.txt', pageText(data.unlocks)],
    ['combat-achievements.wiki.txt', pageText(data.caPage)],
    ['globals.json', `${JSON.stringify(data.globals, null, 2)}\n`],
    ['ca-rows.json', rowsPerLine(data.caRows)],
    ['ca-completion.json', `${JSON.stringify(data.completion, null, 2)}\n`],
    ['quest-rows.json', rowsPerLine(data.questRows)],
    ['quest-list.html', data.questList],
    ['quest-enum.json', `${JSON.stringify({ commit: data.questEnum.commit, file: data.questEnum.file, names: data.questEnum.names }, null, 2)}\n`],
    ['milestone-leads.json', `${JSON.stringify(data.leads, null, 2)}\n`],
    ['unlockable-content.wiki.txt', data.unlockable],
    ['sections.json', `${JSON.stringify(data.sections)}\n`],
  ], (size) => readme(data, size));
  return writeFiles(outDir, files);
}

function main(argv) {
  const root = savedRoot(argv);
  const outAt = argv.indexOf('--out');
  const outDir = outAt === -1 ? DEFAULT_OUT : path.resolve(argv[outAt + 1] ?? '');
  const extra = JSON.parse(readFileSync(EXTRA_NAMES_FILE, 'utf8'));

  const milestones = JSON.parse(readFileSync(MILESTONES_FILE, 'utf8'));
  const data = cut(loadSaved(root), extra, milestones);
  const written = write(outDir, data);

  const kb = (bytes) => `${Math.round(bytes / 1000)} kB`;
  for (const [name, count] of [
    ...data.diaries.map((page) => [diaryFile(page.title), `${page.content.length} characters`]),
    ['optimal-quest-guide.wiki.txt', `${data.guide.content.length} characters`],
    ['recommended-quests.wiki.txt', `${data.unlocks.content.length} characters`],
    ['combat-achievements.wiki.txt', `${data.caPage.content.length} characters`],
    ['globals.json', `${Object.keys(data.globals).length} keys`],
    ['ca-rows.json', `${data.caRows.length} rows`],
    ['ca-completion.json', `${Object.keys(JSON.parse(data.completion.content)).length} tasks`],
    ['quest-rows.json', `${data.questRows.length} rows`],
    ['quest-list.html', `${data.questListRows} rows`],
    ['quest-enum.json', `${data.questEnum.names.length} names`],
    ['milestone-leads.json', `${data.leads.pages.length} pages, ${data.leads.redirects.length} redirects`],
    ['unlockable-content.wiki.txt', `${data.unlockable.length} characters`],
    ['sections.json', `${Object.keys(data.sections).length} banks`],
    ['README.md', 'written'],
  ]) {
    console.log(`${name.padEnd(42)} ${count}, ${kb(written.sizeOf(name))}`);
  }
  console.log(`${written.files} files, ${megabytes(written.bytes)} → ${outDir}`);
}

// Only when run as a script: the tests import what is exported above without cutting anything.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
