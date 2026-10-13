// Whether the account's Slayer task counts for a boss (amendment 11.4). It does when the task
// is a boss task for that boss, or a task for a Slayer category of the boss's own monster
// rows: Vorkath's rows carry "Blue Dragons", so a Blue dragons task counts for Vorkath. The
// answer is the task context of every setup of the boss: on a matching task the Slayer helmet
// works, and a requirement "an active Slayer task for X" is met.

// The name of a boss task whose boss stands in another field, or is not known.
const BOSS_TASK = new Set(['boss', 'bosses']);

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const tidy = (text) => text.trim().replace(/\s+/g, ' ');
// The form two names are compared in. The game writes "The Abyssal Sire", the hiscores "Abyssal Sire".
const key = (text) => (isText(text) ? tidy(text).toLowerCase().replace(/^the /, '') : '');
// A task is "Blue dragons" where the wiki's category is "Blue Dragons", and a singular may meet a plural.
const singular = (name) => name.replace(/s$/, '');

// entry: a BossEntry. → whether the boss can be a Slayer task at all: it has a boss task of
// its own, or one of its monsters belongs to a Slayer category. A raid or a skilling boss is
// neither, and the switch "I am on a Slayer task for this boss" has nothing to say there.
export function canBeTask(entry) {
  return isText(entry?.slayerTaskName) || (Array.isArray(entry?.categories) && entry.categories.some(isText));
}

// entry: a BossEntry; read are name, slayerTaskName and categories. slayerValue: the value of
// the account's slayer section, null when the account has none.
// → { onTask: true|false|'unknown', taskName: string|null, category: string|null }
//   'unknown': no Slayer section, or a boss task that does not say which boss it is for.
//   false: no task, or another one; taskName is then the boss of a boss task, else the task.
//   true by the boss's name or its task name: taskName is the entry's name.
//   true by a category of the boss's rows: taskName and category are that category.
// The name is asked before the categories.
export function bossOnTask(entry, slayerValue) {
  if (slayerValue === null || typeof slayerValue !== 'object') return { onTask: 'unknown', taskName: null, category: null };

  const task = isText(slayerValue.task) ? tidy(slayerValue.task) : null;
  const boss = isText(slayerValue.bossName) ? tidy(slayerValue.bossName) : null;
  if (task === null && boss === null) return { onTask: false, taskName: null, category: null };
  // "Boss" names no boss by itself. It may be this one.
  if (boss === null && BOSS_TASK.has(key(task))) return { onTask: 'unknown', taskName: null, category: null };

  const own = [entry?.slayerTaskName, entry?.name].map(key).filter((name) => name !== '');
  if ([boss, task].some((name) => own.includes(key(name)))) return { onTask: true, taskName: entry.name, category: null };

  const wanted = singular(key(task));
  const categories = Array.isArray(entry?.categories) ? entry.categories.filter(isText) : [];
  const category = wanted === '' ? undefined : categories.find((candidate) => singular(key(candidate)) === wanted);
  if (category !== undefined) return { onTask: true, taskName: category, category };

  return { onTask: false, taskName: boss ?? task, category: null };
}
