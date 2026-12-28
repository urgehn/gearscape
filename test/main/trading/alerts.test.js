import { describe, expect, it, vi } from 'vitest';
import { createTradeAlerts } from '../../../src/main/trading/alerts.js';
import { ALERT_DEFAULTS } from '../../../src/shared/trading/alerts.js';

const MINUTE = 60_000;
const START = 1_800_000_000_000;
const trade = (id, over = {}) => ({
  id, name: `Item ${id}`, buy: 1000, sell: 1100, quantity: 50, roi: 0.078, expectedProfit: 100_000, volumePerHour: { low: 900, high: 700 },
  profitConfidence: { level: 'high' }, fillConfidence: { level: 'high' }, confidence: 'high', freshness: { highAgeMs: MINUTE, lowAgeMs: MINUTE },
  risks: ['Prices can move before your offers fill.'], ...over,
});

function world({ settings = {}, trades = [trade(1)], activeId = 'hash:1', market = 'main', without = [] } = {}) {
  const clock = { now: START };
  const state = { tradingAlerts: { ...ALERT_DEFAULTS, enabled: true, minutes: 15, ...settings }, trades, activeId, market: { 'hash:1': market, 'hash:2': market }, stamp: 'p1' };
  let tick = null;
  const setIntervalImpl = vi.fn((run, ms) => { tick = { run, ms }; return 7; });
  const clearIntervalImpl = vi.fn();
  const look = vi.fn(async () => state.trades);
  const notify = vi.fn(async () => true);
  const parts = {
    settings: { get: () => ({ tradingAlerts: state.tradingAlerts }) }, activeId: () => state.activeId, look, notify,
    marketOf: (id) => state.market[id], stampOf: () => state.stamp,
    now: () => clock.now, setIntervalImpl, clearIntervalImpl,
  };
  const alerts = createTradeAlerts(Object.fromEntries(Object.entries(parts).filter(([name]) => !without.includes(name))));
  // Lets the minutes go by, one turn of the timer for each.
  const pass = async (minutes) => {
    for (let i = 0; i < minutes; i += 1) {
      clock.now += MINUTE;
      await tick.run();
    }
  };
  return { alerts, state, clock, look, notify, pass, setIntervalImpl, clearIntervalImpl, tick: () => tick };
}

describe('trade alerts', () => {
  it('look for trades as often as the player set, and tell of the best new one', async () => {
    const { alerts, look, notify, pass, tick } = world({ trades: [trade(1), trade(2)] });
    alerts.start();
    expect(tick().ms).toBe(MINUTE);
    await pass(1);
    expect(look).toHaveBeenCalledExactlyOnceWith('hash:1');
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toMatchObject({ itemId: 1, title: expect.stringContaining('Item 1'), body: expect.stringContaining('Buy 50') });

    await pass(14);
    expect(look).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(look).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls.map(([{ itemId }]) => itemId)).toEqual([1, 2]);
    await pass(15);
    expect(notify).toHaveBeenCalledTimes(2); // both were told of
  });

  it('ask for nothing at all while they are off', async () => {
    const { alerts, look, notify, pass, state } = world({ settings: { enabled: false } });
    alerts.start();
    await pass(120);
    expect(look).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    state.tradingAlerts = { ...state.tradingAlerts, enabled: true };
    await pass(1);
    expect(look).toHaveBeenCalledTimes(1);
  });

  it('ask for nothing without an account', async () => {
    const { alerts, look, pass } = world({ activeId: null });
    alerts.start();
    await pass(30);
    expect(look).not.toHaveBeenCalled();
  });

  it('keep what was told apart for each account', async () => {
    const { alerts, notify, pass, state } = world();
    alerts.start();
    await pass(1);
    state.activeId = 'hash:2';
    await pass(15);
    expect(notify).toHaveBeenCalledTimes(2);
    state.activeId = 'hash:1';
    await pass(15);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('say nothing for an account that is not active any more once the answer is there', async () => {
    const { alerts, notify, pass, state, look } = world();
    look.mockImplementation(async () => { state.activeId = 'hash:2'; return state.trades; });
    alerts.start();
    await pass(1);
    expect(notify).not.toHaveBeenCalled();
  });

  // The prices are those of the main game. A trade that is good there can be a loss anywhere else.
  it.each(['unknown', 'hardcore', null])('look for nothing while the market is %s, and at once when it is the main game', async (market) => {
    const { alerts, look, notify, pass, state } = world({ market });
    alerts.start();
    await pass(40);
    expect(look).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();

    state.market['hash:1'] = 'main';
    await pass(1);
    expect(look).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another market', (state) => { state.market['hash:1'] = 'hardcore'; state.stamp = 'p2'; }],
    ['the same market from another time on', (state) => { state.stamp = 'p2'; }],
    ['no known market', (state) => { state.market['hash:1'] = 'unknown'; }],
  ])('say nothing where the account turns out to play in %s during the look', async (_what, change) => {
    const { alerts, look, notify, pass, state } = world();
    look.mockImplementationOnce(async () => { change(state); return state.trades; });
    alerts.start();
    await pass(1);
    expect(notify).not.toHaveBeenCalled();
    // What was not told is not noted as told, and the turn is not used up.
    Object.assign(state, { market: { 'hash:1': 'main' }, stamp: 'p3' });
    await pass(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('say nothing where they were turned off during the look', async () => {
    const { alerts, look, notify, pass, state } = world();
    look.mockImplementationOnce(async () => { state.tradingAlerts = { ...state.tradingAlerts, enabled: false }; return state.trades; });
    alerts.start();
    await pass(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it.each(['marketOf', 'stampOf'])('cannot be made without %s', (name) => {
    expect(() => world({ without: [name] })).toThrow(TypeError);
  });

  it('do not look twice at once, and go on after a look that failed', async () => {
    const { alerts, look, notify, clock, tick, pass } = world();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    let answer;
    look.mockImplementationOnce(() => new Promise((resolve, reject) => { answer = reject; }));
    alerts.start();
    clock.now += MINUTE;
    const first = tick().run();
    clock.now += 20 * MINUTE;
    await tick().run();
    expect(look).toHaveBeenCalledTimes(1);
    answer(new Error('offline'));
    await first;
    await pass(1);
    expect(look).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it('look again at the next minute where there was nothing to judge by yet', async () => {
    const { alerts, look, notify, pass } = world();
    look.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    alerts.start();
    await pass(3);
    expect(look).toHaveBeenCalledTimes(3);
    expect(notify).toHaveBeenCalledTimes(1);
    await pass(14);
    expect(look).toHaveBeenCalledTimes(3);
  });

  it('tell again of a trade whose notification could not be shown', async () => {
    const { alerts, notify, pass } = world();
    notify.mockResolvedValueOnce(false);
    alerts.start();
    await pass(1);
    await pass(15);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('stop with the app', () => {
    const { alerts, clearIntervalImpl } = world();
    alerts.start();
    alerts.stop();
    expect(clearIntervalImpl).toHaveBeenCalledExactlyOnceWith(7);
  });

  it('can be tried out, which looks for nothing', async () => {
    const { alerts, notify, look } = world({ settings: { enabled: false } });
    expect(await alerts.test()).toBe(true);
    expect(notify).toHaveBeenCalledExactlyOnceWith({ itemId: null, title: expect.stringMatching(/test/i), body: expect.any(String) });
    expect(look).not.toHaveBeenCalled();
  });
});
