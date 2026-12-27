// The engines behind the gate: what the pages about bosses, setups, upgrades, progress and the bank say of a character that does
// not play in the main game, and of one of whom nobody knows where it plays. beta15.test.js holds that of the main game.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEngines } from '../../../src/main/engines.js';
import { createPriceGate } from '../../../src/main/market/gate.js';
import { NOW, player, settingsOf, setupValues, storeOf, tables } from './beta15.js';
import { openGate } from './open.js';

const VORKATH = { activityId: 'boss:vorkath' };
const GATED = ['prices', 'prices-5m', 'prices-1h', 'money-making'];
const LIST = ['equipment', 'aliases', 'mapping', 'item-index', 'gear-tables', 'monsters', 'boss-pages', 'money-making', 'combat-achievements', 'slayer-tasks'];
const copies = (values) => new Map(Object.entries(values).map(([name, value]) => [name, { value, fetchedAt: NOW - 1000 }]));

afterEach(() => {
  vi.restoreAllMocks();
});

// Engines over the fixtures for one player. held: the copies of the datasets, which a test can change.
function world({ account = player(), market = 'main', values = setupValues(), more = {}, ...given } = {}) {
  const held = copies(values);
  const datasets = { get: vi.fn(async (name) => held.get(name) ?? null), refresh: vi.fn(async () => {}), status: () => [] };
  const gate = openGate({ datasets, market });
  const engines = createEngines({ gate, store: storeOf(account), settings: settingsOf(more), tables: tables(), now: () => NOW, ...given });
  const asked = () => new Set(datasets.get.mock.calls.map(([name]) => name).filter((name) => GATED.includes(name)));
  return { engines, gate, datasets, held, asked, account, id: account.id };
}

// The same prices and rates, but every one of them another. An answer that is the same with these has nothing of them in it.
function otherPrices(values = setupValues()) {
  return {
    ...values,
    prices: Object.fromEntries(Object.entries(values.prices).map(([id, entry], i) => [id, { ...entry, high: 7 * entry.high + i, low: 3 * entry.low + i }])),
    'money-making': Object.fromEntries(Object.entries(values['money-making']).map(([page, rate], i) => [page, 5 * rate + i])),
  };
}

// Every page the engines answer, by name.
const pagesOf = async ({ engines, id }) => {
  const { groups } = await engines.progress(id);
  const goals = groups.flatMap((group) => group.goals.map((goal) => goal.id));
  return {
    bank: () => engines.bank(id),
    bosses: () => engines.bosses(id),
    setup: () => engines.setup(id, VORKATH),
    skills: () => engines.skills(id),
    skill: () => engines.skill(id, 'mining'),
    slayer: () => engines.slayer(id),
    travel: () => engines.travel(id, VORKATH),
    upgrades: () => engines.upgrades(id),
    progress: () => engines.progress(id),
    goals: () => Promise.all(goals.map((goal) => engines.goal(id, goal))),
    quests: () => engines.quests(id),
    diaries: () => engines.diaries(id),
    combat: () => engines.combat(id),
    playstyle: () => engines.playstyle(id),
    focus: () => engines.focus(id),
    selfCheck: () => engines.selfCheck(id),
  };
};
const WITH_PRICES = ['bank', 'bosses', 'setup', 'upgrades', 'progress', 'goals', 'playstyle'];

describe('the engines behind the gate', () => {
  it('cannot be built without one', () => {
    expect(() => createEngines({ store: storeOf(player()), settings: settingsOf({}), tables: tables() })).toThrow(TypeError);
  });

  // Whatever is built for all accounts at once is built without a price: else it would be one of the main game for everybody.
  it('ask for no price and no rate without an account', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { engines, id, datasets, asked } = world();
    await engines.warm();
    expect(await engines.questKnown('Dragon Slayer II')).toBe(true);
    expect(await engines.chooseVariant(id, 'boss:vorkath', 'nothing')).toBe(false);
    expect(await engines.chooseSlayerSetup(id, 'nothing')).toBe(false);
    expect(datasets.get).toHaveBeenCalled();
    expect(asked()).toEqual(new Set());
    expect(logged).not.toHaveBeenCalled();
  });

  describe.each(['hardcore', 'unknown'])('for a character whose market is %s', (market) => {
    it('ask for no price, and hold nothing of one in any answer', async () => {
      const [here, other] = [world({ market }), world({ market, values: otherPrices() })];
      const [pages, others] = [await pagesOf(here), await pagesOf(other)];
      for (const [name, page] of Object.entries(pages)) expect(await others[name](), name).toEqual(await page());
      expect(here.asked()).toEqual(new Set());
    });

    it('say so on every page that shows prices, and call none of them missing', async () => {
      const { engines, id } = world({ market });
      const told = expect.objectContaining({ market });
      const { groups } = await engines.progress(id);
      const goal = groups.flatMap(({ goals }) => goals)[0].id;
      const [bank, bosses, setup, upgrades, playstyle, page] = await Promise.all([
        engines.bank(id), engines.bosses(id), engines.setup(id, VORKATH), engines.upgrades(id), engines.playstyle(id), engines.goal(id, goal),
      ]);
      for (const [name, answer] of Object.entries({ bank, bosses, setup, upgrades, playstyle, page })) expect(answer.noPrices, name).toEqual(told);
      for (const answer of [bosses, setup, upgrades, await engines.progress(id), await engines.skills(id)]) expect(answer.missing).toEqual([]);
      expect(bosses.dataAt['money-making']).toBeNull();
      expect(bank).toMatchObject({ pricesAt: null, totalValue: null, unpricedCount: null });
      expect(bank.slots.flatMap(({ items }) => items).every(({ price }) => price === null)).toBe(true);
    });
  });

  // What the comparison above goes by: with the prices of the main game these pages are others.
  it('hold the prices of the main game for a character that plays there', async () => {
    const [here, other] = [world(), world({ values: otherPrices() })];
    const [pages, others] = [await pagesOf(here), await pagesOf(other)];
    for (const name of WITH_PRICES) expect(await others[name](), name).not.toEqual(await pages[name]());
    for (const name of ['bank', 'bosses', 'setup', 'upgrades', 'playstyle']) expect((await pages[name]()).noPrices, name).toBeNull();
    expect(here.asked()).toEqual(new Set(['prices', 'money-making']));
  });

  it('call prices missing that were not downloaded', async () => {
    const { prices, 'money-making': rates, ...values } = setupValues();
    const { engines, id } = world({ values });
    expect((await engines.setup(id, VORKATH)).missing).toEqual(['money-making', 'prices']);
    expect((await engines.bosses(id)).missing).toEqual(['money-making']);
    expect((await engines.upgrades(id)).missing).toEqual(['money-making', 'prices']);
    expect((await engines.bosses(id)).noPrices).toBeNull();
  });

  it('give another answer once the market is put right, without a new price, and the first one again after that', async () => {
    const here = world();
    const pages = await pagesOf(here);
    const first = {};
    for (const name of WITH_PRICES) first[name] = await pages[name]();
    here.gate.set('hardcore');
    for (const name of WITH_PRICES) expect(await pages[name](), name).not.toEqual(first[name]);
    here.gate.set('main');
    for (const name of WITH_PRICES) expect(await pages[name](), name).toEqual(first[name]);
  });

  // Without a download there is no price of the main game either, so the copies alone do not tell the two apart.
  it('tell a market without prices from prices that were not downloaded', async () => {
    const { prices, 'money-making': rates, ...values } = setupValues();
    const [here, fresh] = [world({ values }), world({ values, market: 'unknown' })];
    const main = await here.engines.bank(here.id);
    expect(main.unpricedCount).toBeGreaterThan(0);
    here.gate.set('unknown');
    expect(await here.engines.bank(here.id)).toEqual(await fresh.engines.bank(fresh.id));
    here.gate.set('main');
    expect(await here.engines.bank(here.id)).toEqual(main);
  });

  it('build nothing anew where a word of the player changes what counts of their records, and not where they play', async () => {
    const { engines, gate, id } = world();
    const ask = () => Promise.all([engines.bank(id), engines.bosses(id), engines.upgrades(id), engines.progress(id)]);
    const first = await ask();
    gate.touch();
    (await ask()).forEach((answer, i) => expect(answer).toBe(first[i]));
  });

  it('keep two accounts apart that are asked about in turn', async () => {
    const accounts = { a: player({ id: 'a' }), b: player({ id: 'b' }) };
    const held = copies(setupValues());
    const datasets = { get: async (name) => held.get(name) ?? null, refresh: async () => {}, status: () => [] };
    const markets = { a: 'main', b: 'hardcore' };
    const gate = createPriceGate({
      datasets, timeseries: { get: async () => null, held: () => null }, pastPrices: { ask: async () => false, held: () => null, state: () => 'failed' },
      marketOf: (id) => markets[id], stampOf: (id) => markets[id], viewOf: (id) => ({ market: markets[id] }),
    });
    const engines = createEngines({ gate, store: { get: (id) => accounts[id] ?? null }, settings: settingsOf({}), tables: tables() });
    for (let i = 0; i < 20; i += 1) {
      const [main, hardcore] = await Promise.all([engines.bank('a'), engines.bank('b')]);
      expect([main.totalValue > 0, main.noPrices, hardcore.totalValue, hardcore.noPrices]).toEqual([true, null, null, { market: 'hardcore' }]);
      const [list, other] = await Promise.all([engines.bosses('a'), engines.bosses('b')]);
      expect(list.rows.some(({ guide }) => guide !== null)).toBe(true);
      expect(other.rows.every(({ guide }) => guide === null)).toBe(true);
    }
  });

  it('answer as the page needs it where the market changes during the work', async () => {
    let turns = 0;
    const here = world({ yieldImpl: async () => {
      turns += 1;
      if (turns === 150) here.gate.set('hardcore');
    } });
    const answer = await here.engines.upgrades(here.id);
    expect(turns).toBeGreaterThan(192);
    expect(answer.noPrices).toMatchObject({ market: 'hardcore' });
    expect(answer).toEqual(await world({ market: 'hardcore' }).engines.upgrades(here.id));
  });

  it('refuse to answer where the market never rests', async () => {
    const here = world();
    here.datasets.get.mockImplementation(async (name) => {
      here.gate.touch();
      return here.held.get(name) ?? null;
    });
    await expect(here.engines.bank(here.id)).rejects.toThrow(/market/);
  });
});

describe('the gp rates of the bosses', () => {
  const rateOf = (view) => view.rows.find(({ key }) => key === 'vorkath').guide?.gpPerHour ?? null;

  it('are there once they are downloaded, and are those of the last copy', async () => {
    const { 'money-making': rates, ...values } = setupValues();
    const { engines, id, held } = world({ values });
    expect(rateOf(await engines.bosses(id))).toBeNull();
    held.set('money-making', { value: rates, fetchedAt: NOW });
    const first = rateOf(await engines.bosses(id));
    expect(first).toBeGreaterThan(0);
    held.set('money-making', { value: otherPrices()['money-making'], fetchedAt: NOW + 1 });
    expect(rateOf(await engines.bosses(id))).toBeGreaterThan(first);
  });

  it('are neither a wish the Advisor can go by, nor a goal, without prices, and the wish stays stored', async () => {
    const here = world({ market: 'hardcore' });
    const wished = await here.engines.playstyle(here.id);
    expect(wished.preferences).toEqual({ rewards: ['gp'] });
    const plain = player();
    const without = world({ market: 'hardcore', account: { ...plain, manual: { ...plain.manual, playstyle: { ...plain.manual.playstyle, preferences: {} } } } });
    const order = ({ lanes }) => Object.values(lanes).map((lane) => lane.map(({ key }) => key));
    // The weight and the reasons of every boss as well, not only their order.
    expect(wished.lanes).toEqual((await without.engines.playstyle(here.id)).lanes);
    expect(order(await world().engines.playstyle(here.id))).not.toEqual(order(wished));

    const farms = async ({ engines, id }) => (await engines.progress(id)).groups.flatMap(({ goals }) => goals).filter((goal) => goal.id.startsWith('farm:'));
    expect(await farms(world())).not.toEqual([]);
    expect(await farms(here)).toEqual([]);
  });

  it('are no reason to call a goal gone that the player has in mind', async () => {
    const target = { kind: 'goal', goalId: 'farm:vorkath' };
    const plain = player();
    const { engines, id } = world({ market: 'hardcore', account: { ...plain, manual: { ...plain.manual, focus: { target, at: NOW } } } });
    const plan = await engines.focus(id);
    expect(plan.target).toEqual(target);
    expect(plan.state).not.toBe('gone');
  });
});

describe('the list of datasets that is waited for', () => {
  it('is that of before, the prices in their place', async () => {
    const { engines, id, datasets } = world();
    await engines.bosses(id);
    expect(datasets.get.mock.calls.map(([name]) => name)).toEqual(LIST);
  });
});

// Where the check of what a death would cost has no prices to go by, nothing is picked for the Wilderness (setup/risk.js).
describe('the setups of the Wilderness', () => {
  const VETION = { activityId: 'boss:vetion' };
  const PLACES = ['boss:vetion', 'boss:king-black-dragon', ...tables().skilling.places.filter(({ wilderness }) => wilderness).map(({ id }) => id)];
  const whyOf = ({ result }) => result.withheld?.why ?? null;

  it.each(['hardcore', 'unknown'])('are held back for a character whose market is %s, with that as the reason and no word of a download', async (market) => {
    const { engines, id } = world({ market });
    for (const activityId of PLACES) {
      const setup = await engines.setup(id, { activityId });
      expect(setup, activityId).toMatchObject({ missing: [], noPrices: { market }, extras: [], result: { slots: {}, inventories: [], withheld: { code: 'no-price-check', why: market } } });
    }
    // Anywhere else there is one, and it says the same of the prices.
    expect(await engines.setup(id, VORKATH)).toMatchObject({ missing: [], noPrices: { market } });
    expect(whyOf(await engines.setup(id, VORKATH))).toBeNull();
  });

  it('say the reason of now, whatever it was before, and are there again once the market is the main game', async () => {
    const here = world();
    const first = await here.engines.setup(here.id, VETION);
    expect(whyOf(first)).toBeNull();
    for (const market of ['hardcore', 'unknown', 'hardcore']) {
      here.gate.set(market);
      expect(whyOf(await here.engines.setup(here.id, VETION))).toBe(market);
    }
    here.gate.set('main');
    expect(await here.engines.setup(here.id, VETION)).toEqual(first);
  });

  // The reason is that of the market also where no price was ever downloaded: a download would change nothing.
  it('name the market where the prices were not downloaded either', async () => {
    const { prices, ...values } = setupValues();
    const here = world({ values, market: 'hardcore' });
    expect(whyOf(await here.engines.setup(here.id, VETION))).toBe('hardcore');
    here.gate.set('main');
    expect(await here.engines.setup(here.id, VETION)).toMatchObject({ missing: ['prices'], result: { withheld: { why: 'not-downloaded' } } });
  });

  it('are there where the player turned the rule off, and nothing else of them is', async () => {
    const { engines, id } = world({ market: 'hardcore', more: { wildernessRiskOff: ['boss:vetion'] } });
    const { result } = await engines.setup(id, VETION);
    expect(result).not.toHaveProperty('withheld');
    expect(Object.keys(result.slots).length).toBeGreaterThan(0);
    expect(result.risk).toMatchObject({ on: false, active: false, total: null });
  });

  it.each(['hardcore', 'unknown'])('hold up no self check of a character whose market is %s, on a task in the Wilderness too', async (market) => {
    const plain = player();
    const { slayer } = plain.sections;
    const onTask = player({ sections: { ...plain.sections, slayer: { ...slayer, value: { ...slayer.value, task: 'Greater demons', master: 'Krystilia' } } } });
    for (const account of [plain, onTask]) {
      const { engines, id } = world({ market, account });
      expect(await engines.selfCheck(id)).toEqual([]);
    }
    const { engines, id } = world({ market, account: onTask });
    expect(whyOf(await engines.setup(id, { activityId: 'slayer:greater demons' }))).toBe(market);
  });

  it('are no place that Upgrades names', async () => {
    const withoutPrices = await world({ market: 'hardcore' }).engines.upgrades(player().id);
    const main = await world().engines.upgrades(player().id);
    const named = JSON.stringify(withoutPrices.groups);
    expect(JSON.stringify(main.groups)).toMatch(/king-black-dragon|vetion|callisto/);
    expect(named).not.toMatch(/king-black-dragon|vetion|callisto/);
    expect(withoutPrices.groups.length).toBeGreaterThan(0);
  });
});
