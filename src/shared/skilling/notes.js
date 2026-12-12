// What a skilling setup says of its own (stage 3b part 2 plan, section 7): whose order the general setup
// of a skill is, that GearScape packs the inventory of a place whose page has none, and what the free
// slots are for.

import { reason } from '../setup/reasons.js';
import { wikiUrl } from './ladder.js';
import { isPacked } from './pack.js';

const SKILLING_PAGE = wikiUrl('Skilling equipment');
const listOf = (value) => (Array.isArray(value) ? value : []);

// Whether a call is for the general setup of a skill, which GearScape puts together from what the wiki
// lists (activity.js).
export const isComposed = (call) => call?.variant?.source === 'gearscape';

// ctx, call: the pair of setup/context.js. inventories: the InventoryResults of the setup. → [Reason]
//   of a general setup: SKILL_TABLE, or SKILL_NONE for a skill the wiki lists nothing for; and INV_FREE
//   where the skill has something to fill the free slots with
//   of a place with an inventory GearScape packs: SKILL_PACK
//   of every other setup: none
export function skillNotes(ctx, call, inventories) {
  const { activity, variant } = call;
  if (!isComposed(call)) return listOf(variant?.inventories).some(isPacked) ? [reason('SKILL_PACK', { place: activity.title })] : [];
  const row = ctx.skilling?.table.skills.find((each) => each.skill === ctx.skilling.placeOf(activity)?.skills[0]);
  const skill = activity.title;
  const lists = Object.values(variant.gear?.slots ?? {}).some((rows) => rows.length > 0) || listOf(row?.pack).length > 0;
  const free = listOf(inventories[0]?.cells).filter((cell) => cell === null).length;
  return [
    lists ? reason('SKILL_TABLE', { skill }) : reason('SKILL_NONE', { skill }, SKILLING_PAGE),
    ...(row?.product && free > 0 ? [reason('INV_FREE', { n: free, product: row.product })] : []),
  ];
}
