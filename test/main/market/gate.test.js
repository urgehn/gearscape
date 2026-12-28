import { describe, expect, it, vi } from 'vitest';
import { GATED, createPriceGate } from '../../../src/main/market/gate.js';
import { openGate } from './open.js';

const ID = '4821973650127784531';
const OTHER = '-7300125546018823941';

const copyOf = (name) => ({ value: { of: name }, fetchedAt: 1798400000000 });

// The four sources of prices, each call of them written down. `missing` are the datasets without a copy.
function sources({ missing = [] } = {}) {
  return {
    datasets: {
      get: vi.fn(async (name) => (missing.includes(name) ? null : copyOf(name))),
      refresh: vi.fn(async () => {}),
      status: vi.fn(() => [{ name: 'prices' }, { name: 'mapping' }]),
      loading: vi.fn((name) => name === 'mapping'),
    },
    timeseries: { get: vi.fn(async () => ({ timestep: 300, points: [] })), held: vi.fn(() => ({ timestep: 300, points: [] })) },
    pastPrices: { ask: vi.fn(async () => true), held: vi.fn(() => ({ at: 1, prices: {} })), state: vi.fn(() => 'ready') },
    dayPrices: { ask: vi.fn(async () => true), held: vi.fn(() => ({ at: 2, prices: {} })), state: vi.fn(() => 'renewing') },
  };
}

// A gate over accounts of which each has a market and a stamp of its own: { [id]: { market, stamp } }, which a test changes.
function gateOver(accounts, from = sources()) {
  return createPriceGate({
    ...from,
    marketOf: (id) => accounts[id]?.market,
    stampOf: (id) => accounts[id]?.stamp,
    viewOf: (id) => ({ market: accounts[id]?.market ?? 'unknown' }),
  });
}

const wasAsked = ({ datasets, timeseries, pastPrices, dayPrices }) =>
  [datasets.get, datasets.refresh, timeseries.get, timeseries.held, ...[pastPrices, dayPrices].flatMap(({ ask, held, state }) => [ask, held, state])].filter((spy) => spy.mock.calls.length > 0).length;

describe('createPriceGate', () => {
  it.each(['marketOf', 'stampOf', 'viewOf'])('throws without %s', (missing) => {
    const parts = { ...sources(), marketOf: () => 'main', stampOf: () => '', viewOf: () => null };
    expect(() => createPriceGate(parts)).not.toThrow();
    expect(() => createPriceGate({ ...parts, [missing]: undefined })).toThrow(TypeError);
    expect(() => createPriceGate({ ...parts, [missing]: undefined })).toThrow(missing);
  });

  it.each([['datasets', 'get'], ['datasets', 'refresh'], ['datasets', 'status'], ['timeseries', 'get'], ['timeseries', 'held'], ['pastPrices', 'ask'], ['pastPrices', 'held'], ['pastPrices', 'state'], ['dayPrices', 'ask'], ['dayPrices', 'held'], ['dayPrices', 'state']])(
    'throws where %s cannot %s',
    (name, method) => {
      const parts = { ...sources(), marketOf: () => 'main', stampOf: () => '', viewOf: () => null };
      expect(() => createPriceGate({ ...parts, [name]: { ...parts[name], [method]: undefined } })).toThrow(name);
      // Without the prices of a day ago no fall is known, which is no reason not to start.
      if (name !== 'dayPrices') expect(() => createPriceGate({ ...parts, [name]: undefined })).toThrow(name);
    },
  );

  it('hands on what it is asked of an account', () => {
    const gate = gateOver({ [ID]: { market: 'hardcore', stamp: 'a' } });
    expect([gate.marketOf(ID), gate.stampOf(ID), gate.viewOf(ID)]).toEqual(['hardcore', 'a', { market: 'hardcore' }]);
  });
});

describe('the registry of the gate', () => {
  it('has the four names that hold prices or rest on them', () => {
    expect(GATED).toEqual(['prices', 'prices-5m', 'prices-1h', 'money-making']);
    expect(Object.isFrozen(GATED)).toBe(true);
  });

  it.each(GATED)('throws for %s, and says which it was', (name) => {
    const from = sources();
    const { registry } = gateOver({ [ID]: { market: 'main', stamp: '' } }, from);
    for (const method of ['get', 'refresh']) {
      expect(() => registry[method](name), method).toThrow(TypeError);
      expect(() => registry[method](name), method).toThrow(name);
    }
    expect(wasAsked(from)).toBe(0);
  });

  it('fetches nothing by leaving the name out, which would be all of them', () => {
    const from = sources();
    const { registry } = gateOver({}, from);
    expect(() => registry.refresh()).toThrow(TypeError);
    expect(() => registry.refresh(null)).toThrow(TypeError);
    expect(wasAsked(from)).toBe(0);
  });

  it('answers for every other name as the registry behind it does', async () => {
    const from = sources();
    const { registry } = gateOver({}, from);
    expect(await registry.get('mapping', { wait: false })).toEqual(copyOf('mapping'));
    expect(from.datasets.get.mock.calls).toEqual([['mapping', { wait: false }]]);
    await registry.refresh('mapping');
    expect(from.datasets.refresh.mock.calls).toEqual([['mapping']]);
    // When a file was fetched, and whether one is on its way, is the same for every account and says no price.
    expect(registry.status()).toEqual([{ name: 'prices' }, { name: 'mapping' }]);
    expect([registry.loading('mapping'), registry.loading('prices')]).toEqual([true, false]);
  });

  it('knows of no download where the registry behind it does not say', () => {
    const from = sources();
    delete from.datasets.loading;
    expect(gateOver({}, from).registry.loading('mapping')).toBe(false);
  });
});

describe('the prices of an account', () => {
  it('are there for the main game', async () => {
    const from = sources();
    const prices = gateOver({ [ID]: { market: 'main', stamp: 'a' } }, from).pricesOf(ID);
    expect([prices.none, prices.stamp]).toEqual([null, 'a']);
    expect(await prices.read(['prices', 'prices-5m'], { waitAtMostMs: 5000 })).toEqual({ prices: copyOf('prices'), 'prices-5m': copyOf('prices-5m') });
    expect(from.datasets.get.mock.calls).toEqual([['prices', { waitAtMostMs: 5000 }], ['prices-5m', { waitAtMostMs: 5000 }]]);
    expect(await prices.series.get(4151, '24h', { maxAgeMs: 7 })).toEqual({ timestep: 300, points: [] });
    expect(from.timeseries.get.mock.calls).toEqual([[4151, '24h', { maxAgeMs: 7 }]]);
    expect(prices.series.held(4151, '24h', { maxAgeMs: 8 })).toEqual({ timestep: 300, points: [] });
    expect(from.timeseries.held.mock.calls).toEqual([[4151, '24h', { maxAgeMs: 8 }]]);
    expect(await prices.past.ask()).toBe(true);
    expect([prices.past.held(), prices.past.state()]).toEqual([{ at: 1, prices: {} }, 'ready']);
  });

  // The last two are what a fault elsewhere would give. Neither may open the gate.
  it.each([
    ['one of the Hardcore Worlds', { market: 'hardcore', stamp: 'a' }, 'hardcore'],
    ['one that is not known', { market: 'unknown', stamp: 'a' }, 'unknown'],
    ['one nobody has heard of', undefined, 'unknown'],
    ['a word that is no market', { market: 'Main', stamp: 'a' }, 'unknown'],
    ['a market that is null', { market: null, stamp: 'a' }, 'unknown'],
  ])('are not there for %s, and nothing is asked of the wiki', async (_who, account, none) => {
    const from = sources();
    const prices = gateOver({ [ID]: account }, from).pricesOf(ID);
    expect(prices.none).toBe(none);
    expect(await prices.read(['prices'])).toBeNull();
    expect(prices.series.held(4151, '24h')).toBeNull();
    expect([prices.past.held(), prices.past.state()]).toEqual([null, 'off']);
    await expect(prices.series.get(4151, '24h')).rejects.toMatchObject({ code: 'no-prices' });
    await expect(prices.past.ask()).rejects.toMatchObject({ code: 'no-prices' });
    expect(wasAsked(from)).toBe(0);
  });

  it('are those of the account that is asked for, whoever was asked for before', async () => {
    const gate = gateOver({ [ID]: { market: 'main', stamp: 'a' }, [OTHER]: { market: 'hardcore', stamp: 'a' } });
    for (let turn = 0; turn < 3; turn += 1) {
      expect(await gate.pricesOf(ID).read(['prices'])).toEqual({ prices: copyOf('prices') });
      expect(await gate.pricesOf(OTHER).read(['prices'])).toBeNull();
    }
  });

  it('that were not downloaded are told from those that are withheld', async () => {
    const prices = gateOver({ [ID]: { market: 'main', stamp: 'a' } }, sources({ missing: ['prices'] })).pricesOf(ID);
    expect(prices.none).toBeNull();
    expect(await prices.read(['prices', 'prices-1h'])).toEqual({ prices: null, 'prices-1h': copyOf('prices-1h') });
  });

  it('hold only what is a price: any other name has no market to wait for', async () => {
    const from = sources();
    const prices = gateOver({ [ID]: { market: 'main', stamp: 'a' } }, from).pricesOf(ID);
    await expect(prices.read(['prices', 'mapping'])).rejects.toThrow('mapping');
    expect(wasAsked(from)).toBe(0);
  });
});

describe('a market that changes while somebody waits', () => {
  // An account in the main game, with sources that answer when the test says so.
  function waiting() {
    const accounts = { [ID]: { market: 'main', stamp: 'a' }, [OTHER]: { market: 'main', stamp: 'a' } };
    const from = sources();
    let arrive;
    const arrived = new Promise((resolve) => { arrive = resolve; });
    from.datasets.get.mockImplementation(async (name) => { await arrived; return copyOf(name); });
    from.timeseries.get.mockImplementation(async () => { await arrived; return { timestep: 300, points: [] }; });
    return { accounts, prices: gateOver(accounts, from).pricesOf(ID), arrive, from };
  }

  it.each([
    ['to another market', { market: 'hardcore', stamp: 'b' }],
    // A main whose times were put right: which records count may be another set now.
    ['to another stamp', { market: 'main', stamp: 'b' }],
    ['to another market under the same stamp', { market: 'unknown', stamp: 'a' }],
    ['to nobody', undefined],
  ])('gives nothing of what arrives then: %s', async (_how, after) => {
    const { accounts, prices, arrive, from } = waiting();
    const read = prices.read(['prices']);
    const series = prices.series.get(4151, '24h');
    accounts[ID] = after;
    arrive();
    expect(await read).toBeNull();
    await expect(series).rejects.toMatchObject({ code: 'no-prices' });
    // What was taken out before the change is as closed from then on.
    const asked = wasAsked(from);
    expect(prices.series.held(4151, '24h')).toBeNull();
    expect([prices.past.held(), prices.past.state()]).toEqual([null, 'off']);
    await expect(prices.past.ask()).rejects.toMatchObject({ code: 'no-prices' });
    expect(wasAsked(from)).toBe(asked);
  });

  it('gives it where another account changed, and says no name and no number of an account', async () => {
    const { accounts, prices, arrive } = waiting();
    const read = prices.read(['prices']);
    accounts[OTHER] = { market: 'hardcore', stamp: 'b' };
    arrive();
    expect(await read).toEqual({ prices: copyOf('prices') });
    accounts[ID] = undefined;
    const error = await prices.past.ask().catch((failed) => failed);
    expect(error).toBeInstanceOf(Error);
    expect(`${error.message} ${error.stack}`).not.toContain(ID);
  });

  it('has the prices of a day ago of the main game alone, and none where nobody handed them in', async () => {
    const from = sources();
    const accounts = { [ID]: { market: 'main', stamp: 'a' }, [OTHER]: { market: 'hardcore', stamp: 'a' } };
    const gate = gateOver(accounts, from);
    const { day } = gate.pricesOf(ID);
    expect([await day.ask(), day.held(), day.state()]).toEqual([true, { at: 2, prices: {} }, 'renewing']);
    accounts[ID] = { market: 'unknown', stamp: 'b' };
    from.dayPrices.ask.mockClear();
    for (const closed of [day, gate.pricesOf(OTHER).day]) {
      await expect(closed.ask()).rejects.toThrow();
      expect([closed.held(), closed.state()]).toEqual([null, 'off']);
    }
    expect(from.dayPrices.ask).not.toHaveBeenCalled();

    const { dayPrices, ...older } = sources();
    const without = gateOver({ [ID]: { market: 'main', stamp: 'a' } }, older).pricesOf(ID).day;
    expect([await without.ask(), without.held()]).toEqual([false, null]);
    expect(dayPrices.ask).not.toHaveBeenCalled();
  });

  // Whoever waits for a try tells its pages once, by the promise of it.
  it('give the same promise for the same try of the past prices', () => {
    const from = sources();
    const trying = Promise.resolve(true);
    from.pastPrices.ask.mockReturnValue(trying);
    const gate = gateOver({ [ID]: { market: 'main', stamp: 'a' } }, from);
    expect([gate.pricesOf(ID).past.ask(), gate.pricesOf(ID).past.ask()].every((asked) => asked === trying)).toBe(true);
  });

  it('hands on a failure of the wiki as it is', async () => {
    const from = sources();
    from.timeseries.get.mockRejectedValue(new Error('offline'));
    await expect(gateOver({ [ID]: { market: 'main', stamp: 'a' } }, from).pricesOf(ID).series.get(4151, '24h')).rejects.toThrow('offline');
  });
});

// An answer waits at several places, and the market can change at each of them.
describe('settled, for an answer that is worked out from the prices of an account', () => {
  it('gives what was made with the prices of the account, made once', async () => {
    const gate = gateOver({ [ID]: { market: 'hardcore', stamp: 'a' } });
    const make = vi.fn(async ({ none, stamp }) => [none, stamp]);
    expect(await gate.settled(ID, make)).toEqual(['hardcore', 'a']);
    expect(make).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['gave an answer', async () => 'of both'],
    ['failed', async () => { throw new Error('the prices went'); }],
  ])('has it made anew where the market changed and it %s', async (_what, first) => {
    const accounts = { [ID]: { market: 'main', stamp: 'a' } };
    const gate = gateOver(accounts);
    const make = vi.fn(async ({ none }) => none).mockImplementationOnce(async () => {
      accounts[ID] = { market: 'hardcore', stamp: 'b' };
      return first();
    });
    expect(await gate.settled(ID, make)).toBe('hardcore');
    expect(make).toHaveBeenCalledTimes(2);
  });

  it('hands on a failure that has nothing to do with the market', async () => {
    const make = vi.fn(async () => { throw new Error('offline'); });
    await expect(gateOver({ [ID]: { market: 'main', stamp: 'a' } }).settled(ID, make)).rejects.toThrow('offline');
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('gives up after three tries, and names no account', async () => {
    const accounts = { [ID]: { market: 'main', stamp: 0 } };
    const make = vi.fn(async () => { accounts[ID] = { market: 'main', stamp: accounts[ID].stamp + 1 }; });
    const error = await gateOver(accounts).settled(ID, make).catch((failed) => failed);
    expect(error.message).toMatch(/market/);
    expect(error.message).not.toContain(ID);
    expect(make).toHaveBeenCalledTimes(3);
  });
});

describe('openGate, for the tests of what stands behind the gate', () => {
  it('turns every account round at once, with a stamp of its own for each change', async () => {
    const gate = openGate({ datasets: sources().datasets });
    const first = gate.stampOf(ID);
    expect(await gate.pricesOf(ID).read(['prices'])).toEqual({ prices: copyOf('prices') });
    gate.set('main');
    expect(gate.stampOf(ID)).toBe(first);
    gate.touch();
    const touched = gate.stampOf(ID);
    expect([touched === first, gate.marketOf(ID)]).toEqual([false, 'main']);
    gate.set('hardcore');
    expect([gate.pricesOf(ID).none, gate.viewOf(ID).market]).toEqual(['hardcore', 'hardcore']);
    gate.set('main');
    expect(gate.pricesOf(ID).none).toBeNull();
    expect([first, touched]).not.toContain(gate.stampOf(ID));
  });
});
