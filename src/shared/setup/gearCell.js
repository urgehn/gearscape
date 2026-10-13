// Gear cells (amendment 5.1 steps 3 to 9). A cell of the recommended_equipment bucket is the
// wiki's own rendering of one table cell: item tokens, and between them the signs and words
// that say how the items relate. parseBucketCell() reads it into parts (used together, "+"),
// tiers (in order of preference, ">") and alternatives (equal, "/"). The bucket holds only a
// placeholder where a footnote stands; its text is read from the wikitext cell of the same
// table, slot and row and attached to the item before the placeholder.

import { findTemplates, plainText } from './wikitext.js';

// The slot keys of the bucket and of {{Recommended equipment}}, in the template's order.
export const BUCKET_SLOTS = Object.freeze([
  'head', 'neck', 'cape', 'body', 'legs', 'weapon', '2h', 'shield', 'ammo', 'hands', 'feet', 'ring', 'special',
]);
// The same slots as a GearTable names them.
export const GEAR_SLOTS = Object.freeze(BUCKET_SLOTS.map((slot) => (slot === '2h' ? 'twoHanded' : slot)));
// The eleven slots an item is worn in: the lists above without '2h' and 'special'.
export const WORN_SLOTS = Object.freeze([
  'weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring',
]);

// Stand-ins for what must survive the reduction to plain text: a footnote placeholder, a line
// break, and a plain link (its number between two marks). Private-use characters; a cell that
// brings its own loses them first.
const NOTE = '\ue000';
const BREAK = '\ue001';
const LINK_OPEN = '\ue002';
const LINK_CLOSE = '\ue003';
const STAND_INS = /[\ue000-\ue003]/g;

// The bucket holds a footnote as a strip marker, mostly between two DEL characters.
const STRIP_MARKER = /\u007f?'"`UNIQ--[\w-]*?-QINU`"'\u007f?/g;
const LINE_BREAK = /<\/?br\b[^<>]*>/gi;
// Any picture, with its parameters.
const PICTURE = /\[\[File:([^[\]|]*)((?:\|[^[\]|]*)*)\]\]/gi;
// A text link that stands behind a picture, with the letters that run on from it.
const LINK_BEHIND = /(?:\s*<\/span>)?\s*\[\[(?!\s*(?:[Ff]ile|[Ii]mage)\s*:)([^[\]|]*)(?:\|[^[\]]*)?\]\][a-z]*/y;
const PLAIN_LINK = /\[\[([^[\]|]*)(?:\|([^[\]]*))?\]\]([a-z]*)/g;

// One piece of the text behind an item: a remark in brackets (one level of nesting), a bare
// tag with or without its star, a plain link, a footnote placeholder. Everything else is
// running text.
const PIECE = new RegExp(
  [
    '\\(([^()]*(?:\\([^()]*\\)[^()]*)*)\\)',
    '\\b(?:POH|STASH|Shop|skip|Situational|no autocast)\\b\\*?',
    `${LINK_OPEN}(\\d+)${LINK_CLOSE}`,
    NOTE,
  ].join('|'),
  'g',
);

const hasWord = (text) => /[\p{L}\p{N}]/u.test(text);
const tidyName = (name) => plainText(name.replaceAll('_', ' '));
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

// → the item tokens of a cell as [{ start, end, wikiName, file }], in order.
// An item is a picture whose last parameter is link=<page>. The text link {{plink}} puts
// behind it names the same page and is read as its label further down. A picture without any
// link that stands before a text link is an item too, named by that link.
function itemTokens(cell) {
  const tokens = [];
  for (const picture of cell.matchAll(PICTURE)) {
    const start = picture.index;
    const end = start + picture[0].length;
    const file = plainText(picture[1]) || null;
    const parameters = picture[2].split('|').slice(1);
    const linked = /^\s*link\s*=(.*)$/s.exec(parameters.at(-1) ?? '');
    if (linked) {
      const wikiName = tidyName(linked[1]);
      if (wikiName !== '') tokens.push({ start, end, wikiName, file });
    } else if (!parameters.some((parameter) => /^\s*link\s*=/.test(parameter))) {
      // A picture with a link that is not its last parameter never gets here: that is the
      // icon of a skill requirement.
      LINK_BEHIND.lastIndex = end;
      const behind = LINK_BEHIND.exec(cell);
      const wikiName = behind ? tidyName(behind[1]) : '';
      if (wikiName !== '') tokens.push({ start, end: LINK_BEHIND.lastIndex, wikiName, file });
    }
  }
  return tokens;
}

// Reduces a stretch of cell text to plain text in which footnotes, line breaks and plain
// links are stand-ins. → { text, links: [{ target, label }] }
function reduce(raw) {
  const links = [];
  const marked = raw
    .replace(STAND_INS, '')
    .replace(STRIP_MARKER, NOTE)
    .replace(/\s+/g, ' ')
    .replace(LINE_BREAK, BREAK)
    // A picture that is no item: plainText() turns it into its alt text or nothing.
    .replace(PLAIN_LINK, (whole, target, label, trail) => {
      if (/^\s*(?:file|image)\s*:/i.test(target)) return whole;
      links.push({ target: tidyName(target), label: plainText(`${label ?? target.replace(/^\s*:/, '')}${trail}`) });
      return `${LINK_OPEN}${links.length - 1}${LINK_CLOSE}`;
    });
  return { text: plainText(marked), links };
}

// Stand-ins back to what a reader sees: a link is its label, a line break a space, a footnote
// nothing. A tag that was taken out can leave a space before a comma.
function readable(text, links) {
  return text
    .replace(new RegExp(`${LINK_OPEN}(\\d+)${LINK_CLOSE}`, 'g'), (_, index) => links[Number(index)].label)
    .replaceAll(NOTE, '')
    .replaceAll(BREAK, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ,/g, ',')
    .trim();
}

const countNotes = (text) => text.split(NOTE).length - 1;

// How the item behind a stretch of running text relates to the item before it. "+" binds
// loosest and "/" tightest; a comma, the word "or", a line break or nothing at all are "/".
function separatorOf(text) {
  if (/[+&]|\b(?:and|with)\b/i.test(text)) return 'part';
  return text.includes('>') ? 'tier' : 'alt';
}

// What running text behind an item says besides separating it from the next one: nothing when
// only signs and separating words are in it, else the text as the wiki wrote it. Between two
// items the signs at its ends are the separator and are cut off. At the end of the cell they
// separate nothing ("+ dragon bolts" is the remark itself), so only commas go.
function remarkIn(text, between) {
  if (!hasWord(text.replace(/[/+&>,]|\b(?:and|with|or)\b:?/gi, ' '))) return '';
  return text.replace(between ? /^[\s/+&>,]+|[\s/+&>,]+$/g : /^[\s,]+|[\s,]+$/g, '');
}

// A bracket that opens or closes on the other side of an item ("(A, B, etc.)") belongs to the
// list of items, not to the remark next to it.
function withoutOpenBracket(remark) {
  const opening = remark.split('(').length;
  const closing = remark.split(')').length;
  if (closing > opening && remark.endsWith(')')) return remark.slice(0, -1).trimEnd();
  if (opening > closing && remark.startsWith('(')) return remark.slice(1).trimStart();
  return remark;
}

// A plain link stands like an item when nothing but "/", a comma or the word "or" lies
// between it and the item before, or when it follows that item on the same line.
function standsLikeItem(textBefore) {
  const signs = textBefore.replace(/\bor\b:?/gi, '/').replaceAll(' ', '');
  if (signs.replaceAll(BREAK, '').replace(/[/,]/g, '') !== '') return false;
  return /[/,]/.test(signs) || !signs.includes(BREAK);
}

// Whether the running text behind an item has begun another alternative that is no item: a
// sign that separates, and words behind it ("/ Any arrow"). A remark in brackets that follows
// speaks of those words ("/ Any arrow (if using Venator bow)"), not of the item before them.
function beginsOtherAlternative(running) {
  const text = running.replaceAll(BREAK, ' ').trimStart();
  return /^[/+&>]/.test(text) && hasWord(text);
}

const newAlt = (wikiName, file) => ({ wikiName, file, annotations: [], marks: 0, notes: [] });

// cellHtml: one cell of the bucket.
// → { parts: [{ tiers: [{ alts: [{ wikiName, file, annotations, marks, notes: [] }] }] }], lead, text }
// `marks` counts the footnote placeholders that belong to the item: those behind it, and for
// the first item also those before it. `lead` is text before the first item. A cell without
// any item has parts [] and its plain text in `text`; every other cell has text null.
export function parseBucketCell(cellHtml) {
  const cell = typeof cellHtml === 'string' ? cellHtml : '';
  const tokens = itemTokens(cell);
  if (tokens.length === 0) {
    const whole = reduce(cell);
    return { parts: [], lead: null, text: readable(whole.text, whole.links) };
  }

  const before = reduce(cell.slice(0, tokens[0].start));
  // What only opens the list of items ("Any cape with stats (") is not part of the lead.
  const lead = readable(before.text, before.links).replace(/[\s/+&>,(]+$/, '');

  let tier = { alts: [] };
  let part = { tiers: [tier] };
  const parts = [part];

  tokens.forEach((token, at) => {
    let owner = newAlt(token.wikiName, token.file);
    tier.alts.push(owner);
    if (at === 0) owner.marks = countNotes(before.text);

    const last = at === tokens.length - 1;
    const behind = reduce(cell.slice(token.end, last ? cell.length : tokens[at + 1].start));
    const say = (text) => {
      const remark = withoutOpenBracket(readable(text, behind.links));
      if (hasWord(remark)) owner.annotations.push(remark);
    };

    // Running text since the last item; remarks, tags and footnotes are taken out of it.
    let running = '';
    let from = 0;
    for (const piece of behind.text.matchAll(PIECE)) {
      running += behind.text.slice(from, piece.index);
      from = piece.index + piece[0].length;
      owner.marks += countNotes(piece[0]);

      if (piece[2] === undefined) {
        if (piece[0] === NOTE) continue;
        // A bracket behind words that are another alternative stays with those words. Its
        // footnote was counted above and is not kept twice.
        if (piece[1] !== undefined && beginsOtherAlternative(running)) running += piece[0].replaceAll(NOTE, '');
        else say(piece[1] ?? piece[0]);
        continue;
      }
      const link = behind.links[Number(piece[2])];
      if (link.target === '' || !standsLikeItem(running)) {
        running += piece[0];
        continue;
      }
      // A link that names an item already in the tier is the label of its picture.
      const shown = tier.alts.findLast((alt) => sameName(alt.wikiName, link.target));
      owner = shown ?? newAlt(link.target, null);
      if (!shown) tier.alts.push(owner);
      running = '';
    }
    running = (running + behind.text.slice(from)).replaceAll(BREAK, ' ');
    say(remarkIn(running, !last));
    if (last) return;

    const separator = separatorOf(running);
    if (separator !== 'alt') tier = { alts: [] };
    if (separator === 'part') {
      part = { tiers: [tier] };
      parts.push(part);
    } else if (separator === 'tier') {
      part.tiers.push(tier);
    }
  });

  return { parts, lead: hasWord(lead) ? lead : null, text: null };
}

const NOTE_TEMPLATES = ['efn', 'refn', 'NamedRef'];
const REF_TAG = /<ref\b([^<>]*?)(\/)?>/gi;
const REF_ELEMENT = /<ref\b[^<>]*?(?:\/>|>[\s\S]*?<\/ref\s*>)/gi;

// A footnote name as written in a template parameter or a tag attribute, without its quotes.
function noteName(value) {
  const name = typeof value === 'string' ? value.trim().replace(/^(["'])(.*)\1$/, '$2').trim() : '';
  return name === '' ? null : name;
}

// The plain text of a footnote. A footnote inside it is a note of its own and no part of it.
const noteText = (body) => plainText(body.replace(REF_ELEMENT, ''));

// → every footnote construct of a text as { start, end, name, body }, in order of appearance.
// {{efn}} and {{refn}} carry their text as the first unnamed parameter; {{NamedRef|X}} and a
// self-closed <ref name=X /> only point at a definition.
function noteConstructs(text) {
  const found = findTemplates(text, NOTE_TEMPLATES).map((template) => {
    const [first, second] = template.positional;
    const pointer = template.name === 'NamedRef';
    return {
      start: template.start,
      end: template.end,
      name: noteName(pointer ? first || template.named.name : template.named.name),
      body: (pointer ? second : first || template.named['1']) ?? '',
    };
  });

  for (const tag of text.matchAll(REF_TAG)) {
    const attribute = /\bname\s*=\s*("[^"]*"|'[^']*'|[^\s"'/]+)/i.exec(tag[1]);
    const name = noteName(attribute?.[1]);
    const open = tag.index + tag[0].length;
    if (tag[2]) {
      found.push({ start: tag.index, end: open, name, body: '' });
      continue;
    }
    const close = /<\/ref\s*>/gi;
    close.lastIndex = open;
    const closing = close.exec(text);
    // An opening tag that never closes is text on the wiki, not a footnote.
    if (closing) found.push({ start: tag.index, end: close.lastIndex, name, body: text.slice(open, closing.index) });
  }
  return found.sort((a, b) => a.start - b.start);
}

// pageText: the wikitext of a page after stripInert().
// → Map<name, text>: the plain text of every named footnote defined anywhere on the page. The
// first definition of a name is the one the wiki shows.
export function namedFootnotes(pageText) {
  const named = new Map();
  for (const construct of noteConstructs(typeof pageText === 'string' ? pageText : '')) {
    if (construct.name === null || construct.body.trim() === '' || named.has(construct.name)) continue;
    named.set(construct.name, noteText(construct.body));
  }
  return named;
}

// wikitextCell: one parameter value of {{Recommended equipment}}. named: from namedFootnotes().
// → [{ text, name: string|null }], one per footnote of the cell in order of appearance. A
// construct without text of its own takes the text its name has on the page; a name that is
// defined nowhere gives no note. A footnote inside another one belongs to that one.
export function cellFootnotes(wikitextCell, named) {
  const defined = named instanceof Map ? named : new Map();
  const notes = [];
  let end = 0;
  for (const construct of noteConstructs(typeof wikitextCell === 'string' ? wikitextCell : '')) {
    if (construct.start < end) continue;
    end = construct.end;
    if (construct.body.trim() !== '') notes.push({ text: noteText(construct.body), name: construct.name });
    else if (defined.has(construct.name)) notes.push({ text: defined.get(construct.name), name: construct.name });
  }
  return notes;
}

// cell: from parseBucketCell(). notes: from cellFootnotes() for the same table, slot and row.
// → a new cell with `notes` filled. When there are as many notes as placeholders, the k-th
// note goes to the item its placeholder belongs to; otherwise every note goes to the cell's
// first item. A note without text is counted and then left out.
export function attachFootnotes(cell, notes) {
  const given = Array.isArray(notes) ? notes : [];
  const marks = cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts.map((alt) => alt.marks)));
  const aligned = given.length === marks.reduce((sum, count) => sum + count, 0);

  let next = 0;
  let first = true;
  const notesFor = (alt) => {
    const own = aligned ? given.slice(next, next + alt.marks) : first ? given : [];
    next += alt.marks;
    first = false;
    return own.filter((note) => note.text !== '').map((note) => ({ text: note.text, name: note.name ?? null }));
  };

  return {
    parts: cell.parts.map((part) => ({
      tiers: part.tiers.map((tier) => ({
        alts: tier.alts.map((alt) => ({ ...alt, annotations: [...alt.annotations], notes: notesFor(alt) })),
      })),
    })),
    lead: cell.lead,
    text: cell.text,
  };
}
