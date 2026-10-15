// The wiki's own section about getting to a place (Getting there, D1, D2, D4, D24): the section
// of a page (transportSection), its ways as the wiki writes them (parseWays) and the words of a
// way (wayText).
//
// A way is a top-level bullet with what hangs under it: its sub-bullets, its numbered steps and
// a line that is no bullet directly below it. Each part of a way keeps every link and fairy ring
// code in order with the words between each two; nothing is cut here. Which of them are methods
// and how they join (a choice or a chain, D3) is decided once the methods are known, in
// route.js. A picture with its caption and a table inside a section are not read.

import { SKILLS } from '../skills.js';
import { sameQuest } from '../requirements/evaluate.js';
import { plainText, stripInert, topLevel } from '../setup/wikitext.js';

// The headings a section about getting somewhere has (D1), besides one that begins with
// "Getting to " or "Travel to " ("Getting to Ynysdail", "Travel to Sophanem").
export const TRAVEL_HEADINGS = Object.freeze(['Transportation', 'Getting there', 'Travel', 'Transport']);
const TRAVEL_PREFIXES = ['getting to ', 'travel to '];

const HEADING = /^(={2,6})[ \t]*(.+?)[ \t]*\1[ \t]*$/;
const HEADINGS = new RegExp(HEADING.source, 'gm');
const WAY_TEXT_MAX = 800;
const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];
const SKILL_BY_NAME = new Map(SKILLS.map(({ key, name }) => [name.toLowerCase(), key]));

// Footnotes and galleries show nothing of a way; a list of references neither.
const FOOTNOTES = /<ref\b[^<>]*\/>|<ref\b[^<>]*>[\s\S]*?<\/ref\s*>|<gallery\b[^<>]*>[\s\S]*?<\/gallery\s*>|<references\b[^<>]*\/?>/gi;
// Links into a namespace other than the articles' are not ways of getting anywhere: pictures,
// categories, templates, help and project pages, guides, and links to other wikis.
const OTHER_NAMESPACE = /^(?:file|image|media|category|template|help|user|special|talk|mediawiki|module|project|runescape|rs|rsw|osrsw|wikipedia|wp|w|update|exchange|transcript|calculator|map|guide|property|data)(?: talk)?\s*:|^[a-z ]+ talk\s*:/i;

const isTemplate = (piece, name) => piece.kind === 'template' && piece.name.toLowerCase() === name;
const lower = (text) => text.toLowerCase();

// --- The section ---------------------------------------------------------------------------

const isTravelHeading = (title) => {
  const words = plainText(title).toLowerCase();
  return TRAVEL_HEADINGS.some((name) => name.toLowerCase() === words) || TRAVEL_PREFIXES.some((prefix) => words.startsWith(prefix));
};

// A heading that holds the word among others ("Banking and transportation", Vorkath/Strategies):
// its paragraphs before the first bullet are the ways there; its bullets are about other things
// (re-gearing), and are not read (review of 2026-10-15, finding 7).
const MIXED_TRAVEL = /(?:^|[^a-z])transportation(?![a-z])/;
const FIRST_BULLET = /^[*#]/m;

// → { heading, body } | null: the first heading of level 2 or 3 that is one of TRAVEL_HEADINGS
// (without case) or begins with "Getting to " or "Travel to ", as plain text, and what stands
// below it up to the next heading of the same or a higher level; without one, the first such
// heading that holds the word "transportation" among other words, with what stands below it up
// to its first bullet. Read on stripInert(wikitext), so a heading inside a comment is none.
export function transportSection(wikitext) {
  const text = stripInert(wikitext);
  const headings = [...text.matchAll(HEADINGS)].map((match) => ({ level: match[1].length, title: match[2], start: match.index, end: match.index + match[0].length }));
  const bodyOf = (at) => {
    const { level, end } = headings[at];
    const next = headings.slice(at + 1).find((heading) => heading.level <= level);
    return text.slice(end, next ? next.start : text.length);
  };
  const at = headings.findIndex((heading) => heading.level <= 3 && isTravelHeading(heading.title));
  if (at >= 0) return { heading: plainText(headings[at].title), body: bodyOf(at) };
  const mixed = headings.findIndex((heading) => heading.level <= 3 && MIXED_TRAVEL.test(plainText(heading.title).toLowerCase()));
  if (mixed < 0) return null;
  const body = bodyOf(mixed);
  const bullet = body.search(FIRST_BULLET);
  return { heading: plainText(headings[mixed].title), body: bullet < 0 ? body : body.slice(0, bullet) };
}

// --- The words of a way ----------------------------------------------------------------------

// A fairy ring code as the wiki writes it on the ring: three letters in capitals.
const codeOf = (piece) => String(piece.positional[0] ?? '').replace(/\s+/g, '').toUpperCase();

// The wikitext with what shows nothing of a way taken out: footnotes, galleries, pictures and
// every template but a fairy ring code ("BIP") and a level in an icon ("57 Woodcutting").
function rendered(wikitext) {
  const text = stripInert(wikitext).replace(FOOTNOTES, '');
  return topLevel(text).map((piece) => {
    if (piece.kind === 'file') return '';
    if (piece.kind !== 'template') return piece.source;
    if (isTemplate(piece, 'fairycode')) return codeOf(piece);
    const [skill = '', level = ''] = piece.positional;
    if (isTemplate(piece, 'scp') && /^\d/.test(level.trim())) return ` ${level.trim()} ${skill.trim()} `;
    return '';
  }).join('');
}

// At most `max` characters: cut at the last space before the limit, with "…".
function capped(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

// → the words of a way as a reader sees them (D24): a link is its label, {{Fairycode|X}} is X in
// capitals, {{SCP|Skill|N}} is "N Skill", every other template, a picture, a footnote and a
// gallery are dropped; at most `max` characters (800), cut at a word with "…". '' for anything
// that is no text.
export function wayText(wikitext, max = WAY_TEXT_MAX) {
  if (typeof wikitext !== 'string') return '';
  return capped(plainText(rendered(wikitext)), max);
}

// --- Lines -----------------------------------------------------------------------------------

// The categories of a page: links that file the page and show nothing ("[[Category:Strategies]]"
// at the foot of its last section). A link to a category's page ("[[:Category:Teleports|…]]") shows its words.
const PAGE_CATEGORIES = /\[\[\s*category\s*:[^\]]*\]\]/gi;

// The text cut into lines, where a line break inside a template or a link breaks no line (a map
// template, a checklist, a picture's caption), and without pictures, footnotes, galleries and the
// page's categories.
function logicalLines(text) {
  const lines = [''];
  for (const piece of topLevel(stripInert(text).replace(FOOTNOTES, '').replace(PAGE_CATEGORIES, ''))) {
    if (piece.kind === 'file') continue;
    if (piece.kind !== 'text') {
      lines[lines.length - 1] += piece.source.replace(/\n/g, ' ');
      continue;
    }
    piece.source.split('\n').forEach((source, i) => {
      if (i > 0) lines.push('');
      lines[lines.length - 1] += source;
    });
  }
  return lines;
}

// The lines without the tables in them: a table is a block, and stands as one blank line.
function withoutTables(lines) {
  const kept = [];
  let depth = 0;
  for (const line of lines) {
    if (/^\s*\{\|/.test(line)) {
      if (depth === 0) kept.push('');
      depth += 1;
    } else if (depth > 0) {
      if (/^\s*\|\}/.test(line)) depth -= 1;
    } else {
      kept.push(line);
    }
  }
  return kept;
}

// What a line is: a heading, a blank line, a bullet ('way'), a sub-bullet ('alt'), a numbered
// step ('step', also written ":#"), or words.
function lineOf(line) {
  const heading = HEADING.exec(line);
  if (heading) return { kind: 'heading', title: plainText(heading[2]) };
  if (line.trim() === '') return { kind: 'blank' };
  const marks = /^[*#:;]+/.exec(line)?.[0] ?? '';
  const content = line.slice(marks.length);
  const list = marks.replace(/^:+/, '');
  if (marks.startsWith(':') && list.startsWith('#')) return { kind: 'step', content };
  if (marks.startsWith(':') && list.startsWith('*')) return { kind: 'alt', content };
  if (/^[*#]$/.test(marks)) return { kind: 'way', content };
  if (/^[*#]#/.test(marks)) return { kind: 'step', content };
  if (/^[*#]\*/.test(marks)) return { kind: 'alt', content };
  return { kind: 'text', content: line };
}

// The body as blocks in order: { kind: 'way', heading, parts: [{ kind, source }], afterBullet }
// and { kind: 'paragraph', heading, source, afterBullet }. afterBullet: a bullet came before it
// in the section.
function blocksOf(body) {
  const blocks = [];
  let heading = null;
  let way = null; // the way a following line or sub-bullet belongs to
  let lastWay = null; // the way a sub-bullet after a blank line still belongs to
  let paragraph = null;
  let afterBullet = false;
  const closeParagraph = () => {
    if (paragraph !== null) blocks.push(paragraph);
    paragraph = null;
  };

  for (const line of withoutTables(logicalLines(body)).map(lineOf)) {
    if (line.kind === 'heading' || line.kind === 'blank') {
      closeParagraph();
      way = null;
      if (line.kind === 'heading') {
        heading = line.title;
        lastWay = null;
      }
    } else if (line.kind === 'way' || ((line.kind === 'alt' || line.kind === 'step') && (way ?? lastWay) === null)) {
      closeParagraph();
      way = { kind: 'way', heading, parts: [{ kind: 'way', source: line.content }], afterBullet };
      lastWay = way;
      afterBullet = true;
      blocks.push(way);
    } else if (line.kind === 'alt' || line.kind === 'step') {
      closeParagraph();
      way = way ?? lastWay;
      way.parts.push({ kind: line.kind, source: line.content });
    } else if (way !== null) {
      // A line that is no bullet, directly below a bullet: it belongs to the part above.
      way.parts.at(-1).source += `\n${line.content}`;
    } else {
      lastWay = null;
      if (paragraph === null) paragraph = { kind: 'paragraph', heading, source: line.content, afterBullet };
      else paragraph.source += `\n${line.content}`;
    }
  }
  closeParagraph();
  return blocks;
}

// --- Parts and refs --------------------------------------------------------------------------

function refOf(piece) {
  if (piece.kind === 'template' && isTemplate(piece, 'fairycode')) {
    const code = codeOf(piece);
    return code === '' ? null : { kind: 'code', code };
  }
  if (piece.kind !== 'link' || piece.target === '' || OTHER_NAMESPACE.test(piece.target)) return null;
  return { kind: 'link', target: piece.target, label: plainText(piece.label) || piece.target };
}

// A sub-bullet that says its method makes the way better, not that it is a way: Callisto's
// "Having a royal seed pod makes this strategy more effective …" (review of 2026-10-15, finding 3).
const OPTIONAL = /\bmore effective\b|\boptional(?:ly)?\b|\bnot (?:required|necessary|needed)\b/;

// A part of a way: its links and codes in order, the plain words between each two (lower case),
// its own plain words (lower case), the same words as the wiki writes them (`text`, for the place
// a way names that no destination of its method is; review of 2026-10-15 after Q1, finding 4),
// and (as built) whether it is a sub-bullet that only makes the way better (`optional`), whose
// methods are no steps of the way.
function partOf(kind, source) {
  const refs = [];
  const joins = [];
  let between = [];
  for (const piece of topLevel(stripInert(source).replace(FOOTNOTES, ''))) {
    const ref = refOf(piece);
    if (ref === null) {
      between.push(piece.source);
      continue;
    }
    if (refs.length > 0) joins.push(lower(plainText(rendered(between.join('')))));
    refs.push(ref);
    between = [];
  }
  const text = wayText(source, Infinity);
  const words = lower(text);
  return { kind, refs, joins, words, text, ...(kind === 'alt' && OPTIONAL.test(words) ? { optional: true } : {}) };
}

// --- The opening condition (D4) --------------------------------------------------------------

// The openings of D4: "If you have completed", "Players who have completed" (a quest or a tier of
// a diary), "After (the) completion of" (a quest), and "At/With N" before a link or an icon.
const OPENINGS = [
  { form: 'completed', words: /^if you have completed\s+/i },
  { form: 'completed', words: /^players who have completed\s+/i, verb: true },
  { form: 'quest', words: /^after (?:the )?completion of\s+/i },
  { form: 'skill', words: /^(?:at|with)\s+(\d{1,3})\s+(?=\[\[)/i },
  { form: 'icon', words: /^(?:at|with)\s+(?=\{\{\s*scp\s*\|)/i },
];

// The clause up to its first comma outside a link or a template; for "Players who have
// completed …" also up to the verb ("… can use").
function clauseOf(text, verb) {
  let clause = '';
  for (const piece of topLevel(text)) {
    if (piece.kind !== 'text') {
      clause += piece.source;
      continue;
    }
    const stop = piece.source.search(verb ? /,|\s(?:can|may|will|are able)\b/i : /,/);
    if (stop >= 0) return clause + piece.source.slice(0, stop);
    clause += piece.source;
  }
  return clause;
}

// The article a clause may begin with: "the hard Wilderness Diary".
const THE = /^the(?:\s+|$)/i;
const isDiaryPage = (target) => /\bdiary$/i.test(target.split('#')[0].trim());
const tiersIn = (words) => words.toLowerCase().split(/[^a-z]+/).filter((word) => DIARY_TIERS.includes(word));

// The diary of a clause: the tier words before the link, in its label or in its target or
// section ("[[Wilderness Diary|hard Wilderness Diary]]", "[[elite Wilderness Diary]]"); tiers of
// one diary ("Hard or Elite") ask for the lower. null for words around it that are no tier.
function diaryOf(before, piece) {
  const [page, section = ''] = piece.target.split('#');
  const extra = before.toLowerCase().split(/\s+/).filter((word) => word !== '' && word !== 'or' && word !== 'and' && !DIARY_TIERS.includes(word));
  const tiers = [...tiersIn(before), ...tiersIn(plainText(piece.label)), ...tiersIn(page), ...tiersIn(section)];
  if (extra.length > 0 || tiers.length === 0) return null;
  const area = plainText(page).replace(/^(?:easy|medium|hard|elite)\s+/i, '').replace(/\s+diary$/i, '').trim();
  const tier = DIARY_TIERS.find((each) => tiers.includes(each));
  return area === '' ? null : { t: 'diary', area, tier };
}

// The quest a name stands for: with the saved quests, the one it names; without them, the name.
function questOf(name, quests, linked) {
  if (name === '') return null;
  if (quests === null) return linked ? { t: 'quest', quest: name, state: 'completed' } : null;
  const saved = quests.find((each) => sameQuest(each, name));
  return saved === undefined ? null : { t: 'quest', quest: linked ? name : saved, state: 'completed' };
}

// An icon without a level shows nothing: "the {{SCP|Diary}} [[Wilderness Diary|hard …]]".
const isBareIcon = (piece) => isTemplate(piece, 'scp') && String(piece.positional[1] ?? '').trim() === '';

// One requirement of a clause, or null when it names anything else.
function readClause(form, level, clause, quests) {
  const pieces = topLevel(clause.trim()).filter((piece) => !(piece.kind === 'text' && piece.source.trim() === '') && !isBareIcon(piece));
  const links = pieces.filter((piece) => piece.kind === 'link');
  const words = pieces.filter((piece) => piece.kind === 'text').map((piece) => piece.source.trim()).join(' ');

  if (form === 'skill' || form === 'icon') {
    if (pieces.length !== 1) return null;
    const [piece] = pieces;
    const [name = '', written = ''] = piece.kind === 'template' && isTemplate(piece, 'scp') ? piece.positional : [piece.kind === 'link' ? piece.target : '', level];
    const skill = SKILL_BY_NAME.get(plainText(name).toLowerCase());
    const number = /^\d{1,3}$/.test(String(written).trim()) ? Number(written) : null;
    return skill && number >= 1 && number <= 99 ? { t: 'skill', skill, level: number } : null;
  }
  if (pieces.some((piece) => piece.kind === 'template')) return null;
  const text = words.replace(THE, '');
  if (links.length === 0) return form === 'completed' || form === 'quest' ? questOf(plainText(text), quests, false) : null;
  if (links.length > 1) return null;
  const [piece] = links;
  const at = pieces.indexOf(piece);
  const before = plainText(pieces.slice(0, at).map((each) => each.source).join(' ')).replace(THE, '');
  const after = plainText(pieces.slice(at + 1).map((each) => each.source).join(' '));
  if (after !== '') return null;
  if (form === 'completed' && isDiaryPage(piece.target)) return diaryOf(before, piece);
  if (before !== '' || isDiaryPage(piece.target)) return null;
  return questOf(plainText(piece.target.split('#')[0]), quests, true);
}

// A condition written after the method and a dash (review of 2026-10-15, finding 2): "[[Player-
// owned house]] [[Obelisk (Construction)|obelisk]] - Requires completion of the hard [[Wilderness
// Diary]] or better for effective use" (King Black Dragon). Only "Requires" right after a dash.
const DASH_REQUIRES = /\s[-–—]\s*requires\s+/i;
// Where its clause ends: a comma, the end of a sentence, words of a purpose ("for effective use",
// "to cross"), or "or better" after a tier of a diary or a level, which asks for that one or more.
const DASH_STOP = /,|\.(?:\s|$)|\s(?:for|to|so|which|but|when|if)\s|\s+or\s+(?:better|higher|above)\b/i;
const DASH_LEVEL = /^(?:level\s+)?(\d{1,3})\s+(?=\[\[)/i;
const DASH_ICON = /^(?:level\s+)?(?=\{\{\s*scp\s*\|)/i;
const DASH_COMPLETION = /^(?:the\s+)?(?:(?:partial\s+)?completion\s+of\s+)?/i;

// The words of a part from the end of a dash condition's "Requires " on, up to where its clause
// ends; null where the part holds no such dash.
function dashClauseOf(text) {
  const pieces = topLevel(text);
  const at = pieces.findIndex((piece) => piece.kind === 'text' && DASH_REQUIRES.test(piece.source));
  if (at < 0) return null;
  const match = DASH_REQUIRES.exec(pieces[at].source);
  let clause = '';
  for (const piece of [{ kind: 'text', source: pieces[at].source.slice(match.index + match[0].length) }, ...pieces.slice(at + 1)]) {
    if (piece.kind !== 'text') {
      clause += piece.source;
      continue;
    }
    const stop = piece.source.search(DASH_STOP);
    if (stop >= 0) return clause + piece.source.slice(0, stop);
    clause += piece.source;
  }
  return clause;
}

// → the requirement of a dash condition, 'unread' for one that names anything but one
// requirement, null for a part without one.
function dashConditionOf(text, quests) {
  const clause = dashClauseOf(text);
  if (clause === null) return null;
  const words = clause.trim().replace(/\s+quest$/i, '');
  const level = DASH_LEVEL.exec(words);
  if (level) return readClause('skill', level[1], words.slice(level[0].length), quests) ?? 'unread';
  const icon = DASH_ICON.exec(words);
  if (icon) return readClause('icon', null, words.slice(icon[0].length), quests) ?? 'unread';
  return readClause('completed', null, words.replace(DASH_COMPLETION, ''), quests) ?? 'unread';
}

// The condition the first part of a way opens with, in the forms of D4: a requirement, 'unread'
// for a clause in such a form that names anything but one requirement (or tiers of one diary),
// null for a way that opens with none. Else (as built after the review of 2026-10-15) the
// condition written after the way's method and a dash, "<method> - Requires …".
function conditionOf(source, quests) {
  const text = stripInert(source).replace(FOOTNOTES, '').trim();
  for (const { form, words, verb } of OPENINGS) {
    const opening = words.exec(text);
    if (!opening) continue;
    const clause = clauseOf(text.slice(opening[0].length), verb === true);
    return readClause(form, opening[1] ?? null, clause, quests) ?? 'unread';
  }
  return dashConditionOf(text, quests);
}

// --- The ways ---------------------------------------------------------------------------------

function wayOf(block, index, quests) {
  const parts = block.kind === 'way' ? block.parts : [{ kind: 'way', source: block.source }];
  return {
    index,
    heading: block.heading,
    text: wayText(parts.map((part) => part.source).join('\n')),
    condition: conditionOf(parts[0].source, quests),
    parts: parts.map((part) => partOf(part.kind, part.source)),
  };
}

// body: the body of transportSection(). options.quests: the saved quest names, for a condition
// that names a quest without a link (D4); without them only links are read, and a link that
// opens a quest condition is not compared with them.
// → { lead: [ParsedWay], ways: [ParsedWay], notes: [string] }. lead: the paragraphs before the
// first bullet, each read as a way; ways: the bullets with their sub-bullets and steps; notes:
// the words of every paragraph after a bullet (the section's closing paragraphs, and one that
// stands between two lists) (D2). A paragraph or a bullet that shows no words is none. lead and
// ways are each counted from 0. Plan 5.4.
export function parseWays(body, { quests } = {}) {
  const saved = Array.isArray(quests) ? quests.filter((name) => typeof name === 'string') : null;
  const blocks = blocksOf(typeof body === 'string' ? body : '').filter((block) => {
    const source = block.kind === 'way' ? block.parts.map((part) => part.source).join('\n') : block.source;
    return wayText(source) !== '';
  });
  const lead = blocks.filter((block) => block.kind === 'paragraph' && !block.afterBullet);
  const ways = blocks.filter((block) => block.kind === 'way');
  const notes = blocks.filter((block) => block.kind === 'paragraph' && block.afterBullet);
  return {
    lead: lead.map((block, i) => wayOf(block, i, saved)),
    ways: ways.map((block, i) => wayOf(block, i, saved)),
    notes: notes.map((block) => wayText(block.source)),
  };
}
