// The boss catalogue (amendment 13.1, 13.6, 13.7): one entry for each row of boss-keys.json,
// joined with what the wiki data at hand says about that boss: the setups of its strategy
// pages as an Activity, its monster rows and their Slayer categories, its tier and recommended
// levels on the Bossing Ladder, what the page "Boss", the ladder and the monster rows require
// of an account, its Combat Achievement tasks, the best rate of its money making guides and
// its picture (the table's portrait, else the one the page "Boss" shows of it).
//
// Every dataset may be missing. What a missing dataset would have said is left empty in the
// entry (no activity, no rows, no tier, `hard: null`) and is never guessed. A reference of the
// table that a dataset at hand does not hold is named in `problems`.

import { sameQuest } from '../requirements/evaluate.js';
import { buildActivity } from '../setup/activity.js';
import { placeKey } from '../travel/places.js';
import { monsterVersion } from './monsters.js';

// How the page "Boss" names the boss of its own row in "first time only".
const SELF = '$self';
// The category every boss row of the wiki carries. It says nothing about a task.
const BOSSES = 'bosses';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const quoted = (names) => names.map((name) => `"${name}"`).join(' and ');

// What the page "Boss" asks of one row of the table: the requirements of the page's rows that
// carry one of the row's bossPageNames, each once, with the row's own key where the page says
// "this boss" and every item with its ids. → { hard: [Req], unresolved: [itemName] }
function pageRequirements(row, bossRows, index) {
  const unresolved = new Set();
  const idsOf = (name) => {
    const named = index?.idsOfName(name) ?? [];
    return named.length > 0 ? named : index?.idsOfPage(name) ?? [];
  };
  const fill = (req) => {
    if (req.t === 'all' || req.t === 'any') return { ...req, of: listOf(req.of).map(fill) };
    if (req.t === 'kc' && req.boss === SELF) return { ...req, boss: row.key };
    if (req.t !== 'item') return structuredClone(req);
    const names = listOf(req.names);
    const ids = [...new Set(names.flatMap(idsOf))];
    if (ids.length > 0) return { ...req, anyOf: ids, names: [...names] };
    // No item carries the name ("Light source"): nothing the app could look for.
    names.forEach((name) => unresolved.add(name));
    return { t: 'manual', text: names.join(' or ') };
  };

  const hard = new Map();
  const wanted = listOf(row.bossPageNames);
  for (const pageRow of listOf(bossRows)) {
    if (!listOf(pageRow?.names).some((name) => wanted.includes(name))) continue;
    for (const req of listOf(pageRow.hard).map(fill)) hard.set(JSON.stringify(req), req);
  }
  return { hard: [...hard.values()], unresolved: [...unresolved] };
}

// row: a row of boss-keys.json. bossRows: parseBossPage(). index: the wiki item index.
// → [Req]: the requirements the page "Boss" gives the row. An item is every item of its name
// (idsOfName), else the versions of the item page of that name (idsOfPage); a name that is no
// item becomes { t: 'manual', text }. Nothing of the parser's rows is changed.
export function pageHard(row, bossRows, index) {
  return pageRequirements(row, bossRows, index).hard;
}

// The quests a requirement list names, wherever in it they stand.
function questsIn(reqs) {
  return reqs.flatMap((req) => (req?.t === 'quest' ? [req.quest] : Array.isArray(req?.of) ? questsIn(req.of) : []));
}

// The hard requirements of a row (amendment 13.1): the curated list when the table has one,
// else what the page "Boss" asks, then the ladder's quest gates, then the Slayer level of the
// boss's monster rows, each only where it is not asked for already.
function hardOf(row, bossPage, ladderRow, monsterRows, index, fault) {
  if (Array.isArray(row.hardOverride)) return structuredClone(row.hardOverride);

  const { hard, unresolved } = pageRequirements(row, bossPage, index);
  for (const name of unresolved) fault(`the page Boss names "${name}", which is no item of the item index`);

  // A quest the page names as one way of several is named too: the ladder does not overrule it.
  const named = questsIn(hard);
  for (const quest of listOf(ladderRow?.quests).filter(isText)) {
    if (named.some((known) => sameQuest(known, quest))) continue;
    hard.push({ t: 'quest', quest, state: 'completed' });
    named.push(quest);
  }

  const level = Math.max(0, ...monsterRows.map((monster) => monster.slayerLevel ?? 0));
  const asked = hard.some((req) => req.t === 'skill' && req.skill === 'slayer' && req.level >= level);
  if (level > 1 && !asked) hard.push({ t: 'skill', skill: 'slayer', level });
  return hard;
}

// The rows of the monster data that the table names for a boss, in the order of the data.
function monsterRowsOf(row, monsters, fault) {
  const named = listOf(row.monsters).filter(isObject);
  for (const { page, subs } of named) {
    const ofPage = monsters.filter((monster) => monster.page === page);
    if (ofPage.length === 0) fault(`the monster data has no row of the page "${page}"`);
    else for (const sub of listOf(subs)) if (!ofPage.some((monster) => monster.sub === sub)) fault(`the monster data has no row "${sub}"`);
  }
  const isNamed = (monster) => named.some(({ page, subs }) => monster.page === page && (!Array.isArray(subs) || subs.includes(monster.sub)));
  return monsters.filter(isNamed);
}

// The Slayer categories of the rows, each once in its first spelling, without "Bosses".
function categoriesOf(monsterRows) {
  const byKey = new Map();
  for (const category of monsterRows.flatMap((monster) => listOf(monster.categories)).filter(isText)) {
    const key = category.toLowerCase();
    if (key !== BOSSES && !byKey.has(key)) byKey.set(key, category);
  }
  return [...byKey.values()];
}

// The ladder row a table row names (D20): by the row's label, which tells two rows with one
// link target apart, else the first row that links to that name.
function ladderRowOf(name, ladder) {
  const wanted = name.toLowerCase();
  const is = (text) => isText(text) && text.toLowerCase() === wanted;
  return ladder.find((row) => is(row?.label)) ?? ladder.find((row) => listOf(row?.names).some(is)) ?? null;
}

// Where the boss is fought when that has to do with the Wilderness (the Wilderness spec's 3.1):
// a copy of the row's value, or null.
const wildernessOf = (row) => (isObject(row.wilderness) ? { ...row.wilderness } : null);

// The setups of a boss: the parsed pages of its strategy page and its further pages as one
// Activity. null where the wiki has no such page, or no gear table and no loadout on them.
// categories: the Slayer categories of the boss's own rows, which the activity counts for as
// it does for its boss task, when the table names one.
function activityOf(row, monsterRows, categories, pages, env, fault) {
  const titles = [row.strategyPage, ...listOf(row.morePages)].filter(isText);
  const parsed = [];
  for (const title of titles) {
    const page = pages(title);
    if (isObject(page)) parsed.push({ title, page });
    else fault(`the gear tables have no page "${title}"`);
  }
  if (parsed.length === 0) return null;
  if (!parsed.some(({ page }) => listOf(page.variants).length > 0)) {
    fault(`no gear table and no loadout on ${quoted(parsed.map(({ title }) => title))}`);
    return null;
  }
  return buildActivity({
    id: `boss:${row.key}`,
    kind: 'boss',
    title: row.name,
    // Tempoross, Wintertodt and Zalcano: a boss of the hiscores, and a skilling activity.
    skilling: row.skilling === true,
    pages: parsed.map(({ page }) => ({ page, role: 'strategy' })),
    // By page and version: the wiki has monsters of one name and version on two pages.
    monsters: monsterRows.map((monster) => ({ name: monster.name, version: monsterVersion(monster), page: monster.page })),
    categories,
    // A boss is no category and has no tier: it has the name of the task that is for it alone.
    slayer: isText(row.slayerTaskName) ? { category: null, taskNames: [row.slayerTaskName], tier: null, ownTable: false } : null,
    wilderness: wildernessOf(row),
  }, env);
}

// The Combat Achievement tasks of a boss, in the order of the bucket (amendment 13.6). The
// bucket files a task under a wiki page title; the table says which titles are the boss's.
function caTasksOf(row, tasks, fault) {
  const wanted = listOf(row.caMonsters);
  const ofBoss = tasks.filter((task) => isObject(task) && wanted.includes(task.monster));
  for (const monster of wanted) {
    if (!ofBoss.some((task) => task.monster === monster)) fault(`no Combat Achievement has the monster "${monster}"`);
  }
  return ofBoss.map(({ name, tier }) => ({ name, tier }));
}

// The picture of a boss: the table's own `portrait` where it has one, else the wiki file the page
// "Boss" shows on the row of the first of the row's bossPageNames that has one (Barrows Chests
// shows Ahrim, the first brother). A row of the page that names several bosses shows the first of
// them ("[[Calvar'ion]] & [[Vet'ion]]" shows Calvar'ion), so its picture is that boss's alone and
// is never given to the second: the table gives the second its own (Vet'ion.png), as it gives
// Wintertodt a picture that stands still. The one exception is Phosani's Nightmare, whose
// portrait is "The Nightmare.png": in the game she is The Nightmare's own model, and her page on
// the wiki shows her by that picture. The raids, which the page lists by their rooms, have none:
// the boss of one room is not the raid, and the renderer draws RuneLite's icon of the raid in
// their place (components/bossPortrait.js). null where neither has one; without the page, only
// the table's.
function imageOf(row, bossRows) {
  if (isText(row.portrait)) return row.portrait;
  for (const name of listOf(row.bossPageNames)) {
    const shown = listOf(bossRows).find((pageRow) => listOf(pageRow?.names)[0] === name && isText(pageRow.image));
    if (shown) return shown.image;
  }
  return null;
}

// The places of a boss (Getting there, D13): the lines of the Location or Minigame cell of every
// row of the page "Boss" that carries one of the row's bossPageNames, in page order, each place
// once. A line whose parenthesis names bosses of its row is theirs alone ("[[Skeletal Tomb]]
// (Calvar'ion, …)"); every other line is every boss's of the row.
function placesOf(row, bossRows) {
  const wanted = listOf(row.bossPageNames);
  const places = [];
  for (const pageRow of listOf(bossRows)) {
    if (!listOf(pageRow?.names).some((name) => wanted.includes(name))) continue;
    for (const line of listOf(pageRow.locations).filter(isObject)) {
      if (Array.isArray(line.for) && !line.for.some((name) => wanted.includes(name))) continue;
      const key = placeKey(line);
      if (!places.some((place) => place.key === key)) places.push({ key, page: line.page ?? null, label: line.label, for: Array.isArray(line.for) ? [...line.for] : null });
    }
  }
  return places;
}

// The guide with the highest rate among those the table names (amendment 13.7).
function guideOf(row, moneyMaking, fault) {
  let best = null;
  for (const page of listOf(row.moneyMaking)) {
    const gpPerHour = Object.hasOwn(moneyMaking, page) ? moneyMaking[page] : null;
    if (!Number.isFinite(gpPerHour)) fault(`the money making guides have no page "${page}"`);
    else if (best === null || gpPerHour > best.gpPerHour) best = { gpPerHour, page };
  }
  return best;
}

// The guides by themselves: Map(boss key → { gpPerHour, page }), for the bosses that have one. rates: { [page]: gp per hour } of the
// money making guides, or null. The engines hand buildCatalogue() no rates: they are worked out with the prices of the main game,
// and the catalogue is one for all accounts. They put these on the rows of an account that plays there.
// fault(key, what): called for a page the table names and the rates have not.
export function guidesOf(bossKeys, rates, fault = () => {}) {
  const guides = new Map();
  if (!isObject(rates)) return guides;
  for (const row of listOf(bossKeys?.rows)) {
    if (!isObject(row) || !isText(row.key)) continue;
    const guide = guideOf(row, rates, (what) => fault(row.key, what));
    if (guide !== null) guides.set(row.key, guide);
  }
  return guides;
}

// bossKeys: the table of boss-keys.json. pages: (title) → ParsedPage|null, the gear tables.
// monsters: [MonsterRow]. bossPage / ladder: the rows of parseBossPage() and parseLadder().
// moneyMaking: { [page]: gp per hour }. combatAchievements: [{ name, tier, monster }].
// Each of the six is null (or left out) when its dataset is missing. env: what buildActivity()
// takes: { index, groups, conditionIndex, variantRules, categories }.
// → { bosses: [BossEntry], problems: [string] }, the entries in table order.
// BossEntry {
//   key, name, hiscores, rlKey, wikiPage, strategyPage, slayerTaskName,   as the table has them
//   activity: Activity|null,      `boss:<key>`; null without gear tables, an item index or a setup.
//                                 It carries the row's mark `skilling`, the entry's categories and,
//                                 for a row with a boss-task name, slayer: { category: null,
//                                 taskNames: [that name], tier: null, ownTable: false }.
//   monsters: [MonsterRow],       the rows of the data themselves; [] without monster data
//   categories: [string],         their Slayer categories without "Bosses"
//   tier: string|null,            of its ladder row; null without one
//   soft: [[[{ skill, level }]]], the recommended levels of that row: blocks → alternatives → levels
//   hard: [Req]|null,             null unless the page "Boss" and the ladder are both at hand
//   caTasks: [{ name, tier }],
//   guide: { gpPerHour, page }|null,
//   image: string|null            the wiki file of the boss's picture: the row's `portrait`, else
//                                 the picture the page "Boss" shows of it; null where neither has
//                                 one (without the page, every row without a portrait)
//   places: [{ key, page, label, for }]|null   where it is fought (Getting there, D13): its lines
//                                 of the Location or Minigame column of the page "Boss"; [] for a
//                                 boss whose rows have neither (the raids); null without the page
//   wilderness: { zone: 'in'|'approach', minLevel, maxLevel: int|null, source }|null
//                                 a copy of the row's value (Wilderness spec 3.1): fought in the
//                                 Wilderness, or outside it and reached only through it; the
//                                 activity carries the same
// }
// A line of `problems` reads 'row "<key>": …' and is for a log, never for the user. The result
// is plain data, and nothing that is passed in is changed.
export function buildCatalogue(input) {
  const { bossKeys, pages = null, monsters = null, bossPage = null, ladder = null, moneyMaking = null, combatAchievements = null, env = null } = input ?? {};
  const index = env?.index ?? null;
  const onBossPage = new Set(listOf(bossPage).flatMap((pageRow) => listOf(pageRow?.names)));
  const problems = [];
  const bosses = [];

  for (const row of listOf(bossKeys?.rows)) {
    if (!isObject(row) || !isText(row.key)) continue;
    const fault = (what) => problems.push(`row "${row.key}": ${what}`);

    // The rows come first, because the activity names them; what is wrong with them is said
    // after what is wrong with the pages, in the order of the entry's fields.
    const monsterFaults = [];
    const monsterRows = Array.isArray(monsters) ? monsterRowsOf(row, monsters, (what) => monsterFaults.push(what)) : [];
    const categories = categoriesOf(monsterRows);
    const activity = typeof pages === 'function' && index !== null ? activityOf(row, monsterRows, categories, pages, env, fault) : null;
    monsterFaults.forEach(fault);

    if (Array.isArray(bossPage)) {
      for (const name of listOf(row.bossPageNames)) if (!onBossPage.has(name)) fault(`the page Boss has no row for "${name}"`);
    }
    const ladderRow = Array.isArray(ladder) && isText(row.ladder) ? ladderRowOf(row.ladder, ladder) : null;
    const hard = Array.isArray(bossPage) && Array.isArray(ladder) ? hardOf(row, bossPage, ladderRow, monsterRows, index, fault) : null;
    if (Array.isArray(ladder) && isText(row.ladder) && ladderRow === null) fault(`the ladder has no row "${row.ladder}"`);

    bosses.push({
      key: row.key,
      name: row.name,
      hiscores: row.hiscores,
      rlKey: row.rlKey,
      wikiPage: row.wikiPage,
      strategyPage: isText(row.strategyPage) ? row.strategyPage : null,
      activity,
      monsters: monsterRows,
      categories,
      slayerTaskName: isText(row.slayerTaskName) ? row.slayerTaskName : null,
      tier: ladderRow?.tier ?? null,
      hard,
      soft: structuredClone(listOf(ladderRow?.levelGroups)),
      caTasks: Array.isArray(combatAchievements) ? caTasksOf(row, combatAchievements, fault) : [],
      guide: isObject(moneyMaking) ? guideOf(row, moneyMaking, fault) : null,
      image: imageOf(row, Array.isArray(bossPage) ? bossPage : []),
      places: Array.isArray(bossPage) ? placesOf(row, bossPage) : null,
      wilderness: wildernessOf(row),
    });
  }

  return { bosses, problems };
}
