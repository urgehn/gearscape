// What the player corrected stays, whatever comes: more play, logins, starts of GearScape, a second file of the same character, a
// change of market and its correction, the version before and more offers than the book holds. It goes from RuneLite's files and
// the buttons of the page to what the page answers, by the parts as the app puts them together (test/main/app.js).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fileNameOf } from '../../../src/main/accountFiles.js';
import { BOOK_LIMITS } from '../../../src/shared/portfolio/book.js';
import { dayOf } from '../../../src/shared/portfolio/days.js';
import { FIELD, HARDCORE, ORDINARY, TOWN, openApp, saveRunelite, writeSnapshot } from '../app.js';

const SEC = 1000;
const MIN = 60 * SEC;
const DAY = 24 * 60 * MIN;
const M = 1_000_000;
const T0 = Date.UTC(2026, 11, 28, 12);
const [ID, NAME, NAMED] = ['4821190337705318402', 'Test Main', 'rsn:test main'];
const SKILLS = { Attack: 40 * M, Magic: 20 * M };

const GEAR = {
  'abyssal whip': 4151, "dharok's helm": 4716, "dharok's greataxe": 4718, "dharok's platebody": 4720, "dharok's platelegs": 4722,
  'amulet of fury': 6585, 'dragon boots': 11840, 'dragon harpoon': 21028, 'berserker ring': 6737, 'dragon dagger': 5698,
};
const [WHIP, HELM, AXE, BODY, LEGS, FURY, BOOTS, HARPOON, RING, DAGGER] = Object.values(GEAR);
const [RUNE_ARROW, DEATH_RUNE, GODSWORD] = [892, 560, 11802];

let dir;
let app;
let time;
let accountId; // of the character: its number, or its name while RuneLite has not told the number

const open = async () => {
  app = await openApp({ dir, now: () => time });
};
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-corrections-'));
  [time, accountId] = [T0, ID];
  await saveRunelite(dir, T0 - MIN, [[ID, NAME]]);
  await open();
});
afterEach(async () => {
  app.quit();
  await fs.rm(dir, { recursive: true, force: true });
});

// --- what is played -------------------------------------------------------------------------------

const offer = (slot, itemId, price, more = {}) => ({ slot, state: 'BOUGHT', itemId, listedPrice: price, totalQuantity: 1, completedQuantity: 1, spent: price, ...more });
// These two stand in their slots all the while: a finished one nobody collects, and one that goes on.
const WHIP_OFFER = offer(0, WHIP, 1_500_000);
const HELM_OFFER = offer(1, HELM, 900_000, { state: 'BUYING', totalQuantity: 3 });
const STANDING = [WHIP_OFFER, HELM_OFFER];

let steps = 0;
// Another look ten seconds later, unless told otherwise. A step about the world from look to look, so that each shows a market.
async function looks({ offers = STANDING, world = ORDINARY, after = 10 * SEC } = {}) {
  time += after;
  steps += 1;
  await writeSnapshot(dir, time, { rsn: NAME, skills: SKILLS, world, region: steps % 2 === 0 ? TOWN : FIELD, offers, bank: Object.values(GEAR) });
  await app.look();
}
async function restart() {
  app.quit();
  await open();
  await app.look();
}

// --- what the player says -------------------------------------------------------------------------

async function says(name, asked) {
  expect(await app.ask(name, { accountId, ...asked }), `${name} ${JSON.stringify(asked)}`).toEqual({ ok: true });
}
const itemOf = (key) => app.ask('portfolioItem', { accountId, key });
const recordOf = async (key, index = 0) => (await itemOf(key)).history[index].id;
const types = (itemId, price) => says('portfolioRecord', { side: 'buy', itemId, quantity: 1, price, day: dayOf(time) });

// What there is before anything is corrected.
// The character was on Hardcore Worlds, where it bought a pair of boots, and is in the main game since. What it types is of a day
// after that one, or it could be from before the move. wasHardcore false: it was in the main game all the time.
async function played({ wasHardcore = true } = {}) {
  const world = wasHardcore ? HARDCORE : ORDINARY;
  await looks({ world, offers: [] });
  await looks({ world, offers: [] });
  await looks({ world, offers: [offer(4, BOOTS, 200_000)] });
  for (let index = 0; index < 3; index += 1) await looks({ offers: [], after: index === 0 ? 20 * MIN : 10 * SEC });
  if (wasHardcore) await says('marketAnswer', { market: 'main', when: 'since' });
  await looks({ offers: [], after: DAY });
  await looks({ offers: [] });
  await looks({ offers: [WHIP_OFFER, HELM_OFFER, offer(2, AXE, 700_000), offer(3, HARPOON, 10 * M)] });
  await looks();
  await looks();
}

// Of each kind of correction there is one record: a finished offer left out, a running one left out, one counted for certain, a
// typed purchase, "I didn't buy this", "I don't remember", a typed purchase left out, and a record of either market that is said
// to be of the other.
async function corrects({ wasHardcore = true } = {}) {
  await types(BODY, 400_000);
  await types(RING, 2_500_000);
  await says('portfolioCount', { id: await recordOf('abyssal whip'), counted: 'no' });
  await says('portfolioCount', { id: await recordOf("dharok's helm"), counted: 'no' });
  await says('portfolioCount', { id: await recordOf("dharok's greataxe"), counted: 'yes' });
  await says('portfolioCount', { id: await recordOf('berserker ring'), counted: 'no' });
  await says('portfolioMark', { itemId: LEGS, cost: 'drop' });
  await says('portfolioMark', { itemId: FURY, cost: 'forgotten' });
  await says('portfolioMark', { itemId: DAGGER, keep: true });
  if (wasHardcore) {
    await says('marketRecord', { recordId: await recordOf('dragon boots'), market: 'main' });
    await says('marketRecord', { recordId: await recordOf('dragon harpoon'), market: 'hardcore' });
  }
  // And in My trades a sale with a wrong price, taken back and written down anew.
  const trades = (name, asked) => app.ask(name, { accountId, ...asked });
  const { trade: { id: tradeId } } = await trades('tradingStart', { itemId: GODSWORD, plan: null });
  await trades('tradingRecord', { tradeId, side: 'buy', quantity: 1, price: 10 * M });
  const { trade: { sells: [{ id: fillId }] } } = await trades('tradingRecord', { tradeId, side: 'sell', quantity: 1, price: 120 * M });
  await trades('tradingTakeBack', { tradeId, fillId });
  await trades('tradingRecord', { tradeId, side: 'sell', quantity: 1, price: 12 * M });
  await trades('tradingFinish', { tradeId });
}

// → what the page shows of all that: the rows of each item with how sure Bank is of them, what it cost, and the sum of all.
async function picture() {
  const items = {};
  for (const key of Object.keys(GEAR)) {
    const { history, cost, mark } = await itemOf(key);
    items[key] = { history, cost, mark };
  }
  const { totals } = await app.ask('portfolioGet');
  // Without what an item sells for now, which is told with the age of the price.
  const { open: running, finished, elsewhere } = await app.ask('tradingTrades', { all: true });
  const trades = [...running, ...finished, ...elsewhere].map(({ now: _now, ...trade }) => trade);
  return { items, paid: totals.paid, paidItems: totals.paidItems, trades };
}

// What GearScape left out by itself, since it looks like one the player left out, is one more row that counts nothing.
const withoutRepeats = ({ items, ...rest }) => ({
  ...rest,
  items: Object.fromEntries(Object.entries(items).map(([key, { history, ...item }]) => [key, { ...item, history: history.filter(({ repeats }) => repeats !== 'out') }])),
});

// A login after which every slot looks empty for four minutes.
async function longLogin() {
  for (let index = 0; index < 24; index += 1) await looks({ offers: [], after: index === 0 ? 3 * 60 * MIN : 10 * SEC });
  await looks();
  await looks();
}

// The book as beta.15 writes it: the fields it knows and no other.
async function asWrittenByBeta15() {
  const file = path.join(dir, 'portfolio', `${fileNameOf(ID)}.json`);
  const pick = (object, fields) => Object.fromEntries(fields.map((field) => [field, object[field]]));
  const { version, entries, offers, marks } = JSON.parse(await fs.readFile(file, 'utf8'));
  await fs.writeFile(file, JSON.stringify({
    version, accountId: ID,
    entries: entries.map((entry) => pick(entry, ['id', 'side', 'itemId', 'quantity', 'price', 'day', 'tax', 'recordedAt', 'ofOwned', 'ownedThen', 'counted'])),
    offers: offers.map((one) => pick(one, ['id', 'slot', 'side', 'itemId', 'listed', 'total', 'done', 'spent', 'tax', 'state', 'at', 'lastAt', 'begun', 'inSlot', 'closedAt', 'counted'])),
    marks: Object.fromEntries(Object.entries(marks).map(([id, mark]) => [id, pick(mark, ['keep', 'cost'])])),
  }));
}

describe('what the player corrected while only the name was known', () => {
  it('goes along to the number, once RuneLite has told it', async () => {
    await saveRunelite(dir, T0 - MIN, []);
    accountId = NAMED;
    await restart();
    await played();
    await corrects();
    await looks();
    const before = await picture();
    expect(before.paid).toBe(1_300_000);
    await saveRunelite(dir, time + SEC, [[ID, NAME]]);
    accountId = ID;
    await looks();
    await looks();
    expect(app.store.list().map(({ id }) => id)).toEqual([ID]);
    expect(await picture()).toEqual(before);
    await restart();
    expect(await picture()).toEqual(before);
  });
});

describe('what the player corrected', () => {
  let uncorrected;
  let before;
  beforeEach(async () => {
    await played();
    uncorrected = await picture();
    await corrects();
    await looks();
    before = await picture();
  });
  const isKept = async () => expect(await picture()).toEqual(before);

  it('is what the page shows to begin with', () => {
    const { items, paid } = before;
    const told = Object.fromEntries(Object.entries(items).map(([key, { history, cost, mark }]) =>
      [key, [history.map(({ counted, state, market = 'main' }) => `${counted} ${state} ${market}`).join(), cost?.total ?? null, mark]]));
    expect(told).toEqual({
      'abyssal whip': ['no corrected main', null, null],
      "dharok's helm": ['no corrected main', null, null],
      "dharok's greataxe": ['yes corrected main', 700_000, null],
      "dharok's platebody": ['auto corrected main', 400_000, null],
      "dharok's platelegs": ['', null, { keep: false, cost: 'drop' }],
      'amulet of fury': ['', null, { keep: false, cost: 'forgotten' }],
      'dragon boots': ['auto corrected main', 200_000, null],
      'dragon harpoon': ['auto corrected hardcore', null, null],
      'berserker ring': ['no corrected main', null, null],
      'dragon dagger': ['', null, { keep: true, cost: null }],
    });
    expect(paid).toBe(1_300_000);
    expect(before.trades.map(({ status, market, sells }) => [status, market, sells.map(({ price }) => price)])).toEqual([['done', 'main', [12 * M]]]);
  });

  it('stays through a long evening, in which other items come and go', async () => {
    for (let index = 0; index < 200; index += 1) {
      const isThere = index % 3 !== 0;
      await looks({ offers: [...STANDING, ...(isThere ? [offer(2, RUNE_ARROW, 100 + index), offer(5, DEATH_RUNE, 200 + index, { state: 'SOLD' })] : [])] });
    }
    await looks(); // the arrows of the last order are collected
    await looks();
    await isKept();
  });

  it('stays through logins, where every slot looks empty for a moment, and for four minutes', async () => {
    await looks({ offers: [], after: 3 * 60 * MIN });
    await looks({ offers: [] });
    await looks();
    await looks();
    await isKept();
    await longLogin();
    expect(withoutRepeats(await picture())).toEqual(before);
  });

  it('stays through starts of GearScape, each with another look', async () => {
    for (let index = 0; index < 3; index += 1) {
      await restart();
      await isKept();
      await looks({ after: index * 60 * MIN + 10 * SEC });
      await isKept();
    }
  });

  it('stays through a wrong answer about the market, and its correction', async () => {
    for (const asked of [{ market: 'hardcore', when: 'always' }, { market: 'hardcore', when: 'now' }]) {
      time += SEC;
      await says('marketAnswer', asked);
      expect((await app.ask('portfolioGet')).noPrices.market).toBe('hardcore');
      await restart();
      await says('marketUndo', { eventId: (await app.ask('marketGet')).canUndo });
      await looks();
      await isKept();
    }
  });

  it('stays where the version before was used for a while', async () => {
    app.quit();
    await asWrittenByBeta15();
    await open();
    await looks();
    await isKept();
  });

  // One offer of each of the others, so that none of them is the first to go because there is most of it.
  it('stays where the book holds more than it has room for, and what was not corrected makes room', async () => {
    const old = (index) => ({
      id: `old-${index}`, slot: 6, side: 'buy', itemId: 100_000 + index, listed: 100, total: 1, done: 1, spent: 100, tax: 0, state: 'finished',
      at: T0 - DAY + index * SEC, lastAt: T0 - DAY + index * SEC, begun: true, inSlot: false, closedAt: T0 - DAY + index * SEC + 1, counted: 'auto',
    });
    const room = BOOK_LIMITS.offers;
    await app.files.book.change({ id: ID }, (book) => ({ book: { ...book, offers: [...book.offers, ...Array.from({ length: room }, (_, index) => old(index))] } }));
    for (let index = 0; index < 12; index += 1) await looks({ offers: [...STANDING, ...(index % 3 === 0 ? [offer(5, GODSWORD, 10 * M + index)] : [])] });
    expect((await app.files.book.get({ id: ID })).offers.length).toBeLessThanOrEqual(room + STANDING.length + 4);
    await isKept();
  });

  // Nothing that may be a new purchase is left out without a word.
  it.each([
    ['is asked about where the slot was empty for a quarter of an hour and the same stands there after a while away', 3 * 60 * MIN, ['auto', 'asked', 'twice']],
    ['says nothing of the same order where that was seen to begin, a quarter of an hour later', 10 * SEC, ['auto', null, 'confirmed']],
  ])('%s', async (_name, after, row) => {
    // The exchange was watched since the character moved, so what stands there later is of the main game.
    for (let index = 0; index < 70; index += 1) await looks();
    for (let index = 0; index < 90; index += 1) await looks({ offers: [] });
    await looks({ after });
    await looks();
    const { history } = await itemOf('abyssal whip');
    expect(history.map(({ counted, repeats, state }) => [counted, repeats, state])).toEqual([row, ['no', null, 'corrected']]);
    expect(history.map(({ counts }) => counts)).toEqual([1, 0]);
  });

  it('is gone without a trace where the player takes it all back', async () => {
    for (const key of ['abyssal whip', "dharok's helm", "dharok's greataxe"]) await says('portfolioCount', { id: await recordOf(key), counted: 'auto' });
    for (const key of ["dharok's platebody", 'berserker ring']) await says('portfolioRemove', { id: await recordOf(key) });
    for (const itemId of [LEGS, FURY]) await says('portfolioMark', { itemId, cost: null });
    await says('portfolioMark', { itemId: DAGGER, keep: false });
    for (const key of ['dragon boots', 'dragon harpoon']) await says('marketRecord', { recordId: await recordOf(key), market: null });
    await app.ask('tradingRemove', { accountId, tradeId: before.trades[0].id });
    expect(await picture()).toEqual(uncorrected);
    await restart();
    expect(await picture()).toEqual(uncorrected);
  });
});

// The version before has neither a market file nor a time for what was left out.
describe('what the player corrected in the version before', () => {
  it('stays when this version is started, from the moment it knows where the character plays', async () => {
    await played({ wasHardcore: false });
    await corrects({ wasHardcore: false });
    await looks();
    const before = await picture();
    expect(before.paid).toBe(11_300_000);
    app.quit();
    await asWrittenByBeta15();
    await fs.rm(path.join(dir, 'market'), { recursive: true });
    await open();
    await looks({ after: DAY });
    expect((await app.ask('portfolioGet')).noPrices).toMatchObject({ market: 'unknown' });
    await looks();
    expect(await picture()).toEqual(before);
    await longLogin();
    expect(withoutRepeats(await picture())).toEqual(before);
  });
});

describe('a purchase that stands there twice', () => {
  it('is left out once, and the other row goes on counting', async () => {
    await played({ wasHardcore: false });
    for (let index = 0; index < 24; index += 1) await looks({ offers: [] });
    await looks();
    await looks();
    const rows = async () => (await itemOf('abyssal whip')).history.map(({ counted, counts, state }) => [counted, counts, state]);
    expect(await rows()).toEqual([['auto', 1, 'twice'], ['auto', 1, 'confirmed']]);
    await says('portfolioCount', { id: await recordOf('abyssal whip', 1), counted: 'no' });
    const answered = [['auto', 1, 'confirmed'], ['no', 0, 'corrected']];
    expect(await rows()).toEqual(answered);
    await looks();
    await restart();
    await looks();
    expect(await rows()).toEqual(answered);
  });
});
