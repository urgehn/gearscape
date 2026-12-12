// The Slayer catalogue (amendment 11.2 last paragraph, 11.3 and 11.7): one entry for each wiki
// Slayer category, joined with what the wiki data at hand says about a task of that category:
// its page under "Slayer task/", its tier, the setups a task of it is shown with as an
// Activity, the bosses and special monsters that can be chosen instead, and its monsters.
//
// The tier is worked out from the data, never from a list. T1: the task's own page has a gear
// table, and its tables are the setups. T2: it has none, and the wiki has the strategy page of
// a boss or a monster of the category; the setups are the wiki's general Slayer tables, and
// each such page is a choice the user makes, never one that is made for them. The one
// exception is a page that is the wiki's own table for the task itself (`ownTable`): the task
// opens on it, with the general tables one click away. T3: neither.
// T4 is a task name that is no category at all: unknown().
//
// Every dataset may be missing. What a missing dataset would have said is left empty (no task
// page, no monster, `activity: null`) and is never guessed; nothing here throws for it.

import { monsterVersion, sharedAttribute } from '../bosses/monsters.js';
import { buildActivity } from '../setup/activity.js';
import { findTemplates, plainText, stripInert } from '../setup/wikitext.js';
import { placeOfSlayer } from './onlyWilderness.js';

// The wiki page whose gear tables are the general Slayer setup.
export const GENERIC_PAGE = 'Slayer training';
// The activity of a task whose name is no category (T4).
export const UNKNOWN_ACTIVITY = 'slayer:unknown';
// The attributes a task can be named after (sharedAttribute() of bosses/monsters.js), each with
// the word a sentence says it with: "Every monster of this task is a dragon."
export const ATTRIBUTE_WORDS = Object.freeze({ undead: 'undead', demon: 'a demon', dragon: 'a dragon', kalphite: 'a kalphite', leafy: 'leafy' });

const SLAYER_PREFIX = 'slayer:';
const MONSTER_PREFIX = 'monster:';
const TASK_PAGE_PREFIX = 'Slayer task/';
const STRATEGIES = '/Strategies';
// The value every boss row of the monster data carries. No task leads to it: the task of that
// name is a boss task.
const BOSSES = 'bosses';
// What the activity of an unknown task is called. Where it is shown, the task's own name is.
const UNKNOWN_TITLE = 'Unknown task';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const hasSetup = (page) => listOf(page?.variants).length > 0;

// What a strategy page is about: its title without "/Strategies".
const subjectOf = (title) => (title.endsWith(STRATEGIES) ? title.slice(0, -STRATEGIES.length) : title);
// The slug rule of the boss keys (bossKey() of data/validate.js, which the app does not load):
// lower case, no apostrophes, every other run of characters outside a-z and 0-9 one hyphen.
const slug = (text) => text.toLowerCase().replaceAll("'", '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// → the `name` of the page's {{Infobox Slayer}} as plain text ('' when the template has none);
// null for a text without the template, which is then no task page.
export function infoboxName(wikitext) {
  if (typeof wikitext !== 'string') return null;
  const [infobox] = findTemplates(stripInert(wikitext), 'Infobox Slayer');
  return infobox ? plainText(infobox.named.name ?? '').replace(/\s+/g, ' ').trim() : null;
}

// → the id of the activity of a category: "slayer:blue dragons".
export function slayerActivityId(category) {
  return `${SLAYER_PREFIX}${typeof category === 'string' ? category.toLowerCase() : ''}`;
}

// → the id of the activity of a strategy page that is no boss's: "monster:demonic-gorilla"
// for "Demonic gorilla/Strategies".
export function monsterActivityId(title) {
  return `${MONSTER_PREFIX}${typeof title === 'string' ? slug(subjectOf(title)) : ''}`;
}

// What a group of bosses that open one page is called: one boss by its name; several by the
// boss-task name they share, without a leading "The", else by their names.
function bossGroupName(group) {
  const [first] = group;
  if (group.length === 1) return first.name;
  const shared = isText(first.slayerTaskName) && group.every((boss) => boss.slayerTaskName === first.slayerTaskName);
  return shared ? first.slayerTaskName.replace(/^The /, '') : group.map((boss) => boss.name).join(', ');
}

// The words that mark a version of a monster no Slayer task is done on: the Deadman worlds,
// the Echo bosses of a league, and what the game does not use. A page carries one in brackets
// ("Greater abyssal demon (Deadman)", "Cerberus (Echo)", "Cockatrice (unused)"), a version as a
// word of its name ("Crawling Hand#Level 11 (unused)", "Minotaur#Unused").
const NOT_FOR_TASKS = ['deadman', 'echo', 'unused'];

// row: a MonsterRow ({ page, sub }). → whether a task's monsters may hold it: false for a version
// marked by one of the words above. Such a row is no monster of the task, and no line of the
// monster list (amendment 11.3).
export function isTaskMonster(row) {
  const bracket = /\(([^)]*)\)\s*$/.exec(typeof row?.page === 'string' ? row.page : '')?.[1] ?? '';
  const version = typeof row?.sub === 'string' && row.sub.includes('#') ? row.sub.slice(row.sub.indexOf('#') + 1) : '';
  const words = `${bracket} ${version}`.toLowerCase().split(/[^a-z]+/);
  return !NOT_FOR_TASKS.some((word) => words.includes(word));
}

// One line per monster page of the rows, in the order of the data.
function monsterPagesOf(rows) {
  return [...Map.groupBy(rows, (row) => row.page)].map(([page, ofPage]) => {
    const combat = ofPage.map((row) => row.combatLevel).filter(Number.isInteger);
    const slayer = ofPage.map((row) => row.slayerLevel).filter(Number.isInteger);
    const known = ofPage.every((row) => Array.isArray(row.attributes));
    return {
      page,
      combatLevels: combat.length > 0 ? [Math.min(...combat), Math.max(...combat)] : null,
      slayerLevel: slayer.length > 0 ? Math.max(...slayer) : null,
      // Not known for one row is not known for the page: unknown is never "none".
      attributes: known ? ofPage[0].attributes.filter((attribute) => ofPage.every((row) => row.attributes.includes(attribute))) : null,
    };
  });
}

// monsters: [MonsterRow], or null. categories: the cleaned Slayer categories of the monster
// data. slayerTasks: the value of the slayer-tasks dataset, or null. gearTitles: the titles of
// the gear-tables dataset, in its order. pages: (title) → ParsedPage|null over the gear tables
// and, for a title that is none of them, over the task pages (read as a page without bucket
// rows). bosses: [BossEntry] of the boss catalogue. aliases: the table slayer-task-aliases.json.
// env: what buildActivity() takes. gonePages: [title] of monster pages the wiki marks as gone
// (goneMonsterPages of travel-pages.json): their rows are no monster of a task, as the versions
// isTaskMonster() leaves out.
// → SlayerCatalogue {
//     categories: [string],     the categories that have an entry, in the order of the data: all
//                               but "Bosses"
//     entry(category),          → SlayerEntry, found without regard to case; null for any other name
//     unknown(),                → the SlayerEntry of a task name that is no category (T4)
//     activity(id),             → { activity, entry: SlayerEntry|null } | null. For the id of an
//                               entry's activity (with that entry) and for the id of a monster
//                               activity that is a choice of some entry (entry null); null for
//                               every other id, a "boss:" id among them, and where the activity
//                               cannot be built
//     problems: [string]        for a log, never for the user
//   }
// It holds functions and what they built, and stays in the main process. An entry and a
// monster activity are built when first asked for and kept: building all of them takes a
// noticeable part of a second, building one does not.
// SlayerEntry {
//   category, taskKey,          the category as the data spells it and in lower case; null for T4
//   tier: 'T1'|'T2'|'T3'|'T4',
//   taskPage: string|null,      its page under "Slayer task/"
//   wikiPage: string|null,      the page a wiki link opens: the task page, else the monster page
//                               named like the category (with or without its final "s"), else the
//                               special page that is the wiki's own table for the task, else the
//                               one monster page of a category that has one; else null: a page of
//                               one monster of several speaks for none of the others
//   activity: Activity|null,    null without item data, without the pages it is built from, or
//                               when they hold no setup
//   specials: [{ activityId, kind: 'boss'|'monster', label, page, own }],
//   ownTable: boolean,          one of the specials is the wiki's own table for the task, and the
//                               task has no table on its own page
//   opens: string,              the id of the activity a task of the category opens on while the
//                               user has chosen none: that special's where ownTable, else the
//                               entry's own (slayerActivityId(category); UNKNOWN_ACTIVITY for T4).
//                               Never a boss's, and never that of a special monster of several
//   monsters: [MonsterRow],     the rows of the category themselves, in the order of the data,
//                               without the versions no task is done on (isTaskMonster) and
//                               the monster pages that are gone (gonePages)
//   monsterPages: [{ page, combatLevels: [low, high]|null, slayerLevel: int|null, attributes: [string]|null }],
//   attribute                   sharedAttribute() of the rows
// }
// What an entry holds is plain data. Nothing that is passed in is changed.
export function createSlayerCatalogue(input) {
  const { monsters = null, categories = null, slayerTasks = null, gearTitles = null, pages = null, bosses = null, aliases = null, env = null, gonePages = null } = input ?? {};
  const rows = listOf(monsters).filter((row) => isObject(row) && isText(row.page));
  const gone = new Set(listOf(gonePages).filter(isText));
  const onTaskRow = (row) => isTaskMonster(row) && !gone.has(row.page);
  const canBuild = (env?.index ?? null) !== null;
  const pageOf = (title) => {
    const page = typeof pages === 'function' ? pages(title) : null;
    return isObject(page) ? page : null;
  };

  // The categories by their lower-case form, in the spelling of the data.
  const byKey = new Map();
  for (const category of listOf(categories).filter(isText)) {
    const key = category.toLowerCase();
    if (key !== BOSSES && !byKey.has(key)) byKey.set(key, category);
  }
  const carries = (list, key) => listOf(list).some((category) => isText(category) && category.toLowerCase() === key);
  // The entry categories a group of rows carries, each once, in the spelling of the data.
  const categoriesOf = (ofRows) => [...new Set(ofRows.flatMap((row) => listOf(row.categories)).filter(isText).map((category) => category.toLowerCase()))]
    .filter((key) => byKey.has(key))
    .map((key) => byKey.get(key));
  const named = (ofRows) => ofRows.map((row) => ({ name: row.name, version: monsterVersion(row), page: row.page }));

  const gearList = [...new Set(listOf(gearTitles).filter(isText))];
  const bossList = listOf(bosses).filter(isObject);
  // A page some row of the boss table opens belongs to that boss, whatever it is named.
  const bossPages = new Set(bossList.flatMap((boss) => [boss.strategyPage, ...listOf(boss.activity?.wikiPages).map((page) => page?.title)]).filter(isText));
  // The strategy pages that can be a monster activity, in the order of the gear tables.
  const strategyTitles = gearList.filter((title) => title.endsWith(STRATEGIES) && title.length > STRATEGIES.length && !bossPages.has(title));

  // The task pages: those of the dataset in its order, then those among the gear tables.
  const isTaskTitle = (title) => isText(title) && title.startsWith(TASK_PAGE_PREFIX) && title.length > TASK_PAGE_PREFIX.length;
  const taskTitles = [...new Set([...listOf(slayerTasks?.titles), ...gearList].filter(isTaskTitle))];
  const taskTexts = isObject(slayerTasks?.pages) ? slayerTasks.pages : {};
  const pageRows = listOf(aliases?.pages).filter((row) => isObject(row) && isText(row.category) && isText(row.page));

  const problems = [];
  for (const category of byKey.values()) {
    if (slayerActivityId(category) === UNKNOWN_ACTIVITY) problems.push(`the category "${category}" has the activity id of an unknown task`);
  }
  // A dataset that is missing is no broken reference: the rows are held against a list that is there.
  if (Array.isArray(slayerTasks?.titles)) {
    for (const row of pageRows) {
      if (byKey.has(row.category.toLowerCase()) && !taskTitles.includes(row.page)) problems.push(`page of "${row.category}": the wiki has no page "${row.page}"`);
    }
  }

  // (lower-case category) → its task page or null (amendment 11.2, last paragraph): the page a
  // row of the alias table names, else the page whose infobox carries the category as its name,
  // else the page that is named like it behind the slash. A page that was read and has no
  // infobox is no task page ("Slayer task/Dragons" lists other task pages); a page whose text is
  // not at hand is joined by its title alone. Reading 85 infoboxes waits for the first entry.
  let taskPageOf = null;
  function joinTaskPages() {
    const byAlias = new Map();
    for (const row of pageRows) {
      const key = row.category.toLowerCase();
      if (taskTitles.includes(row.page) && !byAlias.has(key)) byAlias.set(key, row.page);
    }
    const byName = new Map();
    const byTitle = new Map();
    for (const title of taskTitles) {
      const text = Object.hasOwn(taskTexts, title) ? taskTexts[title]?.content : null;
      const name = typeof text === 'string' ? infoboxName(text) : '';
      if (name === null) continue;
      const titled = title.slice(TASK_PAGE_PREFIX.length).toLowerCase();
      if (!byTitle.has(titled)) byTitle.set(titled, title);
      if (name !== '' && !byName.has(name.toLowerCase())) byName.set(name.toLowerCase(), title);
    }
    return (key) => byAlias.get(key) ?? byName.get(key) ?? byTitle.get(key) ?? null;
  }

  // The bosses and special monsters of a category (amendment 11.3), by three joins, each exact:
  // the bosses with a setup whose own rows carry the category, in table order, those that open
  // one strategy page as one choice (the first of them stands for the page); the strategy
  // pages of the category's monster pages that are no boss's, in the order of the gear tables;
  // and the strategy page named after the category, where neither found it. A page without a
  // setup is no choice.
  // own: the page is the wiki's own table for the task itself, written for the task's own
  // monster and not for a boss or a special variant of it: the page named after the category,
  // the page of a monster page that is the only one of the category, and the page of a monster
  // page named like the category, with or without its final "s" (the Aviansie's, beside the
  // other Aviansie pages of the category). Any other monster page of several is one special
  // monster of the task (the Basilisk Knight of the Basilisks).
  function specialsOf(key, monsterPageNames) {
    const ofCategory = bossList.filter((boss) => isObject(boss.activity) && isText(boss.activity.id) && carries(boss.categories, key));
    const found = [...Map.groupBy(ofCategory, (boss) => (isText(boss.strategyPage) ? boss.strategyPage : boss)).values()].map((group) => ({
      activityId: group[0].activity.id,
      kind: 'boss',
      label: `${bossGroupName(group)} (boss): wiki setup`,
      page: isText(group[0].strategyPage) ? group[0].strategyPage : listOf(group[0].activity.wikiPages)[0]?.title ?? null,
      own: false,
    }));

    const monster = (title, own) => ({ activityId: monsterActivityId(title), kind: 'monster', label: `${subjectOf(title)}: wiki setup`, page: title, own });
    const onlyPage = monsterPageNames.length === 1 ? monsterPageNames[0] : null;
    const likeCategory = (page) => [key, key.replace(/s$/, '')].includes(page.toLowerCase());
    const ofMonsters = strategyTitles.filter((title) => monsterPageNames.includes(subjectOf(title)) && hasSetup(pageOf(title)));
    found.push(...ofMonsters.map((title) => monster(title, subjectOf(title) === onlyPage || likeCategory(subjectOf(title)))));

    const ofName = strategyTitles.find((title) => subjectOf(title).toLowerCase() === key && !monsterPageNames.includes(subjectOf(title)));
    if (ofName !== undefined && hasSetup(pageOf(ofName))) found.push(monster(ofName, true));
    return found;
  }

  function buildEntry(category) {
    const key = category.toLowerCase();
    const ofCategory = rows.filter((row) => carries(row.categories, key));
    // The joins read every page of the category; what the task is about leaves out the
    // versions no task is done on and the monster pages that are gone.
    const monsterPageNames = [...new Set(ofCategory.map((row) => row.page))];
    const onTask = ofCategory.filter(onTaskRow);
    const taskPageNames = [...new Set(onTask.map((row) => row.page))];

    taskPageOf ??= joinTaskPages();
    const taskPage = taskPageOf(key);
    const ownPage = taskPage === null ? null : pageOf(taskPage);
    const specials = specialsOf(key, monsterPageNames);
    const hasTable = listOf(ownPage?.variants).some((variant) => variant?.kind === 'table');
    const tier = hasTable ? 'T1' : specials.length > 0 ? 'T2' : 'T3';
    // A task with tables on its own page has its table; a page named after it is one more choice.
    const ownTable = tier !== 'T1' && specials.some((special) => special.own);

    // T1: the task page alone. T2 and T3: the general tables, and behind them what the task
    // page holds besides text: its example loadouts as variants, its inventories as extras.
    const generic = tier === 'T1' ? null : pageOf(GENERIC_PAGE);
    const withExamples = ownPage !== null && (hasSetup(ownPage) || listOf(ownPage.extras).length > 0);
    const shownPages = tier === 'T1'
      ? [{ page: ownPage, role: 'taskPage' }]
      : hasSetup(generic) ? [{ page: generic, role: 'generic' }, ...(withExamples ? [{ page: ownPage, role: 'taskPage' }] : [])] : [];
    const activity = canBuild && shownPages.length > 0
      ? buildActivity({
        id: slayerActivityId(category),
        kind: 'slayerTask',
        title: category,
        pages: shownPages,
        monsters: named(onTask),
        categories: [category],
        slayer: { category, taskNames: [], tier, ownTable },
        wilderness: placeOfSlayer(onTask, [category]),
      }, env)
      : null;

    const singular = key.replace(/s$/, '');
    const likeCategory = taskPageNames.find((page) => [key, singular].includes(page.toLowerCase()));
    const ownSpecial = specials.find((special) => special.own && isText(special.page))?.page;
    // Where the wiki's own table for the task is a choice, the task opens on it (the project's
    // ruling on question Q3 of the stage 3a plan). A boss and a special monster of several are
    // never chosen for the user: the task opens on its own activity.
    const opens = ownTable ? specials.find((special) => special.own).activityId : slayerActivityId(category);
    return {
      category,
      taskKey: key,
      tier,
      taskPage,
      wikiPage: taskPage ?? likeCategory ?? ownSpecial ?? (taskPageNames.length === 1 ? taskPageNames[0] : null),
      activity,
      specials,
      ownTable,
      opens,
      monsters: onTask,
      monsterPages: monsterPagesOf(onTask),
      attribute: sharedAttribute(onTask),
    };
  }

  // The entry of a task name that is no category: the general tables and nothing else. No
  // monster, no page and no choice is inferred from a name the data does not know.
  function buildUnknown() {
    const generic = canBuild ? pageOf(GENERIC_PAGE) : null;
    const activity = hasSetup(generic)
      ? buildActivity({
        id: UNKNOWN_ACTIVITY,
        kind: 'slayerTask',
        title: UNKNOWN_TITLE,
        pages: [{ page: generic, role: 'generic' }],
        monsters: [],
        categories: [],
        slayer: { category: null, taskNames: [], tier: 'T4', ownTable: false },
      }, env)
      : null;
    return {
      category: null,
      taskKey: null,
      tier: 'T4',
      taskPage: null,
      wikiPage: null,
      activity,
      specials: [],
      ownTable: false,
      opens: UNKNOWN_ACTIVITY,
      monsters: [],
      monsterPages: [],
      attribute: null,
    };
  }

  // The activity of a strategy page that is a choice of some entry: of a monster page whose
  // rows carry a category, with the rows of that page; else of a page named after a category,
  // with the rows of the category. It counts for the categories its rows carry, and a page
  // named after a category for that one first. null for an id that is no such page, and for a
  // page without a setup.
  function buildMonsterActivity(id) {
    const title = strategyTitles.find((candidate) => monsterActivityId(candidate) === id);
    if (title === undefined || !canBuild) return null;
    const subject = subjectOf(title);
    const ofPage = rows.filter((row) => row.page === subject);
    const ofMonster = categoriesOf(ofPage).length > 0;
    const namedAfter = ofMonster ? undefined : byKey.get(subject.toLowerCase());
    if (!ofMonster && namedAfter === undefined) return null;

    const page = pageOf(title);
    if (!hasSetup(page)) return null;
    const ofSubject = ofMonster ? ofPage : rows.filter((row) => carries(row.categories, namedAfter.toLowerCase()));
    const ofCategories = [...new Set([...(ofMonster ? [] : [namedAfter]), ...categoriesOf(ofSubject)])];
    return buildActivity({
      id,
      kind: 'monster',
      title: subject,
      pages: [{ page, role: 'strategy' }],
      monsters: named(ofSubject),
      categories: ofCategories,
      slayer: null,
      wilderness: placeOfSlayer(ofSubject, ofCategories),
    }, env);
  }

  const entries = new Map();
  const monsterActivities = new Map();
  let unknownEntry = null;
  const once = (cache, key, build) => {
    if (!cache.has(key)) cache.set(key, build());
    return cache.get(key);
  };

  function entry(category) {
    const key = typeof category === 'string' ? category.toLowerCase() : null;
    return byKey.has(key) ? once(entries, key, () => buildEntry(byKey.get(key))) : null;
  }

  function unknown() {
    unknownEntry ??= buildUnknown();
    return unknownEntry;
  }

  function activity(id) {
    if (typeof id !== 'string') return null;
    // The unknown task first: a category called "unknown" would have its id, and is reported.
    const found = id === UNKNOWN_ACTIVITY ? unknown() : id.startsWith(SLAYER_PREFIX) ? entry(id.slice(SLAYER_PREFIX.length)) : null;
    if (found?.activity) return { activity: found.activity, entry: found };
    if (!id.startsWith(MONSTER_PREFIX)) return null;
    const built = once(monsterActivities, id, () => buildMonsterActivity(id));
    return built ? { activity: built, entry: null } : null;
  }

  return { categories: [...byKey.values()], entry, unknown, activity, problems };
}
