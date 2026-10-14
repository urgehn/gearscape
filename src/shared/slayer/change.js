// What two moments of the Slayer task say about a change (amendment 11.8).
//
// A moment is the task as currentTask() reads it, so the exporter's task "Boss" with the boss
// "Vorkath" beside it and RuneLite's task "Vorkath" are one task, and a boss name the exporter
// left beside another task is not seen. No dataset is asked: a moment is compared by the key of
// its name, which both sources take from the game's own table.

import { currentTask } from './taskName.js';

// The one source that follows the game within seconds. RuneLite saves its config every few
// minutes, so a task read from there can be that far behind.
const LIVE_SOURCE = 'exporter';

// slayerSection: account.sections.slayer ({ value, at, source }), or undefined without one.
// → { known, key, name, amount, canLag }
// known false: there is no section, or a boss task whose boss is not named, which says that
// there is a task and not which. Such a moment is compared with nothing. key and name are then
// null. known true with key null: the account has no task. Else key and name are those of
// currentTask() and amount the amount left, null when not known. canLag: the section was not
// written by the exporter, so it can be minutes behind the game.
export function taskMoment(slayerSection) {
  const canLag = slayerSection?.source !== LIVE_SOURCE;
  const task = currentTask(slayerSection?.value ?? null);
  const none = { key: null, name: null, amount: null, canLag };
  if (task.state === 'noSection' || (task.state === 'task' && task.bossUnnamed)) return { known: false, ...none };
  if (task.state === 'noTask') return { known: true, ...none };
  return { known: true, key: task.key, name: task.name, amount: task.amount, canLag };
}

const isKnown = (moment) => moment !== null && typeof moment === 'object' && moment.known === true;

// previous, next: two moments of one account, in the order they were seen.
// → null | 'new' | 'done'
// null when either is not known. 'new': no task before and one now; a task of another key; or
// the same key with more left than before, which is the same task given again (within one
// assignment the amount only falls). 'done': a task before and none now.
export function taskChange(previous, next) {
  if (!isKnown(previous) || !isKnown(next)) return null;
  if (next.key === null) return previous.key === null ? null : 'done';
  if (previous.key !== next.key) return 'new';
  const again = Number.isInteger(previous.amount) && Number.isInteger(next.amount) && next.amount > previous.amount;
  return again ? 'new' : null;
}
