// Wikitext tools for the page and cell parsers (amendment section 5, opening and 5.6): removal
// of the parts the wiki does not render, a balanced template scan with parameters, the heading
// path and the tab a position lies in, the cut of a text into the templates, links and words
// that stand side by side in it, and the reduction of markup to plain text.
//
// stripInert() comes first. Every other function expects text that went through it, so a
// template name inside a comment is never taken for a template.

const INERT = /<!--[\s\S]*?(?:-->|$)|<(nowiki|pre)\b(?:[^>]*[^>/])?>[\s\S]*?<\/\1\s*>/gi;

// → the text without <!-- … --> (an unclosed comment runs to the end) and without <nowiki> and
// <pre> elements. A self-closed <nowiki/> holds nothing and stays.
export function stripInert(text) {
  return typeof text === 'string' ? text.replace(INERT, '') : '';
}

// A template name as the wiki compares it: the case of the first letter does not count, and an
// underscore is a space.
function templateKey(name) {
  const tidy = String(name).replace(/[_\s]+/g, ' ').trim();
  return tidy.charAt(0).toLowerCase() + tidy.slice(1);
}

// → the index after the '}}' that closes the '{{' at `start`, or -1 when it never closes.
// With '[' and ']' it is the ']]' that closes a '[['.
function closeOf(text, start, open = '{', close = '}') {
  let depth = 0;
  for (let i = start; i < text.length - 1; i += 1) {
    if (text[i] === open && text[i + 1] === open) {
      depth += 1;
      i += 1;
    } else if (text[i] === close && text[i + 1] === close) {
      depth -= 1;
      i += 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

// Splits the inside of a template at every '|' that stands outside nested {{ }} and [[ ]].
function splitTopLevel(inner) {
  const pieces = [];
  let braces = 0;
  let brackets = 0;
  let from = 0;
  for (let i = 0; i < inner.length; i += 1) {
    const pair = inner.slice(i, i + 2);
    if (pair === '{{' || pair === '}}' || pair === '[[' || pair === ']]') {
      if (pair === '{{') braces += 1;
      else if (pair === '}}') braces = Math.max(0, braces - 1);
      else if (pair === '[[') brackets += 1;
      else brackets = Math.max(0, brackets - 1);
      i += 1;
    } else if (inner[i] === '|' && braces === 0 && brackets === 0) {
      pieces.push(inner.slice(from, i));
      from = i + 1;
    }
  }
  pieces.push(inner.slice(from));
  return pieces;
}

// A parameter is named when a '=' stands before any '{{' or '[[' of it. The last value of a
// name wins, as on the wiki.
function readParameters(pieces) {
  const named = {};
  const positional = [];
  for (const piece of pieces) {
    const equals = piece.indexOf('=');
    const nested = piece.search(/\{\{|\[\[/);
    if (equals >= 0 && (nested < 0 || equals < nested)) named[piece.slice(0, equals).trim()] = piece.slice(equals + 1).trim();
    else positional.push(piece.trim());
  }
  return { named, positional };
}

// The name of the template that opens at the start of `text`: what stands between '{{' and the
// first '|' or the closing '}}'.
const TEMPLATE_HEAD = /^\{\{([^{}|[\]<>]*)(?=\||\}\})/;

// names: one template name or a list of them.
// → [{ name, start, end, source, named: { [key]: string }, positional: [string] }] in document
// order, nested ones included. `name` is the entry of `names` that matched, `source` the text
// from '{{' to '}}'. positional keeps empty strings, so its index + 1 is the parameter number.
// An opening that never closes is skipped: "{{{plink|Guardian boots}}" stands on a real page.
export function findTemplates(text, names) {
  const wanted = new Map((Array.isArray(names) ? names : [names]).map((name) => [templateKey(name), name]));
  const found = [];
  if (typeof text !== 'string') return found;

  for (let start = text.indexOf('{{'); start >= 0; start = text.indexOf('{{', start + 1)) {
    const head = TEMPLATE_HEAD.exec(text.slice(start, start + 200));
    const name = head ? wanted.get(templateKey(head[1])) : undefined;
    if (name === undefined) continue;
    const end = closeOf(text, start);
    if (end < 0) continue;

    const source = text.slice(start, end);
    const [, ...pieces] = splitTopLevel(source.slice(2, -2));
    found.push({ name, start, end, source, ...readParameters(pieces) });
  }
  return found;
}

// A link as a piece of topLevel(): its target without a leading colon and with '_' as a space.
// A picture is a piece of its own kind; it links to no page. The namespace is read before the
// colon is taken off: "[[:File:X.png]]" is a link to the page of the file, as on the wiki, and
// shows no picture.
function linkPiece(inner) {
  const parts = splitTopLevel(inner);
  const written = parts[0].replace(/[_\s]+/g, ' ').trim();
  if (/^(?:file|image)\s*:/i.test(written)) return { kind: 'file', target: written };
  const target = written.replace(/^:\s*/, '');
  return { kind: 'link', target, label: (parts.length > 1 ? parts.at(-1).trim() : '') || target };
}

// → the text cut into what stands side by side in it, in order and without a gap:
//   { kind: 'template', start, end, source, name, named, positional }   name as written, tidied
//   { kind: 'link', start, end, source, target, label }                 [[target|label]], the label as written
//   { kind: 'file', start, end, source, target }                        a picture, its caption inside
//   { kind: 'text', start, end, source }                                everything between them
// What stands inside a template or a link is part of that piece. An opening that never closes
// is text. [] for an empty text and for anything that is no text.
export function topLevel(text) {
  const pieces = [];
  if (typeof text !== 'string') return pieces;
  let from = 0;
  const textUpTo = (end) => {
    if (end > from) pieces.push({ kind: 'text', start: from, end, source: text.slice(from, end) });
  };

  for (let start = 0; start < text.length - 1; start += 1) {
    const template = text.startsWith('{{', start);
    if (!template && !text.startsWith('[[', start)) continue;
    // Two braces that open no template name ("{{{plink|…}}") are text; the next two may open one.
    const head = template ? TEMPLATE_HEAD.exec(text.slice(start, start + 200)) : null;
    const end = !template ? closeOf(text, start, '[', ']') : head ? closeOf(text, start) : -1;
    if (end < 0) continue;

    const source = text.slice(start, end);
    textUpTo(start);
    if (template) {
      const [, ...parameters] = splitTopLevel(source.slice(2, -2));
      pieces.push({ kind: 'template', start, end, source, name: head[1].replace(/[_\s]+/g, ' ').trim(), ...readParameters(parameters) });
    } else {
      const { kind, ...link } = linkPiece(source.slice(2, -2));
      pieces.push({ kind, start, end, source, ...link });
    }
    from = end;
    start = end - 1;
  }
  textUpTo(text.length);
  return pieces;
}

const HEADING = /^(={2,6})[ \t]*(.+?)[ \t]*\1[ \t]*$/gm;

// → the titles of the headings a position lies under, outermost first, as plain text.
// A heading of level n closes every open heading of level n or deeper.
export function headingPathAt(text, index) {
  const open = [];
  if (typeof text !== 'string') return [];
  for (const match of text.matchAll(HEADING)) {
    if (match.index >= index) break;
    const level = match[1].length;
    while (open.length > 0 && open.at(-1).level >= level) open.pop();
    open.push({ level, title: plainText(match[2]) });
  }
  return open.map((heading) => heading.title);
}

// The text with everything inside {{…}} and [[…]] blanked out, at the same length: what is
// left of a wiki table are its own row and cell marks.
function withoutNested(text) {
  const out = [];
  const open = [];
  for (let i = 0; i < text.length; i += 1) {
    const two = text.slice(i, i + 2);
    if (two === '{{' || two === '[[') {
      open.push(two === '{{' ? '}}' : ']]');
      out.push('  ');
      i += 1;
    } else if (open.length > 0 && two === open.at(-1)) {
      open.pop();
      out.push('  ');
      i += 1;
    } else {
      out.push(open.length > 0 ? ' ' : text[i]);
    }
  }
  return out.join('');
}

// The cells of one row of a wiki table, as [from, to] ranges of its text. A line that begins
// with "|" or "!" starts a cell; "||" and "!!" start another on the same line.
function cellRanges(row) {
  const starts = [];
  for (const match of row.matchAll(/^[|!](?![-}+])|\|\||!!/gm)) starts.push({ mark: match.index, from: match.index + match[0].length });
  return starts.map((start, i) => ({ header: /^!/.test(row.slice(start.mark, start.mark + 2)), from: start.from, to: starts[i + 1]?.mark ?? row.length }));
}

// → the header of the column of a wiki table that a position stands in, as plain text; null
// outside a table, in a table that has no single row of header cells above the position, and
// in a column that row has no cell for. A page that sets five worn sets side by side under
// "!Minimum !Standard !Bowfa !DHCB !Max" names each of them this way.
export function columnHeadAt(text, index) {
  if (typeof text !== 'string' || !Number.isInteger(index) || index < 0 || index > text.length) return null;
  const masked = withoutNested(text);

  // The innermost table that is open at the position.
  const open = [];
  for (const match of masked.slice(0, index).matchAll(/^\{\||^\|\}/gm)) {
    if (match[0] === '{|') open.push(match.index);
    else open.pop();
  }
  if (open.length === 0) return null;
  const from = open.at(-1);
  // Its rows up to the position; the first line holds the attributes of the table.
  const firstLine = masked.indexOf('\n', from);
  if (firstLine === -1 || firstLine >= index) return null;
  const rows = [];
  let at = firstLine;
  for (const match of masked.slice(firstLine, index).matchAll(/^\|-.*$/gm)) {
    rows.push({ from: at, to: firstLine + match.index });
    at = firstLine + match.index + match[0].length;
  }
  rows.push({ from: at, to: index });

  const cellsOf = (row) => cellRanges(masked.slice(row.from, row.to)).map((cell) => ({ ...cell, from: row.from + cell.from, to: row.from + cell.to }));
  const current = cellsOf(rows.at(-1));
  const headerRows = rows.slice(0, -1).map(cellsOf).filter((cells) => cells.some((cell) => cell.header));
  if (headerRows.length !== 1 || current.length === 0 || current.some((cell) => cell.header)) return null;

  const head = headerRows[0][current.length - 1];
  if (!head) return null;
  // 'style="…" | Label': what stands before a single bar are attributes of the cell.
  const bar = masked.slice(head.from, head.to).lastIndexOf('|');
  return plainText(text.slice(bar === -1 ? head.from : head.from + bar + 1, head.to)) || null;
}

// Every <tabber> element as { order, from, to }: its place among the openings of the text and
// the range of its content. An opening without a closing tag is no element.
function tabbers(text) {
  const elements = [];
  const open = [];
  let order = 0;
  for (const match of text.matchAll(/<tabber\b[^>]*>|<\/tabber\s*>/gi)) {
    if (match[0][1] !== '/') {
      open.push({ order, from: match.index + match[0].length });
      order += 1;
    } else if (open.length > 0) {
      elements.push({ ...open.pop(), to: match.index });
    }
  }
  return elements;
}

// → { tabber, tab, label } of the innermost <tabber> a position lies in, or null outside one.
// `tabber` counts the <tabber openings before this one, `tab` the tabs before this one. Tabs are
// separated by lines that contain '|-|'; a tab's label is its text before the first '='.
export function tabAt(text, index) {
  if (typeof text !== 'string') return null;
  const all = tabbers(text);
  const around = all.filter((element) => element.from <= index && index < element.to);
  if (around.length === 0) return null;
  const inner = around.reduce((best, element) => (element.from > best.from ? element : best));

  // A '|-|' line of a tabber nested in this one separates that one's tabs, not these.
  const nested = all.filter((element) => element.from > inner.from && element.to < inner.to);
  const content = text.slice(inner.from, inner.to);
  const starts = [0];
  for (const line of content.matchAll(/^.*\|-\|.*$/gm)) {
    const at = inner.from + line.index;
    if (!nested.some((element) => element.from <= at && at < element.to)) starts.push(line.index + line[0].indexOf('|-|') + 3);
  }

  const tab = starts.findLastIndex((start) => inner.from + start <= index);
  const own = content.slice(starts[tab], starts[tab + 1]);
  return { tabber: inner.order, tab, label: own.includes('=') ? own.slice(0, own.indexOf('=')).trim() : '' };
}

// Removes every balanced {{ … }}. Braces that do not pair up stay as the wiki wrote them.
function dropTemplates(text) {
  let out = '';
  let from = 0;
  for (let start = text.indexOf('{{'); start >= 0;) {
    const end = closeOf(text, start);
    if (end < 0) {
      start = text.indexOf('{{', start + 1);
    } else {
      out += text.slice(from, start);
      from = end;
      start = text.indexOf('{{', end);
    }
  }
  return out + text.slice(from);
}

// A picture has no text of its own: it is its alt text when the wiki gave one, else nothing.
function linkText(inner) {
  const [target, ...rest] = inner.split('|');
  if (/^\s*(?:file|image)\s*:/i.test(target)) {
    const alt = rest.find((part) => /^\s*alt\s*=/i.test(part));
    return alt ? alt.slice(alt.indexOf('=') + 1) : '';
  }
  return rest.length > 0 ? rest.at(-1) : target.replace(/^\s*:/, '');
}

// Links from the inside out, so a link in a picture caption goes with its picture. A link to
// another site is its label, or nothing when it has none.
function dropLinks(text) {
  let out = text;
  for (let pass = 0; pass < 4 && out.includes('[['); pass += 1) {
    out = out.replace(/\[\[([^[\]]*)\]\]/g, (_, inner) => linkText(inner));
  }
  return out.replace(/\[(?:https?:)?\/\/[^\s[\]]+([^[\]]*)\]/gi, '$1');
}

// Again and again, because removing a tag can bring the two halves of another one together.
function dropTags(text) {
  let out = text;
  for (let before = null; before !== out;) {
    before = out;
    out = out.replace(/<\/?[a-z][^<>]*>/gi, '');
  }
  return out;
}

const ENTITIES = new Map([['amp', '&'], ['gt', '>'], ['lt', '<'], ['nbsp', ' '], ['quot', '"']]);

// Once, so "&amp;lt;" stays "&lt;". An entity outside the list stays as written.
function decodeEntities(text) {
  return text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (entity, decimal, hex, name) => {
    if (name !== undefined) return ENTITIES.get(name.toLowerCase()) ?? entity;
    const code = decimal !== undefined ? Number(decimal) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

// → the text a reader sees: [[A|B]] is B and [[A]] is A, templates, tags and bold and italic
// quote marks are gone, entities are decoded, and all white space is single spaces.
// The result is text, never markup: what looks like a tag after decoding is removed as well.
export function plainText(wikitext) {
  if (typeof wikitext !== 'string') return '';
  const text = dropLinks(dropTemplates(wikitext)).replace(/<\/?br\b[^<>]*>/gi, ' ');
  return dropTags(decodeEntities(dropTags(text)))
    .replace(/'{2,}/g, '')
    // Zero-width characters, and control characters such as the DEL around a strip marker.
    .replace(/[\u200b-\u200d\u2060\u0000-\u0008\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
