// Copies RuneLite's icons of the bosses of the hiscores into the repository, and writes which boss
// of the boss table has which:
//
//   node scripts/data/fetch-boss-icons.mjs          says what it would ask, sends nothing
//   node scripts/data/fetch-boss-icons.mjs --yes    asks, and writes what came back
//
// RuneLite's Hiscore panel drew each boss with a small PNG of its own, kept with the plugin, until
// December 2024; since "hiscore: Use cache icons in hiscore panel" (dfc5af0) it draws the game's
// sprites, which are in no repository. So the icons are read at the last commit that has them,
// RUNELITE.commit, the parent of that change. Everything is read at that commit and nowhere else:
//
//   1. the listing of the folder of the icons (GitHub's API): each file with the hash git keeps
//      of it, so an icon that is here already with those bytes is not asked for again
//   2. HiscoreSkill.java: the entries of the hiscores, each with RuneLite's name for it and its
//      kind. HiscorePanel draws a boss with bosses/<that name in lower case>.png, so a boss of the
//      table has the icon of the entry that carries its hiscores name ("Kree'Arra" → KREEARRA →
//      kreearra.png). A boss the commit has no entry for has no icon.
//   3. LICENSE: RuneLite's BSD 2-Clause License, which goes next to the icons. Its conditions ask
//      that the copyright line, the conditions and the disclaimer come with every copy, so the
//      table carries the text too and Settings > About shows it.
//   4. each icon of a boss of the table whose copy here is missing or differs from the listing
//
// The requests go out one after the other from raw.githubusercontent.com (2 to 4) and
// api.github.com (1), under the User-Agent of a dev run. An answer that is not what was asked
// for (another hash, no PNG, no BSD 2-Clause License) ends the run before anything is written.
//
// What it writes, under the root of the repository:
//   assets/boss-icons/<file>.png              the icon of each boss that has one, as RuneLite has it
//   assets/boss-icons/LICENSE-runelite.txt    RuneLite's LICENSE as it stands at the commit
//   src/shared/data/boss-icons.json           the source, the license, and one row per row of
//                                             boss-keys.json, in its order: { key, hiscores,
//                                             runelite, file, width, height }, the last four null
//                                             for a boss without an icon
// A PNG of the folder that no row names any more is removed, and a file that would come out the
// same is not written: a second run on the same commit changes nothing. It ends with
// "71 bosses, N with an icon, M without: …" and exits with 1 when something did not fit.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const USER_AGENT = 'GearScape/2.0 (OSRS account helper; dev)';

// Where the icons come from: RuneLite's repository at one commit, the parent of dfc5af0.
export const RUNELITE = Object.freeze({
  repository: 'runelite/runelite',
  commit: '55acce72ab61da4bc75476d002bdeba1d71e88b0',
  icons: 'runelite-client/src/main/resources/net/runelite/client/plugins/hiscore/bosses',
  names: 'runelite-client/src/main/java/net/runelite/client/hiscore/HiscoreSkill.java',
  license: 'LICENSE',
});

// Where it all goes, relative to the root of the repository.
export const ICON_DIR = 'assets/boss-icons';
export const LICENSE_FILE = `${ICON_DIR}/LICENSE-runelite.txt`;
export const TABLE_FILE = 'src/shared/data/boss-icons.json';
const BOSS_KEYS_FILE = 'src/shared/data/boss-keys.json';

const LICENSE_NAME = 'BSD 2-Clause License';
const USAGE = 'usage: node scripts/data/fetch-boss-icons.mjs [--yes]';
// A pause between two requests, so the run never asks in a burst.
const PAUSE_MS = 120;
const PNG_SIGNATURE = '89504e470d0a1a0a';

export const rawUrl = (file) => `https://raw.githubusercontent.com/${RUNELITE.repository}/${RUNELITE.commit}/${file}`;
export const listingUrl = () => `https://api.github.com/repos/${RUNELITE.repository}/contents/${RUNELITE.icons}?ref=${RUNELITE.commit}`;

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const sameBytes = (a, b) => a.length === b.length && a.equals(b);

// → { yes }. Throws on an argument the script does not know.
export function fetchArgs(argv) {
  for (const arg of argv) {
    if (arg !== '--yes') throw new Error(`${USAGE}\nunknown argument: ${arg}`);
  }
  return { yes: argv.includes('--yes') };
}

// source: the text of HiscoreSkill.java. → [{ constant, name, type }]: every entry of the enum,
// in its order, with RuneLite's name for it, the name of the hiscores and its kind (BOSS,
// SKILL, ACTIVITY, OVERALL). An entry written as CONSTANT("Name", KIND) or with a sprite after.
export function parseHiscoreSkills(source) {
  const entries = [];
  const pattern = /^\s*([A-Z][A-Z0-9_]*)\(\s*"((?:[^"\\]|\\.)*)"\s*,\s*(?:HiscoreSkillType\.)?([A-Z_]+)\s*[,)]/gm;
  for (const [, constant, name, type] of String(source).matchAll(pattern)) {
    entries.push({ constant, name: name.replace(/\\(.)/g, '$1'), type });
  }
  return entries;
}

// The file HiscorePanel draws an entry of the kind BOSS with: bosses/<constant in lower case>.png.
export const iconFileOf = (constant) => `${constant.toLowerCase()}.png`;

// bytes: a Buffer. → { width, height } of a PNG: the big-endian numbers at bytes 16 and 20, in
// the IHDR chunk that follows the signature; null for what is no PNG.
export function pngSize(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 24) return null;
  if (bytes.subarray(0, 8).toString('hex') !== PNG_SIGNATURE || bytes.subarray(12, 16).toString('latin1') !== 'IHDR') return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

// → the hash git keeps of a file with these bytes (the `sha` of GitHub's listing).
export function gitBlobSha(bytes) {
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

// bossRows: the rows of boss-keys.json. skills: parseHiscoreSkills(). files: the names of the
// files in the folder of the icons. → { rows: [{ key, hiscores, runelite, file }], problems }:
// one row per boss, in the order given. runelite: the constant of the entry of the kind BOSS
// whose name is the boss's hiscores name, file: its icon; both null without such an entry. A
// boss whose entry has no file in the folder is a problem: RuneLite would draw nothing for it.
export function iconRows(bossRows, skills, files) {
  const bosses = skills.filter((skill) => skill.type === 'BOSS');
  const present = new Set(files);
  const problems = [];
  const rows = bossRows.map((row) => {
    const entry = bosses.find((skill) => skill.name === row.hiscores) ?? null;
    if (entry === null) return { key: row.key, hiscores: row.hiscores, runelite: null, file: null };
    const file = iconFileOf(entry.constant);
    if (!present.has(file)) {
      problems.push(`${row.hiscores}: RuneLite names it ${entry.constant}, and the folder has no ${file}`);
      return { key: row.key, hiscores: row.hiscores, runelite: null, file: null };
    }
    return { key: row.key, hiscores: row.hiscores, runelite: entry.constant, file };
  });
  return { rows, problems };
}

// text: RuneLite's LICENSE. → its first "Copyright" line, or null when the text is not RuneLite's
// BSD 2-Clause License with one.
export function copyrightOf(text) {
  const lines = String(text).split(/\r?\n/);
  if (lines[0]?.trim() !== LICENSE_NAME) return null;
  return lines.find((line) => /^Copyright \(c\) /.test(line.trim()))?.trim() ?? null;
}

// The table as it is written: two spaces, and each row on one line, so a change to a boss is one
// line of a diff.
export function tableText(table) {
  const rowText = (row) => `    { ${Object.entries(row).map(([name, value]) => `${JSON.stringify(name)}: ${JSON.stringify(value)}`).join(', ')} }`;
  // Without its closing "\n}", which follows the rows.
  const head = JSON.stringify({ source: table.source, license: table.license }, null, 2).slice(0, -2);
  return `${head},\n  "rows": [\n${table.rows.map(rowText).join(',\n')}\n  ]\n}\n`;
}

// Writes `bytes` to `file` unless it holds them already. → whether it was written.
function writeIfChanged(file, bytes) {
  if (existsSync(file) && sameBytes(readFileSync(file), bytes)) return false;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, bytes);
  return true;
}

// root: the root of the repository. yes: true sends the requests; anything else only says what
// would be asked. fetchImpl: the network; log: where the lines go; pauseMs: between requests.
// → { requests, fetched: [file], kept: [file], removed: [file], written: [file], rows, problems }
//   requests: how many were sent. fetched / kept: the icons asked for, and those whose copy here
//   had the bytes of the listing already. removed: PNGs of the folder no row names. written: the
//   files of the repository that changed. problems: what did not fit, as printed; when there is
//   one, nothing was written.
export async function fetchBossIcons({ root, yes, fetchImpl = fetch, log = console.log, pauseMs = PAUSE_MS }) {
  const result = { requests: 0, fetched: [], kept: [], removed: [], written: [], rows: [], problems: [] };
  const bossRows = JSON.parse(readFileSync(path.join(root, BOSS_KEYS_FILE), 'utf8')).rows;

  log(`RuneLite ${RUNELITE.repository} at ${RUNELITE.commit}:`);
  log(`1. the listing of ${RUNELITE.icons}`);
  log(`2. ${RUNELITE.names}`);
  log(`3. ${RUNELITE.license}`);
  log(`4. the icon of each of the ${bossRows.length} bosses of the table that has one, unless ${ICON_DIR} holds it already`);
  if (yes !== true) {
    log('nothing was sent. Run again with --yes to send these requests.');
    return result;
  }

  let first = true;
  const ask = async (url, accept) => {
    if (!first) await new Promise((resolve) => { setTimeout(resolve, pauseMs); });
    first = false;
    result.requests += 1;
    const response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: accept } });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response;
  };
  const fail = (problem) => {
    result.problems.push(problem);
    log(`problem: ${problem}`);
    return result;
  };

  let listing;
  let names;
  let license;
  try {
    listing = await (await ask(listingUrl(), 'application/vnd.github+json')).json();
    names = await (await ask(rawUrl(RUNELITE.names), 'text/plain')).text();
    license = await (await ask(rawUrl(RUNELITE.license), 'text/plain')).text();
  } catch (error) {
    return fail(error.message);
  }
  if (!Array.isArray(listing)) return fail(`the listing of ${RUNELITE.icons} is not a list of files`);
  const listed = new Map(listing.filter((entry) => entry?.type === 'file' && /\.png$/.test(entry.name)).map((entry) => [entry.name, entry.sha]));
  const skills = parseHiscoreSkills(names);
  if (!skills.some((skill) => skill.type === 'BOSS')) return fail(`${RUNELITE.names} names no boss`);
  const copyright = copyrightOf(license);
  if (copyright === null) return fail(`${RUNELITE.license} is not a ${LICENSE_NAME} with a copyright line`);

  const { rows, problems } = iconRows(bossRows, skills, [...listed.keys()]);
  for (const problem of problems) fail(problem);
  if (result.problems.length > 0) return result;

  // The icons, each checked against the hash of the listing before anything is written.
  const icons = new Map();
  for (const row of rows.filter((entry) => entry.file !== null)) {
    const file = path.join(root, ICON_DIR, row.file);
    const sha = listed.get(row.file);
    if (existsSync(file) && gitBlobSha(readFileSync(file)) === sha) {
      icons.set(row.file, readFileSync(file));
      result.kept.push(row.file);
      continue;
    }
    let bytes;
    try {
      bytes = Buffer.from(await (await ask(rawUrl(`${RUNELITE.icons}/${row.file}`), 'image/png')).arrayBuffer());
    } catch (error) {
      return fail(error.message);
    }
    if (gitBlobSha(bytes) !== sha) return fail(`${row.file}: the answer is not the file of the listing`);
    if (pngSize(bytes) === null) return fail(`${row.file}: the answer is no PNG`);
    icons.set(row.file, bytes);
    result.fetched.push(row.file);
  }

  const relative = (file) => path.relative(root, file).replaceAll('\\', '/');
  mkdirSync(path.join(root, ICON_DIR), { recursive: true });
  for (const [name, bytes] of icons) {
    const file = path.join(root, ICON_DIR, name);
    if (writeIfChanged(file, bytes)) result.written.push(relative(file));
  }
  for (const name of readdirSync(path.join(root, ICON_DIR)).filter((entry) => entry.endsWith('.png') && !icons.has(entry)).sort()) {
    rmSync(path.join(root, ICON_DIR, name));
    result.removed.push(name);
  }
  // The license as RuneLite has it, with the line ends of this repository.
  const licenseText = `${license.replace(/\r\n/g, '\n').trimEnd()}\n`;
  if (writeIfChanged(path.join(root, LICENSE_FILE), Buffer.from(licenseText, 'utf8'))) result.written.push(LICENSE_FILE);

  result.rows = rows.map((row) => {
    const size = row.file === null ? null : pngSize(icons.get(row.file));
    return { ...row, width: size?.width ?? null, height: size?.height ?? null };
  });
  const table = {
    source: {
      repository: `https://github.com/${RUNELITE.repository}`,
      commit: RUNELITE.commit,
      icons: RUNELITE.icons,
      names: RUNELITE.names,
    },
    license: { name: LICENSE_NAME, copyright, file: LICENSE_FILE, text: licenseText },
    rows: result.rows,
  };
  if (writeIfChanged(path.join(root, TABLE_FILE), Buffer.from(tableText(table), 'utf8'))) result.written.push(TABLE_FILE);

  const without = result.rows.filter((row) => row.file === null).map((row) => row.hiscores);
  log(`requests: ${result.requests}; icons fetched: ${result.fetched.length}, kept: ${result.kept.length}, removed: ${result.removed.length}`);
  for (const file of result.written) log(`written: ${file}`);
  log(`${plural(result.rows.length, 'boss', 'bosses')}, ${result.rows.length - without.length} with an icon, ${without.length} without${without.length === 0 ? '' : `: ${without.join(', ')}`}`);
  return result;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const { yes } = fetchArgs(process.argv.slice(2));
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const { problems } = await fetchBossIcons({ root, yes });
    process.exitCode = problems.length > 0 ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
