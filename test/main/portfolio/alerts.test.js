import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPortfolioAlerts } from '../../../src/main/portfolio/alerts.js';
import { CLAWS, M, SCYTHE, TODAY, ago, usedOf } from '../../shared/portfolio/data.js';
import { ID, MINUTE, NO_NEED, settle, world } from './world.js';

const OTHER = 'hash:2';
// A Scythe that rose by 100M within 30 days, and claws, neither of them seen in use lately: the claws were worn once.
const HELD = { bank: [[SCYTHE], [CLAWS]], inventory: [], equipment: [] };
const USE = usedOf({ [CLAWS]: { worn: [ago(38)] }, [SCYTHE]: {} });

let said;
beforeEach(() => {
  said = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

// The alerts over the real desk, whose prices of 30 days ago are there unless `cold`.
async function running({ settings = {}, cold = false, market = 'main', without = [], ...over } = {}) {
  const made = world({ held: HELD, use: USE, settings: { alerts: true, moveGp: M, ...settings }, ...over });
  const { desk, state } = made;
  const active = { id: ID, market, stamp: 'p1' };
  let tick = null;
  const setIntervalImpl = vi.fn((run, ms) => { tick = { run, ms }; return 7; });
  const clearIntervalImpl = vi.fn();
  const notable = vi.spyOn(desk, 'notable');
  const notify = vi.fn(async () => true);
  const parts = {
    settings: { get: () => ({ portfolio: state.settings }) }, activeId: () => active.id, desk, notify, now: () => state.now, setIntervalImpl, clearIntervalImpl,
    marketOf: () => active.market, stampOf: () => active.stamp,
  };
  const alerts = createPortfolioAlerts(Object.fromEntries(Object.entries(parts).filter(([name]) => !without.includes(name))));
  if (!cold) {
    await desk.view(ID);
    await settle();
  }
  alerts.start();
  // Lets the minutes go by, one turn of the timer for each.
  const pass = async (minutes) => {
    for (let i = 0; i < minutes; i += 1) {
      state.now += MINUTE;
      await tick.run();
    }
  };
  return { ...made, active, alerts, notable, notify, pass, tick: () => tick, clearIntervalImpl };
}

describe('the alerts of the gear', () => {
  it('look every 30 minutes, and put all there is to tell into one notification', async () => {
    const { notable, notify, pass, files, tick } = await running();
    expect(tick().ms).toBe(MINUTE);
    await pass(1);

    expect(notable).toHaveBeenCalledExactlyOnceWith(ID);
    expect(notify).toHaveBeenCalledExactlyOnceWith({
      title: '2 things about your gear',
      body: 'Scythe of Vitur: up 25% in 30 days, not seen in use lately (+100M)\nDragon claws: not seen in use lately (40M)',
    });
    expect(files.use.content.told).toEqual({ 'rise:scythe of vitur': TODAY, 'idle:scythe of vitur': TODAY, 'idle:dragon claws': TODAY });

    await pass(29);
    expect(notable).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(notable).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('ask for nothing at all while they are off, and look at the next minute once they are on', async () => {
    const { notable, notify, pass, state, http, needs } = await running({ settings: { alerts: false }, cold: true });
    await pass(90);
    for (const asked of [notable, notify, http.getJson, needs]) expect(asked).not.toHaveBeenCalled();

    state.settings = { ...state.settings, alerts: true };
    await pass(1);
    expect(notable).toHaveBeenCalledTimes(1);
  });

  it('tell nothing of a locked app or an ironman, and read nothing for them', async () => {
    for (const over of [{ unlocked: false }, { mode: 'ironman' }]) {
      const { notify, pass, http, needs, itemData } = await running({ ...over, cold: true });
      await pass(60);
      for (const asked of [notify, http.getJson, needs, itemData]) expect(asked).not.toHaveBeenCalled();
    }
  });

  it('ask for nothing without an account', async () => {
    const { active, notable, pass } = await running();
    active.id = null;
    await pass(60);
    expect(notable).not.toHaveBeenCalled();
  });

  it('say nothing of an account that is not in use any more once the answer is there', async () => {
    const { active, state, notify, pass, files } = await running();
    state.meanwhile = () => { active.id = OTHER; };
    await pass(1);
    expect(notify).not.toHaveBeenCalled();
    expect(files.use.content.told).toEqual({});
  });

  it.each(['unknown', 'hardcore', null])('look for nothing while the market is %s, and at once when it is the main game', async (market) => {
    const { active, notable, notify, pass } = await running({ market });
    await pass(70);
    expect(notable).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();

    active.market = 'main';
    await pass(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another market', { market: 'hardcore', stamp: 'p2' }],
    ['the same market from another time on', { stamp: 'p2' }],
    ['no known market', { market: 'unknown' }],
  ])('say nothing where the account turns out to play in %s during the look, and note nothing as told', async (_what, change) => {
    const { active, state, notify, pass, files } = await running();
    state.meanwhile = () => { Object.assign(active, change); };
    await pass(1);
    expect(notify).not.toHaveBeenCalled();
    expect(files.use.content.told).toEqual({});

    state.meanwhile = undefined;
    Object.assign(active, { market: 'main', stamp: 'p3' });
    await pass(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('say nothing where they were turned off during the look', async () => {
    const { state, notify, pass, files } = await running();
    state.meanwhile = () => { state.settings = { ...state.settings, alerts: false }; };
    await pass(1);
    expect(notify).not.toHaveBeenCalled();
    expect(files.use.content.told).toEqual({});
  });

  it.each(['marketOf', 'stampOf'])('cannot be made without %s', async (name) => {
    await expect(running({ without: [name] })).rejects.toThrow(TypeError);
  });

  it('look at the account that came into use when its turn comes', async () => {
    const { active, notable, notify, pass, accounts, change } = await running();
    change({ mode: 'ironman' });
    await pass(1);
    accounts.set(OTHER, { ...accounts.get(ID), id: OTHER, mode: 'main' });
    active.id = OTHER;
    await pass(30);
    expect(notable.mock.calls).toEqual([[ID], [OTHER]]);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('look again at the next minute while the prices of 30 days ago are not there', async () => {
    const { notable, notify, pass, state, release } = await running({ cold: true });
    state.hold = true;
    await pass(2);
    expect(notable).toHaveBeenCalledTimes(2);
    expect(notify).not.toHaveBeenCalled();

    await release();
    await pass(1);
    expect(notify).toHaveBeenCalledTimes(1);
    await pass(29);
    expect(notable).toHaveBeenCalledTimes(3);
  });

  it('do not wait for where the gear is needed, which may never be known', async () => {
    const { needs, notify, pass, state } = await running();
    state.needs = { ...NO_NEED, state: 'failed', needs: null };
    needs.mockClear();
    await pass(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(needs).not.toHaveBeenCalled();
  });

  it('do not look twice at once, and go on after a look that failed', async () => {
    const { notable, notify, pass, state, tick } = await running();
    let fail;
    notable.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
    state.now += MINUTE;
    const first = tick().run();
    state.now += 40 * MINUTE;
    await tick().run();
    expect(notable).toHaveBeenCalledTimes(1);

    fail(Object.assign(new Error('C:/somewhere/secret.json'), { code: 'EBUSY' }));
    await first;
    expect(said.mock.calls).toEqual([['Could not look for news of the gear:', 'EBUSY']]);
    await pass(1);
    expect(notable).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('look at once after the clock was set back', async () => {
    const { notable, pass, state } = await running();
    await pass(1);
    state.now -= 120 * MINUTE;
    await pass(1);
    expect(notable).toHaveBeenCalledTimes(2);
  });

  it('tell again of what could not be shown', async () => {
    const { notify, pass, files } = await running();
    notify.mockResolvedValueOnce(false);
    await pass(1);
    expect(files.use.content.told).toEqual({});
    await pass(30);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(Object.keys(files.use.content.told)).toHaveLength(3);
  });

  it('do not repeat themselves where the file cannot be written', async () => {
    const { notify, pass, state, files } = await running();
    state.full.use = 'EACCES';
    await pass(121);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(files.use.content.told).toEqual({});
    expect(said.mock.calls).toEqual([['Could not store what was told of the gear:', 'EACCES']]);
  });

  it('stop with the app, and start once', async () => {
    const { alerts, tick, clearIntervalImpl } = await running();
    const first = tick();
    alerts.start();
    expect(tick()).toBe(first);
    alerts.stop();
    alerts.stop();
    expect(clearIntervalImpl).toHaveBeenCalledExactlyOnceWith(7);
  });
});
