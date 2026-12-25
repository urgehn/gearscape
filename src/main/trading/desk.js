// The GE Trading Assistant of the main process: the ranked list with the best trade right now, the plan
// for one item, and the trades the player records. It decides nothing about a trade itself: the ranking
// (shared/trading/signals.js), the check against the last 24 hours (check.js), the choice (best.js) and
// the bookkeeping (ledger.js) are pure and shared; what is here is when to ask for what, and for whom.
//
// Every call names an account and is refused for one that cannot trade or while the app is locked.
// Price histories are asked for the short list alone, once for each set of 5-minute averages (or when
// the player changes what the list is made from, or it was made from old prices), and live in the memory
// of the cache of timeseries.

import { IRON_MODES } from '../../shared/account.js';
import { isCurrentPrices } from '../../shared/prices.js';
import { readAlertSettings } from '../../shared/trading/alerts.js';
import { describeTrade, judge, pickTrades, shortlist } from '../../shared/trading/best.js';
import { checkTrade } from '../../shared/trading/check.js';
import { isTaxExempt } from '../../shared/trading/exempt.js';
import {
  LedgerError, addFill, closeTrade, deleteTrade, limitUsed, removeFill, reopenTrade, startTrade, statistics, tradeFigures,
} from '../../shared/trading/ledger.js';
import { cleanTrading } from '../../shared/trading/model.js';
import { readTradingPrefs } from '../../shared/trading/prefs.js';
import { budgetOf, describeItem, maxPerItemOf, rankOpportunities } from '../../shared/trading/signals.js';

// The latest prices and the averages of the last hour, and those of the last 5 minutes, without a
// current copy of which nothing is ranked. For each of the three the page waits this long and no longer:
// a list that is only being renewed then stays on screen, and a slow answer holds up neither the page
// nor the word that the list is out of date.
const DATASETS = ['mapping', 'prices', 'prices-1h', 'prices-5m'];
const WAIT_MS = 1500;
// The alerts look while nobody waits for a page.
const PATIENT_MS = 30 * 1000;
// A ranking holds the ages of its trades, so it is made again this often even while no new prices arrive.
const RERANK_MS = 60 * 1000;
// A history is a day in steps of five minutes: one this old still says the same of the day.
const HISTORY = '24h';
const HISTORY_AGE_MS = 10 * 60 * 1000;
// Where a newer one did not come, the one before it still says enough for this long.
const OLD_HISTORY_MS = 25 * 60 * 1000;
// A history of one item that could not be fetched is asked for again after this long.
const RETRY_MS = 2 * 60 * 1000;
const FOUND = 20;
const FINISHED = 50;
const LIMIT_WINDOW_MS = 4 * 60 * 60 * 1000;
const CHECKED_EVENT = 'trading-checked';
const NO_PRICE = Object.freeze({ good: false, code: 'no-price', text: 'There are no current prices for it on both sides.', profitConfidence: null, fillConfidence: null });

const fetchedAt = (entry) => entry?.fetchedAt ?? null;

function atMost(promise, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    promise.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

// read(names, options) → { [name]: { value, fetchedAt } | null }, status(): those of the dataset
// registry. timeseries: createTimeseriesCache(). trades: createTrades(). emit(event, payload): to the page.
export function createTradingDesk({ read, status, store, settings, timeseries, trades, isUnlocked, emit = () => {}, now = Date.now, waitMs = WAIT_MS }) {
  let viewCache = null; // { key, view }: the last answer of view()
  // The short list whose histories were asked for last: { key, ids, old, done: a promise, over, told }.
  // old: which prices it was made from that were out of date. told: whether a page was answered "checking" and
  // is to hear of the end.
  let batch = null;
  const failedAt = new Map(); // item id → when the history that item() asked for did not come
  let saidUnread = false;

  // What every call answers instead of data, or null for an account that may use it. An ironman cannot
  // trade, which is said whether or not the app is unlocked; it is read from the account of now and
  // never stored. An account the store does not hold is not refused here.
  function refusal(accountId) {
    const account = store.get(accountId);
    if (!account) return null;
    if (IRON_MODES.includes(account.mode)) return { ironman: true };
    return isUnlocked() ? null : { locked: true };
  }

  // What stands in the way of `accountId`: → { answer } to give at once, or { account }.
  function admit(accountId) {
    const refused = refusal(accountId);
    if (refused !== null) return { answer: refused };
    const account = store.get(accountId);
    return account ? { account } : { answer: null };
  }

  // The prices and their state, once they had a moment to arrive.
  async function readPrices(patienceMs) {
    // The 5-minute averages first: few requests run at a time, and nothing is listed without them. The
    // latest prices are waited for as well, or the first list in a while would be made from the old ones.
    await Promise.all([read(['prices-5m', 'prices', 'prices-1h'], { waitAtMostMs: patienceMs }), read(['mapping'])]);
    // What is held now, so that the copies are those whose state status() tells.
    const data = await read(DATASETS, { wait: false });
    // A stored copy without the times of the trades counts as none: its age cannot be told.
    if (!isCurrentPrices(data.prices?.value)) data.prices = null;
    const states = status();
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

  // The recorded trades as far as the list needs them. A file that cannot be read is no reason to
  // withhold the list, but the page says that the open trades and the buy limits are not counted.
  async function recorded(account) {
    try {
      return { ledger: await trades.get(account), failed: false };
    } catch (error) {
      // The page asks every half minute.
      if (!saidUnread) console.error('Could not read the recorded trades:', error?.code ?? 'unknown');
      saidUnread = true;
      return { ledger: null, failed: true };
    }
  }

  // → { open: Set of item ids, used: { [item id]: { quantity } } }
  function commitments(ledger, at) {
    const all = ledger?.trades ?? [];
    const recent = new Set(all.filter((trade) => trade.buys.some((buy) => buy.at > at - LIMIT_WINDOW_MS)).map(({ itemId }) => itemId));
    return {
      open: new Set(all.filter((trade) => trade.status === 'open').map(({ itemId }) => itemId)),
      used: Object.fromEntries([...recent].map((itemId) => [itemId, { quantity: limitUsed(ledger, itemId, at).quantity }])),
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

  // Asks for the histories of the best rows, once for each `key`, and once more where the first time was
  // with old latest prices or hourly figures and they are new now. A request that fails is asked again with the next list
  // and not before: a page that is loaded every half minute must not become a stream of requests while
  // the prices cannot be reached.
  function check(key, rows, { open, accountId, old }) {
    if (batch?.key === key && batch.old.every((name) => old.includes(name))) return batch;
    const ids = shortlist(rows, { open }).map(({ id }) => id);
    const started = { key, ids, old, over: false, told: false };
    let failures = 0;
    started.done = Promise.all(ids.map((id) => timeseries.get(id, HISTORY, { maxAgeMs: HISTORY_AGE_MS }).catch(() => {
      failures += 1;
    }))).then(() => {
      started.over = true;
      if (failures > 0) console.error(`Could not get the price history of ${failures} of ${ids.length} items.`);
      if (started.told && batch === started) emit(CHECKED_EVENT, { accountId });
    });
    batch = started;
    return started;
  }

  const NOTHING = Object.freeze({ best: null, alternatives: [], checked: 0, refused: {}, reason: null });

  // The best trade out of `rows` as the histories held now have it.
  function pick(rows, { ids }, { open, prefs, at }) {
    const byId = new Map(rows.map((row) => [row.id, row]));
    const candidates = ids.map((id) => byId.get(id)).filter(Boolean);
    const checks = new Map();
    for (const row of candidates) {
      const series = timeseries.held(row.id, HISTORY, { maxAgeMs: OLD_HISTORY_MS });
      if (series !== null) checks.set(row.id, checkOf(row, series.points, prefs, at));
    }
    return pickTrades({ rows: candidates, checks, open, budget: budgetOf(prefs) });
  }

  // → null (no such account) | { ironman: true } | { locked: true }
  //   | { accountId, asOf, prices: { fetchedAt: ms|null, stale }, averages: { fetchedAt: ms|null, expiresAt: ms|null, stale, failed },
  //       volumes: { fetchedAt: ms|null, stale, failed }, rows: [Opportunity], prefs, counts: { ranked, watched },
  //       best: { state, best, alternatives, checked, refused, reason }, openItems: [item id], openTrades: how many, tradesFailed,
  //       alerts: the settings of the trade alerts, introSeen: whether the introduction was closed }
  // prices is the state of the latest prices, averages that of the 5-minute averages (prices-5m;
  // expiresAt: when they are out of date), volumes that of the hourly figures (prices-1h). failed: the
  // last try to fetch them did. Without hourly figures the volumes of the rows are null.
  // The 5-minute averages hold the buy and sell prices to cautious levels. While there are none, or only
  // old ones, rows is empty: a list without them would promise more than it should. counts.watched is
  // then how many items are watched, else how many of the rows are. Without the latest prices fetchedAt
  // is null and rows is empty too: the averages alone are no list of flips.
  // best.state: 'ready' (there is one), 'none' (nothing is good enough, reason says why), 'checking' (the
  // histories are on their way; 'trading-checked' follows), 'unavailable' (they could not be fetched),
  // 'paused' (there is no list to choose from, or no hourly volumes yet to choose by). best and
  // alternatives: describeTrade() of best.js.
  // The same object until the prices, their state, the preferences, the watchlist, the trades or the
  // checks change, or a minute passes; the price lists themselves stay here.
  async function view(accountId, { patienceMs = waitMs } = {}) {
    const first = admit(accountId);
    if (!first.account) return first.answer;
    const market = await readPrices(patienceMs);
    const { ledger, failed: tradesFailed } = await recorded(first.account);
    // The account too: an item may have been watched, or the account changed, during the wait.
    const { account, answer } = admit(accountId);
    if (!account) return answer;

    const { data, at, averages, prices, volumes, ranks } = market;
    const prefs = readTradingPrefs(settings.get());
    const { watchlist } = cleanTrading(account.manual?.trading);
    const { open, used } = commitments(ledger, at);
    const alerts = readAlertSettings(settings.get());
    const introSeen = settings.get().tradingIntroSeen === true;
    const openTrades = (ledger?.trades ?? []).filter((trade) => trade.status === 'open').length;
    const standing = [account.id, prefs, [...open], used];
    const key = JSON.stringify([
      standing, openTrades, alerts, introSeen, watchlist, prices, volumes, averages, tradesFailed, Math.floor(at / RERANK_MS), ...DATASETS.map((name) => fetchedAt(data[name])),
    ]);

    const kept = viewCache?.key === key ? viewCache : null;
    if (kept !== null && kept.view.best.state !== 'checking') return kept.view;
    const { rows, asOf } = !ranks ? { rows: [], asOf: at } : kept?.view ?? rankOpportunities(pricesFor(market, { prefs, watchlist, used }));
    let best = { state: 'paused', ...NOTHING };
    // Without the hourly volumes every row is worth 0, which would read as a market without a good trade.
    if (ranks && volumes.fetchedAt !== null) {
      const checking = check(JSON.stringify([standing, averages.fetchedAt, fetchedAt(data.mapping)]), rows, { open, accountId, old: [...(prices.stale ? ['prices'] : []), ...(volumes.stale ? ['volumes'] : [])] });
      if (!checking.over) await atMost(checking.done, patienceMs);
      if (checking.over) best = pick(rows, checking, { open, prefs, at });
      else {
        checking.told = true;
        best = { state: 'checking', ...NOTHING };
      }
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
      openTrades,
      tradesFailed,
      alerts,
      introSeen,
    };
    viewCache = { key, view: made };
    return made;
  }

  // The trades that pass every demand right now, best first, for the alerts; [] where there are none, and
  // for an account that may not trade; null while there are no prices of now to tell by.
  async function look(accountId) {
    if (!admit(accountId).account) return [];
    // First the prices alone: without those of now a price history would be asked for in vain.
    const { prices, volumes, ranks } = await readPrices(PATIENT_MS);
    if (!ranks || prices.stale || volumes.fetchedAt === null) return null;
    const found = await view(accountId, { patienceMs: PATIENT_MS });
    if (!found?.best) return [];
    if (['paused', 'checking'].includes(found.best.state)) return null;
    return found.best.state === 'ready' ? [found.best.best, ...found.best.alternatives] : [];
  }

  // The last day of one item, or null where it cannot be fetched and none is held that the list would go
  // by either (pick). The page of an item is loaded every half minute, so one that failed is not asked
  // for again at once.
  async function lastDay(itemId) {
    const before = () => timeseries.held(itemId, HISTORY, { maxAgeMs: OLD_HISTORY_MS });
    const since = now() - (failedAt.get(itemId) ?? -Infinity);
    if (since >= 0 && since < RETRY_MS) return before();
    try {
      const day = await timeseries.get(itemId, HISTORY, { maxAgeMs: HISTORY_AGE_MS });
      failedAt.delete(itemId);
      return day;
    } catch {
      failedAt.set(itemId, now());
      return before();
    }
  }

  // → as view(), or null for an item the game does not trade, or { accountId, item: { id, name, icon, geLimit, limitLeft },
  //   prices: { buy, sell } | null, trade | null, verdict }: the plan for one item the player picked, whatever
  // the filters of the list say. trade is null where its history could not be checked; prices are then
  // the cautious ones of the list, else those of the plan. verdict: judge() of best.js, or the code 'no-price'.
  async function item(accountId, itemId) {
    const first = admit(accountId);
    if (!first.account) return first.answer;
    const market = await readPrices(waitMs);
    const known = market.data.mapping?.value;
    const entry = known && Object.hasOwn(known, itemId) ? known[itemId] : null;
    if (entry === null) return null;
    const { ledger } = await recorded(first.account);
    const { open, used } = commitments(ledger, market.at);
    const prefs = readTradingPrefs(settings.get());
    const row = market.ranks ? describeItem(itemId, pricesFor(market, { prefs, used })) : null;
    const series = row === null ? null : await lastDay(itemId);
    // Refused after the wait as before it.
    const { account, answer } = admit(accountId);
    if (!account) return answer;

    const about = { id: itemId, name: entry.name, icon: entry.icon ?? null, geLimit: row?.geLimit ?? entry.limit ?? null, limitLeft: row?.limitLeft ?? null };
    if (row === null) return { accountId, item: about, prices: null, trade: null, verdict: NO_PRICE };
    const check = series === null ? undefined : checkOf(row, series.points, prefs, market.at);
    const verdict = judge(row, check, { budget: budgetOf(prefs), open });
    return { accountId, item: about, prices: { buy: (check ?? row).buy, sell: (check ?? row).sell }, trade: check ? describeTrade(row, check, verdict) : null, verdict };
  }

  // Items by a part of their name, those that start with it first. → as view(), or [{ id, name, icon }]
  async function search(accountId, text) {
    const { account, answer } = admit(accountId);
    if (!account) return answer;
    const wanted = text.trim().toLowerCase();
    if (wanted === '') return [];
    const { mapping } = await read(['mapping']);
    return Object.values(mapping?.value ?? {})
      .map(({ id, name, icon = null }) => ({ id, name, icon, at: name.toLowerCase().indexOf(wanted) }))
      .filter(({ at }) => at !== -1)
      .sort((a, b) => Math.min(a.at, 1) - Math.min(b.at, 1) || a.name.length - b.name.length || a.id - b.id)
      .slice(0, FOUND)
      .map(({ at, ...found }) => found);
  }

  // The price history of one item, for the chart that is open. Rejects when it cannot be fetched.
  async function series(accountId, id, lookback) {
    const { account, answer } = admit(accountId);
    if (!account) return answer;
    const { timestep, points } = await timeseries.get(id, lookback);
    return { id, lookback, timestep, points };
  }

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

  function shown(trade, sellNow) {
    const current = trade.status === 'open' ? sellNow(trade.itemId) : null;
    return { ...trade, now: current, figures: tradeFigures(trade, { sellPrice: current?.sell ?? null }) };
  }

  // → as view(), or { accountId, open: [trade], finished: [trade], finishedCount, itemId, statistics }, each trade
  // with its `figures` (ledger.js) and `now` ({ sell, ageMs } | null). The newest first. itemId: only the
  // finished trades in that item; the open ones and the statistics are always all of them. all: more than the
  // last 50 finished. tradeId: a trade that is in the answer in any case, the one the page is about.
  // Rejects when the file cannot be read.
  async function list(accountId, { itemId = null, all = false, tradeId = null } = {}) {
    const first = admit(accountId);
    if (!first.account) return first.answer;
    const [market, ledger] = await Promise.all([readPrices(waitMs), trades.get(first.account)]);
    const { account, answer } = admit(accountId);
    if (!account) return answer;
    const sellNow = sellPrices(market);
    const closed = ledger.trades.filter((trade) => trade.status !== 'open').sort((a, b) => b.closedAt - a.closedAt || b.createdAt - a.createdAt);
    const finished = itemId === null ? closed : closed.filter((trade) => trade.itemId === itemId);
    const listed = all ? finished : finished.slice(0, FINISHED);
    const missing = closed.filter((trade) => trade.id === tradeId && !listed.includes(trade));
    return {
      accountId,
      open: ledger.trades.filter((trade) => trade.status === 'open').sort((a, b) => b.createdAt - a.createdAt).map((trade) => shown(trade, sellNow)),
      finished: [...listed, ...missing].map((trade) => shown(trade, sellNow)),
      finishedCount: finished.length,
      itemId,
      statistics: statistics(ledger, { now: now(), sellPriceOf: (id) => sellNow(id)?.sell ?? null }),
    };
  }

  // One change of the recorded trades. → as view(), or { trade } as list() gives one, or { error: code }:
  // a code of the ledger, 'newer-file', or 'not-saved' where the file could not be written. Nothing was
  // stored where there is an error.
  async function change(accountId, work) {
    const { account, answer } = admit(accountId);
    if (!account) return answer;
    try {
      const { trade } = await trades.change(account, work);
      return { trade: { ...trade, figures: tradeFigures(trade) } };
    } catch (error) {
      if (error instanceof LedgerError || error?.code === 'newer-file') return { error: error.code };
      console.error('Could not store a trade:', error?.code ?? 'unknown');
      return { error: 'not-saved' };
    }
  }

  // Name, picture and tax rule are those of the item itself, whatever the page says of it.
  async function start(accountId, { itemId, plan = null }) {
    const { account, answer } = admit(accountId);
    if (!account) return answer;
    const { mapping } = await read(['mapping']);
    const known = mapping?.value;
    if (!known || !Object.hasOwn(known, itemId)) return { error: 'no-item' };
    const { name, icon = null } = known[itemId];
    return change(accountId, (ledger, { now: at, newId }) => startTrade(ledger, { itemId, name, icon, exempt: isTaxExempt(itemId), plan }, { now: at, id: newId() }));
  }

  const record = (accountId, { tradeId, side, quantity, price, at }) =>
    change(accountId, (ledger, { now: moment, newId }) => addFill(ledger, tradeId, side, { quantity, price, at }, { now: moment, id: newId() }));
  const takeBack = (accountId, { tradeId, fillId }) => change(accountId, (ledger) => removeFill(ledger, tradeId, fillId));
  const finish = (accountId, { tradeId }) => change(accountId, (ledger, { now: at }) => closeTrade(ledger, tradeId, { now: at }));
  const reopen = (accountId, { tradeId }) => change(accountId, (ledger) => reopenTrade(ledger, tradeId));
  const remove = (accountId, { tradeId }) => change(accountId, (ledger) => deleteTrade(ledger, tradeId));

  return { refusal, view, look, item, search, series, trades: list, start, record, takeBack, finish, reopen, remove };
}
