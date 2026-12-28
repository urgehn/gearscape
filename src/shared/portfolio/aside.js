// The records of an account that no sum counts: those of another market than the main game, those of which nobody knows the
// market, and all of them while the account gets no prices. They are shown in the history with everything the player wrote
// down or GearScape saw, and nothing is worked out of them: neither what they cost beside others, nor what a sale earned, nor a
// tax, which is not known to be the same there.

import { marketOfTrade, marketsOf, onlyMarket, wordsOf } from '../market/records.js';
import { uncountedRows } from './cost.js';
import { joinCuts } from './cuts.js';
import { repeatsOf } from './repeats.js';

// The offers that changed how many of an item there are, of whichever market: one that a change of market cut in two is one, and
// what the player left out is none, nor what looks like that seen again. file: the market file of the account. → for stock.js.
export function countedOffers(file, { offers, ...book }) {
  const joined = joinCuts(offers, file.cuts, marketsOf(file, { offers, ...book }).ofRecord);
  const repeats = repeatsOf(joined, { leftOutAt: wordsOf(file, { offers, ...book }).leftOutAt });
  return joined.filter(({ id, counted }) => counted !== 'no' && repeats.get(id)?.isOut !== true);
}

// file: the market file of the account. entries, offers: of its book. trades: of its ledger. All as they are stored.
// bankAt: when the bank was last read, null where that is not known. book: all the account has, these records among them, by
// which a word of the player is found again whose own record is gone (records.js).
// → rows for the `aside` of positionOf() and for historyOf() (cost.js), each with the market the record is of.
export function asideRows(file, { entries, offers, trades }, { bankAt, book }) {
  const main = onlyMarket(file, 'main', { entries, offers }, book);
  const hardcore = onlyMarket(file, 'hardcore', main.aside, book);
  const byMarket = { main, hardcore, unknown: hardcore.aside };
  const traded = Map.groupBy(trades, (trade) => marketOfTrade(file, trade));
  return Object.entries(byMarket).flatMap(([market, records]) =>
    uncountedRows({ entries: records.entries, offers: records.offers, trades: traded.get(market) ?? [], bankAt }).map((row) => ({ ...row, market })));
}
