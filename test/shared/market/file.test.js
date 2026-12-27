import { describe, expect, it } from 'vitest';
import {
  MARKET_VERSION, cleanMarket, contradicts, emptyMarket, hidesLoss, isClockOff, isWholeMarket, joinMarkets, marketNow, noteClockOff, noteCuts,
  oneCharacter,
} from '../../../src/shared/market/file.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const T = Date.UTC(2026, 11, 27, 12);
// A character that left Hardcore Worlds was last seen there at the one, and first seen elsewhere at the other.
const GAP = Object.freeze({ after: T + 10 * MIN, by: T + 70 * MIN });

const SAVE = Object.freeze({ xp: 91_000_000, day: '2026-12-27', skills: { attack: 13_034_431 }, other: null, otherDay: null });
const ABOUT = Object.freeze({ side: 'buy', itemId: 4151, price: 2_000_000, total: 1, at: T - HOUR });

const period = (fields = {}) => ({
  id: 'p1', market: 'main', life: 1, from: { after: null, by: T }, to: null, basis: 'seen', last: T, watchedAt: null, ...fields,
});
const event = (fields = {}) => ({ id: 'e1', kind: 'correction', span: null, undone: false, was: null, ...fields });
const market = (fields = {}) => ({ ...emptyMarket(), ...fields });
const throughAFile = (value) => JSON.parse(JSON.stringify(value));
const read = (raw) => cleanMarket(throughAFile(raw));

// Nothing given to these functions may be changed in place.
function frozen(value) {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}

// The example of the plan: an ordinary main.
const MAIN = frozen(market({
  periods: [period()],
  save: SAVE,
  isSaveSeen: true,
  names: { 'test main': { last: T, word: null, apart: false } },
  judgedAt: T,
  heard: { table: 'main', at: T },
}));

const HARDCORE = frozen(market({
  periods: [period({ market: 'hardcore', last: T + HOUR, watchedAt: T + 10 * MIN })],
  save: { xp: 2_000_000, day: '2026-12-27', skills: null, other: null, otherDay: null },
  isSaveSeen: true,
  names: { 'test hc': { last: T + HOUR, word: null, apart: false } },
  judgedAt: T + HOUR,
  heard: { table: 'hardcoreWorlds', at: T + HOUR },
}));

const HARDCORE_BEFORE = frozen({ periods: [period({ market: 'hardcore', last: T + 10 * MIN })], lostAt: null, asked: null });

const WRITTEN = {
  'an ordinary main': MAIN,
  'Hardcore Worlds by proof': HARDCORE,
  'chosen by the player': market({
    periods: [period({ basis: 'player', last: null })],
    asked: { at: T, answer: 'main', doubt: null },
  }),
  'corrected': market({
    periods: [period({ basis: 'player' })],
    events: [event({ was: HARDCORE_BEFORE })],
    asked: { at: T + HOUR, answer: 'main', doubt: null },
  }),
  'moved and answered': market({
    periods: [
      period({ market: 'hardcore', to: GAP, last: GAP.after }),
      period({ id: 'p2', from: GAP, basis: 'player', last: null }),
    ],
    events: [
      event({ kind: 'left-hardcore', span: GAP, was: HARDCORE_BEFORE }),
      event({ id: 'e2', kind: 'doubt', span: { after: null, by: T + 2 * HOUR }, undone: true, was: { ...HARDCORE_BEFORE, lostAt: T, asked: { at: T, answer: 'unsure', doubt: 'moved' } } }),
      event({ id: 'e3', kind: 'said-moved', span: GAP }),
      event({ id: 'e4', kind: 'undo' }),
    ],
    asked: { at: T + 2 * HOUR, answer: 'main', doubt: 'moved' },
  }),
  'two names, one with a word': market({
    ...MAIN,
    names: { 'test main': { last: T, word: null, apart: false }, 'old name': { last: null, word: T - DAY, apart: true } },
    claimed: { name: 'old name', at: T - DAY, before: { xp: 5_000_000, day: '2026-12-20', skills: null, other: 60_000_000, otherDay: '2026-12-19' } },
    strangeAt: T - 2 * DAY,
  }),
  'a save that nothing proved': market({
    ...MAIN,
    guess: { before: { xp: 5_000_000, day: '2026-12-20', skills: { attack: 5_000_000 }, other: null, otherDay: null } },
  }),
  'a first save that nothing proved': market({ ...MAIN, guess: { before: null } }),
  'a word that took the place of a save that nothing proved': market({
    ...MAIN, claimed: { name: 'x', at: T, before: { ...SAVE }, guess: { before: null } },
  }),
  'a lost file': market({
    periods: [period({ from: { after: T - HOUR, by: T }, basis: 'player', last: null })],
    asked: { at: T, answer: 'hardcore', doubt: 'said-hardcore' },
    lostAt: T - HOUR,
  }),
  'words about records': market({
    ...MAIN,
    records: {
      r1: { period: 'p1', about: ABOUT },
      r2: { period: null, about: { ...ABOUT, side: 'sell' } },
      r3: { leftOut: T, about: ABOUT },
      r4: { period: 'gone', leftOut: T + MIN, about: { side: null, itemId: 4151, price: null, total: null, at: null } },
      r5: { about: ABOUT },
    },
  }),
  'offers that a change of market cut': market({
    ...MAIN,
    // One that was cut twice is the rest of one and the first of another.
    cuts: [['r2', 'r1'], ['r3', 'r2'], ['r9', 'r8']],
  }),
  'a clock that was wrong': market({
    ...MAIN,
    clockOff: [{ after: T - DAY, by: T - DAY }, { after: T - HOUR, by: T }],
  }),
};

describe('an empty market file', () => {
  it('has every field of the file, with nothing in it', () => {
    expect(emptyMarket()).toStrictEqual({
      periods: [], events: [], records: {}, cuts: [], save: null, isSaveSeen: false, guess: null, names: {}, claimed: null,
      strangeAt: 0, asked: null, lostAt: null, judgedAt: null, heard: null, clockOff: [],
    });
    expect(MARKET_VERSION).toBe(1);
  });

  it('is a new one each time, so that filling one fills no other', () => {
    const one = emptyMarket();
    one.periods.push(period());
    one.names.x = {};
    one.cuts.push(['r2', 'r1']);
    one.clockOff.push({ after: T, by: T });
    expect(emptyMarket()).toStrictEqual(market());
  });

  it('says of no market that the character plays in it', () => {
    expect(marketNow(emptyMarket())).toBe('unknown');
  });
});

describe('the outer form of a market file', () => {
  it('has its lists and its tables', () => {
    expect(isWholeMarket(emptyMarket())).toBe(true);
    expect(isWholeMarket({ version: 1, accountId: 'x', ...MAIN })).toBe(true);
    // One that names no cut and no wrong clock says that there was none.
    expect(isWholeMarket({ periods: [], events: [], records: {}, names: {} })).toBe(true);
    expect(isWholeMarket({ ...emptyMarket(), cuts: null, clockOff: null })).toBe(true);
  });

  it.each([
    ['no list of periods', { events: [], records: {}, names: {} }],
    ['no list of events', { periods: [], records: {}, names: {} }],
    ['a table for its periods', { periods: {}, events: [], records: {}, names: {} }],
    ['no words about records', { periods: [], events: [], names: {} }],
    ['a list for its words about records', { periods: [], events: [], records: [], names: {} }],
    ['no names', { periods: [], events: [], records: {} }],
    ['nothing for its names', { periods: [], events: [], records: {}, names: null }],
    ['a table for its cuts', { ...emptyMarket(), cuts: { r2: 'r1' } }],
    ['a word for its cuts', { ...emptyMarket(), cuts: 'r1' }],
    ['a table for the times its clock was wrong', { ...emptyMarket(), clockOff: { after: T, by: T } }],
    ['a time for the times its clock was wrong', { ...emptyMarket(), clockOff: T }],
  ])('is not that of a file with %s', (_label, raw) => {
    expect(isWholeMarket(raw)).toBe(false);
  });

  it('is that of nothing but a file', () => {
    for (const raw of [undefined, null, 7, 'x', [], true]) expect(isWholeMarket(raw), String(raw)).toBe(false);
  });
});

describe('what is written is read again', () => {
  it.each(Object.entries(WRITTEN))('%s', (_label, file) => {
    expect(read(file)).toStrictEqual({ value: file, dropped: 0 });
    // Beside the version and the account of its file.
    expect(read({ version: MARKET_VERSION, accountId: '4821973650127784531', ...file })).toStrictEqual({ value: file, dropped: 0 });
  });

  it('with its fields in the order of an empty one', () => {
    const shuffled = Object.fromEntries(Object.entries(WRITTEN['moved and answered']).reverse());
    expect(Object.keys(read(shuffled).value)).toEqual(Object.keys(emptyMarket()));
  });

  it('is not changed by being read', () => {
    for (const file of Object.values(WRITTEN)) expect(() => cleanMarket(frozen(throughAFile(file)))).not.toThrow();
  });
});

describe('cleanMarket', () => {
  it('reads anything that is no market file as an empty one', () => {
    for (const raw of [undefined, null, 7, 'x', [], {}, { periods: {}, events: null, records: [], names: 7, cuts: {}, clockOff: 7 }]) {
      expect(cleanMarket(raw)).toStrictEqual({ value: emptyMarket(), dropped: 0 });
    }
  });

  it('drops a period that is not well formed, and keeps the names and the save', () => {
    const { value, dropped } = read({ ...MAIN, periods: [{ id: 'p0', market: 'hardcore' }, period()] });
    expect(value.periods).toStrictEqual([period()]);
    expect(dropped).toBe(1);
    expect(value.names).toStrictEqual(MAIN.names);
    expect(value.save).toStrictEqual(MAIN.save);
    expect(value.isSaveSeen).toBe(true);
  });

  it('knows a period by its id, its market, its life, its two ends and what it rests on', () => {
    const bad = [
      null, 7, 'p1', [], {},
      period({ id: '' }), period({ id: 5 }), period({ id: undefined }),
      period({ id: 'n1', market: 'unknown' }), period({ id: 'n2', market: 'other' }), period({ id: 'n3', market: undefined }),
      period({ id: 'n4', life: 0 }), period({ id: 'n5', life: 1.5 }), period({ id: 'n6', life: undefined }), period({ id: 'n7', life: '1' }),
      period({ id: 'n8', from: null }), period({ id: 'n9', from: { after: null } }), period({ id: 'n10', from: { after: 'x', by: T } }),
      period({ id: 'n11', from: { after: null, by: -1 } }), period({ id: 'n12', from: { after: null, by: 9e15 } }), period({ id: 'n13', from: [null, T] }),
      period({ id: 'n14', to: { after: T } }), period({ id: 'n15', to: 'x' }), period({ id: 'n16', to: undefined }), period({ id: 'n17', to: { after: 1.5, by: T } }),
      period({ id: 'n18', basis: 'guess' }), period({ id: 'n19', basis: undefined }),
    ];
    const good = [period({ id: 'g1', market: 'hardcore', to: GAP }), period({ id: 'g2', market: null, from: GAP, basis: 'history', last: null })];
    const { value, dropped } = cleanMarket(market({ periods: [...bad, ...good] }));
    expect(value.periods).toStrictEqual(good);
    expect(dropped).toBe(bad.length);
  });

  // Where a clock was set back a span still has its earlier time first. The other way round it would leave out the time
  // between the two, and a record of that time would seem to be of the period before for certain.
  it('drops a period or an event whose span ends before it begins', () => {
    const reversed = { after: GAP.by, by: GAP.after };
    const { value, dropped } = cleanMarket(market({
      periods: [period({ id: 'n1', to: reversed }), period({ id: 'n2', from: reversed, to: GAP }), period({ to: GAP }), period({ id: 'p2', from: { after: T, by: T } })],
      events: [event({ id: 'n3', span: reversed }), event({ span: { after: T, by: T } })],
    }));
    expect(value.periods).toStrictEqual([period({ to: GAP }), period({ id: 'p2', from: { after: T, by: T } })]);
    expect(value.events).toStrictEqual([event({ span: { after: T, by: T } })]);
    expect(dropped).toBe(3);
  });

  it('keeps the first of two periods with the same id', () => {
    const { value, dropped } = cleanMarket(market({ periods: [period({ to: GAP }), period({ market: 'hardcore', to: GAP }), period({ id: 'p2', from: GAP })] }));
    expect(value.periods).toStrictEqual([period({ to: GAP }), period({ id: 'p2', from: GAP })]);
    expect(dropped).toBe(1);
  });

  it('keeps a period whose small print is damaged, without that part', () => {
    for (const print of [undefined, null, 'x', -1, 1.5, 9e15]) {
      const { value, dropped } = cleanMarket(market({ periods: [period({ last: print, watchedAt: print })] }));
      expect(value.periods, String(print)).toStrictEqual([period({ last: null, watchedAt: null })]);
      expect(dropped).toBe(0);
    }
    expect(cleanMarket(market({ periods: [{ ...period(), note: 'x' }] })).value.periods).toStrictEqual([period()]);
  });

  // Only the last period that was written can be the present one. Without this rule a file whose last period is damaged
  // would say for good what the one before it said, which never ended on paper.
  it('takes no period that has not ended for the present one, unless it is the last that was written', () => {
    const { value, dropped } = cleanMarket(market({ periods: [period(), { id: 'p2', market: 'hardcore' }] }));
    expect(value.periods).toStrictEqual([]);
    expect(dropped).toBe(2);

    const two = cleanMarket(market({ periods: [period(), period({ id: 'p2', market: 'hardcore' })] }));
    expect(two.value.periods).toStrictEqual([period({ id: 'p2', market: 'hardcore' })]);
    expect(two.dropped).toBe(1);
  });

  it('drops an event that is not well formed and keeps the others', () => {
    const bad = [
      null, 7, [], {}, event({ id: '' }), event({ id: 5 }), event({ id: 'n1', kind: 'death' }), event({ id: 'n2', kind: undefined }),
      event({ id: 'n3', span: { after: T } }), event({ id: 'n4', span: 'x' }), event({ id: 'n5', span: { after: 'x', by: T } }),
      event({ id: 'n6', undone: 'no' }), event({ id: 'n7', undone: undefined }), event({ id: 'n8', undone: null }),
    ];
    const good = [event({ span: GAP, was: HARDCORE_BEFORE }), event({ id: 'e2', kind: 'undo', undone: true })];
    const { value, dropped } = cleanMarket(market({ events: [...bad, good[0], event({ kind: 'doubt' }), good[1]] }));
    expect(value.events).toStrictEqual(good);
    expect(dropped).toBe(bad.length + 1);
  });

  it('reads an event that names no span as one without', () => {
    const { span, ...without } = event();
    expect(span).toBeNull();
    expect(cleanMarket(market({ events: [without] }))).toStrictEqual({ value: market({ events: [event()] }), dropped: 0 });
  });

  // What was there before an event comes back whole when it is taken back. A part of it would be a state that never was.
  it('keeps an event whose `was` is broken, and loses the `was`', () => {
    const broken = [
      7, 'x', [], {},
      { periods: [period()], lostAt: null },
      { periods: [period()], asked: null },
      { periods: 'x', lostAt: null, asked: null },
      { periods: [{ id: 'p1' }], lostAt: null, asked: null },
      { periods: [period(), period({ id: 'p2' })], lostAt: null, asked: null },
      { periods: [period(), period()], lostAt: null, asked: null },
      { periods: [period()], lostAt: 'x', asked: null },
      { periods: [period()], lostAt: null, asked: { at: T } },
    ];
    for (const was of broken) {
      const { value, dropped } = cleanMarket(market({ events: [event({ was })], names: MAIN.names }));
      expect(value.events, JSON.stringify(was)).toStrictEqual([event({ was: null })]);
      expect(dropped).toBe(1);
      expect(value.names).toStrictEqual(MAIN.names);
    }
  });

  it('drops a word about a record that is not well formed and keeps the others', () => {
    const bad = {
      '': { period: 'p1', about: ABOUT },
      n1: null, n2: 'p1', n3: [], n4: { period: 'p1' }, n5: { period: 'p1', about: null },
      n6: { period: 5, about: ABOUT }, n7: { period: '', about: ABOUT },
      n8: { leftOut: 'x', about: ABOUT }, n9: { leftOut: -1, about: ABOUT },
      n10: { period: 'p1', about: { ...ABOUT, side: 'gift' } }, n11: { period: 'p1', about: { ...ABOUT, itemId: 0 } },
      n12: { period: 'p1', about: { ...ABOUT, itemId: undefined } }, n13: { period: 'p1', about: { ...ABOUT, price: -1 } },
      n14: { period: 'p1', about: { ...ABOUT, total: 1.5 } }, n15: { period: 'p1', about: { ...ABOUT, at: 'x' } },
    };
    const good = WRITTEN['words about records'].records;
    const { value, dropped } = cleanMarket(market({ records: { ...bad, ...good } }));
    expect(value.records).toStrictEqual(good);
    expect(dropped).toBe(Object.keys(bad).length);
  });

  it('reads a word by what it says alone', () => {
    const { value, dropped } = cleanMarket(market({
      records: {
        r1: { period: undefined, leftOut: null, about: { itemId: 4151 }, note: 'x' },
        r2: { period: null, leftOut: undefined, about: { ...ABOUT, more: 1 } },
      },
    }));
    // A record is left out from a moment on. Without one nothing was said, and "not known" is a word of its own.
    expect(value.records).toStrictEqual({
      r1: { about: { side: null, itemId: 4151, price: null, total: null, at: null } },
      r2: { period: null, about: ABOUT },
    });
    expect(dropped).toBe(0);
  });

  it('drops a cut that is no pair of two records and keeps the others', () => {
    const bad = [
      null, 7, 'r2', {}, { 0: 'r2', 1: 'r1', length: 2 }, [], ['r2'], ['r2', 'r1', 'r0'],
      ['r2', null], [null, 'r1'], ['r2', ''], ['', 'r1'], [2, 1], [['r2'], 'r1'], ['__proto__', 'r1'],
      // No record is the rest of itself.
      ['r1', 'r1'],
    ];
    const good = [['r2', 'r1'], ['r3', 'r2']];
    const { value, dropped } = cleanMarket(market({ cuts: [good[0], ...bad, good[1]], names: MAIN.names }));
    expect(value).toStrictEqual(market({ cuts: good, names: MAIN.names }));
    expect(dropped).toBe(bad.length);
  });

  it('has a cut that is there twice once, and calls nothing lost for it', () => {
    const { value, dropped } = cleanMarket(market({ cuts: [['r2', 'r1'], ['r3', 'r2'], ['r2', 'r1']] }));
    expect(value.cuts).toStrictEqual([['r2', 'r1'], ['r3', 'r2']]);
    expect(dropped).toBe(0);
    // Two pairs with the same letters in another place are two.
    expect(cleanMarket(market({ cuts: [['ab', 'c'], ['a', 'bc'], ['c', 'ab']] })).value.cuts).toHaveLength(3);
  });

  it('drops a time of a wrong clock that is not well formed and keeps the others', () => {
    const bad = [
      null, 7, 'x', [], [T, T], {}, { after: T }, { by: T }, { after: null, by: T }, { after: T, by: null }, { after: 'x', by: T },
      { after: -1, by: T }, { after: T, by: 9e15 }, { after: 1.5, by: T }, { after: T, by: T - 1 },
    ];
    const good = [{ after: T - DAY, by: T - DAY }, { after: T - HOUR, by: T }];
    const { value, dropped } = cleanMarket(market({ clockOff: [good[0], ...bad, { ...good[1], note: 'x' }], names: MAIN.names }));
    expect(value).toStrictEqual(market({ clockOff: good, names: MAIN.names }));
    expect(dropped).toBe(bad.length);
  });

  it('reads a file without a word of cuts and of wrong clocks as one that has none', () => {
    const { cuts, clockOff, ...without } = MAIN;
    expect([cuts, clockOff]).toEqual([[], []]);
    expect(cleanMarket(without)).toStrictEqual({ value: MAIN, dropped: 0 });
  });

  it('reads a save as the days of use do', () => {
    const cleaned = (save, isSaveSeen = true) => cleanMarket(market({ save, isSaveSeen }));
    expect(cleaned(SAVE)).toStrictEqual({ value: market({ save: SAVE, isSaveSeen: true }), dropped: 0 });
    const withOther = { ...SAVE, other: 5_000_000, otherDay: '2026-12-20' };
    expect(cleaned(withOther, false)).toStrictEqual({ value: market({ save: withOther }), dropped: 0 });
    // Without its skills the save is still known by its total.
    for (const skills of [7, [], { attack: -1 }, { attack: 'x' }]) {
      expect(cleaned({ ...SAVE, skills }), JSON.stringify(skills)).toStrictEqual({ value: market({ save: { ...SAVE, skills: null }, isSaveSeen: true }), dropped: 1 });
    }
    for (const save of [7, 'x', [], {}, { ...SAVE, xp: -1 }, { ...SAVE, xp: 1.5 }, { ...SAVE, day: '2026-02-30' }, { ...SAVE, other: 5 }, { ...SAVE, other: 'x', otherDay: '2026-12-20' }]) {
      // A save that could not be read was confirmed by nothing either.
      expect(cleaned(save), JSON.stringify(save)).toStrictEqual({ value: market(), dropped: 1 });
    }
  });

  it('calls a save seen only where the file says so in so many words', () => {
    for (const isSaveSeen of [undefined, null, false]) {
      expect(cleanMarket(market({ save: SAVE, isSaveSeen }))).toStrictEqual({ value: market({ save: SAVE }), dropped: 0 });
    }
    for (const isSaveSeen of ['yes', 1, {}]) {
      expect(cleanMarket(market({ save: SAVE, isSaveSeen }))).toStrictEqual({ value: market({ save: SAVE }), dropped: 1 });
    }
    // No save, so nothing that could have been seen.
    expect(cleanMarket(market({ isSaveSeen: true })).value.isSaveSeen).toBe(false);
  });

  it('drops a name that is not well formed and keeps the others', () => {
    const name = { last: T, word: null, apart: false };
    const bad = {
      '': name, 'Test Main': name, test_main: name, ' padded ': name,
      n1: null, n2: 7, n3: [], n4: { ...name, last: 'x' }, n5: { ...name, last: -1 },
      n6: { ...name, word: 'mine' }, n7: { ...name, word: true }, n8: { ...name, apart: 'no' }, n9: { ...name, apart: 0 },
    };
    const good = { 'test main': name, 'old name': { last: null, word: T, apart: true } };
    const { value, dropped } = cleanMarket(market({ names: { ...bad, ...good } }));
    expect(value.names).toStrictEqual(good);
    expect(dropped).toBe(Object.keys(bad).length);
  });

  it('keeps that an account was found to be the one of a name, and only where it was', () => {
    const names = { x: { last: null, word: null, apart: false, joined: true } };
    expect(cleanMarket(market({ names }))).toStrictEqual({ value: market({ names }), dropped: 0 });
    const plain = { x: { last: null, word: null, apart: false } };
    expect(cleanMarket(market({ names: { x: { ...plain.x, joined: false } } }))).toStrictEqual({ value: market({ names: plain }), dropped: 0 });
    expect(cleanMarket(market({ names: { x: { ...plain.x, joined: 'yes' } } })).dropped).toBe(1);
    for (const [own, other] of [[names, plain], [plain, names]]) {
      expect(joinMarkets(market({ names: own }), market({ names: other })).names).toStrictEqual(names);
    }
    expect(joinMarkets(market({ names: plain }), market({ names: plain })).names).toStrictEqual(plain);
  });

  it('reads a name that says nothing of itself as one that never wrote, has no word and is not apart', () => {
    expect(cleanMarket(market({ names: { x: {} } }))).toStrictEqual({ value: market({ names: { x: { last: null, word: null, apart: false } } }), dropped: 0 });
  });

  it.each([
    ['claimed', null, [7, 'x', [], {}, { name: '', at: T, before: null }, { name: 'x', at: 'y', before: null }, { name: 'x', before: null }, { name: 'x', at: T, before: { xp: 'much' } }, { name: 'x', at: T, before: { ...SAVE, skills: 7 } }, { name: 'x', at: T, before: null, guess: 7 }]],
    ['guess', null, [7, 'x', [], true, { before: { xp: 'much' } }, { before: 7 }, { before: { ...SAVE, skills: 7 } }]],
    ['asked', null, [7, 'x', [], {}, { at: T, answer: 'other', doubt: null }, { at: T, answer: 'unknown', doubt: null }, { at: 'x', answer: 'main', doubt: null }, { answer: 'main', doubt: null }, { at: T, answer: 'main', doubt: 'perhaps' }]],
    ['heard', null, [7, 'x', [], {}, { table: '', at: T }, { table: 5, at: T }, { table: 'main' }, { table: 'main', at: -1 }]],
    ['lostAt', null, ['x', -1, 1.5, 9e15, {}, true]],
    ['judgedAt', null, ['x', -1, 1.5, 9e15, {}, true]],
    ['strangeAt', 0, ['x', -1, 1.5, 9e15, {}, true]],
  ])('reads a damaged `%s` as none, and counts it', (field, none, damaged) => {
    for (const value of damaged) {
      expect(cleanMarket(market({ ...MAIN, [field]: value })), JSON.stringify(value)).toStrictEqual({ value: market({ ...MAIN, [field]: none }), dropped: 1 });
    }
    for (const value of [undefined, null]) {
      expect(cleanMarket(market({ ...MAIN, [field]: value }))).toStrictEqual({ value: market({ ...MAIN, [field]: none }), dropped: 0 });
    }
  });

  it('reads what goes without saying', () => {
    expect(cleanMarket(market({ claimed: { name: 'x', at: T } })).value.claimed).toStrictEqual({ name: 'x', at: T, before: null });
    expect(cleanMarket(market({ claimed: { name: 'x', at: T, guess: null } })).value.claimed).toStrictEqual({ name: 'x', at: T, before: null });
    expect(cleanMarket(market({ ...MAIN, guess: {} })).value.guess).toStrictEqual({ before: null });
    expect(cleanMarket(market({ asked: { at: T, answer: 'unsure' } })).value.asked).toStrictEqual({ at: T, answer: 'unsure', doubt: null });
  });

  it('never throws, whatever a file holds, and makes nothing of a name every object has', () => {
    const odd = JSON.parse('{"periods":[{"__proto__":{"id":"p1"}}],"events":[null],"records":{"__proto__":{"period":"p1","about":{"itemId":1}},"constructor":7},"names":{"__proto__":{"apart":true},"tostring":{}},"save":{"__proto__":null}}');
    const { value, dropped } = cleanMarket(odd);
    expect(dropped).toBeGreaterThan(0);
    expect(value.periods).toEqual([]);
    expect(Object.getPrototypeOf(value.records)).toBe(Object.prototype);
    expect(Object.keys(value.records)).toEqual([]);
    expect(Object.getPrototypeOf(value.names)).toBe(Object.prototype);
    expect(Object.keys(value.names)).toEqual(['tostring']);
    expect({}.apart).toBeUndefined();
    expect(marketNow(value)).toBe('unknown');
  });
});

describe('where a character plays now', () => {
  it('is the market of the last period, while that has not ended', () => {
    expect(marketNow(MAIN)).toBe('main');
    expect(marketNow(HARDCORE)).toBe('hardcore');
    expect(marketNow(WRITTEN['moved and answered'])).toBe('main');
    expect(marketNow(market({ periods: [period({ to: GAP }), period({ id: 'p2', market: 'hardcore', from: GAP })] }))).toBe('hardcore');
  });

  it.each([
    ['an empty file', emptyMarket()],
    ['a period the player has yet to say the market of', market({ periods: [period({ to: GAP }), period({ id: 'p2', market: null, from: GAP })] })],
    ['a word it does not know', market({ periods: [period({ market: 'league' })] })],
    ['the word for not knowing', market({ periods: [period({ market: 'unknown' })] })],
    ['a market that is no word', market({ periods: [period({ market: ['main'] })] })],
    ['a last period that has ended', market({ periods: [period({ to: GAP })] })],
    ['a last period that does not say whether it ended', { periods: [{ id: 'p1', market: 'main' }] }],
    ['a last period that is none', { periods: [period(), null] }],
    ['periods that are no list', { periods: { 0: period() } }],
    ['no periods', {}],
    ['no file', null],
    ['nothing', undefined],
    ['a number', 7],
    ['a word', 'main'],
    ['a list', [period()]],
  ])('is unknown for %s, never the main game and never undefined', (_label, file) => {
    expect(marketNow(file)).toBe('unknown');
  });

  // Whatever is wrong with a file, what is left of it must not put a character in the main game that the file did not.
  it.each([
    ['whose present period lost its market', [period({ to: GAP }), period({ id: 'p2', market: undefined, from: GAP })]],
    ['whose present period is torn, after one that never ended', [period(), { id: 'p2' }]],
    ['whose present period is torn, after one that ended', [period({ to: GAP }), { id: 'p2', market: 'hardcore', from: GAP }]],
    ['whose present period has an end that cannot be read', [period({ to: 'x' })]],
    ['whose present period has no beginning', [period({ from: null })]],
    ['whose present period rests on nothing', [period({ basis: null })]],
    ['whose present period counts no life', [period({ life: null })]],
    ['with something else behind its present period', [period(), 'x']],
    ['with its periods the wrong way round', [period({ id: 'p2', from: GAP }), period({ market: 'hardcore', to: GAP })]],
    ['with one period twice, the second a Hardcore one', [period({ to: GAP }), period({ market: 'hardcore' })]],
  ])('is unknown for a damaged file %s', (_label, periods) => {
    const { value, dropped } = read({ ...MAIN, periods });
    expect(dropped).toBeGreaterThan(0);
    expect(marketNow(value)).toBe('unknown');
  });
});

describe('two files that contradict each other', () => {
  const always = (marketOf, fields = {}) => market({ periods: [period({ market: marketOf, ...fields })] });
  const MOVED = WRITTEN['moved and answered'];
  const both = (a, b) => [contradicts(a, b), contradicts(b, a)];

  it('are two with known markets that differ at a time both cover', () => {
    expect(both(always('main'), always('hardcore'))).toEqual([true, true]);
    // The one was on Hardcore Worlds until it moved. The other says the main game of all its past.
    expect(both(MOVED, always('main'))).toEqual([true, true]);
    expect(both(MOVED, always('hardcore'))).toEqual([true, true]);
  });

  it('are not two that say the same of every time', () => {
    expect(both(MAIN, MAIN)).toEqual([false, false]);
    expect(both(always('main'), always('main', { id: 'q1', basis: 'player', from: { after: T, by: T + HOUR } }))).toEqual([false, false]);
    expect(both(MOVED, MOVED)).toEqual([false, false]);
  });

  it('are not two of which the one that differs is not known', () => {
    expect(both(always('main'), always(null))).toEqual([false, false]);
    expect(both(always(null), always(null))).toEqual([false, false]);
    expect(both(always('hardcore'), market({ periods: [period({ market: 'main', to: GAP }), period({ id: 'p2', market: null, from: GAP })] }))).toEqual([true, true]);
  });

  // A file that was lost begins where it was made anew.
  const since = (start, marketOf = 'main', fields = {}) =>
    market({ periods: [period({ id: 'q1', market: marketOf, from: { after: start, by: start + MIN }, ...fields })] });

  it('are not two that cover different times', () => {
    const before = market({ periods: [period({ market: 'hardcore', to: GAP })] });
    expect(both(before, since(GAP.by))).toEqual([false, false]);
    expect(both(before, since(GAP.by + DAY))).toEqual([false, false]);
    expect(both(before, since(GAP.by - 1))).toEqual([true, true]);
  });

  // Between the last sight on Hardcore Worlds and the first one elsewhere, the file that saw the move says either.
  it('are not two of which one leaves open what the other says', () => {
    expect(both(MOVED, since(GAP.after))).toEqual([false, false]);
    expect(both(MOVED, since(GAP.after, 'hardcore', { to: { after: GAP.after, by: GAP.by } }))).toEqual([false, false]);
    // After the gap it says the main game alone.
    expect(both(MOVED, since(GAP.after, 'hardcore'))).toEqual([true, true]);
    expect(both(MOVED, since(GAP.after - 1))).toEqual([true, true]);
  });

  // Where the player has yet to say whether it moved, the time of the gap is of Hardcore Worlds or not known. That is the
  // ordinary state after a move, and it must not keep the two files of one character apart for good.
  it('are not two of which one has Hardcore Worlds and a market nobody knows for the same time', () => {
    const asked = market({ periods: [period({ market: 'hardcore', to: GAP }), period({ id: 'p2', market: null, from: GAP })] });
    expect(both(asked, since(GAP.after))).toEqual([false, false]);
    expect(both(asked, since(GAP.after - 1))).toEqual([true, true]);
  });

  it('are not two of which one says nothing', () => {
    expect(both(emptyMarket(), MAIN)).toEqual([false, false]);
    expect(both(emptyMarket(), emptyMarket())).toEqual([false, false]);
  });
});

// While the file under a name was whole, contradicts() kept two characters apart. A damaged one says nothing any more, and what
// it had said must not be taken for what the other file says.
describe('a file that says the market of a time that the other one lost', () => {
  const LOST = market({ lostAt: T });
  const since = (after, fields = {}) => market({ periods: [period({ from: { after, by: T + DAY }, ...fields })] });

  it.each([
    ['of all the past', since(null)],
    ['of a moment before the loss', since(T - 1)],
    ['of the other market', since(null, { market: 'hardcore' })],
    ['of a time that ended before the loss', market({ periods: [period({ market: 'hardcore', to: { after: T - DAY, by: T - HOUR } }), period({ id: 'p2', market: null, from: { after: T - DAY, by: T - HOUR } })] })],
    ['of a time that it had lost too, but earlier', market({ ...since(T - HOUR), lostAt: T - HOUR })],
  ])('hides that loss where it says it %s', (_label, own) => {
    expect(hidesLoss(own, LOST)).toBe(true);
  });

  // An answer that was taken back left no period, and the next one would begin in the open past.
  it('hides it too where it will say the market of all the past with the next sight', () => {
    const undone = { events: [event({ undone: true }), event({ id: 'e2', kind: 'undo' })] };
    expect(hidesLoss(market(undone), LOST)).toBe(true);
    expect(hidesLoss(market({ ...undone, lostAt: T - 1 }), LOST)).toBe(true);
    expect(hidesLoss(market({ ...undone, lostAt: T }), LOST)).toBe(false);
  });

  it.each([
    ['its first period begins with the loss', since(T)],
    ['its first period begins after the loss', since(T + HOUR)],
    ['it knows nothing', emptyMarket()],
    ['it lost its own', market({ lostAt: T - DAY })],
    ['it leaves that time to the player', since(null, { market: null })],
  ])('hides nothing where %s', (_label, own) => {
    expect(hidesLoss(own, LOST)).toBe(false);
  });

  it('hides nothing of a file that lost nothing', () => {
    expect(hidesLoss(MAIN, HARDCORE)).toBe(false);
    expect(hidesLoss(MAIN, emptyMarket())).toBe(false);
  });

  // Only what is not covered any more was lost. The periods that are left of the file say what they said.
  it('goes by what is left of the file that lost a part', () => {
    const left = market({ periods: [period({ to: { after: T - DAY, by: T - DAY } })], lostAt: T });
    expect(hidesLoss(market({ periods: [period({ to: { after: T - DAY, by: T - DAY } })] }), left)).toBe(false);
    expect(hidesLoss(since(null), left)).toBe(true);
    // What it leaves to the player it has not lost.
    const open = market({ ...left, periods: [...left.periods, period({ id: 'p2', market: null, from: { after: T - DAY, by: T - DAY } })] });
    expect(hidesLoss(since(null), open)).toBe(false);
  });

  // The own loss stays with the periods of the own file, so nothing has to be kept apart for it.
  it('is asked of the file that stands, since joining keeps the loss of that one by itself', () => {
    const own = market({ lostAt: T });
    expect(hidesLoss(own, MAIN)).toBe(false);
    expect(joinMarkets(own, MAIN)).toMatchObject({ lostAt: T, periods: [] });
  });
});

describe('two files of one account', () => {
  // Joined once more, and once more after both went through a file, nothing changes: a crash can come before the file under
  // the name is gone.
  const joined = (own, other) => {
    const once = joinMarkets(frozen(own), frozen(other));
    expect(joinMarkets(once, other)).toBe(once);
    const again = read(once).value;
    expect(joinMarkets(again, throughAFile(other))).toBe(again);
    expect(read(once)).toStrictEqual({ value: once, dropped: 0 });
    return once;
  };

  it('are the one itself where the other adds nothing', () => {
    expect(joinMarkets(MAIN, emptyMarket())).toBe(MAIN);
    expect(joinMarkets(MAIN, MAIN)).toBe(MAIN);
    expect(joinMarkets(MAIN, throughAFile(MAIN))).toBe(MAIN);
    const earlier = market({
      ...MAIN,
      periods: [period({ last: T - HOUR })],
      save: { ...SAVE, xp: 90_000_000 },
      names: { 'test main': { last: T - HOUR, word: null, apart: false } },
      judgedAt: T - HOUR,
      heard: { table: 'main', at: T - HOUR },
    });
    expect(joinMarkets(MAIN, earlier)).toBe(MAIN);
    for (const file of Object.values(WRITTEN)) expect(joinMarkets(file, throughAFile(file))).toBe(file);
  });

  it('are all the other knows where the one knows nothing', () => {
    for (const file of Object.values(WRITTEN)) expect(joined(emptyMarket(), file)).toStrictEqual(file);
  });

  it('take the larger `last` and the later word of each name, and are apart where either is', () => {
    const own = market({ names: { a: { last: 5, word: null, apart: false }, b: { last: 9, word: 3, apart: false }, c: { last: null, word: 8, apart: true } } });
    const other = market({ names: { a: { last: 7, word: 2, apart: true }, b: { last: 1, word: 1, apart: false }, c: { last: 4, word: null, apart: false }, d: { last: 6, word: null, apart: false } } });
    const both = joined(own, other);
    expect(both.names).toStrictEqual({
      a: { last: 7, word: 2, apart: true },
      b: { last: 9, word: 3, apart: false },
      c: { last: 4, word: 8, apart: true },
      d: { last: 6, word: null, apart: false },
    });
    expect(both.names.b).toBe(own.names.b);
    expect(joined(own, market({ names: { b: other.names.b } })).names).toBe(own.names);
  });

  it('take the newest sight of another save, the newest judgement and the later answer of the hiscores', () => {
    const own = market({ strangeAt: 5, judgedAt: null, heard: { table: 'main', at: 9 } });
    const other = market({ strangeAt: 3, judgedAt: 7, heard: { table: 'hardcoreWorlds', at: 4 } });
    expect(joined(own, other)).toStrictEqual(market({ strangeAt: 5, judgedAt: 7, heard: { table: 'main', at: 9 } }));
    expect(joined(other, own)).toStrictEqual(market({ strangeAt: 5, judgedAt: 7, heard: { table: 'main', at: 9 } }));
    expect(joined(market({ judgedAt: 9 }), market({ judgedAt: 7, heard: { table: 'main', at: 1 } }))).toStrictEqual(market({ judgedAt: 9, heard: { table: 'main', at: 1 } }));
  });

  it('take the save with more experience, seen or not as that one was', () => {
    const less = { ...SAVE, xp: 5_000_000, skills: null };
    expect(joined(market({ save: less, isSaveSeen: true }), market({ save: SAVE }))).toStrictEqual(market({ save: SAVE, isSaveSeen: false }));
    expect(joined(market({ save: SAVE }), market({ save: less, isSaveSeen: true }))).toStrictEqual(market({ save: SAVE, isSaveSeen: false }));
    expect(joined(market(), market({ save: less, isSaveSeen: true }))).toStrictEqual(market({ save: less, isSaveSeen: true }));
    // With as much in both, the one of the account stands.
    const own = market({ save: { ...SAVE, day: '2026-12-01' } });
    expect(joined(own, market({ save: SAVE, isSaveSeen: true }))).toBe(own);
  });

  it('take what was remembered before a guess with the save that was the guess, and with no other', () => {
    const less = { ...SAVE, xp: 5_000_000, skills: null };
    const guess = { before: less };
    expect(joined(market({ save: less }), market({ save: SAVE, guess }))).toStrictEqual(market({ save: SAVE, guess }));
    expect(joined(market({ save: less, guess: { before: null } }), market({ save: SAVE }))).toStrictEqual(market({ save: SAVE }));
    const own = market({ save: SAVE, guess });
    expect(joined(own, market({ save: less, guess: { before: null } }))).toBe(own);
  });

  // Periods, events, the answer and a lost past belong together: an event holds the other three as they were before it.
  it('leave what the one has settled as it is, whatever the other settled', () => {
    const own = market({ ...WRITTEN['moved and answered'], lostAt: null });
    const other = market({
      periods: [period({ id: 'q1', last: T + DAY })],
      events: [event({ id: 'f1' })],
      asked: { at: T + DAY, answer: 'main', doubt: null },
      lostAt: T - DAY,
    });
    const both = joined(own, other);
    expect(both).toBe(own);
    // An answer that was taken back left no period, and that is what was settled last.
    const undone = market({ events: [event({ undone: true }), event({ id: 'e2', kind: 'undo' })] });
    expect(joined(undone, other)).toBe(undone);
  });

  it('take what the other settled where the one has settled nothing', () => {
    const own = market({ asked: { at: T + DAY, answer: 'unsure', doubt: null }, strangeAt: 4 });
    const other = WRITTEN['a lost file'];
    const both = joined(own, other);
    expect(both.periods).toBe(other.periods);
    expect(both.events).toBe(other.events);
    // The answer that settled them, and not a later "not sure" of the one: settle.js goes by the time of that answer, and
    // would put what the player said in doubt again.
    expect(both.asked).toBe(other.asked);
    expect(both.lostAt).toBe(T - HOUR);
    // Where they were seen and never said, there is no answer that belongs to them.
    expect(joined(own, MAIN).asked).toBeNull();
    expect(joined(market({ asked: { at: T - DAY, answer: 'unsure', doubt: null } }), other).asked).toBe(other.asked);
    expect(both.strangeAt).toBe(4);
  });

  // What the file of the account held is not known any more. It can have been the other market, and the file under the
  // name would say its own of all the past.
  it('do not take where the character played from the other where the one was lost', () => {
    const own = market({ lostAt: T, names: { a: { last: 5, word: null, apart: false } } });
    const both = joined(own, market({ ...MAIN, events: [event()], asked: { at: T + DAY, answer: 'main', doubt: null } }));
    expect(both.periods).toBe(own.periods);
    expect(both.events).toBe(own.events);
    expect(both.asked).toBeNull();
    expect(both.lostAt).toBe(T);
    expect(marketNow(both)).toBe('unknown');
    // Everything else of the other is there.
    expect(both).toStrictEqual(market({ ...MAIN, periods: [], lostAt: T, names: { a: own.names.a, ...MAIN.names } }));
    // The later of two losses is the one that counts.
    expect(joined(own, market({ lostAt: T + HOUR })).lostAt).toBe(T + HOUR);
    expect(joined(own, WRITTEN['a lost file']).lostAt).toBe(T);
    expect(joined(market({ lostAt: T - DAY }), WRITTEN['a lost file']).lostAt).toBe(T - HOUR);
  });

  it('keep the later answer where neither has settled anything', () => {
    const [first, second] = [T, T + DAY].map((at) => market({ asked: { at, answer: 'unsure', doubt: null } }));
    expect(joined(first, second).asked).toBe(second.asked);
    expect(joined(second, first)).toBe(second);
  });

  it('keep the word of the one about a record, and add those of the other', () => {
    const own = market({ ...MAIN, records: { r1: { period: 'p1', about: ABOUT }, r2: { leftOut: T, about: ABOUT } } });
    const other = market({ records: { r1: { period: null, about: ABOUT }, r3: { leftOut: T + MIN, about: ABOUT } } });
    const both = joined(own, other);
    expect(both.records).toStrictEqual({ ...own.records, r3: other.records.r3 });
    expect(joined(own, market({ records: { r2: { leftOut: T + DAY, about: ABOUT } } })).records).toBe(own.records);
  });

  // Of which market a record is and that it is left out are two words of the player. The one must not cost the other.
  it('keep both words about one record where each has one of them', () => {
    const ofPeriod = market({ ...MAIN, records: { r1: { period: null, about: ABOUT } } });
    const isLeftOut = market({ ...MAIN, records: { r1: { leftOut: T, about: { ...ABOUT, at: T } } } });
    expect(joined(ofPeriod, isLeftOut).records).toStrictEqual({ r1: { period: null, leftOut: T, about: ABOUT } });
    expect(joined(isLeftOut, ofPeriod).records).toStrictEqual({ r1: { period: null, leftOut: T, about: { ...ABOUT, at: T } } });
  });

  it('keep the cuts of both, each once', () => {
    const own = market({ cuts: [['r2', 'r1'], ['r3', 'r2']] });
    const both = joined(own, market({ cuts: [['r3', 'r2'], ['r5', 'r4'], ['r1', 'r2']] }));
    expect(both).toStrictEqual(market({ cuts: [['r2', 'r1'], ['r3', 'r2'], ['r5', 'r4'], ['r1', 'r2']] }));
    expect(joinMarkets(own, market({ cuts: [['r3', 'r2']] }))).toBe(own);
    // Which of two is right is for the records to say.
    expect(joined(own, market({ cuts: [['r2', 'r0']] })).cuts).toEqual([...own.cuts, ['r2', 'r0']]);
    expect(joinMarkets(own, market({ cuts: [['r3', 'r2'], ['r5', 'r4']] })).cuts.slice(0, 2)).toEqual(own.cuts);
  });

  it('keep the times both clocks were wrong, in their order, and as one where they touch', () => {
    const off = (...spans) => market({ clockOff: spans.map(([after, by]) => ({ after, by })) });
    const join = (own, other) => joined(own, other).clockOff.map(({ after, by }) => [after, by]);
    expect(join(off([50, 60]), off([10, 20], [70, 80]))).toEqual([[10, 20], [50, 60], [70, 80]]);
    expect(join(off([10, 20]), off([15, 30]))).toEqual([[10, 30]]);
    expect(join(off([15, 30]), off([10, 20]))).toEqual([[10, 30]]);
    expect(join(off([10, 20]), off([20, 30]))).toEqual([[10, 30]]);
    expect(join(off([10, 20]), off([21, 30]))).toEqual([[10, 20], [21, 30]]);
    // One that lies over several, and one that lies in another one.
    expect(join(off([10, 20], [30, 40], [60, 70]), off([5, 45]))).toEqual([[5, 45], [60, 70]]);
    expect(join(off([12, 13]), off([10, 40], [50, 51]))).toEqual([[10, 40], [50, 51]]);
    expect(join(off(), off([10, 20]))).toEqual([[10, 20]]);
    // What the other knows is there already.
    const own = off([10, 20], [30, 40]);
    expect(joinMarkets(own, off([10, 20], [32, 38], [40, 40]))).toBe(own);
    // A span over what two of its own leave open is more than they say.
    expect(join(own, off([15, 35]))).toEqual([[10, 40]]);
  });

  it('keep the later "This is my own save"', () => {
    const first = { name: 'a', at: T, before: null };
    const second = { name: 'b', at: T + MIN, before: SAVE };
    expect(joined(market({ claimed: first }), market({ claimed: second })).claimed).toBe(second);
    expect(joined(market({ claimed: second }), market({ claimed: first })).claimed).toBe(second);
    expect(joined(market(), market({ claimed: first })).claimed).toBe(first);
    const own = market({ claimed: first });
    expect(joined(own, market({ claimed: { ...first, name: 'c' } }))).toBe(own);
  });

  it('are still a market file, with its fields in their order', () => {
    const both = joined(WRITTEN['two names, one with a word'], WRITTEN['words about records']);
    expect(Object.keys(both)).toEqual(Object.keys(emptyMarket()));
    expect(marketNow(both)).toBe('main');
    expect(marketNow(joined(emptyMarket(), emptyMarket()))).toBe('unknown');
  });
});

describe('whether two memories can be of one character', () => {
  const memory = (attack, magic, xp = attack + magic) => ({ xp, skills: { attack, magic } });

  it('they can where every skill of the one has at least what the other has', () => {
    expect(oneCharacter(memory(60, 40), memory(61, 40))).toBe(true);
    expect(oneCharacter(memory(61, 40), memory(60, 40))).toBe(true);
    expect(oneCharacter(memory(60, 40), memory(60, 40))).toBe(true);
    expect(oneCharacter(memory(60, 40), memory(99, 99))).toBe(true);
  });

  // Experience never falls. So the one would have lost in one skill what it gained in another.
  it('they cannot where the one has more in one skill and less in another', () => {
    expect(oneCharacter(memory(60, 40), memory(59, 41))).toBe(false);
    expect(oneCharacter(memory(59, 41), memory(60, 40))).toBe(false);
  });

  it('nobody can tell where one side has no experience', () => {
    expect(oneCharacter(null, memory(60, 40))).toBeNull();
    expect(oneCharacter(memory(60, 40), null)).toBeNull();
    expect(oneCharacter(null, null)).toBeNull();
    expect(oneCharacter(undefined, memory(60, 40))).toBeNull();
    expect(oneCharacter({ xp: null, skills: null }, memory(60, 40))).toBeNull();
    expect(oneCharacter(memory(60, 40), { xp: 100, skills: null })).toBeNull();
  });

  it('skills only one of them names are not compared', () => {
    // Read as none, the magic of the second would be lower, and the two would not be one.
    expect(oneCharacter(memory(60, 40), { xp: 100, skills: { attack: 61 } })).toBe(true);
    expect(oneCharacter({ xp: 100, skills: { attack: 61, slayer: 5 } }, memory(60, 40))).toBe(true);
    // With no skill that both name, the totals alone say nothing: one of two is always the higher.
    expect(oneCharacter({ xp: 100, skills: { attack: 60 } }, { xp: 90, skills: { magic: 40 } })).toBeNull();
    expect(oneCharacter({ xp: 100, skills: {} }, { xp: 90, skills: {} })).toBeNull();
  });

  it('the total goes the same way as the skills', () => {
    expect(oneCharacter(memory(60, 40, 200), memory(61, 40, 150))).toBe(false);
    expect(oneCharacter(memory(60, 40, 150), memory(61, 40, 200))).toBe(true);
    expect(oneCharacter(memory(60, 40, null), memory(61, 40, 200))).toBe(true);
  });
});

describe('two records that are one offer', () => {
  it('are written down once, and the same file comes back where there is nothing new', () => {
    const file = market();
    const one = noteCuts(file, [['b', 'a']]);
    expect(one).toEqual({ ...file, cuts: [['b', 'a']] });
    expect(noteCuts(one, [['b', 'a'], ['c', 'b']]).cuts).toEqual([['b', 'a'], ['c', 'b']]);
    for (const nothing of [[], [['b', 'a']]]) expect(noteCuts(one, nothing)).toBe(one);
    expect(cleanMarket(JSON.parse(JSON.stringify(one)))).toEqual({ value: one, dropped: 0 });
  });
});

describe('the times at which the clock was wrong', () => {
  const SPAN = { after: T, by: T + HOUR };

  it('are written down as one where they touch, and the same file comes back where they are there already', () => {
    const file = market();
    const one = noteClockOff(file, SPAN);
    expect(one).toEqual({ ...file, clockOff: [SPAN] });
    expect(noteClockOff(one, SPAN)).toBe(one);
    expect(noteClockOff(one, { after: T + 1, by: T + 2 })).toBe(one);
    const longer = noteClockOff(one, { after: T + HOUR, by: T + 2 * HOUR });
    expect(longer.clockOff).toEqual([{ after: T, by: T + 2 * HOUR }]);
    expect(noteClockOff(longer, { after: T + DAY, by: T + DAY }).clockOff).toEqual([{ after: T, by: T + 2 * HOUR }, { after: T + DAY, by: T + DAY }]);
    expect(cleanMarket(JSON.parse(JSON.stringify(longer)))).toEqual({ value: longer, dropped: 0 });
  });

  it('touch a time that lies in one of them, on its ends too, and a span that reaches into it', () => {
    const file = noteClockOff(market(), SPAN);
    for (const time of [SPAN.after, SPAN.by]) expect(isClockOff(file, time)).toBe(true);
    for (const time of [SPAN.after - 1, SPAN.by + 1]) expect(isClockOff(file, time)).toBe(false);
    expect(isClockOff(file, T - DAY, T)).toBe(true);
    expect(isClockOff(file, T - DAY, T - 1)).toBe(false);
    expect(isClockOff(file, T - DAY, T + DAY)).toBe(true);
    expect(isClockOff(market(), T)).toBe(false);
  });
});
