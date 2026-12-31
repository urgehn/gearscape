// The portfolio as it reaches the page: what is in the answer for whom, and what the figures add up to.
import { describe, expect, it } from 'vitest';
import { asideRows } from '../../../src/shared/portfolio/aside.js';
import { setCounted, setMark } from '../../../src/shared/portfolio/book.js';
import { repeatsOf } from '../../../src/shared/portfolio/repeats.js';
import { twinsOf } from '../../../src/shared/portfolio/states.js';
import { marksOf, needsByFamily, portfolioItem, portfolioNews, portfolioView } from '../../../src/shared/portfolio/view.js';
import { addFill } from '../../../src/shared/trading/ledger.js';
import { BOOK as SAMPLE_BOOK, gearGiven } from '../../renderer/views/portfolioSamples.js';
import { playsIn } from '../market/playsIn.js';
import {
  ARROW, CLAWS, COINS, GLOVES, HOUR, M, NOW, PICKAXE, RAPIER, RING, SCIMITAR, SCYTHE, SCYTHE_EMPTY, SHARK, TODAY, WEBWEAVER, WHIP,
  accountOf, ago, bookOf, givenFor, index, offerOf, prices, stretch, tradeOf, usedOf,
} from './data.js';

const viewOf = (held, over) => portfolioView(givenFor(held, over));
const DAY_MS = 24 * HOUR;

// An account with something of everything. Paid: the whip 1.2M, one of two claws 50M, and by My Trades the scythe 450M.
// The rapier was sold for 10M more than it cost, less 2M tax.
const HELD = { bank: [[SCYTHE], [CLAWS, 2], [RING], [SCIMITAR], [GLOVES], [SHARK, 10], [COINS, 5 * M]], inventory: [], equipment: [[WHIP]] };
const BOOK = bookOf(
  ['buy', WHIP, 1, 1_200_000, ago(60)], ['buy', CLAWS, 1, 50 * M, ago(50)],
  ['buy', RAPIER, 1, 90 * M, ago(90)], ['sell', RAPIER, 1, 100 * M, ago(20)],
);
const TRADES = [tradeOf(SCYTHE_EMPTY, 1, 450 * M, ago(30))];
const everything = { book: BOOK, trades: TRADES, use: usedOf({ [WHIP]: { worn: [ago(1)] }, [CLAWS]: {}, [RING]: {} }) };

const VIEW_KEYS = [
  'accountId', 'today', 'bank', 'noPrices', 'marketView', 'ironman', 'premium', 'settings', 'watch', 'hasWorn', 'items', 'totals', 'dealings', 'look', 'past', 'month', 'needs', 'unread',
];
const ITEM_KEYS = ['itemId', 'value', 'high', 'use', 'mark', 'cost', 'bought', 'month', 'advice'];
const COST_KEYS = ['known', 'missing', 'unaccounted', 'onTheWay', 'total', 'average', 'realized', 'soldUnknown', 'sources', 'inTrades'];
const TOTAL_KEYS = ['value', 'paid', 'paidItems', 'worth', 'change', 'realized', 'unknownSold', 'worn', 'idle', 'missing', 'high'];

describe('what the answer holds, and for whom', () => {
  it.each(['premium', 'free', 'ironman'])('every key is there for %s, whatever is in it', (access) => {
    const view = viewOf(HELD, { ...everything, access });

    expect(Object.keys(view)).toEqual(VIEW_KEYS);
    expect(Object.keys(view.totals)).toEqual(TOTAL_KEYS);
    expect(Object.keys(view.items)).toEqual(['abyssal whip', 'barrows gloves', 'berserker ring', 'dragon claws', 'dragon scimitar', 'scythe of vitur']);
    for (const item of Object.values(view.items)) expect(Object.keys(item)).toEqual(ITEM_KEYS);
  });

  it('is the Bank view as it is, with the portfolio beside it', () => {
    const given = givenFor(HELD, everything);
    const view = portfolioView(given);

    expect(view.bank).toBe(given.bank);
    expect(view).toMatchObject({ accountId: 'hash:1', today: TODAY, ironman: false, premium: true, settings: given.settings, hasWorn: true, unread: [] });
    expect(view.watch).toEqual({ state: 'ready', since: ago(40), last: TODAY, days: 41, readyOn: ago(10), leftOut: [], otherSave: false, keptOut: [] });
    const said = { leftOut: ['combat'], otherSave: { why: 'two-names', canClaim: true, isKnown: true, name: 'Test Main' }, keptOut: ['bank'] };
    expect(portfolioView({ ...given, ...said }).watch).toMatchObject({ state: 'ready', ...said });
  });

  it('with premium an item has its cost, its price movement and what to make of it', () => {
    const { items } = viewOf(HELD, everything);

    expect(items['scythe of vitur']).toMatchObject({
      itemId: SCYTHE_EMPTY, value: 500 * M, high: true, mark: null,
      cost: { known: 1, missing: 0, unaccounted: 0, onTheWay: 0, total: 450 * M, average: 450 * M, realized: null, soldUnknown: 0, sources: ['trade'], inTrades: false },
      bought: { gp: 50 * M, share: 50 / 450, tone: 'up' }, month: { gp: 100 * M, share: 0.25, tone: 'up' },
    });
    expect(Object.keys(items['abyssal whip'].cost)).toEqual(COST_KEYS);
    expect(items['abyssal whip'].month).toEqual({ gp: -500_000, share: -0.25, tone: 'down' });
    expect(items['abyssal whip'].advice).toEqual({ state: 'keep', about: 1, line: 'You had it on when PvMCore last looked.' });
    expect(items['barrows gloves']).toMatchObject({ itemId: GLOVES, value: null, high: null, bought: null, month: null, advice: null });
  });

  it('without premium there is nothing that costs premium in it, only that My Trades knows of a purchase', () => {
    const view = viewOf(HELD, { ...everything, access: 'free' });

    expect(view).toMatchObject({ ironman: false, premium: false, month: 'off', needs: 'off' });
    for (const item of Object.values(view.items)) expect(item).toMatchObject({ month: null, advice: null });
    expect(view.items['scythe of vitur']).toMatchObject({ bought: null, cost: { known: 0, missing: 1, total: null, average: null, sources: [], inTrades: true } });
    expect(view.items['abyssal whip'].cost).toMatchObject({ known: 1, total: 1_200_000, inTrades: false });
    expect(view.items['abyssal whip'].bought).toEqual({ gp: 300_000, share: 0.25, tone: 'up' });
    expect(JSON.stringify(view)).not.toContain(String(450 * M));
  });

  it('a trade without a purchase in it is no purchase that is hidden', () => {
    const { items } = viewOf(HELD, { access: 'free', trades: [tradeOf(CLAWS, 0)] });
    expect(items['dragon claws'].cost.inTrades).toBe(false);
  });

  // Sold and closed it says nothing of the claws that are there now, which came some other way.
  it('a trade of which nothing is left is none either, and the price of what is there is missing', () => {
    const { trades: [sold] } = addFill({ version: 1, trades: [tradeOf(CLAWS, 1, 38 * M, ago(30), { closed: false })] }, `t${CLAWS}`, 'sell', { quantity: 1, price: 41 * M, at: NOW }, { now: NOW, id: 's' }).ledger;
    const kept = tradeOf(CLAWS, 1, 38 * M, ago(30));
    const held = { bank: [[CLAWS]], inventory: [], equipment: [] };
    const free = (trade) => viewOf(held, { access: 'free', trades: [trade] });

    expect(free(sold).items['dragon claws'].cost.inTrades).toBe(false);
    expect(free(sold).totals.missing).toBe(1);
    expect(free(kept).items['dragon claws'].cost.inTrades).toBe(true);
    expect(free(kept).totals.missing).toBe(0);
    expect(free(tradeOf(CLAWS, 1, 38 * M, ago(30), { closed: false })).items['dragon claws'].cost.inTrades).toBe(true);
  });

  it('an ironman reads of value and use, and no word of buying, selling or prices that moved', () => {
    const view = viewOf(HELD, { ...everything, access: 'ironman' });

    expect(view).toMatchObject({ ironman: true, premium: false, look: [], past: [], month: 'off', needs: 'off' });
    expect(view.totals).toEqual({ value: 588_560_000, paid: null, paidItems: null, worth: null, change: null, realized: null, unknownSold: null, worn: 1, idle: 2, missing: null, high: 4 });
    for (const item of Object.values(view.items)) expect(item).toMatchObject({ mark: null, cost: null, bought: null, month: null, advice: null });
    expect(view.items['dragon claws']).toMatchObject({ value: 80 * M, high: true, use: { state: 'idle' } });
  });
});

describe('the totals', () => {
  // Worth: the whip 1.5M, the scythe 500M, two claws 80M, the ring 2M, the scimitar 60K, and 5M coins.
  it('add up', () => {
    expect(viewOf(HELD, everything).totals).toEqual({
      value: 588_560_000,
      paid: 501_200_000, // 1.2M + 450M + 50M
      paidItems: 3,
      worth: 541_500_000, // 1.5M + 500M + one of the claws
      change: { gp: 40_300_000, share: 40_300_000 / 501_200_000, tone: 'up' },
      realized: 8 * M,
      unknownSold: 0,
      worn: 1,
      idle: 2, // the claws and the ring
      missing: 1, // the ring: of the claws one is known
      high: 4,
    });
  });

  it('leave out without premium what My Trades knows, and do not call it a missing price', () => {
    expect(viewOf(HELD, { ...everything, access: 'free' }).totals).toMatchObject({ paid: 51_200_000, paidItems: 2, worth: 41_500_000, change: { gp: -9_700_000 }, realized: 8 * M, missing: 1 });
  });

  it('keep the three figures together: what has no price now is not in what was paid', () => {
    const { [CLAWS]: none, ...latest } = prices;
    expect(viewOf(HELD, { ...everything, latest }).totals).toMatchObject({ paid: 451_200_000, paidItems: 2, worth: 501_500_000 });
  });

  it('take each copy of which the price is known, and no other', () => {
    const { items, totals } = viewOf({ bank: [[CLAWS, 3], [WHIP, 2]], inventory: [], equipment: [] }, { book: bookOf(['buy', CLAWS, 2, 50 * M, ago(50)], ['buy', WHIP, 2, 1 * M, ago(50)]) });

    expect(items['dragon claws'].bought).toMatchObject({ gp: -20 * M, tone: 'down' });
    expect(items['abyssal whip'].bought).toMatchObject({ gp: 1 * M, tone: 'up' });
    expect(totals).toMatchObject({ paid: 102 * M, worth: 83 * M, change: { gp: -19 * M } });
  });

  it('tell what was paid where there are no prices at all, and nothing of what it is worth', () => {
    expect(viewOf(HELD, { ...everything, latest: null, past: null }).totals).toEqual({
      value: null, paid: 501_200_000, paidItems: 3, worth: null, change: null, realized: 8 * M, unknownSold: 0, worn: 1, idle: null, missing: null, high: null,
    });
  });

  it('do not call what was never written down 0', () => {
    expect(viewOf(HELD, { use: everything.use }).totals).toMatchObject({ paid: null, paidItems: 0, worth: null, change: null, realized: null, missing: 4 });
  });

  it('count from the value the player set', () => {
    const settings = { ...givenFor(HELD).settings, minValue: 2 * M };
    expect(viewOf(HELD, { ...everything, settings }).totals.high).toBe(3);
    expect(viewOf(HELD, { ...everything, settings: { ...settings, minValue: 2 * M + 1 } }).totals.high).toBe(2);
  });

  it('do not count while the bank was never read: what is worn is not all there is', () => {
    const view = viewOf({ inventory: [], equipment: [[WHIP]] }, everything);

    expect(view.totals).toMatchObject({ worn: 1, idle: null, missing: null, high: null, paid: 1_200_000 });
  });

  it('do not know what is worn where that was never read', () => {
    const view = viewOf({ bank: [[WHIP]] }, everything);
    expect(view.hasWorn).toBe(false);
    expect(view.totals.worn).toBeNull();
  });

  it('say nothing of gear while the item data is not there', () => {
    const given = givenFor(HELD, everything);
    const view = portfolioView({ ...given, bank: { ...given.bank, totalValue: null, dataAt: null, slots: [] }, index: { families: new Map(), familyOf: () => null } });

    expect(view.items).toEqual({});
    expect(view.past).toEqual([]);
    expect(view.totals).toEqual({ value: null, paid: null, paidItems: null, worth: null, change: null, realized: null, unknownSold: null, worn: null, idle: null, missing: null, high: null });
    expect(view.dealings).toBeNull();
  });
});

describe('gear without a purchase price', () => {
  const missing = (over) => viewOf({ bank: [[CLAWS], [RING]], inventory: [], equipment: [] }, over).totals.missing;

  it('is counted until the player says that there is none to know', () => {
    expect(missing()).toBe(2);
    for (const cost of ['drop', 'forgotten']) expect(missing({ book: setMark(bookOf(), CLAWS, { cost }).book })).toBe(1);
    expect(missing({ book: setMark(bookOf(), CLAWS, { keep: true }).book })).toBe(2);
  });

  it('is not known where a file could not be read that may name it', () => {
    expect(missing({ trades: null, unread: ['trades'] })).toBeNull();
    expect(missing({ book: null, unread: ['book'] })).toBeNull();
  });
});

describe('gear that was there before an offer for more of it', () => {
  // Claws in the bank that was read yesterday, and a purchase of today that still lies in the Grand Exchange.
  const held = { bank: [[CLAWS]], inventory: [], equipment: [] };
  const book = { ...bookOf(), offers: [offerOf(CLAWS, 1, 30 * M, TODAY)] };

  it('was not bought by it, and has no price', () => {
    const { items, totals } = viewOf(held, { book, use: usedOf({ [CLAWS]: {} }) });
    expect(items['dragon claws'].cost).toMatchObject({ known: 0, missing: 1, total: null });
    expect(items['dragon claws'].bought).toBeNull();
    expect(totals).toMatchObject({ paid: null, missing: 1 });
  });

  it('may be what was bought where nobody saw it before', () => {
    for (const use of [usedOf({}), null]) expect(viewOf(held, { book, use }).items['dragon claws'].cost).toMatchObject({ known: 1, missing: 0, total: 30 * M });
  });
});

describe('gear of which some was sold', () => {
  const held = { bank: [[CLAWS]], inventory: [], equipment: [] };
  const costOf = (over) => viewOf(held, over).items['dragon claws'].cost;
  // Two for 40M each, and one sold for 50M, less 1M tax.
  const book = bookOf(['buy', CLAWS, 2, 40 * M, ago(50)], ['sell', CLAWS, 1, 50 * M, ago(20)]);

  it('says what that earned, beside what the one that is there cost', () => {
    expect(costOf({ book })).toMatchObject({ known: 1, missing: 0, total: 40 * M, realized: 9 * M, soldUnknown: 0, onTheWay: 0 });
  });

  // Three were bought at 40M and one of them was sold for 50M, 49M after tax. Then another one is lost.
  it('is the same where one more is gone, which is said beside it', () => {
    const book = bookOf(['buy', CLAWS, 3, 40 * M, ago(30)], ['sell', CLAWS, 1, 50 * M, ago(10)]);
    const costWith = (qty) => viewOf({ bank: [[CLAWS, qty]], inventory: [], equipment: [] }, { book }).items['dragon claws'].cost;
    expect(costWith(2)).toMatchObject({ known: 2, unaccounted: 0, realized: 9 * M, soldUnknown: 0 });
    expect(costWith(1)).toMatchObject({ known: 1, unaccounted: 1, realized: 9 * M, soldUnknown: 0 });
  });

  it('says of how many it is not known', () => {
    expect(costOf({ book: bookOf(['sell', CLAWS, 2, 50 * M, ago(20)]) })).toMatchObject({ known: 0, missing: 1, realized: null, soldUnknown: 2 });
  });

  it('does not take what is on its way to the bank for one that is gone', () => {
    const more = { ...book, offers: [offerOf(CLAWS, 1, 30 * M, TODAY)] };
    expect(costOf({ book: more, use: usedOf({ [CLAWS]: {} }) })).toMatchObject({ known: 1, total: 40 * M, onTheWay: 1, unaccounted: 0 });
  });

  it('leaves out without premium what a trade of My Trades earned', () => {
    const { trades: [sold] } = addFill({ version: 1, trades: [tradeOf(CLAWS, 1, 38 * M, ago(30), { closed: false })] }, `t${CLAWS}`, 'sell', { quantity: 1, price: 40 * M, at: NOW }, { now: NOW, id: 's' }).ledger;
    expect(costOf({ trades: [sold] }).realized).toBe(1_200_000); // less 800K tax
    expect(costOf({ trades: [sold], access: 'free' }).realized).toBeNull();
  });
});

describe('what a sale would bring beside what was paid', () => {
  // One of the claws brings 39.5M now, less 790K tax.
  const gainOf = (book) => portfolioItem(givenFor({ bank: [[CLAWS, 2]], inventory: [], equipment: [] }, { book }), 'dragon claws').sale.gain;

  it('is what is left of the average price after tax, and the part of it', () => {
    expect(gainOf(bookOf(['buy', CLAWS, 1, 30 * M, ago(50)]))).toEqual({ gp: 8_710_000, share: 8_710_000 / (30 * M) });
    expect(gainOf(bookOf(['buy', CLAWS, 1, 30 * M, ago(50)], ['buy', CLAWS, 1, 50 * M, ago(40)]))).toEqual({ gp: -1_290_000, share: -1_290_000 / (40 * M) });
  });

  it('is in whole gp', () => {
    expect(gainOf(bookOf(['buy', CLAWS, 1, 30 * M, ago(50)], ['buy', CLAWS, 1, 30 * M + 1, ago(40)])).gp).toBe(8_710_000); // less half a gp
  });

  it('is not known where nothing is known of what was paid', () => {
    expect(gainOf(bookOf())).toBeNull();
  });
});

describe('gear that was not seen in use', () => {
  const held = { bank: [[CLAWS], [ARROW, 1000], [WEBWEAVER], [PICKAXE], [SCIMITAR]], inventory: [], equipment: [] };
  const use = usedOf({ [CLAWS]: {}, [ARROW]: {}, [WEBWEAVER]: {}, [PICKAXE]: {}, [SCIMITAR]: {} });

  it('is neither ammunition nor gear that is used where PvMCore does not look, and that says why', () => {
    const { items, totals } = viewOf(held, { use });

    expect(items['dragon claws'].use).toMatchObject({ state: 'idle', lacks: null });
    expect(items['dragon arrow']).toMatchObject({ value: 2 * M, high: true, use: { state: 'unknown', lacks: 'spent' } });
    expect(items['webweaver bow'].use).toMatchObject({ state: 'unknown', lacks: 'wilderness' });
    expect(items['dragon pickaxe'].use).toMatchObject({ state: 'unknown', lacks: 'skilling' });
    expect(totals).toMatchObject({ high: 4, idle: 1 });
  });

  it('says so too where the watching has only begun: more days would not tell', () => {
    const { items } = viewOf(held, { use: usedOf({}, { days: [TODAY], fights: [TODAY] }) });
    expect(Object.fromEntries(Object.entries(items).map(([key, item]) => [key, item.use.lacks]))).toMatchObject({
      'dragon arrow': 'spent', 'webweaver bow': 'wilderness', 'dragon pickaxe': 'skilling', 'dragon claws': 'new',
    });
  });

  it('says since when it lies in the bank, by the days that was read', () => {
    const use = usedOf({ [CLAWS]: { banked: ago(12) }, [RING]: {} }, { bankDays: [ago(20), ago(12), ago(3), TODAY] });
    const { items } = viewOf({ bank: [[CLAWS]], inventory: [[RING]] }, { use });
    expect(items['dragon claws'].use).toMatchObject({ state: 'idle', bankedSince: ago(12), bankReads: 3 });
    expect(items['berserker ring'].use).toMatchObject({ bankedSince: null, bankReads: 0 });
  });

  it('keeps for such gear what was seen of it', () => {
    const { items } = viewOf(held, { use: usedOf({ [WEBWEAVER]: { worn: [ago(3)] }, [PICKAXE]: { worn: [ago(35)] } }) });

    expect(items['webweaver bow'].use).toMatchObject({ state: 'recent', lacks: null, lastWorn: ago(3) });
    expect(items['dragon pickaxe'].use).toMatchObject({ state: 'unknown', lacks: 'skilling', lastWorn: ago(35) });
  });

  it('is said of a family by the days of all its ids, also of those that are not held', () => {
    const { items } = viewOf({ bank: [[SCYTHE]], inventory: [], equipment: [] }, { use: usedOf({ [SCYTHE]: {}, [SCYTHE_EMPTY]: { worn: [ago(2)] } }) });
    expect(items['scythe of vitur'].use).toMatchObject({ state: 'recent', lastWorn: ago(2) });
  });

  it('is not counted before the watching can tell: that none was found would say that all of it is used', () => {
    const idleBy = (over, settings) => viewOf(held, { use: usedOf({ [CLAWS]: {} }, over), settings: { ...givenFor(held).settings, ...settings } }).totals.idle;

    expect(idleBy({})).toBe(1);
    expect(idleBy({ days: [], fights: [] })).toBeNull();
    expect(idleBy({ days: stretch(29), fights: stretch(29) })).toBeNull(); // started a day too late
    expect(idleBy({ days: stretch(40).slice(0, -8) })).toBeNull(); // stopped
    expect(idleBy({}, { watch: false })).toBeNull();
    expect(idleBy({ fights: [ago(20), ago(1)] })).toBeNull(); // too few fights
    expect(idleBy({ fights: stretch(5) })).toBeNull(); // all in one week
  });

  it('is none where all of it was seen in use, or came lately', () => {
    const two = { bank: [[CLAWS], [RING]], inventory: [], equipment: [] };
    expect(viewOf(two, { use: usedOf({ [CLAWS]: { carried: [ago(2)] }, [RING]: { first: ago(3) } }) }).totals.idle).toBe(0);
  });
});

describe('worth a look', () => {
  const held = { bank: [[CLAWS], [RAPIER], [RING], [SCYTHE, 2], [SCIMITAR], [WHIP]], inventory: [], equipment: [] };
  const use = usedOf({ [CLAWS]: {}, [RAPIER]: {}, [RING]: {}, [SCYTHE]: {}, [SCIMITAR]: {}, [WHIP]: { worn: [ago(2)] } });
  const need = { activityId: 'boss:zulrah', name: 'Zulrah', slayer: false, how: 'worn', wanted: null };
  const keysOf = ({ look }) => look.map(({ key }) => key);

  it('with premium is what may be sold, then what to look at again, the dearest of each first', () => {
    const view = viewOf(held, { use, needs: new Map([['ghrazi rapier', [need]]]) });

    expect(view.look).toEqual([
      { key: 'dragon claws', why: "Not seen in use lately, and PvMCore wouldn't pick it for any boss it checked." },
      { key: 'berserker ring', why: "Not seen in use lately, and PvMCore wouldn't pick it for any boss it checked." },
      { key: 'scythe of vitur', why: 'You can wear one. The other is worth 500M.' },
      { key: 'ghrazi rapier', why: "Not seen in use lately, but you'd wear it for Zulrah." },
    ]);
    expect(view.items['ghrazi rapier'].advice).toEqual({ state: 'review', about: 1, line: "Not seen in use lately, but you'd wear it for Zulrah." });
  });

  it('with premium waits for the needs', () => {
    for (const needs of ['waiting', 'failed', 'off']) expect(viewOf(held, { use, needs: null, states: { month: 'ready', needs } }).look).toEqual([]);
  });

  // They are of a bank that was another one: the better weapon may just have been sold.
  it('with premium waits also while the needs are worked out again, and shows them meanwhile', () => {
    const over = { use, needs: new Map([['ghrazi rapier', [need]]]), states: { month: 'ready', needs: 'renewing' } };
    const view = viewOf(held, over);

    expect(view).toMatchObject({ needs: 'renewing', look: [] });
    expect(view.items['dragon claws'].advice).toMatchObject({ state: 'review', line: 'Not seen in use lately, but which bosses need it is being checked again.' });
    expect(portfolioItem(givenFor(held, over), 'ghrazi rapier')).toMatchObject({ needs: [need], advice: { missing: expect.arrayContaining(['Which bosses need it is being checked again.']) } });
  });

  // One of them may be marked "Keep this".
  it('is empty while the marks of the player cannot be read', () => {
    for (const access of ['free', 'premium']) expect(viewOf(held, { use, access, book: null, unread: ['book'] }).look, access).toEqual([]);
  });

  it('without premium is valuable gear that was not seen in use, the dearest first, in the words of what was seen', () => {
    const noted = { ...use, items: { ...use.items, [RAPIER]: { ...use.items[RAPIER], worn: [ago(35)] }, [RING]: { ...use.items[RING], worn: [ago(38)], carried: [ago(33)] } } };
    expect(viewOf(held, { use: noted, access: 'free' }).look).toEqual([
      { key: 'scythe of vitur', why: 'Not seen in use on any of the 41 days PvMCore watched since 16 Nov 2026.' },
      { key: 'ghrazi rapier', why: 'Last seen worn on 21 Nov 2026.' },
      { key: 'dragon claws', why: 'Not seen in use on any of the 41 days PvMCore watched since 16 Nov 2026.' },
      { key: 'berserker ring', why: 'Last seen with you in a fight on 23 Nov 2026.' },
    ]);
  });

  it('without premium counts from when PvMCore watched, where the gear was there before', () => {
    const early = { ...use, items: { ...use.items, [SCYTHE]: { ...use.items[SCYTHE], first: ago(60) } } };
    expect(viewOf(held, { use: early, access: 'free' }).look[0]).toEqual({ key: 'scythe of vitur', why: 'Not seen in use on any of the 41 days PvMCore watched since 16 Nov 2026.' });
  });

  it('leaves out without premium too what the player keeps', () => {
    const book = setMark(bookOf(), SCYTHE_EMPTY, { keep: true }).book;
    expect(keysOf(viewOf(held, { use, book, access: 'free' }))).toEqual(['ghrazi rapier', 'dragon claws', 'berserker ring']);
  });

  it('is five at the most', () => {
    const ids = [4708, 4710, 4712, 4714, 4716, 4718];
    const latest = Object.fromEntries(ids.map((id, i) => [id, { low: (i + 2) * M, high: (i + 2) * M, lowTime: NOW / 1000, highTime: NOW / 1000 }]));
    const many = { bank: ids.map((id) => [id]), inventory: [], equipment: [] };
    for (const access of ['free', 'premium']) {
      const view = viewOf(many, { access, latest, use: usedOf(Object.fromEntries(ids.map((id) => [id, {}]))) });
      expect(view.look.map(({ key }) => view.items[key].itemId), access).toEqual(ids.slice(1).reverse());
    }
  });
});

describe('what is made of an item', () => {
  const held = { bank: [[CLAWS]], inventory: [], equipment: [] };
  const claws = (over) => viewOf(held, { use: usedOf({ [CLAWS]: {} }), ...over }).items['dragon claws'].advice;

  it('takes in what the Grand Exchange and the records say of it', () => {
    expect(claws()).toMatchObject({ state: 'sell' });
    const slot = { slot: 0, side: 'sell', itemId: CLAWS, listed: 40 * M, total: 1, done: 0, spent: 0, state: 'running' };
    expect(claws({ slots: [slot] })).toMatchObject({ state: 'trade' });
    for (const other of [{ side: 'buy' }, { state: 'cancelled' }, { itemId: 4151 }]) expect(claws({ slots: [{ ...slot, ...other }] }).state).not.toBe('trade');
    // Nobody looked yet since PvMCore was started: as the book has it.
    const book = { ...bookOf(), offers: [{ ...offerOf(CLAWS, 1, 40 * M, ago(5)), side: 'sell', total: 2, state: 'running' }] };
    expect(claws({ book }).state).toBe('trade');
    // One that was written down by hand and never finished.
    expect(claws({ trades: [tradeOf(CLAWS, 1, 40 * M, ago(5), { closed: false })] }).state).not.toBe('trade');
    // Another copy was here before.
    expect(claws({ book: bookOf(['buy', CLAWS, 1, 40 * M, ago(5)]) })).toMatchObject({ state: 'keep', line: 'You only just bought it.' });
  });
});

describe('a bank that was read long ago', () => {
  const held = { bank: [[CLAWS]], inventory: [], equipment: [] };
  const claws = (readOn) => viewOf(held, { use: usedOf({ [CLAWS]: {} }), account: accountOf(held, { readOn }) });

  it('is no ground to advise a sale by', () => {
    expect(claws(ago(7)).items['dragon claws'].advice.state).toBe('sell');
    expect(claws(ago(10))).toMatchObject({
      items: { 'dragon claws': { advice: { state: 'review', line: 'Not seen in use lately, but your bank was last read 10 days ago.' } } },
    });
  });
});

describe('what the player said of an item', () => {
  it('is found under any id of its family, and that of two ids is one', () => {
    const { book } = setMark(setMark(bookOf(), SCYTHE_EMPTY, { keep: true }).book, SCYTHE, { cost: 'drop' });
    expect(viewOf(HELD, { book }).items['scythe of vitur'].mark).toEqual({ keep: true, cost: 'drop' });
  });
});

describe('a file that could not be read', () => {
  it('takes its own part out of the answer and leaves the rest', () => {
    const withoutBook = viewOf(HELD, { ...everything, book: null, unread: ['book'] });
    expect(withoutBook).toMatchObject({ unread: ['book'], past: [], totals: { value: 588_560_000, paid: null, paidItems: null, realized: null, idle: 2 } });
    expect(withoutBook.items['abyssal whip']).toMatchObject({ value: 1_500_000, cost: null, bought: null, mark: null, use: { state: 'worn' } });
    // The ring may be marked "Keep this", or bought yesterday.
    expect(withoutBook.items['berserker ring'].advice).toMatchObject({ state: 'review', line: 'Not seen in use lately, but your purchases and marks could not be read.' });

    const withoutUse = viewOf(HELD, { ...everything, use: null, unread: ['use'] });
    expect(withoutUse).toMatchObject({ unread: ['use'], watch: null, look: [], totals: { idle: null, paid: 501_200_000, missing: 1 } });
    expect(withoutUse.items['abyssal whip']).toMatchObject({ use: null, advice: null, cost: { known: 1 } });
  });

  it('where it is that of My Trades, what was sold is not known in full, and gear may stand in a trade', () => {
    const view = viewOf(HELD, { ...everything, trades: null, unread: ['trades'] });

    expect(view.totals).toMatchObject({ paid: 51_200_000, realized: null, missing: null });
    expect(view.items['berserker ring'].advice).toMatchObject({ state: 'review', line: 'Not seen in use lately, but My Trades could not be read.' });
    // Without premium the trades do not count anyway.
    expect(viewOf(HELD, { ...everything, trades: null, unread: ['trades'], access: 'free' }).totals.realized).toBe(8 * M);
  });
});

describe('what is no longer there', () => {
  const none = { bank: [[COINS, 5]], inventory: [], equipment: [] };
  const names = ({ past }) => past.map(({ name }) => name);

  it('is listed by name with what selling it earned', () => {
    const book = bookOf(['buy', RAPIER, 1, 90 * M, ago(90)], ['sell', RAPIER, 1, 100 * M, ago(20)], ['sell', CLAWS, 2, 40 * M, ago(9)], ['buy', RING, 1, 3 * M, ago(80)]);
    const view = viewOf(none, { book });

    expect(view.past).toEqual([
      { key: 'berserker ring', itemId: RING, name: 'Berserker ring', image: expect.any(String), realized: null, soldUnknown: 0, isAside: false },
      { key: 'dragon claws', itemId: CLAWS, name: 'Dragon claws', image: expect.any(String), realized: null, soldUnknown: 2, isAside: false },
      { key: 'ghrazi rapier', itemId: RAPIER, name: 'Ghrazi rapier', image: expect.any(String), realized: 8 * M, soldUnknown: 0, isAside: false },
    ]);
    expect(view.totals).toMatchObject({ realized: 8 * M, paid: null, paidItems: 0 });
  });

  it('holds what only My Trades knows with premium alone', () => {
    expect(names(viewOf(none, { trades: TRADES }))).toEqual(['Scythe of Vitur']);
    expect(names(viewOf(none, { trades: TRADES, access: 'free' }))).toEqual([]);
  });

  it('does not hold what was just bought and is on its way to the bank', () => {
    const offer = offerOf(RAPIER, 1, 90 * M, TODAY);
    expect(names(viewOf(none, { book: { ...bookOf(), offers: [offer] } }))).toEqual([]);
    expect(names(viewOf(none, { book: { ...bookOf(['sell', RAPIER, 1, 90 * M, ago(9)]), offers: [offer] } }))).toEqual(['Ghrazi rapier']);
  });

  it('holds a record the player left out: only there it can be counted again', () => {
    const offer = offerOf(RAPIER, 1, 90 * M, ago(9));
    expect(names(viewOf(none, { book: setCounted({ ...bookOf(), offers: [offer] }, 'o1', 'no').book }))).toEqual(['Ghrazi rapier']);
  });

  it('is not said of gear that may lie where PvMCore has not looked, unless the records say that it was sold', () => {
    const book = bookOf(['buy', RAPIER, 1, 90 * M, ago(90)], ['sell', RAPIER, 1, 100 * M, ago(20)], ['buy', RING, 1, 3 * M, ago(80)], ['buy', CLAWS, 2, 40 * M, ago(80)]);
    const view = viewOf({ inventory: [], equipment: [[CLAWS]] }, { book });

    expect(names(view)).toEqual(['Ghrazi rapier']);
    // Nor that a copy is gone.
    expect(view.items['dragon claws'].cost).toMatchObject({ known: 1, unaccounted: null });
    expect(viewOf({ bank: [[CLAWS]], inventory: [], equipment: [] }, { book }).items['dragon claws'].cost.unaccounted).toBe(1);
  });
});

describe('one item', () => {
  const given = givenFor(HELD, {
    ...everything, setups: [{ name: 'Zulrah', ids: [SCYTHE, WHIP] }, { name: 'Vorkath', ids: [CLAWS] }, { name: 'Zulrah', ids: [SCYTHE_EMPTY] }],
    needs: new Map([['scythe of vitur', [{ activityId: 'boss:zulrah', name: 'Zulrah', slayer: false, how: 'worn', wanted: 'focus' }]]]), unchecked: ['Callisto'],
  });

  it('has all of the list, and what the list leaves out', () => {
    const item = portfolioItem(given, 'scythe of vitur');

    expect(Object.keys(item)).toEqual([
      'accountId', 'key', 'name', 'slot', 'image', 'qty', 'locations', 'counts', 'price', 'lessCopy', ...ITEM_KEYS, 'needs', 'saved', 'sale', 'history', 'chart',
    ]);
    const { advice, ...listed } = portfolioView(given).items['scythe of vitur'];
    expect(item).toMatchObject(listed);
    expect(item).toMatchObject({
      accountId: 'hash:1', name: 'Scythe of Vitur', slot: 'weapon', qty: 1, locations: ['bank'], counts: { bank: 1 }, price: 500 * M,
      needs: [{ activityId: 'boss:zulrah', name: 'Zulrah', how: 'worn', wanted: 'focus' }], saved: ['Zulrah'],
      sale: { sell: 495 * M, tax: 5 * M, net: 490 * M, gain: { gp: 40 * M, share: 40 / 450 }, buyBack: 505 * M, ageMs: HOUR },
      history: [{ kind: 'trade', side: 'buy', quantity: 1, price: 450 * M }],
      chart: { itemId: SCYTHE_EMPTY, lookback: '6m' }, // bought 30 days ago, a day more than the last 30 days are sure to hold
    });
    expect(item.advice).toMatchObject({ ...advice, missing: expect.arrayContaining(['Callisto could not be checked.']) });
    expect(item.advice.reasons).toContainEqual({ good: true, text: 'From your bank, PvMCore would wear it for Zulrah.' });
  });

  it('shows the price since it was first seen where no purchase is known, by its own id', () => {
    expect(portfolioItem(given, 'berserker ring').chart).toEqual({ itemId: RING, lookback: '6m' });
    expect(portfolioItem({ ...given, use: usedOf({ [RING]: { first: ago(3) } }) }, 'berserker ring').chart).toEqual({ itemId: RING, lookback: '30d' });
    expect(portfolioItem(given, 'barrows gloves').chart).toBeNull();
  });

  it('shows the price since the copy it has was bought, not one that was sold before', () => {
    const book = bookOf(['buy', RING, 1, M, ago(200)], ['sell', RING, 1, 2 * M, ago(190)], ['buy', RING, 1, 2 * M, ago(3)]);
    expect(portfolioItem({ ...given, book }, 'berserker ring').chart.lookback).toBe('30d');
  });

  it('without premium has what the player wrote down, and nothing of the rest', () => {
    const free = { ...given, access: 'free' };
    expect(portfolioItem(free, 'abyssal whip')).toMatchObject({ needs: null, saved: null, sale: null, chart: null, month: null, advice: null, cost: { known: 1 }, history: [{ kind: 'typed', id: 'e1' }] });
    expect(portfolioItem(free, 'scythe of vitur')).toMatchObject({ cost: { inTrades: true }, history: [] });
  });

  it('for an ironman has its place, its value and its use', () => {
    expect(portfolioItem({ ...given, access: 'ironman' }, 'abyssal whip')).toMatchObject({
      qty: 1, price: 1_500_000, use: { state: 'worn' }, mark: null, cost: null, bought: null, needs: null, saved: null, sale: null, history: [], chart: null,
    });
  });

  it('is found by its records alone too', () => {
    expect(portfolioItem(given, 'ghrazi rapier')).toMatchObject({
      name: 'Ghrazi rapier', slot: 'weapon', qty: 0, locations: [], counts: {}, itemId: RAPIER, price: 100 * M, advice: null,
      history: [{ side: 'sell', id: 'e4' }, { side: 'buy', id: 'e3' }], chart: { itemId: RAPIER, lookback: '6m' },
    });
    expect(portfolioItem({ ...given, access: 'ironman' }, 'ghrazi rapier')).toBeNull();
  });

  it('is null for gear of which there is nothing', () => {
    for (const key of ['webweaver bow', 'shark', '', null]) expect(portfolioItem(given, key)).toBeNull();
  });

  it('does not know the setups that were not read', () => {
    expect(portfolioItem({ ...given, setups: null }, 'abyssal whip').saved).toBeNull();
    expect(portfolioItem(given, 'berserker ring').saved).toEqual([]);
  });
});

describe('where a family is needed', () => {
  const zulrah = { activityId: 'boss:zulrah', name: 'Zulrah', how: 'worn' };
  const vorkath = { activityId: 'boss:vorkath', name: 'Vorkath', how: 'worn' };
  const brought = (need) => ({ ...need, how: 'brought' });
  const byFamily = (needed) => needsByFamily(new Map(needed), [vorkath, zulrah], (id) => index.familyOf(id)?.key ?? null);

  it('is where one of its ids is, each place once and in the order of the places', () => {
    expect(byFamily([[SCYTHE, [zulrah]], [SCYTHE_EMPTY, [vorkath, zulrah]], [SHARK, [zulrah]]])).toEqual(new Map([['scythe of vitur', [vorkath, zulrah]]]));
  });

  it('says worn before brought, whichever comes first', () => {
    for (const needed of [[[SCYTHE, [brought(zulrah)]], [SCYTHE_EMPTY, [zulrah]]], [[SCYTHE, [zulrah]], [SCYTHE_EMPTY, [brought(zulrah)]]]]) {
      expect(byFamily(needed).get('scythe of vitur')).toEqual([zulrah]);
    }
    expect(byFamily([[SCYTHE, [brought(zulrah)]]]).get('scythe of vitur')).toEqual([brought(zulrah)]);
  });
});

describe('what an alert may tell of', () => {
  it('is every item with its move over all copies, and its use as it was seen', () => {
    const held = { bank: [[WHIP, 3], [WEBWEAVER], [GLOVES], [ARROW, 100]], inventory: [], equipment: [] };
    const given = givenFor(held, { book: setMark(bookOf(), WHIP, { keep: true }).book, use: usedOf({ [WEBWEAVER]: {} }) });
    const news = Object.fromEntries(portfolioNews(given).map((item) => [item.key, item]));

    expect(news['abyssal whip']).toMatchObject({ name: 'Abyssal whip', value: 4_500_000, month: { gp: -500_000 }, monthGp: -1_500_000, blind: null, spent: false, keep: true });
    expect(news['webweaver bow']).toMatchObject({ use: { state: 'idle' }, month: { gp: 0 }, monthGp: 0, blind: 'wilderness', keep: false });
    expect(news['barrows gloves']).toMatchObject({ value: null, month: null, monthGp: null });
    expect(news['dragon arrow'].spent).toBe(true);
  });

  it('does not say that nothing is kept while the marks cannot be read', () => {
    const given = givenFor({ bank: [[WHIP]], inventory: [], equipment: [] }, { book: null, unread: ['book'] });
    expect(portfolioNews(given)).toMatchObject([{ key: 'abyssal whip', monthGp: -500_000, keep: null }]);
  });
});

describe('putting it together', () => {
  it('changes nothing of what it is given', () => {
    const given = givenFor(HELD, everything);
    const before = JSON.stringify([given.bank, given.book, given.trades, given.use]);
    portfolioView(given);
    expect(JSON.stringify([given.bank, given.book, given.trades, given.use])).toBe(before);
  });

  // The page is put together again on every sync. It takes some 17 ms on a desktop, and took 103 on a busy machine of GitHub:
  // the limit is for work that grows out of hand, and the best of a few runs counts.
  it('takes no noticeable time for a bank of 800 items, each used and traded for years', () => {
    const ids = [...index.families.values()].filter(({ key, rows }) => index.familyOf(rows[0].id).key === key).slice(0, 800).map(({ rows }) => rows[0].id);
    const latest = Object.fromEntries(ids.map((id, i) => [id, { low: (i + 1) * M, high: (i + 1) * M, lowTime: NOW / 1000, highTime: NOW / 1000 }]));
    const days = stretch(399);
    const given = givenFor({ bank: ids.map((id) => [id]), inventory: [], equipment: [] }, {
      latest, past: latest, use: usedOf(Object.fromEntries(ids.map((id) => [id, { first: days[0], worn: days, fight: days, carried: days }])), { days, fights: days, bankDays: days }),
      book: { ...bookOf(...ids.slice(0, 500).flatMap((id) => [['buy', id, 2, M, ago(60)], ['sell', id, 1, M, ago(9)]])) },
      setups: Array.from({ length: 30 }, (_, i) => ({ name: `Setup ${i}`, ids: ids.slice(i * 20, i * 20 + 40) })),
    });

    const times = Array.from({ length: 5 }, () => {
      const start = performance.now();
      expect(Object.keys(portfolioView(given).items)).toHaveLength(800);
      return performance.now() - start;
    });
    expect(Math.min(...times)).toBeLessThan(1000);
  });
});

// --- another market -------------------------------------------------------------------------------

const VIEW_OF_HARDCORE = Object.freeze({ name: 'Test Main', market: 'hardcore', basis: 'seen', ask: null });
// Hardcore Worlds until ten days ago, the main game since.
const MOVED = playsIn(NOW, ['hardcore'], ['main', NOW - 10 * DAY_MS]);
const asideOf = ({ entries = [], offers = [], trades = [] }, file = MOVED) => asideRows(file, { entries, offers, trades }, { bankAt: null });

describe('records of another market', () => {
  const [bought, sold] = [bookOf(['buy', WHIP, 1, 1 * M, ago(30)]), bookOf(['sell', WHIP, 1, 9 * M, ago(2)])];

  it('bought at 1M on Hardcore Worlds and sold at 9M in the main game is no profit', () => {
    const given = givenFor({ bank: [[CLAWS]], inventory: [], equipment: [] }, { book: { ...bought, entries: sold.entries }, aside: asideOf(bought) });
    expect(portfolioView(given)).toMatchObject({ totals: { realized: null }, past: [{ key: 'abyssal whip', realized: null, soldUnknown: 1, isAside: false }] });
    const item = portfolioItem(given, 'abyssal whip');
    expect(item.cost).toMatchObject({ realized: null, soldUnknown: 1, known: 0 });
    expect(item.history.map(({ side, price, market, counts }) => [side, price, market, counts])).toEqual([['sell', 9 * M, 'main', 1], ['buy', 1 * M, 'hardcore', 0]]);
  });

  it('are not what was paid, and not since when the price is shown', () => {
    const own = givenFor(HELD, { book: bookOf(['buy', WHIP, 1, 1_200_000, ago(5)]) });
    const both = { ...own, aside: asideOf(bookOf(['buy', WHIP, 1, 1 * M, ago(200)])) };
    const [alone, beside] = [portfolioItem(own, 'abyssal whip'), portfolioItem(both, 'abyssal whip')];
    expect({ ...beside, history: null }).toEqual({ ...alone, history: null });
    expect(beside.history).toHaveLength(2);
    const { totals, items } = portfolioView(both);
    expect({ totals, items }).toEqual({ totals: portfolioView(own).totals, items: portfolioView(own).items });
  });

  it('say nothing of since when the price is shown where they are all there is', () => {
    const chartOf = (aside) => portfolioItem(givenFor(HELD, { aside }), 'abyssal whip').chart;
    expect(chartOf(asideOf(bookOf(['buy', WHIP, 1, 1 * M, ago(200)])))).toEqual(chartOf([]));
  });

  it('do not make gear gone that may lie in a container nobody read', () => {
    const past = (records) => portfolioView(givenFor({ bank: [[CLAWS]] }, { aside: asideOf(records) })).past.map(({ key }) => key);
    expect(past(bought)).toEqual([]);
    expect(past(BOOK)).toEqual(['ghrazi rapier']);
  });

  it('of gear that is gone are listed also where none of them counts, and say so', () => {
    const { past, totals } = portfolioView(givenFor({ bank: [[CLAWS]], inventory: [], equipment: [] }, { aside: asideOf(bought) }));
    expect(past).toEqual([{ key: 'abyssal whip', itemId: WHIP, name: 'Abyssal whip', image: expect.any(String), realized: null, soldUnknown: 0, isAside: true }]);
    expect(totals).toMatchObject({ paid: null, paidItems: 0, realized: null });
  });

  it('that stand in My Trades are shown with premium, like those that count', () => {
    const aside = asideOf({ trades: [tradeOf(CLAWS, 1, 50 * M, ago(30))] });
    const historyFor = (access) => portfolioItem(givenFor(HELD, { access, aside: access === 'ironman' ? [] : aside }), 'dragon claws').history;
    expect([historyFor('premium').length, historyFor('free').length, historyFor('ironman').length]).toEqual([1, 0, 0]);
    expect(portfolioView(givenFor(HELD, { access: 'free', aside })).items['dragon claws'].cost.inTrades).toBe(false);
  });
});

describe('an account that gets no prices', () => {
  // As the desk hands it over: the marks are there, and every record is put aside.
  const marked = setMark(setMark(bookOf(), CLAWS, { keep: true, cost: null }).book, RING, { keep: false, cost: 'drop' }).book;
  const without = (access, over = {}) => givenFor(HELD, {
    ...everything, access, latest: null, past: null, noPrices: VIEW_OF_HARDCORE, needs: null, states: { month: 'off', needs: 'off' }, book: marked, trades: [],
    aside: access === 'ironman' ? [] : asideOf({ ...BOOK, trades: TRADES }), ...over,
  });

  it.each(['premium', 'free', 'ironman'])('has every field, no figure that rests on a price or a sum, and why, for %s', (access) => {
    const view = portfolioView(without(access));
    expect(Object.keys(view)).toEqual(VIEW_KEYS);
    expect(view.noPrices).toEqual(VIEW_OF_HARDCORE);
    expect(view).toMatchObject({ month: 'off', needs: 'off', look: [] });
    expect(view.totals).toEqual({ ...Object.fromEntries(TOTAL_KEYS.map((key) => [key, null])), worn: 1 });
    for (const item of Object.values(view.items)) {
      expect(Object.keys(item)).toEqual(ITEM_KEYS);
      expect(item).toMatchObject({ value: null, high: null, cost: null, bought: null, month: null, advice: null });
    }
    expect(view.items['abyssal whip'].use).toMatchObject({ state: 'worn' });
  });

  it('keeps what the player said of its gear', () => {
    const { items } = portfolioView(without('premium'));
    expect(items['dragon claws'].mark).toEqual({ keep: true, cost: null });
    expect(items['berserker ring'].mark).toEqual({ keep: false, cost: 'drop' });
  });

  it.each(['premium', 'free'])('shows what was bought and sold, and works nothing out of it, for %s', (access) => {
    const item = portfolioItem(without(access), 'abyssal whip');
    expect(item).toMatchObject({ price: null, value: null, cost: null, bought: null, month: null, advice: null, needs: null, sale: null, chart: null });
    expect(item.history).toMatchObject([{ side: 'buy', quantity: 1, price: 1_200_000, counts: 0, tax: null, market: 'hardcore' }]);
  });

  // The item list alone tells what is traded, and a chart is asked for by that.
  it('has no chart, though it is known which item is traded', () => {
    expect(portfolioItem(without('premium'), 'scythe of vitur')).toMatchObject({ itemId: SCYTHE_EMPTY, chart: null });
    expect(portfolioItem({ ...without('premium'), noPrices: null }, 'scythe of vitur').chart).not.toBeNull();
  });

  it('lists the gear that is gone, and not what is on its way to the bank', () => {
    const coming = { ...offerOf(SCIMITAR, 1, 60_000, ago(20)), id: 'o2' };
    const rows = [...asideOf(BOOK), ...asideRows(MOVED, { entries: [], offers: [coming], trades: [] }, { bankAt: null })];
    const held = { bank: [[CLAWS]], inventory: [], equipment: [] };
    const pastOf = (given) => portfolioView({ ...given, bank: givenFor(held, { latest: null }).bank }).past;
    expect(pastOf(without('premium', { aside: rows })).map(({ key, isAside }) => [key, isAside])).toEqual([['abyssal whip', true], ['ghrazi rapier', true]]);
    // It lies in the bank by now, or was sold.
    const arrived = asideRows(MOVED, { entries: [], offers: [{ ...coming, inSlot: false }], trades: [] }, { bankAt: NOW });
    expect(pastOf(without('premium', { aside: arrived })).map(({ key }) => key)).toEqual(['dragon scimitar']);
  });

  it('does not call gear gone that may lie in a container nobody read', () => {
    const pastOf = (records) => portfolioView({ ...without('premium', { aside: asideOf(records) }), bank: givenFor({ bank: [[CLAWS]] }, { latest: null }).bank }).past.map(({ key }) => key);
    expect(pastOf(BOOK)).toEqual(['ghrazi rapier']);
  });
});

// --- how sure Bank is of a record -----------------------------------------------------------------

const MINUTE = 60 * 1000;
const SEEN = NOW - 5 * DAY_MS;
// A Whip bought for 2M in the first slot, which left it a minute after it was seen. What is different is told by `over`.
const whipSeen = (id, since, over = {}) => ({ ...offerOf(WHIP, 1, 2 * M, TODAY), id, at: since, lastAt: since, inSlot: false, closedAt: since + MINUTE, ...over });
// The records with what the desk works out over the whole book (main/portfolio/desk.js). leftOut: when the player left one out, by id.
const inBook = (offers, { leftOut = {}, chosen = [], entries = [] } = {}) => ({
  book: { ...bookOf(...entries), offers }, repeats: repeatsOf(offers, { leftOutAt: ({ id }) => leftOut[id] ?? null }), twins: twinsOf(offers), chosen: new Map(chosen.map((id) => [id, id])),
});
const owning = (qty) => ({ bank: [[WHIP, qty]], inventory: [], equipment: [] });
const whipOf = (qty, over) => portfolioItem(givenFor(owning(qty), over), 'abyssal whip');
const ROW_KEYS = [
  'kind', 'id', 'tradeId', 'side', 'itemId', 'quantity', 'price', 'total', 'tax', 'day', 'at', 'counts', 'same', 'near', 'counted', 'market', 'earned', 'earnedOn', 'wordId', 'state', 'repeats', 'without',
];
const TWICE = [whipSeen('a', SEEN), whipSeen('b', SEEN + 2 * MINUTE)];

describe('how sure Bank is of a record', () => {
  it('a purchase that may be there twice says what was paid without it', () => {
    for (const [qty, total] of [[1, 2 * M], [2, 4 * M]]) {
      const { history, cost } = whipOf(qty, inBook(TWICE));
      expect(cost.total).toBe(total);
      expect(history).toMatchObject([
        { id: 'b', counts: 1, counted: 'auto', state: 'twice', without: 2 * M, repeats: null }, { id: 'a', counts: 1, counted: 'auto', state: 'confirmed', without: null, repeats: null },
      ]);
    }
  });

  // Two bought for 1M each, and a sale of one for 3M, less 60K tax, that is there twice.
  it('a sale that may be there twice says what was earned without it', () => {
    const sale = (id, since) => whipSeen(id, since, { side: 'sell', listed: 3 * M, spent: 3 * M, tax: 60_000 });
    const { history, cost } = whipOf(1, inBook([sale('a', SEEN), sale('b', SEEN + 2 * MINUTE)], { entries: [['buy', WHIP, 2, 1 * M, ago(30)]] }));
    expect(cost.realized).toBe(2 * 1_940_000);
    expect(history[0]).toMatchObject({ id: 'b', side: 'sell', state: 'twice', without: 1_940_000 });
  });

  it('says no sum where there is none without it, or where it would be a loss', () => {
    // None of them is there any more, so nothing was paid for what is.
    const gone = portfolioItem(givenFor({ bank: [[CLAWS]], inventory: [], equipment: [] }, inBook(TWICE)), 'abyssal whip');
    expect(gone.history[0]).toMatchObject({ id: 'b', state: 'twice', without: null });
    const sale = (id, since) => whipSeen(id, since, { side: 'sell' });
    const sold = [sale('a', SEEN), sale('b', SEEN + 2 * MINUTE)];
    for (const [paid, without] of [[3 * M, null], [2 * M, null], [2 * M - 1, 1]]) {
      expect(whipOf(1, inBook(sold, { entries: [['buy', WHIP, 2, paid, ago(30)]] })).history[0], String(paid)).toMatchObject({ id: 'b', state: 'twice', without });
    }
    // What the sales earned is not known where nothing says what they cost.
    expect(whipOf(1, inBook(sold)).history[0]).toMatchObject({ state: 'twice', without: null });
  });

  it('of 300 such rows the newest 20 have a sum', () => {
    const many = Array.from({ length: 301 }, (_, i) => whipSeen(`w${i}`, SEEN + i * 2 * MINUTE));
    const { history } = whipOf(301, inBook(many));
    expect(history.filter(({ state }) => state === 'twice')).toHaveLength(300);
    expect(history.map(({ without }) => without)).toEqual([...Array(20).fill(600 * M), ...Array(281).fill(null)]);
    expect(history[0].id).toBe('w300');
    // What was written down since is none of them.
    const beside = whipOf(301, inBook(many, { entries: Array.from({ length: 25 }, () => ['buy', WHIP, 1, 9 * M, TODAY]) })).history;
    expect(beside.slice(0, 25).every(({ kind }) => kind === 'typed')).toBe(true);
    expect(beside.filter(({ without }) => without !== null).map(({ id }) => id)).toEqual(Array.from({ length: 20 }, (_, i) => `w${300 - i}`));
  });

  it('a repeat that is out counts nothing and keeps its own answer', () => {
    const doubts = inBook([whipSeen('a', SEEN, { counted: 'no' }), whipSeen('b', SEEN + 2 * MINUTE)], { leftOut: { a: SEEN + MINUTE - 1 } });
    const { history, cost } = whipOf(1, doubts);
    expect(history).toMatchObject([{ id: 'b', counts: 0, counted: 'auto', repeats: 'out', state: 'missing', without: null }, { id: 'a', counts: 0, counted: 'no', repeats: null, state: 'corrected' }]);
    expect(cost).toMatchObject({ known: 0, missing: 1, total: null });
    expect(portfolioView(givenFor(owning(1), doubts)).totals).toMatchObject({ paid: null, paidItems: 0, missing: 1 });
    // Neither is it the same as what the player wrote down: that counts.
    const beside = whipOf(1, inBook(doubts.book.offers, { leftOut: { a: SEEN + MINUTE - 1 }, entries: [['buy', WHIP, 1, 2 * M, ago(5)]] }));
    expect(beside.cost).toMatchObject({ known: 1, total: 2 * M, sources: ['typed'] });
    expect(beside.history.find(({ id }) => id === 'b')).toMatchObject({ counts: 0, same: null, near: false, repeats: 'out' });
  });

  it('a repeat that is asked about counts, and has no sum of its own', () => {
    const month = SEEN - 30 * DAY_MS;
    const offers = [whipSeen('a', month, { counted: 'no' }), whipSeen('b', SEEN, { begun: false })];
    const { history, cost } = whipOf(2, inBook(offers, { leftOut: { a: month + MINUTE - 1 }, entries: [['buy', WHIP, 1, 9 * M, ago(60)]] }));
    expect(history[0]).toMatchObject({ id: 'b', counts: 1, counted: 'auto', repeats: 'asked', state: 'twice', without: null });
    expect(cost).toMatchObject({ known: 2, total: 11 * M });
  });

  it('one that was running when it was last seen may be short, and one in its slot is not', () => {
    const running = (over) => whipSeen('a', SEEN, { total: 3, state: 'running', ...over });
    const stateOf = (offer) => whipOf(1, inBook([offer])).history[0].state;
    expect(stateOf(running())).toBe('missing');
    expect(stateOf(running({ inSlot: true, closedAt: null }))).toBe('confirmed');
  });

  it('what the player wrote or said stands, also of its market alone', () => {
    const entries = [['buy', WHIP, 1, 2 * M, ago(9)]];
    const statesOf = (over) => Object.fromEntries(whipOf(4, over).history.map(({ kind, id, state }) => [kind === 'trade' ? 'trade' : id, state]));
    const offers = [...TWICE, whipSeen('c', SEEN - 2 * DAY_MS, { slot: 1, counted: 'yes' })];
    expect(statesOf({ ...inBook(offers, { entries }), trades: [tradeOf(WHIP, 1, 9 * M, ago(20))] })).toEqual({ trade: 'corrected', e1: 'corrected', a: 'confirmed', b: 'twice', c: 'corrected' });
    const chosen = whipOf(2, inBook(TWICE, { chosen: ['b'] })).history[0];
    expect(chosen).toMatchObject({ id: 'b', state: 'corrected', without: null, repeats: null });
  });

  // It is asked whether it is the one that was written down, so there is no second question and no sum for one.
  it('one that is near another record is asked about as that alone', () => {
    const { history } = whipOf(2, inBook(TWICE, { entries: [['buy', WHIP, 1, 2_300_000, ago(5)]] }));
    expect(history.filter(({ kind }) => kind === 'offer')).toMatchObject([{ id: 'b', near: true, state: 'twice', without: null }, { id: 'a', near: true, state: 'twice', without: null }]);
  });

  // "Count both" would count the second one beside the two that the player wrote down.
  it('two that the player wrote down as well are no question', () => {
    const typed = (quantity) => ({ entries: [['buy', WHIP, quantity, 2 * M, ago(5)]] });
    const rowsOf = (offers, over) => whipOf(2, inBook(offers, over)).history.filter(({ kind }) => kind === 'offer').map(({ id, counts, same, state, repeats }) => [id, counts, same, state, repeats]);
    expect(rowsOf(TWICE, typed(2))).toEqual([['b', 0, 'typed', 'confirmed', null], ['a', 0, 'typed', 'confirmed', null]]);
    // Of one that was written down the other counts too, whichever of the two is taken for that one.
    expect(rowsOf(TWICE, typed(1))).toEqual([['b', 1, null, 'twice', null], ['a', 0, 'typed', 'confirmed', null]]);
    const turned = [whipSeen('z', SEEN), whipSeen('b', SEEN + 2 * MINUTE)];
    expect(rowsOf(turned, typed(1))).toEqual([['b', 0, 'typed', 'twice', null], ['z', 1, null, 'confirmed', null]]);
    // Nor is it one that may be the one that was left out: it counts nothing beside what was written down.
    const month = SEEN - 30 * DAY_MS;
    const later = [whipSeen('a', month, { counted: 'no' }), whipSeen('b', SEEN, { begun: false })];
    expect(rowsOf(later, { ...typed(1), leftOut: { a: month + MINUTE - 1 } })[0]).toEqual(['b', 0, 'typed', 'confirmed', null]);
  });

  // The answer "yes" counts it beside what the player wrote down.
  it('one that stands for what the player wrote down is a question only where something counts that would not without it', () => {
    const typed = (quantity) => [['buy', WHIP, quantity, 2 * M, ago(5)]];
    const second = (over) => {
      const { cost, history } = whipOf(9, over);
      const { counts, same, state, without } = history.find(({ id }) => id === 'b');
      return [cost.total, counts, same, state, without];
    };
    // Four were written down, and three were seen twice. Two of the six count beside the four, be it of the second three or of the first.
    const threes = (first) => [whipSeen(first, SEEN), whipSeen('b', SEEN + 2 * MINUTE)].map((offer) => ({ ...offer, total: 3, done: 3, spent: 6 * M }));
    expect(second(inBook(threes('a'), { entries: typed(4) }))).toEqual([12 * M, 2, 'typed', 'twice', 8 * M]);
    expect(second(inBook(threes('z'), { entries: typed(4) }))).toEqual([12 * M, 0, 'typed', 'twice', 8 * M]);
    // The player counts the first one beside what they wrote down, so there are two, with the second or without it.
    const [first, later] = TWICE;
    expect(second(inBook([{ ...first, counted: 'yes' }, later], { entries: typed(1) }))).toEqual([4 * M, 0, 'typed', 'confirmed', null]);
    // The first one is of another market and counts nowhere.
    const { book, ...doubts } = inBook(TWICE, { entries: typed(1) });
    for (const market of ['hardcore', null]) {
      const aside = asideOf({ offers: [first] }, playsIn(NOW, [market], ['main', SEEN + 90_000]));
      expect(second({ ...doubts, book: { ...book, offers: [later] }, aside }), String(market)).toEqual([2 * M, 0, 'typed', 'confirmed', null]);
    }
  });

  // The player said in which market it was, and not that it is to be left out.
  it('one that is left out by itself is not called the doing of the player, also where they named its market', () => {
    const offers = [whipSeen('a', SEEN, { counted: 'no' }), whipSeen('b', SEEN + 2 * MINUTE)];
    const { history } = whipOf(1, inBook(offers, { leftOut: { a: SEEN + MINUTE - 1 }, chosen: ['b'] }));
    expect(history).toMatchObject([{ id: 'b', counts: 0, repeats: 'out', state: 'missing' }, { id: 'a', state: 'corrected' }]);
  });

  it('changes no figure of an account that has nothing in doubt', () => {
    const { repeats, twins, chosen } = inBook(SAMPLE_BOOK.offers);
    for (const access of ['premium', 'free']) {
      const [plain, told] = [gearGiven({ access }), gearGiven({ access, repeats, twins, chosen })];
      const [before, after] = [portfolioView(plain), portfolioView(told)];
      expect(after.totals).toEqual(before.totals);
      expect(after.items).toEqual(before.items);
      for (const key of Object.keys(before.items)) expect(portfolioItem(told, key), key).toEqual(portfolioItem(plain, key));
      expect(portfolioItem(told, 'berserker ring').history.map(({ kind, state, without, repeats: again }) => [kind, state, without, again])).toEqual([['offer', 'confirmed', null, null], ['typed', 'corrected', null, null]]);
    }
  });

  // They count in no figure, so there is nothing to ask of them. The fields are there all the same: the page reads every row alike.
  it('of another market it asks nothing, and its rows have the same fields', () => {
    const offers = [...TWICE, whipSeen('c', SEEN - DAY_MS, { slot: 1, state: 'running', total: 3 }), whipSeen('d', SEEN - 2 * DAY_MS, { slot: 2, counted: 'no' })];
    const away = playsIn(NOW, ['hardcore']);
    const { repeats, twins, chosen } = inBook(offers, { chosen: ['a'] });
    expect([...twins.keys()]).toEqual(['b']);
    const { history } = portfolioItem(givenFor(owning(2), { aside: asideOf({ offers, entries: bookOf(['buy', WHIP, 1, 2 * M, ago(40)]).entries }, away), repeats, twins, chosen }), 'abyssal whip');
    expect(history.map(({ id, market, counts, state, without, repeats: again }) => [id, market, counts, state, without, again])).toEqual([
      ['b', 'hardcore', 0, 'confirmed', null, null], ['a', 'hardcore', 0, 'corrected', null, null], ['c', 'hardcore', 0, 'missing', null, null],
      ['d', 'hardcore', 0, 'corrected', null, null], ['e1', 'hardcore', 0, 'corrected', null, null],
    ]);
    for (const row of [...history, ...whipOf(2, inBook(TWICE)).history]) expect(Object.keys(row)).toEqual(ROW_KEYS);
    // Where the account gets no prices all of them stand like that.
    const none = portfolioItem({ ...givenFor(owning(2), { latest: null, past: null, noPrices: VIEW_OF_HARDCORE, aside: asideOf({ offers }, away) }), repeats, twins, chosen }, 'abyssal whip');
    expect(none.history).toMatchObject([{ id: 'b', state: 'confirmed' }, { id: 'a', state: 'corrected' }, { id: 'c', state: 'missing' }, { id: 'd', state: 'corrected' }]);
  });

  it('is not told in the list of all gear', () => {
    const view = portfolioView(givenFor(owning(2), inBook(TWICE)));
    expect(JSON.stringify([view.items, view.totals, view.past])).not.toMatch(/"(without|repeats|twice|records)"/);
    expect(Object.keys(view.items['abyssal whip'])).toEqual(ITEM_KEYS);
  });
});

describe('the marks of a whole book', () => {
  it('are those of the rows of each item, and leave out what is typed', () => {
    const offers = [...TWICE, whipSeen('r', SEEN, { slot: 2, itemId: RING, listed: 2_300_000, spent: 2_300_000 })];
    const { book, ...doubts } = inBook(offers, { entries: [['buy', RING, 1, 2 * M, ago(5)], ['buy', WHIP, 1, 9 * M, ago(5)]] });
    expect(marksOf({ index, access: 'premium', trades: [], ...doubts, book })).toEqual(new Map([['a', 'confirmed'], ['b', 'twice'], ['r', 'twice']]));
  });
});
