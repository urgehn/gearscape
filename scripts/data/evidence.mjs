// The wiki-evidence split (licensing remediation "2A"). The shipped curated tables of
// src/shared/data must carry no verbatim wiki prose: the OSRS Wiki text is CC BY-NC-SA 3.0, whose
// NonCommercial term does not fit a paid product. So the prose each table was validated against —
// every `quote`, the wear requirements' `sentence` and their wiki `note` — is kept out of the
// bundle in an evidence sidecar, and put back only at build and test time, before the validators
// run. The app never reads any of these fields at run time (only `evidence[0].page`, kept here).
//
// This module is BUILD/TEST ONLY. It lives outside src/, so webpack never bundles it, and the
// sidecar it reads and writes lives outside src/ too (see SIDECAR_PATH), gitignored and never
// committed. The invariant the tests pin: applyEvidence(file, ...splitEvidence(file, table))
// deep-equals the original table. Reconstruction is exact, nulls included, so a validator that ran
// against the whole table before still runs against the same whole table now.
//
// Missing evidence never passes in silence: a slot the sidecar does not fill stays stripped, and the
// shape checks of validate.js then fail loudly ("evidence must be a list of { page, quote }", "a row
// that says requirement quotes its sentence", "the quote is N to M characters of the page"). read
// readSidecar() and withEvidence() throw when the sidecar itself is missing.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// The repository root as seen from scripts/data (this file), and the shipped data folder.
export const REPO_ROOT = path.resolve(HERE, '../..');
export const DATA_DIR = path.join(REPO_ROOT, 'src/shared/data');

// The keys each shipped file carries wiki prose in, which must be stripped from the bundle. Every
// file not named here has no prose: splitEvidence leaves it whole. `note` is stripped only from the
// wear requirements (the wiki's own supplementary words); the `note` of boss-prayers.json and
// item-equivalents.json, and of death-items.json, is GearScape's own wording and stays.
export const STRIP_KEYS = Object.freeze({
  'boss-prayers.json': ['quote'],
  'equipment-sets.json': ['quote'],
  'item-conditions.json': ['quote'],
  'milestones.json': ['quote'],
  'skilling.json': ['quote'],
  'slayer-combat-classes.json': ['quote'],
  'transports.json': ['quote'],
  'wear-requirements.json': ['sentence', 'note'],
});

// Every shipped data file that carries prose, by its name.
export const PROSE_FILES = Object.freeze(Object.keys(STRIP_KEYS));

// Where the evidence sidecar lives: outside src/ (webpack never imports it) and gitignored, so it is
// never committed and never in the public repo. GEARSCAPE_WIKI_EVIDENCE overrides the path, for a
// copy kept right out of the working tree; the default sits at the repo root under evidence/.
export function sidecarPath() {
  const override = process.env.GEARSCAPE_WIKI_EVIDENCE;
  if (typeof override === 'string' && override.trim() !== '') return path.resolve(override.trim());
  return path.join(REPO_ROOT, 'evidence', 'wiki-evidence.json');
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Walks `node`, removing every key of `keys` wherever it stands (in objects, at any depth, inside
// arrays too), and records what it removed. → entries: [{ path, value }], path the keys and array
// indices from the table root to the removed field, value what stood there (a string, or null).
// The walk mutates `node`; callers pass a deep clone. Entries come out in a stable depth-first order.
function stripInto(node, keys, prefix, entries) {
  if (Array.isArray(node)) {
    node.forEach((item, index) => stripInto(item, keys, [...prefix, index], entries));
    return;
  }
  if (!isPlainObject(node)) return;
  // Record and delete the stripped keys first, then recurse into what is left.
  for (const key of keys) {
    if (Object.hasOwn(node, key)) {
      entries.push({ path: [...prefix, key], value: node[key] });
      delete node[key];
    }
  }
  for (const [key, value] of Object.entries(node)) {
    stripInto(value, keys, [...prefix, key], entries);
  }
}

// file: a shipped file name (STRIP_KEYS). table: its parsed contents. → { stripped, entries }:
// `stripped` is `table` without its prose, `entries` the removed fields (splitEvidence does not
// mutate `table`). A file with no prose comes back whole, with no entries.
export function splitEvidence(file, table) {
  const keys = STRIP_KEYS[file] ?? [];
  const stripped = structuredClone(table);
  const entries = [];
  if (keys.length > 0) stripInto(stripped, keys, [], entries);
  return { stripped, entries };
}

// Sets `value` at `path` in `root`, which must already hold every step but the last. Throws when a
// step is missing (the sidecar and the stripped file have drifted apart) or when the last step is
// already there (the field was never stripped).
function setAt(root, pathKeys, value, file) {
  let node = root;
  for (let at = 0; at < pathKeys.length - 1; at += 1) {
    const step = pathKeys[at];
    if (!(node !== null && typeof node === 'object' && Object.hasOwn(node, step))) {
      throw new Error(`${file}: the evidence path [${pathKeys.join(', ')}] has no parent in the stripped table`);
    }
    node = node[step];
  }
  const last = pathKeys.at(-1);
  if (!(node !== null && typeof node === 'object')) {
    throw new Error(`${file}: the evidence path [${pathKeys.join(', ')}] has no parent in the stripped table`);
  }
  if (Object.hasOwn(node, last)) {
    throw new Error(`${file}: the field at [${pathKeys.join(', ')}] is already in the stripped table`);
  }
  node[last] = value;
}

// file: a shipped file name. stripped: its contents without prose. entries: the sidecar's records
// for that file ([{ path, value }]). → a deep clone of `stripped` with every recorded field put
// back, so the result deep-equals the table splitEvidence() was given. Throws on any drift.
export function applyEvidence(file, stripped, entries) {
  const full = structuredClone(stripped);
  for (const { path: pathKeys, value } of Array.isArray(entries) ? entries : []) {
    if (!Array.isArray(pathKeys) || pathKeys.length === 0) throw new Error(`${file}: an evidence record has no path`);
    setAt(full, pathKeys, value, file);
  }
  return full;
}

// Reads the whole sidecar: { [file]: entries }. Throws when it is not there, so a run without the
// evidence never slips through on stripped data.
export function readSidecar(at = sidecarPath()) {
  if (!existsSync(at)) {
    throw new Error(`the wiki-evidence sidecar is not at ${at}. Regenerate it with "node scripts/data/split-evidence.mjs" `
      + 'or by rebuilding the data from the saved wiki pages. Set GEARSCAPE_WIKI_EVIDENCE to point elsewhere.');
  }
  return JSON.parse(readFileSync(at, 'utf8'));
}

// Writes the whole sidecar, making its folder if need be.
export function writeSidecar(sidecar, at = sidecarPath()) {
  mkdirSync(path.dirname(at), { recursive: true });
  writeFileSync(at, `${JSON.stringify(sidecar, null, 2)}\n`);
}

// Replaces one file's records in the sidecar on disk and leaves the others alone, for a build script
// that regenerates a single table.
export function updateSidecar(file, entries, at = sidecarPath()) {
  const sidecar = existsSync(at) ? JSON.parse(readFileSync(at, 'utf8')) : {};
  sidecar[file] = entries;
  writeSidecar(sidecar, at);
}

// file: a shipped file name. stripped: its contents without prose. → the whole table, with the
// sidecar's prose put back. Throws when the sidecar, or this file's records in it, are missing, so a
// caller can never validate stripped data by accident. A file with no prose needs no records.
export function withEvidence(file, stripped, at = sidecarPath()) {
  const sidecar = readSidecar(at);
  const entries = sidecar[file];
  if (entries === undefined) {
    if (!(file in STRIP_KEYS)) return structuredClone(stripped);
    throw new Error(`the wiki-evidence sidecar at ${at} has no records for ${file}`);
  }
  return applyEvidence(file, stripped, entries);
}

// A read of a shipped file (relative to DATA_DIR) with its prose put back: how a validator gets the
// whole table from the stripped bundle and the sidecar.
export function readFullTable(file, dir = DATA_DIR, at = sidecarPath()) {
  const stripped = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
  return withEvidence(file, stripped, at);
}

// --- stripping the text, not just the data ----------------------------------------------------
//
// The shipped files are hand- and tool-formatted, some of them compact, so the prose is cut out of
// the text in place, leaving every other byte as it was. The cut is checked against splitEvidence()
// before it is trusted, so a slip can never write a malformed or wrongly-stripped file.

// A JSON string value (escapes and all) or null: what a prose field holds.
const VALUE = String.raw`(?:"(?:\\.|[^"\\])*"|null)`;

// The four shapes a `"key": value` member takes, so the cut keeps the layout of everything else:
// a whole line with a trailing comma (pretty), a last member after a comma and a newline (pretty),
// a member with a trailing comma on one line (compact), and a last member after a comma (compact).
function memberPatterns(key) {
  const k = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [
    new RegExp(`[ \\t]*"${k}"[ \\t]*:[ \\t]*${VALUE}[ \\t]*,[ \\t]*\\r?\\n`, 'g'),
    new RegExp(`,[ \\t]*\\r?\\n[ \\t]*"${k}"[ \\t]*:[ \\t]*${VALUE}(?=[ \\t]*\\r?\\n)`, 'g'),
    new RegExp(`"${k}"[ \\t]*:[ \\t]*${VALUE}[ \\t]*,[ \\t]*`, 'g'),
    new RegExp(`[ \\t]*,[ \\t]*"${k}"[ \\t]*:[ \\t]*${VALUE}`, 'g'),
  ];
}

// file: a shipped file name. rawText: the file as it stands. → { text, entries, stripped }: `text`
// is rawText with the prose cut out in place, `entries`/`stripped` as splitEvidence() gives them.
// Throws when the cut text does not parse to exactly the structural strip, so no bad file is written.
export function stripText(file, rawText) {
  const table = JSON.parse(rawText);
  const { stripped, entries } = splitEvidence(file, table);
  let text = rawText;
  for (const key of STRIP_KEYS[file] ?? []) {
    for (const pattern of memberPatterns(key)) text = text.replace(pattern, '');
  }
  const got = JSON.parse(text);
  if (JSON.stringify(got) !== JSON.stringify(stripped)) {
    throw new Error(`${file}: the in-place strip did not match the structural strip; nothing is safe to write`);
  }
  return { text, entries, stripped };
}
