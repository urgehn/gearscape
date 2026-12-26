// Whose save a snapshot shows. A League, Deadman or a beta world gives the same name another save, with its own
// bank and its own Grand Exchange, and the plugin writes both to one file. Experience tells them apart: it never
// falls within a save, neither in all nor in any skill, and the hiscores GearScape fetches are those of the main game.
//
// Where the hiscores and the skills of the snapshot are both there they decide alone, whatever was answered before: so no
// wrong answer brings on the next one. Only without them it goes by what is remembered, { xp, day, other, otherDay }: the
// total of the account and the day it was last seen, and the same of the other save (null: never seen).

import { daysBetween } from './days.js';

// Longer than a League lasts. What the account shows after so long is taken for its own, whatever it is: a
// wrong answer must not keep it out for good. Another save that was not seen for so long is over.
const FORGOTTEN_AFTER_DAYS = 60;

// More than anyone gains before the hiscores hear of it: they are told at every logout.
const MOST_UNTOLD = 20_000_000;

// For how long that holds. They are asked every quarter of an hour, but not while the computer sleeps, and the account can be
// played elsewhere meanwhile.
const HEARD_FOR_MS = 20 * 60_000;

// What the account may have gained between the plugin's last file and the answer of the hiscores: a logout lies between.
const LITTLE = 100_000;

const learn = (known, fields) =>
  (Object.keys(fields).every((key) => known[key] === fields[key]) ? known : { ...known, ...fields });

// Whole days since `day`; none where the clock was set back since.
const daysSince = (day, today) => Math.max(0, daysBetween(day, today));

// The skills both of them name, as [what the hiscores say, what the snapshot shows].
const comparedSkills = (skills, hiscores) => (skills === null ? [] : Object.keys(hiscores.skills)
  .filter((name) => Object.hasOwn(skills, name)).map((name) => [hiscores.skills[name], skills[name]]));

// The hiscores' own answer: true, false, null where nobody can tell, and undefined where it is left to the rest. What is
// later than theirs has all they gave, and what is earlier may lack it. One that lacks little is no other save for certain.
function byHiscores(known, { xp, skills, at, hiscores }) {
  const compared = comparedSkills(skills, hiscores);
  const lacks = Math.max(hiscores.xp - xp, compared.reduce((sum, [least, has]) => sum + Math.max(0, least - has), 0));
  const isLater = at >= hiscores.at;
  if (lacks > LITTLE) return isLater ? false : null;
  if (lacks > 0 && isLater) return null;
  if (at - hiscores.at <= HEARD_FOR_MS && xp > Math.max(hiscores.xp, known?.xp ?? 0) + MOST_UNTOLD) return false;
  return compared.length > 0 ? true : undefined;
}

// The first rule that fits decides.
function isOwn(known, reading, before) {
  const { xp, day, hiscores } = reading;
  const told = hiscores === null ? undefined : byHiscores(known, reading);
  if (told !== undefined) return told;
  if (known === null || daysSince(known.day, day) >= FORGOTTEN_AFTER_DAYS) return true;

  // The account goes on from the nearer of what it had and what the hiscores say. Below both it is another save.
  const line = Math.max(...[known.xp, hiscores?.xp ?? null].filter((total) => total !== null && total <= xp));
  if (line === -Infinity) return false;
  if (before !== null) return before;
  const isOtherAlive = known.other !== null && daysSince(known.otherDay, day) < FORGOTTEN_AFTER_DAYS;
  return !(isOtherAlive && known.other <= xp && known.other > line);
}

// known: as above, null at first. xp: the total, null where it was not in the snapshot. skills: { [skill]: experience }, null
// where they were not. day, at: when it was taken. hiscores: { xp, skills, at }, what they gave for the account and when they
// answered, or null. before: the answer for the snapshot this one follows on in the same world, so that it is of the
// same save; null where there is none.
// → { own: whether the snapshot is of the account, null where that cannot be told; known: the same object when nothing changed }.
export function sameSave(known, reading, before) {
  const { xp, day } = reading;
  if (xp === null) return { own: true, known };
  const own = isOwn(known, reading, before);
  if (own === null) return { own, known };
  if (known === null) return { own, known: own ? { xp, day, other: null, otherDay: null } : null };
  if (!own) return { own, known: learn(known, { other: xp, otherDay: day }) };
  // Less than was thought: then that was the other save, which would be taken for the account again if it were forgotten here.
  if (xp < known.xp) return { own, known: { ...known, xp, day, other: known.xp, otherDay: known.day } };
  return { own, known: learn(known, { xp, day }) };
}
