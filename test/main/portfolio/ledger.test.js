// Made-up evenings at the Grand Exchange, played through the whole app from RuneLite's files to what the page answers
// (test/main/app.js), and held against books that are kept here by other means: what was bought and sold, how many of an item there
// are, and what the sales earned. The player gives several orders at once, collects them bit by bit, cancels some, uses the bank,
// starts GearScape again, and is away for hours while the orders go on. Four in ten of what the plugin writes comes and goes while
// the sync looks elsewhere, as it does in the app.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIELD, TOWN, openApp, saveRunelite, writeSnapshot } from '../app.js';

const T0 = Date.UTC(2026, 11, 28, 12);
const [ID, NAME] = ['4821190337705318402', 'Test Main'];
const SHARK = 385;
// The key of its family is null for what is no gear, which Bank does not count.
const ITEMS = [[4151, 'abyssal whip', 1_500_000], [21028, 'dragon harpoon', 1_700_000], [6737, 'berserker ring', 2_300_000], [SHARK, null, 800]];
const STEPS = 90;

// The same numbers for the same seed (mulberry32).
function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// The tax of the exchange, written down here once more: a fiftieth of the price of each, whole and at most 5M, and none below 50.
const taxOf = (price, count) => (price < 50 ? 0 : Math.min(5_000_000, Math.floor(price / 50))) * count;
const add = (counts, id, more) => counts.set(id, (counts.get(id) ?? 0) + more);
const idsOf = (counts) => [...counts].filter(([id]) => id !== SHARK).flatMap(([id, count]) => Array.from({ length: count }, () => id));

async function evening(seed) {
  const random = rng(seed);
  const luck = rng(seed + 1_000_000); // of the looks, apart from what the player does
  const pick = (count) => Math.floor(random() * count);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-ledger-'));
  let time = T0;
  let app;
  const open = async () => {
    app = await openApp({ dir, now: () => time });
  };
  await saveRunelite(dir, T0 - 60_000, [[ID, NAME]]);
  await open();

  const [bank, carried] = [new Map(), new Map()];
  const slots = [null, null, null, null];
  const orders = []; // every order that was given. seen: how much of it was done at the last look. taken: how much was collected
  let shownBank = { ids: [], at: T0 };
  let looks = 0;

  async function look({ isBankOpen = false, isBlank = false } = {}) {
    time += 3000;
    looks += 1;
    if (isBankOpen) shownBank = { ids: idsOf(bank), at: time };
    const filled = isBlank ? [] : slots.flatMap((order, slot) => (order === null ? [] : [{ ...order, slot }]));
    if (!isBlank) {
      for (const order of slots.filter((each) => each !== null && each.done !== each.seen)) {
        if (order.seen === 0) order.firstAt = time;
        Object.assign(order, { seen: order.done, lastAt: time });
      }
    }
    const stateOf = ({ side, done, total, isCancelled }) => {
      if (isCancelled) return side === 'buy' ? 'CANCELLED_BUY' : 'CANCELLED_SELL';
      if (done === total) return side === 'buy' ? 'BOUGHT' : 'SOLD';
      return side === 'buy' ? 'BUYING' : 'SELLING';
    };
    await writeSnapshot(dir, time, {
      rsn: NAME, skills: { Attack: 40_000_000 }, region: looks % 2 === 0 ? TOWN : FIELD, bank: shownBank.ids, bankAt: shownBank.at, inventory: idsOf(carried),
      offers: filled.map((order) => ({
        slot: order.slot, itemId: order.id, listedPrice: order.price, totalQuantity: order.total, completedQuantity: order.done, spent: order.price * order.done, state: stateOf(order),
      })),
    });
    const isMissed = luck() < 0.4;
    await (isMissed ? app.glance() : app.look());
    return !isMissed;
  }

  const isRunning = (order) => order !== null && !order.isCancelled && order.done < order.total;
  // One thing the player does. → what the look after it is like
  async function act() {
    const roll = random();
    const [id, , base] = ITEMS[pick(ITEMS.length)];
    const [free, running] = [slots.indexOf(null), slots.filter(isRunning)];
    const give = (side, total) => {
      slots[free] = { side, id, price: Math.round(base * (0.85 + random() * 0.3)), total, done: 0, seen: 0, taken: 0, isCancelled: false };
      orders.push(slots[free]);
    };
    if (roll < 0.2 && free !== -1) {
      give('buy', 1 + pick(id === SHARK ? 500 : 8));
    } else if (roll < 0.4 && free !== -1 && (carried.get(id) ?? 0) > 0) {
      give('sell', 1 + pick(carried.get(id)));
      add(carried, id, -slots[free].total);
    } else if (roll < 0.68 && running.length > 0) {
      const order = running[pick(running.length)];
      order.done = random() < 0.5 ? order.total : Math.min(order.total, order.done + 1 + pick(order.total));
    } else if (roll < 0.72 && running.length > 0) {
      running[pick(running.length)].isCancelled = true;
    } else if (roll < 0.86) {
      // Collected, also from an order that goes on, to the inventory or to a bank that may not be open.
      const slot = slots.findIndex((order) => order !== null && order.seen === order.done && (!isRunning(order) || (order.side === 'buy' && order.done > order.taken)));
      if (slot === -1) return {};
      const order = slots[slot];
      const isBuy = order.side === 'buy';
      const isBank = random() < 0.4;
      add(isBank ? bank : carried, order.id, isBuy ? order.done - order.taken : order.total - order.done);
      order.taken = order.done;
      if (!isRunning(order)) slots[slot] = null;
      return { isBankOpen: isBank && random() < 0.5 };
    } else if (roll < 0.94) {
      for (const [from, to] of [[carried, bank], [bank, carried]]) {
        for (const [item, count] of [...from].filter(([, held]) => held > 0 && random() < 0.5)) {
          const moved = 1 + pick(count);
          add(from, item, -moved);
          add(to, item, moved);
        }
      }
      return { isBankOpen: true };
    } else if (roll < 0.97) {
      // What came in the seconds before GearScape is closed, and is gone when it starts, it does not know of.
      await app.look();
      app.quit();
      await open();
    } else {
      await app.look();
      app.quit();
      time += 5 * 60 * 60_000;
      for (const order of running) order.done = Math.min(order.total, order.done + pick(order.total + 1));
      await open();
      // Right after a login every slot looks empty.
      await look({ isBlank: true });
      await look();
    }
    return {};
  }

  // What the sales earned, against the average of what was paid until then. A purchase counts from when it was first seen, a sale
  // when it was last seen to grow. Nothing was there before the first purchase, so the cost of all of it is known.
  function earned() {
    const sums = ITEMS.map(([id]) => {
      const events = orders.filter((order) => order.id === id && order.seen > 0)
        .map((order) => ({ ...order, at: order.side === 'buy' ? order.firstAt : order.lastAt }))
        .sort((a, b) => a.at - b.at || Number(a.side === 'sell') - Number(b.side === 'sell'));
      let [held, cost, sum] = [0, 0, 0];
      for (const { side, price, seen } of events) {
        const paid = side === 'buy' ? price * seen : -(cost / held) * seen;
        if (side === 'sell') sum += price * seen - taxOf(price, seen) + paid;
        held += side === 'buy' ? seen : -seen;
        cost += paid;
      }
      return sum;
    });
    return sums.reduce((sum, each) => sum + each, 0);
  }

  async function compare() {
    const where = `evening ${seed}, look ${looks}`;
    const done = orders.filter(({ seen }) => seen > 0);
    const { dealings, totals } = await app.ask('portfolioGet');
    expect(dealings.rows.map((row) => [row.side, row.itemId, row.quantity, row.total, row.tax].join(' ')).sort(), where)
      .toEqual(done.map(({ side, id, seen, price }) => [side, id, seen, price * seen, side === 'sell' ? taxOf(price, seen) : 0].join(' ')).sort());
    expect(totals.unknownSold, where).toBe(0);
    if (done.some(({ side }) => side === 'sell')) expect(Math.abs(totals.realized - earned()), where).toBeLessThan(1 + done.length);
    for (const [id, key] of ITEMS.filter(([, each]) => each !== null)) {
      const inSlots = (side, countOf) => slots.filter((order) => order?.id === id && order.side === side).reduce((sum, order) => sum + countOf(order), 0);
      const [bought, forSale] = [inSlots('buy', ({ seen, taken }) => seen - taken), inSlots('sell', ({ total, seen }) => total - seen)];
      const held = (bank.get(id) ?? 0) + (carried.get(id) ?? 0) + bought;
      const count = (await app.ask('portfolioItem', { accountId: ID, key }))?.qty ?? 0;
      // What stands in a sale that goes on may be counted or not. Everything else is, and nothing twice.
      expect(count, `${where}: ${key}`).toBeGreaterThanOrEqual(held);
      expect(count, `${where}: ${key}`).toBeLessThanOrEqual(held + forSale);
    }
  }

  try {
    await look({ isBankOpen: true });
    await look({ isBankOpen: true });
    for (let step = 0; step < STEPS; step += 1) {
      if (await look(await act())) await compare();
    }
    return orders.filter(({ seen }) => seen > 0).length;
  } finally {
    app.quit();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

describe('what GearScape writes down of an evening at the exchange', () => {
  // In evenings 10, 17, 39, 50 and 57 orders of one item overlap, are cancelled or go on over a login, by which some were once left uncounted.
  // LEDGER_EVENINGS=60 plays the first sixty instead.
  const evenings = process.env.LEDGER_EVENINGS ? Array.from({ length: Number(process.env.LEDGER_EVENINGS) }, (_, index) => index + 1) : [1, 10, 17, 39, 50, 57];
  it.each(evenings)('is what was done, down to the last coin: evening %i', async (seed) => {
    expect(await evening(seed)).toBeGreaterThan(5);
  });
});
