// What the bank puts in the inventory of a setup GearScape packs itself (stage 3b part 2 plan, 4.3): the
// general setup of a skill, and a place whose page has no inventory. Its cells say what does their job
// (the `kit` of skillPage.js). From the bank each holds the best held item of them, and a cell the bank
// has nothing for is not there, so such an inventory never lists anything as missing; the slots left
// stand free for what the skill yields.

import { evaluateCondition } from '../setup/conditions.js';
import { heldRef } from '../setup/switches.js';
import { wholeCopy } from './tools.js';

const SLOTS = 28;
// A container that holds nothing any more: "Waterskin(0)".
const EMPTY = /\(0\)$/;
const FILLS_FREE = 'free';

const listOf = (value) => (Array.isArray(value) ? value : []);
const kitsOf = (grid) => listOf(grid?.cells).filter((cell) => cell?.kit !== undefined);

// Whether a grid is one GearScape packs: its cells say what does their job.
export const isPacked = (grid) => grid?.source === 'gearscape' && kitsOf(grid).length > 0;

// Lists of the ids an option of a cell can be, the best first: those of its name, then the versions of
// the item that no other option names; for a run energy potion the potions of its class, each with the
// most doses first.
function idsFor(name, options, ctx) {
  const { index, classIndex } = ctx;
  const idsNamed = (each) => [...index.equipmentIdsOfName(each), ...index.idsOfName(each)];
  const named = idsNamed(name);
  const job = named.map((id) => classIndex?.jobOf(id) ?? null).find((each) => each !== null) ?? null;
  if (job !== null) return classIndex.standIns(job).map((member) => [...member.ids].sort((a, b) => (index.dose(b) ?? 0) - (index.dose(a) ?? 0)));
  const others = options.flatMap((option) => idsNamed(option.name));
  const versions = named.flatMap((id) => index.family(id)).filter((id) => !others.includes(id));
  return [named, versions].map((ids) => [...new Set(ids)].filter((id) => !EMPTY.test(index.nameOf(id) ?? '')));
}

// How many of its item a cell stands for, by the level of the skill, the lowest number where the level is
// not known; null for what fills the free slots.
export function countOf({ count }, ctx) {
  if (count === null) return 1;
  if (count === FILLS_FREE) return null;
  const level = ctx.account?.sections?.skills?.value?.[count.skill]?.level ?? 1;
  return count.steps.findLast(([from]) => from <= level)?.[1] ?? count.steps[0][1];
}

// The held copy that does the job of a cell, and why it is packed: { found, why }, or null. A tool that is
// carried works in the form that is held, and one that is marked is marked in both (swaps.js).
export function heldFor({ options }, ctx) {
  const ownership = ctx.ownership.asHeld ?? ctx.ownership;
  for (const { name, why } of options) {
    for (const ids of idsFor(name, options, ctx)) {
      const found = wholeCopy(ownership, ids.filter((id) => !ctx.ownership.marked(id)));
      if (found !== null) return { found, why };
    }
  }
  return null;
}

// The names the first row of each gear list of a table gives: what "Recommended (wiki)" shows as worn.
function topNames(variant) {
  return Object.values(variant?.gear?.slots ?? {}).flatMap((cells) => listOf(cells).filter((cell) => cell.row === 1))
    .flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts.map((alt) => alt.wikiName))));
}

// grid: an InventoryGrid of an activity. ctx, call: the pair of setup/context.js. bank: the cells hold what
// the bank has (else the first choice of each, as the wiki names it). worn: [itemId], what the setup wears.
// carried: the setup carries a tool it cannot wield, which takes the first slot (cells.js).
// → the grid with 28 cells, filled from the first on; each has why: { code, params, sourceUrl? }, what it is
//   packed for. A cell of the bank is named by the item that is held. Any other grid as it is.
export function packedGrid(grid, ctx, call, { bank, worn = [], carried = false }) {
  if (!isPacked(grid)) return grid;
  const { index } = ctx;
  const idsOf = (name) => ctx.skilling?.idsOf(name) ?? index.idsOfName(name);
  const top = bank ? [] : topNames(call?.variant);
  const isWorn = (name) => (bank ? idsOf(name).some((id) => worn.includes(id)) : top.includes(name));
  // What a packed cell does is done: every name of it counts.
  const taken = [];
  const inUse = (name) => isWorn(name) || taken.includes(name);
  const packed = [];
  for (const cell of kitsOf(grid)) {
    const { options, requires, beside, onlyWith, notWith } = cell.kit;
    if (options.some(({ name }) => isWorn(name)) || notWith.some(inUse) || (onlyWith.length > 0 && !onlyWith.some(inUse))) continue;
    const [first] = options;
    if (!bank) {
      packed.push({ cell: { ...cell, why: first.why }, count: countOf(cell.kit, ctx), most: SLOTS });
    } else {
      if (requires !== null && evaluateCondition(requires, ctx, call) === 'unmet') continue;
      if (!beside.every((name) => wholeCopy(ctx.ownership, idsOf(name)) !== null)) continue;
      const held = heldFor(cell.kit, ctx);
      if (held === null) continue;
      const ref = heldRef(index, held.found.ownedId);
      packed.push({ cell: { ...cell, raw: ref.wikiName, wikiName: ref.wikiName, ref, why: held.why }, count: countOf(cell.kit, ctx), most: ctx.ownership.qty(held.found.ownedId) });
    }
    taken.push(...options.map(({ name }) => name));
  }
  // What fills the free slots takes those no other cell asks for.
  const free = SLOTS - Number(carried && bank) - packed.reduce((sum, { count, most }) => sum + (count === null ? 0 : Math.min(count, most)), 0);
  const cells = packed.flatMap(({ cell, count, most }) => Array(Math.min(count ?? Math.max(free, 0), most)).fill(cell));
  const filled = carried && bank ? [null, ...cells] : cells;
  return { ...grid, cells: [...filled, ...Array(Math.max(0, SLOTS - filled.length)).fill(null)] };
}
