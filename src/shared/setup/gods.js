// The gods of the God Wars Dungeon and what is worn for them (src/shared/data/order-exceptions.js, GODS_AT and GOD_ITEMS).
import { GODS_AT, GOD_ITEMS, NOT_OF_THE_GOD } from '../data/order-exceptions.js';

const keyOf = (activity) => activity?.id?.replace(/^boss:/, '');

// activity: an Activity. → the gods whose followers are where the boss is, as GOD_ITEMS names them; [] anywhere else.
export function godsAt(activity) {
  const key = keyOf(activity);
  return typeof key === 'string' && Object.hasOwn(GODS_AT, key) ? GODS_AT[key] : [];
}

// Whether a worn item is one of a god, by its equipment name: it carries the name of the god, or stands in the table.
// The wiki and the game write some names with other capitals (Toxic Staff of the Dead).
const NAMED = Object.fromEntries(Object.entries(GOD_ITEMS).map(([god, names]) => [god, new Set(names.map((name) => name.toLowerCase()))]));
export const isOfGod = (god, name) => typeof name === 'string' && (NAMED[god].has(name.toLowerCase()) || (name.includes(god) && !NOT_OF_THE_GOD.includes(name)));

// 'Ancient' stands for Zaros in the names of his items. A player knows the god by his own name.
export const godName = (god) => (god === 'Ancient' ? 'Zaros' : god);
