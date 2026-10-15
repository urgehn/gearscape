// Cuts every file under test/fixtures/wilderness/ from the saved wiki data (Wilderness plan D21):
// six strategy pages whole with their bucket rows, and the three pages the death table is held to.
// The fixtures are committed; run this only to re-cut them:
//
//   node scripts/fixtures/cut-wilderness-fixtures.mjs --saved <dir> [--out <dir>]
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout); --out
// defaults to test/fixtures/wilderness. Nothing is fetched. The cut is deterministic: rows keep
// the order of the saved data, and a second run changes no byte.
//
// The item, equipment, price and monster slices these pages need lie in test/fixtures/setup and
// are cut by cut-setup-fixtures.mjs, which names the six pages (WILDERNESS_GOLDEN) for that
// reason. Run that cutter as well after a change to WILDERNESS_GOLDEN.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSaved, savedRoot } from '../data/saved.mjs';
import { WILDERNESS_GOLDEN, gearPages, megabytes, pageSlug, rowsPerLine, withReadme, writeFiles } from './cut-setup-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.resolve(HERE, '../../test/fixtures/wilderness');

// The pages of the death table (src/shared/data/death-items.json), in the order the validator
// reads them in. They lie in the Wilderness design's folder of the saved data.
export const DEATH_PAGES = ['(broken)', '(l)', 'Perdu'];

// The size limit test/shared/setup/fixtures.test.js holds the folder to, in bytes (the README
// states it): the size measured on the first cut, 0.24 MB, with room for a page that grows.
export const WILDERNESS_FIXTURE_LIMIT = 300_000;

// When the saved answers were fetched, by the dates of the saved files.
const FETCHED = {
  gearPages: '2026-10-13',
  gearBucket: '2026-10-12',
  deathPages: '2026-10-13',
};

function cut(saved) {
  const { pages, bucketRows } = gearPages(saved, WILDERNESS_GOLDEN);
  if (!(saved.wildernessPages instanceof Map)) throw new Error('the saved data has no folder wilderness/wiki: the pages of the death table are not saved');
  const missing = DEATH_PAGES.filter((title) => !saved.wildernessPages.has(title));
  if (missing.length > 0) throw new Error(`the saved data has no page "${missing.join('", "')}" in wilderness/wiki`);
  const deathPages = DEATH_PAGES.map((title) => {
    const { revid, timestamp, content } = saved.wildernessPages.get(title);
    return { title, revid, timestamp, content };
  });
  return { pages, bucketRows, deathPages };
}

// --- Files ----------------------------------------------------------------------------------

function readme(data, size) {
  const pageLines = data.pages.map((page) => {
    const tables = data.bucketRows.filter((row) => row.page_name === page.title).length;
    return `| ${page.title} | \`pages/${pageSlug(page.title)}.json\` | ${page.timestamp} | ${tables} |`;
  });
  const deathLines = data.deathPages.map((page) => `| ${page.title} | ${page.revid} | ${page.timestamp} | ${page.content.length} |`);
  return `# Wilderness fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0. Every file here is
cut from answers that were saved on ${FETCHED.gearBucket} and ${FETCHED.gearPages}; no test fetches anything. Do not
edit a file by hand. To cut them again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-wilderness-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds ${size}. \`test/shared/setup/fixtures.test.js\` keeps it under ${megabytes(WILDERNESS_FIXTURE_LIMIT)}.

**Nothing here is account data.** The files hold wiki pages and the wiki's gear tables. None of
it is from a player's RuneLite folder, and no file has a field for an account name, a bank or an
inventory; a test checks that. The accounts of the tests are invented in the tests themselves
("Test Main"), with the invented banks of \`test/fixtures/setup/banks.json\`.

The item, equipment, price and monster data the tests read with these files lie in
\`test/fixtures/setup\`: \`scripts/fixtures/cut-setup-fixtures.mjs\` cuts them for every fixture
folder and names the six pages here (\`WILDERNESS_GOLDEN\`), so the slices hold their items, their
prices and the monster rows of their bosses. \`test/shared/setup/data.js\` hands all of it to the tests.

## Strategy pages

The wikitext of six strategy pages, whole, as \`{ title, revid, timestamp, content }\`: five bosses
fought in the Wilderness and the King Black Dragon, which is reached through it (Wilderness plan
D21). Saved in \`review-opus2-b41c/data/recpages_*.json\` (fetched ${FETCHED.gearPages} without revision ids,
so \`revid\` is \`null\`); \`timestamp\` is the time of the revision that was fetched.

| Page | File | Revision | Gear tables |
| --- | --- | --- | --- |
${pageLines.join('\n')}

## The other files

| File | What it is | Saved file |
| --- | --- | --- |
| \`bucket-rows.json\` | The ${data.bucketRows.length} raw \`recommended_equipment\` bucket rows of the six pages, in the order of the bucket (fetched ${FETCHED.gearBucket}). The k-th row of a page is its k-th gear table. | \`critic-9c41/receq.json\` |
| \`death-pages.json\` | The pages ${DEATH_PAGES.map((title) => `"${title}"`).join(', ')}, whole, as \`[{ title, revid, timestamp, content }]\` in that order: the pages the death table \`src/shared/data/death-items.json\` is held to (Wilderness plan 5.3). Fetched ${FETCHED.deathPages} with their revision ids; the first line of the saved file, which names the page and its revision, is not part of \`content\`. | \`wilderness/wiki/_broken_.wiki.txt\`, \`_l_.wiki.txt\`, \`Perdu.wiki.txt\` |

| Page | Revision | Revision time | Characters |
| --- | --- | --- | --- |
${deathLines.join('\n')}
`;
}

function write(outDir, data) {
  const files = withReadme([
    ...data.pages.map((page) => [`pages/${pageSlug(page.title)}.json`, `${JSON.stringify(page, null, 2)}\n`]),
    ['bucket-rows.json', rowsPerLine(data.bucketRows)],
    ['death-pages.json', `${JSON.stringify(data.deathPages, null, 2)}\n`],
  ], (size) => readme(data, size));
  return writeFiles(outDir, files);
}

function main(argv) {
  const root = savedRoot(argv);
  const outAt = argv.indexOf('--out');
  const outDir = outAt === -1 ? DEFAULT_OUT : path.resolve(argv[outAt + 1] ?? '');

  const data = cut(loadSaved(root));
  const written = write(outDir, data);

  const kb = (bytes) => `${Math.round(bytes / 1000)} kB`;
  const pageBytes = data.pages.reduce((sum, page) => sum + written.sizeOf(`pages/${pageSlug(page.title)}.json`), 0);
  console.log(`pages/*.json              ${data.pages.length} pages, ${kb(pageBytes)}`);
  for (const [name, count] of [
    ['bucket-rows.json', `${data.bucketRows.length} rows`],
    ['death-pages.json', `${data.deathPages.length} pages`],
    ['README.md', 'written'],
  ]) {
    console.log(`${name.padEnd(25)} ${count}, ${kb(written.sizeOf(name))}`);
  }
  console.log(`${written.files} files, ${megabytes(written.bytes)} → ${outDir}`);
  if (written.bytes >= WILDERNESS_FIXTURE_LIMIT) console.warn(`warning: the folder is past its limit of ${megabytes(WILDERNESS_FIXTURE_LIMIT)}`);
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
