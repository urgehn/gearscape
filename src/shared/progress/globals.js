// The wiki's globals (stage 3b part 1 plan D16, 5.3): numbers a page writes as the template
// {{Globals|<key>}} ("ca easy points", "quest points"), which its wikitext holds without the
// number. The number comes from the wiki's own expansion of the template (R4 saved it; the
// datasets load it beside the pages), handed to the readers as { [key]: number|null }. A key the
// caller does not give, or one the wiki could not expand (null), is not known: the reader says so
// and never puts a number of its own in its place.

import { findTemplates, plainText, stripInert } from '../setup/wikitext.js';

const TEMPLATE = 'Globals';
// A number as a page writes it in a cell: "41", "1,100".
const PLAIN_NUMBER = /^\d{1,3}(?:,\d{3})+$|^\d+$/;

// A key as the wiki compares it: single spaces, case not counted.
const keyOf = (key) => String(key).replace(/[_\s]+/g, ' ').trim().toLowerCase();

// wikitext: a page or a part of one. → the keys of every {{Globals|<key>}} it writes, each once,
// in the order they first stand, as written: what a loader asks the wiki to expand.
export function globalKeys(wikitext) {
  const keys = [];
  const seen = new Set();
  for (const template of findTemplates(stripInert(typeof wikitext === 'string' ? wikitext : ''), TEMPLATE)) {
    const key = String(template.positional[0] ?? '').replace(/[_\s]+/g, ' ').trim();
    if (key === '' || seen.has(keyOf(key))) continue;
    seen.add(keyOf(key));
    keys.push(key);
  }
  return keys;
}

// cell: the wikitext of a cell or of a template parameter. globals: { [key]: number|null } or null.
// → { value, key }: value the number the cell writes, as a plain number ("1,100") or as the first
// {{Globals|<key>}} in it whose number `globals` holds; null where it writes neither, or a global
// that is not known. key: that global's key as written, null where the cell writes none.
export function cellNumber(cell, globals = null) {
  const text = stripInert(typeof cell === 'string' ? cell : '');
  const [template] = findTemplates(text, TEMPLATE);
  if (template !== undefined) {
    const key = String(template.positional[0] ?? '').replace(/[_\s]+/g, ' ').trim();
    const given = globals !== null && typeof globals === 'object'
      ? Object.entries(globals).find(([name]) => keyOf(name) === keyOf(key))?.[1]
      : undefined;
    return { value: Number.isFinite(given) ? given : null, key };
  }
  const plain = plainText(text);
  return { value: PLAIN_NUMBER.test(plain) ? Number(plain.replaceAll(',', '')) : null, key: null };
}
