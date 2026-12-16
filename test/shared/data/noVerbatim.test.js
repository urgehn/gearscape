// The shipped bundle carries no verbatim OSRS Wiki prose (licensing remediation "2A"): the wiki text
// is CC BY-NC-SA 3.0, whose NonCommercial term does not fit a paid product. This guard walks every
// shipped data file and fails if a quote, a wear sentence, a wear wiki note, or a fat evidence entry
// ever creeps back in. The second half proves that missing evidence never passes in silence: a slot
// the sidecar does not fill stays stripped, and the validators then fail loudly.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyEvidence, DATA_DIR, splitEvidence, STRIP_KEYS, withEvidence } from '../../../scripts/data/evidence.mjs';
import { tables } from '../../../src/shared/data/index.js';
import { validateBossPrayers } from '../../../src/shared/data/validate.js';
import { fullTable } from './fullTables.js';

const FILES = readdirSync(DATA_DIR).filter((file) => file.endsWith('.json')).sort();
const read = (file) => JSON.parse(readFileSync(path.join(DATA_DIR, file), 'utf8'));

// Visits every plain object in the tree, with the path of keys and array indices that reached it.
function eachObject(node, prefix, visit) {
  if (Array.isArray(node)) {
    node.forEach((item, index) => eachObject(item, [...prefix, index], visit));
    return;
  }
  if (node === null || typeof node !== 'object') return;
  visit(node, prefix);
  for (const [key, value] of Object.entries(node)) eachObject(value, [...prefix, key], visit);
}

const keysWhere = (file, keys) => {
  const found = [];
  eachObject(read(file), [], (obj, prefix) => {
    for (const key of keys) if (Object.hasOwn(obj, key)) found.push([...prefix, key].join('.'));
  });
  return found;
};

describe('the shipped data carries no verbatim wiki prose', () => {
  // No file, prose-bearing or not, holds a standalone quote or a wear sentence anywhere.
  it.each(FILES)('%s holds no quote and no sentence', (file) => {
    expect(keysWhere(file, ['quote', 'sentence'])).toEqual([]);
  });

  // Each prose file holds none of the keys the strip takes out: the quotes, and for the wear
  // requirements the sentences and the wiki notes (the boss-prayers and item-equivalents notes, which
  // are GearScape's own wording, are not stripped and so are not named here).
  it.each(Object.keys(STRIP_KEYS))('%s holds none of its stripped keys', (file) => {
    expect(keysWhere(file, STRIP_KEYS[file])).toEqual([]);
  });

  // Every wiki-evidence entry was reduced from { page, quote } to { page } alone. Only the prose
  // files carry that kind of evidence; death-items.json has an unrelated `evidence` of coded refs.
  it.each(Object.keys(STRIP_KEYS))('%s: every evidence entry is only { page }', (file) => {
    const bad = [];
    eachObject(read(file), [], (obj, prefix) => {
      if (!Array.isArray(obj.evidence)) return;
      obj.evidence.forEach((entry, index) => {
        if (entry === null || typeof entry !== 'object' || Object.keys(entry).join(',') !== 'page') bad.push([...prefix, 'evidence', index].join('.'));
      });
    });
    expect(bad).toEqual([]);
  });
});

describe('missing evidence fails validation loudly', () => {
  it('the whole boss-prayers table passes, and a part whose quote is not restored fails', () => {
    const full = fullTable('bossPrayers');
    expect(validateBossPrayers(full, { bossKeys: tables.bossKeys })).toEqual([]);

    // Put every quote back but the first: that one part stays stripped, as a hole in the sidecar would
    // leave it, and the shape check names it.
    const { stripped, entries } = splitEvidence('boss-prayers.json', full);
    const short = applyEvidence('boss-prayers.json', stripped, entries.slice(1));
    const problems = validateBossPrayers(short, { bossKeys: tables.bossKeys });
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.some((problem) => /the quote is \d+ to \d+ characters of the page/.test(problem))).toBe(true);
  });

  it('reconstruction throws when the sidecar is not there', () => {
    const { stripped } = splitEvidence('boss-prayers.json', fullTable('bossPrayers'));
    const absent = path.join(DATA_DIR, 'there-is-no-sidecar-here.json');
    expect(() => withEvidence('boss-prayers.json', stripped, absent)).toThrow(/sidecar/i);
  });
});
