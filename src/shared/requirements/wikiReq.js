// The grammar of requirement lines (base spec 9.1; stage 3b part 1 plan D7 and 5.3): one line a
// wiki page writes as a requirement, read as a requirement. The Requirements cells of the page
// "Boss" (bossPage.js), the quest tables and additional lines of the diary pages (diaries.js) and
// the lines of the quest bucket (quests.js) are read by it alike.
//
// A line the grammar does not know becomes a `manual` requirement, which only the user can
// answer: what the app cannot read stays unknown. A line it reads names exactly what it asks for;
// a line it reads half of is read as manual, never as the half it knows.
//
// The forms, in the order they are tried:
//   {{SCP|Combat|N}}                                   combat level N
//   {{SCP|Quest}} [[Q]], with "(partially)" behind     Q completed, or started; "or" between such
//                                                      quests: one of them
//   {{SCP|diary}} [[Area Diary|Hard Area Diary]]       the tier of the area's diary
//   {{SCP|Skill|N}}                                    the skill's level N
//   {{plink|X}}, "(x 2)", "(first time only)"          the item X, or a kill of the boss before it
//   [[A]] or [[B]] Slayer task                         a Slayer task for those monsters
//   a quest line (the forms of D7):
//     [[Q]] alone, or with "subquest", "miniquest", "quest", "fully completed", ", for …", "(…)"
//     or "of …" behind                                 Q completed, where `questName` knows the page
//     "[[Q]] started", "[[Q]] (started, …)"            Q started
//     "Completion of [[Q]]", "Completed [[Q]] quest", "Finished [[Q]]", "Must have completed [[Q]]"
//                                                      Q completed
//     "Partial completion of [[Q]]", "Starting [[Q]]", "Progressing [[Q]]", "Started [[Q]] up until …"
//                                                      Q partly done ({ state: 'partial' })
//     "Started [[Q]]"                                  Q started
//     several quests joined by "and" or a comma, each with its own words in front or those of the
//     one before: "Completion of [[A]] and partial completion of [[B]]", "Started [[A]] and [[B]]"
//   "The [[Q]] quest is required …"                    Q completed
//   "Defeat [[Boss]]", "Defeat the [[Boss]]"           a kill of the boss, where `bossKeys` knows it
//   "Completion of all quests", "level 99 in any skill", alone or as ways of a line joined by
//   commas and "or"                                    every quest ({ t: 'allQuests' }), a level in
//                                                      any skill ({ t: 'anySkill' }); one of the ways
//                                                      ({ t: 'any' }), each other way manual
//   anything else                                      manual

import { SKILL_KEYS } from '../skills.js';
import { plainText, topLevel } from '../setup/wikitext.js';

const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];
const MAX_SKILL_LEVEL = 99;
const MIN_COMBAT_LEVEL = 3;
const MAX_COMBAT_LEVEL = 126;

// Where a cell or a list is cut into lines: <br>, <br/>, <br />, <Br/>, the </br> some pages
// write, and the start of a bulleted line.
const LINE_BREAK = /<\/?br\b[^<>]*>|\n(?=[ \t]*[*#])/gi;
// The marks a bulleted line starts with.
const BULLET = /^[ \t]*[*#]+[ \t]*/;
// A footnote written as a tag, alone or around its text. It is read like the footnote
// template {{efn}}.
const REFERENCE = /<ref\b([^<>]*)\/>|<ref\b([^<>]*)>([\s\S]*?)<\/ref\s*>/gi;
const REFERENCE_NAME = /\bname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'/]+))/i;
// A footnote that says that a level can be ignored: "Combat level requirements can be ignored by
// Slayer masters when assigning tasks if requested."
const WAIVER_TEXT = /can be ignored/i;
// The word a line ends with to join the next line (", or", "or", "and"), and the same word at
// the start of a line, which joins it to the line before.
const JOINT = /(?:^|[\s,])(or|and)\s*$/i;
const LEAD = /^\s*(or|and)(?=[\s,]|$)[\s,]*/i;
// What may stand behind an item: how many of it, and that it is asked for once only.
const AMOUNT = /\(x\s*\d+\)/gi;
const FIRST_TIME = /\(first time only\)/i;
// What stands between the monsters of "[[A]], [[B]] or [[C]] Slayer task".
const BETWEEN = /^,?\s*(?:or)?$/i;
const SLAYER_TASK = /^slayer task$/i;

// The words in front of a quest that say how far it must be done. "the" may follow them:
// "Completion of the [[Recipe for Disaster/Freeing King Awowogei|Awowogei subquest]] of …".
const QUEST_WORDS = [
  [/^(?:completions?|full completion) of(?: the)?$/i, 'completed'],
  [/^(?:completed|finished|must have completed)(?: the)?$/i, 'completed'],
  [/^(?:partial completion of|partially completed|starting|progressing)(?: the)?$/i, 'partial'],
  [/^started(?: the)?$/i, 'started'],
];
// What may join two quests of one line: "and", a comma, ", and", each with the words of the next
// quest behind it ("and partial completion of").
const QUEST_JOINT = /^(?:,\s*and|,|and)(?:\s+(.*))?$/i;
// What may stand behind the last quest of a line, and what it says of that quest: null leaves
// the state as the words in front gave it.
const QUEST_REMARKS = [
  [/^$/, null],
  [/^(?:sub|mini)?quest\.?$/i, null],
  // "[[Recipe for Disaster]] fully completed", as a diary's quest table writes it.
  [/^(?:fully )?completed\.?$/i, 'completed'],
  [/^\(partially\)$/i, 'started'],
  [/^\(?\s*started\b/i, 'started'],
  [/^\(?\s*partial(?:ly)?\b/i, 'partial'],
  [/^(?:up (?:until|to)|until)\b/i, 'partial'],
  [/^,?\s*for\b/i, null],
  [/^of\b/i, null],
  // A remark in brackets, but not an alternative: "(or …)" asks for something else instead.
  [/^\((?!\s*or\b)[^()]*\)\.?$/i, null],
];
const DEFEAT = /^defeat(?: the)?$/i;

// "The ability to defeat …", "Must be able to survive …", "Capable of killing …": what a quest
// or a diary says about the player's strength in a fight, which no account data answers. And the
// wiki's advice: "It is beneficial to have …", "… is recommended".
const SOFT_LINES = [
  /\b(?:ability|able) to (?:defeat|defend|evade|kill|run|survive|withstand|get past|fight|escape|avoid|handle)\b/i,
  /\bcapable of (?:killing|defeating|running|surviving|evading|withstanding)\b/i,
  /\bit is beneficial\b|\bbeneficial to have\b|\b(?:is|are) (?:highly )?recommended\b/i,
];

const isTemplate = (piece, name) => piece?.kind === 'template' && piece.name.toLowerCase() === name;
const isLink = (piece) => piece?.kind === 'link';
const isText = (piece) => piece?.kind === 'text';
const isBlank = (piece) => isText(piece) && piece.source.trim() === '';
const textPiece = (source) => ({ kind: 'text', source });
const isWithin = (number, low, high) => number !== null && number >= low && number <= high;

// A footnote of topLevel(): the template {{efn}}, which footnote tags are read as.
export const isNote = (piece) => isTemplate(piece, 'efn');

// The icon template the wiki writes a level with. {{SCP|Ranged|70|link=yes}} and
// {{SCP|Ranged|70+}} → { what: 'ranged', level: 70 }; the bare icon {{SCP|Quest}} →
// { what: 'quest', level: null }. null for a piece of topLevel() that is no such template.
export function scpOf(piece) {
  if (!isTemplate(piece, 'scp')) return null;
  const [what = '', amount = ''] = piece.positional;
  const level = /^(\d{1,4})\+?$/.exec(amount);
  return { what: what.toLowerCase(), level: level ? Number(level[1]) : null };
}

// A footnote tag as the template it is read like: {{efn|name=…|its text}}. The name and the
// text are kept as plain words, so that nothing in them ends the template early.
function asNote(_tag, alone, opened, text = '') {
  const named = REFERENCE_NAME.exec(alone ?? opened);
  const words = (value) => plainText(value).replace(/[{}[\]|=]/g, ' ');
  return `{{efn|name=${words(named ? named[1] ?? named[2] ?? named[3] : '')}|${words(text)}}}`;
}

// → the text with every footnote tag written as the template {{efn}}.
export function withNotes(text) {
  return String(text).replace(REFERENCE, asNote);
}

// A footnote → { name, waives }: its name in lower case, '' without one, and whether its text
// says that the level can be ignored. A footnote that is repeated by its name alone has no text.
export function noteOf(piece) {
  const name = String(piece.named.name ?? '').replace(/["']/g, '').trim().toLowerCase();
  return { name, waives: WAIVER_TEXT.test(plainText(piece.source.slice(2, -2))) };
}

// What a piece shows a reader. The two templates the pages are written with show an item's name
// and an icon with a level; any other template is named, so a line never reads as less than it
// asks for.
function shown(piece) {
  if (piece.kind !== 'template') return piece.source;
  if (isTemplate(piece, 'plink')) return piece.named.txt || piece.positional[0] || '';
  const icon = scpOf(piece);
  if (icon) return icon.level === null ? '' : `${piece.positional[0]} ${icon.level}`;
  return [piece.name, ...piece.positional].join(' ');
}

// The pieces of a line as plain text. A line that shows nothing (an icon alone) is named by
// what it is written with.
function wordsOf(pieces) {
  const written = pieces.map((piece) => piece.source).join('');
  return plainText(pieces.map(shown).join('')) || plainText(written.replace(/\{\{|\}\}|\[\[|\]\]|\|/g, ' '));
}

// The pieces of a cell or a list, line by line: cut at every <br> and every bulleted line outside
// a template and a link, without the bullet marks. Footnote tags come as {{efn}}.
export function cellLines(cell) {
  const lines = [[]];
  for (const piece of topLevel(withNotes(cell))) {
    if (!isText(piece)) {
      lines.at(-1).push(piece);
      continue;
    }
    piece.source.split(LINE_BREAK).forEach((source, i) => {
      if (i > 0) lines.push([]);
      const line = lines.at(-1);
      lines.at(-1).push(textPiece(line.length === 0 ? source.replace(BULLET, '') : source));
    });
  }
  return lines;
}

// The pieces without the joining words at their two ends, and those words.
function cutJoints(pieces) {
  const swap = (list, piece, source) => list.map((entry) => (entry === piece ? textPiece(source) : entry));
  let asked = pieces;

  const first = asked.find((piece) => !isBlank(piece));
  const lead = isText(first) ? LEAD.exec(first.source) : null;
  if (lead) asked = swap(asked, first, first.source.slice(lead[0].length));

  const last = asked.findLast((piece) => !isBlank(piece));
  const joint = isText(last) ? JOINT.exec(last.source) : null;
  if (joint) asked = swap(asked, last, last.source.slice(0, joint.index).replace(/[\s,]+$/, ''));

  return { asked, lead: lead ? lead[1].toLowerCase() : null, joint: joint ? joint[1].toLowerCase() : null };
}

// What a line is matched by: its templates and links, and the words between them.
function partsOf(pieces) {
  return pieces.filter((piece) => !isBlank(piece)).map((piece) => (isText(piece) ? textPiece(piece.source.trim()) : piece));
}

function combat(parts) {
  const icon = parts.length === 1 ? scpOf(parts[0]) : null;
  return icon?.what === 'combat' && isWithin(icon.level, MIN_COMBAT_LEVEL, MAX_COMBAT_LEVEL) ? { t: 'combat', level: icon.level } : null;
}

function skill(parts) {
  const icon = parts.length === 1 ? scpOf(parts[0]) : null;
  return icon && SKILL_KEYS.includes(icon.what) && isWithin(icon.level, 1, MAX_SKILL_LEVEL) ? { t: 'skill', skill: icon.what, level: icon.level } : null;
}

// The name a quest leaf is written with. options.questName(page) gives the game's name of a page
// that is a quest and null for one that is not (quests.js, diaries.js); without it a quest is
// named by its page, as the page "Boss" is read, and only where the line says it is a quest.
function questNameOf(link, { questName } = {}, said) {
  const page = plainText(link.target);
  if (page === '') return null;
  if (typeof questName === 'function') return questName(page) ?? null;
  return said ? page : null;
}

// {{SCP|Quest}} [[Q]], with "(partially)" behind it for a quest that only has to be started.
function questOf([icon, link, remark, ...more], options) {
  if (scpOf(icon)?.what !== 'quest' || !isLink(link) || more.length > 0) return null;
  if (remark !== undefined && !(isText(remark) && /^\(partially\)$/i.test(remark.source))) return null;
  const quest = questNameOf(link, options, true);
  return quest === null ? null : { t: 'quest', quest, state: remark ? 'started' : 'completed' };
}

// One quest, or several joined by "or" of which one is enough.
function quests(parts, options) {
  const ways = [[]];
  for (const piece of parts) {
    if (!isText(piece)) {
      ways.at(-1).push(piece);
      continue;
    }
    piece.source.split(/\bor\b/i).forEach((source, i) => {
      if (i > 0) ways.push([]);
      if (source.trim() !== '') ways.at(-1).push(textPiece(source.trim()));
    });
  }
  const of = ways.map((way) => questOf(way, options));
  if (of.includes(null)) return null;
  return of.length === 1 ? of[0] : { t: 'any', of };
}

// {{SCP|diary}} [[Desert Diary|Hard Desert Diary]]: the tier is the first word of the label.
function diary([icon, link, ...more]) {
  if (scpOf(icon)?.what !== 'diary' || !isLink(link) || more.length > 0) return null;
  const tier = plainText(link.label).split(' ')[0].toLowerCase();
  const area = plainText(link.target).replace(/\s+diary$/i, '');
  return DIARY_TIERS.includes(tier) && area !== '' ? { t: 'diary', area, tier } : null;
}

// {{plink|X}}, named by the page it links to. The catalogue fills in the item ids and the boss.
function item([plink, ...remarks]) {
  const name = isTemplate(plink, 'plink') ? plainText(plink.positional[0] ?? '') : '';
  if (name === '' || !remarks.every(isText)) return null;
  const remark = remarks.map((piece) => piece.source).join(' ');
  if (remark.replace(AMOUNT, '').replace(FIRST_TIME, '').trim() !== '') return null;
  const req = { t: 'item', anyOf: [], names: [name] };
  return FIRST_TIME.test(remark) ? { t: 'any', of: [{ t: 'kc', boss: '$self', n: 1 }, req] } : req;
}

// "[[A]] Slayer task", "[[A]] or [[B]] Slayer task": the monsters as the page links them.
function slayerTask(parts) {
  const monsters = parts.filter(isLink).map((link) => plainText(link.target));
  const words = parts.filter(isText).map((piece) => piece.source);
  if (monsters.length === 0 || monsters.length + words.length !== parts.length || !isLink(parts[0])) return null;
  if (!isText(parts.at(-1)) || !SLAYER_TASK.test(words.pop()) || !words.every((word) => BETWEEN.test(word))) return null;
  return { t: 'slayerTask', monsters };
}

// The state the words in front of a quest give it; undefined for words that are none of them.
function wordsState(words) {
  return QUEST_WORDS.find(([pattern]) => pattern.test(words.trim()))?.[1];
}

// The state a remark behind the last quest gives it: null where it says nothing of that, and
// undefined for a remark that makes the line no quest line.
function remarkState(parts) {
  const words = plainText(parts.map((piece) => piece.source).join(' '));
  const found = QUEST_REMARKS.find(([pattern]) => pattern.test(words));
  return found ? found[1] : undefined;
}

// The quest lines of D7: quests, each with the words of how far it must be done in front of it
// or none, joined by "and" or a comma, and at most a remark behind the last. A quest without such
// words is one only where options.questName knows its page; the quest icon in front of a line
// ("{{SCP|Quest}} Completion of [[X]]") says nothing more.
function questLine(parts, options) {
  const icon = scpOf(parts[0]);
  const line = parts.slice(icon?.what === 'quest' && icon.level === null ? 1 : 0);
  const found = [];
  let at = 0;
  let state = null;
  if (isText(line[0])) {
    state = wordsState(line[0].source);
    if (state === undefined) return null;
    at = 1;
  }
  for (;;) {
    if (!isLink(line[at])) return null;
    found.push({ link: line[at], state, said: state !== null });
    at += 1;
    if (at === line.length) break;
    // A joint is "and" or a comma with nothing behind it or the words of the next quest; ", for
    // the [[ring of visibility]]" is a remark.
    const joint = isText(line[at]) && isLink(line[at + 1]) ? QUEST_JOINT.exec(line[at].source) : null;
    const next = joint?.[1] === undefined ? null : wordsState(joint[1]);
    if (joint && next !== undefined) {
      if (next !== null) state = next;
      at += 1;
      continue;
    }
    const remark = remarkState(line.slice(at));
    if (remark === undefined) return null;
    if (remark !== null) found.at(-1).state = remark;
    break;
  }
  const leaves = [];
  for (const { link, state: written, said } of found) {
    const quest = questNameOf(link, options, said);
    if (quest === null) return null;
    leaves.push({ t: 'quest', quest, state: written ?? 'completed' });
  }
  return leaves.length === 1 ? leaves[0] : { t: 'all', of: leaves };
}

// What may follow the quest of "The [[Q]] quest is required …": the line names the quest and why.
const QUEST_REQUIRED = /^quest (?:is |must be )?(?:required|needed|completed)\b/i;

// "The [[Haunted Mine]] quest is required to access [[Tarn's Lair]].": the quest completed (the
// review of stage 3b part 1, finding 5). What stands behind "is required" says what for, and asks
// for nothing more.
function questRequired(parts, options) {
  const at = isText(parts[0]) && /^the$/i.test(parts[0].source) ? 1 : 0;
  const [link, words] = [parts[at], parts[at + 1]];
  if (!isLink(link) || !isText(words) || !QUEST_REQUIRED.test(words.source)) return null;
  const quest = questNameOf(link, options, false);
  return quest === null ? null : { t: 'quest', quest, state: 'completed' };
}

// The ways of a line of alternatives that the sync can answer (the review of stage 3b part 1,
// finding 5): "Completion of all quests, discovery of all music tracks, or level 99 in any skill"
// (Elite Falador). Each way is matched by its plain words; one the phrases do not know is manual.
const ALL_QUESTS = /^(?:completion of |completed |complete )?all quests(?: \(excluding miniquests\))?$/i;
const ANY_SKILL = /^(?:level )?(\d{1,2}) in any skill$/i;
function wayReq(words) {
  if (ALL_QUESTS.test(words)) return { t: 'allQuests' };
  const anySkill = ANY_SKILL.exec(words);
  if (anySkill && isWithin(Number(anySkill[1]), 1, MAX_SKILL_LEVEL)) return { t: 'anySkill', level: Number(anySkill[1]) };
  return null;
}
// pieces: the line. → one of its ways, read: any() over them, where one way at least is a phrase
// of wayReq(); null for a line of one way, or of none such.
function alternatives(pieces) {
  const ways = wordsOf(pieces).replace(/\.$/, '').split(/\s*,\s*or\s+|\s*,\s*|\s+or\s+/i).map((way) => way.trim()).filter((way) => way !== '');
  if (ways.length < 2) return null;
  const read = ways.map(wayReq);
  if (read.every((req) => req === null)) return null;
  return { t: 'any', of: read.map((req, i) => req ?? { t: 'manual', text: ways[i] }) };
}

// The row of the boss table whose wiki page, Boss page name or name is `page`, ignoring case.
function bossKeyOf(page, bossKeys) {
  const rows = Array.isArray(bossKeys?.rows) ? bossKeys.rows : Array.isArray(bossKeys) ? bossKeys : [];
  const wanted = page.toLowerCase();
  const named = (row) => [row?.wikiPage, row?.name, ...(Array.isArray(row?.bossPageNames) ? row.bossPageNames : [])]
    .some((name) => typeof name === 'string' && name.toLowerCase() === wanted);
  return rows.find(named)?.key ?? null;
}

// "Defeat [[Zulrah]]", "Defeat the [[Thermonuclear smoke devil]]": one kill of a boss the boss
// table knows.
function defeat(parts, { bossKeys } = {}) {
  if (parts.length !== 2 || !isText(parts[0]) || !DEFEAT.test(parts[0].source) || !isLink(parts[1])) return null;
  const boss = bossKeyOf(plainText(parts[1].target), bossKeys);
  return boss === null ? null : { t: 'kc', boss, n: 1 };
}

// pieces: one line of topLevel() pieces, without its footnotes and its joining words.
// options: { bossKeys, questName }. bossKeys: the boss table (boss-keys.json), which a "Defeat"
// line needs; questName(page) → the game's name of a page that is a quest, or null, which a
// quest line without the words of how far needs. → the requirement the line asks for; a
// `manual` one, named by the line's words, where the grammar reads none.
export function lineReq(pieces, options = {}) {
  const parts = partsOf(pieces);
  return combat(parts)
    ?? quests(parts, options)
    ?? diary(parts)
    ?? skill(parts)
    ?? item(parts)
    ?? slayerTask(parts)
    ?? questLine(parts, options)
    ?? questRequired(parts, options)
    ?? defeat(parts, options)
    ?? (wayReq(wordsOf(pieces).replace(/\.$/, '')) ?? alternatives(pieces))
    ?? { t: 'manual', text: wordsOf(pieces) };
}

// One line of a cell, or null for a line that lists nothing (empty, a footnote alone, {{NA}}).
// waivers: the names of the footnotes that waive a combat level.
// → { text, lead, joint, asks, req }. text: the line as a reader sees it, without footnotes.
// lead and joint: the joining word at its start and at its end, 'or' | 'and' | null.
// asks: false for a line that holds joining words only. req: the requirement, null for a
// line that asks for nothing because it is waived.
function readLine(pieces, waivers, options) {
  const written = pieces.filter((piece) => !isNote(piece));
  const listed = written.filter((piece) => !isBlank(piece));
  const text = wordsOf(written);
  if (text === '' || (listed.length === 1 && isTemplate(listed[0], 'na'))) return null;

  const { asked, lead, joint } = cutJoints(written);
  const line = { text, lead, joint, asks: wordsOf(asked) !== '', req: null };
  if (!line.asks) return line;

  const req = lineReq(asked, options);
  // A combat level is waived by a footnote that says it can be ignored, or one the page names.
  const waived = pieces.filter(isNote).map(noteOf).some((note) => note.waives || waivers.has(note.name));
  if (req.t === 'combat' && waived) return line;
  line.req = req;
  return line;
}

// The lines of a cell or a list (cellLines), each read: [{ text, lead, joint, asks, req }].
// options: those of lineReq, and `waivers`, a Set of the footnote names that waive a combat level.
export function readLines(cell, { waivers = new Set(), ...options } = {}) {
  const lines = [];
  for (const pieces of cellLines(cell)) {
    const line = readLine(pieces, waivers, options);
    if (line === null) continue;
    // A word at the start of a line, and a line that is such a word and nothing else, join the
    // line before to what follows.
    const word = line.lead ?? (line.asks ? null : line.joint);
    const before = lines.findLast((entry) => entry.asks);
    if (word && before && before.joint === null) before.joint = word;
    lines.push(line);
  }
  return lines;
}

// One group of joined lines → its requirements. "and" binds tighter than "or": the group is
// cut at every "or" into ways, and one way is enough. A way made of waived lines alone asks
// for nothing, and then so does the group.
function settle(group) {
  const ways = [[]];
  group.forEach(({ req, joint }, i) => {
    if (req !== null) ways.at(-1).push(req);
    if (joint === 'or' && i < group.length - 1) ways.push([]);
  });
  if (ways.some((way) => way.length === 0)) return [];
  if (ways.length === 1) return ways[0];
  return [{ t: 'any', of: ways.map((way) => (way.length === 1 ? way[0] : { t: 'all', of: way })) }];
}

// The lines of readLines() → the requirements that all have to hold. A line without a joining
// word ends its group; so does the last line, whatever it ends with.
export function combineLines(lines) {
  const hard = [];
  let group = [];
  const asking = lines.filter((line) => line.asks);
  asking.forEach((line, i) => {
    group.push(line);
    if (line.joint === null || i === asking.length - 1) {
      hard.push(...settle(group));
      group = [];
    }
  });
  return hard;
}

// text: a cell or a list of wikitext. → [Req]: every line of it (cut at <br> and at bullets),
// each through lineReq, lines joined by "or" and "and" as one requirement.
export function linesReq(text, options = {}) {
  return combineLines(readLines(text, options));
}

// Whether a line speaks of the player's strength in a fight ("The ability to defeat a level 83
// dragon", "Must be able to survive …", "Capable of killing …") or gives the wiki's advice ("It is
// beneficial to have …"): a soft requirement (plan D11, D12), which decides caution only.
// text: wikitext or plain text.
export function isSoftLine(text) {
  const words = plainText(typeof text === 'string' ? text : '');
  return words !== '' && SOFT_LINES.some((pattern) => pattern.test(words));
}
