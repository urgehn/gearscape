// GE Trading for a character without prices, and what was bought and sold outside the main game on the page of a main. The answers are those
// of the real desk over invented prices.
import { describe, expect, it, vi } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import geTrading from '../../../src/renderer/views/geTrading.js';
import { addFill, emptyLedger, startTrade } from '../../../src/shared/trading/ledger.js';
import { ID, bookOf, buying, holding, playsIn, selling, specs, world } from '../../main/trading/world.js';
import { MINUTE, NOW } from '../../shared/trading/data.js';
import { fakeContext } from './samples.js';

const HOUR = 60 * MINUTE;
const MOVED = NOW - 90 * MINUTE;
const NO_PRICES = [['hardcore', /no prices for Hardcore Worlds yet/], ['unknown', /doesn't know yet where Test Main plays/]];

const textOf = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// The rows of the table under a heading, each as its text.
const rowsUnder = (markup, heading) => {
  const from = markup.indexOf(`>${heading}</h2>`);
  if (from === -1) return null;
  const table = markup.slice(from).match(/<tbody>(.*?)<\/tbody>/s)?.[1] ?? '';
  return [...table.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map(([, row]) => textOf(row));
};
const NONSENSE = /NaN|undefined|null|Infinity/;

// What was seen of an item: 100 bought at 1,000, and sold at `sell` a second later where that is given.
const seen = (...trades) => bookOf(...trades.flatMap(({ at, itemId = 1, sell }, i) => [
  [at, [buying(itemId, 100, 100, 1000, { slot: i % 4 })]],
  ...(sell === undefined ? [] : [[at + 1000, [selling(itemId, 100, 100, sell, { slot: 4 + (i % 4) })]]]),
]));

// The same as it was written down by hand in an earlier version.
function traded(ledger, id, { at, itemId = 1, sell }) {
  const started = startTrade(ledger, { itemId, name: `Item ${itemId}`, icon: null, exempt: false, plan: null }, { now: at, id }).ledger;
  const bought = addFill(started, id, 'buy', { quantity: 100, price: 1000 }, { now: at, id: `${id}b` }).ledger;
  return sell === undefined ? bought : addFill(bought, id, 'sell', { quantity: 100, price: sell }, { now: at + 1, id: `${id}s` }).ledger;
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
      remove: over('remove', ({ accountId, ...asked }) => desk.remove(accountId, asked)),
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
    expect(text()).toContain('PvMCore still sees what you buy and sell, and counts no profit on it here.');
    expect(markup()).not.toMatch(/trading-any|<table/);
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

  it('has what was bought and sold as rows, each with where it was, and no profit', async () => {
    const book = seen({ at: NOW - 2 * HOUR, itemId: 2, sell: 1200 }, { at: NOW - HOUR });
    const { markup, text } = await page({ file, book });
    const where = market === 'hardcore' ? 'Hardcore Worlds' : "PvMCore doesn't know where";
    expect(rowsUnder(markup(), 'Your trades')).toEqual([
      expect.stringMatching(new RegExp(`I1 Item 1 ${where} Bought 100 1,000 gp 100K$`)),
      expect.stringMatching(new RegExp(`I2 Item 2 ${where} Sold 100 1,200 gp 120K$`)),
      expect.stringMatching(new RegExp(`I2 Item 2 ${where} Bought 100 1,000 gp 100K$`)),
    ]);
    expect(text()).not.toMatch(/profit you have made|break-even|if sold now|sells for now|your trades right now|tax/i);
    expect(text()).not.toMatch(NONSENSE);
  });

  it('can have what was written down by hand deleted, after a question', async () => {
    const { act, text, ctx, state } = await page({ file, ledger: holding(1) });
    expect(text()).toContain('You wrote it down');
    await act('trade-delete-ask', { row: 'b1' });
    expect(text()).toContain('Delete all you wrote down in this trade? It cannot be undone.');
    await act('trade-delete', { trade: 't1' });
    expect(state.ledger.trades).toEqual([]);
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="getrade-mine"]');
    expect(text()).toMatch(said);
  });

  it('forgets the item its history was narrowed to, which it has no list for', async () => {
    const { ctx, api, markup } = await page({ file, ledger: holding(1) }, { tradesItem: 1, tradingTab: 'mine' });
    expect(ctx.state.tradesItem).toBeUndefined();
    expect(api.geTrading.trades).toHaveBeenLastCalledWith({ itemId: null, all: false });
    expect(rowsUnder(markup(), 'Your trades')).toHaveLength(1);
  });

  it('says that its trades could not be read, and still why it has no prices', async () => {
    const { ctx } = await page({ file });
    const text = textOf(toString(geTrading.render({ ...ctx.data, trades: null }, ctx.state)));
    expect(text).toMatch(said);
    expect(text).toContain('Your trades could not be read');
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

  it('opens the question where PvMCore is still waiting, and is forgotten with the account', async () => {
    const { act, ctx, markup, api } = await page({ file: playsIn([null]) });
    ctx.data = { ...ctx.data, noPrices: { ...ctx.data.noPrices, ask: 'waiting' } };
    expect(toString(geTrading.render(ctx.data, ctx.state))).toContain('data-action="market-open"');
    await act('market-open');
    expect(ctx.state.marketOpen).toBe(true);
    expect(markup()).toContain('id="market-box"');
    ctx.state.tradesAll = true;
    api.accounts.state = async () => ({ activeId: 'hash:2' });
    await ctx.reload();
    expect([ctx.state.marketOpen, ctx.state.tradesAll]).toEqual([undefined, undefined]);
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
      const has = [ctx.data, ctx.data.trades].map(({ noPrices = null }) => noPrices === null);
      expect(has).toEqual(Array(2).fill(after === 'main'));
      // The page of an item is all about prices.
      expect(ctx.data.picked !== undefined).toBe(after === 'main');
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
  const LOG = 'All purchases and sales';
  const own = { at: MOVED + MINUTE, sell: 1200 };
  const other = { at: MOVED - HOUR, sell: 10_000 };

  it('have a section of their own and are in no sum', async () => {
    const { text, markup } = await page({ file, book: seen(other, own), slots: [] }, { tradingTab: 'mine' });
    const alone = await page({ file, book: seen(own), slots: [] }, { tradingTab: 'mine' });
    const statsOf = (drawn) => [...drawn.matchAll(/<div class="stat-val[^"]*">(.*?)<\/div>/g)].map(([, value]) => value);
    expect(statsOf(markup())).toEqual(statsOf(alone.markup()));
    for (const title of ['Item by item', LOG]) expect(rowsUnder(markup(), title)).toEqual(rowsUnder(alone.markup(), title));
    expect(rowsUnder(markup(), TITLE)).toEqual([
      expect.stringMatching(/Item 1 Hardcore Worlds Sold 100 10,000 gp 1M$/), expect.stringMatching(/Item 1 Hardcore Worlds Bought 100 1,000 gp 100K$/),
    ]);
    expect(text()).toContain("These aren't counted in your profit.");
    expect(alone.text()).not.toContain(TITLE);
    expect(text()).not.toMatch(NONSENSE);
  });

  it('stand there also where there is no other one', async () => {
    const { text, markup } = await page({ file, book: seen({ at: MOVED - HOUR }), slots: [] }, { tradingTab: 'mine' });
    expect(rowsUnder(markup(), TITLE)).toHaveLength(1);
    expect(text()).toContain('No trades yet');
    expect(markup()).toContain('id="trading-any"');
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
      // Written down by hand, a trade has one market: it is asked about once, over all of its rows.
      const ledger = traded(emptyLedger(), 'h', { at: MOVED - HOUR, sell: 10_000 });
      const { act, api, ctx, markup, text } = said(await page({ file: lost, ledger }, { tradingTab: 'mine' }));
      expect(rowsUnder(markup(), TITLE)).toHaveLength(2);
      expect(words(markup())).toEqual([['Main game', 'h', 'main', ID], ['Hardcore Worlds', 'h', 'hardcore', ID]]);
      expect(text()).not.toContain('Since the start');

      await act('market-record', { record: 'h', market: 'main', account: ID });
      expect(api.market.record).toHaveBeenLastCalledWith({ accountId: ID, recordId: 'h', market: 'main' });
      expect(ctx.focus).toHaveBeenLastCalledWith('[id="market-row-h"]');
      expect(rowsUnder(markup(), TITLE)).toBeNull();
      expect(rowsUnder(markup(), LOG)).toHaveLength(2);
      expect(words(markup())).toEqual([['Take it back', 'h', '', ID]]);
      expect(text()).toContain('You said so');
      expect(text()).toMatch(/Since the start \+880K/);

      await act('market-record', { record: 'h', market: '', account: ID });
      expect(api.market.record).toHaveBeenLastCalledWith({ accountId: ID, recordId: 'h', market: null });
      expect(rowsUnder(markup(), TITLE)).toHaveLength(2);
      expect(text()).not.toContain('Since the start');
    });

    it('have none where the character played in one market, and none where the market is known', async () => {
      for (const options of [{ file: playsIn([null]) }, { file }, { file: playsIn(['main']) }]) {
        const { markup } = await page({ ...options, book: seen(other, own) }, { tradingTab: 'mine' });
        expect(words(markup())).toEqual([]);
        expect(markup()).not.toContain('market-row');
      }
    });
  });

  it('are listed to the last fifty, and all of them on demand', async () => {
    const many = [
      ...Array.from({ length: 60 }, (_, i) => ({ at: MOVED - HOUR - (60 - i) * MINUTE, itemId: 1 + (i % 2) })),
      ...Array.from({ length: 55 }, (_, i) => ({ at: MOVED + (2 + i) * MINUTE, itemId: 1 + (i % 2) })),
    ];
    const { act, ctx, text, markup } = await page({ file, book: seen(...many), slots: [] }, { tradingTab: 'mine' });
    expect(rowsUnder(markup(), TITLE)).toHaveLength(50);
    expect(text()).toContain('Showing 50 of 60.');
    expect(text()).toContain('Showing 50 of 55.');
    await act('trades-all', { list: 'elsewhere' });
    expect(rowsUnder(markup(), TITLE)).toHaveLength(60);
    expect(rowsUnder(markup(), LOG)).toHaveLength(55);
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="getrade-mine"]');
    expect([...markup().matchAll(/ id="([^"]*)"/g)].map(([, id]) => id).filter((id, i, all) => all.indexOf(id) !== i)).toEqual([]);
  });
});
