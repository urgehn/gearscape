// The one timer that keeps an open view in step with the clock (renderer/renewal.js), over the real
// loader: which views it renews, how often, and that there is never more than one of it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RELOAD_DELAY_MS, createLoader } from '../../src/renderer/loader.js';
import { RENEW_MS, createRenewal } from '../../src/renderer/renewal.js';
import { readSource } from './styles.js';

const NOW = 1_800_000_000_000;

describe('createRenewal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // The loader, the renewal and the window as renderer/index.js puts them together.
  function setup() {
    const shows = [];
    const errors = [];
    const page = { hidden: false, busy: false };
    let renewal = null;
    const loader = createLoader({ api: {}, show: (safe, force) => {
      if (!force && renewal.defers()) return;
      shows.push(safe);
      renewal.drawn();
    }, showLoading: () => {}, showError: (view, error) => errors.push(error.message) });
    renewal = createRenewal({ loader, isHidden: () => page.hidden, isBusy: () => page.busy });
    const view = (id, renews) => ({ id, ...(renews === undefined ? {} : { renews }), load: vi.fn(async () => id), render: (data, state) => `${data}@${state.now - NOW}` });
    const open = async (shown) => {
      const done = loader.navigate(shown, {});
      renewal.navigated();
      await done;
    };
    const hide = (hidden) => {
      page.hidden = hidden;
      renewal.visibilityChanged();
    };
    return { shows, errors, page, loader, renewal, view, open, hide };
  }

  it('loads a view that renews again and again while it is open, more than once a minute', async () => {
    const { shows, view, open } = setup();
    const trading = view('trading', true);
    await open(trading);

    expect(RENEW_MS).toBeLessThan(60_000);
    await vi.advanceTimersByTimeAsync(4 * RENEW_MS);

    expect(shows).toEqual([0, 1, 2, 3, 4].map((n) => `trading@${n * RENEW_MS}`));
    expect(vi.getTimerCount()).toBe(1);
  });

  it('leaves a view that does not renew alone, with no timer running', async () => {
    const { view, open } = setup();
    for (const plain of [view('bank'), view('quests', false)]) {
      await open(plain);
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(10 * RENEW_MS);
      expect(plain.load).toHaveBeenCalledTimes(1);
    }
  });

  it('stops when the view is left', async () => {
    const { view, open } = setup();
    const trading = view('trading', true);
    const bank = view('bank');
    await open(trading);
    await open(bank);

    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(10 * RENEW_MS);
    expect(trading.load).toHaveBeenCalledTimes(1);
    expect(bank.load).toHaveBeenCalledTimes(1);
  });

  it('runs once, however often the view is opened', async () => {
    const { view, open } = setup();
    const trading = view('trading', true);
    const bank = view('bank');
    for (let round = 0; round < 5; round += 1) {
      await open(trading);
      await open(trading);
      await open(bank);
    }
    await open(trading);
    expect(vi.getTimerCount()).toBe(1);

    trading.load.mockClear();
    await vi.advanceTimersByTimeAsync(3 * RENEW_MS);
    expect(trading.load).toHaveBeenCalledTimes(3);
  });

  it('rests while the window is hidden, and catches up once when it is seen again', async () => {
    const { shows, view, open, hide } = setup();
    const trading = view('trading', true);
    await open(trading);

    hide(true);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(20 * RENEW_MS);
    expect(trading.load).toHaveBeenCalledTimes(1);

    // Said twice, as a window that is restored and brought to the front may say it.
    hide(false);
    hide(false);
    await vi.advanceTimersByTimeAsync(RELOAD_DELAY_MS);
    expect(trading.load).toHaveBeenCalledTimes(2);
    expect(shows.at(-1)).toBe(`trading@${20 * RENEW_MS + RELOAD_DELAY_MS}`);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(RENEW_MS);
    expect(trading.load).toHaveBeenCalledTimes(3);
  });

  it('starts only once the window is seen, where the view was opened behind a hidden one', async () => {
    const { view, open, hide } = setup();
    const trading = view('trading', true);
    hide(true);
    await open(trading);
    expect(vi.getTimerCount()).toBe(0);

    hide(false);
    await vi.advanceTimersByTimeAsync(RENEW_MS);
    expect(trading.load).toHaveBeenCalledTimes(3); // opened, seen again, one renewal
  });

  it('leaves a view that does not renew alone when the window is hidden and seen again', async () => {
    const { view, open, hide } = setup();
    const bank = view('bank');
    await open(bank);
    hide(true);
    hide(false);
    await vi.advanceTimersByTimeAsync(10 * RENEW_MS);
    expect(bank.load).toHaveBeenCalledTimes(1);
  });

  it('never starts a second load beside one that takes long', async () => {
    const { view, open } = setup();
    const trading = view('trading', true);
    await open(trading);
    let finish;
    trading.load.mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve;
    }));

    await vi.advanceTimersByTimeAsync(5 * RENEW_MS);
    expect(trading.load).toHaveBeenCalledTimes(2);

    // The renewals that fell due meanwhile are answered by one more load.
    finish('late');
    await vi.advanceTimersByTimeAsync(0);
    expect(trading.load).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('passes over a turn while a dropdown is open, which a rewrite would close, and takes the next one', async () => {
    const { page, view, open } = setup();
    const trading = view('trading', true);
    await open(trading);

    page.busy = true;
    await vi.advanceTimersByTimeAsync(RENEW_MS);
    expect(trading.load).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);

    page.busy = false;
    await vi.advanceTimersByTimeAsync(RENEW_MS);
    expect(trading.load).toHaveBeenCalledTimes(2);
  });

  it('passes over one turn and no more, so that a dropdown left open stops no age for longer than a minute', async () => {
    const { page, shows, view, open } = setup();
    await open(view('trading', true));

    page.busy = true;
    await vi.advanceTimersByTimeAsync(6 * RENEW_MS);
    expect(shows).toEqual([0, 2, 4, 6].map((n) => `trading@${n * RENEW_MS}`));
    expect(2 * RENEW_MS).toBeLessThanOrEqual(60_000);
  });

  it.each([
    ['left and opened again', async ({ open }, trading, bank) => {
      await open(bank);
      await open(trading);
    }],
    ['hidden and seen again', async ({ hide }) => {
      hide(true);
      hide(false);
      await vi.advanceTimersByTimeAsync(RELOAD_DELAY_MS);
    }],
  ])('counts the turns anew where the view was %s: a dropdown opened then is not closed by the first one', async (_how, comeBack) => {
    const made = setup();
    const { page, view, open } = made;
    const trading = view('trading', true);
    await open(trading);
    page.busy = true;
    await vi.advanceTimersByTimeAsync(RENEW_MS); // passed over
    page.busy = false;
    await comeBack(made, trading, view('bank'));

    trading.load.mockClear();
    page.busy = true;
    await vi.advanceTimersByTimeAsync(RENEW_MS);
    expect(trading.load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RENEW_MS);
    expect(trading.load).toHaveBeenCalledTimes(1);
  });

  it('holds back what new data would write under an open dropdown, only where a turn is to come', async () => {
    const { page, renewal, view, open, hide } = setup();
    await open(view('trading', true));
    expect(renewal.holds()).toBe(false);
    page.busy = true;
    expect(renewal.holds()).toBe(true);
    // Nobody sees a hidden window, and no turn comes there.
    hide(true);
    expect(renewal.holds()).toBe(false);
    hide(false);

    await open(view('bank'));
    expect(renewal.holds()).toBe(false);
  });

  // A view can say until when what it shows holds good (expiresAt). It is loaded again at that time,
  // not at the turn after it.
  describe('a view whose data runs out', () => {
    const TTL = 5 * 60_000 + 7000;
    // Each load brings data that is good for TTL from then on, or what `next` says.
    function runningOut({ view }) {
      const trading = view('trading', true);
      const source = { next: () => Date.now() + TTL };
      trading.load.mockImplementation(async () => ({ until: source.next() }));
      trading.render = (data, state) => `${data.until - NOW}@${state.now - NOW}`;
      trading.expiresAt = (data) => data.until;
      return { trading, source };
    }

    it('is loaded again the moment it runs out, and by its turns before that', async () => {
      const made = setup();
      const { trading, source } = runningOut(made);
      const until = NOW + TTL;
      source.next = () => (Date.now() < until ? until : null);
      await made.open(trading);

      await vi.advanceTimersByTimeAsync(TTL - 1);
      expect(trading.load).toHaveBeenCalledTimes(1 + Math.floor(TTL / RENEW_MS));
      trading.load.mockClear();
      await vi.advanceTimersByTimeAsync(101);
      expect(trading.load).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(1);

      // Nothing is left to run out: back to the turns.
      await vi.advanceTimersByTimeAsync(RENEW_MS - 101);
      expect(trading.load).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(101);
      expect(trading.load).toHaveBeenCalledTimes(2);
    });

    // The main process judges the data by its own clock, which can be some milliseconds behind.
    it('is asked for no earlier than the main process takes it for run out', async () => {
      const made = setup();
      const { trading, source } = runningOut(made);
      source.next = () => (Date.now() < NOW + 2000 + 5 ? NOW + 2000 : null);
      await made.open(trading);

      await vi.advanceTimersByTimeAsync(2100);
      expect(trading.load).toHaveBeenCalledTimes(2);
      expect(made.shows.at(-1)).toMatch(/^-/); // drawn without a time
    });

    it('is loaded again within two seconds where it had run out by the time it was drawn', async () => {
      const made = setup();
      const { trading } = runningOut(made);
      trading.load.mockImplementationOnce(() => new Promise((resolve) => {
        setTimeout(() => resolve({ until: NOW + 10 }), 40);
      }));
      const opened = made.open(trading);
      await vi.advanceTimersByTimeAsync(40);
      await opened;

      await vi.advanceTimersByTimeAsync(2000);
      expect(trading.load).toHaveBeenCalledTimes(2);
    });

    it('is loaded again in time where it is opened just before it runs out', async () => {
      const made = setup();
      const { trading, source } = runningOut(made);
      source.next = () => (Date.now() < NOW + 2000 ? NOW + 2000 : null);
      await made.open(trading);

      await vi.advanceTimersByTimeAsync(2100);
      expect(trading.load).toHaveBeenCalledTimes(2);
    });

    it('waits a few seconds for an open dropdown then, not a whole turn', async () => {
      const made = setup();
      const { trading, source } = runningOut(made);
      source.next = () => (Date.now() < NOW + 2000 ? NOW + 2000 : null);
      await made.open(trading);
      made.page.busy = true;

      await vi.advanceTimersByTimeAsync(2100);
      expect(trading.load).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(5000);
      expect(trading.load).toHaveBeenCalledTimes(2);
    });

    it('is not loaded over and over where a load brings what has run out already', async () => {
      const made = setup();
      const { trading, source } = runningOut(made);
      source.next = () => NOW - 1;
      await made.open(trading);

      await vi.advanceTimersByTimeAsync(RENEW_MS);
      expect(trading.load.mock.calls.length).toBeLessThanOrEqual(1 + RENEW_MS / 1000);
    });

    it('starts no timer behind a hidden window', async () => {
      const made = setup();
      const { trading } = runningOut(made);
      made.hide(true);
      await made.open(trading);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('a dropdown that is opened while a load is on its way', () => {
    // again: whether data arrived during the load, before the dropdown was opened. The loader then
    // loads once more as soon as the load is done.
    async function opening({ again = false } = {}) {
      const made = setup();
      const trading = made.view('trading', true);
      await made.open(trading);
      trading.load.mockImplementation(() => new Promise((resolve) => {
        setTimeout(() => resolve('trading'), 1500);
      }));
      await vi.advanceTimersByTimeAsync(RENEW_MS + 500);
      if (again) made.loader.reload();
      made.page.busy = true;
      await vi.advanceTimersByTimeAsync(1000);
      return { ...made, trading };
    }

    it('is not closed by what the load brings, which is drawn a few seconds later', async () => {
      const { shows, page, trading } = await opening();
      expect(trading.load).toHaveBeenCalledTimes(2);
      expect(shows).toHaveLength(1);

      page.busy = false;
      await vi.advanceTimersByTimeAsync(5000 + 1500);
      expect(shows).toHaveLength(2);
      expect(vi.getTimerCount()).toBe(1);
    });

    it('is not closed by the load after it either, where data arrived meanwhile', async () => {
      const { shows, trading } = await opening({ again: true });
      await vi.advanceTimersByTimeAsync(1500 + 3000);
      expect(trading.load).toHaveBeenCalledTimes(3);
      expect(shows).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(500 + 1500);
      expect(shows).toHaveLength(2);
    });

    it('is not closed by a load that was on its way when a turn was passed over', async () => {
      const { shows, page, view, open } = setup();
      const trading = view('trading', true);
      await open(trading);
      trading.load.mockImplementationOnce(() => new Promise((resolve) => {
        setTimeout(() => resolve('trading'), RENEW_MS + 1000);
      }));
      await vi.advanceTimersByTimeAsync(RENEW_MS + 500);
      page.busy = true;
      await vi.advanceTimersByTimeAsync(RENEW_MS + 1000);
      expect(shows).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(RENEW_MS);
      expect(shows).toHaveLength(2);
    });

    it('holds it up once and no more', async () => {
      const { shows } = await opening();
      await vi.advanceTimersByTimeAsync(5000 + 1500);
      expect(shows).toHaveLength(2);
    });

    it('holds up nothing the user asked for, and no view without turns', async () => {
      const { shows, page, view, open } = setup();
      page.busy = true;
      await open(view('trading', true));
      await open(view('bank'));
      expect(shows).toHaveLength(2);
    });
  });

  it('goes on after a load that failed', async () => {
    const { shows, errors, view, open } = setup();
    const trading = view('trading', true);
    await open(trading);
    trading.load.mockRejectedValueOnce(new Error('no answer'));

    await vi.advanceTimersByTimeAsync(2 * RENEW_MS);
    expect(errors).toEqual(['no answer']);
    expect(shows.at(-1)).toBe(`trading@${2 * RENEW_MS}`);
  });
});

// renderer/index.js cannot be loaded under plain Node; the real app proves its wiring. This only
// catches a call that got lost.
describe('renderer/index.js', () => {
  const code = readSource('src/renderer/index.js').replace(/^\s*\/\/.*$/gm, '');

  it('asks the renewal before it draws what nobody asked for, and tells it of what is drawn', () => {
    expect(code).toMatch(/\n  show\(safe, force\) \{\s*if \(!force && renewal\.defers\(\)\) return;[^}]*renewal\.drawn\(\);\s*\},/);
  });

  it('tells the renewal of every navigation and of the window being hidden or seen', () => {
    expect(code.match(/createRenewal\(/g)).toHaveLength(1);
    expect(code).toContain('isHidden: () => document.hidden');
    expect(code).toContain("isBusy: () => page.content.querySelector('select:open') !== null");
    expect(code).toContain("document.addEventListener('visibilitychange', renewal.visibilityChanged)");
    expect(code).toContain("if (reloadsOn(loader.shown().view, 'data-status') && !renewal.holds()) loader.reloadSoon();");
    // One place navigates the loader, and the renewal hears of it there.
    expect(code.match(/loader\.navigate\(/g)).toHaveLength(1);
    expect(code).toMatch(/loader\.navigate\(view, state\);\s*renewal\.navigated\(\);/);
  });

  // The account on screen, not that of the data: a view that loads for the first time has none yet.
  it('loads Bank again when what its account waited for is there, and opens it for an alert that is clicked', () => {
    expect(code).toMatch(/api\.on\('portfolio-checked', \(\{ accountId \}\) => \{\s*if \(accountId !== store\.get\(\)\.account\?\.id\) return;/);
    expect(code).toContain("if (reloadsOn(loader.shown().view, 'portfolio-checked') && !renewal.holds()) loader.reloadSoon();");
    expect(code).toContain("api.on('portfolio-open', () => navigate('bank', homeOf('bank'))");
  });
});
