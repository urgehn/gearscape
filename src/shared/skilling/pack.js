// What the bank puts in the inventory of a setup GearScape packs itself (stage 3b part 2 plan, 4.3): the
// general setup of a skill, and a place whose page has no inventory. Its cells say what does their job
// (the `kit` of skillPage.js). From the bank each holds the best held item of them, and a cell the bank
// has nothing for is not there; the slots left stand free for what the skill yields. What the wiki says to
// bring to a place and the bank has nothing for goes past the 28, where the panel counts it as not found;
// what may help a skill is no list of that, so its general setup names nothing as missing.

import { evaluateCondition } from '../setup/conditions.js';
import { tradeOfId } from '../setup/context.js';
import { heldRef } from '../setup/switches.js';
import { wholeCopy } from './tools.js';

const SLOTS = 28;
// A container that holds nothing any more: "Waterskin(0)".
const EMPTY = /\(0\)$/;
const FILLS_FREE = 'free';

const listOf = (value) => (Array.isArray(value) ? value : []);
const kitsOf = (grid) => listOf(grid?.cells).filter((cell) => cell?.kit !== undefined);

// Whether a call is for the general setup of a skill, which GearScape puts together from what the wiki
// lists (activity.js).
export const isComposed = (call) => call?.variant?.source === 'gearscape';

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

// The held copy that does the job of a cell, why it is packed, and the option it is: { found, why, name }, or
// null. A tool that is carried works in the form that is held, and one that is marked is marked in both
// (swaps.js).
export function heldFor({ options }, ctx) {
  const ownership = ctx.ownership.asHeld ?? ctx.ownership;
  for (const { name, why } of options) {
    for (const ids of idsFor(name, options, ctx)) {
      const found = wholeCopy(ownership, ids.filter((id) => !ctx.ownership.marked(id)));
      if (found !== null) return { found, why, name };
    }
  }
  return null;
}

// Whether the bank holds what stands in for a cell where nothing does its job in full: an antidote, which
// makes poison of venom. inventory.js fills the wiki's cell with it, and says what it does.
function standsIn({ options }, ctx) {
  const { index, classIndex, ownership } = ctx;
  const job = options.flatMap(({ name }) => index.idsOfName(name)).map((id) => classIndex?.jobOf(id) ?? null).find((each) => each !== null) ?? null;
  return job !== null && classIndex.fallbacks(job).some(({ to, onlyIds }) => classIndex.standIns(to)
    .some(({ ids }) => (onlyIds === null || ids.every((id) => onlyIds.includes(id))) && wholeCopy(ownership, ids) !== null));
}

// Whether the bank holds a version of an option that is marked, broken or empty: it was found, and packs
// nothing all the same.
const isHeld = ({ options }, { index, ownership }) => options.flatMap(({ name }) => index.idsOfName(name)).some((id) => ownership.total([id, ...index.family(id)]) > 0);

// Whether a cell of a grid GearScape packs is gear of which the bank holds none.
export const isLackingKit = (cell, { index, ownership }) =>
  cell?.kit !== undefined && cell.ref.itemIds.some((id) => index.equipmentFor(id) !== null) && ownership.total(cell.ref.itemIds) === 0;

// A cell the bank has nothing for, named by the best item that can be bought, where one can: a Chisel, and
// not the Jeweller's chisel it is made into.
function lackingCell(cell, ctx) {
  const { options } = cell.kit;
  const bought = options.map(({ name, why }) => ({ name, why, id: ctx.index.idsOfName(name)[0] ?? null }))
    .find(({ id }) => id !== null && tradeOfId(ctx, id).tradeable === true);
  if (bought === undefined) return { ...cell, why: options[0].why };
  return { ...cell, raw: bought.name, wikiName: bought.name, ref: heldRef(ctx.index, bought.id), why: bought.why };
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
//   packed for. A cell of the bank is named by the item that is held; overflow: the cells of a place the bank
//   has nothing for, as the wiki names them. Any other grid as it is.
export function packedGrid(grid, ctx, call, { bank, worn = [], carried = false }) {
  if (!isPacked(grid)) return grid;
  const { index } = ctx;
  const idsOf = (name) => ctx.skilling?.idsOf(name) ?? index.idsOfName(name);
  const top = bank ? [] : topNames(call?.variant);
  const isWorn = (name) => (bank ? idsOf(name).some((id) => worn.includes(id)) : top.includes(name));
  // What is packed, by the name of the option it is: of a list of the wiki, every name of the cell.
  const taken = [];
  const inUse = (name) => isWorn(name) || taken.includes(name);
  const packed = [];
  const lacking = [];
  for (const cell of kitsOf(grid)) {
    const { options, requires, beside, onlyWith, notWith } = cell.kit;
    if (options.some(({ name }) => isWorn(name)) || notWith.some(inUse) || (onlyWith.length > 0 && !onlyWith.some(inUse))) continue;
    const [first] = options;
    if (!bank) {
      packed.push({ cell: { ...cell, why: first.why }, count: countOf(cell.kit, ctx), most: SLOTS });
      taken.push(...options.map(({ name }) => name));
    } else {
      if (requires !== null && evaluateCondition(requires, ctx, call) === 'unmet') continue;
      if (!beside.every((name) => wholeCopy(ctx.ownership, idsOf(name)) !== null)) continue;
      const best = heldFor(cell.kit, ctx);
      if (best === null) {
        const held = isHeld(cell.kit, ctx);
        const needless = beside.length > 0 || held || notWith.some((name) => lacking.some(({ kit }) => kit.options.some((option) => option.name === name)));
        if (!held && standsIn(cell.kit, ctx)) packed.push({ cell: { ...cell, why: first.why }, count: 1, most: 1 });
        else if (!isComposed(call) && !needless) lacking.push(...Array(countOf(cell.kit, ctx) ?? 1).fill(lackingCell(cell, ctx)));
        continue;
      }
      const ref = heldRef(index, best.found.ownedId);
      packed.push({ cell: { ...cell, raw: ref.wikiName, wikiName: ref.wikiName, ref, why: best.why }, count: countOf(cell.kit, ctx), most: ctx.ownership.qty(best.found.ownedId) });
      taken.push(best.name);
    }
  }
  // What fills the free slots takes those no other cell asks for.
  const free = SLOTS - Number(carried && bank) - packed.reduce((sum, { count, most }) => sum + (count === null ? 0 : Math.min(count, most)), 0);
  const cells = packed.flatMap(({ cell, count, most }) => Array(Math.min(count ?? Math.max(free, 0), most)).fill(cell));
  const filled = carried && bank ? [null, ...cells] : cells;
  return { ...grid, cells: [...filled, ...Array(Math.max(0, SLOTS - filled.length)).fill(null)], overflow: [...listOf(grid.overflow), ...lacking] };
}
