// The Optimal quest guide and its notable quest unlocks (stage 3b part 1 plan 5.3): the order in
// which the wiki's guide does quests, the experience each row of it rewards and the training it
// asks for in between, and what the guide's list of notable unlocks says a quest unlocks.
//
// The guide is one table whose rows are marked with data-rowid. A row is a quest, an unlock
// ("Unlock: [[Stronghold of Security]]") or a diary tier ("Easy [[Ardougne Diary]]"); between rows
// stand the markers {{Optimal quest/train|<skill>|<level>}} of training the guide asks for before
// the next row. A quest is named as the game names it (quest-names.json), and joined to its
// QuestEntry by that name's key; the guide is no source of quest points (plan 2.4).

import { questKey } from '../requirements/evaluate.js';
import { findTemplates, plainText, stripInert, topLevel } from '../setup/wikitext.js';
import { SKILL_KEYS } from '../skills.js';

const DIARY_TIERS = ['easy', 'medium', 'hard', 'elite'];
const MAX_SKILL_LEVEL = 99;
// The table of the guide: "{| class="wikitable … oqg-table" data-tableid="OQG"".
const GUIDE_TABLE = /^\{\|[^\n]*\boqg-table\b[^\n]*$/m;
const ROW_ID = /^[ \t]*data-rowid="([^"]*)"/;
// `data-sort-value="Restless Ghost, The"|` and `rowspan="9" |` in front of a cell.
const ATTRIBUTES = /^\s*((?:[a-z][\w-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s|"'[\]{}]+)\s*)+)\|(?!\|)/i;
const UNLOCK = /^\s*unlock\s*:\s*/i;
// Experience as a number ("4662.5") or a product the wiki writes out ("(7500*10)").
const NUMBER = /^\d+(?:\.\d+)?$/;
const PRODUCT = /^\(?\s*(\d+(?:\.\d+)?)\s*\*\s*(\d+(?:\.\d+)?)\s*\)?$/;
const HEADING = /^(={2,6})[ \t]*(.+?)[ \t]*\1[ \t]*$/;
// What stands between a notable unlock's quest and what it unlocks.
const DASH = /^\s*[—–-]+\s*/;
const PARTIAL = /^(?:starting|progressing)\b/i;

const isText = (value) => typeof value === 'string' && value.trim() !== '';

// A link target as a page title: no fragment, '_' a space, the first letter upper case.
function titleOf(target) {
  const plain = String(target).split('#')[0].replace(/[_\s]+/g, ' ').trim();
  return plain === '' ? '' : plain[0].toUpperCase() + plain.slice(1);
}
const pageKey = (title) => String(title).split('#')[0].replace(/[_\s]+/g, ' ').trim().toLowerCase();

// The game's name of a page by quest-names.json, else the page.
function gameNameOf(names) {
  const rows = Array.isArray(names?.rows) ? names.rows : Array.isArray(names) ? names : [];
  const games = new Map(rows.filter((row) => isText(row?.page) && isText(row?.game)).map((row) => [pageKey(row.page), row.game]));
  return (page) => games.get(pageKey(page)) ?? page;
}

const linksIn = (text) => topLevel(text).filter((piece) => piece.kind === 'link' && !/^category\s*:/i.test(piece.target));

// The experience of a row's {{Optimal quest|<skill>=<xp>|…}}: { [skill key]: number }.
function experienceOf(chunk, problem) {
  const [template] = findTemplates(chunk, 'Optimal quest');
  const xp = {};
  for (const [name, written] of Object.entries(template?.named ?? {})) {
    const skill = name.trim().toLowerCase();
    if (!SKILL_KEYS.includes(skill)) continue;
    const product = PRODUCT.exec(written);
    if (NUMBER.test(written)) xp[skill] = Number(written);
    else if (product) xp[skill] = Number(product[1]) * Number(product[2]);
    else problem(`the experience "${written}" of ${skill} is no number`);
  }
  return xp;
}

// The training markers of a stretch of the table: [{ skill, level }].
function markersOf(chunk, problem) {
  return findTemplates(chunk, 'Optimal quest/train').flatMap(({ positional }) => {
    const [name = '', written = ''] = positional;
    const skill = name.trim().toLowerCase();
    const level = /^\d+$/.test(written.trim()) ? Number(written.trim()) : null;
    if (SKILL_KEYS.includes(skill) && level !== null && level >= 1 && level <= MAX_SKILL_LEVEL) return [{ skill, level }];
    problem(`the training marker "${positional.join('|')}" is not read`);
    return [];
  });
}

// The first cell of a row: its wikitext without attributes.
function firstCell(chunk) {
  const line = chunk.split('\n').slice(1).find((each) => /^\s*\|(?![-}+])/.test(each));
  if (line === undefined) return null;
  const cell = line.replace(/^\s*\|/, '');
  const attributes = ATTRIBUTES.exec(cell);
  return attributes ? cell.slice(attributes[0].length) : cell;
}

// One row's place: { kind, name, page, tier? }, or null for a first cell without a link.
function placeOf(cell, gameName) {
  const [link] = linksIn(cell);
  if (link === undefined) return null;
  const page = titleOf(link.target);
  if (UNLOCK.test(plainText(cell))) return { kind: 'unlock', name: plainText(cell).replace(UNLOCK, ''), page };
  const tier = plainText(cell).split(' ')[0].toLowerCase();
  if (/ diary$/i.test(page) && DIARY_TIERS.includes(tier)) return { kind: 'diary', name: page, page, tier };
  return { kind: 'quest', name: gameName(page), page };
}

// wikitext: the page "Optimal quest guide". names: quest-names.json.
// → { rows: [{ at, kind: 'quest'|'unlock'|'diary', name, page, xp: { [skill key]: number },
// train: [{ skill, level }], tier? }], problems }. at: the place from 1. name: the game's name of
// a quest, the words of an unlock, the page of a diary. page: the first page the row links. tier:
// a diary row's tier. train: the markers that stand before the row, since the row above.
export function readGuide(wikitext, { names = null } = {}) {
  const text = stripInert(wikitext);
  const start = text.search(GUIDE_TABLE);
  if (start === -1) return { rows: [], problems: ['the guide has no table of quests'] };
  const end = text.indexOf('\n|}', start);
  const table = text.slice(start, end === -1 ? text.length : end);
  const gameName = gameNameOf(names);
  const problems = [];
  const rows = [];
  let pending = [];

  for (const chunk of table.split(/^\|-/m).slice(1)) {
    const id = ROW_ID.exec(chunk);
    const markers = markersOf(chunk, (problem) => problems.push(`the guide: ${problem}`));
    if (id === null) {
      pending = [...pending, ...markers];
      continue;
    }
    const label = plainText(id[1]);
    const cell = firstCell(chunk);
    const place = cell === null ? null : placeOf(cell, gameName);
    if (place === null) {
      problems.push(`the guide's row "${label}": its first cell links no page`);
      pending = [...pending, ...markers];
      continue;
    }
    const xp = experienceOf(chunk, (problem) => problems.push(`the guide's row "${label}": ${problem}`));
    const { tier, ...named } = place;
    rows.push({ at: rows.length + 1, ...named, xp, train: pending, ...(tier === undefined ? {} : { tier }) });
    pending = markers;
  }
  return { rows, problems };
}

// wikitext: the page "Template:Optimal quest guide/Recommended Quests". names: quest-names.json.
// → { byQuest: Map<questKey of the game's name, [{ group, partial, text, links: [title] }]>,
// problems }: each bullet "*[Starting |Progressing ][[Quest]] — <what it unlocks>" under the
// heading of its group, in page order. partial: the unlock comes with starting or progressing the
// quest, not with finishing it.
export function readUnlocks(wikitext, { names = null } = {}) {
  const gameName = gameNameOf(names);
  const byQuest = new Map();
  const problems = [];
  let group = '';
  let bullets = 0;
  for (const line of stripInert(wikitext).split('\n')) {
    const heading = HEADING.exec(line);
    if (heading) {
      group = plainText(heading[2]);
      continue;
    }
    const bullet = /^\*\s*(.*)$/.exec(line);
    if (!bullet) continue;
    bullets += 1;
    const pieces = topLevel(bullet[1]);
    const at = pieces.findIndex((piece) => piece.kind === 'link');
    if (at === -1) {
      problems.push(`the notable unlocks: the bullet "${plainText(bullet[1])}" names no quest`);
      continue;
    }
    const before = plainText(pieces.slice(0, at).map((piece) => piece.source).join(''));
    const rest = bullet[1].slice(pieces[at].end).replace(DASH, '');
    const key = questKey(gameName(titleOf(pieces[at].target)));
    if (!byQuest.has(key)) byQuest.set(key, []);
    byQuest.get(key).push({
      group,
      partial: PARTIAL.test(before),
      text: plainText(rest),
      links: linksIn(rest).map((link) => titleOf(link.target)).filter((title) => title !== ''),
    });
  }
  if (bullets === 0) problems.push('the notable quest unlocks hold no bullet');
  return { byQuest, problems };
}
