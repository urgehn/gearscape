// Cuts every file under test/fixtures/skilling/ from the saved wiki data (stage 3b part 2 plan,
// task 1): the gear pages of the nineteen skilling places and of the four skilling bosses whole
// with their bucket rows, and the two pages whose tables the tools of the skilling table are held
// to. The fixtures are committed; run this only to re-cut them:
//
//   node scripts/fixtures/cut-skilling-fixtures.mjs --saved <dir> [--out <dir>]
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout); --out
// defaults to test/fixtures/skilling. Nothing is fetched. The cut is deterministic: rows keep the
// order of the saved data, and a second run changes no byte.
//
// The item, equipment and price slices these pages need lie in test/fixtures/setup and are cut by
// cut-setup-fixtures.mjs, which names the twenty-three pages (SKILLING_GOLDEN) for that reason. Run
// that cutter as well after a change to SKILLING_GOLDEN.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSaved, savedRoot } from '../data/saved.mjs';
import { SKILLING_GOLDEN, gearPages, megabytes, pageSlug, rowsPerLine, withReadme, writeFiles } from './cut-setup-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.resolve(HERE, '../../test/fixtures/skilling');

// The pages whose tables give the axes and the pickaxes of src/shared/data/skilling.json their
// levels and speeds.
export const TOOL_PAGES = ['Axe', 'Pickaxe'];

// The size limit test/shared/setup/fixtures.test.js holds the folder to, in bytes (the README
// states it): the size measured on the first cut, with room for a page that grows.
export const SKILLING_FIXTURE_LIMIT = 900_000;

// When the saved answers were fetched, by the dates of the saved files.
const FETCHED = {
  gearPages: '2026-10-13',
  gearBucket: '2026-10-12',
  toolPages: '2026-10-13',
};

function cut(saved) {
  const { pages, bucketRows } = gearPages(saved, SKILLING_GOLDEN);
  const toolPages = TOOL_PAGES.map((title) => {
    const page = saved.sourcePages.get(title);
    if (!page) throw new Error(`the saved data has no page "${title}"`);
    return { title, revid: page.revid ?? null, timestamp: page.timestamp ?? null, content: page.content };
  });
  return { pages, bucketRows, toolPages };
}

// --- Files ----------------------------------------------------------------------------------

function readme(data, size) {
  const pageLines = data.pages.map((page) => {
    const tables = data.bucketRows.filter((row) => row.page_name === page.title).length;
    return `| ${page.title} | \`pages/${pageSlug(page.title)}.json\` | ${page.timestamp} | ${tables} |`;
  });
  const toolLines = data.toolPages.map((page) => `| ${page.title} | ${page.revid ?? 'not saved'} | ${page.timestamp ?? 'not saved'} | ${page.content.length} |`);
  return `# Skilling fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0. Every file here is
cut from answers that were saved on ${FETCHED.gearBucket} and ${FETCHED.gearPages}; no test fetches anything. Do not
edit a file by hand. To cut them again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-skilling-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds ${size}. \`test/shared/setup/fixtures.test.js\` keeps it under ${megabytes(SKILLING_FIXTURE_LIMIT)}.

**Nothing here is account data.** The files hold wiki pages and the wiki's gear tables. None of
it is from a player's RuneLite folder, and no file has a field for an account name, a bank or an
inventory; a test checks that. The accounts of the tests are invented in the tests themselves
("Test Main"), with the invented banks of \`test/fixtures/setup/banks.json\`.

The item, equipment and price data the tests read with these files lie in
\`test/fixtures/setup\`: \`scripts/fixtures/cut-setup-fixtures.mjs\` cuts them for every fixture
folder and names the ${data.pages.length} pages here (\`SKILLING_GOLDEN\`), so the slices hold their items and
their prices. \`test/shared/setup/data.js\` hands all of it to the tests.

## Gear pages

The wikitext of ${data.pages.length} gear pages, whole, as \`{ title, revid, timestamp, content }\`: the nineteen
skilling places of \`src/shared/data/skilling.json\`, in its order, then the strategy pages of the
four skilling bosses. Fetched ${FETCHED.gearPages} without revision ids, so \`revid\` is \`null\`;
\`timestamp\` is the time of the revision that was fetched.

| Page | File | Revision | Gear tables |
| --- | --- | --- | --- |
${pageLines.join('\n')}

## The other files

| File | What it is |
| --- | --- |
| \`bucket-rows.json\` | The ${data.bucketRows.length} raw \`recommended_equipment\` bucket rows of those pages, in the order of the bucket (fetched ${FETCHED.gearBucket}). The k-th row of a page is its k-th gear table. |
| \`tool-pages.json\` | The pages ${TOOL_PAGES.map((title) => `"${title}"`).join(' and ')}, whole, as \`[{ title, revid, timestamp, content }]\` in that order: the pages whose tables give the tools of \`skilling.json\` their levels and speeds (docs pages of stage 3a, fetched ${FETCHED.toolPages}). |

| Page | Revision | Revision time | Characters |
| --- | --- | --- | --- |
${toolLines.join('\n')}
`;
}

function write(outDir, data) {
  const files = withReadme([
    ...data.pages.map((page) => [`pages/${pageSlug(page.title)}.json`, `${JSON.stringify(page, null, 2)}\n`]),
    ['bucket-rows.json', rowsPerLine(data.bucketRows)],
    ['tool-pages.json', `${JSON.stringify(data.toolPages, null, 2)}\n`],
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
    ['tool-pages.json', `${data.toolPages.length} pages`],
    ['README.md', 'written'],
  ]) {
    console.log(`${name.padEnd(25)} ${count}, ${kb(written.sizeOf(name))}`);
  }
  console.log(`${written.files} files, ${megabytes(written.bytes)} → ${outDir}`);
  if (written.bytes >= SKILLING_FIXTURE_LIMIT) console.warn(`warning: the folder is past its limit of ${megabytes(SKILLING_FIXTURE_LIMIT)}`);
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
