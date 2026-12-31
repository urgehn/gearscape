// The GE Trading view around its list: the best trade, one item, the trades that are made in the game, what was bought and sold,
// the alerts and the introduction. The answers are those of the real desk over invented prices.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import geTrading from '../../../src/renderer/views/geTrading.js';
import { momentWords } from '../../../src/shared/format.js';
import { ALERT_DEFAULTS, alertOf } from '../../../src/shared/trading/alerts.js';
import { ID, bookOf, buying, holding, selling, specs, world } from '../../main/trading/world.js';
import { MINUTE, NOW, avg, week } from '../../shared/trading/data.js';
import { fakeContext } from './samples.js';

const HOUR = 60 * MINUTE;
const draw = (data, state = {}) => toString(geTrading.render(data, { now: NOW, ...state }));
const textOf = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const buttons = (markup, action) => [...markup.matchAll(new RegExp(`<button[^>]*data-action="${action}"[^>]*>`, 'g'))].map(([tag]) => tag);
const inputOf = (markup, id) => markup.match(new RegExp(`<(?:input|select)[^>]*id="${id}"[^>]*>`))?.[0] ?? '';
const valueOf = (markup, id) => inputOf(markup, id).match(/ value="([^"]*)"/)?.[1];

// What window.gearscape gives the page, over a desk: what crosses is a copy.
function apiOf({ desk, state }) {
  const settings = { tradingAlerts: ALERT_DEFAULTS, tradingIntroSeen: false };
  const over = (method) => vi.fn(async (asked) => structuredClone(await method(asked)));
  const changing = (name) => over(({ accountId, ...asked }) => desk[name](accountId, asked));
  return {
    accounts: { state: async () => ({ activeId: ID }) },
    data: { status: async () => [] },
    settings: {
      get: vi.fn(async () => structuredClone(settings)),
      set: vi.fn(async (patch) => {
        Object.assign(settings, patch);
        state.other = { ...state.other, ...patch };
      }),
    },
    geTrading: {
      get: over(() => desk.view(ID)),
      item: over(({ itemId }) => desk.item(ID, itemId)),
      search: over((text) => desk.search(ID, text)),
      trades: over((asked) => desk.trades(ID, asked)),
      remove: changing('remove'),
      testAlert: vi.fn(async () => ({ shown: true })),
    },
  };
}

// The page as the loader keeps it: a reload loads and draws it anew.
async function page(options = {}, state = {}) {
  const made = world(options);
  const api = apiOf(made);
  const ctx = fakeContext(vi, { api, state: { now: made.clock.now, ...state } });
  const show = async () => {
    ctx.state.now = made.clock.now;
    ctx.data = await geTrading.load(api, ctx.state);
    ctx.markup = toString(geTrading.render(ctx.data, ctx.state));
  };
  ctx.reload = vi.fn(show);
  await show();
  return { ...made, ctx, api, act: (name, dataset = {}, event) => geTrading.actions[name](ctx, dataset, event), type: (name, value) => geTrading.inputs[name](ctx, value, {}), text: () => textOf(ctx.markup), markup: () => ctx.markup };
}

describe('the best trade', () => {
  it('leads with what to do, and says what it earns, costs, takes and risks', async () => {
    const { ctx, text, markup } = await page({ items: specs(6) });
    const { best } = ctx.data.best;
    const said = text();
    expect(said).toContain('Best opportunity');
    expect(said).toContain('Item 1');
    expect(said).toContain(`Buy up to ${best.quantity.toLocaleString('en-US')} at ${best.buy.toLocaleString('en-US')} gp or less each`);
    expect(said).toContain(`Sell them at ${best.sell.toLocaleString('en-US')} gp each`);
    for (const label of ['Expected profit', 'Expected per hour', 'If everything fills', 'The most it can bring, not what to expect', 'Money you need', 'Risk', 'Profit on each', 'Time', 'Traded per hour']) expect(said).toContain(label);
    expect(said).toContain(best.timeText);
    expect(said).toMatch(/Buy limit 10,000 every 4 hours/);
    expect(said).toMatch(/Profit confidence (High|Medium)/);
    expect(said).toMatch(/Fill confidence (High|Medium)/);
    for (const line of [...best.why, ...best.risks, ...best.profitConfidence.factors.map((each) => each.text)]) expect(said).toContain(line);
    expect(said).toMatch(/Last bought .* ago, last sold .* ago/);
    expect(said).toContain('not a promise');
    // It stands above the list, and the other good ones under it.
    expect(markup().indexOf('Best opportunity')).toBeLessThan(markup().indexOf('id="opps-list"'));
  });

  // The owner on 2.4.2-beta.18: no "Start trade", nothing to type, no "I bought these".
  it('has nothing to start or to fill in, on any of its pages', async () => {
    const offer = buying(2, 10, 30);
    const { act, markup, text } = await page({ items: specs(4), book: bookOf([NOW - MINUTE, [offer]]), slots: [offer] });
    const pages = [() => {}, () => act('trading-pick', { item: '1' }), () => act('trading-pick', { item: '2' }), () => act('trading-tab', { tab: 'mine' })];
    for (const go of pages) {
      await go();
      expect(text()).not.toMatch(/Start trade|I bought|I sold|Write down|Cancel trade|How many you|Record/i);
      expect(markup()).not.toMatch(/data-action="(?:trading-start|trade-(?:record|finish|reopen|take-back|open))"|id="trade-(?:buy|sell)-/);
    }
  });

  it('tells of every other one all there is to know for putting in the offers', async () => {
    const { ctx, markup } = await page({ items: specs(3) });
    const [trade] = ctx.data.best.alternatives;
    const card = textOf(markup().match(/<article class="card getrade-other">.*?<\/article>/s)[0]);
    const number = (value) => value.toLocaleString('en-US');
    for (const part of [
      'Item 2', `Buy up to ${number(trade.quantity)} at ${number(trade.buy)} gp or less each`, `Sell them at ${number(trade.sell)} gp each`,
      'Expected profit about', 'after tax', 'Per hour about', 'Money tied up', 'Time 3 h to buy, 3 h to sell', 'Buy limit 10,000 every 4 hours', 'Risk Low', trade.riskLevel.why,
    ]) expect(card).toContain(part);
  });

  // The page the player complained of: 3,199 flips, and an empty box since none reached a million.
  describe('and the profit wanted of a trade', () => {
    const sections = (markup) => [...markup.matchAll(/<h2 class="(?:card-title|section-title getrade-heading)"[^>]*>([^<]*)</g)].map(([, title]) => title).filter((title) => title !== 'How GE Trading works');
    const inSection = (markup, title) => [...(markup.split(`>${title}<`)[1] ?? '').split('<h2')[0].matchAll(/<h3 class="getrade-best-name">([^<]*)</g)].map(([, name]) => name);

    it('puts those that reach it under their own heading and shows the rest all the same', async () => {
      const { ctx, markup } = await page({ items: specs(4) });
      const goal = (ctx.data.best.alternatives[0].expectedProfit + ctx.data.best.alternatives[1].expectedProfit) / 2;
      const { markup: drawn, text } = await page({ items: specs(4), prefs: { minTradeProfit: goal } }).then(({ ctx: { markup: made } }) => ({ markup: made, text: textOf(made) }));
      expect(sections(drawn)).toEqual(['Best opportunity', 'Higher profit opportunities', 'Other opportunities', 'All flips']);
      expect(inSection(drawn, 'Higher profit opportunities')).toEqual(['Item 2']);
      expect(inSection(drawn, 'Other opportunities')).toEqual(['Item 3', 'Item 4']);
      expect(text).toMatch(/Expected to bring at least the [\d.]+K gp you want from a trade/);
      expect(markup()).toContain('Best opportunity');
    });

    it('says so where none reaches it, and what the most is, with the best one on top', async () => {
      const { text, markup, ctx } = await page({ items: specs(2), prefs: { minTradeProfit: 100_000_000 } });
      expect(ctx.data.best.best.reaches).toBe(false);
      expect(sections(markup())).toEqual(['Best opportunity', 'Higher profit opportunities', 'Other opportunities', 'All flips']);
      expect(inSection(markup(), 'Higher profit opportunities')).toEqual([]);
      expect(text()).toMatch(/None right now\. No trade that passes the checks is expected to bring the 100M gp you want\. The most is about [\d.]+[KM]? gp, from Item 1\./);
      expect(markup().match(/class="card getrade-(?:best|other)/g)).toHaveLength(2);
    });

    it('does not repeat the best one where it is the only one that reaches it', async () => {
      const { ctx } = await page({ items: specs(2) });
      const { best, alternatives } = ctx.data.best;
      const markup = draw({ ...ctx.data, prefs: { ...ctx.data.prefs, minTradeProfit: 1000 }, best: { ...ctx.data.best, best: { ...best, reaches: true }, alternatives: alternatives.map((trade) => ({ ...trade, reaches: false })) } });
      expect(inSection(markup, 'Higher profit opportunities')).toEqual([]);
      expect(textOf(markup)).toContain('Only the one above right now.');
    });
  });

  it('names the ones to stay away from last, with what they promise on paper and why not', async () => {
    const new_ = { ...specs(4)[3], days: week((i) => (i < 150 ? avg(1005, 1000, 6000, 6000) : avg(1200, 1000, 6000, 6000))) };
    const { ctx, text, markup } = await page({ items: [...specs(3), new_] });
    expect(ctx.data.best.avoid).toMatchObject([{ id: 4 }]);
    const said = text();
    expect(said).toContain('Not recommended');
    expect(said).toMatch(/Item 4 [\d.]+K on paper Its margin is new: for most of the last week there was no profit in it\./);
    expect(markup().indexOf('Not recommended')).toBeGreaterThan(markup().indexOf('Other opportunities'));
    expect(buttons(markup(), 'trading-start').some((tag) => tag.includes('data-item="4"'))).toBe(false);
  });

  it('says how much of the list was looked at, and that the rest follows', async () => {
    const { text, ctx } = await page({ items: specs(50) });
    expect(ctx.data.best.checked).toBe(36);
    expect(text()).toContain('36 of 50 flips checked against their last week so far. The next ones follow every few minutes.');
    expect(textOf(draw({ ...ctx.data, best: { ...ctx.data.best, renewing: true } }))).toContain('Checking the next ones now.');
    const all = await page({ items: specs(5) });
    expect(all.text()).toContain('All 5 flips checked against their last week.');
  });

  it('warns where the latest prices are too old to go by', async () => {
    const { ctx } = await page();
    const aged = (minutes, stale = true) => textOf(draw({ ...ctx.data, prices: { fetchedAt: NOW - minutes * MINUTE, stale } }));
    expect(aged(23)).toContain('The latest prices are too old to trust. PvMCore got them 23 min ago');
    // One that is being fetched anew right now is no reason for a warning.
    for (const fine of [aged(6), aged(4, false)]) expect(fine).not.toContain('too old to trust');
  });

  it('says a thing that speaks against it once', async () => {
    const { ctx, text } = await page({ items: [{ ...specs(1)[0], limit: null }] });
    expect(ctx.data.best.best.risks).toContain('The buy limit is not known.');
    expect(text().split('The buy limit is not known')).toHaveLength(2);
  });

  it('says there is none and why, and crowns nothing', async () => {
    const { ctx, text, markup } = await page({ items: specs(3).map((item) => ({ ...item, high: 1001, low: 1000, avg5m: { ...item.avg5m, avgHighPrice: 1040 }, avg1h: { ...item.avg1h, avgHighPrice: 1040 } })) });
    expect(ctx.data.best.state).toBe('none');
    expect(text()).toContain('No trade passes the checks right now');
    expect(text()).toContain(ctx.data.best.reason);
    expect(buttons(markup(), 'trading-start')).toEqual([]);
    expect(markup()).not.toMatch(/getrade-best-title|is-top/);
  });

  it('says so while it is checking, and is loaded again once it is through', async () => {
    const { text, markup } = await page({ hold: true });
    expect(text()).toContain('Checking the best candidates');
    expect(buttons(markup(), 'trading-start')).toEqual([]);
    expect(geTrading.reloadOn).toContain('trading-checked');
  });

  it('says so where the check could not be done, and keeps quiet while flips are paused', async () => {
    const made = await page();
    expect(draw({ ...made.ctx.data, best: { state: 'unavailable', best: null, alternatives: [], avoid: [], checked: 0, renewing: false, reason: 'No history.' } })).toContain('No history.');
    const paused = draw({ ...made.ctx.data, averages: { fetchedAt: null }, rows: [], best: { state: 'paused', best: null, alternatives: [], avoid: [], checked: 0, renewing: false, reason: null } });
    expect(paused).not.toMatch(/No trade passes|getrade-best-title|Checking the best/);
    expect(paused).toContain('Flips are paused');
  });

  it('says that open trades and buy limits are not counted while the trades cannot be read', async () => {
    const { ctx } = await page();
    expect(textOf(draw({ ...ctx.data, tradesFailed: true }))).toContain('Your trades could not be read');
    expect(textOf(draw(ctx.data))).not.toContain('could not be read');
  });

  it('marks the recommended ones in the list, and no others', async () => {
    const { ctx, markup } = await page({ items: specs(8) });
    const marked = [...markup().matchAll(/<tr class="getrade-row is-top" data-item="(\d+)"/g)].map((match) => Number(match[1]));
    expect(marked).toEqual([ctx.data.best.best, ...ctx.data.best.alternatives].map(({ id }) => id));
  });

  it('gives a recommended item one confidence, whether it is read above or in the list', async () => {
    const { ctx } = await page({ items: specs(20) });
    const { best } = ctx.data.best;
    const badgeOf = (markup, id) => markup.match(new RegExp(`data-item="${id}"><td>.*?</tr>`))[0].match(/<span class="badge badge-(?:green|orange|muted)">(\w+)<\/span><\/td><\/tr>$/)[1];
    for (const level of ['High', 'Medium']) {
      const markup = draw({ ...ctx.data, best: { ...ctx.data.best, best: { ...best, confidence: level.toLowerCase() } } });
      expect(badgeOf(markup, best.id)).toBe(level);
    }
    const other = ctx.data.rows.find(({ id }) => id === 20);
    expect(badgeOf(draw({ ...ctx.data, rows: [{ ...other, confidence: 'low' }] }), 20)).toBe('Low');
  });

  // Otherwise the first of the list reads "Medium" there and "Not recommended" above it.
  it('says in the list too which ones did not pass, and why', async () => {
    const { ctx } = await page({ items: specs(20) });
    const row = ctx.data.rows[0];
    const [none, { best: other }] = [{ state: 'none', reason: 'Nothing.' }, ctx.data.best];
    expect(other.id).toBe(row.id);
    const cell = (best) => draw({ ...ctx.data, best: { ...ctx.data.best, ...none, best: null, alternatives: [], ...best } }).match(new RegExp(`data-item="${row.id}"><td>.*?</tr>`))[0].match(/<td>((?:(?!<td>).)*)<\/td><\/tr>$/)[1];
    expect(cell({ against: { [row.id]: 'Its price is falling.' } })).toBe('<span class="badge badge-muted" title="Its price is falling.">Did not pass</span>');
    expect(cell({ against: {} })).toMatch(/High|Medium/);
  });

  it('says of the list that it is no recommendation, also where none is shown above', async () => {
    const { ctx } = await page();
    for (const best of [ctx.data.best, { state: 'none', best: null, alternatives: [], avoid: [], checked: 0, renewing: false, reason: 'Nothing.' }]) {
      const said = textOf(draw({ ...ctx.data, best }));
      expect(said).toContain('A quick estimate of every item, and no recommendation');
      expect(said).not.toContain('trades above');
    }
  });

  it('is never called certain', async () => {
    const { text } = await page();
    expect(text()).not.toMatch(/guaranteed|risk-free|sure profit|will earn/i);
  });
});

describe('one item', () => {
  it('is a look away in every row', async () => {
    const { act, api, text, markup } = await page({ items: specs(5) });
    expect(buttons(markup(), 'trading-pick').length).toBeGreaterThanOrEqual(5);
    await act('trading-pick', { item: '4' });
    expect(api.geTrading.item.mock.calls).toEqual([[{ itemId: 4 }]]);
    expect(text()).toContain('Item 4');
    expect(text()).toContain('This trade passes every check');
    expect(markup()).not.toContain('id="opps-list"');
    await act('trading-back');
    expect(markup()).toContain('id="opps-list"');
  });

  it('says why an item is no good trade', async () => {
    const thin = { id: 9, name: 'Quiet', low: 1000, high: 1200, limit: 10 };
    const { act, text, ctx } = await page({ items: [...specs(1), thin] });
    await act('trading-pick', { item: '9' });
    expect(text()).toMatch(/Not recommended/);
    expect(text()).toContain(ctx.data.picked.verdict.text);
  });

  it('has what the player bought of it on top', async () => {
    const { act, text } = await page({ book: bookOf([NOW - HOUR, [buying(1, 100)]]), slots: [] });
    await act('trading-pick', { item: '1' });
    expect(text()).toMatch(/Item 1 Step 2 of 3 .* You have 100, paid 1,000 gp each Break-even 1,020 gp each, tax counted in/);
    await act('trading-pick', { item: '2' });
    expect(text()).not.toContain('Step 2 of 3');
  });

  it('does not say that past trades left what these prices alone would lose', async () => {
    const { act, text } = await page({ items: [{ ...specs(1)[0], high: 1010, past: { low: 1000, high: 1010 } }] });
    await act('trading-pick', { item: '1' });
    expect(text()).toMatch(/Expected profit about -/);
    expect(text()).not.toContain('What such trades left on average');
  });

  it('says of a good trade that it brings less than the player wants of one', async () => {
    const { act, text } = await page({ prefs: { minTradeProfit: 100_000_000 } });
    await act('trading-pick', { item: '1' });
    expect(text()).toContain('This trade passes every check. It is expected to bring less than the 100M gp you want from a trade.');
  });

  it('finds any item by name, the last search alone', async () => {
    const { ctx, type, api } = await page({ items: specs(12) }, { tradingTab: 'mine' });
    let slow;
    api.geTrading.search.mockImplementationOnce(() => new Promise((resolve) => { slow = resolve; }));
    const first = type('trading-any', 'it');
    await type('trading-any', 'item 12');
    slow([{ id: 1, name: 'Item 1', icon: null }]);
    await first;
    const patches = ctx.patch.mock.calls.filter(([selector]) => selector === '#trading-found').map(([, markup]) => textOf(toString(markup)));
    expect(patches).toHaveLength(1);
    expect(patches[0]).toContain('Item 12');
  });

});

describe('the trades that are made in the game', () => {
  const cards = (markup) => [...markup.matchAll(/<article class="card getrade-other getrade-deal".*?<\/article>/gs)].map(([card]) => textOf(card).trim());

  it('stand above the next opportunity, with how many are bought and how many are left', async () => {
    const { state, ctx, text, markup } = await page({ items: specs(4) });
    expect(text()).toMatch(/Best opportunity .*Item 1/);
    expect(cards(markup())).toEqual([]);
    state.slots = [buying(1, 0, 179_340, 1000)];
    await ctx.reload();
    expect(cards(markup())).toEqual([expect.stringMatching(/Item 1 Step 1 of 3 Buy Sell Result Buying. 0 of 179,340 bought at 1,000 gp or less, 179,340 left.$/)]);
    expect(text()).toMatch(/Your trades right now .* Next best opportunity .*Item 2/);
    expect(markup().indexOf('Your trades right now')).toBeLessThan(markup().indexOf('Next best opportunity'));

    state.slots = [buying(1, 100_000, 179_340, 1000)];
    state.book = bookOf([NOW, state.slots]);
    await ctx.reload();
    expect(cards(markup())[0]).toMatch(/Buying. 100,000 of 179,340 bought at 1,000 gp or less, 79,340 left. You have 100,000, paid 1,000 gp each/);
    expect(ctx.data.best.best.id).toBe(2);
  });

  it('are followed through the sale to what they earned', async () => {
    const [bought, collected] = [[NOW - HOUR, [buying(1, 100)]], [NOW - 50 * MINUTE, []]];
    const { state, ctx, markup } = await page({ book: bookOf(bought, collected, [NOW - 49 * MINUTE, []]), slots: [] });
    expect(cards(markup())[0]).toMatch(/Step 2 of 3 .* You have 100 to sell. .* Break-even 1,020 gp each, tax counted in Sells for now [\d,]+ gp each \+[\d.]+% If sold now \+/);

    state.slots = [selling(1, 40, 100, 1200, { slot: 1 })];
    state.book = bookOf(bought, collected, [NOW - 49 * MINUTE, []], [NOW - 2 * MINUTE, state.slots]);
    await ctx.reload();
    expect(cards(markup())[0]).toMatch(/Step 2 of 3 .* Selling. 40 of 100 sold at 1,200 gp or more, 60 left. You have 60, .* Profit so far \+7.04K after tax$/);

    state.slots = [selling(1, 100, 100, 1200, { slot: 1 })];
    state.book = bookOf(bought, collected, [NOW - 49 * MINUTE, []], [NOW - 2 * MINUTE, state.slots]);
    await ctx.reload();
    expect(cards(markup())[0]).toMatch(/Step 3 of 3 .* All 100 sold. Profit \+17.6K after tax$/);
  });

  it('say a loss is a loss, and that nobody knows what was earned where the cost was not seen', async () => {
    const at = NOW - HOUR;
    const loss = await page({ book: bookOf([at, [buying(1, 100)]], [at + MINUTE, [selling(1, 100, 100, 900, { slot: 1 })]]), slots: [] });
    expect(cards(loss.markup())[0]).toMatch(/Loss -11.8K after tax$/);
    expect(loss.markup()).toMatch(/getrade-down">.*-11.8K/);
    const unknown = await page({ book: bookOf([at, [selling(1, 100)]]), slots: [] });
    expect(cards(unknown.markup())[0]).toMatch(/Result Cost not known$/);
  });

  it('are six at the most here, and the rest is under My trades', async () => {
    const slots = Array.from({ length: 8 }, (_, i) => buying(i + 1, 1, 5, 1000, { slot: i }));
    const { act, markup, text } = await page({ items: specs(12), book: bookOf([NOW, slots]), slots });
    expect(cards(markup())).toHaveLength(6);
    expect(text()).toContain('And 2 more under My trades.');
    expect(text()).toContain('My trades (8)');
    await act('trading-tab', { tab: 'mine' });
    expect(cards(markup())).toHaveLength(6);
  });
});

describe('my trades', () => {
  const finished = () => bookOf([NOW - HOUR, [buying(1, 100)]], [NOW - 30 * MINUTE, [selling(1, 100, 100, 1200, { slot: 1 })]]);

  it('say that they fill in by themselves while there are none', async () => {
    const { text, markup } = await page({}, { tradingTab: 'mine' });
    expect(text()).toContain('No trades yet');
    expect(text()).toContain('it shows up here by itself');
    expect(inputOf(markup(), 'trading-any')).not.toBe('');
  });

  it('keep what was earned, what is on paper and what is tied up apart', async () => {
    const { text, ctx } = await page({ book: bookOf([NOW - HOUR, [buying(1, 100)]]), slots: [] }, { tradingTab: 'mine' });
    for (const label of ['Today', 'Last 7 days', 'Last 30 days', 'Since the start', 'If you sold it now', 'Not earned until it is sold']) expect(text()).toContain(label);
    expect(text()).toMatch(/Still in items 100K/);
    expect(ctx.data.trades.deals[0].paper).toBeGreaterThan(0);
  });

  it('do not show a value on paper they do not know as 0', async () => {
    const made = world({ book: bookOf([NOW - HOUR, [buying(1, 100)]]) });
    Object.assign(made.data, { prices: null, 'prices-5m': null });
    const ctx = { state: { now: NOW, tradingTab: 'mine' } };
    const data = await geTrading.load(apiOf(made), ctx.state);
    expect(textOf(draw(data, ctx.state))).toMatch(/If you sold it now Unknown/);
  });

  it('have every purchase and sale with the real price, the tax and what it earned, and each item together', async () => {
    const { text, api, type, markup } = await page({ book: finished(), slots: [] }, { tradingTab: 'mine' });
    // 100 x (1,200 - 24) - 100,000
    expect(text()).toMatch(/Today \+17.6K/);
    const rows = (id) => [...markup().match(new RegExp(`id="${id}".*?<tbody>(.*?)</tbody>`, 's'))[1].matchAll(/<tr.*?<\/tr>/gs)].map(([row]) => textOf(row).trim());
    expect(rows('trades-items')).toEqual([expect.stringMatching(/^I1 Item 1 100 100 0 \+17.6K$/)]);
    // On the clock of this computer, whichever that is.
    expect(rows('trades-log')).toEqual([`${momentWords(NOW - 30 * MINUTE)} I1 Item 1 Sold 100 1,200 gp 120K 2.4K +17.6K`, `${momentWords(NOW - HOUR)} I1 Item 1 Bought 100 1,000 gp 100K`]);
    await type('trades-item', '1');
    expect(api.geTrading.trades.mock.calls.at(-1)).toEqual([{ itemId: 1, all: false }]);
    expect(markup()).toMatch(/<option value="1" selected>/);
    await type('trades-item', '');
    expect(api.geTrading.trades.mock.calls.at(-1)).toEqual([{ itemId: null, all: false }]);
  });

  it('say what is still being bought, and how far the price moved on what is left', async () => {
    const slots = [buying(1, 40, 100)];
    const { text } = await page({ book: bookOf([NOW - MINUTE, slots]), slots }, { tradingTab: 'mine' });
    expect(text()).toMatch(/Bought 40 of 100 so far 1,000 gp 40K/);
    expect(text()).toMatch(/Item 1 40 0 40 1,000 gp 1,1\d\d gp \+1\d\.\d%/);
  });

  it('have what was written down by hand before among them, which is deleted after a question alone', async () => {
    const { text, act, ctx, state, markup } = await page({ ledger: holding(1, 100) }, { tradingTab: 'mine' });
    expect(text()).toContain('You wrote it down');
    await act('trade-delete', { trade: 't1' });
    expect(state.ledger.trades).toHaveLength(1);
    await act('trade-delete-ask', { row: 'b1' });
    expect(text()).toContain('Delete all you wrote down in this trade? It cannot be undone.');
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="trade-delete-keep"]');
    await act('trade-delete-keep');
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="trade-delete-b1"]');
    expect(text()).not.toContain('It cannot be undone');
    await act('trade-delete-ask', { row: 'b1' });
    for (const event of [{ type: 'click', detail: 2 }, { repeat: true }]) await act('trade-delete', { trade: 't1' }, event);
    expect(state.ledger.trades).toHaveLength(1);
    await act('trade-delete', { trade: 't1' });
    expect(state.ledger.trades).toEqual([]);
    expect(text()).toContain('No trades yet');
    expect(markup()).not.toContain('getrade-problem');
  });

  it('say why one could not be deleted', async () => {
    const { text, act, trades } = await page({ ledger: holding(1, 100) }, { tradingTab: 'mine' });
    await act('trade-delete-ask', { row: 'b1' });
    trades.change.mockRejectedValueOnce(Object.assign(new Error('refused'), { code: 'newer-file' }));
    await act('trade-delete', { trade: 't1' });
    expect(text()).toContain('These trades were saved by a newer version of PvMCore.');
  });

  it('show all items again once nothing is left of the one they were narrowed to', async () => {
    const { ctx, text, api, state } = await page({ book: finished(), slots: [] }, { tradingTab: 'mine', tradesItem: 1 });
    state.book = bookOf([NOW - HOUR, [buying(2, 5)]]);
    await ctx.reload();
    expect(ctx.state.tradesItem).toBeUndefined();
    expect(api.geTrading.trades.mock.calls.at(-1)[0]).toMatchObject({ itemId: null });
    expect(text()).toContain('Item 2');
  });

  it('show the last fifty, and all of them on demand', async () => {
    const looks = Array.from({ length: 53 }, (_, i) => [NOW - (100 - i) * MINUTE, [buying(1 + (i % 2), 1)]]);
    const { act, ctx, text, markup } = await page({ book: bookOf(...looks) }, { tradingTab: 'mine' });
    expect(text()).toContain('Showing 50 of 53.');
    await act('trades-all', { list: 'log' });
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="trades-rest"]');
    expect(text()).not.toContain('Showing 50');
    expect(markup().match(/<tr id="trade-row-/g)).toHaveLength(53);
  });

  it('say so where they cannot be read, and never that there are none', async () => {
    const { ctx, api, text } = await page({}, { tradingTab: 'mine' });
    api.geTrading.trades.mockResolvedValue({ error: 'unavailable' });
    await ctx.reload();
    expect(text()).toContain('Your trades could not be read');
    expect(text()).not.toContain('No trades yet');
  });
});

describe('the alerts', () => {
  it('are on at first, falls too, and say when they work', async () => {
    const { text, markup } = await page({}, { tradingTab: 'alerts' });
    expect(text()).toContain('Alerts are on');
    expect(text()).toContain('A fall is not a reason to buy.');
    expect(text()).toContain('Nothing is checked while PvMCore is closed');
    expect(inputOf(markup(), 'alert-minutes')).not.toBe('');
  });

  it('are turned off and on with a click, the falls apart, and the limits are stored on Apply', async () => {
    const { act, type, api, text } = await page({}, { tradingTab: 'alerts' });
    await act('alert-toggle');
    expect(api.settings.set.mock.calls).toEqual([[{ tradingAlerts: { ...ALERT_DEFAULTS, enabled: false } }]]);
    expect(text()).toContain('Alerts are off');
    await act('alert-toggle');
    expect(text()).toContain('Alerts are on');
    await act('alert-drops');
    expect(api.settings.set.mock.calls.at(-1)).toEqual([{ tradingAlerts: { ...ALERT_DEFAULTS, drops: false } }]);
    expect(text()).toContain('You do not hear of prices that fell.');
    api.settings.set.mockClear();
    await type('alert-min-profit', '50k');
    await type('alert-min-roi', '2.5');
    await type('alert-min-volume', '100');
    await type('alert-minutes', '60');
    await type('alert-confidence', 'high');
    expect(api.settings.set).not.toHaveBeenCalled();
    await act('alert-apply');
    expect(api.settings.set.mock.calls.at(-1)).toEqual([{ tradingAlerts: { enabled: true, drops: false, minutes: 60, minProfit: 50_000, minRoi: 0.025, minConfidence: 'high', minVolume: 100 } }]);
  });

  it('take the limits that are typed along when they are turned on or off', async () => {
    const { act, type, api, markup } = await page({}, { tradingTab: 'alerts' });
    await type('alert-min-profit', '50k');
    await act('alert-toggle');
    expect(api.settings.set.mock.calls).toEqual([[{ tradingAlerts: { ...ALERT_DEFAULTS, enabled: false, minProfit: 50_000 } }]]);
    expect(valueOf(markup(), 'alert-min-profit')).toBe('50000');
  });

  it('do not promise more of telling once than they can keep', async () => {
    const { text } = await page({}, { tradingTab: 'alerts' });
    expect(text()).toContain('You hear of the same chance once, and again only if it went away and came back after at least 4 hours.');
  });

  it('keep the stored value of a field that holds no number', async () => {
    const { act, type, api } = await page({}, { tradingTab: 'alerts' });
    await type('alert-min-profit', 'lots');
    await act('alert-apply');
    expect(api.settings.set.mock.calls.at(-1)).toEqual([{ tradingAlerts: ALERT_DEFAULTS }]);
  });

  it('can be tried, and say so where Windows shows none', async () => {
    const { act, api, text } = await page({}, { tradingTab: 'alerts' });
    await act('alert-test');
    expect(text()).toContain('Test alert sent');
    api.geTrading.testAlert.mockResolvedValueOnce({ shown: false });
    await act('alert-test');
    expect(text()).toContain('Windows did not show it');
  });
});

describe('the alerts that were sent', () => {
  const steady = { id: 2, kind: 'steady', name: 'Item 2', icon: 'Item 2.png', fall: 0.15, before: 1410, price: 1200, buy: 1010, sell: 1290, netPerUnit: 255, quantity: 300, capital: 303_000, roi: 0.25, potentialProfit: 76_500, expectedProfit: 15_300, volumePerHour: { low: 900, high: 700 }, riskLevel: { level: 'high', why: 'It can fall again.' }, why: ['It fell 15%.'] };

  it('are listed on their tab, the newest first, each a way to its item', async () => {
    const { ctx, desk, text, markup, act } = await page({}, { tradingTab: 'alerts' });
    expect(text()).toContain('None since PvMCore was started.');
    desk.noteAlert(ID, alertOf(steady, NOW - 20 * MINUTE));
    desk.noteAlert(ID, alertOf((await desk.view(ID)).best.best, NOW - MINUTE));
    await ctx.reload();
    expect(text().indexOf('Item 1: about')).toBeLessThan(text().indexOf('Item 2 has steadied'));
    expect(buttons(markup(), 'trading-pick')).toHaveLength(2);
    await act('trading-pick', { item: '2' });
    expect(ctx.state.picked).toBe(2);
  });

  it('stand on the page of their item, told apart from the verdict on a flip', async () => {
    // As a flip there is nothing in it: its margin is of today.
    const [first, second] = specs(2);
    const { desk, text, act } = await page({ items: [first, { ...second, days: week((i) => (i < 150 ? avg(1005, 1000, 6000, 6000) : avg(1200, 1000, 6000, 6000))) }] });
    desk.noteAlert(ID, alertOf(steady, NOW - MINUTE));
    await act('trading-pick', { item: '2' });
    expect(text()).toContain('Item 2 has steadied after falling 15%');
    expect(text()).toContain('That is another matter than a price that fell.');
    expect(text()).toContain('Not recommended.');
  });
});

describe('the warning that a recommended item falls', () => {
  it('stands on the page of its item, and is no way to a trade of its own', async () => {
    const { desk, text, act } = await page({ items: specs(2) });
    desk.noteAlert(ID, alertOf({ id: 2, kind: 'sinking', name: 'Item 2', icon: null, before: 1100, price: 990, fall: 0.1, since: NOW }, NOW - MINUTE));
    await act('trading-pick', { item: '2' });
    expect(text()).toContain('Item 2 is down 10% since it was recommended');
    expect(text()).not.toContain('That is another matter than a price that fell');
  });
});

describe('the introduction', () => {
  it('stands on the first visit, is closed for good, and can be read again', async () => {
    const { act, api, text, markup, ctx } = await page();
    expect(markup().match(/<li class="getrade-intro-point">/g)).toHaveLength(6);
    expect(text()).not.toContain('Sell above it');
    await act('trading-intro-close');
    // The button that was clicked is gone: the keyboard goes on from the one in its place.
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="trading-intro-open"]');
    expect(api.settings.set.mock.calls).toEqual([[{ tradingIntroSeen: true }]]);
    expect(markup()).not.toContain('getrade-intro-point');
    await act('trading-intro-open');
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="trading-intro-close"]');
    expect(text()).toContain('Break-even');
    await act('trading-intro-close');
    expect(markup()).not.toContain('getrade-intro-point');
  });
});

describe('the smoke steps', () => {
  // What the page holds, asked for as the smoke run does: by an id or a class.
  const running = async (options) => {
    const made = await page(options);
    made.ctx.seen = (selector) => (selector.startsWith('#') ? made.markup().includes(`id="${selector.slice(1)}"`) : new RegExp(`class="${selector.slice(1)}[ "]`).test(made.markup()));
    return made;
  };

  it('look at the recommendation and at every part', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { ctx, api } = await running({ items: specs(4), ledger: holding(4) });
    await geTrading.smoke(() => ctx);
    expect(said.mock.calls).toEqual([]);
    expect(api.geTrading.item).toHaveBeenCalledWith({ itemId: 1 });
    expect(api.geTrading.testAlert).not.toHaveBeenCalled();
    expect(ctx.state.tradingTab).toBe('find');
    said.mockRestore();
  });

  it('report a run that recommends nothing, and a part that does not come up', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { ctx } = await running({ items: specs(2), prefs: { budget: 5000 } });
    ctx.data = { ...ctx.data, best: { state: 'none', best: null, alternatives: [], avoid: [], checked: 0, renewing: false, reason: 'Nothing today.' } };
    ctx.reload = vi.fn(async () => {});
    await geTrading.smoke(() => ctx);
    expect(said.mock.calls.map(([text]) => text)).toEqual(['The smoke steps of GE Trading failed: no trade is recommended (none: Nothing today.)']);

    said.mockClear();
    const blind = await running({ items: specs(2) });
    blind.ctx.seen = (selector) => selector !== '#trades-log';
    await geTrading.smoke(() => blind.ctx);
    expect(said.mock.calls.map(([text]) => text)).toEqual(['The smoke steps of GE Trading failed: what was bought and sold is not shown']);
    said.mockRestore();
  });
});

describe('the parts of the page', () => {
  // renderer/index.js runs in the page alone, so its wiring is read off its code.
  it('are loaded again when the check is through, and an alert that is clicked opens its item', async () => {
    const { ctx, act } = await page();
    await act('trading-pick', { item: '2' });
    expect(geTrading.crumb(ctx.data, ctx.state)).toEqual({ label: 'Item 2', back: 'trading-back' });
    await act('trading-back');
    expect(geTrading.crumb(ctx.data, ctx.state)).toBeNull();
    expect(geTrading.opened(2)).toMatchObject({ picked: 2, tradingTab: undefined });

    const code = readFileSync('src/renderer/index.js', 'utf8');
    expect(code).toContain("if (reloadsOn(loader.shown().view, 'trading-checked') && !renewal.holds()) loader.reloadSoon();");
    // And as soon as something is bought or sold in the game.
    expect(geTrading.reloadOn).toContain('trades-seen');
    expect(code).toMatch(/api\.on\('trades-seen', \(\{ accountId, itemIds \}\) => \{\s*if \(accountId !== store\.get\(\)\.account\?\.id\) return;\s*store\.set\(\{ tradeAlerts: alertsLeft\(store\.get\(\)\.tradeAlerts, itemIds\) \}\);\s*if \(reloadsOn\(loader\.shown\(\)\.view, 'trades-seen'\) && !renewal\.holds\(\)\) loader\.reloadSoon\(\);/);
    expect(code).toContain("api.on('trading-open', ({ itemId }) => showAlert(itemId));");
    expect(code).toMatch(/function showAlert\(itemId\) \{\s*store\.set\(\{ tradeAlerts: \[\] \}\);\s*return navigate\('ge-trading', viewById\(VIEWS, 'ge-trading'\)\.opened\(itemId\)\)/);
    // An alert stands in the frame, over whichever page is open, and goes with the account or the market it is for.
    expect(code).toMatch(/setHtml\(page\.banner, \[[^\]]*alertBanner\(state\.tradeAlerts, Date\.now\(\)\)/);
    expect(code).toMatch(/api\.on\('trading-alert', \(payload\) => \{\s*store\.set\(\{ tradeAlerts: alertsAfter\(store\.get\(\)\.tradeAlerts, payload, toldOf\) \}\);/);
    expect(code).toMatch(/if \(event === 'market-changed' \|\| payload\?\.activeId !== toldOf\) store\.set\(\{ tradeAlerts: \[\] \}\);/);
  });

  it('open the alerts for a test alert that is clicked, which is about no item', async () => {
    for (const none of [null, undefined, 0, '2']) {
      const made = await page({}, { tradingTab: 'mine' });
      Object.assign(made.ctx.state, geTrading.opened(none));
      await made.ctx.reload();
      expect(made.api.geTrading.item).not.toHaveBeenCalled();
      expect(made.text()).toContain('Alerts are on');
    }
  });

  it('keep the item of an alert that was clicked before the page had been open at all', async () => {
    const { ctx, text } = await page({}, geTrading.opened(2));
    expect(ctx.state).toMatchObject({ accountId: ID, picked: 2 });
    expect(text()).toContain('This trade passes every check');
  });

  it('are chosen by tab, the trades under way counted', async () => {
    const { act, markup, text } = await page({ slots: [buying(1, 0, 5)] });
    expect(text()).toContain('My trades (1)');
    await act('trading-tab', { tab: 'alerts' });
    expect(text()).toContain('Alerts are on');
    await act('trading-tab', { tab: 'nonsense' });
    expect(text()).toContain('Alerts are on');
    expect(buttons(markup(), 'trading-tab').filter((tag) => tag.includes('aria-pressed="true"'))).toHaveLength(1);
  });

  it('go back to the start from the navigation', async () => {
    const { ctx, act } = await page();
    await act('trading-pick', { item: '1' });
    Object.assign(ctx.state, geTrading.home());
    await ctx.reload();
    expect(textOf(ctx.markup)).toContain('Item 2');
    expect(ctx.markup).toContain('id="opps-list"');
  });

  it('are not there for an ironman or a locked app, whatever was open', async () => {
    for (const [refused, text] of [[{ ironman: true }, 'Not available on Ironman accounts'], [{ locked: true }, 'Unlock GE Trading']]) {
      const api = { accounts: { state: async () => ({ activeId: ID }) }, geTrading: { get: async () => refused, trades: vi.fn(), item: vi.fn() } };
      const state = { now: NOW, accountId: ID, tradingTab: 'mine', picked: 4 };
      const markup = draw(await geTrading.load(api, state), state);
      expect(textOf(markup)).toContain(text);
      expect(markup).not.toContain('trading-tab');
      expect(api.geTrading.trades).not.toHaveBeenCalled();
      expect(api.geTrading.item).not.toHaveBeenCalled();
    }
  });

  it('drop what was open for another account', async () => {
    const { ctx, api } = await page({}, { accountId: 'hash:2', askDelete: 'b9', picked: 3, tradesItem: 5, tradesAll: true, tradingTab: 'mine' });
    expect(ctx.state).toMatchObject({ accountId: ID, tradingTab: 'mine' });
    for (const field of ['askDelete', 'picked', 'tradesItem', 'tradesAll']) expect(ctx.state[field]).toBeUndefined();
    expect(api.geTrading.item).not.toHaveBeenCalled();
  });

  it('escape what the data holds', async () => {
    const nasty = '<img src=x onerror=alert(1)>';
    for (const state of [{}, { picked: 1 }, { tradingTab: 'mine' }]) {
      const { markup } = await page({ items: specs(2).map((item) => ({ ...item, name: nasty })), book: bookOf([NOW - HOUR, [buying(1, 5, 9)]]) }, state);
      expect(markup()).toContain('&lt;img');
      expect(markup()).not.toContain('<img src=x');
    }
  });
});
