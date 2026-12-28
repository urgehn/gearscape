import { describe, expect, it } from 'vitest';
import { cleanMarket, emptyMarket, marketNow } from '../../../src/shared/market/file.js';
import { HARDCORE_OPENED, MARKETS } from '../../../src/shared/market/markets.js';
import {
  leftOutAt, marketOfRecord, marketOfTrade, onlyMain, onlyMainTrades, onlyMarket, sayLeftOut, stampOf, wordOf, wordsOf,
} from '../../../src/shared/market/records.js';
import { addEntry, cleanBook, emptyBook } from '../../../src/shared/portfolio/book.js';
import { addDays, dayOf, timeOfDay } from '../../../src/shared/portfolio/days.js';
import { repeatsOf } from '../../../src/shared/portfolio/repeats.js';
import { addFill, emptyLedger, startTrade } from '../../../src/shared/trading/ledger.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY_MS = 24 * HOUR;
const WHIP = 4151;

// Noon by the clock of this computer, whatever its time zone: a typed record knows its day alone.
const TODAY = '2026-12-20';
const [YESTERDAY, TOMORROW] = [addDays(TODAY, -1), addDays(TODAY, 1)];
const T = timeOfDay(TODAY, 'noon');
// The character was last seen on Hardcore Worlds at G1, and first in the main game at G2.
const [G1, G2] = [T + 10 * MIN, T + 70 * MIN];
const GAP = Object.freeze({ after: G1, by: G2 });

// Nothing given to these functions may be changed in place.
function frozen(value) {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}

// --- market files, written by hand ---------------------------------------------------------------

const period = (fields = {}) => ({
  id: 'p1', market: 'main', life: 1, from: { after: null, by: T - 30 * DAY_MS }, to: null, basis: 'seen', last: T, watchedAt: null, ...fields,
});
const market = (fields = {}) => frozen({ ...emptyMarket(), ...fields });
// periods: [market, how the one before it went over into it], the first from the open past unless told otherwise.
function courseOf(...steps) {
  const spans = steps.map(([, from], index) => from ?? (index === 0 ? { after: null, by: T - 30 * DAY_MS } : GAP));
  return steps.map(([name, , fields], index) =>
    period({ id: `p${index + 1}`, market: name, from: spans[index], to: spans[index + 1] ?? null, ...fields }));
}

const MAIN = market({ periods: courseOf(['main']) });
const HARDCORE = market({ periods: courseOf(['hardcore']) });
// Moved from Hardcore Worlds, before and after the player said where it plays now.
const ASKED = market({ periods: courseOf(['hardcore'], [null]) });
const MOVED = market({ periods: courseOf(['hardcore'], ['main']) });
// The file was lost at T, and the character was seen in the main game ten minutes later.
const LOST = market({ periods: courseOf(['main', { after: T, by: T + 10 * MIN }]), lostAt: T });

// --- records, as the book and the ledger hold them -----------------------------------------------

const typed = (day, recordedAt = T + 5 * DAY_MS, id = 'e1') =>
  addEntry(emptyBook(), { side: 'buy', itemId: WHIP, quantity: 1, price: 2_000_000, day }, { now: recordedAt, id }).entry;

// One Whip for 2,000,000 that GearScape saw from `at` to `lastAt`.
const seen = (at, lastAt = at, fields = {}) => ({
  id: 'o1', slot: 0, side: 'buy', itemId: WHIP, listed: 2_000_000, total: 1, done: 1, spent: 2_000_000, tax: 0, state: 'finished',
  at, lastAt, begun: true, inSlot: false, closedAt: lastAt + MIN, counted: 'auto', ...fields,
});
const unseen = (at, lastAt = at, fields = {}) => seen(at, lastAt, { begun: false, ...fields });

// A trade of one Whip bought at each of `buys`, started at `createdAt`.
function trade(buys, { id = 't1', createdAt = T + 5 * DAY_MS } = {}) {
  let { ledger, trade: made } = startTrade(emptyLedger(), { itemId: WHIP, name: 'Abyssal whip', plan: null }, { now: createdAt, id });
  buys.forEach((at, index) => {
    ({ ledger, trade: made } = addFill(ledger, id, 'buy', { quantity: 1, price: 2_000_000, at }, { now: Math.max(createdAt, at), id: `${id}-${index}` }));
  });
  return made;
}
const fill = (at) => trade([at]).buys[0];

const aboutOf = ({ side, itemId, listed, total, at }) => ({ side, itemId, price: listed, total, at });
// What the player said of a record: of which period it is, that it is left out, or both.
const word = (said, record = seen(T)) => ({ ...said, about: aboutOf(record) });
const withWords = (file, records) => market({ ...file, records });
// The whole book of an account that holds these offers and no other.
const bookOf = (...offers) => frozen({ ...emptyBook(), offers });

describe('the market of a record, by its time', () => {
  it('is that of the one period there is, whenever the record was', () => {
    for (const [file, name] of [[MAIN, 'main'], [HARDCORE, 'hardcore']]) {
      for (const record of [typed(null), typed('2014-01-01'), typed(TODAY), seen(HARDCORE_OPENED), unseen(T), seen(T, T + DAY_MS), fill(1), fill(T)]) {
        expect(marketOfRecord(file, record), JSON.stringify(record)).toBe(name);
      }
    }
  });

  it('is of the period before a move, of the one after it, and not known in between', () => {
    const [before, between, after] = [T, T + 40 * MIN, T + 2 * HOUR];
    const course = (file, ...records) => records.map((record) => marketOfRecord(file, record));
    // Of a typed record only the day is known, and the move was on one.
    expect(course(MOVED, typed(YESTERDAY), typed(TODAY), typed(TOMORROW))).toEqual(['hardcore', 'unknown', 'main']);
    expect(course(MOVED, seen(before), seen(between), seen(after))).toEqual(['hardcore', 'unknown', 'main']);
    expect(course(MOVED, fill(before), fill(between), fill(after))).toEqual(['hardcore', 'unknown', 'main']);
    // Until the player said where it plays now, what came after is not known either. It is never the main game instead.
    for (const make of [seen, fill]) expect(course(ASKED, make(before), make(between), make(after))).toEqual(['hardcore', 'unknown', 'unknown']);
    expect(course(ASKED, typed(YESTERDAY), typed(TODAY), typed(TOMORROW))).toEqual(['hardcore', 'unknown', 'unknown']);
  });

  it('an offer that was seen on both sides of a move has none', () => {
    expect(marketOfRecord(MOVED, seen(T, T + 2 * HOUR))).toBe('unknown');
  });

  it('last seen in the last Hardcore snapshot is of Hardcore Worlds, and first seen in the first one after is not', () => {
    expect(marketOfRecord(MOVED, seen(T, G1))).toBe('hardcore');
    expect(marketOfRecord(MOVED, seen(T, G1 + 1))).toBe('unknown');
    expect(marketOfRecord(MOVED, seen(G2))).toBe('main');
    expect(marketOfRecord(MOVED, seen(G2 - 1, G2))).toBe('unknown');
    expect(marketOfRecord(MOVED, unseen(G2))).toBe('unknown');
  });

  it('a change the player gave a moment for has no time in between', () => {
    const file = market({ periods: courseOf(['main'], ['hardcore', { after: G1, by: G1 }]) });
    expect(marketOfRecord(file, seen(T, G1 - 1))).toBe('main');
    expect(marketOfRecord(file, seen(G1))).toBe('hardcore');
    expect(marketOfRecord(file, fill(G1))).toBe('hardcore');
    expect(marketOfRecord(file, seen(G1 - 1, G1))).toBe('unknown');
  });

  it('two periods of the same market are one', () => {
    const file = market({ periods: courseOf(['main'], ['main']) });
    for (const record of [typed(null), typed(TODAY), seen(T, T + DAY_MS), seen(T + 40 * MIN), unseen(G2), fill(T + 40 * MIN)]) {
      expect(marketOfRecord(file, record)).toBe('main');
    }
    // As far as they reach: the third one is another.
    const [from, by] = [T + 10 * DAY_MS, T + 11 * DAY_MS];
    const three = market({ periods: courseOf(['main'], ['main'], ['hardcore', { after: from, by }]) });
    expect(marketOfRecord(three, typed(null, from))).toBe('main');
    expect(marketOfRecord(three, typed(null, from + 1))).toBe('unknown');
  });

  it('a purchase without a day can be of any time until it was typed', () => {
    expect(marketOfRecord(MOVED, typed(null))).toBe('unknown');
    expect(marketOfRecord(MOVED, typed(null, G1))).toBe('hardcore');
    expect(marketOfRecord(HARDCORE, typed(null))).toBe('hardcore');
  });

  it('a typed record is never later than it was typed', () => {
    expect(marketOfRecord(MOVED, typed(TODAY, G1))).toBe('hardcore');
    expect(marketOfRecord(MOVED, typed(TODAY, G1 + 1))).toBe('unknown');
    // The end of its day is the latest, however much later it was typed.
    const nextDay = market({ periods: courseOf(['hardcore'], ['main', { after: timeOfDay(TODAY, 'end'), by: timeOfDay(TOMORROW, 'noon') }]) });
    expect(marketOfRecord(nextDay, typed(TODAY))).toBe('hardcore');
    expect(marketOfRecord(nextDay, typed(TOMORROW))).toBe('unknown');
    const sameDay = market({ periods: courseOf(['hardcore'], ['main', { after: timeOfDay(YESTERDAY, 'noon'), by: timeOfDay(TODAY, 'start') }]) });
    expect(marketOfRecord(sameDay, typed(TODAY))).toBe('main');
    expect(marketOfRecord(sameDay, typed(YESTERDAY))).toBe('unknown');
  });

  // Typed in another time zone. All that is sure is that it was not later than it was typed.
  it('a day that had not begun here when it was typed says no more than none', () => {
    const entry = { ...typed(null, G2 + HOUR), day: TOMORROW };
    expect(marketOfRecord(MOVED, entry)).toBe('unknown');
    expect(marketOfRecord(MOVED, { ...entry, recordedAt: G1 })).toBe('hardcore');
    expect(marketOfRecord(MAIN, entry)).toBe('main');
  });

  it('a lost file closes the past', () => {
    const [before, after] = [T - HOUR, T + 2 * HOUR];
    for (const record of [
      typed(YESTERDAY), typed(null), seen(before), seen(before, after), fill(before),
      // Typed for the day of the loss, or first seen between the loss and the first sight.
      typed(TODAY), seen(T + MIN, after), unseen(after),
    ]) {
      expect(marketOfRecord(LOST, record), JSON.stringify(record)).toBe('unknown');
    }
    for (const record of [typed(TOMORROW), seen(after), fill(after)]) expect(marketOfRecord(LOST, record)).toBe('main');
  });

  it('a file without a period knows no market', () => {
    for (const record of [typed(null), typed(TODAY), seen(T), fill(T)]) expect(marketOfRecord(market(), record)).toBe('unknown');
  });

  it('a period whose market is no word this version knows is of no known one', () => {
    for (const name of [null, undefined, 'other', 'unknown', ['main']]) {
      expect(marketOfRecord(market({ periods: [period({ market: name })] }), seen(T)), String(name)).toBe('unknown');
    }
  });
});

describe('an offer that was not seen to begin', () => {
  const watched = (watchedAt) => market({ periods: courseOf(['hardcore'], ['main', GAP, { watchedAt }]) });
  const late = unseen(G2 + 11 * MIN);

  it('can be of before the move until the exchange was watched for ten minutes', () => {
    expect(marketOfRecord(watched(null), late)).toBe('unknown');
    expect(marketOfRecord(watched(G2 + 10 * MIN), late)).toBe('main');
    // However long after the move: GearScape may have been closed all the time.
    expect(marketOfRecord(watched(null), unseen(G2 + 30 * DAY_MS))).toBe('unknown');
  });

  it('is held against the moment it was first seen, and not the one it was last seen', () => {
    expect(marketOfRecord(watched(G2 + 10 * MIN), unseen(G2 + 9 * MIN, G2 + DAY_MS))).toBe('unknown');
    expect(marketOfRecord(watched(G2 + 10 * MIN), unseen(G2 + 10 * MIN))).toBe('unknown');
    expect(marketOfRecord(watched(G2 + 10 * MIN), unseen(G2 + 10 * MIN + 1))).toBe('main');
  });

  it('is of the period it was seen in where it was seen to begin, or where that is the first of all', () => {
    expect(marketOfRecord(watched(null), seen(G2 + 11 * MIN))).toBe('main');
    expect(marketOfRecord(MOVED, unseen(T))).toBe('hardcore');
    // One that does not say it was not.
    const { begun, ...silent } = seen(G2 + 11 * MIN);
    expect(begun).toBe(true);
    expect(marketOfRecord(watched(null), silent)).toBe('unknown');
  });

  it('also reaches back over a change the player gave a moment for', () => {
    const since = (watchedAt) => market({ periods: courseOf(['hardcore'], ['main', { after: G1, by: G1 }, { watchedAt }]) });
    expect(marketOfRecord(since(null), unseen(G2))).toBe('unknown');
    expect(marketOfRecord(since(G2 - 1), unseen(G2))).toBe('main');
  });

  it('and through every period in which nobody watched', () => {
    const third = { after: G2 + DAY_MS, by: G2 + 2 * DAY_MS };
    const three = (watchedAt) => market({ periods: courseOf(['hardcore'], ['main', GAP, { watchedAt }], ['main', third]) });
    const offer = unseen(third.by + MIN);
    expect(marketOfRecord(three(null), offer)).toBe('unknown');
    // Watched for ten minutes there, it would have been seen there. It is of the second or the third, and both are one market.
    expect(marketOfRecord(three(G2 + 10 * MIN), offer)).toBe('main');
  });

  it('can be of before a lost file too', () => {
    const since = (watchedAt) => market({ ...LOST, periods: LOST.periods.map((one) => ({ ...one, watchedAt })) });
    expect(marketOfRecord(since(null), unseen(T + 2 * HOUR))).toBe('unknown');
    expect(marketOfRecord(since(T + HOUR), unseen(T + 2 * HOUR))).toBe('main');
  });
});

// cleanMarket() drops a period that is damaged. What it said is not known, and its neighbours do not say it for it.
describe('a time that no period of the file covers', () => {
  const read = (periods) => frozen(cleanMarket(JSON.parse(JSON.stringify(market({ periods })))).value);
  const [H1, H2] = [T + 2 * DAY_MS, T + 3 * DAY_MS];
  const whole = courseOf(['main'], ['hardcore'], ['main', { after: H1, by: H2 }]);

  it('is unknown between two periods, also for what began or ended in one of them', () => {
    const file = read([whole[0], { ...whole[1], basis: 'guess' }, whole[2]]);
    expect(file.periods.map(({ id }) => id)).toEqual(['p1', 'p3']);
    for (const record of [seen(T + DAY_MS), seen(T, T + DAY_MS), seen(T + DAY_MS, H2 + HOUR), typed(null, T + DAY_MS), unseen(H2 + HOUR)]) {
      expect(marketOfRecord(file, record), JSON.stringify(record)).toBe('unknown');
    }
    expect(marketOfRecord(file, seen(T))).toBe('main');
    expect(marketOfRecord(file, seen(H2 + HOUR))).toBe('main');
  });

  it('is told by both ends of the change, since a period that is gone can share one with its neighbour', () => {
    const without = (...steps) => read(courseOf(...steps).map((one, index) => (index === 1 ? { ...one, life: 0 } : one)));
    // Said to have moved at G1, and seen elsewhere since: the last proof of the second period is that very moment.
    const said = without(['main'], ['hardcore', { after: G1, by: G1 }], ['main', { after: G1, by: H1 }]);
    expect(marketOfRecord(said, seen(G2))).toBe('unknown');
    expect(marketOfRecord(said, seen(H2))).toBe('main');
    // First seen on Hardcore Worlds at G2, and said to have moved back at once.
    const back = without(['main'], ['hardcore'], ['main', { after: G2, by: G2 }]);
    expect(marketOfRecord(back, seen(T + 40 * MIN))).toBe('unknown');
    expect(marketOfRecord(back, seen(G2 + 1))).toBe('main');
  });

  it('is unknown after the last period, also for what began in it', () => {
    const file = read([whole[0], { ...whole[1], to: null, life: 0 }]);
    expect(file.periods.map(({ id }) => id)).toEqual(['p1']);
    for (const record of [seen(H2), seen(T, H2), seen(T + 40 * MIN), typed(null), typed(TODAY)]) {
      expect(marketOfRecord(file, record), JSON.stringify(record)).toBe('unknown');
    }
    expect(marketOfRecord(file, seen(T, G1))).toBe('main');
  });
});

describe('a record of a time in which the clock of the computer was wrong', () => {
  const OFF = Object.freeze({ after: T + 10 * DAY_MS, by: T + 11 * DAY_MS });
  const off = (file, ...clockOff) => market({ ...file, clockOff });

  it('can be of any period, and is known where the character played in one market all along', () => {
    const inside = [seen(OFF.after + HOUR), fill(OFF.after + HOUR), typed(dayOf(OFF.after + HOUR), OFF.after + HOUR), typed(null, OFF.after + HOUR)];
    for (const record of inside) {
      expect(marketOfRecord(off(MOVED, OFF), record), JSON.stringify(record)).toBe('unknown');
      expect(marketOfRecord(off(MAIN, OFF), record)).toBe('main');
      expect(marketOfRecord(off(market({ periods: courseOf(['main'], ['main']) }), OFF), record)).toBe('main');
      // Before a lost file nobody knows where it played.
      expect(marketOfRecord(off(LOST, OFF), record)).toBe('unknown');
    }
    // Without the wrong clock they are of the main game.
    for (const record of inside.slice(0, 3)) expect(marketOfRecord(MOVED, record)).toBe('main');
    for (const record of inside.slice(0, 3)) expect(marketOfRecord(LOST, record)).toBe('main');
  });

  it('is one that touches it with either end, and no other', () => {
    const file = off(MOVED, { after: T, by: T }, OFF);
    expect(marketOfRecord(file, seen(OFF.by, OFF.by + HOUR))).toBe('unknown');
    expect(marketOfRecord(file, seen(OFF.by + 1, OFF.by + HOUR))).toBe('main');
    expect(marketOfRecord(file, seen(OFF.after - HOUR, OFF.after))).toBe('unknown');
    expect(marketOfRecord(file, seen(OFF.after - HOUR, OFF.after - 1))).toBe('main');
    // It lies wholly within the record.
    expect(marketOfRecord(file, seen(OFF.after - HOUR, OFF.by + HOUR))).toBe('unknown');
    // The first of two such times.
    expect(marketOfRecord(file, seen(T))).toBe('unknown');
    expect(marketOfRecord(file, seen(T + 1))).toBe('hardcore');
    // An undated one can be of any time before it was typed.
    expect(marketOfRecord(file, typed(null, G1))).toBe('unknown');
  });

  // The page takes "yesterday", and the clock of that moment says which day that was.
  it('can be of any period where it was typed then, whatever day it names', () => {
    const file = off(MOVED, OFF);
    for (const recordedAt of [OFF.after, OFF.after + HOUR, OFF.by]) {
      for (const day of [YESTERDAY, TODAY, TOMORROW]) expect(marketOfRecord(file, typed(day, recordedAt)), day).toBe('unknown');
      expect(marketOfRecord(off(MAIN, OFF), typed(TOMORROW, recordedAt))).toBe('main');
    }
    for (const recordedAt of [OFF.after - 1, OFF.by + 1]) {
      expect([YESTERDAY, TOMORROW].map((day) => marketOfRecord(file, typed(day, recordedAt)))).toEqual(['hardcore', 'main']);
    }
  });

  it('has the market the player said all the same', () => {
    const file = off(withWords(MOVED, { o1: word({ period: 'p2' }) }), OFF);
    expect(marketOfRecord(file, seen(OFF.after))).toBe('main');
    expect(marketOfRecord(file, seen(OFF.after, OFF.after, { id: 'o2' }))).toBe('unknown');
  });

  it('a file that says nothing of the clock says that it was right', () => {
    const { clockOff, ...without } = MOVED;
    expect(clockOff).toEqual([]);
    expect(marketOfRecord(without, seen(G2))).toBe('main');
    expect(marketOfTrade(without, trade([G2]))).toBe('main');
    expect(stampOf(without)).toBe(stampOf(MOVED));
    expect(onlyMain(without, { entries: [], offers: [seen(T)] }).aside.offers).toHaveLength(1);
  });
});

// The character was seen on Hardcore Worlds at T, by a clock that was right. Then the clock fell back a day. Four hours after T
// it was seen in the main game, and the clock said `sight`. The end of a period is the earlier and the later of two such times.
describe('a change of market that a wrong clock wrote down', () => {
  const sight = T + 4 * HOUR - DAY_MS;
  const OFF = Object.freeze({ after: sight - HOUR, by: sight + HOUR });
  const SPAN = Object.freeze({ after: sight, by: T });
  const course = (steps, ...clockOff) => market({ periods: courseOf(...steps), clockOff });
  const moved = (fields = {}, span = SPAN, off = OFF) => course([['hardcore'], ['main', span, fields]], off);
  // Two hours after T it was on Hardcore Worlds, and the clock was right.
  const bought = T + 2 * HOUR;

  it('was at a time nobody knows, so nothing around it is of one side of it', () => {
    const around = [fill(bought), seen(bought), typed(null), typed(TODAY), typed(TOMORROW), fill(T + 30 * DAY_MS), fill(T - 30 * DAY_MS), seen(T - 30 * DAY_MS)];
    for (const record of around) expect(marketOfRecord(moved(), record), JSON.stringify(record)).toBe('unknown');
    // With a clock that was right all along these are the times of the main game.
    expect(marketOfRecord(course([['hardcore'], ['main', SPAN]]), fill(bought))).toBe('main');
    // Of one market on both sides it is known all the same.
    for (const record of around) expect(marketOfRecord(course([['main'], ['main', SPAN]], OFF), record)).toBe('main');
  });

  it('is told by either end of it, and by all that lies between them', () => {
    // The clock ran ahead, and the first sight in the main game has the later time.
    const ahead = { after: T, by: T + 3 * DAY_MS };
    expect(marketOfRecord(moved({}, ahead, { after: ahead.by, by: ahead.by + HOUR }), fill(T - HOUR))).toBe('unknown');
    expect(marketOfRecord(moved({}, ahead, { after: ahead.by + 1, by: ahead.by + HOUR }), fill(T - HOUR))).toBe('hardcore');
    // Some spans begin a millisecond before the sight, so that the period can hold what the sight itself shows (settle.js).
    expect(marketOfRecord(moved({}, { after: sight - 1, by: T }, { after: sight, by: sight }), fill(bought))).toBe('unknown');
  });

  it('is over for certain once the exchange was watched for ten minutes by a right clock', () => {
    const watchedAt = T + 6 * HOUR;
    const file = moved({ watchedAt });
    for (const make of [seen, unseen, fill]) {
      expect([watchedAt, watchedAt + 1].map((at) => marketOfRecord(file, make(at)))).toEqual(['unknown', 'main']);
    }
    expect([typed(TODAY), typed(TOMORROW), typed(null)].map((record) => marketOfRecord(file, record))).toEqual(['unknown', 'main', 'unknown']);
    // What came before the move can still be of either.
    expect(marketOfRecord(file, fill(T - 30 * DAY_MS))).toBe('unknown');
  });

  it('leaves the periods alone that it does not part', () => {
    const before = { after: T - 20 * DAY_MS, by: T - 19 * DAY_MS };
    const after = { after: T + 19 * DAY_MS, by: T + 20 * DAY_MS };
    const file = course([['main'], ['hardcore', before], ['main', SPAN], ['hardcore', after]], OFF);
    const told = [T - 25 * DAY_MS, T - 5 * DAY_MS, T + 5 * DAY_MS, T + 25 * DAY_MS].map((at) => marketOfRecord(file, fill(at)));
    expect(told).toEqual(['main', 'unknown', 'unknown', 'hardcore']);
  });

  it('lets a record be of a third period where the clock was wrong at two changes', () => {
    const second = { after: T + 19 * DAY_MS, by: T + 20 * DAY_MS };
    const [first, last] = [fill(T - 30 * DAY_MS), fill(T + 30 * DAY_MS)];
    const clockOff = [OFF, { after: second.by, by: second.by }];
    expect(marketOfRecord(course([['hardcore'], ['main', SPAN], ['main', second]], ...clockOff), last)).toBe('unknown');
    expect(marketOfRecord(course([['main'], ['main', SPAN], ['hardcore', second]], ...clockOff), first)).toBe('unknown');
    expect(marketOfRecord(course([['main'], ['main', SPAN], ['main', second]], ...clockOff), last)).toBe('main');
  });

  it('goes for the loss of a file too', () => {
    // Lost at T, and the first sight after it was written down by a clock that was a day behind.
    const lost = (...clockOff) => market({ periods: courseOf(['main', SPAN]), lostAt: T, clockOff });
    expect(marketOfRecord(lost(), fill(bought))).toBe('main');
    expect(marketOfRecord(lost(OFF), fill(bought))).toBe('unknown');
  });

  // The moves of MOVED were written down by a right clock. That the exchange was watched was not.
  it('a wrong clock does not say that the exchange was watched either', () => {
    const watched = (watchedAt, ...clockOff) => course([['hardcore'], ['main', GAP, { watchedAt }]], ...clockOff);
    const [at, later] = [G2 + 12 * MIN, unseen(G2 + DAY_MS)];
    expect(marketOfRecord(watched(at), later)).toBe('main');
    expect(marketOfRecord(watched(at, { after: at, by: at }), later)).toBe('unknown');
    expect(marketOfRecord(watched(at, { after: at + 1, by: at + 1 }), later)).toBe('main');
    // A day behind, it is from before the period began. The offer stood there at the first look, and nobody had watched.
    const stood = unseen(G2);
    expect(marketOfRecord(watched(at - DAY_MS, { after: G2 + MIN - DAY_MS, by: G2 + HOUR - DAY_MS }), stood)).toBe('unknown');
    expect(marketOfRecord(watched(at - DAY_MS), stood)).toBe('unknown');
    expect(marketOfRecord(watched(G2), unseen(G2 + 1))).toBe('main');
    expect(marketOfRecord(watched(G2 - 1), unseen(G2 + 1))).toBe('unknown');
  });
});

describe('a record whose own time cannot be read', () => {
  it('has no known market, not even where there is one period', () => {
    for (const time of [undefined, null, NaN, 'x', String(T), {}, Infinity]) {
      for (const record of [
        { ...typed(null), recordedAt: time }, { ...typed(TODAY), recordedAt: time }, { ...seen(T), at: time }, { ...seen(T), lastAt: time }, { ...fill(T), at: time },
      ]) {
        expect(marketOfRecord(MAIN, record), JSON.stringify(record)).toBe('unknown');
        expect(marketOfRecord(MOVED, record)).toBe('unknown');
      }
    }
    for (const day of ['x', '2026-02-30', 5, {}]) expect(marketOfRecord(MAIN, { ...typed(null), day }), String(day)).toBe('unknown');
    for (const record of [undefined, null, 7, 'x', {}, []]) {
      expect(marketOfRecord(MAIN, record), String(record)).toBe('unknown');
      expect([wordOf(MAIN, record), leftOutAt(MAIN, record)]).toEqual([null, null]);
    }
    expect(marketOfTrade(MAIN, { ...trade([]), createdAt: NaN })).toBe('unknown');
    expect(marketOfTrade(MAIN, { ...trade([T]), buys: [{ ...fill(T), at: null }] })).toBe('unknown');
    expect(marketOfTrade(MAIN, null)).toBe('unknown');
  });

  it('is put aside with those of another market', () => {
    const [good, bad] = [seen(T), { ...seen(T, T, { id: 'o2' }), lastAt: NaN }];
    expect(onlyMain(MAIN, { entries: [], offers: [good, bad] })).toEqual({ entries: [], offers: [good], aside: { entries: [], offers: [bad] } });
  });
});

describe('what the player said of a record', () => {
  it('goes first', () => {
    const file = withWords(MOVED, { o1: word({ period: 'p2' }), e1: word({ period: 'p1' }), 't1-0': word({ period: 'p1' }) });
    expect(marketOfRecord(file, seen(T))).toBe('main');
    expect(marketOfRecord(file, typed(null))).toBe('hardcore');
    expect(marketOfRecord(file, typed(TOMORROW))).toBe('hardcore');
    expect(marketOfRecord(file, fill(T + 40 * MIN))).toBe('hardcore');
    // Also of one whose time says nothing.
    expect(marketOfRecord(file, { ...seen(T), at: NaN })).toBe('main');
  });

  it('is of the period, so its market is the one that period has now', () => {
    const records = { o1: word({ period: 'p2' }) };
    expect(marketOfRecord(withWords(ASKED, records), seen(T))).toBe('unknown');
    const back = market({ periods: courseOf(['hardcore'], ['hardcore']), records });
    expect(marketOfRecord(back, seen(T))).toBe('hardcore');
  });

  it('"not known" is a word too', () => {
    const file = withWords(MAIN, { o1: word({ period: null }) });
    expect(marketOfRecord(file, seen(T))).toBe('unknown');
    expect(marketOfRecord(file, seen(T, T, { id: 'o2', itemId: 1 }))).toBe('main');
  });

  it('a word for a period that is gone counts as none', () => {
    const file = withWords(MOVED, { o1: word({ period: 'p9' }) });
    expect(marketOfRecord(file, seen(T))).toBe('hardcore');
    expect(marketOfRecord(file, seen(G2))).toBe('main');
    // Nor does it stand in the way of one that is there.
    const both = withWords(MOVED, { o1: word({ period: 'p9' }), gone: word({ period: 'p2' }) });
    expect(marketOfRecord(both, seen(T), bookOf(seen(T)))).toBe('main');
  });

  it('that it is left out says nothing of its market', () => {
    const file = withWords(MOVED, { o1: word({ leftOut: T }) });
    expect(marketOfRecord(file, seen(T))).toBe('hardcore');
    expect(marketOfRecord(file, seen(G2))).toBe('main');
  });

  it('is asked of the words alone, not of what every object has', () => {
    for (const id of ['constructor', 'toString', '__proto__']) {
      expect(wordOf(MAIN, seen(T, T, { id })), id).toBeNull();
      expect(marketOfRecord(MAIN, seen(T, T, { id }))).toBe('main');
      expect(leftOutAt(MAIN, seen(T, T, { id }))).toBeNull();
      expect(sayLeftOut(MAIN, seen(T, T, { id }), null)).toBe(MAIN);
      const out = sayLeftOut(MAIN, seen(T, T, { id }), G2);
      expect(leftOutAt(out, seen(T, T, { id }))).toBe(G2);
      expect(Object.getPrototypeOf(out.records)).toBe(Object.prototype);
    }
  });
});

describe('wordOf', () => {
  const said = word({ period: 'p2' }, seen(T));
  const file = withWords(MOVED, { gone: said });
  // Of an offer that is the only one in the book.
  const wordFor = (own, record) => wordOf(own, record, bookOf(record));
  const marketFor = (own, record) => marketOfRecord(own, record, bookOf(record));

  it('finds a word by the id of its record', () => {
    const own = word({ leftOut: T });
    const both = withWords(MOVED, { gone: said, o1: own });
    expect(wordOf(both, seen(T))).toBe(both.records.o1);
    expect(wordOf(both, typed(null))).toBeNull();
    expect(wordOf(withWords(MOVED, { e1: said }), typed(null))).toBe(said);
    expect(wordOf(withWords(MOVED, { t1: said }), trade([T]))).toBe(said);
    expect(wordOf(MOVED, seen(T))).toBeNull();
  });

  // Two books of one account that were joined keep one id of two.
  it('finds it again by what it is about when the id is gone', () => {
    expect(wordFor(file, seen(T))).toBe(said);
    expect(marketFor(file, seen(T))).toBe('main');
    const { offers } = bookOf(seen(T), seen(T, T, { id: 'o2', itemId: 1 }));
    expect(onlyMain(file, { entries: [], offers }, bookOf(...offers)).offers).toEqual([offers[0]]);
    // The joined offer begins with the earlier of the two, and ends with the later one.
    expect(wordFor(file, seen(T - HOUR, T + HOUR))).toBe(said);
  });

  // Without the book the record the word was said of may still be there. The word then gives no market, but it can take one away.
  it('is not sure of that one where nobody says which records there are', () => {
    expect(wordOf(file, seen(T))).toBeNull();
    expect(wordOf(withWords(MOVED, { o1: said }), seen(T))).toBe(said);
    const told = (name, offer) => marketOfRecord(withWords(MOVED, { gone: word({ period: name }, offer) }), offer);
    expect(['p1', 'p2', null].map((name) => told(name, seen(T)))).toEqual(['hardcore', 'unknown', 'unknown']);
    expect(['p1', 'p2', null].map((name) => told(name, seen(G2)))).toEqual(['unknown', 'main', 'unknown']);
    expect(['p1', 'p2', null].map((name) => told(name, unseen(G2)))).toEqual(['unknown', 'unknown', 'unknown']);
    expect(onlyMain(file, { entries: [], offers: [seen(T)] }).offers).toEqual([]);
  });

  it('only where side, item, price and amount are the same', () => {
    for (const other of [{ side: 'sell' }, { itemId: 1 }, { listed: 2_000_001 }, { total: 2 }]) {
      expect(wordFor(file, seen(T, T, other)), JSON.stringify(other)).toBeNull();
      expect(marketFor(file, seen(T, T, other))).toBe('hardcore');
    }
  });

  it('and of a time from five minutes before the offer was first seen until it was last seen', () => {
    expect(wordFor(file, seen(T + 5 * MIN))).toBe(said);
    expect(wordFor(file, seen(T + 5 * MIN + 1, T + HOUR))).toBeNull();
    expect(wordFor(file, seen(T - HOUR, T))).toBe(said);
    expect(wordFor(file, seen(T - HOUR, T - 1))).toBeNull();
    // A word that names no time is found by its id alone.
    const timeless = withWords(MOVED, { gone: { period: 'p2', about: { ...said.about, at: null } } });
    expect(wordFor(timeless, seen(T))).toBeNull();
    expect(wordFor(timeless, seen(0, T))).toBeNull();
  });

  it('two that fit are none', () => {
    const two = withWords(MOVED, { gone: said, lost: word({ period: 'p1' }, seen(T + MIN)) });
    expect(wordFor(two, seen(T, T + HOUR))).toBeNull();
    expect(marketFor(two, seen(T, T + HOUR))).toBe('unknown');
    expect(marketFor(two, seen(T, G1))).toBe('hardcore');
    // The one that alone fits another offer is still found.
    expect(wordFor(two, seen(T - HOUR, T))).toBe(said);
  });

  // Not seen to begin at the first look after a move, so nobody knows the market of either.
  const [one, two] = [0, 1].map((slot) => unseen(G2, G2, { id: `o${slot + 1}`, slot }));

  it('of two that look alike, the word about one says nothing of the other', () => {
    const book = bookOf(one, two);
    const before = onlyMain(MOVED, book, book);
    expect(before).toEqual({ entries: [], offers: [], aside: { entries: [], offers: [one, two] } });
    const file2 = withWords(MOVED, { o1: word({ period: 'p2' }, one) });
    expect(onlyMain(file2, book, book)).toEqual({ entries: [], offers: [one], aside: { entries: [], offers: [two] } });
    expect(marketOfRecord(file2, two, book)).toBe('unknown');
    expect(wordOf(file2, two, book)).toBeNull();
    // Nor does it take a market away that is known.
    const begun = seen(G2, G2, { id: 'o3', slot: 2 });
    const hardcore = withWords(MOVED, { o1: word({ period: 'p1' }, one) });
    expect(marketOfRecord(hardcore, begun, bookOf(one, begun))).toBe('main');
    // One that nobody left out has no word for it either.
    expect(wordOf(sayLeftOut(MOVED, one, G2 + MIN), two, book)).toBeNull();
  });

  it('a word whose record is gone, and that fits two offers of the book, is of neither', () => {
    const file2 = withWords(MOVED, { gone: word({ period: 'p2' }, one) });
    expect(marketOfRecord(file2, one, bookOf(one))).toBe('main');
    const book = bookOf(one, two);
    for (const offer of [one, two]) {
      expect(wordOf(file2, offer, book)).toBeNull();
      expect(marketOfRecord(file2, offer, book)).toBe('unknown');
    }
    // Also where the other one has a word of its own by now: the lost one may have been about that.
    const both = withWords(MOVED, { ...file2.records, o2: word({ period: 'p1' }, two) });
    expect(marketOfRecord(both, one, book)).toBe('unknown');
    expect(marketOfRecord(both, two, book)).toBe('hardcore');
    // The player corrected one of the two and nobody knows which. So their time does not say it of either.
    const begun = bookOf(...[one, two].map((offer) => ({ ...offer, begun: true })));
    const corrected = withWords(MOVED, { gone: word({ period: 'p1' }, one) });
    expect(onlyMain(MOVED, begun, begun).offers).toBe(begun.offers);
    expect(onlyMain(corrected, begun, begun).offers).toEqual([]);
    expect(onlyMain(file2, begun, begun).offers).toBe(begun.offers);
  });

  // joinCuts() gives one row for the two halves of an offer that was cut, or none for one in which nothing came.
  it('a word about a record that only the list leaves out is not taken for a lost one', () => {
    const book = bookOf(one, two);
    const file2 = withWords(MOVED, { o1: word({ period: 'p2' }, one) });
    expect(onlyMain(file2, { entries: [], offers: [two] }, book).offers).toEqual([]);
    expect(onlyMain(file2, { entries: [], offers: [two] }).offers).toEqual([]);
  });

  it('a word about a purchase that was typed says nothing of the offer GearScape saw of it', () => {
    const entry = typed(null, G2 + MIN);
    const offer = unseen(G2 + 2 * MIN);
    const about = { side: 'buy', itemId: WHIP, price: 2_000_000, total: 1, at: entry.recordedAt };
    const book = frozen({ ...emptyBook(), entries: [entry], offers: [offer] });
    const file2 = withWords(MOVED, { e1: { period: 'p2', about } });
    expect(marketOfRecord(file2, offer, book)).toBe('unknown');
    expect(onlyMain(file2, book, book)).toEqual({ entries: [entry], offers: [], aside: { entries: [], offers: [offer] } });
    // Its word stays when the typed one is removed. It names no time, and so it is found by its id alone.
    const timeless = withWords(MOVED, { e1: { period: 'p2', about: { ...about, at: null } } });
    expect(marketOfRecord(timeless, offer, bookOf(offer))).toBe('unknown');
  });

  // The ids of typed records and of trades are never given up, so one that looks like another is another.
  it('goes by the id alone for a typed record, a fill and a trade', () => {
    const entry = typed(null, T);
    const words = { gone: { period: 'p2', about: { side: 'buy', itemId: WHIP, price: 2_000_000, total: 1, at: T } } };
    for (const record of [entry, fill(T), trade([T])]) expect(wordOf(withWords(MOVED, words), record, emptyBook())).toBeNull();
  });

  it('an entry that says nothing is no word', () => {
    const file2 = withWords(MOVED, { o1: word({}), gone: said });
    expect(wordFor(file2, seen(T))).toBe(said);
    expect(wordFor(withWords(MOVED, { o1: word({}) }), seen(T))).toBeNull();
  });
});

describe('the market of a trade', () => {
  it('is that of all its fills', () => {
    expect(marketOfTrade(MOVED, trade([T, G1]))).toBe('hardcore');
    expect(marketOfTrade(MOVED, trade([G2, G2 + DAY_MS]))).toBe('main');
    expect(marketOfTrade(market(), trade([T]))).toBe('unknown');
  });

  it('is not known where the fills are on both sides of a move, or one of them is not known', () => {
    expect(marketOfTrade(MOVED, trade([T, G2]))).toBe('unknown');
    expect(marketOfTrade(MOVED, trade([T, T + 40 * MIN]))).toBe('unknown');
    const { ledger } = startTrade(emptyLedger(), { itemId: WHIP, name: 'x', plan: null }, { now: T, id: 't1' });
    const bought = addFill(ledger, 't1', 'buy', { quantity: 1, price: 5 }, { now: T, id: 'a' }).ledger;
    // The sale counts as the purchase does.
    expect(marketOfTrade(MOVED, addFill(bought, 't1', 'sell', { quantity: 1, price: 9 }, { now: G2, id: 'b' }).trade)).toBe('unknown');
    expect(marketOfTrade(MOVED, addFill(bought, 't1', 'sell', { quantity: 1, price: 9 }, { now: G1, id: 'b' }).trade)).toBe('hardcore');
  });

  it('is that of when it was started while nothing was bought', () => {
    expect(marketOfTrade(MOVED, trade([], { createdAt: T }))).toBe('hardcore');
    expect(marketOfTrade(MOVED, trade([], { createdAt: G2 }))).toBe('main');
    // Written down later than it was bought, the fills alone say it.
    expect(marketOfTrade(MOVED, trade([T], { createdAt: G2 }))).toBe('hardcore');
  });

  it('a word for a trade counts for all its fills, whatever was said of one', () => {
    const across = trade([T, G2]);
    const said = (records) => marketOfTrade(withWords(MOVED, records), across);
    expect(said({ t1: word({ period: 'p2' }) })).toBe('main');
    expect(said({ t1: word({ period: 'p1' }), 't1-1': word({ period: 'p2' }) })).toBe('hardcore');
    expect(said({ t1: word({ period: null }) })).toBe('unknown');
    expect(said({ t1: word({ period: 'p9' }) })).toBe('unknown');
    // A word for the one fill that was on the other side.
    expect(said({ 't1-0': word({ period: 'p2' }) })).toBe('main');
  });
});

describe('the records of one market', () => {
  const entries = frozen([typed(YESTERDAY, undefined, 'e1'), typed(TODAY, undefined, 'e2'), typed(TOMORROW, undefined, 'e3')]);
  const offers = frozen([seen(T, T, { id: 'o1' }), seen(T + 40 * MIN, G2, { id: 'o2' }), seen(G2, G2, { id: 'o3' }), unseen(G2, G2, { id: 'o4' })]);
  const ids = ({ entries: ownEntries, offers: ownOffers, aside }) =>
    [ownEntries, ownOffers, aside.entries, aside.offers].map((list) => list.map(({ id }) => id).join(' '));

  it('are told from the others, which stay as they are and in their order', () => {
    expect(ids(onlyMarket(MOVED, 'main', { entries, offers }))).toEqual(['e3', 'o3', 'e1 e2', 'o1 o2 o4']);
    expect(ids(onlyMarket(MOVED, 'hardcore', { entries, offers }))).toEqual(['e1', 'o1', 'e2 e3', 'o2 o3 o4']);
    expect(ids(onlyMarket(MOVED, 'unknown', { entries, offers }))).toEqual(['e2', 'o2 o4', 'e1 e3', 'o1 o3']);
    expect(ids(onlyMain(MOVED, { entries, offers }))).toEqual(['e3', 'o3', 'e1 e2', 'o1 o2 o4']);
    expect(onlyMain(MOVED, { entries, offers }).offers[0]).toBe(offers[2]);
    expect(onlyMain(MOVED, { entries, offers }).aside.entries[0]).toBe(entries[0]);
  });

  // joinCuts() (portfolio/cuts.js) puts the two parts of an offer that was cut together once both are of one market.
  it('a row put together out of two records is of the market of the one it has the id of', () => {
    const first = seen(G1 - 5 * MIN, G1 - 5 * MIN, { id: 'first' });
    const rest = unseen(G2 + MIN, G2 + MIN, { id: 'rest' });
    const row = { ...rest, id: 'first', at: first.at, begun: first.begun };
    const file = withWords(MOVED, { rest: word({ period: 'p1' }, rest) });
    const book = frozen({ entries: [], offers: [first, rest] });
    expect(book.offers.map((offer) => marketOfRecord(file, offer, book))).toEqual(['hardcore', 'hardcore']);
    // By its own times the row is of both periods.
    expect(onlyMarket(file, 'hardcore', { entries: [], offers: [row] }).offers).toEqual([]);
    expect(onlyMarket(file, 'hardcore', { entries: [], offers: [row] }, book).offers).toEqual([row]);
  });

  it('where nothing of a list is put aside it is the same list, each for itself', () => {
    const later = entries.slice(2);
    const result = onlyMain(MOVED, { entries: later, offers });
    expect(result.entries).toBe(later);
    expect(onlyMarket(market(), 'unknown', { entries, offers }).offers).toBe(offers);
    const ledger = { ...emptyLedger(), trades: [trade([G2])] };
    expect(onlyMainTrades(MOVED, ledger).ledger).toBe(ledger);
    expect(result.offers).not.toBe(offers);
    expect(onlyMain(market(), { entries, offers }).aside).toEqual({ entries, offers });
  });

  it('one period main gives back the same arrays', () => {
    const many = Array.from({ length: 10_000 }, (_, index) => index);
    const book = {
      entries: many.map((index) => ({ ...entries[index % 3], id: `e${index}` })),
      offers: many.map((index) => ({ ...offers[index % 4], id: `o${index}` })),
    };
    const ledger = { ...emptyLedger(), trades: many.map((index) => ({ ...trade([T, G2]), id: `t${index}` })) };
    // Words that change nothing are no reason for another list either, however many they are.
    const words = Object.fromEntries(many.slice(0, 400).map((index) => [`gone${index}`, word({ period: 'p1', leftOut: T + index }, seen(index))]));
    for (const file of [MAIN, withWords(MAIN, words)]) {
      // Told by a yes or no, so that a failure does not print all of them.
      const result = onlyMain(file, book);
      expect([result.entries === book.entries, result.offers === book.offers]).toEqual([true, true]);
      expect([result.aside.entries.length, result.aside.offers.length]).toEqual([0, 0]);
      const traded = onlyMainTrades(file, ledger);
      expect([traded.ledger === ledger, traded.aside.length]).toEqual([true, 0]);
    }
  });

  it('the trades of the main game are told from the others', () => {
    const [before, across, after] = [trade([T], { id: 't1' }), trade([T, G2], { id: 't2' }), trade([G2], { id: 't3' })];
    const ledger = frozen({ ...emptyLedger(), trades: [before, across, after] });
    const { ledger: own, aside } = onlyMainTrades(MOVED, ledger);
    expect(own).toEqual({ ...emptyLedger(), trades: [after] });
    expect(own.trades[0]).toBe(after);
    expect(aside).toEqual([before, across]);
    expect(onlyMainTrades(market(), ledger).aside).toEqual(ledger.trades);
  });
});

// The files before and after are those that answer() and undo() of settle.js make.
describe('what the player answers later', () => {
  const NOW = T + 2 * DAY_MS;
  const records = [
    typed(null, NOW - HOUR), typed(YESTERDAY, NOW - HOUR), typed(dayOf(NOW), NOW - MIN), seen(T), unseen(T, NOW - 1), seen(NOW - HOUR, NOW - MIN), fill(NOW - 1),
  ];
  const all = (file) => records.map((record) => marketOfRecord(file, record));
  const eventOf = (kind, before) => ({ id: 'a1', kind, span: { after: NOW, by: NOW }, undone: false, was: { periods: before.periods, lostAt: before.lostAt, asked: before.asked } });
  const saidMoved = (before, to) => market({
    ...before,
    periods: [
      ...before.periods.slice(0, -1), { ...before.periods.at(-1), to: { after: NOW, by: NOW } },
      period({ id: 'n1', market: to, from: { after: NOW, by: NOW }, basis: 'player', last: null }),
    ],
    events: [...before.events, eventOf('said-moved', before)],
    asked: { at: NOW, answer: to, doubt: null },
  });
  const saidAlways = (before, name) => market({
    ...before,
    periods: before.periods.map((one, index) => ({ ...one, market: name, basis: 'player', from: index === 0 ? { ...one.from, after: null } : one.from })),
    lostAt: null,
    events: [...before.events, eventOf('correction', before)],
    asked: { at: NOW, answer: name, doubt: null },
  });
  const undone = (after) => {
    const event = after.events.at(-1);
    return market({ ...after, ...event.was, events: [...after.events.slice(0, -1), { ...event, undone: true }, { id: 'u1', kind: 'undo', span: null, undone: false, was: null }] });
  };

  it('"from now on" changes the market of no earlier record', () => {
    expect(all(MAIN)).toEqual(records.map(() => 'main'));
    expect(all(saidMoved(MAIN, 'hardcore'))).toEqual(all(MAIN));
    expect(all(saidMoved(HARDCORE, 'main'))).toEqual(all(HARDCORE));
    expect(all(saidMoved(MOVED, 'hardcore'))).toEqual(all(MOVED));
    // And what comes after is of the other.
    expect(marketOfRecord(saidMoved(MAIN, 'hardcore'), seen(NOW))).toBe('hardcore');
  });

  it('"it was always so" gives every record that market, those of before a lost file too', () => {
    for (const before of [MOVED, ASKED, LOST, HARDCORE]) expect(all(saidAlways(before, 'main'))).toEqual(records.map(() => 'main'));
  });

  it('taken back, every record has its market back', () => {
    for (const before of [MAIN, HARDCORE, MOVED, ASKED, LOST]) {
      for (const after of [saidMoved(before, 'main'), saidMoved(before, 'hardcore'), saidAlways(before, 'main'), saidAlways(before, 'hardcore')]) {
        expect(all(undone(after))).toEqual(all(before));
        expect(stampOf(undone(after))).toBe(stampOf(before));
        // An answer is news, unless it says what one period had said of all times already.
        const isNews = JSON.stringify(after.periods.map(({ market: name, from }) => [name, from])) !== JSON.stringify(before.periods.map(({ market: name, from }) => [name, from]));
        expect(stampOf(after) !== stampOf(before)).toBe(isNews);
      }
    }
  });
});

describe('stampOf', () => {
  const FULL = market({
    ...MOVED,
    events: [{ id: 'a1', kind: 'left-hardcore', span: GAP, undone: false, was: null }],
    records: { r1: word({ period: 'p1' }), r2: word({ leftOut: T }), r3: word({ period: null, leftOut: T }) },
    save: { xp: 5, day: TODAY, skills: null, other: null, otherDay: null }, names: { x: { last: T, word: null, apart: false } },
  });
  const present = (file, fields) => [...file.periods.slice(0, -1), { ...file.periods.at(-1), ...fields }];
  const stampWith = (fields, file = FULL) => stampOf(market({ ...file, ...fields }));

  it('is a text, the same for the same file and for one that was read again', () => {
    expect(typeof stampOf(FULL)).toBe('string');
    expect(stampOf(FULL)).toBe(stampOf(FULL));
    expect(stampOf(cleanMarket(JSON.parse(JSON.stringify(FULL))).value)).toBe(stampOf(FULL));
    expect(typeof stampOf(market())).toBe('string');
  });

  it('a new sight of the same market leaves it alone, and so does Leave out', () => {
    const same = {
      'a later proof': { periods: present(FULL, { last: T + 5 * DAY_MS }) },
      'a proof of what the player said': { periods: present(FULL, { basis: 'player' }) },
      'the save': { save: { ...FULL.save, xp: 6 }, isSaveSeen: true },
      'a name': { names: { ...FULL.names, y: { last: T, word: T, apart: true } }, claimed: { name: 'y', at: T, before: null } },
      'another save': { strangeAt: T },
      'an answer that settled nothing': { asked: { at: T, answer: 'unsure', doubt: 'moved' } },
      'a judgement': { judgedAt: T, heard: { table: 'main', at: T } },
      'an event': { events: [] },
      'left out': { records: sayLeftOut(FULL, seen(T, T, { id: 'r9' }), T).records },
      'left out later': { records: sayLeftOut(FULL, seen(T, T, { id: 'r2' }), T + MIN).records },
      'left out beside a word about its period': { records: sayLeftOut(FULL, seen(T, T, { id: 'r1' }), T).records },
      'not left out any more': { records: sayLeftOut(FULL, seen(T, T, { id: 'r3' }), null).records },
    };
    for (const [what, fields] of Object.entries(same)) {
      expect(market({ ...FULL, ...fields }), what).not.toEqual(FULL);
      expect(stampWith(fields), what).toBe(stampOf(FULL));
    }
  });

  it('another market, another period and another word give another one', () => {
    const { r1, ...withoutR1 } = FULL.records;
    const other = {
      'another market now': { periods: present(FULL, { market: 'hardcore' }) },
      'a market nobody knows': { periods: present(FULL, { market: null }) },
      'another market before': { periods: [{ ...FULL.periods[0], market: 'main' }, FULL.periods[1]] },
      'one that began at another time': { periods: [{ ...FULL.periods[0], from: { after: T - DAY_MS, by: T } }, FULL.periods[1]] },
      'another gap': { periods: courseOf(['hardcore'], ['main', { after: G1, by: G2 + 1 }]) },
      'a gap that began earlier': { periods: courseOf(['hardcore'], ['main', { after: G1 - 1, by: G2 }]) },
      'another period': { periods: courseOf(['hardcore'], ['main'], ['main', { after: G2 + HOUR, by: G2 + DAY_MS }]) },
      'one that has ended': { periods: present(FULL, { to: { after: G2 + HOUR, by: G2 + DAY_MS } }) },
      'the exchange was watched': { periods: present(FULL, { watchedAt: G2 + 10 * MIN }) },
      'the same period under another id': { periods: [{ ...FULL.periods[0], id: 'q1' }, FULL.periods[1]] },
      'another word': { records: { ...FULL.records, r1: { ...r1, period: 'p2' } } },
      'a word that it is not known': { records: { ...FULL.records, r1: { ...r1, period: null } } },
      'one more word': { records: { ...FULL.records, r4: r1 } },
      'one word less': { records: withoutR1 },
      'two records that are one offer': { cuts: [['r6', 'r5']] },
      'two others that are': { cuts: [['r7', 'r5']] },
      'the same word about another record': { records: { ...withoutR1, r5: r1 } },
    };
    const stamps = Object.entries(other).map(([what, fields]) => [what, stampWith(fields)]);
    for (const [what, stamp] of stamps) expect(stamp, what).not.toBe(stampOf(FULL));
    // And no two of them alike.
    expect(new Set(stamps.map(([, stamp]) => stamp)).size).toBe(stamps.length);

    // A period whose follower is gone says until when it reached.
    const [until, longer] = [GAP, { after: G1, by: G2 + 1 }].map((to) => market({ periods: [period({ to })] }));
    expect(marketOfRecord(until, seen(T, G1))).toBe('main');
    expect(stampOf(until)).not.toBe(stampOf(longer));
  });

  it('a wrong clock gives another one only where it can change the market of a record', () => {
    const OFF = { after: T + 10 * DAY_MS, by: T + 11 * DAY_MS };
    for (const file of [MOVED, ASKED, LOST]) {
      const stamp = stampWith({ clockOff: [OFF] }, file);
      expect(stamp).not.toBe(stampOf(file));
      // It goes on being wrong: records of the time since say nothing any more either.
      expect(stampWith({ clockOff: [{ ...OFF, by: OFF.by + MIN }] }, file)).not.toBe(stamp);
      expect(stampWith({ clockOff: [{ ...OFF, after: OFF.after - MIN }] }, file)).not.toBe(stamp);
      // It was wrong a second time.
      const again = { after: OFF.by + DAY_MS, by: OFF.by + 2 * DAY_MS };
      expect(stampWith({ clockOff: [OFF, again] }, file)).not.toBe(stamp);
    }
    const lostTwice = market({ periods: courseOf([null, { after: T, by: T }]) });
    for (const file of [MAIN, HARDCORE, market(), market({ periods: courseOf(['main'], ['main']) }), market({ periods: courseOf([null]) }), lostTwice]) {
      expect(stampWith({ clockOff: [OFF] }, file)).toBe(stampOf(file));
    }
  });

  // An ordinary main has one period, and it is watched for ten minutes in the first evening.
  it('that the exchange was watched is nothing new where there is one market', () => {
    expect(stampOf(market({ periods: courseOf(['main', null, { watchedAt: T }]) }))).toBe(stampOf(MAIN));
  });

  it('is short however much was said, and another one for each word', () => {
    const many = Object.fromEntries(Array.from({ length: 5_000 }, (_, index) => [`a rather long name of a record, number ${index}`, word({ period: 'p1' })]));
    expect(stampOf(withWords(MOVED, many)).length).toBeLessThan(50);
    // Ids are made at random, and so many of them would give a name of 32 bits alone twice.
    const { between } = randomOf(1);
    const [said, count] = [word({ period: 'p1' }), 200_000];
    const stamps = new Set();
    for (let index = 0; index < count; index += 1) {
      const id = `${index}-${between(0, 2 ** 31)}`;
      stamps.add(stampOf({ ...MOVED, records: { [id]: said } }));
    }
    expect(stamps.size).toBe(count);
  });
});

describe('what the player left out', () => {
  const offer = seen(T, G1);

  it('is kept with the time and with what it is about', () => {
    const file = sayLeftOut(MAIN, offer, G2);
    expect(file).toStrictEqual({ ...MAIN, records: { o1: { leftOut: G2, about: { side: 'buy', itemId: WHIP, price: 2_000_000, total: 1, at: T } } } });
    expect(leftOutAt(file, { ...offer, counted: 'no' })).toBe(G2);
    // It is what a file holds.
    expect(cleanMarket(JSON.parse(JSON.stringify(file)))).toStrictEqual({ value: file, dropped: 0 });
  });

  it('keeps the word about its period, and the other way round', () => {
    const said = withWords(MOVED, { o1: word({ period: null }), o2: word({ period: 'p2' }) });
    const out = sayLeftOut(said, offer, G2);
    expect(out.records).toStrictEqual({ o1: { period: null, leftOut: G2, about: aboutOf(offer) }, o2: said.records.o2 });
    expect(out.records.o2).toBe(said.records.o2);
    expect(marketOfRecord(out, offer)).toBe('unknown');
    expect(sayLeftOut(out, offer, null)).toStrictEqual(said);
  });

  it('names what the offer is now, and the time it was left out last', () => {
    const file = sayLeftOut(MAIN, offer, G2);
    const changed = { ...offer, listed: 2_100_000, total: 3, at: T - HOUR };
    expect(sayLeftOut(file, changed, G2).records.o1).toStrictEqual({ leftOut: G2, about: { side: 'buy', itemId: WHIP, price: 2_100_000, total: 3, at: T - HOUR } });
    expect(sayLeftOut(file, offer, G2 + MIN).records.o1).toStrictEqual({ ...file.records.o1, leftOut: G2 + MIN });
  });

  it('taken back, nothing is left of it', () => {
    const file = sayLeftOut(withWords(MAIN, { o2: word({ period: 'p1' }) }), offer, G2);
    expect(sayLeftOut(file, offer, null).records).toStrictEqual({ o2: file.records.o2 });
    expect(sayLeftOut(sayLeftOut(MAIN, offer, G2), offer, null)).toStrictEqual(MAIN);
  });

  it('is the same file where nothing changes', () => {
    const file = sayLeftOut(MAIN, offer, G2);
    expect(sayLeftOut(file, offer, G2)).toBe(file);
    expect(sayLeftOut(file, { ...offer, done: 1, lastAt: G2 }, G2)).toBe(file);
    expect(sayLeftOut(MAIN, offer, null)).toBe(MAIN);
    const said = withWords(MAIN, { o1: word({ period: 'p1' }) });
    expect(sayLeftOut(said, { ...offer, total: 5 }, null)).toBe(said);
    // What is no time says nothing. A file with it would lose the word when it is read again.
    for (const at of [undefined, NaN, -1, 1.5, 'x', Infinity, 9e15]) expect(sayLeftOut(file, offer, at), String(at)).toBe(file);
    for (const none of [undefined, null, {}, { ...offer, id: '' }, { ...offer, id: 5 }]) {
      for (const at of [G2, null]) expect(sayLeftOut(file, none, at)).toBe(file);
    }
  });

  // The same offer written down anew after a login looks like the one that was left out. Whether that is left out too is for
  // repeats.js to say. What the player says of the new one must not touch the word about the old, nor the other way round.
  it('is a word about that record alone, however much another looks like it', () => {
    const file = sayLeftOut(MAIN, offer, G2);
    const again = seen(T + MIN, G2, { id: 'o2' });
    const book = bookOf({ ...offer, counted: 'no' }, again);
    expect(wordOf(file, again, book)).toBeNull();
    expect(leftOutAt(file, again, book)).toBeNull();
    expect(sayLeftOut(file, again, null)).toBe(file);
    const both = sayLeftOut(file, again, G2 + MIN);
    expect(both.records.o1).toBe(file.records.o1);
    expect(leftOutAt(both, { ...again, counted: 'no' }, book)).toBe(G2 + MIN);
    expect(leftOutAt(both, { ...offer, counted: 'no' }, book)).toBe(G2);
  });

  // The two books of an account were joined, and the id a word was said of is gone.
  it('leaves the market as it is, also where that is known from a word under an id that is gone', () => {
    const file = withWords(MOVED, { gone: word({ period: 'p2' }, offer) });
    const book = bookOf(offer);
    expect(marketOfRecord(file, offer, book)).toBe('main');
    const out = sayLeftOut(file, offer, G2);
    expect(marketOfRecord(out, offer, book)).toBe('main');
    expect(stampOf(out)).toBe(stampOf(file));
    expect(marketOfRecord(sayLeftOut(out, offer, null), offer, book)).toBe('main');
  });

  // Two running offers alike, and a word about the first. Its price is changed in the game, and then it is left out: the word
  // is now about another price, and the second offer looks like nothing the player spoke of.
  it('changes the market of no other record, also where the offer asks another price by now', () => {
    const [first, second] = [0, 1].map((slot) => unseen(G2, G2, { id: `o${slot + 1}`, slot, state: 'running', inSlot: true, closedAt: null }));
    const file = withWords(MOVED, { o1: word({ period: 'p2' }, first) });
    const changed = { ...first, listed: 2_100_000 };
    const book = bookOf(changed, second);
    const out = sayLeftOut(file, changed, G2 + MIN);
    expect(out.records.o1.about.price).toBe(2_100_000);
    expect(stampOf(out)).toBe(stampOf(file));
    for (const [offer2, name] of [[changed, 'main'], [second, 'unknown']]) {
      expect([file, out].map((one) => marketOfRecord(one, offer2, book))).toEqual([name, name]);
    }
  });

  it('is found again after the id is gone', () => {
    const file = withWords(MAIN, { gone: word({ leftOut: G2 }, offer) });
    const out = { ...offer, counted: 'no' };
    expect(leftOutAt(file, out, bookOf(out))).toBe(G2);
    // Also where the record has a word of its own about its period: the one must not cost the other.
    expect(leftOutAt(withWords(MAIN, { ...file.records, o1: word({ period: 'p1' }) }), out, bookOf(out))).toBe(G2);
    // Of two that fit nobody knows which it is.
    const two = withWords(MAIN, { ...file.records, lost: word({ leftOut: G2 + MIN }, offer) });
    expect(leftOutAt(two, out, bookOf(out))).toBe(MAIN.periods[0].from.by);
    // One that may as well be about another offer gives its time all the same. That is too late at worst, and then a record
    // counts and is seen. The time of the first period can be too early, and then a purchase is gone from the sums.
    expect(leftOutAt(file, out, bookOf(out, seen(T, G1, { id: 'o2', slot: 1 })))).toBe(G2);
    // So does one of which nobody can say whether its record is gone.
    expect(leftOutAt(file, out)).toBe(G2);
  });

  it('the version before left it out: the time of the first period', () => {
    const out = { ...offer, counted: 'no' };
    expect(leftOutAt(MAIN, out)).toBe(T - 30 * DAY_MS);
    expect(leftOutAt(MOVED, out)).toBe(T - 30 * DAY_MS);
    expect(leftOutAt(LOST, out)).toBe(T + 10 * MIN);
    // A word about its period is none about that.
    expect(leftOutAt(withWords(MAIN, { o1: word({ period: 'p1' }) }), out)).toBe(T - 30 * DAY_MS);
    // Without a period nobody knows.
    expect(leftOutAt(market(), out)).toBeNull();
    expect(leftOutAt(withWords(market(), { o1: word({ leftOut: G2 }) }), out)).toBe(G2);
  });

  // The notes of the version before told of Hardcore Worlds. So a period was put before the first one, and it begins with a
  // sight from days before anything was left out (earlierHardcore() in settle.js).
  it('the version before left it out: not the time of a sight out of its notes', () => {
    const settledAt = T;
    const [firstSight, lastSight] = [T - 3 * DAY_MS, T - 2 * DAY_MS];
    const settled = market({ periods: [period({ from: { after: null, by: settledAt }, last: settledAt })] });
    const span = { after: lastSight, by: settledAt };
    const event = { id: 'a1', kind: 'left-hardcore', span, undone: false, was: { periods: settled.periods, lostAt: null, asked: null } };
    const file = market({
      periods: [
        period({ id: 'n1', market: 'hardcore', from: { after: null, by: firstSight }, to: span, last: lastSight }),
        period({ market: null, from: span, last: null }),
      ],
      events: [event],
    });
    // The older of two rows was left out while both were there. By the time of that old sight the newer one would go with it.
    const older = seen(T - DAY_MS, T - DAY_MS, { id: 'a', counted: 'no', closedAt: T - DAY_MS + HOUR });
    const newer = unseen(older.closedAt + 40_000, undefined, { id: 'b' });
    for (const one of [settled, file]) {
      expect(leftOutAt(one, older)).toBe(settledAt);
      expect([...repeatsOf([older, newer], { leftOutAt: (offer2) => leftOutAt(one, offer2, bookOf(older, newer)) })]).toEqual([]);
    }
    // It stays that time, whatever is answered after it.
    const said = { id: 'a2', kind: 'correction', span: { after: G1, by: G1 }, undone: false, was: { periods: file.periods, lostAt: null, asked: null } };
    expect(leftOutAt(market({ ...file, events: [event, said] }), older)).toBe(settledAt);
    // Where the oldest event was damaged nobody knows it any more.
    expect(leftOutAt(market({ ...file, events: [{ ...event, was: null }, said] }), older)).toBeNull();
    expect(leftOutAt(market({ ...file, events: [{ ...event, was: { ...event.was, periods: [] } }] }), older)).toBeNull();
  });

  it('one that is not left out was left out at no time', () => {
    for (const counted of ['auto', 'yes']) expect(leftOutAt(MAIN, { ...offer, counted })).toBeNull();
  });
});

// --- made-up courses -----------------------------------------------------------------------------

function randomOf(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const between = (low, high) => low + Math.floor(next() * (high - low + 1));
  return { between, chance: (part) => next() < part, pick: (list) => list[between(0, list.length - 1)] };
}

const MARKET_NAMES = ['main', 'hardcore'];

// A character whose true course is known, the periods GearScape makes of what it sees of that, and records of both. The truth
// and the reading of it are worked out apart from each other.
function courseWithTruth(seed) {
  const { between, chance, pick } = randomOf(seed);
  const START = T - 40 * DAY_MS;
  const steps = Array.from({ length: between(0, 3) }, () => between(1, 78)).sort((a, b) => a - b).filter((day, index, all) => day !== all[index - 1]);
  // Each move lies between the last sight of the one market and the first of the next.
  const moves = steps.map((day) => {
    const at = START + day * DAY_MS;
    return chance(0.2) ? { at, after: at, by: at } : { at, after: at - between(1, 6 * HOUR), by: at + between(1, 6 * HOUR) };
  });
  const markets = [pick(MARKET_NAMES), ...moves.map(() => pick(MARKET_NAMES))];
  const isLost = moves.length > 0 && chance(0.4);
  const truly = (time) => markets[moves.filter(({ at }) => time >= at).length];
  // After a lost file the first period is the one after the first move, and nobody knows what was before.
  const known = markets.map((name, index) => ({ name, move: moves[index - 1] })).slice(isLost ? 1 : 0);

  // For a while the clock was wrong: everything written down then has another time than it was. In every other such course that
  // was around a move, and one end of it or both were written down then.
  const wrongMove = moves.length > 0 && chance(0.5) ? pick(moves) : null;
  const offAt = wrongMove === null ? START + 90 * DAY_MS + between(0, DAY_MS) : wrongMove.at + between(-6 * HOUR, 6 * HOUR);
  const shift = chance(0.5) ? between(-90, 90) * DAY_MS + between(0, HOUR) : between(-12 * HOUR, 12 * HOUR);
  const off = chance(0.5) ? { from: offAt, until: offAt + between(1, 2 * DAY_MS), shift } : null;
  const isOff = (time) => off !== null && time >= off.from && time <= off.until;
  const written = (time) => (isOff(time) ? time + off.shift : time);
  const clockOff = off === null ? [] : [{ after: off.from + off.shift, by: off.until + off.shift }];

  // As settle.js writes them: a span begins with the earlier of its two times, and no period ends before it begins.
  const spans = new Map([[undefined, { after: null, by: START }]]);
  let latest = START;
  for (const move of moves) {
    const [one, other] = [written(move.after), written(move.by)];
    latest = Math.max(one, other, latest);
    spans.set(move, { after: Math.min(one, other), by: latest });
  }
  const watches = known.map(({ move }, index) => {
    const watched = (move?.by ?? START) + between(10 * MIN, 10 * DAY_MS);
    return chance(0.7) && watched < (known[index + 1]?.move.after ?? Infinity) ? watched : null;
  });
  const periods = known.map(({ name, move }, index) => {
    const next = known[index + 1]?.move;
    return period({
      id: `p${index}`, market: name, from: { ...spans.get(move) }, to: next === undefined ? null : { ...spans.get(next) },
      watchedAt: watches[index] === null ? null : written(watches[index]),
    });
  });

  // The earliest an offer can have begun that was there at its first sight: where nobody watched, in the period before.
  const earliest = (time) => {
    for (let index = moves.length - 1; index >= 0; index -= 1) {
      if (time < moves[index].by) continue;
      const watched = watches[index + (isLost ? 0 : 1)];
      if (watched !== null && watched < time) return moves[index].at;
    }
    return START - 10 * DAY_MS;
  };

  const records = [];
  const isSight = (time) => moves.every(({ after, by }) => time <= after || time >= by);
  for (let index = 0; index < 60; index += 1) {
    // really: the moments something was bought or sold. Many of them lie close to a time of a wrong clock.
    const time = off !== null && chance(0.3) ? between(off.from - DAY_MS, off.until + DAY_MS) : START + between(0, 95 * DAY_MS);
    const kind = pick(['entry', 'offer', 'fill', 'edge']);
    if (kind === 'entry') {
      const typedAt = time + between(0, 5 * DAY_MS);
      const recordedAt = written(typedAt);
      // The app takes no day that lies ahead of its clock. Typed as "yesterday", it is the day which that clock has for it.
      const told = isOff(typedAt) && chance(0.5) ? time + off.shift : time;
      const day = [dayOf(told), dayOf(recordedAt)].sort()[0];
      records.push({ record: { ...typed(null), id: `r${index}`, recordedAt, day: chance(0.3) ? null : day }, really: [time] });
    } else if (kind === 'fill') {
      records.push({ record: { id: `r${index}`, seq: 1, quantity: 1, price: 5, at: written(time) }, really: [time] });
    } else {
      const first = kind === 'edge' && moves.length > 0 ? pick(moves.flatMap(({ after, by }) => [after, by])) : time;
      const last = first + (chance(0.5) ? 0 : between(1, 3 * DAY_MS));
      if (!isSight(first) || !isSight(last)) continue;
      const at = written(first);
      // The book ends an offer at a change of market. By a clock that went back it could not tell when this one last grew.
      if (written(last) < at && truly(first) !== truly(last)) continue;
      const begun = chance(0.5);
      const really = [begun ? first : between(Math.min(earliest(first), first), first), last];
      records.push({ record: seen(at, Math.max(at, written(last)), { id: `r${index}`, begun }), really });
    }
  }
  return { file: cleanMarket(market({ periods, clockOff })), truly, records };
}

describe('made-up characters whose true course is known', () => {
  // The one thing that must never happen is a market that is told and is not the one.
  it('a market that comes out is the true one of every part of the record', () => {
    const counts = { main: 0, hardcore: 0, unknown: 0 };
    for (let seed = 1; seed <= 1_500; seed += 1) {
      const { file, truly, records } = courseWithTruth(seed);
      expect(file.dropped).toBe(0);
      for (const { record, really } of records) {
        const told = marketOfRecord(file.value, record);
        counts[told] += 1;
        if (told !== 'unknown' && really.some((time) => truly(time) !== told)) {
          expect.fail(`seed ${seed}: ${told} for ${JSON.stringify(record)}, which was ${really.map(truly).join(' and ')} in ${JSON.stringify(file.value.periods)}`);
        }
      }
    }
    // Most of them can be told, of both markets, and some cannot.
    expect(counts.main).toBeGreaterThan(20_000);
    expect(counts.hardcore).toBeGreaterThan(20_000);
    expect(counts.unknown).toBeGreaterThan(5_000);
  });

  it('the stamp is another one wherever the market of a record is', () => {
    let changed = 0;
    for (let seed = 1; seed <= 400; seed += 1) {
      const { between, pick } = randomOf(seed + 10_000);
      const { file: { value }, records } = courseWithTruth(seed);
      const index = between(0, value.periods.length - 1);
      const one = value.periods[index];
      const withPeriod = (fields) => ({ ...value, periods: value.periods.map((other) => (other === one ? { ...one, ...fields } : other)) });
      const id = pick(records).record.id;
      const others = [
        withPeriod({ market: pick(['main', 'hardcore', null]) }),
        withPeriod({ watchedAt: pick([null, one.from.by + between(0, 20 * DAY_MS)]) }),
        withPeriod({ from: { after: one.from.after === null ? one.from.by : null, by: one.from.by } }),
        { ...value, periods: value.periods.slice(1) },
        { ...value, periods: value.periods.slice(0, -1) },
        { ...value, records: { [id]: word({ period: pick([null, ...value.periods.map((other) => other.id)]) }) } },
        { ...value, clockOff: [] },
        { ...value, clockOff: [{ after: T, by: T + between(0, 30 * DAY_MS) }] },
        { ...value, clockOff: [...value.clockOff, { after: one.from.by, by: one.from.by + between(0, DAY_MS) }] },
      ];
      const told = (file) => [...records.map(({ record }) => marketOfRecord(file, record)), marketNow(file)].join();
      for (const other of others) {
        if (told(other) === told(value)) continue;
        changed += 1;
        expect(stampOf(other), `seed ${seed}`).not.toBe(stampOf(value));
      }
    }
    expect(changed).toBeGreaterThan(500);
  });

  it('whatever a file held, no function throws or answers something that is no market, and none makes a main of it', () => {
    const odd = [undefined, null, 0, -1, NaN, 'x', '', T, G1, G2, {}, [], 'main', 'p1', true];
    let kept = 0;
    for (let seed = 1; seed <= 3_000; seed += 1) {
      const { between, chance, pick } = randomOf(seed);
      const or = (value) => (chance(0.07) ? pick(odd) : value);
      const span = () => or({ after: or(pick([null, T, G1])), by: or(pick([G1, G2])) });
      // No period of the main game is in any of these files.
      const periods = Array.from({ length: between(0, 4) }, (_, index) => or({
        ...period(), id: or(`p${index}`), market: or(pick(['hardcore', null, 'other'])), from: span(), to: pick([null, span()]), watchedAt: or(G2),
      })).map((one) => (one?.market === 'main' ? { ...one, market: null } : one));
      const about = or(aboutOf(seen(or(T))));
      const { value } = cleanMarket({
        ...emptyMarket(), periods, clockOff: or([span(), span()]),
        events: or(chance(0.5) ? [] : [{ id: 'a1', kind: 'doubt', span: null, undone: false, was: or({ periods: or(periods.slice(0, 1)), lostAt: null, asked: null }) }]),
        records: or({ o1: or({ period: or('p1'), leftOut: or(T), about }), t1: or({ period: or('p0'), about }), gone: or({ period: or(null), about }) }),
      });
      kept += value.periods.length;
      const offer = seen(or(T), or(G2), { begun: or(false), counted: or('no'), id: or('o1'), listed: or(2_000_000) });
      const entry = { ...typed(null), recordedAt: or(T), day: or(TODAY) };
      const book = pick([undefined, { entries: [entry], offers: [offer] }, { entries: [], offers: [offer, { ...offer, id: 'o2' }] }]);
      const told = [offer, entry, { ...fill(T), at: or(G1) }, or(offer)].map((record) => marketOfRecord(value, record, book));
      told.push(marketOfTrade(value, { ...trade([T]), createdAt: or(T), sells: or([]) ?? undefined, buys: chance(0.5) ? [] : [{ id: 'x', at: or(T) }] }));
      for (const one of told) expect(MARKETS.includes(one) && one !== 'main', `seed ${seed}: ${one}`).toBe(true);

      const { entries, offers, aside } = onlyMain(value, { entries: [entry], offers: [offer] }, book);
      expect([entries, offers, aside]).toEqual([[], [], { entries: [entry], offers: [offer] }]);
      expect(typeof stampOf(value)).toBe('string');
      const at = leftOutAt(value, offer, book);
      expect(at === null || Number.isSafeInteger(at), `seed ${seed}: ${at}`).toBe(true);
      expect(wordOf(value, offer, book)).not.toBe(undefined);
      expect(sayLeftOut(value, offer, or(T))).toBeTypeOf('object');
    }
    expect(kept).toBeGreaterThan(1_000);
  });
});

describe('wordsOf', () => {
  const COUNT = 400;
  // As many offers as that in one slot, each of another price, and a word for each. Every other one lost the id its word was said of.
  const offers = Array.from({ length: COUNT }, (_, index) => seen(T + index * HOUR, T + index * HOUR, { id: `o${index}`, listed: 1_000_000 + index, counted: 'no' }));
  const saidOf = ({ side, itemId, listed: price, total, at }) => ({ leftOut: at + MIN, about: { side, itemId, price, total, at } });
  const records = Object.fromEntries(offers.map((offer, index) => [index % 2 === 0 ? offer.id : `gone${index}`, saidOf(offer)]));
  const book = { entries: [], offers };

  it('says of every record what wordOf() and leftOutAt() say of it', () => {
    const file = withWords(MOVED, records);
    const words = wordsOf(file, book);
    for (const offer of offers) {
      expect(words.wordOf(offer)).toBe(wordOf(file, offer, book));
      expect(words.wordOf(offer)).not.toBeNull();
      expect(words.leftOutAt(offer)).toBe(offer.at + MIN);
    }
    for (const other of [typed(null), trade([T]), seen(T, T, { id: 'x', side: 'sell' }), null]) expect(words.wordOf(other)).toBeNull();
  });

  // The book of a player who corrects much grows without a limit, and Bank asks about every offer of it each time it is opened.
  it('goes through the words once, however many records it is asked about', () => {
    let [listed, looked] = [0, 0];
    const counted = Object.fromEntries(Object.entries(records).map(([id, word]) => [id, { leftOut: word.leftOut, get about() { looked += 1; return word.about; } }]));
    const file = { ...MOVED, records: new Proxy(counted, { ownKeys: (target) => { listed += 1; return Reflect.ownKeys(target); } }) };
    const words = wordsOf(file, book);
    for (const offer of offers) expect(words.leftOutAt(offer)).toBe(offer.at + MIN);
    expect(listed).toBeLessThanOrEqual(2);
    expect(looked).toBeLessThan(10 * COUNT);
  });
});

describe('the records of these tests', () => {
  it('are such as a book holds', () => {
    const book = { entries: [typed(null), typed(TODAY, undefined, 'e2')], offers: [seen(T), unseen(G2, G2 + HOUR, { id: 'o2' })], marks: {} };
    expect(cleanBook(JSON.parse(JSON.stringify(book)))).toStrictEqual({ book, dropped: 0 });
  });
});
