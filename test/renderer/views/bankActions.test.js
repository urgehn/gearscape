// What the controls of the Bank view's portfolio do: opening an item and going back, the filters, the records, the marks,
// the prices one after the other, the chart and the limits. Nothing is changed in the view itself: every change goes to the
// main process, and what it refuses is said where it was asked for.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import { foldOpen } from '../../../src/renderer/components/fold.js';
import bank from '../../../src/renderer/views/bank.js';
import { addEntry, removeEntry } from '../../../src/shared/portfolio/book.js';
import { PORTFOLIO_DEFAULTS } from '../../../src/shared/portfolio/settings.js';
import { NOW, fakeContext } from './samples.js';
import { BOOK, CLAWS, M, PICKAXE, RAPIER, RING, TWO_NAMES, WEBWEAVER, ago, gearPage, gearView, noPricesOf, seriesOf, withoutPrices } from './portfolioSamples.js';

const { actions, inputs } = bank;
const ACCOUNT = 'hash:1';
const refuse = (error) => vi.fn(async () => ({ error }));
const accept = () => vi.fn(async () => ({ ok: true }));

// A handler's context over a view, with a bridge whose answers can be given.
function on(data, state = {}, portfolio = {}, more = {}) {
  const api = {
    portfolio: { get: vi.fn(async () => data), item: vi.fn(async () => data?.item ?? null), record: accept(), remove: accept(), count: accept(), mark: accept(), ownSave: accept(), ...portfolio },
    geTrading: { series: vi.fn(async () => seriesOf(29, M, 2 * M)) },
    settings: { get: vi.fn(async () => ({ portfolio: { ...PORTFOLIO_DEFAULTS } })), set: vi.fn(async () => {}) },
    ...more,
  };
  return fakeContext(vi, { api, data, state: { accountId: ACCOUNT, ...state } });
}
const page = (key, state, portfolio, more) => on(gearPage(key), { gear: key, ...state }, portfolio, more);

describe('loading', () => {
  const load = (view, item, state) => {
    const api = { portfolio: { get: vi.fn(async () => view), item: vi.fn(async () => item) } };
    return bank.load(api, state).then((data) => ({ data, api, state }));
  };
  const { item, ...view } = gearPage('dragon claws');

  it('brings the open item with the list', async () => {
    const { data, api } = await load(view, item, { accountId: ACCOUNT, gear: 'dragon claws' });
    expect(api.portfolio.item).toHaveBeenCalledWith({ key: 'dragon claws' });
    expect(data.item).toBe(item);
    expect(data.look).toBe(view.look);
  });

  it('closes an item that is no longer there, and shows none of another account', async () => {
    const gone = await load(view, null, { accountId: ACCOUNT, gear: 'x' });
    expect(gone.data).toBe(view);
    expect(gone.state).not.toHaveProperty('gear');
    expect((await load(view, { ...item, accountId: 'hash:2' }, { accountId: ACCOUNT, gear: 'dragon claws' })).data).toBe(view);
  });

  // The page would else be written anew where the page of the item was scrolled to.
  it('has the list read from its top where an item closed by itself, and only there', async () => {
    const fromTop = async (answer, state) => (await load(view, answer, { accountId: ACCOUNT, ...state })).state.fromTop;
    expect(await fromTop(null, { gear: 'x' })).toBe(true);
    expect(await fromTop(item, { gear: 'dragon claws', accountId: 'hash:2' })).toBe(true);
    expect(await fromTop(item, { gear: 'dragon claws' })).toBeUndefined();
    // The way back goes to the place the item was opened from, and another account's list stays where the list was.
    expect(await fromTop(null, { gear: undefined })).toBeUndefined();
    expect(await fromTop(null, { accountId: 'hash:2' })).toBeUndefined();
  });

  it('has that place taken by renderer/index.js, once', () => {
    const code = readFileSync(new URL('../../../src/renderer/index.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    const show = code.slice(code.indexOf('  show(safe, force) {'), code.indexOf('  showLoading(view) {'));
    const steps = ['if (!force && renewal.defers()) return;', 'if (state.fromTop === true) page.content.scrollTop = 0;', 'delete state.fromTop;', 'writeKeepingPlace(writer, page.content'];
    expect(steps.map((step) => show.indexOf(step)).every((place, i, places) => place > (places[i - 1] ?? 0))).toBe(true);
  });

  it('leaves nothing of one account to the next: no open item, filter or typed price', async () => {
    const typed = { gear: 'dragon claws', gearFilter: 'missing', gearDrafts: { x: {} }, priceDraft: { key: 'x', text: '1' }, priceSkipped: ['x'], gearProblem: { key: 'x' }, filter: 'claws' };
    const { state, api } = await load(view, item, { accountId: 'hash:2', sort: 'name', ...typed });
    expect(state).toEqual({ accountId: ACCOUNT, sort: 'name', fromTop: true });
    expect(api.portfolio.item).not.toHaveBeenCalled();
  });

  it('keeps on the first load what a navigation asked for', async () => {
    expect((await load(view, item, { gear: 'dragon claws' })).data.item).toBe(item);
  });

  it('names the chart of the open item, for whoever opened it to load', async () => {
    const { state } = await load(view, item, { accountId: ACCOUNT, gear: 'dragon claws' });
    expect(state.gearChart).toEqual({ key: 'dragon claws', id: CLAWS, lookback: '6m' });
    const chart = { key: 'dragon claws', id: CLAWS, lookback: '1y', series: null };
    expect((await load(view, item, { accountId: ACCOUNT, gear: 'dragon claws', gearChart: chart })).state.gearChart).toBe(chart);
  });

  it('answers null while no account is active', async () => {
    expect((await load(null, null, { gear: 'x' })).data).toBeNull();
  });
});

describe('opening an item', () => {
  it('shows its page from the top with the focus on its name, and loads its chart', async () => {
    const ctx = on(gearView(), { gearFilter: 'high', filter: 'dragon', sort: 'fall' });
    ctx.navigate = vi.fn(async () => { ctx.state.gearChart = { key: 'dragon claws', id: CLAWS, lookback: '6m' }; });
    await actions['gear-open'](ctx, { key: 'dragon claws', from: 'look' });
    expect(ctx.navigate).toHaveBeenCalledWith('bank');
    expect(ctx.focus).toHaveBeenCalledWith('[id="gear-page"]');
    expect(ctx.api.geTrading.series).toHaveBeenCalledWith({ id: CLAWS, lookback: '6m' });
    expect(ctx.state.gearChart.series.points).toHaveLength(30);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.state).toMatchObject({ gear: 'dragon claws', gearFrom: 'look', gearFilter: 'high', filter: 'dragon', sort: 'fall' });
  });

  it('asks for no chart where there is none', async () => {
    const ctx = on(gearView({ access: 'free' }));
    await actions['gear-open'](ctx, { key: 'dragon claws' });
    expect(ctx.api.geTrading.series).not.toHaveBeenCalled();
  });

  it('goes back to the same list, with the focus on what opened it', async () => {
    const ctx = page('dragon claws', { gearFrom: 'look', gearFilter: 'high', filter: 'dragon' });
    await actions['gear-back'](ctx);
    expect(ctx.state.gear).toBeUndefined();
    expect(ctx.state).toMatchObject({ gearFilter: 'high', filter: 'dragon' });
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.focus.mock.calls).toEqual([['[id="gear-look-dragon-claws"]']]);
  });

  it('goes back to the filter where that is not on the page any more', async () => {
    const ctx = page('dragon claws', { gearFilter: 'idle' });
    ctx.focus = vi.fn(() => false);
    await actions['gear-back'](ctx);
    expect(ctx.focus.mock.calls).toEqual([['[id="gear-dragon-claws"]'], ['[id="gear-filter-idle"]']]);
  });

  it('is closed by the entry of the navigation, which leaves the filter', () => {
    const state = { gear: 'dragon claws', gearFilter: 'high', ...bank.home() };
    expect(state.gear).toBeUndefined();
    expect(state.gearFilter).toBe('high');
  });
});

describe('the filters and the order', () => {
  it('are kept for the session, with the focus on the filter that was chosen', async () => {
    const ctx = on(gearView());
    await actions['gear-filter'](ctx, { filter: 'idle' });
    expect(ctx.state.gearFilter).toBe('idle');
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.focus).toHaveBeenCalledWith('[id="gear-filter-idle"]');
    await actions['gear-filter'](ctx, { filter: 'nonsense' });
    expect(ctx.state.gearFilter).toBe('idle');
  });

  it('take the orders the account has', async () => {
    const ctx = on(gearView({ access: 'ironman' }));
    await actions['bank-sort'](ctx, { sort: 'fall' });
    expect(ctx.state.sort).toBeUndefined();
    await actions['bank-sort'](ctx, { sort: 'name' });
    expect(ctx.state.sort).toBe('name');
  });

  it('leave the search where it was typed', () => {
    const ctx = on(gearView(), { gearFilter: 'high' });
    inputs.filter(ctx, 'claws');
    expect(ctx.reload).not.toHaveBeenCalled();
    const [selector, markup] = ctx.patch.mock.calls[0];
    expect(selector).toBe('#bank-slots');
    expect(toString(markup)).toContain('data-key="dragon claws"');
    expect(toString(markup)).not.toContain('data-key="abyssal whip"');
  });
});

describe('writing down a purchase', () => {
  const typed = { side: 'buy', quantity: '1', price: '48.5m', day: ago(9), undated: false };

  it('hands it over as typed, for the account on screen, and clears the form', async () => {
    const ctx = page('dragon claws', { gearDrafts: { 'dragon claws': typed, other: {} } });
    await actions['gear-record'](ctx, {});
    expect(ctx.api.portfolio.record).toHaveBeenCalledWith({ accountId: ACCOUNT, side: 'buy', itemId: CLAWS, quantity: 1, price: 48_500_000, day: ago(9) });
    expect(ctx.state.gearDrafts).toEqual({ other: {} });
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.focus).toHaveBeenCalledWith('[id="gear-records"]');
  });

  it('takes the day as people write it, and says so where it is none', async () => {
    const saved = async (day) => {
      const ctx = page('dragon claws', { gearDrafts: { 'dragon claws': { ...typed, day } } });
      await actions['gear-record'](ctx, {});
      return ctx;
    };
    expect((await saved('3 Oct')).api.portfolio.record).toHaveBeenCalledWith(expect.objectContaining({ day: '2026-10-03' }));
    const unread = await saved('last week');
    expect(unread.api.portfolio.record).not.toHaveBeenCalled();
    expect(unread.state.gearProblem).toEqual({ key: 'dragon claws', field: 'day', code: 'bad-day' });
    expect(unread.state.gearDrafts['dragon claws'].day).toBe('last week');
    expect(unread.focus).toHaveBeenCalledWith('[data-input="gear-day"]');
    // A day that has not come is refused by the main process, in the same words.
    expect((await saved('1 Jan 2027')).api.portfolio.record).toHaveBeenCalledWith(expect.objectContaining({ day: '2027-01-01' }));
  });

  it('without a day only where that was ticked', async () => {
    const without = page('dragon claws', { gearDrafts: { 'dragon claws': { ...typed, day: '' } } });
    await actions['gear-record'](without, {});
    expect(without.api.portfolio.record).not.toHaveBeenCalled();
    expect(without.state.gearProblem).toEqual({ key: 'dragon claws', field: 'day', code: 'no-day' });
    const forgotten = page('dragon claws', { gearDrafts: { 'dragon claws': { ...typed, undated: true } } });
    await actions['gear-record'](forgotten, {});
    expect(forgotten.api.portfolio.record).toHaveBeenCalledWith(expect.objectContaining({ day: null }));
  });

  it.each([['quantity', 'x', 'bad-quantity'], ['quantity', '0', 'bad-quantity'], ['price', '', 'bad-price'], ['price', '0', 'bad-price']])('with a %s of "%s" is not asked for, and leaves what was typed', async (field, value, code) => {
    const ctx = page('dragon claws', { gearDrafts: { 'dragon claws': { ...typed, [field]: value } } });
    await actions['gear-record'](ctx, {});
    expect(ctx.api.portfolio.record).not.toHaveBeenCalled();
    expect(ctx.state.gearProblem).toEqual({ key: 'dragon claws', field, code });
    expect(ctx.state.gearDrafts['dragon claws'][field]).toBe(value);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.focus).toHaveBeenCalledWith(`[data-input="gear-${field === 'price' ? 'each' : 'quantity'}"]`);
  });

  it.each([['bad-day', 'day'], ['bad-price', 'price'], ['bad-quantity', 'quantity'], ['no-item', 'form'], ['no-data', 'form'], ['full', 'form'], ['newer-file', 'form'], ['not-saved', 'form']])('that is refused with %s says so at the %s, and keeps the form', async (code, field) => {
    const ctx = page('dragon claws', { gearDrafts: { 'dragon claws': typed } }, { record: refuse(code) });
    await actions['gear-record'](ctx, {});
    expect(ctx.state.gearProblem).toEqual({ key: 'dragon claws', field, code });
    expect(ctx.state.gearDrafts['dragon claws']).toEqual(typed);
  });

  it('while another account is open, or an ironman one, changes nothing and says so on the page', async () => {
    for (const [answer, code] of [[null, 'other-account'], [{ ironman: true }, 'ironman']]) {
      const ctx = page('dragon claws', { gearDrafts: { 'dragon claws': typed } }, { record: vi.fn(async () => answer) });
      await actions['gear-record'](ctx, {});
      expect(ctx.state.gearProblem).toEqual({ key: null, field: 'page', code });
      // The page of the other account is loaded first: that takes away what belonged to the one before.
      expect(ctx.reload).toHaveBeenCalledTimes(2);
      expect(toString(bank.render(gearView(), { now: NOW, ...ctx.state, gear: undefined }))).toContain('role="alert"');
    }
  });

  it('is written down once for a double click, a key held down and a click while the first is on its way', async () => {
    let done;
    const record = vi.fn(() => new Promise((resolve) => { done = resolve; }));
    const ctx = page('dragon claws', { gearDrafts: { 'dragon claws': typed } }, { record });
    await actions['gear-record'](ctx, {}, { type: 'click', detail: 2, timeStamp: 1 });
    await actions['gear-record'](ctx, {}, { type: 'keydown', repeat: true });
    expect(record).not.toHaveBeenCalled();
    const first = actions['gear-record'](ctx, {}, { type: 'click', detail: 1, timeStamp: 2 });
    await actions['gear-record'](ctx, {}, { type: 'click', detail: 1, timeStamp: 900 });
    done({ ok: true });
    await first;
    expect(record).toHaveBeenCalledTimes(1);
    expect(ctx.state.changing).toBeUndefined();
  });

  it('keeps each field as it is typed, and reads it back without drawing the form anew', () => {
    const ctx = page('dragon claws');
    inputs['gear-quantity'](ctx, '2');
    inputs['gear-each'](ctx, '40m');
    inputs['gear-day'](ctx, ago(2));
    expect(ctx.state.gearDrafts).toEqual({ 'dragon claws': { quantity: '2', price: '40m', day: ago(2) } });
    expect(ctx.reload).not.toHaveBeenCalled();
    expect(toString(ctx.patch.mock.lastCall[1])).toBe('Bought 2 for 40,000,000 gp each, 80M in all, on 10 Oct 2026');
    expect(ctx.patch.mock.lastCall[0]).toBe('#gear-read');
  });

  it('can be of a sale, and without a day', async () => {
    const ctx = page('dragon claws', { gearProblem: { key: 'dragon claws', field: 'day', code: 'no-day' } });
    await actions['gear-side'](ctx, { side: 'sell' });
    await inputs['gear-undated'](ctx, true);
    expect(ctx.state.gearDrafts['dragon claws']).toEqual({ side: 'sell', undated: true });
    expect(ctx.state.gearProblem).toBeUndefined();
    await actions['gear-side'](ctx, { side: 'steal' });
    expect(ctx.state.gearDrafts['dragon claws'].side).toBe('sell');
  });
});

describe('the records and marks of an item', () => {
  it('are taken away, counted, and marked for the account on screen', async () => {
    const ctx = page('dragon claws');
    const { portfolio } = ctx.api;
    await actions['gear-remove'](ctx, { id: 'e2' });
    expect(portfolio.remove).toHaveBeenCalledWith({ accountId: ACCOUNT, id: 'e2' });
    await actions['gear-count'](ctx, { id: 'o1', counted: 'yes' });
    expect(portfolio.count).toHaveBeenCalledWith({ accountId: ACCOUNT, id: 'o1', counted: 'yes' });
    await actions['gear-mark'](ctx, { cost: 'drop' });
    expect(portfolio.mark).toHaveBeenLastCalledWith({ accountId: ACCOUNT, itemId: CLAWS, cost: 'drop' });
    await actions['gear-mark'](ctx, { cost: '' });
    expect(portfolio.mark).toHaveBeenLastCalledWith({ accountId: ACCOUNT, itemId: CLAWS, cost: null });
    await actions['gear-keep'](ctx, {});
    expect(portfolio.mark).toHaveBeenLastCalledWith({ accountId: ACCOUNT, itemId: CLAWS, keep: true });
  });

  it('leave out a purchase or a sale of what has no page, from the list of all', async () => {
    const ctx = page('dragon claws');
    delete ctx.state.gear;
    await actions['gear-deal-count'](ctx, { id: 'f1', counted: 'no' });
    expect(ctx.api.portfolio.count).toHaveBeenCalledWith({ accountId: ACCOUNT, id: 'f1', counted: 'no' });
  });

  it('say at their own place that they could not be changed', async () => {
    const ctx = page('dragon claws', {}, { remove: refuse('no-entry'), mark: refuse('not-saved') });
    await actions['gear-remove'](ctx, { id: 'e2' });
    expect(ctx.state.gearProblem).toEqual({ key: 'dragon claws', field: 'records', code: 'no-entry' });
    await actions['gear-keep'](ctx, {});
    expect(ctx.state.gearProblem).toEqual({ key: 'dragon claws', field: 'head', code: 'not-saved' });
    const shown = toString(bank.render(ctx.data, ctx.state));
    expect(shown).toContain('It could not be saved on this computer, so nothing was changed. Try again.');
  });
});

describe('saying that RuneLite shows the own save', () => {
  const unsure = () => {
    const view = gearView();
    return { ...view, watch: { ...view.watch, otherSave: TWO_NAMES } };
  };
  const press = async (portfolio, event, dataset = {}) => {
    const ctx = on(unsure(), {}, portfolio);
    await actions['gear-own-save'](ctx, dataset, event);
    return ctx;
  };

  it('is told for the account on screen, and the keyboard goes on right above where the notice was', async () => {
    const ctx = await press();
    expect(ctx.api.portfolio.ownSave.mock.calls).toEqual([[{ accountId: ACCOUNT }]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    // First where a line stands in the place of that one, if any does.
    expect(ctx.focus.mock.calls).toEqual([['[id="own-save"]']]);
    expect(toString(bank.render(ctx.data, { now: NOW }))).toContain('id="own-save"');
    expect(ctx.state.gearProblem).toBeUndefined();
  });

  it('goes on at what stands above once no line does', async () => {
    const ctx = on(unsure());
    ctx.focus = vi.fn((selector) => selector === '[id="gear-figure-idle"]');
    await actions['gear-own-save'](ctx, {});
    expect(ctx.focus.mock.calls.at(-1)).toEqual(['[id="gear-figure-idle"]']);
    expect(toString(bank.render(gearView(), { now: NOW }))).toContain('id="gear-figure-idle"');
  });

  it('is taken back by the button of that line, and by nothing else', async () => {
    expect((await press({}, undefined, { own: 'no' })).api.portfolio.ownSave.mock.calls).toEqual([[{ accountId: ACCOUNT, isOwn: false }]]);
    for (const own of ['yes', '']) expect((await press({}, undefined, { own })).api.portfolio.ownSave.mock.calls).toEqual([[{ accountId: ACCOUNT }]]);
  });

  it('says beside the button when that cannot be done now, and on the page when another account is open', async () => {
    const refused = await press({ ownSave: refuse('not-now') });
    expect(refused.state.gearProblem).toEqual({ key: null, field: 'save', code: 'not-now' });
    expect(toString(bank.render(unsure(), { now: NOW, ...refused.state }))).toContain('That can&#39;t be changed right now.');
    const elsewhere = await press({ ownSave: vi.fn(async () => null) });
    expect(elsewhere.state.gearProblem).toEqual({ key: null, field: 'page', code: 'other-account' });
  });

  it('leaves the keyboard at the name of the item where it was told on the page of one', async () => {
    const ctx = on(unsure(), { gear: 'dragon claws' });
    ctx.focus = vi.fn((selector) => selector === '[id="gear-page"]');
    await actions['gear-own-save'](ctx, {});
    expect(ctx.focus).toHaveLastReturnedWith(true);
  });

  it('is told once for a double click', async () => {
    expect((await press({}, { type: 'click', detail: 2, timeStamp: 1 })).api.portfolio.ownSave).not.toHaveBeenCalled();
  });
});

describe('adding prices one after the other', () => {
  const missing = (state, portfolio) => on(gearView(), { gearFilter: 'missing', ...state }, portfolio);

  it('writes down a purchase of all copies without a day, and goes on to the next', async () => {
    const ctx = missing({ priceDraft: { key: 'webweaver bow', text: '28.4m' } });
    await actions['gear-price-save'](ctx, { key: 'webweaver bow' });
    expect(ctx.api.portfolio.record).toHaveBeenCalledWith({ accountId: ACCOUNT, side: 'buy', itemId: WEBWEAVER, quantity: 1, price: 28_400_000, day: null });
    expect(ctx.state.priceDraft).toBeUndefined();
    expect(ctx.focus).toHaveBeenCalledWith('[data-input="gear-price"]');
  });

  it('keeps an amount that cannot be read, or that was refused', async () => {
    const unread = missing({ priceDraft: { key: 'webweaver bow', text: 'lots' } });
    await actions['gear-price-save'](unread, { key: 'webweaver bow' });
    expect(unread.api.portfolio.record).not.toHaveBeenCalled();
    expect(unread.state).toMatchObject({ priceDraft: { text: 'lots' }, gearProblem: { key: 'webweaver bow', field: 'missing', code: 'bad-price' } });
    const refused = missing({ priceDraft: { key: 'webweaver bow', text: '28m' } }, { record: refuse('no-data') });
    await actions['gear-price-save'](refused, { key: 'webweaver bow' });
    expect(refused.state).toMatchObject({ priceDraft: { text: '28m' }, gearProblem: { key: 'webweaver bow', field: 'missing', code: 'no-data' } });
  });

  it('marks what was not bought, and skips to the next', async () => {
    const ctx = missing();
    await actions['gear-price-mark'](ctx, { key: 'dragon pickaxe', cost: 'forgotten' });
    expect(ctx.api.portfolio.mark).toHaveBeenCalledWith({ accountId: ACCOUNT, itemId: PICKAXE, cost: 'forgotten' });
    await actions['gear-price-skip'](ctx, { key: 'webweaver bow' });
    await actions['gear-price-skip'](ctx, { key: 'dragon pickaxe' });
    await actions['gear-price-skip'](ctx, { key: 'webweaver bow' });
    expect(ctx.state.priceSkipped).toEqual(['dragon pickaxe', 'webweaver bow']);
  });

  it('puts the focus on the filter when the last one is done', async () => {
    const ctx = missing({ priceDraft: { key: 'webweaver bow', text: '28m' } });
    ctx.focus = vi.fn((selector) => selector !== '[data-input="gear-price"]');
    await actions['gear-price-save'](ctx, { key: 'webweaver bow' });
    expect(ctx.focus).toHaveBeenLastCalledWith('[id="gear-filter-missing"]');
  });

  it('keeps what is typed with the item it is typed for', () => {
    const ctx = missing();
    inputs['gear-price'](ctx, '30m', { dataset: { key: 'webweaver bow' } });
    expect(ctx.state.priceDraft).toEqual({ key: 'webweaver bow', text: '30m' });
    expect(ctx.patch.mock.calls[0][0]).toBe('#gear-price-read');
    expect(toString(ctx.patch.mock.calls[0][1])).toBe('30,000,000 gp');
  });
});

describe('the chart', () => {
  it('of another period is shown as loading, then drawn', async () => {
    const ctx = page('ghrazi rapier');
    await actions['gear-range'](ctx, { lookback: '1y' });
    expect(ctx.api.geTrading.series).toHaveBeenCalledWith({ id: RAPIER, lookback: '1y' });
    expect(ctx.patch.mock.calls.map(([selector]) => selector)).toEqual(['#gear-chart', '#gear-chart-body']);
    expect(ctx.focus).toHaveBeenCalledWith('[id="gear-range-1y"]');
    expect(ctx.state.gearChart).toMatchObject({ key: 'ghrazi rapier', lookback: '1y', series: { lookback: '30d' } });
  });

  it('that comes in late is dropped', async () => {
    let late;
    const ctx = page('ghrazi rapier', {}, {}, { geTrading: { series: vi.fn(() => new Promise((resolve) => { late = resolve; })) } });
    const first = actions['gear-range'](ctx, { lookback: '6m' });
    ctx.state.gearChart = { key: 'ghrazi rapier', id: RAPIER, lookback: '1y' };
    late(seriesOf(29, M, M));
    await first;
    expect(ctx.state.gearChart).not.toHaveProperty('series');
  });

  it('that cannot be had says so', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = page('ghrazi rapier', {}, {}, { geTrading: { series: vi.fn(async () => { throw new Error('offline'); }) } });
    await actions['gear-range'](ctx, { lookback: '30d' });
    expect(ctx.state.gearChart.series).toBeNull();
    expect(toString(ctx.patch.mock.lastCall[1])).toContain('load the chart');
    error.mockRestore();
  });
});

describe('the limits', () => {
  it('are opened from the filters and brought into sight from the last to the first, where the keyboard goes on', async () => {
    const ctx = on(gearView());
    await actions['gear-limits'](ctx, {});
    expect(foldOpen(ctx.state, 'gearLimits')).toBe(true);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.focus.mock.calls).toEqual([['[id="gear-limits-apply"]'], ['[id="gear-watch"]']]);
    // Open already, they stay open.
    await actions['gear-limits'](ctx, {});
    expect(foldOpen(ctx.state, 'gearLimits')).toBe(true);
  });

  it('are stored as one bundle when applied, and what cannot be read stays with its reason', async () => {
    const ctx = on(gearView());
    inputs['gear-min-value'](ctx, '2.5m');
    inputs['gear-move-share'](ctx, 'much');
    expect(ctx.api.settings.set).not.toHaveBeenCalled();
    await actions['gear-limits-apply'](ctx, {});
    expect(ctx.api.settings.set).toHaveBeenCalledWith({ portfolio: { ...PORTFOLIO_DEFAULTS, minValue: 2_500_000 } });
    expect(ctx.state.limitDraft).toEqual({ moveShare: 'much' });
    expect(ctx.state.limitProblems).toEqual(['moveShare']);
  });

  it.each([['15', 0.15], ['7,5 %', 0.075]])('take "%s" as a percentage', async (text, share) => {
    const ctx = on(gearView());
    inputs['gear-move-share'](ctx, text);
    await actions['gear-limits-apply'](ctx, {});
    expect(ctx.api.settings.set).toHaveBeenCalledWith({ portfolio: { ...PORTFOLIO_DEFAULTS, moveShare: share } });
    expect(ctx.state.limitDraft).toBeUndefined();
  });

  it('that are ticked or picked work at once', async () => {
    const ctx = on(gearView());
    await inputs['gear-alerts'](ctx, true);
    expect(ctx.api.settings.set).toHaveBeenLastCalledWith({ portfolio: { ...PORTFOLIO_DEFAULTS, alerts: true } });
    await inputs['gear-idle-days'](ctx, '60');
    expect(ctx.api.settings.set).toHaveBeenLastCalledWith({ portfolio: { ...PORTFOLIO_DEFAULTS, idleDays: 60 } });
    await inputs['gear-watch'](ctx, false);
    expect(ctx.api.settings.set).toHaveBeenLastCalledWith({ portfolio: { ...PORTFOLIO_DEFAULTS, watch: false } });
    await actions['gear-watch-on'](ctx, {});
    expect(ctx.api.settings.set).toHaveBeenLastCalledWith({ portfolio: { ...PORTFOLIO_DEFAULTS, watch: true } });
    expect(ctx.reload).toHaveBeenCalledTimes(4);
  });

  it('take no number of days there is no choice for', async () => {
    const ctx = on(gearView());
    await inputs['gear-idle-days'](ctx, '7');
    expect(ctx.api.settings.set).not.toHaveBeenCalled();
  });
});

describe('the smoke steps', () => {
  // The page over a book that takes what is written down and gives it back, and what it holds asked for as a smoke run does.
  // over: what of the account is not as in the samples, or a function that says it for the book of the moment.
  async function running({ over = {}, portfolio = {}, series = seriesOf(29, M, 2 * M), blindTo = [] } = {}) {
    let book = BOOK;
    const changes = [];
    const given = () => (typeof over === 'function' ? over(book) : { book, ...over });
    const ctx = fakeContext(vi, {
      api: {
        portfolio: {
          get: async () => gearView(given()),
          item: async ({ key }) => gearPage(key, given()).item,
          record: async ({ accountId, ...entry }) => {
            changes.push(['record', accountId, entry]);
            ({ book } = addEntry(book, entry, { now: NOW, id: 'smoke' }));
            return { ok: true };
          },
          remove: async ({ accountId, id }) => {
            changes.push(['remove', accountId, id]);
            ({ book } = removeEntry(book, id));
            return { ok: true };
          },
          ...portfolio,
        },
        geTrading: { series: vi.fn(async () => series) },
      },
    });
    ctx.reload = vi.fn(async () => {
      ctx.data = await bank.load(ctx.api, ctx.state);
    });
    ctx.navigate = ctx.reload;
    ctx.seen = (selector) => {
      const [, kind, name, more = ''] = /^([#.])([\w-]+)(?:\[(.+)\])?$/.exec(selector);
      const markup = toString(bank.render(ctx.data, ctx.state));
      const tags = markup.match(kind === '#' ? new RegExp(`<[^>]* id="${name}"[^>]*>`, 'g') : new RegExp(`<[^>]* class="([^"]* )?${name}[ "][^>]*>`, 'g')) ?? [];
      return !blindTo.includes(selector) && tags.some((tag) => tag.includes(more));
    };
    await ctx.reload();
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    await bank.smoke(() => ctx);
    const failures = said.mock.calls.map(([text]) => text);
    said.mockRestore();
    return { ctx, changes, failures, book: () => book };
  }

  it('look at the page, write down a purchase of gear without a price, and take it back', async () => {
    const { ctx, changes, failures, book } = await running();
    expect(failures).toEqual([]);
    // Of what has no price the dearest: the Webweaver bow.
    expect(changes).toEqual([
      ['record', ACCOUNT, { side: 'buy', itemId: WEBWEAVER, quantity: 1, price: 1_234_567, day: null }],
      ['remove', ACCOUNT, 'smoke'],
    ]);
    expect(book()).toEqual(BOOK);
    expect(ctx.api.geTrading.series).toHaveBeenCalledTimes(1);
    // The page is left as it was found.
    expect(ctx.state.gear).toBeUndefined();
    expect(ctx.state.gearFilter).toBe('all');
  });

  it('wait for the assessment', async () => {
    let asked = 0;
    const get = async () => {
      asked += 1;
      return gearView(asked < 3 ? { states: { month: 'ready', needs: 'waiting' }, needs: null } : {});
    };
    const { failures } = await running({ portfolio: { get } });
    expect(failures).toEqual([]);
  });

  // Nothing is worth anything there, so nothing is worth a look and no item has a chart. What is written down stays.
  it('look for the reason on the page of a character without prices, and still write a purchase down and take it back', async () => {
    const { ctx, changes, failures } = await running({ over: (book) => withoutPrices('hardcore', { book }) });
    expect(failures).toEqual([]);
    expect(changes).toEqual([
      ['record', ACCOUNT, expect.objectContaining({ side: 'buy', quantity: 1, price: 1_234_567, day: null })],
      ['remove', ACCOUNT, 'smoke'],
    ]);
    expect(ctx.api.geTrading.series).not.toHaveBeenCalled();
    expect(ctx.state.gear).toBeUndefined();
  });

  it('say where such a page gives no reason, or a figure', async () => {
    const over = (book) => withoutPrices('hardcore', { book });
    expect((await running({ over, blindTo: ['.market-line'] })).failures).toEqual(['The smoke steps of Bank failed: why there are no prices is not shown']);
    const get = async () => ({ ...gearView(), noPrices: noPricesOf('hardcore') });
    expect((await running({ over, portfolio: { get } })).failures).toContain('The smoke steps of Bank failed: what is worth a look is shown without prices');
  });

  it('do nothing without an account, or without a bank', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const data of [null, gearView({ held: {}, bank: { sources: [], slots: [] } })]) {
      const ctx = on(data);
      await bank.smoke(() => ctx);
      expect(ctx.reload).not.toHaveBeenCalled();
    }
    expect(said).not.toHaveBeenCalled();
    said.mockRestore();
  });

  it.each([
    [{ blindTo: ['#gear-chart-body'] }, 'the price chart of the item is not shown'],
    [{ series: null }, 'the price history of the item did not come'],
    [{ portfolio: { record: async () => ({ error: 'not-saved' }) } }, 'a purchase that was added is not in the list (not-saved)'],
    [{ portfolio: { remove: async () => ({ error: 'no-entry' }) } }, 'a purchase that was removed is still in the list (no-entry)'],
    // Nothing is worth that much.
    [{ over: { settings: { ...PORTFOLIO_DEFAULTS, minValue: 2_000 * M } } }, 'what is worth a look is not shown', 'no gear without a purchase price is listed'],
  ])('say what does not come up %#', async (options, ...expected) => {
    const { failures } = await running(options);
    expect(failures).toEqual(expected.map((failure) => `The smoke steps of Bank failed: ${failure}`));
  });
});

it('a ring is marked by the id it is recorded by', async () => {
  const ctx = page('berserker ring');
  await actions['gear-keep'](ctx, {});
  expect(ctx.api.portfolio.mark).toHaveBeenCalledWith({ accountId: ACCOUNT, itemId: RING, keep: true });
});
