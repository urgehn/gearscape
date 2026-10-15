// The Slayer task as the account holds it, and what it is (amendment 11.2 and 11.7).
//
// Both sources take the task's name from the game's own table, but they write a boss task in
// two ways: the RuneLite config stores the boss's own name as the task ("Vorkath"), the
// exporter the task "Boss" with the boss in a field beside it. currentTask() reads the section
// into one task for both. resolveTask() then says what that task is: a boss task, a wiki Slayer
// category, a boss task whose boss is not named, a name that matches nothing, or a name that
// cannot be judged because the monster data is missing.
//
// A name comes from a file on the user's disk. It is tidied and capped here and escaped where
// it is shown; nothing of its spelling is bent to make it match.

// The longest of the task names RuneLite and the exporter know has 29 characters ("The
// Thermonuclear Smoke Devil").
export const MAX_TASK_NAME = 80;

// The name of a boss task whose boss stands in another field, or is not known.
const BOSS_TASK = new Set(['boss', 'bosses']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const countOrNull = (value) => (Number.isInteger(value) && value >= 0 ? value : null);

// → the text trimmed, with single spaces, cut to MAX_TASK_NAME characters; '' for what is no text.
export function tidyTaskName(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_TASK_NAME).trim();
}

// → the form two names are compared in: tidied, in lower case, without a leading "the " (the
// game writes "The Abyssal Sire", the hiscores "Abyssal Sire"); '' for what is no text.
export function taskKey(text) {
  return tidyTaskName(text).toLowerCase().replace(/^the /, '');
}

const textOrNull = (value) => tidyTaskName(value) || null;

// The word Wilderness as a whole word: "Wilderness", "the Wilderness", "Wilderness Slayer Cave",
// not "Wildernessy". Getting there reads the places of a task by it as well.
const WILDERNESS = /(?:^|[^a-z])wilderness(?![a-z])/i;
// The master whose tasks must be done in the Wilderness, as taskKey() writes a name.
const WILDERNESS_MASTER = 'krystilia';

// → whether a text names the Wilderness; false for anything that is not text.
export function namesWilderness(text) {
  return typeof text === 'string' && WILDERNESS.test(text);
}

// → whether a master's name is Krystilia's, as a name is compared; false for anything that is no text.
export function isWildernessMaster(name) {
  return typeof name === 'string' && taskKey(name) === WILDERNESS_MASTER;
}

// A Slayer task is a Wilderness task, whose kills count only in the Wilderness, when its master
// is Krystilia or its location names the Wilderness (the project lead's ruling on Q1 of the
// Wilderness plan; the stage 3b part 1 plan, D3). The exporter names the master; the RuneLite
// config stores the location alone. → boolean
export function isWildernessTask(master, location) {
  return isWildernessMaster(master) || namesWilderness(location);
}

// slayerValue: the value of the account's slayer section; null when the account has none.
// → TaskState
//   { state: 'noSection' }
//   { state: 'noTask', points, streak }
//   { state: 'task', name, key, task, bossName, bossUnnamed, amount, initialAmount, master,
//     location, points, streak }
// task: the section's task name, tidied; null when it has none. bossName: the section's boss
// name, tidied, where it counts, else null. name: the boss where one counts, else the task.
// key: taskKey(name). bossUnnamed: the task is "Boss" or "Bosses" and no boss is named beside
// it; name is then the task. amount, initialAmount, points and streak are whole numbers from 0,
// or null when not known. master and location are tidied text or null.
//
// The boss name counts only beside the task "Boss" or "Bosses", or beside no task name. The
// exporter fills it from a varbit of its own whenever that is above 0, whatever the task is,
// and nothing says that the game clears the varbit when a boss task ends: read beside any other
// task, the boss of a task long finished would pass for the task.
//
// A name beside an amount of 0 is no task. Both sources clear the name themselves when a task
// ends; the rule only guards against one that was left.
export function currentTask(slayerValue) {
  if (slayerValue === null || typeof slayerValue !== 'object') return { state: 'noSection' };

  const task = tidyTaskName(slayerValue.task);
  const isBossTask = BOSS_TASK.has(taskKey(task));
  const bossName = task === '' || isBossTask ? tidyTaskName(slayerValue.bossName) : '';
  const amount = countOrNull(slayerValue.amount);
  const points = countOrNull(slayerValue.points);
  const streak = countOrNull(slayerValue.streak);
  if ((task === '' && bossName === '') || amount === 0) return { state: 'noTask', points, streak };

  const name = bossName === '' ? task : bossName;
  return {
    state: 'task',
    name,
    key: taskKey(name),
    task: task === '' ? null : task,
    bossName: bossName === '' ? null : bossName,
    bossUnnamed: isBossTask && bossName === '',
    amount,
    initialAmount: countOrNull(slayerValue.initialAmount),
    master: textOrNull(slayerValue.master),
    location: textOrNull(slayerValue.location),
    points,
    streak,
  };
}

// The boss tasks of the boss table, by the key of every name a task can carry: the boss-task
// name of a row ("The Cave Kraken Boss"), and the boss's own name ("Kraken"), which stands for
// the row's boss task. → Map<taskKey, { taskName, bossKeys }>. taskName is the boss-task name
// as the table spells it, and the boss's name for a row without one. bossKeys: the rows that
// carry the boss-task name, the row named like the key first, the others in table order (a
// Venenatis task opens Venenatis, which stands behind Spindel in the table).
function bossTasks(bossKeys) {
  const rows = listOf(bossKeys?.rows).filter((row) => isObject(row) && isText(row.key));
  const sharing = new Map(); // taskKey of a boss-task name → { taskName, rows }
  for (const row of rows.filter((entry) => isText(entry.slayerTaskName))) {
    const key = taskKey(row.slayerTaskName);
    if (!sharing.has(key)) sharing.set(key, { taskName: row.slayerTaskName, rows: [] });
    sharing.get(key).rows.push(row);
  }
  const ordered = (group, key) => [...group.filter((row) => taskKey(row.name) === key), ...group.filter((row) => taskKey(row.name) !== key)]
    .map((row) => row.key);

  const tasks = new Map();
  for (const [key, group] of sharing) tasks.set(key, { taskName: group.taskName, bossKeys: ordered(group.rows, key) });
  for (const row of rows) {
    const own = taskKey(row.name);
    if (own === '' || tasks.has(own)) continue;
    const group = isText(row.slayerTaskName) ? sharing.get(taskKey(row.slayerTaskName)) : null;
    tasks.set(own, group ? { taskName: group.taskName, bossKeys: ordered(group.rows, own) } : { taskName: row.name, bossKeys: [row.key] });
  }
  return tasks;
}

// bossKeys: the boss table. categories: the cleaned Slayer categories of the monster data, or
// [] while that dataset has no copy. aliases: the table slayer-task-aliases.json, or null.
// → TaskLookups { bosses, aliases, categories, hasCategories }, for resolveTask(). It holds Maps
// and stays in the main process.
// "Bosses" is a value of the monster data and no category a task leads to: the task of that
// name is a boss task. An alias row is followed only to a category the monster data has, and
// answers with the data's spelling of it.
export function buildTaskLookups({ bossKeys = null, categories = [], aliases = null } = {}) {
  const byKey = new Map();
  for (const category of listOf(categories).filter(isText)) {
    const key = taskKey(category);
    if (!BOSS_TASK.has(key) && !byKey.has(key)) byKey.set(key, category);
  }

  const byAlias = new Map();
  for (const row of listOf(aliases?.categories)) {
    if (!isObject(row) || !isText(row.task) || !isText(row.category)) continue;
    const category = byKey.get(taskKey(row.category));
    if (category !== undefined && !byAlias.has(taskKey(row.task))) byAlias.set(taskKey(row.task), category);
  }

  return { bosses: bossTasks(bossKeys), aliases: byAlias, categories: byKey, hasCategories: listOf(categories).some(isText) };
}

const asCategory = (category, via) => ({ kind: 'category', category, taskKey: category.toLowerCase(), via });

// taskState: from currentTask(). lookups: from buildTaskLookups().
// → ResolvedTask
//   { kind: 'none' }                                   no section, or no task
//   { kind: 'bossUnnamed' }                            "Boss" without its boss
//   { kind: 'boss', taskName, taskKey, bossKeys }      taskName as the table spells it, taskKey its key;
//                                                      bossKeys: the rows it counts for, the one to open first
//   { kind: 'category', category, taskKey, via }       category as the monster data spells it, taskKey the
//                                                      category in lower case; via: 'category' | 'alias'
//   { kind: 'unknown', name }                          the name matches nothing (tier T4)
//   { kind: 'noData', name }                           no monster data: the name is no boss task, and what
//                                                      else it is cannot be told
// In the order of amendment 11.2: a boss task; an alias row; a category, without regard to case.
// A boss that is named beside "Boss" and is no row of the boss table is unknown under its
// name, with or without monster data: it is a boss, so it is no category, and no alias is
// asked. Without monster data every other name that is no boss task is noData, also one an
// alias row names: the row leads to a category, and none is known.
export function resolveTask(taskState, lookups) {
  if (taskState?.state !== 'task') return { kind: 'none' };
  if (taskState.bossUnnamed) return { kind: 'bossUnnamed' };

  const { key, name } = taskState;
  const boss = lookups.bosses.get(key);
  if (boss) return { kind: 'boss', taskName: boss.taskName, taskKey: taskKey(boss.taskName), bossKeys: [...boss.bossKeys] };
  if (taskState.bossName !== null) return { kind: 'unknown', name };
  if (!lookups.hasCategories) return { kind: 'noData', name };

  if (lookups.aliases.has(key)) return asCategory(lookups.aliases.get(key), 'alias');
  if (lookups.categories.has(key)) return asCategory(lookups.categories.get(key), 'category');
  return { kind: 'unknown', name };
}
