// What a page is told of where a character plays: whether that is known and on what it rests, whether the player is asked, and
// what can be said of a record or taken back. The question of the page (renderer/components/market/question.js) is drawn from it.
//
// GearScape waits only while it can still find out by itself. The player is asked once that has failed or cannot succeed, and
// not again after "I'm not sure" until something new is known. Pure: whether somebody plays and what the hiscores and the clock
// say is given by the caller.
import { isClockOff, marketNow } from './file.js';
import { doubtOf, undo } from './settle.js';

// How long a character is played without a proof before the player is asked. A walk about in a world of the list is a proof
// (worlds.js), and it takes less than that. So one without it plays where the list says nothing, or the list is too old.
export const ASK_AFTER_MS = 10 * 60_000;

const presentOf = ({ periods }) => (periods.at(-1)?.to === null ? periods.at(-1) : null);

// Whether the player was not sure, and nothing is new since: the same doubt, no change of the periods and no loss after it.
// While the clock is wrong such an answer stands as any other does, or the player would be asked without end. Once it is right
// again, the time of an answer from then says nothing. So whatever is known can be new, and the player is asked once more, which
// gives the answer a time that counts.
function isStillUnsure(file, doubt, isClockWrong) {
  const { asked, events, lostAt } = file;
  if (asked?.answer !== 'unsure' || asked.doubt !== doubt) return false;
  const isTimeless = isClockWrong !== true && isClockOff(file, asked.at);
  const isLater = (time) => time !== null && (isTimeless || time > asked.at);
  const isNew = ({ kind, undone, span }) => kind !== 'undo' && !undone && isLater(span?.by ?? null);
  return !events.some(isNew) && !isLater(lostAt);
}

// Whether to ask the player: 'now', 'waiting' while GearScape may still find out, 'unsure' after "I'm not sure", and null where
// the market is known.
function askOf(file, doubt, isClockWrong, { isPlaying, showsPlace, withoutProofMs, settingsLooked }) {
  if (marketNow(file) !== 'unknown') return null;
  if (isStillUnsure(file, doubt, isClockWrong)) return 'unsure';
  // A present period of no known market is for the player to settle: that is every doubt, and one whose reason is lost too.
  if (presentOf(file) !== null) return 'now';
  // The settings of RuneLite say which character a name is, and with it whether that is the one being played.
  if (settingsLooked !== true) return 'waiting';
  return isPlaying && showsPlace && withoutProofMs < ASK_AFTER_MS ? 'waiting' : 'now';
}

// The markets that can be said of a record: those the character has played in. Where it has one period and nothing was lost,
// every record is of that one already.
function sayable({ periods, lostAt }) {
  if (periods.length < 2 && lostAt === null) return [];
  return [...new Set(periods.map(({ market }) => market).filter((market) => market !== null))];
}

// → the id of the event that undo() of settle.js would take back now, or null. It is tried out, so that the button and what it
// does never part. What comes of the try is thrown away, and so neither its time nor its id matters.
function undoable(file) {
  const newest = file.events.at(-1);
  if (newest === undefined) return null;
  return undo(file, newest.id, { now: 0, newId: () => 'tried' }).error === null ? newest.id : null;
}

// file: the market file of the account (file.js).
// name: of the character, as the page shows it.
// isPlaying, showsPlace, withoutProofMs: whether it is being played, whether RuneLite says in which world and where, and for how
//   long it has been played without a proof of its market. settingsLooked: whether the settings of RuneLite were looked for,
//   found or not.
// listed: whether it is on the hiscores of Hardcore Worlds, null where they were not asked. isFirstSight: whether its save is
//   held because it is seen for the first time. isClockWrong: whether the clock of the computer is known to be wrong.
// → the MarketView:
//   { name, market: 'main' | 'hardcore' | 'unknown', basis: 'seen' | 'history' | 'player' | null,
//     ask: 'now' | 'waiting' | 'unsure' | null, doubt: 'moved' | 'said-main' | 'said-hardcore' | null, listed, isFirstSight,
//     canUndo: the id of the event that can be taken back | null, periods: [{ id, market, from, to, basis }],
//     canSay: the markets that can be said of a record, wasLost, isClockWrong }
//   isClockWrong is true only where the market is not known, since it stands in the way there alone.
export function marketView(file, { name, listed, isFirstSight, isClockWrong, ...played }) {
  const market = marketNow(file);
  const isKnown = market !== 'unknown';
  const doubt = doubtOf(file);
  return {
    name,
    market,
    basis: isKnown ? presentOf(file).basis : null,
    ask: askOf(file, doubt, isClockWrong, played),
    doubt,
    listed: listed === true,
    isFirstSight: isFirstSight === true,
    canUndo: undoable(file),
    periods: file.periods.map(({ id, market: of, from, to, basis }) => ({ id, market: of, from, to, basis })),
    canSay: sayable(file),
    wasLost: file.lostAt !== null,
    isClockWrong: !isKnown && isClockWrong === true,
  };
}
