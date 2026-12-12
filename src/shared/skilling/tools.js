// The tools of the skills (stage 3b part 2 plan, 4.1 and 4.3): which held pickaxe, axe or harpoon an
// account uses, and whether it wields or carries it. Everything the wiki says of a tool stands in
// skilling.json; this module reads those rows against the item index.
//
// ToolRow { kind, label, skill, name, level, attack, speed, pace, needs, wield, felling, rank, itemIds }
//   level, attack: the levels of the skill and of Attack the wiki states, null where it states none.
//   pace: the speed it is ranked by, which a tool without a figure has too (paceOf()).
//   needs: a condition on using it (a quest), wield: one on wielding it beside Attack, or null.
//   rank: its place among the tools of its kind, 0 the best. itemIds: every item that is this tool,
//   its other looks and its charged and uncharged copies included.

import { evaluateCondition } from '../setup/conditions.js';
import { SKILLS } from '../skills.js';

const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const distinct = (list) => [...new Set(list)];

// A crystal tool without charges works on as the dragon tool of its kind (the pages of the three).
const CRYSTAL = /^crystal /i;

// Every id a name stands for, with the other versions on its item page. version: the one version of
// it that is meant, or undefined for all.
function idsOf(index, name, version) {
  const named = distinct([...index.equipmentIdsOfName(name), ...index.idsOfName(name)]);
  if (version !== undefined) return named.filter((id) => index.equipmentRow(id)?.version === version);
  return distinct(named.flatMap((id) => [id, ...index.family(id)]));
}

// How much a speed is ahead of another: below 0 where `a` is the faster one.
const gainOf = (tool) => (a, b) => (tool.speed.lowerIsBetter ? a - b : b - a);
const levelOf = (tool, row) => row.level ?? tool.rows.find((other) => other.name === row.speedOf)?.level ?? 0;
// The speed a row is ranked by: its own, else that of the fastest tool of its level or below.
const paceOf = (tool, row) => row.speed
  ?? tool.rows.filter((other) => other.speed !== null && levelOf(tool, other) <= levelOf(tool, row)).map((other) => other.speed).sort(gainOf(tool))[0];

// tool: one kind of skilling.json's `tools`. → its rows, the best first: by what the wiki's speed
// column says, then the higher level, then the plain axe before the felling axe of its metal (the wiki
// gives that one's bonus only with forester's rations), then one that can be wielded (a Barb-tail
// harpoon saves the slot of a Harpoon), then the order of the table. A tool without a speed figure
// stands with the fastest tool of its level or below, behind those that have one; a level the wiki does
// not state is read for the order from the tool the speed is (speedOf).
export function rankedRows(tool) {
  const gain = gainOf(tool);
  const at = new Map(tool.rows.map((row, i) => [row, i]));
  return [...tool.rows].sort((a, b) => gain(paceOf(tool, a), paceOf(tool, b))
    || levelOf(tool, b) - levelOf(tool, a)
    || Number(a.felling === true) - Number(b.felling === true)
    || Number(a.attack === null) - Number(b.attack === null)
    || Number(a.speed === null) - Number(b.speed === null)
    || at.get(a) - at.get(b));
}

// The ToolRows of one kind against the index. An id on two rows is the one's that is listed first in
// the table: the looks of a tool share an item page.
function toolRows(kind, tool, index) {
  const taken = new Set();
  const idsOfRow = new Map(tool.rows.map((row) => {
    const ids = distinct([row.item?.name ?? row.name, ...(row.looks ?? [])].flatMap((name, i) => idsOf(index, name, i === 0 ? row.item?.version : undefined))).filter((id) => !taken.has(id));
    ids.forEach((id) => taken.add(id));
    return [row, Object.freeze(ids)];
  }));
  return Object.freeze(rankedRows(tool).map((row, rank) => Object.freeze({
    kind,
    label: tool.label,
    skill: tool.skill,
    name: row.name,
    level: row.level,
    attack: row.attack,
    speed: row.speed,
    pace: paceOf(tool, row),
    needs: row.needs ?? null,
    wield: row.wield ?? null,
    felling: row.felling === true,
    rank,
    itemIds: idsOfRow.get(row),
  })));
}

// table: skilling.json. index: the wiki item index.
// → Tools {
//     kinds: { [kind]: { label, skill, rows: [ToolRow], gain(a, b) } }   pickaxe, axe, harpoon; gain: below 0
//       where the speed a is ahead of b, 0 where they are the same
//     toolOfId(itemId)  → ToolRow | null
//     toolOf(name)      → ToolRow | null: the tool a wiki name names, with or without its version
//     handKindOf(name)  → the kind of the hand tool a name is ('hammer'), or null
//     hands: { [kind]: { label, rows: [{ name, with: [string], standsIn, hasStandIn, itemIds }] } }   the
//       best first. standsIn: it does the job of the others of its kind (a Fletching knife only beside a
//       Knife, a Hallowed hammer only in its crypt, so neither does). hasStandIn: another does its job
//   }
export function buildTools(table, index) {
  const kinds = {};
  const byId = new Map();
  const byName = new Map();
  for (const [kind, tool] of Object.entries(table?.tools ?? {})) {
    const rows = toolRows(kind, tool, index);
    kinds[kind] = Object.freeze({ label: tool.label, skill: tool.skill, rows, gain: gainOf(tool) });
    for (const row of rows) {
      row.itemIds.forEach((id) => byId.set(id, row));
      const source = tool.rows.find((each) => each.name === row.name);
      for (const name of [row.name, ...(source.looks ?? [])]) if (!byName.has(lower(name))) byName.set(lower(name), row);
    }
  }
  const hands = {};
  const handByName = new Map();
  for (const [kind, tool] of Object.entries(table?.handTools ?? {})) {
    hands[kind] = Object.freeze({
      label: tool.label,
      rows: Object.freeze(tool.rows.map((row) => {
        const names = [row.name, ...(row.looks ?? [])];
        names.forEach((name) => handByName.set(lower(name), kind));
        return Object.freeze({ kind, name: row.name, with: Object.freeze([...(row.with ?? [])]), standsIn: row.standsIn !== false && (row.with ?? []).length === 0, hasStandIn: row.hasStandIn !== false, itemIds: Object.freeze(distinct(names.flatMap((name) => idsOf(index, name)))) });
      })),
    });
  }
  return Object.freeze({
    kinds: Object.freeze(kinds),
    hands: Object.freeze(hands),
    toolOfId: (id) => byId.get(id) ?? null,
    toolOf: (name) => byName.get(lower(name)) ?? byName.get(lower(String(name ?? '').split('#')[0])) ?? null,
    handKindOf: (name) => handByName.get(lower(name)) ?? null,
  });
}

// The plan's reading of a wiki name. → { kind, row } | null
export function toolOf(name, tools) {
  const row = tools?.toolOf(name) ?? null;
  return row === null ? null : { kind: row.kind, row };
}

// The held copy of these ids that is whole and that the user did not mark, as ownership.find()
// prefers them; null for none.
export function wholeCopy(ownership, itemIds) {
  let left = [...itemIds];
  for (;;) {
    const found = left.length === 0 ? null : ownership.find({ itemIds: left });
    if (found === null) return null;
    if (!found.marked && found.cls !== 'broken') return found;
    left = left.filter((id) => id !== found.ownedId);
  }
}

const skillOf = (skill, level) => ({ t: 'skill', skill, level });
const answerOf = (condition, ctx, call) => (condition === null ? 'met' : evaluateCondition(condition, ctx, call));
const levelIn = (ctx, skill) => {
  const level = ctx.account?.sections?.skills?.value?.[skill]?.level;
  return Number.isFinite(level) ? level : null;
};

export const skillName = (key) => SKILLS.find((skill) => skill.key === key)?.name ?? key;

// What using a tool asks of the account, as one Condition; null for nothing the wiki states.
export function toolAsks(row) {
  const asked = [row.level === null ? null : skillOf(row.skill, row.level), row.needs ?? null].filter((condition) => condition !== null);
  return asked.length < 2 ? asked[0] ?? null : { t: 'all', of: asked };
}

// Why a tool is worn, as a rung of ladder.js says it. `best` where the wiki gives no speed that sets it
// apart: a Harpoon catches like a Barb-tail harpoon, and a Gilded axe has no figure.
export const toolWhy = (row) => ({
  code: 'SKILL_TOOL',
  params: { kind: row.label, skill: skillName(row.skill), ...(row.level === null ? {} : { level: row.level }), ...(row.kind === 'harpoon' || row.speed === null ? { best: true } : {}) },
});

// Whether the account may use a tool: 'met', 'unmet', or 'unknown', which blocks nothing (4.3). A
// level the wiki does not state is no bar either.
export function useState(row, ctx, call = null) {
  return answerOf(toolAsks(row), ctx, call);
}

// Why an account cannot wield a tool it holds: { skill, level, have } of the first level that is too
// low; { plain: true } for a tool that is no equipment; null where it can, or where nothing says it
// cannot.
export function wieldBar(row, ownedId, ctx, call = null) {
  if (ctx.index.equipmentFor(ownedId) === null) return { plain: true };
  const asked = [row.attack === null ? null : skillOf('attack', row.attack), row.wield];
  for (const condition of asked) {
    if (condition === null || answerOf(condition, ctx, call) !== 'unmet') continue;
    return { skill: condition.skill, level: condition.level, have: levelIn(ctx, condition.skill) };
  }
  return null;
}

// The held copy of a tool, the place it has among its kind and the speed it works at: an inactive
// crystal tool stands right behind the dragon tool it then works as.
function heldTool(row, rows, ctx) {
  const found = wholeCopy(ctx.ownership, row.itemIds);
  if (found === null) return null;
  const dragon = found.cls === 'uncharged' && CRYSTAL.test(row.name) ? rows.find((other) => other.name === row.name.replace(CRYSTAL, 'Dragon ')) : undefined;
  return { row, found, rank: dragon === undefined ? row.rank : dragon.rank + 0.5, pace: (dragon ?? row).pace };
}

// Every held tool of a kind that the account may use, the best first. → [{ row, found, rank, pace }]
export function usableTools(kind, ctx, call = null) {
  const rows = ctx.skilling?.tools.kinds[kind]?.rows ?? [];
  return rows
    .filter((row) => useState(row, ctx, call) !== 'unmet')
    .map((row) => heldTool(row, rows, ctx))
    .filter((held) => held !== null)
    .sort((a, b) => a.rank - b.rank);
}

// The first tool of a kind, the best first, that the account may use and that is better than the one
// it holds. Only a tool whose levels are known to be met, with a speed the wiki states, and faster
// than that of the held one: a level alone promises nothing. held: a ToolRow or null. → ToolRow | null
export const nextTool = (kind, ctx, held = null, call = null) => fasterTools(kind, ctx, held).find((row) => useState(row, ctx, call) === 'met') ?? null;

// The first tool above the account's level that is faster than the held one, by level: what to train for.
// Only where the level is the one thing missing. held: a ToolRow or null. → ToolRow | null
export function laterTool(kind, ctx, held = null, call = null) {
  const above = fasterTools(kind, ctx, held).filter((row) => {
    const have = levelIn(ctx, row.skill);
    return have !== null && row.level > have && answerOf(row.needs ?? null, ctx, call) === 'met';
  });
  return above.reduce((first, row) => (first === null || row.level < first.level ? row : first), null);
}

// The tools of a kind that are better than the held one and faster, the best first.
function fasterTools(kind, ctx, held) {
  const of = ctx.skilling?.tools.kinds[kind];
  if (of === undefined) return [];
  const speedOf = (row) => row.speed ?? of.rows.find((other) => other.rank < row.rank && other.speed !== null && other.level === row.level)?.speed ?? null;
  const now = held === null ? null : speedOf(held);
  return of.rows.filter((row) => row.level !== null && row.speed !== null && !row.felling && (held === null || (row.rank < held.rank && row.speed !== now)));
}

// kind: 'pickaxe' | 'axe' | 'harpoon'. worn: only a tool the account can wield.
// → { ownedId, row, found, wield: boolean, bar, known, next } | null. The best held tool of the kind,
// null where none can be used. bar: wieldBar() of it. known: false where the account's level is not
// known, which the sentence then says. next: nextTool().
export function bestTool(kind, ctx, { worn = false, call = null } = {}) {
  for (const { row, found } of usableTools(kind, ctx, call)) {
    const bar = wieldBar(row, found.ownedId, ctx, call);
    if (worn && bar !== null) continue;
    return { ownedId: found.ownedId, row, found, wield: bar === null, bar, known: useState(row, ctx, call) === 'met', next: nextTool(kind, ctx, row, call) };
  }
  return null;
}
