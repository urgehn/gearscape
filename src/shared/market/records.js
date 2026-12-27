// Of which market a record is: a purchase or a sale the player typed, an offer GearScape saw (portfolio/book.js), or a trade
// of My Trades with its fills (trading/ledger.js). Nothing of it is stored with the record. It is worked out from the time
// of the record and the periods of the market file each time it is read, so that a market that is put right later puts every
// record right with it, and an answer that is taken back leaves nothing behind.
//
// What the player said of a record goes first: it is of the period they named, or of none that is known. A word for a period
// that is gone counts as none. A word for a trade counts for all its fills. Without a word it goes by time. The periods that
// can hold the time of the record are looked for, and where all of them are of one known market, that is the one. Else the
// market is unknown, and it is never the main game instead.
//
//   - A period can hold what was not over by the last sight of the market before it, and had begun before the first sight of
//     the market after it. So what lies between the two sights can be of both. A change the player gave a moment for has
//     nothing in between.
//   - What a file does not cover counts as a period of unknown market: the time before a first period that does not reach
//     into the open past, as after a lost file, and the place of a period that could not be read.
//   - An offer that was not seen to begin can also be of the period before the one it was seen in, as long as GearScape had
//     not watched the exchange there for ten minutes. After that it would have been seen before.
//   - A time at which the clock of the computer was wrong says nothing. A record of such a time can be of any period, and so
//     can one that was typed then, since what the player calls yesterday was told by that clock.
//   - A change of market that was written down by a wrong clock was at a time nobody knows. So what can be of the period
//     before it can be of the one after it too, and the other way round. Only what came after GearScape had watched the
//     exchange for ten minutes in the later one, by a clock that was right again, is of that one for certain.
//
// Beside this stands what the player left out, and when, since that is a word about a record too. Pure: a file, a book and a
// ledger are never changed in place, and every time is the caller's.

import { dayOf, isDay, timeOfDay } from '../portfolio/days.js';
import { isClockOff, marketNow } from './file.js';
import { isMarket } from './markets.js';

// By how much an offer that a word is about may have been seen before the one that stands for it now.
const SEEN_BEFORE_MS = 5 * 60_000;

const isId = (value) => typeof value === 'string' && value !== '';
const isTime = (value) => Number.isSafeInteger(value) && value >= 0 && isDay(dayOf(value));

// The records are told apart by the times they have. A typed one knows when it was typed, and an offer when it was first and
// last seen. A fill has one time.
const isTyped = (record) => record?.recordedAt !== undefined;
const isOffer = (record) => record?.lastAt !== undefined || record?.begun !== undefined;

// --- what the player said -------------------------------------------------------------------------

const saysLeftOut = ({ leftOut }) => leftOut !== undefined;
const saysAnything = (word) => word.period !== undefined || saysLeftOut(word);

const orderOf = ({ side, itemId, price, total }) => [side, itemId, price, total].join(' ');
const isAbout = ({ side, itemId, price, total, at }, offer) =>
  side === offer.side && itemId === offer.itemId && price === offer.listed && total === offer.total
  && at !== null && at >= offer.at - SEEN_BEFORE_MS && at <= offer.lastAt;

// → (record) → { word, isSure }: the word about it, of those that say what is asked for (says), or null where there is none.
// It is found by the id of the record. An offer can have lost the id a word was said of, since two books of one account that
// are joined keep one id of two. Then it is found by what it is about, and two that fit are none. A word whose own record is
// still in the book is about that one, however much another looks like it. Every other record keeps its id.
// So a word about a record that is no offer has to name no time (at: null). Else an offer that looks like it would take the
// word once a typed record is removed, or where the word is about a trade, which no book knows.
// book: { entries, offers }, all that the account has. isSure: false where the word may be about another offer: one of the book
// fits as well, or no book is given and nobody can say whether the record of the word is gone.
function wordFinder({ records }, book, says) {
  // By what they are about, so that not every word is held against every record.
  const words = Map.groupBy(Object.entries(records).filter(([, word]) => says(word)), ([, { about }]) => orderOf(about));
  const { entries, offers } = book ?? { entries: [], offers: [] };
  let ids = null; // of the book, gathered when a word is first looked for by what it is about
  const isThere = (id) => {
    ids ??= new Set([...entries, ...offers].map((record) => record.id));
    return ids.has(id);
  };
  const fitsAnother = ({ about }, id) => offers.some((offer) => offer.id !== id && isAbout(about, offer));
  return (record) => {
    const id = record?.id;
    if (Object.hasOwn(records, id) && says(records[id])) return { word: records[id], isSure: true };
    const alike = isOffer(record) ? words.get(orderOf({ ...record, price: record.listed })) ?? [] : [];
    const fitting = alike.filter(([other, { about }]) => isAbout(about, record) && !isThere(other));
    if (fitting.length !== 1) return null;
    const [[, word]] = fitting;
    return { word, isSure: (book ?? null) !== null && !fitsAnother(word, id) };
  };
}

// What the player said of the records of a book, for any number of them: the words are gone through once. book: as for
// wordFinder(). → { wordOf, leftOutAt }, each from one record, as the two functions of these names below say it.
export function wordsOf(file, book) {
  const [findAny, findLeftOut] = [wordFinder(file, book, saysAnything), wordFinder(file, book, saysLeftOut)];
  return {
    wordOf(record) {
      const found = findAny(record);
      return found?.isSure ? found.word : null;
    },
    leftOutAt(offer) {
      const found = findLeftOut(offer);
      if (found !== null) return found.word.leftOut;
      return offer?.counted === 'no' ? firstSettledAt(file) : null;
    },
  };
}

// → what the player said of a record, { period?, leftOut?, about } as the file holds it, or null where they said nothing or
// that is not sure. book: as for wordFinder(). Without it a word is found by its id alone.
export const wordOf = (file, record, book) => wordsOf(file, book).wordOf(record);

// Whether a word, as wordOf() has it, says of which market the record is: it names a period of the file, or that nobody can tell. A
// word for a period that is gone says nothing.
export const namesMarket = ({ periods }, word) => word?.period === null || periods.some(({ id }) => id === word?.period);

// Writes down that the player left an offer out at that time, or, with null, that it is not left out any more. What was said
// of its period stays. Only the word under its own id is touched: another record that looks like it may have one of its own.
// → the file, the same object where nothing changed, as for a time that is none or an offer without an id.
export function sayLeftOut(file, offer, at) {
  if (!isId(offer?.id)) return file;
  const { [offer.id]: known, ...others } = file.records;
  if (at === null) {
    if (known?.leftOut === undefined) return file;
    const { period, about } = known;
    return { ...file, records: period === undefined ? others : { ...file.records, [offer.id]: { period, about } } };
  }
  if (!isTime(at)) return file;
  const about = { side: offer.side, itemId: offer.itemId, price: offer.listed, total: offer.total, at: offer.at };
  if (known?.leftOut === at && Object.keys(about).every((key) => known.about[key] === about[key])) return file;
  const word = { ...(known?.period !== undefined && { period: known.period }), leftOut: at, about };
  return { ...file, records: { ...file.records, [offer.id]: word } };
}

// When the first period of all was written down, or null where nobody knows. The first of the file need not be that one: where
// the notes of the version before told of Hardcore Worlds, a period out of them was put in front, which begins with a sight
// from before (earlierHardcore() in settle.js). The oldest event keeps the periods as they were until then.
function firstSettledAt({ periods, events }) {
  const first = events.length === 0 ? periods : events[0].was?.periods;
  return first?.[0]?.from.by ?? null;
}

// → when the player left an offer out, or null where they did not, or nobody knows. The version before kept no time. What was
// left out then was left out before this one had written down anything. book: as for wordFinder().
// What was seen after that time and looks like the offer may be left out with it (portfolio/repeats.js). So a time that is too
// early takes a purchase out of the sums, and one that is too late only lets a record count that is there twice. That is why a
// word is taken here also where it is not sure.
export const leftOutAt = (file, offer, book) => wordsOf(file, book).leftOutAt(offer);

// --- when a record can have been ------------------------------------------------------------------

// A typed record knows its day at most, by the clock of this computer, and is never later than it was typed. A day that had
// not begun here by then was typed in another time zone, and says no more than none.
function typedTime({ day, recordedAt }) {
  if ((day ?? null) === null) return [-Infinity, recordedAt];
  const start = timeOfDay(day, 'start');
  if (start === null) return null;
  return start > recordedAt ? [-Infinity, recordedAt] : [start, Math.min(timeOfDay(day, 'end'), recordedAt)];
}

// → [from, until], or null where the record's own time cannot be read.
function timeOf(record) {
  if (isTyped(record)) return Number.isFinite(record.recordedAt) ? typedTime(record) : null;
  const time = [record?.at, isOffer(record) ? record.lastAt : record?.at];
  return time.every((moment) => Number.isFinite(moment)) ? time : null;
}

// --- which periods can hold it --------------------------------------------------------------------

const marketIn = ({ market }) => (isMarket(market) ? market : 'unknown');

// The market all of these are of, unknown where they are of two, or where there are none.
const oneOf = (markets) => (new Set(markets).size === 1 ? markets[0] : 'unknown');

const isSameSpan = (one, other) => one !== null && one.after === other.after && one.by === other.by;

// The periods of a file in their order, with one of unknown market wherever the file does not cover the time. One period ends
// in the very span the next one begins in, so where that is not so, something between them is missing.
function stretchesOf({ periods }) {
  const stretches = [];
  let end = null; // of the period before
  for (const period of periods) {
    const isNext = stretches.length === 0 ? period.from.after === null : isSameSpan(end, period.from);
    if (!isNext) stretches.push({ market: null, from: end ?? { after: null, by: period.from.by }, to: period.from });
    stretches.push(period);
    end = period.to;
  }
  if (end !== null) stretches.push({ market: null, from: end, to: null });
  return stretches;
}

function canHold({ from, to }, [begin, until]) {
  if (to !== null && begin >= to.by) return false;
  return from.after === null || until > from.after || (until === from.after && from.after === from.by);
}

// What holds of a file for any number of records, worked out once. → { ofRecord, ofTrade }, each from one to its market.
// book: as for wordFinder().
export function marketsOf(file, book) {
  const stretches = stretchesOf(file);
  const isOff = (from, until) => isClockOff(file, from, until);
  // Of each stretch, whether it began at a time nobody knows, since a wrong clock wrote that down.
  const isLoose = stretches.map(({ from }) => isOff(from.after ?? -Infinity, from.by));
  // And since when the exchange had been watched in it. A time from before its first sight was told by a wrong clock as well.
  const watchedSince = stretches.map(({ from, watchedAt = null }) =>
    (watchedAt === null || watchedAt < from.by || isOff(watchedAt, watchedAt) ? Infinity : watchedAt));
  const byId = new Map(file.periods.map((period) => [period.id, period]));
  const findWord = wordFinder(file, book, ({ period }) => period === null || byId.has(period));

  const saidIn = ({ word: { period } }) => (period === null ? 'unknown' : marketIn(byId.get(period)));

  function byTime(record) {
    const time = timeOf(record);
    if (time === null) return 'unknown';
    const [begin, until] = time;
    const isAnywhere = isOff(begin, until) || (isTyped(record) && isOff(record.recordedAt, record.recordedAt));
    const isHeld = stretches.map((stretch) => isAnywhere || canHold(stretch, time));
    const isUnseen = isOffer(record) && record.begun !== true;
    // Over a change of unknown time it can be of the one behind it, and so on.
    for (let index = 1; index < stretches.length; index += 1) {
      if (isLoose[index] && isHeld[index - 1]) isHeld[index] = true;
    }
    // From the last to the first, since it can be of the one before that too.
    for (let index = stretches.length - 1; index > 0; index -= 1) {
      if ((isLoose[index] || isUnseen) && isHeld[index] && begin <= watchedSince[index]) isHeld[index - 1] = true;
    }
    return oneOf(stretches.filter((_, index) => isHeld[index]).map(marketIn));
  }

  // A word that may be about another record gives this one no market. But it is not known by its time either, where the word
  // says another one: the player may have corrected this very record.
  function ofRecord(record) {
    const found = findWord(record);
    if (found === null) return byTime(record);
    return found.isSure ? saidIn(found) : oneOf([saidIn(found), byTime(record)]);
  }

  // A trade in which nothing was bought is of the time it was started. Fills that cannot be read are of no known market.
  function ofTrade(trade) {
    const fills = [trade?.buys, trade?.sells].flatMap((list) => (Array.isArray(list) ? list : [null]));
    const found = findWord(trade);
    return found !== null ? saidIn(found) : oneOf((fills.length > 0 ? fills : [{ at: trade.createdAt }]).map(ofRecord));
  }

  return { ofRecord, ofTrade };
}

// record: an entry or an offer of the book, or a fill of a trade, as they are stored. trade: one of the ledger. book: as for
// wordFinder(). It says something of an offer alone. → 'main', 'hardcore' or 'unknown', never anything else.
export const marketOfRecord = (file, record, book) => marketsOf(file, book).ofRecord(record);
export const marketOfTrade = (file, trade) => marketsOf(file).ofTrade(trade);

// --- the records of one market --------------------------------------------------------------------

// → [those that are, those that are not], the first one the same list where that goes for all of them.
function split(list, isOwn) {
  const [own, others] = [[], []];
  for (const one of list) (isOwn(one) ? own : others).push(one);
  return [others.length === 0 ? list : own, others];
}

// Of these entries and offers those of one market, the unknown one too. → each list itself where nothing of it is put aside,
// and in `aside` the records that were. book: as for wordFinder(). It is asked for beside the lists, since they need not be all
// of it: a record that joinCuts() (portfolio/cuts.js) left out of them is still there, and so a word about it is not lost. A row
// that joinCuts() made of several records, all of one market, is of the market of the stored one it has the id of: by the times
// of the row, which are those of all of them, it could be of two.
export function onlyMarket(file, market, { entries, offers }, book) {
  const { ofRecord } = marketsOf(file, book);
  const stored = new Map((book?.offers ?? []).map((offer) => [offer.id, offer]));
  const isOwn = (record) => ofRecord(stored.get(record.id) ?? record) === market;
  const [[ownEntries, otherEntries], [ownOffers, otherOffers]] = [split(entries, isOwn), split(offers, isOwn)];
  return { entries: ownEntries, offers: ownOffers, aside: { entries: otherEntries, offers: otherOffers } };
}

export const onlyMain = (file, records, book) => onlyMarket(file, 'main', records, book);

// → { ledger, aside }: the ledger with the trades of the main game alone, itself where those are all, and the others.
export function onlyMainTrades(file, ledger) {
  const { ofTrade } = marketsOf(file);
  const [trades, aside] = split(ledger.trades, (trade) => ofTrade(trade) === 'main');
  return { ledger: trades === ledger.trades ? ledger : { ...ledger, trades }, aside };
}

// --- whether anything of it changed ---------------------------------------------------------------

// A short name for a text: two numbers of 32 bits, so that two texts that differ have two names as good as always.
function shortOf(text) {
  let [one, two] = [0x811C9DC5, 0x9E3779B1];
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    one = Math.imul(one ^ code, 0x01000193);
    two = Math.imul(two ^ code, 0x85EBCA6B);
  }
  return [one, two].map((half) => (half >>> 0).toString(36)).join('.');
}

// A short text that is another one wherever the file gives the character, or a record of the same book, another market, for
// the keys of what is worked out from them. It hangs on the periods, their markets, the words about periods, and on which
// records are one offer. It does not hang on what grows or what is left out: that would throw the list of Upgrades away every ten minutes, and at each "Leave
// out". Nor does it hang on what a word is about: with the book, that is asked of a word alone whose record is gone, and
// nothing writes such a word anew.
// Where everything the file covers is of one market no time is asked for. So neither a wrong clock nor that the exchange was
// watched is news there, and an ordinary main keeps its stamp.
export function stampOf(file) {
  const isOneMarket = new Set(stretchesOf(file).map(marketIn)).size <= 1;
  const periods = file.periods.map(({ id, market, from, to, watchedAt }) =>
    [id, market, from.after, from.by, to?.after, to?.by, isOneMarket ? null : watchedAt]);
  const words = Object.entries(file.records).filter(([, { period }]) => period !== undefined).map(([id, { period }]) => [id, period]);
  const clockOff = isOneMarket ? [] : (file.clockOff ?? []).map(({ after, by }) => [after, by]);
  return `${marketNow(file)} ${shortOf(JSON.stringify([periods, words, clockOff, file.cuts ?? []]))}`;
}
