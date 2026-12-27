// An invented account for the tests of the portfolio as a whole: gear with the rows of the wiki and prices of its
// own, the days it was used and what was bought and sold of it.
import { readFileSync } from 'node:fs';
import { buildItemIndex } from '../../../src/shared/items/index.js';
import { buildOwnedPool } from '../../../src/shared/items/owned.js';
import { addEntry, emptyBook, seeOffers } from '../../../src/shared/portfolio/book.js';
import { addDays, timeOfDay } from '../../../src/shared/portfolio/days.js';
import { PORTFOLIO_DEFAULTS } from '../../../src/shared/portfolio/settings.js';
import { emptyUse } from '../../../src/shared/portfolio/use.js';
import { addFill, closeTrade, emptyLedger, startTrade } from '../../../src/shared/trading/ledger.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`../../fixtures/setup/${name}.json`, import.meta.url), 'utf8'));

export const M = 1_000_000;
export const HOUR = 60 * 60 * 1000;
export const TODAY = '2026-12-26';
export const NOW = timeOfDay(TODAY, 'noon');
export const ago = (n) => addDays(TODAY, -n);
export const at = (day) => timeOfDay(day, 'noon');

export const WHIP = 4151;
export const SCYTHE = 22325; // the charged one, which cannot be traded
export const SCYTHE_EMPTY = 22486; // and the one that is sold in its place
export const CLAWS = 13652;
export const RAPIER = 22324;
export const RING = 6737;
export const SCIMITAR = 4587;
export const GLOVES = 7462; // no price: they cannot be traded
export const ARROW = 11212;
export const WEBWEAVER = 27652; // a weapon of the Wilderness
export const PICKAXE = 11920;
export const SHARK = 385; // no gear
export const COINS = 995;

export const equipment = fixture('equipment');
export const aliases = fixture('aliases');
export const mapping = Object.fromEntries(fixture('mapping').map((row) => [row.id, { id: row.id, name: row.name, icon: row.icon ?? null }]));
export const index = buildItemIndex(equipment, aliases);
export const SKILLING = new Set(['dragon pickaxe']);

// What one is worth is the middle of both sides. Each last sold an hour ago.
const row = (low, high) => ({ low, high, lowTime: (NOW - HOUR) / 1000, highTime: (NOW - HOUR) / 1000 });
export const prices = {
  [WHIP]: row(1_450_000, 1_550_000),
  [SCYTHE_EMPTY]: row(495 * M, 505 * M),
  [CLAWS]: row(39_500_000, 40_500_000),
  [RAPIER]: row(99 * M, 101 * M),
  [RING]: row(1_980_000, 2_020_000),
  [SCIMITAR]: row(59_000, 61_000),
  [ARROW]: row(1_980, 2_020),
  [WEBWEAVER]: row(29_500_000, 30_500_000),
  [PICKAXE]: row(2_950_000, 3_050_000),
};
// 30 days ago the whip and the scythe were worth 2M and 400M, and the rest what it is worth now.
export const past = { ...prices, [WHIP]: { low: 1_950_000, high: 2_050_000 }, [SCYTHE_EMPTY]: { low: 395 * M, high: 405 * M } };

// --- the account --------------------------------------------------------------------------------

// held: { [section]: [[id, quantity]] }. A section that is left out was never read.
export function accountOf(held, { readOn = ago(1), ...over } = {}) {
  const sections = Object.fromEntries(Object.entries(held).map(([name, items]) => [
    name, { value: { items: items.map(([id, qty = 1]) => ({ id, qty })) }, at: at(readOn), source: 'exporter' },
  ]));
  return { id: 'hash:1', rsn: 'Test Main', mode: 'main', sections, manual: { owned: [] }, revision: 1, ...over };
}

// The Bank view of an account, as engines.js puts it together.
export function bankOf(account, { latest = prices } = {}) {
  const pool = buildOwnedPool(account, index, { prices: latest });
  return {
    accountId: account.id,
    sources: Object.entries(account.sections).map(([section, { source, at: readAt }]) => ({ section, source, at: readAt })),
    pricesAt: latest === null ? null : NOW, gp: pool.gp, complete: pool.complete, totalValue: pool.totalValue,
    notGearCount: pool.notGear.count, unpricedCount: pool.unpriced.count, slots: [{ slot: 'weapon', items: pool.families }], dataAt: NOW,
  };
}

// --- its use ------------------------------------------------------------------------------------

// Every day from `from` days ago up to today.
export const stretch = (from) => Array.from({ length: from + 1 }, (_, i) => ago(from - i));

// An account that was watched, and fought, on each of the last 41 days. items: { [id]: what is known of it }, there since
// the first of them unless told otherwise.
export function usedOf(items, over = {}) {
  const days = stretch(40);
  const noted = Object.entries(items).map(([id, item]) => [id, { first: ago(40), gone: null, banked: null, worn: [], fight: [], carried: [], ...item }]);
  return { ...emptyUse(), days, fights: days, bankDays: days, items: Object.fromEntries(noted), ...over };
}

// --- its records --------------------------------------------------------------------------------

// records: [side, itemId, quantity, price, day], with the ids e1, e2, …
export function bookOf(...records) {
  return records.reduce((book, [side, itemId, quantity, price, day], i) =>
    addEntry(book, { side, itemId, quantity, price, day }, { now: NOW, id: `e${i + 1}` }).book, emptyBook());
}

// A purchase in the Grand Exchange that GearScape saw begin on `day`.
export const offerOf = (itemId, quantity, price, day) => seeOffers(emptyBook(), {
  at: at(day), offers: [{ slot: 0, side: 'buy', itemId, listed: price, total: quantity, done: quantity, spent: price * quantity, state: 'finished' }],
}, { before: [], isGear: () => true, newId: () => 'o1' }).offers[0];

// One trade of My Trades: `quantity` bought on `day`. closed: finished, with all of it kept.
export function tradeOf(itemId, quantity, price, day, { closed = true, id = `t${itemId}` } = {}) {
  const started = startTrade(emptyLedger(), { itemId, name: 'x', icon: null, exempt: false, plan: null }, { now: NOW, id }).ledger;
  if (quantity === 0) return started.trades[0];
  const { ledger, trade } = addFill(started, id, 'buy', { quantity, price, at: at(day) }, { now: NOW, id: `${id}-b` });
  return closed ? closeTrade(ledger, id, { now: NOW }).trade : trade;
}

// --- everything the page is made of -------------------------------------------------------------

// What the desk hands to portfolioView(), for an account that holds `held`. Without more all of it was read, nothing was
// bought or noted, and no boss needs any of it. It plays in the main game and always did.
export function givenFor(held, { access = 'premium', latest = prices, account = accountOf(held), ...over } = {}) {
  return {
    accountId: account.id, access, today: TODAY, now: NOW, settings: { ...PORTFOLIO_DEFAULTS }, bank: bankOf(account, { latest }),
    index, mapping, latest, skilling: SKILLING, use: usedOf({}), leftOut: [], otherSave: false, keptOut: [], book: emptyBook(), trades: [], aside: [], noPrices: null, marketView: null, setups: [], past,
    needs: new Map(), unchecked: [], states: { month: 'ready', needs: 'ready' }, unread: [], ...over,
  };
}
