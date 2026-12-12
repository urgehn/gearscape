// The rules a skilling setup from the bank is held to (stage 3b part 2 plan, section 8): K1 to K3 and
// what K5 says of the worn slots. K2, K4 and K5 of an inventory are checkToolCells() of cells.js. The
// table is read here on its own, not through the ladder the walk climbs.

import { evaluateCondition } from '../setup/conditions.js';
import { WORN_SLOTS } from '../setup/gearCell.js';
import { isComposed } from './pack.js';
import { isOneCopy } from './swaps.js';
import { useState, wieldBar } from './tools.js';

// The codes of a fight, which say nothing of a skill.
const OF_A_FIGHT = ['FILL_STAT', 'SPECIAL_MAIN', 'WIKI_ABOVE'];
const GRACEFUL = 'graceful';

const listOf = (value) => (Array.isArray(value) ? value : []);

// Every name the table gives a slot of these skills, but the tools, with what it asks of the account.
function namesFor(table, where, slot) {
  const here = (entry) => where.place === null || (entry.scope === 'everywhere' && !listOf(entry.notAt).includes(where.place));
  return where.skills.flatMap((key) => {
    const row = table.skills.find((each) => each.skill === key);
    const outfits = row.outfits.map((id) => table.outfits[id]).filter(here);
    const pieces = outfits.flatMap((outfit) => listOf(outfit.pieces[slot]).map((name) => ({ name, requires: outfit.requiresOf?.[name] ?? outfit.requires })));
    const items = row.items.filter((item) => item.slot === slot && here(item)).flatMap((item) => item.names.map((name) => ({ name, requires: item.requires })));
    const weight = row.moves ? [...listOf(table.outfits[GRACEFUL].pieces[slot]), ...listOf(table.light.pieces[slot])].map((name) => ({ name, requires: null })) : [];
    return [...pieces, ...items, ...weight];
  });
}

// result: a SetupResult of bank mode with a known bank. rules: the SkillRules of its call (place.js), or
// null, which answers for no skilling setup. fault(where, what) records a broken rule:
//   K1  no slot is filled or judged by what it gives in a fight
//   K2  no tool above the levels, and none the account cannot wield, is worn, nor a piece of an outfit below
//       its level; the tool the weapon slot says is carried can be used, and cannot be wielded, or takes
//       both hands where something is worn in the other
//   K3  no worn slot is blank while the bank holds a usable item that helps the skill in it, but where
//       the wiki says to wear none or a two-handed weapon takes the hand; not asked under a risk profile
//       that is on, which leaves out what costs too much to lose. Nor are too few warm items worn at a
//       boss that asks for them while the bank holds one the account can wear
//   K4  the tool of the place is worn, or something is there to pack it: an inventory, whose cells are
//       checkToolPacked()'s to judge, the setup's own or one that stands `below` it
//   K5  no tool is carried while one of its kind is worn, and no one copy is worn in both hands
export function checkSkilling(result, rules, ctx, call, fault, { below = false } = {}) {
  if (rules === null || rules === undefined) return;
  const { index, ownership, conditionIndex, skilling: { table, tools } } = ctx;
  const nameOf = (id) => index.nameOf(id) ?? String(id);
  const isMet = (condition) => condition === null || condition === undefined || evaluateCondition(condition, ctx, call) !== 'unmet';
  const usable = (id) => ownership.qty(id) > 0 && !ownership.marked(id) && index.versionClass(id) !== 'broken';
  const canUse = (id) => useState(tools.toolOfId(id), ctx, call) !== 'unmet';
  const wields = (id) => wieldBar(tools.toolOfId(id), id, ctx, call) === null;
  const pickOf = (slot) => result.slots?.[slot]?.pick?.ownedId ?? null;
  const carried = result.slots?.weapon?.tool ?? null;
  const everywhere = { place: null, skills: table.skills.map((row) => row.skill) };
  const asksTooMuch = (slot) => namesFor(table, everywhere, slot).filter(({ requires }) => !isMet(requires)).flatMap(({ name }) => index.equipmentIdsOfName(name));
  const isBeside = (id) => index.equipmentFor(id)?.isTwoHanded === true && pickOf('shield') !== null;

  for (const slot of WORN_SLOTS) {
    const shown = result.slots?.[slot];
    if (shown === undefined) continue;
    if (OF_A_FIGHT.includes(shown.reason?.code)) fault(slot, `K1: ${shown.reason.code} stands in a skilling setup`);
    const id = pickOf(slot);
    if (id !== null) {
      if (asksTooMuch(slot).includes(id)) fault(slot, `K2: ${nameOf(id)} is worn, and the account cannot wear it`);
      if (tools.toolOfId(id) === null) continue;
      if (!canUse(id)) fault(slot, `K2: ${nameOf(id)} is worn, and the account cannot use it`);
      if (!wields(id)) fault(slot, `K2: ${nameOf(id)} is worn, and the account cannot wield it`);
      if (carried?.kind === tools.toolOfId(id).kind) fault(slot, `K5: ${nameOf(id)} is worn, and ${carried.name} is carried`);
      continue;
    }
    if (result.risk?.on === true || shown.reason?.params?.why === 'wikiNone') continue;
    if (slot === 'shield' && index.equipmentRow(pickOf('weapon'))?.isTwoHanded === true) continue;
    const helps = namesFor(table, rules.where, slot).filter(({ requires }) => isMet(requires))
      .flatMap(({ name }) => index.equipmentIdsOfName(name)).find((each) => index.equipmentFor(each)?.slot === slot && usable(each)
        && listOf(conditionIndex?.rowsOf?.(each)).every((row) => isMet(row.condition)));
    if (helps !== undefined) fault(slot, `K3: the slot is blank, and ${nameOf(helps)} helps ${rules.skill}`);
    if (slot !== 'weapon' || rules.tool === null || carried !== null) continue;
    const tool = tools.kinds[rules.tool.kind].rows.flatMap((row) => row.itemIds).find((each) => usable(each) && canUse(each) && wields(each));
    if (tool !== undefined) fault(slot, `K3: the slot is blank, and ${nameOf(tool)} can be used`);
  }
  if (isOneCopy(ctx, pickOf('weapon'), pickOf('shield'))) fault('shield', `K5: ${nameOf(pickOf('shield'))} is worn in both hands, and one is held`);
  if (rules.warm !== null && rules.warm !== undefined) {
    const { count, idsIn } = rules.warm;
    const isWarm = (slot) => idsIn(slot).includes(pickOf(slot));
    const warm = WORN_SLOTS.filter(isWarm).length;
    const tooLow = new Set(WORN_SLOTS.flatMap((slot) => asksTooMuch(slot)));
    const left = WORN_SLOTS.filter((slot) => !['weapon', 'shield', 'ammo'].includes(slot) && !isWarm(slot)).flatMap(idsIn).find((id) => usable(id) && !tooLow.has(id)
      && (conditionIndex?.isTaskHeadgear(id) === true || listOf(conditionIndex?.rowsOf?.(id)).every((row) => isMet(row.condition))));
    if (warm < count && left !== undefined) fault('slots', `K3: ${warm} warm items are worn of the ${count} the wiki asks for, and the bank holds ${nameOf(left)}`);
  }
  const isWorn = rules.tool !== null && tools.toolOfId(pickOf('weapon'))?.kind === rules.tool.kind;
  if (rules.tool !== null && !isWorn && !below && listOf(result.inventories).length === 0) fault('inventory', `K4: ${rules.tool.name} is neither worn nor packed`);
  if (carried === null) return;
  if (tools.toolOfId(carried.ownedId)?.kind !== carried.kind || !usable(carried.ownedId)) fault('weapon', `K2: ${carried.name} is carried, and it is no held ${carried.kind} that can be used`);
  else if (!canUse(carried.ownedId)) fault('weapon', `K2: ${carried.name} is carried, and the account cannot use it`);
  else if (wields(carried.ownedId) && !isBeside(carried.ownedId)) fault('weapon', `K3: ${carried.name} is carried, and the account can wield it`);
}

// The tool of a skilling setup, held to every inventory of it. placed: [where, cell, shown] of the grid as
// it is drawn. worn, fault: as below.
//   K4  a tool of the kind the place is for is packed where the setup wears none
export function checkToolPacked(placed, rules, ctx, { worn = [] }, fault) {
  if (rules === null || rules === undefined || rules.tool === null) return;
  const isTool = (id) => ctx.skilling.tools.toolOfId(id)?.kind === rules.tool.kind;
  const packs = (shown) => [shown.standIn?.ownedId, shown.heldAs?.id, ...listOf(shown.ref === undefined ? null : [shown.ref?.id])].some(isTool);
  if (worn.some(isTool) || placed.some(([, , shown]) => shown?.held > 0 && packs(shown))) return;
  fault('inventory', `K4: ${rules.tool.name} is neither worn nor packed`);
}

// An inventory of the wiki at a skilling place (grids.js), from the bank, held to what the table says of the
// skill and of the place. placed, worn, fault: as above.
//   K2  nothing the skill packs is in it that asks for more than the account is known to have
//   K4  what the place needs beside it, and what makes one of its items needless, is worn or packed where the
//       bank holds one that can be used
export function checkPlaceGrid(placed, given, ctx, call, { worn = [] }, fault) {
  const { index, ownership, skilling } = ctx;
  const where = skilling?.placeOf(call?.activity) ?? null;
  if (where === null || given.source === 'gearscape') return;
  const { table } = skilling;
  const idsOf = (names) => names.flatMap((name) => [...index.equipmentIdsOfName(name), ...index.idsOfName(name)]).flatMap((id) => [id, ...index.family(id)]);
  const isMet = (condition) => condition === undefined || condition === null || evaluateCondition(condition, ctx, call) !== 'unmet';
  const drawn = placed.filter(([, , shown]) => shown?.held > 0).map(([at, , shown]) => ({ at, ids: [shown.standIn?.ownedId ?? shown.heldAs?.id ?? shown.ref?.id], name: shown.ref?.wikiName }));
  const inUse = (ids) => ids.some((id) => worn.includes(id) || drawn.some((cell) => cell.ids.includes(id)));
  const leftOut = (ids) => {
    const left = inUse(ids) ? undefined : ids.find((id) => ownership.qty(id) > 0 && !ownership.marked(id) && index.versionClass(id) !== 'broken');
    if (left !== undefined) fault('inventory', `K4: ${index.nameOf(left)} is left out`);
  };
  const entries = where.skills.flatMap((key) => table.skills.find((row) => row.skill === key).pack).filter((entry) => entry.names !== undefined);
  for (const entry of entries) {
    const ids = idsOf(entry.names);
    const [packed] = drawn.filter((cell) => cell.ids.some((id) => ids.includes(id)));
    if (packed !== undefined && !isMet(entry.requires)) fault(packed.at, `K2: ${packed.name} is packed, and the account cannot use it`);
    const needless = entries.filter((other) => listOf(other.notWith).some((name) => entry.names.includes(name))).flatMap((other) => idsOf(other.names));
    const asked = listOf(given.cells).some((cell) => listOf(cell?.ref?.itemIds).some((id) => needless.includes(id)));
    if (asked && isMet(entry.requires)) leftOut(ids);
  }
  for (const entry of skilling.bringsOf(where).adds) {
    leftOut(idsOf(entry.names ?? table.handTools[entry.job].rows.filter((row) => row.standsIn !== false && listOf(row.with).length === 0).flatMap((row) => [row.name, ...listOf(row.looks)])));
  }
}

// An inventory GearScape packs (pack.js), from the bank, held to the cells it was made from. placed: [where,
// cell, shown] of the grid as it is drawn. given: the grid with its kits. worn: [itemId]. fault: as above.
//   K2  what is packed does the job of a cell, is held whole, and asks nothing the account is known to miss;
//       what is for another item is packed only beside that, and no more of it than the level is enough for
//   K4  no cell is left out while the bank holds something for it, but where the setup wears that or
//       something that makes it needless, and no slot stands free that one more of what fills them could take;
//       what a place has a cell for and the bank nothing is past the 28, and is in no general setup
export function checkPack(placed, given, ctx, call, { worn = [] }, fault) {
  const { index, ownership, classIndex } = ctx;
  const usable = (id) => ownership.qty(id) > 0 && !ownership.marked(id) && index.versionClass(id) !== 'broken' && !/\(0\)$/.test(index.nameOf(id) ?? '');
  const isMet = (condition) => condition === null || evaluateCondition(condition, ctx, call) !== 'unmet';
  const idsOf = (name) => {
    const named = [...index.equipmentIdsOfName(name), ...index.idsOfName(name)];
    const job = named.map((id) => classIndex?.jobOf(id) ?? null).find((each) => each !== null) ?? null;
    return [...named.flatMap((id) => [id, ...index.family(id)]), ...(job === null ? [] : classIndex.standIns(job).flatMap((member) => member.ids))];
  };
  const kits = placed.filter(([, cell]) => cell?.kit !== undefined);
  // What the bank has nothing for goes past the 28 of a place, and is in no general setup.
  const isLacking = ([where, , shown]) => shown?.status === 'missing' && where.startsWith('overflow') && !isComposed(call);
  // A cell of the wiki that something less good fills (INV_VENOM_TO_POISON) is inventory.js's to judge.
  const drawn = kits.filter((each) => !isLacking(each) && each[2]?.status !== 'substitute').map(([where, cell, shown]) => ({ where, kit: cell.kit, name: cell.ref.wikiName, ids: cell.ref.itemIds, held: shown?.held }));
  for (const [where, cell] of kits.filter(isLacking)) {
    if (!isMet(cell.kit.requires)) fault(where, `K2: ${cell.ref.wikiName} is said to be missing, and the account cannot use it`);
  }
  for (const { where, kit, name, ids, held } of drawn) {
    if (!kit.options.some((option) => idsOf(option.name).some((id) => ids.includes(id)))) fault(where, `K2: ${name} is packed, and does not do the job of ${kit.options[0].name}`);
    if (!(held > 0) || !ids.some(usable)) fault(where, `K2: ${name} is packed, and the bank holds none that can be used`);
    if (!isMet(kit.requires)) fault(where, `K2: ${name} is packed, and the account cannot use it`);
  }
  const inUse = (name) => idsOf(name).some((id) => worn.includes(id) || drawn.some((cell) => cell.ids.includes(id)));
  const levelOf = (skill) => ctx.account?.sections?.skills?.value?.[skill]?.level ?? 1;
  for (const kit of listOf(given.cells).map((cell) => cell?.kit).filter((each) => each !== undefined)) {
    const isFor = kit.onlyWith.length === 0 || kit.onlyWith.some(inUse);
    const ids = kit.options.flatMap(({ name }) => idsOf(name));
    const packed = drawn.filter((cell) => cell.held > 0 && cell.ids.some((id) => ids.includes(id)));
    if (packed.length > 0) {
      const steps = kit.count === null ? [[1, 1]] : kit.count.steps ?? [];
      const most = steps.filter(([level], i) => i === 0 || level <= levelOf(kit.count?.skill)).at(-1)?.[1] ?? placed.length;
      const [{ where, name }] = packed;
      const more = packed.length < Math.min(most, ...packed.map((cell) => ownership.total(cell.ids)));
      if (!isFor) fault(where, `K2: ${name} is packed, and nothing it is for`);
      if (packed.length > most) fault(where, `K2: ${packed.length} of ${name} are packed, and ${most} are used`);
      if (more && (kit.count !== 'free' || placed.some(([, , shown]) => shown === null))) fault(where, `K4: ${packed.length} of ${name} are packed, and the bank holds more`);
    }
    if (kit.options.some(({ name }) => inUse(name)) || kit.notWith.some(inUse) || !isFor || !isMet(kit.requires) || !kit.beside.every((name) => idsOf(name).some(usable))) continue;
    const left = ids.find(usable);
    if (left !== undefined) fault('inventory', `K4: ${index.nameOf(left)} is left out`);
  }
}
