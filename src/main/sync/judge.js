// Whose save each file of the exporter shows, asked once and before anything of it is stored. The name of a file says whose it
// may be (names.js), and the experience in it whether it is (shared/market/whose.js). Here the two are put together with what
// is remembered of the account, what the hiscores said and what the player said, and the answer is written into the market
// file of the account. Whoever stores something of a snapshot goes by this one answer, so no two of them can disagree.
//
//   take     the snapshot is the account's own save.
//   refuse   it is another save for certain, or the file of nobody.
//   hold     it cannot be told yet. It stays out like a refusal, and nothing is learned from it.
//
// A name never settles by itself whose save it is, and where the account is not certain the snapshot is held: it is not given
// to the one that seems the likeliest.
//
// The same snapshot gets the same answer, the very same object, until something it hangs on is another one: the settings of
// RuneLite, an answer of the hiscores, a word of the player, or whether the time is known. While a file that is needed cannot
// be read, it is tried again each time.
//
// An older copy. The plugin puts its last copy of each container into every file of a name, also where that copy is of a League
// or of whoever had the name before. So a copy that is not from this row of taken snapshots stays out (withoutCopies) where
// there is reason to think of another save: one was seen of this account at any time (strangeAt), RuneLite has a profile of
// another mode for it, or what is remembered of it cannot be read. With a profile alone a copy may still fill what the account
// does not have, since most players with one have not been in a League for months.
//
// Where the character plays is settled in the same go (shared/market/settle.js), and only by a snapshot that is taken: one that
// is refused or held opens no period and raises no doubt. A sight proves a market where the character was seen in two places
// during one stay in the world. A stay is a row of snapshots of one name and account in one world, each going on from the
// experience of the one before, so two characters who stood in two places are no walk. RuneLite's history, or a sure snapshot,
// from before Hardcore Worlds opened proves a main as well. A character known for a main takes nothing from a Hardcore world.
//
// Before a character is first taken for a main, the notes of the Grand Exchange are asked for a Hardcore world. The version
// before wrote them, when it took everybody for a main. While they cannot be read nothing is settled that way.
//
// Every call waits for the one before it: a snapshot is judged by what the last one left behind.

import { normaliseRsn } from '../../shared/account.js';
import { isClockOff, marketNow, noteClockOff, oneCharacter, withFields } from '../../shared/market/file.js';
import { SURELY_BEFORE } from '../../shared/market/markets.js';
import { earlierHardcore, settle, settleByHistory } from '../../shared/market/settle.js';
import { asOwn, hasLess, isProved, whoseIs } from '../../shared/market/whose.js';
import { signOf, worldAt } from '../../shared/market/worlds.js';
import { dayOf } from '../../shared/portfolio/days.js';
import { HEARD_FOR_MS, isOtherAlive, isOutdated, sameSave } from '../../shared/portfolio/save.js';
import { AccountFileError } from '../accountFiles.js';
import { inLog } from '../inLog.js';
import { withoutCopies } from './exporter.js';
import { experienceOf } from './hiscores.js';
import {
  HISCORES_LAG_XP, SITTING_GAP_MS, createNames, isTime, memoryIn, withApart, withJoined, withWord, withWriters, withoutWord,
} from './names.js';

const RSN_PREFIX = 'rsn:';
// For how long a sitting has to show no experience before none is waited for. The first moments after a login show none.
const LONG_WITHOUT_MS = 10 * 60_000;
// What a character may gain between two looks at it that are close to each other.
const LITTLE_XP = 100_000;
// With how much experience at most a character can have been started anew.
const NEW_XP = 100_000;
// Nothing went before: no snapshot of this name that showed experience, no row of taken ones, none that was held, and no stay
// in a world.
// Why a snapshot is held where it may be somebody else's. The other reasons only wait for more of the same character.
const WHOSE_UNKNOWN = ['two-names', 'experience', 'first-sight', 'in-doubt'];

const NOTHING_BEFORE = Object.freeze({ last: null, row: null, held: null, strangeAt: 0, stay: null });

const isListed = (listed) => listed === 'ordinary' || listed === 'hardcore';
const shownIn = ({ timestamp, live }) => ({ at: timestamp, day: dayOf(timestamp), xp: live.xp, skills: live.skills });

// The time of the newest thing in a snapshot. A container can be dated after the snapshot it lies in.
const newestIn = ({ timestamp, partial }) =>
  Math.max(timestamp, ...Object.values(partial.sections).map(({ at }) => at).filter(isTime));

// The piece of the map the player stands in, where that can prove a market (signOf() in worlds.js), else null.
const placeIn = ({ outside, tutorial, region }) => (outside === true && tutorial === false ? region : null);

// By how much the second lies above the first in experience: by the totals where both name one, else by the skills both name.
// null where there is nothing to compare.
function gainOf(before, after) {
  if (before.xp !== null && after.xp !== null) return after.xp - before.xp;
  const shared = Object.keys(before.skills ?? {}).filter((name) => Object.hasOwn(after.skills ?? {}, name));
  return shared.length === 0 ? null : shared.reduce((sum, name) => sum + after.skills[name] - before.skills[name], 0);
}

// Whether a snapshot can be the next one of a character that was seen a moment ago.
const isNextOf = (before, shown) => shown.xp !== null && !hasLess(before, shown) && shown.xp - before.xp <= LITTLE_XP;

// An answer of the hiscores as it is held against what is remembered: without a total where they do not rank it, since the sum
// of the skills they do rank is none.
function readAnswer(partial) {
  const said = experienceOf(partial);
  if (said === null) return null;
  const { value, at } = partial.sections.skills;
  return { heard: { ...said, at }, compared: { xp: Number.isFinite(value.overall?.xp) ? said.xp : null, skills: said.skills } };
}

// store: the accounts (accountStore.js), read already. markets: their market files (market/store.js), loaded.
// useOf(account) → a promise of what the version before remembered of an account's save, in its file of gear use, or null. It is
//   asked where the market file has none, once.
// hasRecords(account) → a promise of whether anything of its trading was ever written down.
// sightsOf(account) → a promise of what the notes of the Grand Exchange say of it, as readNotes() gives it (shared/exchange/notes.js).
// worlds: the list of worlds (shared/market/worlds.js). clock: { now() → what time it is for certain, null where nobody knows,
//   isWrong() → whether the clock of this computer is known to be wrong } (main/clock.js). now() → the time by that clock.
// onSettled(accountId, { at, own, by }): whose a snapshot of that time was, by 'hiscores', 'player' or 'guess', once it was
//   written down. Nobody is told of a snapshot that is held.
export function createJudge({
  store, markets, useOf, hasRecords, sightsOf, worlds = { worldAt, signOf }, clock, now = Date.now, onSettled = () => {},
} = {}) {
  const parts = [useOf, hasRecords, sightsOf, worlds?.worldAt, worlds?.signOf, clock?.now, clock?.isWrong, now, onSettled];
  if (parts.some((part) => typeof part !== 'function')) {
    throw new TypeError('createJudge: expected the uses of the gear, the records, the notes, the worlds, a clock and somebody to tell');
  }
  const names = createNames({ store, markets, now });

  // Name -> the newest snapshot of it that was judged:
  //   snapshot, name, ids: the accounts it may be of. verdict: the answer. isTold: whether the hiscores gave it.
  //   listed: of what kind its world was. isUnknown: whether a file that was needed could not be read.
  //   stamp: what the answer hung on. before, after: what went before it (followOn), without it and with it.
  const seen = new Map();
  // Account id -> { askedAt: when the hiscores were asked last in this run, null for not yet, hiscores: { xp, skills, at, table } | null,
  //   use: what useOf() gave, undefined until it did, unsure: { memory, isProved: true } | null, turn: how often any of it changed,
  //   isUsed: whether it ever traded, as far as that was asked, sights: what the notes say, null until they were read,
  //   unproved: [{ after, by }], when its snapshots were taken while nobody knew what time it is }.
  // unsure: what was remembered before a snapshot was taken that something can still speak against, and whether anything proved it
  // (unsureAfter). Once the hiscores answer, or the settings name another mode where nothing did, it is judged from there on:
  // what was taken can be a League, and would speak for itself. What nothing proved stands in the market file instead (guess), since
  // it is no more certain after a restart: unsureOf().
  const states = new Map();
  let otherModes = new Set(); // the numbers RuneLite has a profile of another mode for
  let older = new Set(); // the numbers RuneLite's history has a trade of from before Hardcore Worlds opened
  let turn = 0; // how often the settings or a word of the player changed
  let line = Promise.resolve();

  function inLine(work) {
    const done = line.then(work);
    line = done.catch(() => {}); // a mistake in one does not stop the next one
    return done;
  }

  function stateOf(id) {
    if (!states.has(id)) {
      states.set(id, {
        askedAt: null, hiscores: null, use: undefined, unsure: null, turn: 0, isUsed: true, sights: null, unproved: [],
      });
    }
    return states.get(id);
  }

  function unsureOf(id) {
    const { guess } = markets.held(id);
    return guess === null ? stateOf(id).unsure : { memory: guess.before, isProved: false };
  }

  // What the market file keeps of it: the object that is there already where nothing changed.
  function guessOf(unsure, kept) {
    if (unsure === null || unsure.isProved) return null;
    return kept !== null && kept.before === unsure.memory ? kept : { before: unsure.memory };
  }

  // Reads what is remembered of an account where that is not done.
  async function read(id, rsn) {
    if (!markets.isLoaded(id)) await markets.know({ id, rsn });
    const state = stateOf(id);
    if (!markets.isLoaded(id) || markets.held(id).save !== null || state.use !== undefined) return;
    try {
      state.use = (await useOf({ id, rsn })) ?? null;
    } catch (error) {
      if (!(error instanceof AccountFileError)) throw error;
    }
  }

  // Whether all that may be remembered of an account was read, which read() ends with. Nothing remembered is something else
  // than not known.
  const isKnown = (id) => markets.held(id).save !== null || stateOf(id).use !== undefined;
  const memoryOf = (id) => markets.held(id).save ?? stateOf(id).use ?? memoryIn(markets.held(id), store.get(id));
  const wordOf = (id, name) => {
    const { names: said } = markets.held(id);
    return Object.hasOwn(said, name) ? said[name].word : null;
  };

  // Changes the market file of an account. One that cannot be read stays as it is, and the answer stands without it.
  async function write(account, fn) {
    if (!markets.isLoaded(account.id)) return;
    try {
      await markets.change(account, fn);
    } catch (error) {
      if (!(error instanceof AccountFileError)) throw error;
    }
  }

  // Whoever is told neither holds up nor breaks what is done here.
  function tell(id, news) {
    const failed = (error) => console.error('Whose save a snapshot was could not be passed on:', inLog(error));
    try {
      Promise.resolve(onSettled(id, news)).catch(failed);
    } catch (error) {
      failed(error);
    }
  }

  // --- where the character plays -------------------------------------------------------------------

  // A trade from before Hardcore Worlds opened makes a main, also of one that nobody plays. It is an account that is there: a
  // file for one the player removed would be of nobody.
  async function settleOlder(ids = older) {
    if (clock.now() === null) return;
    for (const id of ids) {
      if (!older.has(id) || store.get(id) === null || !markets.isLoaded(id) || markets.held(id).periods.length > 0) continue;
      await write({ id }, (file, tools) => settleByHistory(file, { at: now() }, tools));
    }
  }

  // Reads what the notes say of an account, once in a run. → whether they were read.
  async function readSights(account) {
    const state = stateOf(account.id);
    if (state.sights !== null) return true;
    try {
      state.sights = await sightsOf(account);
      return true;
    } catch (error) {
      console.error('The notes of the Grand Exchange could not be read for the market of an account:', inLog(error));
      return false;
    }
  }

  // Whether all that is known of the market is that the player once said the main game. They were not asked yet about what the
  // notes may say of the time before.
  const isFirstWord = ({ periods, events }) =>
    periods.length === 1 && periods[0].market === 'main' && periods[0].basis === 'player' && events.length === 0;

  async function lookBack(account) {
    if (!markets.isLoaded(account.id) || !isFirstWord(markets.held(account.id)) || !(await readSights(account))) return;
    await write(account, (file, tools) => {
      if (!isFirstWord(file)) return file;
      // What was seen after the word is not of the time before. When that was is not known where the clock was wrong.
      const { by } = file.periods[0].from;
      const sights = stateOf(account.id).sights.filter(({ at }) => at <= by || isClockOff(file, by));
      return earlierHardcore(file, sights, tools);
    });
  }

  // The stay of a character in a world with this snapshot in it: { id, world, until, xp, skills, place, isMoved }, null where it
  // shows too little. place: where it was last seen outside. isMoved: whether that was in two places.
  function stayWith({ stay }, id, { timestamp: at, live, loggedIn }) {
    if (id === null || !loggedIn || live.world === null || live.xp === null) return null;
    const goesOn = stay !== null && stay.id === id && stay.world === live.world && at >= stay.until && at - stay.until <= SITTING_GAP_MS
      && isNextOf(stay, live);
    const here = placeIn(live);
    const before = goesOn ? stay : { place: null, isMoved: false };
    return {
      id, world: live.world, until: at, xp: live.xp, skills: live.skills, place: here ?? before.place,
      isMoved: before.isMoved || (here !== null && before.place !== null && here !== before.place),
    };
  }

  // What a snapshot says of the market of an account, as settle() takes it. isOlder: whether it proves by its time alone that the
  // character is older than Hardcore Worlds.
  function sightOf(snapshot, stay, { said, listed, id, memory }) {
    const { timestamp: at, live } = snapshot;
    const { isUsed } = stateOf(id);
    const [time, isSure] = [clock.now(), said.isSure && !id.startsWith(RSN_PREFIX)];
    const isSmall = memory !== null && memory.xp <= NEW_XP && live.xp !== null && live.xp <= NEW_XP;
    const { proves } = worlds.signOf({ ...live, at, now: time, moved: stay?.isMoved === true });
    return {
      at,
      sign: proves,
      isOlder: time !== null && isSure && listed !== 'other' && at < SURELY_BEFORE,
      isSmall,
      isNewCharacter: isSmall && !isUsed,
      // It takes two snapshots of this run to prove a market, so none that lay there when GearScape started does.
      wasThere: false,
    };
  }

  // The market file with what a sight says. → { file, isFirstMain: whether that made it a main where nothing was settled }.
  function settledBy(before, sight, tools) {
    const file = sight.isOlder ? settleByHistory(before, sight, tools) : before;
    const { file: settled } = settle(file, sight, tools);
    return { file: settled, isFirstMain: file.periods.length === 0 && marketNow(settled) === 'main' };
  }

  // The same with what the notes say, of an account whose notes were read.
  function settled(file, sight, id, tools) {
    const { file: next, isFirstMain } = settledBy(file, sight, tools);
    return isFirstMain ? earlierHardcore(next, stateOf(id).sights ?? [], tools) : next;
  }

  // What nothing is written of needs no name.
  const UNWRITTEN = { newId: () => '' };

  // Reads what a sight hangs on beside the market file. → whether anything is new since, so that it has to be decided again.
  async function learn({ snapshot, id, sight }) {
    if (id === null || !markets.isLoaded(id)) return false;
    const [account, state, file] = [{ id, rsn: snapshot.rsn }, stateOf(id), markets.held(id)];
    if (sight.isSmall && sight.sign === 'hardcore' && marketNow(file) === 'main') {
      const isUsed = await hasRecords(account).catch((error) => {
        console.error('The records of an account could not be read for its market:', inLog(error));
        return true;
      });
      const isNew = isUsed !== state.isUsed;
      state.isUsed = isUsed;
      return isNew;
    }
    if (sight.sign !== 'main' || state.sights !== null || !settledBy(file, sight, UNWRITTEN).isFirstMain) return false;
    return readSights(account);
  }

  // The period of the market a snapshot is of that was taken just now.
  function periodOf(id) {
    const present = markets.isLoaded(id) ? markets.held(id).periods.at(-1) : undefined;
    if (present === undefined || present.to !== null) return null;
    return { id: present.id, since: present.from.after === null ? null : present.from.by };
  }

  // When snapshots of an account were taken while nobody knew what time it is, with this one. Those near to each other are one
  // span. Once the time is known, those before it were taken by a clock that was right.
  function unprovedWith(id, at) {
    const { unproved } = stateOf(id);
    if (clock.now() !== null) return [];
    const last = unproved.at(-1);
    const isNear = last !== undefined && at >= last.after && at - last.by <= SITTING_GAP_MS;
    return isNear ? [...unproved.slice(0, -1), { after: last.after, by: Math.max(last.by, at) }] : [...unproved, { after: at, by: at }];
  }

  // --- one snapshot --------------------------------------------------------------------------------

  // Whether that answer of the hiscores says for certain that a snapshot is not of the account.
  const isRuledOut = (shown, hiscores) => sameSave(null, { ...shown, hiscores }, null).own === false;

  // The snapshot this one follows on under its name, in the same world, or null.
  function followed({ last }, { timestamp: at, live }) {
    const isNext = last !== null && last.world !== null && last.world === live.world && at >= last.at && at - last.at <= SITTING_GAP_MS;
    return isNext ? last : null;
  }

  // What a snapshot is taken for, with nothing written. before: what went before it.
  // vouchedFor: the id of an account, for what it would be if the player said now that it is that one's own save.
  function decide(snapshot, before, vouchedFor = null) {
    const shown = shownIn(snapshot);
    const said = names.nameOf(snapshot, vouchedFor);
    const listed = worlds.worldAt(snapshot.live.world, shown.at, clock.now());
    const id = said.ids.length === 1 && !said.isOld ? said.ids[0] : null;
    const state = id === null ? null : stateOf(id);
    const isUnknown = id !== null && !isKnown(id);
    const unsure = id === null ? null : unsureOf(id);
    const isGuess = unsure !== null && !unsure.isProved;
    const heard = state?.hiscores ?? null;
    // What came before the last sight of the account can call one that has less than was seen then another save, and not its own.
    const isLess = id !== null && vouchedFor === null && shown.xp !== null && hasLess(memoryOf(id), shown)
      && !(heard !== null && isRuledOut(shown, heard));
    const isOlder = (at) => isLess && at < markets.held(id).judgedAt;
    const hiscores = heard !== null && isOlder(heard.at) ? null : heard;
    // Something can tell by now what was guessed: the hiscores, or a profile of another mode in the settings.
    let memory = null;
    if (id !== null) memory = unsure !== null && (hiscores !== null || (isGuess && otherModes.has(id))) ? unsure.memory : memoryOf(id);
    if (vouchedFor !== null) memory = asOwn(memory, shown);
    const { since, withoutXpSince } = said.sitting;
    const isVouched = id !== null && (vouchedFor === id || wordOf(id, said.name) >= since);

    // An answer that came too long before the snapshot counts for none, unless they were asked again since.
    const wasAsked = id !== null && state.askedAt !== null && !isOlder(state.askedAt)
      && !(isOutdated(memory, { ...shown, hiscores }) && shown.at - state.askedAt > HEARD_FOR_MS);

    // A main takes nothing from a Hardcore world, unless this very snapshot shows that it is none, or puts that in doubt.
    const stay = stayWith(before, id, snapshot);
    const seenThere = id === null ? null : sightOf(snapshot, stay, { said, listed, id, memory });
    // Before the notes were asked nobody is taken for a main.
    const isTooSoon = seenThere?.sign === 'main' && state.sights === null && settledBy(markets.held(id), seenThere, UNWRITTEN).isFirstMain;
    const sight = isTooSoon ? { ...seenThere, sign: null } : seenThere;
    const isRefused = listed === 'hardcore' && id !== null && marketNow(settledBy(markets.held(id), sight, UNWRITTEN).file) === 'main';
    const last = vouchedFor === null ? followed(before, snapshot) : null;
    const follows = last?.id === id ? last.own : null;
    const given = {
      name: said, listed, isRefused, snapshot: shown, memory,
      hiscores, wasAsked,
      // A guess proves nothing, and neither does it to go on from one.
      certain: isGuess ? unsure.memory : memory,
      before: isGuess && follows === true ? null : follows,
      first: last?.first ?? null,
      isLongWithout: isVouched || (withoutXpSince !== null && shown.at - withoutXpSince >= LONG_WITHOUT_MS),
      // Two saves that were seen are no less two where one of them was a guess that is given up.
      playsOther: id !== null && (otherModes.has(id) || (isGuess && isOtherAlive(memoryOf(id), shown.day))),
      isVouched,
    };
    const answer = whoseIs(given);
    // The guess was of another save where this one has less: it is kept as that one.
    const isInstead = answer.use === 'take' && isGuess && shown.xp !== null && hasLess(memoryOf(id), shown);
    const outcome = isInstead ? { ...answer, memory: asOwn(memoryOf(id), shown) } : answer;
    // Only a take or a refusal gives a guess up. Where the snapshot is held nothing was learned, of the guess either.
    const kept = isGuess ? memoryOf(id) : memory;
    // What is not known may speak against it. Only the number and a Hardcore world together need no memory, unless the character
    // may be a main: that is in the market file.
    const isTooEarly = outcome.use === 'take' && isUnknown && !(said.isSure && listed === 'hardcore' && markets.isLoaded(id));
    // The hiscores can settle a doubt, and what the account gained elsewhere is news to them after each logout.
    const isToAsk = ['first-sight', 'in-doubt'].includes(outcome.why)
      && (state.askedAt === null || isOlder(state.askedAt) || shown.at - state.askedAt > HEARD_FOR_MS);
    return {
      snapshot, shown, said, listed, id, isUnknown, memory, stay, sight, seenThere,
      isProved: isProved(given),
      outcome: isTooEarly || isToAsk ? { use: 'hold', why: isTooEarly ? 'first-sight' : 'not-asked', isTold: false, memory: kept }
        : { ...outcome, memory: outcome.use === 'hold' ? kept : outcome.memory },
    };
  }

  // What was remembered of the account before something was taken that the hiscores can still speak against, as it stands after
  // this decision, null where nothing is in doubt. That is any snapshot in a world that is on no list while they gave no
  // answer, and a guess: what was taken since nothing spoke against it, and nothing proves (isProved() in whose.js). In an
  // ordinary world that is the first one of all while they gave no answer, or one well above what they and the account have.
  // The next one that is proved settles it, held against what went before the guess, and so does a Hardcore world.
  function unsureAfter({ shown, listed, id, memory, outcome, isProved: isCertain }) {
    const unsure = unsureOf(id);
    if (outcome.use !== 'take') return outcome.isTold ? null : unsure;
    if (shown.xp === null) return unsure;
    if (listed === 'hardcore' || (isCertain && (isListed(listed) || outcome.isTold))) return null;
    return { memory: unsure === null ? memory : unsure.memory, isProved: isCertain };
  }

  // The time of the newest thing of another save that a snapshot shows or follows on, 0 where there is none.
  function strangeIn({ snapshot, shown, said, listed, id, memory, outcome }, before) {
    if (outcome.use === 'refuse') return id === null ? 0 : newestIn(snapshot);
    if (outcome.use === 'hold') {
      // The hiscores say for certain that this is not the account. In a Hardcore world they may speak of somebody else.
      const { hiscores } = id === null ? { hiscores: null } : stateOf(id);
      const isCertain = ['first-sight', 'in-doubt', 'experience'].includes(outcome.why) && listed !== 'hardcore' && hiscores !== null;
      return isCertain && isRuledOut(shown, hiscores) ? newestIn(snapshot) : 0;
    }
    // One that was held before can have been another save, unless this one goes on from it.
    const isOther = before.held !== null && !isNextOf(before.held, shown);
    // With less than is remembered, that was drawn from another save.
    const isMistaken = shown.xp !== null && hasLess(memory, shown);
    return Math.max(before.strangeAt, isOther ? before.held.at : 0, said.isAfterAnother || isMistaken ? shown.at : 0);
  }

  // The market file of the account with what a decision says of it. unsure: what is in doubt after it (unsureAfter).
  function written(file, { shown, said, listed, id, sight, outcome }, strangeAt, unsure, tools) {
    const { use, isTold, memory } = outcome;
    const isTaken = use === 'take';
    const isGuess = isTaken && unsure !== null;
    const isCertain = isTaken && !isGuess && (isTold || (said.isSure && isListed(listed)));
    let next = withFields(file, {
      save: memory,
      isSaveSeen: memory !== null && (isCertain || (file.isSaveSeen && !isGuess)),
      guess: guessOf(unsure, file.guess),
      strangeAt: Math.max(file.strangeAt, strangeAt),
      judgedAt: isTaken ? Math.max(file.judgedAt ?? 0, shown.at) : file.judgedAt,
    });
    next = withWriters(next, [...said.wrote, ...(isTaken ? [[said.name, shown.at]] : [])]);
    if (said.isApart) next = withApart(next, said.name);
    if (said.isWordOver && said.wordIn === id) next = withoutWord(next, said.name);
    if (!isTaken) return next;
    if (clock.isWrong()) next = unprovedWith(id, shown.at).reduce(noteClockOff, next);
    next = settled(next, sight, id, tools);
    return names.isJoining(id, said.name, next) ? withJoined(next, said.name) : next;
  }

  // What the next snapshot of this name follows on.
  //   last: the last one that showed experience, whether it was the account's own, null where nobody knows, and what the first one
  //   of the sitting in that world showed.
  //   row: the unbroken row of taken ones of one account, since when and until when.
  //   held: the last one that was held. strangeAt: the newest that was held and was another character than the next one.
  //   stay: the stay in the world (stayWith).
  function followOn(before, { snapshot, shown, id, stay, outcome }) {
    const { at, xp, skills } = shown;
    const { use, why } = outcome;
    const isTaken = use === 'take';
    const own = isTaken || (use === 'refuse' || why === 'experience' ? false : null);
    const first = followed(before, snapshot)?.first ?? { xp, skills };
    const last = xp === null ? before.last : { id, world: snapshot.live.world, at, own, first };
    const row = isTaken ? { id, since: rowSince(before, id, at), until: at } : null;
    const doubts = { held: before.held, strangeAt: before.strangeAt };
    if (isTaken) Object.assign(doubts, { held: null, strangeAt: 0 });
    else if (use === 'hold' && xp !== null) {
      if (before.held !== null && !isNextOf(before.held, shown)) doubts.strangeAt = Math.max(before.strangeAt, before.held.at);
      doubts.held = { at: newestIn(snapshot), xp, skills };
    }
    // With nobody logged in the sitting is over, and the next login can be of another save.
    return snapshot.loggedIn ? { last, row, ...doubts, stay } : { last: null, row: null, ...doubts, stay };
  }

  function rowSince({ row }, id, at) {
    const goesOn = row !== null && row.id === id && at >= row.until && at - row.until <= SITTING_GAP_MS;
    return goesOn ? row.since : at;
  }

  // The partial of a snapshot that is taken, for this account and without what may be of another save.
  function partialFor({ snapshot, id, isUnknown }, before, strangeAt) {
    const { partial, cached, timestamp: at } = snapshot;
    const isStrange = strangeAt > 0 || isUnknown;
    const kept = !isStrange && !otherModes.has(id) ? { partial, leftOut: [] } : withoutCopies(partial, cached, {
      from: rowSince(before, id, at), until: at, stored: (section) => store.get(id)?.sections[section] ?? null, mayFill: !isStrange,
    });
    const account = id.startsWith(RSN_PREFIX) ? { accountId: id } : { accountId: id, accountHash: id };
    return { ...kept, partial: { ...kept.partial, ...account } };
  }

  // The market of an account changes with what the player says too.
  const stampOf = (ids) => JSON.stringify([
    turn, clock.now() !== null, clock.isWrong(), ids.map((id) => [stateOf(id).turn, marketNow(markets.held(id)), markets.held(id).periods.at(-1)?.id]),
  ]);

  const isSameAnswer = (one, other) =>
    ['use', 'why', 'accountId', 'strangeAt'].every((key) => one.verdict[key] === other.verdict[key]) && one.isTold === other.isTold;

  // Reads what the answer needs, of every account the name may mean. What is read can say that it means another one.
  async function prepare(snapshot) {
    const done = new Set();
    for (;;) {
      const due = names.nameOf(snapshot).ids.filter((id) => !done.has(id));
      if (due.length === 0) return;
      for (const id of due) {
        done.add(id);
        await read(id, snapshot.rsn);
      }
    }
  }

  // Judges a snapshot, writes down what was found and tells of it. before: what went before it. previous: what was found of this
  // very snapshot the last time, null for a new one. by: who settled it, where that was the player. → the entry for `seen`.
  async function judge(snapshot, before, previous, by = null) {
    await prepare(snapshot);
    const [meant] = names.nameOf(snapshot).ids;
    if (meant !== undefined) {
      await settleOlder([meant]);
      await lookBack({ id: meant, rsn: snapshot.rsn });
    }
    let decision = decide(snapshot, before);
    if (await learn({ ...decision, sight: decision.seenThere })) decision = decide(snapshot, before);
    const { shown, said, listed, id, isUnknown, outcome } = decision;
    const strange = strangeIn(decision, before);
    const unsure = id === null ? null : unsureAfter(decision);
    if (id !== null) await write({ id, rsn: snapshot.rsn }, (file, tools) => written(file, decision, strange, unsure, tools));
    if (said.isWordOver && said.wordIn !== id) await write({ id: said.wordIn }, (file) => withoutWord(file, said.name));

    const isTaken = outcome.use === 'take';
    if (id !== null) stateOf(id).unsure = unsure?.isProved ? unsure : null;
    if (isTaken) stateOf(id).unproved = unprovedWith(id, shown.at);
    names.saw(snapshot, outcome.use);

    const strangeAt = id === null ? 0 : Math.max(markets.held(id).strangeAt, strange);
    const { partial, leftOut } = isTaken ? partialFor(decision, before, strangeAt) : { partial: null, leftOut: [] };
    const entry = {
      snapshot, name: said.name, ids: said.isOld ? [] : said.ids, listed, isTold: outcome.isTold, isUnknown,
      verdict: { use: outcome.use, why: outcome.why, accountId: id, partial, own: isTaken, period: isTaken ? periodOf(id) : null, strangeAt, leftOut },
      stamp: stampOf(said.isOld ? [] : said.ids), before, after: followOn(before, decision),
    };
    const isNew = previous === null || !isSameAnswer(previous, entry);
    // Whoever holds on to the answer knows by the object that there is nothing to do.
    if (!isNew && !isTaken) entry.verdict = previous.verdict;
    seen.set(said.name, entry);
    if (isNew && id !== null && outcome.use !== 'hold') {
      tell(id, { at: shown.at, own: isTaken, by: by ?? (outcome.isTold ? 'hiscores' : 'guess') });
    }
    return entry;
  }

  // A snapshot of a time that nobody can write down. It is of no account, and nothing is learned from it.
  function withoutTime(snapshot, name, previous) {
    const before = previous?.after ?? NOTHING_BEFORE;
    const verdict = {
      use: 'hold', why: 'no-time', accountId: null, partial: null, own: false, period: null, strangeAt: 0, leftOut: [],
    };
    seen.set(name, {
      snapshot, name, ids: [], listed: null, isTold: false, isUnknown: false, verdict, stamp: stampOf([]), before, after: before,
    });
    return verdict;
  }

  async function takeOne(snapshot) {
    const name = normaliseRsn(snapshot.rsn);
    const known = seen.get(name) ?? null;
    const previous = known?.snapshot.timestamp === snapshot.timestamp ? known : null;
    if (previous !== null && !previous.isUnknown && previous.stamp === stampOf(previous.ids)) return previous.verdict;
    if (!isTime(snapshot.timestamp)) return withoutTime(snapshot, name, known);
    const before = previous === null ? (known?.after ?? NOTHING_BEFORE) : previous.before;
    return (await judge(snapshot, before, previous)).verdict;
  }

  // --- the settings and the hiscores ---------------------------------------------------------------

  async function takeSettings({ savedAt, accounts }) {
    const isNew = await names.settings({ savedAt, accounts });
    const hashes = new Set(accounts.filter((account) => account.otherModes === true).map(({ accountHash }) => accountHash));
    // Settings without a name say nothing: the folder can be locked for a moment.
    const isOther = accounts.length > 0 && (hashes.size !== otherModes.size || [...hashes].some((hash) => !otherModes.has(hash)));
    if (isOther) otherModes = hashes;
    if (accounts.length > 0) older = new Set(accounts.filter(({ tradedBefore }) => tradedBefore === true).map(({ accountHash }) => accountHash));
    if (isNew || isOther) turn += 1;
    await settleOlder();
    return isNew || isOther;
  }

  // The newest snapshot that may be of an account, null where none was judged in this run.
  function newestOf(id) {
    return [...seen.values()].filter(({ ids }) => ids.includes(id))
      .reduce((newest, entry) => (newest === null || entry.snapshot.timestamp > newest.snapshot.timestamp ? entry : newest), null);
  }

  // The accounts whose newest snapshot waits for the hiscores, and would still wait if it were judged now. The first one first.
  function waiting() {
    const due = [...seen.values()].filter(({ verdict, snapshot, before }) => (
      verdict.why === 'not-asked' && decide(snapshot, before).outcome.why === 'not-asked'));
    return [...new Set(due.flatMap(({ ids }) => ids))];
  }

  // The snapshot of an account that was taken and still stands, null where there is none.
  function standingOf(id) {
    const entry = newestOf(id);
    const isStanding = entry?.verdict.use === 'take' && entry.snapshot.live.xp !== null && now() - entry.snapshot.timestamp <= SITTING_GAP_MS;
    return isStanding ? shownIn(entry.snapshot) : null;
  }

  // Whether an answer of the hiscores is of the very character whose snapshot is kept out of an account now, under a name that is
  // the account's for certain. What is remembered was then drawn from another save. In a Hardcore world they say nothing of that.
  function isOfHeldOne(id, answer) {
    const entry = newestOf(id);
    if (answer === null || entry === null || entry.verdict.use !== 'hold' || entry.listed === 'hardcore') return false;
    const shown = shownIn(entry.snapshot);
    const { own, isTold } = sameSave(null, { ...shown, hiscores: answer.heard }, null);
    return own === true && isTold && names.nameOf(entry.snapshot).isSure;
  }

  // Whether an answer of the hiscores can be of the character of this account. One name is one character for them, and they do
  // not know its number. answer: what they gave (readAnswer), null where they rank nothing.
  function isOfAccount(id, answer) {
    const unsure = unsureOf(id);
    const memory = unsure === null ? memoryOf(id) : unsure.memory;
    if (memory === null || isOfHeldOne(id, answer)) return true;
    if (answer === null) return false;
    const { compared } = answer;
    const gain = gainOf(memory, compared);
    if (gain === null || gain < -HISCORES_LAG_XP || oneCharacter(memory, compared) === false) return false;
    const standing = unsure === null ? standingOf(id) : null;
    return standing === null || (gainOf(standing, compared) ?? 0) <= LITTLE_XP;
  }

  // While nobody knows where a character plays, the table of the main game is asked, and the name there can be somebody else's. So
  // the levels the game showed are not given up for those.
  function withoutGuess(id, partial) {
    const isShown = store.get(id)?.sections.skills?.source === 'exporter';
    if (!isShown || marketNow(markets.held(id)) !== 'unknown') return partial;
    const { skills, ...sections } = partial.sections;
    return { ...partial, sections };
  }

  async function hear({ id, rsn }, partial, table) {
    await read(id, rsn);
    const state = stateOf(id);
    const answer = partial === null ? null : readAnswer(partial);
    const isFit = partial !== null && isKnown(id) && isOfAccount(id, answer);
    const kept = state.hiscores?.table === table ? state.hiscores : null;
    const hiscores = isFit && answer !== null ? { ...answer.heard, table } : kept;
    if (waiting().includes(id) || JSON.stringify(hiscores) !== JSON.stringify(state.hiscores)) state.turn += 1;
    Object.assign(state, { askedAt: now(), hiscores });
    if (isFit) {
      const at = Math.max(...Object.values(partial.sections).map((section) => section.at));
      // The skills that are remembered may be the ones this answer takes the place of in the store.
      const memory = memoryOf(id);
      await write({ id, rsn }, (file) => withFields(file, {
        save: memory, heard: !isTime(at) || (file.heard?.table === table && file.heard.at === at) ? file.heard : { table, at },
      }));
    }
    return { partial: isFit ? withoutGuess(id, partial) : null, hiscores: hiscores && { xp: hiscores.xp, skills: hiscores.skills, at: hiscores.at } };
  }

  // --- the word of the player ----------------------------------------------------------------------

  // Whether the player can say of the newest snapshot that it is this account's own save: only where that would let it in, or
  // leave it waiting for the hiscores alone. It would not where the world is one of another mode, or where what is remembered
  // of the account cannot be read.
  function canClaim({ snapshot, before, verdict }, id) {
    if (verdict.use === 'take' || verdict.why === 'not-asked') return false;
    const { id: meant, outcome } = decide(snapshot, before, id);
    return meant === id && (outcome.use === 'take' || outcome.why === 'not-asked');
  }

  // Judges the newest snapshot of a name again, after the player said something of it. What went before it was judged without.
  const judgeAgain = ({ snapshot, before }, previous, by) => judge(snapshot, { ...before, last: null, row: null }, previous, by);

  async function vouch(id) {
    const entry = newestOf(id);
    const at = now();
    if (entry === null || !isTime(at) || !canClaim(entry, id)) return false;
    const { snapshot, name } = entry;
    const shown = shownIn(snapshot);
    const others = names.nameOf(snapshot).vouched.filter((other) => other !== id);
    const memory = memoryOf(id);
    const guess = guessOf(unsureOf(id), markets.held(id).guess);
    // With less than was remembered, that was drawn from another save, and so can be what the plugin still has a copy of.
    const strange = shown.xp !== null && hasLess(memory, shown) ? shown.at : 0;
    await write({ id, rsn: snapshot.rsn }, (file) => withWord({
      ...file, save: asOwn(memory, shown), isSaveSeen: false, guess: null,
      // Taken back, the word leaves what was remembered as much in doubt as it was.
      claimed: { name, at, before: memory, ...(guess !== null && { guess }) }, strangeAt: Math.max(file.strangeAt, strange),
    }, name, at));
    for (const other of others) await write({ id: other }, (file) => withoutWord(file, name));
    stateOf(id).unsure = null;
    const { verdict } = await judgeAgain(entry, null, 'player');
    return verdict.use === 'take' || verdict.why === 'not-asked';
  }

  // The name of a snapshot the player vouched for with "This is my own save", for as long as that holds, else null.
  function claimedName(id) {
    const { claimed } = markets.held(id);
    return claimed !== null && wordOf(id, claimed.name) !== null ? claimed.name : null;
  }

  async function takeBack(id) {
    const name = claimedName(id);
    const at = now();
    if (name === null || !isTime(at)) return false;
    // What came in with the word stays in the account until something newer takes its place. The plugin's copies of it do not.
    await write({ id, rsn: store.get(id)?.rsn }, (file) => withoutWord({
      ...file, save: file.claimed.before, isSaveSeen: false, guess: file.claimed.guess ?? null, claimed: null, strangeAt: Math.max(file.strangeAt, at),
    }, name));
    stateOf(id).unsure = null;
    turn += 1;
    const entry = seen.get(name) ?? null;
    if (entry === null || !entry.ids.includes(id)) return true;
    if (entry.verdict.use === 'take') tell(id, { at: entry.snapshot.timestamp, own: false, by: 'player' });
    await judgeAgain(entry, null);
    return true;
  }

  // --- what is asked of an account -----------------------------------------------------------------

  const hasSections = (id) => Object.keys(store.get(id)?.sections ?? {}).length > 0;

  return {
    // given: { savedAt, accounts }, the settings of RuneLite as readRuneliteConfig() has them, savedAt null where there are none.
    // It is called before anything of these accounts is stored. → whether they say something new.
    settings: (given) => inLine(() => takeSettings(given)),
    // The account a name means, for whoever has no snapshot of it (names.js).
    accountOf: (rsn) => names.accountOf(rsn),
    // Whom what a snapshot shows is written down for by whoever sees it before it is judged, as the notes of the Grand Exchange do:
    // { id, rsn }, or null while the judge has seen nothing of this sitting yet and it has to wait. It is the account by the name
    // alone where two could be meant, and where the name is not sure and nobody can tell whose the newest snapshot is. Where the
    // number is certain and the save alone is another one, it is the number: whoever is told by onSettled() learns of that.
    notedAs({ rsn, timestamp }) {
      const entry = seen.get(normaliseRsn(rsn)) ?? null;
      if (entry === null || !entry.snapshot.loggedIn || timestamp - entry.snapshot.timestamp > SITTING_GAP_MS) return null;
      const meant = names.accountOf(rsn);
      const isOpen = entry.verdict.use === 'hold' && WHOSE_UNKNOWN.includes(entry.verdict.why);
      return meant === null || (isOpen && !meant.isSure) ? { id: `${RSN_PREFIX}${normaliseRsn(rsn)}`, rsn } : { id: meant.id, rsn: meant.rsn };
    },
    // A snapshot as parseExporterSnapshot() gives it → a promise of the answer:
    //   use, why: as whoseIs() has them, and 'no-time' for a snapshot of a time that is none.
    //   accountId: the account it is of or was held against, null where that is nobody or could be two.
    //   partial: what goes into the account, null where nothing does. own: whether it is the account's own save.
    //   period: the period of the market it is of, null while that is not settled. strangeAt: when another save of the account
    //   was seen last, 0 for never. leftOut: the sections that were kept out, since the copy may be of that one.
    take: (snapshot) => inLine(() => takeOne(snapshot)),
    // An answer of the hiscores for an account, from that table, null where they gave none.
    // → a promise of { partial: the answer, null where it cannot be of this character, hiscores: the last one that can be }.
    heard: (account, partial, table) => inLine(() => hear(account, partial, table)),
    // Whether what is kept under the name of an account is of the one with this number. It answers at once.
    mayJoin: (id, namedId) => names.mayJoin(id, namedId),
    // Whether the two are two characters by what is known of them. Where both answers are no, nobody can tell.
    areApart: (id, namedId) => names.areApart(id, namedId),
    // The accounts whose newest snapshot waits for the hiscores, the first one first.
    waiting,
    // To be called where the market of an account changed. Where that is the first the player says of it, what the notes tell of
    // the time before is held against it. → a promise that is done once it was.
    lookBack: (id) => inLine(() => lookBack({ id, rsn: store.get(id)?.rsn })),
    // Why the newest snapshot of an account stays out of it, false where it does not. canClaim: whether the player can say that
    // it is the account's own save. isKnown: whether anything is stored of the account. name: as the snapshot spells it.
    isOther(id) {
      const entry = newestOf(id);
      if (entry === null || entry.verdict.use === 'take') return false;
      return { why: entry.verdict.why, canClaim: canClaim(entry, id), isKnown: hasSections(id), name: entry.snapshot.rsn };
    },
    // The player says that the newest snapshot is of this account's own save, or takes that back. → a promise of whether that
    // could be done. What was remembered before the word comes back when it is taken back.
    claim: (id) => inLine(() => vouch(id)),
    unclaim: (id) => inLine(() => takeBack(id)),
    // The name the player vouched for, as it is spelled, null where they did not or it no longer holds.
    ownSaid(id) {
      const name = claimedName(id);
      if (name === null) return null;
      const stored = store.get(id)?.rsn;
      return seen.get(name)?.snapshot.rsn ?? (normaliseRsn(stored) === name ? stored : name);
    },
    // What can be said of the one who plays an account now. isPlaying: whether they are logged in. showsPlace: whether the
    // plugin says where they are. withoutProofMs: for how long this sitting has gone on. settingsLooked: whether RuneLite's
    // settings were looked for.
    playing(id) {
      const entry = newestOf(id);
      const settingsLooked = names.hasLooked();
      if (entry === null || entry.ids.length !== 1) return { isPlaying: false, showsPlace: false, withoutProofMs: 0, settingsLooked };
      const { timestamp, loggedIn, live, rsn } = entry.snapshot;
      const sitting = names.sittingOf(rsn);
      return {
        isPlaying: loggedIn && Math.abs(now() - timestamp) < SITTING_GAP_MS,
        showsPlace: live.world !== null && live.outside !== null,
        withoutProofMs: sitting === null ? 0 : sitting.last - sitting.since,
        settingsLooked,
      };
    },
    // The sections of the newest snapshot that were kept out of the account, since the copy may be of another save.
    keptOut(id) {
      const entry = newestOf(id);
      return entry?.ids.length === 1 ? entry.verdict.leftOut : [];
    },
  };
}
