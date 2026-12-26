// The portfolio through the engines, over the fixtures of the wiki: where the gear of an account is needed is worked out from its
// bank as every setup is, in the background, and kept for as long as nothing changed that decides it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEngines } from '../../../src/main/engines.js';
import { DEFAULT_SETTINGS } from '../../../src/main/settings.js';
import { createDatasets } from '../../../src/main/wiki/index.js';
import { emptyBook } from '../../../src/shared/portfolio/book.js';
import { emptyUse } from '../../../src/shared/portfolio/use.js';
import { xpForLevel } from '../../../src/shared/skills.js';
import * as fx from '../../shared/setup/data.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const NAMES = [
  'equipment', 'aliases', 'mapping', 'prices', 'item-index', 'gear-tables', 'monsters', 'boss-pages', 'money-making', 'combat-achievements', 'slayer-tasks',
];
const SHARK = 385;
const CLAWS = 13652;
const ROPE = 954;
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
const again = (account, sections = {}, more = {}) => ({
  ...account, ...more, revision: account.revision + 1,
  sections: { ...account.sections, ...Object.fromEntries(Object.entries(sections).map(([name, value]) => [name, { ...account.sections[name], source: 'exporter', value, at: fx.FIXTURE_NOW }])) },
});

// The engines over those values, with a portfolio in memory. without: datasets that cannot be fetched. loads: loaders in place of those of the values.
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
  const turns = { held: null };
  const yieldImpl = vi.fn(() => turns.held ?? Promise.resolve());
  const emit = vi.fn();
  const engines = createEngines({
    datasets, store: { get: (id) => stored.get(id) ?? null }, settings, tables: fx.tables(), yieldImpl, emit, now: () => clock.now,
    pastPrices: { ask: async () => false, held: () => ({ at: clock.now, prices: {} }), state: () => 'ready' },
    portfolioFiles: { book: { get: async () => emptyBook() }, use: { get: async () => emptyUse() } }, gearWatch: { setupsOf: () => [], leftOut: () => [] }, ...more,
  });
  const [{ id }] = accounts;
  return {
    engines, portfolio: engines.portfolio, datasets, settings, clock, yieldImpl, turns, emit, id,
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
  // Whether the needs were asked for anew once the page was. They are 'ready' all the while.
  async function isMadeAgain(all) {
    all.yieldImpl.mockClear();
    expect((await all.portfolio.view(all.id)).needs).toBe('ready');
    await settle();
    const isAgain = all.yieldImpl.mock.calls.length > 0;
    await vi.waitFor(async () => {
      const before = all.yieldImpl.mock.calls.length;
      await settle();
      expect(all.yieldImpl.mock.calls.length).toBe(before);
    }, { timeout: 20_000, interval: 5 });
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
    expect(all.emit).not.toHaveBeenCalled();
  });

  it('is all of it when something changes that decides it', async () => {
    const all = await made({ accounts: [account()] });
    const changes = {
      'new gear': () => all.put(again(all.account(), inventory({ id: CLAWS, qty: 1 }))),
      'a second one': () => all.put(again(all.account(), inventory({ id: CLAWS, qty: 2 }))),
      'an item a boss asks for': () => all.put(again(all.account(), inventory({ id: CLAWS, qty: 2 }, { id: ROPE, qty: 1 }))),
      'a level': () => all.put(again(all.account(), { skills: levels({ attack: 81, ranged: 80 }) })),
      'a quest': () => all.put(again(all.account(), { quests: { 'Dragon Slayer II': 'FINISHED' } })),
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
    // The page had an answer all along.
    expect(all.emit).not.toHaveBeenCalled();
  });

  it('is answered as before until the new one is there', async () => {
    const all = await made({ accounts: [account()] });
    all.put(again(all.account(), inventory({ id: CLAWS, qty: 1 })));

    expect((await all.portfolio.item(all.id, 'dragon claws')).needs).toEqual([]);
    await vi.waitFor(async () => expect((await all.portfolio.item(all.id, 'dragon claws')).needs.length).toBeGreaterThan(0), { timeout: 20_000, interval: 20 });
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

describe('the engines without the parts of the portfolio', () => {
  it('still answer, and keep nothing that is recorded', async () => {
    const all = world({ more: { portfolioFiles: undefined, pastPrices: undefined, gearWatch: undefined, emit: undefined } });
    await all.download();

    const view = await all.portfolio.view(all.id);
    expect(view).toMatchObject({ premium: true, month: 'failed', needs: 'waiting', unread: [], watch: { state: 'never', leftOut: null }, totals: { paid: null } });
    expect(view.bank).toBe(await all.engines.bank(all.id));
    expect(await all.portfolio.record(all.id, { side: 'buy', itemId: CLAWS, quantity: 1, price: 5, day: null })).toEqual({ error: 'not-saved' });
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
