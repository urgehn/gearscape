// What GearScape keeps of the accounts, put together: the snapshots, the market files, the purchases and the days of use, the
// trades and the notes of the Grand Exchange, each in files of its own, and the judge over them, who says whose save a file of
// RuneLite shows (sync/judge.js).
//
// Two accounts can stand under one name: the one RuneLite names by its number, and one that is known by the name alone. Each of
// the six places joins the two by itself, so all six go by the one answer of the judge to whether they are one player, and none
// is made without it. The judge needs the places before it is there. Until then the answer is no, which leaves two accounts and
// is asked again with every use.

import path from 'node:path';
import { normaliseRsn } from '../shared/account.js';
import { HARDCORE_OPENED } from '../shared/market/markets.js';
import { createExchangeNotes } from './exchange/notes.js';
import { inLog } from './inLog.js';
import { createMarketStore } from './market/store.js';
import { createPortfolioFiles } from './portfolio/files.js';
import { createAccountStore } from './sync/accountStore.js';
import { createJudge } from './sync/judge.js';
import { createTrades } from './trades.js';

// dir: the userData folder of the app. app: its version. clock: what time it is for certain (clock.js).
// worlds: the list of worlds, and now() the clock of this computer, unless the app's own are to be used.
// onMarketChange(accountId, { isNewMarket, isNewStamp }): told by the market files.
export function createAccounts({ dir, app, clock, worlds, now = Date.now, onMarketChange = () => {} }) {
  let judge = null;
  const mayJoin = (id, namedId) => judge?.mayJoin(id, namedId) === true;

  const store = createAccountStore(path.join(dir, 'accounts'), { now, mayJoin });
  const markets = createMarketStore({
    dir,
    now,
    mayJoin,
    onChange(accountId, news) {
      onMarketChange(accountId, news);
      if (news.isNewMarket) judge?.lookBack(accountId).catch((error) => console.error('Could not look back at a market:', inLog(error)));
    },
  });
  const files = createPortfolioFiles({ dir, now, mayJoin });
  const trades = createTrades({ dir: path.join(dir, 'trades'), now, mayJoin });
  const notes = createExchangeNotes({ dir, app, isKnown: (id) => store.get(id) !== null, mayJoin });
  judge = createJudge({
    store,
    markets,
    // The version before kept what is remembered of a save with the days of use.
    useOf: async (account) => (await files.use.get(account)).save ?? null,
    async hasRecords(account) {
      const [book, ledger] = [await files.book.get(account), await trades.get(account)];
      return book.entries.length + book.offers.length + ledger.trades.length > 0;
    },
    async sightsOf({ id, rsn }) {
      const { accounts } = await notes.read({ from: HARDCORE_OPENED, to: Math.max(now(), HARDCORE_OPENED) });
      // Notes that are still under the name of the account are of it only where the two are one player.
      const namedId = `rsn:${normaliseRsn(rsn)}`;
      const isOwn = (noted) => noted === id || (noted === namedId && mayJoin(id, namedId));
      return accounts.filter((noted) => isOwn(noted.id)).flatMap(({ sights }) => sights);
    },
    ...(worlds === undefined ? {} : { worlds }),
    clock,
    now,
    onSettled: notes.answered,
  });

  return {
    store,
    markets,
    files,
    trades,
    notes,
    judge,
    // Reads the snapshots, and the market file of each account that has one. Before anything asks where an account plays.
    async load() {
      await store.load();
      await markets.load(store.list());
    },
    // The end of the app: what waits goes to the disk at once.
    close() {
      markets.close();
      notes.close();
    },
  };
}
