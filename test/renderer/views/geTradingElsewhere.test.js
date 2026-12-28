// GE Trading for a character without prices, and the trades outside the main game on the page of a main. The answers are those
// of the real desk over invented prices.
import { describe, expect, it, vi } from 'vitest';
import { amountsOf } from '../../../src/renderer/components/trading/elsewhere.js';
import { toString } from '../../../src/renderer/html.js';
import geTrading from '../../../src/renderer/views/geTrading.js';
import { addFill, closeTrade, emptyLedger, startTrade } from '../../../src/shared/trading/ledger.js';
import { ID, holding, playsIn, specs, world } from '../../main/trading/world.js';
import { MINUTE, NOW } from '../../shared/trading/data.js';
import { fakeContext } from './samples.js';

const HOUR = 60 * MINUTE;
const MOVED = NOW - 90 * MINUTE;
const NO_PRICES = [['hardcore', /no prices for Hardcore Worlds yet/], ['unknown', /doesn't know yet where Test Main plays/]];

const textOf = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const buttons = (markup, action) => [...markup.matchAll(new RegExp(`<button[^>]*data-action="${action}"[^>]*>`, 'g'))].map(([tag]) => tag);
const valueOf = (markup, id) => markup.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))?.[0].match(/ value="([^"]*)"/)?.[1];
// The rows of the table under a heading, each as its text.
const rowsUnder = (markup, heading) => {
  const from = markup.indexOf(`>${heading}</h2>`);
  if (from === -1) return null;
  const table = markup.slice(from).match(/<tbody>(.*?)<\/tbody>/s)?.[1] ?? '';
  return [...table.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map(([, row]) => textOf(row));
};
const NONSENSE = /NaN|undefined|null|Infinity/;

// A trade in an item: 100 bought at 1,000, and sold at `sell` where that is given.
function traded(ledger, id, { at, itemId = 1, sell }) {
  const started = startTrade(ledger, { itemId, name: `Item ${itemId}`, icon: null, exempt: false, plan: null }, { now: at, id }).ledger;
  const bought = addFill(started, id, 'buy', { quantity: 100, price: 1000 }, { now: at, id: `${id}b` }).ledger;
  return sell === undefined ? bought : closeTrade(addFill(bought, id, 'sell', { quantity: 100, price: sell }, { now: at + 1, id: `${id}s` }).ledger, id, { now: at + 2 }).ledger;
}

// The page as the loader keeps it, over a desk. between(name): done after the call of that name has its answer.
async function page(options = {}, state = {}, between = () => {}) {
  const made = world(options);
  made.state.other = { tradingIntroSeen: true };
  const { desk } = made;
  const over = (name, method) => vi.fn(async (asked) => {
    const answer = structuredClone(await method(asked));
    between(name, made);
    return answer;
  });
  const changing = (name) => over(name, ({ accountId, ...asked }) => desk[name](accountId, asked));
  const api = {
    accounts: { state: async () => ({ activeId: ID }) },
    data: { status: async () => [] },
    settings: { get: async () => ({}), set: vi.fn(async () => {}) },
    market: { answer: vi.fn(async ({ market }) => {
      made.play([market]);
      return { ok: true };
    }) },
    geTrading: {
      get: over('get', () => desk.view(ID)),
      item: over('item', ({ itemId }) => desk.item(ID, itemId)),
      search: over('search', (text) => desk.search(ID, text)),
      trades: over('trades', (asked) => desk.trades(ID, asked)),
      ...Object.fromEntries(['start', 'record', 'takeBack', 'finish', 'reopen', 'remove'].map((name) => [name, changing(name)])),
    },
  };
  const ctx = fakeContext(vi, { api, state: { now: made.clock.now, ...state } });
  // As in the window: only what is on the page can have the focus.
  ctx.focus = vi.fn((selector) => ctx.markup.includes(selector.slice(1, -1)));
  const show = async () => {
    ctx.data = await geTrading.load(api, ctx.state);
    ctx.markup = toString(geTrading.render(ctx.data, ctx.state));
  };
  ctx.reload = vi.fn(show);
  await show();
  return { ...made, ctx, api, act: (name, dataset = {}, event) => geTrading.actions[name](ctx, dataset, event), type: (name, value) => geTrading.inputs[name](ctx, value, {}), text: () => textOf(ctx.markup), markup: () => ctx.markup };
}

describe.each(NO_PRICES)('a character without prices (%s)', (market, said) => {
  const file = playsIn([market === 'unknown' ? null : market]);

  it('says why, and has no list, no tabs and no alerts', async () => {
    const { text, markup } = await page({ file });
    expect(text()).toMatch(said);
    expect(markup()).not.toMatch(/getrade-row|opps-list|data-action="trading-tab"|trading-filters|alert-toggle|trading-intro/);
    expect(text()).not.toMatch(/Best trade|flip|Find trades|Prices and item data/i);
    expect(text()).toContain('You can still write down your trades here. GearScape counts no profit on them.');
    expect(markup()).toContain('id="trading-any"');
    expect(geTrading.crumb((await page({ file })).ctx.data, {})).toBeNull();
    expect(text()).not.toMatch(NONSENSE);
  });

  it('is looked at for the reason in a smoke run, and for no list', async () => {
    const failed = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { ctx } = await page({ file });
    for (const sights of [['.market-line'], [], ['.market-line', '.getrade-row']]) {
      ctx.seen = (selector) => sights.includes(selector);
      await geTrading.smoke(() => ctx);
    }
    expect(failed.mock.calls).toEqual([
      ['The smoke steps of GE Trading failed: the page does not say why there are no prices'],
      ['The smoke steps of GE Trading failed: flips are listed without prices'],
    ]);
    failed.mockRestore();
  });

  it('is not sent to the shop where the app is locked', async () => {
    const { text, markup, ctx } = await page({ file, unlocked: false }, { picked: 1 });
    expect(text()).toMatch(said);
    expect(markup()).not.toMatch(/unlock|premium|trading-any|getrade-page/i);
    expect(text()).not.toMatch(/write down|could not be/);
    expect(geTrading.crumb(ctx.data, ctx.state)).toBeNull();
  });

  it('has its trades as rows, each with where it was, what was paid and what came in', async () => {
    const ledger = traded(traded(emptyLedger(), 'open', { at: NOW - HOUR }), 'done', { at: NOW - 2 * HOUR, itemId: 2, sell: 1200 });
    const { markup, text } = await page({ file, ledger });
    const rows = rowsUnder(markup(), 'Your trades');
    const where = market === 'hardcore' ? 'Hardcore Worlds' : "GearScape doesn't know where";
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatch(new RegExp(`^I1 Item 1 ${where} Open 100 for 100,000 gp None yet Go on$`));
    expect(rows[1]).toMatch(new RegExp(`^I2 Item 2 ${where} .* ago 100 for 100,000 gp 100 for 120,000 gp Look$`));
    expect(text()).not.toMatch(/profit you have made|break-even|on paper|win rate|sells for now|return/i);
    expect(text()).not.toMatch(NONSENSE);
  });

  it('writes a trade down from its start to its end, without a price of the main game and without a profit', async () => {
    const { act, type, text, markup, ctx, state } = await page({ file, items: specs(3) });
    const reads = (...parts) => {
      for (const part of parts) expect(text()).toMatch(part);
      expect(text()).not.toMatch(/1,200|1,195|tax off|lose money|profit after|earned|lost/i);
      expect(text()).not.toMatch(NONSENSE);
      expect(text()).toMatch(said);
    };
    await type('trading-any', 'item 2');
    expect(ctx.patch.mock.lastCall[0]).toBe('#trading-found');
    await act('trading-pick', { item: '2' });
    reads(/Item 2/, /Write down a trade in it/);
    expect(markup()).not.toMatch(/getrade-verdict|Not recommended|Buy limit/);
    expect(geTrading.crumb(ctx.data, ctx.state)).toEqual({ label: 'Item 2', back: 'trading-back' });

    await act('trading-start', { item: '2' });
    reads(/Step 1 of 3/, /Buy Item 2 in the game, then write down what you got/);
    expect(geTrading.crumb(ctx.data, ctx.state)).toEqual({ label: 'Item 2', back: 'trading-back' });
    expect([valueOf(markup(), 'trade-buy-quantity'), valueOf(markup(), 'trade-buy-price')]).toEqual(['', '']);
    await type('trade-buy-quantity', '100');
    await type('trade-buy-price', '1000');
    await act('trade-record', { side: 'buy' });

    reads(/Step 2 of 3/, /You have 100/, /Bought 100 at 1,000 gp/);
    expect([valueOf(markup(), 'trade-sell-quantity'), valueOf(markup(), 'trade-sell-price')]).toEqual(['100', '']);
    await type('trade-sell-price', '1500');
    await type('trade-sell-quantity', '60');
    await act('trade-record', { side: 'sell' });
    reads(/Step 2 of 3/, /You have 40/, /Sold 60 at 1,500 gp/);
    expect(textOf(buttons(markup(), 'trade-finish').join(''))).toBe('');
    expect(text()).toContain('I kept the rest (40)');

    await act('trade-finish');
    reads(/Step 3 of 3/, /Bought 100 for 100,000 gp/, /Sold 60 for 90,000 gp before tax/, /You kept 40/);
    await act('trade-reopen');
    reads(/Step 2 of 3/);
    const [sale] = state.ledger.trades[0].sells;
    await act('trade-take-back', { fill: sale.id });
    reads(/You have 100/);
    await act('trade-delete-ask');
    await act('trade-delete');
    expect(state.ledger.trades).toEqual([]);
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="getrade-mine"]');
    expect(markup()).toContain('id="getrade-mine"');
    reads(/You can still write down/);
  });

  it('leads back from a page to its trades, where the keyboard goes on', async () => {
    const { act, ctx, markup } = await page({ file, ledger: holding(1) });
    await act('trade-open', { trade: 't1' });
    expect(markup()).toContain('id="getrade-page"');
    await act('trading-back');
    expect(markup()).not.toContain('id="getrade-page"');
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="getrade-mine"]');
  });

  it('says so where nothing was bought', async () => {
    const { act, text } = await page({ file });
    await act('trading-start', { item: '1' });
    await act('trading-back');
    expect(text()).toContain('Open None yet None yet Write down a buy');
    await act('trade-open', { trade: 'n1' });
    await act('trade-finish');
    expect(text()).toContain('Nothing was bought, so this trade is not counted.');
    await act('trading-back');
    expect(text()).toContain('Cancelled, nothing bought');
  });

  it('says so where nothing was sold', async () => {
    const { act, text } = await page({ file, ledger: holding(1) });
    await act('trade-open', { trade: 't1' });
    await act('trade-finish');
    expect(text()).toContain('Bought 100 for 100,000 gp. You kept 100.');
    await act('trading-back');
    expect(text()).toMatch(/100 for 100,000 gp None Look/);
  });

  it('says what went wrong on each of its pages', async () => {
    const { act, ctx, text, state } = await page({ file, ledger: holding(1) });
    const said = 'The item could not be found.';
    ctx.state.tradeProblem = 'no-item';
    await ctx.reload();
    expect(text()).toContain(said);
    await act('trading-pick', { item: '2' });
    expect(text()).not.toContain(said);
    await act('trading-start', { item: '77' });
    expect(text()).toContain(said);
    expect(text()).toContain('Item 2');
    expect(state.ledger.trades).toHaveLength(1);
    await act('trade-open', { trade: 't1' });
    await act('trade-record', { side: 'sell' });
    expect(text()).toContain('Type the price of one as a whole number of gp, 1 or more.');
  });

  it('forgets the item its history was narrowed to, which it has no list for', async () => {
    const { ctx, api, markup } = await page({ file, ledger: holding(1) }, { tradesItem: 1, tradingTab: 'mine' });
    expect(ctx.state.tradesItem).toBeUndefined();
    expect(api.geTrading.trades).toHaveBeenLastCalledWith({ itemId: null, all: false, tradeId: null });
    expect(rowsUnder(markup(), 'Your trades')).toHaveLength(1);
  });

  it('says that its trades could not be read, and still why it has no prices', async () => {
    const { ctx } = await page({ file });
    const text = textOf(toString(geTrading.render({ ...ctx.data, trades: null }, ctx.state)));
    expect(text).toMatch(said);
    expect(text).toContain('Your trades could not be read');
  });
});

describe('the amounts of a trade without figures', () => {
  const buys = [{ quantity: 60, price: 1000 }, { quantity: 40, price: 900 }];
  const sells = [{ quantity: 70, price: 1500 }];

  it('are added up from what was written down', () => {
    expect(amountsOf({ status: 'open', figures: null, buys, sells })).toEqual({ bought: 100, sold: 70, held: 30, kept: 0, spent: 96_000, received: 105_000 });
    expect(amountsOf({ status: 'done', figures: null, buys, sells })).toEqual({ bought: 100, sold: 70, held: 0, kept: 30, spent: 96_000, received: 105_000 });
  });

  it('are its figures where it has some', () => {
    const figures = { bought: 1 };
    expect(amountsOf({ status: 'open', figures, buys, sells })).toBe(figures);
  });
});

describe('an answer to the question', () => {
  it('brings the prices, and says that it is saved', async () => {
    const { act, api, text, markup, ctx } = await page({ file: playsIn([null]), items: specs(3) });
    await act('market-answer', { market: 'main', when: 'since', account: ID });
    expect(api.market.answer).toHaveBeenCalledWith({ accountId: ID, market: 'main', when: 'since' });
    expect(text()).toContain('Saved. You can change it on the Account page.');
    expect(markup()).toContain('id="opps-list"');
    expect(text()).not.toContain('Where does');
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="market-notice"]');
    // It is said once: the entry of the navigation leads to the page as it is.
    Object.assign(ctx.state, geTrading.home());
    await ctx.reload();
    expect(text()).not.toContain('Saved.');
  });

  it('is said also where the app is locked and the prices are not shown for it', async () => {
    const { act, text } = await page({ file: playsIn([null]), unlocked: false });
    await act('market-answer', { market: 'main', when: 'since', account: ID });
    expect(text()).toContain('Saved. You can change it on the Account page.');
    expect(text()).toMatch(/Unlock|Premium/);
  });

  it('opens the question where GearScape is still waiting, and is forgotten with the account', async () => {
    const { act, ctx, markup, api } = await page({ file: playsIn([null]) });
    ctx.data = { ...ctx.data, noPrices: { ...ctx.data.noPrices, ask: 'waiting' } };
    expect(toString(geTrading.render(ctx.data, ctx.state))).toContain('data-action="market-open"');
    await act('market-open');
    expect(ctx.state.marketOpen).toBe(true);
    expect(markup()).toContain('id="market-box"');
    ctx.state.elsewhereFrom = 50;
    api.accounts.state = async () => ({ activeId: 'hash:2' });
    await ctx.reload();
    expect([ctx.state.marketOpen, ctx.state.elsewhereFrom]).toEqual([undefined, undefined]);
  });
});

describe('a market that changes while the page is asked for', () => {
  it('never shows a part with prices beside one without', async () => {
    const [start, end] = [['main', 'hardcore'], ['hardcore', 'main']];
    for (const [before, after] of [start, end]) {
      let times = 0;
      const { ctx, api, text } = await page({ file: playsIn([before]), ledger: holding(1) }, { tradingTab: 'mine', picked: 1 }, (name, { play }) => {
        if (name === 'get' && (times += 1) === 1) play([after]);
      });
      const has = [ctx.data, ctx.data.trades, ctx.data.picked].map(({ noPrices = null }) => noPrices === null);
      expect(has).toEqual(Array(3).fill(after === 'main'));
      expect(api.geTrading.get).toHaveBeenCalledTimes(2);
      expect(text()).not.toMatch(NONSENSE);
    }
  });

  it('asks once where a part is refused, or could not be read', async () => {
    const shut = await page({ file: playsIn(['hardcore']), unlocked: false });
    expect(shut.api.geTrading.get).toHaveBeenCalledTimes(1);
    const { ctx, api, text } = await page({ file: playsIn(['hardcore']) });
    api.geTrading.trades.mockImplementation(async () => ({ error: 'unavailable' }));
    api.geTrading.get.mockClear();
    await ctx.reload();
    expect(api.geTrading.get).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Your trades could not be read');
  });

  it('asks three times at the most, and is drawn also then', async () => {
    let isMain = true;
    const { api, text } = await page({ file: playsIn(['main']), ledger: holding(1) }, { tradingTab: 'mine', picked: 1 }, (name, { play }) => {
      if (name === 'get') play([(isMain = !isMain) ? 'main' : 'hardcore']);
    });
    expect(api.geTrading.get).toHaveBeenCalledTimes(3);
    expect(text()).not.toMatch(NONSENSE);
  });
});

describe('trades outside the main game on the page of a main', () => {
  const file = playsIn(['hardcore'], ['main', MOVED]);
  const TITLE = 'Trades outside the main game';
  const own = (ledger) => traded(ledger, 'm', { at: MOVED + MINUTE, sell: 1200 });
  const both = () => own(traded(emptyLedger(), 'h', { at: MOVED - HOUR, sell: 10_000 }));

  it('have a section of their own and are in no sum', async () => {
    const { text, markup } = await page({ file, ledger: both() }, { tradingTab: 'mine' });
    const alone = await page({ file, ledger: own(emptyLedger()) }, { tradingTab: 'mine' });
    const statsOf = (drawn) => [...drawn.matchAll(/<div class="stat-val[^"]*">(.*?)<\/div>/g)].map(([, value]) => value);
    expect(statsOf(markup())).toEqual(statsOf(alone.markup()));
    expect([text(), alone.text()].map((said) => said.match(/Since the start \S+ (In the main game|All you have recorded)/)?.[1])).toEqual(['In the main game', 'All you have recorded']);
    expect(rowsUnder(markup(), 'History')).toEqual(rowsUnder(alone.markup(), 'History'));
    expect(rowsUnder(markup(), TITLE)).toEqual([expect.stringMatching(/Item 1 Hardcore Worlds .* 100 for 100,000 gp 100 for 1,000,000 gp Look$/)]);
    expect(text()).toContain("These aren't counted in your profit.");
    expect(alone.text()).not.toContain(TITLE);
    expect(text()).not.toMatch(NONSENSE);
  });

  it('stand there also where there is no other one, and nothing says that there are none', async () => {
    const { text, markup } = await page({ file, ledger: traded(emptyLedger(), 'h', { at: MOVED - HOUR }) }, { tradingTab: 'mine' });
    expect(rowsUnder(markup(), TITLE)).toHaveLength(1);
    expect(text()).toContain('No trades in the main game yet');
    expect(text()).not.toContain('No trades yet');
    expect(markup()).toContain('id="trading-any"');
  });

  it('open on a page that counts nothing on them', async () => {
    const { act, text } = await page({ file, ledger: both() }, { tradingTab: 'mine' });
    await act('trade-open', { trade: 'h' });
    expect(text()).toContain('Hardcore Worlds. GearScape counts no profit on this trade.');
    expect(text()).toContain('Sold 100 for 1,000,000 gp before tax');
    expect(text()).not.toMatch(/you earned|tax paid|return/i);
    await act('trading-back');
    await act('trade-open', { trade: 'm' });
    expect(text()).toMatch(/You earned/);
    expect(text()).not.toContain('counts no profit');
  });

  it('are named for what they are where nobody knows that, or where the main game is not the one of now', async () => {
    const pageOf = async (of, id) => {
      const { act, text } = await page({ file: of, ledger: both() });
      await act('trade-open', { trade: id });
      return text();
    };
    expect(await pageOf(playsIn([null], ['main', MOVED]), 'h')).toContain("GearScape doesn't know where this was, so it counts no profit on it.");
    expect(await pageOf(playsIn(['main'], ['hardcore', NOW - MINUTE]), 'm')).toContain('Main game. Its profit is back once GearScape has prices for this character.');
  });

  describe('of an unknown market', () => {
    const lost = playsIn(['hardcore'], [null, MOVED - 2 * HOUR], ['main', MOVED]);
    const words = (markup) => [...markup.matchAll(/<button [^>]*data-action="market-record"[^>]*>([^<]*)</g)]
      .map(([tag, label]) => [label, tag.match(/data-record="([^"]*)"/)[1], tag.match(/data-market="([^"]*)"/)[1], tag.match(/data-account="([^"]*)"/)?.[1]]);
    // The desk of the real app writes the word down in the market file.
    const said = (made) => {
      made.api.market.record = vi.fn(async ({ recordId, market }) => {
        const { state, gate } = made;
        const { id } = state.file.periods.find((period) => period.market === market) ?? {};
        const about = { side: null, itemId: 1, price: null, total: null, at: null };
        state.file = { ...state.file, records: market === null ? {} : { [recordId]: { period: id, about } } };
        gate.touch();
        return { ok: true };
      });
      return made;
    };

    it('can be said to be of a market, which counts them, and that can be taken back', async () => {
      const made = said(await page({ file: lost, ledger: both() }, { tradingTab: 'mine' }));
      const { act, api, ctx, markup, text } = made;
      expect(rowsUnder(markup(), TITLE)).toEqual([expect.stringMatching(/Item 1 GearScape doesn't know where Main game Hardcore Worlds /)]);
      expect(words(markup())).toEqual([['Main game', 'h', 'main', ID], ['Hardcore Worlds', 'h', 'hardcore', ID]]);
      const alone = text().match(/Since the start (\S+)/)[1];

      await act('market-record', { record: 'h', market: 'main', account: ID });
      expect(api.market.record).toHaveBeenLastCalledWith({ accountId: ID, recordId: 'h', market: 'main' });
      expect(ctx.focus).toHaveBeenLastCalledWith('[id="market-row-h"]');
      expect(rowsUnder(markup(), TITLE)).toBeNull();
      expect(rowsUnder(markup(), 'History')).toHaveLength(2);
      expect(words(markup())).toEqual([['Take it back', 'h', '', ID]]);
      expect(text()).toContain('You said so');
      expect(text().match(/Since the start (\S+)/)[1]).not.toBe(alone);

      await act('market-record', { record: 'h', market: '', account: ID });
      expect(api.market.record).toHaveBeenLastCalledWith({ accountId: ID, recordId: 'h', market: null });
      expect(rowsUnder(markup(), TITLE)).toHaveLength(1);
      expect(text().match(/Since the start (\S+)/)[1]).toBe(alone);
    });

    it('have the same buttons on their own page, and an open one in its list', async () => {
      const ledger = traded(emptyLedger(), 'o', { at: MOVED - HOUR });
      const { act, markup, text } = said(await page({ file: lost, ledger }, { tradingTab: 'mine' }));
      await act('trade-open', { trade: 'o' });
      expect(words(markup()).map(([label]) => label)).toEqual(['Main game', 'Hardcore Worlds']);
      await act('market-record', { record: 'o', market: 'main', account: ID });
      expect(words(markup())).toEqual([['Take it back', 'o', '', ID]]);
      expect(text()).not.toContain('counts no profit');
      await act('trading-back');
      expect(rowsUnder(markup(), 'Open trades')).toEqual([expect.stringMatching(/^I1 Item 1 You said so Take it back 100 /)]);
      expect(words(markup())).toEqual([['Take it back', 'o', '', ID]]);
    });

    it('have none where the character played in one market, and none where the market is known', async () => {
      for (const options of [{ file: playsIn([null]), ledger: both() }, { file, ledger: both() }, { file: playsIn(['main']), ledger: both() }]) {
        const { act, markup } = await page(options, { tradingTab: 'mine' });
        expect(words(markup())).toEqual([]);
        await act('trade-open', { trade: 'h' });
        expect(words(markup())).toEqual([]);
        expect(markup()).not.toContain('market-row');
      }
    });
  });

  it('are listed to the last fifty, and all of them on demand, whatever item the history is narrowed to', async () => {
    let ledger = own(emptyLedger());
    for (let i = 0; i < 60; i += 1) ledger = traded(ledger, `f${i}`, { at: MOVED - HOUR - (60 - i) * MINUTE, itemId: 1 + (i % 2), sell: 1100 });
    for (let i = 0; i < 55; i += 1) ledger = traded(ledger, `g${i}`, { at: MOVED + 2 * MINUTE + i, sell: 1200 });
    const { act, ctx, text, markup } = await page({ file, ledger }, { tradingTab: 'mine', tradesItem: 1 });
    expect(rowsUnder(markup(), TITLE)).toHaveLength(50);
    expect(text()).toContain('Showing the last 50 of 60.');
    await act('trades-all', { list: 'elsewhere' });
    expect(rowsUnder(markup(), TITLE)).toHaveLength(60);
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="trades-rest"]');
    expect(markup().match(/id="trades-rest"/g)).toHaveLength(1);
    expect(markup().slice(0, markup().indexOf('id="trades-rest"')).match(/for 110,000 gp/g)).toHaveLength(50);
    expect([...markup().matchAll(/ id="([^"]*)"/g)].map(([, id]) => id).filter((id, i, all) => all.indexOf(id) !== i)).toEqual([]);

    // The history has a button of its own, which begins there.
    const other = await page({ file, ledger }, { tradingTab: 'mine' });
    await other.act('trades-all');
    expect(other.markup().match(/id="trades-rest"/g)).toHaveLength(1);
    expect(other.markup().indexOf('id="trades-rest"')).toBeLessThan(other.markup().indexOf(TITLE));
  });
});
