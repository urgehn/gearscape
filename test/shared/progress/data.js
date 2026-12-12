// Test data of progress (stage 3b part 1): reads the fixtures under test/fixtures/progress (cut
// from saved wiki data by scripts/fixtures/cut-progress-fixtures.mjs) and hands them out frozen:
// the four diary pages, the Optimal quest guide and its notable unlocks, the Combat Achievements
// page, every page as { title, revid, timestamp, content }; the wiki's globals those pages write as
// {{Globals|<key>}}; the raw rows of the combat_achievement
// and quest buckets; the quest list's HTML; the names of RuneLite's Quest enum; the lead sections
// of the milestone pages; the saved page "Unlockable content"; and the invented progress of the
// four synthetic banks (sections.json). Every value is built on first use and only once.
//
// The file stays importable under plain Node: fixtures are read with readFileSync, and nothing
// here imports a JSON file or vitest.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/progress');

// The four diary pages of the fixtures, in the order of the cutter.
export const DIARY_FIXTURES = Object.freeze(['Western Provinces Diary', 'Morytania Diary', 'Lumbridge & Draynor Diary', 'Kourend & Kebos Diary']);
// The eight synthetic banks of test/fixtures/setup/banks.json.
export const PROGRESS_BANKS = Object.freeze(['early', 'mid', 'late', 'edge', 'void', 'sets', 'skiller', 'skiller-low']);
// A page file's first line: "<!-- <title> rev <revid> <timestamp> -->".
const HEADER = /^<!-- (.+) rev (\d+) (\S+) -->$/;

const built = new Map();

function once(key, build) {
  if (!built.has(key)) built.set(key, build());
  return built.get(key);
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

const text = (file) => readFileSync(path.join(DIR, file), 'utf8');
const json = (file) => once(file, () => deepFreeze(JSON.parse(text(file))));

// A page file of the fixtures as { title, revid, timestamp, content }: the first line names the
// page, the rest is its wikitext.
function pageFile(file) {
  return once(file, () => {
    const content = text(file);
    const end = content.indexOf('\n');
    const header = HEADER.exec(content.slice(0, end));
    if (!header) throw new Error(`${file}: the first line is no "<!-- <title> rev <revid> <timestamp> -->" line`);
    return deepFreeze({ title: header[1], revid: Number(header[2]), timestamp: header[3], content: content.slice(end + 1) });
  });
}

// The file of a page by its title, as the cutter names it (pageSlug of cut-setup-fixtures.mjs).
const slug = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-');

// → the diary page of that title (one of DIARY_FIXTURES).
export function diaryPage(title) {
  if (!DIARY_FIXTURES.includes(title)) throw new Error(`the progress fixtures hold no diary page "${title}"; they hold ${DIARY_FIXTURES.join(', ')}`);
  return pageFile(`diaries/${slug(title)}.wiki.txt`);
}
export const guidePage = () => pageFile('optimal-quest-guide.wiki.txt');
export const unlocksPage = () => pageFile('recommended-quests.wiki.txt');
export const caPage = () => pageFile('combat-achievements.wiki.txt');
// The wiki's globals the pages write as {{Globals|<key>}}, as R4 expanded them: { [key]: number }.
export const globals = () => json('globals.json');
// The wiki's completion figures of the Combat Achievement tasks: the page
// "Module:Combat Achievements/completion.json", its content the JSON text { "<task id>": percent }.
export const caCompletion = () => json('ca-completion.json');
// The combat_achievement bucket, whole: 655 raw rows.
export const caRows = () => json('ca-rows.json');
// The raw rows of the quest bucket the fixtures keep (the closure of the README), every field.
export const questRows = () => json('quest-rows.json');
// The quest list as the wiki renders it, cut to its three tables of quests.
export const questListHtml = () => once('quest-list.html', () => text('quest-list.html'));
// { commit, file, names }: the display names of RuneLite's Quest enum, in its order.
export const questEnum = () => json('quest-enum.json');
// The page "Unlockable content", whole, as Getting there saved it (no revision data).
export const unlockableContent = () => once('unlockable-content.wiki.txt', () => text('unlockable-content.wiki.txt'));

// → Map<title, { title, revid, timestamp, content }>: the lead sections of the milestone pages,
// a page also under each title the wiki led to it from.
export function milestoneLeads() {
  return once('milestone-leads', () => {
    const { pages, redirects } = json('milestone-leads.json');
    const byTitle = new Map(pages.map((page) => [page.title, page]));
    for (const { from, to } of redirects) byTitle.set(from, byTitle.get(to));
    return byTitle;
  });
}

// A quest list written for a test in the page's own markup (Quests/List as the wiki renders it):
// the two tables of quests with their columns "#", "Name" and the quest points (whose heading is
// an icon), and the table of miniquests without points. quests: [[page, points]], the first half
// free-to-play; mini: [page], or null to leave that table out. The names are the test's.
export function questListMarkup(quests, mini = ['Test Miniquest']) {
  const row = (page, cells) => `<tr data-rowid="${page}">\n${cells.map((cell) => `<td>${cell}</td>`).join('\n')}\n</tr>`;
  const table = (heading, id, header, rows) => `<div class="mw-heading mw-heading2"><h2 id="${id}">${heading}</h2></div>\n`
    + `<table class="wikitable lighttable sortable">\n<tbody><tr>\n${header.map((cell) => `<th>${cell}</th>`).join('\n')}\n</tr>\n${rows.join('\n')}\n</tbody></table>`;
  const points = '<span class="scp" data-skill="Quest points"><img alt="Quest points" src="/images/Quest_point_icon.png" /></span>';
  const half = Math.floor(quests.length / 2);
  const rowsOf = (part, from) => part.map(([page, qp], i) => row(page, [String(from + i + 1), `<a href="/w/x" title="${page}">${page}</a>`, String(qp)]));
  return [
    table('Free-to-play quests', 'Free-to-play_quests', ['#', 'Name', points], rowsOf(quests.slice(0, half), 0)),
    table("Members' quests", "Members'_quests", ['#', 'Name', points], rowsOf(quests.slice(half), half)),
    ...(mini === null ? [] : [table('Miniquests', 'Miniquests', ['Name', 'Length'], mini.map((page) => row(page, [`<a href="/w/x" title="${page}">${page}</a>`, 'Short'])))]),
  ].join('\n');
}

// → the invented progress of a synthetic bank: { diaries: { [area]: { easy, medium, hard, elite } },
// caDone: { [tier]: [task id] }, openQuests: [quest name] }.
export function progressSections(bank) {
  const sections = json('sections.json');
  if (!Object.hasOwn(sections, bank)) throw new Error(`sections.json has no bank "${bank}"; it has ${Object.keys(sections).join(', ')}`);
  return sections[bank];
}
