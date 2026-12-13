// Cuts every file under test/fixtures/prayer/ from the saved wiki data of the prayer rulings
// (lead/rulings-prayer.md, "Sources"): the pages of the three protection prayers, whole, which the
// levels of src/shared/bosses/prayers.js are held to. The fixtures are committed; run this only to
// re-cut them:
//
//   node scripts/fixtures/cut-prayer-fixtures.mjs --saved <dir> [--out <dir>]
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout); --out
// defaults to test/fixtures/prayer. Nothing is fetched. The cut is deterministic: a second run
// changes no byte.
//
// The monster rows with what they attack with lie in test/fixtures/setup (monster-rows.json, cut by
// cut-setup-fixtures.mjs). The pages the table boss-prayers.json quotes are not cut: the tests hold
// the validator to pages of their own, and scripts/data/validate-curated.mjs holds the table to the
// saved pages.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSaved, savedRoot } from '../data/saved.mjs';
import { megabytes, withReadme, writeFiles } from './cut-setup-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.resolve(HERE, '../../test/fixtures/prayer');

// The pages, in the order of the file.
export const PROTECT_PAGES = ['Protect from Melee', 'Protect from Magic', 'Protect from Missiles'];

// The size limit test/shared/data/bossPrayers.test.js holds the folder to, in bytes (the README
// states it): the size measured on the first cut, 0.01 MB, with room for a page that grows.
export const PRAYER_FIXTURE_LIMIT = 30_000;

// When the pages were saved, by the date of the saved folder.
const FETCHED = '2026-12-12';

function cut(saved) {
  if (!(saved.prayerPages instanceof Map)) throw new Error('the saved data has no folder stage-3b/prayer-text: the pages of the prayer rulings are not saved');
  const missing = PROTECT_PAGES.filter((title) => !saved.prayerPages.has(title));
  if (missing.length > 0) throw new Error(`the saved data has no page "${missing.join('", "')}" in stage-3b/prayer-text`);
  return { pages: PROTECT_PAGES.map((title) => ({ title, content: saved.prayerPages.get(title).content })) };
}

function readme(data, size) {
  const lines = data.pages.map((page) => `| ${page.title} | ${page.content.length} |`);
  return `# Prayer fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0. Every file here is
cut from pages that were saved on ${FETCHED}; no test fetches anything. Do not edit a file by hand.
To cut them again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-prayer-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds ${size}. \`test/shared/data/bossPrayers.test.js\` keeps it under ${megabytes(PRAYER_FIXTURE_LIMIT)}.

**Nothing here is account data.** The file holds wiki pages, and no field of it is an account name,
a bank or an inventory.

## protect-pages.json

The wikitext of the pages of the three protection prayers, whole, as \`[{ title, content }]\` in the
order below: the pages the levels of \`src/shared/bosses/prayers.js\` are held to (the prayer
rulings, P4). Saved in \`stage-3b/prayer-text\` (one text file per page, without revision data).

| Page | Characters |
| --- | --- |
${lines.join('\n')}
`;
}

function write(outDir, data) {
  const files = withReadme([['protect-pages.json', `${JSON.stringify(data.pages, null, 2)}\n`]], (size) => readme(data, size));
  return writeFiles(outDir, files);
}

function main(argv) {
  const root = savedRoot(argv);
  const outAt = argv.indexOf('--out');
  const outDir = outAt === -1 ? DEFAULT_OUT : path.resolve(argv[outAt + 1] ?? '');

  const data = cut(loadSaved(root));
  const written = write(outDir, data);
  console.log(`protect-pages.json  ${data.pages.length} pages, ${Math.round(written.sizeOf('protect-pages.json') / 1000)} kB`);
  console.log(`${written.files} files, ${megabytes(written.bytes)} → ${outDir}`);
  if (written.bytes >= PRAYER_FIXTURE_LIMIT) console.warn(`warning: the folder is past its limit of ${megabytes(PRAYER_FIXTURE_LIMIT)}`);
}

// Only when run as a script.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
