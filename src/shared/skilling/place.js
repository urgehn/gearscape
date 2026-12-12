// What the walk over a wiki gear table asks of a skill, at a place or in a general setup that is not
// fought (stage 3b part 2 plan, 4.3): which tool the account uses there, whether it wields or carries
// it, and what helps a slot the wiki's list leaves open. select.js walks; this says what it may wear.

import { evaluateCondition } from '../setup/conditions.js';
import { reason } from '../setup/reasons.js';
import { isCheap, isWearable, riskOf } from '../setup/risk.js';
import { isOneCopy } from './swaps.js';
import { skillName, toolAsks, toolWhy, usableTools, useState, wholeCopy, wieldBar } from './tools.js';
import { warmRuleOf } from './warm.js';

const WEAPON_LISTS = ['weapon', 'twoHanded'];

// The single conditions a requirement is made of.
function leavesOf(condition) {
  if (condition === null || condition === undefined) return [];
  return condition.t === 'all' ? condition.of.flatMap(leavesOf) : [condition];
}

// A requirement in the words of a sentence: "61 Mining", "Song of the Elves".
const wordsOf = (condition) => (condition.t === 'skill' ? `${condition.level} ${skillName(condition.skill)}` : condition.quest ?? null);

// Why an item is passed over for a requirement of the account: "needs 61 Mining. You have 45." item: the
// name the reason gives it. → Reason | null, for a requirement the catalogue has no words for.
function cantWear(item, condition, ctx) {
  if (condition?.t === 'quest') return reason('SKIP_CANT_WEAR', { item, requirement: condition.quest, have: 'not finished it' });
  const level = ctx.account?.sections?.skills?.value?.[condition?.skill]?.level;
  return condition?.t === 'skill' && Number.isFinite(level) ? reason('SKIP_CANT_WEAR', { item, requirement: wordsOf(condition), have: level }) : null;
}

// The alternatives of a table's weapon lists in the order the walk tries them: the first parts of the
// cells by row and tier, then what the wiki writes behind a "+". → [{ alt, row, part }]
function weaponsOf(variant) {
  const all = WEAPON_LISTS.flatMap((list, l) => (variant?.gear?.slots?.[list] ?? []).flatMap((cell) => cell.parts.flatMap((part, p) => part.tiers.flatMap((tier, t) => tier.alts.map((alt) => ({
    alt, row: cell.row, part: p, order: [Number(p > 0), cell.row, t, l],
  }))))));
  return all.sort((a, b) => a.order.reduce((apart, each, at) => apart || each - b.order[at], 0));
}

const topRow = (weapons) => Math.min(...weapons.map((each) => each.row));
// The ToolRow an alternative of a list stands for, or undefined.
const toolOfAlt = (alt, tools) => alt.ref.itemIds.map((id) => tools.toolOfId(id)).find((each) => each !== null);

// The kind of tool the first row of a table's weapon lists names, or null for none.
function topKindOf(weapons, tools) {
  const top = topRow(weapons);
  return weapons.filter(({ row }) => row === top).map(({ alt }) => toolOfAlt(alt, tools)).find((tool) => tool !== undefined)?.kind ?? null;
}

// The kind of tool the weapon slot of a table is for: the pickaxe, axe or harpoon its first row names,
// else the tool of the skill; null for neither (the Magic secateurs at Tangleroot).
export const toolKindOf = (variant, where, tools) => topKindOf(weaponsOf(variant), tools) ?? where.tool;

// The held tools of a kind the account may use, in the order the setup tries them: that of the wiki's
// list. A tool the list does not name stands behind every listed one of its speed (an Infernal pickaxe
// where the Dragon pickaxe is), else ahead of the first row that names a slower one; never ahead of the first
// row of the list, whose items are the wiki's first choice, and behind the whole list in the Wilderness,
// where the list is of what may be lost. An inactive crystal tool is the dragon tool it works as. A felling
// axe whose rations are held stands just ahead of the row of the plain axe it is made from.
// → [{ row, found, at, inRow }]: at: its place among the alternatives of weaponsOf(); inRow: the row of the
//   table it stands at, Infinity for a tool behind the list
function toolsInOrder(kind, weapons, where, tools, ctx, call) {
  const { gain } = tools.kinds[kind];
  const listed = weapons.flatMap(({ alt, row }, at) => {
    const tool = toolOfAlt(alt, tools);
    return tool?.kind === kind ? [{ pace: tool.pace, ids: alt.ref.itemIds, at, inRow: row }] : [];
  });
  const top = topRow(weapons);
  // Whether the setup packs what the wiki gives the bonus of a felling axe with (the `onlyWith` of a pack).
  const isFed = (row) => row.felling && ctx.skilling.bringsOf(where).pack.some((entry) => entry.onlyWith?.includes(row.name) === true && wholeCopy(ctx.ownership, entry.names.flatMap(ctx.skilling.idsOf)) !== null);
  function placeOf(held) {
    const own = placeInList(held);
    if (!isFed(held.row)) return own;
    const plain = tools.kinds[kind].rows.find((each) => !each.felling && each.level === held.row.level && each.pace === held.pace);
    const { inRow } = listed.find((each) => plain?.itemIds.some((id) => each.ids.includes(id))) ?? own;
    const ahead = listed.find((each) => each.inRow === inRow)?.at ?? Infinity;
    return ahead <= own.at ? { at: ahead - 0.25, inRow } : own;
  }
  function placeInList({ row, found, pace }) {
    const own = pace === row.pace ? listed.find((each) => each.ids.includes(found.ownedId)) : undefined;
    if (own !== undefined) return own;
    if (call.activity?.wilderness === undefined || call.activity.wilderness === null) {
      const same = listed.findLast((each) => gain(each.pace, pace) === 0);
      if (same !== undefined) return { at: same.at + 0.5, inRow: same.inRow };
      const slower = listed.find((each) => gain(pace, each.pace) < 0);
      if (slower !== undefined) return { at: slower.at + (slower.inRow === top ? 0.5 : -0.5), inRow: slower.inRow };
    }
    return { at: Infinity, inRow: Infinity };
  }
  // usableTools() answers the best first, and the sort keeps that order where two stand at one place.
  return usableTools(kind, ctx, call)
    .map((held) => [held, placeOf(held)])
    .map(([{ row, found }, { at, inRow }]) => ({ row, found, at, inRow }))
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));
}

// ctx, call: the pair of context.js; call.variant is the table that is walked.
// → null for a setup that is fought, or that the skilling table does not know; else SkillRules {
//     where: placeOf()'s answer, skill: the skill's name,
//     tool: { kind, ownedId, name, row, bar } | null   the tool the account uses here, the first of
//       toolsInOrder(); bar: why it is carried and not wielded (wieldBar(), or { shield: itemId }: it takes both
//       hands, the table does not name it, and that item of the table is worn), null where it is wielded
//     carried: the tool as the inventory packs it, { kind, ownedId, name, reason: TOOL_CARRY }, or null
//     beside(worn) → these rules for the inventories of a setup that wears these ids: where none of them is
//       a tool of the kind, `carried` is the tool all the same, as the weapon slot holds something else
//     weaponSkip(ownedId, item, { tool, alt }) → null, or { reason: Reason|null } for an item the weapon slot
//       does not wear: a tool whose level is too low, that cannot be wielded, or another than `tool`, the one
//       toolFor() chose; and what is no tool, where it stands behind that tool on a list that is for one
//     wearSkip(ownedId, item) → the same for an item of any slot whose outfit asks for a level the account
//       is known to miss, whatever list names it; null where it misses none
//     marked(slot) → [ownedId]: the held items that would help in the slot, were they not marked
//     toolFor(veto) → { ownedId, at, inRow } of the first tool the weapon slot may wear, or null
//     wornTools(veto) → [{ found, reason, refused }]: the tools of the kind the weapon slot may wear, in their
//       order; refused: what veto(ownedId) says of it, or null. [] where one is carried
//     hits(slot, allows) → { hits: [{ found, reason }], skips: [{ ownedId, reason }], vetoed }: the held
//       items of the skill's ladder for a worn slot, the best first. allows(ownedId, name) → null, or
//       { reason, veto? } for a copy the walk refuses
//     warm: the WarmRule of a boss that is fought in warm items (warm.js), or null
//     whyTool(row) → SKILL_TOOL of a tool, as it is said of one that is worn
//     whyNot(item, requirement) → what of a requirement the account is known to miss, as { reason }, the
//       reason null where the catalogue has no words for it; null where it misses nothing
//     whyOf(why, conditions) → the Reason of an alternative of a composed list (alt.why), with what of
//       its conditions is not known of the account
//     empty() → the params of KEEP_EMPTY for a slot nothing helps in
//     emptyWeapon() → the same for the weapon slot where the tool is carried
//   }
export function skillRulesOf(ctx, call) {
  const index = ctx?.skilling ?? null;
  const where = index?.placeOf(call?.activity) ?? null;
  if (where === null) return null;
  const { tools } = index;
  const { ownership } = ctx;
  const skill = skillName(where.skills[0]);
  const answer = (condition) => evaluateCondition(condition, ctx, call);
  function whyNot(item, requirement) {
    const unmet = leavesOf(requirement).find((condition) => answer(condition) === 'unmet');
    return unmet === undefined ? null : { reason: cantWear(item, unmet, ctx) };
  }

  const wearSkip = (ownedId, item) => whyNot(item, index.wearsOf(ownedId));

  const weapons = weaponsOf(call.variant);
  const asked = topKindOf(weapons, tools);
  const kind = asked ?? where.tool;
  const inOrder = kind === null ? [] : toolsInOrder(kind, weapons, where, tools, ctx, call);
  const barOf = ({ row, found }) => wieldBar(row, found.ownedId, ctx, call);

  // The tool is chosen under the Wilderness rule where that runs (select.js): one that may be lost, and
  // with nothing kept one that costs the limit or less, else the one that costs least.
  function pickTool() {
    const { on = false, kept, limit } = call.risk ?? {};
    const ruled = on === true && Boolean(ctx.deathIndex) && Boolean(ctx.prices);
    const lossOf = ({ found }) => riskOf(ctx, found.ownedId).limitValue;
    const may = ruled ? inOrder.filter(({ found }) => isWearable(riskOf(ctx, found.ownedId), limit)) : inOrder;
    const first = !ruled || kept > 0 ? may[0]
      : may.find(({ found }) => isCheap(riskOf(ctx, found.ownedId), limit)) ?? [...may].sort((a, b) => lossOf(a) - lossOf(b))[0];
    if (first === undefined) return null;
    const { ownedId } = first.found;
    const shield = on === true ? null : shieldBeside(ownedId);
    return { kind, ownedId, name: ctx.index.nameOf(ownedId), row: first.row, bar: barOf(first) ?? (shield === null ? null : { shield }) };
  }

  // What the table lists for the other hand and a tool that takes both hands would keep off: the first of it
  // that is held and may be worn. null for a tool of one hand, and for one the table names itself.
  function shieldBeside(ownedId) {
    if (ctx.index.equipmentFor(ownedId)?.isTwoHanded !== true || weapons.some(({ alt }) => alt.ref.itemIds.includes(ownedId))) return null;
    const isOpen = (condition) => answer(condition) !== 'unmet';
    const mayWear = (id) => ctx.index.equipmentFor(id)?.slot === 'shield' && wearSkip(id, ctx.index.nameOf(id)) === null
      && (ctx.conditionIndex?.rowsOf?.(id) ?? []).every((row) => isOpen(row.condition));
    const alts = (call.variant?.gear?.slots?.shield ?? []).flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));
    for (const { ref, conditions } of alts) {
      const found = (conditions ?? []).every(isOpen) ? wholeCopy(ownership, ref.itemIds.filter(mayWear)) : null;
      if (found !== null) return found.ownedId;
    }
    return null;
  }

  const tool = pickTool();
  const { bar = null } = tool ?? {};
  const shield = bar?.shield ?? null;
  const packed = (params) => Object.freeze({ kind: tool.kind, ownedId: tool.ownedId, name: tool.name, reason: reason('TOOL_CARRY', params) });
  const whyCarried = () => (bar.skill !== undefined ? { skill: skillName(bar.skill), level: bar.level, have: bar.have } : shield === null ? {} : { shield: ctx.index.nameOf(shield) });
  const carried = bar === null ? null : packed(whyCarried());

  function beside(worn) {
    if (tool === null || worn.some((id) => tools.toolOfId(id)?.kind === kind)) return rules;
    const inHand = worn.find((id) => ctx.index.equipmentFor(id)?.slot === 'weapon');
    if (carried !== null && (shield === null || inHand === undefined)) return rules;
    return { ...rules, carried: packed(inHand === undefined ? {} : { worn: ctx.index.nameOf(inHand) }) };
  }

  function weaponSkip(ownedId, item, { tool: chosen = null, alt = null } = {}) {
    const row = tools.toolOfId(ownedId);
    if (row === null) {
      // The one copy of what is worn in the other hand.
      if (shield !== null && isOneCopy(ctx, ownedId, shield)) return { reason: null };
      if (chosen === null || asked === null) return null;
      const at = weapons.findIndex((each) => each.alt === alt);
      const leads = at >= 0 && weapons[at].row === topRow(weapons) && chosen.inRow !== weapons[at].row;
      return leads ? null : { reason: null };
    }
    const short = whyNot(item, toolAsks(row));
    if (short !== null) return short;
    if (carried !== null && row.kind === carried.kind) return { reason: null };
    const unwielded = wieldBar(row, ownedId, ctx, call);
    if (unwielded === null) return chosen !== null && row.kind === kind && chosen.ownedId !== ownedId ? { reason: null } : null;
    return { reason: unwielded.plain === true ? null : cantWear(item, { t: 'skill', skill: unwielded.skill, level: unwielded.level }, ctx) };
  }

  function marked(slot) {
    const ofTools = slot === 'weapon' && kind !== null ? tools.kinds[kind].rows.map((row) => ({ ids: row.itemIds, requires: toolAsks(row) })) : [];
    const ofLadder = index.ladder(where, slot).filter((rung) => rung.kind !== 'tool')
      .flatMap((rung) => rung.names.map((name) => ({ ids: rung.itemIds[name].filter((id) => ctx.index.equipmentFor(id)?.slot === slot), requires: rung.requiresOf[name] ?? rung.requires })));
    return [...ofTools, ...ofLadder].filter(({ requires }) => leavesOf(requires).every((condition) => answer(condition) !== 'unmet'))
      .flatMap(({ ids }) => ids.filter((id) => ownership.qty(id) > 0 && ownership.marked(id)).slice(0, 1));
  }

  // What of a requirement is not known of the account, in words; null where all of it is known.
  function unknownOf(condition) {
    const open = leavesOf(condition).find((leaf) => ['skill', 'quest'].includes(leaf.t) && answer(leaf) === 'unknown');
    return open === undefined ? null : wordsOf(open);
  }

  const whyTool = (row) => index.whyOf(toolWhy(row), ownership, { unknown: unknownOf(toolAsks(row)) });
  function wornTools(veto = null) {
    if (carried !== null) return [];
    return inOrder.filter((each) => barOf(each) === null)
      .map(({ row, found, at, inRow }) => ({ found, at, inRow, reason: whyTool(row), refused: veto?.(found.ownedId) ?? null }));
  }
  function toolFor(veto = null) {
    const first = wornTools(veto).find((each) => each.refused === null);
    return first === undefined ? null : { ownedId: first.found.ownedId, at: first.at, inRow: first.inRow };
  }

  function hits(slot, allows) {
    const out = [];
    const skips = [];
    let vetoed = false;
    for (const rung of index.ladder(where, slot)) {
      if (rung.kind === 'tool') continue;
      for (const name of rung.names) {
        const requires = rung.requiresOf[name] ?? rung.requires;
        let ids = rung.itemIds[name].filter((id) => ctx.index.equipmentFor(id)?.slot === slot);
        for (let found = wholeCopy(ownership, ids); found !== null; found = wholeCopy(ownership, ids)) {
          const unmet = whyNot(name, requires);
          const refused = unmet ?? allows(found.ownedId, name);
          if (refused === null) {
            out.push({ found, reason: index.whyOf(rung.why, ownership) });
            break;
          }
          if (refused.veto === true) vetoed = true;
          if (refused.reason !== null) skips.push({ ownedId: found.ownedId, reason: refused.reason });
          ids = unmet !== null ? [] : ids.filter((id) => id !== found.ownedId);
        }
      }
    }
    return { hits: out, skips, vetoed };
  }

  const rules = {
    where,
    skill,
    tool,
    carried,
    beside,
    toolFor,
    marked,
    wearSkip,
    weaponSkip,
    warm: warmRuleOf(index.bringsOf(where).warm, call.variant, index),
    whyTool,
    whyNot,
    wornTools,
    hits,
    whyOf: (why, conditions) => index.whyOf(why, ownership, { unknown: unknownOf({ t: 'all', of: conditions }) }),
    empty: () => (where.place === null ? { why: 'noHelp', skill } : { why: 'noHelpHere' }),
    emptyWeapon: () => ({
      why: 'toolCarried',
      weapon: carried.name,
      ...(bar.skill === undefined ? {} : { requirement: `${bar.level} ${skillName(bar.skill)}`, have: bar.have }),
      ...(shield === null ? {} : { shield: ctx.index.nameOf(shield) }),
    }),
  };
  return rules;
}
