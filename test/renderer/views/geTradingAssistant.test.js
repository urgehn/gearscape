// The GE Trading view around its list: the best trade, one item, the steps of a trade, the recorded trades,
// the alerts and the introduction. The answers are those of the real desk over invented prices.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import geTrading from '../../../src/renderer/views/geTrading.js';
import { ALERT_DEFAULTS, alertOf } from '../../../src/shared/trading/alerts.js';
import { addFill } from '../../../src/shared/trading/ledger.js';
import { ID, holding, specs, world } from '../../main/trading/world.js';
import { MINUTE, NOW, avg, week } from '../../shared/trading/data.js';
import { fakeContext } from './samples.js';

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
      ...Object.fromEntries(['start', 'record', 'takeBack', 'finish', 'reopen', 'remove'].map((name) => [name, changing(name)])),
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
    expect(buttons(markup(), 'trading-start')).toHaveLength(6);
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
      expect(buttons(markup(), 'trading-start')).toHaveLength(2);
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
    expect(aged(23)).toContain('The latest prices are too old to trust. GearScape got them 23 min ago');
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
    expect(textOf(draw({ ...ctx.data, tradesFailed: true }))).toContain('Your recorded trades could not be read');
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

describe('starting a trade', () => {
  it('takes the plan on screen and leads to the page of the trade', async () => {
    const { ctx, act, api, text } = await page();
    const { best } = ctx.data.best;
    await act('trading-start', { item: '1' });
    expect(api.geTrading.start.mock.calls).toEqual([[{ accountId: ID, itemId: 1, plan: { buy: best.buy, sell: best.sell, quantity: best.quantity } }]]);
    expect(ctx.state).toMatchObject({ tradingTab: 'mine', openTrade: 'n1' });
    expect(text()).toContain('Step 1 of 3');
    expect(text()).toContain(`put in a buy offer for ${best.quantity.toLocaleString('en-US')} Item 1 at ${best.buy.toLocaleString('en-US')} gp or less each`);
  });

  it('is offered in every row, by way of a look at that item', async () => {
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

  it('says why an item is no good trade, and still lets the player record one', async () => {
    const thin = { id: 9, name: 'Quiet', low: 1000, high: 1200, limit: 10 };
    const { act, text, markup, ctx, api } = await page({ items: [...specs(1), thin] });
    await act('trading-pick', { item: '9' });
    expect(text()).toMatch(/Not recommended/);
    expect(text()).toContain(ctx.data.picked.verdict.text);
    expect(buttons(markup(), 'trading-start')).toHaveLength(1);
    await act('trading-start', { item: '9' });
    expect(api.geTrading.start.mock.calls[0][0]).toMatchObject({ itemId: 9, plan: null });
    expect(text()).toContain('Step 1 of 3');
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

  it('writes a trade down once, however often the button is clicked', async () => {
    const { act, state, api } = await page();
    await Promise.all([act('trading-start', { item: '1' }), act('trading-start', { item: '1' })]);
    expect(state.ledger.trades).toHaveLength(1);
    await Promise.all([act('trade-record', { side: 'buy' }), act('trade-record', { side: 'buy' })]);
    expect(state.ledger.trades[0].buys).toHaveLength(1);
    // A failure does not leave the buttons dead.
    api.geTrading.record.mockRejectedValueOnce(new Error('gone'));
    await expect(act('trade-record', { side: 'sell' })).rejects.toThrow('gone');
    await act('trade-record', { side: 'sell' });
    expect(state.ledger.trades[0].sells).toHaveLength(1);
  });

  it('takes no second click before the page shows what the first one did', async () => {
    const { act, ctx, state } = await page();
    const { reload } = ctx;
    let drawn;
    const slowly = () => new Promise((resolve) => { drawn = async () => { await reload(); resolve(); }; });
    ctx.reload = vi.fn(slowly);
    const settled = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); await new Promise((resolve) => { setImmediate(resolve); }); };

    const starting = act('trading-start', { item: '1' });
    await settled();
    await act('trading-start', { item: '1' });
    await drawn();
    await starting;
    expect(state.ledger.trades).toHaveLength(1);

    const recording = act('trade-record', { side: 'buy' });
    await settled();
    // Stored, and not on screen yet: the button still says "I bought these".
    expect(state.ledger.trades[0].buys).toHaveLength(1);
    await act('trade-record', { side: 'buy' });
    await drawn();
    await recording;
    expect(state.ledger.trades[0].buys).toHaveLength(1);
    // Once it is there the next one counts.
    ctx.reload = reload;
    await act('trade-record', { side: 'sell' });
    expect(state.ledger.trades[0].sells).toHaveLength(1);
  });

  it('takes the second click of a double click, or a key held down, for nothing: another button may stand there by then', async () => {
    const { act, state, api, ctx } = await page();
    const second = { type: 'click', detail: 2 };
    await act('trading-start', { item: '1' }, { type: 'click', detail: 1 });
    await act('trade-record', { side: 'buy' }, second);
    await act('trade-record', { side: 'buy' }, { type: 'keydown', key: 'Enter', repeat: true });
    expect(state.ledger.trades[0].buys).toEqual([]);
    await act('trade-record', { side: 'buy' }, { type: 'click', detail: 1 });
    for (const [name, dataset] of [['trade-record', { side: 'sell' }], ['trade-finish', {}], ['trade-take-back', { fill: state.ledger.trades[0].buys[0].id }]]) await act(name, dataset, second);
    ctx.state.askDelete = ctx.state.openTrade;
    await act('trade-delete', {}, second);
    expect(state.ledger.trades[0]).toMatchObject({ status: 'open', buys: [expect.anything()], sells: [] });
    expect(api.geTrading.record).toHaveBeenCalledTimes(1);
    // A button pressed with the keyboard sends a click that counts none.
    await act('trade-record', { side: 'sell' }, { type: 'click', detail: 0 });
    expect(state.ledger.trades[0].sells).toHaveLength(1);
  });

  it('says nothing is wrong on the second click of a buy that was typed in and recorded', async () => {
    // An item without a plan: once the buy is written down there is no quantity to suggest.
    const { act, type, state, text } = await page({ items: [...specs(1), { id: 9, name: 'Quiet', low: 1000, high: 1200, limit: 10 }] });
    await act('trading-pick', { item: '9' });
    await act('trading-start', { item: '9' });
    const buy = async () => { await type('trade-buy-quantity', '100'); await type('trade-buy-price', '950'); };
    await buy();
    const click = { type: 'click', detail: 1 };
    await Promise.all([act('trade-record', { side: 'buy' }, click), act('trade-record', { side: 'buy' }, click)]);
    await act('trade-record', { side: 'buy' }, { type: 'click', detail: 2 });
    expect(state.ledger.trades[0].buys).toHaveLength(1);
    expect(text()).not.toContain('Type how many');
  });

  it('takes a click on the page as it is after the change, also while that page is being loaded once more', async () => {
    const { act, ctx, state } = await page();
    const { reload } = ctx;
    let through;
    // The page is drawn, and the reload goes on: something else asked for the data once more.
    ctx.reload = vi.fn(async () => { await reload(); await new Promise((resolve) => { through = resolve; }); });
    const starting = act('trading-start', { item: '1' });
    await vi.waitFor(() => expect(through).toBeDefined());
    ctx.reload = reload;
    await act('trade-record', { side: 'buy' }, { type: 'click', detail: 1 });
    expect(state.ledger.trades[0].buys).toHaveLength(1);
    through();
    await starting;
    await act('trade-record', { side: 'sell' }, { type: 'click', detail: 1 });
    expect(state.ledger.trades[0].sells).toHaveLength(1);
  });

  it('takes no second click on a page that was asked for before the change, however new it is', async () => {
    const { act, ctx, state, api } = await page();
    const click = { type: 'click', detail: 1 };
    for (const [name, dataset, count] of [['trading-start', { item: '1' }, () => state.ledger.trades.length], ['trade-record', { side: 'buy' }, () => state.ledger.trades[0].buys.length]]) {
      // It was on its way when the click came, with the trades as they were, and is drawn before the new one.
      const late = await geTrading.load(api, ctx.state);
      const { reload } = ctx;
      let through;
      ctx.reload = vi.fn(async () => {
        ctx.data = late;
        await new Promise((resolve) => { through = resolve; });
        await reload();
      });
      const first = act(name, dataset, click);
      await vi.waitFor(() => expect(through).toBeDefined());
      const second = act(name, dataset, click);
      await new Promise((resolve) => { setTimeout(resolve, 20); });
      expect(count()).toBe(1);
      through();
      await Promise.all([first, second]);
      ctx.reload = reload;
    }
    await act('trade-record', { side: 'sell' }, click);
    expect(state.ledger.trades[0].sells).toHaveLength(1);
  });

  it('takes a key that is held down once: a button that is pressed with it clicks again and again', async () => {
    const { act, type, state } = await page();
    await act('trading-start', { item: '1' }, { type: 'click', detail: 1, timeStamp: 1000 });
    await type('trade-buy-quantity', '40');
    // The keyboard waits up to a second before it repeats, and then sends one every few hundredths.
    for (const timeStamp of [5000, 6000, 6030, 6060, 7100]) await act('trade-record', { side: 'buy' }, { type: 'click', detail: 0, timeStamp });
    expect(state.ledger.trades[0].buys.map(({ quantity }) => quantity)).toEqual([40]);
    await act('trade-record', { side: 'buy' }, { type: 'click', detail: 0, timeStamp: 9000 });
    expect(state.ledger.trades[0].buys).toHaveLength(2);
  });

  it('shows why it was refused, and loads the view again where the answer is no trade', async () => {
    const { act, api, text } = await page();
    api.geTrading.start.mockResolvedValueOnce({ error: 'full' });
    await act('trading-start', { item: '1' });
    expect(text()).toContain('There is no room for more trades');
    api.geTrading.start.mockResolvedValueOnce(null);
    await act('trading-start', { item: '1' });
    expect(text()).toContain('Best opportunity');
    expect(text()).not.toContain('no room');
  });
});

describe('the steps of a trade', () => {
  const started = async (options) => {
    const made = await page(options);
    await made.act('trading-start', { item: '1' });
    return made;
  };
  // Types into a field and records, as the player does.
  const record = async ({ type, act }, side, quantity, price) => {
    await type(`trade-${side}-quantity`, quantity);
    await type(`trade-${side}-price`, price);
    await act('trade-record', { side });
  };

  it('buy: offers the plan as what was bought, and takes what really was', async () => {
    const made = await started();
    const { ctx, markup, text, api } = made;
    const { plan } = ctx.data.trades.open[0];
    expect(valueOf(markup(), 'trade-buy-quantity')).toBe(String(plan.quantity));
    expect(valueOf(markup(), 'trade-buy-price')).toBe(String(plan.buy));
    expect(inputOf(markup(), 'trade-sell-quantity')).toBe('');

    await record(made, 'buy', '40', '1,000');
    expect(api.geTrading.record.mock.calls).toEqual([[{ accountId: ID, tradeId: 'n1', side: 'buy', quantity: 40, price: 1000 }]]);
    expect(text()).toContain('Break-even price 1,020 gp');
    expect(text()).toContain(`You have 40 of ${plan.quantity.toLocaleString('en-US')}`);
    // The rest of the plan is offered next.
    expect(valueOf(markup(), 'trade-buy-quantity')).toBe(String(plan.quantity - 40));
  });

  it('sell: comes first once the plan is bought, at a price above the break-even price', async () => {
    const made = await started();
    const { ctx, text, markup } = made;
    await made.act('trade-record', { side: 'buy' });
    const [trade] = ctx.data.trades.open;
    expect(text()).toContain('Step 2 of 3');
    expect(valueOf(markup(), 'trade-sell-quantity')).toBe(String(trade.figures.held));
    expect(Number(valueOf(markup(), 'trade-sell-price'))).toBe(trade.now.sell);
    expect(trade.now.sell).toBeGreaterThan(trade.figures.breakEven);
    expect(text()).toContain('If you sell all of it at that price');
  });

  it('sell: warns where the market is below the break-even price', async () => {
    const made = await started();
    await record(made, 'buy', '10', '1500');
    expect(made.text()).toContain('below your break-even price');
    expect(valueOf(made.markup(), 'trade-sell-price')).toBe('1530');
  });

  it('sell: says below which price money is lost, which holds at every price', async () => {
    // 1,049 and 1,050 bring in the same after tax: "above it is a profit" would be false there.
    const made = await started();
    await record(made, 'buy', '10', '1029');
    expect(made.ctx.data.trades.open[0].figures.breakEven).toBe(1049);
    await made.act('trade-record', { side: 'buy' });
    expect(made.text()).toMatch(/Below [\d,]+ gp you lose money/);
    expect(made.text()).not.toMatch(/[Aa]bove .{0,20}profit/);
  });

  it('sell: gives the average cost of what is held, not of all that was bought', async () => {
    const made = await started();
    await record(made, 'buy', '10', '1000');
    await record(made, 'sell', '10', '1100');
    await record(made, 'buy', '10', '1040');
    expect(made.text()).toContain('Average cost 1,040 gp');
    expect(made.text()).toContain('10,400 gp for the 10 you hold');
  });

  it('keep the other field of a side as it was shown once one of them is typed in', async () => {
    const made = await started();
    await made.act('trade-record', { side: 'buy' });
    const shown = valueOf(made.markup(), 'trade-sell-price');
    await made.type('trade-sell-quantity', '10');
    // The market moves while the player types: what they saw is what is written down.
    const prices = made.data.prices.value;
    made.data.prices = { ...made.data.prices, fetchedAt: NOW + 1, value: { ...prices, 1: { ...prices[1], high: 1190 } } };
    await made.ctx.reload();
    expect(made.ctx.data.trades.open[0].now.sell).not.toBe(Number(shown));
    expect(valueOf(made.markup(), 'trade-sell-price')).toBe(shown);
    await made.act('trade-record', { side: 'sell' });
    expect(made.api.geTrading.record.mock.calls.at(-1)[0]).toMatchObject({ side: 'sell', quantity: 10, price: Number(shown) });
  });

  it('follow the trade in a field the player did not type in', async () => {
    const made = await started();
    const { quantity } = made.ctx.data.trades.open[0].plan;
    const sellQuantity = () => valueOf(made.markup(), 'trade-sell-quantity');
    await record(made, 'buy', '40', '1000');
    // Only the price is typed; then the rest is bought.
    await made.type('trade-sell-price', '1190');
    await made.act('trade-record', { side: 'buy' });
    expect(sellQuantity()).toBe(String(quantity));
    expect(valueOf(made.markup(), 'trade-sell-price')).toBe('1190');
    // A buy that is taken back is not there to be sold.
    await made.act('trade-take-back', { fill: made.ctx.data.trades.open[0].buys[0].id });
    expect(sellQuantity()).toBe(String(quantity - 40));
    // And what was typed into the page before it was drawn anew does not stand for the rest of it.
    await made.type('trade-buy-price', '1001');
    await made.act('trade-take-back', { fill: made.ctx.data.trades.open[0].buys[0].id });
    expect(valueOf(made.markup(), 'trade-buy-quantity')).toBe(String(quantity));
    expect(valueOf(made.markup(), 'trade-buy-price')).toBe('1001');
  });

  it('keep what was typed in one trade while another is written down', async () => {
    const made = await started();
    const first = made.ctx.state.openTrade;
    await made.act('trade-record', { side: 'buy' });
    await made.type('trade-sell-quantity', '123');
    await made.type('trade-sell-price', '1177');
    await made.act('trading-start', { item: '2' });
    await record(made, 'buy', '10', '1000');
    await record(made, 'sell', '10', '1100');
    await made.act('trade-open', { trade: first });
    expect(valueOf(made.markup(), 'trade-sell-quantity')).toBe('123');
    expect(valueOf(made.markup(), 'trade-sell-price')).toBe('1177');
    await made.act('trade-record', { side: 'sell' });
    expect(made.api.geTrading.record.mock.calls.at(-1)[0]).toMatchObject({ tradeId: first, side: 'sell', quantity: 123, price: 1177 });
  });

  it('show the price of now again for a trade that is opened anew', async () => {
    const made = await started();
    await made.act('trade-record', { side: 'buy' });
    await made.type('trade-sell-quantity', '10');
    const { openTrade } = made.ctx.state;
    await made.act('trading-tab', { tab: 'find' });
    const prices = made.data.prices.value;
    made.data.prices = { ...made.data.prices, fetchedAt: NOW + 1, value: { ...prices, 1: { ...prices[1], high: 1190 } } };
    await made.act('trade-open', { trade: openTrade });
    expect(valueOf(made.markup(), 'trade-sell-quantity')).toBe('10');
    expect(valueOf(made.markup(), 'trade-sell-price')).toBe(String(made.ctx.data.trades.open[0].now.sell));
  });

  it('say how the amounts are read before they are written down', async () => {
    const made = await started();
    await made.type('trade-buy-quantity', '1.2k');
    await made.type('trade-buy-price', '101.355');
    const read = () => made.ctx.patch.mock.calls.filter(([selector]) => selector === '#trade-buy-read').map(([, markup]) => textOf(toString(markup))).at(-1);
    expect(read()).toBe('1,200 at 101,355 gp each is 121,626,000 gp.');
    await made.ctx.reload();
    expect(made.text()).toContain('1,200 at 101,355 gp each is 121,626,000 gp.');
    await made.type('trade-buy-price', '1,250k');
    expect(read()).toBe('');
  });

  it('result: is there by itself once the plan is bought and sold, in several goes', async () => {
    const made = await started();
    const { ctx, text } = made;
    const { quantity } = ctx.data.trades.open[0].plan;
    await record(made, 'buy', '10', '1000');
    await record(made, 'buy', String(quantity - 10), '1010');
    await record(made, 'sell', '10', '1100');
    expect(text()).toContain('Step 2 of 3');
    await record(made, 'sell', String(quantity - 10), '1100');
    expect(text()).toContain('Step 3 of 3');
    const [trade] = ctx.data.trades.finished;
    const expected = quantity * (1100 - 22) - (10 * 1000 + (quantity - 10) * 1010);
    expect(trade.figures.realized).toBe(expected);
    expect(text()).toContain(`You earned ${expected.toLocaleString('en-US')} gp`);
    await made.act('trade-reopen');
    expect(text()).toContain('Step 2 of 3');
  });

  it('says a loss is a loss', async () => {
    const made = await started();
    await record(made, 'buy', '10', '1000');
    await record(made, 'sell', '10', '900');
    await made.act('trade-finish');
    expect(made.text()).toContain('You lost 1,180 gp');
  });

  it('keeps what is typed until it is recorded, and says what is wrong with it', async () => {
    const made = await started();
    const { ctx, text, markup, api, type, act } = made;
    await type('trade-buy-quantity', '1.2k');
    await type('trade-buy-price', 'cheap');
    await ctx.reload();
    expect(valueOf(markup(), 'trade-buy-price')).toBe('cheap');
    await act('trade-record', { side: 'buy' });
    expect(api.geTrading.record).not.toHaveBeenCalled();
    expect(text()).toContain('Type the price of one');
    await type('trade-buy-price', '1000');
    await act('trade-record', { side: 'buy' });
    expect(api.geTrading.record.mock.calls[0][0]).toMatchObject({ quantity: 1200, price: 1000 });
    expect(text()).not.toContain('Type the price of one');

    await record(made, 'sell', '9999', '1100');
    expect(text()).toContain('You cannot sell more than you have recorded as bought');
  });

  it('takes a record back, one at a time', async () => {
    const made = await started();
    await record(made, 'buy', '10', '1000');
    expect(made.text()).toContain('Bought 10 at 1,000 gp');
    const { id } = made.ctx.data.trades.open[0].buys[0];
    await made.act('trade-take-back', { fill: id });
    expect(made.api.geTrading.takeBack.mock.calls).toEqual([[{ accountId: ID, tradeId: 'n1', fillId: id }]]);
    expect(made.text()).not.toContain('Bought 10 at 1,000 gp');
  });

  it('says that what is left is kept at cost when it is finished early', async () => {
    const made = await started();
    await record(made, 'buy', '10', '1000');
    expect(made.text()).toContain('I kept the rest (10)');
    await made.act('trade-finish');
    expect(made.text()).toContain('You kept 10, which cost 10,000 gp');
    expect(made.text()).not.toContain('You earned');
  });

  it('is only cancelled while nothing is bought', async () => {
    const made = await started();
    expect(made.markup()).toContain('Cancel trade');
    expect(made.markup()).not.toContain('data-action="trade-delete-ask"');
    await made.act('trade-finish');
    expect(made.text()).toContain('Nothing was bought, so this trade is not counted');
    expect(made.markup()).toContain('data-action="trade-delete-ask"');
  });

  it('asks before it deletes, and goes back to the trades', async () => {
    const made = await started();
    await record(made, 'buy', '10', '1000');
    await made.act('trade-delete-ask');
    expect(made.api.geTrading.remove).not.toHaveBeenCalled();
    expect(made.text()).toContain('This cannot be undone');
    await made.act('trade-delete-keep');
    expect(made.text()).not.toContain('This cannot be undone');
    await made.act('trade-delete-ask');
    await made.act('trade-delete');
    expect(made.state.ledger.trades).toEqual([]);
    expect(made.text()).toContain('No trades yet');
  });

  it('works without current prices', async () => {
    const made = await started();
    await record(made, 'buy', '10', '1000');
    Object.assign(made.data, { prices: null, 'prices-5m': null });
    await made.ctx.reload();
    expect(made.text()).toContain('Break-even price 1,020 gp');
    expect(made.text()).toContain('There is no current price for it');
    expect(made.text()).not.toContain('No data yet');
  });
});

describe('my trades', () => {
  const finished = () => {
    const at = NOW - 30 * MINUTE;
    const sold = addFill(holding(1, 100), 't1', 'sell', { quantity: 100, price: 1200 }, { now: at, id: 's1' }).ledger;
    return { ...sold, trades: sold.trades.map((trade) => ({ ...trade, status: 'done', closedAt: at })) };
  };

  it('says how to begin while there are none', async () => {
    const { text, markup } = await page({}, { tradingTab: 'mine' });
    expect(text()).toContain('No trades yet');
    expect(inputOf(markup(), 'trading-any')).not.toBe('');
    expect(text()).not.toMatch(/Win rate/);
  });

  it('keeps what was earned, what is on paper and what is tied up apart', async () => {
    const { text, ctx } = await page({ ledger: holding(1, 100) }, { tradingTab: 'mine' });
    const [trade] = ctx.data.trades.open;
    for (const label of ['Today', 'Last 7 days', 'Last 30 days', 'Since the start', 'Open trades', 'On paper', 'Finished trades', 'Win rate', 'Average per trade', 'Money used in all']) expect(text()).toContain(label);
    expect(text()).toContain('100K tied up');
    expect(text()).toContain('Not earned until it is sold');
    expect(trade.figures.unrealized).toBeGreaterThan(0);
    expect(text()).toContain('Item 1');
  });

  it('does not show a value on paper it does not know as 0', async () => {
    const made = world({ ledger: holding(1) });
    Object.assign(made.data, { prices: null, 'prices-5m': null });
    const ctx = { state: { now: NOW, tradingTab: 'mine' } };
    const data = await geTrading.load(apiOf(made), ctx.state);
    expect(textOf(draw(data, ctx.state))).toMatch(/On paper Unknown/);
  });

  it('lists the finished ones with what each earned, opens one, and shows one item alone', async () => {
    const { text, act, api, type, markup } = await page({ ledger: finished() }, { tradingTab: 'mine' });
    // 100 x (1,200 - 24) - 100,000
    expect(text()).toContain('+17.6K');
    expect(text()).toContain('100%');
    await type('trades-item', '1');
    expect(api.geTrading.trades.mock.calls.at(-1)).toEqual([{ itemId: 1, all: false, tradeId: null }]);
    expect(markup()).toMatch(/<option value="1" selected>/);
    await act('trade-open', { trade: 't1' });
    expect(text()).toContain('You earned 17,600 gp');
    await act('trading-back');
    expect(text()).toContain('Finished trades');
  });

  it('shows the result of a trade whatever item the history was narrowed to', async () => {
    const { act, ctx, text } = await page({ ledger: finished() }, { tradingTab: 'mine', tradesItem: 1 });
    await act('trading-tab', { tab: 'find' });
    await act('trading-start', { item: '2' });
    await act('trade-record', { side: 'buy' });
    await act('trade-record', { side: 'sell' });
    expect(text()).toContain('Step 3 of 3');
    expect(ctx.state.openTrade).toBe('n1');
    expect(text()).toContain('You earned');
    await act('trading-back');
    expect(ctx.data.trades.finished.map(({ id }) => id)).toEqual(['t1']);
  });

  it('shows all of the history again once nothing is left of the item it was narrowed to', async () => {
    const { act, ctx, text, api } = await page({ ledger: finished() }, { tradingTab: 'mine', tradesItem: 1, openTrade: 't1' });
    await act('trade-delete-ask');
    await act('trade-delete');
    expect(ctx.state.tradesItem).toBeUndefined();
    expect(api.geTrading.trades.mock.calls.at(-1)[0]).toMatchObject({ itemId: null });
    expect(text()).toContain('No trades yet');
  });

  it('does not close a trade that was opened while an older answer was on its way', async () => {
    const { ctx, api } = await page({ ledger: finished() }, { tradingTab: 'mine' });
    api.geTrading.trades.mockImplementationOnce(async () => {
      ctx.state.openTrade = 't1';
      return { ...ctx.data.trades, finished: [] };
    });
    await ctx.reload();
    expect(ctx.state.openTrade).toBe('t1');
  });

  it('names the item in the buttons that open a trade, and goes on where "Show all" had stopped', async () => {
    const first = finished();
    const many = { ...first, trades: Array.from({ length: 53 }, (_, i) => ({ ...first.trades[0], id: `t${i}`, closedAt: first.trades[0].closedAt - i })) };
    const { act, ctx, markup } = await page({ ledger: many }, { tradingTab: 'mine' });
    expect(markup()).toContain('aria-label="Look, Item 1"');
    await act('trades-all');
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="trades-rest"]');
    expect(markup()).toMatch(/<tr id="trades-rest" tabindex="-1">.*id="trade-open-t50"/);
    expect(markup().split('id="trades-rest"')).toHaveLength(2);
  });

  it('says so where they cannot be read, and never that there are none', async () => {
    const { ctx, api, text } = await page({}, { tradingTab: 'mine' });
    api.geTrading.trades.mockResolvedValue({ error: 'unavailable' });
    await ctx.reload();
    expect(text()).toContain('Your trades could not be read');
    expect(text()).not.toContain('No trades yet');
  });

  it('goes back to the list for a trade that is not there', async () => {
    const { text, ctx } = await page({ ledger: holding(1) }, { tradingTab: 'mine', openTrade: 'gone' });
    expect(ctx.state.openTrade).toBeUndefined();
    expect(text()).toContain('Open trades');
  });
});

describe('the alerts', () => {
  it('are on at first, falls too, and say when they work', async () => {
    const { text, markup } = await page({}, { tradingTab: 'alerts' });
    expect(text()).toContain('Alerts are on');
    expect(text()).toContain('A fall is not a reason to buy.');
    expect(text()).toContain('Nothing is checked while GearScape is closed');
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
    expect(text()).toContain('None since GearScape was started.');
    desk.noteAlert(ID, alertOf(steady, NOW - 20 * MINUTE));
    desk.noteAlert(ID, alertOf((await desk.view(ID)).best.best, NOW - MINUTE));
    await ctx.reload();
    expect(text().indexOf('Item 1: about')).toBeLessThan(text().indexOf('Item 2 has steadied'));
    expect(buttons(markup(), 'trading-pick')).toHaveLength(2);
    await act('trading-pick', { item: '2' });
    expect(ctx.state.picked).toBe(2);
  });

  it('stand on the page of their item, told apart from the verdict on a flip, and a trade starts from the plan of a possible buy', async () => {
    // As a flip there is nothing in it: its margin is of today.
    const [first, second] = specs(2);
    const { desk, ctx, text, act, state } = await page({ items: [first, { ...second, days: week((i) => (i < 150 ? avg(1005, 1000, 6000, 6000) : avg(1200, 1000, 6000, 6000))) }] });
    desk.noteAlert(ID, alertOf(steady, NOW - MINUTE));
    await act('trading-pick', { item: '2' });
    expect(text()).toContain('Item 2 has steadied after falling 15%');
    expect(text()).toContain('That is another matter than a price that fell.');
    expect(text()).toContain('Not recommended.');
    await act('trading-start', { item: '2' });
    expect(state.ledger.trades[0]).toMatchObject({ itemId: 2, plan: { buy: 1010, sell: 1290, quantity: 300 } });
    expect(ctx.data.trades.open).toHaveLength(1);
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
    expect(markup().match(/<li class="getrade-intro-point">/g)).toHaveLength(7);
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

  it('take a trade from the recommendation to its result, and look at every part', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { ctx, state, api } = await running({ items: specs(4) });
    await geTrading.smoke(() => ctx);
    expect(said.mock.calls).toEqual([]);
    const [trade] = state.ledger.trades;
    expect(trade).toMatchObject({ status: 'done', itemId: 1 });
    expect(trade.buys).toHaveLength(1);
    expect(trade.sells).toHaveLength(1);
    expect(api.geTrading.testAlert).not.toHaveBeenCalled();
    expect(ctx.state.tradingTab).toBe('find');
    said.mockRestore();
  });

  it('report a run that recommends nothing, and a part that does not come up', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { ctx, state } = await running({ items: specs(2), prefs: { budget: 5000 } });
    ctx.data = { ...ctx.data, best: { state: 'none', best: null, alternatives: [], avoid: [], checked: 0, renewing: false, reason: 'Nothing today.' } };
    ctx.reload = vi.fn(async () => {});
    await geTrading.smoke(() => ctx);
    expect(said.mock.calls.map(([text]) => text)).toEqual(['The smoke steps of GE Trading failed: no trade is recommended (none: Nothing today.)']);
    expect(state.ledger.trades).toEqual([]);

    said.mockClear();
    const blind = await running({ items: specs(2) });
    blind.ctx.seen = (selector) => selector !== '#trades-item';
    await geTrading.smoke(() => blind.ctx);
    expect(said.mock.calls.map(([text]) => text)).toEqual(['The smoke steps of GE Trading failed: the history of the trades is not shown']);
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
    await act('trading-start', { item: '1' });
    expect(geTrading.crumb(ctx.data, ctx.state)).toEqual({ label: 'Item 1', back: 'trading-back' });
    expect(geTrading.opened(2)).toMatchObject({ picked: 2, openTrade: undefined, tradingTab: undefined });

    const code = readFileSync('src/renderer/index.js', 'utf8');
    expect(code).toContain("if (reloadsOn(loader.shown().view, 'trading-checked') && !renewal.holds()) loader.reloadSoon();");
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

  it('are chosen by tab, the open trades counted', async () => {
    const { act, markup, text } = await page({ ledger: holding(1) });
    expect(text()).toContain('My trades (1)');
    await act('trading-tab', { tab: 'alerts' });
    expect(text()).toContain('Alerts are on');
    await act('trading-tab', { tab: 'nonsense' });
    expect(text()).toContain('Alerts are on');
    expect(buttons(markup(), 'trading-tab').filter((tag) => tag.includes('aria-pressed="true"'))).toHaveLength(1);
  });

  it('go back to the start from the navigation', async () => {
    const { ctx, act } = await page();
    await act('trading-start', { item: '1' });
    Object.assign(ctx.state, geTrading.home());
    await ctx.reload();
    expect(textOf(ctx.markup)).toContain('Item 2');
    expect(ctx.markup).toContain('id="opps-list"');
  });

  it('are not there for an ironman or a locked app, whatever was open', async () => {
    for (const [refused, text] of [[{ ironman: true }, 'Not available on Ironman accounts'], [{ locked: true }, 'Unlock GE Trading']]) {
      const api = { accounts: { state: async () => ({ activeId: ID }) }, geTrading: { get: async () => refused, trades: vi.fn(), item: vi.fn() } };
      const state = { now: NOW, accountId: ID, tradingTab: 'mine', openTrade: 't1', picked: 4 };
      const markup = draw(await geTrading.load(api, state), state);
      expect(textOf(markup)).toContain(text);
      expect(markup).not.toContain('trading-tab');
      expect(api.geTrading.trades).not.toHaveBeenCalled();
      expect(api.geTrading.item).not.toHaveBeenCalled();
    }
  });

  it('drop what was open for another account', async () => {
    const { ctx, api } = await page({}, { accountId: 'hash:2', openTrade: 't9', picked: 3, tradesItem: 5, fillDrafts: { t9: { buy: { quantity: '5' } } }, tradingTab: 'mine' });
    expect(ctx.state).toMatchObject({ accountId: ID, tradingTab: 'mine' });
    for (const field of ['openTrade', 'picked', 'tradesItem', 'fillDrafts']) expect(ctx.state[field]).toBeUndefined();
    expect(api.geTrading.item).not.toHaveBeenCalled();
  });

  it('escape what the data holds', async () => {
    const nasty = '<img src=x onerror=alert(1)>';
    for (const state of [{}, { picked: 1 }, { tradingTab: 'mine' }]) {
      const { act, markup } = await page({ items: specs(2).map((item) => ({ ...item, name: nasty })) }, state);
      expect(markup()).not.toContain('<img src=x');
      if (state.picked === undefined && state.tradingTab === undefined) await act('trading-start', { item: '1' });
      expect(markup()).not.toContain('<img src=x');
    }
  });
});
