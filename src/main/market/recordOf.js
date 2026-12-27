// What a word of the player about one record is found again by (market/desk.js): a purchase or a sale they typed, an offer
// GearScape saw, a trade of My Trades, or one purchase or sale of a trade. It is read from the files as they are, since the page
// knows a record by its id alone.

const NOTHING = Object.freeze({ side: null, price: null, total: null, at: null, offer: null });

function inBook({ entries, offers }, recordId) {
  const offer = offers.find(({ id }) => id === recordId);
  if (offer !== undefined) return { side: offer.side, itemId: offer.itemId, price: offer.listed, total: offer.total, at: offer.at, offer };
  const typed = entries.find(({ id }) => id === recordId);
  return typed === undefined ? null : { ...NOTHING, side: typed.side, itemId: typed.itemId, price: typed.price, total: typed.quantity };
}

function inTrades({ trades }, recordId) {
  for (const { id, itemId, buys, sells } of trades) {
    if (id === recordId) return { ...NOTHING, itemId };
    for (const [side, fills] of Object.entries({ buy: buys, sell: sells })) {
      const fill = fills.find((each) => each.id === recordId);
      if (fill !== undefined) return { ...NOTHING, side, itemId, price: fill.price, total: fill.quantity };
    }
  }
  return null;
}

// store: get(accountId) → the account, null for one that is not there. files: createPortfolioFiles(). trades: createTrades().
// → recordOf(accountId, recordId) as the desk takes it. It rejects where a file that has to be read for the answer cannot be.
export function createRecordFinder({ store, files, trades }) {
  return async function recordOf(accountId, recordId) {
    const account = store.get(accountId) ?? null;
    if (account === null) return null;
    const book = await files.book.get(account);
    const found = inBook(book, recordId) ?? inTrades(await trades.get(account), recordId);
    return found === null ? null : { ...found, book };
  };
}
