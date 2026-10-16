// The Achievement Diary pages (stage 3b part 1 plan 5.3, D7, D15, D28): one page of the wiki per
// area, read as the requirements, the task count and the rewards of each of its four tiers.
//
// A page writes each tier twice. Under ==Overview== a <tabber> holds one tab per tier ("Easy=" …
// "Elite="), each with the template {{DiarySkillStats}} (the levels, "Combat" and "Quest", the
// quest points; "Total" is the sum of the levels and no requirement; "<Skill>Notes = {{boostable|n}}"
// marks a level that cannot be boosted), a table "Quest requirements" of one quest a row and a
// table "Additional requirements" of one line a row. Under ==<Tier>== a table holds the tier's
// tasks (data-diary-tier="<Tier>"), each with the levels it needs, and ===Rewards=== the tier's
// rewards as bullets. The requirements of a tier are those of its tab; its task table says only
// how many tasks it has and which of its levels a task names.
//
// A quest row is read by its link ("[[Recipe for Disaster/Freeing King Awowogei]] subquest" is
// that subquest, by the game's name; its row id "Recipe for Disaster/King Awowogei" is never
// read), an additional line through the grammar of requirement lines (wikiReq.js), and a line of
// "the ability to …" is soft. What no reading knows stays manual, which only the user can answer.
// A number the page writes as {{Globals|<key>}} comes from the globals given (globals.js).

import { wikiTables } from '../bosses/wikiTable.js';
import { isSoftLine, linesReq } from '../requirements/wikiReq.js';
import { findTemplates, plainText, stripInert, topLevel } from '../setup/wikitext.js';
import { SKILLS } from '../skills.js';
import { cellNumber } from './globals.js';
import { questNamer } from './quests.js';

// The twelve pages, in the order of the Account Data Exporter's regions (fetch-3b.mjs, R1).
export const DIARY_PAGES = Object.freeze([
  'Ardougne Diary', 'Desert Diary', 'Falador Diary', 'Fremennik Diary', 'Kandarin Diary', 'Karamja Diary', 'Kourend & Kebos Diary',
  'Lumbridge & Draynor Diary', 'Morytania Diary', 'Varrock Diary', 'Western Provinces Diary', 'Wilderness Diary',
]);
export const DIARY_TIERS = Object.freeze(['easy', 'medium', 'hard', 'elite']);

const MAX_SKILL_LEVEL = 99;
const MIN_COMBAT_LEVEL = 3;
const MAX_COMBAT_LEVEL = 126;
const MAX_QUEST_POINTS = 1000;
// The skills by the names the template writes them with ("Hitpoints", "Runecraft").
const SKILL_BY_NAME = new Map(SKILLS.map(({ key, name }) => [name.toLowerCase(), key]));
// The parameters of DiarySkillStats that are no requirement: how the template is drawn, and the
// sum of the levels.
const DRAWING = new Set(['maxrefs', 'boostable', 'selectable', 'margin', 'total']);
// The quest row that asks for every quest: "[[Quests/List|All quests]]".
const ALL_QUESTS = /^quests(?:\/list)?$/i;
// A line of a tabber that separates its tabs, and the label a tab begins with ("Easy=").
const TAB_LINE = /^[ \t]*\|-\|[ \t]*$/m;
const TAB_LABEL = /^\s*([A-Za-z]+)\s*=/;
const HEADING = /^(={2,6})[ \t]*(.+?)[ \t]*\1[ \t]*$/gm;
const BULLET = /^([*#]+)[ \t]*(.*)$/;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);
const isWithin = (number, low, high) => Number.isInteger(number) && number >= low && number <= high;

// A link target as a page title: no fragment, '_' a space, the first letter upper case (as
// quests.js writes the links of a quest's items).
function titleOf(target) {
  const plain = String(target).split('#')[0].replace(/[_\s]+/g, ' ').trim();
  return plain === '' ? '' : plain[0].toUpperCase() + plain.slice(1);
}

// The headings of a text: [{ level, title, start, end }], end where the heading's line ends.
function headingsOf(text) {
  return [...text.matchAll(HEADING)].map((match) => ({
    level: match[1].length, title: plainText(match[2]), start: match.index, end: match.index + match[0].length,
  }));
}

// The text under the first heading of that level and title, up to the next heading of the same
// level or a higher one; null without such a heading.
function sectionOf(text, level, title, headings = headingsOf(text)) {
  const at = headings.findIndex((heading) => heading.level === level && heading.title.toLowerCase() === title.toLowerCase());
  if (at === -1) return null;
  const next = headings.slice(at + 1).find((heading) => heading.level <= level);
  return text.slice(headings[at].end, next ? next.start : text.length);
}

// The tabs of the first <tabber> of a text, by the lower-case label each begins with.
function tabsOf(text) {
  const open = text.search(/<tabber\b[^>]*>/i);
  const close = open === -1 ? -1 : text.indexOf('</tabber>', open);
  if (close === -1) return new Map();
  const content = text.slice(text.indexOf('>', open) + 1, close);
  const tabs = new Map();
  for (const chunk of content.split(TAB_LINE)) {
    const label = TAB_LABEL.exec(chunk);
    if (label && !tabs.has(label[1].toLowerCase())) tabs.set(label[1].toLowerCase(), chunk.slice(label[0].length));
  }
  return tabs;
}

// Every wiki table of a text as its own text, nested ones included, inner ones first: a table is
// the lines from its "{|" to the "|}" that closes it.
function tablesOf(text) {
  const tables = [];
  const open = [];
  let at = 0;
  for (const line of text.split('\n')) {
    if (/^\s*\{\|/.test(line)) open.push(at);
    else if (/^\s*\|\}/.test(line) && open.length > 0) tables.push(text.slice(open.pop(), at + line.length));
    at += line.length + 1;
  }
  return tables;
}

// The first cell of each row of the small table whose heading is `heading` ("Quest requirements"),
// [] without such a table.
function headedCells(text, heading) {
  for (const source of tablesOf(text)) {
    const [table] = wikiTables(source);
    if (table && plainText(table.headers[0] ?? '').toLowerCase() === heading.toLowerCase()) {
      return table.rows.map((row) => row[0] ?? '').filter(isText);
    }
  }
  return [];
}

// The value of a {{boostable|y}} or {{boostable|n}} in a level's notes: true, false, or undefined
// where they say nothing of it (a footnote, or no notes).
function boostableOf(notes) {
  const [template] = findTemplates(stripInert(typeof notes === 'string' ? notes : ''), 'boostable');
  const said = String(template?.positional[0] ?? '').trim().toLowerCase();
  return said.startsWith('y') ? true : said.startsWith('n') ? false : undefined;
}

// The parameters of DiarySkillStats → { leaves, skills: [{ skill, level }] }, in the order the
// page writes them: each level, Combat, Quest. A value that is no number is a problem; one written
// as a global the caller does not give is a quest-point leaf without a number.
function statsLeaves(named, globals, problem) {
  const leaves = [];
  const skills = [];
  for (const [name, written] of Object.entries(named)) {
    const lower = name.toLowerCase();
    if (DRAWING.has(lower) || lower.endsWith('notes')) continue;
    const { value, key } = cellNumber(written, globals);
    if (lower === 'combat') {
      if (isWithin(value, MIN_COMBAT_LEVEL, MAX_COMBAT_LEVEL)) leaves.push({ t: 'combat', level: value });
      else problem(`the combat level "${written}" is not read`);
    } else if (lower === 'quest') {
      if (isWithin(value, 1, MAX_QUEST_POINTS)) {
        leaves.push({ t: 'qp', points: value });
      } else {
        leaves.push({ t: 'qp', points: null });
        problem(key === null ? `the quest points "${written}" are not read` : `the quest points are {{Globals|${key}}}, which no global given answers`);
      }
    } else if (SKILL_BY_NAME.has(lower)) {
      const skill = SKILL_BY_NAME.get(lower);
      if (!isWithin(value, 1, MAX_SKILL_LEVEL)) {
        problem(`the level "${written}" of ${name} is not read`);
        leaves.push({ t: 'manual', text: `${capital(skill)} ${plainText(written)}`.trim() });
        continue;
      }
      const boostable = boostableOf(named[`${name}Notes`]);
      leaves.push(boostable === undefined ? { t: 'skill', skill, level: value } : { t: 'skill', skill, level: value, boostable });
      skills.push({ skill, level: value });
    } else {
      problem(`DiarySkillStats has the parameter "${name}", which is not read`);
    }
  }
  return { leaves, skills };
}

// A row of "Quest requirements" → its requirements. The row "[[Quests/List|All quests]]" asks for
// every quest point, the global "quest points"; without it the row is manual.
function questRowReqs(cell, context) {
  const links = topLevel(stripInert(cell)).filter((piece) => piece.kind === 'link');
  if (links.length === 1 && ALL_QUESTS.test(titleOf(links[0].target))) {
    const { value } = cellNumber('{{Globals|quest points}}', context.globals);
    if (isWithin(value, 1, MAX_QUEST_POINTS)) return [{ t: 'qp', points: value }];
  }
  return linesReq(cell, context.lines);
}

// The tier's task table under ==<Tier>==: the table marked data-diary-tier="<Tier>". →
// { tasks, levels: Map<skill key, highest level a task names> } or null without the table.
function taskTableOf(section, tier) {
  if (section === null) return null;
  const marked = new RegExp(`data-diary-tier\\s*=\\s*"?${tier}"?(?![a-z])`, 'i');
  const source = tablesOf(section).find((table) => marked.test(table.slice(0, table.indexOf('\n') + 1 || table.length)));
  if (source === undefined) return null;
  const [table] = wikiTables(source);
  const levels = new Map();
  for (const template of findTemplates(source, 'SCP')) {
    const skill = SKILL_BY_NAME.get(String(template.positional[0] ?? '').trim().toLowerCase());
    // "29-42" (varies per food) names at most 42; "70+" names 70.
    const numbers = (String(template.positional[1] ?? '').match(/\d+/g) ?? []).map(Number);
    if (skill === undefined || numbers.length === 0) continue;
    levels.set(skill, Math.max(levels.get(skill) ?? 0, ...numbers));
  }
  const tasks = (table?.rows ?? []).filter((row) => row.some(isText)).length;
  return { tasks, levels };
}

// A footnote, alone or around its text: none of a reward's words (the review of stage 3b part 1,
// finding 12: "(after tax)Only one noted stack …").
const REFERENCE = /<ref\b[^<>]*\/>|<ref\b[^<>]*>[\s\S]*?<\/ref\s*>/gi;
// The templates a reward works a price out with, which the app does not expand: their clause goes
// with them ("…, resellable on the Grand Exchange for a profit of {{NoCoins|…}} coins (after tax)").
const PRICE_TEMPLATE = /\{\{\s*(?:NoCoins|Coins|GEP|GEPT|GEPrice|GETotal|#expr|#var|#vardefine)\s*[|:}]/i;

// The end of the template that starts at `at` (its closing braces), or the text's end.
function templateEnd(text, at) {
  let depth = 0;
  for (let i = at; i < text.length - 1; i += 1) {
    if (text[i] === '{' && text[i + 1] === '{') {
      depth += 1;
      i += 1;
    } else if (text[i] === '}' && text[i + 1] === '}') {
      depth -= 1;
      i += 1;
      if (depth === 0) return i + 1;
    }
  }
  return text.length;
}

// A reward's wikitext without the clauses that hold a price the app does not work out: from the
// comma before such a template (or the template itself) to the comma after it, or the end.
function withoutPrices(source) {
  let text = source;
  for (let at = text.search(PRICE_TEMPLATE); at !== -1; at = text.search(PRICE_TEMPLATE)) {
    const comma = text.lastIndexOf(',', at);
    const after = text.indexOf(',', templateEnd(text, at));
    const end = after === -1 ? text.length : after;
    text = `${text.slice(0, comma === -1 ? at : comma)}${text.slice(end)}`;
  }
  return text;
}

// The links of a reward's wikitext, as page titles.
function rewardLinks(source) {
  const links = [];
  for (const piece of topLevel(source)) {
    const title = piece.kind === 'link' && !/^category\s*:/i.test(piece.target) ? titleOf(piece.target)
      : piece.kind === 'template' && /^plinkt?$/i.test(piece.name) ? titleOf(piece.positional[0] ?? '')
        : '';
    if (title !== '' && !links.includes(title)) links.push(title);
  }
  return links;
}

// The bullets of ===Rewards=== under ==<Tier>==: [{ text, links, depth, head? }], depth the count of
// bullet marks; null without the section. A footnote and a clause with a price the app does not
// work out are left out; a bullet that ends in a colon ("[[Explorer's ring 1]]:") takes the bullets
// below it into its own text, joined by semicolons, with their links, and keeps its own words as
// `head` ("Explorer's ring 1"), by which a list of rewards names it (finding 12).
function rewardsOf(section) {
  const rewards = section === null ? null : sectionOf(section, 3, 'Rewards');
  if (rewards === null) return null;
  const bullets = rewards.split('\n').flatMap((line) => {
    const bullet = BULLET.exec(line);
    if (bullet === null) return [];
    const source = withoutPrices(bullet[2].replace(REFERENCE, ''));
    const text = plainText(source).replace(/\s+([,.;:])/g, '$1').trim();
    return text === '' ? [] : [{ text, links: rewardLinks(source), depth: bullet[1].length }];
  });
  const joined = [];
  for (let i = 0; i < bullets.length; i += 1) {
    const bullet = bullets[i];
    if (!bullet.text.endsWith(':')) {
      joined.push(bullet);
      continue;
    }
    const below = [];
    while (i + 1 < bullets.length && bullets[i + 1].depth > bullet.depth) below.push(bullets[(i += 1)]);
    if (below.length === 0) {
      joined.push({ ...bullet, text: bullet.text.slice(0, -1).trim() });
      continue;
    }
    const text = `${bullet.text} ${below.map((each) => each.text).join('; ')}`.replace(/:;/g, ':');
    joined.push({ text, links: [...new Set([...bullet.links, ...below.flatMap((each) => each.links)])], depth: bullet.depth, head: bullet.text.slice(0, -1).trim() });
  }
  return joined;
}

// Two leaves are one when they ask for the same: "All quests" and `Quest = {{Globals|quest
// points}}` on the same tier.
function once(leaves) {
  const seen = new Set();
  return leaves.filter((leaf) => {
    const key = JSON.stringify(leaf);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// One tier: its tab of the overview and its section. → DiaryTier, or null where its tab has no
// DiarySkillStats.
function readTier(tier, tab, section, context, problem) {
  const [stats] = findTemplates(tab, 'DiarySkillStats');
  if (stats === undefined) {
    problem(`${tier}: the tab has no DiarySkillStats`);
    return null;
  }
  const { leaves, skills } = statsLeaves(stats.named, context.globals, (text) => problem(`${tier}: ${text}`));
  const hard = [...leaves];
  const soft = [];
  for (const cell of headedCells(tab, 'Quest requirements')) hard.push(...questRowReqs(cell, context));
  for (const cell of headedCells(tab, 'Additional requirements')) (isSoftLine(cell) ? soft : hard).push(...linesReq(cell, context.lines));

  const table = taskTableOf(section, capital(tier));
  if (table === null) problem(`${tier}: the section ==${capital(tier)}== has no task table`);
  const rewards = rewardsOf(section);
  if (rewards === null) problem(`${tier}: the section ==${capital(tier)}== has no rewards`);
  return {
    requires: { t: 'all', of: once(hard) },
    soft: soft.length > 0 ? { t: 'all', of: once(soft) } : null,
    // A level is the wiki's for a quest or another requirement of the tier when no task of the
    // tier names it at that level. Without the task table nothing is known of that.
    forQuest: table === null ? [] : skills.filter(({ skill, level }) => level > (table.levels.get(skill) ?? 0)).map(({ skill }) => skill),
    tasks: table === null ? null : table.tasks,
    rewards: rewards ?? [],
  };
}

// title: the page's title ("Kourend & Kebos Diary", one of DIARY_PAGES). wikitext: the page.
// quests: the QuestEntry list of readQuestRows(), which names the quests the page links (D28);
// without it no link is read as a quest. bossKeys: boss-keys.json, for the "Defeat [[Boss]]"
// lines. globals: { [key]: number|null }, the wiki's {{Globals}} (the quest points of
// `Quest = {{Globals|quest points}}`).
// → { area: DiaryArea|null, problems: [string] }. DiaryArea { area, page, tiers: { easy, medium,
// hard, elite: DiaryTier } }: area the title without " Diary", as the exporter names it.
// DiaryTier { requires, soft, forQuest, tasks, rewards }: plan 5.3. A page without the overview,
// without one of its four tabs, or with a tab without DiarySkillStats gives no area.
export function readDiaryPage(title, wikitext, { quests = null, bossKeys = null, globals = null } = {}) {
  if (!isText(title) || !/ Diary$/.test(title.trim())) return { area: null, problems: [`"${title}" is no title of a diary page`] };
  const page = title.trim();
  if (typeof wikitext !== 'string') return { area: null, problems: [`"${page}": the page is no text`] };
  const problems = [];
  const problem = (text) => problems.push(`"${page}": ${text}`);

  const text = stripInert(wikitext);
  const headings = headingsOf(text);
  const overview = sectionOf(text, 2, 'Overview', headings);
  if (overview === null) return { area: null, problems: [`"${page}": the page has no overview`] };
  const tabs = tabsOf(overview);
  const lacking = DIARY_TIERS.filter((tier) => !tabs.has(tier));
  if (lacking.length > 0) return { area: null, problems: [`"${page}": the overview has no tab ${lacking.map(capital).join(', ')}`] };

  if (!Array.isArray(quests)) problem('no quests were given, so no link is read as a quest');
  const questName = Array.isArray(quests) ? questNamer(quests) : () => null;
  const context = { globals, lines: { bossKeys, questName } };
  const tiers = {};
  for (const tier of DIARY_TIERS) {
    const read = readTier(tier, tabs.get(tier), sectionOf(text, 2, capital(tier), headings), context, problem);
    if (read === null) return { area: null, problems };
    tiers[tier] = read;
  }
  return { area: { area: page.replace(/ Diary$/, ''), page, tiers }, problems };
}
