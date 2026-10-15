// Proposes and checks src/shared/data/boss-keys.json, the table with one row for each boss
// activity of the official hiscores, against the whole saved wiki data (plan section 2):
//
//   node scripts/data/build-boss-keys.mjs --saved <dir> --propose
//   node scripts/data/build-boss-keys.mjs --saved <dir>
//
// <dir> is the stable copy of the saved data (scripts/data/saved.mjs knows its layout); the
// boss activities are those of test/fixtures/hiscores-main.json. With --propose it prints, for
// each boss, what the saved data offers for every column of its row. It writes nothing: a
// person types the table from that list, because which page, monster or guide belongs to a
// boss is a judgement. Without the flag it checks the table as it stands: every reference must
// exist in the saved data, and it prints the requirements the wiki page "Boss" gives each
// row. A row with a requirement the app cannot check (a line the parser kept as text, or an
// item that is no single item) needs a decision: a hardOverride in the table, with its source.
// The column `wilderness` is held to three signals of the wiki (the Wilderness spec's 3.2): the
// section "Wilderness bosses" of the page Boss, the category Wilderness of the row's pages, and
// Krystilia's monster rows. It ends with "71 rows, N problems, M rows need a decision" and exits
// with 1 unless both are 0. Nothing is fetched.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBossPage } from '../../src/shared/bosses/bossPage.js';
import { pageHard } from '../../src/shared/bosses/catalogue.js';
import { parseLadder } from '../../src/shared/bosses/ladder.js';
import { normaliseMonsterRows } from '../../src/shared/bosses/monsters.js';
import { bossActivities, bossKey, validateBossKeys } from '../../src/shared/data/validate.js';
import { describeReq } from '../../src/shared/requirements/evaluate.js';
import { normaliseGearBucketRows } from '../../src/shared/setup/page.js';
import { loadSaved, savedRoot } from './saved.mjs';
import { savedData } from './validate-curated.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TABLE_FILE = path.resolve(HERE, '../../src/shared/data/boss-keys.json');
const HISCORES_FILE = path.resolve(HERE, '../../test/fixtures/hiscores-main.json');

// The boss tasks of the Slayer skill (amendment 11.2), as the game names them: the 36 names of
// RuneLite's task list that stand for one boss. The list has no mark that tells them from the
// other 116, so they are written out here.
export const BOSS_TASK_NAMES = Object.freeze([
  'The Abyssal Sire', 'The Alchemical Hydra', 'Araxxor', 'Barrows Brothers', 'Callisto', 'Cerberus', 'The Chaos Elemental',
  'The Chaos Fanatic', 'Commander Zilyana', 'Crazy Archaeologists', 'Dagannoth Kings', 'Deranged Archaeologist', 'Duke Sucellus',
  'General Graardor', 'The Giant Mole', 'The Grotesque Guardians', 'The Kalphite Queen', 'The King Black Dragon',
  'The Cave Kraken Boss', "Kree'arra", "K'ril Tsutsaroth", 'The Leviathan', 'The Maggot King', 'The Phantom Muspah', 'Sarachnis',
  'Scorpia', 'The Shellbane Gryphon', 'The Thermonuclear Smoke Devil', 'TzKal-Zuk', 'TzTok-Jad', 'Vardorvis', 'Venenatis',
  "Vet'ion", 'Vorkath', 'The Whisperer', 'Zulrah',
]);

const distinct = (values) => [...new Set(values)];

// → the table as a script gets it: read from its file.
export function readBossKeys(file = TABLE_FILE) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

// The wiki data a row points into, as the app's own parsers and normalisers give it:
// hiscores: the answer of the hiscores, { activities: [{ name }] }; gearPages: the titles of the
// gear-tables pages; monsterRows: [MonsterRow]; bossRows / ladderRows: parseBossPage() and
// parseLadder(); combatAchievements: [{ monster }]; moneyMaking: [{ page_name }].
// → the lists validateBossKeys() takes. A ladder row can be named by a link target or by its label.
export function referenceLists({ hiscores, gearPages, monsterRows, bossRows, ladderRows, combatAchievements, moneyMaking }) {
  return {
    hiscoresNames: hiscores.activities.map((activity) => activity.name),
    gearPages: [...gearPages],
    monsterRows,
    bossPageNames: distinct(bossRows.flatMap((row) => row.names)),
    ladderNames: distinct(ladderRows.flatMap((row) => [...row.names, row.label])),
    caMonsters: distinct(combatAchievements.map((task) => task.monster).filter((monster) => typeof monster === 'string')),
    moneyMakingPages: moneyMaking.map((guide) => guide.page_name),
    slayerBossTaskNames: [...BOSS_TASK_NAMES],
  };
}

// --- rlKey ------------------------------------------------------------------------------------

// RuneLite keeps a kill count under the boss's name in lower case; its settings take no colon.
const rlKeyOfName = (name) => name.replaceAll(':', '').toLowerCase();

// What longBossName() of the Chat Commands plugin says: the names it is asked with (the labels
// of its switch, in lower case) with the name it answers, and every name it answers at all.
function longBossNames(pluginSource) {
  const from = pluginSource.indexOf('String longBossName(String boss)');
  const to = from === -1 ? -1 : pluginSource.indexOf('default:', from);
  if (to === -1) throw new Error('ChatCommandsPlugin.java: the method longBossName was not found');

  const asked = new Map();
  let labels = [];
  for (const [, label, answer] of pluginSource.slice(from, to).matchAll(/case\s+"([^"]*)"\s*:|return\s+"([^"]*)"\s*;/g)) {
    if (label !== undefined) {
      labels.push(label);
      continue;
    }
    for (const name of labels) asked.set(name, answer);
    labels = [];
  }
  // A kill message whose name the plugin replaces before it stores the count ("Barrows chest").
  const renames = /KILLCOUNT_RENAMES\s*=\s*ImmutableMap\.of\(([^)]*)\)/.exec(pluginSource);
  const renamed = renames ? [...renames[1].matchAll(/"([^"]*)"/g)].map((match) => match[1]).filter((_, at) => at % 2 === 1) : [];
  return { asked, answered: new Set([...asked.values(), ...renamed].map(rlKeyOfName)) };
}

// pluginSource: the text of RuneLite's ChatCommandsPlugin.java. → { rlKey, rlKeyVerified }: the
// name the plugin keeps the kill count of a hiscores boss under. The plugin turns a hiscores
// name into its own with longBossName(): a name that method is asked with gives its answer
// ("The Gauntlet" → "gauntlet"); a name it answers with stands for itself ("Vorkath"). Both
// are read from the file. Any other name is kept as the game's kill message writes it, which
// the file does not say: the key is then the hiscores name, not verified.
export function rlKeyOf(pluginSource, hiscoresName) {
  const { asked, answered } = longBossNames(pluginSource);
  const own = asked.get(hiscoresName.toLowerCase());
  if (own !== undefined) return { rlKey: rlKeyOfName(own), rlKeyVerified: true };
  const rlKey = rlKeyOfName(hiscoresName);
  return { rlKey, rlKeyVerified: answered.has(rlKey) };
}

// → one problem for each row whose rlKey or rlKeyVerified is not what the plugin's source gives.
export function rlKeyProblems(table, pluginSource) {
  const problems = [];
  for (const row of table.rows) {
    if (typeof row?.hiscores !== 'string') continue;
    const { rlKey, rlKeyVerified } = rlKeyOf(pluginSource, row.hiscores);
    if (row.rlKey === rlKey && row.rlKeyVerified === rlKeyVerified) continue;
    const read = rlKeyVerified ? `gives the rlKey "${rlKey}", verified` : `does not name this boss, so the rlKey is "${rlKey}", not verified`;
    problems.push(`row "${row.key}": ChatCommandsPlugin.java ${read}`);
  }
  return problems;
}

// --- propose ----------------------------------------------------------------------------------

// A name as two sources are compared: the wiki and the hiscores differ in case and in "The".
const plain = (name) => name.toLowerCase().replace(/^the /, '');
const same = (a, b) => plain(a) === plain(b);

// data: the wiki data (see wikiData below). → what it offers for the row of one hiscores boss:
// the gear pages titled like the boss (without "/Strategies"), the monster rows of the page of
// that name, its names on the page Boss, its rows on the ladder, the Combat Achievement
// monsters of that name, and the money making guides whose title holds the name.
export function proposeRow(hiscoresName, data) {
  const monsterPages = distinct(data.monsterRows.map((row) => row.page)).filter((page) => same(page, hiscoresName));
  return {
    key: bossKey(hiscoresName),
    ...(data.pluginSource ? rlKeyOf(data.pluginSource, hiscoresName) : { rlKey: rlKeyOfName(hiscoresName), rlKeyVerified: false }),
    strategyPages: data.gearPages.filter((title) => same(title.replace(/\/Strategies$/, ''), hiscoresName)),
    monsters: monsterPages.map((page) => ({
      page,
      subs: distinct(data.monsterRows.filter((row) => row.page === page).map((row) => row.sub)),
    })),
    bossPageNames: distinct(data.bossRows.flatMap((row) => row.names)).filter((name) => same(name, hiscoresName)),
    ladder: data.ladderRows.flatMap((row) => row.names
      .filter((name) => same(name, hiscoresName))
      .map((name) => ({ name, label: row.label, tier: row.tier }))),
    caMonsters: distinct(data.combatAchievements.map((task) => task.monster))
      .filter((monster) => typeof monster === 'string' && same(monster, hiscoresName)),
    moneyMaking: data.moneyMaking.map((guide) => guide.page_name).filter((page) => page.toLowerCase().includes(plain(hiscoresName))),
  };
}

const orNone = (values) => (values.length > 0 ? values.join(' | ') : '(none found)');

function proposalLines(hiscoresName, proposal) {
  return [
    hiscoresName,
    `  key            ${proposal.key}`,
    `  rlKey          ${proposal.rlKey}${proposal.rlKeyVerified ? '' : '   (not in ChatCommandsPlugin.java: rlKeyVerified false)'}`,
    `  strategyPage   ${orNone(proposal.strategyPages)}`,
    `  monsters       ${orNone(proposal.monsters.map((monster) => `${monster.page}: ${monster.subs.join(', ')}`))}`,
    `  bossPageNames  ${orNone(proposal.bossPageNames)}`,
    `  ladder         ${orNone(proposal.ladder.map((row) => `${row.name} (${row.tier}, "${row.label}")`))}`,
    `  caMonsters     ${orNone(proposal.caMonsters)}`,
    `  moneyMaking    ${orNone(proposal.moneyMaking)}`,
  ];
}

// --- check ------------------------------------------------------------------------------------

// pageHard(row, bossRows, index) → the requirements the page Boss gives a row, as the catalogue
// holds them: those of the page's rows that carry one of the row's bossPageNames, each once,
// the boss's own key where the page says "first time only", and every item with its ids. An
// item name that is no item of the index ("Light source") becomes a requirement the app cannot
// check. It is the catalogue's own function, so the script and the app cannot read the page
// in two ways.
export { pageHard };

// The item requirements of a requirement list, wherever in it they stand.
function itemsOf(reqs) {
  return reqs.flatMap((req) => (req?.t === 'item' ? [req] : Array.isArray(req?.of) ? itemsOf(req.of) : []));
}

// An override holds item ids typed by hand: each must be an id of one of the names beside it.
function overrideProblems(rows, index) {
  const problems = [];
  for (const row of rows) {
    for (const item of itemsOf(Array.isArray(row.hardOverride) ? row.hardOverride : [])) {
      const names = Array.isArray(item.names) ? item.names : [];
      const ids = new Set(names.flatMap((name) => [...index.idsOfName(name), ...index.idsOfPage(name)]));
      for (const id of Array.isArray(item.anyOf) ? item.anyOf : []) {
        if (!ids.has(id)) problems.push(`row "${row.key}": hardOverride: ${id} is no id of ${names.join(' or ')}`);
      }
    }
  }
  return problems;
}

const pageUrl = (title) => `https://oldschool.runescape.wiki/w/${title.replaceAll(' ', '_')}`;

// A row's own wiki page is typed by hand and nothing in the app reads it back: its first source
// must be that page, and in the whole data some monster, row of the page Boss, ladder row or
// gear page must be named like it.
function ownPageProblems(rows, data, complete) {
  const named = new Set([
    ...data.monsterRows.map((row) => row.page),
    ...data.bossRows.flatMap((row) => row.names),
    ...data.ladderRows.flatMap((row) => row.names),
    ...data.gearPages.map((title) => title.replace(/\/Strategies$/, '')),
  ]);
  const problems = [];
  for (const row of rows.filter((entry) => typeof entry.wikiPage === 'string')) {
    const first = Array.isArray(row.source) ? row.source[0] : row.source;
    if (first !== pageUrl(row.wikiPage)) problems.push(`row "${row.key}": the first source is not the page "${row.wikiPage}"`);
    if (complete && !named.has(row.wikiPage)) {
      problems.push(`row "${row.key}": no monster, row of the page Boss, ladder row or gear page is named "${row.wikiPage}"`);
    }
  }
  return problems;
}

const described = (reqs) => reqs.map((req) => describeReq(req)).join('; ');

// --- wilderness -------------------------------------------------------------------------------

// The section of the page Boss whose rows are the bosses of the Wilderness, as parseBossPage()
// writes its heading path ("List of bosses > World bosses > Wilderness bosses").
const WILDERNESS_SECTION = 'Wilderness bosses';
// A page in the category Wilderness, as its wikitext puts it there: the namespace in any case,
// with or without a sort key. "[[Category:Wilderness bosses]]" is another category.
const WILDERNESS_CATEGORY = /\[\[\s*category\s*:\s*wilderness\s*(?:\|[^\]]*)?\]\]/i;
// The Slayer master whose tasks are done in the Wilderness, as normaliseMonsterRows() names her.
const KRYSTILIA = 'krystilia';

const listOf = (value) => (Array.isArray(value) ? value : []);
const isPlace = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const rowsCount = (n) => `${n} ${n === 1 ? 'row' : 'rows'}`;

// The three checks of the Wilderness spec's 3.2, each a line of the problem list:
//   1. a row has a `wilderness` value if and only if one of its bossPageNames stands in a row of
//      the page Boss whose section ends in "Wilderness bosses";
//   2. a row with a value has a page (its strategyPage or one of its morePages) in the category
//      Wilderness;
//   3. a row has the zone "in" if and only if Krystilia assigns one of its monster rows.
// data: bossRows (parseBossPage()), gearPageTexts (Map<title, wikitext> of the gear pages, or
// null) and monsterRows ([MonsterRow]). A check that lacks its data for a row is not run for
// it, and is counted: check 2 where a page of the row has no text and none that has one is in
// the category, check 3 where the data holds no row of a monster page the row names and none of
// Krystilia's among those it does hold.
// → { problems, notChecked: { category: number, krystilia: number } }
function wildernessChecks(rows, data) {
  const problems = [];
  const notChecked = { category: 0, krystilia: 0 };
  const listed = new Set(listOf(data.bossRows)
    .filter((pageRow) => typeof pageRow?.section === 'string' && pageRow.section.endsWith(WILDERNESS_SECTION))
    .flatMap((pageRow) => listOf(pageRow.names)));
  const texts = data.gearPageTexts instanceof Map ? data.gearPageTexts : null;
  const monsters = listOf(data.monsterRows);

  for (const row of rows.filter((entry) => typeof entry.key === 'string')) {
    const say = (problem) => problems.push(`row "${row.key}": wilderness: ${problem}`);
    const zoned = isPlace(row.wilderness);
    const zone = zoned ? row.wilderness.zone : null;

    // 1. The page Boss.
    const onPage = listOf(row.bossPageNames).some((name) => listed.has(name));
    if (onPage && !zoned) say(`the page Boss lists it under "${WILDERNESS_SECTION}", and it has no zone`);
    if (zoned && !onPage) say(`it has a zone, and the page Boss does not list it under "${WILDERNESS_SECTION}"`);

    // 2. The category of its pages.
    if (zoned) {
      const pages = [row.strategyPage, ...listOf(row.morePages)].filter((title) => typeof title === 'string');
      const read = pages.map((title) => texts?.get(title)).filter((text) => typeof text === 'string');
      if (read.some((text) => WILDERNESS_CATEGORY.test(text))) {
        // In the category.
      } else if (read.length < pages.length) {
        notChecked.category += 1;
      } else {
        say('no page of the row is in the category Wilderness');
      }
    }

    // 3. Krystilia's monster rows.
    const named = listOf(row.monsters).filter(isPlace);
    const ofRow = monsters.filter((monster) => named.some(({ page, subs }) => monster?.page === page && (!Array.isArray(subs) || subs.includes(monster.sub))));
    const krystilia = ofRow.some((monster) => listOf(monster.assignedBy).includes(KRYSTILIA));
    const lacking = named.some(({ page }) => !monsters.some((monster) => monster?.page === page));
    if (!krystilia && lacking) {
      notChecked.krystilia += 1;
    } else if (zone === 'in' && !krystilia) {
      say('zone "in", and Krystilia assigns none of its monster rows');
    } else if (zone !== 'in' && krystilia) {
      say('Krystilia assigns one of its monster rows, and its zone is not "in"');
    }
  }
  return { problems, notChecked };
}

// → '' when every check had its data, else what the closing line adds about the rest.
function notCheckedText({ category, krystilia }) {
  const parts = [
    ...(category > 0 ? [`the category Wilderness for ${rowsCount(category)}`] : []),
    ...(krystilia > 0 ? [`Krystilia's monster rows for ${rowsCount(krystilia)}`] : []),
  ];
  return parts.length === 0 ? '' : `; not checked for want of data: ${parts.join(', ')}`;
}

// data: the wiki data, with index (the wiki item index), pluginSource (ChatCommandsPlugin.java),
// rlTaskNames (RuneLite's Slayer task names) and gearPageTexts (the wikitext of the gear pages,
// Map<title, text>); the last three may be null and are then not checked against.
// complete: the data is whole (see validateBossKeys).
// → { lines, problems, decisions, unverified, summary }: one line per row with what the page
// Boss asks for, every problem of the table, the number of rows that need a decision, the keys
// of the rows whose rlKey the plugin's source does not give, and the closing line, which also
// says which of the Wilderness checks lacked their data for how many rows.
export function checkTable(table, data, { complete = true } = {}) {
  const problems = validateBossKeys(table, { ...referenceLists(data), complete });
  const rows = Array.isArray(table?.rows) ? table.rows.filter((row) => row !== null && typeof row === 'object') : [];
  // The checks below read fields the validator has just found sound or reported.
  const sound = rows.filter((row) => Array.isArray(row.bossPageNames));
  if (data.pluginSource) problems.push(...rlKeyProblems({ rows }, data.pluginSource));
  if (data.rlTaskNames) {
    const unknown = BOSS_TASK_NAMES.filter((name) => !data.rlTaskNames.includes(name));
    problems.push(...unknown.map((name) => `"${name}" is no task name of RuneLite's Slayer plugin`));
  }
  problems.push(...overrideProblems(rows, data.index), ...ownPageProblems(rows, data, complete));
  const wilderness = wildernessChecks(rows, data);
  problems.push(...wilderness.problems);

  let decisions = 0;
  const lines = sound.map((row) => {
    const hard = pageHard(row, data.bossRows, data.index);
    const asked = hard.length > 0 ? described(hard) : 'nothing on the page Boss';
    if (Array.isArray(row.hardOverride)) return `${row.key}: ${asked}   [replaced by the hardOverride: ${described(row.hardOverride)}]`;
    if (!hard.some((req) => req.t === 'manual')) return `${row.key}: ${asked}`;
    decisions += 1;
    return `${row.key}: ${asked}   <- needs a decision`;
  });

  return {
    lines,
    problems,
    decisions,
    unverified: rows.filter((row) => row.rlKeyVerified === false).map((row) => row.key),
    summary: `${rows.length} rows, ${problems.length} problems, ${decisions} rows need a decision${notCheckedText(wilderness.notChecked)}`,
  };
}

// saved: from loadSaved(). → the wiki data the table is proposed from and checked against,
// through the parsers and normalisers of the app.
function wikiData(saved) {
  return {
    hiscores: JSON.parse(readFileSync(HISCORES_FILE, 'utf8')),
    gearPages: normaliseGearBucketRows(saved.bucketRows).order,
    gearPageTexts: new Map([...saved.pages].map(([title, page]) => [title, page.content])),
    monsterRows: normaliseMonsterRows(saved.monsterRows).rows,
    bossRows: parseBossPage(saved.bossWikitext),
    ladderRows: parseLadder(saved.ladderWikitext),
    combatAchievements: saved.combatAchievements,
    moneyMaking: saved.moneyMaking,
    index: savedData(saved).index,
    pluginSource: saved.chatCommandsSource,
    rlTaskNames: saved.rlTaskNames,
  };
}

function main(argv) {
  const data = wikiData(loadSaved(savedRoot(argv)));

  if (argv.includes('--propose')) {
    const bosses = bossActivities(referenceLists(data).hiscoresNames);
    if (bosses === null) throw new Error(`${HISCORES_FILE} lists no boss activity`);
    for (const name of bosses) console.log(proposalLines(name, proposeRow(name, data)).join('\n'));
    return;
  }

  const { lines, problems, unverified, summary, decisions } = checkTable(readBossKeys(), data);
  for (const line of lines) console.log(line);
  console.log(`\nrlKey not read from ChatCommandsPlugin.java (${unverified.length}): ${unverified.join(', ')}`);
  for (const problem of problems) console.log(problem);
  console.log(summary);
  if (problems.length > 0 || decisions > 0) process.exitCode = 1;
}

// Only when run as a script: the tests import the functions above.
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
