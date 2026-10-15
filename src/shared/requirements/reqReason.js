// One requirement as its answer and its sentence (Getting there, D20): the boss list, Getting
// there and progress say a requirement in the same words. An item or coins that are not there are
// "not found in your synced bank", and only when bank, inventory and worn items are all known (the
// evaluator answers "not known" before that); any other requirement that is not met is "Missing",
// with the level the account has where it is a level. A requirement met by a mark of progress
// (the stage 3b part 1 plan, D8) says that the user marked it.

import { SKILLS } from '../skills.js';
import { reason } from '../setup/reasons.js';
import { describeReq, evaluateReq, markOf } from './evaluate.js';

const SKILL_NAMES = new Map(SKILLS.map(({ key, name }) => [key, name]));

const listOf = (value) => (Array.isArray(value) ? value : []);

// Whether a requirement is met by something that is looked for in the synced containers and by
// nothing else: an item, an amount of coins, or several of those. What the app can say of such
// a requirement that is not met is that it was not found there.
export function isLookedFor(req) {
  if (req?.t === 'item' || req?.t === 'gp') return true;
  return (req?.t === 'all' || req?.t === 'any') && listOf(req.of).length > 0 && listOf(req.of).every(isLookedFor);
}

// Whether a met requirement is met by a mark of progress ('progress:…': a milestone's, a manual
// requirement's, a diary tier's or a Combat Achievement tier's). The marks of Getting there say
// themselves with its own sentence (ROUTE_MARKED), and its lines stay as they were.
const byProgressMark = (req, reqCtx) => {
  const mark = markOf(req, reqCtx);
  return mark !== null && mark.have === true && mark.id.startsWith('progress:');
};

// req: a requirement of base 9.1. reqCtx: the context of evaluateReq (reqContext() of
// setup/context.js), with bossName and self where a kill count is to name its boss (describeReq).
// → { status: 'met'|'unmet'|'unknown', have, missing: [Req], reason: Reason }:
// REQ_MET (REQ_MARKED for a requirement met by a mark of progress), REQ_NOT_FOUND (an item or
// coins), REQ_MISSING (with the level the account has) or REQ_UNKNOWN; have and missing as
// evaluateReq gives them.
export function reqReason(req, reqCtx) {
  const { status, have, missing } = evaluateReq(req, reqCtx);
  // A kill count names its boss outside that boss's own row (the context's bossName and self).
  const text = describeReq(req, { bossName: reqCtx?.bossName, self: reqCtx?.self });
  if (status === 'met') return { status, have, missing, reason: reason(byProgressMark(req, reqCtx) ? 'REQ_MARKED' : 'REQ_MET', { text }) };
  if (status === 'unmet') {
    return { status, have, missing, reason: isLookedFor(req) ? reason('REQ_NOT_FOUND', { text }) : reason('REQ_MISSING', { text, have }) };
  }
  return { status: 'unknown', have, missing, reason: reason('REQ_UNKNOWN', { text }) };
}

// req: a single requirement. toStart: the wiki marks it as needed to start the quest.
// → [Reason]: what the wiki says of it besides (D24): REQ_BOOSTABLE for a level the wiki says may
// or may not be boosted, REQ_TO_START for one the quest cannot be started without.
export function reqDetails(req, { toStart = false } = {}) {
  const details = [];
  if (req?.t === 'skill' && typeof req.boostable === 'boolean') {
    details.push(reason('REQ_BOOSTABLE', { skill: SKILL_NAMES.get(req.skill) ?? String(req.skill), boostable: req.boostable }));
  }
  if (toStart === true) details.push(reason('REQ_TO_START'));
  return details;
}
