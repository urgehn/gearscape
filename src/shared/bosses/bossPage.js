// Reads the wiki page "Boss" (amendment 13.1): one row per table row, with the bosses it
// names, the lines of its Requirements cell as a reader sees them, and those lines as
// requirements of base spec 9.1, read by the grammar of requirement lines
// (requirements/wikiReq.js), which the diary pages and the quest bucket are read by as well.
//
// A line the grammar does not know becomes a `manual` requirement, which no account data
// answers: what the app cannot read stays unknown. A combat level is no requirement where its
// footnote says that a Slayer master waives it on request; with any other footnote, or with
// none, it is one. The page is read without the table of quests, so a quest it names without
// the words of how far ("{{SCP|Quest}} [[Desert Treasure II]] (demonic)") stays manual.

import { headingPathAt, plainText, stripInert, topLevel } from '../setup/wikitext.js';
import { cellLines, combineLines, isNote, noteOf, readLines, withNotes } from '../requirements/wikiReq.js';
import { wayText } from '../travel/sections.js';
import { wikiTables } from './wikiTable.js';

// The icon template a level is written with; the grammar of requirement lines reads it.
export { scpOf } from '../requirements/wikiReq.js';

// The name the page gives the footnote that waives a combat level: "Combat level requirements
// can be ignored by Slayer masters when assigning tasks if requested."
const WAIVER_NAME = 'ignore-combat';

const isLink = (piece) => piece?.kind === 'link';

// The names of the footnotes of a page that waive a combat level: the name the wiki gives that
// footnote, and that of every footnote which says so. A page writes a footnote out once and
// repeats it on other rows by its name.
function waiverNames(text) {
  const names = new Set([WAIVER_NAME]);
  for (const piece of topLevel(withNotes(text)).filter(isNote)) {
    const { name, waives } = noteOf(piece);
    if (waives && name !== '') names.add(name);
  }
  return names;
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
  for (const pieces of cellLines(cell)) {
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
      const lines = column < 0 ? [] : readLines(cells[column] ?? '', { waivers });
      const rowNames = namesIn(cells[0] ?? '');
      return {
        names: rowNames,
        section,
        lines: lines.map((line) => line.text),
        hard: combineLines(lines),
        image: imageColumn < 0 ? null : imageIn(cells[imageColumn] ?? ''),
        locations: locationColumn < 0 ? [] : locationsIn(cells[locationColumn] ?? '', rowNames),
      };
    });
  });
}
