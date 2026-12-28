import { describe, expect, it } from 'vitest';
import { CHECK_MARKS, CHECK_SPAN_MS, checkFile } from '../../../src/shared/exchange/checkFile.js';
import { lastLook, note, readNotes } from '../../../src/shared/exchange/notes.js';
import { STATES } from '../../../src/shared/portfolio/states.js';

const MINUTE = 60_000;
// Made up: an evening of six hours.
const FROM = Date.UTC(2026, 11, 20, 18);
const TO = FROM + 6 * 60 * MINUTE;
const MAIN = '4821973650127784531';
const NAMED = 'rsn:test main';
const [SHARK, WHIP, BOW] = [385, 4151, 20997];
const NAMES = new Map([[SHARK, 'Shark'], [WHIP, 'Abyssal whip']]);
const KINDS = { 302: 'ordinary', 634: 'hardcore', 345: 'other' };

const options = (over = {}) => ({
  from: FROM, to: TO, nameOf: (itemId) => NAMES.get(itemId) ?? null, worldAt: (world) => KINDS[world] ?? null, isShown: () => true,
  version: '2.4.2-beta.16', ...over,
});
const at = (minutes) => FROM + minutes * MINUTE;
const shark = (slot = 0, fields = {}) => ({ slot, side: 'buy', itemId: SHARK, listed: 700, total: 100, done: 40, spent: 28_000, state: 'running', ...fields });
// The sights of one run on one world, as readNotes() gives them: the first begins the run and the stay, each later one goes on
// from the one before. looks: [minutes, offers] or [minutes, offers, fields].
const run = (looks, fields = {}) => looks.map(([minutes, offers = [], own = {}], index) => ({
  at: at(minutes), last: index === 0 ? null : at(looks[index - 1][0]), from: at(looks[0][0]), app: '2.4.2-beta.16', id: MAIN, world: 302,
  outside: true, xp: 91_000_000, own: true, by: 'guess', offers, ...fields, ...own,
}));
const made = (sights, over = {}, given = {}) => checkFile({ accounts: [{ id: MAIN, sights }], unread: 0, books: new Map(), ...given }, options(over));
// An offer of Bank's book with its state.
const record = (id, minutes, fields = {}) => ({
  id, slot: 0, side: 'buy', itemId: WHIP, listed: 2_000_000, total: 1, done: 1, spent: 2_000_000, tax: 0, state: 'finished',
  at: at(minutes), lastAt: at(minutes), begun: true, inSlot: false, closedAt: at(minutes + 1), counted: 'auto', mark: 'confirmed', ...fields,
});

describe('checkFile', () => {
  it('says what stood in the slots at each look, in minutes from the start', () => {
    const file = made(run([[0, [shark()]], [12.4, [shark(0, { done: 100, spent: 70_000, state: 'finished' })]], [14, []]]));
    expect(file).toEqual({
      kind: 'gearscape-check', v: 1, version: '2.4.2-beta.16', unread: 0, leftOut: 0, closed: [],
      readings: [
        { account: 1, m: 0, last: null, login: true, opened: true, world: 'ordinary', taken: 'yes',
          offers: [{ slot: 0, side: 'buy', item: 'Shark', price: 700, total: 100, done: 40, gp: 28_000, state: 'running' }] },
        { account: 1, m: 12.4, last: 0, login: false, opened: false, world: 'ordinary', taken: 'yes',
          offers: [{ slot: 0, side: 'buy', item: 'Shark', price: 700, total: 100, done: 100, gp: 70_000, state: 'finished' }] },
        { account: 1, m: 14, last: 12.4, login: false, opened: false, world: 'ordinary', taken: 'yes', offers: [] },
      ],
      records: [],
    });
  });

  it('holds no name, number, experience, world number, date or folder', () => {
    const sights = run([[-30, [shark()]], [5, [shark(), shark(1, { itemId: WHIP, listed: 2_000_000, total: 1, done: 1, spent: 2_000_000 })]], [47, []]]);
    const named = run([[61, [shark()]], [75, []]], { id: NAMED });
    const books = new Map([[MAIN, [record('f3a9-11', 5)]], [NAMED, [record('f3a9-12', 61, { itemId: BOW })]]]);
    const file = checkFile({
      accounts: [{ id: MAIN, sights, folder: 'C:/made/up', rsn: 'Test Main' }, { id: NAMED, sights: named, folder: 'C:/made/up' }], unread: 0, books,
    }, options());
    const text = JSON.stringify(file);
    expect(file.readings).toHaveLength(5);
    expect(file.records).toHaveLength(2);
    for (const secret of [MAIN, NAMED, 'rsn:', 'test main', 'Test Main', '91000000', '302', 'C:/made/up', 'made', '2026', 'f3a9']) {
      expect(text, secret).not.toContain(secret);
    }
    const times = [FROM, TO, ...[...sights, ...named].flatMap((sight) => [sight.at, sight.from]), ...[...books.values()].flat().flatMap((offer) => [offer.at, offer.closedAt])];
    for (const time of times) {
      expect(text).not.toContain(String(time));
      expect(text).not.toContain(String(time / 1000));
    }
  });

  it('has exactly these fields', () => {
    const file = made(run([[1, [shark()]]]), {}, { books: new Map([[MAIN, [record('a', 1)]]]) });
    expect(Object.keys(file)).toEqual(['kind', 'v', 'version', 'unread', 'leftOut', 'closed', 'readings', 'records']);
    expect(Object.keys(file.readings[0])).toEqual(['account', 'm', 'last', 'login', 'opened', 'world', 'taken', 'offers']);
    expect(Object.keys(file.readings[0].offers[0])).toEqual(['slot', 'side', 'item', 'price', 'total', 'done', 'gp', 'state']);
    expect(Object.keys(file.records[0])).toEqual(['account', 'm', 'last', 'side', 'item', 'price', 'total', 'done', 'gp', 'mark']);
  });

  it('an ordinary and a Hardcore world, one of another save, and one nobody listed', () => {
    const worlds = (world) => made(run([[1]], { world })).readings[0].world;
    expect([302, 634, 345, 999, null].map(worlds)).toEqual(['ordinary', 'hardcore', 'other', null, null]);
    // The list is asked with the time of the look: a world can be of another kind later.
    const asked = [];
    made([...run([[1], [9]], { world: 634 }), ...run([[20]], { world: null })], { worldAt: (world, time) => asked.push([world, time]) && 'hardcore' });
    // And not about a look that had no world.
    expect(asked).toEqual([[634, at(1)], [634, at(9)]]);
    expect(() => made(run([[1]]), { worldAt: () => 'members' })).toThrow(TypeError);
  });

  it('two accounts are 1 and 2, in the order they are first seen', () => {
    const accounts = [{ id: NAMED, sights: run([[20], [25]], { id: NAMED }) }, { id: MAIN, sights: run([[10], [30]]) }];
    const file = checkFile({ accounts, unread: 0, books: new Map([[NAMED, [record('a', 21)]], [MAIN, [record('b', 22)]]]) }, options());
    expect(file.readings.map(({ account, m }) => [account, m])).toEqual([[1, 10], [2, 20], [2, 25], [1, 30]]);
    expect(file.records.map(({ account, m }) => [account, m])).toEqual([[2, 21], [1, 22]]);
  });

  it('says when GearScape was closed', () => {
    const file = made([...run([[10], [20]]), ...run([[60], [70]]), ...run([[300.5]])]);
    expect(file.closed).toEqual([[20, 60], [70, 300.5]]);
    expect(file.readings.map(({ m, last, opened }) => [m, last, opened])).toEqual([[10, null, true], [20, 10, false], [60, null, true], [70, 60, false], [300.5, null, true]]);
    // While it looked at one account it was not closed, whatever began for another.
    const both = checkFile({
      accounts: [{ id: MAIN, sights: run([[10], [100]]) }, { id: NAMED, sights: [...run([[40], [50]], { id: NAMED }), ...run([[60]], { id: NAMED })] }], unread: 0, books: new Map(),
    }, options());
    expect(both.closed).toEqual([]);
  });

  // Most looks change nothing and are not written down, so the look before one that is was mostly not.
  it('does not call GearScape closed between two looks that were written down', () => {
    const lines = [];
    const watch = (start, end) => {
      let held = null;
      const keep = (made) => {
        held = made.held;
        lines.push(...[made.line].flat().filter((line) => line !== null));
      };
      for (let minutes = start; minutes <= end; minutes += 1 / 12) {
        keep(note(held, { at: at(minutes), app: '2.4.2-beta.16', id: MAIN, world: 302, outside: true, xp: 91_000_000, offers: [shark(0, { done: minutes < start + 7 ? 40 : 60 })] }));
      }
      keep(lastLook(held));
    };
    watch(0, 60);
    watch(90, 125);
    const { sights, broken } = readNotes(lines.map((line) => JSON.stringify(line)).join('\n'));
    expect(broken).toBe(0);
    const { closed } = made(sights);
    expect(closed).toHaveLength(1);
    expect(closed[0][0]).toBeCloseTo(60, 0);
    expect(closed[0][1]).toBe(90);
  });

  it('says where a stay began: a login or another world', () => {
    const sights = [...run([[10], [12]]), ...run([[13], [15]], { world: 634 })].map((sight, index) => ({ ...sight, last: index === 0 ? null : at([10, 12, 13, 15][index - 1]) }));
    expect(made(sights).readings.map(({ m, login, opened, world }) => [m, login, opened, world])).toEqual([
      [10, true, true, 'ordinary'], [12, false, false, 'ordinary'], [13, true, false, 'hardcore'], [15, false, false, 'hardcore'],
    ]);
  });

  it('what stood there at the start is the first reading', () => {
    // GearScape was looking before the first time and went on: what it last saw before stands at minute 0.
    const file = made(run([[-90, []], [-30, [shark()]], [5, [shark(0, { done: 60, spent: 42_000 })]]]));
    expect(file.readings.map(({ m, last, login, opened, offers }) => [m, last, login, opened, offers.map(({ done }) => done)])).toEqual([
      [0, null, false, true, [40]], [5, 0, false, false, [60]],
    ]);
    expect(file.closed).toEqual([]);
    // It began no stay then, also where the look it comes from did. The list of worlds is asked about the first time.
    const asked = [];
    const carried = made(run([[-30, [shark()]], [5, []]]), { worldAt: (world, time) => asked.push(time) && 'ordinary' });
    expect(carried.readings.map(({ m, login, opened }) => [m, login, opened])).toEqual([[0, false, true], [5, false, false]]);
    expect(asked).toEqual([at(0), at(5)]);
    // One look exactly at the first time is that reading itself.
    expect(made(run([[-30, [shark()]], [0, []], [5, []]])).readings.map(({ m, last, opened, offers }) => [m, last, opened, offers.length])).toEqual([[0, null, true, 0], [5, 0, false, 0]]);
  });

  it('nothing is carried in from a run that had ended before the first time', () => {
    const file = made([...run([[-30, [shark()]]]), ...run([[5, []], [8, []]])]);
    expect(file.readings.map(({ m, last, opened, offers }) => [m, last, opened, offers.length])).toEqual([[5, null, true, 0], [8, 5, false, 0]]);
    expect(file.closed).toEqual([]);
  });

  it('takes the looks from the first time to the second, both included', () => {
    const file = made(run([[0], [360], [360.01]]));
    expect(file.readings.map(({ m }) => m)).toEqual([0, 360]);
  });

  it('a reading of another save says so, and one nobody could judge', () => {
    const taken = (own) => made(run([[1]], { own, by: own === null ? null : 'hiscores' })).readings[0].taken;
    expect([true, false, null].map(taken)).toEqual(['yes', 'no', 'waiting']);
    // Only what is said outright counts.
    expect(made(run([[1]], { own: 1 })).readings[0].taken).toBe('waiting');
  });

  it('a time is minutes with two decimals', () => {
    const file = made(run([[1.25], [2]]).map((sight, index) => (index === 1 ? { ...sight, at: FROM + 61_234 + MINUTE } : sight)));
    expect(file.readings.map(({ m, last }) => [m, last])).toEqual([[1.25, null], [2.02, 1.25]]);
  });

  it('nothing seen in that time is no file', () => {
    expect(checkFile({ accounts: [], unread: 0, books: new Map() }, options())).toBeNull();
    expect(made([])).toBeNull();
    expect(made(run([[-30, [shark()]], [-20, []]]))).toBeNull();
    expect(made(run([[361, [shark()]]]))).toBeNull();
    // Looking before and after, and not once in between: nothing was seen in that time.
    expect(made(run([[-30, [shark()]], [400, []]]))).toBeNull();
    // Records alone are no reading.
    expect(made([], {}, { books: new Map([[MAIN, [record('a', 5)]]]) })).toBeNull();
  });

  it('an account that was removed or hidden is not in it, and the number of its readings is', () => {
    const accounts = [{ id: NAMED, sights: run([[-5], [20, [shark()]], [25], [400]], { id: NAMED }) }, { id: MAIN, sights: run([[100], [130]]) }];
    const books = new Map([[NAMED, [record('a', 21)]], [MAIN, [record('b', 101)]]]);
    const file = checkFile({ accounts, unread: 0, books }, options({ isShown: (id) => id === MAIN }));
    expect(file.leftOut).toBe(2);
    expect(file.readings.map(({ account, m }) => [account, m])).toEqual([[1, 100], [1, 130]]);
    expect(file.records.map(({ account, m }) => [account, m])).toEqual([[1, 101]]);
    expect(file.closed).toEqual([]);
    // Only readings of such accounts: no file.
    expect(checkFile({ accounts, unread: 0, books }, options({ isShown: () => false }))).toBeNull();
    // Shown is what is said outright to be.
    expect(checkFile({ accounts, unread: 0, books }, options({ isShown: () => undefined }))).toBeNull();
  });

  it('says how many lines of the notes could not be read', () => {
    expect(made(run([[1]]), {}, { unread: 3 }).unread).toBe(3);
  });

  it('names an item, and says its number where nobody knows the name', () => {
    const file = made(run([[1, [shark(), shark(1, { itemId: BOW }), { slot: 2, side: null, itemId: null, listed: null, total: null, done: null, spent: null, state: null }]]]));
    expect(file.readings[0].offers.map(({ item }) => item)).toEqual(['Shark', 'item 20997', null]);
    expect(file.readings[0].offers[2]).toEqual({ slot: 2, side: null, item: null, price: null, total: null, done: null, gp: null, state: null });
  });

  describe('the records of Bank', () => {
    const withBook = (offers, sights = run([[0], [360]])) => made(sights, {}, { books: new Map([[MAIN, offers]]) }).records;

    it('gives what Bank wrote down, with how sure it is', () => {
      const offers = [record('a', 5), record('b', 12.4, { side: 'sell', itemId: BOW, listed: 9, total: 7, done: 3, spent: 27, state: 'cancelled', lastAt: at(20), closedAt: at(21), mark: 'twice' })];
      expect(withBook(offers)).toEqual([
        { account: 1, m: 5, last: 5, side: 'buy', item: 'Abyssal whip', price: 2_000_000, total: 1, done: 1, gp: 2_000_000, mark: 'confirmed' },
        { account: 1, m: 12.4, last: 20, side: 'sell', item: 'item 20997', price: 9, total: 7, done: 3, gp: 27, mark: 'twice' },
      ]);
    });

    it('takes those that stood in a slot at some time between the two, as far as GearScape saw', () => {
      const ids = (offers) => withBook(offers.map((offer) => ({ ...offer, itemId: WHIP }))).length;
      // Gone before, and first seen after.
      expect(ids([record('a', -20, { closedAt: at(-1) })])).toBe(0);
      expect(ids([record('a', 361)])).toBe(0);
      // Left exactly at the first time, or first seen exactly at the second.
      expect(ids([record('a', -20, { closedAt: at(0) })])).toBe(1);
      expect(ids([record('a', 360)])).toBe(1);
      // Still in its slot: it stands there now, so it stood there then.
      expect(ids([record('a', -500, { inSlot: true, closedAt: null, state: 'running' })])).toBe(1);
      // Its end was not seen: it counts until it was last seen.
      expect(ids([record('a', -500, { state: 'running', closedAt: null, lastAt: at(-1) })])).toBe(0);
      expect(ids([record('a', -500, { state: 'running', closedAt: null, lastAt: at(0) })])).toBe(1);
    });

    it('keeps its times inside the two', () => {
      const [early, late] = withBook([record('a', -20, { lastAt: at(-10), closedAt: at(3) }), record('b', 350, { lastAt: at(400), inSlot: true, closedAt: null })]);
      expect([early.m, early.last, late.m, late.last]).toEqual([0, 0, 350, 360]);
    });

    it('stand in the order they were first seen, and those of one moment by their slot', () => {
      const offers = [record('c', 9, { slot: 3 }), record('b', 9, { slot: 1 }), record('a', 2)];
      expect(withBook(offers).map(({ m }) => m)).toEqual([2, 9, 9]);
      expect(withBook(offers.map((offer, index) => ({ ...offer, total: index + 1 }))).map(({ total }) => total)).toEqual([3, 2, 1]);
      // Of two accounts at one moment, the one that was seen first.
      const accounts = [{ id: MAIN, sights: run([[1]]) }, { id: NAMED, sights: run([[2]], { id: NAMED }) }];
      const books = new Map([[MAIN, [record('a', 9, { slot: 3 })]], [NAMED, [record('b', 9, { slot: 1 })]]]);
      expect(checkFile({ accounts, unread: 0, books }, options()).records.map(({ account }) => account)).toEqual([1, 2]);
    });

    it('refuses a record without one of the four states', () => {
      expect(() => withBook([record('a', 5, { mark: undefined })])).toThrow(TypeError);
      expect(() => withBook([record('a', 5, { mark: 'sure' })])).toThrow(TypeError);
      for (const mark of STATES) expect(withBook([record('a', 5, { mark })])[0].mark).toBe(mark);
      // The states are written out in the file's own module, which may not read from Bank. They are the same four.
      expect(CHECK_MARKS).toEqual(STATES);
      expect(Object.isFrozen(CHECK_MARKS)).toBe(true);
    });
  });

  it('refuses times that are no span of at most seven days', () => {
    const sights = run([[1]]);
    expect(CHECK_SPAN_MS).toBe(7 * 24 * 60 * MINUTE);
    expect(made(sights, { to: FROM + CHECK_SPAN_MS })).not.toBeNull();
    for (const over of [{ to: FROM }, { to: FROM - 1 }, { to: FROM + CHECK_SPAN_MS + 1 }, { from: 'now' }, { to: null }, { from: FROM + 0.5 }, { from: undefined }, { to: TO + 0.5 }, { to: 'later' }]) {
      expect(() => made(sights, over), JSON.stringify(over)).toThrow(TypeError);
    }
  });

  it('refuses what it cannot work with', () => {
    const sights = run([[1]]);
    for (const over of [{ nameOf: null }, { worldAt: undefined }, { isShown: 'all' }, { version: 16 }, { version: '' }]) {
      expect(() => made(sights, over), JSON.stringify(over)).toThrow(TypeError);
    }
    expect(() => checkFile({ accounts: null, unread: 0, books: new Map() }, options())).toThrow(TypeError);
    expect(() => checkFile({ accounts: [{ id: MAIN, sights }], unread: -1, books: new Map() }, options())).toThrow(TypeError);
    expect(() => checkFile({ accounts: [{ id: MAIN, sights }], unread: 0, books: {} }, options())).toThrow(/the books by account/);
    expect(() => checkFile({ accounts: [{ id: MAIN }], unread: 0, books: new Map() }, options())).toThrow(TypeError);
  });

  it('changes nothing it is given', () => {
    const sights = Object.freeze(run([[3], [5], [9]]).toReversed().map(Object.freeze));
    const offers = Object.freeze([record('b', 9), record('a', 2)].map(Object.freeze));
    const file = checkFile(Object.freeze({ accounts: Object.freeze([Object.freeze({ id: MAIN, sights })]), unread: 0, books: new Map([[MAIN, offers]]) }), options());
    // Nor does it lean on the order they come in.
    expect(file.readings.map(({ m, last }) => [m, last])).toEqual([[3, null], [5, 3], [9, 5]]);
  });
});
