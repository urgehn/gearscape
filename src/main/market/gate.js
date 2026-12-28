// The one way to a price. The prices the app fetches are those of the main game, and the Hardcore Worlds have a Grand Exchange
// of their own. So an account has prices only while it is known to play in the main game: for one of the Hardcore Worlds, and
// for one of whom that is not known, there are none, and nothing is asked of the wiki for it.
//
// Whatever works with prices is handed this gate and none of the three sources behind it. The datasets that hold prices, or
// rest on them, throw where they are asked for without an account, so that a place that was forgotten is found by its tests.

// The datasets that hold prices of the main game. money-making gives what an hour at a boss is worth, by those prices.
export const GATED = Object.freeze(['prices', 'prices-5m', 'prices-1h', 'money-making']);

const SOURCES = { datasets: ['get', 'refresh', 'status'], timeseries: ['get', 'held'], pastPrices: ['ask', 'held', 'state'], dayPrices: ['ask', 'held', 'state'] };
const NO_DAY = Object.freeze({ ask: async () => false, held: () => null, state: () => 'waiting' });

// How often an answer is worked out where the market of the account changed during the work.
const TRIES = 3;

const noPrices = () => Object.assign(new Error('there are no prices for this account'), { code: 'no-prices' });

// datasets: createDatasets(). timeseries: createTimeseriesCache(). pastPrices: createPastPrices(). dayPrices: the same of a day
// ago (DAY_AGO); without it no fall is known.
// marketOf(accountId) → 'main' | 'hardcore' | 'unknown', stampOf(accountId) → a string that is another one after each change
//   of what counts for that account: both at once and out of memory (market/store.js). Any other market counts as unknown.
// viewOf(accountId) → what the page is told of the market.
// → { registry: the datasets without those that hold prices, which throw a TypeError there,
//     marketOf, stampOf, viewOf: as given,
//     pricesOf(accountId), settled(accountId, make): below }
export function createPriceGate({ datasets, timeseries, pastPrices, dayPrices = NO_DAY, marketOf, stampOf, viewOf }) {
  for (const [name, source] of Object.entries({ datasets, timeseries, pastPrices, dayPrices })) {
    const lacks = SOURCES[name].find((method) => typeof source?.[method] !== 'function');
    if (lacks !== undefined) throw new TypeError(`createPriceGate: ${name} must have ${lacks}()`);
  }
  for (const [name, given] of Object.entries({ marketOf, stampOf, viewOf })) {
    if (typeof given !== 'function') throw new TypeError(`createPriceGate: ${name} must be a function`);
  }

  function refuseGated(name) {
    if (GATED.includes(name)) throw new TypeError(`${name} holds prices of the main game: ask pricesOf() of an account for it`);
  }

  const registry = {
    get(name, ...options) {
      refuseGated(name);
      return datasets.get(name, ...options);
    },
    refresh(name) {
      if (typeof name !== 'string') throw new TypeError('without a name all datasets are fetched, those with prices too');
      refuseGated(name);
      return datasets.refresh(name);
    },
    status: () => datasets.status(),
    loading: (name) => typeof datasets.loading === 'function' && datasets.loading(name) === true,
  };

  // The promise is that of the try itself: what it comes to holds no price, and it tells whether two asked for the same one.
  const behind = (source, isOpen) => ({
    ask: () => (isOpen() ? source.ask() : Promise.reject(noPrices())),
    held: () => (isOpen() ? source.held() : null),
    state: () => (isOpen() ? source.state() : 'off'),
  });

  // What there is of prices for an account now:
  //   none: null where there are some, else why not: 'hardcore' or 'unknown'
  //   stamp: that of the account, for whoever keeps what was worked out from the prices
  //   read(names, options) → Promise of { [name]: { value, fetchedAt } | null } for names of GATED, options those of
  //     datasets.get(). null for the whole where there are no prices: a dataset that did not arrive is an entry of null.
  //   series: { get, held } as the timeseries have them, past and day: { ask, held, state } as the past prices have them. Without
  //     prices get() and ask() reject with an error whose code is 'no-prices', held() gives null and state() 'off'.
  // All of it holds for as long as nothing changed for the account. After a change it gives no price any more, and neither
  // does what was asked for before the change and arrives after it: whoever still needs it asks anew.
  function pricesOf(accountId) {
    const market = marketOf(accountId);
    const stamp = stampOf(accountId);
    const isOpen = () => market === 'main' && marketOf(accountId) === market && stampOf(accountId) === stamp;

    return {
      none: market === 'main' ? null : market === 'hardcore' ? 'hardcore' : 'unknown',
      stamp,
      async read(names, ...options) {
        const free = names.find((name) => !GATED.includes(name));
        if (free !== undefined) throw new TypeError(`${free} holds no prices: ask the registry for it`);
        if (!isOpen()) return null;
        const entries = await Promise.all(names.map((name) => datasets.get(name, ...options)));
        return isOpen() ? Object.fromEntries(names.map((name, i) => [name, entries[i]])) : null;
      },
      series: {
        async get(...asked) {
          if (!isOpen()) throw noPrices();
          const series = await timeseries.get(...asked);
          if (!isOpen()) throw noPrices();
          return series;
        },
        held: (...asked) => (isOpen() ? timeseries.held(...asked) : null),
      },
      past: behind(pastPrices, isOpen),
      day: behind(dayPrices, isOpen),
    };
  }

  // What make(prices) gives, with `prices` those of the account (pricesOf()). Where the market of the account, or what counts of its
  // records, changed meanwhile, the answer may hold something of both, so it is worked out anew.
  async function settled(accountId, make) {
    for (let tries = 0; tries < TRIES; tries += 1) {
      const prices = pricesOf(accountId);
      const isSettled = () => stampOf(accountId) === prices.stamp;
      try {
        const answer = await make(prices);
        if (isSettled()) return answer;
      } catch (error) {
        if (isSettled()) throw error;
      }
    }
    throw new Error('the market of the account changed at every try');
  }

  return { registry, marketOf, stampOf, viewOf, pricesOf, settled };
}
