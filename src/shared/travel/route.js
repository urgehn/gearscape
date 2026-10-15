// The wiki's ways of getting somewhere, with their methods and held against an account (Getting
// there, D2 to D6, D8 to D11; plan 5.5 and 5.6).
//
// resolveRoute() gives every link and fairy ring code of a parsed section its method and makes a
// way's steps from them: two methods next to each other are one choice only when the words
// between them offer a choice ("or", a slash, a bare list comma) and do not chain; anything
// else is a chain, so a later step that needs something is asked for as well. A method whose
// requirement asks for nothing (a connector: a minecart, a charter ship, an obelisk) never opens
// a step on its own. evaluateRoute() holds the steps against one account: a way is met, unmet,
// not known or not checked, and the suggestion is the first met way in the wiki's own order.
// Nothing is ranked by GearScape.

import { describeReq, evaluateReq, findQuestState, partialMarkId } from '../requirements/evaluate.js';
import { reqReason } from '../requirements/reqReason.js';
import { reason } from '../setup/reasons.js';
import { FAIRY_RING_ID, resolveRef, unlockId } from './transports.js';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// --- How two methods join (D3) -----------------------------------------------------------------

// Words that chain what stands before them to what follows, even beside an "or".
const CHAIN = /(?:^|[^a-z0-9])(?:then|from there|and ride|and take|and use|to reach|via)(?![a-z0-9])/;
const OR = /(?:^|[^a-z0-9])or(?![a-z0-9])/;
const SLASH = /(?:^|\s)\/(?=\s|$)/;
// A bare list comma: a comma with at most an article after it ("A, B, or C").
const LIST_COMMA = /^,\s*(?:(?:a|an|the)\s*)?$/;

// words: the plain words between two methods, lower case. → whether the two are one choice.
export function isChoice(words) {
  const text = String(words ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (CHAIN.test(text)) return false;
  return OR.test(text) || SLASH.test(text) || LIST_COMMA.test(text);
}

// --- The methods of a part ---------------------------------------------------------------------

// The phrase a link target is found by in later words: its title in lower case, '_' as a space,
// without its '#' part.
const phraseOf = (target) => target.replace(/_/g, ' ').replace(/#.*$/s, '').replace(/\s+/g, ' ').trim().toLowerCase();
const wordsOf = (text) => String(text ?? '').toLowerCase().replace(/[‘’]/g, "'");

// Where each ref of a part stands in its words: [start, end] per ref, found in order; null when
// a ref's words cannot be found (the part is then read by its refs alone).
function spansOf(part) {
  const text = wordsOf(part.words);
  const spans = [];
  let cursor = 0;
  for (const ref of part.refs) {
    const shown = wordsOf(ref.kind === 'code' ? ref.code : ref.label || ref.target).replace(/\s+/g, ' ').trim();
    const at = shown === '' ? -1 : text.indexOf(shown, cursor);
    if (at < 0) return null;
    spans.push([at, at + shown.length]);
    cursor = at + shown.length;
  }
  return spans;
}

// The refs of a part with the methods a link of an earlier way of the section named, where the
// part names them again without a link (the wiki links a page once per section: Vardorvis' way
// by Rada's blessing says "the Mountain Guide" that the way above it linked). known: Map<phrase,
// target>. → { refs, joins }: the refs in the order of the words, with the words between each two.
function withNamedAgain(part, known) {
  const refs = listOf(part.refs);
  const joins = listOf(part.joins);
  if (known.size === 0) return { refs, joins };
  const spans = spansOf(part);
  if (spans === null) return { refs, joins };
  const text = wordsOf(part.words);
  const found = [];
  for (const [phrase, target] of known) {
    for (const match of text.matchAll(new RegExp(`(?<![a-z0-9])${escapeRegExp(phrase)}(?![a-z0-9])`, 'g'))) {
      const start = match.index;
      const end = start + phrase.length;
      const inside = [...spans, ...found.map((each) => each.span)].some(([from, to]) => start < to && end > from);
      if (!inside) found.push({ span: [start, end], ref: { kind: 'link', target, label: text.slice(start, end), again: true } });
    }
  }
  if (found.length === 0) return { refs, joins };
  const all = [...refs.map((ref, i) => ({ span: spans[i], ref })), ...found].sort((a, b) => a.span[0] - b.span[0]);
  return {
    refs: all.map((each) => each.ref),
    joins: all.slice(1).map((each, i) => text.slice(all[i].span[1], each.span[0]).replace(/\s+/g, ' ').trim()),
  };
}

const sameMethod = (a, b) => a.id === b.id && a.dest === b.dest && a.code === b.code;
const isRingLink = (method) => method.id === FAIRY_RING_ID && method.code === null;
const isRingCode = (method) => method.id === FAIRY_RING_ID && method.code !== null;

// part: a Part of a parsed way. → { steps: [[MethodRef]], links: [{ phrase, target }] }: the
// steps of D3 that the part's methods make, and the link targets in it that named a method.
function partSteps(part, tindex, known) {
  const { refs, joins } = withNamedAgain(part, known);
  const links = refs.filter((ref) => ref.kind === 'link').map((ref) => ref.target);
  const items = refs.map((ref) => ({ ref, method: resolveRef(tindex, ref, { words: part.words, links }) }));

  // The methods in order, each with the words between it and the method before it.
  const methods = [];
  let between = [];
  items.forEach(({ ref, method }, i) => {
    if (i > 0) between.push(joins[i - 1] ?? '');
    if (method === null) {
      between.push(ref.kind === 'link' ? wordsOf(ref.label || ref.target) : '');
      return;
    }
    methods.push({ method, before: between.join(' ') });
    between = [];
  });

  const steps = [];
  for (const { method, before } of methods) {
    const step = steps.at(-1);
    const last = step?.at(-1);
    // A fairy ring link next to a code of the ring is the code's one method.
    if (last && !CHAIN.test(before) && ((isRingLink(last) && isRingCode(method)) || (isRingCode(last) && isRingLink(method)))) {
      if (isRingCode(method)) step[step.length - 1] = method;
      continue;
    }
    if (step && isChoice(before)) {
      if (!step.some((each) => sameMethod(each, method))) step.push(method);
    } else {
      steps.push([method]);
    }
  }

  const named = items.filter(({ ref, method }) => method !== null && ref.kind === 'link' && ref.again !== true)
    .map(({ ref }) => ({ phrase: phraseOf(ref.target), target: ref.target }))
    .filter(({ phrase }) => phrase !== '');
  return { steps, links: named };
}

// One step's methods joined with another's, each method once.
function joined(step, more) {
  const methods = [...step];
  for (const method of more) if (!methods.some((each) => sameMethod(each, method))) methods.push(method);
  return methods;
}

// way: a ParsedWay. → the way with its steps: the bullet's (or the paragraph's) own, then a
// numbered step's, each starting a step; a sub-bullet's one step is a choice beside the way's
// first step (or that step when the way has none), and a sub-bullet that is a chain itself adds
// its steps after the way's (as built: where the words leave it unclear, a chain is read).
// known: the methods earlier ways linked; what this way links is known to the ways after it (a
// way that names its own method again speaks of that one: "a portal … connected to the Barrows
// teleport").
function stepsOfWay(way, tindex, known) {
  const steps = [];
  const linked = [];
  for (const part of listOf(way.parts)) {
    const { steps: own, links } = partSteps(part, tindex, known);
    linked.push(...links);
    if (own.length === 0) continue;
    if (part.kind === 'alt' && steps.length > 0 && own.length === 1) steps[0] = joined(steps[0], own[0]);
    else steps.push(...own);
  }
  for (const { phrase, target } of linked) if (!known.has(phrase)) known.set(phrase, target);
  return steps.map((methods) => ({ methods }));
}

// parsed: what parseWays() answered. tindex: buildTransportIndex(). source: { page, section,
// checkedAt } | null, where the section was read.
// → Route { source, intro: string|null, notes: [string],
//           ways: [{ index, heading, text, condition, steps: [{ methods: [MethodRef] }] }] }
//   The lead paragraphs before the first one that names a method are the intro (their words
//   joined); that paragraph and the lead after it are ways before the bullets, and every way is
//   numbered again in that order. A method linked in an earlier way of the section and named
//   again without a link (by its link target, as whole words) is a method of the part that
//   names it (as built).
export function resolveRoute(parsed, tindex, source = null) {
  const known = new Map();
  const read = (way) => ({ way, steps: stepsOfWay(way, tindex, known) });
  const lead = listOf(parsed?.lead).filter(isObject).map(read);
  const bullets = listOf(parsed?.ways).filter(isObject).map(read);
  const first = lead.findIndex(({ steps }) => steps.length > 0);
  const intro = (first < 0 ? lead : lead.slice(0, first)).map(({ way }) => way.text).filter(isText);
  const ways = [...(first < 0 ? [] : lead.slice(first)), ...bullets].map(({ way, steps }, index) => ({
    index,
    heading: isText(way.heading) ? way.heading : null,
    text: typeof way.text === 'string' ? way.text : '',
    condition: way.condition ?? null,
    steps,
  }));
  return {
    source: isObject(source) ? { page: source.page ?? null, section: source.section ?? null, checkedAt: source.checkedAt ?? null } : null,
    intro: intro.length > 0 ? intro.join(' ') : null,
    notes: listOf(parsed?.notes).filter(isText),
    ways,
  };
}

// --- Held against an account (D5, D6) ----------------------------------------------------------

const wiki = (text) => (isText(text) ? reason('ROUTE_WIKI', { text }) : null);
const partsOf = (req) => (req?.t === 'all' ? listOf(req.of) : req === null || req === undefined ? [] : [req]);

// The requirement with every unlock leaf under the id it is kept by at this place.
function placed(req, method, key) {
  if (!isObject(req)) return req ?? null;
  if (req.t === 'all' || req.t === 'any') return { ...req, of: listOf(req.of).map((part) => placed(part, method, key)) };
  if (req.t === 'unlock') return { ...req, id: unlockId(req, method, key) };
  return req;
}

// Every leaf of a requirement, in order.
const leavesOf = (req) => (!isObject(req) ? [] : req.t === 'all' || req.t === 'any' ? listOf(req.of).flatMap(leavesOf) : [req]);
const marked = (ctx, id) => {
  const unlocks = ctx?.account?.manual?.unlocks;
  return isObject(unlocks) && Object.hasOwn(unlocks, id) && unlocks[id] === true;
};
const countOf = (ctx, id) => (ctx?.counts instanceof Map ? ctx.counts.get(id) ?? 0 : 0);
// A partial quest the mark answers: the sync says neither finished nor not started.
const markAnswers = (leaf, ctx) => !['FINISHED', 'NOT_STARTED'].includes(findQuestState(ctx?.account ?? null, leaf.quest));

// What "I have this" can answer of a requirement: its unlock leaves and the mark of a partial
// quest the sync does not answer, each once, with whether the account carries the mark.
function unlocksOf(req, ctx) {
  const found = [];
  for (const leaf of leavesOf(req)) {
    let id = null;
    if (leaf.t === 'unlock' && isText(leaf.id)) id = leaf.id;
    if (leaf.t === 'quest' && leaf.state === 'partial' && markAnswers(leaf, ctx)) id = partialMarkId(leaf.quest);
    if (id !== null && !found.some((each) => each.id === id)) found.push({ id, text: describeReq(leaf), have: marked(ctx, id) ? true : null });
  }
  return found;
}

// The lines of a method that is open: the item found, a mark the account carries, and for a
// spell that runes are not checked. An open level or quest says nothing (D20).
function openLines(req, method, ctx) {
  const lines = [];
  for (const leaf of leavesOf(req)) {
    if (evaluateReq(leaf, ctx).status !== 'met') continue;
    if (leaf.t === 'item') lines.push(reason('KIT_ITEM', { item: describeReq(leaf), found: true }));
    if (leaf.t === 'unlock') lines.push(reason('ROUTE_MARKED', { text: describeReq(leaf) }));
    if (leaf.t === 'quest' && leaf.state === 'partial' && findQuestState(ctx?.account ?? null, leaf.quest) !== 'FINISHED') {
      lines.push(reason('ROUTE_MARKED', { text: describeReq(leaf) }));
    }
  }
  if (method.runes === true) lines.push(reason('ROUTE_RUNES'));
  return lines;
}

// method: a MethodRef. → MethodView { id, name, kind, code, status, connector, lines, missing,
// unlocks }, with `check` kept for the way's reasons.
function methodView(method, ctx, key) {
  const shown = { id: method.id, name: method.name, kind: method.kind, code: method.code ?? null, connector: method.connector === true };
  if (method.check !== 'ok') return { ...shown, status: 'notChecked', lines: [], missing: [], unlocks: [], check: method.check };

  const req = placed(method.req, method, key);
  const { status, missing } = evaluateReq(req, ctx);
  const unlocks = unlocksOf(req, ctx).filter((unlock) => unlock.have === true || status === 'unknown');
  if (status === 'met') return { ...shown, status, lines: openLines(req, method, ctx), missing: [], unlocks, check: 'ok' };

  // Copies of the item were found that cannot teleport yet (D9).
  const uncharged = listOf(method.uncharged).some((id) => countOf(ctx, id) > 0);
  const lines = partsOf(req).filter((part) => evaluateReq(part, ctx).status !== 'met').map((part) => (
    uncharged && part.t === 'item'
      ? reason('VARIANT_UNCHARGED', { item: describeReq(part), version: 'uncharged' })
      : reqReason(part, ctx).reason
  ));
  return { ...shown, status, lines, missing, unlocks, check: 'ok' };
}

// A step's answer, over its methods that are no connector: met when one is, unmet when all are,
// else unknown when one is, else not checked; null for a step of connectors only, which asks
// nothing.
function stepStatus(methods) {
  const real = methods.filter((method) => !method.connector);
  if (real.length === 0) return null;
  if (real.some((method) => method.status === 'met')) return 'met';
  if (real.every((method) => method.status === 'unmet')) return 'unmet';
  if (real.some((method) => method.status === 'unknown')) return 'unknown';
  return 'notChecked';
}

// Why a way is not checked: the first cause in the order of D6.
// ROUTE_NOT_CHECKED is the last: a way that names no method.
function notCheckedReason({ unread, steps, statuses, onlyConnectors, hasCondition }) {
  if (unread) return reason('ROUTE_CONDITION_NOT_READ');
  const open = steps.filter((_step, i) => statuses[i] === 'notChecked').flatMap((step) => step.methods);
  const notValidated = open.find((method) => method.check === 'notValidated');
  if (notValidated) return reason('ROUTE_NOT_VALIDATED', { method: notValidated.name });
  const noDestination = open.find((method) => method.check === 'noDestination');
  if (noDestination) return reason('ROUTE_NO_DESTINATION', { method: noDestination.name });
  if (onlyConnectors && !hasCondition) {
    const names = [...new Set(steps.flatMap((step) => step.methods).map((method) => method.name))];
    return reason('ROUTE_ONLY_CONNECTORS', { methods: names });
  }
  return reason('ROUTE_NOT_CHECKED');
}

const withoutCheck = ({ check: _check, ...method }) => method;

// way: a way of a Route. → WayView { index, heading, status, text, condition, reasons, steps }.
function wayView(way, ctx, key) {
  const steps = listOf(way.steps).map((step) => ({ methods: listOf(step.methods).map((method) => methodView(method, ctx, key)) }));
  const statuses = steps.map((step) => stepStatus(step.methods));
  const real = statuses.filter((status) => status !== null);
  const named = steps.some((step) => step.methods.length > 0);
  const onlyConnectors = named && real.length === 0;
  const unread = way.condition === 'unread';
  const condition = isObject(way.condition) ? reqReason(way.condition, ctx) : null;
  const hasCondition = condition !== null;

  let status = 'met';
  if (real.includes('unmet') || condition?.status === 'unmet') status = 'unmet';
  else if (unread || real.includes('notChecked') || !named || (onlyConnectors && !hasCondition)) status = 'notChecked';
  else if (real.includes('unknown') || condition?.status === 'unknown') status = 'unknown';

  return {
    index: way.index,
    heading: way.heading ?? null,
    status,
    text: wiki(way.text),
    condition: condition !== null && condition.status !== 'met' ? condition.reason : null,
    reasons: status === 'notChecked' ? [notCheckedReason({ unread, steps, statuses, onlyConnectors, hasCondition })] : [],
    steps: steps.map((step) => ({ methods: step.methods.map(withoutCheck) })),
    named,
  };
}

const shownWay = ({ named: _named, ...way }) => way;

// Why a route suggests no way: GearScape reads none on its page (ROUTE_NOT_READ); every way it
// reads is not checked, so the gap is GearScape's own (ROUTE_NONE_CHECKED); else no way is known
// to be open to the account (ROUTE_NONE_OPEN).
function noneReason(route, ways) {
  if (ways.length === 0 && isText(route?.source?.page)) return reason('ROUTE_NOT_READ', { page: route.source.page });
  if (ways.length > 0 && ways.every((way) => way.status === 'notChecked')) return reason('ROUTE_NONE_CHECKED');
  return reason('ROUTE_NONE_OPEN');
}

// route: what resolveRoute() answered. reqCtx: the context of evaluateReq (reqContext() of
// setup/context.js). options.placeKey: the key of the place the route leads to, under which the
// house's portals and location are kept (D12).
// → RouteView { source, intro, notes, suggested, suggestReason, others, locked, lockedReason, empty: null }
//   suggested: the first way in the wiki's order that is met and names a method (D5), with
//   ROUTE_SUGGESTED; without one ROUTE_NONE_OPEN, or (review of 2026-10-15) ROUTE_NONE_CHECKED
//   where every way is not checked and ROUTE_NOT_READ where the section holds no way GearScape
//   reads. others: the other met, the unknown and the not checked ways; locked: the unmet ones,
//   with ROUTE_LOCKED; every list in the wiki's order.
export function evaluateRoute(route, reqCtx, { placeKey = null } = {}) {
  const ways = listOf(route?.ways).filter(isObject).map((way) => wayView(way, reqCtx, placeKey));
  const at = ways.findIndex((way) => way.status === 'met' && way.named);
  const suggested = at < 0 ? null : ways[at];
  const locked = ways.filter((way) => way.status === 'unmet');
  return {
    source: route?.source ?? null,
    intro: wiki(route?.intro),
    notes: listOf(route?.notes).map(wiki).filter((note) => note !== null),
    suggested: suggested === null ? null : shownWay(suggested),
    suggestReason: suggested === null ? noneReason(route, ways) : reason('ROUTE_SUGGESTED', { before: at }),
    others: ways.filter((way) => way !== suggested && way.status !== 'unmet').map(shownWay),
    locked: locked.map(shownWay),
    lockedReason: locked.length > 0 ? reason('ROUTE_LOCKED', { n: locked.length }) : null,
    empty: null,
  };
}

// code: ROUTE_NO_SECTION, ROUTE_PAGE_NOT_HELD or ROUTE_NO_PAGE with its parameters.
// → the RouteView of a place whose route says only why there is none.
export function emptyRoute(code, params) {
  return { source: null, intro: null, notes: [], suggested: null, suggestReason: null, others: [], locked: [], lockedReason: null, empty: reason(code, params) };
}
