// Bosses, the Advisor and Upgrades for a character that gets no prices: the gp rates, the wish for gp and the price orders are
// those of the main game, so they are not there, and the page says why once. Every answer here is made up of the samples.
import { describe, expect, it, vi } from 'vitest';
import * as words from '../../../src/renderer/components/market/words.js';
import { toString } from '../../../src/renderer/html.js';
import bosses from '../../../src/renderer/views/bosses.js';
import playstyle from '../../../src/renderer/views/playstyle.js';
import upgrades from '../../../src/renderer/views/upgrades.js';
import { noPricesOf } from './portfolioSamples.js';
import { NOW, bossList, count, fakeContext, playstyleSamples, upgradesViewFor } from './samples.js';

const textOf = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const NO_RATES = "No gp rates, because GearScape doesn't know where Test Main plays.";
const HARDCORE = words.hardcoreText('Test Main');
const BOX = 'id="market-box"';

// The answers of the three pages. noPrices: what the page is told of the market, null for a main.
const isMain = (noPrices) => (noPrices ?? null) === null;
const bossesData = (noPrices, over = {}) => ({
  list: { ...bossList(), noPrices, rows: bossList().rows.map((row) => (isMain(noPrices) ? row : { ...row, guide: null })) },
  unlocked: true, setup: null, setupFailed: false, sort: 'name', favorites: [], ...over,
});
const advisor = (noPrices, preferences = {}) => ({ view: { ...playstyleSamples()[0].view, noPrices, preferences } });
const gear = await upgradesViewFor({ bank: 'mid' });
const bareGear = { ...structuredClone(gear), pricesAt: null, groups: gear.groups.map((group) => ({ ...group, entries: group.entries.map((entry) => ({ ...entry, price: null })) })) };
const upgradesData = (noPrices, over = {}) => ({ upgrades: { ...(isMain(noPrices) ? gear : bareGear), noPrices, ...over }, unlocked: true });

const PAGES = [['Bosses', bosses, bossesData], ['the Advisor', playstyle, advisor], ['Upgrades', upgrades, upgradesData]];
const draw = (view, data, state = {}) => toString(view.render(data, { now: NOW, ...state }));

describe.each(PAGES)('%s and where the character plays', (name, view, dataOf) => {
  const quiet = name === 'Upgrades' ? words.unsureText('Test Main') : NO_RATES;

  it('says nothing of it for a main', () => {
    const markup = draw(view, dataOf(null));
    expect(markup).not.toContain('market-');
    // An answer from before there was such a field is that of a main as well.
    expect(markup).toBe(draw(view, dataOf(undefined)));
  });

  it('says why there are none, once, for a character of Hardcore Worlds', () => {
    const markup = draw(view, dataOf(noPricesOf('hardcore')));
    expect(count(textOf(markup), HARDCORE)).toBe(1);
    expect(markup).toContain('data-view="account"');
    expect(markup).not.toContain(BOX);
  });

  it('says why there are none, once, where nobody knows, and asks when it is told to', () => {
    const unsure = noPricesOf('unknown', { ask: 'unsure' });
    const markup = draw(view, dataOf(unsure));
    expect(count(textOf(markup), quiet)).toBe(1);
    expect(markup).toContain('data-action="market-open"');
    expect(markup).not.toContain(BOX);
    const open = draw(view, dataOf(unsure), { marketOpen: true });
    expect(count(open, BOX)).toBe(1);
    expect(textOf(open)).not.toContain(quiet);
    expect([...open.matchAll(/<button[^>]*data-action="market-answer"[^>]*>/g)].map(([tag]) => tag.match(/data-market="(\w+)"/)[1])).toEqual(['main', 'hardcore', 'unsure']);
  });

  it('says what came of an answer, also when the prices are there by then', () => {
    const said = words.noticeText('saved');
    for (const noPrices of [null, noPricesOf('hardcore'), noPricesOf('unknown', { ask: 'unsure' })]) {
      expect(count(textOf(draw(view, dataOf(noPrices), { marketProblem: 'saved' })), said)).toBe(1);
    }
  });

  it('sends the answer for the account of the page, and opens the question', async () => {
    const api = { market: { answer: vi.fn(async () => ({ ok: true })) } };
    const data = dataOf(noPricesOf('unknown'));
    const { accountId } = data.list ?? data.view ?? data.upgrades;
    const ctx = fakeContext(vi, { api, data, state: { accountId } });
    await view.actions['market-open'](ctx, {}, { detail: 1 });
    expect(ctx.state.marketOpen).toBe(true);
    await view.actions['market-answer'](ctx, { market: 'main', when: 'since', account: accountId }, { detail: 1 });
    expect(api.market.answer.mock.calls).toEqual([[{ accountId, market: 'main', when: 'since' }]]);
    expect([ctx.state.marketOpen, ctx.state.marketProblem]).toEqual([undefined, 'saved']);
  });

  it('is closed by the entry of the navigation', () => {
    expect(view.home()).toMatchObject({ marketOpen: undefined, marketPick: undefined, marketProblem: undefined });
    expect(Object.keys(view.home())).toEqual(expect.arrayContaining(['marketOpen', 'marketPick', 'marketProblem']));
  });
});

// What load() of each page asks for. The active account is that of the answer.
const API = (data) => ({
  bosses: { list: async () => data.list },
  license: { get: async () => ({ unlocked: true }) },
  account: { get: async () => ({ account: { manual: {} } }) },
  accounts: { state: async () => ({ activeId: data.upgrades?.accountId }) },
  settings: { get: async () => ({}) },
  playstyle: { get: async () => data.view },
  upgrades: { get: async () => data.upgrades },
});

describe.each(PAGES)('%s after another account came into use', (name, view, dataOf) => {
  it('has nothing left of the question about the one before', async () => {
    const data = dataOf(noPricesOf('unknown'));
    const { accountId } = data.list ?? data.view ?? data.upgrades;
    const open = { marketOpen: true, marketPick: 'main', marketProblem: 'not-saved' };
    const kept = { now: NOW, accountId, ...open };
    await view.load(API(data), kept);
    expect(kept).toMatchObject(open);
    const next = { now: NOW, accountId: 'rsn:someone else', ...open };
    await view.load(API(data), next);
    expect([next.accountId, next.marketOpen, next.marketPick, next.marketProblem]).toEqual([accountId, undefined, undefined, undefined]);
  });
});

describe('Bosses', () => {
  it('has the rates and the guides of a main alone, and asks quietly whatever is known', () => {
    expect(textOf(draw(bosses, bossesData(null)))).toMatch(/GP [\d.]+[KM]\/h/);
    for (const ask of ['waiting', 'now', 'unsure']) {
      const markup = draw(bosses, bossesData(noPricesOf('unknown', { ask })));
      expect(textOf(markup)).toContain(NO_RATES);
      expect(textOf(markup)).not.toMatch(/\/h\b/);
      expect(markup).not.toContain(BOX);
    }
  });

  it('says it on the page of a boss without a setup too, and of one that is locked', () => {
    const { key } = bossList().rows.find((row) => row.hasSetup !== true) ?? bossList().rows[0];
    for (const over of [{}, { locked: true, unlocked: false }]) {
      const markup = draw(bosses, bossesData(noPricesOf('unknown'), over), { open: key });
      expect(count(textOf(markup), NO_RATES)).toBe(1);
    }
    expect(draw(bosses, bossesData(null), { open: key })).not.toContain('market-');
  });
});

describe('the Advisor', () => {
  it('has the box for gp rewards of a main alone, and the wish stays as it is stored', () => {
    const wish = { rewards: ['gp'], style: 'magic' };
    expect(draw(playstyle, advisor(null, wish))).toContain('data-reward="gp" checked');
    for (const market of ['hardcore', 'unknown']) {
      const markup = draw(playstyle, advisor(noPricesOf(market), wish));
      expect(markup).not.toContain('data-reward');
      expect(markup).toContain('Rather avoid the Wilderness');
      expect(markup).toContain('data-axis="style"');
    }
  });
});

describe('Upgrades', () => {
  const sorts = (markup) => [...markup.matchAll(/<option value="([^"]*)"( selected)?>/g)].map(([, key, on]) => [key, on !== undefined]);

  it('offers no order by price and says no age of prices, and one of them that is stored is the best picks', () => {
    expect(sorts(draw(upgrades, upgradesData(null), { upgradeSort: 'price' })).map(([key]) => key)).toEqual(['best', 'setups', 'price', 'perSetup']);
    for (const upgradeSort of ['price', 'perSetup']) {
      const markup = draw(upgrades, upgradesData(noPricesOf()), { upgradeSort });
      expect(sorts(markup)).toEqual([['best', true], ['setups', false]]);
      expect(markup).toBe(draw(upgrades, upgradesData(noPricesOf())));
      expect(textOf(markup)).not.toMatch(/Prices /);
    }
    expect(sorts(draw(upgrades, upgradesData(noPricesOf()), { upgradeSort: 'setups' }))).toEqual([['best', false], ['setups', true]]);
  });

  it('takes no order by price from its control', () => {
    const ctx = fakeContext(vi, { data: upgradesData(noPricesOf()) });
    upgrades.inputs['upgrade-sort'](ctx, 'price');
    expect([ctx.state.upgradeSort, ctx.reload.mock.calls.length]).toEqual([undefined, 0]);
    upgrades.inputs['upgrade-sort'](ctx, 'setups');
    expect([ctx.state.upgradeSort, ctx.reload.mock.calls.length]).toEqual(['setups', 1]);
  });

  it('asks an ironman nothing, who reads no price in any market', () => {
    for (const market of ['hardcore', 'unknown']) expect(draw(upgrades, upgradesData(noPricesOf(market), { ironman: true }))).not.toContain('market-');
  });

  it('says nothing of prices while the bank is not known', () => {
    expect(draw(upgrades, upgradesData(noPricesOf(), { state: 'noBank' }))).not.toContain('market-');
  });
});
