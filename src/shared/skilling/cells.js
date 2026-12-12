// The tools in the inventory of a skilling setup (stage 3b part 2 plan, 4.2 and 4.3): which held tool a
// cell of the wiki's grid that packs one holds, that a worn tool gives its cell back, and the cell of a
// tool the account carries because it cannot wield it. One tool of a kind does the job: a second one is
// never packed. inventory.js asks this of every item cell before its own rules.

import { heldRef } from '../setup/switches.js';
import { toolAsks, useState, usableTools, wholeCopy } from './tools.js';

const listOf = (value) => (Array.isArray(value) ? value : []);

// tools: buildTools(). ref: the ItemRef of a cell. → the ToolRow of the pickaxe, axe or harpoon it
// packs, null for anything else.
const rowOf = (tools, ref) => tools.toolOf(ref?.wikiName) ?? tools.toolOfId(ref?.displayId);

// The ids of the hand tools that do the job of a cell of their kind, the best first; [] for an item that
// does something no other does.
const handsFor = (tools, kind, ref) => {
  const { rows } = tools.hands[kind];
  const own = rows.find((row) => row.itemIds.some((id) => listOf(ref.itemIds).includes(id)));
  return own?.hasStandIn === false ? [] : rows.filter((row) => row.standsIn).flatMap((row) => row.itemIds);
};

// An inventory of GearScape's own, for a setup that carries its tool and has no grid of the wiki.
export const TOOL_GRID = Object.freeze({ label: 'Inventory', headingPath: Object.freeze([]), source: 'gearscape', orient: 'v', cells: Object.freeze(Array(28).fill(null)), overflow: Object.freeze([]), runePouch: null });

// cells: [GridCell]. → the place of the last cell of the item that takes the most slots, -1 where none
// takes two.
function lastOfTheMost(cells) {
  const groups = [...Map.groupBy(cells.keys().filter((at) => cells[at]?.kind === 'item' && cells[at].ref), (at) => cells[at].ref.wikiName).values()];
  return groups.reduce((most, group) => (group.length > Math.max(1, most.length) ? group : most), []).at(-1) ?? -1;
}

// grid: an InventoryGrid. → the grid with one cell more: in its first empty slot; in a full grid, in the last
// slot of the item it packs most of (one essence fewer), else below the 28.
export function withCell(grid, cell) {
  const empty = grid.cells.indexOf(null);
  const at = empty < 0 ? lastOfTheMost(grid.cells) : empty;
  return at < 0 ? { ...grid, overflow: [...grid.overflow, cell] } : { ...grid, cells: grid.cells.map((each, i) => (i === at ? cell : each)) };
}

// grid: an InventoryGrid. rules: the SkillRules of the setup on screen (place.js), or null.
// → the grid with the tool the setup carries. The grid as it is where no tool is carried or a cell packs
// one of the kind.
export function withCarriedTool(grid, rules, ctx) {
  const carried = rules?.carried ?? null;
  if (carried === null) return grid;
  const { tools } = ctx.skilling;
  if ([...grid.cells, ...grid.overflow].some((cell) => cell?.kind === 'item' && rowOf(tools, cell.ref)?.kind === carried.kind)) return grid;
  return withCell(grid, { raw: null, kind: 'item', ref: heldRef(ctx.index, carried.ownedId), qty: 1, noted: false, origin: 'tool' });
}

// rules: as above. worn: [itemId], what the setup wears. cells: every cell of the grid.
// → null without rules, else answer(ref) → null for a cell of no tool, and for a hand tool that is held
//   itself, else one of
//     { own: true, reason }     the wiki's own item is packed; reason: TOOL_CARRY where it is the tool
//                               the setup carries, else null
//     { stand: itemId, reason } a held tool of the kind does its job; reason: why it is this one where
//                               the wiki's own is held and cannot be used, else null
//     { covered: itemId, by }   'worn': the setup wears one of the kind; 'grid': another cell packs it
//     { missing: Reason|null }  no held tool of the kind can be used; the reason where the wiki's own
//                               is held and asks for more than the account has
export function toolCellsOf(rules, ctx, call, { worn = [], cells = [] } = {}) {
  if (rules === null || rules === undefined) return null;
  const { index, ownership, skilling: { tools } } = ctx;
  const named = new Set(listOf(cells).filter((cell) => cell?.kind === 'item').flatMap((cell) => listOf(cell.ref.itemIds)));
  // The tool each kind is packed as, by the first cell that asks.
  const packed = new Map();

  function ofKind(ref, { kind }) {
    const wearing = worn.find((id) => tools.toolOfId(id)?.kind === kind);
    if (wearing !== undefined) return { covered: wearing, by: 'worn' };
    if (packed.has(kind) && !ref.itemIds.includes(packed.get(kind))) return { covered: packed.get(kind), by: 'grid' };
    const isUsable = (id) => useState(tools.toolOfId(id), ctx, call) !== 'unmet';
    const held = listOf(ref.itemIds).filter((id) => tools.toolOfId(id)?.kind === kind);
    const best = (rules.tool?.kind === kind ? rules.tool.ownedId : null)
      ?? wholeCopy(ownership, held.filter(isUsable))?.ownedId
      ?? usableTools(kind, ctx, call)[0]?.found.ownedId ?? null;
    if (best === null) {
      const [own] = held.filter((id) => ownership.qty(id) > 0);
      return { missing: own === undefined ? null : rules.whyNot(ref.wikiName, toolAsks(tools.toolOfId(own)))?.reason ?? null };
    }
    packed.set(kind, best);
    const carried = rules.carried?.ownedId === best ? rules.carried.reason : null;
    if (ref.itemIds.includes(best)) return { own: true, reason: carried };
    return { stand: best, reason: ownership.total(ref.itemIds) > 0 ? carried ?? rules.whyTool(tools.toolOfId(best)) : null };
  }

  // A hammer, a saw, a chisel, a knife: another of the kind does the job, where the table says it does.
  function ofHand(ref, kind) {
    const doing = ownership.total(ref.itemIds) > 0 ? [] : handsFor(tools, kind, ref);
    if (doing.length === 0) return null;
    const wearing = worn.find((id) => doing.includes(id));
    if (wearing !== undefined) return { covered: wearing, by: 'worn' };
    const found = wholeCopy(ownership, doing);
    if (found === null) return null;
    return named.has(found.ownedId) ? { covered: found.ownedId, by: 'grid' } : { stand: found.ownedId, reason: null };
  }

  return (ref) => {
    const row = rowOf(tools, ref);
    if (row !== null) return ofKind(ref, row);
    const hand = tools.handKindOf(ref?.wikiName);
    return hand === null ? null : ofHand(ref, hand);
  };
}

// The tool cells of an inventory against the rules, for checkInventory(): what a cell holds is judged by
// the kinds and the levels alone, not by what toolCellsOf() answered. placed: [where, cell, shown].
// fault(where, what) records one. → (cell) → whether a cell was judged here.
export function checkToolCells(placed, rules, ctx, call, { worn = [] } = {}, fault = () => {}) {
  if (rules === null || rules === undefined) return () => false;
  const { index, ownership, skilling: { tools } } = ctx;
  const nameOf = (id) => index.nameOf(id) ?? String(id);
  const usable = (id) => ownership.qty(id) > 0 && !ownership.marked(id) && index.versionClass(id) !== 'broken' && (tools.toolOfId(id) === null || useState(tools.toolOfId(id), ctx, call) !== 'unmet');
  const kindOf = (ref) => rowOf(tools, ref)?.kind ?? tools.handKindOf(ref?.wikiName);
  const isHand = (kind) => Object.hasOwn(tools.hands, kind);
  const idsFor = (kind, ref) => (isHand(kind) ? handsFor(tools, kind, ref) : tools.kinds[kind].rows.flatMap((row) => row.itemIds));
  const isTool = (cell) => cell?.kind === 'item' && kindOf(cell.ref) !== null;
  const held = new Map();
  for (const [where, cell, shown] of placed) {
    if (!isTool(cell)) continue;
    const kind = kindOf(cell.ref);
    const name = cell.ref.wikiName;
    const doing = idsFor(kind, cell.ref);
    const does = (id) => doing.includes(id);
    const stand = shown.standIn ?? null;
    const isWorn = worn.some((id) => does(id));
    if (shown.held > 0) {
      const packs = stand?.ownedId ?? shown.heldAs?.id ?? null;
      if (!isHand(kind)) {
        // K2, K5: what is packed can be used, and nothing of the kind is worn or packed besides.
        if (!(packs === null ? listOf(cell.ref.itemIds).some(usable) : index.family(packs).some(usable) || usable(packs))) fault(where, `K2: ${name} is packed, and the account cannot use it`);
        if (isWorn) fault(where, `K5: a second ${kind} is packed, and one is worn`);
        const item = packs ?? cell.ref.displayId;
        if (held.has(kind) && held.get(kind) !== item) fault(where, `K5: a second ${kind} is packed`);
        held.set(kind, item);
      }
      if (stand !== null) {
        if (stand.kind !== 'tool' || shown.status !== 'substitute') fault(where, `${nameOf(stand.ownedId)} does the job of ${name} as a ${stand.kind} in a cell that is ${shown.status}`);
        if (!does(stand.ownedId)) fault(where, `${nameOf(stand.ownedId)} stands in for ${name}, and is no ${kind}`);
        if (!usable(stand.ownedId)) fault(where, `K2: ${nameOf(stand.ownedId)} stands in for ${name}, and the account cannot use it`);
        // A crystal tool that is inactive works as a dragon one: another may do its job.
        if (listOf(cell.ref.itemIds).some((id) => usable(id) && index.versionClass(id) !== 'uncharged')) fault(where, `${nameOf(stand.ownedId)} stands in for ${name}, which can be used itself`);
      }
    } else if (shown.status === 'covered') {
      const by = shown.coveredBy ?? {};
      const packs = placed.some(([, other, view]) => other !== cell && view.held > 0 && (view.standIn?.ownedId === by.ownedId || listOf(other.ref?.itemIds).includes(by.ownedId)));
      if (!does(by.ownedId) && !listOf(cell.ref.itemIds).includes(by.ownedId)) fault(where, `${nameOf(by.ownedId)} covers ${name}, and is no ${kind}`);
      else if (by.by === 'worn' ? !worn.includes(by.ownedId) : !packs) fault(where, `${nameOf(by.ownedId)} covers ${name}, and is neither worn nor packed`);
    } else if (doing.some(usable)) {
      // K4: a held tool of the kind does the job.
      fault(where, `K4: ${name} is left empty, and the bank holds a ${kind} that can be used`);
    }
  }
  return isTool;
}
