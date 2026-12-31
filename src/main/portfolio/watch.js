// Follows each account from one snapshot of the exporter to the next, and writes down what GearScape sees of its
// gear: the Grand Exchange offers in the book, and while the player allows it the days the gear was used
// (portfolio/files.js). What that means is settled in shared/portfolio: book.js, use.js. Whose save a snapshot is of, and in
// which period of the character it was taken, is judged before it comes here (sync/judge.js): one that is not the account's own
// is written down nowhere.
//
// A snapshot comes every few seconds while the game is played, so one that says nothing new touches no file. Only
// memory holds what the snapshot before showed, the setups saved in RuneLite, and which blocks the snapshots lack: a
// restart starts them again.

import { NO_LOOK_YET, afterLook, onlyLookedEmpty } from '../../shared/portfolio/blank.js';
import { seeOffers } from '../../shared/portfolio/book.js';
import { dayOf, isDay } from '../../shared/portfolio/days.js';
import { followStock, withStock } from '../../shared/portfolio/stock.js';
import { observe } from '../../shared/portfolio/use.js';
import { AccountFileError } from '../accountFiles.js';
import { inLog } from '../inLog.js';

// Two snapshots further apart than this do not follow on each other: the player may have been away in between. The
// plugin writes the file of one who stands still only every two minutes, a few seconds late.
const GAP_MS = 150_000;
// For how long the exchange has to be watched until an offer that was there before that would have been seen.
const WATCHED_MS = 10 * 60 * 1000;
const NOT_WATCHED = Object.freeze({ periodId: null, ms: 0, at: null });

// The sections of an account that hold items.
const CONTAINERS = ['bank', 'inventory', 'equipment', 'storage'];
const idsIn = ({ value }) => value.items.map(({ id }) => id);

// The day a time falls on, null for one that no file could hold.
function dayAt(ms) {
  const day = dayOf(ms);
  return isDay(day) ? day : null;
}

const isSoonAfter = (last, at) => at >= last && at - last <= GAP_MS;
// Whether the snapshot of that world and time follows on `last`, { world, at } or null. An unknown world is never the
// same one.
const goesOn = (last, world, at) => last !== null && world !== null && world === last.world && isSoonAfter(last.at, at);

// The containers of the account by name that count for the gear it holds. After a League the plugin goes on giving the bank it
// saw there, with the time it had then. So one from before another save was last seen counts only where the judge took it from
// this snapshot all the same.
function containersOf(sections, { partial, strangeAt }) {
  const isOwn = (name, section) => section.at > strangeAt || Object.hasOwn(partial?.sections ?? {}, name);
  const found = CONTAINERS.map((name) => [name, sections?.[name]]);
  return Object.fromEntries(found.filter(([name, section]) => Array.isArray(section?.value?.items) && isOwn(name, section)));
}

// files: from createPortfolioFiles().
// isGear() → Promise of what is gear, (id) => boolean, or of null while the item data is not there.
// isOn(): whether the player lets GearScape note the days of use. The offers are seen either way.
// isKnown(id): whether the account store has that account now. One known by name only is folded into the account
//   RuneLite identifies, and a snapshot that had to wait must not start a file under the old id again.
// isSpokenFor(accountId, offer): whether the player said something of that offer of the account's book that the book does not
//   hold, as which market it was of. Such an offer never makes room for a new one (book.js). Unless given, none is.
// onCut(account, restId, firstId): told of each offer that a new period cut in two (book.js), by the ids of its two records.
//   The records alone do not show it, so this comes before the book is written, and whoever is told has to know it at once.
// onWatched(account, { periodId, at }): told whenever the exchange was watched for ten more minutes in that period, with the time
//   of the look that made it ten.
// onSeen(account): told once the book is written, where the look changed something of it or the slots show something else than before.
// countedOf(accountId, book): → the offers of that account's book that changed how many of an item it has (countedOffers() in
//   shared/portfolio/aside.js). Unless given, those the player did not leave out.
export function createGearWatch({
  files, isGear, isOn, isKnown, isSpokenFor = () => false, countedOf = (_accountId, { offers }) => offers.filter(({ counted }) => counted !== 'no'),
  onCut = () => {}, onWatched = () => {}, onSeen = () => {},
}) {
  if (typeof files?.book?.change !== 'function' || typeof files?.use?.change !== 'function') {
    throw new TypeError('createGearWatch: files must be the files of the portfolio');
  }
  for (const [name, given] of Object.entries({ isGear, isOn, isKnown, isSpokenFor, countedOf, onCut, onWatched, onSeen })) {
    if (typeof given !== 'function') throw new TypeError(`createGearWatch: ${name} must be a function`);
  }

  // account id → what this run knows of it:
  //   turn: settles when the snapshot before is done with.
  //   exchange: { world, at, offers, sections, isFirst } of the newest snapshot whose offers were written down, or null.
  //     sections: what the account held then. isFirst: it followed on none itself.
  //   blank: when the Grand Exchange last looked empty (blank.js). Another save in between changes nothing of it.
  //   periodId: the period of the character at the newest look of which one was known, or null.
  //   watched: { periodId, ms, at }, for how long the exchange was watched in that period since it was last told, and when the
  //     newest look was from which that goes on, or null.
  //   setups: the ones saved in RuneLite, null when the snapshot does not say. leftOut: see leftOut().
  const accounts = new Map();

  function heldOf(id) {
    if (!accounts.has(id)) {
      accounts.set(id, { turn: Promise.resolve(), exchange: null, blank: NO_LOOK_YET, periodId: null, watched: NOT_WATCHED, setups: null, leftOut: null });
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

  // Whoever is told is called at once, and neither holds up nor breaks what is done here.
  async function tell(whom, ...given) {
    try {
      await whom(...given);
    } catch (error) {
      console.error('What was seen of the exchange was not passed on:', inLog(error));
    }
  }

  // Empty slots prove no watching: after a login all of them look so. So only the time between two looks that showed an offer
  // counts, in one world or in two.
  function keepWatching(account, held, { at, offers }, periodId) {
    const { watched } = held;
    const known = watched.periodId === periodId ? watched : NOT_WATCHED;
    const shows = offers.length > 0;
    const ms = known.ms + (shows && known.at !== null && isSoonAfter(known.at, at) ? at - known.at : 0);
    held.watched = { periodId, ms: ms < WATCHED_MS ? ms : 0, at: shows ? at : null };
    if (ms >= WATCHED_MS) tell(onWatched, account, { periodId, at });
  }
  const stopWatching = (held) => {
    held.watched = { ...held.watched, at: null };
  };

  // Writes down what the snapshot shows of the exchange.
  // period: { id, since } of the character at that time, null where none is known. since: when it began, null where it reaches
  //   back to the beginning.
  async function look(account, held, { at, world, offers }, period, isGearId) {
    // In another period the character can play in another market. No record of the one before runs on into it, and an offer is
    // not seen to begin by the looks from before. After a restart only the time tells, and where the clock is set back only the id.
    const isNew = period !== null && held.periodId !== null && period.id !== held.periodId;
    const since = period?.since ?? null;
    const isFromBefore = (offer) => isNew || (since !== null && at >= since && offer.at < since);
    const { exchange, blank } = held;
    const last = !isNew && goesOn(exchange, world, at) ? exchange : null;
    const seen = { at, offers, before: last?.offers ?? null };
    const follows = {
      before: seen.before, loginBefore: last?.isFirst ?? false, mayStillStand: (offer) => onlyLookedEmpty(blank, offer, seen),
      isSpokenFor: (offer) => isSpokenFor(account.id, offer), isFromBefore, onCut: (restId, firstId) => tell(onCut, account, restId, firstId),
    };
    // The look before says how many there were before an offer was given. One just after a login shows every slot empty.
    const { sections } = account;
    const before = last === null || (last.isFirst && last.offers.length === 0) ? null : last;
    let isNews = JSON.stringify(offers) !== JSON.stringify(exchange?.offers ?? null);
    const isWritten = await changeBook(account, (stored, newId) => {
      // Another period can be another market, and nothing is counted from the one into the other.
      const kept = Object.entries(stored.stock ?? {}).filter(([, start]) => !isFromBefore(start));
      const book = withStock(stored, Object.fromEntries(kept));
      // How many there are is followed for gear, which is what Bank counts.
      const next = followStock(seeOffers(book, { at, offers }, { ...follows, newId }), book, { at, offers, sections }, {
        before, isBlank: last === null && offers.length === 0, isGear: isGearId, countedOf: (some) => countedOf(account.id, some),
      });
      isNews ||= next !== stored;
      return next;
    });
    // A snapshot the book does not know of is not the one before the next.
    if (!isWritten) {
      stopWatching(held);
      return;
    }
    Object.assign(held, { exchange: { world, at, offers, sections, isFirst: last === null }, blank: afterLook(blank, seen), periodId: period?.id ?? held.periodId });
    if (period === null) stopWatching(held);
    else keepWatching(account, held, seen, period.id);
    if (isNews) tell(onSeen, account);
  }

  async function take(account, held, { timestamp: at, live }, verdict) {
    const day = Number.isSafeInteger(at) ? dayAt(at) : null;
    if (day === null) return;
    // What the slots showed before another save, or before one that nobody can tell, is not what this account had just now.
    if (verdict.use !== 'take') {
      held.exchange = null;
      stopWatching(held);
      return;
    }

    const isGearId = await isGear();
    if (isGearId === null) {
      stopWatching(held);
      return;
    }
    if (live.offers !== null) await look(account, held, { at, world: live.world, offers: live.offers }, verdict.period, isGearId);
    if (!isOn()) return;

    const containers = containersOf(account.sections, verdict);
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
    await changeUse(account, (use) => observe(use, reading, { isGear: isGearId }));
  }

  // account: as the store has it, with this snapshot in it where that was taken. snapshot: as parseExporterSnapshot() gives it
  // (sync/exporter.js). verdict: what the judge made of it (sync/judge.js), of which this takes { use, partial, period, strangeAt }.
  // → a promise, settled once all of it is on disk that could be. It rejects only with a mistake in the code.
  function seen(account, snapshot, verdict) {
    const held = heldOf(account.id);
    held.setups = snapshot.live.setups;
    held.leftOut = snapshot.live.leftOut;
    const run = held.turn.then(() => take(account, held, snapshot, verdict));
    held.turn = run.catch(() => {}); // whoever called is told; the snapshots behind it go on
    return run;
  }

  // → [{ name, ids }] of the newest snapshot of that account, null where none has said.
  const setupsOf = (accountId) => accounts.get(accountId)?.setups ?? null;

  // → which of the blocks 'inventory', 'equipment' and 'combat' the newest snapshot of that account does not have, as they
  // are turned off in the plugin: without all three no day of use is noted. null where no snapshot was seen.
  const leftOut = (accountId) => accounts.get(accountId)?.leftOut ?? null;

  // → the filled slots of the Grand Exchange at the newest look at that account, with what of an offer is not bought or sold yet, null where
  // this run saw none. The book has only those of which something is done.
  const slotsOf = (accountId) => accounts.get(accountId)?.exchange?.offers ?? null;

  return { seen, setupsOf, leftOut, slotsOf };
}
