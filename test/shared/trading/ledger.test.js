import { describe, expect, it } from 'vitest';
import { netSell, sellTax } from '../../../src/shared/ge.js';
import {
  LEDGER_ERRORS,
  LEDGER_LIMITS,
  LedgerError,
  addFill,
  breakEvenPrice,
  cleanLedger,
  closeTrade,
  deleteTrade,
  emptyLedger,
  limitUsed,
  mergeLedgers,
  removeFill,
  reopenTrade,
  startTrade,
  statistics,
  tradeFigures,
} from '../../../src/shared/trading/ledger.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const RUNE = { itemId: 561, name: 'Nature rune', icon: 'Nature rune.png', exempt: false, plan: null };

// Ids in the order they are asked for, so that a run is the same every time.
function counter(prefix) {
  let last = 0;
  return () => `${prefix}${(last += 1)}`;
}

// A ledger with one started trade. steps: ['buy'|'sell', quantity, price, at?], recorded one after
// the other, a minute apart unless a step says when it was.
function tradeOf(steps = [], item = {}) {
  const nextId = counter('f');
  let { ledger, trade } = startTrade(emptyLedger(), { ...RUNE, ...item }, { now: NOW, id: 't1' });
  steps.forEach(([side, quantity, price, at], index) => {
    const now = NOW + (index + 1) * MINUTE;
    ({ ledger, trade } = addFill(ledger, 't1', side, { quantity, price, at }, { now, id: nextId() }));
  });
  return { ledger, trade };
}

// The code of the LedgerError that `work` throws; anything else it throws, or nothing, is a failure.
function codeOf(work) {
  try {
    work();
  } catch (error) {
    if (error instanceof LedgerError) return error.code;
    throw error;
  }
  return 'nothing thrown';
}

describe('LedgerError', () => {
  it('carries a code of the list, and says no more than that', () => {
    expect(LEDGER_ERRORS).toEqual([
      'no-trade', 'closed', 'too-many-sold', 'needed-by-sale', 'bad-quantity', 'bad-price', 'bad-time', 'full',
    ]);
    const error = new LedgerError('closed');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('LedgerError');
    expect(error.code).toBe('closed');
  });
});

describe('LEDGER_LIMITS', () => {
  it('keeps a full trade exact: every fill at its largest worth stays a safe whole number', () => {
    // The most one offer can be worth: a full stack of coins and one of platinum tokens of 1,000 gp.
    const stack = 2_147_483_647;
    expect(LEDGER_LIMITS).toEqual({ trades: 5000, fills: 200, quantity: stack, price: stack + stack * 1000, worth: stack + stack * 1000 });
    expect(Number.isSafeInteger(LEDGER_LIMITS.fills * LEDGER_LIMITS.worth)).toBe(true);
  });
});

describe('breakEvenPrice', () => {
  // The answer by trying every price from 0 on, with nothing but the tax rule.
  const bruteForce = (cost, opts, from = 0) => {
    let price = from;
    while (netSell(price, opts) < cost) price += 1;
    return price;
  };

  it('is the lowest whole price that covers the cost, for every cost up to 3,000', () => {
    for (let cost = 0; cost <= 3000; cost += 1) expect(breakEvenPrice(cost), `cost ${cost}`).toBe(bruteForce(cost));
  });

  it('takes the step where the tax begins', () => {
    expect(breakEvenPrice(49)).toBe(49); // no tax below 50
    expect(breakEvenPrice(50)).toBe(51); // 50 brings 49, 51 brings 50
  });

  it('is right around the 5,000,000 cap', () => {
    // 250,000,000 is the first price that pays the cap and brings 245,000,000.
    for (let cost = 244_999_700; cost <= 245_000_300; cost += 1) {
      const price = breakEvenPrice(cost);
      expect(price, `cost ${cost}`).toBe(bruteForce(cost, {}, cost + 4_999_000));
    }
    expect(breakEvenPrice(1_000_000_000)).toBe(1_005_000_000);
  });

  it('is the cost itself for an item without tax', () => {
    for (const cost of [1, 49, 50, 51, 1000, 300_000_000]) expect(breakEvenPrice(cost, { exempt: true })).toBe(cost);
  });

  it('covers a cost between two whole prices with the next one', () => {
    expect(breakEvenPrice(10.01)).toBe(11);
    expect(breakEvenPrice(97.5)).toBe(bruteForce(97.5));
  });

  it('answers null for no cost', () => {
    for (const cost of [undefined, null, Number.NaN, Infinity]) expect(breakEvenPrice(cost)).toBeNull();
  });
});

describe('startTrade', () => {
  it('adds an open trade without a fill and leaves the ledger it was given alone', () => {
    const before = emptyLedger();
    const plan = { buy: 101, sell: 118, quantity: 1200 };
    const { ledger, trade } = startTrade(before, { ...RUNE, plan }, { now: NOW, id: 't1' });

    expect(trade).toEqual({
      id: 't1', itemId: 561, name: 'Nature rune', icon: 'Nature rune.png', exempt: false, status: 'open',
      createdAt: NOW, closedAt: null, plan, buys: [], sells: [],
    });
    expect(ledger).toEqual({ version: 1, trades: [trade] });
    expect(before).toEqual({ version: 1, trades: [] });
  });

  it('keeps the plan fields alone, and reads a missing plan and icon as null', () => {
    const plan = { buy: 1, sell: 2, quantity: 3, score: 9 };
    expect(startTrade(emptyLedger(), { ...RUNE, plan }, { now: NOW, id: 't1' }).trade.plan).toEqual({ buy: 1, sell: 2, quantity: 3 });
    const bare = startTrade(emptyLedger(), { itemId: 561, name: 'Nature rune' }, { now: NOW, id: 't1' }).trade;
    expect(bare).toMatchObject({ plan: null, icon: null, exempt: false });
  });

  it('refuses a plan with a bad price or quantity', () => {
    const start = (plan) => () => startTrade(emptyLedger(), { ...RUNE, plan }, { now: NOW, id: 't1' });
    expect(codeOf(start({ buy: 0, sell: 2, quantity: 3 }))).toBe('bad-price');
    expect(codeOf(start({ buy: 1, sell: 2.5, quantity: 3 }))).toBe('bad-price');
    expect(codeOf(start({ buy: 1, sell: 2, quantity: 0 }))).toBe('bad-quantity');
    expect(codeOf(start({ buy: 1, sell: LEDGER_LIMITS.price, quantity: 2 }))).toBe('bad-price');
  });

  it('refuses what names no item', () => {
    for (const itemId of [0, -1, 1.5, '561', undefined]) {
      expect(() => startTrade(emptyLedger(), { ...RUNE, itemId }, { now: NOW, id: 't1' })).toThrow(TypeError);
    }
    expect(() => startTrade(emptyLedger(), { ...RUNE, name: 7 }, { now: NOW, id: 't1' })).toThrow(TypeError);
  });

  // What cleanLedger would drop or change when the file is read again must not get into a ledger.
  it('stores nothing that would not be read back as it is', () => {
    const { ledger } = startTrade(emptyLedger(), { ...RUNE, icon: 7, exempt: 'yes', plan: undefined }, { now: NOW, id: 't1' });
    expect(cleanLedger(ledger)).toEqual({ ledger, dropped: 0 });
    for (const stamp of [{ now: NOW, id: 5 }, { now: NOW, id: '' }, { now: NOW }, { now: 1.5, id: 't1' }, { id: 't1' }]) {
      expect(() => startTrade(emptyLedger(), RUNE, stamp)).toThrow(TypeError);
      expect(() => addFill(ledger, 't1', 'buy', { quantity: 1, price: 1, at: 1 }, stamp)).toThrow(TypeError);
    }
  });

  it('refuses one trade more than an account may hold', () => {
    const { trade } = tradeOf();
    const trades = Array.from({ length: LEDGER_LIMITS.trades }, (_, index) => ({ ...trade, id: `n${index}` }));
    const start = (held) => () => startTrade({ version: 1, trades: held }, RUNE, { now: NOW, id: 'new' });
    expect(codeOf(start(trades))).toBe('full');
    expect(start(trades.slice(1))().ledger.trades).toHaveLength(LEDGER_LIMITS.trades);
  });
});

describe('addFill', () => {
  it('records buys and sales in the trade, each with its own id and time', () => {
    const { ledger, trade } = tradeOf([['buy', 100, 90], ['buy', 50, 95, NOW - MINUTE], ['sell', 120, 110]]);

    expect(trade.buys).toMatchObject([
      { id: 'f1', at: NOW + MINUTE, quantity: 100, price: 90 },
      { id: 'f2', at: NOW - MINUTE, quantity: 50, price: 95 },
    ]);
    expect(trade.sells).toMatchObject([{ id: 'f3', at: NOW + 3 * MINUTE, quantity: 120, price: 110, tax: 240 }]);
    expect(ledger.trades).toEqual([trade]);
  });

  it('leaves the ledger it was given and the other trades alone', () => {
    const first = tradeOf([['buy', 10, 90]]).ledger;
    const both = startTrade(first, { ...RUNE, itemId: 4151, name: 'Abyssal whip' }, { now: NOW, id: 't2' }).ledger;
    const copy = structuredClone(both);
    const { ledger } = addFill(both, 't2', 'buy', { quantity: 1, price: 1_500_000 }, { now: NOW, id: 'x' });

    expect(both).toEqual(copy);
    expect(ledger.trades[0]).toBe(both.trades[0]);
    expect(ledger.trades[1].buys).toHaveLength(1);
  });

  it('fixes the tax of a sale for the whole sale, by the rule of the game', () => {
    const taxOf = (price, quantity, exempt = false) =>
      tradeOf([['buy', quantity, 1], ['sell', quantity, price]], { exempt }).trade.sells[0].tax;
    expect(taxOf(49, 1000)).toBe(0);
    expect(taxOf(99, 1000)).toBe(1000); // 1 gp an item, not 2% of the 99,000
    expect(taxOf(1_600_000_000, 3)).toBe(15_000_000);
    expect(taxOf(99, 1000, true)).toBe(0);
  });

  it('refuses to sell more than was bought', () => {
    expect(codeOf(() => tradeOf([['sell', 1, 100]]))).toBe('too-many-sold');
    expect(codeOf(() => tradeOf([['buy', 10, 90], ['sell', 6, 100], ['sell', 5, 100]]))).toBe('too-many-sold');
  });

  it('refuses a sale dated before enough was bought', () => {
    const early = NOW - 10 * MINUTE;
    expect(codeOf(() => tradeOf([['buy', 10, 90], ['sell', 10, 100, early]]))).toBe('too-many-sold');
    // Enough was held at the time, but a sale recorded before it and dated after it needs the items.
    expect(codeOf(() => tradeOf([['buy', 10, 90, early], ['sell', 8, 100], ['sell', 3, 100, early + 1]]))).toBe('too-many-sold');
  });

  it('takes two fills of the same moment in the order they were recorded', () => {
    expect(tradeOf([['buy', 10, 90, NOW], ['sell', 10, 100, NOW]]).trade.sells).toHaveLength(1);
  });

  it('refuses a quantity that is no whole number from 1 to the largest', () => {
    for (const quantity of [0, -1, 1.5, '10', null, undefined, Number.NaN, LEDGER_LIMITS.quantity + 1]) {
      expect(codeOf(() => tradeOf([['buy', quantity, 1]])), String(quantity)).toBe('bad-quantity');
    }
    expect(tradeOf([['buy', LEDGER_LIMITS.quantity, 1]]).trade.buys).toHaveLength(1);
  });

  it('refuses a price that is no whole number from 1 to the largest', () => {
    for (const price of [0, -1, 1.5, '10', null, undefined, Number.NaN, LEDGER_LIMITS.price + 1]) {
      expect(codeOf(() => tradeOf([['buy', 1, price]])), String(price)).toBe('bad-price');
    }
    expect(tradeOf([['buy', 1, LEDGER_LIMITS.price]]).trade.buys).toHaveLength(1);
  });

  it('refuses a fill worth more than an offer can be', () => {
    expect(codeOf(() => tradeOf([['buy', 2, LEDGER_LIMITS.worth / 2 + 1]]))).toBe('bad-price');
    expect(tradeOf([['buy', LEDGER_LIMITS.quantity, 1001]]).trade.buys).toHaveLength(1);
    expect(codeOf(() => tradeOf([['buy', LEDGER_LIMITS.quantity, 1002]]))).toBe('bad-price');
  });

  it('refuses a time in the future or that is none', () => {
    for (const at of [NOW + MINUTE + 1, -1, 1.5, '2026-12-20', Number.NaN]) {
      expect(codeOf(() => tradeOf([['buy', 1, 1, at]])), String(at)).toBe('bad-time');
    }
    expect(tradeOf([['buy', 1, 1, NOW + MINUTE]]).trade.buys[0].at).toBe(NOW + MINUTE);
    expect(tradeOf([['buy', 1, 1, null]]).trade.buys[0].at).toBe(NOW + MINUTE);
  });

  it('takes a sale after the clock of the computer was set back: what is written down now comes last', () => {
    const { ledger } = tradeOf([['buy', 10, 90]]);
    const earlier = NOW - 120 * MINUTE;
    const id = ledger.trades[0].id;
    const { trade } = addFill(ledger, id, 'sell', { quantity: 10, price: 100 }, { now: earlier, id: 's9' });
    expect(trade.sells[0].at).toBe(trade.buys[0].at);
    // A time the player gives is taken at its word.
    expect(codeOf(() => addFill(ledger, id, 'sell', { quantity: 10, price: 100, at: earlier }, { now: earlier, id: 's9' }))).toBe('too-many-sold');
  });

  it('refuses a trade that is not there, and a side that is none', () => {
    const { ledger } = tradeOf();
    const fill = { quantity: 1, price: 1 };
    expect(codeOf(() => addFill(ledger, 'other', 'buy', fill, { now: NOW, id: 'x' }))).toBe('no-trade');
    expect(() => addFill(ledger, 't1', 'swap', fill, { now: NOW, id: 'x' })).toThrow(TypeError);
  });

  it('refuses one fill more than a trade may hold', () => {
    const steps = Array.from({ length: LEDGER_LIMITS.fills }, (_, index) => [index % 2 ? 'sell' : 'buy', 1, 100]);
    const { ledger, trade } = tradeOf(steps);
    expect(trade.buys.length + trade.sells.length).toBe(LEDGER_LIMITS.fills);
    const now = NOW + 1000 * MINUTE;
    expect(codeOf(() => addFill(ledger, 't1', 'buy', { quantity: 1, price: 1 }, { now, id: 'x' }))).toBe('full');
  });

  it('finishes the trade when the planned quantity was bought and everything is sold', () => {
    const plan = { buy: 90, sell: 100, quantity: 10 };
    const part = tradeOf([['buy', 6, 90], ['sell', 6, 100]], { plan });
    expect(part.trade).toMatchObject({ status: 'open', closedAt: null });

    const now = NOW + 60 * MINUTE;
    const rest = addFill(part.ledger, 't1', 'buy', { quantity: 4, price: 91 }, { now, id: 'a' });
    expect(rest.trade.status).toBe('open');
    const last = addFill(rest.ledger, 't1', 'sell', { quantity: 4, price: 99, at: now }, { now: now + 1, id: 'b' });
    expect(last.trade).toMatchObject({ status: 'done', closedAt: now + 1 });
    expect(codeOf(() => addFill(last.ledger, 't1', 'buy', { quantity: 1, price: 1 }, { now, id: 'c' }))).toBe('closed');
  });

  it('leaves a trade without a plan open when everything is sold', () => {
    expect(tradeOf([['buy', 6, 90], ['sell', 6, 100]]).trade.status).toBe('open');
  });

  it('agrees with sellTax at every price around the steps', () => {
    for (const price of [1, 49, 50, 51, 99, 100, 101, 249_999_999, 250_000_000]) {
      expect(tradeOf([['buy', 7, 1], ['sell', 7, price]]).trade.sells[0].tax).toBe(sellTax(price) * 7);
    }
  });
});

describe('removeFill', () => {
  it('takes back one buy or sale', () => {
    const { ledger } = tradeOf([['buy', 10, 90], ['buy', 5, 95], ['sell', 4, 100]]);
    expect(removeFill(ledger, 't1', 'f3').trade.sells).toEqual([]);
    const { ledger: next, trade } = removeFill(ledger, 't1', 'f2');
    expect(trade.buys.map((fill) => fill.id)).toEqual(['f1']);
    expect(next.trades).toEqual([trade]);
    expect(ledger.trades[0].buys).toHaveLength(2);
  });

  it('refuses to take back a buy that a sale depends on, also one that was dated later', () => {
    const { ledger } = tradeOf([['buy', 10, 90], ['sell', 4, 100], ['buy', 10, 95]]);
    // 10 are left without it, but not yet at the time of the sale.
    expect(codeOf(() => removeFill(ledger, 't1', 'f1'))).toBe('needed-by-sale');
    expect(removeFill(ledger, 't1', 'f3').trade.buys).toHaveLength(1);
  });

  it('changes nothing when the fill is not there any more', () => {
    const { ledger, trade } = tradeOf([['buy', 10, 90]]);
    const again = removeFill(ledger, 't1', 'gone');
    expect(again.ledger).toBe(ledger);
    expect(again.trade).toBe(trade);
  });

  it('refuses a finished trade and one that is not there', () => {
    const { ledger } = tradeOf([['buy', 10, 90]]);
    expect(codeOf(() => removeFill(closeTrade(ledger, 't1', { now: NOW }).ledger, 't1', 'f1'))).toBe('closed');
    expect(codeOf(() => removeFill(ledger, 'other', 'f1'))).toBe('no-trade');
  });
});

describe('closeTrade, reopenTrade and deleteTrade', () => {
  it('finishes a trade in which something was bought', () => {
    const { ledger } = tradeOf([['buy', 10, 90], ['sell', 4, 100]]);
    const { ledger: next, trade } = closeTrade(ledger, 't1', { now: NOW + 9 });
    expect(trade).toMatchObject({ status: 'done', closedAt: NOW + 9 });
    expect(next.trades).toEqual([trade]);
    expect(codeOf(() => closeTrade(next, 't1', { now: NOW }))).toBe('closed');
  });

  it('cancels a trade in which nothing was bought', () => {
    expect(closeTrade(tradeOf().ledger, 't1', { now: NOW }).trade).toMatchObject({ status: 'cancelled', closedAt: NOW });
  });

  it('opens a finished or cancelled trade again', () => {
    for (const steps of [[], [['buy', 10, 90]]]) {
      const { ledger, trade } = tradeOf(steps);
      const reopened = reopenTrade(closeTrade(ledger, 't1', { now: NOW }).ledger, 't1');
      expect(reopened.trade).toEqual(trade);
      expect(reopened.ledger).toEqual(ledger);
    }
  });

  it('lets the last sale of a trade that finished by itself be corrected', () => {
    const { ledger } = tradeOf([['buy', 10, 90], ['sell', 10, 10]], { plan: { buy: 90, sell: 100, quantity: 10 } });
    expect(ledger.trades[0].status).toBe('done');
    const open = removeFill(reopenTrade(ledger, 't1').ledger, 't1', 'f2');
    const right = addFill(open.ledger, 't1', 'sell', { quantity: 10, price: 100 }, { now: NOW + 9 * MINUTE, id: 'x' });
    expect(right.trade).toMatchObject({ status: 'done', sells: [{ price: 100 }] });
  });

  it('leaves an open trade as it is when it is opened again', () => {
    const { ledger } = tradeOf();
    expect(reopenTrade(ledger, 't1').ledger).toBe(ledger);
  });

  it('deletes a trade, open or finished, and answers the one that went', () => {
    const { ledger, trade } = tradeOf([['buy', 10, 90]]);
    const two = startTrade(ledger, RUNE, { now: NOW, id: 't2' }).ledger;
    const { ledger: next, trade: gone } = deleteTrade(two, 't1');
    expect(gone).toBe(trade);
    expect(next.trades.map(({ id }) => id)).toEqual(['t2']);
    expect(two.trades).toHaveLength(2);
  });

  it('refuses a trade that is not there', () => {
    const { ledger } = tradeOf();
    expect(codeOf(() => closeTrade(ledger, 'other', { now: NOW }))).toBe('no-trade');
    expect(codeOf(() => reopenTrade(ledger, 'other'))).toBe('no-trade');
    expect(codeOf(() => deleteTrade(ledger, 'other'))).toBe('no-trade');
  });
});

describe('tradeFigures', () => {
  const figuresOf = (steps, { sellPrice, ...item } = {}) => tradeFigures(tradeOf(steps, item).trade, { sellPrice });

  it('is all zeroes and unknowns for a trade without a fill', () => {
    expect(tradeFigures(tradeOf().trade)).toEqual({
      bought: 0, sold: 0, held: 0, kept: 0, spent: 0, averageBuy: null, heldCost: 0, keptCost: 0, received: 0,
      taxPaid: 0, realized: 0, sales: [], breakEven: null, unrealized: 0, roi: null,
    });
  });

  // The sums by hand: 100 x 90 + 50 x 96 = 13,800 for 150, 92 each. 60 go at 110: 6,600 less 60 x 2 tax
  // is 6,480, less 60 x 92 = 5,520 is 960. 90 are left at 8,280; 30 x 100 make it 11,280 for 120, 94
  // each. All 120 go at 105: 12,600 less 240 tax is 12,360, less 11,280 is 1,080.
  const HAND = [['buy', 100, 90], ['buy', 50, 96], ['sell', 60, 110], ['buy', 30, 100], ['sell', 120, 105]];

  it('gives the same profit as the same sums by hand', () => {
    const figures = figuresOf(HAND);
    expect(figures).toMatchObject({
      bought: 180, sold: 180, held: 0, spent: 16_800, heldCost: 0, received: 18_840, taxPaid: 360, realized: 2040, unrealized: 0, breakEven: null,
    });
    expect(figures.averageBuy).toBe(16_800 / 180);
    expect(figures.roi).toBe(2040 / 16_800);
    expect(figures.sales).toEqual([
      { id: 'f3', at: NOW + 3 * MINUTE, quantity: 60, price: 110, tax: 120, cost: 5520, profit: 960 },
      { id: 'f5', at: NOW + 5 * MINUTE, quantity: 120, price: 105, tax: 240, cost: 11_280, profit: 1080 },
    ]);
  });

  it('says what is held, what it cost and what it takes to get that back', () => {
    const figures = figuresOf(HAND.slice(0, 3), { sellPrice: 110 });
    expect(figures).toMatchObject({ held: 90, heldCost: 8280, realized: 960, roi: 960 / 5520 });
    expect(figures.breakEven).toBe(93); // 93 brings 92, the average cost
    expect(figures.unrealized).toBe(90 * 108 - 8280);
  });

  it('does not lose a gp to rounding: the last item takes what is left', () => {
    // 31 gp for 3 items: 10.33 is 10, then 21 for 2 is 10.5, rounded up to 11, then the 10 left.
    const { sales, heldCost } = figuresOf([['buy', 2, 10], ['buy', 1, 11], ['sell', 1, 20], ['sell', 1, 20], ['sell', 1, 20]]);
    expect(sales.map(({ cost }) => cost)).toEqual([10, 11, 10]);
    expect(heldCost).toBe(0);
  });

  it('covers an average cost between two prices with the next whole one', () => {
    expect(figuresOf([['buy', 2, 10], ['buy', 1, 11]]).breakEven).toBe(11);
  });

  it('counts the fills by their time, not by when they were recorded', () => {
    const late = figuresOf([['buy', 10, 100], ['sell', 5, 200], ['buy', 10, 50, NOW]]);
    expect(late.sales[0].cost).toBe(375); // 20 for 1,500 at the time of the sale
    expect(late.sales[0].profit).toBe(1000 - 20 - 375);
  });

  it('leaves a sale alone when a buy of the same moment is recorded after it', () => {
    const { sales } = figuresOf([['buy', 10, 100, NOW], ['sell', 5, 200, NOW], ['buy', 10, 50, NOW]]);
    expect(sales[0].cost).toBe(500);
  });

  it('does not know the unrealized result without a price, and never calls it 0', () => {
    for (const sellPrice of [undefined, null, 0, Number.NaN]) {
      expect(figuresOf([['buy', 1, 100]], { sellPrice }).unrealized).toBeNull();
    }
    expect(figuresOf([['buy', 1, 100], ['sell', 1, 100]]).unrealized).toBe(0);
  });

  it('takes no tax for an exempt item', () => {
    const figures = figuresOf([['buy', 10, 100], ['sell', 5, 200]], { exempt: true, sellPrice: 200 });
    expect(figures).toMatchObject({ taxPaid: 0, received: 1000, breakEven: 100, unrealized: 500 });
  });

  it('keeps the tax that was fixed when the sale was recorded', () => {
    const { trade } = tradeOf([['buy', 10, 100], ['sell', 10, 200]]);
    const old = { ...trade, sells: [{ ...trade.sells[0], tax: 7 }] };
    expect(tradeFigures(old)).toMatchObject({ taxPaid: 7, received: 1993, realized: 993 });
  });

  it('lets what is kept leave a finished trade at cost', () => {
    const { ledger } = tradeOf([['buy', 10, 100], ['sell', 4, 200]]);
    const { trade } = closeTrade(ledger, 't1', { now: NOW + 9 * MINUTE });
    expect(tradeFigures(trade, { sellPrice: 5 })).toMatchObject({
      bought: 10, sold: 4, held: 0, heldCost: 0, kept: 6, keptCost: 600, realized: 784 - 400, roi: 384 / 400, breakEven: null, unrealized: 0,
    });
  });
});

describe('the bookkeeping over many random trades', () => {
  // mulberry32: small, seeded, the same numbers on every machine.
  function seeded(seed) {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // The profits of the fills in their order, worked out again with nothing but whole numbers of any
  // size: the cost of a sale is the pool x sold / held, rounded half up.
  function reference(fills, exempt) {
    let held = 0n;
    let pool = 0n;
    const profits = [];
    for (const { side, quantity, price } of fills) {
      const q = BigInt(quantity);
      const worth = q * BigInt(price);
      if (side === 'buy') {
        held += q;
        pool += worth;
        continue;
      }
      const cost = (2n * pool * q + held) / (2n * held);
      held -= q;
      pool -= cost;
      profits.push(worth - BigInt(sellTax(price, { exempt })) * q - cost);
    }
    return { profits, pool, held };
  }

  // A trade as it went, everything sold at the end. Some moments are shared by several fills.
  function history(random) {
    const whole = (max) => 1 + Math.floor(random() * max);
    const [maxQuantity, maxPrice] = [[50, 200], [30_000, 3_000], [2_000_000_000, 1000], [100, 2_000_000_000]][Math.floor(random() * 4)];
    const fills = [];
    let held = 0;
    let at = NOW - 1_000_000;
    const count = whole(12);
    for (let i = 0; i < count; i += 1) {
      at += Math.floor(random() * 3);
      const sale = held > 0 && random() < 0.5;
      const quantity = sale ? whole(Math.min(held, LEDGER_LIMITS.quantity)) : whole(maxQuantity);
      held += sale ? -quantity : quantity;
      fills.push({ side: sale ? 'sell' : 'buy', quantity, price: whole(maxPrice), at });
    }
    while (held > 0) {
      const quantity = Math.min(held, LEDGER_LIMITS.quantity);
      held -= quantity;
      at += 1;
      fills.push({ side: 'sell', quantity, price: whole(1000), at });
    }
    return fills;
  }

  // Records every fill once; one the ledger refuses for lack of buys is tried again after the others.
  function record(fills, exempt) {
    const nextId = counter('f');
    const waiting = [...fills];
    let ledger = startTrade(emptyLedger(), { ...RUNE, exempt }, { now: NOW, id: 't1' }).ledger;
    while (waiting.length > 0) {
      const fill = waiting.shift();
      try {
        ({ ledger } = addFill(ledger, 't1', fill.side, fill, { now: NOW, id: nextId() }));
      } catch (error) {
        if (error.code !== 'too-many-sold') throw error;
        waiting.push(fill);
      }
    }
    return ledger.trades[0];
  }

  it('adds up to received minus spent, sale by sale as the reference has it', () => {
    const random = seeded(20261225);
    for (let run = 0; run < 2000; run += 1) {
      const fills = history(random);
      const exempt = random() < 0.2;
      const trade = record(fills, exempt);
      const figures = tradeFigures(trade);
      const profits = figures.sales.map(({ profit }) => profit);

      expect(figures).toMatchObject({ held: 0, heldCost: 0, sold: figures.bought });
      expect(profits.reduce((sum, profit) => sum + profit, 0)).toBe(figures.received - figures.spent);
      expect(figures.realized).toBe(figures.received - figures.spent);
      expect(profits.every(Number.isSafeInteger)).toBe(true);
      expect(profits.map(BigInt)).toEqual(reference(fills, exempt).profits);
    }
  });

  it('gives the same figures in whatever order the fills are recorded', () => {
    const random = seeded(7);
    for (let run = 0; run < 1000; run += 1) {
      // One fill a moment here: of two at the same moment the order of recording decides.
      const fills = history(random).map((fill, index) => ({ ...fill, at: NOW - 1000 + index }));
      const shuffled = fills.map((fill) => ({ fill, key: random() })).sort((a, b) => a.key - b.key).map(({ fill }) => fill);
      const plain = (figures) => ({ ...figures, sales: figures.sales.map(({ id, ...sale }) => sale) });
      expect(plain(tradeFigures(record(shuffled, false)))).toEqual(plain(tradeFigures(record(fills, false))));
    }
  });

  it('stays exact for a trade that is as full and as dear as it can be', () => {
    const { worth, fills: most } = LEDGER_LIMITS;
    const steps = Array.from({ length: most - 3 }, () => ['buy', 3, Math.floor(worth / 3)]);
    const { trade } = tradeOf([...steps, ['sell', 100, 7], ['sell', 101, 7]]);
    const fills = [...trade.buys.map((fill) => ({ side: 'buy', ...fill })), ...trade.sells.map((fill) => ({ side: 'sell', ...fill }))];
    const { profits, pool, held } = reference(fills, false);
    const figures = tradeFigures(trade);
    expect(figures.sales.map(({ profit }) => BigInt(profit))).toEqual(profits);
    expect([BigInt(figures.heldCost), BigInt(figures.held)]).toEqual([pool, held]);
  });
});

describe('cleanLedger', () => {
  const { ledger: GOOD } = tradeOf([['buy', 10, 90], ['sell', 4, 100], ['buy', 2, 80, NOW]], { plan: { buy: 90, sell: 100, quantity: 20 } });
  const [TRADE] = GOOD.trades;
  const cleaned = (trade) => cleanLedger({ version: 1, trades: [trade] });

  it('keeps what the ledger itself wrote, unchanged, also after a trip through a file', () => {
    const done = closeTrade(GOOD, 't1', { now: NOW + DAY }).ledger;
    const more = startTrade(done, { itemId: 2, name: 'Cannonball', exempt: true }, { now: NOW, id: 't2' }).ledger;
    const both = closeTrade(more, 't2', { now: NOW }).ledger;
    expect(cleanLedger(JSON.parse(JSON.stringify(both)))).toEqual({ ledger: both, dropped: 0 });
  });

  it('reads anything that is no ledger as an empty one', () => {
    for (const raw of [undefined, null, 7, 'x', [], {}, { trades: null }, { trades: {} }]) {
      expect(cleanLedger(raw)).toEqual({ ledger: emptyLedger(), dropped: 0 });
    }
  });

  it('drops a trade that is not well formed and keeps the others', () => {
    const bad = [
      null, 7, [], {},
      { ...TRADE, id: '' }, { ...TRADE, id: 5 }, { ...TRADE, itemId: 0 }, { ...TRADE, itemId: '561' },
      { ...TRADE, status: 'lost' }, { ...TRADE, createdAt: 'x' }, { ...TRADE, buys: null }, { ...TRADE, sells: {} },
    ];
    expect(cleanLedger({ trades: [...bad, TRADE] })).toEqual({ ledger: GOOD, dropped: bad.length });
  });

  it('drops a fill that is not well formed and keeps the others', () => {
    const [buy] = TRADE.buys;
    const [sale] = TRADE.sells;
    const badBuys = [
      null, 'x', { ...buy, id: '' }, { ...buy, id: 'n1', at: -1 }, { ...buy, id: 'n2', at: '2026' }, { ...buy, id: 'n3', quantity: 0 },
      { ...buy, id: 'n4', quantity: 1.5 }, { ...buy, id: 'n5', price: 0 }, { ...buy, id: 'n6', price: '90' },
      { ...buy, id: 'n7', price: LEDGER_LIMITS.price, quantity: 2 },
    ];
    const badSales = [{ ...sale, id: 'n8', tax: undefined }, { ...sale, id: 'n9', tax: -1 }, { ...sale, id: 'n10', tax: 401 }, { ...sale, id: 'n11', tax: 0.5 }];
    const { ledger, dropped } = cleaned({ ...TRADE, buys: [...badBuys, ...TRADE.buys], sells: [...TRADE.sells, ...badSales] });
    expect(ledger).toEqual(GOOD);
    expect(dropped).toBe(badBuys.length + badSales.length);
  });

  it('keeps the first of two trades, and of two fills of a trade, with the same id', () => {
    const [buy] = TRADE.buys;
    const doubled = { ...TRADE, buys: [...TRADE.buys, { ...buy, quantity: 99 }], sells: [...TRADE.sells, { ...TRADE.sells[0], id: buy.id, quantity: 1 }] };
    expect(cleaned(doubled)).toEqual({ ledger: GOOD, dropped: 2 });
    expect(cleanLedger({ trades: [TRADE, { ...TRADE, name: 'Other' }] })).toEqual({ ledger: GOOD, dropped: 1 });
  });

  it('drops a sale whose items were never bought, so that a trade never holds less than nothing', () => {
    const { ledger, dropped } = cleaned({ ...TRADE, buys: [{ ...TRADE.buys[0], quantity: 3 }] });
    expect(ledger.trades[0].sells).toEqual([]);
    expect(dropped).toBe(1);
  });

  it('keeps a trade whose small print is damaged, without that part', () => {
    const { ledger, dropped } = cleaned({ ...TRADE, name: 5, icon: 5, exempt: 'yes', plan: { buy: 1 }, junk: true });
    expect(ledger.trades[0]).toEqual({ ...TRADE, name: '', icon: null, exempt: false, plan: null });
    expect(dropped).toBe(0);
  });

  it('makes the state fit what was bought, and gives a closed trade a closing time', () => {
    expect(cleaned({ ...TRADE, status: 'done', closedAt: 'x' }).ledger.trades[0]).toMatchObject({ status: 'done', closedAt: NOW });
    expect(cleaned({ ...TRADE, status: 'open', closedAt: 5 }).ledger.trades[0].closedAt).toBeNull();
    expect(cleaned({ ...TRADE, status: 'done', buys: [], sells: [] }).ledger.trades[0].status).toBe('cancelled');
    expect(cleaned({ ...TRADE, status: 'cancelled' }).ledger.trades[0].status).toBe('done');
  });

  it('puts buys before sales of the same moment where the order was lost', () => {
    const bare = (fills) => fills.map(({ seq, ...fill }) => ({ ...fill, at: NOW }));
    const { ledger, dropped } = cleaned({ ...TRADE, buys: bare(TRADE.buys), sells: bare(TRADE.sells) });
    expect(dropped).toBe(0);
    expect(tradeFigures(ledger.trades[0]).sales[0].cost).toBe(Math.round((1060 * 4) / 12));
    const { trade } = addFill(ledger, 't1', 'buy', { quantity: 1, price: 1 }, { now: NOW, id: 'x' });
    expect(trade.buys.at(-1).seq).toBe(1);
  });

  it('keeps more trades than may be added, so that a fold loses nothing', () => {
    const trades = Array.from({ length: LEDGER_LIMITS.trades + 1 }, (_, index) => ({ ...TRADE, id: `n${index}` }));
    expect(cleanLedger({ trades })).toMatchObject({ ledger: { trades: { length: trades.length } }, dropped: 0 });
  });
});

describe('statistics', () => {
  const NOON = new Date(2026, 11, 20, 12, 0, 0).getTime(); // local, as the day of the player is
  const MIDNIGHT = new Date(2026, 11, 20, 0, 0, 0).getTime();
  const CLOSE = 'close';

  // Trades recorded at NOON. Each: { item?, steps: [[side, quantity, price, at?] | CLOSE, ...] }
  function ledgerOf(...trades) {
    let ledger = emptyLedger();
    trades.forEach(({ item, steps }, index) => {
      const id = `t${index + 1}`;
      ({ ledger } = startTrade(ledger, { ...RUNE, ...item }, { now: NOON, id }));
      steps.forEach((step, at) => {
        if (step === CLOSE) ({ ledger } = closeTrade(ledger, id, { now: NOON }));
        else ({ ledger } = addFill(ledger, id, step[0], { quantity: step[1], price: step[2], at: step[3] }, { now: NOON, id: `${id}-${at}` }));
      });
    });
    return ledger;
  }
  const WHIP = { itemId: 4151, name: 'Abyssal whip', icon: 'Abyssal whip.png' };
  const noPrice = () => null;

  it('is all zeroes and unknowns for an empty ledger', () => {
    expect(statistics(emptyLedger(), { now: NOON, sellPriceOf: noPrice })).toEqual({
      realized: { today: 0, week: 0, month: 0, all: 0 }, completed: 0, open: 0, wins: 0, winRate: null, averageProfit: null,
      spentAll: 0, tiedUp: 0, unrealized: 0, unpriced: 0, items: [],
    });
  });

  it('counts the profit of a sale on the day of the sale', () => {
    const start = NOON - 60 * DAY;
    // Bought for 10 each and exempt from tax, so that each sale of one item earns its price less 10.
    const sales = [[1, start], [10, NOON - 30 * DAY], [100, NOON - 7 * DAY], [1000, MIDNIGHT - 1], [10_000, MIDNIGHT], [100_000, NOON]];
    const ledger = ledgerOf({ item: { exempt: true }, steps: [['buy', 6, 10, start], ...sales.map(([profit, at]) => ['sell', 1, 10 + profit, at])] });
    expect(statistics(ledger, { now: NOON, sellPriceOf: noPrice }).realized).toEqual({ today: 110_000, week: 111_100, month: 111_110, all: 111_111 });
  });

  it('counts completed trades, and as won the ones with a profit', () => {
    const ledger = ledgerOf(
      { steps: [['buy', 10, 90], ['sell', 10, 100], CLOSE] }, // 980 - 900 = 80
      { steps: [['buy', 10, 100], ['sell', 10, 102], CLOSE] }, // 1,000 - 1,000 = 0, no profit
      { steps: [['buy', 10, 100], ['sell', 10, 81], CLOSE] }, // 800 - 1,000 = -200
      { steps: [['buy', 1, 5], CLOSE] }, // kept
    );
    expect(statistics(ledger, { now: NOON, sellPriceOf: noPrice })).toMatchObject({
      completed: 4, open: 0, wins: 1, winRate: 0.25, averageProfit: -30, realized: { all: -120 }, tiedUp: 0, unrealized: 0, unpriced: 0,
    });
  });

  it('counts the sale of an open trade as earned, but the trade not as completed', () => {
    const ledger = ledgerOf({ steps: [['buy', 10, 90], ['sell', 4, 100]] });
    expect(statistics(ledger, { now: NOON, sellPriceOf: noPrice })).toMatchObject({
      realized: { today: 32, all: 32 }, completed: 0, open: 1, wins: 0, winRate: null, averageProfit: null, spentAll: 900, tiedUp: 540,
    });
  });

  it('counts a cancelled trade nowhere', () => {
    expect(statistics(ledgerOf({ steps: [CLOSE] }), { now: NOON, sellPriceOf: noPrice })).toEqual(statistics(emptyLedger(), { now: NOON, sellPriceOf: noPrice }));
  });

  it('values what is held at the price it is given for the item, after tax', () => {
    const ledger = ledgerOf(
      { steps: [['buy', 10, 90]] },
      { item: { ...WHIP, exempt: true }, steps: [['buy', 1, 1000]] },
      { item: WHIP, steps: [['buy', 1, 5], CLOSE] },
      { steps: [] },
    );
    const asked = [];
    const sellPriceOf = (itemId, exempt) => {
      asked.push([itemId, exempt]);
      return itemId === 561 ? 100 : 900;
    };
    expect(statistics(ledger, { now: NOON, sellPriceOf })).toMatchObject({ open: 3, spentAll: 1905, tiedUp: 1900, unrealized: 80 - 100, unpriced: 0 });
    expect(asked).toEqual([[561, false], [4151, true]]); // only for what is held
  });

  it('does not know the unrealized result while one holding has no price, and says how many', () => {
    const ledger = ledgerOf({ steps: [['buy', 10, 90]] }, { item: WHIP, steps: [['buy', 1, 1000]] }, { item: WHIP, steps: [['buy', 1, 1000]] });
    const sellPriceOf = (itemId) => (itemId === 561 ? 100 : null);
    expect(statistics(ledger, { now: NOON, sellPriceOf })).toMatchObject({ unrealized: null, unpriced: 2, tiedUp: 2900 });
  });

  it('sums up per item, the one that earned most first', () => {
    const ledger = ledgerOf(
      { steps: [['buy', 10, 90], ['sell', 10, 100], CLOSE] },
      { item: WHIP, steps: [['buy', 2, 1000], ['sell', 1, 2000]] },
      { steps: [['buy', 10, 100], ['sell', 5, 81]] },
      { item: { itemId: 2, name: 'Cannonball' }, steps: [] },
    );
    expect(statistics(ledger, { now: NOON, sellPriceOf: noPrice }).items).toEqual([
      { ...WHIP, trades: 1, completed: 0, wins: 0, bought: 2, sold: 1, held: 1, spent: 2000, realized: 960 },
      { itemId: 561, name: 'Nature rune', icon: 'Nature rune.png', trades: 2, completed: 1, wins: 1, bought: 20, sold: 15, held: 5, spent: 1900, realized: 80 - 100 },
    ]);
  });

  it('answers finite numbers also for sums no whole number can hold exactly', () => {
    const [full] = ledgerOf({ steps: Array.from({ length: 200 }, () => ['buy', 1, LEDGER_LIMITS.price]) }).trades;
    const trades = Array.from({ length: 100 }, (_, index) => ({ ...full, id: `n${index}` }));
    const { spentAll, tiedUp, unrealized } = statistics({ version: 1, trades }, { now: NOON, sellPriceOf: () => LEDGER_LIMITS.price });
    expect([spentAll, tiedUp, unrealized].every(Number.isFinite)).toBe(true);
    expect(spentAll).toBeGreaterThan(Number.MAX_SAFE_INTEGER);
  });
});

describe('limitUsed', () => {
  // One trade per buy: [itemId, quantity, hours after NOW]
  const bought = (...buys) => ({
    version: 1,
    trades: buys.map(([itemId, quantity, hours], index) => ({
      ...tradeOf([], { itemId }).trade, id: `t${index}`, buys: [{ id: `b${index}`, seq: 1, at: NOW + hours * HOUR, quantity, price: 5 }],
    })),
  });
  const at = (hours) => NOW + hours * HOUR;

  it('is nothing without a buy', () => {
    expect(limitUsed(emptyLedger(), 561, NOW)).toEqual({ quantity: 0, resetsAt: null });
    expect(limitUsed(bought([4151, 5, 0]), 561, NOW)).toEqual({ quantity: 0, resetsAt: null });
  });

  it('counts every buy from the first on, over all trades, until 4 hours after the first', () => {
    const ledger = bought([561, 100, 0], [4151, 7, 1], [561, 50, 3.9]);
    expect(limitUsed(ledger, 561, at(3.95))).toEqual({ quantity: 150, resetsAt: at(4) });
    expect(limitUsed(ledger, 561, at(4) - 1)).toEqual({ quantity: 150, resetsAt: at(4) });
    expect(limitUsed(ledger, 561, at(4))).toEqual({ quantity: 0, resetsAt: null });
  });

  it('starts a new window with the first buy after the last one ended', () => {
    // 0 to 4 holds the first two. The buy at 5 starts anew, though it is within 4 hours of the one at 3.
    const first = [[561, 3, 5], [561, 1, 0], [561, 2, 3]];
    expect(limitUsed(bought(...first), 561, at(6))).toEqual({ quantity: 3, resetsAt: at(9) });
    expect(limitUsed(bought(...first, [561, 4, 8.5]), 561, at(8.6))).toEqual({ quantity: 7, resetsAt: at(9) });
    expect(limitUsed(bought([561, 1, 0], [561, 2, 4]), 561, at(4))).toEqual({ quantity: 2, resetsAt: at(8) });
  });

  it('counts finished trades too, and no sales', () => {
    const { ledger } = tradeOf([['buy', 10, 90], ['sell', 10, 100]], { plan: { buy: 90, sell: 100, quantity: 10 } });
    expect(limitUsed(ledger, 561, NOW + HOUR)).toEqual({ quantity: 10, resetsAt: NOW + MINUTE + 4 * HOUR });
  });

  it('counts a buy that is dated after now, by a clock that was wrong, as bought now', () => {
    expect(limitUsed(bought([561, 1, 0], [561, 2, 2]), 561, at(1))).toEqual({ quantity: 3, resetsAt: at(4) });
    expect(limitUsed(bought([561, 2, 2]), 561, at(1))).toEqual({ quantity: 2, resetsAt: at(5) });
    // Further ahead than a window lasts it would hold the limit used up for as long as the clock was wrong.
    expect(limitUsed(bought([561, 1, 0], [561, 2, 30]), 561, at(1))).toEqual({ quantity: 1, resetsAt: at(4) });
  });
});

describe('mergeLedgers', () => {
  const named = (id, fills, name = 'own') => {
    const { trade } = tradeOf(Array.from({ length: fills }, () => ['buy', 1, 1]), { name });
    return { ...trade, id };
  };
  const ledger = (...trades) => ({ version: 1, trades });
  const own = ledger(named('a', 2), named('b', 1), named('c', 1));
  const other = ledger(named('x', 1, 'other'), named('a', 1, 'other'), named('b', 1, 'other'), named('c', 2, 'other'));

  it('takes every trade once: the one with more fills, and its own on a tie', () => {
    const { trades } = mergeLedgers(own, other);
    expect(Object.fromEntries(trades.map(({ id, name }) => [id, name]))).toEqual({ a: 'own', b: 'own', c: 'other', x: 'other' });
    expect(trades).toHaveLength(4);
  });

  it('gives the same when it is done again', () => {
    const once = mergeLedgers(own, other);
    expect(mergeLedgers(once, other)).toBe(once);
    expect(mergeLedgers(once, once)).toBe(once);
  });

  it('is the ledger itself when the other one adds nothing', () => {
    expect(mergeLedgers(own, emptyLedger())).toBe(own);
    expect(mergeLedgers(emptyLedger(), other)).toEqual(other);
  });
});
