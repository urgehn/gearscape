// Whose save a snapshot shows. A League, Deadman or a beta world gives the same name another save, with its own
// bank and its own Grand Exchange, and the plugin writes both to one file. Total experience tells them apart: it
// never falls within a save, and the hiscores GearScape fetches are those of the main game. What is remembered is
// { xp, day, other, otherDay }: the experience of the account and the day it was last read, and the same of the
// other save (null: never seen).

import { daysBetween } from './days.js';

// Longer than a League lasts. What the account shows after so long is taken for its own, whatever it is: a
// wrong answer must not keep it out for good. Another save that was not seen for so long is over.
const FORGOTTEN_AFTER_DAYS = 60;

// More experience than anyone gains in a day.
const MOST_A_DAY = 50_000_000;

const learn = (known, fields) =>
  (Object.keys(fields).every((key) => known[key] === fields[key]) ? known : { ...known, ...fields });

// Whole days since `day`; none where the clock was set back since.
const daysSince = (day, today) => Math.max(0, daysBetween(day, today));

// The first rule that fits decides.
function isOwn(known, { xp, world, day, least }, last) {
  if (least !== null && xp < least) return false;
  if (known === null) return true;
  const days = daysSince(known.day, day);
  if (days >= FORGOTTEN_AFTER_DAYS) return true;
  // The world stays the same, so the save does. Yet less than the account had is another one, unless the hiscores
  // say that what it had was wrong.
  const fell = last?.own === true && xp < known.xp && least === null;
  if (last !== null && world !== null && world === last.world && !fell) return last.own;

  // The account goes on from the nearer of what it had and what the hiscores say. Below both it is -Infinity, which
  // no rise is small enough for.
  const line = Math.max(...[known.xp, least].filter((total) => total !== null && total <= xp));
  const isOtherAlive = known.other !== null && daysSince(known.otherDay, day) < FORGOTTEN_AFTER_DAYS;
  if (isOtherAlive && known.other <= xp && known.other > line) return false;
  return xp - line <= MOST_A_DAY * (days + 1);
}

// known: as above, null at first. xp: the total, null where it was not in the snapshot. least: the total of the
// hiscores, null while they have not told it; the account has at least that much. last: { world, own }, the answer
// for the snapshot before in this run, or null. An answer to one without experience says nothing about its world,
// so it is not to be given as `last`.
// → { own: whether the snapshot is of the account, known: the same object when nothing changed }.
export function sameSave(known, { xp, world, day, least }, last) {
  if (xp === null) return { own: true, known };
  const own = isOwn(known, { xp, world, day, least }, last);
  if (known === null) return { own, known: own ? { xp, day, other: null, otherDay: null } : null };
  if (!own) return { own, known: learn(known, { other: xp, otherDay: day }) };
  // Only the hiscores can show that the account has less than was thought. Then that was the other save, which
  // would be taken for the account again if it were forgotten here.
  const corrected = least !== null && xp < known.xp ? { other: known.xp, otherDay: known.day } : {};
  return { own, known: learn(known, { xp, day, ...corrected }) };
}
