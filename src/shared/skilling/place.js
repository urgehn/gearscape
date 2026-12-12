// What the walk over a wiki gear table asks of a skill, at a place or in a general setup that is not
// fought (stage 3b part 2 plan, 4.3): which tool the account uses there, whether it wields or carries
// it, and what helps a slot the wiki's list leaves open. select.js walks; this says what it may wear.

import { evaluateCondition } from '../setup/conditions.js';
import { reason } from '../setup/reasons.js';
import { skillName, toolAsks, toolWhy, usableTools, useState, wholeCopy, wieldBar } from './tools.js';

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

// The kind of tool the weapon slot of a table is for: the pickaxe, axe or harpoon its first row names,
// else the tool of the skill; null for neither (the Magic secateurs at Tangleroot).
export function toolKindOf(variant, where, tools) {
  const weapons = weaponsOf(variant);
  const top = Math.min(...weapons.map((each) => each.row));
  for (const { alt, row } of weapons) {
    if (row !== top) continue;
    const tool = alt.ref.itemIds.map((id) => tools.toolOfId(id)).find((each) => each !== null);
    if (tool !== undefined) return tool.kind;
  }
  return where.tool;
}

// ctx, call: the pair of context.js; call.variant is the table that is walked.
// → null for a setup that is fought, or that the skilling table does not know; else SkillRules {
//     where: placeOf()'s answer, skill: the skill's name,
//     tool: { kind, ownedId, name, row, bar } | null   the tool the account uses here: the first of
//       the table's own list it may use, else the best of its kind (usableTools()); bar: why it is
//       carried and not wielded (wieldBar()), null where it is wielded
//     carried: the tool as the inventory packs it, { kind, ownedId, name, reason: TOOL_CARRY }, or null
//     weaponSkip(ownedId, item) → null, or { reason: Reason|null } for a tool that is not worn: its
//       level is too low, it cannot be wielded, or another of its kind is carried
//     wornTools(veto) → [{ found, reason, refused }]: the tools of the kind the weapon slot may wear where
//       the list gives it nothing, the best first; refused: what veto(ownedId) says of it, or null. []
//       where one is carried
//     hits(slot, allows) → { hits: [{ found, reason }], skips: [{ ownedId, reason }], vetoed }: the held
//       items of the skill's ladder for a worn slot, the best first. allows(ownedId, name) → null, or
//       { reason, veto? } for a copy the walk refuses
//     whyTool(row) → SKILL_TOOL of a tool, as it is said of one that is worn
//     whyNot(item, requirement) → what of a requirement the account is known to miss, as { reason }, the
//       reason null where the catalogue has no words for it; null where it misses nothing
//     whyOf(why, conditions) → the Reason of an alternative of a composed list (alt.why), with what of
//       its conditions is not known of the account
//     empty() → the params of KEEP_EMPTY for a slot nothing helps in
//     emptyWeapon() → the same for the weapon slot, which says where the tool went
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

  function pickTool() {
    const kind = toolKindOf(call.variant, where, tools);
    if (kind === null) return null;
    const listed = weaponsOf(call.variant).map(({ alt }) => {
      const ids = alt.ref.itemIds.filter((id) => tools.toolOfId(id)?.kind === kind && useState(tools.toolOfId(id), ctx, call) !== 'unmet');
      return wholeCopy(ownership, ids);
    }).find((found) => found !== null);
    const found = listed ?? usableTools(kind, ctx, call)[0]?.found ?? null;
    if (found === null) return null;
    const row = tools.toolOfId(found.ownedId);
    return { kind, ownedId: found.ownedId, name: ctx.index.nameOf(found.ownedId), row, bar: wieldBar(row, found.ownedId, ctx, call) };
  }

  const tool = pickTool();
  const { bar = null } = tool ?? {};
  const carried = bar === null ? null : Object.freeze({
    kind: tool.kind,
    ownedId: tool.ownedId,
    name: tool.name,
    reason: reason('TOOL_CARRY', bar.plain === true ? {} : { skill: skillName(bar.skill), level: bar.level, have: bar.have }),
  });

  function weaponSkip(ownedId, item) {
    const row = tools.toolOfId(ownedId);
    if (row === null) return null;
    const short = whyNot(item, toolAsks(row));
    if (short !== null) return short;
    if (carried !== null && row.kind === carried.kind) return { reason: null };
    const unwielded = wieldBar(row, ownedId, ctx, call);
    if (unwielded === null) return null;
    return { reason: unwielded.plain === true ? null : cantWear(item, { t: 'skill', skill: unwielded.skill, level: unwielded.level }, ctx) };
  }

  // What of a requirement is not known of the account, in words; null where all of it is known.
  function unknownOf(condition) {
    const open = leavesOf(condition).find((leaf) => ['skill', 'quest'].includes(leaf.t) && answer(leaf) === 'unknown');
    return open === undefined ? null : wordsOf(open);
  }

  const whyTool = (row) => index.whyOf(toolWhy(row), ownership, { unknown: unknownOf(toolAsks(row)) });
  function wornTools(veto = null) {
    if (tool === null || carried !== null) return [];
    return usableTools(tool.kind, ctx, call)
      .filter(({ row, found }) => wieldBar(row, found.ownedId, ctx, call) === null)
      .map(({ row, found }) => ({ found, reason: whyTool(row), refused: veto?.(found.ownedId) ?? null }));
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

  return {
    where,
    skill,
    tool,
    carried,
    weaponSkip,
    whyTool,
    whyNot,
    wornTools,
    hits,
    whyOf: (why, conditions) => index.whyOf(why, ownership, { unknown: unknownOf({ t: 'all', of: conditions }) }),
    empty: () => ({ why: 'noHelp', skill }),
    emptyWeapon: () => (carried === null
      ? { why: 'noHelp', skill }
      : { why: 'toolCarried', weapon: carried.name, ...(bar.plain === true ? {} : { requirement: `${bar.level} ${skillName(bar.skill)}`, have: bar.have }) }),
  };
}
