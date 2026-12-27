// The GE Trading view around its list, for the tests that read every view: answers of the real desk over
// invented prices, with the trades and the item a page asks for, and the states that open each page.
import { addFill, emptyLedger, startTrade } from '../../../src/shared/trading/ledger.js';
import { ID, holding, playsIn, specs, world } from '../../main/trading/world.js';
import { HOUR, NOW } from './samples.js';

// More finished trades than are listed at first, and an open one that is partly sold.
function longHistory() {
  let ledger = emptyLedger();
  const add = (id, side, price, at) => { ledger = addFill(ledger, id, side, { quantity: 10, price, at }, { now: at, id: `${id}-${side}` }).ledger; };
  for (let i = 0; i < 52; i += 1) {
    const at = NOW - (100 - i) * HOUR;
    const itemId = 1 + (i % 2);
    ledger = startTrade(ledger, { itemId, name: `Item ${itemId}`, icon: null, exempt: false, plan: { buy: 1000, sell: 1200, quantity: 10 } }, { now: at, id: `done${i}` }).ledger;
    add(`done${i}`, 'buy', 1000, at);
    add(`done${i}`, 'sell', i % 5 === 0 ? 990 : 1200, at + HOUR);
  }
  const [open] = holding(1).trades;
  return { ...ledger, trades: [...ledger.trades, open] };
}

async function answer(options, { other = {}, itemId = 1 } = {}) {
  const { desk, state } = world(options);
  state.other = other;
  return { ...await desk.view(ID), trades: await desk.trades(ID), picked: await desk.item(ID, itemId) };
}

const { picked, ...full } = await answer({ items: specs(6), ledger: longHistory() }, { other: { tradingIntroSeen: true } });
const { picked: _none, ...first } = await answer({ items: specs(2) });

// A main that played elsewhere before, and characters without prices: with their trades, of which some are from before GearScape knew where it plays, on the page of an item, locked, and asked.
const { picked: _own, ...moved } = await answer({ items: specs(2), ledger: longHistory(), file: playsIn(['hardcore'], ['main', NOW - 60 * HOUR]) });
const { picked: bare, ...hardcore } = await answer({ items: specs(2), ledger: longHistory(), file: playsIn([null], ['hardcore', NOW - 60 * HOUR]) });
const { picked: _shut, ...shut } = await answer({ items: specs(2), unlocked: false, file: playsIn(['hardcore']) });
const { picked: _new, ...waiting } = await answer({ items: specs(2), file: playsIn([null]) });
const asked = { ...waiting, noPrices: { ...waiting.noPrices, ask: 'now' } };

export const ASSISTANT_SAMPLES = [full, first, { ...full, picked }, { ...full, picked: null }, moved, hardcore, { ...hardcore, picked: bare }, shut, waiting, asked];
export const ASSISTANT_STATES = [
  { tradingTab: 'mine', anyItem: 'item', anyFound: [{ id: 1, name: 'Item 1', icon: 'Item 1.png' }] },
  { tradingTab: 'alerts', alertTest: 'shown' },
  { openTrade: 't1', tradeProblem: 'bad-price' },
  { openTrade: 't1', askDelete: 't1' },
  { openTrade: 'done51' },
];
