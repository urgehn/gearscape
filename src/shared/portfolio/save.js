// Whose save a snapshot shows. A League, Deadman or a beta world gives the same name another save, with its own
// bank and its own Grand Exchange, and the plugin writes both to one file. Total experience tells them apart: it
// never falls within a save, and the hiscores GearScape fetches are those of the main game. What is remembered is
// { xp, day, other, otherDay, worlds }: the experience of the account and the day it was last read, the same of the
// other save (null: never seen), and the worlds the hiscores told it apart in, the newest last.

import { daysBetween } from './days.js';

// Longer than a League lasts. What the account shows after so long is taken for its own, whatever it is: a
// wrong answer must not keep it out for good. Another save that was not seen for so long is over.
const FORGOTTEN_AFTER_DAYS = 60;

// More experience than anyone gains in a day.
const MOST_A_DAY = 50_000_000;

// More than anyone gains before the hiscores hear of it: they are told at every logout, and asked every quarter of an hour.
const MOST_UNTOLD = 20_000_000;

// A world belongs to the other save for as long as that is played. Afterwards it may be one of the main game again.
const WORLDS_FORGOTTEN_AFTER_DAYS = 14;
export const KEPT_WORLDS = 10;

const learn = (known, fields) =>
  (Object.keys(fields).every((key) => known[key] === fields[key]) ? known : { ...known, ...fields });

// Whole days since `day`; none where the clock was set back since.
const daysSince = (day, today) => Math.max(0, daysBetween(day, today));

const isLongAgo = (known, day) => daysSince(known.day, day) >= FORGOTTEN_AFTER_DAYS;

// The worlds that are still the other save's on that day. An empty list stays the one it was: see learn().
const worldsOf = ({ worlds, otherDay }, day) =>
  (worlds.length > 0 && daysSince(otherDay, day) >= WORLDS_FORGOTTEN_AFTER_DAYS ? [] : worlds);

// Whether the hiscores rule the account out.
const isOffHiscores = (known, { xp, least }) =>
  least !== null && (xp < least || xp > Math.max(least, known?.xp ?? 0) + MOST_UNTOLD);

// The first rule that fits decides.
function isOwn(known, reading, last) {
  if (isOffHiscores(known, reading)) return false;
  const { xp, world, day, least } = reading;
  if (known === null || isLongAgo(known, day)) return true;
  // The world stays the same, so the save does. Yet less than the account had is another one, unless the hiscores
  // say that what it had was wrong.
  const fell = last?.own === true && xp < known.xp && least === null;
  if (last !== null && world !== null && world === last.world && !fell) return last.own;
  if (known.other <= xp && worldsOf(known, day).includes(world)) return false;

  // The account goes on from the nearer of what it had and what the hiscores say. Below both it is -Infinity, which
  // no rise is small enough for.
  const line = Math.max(...[known.xp, least].filter((total) => total !== null && total <= xp));
  const isOtherAlive = known.other !== null && daysSince(known.otherDay, day) < FORGOTTEN_AFTER_DAYS;
  if (isOtherAlive && known.other <= xp && known.other > line) return false;
  return xp - line <= MOST_A_DAY * (daysSince(known.day, day) + 1);
}

// What is known once another save was seen. Its world is noted only where the hiscores say so: the other rules may be
// wrong while the two saves are close, and the account would then be kept out of its own worlds.
function learnOther(known, reading) {
  const { xp, world, day } = reading;
  const worlds = worldsOf(known, day);
  const isNew = world !== null && !worlds.includes(world) && isOffHiscores(known, reading);
  return learn(known, { other: xp, otherDay: day, worlds: isNew ? [...worlds, world].slice(-KEPT_WORLDS) : worlds });
}

// What is known once the account was seen.
function learnOwn(known, { xp, world, day, least }) {
  // Only the hiscores can show that the account has less than was thought. Then that was the other save, which
  // would be taken for the account again if it were forgotten here.
  if (least !== null && xp < known.xp) return { xp, day, other: known.xp, otherDay: known.day, worlds: [] };
  // After so long the answers before may have been wrong, and the worlds would bring them back.
  const worlds = isLongAgo(known, day) ? [] : worldsOf(known, day);
  return learn(known, { xp, day, worlds: worlds.includes(world) ? worlds.filter((other) => other !== world) : worlds });
}

// known: as above, null at first. xp: the total, null where it was not in the snapshot. least: the total of the
// hiscores, null while they have not told it; the account has at least that much. last: { world, own }, the answer
// for the snapshot before in this run, or null. An answer to one without experience says nothing about its world,
// so it is not to be given as `last`.
// → { own: whether the snapshot is of the account, known: the same object when nothing changed }.
export function sameSave(known, { xp, world, day, least }, last) {
  if (xp === null) return { own: true, known };
  const reading = { xp, world, day, least };
  const own = isOwn(known, reading, last);
  if (known === null) return { own, known: own ? { xp, day, other: null, otherDay: null, worlds: [] } : null };
  return { own, known: (own ? learnOwn : learnOther)(known, reading) };
}
