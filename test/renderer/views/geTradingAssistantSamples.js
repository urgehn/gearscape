// The GE Trading view around its list, for the tests that read every view: answers of the real desk over
// invented prices, with the trades and the item a page asks for, and the states that open each page.
import { ID, bookOf, buying, holding, playsIn, selling, specs, world } from '../../main/trading/world.js';
import { HOUR, NOW } from './samples.js';

// More purchases and sales than are listed at first, one that is being bought, one that is being sold, and one written down by hand.
const running = [buying(3, 40, 100), selling(1, 5, 20, 1200, { slot: 1 })];
const history = Array.from({ length: 52 }, (_, i) => [NOW - (100 - i) * HOUR, [i % 2 === 0 ? buying(1 + (i % 4), 10) : selling(1 + (i % 4), 10, 10, i % 5 === 0 ? 990 : 1200, { slot: 1 })]]);
const long = { book: bookOf(...history, [NOW - HOUR, running]), slots: running, ledger: holding(2) };

async function answer(options, { other = {}, itemId = 1, all = false } = {}) {
  const { desk, state } = world(options);
  state.other = other;
  return { ...await desk.view(ID), trades: await desk.trades(ID, { all }), picked: await desk.item(ID, itemId) };
}

const { picked, ...full } = await answer({ items: specs(6), ...long }, { other: { tradingIntroSeen: true } });
const { picked: _none, ...first } = await answer({ items: specs(2) });

// A main that played elsewhere before, and characters without prices: with their trades, of which some are from before PvMCore knew where it plays, locked, and asked.
const { picked: _own, ...moved } = await answer({ items: specs(2), ...long, file: playsIn(['hardcore'], ['main', NOW - 60 * HOUR]) });
const { picked: _bare, ...hardcore } = await answer({ items: specs(2), ...long, file: playsIn([null], ['hardcore', NOW - 60 * HOUR]) });
const { picked: _shut, ...shut } = await answer({ items: specs(2), unlocked: false, file: playsIn(['hardcore']) });
const { picked: _new, ...waiting } = await answer({ items: specs(2), file: playsIn([null]) });
const asked = { ...waiting, noPrices: { ...waiting.noPrices, ask: 'now' } };

export const ASSISTANT_SAMPLES = [full, first, { ...full, picked }, { ...full, picked: null }, moved, hardcore, shut, waiting, asked];
export const ASSISTANT_STATES = [
  { tradingTab: 'mine', anyItem: 'item', anyFound: [{ id: 1, name: 'Item 1', icon: 'Item 1.png' }] },
  { tradingTab: 'alerts', alertTest: 'shown' },
  { tradingTab: 'mine', tradeProblem: 'newer-file' },
  { tradingTab: 'mine', askDelete: 'b1' },
];
