// Sample answers of the portfolio for the Bank view: an invented account put together with the same modules the
// main process uses (shared/portfolio), on the day of the other samples. And a plain wrapper, for the tests that
// bring a Bank view of their own.
import { sellTax } from '../../../src/shared/ge.js';
import { asideRows } from '../../../src/shared/portfolio/aside.js';
import { setMark } from '../../../src/shared/portfolio/book.js';
import { addDays, dayOf } from '../../../src/shared/portfolio/days.js';
import { PORTFOLIO_DEFAULTS } from '../../../src/shared/portfolio/settings.js';
import { emptyUse } from '../../../src/shared/portfolio/use.js';
import { portfolioItem, portfolioView } from '../../../src/shared/portfolio/view.js';
import {
  ARROW, CLAWS, COINS, GLOVES, M, PICKAXE, RAPIER, RING, SCIMITAR, SCYTHE, SCYTHE_EMPTY, SHARK, WEBWEAVER, WHIP,
  accountOf, bankOf, bookOf, givenFor, offerOf, past, prices, tradeOf,
} from '../../shared/portfolio/data.js';
import { playsIn } from '../../shared/market/playsIn.js';
import { DAY, HOUR, MINUTE, NOW, slots } from './samples.js';

export { ARROW, CLAWS, GLOVES, M, PICKAXE, RAPIER, RING, SCIMITAR, SCYTHE, SCYTHE_EMPTY, WEBWEAVER, WHIP };

export const TODAY = dayOf(NOW);
export const ago = (n) => addDays(TODAY, -n);
export const stretch = (from) => Array.from({ length: from + 1 }, (_, i) => ago(from - i));

// --- around a Bank view of the test's own ---------------------------------------------------------

const NEW_USE = Object.freeze({
  state: 'unknown', lacks: 'new', first: null, lastWorn: null, lastFight: null, wornDays: 0, fightDays: 0, watchedDays: 0, foughtDays: 0,
  windowWatched: 0, windowFights: 0, thin: true, bankedSince: null, bankReads: 0, watchedSince: ago(40),
});
const NO_COST = Object.freeze({ known: 0, unaccounted: 0, onTheWay: 0, total: null, average: null, realized: null, soldUnknown: 0, sources: [], inTrades: false });
const NO_TOTALS = Object.freeze({ paid: null, paidItems: 0, worth: null, change: null, realized: null, unknownSold: 0, worn: null, idle: null, missing: null, high: null });

// Where the account of the samples plays: always in the main game, as was seen there.
const MAIN = Object.freeze({
  name: 'Test Main', market: 'main', basis: 'seen', ask: null, doubt: null, listed: false, isFirstSight: false, canUndo: null, periods: [], canSay: [], wasLost: false,
});

// The portfolio of an account of which nothing was noted and nothing recorded, with this Bank view in it. items: { [key]: the fields that differ }.
export function portfolioOf(bank, { items = {}, totals = {}, ...over } = {}) {
  const minValue = PORTFOLIO_DEFAULTS.minValue;
  const of = ({ key, qty, price, ownedIds }) => {
    const value = price === null ? null : price * qty;
    return {
      itemId: ownedIds[0], value, high: value === null ? null : value >= minValue, use: NEW_USE, mark: null, cost: { ...NO_COST, missing: qty },
      bought: null, month: null, advice: null, ...items[key],
    };
  };
  return {
    accountId: bank.accountId, today: TODAY, bank, noPrices: null, marketView: MAIN, ironman: false, premium: false, settings: { ...PORTFOLIO_DEFAULTS },
    watch: { state: 'ready', since: ago(40), last: TODAY, days: 41, readyOn: ago(10), leftOut: [], otherSave: false, keptOut: [] },
    hasWorn: bank.sources.some(({ section }) => section === 'equipment'),
    items: Object.fromEntries(bank.slots.flatMap(({ items: list }) => list).map((item) => [item.key, of(item)])),
    totals: { value: bank.totalValue, ...NO_TOTALS, ...totals }, dealings: { rows: [], count: 0 }, look: [], past: [], month: 'off', needs: 'off', unread: [], ...over,
  };
}

// --- a whole account ------------------------------------------------------------------------------

// Something of everything: gear that is worn, brought to fights, lies there, is used where nobody looks, or has no price.
export const HELD = Object.freeze({
  bank: [[SCYTHE], [CLAWS, 2], [RING], [SCIMITAR], [GLOVES], [WEBWEAVER], [PICKAXE], [ARROW, 2000], [SHARK, 10], [COINS, 5 * M]],
  inventory: [[RAPIER]],
  equipment: [[WHIP]],
});
const EVERY_DAY = stretch(40);
const some = (...days) => days.map(ago).sort();

// The prices of the tests of the portfolio, last traded two hours before the day of the samples.
const traded = (NOW - 2 * HOUR) / 1000;
const latestOf = (rows) => Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, { ...row, lowTime: traded, highTime: traded }]));

export const useOf = (items, over = {}) => ({
  ...emptyUse(), days: EVERY_DAY, fights: EVERY_DAY, bankDays: EVERY_DAY,
  items: Object.fromEntries(Object.entries(items).map(([id, item]) => [id, { first: ago(40), gone: null, banked: null, worn: [], fight: [], carried: [], ...item }])),
  ...over,
});
// The whip is worn and the rapier carried, so neither was in the bank when that was last read.
const inBank = { banked: ago(40) };
const USE = useOf({
  [WHIP]: { worn: stretch(20), fight: stretch(20) }, [RAPIER]: { carried: some(30, 24, 22, 18, 15, 12, 11, 9, 8, 6, 4, 2, 1) }, [SCYTHE]: { worn: some(3, 9), banked: ago(2) },
  [CLAWS]: { carried: some(36), banked: ago(35) }, [RING]: { first: ago(37), banked: ago(37) }, [SCIMITAR]: inBank, [GLOVES]: inBank, [WEBWEAVER]: inBank, [PICKAXE]: inBank,
  [ARROW]: { first: ago(5), banked: ago(5) },
});

// Paid: the whip 1.2M, one of the claws 50M, the scythe 450M and the rapier 98M in My Trades, the arrows in an offer GearScape saw,
// and the ring in one that the player wrote down too. The scimitar was a drop, and a crossbow was sold.
const typed = [
  ['buy', WHIP, 1, 1_200_000, ago(60)], ['buy', CLAWS, 1, 50 * M, ago(35)], ['buy', RING, 1, 1_900_000, ago(38)],
  ['buy', 11785, 1, 30 * M, ago(80)], ['sell', 11785, 1, 34 * M, ago(12)],
];
const offers = [[RING, 1, 1_910_000, ago(38)], [ARROW, 2000, 1_850, ago(6)]].map((offer, i) => ({ ...offerOf(...offer), id: `o${i + 1}`, inSlot: false }));
export const BOOK = Object.freeze({ ...setMark(bookOf(...typed), SCIMITAR, { cost: 'drop' }).book, offers });
export const TRADES = [tradeOf(SCYTHE_EMPTY, 1, 450 * M, ago(30)), tradeOf(RAPIER, 1, 98 * M, ago(25))];
const NEEDS = [
  { activityId: 'vorkath', name: 'Vorkath', slayer: false, how: 'worn', wanted: 'focus' },
  { activityId: 'zulrah', name: 'Zulrah', slayer: false, how: 'brought', wanted: null },
  { activityId: 'slayer', name: 'Slayer tasks', slayer: true, how: 'worn', wanted: null },
];

const bySlot = (families) => slots(Object.groupBy(families, ({ slot }) => slot));

// What the desk hands to portfolioView() for the account on the day of the samples. readAgo: how old its bank is, in ms.
export function gearGiven({ held = HELD, readAgo = 3 * HOUR, latest = latestOf(prices), ...over } = {}) {
  const account = accountOf(held);
  const sections = Object.fromEntries(Object.entries(account.sections).map(([name, section]) => [name, { ...section, at: NOW - (name === 'bank' ? readAgo : 2 * MINUTE) }]));
  const bank = bankOf({ ...account, sections }, { latest });
  return givenFor(held, {
    latest, account: { ...account, sections }, use: USE, book: BOOK, trades: TRADES, past,
    needs: new Map([['ghrazi rapier', NEEDS]]), setups: [{ name: 'Vorkath melee', ids: [RAPIER, WHIP] }], marketView: over.noPrices ?? MAIN, ...over,
    today: TODAY, now: NOW, bank: { ...bank, slots: bySlot(bank.slots[0].items), dataAt: NOW - HOUR, pricesAt: latest === null ? null : NOW - 2 * MINUTE, ...over.bank },
  });
}

export const gearView = (over) => portfolioView(gearGiven(over));
// As load() answers while the item `key` is open.
export function gearPage(key, over) {
  const given = gearGiven(over);
  return { ...portfolioView(given), item: portfolioItem(given, key) };
}

// The price history of one item: a point a day, `from` days ago up to today, from one price to another.
export const seriesOf = (from, first, last) => ({
  id: 1, lookback: '30d', timestep: '6h',
  points: stretch(from).map((day, i) => {
    const price = Math.round(first + ((last - first) * i) / Math.max(1, from));
    return { timestamp: Math.round(new Date(`${day}T12:00:00`).getTime() / 1000), avgHighPrice: Math.round(price * 1.01), avgLowPrice: price, highPriceVolume: 10, lowPriceVolume: 10 };
  }),
});

// What the judge says while RuneLite shows another save than the own one: a League, and a name that two accounts had.
export const LEAGUE = Object.freeze({ why: 'other-mode', canClaim: false, isKnown: true, name: 'Test Main' });
export const TWO_NAMES = Object.freeze({ ...LEAGUE, why: 'two-names', canClaim: true });

const firstDay = { days: [TODAY], fights: [], bankDays: [TODAY] };
export const OLD_BANK = 5 * DAY;
// Neither RuneLite nor GearScape was open for days, and there is no connection.
const LEFT_ALONE = { readAgo: OLD_BANK, bank: { pricesAt: NOW - 2 * DAY } };

// The arrows as the player wrote them down later, at a price of which GearScape cannot be sure that it is the same.
const NEAR = Object.freeze({ ...BOOK, entries: [...BOOK.entries, { ...BOOK.entries[0], id: 'e9', itemId: ARROW, quantity: 2000, price: 2_000, day: ago(6) }] });

// Sharks, which are no gear: 1,000 bought, 400 of them sold in an order that goes on, and 50 that the player left out.
const fishOf = (id, side, slot, done, price, day, over = {}) => ({ ...offerOf(SHARK, done, price, day), id, side, slot, tax: side === 'sell' ? done * sellTax(price) : 0, ...over });
export const FISH = Object.freeze({
  ...BOOK,
  offers: [
    ...BOOK.offers, fishOf('f1', 'buy', 1, 1000, 800, ago(3), { inSlot: false }), fishOf('f2', 'sell', 2, 400, 900, ago(1), { total: 1000, state: 'running' }),
    fishOf('f3', 'buy', 3, 50, 700, ago(4), { inSlot: false, counted: 'no' }),
  ],
});

// Between them every part of the page.
export const PORTFOLIO_SAMPLES = () => [
  gearView(),
  gearView({ book: FISH }),
  gearView({ access: 'free' }),
  gearView({ access: 'ironman' }),
  gearView({ use: { ...emptyUse(), ...firstDay }, book: bookOf(), trades: [], states: { month: 'waiting', needs: 'waiting' }, needs: null, past: null }),
  gearView({ settings: { ...PORTFOLIO_DEFAULTS, watch: false } }),
  gearView({ ...LEFT_ALONE, otherSave: TWO_NAMES }),
  gearView({ access: 'free', otherSave: LEAGUE }),
  gearView({ access: 'free', latest: null, past: null }),
  gearPage('ghrazi rapier'),
  gearPage('dragon arrow', { book: NEAR }),
  gearPage('berserker ring'),
  gearPage('dragon claws', { access: 'free', book: bookOf() }),
  gearPage('abyssal whip', { access: 'ironman' }),
  gearPage('dragon scimitar', LEFT_ALONE),
  gearPage('armadyl crossbow', { access: 'free' }),
  gearView(withoutPrices()),
  gearView(withoutPrices('unknown')),
  gearPage('abyssal whip', withoutPrices('unknown', { view: { ask: 'unsure' } })),
  gearPage('dragon arrow', withAside({ book: NEAR })),
  // Records of which nobody knows where they were, and one of them put right.
  gearPage('berserker ring', { ...withoutPrices('unknown'), marketView: noPricesOf('unknown', { canSay: ['hardcore'] }), chosen: new Map([['e3', 'e3']]) }),
];

// What of it is open or typed. The keys are those of the samples.
export const PORTFOLIO_STATES = [
  { gear: 'ghrazi rapier', gearChart: { key: 'ghrazi rapier', id: RAPIER, lookback: '30d', series: seriesOf(29, 95 * M, 100 * M) } },
  { gear: 'berserker ring', gearDrafts: { 'berserker ring': { side: 'sell', quantity: 'x', price: '', undated: true } }, gearProblem: { key: 'berserker ring', field: 'quantity', code: 'bad-quantity' } },
  { gear: 'dragon claws' },
  { gear: 'dragon arrow' },
  { gear: 'abyssal whip' },
  { gear: 'dragon scimitar' },
  { gear: 'armadyl crossbow' },
  { gearProblem: { key: null, field: 'save', code: 'not-now' }, gearFilter: 'look' },
  { gearFilter: 'missing', sort: 'fall' },
  { shared: { folds: { gearPast: true, gearLimits: true, gearDealings: true } }, limitDraft: { minValue: 'much' }, limitProblems: ['minValue'] },
];

// --- another market -------------------------------------------------------------------------------

// Why an account gets no prices, as the page is told (MarketView).
export const noPricesOf = (market = 'hardcore', over = {}) => ({
  name: 'Test Main', market, basis: market === 'unknown' ? null : 'seen', ask: market === 'unknown' ? 'now' : null, doubt: null, listed: false,
  isFirstSight: false, canUndo: null, periods: [], canSay: [], wasLost: false, ...over,
});

const rowsAside = (file, { book, trades }) => asideRows(file, { entries: book.entries, offers: book.offers, trades }, { bankAt: NOW });

// The same account where it gets no prices: it has always played there, so every record is put aside, and the book holds the marks alone.
export function withoutPrices(market = 'hardcore', { view, book = BOOK, trades = TRADES, access, ...over } = {}) {
  const file = playsIn(NOW, [market === 'unknown' ? null : market]);
  return {
    access, latest: null, past: null, needs: null, states: { month: 'off', needs: 'off' }, noPrices: noPricesOf(market, view),
    book: book === null ? null : { ...book, entries: [], offers: [] }, trades: trades === null ? null : [],
    aside: access === 'ironman' || book === null ? [] : rowsAside(file, { book, trades: trades ?? [] }), ...over,
  };
}

// An account of the main game that has records of another market too. aside: those records, of a book.
export const withAside = (aside, over = {}) => ({ aside: rowsAside(playsIn(NOW, ['hardcore']), { trades: [], ...aside }), ...over });
export const withUnknown = (aside, over = {}) => ({ aside: rowsAside(playsIn(NOW, [null]), { trades: [], ...aside }), ...over });
