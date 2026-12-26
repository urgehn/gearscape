// What GearScape saw of the Grand Exchange slots of an account, look after look, as short lines that are only ever added to
// a file, and read back from it. Nothing is matched, summed or judged here: that can be done anew from the lines, also by a
// later version that knows better. Pure: files and times are the caller's (main/exchange/notes.js).
//
// Three kinds of line. An offer is [slot, side, itemId, listed, total, done, spent, state] in the words of the exporter's
// reader (sync/exporter.js), null where the snapshot could not be read.
//
//   { v, n: 0, at, last, from, app, id, rsn, world, region, xp, skills, own, by, offers }   a whole line, which stands by itself
//   { n, at, last, region, xp, slots?, gone? }                  a change: the slots that are new or other, and those empty now
//   { n, from, own, by }                                        an answer: whose save the stay that began then was of
//
// n counts the lines that go on from a whole one, so a lost line is noticed and nothing is guessed after it. last: the time of
// the look before in the same run, null at its start: what filled lies between it and `at`. A change without slots says that
// GearScape was still looking. An answer names its stay, since lines can be there twice, and it can then stand behind another one.
//
// from: when the stay began. A stay is what was seen on one world without a longer hole and without less experience than before,
// and so of one save. Two unknown worlds count as the same one, or every look would be a stay; whose save such a stay was is not
// certain. xp, skills: null where the snapshot did not have them, as in the first moment after a login. own: whether it was the
// account's own save, null where nobody has told. It holds for the whole stay. by: 'hiscores', 'guess' or 'player'.
//
// The lines stand in files on players' computers. A change of their form needs a new version, and the old ones read as before.

export const NOTES_VERSION = 1;

// Two looks further apart do not follow on each other. As in portfolio/watch.js: the plugin writes the file of a player who
// stands still only every two minutes, a few seconds late.
export const FOLLOWS_MS = 150_000;

// While nothing changes, a line says this often that GearScape was looking.
export const STILL_MS = 10 * 60_000;

// A whole line comes at least this often, so that a lost one costs no more.
export const WHOLE_MS = 60 * 60_000;

const FIRST_TIME = Date.UTC(2013, 0, 1);
const END_OF_TIME = Date.UTC(10_000, 0, 1);

const SIDES = ['buy', 'sell', null];
const STATES = ['running', 'finished', 'cancelled', null];
const TELLERS = ['hiscores', 'guess', 'player'];

const isTime = (value) => Number.isSafeInteger(value) && value >= FIRST_TIME && value < END_OF_TIME;
const isSlot = (value) => Number.isSafeInteger(value) && value >= 0;
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// 'yyyy-mm' in UTC, the same wherever the computer is taken.
export const monthOf = (at) => new Date(at).toISOString().slice(0, 7);

const packed = ({ slot, side, itemId, listed, total, done, spent, state }) => [slot, side, itemId, listed, total, done, spent, state];
const unpacked = ([slot, side, itemId, listed, total, done, spent, state]) => ({ slot, side, itemId, listed, total, done, spent, state });
const inOrder = (slots) => [...slots.values()].sort(([a], [b]) => a - b);
const isSame = (a, b) => a !== undefined && a.every((value, index) => value === b[index]);

// --- writing ------------------------------------------------------------------------------------

// held: what is known of one account in this run, null at its start:
//   app, id, rsn, world, region, xp, skills, slots: of the newest look, slots as Map of slot → packed offer
//   known: the experience in total as last read in this stay, null where it never was
//   at, last: when that look was, and the one before it. from, own, by: of the stay
//   n, notedAt, wholeAt: of the newest line, the newest one with a time, and the newest whole one

function wholeLine({ at, last, from, app, id, rsn, world, region, xp, skills, own, by, slots }) {
  return { v: NOTES_VERSION, n: 0, at, last, from, app, id, rsn, world, region, xp, skills, own, by, offers: inOrder(slots) };
}

// The newest look once more, in a whole line: for a file that lost what the next line would go on from.
export function again(held) {
  if (held === null) return { held, line: null };
  return { held: { ...held, n: 0, notedAt: held.at, wholeAt: held.at }, line: wholeLine(held) };
}

const changeLine = ({ at, last, region, xp }, n) => ({ n, at, last, region, xp });

// One look. sight: { at, app, id, rsn, world, region, xp, skills, offers }, offers and skills as in `live` of a snapshot, app
// the version of GearScape. → { held, line }, line null where nothing is new.
export function note(held, sight) {
  const { at, app, id, rsn, world, region, xp, skills } = sight;
  if (!isTime(at)) return { held, line: null };
  const slots = new Map(sight.offers.map((offer) => [offer.slot, packed(offer)]));
  // Experience never falls within a save. A character that was reset can be back on the same world within a minute.
  const hasFallen = xp !== null && (held?.known ?? null) !== null && xp < held.known;
  const isStay = held !== null && held.id === id && held.world === world && at >= held.at && at - held.at <= FOLLOWS_MS && !hasFallen;
  const stay = isStay ? { from: held.from, own: held.own, by: held.by, known: xp ?? held.known } : { from: at, own: null, by: null, known: xp };
  // Without a total the skills are zeros that say nothing.
  const looked = { ...held, ...stay, app, id, rsn, world, region, xp, skills: xp === null ? null : skills, slots, at, last: held?.at ?? null };

  // The stats can come a moment after the login. A whole line is the only one that has the skills, so there is one with them.
  const isFirstXp = isStay && held.known === null && xp !== null;
  if (!isStay || isFirstXp || held.rsn !== rsn || monthOf(at) !== monthOf(held.notedAt) || at - held.wholeAt >= WHOLE_MS) return again(looked);
  const changed = inOrder(slots).filter((offer) => !isSame(held.slots.get(offer[0]), offer));
  const gone = [...held.slots.keys()].filter((slot) => !slots.has(slot)).sort((a, b) => a - b);
  if (changed.length === 0 && gone.length === 0 && at - held.notedAt < STILL_MS) return { held: looked, line: null };
  const n = held.n + 1;
  return {
    held: { ...looked, n, notedAt: at },
    line: { ...changeLine(looked, n), ...(changed.length > 0 && { slots: changed }), ...(gone.length > 0 && { gone }) },
  };
}

// Whose save the look at that time was of, as told by `by`; own is null where nobody could. A guess never overrules the
// hiscores or the player. An answer about another stay, or about a look that was not noted, says nothing here.
export function answer(held, { at, own, by }) {
  if (held === null || own === null || at < held.from || at > held.at) return { held, line: null };
  const isGuess = by === 'guess';
  const isNews = held.by === null || (own !== held.own ? !isGuess || held.by === 'guess' : !isGuess && held.by === 'guess');
  if (!isNews) return { held, line: null };
  const n = held.n + 1;
  return { held: { ...held, own, by, n }, line: { n, from: held.from, own, by } };
}

// For the end of a run: until when GearScape looked, where the last line does not say it.
export function lastLook(held) {
  if (held === null || held.at === held.notedAt) return { held, line: null };
  const n = held.n + 1;
  return { held: { ...held, n, notedAt: held.at }, line: changeLine(held, n) };
}

// --- reading ------------------------------------------------------------------------------------

const isCountOrNull = (value) => value === null || (Number.isSafeInteger(value) && value >= 0);
const isOffer = (value) => Array.isArray(value) && value.length === 8 && isSlot(value[0]) && SIDES.includes(value[1])
  && value.slice(2, 7).every(isCountOrNull) && STATES.includes(value[7]);

const isWhole = (line) => line.v === NOTES_VERSION && line.n === 0 && isTime(line.at) && isTime(line.from)
  && typeof line.id === 'string' && line.id !== '' && Array.isArray(line.offers) && line.offers.every(isOffer);
const isChange = ({ at, slots = [], gone = [] }) =>
  isTime(at) && Array.isArray(slots) && slots.every(isOffer) && Array.isArray(gone) && gone.every(isSlot);
const isAnswer = ({ from, own, by }) => isTime(from) && typeof own === 'boolean' && TELLERS.includes(by);

function parsed(row) {
  try {
    return JSON.parse(row);
  } catch {
    return null;
  }
}

const slotsOf = (offers) => new Map(offers.map((offer) => [offer[0], offer]));
const stayOf = ({ id, from }) => JSON.stringify([id, from]);

// text: of one file, or of several of an account in their order.
// → { sights, broken }. sights: [{ at, last, from, app, id, rsn, world, region, xp, skills, own, by, offers }], one for each line
// with a time, offers always all that stood in the slots, by slot. skills: null but in a whole line. broken: how many lines
// could not be used. A line that is there twice, as after a write that failed too late, gives one sight.
export function readNotes(text) {
  const sights = [];
  const told = new Map(); // stay → { own, by }
  const seen = new Set();
  let broken = 0;
  let state = null; // what the next line goes on from: { n, app, id, rsn, world, from, slots }, null where that is lost

  const look = ({ at, last = null, region = null, xp = null, skills = null }) => {
    const { app, id, rsn, world, from, slots } = state;
    sights.push({ at, last, from, app, id, rsn, world, region, xp, skills, offers: inOrder(slots).map(unpacked) });
  };

  for (const row of text.split('\n').map((written) => written.trim())) {
    if (row === '') continue;
    const line = parsed(row);
    const isRepeated = seen.has(row);
    seen.add(row);
    if (!isRecord(line) || !Number.isSafeInteger(line.n)) {
      broken += 1;
    } else if (line.n === 0) {
      if (isWhole(line)) {
        const { app = null, id, rsn = null, world = null, from, offers } = line;
        state = { n: 0, app, id, rsn, world, from, slots: slotsOf(offers) };
        if (isAnswer(line)) told.set(stayOf(state), { own: line.own, by: line.by });
        if (!isRepeated) look(line);
      } else {
        broken += 1;
        state = null;
      }
    } else if (line.n !== (state?.n ?? NaN) + 1) {
      if (!isRepeated) {
        broken += 1;
        state = null;
      }
    } else if (isAnswer(line)) {
      state = { ...state, n: line.n };
      told.set(stayOf({ id: state.id, from: line.from }), { own: line.own, by: line.by });
    } else if (isChange(line)) {
      const slots = new Map([...state.slots, ...slotsOf(line.slots ?? [])]);
      for (const slot of line.gone ?? []) slots.delete(slot);
      state = { ...state, n: line.n, slots };
      if (!isRepeated) look(line);
    } else {
      broken += 1;
      state = null;
    }
  }
  return { sights: sights.map((sight) => ({ ...sight, ...(told.get(stayOf(sight)) ?? { own: null, by: null }) })), broken };
}
