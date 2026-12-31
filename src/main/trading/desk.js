// The GE Trading Assistant of the main process: the ranked list with the best trades right now, the plan
// for one item, and the trades the player makes in the game, which come out of the offers PvMCore saw in the Grand Exchange
// (portfolio/watch.js writes them into the book of the account) without a word of the player. It decides nothing about a trade itself:
// the ranking (shared/trading/signals.js), the check against the last week (check.js), the choice (best.js) and
// what became of the offers (deals.js) are pure and shared; what is here is when to ask for what, and for whom.
//
// Every call names an account and is refused for one that cannot trade or while the app is locked. The prices are those of
// the main game, and come through the gate of an account (main/market/gate.js): one that plays elsewhere, or of whom that is
// not known, gets no advice. Its trades are seen all the same, and stand beside the sums without a figure.
// Price histories are asked for the short list alone, once for each set of 5-minute averages (or when
// the player changes what the list is made from, or it was made from old prices), and for the few items that fell
// unusually far when the alerts look. They live in the memory of the cache of timeseries. Each round of checks goes on where
// the one before it ended: what passed is looked at again, and what did not makes room for the next ones of the list.

import { IRON_MODES } from '../../shared/account.js';
import { namesMarket, wordsOf } from '../../shared/market/records.js';
import { asideRows } from '../../shared/portfolio/aside.js';
import { sortByMarket } from '../../shared/portfolio/byMarket.js';
import { timeOfDay } from '../../shared/portfolio/days.js';
import { isCurrentPrices } from '../../shared/prices.js';
import { readAlertSettings } from '../../shared/trading/alerts.js';
import { describeTrade, judge, judgeTrades, pickTrades, shortlist } from '../../shared/trading/best.js';
import { checkTrade } from '../../shared/trading/check.js';
import { dealStatistics, dealsOf, dealsToFollow, isUnderWay, limitLedger } from '../../shared/trading/deals.js';
import { describeDrop, dropCandidates, dropOf } from '../../shared/trading/drops.js';
import { LedgerError, deleteTrade, limitUsed } from '../../shared/trading/ledger.js';
import { cleanTrading } from '../../shared/trading/model.js';
import { readTradingPrefs } from '../../shared/trading/prefs.js';
import { budgetOf, describeItem, maxPerItemOf, rankOpportunities } from '../../shared/trading/signals.js';

// The latest prices and the averages of the last hour, and those of the last 5 minutes, without a
// current copy of which nothing is ranked. For each of the three the page waits this long and no longer:
// a list that is only being renewed then stays on screen, and a slow answer holds up neither the page
// nor the word that the list is out of date.
const PRICES = ['prices', 'prices-1h', 'prices-5m'];
const DATASETS = ['mapping', ...PRICES];
const WAIT_MS = 1500;
// The alerts look while nobody waits for a page.
const PATIENT_MS = 30 * 1000;
// A ranking holds the ages of its trades, so it is made again this often even while no new prices arrive.
const RERANK_MS = 60 * 1000;
// A history is a week in steps of an hour, so a copy serves for a good part of one.
const HISTORY = '7d';
const HISTORY_AGE_MS = 20 * 60 * 1000;
// Where a newer one did not come, the one before it still says enough for this long.
const OLD_HISTORY_MS = 60 * 60 * 1000;
// What did not pass is not looked at again for this long: the hours it was refused for are still there.
const REFUSED_MS = 30 * 60 * 1000;
// A history of one item that could not be fetched is asked for again after this long.
const RETRY_MS = 2 * 60 * 1000;
// What was recommended is kept an eye on for as long as a trade in it may take, twice over: the player may have bought it late.
// The price it is held to is the highest of the last half day it was recommended at.
const ADVISED_MS = 24 * 60 * 60 * 1000;
const ADVISED_AT_MS = 12 * 60 * 60 * 1000;
// It is told of from this far below that, and from 1 gp, the smallest step there is. On 30 December 2026 items that swing
// by habit came no further down over half a day, by the measure of averagedPrices().
const SINKING = 0.07;
// How many alerts the page can list again.
const ALERTS_KEPT = 20;
const FOUND = 20;
// How many of a list the page is given until it asks for all of it.
const LISTED = 50;
const LIMIT_WINDOW_MS = 4 * 60 * 60 * 1000;
const CHECKED_EVENT = 'trading-checked';
const NO_PRICE = Object.freeze({ good: false, code: 'no-price', text: 'There are no current prices for it on both sides.', profitConfidence: null, fillConfidence: null });

const fetchedAt = (entry) => entry?.fetchedAt ?? null;
// Where a row beside the sums comes from, as deals.js names it.
const SOURCES = Object.freeze({ offer: 'seen', trade: 'written' });
const timeOf = ({ at, day }) => at ?? (day === null ? 0 : timeOfDay(day, 'noon'));

function atMost(promise, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    promise.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

// gate: createPriceGate(). marketFile(accountId) → the market file of an account as it is now, an empty one where there is
// none. books: { get(account) } → the book of what was bought and sold, as createPortfolioFiles() keeps it. slotsOf(accountId) → the filled
// slots of the Grand Exchange at the newest look, null where there was none (portfolio/watch.js). holdingsOf(account, book) → a promise of
// { countOf, bankAt } as deals.js wants them. trades: createTrades(), with what an earlier version let the player write down.
// emit(event, payload): to the page.
export function createTradingDesk({
  gate, marketFile, store, settings, books, slotsOf = () => null, holdingsOf = async () => ({ countOf: null, bankAt: null }), trades, isUnlocked, emit = () => {}, now = Date.now,
  waitMs = WAIT_MS,
}) {
  if (typeof gate?.pricesOf !== 'function' || typeof marketFile !== 'function') throw new TypeError('createTradingDesk: expected a price gate and marketFile');
  if (typeof books?.get !== 'function') throw new TypeError('createTradingDesk: expected the books of the accounts');
  let viewCache = null; // { key, view }: the last answer of view()
  // The short list whose histories were asked for last: { key, ids, old, done: a promise, over, told }.
  // old: which prices it was made from that were out of date. told: whether a page was answered "checking" and
  // is to hear of the end.
  let batch = null;
  // What the rounds of checks have shown so far for one budget, one set of open trades and so on: { standing, passed: Set of
  // item ids, refused: Map of item id to { at, refused: of judgeTrades() } }. In memory alone, and half an hour at the most.
  let rounds = null;
  const advised = new Map(); // account id → Map of item id to { at, last, price, name, icon }: what it was recommended
  const failedAt = new Map(); // item id → when the history that item() asked for did not come
  let saidUnread = false;
  const alerted = new Map(); // account id → the alerts it was sent since the app was started, the newest first

  // What every call that rests on prices answers instead of data, or null for an account that may use it. An ironman cannot
  // trade, which is said whether or not the app is unlocked; it is read from the account of now and never stored. So is it
  // that there are no prices for where the account plays: nobody is to buy what they then cannot use. An account the store does
  // not hold is not refused here.
  function refusal(accountId) {
    const account = store.get(accountId);
    if (!account) return null;
    if (IRON_MODES.includes(account.mode)) return { ironman: true };
    if (gate.marketOf(accountId) !== 'main') return { noPrices: gate.viewOf(accountId) };
    return isUnlocked() ? null : { locked: true };
  }

  // What stands in the way of `accountId`: → { answer } to give at once, or { account }. needsPrices: false for what goes on
  // without them, as looking at what was bought and sold.
  function admit(accountId, { needsPrices = true } = {}) {
    const account = store.get(accountId);
    if (!account) return { answer: null };
    const refused = refusal(accountId);
    if (refused === null) return { account };
    if (needsPrices || refused.noPrices === undefined) return { answer: refused };
    return isUnlocked() ? { account } : { answer: { locked: true } };
  }

  // The prices and their state, once they had a moment to arrive.
  async function readPrices(prices, patienceMs) {
    const { registry } = gate;
    // The 5-minute averages first: few requests run at a time, and nothing is listed without them. The
    // latest prices are waited for as well, or the first list in a while would be made from the old ones.
    await Promise.all([prices.read(['prices-5m', 'prices', 'prices-1h'], { waitAtMostMs: patienceMs }), registry.get('mapping')]);
    // What is held now, so that the copies are those whose state status() tells.
    const [mapping, priced] = await Promise.all([registry.get('mapping', { wait: false }), prices.read(PRICES, { wait: false })]);
    // Where the market changed meanwhile there is nothing of them, and settled() of the gate has the answer made anew.
    const data = { mapping, ...priced };
    // A stored copy without the times of the trades counts as none: its age cannot be told.
    if (!isCurrentPrices(data.prices?.value)) data.prices = null;
    const states = registry.status();
    const isStale = (name) => states.some((entry) => entry.name === name && entry.stale);
    const hasFailed = (name) => states.some((entry) => entry.name === name && (entry.error ?? null) !== null);
    const at = now();
    const recentAt = fetchedAt(data['prices-5m']);
    const expiresAt = recentAt === null ? null : recentAt + states.find(({ name }) => name === 'prices-5m').ttlMs;
    const averages = { fetchedAt: recentAt, expiresAt, stale: recentAt !== null && (isStale('prices-5m') || at >= expiresAt), failed: hasFailed('prices-5m') };
    return {
      data,
      at,
      averages,
      prices: { fetchedAt: fetchedAt(data.prices), stale: data.prices !== null && isStale('prices') },
      volumes: { fetchedAt: fetchedAt(data['prices-1h']), stale: isStale('prices-1h'), failed: hasFailed('prices-1h') },
      ranks: data.prices !== null && recentAt !== null && !averages.stale,
    };
  }

  const bareDeal = ({ earnings, ...deal }) => deal;
  // Name and picture of an item, by the item data of the wiki.
  const infoFrom = (mapping) => (itemId) => entryOf(mapping, itemId);

  // What is stored of an account: → { stored: its book, ledger: what was written down by hand }. Rejects where either cannot be read.
  async function readRecords(account) {
    const [stored, ledger] = await Promise.all([books.get(account), trades.get(account)]);
    return { stored, ledger };
  }

  // The trades written down by hand of which the player named the market, each [its id, its id], as `chosen` of byMarket.js has the others.
  function namedTrades(file, ledger) {
    const { wordOf } = wordsOf(file);
    return ledger.trades.filter((trade) => namesMarket(file, wordOf(trade))).map(({ id }) => [id, id]);
  }

  // The trades of an account in the main game → as dealsOf() has them
  async function tradesOf(account, { stored, ledger }, { mapping, sellOf }) {
    const holdings = await holdingsOf(account, stored);
    const file = marketFile(account.id);
    const own = sortByMarket(file, 'main', { book: stored, trades: ledger.trades });
    const chosen = new Map([...own.chosen, ...namedTrades(file, ledger)]);
    return dealsOf({ ...own, chosen }, { ...holdings, slots: slotsOf(account.id), infoOf: infoFrom(mapping), sellOf });
  }

  // The same for the list and the alerts. A file that cannot be read is no reason to withhold those, but the page says that
  // what is under way and the buy limits are not counted.
  async function recorded(account, market) {
    try {
      return { ...await tradesOf(account, await readRecords(account), { mapping: market.data.mapping, sellOf: sellPrices(market) }), failed: false };
    } catch (error) {
      // The page asks every half minute.
      if (!saidUnread) console.error('Could not read what was bought and sold:', error?.code ?? 'unknown');
      saidUnread = true;
      return { deals: [], log: [], failed: true };
    }
  }

  // → { open: Set of the ids of the items a trade is under way in, used: { [item id]: { quantity } } of the buy limits }
  function commitments({ deals, log }, at) {
    const recent = new Set(log.filter(({ side, isOut, lastAt }) => side === 'buy' && !isOut && lastAt > at - LIMIT_WINDOW_MS).map(({ itemId }) => itemId));
    const bought = limitLedger(log.filter(({ itemId }) => recent.has(itemId)));
    return {
      open: new Set(deals.filter((deal) => isUnderWay(deal, at)).map(({ itemId }) => itemId).sort((a, b) => a - b)),
      used: Object.fromEntries([...recent].map((itemId) => [itemId, { quantity: limitUsed(bought, itemId, at).quantity }])),
    };
  }

  const pricesFor = ({ data, at }, { prefs, watchlist, used }) => ({
    latest: data.prices.value,
    avg5m: data['prices-5m'].value,
    avg1h: data['prices-1h']?.value,
    mapping: data.mapping?.value,
    prefs,
    now: at,
    watchlist,
    limitUsed: used,
  });

  const checkOf = (row, points, prefs, at) =>
    checkTrade({ row, points, now: at, budget: budgetOf(prefs), maxPerItem: maxPerItemOf(prefs), risk: prefs.riskTolerance });

  function roundsOf(standing) {
    if (rounds?.standing !== standing) rounds = { standing, passed: new Set(), refused: new Map() };
    return rounds;
  }

  // Those that did not pass a short while ago, without the ones that are looked at now.
  function refusedLately({ refused }, at, but = new Set()) {
    for (const [id, entry] of refused) if (at < entry.at || at - entry.at >= REFUSED_MS) refused.delete(id);
    return [...refused].filter(([id]) => !but.has(id));
  }

  // Asks for the histories of the best rows, once for each `key`, and once more where the first time was
  // with old latest prices or hourly figures and they are new now. A request that fails is asked again with the next list
  // and not before: a page that is loaded every half minute must not become a stream of requests while
  // the prices cannot be reached.
  function check(key, rows, { open, accountId, old, prices, seen, at }) {
    const ids = shortlist(rows, { open, first: seen.passed, skip: new Set(refusedLately(seen, at).map(([id]) => id)) }).map(({ id }) => id);
    // Where nothing was in reach before, a price that moved may have brought something there.
    if (batch?.key === key && batch.old.every((name) => old.includes(name)) && (batch.ids.length > 0 || ids.length === 0)) return batch;
    const started = { key, ids, old, over: false, told: false };
    let failures = 0;
    started.done = Promise.all(ids.map((id) => prices.series.get(id, HISTORY, { maxAgeMs: HISTORY_AGE_MS }).catch(() => {
      failures += 1;
    }))).then(() => {
      started.over = true;
      // The market changed: there is no list any more that these were asked for.
      if (gate.stampOf(accountId) !== prices.stamp) return;
      if (failures > 0) console.error(`Could not get the price history of ${failures} of ${ids.length} items.`);
      if (started.told && batch === started) emit(CHECKED_EVENT, { accountId });
    });
    batch = started;
    return started;
  }

  const NOTHING = Object.freeze({ best: null, alternatives: [], avoid: [], against: {}, checked: 0, refused: {}, reason: null, renewing: false });

  // The best trades out of `rows` as the histories held now have it: those of `ids` are judged, and what the rounds before
  // refused counts as well. isRound: this is what the round found, to go on from, unless it was made with old prices.
  function pick(rows, ids, { open, prefs, at, prices, seen, isRound = false }) {
    const byId = new Map(rows.map((row) => [row.id, row]));
    const candidates = ids.map((id) => byId.get(id)).filter(Boolean);
    const checks = new Map();
    for (const row of candidates) {
      const series = prices.series.held(row.id, HISTORY, { maxAgeMs: OLD_HISTORY_MS });
      if (series !== null) checks.set(row.id, checkOf(row, series.points, prefs, at));
    }
    const { good, refused } = judgeTrades({ rows: candidates, checks, open, budget: budgetOf(prefs), least: prefs.minTradeProfit });
    const before = refusedLately(seen, at, new Set(ids)).map(([, entry]) => entry.refused);
    if (isRound) {
      seen.passed = new Set(good.map(({ id }) => id));
      for (const entry of refused) seen.refused.set(entry.id, { at, refused: entry });
    }
    return pickTrades({ good, refused: [...refused, ...before], listed: rows.length, failed: candidates.length - checks.size });
  }

  // What an account was recommended in the last day.
  function adviceOf(accountId, at) {
    const known = advised.get(accountId) ?? new Map();
    for (const [id, { last }] of known) if (at < last || at - last >= ADVISED_MS) known.delete(id);
    return known;
  }

  // What an item costs between its two sides, by the averages of five minutes and by those of the last hour: either alone
  // jumps about. → one or two prices, none where neither has both sides.
  function averagedPrices({ data }, itemId) {
    return ['prices-5m', 'prices-1h'].map((name) => data[name]?.value?.[itemId])
      .filter((entry) => entry?.avgHighPrice > 0 && entry.avgLowPrice > 0)
      .map(({ avgHighPrice, avgLowPrice }) => (avgHighPrice + avgLowPrice) / 2);
  }

  // Keeps what the account is recommended now, for sinking(): at the lower of its two prices, as the higher one counts there.
  function noteAdvice(accountId, market, { best, alternatives }) {
    const { at } = market;
    const known = adviceOf(accountId, at);
    for (const { id, name, icon } of [best, ...alternatives]) {
      const prices = averagedPrices(market, id);
      if (prices.length === 0) continue;
      const price = Math.min(...prices);
      const before = known.get(id);
      const keeps = before !== undefined && before.price > price && at - before.at < ADVISED_AT_MS;
      known.set(id, { name, icon: icon ?? null, price: keeps ? before.price : price, at: keeps ? before.at : at, last: at });
    }
    advised.set(accountId, known);
  }

  // → null (no such account) | { ironman: true } | { noPrices: what the page is told of the market } | { locked: true }
  //   | { accountId, asOf, prices: { fetchedAt: ms|null, stale }, averages: { fetchedAt: ms|null, expiresAt: ms|null, stale, failed },
  //       volumes: { fetchedAt: ms|null, stale, failed }, rows: [Opportunity], prefs, counts: { ranked, watched },
  //       best: { state, best, alternatives, avoid, against, checked, refused, reason, renewing }, openItems: [item id], openTrades: how many, following: [deal], tradesFailed,
  //       alerts: the settings of the trade alerts, recentAlerts: [alertOf()], the newest first, introSeen: whether the introduction was closed }
  // prices is the state of the latest prices, averages that of the 5-minute averages (prices-5m;
  // expiresAt: when they are out of date), volumes that of the hourly figures (prices-1h). failed: the
  // last try to fetch them did. Without hourly figures the volumes of the rows are null.
  // The 5-minute averages hold the buy and sell prices to cautious levels. While there are none, or only
  // old ones, rows is empty: a list without them would promise more than it should. counts.watched is
  // then how many items are watched, else how many of the rows are. Without the latest prices fetchedAt
  // is null and rows is empty too: the averages alone are no list of flips.
  // best.state: 'ready' (there is one), 'none' (nothing is good enough, reason says why), 'checking' (the
  // histories are on their way; 'trading-checked' follows), 'unavailable' (they could not be fetched),
  // 'paused' (there is no list to choose from, or no hourly volumes yet to choose by). best, alternatives and avoid: of
  // pickTrades() of best.js. checked: how many the rounds of the last half hour looked at. renewing: the next round is on its
  // way, and what is here is what passed the last one, at the prices of now; 'trading-checked' follows then too.
  // openItems: those a trade is under way in, which are not recommended. following: their trades and the ones that ended in the last day, as
  // deals.js has them.
  // The same object until the prices, their state, the preferences, the watchlist, the trades or the
  // checks change, or a minute passes; the price lists themselves stay here.
  const view = (accountId, { patienceMs = waitMs } = {}) => gate.settled(accountId, (prices) => viewBy(prices, accountId, patienceMs));

  async function viewBy(pricesNow, accountId, patienceMs) {
    const first = admit(accountId);
    if (!first.account) return first.answer;
    const market = await readPrices(pricesNow, patienceMs);
    const known = await recorded(first.account, market);
    // The account too: an item may have been watched, or the account changed, during the wait.
    const { account, answer } = admit(accountId);
    if (!account) return answer;

    const { data, at, averages, prices, volumes, ranks } = market;
    const prefs = readTradingPrefs(settings.get());
    const { watchlist } = cleanTrading(account.manual?.trading);
    const { open, used } = commitments(known, at);
    const following = dealsToFollow(known.deals, at).map(bareDeal);
    const tradesFailed = known.failed;
    const alerts = readAlertSettings(settings.get());
    const introSeen = settings.get().tradingIntroSeen === true;
    const recentAlerts = alerted.get(account.id) ?? [];
    // How much of a limit is used in what is under way is no matter for the checks: that is not recommended. So an offer that fills bit by
    // bit does not begin them anew each time.
    const standing = [account.id, pricesNow.stamp, prefs, [...open], Object.entries(used).filter(([id]) => !open.has(Number(id)))];
    const key = JSON.stringify([
      standing, used, following, alerts, recentAlerts[0]?.key ?? null, introSeen, watchlist, prices, volumes, averages, tradesFailed, Math.floor(at / RERANK_MS), ...DATASETS.map((name) => fetchedAt(data[name])),
    ]);

    const kept = viewCache?.key === key ? viewCache : null;
    if (kept !== null && kept.view.best.state !== 'checking' && !kept.view.best.renewing) return kept.view;
    const { rows, asOf } = !ranks ? { rows: [], asOf: at } : kept?.view ?? rankOpportunities(pricesFor(market, { prefs, watchlist, used }));
    let best = { state: 'paused', ...NOTHING };
    // Without the hourly volumes every row is worth 0, which would read as a market without a good trade.
    if (ranks && volumes.fetchedAt !== null) {
      const seen = roundsOf(JSON.stringify([standing, fetchedAt(data.mapping)]));
      const checking = check(JSON.stringify([standing, averages.fetchedAt, fetchedAt(data.mapping)]), rows, { open, accountId, seen, at, prices: pricesNow, old: [...(prices.stale ? ['prices'] : []), ...(volumes.stale ? ['volumes'] : [])] });
      if (!checking.over) await atMost(checking.done, patienceMs);
      const given = { open, prefs, at, prices: pricesNow, seen };
      if (checking.over) best = { ...pick(rows, checking.ids, { ...given, isRound: checking.old.length === 0 }), renewing: false };
      else {
        checking.told = true;
        const passed = pick(rows, [...seen.passed], given);
        best = passed.state === 'ready' ? { ...passed, renewing: true } : { state: 'checking', ...NOTHING };
      }
      if (best.state === 'ready') noteAdvice(account.id, market, best);
    }
    const made = {
      accountId: account.id,
      asOf,
      prices,
      averages,
      volumes,
      rows,
      prefs,
      counts: { ranked: rows.length, watched: ranks ? rows.filter((row) => row.watched).length : watchlist.length },
      best,
      openItems: [...open],
      openTrades: open.size,
      following,
      tradesFailed,
      alerts,
      recentAlerts,
      introSeen,
    };
    viewCache = { key, view: made };
    return made;
  }

  // The trades that pass every demand right now, best first, for the alerts; [] where there are none, and
  // for an account that may not trade; null while there are no prices of now to tell by.
  const look = (accountId) => gate.settled(accountId, (prices) => lookBy(prices, accountId));

  async function lookBy(pricesNow, accountId) {
    if (!admit(accountId).account) return [];
    // First the prices alone: without those of now a price history would be asked for in vain.
    const { prices, volumes, ranks } = await readPrices(pricesNow, PATIENT_MS);
    if (!ranks || prices.stale || volumes.fetchedAt === null) return null;
    const found = await view(accountId, { patienceMs: PATIENT_MS });
    if (!found?.best) return [];
    if (['paused', 'checking'].includes(found.best.state)) return null;
    return found.best.state === 'ready' ? [found.best.best, ...found.best.alternatives] : [];
  }

  // What was recommended in the last day and costs clearly less now, for the alerts, the deepest fall first; [] while that cannot be told, and
  // for an account that may not trade. An item the player has bought since is among them: that is who has to know.
  // → [{ id, name, icon, kind: 'sinking', before, price, fall: a share, since: ms }]
  const sinking = (accountId) => gate.settled(accountId, (prices) => sinkingBy(prices, accountId));

  async function sinkingBy(pricesNow, accountId) {
    if (!admit(accountId).account) return [];
    const market = await readPrices(pricesNow, PATIENT_MS);
    if (!admit(accountId).account || !market.ranks) return [];
    return [...adviceOf(accountId, market.at)].flatMap(([id, { name, icon, price: before, at }]) => {
      const prices = averagedPrices(market, id);
      const price = Math.max(...prices);
      if (prices.length === 0 || before - price < 1) return [];
      const fall = (before - price) / before;
      return fall >= SINKING ? [{ id, name, icon, kind: 'sinking', before, price, fall, since: at }] : [];
    }).sort((a, b) => b.fall - a.fall || a.id - b.id);
  }

  // The items whose price fell unusually far, for the alerts, as describeDrop() gives them: those the budget could make the least
  // profit of a trade with, were the price to come back halfway. [] while that cannot be told: without the prices of now or of
  // a day ago, and for an account that may not trade.
  const drops = (accountId) => gate.settled(accountId, (prices) => dropsBy(prices, accountId));

  async function dropsBy(pricesNow, accountId) {
    const first = admit(accountId);
    if (!first.account) return [];
    await pricesNow.day.ask().catch(() => false);
    const market = await readPrices(pricesNow, PATIENT_MS);
    const known = await recorded(first.account, market);
    const before = pricesNow.day.held();
    if (!admit(accountId).account || !market.ranks || market.prices.stale || market.volumes.fetchedAt === null || before === null) return [];
    const prefs = readTradingPrefs(settings.get());
    const { open, used } = commitments(known, market.at);
    const given = pricesFor(market, { prefs, used });
    const least = prefs.minTradeProfit;
    const found = await Promise.all(dropCandidates({ ...given, before: before.prices, least, open }).map(async (itemId) => {
      const days = await pricesNow.series.get(itemId, HISTORY, { maxAgeMs: HISTORY_AGE_MS }).catch(() => null);
      const drop = days === null ? null : dropOf({ points: days.points, now: market.at });
      return drop === null ? null : describeDrop({ row: describeItem(itemId, given), drop, budget: budgetOf(prefs), maxPerItem: maxPerItemOf(prefs) });
    }));
    if (!admit(accountId).account) return [];
    return found.filter((drop) => drop !== null && drop.reach >= least).sort((a, b) => b.reach - a.reach || a.id - b.id);
  }

  // One alert that was sent, for the list of them on the page. It is held in memory alone.
  function noteAlert(accountId, alert) {
    alerted.set(accountId, [alert, ...(alerted.get(accountId) ?? [])].slice(0, ALERTS_KEPT));
  }

  // The last week of one item, or null where it cannot be fetched and none is held that the list would go
  // by either (pick). The page of an item is loaded every half minute, so one that failed is not asked
  // for again at once.
  async function lastWeek(series, itemId) {
    const before = () => series.held(itemId, HISTORY, { maxAgeMs: OLD_HISTORY_MS });
    const since = now() - (failedAt.get(itemId) ?? -Infinity);
    if (since >= 0 && since < RETRY_MS) return before();
    try {
      const week = await series.get(itemId, HISTORY, { maxAgeMs: HISTORY_AGE_MS });
      failedAt.delete(itemId);
      return week;
    } catch (error) {
      // The market changed. That is no reason not to ask for it when the answer is worked out anew.
      if (error?.code === 'no-prices') throw error;
      failedAt.set(itemId, now());
      return before();
    }
  }

  // → as view(), or null for an item the game does not trade, or { accountId, item: { id, name, icon, geLimit, limitLeft },
  //   prices: { buy, sell } | null, trade | null, verdict, deal: what the player has of it, as in following, or null }: the plan for one item the player picked, whatever
  // the filters of the list say. trade is null where its history could not be checked; prices are then
  // the cautious ones of the list, else those of the plan. verdict: judge() of best.js, or the code 'no-price'.
  const item = (accountId, itemId) => gate.settled(accountId, (prices) => itemBy(prices, accountId, itemId));

  const entryOf = (mapping, itemId) => (mapping?.value && Object.hasOwn(mapping.value, itemId) ? mapping.value[itemId] : null);

  async function itemBy(pricesNow, accountId, itemId) {
    const first = admit(accountId);
    if (!first.account) return first.answer;
    const market = await readPrices(pricesNow, waitMs);
    const entry = entryOf(market.data.mapping, itemId);
    if (entry === null) return null;
    const known = await recorded(first.account, market);
    const { open, used } = commitments(known, market.at);
    const deal = known.deals.filter((each) => each.itemId === itemId).map(bareDeal)[0] ?? null;
    const prefs = readTradingPrefs(settings.get());
    const row = market.ranks ? describeItem(itemId, pricesFor(market, { prefs, used })) : null;
    const series = row === null ? null : await lastWeek(pricesNow.series, itemId);
    // Refused after the wait as before it.
    const { account, answer } = admit(accountId);
    if (!account) return answer;

    const about = { id: itemId, name: entry.name, icon: entry.icon ?? null, geLimit: row?.geLimit ?? entry.limit ?? null, limitLeft: row?.limitLeft ?? null };
    if (row === null) return { accountId, item: about, prices: null, trade: null, verdict: NO_PRICE, deal };
    const check = series === null ? undefined : checkOf(row, series.points, prefs, market.at);
    const verdict = judge(row, check, { budget: budgetOf(prefs), open });
    return { accountId, item: about, prices: { buy: (check ?? row).buy, sell: (check ?? row).sell }, trade: check ? describeTrade(row, check, verdict, { least: prefs.minTradeProfit }) : null, verdict, deal };
  }

  // Items by a part of their name, those that start with it first. → as view(), or [{ id, name, icon }]
  async function search(accountId, text) {
    const { account, answer } = admit(accountId);
    if (!account) return answer;
    const wanted = text.trim().toLowerCase();
    if (wanted === '') return [];
    const mapping = await gate.registry.get('mapping');
    return Object.values(mapping?.value ?? {})
      .map(({ id, name, icon = null }) => ({ id, name, icon, at: name.toLowerCase().indexOf(wanted) }))
      .filter(({ at }) => at !== -1)
      .sort((a, b) => Math.min(a.at, 1) - Math.min(b.at, 1) || a.name.length - b.name.length || a.id - b.id)
      .slice(0, FOUND)
      .map(({ at, ...found }) => found);
  }

  // The price history of one item, for the chart that is open. Rejects when it cannot be fetched.
  const series = (accountId, id, lookback) => gate.settled(accountId, async (prices) => {
    const { account, answer } = admit(accountId);
    if (!account) return answer;
    const { timestep, points } = await prices.series.get(id, lookback);
    return { id, lookback, timestep, points };
  });

  // What an item could be sold for now, at the cautious price of the list: (item id) → { sell, ageMs } | null
  function sellPrices(market) {
    if (!market.ranks) return () => null;
    const given = pricesFor(market, { prefs: readTradingPrefs(settings.get()), used: {} });
    const seen = new Map();
    return (itemId) => {
      if (!seen.has(itemId)) {
        const row = describeItem(itemId, given);
        seen.set(itemId, row === null ? null : { sell: row.sell, ageMs: row.freshness.highAgeMs });
      }
      return seen.get(itemId);
    };
  }

  // → as view(), or { accountId, following: as in view(), deals: [deal], dealCount, log: [row], logCount, itemId, items: [{ itemId, name }] of the whole
  //   log, statistics: dealStatistics(), elsewhere: [row], elsewhereCount, noPrices, marketView }, the newest first: see deals.js.
  // itemId: only the purchases and sales of that item in the log; everything else is always there. all: more than the first 50 of each list.
  // elsewhere: what was bought and sold outside the main game, or where that is not known, as it was seen and without a figure that rests on the
  // prices or the tax of the main game. An account without prices has everything there, and null for the statistics; noPrices is then what
  // the page is told of the market, else null, and marketView is that in any case. Rejects when a file cannot be read.
  const list = (accountId, { itemId = null, all = false } = {}) => gate.settled(accountId, (prices) => listBy(prices, accountId, { itemId, all }));

  async function listBy(pricesNow, accountId, { itemId, all }) {
    const first = admit(accountId, { needsPrices: false });
    if (!first.account) return first.answer;
    const hasPrices = pricesNow.none === null;
    const [market, records] = await Promise.all([hasPrices ? readPrices(pricesNow, waitMs) : null, readRecords(first.account)]);
    const mapping = hasPrices ? market.data.mapping : await gate.registry.get('mapping');
    const { deals, log } = hasPrices ? await tradesOf(first.account, records, { mapping, sellOf: sellPrices(market) }) : { deals: [], log: [] };
    const { account, answer } = admit(accountId, { needsPrices: false });
    if (!account) return answer;

    const file = marketFile(accountId);
    const { aside, chosen } = sortByMarket(file, hasPrices ? 'main' : null, { book: records.stored, trades: records.ledger.trades });
    const words = new Map([...chosen, ...namedTrades(file, records.ledger)]);
    const infoOf = infoFrom(mapping);
    const others = asideRows(file, aside, { bankAt: null, book: records.stored })
      .map(({ kind, id, tradeId, side, itemId: item, quantity, price, total, day, at, market: where }) => ({
        id, recordId: tradeId ?? id, wordId: words.get(tradeId ?? id) ?? null, side, itemId: item, name: infoOf(item)?.name ?? `Item ${item}`, icon: infoOf(item)?.icon ?? null,
        quantity, price, total, day, at, market: where, source: SOURCES[kind] ?? 'bank',
      }))
      .sort((a, b) => timeOf(b) - timeOf(a) || Number(b.side === 'sell') - Number(a.side === 'sell'));
    const [marketView, own] = [gate.viewOf(accountId), itemId === null ? log : log.filter((row) => row.itemId === itemId)];
    const listed = (rows) => (all ? rows : rows.slice(0, LISTED));
    return {
      accountId,
      following: dealsToFollow(deals, now()).map(bareDeal),
      deals: listed(deals).map(bareDeal),
      dealCount: deals.length,
      log: listed(own),
      logCount: own.length,
      itemId,
      items: [...new Map(log.map(({ itemId: id, name }) => [id, name]))].map(([id, name]) => ({ itemId: id, name })),
      statistics: hasPrices ? dealStatistics(deals, now()) : null,
      elsewhere: listed(others),
      elsewhereCount: others.length,
      noPrices: hasPrices ? null : marketView,
      marketView,
    };
  }

  // Deletes a trade the player wrote down in an earlier version. What PvMCore saw is not deleted: it is left out in Bank. → as view(), or
  // { ok: true }, or { error: code }: a code of the ledger, 'newer-file', or 'not-saved' where the file could not be written.
  async function remove(accountId, { tradeId }) {
    const { account, answer } = admit(accountId, { needsPrices: false });
    if (!account) return answer;
    try {
      await trades.change(account, (ledger) => deleteTrade(ledger, tradeId));
      return { ok: true };
    } catch (error) {
      if (error instanceof LedgerError || error?.code === 'newer-file') return { error: error.code };
      console.error('Could not delete a trade:', error?.code ?? 'unknown');
      return { error: 'not-saved' };
    }
  }

  return { refusal, view, look, sinking, drops, noteAlert, item, search, series, trades: list, remove };
}
