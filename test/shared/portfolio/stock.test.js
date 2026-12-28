// How many of an item there are while it is bought, sold and carried about. The cases a player meets are in
// test/main/portfolio/stock.test.js, from RuneLite's files to the page; here is the rule by itself.
import { describe, expect, it } from 'vitest';
import { cleanBook, emptyBook, mergeBooks, seeOffers } from '../../../src/shared/portfolio/book.js';
import { cleanStock, followStock, isFollowed, settledSections, withStock } from '../../../src/shared/portfolio/stock.js';

const WHIP = 4151;
const T0 = Date.UTC(2026, 11, 28, 12);
const PRICE = 1_000_000;
const isGear = () => true;
const countedOf = ({ offers }) => offers.filter(({ counted }) => counted !== 'no');

// Numbers from 0 up to 1, the same ones for the same seed.
function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A player with whips in a bank, an inventory, a box and the exchange, of whom it is known where each is.
function player(random) {
  const upTo = (most) => Math.floor(random() * (most + 1));
  const at = { bank: upTo(3), inventory: upTo(3), box: upTo(3) };
  const slots = new Map(); // slot → { side, total, done, left: what lies in it to be collected, state }
  const seen = { bank: { at: T0, qty: at.bank }, box: { at: T0, qty: at.box } };
  const move = (from, to, qty) => { at[from] -= qty; at[to] += qty; };

  const doing = {
    bank(now) {
      if (random() < 0.5) move('bank', 'inventory', upTo(at.bank));
      else move('inventory', 'bank', upTo(at.inventory));
      seen.bank = { at: now, qty: at.bank };
    },
    box(now) {
      if (random() < 0.5) move('box', 'inventory', upTo(at.box));
      else move('inventory', 'box', upTo(at.inventory));
      seen.box = { at: now, qty: at.box };
    },
    // Worn out, cast away by an alchemy spell, given to a friend.
    use() {
      at.inventory -= upTo(at.inventory);
    },
    buy(_now, slot) {
      if (!slots.has(slot)) slots.set(slot, { side: 'buy', total: 1 + upTo(4), done: 0, left: 0, state: 'running' });
    },
    sell(_now, slot) {
      if (slots.has(slot) || at.inventory === 0) return;
      const total = 1 + upTo(at.inventory - 1);
      at.inventory -= total;
      slots.set(slot, { side: 'sell', total, done: 0, left: 0, state: 'running' });
    },
    fill(_now, slot) {
      const offer = slots.get(slot);
      if (offer?.state !== 'running') return;
      const more = 1 + upTo(offer.total - offer.done - 1);
      offer.done += more;
      if (offer.side === 'buy') offer.left += more;
      if (offer.done === offer.total) offer.state = 'finished';
    },
    cancel(_now, slot) {
      const offer = slots.get(slot);
      if (offer?.state !== 'running') return;
      offer.state = 'cancelled';
      if (offer.side === 'sell') offer.left = offer.total - offer.done;
    },
    // To the inventory, or to a bank that is not open.
    collect(_now, slot) {
      const offer = slots.get(slot);
      if (offer === undefined) return;
      const to = random() < 0.5 ? 'inventory' : 'bank';
      at[to] += offer.left;
      offer.left = 0;
      if (offer.state !== 'running') slots.delete(slot);
    },
  };
  return {
    act(now) {
      const names = Object.keys(doing);
      doing[names[upTo(names.length - 1)]](now, upTo(1));
    },
    // What came back of cancelled sales and still lies in its slot.
    cameBack: () => [...slots.values()].reduce((sum, { side, left }) => sum + (side === 'sell' ? left : 0), 0),
    all: () => at.bank + at.inventory + at.box + [...slots.values()].reduce((sum, { left }) => sum + left, 0),
    forSale: () => [...slots.values()].reduce((sum, { side, state, total, done }) => sum + (side === 'sell' && state === 'running' ? total - done : 0), 0),
    offers: () => [...slots].map(([slot, { side, total, done, state }]) =>
      ({ slot, side, itemId: WHIP, listed: PRICE, total, done, spent: done * PRICE, state })),
    sections: (now) => {
      const items = (qty) => (qty === 0 ? [] : [{ id: WHIP, qty }]);
      const isCopy = seen.box.at !== now;
      return {
        bank: { value: { items: items(seen.bank.qty) }, at: seen.bank.at },
        inventory: { value: { items: items(at.inventory) }, at: now },
        storage: { value: { items: items(seen.box.qty), ...(isCopy && seen.box.qty > 0 && { copies: [{ name: 'tackleBox', at: seen.box.at, items: items(seen.box.qty) }] }) }, at: seen.box.at },
      };
    },
  };
}

const countIn = (sections) => Object.values(sections).flatMap(({ value }) => value.items).reduce((sum, { qty }) => sum + qty, 0);
const countOf = (sections, book) => countIn(settledSections(sections, { offers: countedOf(book), stock: book.stock }).sections);

const bankOf = (at, ...items) => ({ bank: { at, value: { items: items.map(([id, qty]) => ({ id, qty })) } } });
const boxOf = (at, id, qty) => ({ storage: { at, value: { items: [{ id, qty }], copies: [{ name: 'tackleBox', at, items: [{ id, qty }] }] } } });
const sale = (over) => ({ id: 's1', slot: 0, side: 'sell', itemId: WHIP, done: 1, at: T0 + 1000, lastAt: T0 + 1000, inSlot: false, closedAt: T0 + 2000, counted: 'auto', state: 'finished', ...over });

describe('what the Bank view counts', () => {
  it('is the very same where no offer says anything', () => {
    const sections = { ...bankOf(T0, [WHIP, 2]), ...boxOf(T0, WHIP, 1) };
    expect(settledSections(sections, { offers: [], stock: {} }).sections).toBe(sections);
    // Sold before the box was looked into.
    expect(settledSections(sections, { offers: [sale({ at: T0 - 5000, lastAt: T0 - 5000 })], stock: {} }).sections).toBe(sections);
  });

  it('takes what was sold since off a copy, says of when and where that is, and leaves the rest of the box', () => {
    const sections = { ...bankOf(T0 + 500, [995, 7]), storage: { at: T0, value: { items: [{ id: WHIP, qty: 2 }, { id: 995, qty: 3 }], copies: [{ name: 'tackleBox', at: T0, items: [{ id: WHIP, qty: 2 }] }] } } };
    const { sections: after, less } = settledSections(sections, { offers: [sale()], stock: {} });
    expect(after.storage.value.items).toEqual([{ id: WHIP, qty: 1 }, { id: 995, qty: 3 }]);
    expect([...less]).toEqual([[WHIP, { units: 1, at: T0, names: ['tackleBox'] }]]);
    expect(sections.storage.value.items[0].qty).toBe(2);
  });

  it('leaves a copy alone where others are at hand, as it is not known which were sold', () => {
    const sections = { ...bankOf(T0 + 5000, [WHIP, 1]), ...boxOf(T0, WHIP, 2) };
    expect(settledSections(sections, { offers: [sale()], stock: {} }).sections).toBe(sections);
  });

  it('holds what was bought since against what was sold since', () => {
    const offers = [sale(), sale({ id: 'b1', side: 'buy', slot: 1 })];
    const sections = boxOf(T0, WHIP, 1);
    expect(settledSections(sections, { offers, stock: {} }).sections).toBe(sections);
  });

  it('takes nothing off a box that was looked into after the sale, also where it holds more than the offers say', () => {
    const sections = boxOf(T0 + 9000, WHIP, 3);
    expect(settledSections(sections, { offers: [sale()], stock: { [WHIP]: { at: T0 + 1000, count: 2, seen: 0 } } }).sections).toBe(sections);
  });

  it('never takes off more than the copy holds', () => {
    const { sections, less } = settledSections(boxOf(T0, WHIP, 2), { offers: [sale({ done: 9 })], stock: {} });
    expect([sections.storage.value.items, less.get(WHIP).units]).toEqual([[], 2]);
  });

  it('counts nothing as on its way that went into the bank before that was read', () => {
    const offers = [
      sale({ id: 'b1', side: 'buy', done: 3 }),
      sale({ id: 'b2', side: 'buy', slot: 1, done: 1, at: T0 + 6000, lastAt: T0 + 6000, inSlot: true, closedAt: null, state: 'running' }),
    ];
    const countWith = (start) => countIn(settledSections(bankOf(T0 + 5000, [995, 7]), { offers, stock: { [WHIP]: { at: T0 + 1000, seen: 0, ...start } } }).sections) - 7;
    expect(countWith({ count: 0 })).toBe(1);
    expect(countWith({ count: 5, back: { at: T0 + 4000, count: 2 } })).toBe(1);
    expect(countWith({ count: 5, back: { at: T0 + 5500, count: 2 } })).toBe(3);
  });

  it('goes by the offers where a start is known, in one id or another of the item', () => {
    expect(isFollowed({ stock: { [WHIP]: { at: T0, count: 1 } } }, [1, WHIP])).toBe(true);
    expect(isFollowed({ stock: { [WHIP]: { at: T0, count: 1 } } }, [1])).toBe(false);
    expect(isFollowed({}, [WHIP])).toBe(false);
  });
});

describe('the starts in the book', () => {
  const start = { at: T0, count: 3, seen: 0 };

  it('are read back as far as they make sense', () => {
    const raw = { [WHIP]: { ...start, count: -2, more: 1 }, 5: start, 0: start, x: start, 7: { ...start, at: -1 }, 8: { ...start, count: 1.5 }, 9: null, 10: { ...start, seen: -1 }, 11: { at: T0, count: 1 }, 12: { ...start, back: { at: T0, count: 2, more: 1 } }, 13: { ...start, back: { at: T0, count: 0 } } };
    expect(cleanStock(raw)).toEqual({ [WHIP]: { ...start, count: -2 }, 5: start, 12: { ...start, back: { at: T0, count: 2 } }, 13: start });
    for (const none of [null, undefined, [], 'x', 3]) expect(cleanStock(none)).toEqual({});
  });

  it('are not there in a book without any, and leave the book as it is when they are the same', () => {
    const book = withStock(emptyBook(), { [WHIP]: start });
    expect(withStock(book, { [WHIP]: { ...start } })).toBe(book);
    expect(withStock(book, { [WHIP]: { ...start, seen: 1 } })).not.toBe(book);
    expect(withStock(book, {})).not.toHaveProperty('stock');
  });

  it('of two books of one account are those of both, and the own one where both have it', () => {
    const [own, other] = [{ [WHIP]: start }, { [WHIP]: { at: T0 - 1, count: 9, seen: 0 }, 5: start }].map((stock) => withStock(emptyBook(), stock));
    expect(mergeBooks(own, other).stock).toEqual({ [WHIP]: start, 5: start });
  });
});

describe('the count of an item', () => {
  // No container shows what is up for sale, nor what came back of a sale until it is collected. All else counts,
  // whatever the player does with it, and nothing twice.
  it('is never more than there are, and never less than there are beside the ones that were up for sale', () => {
    const wrong = [];
    let steps = 0;
    for (let seed = 1; seed <= 400; seed += 1) {
      const random = randomFrom(seed);
      const one = player(random);
      let [book, before, ids] = [emptyBook(), null, 0];
      let missed = 0; // what was taken out of a cancelled sale into a closed bank while GearScape was not running
      let guessed = 0; // for sale already when GearScape was started, so that nobody saw whether they came out of the box
      for (let step = 0; step < 60; step += 1) {
        const now = T0 + step * 3000;
        const lay = one.cameBack();
        if (step > 1) one.act(now);
        if (before === null) missed += Math.max(0, lay - one.cameBack());
        const look = { at: now, offers: one.offers(), sections: one.sections(now) };
        if (look.sections.bank.at === now) missed = 0;
        if (before === null) guessed = Math.max(guessed, one.forSale());
        else if (look.sections.storage.at === now && one.forSale() === 0) guessed = 0;
        const help = { before: before?.offers ?? null, loginBefore: step === 1, newId: () => `o${(ids += 1)}` };
        book = followStock(seeOffers(book, look, help), book, look, { before, isGear, countedOf });
        before = look;
        steps += 1;
        const [count, all] = [countOf(look.sections, book), one.all()];
        if (count > all + one.forSale() || count < all - one.cameBack() - missed - guessed) wrong.push({ seed, step, count, all });
        // A start of GearScape reads the book back from its file, and has no look before the next one.
        const isRestart = random() < 0.05;
        if (isRestart) [book, before] = [cleanBook(JSON.parse(JSON.stringify(book))).book, null];
      }
    }
    expect([steps, wrong.length, wrong.slice(0, 5)]).toEqual([24_000, 0, []]);
  });
});
