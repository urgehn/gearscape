// The portfolio through the engines, over the fixtures of the wiki: where the gear of an account is needed is worked out from its
// bank as every setup is, in the background, and kept for as long as nothing changed that decides it.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEngines } from '../../../src/main/engines.js';
import { createPriceGate } from '../../../src/main/market/gate.js';
import { createMarketStore } from '../../../src/main/market/store.js';
import { DEFAULT_SETTINGS } from '../../../src/main/settings.js';
import { createDatasets } from '../../../src/main/wiki/index.js';
import { emptyBook } from '../../../src/shared/portfolio/book.js';
import { addDays, dayOf } from '../../../src/shared/portfolio/days.js';
import { emptyUse } from '../../../src/shared/portfolio/use.js';
import { xpForLevel } from '../../../src/shared/skills.js';
import { playsIn } from '../../shared/market/playsIn.js';
import { WHIP, offerOf } from '../../shared/portfolio/data.js';
import * as fx from '../../shared/setup/data.js';
import { openGate } from '../market/open.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const NAMES = [
  'equipment', 'aliases', 'mapping', 'prices', 'item-index', 'gear-tables', 'monsters', 'boss-pages', 'money-making', 'combat-achievements', 'slayer-tasks',
];
const SHARK = 385;
const CLAWS = 13652;
const ROPE = 954;
const ANTIFIRE = 22209; // Extended super antifire(4)
const DHAROKS_SET = 12877;
const DRAGONFIRE_SHIELD = 11284;
const ARENA_ROBE_TOP = 27193; // Ancestral robe top (Last Man Standing)
const [BLOWPIPE, TWISTED_BOW, ARMADYL_CROSSBOW] = [12926, 20997, 11785];
const CHECKED = 'portfolio-checked';

const settle = async () => {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

let values = null;
// What a download of each dataset would have stored, as test/main/engines.test.js makes it.
function datasetValues() {
  values ??= {
    equipment: fx.equipment(),
    aliases: fx.aliases(),
    mapping: fx.mapping(),
    prices: fx.prices(),
    'item-index': { rows: fx.itemRows(), stats: { raw: fx.rawItemRows().length, noId: 0, nonNumeric: 0 } },
    'gear-tables': {
      pages: Object.fromEntries([...fx.GOLDEN.map((title) => [title, fx.pageEntry(title)]), ...fx.SLAYER_GOLDEN.map((title) => [title, fx.slayerPageEntry(title)])]),
      order: [...fx.gearTitles()],
    },
    monsters: { rows: fx.monsterRows(), categories: fx.slayerCategories(), attributesFrom: 'bucket' },
    'boss-pages': { boss: { revid: 1, timestamp: '2026-10-12T08:00:00Z', content: fx.bossWikitext() }, ladder: { revid: 2, timestamp: '2026-10-12T08:00:00Z', content: fx.ladderWikitext() } },
    'money-making': {},
    'combat-achievements': { tasks: [] },
    'slayer-tasks': fx.slayerTasksValue(),
  };
  return values;
}

const levels = (given) => Object.fromEntries(Object.entries(given).map(([skill, level]) => [skill, { level, xp: xpForLevel(level), rank: null }]));
const holding = (more = {}, bank = fx.bank('mid')) => fx.accountWith({ bank, inventory: [{ id: SHARK, qty: 5 }], equipment: [], skills: levels({ attack: 80, ranged: 80 }), ...more });
// Every combat level at `level`.
const allAt = (level) => levels(Object.fromEntries(['attack', 'strength', 'defence', 'ranged', 'magic', 'hitpoints', 'prayer', 'slayer'].map((skill) => [skill, level])));
const again = (account, sections = {}, more = {}) => ({
  ...account, ...more, revision: account.revision + 1,
  sections: { ...account.sections, ...Object.fromEntries(Object.entries(sections).map(([name, value]) => [name, { ...account.sections[name], source: 'exporter', value, at: fx.FIXTURE_NOW }])) },
});

// The engines over those values, with a portfolio in memory. without: datasets that cannot be fetched. loads: loaders in place of those of the values.
// more: what the engines are given beside or in place of that, or a function that makes it from the datasets.
function world({ accounts = [holding()], without = [], loads = {}, more = {} } = {}) {
  const clock = { now: fx.FIXTURE_NOW };
  const stored = new Map(accounts.map((account) => [account.id, account]));
  const load = (name) => loads[name] ?? (async () => {
    if (without.includes(name)) throw new Error(`Could not reach the wiki for ${name}`);
    return datasetValues()[name];
  });
  const datasets = createDatasets({
    http: {}, cache: { get: async () => null, set: async () => {} }, now: () => clock.now, defs: Object.fromEntries(NAMES.map((name) => [name, { ttlMs: DAY, load: load(name) }])),
  });
  const settings = { more: {}, get: () => ({ ...DEFAULT_SETTINGS, ...settings.more }) };
  // held: what a build waits for between its parts. late: whether the time is over at once that a page waits for one.
  const turns = { held: null, late: false };
  const yieldImpl = vi.fn(() => turns.held ?? Promise.resolve());
  const waitImpl = vi.fn(() => (turns.late ? Promise.resolve() : new Promise(() => {})));
  const emit = vi.fn();
  const gate = openGate({ datasets, pastPrices: { ask: async () => false, held: () => ({ at: clock.now, prices: {} }), state: () => 'ready' } });
  const engines = createEngines({
    gate, store: { get: (id) => stored.get(id) ?? null }, settings, tables: fx.tables(), yieldImpl, waitImpl, emit, now: () => clock.now,
    portfolioFiles: { book: { get: async () => emptyBook() }, use: { get: async () => emptyUse() } }, gearWatch: { setupsOf: () => [], leftOut: () => [] }, ...(typeof more === 'function' ? more(datasets) : more),
  });
  const [{ id }] = accounts;
  return {
    engines, portfolio: engines.portfolio, gate, datasets, settings, clock, yieldImpl, waitImpl, turns, emit, id,
    put: (account) => stored.set(account.id, account),
    account: () => stored.get(id),
    // The first copy of every dataset.
    download: () => Promise.all(NAMES.map((name) => datasets.get(name).catch(() => null))),
    async renew(name) {
      clock.now += MINUTE;
      await datasets.refresh(name);
    },
  };
}

// Waits until the page is told that a try is over.
const overIn = ({ emit }) => vi.waitFor(() => expect(emit).toHaveBeenCalled(), { timeout: 20_000, interval: 5 });

// Waits until nothing is worked out any more.
const quietIn = ({ yieldImpl }) => vi.waitFor(async () => {
  const before = yieldImpl.mock.calls.length;
  await settle();
  expect(yieldImpl.mock.calls.length).toBe(before);
}, { timeout: 20_000, interval: 5 });

// Stops every build where it is, for longer than a page waits. → go on
function holdUp({ turns }) {
  let go;
  Object.assign(turns, { late: true, held: new Promise((resolve) => { go = resolve; }) });
  return () => {
    turns.held = null;
    go();
  };
}

// An account whose needs are there, with nothing counted yet.
async function made(options) {
  const all = world(options);
  await all.download();
  await all.portfolio.view(all.id);
  await overIn(all);
  all.emit.mockClear();
  all.yieldImpl.mockClear();
  return all;
}

let said;
beforeEach(() => {
  said = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('where the gear is needed', () => {
  it('is worked out behind the page, which is told once when it is there', async () => {
    const all = world();
    await all.download();
    let go;
    all.turns.held = new Promise((resolve) => { go = resolve; });

    expect((await all.portfolio.view(all.id)).needs).toBe('waiting');
    expect((await all.portfolio.item(all.id, 'abyssal whip')).needs).toBeNull();
    await settle();
    expect(all.emit).not.toHaveBeenCalled();

    all.turns.held = null;
    go();
    await overIn(all);
    expect(all.emit.mock.calls).toEqual([[CHECKED, { accountId: all.id }]]);
    expect((await all.portfolio.view(all.id)).needs).toBe('ready');
    const { needs } = await all.portfolio.item(all.id, 'abyssal whip');
    expect(needs.length).toBeGreaterThan(0);
    for (const need of needs) expect(need).toEqual({ activityId: expect.stringMatching(/^(boss|slayer):/), name: expect.any(String), slayer: expect.any(Boolean), how: expect.stringMatching(/^(worn|brought)$/), wanted: null });
  });

  // The kings share a page, and with it one place.
  it('names the wish of the player at the place that holds the boss, the first that counts', async () => {
    const wishes = (more) => holding({ manual: { focus: null, playstyle: { preferences: {}, decisions: [], favourites: [], doing: [], ...more.playstyle }, ...more.manual } });
    const wantedOf = async ({ portfolio, id }, name) => (await portfolio.item(id, 'abyssal whip')).needs.find((need) => need.name === name).wanted;
    const accept = { ts: 1, target: 'zulrah', action: 'accept' };
    const all = await made({ accounts: [wishes({ playstyle: { favourites: ['dagannoth-rex', 'zulrah'], decisions: [accept] } })] });

    expect(await wantedOf(all, 'Dagannoth Kings')).toBe('favourite');
    expect(await wantedOf(all, 'Zulrah')).toBe('planned');
    expect(await wantedOf(all, 'Vorkath')).toBeNull();
    all.put(wishes({ playstyle: { favourites: ['dagannoth-rex'], decisions: [accept], doing: ['zulrah'] }, manual: { focus: { target: { kind: 'boss', key: 'dagannoth-prime' } } } }));
    expect(await wantedOf(all, 'Dagannoth Kings')).toBe('focus');
    expect(await wantedOf(all, 'Zulrah')).toBe('doing');
    // A goal is no boss, and the favourites from before each account had its own count until it has.
    all.put(wishes({ manual: { focus: { target: { kind: 'goal', goalId: 'quest:x' } } } }));
    all.settings.more = { favoriteBosses: ['vorkath'] };
    expect(await wantedOf(all, 'Dagannoth Kings')).toBeNull();
    expect(await wantedOf(all, 'Vorkath')).toBe('favourite');
    // None of that is a reason to work it all out again.
    await settle();
    expect(all.yieldImpl).not.toHaveBeenCalled();
  });

  it('counts only the wishes that no place covers as not checked', async () => {
    const all = await made();
    const missingOf = async () => (await all.portfolio.item(all.id, 'granite maul')).advice?.missing ?? [];

    const portfolio = { ...DEFAULT_SETTINGS.portfolio, minValue: 1 };
    all.settings.more = { favoriteBosses: ['dagannoth-rex', 'zulrah'], portfolio };
    expect((await missingOf()).length).toBeGreaterThan(0);
    expect(await missingOf()).not.toContainEqual(expect.stringContaining('could not be checked'));
    // Callisto is fought in the Wilderness.
    all.settings.more = { favoriteBosses: ['dagannoth-rex', 'callisto'], portfolio };
    expect(await missingOf()).toContainEqual('Callisto could not be checked.');
  });
});

describe('what is worked out again', () => {
  const account = () => holding({ quests: { 'Dragon Slayer II': 'IN_PROGRESS' }, activities: { Zulrah: 3 }, rlKillcount: { vorkath: 1 } });
  const inventory = (...items) => ({ inventory: { items } });
  // Whether the needs were worked out anew once the page asked. It has the new ones then, and there is nothing to tell it.
  async function isMadeAgain(all) {
    all.yieldImpl.mockClear();
    all.emit.mockClear();
    const { needs } = await all.portfolio.view(all.id);
    await quietIn(all);
    const isAgain = all.yieldImpl.mock.calls.length > 0;
    expect(needs).toBe('ready');
    expect(all.emit).not.toHaveBeenCalled();
    return isAgain;
  }

  it('is nothing while food, stacks, experience and kill counts move, as they do while the account is played', async () => {
    const all = await made({ accounts: [account()] });
    const before = all.account();
    const skills = structuredClone(before.sections.skills.value);
    skills.attack.xp += 5000;

    for (const sections of [inventory({ id: SHARK, qty: 1 }), inventory(), inventory({ id: 526, qty: 3 }), { skills }, { activities: { Zulrah: 4 } }, { rlKillcount: { vorkath: 2 } }]) {
      all.put(again(all.account(), sections));
      expect(await isMadeAgain(all), JSON.stringify(sections).slice(0, 60)).toBe(false);
    }
    await all.renew('prices');
    expect(await isMadeAgain(all)).toBe(false);
  });

  // On the way through the Wilderness it is the prices that say what may be risked.
  it('is whether there are prices, and not which', async () => {
    const wiki = { prices: null };
    const all = await made({ loads: { prices: async () => wiki.prices ?? Promise.reject(new Error('offline')) } });
    expect(await isMadeAgain(all)).toBe(false);
    wiki.prices = fx.prices();
    await all.renew('prices');
    expect(await isMadeAgain(all)).toBe(true);
    await all.renew('prices');
    expect(await isMadeAgain(all)).toBe(false);
  });

  it('is all of it when something changes that decides it', async () => {
    const all = await made({ accounts: [account()] });
    const slayer = { task: 'Hellhounds', amount: 50, master: 'Duradel', unlocks: [] };
    const carried = [{ id: CLAWS, qty: 2 }, { id: ROPE, qty: 1 }, { id: ANTIFIRE, qty: 1 }];
    const changes = {
      'new gear': () => all.put(again(all.account(), inventory({ id: CLAWS, qty: 1 }))),
      'a second one': () => all.put(again(all.account(), inventory({ id: CLAWS, qty: 2 }))),
      'an item a boss asks for': () => all.put(again(all.account(), inventory({ id: CLAWS, qty: 2 }, { id: ROPE, qty: 1 }))),
      'an item that only some setup of a boss counts on': () => all.put(again(all.account(), inventory(...carried))),
      'a level': () => all.put(again(all.account(), { skills: levels({ attack: 81, ranged: 80 }) })),
      'a quest': () => all.put(again(all.account(), { quests: { 'Dragon Slayer II': 'FINISHED' } })),
      'the quest points': () => all.put(again(all.account(), { questPoints: 200 })),
      'a diary': () => all.put(again(all.account(), { diaries: { Varrock: { easy: true, medium: false, hard: false, elite: false } } })),
      'a Combat Achievement': () => all.put(again(all.account(), { ca: { tiers: [{ name: 'Easy', completed: 3, total: 33 }] } })),
      'a Slayer task': () => all.put(again(all.account(), { slayer })),
      'another Slayer task': () => all.put(again(all.account(), { slayer: { ...slayer, task: 'Blue dragons' } })),
      'what was bought from a Slayer master': () => all.put(again(all.account(), { slayer: { ...slayer, task: 'Blue dragons', unlocks: ['Bigger and Badder'] } })),
      'a mark of the player': () => all.put({ ...all.account(), manual: { ...all.account().manual, unusable: [4151] } }),
      'an armour set, held as the set': () => all.put(again(all.account(), inventory(...carried, { id: DHAROKS_SET, qty: 1 }))),
      'a container that is not known any more': () => {
        const { equipment, ...others } = all.account().sections;
        expect(equipment.value.items).toEqual([]);
        all.put({ ...all.account(), sections: others });
      },
      'a first kill': () => all.put(again(all.account(), { activities: { Zulrah: 4, Vorkath: 1 } })),
      'the mode': () => all.put({ ...all.account(), mode: 'unknown' }),
      'the rule for the Wilderness': () => { all.settings.more = { wildernessLimit: 1234 }; },
      'the gear tables': () => all.renew('gear-tables'),
    };
    for (const [what, change] of Object.entries(changes)) {
      await change();
      expect(await isMadeAgain(all), what).toBe(true);
      expect(await isMadeAgain(all), `${what}, the second time`).toBe(false);
    }
  });

  // Potions against dragonfire are no gear, and no boss asks for them by a requirement: the setup does, for the shield it can then do without.
  it('is all of it when what the setups ask for besides gear is used up', async () => {
    const bank = [...fx.bank('late').filter(({ id }) => id !== DRAGONFIRE_SHIELD), { id: DRAGONFIRE_SHIELD, qty: 1 }];
    const isAntifire = ({ id }) => /antifire/i.test(fx.mapping()[id]?.name);
    expect(bank.filter(isAntifire).length).toBeGreaterThan(0);
    const namesOf = async ({ portfolio, id }) => (await portfolio.item(id, 'dragonfire shield')).needs.map(({ name }) => name);
    const all = await made({ accounts: [holding({ skills: allAt(90) }, bank)] });
    expect(await namesOf(all)).not.toContain('Vorkath');

    // One dose drunk is no change: the same potion is there.
    const [potion] = bank.filter(isAntifire);
    const { name } = fx.mapping()[potion.id];
    const fewer = Object.values(fx.mapping()).find((row) => row.name === name.replace('(4)', '(3)'));
    expect([name, fewer?.name]).toEqual([expect.stringMatching(/\(4\)$/), expect.stringMatching(/\(3\)$/)]);
    all.put(again(all.account(), { bank: { items: bank.map((item) => (item === potion ? { id: fewer.id, qty: item.qty } : item)) } }));
    expect(await isMadeAgain(all)).toBe(false);

    all.put(again(all.account(), { bank: { items: bank.filter((item) => !isAntifire(item)) } }));
    expect(await isMadeAgain(all)).toBe(true);
    expect(await namesOf(all)).toContain('Vorkath');
  });

  // Last Man Standing hands out gear of its own. It is not in the list of gear, and a setup takes it for the real one all the same.
  it('is all of it when something comes that is gear to a setup alone', async () => {
    const placesOf = async ({ portfolio, id }) => (await portfolio.item(id, "ahrim's robetop")).needs.length;
    const all = await made({ accounts: [holding({ skills: allAt(95) })] });
    const before = await placesOf(all);

    all.put(again(all.account(), inventory({ id: ARENA_ROBE_TOP, qty: 1 })));
    expect(await isMadeAgain(all)).toBe(true);
    expect(await placesOf(all)).toBeLessThan(before);
  });

  it('is shown as before where it takes longer than 2 seconds, and the page is told once when it is there', async () => {
    const all = await made({ accounts: [account()] });
    all.settings.more = { portfolio: { ...DEFAULT_SETTINGS.portfolio, minValue: 1 } };
    const whip = await all.portfolio.item(all.id, 'abyssal whip');
    expect(whip.needs.length).toBeGreaterThan(0);
    all.put(again(all.account(), inventory({ id: CLAWS, qty: 1 })));

    expect(all.waitImpl).not.toHaveBeenCalled();
    const go = holdUp(all);
    const claws = await all.portfolio.item(all.id, 'dragon claws');
    expect(all.waitImpl.mock.calls).toEqual([[2000]]);
    expect(claws.needs).toEqual([]);
    expect(claws.advice.missing).toContain('Which bosses need it is being checked again.');
    expect((await all.portfolio.item(all.id, 'abyssal whip')).needs).toEqual(whip.needs);
    expect(all.emit).not.toHaveBeenCalled();
    go();
    await overIn(all);
    expect(all.emit.mock.calls).toEqual([[CHECKED, { accountId: all.id }]]);
    expect((await all.portfolio.item(all.id, 'dragon claws')).needs.length).toBeGreaterThan(0);
  });

  describe('once the better weapon is sold', () => {
    const today = dayOf(fx.FIXTURE_NOW);
    const bows = [BLOWPIPE, TWISTED_BOW, ARMADYL_CROSSBOW];
    // Watched for 60 days and seen in use on none of them, with a fight on each.
    const since = Array.from({ length: 60 }, (_, ago) => addDays(today, ago - 59));
    const unused = { ...emptyUse(), days: since, fights: since, bankDays: since, items: Object.fromEntries(bows.map((id) => [id, { first: since[0], gone: null, worn: [], fight: [], carried: [] }])) };
    const bank = bows.map((id) => ({ id, qty: 1 }));
    const watched = () => made({
      accounts: [holding({ skills: allAt(99) }, bank)],
      more: { portfolioFiles: { book: { get: async () => emptyBook() }, use: { get: async () => unused } } },
    });
    const sell = (all, sold) => all.put(again(all.account(), { bank: { items: bank.filter(({ id }) => id !== sold) } }));

    it('says of no gear that it could go before it is known what takes its place', async () => {
      const all = await watched();
      const before = await all.portfolio.view(all.id);
      expect(before.needs).toBe('ready');
      sell(all, BLOWPIPE);

      const go = holdUp(all);
      const during = await all.portfolio.view(all.id);
      expect(during.needs).toBe('renewing');
      expect(during.look).toEqual([]);
      for (const { advice } of Object.values(during.items)) expect(advice?.state).not.toBe('sell');
      go();
      await overIn(all);
      const after = await all.portfolio.view(all.id);
      expect(after.needs).toBe('ready');
      expect(after.items['twisted bow'].advice).toMatchObject({ state: 'keep' });
      expect(all.emit.mock.calls).toEqual([[CHECKED, { accountId: all.id }]]);
    });

    it('does not go on with what held before where the new one cannot be worked out', async () => {
      const all = await watched();
      sell(all, BLOWPIPE);
      all.turns.held = Promise.reject(new Error('planted fault'));
      all.turns.held.catch(() => {});

      expect(await all.portfolio.view(all.id)).toMatchObject({ needs: 'failed', look: [] });
      expect(await all.portfolio.item(all.id, 'twisted bow')).toMatchObject({ needs: null, advice: { state: 'review', missing: expect.arrayContaining(["Which bosses need it isn't known yet."]) } });

      // What held before holds again once the bank is as it was.
      all.put(again(all.account(), { bank: { items: bank } }));
      expect((await all.portfolio.view(all.id)).needs).toBe('ready');
      expect(all.emit).not.toHaveBeenCalled();
    });
  });

  it('is never that of another account', async () => {
    const other = { ...holding(), id: 'hash:2' };
    const all = await made({ accounts: [account(), other] });

    expect((await all.portfolio.view('hash:2')).needs).toBe('waiting');
    await overIn(all);
    expect(all.emit.mock.calls).toEqual([[CHECKED, { accountId: 'hash:2' }]]);
    for (const id of [all.id, 'hash:2']) expect((await all.portfolio.view(id)).needs).toBe('ready');
  });
});

describe('where the needs cannot be told', () => {
  it('is while the bank was never read', async () => {
    const all = world({ accounts: [fx.accountWith({ inventory: [], equipment: [{ id: 4151, qty: 1 }] })] });
    await all.download();
    expect((await all.portfolio.view(all.id)).needs).toBe('off');
  });

  it('is without the data: failed where it could not be fetched, else on its way, and no build is tried', async () => {
    const offline = world({ without: ['gear-tables'] });
    await offline.download();
    expect((await offline.portfolio.view(offline.id)).needs).toBe('failed');

    // What cannot be fetched there is no part of it.
    const slow = world({ without: ['combat-achievements'], loads: { monsters: () => new Promise(() => {}) } });
    await Promise.all(NAMES.filter((name) => name !== 'monsters').map((name) => slow.datasets.get(name).catch(() => null)));
    expect(await slow.portfolio.view(slow.id)).toMatchObject({ needs: 'waiting', items: { 'abyssal whip': { value: expect.any(Number) } } });
    await settle();
    for (const all of [offline, slow]) for (const spy of [all.yieldImpl, all.emit]) expect(spy).not.toHaveBeenCalled();
  });

  it('is after a build that failed, which is not tried again at once', async () => {
    const all = world();
    await all.download();
    all.turns.held = Promise.reject(new Error('planted fault'));
    all.turns.held.catch(() => {});
    // The page asks again whenever it is told that a try is over.
    const seen = [];
    all.emit.mockImplementation(() => all.portfolio.view(all.id).then((view) => seen.push(view.needs)));

    expect((await all.portfolio.view(all.id)).needs).toBe('waiting');
    await vi.waitFor(() => expect(seen).toEqual(['failed']), { timeout: 20_000, interval: 5 });
    await settle();
    expect(all.emit).toHaveBeenCalledTimes(1);
    expect(said.mock.calls).toEqual([['Could not work out where the gear is needed:', 'planted fault']]);

    all.turns.held = null;
    all.clock.now += 9 * MINUTE;
    expect((await all.portfolio.view(all.id)).needs).toBe('failed');
    all.clock.now += 2 * MINUTE;
    expect((await all.portfolio.view(all.id)).needs).toBe('waiting');
    await vi.waitFor(() => expect(seen).toEqual(['failed', 'ready']), { timeout: 20_000, interval: 5 });
  });
});

describe('where the gear is needed, and the prices', () => {
  it('is asked for by nobody whose market is not the main game, and is there again at once in it', async () => {
    const all = await made();
    all.gate.set('unknown');
    expect((await all.portfolio.view(all.id)).needs).toBe('off');
    await quietIn(all);
    all.yieldImpl.mockClear();
    all.gate.set('main');
    expect((await all.portfolio.view(all.id)).needs).toBe('ready');
    expect(all.yieldImpl).not.toHaveBeenCalled();
  });
});

describe('the engines without the parts of the portfolio', () => {
  it('still answer, and keep nothing that is recorded', async () => {
    const all = world({ more: { portfolioFiles: undefined, gearWatch: undefined, emit: undefined } });
    await all.download();

    const view = await all.portfolio.view(all.id);
    expect(view).toMatchObject({ premium: true, needs: 'waiting', unread: [], watch: { state: 'never', leftOut: null, otherSave: false, keptOut: [] }, totals: { paid: null } });
    expect(view.bank).toBe(await all.engines.bank(all.id));
    expect(await all.portfolio.record(all.id, { side: 'buy', itemId: CLAWS, quantity: 1, price: 5, day: null })).toEqual({ error: 'not-saved' });
  });
});

describe('what the player leaves out', () => {
  // A book in memory, with one purchase of a whip that GearScape saw.
  const whip = { ...offerOf(WHIP, 1, 2_000_000, dayOf(fx.FIXTURE_NOW - 5 * DAY)), inSlot: false };
  const bookFile = () => {
    const file = { content: { ...emptyBook(), offers: [whip] } };
    file.get = async () => file.content;
    file.change = vi.fn(async (_account, fn) => {
      file.content = (await fn(file.content, {})).book;
    });
    return file;
  };
  const filesOf = (book) => ({ book, use: { get: async () => emptyUse() } });
  const PAST = { ask: async () => false, held: () => ({ at: fx.FIXTURE_NOW, prices: {} }), state: () => 'ready' };

  let dir;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-left-out-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it('does not count as a change of market', async () => {
    const onChange = vi.fn();
    const markets = createMarketStore({ dir, onChange, now: () => fx.FIXTURE_NOW });
    const player = { id: holding().id, rsn: 'Test Main' };
    await markets.change(player, () => playsIn(fx.FIXTURE_NOW, ['main']));
    const book = bookFile();
    const all = await made({ more: (datasets) => ({
      gate: createPriceGate({
        datasets, timeseries: { get: async () => null, held: () => null }, pastPrices: PAST, marketOf: markets.marketOf, stampOf: markets.stampOf, viewOf: () => ({ market: 'main' }),
      }),
      marketFile: markets.held, changeMarket: (id, fn) => markets.change({ ...player, id }, fn), portfolioFiles: filesOf(book),
    }) });
    const upgrades = await all.engines.upgrades(all.id);
    await quietIn(all);
    for (const spy of [onChange, all.yieldImpl]) spy.mockClear();
    expect((await all.portfolio.view(all.id)).totals.paid).toBe(2_000_000);

    for (const [counted, paid] of [['no', null], ['auto', 2_000_000], ['no', null]]) {
      expect(await all.portfolio.count(all.id, { id: whip.id, counted })).toEqual({ ok: true });
      expect((await all.portfolio.view(all.id)).totals.paid, counted).toBe(paid);
      expect(await all.engines.upgrades(all.id)).toBe(upgrades);
    }
    expect(markets.held(all.id).records[whip.id].leftOut).toBe(fx.FIXTURE_NOW);
    await quietIn(all);
    for (const spy of [onChange, all.yieldImpl]) expect(spy).not.toHaveBeenCalled();

    // What a change of market does, so that this can be told from none.
    await markets.change(player, () => playsIn(fx.FIXTURE_NOW, ['main'], ['hardcore', fx.FIXTURE_NOW - DAY]));
    await all.engines.upgrades(all.id);
    for (const spy of [onChange, all.yieldImpl]) expect(spy).toHaveBeenCalled();
  });

  it('is not left out by engines that cannot write down when it was', async () => {
    const book = bookFile();
    const { portfolio, id } = world({ more: { portfolioFiles: filesOf(book) } });
    expect(await portfolio.count(id, { id: whip.id, counted: 'no' })).toEqual({ error: 'not-saved' });
    expect(book.change).not.toHaveBeenCalled();
    expect(said.mock.calls).toEqual([['Could not store a change of the portfolio:', 'unknown']]);
  });

  it('is handed out with the rest of the book, each offer with how sure Bank is of it', async () => {
    const { portfolio, id } = world({ more: { portfolioFiles: filesOf(bookFile()) } });
    expect(await portfolio.marked(id)).toEqual([{ ...whip, mark: 'confirmed' }]);
  });
});

describe('what is said of the newest snapshot', () => {
  const OTHER = { why: 'two-names', canClaim: true, isKnown: true, name: 'Test Main' };
  const savesOf = (more) => ({ isOther: () => false, keptOut: () => [], claim: async () => false, unclaim: async () => false, ...more });

  it('reaches the page, for the account it is of', async () => {
    const other = { ...holding(), id: 'hash:2' };
    const all = world({ accounts: [holding(), other], more: {
      gearWatch: { setupsOf: () => [], leftOut: (id) => (id === 'hash:2' ? ['combat'] : []) },
      saves: savesOf({ isOther: (id) => id === 'hash:2' && OTHER, keptOut: (id) => (id === 'hash:2' ? ['bank'] : []) }),
    } });
    await all.download();
    expect((await all.portfolio.view(all.id)).watch).toMatchObject({ leftOut: [], otherSave: false, keptOut: [] });
    expect((await all.portfolio.view('hash:2')).watch).toMatchObject({ leftOut: ['combat'], otherSave: OTHER, keptOut: ['bank'] });
  });

  it('is corrected by the player there, and that taken back', async () => {
    const [claim, unclaim] = [vi.fn(async (id) => id === 'hash:1'), vi.fn(async (id) => id === 'hash:2')];
    const all = world({ more: { saves: savesOf({ claim, unclaim }) } });
    expect(await all.portfolio.ownSave('hash:1')).toEqual({ ok: true });
    expect(await all.portfolio.ownSave('hash:2')).toEqual({ error: 'not-now' });
    expect(claim.mock.calls).toEqual([['hash:1'], ['hash:2']]);
    expect(await all.portfolio.ownSave('hash:1', { isOwn: false })).toEqual({ error: 'not-now' });
    expect(await all.portfolio.ownSave('hash:2', { isOwn: false })).toEqual({ ok: true });
    expect(unclaim.mock.calls).toEqual([['hash:1'], ['hash:2']]);
    // Where nobody judges whose save it is, there is nothing to correct.
    for (const isOwn of [true, false]) expect(await world().portfolio.ownSave('hash:1', { isOwn })).toEqual({ error: 'not-now' });
  });
});

describe('a purchase that is written down', () => {
  it('is not turned away as none of gear while the item data is not there', async () => {
    const purchase = { side: 'buy', itemId: CLAWS, quantity: 1, price: 5, day: null };
    for (const name of ['mapping', 'equipment']) {
      const all = world({ without: [name] });
      await all.download();
      expect(await all.portfolio.record(all.id, purchase), name).toEqual({ error: 'no-data' });
    }
    const all = world();
    await all.download();
    expect(await all.portfolio.record(all.id, { ...purchase, itemId: SHARK })).toEqual({ error: 'no-item' });
  });
});

describe('isGear', () => {
  it('tells gear from the rest once the item data is held, and does not wait for it', async () => {
    const { engines, datasets } = world({ without: ['prices'] });
    expect(await engines.isGear()).toBeNull();
    await datasets.get('equipment');

    const isGear = await engines.isGear();
    expect([4151, CLAWS, SHARK, 995, 999_999].map(isGear)).toEqual([true, true, false, false, false]);
  });
});

describe('skilling tools', () => {
  it('are known from the table of the skills, and gear that is worn for a fight as well is none', async () => {
    const bank = [11920, 6739, 1712, 4151].map((id) => ({ id, qty: 1 })); // Dragon pickaxe, Dragon axe, Amulet of glory(4), Abyssal whip
    const all = await made({ accounts: [holding({}, bank)] });
    const { items } = await all.portfolio.view(all.id);
    const lacks = Object.fromEntries(Object.entries(items).map(([key, { use }]) => [key, use.lacks]));
    expect(lacks).toMatchObject({ 'dragon pickaxe': 'skilling', 'dragon axe': 'skilling' });
    for (const key of ['amulet of glory', 'abyssal whip']) expect(lacks[key]).not.toBe('skilling');
  });
});
