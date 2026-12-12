// What a skilling setup says of its own (stage 3b part 2 plan, section 7): whose order the general setup
// of a skill is, that GearScape packs the inventory of a place whose page has none, and what the free
// slots are for.

import { reason } from '../setup/reasons.js';
import { WEIGHT_OUTFIT, wikiUrl } from './ladder.js';
import { isComposed, isPacked } from './pack.js';

const SKILLING_PAGE = wikiUrl('Skilling equipment');
const listOf = (value) => (Array.isArray(value) ? value : []);

// The steps of the order a general setup of the skill is put together in (ladderOf()), where it has more
// than one: {} where there is no order to say.
function stepsOf(row) {
  const steps = [
    [row.tool !== null, 'tool'],
    [row.outfits.length > 0, 'outfit'],
    [row.items.length > 0, 'single items'],
    [row.moves && !row.outfits.includes(WEIGHT_OUTFIT), 'Graceful'],
  ].filter(([has]) => has).map(([, name]) => name);
  return steps.length > 1 ? { steps } : {};
}

// ctx, call: the pair of setup/context.js. inventories: the InventoryResults of the setup. selection: its
// Selection from the bank, or null where the wiki's lists are shown. blank: the setup is one from a bank
// that is not known, of which nothing is shown. → [Reason]
//   of a general setup: SKILL_TABLE where an item is shown, SKILL_NOT_FOUND where the bank has none to
//   show, or SKILL_NONE for a skill the wiki lists nothing for; and INV_FREE where the skill has something
//   to fill the free slots with
//   of a place with an inventory GearScape packs: SKILL_PACK, where something stands in it
//   of every other setup: none; and of a blank one only that the wiki lists nothing for the skill
export function skillNotes(ctx, call, inventories, selection = null, blank = false) {
  const { activity, variant } = call;
  if (!isComposed(call)) {
    const packs = !blank && listOf(variant?.inventories).some(isPacked) && inventories.some((inventory) => listOf(inventory?.cells).some((cell) => cell !== null));
    return packs ? [reason('SKILL_PACK', { place: activity.title })] : [];
  }
  const row = ctx.skilling?.table.skills.find((each) => each.skill === ctx.skilling.placeOf(activity)?.skills[0]);
  const skill = activity.title;
  const lists = Object.values(variant.gear?.slots ?? {}).some((rows) => rows.length > 0) || listOf(row?.pack).length > 0;
  const cells = listOf(inventories[0]?.cells);
  const free = cells.filter((cell) => cell === null).length;
  // "These items" is said of items that are there: not where the bank holds none of them.
  const shown = (selection === null || cells.length > free || Object.values(selection.slots).some((slot) => slot.pick !== null));
  return [
    ...(!lists ? [reason('SKILL_NONE', { skill }, SKILLING_PAGE)] : blank ? [] : [shown ? reason('SKILL_TABLE', { skill, ...stepsOf(row) }) : reason('SKILL_NOT_FOUND', { skill })]),
    ...(!blank && row?.product && free > 0 ? [reason('INV_FREE', { n: free, product: row.product })] : []),
  ];
}
