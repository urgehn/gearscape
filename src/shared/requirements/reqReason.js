// One requirement as its answer and its sentence (Getting there, D20): the boss list and Getting
// there say a requirement in the same words. An item or coins that are not there are "not found
// in your synced bank", and only when bank, inventory and worn items are all known (the
// evaluator answers "not known" before that); any other requirement that is not met is
// "Missing", with the level the account has where it is a level.

import { reason } from '../setup/reasons.js';
import { describeReq, evaluateReq } from './evaluate.js';

const listOf = (value) => (Array.isArray(value) ? value : []);

// Whether a requirement is met by something that is looked for in the synced containers and by
// nothing else: an item, an amount of coins, or several of those. What the app can say of such
// a requirement that is not met is that it was not found there.
export function isLookedFor(req) {
  if (req?.t === 'item' || req?.t === 'gp') return true;
  return (req?.t === 'all' || req?.t === 'any') && listOf(req.of).length > 0 && listOf(req.of).every(isLookedFor);
}

// req: a requirement of base 9.1. reqCtx: the context of evaluateReq (reqContext() of
// setup/context.js). → { status: 'met'|'unmet'|'unknown', have, missing: [Req], reason: Reason }:
// REQ_MET, REQ_NOT_FOUND (an item or coins), REQ_MISSING (with the level the account has) or
// REQ_UNKNOWN; have and missing as evaluateReq gives them.
export function reqReason(req, reqCtx) {
  const { status, have, missing } = evaluateReq(req, reqCtx);
  const text = describeReq(req);
  if (status === 'met') return { status, have, missing, reason: reason('REQ_MET', { text }) };
  if (status === 'unmet') {
    return { status, have, missing, reason: isLookedFor(req) ? reason('REQ_NOT_FOUND', { text }) : reason('REQ_MISSING', { text, have }) };
  }
  return { status: 'unknown', have, missing, reason: reason('REQ_UNKNOWN', { text }) };
}
