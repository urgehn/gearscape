// What Bank counts while gear is bought and sold, from RuneLite's files to what the page answers, by the parts as the app puts them
// together (test/main/app.js). The bank is only read while it is open, and a tackle box only when it is, so an offer is known
// before the place it came from or went to is.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fileNameOf } from '../../../src/main/accountFiles.js';
import { sellTax } from '../../../src/shared/ge.js';
import { FIELD, TOWN, openApp, saveRunelite, writeSnapshot } from '../app.js';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const M = 1_000_000;
const T0 = Date.UTC(2026, 11, 28, 12);
const [ID, NAME] = ['4821190337705318402', 'Test Main'];
const SKILLS = { Attack: 40 * M, Magic: 20 * M };
const [HARPOON, WHIP, RING] = [21028, 4151, 6737];
const times = (count, id) => Array.from({ length: count }, () => id);

let dir;
let app;
let time;
let shown; // what RuneLite shows, until something of it changes
let steps;

const open = async () => {
  app = await openApp({ dir, now: () => time });
};
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-stock-'));
  time = T0;
  steps = 0;
  shown = { offers: [], bank: [RING], bankAt: T0, inventory: [], worn: [], tackleBox: null };
  await saveRunelite(dir, T0 - MIN, [[ID, NAME]]);
  await open();
});
afterEach(async () => {
  app.quit();
  await fs.rm(dir, { recursive: true, force: true });
});

// A look three seconds later, as often as the plugin writes. bank: given when it is open at that look. The character walks from
// look to look, by which GearScape knows its market.
async function look(change = {}, { after = 3 * SEC } = {}) {
  time += after;
  steps += 1;
  shown = { ...shown, ...change, ...(change.bank && { bankAt: time }), ...(change.tackleBox && { tackleBox: { at: time, ...change.tackleBox } }) };
  await writeSnapshot(dir, time, { rsn: NAME, skills: SKILLS, region: steps % 2 === 0 ? TOWN : FIELD, ...shown });
  await app.look();
}
// What the plugin writes while the sync looks elsewhere: it looks every five seconds, and not while it waits for the hiscores.
// Only the watch of the offers, which looks every two, is there in time.
async function pass(change = {}) {
  time += 3 * SEC;
  steps += 1;
  shown = { ...shown, ...change, ...(change.bank && { bankAt: time }) };
  await writeSnapshot(dir, time, { rsn: NAME, skills: SKILLS, region: steps % 2 === 0 ? TOWN : FIELD, ...shown });
  await app.glance();
}
// Two looks at what stands there. Right after a login every slot looks empty, so the first look alone says nothing.
async function login() {
  await look();
  await look();
}
async function restart() {
  app.quit();
  await open();
  await app.look();
}

const offer = (side, itemId, price, done, total, slot = 0) => ({
  slot, itemId, listedPrice: price, totalQuantity: total, completedQuantity: done, spent: price * done,
  state: done === total ? (side === 'buy' ? 'BOUGHT' : 'SOLD') : (side === 'buy' ? 'BUYING' : 'SELLING'),
});
const cancelled = (one) => ({ ...one, state: one.state === 'BUYING' ? 'CANCELLED_BUY' : 'CANCELLED_SELL' });
const taxOf = (price, count) => sellTax(price) * count;

const itemOf = (key) => app.ask('portfolioItem', { accountId: ID, key });
const countOf = async (key) => (await itemOf(key))?.qty ?? 0;
const onPage = async (key) => (await app.ask('portfolioGet')).bank.slots.flatMap(({ items }) => items).find((item) => item.key === key) ?? null;

describe('what comes and goes between two looks of the sync', () => {
  it('is recorded and counted: gear that is bought and collected, and one of it that is sold again', async () => {
    await login();
    await pass({ offers: [offer('buy', WHIP, 1_500_000, 2, 2)] });
    await pass({ offers: [], inventory: times(2, WHIP) });
    await pass({ inventory: [WHIP], offers: [offer('sell', WHIP, 1_600_000, 1, 1)] });
    await look({ offers: [] });
    expect(await countOf('abyssal whip')).toBe(1);
    const { history, cost } = await itemOf('abyssal whip');
    expect(history.map(({ side, quantity, price }) => [side, quantity, price])).toEqual([['sell', 1, 1_600_000], ['buy', 2, 1_500_000]]);
    expect(cost.realized).toBe(1_600_000 - taxOf(1_600_000, 1) - 1_500_000);
  });

  it('is the end of a sale that was cancelled, by which what comes back into a closed bank is counted', async () => {
    await login();
    await look({ inventory: times(3, WHIP) });
    await look({ inventory: [], offers: [offer('sell', WHIP, 1_600_000, 0, 3)] });
    await look({ offers: [offer('sell', WHIP, 1_600_000, 1, 3)] });
    await pass({ offers: [cancelled(offer('sell', WHIP, 1_600_000, 1, 3))] });
    await look({ offers: [] });
    await look();
    expect(await countOf('abyssal whip')).toBe(2);
  });

  // The plugin wrote again just after the sync had read the file.
  it('is not lost where the watch reads it right after the sync did', async () => {
    await login();
    await look({ offers: [offer('buy', WHIP, 1_500_000, 0, 1)] });
    const read = time;
    await pass({ offers: [offer('buy', WHIP, 1_500_000, 1, 1)] });
    // What the sync asks for with the file it had read before.
    expect(app.exchangeWatch.missed(NAME.toLowerCase(), read)).toEqual([]);
    await look({ offers: [], inventory: [WHIP] });
    expect(await countOf('abyssal whip')).toBe(1);
    expect((await itemOf('abyssal whip')).history).toMatchObject([{ side: 'buy', quantity: 1 }]);
  });

  it('is taken in once, however often either of the two looks', async () => {
    await login();
    await pass({ offers: [offer('buy', WHIP, 1_500_000, 1, 1)] });
    await app.exchangeWatch.look();
    await app.look();
    await app.look();
    await pass({ offers: [], inventory: [WHIP] });
    await restart();
    await look();
    expect(await countOf('abyssal whip')).toBe(1);
    expect((await itemOf('abyssal whip')).history).toHaveLength(1);
  });
});

describe('gear sold out of a tackle box that was not opened since', () => {
  // The case of the bug report: two in the box by the copy of an hour ago, one of them sold, and the box still said two.
  it('counts one less once the sale is through, also where the offer stood there before GearScape looked', async () => {
    const box = { ids: times(2, HARPOON), at: T0 - HOUR };
    await look({ tackleBox: box, offers: [offer('sell', HARPOON, 1_709_671, 0, 1)] });
    expect(await countOf('dragon harpoon')).toBe(2);
    await look({ offers: [offer('sell', HARPOON, 1_709_671, 1, 1)] });
    expect(await countOf('dragon harpoon')).toBe(1);
    expect(await onPage('dragon harpoon')).toMatchObject({ qty: 1, counts: { storage: 1 } });
    await look({ offers: [] });
    await look({ bank: [RING] });
    await restart();
    expect(await countOf('dragon harpoon')).toBe(1);
  });

  it('says what was taken off, and why, until the box is open again', async () => {
    const box = { ids: times(2, HARPOON), at: T0 - HOUR };
    await look({ tackleBox: box });
    await look({ offers: [offer('sell', HARPOON, 2 * M, 1, 1)] });
    expect((await itemOf('dragon harpoon')).lessCopy).toEqual({ units: 1, at: T0 - HOUR, names: ['tackleBox'] });
    await look({ tackleBox: { ids: [HARPOON] } });
    await look({});
    const item = await itemOf('dragon harpoon');
    expect([item.qty, item.lessCopy]).toEqual([1, null]);
  });

  it('takes off the one that was sold and not a second one, whichever place it came from', async () => {
    // One in the box and one in the bank, and that of the bank is sold.
    await look({ bank: [RING, HARPOON], tackleBox: { ids: [HARPOON], at: T0 - HOUR } });
    expect(await countOf('dragon harpoon')).toBe(2);
    await look({ bank: [RING], inventory: [HARPOON] });
    await look({ inventory: [], offers: [offer('sell', HARPOON, 2 * M, 0, 1)] });
    await look({ offers: [offer('sell', HARPOON, 2 * M, 1, 1)] });
    expect(await countOf('dragon harpoon')).toBe(1);
    await look({ offers: [] });
    await restart();
    expect(await countOf('dragon harpoon')).toBe(1);
  });

  it('follows a sale of several, bit by bit, and what comes back of one that is cancelled', async () => {
    await look({ tackleBox: { ids: times(5, HARPOON), at: T0 - HOUR }, inventory: [] });
    const running = (done) => offer('sell', HARPOON, 2 * M, done, 4);
    await look({ offers: [running(0)] });
    expect(await countOf('dragon harpoon')).toBe(5);
    await look({ offers: [running(1)] });
    expect(await countOf('dragon harpoon')).toBe(4);
    await look({ offers: [running(2)] });
    expect(await countOf('dragon harpoon')).toBe(3);
    await look({ offers: [cancelled(running(2))] });
    await look({ offers: [], inventory: times(2, HARPOON) });
    expect(await countOf('dragon harpoon')).toBe(3);
  });

  it('leaves the count alone where the sale is left out by the player, and never counts below nothing', async () => {
    await look({ tackleBox: { ids: [HARPOON], at: T0 - HOUR } });
    await look({ offers: [offer('sell', HARPOON, 2 * M, 1, 1)] });
    expect(await onPage('dragon harpoon')).toBeNull();
    const { history: [{ id }] } = await itemOf('dragon harpoon');
    expect(await app.ask('portfolioCount', { accountId: ID, id, counted: 'no' })).toEqual({ ok: true });
    expect(await countOf('dragon harpoon')).toBe(1);
    expect(await app.ask('portfolioCount', { accountId: ID, id, counted: 'auto' })).toEqual({ ok: true });
    await look({ offers: [offer('sell', HARPOON, 2 * M, 1, 1), offer('sell', HARPOON, 2 * M, 1, 1, 1)] });
    expect(await countOf('dragon harpoon')).toBe(0);
  });
});

describe('gear that was bought and is not in the bank yet', () => {
  it('counts from when it is bought, and once wherever it goes', async () => {
    await login();
    await look({ offers: [offer('buy', WHIP, 1_500_000, 0, 1)] });
    expect(await onPage('abyssal whip')).toBeNull(); // an open order is no gear
    await look({ offers: [offer('buy', WHIP, 1_500_000, 1, 1)] });
    expect(await onPage('abyssal whip')).toMatchObject({ qty: 1, locations: ['exchange'], counts: { exchange: 1 } });
    await look({ offers: [], inventory: [WHIP] });
    expect(await onPage('abyssal whip')).toMatchObject({ qty: 1, locations: ['inventory'] });
    await look({ inventory: [], bank: [RING, WHIP] });
    expect(await onPage('abyssal whip')).toMatchObject({ qty: 1, locations: ['bank'] });
    expect((await itemOf('abyssal whip')).cost).toMatchObject({ known: 1, total: 1_500_000, onTheWay: 0, unaccounted: 0 });
  });

  it('counts beside the ones that were there', async () => {
    await look({ bank: [RING, WHIP] });
    await look({ offers: [offer('buy', WHIP, 1_500_000, 0, 2)] });
    await look({ offers: [offer('buy', WHIP, 1_500_000, 1, 2)] });
    expect(await countOf('abyssal whip')).toBe(2);
    await look({ offers: [offer('buy', WHIP, 1_500_000, 2, 2)] });
    expect(await countOf('abyssal whip')).toBe(3);
    await look({ offers: [], inventory: times(2, WHIP) });
    const item = await itemOf('abyssal whip');
    expect([item.qty, item.cost.known, item.cost.missing, item.cost.onTheWay]).toEqual([3, 2, 1, 0]);
  });

  it('stays counted when it is collected to a bank that is not open, also over a restart, and is once the bank is read', async () => {
    await login();
    await look({ offers: [offer('buy', WHIP, 1_500_000, 3, 3)] });
    await look({ offers: [] });
    expect(await countOf('abyssal whip')).toBe(3);
    await restart();
    await look({}, { after: 10 * HOUR });
    expect(await countOf('abyssal whip')).toBe(3);
    await look({ bank: [RING, WHIP] }); // two of them went somewhere else: what the bank shows is what is there
    expect(await countOf('abyssal whip')).toBe(1);
  });

  it('does not bring back what was seen to arrive and was used since', async () => {
    await login();
    await look({ offers: [offer('buy', WHIP, 1_500_000, 3, 3)] });
    await look({ offers: [], inventory: times(3, WHIP) });
    await look({ inventory: [WHIP] });
    expect(await countOf('abyssal whip')).toBe(1);
  });

  // As one who buys in bulk and casts High Level Alchemy on them while the rest is still being bought.
  it('takes off what was collected from an order that goes on and was used since', async () => {
    await login();
    const buying = (done) => ({ offers: [offer('buy', WHIP, 1_500_000, done, 9)] });
    await look(buying(3));
    expect(await countOf('abyssal whip')).toBe(3);
    await look({ inventory: times(3, WHIP) });
    await look({ inventory: [WHIP] });
    expect(await countOf('abyssal whip')).toBe(1);
    await look(buying(5));
    expect(await countOf('abyssal whip')).toBe(3);
    await look({ inventory: times(3, WHIP) });
    await look({ inventory: [WHIP] });
    expect(await countOf('abyssal whip')).toBe(1);
    await look({ ...buying(9), inventory: [] });
    expect(await countOf('abyssal whip')).toBe(4);
    await look({ offers: [], inventory: times(4, WHIP) });
    expect(await countOf('abyssal whip')).toBe(4);
    await look({ inventory: [WHIP] });
    expect(await countOf('abyssal whip')).toBe(1);
  });

  it('counts what came from elsewhere beside what is bought', async () => {
    await login();
    const buying = (done) => ({ offers: [offer('buy', WHIP, 1_500_000, done, 5)] });
    await look(buying(0));
    await look({ inventory: times(2, WHIP) });
    await look(buying(3));
    expect(await countOf('abyssal whip')).toBe(5);
  });

  it('counts what came back from a cancelled sale into a bank that is not open, until the bank tells', async () => {
    await look({ inventory: times(4, WHIP) });
    await look();
    await look({ inventory: [WHIP], offers: [offer('sell', WHIP, 1_600_000, 1, 3)] });
    await look({ offers: [cancelled(offer('sell', WHIP, 1_600_000, 1, 3))] });
    await look({ offers: [] });
    expect(await countOf('abyssal whip')).toBe(3);
    const file = path.join(dir, 'portfolio', `${fileNameOf(ID)}.json`);
    await look(); // the slot is taken for empty at the second look that shows it so
    const written = (await fs.stat(file)).mtimeMs;
    await look();
    expect((await fs.stat(file)).mtimeMs).toBe(written); // one more look that shows nothing new writes nothing
    await restart();
    await login();
    expect(await countOf('abyssal whip')).toBe(3);
    await look({ inventory: [] }); // the one that was carried is used
    expect(await countOf('abyssal whip')).toBe(2);
    await look({ bank: [RING, WHIP] });
    expect(await countOf('abyssal whip')).toBe(1);
  });

  it('counts what is bought while a cancelled sale of the same item is collected', async () => {
    await look({ offers: [cancelled(offer('sell', WHIP, 1_600_000, 0, 4))] });
    await restart();
    await login();
    await look({ offers: [cancelled(offer('sell', WHIP, 1_600_000, 0, 4)), offer('buy', WHIP, 1_500_000, 0, 5, 1)] });
    await look({ offers: [offer('buy', WHIP, 1_500_000, 2, 5, 1)], inventory: times(4, WHIP) });
    expect(await countOf('abyssal whip')).toBe(6);
  });

  // The sale stood there when GearScape was started, so nobody saw how many there were before it. What is up for sale is in no
  // container, and what is sold of it must not be taken off what was bought since.
  it('counts beside a sale of the same item that goes on, whose start nobody saw', async () => {
    await look({ bank: [RING, WHIP], offers: [offer('sell', WHIP, 1_600_000, 0, 4)] });
    await restart();
    await login();
    await look({ offers: [offer('sell', WHIP, 1_600_000, 0, 4), offer('buy', WHIP, 1_500_000, 0, 5, 1)] });
    await look({ offers: [offer('sell', WHIP, 1_600_000, 3, 4), offer('buy', WHIP, 1_500_000, 0, 5, 1)] });
    expect(await countOf('abyssal whip')).toBe(1);
    await look({ offers: [offer('sell', WHIP, 1_600_000, 3, 4), offer('buy', WHIP, 1_500_000, 2, 5, 1)] });
    expect(await countOf('abyssal whip')).toBe(3);
    await look({ offers: [offer('sell', WHIP, 1_600_000, 4, 4), offer('buy', WHIP, 1_500_000, 5, 5, 1)] });
    expect(await countOf('abyssal whip')).toBe(6);
  });

  // Right after a login every slot looks empty for a moment, though the offers still stand there.
  it('goes on with an order that was partly collected, over a login', async () => {
    await login();
    await look({ offers: [offer('buy', WHIP, 1_500_000, 4, 6)] });
    await look({ inventory: times(4, WHIP) });
    expect(await countOf('abyssal whip')).toBe(4);
    await look({ offers: [] }, { after: 5 * HOUR });
    await look({ offers: [offer('buy', WHIP, 1_500_000, 4, 6)] });
    expect(await countOf('abyssal whip')).toBe(4);
    await look({ offers: [offer('buy', WHIP, 1_500_000, 6, 6)] });
    expect(await countOf('abyssal whip')).toBe(6);
  });

  it('counts what is bought after a login while the money of a sale of the same item was not collected', async () => {
    await look({ inventory: [WHIP] });
    await look({ inventory: [], offers: [offer('sell', WHIP, 1_600_000, 1, 1)] });
    expect(await countOf('abyssal whip')).toBe(0);
    await look({ offers: [] }, { after: 5 * HOUR });
    await look({ offers: [offer('sell', WHIP, 1_600_000, 1, 1)] });
    await look({ offers: [offer('sell', WHIP, 1_600_000, 1, 1), offer('buy', WHIP, 1_500_000, 0, 4, 1)] });
    await look({ offers: [offer('sell', WHIP, 1_600_000, 1, 1), offer('buy', WHIP, 1_500_000, 4, 4, 1)] });
    expect(await countOf('abyssal whip')).toBe(4);
  });

  it('counts no second time what is up for sale and still stands in an older copy', async () => {
    await look({ tackleBox: { ids: times(2, HARPOON), at: T0 - HOUR }, offers: [offer('sell', HARPOON, 2 * M, 0, 1)] });
    await restart();
    await login();
    await look({ offers: [offer('sell', HARPOON, 2 * M, 0, 1), offer('buy', HARPOON, 1_700_000, 0, 1, 1)] });
    await look({ offers: [offer('sell', HARPOON, 2 * M, 1, 1), offer('buy', HARPOON, 1_700_000, 1, 1, 1)] });
    expect(await countOf('dragon harpoon')).toBe(2);
  });

  it('is not guessed at where nobody saw what was there before it was bought', async () => {
    await look({ offers: [offer('buy', WHIP, 1_500_000, 1, 1)], bank: [RING, WHIP] });
    await login();
    expect(await countOf('abyssal whip')).toBe(1);
  });
});

describe('buying ten and selling four', () => {
  const PRICE = 1_500_000;
  const SOLD_AT = 1_600_000;

  // Every step again after a start of GearScape, so that nothing hangs on what only the memory held.
  it.each([['in one sitting', async () => {}], ['with a start of GearScape after every step', restart]])('leaves six, and earns on the four: %s', async (_how, between) => {
    await login();
    for (const done of [0, 6, 10]) {
      await look({ offers: [offer('buy', WHIP, PRICE, done, 10)] });
      await between();
    }
    expect(await countOf('abyssal whip')).toBe(10);
    await look({ offers: [], inventory: times(10, WHIP) });
    await between();
    await look({ inventory: times(6, WHIP), offers: [offer('sell', WHIP, SOLD_AT, 0, 4)] });
    await between();
    await look({ offers: [offer('sell', WHIP, SOLD_AT, 1, 4)] });
    await between();
    await look({ offers: [offer('sell', WHIP, SOLD_AT, 4, 4)] });
    await between();
    await look({ offers: [], inventory: [], bank: [RING, ...times(6, WHIP)] });
    await between();
    const { qty, cost, history } = await itemOf('abyssal whip');
    const earned = (SOLD_AT - PRICE) * 4 - taxOf(SOLD_AT, 4);
    expect([qty, cost.known, cost.total, cost.realized]).toEqual([6, 6, 6 * PRICE, earned]);
    expect(history.map(({ side, quantity, earned: gp }) => [side, quantity, gp])).toEqual([['sell', 4, earned], ['buy', 10, null]]);
    expect((await app.ask('portfolioGet')).totals.realized).toBe(earned);
  });

  it('takes the average of what was paid where the prices differ', async () => {
    await login();
    await look({ offers: [offer('buy', WHIP, 1_000_000, 6, 6)] });
    await look({ offers: [offer('buy', WHIP, 1_000_000, 6, 6), offer('buy', WHIP, 1_500_000, 4, 4, 1)] });
    await look({ offers: [], bank: [RING, ...times(10, WHIP)] });
    await look({ bank: [RING, ...times(6, WHIP)], inventory: times(4, WHIP) });
    await look({ inventory: [], offers: [offer('sell', WHIP, SOLD_AT, 4, 4, 2)] });
    const { qty, cost } = await itemOf('abyssal whip');
    // Ten for 12m are 1.2m each.
    expect([qty, cost.average, cost.realized]).toEqual([6, 1_200_000, (SOLD_AT - 1_200_000) * 4 - taxOf(SOLD_AT, 4)]);
  });
});

describe('the files of the version before', () => {
  it('are read as they are: the sale it wrote down counts for the box', async () => {
    await look({ tackleBox: { ids: times(2, HARPOON), at: T0 - HOUR } });
    await look({ offers: [offer('sell', HARPOON, 1_709_671, 1, 1)] });
    await look({ offers: [] });
    app.quit();
    // Beta.15 wrote neither what was there before an offer nor which of the storage is an older copy.
    const change = async (folder, fn) => {
      const file = path.join(dir, folder, `${fileNameOf(ID)}.json`);
      const content = JSON.parse(await fs.readFile(file, 'utf8'));
      fn(content);
      await fs.writeFile(file, JSON.stringify(content));
    };
    await change('portfolio', (book) => { delete book.stock; });
    await change('accounts', ({ sections }) => { delete sections.storage.value.copies; });
    await open();
    await look({});
    expect(await countOf('dragon harpoon')).toBe(1);
    expect((await itemOf('dragon harpoon')).history).toMatchObject([{ side: 'sell', quantity: 1, total: 1_709_671, tax: 34_193, earned: null }]);
  });
});

describe('the purchases and sales of everything', () => {
  const [SHARK, NAMELESS] = [385, 31_999];
  const dealings = async () => (await app.ask('portfolioGet')).dealings;
  const told = ({ name, side, quantity, total, tax, earned, open }) => [name, side, quantity, total, tax, earned, open];

  it('list what was bought and sold, also what is no gear, with what each sale earned, and add it all up', async () => {
    await login();
    await look({ offers: [offer('buy', SHARK, 800, 1000, 1000), offer('buy', WHIP, 1_500_000, 2, 2, 1)] });
    await look({ offers: [], inventory: times(2, WHIP) });
    await look({ inventory: [WHIP] });
    await look({ offers: [offer('sell', SHARK, 900, 400, 1000), offer('sell', WHIP, 1_400_000, 1, 1, 1)] });
    const [sharks, whip] = [400 * 100 - taxOf(900, 400), -100_000 - taxOf(1_400_000, 1)];
    const { rows, count } = await dealings();
    expect(count).toBe(4);
    expect(rows.map(told)).toEqual(expect.arrayContaining([
      ['Shark', 'sell', 400, 360_000, taxOf(900, 400), sharks, 1000],
      ['Abyssal whip', 'sell', 1, 1_400_000, taxOf(1_400_000, 1), whip, null],
      ['Shark', 'buy', 1000, 800_000, 0, null, null],
      ['Abyssal whip', 'buy', 2, 3_000_000, 0, null, null],
    ]));
    expect(rows.map(({ side }) => side)).toEqual(['sell', 'sell', 'buy', 'buy']); // the newest first
    expect(rows.every(({ image }) => typeof image === 'string')).toBe(true);
    expect(rows.map(({ key }) => key).filter((key) => key !== null)).toEqual(['abyssal whip', 'abyssal whip']);
    expect((await app.ask('portfolioGet')).totals).toMatchObject({ realized: sharks + whip, unknownSold: 0 });
    // The same after a start of GearScape, and none of it is there twice.
    const before = await dealings();
    await restart();
    await look();
    expect(await dealings()).toEqual(before);
  });

  it('say of a sale whose purchase nobody saw that what it earned is not known, and leave it out of the sum', async () => {
    await login();
    await look({ offers: [offer('sell', SHARK, 900, 10, 10)] });
    const { rows } = await dealings();
    expect(rows.map(({ earned, earnedOn }) => [earned, earnedOn])).toEqual([[null, 0]]);
    expect((await app.ask('portfolioGet')).totals).toMatchObject({ realized: null, unknownSold: 10 });
  });

  it('hold no order of which nothing is done, and tell one that goes on from one that is over', async () => {
    await login();
    await look({ offers: [offer('buy', WHIP, 1_500_000, 0, 10)] });
    expect(await dealings()).toEqual({ rows: [], count: 0 });
    await look({ offers: [offer('buy', WHIP, 1_500_000, 4, 10)] });
    expect((await dealings()).rows.map(({ quantity, open }) => [quantity, open])).toEqual([[4, 10]]);
    await look({ offers: [cancelled(offer('buy', WHIP, 1_500_000, 4, 10))] });
    expect((await dealings()).rows.map(({ quantity, open }) => [quantity, open])).toEqual([[4, null]]);
  });

  it('call an order over once another one stands in its slot', async () => {
    await login();
    await look({ offers: [offer('buy', WHIP, 1_500_000, 4, 10)] });
    await look({ offers: [offer('buy', SHARK, 800, 5, 10)] });
    expect((await dealings()).rows.map(({ name, quantity, open }) => [name, quantity, open])).toEqual([['Shark', 5, 10], ['Abyssal whip', 4, null]]);
  });

  it('can be left out one by one where they have no page of their own, and taken in again', async () => {
    await login();
    await look({ offers: [offer('buy', SHARK, 800, 10, 10)] });
    const { rows: [{ id }] } = await dealings();
    expect(await app.ask('portfolioCount', { accountId: ID, id, counted: 'no' })).toEqual({ ok: true });
    expect((await dealings()).rows).toMatchObject([{ id, isOut: true }]);
    expect(await app.ask('portfolioCount', { accountId: ID, id, counted: 'auto' })).toEqual({ ok: true });
    expect((await dealings()).rows).toMatchObject([{ id, isOut: false }]);
  });

  it('name an item that is not on the list of traded ones by its number', async () => {
    await login();
    await look({ offers: [offer('buy', NAMELESS, 800, 1, 1)] });
    expect((await dealings()).rows).toMatchObject([{ name: `Item ${NAMELESS}`, key: null }]);
  });
});
