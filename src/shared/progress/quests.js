// The quests (stage 3b part 1 plan 5.3, D7, D9, D28): the rows of the wiki's quest bucket as
// QuestEntry, the wiki's rendered quest list as the points, the members flag and the place of
// each quest, and the points by quest from which an account's total is summed (questPointsOf).
//
// A quest is named as the game names it, since the Account Data Exporter names quests by
// RuneLite's Quest enum: the row of quest-names.json for its page, else the page itself; never a
// guess. Its key is questKey() of that name, the one identity the progress catalogue knows.
//
// The bucket writes requirements as wikitext in which the icon of a level is already rendered as
// HTML (<span class="scp" data-skill="Magic" data-level="75">…</span>), with the wiki's flags
// behind it as <sup> notes ("not boostable", "required to start"). A line that starts with such a
// span is read here; every other line goes through the grammar of requirement lines (wikiReq.js).
// The quests a quest needs stand one bullet level below "Completion of the following quests:";
// the levels below them repeat those quests' own prerequisites and are not read, so a tree never
// holds a quest twice. A line of "the ability to …" is soft. What no reading knows stays manual.

import { questKey, sameQuest } from '../requirements/evaluate.js';
import { isSoftLine, lineReq } from '../requirements/wikiReq.js';
import { plainText, stripInert, topLevel } from '../setup/wikitext.js';
import { SKILL_KEYS } from '../skills.js';

const MAX_SKILL_LEVEL = 99;
const MIN_COMBAT_LEVEL = 3;
const MAX_COMBAT_LEVEL = 126;
const MAX_QUEST_POINTS = 1000;

const SPAN = /<span class="scp"([^>]*)>([\s\S]*?)<\/span>/gi;
const SPAN_AT_START = /^<span class="scp"([^>]*)>([\s\S]*?)<\/span>/i;
const SUP = /<sup\b[^>]*>[\s\S]*?<\/sup>/gi;
// What the wiki leaves of a footnote in a bucket's text: '"`UNIQ--ref-00000058-QINU`"'.
const STRIP_MARKER = /\u007f?'"`UNIQ--[\w-]*?-QINU`"'\u007f?/g;
const FILE_LINK = /\[\[\s*(?:file|image)\s*:[^\]]*\]\]/gi;
const TO_START = 'This quest cannot be started without this requirement';
const BOOSTABLE = 'This requirement is boostable';
const NOT_BOOSTABLE = 'This requirement is not boostable';
const BULLET_LINE = /^([*#:]*)[ \t]*(.*)$/;
// "Completion of the following quests:", "Must have completed the following quests:", "Completion
// (or partial completion where stated) of the following quests:", and the line within such a
// list that names the quests its quests need ("The above quests all require the following
// quests to be completed:").
const QUEST_LIST_HEAD = /\bfollowing quests?\b.*:$/i;
const NONE = /^none\b/i;
// A note ("Note: The following skill levels …", "You do not need to have an Attack level of 20 …"):
// no requirement.
const NOTE = /^(?:note\s*:|you do not need\b)/i;
// Words behind a level that offer another way: "'''or''' the gas mask from Plague City", ", unless
// travelling with a charter ship …", "- bypassable".
const OTHER_WAY = /^(?:[\s,'-]*(?:or|unless)\b|.*\bbypass)/i;
// The number in front of an item link: "8 [[oak plank]]s", "At least 12 [[nail]]s", "1,000 [[coins]]".
const NEED = /(\d{1,3}(?:,\d{3})+|\d+)\s*$/;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const attribute = (attributes, name) => new RegExp(`\\b${name}="([^"]*)"`, 'i').exec(attributes)?.[1] ?? null;

// A wiki page as a key: no fragment, '_' a space, single spaces, case not counted.
const pageKey = (title) => String(title).split('#')[0].replace(/[_\s]+/g, ' ').trim().toLowerCase();
// A link target as a page title: no fragment, '_' a space, the first letter upper case.
function titleOf(target) {
  const plain = String(target).split('#')[0].replace(/[_\s]+/g, ' ').trim();
  return plain === '' ? '' : plain[0].toUpperCase() + plain.slice(1);
}

// quest-names.json's rows by the key of their page: { game, parent }.
function gameNames(names) {
  const rows = Array.isArray(names?.rows) ? names.rows : Array.isArray(names) ? names : [];
  return new Map(rows.filter((row) => isText(row?.page) && isText(row?.game))
    .map((row) => [pageKey(row.page), { game: row.game, parent: isText(row.parent) ? row.parent : null }]));
}

// A span of a level as the words it shows: "Magic 75"; without a level as a number, what it holds
// without its icon ("[[Children of the Sun]]").
function spanWords(attributes, inner) {
  const level = attribute(attributes, 'data-level');
  if (/^\d+$/.test(level ?? '')) return `${attribute(attributes, 'data-skill') ?? ''} ${level}`;
  return inner.replace(FILE_LINK, '');
}

// A floor as the wiki renders it: the British count with its ordinal ("2<sup>nd</sup> floor"), a
// note of the convention, and the American count behind. The British count stays.
const FLOOR_HELP = /<sup class="floornumber-help[^"]*">[\s\S]*?<\/sup>/gi;
const FLOOR_US = /<span class="floornumber-us[^"]*">[\s\S]*?<\/span>/gi;
const FLOOR_ORDINAL = /<sup class="floornumber-ordinal-suffix">([\s\S]*?)<\/sup>/gi;

// The text of a bucket's line without its notes and footnote markers.
const cleaned = (source) => String(source)
  .replace(FLOOR_HELP, '').replace(FLOOR_US, '').replace(FLOOR_ORDINAL, '$1')
  .replace(SUP, '').replace(STRIP_MARKER, '');
// Plain text without the space a removed note leaves in front of a comma or a full stop.
const tidied = (words) => words.replace(/\s+([,.;:!?])/g, '$1');
// … as the words a reader sees.
const wordsOf = (source) => tidied(plainText(cleaned(source).replace(SPAN, (_, attributes, inner) => spanWords(attributes, inner))));
// … as wikitext the grammar reads: a span of a level as {{SCP|Skill|N}}, another as what it holds.
function asWikitext(source) {
  return cleaned(source).replace(SPAN, (_, attributes, inner) => {
    const level = attribute(attributes, 'data-level');
    return /^\d+$/.test(level ?? '') ? `{{SCP|${attribute(attributes, 'data-skill') ?? ''}|${level}}}` : inner.replace(FILE_LINK, '');
  });
}

// A field's text cut into lines: [{ depth, source }], depth the count of bullet marks (0 for a
// line without), source the line without them. Comments are gone.
function linesOf(text) {
  return stripInert(String(text ?? '')).split('\n').flatMap((line) => {
    const [, marks, source] = BULLET_LINE.exec(line);
    return source.trim() === '' ? [] : [{ depth: marks.replace(/:/g, '').length, source }];
  });
}

// The leaf of the span a line starts with, or null where its skill or level is none the app reads.
function spanLeaf(attributes, boostable) {
  const name = (attribute(attributes, 'data-skill') ?? '').trim();
  const written = attribute(attributes, 'data-level') ?? '';
  const level = /^\d+$/.test(written) ? Number(written) : null;
  const key = name.toLowerCase();
  const within = (low, high) => level !== null && level >= low && level <= high;
  if (key === 'quest points') return within(1, MAX_QUEST_POINTS) ? { t: 'qp', points: level } : null;
  if (key === 'combat level') return within(MIN_COMBAT_LEVEL, MAX_COMBAT_LEVEL) ? { t: 'combat', level } : null;
  if (!SKILL_KEYS.includes(key) || !within(1, MAX_SKILL_LEVEL)) return null;
  return boostable === undefined ? { t: 'skill', skill: key, level } : { t: 'skill', skill: key, level, boostable };
}

const hasQuest = (req) => req?.t === 'quest' || (Array.isArray(req?.of) && req.of.some(hasQuest));

// One line of a quest's requirements → { kind, req, toStart }. kind: 'head' (a list of quests
// follows), 'quiet' (a heading, a note, "None": no requirement), 'soft', or 'req'.
function readLine(source, { bossKeys, questName, problem }) {
  const toStart = source.includes(TO_START);
  const boostable = source.includes(NOT_BOOSTABLE) ? false : source.includes(BOOSTABLE) ? true : undefined;
  const text = cleaned(source).trim();
  const words = wordsOf(text);
  if (words === '' || NONE.test(words) || NOTE.test(words) || (text.startsWith("'''") && words.endsWith(':'))) return { kind: 'quiet', toStart };
  if (QUEST_LIST_HEAD.test(words)) return { kind: 'head', toStart };
  if (isSoftLine(text)) return { kind: 'soft', req: { t: 'manual', text: words }, toStart };

  const span = SPAN_AT_START.exec(text);
  if (span && attribute(span[1], 'data-level') !== null) {
    const leaf = spanLeaf(span[1], boostable);
    if (leaf === null) {
      problem(`the level "${attribute(span[1], 'data-level')}" of ${attribute(span[1], 'data-skill') ?? 'a span'} is not read`);
      return { kind: 'req', req: { t: 'manual', text: words }, toStart };
    }
    const rest = plainText(text.slice(span[0].length).replace(SPAN, (_, attributes, inner) => spanWords(attributes, inner)));
    return { kind: 'req', req: OTHER_WAY.test(rest) ? { t: 'any', of: [leaf, { t: 'manual', text: words }] } : leaf, toStart };
  }
  return { kind: 'req', req: lineReq(topLevel(asWikitext(text)), { bossKeys, questName }), toStart };
}

// A quest's requirements → { requires, soft, toStart }. Each line is read where it stands: at the
// top, as one of the quests of a list of quests, or below a line the grammar reads as manual
// ("Access to [[Keldagrim]]" over "[[The Giant Dwarf]] started"), which it explains: such a line
// is met by what it says, or by what the lines below it ask, whichever holds. Below a quest, a
// level or a soft line nothing is read. toStart: the places in requires.of of the lines the wiki
// marks "required to start".
function readRequirements(text, context) {
  const entries = [];
  const soft = [];
  const stack = [];
  for (const { depth, source } of linesOf(text)) {
    while (stack.length > 0 && stack.at(-1).depth >= depth) stack.pop();
    const parent = stack.at(-1) ?? null;
    // What the line is to its parent: read at the top, one of a list of quests, the explanation
    // of a manual line, or nothing.
    const role = parent === null ? 'top' : parent.below;
    const startsList = parent?.startsList === true;
    if (role === 'none') {
      stack.push({ depth, below: 'none' });
      continue;
    }
    const line = readLine(source, context);
    if (line.kind === 'quiet') {
      stack.push({ depth, below: role, startsList });
    } else if (line.kind === 'head') {
      // A list of quests within a list of quests names the quests of those quests.
      stack.push({ depth, below: role === 'top' ? 'list' : 'none', startsList: line.toStart });
    } else if (role === 'explain') {
      if (line.kind === 'req') parent.entry.below.push(line.req);
      stack.push({ depth, below: 'none' });
    } else if (line.kind === 'soft') {
      soft.push(line.req);
      stack.push({ depth, below: 'none' });
    } else {
      const entry = { req: line.req, toStart: line.toStart || startsList, below: [] };
      entries.push(entry);
      stack.push({ depth, below: line.req.t === 'manual' ? 'explain' : 'none', entry });
    }
  }
  const of = entries.map(({ req, below }) => {
    if (below.length === 0) return req;
    return { t: 'any', of: [req, below.length === 1 ? below[0] : { t: 'all', of: below }] };
  });
  return {
    requires: { t: 'all', of },
    soft: soft.length > 0 ? { t: 'all', of: soft } : null,
    toStart: entries.flatMap((entry, i) => (entry.toStart ? [i] : [])),
  };
}

// The links of a line as page titles, without pictures and categories.
const linksOf = (pieces) => pieces.filter((piece) => piece.kind === 'link' && !/^category\s*:/i.test(piece.target))
  .map((piece) => ({ piece, title: titleOf(piece.target) }))
  .filter(({ title }) => title !== '');

// The lines of a field that are no "None": [{ depth, text, pieces }].
function fieldLines(text) {
  return linesOf(text).flatMap(({ depth, source }) => {
    const wikitext = cleaned(source).replace(SPAN, (_, attributes, inner) => spanWords(attributes, inner));
    const words = tidied(plainText(wikitext));
    return words === '' || /^none\.?$/i.test(words) ? [] : [{ depth, text: words, pieces: topLevel(wikitext) }];
  });
}

// items_required → [{ text, links: [{ title, need }], depth }]: a link's need is the whole number
// right in front of it, else 1. Whether a link names an item is the item index's to say.
function itemsOf(text) {
  return fieldLines(text).map(({ depth, text: words, pieces }) => ({
    text: words,
    links: linksOf(pieces).map(({ piece, title }) => {
      const before = pieces[pieces.indexOf(piece) - 1];
      const need = before?.kind === 'text' ? NEED.exec(before.source.replace(/'{2,}/g, '')) : null;
      return { title, need: need ? Number(need[1].replace(/,/g, '')) : 1 };
    }),
    depth,
  }));
}

// enemies_to_defeat → [{ text, link }]: link the first page the line links, else null.
const enemiesOf = (text) => fieldLines(text).map(({ text: words, pieces }) => ({ text: words, link: linksOf(pieces)[0]?.title ?? null }));

// A field as plain text, its lines one after another; null where it says nothing.
function plainOf(text) {
  const words = fieldLines(text).map((line) => line.text).join(' ');
  return words === '' ? null : words;
}

const textOrNull = (value) => (isText(value) ? value.trim() : null);

// The quest list's rows by key, from readQuestList() or its Map; null without.
const listRowsOf = (list) => (list instanceof Map ? list : list?.rows instanceof Map ? list.rows : null);

// entries: the QuestEntry list (or { page, name } each). → questName(title) of the grammar: the
// game's name of the quest a page is, by its page, by the game's name, or by the short form of one
// quest's name ("Desert Treasure II"); null for a page that is no quest of the rows. The diary
// pages are read with the same (diaries.js).
export function questNamer(entries) {
  const skeletons = (Array.isArray(entries) ? entries : []).filter((entry) => isText(entry?.page) && isText(entry?.name));
  const byPage = new Map(skeletons.map((entry) => [pageKey(entry.page), entry.name]));
  const byKey = new Map(skeletons.map((entry) => [questKey(entry.name), entry.name]));
  return (title) => {
    const page = pageKey(title);
    if (byPage.has(page)) return byPage.get(page);
    const name = titleOf(title);
    if (byKey.has(questKey(name))) return byKey.get(questKey(name));
    const short = skeletons.filter((entry) => sameQuest(entry.name, name));
    return short.length === 1 ? short[0].name : null;
  };
}

// rows: the raw rows of the quest bucket. names: quest-names.json. bossKeys: boss-keys.json, for
// the "Defeat [[Boss]]" lines. list: readQuestList() of the quest list, for each quest's points and
// whether it is a members' quest; without it both are null.
// → { quests: [QuestEntry], problems: [string] }, one entry per page in the bucket's order. A page
// with several rows is a guide of several quests ("Recipe for Disaster/Full guide") and no quest;
// a row without requirements is no quest either, and a problem.
// QuestEntry { key, page, name, parent, members, qp, difficulty, length, requires, soft, toStart,
//   items, enemies, start, ironman }: plan 5.3.
export function readQuestRows(rows, { names = null, bossKeys = null, list = null } = {}) {
  if (!Array.isArray(rows)) return { quests: [], problems: ['the rows are not a list'] };
  const problems = [];
  const table = gameNames(names);
  const listRows = listRowsOf(list);

  const byPage = new Map();
  rows.forEach((row, i) => {
    if (!isRecord(row)) return problems.push(`row ${i + 1}: is not an object`);
    if (!isText(row.page_name)) return problems.push(`row ${i + 1}: has no page name`);
    const page = row.page_name.trim();
    if (!byPage.has(page)) byPage.set(page, []);
    return byPage.get(page).push(row);
  });

  const skeletons = [];
  const keys = new Map();
  for (const [page, pageRows] of byPage) {
    if (pageRows.length > 1) continue;
    const [row] = pageRows;
    if (typeof row.requirements !== 'string') {
      problems.push(`"${page}": has no requirements, so it is read as no quest`);
      continue;
    }
    const named = table.get(pageKey(page));
    const name = named?.game ?? page;
    const key = questKey(name);
    if (keys.has(key)) {
      problems.push(`"${page}": is named "${name}" as "${keys.get(key)}" is, so it is read as no quest`);
      continue;
    }
    keys.set(key, page);
    skeletons.push({ row, page, name, key, parent: named?.parent ?? null });
  }

  const questName = questNamer(skeletons);
  const quests = skeletons.map(({ row, page, name, key, parent }) => {
    const listed = listRows?.get(key) ?? null;
    const problem = (text) => problems.push(`"${page}": ${text}`);
    const { requires, soft, toStart } = readRequirements(row.requirements, { bossKeys, questName, problem });
    return {
      key,
      page,
      name,
      parent,
      members: listed?.members ?? null,
      qp: listed?.qp ?? null,
      difficulty: textOrNull(row.official_difficulty),
      length: textOrNull(row.official_length),
      requires,
      soft,
      toStart,
      items: itemsOf(row.items_required),
      enemies: enemiesOf(row.enemies_to_defeat),
      start: plainOf(row.start_point),
      ironman: plainOf(row.ironman_concerns),
    };
  });
  return { quests, problems };
}

// The three tables of the quest list, by the id of the heading above each.
const LIST_SECTIONS = [
  { id: 'Free-to-play_quests', members: false, mini: false },
  { id: "Members'_quests", members: true, mini: false },
  { id: 'Miniquests', members: null, mini: true },
];

// html: the quest list as the wiki renders it (Quests/List, R3's parse.text). names:
// quest-names.json. → { rows: Map<questKey of the game's name, { page, qp, members, number, mini }>,
// problems }: every row of the free-to-play and the members' table with its quest points, and
// every row of the miniquest table with 0 (D9). members: by the table, null for a miniquest, of
// which the table does not say. number: the table's "#" as written ("100.10"), null without.
export function readQuestList(html, { names = null } = {}) {
  if (typeof html !== 'string') return { rows: new Map(), problems: ['the quest list is no text'] };
  const problems = [];
  const rows = new Map();
  const table = gameNames(names);
  const headings = [...html.matchAll(/<h2\b[^>]*\bid="([^"]+)"[^>]*>/g)];

  for (const section of LIST_SECTIONS) {
    const at = headings.findIndex((heading) => heading[1] === section.id);
    if (at === -1) {
      problems.push(`the quest list has no section "${section.id}"`);
      continue;
    }
    const body = html.slice(headings[at].index, at + 1 < headings.length ? headings[at + 1].index : html.length);
    // The section's table of quests: the first with a column of names (and of points), past the
    // small tables of counts the page sets beside it.
    const found = [...body.matchAll(/<table\b[\s\S]*?<\/table>/g)].map(([tableHtml]) => {
      const headers = [...(/<tr>([\s\S]*?)<\/tr>/.exec(tableHtml)?.[1] ?? '').matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((match) => match[0]);
      return {
        tableHtml,
        nameAt: headers.findIndex((header) => plainText(header) === 'Name'),
        numberAt: headers.findIndex((header) => plainText(header) === '#'),
        pointsAt: headers.findIndex((header) => /data-skill="Quest points"/.test(header)),
      };
    }).find((table) => table.nameAt !== -1 && (section.mini || table.pointsAt !== -1));
    if (found === undefined) {
      problems.push(`the quest list's section "${section.id}" has no table with a column of names${section.mini ? '' : ' and of quest points'}`);
      continue;
    }
    const { tableHtml, numberAt, pointsAt } = found;
    for (const [, rowId, content] of tableHtml.matchAll(/<tr data-rowid="([^"]*)">([\s\S]*?)<\/tr>/g)) {
      const page = plainText(rowId);
      const cells = [...content.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((match) => plainText(match[1]));
      const points = section.mini ? '0' : cells[pointsAt] ?? '';
      if (!/^\d+$/.test(points)) {
        problems.push(`the quest list's row "${page}": the points "${points}" are no whole number`);
        continue;
      }
      const key = questKey(table.get(pageKey(page))?.game ?? page);
      if (key === '' || rows.has(key)) {
        problems.push(`the quest list's row "${page}": stands in the list twice`);
        continue;
      }
      rows.set(key, { page, qp: Number(points), members: section.members, number: numberAt === -1 ? null : cells[numberAt] || null, mini: section.mini });
    }
  }
  return { rows, problems };
}

// list: readQuestList() (or its rows). quests: the QuestEntry list, which says which quests have
// parts. → Map<questKey, number>: the points of every row of the list, a miniquest 0, and a quest
// with parts (Recipe for Disaster) left out, since its parts carry its points (D9).
export function questPointsOf(list, quests) {
  const rows = listRowsOf(list) ?? new Map();
  const parents = new Set((Array.isArray(quests) ? quests : []).filter((quest) => isText(quest?.parent)).map((quest) => questKey(quest.parent)));
  return new Map([...rows].filter(([key]) => !parents.has(key)).map(([key, row]) => [key, row.qp]));
}
