import { describe, expect, it, vi } from 'vitest';
import { DAY_AGO, createPastPrices } from '../../../src/main/portfolio/past.js';
import { PRICES_BASE } from '../../../src/main/wiki/prices.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const NOW = Date.UTC(2026, 11, 26, 14, 37, 12);
// 30 days before, on the whole hour: 26 November at 14:00, and 8 hours to each side of it.
const BEFORE = Date.UTC(2026, 10, 26, 6) / 1000;
const MIDDLE = Date.UTC(2026, 10, 26, 14) / 1000;
const AFTER = Date.UTC(2026, 10, 26, 22) / 1000;
const WHIP = 4151;

const urlOf = (seconds) => `${PRICES_BASE}/1h?timestamp=${seconds}`;
const secondsOf = (url) => Number(url.split('timestamp=')[1]);
const averaged = (avgHighPrice, highPriceVolume, avgLowPrice, lowPriceVolume) => ({ avgHighPrice, highPriceVolume, avgLowPrice, lowPriceVolume });

// An answer of one hour in the shape of the API: a hundred items, below which it counts as broken, and the whip.
const answerOf = (seconds, whip) => ({
  timestamp: seconds,
  data: { ...Object.fromEntries(Array.from({ length: 100 }, (_, i) => [String(i + 1), averaged(100, 1, 90, 1)])), [WHIP]: whip },
});

const WHIPS = { [BEFORE]: averaged(1000, 10, 900, 20), [MIDDLE]: averaged(1100, 30, 960, 20), [AFTER]: averaged(1300, 10, 990, 20) };

function setup() {
  const clock = { now: NOW };
  const http = { getJson: vi.fn(async (url) => answerOf(secondsOf(url), WHIPS[secondsOf(url)] ?? averaged(1200, 5, 1000, 5))) };
  const asked = () => http.getJson.mock.calls.map(([url]) => secondsOf(url));
  return { clock, http, asked, past: createPastPrices({ http, now: () => clock.now }) };
}

const offline = async () => {
  throw new Error('offline');
};

describe('createPastPrices: what it asks for', () => {
  it('asks for nothing until it is asked itself', () => {
    const { past, http } = setup();

    expect(past.held()).toBeNull();
    expect(past.state()).toBe('waiting');
    expect(http.getJson).not.toHaveBeenCalled();
  });

  it('asks for the whole hour 30 days ago and those 8 hours before and after it, kept off the disk', async () => {
    const { past, http } = setup();

    await past.ask();

    expect(http.getJson.mock.calls).toEqual([BEFORE, MIDDLE, AFTER].map((seconds) => [urlOf(seconds), { noStore: true }]));
  });

  it('sends the next request only when the one before it is answered', async () => {
    const { past, http } = setup();
    let running = 0;
    let most = 0;
    http.getJson.mockImplementation(async (url) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => { setTimeout(resolve, 1); });
      running -= 1;
      return answerOf(secondsOf(url), WHIPS[secondsOf(url)]);
    });

    await past.ask();

    expect(http.getJson).toHaveBeenCalledTimes(3);
    expect(most).toBe(1);
  });
});

describe('createPastPrices: the prices of a day ago', () => {
  it('are of the whole hour a day ago and those 2 hours before and after it, asked for again after 2 hours', async () => {
    const { clock, http, asked } = setup();
    const past = createPastPrices({ http, now: () => clock.now, ...DAY_AGO });
    await past.ask();
    const middle = Date.UTC(2026, 11, 25, 14) / 1000;
    expect(asked()).toEqual([middle - 7200, middle, middle + 7200]);
    expect(past.held().prices[WHIP]).toEqual({ high: 1200, low: 1000 });
    clock.now += 2 * HOUR - 1;
    await past.ask();
    expect(http.getJson).toHaveBeenCalledTimes(3);
    clock.now += 1;
    await past.ask();
    expect(http.getJson).toHaveBeenCalledTimes(6);
  });

  it('count for nothing once they are 4 hours old', async () => {
    const { clock, http } = setup();
    const past = createPastPrices({ http, now: () => clock.now, ...DAY_AGO });
    await past.ask();
    clock.now += 4 * HOUR - 1;
    expect(past.held()).not.toBeNull();
    clock.now += 1;
    expect(past.held()).toBeNull();
  });
});

describe('createPastPrices: what it holds', () => {
  it('holds the average of the three hours by what was traded in each, and when it asked', async () => {
    const { past } = setup();

    await past.ask();

    // High: (1000 x 10 + 1100 x 30 + 1300 x 10) / 50. Low: (900 + 960 + 990) x 20 / 60.
    expect(past.held().prices[WHIP]).toEqual({ high: 1120, low: 950 });
    expect(past.held().at).toBe(NOW);
    expect(past.state()).toBe('ready');
  });

  it('counts the other two hours where one does not come', async () => {
    const { past, http } = setup();
    http.getJson.mockImplementation(async (url) => (secondsOf(url) === MIDDLE ? offline() : answerOf(secondsOf(url), WHIPS[secondsOf(url)])));

    await past.ask();

    // High: (1000 x 10 + 1300 x 10) / 20. Low: (900 + 990) x 20 / 40.
    expect(past.held().prices[WHIP]).toEqual({ high: 1150, low: 945 });
    expect(past.state()).toBe('ready');
    expect(http.getJson).toHaveBeenCalledTimes(3);
  });

  it('leaves out an hour with a broken answer, and one that is not the hour it asked for', async () => {
    const { past, http } = setup();
    http.getJson.mockImplementation(async (url) => {
      if (secondsOf(url) === BEFORE) return { data: {} };
      if (secondsOf(url) === MIDDLE) return answerOf(NOW / 1000, averaged(9000, 1000, 9000, 1000));
      return answerOf(AFTER, WHIPS[AFTER]);
    });

    await past.ask();

    expect(past.held().prices[WHIP]).toEqual({ high: 1300, low: 990 });
  });

  // The answers of a smoke run are files without a time.
  it('takes an answer that does not say which hour it is of', async () => {
    const { past, http } = setup();
    http.getJson.mockImplementation(async (url) => ({ data: answerOf(0, WHIPS[secondsOf(url)]).data }));

    await past.ask();

    expect(past.held().prices[WHIP]).toEqual({ high: 1120, low: 950 });
  });
});

describe('createPastPrices: how long it keeps them', () => {
  it('asks again after 12 hours and not before, for the hours that are 30 days ago by then', async () => {
    const { past, clock, asked } = setup();
    await past.ask();

    clock.now = NOW + 12 * HOUR - 1;
    expect(await past.ask()).toBe(false);
    expect(asked()).toHaveLength(3);

    clock.now = NOW + 12 * HOUR;
    expect(await past.ask()).toBe(true);
    expect(asked().slice(3)).toEqual([BEFORE, MIDDLE, AFTER].map((seconds) => seconds + 12 * 3600));
    expect(past.held().at).toBe(clock.now);
  });

  it('goes on holding the earlier ones while the next are on their way, and where those do not come', async () => {
    const { past, clock, http } = setup();
    await past.ask();
    clock.now = NOW + 12 * HOUR;
    http.getJson.mockImplementation(offline);

    const trying = past.ask();
    expect(past.state()).toBe('ready');
    await trying;

    expect(past.state()).toBe('ready');
    expect(past.held().prices[WHIP]).toEqual({ high: 1120, low: 950 });
    // The pause after a failure counts here too.
    await past.ask();
    expect(http.getJson).toHaveBeenCalledTimes(6);
  });

  it('lets go of them after a day: they are no longer of 30 days ago', async () => {
    const { past, clock, http } = setup();
    await past.ask();
    http.getJson.mockImplementation(offline);

    clock.now = NOW + 24 * HOUR - 1;
    expect(past.held()).not.toBeNull();
    clock.now = NOW + 24 * HOUR;
    expect(past.held()).toBeNull();
    expect(past.state()).toBe('waiting');
    await past.ask();
    expect(past.state()).toBe('failed');
  });

  it('does not trust a copy from the future, after the clock was set back', async () => {
    const { past, clock, http } = setup();
    await past.ask();

    clock.now = NOW - HOUR;
    expect(past.held()).toBeNull();
    await past.ask();
    expect(http.getJson).toHaveBeenCalledTimes(6);
    expect(past.held().at).toBe(NOW - HOUR);
  });
});

describe('createPastPrices: when nothing comes', () => {
  it('says that it failed, and does not reject', async () => {
    const { past, http } = setup();
    http.getJson.mockImplementation(offline);

    expect(await past.ask()).toBe(true);

    expect(past.state()).toBe('failed');
    expect(past.held()).toBeNull();
  });

  it('sends no request when it is asked again at once', async () => {
    const { past, http } = setup();
    http.getJson.mockImplementation(offline);
    await past.ask();

    expect(await past.ask()).toBe(false);

    expect(http.getJson).toHaveBeenCalledTimes(3);
    expect(past.state()).toBe('failed');
  });

  it('waits 10 minutes after the first failure and twice as long after each, up to 2 hours', async () => {
    const { past, clock, http } = setup();
    http.getJson.mockImplementation(offline);
    await past.ask();

    for (const minutes of [10, 20, 40, 80, 120, 120]) {
      http.getJson.mockClear();
      clock.now += minutes * MINUTE - 1;
      await past.ask();
      expect(http.getJson, `just before ${minutes} minutes`).not.toHaveBeenCalled();
      clock.now += 1;
      await past.ask();
      expect(http.getJson, `after ${minutes} minutes`).toHaveBeenCalledTimes(3);
    }
  });

  it('starts from 10 minutes again once an answer has come', async () => {
    const { past, clock, http } = setup();
    http.getJson.mockImplementation(offline);
    await past.ask();
    clock.now += 10 * MINUTE;
    await past.ask(); // the pause is 20 minutes now
    clock.now += 20 * MINUTE;
    http.getJson.mockImplementation(async (url) => answerOf(secondsOf(url), averaged(1200, 5, 1000, 5)));
    await past.ask();
    expect(past.state()).toBe('ready');

    http.getJson.mockImplementation(offline);
    clock.now += 12 * HOUR;
    await past.ask();
    http.getJson.mockClear();
    clock.now += 10 * MINUTE;
    await past.ask();
    expect(http.getJson).toHaveBeenCalledTimes(3);
  });

  it('says that it is waiting while it tries again', async () => {
    const { past, clock, http } = setup();
    http.getJson.mockImplementation(offline);
    await past.ask();
    clock.now += 10 * MINUTE;

    const trying = past.ask();
    expect(past.state()).toBe('waiting');
    await trying;
    expect(past.state()).toBe('failed');
  });

  it('is not held up by a failure from the future, after the clock was set back', async () => {
    const { past, clock, http } = setup();
    http.getJson.mockImplementation(offline);
    await past.ask();

    clock.now = NOW - HOUR;
    await past.ask();
    expect(http.getJson).toHaveBeenCalledTimes(6);
  });
});

describe('createPastPrices: several callers', () => {
  it('share one try and the promise of it', async () => {
    const { past, http } = setup();

    const first = past.ask();
    const second = past.ask();
    expect(second).toBe(first);
    expect(past.state()).toBe('waiting');
    expect(await Promise.all([first, second])).toEqual([true, true]);

    expect(http.getJson).toHaveBeenCalledTimes(3);
    // What is held answers the next one: no try, so nothing to tell a page about.
    expect(await past.ask()).toBe(false);
  });
});
