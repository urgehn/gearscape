// Whose save a snapshot of the exporter shows, and so whether anything of it may enter the account. A League, another
// character and a player who had the name before all write to the file of one name. Three things tell them apart: RuneLite's
// settings say which account a name means and whether that is certain, the list of worlds says of what kind the world is, and
// experience never falls within a save (portfolio/save.js).
//
// The two kinds of listed worlds are not worth the same. A Hardcore world is played in by Hardcore characters alone. That a
// world is an ordinary one is what the list said on the day it was read, and it is believed for up to 60 days: a League can be
// played in it by now, under the same number and the same sure name. So what an ordinary world says is held against what is
// remembered and against the hiscores, wherever it does not simply go on.
//
// The answer is a take, a refusal or a hold. A take is the account's own save. A refusal is another save for certain, or the
// file of nobody. A hold is what cannot be told yet: it stays out like a refusal, nothing is learned from it, and the player
// can be asked about it. Where a doubt is left it is held, and not taken. The first of these lines that fits decides:
//
//    1. The name is an old one, of no account: refused.
//    2. More than one number carries the name, or none does: held.
//    3. The world is of another mode: refused. What it showed is kept as the other save, unless another account may be
//       meant by the name: then it may be that one's, and nothing is learned.
//    4. The character is known for one of the main game, and the world is a Hardcore one: refused.
//    5. The name is sure and the world is a Hardcore one: taken, whatever the experience. The world rules out another mode,
//       and the number another player.
//    6. The name is not sure and another account may be meant by it: held.
//    7. It shows no experience, and some is remembered or the world is an ordinary one: held, unless it has shown none for
//       long. The first moment after a login shows none.
//    8. The world is listed and it shows no experience, or it is a Hardcore one and nothing is remembered: taken.
//    9. The world is listed and it goes on from what is remembered: taken. With more than MOST_UNTOLD above it in an ordinary
//       world it is held until the hiscores were asked, and where they call it another save. An account that is played
//       elsewhere can gain as much, and a League has it within days, so without their answer it is held too (see below).
//   10. The world is listed, and it has nothing less than is remembered but does not go on from it: held. So is anything else
//       in a Hardcore world. The hiscores are not heard: they can still list whoever had the name before.
//   11. The world is an ordinary one, and the hiscores were not asked yet: held.
//   12. The world is an ordinary one, and nothing is remembered: taken, unless the hiscores call it another save or cannot
//       tell. Then it is held: there is no account yet that it could be told from.
//   13. The world is an ordinary one, and it has less than is remembered: refused where the hiscores call it another save,
//       taken where they call it the account's own and the name is sure, else held.
//   14. The world is not listed and the hiscores were not asked yet: held.
//   15. The world is not listed and it shows no experience: held.
//   16. The world is not listed and nothing is remembered: taken where the hiscores say it is the account's own, else held.
//   17. The world is not listed: taken or refused as the hiscores say. Where they do not decide, what is remembered does:
//       refused where sameSave() calls it another save, taken where it goes on from what is remembered, else held.
//
// What a line takes in an ordinary world, or in one that is not listed, it takes because nothing speaks against it. That is not
// enough where there is a sign that it may be another save, since a League can have all the account has within days. The signs:
// the world is not listed, RuneLite has a profile of another mode for the account, another save of it was seen lately, the
// snapshot follows on one that was not the account's own, it has less than is remembered, or it lies more than MOST_UNTOLD above
// that while the hiscores gave no answer. Then it is taken only where something proves it: it follows on one that was the
// account's own, the player said so, or it lies near what is remembered or near what the hiscores have (isNear() in save.js).
// Else it is held. What was itself taken with no proof is none.
//
// It is a sign too that the hiscores had clearly more before it, since experience never falls. Then no nearness proves
// anything. They can still list whoever had the name before, so the snapshot is held, and the player can say whose it is.
//
// An answer of the hiscores that came long before the snapshot says nothing of what lies far above it (isOutdated() in save.js).
// Where a line would go by such an answer, the snapshot is held.
//
// A snapshot goes on from what is remembered where it has nothing less, in all or in a single skill, sameSave() calls it the
// account's own, and it does not follow on one that was not. A sure name needs nothing of the one before, in a listed world:
// that one can have been held for its name alone.
//
// Pure: the names, the worlds and what is remembered are the caller's.

import { isNear, isOtherAlive, isOutdated, lacksSkill, MOST_UNTOLD, ownSaveFrom, remembered, sameSave } from '../portfolio/save.js';

const take = (memory, isTold = false) => ({ use: 'take', why: null, isTold, memory });
const refuse = (why, memory, isTold = false) => ({ use: 'refuse', why, isTold, memory });
// Nobody decided a hold, so nobody told it either.
const hold = (why, memory) => ({ use: 'hold', why, isTold: false, memory });

// Whether the snapshot has less than is remembered, in all or in a single skill. Then the two are not of one save, however
// long ago the other one was seen. A lower total says that some skill fell, also where the snapshot names none.
export const hasLess = (memory, { xp, skills }) => memory !== null && (xp < memory.xp || lacksSkill(memory.skills, skills));

// What is remembered once the snapshot is the account's own. One without experience says nothing. One with less than was
// remembered shows that this was drawn from another save, and it is kept as that one.
export function asOwn(memory, snapshot) {
  if (snapshot.xp === null) return memory;
  if (!hasLess(memory, snapshot)) return remembered(memory, snapshot, true);
  const own = ownSaveFrom(memory, snapshot);
  // With more in all and less in a skill, the total that was remembered lies below the account, and sameSave() looks for the
  // other save above it. One that is remembered above the account can still be told from it, and stays.
  const isOtherAbove = snapshot.xp >= memory.xp && memory.other !== null && memory.other > snapshot.xp;
  return isOtherAbove ? { ...own, other: memory.other, otherDay: memory.otherDay } : own;
}

// What is remembered once the snapshot is another save for certain: its experience, by which it is known again. One without
// experience must not wipe what was seen of that save before.
const asOther = (memory, snapshot) => (snapshot.xp === null ? memory : remembered(memory, snapshot, false));

// name: { ids, isSure, isOld, hasRival }. ids: the accounts the name may mean. isSure: RuneLite's settings give it to this one
//   alone, and were saved late enough to know. isOld: no account carries it any more. hasRival: another account may be meant.
// listed: what the list of worlds says of the world at that time: 'ordinary', 'hardcore', 'other', or null where it is not on
//   the list. Anything else is not listed either.
// isRefused: the world is a Hardcore one and the character is known to play in the main game.
// snapshot: { at, day, xp, skills }, when it was taken and what it shows, as sameSave() reads it. xp is null where it shows
//   none, and so is anything that is no number. skills is null where it names none, also where they are left out.
// memory: what is remembered of the account's own save, { xp, day, skills, other, otherDay } (save.js), or null.
// hiscores: { xp, skills, at }, what they gave for the account and when, or null. wasAsked: whether they were asked, answered
//   or not. Where isOutdated() says that the answer is too old, the caller says whether they were asked again.
// before: whether the snapshot this one follows on in the same sitting was the account's own: true or false. Anything else
//   says that it follows on none.
// isLongWithout: the sitting has shown no experience for so long that none is to be waited for.
// playsOther: whether another save of the account is known of that memory does not tell: RuneLite's settings have a profile of
//   another mode for it, or two were seen before what was remembered of it was given up.
// isVouched: whether the player said of this sitting that it is the account's own save.
// certain: what is remembered that is no guess, as memory has it: memory itself where it is left out.
// first: { xp, skills } of the first snapshot of the sitting this one is in, or null where that is this one.
// → { use: 'take' | 'refuse' | 'hold',
//     why: null for a take, else 'old-name', 'two-names', 'other-mode', 'hardcore-on-main', 'no-experience', 'experience',
//       'first-sight', 'in-doubt' or 'not-asked',
//     isTold: whether the hiscores decided it,
//     memory: what is remembered from here on, the same object where nothing was learned }.
export function whoseIs(asked) {
  const { listed, memory } = asked;
  // Experience that is no number must never become what is remembered: every snapshot after it would be held against it.
  // Skills that are left out are skills that are not named.
  const { xp, skills } = asked.snapshot;
  const given = { ...asked, snapshot: { ...asked.snapshot, xp: Number.isFinite(xp) ? xp : null, skills: skills ?? null } };
  const answer = byLines(given);
  // No other mode is played in a Hardcore world.
  if (answer.use !== 'take' || listed === 'hardcore' || isProved(given) || !mayBeOther(given)) return answer;
  if (given.snapshot.xp === null) return hold('no-experience', memory);
  return hold(memory === null ? 'first-sight' : 'in-doubt', memory);
}

// Whether the hiscores say for certain that a snapshot is of another save: it has clearly less than they had before it.
const isDenied = ({ snapshot, memory, hiscores }) =>
  hiscores !== null && sameSave(memory, { ...snapshot, hiscores }, null).own === false;

// Whether there is a sign that a snapshot may be of another save, of which nothing in it tells.
function mayBeOther(given) {
  const { listed, snapshot, memory, hiscores, before, playsOther } = given;
  const isFarAbove = memory !== null && hiscores === null && snapshot.xp - memory.xp > MOST_UNTOLD;
  return listed !== 'ordinary' || playsOther === true || before === false || isFarAbove || isDenied(given)
    || isOtherAlive(memory, snapshot.day) || (snapshot.xp !== null && hasLess(memory, snapshot));
}

// Whether something says for certain that a snapshot is of the account's own save. It takes what whoseIs() does.
// They can speak of somebody else who has the name now, so they deny neither the player nor what goes on from the account.
export function isProved(given) {
  const { snapshot, memory, certain = memory, first = null, hiscores, before, isVouched } = given;
  if (before === true || isVouched === true) return true;
  return !isDenied(given) && (isNear(certain, snapshot, first) || isNear(hiscores, snapshot, first, snapshot.at < hiscores?.at));
}

// The first line that fits, as the head of this file has them.
function byLines({ name, listed, isRefused, snapshot, memory, hiscores, wasAsked, before, isLongWithout }) {
  const isListed = listed === 'ordinary' || listed === 'hardcore';
  const hasNone = snapshot.xp === null;
  const follows = before === true || before === false ? before : null;
  const byExperience = (heard, after = follows) => sameSave(memory, { ...snapshot, hiscores: heard }, after);
  // Whether it goes on from what is remembered. sameSave() forgets the account after 60 days, so that a wrong answer does not
  // keep it out for good, and asks neither of these then. Here the player can say so, and the doubt is held however long ago.
  const goesOn = () => !hasLess(memory, snapshot) && follows !== false;
  const isTooOld = isOutdated(memory, { ...snapshot, hiscores });

  if (name.isOld) return refuse('old-name', memory);
  if (name.ids.length !== 1) return hold('two-names', memory);
  if (listed === 'other') return refuse('other-mode', name.hasRival ? memory : asOther(memory, snapshot));
  if (isRefused) return refuse('hardcore-on-main', memory);
  const isOrdinary = listed === 'ordinary';
  if (name.isSure && listed === 'hardcore') return take(asOwn(memory, snapshot));
  if (!name.isSure && name.hasRival) return hold('two-names', memory);
  if (hasNone && !isLongWithout && (memory !== null || isOrdinary)) return hold('no-experience', memory);

  if (isListed) {
    if (hasNone || (memory === null && !isOrdinary)) return take(asOwn(memory, snapshot));
    const isLess = hasLess(memory, snapshot);
    if (memory !== null && !isLess) {
      const isNext = name.isSure || follows !== false;
      const { own, known } = byExperience(null, name.isSure ? null : follows);
      if (own !== true || !isNext) return hold('experience', memory);
      if (!isOrdinary || snapshot.xp - memory.xp <= MOST_UNTOLD) return take(known);
      if (!wasAsked) return hold('not-asked', memory);
      return isTooOld || byExperience(hiscores).own === false ? hold('experience', memory) : take(known);
    }
    if (!isOrdinary) return hold('experience', memory);
    if (!wasAsked) return hold('not-asked', memory);
    if (isTooOld) return hold(memory === null ? 'first-sight' : 'experience', memory);
    const { own, isTold, known } = byExperience(hiscores);
    if (memory === null) return own === true ? take(known, isTold) : hold('first-sight', memory);
    if (isTold && own === false) return refuse('experience', known, true);
    return isTold && own === true && name.isSure ? take(asOwn(memory, snapshot), true) : hold('experience', memory);
  }

  if (!wasAsked) return hold('not-asked', memory);
  if (hasNone) return hold('no-experience', memory);
  if (isTooOld) return hold(memory === null ? 'first-sight' : 'experience', memory);
  if (memory === null) {
    // With nothing remembered sameSave() takes the first save it sees for the account. Here only the hiscores begin one, so
    // that a League does not. One they cannot tell from the account still does.
    const { own, isTold, known } = byExperience(hiscores);
    return own === true && isTold ? take(known, true) : hold('first-sight', memory);
  }
  const heard = byExperience(hiscores);
  const { own, isTold, known } = heard.own === null ? byExperience(null) : heard;
  if (own !== true) return refuse('experience', known, isTold);
  // The hiscores may call less than is remembered the account's own: then that was drawn from another save. Without their
  // word it is held. sameSave() would take it from their total alone, and for an account it has forgotten.
  return isTold || goesOn() ? take(known, isTold) : hold('experience', memory);
}
