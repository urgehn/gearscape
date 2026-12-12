// What skilling.json says of an inventory of the wiki at a skilling place (stage 3b part 2 plan, 4.3): the
// page packs for a player of any level with any bank. From the bank an item the level of the skill is too
// low for is left out, one item takes the place of those it makes needless (a Colossal pouch of the other
// pouches), and what the page says to bring but packs nowhere has a cell of its own. The inventories
// GearScape packs itself are pack.js's.

import { evaluateCondition } from '../setup/conditions.js';
import { heldRef } from '../setup/switches.js';
import { withCell } from './cells.js';
import { heldFor } from './pack.js';
import { packCells } from './skillPage.js';
import { skillName } from './tools.js';

// The item a grid packs in more than half of its slots, as a cell; null for none.
function mostOf(cells) {
  const [most = []] = [...Map.groupBy(cells.filter((cell) => cell?.kind === 'item'), (cell) => cell.ref.wikiName).values()].sort((a, b) => b.length - a.length);
  return most.length > cells.length / 2 ? most[0] : null;
}

// What the table packs for the skills of a place, and what it adds to the inventories of its page, as the
// kits of skillPage.js.
function kitsAt(where, { table, bringsOf }, title) {
  const kits = (list, label, skill) => packCells(list, table, { label, skill }).map((cell) => cell.kit);
  return {
    pack: where.skills.flatMap((skill) => kits(table.skills.find((row) => row.skill === skill).pack, skillName(skill), skill)),
    adds: kits(bringsOf(where).adds, title, where.skills[0]),
  };
}

// grid: an InventoryGrid of the wiki. ctx, call: the pair of setup/context.js. worn: [itemId], what the
// setup wears. → the grid as the bank of the account fills it:
//   - no cell of an item of the skill's pack that asks for more than the account is known to have;
//   - where the bank holds what makes others of that pack needless, that in the first of their slots;
//   - in each slot set free so, one more of what most of the grid holds (essence at the Abyss), or nothing;
//   - what the place needs beside its inventories (`adds`), where it is held and neither worn nor packed.
// An inventory of GearScape's own, and every one of a setup that is no skilling one, as it is.
export function placeGrid(grid, ctx, call, { worn = [] } = {}) {
  const { skilling } = ctx;
  const where = skilling?.placeOf(call?.activity) ?? null;
  if (where === null || grid.source === 'gearscape') return grid;
  const { pack, adds } = kitsAt(where, skilling, call.activity.title);
  const isOf = (cell, names) => cell?.kind === 'item' && names.flatMap(skilling.idsOf).some((id) => cell.ref.itemIds.includes(id));
  const namesOf = (kit) => kit.options.map((option) => option.name);
  const isThere = (cells, names) => names.flatMap(skilling.idsOf).some((id) => worn.includes(id)) || cells.some((cell) => isOf(cell, names));
  const cellOf = ({ found, why }) => ({ raw: null, kind: 'item', ref: heldRef(ctx.index, found.ownedId), qty: 1, noted: false, why });
  const isFor = (kit) => kit.requires === null || evaluateCondition(kit.requires, ctx, call) !== 'unmet';

  const filler = mostOf(grid.cells);
  const tooHigh = pack.filter((kit) => !isFor(kit)).flatMap(namesOf);
  let cells = grid.cells.map((cell) => (isOf(cell, tooHigh) ? filler : cell));
  for (const kit of pack.filter(isFor)) {
    const needless = pack.filter((other) => namesOf(kit).some((name) => other.notWith.includes(name))).flatMap(namesOf);
    const at = [...cells.keys()].filter((i) => isOf(cells[i], needless));
    const held = at.length === 0 ? null : heldFor(kit, ctx);
    if (held === null) continue;
    const first = isThere(cells, namesOf(kit)) ? filler : cellOf(held);
    cells = cells.map((cell, i) => (!at.includes(i) ? cell : i === at[0] ? first : filler));
  }

  const laid = cells.every((cell, i) => cell === grid.cells[i]) ? grid : { ...grid, cells };
  return adds.reduce((made, kit) => {
    const held = isThere([...made.cells, ...made.overflow], namesOf(kit)) ? null : heldFor(kit, ctx);
    return held === null ? made : withCell(made, cellOf(held));
  }, laid);
}
