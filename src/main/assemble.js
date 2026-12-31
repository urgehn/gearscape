// Everything that follows an account, put together: what is kept of the accounts and the judge over it (accounts.js), the sync
// that reads RuneLite and the hiscores, the two watches of the Grand Exchange, the prices an account gets, the engines, and the
// desk that asks where a character plays. The app builds it once, and tests build the very same, since no part of it shows by
// itself that it was given the wrong other one.
//
// It imports no electron. What reaches beyond the folder of the app is handed in.

import { noteClockOff, noteCuts } from '../shared/market/file.js';
import { wordOf } from '../shared/market/records.js';
import { noteWatched } from '../shared/market/settle.js';
import * as listedWorlds from '../shared/market/worlds.js';
import { countedOffers } from '../shared/portfolio/aside.js';
import { readPortfolioSettings } from '../shared/portfolio/settings.js';
import { createAccounts } from './accounts.js';
import { createCheckFile } from './checkFile.js';
import { createEngines } from './engines.js';
import { createExchangeWatch } from './exchange/watch.js';
import { inLog } from './inLog.js';
import { createMarketDesk } from './market/desk.js';
import { createPriceGate } from './market/gate.js';
import { createRecordFinder } from './market/recordOf.js';
import { createGearWatch } from './portfolio/watch.js';
import { tableOfMarket } from './sync/hiscores.js';
import { createSync } from './sync/index.js';
import { defaultRuneliteDir } from './sync/runeliteDir.js';

// dir: the userData folder. app: the version of the app. clock: createClock() (clock.js). settings: createSettings(), loaded.
// tables, isUnlocked: as createEngines() takes them. datasets: createDatasets(). timeseries: createTimeseriesCache().
// pastPrices: createPastPrices(). dayPrices: the same of a day ago, or none. hiscoresHttp: the client the hiscores are asked with. homedir, detectWindows: as createSync()
// takes them. emit(event, payload): sends an event to the page. onSync(): told after every event of the sync.
// pickFile, writeFile: as createCheckFile() takes them. worlds, now: the list of worlds and the clock of this computer, unless
// the app's own are to be used.
// → { store, markets, files, trades, notes, judge, sync, engines, gearWatch, exchangeWatch, marketDesk, saveCheckFile({ from, to }),
//     load(), stop(), close() }
//   load(): reads the accounts and their market files, before anything asks where one plays.
//   stop(): nothing is looked at any more. close(): what waits goes to the disk at once, as the last thing of all.
export function assemble({
  dir, app, clock, settings, tables, datasets, timeseries, pastPrices, dayPrices, hiscoresHttp, homedir, detectWindows, isUnlocked, emit,
  pickFile, writeFile, onSync = () => {}, worlds = listedWorlds, now = Date.now,
}) {
  const { store, markets, files, trades, notes, judge, load, close } = createAccounts({
    dir, app, clock, worlds, now, onMarketChange: (accountId) => marketDesk.changed(accountId),
  });
  const isKnown = (accountId) => store.get(accountId) !== null;
  // What the watch of the gear learns of a market is one change of its file, and nobody waits for the disk.
  const change = (account, fn) => {
    markets.change(account, fn).catch((error) => console.error('What was seen of the exchange could not be written to a market file:', inLog(error)));
  };

  // Writes down what every snapshot shows of the gear: the offers for it and the days it was used. It asks the engines below
  // what is gear, and they ask it in turn what the newest snapshot said.
  const gearWatch = createGearWatch({
    files,
    isGear: () => engines.isGear(),
    isOn: () => readPortfolioSettings(settings.get()).watch,
    isKnown,
    isSpokenFor: (accountId, offer) => wordOf(markets.held(accountId), offer) !== null,
    countedOf: (accountId, book) => countedOffers(markets.held(accountId), book),
    onCut: (account, restId, firstId) => change(account, (file) => noteCuts(file, [[restId, firstId]])),
    onWatched: (account, { periodId, at }) => change(account, (file) => noteWatched(file, periodId, at)),
    // With what stands in the slots now: an alert that said to buy one of them has done its part.
    onSeen: ({ id }) => emit('trades-seen', { accountId: id, itemIds: [...new Set((gearWatch.slotsOf(id) ?? []).map(({ itemId }) => itemId))] }),
  });

  const sync = createSync({
    settings,
    store,
    markets,
    judge,
    tableOf: (accountId) => tableOfMarket(markets.marketOf(accountId)),
    http: hiscoresHttp,
    homedir,
    now,
    detectWindows,
    // The page hears of it first.
    emit(event, payload) {
      emit(event, payload);
      marketDesk.looked();
      onSync();
    },
    onSnapshot: gearWatch.seen,
    missed: (name, before) => exchangeWatch.missed(name, before),
    wantsListed: (accountId) => marketDesk.wantsListed(accountId),
  });

  const marketDesk = createMarketDesk({
    store,
    markets,
    judge,
    recordOf: createRecordFinder({ store, files, trades }),
    listedOf: sync.listedOf,
    look: sync.look,
    emit,
    clock,
    now,
  });

  const engines = createEngines({
    gate: createPriceGate({ datasets, timeseries, pastPrices, dayPrices, marketOf: markets.marketOf, stampOf: markets.stampOf, viewOf: marketDesk.view }),
    marketFile: markets.held,
    changeMarket: (accountId, fn) => markets.change(store.get(accountId), fn),
    // What the player writes down has the time of this computer. While that is known to be wrong it says nothing of the market,
    // which is held before the record is there. The judge notes the same of what it sees, but only while RuneLite is open.
    onTyped(accountId, at) {
      if (clock.isWrong()) change(store.get(accountId), (file) => noteClockOff(file, { after: at, by: at }));
    },
    store,
    settings,
    tables,
    isUnlocked,
    trades,
    emit,
    portfolioFiles: files,
    gearWatch,
    // Through the sync, so that what was held is in the account once the page hears that it was done.
    saves: { isOther: judge.isOther, keptOut: judge.keptOut, claim: sync.claim, unclaim: sync.unclaim },
    now,
  });

  // Writes down every offer that is seen in the Grand Exchange slots, from the exporter's files as they come. Nothing is noted
  // of an account the player hid.
  const exchangeWatch = createExchangeWatch({
    dir: () => settings.get().runeliteDir || defaultRuneliteDir(homedir),
    accountOf(snapshot) {
      const account = judge.notedAs(snapshot);
      return account === null || sync.isHidden(account) ? null : account;
    },
    notes,
  });

  // Of the notes that stand under a name alone nobody could tell whose they are, and those are part of what is tested.
  const isShown = (id) => !sync.isHidden({ id, rsn: id.startsWith('rsn:') ? id.slice('rsn:'.length) : store.get(id)?.rsn });

  const { save: saveCheckFile } = createCheckFile({
    read: notes.read,
    books: async (ids) => new Map(await Promise.all(ids.map(async (id) => [id, await engines.portfolio.marked(id)]))),
    async names() {
      const mapping = (await datasets.get('mapping'))?.value ?? {};
      return (itemId) => mapping[itemId]?.name ?? null;
    },
    isShown,
    worldAt: (world, at) => worlds.worldAt(world, at, clock.now()),
    version: app,
    pickFile,
    writeFile,
  });

  return {
    store,
    markets,
    files,
    trades,
    notes,
    judge,
    sync,
    engines,
    gearWatch,
    exchangeWatch,
    marketDesk,
    saveCheckFile,
    load,
    stop() {
      sync.stop();
      exchangeWatch.stop();
    },
    close,
  };
}
