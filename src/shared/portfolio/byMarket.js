// The records of an account put in order before anything is worked out from them: the offers a change of market cut in two are one
// again, and what is of another market is set aside. Bank and GE Trading both start from this, so that one purchase is the same
// purchase on both pages.

import { marketsOf, namesMarket, onlyMarket, wordsOf } from '../market/records.js';
import { cutsOf, joinCuts } from './cuts.js';
import { repeatsOf } from './repeats.js';
import { twinsOf } from './states.js';

const NO_RECORDS = Object.freeze({ entries: [], offers: [], trades: [] });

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
export function sortByMarket(file, market, { book, trades }) {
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
