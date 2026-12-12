// The view models of the Skilling page (stage 3b part 2 plan, 5.1): the grid of skills, and the page of
// one skill with the setups it offers. The setups themselves come from the engines, as a boss's does.

import { describeReq } from '../requirements/evaluate.js';
import { reqReason } from '../requirements/reqReason.js';
import { refView, tradeOfId } from '../setup/context.js';
import { WORN_SLOTS } from '../setup/gearCell.js';
import { reason } from '../setup/reasons.js';
import { heldRef } from '../setup/switches.js';
import { guideOf } from './guides.js';
import { toolKindOf } from './place.js';
import { bestTool, laterTool, nextTool } from './tools.js';

const IRON_MODES = ['ironman', 'hardcore', 'ultimate', 'group'];

const listOf = (value) => (Array.isArray(value) ? value : []);
const levelIn = (ctx, skill) => {
  const level = ctx.account?.sections?.skills?.value?.[skill]?.level;
  return Number.isFinite(level) ? level : null;
};

// catalogue: buildSkilling(). ctx: a SetupContext.
// → { skills: [{ key, name, level: number|null, tool: RefView|null, places }] }, the skills in the order of
//   the catalogue. tool: the held pickaxe, axe or harpoon the account uses; null for a skill without one,
//   and where none was found. places: how many setups the skill has besides its general one.
export function skillsView({ catalogue, ctx }) {
  return {
    skills: catalogue.skills.map(({ key, name, tool, choices }) => {
      const held = tool === null || ctx.ownership.bankKnown !== true ? null : bestTool(tool, ctx);
      return { key, name, level: levelIn(ctx, key), tool: held === null ? null : refView(ctx.index, heldRef(ctx.index, held.ownedId)), places: choices.length - 1 };
    }),
  };
}

// One step up in tools, in at most one sentence: a better tool the levels allow that was not found in the
// bank (with its price where it can be bought), else the first faster one above the level. Nothing while the
// item data is not there to tell the tools of the bank by: a held one would be said not to be found.
function nextOf(kind, ctx) {
  if (kind === null || !listOf(ctx.skilling?.tools.kinds[kind]?.rows).some((row) => row.itemIds.length > 0)) return [];
  const bankKnown = ctx.ownership.bankKnown === true;
  const row = bankKnown ? bestTool(kind, ctx)?.row ?? null : null;
  const better = bankKnown ? nextTool(kind, ctx, row) : null;
  if (better !== null) {
    const price = IRON_MODES.includes(ctx.account?.mode) ? null : tradeOfId(ctx, ctx.index.equipmentIdsOfName(better.name)[0]).price;
    return [reason('TOOL_BETTER', { tool: better.name, level: better.level, ...(price === null ? {} : { price }) })];
  }
  const later = laterTool(kind, ctx, row);
  return later === null ? [] : [reason('KIT_TOOL_NEXT', { tool: later.name, level: later.level, have: levelIn(ctx, later.skill) })];
}

// key: a skill's key. catalogue, ctx: as above. reqCtx: reqContext() of it. bossOf: (key) → BossEntry|null.
// pagesHeld: the gear pages of the wiki are there.
// → { skill: { key, name }, level, guide, choices: [Choice], next: [Reason], house: Reason|null, methods: null } |
//   null for a skill the catalogue does not have
//   guide: the title of the wiki's training guide of the skill
//   Choice { activityId, label, kind: 'general'|'place'|'boss', page, state, requires: [{ text, status }],
//     note: Reason|null, wilderness: { zone, minLevel, maxLevel }|null, tool, outfit }, the general setup first
//     page: the title of its wiki page, null for the general setup. tool, outfit: whether it is worked with
//       the tool of the skill, and wears a piece of its outfit: what next and house are said of
//     state: 'open', 'locked' where a requirement is known not to be met, 'unknown' where one is not
//       known, 'noTable' for a place or boss without a setup: its page has no gear table, which note says,
//       or the pages are not held
//   next: one step up in tools. house: SKILL_HOUSE, where the bank is known and a piece of the skill's own
//   outfit was not found in it. methods: what is trained at which level, which another task brings.
export function skillView(key, { catalogue, ctx, reqCtx, bossOf, pagesHeld }) {
  const entry = catalogue.skills.find((each) => each.key === key);
  if (entry === undefined) return null;

  const outfits = listOf(ctx.skilling?.table.skills.find((row) => row.skill === key)?.outfits);

  // Which of the two an activity uses: neither where it is fought, or where its page is not held.
  function usesOf(activity) {
    const where = ctx.skilling?.placeOf(activity) ?? null;
    if (where === null) return { tool: false, outfit: false };
    const wears = (rung) => rung.kind === 'outfit' && outfits.includes(rung.why.outfit);
    return {
      tool: entry.tool !== null && activity.variants.some((variant) => toolKindOf(variant, where, ctx.skilling.tools) === entry.tool),
      outfit: WORN_SLOTS.some((slot) => ctx.skilling.ladder(where, slot).some(wears)),
    };
  }

  function choiceOf({ activityId, label, kind, page, requires }) {
    const boss = kind === 'boss' ? bossOf(activityId.slice('boss:'.length)) : null;
    let activity = null;
    let fault = false;
    try {
      activity = kind === 'boss' ? boss?.activity ?? null : catalogue.activity(activityId)?.activity ?? null;
    } catch {
      // One page that cannot be read costs no other choice. The setup says what went wrong when it is opened.
      fault = true;
    }
    const asked = kind === 'boss' ? boss?.hard ?? null : requires === null ? [] : requires.t === 'all' ? requires.of : [requires];
    const answers = listOf(asked).map((req) => ({ text: describeReq(req), status: reqReason(req, reqCtx).status }));
    const has = (status) => answers.some((answer) => answer.status === status);
    const place = kind === 'boss' ? boss?.wilderness ?? null : activity?.wilderness ?? null;
    return {
      activityId,
      label,
      kind,
      page: kind === 'boss' ? boss?.wikiPage ?? null : page,
      state: activity === null && !fault ? 'noTable' : has('unmet') ? 'locked' : has('unknown') || asked === null ? 'unknown' : 'open',
      requires: answers,
      note: activity === null && !fault && kind === 'place' && pagesHeld ? reason('SKILL_NO_TABLE', { place: label, skill: entry.name }) : null,
      wilderness: place === null ? null : { zone: place.zone, minLevel: place.minLevel, maxLevel: place.maxLevel },
      ...usesOf(activity),
    };
  }

  const { skilling, ownership } = ctx;
  const lacksPiece = ownership.bankKnown === true && outfits.some((outfit) => skilling.outfitFound(outfit, ownership).missing.length > 0);
  return {
    skill: { key, name: entry.name },
    level: levelIn(ctx, key),
    guide: guideOf(key),
    choices: entry.choices.map(choiceOf),
    next: nextOf(entry.tool, ctx),
    house: lacksPiece ? reason('SKILL_HOUSE') : null,
    methods: null,
  };
}
