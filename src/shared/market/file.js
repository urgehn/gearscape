// What GearScape concludes of where a character plays and whose save a file shows, and what the player said of it: the
// content of market/<account>.json. It all stands in this one file, since the version before drops a field it does not know
// from the other files of an account. Pure: no clock is read and no id is made here, and a file is never changed in place.
//
//   { periods: [{ id, market: 'main' | 'hardcore' | null, life, from: { after, by }, to: { after, by } | null,
//                 basis: 'seen' | 'history' | 'player', last, watchedAt }],
//     events:  [{ id, kind: 'left-hardcore' | 'doubt' | 'correction' | 'said-moved' | 'undo', span: { after, by } | null,
//                 undone, was: { periods, lostAt, asked } | null }],
//     records: { [record id]: { period?, leftOut?, about: { side, itemId, price, total, at } } },
//     cuts: [[rest id, first id], ...],
//     save: { xp, day, skills, other, otherDay } | null, isSaveSeen, guess: { before: save } | null,
//     names: { [name]: { last, word, apart, joined? } }, claimed: { name, at, before, guess? } | null,
//     strangeAt, asked: { at, answer: 'main' | 'hardcore' | 'unsure', doubt } | null,
//     lostAt, judgedAt, heard: { table, at } | null, clockOff: [{ after, by }, ...] }
//
// periods: where the character played, in their order. Only the last one can be without an end, and that is the present one.
//   A time is a span: `after` the last sight of the old, `by` the first sight of the new, and `after: null` is the open past.
//   `after` is never later than `by`: where the clock was set back in between, the earlier of the two stands first all the same.
//   market: null while the player has to say. life: counts the lives of a Hardcore character, from 1. last: the last proof of
//   the market. watchedAt: when GearScape had watched the exchange for ten minutes in this period. Both null while there is none.
// events: what changed the periods. was: the periods, lostAt and asked as they were before it, so that taking it back needs
//   no reckoning; null where there is nothing to take back. The first event of a file keeps them in any case (settle.js).
// records: only what the player said of one record. period: the id of the period it is of, null for "not known". leftOut:
//   since when it is left out. Each is there only where it was said. about: what the record was, by which it is found again
//   when its id is gone. side, price, total and at are null for a record that has none of its own.
// cuts: two records of the book that are one offer, which a change of market cut in two. The pair is written down when the
//   cut is made, since the records alone do not prove one (portfolio/cuts.js). Both are ids of records.
// save, isSaveSeen: what the account was like, as portfolio/save.js has it. Not seen while it comes from older files and
//   nothing has confirmed it.
// guess: there while the save is one that was taken since nothing spoke against it, and nothing proved it. before: the save
//   that was remembered until then, null for none. It is what the account is held against once something can tell.
// names: for each name of the account, written as normaliseRsn() writes it: when the account last wrote that name's file,
//   when the player said that the file is this account's, whether it was found to be another player than the account of that
//   name (apart). joined: true is there only where the two were found to be one. What proved it is gone once they are, and
//   more can still lie under the name then.
// claimed: the last "This is my own save", and the save that was remembered before it. guess is there only where nothing had
//   proved that one.
// strangeAt: the newest thing seen of another save, 0 for nothing. asked: the last answer, and the doubt it was given in.
// lostAt: when it was found that a damaged file had lost where the character played. What is older is not known then.
// judgedAt: the time of the newest snapshot that was judged for the market. heard: which table of the hiscores gave what is
//   stored, and when.
// clockOff: the spans of time, as the computer's own clock gave it, in which that clock was known to be wrong. A record that
//   touches one can be of another time than it says. Both ends are times.
// Times are Unix milliseconds.

import { normaliseRsn } from '../account.js';
import { dayOf, isDay } from '../portfolio/days.js';
import { MARKETS } from './markets.js';

export const MARKET_VERSION = 1;

// The markets a period can be known to be of.
const KNOWN = MARKETS.filter((market) => market !== 'unknown');
const BASES = ['seen', 'history', 'player'];
const KINDS = ['left-hardcore', 'doubt', 'correction', 'said-moved', 'undo'];
const ANSWERS = [...KNOWN, 'unsure'];
const DOUBTS = [null, 'moved', 'said-main', 'said-hardcore'];
const SIDES = ['buy', 'sell'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = (value) => typeof value === 'string' && value !== '';
// As in the book of the gear (portfolio/book.js): a time can be shown as a day.
const isTime = (value) => Number.isSafeInteger(value) && value >= 0 && isDay(dayOf(value));
const isAmount = (value) => Number.isSafeInteger(value) && value >= 0;
const isItemId = (value) => Number.isSafeInteger(value) && value > 0;
const isLife = (value) => Number.isSafeInteger(value) && value >= 1;
const isXp = isAmount;
const isSkills = (value) => isObject(value) && Object.values(value).every(isXp);
const isName = (value) => isId(value) && normaliseRsn(value) === value;
// Every object answers to this name, with something that is no word of the player.
const isRecordId = (value) => isId(value) && value !== '__proto__';
const isListOrNone = (value) => (value ?? null) === null || Array.isArray(value);

// The whole shape of a file, with nothing in it: every reader can rely on each field being there.
export function emptyMarket() {
  return {
    periods: [], events: [], records: {}, cuts: [], save: null, isSaveSeen: false, guess: null, names: {}, claimed: null,
    strangeAt: 0, asked: null, lostAt: null, judgedAt: null, heard: null, clockOff: [],
  };
}

// Whether a parsed file has the outer form of a market file: its lists and its tables. A file without a word of cuts or of a
// wrong clock says that there was none, but one that has something else there is damaged like any other. What stands in the
// lists and tables is for cleanMarket() to say.
export const isWholeMarket = (raw) =>
  isObject(raw) && Array.isArray(raw.periods) && Array.isArray(raw.events) && isObject(raw.records) && isObject(raw.names)
  && isListOrNone(raw.cuts) && isListOrNone(raw.clockOff);

// --- where a character plays ----------------------------------------------------------------------

// → 'main', 'hardcore' or 'unknown', never anything else: the market of the present period, where that is known. A file
// without a period, with one that has ended, or with anything this version cannot read says nothing, and nothing is never
// the main game.
export function marketNow(file) {
  const present = Array.isArray(file?.periods) ? file.periods.at(-1) : null;
  return present?.to === null && KNOWN.includes(present.market) ? present.market : 'unknown';
}

// The widest time a period can hold: from the last sight of what was before it to the first sight of what came after.
const startOf = (period) => period.from.after ?? -Infinity;
const endOf = (period) => (period.to === null ? Infinity : period.to.by);
const isHolding = (period, from, until) => startOf(period) <= from && endOf(period) >= until;

// The pieces of time in which none of these periods begins or ends: [[from, until], ...]. more: moments that cut them too.
function piecesOf(periods, ...more) {
  const moments = [...new Set([...periods.flatMap((period) => [startOf(period), endOf(period)]), ...more])]
    .sort((one, other) => (one < other ? -1 : 1));
  return moments.slice(1).map((until, index) => [moments[index], until]);
}

// What a file says of the time between two moments that none of its periods begins or ends in: the markets of every period
// that can hold it. Between the last sight of one market and the first of the next those are two. null where it says nothing
// of that time, or leaves it to the player.
function saidOf(file, from, until) {
  const holding = file.periods.filter((period) => isHolding(period, from, until));
  if (holding.length === 0 || holding.some(({ market }) => !KNOWN.includes(market))) return null;
  return holding.map(({ market }) => market);
}

// Whether two files cannot be of one character: at some time both say where it played, and no market is in both answers.
// The time before a first period that does not reach into the open past is covered by nothing, as after a lost file.
export function contradicts(a, b) {
  return piecesOf([...a.periods, ...b.periods]).some(([from, until]) => {
    const [one, other] = [saidOf(a, from, until), saidOf(b, from, until)];
    return one !== null && other !== null && !one.some((market) => other.includes(market));
  });
}

// Whether `own` says a market of a time that the file of `other` lost. Joined, the two would say it of all that is kept
// under both, though the lost file can have said another one. While that was whole, contradicts() would have kept the two
// apart. So they stay two until that time is known again. This proves nothing about whose files they are.
// It is asked this way round alone: what `own` lost stays unknown when the two are joined (joinMarkets).
export function hidesLoss(own, other) {
  if (other.lostAt === null || !hasSettled(own)) return false;
  // An answer that was taken back leaves no period. The next one begins in the open past, or where `own` was lost itself.
  if (own.periods.length === 0) return own.lostAt === null || own.lostAt < other.lostAt;
  return piecesOf([...own.periods, ...other.periods], other.lostAt).some(([from, until]) => {
    const isLost = until <= other.lostAt && !other.periods.some((period) => isHolding(period, from, until));
    return isLost && saidOf(own, from, until) !== null;
  });
}

// --- two files of one account ---------------------------------------------------------------------

// The object with these fields, the object itself where it has them already.
export const withFields = (object, fields) =>
  (Object.keys(fields).every((key) => object[key] === fields[key]) ? object : { ...object, ...fields });

// The later of two times, of which either may be missing.
const laterOf = (a, b) => (a === null || (b !== null && b > a) ? b : a);
// The later of two that say when they were, the first where both are as late.
const laterBy = (own, other) => (own === null || (other !== null && other.at > own.at) ? other : own);

const hasSettled = ({ periods, events }) => periods.length > 0 || events.length > 0;

function joinNames(own, other) {
  let joined = own;
  for (const [name, said] of Object.entries(other)) {
    if (!Object.hasOwn(own, name)) {
      joined = { ...joined, [name]: said };
      continue;
    }
    const known = own[name];
    const both = withFields(known, {
      last: laterOf(known.last, said.last), word: laterOf(known.word, said.word), apart: known.apart || said.apart,
      ...((known.joined || said.joined) && { joined: true }),
    });
    if (both !== known) joined = { ...joined, [name]: both };
  }
  return joined;
}

// What the player said of a record, each part only where it was said.
const wordOf = ({ period, leftOut }, about) =>
  ({ ...(period !== undefined && { period }), ...(leftOut !== undefined && { leftOut }), about });

// Of which market a record is and that it is left out are two words of the player. Of each the one of `own` stands, and where
// it has none, that of `other` does.
function joinRecords(own, other) {
  let joined = own;
  for (const [id, said] of Object.entries(other)) {
    if (!Object.hasOwn(own, id)) {
      joined = { ...joined, [id]: said };
      continue;
    }
    const known = own[id];
    const period = known.period === undefined ? said.period : known.period;
    const leftOut = known.leftOut === undefined ? said.leftOut : known.leftOut;
    if (period !== known.period || leftOut !== known.leftOut) joined = { ...joined, [id]: wordOf({ period, leftOut }, known.about) };
  }
  return joined;
}

// The pairs of both, each once.
function joinPairs(own, other) {
  let joined = own;
  for (const pair of other) {
    if (!joined.some(([rest, first]) => rest === pair[0] && first === pair[1])) joined = [...joined, pair];
  }
  return joined;
}

// In the order of their time, and those that touch or overlap as one.
function joinSpans(own, other) {
  if (other.every((span) => own.some(({ after, by }) => after <= span.after && by >= span.by))) return own;
  const joined = [];
  for (const span of [...own, ...other].sort((a, b) => a.after - b.after)) {
    const last = joined.at(-1);
    if (last === undefined || span.after > last.by) joined.push(span);
    else if (span.by > last.by) joined[joined.length - 1] = { after: last.after, by: span.by };
  }
  return joined;
}

// Whether the clock was wrong at that time, or at any time of a span.
export const isClockOff = ({ clockOff }, from, until = from) => (clockOff ?? []).some(({ after, by }) => from <= by && until >= after);

// pairs: [[rest id, first id], ...], the two records of each offer that a change of market cut in two.
export function noteCuts(file, pairs) {
  const cuts = joinPairs(file.cuts, pairs);
  return cuts === file.cuts ? file : { ...file, cuts };
}

// span: { after, by }, by the clock of the computer, in which that clock was known to be wrong.
export function noteClockOff(file, span) {
  const clockOff = joinSpans(file.clockOff, [span]);
  return clockOff === file.clockOff ? file : { ...file, clockOff };
}

// The save with more experience, seen or not and guessed or not as that one was. With as much in both, the one of the account stands.
function moreExperienced(own, other) {
  const isOther = other.save !== null && (own.save === null || other.save.xp > own.save.xp);
  const { save, isSaveSeen, guess } = isOther ? other : own;
  return { save, isSaveSeen, guess };
}

// An account that was known by its name first has a file under that name and one under its number. → both as one: `own`
// itself where `other` adds nothing, and safe to do twice, since a crash can come before the file under the name is gone.
// It is not to be called for two that contradict each other (contradicts), nor where a loss would be hidden (hidesLoss).
//
// Periods, events, the last answer and a lost past belong together: an event holds the other three as they were before it.
// So they are never mixed. What `own` has settled stands as it is, and where it has settled nothing, what `other` settled
// is taken whole. An answer goes with the periods it settled: a sight is held against the time of that answer (settle.js).
// But where the file of `own` was lost, that can have said another market than `other` does, which gives its own for all the
// past. Then nothing is taken of it, and the market stays unknown until it is seen or said again.
// Of everything else each takes what the other knows more: the later word, the later time, the larger save.
export function joinMarkets(own, other) {
  const isSettled = hasSettled(own);
  const isOtherSettled = hasSettled(other);
  const settled = !isSettled && own.lostAt === null && isOtherSettled ? other : own;
  return withFields(own, {
    periods: settled.periods,
    events: settled.events,
    records: joinRecords(own.records, other.records),
    cuts: joinPairs(own.cuts, other.cuts),
    ...moreExperienced(own, other),
    names: joinNames(own.names, other.names),
    claimed: laterBy(own.claimed, other.claimed),
    strangeAt: Math.max(own.strangeAt, other.strangeAt),
    asked: isSettled || isOtherSettled ? settled.asked : laterBy(own.asked, other.asked),
    // What either file lost is not known to the two together. The periods `own` has settled say themselves what they cover.
    lostAt: isSettled ? own.lostAt : laterOf(own.lostAt, other.lostAt),
    judgedAt: laterOf(own.judgedAt, other.judgedAt),
    heard: laterBy(own.heard, other.heard),
    clockOff: joinSpans(own.clockOff, other.clockOff),
  });
}

// Whether two memories of experience, { xp, skills }, can be of one character at two times. Experience never falls: so each
// skill of the one has at least what the other has, the same way round for all of them, and for the total too.
// → null where nobody can tell: one of them has no experience, or no skill is named by both. Skills only one of them names
// are not compared: read as none, they would part two that are one.
export function oneCharacter(a, b) {
  const [first, second] = [a?.skills ?? null, b?.skills ?? null];
  if (first === null || second === null) return null;
  const pairs = Object.keys(first).filter((name) => Object.hasOwn(second, name)).map((name) => [first[name], second[name]]);
  if (pairs.length === 0) return null;
  if (isXp(a.xp) && isXp(b.xp)) pairs.push([a.xp, b.xp]);
  return !(pairs.some(([one, other]) => one > other) && pairs.some(([one, other]) => one < other));
}

// --- reading what a file holds --------------------------------------------------------------------

// A part that may be missing: null where it is, undefined where it is there and is not what it has to be.
function maybe(value, isGood) {
  if ((value ?? null) === null) return null;
  return isGood(value) ? value : undefined;
}

// → { after, by }, undefined for what is no span. One that ends before it begins is none: it leaves out the time between the
// two, and a record of that time would seem to be of one period for certain.
function spanOf(raw) {
  if (!isObject(raw) || !isTime(raw.by) || !(raw.after === null || (isTime(raw.after) && raw.after <= raw.by))) return undefined;
  return { after: raw.after, by: raw.by };
}

// isLast: whether it is the last period that was written. Only that one can be the present one: a period without an end
// before it is damaged, and would say for good what it said if the one after it were lost.
function cleanPeriod(raw, isLast) {
  if (!isObject(raw) || !isId(raw.id)) return null;
  const { id, market, life, basis } = raw;
  const [from, to] = [spanOf(raw.from), raw.to === null ? null : spanOf(raw.to)];
  if (!(market === null || KNOWN.includes(market)) || !isLife(life) || !BASES.includes(basis)) return null;
  if (from === undefined || to === undefined || (to === null && !isLast)) return null;
  // The small print of a period is lost alone: without it less is proved, never more.
  return { id, market, life, from, to, basis, last: maybe(raw.last, isTime) ?? null, watchedAt: maybe(raw.watchedAt, isTime) ?? null };
}

// → { periods, dropped }, of two periods with one id the first.
function cleanPeriods(list) {
  const periods = [];
  const seen = new Set();
  list.forEach((raw, index) => {
    const period = cleanPeriod(raw, index === list.length - 1);
    if (period === null || seen.has(period.id)) return;
    seen.add(period.id);
    periods.push(period);
  });
  return { periods, dropped: list.length - periods.length };
}

function cleanAsked(raw) {
  if (!isObject(raw) || !isTime(raw.at) || !ANSWERS.includes(raw.answer)) return undefined;
  const doubt = raw.doubt ?? null;
  return DOUBTS.includes(doubt) ? { at: raw.at, answer: raw.answer, doubt } : undefined;
}

// What was there before an event comes back whole when the event is taken back. → null where any of it is damaged: a part
// of it would be a state that never was.
function cleanWas(raw) {
  if (!isObject(raw) || !Array.isArray(raw.periods)) return null;
  const { periods, dropped } = cleanPeriods(raw.periods);
  const asked = raw.asked === null ? null : cleanAsked(raw.asked);
  if (dropped > 0 || asked === undefined || !(raw.lostAt === null || isTime(raw.lostAt))) return null;
  return { periods, lostAt: raw.lostAt, asked };
}

function cleanEvent(raw) {
  if (!isObject(raw) || !isId(raw.id) || !KINDS.includes(raw.kind) || typeof raw.undone !== 'boolean') return null;
  const span = (raw.span ?? null) === null ? null : spanOf(raw.span);
  if (span === undefined) return null;
  return { id: raw.id, kind: raw.kind, span, undone: raw.undone, was: (raw.was ?? null) === null ? null : cleanWas(raw.was) };
}

function cleanAbout(raw) {
  if (!isObject(raw) || !isItemId(raw.itemId)) return null;
  const [side, price, total, at] = [
    maybe(raw.side, (value) => SIDES.includes(value)), maybe(raw.price, isAmount), maybe(raw.total, isAmount), maybe(raw.at, isTime),
  ];
  return [side, price, total, at].includes(undefined) ? null : { side, itemId: raw.itemId, price, total, at };
}

// A word says of which period a record is, since when it is left out, or both. "Not known" is a word about the period too,
// so `period: null` is kept, while a record is left out from a moment on or not at all.
function cleanWord(raw) {
  const about = isObject(raw) ? cleanAbout(raw.about) : null;
  if (about === null) return null;
  const said = {};
  if (raw.period !== undefined) {
    if (!(raw.period === null || isId(raw.period))) return null;
    said.period = raw.period;
  }
  if ((raw.leftOut ?? null) !== null) {
    if (!isTime(raw.leftOut)) return null;
    said.leftOut = raw.leftOut;
  }
  return { ...said, about };
}

// → [id of the rest, id of the first], undefined for what is no pair of two records.
function cleanCut(raw) {
  if (!Array.isArray(raw) || raw.length !== 2 || !raw.every(isRecordId) || raw[0] === raw[1]) return undefined;
  return [raw[0], raw[1]];
}

// Both ends of a time in which the clock was wrong are known. → undefined for anything else.
function cleanClockOff(raw) {
  const span = spanOf(raw);
  return span?.after === null ? undefined : span;
}

// As cleanUse() reads it (portfolio/use.js). → { save, dropped }.
function cleanSave(raw) {
  if ((raw ?? null) === null) return { save: null, dropped: 0 };
  const isSound = isObject(raw) && isXp(raw.xp) && isDay(raw.day) && (raw.other === null || (isXp(raw.other) && isDay(raw.otherDay)));
  if (!isSound) return { save: null, dropped: 1 };
  // Without its skills the save is still known by its total.
  const skills = isSkills(raw.skills) ? raw.skills : null;
  const save = { xp: raw.xp, day: raw.day, skills, other: raw.other, otherDay: raw.other === null ? null : raw.otherDay };
  return { save, dropped: skills === null && (raw.skills ?? null) !== null ? 1 : 0 };
}

function cleanName(raw) {
  if (!isObject(raw)) return null;
  const [last, word, apart, joined] = [maybe(raw.last, isTime), maybe(raw.word, isTime), raw.apart ?? false, raw.joined ?? false];
  const isSound = last !== undefined && word !== undefined && typeof apart === 'boolean' && typeof joined === 'boolean';
  return isSound ? { last, word, apart, ...(joined && { joined }) } : null;
}

// The save from before comes back whole when the word is taken back, as with an event.
function cleanClaimed(raw) {
  if (!isObject(raw) || !isId(raw.name) || !isTime(raw.at)) return undefined;
  const { save, dropped } = cleanSave(raw.before);
  const guess = maybe(raw.guess, isGuess);
  if (dropped > 0 || guess === undefined) return undefined;
  return { name: raw.name, at: raw.at, before: save, ...(guess !== null && { guess: cleanGuess(guess) }) };
}

function cleanGuess(raw) {
  if (!isObject(raw)) return undefined;
  const { save, dropped } = cleanSave(raw.before);
  return dropped > 0 ? undefined : { before: save };
}
const isGuess = (raw) => cleanGuess(raw) !== undefined;

const cleanHeard = (raw) => (isObject(raw) && isId(raw.table) && isTime(raw.at) ? { table: raw.table, at: raw.at } : undefined);
const cleanTime = (raw) => (isTime(raw) ? raw : undefined);

// The well-formed part of whatever a file held → { value, dropped }, `dropped` counting what was not kept. Never throws.
// Of a damaged period nothing is left, so that less is known afterwards: a file that lost its present period has none. It is
// not so with all of it. A cut, a time of a wrong clock or a sight of another save is a doubt, and the doubt is gone with it.
// So whoever reads a file keeps a copy of one of which something was dropped (accountFiles.js).
export function cleanMarket(raw) {
  const held = isObject(raw) ? raw : {};
  const listOf = (value) => (Array.isArray(value) ? value : []);
  const entriesOf = (value) => (isObject(value) ? Object.entries(value) : []);
  let dropped = 0;
  // A part that stands alone: `none` where it is missing, and where it is damaged, which is counted.
  const single = (value, clean, none = null) => {
    if ((value ?? null) === null) return none;
    const cleaned = clean(value);
    if (cleaned === undefined) dropped += 1;
    return cleaned ?? none;
  };
  // The well-formed entries of a table.
  const tableOf = (value, isKey, clean) => {
    const entries = entriesOf(value).map(([key, part]) => [key, isKey(key) ? clean(part) : null]).filter(([, part]) => part !== null);
    dropped += entriesOf(value).length - entries.length;
    return Object.fromEntries(entries);
  };
  // The well-formed entries of a list whose entries have no id.
  const partsOf = (value, clean) => {
    const parts = listOf(value).map(clean).filter((part) => part !== undefined);
    dropped += listOf(value).length - parts.length;
    return parts;
  };

  const { periods, dropped: lostPeriods } = cleanPeriods(listOf(held.periods));
  dropped += lostPeriods;
  const events = [];
  const seen = new Set();
  for (const written of listOf(held.events)) {
    const event = cleanEvent(written);
    if (event === null || seen.has(event.id)) {
      dropped += 1;
      continue;
    }
    // The event is kept without what it cannot give back.
    if (event.was === null && (written.was ?? null) !== null) dropped += 1;
    seen.add(event.id);
    events.push(event);
  }
  const records = tableOf(held.records, isRecordId, cleanWord);
  const { save, dropped: lostOfSave } = cleanSave(held.save);
  dropped += lostOfSave;
  // A save that is not there was confirmed by nothing either.
  const isSaveSeen = single(held.isSaveSeen, (value) => (typeof value === 'boolean' ? value : undefined), false) && save !== null;
  const value = {
    periods,
    events,
    records,
    // A pair that is there twice says no more than one, so nothing is lost with the second.
    cuts: joinPairs([], partsOf(held.cuts, cleanCut)),
    save,
    isSaveSeen,
    guess: single(held.guess, cleanGuess),
    names: tableOf(held.names, isName, cleanName),
    claimed: single(held.claimed, cleanClaimed),
    strangeAt: single(held.strangeAt, cleanTime, 0),
    asked: single(held.asked, cleanAsked),
    lostAt: single(held.lostAt, cleanTime),
    judgedAt: single(held.judgedAt, cleanTime),
    heard: single(held.heard, cleanHeard),
    clockOff: partsOf(held.clockOff, cleanClockOff),
  };
  return { value, dropped };
}
