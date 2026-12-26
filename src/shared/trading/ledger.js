// The recorded trades of one account: what the player says was bought and sold, and what that earned.
// Pure bookkeeping: no clock, no randomness and no I/O, so `now` and every new id are arguments. A
// ledger is never changed in place; each change answers a new one, which shares the trades it left alone.
//
//   { version: 1, trades: [{ id, itemId, name, icon, exempt, status: 'open'|'done'|'cancelled',
//     createdAt, closedAt, plan: { buy, sell, quantity } | null,
//     buys:  [{ id, seq, at, quantity, price }],
//     sells: [{ id, seq, at, quantity, price, tax }] }] }     tax: of the whole sale, fixed when recorded
//
// seq counts the fills of a trade as they were recorded, buys and sales together: it settles which of
// two fills of the same moment came first. Times are Unix milliseconds.
//
// Money is whole gp and exact. The limits below keep every sum within one trade a safe integer.

import { netSell, sellTax } from '../ge.js';

export const LEDGER_VERSION = 1;

// The Grand Exchange takes coins and platinum tokens of 1,000 gp, a stack of each at most.
const STACK = 2_147_483_647;
const MAX_OFFER = STACK + STACK * 1000;

// fills: buys and sales of one trade together. worth: price x quantity of one fill.
export const LEDGER_LIMITS = Object.freeze({ trades: 5000, fills: 200, quantity: STACK, price: MAX_OFFER, worth: MAX_OFFER });

export const LEDGER_ERRORS = Object.freeze([
  'no-trade', 'closed', 'too-many-sold', 'needed-by-sale', 'bad-quantity', 'bad-price', 'bad-time', 'full',
]);

const STATUSES = ['open', 'done', 'cancelled'];

const HOUR_MS = 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * HOUR_MS;
const MONTH_MS = 30 * 24 * HOUR_MS;
const LIMIT_WINDOW_MS = 4 * HOUR_MS;

// A change the ledger refuses. `code` is one of LEDGER_ERRORS; the words for the player are the page's.
export class LedgerError extends Error {
  constructor(code) {
    super(`The ledger refused a change: ${code}`);
    this.name = 'LedgerError';
    this.code = code;
  }
}

const isCount = (value, max) => Number.isSafeInteger(value) && value >= 1 && value <= max;
const isQuantity = (value) => isCount(value, LEDGER_LIMITS.quantity);
const isPrice = (value) => isCount(value, LEDGER_LIMITS.price);
const isTime = (value) => Number.isSafeInteger(value) && value >= 0;
const isItemId = (value) => Number.isSafeInteger(value) && value > 0;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = (value) => typeof value === 'string' && value !== '';
const isWorth = (quantity, price) => price * quantity <= LEDGER_LIMITS.worth;

export function emptyLedger() {
  return { version: LEDGER_VERSION, trades: [] };
}

function refuse(code) {
  throw new LedgerError(code);
}

// Neither can come from the player. A trade or fill without them would be dropped when it is read again.
function checkStamp(now, id) {
  if (!isTime(now) || !isId(id)) throw new TypeError('ledger: expected the time and a new id');
}

function checkAmounts(quantity, price) {
  if (!isQuantity(quantity)) refuse('bad-quantity');
  if (!isPrice(price) || !isWorth(quantity, price)) refuse('bad-price');
}

// The lowest whole price whose amount after tax covers `cost`; null for a cost that is no number.
// Each round adds the tax of the price before it. The tax never falls as the price rises, so the
// rounds climb to the first price that pays for its own tax and cannot step over it.
export function breakEvenPrice(cost, { exempt = false } = {}) {
  if (!Number.isFinite(cost)) return null;
  const whole = Math.max(0, Math.ceil(cost));
  let price = whole;
  for (;;) {
    const next = whole + sellTax(price, { exempt });
    if (next === price) return price;
    price = next;
  }
}

// One trade's fills in the order they count: by time, then as they were recorded.
function fillsInOrder({ buys, sells }) {
  return [...buys.map((fill) => ({ fill, sale: false })), ...sells.map((fill) => ({ fill, sale: true }))]
    .sort((a, b) => a.fill.at - b.fill.at || a.fill.seq - b.fill.seq);
}

// Whether every sale finds enough bought before it.
function isCovered(trade) {
  let held = 0;
  return fillsInOrder(trade).every(({ fill, sale }) => {
    held += sale ? -fill.quantity : fill.quantity;
    return held >= 0;
  });
}

// A trade in which nothing was bought never took place.
const closedStatus = (buys) => (buys.length > 0 ? 'done' : 'cancelled');

const total = (fills) => fills.reduce((sum, fill) => sum + fill.quantity, 0);

function findTrade(ledger, tradeId) {
  return ledger.trades.find((trade) => trade.id === tradeId) ?? refuse('no-trade');
}

function openTrade(ledger, tradeId) {
  const trade = findTrade(ledger, tradeId);
  return trade.status === 'open' ? trade : refuse('closed');
}

// → { ledger, trade } with `trade` in the place of the one that has its id.
function replaceTrade(ledger, trade) {
  return { ledger: { ...ledger, trades: ledger.trades.map((other) => (other.id === trade.id ? trade : other)) }, trade };
}

// Starts a trade in one item. plan: { buy, sell, quantity }, or null for a trade without one.
export function startTrade(ledger, { itemId, name, icon, exempt, plan }, { now, id }) {
  checkStamp(now, id);
  if (!isItemId(itemId) || typeof name !== 'string') throw new TypeError('startTrade: expected an item id and a name');
  if (ledger.trades.length >= LEDGER_LIMITS.trades) refuse('full');
  if (plan) for (const price of [plan.buy, plan.sell]) checkAmounts(plan.quantity, price);
  const trade = {
    id,
    itemId,
    name,
    icon: typeof icon === 'string' ? icon : null,
    exempt: exempt === true,
    status: 'open',
    createdAt: now,
    closedAt: null,
    plan: plan ? { buy: plan.buy, sell: plan.sell, quantity: plan.quantity } : null,
    buys: [],
    sells: [],
  };
  return { ledger: { ...ledger, trades: [...ledger.trades, trade] }, trade };
}

// Records a buy or a sale. at: when it happened, `now` when left out. The tax of a sale is worked out
// here and never again, so a later change of the tax rule leaves what was recorded as it was. A sale
// that leaves nothing, after the planned quantity was bought, finishes the trade.
export function addFill(ledger, tradeId, side, { quantity, price, at }, { now, id }) {
  if (side !== 'buy' && side !== 'sell') throw new TypeError("addFill: expected the side 'buy' or 'sell'");
  checkStamp(now, id);
  const trade = openTrade(ledger, tradeId);
  checkAmounts(quantity, price);
  const recorded = [...trade.buys, ...trade.sells];
  // Without a time of its own a fill is the last one so far, also where the clock was set back since.
  const time = at ?? recorded.reduce((last, fill) => Math.max(last, fill.at), now);
  if (!isTime(time) || ((at ?? null) !== null && at > now)) refuse('bad-time');
  if (recorded.length >= LEDGER_LIMITS.fills) refuse('full');

  const seq = recorded.reduce((last, fill) => Math.max(last, fill.seq), 0) + 1;
  const fill = { id, seq, at: time, quantity, price };
  if (side === 'buy') return replaceTrade(ledger, { ...trade, buys: [...trade.buys, fill] });

  const tax = sellTax(price, { exempt: trade.exempt }) * quantity;
  const next = { ...trade, sells: [...trade.sells, { ...fill, tax }] };
  if (!isCovered(next)) refuse('too-many-sold');
  const bought = total(next.buys);
  const finished = next.plan !== null && bought >= next.plan.quantity && bought === total(next.sells);
  return replaceTrade(ledger, finished ? { ...next, status: 'done', closedAt: now } : next);
}

// Takes back one recorded buy or sale. A fill that is not there (any more) changes nothing.
export function removeFill(ledger, tradeId, fillId) {
  const trade = openTrade(ledger, tradeId);
  const without = (fills) => fills.filter((fill) => fill.id !== fillId);
  const next = { ...trade, buys: without(trade.buys), sells: without(trade.sells) };
  if (next.buys.length === trade.buys.length && next.sells.length === trade.sells.length) return { ledger, trade };
  if (!isCovered(next)) refuse('needed-by-sale');
  return replaceTrade(ledger, next);
}

// The player is through with a trade. What was not sold was kept (tradeFigures).
export function closeTrade(ledger, tradeId, { now }) {
  const trade = openTrade(ledger, tradeId);
  return replaceTrade(ledger, { ...trade, status: closedStatus(trade.buys), closedAt: now });
}

export function reopenTrade(ledger, tradeId) {
  const trade = findTrade(ledger, tradeId);
  return trade.status === 'open' ? { ledger, trade } : replaceTrade(ledger, { ...trade, status: 'open', closedAt: null });
}

// → { ledger, trade }: the ledger without the trade, and the trade that went.
export function deleteTrade(ledger, tradeId) {
  const trade = findTrade(ledger, tradeId);
  return { ledger: { ...ledger, trades: ledger.trades.filter((other) => other !== trade) }, trade };
}

// What `sold` of the `held` items cost when all of them cost `pool`: Math.round(pool x sold / held),
// worked out in whole numbers, because the product can pass 2^53 where pool and result do not. The whole
// pool when everything goes.
export function shareOf(pool, sold, held) {
  const product = pool * sold;
  if (!Number.isSafeInteger(product)) {
    const [p, s, h] = [BigInt(pool), BigInt(sold), BigInt(held)];
    return Number((2n * p * s + h) / (2n * h));
  }
  const rest = product % held;
  return (product - rest) / held + (rest * 2 >= held ? 1 : 0);
}

// What held items would bring at sellPrice after tax, less their cost; null while no price is known.
function unrealizedOf({ held, heldCost }, trade, sellPrice) {
  if (held === 0) return 0;
  return isPrice(sellPrice) ? held * netSell(sellPrice, trade) - heldCost : null;
}

// What a trade came to. Buys go into a pool, and a sale takes its share of the pool out at the average
// cost of that moment; the last item takes what is left, so that no gp is lost to rounding.
//   sales: in the order of their time, each with the cost it took out and its profit after tax.
//   held, heldCost: what is still to be sold. kept, keptCost: what was left when the trade was
//     finished; it leaves at cost, as neither profit nor loss.
//   averageBuy: over all buys, not rounded. roi: realized per gp that the sold items cost.
//   breakEven: the lowest price per item that brings back what the held items cost.
//   unrealized: see unrealizedOf().
export function tradeFigures(trade, { sellPrice = null } = {}) {
  let [bought, sold, spent, received, taxPaid, left, pool] = [0, 0, 0, 0, 0, 0, 0];
  const sales = [];
  for (const { fill, sale } of fillsInOrder(trade)) {
    const { id, at, quantity, price, tax } = fill;
    const worth = price * quantity;
    if (!sale) {
      bought += quantity;
      left += quantity;
      spent += worth;
      pool += worth;
      continue;
    }
    const cost = shareOf(pool, quantity, left);
    sold += quantity;
    left -= quantity;
    pool -= cost;
    received += worth - tax;
    taxPaid += tax;
    sales.push({ id, at, quantity, price, tax, cost, profit: worth - tax - cost });
  }

  const open = trade.status === 'open';
  const [held, heldCost] = open ? [left, pool] : [0, 0];
  const soldCost = spent - pool;
  const realized = received - soldCost;
  return {
    bought,
    sold,
    held,
    kept: open ? 0 : left,
    spent,
    averageBuy: bought > 0 ? spent / bought : null,
    heldCost,
    keptCost: open ? 0 : pool,
    received,
    taxPaid,
    realized,
    sales,
    // netSell is whole for a whole price, so what covers the average cost covers it rounded up.
    breakEven: held > 0 ? breakEvenPrice(Math.ceil(heldCost / held), trade) : null,
    unrealized: unrealizedOf({ held, heldCost }, trade, sellPrice),
    roi: soldCost > 0 ? realized / soldCost : null,
  };
}

// Every trade together. sellPriceOf(itemId, exempt) → what an item could be sold for now, or null; it is
// asked for held items alone. A cancelled trade counts nowhere, the sales of an open one count as
// realized. Sums over many trades may pass 2^53: they are then as near as a number gets.
//   realized: by the time of the sale. today: since midnight on this machine; week and month: the last
//     7 and 30 times 24 hours.
//   completed, wins, winRate, averageProfit: of the finished trades. A win earned more than 0.
//   spentAll: every buy. tiedUp: the cost of what open trades hold. unrealized: of the same; null while
//     one of them has no price, `unpriced` being how many.
//   items: one entry for each item bought, the one that earned most first.
export function statistics(ledger, { now, sellPriceOf }) {
  const from = { today: new Date(now).setHours(0, 0, 0, 0), week: now - WEEK_MS, month: now - MONTH_MS, all: -Infinity };
  const realized = { today: 0, week: 0, month: 0, all: 0 };
  const sums = { completed: 0, open: 0, wins: 0, spentAll: 0, tiedUp: 0, unrealized: 0, unpriced: 0 };
  let completedProfit = 0;
  const items = new Map();

  for (const trade of ledger.trades) {
    if (trade.status === 'cancelled') continue;
    const figures = tradeFigures(trade);
    const done = trade.status === 'done';
    const won = done && figures.realized > 0;
    for (const { at, profit } of figures.sales) {
      for (const span of Object.keys(realized)) if (at >= from[span]) realized[span] += profit;
    }
    if (done) completedProfit += figures.realized;
    sums[done ? 'completed' : 'open'] += 1;
    sums.wins += Number(won);
    sums.spentAll += figures.spent;
    sums.tiedUp += figures.heldCost;
    if (figures.held > 0) {
      const value = unrealizedOf(figures, trade, sellPriceOf(trade.itemId, trade.exempt));
      if (value === null) sums.unpriced += 1;
      else sums.unrealized += value;
    }

    if (figures.bought === 0) continue;
    const { itemId, name, icon } = trade;
    const item = items.get(itemId) ?? { trades: 0, completed: 0, wins: 0, bought: 0, sold: 0, held: 0, spent: 0, realized: 0 };
    items.set(itemId, {
      itemId,
      name,
      icon,
      trades: item.trades + 1,
      completed: item.completed + Number(done),
      wins: item.wins + Number(won),
      bought: item.bought + figures.bought,
      sold: item.sold + figures.sold,
      held: item.held + figures.held,
      spent: item.spent + figures.spent,
      realized: item.realized + figures.realized,
    });
  }

  const { completed, open, wins, spentAll, tiedUp, unrealized, unpriced } = sums;
  return {
    realized,
    completed,
    open,
    wins,
    winRate: completed > 0 ? wins / completed : null,
    averageProfit: completed > 0 ? completedProfit / completed : null,
    spentAll,
    tiedUp,
    unrealized: unpriced > 0 ? null : unrealized,
    unpriced,
    items: [...items.values()].sort((a, b) => b.realized - a.realized || a.itemId - b.itemId),
  };
}

// How much of an item's Grand Exchange buy limit the recorded buys have used. The window of the game
// opens with a buy and closes 4 hours later for everything bought in it; the next buy opens a new one.
// A buy dated after `now` was recorded while the clock was wrong: it counts as bought now, not as none. One
// dated further ahead than a window lasts is left out, or it would hold the limit used up until its date.
// → { quantity, resetsAt }, resetsAt null while no window is open.
export function limitUsed(ledger, itemId, now) {
  const buys = ledger.trades
    .filter((trade) => trade.itemId === itemId)
    .flatMap((trade) => trade.buys)
    .filter((buy) => buy.at < now + LIMIT_WINDOW_MS)
    .map(({ at, quantity }) => ({ at: Math.min(at, now), quantity }))
    .sort((a, b) => a.at - b.at);
  let resetsAt = null;
  let quantity = 0;
  for (const buy of buys) {
    if (resetsAt === null || buy.at >= resetsAt) {
      resetsAt = buy.at + LIMIT_WINDOW_MS;
      quantity = 0;
    }
    quantity += buy.quantity;
  }
  return resetsAt !== null && now < resetsAt ? { quantity, resetsAt } : { quantity: 0, resetsAt: null };
}

// The trades of both ledgers, each id once: the one with more fills, on a tie the one of `own`. Safe to
// do again after a crash: a trade `other` has nothing to add to stays, and `own` itself is the answer
// when that goes for all of them.
export function mergeLedgers(own, other) {
  const rest = new Map(other.trades.map((trade) => [trade.id, trade]));
  const fillCount = ({ buys, sells }) => buys.length + sells.length;
  const trades = own.trades.map((trade) => {
    const rival = rest.get(trade.id);
    rest.delete(trade.id);
    return rival && fillCount(rival) > fillCount(trade) ? rival : trade;
  });
  if (rest.size === 0 && trades.every((trade, index) => trade === own.trades[index])) return own;
  return { ...own, trades: [...rest.values(), ...trades] };
}

// --- reading what a file holds ------------------------------------------------------------------

// The well-formed fills of a list, each id once in the whole trade (`seen`). A tax is not worked out
// again where it is missing: it may have been another one when the sale was recorded.
function cleanFills(list, seen, isSale) {
  const fills = [];
  for (const value of list) {
    if (!isObject(value)) continue;
    const { id, seq, at, quantity, price, tax } = value;
    if (!isId(id) || seen.has(id) || !isTime(at) || !isQuantity(quantity) || !isPrice(price) || !isWorth(quantity, price)) continue;
    if (isSale && !(Number.isSafeInteger(tax) && tax >= 0 && tax <= price * quantity)) continue;
    seen.add(id);
    // Without its number a fill comes first among those of its moment, buys before sales.
    const fill = { id, seq: isTime(seq) ? seq : 0, at, quantity, price };
    fills.push(isSale ? { ...fill, tax } : fill);
  }
  return fills;
}

function cleanPlan(plan) {
  if (!isObject(plan)) return null;
  const { buy, sell, quantity } = plan;
  const usable = isQuantity(quantity) && [buy, sell].every((price) => isPrice(price) && isWorth(quantity, price));
  return usable ? { buy, sell, quantity } : null;
}

// One trade of a file → { trade, dropped }, `dropped` counting its fills that were not kept; null for
// what is no trade. A sale of more than was held at its time goes too: nothing says what it cost.
function cleanTrade(raw) {
  if (!isObject(raw) || !isId(raw.id) || !isItemId(raw.itemId) || !isTime(raw.createdAt)) return null;
  if (!STATUSES.includes(raw.status) || !Array.isArray(raw.buys) || !Array.isArray(raw.sells)) return null;
  const seen = new Set();
  const buys = cleanFills(raw.buys, seen, false);
  const sells = cleanFills(raw.sells, seen, true);
  let held = 0;
  const uncovered = new Set();
  for (const { fill, sale } of fillsInOrder({ buys, sells })) {
    if (!sale) held += fill.quantity;
    else if (fill.quantity > held) uncovered.add(fill);
    else held -= fill.quantity;
  }
  const open = raw.status === 'open';
  const closedAt = isTime(raw.closedAt) ? raw.closedAt : raw.createdAt;
  const trade = {
    id: raw.id,
    itemId: raw.itemId,
    name: typeof raw.name === 'string' ? raw.name : '',
    icon: typeof raw.icon === 'string' ? raw.icon : null,
    exempt: raw.exempt === true,
    status: open ? 'open' : closedStatus(buys),
    createdAt: raw.createdAt,
    closedAt: open ? null : closedAt,
    plan: cleanPlan(raw.plan),
    buys,
    sells: sells.filter((sale) => !uncovered.has(sale)),
  };
  return { trade, dropped: raw.buys.length + raw.sells.length - trade.buys.length - trade.sells.length };
}

// The well-formed trades and fills of whatever a file held → { ledger, dropped }, `dropped` counting the
// trades and the fills that were not kept. Never throws. The limit on the number of trades is one on
// adding them: what is recorded is read however much it is.
export function cleanLedger(raw) {
  const ledger = emptyLedger();
  let dropped = 0;
  const seen = new Set();
  for (const value of isObject(raw) && Array.isArray(raw.trades) ? raw.trades : []) {
    const clean = cleanTrade(value);
    if (!clean || seen.has(clean.trade.id)) {
      dropped += 1;
      continue;
    }
    seen.add(clean.trade.id);
    dropped += clean.dropped;
    ledger.trades.push(clean.trade);
  }
  return { ledger, dropped };
}
