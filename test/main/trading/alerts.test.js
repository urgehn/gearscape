import { describe, expect, it, vi } from 'vitest';
import { createTradeAlerts } from '../../../src/main/trading/alerts.js';
import { ALERT_DEFAULTS } from '../../../src/shared/trading/alerts.js';
import { TRADING_DEFAULTS } from '../../../src/shared/trading/prefs.js';

const MINUTE = 60_000;
const START = 1_800_000_000_000;
const trade = (id, over = {}) => ({
  id, name: `Item ${id}`, icon: `Item ${id}.png`, buy: 1000, sell: 1100, netPerUnit: 78, quantity: 50, capital: 50_000, roi: 0.078, expectedProfit: 100_000, potentialProfit: 150_000,
  volumePerHour: { low: 900, high: 700 }, confidence: 'high', riskLevel: { level: 'low', why: 'Both sides trade often.' }, why: ['It leaves something on each.'], ...over,
});
const drop = (id, kind = 'falling') => ({
  id, kind, name: `Item ${id}`, icon: null, fall: 0.15, before: 1000, price: 850, volumePerHour: { low: 40, high: 60 }, riskLevel: { level: 'high', why: 'It can fall again.' }, why: ['It fell.'],
  ...(kind === 'steady' ? { buy: 850, sell: 925, netPerUnit: 57, quantity: 70, capital: 59_500, roi: 0.067, potentialProfit: 3990, expectedProfit: 798 }
    : { buy: null, sell: null, netPerUnit: null, quantity: null, capital: null, roi: null, potentialProfit: null, expectedProfit: null }),
});

const sinks = (id) => ({ id, kind: 'sinking', name: `Item ${id}`, icon: null, before: 1100, price: 990, fall: 0.1, since: START });

function world({ settings = {}, trades = [trade(1)], fallen = [], sinking = [], goal, activeId = 'hash:1', market = 'main', without = [] } = {}) {
  const clock = { now: START };
  const state = { tradingAlerts: { ...ALERT_DEFAULTS, enabled: true, minutes: 15, ...settings }, tradingPrefs: { ...TRADING_DEFAULTS, ...(goal !== undefined && { minTradeProfit: goal }) }, trades, fallen, sinking, activeId, market: { 'hash:1': market, 'hash:2': market }, stamp: 'p1' };
  let tick = null;
  const setIntervalImpl = vi.fn((run, ms) => { tick = { run, ms }; return 7; });
  const clearIntervalImpl = vi.fn();
  const look = vi.fn(async () => state.trades);
  const drops = vi.fn(async () => state.fallen);
  const sinkingNow = vi.fn(async () => state.sinking);
  const notify = vi.fn(async () => true);
  const onAlert = vi.fn();
  const parts = {
    settings: { get: () => ({ tradingAlerts: state.tradingAlerts, tradingPrefs: state.tradingPrefs }) }, activeId: () => state.activeId, look, sinking: sinkingNow, drops, notify, onAlert,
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
  const told = () => notify.mock.calls.map(([{ title }]) => title);
  return { alerts, state, clock, look, drops, notify, onAlert, told, pass, setIntervalImpl, clearIntervalImpl, tick: () => tick };
}

describe('trade alerts', () => {
  it('look for trades as often as the player set, and tell of the best new one', async () => {
    const { alerts, look, notify, pass, tick } = world({ trades: [trade(1), trade(2)] });
    alerts.start();
    expect(tick().ms).toBe(MINUTE);
    await pass(1);
    expect(look).toHaveBeenCalledExactlyOnceWith('hash:1');
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toEqual({ itemId: 1, picture: 'Item 1.png', title: 'Item 1: about 100K gp expected', body: expect.stringContaining('Buy 50 at 1,000 or less, sell at 1,100') });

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

  it('are on for a player who never set anything', async () => {
    const { alerts, notify, pass, state } = world();
    state.tradingAlerts = undefined;
    alerts.start();
    await pass(1);
    expect(notify).toHaveBeenCalledTimes(1);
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

  it.each(['marketOf', 'stampOf', 'sinking', 'drops', 'onAlert'])('cannot be made without %s', (name) => {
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

  // The page shows every alert, so one that the computer would not show was told of all the same.
  it('hand every alert to the page with all its figures, shown by the computer or not, and tell of it once', async () => {
    const { alerts, notify, onAlert, pass } = world();
    notify.mockResolvedValue(false);
    alerts.start();
    await pass(31);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(onAlert).toHaveBeenCalledExactlyOnceWith('hash:1', expect.objectContaining({
      kind: 'flip', itemId: 1, icon: 'Item 1.png', at: START + MINUTE, buy: 1000, sell: 1100, netPerUnit: 78, quantity: 50, expectedProfit: 100_000, potentialProfit: 150_000, roi: 0.078,
      volumePerHour: { low: 900, high: 700 }, riskLevel: { level: 'low', why: 'Both sides trade often.' }, reason: 'It leaves something on each.',
    }));
  });

  it('do not tell of the same trade again while it stays, and do once it was gone and four hours went by', async () => {
    const { alerts, state, told, pass } = world();
    alerts.start();
    await pass(300);
    expect(told()).toHaveLength(1);
    state.trades = [];
    await pass(15);
    state.trades = [trade(1)];
    await pass(15);
    expect(told()).toHaveLength(2);
  });

  it('tell of a price that falls, never as something to buy, and again when it has steadied', async () => {
    const { alerts, state, notify, told, pass } = world({ trades: [], fallen: [drop(1)] });
    alerts.start();
    await pass(16);
    expect(told()).toEqual(['Item 1 fell 15% and is still falling']);
    expect(notify.mock.calls[0][0].body).toContain('Not a reason to buy.');
    expect(notify.mock.calls[0][0].body).not.toMatch(/Buy \d/);
    await pass(4 * 60);
    state.fallen = [drop(1, 'steady')];
    await pass(15);
    expect(told()).toEqual(['Item 1 fell 15% and is still falling', 'Item 1 has steadied after falling 15%']);
    expect(notify.mock.calls[1][0].body).toContain('A possible buy. Buy 70 at 850 or less');
  });

  it('tell of one trade, one fall and one steady price at a look at the most, the trade on top, the next ones at the next', async () => {
    const { alerts, told, pass } = world({ trades: [trade(1), trade(2)], fallen: [drop(3), drop(4), drop(5, 'steady')] });
    alerts.start();
    await pass(1);
    expect(told().map((title) => title.slice(0, 6))).toEqual(['Item 3', 'Item 5', 'Item 1']);
    await pass(15);
    expect(told().slice(3).map((title) => title.slice(0, 6))).toEqual(['Item 4', 'Item 2']);
  });

  it('tell of a good trade that brings less than the million wanted of one, but of no small one', async () => {
    const { alerts, told, pass } = world({ trades: [trade(1, { expectedProfit: 177_000 }), trade(2, { expectedProfit: 50_000 })], goal: 1_000_000 });
    alerts.start();
    await pass(40);
    expect(told()).toEqual(['Item 1: about 177K gp expected']);
  });

  it('warn at once of every recommended item that falls, on top of the rest, once each and not as a fall as well', async () => {
    const { alerts, told, pass, onAlert } = world({ trades: [trade(1)], fallen: [drop(3)], sinking: [sinks(3), sinks(4)], settings: { drops: true } });
    alerts.start();
    await pass(1);
    expect(told()).toEqual(['Item 1: about 100K gp expected', 'Item 3 is down 10% since it was recommended', 'Item 4 is down 10% since it was recommended']);
    expect(onAlert).toHaveBeenLastCalledWith('hash:1', expect.objectContaining({ kind: 'sinking', itemId: 4 }));
    await pass(30);
    expect(told()).toHaveLength(3);
  });

  it('do not look for falls where the player wants none', async () => {
    const { alerts, drops, told, pass } = world({ settings: { drops: false }, fallen: [drop(3)] });
    alerts.start();
    await pass(1);
    expect(drops).not.toHaveBeenCalled();
    expect(told()).toHaveLength(1);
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
