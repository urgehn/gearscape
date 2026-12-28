// Where a character plays: every rule by which that is concluded, asked, answered and taken back. Nothing outside this file
// writes the periods and the events of a market file (file.js says what is in one). A sign is one sight that proves a market
// (signOf() in worlds.js). An answer is what the player says. Where neither says it, the market is unknown, never main.
//
// What a sign does, by the present period:
//   none                          the first period opens, open to the past, or from the loss on where the file was lost
//   the same market               it is seen, and this is the last proof of it
//   main, seen or by history      a Hardcore sign is refused, since it is of another character. Where this one has so little
//                                 that it can have been started anew, the period becomes a Hardcore one
//   main, said by the player      a Hardcore sign puts it in doubt, and the player is asked
//   Hardcore, seen                a main sign ends the period, and whether the character moved is asked
//   Hardcore, said by the player  a main sign puts it in doubt, and the player is asked
//   not known, may have moved     a Hardcore sign says that it is back, and a new period begins
//   not known for other reasons   nothing, it is for the player to say
// So a character that was once on Hardcore Worlds is never taken for a main again unless its player says so. That goes for a
// file that lost its periods too, as long as an event is left that tells of it.
//
// All that is known of a sight is what the clock of the computer said, and that can have been set back. So no time in here
// proves a market, and none is compared with the opening of Hardcore Worlds. A change has a span and no moment: from the last
// that is known of the old to the first of the new, or the other way round where the clock went back in between. What falls
// into the span can be of either.
//
// Pure: a file is never changed in place, every time and every id is the caller's, and where nothing changed the same file
// comes back.

import { isClockOff } from './file.js';
import { isMarket } from './markets.js';
import { wasHardcore } from './worlds.js';

const isKnown = (market) => market !== 'unknown' && isMarket(market);

// The object with these fields, the object itself where it has them already.
const withFields = (object, fields) =>
  (Object.keys(fields).every((key) => object[key] === fields[key]) ? object : { ...object, ...fields });

// --- periods and events ---------------------------------------------------------------------------

// The present period, null where there is none. A damaged file can have lost it and kept the ones before.
const presentOf = ({ periods }) => (periods.at(-1)?.to === null ? periods.at(-1) : null);

const between = (one, other) => ({ after: Math.min(one, other), by: Math.max(one, other) });

const isSameSpan = (one, other) => one?.after === other.after && one?.by === other.by;

// Where a period that is first seen or said at that time begins. The first one reaches into the open past, but what was
// before a loss is not known. Behind a period that has ended without a word of a loss, only the time itself is known.
function beginningOf({ periods, lostAt }, at) {
  if (lostAt !== null) return between(lostAt, at);
  return periods.length === 0 ? { after: null, by: at } : between(at, at);
}

// The span in which the present period ended, where something else is known at that time. It begins with the last proof of
// the period, else with the answer that chose it, else with its beginning. No period ends before it begins, whatever the
// clock said.
function endOf(file, present, at) {
  const answeredAt = file.asked?.answer === present.market && !isClockOff(file, file.asked.at) ? file.asked.at : null;
  const { after, by } = between(present.last ?? answeredAt ?? present.from.by, at);
  return { after, by: Math.max(by, present.from.by) };
}

function newPeriod(file, { market, from, basis, last }, newId) {
  return { id: newId(), market, life: file.periods.at(-1)?.life ?? 1, from, to: null, basis, last, watchedAt: null };
}

// The periods, where the character is seen in the present market at a time the file gives to another one alone: the player
// named the moment while the clock was wrong, or that sight was there already when they named it, or the clock was set back
// since. From that sight on it can have been either, with what the sight itself shows. What is older stays as it was said.
// The same periods where the two do not touch, since the time between them is known to nobody.
function begunBy({ periods }, at) {
  const [before, present] = periods.slice(-2);
  if (present === undefined || !isSameSpan(before.to, present.from) || at >= present.from.after) return periods;
  const isThere = ({ market, from, to }) => market === present.market && (from.after === null || from.after < at) && at < to.by;
  if (periods.slice(0, -1).some(isThere)) return periods;
  const span = { after: at - 1, by: present.from.by };
  return [...periods.slice(0, -2), { ...before, to: span }, { ...present, from: span }];
}

// The periods one right behind the other, also where a damaged file lost one between two of them: the change from the one to
// the next then lies somewhere in all of that time. No period ends before it begins, whatever the clock said.
function withoutHoles(periods) {
  const whole = [];
  for (const period of periods) {
    const before = whole.at(-1);
    if (before === undefined || isSameSpan(before.to, period.from)) {
      whole.push(period);
      continue;
    }
    const span = { after: Math.min(before.to.after, period.from.after), by: Math.max(before.to.by, period.from.by) };
    const to = period.to === null ? null : { after: period.to.after, by: Math.max(period.to.by, span.by) };
    whole.splice(-1, 1, { ...before, to: span }, { ...period, from: span, to });
  }
  return whole;
}

// The periods with other fields in the present one, and with a new one behind it where it ended.
const withPresent = ({ periods }, fields, ...more) => [...periods.slice(0, -1), { ...periods.at(-1), ...fields }, ...more];

// The events with one more, which keeps what there was before it. That a character left Hardcore Worlds is nothing the player
// said, so there is nothing to take back, and one that goes back and forth would fill its file with copies of its periods. The
// first event of a file keeps them all the same, since it tells when the account was first settled (leftOutAt() in records.js).
function withEvent({ periods, events, lostAt, asked }, { kind, span }, newId) {
  const was = kind === 'left-hardcore' && events.length > 0 ? null : { periods, lostAt, asked };
  return [...events, { id: newId(), kind, span, undone: false, was }];
}

// --- doubts ---------------------------------------------------------------------------------------

// What left the present period without a market: the newest event that was not taken back.
const causeOf = ({ events }) => events.findLast(({ kind, undone }) => !undone && kind !== 'undo');

// Why the player has to say where the character plays:
//   'moved'                       it was seen on Hardcore Worlds, and then in an ordinary world
//   'said-main', 'said-hardcore'  the player said so, and it was then seen in a world of the other market
// null where the market is known, where nothing is known at all, and where the file does not say any more what was in doubt.
export function doubtOf(file) {
  if (presentOf(file)?.market !== null) return null;
  const cause = causeOf(file);
  if (cause?.kind === 'left-hardcore') return 'moved';
  const market = cause?.kind === 'doubt' ? cause.was?.periods.at(-1)?.market : null;
  return isKnown(market) ? `said-${market}` : null;
}

// --- signs ----------------------------------------------------------------------------------------

const isMain = ({ market }) => market === 'main';

// Whether anything in a file that has lost its present period says that the character can have been on Hardcore Worlds. An
// event says so by being there: each is about two markets, or about a past that was lost once already. Of an answer that was
// taken back only what came back with it counts.
function canHaveBeenHardcore({ periods, events }) {
  const isOfMain = ({ kind, undone, was }) => kind === 'undo' || (undone && was !== null && was.periods.every(isMain));
  return !periods.every(isMain) || !events.every(isOfMain);
}

// The present period ends and the next begins, of which only the player can say the market.
function leaving(file, span, periods, newId) {
  const next = newPeriod(file, { market: null, from: span, basis: 'seen', last: null }, newId);
  return { ...file, periods: [...periods, next], events: withEvent(file, { kind: 'left-hardcore', span }, newId) };
}

// at: the time of the sight. sign: the market it proves, 'main' or 'hardcore'. Anything else proves none.
// isNewCharacter: whether the character has so little that it can have been started anew.
// wasThere: whether the snapshot was judged before and lay there when GearScape started. A newer list of worlds must not
//   judge an old evening again, so it changes no period. A main on a Hardcore world is refused all the same.
// → { file, isRefused, change }. isRefused: nothing of the snapshot may be taken. change: null, or what became of the market:
//   'settled', 'left-hardcore' or 'doubt'.
export function settle(file, { at, sign, isNewCharacter, wasThere }, { newId }) {
  const nothing = { file, isRefused: false, change: null };
  const present = presentOf(file);
  if (!isKnown(sign)) return nothing;

  const isOther = present !== null && present.market !== null && sign !== present.market;
  const isSaid = present?.basis === 'player';
  const isMainSeen = isOther && present.market === 'main' && !isSaid;
  if (isMainSeen && (wasThere || !isNewCharacter)) return { ...nothing, isRefused: true };
  if (wasThere) return nothing;

  if (present === null) {
    const from = beginningOf(file, at);
    if (sign === 'main' && canHaveBeenHardcore(file)) {
      return { ...nothing, file: leaving(file, from, file.periods, newId), change: 'left-hardcore' };
    }
    const first = newPeriod(file, { market: sign, from, basis: 'seen', last: at }, newId);
    return { ...nothing, file: { ...file, periods: [...file.periods, first] }, change: 'settled' };
  }

  if (present.market === null) {
    if (sign !== 'hardcore' || doubtOf(file) !== 'moved') return nothing;
    const span = endOf(file, present, at);
    const back = newPeriod(file, { market: sign, from: span, basis: 'seen', last: at }, newId);
    return { ...nothing, file: { ...file, periods: withPresent(file, { to: span }, back) }, change: 'settled' };
  }

  // The player knew of everything until the answer, so nothing from before it speaks for the answer or against it. All that
  // it can say is that the character had come there by then. When an answer was given is not known where the clock was wrong:
  // of one that was ahead, nothing would be newer until that time has come.
  const isAnswer = isSaid && file.asked?.answer === present.market;
  const isOld = isAnswer && at <= file.asked.at && !isClockOff(file, file.asked.at);

  if (!isOther) {
    const periods = begunBy(file, at);
    const begun = periods.at(-1);
    const proved = isOld ? begun : withFields(begun, { basis: 'seen', last: Math.max(begun.last ?? at, at) });
    return proved === present ? nothing : { ...nothing, file: { ...file, periods: withPresent({ periods }, proved) } };
  }
  if (isOld) return nothing;

  const span = endOf(file, present, at);
  if (isSaid) {
    // The same answer once more, in the doubt that this very sign had raised, holds against it. Else the player would be
    // asked again at the next snapshot, without end.
    if (isAnswer && file.asked.doubt === `said-${present.market}`) return nothing;
    const periods = withPresent(file, { market: null, last: null });
    const events = withEvent(file, { kind: 'doubt', span }, newId);
    return { ...nothing, file: { ...file, periods, events }, change: 'doubt' };
  }
  if (isMainSeen) {
    const periods = withPresent(file, { market: sign, basis: 'seen', last: at });
    const events = withEvent(file, { kind: 'correction', span }, newId);
    return { ...nothing, file: { ...file, periods, events }, change: 'settled' };
  }
  return { ...nothing, file: leaving(file, span, withPresent(file, { to: span }), newId), change: 'left-hardcore' };
}

// RuneLite's own history has trades of this character from before Hardcore Worlds opened. Such a character began in the
// main game. It settles only who is not settled, and is to be asked only while the clock is known to be right. A file that
// lost its periods, and where something still tells of Hardcore Worlds, is for the player to settle.
export function settleByHistory(file, { at }, { newId }) {
  if (file.periods.length > 0 || canHaveBeenHardcore(file)) return file;
  const first = newPeriod(file, { market: 'main', from: beginningOf(file, at), basis: 'history', last: null }, newId);
  return { ...file, periods: [first] };
}

// sights: of readNotes() (exchange/notes.js), as the version before wrote them down. They do not say all that it takes to
// prove a market, so one of a Hardcore world only keeps something out: the time until the last of them becomes a Hardcore
// period of its own, and the player is asked about the present one. No sight makes a main, whatever its time says.
// It is to be called once, with the file as the first settling left it: a later call would ask again what was answered. A main
// by RuneLite's history is older than Hardcore Worlds, and nothing in the notes says otherwise.
export function earlierHardcore(file, sights, { newId }) {
  const present = presentOf(file);
  if (file.periods.length !== 1 || present?.market !== 'main' || present.basis === 'history') return file;
  const speaks = ({ world, at, outside, own }) => outside === true && own !== false && wasHardcore(world, at);
  const times = sights.filter(speaks).map(({ at }) => at);
  if (times.length === 0) return file;

  const [first, last] = times.reduce(([least, most], at) => [Math.min(least, at), Math.max(most, at)], [Infinity, -Infinity]);
  const span = between(last, present.from.by);
  const earlier = beginningOf({ ...file, periods: [] }, first);
  const hardcore = { ...newPeriod(file, { market: 'hardcore', from: earlier, basis: 'seen', last }, newId), to: span };
  return {
    ...file,
    periods: [hardcore, { ...present, market: null, from: span, last: null }],
    events: withEvent(file, { kind: 'left-hardcore', span }, newId),
  };
}

// --- answers --------------------------------------------------------------------------------------

// What an answer makes of a file that has a present period → { kind, span, periods, lostAt }, null where it says what the
// file says already, or speaks of a doubt that there is not.
function changeBy(file, { market, when }, { now, newId }) {
  const present = presentOf(file);
  const said = { market, basis: 'player' };
  const moment = between(now, now);
  // A proof goes with the market it is of.
  const corrected = (period) => ({ ...period, ...said, last: period.market === market ? period.last : null });
  const opened = (from) => newPeriod(file, { ...said, from, last: null }, newId);

  if (when === 'always') {
    const [first] = file.periods;
    const whole = withoutHoles(file.periods);
    const isWhole = file.lostAt === null && first.from.after === null;
    const isSo = isWhole && whole.every((period, index) => period === file.periods[index] && period.market === market);
    if (isSo) return null;
    const periods = whole.map(corrected);
    periods[0].from = { after: null, by: first.from.by };
    return { kind: 'correction', span: moment, periods, lostAt: null };
  }
  if (when === 'since') {
    return present.market === market ? null : { kind: 'correction', span: moment, periods: withPresent(file, corrected(present)) };
  }
  if (when === 'now') {
    if (present.market === market) return null;
    // The clock can be behind what is known of the period already.
    const span = { after: now, by: Math.max(now, present.last ?? now, present.from.by) };
    return { kind: 'said-moved', span, periods: withPresent(file, { to: span }, opened(span)) };
  }
  if (when === 'moved') {
    const before = { 'said-main': 'main', 'said-hardcore': 'hardcore' }[doubtOf(file)];
    const span = causeOf(file)?.span ?? null;
    if (before === undefined || before === market || span === null) return null;
    return { kind: 'said-moved', span, periods: withPresent(file, { market: before, to: span }, opened(span)) };
  }
  throw new TypeError('answer: expected always, since, now or moved');
}

// market: 'main', 'hardcore' or 'unsure', which settles nothing.
// when: from when on it is so. Without a present period it is not read: one opens, and those before it stay as they are.
//   'always'  every period of the file has this market, and so has all the time before and between them, lost or not
//   'since'   the present period has it, which is the plain answer to a question
//   'now'     the present period ends now, and one with this market begins
//   'moved'   in a doubt about what the player said: that was right, and the character moved before the sign that spoke
//             against it. The market is the other one
// → { file, eventId }. eventId: of what undo() can take back, null where there is nothing.
export function answer(file, { market, when }, { now, newId }) {
  if (market !== 'unsure' && !isKnown(market)) throw new TypeError('answer: expected a market, or unsure');
  const asked = withFields(file.asked ?? {}, { at: now, answer: market, doubt: doubtOf(file) });
  if (market === 'unsure') return { file: withFields(file, { asked }), eventId: null };
  if (presentOf(file) === null) {
    const first = newPeriod(file, { market, from: beginningOf(file, now), basis: 'player', last: null }, newId);
    return { file: { ...file, periods: [...file.periods, first], asked }, eventId: null };
  }

  const change = changeBy(file, { market, when }, { now, newId });
  if (change === null) return { file, eventId: null };
  const { kind, span, periods, lostAt = file.lostAt } = change;
  const events = withEvent(file, { kind, span }, newId);
  return { file: { ...file, periods, events, lostAt, asked }, eventId: events.at(-1).id };
}

// Whether the periods are still those that an answer left. A damaged file can have lost one since, and what the event keeps
// from before it says nothing of that. A new one can stand in its place, but then the loss is not one the event knew of.
function isAsLeft({ periods, lostAt }, { kind, was }) {
  const left = kind === 'said-moved' ? periods.slice(0, -1) : periods;
  if (lostAt !== null && lostAt !== was.lostAt) return false;
  return left.length === was.periods.length && left.every(({ id }, index) => id === was.periods[index].id);
}

// Whether the game has since proved what the file would not say any more. An answer leaves the present period as said, so one
// that is seen now was proved after it. So was one that the game itself has put right. But a sign speaks of the present
// period alone. Where the answer also changed one before it, and the present one had been a question, no sign speaks against
// what comes back.
function isProvedSince({ periods }, { was }) {
  const [present, before] = [periods.at(-1), was.periods.at(-1)];
  if (present?.basis !== 'seen' || present.market === before?.market) return false;
  return before?.market !== null || was.periods.slice(0, -1).every(({ market }, index) => market === periods[index].market);
}

// Takes the newest answer back: what there was before it comes back whole. → { file, error }, error null or 'not-now', and
// then the file is the same. That is so for anything but the newest event, for one that is not the player's or was taken
// back already, where the file has lost something since, and where the game has since proved what was said.
export function undo(file, eventId, { now, newId }) {
  const notNow = { file, error: 'not-now' };
  const newest = file.events.at(-1);
  if (newest === undefined || newest.id !== eventId || newest.undone || newest.was === null) return notNow;
  if (newest.kind !== 'correction' && newest.kind !== 'said-moved') return notNow;
  if (!isAsLeft(file, newest) || isProvedSince(file, newest)) return notNow;
  const taken = { id: newId(), kind: 'undo', span: between(now, now), undone: false, was: null };
  const events = [...file.events.slice(0, -1), { ...newest, undone: true }, taken];
  return { file: { ...file, ...newest.was, events }, error: null };
}

// --- what else is known of a period ---------------------------------------------------------------

// The exchange had been watched for ten minutes in that period at that time, so an offer that was there before it would have
// been seen (records.js). It is written down once, and anew where the time that stands there tells nothing: one from before the
// period, or of a wrong clock. Nothing is written for a period that is not the present one any more.
export function noteWatched(file, periodId, at) {
  const present = presentOf(file);
  if (present?.id !== periodId) return file;
  const tellsNothing = (time) => time === null || time < present.from.by || isClockOff(file, time);
  if (tellsNothing(at) || !tellsNothing(present.watchedAt)) return file;
  return { ...file, periods: withPresent(file, { watchedAt: at }) };
}

// --- one record -----------------------------------------------------------------------------------

// record: { id, kind, side, itemId, price, total, at }, of which one that has no side, price, total or time of its own needs
// to name none. periodId: the period of the file it is of, or null to take back what was said. That a record is left out is
// another word of the player about it, and stays as it is.
export function sayOfRecord(file, record, periodId) {
  const known = Object.hasOwn(file.records, record.id) ? file.records[record.id] : null;
  if (periodId === null) {
    if (known?.period === undefined) return file;
    const records = { ...file.records };
    if (known.leftOut === undefined) delete records[record.id];
    else records[record.id] = { leftOut: known.leftOut, about: known.about };
    return { ...file, records };
  }
  // A word for a period that is not there would count as none.
  if (!file.periods.some(({ id }) => id === periodId)) return file;
  const { side = null, itemId, price = null, total = null, at = null } = record;
  const about = withFields(known?.about ?? {}, { side, itemId, price, total, at });
  const word = withFields(known ?? {}, { period: periodId, about });
  return word === known ? file : { ...file, records: { ...file.records, [record.id]: word } };
}
