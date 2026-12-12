// Whether the account's Slayer task counts for a boss (amendment 11.4). It does when the task
// is a boss task for that boss, or a task for a Slayer category of the boss's own monster
// rows: Vorkath's rows carry "Blue Dragons", so a Blue dragons task counts for Vorkath. The
// answer is the task context of every setup of the boss: on a matching task the Slayer helmet
// works, and a requirement "an active Slayer task for X" is met.
//
// setupTaskOf() then says what the setups are built as: a boss that is only fought on a task has no
// setup for any other time.
//
// The section is read by currentTask(), so the task is the same one for every reader: a name
// beside an amount of 0 is no task, and the boss a section names counts only beside the task
// "Boss" or "Bosses".

import { currentTask, resolveTask, taskKey } from '../slayer/taskName.js';

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
// A task is "Blue dragons" where the wiki's category is "Blue Dragons", and a singular may meet a plural.
const singular = (name) => name.replace(/s$/, '');

const unknown = () => ({ onTask: 'unknown', taskName: null, category: null });
// A boss task names the boss, or, where several rows carry the task (the three Dagannoth Kings;
// Venenatis and Spindel), the task as the boss table spells it: it counts for each of them.
const onBossTask = (entry, resolved = null) => ({
  onTask: true,
  taskName: listOf(resolved?.bossKeys).length > 1 && isText(resolved.taskName) ? resolved.taskName : entry.name,
  category: null,
});
const onCategoryTask = (category) => ({ onTask: true, taskName: category, category });

// entry: a BossEntry. → whether the boss can be a Slayer task at all: it has a boss task of
// its own, or one of its monsters belongs to a Slayer category. A raid or a skilling boss is
// neither, and the switch "I am on a Slayer task for this boss" has nothing to say there.
export function canBeTask(entry) {
  return isText(entry?.slayerTaskName) || (Array.isArray(entry?.categories) && entry.categories.some(isText));
}

// Whether a hard requirement cannot be met without an active Slayer task.
function asksForTask(req) {
  if (req?.t === 'slayerTask') return true;
  if (req?.t === 'all') return listOf(req.of).some(asksForTask);
  return req?.t === 'any' && listOf(req.of).length > 0 && req.of.every(asksForTask);
}

// entry: a BossEntry. → whether the boss can only be fought on a Slayer task (Kraken, Cerberus and six
// more): its hard requirements hold an active one. Without them (the wiki's page about bosses is
// missing) it is not known, which is no such boss.
export const onlyOnTask = (entry) => listOf(entry?.hard).some(asksForTask);

// Whether the switch "I am on a Slayer task for this boss" has something to say of a boss: it can be a
// task, and it can be fought without one.
export const canSwitchTask = (entry) => canBeTask(entry) && !onlyOnTask(entry);

// Without task lookups: the names are compared as they stand. The task is this boss's when it
// carries the boss's name or its boss-task name; else a category of the boss's rows that
// differs from the task by case and a final "s" at most. The name is asked before the categories.
function byNames(entry, task, categories) {
  const own = [entry?.slayerTaskName, entry?.name].map(taskKey).filter((name) => name !== '');
  if (own.includes(task.key)) return onBossTask(entry);

  // A boss named beside "Boss" says which boss; it is no category.
  const wanted = task.bossName === null ? singular(task.key) : '';
  const category = wanted === '' ? undefined : categories.find((candidate) => singular(taskKey(candidate)) === wanted);
  return category === undefined ? null : onCategoryTask(category);
}

// With them the task is resolved first: through the boss table, the alias table and the
// categories of the monster data. A boss task counts for the rows of the boss table it names,
// a category task for a boss whose rows carry the category.
function byLookups(entry, task, categories, lookups) {
  const resolved = resolveTask(task, lookups);
  // What the name is cannot be told: it may be a task for this boss.
  if (resolved.kind === 'noData') return unknown();
  if (resolved.kind === 'boss') return resolved.bossKeys.includes(entry?.key) ? onBossTask(entry, resolved) : null;
  if (resolved.kind !== 'category') return null;

  const category = categories.find((candidate) => candidate.toLowerCase() === resolved.taskKey);
  return category === undefined ? null : onCategoryTask(category);
}

// entry: a BossEntry; read are key, name, slayerTaskName and categories. slayerValue: the value
// of the account's slayer section, null when the account has none. lookups: the task lookups
// of buildTaskLookups(), or null.
// → { onTask: true|false|'unknown', taskName: string|null, category: string|null }
//   'unknown': no Slayer section; a boss task that does not say which boss it is for; with
//     lookups, a task that is no boss task while the monster data is missing.
//   false: no task, or another one; taskName is then the task as the account holds it (the
//     boss of a boss task, else the task).
//   true by the boss's name or its task name: taskName is the entry's name.
//   true by a category of the boss's rows: taskName and category are that category, as the
//     entry spells it.
// With lookups a task reaches a category through the alias table as well ("Kalphites" is the
// category Kalphite, "Brutal black dragons" are Black Dragons), and a boss task counts for every
// row that carries its name (a Venenatis task for Spindel).
export function bossOnTask(entry, slayerValue, lookups = null) {
  const task = currentTask(slayerValue);
  if (task.state === 'noSection') return unknown();
  if (task.state === 'noTask') return { onTask: false, taskName: null, category: null };
  // "Boss" names no boss by itself. It may be this one.
  if (task.bossUnnamed) return unknown();

  const categories = Array.isArray(entry?.categories) ? entry.categories.filter(isText) : [];
  const match = lookups === null ? byNames(entry, task, categories) : byLookups(entry, task, categories, lookups);
  return match ?? { onTask: false, taskName: task.name, category: null };
}

// The task context of a setup that is for a task, whoever asks for it: that of a Slayer category (the
// rulings of the full trip, A2), and of a boss that is only fought on a task (A1). own: what the
// account's own task says, as bossOnTask() answers. taskName, category: the task the setup is for.
// → own where the account is on it; else that task, with `own`: what the account's own task says
// (false, or 'unknown'). It is what the hard requirement and the list read, which speak of the
// account as it is (reqContext() of context.js), and nothing of the account's task (its master, its
// place) is said of such a setup.
export function forTask(own, { taskName = null, category = null } = {}) {
  return own.onTask === true ? own : { onTask: true, taskName, category, own: own.onTask };
}

// entry: a BossEntry. own: its bossOnTask(). → the task context of every setup of the boss: own, but for
// a boss that is only fought on a task, whose setups are all for one; `only` then says why.
export function setupTaskOf(entry, own) {
  return onlyOnTask(entry) ? { ...forTask(own, { taskName: entry.name }), only: true } : own;
}
