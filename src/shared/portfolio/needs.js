// Where the gear of a bank is needed: at which bosses, and whether for Slayer, GearScape itself would wear or
// bring an item. The answer is the engine's own, from the walk of "From my bank" (selectSlots()), so an item
// is needed where the setup on screen has it and nowhere else. It says nothing of what no place covers: the
// Wilderness, skilling, clues and quests.

import { selectSlots } from '../setup/select.js';
import { tablesOf } from '../upgrades/upgrades.js';

// ctx: the SetupContext of the account. Its bank has to be known (ctx.ownership.bankKnown): with the bank
// unread this would be the setup of what is worn and carried alone. places: from placesOf(). yieldImpl: () →
// a promise, the turn the event loop gets after every place; where it fails, so does this.
// → Map<owned id, [{ activityId, name, members: [activityId], slayer, how: 'worn'|'brought' }]>, the places in
//   the order given, each once per id. members: every boss of the place, for bosses that share a page. how:
//   'brought' for a special-attack weapon that no style of the place wears. An id that no setup picks is not
//   in the Map. The ids are those that are held, so an item is looked up by each id of its family.
export async function neededAt(ctx, places, yieldImpl = async () => {}) {
  const needed = new Map();
  for (const place of places) {
    const worn = new Set();
    const brought = new Set();
    // One table for each combat style: a bow is no less needed where the whip is the better weapon.
    for (const { call } of tablesOf(place)) {
      const { slots, special } = selectSlots(ctx, call, { explain: false });
      for (const { pick } of Object.values(slots)) if (pick !== null) worn.add(pick.ownedId);
      for (const { ownedId } of special) brought.add(ownedId);
    }
    const { activityId, name, slayer } = place;
    const members = place.members.map((member) => member.activityId);
    for (const id of new Set([...worn, ...brought])) {
      if (!needed.has(id)) needed.set(id, []);
      needed.get(id).push({ activityId, name, members, slayer, how: worn.has(id) ? 'worn' : 'brought' });
    }
    await yieldImpl();
  }
  return needed;
}
