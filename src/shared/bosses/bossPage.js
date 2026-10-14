// Reads the wiki page "Boss" (amendment 13.1): one row per table row, with the bosses it
// names, the lines of its Requirements cell as a reader sees them, and those lines as
// requirements of base spec 9.1.
//
// A line the grammar does not know becomes a `manual` requirement, which no account data
// answers: what the app cannot read stays unknown. A combat level is no requirement where its
// footnote says that a Slayer master waives it on request; with any other footnote, or with
// none, it is one.

import { SKILL_KEYS } from '../skills.js';
import { headingPathAt, plainText, stripInert, topLevel } from '../setup/wikitext.js';
import { wayText } from '../travel/sections.js';
import { wikiTables } from './wikiTable.js';

const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];
const MAX_SKILL_LEVEL = 99;
const MIN_COMBAT_LEVEL = 3;
const MAX_COMBAT_LEVEL = 126;

// <br>, <br/>, <br />, <Br/>, and the </br> some pages write.
const BREAK = /<\/?br\b[^<>]*>/gi;
// A footnote written as a tag, alone or around its text. It is read like the footnote
// template {{efn}}.
const REFERENCE = /<ref\b([^<>]*)\/>|<ref\b([^<>]*)>([\s\S]*?)<\/ref\s*>/gi;
const REFERENCE_NAME = /\bname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'/]+))/i;
// The footnote that waives a combat level, by the name the page gives it and by what it says:
// "Combat level requirements can be ignored by Slayer masters when assigning tasks if requested."
const WAIVER_NAME = 'ignore-combat';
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

const isTemplate = (piece, name) => piece?.kind === 'template' && piece.name.toLowerCase() === name;
const isLink = (piece) => piece?.kind === 'link';
const isText = (piece) => piece?.kind === 'text';
const isNote = (piece) => isTemplate(piece, 'efn');
const isBlank = (piece) => isText(piece) && piece.source.trim() === '';
const textPiece = (source) => ({ kind: 'text', source });
const isWithin = (number, low, high) => number !== null && number >= low && number <= high;

// The icon template both boss pages write a level with. {{SCP|Ranged|70|link=yes}} and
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

// A footnote → { name, waives }: its name in lower case, '' without one, and whether its text
// says that the level can be ignored. A footnote that is repeated by its name alone has no text.
function noteOf(piece) {
  const name = String(piece.named.name ?? '').replace(/["']/g, '').trim().toLowerCase();
  return { name, waives: WAIVER_TEXT.test(plainText(piece.source.slice(2, -2))) };
}

// The names of the footnotes of a page that waive a combat level: the name the wiki gives that
// footnote, and that of every footnote which says so. A page writes a footnote out once and
// repeats it on other rows by its name.
function waiverNames(text) {
  const names = new Set([WAIVER_NAME]);
  for (const piece of topLevel(text.replace(REFERENCE, asNote)).filter(isNote)) {
    const { name, waives } = noteOf(piece);
    if (waives && name !== '') names.add(name);
  }
  return names;
}

// What a piece shows a reader. The two templates the page is written with show an item's name
// and an icon with a level; any other template is named, so a line never reads as less than
// it asks for.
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

// The pieces of a cell, line by line: cut at every <br> outside a template and a link.
function linesOf(cell) {
  const lines = [[]];
  for (const piece of topLevel(cell.replace(REFERENCE, asNote))) {
    if (!isText(piece)) {
      lines.at(-1).push(piece);
      continue;
    }
    piece.source.split(BREAK).forEach((source, i) => {
      if (i > 0) lines.push([]);
      lines.at(-1).push(textPiece(source));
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

// {{SCP|Quest}} [[Q]], with "(partially)" behind it for a quest that only has to be started.
function questOf([icon, link, remark, ...more]) {
  if (scpOf(icon)?.what !== 'quest' || !isLink(link) || more.length > 0) return null;
  if (remark !== undefined && !(isText(remark) && /^\(partially\)$/i.test(remark.source))) return null;
  const quest = plainText(link.target);
  return quest === '' ? null : { t: 'quest', quest, state: remark ? 'started' : 'completed' };
}

// One quest, or several joined by "or" of which one is enough.
function quests(parts) {
  const options = [[]];
  for (const piece of parts) {
    if (!isText(piece)) {
      options.at(-1).push(piece);
      continue;
    }
    piece.source.split(/\bor\b/i).forEach((source, i) => {
      if (i > 0) options.push([]);
      if (source.trim() !== '') options.at(-1).push(textPiece(source.trim()));
    });
  }
  const of = options.map(questOf);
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

// One line of a requirements cell, or null for a line that lists nothing (empty, a footnote
// alone, {{NA}}). waivers: waiverNames() of the page.
// → { text, lead, joint, asks, req }. text: the line as a reader sees it, without footnotes.
// lead and joint: the joining word at its start and at its end, 'or' | 'and' | null.
// asks: false for a line that holds joining words only. req: the requirement, null for a
// line that asks for nothing because it is waived.
function readLine(pieces, waivers) {
  const written = pieces.filter((piece) => !isNote(piece));
  const listed = written.filter((piece) => !isBlank(piece));
  const text = wordsOf(written);
  if (text === '' || (listed.length === 1 && isTemplate(listed[0], 'na'))) return null;

  const { asked, lead, joint } = cutJoints(written);
  const words = wordsOf(asked);
  const line = { text, lead, joint, asks: words !== '', req: null };
  if (!line.asks) return line;

  const parts = partsOf(asked);
  const level = combat(parts);
  // A combat level is waived by the footnote that says a Slayer master ignores it, and by no
  // other: the Alchemical Hydra's says who assigns the task, and its level stands.
  const waived = pieces.filter(isNote).map(noteOf).some((note) => note.waives || waivers.has(note.name));
  if (level && waived) return line;
  line.req = level ?? quests(parts) ?? diary(parts) ?? skill(parts) ?? item(parts) ?? slayerTask(parts) ?? { t: 'manual', text: words };
  return line;
}

function linesIn(cell, waivers) {
  const lines = [];
  for (const pieces of linesOf(cell)) {
    const line = readLine(pieces, waivers);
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

// The lines of a cell → the requirements that all have to hold. A line without a joining word
// ends its group; so does the last line, whatever it ends with.
function combine(lines) {
  const hard = [];
  let group = [];
  lines.forEach((line, i) => {
    group.push(line);
    if (line.joint === null || i === lines.length - 1) {
      hard.push(...settle(group));
      group = [];
    }
  });
  return hard;
}

const isRequirements = (header) => plainText(header).toLowerCase() === 'requirements';
// The column that says where a boss is fought: "Location", or "Minigame" for a minigame boss.
const isLocation = (header) => ['location', 'minigame'].includes(plainText(header).toLowerCase());
const LABEL_MAX = 120;

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Whether a name stands in a text as a whole name, without regard to case.
const namedIn = (text, name) => new RegExp(`(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, 'iu').test(text);

// The places of a Location or Minigame cell (Getting there, D13): one per line, where a line
// without a link is a remark of the line above it ("[[Varrock Sewers]]<br/>(Optionally
// instanced)"). A line's page is its first link that is no picture, its label what the line
// shows without footnotes and icons; `for` lists the bosses of the row (as `names` holds them)
// that the line names in parentheses, and is null for a line of every boss of the row.
function locationsIn(cell, rowNames) {
  const lines = [];
  for (const pieces of linesOf(cell)) {
    const shown = pieces.filter((piece) => !isNote(piece));
    const source = shown.map((piece) => piece.source).join('');
    if (wayText(source) === '') continue;
    const link = shown.find(isLink);
    if (link === undefined && lines.length > 0) lines.at(-1).source += ` ${source}`;
    else lines.push({ source, link });
  }
  return lines.map(({ source, link }) => {
    const label = wayText(source, LABEL_MAX);
    const page = link ? plainText(link.target.split('#')[0]) || null : null;
    const remarks = [...label.matchAll(/\(([^()]*)\)/g)].map((match) => match[1]).join(' ');
    const named = rowNames.filter((name) => namedIn(remarks, name));
    return { page, label, for: named.length > 0 ? named : null };
  });
}
// The namespace a picture is linked in: "File:" or its old name "Image:".
const FILE_NAMESPACE = /^(?:file|image)\s*:\s*/i;

function namesIn(cell) {
  return topLevel(cell).filter(isLink).map((link) => plainText(link.target)).filter((name) => name !== '');
}

// The column of a table that holds the picture of each boss: the second of the two columns the
// first header spans ("!colspan=2 |Boss"), the names standing in the first. -1 in a table whose
// first header spans one column only.
const imageColumnOf = (headers) => (headers.length > 1 && headers[1] === headers[0] ? 1 : -1);

// The file of the first picture of a cell, as the page names it without its namespace and its
// options: "[[File:Phantom Muspah (ranged).png|center|150x150px]]" → "Phantom Muspah (ranged).png".
// The wiki reads an underscore as a space, and so does topLevel(). null for a cell without one.
function imageIn(cell) {
  const file = topLevel(cell).find((piece) => piece.kind === 'file');
  const name = file ? file.target.replace(FILE_NAMESPACE, '').trim() : '';
  return name === '' ? null : name;
}

// → [{ names: [string], section: string, lines: [string], hard: [Req], image: string|null }],
// one per row of every table of the page, in page order. names: the link targets of the first
// cell. section: the headings above the table, joined with " > ". lines: the lines of the
// Requirements cell as a reader sees them; [] in a table without that column. hard: those lines
// as requirements that all have to hold. An item comes as { t: 'item', anyOf: [], names } and a
// first-time item as { t: 'any', of: [{ t: 'kc', boss: '$self', n: 1 }, item] }. A combat level
// comes as { t: 'combat', level }, unless its footnote waives it. image: the wiki file of the
// row's picture, the first where the cell shows several (the two Royal Titans); null where the
// row shows none, or the table has no column for one. locations: the places of the row's
// Location or Minigame cell, [{ page: string|null, label, for: [string]|null }] (Getting there,
// plan 5.4); [] in a table with neither column.
export function parseBossPage(wikitext) {
  const text = stripInert(wikitext);
  const waivers = waiverNames(text);
  return wikiTables(text).flatMap((table) => {
    const section = headingPathAt(text, table.start).join(' > ');
    const column = table.headers.findIndex(isRequirements);
    const imageColumn = imageColumnOf(table.headers);
    const locationColumn = table.headers.findIndex(isLocation);
    return table.rows.map((cells) => {
      const lines = column < 0 ? [] : linesIn(cells[column] ?? '', waivers);
      const rowNames = namesIn(cells[0] ?? '');
      return {
        names: rowNames,
        section,
        lines: lines.map((line) => line.text),
        hard: combine(lines.filter((line) => line.asks)),
        image: imageColumn < 0 ? null : imageIn(cells[imageColumn] ?? ''),
        locations: locationColumn < 0 ? [] : locationsIn(cells[locationColumn] ?? '', rowNames),
      };
    });
  });
}
