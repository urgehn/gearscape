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

import { describeReq, evaluateReq, findQuestState, partialMarkId, sameQuest } from '../requirements/evaluate.js';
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
// Brackets alone between two methods: "[[Ghorrock Teleport]] ([[…|tablet]]) ([[…|portal]])", the
// spell or its tablet or a portal (review of 2026-10-15, finding 3).
const BRACKETS = /^[\s()]*\([\s()]*$/;
// Words that offer what follows as another way: "(can also teleport there immediately with …)".
const ALSO = /(?:^|[^a-z0-9])(?:can also|could also|alternatively)(?![a-z0-9])/;
// The words between two methods of a list whose last two are joined by "or": a comma or a
// semicolon with words of any number ("A (…), the B spell, …, or C"; Vorkath's "use A; have B;
// …; or C"; the Catacombs of Kourend's "A with the … function, which teleports the player outside
// the statue of King Rada I, the B spell, …, or using a C"), within one sentence (review of
// 2026-10-15 after Q1, finding 6: a clause of more than eight words chained A to the rest).
// Words that end such a list: the end of a sentence, an "and" (a list of things that are all
// needed: "the glory in their house, and bring runes for Teleport to House"), and a dash that
// opens a description of the method before it ("House portal - There is a house portal in …;").
const LIST_MARK = /[,;]/;
const NO_LIST = /[.!?](?:\s|$)|(?:^|[^a-z0-9])and(?![a-z0-9])|(?:^|\s)[-–—](?:\s|$)/;

// words: the plain words between two methods, lower case. → whether the two are one choice.
export function isChoice(words) {
  const text = String(words ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (CHAIN.test(text)) return false;
  return OR.test(text) || SLASH.test(text) || LIST_COMMA.test(text) || BRACKETS.test(text) || ALSO.test(text);
}

const tidyWords = (words) => String(words ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const isListMark = (words) => {
  const text = tidyWords(words);
  return LIST_MARK.test(text) && !CHAIN.test(text) && !NO_LIST.test(text);
};

// befores: the words before each method of a part, in order (the first one's unused). → for each
// method, whether it is a choice beside the one before it: by isChoice(), or as a member of a list
// whose marks lead, without a chaining word, to an "or" (D3, as built after the review).
function choicesOf(befores) {
  return befores.map((before, k) => {
    if (k === 0) return false;
    if (isChoice(before)) return true;
    if (!isListMark(before)) return false;
    for (let next = k + 1; next < befores.length; next += 1) {
      const words = tidyWords(befores[next]);
      if (CHAIN.test(words)) return false;
      if (OR.test(words)) return true;
      if (!isListMark(words) && !isChoice(words)) return false;
    }
    return false;
  });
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

// A link whose target holds one of these words is like a transport (the list of
// validate-transports): one that no row resolves and that stands in a choice beside a method is
// a method GearScape does not know, so its step is not checked (review of 2026-10-15, finding 3).
const TRANSPORT_LIKE = /(?:^|[^a-z0-9])(?:teleports?|tablets?|rings?|necklaces?|amulets?|fairy|spirit tree|gliders?|charter|minecart|canoes?|boats?|portals?|capes?|obelisks?|levers?|scrolls?|medallions?|talismans?|pendants?|whistles?|boots|legs|cloaks?|lyres?|seed pod|balloons?|carpets?)(?![a-z0-9])/;
const UNKNOWN_PREFIX = 'unknown:';
const titleOf = (target) => {
  const title = target.replace(/_/g, ' ').replace(/#.*$/s, '').replace(/\s+/g, ' ').trim();
  return title.charAt(0).toUpperCase() + title.slice(1);
};
// The method of such a link: not checked, so it never opens its step and never lets it be
// locked; its name is the link's page.
function unknownMethod(ref) {
  const name = titleOf(ref.target);
  return { id: `${UNKNOWN_PREFIX}${name.toLowerCase()}`, name, kind: 'other', req: null, code: null, dest: null, runes: false, uncharged: [], connector: false, perPlace: false, check: 'notValidated' };
}
const isUnknown = (method) => method.id.startsWith(UNKNOWN_PREFIX);

// Where each ref of a list ends in the words of its part, found in order; null for one whose
// words are not found.
function endsOf(refs, words) {
  const text = wordsOf(words);
  let cursor = 0;
  return refs.map((ref) => {
    const shown = wordsOf(ref.kind === 'code' ? ref.code : ref.label || ref.target).replace(/\s+/g, ' ').trim();
    const at = shown === '' ? -1 : text.indexOf(shown, cursor);
    if (at < 0) return null;
    cursor = at + shown.length;
    return cursor;
  });
}

// The place a part names right after a method ("Minigame Teleport to Soul Wars", "Spirit tree
// teleport to Feldip Hills and run east"), as the wiki writes it: after "to" (and an article),
// the name of a place, its words in capitals but for "of", "the", "de" and the like between
// them ("Graveyard of Heroes", "Burgh de Rott"), at most six words. null where no "to" follows
// the method, or no such name ("north of the Digsite", "the city's upper tier"): the words then
// say no place GearScape can name (review of 2026-10-15 after Q1, finding 4).
const TO_PLACE = /^\s*(?:(?:can\s+|will\s+)?(?:also\s+)?teleports?\s+(?:you\s+|players\s+)?|to\s+(?:teleport|travel|go|get)\s+)?to\s+(?:the\s+)?/i;
const NAME_WORD = /^[A-Z0-9][\p{L}\p{N}'’-]*$/u;
const NAME_LINK = /^(?:of|the|de|du|la|le|en|on|upon|in)$/;
const PLACE_WORDS = 6;
function placeAfter(text, end) {
  if (typeof text !== 'string' || !Number.isInteger(end)) return null;
  const rest = text.slice(end);
  const to = TO_PLACE.exec(rest);
  if (!to) return null;
  // A mark ends the name: "Soul Wars. A dose of …" names Soul Wars.
  const words = rest.slice(to[0].length).split(/[,.;:!?()]/u)[0].trim().split(/\s+/u);
  const name = [];
  for (const word of words) {
    if (NAME_WORD.test(word)) name.push(word);
    else if (name.length > 0 && NAME_LINK.test(word)) name.push(word);
    else break;
  }
  while (name.length > 0 && NAME_LINK.test(name.at(-1))) name.pop();
  return name.length === 0 || name.length > PLACE_WORDS ? null : name.join(' ');
}

// part: a Part of a parsed way. → { steps: [[MethodRef]], links: [{ phrase, target }] }: the
// steps of D3 that the part's methods make, and the link targets in it that named a method. A
// part the wiki says makes the way more effective (`optional`, sections.js) adds no step. A
// method that names none of its row's destinations carries `named`, the place the part names
// after it, or null.
function partSteps(part, tindex, known) {
  const { refs, joins } = withNamedAgain(part, known);
  const links = refs.filter((ref) => ref.kind === 'link').map((ref) => ref.target);
  // The part's words as the wiki writes them, where they line up with its lower-case words.
  const shown = typeof part.text === 'string' && part.text.length === String(part.words ?? '').length ? part.text : part.words;
  const ends = endsOf(refs, part.words);
  const items = refs.map((ref, i) => {
    const found = resolveRef(tindex, ref, { words: part.words, links });
    const method = found?.check === 'noDestination' ? { ...found, named: placeAfter(shown, ends[i]) } : found;
    const unknown = method === null && ref.kind === 'link' && ref.again !== true && TRANSPORT_LIKE.test(titleOf(ref.target).toLowerCase()) ? unknownMethod(ref) : null;
    return { ref, method, unknown };
  });

  // The methods in order, each with the words between it and the method before it; a link like
  // a transport that no row resolves stands among them, to be kept only inside a choice.
  const methods = [];
  let between = [];
  items.forEach(({ ref, method, unknown }, i) => {
    if (i > 0) between.push(joins[i - 1] ?? '');
    if (method === null && unknown === null) {
      between.push(ref.kind === 'link' ? wordsOf(ref.label || ref.target) : '');
      return;
    }
    methods.push({ method: method ?? unknown, before: between.join(' ') });
    between = [];
  });
  const choices = choicesOf(methods.map(({ before }) => before));

  let steps = [];
  methods.forEach(({ method, before }, k) => {
    const step = steps.at(-1);
    const last = step?.at(-1);
    // A fairy ring link next to a code of the ring is the code's one method.
    if (last && !CHAIN.test(before) && ((isRingLink(last) && isRingCode(method)) || (isRingCode(last) && isRingLink(method)))) {
      if (isRingCode(method)) step[step.length - 1] = method;
      return;
    }
    if (step && choices[k]) {
      if (!step.some((each) => sameMethod(each, method))) step.push(method);
    } else {
      steps.push([method]);
    }
  });
  // A method GearScape does not know counts only beside one it knows.
  steps = steps.filter((step) => !step.every(isUnknown));
  if (part.optional === true) steps = [];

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
// Whether a way of the section is none (review of 2026-10-15, findings 2 and 10): words that
// open a list and name no method ("Alternate forms of transport include:"), or a bullet the
// table names as no way of its page (Zulrah's restoring between kills). Their words are notes.
const LIST_OPENING = /:\s*$/;
const isNoWay = ({ way, steps }, tindex, page) => (steps.length === 0 && LIST_OPENING.test(String(way.text ?? '')))
  || tindex?.isNotWay?.(page, way.text) === true;

// --- What a way's words require (review of 2026-10-15 after Q1, finding 3) -----------------------

// Every leaf of a requirement, in order.
const leavesOfReq = (req) => (!isObject(req) ? [] : req.t === 'all' || req.t === 'any' ? listOf(req.of).flatMap(leavesOfReq) : [req]);
const DIARY_ORDER = ['easy', 'medium', 'hard', 'elite'];
const areaOf = (area) => String(area ?? '').toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ').trim();
// Whether a leaf `have` that something already asks for asks for `leaf` as well.
function covers(have, leaf) {
  if (!isObject(have) || have.t !== leaf.t) return false;
  switch (leaf.t) {
    case 'skill': return have.skill === leaf.skill && have.level >= leaf.level;
    case 'combat': return have.level >= leaf.level;
    case 'quest': return sameQuest(have.quest, leaf.quest);
    case 'diary': return areaOf(have.area) === areaOf(leaf.area) && DIARY_ORDER.indexOf(have.tier) >= DIARY_ORDER.indexOf(leaf.tier);
    case 'ca': return String(have.tier).toLowerCase() === String(leaf.tier).toLowerCase();
    default: return false;
  }
}

// way: a ParsedWay, with `requires` (sections.js requiresOf). steps: its steps of MethodRefs.
// access: what the section's opening words say entering the place takes, or null.
// → { applied: [Req], unread: boolean }. A requirement the way's words name that its methods, its
// condition or the place's access already ask for says nothing new. Of a way that names one method
// (no connector, no method GearScape does not know), a level, a quest or a tier of a diary the
// words require outside a sentence that offers a choice is a condition of the way (Scabarites'
// "AKP … It requires 62 Agility to cross the river shortcut"). Any other "requir…" of its words
// is not read, and `unread` says so (the suggestion then says so too).
function requiresRead(way, steps, access) {
  const methods = [];
  for (const method of steps.flatMap((step) => step.methods)) {
    if (!methods.some((each) => sameMethod(each, method))) methods.push(method);
  }
  const real = methods.filter((method) => !method.connector && !isUnknown(method));
  const pool = [...methods.flatMap((method) => leavesOfReq(method.req)), ...leavesOfReq(isObject(way.condition) ? way.condition : null), ...leavesOfReq(isObject(access?.req) ? access.req : null)];
  const applied = [];
  let unread = false;
  for (const clause of listOf(way.requires).filter(isObject)) {
    if (!Array.isArray(clause.leaves)) {
      unread = true;
      continue;
    }
    for (const { req, bare } of clause.leaves) {
      if ([...pool, ...applied].some((have) => covers(have, req))) continue;
      if (real.length === 1 && clause.choice !== true && bare !== true && ['skill', 'quest', 'diary'].includes(req.t)) applied.push(req);
      else unread = true;
    }
  }
  return { applied, unread };
}

export function resolveRoute(parsed, tindex, source = null) {
  const known = new Map();
  const read = (way) => ({ way, steps: stepsOfWay(way, tindex, known) });
  const lead = listOf(parsed?.lead).filter(isObject).map(read);
  const bullets = listOf(parsed?.ways).filter(isObject).map(read);
  const first = lead.findIndex(({ steps }) => steps.length > 0);
  const intro = (first < 0 ? lead : lead.slice(0, first)).map(({ way }) => way.text).filter(isText);
  const candidates = [...(first < 0 ? [] : lead.slice(first)), ...bullets];
  const noWays = candidates.filter((each) => isNoWay(each, tindex, source?.page));
  const access = isObject(parsed?.access) ? { req: parsed.access.req ?? 'unread', text: isText(parsed.access.text) ? parsed.access.text : null } : null;
  const ways = candidates.filter((each) => !noWays.includes(each)).map(({ way, steps }, index) => ({
    index,
    heading: isText(way.heading) ? way.heading : null,
    text: typeof way.text === 'string' ? way.text : '',
    condition: way.condition ?? null,
    steps,
    ...requiresRead(way, steps, access),
  }));
  return {
    source: isObject(source) ? { page: source.page ?? null, section: source.section ?? null, checkedAt: source.checkedAt ?? null } : null,
    intro: intro.length > 0 ? intro.join(' ') : null,
    notes: [...listOf(parsed?.notes), ...noWays.map(({ way }) => way.text)].filter(isText),
    access,
    ways,
  };
}

// --- Held against an account (D5, D6) ----------------------------------------------------------

const wiki = (text) => (isText(text) ? reason('ROUTE_WIKI', { text }) : null);
// The parts of a requirement a line is said for: an `all` is opened down to what is no `all`, so
// a code's requirement, all of [the ring's, the code's own], says the parts of the ring the
// account lacks and not the whole ring (review of 2026-10-15 after Q1, finding 2).
const partsOf = (req) => (req?.t === 'all' ? listOf(req.of).flatMap(partsOf) : req === null || req === undefined ? [] : [req]);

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
  if (method.check !== 'ok') {
    return { ...shown, status: 'notChecked', lines: [], missing: [], unlocks: [], check: method.check, named: method.named ?? null, link: method.link ?? null };
  }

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
// nothing. Inside a choice a connector that is not checked counts as not checked (review of
// 2026-10-15, finding 3): it may be the way, so the step is not known to be closed.
function stepStatus(methods) {
  const choice = methods.length > 1;
  const real = methods.filter((method) => !method.connector || (choice && method.check !== 'ok'));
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
  // Review of 2026-10-15 after Q1, finding 4: a link in another spelling, a place the table does
  // not know as a destination, and a way that names no place are three causes.
  const otherSpelling = open.find((method) => method.check === 'otherSpelling');
  if (otherSpelling) return reason('ROUTE_OTHER_SPELLING', { method: otherSpelling.name, link: otherSpelling.link });
  const noDestination = open.find((method) => method.check === 'noDestination');
  if (noDestination && isText(noDestination.named)) return reason('ROUTE_UNKNOWN_DESTINATION', { method: noDestination.name, place: noDestination.named });
  if (noDestination) return reason('ROUTE_NO_DESTINATION', { method: noDestination.name });
  if (onlyConnectors && !hasCondition) {
    const names = [...new Set(steps.flatMap((step) => step.methods).map((method) => method.name))];
    return reason('ROUTE_ONLY_CONNECTORS', { methods: names });
  }
  return reason('ROUTE_NOT_CHECKED');
}

const withoutCheck = ({ check: _check, named: _named, link: _link, ...method }) => method;

// The condition a way is held to: the one it opens with (D4) and what its words require of it
// (requiresRead), all of them. → { status, reason } | null: the reason says the parts that are not
// met (reqReason, one requirement or all of them in one line).
function conditionOf(way, ctx) {
  const parts = [...(isObject(way.condition) ? [way.condition] : []), ...listOf(way.applied).filter(isObject)];
  if (parts.length === 0) return null;
  const whole = parts.length === 1 ? parts[0] : { t: 'all', of: parts };
  const { status } = evaluateReq(whole, ctx);
  const open = parts.filter((part) => evaluateReq(part, ctx).status !== 'met');
  const said = open.length === 0 ? whole : open.length === 1 ? open[0] : { t: 'all', of: open };
  return { status, reason: reqReason(said, ctx).reason };
}

// way: a way of a Route. → WayView { index, heading, status, text, condition, reasons, steps }.
function wayView(way, ctx, key) {
  const steps = listOf(way.steps).map((step) => ({ methods: listOf(step.methods).map((method) => methodView(method, ctx, key)) }));
  const statuses = steps.map((step) => stepStatus(step.methods));
  const real = statuses.filter((status) => status !== null);
  const named = steps.some((step) => step.methods.length > 0);
  const onlyConnectors = named && real.length === 0;
  const unread = way.condition === 'unread';
  const condition = conditionOf(way, ctx);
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
    unreadWords: way.unread === true,
  };
}

const shownWay = ({ named: _named, unreadWords: _unreadWords, ...way }) => way;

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
    // A suggested way whose words still hold a "requir…" GearScape does not read says so (review
    // of 2026-10-15 after Q1, finding 3): the account can use it as far as GearScape checks it.
    suggestReason: suggested === null ? noneReason(route, ways) : reason('ROUTE_SUGGESTED', { before: at, ...(suggested.unreadWords ? { unread: true } : {}) }),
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
