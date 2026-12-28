// The comparison of a check file with the list a player kept of what the game itself showed (scripts/ge-check/compare.mjs).
// Everything here is made up. What these tests hold is the comparison: that it plays the readings as they were seen, that no
// fault is set off against another, and that it says nothing of what the player traded.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alikeIn, compare, gearOf, looksOf, readCheckFile, readList, report } from '../../scripts/ge-check/compare.mjs';
import { BOW, LOBSTER, OTHER_WORLD, T0, WHIP, randomCourses } from '../../scripts/ge-check/courses.mjs';
import { followLooks } from '../../scripts/ge-check/measure.mjs';
import { checkFile } from '../../src/shared/exchange/checkFile.js';
import { FOLLOWS_MS, answer, lastLook, note, readNotes } from '../../src/shared/exchange/notes.js';

const LONG = 240_000;
const VERSION = '2.4.2-beta.16';
const NAMES = new Map([[WHIP, 'Abyssal whip'], [BOW, 'Twisted bow'], [LOBSTER, 'Lobster']]);
const idOf = (name) => [...NAMES].find(([, known]) => known === name)[0];

// --- a check file, written by hand --------------------------------------------------------------

const offer = (slot, item, fields = {}) => ({ slot, side: 'buy', item, price: 100, total: 10, done: 10, gp: 1000, state: 'finished', ...fields });
// rows: [minute, offers, fields]. Each reading goes on from a look a tenth of a minute before it, the first one begins the run.
const readings = (rows, over = {}) => rows.map(([m, offers = [], fields = {}], index) => {
  const last = index === 0 ? null : Math.max(rows[index - 1][0], Math.round((m - 0.1) * 100) / 100);
  return { account: 1, m, last, login: index === 0, opened: index === 0, world: 'ordinary', taken: 'yes', offers, ...over, ...fields };
});
const checked = (rows, over = {}) => ({ kind: 'gearscape-check', v: 1, version: VERSION, unread: 0, leftOut: 0, closed: [], readings: rows, records: [], ...over });
const HOP = { login: true };

// --- what was traded ----------------------------------------------------------------------------

const [Whip, Shark] = ['Abyssal whip', 'Shark'];
const traded = (side) => (item, quantity, gp, fields = {}) => ({ side, item, quantity, gp, account: 1, ...fields });
const [buy, sell] = [traded('buy'), traded('sell')];
const recorded = ({ side, item, quantity, gp, account, mark = 'confirmed' }) =>
  ({ account, m: 0.1, last: 0.1, side, item, price: Math.ceil(gp / quantity), total: quantity, done: quantity, gp, mark });

// A check file in which the readings show those offers, each in a slot of its own, and Bank wrote every one of them down.
function seen(offers) {
  const shown = [...Map.groupBy(offers, ({ account }) => account)].flatMap(([account, own]) => readings([[0], [0.1, own.map(({ side, item, quantity, gp }, slot) =>
    offer(slot, item, { side, price: Math.ceil(gp / quantity), total: quantity, done: quantity, gp }))]], { account }));
  return checked(shown.sort((a, b) => a.m - b.m), { records: offers.map(recorded) });
}
const listOf = (offers) => ({ offers: offers.map(({ side, item, quantity, gp, account }) => ({ side, item, quantity, gp, account })), bad: [] });
const ALL_GEAR = { isGear: () => true };
const RIGHT = {
  twice: 0, missed: 0, nobodys: 0, differs: { quantity: 0, gp: 0, side: 0, account: 0 }, taxOnly: 0, calledConfirmed: { twice: 0, missed: 0 },
};
const differs = (fields) => ({ ...RIGHT.differs, ...fields });

// What comes of it where GearScape saw `offers` and the player's list has `lines`: the same for the notes and for Bank.
async function held(offers, lines) {
  const { notes, bank } = await compare(seen(offers), listOf(lines), ALL_GEAR);
  expect(notes, 'the notes').toEqual(bank);
  return bank;
}

// --- the looks ----------------------------------------------------------------------------------

describe('the looks a check file gives', () => {
  const minutesOf = (looks) => looks.map(({ restart, at }) => (restart ? 'restart' : Math.round((at - T0) / 600) / 100));

  it('give each picture when it was read, every two minutes while it stood, and at the last look before the next', () => {
    const [none, some] = [[], [offer(0, 'Lobster', { itemId: undefined })]];
    const looks = looksOf(checked(readings([[0, none], [5, some, { last: 4.9 }], [7, none, { last: 7 - 0.08 }]])), idOf).get(1);
    expect(minutesOf(looks)).toEqual(['restart', 0, 2, 4, 4.9, 5, 6.92, 7]);
    expect(looks.slice(1).map(({ offers }) => offers.length)).toEqual([0, 0, 0, 0, 1, 1, 0]);
    expect(looks[5].offers).toEqual([{ slot: 0, side: 'buy', itemId: LOBSTER, listed: 100, total: 10, done: 10, spent: 1000, state: 'finished' }]);
    // One that ends on a step is given once there, and one that was seen once alone is given once.
    expect(minutesOf(looksOf(checked(readings([[0], [4.1, [], { last: 4 }]])), idOf).get(1))).toEqual(['restart', 0, 2, 4, 4.1]);
    expect(minutesOf(looksOf(checked(readings([[0], [0.2, [], { last: 0 }]])), idOf).get(1))).toEqual(['restart', 0, 0.2]);
  });

  it('are on another world after each login, and begin anew where GearScape did', () => {
    const rows = readings([[0], [0.1], [1, [], HOP], [1.1], [2, [], { last: null, login: false, opened: true }], [3, [], { last: null, ...HOP, opened: true }]]);
    const looks = looksOf(checked(rows), idOf).get(1);
    const worlds = looks.map(({ restart, world }) => (restart ? 'restart' : world));
    expect(worlds[0]).toBe('restart');
    expect(worlds.filter((world) => world === 'restart')).toHaveLength(3);
    const stays = worlds.filter((world) => world !== 'restart');
    expect(new Set(stays).size).toBe(4);
    // In one stay it is one world.
    expect(looks.filter(({ at }) => [0, 0.1, 0.9].includes(Math.round((at - T0) / 600) / 100)).map(({ world }) => world)).toEqual([stays[0], stays[0], stays[0]]);
  });

  it('of two accounts are told apart', () => {
    const file = checked([...readings([[0], [1]]), ...readings([[0.5], [2]], { account: 2 })].sort((a, b) => a.m - b.m));
    const looks = looksOf(file, idOf);
    expect([...looks.keys()]).toEqual([1, 2]);
    expect(minutesOf(looks.get(1))).toEqual(['restart', 0, 0.9, 1]);
    expect(minutesOf(looks.get(2))).toEqual(['restart', 0.5, 1.9, 2]);
  });

  it('leave out what was refused as another save on a world of another save, and nothing else that was refused', () => {
    const rows = (world, taken) => checked(readings([[0], [1, [], { ...HOP, world, taken }], [2, [], HOP]]));
    const given = (world, taken) => minutesOf(looksOf(rows(world, taken), idOf).get(1)).includes(1);
    // A League is rightly refused. In an ordinary world, or one nobody can place, the refusal may be the mistake to be found.
    expect([given('other', 'no'), given('other', 'waiting'), given('other', 'yes')]).toEqual([false, false, true]);
    expect([given('ordinary', 'no'), given('hardcore', 'no'), given(null, 'no'), given('ordinary', 'waiting')]).toEqual([true, true, true, true]);
    // GearScape was opened there all the same.
    const opened = readings([[0], [1, [], { last: null, ...HOP, opened: true, world: 'other', taken: 'no' }], [2, [], HOP]]);
    expect(minutesOf(looksOf(checked(opened), idOf).get(1))).toEqual(['restart', 0, 'restart', 2]);
  });

  it('number the items themselves where nobody does, each with a number of its own', () => {
    const slot = { slot: 3, side: null, item: null, price: null, total: null, done: null, gp: null, state: null };
    const looks = looksOf(checked(readings([[0, [offer(0, 'Lobster'), offer(1, 'Shark'), offer(2, 'Lobster'), slot]]]))).get(1);
    const ids = looks[1].offers.map(({ itemId }) => itemId);
    expect(ids[0]).toBe(ids[2]);
    expect(ids[0]).not.toBe(ids[1]);
    expect(ids.slice(0, 3).every((id) => Number.isSafeInteger(id) && id > 0 && id !== WHIP && id !== BOW)).toBe(true);
    // A slot the snapshot could not be read of has no item.
    expect(looks[1].offers[3]).toEqual({ slot: 3, side: null, itemId: null, listed: null, total: null, done: null, spent: null, state: null });
  });
});

// The looks of a course through everything they go through in the app: noted, written, read back and put into a check file.
function checkFileOf(looks) {
  const lines = [];
  const kept = ({ held: next, line }) => {
    if (line !== null) lines.push(JSON.stringify(line));
    return next;
  };
  let [now, most] = [null, 0];
  for (const { restart, at, world, xp, offers } of looks) {
    if (restart) {
      kept(lastLook(now));
      now = null;
      continue;
    }
    now = kept(note(now, { at, app: VERSION, id: '4821973650127784531', world, outside: true, xp, offers }));
    // As the watch judges a player whom the hiscores do not know: less experience than before is another save.
    now = kept(answer(now, { at, own: xp >= most, by: 'guess' }));
    most = Math.max(most, xp);
  }
  kept(lastLook(now));
  const { sights, broken } = readNotes(lines.join('\n'));
  const times = looks.flatMap(({ at }) => (at === undefined ? [] : [at]));
  return checkFile({ accounts: [{ id: '4821973650127784531', sights }], unread: broken, books: new Map() }, {
    from: times[0], to: times.at(-1) + 1, nameOf: (itemId) => NAMES.get(itemId), worldAt: (world) => (world === OTHER_WORLD ? 'other' : 'ordinary'),
    isShown: () => true, version: VERSION,
  });
}

describe('the readings give the same book as the looks they came from', () => {
  const COURSES = randomCourses({ seed: 1, courses: 200 });
  const bare = ({ offers }) => offers.map(({ id, at, lastAt, closedAt, ...rest }) => rest);
  const bookOf = async (looks) => bare(await followLooks(looks));
  const looksOfReadings = (looks) => looksOf(checkFileOf(looks), idOf).get(1);

  // The numbers of the courses whose book is another one when its looks are taken out of the check file.
  async function othersOf(looksFrom) {
    const others = [];
    let offers = 0;
    for (const [index, { looks }] of COURSES.entries()) {
      const book = await bookOf(looks);
      offers += book.length;
      if (JSON.stringify(await bookOf(looksFrom(looks))) !== JSON.stringify(book)) others.push(index);
    }
    expect(offers).toBeGreaterThan(3000);
    return others;
  }

  // The notes hold when a picture was first and last seen, and no look in between: nothing was new in it. The rules close an
  // offer at the second look that shows its slot empty, and one that stands there again within half a minute of that, or five
  // minutes, was never gone. So where an empty slot was looked at for longer, the notes cannot say which it was. That is three
  // courses of these. Any other one that differs is a fault.
  it('in all but those where it matters when an empty slot was seen the second time', async () => {
    expect(await othersOf(looksOfReadings)).toEqual([98, 149, 155]);
  }, LONG);

  // The looks out of the check file, with one more for each picture: its second one, when the course had it.
  function withSecondLooks(looks) {
    const times = looks.flatMap(({ at }) => (at === undefined ? [] : [at]));
    const asInFile = times.map((at) => T0 + Math.round((at - times[0]) / 600) * 600);
    const given = looksOfReadings(looks);
    return given.flatMap((look, index) => {
      const [before, next] = [given[index - 1], given[index + 1]];
      const isFirstOfMore = look.offers !== undefined && before?.offers !== look.offers && next?.offers === look.offers;
      const second = isFirstOfMore ? asInFile.find((at) => at > look.at) : undefined;
      return second < next?.at ? [look, { ...look, at: second }] : [look];
    });
  }

  it('and in every one where that is told', async () => {
    expect(await othersOf(withSecondLooks)).toEqual([]);
  }, LONG);

  // From one look to the next: closed in between, or no look for longer than one can take to come.
  function holesIn(looks) {
    let [holes, last, wasClosed] = [0, null, false];
    for (const { restart, at } of looks) {
      if (restart) {
        wasClosed = true;
        continue;
      }
      if (last !== null && (at - last > FOLLOWS_MS || (wasClosed && at > last))) holes += 1;
      [last, wasClosed] = [at, false];
    }
    return holes;
  }

  it('and as many holes as the course has', async () => {
    const found = [];
    for (const { looks } of COURSES) found.push((await compare(checkFileOf(looks), { offers: [], bad: [] })).holes);
    expect(found).toEqual(COURSES.map(({ looks }) => holesIn(looks)));
    expect(found.reduce((sum, holes) => sum + holes, 0)).toBeGreaterThan(200);
  }, LONG);
});

// --- the list -----------------------------------------------------------------------------------

describe('the list of the player', () => {
  it('has a line for each offer: side, item, how many, the gp in all, and the account where there are two', () => {
    expect(readList('buy;Shark;100;70000\nsell;Abyssal whip;1;2058000;2')).toEqual({
      offers: [{ side: 'buy', item: 'Shark', quantity: 100, gp: 70_000, account: 1 }, { side: 'sell', item: 'Abyssal whip', quantity: 1, gp: 2_058_000, account: 2 }],
      bad: [],
    });
  });

  it('may have notes and empty lines, spaces, capitals and the line ends of any editor', () => {
    const text = '\uFEFF# my evening; of offers\r\n\r\n BUY ; Shark ;100; 70000 \r\n   \r\n#sell;Shark;1;1\r\nsell;Shark;5;3430\r\n';
    expect(readList(text)).toEqual({
      offers: [{ side: 'buy', item: 'Shark', quantity: 100, gp: 70_000, account: 1 }, { side: 'sell', item: 'Shark', quantity: 5, gp: 3430, account: 1 }],
      bad: [],
    });
    expect(readList('')).toEqual({ offers: [], bad: [] });
  });

  it('has the number of an account that stands above its offers in the check file, as the test plan says', async () => {
    // GearScape had looked at one account before the first moment and went on. After it the other one was played first.
    const sight = (id, minute, last, offers = []) => ({
      at: T0 + minute * 60_000, last: last === null ? null : T0 + last * 60_000, from: T0 + minute * 60_000, app: VERSION, id, world: 301, outside: true, xp: 1000, own: true, by: 'hiscores', offers,
    });
    const bought = (itemId, total, listed) => [{ slot: 0, side: 'buy', itemId, listed, total, done: total, spent: total * listed, state: 'finished' }];
    const [before, first] = [
      { id: 'before', sights: [sight('before', -30, null), sight('before', 60, -30), sight('before', 60.1, 60, bought(WHIP, 1, 2_000_000))] },
      { id: 'first', sights: [sight('first', 2, null), sight('first', 2.1, 2, bought(LOBSTER, 100, 150))] },
    ];
    const numberOf = (text, item) => Number(text.slice(0, text.indexOf(`"${item}"`)).match(/"account": \d+/g).at(-1).match(/\d+/)[0]);
    for (const accounts of [[before, first], [first, before]]) {
      const file = checkFile({ accounts, unread: 0, books: new Map() }, {
        from: T0, to: T0 + 120 * 60_000, nameOf: (itemId) => NAMES.get(itemId), worldAt: () => 'ordinary', isShown: () => true, version: VERSION,
      });
      // In lines, as src/main/checkFile.js saves it.
      const text = JSON.stringify(file, null, 1);
      const { offers } = readList(`buy;Lobster;100;15000;${numberOf(text, 'Lobster')}\nbuy;Abyssal whip;1;2000000;${numberOf(text, 'Abyssal whip')}`);
      expect((await compare(file, { offers }, ALL_GEAR)).notes).toEqual({ offers: 2, ...RIGHT });
    }
  });

  it('names a line that is wrong by its number, counted as an editor counts, and leaves it out', () => {
    const wrong = [
      'buys;Shark;100;70000', 'Shark;100;70000', 'buy;;100;70000', 'buy;Shark;0;70000', 'buy;Shark;100;0', 'buy;Shark;1.5;70000', 'buy;Shark;100;70k',
      'buy;Shark;100;70 000', 'buy;Shark;-1;70000', 'buy;Shark;100', 'buy;Shark;100;70000;0', 'buy;Shark;100;70000;', 'buy;Shark;100;70000;1;2', 'buy;Shark;99999999999999999999;1',
    ];
    const { offers, bad } = readList(['# a note', '', 'buy;Shark;1;700', ...wrong, 'buy;Shark;2;1400'].join('\n'));
    expect(offers.map(({ quantity }) => quantity)).toEqual([1, 2]);
    expect(bad).toEqual(wrong.map((_line, index) => index + 4));
  });
});

describe('the lines of a list that are exactly alike', () => {
  const [a, b] = [buy(Shark, 100, 70_000), buy(Whip, 1, 2_000_000)];

  it('are counted, each of them', () => {
    expect(alikeIn(listOf([]))).toBe(0);
    expect(alikeIn(listOf([a, b]))).toBe(0);
    expect(alikeIn(listOf([a, b, a]))).toBe(2);
    expect(alikeIn(listOf([a, b, a, b, a]))).toBe(5);
    // However the name is written, and not where anything else is another.
    expect(alikeIn(listOf([a, { ...a, item: 'SHARK' }]))).toBe(2);
    expect(alikeIn(listOf([a, { ...a, gp: 70_001 }, { ...a, quantity: 99 }, { ...a, side: 'sell' }, { ...a, account: 2 }]))).toBe(0);
  });

  // The records say no more of the two orders than the list does, so nothing here can find it. That is why the lines are counted.
  it('hide one that is there twice behind one that was missed', async () => {
    expect(await held([a, a], [a, a])).toEqual({ offers: 2, ...RIGHT });
  });
});

// --- one held against the other -----------------------------------------------------------------

describe('the comparison', () => {
  it('finds nothing where the list has what GearScape recorded', async () => {
    const offers = [buy(Whip, 1, 2_000_000), buy(Whip, 1, 2_000_000), sell(Shark, 100, 4900), buy(Whip, 1, 2_000_000, { account: 2 })];
    expect(await held(offers, offers.toReversed())).toEqual({ offers: 4, ...RIGHT });
    // However the player writes the name.
    expect(await held([buy(Whip, 1, 2_000_000)], [buy('abyssal  WHIP', 1, 2_000_000)])).toEqual({ offers: 1, ...RIGHT });
    // A phone and a word processor write the apostrophe curly.
    for (const written of ['Ahrim\u2019s hood', 'Ahrim\u2018s hood']) expect(await held([buy("Ahrim's hood", 1, 5000)], [buy(written, 1, 5000)])).toEqual({ offers: 1, ...RIGHT });
    expect(await held([], [])).toEqual({ offers: 0, ...RIGHT });
  });

  it('counts one twice and one missed as two', async () => {
    const [a, b] = [buy(Whip, 1, 2_000_000), buy(Shark, 100, 70_000)];
    expect(await held([a, a], [a, b])).toMatchObject({ offers: 2, twice: 1, missed: 1, nobodys: 0, differs: RIGHT.differs });
  });

  it('counts them as two also where the two differ only in gp, or in quantity, or in anything else', async () => {
    const a = buy(Whip, 2, 4_000_000);
    for (const b of [buy(Whip, 2, 4_100_000), buy(Whip, 3, 6_000_000), buy(Whip, 3, 4_000_000), sell(Whip, 2, 4_000_000), buy(Whip, 2, 4_000_000, { account: 2 })]) {
      expect(await held([a, a], [a, b]), JSON.stringify(b)).toMatchObject({ offers: 2, twice: 1, missed: 1, nobodys: 0, differs: RIGHT.differs });
    }
  });

  it('and where the first of them differs from the list itself', async () => {
    // A sale before tax that is there twice, and another sale of as many that is not there.
    const sale = sell(Whip, 1, 2_100_000);
    expect(await held([sale, sale], [sell(Whip, 1, 2_058_000), sell(Whip, 1, 2_156_000)])).toMatchObject({ twice: 1, missed: 1, nobodys: 0, differs: differs({ gp: 1 }), taxOnly: 1 });
    // The same with a gp that is another one for no reason that is known, and with a quantity.
    const bought = buy(Whip, 1, 2_000_000);
    expect(await held([bought, bought], [buy(Whip, 1, 1_990_000), buy(Whip, 1, 1_900_000)])).toMatchObject({ twice: 1, missed: 1, differs: differs({ gp: 1 }) });
    expect(await held([bought, bought], [buy(Whip, 2, 4_000_000), buy(Whip, 3, 6_000_000)])).toMatchObject({ twice: 1, missed: 1, differs: differs({ quantity: 1 }) });
  });

  it('takes two that were both given for two, also where both differ in the same way', async () => {
    const sale = sell(Whip, 1, 2_100_000);
    expect(await held([sale, sale], [sell(Whip, 1, 2_058_000), sell(Whip, 1, 2_058_000)])).toEqual({ offers: 2, ...RIGHT, differs: differs({ gp: 2 }), taxOnly: 2 });
    const bought = buy(Whip, 1, 2_000_000);
    expect(await held([bought, bought], [buy(Whip, 1, 1_990_000), buy(Whip, 1, 1_990_000)])).toEqual({ offers: 2, ...RIGHT, differs: differs({ gp: 2 }) });
  });

  it('puts together first what lies nearest', async () => {
    // Three whose gp is a little off. Taken in the order they come, the first one would have the place of one of the two others.
    const [low, high] = [buy(Whip, 1, 2_000_000), buy(Whip, 1, 2_100_000)];
    const lines = [buy(Whip, 1, 1_990_000), buy(Whip, 1, 1_990_000), buy(Whip, 1, 2_090_000)];
    expect(await held([high, low, low], lines)).toEqual({ offers: 3, ...RIGHT, differs: differs({ gp: 3 }) });
    // The same where the lowest of the records belongs to the highest of the lines.
    const above = [buy(Whip, 1, 2_090_000), buy(Whip, 1, 2_090_000), buy(Whip, 1, 2_200_000)];
    expect(await held([low, high, high], above)).toEqual({ offers: 3, ...RIGHT, differs: differs({ gp: 3 }) });
  });

  it('comes to the same result in whatever order the lines and the records stand', async () => {
    const ordersOf = (list) => (list.length === 0 ? [[]] : list.flatMap((one, index) => ordersOf(list.toSpliced(index, 1)).map((rest) => [one, ...rest])));
    const at = (gp) => buy(Whip, 1, gp);
    const sets = [
      // One of the records lies as near to one line as to the other,
      [[at(2_010_000), at(2_010_000), at(2_030_000)], [at(2_000_000), at(2_020_000), at(2_020_000)]],
      // and here one of the lines to two records.
      [[at(2_010_000), at(2_010_000), at(2_030_000)], [at(2_020_000)]],
      [[at(2_010_000), at(2_030_000), at(2_030_000)], [at(2_020_000)]],
    ];
    for (const [offers, lines] of sets) {
      const results = new Set();
      for (const records of ordersOf(offers.map(recorded))) {
        for (const list of ordersOf(lines)) results.add(JSON.stringify((await compare(checked(readings([[0]]), { records }), listOf(list), ALL_GEAR)).bank));
      }
      expect([...results]).toHaveLength(1);
    }
  });

  it('knows a sale noted before tax by the tax', async () => {
    const taxed = [[sell(Whip, 1, 2_100_000), 2_058_000], [sell(Whip, 10, 21_000_000), 20_580_000],
      // The tax is of each item and rounded down there, and one item is never taxed more than five million.
      [sell(Shark, 10, 990), 980], [sell('Twisted bow', 1, 1_600_000_000), 1_595_000_000]];
    for (const [sale, after] of taxed) {
      expect(await held([sale], [{ ...sale, gp: after }]), String(after)).toEqual({ offers: 1, ...RIGHT, differs: differs({ gp: 1 }), taxOnly: 1 });
    }
    const untaxed = [[sell(Whip, 1, 2_100_000), 2_058_001], [sell(Shark, 10, 990), 971], [buy(Whip, 1, 2_100_000), 2_058_000], [sell(Whip, 1, 2_000_000), 2_040_000]];
    for (const [one, other] of untaxed) {
      expect(await held([one], [{ ...one, gp: other }]), String(other)).toEqual({ offers: 1, ...RIGHT, differs: differs({ gp: 1 }), taxOnly: 0 });
    }
  });

  it('and does not know it where the items went at several prices, as README.md says', async () => {
    // 60 at 749 and 40 at 750 are taxed 14 and 15 each. Their average is under 750, so by it all of them would be taxed 14.
    const sale = sell(Shark, 100, 60 * 749 + 40 * 750);
    const after = { ...sale, gp: 60 * (749 - 14) + 40 * (750 - 15) };
    expect(await held([sale], [after])).toEqual({ offers: 1, ...RIGHT, differs: differs({ gp: 1 }), taxOnly: 0 });
    expect(await held([sale], [{ ...after, account: 2 }])).toEqual({ offers: 1, ...RIGHT, missed: 1, nobodys: 1 });
  });

  it('puts a sale to the line that is the same but for the tax before any other', async () => {
    // The line without a reason lies nearer in gp.
    const result = await held([sell(Whip, 1, 2_100_000)], [sell(Whip, 1, 2_099_999), sell(Whip, 1, 2_058_000)]);
    expect(result).toMatchObject({ missed: 1, differs: differs({ gp: 1 }), taxOnly: 1 });
  });

  it('says what is under the wrong account, short of some, or a sale for a purchase', async () => {
    const bought = buy(Whip, 10, 20_000_000);
    expect(await held([bought], [{ ...bought, account: 2 }])).toEqual({ offers: 1, ...RIGHT, differs: differs({ account: 1 }) });
    // Fewer than there were, and the gp with them.
    expect(await held([buy(Whip, 4, 8_000_000)], [bought])).toEqual({ offers: 1, ...RIGHT, differs: differs({ quantity: 1 }) });
    expect(await held([bought], [{ ...bought, side: 'sell' }])).toEqual({ offers: 1, ...RIGHT, differs: differs({ side: 1 }) });
  });

  it('knows a sale under the wrong account, though the list has the gp after the tax', async () => {
    const [sale, after] = [sell(Whip, 1, 2_100_000), sell(Whip, 1, 2_058_000)];
    // It counts under the account alone: taxOnly is of those with another gp.
    expect(await held([sale], [{ ...after, account: 2 }])).toEqual({ offers: 1, ...RIGHT, differs: differs({ account: 1 }) });
    // The sale of its own account comes first, or one that was missed on the other account would seem to be there.
    expect(await held([sale], [{ ...after, account: 2 }, after])).toEqual({ offers: 2, ...RIGHT, missed: 1, differs: differs({ gp: 1 }), taxOnly: 1 });
    // One on its own account that has another gp for no reason that is known comes after it.
    expect(await held([sale], [sell(Whip, 1, 2_000_000), { ...after, account: 2 }])).toEqual({ offers: 2, ...RIGHT, missed: 1, differs: differs({ account: 1 }) });
    // A gp that is another one than by the tax is a second difference.
    expect(await held([sale], [{ ...after, gp: 2_058_001, account: 2 }])).toEqual({ offers: 1, ...RIGHT, missed: 1, nobodys: 1 });
  });

  it('takes a record for short of some only where it has fewer than the list, for much the same price', async () => {
    const [isShort, isAnother] = [{ offers: 1, ...RIGHT, differs: differs({ quantity: 1 }) }, { offers: 1, ...RIGHT, missed: 1, nobodys: 1 }];
    const cases = [
      // Not all of an offer is bought for the same, and a sale on the list is short of the tax.
      [buy(Shark, 40, 28_000), buy(Shark, 100, 72_000), isShort], [sell(Whip, 4, 8_400_000), sell(Whip, 10, 20_580_000), isShort],
      // More than there were is no offer that was seen in part.
      [buy(Shark, 100, 70_000), buy(Shark, 1, 700), isAnother], [buy(Shark, 100, 70_000), buy(Shark, 99, 69_300), isAnother],
      // A tenth more or less for each, and no further.
      [buy(Shark, 10, 10_000), buy(Shark, 20, 22_000), isShort], [buy(Shark, 10, 10_000), buy(Shark, 20, 22_020), isAnother],
      [buy(Shark, 10, 10_000), buy(Shark, 20, 18_000), isShort], [buy(Shark, 10, 10_000), buy(Shark, 20, 17_980), isAnother],
      // Of what costs next to nothing one gp is more than a tenth.
      [buy('Feather', 10, 20), buy('Feather', 20, 60), isShort], [buy('Feather', 10, 20), buy('Feather', 20, 61), isAnother],
      [buy(Shark, 1, 5), buy(Shark, 100, 70_000), isAnother],
    ];
    for (const [record, line, result] of cases) expect(await held([record], [line]), JSON.stringify([record, line])).toEqual(result);
  });

  it('does not lose a double and a missed one in each other where they differ in quantity', async () => {
    // Some of an offer stands there again beside the whole of it, and a small offer of the same item was missed.
    const [whole, some, small] = [buy(Shark, 100, 70_000), buy(Shark, 40, 28_000), buy(Shark, 5, 3500)];
    expect(await held([some, whole], [whole, small])).toEqual({ offers: 2, ...RIGHT, missed: 1, nobodys: 1 });
  });

  it('looks for the account first, then the gp, the quantity and the side', async () => {
    const bought = buy(Whip, 1, 2_000_000);
    const [account, gp, quantity, side] = [{ ...bought, account: 2 }, buy(Whip, 1, 1_900_000), buy(Whip, 2, 4_000_000), { ...bought, side: 'sell' }];
    expect((await held([bought], [side, quantity, gp, account])).differs).toEqual(differs({ account: 1 }));
    expect((await held([bought], [side, quantity, gp])).differs).toEqual(differs({ gp: 1 }));
    expect((await held([bought], [side, quantity])).differs).toEqual(differs({ quantity: 1 }));
    const sale = sell(Whip, 1, 2_100_000);
    expect(await held([sale], [{ ...sale, gp: 2_058_000 }, { ...sale, account: 2 }])).toMatchObject({ differs: differs({ account: 1 }), taxOnly: 0 });
  });

  it('puts nothing together that differs in more than one of them, or is another item', async () => {
    const bought = buy(Whip, 1, 2_000_000);
    for (const line of [buy(Whip, 1, 1_900_000, { account: 2 }), sell(Whip, 1, 1_900_000), sell(Whip, 1, 2_000_000, { account: 2 }), buy(Whip, 2, 2_000_000, { account: 2 }), buy(Shark, 1, 2_000_000)]) {
      expect(await held([bought], [line]), JSON.stringify(line)).toEqual({ offers: 1, ...RIGHT, missed: 1, nobodys: 1 });
    }
  });

  it('a record nobody made', async () => {
    const bought = buy(Whip, 1, 2_000_000);
    // It is no double of one that is not the exact same.
    const others = [buy(Shark, 1, 2_000_000), buy(Whip, 2, 2_000_000), buy(Whip, 1, 2_000_001), sell(Whip, 1, 2_000_000), { ...bought, account: 2 }];
    for (const other of others) expect(await held([bought, other], [bought]), JSON.stringify(other)).toEqual({ offers: 1, ...RIGHT, nobodys: 1 });
  });

  it('goes by what was done, and not by what was asked for', async () => {
    const part = offer(0, Whip, { price: 2_000_000, total: 10, done: 4, gp: 8_000_000, state: 'cancelled' });
    const records = [{ ...recorded(buy(Whip, 4, 8_000_000)), total: 10 }];
    const result = await compare(checked(readings([[0], [0.1, [part]]]), { records }), listOf([buy(Whip, 4, 8_000_000)]), ALL_GEAR);
    expect([result.notes, result.bank]).toEqual([{ offers: 1, ...RIGHT }, { offers: 1, ...RIGHT }]);
  });

  describe('what the notes saw and Bank did not write down shows', () => {
    const whip = offer(0, Whip, { price: 2_000_000, total: 1, done: 1, gp: 2_000_000 });
    const list = listOf([buy(Whip, 1, 2_000_000)]);

    it('where a reading was refused by mistake', async () => {
      const file = checked(readings([[0], [1, [whip], { ...HOP, taken: 'no' }]]));
      const result = await compare(file, list, ALL_GEAR);
      expect(result).toMatchObject({ refused: 1, waiting: 0 });
      expect([result.notes.missed, result.bank.missed]).toEqual([0, 1]);
      expect(await compare(checked(readings([[0], [1, [whip], { ...HOP, taken: 'waiting' }]])), list, ALL_GEAR)).toMatchObject({ refused: 0, waiting: 1, notes: { missed: 0 } });
    });

    it('where a purchase is missing in the records', async () => {
      const result = await compare(checked(readings([[0], [1, [whip]]])), list, ALL_GEAR);
      expect([result.notes.missed, result.bank.missed, result.refused]).toEqual([0, 1, 0]);
    });

    it('and the other way about, what Bank has and no reading showed', async () => {
      const result = await compare(checked(readings([[0], [1]]), { records: [recorded(buy(Whip, 1, 2_000_000))] }), list, ALL_GEAR);
      expect([result.notes.missed, result.bank.missed]).toEqual([1, 0]);
    });
  });

  it('holds Bank against the gear on the list alone, and the notes against all of it', async () => {
    const lines = [buy(Whip, 1, 2_000_000), buy(Shark, 100, 70_000)];
    const file = { ...seen(lines), records: [recorded(lines[0])] };
    const result = await compare(file, listOf(lines), { isGear: (item) => item === Whip });
    expect(result.notes).toEqual({ offers: 2, ...RIGHT });
    expect(result.bank).toEqual({ offers: 1, ...RIGHT });
  });

  it('takes for gear what Bank has a record of or the player names, where nobody else says what is', async () => {
    const lines = [buy(Whip, 1, 2_000_000), buy('Twisted bow', 1, 1_600_000_000), buy(Shark, 100, 70_000)];
    const file = { ...seen(lines), records: [recorded(lines[0])] };
    expect(await compare(file, listOf(lines))).toMatchObject({ bank: { offers: 1, missed: 0 } });
    const isGear = gearOf(file, ['twisted  bow']);
    expect(lines.map(({ item }) => isGear(item))).toEqual([true, true, false]);
    expect(isGear('ABYSSAL WHIP')).toBe(true);
    expect(await compare(file, listOf(lines), { isGear })).toMatchObject({ bank: { offers: 2, missed: 1 } });
  });

  describe('a record that was called confirmed and is wrong', () => {
    const whip = buy(Whip, 1, 2_000_000);
    const called = async (marks, lines) => (await compare(checked(readings([[0]]), { records: marks.map((mark) => recorded({ ...whip, mark })) }), listOf(lines), ALL_GEAR)).bank;

    it('is one that is there twice', async () => {
      expect(await called(['confirmed', 'confirmed'], [whip])).toMatchObject({ twice: 1, calledConfirmed: { twice: 1, missed: 0 } });
      // Bank asked about one of the two, wherever it stands, or the player put it right.
      for (const marks of [['confirmed', 'twice'], ['twice', 'confirmed'], ['missing', 'confirmed'], ['corrected', 'confirmed'], ['twice', 'twice']]) {
        expect(await called(marks, [whip]), marks.join()).toMatchObject({ twice: 1, calledConfirmed: { twice: 0, missed: 0 } });
      }
      expect(await called(['twice', 'confirmed', 'confirmed'], [whip])).toMatchObject({ twice: 2, calledConfirmed: { twice: 1, missed: 0 } });
    });

    it('or one that stands for another offer as well, which is missed', async () => {
      expect(await called(['confirmed'], [whip, whip])).toMatchObject({ twice: 0, missed: 1, calledConfirmed: { twice: 0, missed: 1 } });
      for (const mark of ['twice', 'missing', 'corrected']) {
        expect(await called([mark], [whip, whip]), mark).toMatchObject({ missed: 1, calledConfirmed: { twice: 0, missed: 0 } });
      }
      // It is the record that is counted, once, however many it stands for, and no more of them than are missed.
      expect(await called(['confirmed'], [whip, whip, whip])).toMatchObject({ missed: 2, calledConfirmed: { missed: 1 } });
      expect(await called(['confirmed', 'confirmed'], [whip, whip, whip])).toMatchObject({ missed: 1, calledConfirmed: { missed: 1 } });
      // Also where the record has the gp before tax, and both sales on the list have it after.
      const sale = checked(readings([[0]]), { records: [recorded(sell(Whip, 1, 2_100_000))] });
      const after = sell(Whip, 1, 2_058_000);
      expect(await compare(sale, listOf([after, after]), ALL_GEAR)).toMatchObject({ bank: { missed: 1, taxOnly: 1, calledConfirmed: { missed: 1 } } });
      // What is missed is another offer: no record stands for it.
      expect(await called(['confirmed'], [whip, buy(Whip, 3, 6_000_000)])).toMatchObject({ missed: 1, calledConfirmed: { missed: 0 } });
    });

    it('and one that nobody made, or that is short of some, is counted as that alone', async () => {
      expect(await called(['confirmed'], [])).toMatchObject({ nobodys: 1, calledConfirmed: { twice: 0, missed: 0 } });
      expect(await called(['confirmed'], [buy(Whip, 2, 4_000_000)])).toMatchObject({ differs: differs({ quantity: 1 }), calledConfirmed: { twice: 0, missed: 0 } });
    });

    // The readings carry no mark. What the rules make of them has the state Bank would give it.
    const whips = (fields = {}) => offer(0, Whip, { price: 2_000_000, total: 10, done: 10, gp: 20_000_000, ...fields });
    const tens = buy(Whip, 10, 20_000_000);
    const notesOf = async (rows, lines) => (await compare(checked(readings(rows)), listOf(lines), ALL_GEAR)).notes;

    it('is found in the notes too, and not where the rules doubt it themselves', async () => {
      // One offer that stands alone, and a login that shows the slots empty twice: the second record of it is asked about.
      expect(await notesOf([[0, [whips()]], [0.3, [], { last: 0.2 }], [0.43, [whips()], { last: 0.38 }]], [tens])).toMatchObject({ twice: 1, calledConfirmed: { twice: 0 } });
      expect(await notesOf([[0, [whips(), whips({ slot: 1 })]]], [tens])).toMatchObject({ twice: 1, calledConfirmed: { twice: 1 } });
      // One that ran when something else took its slot is said to be short of some, perhaps.
      const part = whips({ done: 4, gp: 8_000_000, state: 'running' });
      const four = buy(Whip, 4, 8_000_000);
      expect(await notesOf([[0, [part]]], [four, four])).toMatchObject({ missed: 1, calledConfirmed: { missed: 1 } });
      expect(await notesOf([[0, [part]], [0.5, [offer(0, Shark, { done: 0, gp: 0, state: 'running' })]]], [four, four])).toMatchObject({ missed: 1, calledConfirmed: { missed: 0 } });
    });

    it('and it is that one record which is doubted, and none of another item or account', async () => {
      // The whip comes back to its slot later than the rest, and is there twice. The sharks beside it are in two slots at once.
      const sharks = [offer(1, Shark), offer(2, Shark)];
      const rows = [[0, [whips(), ...sharks]], [0.2, sharks], [0.3, sharks], [0.45, [whips(), ...sharks]]];
      expect(await notesOf(rows, [tens, buy(Shark, 10, 1000)])).toMatchObject({ twice: 2, missed: 0, calledConfirmed: { twice: 1 } });
      // The first account collects its whips, and the second one has some in the same slot a moment later, and more beside them.
      const two = checked([...readings([[0, [whips()]], [0.2], [0.3]]), ...readings([[1, [whips(), whips({ slot: 1 })]]], { account: 2 })]);
      const list = listOf([tens, { ...tens, account: 2 }]);
      expect((await compare(two, list, ALL_GEAR)).notes).toMatchObject({ twice: 1, missed: 0, calledConfirmed: { twice: 1 } });
    });

    it('and one item is never doubted for another that was asked for alike', async () => {
      const rows = [[0, [offer(0, 'Lobster'), offer(1, Shark)]], [0.2, [offer(1, Shark)]], [0.4, [offer(1, Shark)]], [0.6, [offer(0, Shark), offer(1, Shark)]]];
      expect(await notesOf(rows, [buy('Lobster', 10, 1000), buy(Shark, 10, 1000)])).toMatchObject({ twice: 1, missed: 0, calledConfirmed: { twice: 1 } });
    });
  });

  it('plays the other slots beside an item as they were', async () => {
    // Slot 1 holds a running offer of one item, then every slot looks empty, and then there is another item that was asked for
    // alike. So nothing says that the slots only looked empty, and the offer in slot 0 is a new one. With the same item it would be.
    const run = (item) => offer(1, item, { done: 4, gp: 400, state: 'running' });
    const rows = (item) => checked(readings([[0], [0.2, [offer(0, Whip), run(Shark)]], [0.4], [0.6, [offer(0, Whip), run(item)], { last: 0.5 }]]));
    const whips = async (item) => (await compare(rows(item), listOf([buy(Whip, 10, 1000)]), ALL_GEAR)).notes.twice;
    expect([await whips('Lobster'), await whips(Shark)]).toEqual([1, 0]);
  });

  it('counts the readings that were refused or not judged, and says what could not be read and what was left out', async () => {
    const taken = (word) => ({ ...HOP, taken: word });
    const file = checked(readings([[0], [1, [], taken('no')], [2, [], taken('waiting')], [3, [], { ...taken('no'), world: 'other' }], [4, [], HOP]]), { unread: 3, leftOut: 12 });
    expect(await compare(file, { offers: [], bad: [] })).toMatchObject({ refused: 2, waiting: 1, unread: 3, leftOut: 12 });
  });

  it('has these figures, and none that adds what is twice to what is missed', async () => {
    const result = await compare(seen([buy(Whip, 1, 2_000_000)]), listOf([buy(Whip, 1, 2_000_000)]), ALL_GEAR);
    expect(Object.keys(result)).toEqual(['notes', 'bank', 'refused', 'waiting', 'holes', 'unread', 'leftOut']);
    for (const one of [result.notes, result.bank]) expect(Object.keys(one)).toEqual(['offers', 'twice', 'missed', 'nobodys', 'differs', 'taxOnly', 'calledConfirmed']);
  });

  it('changes nothing it is given, and prints nothing', async () => {
    const frozen = (value) => {
      if (value !== null && typeof value === 'object') Object.values(Object.freeze(value)).forEach(frozen);
      return value;
    };
    const said = vi.spyOn(console, 'log');
    const lines = [buy(Whip, 1, 1_900_000), buy(Shark, 100, 70_000)];
    await expect(compare(frozen(seen([buy(Whip, 1, 2_000_000), buy(Whip, 1, 2_000_000)])), frozen(listOf(lines)), ALL_GEAR)).resolves.toMatchObject({ notes: { twice: 1, missed: 1 } });
    expect(said).not.toHaveBeenCalled();
    said.mockRestore();
  });

  it('plays the readings through the rules of another folder where one is given', async () => {
    const src = fileURLToPath(new URL('../../src', import.meta.url));
    const lines = [buy(Whip, 1, 2_000_000), buy(Shark, 100, 70_000)];
    expect(await compare(seen(lines), listOf(lines), { ...ALL_GEAR, src })).toEqual(await compare(seen(lines), listOf(lines), ALL_GEAR));
    await expect(compare(seen(lines), listOf(lines), { ...ALL_GEAR, src: path.join(src, 'nowhere') })).rejects.toThrow();
  });
});

describe('the holes', () => {
  const holes = async (rows) => (await compare(checked(rows), { offers: [], bad: [] })).holes;

  it('are the times GearScape was closed, however short', async () => {
    expect(await holes(readings([[0], [10], [10.3, [], { last: null, opened: true }], [40, [], { last: null, ...HOP, opened: true }]]))).toBe(2);
    // Where it opened on the very file it had seen last there was no time in between.
    expect(await holes(readings([[0], [10], [10, [], { last: null, opened: true }]]))).toBe(0);
    expect(await holes(readings([[0], [0, [], { last: null, opened: true }]]))).toBe(0);
  });

  it('and those in which it was open and nobody was logged in for longer than a look can take', async () => {
    expect(await holes(readings([[0], [30, [], { last: 5, ...HOP }]]))).toBe(1);
    expect(await holes(readings([[1.65], [4.15, [], { last: 1.65, ...HOP }]]))).toBe(0);
    expect(await holes(readings([[1.65], [4.16, [], { last: 1.65, ...HOP }]]))).toBe(1);
  });

  it('and not the time in which nothing changed, whatever the file calls it', async () => {
    const file = checked(readings([[0], [10], [20]]), { closed: [[0, 9.9], [10, 19.9]] });
    expect((await compare(file, { offers: [], bad: [] })).holes).toBe(0);
  });

  it('and not while it looked at another account', async () => {
    const other = readings([[4], [29.95]], { account: 2 });
    const away = readings([[0], [4.5], [30, [], { last: 5, ...HOP }]]);
    expect(await holes([...away, ...other].sort((a, b) => a.m - b.m))).toBe(0);
    expect(await holes([...away, ...other.slice(0, 1)].sort((a, b) => a.m - b.m))).toBe(1);
  });
});

// --- what is printed ----------------------------------------------------------------------------

describe('what it prints', () => {
  const NONE = { offers: 0, ...RIGHT };
  const RESULT = { notes: NONE, bank: NONE, refused: 0, waiting: 0, holes: 0, unread: 0, leftOut: 0 };
  const linesOf = (over = {}, given = {}) => report({ ...RESULT, ...over }, { version: VERSION, bad: [], ...given }).split('\n');
  const LAST = 'This stands beside the simulated figures and is not added to them.';
  // Every figure another one, so that none can stand in the place of another.
  const FULL = {
    notes: { offers: 41, twice: 42, missed: 43, nobodys: 44, differs: { quantity: 45, gp: 46, side: 47, account: 48 }, taxOnly: 49, calledConfirmed: { twice: 50, missed: 51 } },
    bank: { offers: 61, twice: 62, missed: 63, nobodys: 64, differs: { quantity: 65, gp: 66, side: 67, account: 68 }, taxOnly: 69, calledConfirmed: { twice: 70, missed: 71 } },
    refused: 81, waiting: 82, holes: 83, unread: 84, leftOut: 85,
  };

  it('says real client first, and the version', () => {
    expect(linesOf()[0]).toMatch(/^Real client, version 2\.4\.2-beta\.16\b/);
  });

  it('says real client on every line with a figure, and never simulated courses as its own', () => {
    const lines = linesOf(FULL, { bad: [3, 7] });
    expect(lines.at(-1)).toBe(LAST);
    for (const line of lines) {
      if (/\d/.test(line)) expect(line).toMatch(/^Real client\b/);
      if (line !== LAST) expect(line).not.toMatch(/simulat|course/i);
    }
  });

  it('says each figure in its place, what is twice and what is missed on lines of their own', () => {
    const lines = linesOf(FULL);
    const only = (pattern) => {
      const found = lines.filter((line) => pattern.test(line));
      expect(found, String(pattern)).toHaveLength(1);
      return found[0].match(/\d+/g).map(Number);
    };
    for (const [name, base] of [['the notes', 40], ['Bank', 60]]) {
      const of = (words) => only(new RegExp(`^Real client, ${name}, ${words}`));
      expect(of('offers on the list')).toEqual([base + 1]);
      expect(of('counted twice')).toEqual([base + 2]);
      expect(of('missed')).toEqual([base + 3]);
      expect(of('recorded and not on the list')).toEqual([base + 4]);
      expect(of('another quantity')).toEqual([base + 5]);
      expect(of('another gp')).toEqual([base + 6, base + 9]);
      expect(of('a purchase for a sale')).toEqual([base + 7]);
      expect(of('under the wrong account')).toEqual([base + 8]);
      expect(of('called confirmed and counted twice')).toEqual([base + 10]);
      expect(of('called confirmed and standing for one that was missed')).toEqual([base + 11]);
    }
    expect(only(/not taken for the account's own save/)).toEqual([81]);
    expect(only(/nobody could judge/)).toEqual([82]);
    expect(only(/saw nothing/)).toEqual([83]);
    expect(only(/could not be read/)).toEqual([84]);
    expect(only(/removed or hid/)).toEqual([85]);
    // No sum of two of them, nor a difference.
    expect(lines.join('\n')).not.toMatch(/total|in all|together/i);
  });

  it('says how many of the refused readings were rightly so, on a line of its own', () => {
    // A League is refused as it should be. The rest is what the test looks for.
    const lines = linesOf({ refused: 7 }, { otherSave: 5 });
    const at = lines.indexOf("Real client, readings not taken for the account's own save: 7");
    expect(at).toBeGreaterThan(0);
    expect(lines[at + 1]).toBe('Real client, of these on a world of another save, as a League is: 5');
    expect(linesOf({ refused: 7 }, { otherSave: 0 })).toContain('Real client, of these on a world of another save, as a League is: 0');
  });

  it('says that lines are exactly alike and what that hides, and nothing of it where none are', () => {
    const alike = /exactly alike/;
    const said = linesOf({}, { alike: 4 }).filter((line) => alike.test(line));
    expect(said).toEqual(['Real client: 4 lines of your list have another one that is exactly alike. Where one of two such offers is there twice and the other was missed, no figure here shows it.']);
    expect(linesOf({}, { alike: 0 }).join('\n')).not.toMatch(alike);
  });

  it('says that lines could not be read, and nothing of it where all could', () => {
    expect(linesOf({ unread: 3 })).toContain('Real client: 3 lines of the notes could not be read, so some offers may be missing here for that reason.');
    expect(linesOf({ unread: 1 })).toContain('Real client: 1 line of the notes could not be read, so some offers may be missing here for that reason.');
    expect(linesOf().join('\n')).not.toMatch(/could not be read|removed or hid/);
  });

  it('says that a missed one may lie in a hole where there are both', () => {
    const cannot = /cannot be told/;
    const missed = { ...NONE, missed: 1 };
    expect(linesOf({ holes: 1, notes: missed }).join('\n')).toMatch(cannot);
    expect(linesOf({ holes: 1, bank: missed }).join('\n')).toMatch(cannot);
    expect(linesOf({ holes: 1 }).join('\n')).not.toMatch(cannot);
    expect(linesOf({ notes: missed, bank: missed }).join('\n')).not.toMatch(cannot);
  });

  it('says how gear is known where some of the list was not held against Bank', () => {
    const named = /--gear/;
    expect(linesOf({ notes: { ...NONE, offers: 2 }, bank: { ...NONE, offers: 1 } }).join('\n')).toMatch(named);
    expect(linesOf({ notes: { ...NONE, offers: 2 }, bank: { ...NONE, offers: 2 } }).join('\n')).not.toMatch(named);
  });

  it('names a line that is wrong by its number', () => {
    const lines = linesOf({}, { bad: [3, 12] }).filter((line) => /your list/.test(line));
    expect(lines).toHaveLength(2);
    expect(lines.map((line) => line.match(/line (\d+)/)[1])).toEqual(['3', '12']);
    expect(linesOf().join('\n')).not.toMatch(/your list/);
  });
});

// --- run by itself ------------------------------------------------------------------------------

describe('the script', () => {
  const script = fileURLToPath(new URL('../../scripts/ge-check/compare.mjs', import.meta.url));
  let dir;
  beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'gearscape-ge-compare-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const put = (name, text) => {
    writeFileSync(path.join(dir, name), text);
    return path.join(dir, name);
  };
  const run = (...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, ['--no-warnings', script, ...args], { encoding: 'utf8' });
    return { status, stdout: stdout.replaceAll('\r\n', '\n'), stderr: stderr.replaceAll('\r\n', '\n') };
  };
  const EVENING = [buy(Whip, 1, 2_011_223), sell(Shark, 137, 95_763), buy('Twisted bow', 1, 1_604_005_007)];
  const LIST = 'buy;Abyssal whip;1;2011223\nsell;Shark;137;95763\nbuy;Twisted bow;eleventy;1604005007\nbuy;Twisted bow;1;1604005007\n';

  it('prints counts and kinds, no item and no sum', async () => {
    const file = { ...seen(EVENING), records: [recorded(EVENING[0]), recorded(EVENING[0])] };
    const [check, list] = [put('check.json', JSON.stringify(file)), put('list.txt', LIST)];
    const { status, stdout, stderr } = run(check, list, '--gear', 'twisted bow');
    expect([status, stderr]).toEqual([0, '']);
    const result = await compare(file, readList(LIST), { isGear: gearOf(file, ['Twisted bow']) });
    expect(result.bank).toMatchObject({ offers: 2, twice: 1, missed: 1 });
    expect(stdout).toBe(`${report(result, { version: VERSION, bad: [3] })}\n`);
    for (const said of ['whip', 'shark', 'bow', '2011223', '2,011,223', '95763', '95,763', '1604005007', '137', 'eleventy', dir]) expect(stdout.toLowerCase(), said).not.toContain(said);
  }, LONG);

  it('plays the rules of another folder', () => {
    const [check, list] = [put('check.json', JSON.stringify(seen(EVENING))), put('list.txt', LIST)];
    const src = fileURLToPath(new URL('../../src', import.meta.url));
    const [own, other] = [run(check, list), run(check, list, '--src', src)];
    const figures = ({ stdout }) => stdout.split('\n').filter((line) => /\d/.test(line));
    expect(figures(own).length).toBeGreaterThan(20);
    expect(figures(other)).toEqual(figures(own));
    expect([own.stdout.includes('the rules of this checkout'), other.stdout.includes('the rules of this checkout')]).toEqual([true, false]);
  }, LONG);

  // A folder with the three files the rules are taken from.
  function rules(name, { watch, book, use }) {
    for (const [file, code] of [['main/portfolio/watch.js', watch], ['shared/portfolio/book.js', book], ['shared/portfolio/use.js', use]]) {
      mkdirSync(path.dirname(path.join(dir, name, file)), { recursive: true });
      writeFileSync(path.join(dir, name, file), `${code}\n`);
    }
    return path.join(dir, name);
  }

  // Rules that never write anything down.
  const BLIND = {
    watch: 'export const createGearWatch = () => ({ seen: async () => {} });',
    book: 'export const emptyBook = () => ({ offers: [] });\nexport const setCounted = () => {};',
    use: 'export const emptyUse = () => ({});',
  };

  it('and it is those rules that make the records of the notes', () => {
    // All three offers are missed. What Bank wrote down is as it was.
    const src = rules('blind', BLIND);
    const [check, list] = [put('check.json', JSON.stringify(seen(EVENING))), put('list.txt', LIST)];
    const { stdout } = run(check, list, '--src', src);
    expect(stdout).toContain('Real client, the notes, missed: 3\n');
    expect(stdout).toContain('Real client, Bank, missed: 0\n');
    expect(run(check, list).stdout).toContain('Real client, the notes, missed: 0\n');
  }, LONG);

  it('refuses a folder without the rules of GearScape in one plain sentence, and does not say which it was', () => {
    const [check, list] = [put('check.json', JSON.stringify(seen(EVENING))), put('list.txt', LIST)];
    // One that is not there, one that has none of the files, one whose files are something else, and one that cannot take a look.
    const other = rules('other', { watch: 'export {};', book: 'export {};', use: 'export {};' });
    const broken = rules('broken', { ...BLIND, watch: 'export const createGearWatch = () => ({ seen: async () => { throw new Error(import.meta.url); } });' });
    for (const src of [path.join(dir, 'nowhere'), dir, other, broken]) {
      expect(run(check, list, '--src', src), path.basename(src)).toEqual({ status: 1, stdout: '', stderr: 'The folder given with --src has no rules of GearScape in it.\n' });
    }
  }, LONG);

  it('refuses what is no check file, in one plain sentence', () => {
    const list = put('list.txt', LIST);
    const file = seen(EVENING);
    const wrong = [{ ...file, kind: 'other' }, { ...file, v: 2 }, { ...file, readings: null }, { ...file, records: undefined }, null, [], 5].map((value) => JSON.stringify(value));
    for (const text of [...wrong, LIST, '']) {
      const { status, stdout, stderr } = run(put('check.json', text), list);
      expect([status, stdout], text.slice(0, 40)).toEqual([1, '']);
      expect(stderr.trim().split('\n')).toHaveLength(1);
      expect(stderr).toMatch(/^[A-Z][^{}]*check file[^{}]*\.\n$/);
      expect(stderr).not.toMatch(/Error|\bat \b|\.mjs/);
      expect(stderr).not.toContain(dir);
    }
  }, LONG);

  it('refuses a check file that is damaged inside, in one plain sentence as well', () => {
    const file = seen(EVENING);
    const [reading, record] = [file.readings[1], file.records[0]];
    const [slot] = reading.offers;
    const withReading = (over) => ({ ...file, readings: [file.readings[0], { ...reading, ...over }] });
    const withRecord = (over) => ({ ...file, records: [record, { ...record, ...over }] });
    const damaged = [
      { ...file, readings: null }, { ...file, records: {} }, { ...file, readings: [null] }, { ...file, readings: [5] }, { ...file, records: [null] },
      withReading({ offers: undefined }), withReading({ offers: [null] }), withReading({ offers: [slot, { ...slot, item: undefined }] }), withReading({ offers: [{ ...slot, item: 4151 }] }),
      withReading({ m: undefined }), withReading({ m: '1' }), withReading({ m: -0.01 }), withReading({ m: 7 * 24 * 60 + 0.01 }), withReading({ last: undefined }), withReading({ last: 'x' }), withReading({ last: 1e9 }),
      withRecord({ item: null }), withRecord({ item: undefined }),
      { ...file, version: undefined }, { ...file, version: 2 }, { ...file, version: '' }, { ...file, unread: undefined }, { ...file, unread: -1 }, { ...file, unread: '3' }, { ...file, leftOut: null }, { ...file, leftOut: 0.5 },
    ].map((value) => JSON.stringify(value));
    for (const text of damaged) expect(() => readCheckFile(text), text.slice(0, 400)).toThrow('This check file is damaged. Save it once more in Settings and give that.');
    // What the file may hold is taken: a slot without an item, the first look of a run, and the last minute of seven days.
    for (const whole of [withReading({ offers: [{ ...slot, item: null }] }), withReading({ last: null }), withReading({ m: 7 * 24 * 60 }), { ...file, unread: 3, leftOut: 12 }]) {
      expect(readCheckFile(JSON.stringify(whole))).toEqual(whole);
    }
    const { status, stdout, stderr } = run(put('check.json', damaged[5]), put('list.txt', LIST));
    expect([status, stdout, stderr]).toEqual([1, '', 'This check file is damaged. Save it once more in Settings and give that.\n']);
  }, LONG);

  it('says what it finds in the two files beside the figures', () => {
    // Two readings were refused, one of them a League, and two lines of the list are the same.
    const file = checked(readings([[0], [1, [], { ...HOP, taken: 'no' }], [2, [], { ...HOP, taken: 'no', world: 'other' }], [3, [], { ...HOP, world: 'other' }], [4, [], { ...HOP, taken: 'waiting', world: 'other' }]]));
    const { stdout } = run(put('check.json', JSON.stringify(file)), put('list.txt', 'buy;Shark;1;700\nbuy;Shark;1;700\nbuy;Shark;2;1400\n'));
    expect(stdout).toContain("own save: 2\nReal client, of these on a world of another save, as a League is: 1\n");
    expect(stdout).toContain('Real client: 2 lines of your list have another one that is exactly alike.');
  }, LONG);

  it('tells a check file of another version from what is none', () => {
    expect(() => readCheckFile(JSON.stringify({ ...seen([]), v: 2 }))).toThrow(/another version/);
    expect(() => readCheckFile(JSON.stringify({ ...seen([]), kind: 'other' }))).toThrow(/no check file/);
    expect(readCheckFile(JSON.stringify(seen(EVENING)))).toEqual(seen(EVENING));
  });

  it('says how it is started where a file is missing or an argument is unknown', () => {
    const [check, list] = [put('check.json', JSON.stringify(seen(EVENING))), put('list.txt', LIST)];
    for (const args of [[], [check], [check, list, 'more'], [check, list, '--seed', '1'], [check, list, '--gear'], [check, list, '--src'], [check, path.join(dir, 'none.txt')], [path.join(dir, 'none.json'), list]]) {
      const { status, stdout, stderr } = run(...args);
      expect([status, stdout], args.length).toEqual([1, '']);
      expect(stderr.trim().split('\n')).toHaveLength(1);
      expect(stderr).not.toMatch(/Error|\bat \b/);
      expect(stderr, args.join(' ')).toMatch(args.some((arg) => arg.includes('none.')) ? /^The (check file|list) could not be opened \(ENOENT\)\.\n$/ : /^Give the check file and your list: /);
      // Where a file lies can name the player.
      for (const said of [dir, path.basename(dir), 'none', 'check.json', 'list.txt']) expect(stderr).not.toContain(said);
    }
  }, LONG);
});
