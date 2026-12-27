// Whose save a snapshot shows. A League, Deadman or a beta world gives the same name another save, with its own
// bank and its own Grand Exchange, and the plugin writes both to one file. Experience tells them apart: it never
// falls within a save, neither in all nor in any skill, and the hiscores GearScape fetches are those of the main game.
//
// Where the hiscores and the skills of the snapshot are both there they decide alone, whatever was answered before: so no
// wrong answer brings on the next one. Only without them it goes by what is remembered,
// { xp, day, skills, other, otherDay }: the total of the account, the day it was last seen and the skills it had then, by
// name (null: the snapshot had none), and the total and the day of the other save (null: never seen).

import { daysBetween } from './days.js';

// Longer than a League lasts. What the account shows after so long is taken for its own, whatever it is: a
// wrong answer must not keep it out for good. Another save that was not seen for so long is over.
const FORGOTTEN_AFTER_DAYS = 60;

// More than anyone gains before the hiscores hear of it: they are told at every logout.
export const MOST_UNTOLD = 20_000_000;

// For how long that holds. They are asked every quarter of an hour, but not while the computer sleeps, and the account can be
// played elsewhere meanwhile.
export const HEARD_FOR_MS = 20 * 60_000;

// What the account may have gained between the plugin's last file and the answer of the hiscores: a logout lies between.
const LITTLE = 100_000;

// How much more than is known of the account can be its own gain where another save may be meant: this part of what is known.
// Another save has its experience in other skills, so one that has all the account has in every skill lies far above it. Of an
// account of little experience nearly everything lies far above, and there a flat limit would let a League in.
const NEAR_SHARE = 1 / 5;
// By the total alone every other save lies there for a while as it grows, so the part is as small as it can be.
const NEAR_SHARE_OF_TOTAL = 1 / 100;

const learn = (known, fields) =>
  (Object.keys(fields).every((key) => known[key] === fields[key]) ? known : { ...known, ...fields });

// `before` itself where `after` says nothing new of any skill. Each snapshot brings an object of its own.
export const sameSkills = (before, after) =>
  (before !== null && after !== null && Object.keys(after).every((name) => before[name] === after[name]) ? before : after);

// Whole days since `day`; none where the clock was set back since.
const daysSince = (day, today) => Math.max(0, daysBetween(day, today));

// The skills both of them name, as [what the account has at least, what the snapshot shows].
const comparedSkills = (least, skills) => (least === null || skills === null ? [] : Object.keys(least)
  .filter((name) => Object.hasOwn(skills, name)).map((name) => [least[name], skills[name]]));

// How much less it has than is known, in all or in the skills that both name.
const lackOf = (known, { xp, skills }) => Math.max(known.xp - xp,
  comparedSkills(known.skills, skills).reduce((sum, [least, has]) => sum + Math.max(0, least - has), 0));

// What is little beside that much experience: all an account of little experience has can be less than LITTLE.
const littleOf = (total) => Math.min(LITTLE, total * NEAR_SHARE);

export const lacksSkill = (least, skills) => comparedSkills(least, skills).some(([has, shows]) => shows < has);

// The hiscores' own answer: true, false, null where nobody can tell, and undefined where it is left to the rest. What is
// later than theirs has all they gave, and what is earlier may lack it. One that lacks little is no other save for certain.
function byHiscores(known, { xp, skills, at, hiscores }) {
  const compared = comparedSkills(hiscores.skills, skills);
  const lacks = lackOf(hiscores, { xp, skills });
  const isLater = at >= hiscores.at;
  if (lacks > littleOf(hiscores.xp)) return isLater ? false : null;
  if (lacks > 0 && isLater) return null;
  if (at - hiscores.at <= HEARD_FOR_MS && xp > Math.max(hiscores.xp, known?.xp ?? 0) + MOST_UNTOLD) return false;
  return compared.length > 0 ? true : undefined;
}

// Whether what a snapshot shows lies so far above the hiscores' answer, and above what is remembered, that it is another save or
// was gained since, and the answer came too long before it to tell which. sameSave() takes it for the account's own.
export const isOutdated = (known, { xp, at, hiscores }) =>
  hiscores !== null && at - hiscores.at > HEARD_FOR_MS && xp > Math.max(hiscores.xp, known?.xp ?? 0) + MOST_UNTOLD;

// Whether a snapshot has all that is known of the account and lies so little above it that it is no other save. known: { xp,
// skills } of what is remembered or of an answer of the hiscores, or null. Without skills to compare only a little will do.
// first: { xp, skills } of the first snapshot of the same sitting, or null. Another save comes past the account at some moment as it
// grows, and one that began with less than the account has is that one.
// mayLack: whether a little less will do too, as for an answer from after the snapshot, which can have what was gained since.
export function isNear(known, reading, first = null, mayLack = false) {
  if (known === null || reading.xp === null) return false;
  const most = mayLack ? littleOf(known.xp) : 0;
  if (lackOf(known, reading) > most || (first !== null && lackOf(known, first) > most)) return false;
  const isCompared = comparedSkills(known.skills, reading.skills).length > 0;
  return reading.xp - known.xp <= (isCompared
    ? Math.min(MOST_UNTOLD, known.xp * NEAR_SHARE) : Math.min(LITTLE, known.xp * NEAR_SHARE_OF_TOTAL));
}

// Whether another save of the account was seen so lately that it can still be played.
export const isOtherAlive = (known, day) =>
  known !== null && known.other !== null && daysSince(known.otherDay, day) < FORGOTTEN_AFTER_DAYS;

// What is left to go by without the hiscores. The first rule that fits decides.
function byMemory(known, { xp, skills, day, hiscores }, before) {
  if (known === null || daysSince(known.day, day) >= FORGOTTEN_AFTER_DAYS) return true;
  if (lacksSkill(known.skills, skills)) return false;

  // The account goes on from the nearer of what it had and what the hiscores say. Below both it is another save.
  const line = Math.max(...[known.xp, hiscores?.xp ?? null].filter((total) => total !== null && total <= xp));
  if (line === -Infinity) return false;
  if (before !== null) return before;
  // It has all the account had in every skill. The totals know less: the account passes the last one of the other save too.
  if (comparedSkills(known.skills, skills).length > 0) return true;
  return !(isOtherAlive(known, day) && known.other <= xp && known.other > line);
}

// known: as above, null at first. xp: the total, null where it was not in the snapshot. skills: { [skill]: experience }, null
// where they were not. day, at: when it was taken. hiscores: { xp, skills, at }, what they gave for the account and when they
// answered, or null. before: the answer for the snapshot this one follows on in the same world, so that it is of the
// same save; null where there is none.
// → { own: whether the snapshot is of the account, null where that cannot be told; isTold: whether the hiscores decided it;
//   known: the same object when nothing changed }.
export function sameSave(known, reading, before) {
  const { xp, day, hiscores } = reading;
  if (xp === null) return { own: true, isTold: false, known };
  const told = hiscores === null ? undefined : byHiscores(known, reading);
  const isTold = told !== undefined;
  const own = isTold ? told : byMemory(known, reading, before);
  return { own, isTold, known: own === null ? known : remembered(known, reading, own) };
}

export function remembered(known, reading, own) {
  const { xp, day } = reading;
  if (!own) return known === null ? null : learn(known, { other: xp, otherDay: day });
  // Less than was thought: then that was the other save, which would be taken for the account again if it were forgotten here.
  if (known === null || xp < known.xp) return ownSaveFrom(known, reading);
  return learn(known, { xp, day, skills: sameSkills(known.skills, reading.skills) });
}

// → what is known once the snapshot is of the account's own save for certain, `known` having been drawn from another one.
export const ownSaveFrom = (known, { xp, skills, day }) =>
  ({ xp, day, skills, other: known?.xp ?? null, otherDay: known?.day ?? null });
