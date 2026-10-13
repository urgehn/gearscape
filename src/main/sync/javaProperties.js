// Parser for Java .properties text with the rules of java.util.Properties.load(Reader).
// RuneLite saves its configuration with Properties.store, so keys and values arrive
// escaped. This module turns them back into plain strings and does nothing else.

const BACKSLASH = '\\';

const isBlank = (c) => c === ' ' || c === '\t' || c === '\f';

function dropLeadingBlanks(line) {
  let start = 0;
  while (start < line.length && isBlank(line[start])) start++;
  return line.slice(start);
}

function endsWithOddBackslashes(line) {
  let count = 0;
  for (let i = line.length - 1; i >= 0 && line[i] === BACKSLASH; i--) count++;
  return count % 2 === 1;
}

function unescape(raw) {
  if (!raw.includes(BACKSLASH)) return raw;
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c !== BACKSLASH) {
      out += c;
      continue;
    }
    const next = raw[++i];
    if (next === undefined) break;
    if (next === 'u') {
      const hex = raw.slice(i + 1, i + 5);
      // Same refusal and wording as Java. The message carries no file content.
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error('Malformed \\uxxxx encoding.');
      out += String.fromCharCode(parseInt(hex, 16));
      i += 4;
    } else if (next === 't') out += '\t';
    else if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 'f') out += '\f';
    else out += next;
  }
  return out;
}

/**
 * @param {string} text  contents of a .properties file
 * @param {(key: string) => boolean} [keyFilter]  asked once per entry with the unescaped key;
 *   when it returns false the entry's value is neither unescaped nor stored
 * @returns {Map<string, string>}
 */
export function parseJavaProperties(text, keyFilter) {
  const entries = new Map();
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const lines = text.split(/\r\n|\r|\n/);

  for (let i = 0; i < lines.length; i++) {
    let line = dropLeadingBlanks(lines[i]);
    if (line === '' || line[0] === '#' || line[0] === '!') continue;

    // An odd number of trailing backslashes continues the entry on the next line.
    while (endsWithOddBackslashes(line)) {
      line = line.slice(0, -1);
      if (i + 1 >= lines.length) break;
      line += dropLeadingBlanks(lines[++i]);
    }

    // The key ends at the first unescaped '=', ':' or blank.
    let pos = 0;
    let escaped = false;
    for (; pos < line.length; pos++) {
      const c = line[pos];
      if (escaped) escaped = false;
      else if (c === BACKSLASH) escaped = true;
      else if (c === '=' || c === ':' || isBlank(c)) break;
    }
    const key = unescape(line.slice(0, pos));
    if (keyFilter && !keyFilter(key)) continue;

    while (pos < line.length && isBlank(line[pos])) pos++;
    if (pos < line.length && (line[pos] === '=' || line[pos] === ':')) {
      pos++;
      while (pos < line.length && isBlank(line[pos])) pos++;
    }
    entries.set(key, unescape(line.slice(pos)));
  }
  return entries;
}
