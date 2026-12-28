// What the player says of where a character plays, and what the page is told of it. The store of the market files (store.js)
// holds what is concluded, the shared rules settle what an answer makes of it (shared/market/settle.js), and this desk stands
// between them and the page: it asks both for one account, writes the answer down and says when something changed. Where an
// account plays is never guessed here. Of one that cannot be told the page hears that it is not known.
//
// An answer about a character whose save is seen for the first time says two things at once: where it plays, and that the save
// is its own. So the player is asked one question and not two. The market goes first, since the save is judged by it.
//
// The page does not say which question an answer was given to, so an answer counts for what is known when it arrives. Where the
// character was seen on Hardcore Worlds again just before the click, "Main game" is said of that, and the next sight there asks
// anew. Only what has no meaning any more by then is refused: a move in a doubt that is over, and "I'm not sure" of a market
// that is known.
//
// How it is wired:
//   - 'market-changed' { accountId, isNewMarket } tells the page. isNewMarket: the market of the account, or of any of its
//     records, may be another one now, so figures on the page can be wrong. Else only the question changed.
//   - The store says by its onChange what a snapshot or an answer changed. That goes to changed() and to nobody else, who would
//     tell it a second time: onChange: (accountId) => desk?.changed(accountId). It has to be asked whether there is a desk,
//     since the store is made first and can find a lost file while it loads.
//   - looked() is called after each snapshot and each event of the sync. That ten minutes of play have passed, that the hiscores
//     have answered, or that the clock was found to be wrong or right again changes no file, so nobody else would say it.
import { cleanMarket, emptyMarket, marketNow, noteClockOff } from '../../shared/market/file.js';
import { wordOf } from '../../shared/market/records.js';
import { answer, sayOfRecord, undo } from '../../shared/market/settle.js';
import { ASK_AFTER_MS, marketView } from '../../shared/market/view.js';
import { inLog } from '../inLog.js';

const CHANGED_EVENT = 'market-changed';
// The hiscores are asked a minute before the player is, so that the question can say what they know.
const LIST_AFTER_MS = ASK_AFTER_MS - 60_000;

const PARTS = {
  store: ['get'], markets: ['know', 'held', 'change', 'stampOf'], judge: ['isOther', 'claim', 'playing'], clock: ['isWrong'],
};

const refusal = (error) => ({ ok: false, error });

// What a word about a record has to name, by which it is found again, or null where the record lacks any of it: a word that
// cannot be read again would be gone at the next start.
function aboutOf(found) {
  const { side = null, itemId, price = null, total = null, at = null, offer = null } = found ?? {};
  // An offer that looks like it would take the word of a record that is none (records.js), so that one names no time.
  const about = { side, itemId, price, total, at: offer === null ? null : at };
  const word = { period: null, about };
  if (cleanMarket({ ...emptyMarket(), records: { word } }).dropped > 0) return null;
  const isFound = offer === null || wordOf({ records: { word } }, offer, { entries: [], offers: [offer] }) !== null;
  return isFound ? about : null;
}

// The id under which a word about the period of that record lies, or would. An offer can have lost the id its word was said
// under, and is then found by what it is about. With a new word beside it, the old one would count again as soon as the new
// one is taken back.
function placeOf({ records }, id, { offer = null, book }) {
  if (offer === null) return id;
  const said = Object.fromEntries(Object.entries(records).filter(([, { period }]) => period !== undefined));
  const word = wordOf({ records: said }, offer, book);
  return Object.keys(said).find((key) => said[key] === word) ?? id;
}

// The period a record is said to be of: the one of that market that can hold its time. Where the time is not known, or none of
// them can, it is the oldest, since an answer about the present one alone gives that another market. null where there is none.
function periodFor({ periods }, market, at) {
  const ofMarket = periods.filter((period) => period.market === market);
  const canHold = ({ from, to }) => (from.after === null || at >= from.after) && (to === null || at < to.by);
  const period = (at === null ? undefined : ofMarket.find(canHold)) ?? ofMarket[0];
  return period?.id ?? null;
}

// store: get(accountId) → { id, rsn }, null for one that is not there.
// markets: createMarketStore() (store.js).
// judge: whoever judges the snapshots (sync/judge.js). All of it but claim() answers at once, also in the midst of a change.
//   isOther(accountId) → false | { why }: whether the save RuneLite shows is held or refused, 'first-sight' where it is held
//     because nothing is known of it yet
//   claim(accountId) → Promise: that save is the account's own
//   playing(accountId) → { isPlaying, showsPlace, withoutProofMs, settingsLooked }, as marketView() takes them
// recordOf(accountId, recordId) → Promise of what a word about that record is found again by, null where there is no such record:
//   { side, itemId, price, total, at, offer, book }
//   an offer of the book   side, itemId, price (its `listed`), total and at as the book holds them. offer: that very offer.
//                          book: { entries, offers }, all of them, since a word can lie under the id of an offer that is gone
//   a typed purchase or sale   the same with its quantity as the total, and offer: null
//   a trade, or a fill of one   itemId, and what it has of the rest, else null. offer: null
//   What is no offer needs no time, and any that is given is left out. A record without what is needed counts as none.
// listedOf(accountId) → true | false | null: whether it is on the hiscores of Hardcore Worlds, null where they were not asked.
// look() → Promise: the sync looks at the files of RuneLite at once.
// emit(event, payload): sends an event to the page. clock: createClock() (clock.js). now() → the time of the computer.
//
// Each change answers { ok: true }, { ok: false, error: code }, or null for an account that is not there. The codes:
//   'not-saved'    it could not be written down, and counts all the same until GearScape closes
//   'not-now'      there is nothing (more) that this could be said of, or taken back
//   'clock-wrong'  "from now on", while the clock of the computer is known to be wrong
//   'no-record', 'no-period'   there is no such record, or the character has no time in that market
//   'unavailable'  the market file or the records of the account cannot be read
// After all but the first nothing was changed.
export function createMarketDesk({ store, markets, judge, recordOf, listedOf, look, emit, clock, now = Date.now } = {}) {
  for (const [name, source] of Object.entries({ store, markets, judge, clock })) {
    const lacks = PARTS[name].find((method) => typeof source?.[method] !== 'function');
    if (lacks !== undefined) throw new TypeError(`createMarketDesk: ${name} must have ${lacks}()`);
  }
  for (const [name, given] of Object.entries({ recordOf, listedOf, look, emit, now })) {
    if (typeof given !== 'function') throw new TypeError(`createMarketDesk: ${name} must be a function`);
  }

  // account id -> what the page was last told of it, as newsOf() gives it. One that no page asked for has none.
  const told = new Map();

  const accountOf = (accountId) => store.get(accountId) ?? null;
  const isFirstSight = (accountId) => judge.isOther(accountId)?.why === 'first-sight';

  const viewOf = ({ id, rsn }) => marketView(markets.held(id), {
    ...judge.playing(id), name: rsn, listed: listedOf(id), isFirstSight: isFirstSight(id), isClockWrong: clock.isWrong(),
  });

  // → the MarketView of an account (shared/market/view.js), null for one that is not there.
  function view(accountId) {
    const account = accountOf(accountId);
    if (account === null) return null;
    remember(account);
    return viewOf(account);
  }

  // --- telling the page -------------------------------------------------------------------------

  function newsOf(account) {
    const { ask, doubt, listed, isClockWrong } = viewOf(account);
    return { stamp: markets.stampOf(account.id), ask, doubt, listed, isClockWrong };
  }

  // From here on the page is told what is new. What it was told before stays, also where it asks again: another part of the same
  // page can be from before the change.
  function remember(account) {
    if (!told.has(account.id)) told.set(account.id, newsOf(account));
  }

  // The event can lead to the next look, so what was told is written down before it is.
  function tell(accountId, news, isNewMarket) {
    told.set(accountId, news);
    emit(CHANGED_EVENT, { accountId, isNewMarket });
  }

  // Tells the page of that account what is new since it was last told, if anything is.
  function tellNews(accountId) {
    const [account, before] = [accountOf(accountId), told.get(accountId)];
    if (account === null || before === undefined) {
      told.delete(accountId);
      return;
    }
    const news = newsOf(account);
    if (Object.keys(news).some((field) => news[field] !== before[field])) tell(accountId, news, news.stamp !== before.stamp);
  }

  // For the store, as the head of this file says: the market of an account, or of a record of it, may be another one.
  function changed(accountId) {
    const account = accountOf(accountId);
    if (account !== null) tell(accountId, newsOf(account), true);
  }

  // For the sync, after each look at the files and each of its events. Every account a page has asked for is looked at, since the
  // desk does not know which one is on screen, and a page passes over what is of another.
  function looked() {
    for (const accountId of [...told.keys()]) tellNews(accountId);
  }

  // --- what the player says -----------------------------------------------------------------------

  // One change of the file of an account. work(file, { newId }) → { file, error }, the same file where there is an error.
  async function change(account, work) {
    if (!(await markets.know(account))) return refusal('unavailable');
    remember(account);
    let error = null;
    const { isSaved } = await markets.change(account, (file, tools) => {
      const done = work(file, tools);
      error = done.error ?? null;
      return done.file;
    });
    tellNews(account.id);
    if (error !== null) return refusal(error);
    return isSaved ? { ok: true } : refusal('not-saved');
  }

  // The player waits for none of this, and nothing of it concerns the answer.
  async function lookAgain() {
    try {
      await look();
    } catch (error) {
      console.error('Could not look at RuneLite after an answer:', inLog(error));
    }
  }

  async function claimToo(accountId) {
    try {
      await judge.claim(accountId);
    } catch (error) {
      console.error('Could not take a save for that of the account:', inLog(error));
      return;
    }
    lookAgain();
  }

  // The time is that of the computer. Where that is known to be wrong, "from now on" would name a time that nobody meant. Any
  // other answer can be taken, and when it was given is noted as a time that says nothing (clockOff in shared/market/file.js).
  function answered(file, { market, when }, newId) {
    const [at, isWrong] = [now(), clock.isWrong()];
    if (isWrong && when === 'now') return { file, error: 'clock-wrong' };
    const { file: said } = answer(file, { market, when }, { now: at, newId });
    // It spoke of a doubt that is over by now, or was not sure of what is known by now. That one would take the place of the
    // answer that settled it, and what was seen before that answer would speak against it again.
    if (marketNow(said) !== (market === 'unsure' ? 'unknown' : market)) return { file, error: 'not-now' };
    return { file: isWrong && said !== file ? noteClockOff(said, { after: at, by: at }) : said };
  }

  // market, when: as answer() of settle.js takes them. Rejects with a TypeError for anything else.
  async function answerOf(accountId, { market, when }) {
    const account = accountOf(accountId);
    if (account === null) return null;
    const wasFirstSight = isFirstSight(accountId);
    const result = await change(account, (file, { newId }) => answered(file, { market, when }, newId));
    const counts = result.ok || result.error === 'not-saved';
    // By now RuneLite may show another save, of which the player has said nothing.
    if (counts && market !== 'unsure' && wasFirstSight && isFirstSight(accountId)) await claimToo(accountId);
    return result;
  }

  // eventId: canUndo of the view.
  async function takeBack(accountId, { eventId }) {
    const account = accountOf(accountId);
    return account === null ? null : change(account, (file, { newId }) => undo(file, eventId, { now: now(), newId }));
  }

  // market: 'main' or 'hardcore', or null to take back what was said of that record.
  async function record(accountId, { recordId, market }) {
    const account = accountOf(accountId);
    if (account === null) return null;
    let found;
    try {
      found = await recordOf(accountId, recordId);
    } catch (error) {
      console.error('Could not read the records of an account:', inLog(error));
      return refusal('unavailable');
    }
    const about = aboutOf(found);
    if (about === null) return refusal('no-record');
    return change(account, (file) => {
      const periodId = market === null ? null : periodFor(file, market, about.at);
      if (market !== null && periodId === null) return { file, error: 'no-period' };
      return { file: sayOfRecord(file, { id: placeOf(file, recordId, found), ...about }, periodId) };
    });
  }

  // Whether the hiscores of Hardcore Worlds are to be asked for that account. What they say settles nothing and stands beside the
  // question, so they are asked for nobody who gets none.
  function wantsListed(accountId) {
    const account = accountOf(accountId);
    if (account === null) return false;
    const { ask } = viewOf(account);
    return ask === 'now' || (ask === 'waiting' && judge.playing(accountId).withoutProofMs >= LIST_AFTER_MS);
  }

  return { view, answer: answerOf, undo: takeBack, record, wantsListed, looked, changed };
}
