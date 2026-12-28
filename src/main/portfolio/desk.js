// The portfolio of the main process: what the gear of an account cost, how its price moved, whether it is used and what
// may be worth a look, and the records the player keeps of it. It works out none of that itself: how it is put together
// is settled in shared/portfolio/view.js, the bookkeeping in book.js; what is here is when to read what, and for whom.
//
// Who sees what: an ironman reads of value and use alone, everybody else of the own records too, and only with premium
// of what the prices did and what to make of it. What an account may not see is not read for it either. That is asked
// again after every wait, as a licence can end and a mode turn out to be another one meanwhile.
//
// Prices, and every sum, are those of the main game. What was bought and sold in another market is shown and counts nowhere, and
// an account that does not play in the main game, or of which that is not known, gets neither a price nor a sum: only what it
// owns, wears and wrote down. What the player changes is written down in every market alike.
//
// The page never waits for the prices of 30 days ago, nor for the first time the needs of the account are worked out: it is
// answered "waiting", and 'portfolio-checked' tells it once when that try is over. Needs that are worked out again are there
// in a moment as a rule, so for them it waits, but not for long: then it is answered "renewing" with those from before.

import { IRON_MODES } from '../../shared/account.js';
import { marketNow } from '../../shared/market/file.js';
import { marketsOf, namesMarket, onlyMarket, sayLeftOut, wordsOf } from '../../shared/market/records.js';
import { worthTelling } from '../../shared/portfolio/alerts.js';
import { asideRows } from '../../shared/portfolio/aside.js';
import { BookError, addEntry, removeEntry, setCounted, setMark } from '../../shared/portfolio/book.js';
import { cutsOf, joinCuts } from '../../shared/portfolio/cuts.js';
import { dayOf } from '../../shared/portfolio/days.js';
import { repeatsOf } from '../../shared/portfolio/repeats.js';
import { readPortfolioSettings } from '../../shared/portfolio/settings.js';
import { twinsOf } from '../../shared/portfolio/states.js';
import { emptyUse, markTold } from '../../shared/portfolio/use.js';
import { ACCESS, joinMarks, marksOf, portfolioItem, portfolioNews, portfolioView, readAt } from '../../shared/portfolio/view.js';

const CHECKED_EVENT = 'portfolio-checked';
const NEEDS_WAIT_MS = 2000;
const IRONMAN = Object.freeze({ ironman: true });
const UNREAD = Object.freeze({
  book: 'Could not read what was bought and sold:', use: 'Could not read the days gear was used:', trades: 'Could not read the recorded trades:',
});
const NO_NEEDS = Object.freeze({ state: 'off', needs: null, unchecked: [], done: null });
const NO_RECORDS = Object.freeze({ entries: [], offers: [], trades: [] });
const ANY_MARKET = Object.freeze(['main', 'hardcore', 'unknown']);

const seesMore = (access, than) => ACCESS.indexOf(access) > ACCESS.indexOf(than);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const byId = (offers) => new Map(offers.map((offer) => [offer.id, offer]));

// The purchases, sales and offers the player named a market for. offers: what joinCuts() made of those of the book. One that is made of several parts
// is among them for a word about any of its parts: the market of a second one is often not known until the player names it, and by that the two become
// one. A part without a row of its own is in the row of the part before it, unless nothing came in it. Then that row ends where the part begins.
// → Map(id of the row → id of the record the word was said of, by which it can be taken back)
function chosenOf(file, book, offers, wordOf) {
  const [parts, rows, cuts] = [byId(book.offers), byId(offers), cutsOf(book.offers, file.cuts)];
  const rowOf = ({ id, at }) => {
    if (rows.has(id) || !cuts.has(id)) return id;
    const before = rowOf(parts.get(cuts.get(id)));
    return rows.get(before)?.closedAt === at ? id : before;
  };
  const isNamed = (record) => namesMarket(file, wordOf(record));
  return new Map([...book.entries.filter(isNamed).map(({ id }) => [id, id]), ...book.offers.filter(isNamed).map((offer) => [rowOf(offer), offer.id])]);
}

// The records of an account by the market they are of. book, trades: as they are stored, null where they could not be read.
// market: the one whose records count, or null where none may.
// → { book, trades: with those alone, null where they were, aside: the other records, as stored,
//     repeats, twins, chosen: as view.js wants them. What stood in a slot before an offer can be of another market or another item, so these are
//     told of the whole book, before it is sorted }
function sortByMarket(file, market, { book, trades }) {
  // An offer that a change of market cut in two is put together first: whether it is one or two hangs on where both parts are of.
  const [{ ofRecord, ofTrade }, words] = [marketsOf(file, book), wordsOf(file, book)];
  const offers = book === null ? [] : joinCuts(book.offers, file.cuts, ofRecord);
  const all = { entries: book?.entries ?? [], offers };
  const own = market === null ? { ...NO_RECORDS, aside: all } : onlyMarket(file, market, all, book);
  const isOwn = (trade) => market !== null && ofTrade(trade) === market;
  return {
    book: book === null ? null : { ...book, entries: own.entries, offers: own.offers },
    trades: trades === null ? null : trades.filter(isOwn),
    aside: { ...own.aside, trades: (trades ?? []).filter((trade) => !isOwn(trade)) },
    repeats: repeatsOf(offers, { leftOutAt: words.leftOutAt }),
    twins: twinsOf(offers),
    chosen: book === null ? new Map() : chosenOf(file, book, offers, words.wordOf),
  };
}

// gate: createPriceGate(). marketFile(accountId): → the market file of the account. changeMarket(accountId, fn): → a promise of { file, isSaved }, fn
// being a function from that file to what it is after the change (main/market/store.js). onTyped(accountId, at): told of a purchase or sale that
// is written down, with the time it gets.
// bank(accountId): the Bank view of the engines. itemData(accountId): → { index, mapping, latest }, read as bank() reads it.
// skilling: Set of the names of skilling tools. needs(accountId): → { state: 'ready'|'renewing'|'waiting'|'failed'|'off', needs, unchecked,
//   done }, answered from what is held; done: a promise of the try whose outcome the answer lacks, true once that is over, or null.
// files: createPortfolioFiles(). trades: createTrades(). setupsOf, leftOut: of the watch. saves: whose save RuneLite shows, as the
// judge says it (sync/judge.js): isOther(accountId), keptOut(accountId) → the parts of the newest snapshot that were left out as
// older than another save, claim(accountId) and unclaim(accountId) → whether the word of the player could be taken.
// emit(event, payload): to the page. wait(ms): → a promise that resolves after that time.
export function createPortfolioDesk({
  gate, marketFile, changeMarket, onTyped = () => {}, store, settings, isUnlocked, bank, itemData, skilling, needs, files, trades, setupsOf, leftOut, saves, emit = () => {}, now = Date.now, wait = pause,
}) {
  if (gate === undefined || typeof marketFile !== 'function' || typeof changeMarket !== 'function') {
    throw new TypeError('createPortfolioDesk: gate, marketFile and changeMarket are needed');
  }
  const waitedFor = new WeakMap(); // promise of a try → Set of the accounts whose page waits for it
  const said = new Set(); // the files of which it was said that they cannot be read
  const toldUnsaved = new Map(); // account id → what was told of and could not be written down

  // → one of ACCESS, null for an account the store does not hold.
  function accessOf(accountId) {
    const account = store.get(accountId);
    if (!account) return null;
    if (IRON_MODES.includes(account.mode)) return 'ironman';
    return isUnlocked() ? 'premium' : 'free';
  }

  // → the content of a file, null where it cannot be read: the page says so and shows the rest.
  async function readFile(name, file, account) {
    try {
      return await file.get(account);
    } catch (error) {
      // The page is loaded again on every sync.
      if (!said.has(name)) console.error(UNREAD[name], error?.code ?? 'unknown');
      said.add(name);
      return null;
    }
  }

  async function readAll(accountId, access, withNeeds) {
    const account = store.get(accountId);
    const mayTrade = access !== 'ironman';
    const [bankView, items, use, book, ledger, needed] = await Promise.all([
      bank(accountId),
      itemData(accountId),
      readFile('use', files.use, account),
      mayTrade ? readFile('book', files.book, account) : null,
      mayTrade ? readFile('trades', trades, account) : null,
      access === 'premium' && withNeeds && gate.pricesOf(accountId).none === null ? needs(accountId) : NO_NEEDS,
    ]);
    const unread = Object.entries({ book: mayTrade && book === null, use: use === null, trades: mayTrade && ledger === null });
    return { bankView, items, use, book, trades: ledger?.trades ?? null, needed, unread: unread.filter(([, failed]) => failed).map(([name]) => name) };
  }

  // withNeeds: whether it is asked where the gear is needed, which has that worked out.
  // → { given: what view.js is made from, file: the market file, stored: { book, trades } as they are stored, tries: the promises of what the answer does not hold yet, renewal: the one of them that is
  // worth a wait, or null }, or null.
  async function gather(accountId, { withNeeds = true } = {}) {
    let access = accessOf(accountId);
    while (access !== null) {
      const read = await readAll(accountId, access, withNeeds);
      const allowed = accessOf(accountId);
      if (allowed === null || read.bankView === null) return null;
      // What was not read for the account as it was then is missing, so it is read again.
      if (seesMore(allowed, access)) {
        access = allowed;
        continue;
      }
      return assemble(accountId, allowed, read);
    }
    return null;
  }

  function assemble(accountId, access, { bankView, items, use, book, trades: recorded, needed, unread }) {
    const premium = access === 'premium';
    const { none, past } = gate.pricesOf(accountId);
    const asking = premium && none === null ? past.ask() : null;
    const month = premium ? past.state() : 'off';
    const at = now();
    const file = marketFile(accountId);
    const stored = { book, trades: recorded };
    const { aside, ...records } = sortByMarket(file, none === null ? 'main' : null, stored);
    const marketView = gate.viewOf(accountId);
    const given = {
      accountId, access, today: dayOf(at), now: at, settings: readPortfolioSettings(settings.get()), bank: bankView, ...items, skilling,
      use, leftOut: leftOut(accountId), otherSave: saves.isOther(accountId), keptOut: saves.keptOut(accountId), ...records,
      aside: asideRows(file, aside, { bankAt: readAt(bankView, 'bank'), book }), noPrices: none === null ? null : marketView, marketView, setups: premium ? setupsOf(accountId) : null,
      past: premium ? past.held()?.prices ?? null : null, needs: premium ? needed.needs : null, unchecked: premium ? needed.unchecked : [],
      states: { month, needs: premium ? needed.state : 'off' }, unread,
    };
    const tries = [month === 'waiting' ? asking : null, premium ? needed.done : null].filter((attempt) => attempt !== null);
    return { given, file, stored, tries, renewal: premium && needed.state === 'renewing' ? needed.done : null };
  }

  // One word for each try and account, however many pages wait. A promise of false is no try: a page that was told of it would
  // ask again at once, and so on.
  function tellWhenOver(attempt, accountId) {
    const waiting = waitedFor.get(attempt) ?? new Set();
    waitedFor.set(attempt, waiting);
    if (waiting.has(accountId)) return;
    waiting.add(accountId);
    attempt.then((wasTried) => {
      if (wasTried === true) emit(CHECKED_EVENT, { accountId });
    });
  }

  const answer = (accountId, make) => gate.settled(accountId, () => answerNow(accountId, make));
  async function answerNow(accountId, make) {
    let found = await gather(accountId);
    if ((found?.renewal ?? null) !== null) {
      await Promise.race([found.renewal, wait(NEEDS_WAIT_MS)]);
      found = await gather(accountId);
    }
    if (found === null) return null;
    for (const attempt of found.tries) tellWhenOver(attempt, accountId);
    return make(found.given);
  }

  // → the PortfolioView of view.js, null for an account the store does not hold. Never { locked: true }: there is a part of it for
  // everybody, and `ironman` and `premium` say which one this is.
  const view = (accountId) => answer(accountId, portfolioView);

  // key: of a family. → portfolioItem() of view.js, null where the account neither has it nor has records of it.
  const item = (accountId, key) => answer(accountId, (given) => portfolioItem(given, key));

  // The player says that the save RuneLite shows is that of the account, or takes that back. → { ok: true }, or { error: 'not-now' }
  // where there is none that this could be said of.
  async function ownSave(accountId, { isOwn = true } = {}) {
    const isTaken = await (isOwn ? saves.claim(accountId) : saves.unclaim(accountId));
    return isTaken ? { ok: true } : { error: 'not-now' };
  }

  // --- what the player changes ------------------------------------------------------------------

  // What stands in the way of a change, or undefined.
  function refusal(accountId) {
    const access = accessOf(accountId);
    if (access === null) return null;
    return access === 'ironman' ? IRONMAN : undefined;
  }

  // What the page is told of a change that could not be stored.
  function unstored(error) {
    if (error instanceof BookError || error?.code === 'newer-file') return { error: error.code };
    console.error('Could not store a change of the portfolio:', error?.code ?? 'unknown');
    return { error: 'not-saved' };
  }

  // One change of the records. → null (no such account) | { ironman: true } | { ok: true } | { error: code }: a code of the book, 'newer-file', or
  // 'not-saved' where the file could not be written. Nothing was stored where there is an error.
  async function change(accountId, work) {
    const refused = refusal(accountId);
    if (refused !== undefined) return refused;
    try {
      await files.book.change(store.get(accountId), work);
      return { ok: true };
    } catch (error) {
      return unstored(error);
    }
  }

  // As change(), for one item: { error: 'no-item' } for what is no gear, and { error: 'no-data' } while it is not known what is. isTraded: whether
  // it has to be an item of the Grand Exchange too. work(book, index, help)
  async function changeItem(accountId, itemId, { isTraded }, work) {
    if (refusal(accountId) !== undefined) return refusal(accountId);
    const { index, mapping } = await itemData(accountId);
    // The wait may have changed that.
    if (refusal(accountId) !== undefined) return refusal(accountId);
    if (index.families.size === 0 || (isTraded && mapping === null)) return { error: 'no-data' };
    if (index.familyOf(itemId) === null || (isTraded && !Object.hasOwn(mapping, itemId))) return { error: 'no-item' };
    return change(accountId, (book, help) => work(book, index, help));
  }

  // A purchase is stored with how many of the gear were there when it was typed, those on their way with them, and of how many of
  // these no price was known: it is the price of those, as far as it goes. What was known of them is what the records of the market
  // say that the character plays in: gear does not come along from one to the other.
  async function record(accountId, { side, itemId, quantity, price, day }) {
    const found = side === 'buy' && refusal(accountId) === undefined ? await gather(accountId, { withNeeds: false }) : null;
    return changeItem(accountId, itemId, { isTraded: true }, (book, index, { now: at, newId }) => {
      // By the records as they are by now.
      const ownedBy = ({ given, file, stored }) => {
        const { aside: _others, ...records } = sortByMarket(file, marketNow(file), { ...stored, book });
        return portfolioItem({ ...given, ...records, aside: [], noPrices: null }, index.familyOf(itemId).key);
      };
      const owned = found === null ? null : ownedBy(found);
      const { missing, onTheWay } = owned?.cost ?? { missing: 0, onTheWay: 0 };
      onTyped(accountId, at);
      return addEntry(book, { side, itemId, quantity, price, day, ofOwned: missing, ownedThen: (owned?.qty ?? 0) + onTheWay }, { now: at, id: newId() });
    });
  }
  const remove = (accountId, { id }) => change(accountId, (book) => removeEntry(book, id));

  // Writes down when an offer was left out. → { undo }, which puts back what was said before, or { error } as unstored() has it, with everything as
  // it was.
  async function sayWhen(accountId, offer, at) {
    let before = null;
    const say = (time) => changeMarket(accountId, (file) => {
      before = file.records[offer.id]?.leftOut ?? null;
      return sayLeftOut(file, offer, time);
    });
    try {
      const { isSaved } = await say(at);
      const earlier = before;
      // What was said before is held again at once. That it is not on disk either does no harm: a time says nothing without its "Leave out".
      const undo = () => say(earlier).catch(() => {});
      if (isSaved) return { undo };
      await undo();
      return unstored({ code: 'no-market' });
    } catch (error) {
      return unstored(error);
    }
  }

  // The player leaves a record out, counts it, or takes that back. When an offer was left out decides whether what is seen later is that one again,
  // so the time of it is written down first, and without it nothing is left out: a time without its "Leave out" says nothing, but one that is left
  // out without its time is taken for one of long ago, and what was bought since would be left out with it. For the same reason a record that is
  // to count again counts first, and then the time is taken away: where that cannot be done it is no matter. The time is that at which the player
  // pressed the button, however long the files take.
  async function count(accountId, { id, counted }) {
    const at = now();
    const keep = () => change(accountId, (book) => setCounted(book, id, counted));
    if (refusal(accountId) !== undefined) return refusal(accountId);
    // A book that cannot be read cannot be changed either, and that says why.
    const book = await files.book.get(store.get(accountId)).catch(() => null);
    const offer = book?.offers.find((one) => one.id === id);
    // Of what is typed no time is needed.
    if (offer === undefined) return keep();
    if (counted !== 'no') {
      const answer = await keep();
      const hasTime = sayLeftOut(marketFile(accountId), offer, null) !== marketFile(accountId);
      if (answer?.ok === true && hasTime) await changeMarket(accountId, (file) => sayLeftOut(file, offer, null)).catch(() => {});
      return answer;
    }
    // One that is left out already keeps the time it has.
    if (offer.counted === 'no') return keep();
    const { error, undo } = await sayWhen(accountId, offer, at);
    if (error !== undefined) return { error };
    const answer = await keep();
    if (answer?.ok !== true) await undo();
    return answer;
  }

  // A mark is of the whole family and stands under one id of it. The page may name another one than the last time, so what
  // stands under any of them is joined first. Gear that cannot be traded can be kept too.
  const mark = (accountId, { itemId, keep, cost }) => changeItem(accountId, itemId, { isTraded: false }, (book, index) => {
    const { key } = index.familyOf(itemId);
    const marked = Object.keys(book.marks).map(Number).filter((id) => index.familyOf(id)?.key === key);
    const before = joinMarks(marked.map((id) => book.marks[id])) ?? {};
    const cleared = marked.reduce((next, id) => setMark(next, id, { keep: false, cost: null }).book, book);
    return setMark(cleared, marked[0] ?? itemId, { keep: keep ?? before.keep, cost: cost === undefined ? before.cost : cost });
  });

  // --- how sure Bank is of each offer -----------------------------------------------------------

  // → the offers of the whole book as Bank has them, in its order, each with `mark`: one of STATES (states.js). What stands in two records is held
  // against those of its own market alone. [] for an account without records, or that may have none. Rejects where the book cannot be read.
  async function marked(accountId) {
    if (refusal(accountId) !== undefined) return [];
    const account = store.get(accountId);
    const [book, ledger, { index }] = await Promise.all([files.book.get(account), readFile('trades', trades, account), itemData(accountId)]);
    // The wait may have changed that.
    if (refusal(accountId) !== undefined) return [];
    const [file, access, stored] = [marketFile(accountId), accessOf(accountId), { book, trades: ledger?.trades ?? null }];
    const found = new Map(ANY_MARKET.flatMap((market) => {
      const { aside: _others, ...records } = sortByMarket(file, market, stored);
      const marks = marksOf({ access, index, ...records });
      return records.book.offers.map((offer) => [offer.id, { ...offer, mark: marks.get(offer.id) }]);
    }));
    return book.offers.flatMap(({ id }) => found.get(id) ?? []);
  }

  // --- what the alerts tell ---------------------------------------------------------------------

  // → what was told of the account and when. A day that could not be written down may be older than the one the file has by now.
  function toldBefore({ told: written }, accountId) {
    const told = { ...written };
    for (const [key, day] of Object.entries(toldUnsaved.get(accountId) ?? {})) if (told[key] === undefined || told[key] < day) told[key] = day;
    return told;
  }

  // → what there is to tell of the gear, of worthTelling(): empty also for an account that may not have alerts, or has them off;
  // null while the prices of now or then are not there, so that all of a day goes into one notification. Nothing told hangs on where the
  // gear is needed, so that is not asked: it would be worked out while nobody looks.
  const notable = (accountId) => gate.settled(accountId, ({ none, past }) => notableBy(accountId, none, past));
  async function notableBy(accountId, none, past) {
    const wantsNone = () => accessOf(accountId) !== 'premium' || !readPortfolioSettings(settings.get()).alerts;
    if (none !== null || wantsNone()) return [];
    // It is asked every minute until there is something to judge by, so nothing else is read before.
    past.ask();
    if (past.state() !== 'ready') return null;
    const found = await gather(accountId, { withNeeds: false });
    if (found === null || wantsNone()) return [];
    const { given } = found;
    if (given.latest === null || given.states.month !== 'ready') return null;
    // Without the days of use there are still the prices.
    const use = given.use ?? emptyUse();
    return worthTelling(portfolioNews({ ...given, use }), given.settings, toldBefore(use, accountId), given.today);
  }

  // keys: toldKeys() of what the player was told of. Where that cannot be written down it is known until GearScape closes. Never rejects.
  async function told(accountId, keys) {
    const account = store.get(accountId);
    if (!account) return;
    const today = dayOf(now());
    try {
      await files.use.change(account, (use) => ({ use: markTold(use, keys, today) }));
    } catch (error) {
      console.error('Could not store what was told of the gear:', error?.code ?? 'unknown');
      toldUnsaved.set(accountId, { ...toldUnsaved.get(accountId), ...Object.fromEntries(keys.map((key) => [key, today])) });
    }
  }

  return { view, item, ownSave, record, remove, count, mark, marked, notable, told };
}
