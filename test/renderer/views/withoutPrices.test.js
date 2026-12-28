// The pages beside Bank and GE Trading for a character that gets no prices. On Bosses, the Advisor and Upgrades the gp rates, the
// wish for gp and the price orders are those of the main game, so they are not there. Slayer, Skilling and Next steps ask where a
// setup is held back, or an item has no price. A page says why once. Every answer here is made up of the samples.
import { describe, expect, it, vi } from 'vitest';
import * as words from '../../../src/renderer/components/market/words.js';
import { toString } from '../../../src/renderer/html.js';
import bosses from '../../../src/renderer/views/bosses.js';
import next from '../../../src/renderer/views/next.js';
import playstyle from '../../../src/renderer/views/playstyle.js';
import skilling from '../../../src/renderer/views/skilling.js';
import slayer from '../../../src/renderer/views/slayer.js';
import upgrades from '../../../src/renderer/views/upgrades.js';
import { noPricesOf } from './portfolioSamples.js';
import {
  NEXT_GOALS, NOW, bossList, count, fakeContext, heldBackSetup, nextSample, playstyleSamples, skillingSample, skillingState, slayerSample, upgradesViewFor,
  wildernessBossList, wildernessSetupViewFor,
} from './samples.js';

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

const withSetup = (sample, noPrices) => (isMain(noPrices) ? sample : { ...sample, setup: heldBackSetup(sample.setup, noPrices) });
const slayerData = (noPrices) => withSetup(slayerSample('blueDragons'), noPrices);
const altar = (noPrices) => withSetup(skillingSample('altar'), noPrices);
const bossStep = (noPrices) => withSetup(nextSample('vetion'), noPrices);
const itemStep = (noPrices) => {
  const { detail, ...sample } = nextSample('priced');
  const items = detail.panel.items.map((item) => (isMain(noPrices) ? item : { ...item, price: null }));
  return { ...sample, detail: { ...detail, noPrices, panel: { ...detail.panel, items } } };
};

const PAGES = [
  ['Bosses', bosses, bossesData], ['the Advisor', playstyle, advisor], ['Upgrades', upgrades, upgradesData],
  ['Slayer', slayer, slayerData], ['Skilling', skilling, altar, skillingState('altar')],
  ['a boss of Next steps', next, bossStep, { goal: NEXT_GOALS.vetion }], ['an unlock of Next steps', next, itemStep, { goal: NEXT_GOALS.priced }],
].map(([name, view, dataOf, on = {}]) => [name, view, dataOf, on]);
const draw = (view, data, state = {}) => toString(view.render(data, { now: NOW, ...state }));
const accountOf = (data) => (data.list ?? data.view ?? data.upgrades ?? data.slayer ?? data.next).accountId;

describe.each(PAGES)('%s and where the character plays', (name, view, dataOf, on) => {
  const quiet = ['Bosses', 'the Advisor'].includes(name) ? NO_RATES : words.unsureText('Test Main');
  const draw = (_view, data, state = {}) => toString(view.render(data, { now: NOW, ...on, ...state }));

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
    const accountId = accountOf(data);
    const ctx = fakeContext(vi, { api, data, state: { accountId, ...on } });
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
  slayer: { get: async () => data.slayer },
  skilling: { list: async () => data.list, get: async () => data.skill },
  progress: { next: async () => data.next, goal: async () => data.detail, focus: async () => null },
  setup: { get: async () => data.setup },
  travel: { get: async () => data.travel ?? null },
});

describe.each(PAGES)('%s after another account came into use', (name, view, dataOf, on) => {
  it('has nothing left of the question about the one before', async () => {
    const data = dataOf(noPricesOf('unknown'));
    const accountId = accountOf(data);
    const { task } = data.slayer ?? {};
    const open = { marketOpen: true, marketPick: 'main', marketProblem: 'not-saved' };
    const kept = { now: NOW, accountId, ...(task ? { taskName: task.name } : {}), ...on, ...open };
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

describe('a setup that is held back', () => {
  const HELD = [['Slayer', slayer, slayerData, {}], ['Skilling', skilling, altar, skillingState('altar')], ['Next steps', next, bossStep, { goal: NEXT_GOALS.vetion }]];

  it.each(HELD)('has the question right below its reason, on %s', (name, view, dataOf, on) => {
    const markup = draw(view, dataOf(noPricesOf('unknown', { ask: 'now' })), on);
    const [reason, box] = ["what you'd lose without prices", words.WHY_TEXT].map((text) => textOf(markup).indexOf(text));
    expect(reason).toBeGreaterThan(-1);
    expect(box).toBeGreaterThan(reason);
    expect(count(markup, BOX)).toBe(1);
  });

  it.each(HELD)('asks nothing where the prices have only not loaded yet, on %s', (name, view, dataOf, on) => {
    const data = dataOf(noPricesOf());
    const late = { ...data, setup: { ...data.setup, noPrices: null, missing: ['prices'], result: { ...data.setup.result, withheld: { code: 'no-price-check', why: 'not-downloaded' } } } };
    expect(draw(view, late, on)).not.toContain('market-');
  });

  it.each(HELD)('and one that is not held back asks nothing either, on %s', (name, view, dataOf, on) => {
    const data = dataOf(null);
    expect(draw(view, { ...data, setup: { ...data.setup, noPrices: noPricesOf('unknown', { ask: 'now' }) } }, on)).not.toContain('market-');
  });

  it('on the page of a boss the line at its top is enough', () => {
    const setup = heldBackSetup(wildernessSetupViewFor('vetion'), noPricesOf('hardcore'));
    const data = bossesData(noPricesOf('hardcore'), { setup });
    const markup = draw(bosses, { ...data, list: { ...wildernessBossList(), noPrices: data.list.noPrices } }, { open: 'vetion' });
    expect(textOf(markup)).toContain("what you'd lose without prices");
    expect(count(textOf(markup), HARDCORE)).toBe(1);
  });
});

describe('what is open of the question', () => {
  const OPEN = { marketOpen: true, marketProblem: 'not-saved' };
  const left = ({ marketOpen, marketProblem }) => [marketOpen, marketProblem];

  it('is closed by another setup, skill or step', async () => {
    const steps = [
      [slayer, slayerData, 'slayer-choose', (data) => ({ choice: data.slayer.task.choices[0].id }), {}],
      [skilling, altar, 'skilling-choose', (data) => ({ choice: data.skill.choices[0].activityId }), skillingState('altar')],
      [skilling, altar, 'open-skill', () => ({ skill: 'mining' }), {}],
      [next, bossStep, 'close-goal', () => ({}), { goal: NEXT_GOALS.vetion }],
    ];
    for (const [view, dataOf, action, datasetOf, on] of steps) {
      const data = dataOf(noPricesOf());
      const ctx = fakeContext(vi, { api: { slayer: { choose: vi.fn(async () => {}) } }, data, state: { accountId: accountOf(data), ...on, ...OPEN } });
      await view.actions[action](ctx, datasetOf(data), { detail: 1 });
      expect([action, ...left(ctx.state)]).toEqual([action, undefined, undefined]);
    }
  });
});
