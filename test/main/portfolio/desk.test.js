import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPortfolioDesk } from '../../../src/main/portfolio/desk.js';
import { toldKeys } from '../../../src/shared/portfolio/alerts.js';
import { addDays } from '../../../src/shared/portfolio/days.js';
import {
  CLAWS, GLOVES, M, NOW, RAPIER, RING, SCYTHE, SCYTHE_EMPTY, SHARK, TODAY, WHIP, ago, at, bookOf, offerOf, tradeOf, usedOf,
} from '../../shared/portfolio/data.js';
import { ID, MINUTE, NO_NEED, playsIn, settle, world } from './world.js';

const DAY = 24 * 60 * MINUTE;
const HELD = { bank: [[SCYTHE], [CLAWS]], inventory: [], equipment: [[WHIP]] };
const full = (over) => world({
  held: HELD, book: bookOf(['buy', WHIP, 1, 1_200_000, ago(60)]), trades: [tradeOf(SCYTHE_EMPTY, 1, 450 * M, ago(30))],
  use: usedOf({ [WHIP]: { worn: [ago(1)] }, [CLAWS]: {}, [SCYTHE]: {} }), ...over,
});
const CHECKED = ['portfolio-checked', { accountId: ID }];

let said;
beforeEach(() => {
  said = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

// The page of an account that has loaded: the past prices are there.
async function ready(over) {
  const made = full(over);
  await made.desk.view(ID);
  await settle();
  made.emit.mockClear();
  return made;
}

describe('who sees what', () => {
  it('an account with premium sees all of it', async () => {
    const { desk } = await ready();
    const view = await desk.view(ID);

    expect(view).toMatchObject({ accountId: ID, today: TODAY, ironman: false, premium: true, month: 'ready', needs: 'ready', unread: [] });
    expect(view.items['scythe of vitur']).toMatchObject({ cost: { total: 450 * M }, month: { gp: 100 * M } });
    expect(view.look.map(({ key }) => key)).toEqual(['scythe of vitur', 'dragon claws']);
  });

  it.each(['ironman', 'hardcore', 'ultimate', 'group'])('for an %s account nothing about buying or selling is so much as read, unlocked or not', async (mode) => {
    for (const unlocked of [true, false]) {
      const { desk, files, ledger, needs, setupsOf, http } = full({ mode, unlocked });

      expect(await desk.view(ID)).toMatchObject({ ironman: true, premium: false, month: 'off', needs: 'off', look: [], past: [], totals: { value: 541_500_000, paid: null } });
      for (const read of [files.book.get, ledger.get, needs, setupsOf, http.getJson]) expect(read).not.toHaveBeenCalled();
    }
  });

  it('without premium neither the needs nor the past prices are asked for', async () => {
    const { desk, needs, setupsOf, http } = full({ unlocked: false });

    expect(await desk.view(ID)).toMatchObject({
      ironman: false, premium: false, month: 'off', needs: 'off', items: { 'abyssal whip': { cost: { total: 1_200_000 } }, 'scythe of vitur': { cost: { total: null, inTrades: true } } },
    });
    for (const read of [needs, setupsOf, http.getJson]) expect(read).not.toHaveBeenCalled();
  });

  it('an account whose mode is not known may trade', async () => {
    expect(await full({ mode: 'unknown' }).desk.view(ID)).toMatchObject({ ironman: false, premium: true, items: { 'abyssal whip': { cost: { total: 1_200_000 } } } });
  });

  it('an account there is none of gets null', async () => {
    const { desk } = full();
    expect(await desk.view('hash:2')).toBeNull();
    expect(await desk.item('hash:2', 'abyssal whip')).toBeNull();
    expect(await desk.notable('hash:2')).toEqual([]);
    expect(await desk.record('hash:2', { side: 'buy', itemId: WHIP, quantity: 1, price: 5, day: null })).toBeNull();
  });
});

describe('what changes while the answer is put together', () => {
  // → the view of an account to which `change` happens while its data is read.
  async function changedBy(change, over) {
    const made = full(over);
    made.state.meanwhile = () => change(made);
    return { ...made, view: await made.desk.view(ID) };
  }

  it('a licence that ends takes with it what costs premium', async () => {
    const { view, http } = await changedBy(({ state }) => { state.unlocked = false; });

    expect(view).toMatchObject({ premium: false, month: 'off', needs: 'off', look: [{ key: 'scythe of vitur', why: expect.stringMatching(/^Not seen in use on any/) }, { key: 'dragon claws' }] });
    expect(view.items['scythe of vitur']).toMatchObject({ advice: null, cost: { total: null, inTrades: true } });
    expect(http.getJson).not.toHaveBeenCalled();
  });

  it('an account that turns out to be an ironman sees nothing of trading', async () => {
    const { view } = await changedBy(({ change }) => change({ mode: 'ironman' }));
    expect(view).toMatchObject({ ironman: true, totals: { paid: null, realized: null }, items: { 'abyssal whip': { cost: null } } });
  });

  it('one that may see more by then gets it, read anew', async () => {
    const bought = await changedBy(({ state }) => { state.unlocked = true; }, { unlocked: false });
    expect(bought.view).toMatchObject({ premium: true, needs: 'ready', items: { 'scythe of vitur': { cost: { total: 450 * M } } } });

    const trading = await changedBy(({ change }) => change({ mode: 'main' }), { mode: 'ironman' });
    expect(trading.view).toMatchObject({ ironman: false, premium: true, items: { 'abyssal whip': { cost: { total: 1_200_000 } } } });
  });

  it('an account that is gone, as when it was folded into another, gets null', async () => {
    expect((await changedBy(({ accounts }) => accounts.delete(ID))).view).toBeNull();
  });
});

describe('the prices of 30 days ago', () => {
  it('are not waited for: the page is told once when they are in', async () => {
    const { desk, state, emit, release } = full();
    state.hold = true;

    expect(await desk.view(ID)).toMatchObject({ month: 'waiting', items: { 'abyssal whip': { month: null, value: 1_500_000 } } });
    expect(await desk.view(ID)).toMatchObject({ month: 'waiting' });
    expect(emit).not.toHaveBeenCalled();
    await release();
    expect(emit.mock.calls).toEqual([CHECKED]);
    expect(await desk.view(ID)).toMatchObject({ month: 'ready', items: { 'abyssal whip': { month: { gp: -500_000 } } } });
    await settle();
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('are renewed without a word while those from before serve', async () => {
    const { desk, state, emit, http, release } = await ready();
    http.getJson.mockClear();
    state.now += 13 * 60 * MINUTE;
    state.hold = true;

    expect(await desk.view(ID)).toMatchObject({ month: 'ready' });
    await release();
    expect(http.getJson).toHaveBeenCalledTimes(3);
    expect(emit).not.toHaveBeenCalled();
  });

  // The page asks again whenever it is told that a try is over.
  it('that do not come are not asked for in a circle', async () => {
    const { desk, state, emit, http } = full();
    state.offline = true;
    const seen = [];
    emit.mockImplementation(() => desk.view(ID).then((view) => seen.push(view.month)));

    expect((await desk.view(ID)).month).toBe('waiting');
    for (let i = 0; i < 5; i += 1) await settle();
    expect(seen).toEqual(['failed']);
    expect(http.getJson).toHaveBeenCalledTimes(3);

    state.now += 11 * MINUTE;
    expect((await desk.view(ID)).month).toBe('waiting');
    for (let i = 0; i < 5; i += 1) await settle();
    expect(seen).toEqual(['failed', 'failed']);
  });
});

describe('the needs of the account', () => {
  const ZULRAH = { activityId: 'boss:zulrah', name: 'Zulrah', slayer: false, how: 'worn', wanted: null };
  // The needs while they are worked out again. → finish(): that is over, and those of now are there.
  function renew(state, next = NO_NEED) {
    let resolve;
    state.needs = { state: 'renewing', needs: new Map([['dragon claws', [ZULRAH]]]), unchecked: [], done: new Promise((given) => { resolve = given; }) };
    return () => {
      state.needs = next;
      resolve(true);
    };
  }

  it('are not waited for either the first time: the page is told once when that try is over', async () => {
    const { desk, state, emit, wait } = await ready();
    let finish;
    state.needs = { state: 'waiting', needs: null, unchecked: [], done: new Promise((resolve) => { finish = () => resolve(true); }) };

    const view = await desk.view(ID);
    expect(view).toMatchObject({ needs: 'waiting', look: [], items: { 'dragon claws': { advice: { state: 'review', line: "Not seen in use lately, but which bosses need it isn't known yet." } } } });
    await desk.item(ID, 'dragon claws');
    await settle();
    expect(emit).not.toHaveBeenCalled();
    expect(wait).not.toHaveBeenCalled();

    state.needs = NO_NEED;
    finish();
    await settle();
    expect(emit.mock.calls).toEqual([CHECKED]);
    expect((await desk.view(ID)).look).toHaveLength(2);
  });

  it('are waited for while they are worked out again, and nothing is said of it where the answer has the new ones', async () => {
    const { desk, state, emit, wait } = await ready();
    const finish = renew(state);
    const answered = vi.fn((answer) => answer);
    const asked = [desk.view(ID), desk.item(ID, 'dragon claws')].map((question) => question.then(answered));
    await settle();
    expect(answered).not.toHaveBeenCalled();
    expect(wait.mock.calls).toEqual([[2000], [2000]]);

    finish();
    const [view, claws] = await Promise.all(asked);
    expect(view).toMatchObject({ needs: 'ready', items: { 'scythe of vitur': { advice: { state: 'sell' } } } });
    expect(claws.needs).toEqual([]);
    await settle();
    expect(emit).not.toHaveBeenCalled();
  });

  it('are shown as they were where that takes longer than 2 seconds, and the page is told once when it is over', async () => {
    const { desk, state, emit, runOut } = await ready();
    const finish = renew(state);
    const asked = [desk.view(ID), desk.item(ID, 'dragon claws')];
    await settle();
    runOut();

    const [view, claws] = await Promise.all(asked);
    expect(view).toMatchObject({ needs: 'renewing', look: [], items: { 'scythe of vitur': { advice: { state: 'review' } } } });
    expect(claws.needs).toEqual([ZULRAH]);
    await settle();
    expect(emit).not.toHaveBeenCalled();

    finish();
    await settle();
    expect(emit.mock.calls).toEqual([CHECKED]);
    expect(await desk.view(ID)).toMatchObject({ needs: 'ready', items: { 'scythe of vitur': { advice: { state: 'sell' } } } });
  });

  // The bank changed once more meanwhile.
  it('are waited for once: a page is not held up by one change after the other', async () => {
    const { desk, state, emit, wait } = await ready();
    const finishSecond = renew(state);
    const second = state.needs;
    const finishFirst = renew(state, second);
    const asked = desk.view(ID);
    await settle();

    finishFirst();
    expect((await asked).needs).toBe('renewing');
    expect(wait).toHaveBeenCalledTimes(1);
    expect(emit).not.toHaveBeenCalled();
    finishSecond();
    await settle();
    expect(emit.mock.calls).toEqual([CHECKED]);
  });

  it('are not waited for without looking again at who may see them', async () => {
    const waitedBy = async (change) => {
      const made = await ready();
      const finish = renew(made.state);
      const asked = made.desk.view(ID);
      await settle();
      change(made);
      finish();
      return asked;
    };
    expect(await waitedBy(({ state }) => { state.unlocked = false; })).toMatchObject({ premium: false, needs: 'off', items: { 'dragon claws': { advice: null } } });
    expect(await waitedBy(({ accounts }) => accounts.delete(ID))).toBeNull();
  });

  it('say nothing to a page while there is no try to be over', async () => {
    const { desk, state, emit } = await ready();
    for (const needs of [{ ...NO_NEED, state: 'waiting', needs: null }, { ...NO_NEED, state: 'waiting', needs: null, done: Promise.resolve(false) }]) {
      state.needs = needs;
      expect((await desk.view(ID)).needs).toBe('waiting');
      await settle();
    }
    expect(emit).not.toHaveBeenCalled();
  });

  it('come with the bosses that could not be checked', async () => {
    const { desk, state } = await ready();
    state.needs = { ...NO_NEED, needs: new Map([['dragon claws', [{ activityId: 'boss:zulrah', name: 'Zulrah', slayer: false, how: 'brought', wanted: 'favourite' }]]]), unchecked: ['Callisto'] };

    const { items } = await desk.view(ID);
    expect(items['dragon claws'].advice).toMatchObject({ state: 'keep', line: "You'd bring it for Zulrah, one of your favourites." });
    expect(items['scythe of vitur'].advice).toMatchObject({ state: 'review', line: 'Not seen in use lately, but Callisto could not be checked.' });
  });
});

describe('a file that cannot be read', () => {
  it.each(['book', 'use'])('takes the %s out of the answer, and is said once, without a path or a name', async (name) => {
    const { desk, state } = await ready();
    state.broken[name] = 'EACCES';

    expect(await desk.view(ID)).toMatchObject({ unread: [name], totals: { value: 541_500_000 } });
    await desk.view(ID);
    expect(said).toHaveBeenCalledTimes(1);
    expect(said.mock.calls[0].join(' ')).toMatch(/^Could not read [^/\\]+: EACCES$/);
    expect(said.mock.calls[0].join(' ')).not.toContain(ID);
  });

  it('where it is that of the records, asks for a look at nothing: the player may have marked it', async () => {
    const marked = { ...bookOf(), marks: { [CLAWS]: { keep: true, cost: null } } };
    for (const unlocked of [true, false]) {
      const { desk, state } = await ready({ book: marked, trades: [], unlocked });
      expect((await desk.view(ID)).look.map(({ key }) => key)).toEqual(['scythe of vitur']);
      state.broken.book = 'EACCES';
      expect((await desk.view(ID)).look).toEqual([]);
    }
  });

  it('where it is that of My Trades, leaves what the player typed', async () => {
    const { desk, state } = await ready();
    state.broken.ledger = 'newer-file';
    expect(await desk.view(ID)).toMatchObject({ unread: ['trades'], totals: { paid: 1_200_000, missing: null } });
  });
});

describe('one item', () => {
  it('comes with everything there is to say of it, the setups of RuneLite included', async () => {
    const { desk, state } = await ready();
    state.setups = [{ name: 'Zulrah', ids: [WHIP] }];

    expect(await desk.item(ID, 'abyssal whip')).toMatchObject({ accountId: ID, qty: 1, saved: ['Zulrah'], sale: { sell: 1_450_000 }, history: [{ id: 'e1' }], chart: { itemId: WHIP } });
    expect(await desk.item(ID, 'ghrazi rapier')).toBeNull();
  });

  it('has what the page may see and no more', async () => {
    expect(await full({ unlocked: false }).desk.item(ID, 'abyssal whip')).toMatchObject({ cost: { known: 1 }, advice: null, sale: null, chart: null });
    expect(await full({ mode: 'ironman' }).desk.item(ID, 'abyssal whip')).toMatchObject({ cost: null, history: [], use: { state: 'worn' } });
  });

  it('says what the plugin leaves out of its snapshots', async () => {
    const { desk, state } = full();
    state.leftOut = ['combat'];
    expect((await desk.view(ID)).watch).toMatchObject({ state: 'ready', leftOut: ['combat'], otherSave: false });
  });

  it('says that RuneLite shows another save of the account, and how that is known', async () => {
    const { desk, state } = full();
    for (const isOther of [{ why: 'world', canClaim: false, isKnown: true, name: 'Test Main' }, { why: 'first-sight', canClaim: true, isKnown: false, name: 'Test Main' }]) {
      state.isOther = isOther;
      expect((await desk.view(ID)).watch).toMatchObject({ state: 'ready', otherSave: isOther });
    }
  });

  it('says what of the newest snapshot was kept out as older than another save', async () => {
    const { desk, state } = full();
    expect((await desk.view(ID)).watch.keptOut).toEqual([]);
    state.keptOut = ['bank', 'seedVault'];
    expect((await desk.view(ID)).watch.keptOut).toEqual(['bank', 'seedVault']);
  });

  it('takes the word of the player for whose save it is, of an ironman too, and says where there is none to take it for', async () => {
    for (const mode of ['main', 'ironman']) {
      const { desk, state, saves } = full({ mode, unlocked: false });
      expect(await desk.ownSave(ID)).toEqual({ ok: true });
      expect(saves.claim).toHaveBeenCalledExactlyOnceWith(ID);
      expect(saves.unclaim).not.toHaveBeenCalled();
      state.canClaim = false;
      expect(await desk.ownSave(ID)).toEqual({ error: 'not-now' });
    }
  });

  it('takes that word back again, and says where there is none to take back', async () => {
    const { desk, state, saves } = full({ unlocked: false });
    expect(await desk.ownSave(ID, { isOwn: false })).toEqual({ ok: true });
    expect(saves.unclaim).toHaveBeenCalledExactlyOnceWith(ID);
    expect(saves.claim).not.toHaveBeenCalled();
    state.canClaim = false;
    expect(await desk.ownSave(ID, { isOwn: false })).toEqual({ error: 'not-now' });
  });
});

describe('writing down what was bought and sold', () => {
  const purchase = { side: 'buy', itemId: CLAWS, quantity: 1, price: 38 * M, day: ago(2) };

  it('keeps it, and it counts', async () => {
    const { desk, files } = full({ unlocked: false });

    expect(await desk.record(ID, purchase)).toEqual({ ok: true });
    expect(files.book.content.entries.at(-1)).toEqual({ ...purchase, id: 'n1', tax: 0, recordedAt: NOW, ofOwned: 1, ownedThen: 1, counted: 'auto' });
    expect((await desk.view(ID)).items['dragon claws'].cost).toMatchObject({ known: 1, total: 38 * M });
  });

  it('gives a purchase to those of the gear whose price was not known, and a sale to none', async () => {
    const { desk, files } = full({ held: { bank: [[SCYTHE], [CLAWS, 3]], inventory: [], equipment: [[WHIP]] }, book: bookOf(['buy', CLAWS, 1, 40 * M, ago(9)]) });
    const ofOwned = async (over) => {
      expect(await desk.record(ID, { ...purchase, ...over })).toEqual({ ok: true });
      return files.book.content.entries.at(-1).ofOwned;
    };

    expect(await ofOwned({ quantity: 5 })).toBe(2);
    expect(await ofOwned()).toBe(0);
    expect(await ofOwned({ itemId: RAPIER, side: 'sell' })).toBe(0);
    expect(await ofOwned({ itemId: WHIP, quantity: 3 })).toBe(1);
    // It has none of these.
    expect(await ofOwned({ itemId: RAPIER })).toBe(0);
    // The charged scythe is the same gear, and its price is known from My Trades.
    expect(await ofOwned({ itemId: SCYTHE_EMPTY })).toBe(0);
  });

  it('keeps how many were there when a purchase was typed, those on their way with them', async () => {
    const book = bookOf(['buy', CLAWS, 1, 40 * M, ago(9)]);
    // Another one lies bought in the Grand Exchange.
    book.offers = [{ id: 'o1', slot: 0, side: 'buy', itemId: CLAWS, listed: 41 * M, total: 1, done: 1, spent: 41 * M, tax: 0, state: 'finished', at: NOW - MINUTE, lastAt: NOW - MINUTE, begun: true, inSlot: true, closedAt: null, counted: 'auto' }];
    const { desk, files } = full({ held: { bank: [[SCYTHE], [CLAWS, 3]], inventory: [], equipment: [[WHIP]] }, book });
    const kept = async (over) => {
      expect(await desk.record(ID, { ...purchase, ...over })).toEqual({ ok: true });
      const { ofOwned, ownedThen } = files.book.content.entries.at(-1);
      return { ofOwned, ownedThen };
    };
    expect((await desk.view(ID)).items['dragon claws'].cost).toMatchObject({ known: 1, missing: 2, onTheWay: 1 });

    expect(await kept()).toEqual({ ofOwned: 1, ownedThen: 4 });
    expect(await kept({ quantity: 2 })).toEqual({ ofOwned: 1, ownedThen: 4 });
    expect(await kept({ side: 'sell' })).toEqual({ ofOwned: 0, ownedThen: 0 });
    expect(await kept({ itemId: RAPIER })).toEqual({ ofOwned: 0, ownedThen: 0 });
  });

  it('gives it to gear that only My Trades knows of where the account does not see that', async () => {
    const { desk, files } = full({ unlocked: false });
    await desk.record(ID, { ...purchase, itemId: SCYTHE_EMPTY });
    expect(files.book.content.entries.at(-1).ofOwned).toBe(1);
  });

  // Two claws are there, and one was sold before their price was typed.
  it('does not let an earlier sale use up what the ones that are there cost', async () => {
    for (const day of [null, ago(2), ago(60)]) {
      const { desk, state, accounts } = full({ held: { bank: [[CLAWS, 2]], inventory: [], equipment: [] }, book: bookOf(['sell', CLAWS, 1, 45 * M, ago(20)]) });
      const cost = async () => (await desk.view(ID)).items['dragon claws'].cost;
      await desk.record(ID, { ...purchase, quantity: 2, day });
      expect(await cost(), String(day)).toMatchObject({ known: 2, missing: 0, total: 76 * M, realized: null, soldUnknown: 1 });

      // Another one is sold: 50M, less 1M tax and the 38M it cost.
      state.now += MINUTE;
      await desk.record(ID, { ...purchase, side: 'sell', price: 50 * M, day: TODAY });
      accounts.get(ID).sections.bank.value.items = [{ id: CLAWS, qty: 1 }];
      expect(await cost(), String(day)).toMatchObject({ known: 1, missing: 0, total: 38 * M, realized: 11 * M, soldUnknown: 1 });
    }
  });

  // One of the two is lost, stands unsold in the Grand Exchange, or was sold on a phone.
  it('keeps what was earned when one of them is out of sight', async () => {
    const { desk, accounts } = full({ held: { bank: [[CLAWS, 2]], inventory: [], equipment: [] }, book: bookOf(['sell', CLAWS, 1, 40 * M, ago(5)]), trades: [] });
    await desk.record(ID, { ...purchase, quantity: 2, price: 50 * M, day: null });
    accounts.get(ID).sections.bank.value.items = [{ id: CLAWS, qty: 1 }];

    const { items, totals } = await desk.view(ID);
    expect(items['dragon claws'].cost).toMatchObject({ known: 1, total: 50 * M, unaccounted: 1, realized: null, soldUnknown: 1 });
    expect(totals.realized).toBeNull();
  });

  it('is kept also where the days of use or My Trades cannot be read', async () => {
    const { desk, state, files } = full();
    Object.assign(state.broken, { use: 'EACCES', ledger: 'EACCES' });
    expect(await desk.record(ID, purchase)).toEqual({ ok: true });
    expect(files.book.content.entries.at(-1).ofOwned).toBe(1);
  });

  it('takes the tax of a sale off by the rule of the item itself', async () => {
    const { desk, files } = full();
    await desk.record(ID, { ...purchase, side: 'sell', price: 40 * M });
    expect(files.book.content.entries.at(-1).tax).toBe(800_000);
  });

  it('refuses what is no gear, and gear that cannot be traded', async () => {
    const { desk, files } = full();

    for (const itemId of [SHARK, SCYTHE, GLOVES, 999_999, -1]) expect(await desk.record(ID, { ...purchase, itemId }), String(itemId)).toEqual({ error: 'no-item' });
    expect(files.book.change).not.toHaveBeenCalled();
    expect(await desk.record(ID, { ...purchase, itemId: SCYTHE_EMPTY })).toEqual({ ok: true });
  });

  it('says so where the list of what is traded, or that of the gear, is not there: the item is not at fault', async () => {
    const { desk, state, files } = full();
    state.mapping = null;
    expect(await desk.record(ID, purchase)).toEqual({ error: 'no-data' });
    state.mapping = undefined;
    state.index = { families: new Map(), familyOf: () => null };
    expect(await desk.record(ID, purchase)).toEqual({ error: 'no-data' });
    expect(files.book.change).not.toHaveBeenCalled();
    state.index = undefined;
    expect(await desk.record(ID, purchase)).toEqual({ ok: true });
  });

  it('says by a code why it was not kept', async () => {
    const { desk, state } = full();

    expect(await desk.record(ID, { ...purchase, quantity: 0 })).toEqual({ error: 'bad-quantity' });
    expect(await desk.record(ID, { ...purchase, price: 0 })).toEqual({ error: 'bad-price' });
    expect(await desk.record(ID, { ...purchase, day: '2027-01-01' })).toEqual({ error: 'bad-day' });
    expect(said).not.toHaveBeenCalled();

    state.full.book = 'newer-file';
    expect(await desk.record(ID, purchase)).toEqual({ error: 'newer-file' });
    state.full.book = 'ENOSPC';
    expect(await desk.record(ID, purchase)).toEqual({ error: 'not-saved' });
    expect(said.mock.calls).toEqual([['Could not store a change of the portfolio:', 'ENOSPC']]);
  });

  it('is refused to an ironman, also to one that turns out to be one during the wait', async () => {
    const iron = full({ mode: 'ironman' });
    expect(await iron.desk.record(ID, purchase)).toEqual({ ironman: true });
    expect(await iron.desk.remove(ID, { id: 'e1' })).toEqual({ ironman: true });
    expect(await iron.desk.count(ID, { id: 'e1', counted: 'no' })).toEqual({ ironman: true });
    expect(await iron.desk.mark(ID, { itemId: WHIP, keep: true })).toEqual({ ironman: true });
    expect(iron.itemData).not.toHaveBeenCalled();
    expect(iron.changeMarket).not.toHaveBeenCalled();

    const turned = full();
    turned.state.meanwhile = () => turned.change({ mode: 'group' });
    expect(await turned.desk.record(ID, purchase)).toEqual({ ironman: true });
    // Also where it would have been refused for the item.
    turned.change({ mode: 'main' });
    turned.state.meanwhile = () => turned.change({ mode: 'group' });
    expect(await turned.desk.record(ID, { ...purchase, itemId: SHARK })).toEqual({ ironman: true });
    const gone = full();
    gone.state.meanwhile = () => gone.accounts.delete(ID);
    expect(await gone.desk.record(ID, purchase)).toBeNull();
    gone.accounts.set(ID, turned.accounts.get(ID));
    gone.change({ mode: 'main' });
    gone.state.meanwhile = () => gone.accounts.delete(ID);
    expect(await gone.desk.record(ID, { ...purchase, itemId: SHARK })).toBeNull();
    for (const { files } of [iron, turned, gone]) expect(files.book.change).not.toHaveBeenCalled();
  });

  it('can be taken back, and left out of the count', async () => {
    const { desk, files } = full();

    expect(await desk.count(ID, { id: 'e1', counted: 'no' })).toEqual({ ok: true });
    expect((await desk.view(ID)).items['abyssal whip'].cost.known).toBe(0);
    expect(await desk.remove(ID, { id: 'e1' })).toEqual({ ok: true });
    expect(files.book.content.entries).toEqual([]);
    expect(await desk.remove(ID, { id: 'e1' })).toEqual({ error: 'no-entry' });
    expect(await desk.count(ID, { id: 'e1', counted: 'no' })).toEqual({ error: 'no-entry' });
  });
});

describe('what the player says of an item', () => {
  const markOf = async (desk) => (await desk.view(ID)).items['scythe of vitur'].mark;

  it('holds for its whole family, under one id of it', async () => {
    const { desk, files } = full({ book: { ...bookOf(), marks: { [SCYTHE]: { keep: true, cost: null } } } });

    expect(await desk.mark(ID, { itemId: SCYTHE_EMPTY, cost: 'drop' })).toEqual({ ok: true });
    expect(files.book.content.marks).toEqual({ [SCYTHE]: { keep: true, cost: 'drop' } });
    expect(await markOf(desk)).toEqual({ keep: true, cost: 'drop' });
  });

  // Two books of a renamed account can hold a mark under an id each.
  it('is gone from every id once it is taken back', async () => {
    const { desk, files } = full({ book: { ...bookOf(), marks: { [SCYTHE]: { keep: true, cost: null }, [SCYTHE_EMPTY]: { keep: true, cost: 'forgotten' } } } });

    await desk.mark(ID, { itemId: SCYTHE_EMPTY, keep: false });
    expect(await markOf(desk)).toEqual({ keep: false, cost: 'forgotten' });
    await desk.mark(ID, { itemId: SCYTHE_EMPTY, cost: null });
    expect(files.book.content.marks).toEqual({});
  });

  it('is taken for all gear, also what cannot be traded and while the list of what is traded is not there', async () => {
    const { desk, state, files } = full();
    expect(await desk.mark(ID, { itemId: GLOVES, keep: true })).toEqual({ ok: true });
    state.mapping = null;
    expect(await desk.mark(ID, { itemId: SCYTHE, keep: true })).toEqual({ ok: true });
    expect(files.book.content.marks).toEqual({ [GLOVES]: { keep: true, cost: null }, [SCYTHE]: { keep: true, cost: null } });
  });

  it('is refused for what is no gear, and not known to be any while the gear itself is not known', async () => {
    const { desk, state } = full();
    expect(await desk.mark(ID, { itemId: SHARK, keep: true })).toEqual({ error: 'no-item' });
    state.index = { families: new Map(), familyOf: () => null };
    expect(await desk.mark(ID, { itemId: WHIP, keep: true })).toEqual({ error: 'no-data' });
  });
});

// A Whip bought for 2M in the first slot. What came after it there is told by `over`.
const whipSeen = (id, since, over = {}) => ({ ...offerOf(WHIP, 1, 2 * M, TODAY), id, at: since, lastAt: since, inSlot: false, closedAt: since + MINUTE, ...over });
const SECOND = 1000;

describe('leaving out what GearScape saw', () => {
  const SEEN = at(ago(5));
  // The same purchase twice: the slots looked empty for a moment, and 40 seconds later it was written down as a new one.
  const TWO = [whipSeen('a', SEEN), whipSeen('b', SEEN + MINUTE + 40 * SECOND)];
  const withOffers = (offers, over) => full({ held: { bank: [[WHIP, 2]], inventory: [], equipment: [] }, trades: [], use: usedOf({}), book: { ...bookOf(), offers }, ...over });
  const paidIn = async (desk) => (await desk.view(ID)).totals.paid;
  const rowsIn = async (desk) => (await desk.item(ID, 'abyssal whip')).history.map(({ id, counts, counted, repeats }) => [id, counts, counted, repeats]);
  const leftOutIn = ({ state }, id = 'a') => state.file.records[id]?.leftOut ?? null;

  it('leaving out the older of two keeps the newer one counted', async () => {
    const made = withOffers(TWO);
    expect(await paidIn(made.desk)).toBe(4 * M);
    expect(await made.desk.count(ID, { id: 'a', counted: 'no' })).toEqual({ ok: true });
    expect(await paidIn(made.desk)).toBe(2 * M);
    expect(await rowsIn(made.desk)).toEqual([['b', 1, 'auto', null], ['a', 0, 'no', null]]);
    // Of one that is owned it was 2M before, and stays that.
    const one = withOffers(TWO, { held: { bank: [[WHIP]], inventory: [], equipment: [] } });
    for (const leave of [async () => {}, () => one.desk.count(ID, { id: 'a', counted: 'no' })]) {
      await leave();
      expect(await paidIn(one.desk)).toBe(2 * M);
    }
    // When that was is written down beside the markets, since the time decides what is that one seen again.
    expect(made.state.file.records).toEqual({ a: { leftOut: NOW, about: { side: 'buy', itemId: WHIP, price: 2 * M, total: 1, at: SEEN } } });
  });

  it('it stays left out when it is seen again, until the player takes that back', async () => {
    const standing = { inSlot: true, closedAt: null };
    const made = withOffers([whipSeen('a', NOW - 2 * MINUTE, standing)]);
    const { desk, state, files } = made;
    await desk.count(ID, { id: 'a', counted: 'no' });
    state.now += 10 * SECOND;
    // The slots look empty for five seconds.
    const [left] = files.book.content.offers;
    const again = whipSeen('b', state.now, { ...standing, begun: false });
    files.book.content = { ...files.book.content, offers: [{ ...left, inSlot: false, closedAt: NOW + 5 * SECOND }, again] };
    expect(await paidIn(desk)).toBeNull();
    expect(await rowsIn(desk)).toEqual([['b', 0, 'auto', 'out'], ['a', 0, 'no', null]]);

    expect(await desk.count(ID, { id: 'a', counted: 'auto' })).toEqual({ ok: true });
    expect(leftOutIn(made)).toBeNull();
    expect(await paidIn(desk)).toBe(4 * M);
    expect(await rowsIn(desk)).toEqual([['b', 1, 'auto', null], ['a', 1, 'auto', null]]);
  });

  it('the time of the first press counts, and "Count separately" takes it back too', async () => {
    const made = withOffers(TWO);
    const { desk, state, changeMarket } = made;
    await desk.count(ID, { id: 'a', counted: 'no' });
    state.now += MINUTE;
    expect(await desk.count(ID, { id: 'a', counted: 'no' })).toEqual({ ok: true });
    expect(leftOutIn(made)).toBe(NOW);
    expect(changeMarket).toHaveBeenCalledTimes(1);
    await desk.count(ID, { id: 'a', counted: 'yes' });
    expect(state.file.records).toEqual({});
  });

  it('goes through what the player said a few times for the whole page, however much they left out', async () => {
    const timesWith = async (count) => {
      const offers = Array.from({ length: count }, (_, index) => whipSeen(`o${index}`, SEEN - index * 10 * MINUTE, { counted: 'no' }));
      const { desk, state } = withOffers(offers);
      const said = Object.fromEntries(offers.map(({ id, at: since }) => [id, { leftOut: since + MINUTE, about: { side: 'buy', itemId: WHIP, price: 2 * M, total: 1, at: since } }]));
      let times = 0;
      state.file = { ...state.file, records: new Proxy(said, { ownKeys: (target) => { times += 1; return Reflect.ownKeys(target); } }) };
      await desk.view(ID);
      return times;
    };
    expect(await timesWith(60)).toBe(await timesWith(3));
  });

  it('a typed record and one that is not there change nothing beside the book', async () => {
    const { desk, changeMarket } = withOffers(TWO, { book: { ...bookOf(['buy', WHIP, 1, 2 * M, ago(5)]), offers: TWO } });
    expect(await desk.count(ID, { id: 'e1', counted: 'no' })).toEqual({ ok: true });
    expect(await desk.count(ID, { id: 'x', counted: 'no' })).toEqual({ error: 'no-entry' });
    expect(await desk.count('hash:2', { id: 'a', counted: 'no' })).toBeNull();
    // Nor does counting an offer of which nothing was said, so that works also where nothing can be written down there.
    expect(await desk.count(ID, { id: 'b', counted: 'yes' })).toEqual({ ok: true });
    expect(changeMarket).not.toHaveBeenCalled();
  });

  // One purchase that was written down three times.
  it('of three, leaving out the middle one leaves the question at the last', async () => {
    const [a, b] = TWO;
    const { desk } = withOffers([a, b, whipSeen('c', b.closedAt + 40 * SECOND)]);
    const statesIn = async () => (await desk.item(ID, 'abyssal whip')).history.map(({ id, state }) => [id, state]);
    expect(await statesIn()).toEqual([['c', 'twice'], ['b', 'twice'], ['a', 'confirmed']]);
    await desk.count(ID, { id: 'b', counted: 'no' });
    expect(await statesIn()).toEqual([['c', 'twice'], ['b', 'corrected'], ['a', 'confirmed']]);
  });

  describe('when the market file cannot be written the record is not left out', () => {
    it('and the page gets the error of today', async () => {
      const made = withOffers(TWO);
      const { desk, state, files } = made;
      const before = files.book.content;
      state.full.market = 'ENOSPC';
      expect(await desk.count(ID, { id: 'a', counted: 'no' })).toEqual({ error: 'not-saved' });
      expect(files.book.content).toBe(before);
      // What is held had it already, and must not say of a record that counts when it was left out.
      expect(state.file.records).toEqual({});
      expect(await paidIn(desk)).toBe(4 * M);
      expect(said).toHaveBeenCalledTimes(1);
      expect(said.mock.calls[0]).toEqual(['Could not store a change of the portfolio:', expect.stringMatching(/^[a-z-]+$/)]);
    });

    it.each([['newer-file', 'newer-file'], ['EACCES', 'not-saved']])('nor where it cannot be read (%s)', async (code, error) => {
      const { desk, state, files } = withOffers(TWO);
      const before = files.book.content;
      state.broken.market = code;
      expect(await desk.count(ID, { id: 'a', counted: 'no' })).toEqual({ error });
      expect(files.book.content).toBe(before);
    });
  });

  // A time says nothing of a record that counts. A record that is left out without its time is taken for one that was left out long ago, and
  // what was bought after it would be left out with it. So the book is changed first, and it is no matter where the time stays.
  describe('counting it again', () => {
    it.each(['auto', 'yes'])('changes the book first, and then takes the time away (%s)', async (counted) => {
      const made = withOffers(TWO);
      const { desk, files, changeMarket } = made;
      await desk.count(ID, { id: 'a', counted: 'no' });
      changeMarket.mockClear();
      changeMarket.mockImplementationOnce(async () => {
        expect(files.book.content.offers[0].counted).toBe(counted);
        expect(leftOutIn(made)).toBe(NOW);
        // GearScape closes here.
        throw Object.assign(new Error('gone'), { code: 'EACCES' });
      });
      expect(await desk.count(ID, { id: 'a', counted })).toEqual({ ok: true });
      expect(changeMarket).toHaveBeenCalledTimes(1);
      expect(await paidIn(desk)).toBe(4 * M);
      expect(said).not.toHaveBeenCalled();
    });

    it.each([['full', 'ENOSPC'], ['broken', 'newer-file']])('is done also where the market file is %s', async (how, code) => {
      const { desk, state, files } = withOffers(TWO);
      await desk.count(ID, { id: 'a', counted: 'no' });
      state[how].market = code;
      for (const counted of ['auto', 'yes']) {
        expect(await desk.count(ID, { id: 'a', counted })).toEqual({ ok: true });
        expect(files.book.content.offers[0].counted).toBe(counted);
      }
      expect(await paidIn(desk)).toBe(4 * M);
    });

    // Left out once more, it is left out from then on, whatever was still written down of the first time.
    it('and leaving it out once more is of the time of that press', async () => {
      const made = withOffers(TWO);
      const { desk, state } = made;
      await desk.count(ID, { id: 'a', counted: 'no' });
      state.broken.market = 'EACCES';
      await desk.count(ID, { id: 'a', counted: 'auto' });
      expect(leftOutIn(made)).toBe(NOW);
      delete state.broken.market;
      state.now += MINUTE;
      expect(await desk.count(ID, { id: 'a', counted: 'no' })).toEqual({ ok: true });
      expect(leftOutIn(made)).toBe(NOW + MINUTE);
    });
  });

  it('where the book cannot be written, the word about it is what it was', async () => {
    const made = withOffers(TWO);
    const { desk, state } = made;
    state.full.book = 'ENOSPC';
    expect(await desk.count(ID, { id: 'a', counted: 'no' })).toEqual({ error: 'not-saved' });
    expect(state.file.records).toEqual({});
    delete state.full.book;
    await desk.count(ID, { id: 'a', counted: 'no' });
    state.now += MINUTE;
    state.full.book = 'ENOSPC';
    expect(await desk.count(ID, { id: 'a', counted: 'auto' })).toEqual({ error: 'not-saved' });
    expect(leftOutIn(made)).toBe(NOW);
  });

  it.each([['newer-file', 'newer-file'], ['EACCES', 'not-saved']])('where the book cannot be read (%s) nothing is said of it at all', async (code, error) => {
    const { desk, state, changeMarket } = withOffers(TWO);
    state.broken.book = code;
    expect(await desk.count(ID, { id: 'a', counted: 'no' })).toEqual({ error });
    expect(changeMarket).not.toHaveBeenCalled();
  });

  it('what the player said of its market stays, whether that can be written or not', async () => {
    const { desk, state } = withOffers(TWO);
    const about = { side: 'buy', itemId: WHIP, price: 2 * M, total: 1, at: SEEN };
    state.file = { ...state.file, records: { a: { period: 'p1', about } } };
    await desk.count(ID, { id: 'a', counted: 'no' });
    expect(state.file.records).toEqual({ a: { period: 'p1', leftOut: NOW, about } });
    await desk.count(ID, { id: 'a', counted: 'auto' });
    expect(state.file.records).toEqual({ a: { period: 'p1', about } });
    state.full.market = 'ENOSPC';
    await desk.count(ID, { id: 'a', counted: 'no' });
    expect(state.file.records).toEqual({ a: { period: 'p1', about } });
  });

  describe('a look comes in while one is left out', () => {
    // What the watch does with a look: it writes down what is new, and notes in the market file that the account was seen. goneAt: when
    // the offer that is there already left its slot.
    const lookIn = ({ files, changeMarket }, offer, goneAt = null) => files.book.change(null, async (book) => {
      await changeMarket(ID, (file) => ({ ...file, periods: file.periods.map((period) => ({ ...period, last: NOW + SECOND })) }));
      const before = goneAt === null ? book.offers : book.offers.map((one) => ({ ...one, inSlot: false, closedAt: goneAt }));
      return { book: { ...book, offers: [...before, offer] } };
    });
    const orders = [['before it', (leave, look) => [leave(), look()]], ['after it', (leave, look) => { const seen = look(); return [leave(), seen]; }]];

    it.each(orders)('and one of the two counts, with every word kept, where it is left out %s', async (_order, both) => {
      const made = withOffers(TWO);
      const { desk, state, files } = made;
      const [answer] = await Promise.all(both(() => desk.count(ID, { id: 'a', counted: 'no' }), () => lookIn(made, { ...offerOf(RING, 1, 2 * M, TODAY), id: 'c', slot: 3 })));
      expect(answer).toEqual({ ok: true });
      expect(files.book.content.offers.map(({ id, counted }) => [id, counted])).toEqual([['a', 'no'], ['b', 'auto'], ['c', 'auto']]);
      expect(leftOutIn(made)).toBe(NOW);
      expect(state.file.periods[0].last).toBe(NOW + SECOND);
      expect((await rowsIn(desk)).map(([id, counts]) => [id, counts])).toEqual([['b', 1], ['a', 0]]);
    });

    // The player saw one row and left it out. That it was seen again in that very moment changes nothing of what they meant.
    it.each(orders)('and brings the same offer once more: it is out as well, where it is left out %s', async (_order, both) => {
      const standing = { inSlot: true, closedAt: null };
      const made = withOffers([whipSeen('a', NOW - 2 * MINUTE, standing)]);
      const { desk, state } = made;
      const look = async () => {
        const seen = lookIn(made, whipSeen('b', NOW + SECOND, { ...standing, begun: false }), NOW + 1);
        state.now = NOW + 2 * SECOND;
        await seen;
      };
      const pressed = both(() => desk.count(ID, { id: 'a', counted: 'no' }), () => { const seen = look(); state.now = NOW; return seen; });
      state.now = NOW + 2 * SECOND;
      await Promise.all(pressed);
      expect(leftOutIn(made)).toBe(NOW);
      expect(await rowsIn(desk)).toEqual([['b', 0, 'auto', 'out'], ['a', 0, 'no', null]]);
    });
  });

  // Of the main game, of Hardcore Worlds and of the main game again, one after the other in one slot and all within five minutes.
  it('what is one seen again goes by every record of the slot, also those of another market', async () => {
    const [here, there, back] = [SEEN, SEEN + 90 * SECOND, SEEN + 180 * SECOND];
    const between = { ...offerOf(RING, 1, 2 * M, TODAY), id: 'x', at: there, lastAt: there, inSlot: false, closedAt: there + MINUTE };
    const later = whipSeen('b', back, { begun: false });
    const leave = { a: { leftOut: here + 50 * SECOND, about: { side: 'buy', itemId: WHIP, price: 2 * M, total: 1, at: here } } };
    const outWith = async (offers) => {
      const { desk, play, state } = withOffers(offers);
      play(['main'], ['hardcore', here + 80 * SECOND], ['main', there + 80 * SECOND]);
      const said = Object.fromEntries(offers.map(({ id, side, itemId, listed: price, total, at: since }) => [id, { period: { a: 'p1', x: 'p2', b: 'p3' }[id], about: { side, itemId, price, total, at: since } }]));
      state.file = { ...state.file, records: { ...said, a: { ...said.a, ...leave.a } } };
      return (await rowsIn(desk)).map(([id, , , repeats]) => [id, repeats]);
    };
    const left = whipSeen('a', here, { counted: 'no' });
    expect(await outWith([left, later])).toEqual([['b', 'out'], ['a', null]]);
    expect(await outWith([left, between, later])).toEqual([['b', null], ['a', null]]);
  });

  it('what may be there twice goes by every record of the slot too', async () => {
    const between = { ...offerOf(RING, 1, 2 * M, TODAY), id: 'x', at: SEEN + 90 * SECOND, lastAt: SEEN + 90 * SECOND, inSlot: false, closedAt: SEEN + 150 * SECOND };
    const statesWith = async (offers) => {
      const { desk, play, state } = withOffers(offers);
      play(['main'], ['hardcore', SEEN + 80 * SECOND], ['main', SEEN + 170 * SECOND]);
      const said = offers.map(({ id, side, itemId, listed: price, total, at: since }) => [id, { period: { a: 'p1', x: 'p2' }[id], about: { side, itemId, price, total, at: since } }]);
      state.file = { ...state.file, records: Object.fromEntries(said.filter(([id]) => id !== 'b')) };
      return (await desk.item(ID, 'abyssal whip')).history.map(({ id, market, state: how }) => [id, market, how]);
    };
    const again = whipSeen('b', SEEN + 180 * SECOND);
    expect(await statesWith([whipSeen('a', SEEN), again])).toEqual([['b', 'main', 'twice'], ['a', 'main', 'corrected']]);
    expect(await statesWith([whipSeen('a', SEEN), between, again])).toEqual([['b', 'main', 'confirmed'], ['a', 'main', 'corrected']]);
  });

  // An offer that was cut in two by a change of market and turned out to be of one is one again, and it is that one which came back.
  it('an offer that was cut in two is one when it is seen again', async () => {
    const running = whipSeen('first', SEEN, { total: 2, state: 'running', closedAt: SEEN + 2 * MINUTE, counted: 'no' });
    const rest = whipSeen('rest', SEEN + 2 * MINUTE, { total: 2, done: 2, spent: 4 * M, begun: false, closedAt: SEEN + 4 * MINUTE });
    const again = { ...rest, id: 'b', at: SEEN + 5 * MINUTE, lastAt: SEEN + 5 * MINUTE, closedAt: SEEN + 6 * MINUTE };
    const { desk, state } = withOffers([running, rest, again]);
    const about = { side: 'buy', itemId: WHIP, price: 2 * M, total: 2, at: SEEN };
    state.file = { ...state.file, cuts: [['rest', 'first']], records: { first: { leftOut: SEEN + 3 * MINUTE, about } } };
    expect(await rowsIn(desk)).toEqual([['b', 0, 'auto', 'out'], ['first', 0, 'no', null]]);
  });

  // The player wrote down two, and two are there: the one that was cut, and the one after it.
  it('and one when it may be there twice', async () => {
    const [first, rest, after] = [whipSeen('first', SEEN), whipSeen('rest', SEEN + MINUTE, { begun: false }), whipSeen('b', SEEN + 3 * MINUTE)];
    const statesWith = async (...entries) => {
      const { desk, state } = withOffers([first, rest, after], { book: { ...bookOf(...entries), offers: [first, rest, after] } });
      state.file = { ...state.file, cuts: [['rest', 'first']] };
      return (await desk.item(ID, 'abyssal whip')).history.filter(({ kind }) => kind === 'offer').map(({ id, state: how }) => [id, how]);
    };
    expect(await statesWith()).toEqual([['b', 'twice'], ['first', 'confirmed']]);
    expect(await statesWith(['buy', WHIP, 2, 2 * M, ago(5)])).toEqual([['b', 'confirmed'], ['first', 'confirmed']]);
  });

  // The two books of a renamed account keep one id of two, and the word was said under the other.
  it('a word under another id is found by the whole book, and not where its own record is still there', async () => {
    const [left, again] = [whipSeen('a', SEEN, { counted: 'no' }), whipSeen('b', SEEN + 100 * SECOND, { begun: false })];
    const about = { side: 'buy', itemId: WHIP, price: 2 * M, total: 1, at: SEEN };
    const repeatsWith = async (offers) => {
      const { desk, state } = withOffers(offers);
      // The first period was written down after both. So without the word the second counts: it was there before.
      state.file = { ...state.file, periods: [{ ...state.file.periods[0], from: { after: null, by: SEEN + DAY } }], records: { old: { leftOut: SEEN + 50 * SECOND, about } } };
      return (await rowsIn(desk)).find(([id]) => id === 'b')[3];
    };
    expect(await repeatsWith([left, again])).toBe('out');
    expect(await repeatsWith([left, again, whipSeen('old', SEEN, { slot: 5 })])).toBeNull();
  });

  it('a purchase that is typed knows what was owned then without the one that is out by itself', async () => {
    const [left, again] = [whipSeen('a', SEEN, { counted: 'no' }), whipSeen('b', SEEN + 100 * SECOND, { begun: false })];
    const { desk, state, files } = withOffers([left], { held: { bank: [[WHIP]], inventory: [], equipment: [] } });
    state.file = { ...state.file, records: { a: { leftOut: SEEN + 50 * SECOND, about: { side: 'buy', itemId: WHIP, price: 2 * M, total: 1, at: SEEN } } } };
    // It is seen again once the records were read, and before the purchase is stored.
    state.meanwhile = () => {
      state.meanwhile = () => {
        files.book.content = { ...files.book.content, offers: [left, again] };
      };
    };
    await desk.record(ID, { side: 'buy', itemId: WHIP, quantity: 1, price: 2 * M, day: null });
    expect(files.book.content.offers).toHaveLength(2);
    expect(files.book.content.entries.at(-1)).toMatchObject({ ofOwned: 1, ownedThen: 1 });
  });
});

describe('the offers of the book with how sure Bank is of each', () => {
  const SEEN = at(ago(5));
  const TWO = [whipSeen('a', SEEN), whipSeen('b', SEEN + 100 * SECOND)];
  const marksIn = async (desk) => (await desk.marked(ID)).map(({ id, mark }) => [id, mark]);

  it('are all of them, in the order of the book, as Bank has them', async () => {
    const short = { ...offerOf(CLAWS, 1, 40 * M, ago(9)), id: 'c', slot: 1, total: 3, state: 'running', inSlot: false, closedAt: null };
    const near = { ...offerOf(RING, 1, 2_300_000, ago(20)), id: 'd', slot: 2, inSlot: false, closedAt: at(ago(20)) + MINUTE };
    const book = { ...bookOf(['buy', RING, 1, 2 * M, ago(20)]), offers: [near, ...TWO, short, whipSeen('e', at(ago(30)), { slot: 4, counted: 'yes' })] };
    const { desk } = full({ book, trades: [] });
    const found = await desk.marked(ID);
    expect(found.map(({ id, mark }) => [id, mark])).toEqual([['d', 'twice'], ['a', 'confirmed'], ['b', 'twice'], ['c', 'missing'], ['e', 'corrected']]);
    // Nothing of an offer is changed by it.
    expect(found.map(({ mark: _mark, ...offer }) => offer)).toEqual(book.offers);
  });

  it('are the same whatever the market is, also where nobody knows it', async () => {
    for (const market of ['main', 'hardcore', null]) {
      const { desk, play } = full({ trades: [], book: { ...bookOf(['buy', RING, 1, 2 * M, ago(20)]), offers: [...TWO, { ...offerOf(RING, 1, 2_300_000, ago(20)), id: 'd', slot: 2, inSlot: false }] } });
      play([market]);
      expect(await marksIn(desk), String(market)).toEqual([['a', 'confirmed'], ['b', 'twice'], ['d', 'twice']]);
    }
  });

  it('are left out by themselves with what the player left out, and are the player\'s where they chose the market', async () => {
    const { desk, state } = full({ trades: [], book: { ...bookOf(), offers: [{ ...TWO[0], counted: 'no' }, TWO[1], whipSeen('m', at(ago(2)), { slot: 6 })] } });
    const about = { side: 'buy', itemId: WHIP, price: 2 * M, total: 1, at: SEEN };
    const word = (period) => { state.file = { ...state.file, records: { a: { leftOut: SEEN + 50 * SECOND, about }, m: { period, about: { ...about, at: at(ago(2)) } } } }; };
    word('p1');
    expect(await marksIn(desk)).toEqual([['a', 'corrected'], ['b', 'missing'], ['m', 'corrected']]);
    // A word for a period that is gone says nothing, as it gives the record no market (shared/market/records.js).
    word('gone');
    expect(await marksIn(desk)).toEqual([['a', 'corrected'], ['b', 'missing'], ['m', 'confirmed']]);
    // That nobody can tell the market is a word of the player as well.
    word(null);
    expect(await marksIn(desk)).toEqual([['a', 'corrected'], ['b', 'missing'], ['m', 'corrected']]);
    // And so is one that was said of it while it had another id.
    word('p1');
    const { m, ...others } = state.file.records;
    state.file = { ...state.file, records: { ...others, old: m } };
    expect(await marksIn(desk)).toEqual([['a', 'corrected'], ['b', 'missing'], ['m', 'corrected']]);
  });

  it('are left out by themselves also where the player wrote down one like it: that one counts', async () => {
    const { desk, state } = full({ trades: [], book: { ...bookOf(['buy', WHIP, 1, 2 * M, ago(5)]), offers: [{ ...TWO[0], counted: 'no' }, TWO[1]] } });
    state.file = { ...state.file, records: { a: { leftOut: SEEN + 50 * SECOND, about: { side: 'buy', itemId: WHIP, price: 2 * M, total: 1, at: SEEN } } } };
    expect(await marksIn(desk)).toEqual([['a', 'corrected'], ['b', 'missing']]);
    expect((await desk.item(ID, 'abyssal whip')).history.filter(({ kind }) => kind === 'offer').map(({ id, state: how }) => [id, how])).toEqual([['b', 'missing'], ['a', 'corrected']]);
  });

  // It counts nothing though the player never said so, and that is not to be put down to them.
  it('are left out by themselves also where the player named the market', async () => {
    const { desk, state } = full({ trades: [], book: { ...bookOf(), offers: [{ ...TWO[0], counted: 'no' }, TWO[1]] } });
    const about = { side: 'buy', itemId: WHIP, price: 2 * M, total: 1, at: SEEN };
    state.file = { ...state.file, records: { a: { leftOut: SEEN + 50 * SECOND, about }, b: { period: 'p1', about: { ...about, at: TWO[1].at } } } };
    expect(await marksIn(desk)).toEqual([['a', 'corrected'], ['b', 'missing']]);
  });

  it('are those of the page where the one before it is of another market, whether the second was written down or not', async () => {
    const marksWith = async (...entries) => {
      const { desk, play } = full({ trades: [], book: { ...bookOf(...entries), offers: TWO } });
      play(['hardcore'], ['main', SEEN + 90 * SECOND]);
      const rows = (await desk.item(ID, 'abyssal whip')).history.filter(({ kind }) => kind === 'offer');
      expect(rows.map(({ id, market }) => [id, market])).toEqual([['b', 'main'], ['a', 'hardcore']]);
      expect(rows.map(({ id, state: how }) => [id, how]).reverse()).toEqual(await marksIn(desk));
      return marksIn(desk);
    };
    expect(await marksWith()).toEqual([['a', 'confirmed'], ['b', 'twice']]);
    // Then it counts nothing beside what was written down, and the first one counts nowhere.
    expect(await marksWith(['buy', WHIP, 1, 2 * M, ago(4)])).toEqual([['a', 'confirmed'], ['b', 'confirmed']]);
  });

  // Two daggers that are one piece of gear in Bank.
  it('are held against the records of all the gear that is one item in Bank', async () => {
    const [plain, poisoned] = [13265, 13267];
    const { desk } = full({ trades: [], book: { ...bookOf(['buy', plain, 1, 2_300_000, ago(5)]), offers: [whipSeen('d', SEEN, { itemId: poisoned })] } });
    expect(await marksIn(desk)).toEqual([['d', 'twice']]);
    expect((await desk.item(ID, 'abyssal dagger')).history.find(({ id }) => id === 'd')).toMatchObject({ near: true, state: 'twice' });
  });

  // Nobody knew the market of the second part. The player named it, and by that the two are one again.
  it('are the player\'s where they named the market of any part of one that was cut', async () => {
    const [cutAt, again] = [SEEN + MINUTE, SEEN + 3 * MINUTE];
    const part = (id, since, over) => whipSeen(id, since, { total: 3, state: 'running', begun: false, ...over });
    const parts = [part('first', SEEN, { begun: true, closedAt: cutAt }), part('mid', cutAt, { done: 2, spent: 4 * M, closedAt: again }), part('last', again, { done: 3, spent: 6 * M, state: 'finished' })];
    const { desk, state } = full({ trades: [], book: { ...bookOf(), offers: parts } });
    const about = (at_) => ({ side: 'buy', itemId: WHIP, price: 2 * M, total: 3, at: at_ });
    for (const [records, mark] of [[{}, 'confirmed'], [{ first: { period: 'p1', about: about(SEEN) } }, 'corrected'], [{ mid: { period: 'p1', about: about(cutAt) } }, 'corrected'], [{ last: { period: 'p1', about: about(again) } }, 'corrected']]) {
      state.file = { ...state.file, cuts: [['mid', 'first'], ['last', 'mid']], records };
      expect(await marksIn(desk), JSON.stringify(Object.keys(records))).toEqual([['first', mark]]);
      expect((await desk.item(ID, 'abyssal whip')).history.map(({ id, state: how }) => [id, how])).toEqual([['first', mark]]);
    }
  });

  // The word lies under the id of the part it was said of, and is taken back by that one.
  it('says of each row under which record the word about its market lies', async () => {
    const [cutAt, again] = [SEEN + MINUTE, SEEN + 3 * MINUTE];
    const part = (id, since, over) => whipSeen(id, since, { total: 3, state: 'running', begun: false, ...over });
    const parts = [part('first', SEEN, { begun: true, closedAt: cutAt }), part('mid', cutAt, { done: 2, spent: 4 * M, closedAt: again }), part('last', again, { done: 3, spent: 6 * M, state: 'finished' })];
    const { desk, state } = full({ trades: [], book: { ...bookOf(['buy', WHIP, 1, 3 * M, ago(9)]), offers: parts } });
    const wordsIn = async () => Object.fromEntries((await desk.item(ID, 'abyssal whip')).history.map(({ id, wordId }) => [id, wordId]));
    const about = (at_) => ({ side: 'buy', itemId: WHIP, price: 2 * M, total: 3, at: at_ });
    state.file = { ...state.file, cuts: [['mid', 'first'], ['last', 'mid']] };
    expect(await wordsIn()).toEqual({ first: null, e1: null });
    state.file = { ...state.file, records: { mid: { period: 'p1', about: about(cutAt) }, e1: { period: 'p1', about: { side: 'buy', itemId: WHIP, price: 3 * M, total: 1, at: null } } } };
    expect(await wordsIn()).toEqual({ first: 'mid', e1: 'e1' });
    // Of a period that is gone nothing is said, and that a record was left out is no word about its market.
    state.file = { ...state.file, records: { mid: { period: 'gone', about: about(cutAt) }, first: { leftOut: NOW, about: about(SEEN) } } };
    expect(await wordsIn()).toEqual({ first: null, e1: null });
  });

  it('has where the character plays beside the figures, also where nothing is withheld', async () => {
    const { desk, play } = full({ trades: [] });
    expect(await desk.view(ID)).toMatchObject({ noPrices: null, marketView: { market: 'main' } });
    play(['hardcore']);
    const answer = await desk.view(ID);
    expect(answer.marketView).toMatchObject({ market: 'hardcore' });
    expect(answer.noPrices).toBe(answer.marketView);
  });

  it('are not the player\'s for what they said of a part in another market', async () => {
    const cutAt = SEEN + MINUTE;
    const marksWith = async (rest) => {
      const first = whipSeen('first', SEEN, { total: 2, state: 'running', closedAt: cutAt });
      const { desk, play, state } = full({ trades: [], book: { ...bookOf(), offers: [first, { ...first, id: 'rest', at: cutAt, lastAt: cutAt, begun: false, closedAt: cutAt + MINUTE, ...rest }] } });
      play(['main'], ['hardcore', cutAt]);
      state.file = { ...state.file, cuts: [['rest', 'first']], records: { rest: { period: 'p2', about: { side: 'buy', itemId: WHIP, price: 2 * M, total: 2, at: cutAt } } } };
      return marksIn(desk);
    };
    expect(await marksWith({ done: 2, spent: 4 * M, state: 'finished' })).toEqual([['first', 'missing'], ['rest', 'corrected']]);
    // Nothing more was bought there, so that part has no row.
    expect(await marksWith({})).toEqual([['first', 'missing']]);
  });

  it('are the player\'s for the last part of one that was cut twice, though nothing came in the part before it', async () => {
    const [cutAt, again] = [SEEN + MINUTE, SEEN + 3 * MINUTE];
    const first = whipSeen('first', SEEN, { total: 3, state: 'running', closedAt: cutAt });
    const mid = { ...first, id: 'mid', at: cutAt, lastAt: cutAt, begun: false, closedAt: again };
    const last = { ...mid, id: 'last', at: again, lastAt: again, done: 3, spent: 6 * M, state: 'finished', closedAt: again + MINUTE };
    const { desk, play, state } = full({ trades: [], book: { ...bookOf(), offers: [first, mid, last] } });
    play(['main'], ['hardcore', cutAt], ['main', again]);
    state.file = { ...state.file, cuts: [['mid', 'first'], ['last', 'mid']], records: { last: { period: 'p3', about: { side: 'buy', itemId: WHIP, price: 2 * M, total: 3, at: again } } } };
    expect(await marksIn(desk)).toEqual([['first', 'missing'], ['last', 'corrected']]);
  });

  it('are one where a change of market cut one in two that was of one market', async () => {
    const cutAt = SEEN + MINUTE;
    const running = whipSeen('first', SEEN, { total: 2, state: 'running', closedAt: cutAt });
    const rest = whipSeen('rest', cutAt, { total: 2, done: 2, spent: 4 * M, begun: false });
    const { desk, state } = full({ trades: [], book: { ...bookOf(), offers: [running, rest] } });
    state.file = { ...state.file, cuts: [['rest', 'first']] };
    expect(await desk.marked(ID)).toMatchObject([{ id: 'first', done: 2, spent: 4 * M, mark: 'confirmed' }]);
  });

  it('do not need the item data: without it an item is only itself', async () => {
    const { desk, state } = full({ trades: [], book: { ...bookOf(['buy', CLAWS, 1, 2_300_000, ago(5)]), offers: TWO } });
    state.index = { families: new Map(), familyOf: () => null };
    // The claws cost nearly as much on that day and are something else.
    expect(await marksIn(desk)).toEqual([['a', 'confirmed'], ['b', 'twice']]);
  });

  it('are held against My Trades only where the player sees that', async () => {
    const over = { trades: [tradeOf(RING, 1, 2 * M, ago(20))], book: { ...bookOf(), offers: [{ ...offerOf(RING, 1, 2_300_000, ago(20)), inSlot: false }] } };
    expect(await marksIn(full(over).desk)).toEqual([['o1', 'twice']]);
    expect(await marksIn(full({ ...over, unlocked: false }).desk)).toEqual([['o1', 'confirmed']]);
  });

  it('are none for an account without a book, without records, or that may not trade', async () => {
    expect(await full({ book: bookOf() }).desk.marked(ID)).toEqual([]);
    expect(await full().desk.marked('hash:2')).toEqual([]);
    const iron = full({ mode: 'ironman', book: { ...bookOf(), offers: TWO } });
    expect(await iron.desk.marked(ID)).toEqual([]);
    expect(iron.files.book.get).not.toHaveBeenCalled();
    const turned = full({ book: { ...bookOf(), offers: TWO } });
    turned.state.meanwhile = () => turned.change({ mode: 'ironman' });
    expect(await turned.desk.marked(ID)).toEqual([]);
  });

  it('are not told where the book cannot be read: none would say that there are none', async () => {
    const { desk, state } = full({ book: { ...bookOf(), offers: TWO } });
    state.broken.ledger = 'EACCES';
    expect(await marksIn(desk)).toEqual([['a', 'confirmed'], ['b', 'twice']]);
    state.broken.book = 'EACCES';
    await expect(desk.marked(ID)).rejects.toMatchObject({ code: 'EACCES' });
  });
});

describe('what the alerts may tell', () => {
  // Claws that were worn once and not since, and a Scythe that is in use.
  const over = { settings: { alerts: true, moveGp: M }, use: usedOf({ [CLAWS]: { worn: [ago(38)] }, [SCYTHE]: { worn: [ago(1)] } }) };
  const kindsOf = (found) => found.flatMap(({ kinds }) => kinds);
  // → the kinds of what there is to tell a day later, once the prices of the day 30 days before that one are in.
  async function kindsNextDay({ desk, state }) {
    state.now += DAY;
    expect(await desk.notable(ID)).toBeNull();
    await settle();
    return kindsOf(await desk.notable(ID));
  }

  it.each(['hardcore', 'unknown'])('is nothing for %s, and no price is asked for', async (market) => {
    const { desk, state, gate, http, itemData } = full(over);
    await desk.notable(ID);
    await settle();
    expect(kindsOf(await desk.notable(ID))).not.toEqual([]);
    state.now += 2 * DAY;
    [http.getJson, itemData].forEach((spy) => spy.mockClear());
    gate.set(market);
    expect(await desk.notable(ID)).toEqual([]);
    await settle();
    expect(http.getJson).not.toHaveBeenCalled();
    expect(itemData).not.toHaveBeenCalled();
  });

  // What was found went by the prices of a market the account is no longer known to play in.
  it('is nothing where the market changes while it is looked up', async () => {
    const { desk, state, gate } = full(over);
    await desk.notable(ID);
    await settle();
    state.meanwhile = () => gate.set('unknown');
    expect(await desk.notable(ID)).toEqual([]);
  });

  it('is not known before the prices of then and now are there', async () => {
    const { desk, state, release } = full(over);
    state.hold = true;
    expect(await desk.notable(ID)).toBeNull();
    await release();
    state.latest = null;
    expect(await desk.notable(ID)).toBeNull();
    state.latest = (await import('../../shared/portfolio/data.js')).prices;
    expect(await desk.notable(ID)).toEqual([
      { key: 'scythe of vitur', name: 'Scythe of Vitur', kinds: ['rise'], gp: 100 * M, share: 0.25, value: 500 * M },
      { key: 'dragon claws', name: 'Dragon claws', kinds: ['idle'], gp: null, share: null, value: 40 * M },
    ]);
  });

  // The alerts ask every minute until there is something to judge by.
  it('reads nothing else while the prices of then are not there, however often it is asked', async () => {
    const { desk, state, itemData, files, http } = full(over);
    state.offline = true;
    for (let minute = 0; minute < 180; minute += 1) {
      expect(await desk.notable(ID)).toBeNull();
      await settle();
      state.now += MINUTE;
    }
    for (const read of [itemData, files.use.get, files.book.get]) expect(read).not.toHaveBeenCalled();
    // Three hours of that day each, after 0, 10, 30, 70 and 150 minutes.
    expect(http.getJson).toHaveBeenCalledTimes(15);
  });

  it('does not hang on where the gear is needed, and has none of it worked out', async () => {
    const { desk, state, needs } = await ready(over);
    needs.mockClear();
    for (const how of ['waiting', 'renewing', 'failed', 'off']) {
      state.needs = { ...NO_NEED, state: how, needs: null };
      expect(kindsOf(await desk.notable(ID)), how).toEqual(['rise', 'idle']);
    }
    expect(needs).not.toHaveBeenCalled();
  });

  it('sends no word to the page of its own', async () => {
    const { desk, emit } = full(over);
    await desk.notable(ID);
    await settle();
    expect(emit).not.toHaveBeenCalled();
  });

  it('is nothing for who may not have alerts, or has them off, and nothing is asked for then', async () => {
    for (const changed of [{ unlocked: false }, { mode: 'ironman' }, { settings: { alerts: false } }]) {
      const { desk, itemData, needs, http } = full({ ...over, ...changed });
      expect(await desk.notable(ID)).toEqual([]);
      for (const read of [itemData, needs, http.getJson]) expect(read).not.toHaveBeenCalled();
    }
  });

  it('is nothing for an account that lost premium during the wait', async () => {
    const { desk, state } = await ready(over);
    state.meanwhile = () => { state.unlocked = false; };
    expect(await desk.notable(ID)).toEqual([]);
  });

  it('is told once in 30 days, and nothing more on the same day', async () => {
    const made = await ready(over);
    const { desk, files } = made;
    const [rise] = await desk.notable(ID);

    await desk.told(ID, toldKeys(rise));
    expect(files.use.content.told).toEqual({ 'rise:scythe of vitur': TODAY });
    expect(await desk.notable(ID)).toEqual([]);
    expect(await kindsNextDay(made)).toEqual(['idle']);
  });

  it('is kept in memory where the file cannot be written', async () => {
    const made = await ready(over);
    const { desk, state, files } = made;
    state.full.use = 'EACCES';

    await expect(desk.told(ID, ['rise:scythe of vitur'])).resolves.toBeUndefined();
    expect(files.use.content.told).toEqual({});
    expect(await desk.notable(ID)).toEqual([]);
    expect(await kindsNextDay(made)).toEqual(['idle']);
  });

  it('counts from the newer day, whether that is the one in the file or the one that could not be written down', async () => {
    const made = await ready(over);
    const { desk, state, files } = made;
    const nextDays = async (days) => {
      state.now += days * DAY;
      await desk.notable(ID);
      await settle();
      return kindsOf(await desk.notable(ID));
    };
    // So that the price is all there is to tell.
    state.settings = { ...state.settings, alertUnused: false };

    state.full.use = 'EACCES';
    await desk.told(ID, ['rise:scythe of vitur']);
    delete state.full.use;
    expect(await nextDays(30)).toEqual(['rise']);
    await desk.told(ID, ['rise:scythe of vitur']);
    expect(files.use.content.told).toEqual({ 'rise:scythe of vitur': addDays(TODAY, 30) });
    expect(await desk.notable(ID)).toEqual([]);
    expect(await nextDays(1)).toEqual([]);
    expect(await nextDays(28)).toEqual([]);
    expect(await nextDays(1)).toEqual(['rise']);

    // And the other way round: now the file has the older one.
    state.full.use = 'EACCES';
    await desk.told(ID, ['rise:scythe of vitur']);
    expect(files.use.content.told).toEqual({ 'rise:scythe of vitur': addDays(TODAY, 30) });
    expect(await nextDays(1)).toEqual([]);
    expect(await nextDays(29)).toEqual(['rise']);
  });

  it('is noted for no account that is gone', async () => {
    const { desk, files } = full(over);
    await expect(desk.told('hash:2', ['rise:x'])).resolves.toBeUndefined();
    expect(files.use.change).not.toHaveBeenCalled();
  });

  it('of the prices is told also where the records cannot be read, but not of gear the player may keep', async () => {
    const { desk, state } = await ready({ ...over, book: { ...bookOf(), marks: { [CLAWS]: { keep: true, cost: null } } } });
    expect(kindsOf(await desk.notable(ID))).toEqual(['rise']);
    state.broken.book = 'EACCES';
    expect(kindsOf(await desk.notable(ID))).toEqual(['rise']);
  });

  it('of the prices is told also where the days of use cannot be read', async () => {
    const { desk, state } = await ready(over);
    state.broken.use = 'newer-file';
    expect(kindsOf(await desk.notable(ID))).toEqual(['rise']);
    await desk.told(ID, ['rise:scythe of vitur']);
    expect(await desk.notable(ID)).toEqual([]);
  });
});

describe('gear an item page may ask for', () => {
  it('is also what was sold', async () => {
    const { desk } = full({ book: bookOf(['buy', RAPIER, 1, 90 * M, ago(90)], ['sell', RAPIER, 1, 100 * M, ago(20)]) });
    expect((await desk.view(ID)).past).toMatchObject([{ key: 'ghrazi rapier', realized: 8 * M }]);
    expect(await desk.item(ID, 'ghrazi rapier')).toMatchObject({ qty: 0, history: [{ side: 'sell' }, { side: 'buy' }] });
    expect(await desk.item(ID, 'berserker ring')).toBeNull();
    expect(RING).not.toBe(RAPIER);
  });
});

describe('the market of an account and of its records', () => {
  const SINCE = NOW - 10 * DAY;
  const NONE_OWNED = { bank: [[CLAWS]], inventory: [], equipment: [] };
  const historyOf = async (desk, key) => (await desk.item(ID, key)).history.map(({ side, price, market, counts }) => [side, price, market, counts]);

  it('has to be told: no desk without the gate and the market files', () => {
    const parts = { gate: full().gate, marketFile: () => playsIn(['main']), changeMarket: async () => {} };
    expect(() => createPortfolioDesk(parts)).not.toThrow();
    for (const name of Object.keys(parts)) expect(() => createPortfolioDesk({ ...parts, [name]: undefined }), name).toThrow(TypeError);
  });

  it('bought at 1M on Hardcore Worlds and sold at 9M in the main game is no profit', async () => {
    const { desk, play } = full({ held: NONE_OWNED, trades: [], book: bookOf(['buy', WHIP, 1, 1 * M, ago(30)], ['sell', WHIP, 1, 9 * M, ago(2)]) });
    expect((await desk.view(ID)).totals.realized).toBe(7_820_000);
    play(['hardcore'], ['main', SINCE]);
    expect(await desk.view(ID)).toMatchObject({ totals: { realized: null }, past: [{ key: 'abyssal whip', realized: null, soldUnknown: 1, isAside: false }] });
    expect(await historyOf(desk, 'abyssal whip')).toEqual([['sell', 9 * M, 'main', 1], ['buy', 1 * M, 'hardcore', 0]]);
  });

  it('a trade of My Trades on Hardcore Worlds is shown, and is neither what was paid nor a purchase that is hidden', async () => {
    const { desk, play, state } = full({ trades: [tradeOf(SCYTHE_EMPTY, 1, 450 * M, ago(30))], book: bookOf() });
    play(['hardcore'], ['main', SINCE]);
    expect((await desk.view(ID)).items['scythe of vitur'].cost).toMatchObject({ known: 0, total: null, inTrades: false });
    expect(await historyOf(desk, 'scythe of vitur')).toEqual([['buy', 450 * M, 'hardcore', 0]]);
    state.unlocked = false;
    expect((await desk.view(ID)).items['scythe of vitur'].cost.inTrades).toBe(false);
    expect(await historyOf(desk, 'scythe of vitur')).toEqual([]);
  });

  it.each([['hardcore', 'hardcore'], ['unknown', 'unknown'], [null, 'unknown']])('without prices (%s) the player sees what they paid, no sum of it, and why', async (market, seen) => {
    const { desk, play, http, needs, gate } = full();
    play([market === 'unknown' ? null : market]);
    const view = await desk.view(ID);
    expect(view).toMatchObject({ noPrices: { market: seen }, premium: true, month: 'off', needs: 'off', look: [], totals: { value: null, paid: null, worth: null, realized: null, high: null, worn: 1 }, unread: [] });
    expect(view.items['abyssal whip']).toMatchObject({ value: null, cost: null, bought: null, month: null, advice: null, use: { state: 'worn' } });
    const item = await desk.item(ID, 'abyssal whip');
    expect(item).toMatchObject({ price: null, cost: null, sale: null, chart: null, advice: null, history: [{ side: 'buy', quantity: 1, price: 1_200_000, counts: 0, tax: null, market: seen }] });
    await settle();
    expect(http.getJson).not.toHaveBeenCalled();
    // Which bosses need the gear goes by what may be risked for it, which prices say.
    expect(needs).not.toHaveBeenCalled();
    expect(view.noPrices).toEqual(gate.viewOf(ID));
  });

  it('what was bought in the main game before stays in the list, and counts nowhere either', async () => {
    const { desk, play } = full();
    play(['main'], ['hardcore', SINCE]);
    expect(await historyOf(desk, 'abyssal whip')).toEqual([['buy', 1_200_000, 'main', 0]]);
    expect(await historyOf(desk, 'scythe of vitur')).toEqual([['buy', 450 * M, 'main', 0]]);
  });

  it('gear that was bought after the bank was last read is not called gone without prices', async () => {
    const pastOf = async (day) => {
      const { desk, play } = full({ held: NONE_OWNED, trades: [], book: { ...bookOf(), offers: [{ ...offerOf(RAPIER, 1, 90 * M, day), inSlot: false }] } });
      play(['hardcore']);
      return (await desk.view(ID)).past.map(({ key }) => key);
    };
    expect([await pastOf(ago(3)), await pastOf(TODAY)]).toEqual([['ghrazi rapier'], []]);
  });

  it('the answer is worked out anew where the market changes while it is made', async () => {
    const [here, other] = [full(), full()];
    other.play([null]);
    here.state.meanwhile = () => here.play([null]);
    expect(await here.desk.view(ID)).toEqual(await other.desk.view(ID));
    here.play(['main']);
    here.state.meanwhile = () => here.play(['hardcore'], ['main', SINCE]);
    expect((await here.desk.view(ID)).items['abyssal whip'].cost).toMatchObject({ known: 0 });
  });

  it('an offer that was cut in two is one row and is paid once, once both are of one market', async () => {
    // One of two was bought when the market changed, and the other one after it.
    const cutAt = NOW - 10 * DAY;
    const offer = { id: 'first', slot: 0, side: 'buy', itemId: CLAWS, listed: 40 * M, total: 2, done: 1, spent: 40 * M, tax: 0, state: 'running', begun: true, at: cutAt - DAY, lastAt: cutAt - DAY, inSlot: false, closedAt: cutAt, counted: 'auto' };
    const rest = { ...offer, id: 'rest', done: 2, spent: 79 * M, state: 'finished', begun: false, at: cutAt, lastAt: cutAt, closedAt: cutAt + MINUTE };
    const { desk, play, state } = full({ held: { bank: [[CLAWS, 2]], inventory: [], equipment: [] }, trades: [], book: { ...bookOf(), offers: [offer, rest] } });
    const costOf = async () => (await desk.view(ID)).items['dragon claws'].cost;

    play(['hardcore'], ['main', cutAt]);
    state.file = { ...state.file, cuts: [['rest', 'first']] };
    // Nobody saw the rest begin, so its time alone does not say which market it is of.
    expect(await costOf()).toMatchObject({ known: 0, total: null });
    expect((await desk.item(ID, 'dragon claws')).history).toMatchObject([{ quantity: 1, total: 39 * M, market: 'unknown' }, { quantity: 1, total: 40 * M, market: 'hardcore' }]);
    // The player says so. What was bought before the change is still no purchase of the main game a second time.
    const about = { side: 'buy', itemId: CLAWS, price: 40 * M, total: 2, at: cutAt };
    state.file = { ...state.file, records: { rest: { period: 'p2', about } } };
    expect(await costOf()).toMatchObject({ known: 1, total: 39 * M });
    expect((await desk.item(ID, 'dragon claws')).history).toMatchObject([{ quantity: 1, total: 39 * M, market: 'main' }, { quantity: 1, total: 40 * M, market: 'hardcore' }]);
    // Or that it was still the other market, also of an offer that has another id by now: then it was one purchase after all.
    for (const id of ['rest', 'gone']) {
      state.file = { ...state.file, records: { [id]: { period: 'p1', about } } };
      expect((await desk.item(ID, 'dragon claws')).history, id).toMatchObject([{ id: 'first', quantity: 2, total: 79 * M, market: 'hardcore' }]);
    }

    play(['main']);
    state.file = { ...state.file, cuts: [['rest', 'first']] };
    expect(await costOf()).toMatchObject({ known: 2, total: 79 * M });
    expect((await desk.item(ID, 'dragon claws')).history).toMatchObject([{ id: 'first', quantity: 2, total: 79 * M }]);
  });

  // Two books of one account that were joined keep one id of two, and the word was said under the other.
  it('a word about an offer holds where the book has it under another id', async () => {
    const offer = { ...offerOf(CLAWS, 1, 40 * M, ago(20)), inSlot: false };
    const about = { side: 'buy', itemId: CLAWS, price: 40 * M, total: 1, at: offer.at };
    const { desk, play, state } = full({ held: { bank: [[CLAWS]], inventory: [], equipment: [] }, trades: [], book: { ...bookOf(), offers: [offer] } });
    const seen = async () => [(await desk.view(ID)).items['dragon claws'].cost.known, (await desk.item(ID, 'dragon claws')).history.map(({ market }) => market)];
    play(['hardcore'], ['main', SINCE]);
    expect(await seen()).toEqual([0, ['hardcore']]);
    state.file = { ...state.file, records: { gone: { period: 'p2', about } } };
    expect(await seen()).toEqual([1, ['main']]);
    // The other way round it is the row beside the sums that has to know it.
    play(['main'], ['hardcore', NOW - 5 * DAY], ['main', NOW - 4 * DAY]);
    state.file = { ...state.file, records: { gone: { period: 'p2', about } } };
    expect(await seen()).toEqual([0, ['hardcore']]);
  });

  it('what the player says goes on being written down without prices, and is there again in the main game', async () => {
    const { desk, play, files } = full({ trades: [], book: { ...bookOf(['buy', WHIP, 1, 1_200_000, ago(60)]), offers: [offerOf(CLAWS, 1, 41 * M, ago(3))] } });
    play([null]);
    expect(await desk.record(ID, { side: 'buy', itemId: CLAWS, quantity: 1, price: 40 * M, day: null })).toEqual({ ok: true });
    expect(await desk.remove(ID, { id: 'e1' })).toEqual({ ok: true });
    expect(await desk.count(ID, { id: 'o1', counted: 'no' })).toEqual({ ok: true });
    expect(await desk.mark(ID, { itemId: CLAWS, keep: true })).toEqual({ ok: true });
    expect(await desk.mark(ID, { itemId: SCYTHE, cost: 'drop' })).toEqual({ ok: true });
    expect(files.book.content).toMatchObject({ entries: [{ itemId: CLAWS, price: 40 * M }], offers: [{ id: 'o1', counted: 'no' }] });
    expect((await desk.view(ID)).items['dragon claws'].mark).toEqual({ keep: true, cost: null });

    play(['main']);
    const { items } = await desk.view(ID);
    expect(items['dragon claws']).toMatchObject({ mark: { keep: true, cost: null }, cost: { known: 1, total: 40 * M } });
    expect(items['scythe of vitur'].mark).toEqual({ keep: false, cost: 'drop' });
    expect(items['abyssal whip'].cost).toMatchObject({ known: 0 });
  });

  it('a purchase typed on Hardcore Worlds knows what was owned then, by the records of that market alone', async () => {
    const typed = async ({ book, trades = [], markets }) => {
      const { desk, play, files } = full({ held: { bank: [[CLAWS]], inventory: [], equipment: [] }, trades, book });
      play(...markets);
      await desk.record(ID, { side: 'buy', itemId: CLAWS, quantity: 1, price: 40 * M, day: null });
      const { ofOwned, ownedThen } = files.book.content.entries.at(-1);
      return { ofOwned, ownedThen };
    };
    const old = bookOf(['buy', CLAWS, 1, 30 * M, ago(60)]);
    const traded = [tradeOf(CLAWS, 1, 30 * M, ago(60))];
    const moved = [['main'], ['hardcore', SINCE]];

    expect(await typed({ book: bookOf(), markets: [['hardcore']] })).toEqual({ ofOwned: 1, ownedThen: 1 });
    expect(await typed({ book: old, markets: moved })).toEqual({ ofOwned: 1, ownedThen: 1 });
    expect(await typed({ book: bookOf(), trades: traded, markets: moved })).toEqual({ ofOwned: 1, ownedThen: 1 });
    expect(await typed({ book: old, markets: [['hardcore']] })).toEqual({ ofOwned: 0, ownedThen: 1 });
    expect(await typed({ book: bookOf(), trades: traded, markets: [['hardcore']] })).toEqual({ ofOwned: 0, ownedThen: 1 });
    expect(await typed({ book: old, markets: [['hardcore'], ['main', SINCE]] })).toEqual({ ofOwned: 1, ownedThen: 1 });
    expect(await typed({ book: old, markets: [[null]] })).toEqual({ ofOwned: 0, ownedThen: 1 });
  });

  it('a purchase that was written down while another one is typed is known to it', async () => {
    const { desk, state, files } = full({ held: { bank: [[CLAWS]], inventory: [], equipment: [] }, trades: [], book: bookOf() });
    // The records are read, and then it is looked up whether the item is traded: in that moment the other one is stored.
    state.meanwhile = () => {
      state.meanwhile = () => {
        files.book.content = bookOf(['buy', CLAWS, 1, 30 * M, ago(3)]);
      };
    };
    await desk.record(ID, { side: 'buy', itemId: CLAWS, quantity: 1, price: 40 * M, day: null });
    expect(files.book.content.entries.at(-1)).toMatchObject({ price: 40 * M, ofOwned: 0, ownedThen: 1 });
  });

  it('an account whose records cannot be read says so, with prices and without', async () => {
    const { desk, play, state } = full();
    state.broken.book = 'EACCES';
    play([null]);
    expect(await desk.view(ID)).toMatchObject({ unread: ['book'], noPrices: { market: 'unknown' }, items: { 'abyssal whip': { mark: null, cost: null } } });
  });
});
