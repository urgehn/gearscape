// The places of a Slayer task and of a monster (Getting there, D12, D14 to D16): the rows of a
// task page's location tables (parseLocationTables), the LocLines of a monster page
// (parseLocLines), whether a monster page says its monster is gone from the game (goneOf), the
// access a note states (accessOf) and the key a place is kept under (placeKey).
//
// Access is read from a note a line at a time, and only a whole line in one of the forms of D15
// without a choice in it: what the app cannot read is shown as the wiki's words, never guessed.

import { wikiTables } from '../bosses/wikiTable.js';
import { slugOf } from '../format.js';
import { sameQuest } from '../requirements/evaluate.js';
import { findTemplates, headingPathAt, plainText, stripInert, topLevel } from '../setup/wikitext.js';
import { SKILLS } from '../skills.js';
import { requirementOf, wayText } from './sections.js';

// The headings a location table stands under (Getting there, 2.1).
export const LOCATION_HEADINGS = Object.freeze(['Location comparison', 'Location comparisons', 'Location', 'Locations', 'Location variants']);
const LOCATION_HEADING_KEYS = LOCATION_HEADINGS.map((heading) => heading.toLowerCase());
const LABEL_MAX = 120;
const NOTE_MAX = 300;
const KEY_MAX = 80;
const LABEL_PREFIX = 'label-';
const SKILL_BY_NAME = new Map(SKILLS.map(({ key, name }) => [name.toLowerCase(), key]));

// Footnotes show nothing of a cell.
const FOOTNOTES = /<ref\b[^<>]*\/>|<ref\b[^<>]*>[\s\S]*?<\/ref\s*>/gi;
const BREAK = /<\/?br\b[^<>]*>/gi;

const isTemplate = (piece, name) => piece.kind === 'template' && piece.name.toLowerCase() === name;
const isBlank = (piece) => piece.kind === 'text' && piece.source.trim() === '';
const isFootnote = (piece) => isTemplate(piece, 'efn');
// The pieces of a text that show something: no footnote, no blank between two pieces.
const shownPieces = (text) => topLevel(stripInert(text).replace(FOOTNOTES, '')).filter((piece) => !isBlank(piece) && !isFootnote(piece));
const listOf = (value) => (Array.isArray(value) ? value : []);
const savedQuests = (quests) => (Array.isArray(quests) ? quests.filter((name) => typeof name === 'string') : null);

// --- A place ----------------------------------------------------------------------------------

// A location cell (or the `location` of a LocLine) → { page, label }: the page of its first link
// that is no picture, without the section of the page; the label is what the cell shows, at most
// 120 characters. Brackets left empty by a template that shows nothing ("Slayer Tower
// ({{FloorNumber|uk=1}})") are dropped.
function locationOf(cell) {
  const link = shownPieces(cell).find((piece) => piece.kind === 'link');
  const page = link ? plainText(link.target.split('#')[0]) : '';
  const label = wayText(cell.replace(/\(\s*\{\{[^{}]*\}\}\s*\)/g, (brackets) => (wayText(brackets) === '()' ? '' : brackets)), LABEL_MAX);
  return { page: page === '' ? null : page, label };
}

// → the key a place is kept under (D12): the slug of its page (format.js slugOf: lower case,
// every run of characters that are no letter or digit one '-', at most 80 characters); without a
// page, 'label-' and the slug of its label. Every key fits UNLOCK_ID (plan 5.1).
export function placeKey({ page, label } = {}) {
  const fromPage = slugOf(page ?? '', KEY_MAX);
  if (fromPage !== '') return fromPage;
  const fromLabel = slugOf(label ?? '', KEY_MAX - LABEL_PREFIX.length);
  return fromLabel === '' ? 'label' : `${LABEL_PREFIX}${fromLabel}`;
}

// --- Access (D15) -----------------------------------------------------------------------------

// A word of an access line: one that begins with "requir", "access", "must", "entr" or "enter",
// or "only accessible", "only available", "until", "key", "after complet".
const ACCESS_WORDS = /\b(?:requir|access|must|entr|enter)|\bonly (?:accessible|available)\b|\buntil\b|\bkey|\bafter complet/i;
const CHOICE = /\b(?:or|either)\b/i;
const QUEST_FORM = /^(?:requires|only (?:accessible|available) after)\s+(?:the\s+)?(partial\s+)?completion\s+of$/i;
const SKILL_LEVEL_FORM = /^requires\s+(?:level\s+)?(\d{1,3})$/i;
const SKILL_ICON_FORM = /^requires(?:\s+level)?$/i;
const TO_ACCESS = /^to access\b[^.]*$/i;

// The lines of a note: cut at <br> and at list items, outside templates and links.
function noteLines(cell) {
  const lines = [''];
  for (const piece of topLevel(stripInert(cell).replace(FOOTNOTES, ''))) {
    if (piece.kind !== 'text') {
      lines[lines.length - 1] += piece.source.replace(/\n/g, ' ');
      continue;
    }
    piece.source.split(/\n|<\/?br\b[^<>]*>/i).forEach((source, i) => {
      if (i > 0) lines.push('');
      lines[lines.length - 1] += source;
    });
  }
  return lines.map((line) => line.replace(/^\s*[*#:]+/, '').trim()).filter((line) => line !== '');
}

const isQuest = (name, quests) => name !== '' && (quests === null || quests.some((saved) => sameQuest(saved, name)));

// "Requires either 60 Strength or 60 Agility (to enter)": a choice of levels (review of 2026-10-15
// after Q1, finding 3), read when the whole line is that choice.
const EITHER_FORM = /^\s*requires\s+(?=either\b)/i;
const isLevelChoice = (req) => req?.t === 'any' && listOf(req.of).every((part) => part?.t === 'skill');

// One line as a requirement, when the whole line (without a final full stop) is one of the forms
// of D15 and holds no choice, or is a choice of levels ("Requires either 60 Strength or 60
// Agility"); else null.
function readLine(line, quests) {
  const text = line.replace(/\.\s*$/, '');
  const either = EITHER_FORM.exec(text);
  if (either) {
    const choice = requirementOf(text.slice(either[0].length), { quests });
    return isLevelChoice(choice) ? choice : null;
  }
  if (CHOICE.test(plainText(text))) return null;
  const pieces = shownPieces(text);
  const [head, what, ...tail] = pieces;
  if (head?.kind !== 'text' || what === undefined) return null;
  const words = head.source.trim();

  const questForm = QUEST_FORM.exec(words);
  if (questForm && what.kind === 'link' && tail.length === 0) {
    const quest = plainText(what.target.split('#')[0]);
    return isQuest(quest, quests) ? { t: 'quest', quest, state: questForm[1] ? 'partial' : 'completed' } : null;
  }

  // "Requires (level) N [[Skill]] (to access …)", or the level in an icon.
  const rest = plainText(wayText(tail.map((piece) => piece.source).join(''), Infinity));
  if (rest !== '' && !TO_ACCESS.test(rest)) return null;
  const level = SKILL_LEVEL_FORM.exec(words);
  if (level && what.kind === 'link') return skillOf(plainText(what.target), level[1]);
  if (SKILL_ICON_FORM.test(words) && isTemplate(what, 'scp')) return skillOf(what.positional[0] ?? '', what.positional[1] ?? '');
  return null;
}

function skillOf(name, written) {
  const skill = SKILL_BY_NAME.get(String(name).trim().toLowerCase());
  const level = /^\d{1,3}$/.test(String(written).trim()) ? Number(written) : null;
  return skill && level >= 1 && level <= 99 ? { t: 'skill', skill, level } : null;
}

// A line that speaks of getting in: an access word, or a link to a saved quest.
function isAccessLike(line, quests) {
  if (ACCESS_WORDS.test(wayText(line))) return true;
  return quests !== null && shownPieces(line).some((piece) => piece.kind === 'link' && quests.some((saved) => sameQuest(saved, piece.target.split('#')[0])));
}

// cellWikitext: the Notes cell of a location row. options.quests: the saved quest names; with
// them a quest of a form must be one of them, and a line that links one is access-like.
// → { req: Req|null, notes: [string] } (D15). req: the lines read, one requirement or `all` of
// several; null when none is read. notes: every other line that is access-like, as the wiki's
// words (wayText, at most 300 characters); advice is left out.
export function accessOf(cellWikitext, { quests } = {}) {
  const saved = savedQuests(quests);
  const reqs = [];
  const notes = [];
  for (const line of noteLines(typeof cellWikitext === 'string' ? cellWikitext : '')) {
    if (wayText(line) === '') continue;
    const req = readLine(line, saved);
    if (req !== null) reqs.push(req);
    else if (isAccessLike(line, saved)) notes.push(wayText(line, NOTE_MAX));
  }
  return { req: reqs.length === 0 ? null : reqs.length === 1 ? reqs[0] : { t: 'all', of: reqs }, notes };
}

// --- Task tables (D14, D16) -------------------------------------------------------------------

// A name as the monsters are compared (D16): lower case, single spaces, without a final "s".
const monsterKey = (name) => plainText(String(name)).replace(/[_\s]+/g, ' ').trim().toLowerCase().replace(/s$/, '');

// The text with every line break inside a template or a link made a space, at the same length: a
// map template over many lines, whose lines begin with a bar, is one cell of its table.
function oneLineTemplates(text) {
  return topLevel(text).map((piece) => (piece.kind === 'text' ? piece.source : piece.source.replace(/\n/g, ' '))).join('');
}

// {{Yes}} and {{No}} (any case, a footnote behind them allowed), or the bare word; null for
// anything else ({{Maybe}}, {{NA|Unknown}}, "{{Yes}}/No", an empty cell).
function yesNo(cell) {
  const pieces = shownPieces(cell ?? '');
  if (pieces.length !== 1) return null;
  const [piece] = pieces;
  const word = piece.kind === 'template' && piece.positional.length === 0 && Object.keys(piece.named).length === 0
    ? piece.name.toLowerCase()
    : piece.kind === 'text' ? piece.source.trim().toLowerCase() : '';
  return word === 'yes' ? true : word === 'no' ? false : null;
}

// The titles of the pins of the map templates of a cell: `title=X`, and "…,title:X,…" of a pin.
function pinTitles(cell) {
  return findTemplates(cell, 'Map').flatMap((map) => [
    ...(map.named.title ? [map.named.title] : []),
    ...map.positional.flatMap((pin) => pin.split(',').map((part) => /^\s*title\s*:\s*(.+?)\s*$/i.exec(part)?.[1]).filter(Boolean)),
  ]);
}

const columnOf = (headers, ...names) => headers.findIndex((header) => names.includes(header));

// monsterPages: the task's monster pages. → the ones a row is for (D16), in their order: named by
// the heading the table stands under, linked in a cell other than the location and the notes, or
// named by a pin title of a map; null for a row of the whole task. A note speaks of other things
// as well (the Grotesque Guardians' roof: "a brittle key, a drop from regular gargoyles"), so its
// links tie nothing (review of 2026-10-15, finding 4).
function monstersOf(cells, locationColumn, heading, monsterPages, notesColumn = -1) {
  const named = new Set();
  if (heading !== null) named.add(monsterKey(heading));
  cells.forEach((cell, column) => {
    if (column !== locationColumn && column !== notesColumn) {
      for (const piece of shownPieces(cell)) if (piece.kind === 'link') named.add(monsterKey(piece.target.split('#')[0]));
    }
    for (const title of pinTitles(cell)) named.add(monsterKey(title));
  });
  const monsters = [...new Set(monsterPages.filter((page) => named.has(monsterKey(page))))];
  return monsters.length > 0 ? monsters : null;
}

// wikitext: a task page (or any page). options.monsterPages: the task's monster pages (D16);
// options.quests: the saved quest names, for accessOf.
// → [PlaceRow] in page order (plan 5.4): one per row of every table that stands under a heading of
// 2.1 (anywhere in its heading path) and whose first header is "Location". Columns are found by
// their headers; a column a table lacks is null. A row whose location cell shows nothing is none.
// PlaceRow { page: string|null, label, heading: string|null (the heading the table stands under,
// null for one of 2.1), monsters: [title]|null, facts: { amount, multicombat, cannon, safespot },
// access: Req|null, notes: [string] }
export function parseLocationTables(wikitext, { monsterPages, quests } = {}) {
  const text = oneLineTemplates(stripInert(wikitext));
  const pages = listOf(monsterPages).filter((page) => typeof page === 'string');
  return wikiTables(text).flatMap((table) => {
    const path = headingPathAt(text, table.start);
    const headers = table.headers.map((header) => plainText(header).toLowerCase());
    if (headers[0] !== 'location' || !path.some((heading) => LOCATION_HEADING_KEYS.includes(heading.toLowerCase()))) return [];
    const innermost = path.at(-1);
    const heading = LOCATION_HEADING_KEYS.includes(innermost.toLowerCase()) ? null : innermost;
    const column = {
      amount: columnOf(headers, 'amount', 'spawns'),
      multicombat: columnOf(headers, 'multicombat'),
      cannon: columnOf(headers, 'cannonable'),
      safespot: columnOf(headers, 'safespottable'),
      notes: columnOf(headers, 'notes'),
    };
    const cellAt = (cells, at) => (at < 0 ? null : cells[at] ?? '');

    return table.rows.flatMap((cells) => {
      const { page, label } = locationOf(cells[0] ?? '');
      if (label === '') return [];
      const amount = cellAt(cells, column.amount);
      const { req, notes } = column.notes < 0 ? { req: null, notes: [] } : accessOf(cells[column.notes] ?? '', { quests });
      return [{
        page,
        label,
        heading,
        monsters: monstersOf(cells, 0, heading, pages, column.notes),
        facts: {
          amount: amount === null ? null : wayText(amount) || null,
          multicombat: yesNo(cellAt(cells, column.multicombat)),
          cannon: yesNo(cellAt(cells, column.cannon)),
          safespot: yesNo(cellAt(cells, column.safespot)),
        },
        access: req,
        notes,
      }];
    });
  });
}

// --- A monster page ---------------------------------------------------------------------------

// The wiki's banner of a page whose subject is no longer in the game ("{{Gone}}", as the
// Bloodthirsty monsters of Leagues IV and the Demons of the old Wilderness carry it).
const GONE_TEMPLATE = 'Gone';

// → true when the page's lead, the words before its first heading, holds the template Gone (in
// any case of its first letter, with or without parameters): the monster the page is about was
// removed from the game (review of 2026-10-15, finding 15). A Gone below a heading speaks of a
// part of the page only.
export function goneOf(wikitext) {
  if (typeof wikitext !== 'string') return false;
  return findTemplates(leadOf(wikitext), GONE_TEMPLATE).length > 0;
}

// The words of a page before its first heading.
function leadOf(wikitext) {
  const text = stripInert(wikitext);
  const heading = text.search(/^=+[^=\n]+=+\s*$/m);
  return heading < 0 ? text : text.slice(0, heading);
}

// The banner of a page about Deadman Mode alone, and the titles of the copies of a monster fought
// in a minigame of its own.
const DEADMAN_TEMPLATE = 'Deadman permanent';
const MINIGAME_COPIES = [[/\(PvM Arena\)$/, 'pvm-arena'], [/\(Nightmare Zone\)$/, 'nightmare-zone']];
// An infobox id the wiki gives a copy made for a League ("override7882", Definitely Not Dusk).
const LEAGUE_ID = /^override/i;

// page: { title, content } of a monster page. → why the monster is none a Slayer task is done on
// in the main game, or null (review of 2026-10-15 after Q1, finding 5): 'gone' (goneOf); 'deadman'
// (its lead holds {{Deadman permanent}}: Giant goblin, TzTok-Jad-Rek); 'pvm-arena' and
// 'nightmare-zone' (its title ends "(PvM Arena)" or "(Nightmare Zone)": a copy fought in that
// minigame, whose kills count for no task); 'league' (an id of its infobox begins with "override":
// a copy made for a League). scripts/data/build-travel-pages.mjs holds each reason but the two
// banners to words of the page's lead.
export function notInGameOf({ title = '', content = null } = {}) {
  if (typeof content !== 'string') return null;
  if (goneOf(content)) return 'gone';
  const lead = leadOf(content);
  if (findTemplates(lead, DEADMAN_TEMPLATE).length > 0) return 'deadman';
  const copy = MINIGAME_COPIES.find(([pattern]) => pattern.test(String(title ?? '').trim()));
  if (copy) return copy[1];
  const ids = findTemplates(lead, 'Infobox Monster').flatMap((box) => Object.entries(box.named).filter(([name]) => /^id\d*$/i.test(name)).map(([, value]) => String(value).trim()));
  return ids.some((id) => LEAGUE_ID.test(id)) ? 'league' : null;
}

// → [{ name: string|null, page: string|null, label, levels: string|null, members: boolean|null }]
// for every {{LocLine}} of a page, in page order (D14, D16): `location` read like a location
// cell, the levels as written, members Yes or No. A LocLine without a location is none.
export function parseLocLines(wikitext) {
  return findTemplates(stripInert(wikitext), 'LocLine').flatMap((line) => {
    const { page, label } = locationOf(line.named.location ?? '');
    if (label === '') return [];
    const words = (value) => plainText(value ?? '') || null;
    const members = yesNo(line.named.members ?? '');
    return [{ name: words(line.named.name), page, label, levels: words(line.named.levels), members }];
  });
}
