// Which Slayer activities are in the Wilderness throughout, whoever asks and whatever the task: the zone, the
// risk limit, the general Wilderness table and the warning hang on it (callZone() of context.js, taskFlags()
// and taskNotes() of buildSetup.js).

import { WILDERNESS_CATEGORIES } from '../data/order-exceptions.js';
import { isWildernessMaster } from './taskName.js';

const listOf = (value) => (Array.isArray(value) ? value : []);

// rows: the MonsterRows of an activity. categories: its Slayer categories. → why it is done in the
// Wilderness alone:
//   'place'    the wiki finds its monsters nowhere else (WILDERNESS_CATEGORIES);
//   'master'   no master but Krystilia assigns them, and her tasks count in the Wilderness alone. Some live
//              elsewhere too, where no kill counts for a task: wiki, Slayer task/Green dragons, of those in
//              the Corsair Cove Dungeon, they "do not contribute towards a Slayer task";
//   null       neither, or nobody assigns them.
export function onlyInWilderness(rows, categories) {
  if (listOf(categories).some((category) => WILDERNESS_CATEGORIES.includes(category))) return 'place';
  const masters = listOf(rows).flatMap((row) => listOf(row?.assignedBy));
  return masters.length > 0 && masters.every(isWildernessMaster) ? 'master' : null;
}

// rows, categories: as above. → the place in the Wilderness that a Slayer activity carries (Activity.wilderness):
// the zone of a Wilderness task, and why; null for every other.
export function placeOfSlayer(rows, categories) {
  const only = onlyInWilderness(rows, categories);
  return only === null ? null : { zone: 'task', only };
}

// activity: an Activity, or null. → why it is done in the Wilderness alone, or null: of a Slayer activity. A
// boss has a zone and levels of its own.
export const onlyThere = (activity) => activity?.wilderness?.only ?? null;
