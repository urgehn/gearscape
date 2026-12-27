// Follows each account from one snapshot of the exporter to the next, and writes down what GearScape sees of its
// gear: the Grand Exchange offers in the book, and while the player allows it the days the gear was used
// (portfolio/files.js). What that means is settled in shared/portfolio: save.js, book.js, use.js.
//
// A snapshot comes every few seconds while the game is played, so one that says nothing new touches no file. Only
// memory holds what the snapshot before showed and whose save it was, the setups saved in RuneLite, and which blocks
// the snapshots lack: a restart starts them again.

import { NO_LOOK_YET, afterLook, onlyLookedEmpty } from '../../shared/portfolio/blank.js';
import { seeOffers } from '../../shared/portfolio/book.js';
import { dayOf, isDay } from '../../shared/portfolio/days.js';
import { ownSaveFrom, lacksSkill, sameSave } from '../../shared/portfolio/save.js';
import { observe, setSave } from '../../shared/portfolio/use.js';
import { AccountFileError } from '../accountFiles.js';
import { inLog } from '../inLog.js';

// Two snapshots further apart than this do not follow on each other: the player may have been away in between. The
// plugin writes the file of one who stands still only every two minutes, a few seconds late.
const GAP_MS = 150_000;

// The experience moves with every snapshot while the player trains. What the file says of it may be this far behind:
// it is a little less than the account has, and what lacks some of that is of another save all the same.
const BEHIND_XP = 100_000;

// The sections of an account that hold items.
const CONTAINERS = ['bank', 'inventory', 'equipment', 'storage'];
const idsIn = ({ value }) => value.items.map(({ id }) => id);

// The day a time falls on, null for one that no file could hold.
function dayAt(ms) {
  const day = dayOf(ms);
  return isDay(day) ? day : null;
}

const isFar = (a, b) => a !== b && (a === null || b === null || Math.abs(a - b) >= BEHIND_XP);
// The file says more than the account has: that was of another save, and the account would be refused by it after a restart.
const isTooHigh = (stored, save) => stored.xp > save.xp || lacksSkill(stored.skills, save.skills);
const isBehind = (stored, save) => stored === null || stored.day !== save.day || stored.otherDay !== save.otherDay
  || isFar(stored.xp, save.xp) || isFar(stored.other, save.other) || isTooHigh(stored, save)
  || (stored.skills === null) !== (save.skills === null);

// Whether the snapshot of that world and time follows on `last`, { world, at } or null. An unknown world is never the
// same one.
const goesOn = (last, world, at) =>
  last !== null && world !== null && world === last.world && at >= last.at && at - last.at <= GAP_MS;

// files: from createPortfolioFiles().
// isGear() → Promise of what is gear, (id) => boolean, or of null while the item data is not there.
// isOn(): whether the player lets GearScape note the days of use. The offers are seen either way.
// isKnown(id): whether the account store has that account now. One known by name only is folded into the account
//   RuneLite identifies, and a snapshot that had to wait must not start a file under the old id again.
// onSettled(accountId, { at, own, by }): told whose save the snapshot of that time is of, as soon as that is known, and by whom:
//   'hiscores', 'guess', or 'player' after claim(). Not told where nobody can say.
// isSpokenFor(accountId, offer): whether the player said something of that offer of the account's book that the book does not
//   hold, as which market it was of. Such an offer never makes room for a new one (book.js). Unless given, none is.
export function createGearWatch({ files, isGear, isOn, isKnown, onSettled = () => {}, isSpokenFor = () => false }) {
  if (typeof files?.book?.change !== 'function' || typeof files?.use?.change !== 'function') {
    throw new TypeError('createGearWatch: files must be the files of the portfolio');
  }
  for (const [name, given] of Object.entries({ isGear, isOn, isKnown, onSettled, isSpokenFor })) {
    if (typeof given !== 'function') throw new TypeError(`createGearWatch: ${name} must be a function`);
  }

  // account id → what this run knows of it:
  //   turn: settles when the snapshot before is done with.
  //   save: what is known of the account's own save (save.js), undefined until its file was read.
  //   last: { world, at, own, isTold, seen }, whose save the newest snapshot was of that could be told, whether the hiscores
  //     told it, and what it was judged by, for claim(). Or null.
  //   unsure: { save }, what was known of it before the first snapshot that was judged without the hiscores; null once
  //     they answered.
  //   strangeAt: the time of the newest thing seen of another save.
  //   exchange: { world, at, offers, isFirst } of the newest snapshot whose offers were written down, or null.
  //     isFirst: it followed on none itself.
  //   blank: when the Grand Exchange last looked empty (blank.js). Another save in between changes nothing of it.
  //   setups: the ones saved in RuneLite, null when the snapshot does not say. leftOut: see leftOut().
  const accounts = new Map();

  function heldOf(id) {
    if (!accounts.has(id)) {
      accounts.set(id, {
        turn: Promise.resolve(), save: undefined, last: null, unsure: null, strangeAt: 0, exchange: null, blank: NO_LOOK_YET, setups: null, leftOut: null,
      });
    }
    return accounts.get(id);
  }

  // → whether `work` went through. A file that cannot be used now is no loss: the next snapshot says the same.
  async function quietly(work) {
    try {
      await work();
      return true;
    } catch (error) {
      if (error instanceof AccountFileError) return false;
      throw error;
    }
  }

  const changeBook = (account, fn) =>
    quietly(() => files.book.change(account, (book, { newId }) => ({ book: isKnown(account.id) ? fn(book, newId) : book })));
  const changeUse = (account, fn) =>
    quietly(() => files.use.change(account, (use) => ({ use: isKnown(account.id) ? fn(use) : use })));

  // The save goes to the file with whatever else is new, and by itself only when the file is far behind.
  function withSave(before, after, save) {
    if (save === null || (after === before && !isBehind(before.save, save))) return after;
    return setSave(after, save);
  }

  // The containers of the account by name. After a League the plugin goes on giving the bank it saw there, with
  // the time it had then.
  function containersOf(sections, since) {
    const found = CONTAINERS.map((name) => [name, sections?.[name]]);
    return Object.fromEntries(found.filter(([, section]) => Array.isArray(section?.value?.items) && section.at > since));
  }

  // → whether it is known what the account's own save is like. That is read once, and moves on in memory.
  async function knowsSave(account, held) {
    if (held.save !== undefined) return true;
    return quietly(async () => {
      held.save = (await files.use.get(account)).save;
    });
  }

  // Without the hiscores a League can pass for the account, and the account for a League. So what was made of the
  // snapshots until they answered is judged anew, from where it started. What was written down meanwhile stays.
  function heedHiscores(held, hiscores) {
    if (hiscores === null) {
      held.unsure ??= { save: held.save };
    } else if (held.unsure !== null) {
      Object.assign(held, { save: held.unsure.save, last: null, unsure: null });
    }
  }

  // Whoever is told neither holds up nor breaks what is done here.
  async function tellSettled(...given) {
    try {
      await onSettled(...given);
    } catch (error) {
      console.error('Whose save a snapshot is of was not passed on:', inLog(error));
    }
  }

  // guesser: who it is that answers where the hiscores do not.
  async function take(account, held, snapshot, hiscores, guesser = 'guess') {
    const { timestamp: at, live } = snapshot;
    const day = Number.isSafeInteger(at) ? dayAt(at) : null;
    if (day === null) return;

    // Without its file it cannot be told whose save this is, and nothing of another one may be written down.
    if (!(await knowsSave(account, held))) return;
    heedHiscores(held, hiscores);
    // The save stays the same as long as the player stays in the world. After a break it may be another one there.
    const before = goesOn(held.last, live.world, at) ? held.last.own : null;
    const { own, isTold, known } = sameSave(held.save, { xp: live.xp, skills: live.skills, day, at, hiscores }, before);
    held.save = known;
    if (live.xp !== null && own !== null) {
      held.last = { world: live.world, at, own, isTold, seen: { account, snapshot, day, hiscores } };
      tellSettled(account.id, { at, own, by: isTold ? 'hiscores' : guesser });
    }
    // What may be of another save is treated as if it were.
    if (own !== true) {
      held.exchange = null;
      held.strangeAt = Math.max(at, ...Object.values(containersOf(account.sections, 0)).map((container) => container.at));
      await changeUse(account, (use) => withSave(use, use, known));
      return;
    }

    const isGearId = await isGear();
    if (isGearId === null) return;

    if (live.offers !== null) {
      const { world, offers } = live;
      const last = goesOn(held.exchange, world, at) ? held.exchange : null;
      const look = { at, offers, before: last?.offers ?? null };
      const follows = {
        before: look.before, loginBefore: last?.isFirst ?? false, mayStillStand: (offer) => onlyLookedEmpty(held.blank, offer, look),
        isSpokenFor: (offer) => isSpokenFor(account.id, offer),
      };
      const seen = await changeBook(account, (book, newId) => seeOffers(book, { at, offers }, { ...follows, isGear: isGearId, newId }));
      // A snapshot the book does not know of is not the one before the next.
      if (seen) Object.assign(held, { exchange: { world, at, offers, isFirst: last === null }, blank: afterLook(held.blank, look) });
    }

    const containers = containersOf(account.sections, held.strangeAt);
    const reading = {
      day,
      worn: live.worn,
      carried: live.carried,
      fighting: live.fighting,
      held: Object.values(containers).flatMap(idsIn),
      inBank: containers.bank === undefined ? null : idsIn(containers.bank),
      bankDay: dayAt(containers.bank?.at),
      bankIsLive: live.bankIsLive,
    };
    await changeUse(account, (use) => withSave(use, isOn() ? observe(use, reading, { isGear: isGearId }) : use, known));
  }

  // account: as the store has it with this snapshot in it. snapshot: as parseExporterSnapshot() gives it
  // (sync/exporter.js). hiscores: { xp, skills, at }, the experience they gave for the account and when they answered
  // (save.js), or null where they were asked and gave nothing.
  // → a promise, settled once all of it is on disk that could be. It rejects only with a mistake in the code.
  function seen(account, snapshot, { hiscores }) {
    const held = heldOf(account.id);
    held.setups = snapshot.live.setups;
    held.leftOut = snapshot.live.leftOut;
    const run = held.turn.then(() => take(account, held, snapshot, hiscores));
    held.turn = run.catch(() => {}); // whoever called is told; the snapshots behind it go on
    return run;
  }

  // → [{ name, ids }] of the newest snapshot of that account, null where none has said.
  const setupsOf = (accountId) => accounts.get(accountId)?.setups ?? null;

  // → which of the blocks 'inventory', 'equipment' and 'combat' the newest snapshot of that account does not have, as they
  // are turned off in the plugin: without all three no day of use is noted. null where no snapshot was seen.
  const leftOut = (accountId) => accounts.get(accountId)?.leftOut ?? null;

  // → whether the newest snapshot of this run was taken for another save than the account's own, so that nothing of it is
  // recorded: 'told' where the hiscores decided it, 'guessed' where it is only not like what is remembered, else false.
  function isOther(accountId) {
    const last = accounts.get(accountId)?.last;
    if (last?.own !== false) return false;
    return last.isTold ? 'told' : 'guessed';
  }

  // The player says that the newest snapshot of this run is of the account's own save. What was taken for that until now is
  // the other one from here on, and the snapshot is gone through once more: what it shows was left out.
  // → Promise<boolean>: false where there is nothing to correct, or where the hiscores know better.
  function claim(accountId) {
    const held = accounts.get(accountId);
    if (held === undefined) return Promise.resolve(false);
    const run = held.turn.then(async () => {
      if (isOther(accountId) !== 'guessed') return false;
      const { account, snapshot, day, hiscores } = held.last.seen;
      const save = ownSaveFrom(held.save, { xp: snapshot.live.xp, skills: snapshot.live.skills, day });
      // Should the hiscores answer later, they judge from here.
      Object.assign(held, { save, unsure: held.unsure === null ? null : { save }, last: null, strangeAt: 0 });
      await take(account, held, snapshot, hiscores, 'player');
      return true;
    });
    held.turn = run.catch(() => {});
    return run;
  }

  return { seen, setupsOf, leftOut, isOther, claim };
}
