// Where a character plays, as it is worked out from what GearScape saw of it, and as its player says it is. Every character,
// every sight and every record here is made up.
import { beforeEach, describe, expect, it } from 'vitest';
import { answer as told, note, readNotes } from '../../../src/shared/exchange/notes.js';
import { cleanMarket, emptyMarket, marketNow, noteClockOff } from '../../../src/shared/market/file.js';
import { HARDCORE_OPENED } from '../../../src/shared/market/markets.js';
import { answer, doubtOf, earlierHardcore, noteWatched, sayOfRecord, settle, settleByHistory, undo } from '../../../src/shared/market/settle.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const T = HARDCORE_OPENED + HOUR;

// A new id is n1, then n2, in the order they are asked for.
let made = 0;
const newId = () => `n${(made += 1)}`;
beforeEach(() => {
  made = 0;
});

// Nothing given to these functions may be changed in place.
function frozen(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}

const period = (fields = {}) => ({
  id: 'p1', market: 'main', life: 1, from: { after: null, by: T }, to: null, basis: 'seen', last: T, watchedAt: null, ...fields,
});
const event = (fields = {}) => ({ id: 'e1', kind: 'correction', span: null, undone: false, was: null, ...fields });
const market = (fields = {}) => frozen({ ...emptyMarket(), ...fields });
const wasOf = ({ periods, lostAt, asked }) => ({ periods, lostAt, asked });

const ABOUT = Object.freeze({ side: 'buy', itemId: 4151, price: 2_000_000, total: 1, at: T - HOUR });
// What a file holds beside where the character plays. Settling has no business with any of it.
const REST = frozen({
  records: { r1: { period: 'p1', leftOut: T, about: ABOUT } },
  cuts: [['r2', 'r1']],
  save: { xp: 2_000_000, day: '2026-11-04', skills: { attack: 1_000_000 }, other: null, otherDay: null },
  isSaveSeen: true,
  names: { 'made up': { last: T, word: null, apart: false } },
  strangeAt: 5,
  judgedAt: T,
  heard: { table: 'main', at: T },
  clockOff: [{ after: T - DAY, by: T - HOUR }],
});

// What comes out can be written and read again without a loss, and no period ends before it begins. The next step gets it
// frozen, so that a file that is changed in place is noticed.
function sound(file) {
  expect(cleanMarket(JSON.parse(JSON.stringify(file)))).toStrictEqual({ value: file, dropped: 0 });
  for (const { from, to } of file.periods) if (to !== null) expect(to.by).toBeGreaterThanOrEqual(from.by);
  return frozen(file);
}

const NOTHING_KNOWN = { isNewCharacter: false, wasThere: false };
function see(file, at, sign, more = {}) {
  const result = settle(file, { at, sign, ...NOTHING_KNOWN, ...more }, { newId });
  sound(result.file);
  return result;
}
// The file after several signs, each [at, sign].
const seen = (file, ...signs) => signs.reduce((held, [at, sign]) => see(held, at, sign).file, file);
function say(file, now, which, when = 'since') {
  const result = answer(file, { market: which, when }, { now, newId });
  sound(result.file);
  return result;
}
const said = (file, now, which, when) => say(file, now, which, when).file;
function takeBack(file, now, eventId = file.events.at(-1).id) {
  const result = undo(file, eventId, { now, newId });
  sound(result.file);
  return result;
}

// The markets a record of that time can be of: those of all periods that can hold it.
const marketsAt = (file, time) => file.periods
  .filter(({ from, to }) => (from.after === null || from.after < time) && (to === null || time < to.by))
  .map((own) => own.market);

const GAP = Object.freeze({ after: T + 10 * MIN, by: T + 70 * MIN });
// It was seen on Hardcore Worlds twice, and an hour later in an ordinary world.
const LEFT = () => seen(market(REST), [T, 'hardcore'], [GAP.after, 'hardcore'], [GAP.by, 'main']);

describe('a sign on a file without a period', () => {
  it.each(['main', 'hardcore'])('opens the first one, open to the past: %s', (sign) => {
    expect(see(market(REST), T, sign)).toStrictEqual({
      file: market({ ...REST, periods: [period({ id: 'n1', market: sign })] }), isRefused: false, change: 'settled',
    });
  });

  it.each(['main', 'hardcore'])('opens it where the file was lost, and says nothing of the time before: %s', (sign) => {
    const lost = market({ ...REST, lostAt: T - DAY });
    expect(see(lost, T, sign)).toStrictEqual({
      file: market({ ...lost, periods: [period({ id: 'n1', market: sign, from: { after: T - DAY, by: T } })] }),
      isRefused: false, change: 'settled',
    });
  });

  // The snapshot can lie there from yesterday, and the loss was noticed today. Then the sight is what is known.
  it('opens it at the sight where the loss was found later', () => {
    const lost = market({ lostAt: T + DAY });
    expect(see(lost, T, 'main').file.periods).toStrictEqual([period({ id: 'n1', from: { after: T, by: T + DAY } })]);
  });
});

// A damaged file can have lost its present period and kept the ones before it. The store notes such a loss.
describe('a sign on a file whose present period is gone', () => {
  const ended = (fields) => period({ to: GAP, last: GAP.after, ...fields });

  it('opens a new one from the loss on, and leaves the time between to nobody', () => {
    const file = market({ periods: [ended()], lostAt: T + DAY });
    expect(see(file, T + 2 * DAY, 'main')).toStrictEqual({
      file: market({ ...file, periods: [ended(), period({ id: 'n1', from: { after: T + DAY, by: T + 2 * DAY }, last: T + 2 * DAY })] }),
      isRefused: false, change: 'settled',
    });
    // What the lost one said is not known, so a Hardcore sign is taken at its word, whatever the periods before it say.
    for (const which of ['main', 'hardcore']) {
      const result = see(market({ periods: [ended({ market: which })], lostAt: T + DAY }), T + 2 * DAY, 'hardcore');
      expect(result).toMatchObject({
        file: { periods: [{ market: which }, { market: 'hardcore', basis: 'seen' }], events: [] }, isRefused: false, change: 'settled',
      });
    }
    // Without a word of the loss it begins at the sight, and never in the open past.
    const { periods } = see(market({ periods: [ended()] }), T + 2 * DAY, 'main').file;
    expect(periods.at(-1).from).toStrictEqual({ after: T + 2 * DAY, by: T + 2 * DAY });
  });

  it('asks where it was on Hardcore Worlds before, and is seen in an ordinary world', () => {
    const file = market({ periods: [ended({ market: 'hardcore', life: 2 })], lostAt: T + DAY });
    const span = { after: T + DAY, by: T + 2 * DAY };
    const result = see(file, T + 2 * DAY, 'main');
    expect(result).toStrictEqual({
      file: market({
        ...file,
        periods: [...file.periods, period({ id: 'n1', market: null, life: 2, from: span, last: null })],
        events: [event({ id: 'n2', kind: 'left-hardcore', span, was: wasOf(file) })],
      }),
      isRefused: false, change: 'left-hardcore',
    });
    expect(doubtOf(result.file)).toBe('moved');
  });

  it('asks also where the Hardcore period is not the last one left', () => {
    const file = market({
      periods: [ended({ market: 'hardcore' }), ended({ id: 'p2', from: GAP, to: { after: T + 2 * HOUR, by: T + 3 * HOUR } })], lostAt: T + DAY,
    });
    const result = see(file, T + 2 * DAY, 'main');
    expect(result.change).toBe('left-hardcore');
    expect(result.file.periods).toStrictEqual([
      ...file.periods, period({ id: 'n1', market: null, from: { after: T + DAY, by: T + 2 * DAY }, last: null }),
    ]);
    expect(doubtOf(result.file)).toBe('moved');
  });

  // The periods can be lost and the events left. Each of those tells that there was more than one market.
  it('asks where the events alone tell of Hardcore Worlds', () => {
    const main = market({ periods: [period()] });
    const files = [
      LEFT(), said(main, T + HOUR, 'hardcore', 'now'), said(main, T + HOUR, 'hardcore', 'always'),
      see(main, T + HOUR, 'hardcore', { isNewCharacter: true }).file, see(said(market(), T, 'main'), T + HOUR, 'hardcore').file,
    ];
    for (const file of files) {
      for (const periods of [[], file.periods.slice(0, -1)]) {
        const lost = market({ ...file, periods, lostAt: T + DAY });
        expect(settleByHistory(lost, { at: T + 2 * DAY }, { newId })).toBe(lost);
        const result = see(lost, T + 2 * DAY, 'main');
        expect(result.change).toBe('left-hardcore');
        expect(result.file.periods).toHaveLength(periods.length + 1);
        expect(result.file.periods.at(-1)).toMatchObject({ market: null, from: { after: T + DAY, by: T + 2 * DAY } });
        expect(doubtOf(result.file)).toBe('moved');
        // A Hardcore sign is taken at its word here too.
        expect(marketNow(see(lost, T + 2 * DAY, 'hardcore').file)).toBe('hardcore');
      }
    }
  });

  it('goes by what an answer gave back when it was taken back', () => {
    const backTo = (file, which) => {
      const { file: back } = takeBack(said(file, T + HOUR, which, 'always'), T + 2 * HOUR);
      return market({ ...back, periods: [], lostAt: T + DAY });
    };
    const main = backTo(market({ periods: [period()] }), 'hardcore');
    expect(see(main, T + 2 * DAY, 'main').change).toBe('settled');
    expect(marketNow(settleByHistory(main, { at: T + 2 * DAY }, { newId }))).toBe('main');
    const hardcore = backTo(market({ periods: [period({ market: 'hardcore' })] }), 'main');
    // Where the event does not hold it any more, nobody knows what came back.
    const emptied = market({ ...main, events: [{ ...main.events[0], was: null }, main.events[1]] });
    for (const lost of [hardcore, emptied]) {
      expect(see(lost, T + 2 * DAY, 'main').change).toBe('left-hardcore');
      expect(settleByHistory(lost, { at: T + 2 * DAY }, { newId })).toBe(lost);
    }
  });

  it('asks where the player never said what the period before was', () => {
    const file = market({ periods: [ended({ market: null, last: null })], lostAt: T + DAY });
    expect(see(file, T + 2 * DAY, 'main').change).toBe('left-hardcore');
  });

  it('opens one with the answer of the player, whatever the answer says of when, and leaves the others alone', () => {
    const file = market({ periods: [ended({ market: 'hardcore' })], lostAt: T + DAY });
    for (const when of ['always', 'since', 'now', 'moved']) {
      made = 0;
      expect(say(file, T + 2 * DAY, 'main', when)).toStrictEqual({
        file: market({
          ...file,
          periods: [...file.periods, period({ id: 'n1', from: { after: T + DAY, by: T + 2 * DAY }, basis: 'player', last: null })],
          asked: { at: T + 2 * DAY, answer: 'main', doubt: null },
        }),
        eventId: null,
      });
    }
  });
});

describe('a sign of the market the character is in', () => {
  it.each(['main', 'hardcore'])('is the last proof of it: %s', (sign) => {
    const file = market({ ...REST, periods: [period({ market: sign })] });
    expect(see(file, T + HOUR, sign)).toStrictEqual({
      file: market({ ...file, periods: [period({ market: sign, last: T + HOUR })] }), isRefused: false, change: null,
    });
  });

  it('never makes the last proof an earlier one', () => {
    const file = market({ periods: [period({ last: T + HOUR })] });
    for (const at of [T + HOUR, T, T - DAY]) expect(see(file, at, 'main').file).toBe(file);
  });

  it.each(['history', 'player'])('makes a period seen that was not: %s', (basis) => {
    const file = market({ periods: [period({ basis, last: null, watchedAt: T + 10 * MIN })] });
    expect(see(file, T + HOUR, 'main')).toStrictEqual({
      file: market({ periods: [period({ last: T + HOUR, watchedAt: T + 10 * MIN })] }), isRefused: false, change: null,
    });
    // The proof it had already can be a later one, where the clock was set back.
    const known = market({ periods: [period({ basis, last: T + DAY })] });
    expect(see(known, T + HOUR, 'main').file.periods).toStrictEqual([period({ last: T + DAY })]);
  });

  it('changes the present period and leaves those before it', () => {
    const file = market({ periods: [period({ market: 'hardcore', to: GAP }), period({ id: 'p2', from: GAP, basis: 'player', last: null })] });
    expect(see(file, T + 2 * HOUR, 'main').file.periods).toStrictEqual([file.periods[0], period({ id: 'p2', from: GAP, last: T + 2 * HOUR })]);
  });
});

describe('a main in a Hardcore world', () => {
  it.each(['seen', 'history'])('is refused, and stays a main: %s', (basis) => {
    const file = market({ ...REST, periods: [period({ basis })] });
    const result = see(file, T + HOUR, 'hardcore');
    expect(result).toStrictEqual({ file, isRefused: true, change: null });
    expect(result.file).toBe(file);
  });

  it('a main that stands on a Hardcore world changes nothing', () => {
    const file = market({ periods: [period()] });
    for (let step = 1; step <= 1000; step += 1) {
      const result = settle(file, { at: T + step * MIN, sign: 'hardcore', ...NOTHING_KNOWN }, { newId });
      expect(result.file).toBe(file);
      expect(result.isRefused).toBe(true);
    }
  });

  // The character was started anew, and the main game was what was seen of the one before it.
  it.each(['seen', 'history'])('is a Hardcore character where it has just begun: %s', (basis) => {
    const file = market({ ...REST, periods: [period({ basis, last: T + 10 * MIN })] });
    const result = see(file, T + HOUR, 'hardcore', { isNewCharacter: true });
    expect(result).toStrictEqual({
      file: market({
        ...file,
        periods: [period({ market: 'hardcore', last: T + HOUR })],
        events: [event({ id: 'n1', span: { after: T + 10 * MIN, by: T + HOUR }, was: wasOf(file) })],
      }),
      isRefused: false, change: 'settled',
    });
    // It is the game that said so, and the player has nothing to take back.
    expect(takeBack(result.file, T + 2 * HOUR)).toStrictEqual({ file: result.file, error: 'not-now' });
  });

  it('is asked about where the player had said so', () => {
    const file = market({ ...REST, periods: [period({ basis: 'player', last: null })], asked: { at: T, answer: 'main', doubt: null } });
    const result = see(file, T + 3 * HOUR, 'hardcore');
    expect(result).toStrictEqual({
      file: market({
        ...file,
        periods: [period({ market: null, basis: 'player', last: null })],
        events: [event({ id: 'n1', kind: 'doubt', span: { after: T, by: T + 3 * HOUR }, was: wasOf(file) })],
      }),
      isRefused: false, change: 'doubt',
    });
    expect(doubtOf(result.file)).toBe('said-main');
    // One who has just begun is asked too: it was the player who said it.
    expect(see(file, T + 3 * HOUR, 'hardcore', { isNewCharacter: true }).change).toBe('doubt');
  });
});

describe('a Hardcore character in an ordinary world', () => {
  // There is nothing of the player's to take back, and with a copy of all periods at each change the file would grow with their
  // square. Only the first event of a file keeps one: it tells when the account was first settled (records.js).
  it('fills no file with copies of its periods when it goes back and forth', () => {
    let file = market({ periods: [period({ id: 'n0', market: 'hardcore' })] });
    const first = file;
    for (let turn = 1; turn <= 200; turn += 1) {
      file = seen(file, [T + turn * DAY, 'main'], [T + turn * DAY + HOUR, 'hardcore']);
    }
    expect(file.periods).toHaveLength(401);
    expect(file.events).toHaveLength(200);
    expect(file.events.map(({ was }) => was)).toStrictEqual([wasOf(first), ...Array(199).fill(null)]);
    expect(JSON.stringify(file).length).toBeLessThan(120_000);
    // The question is the same, and so is what taking its answer back brings back.
    const asked = seen(file, [T + 300 * DAY, 'main']);
    expect(doubtOf(asked)).toBe('moved');
    const answered = said(asked, T + 301 * DAY, 'main', 'always');
    expect(takeBack(answered, T + 302 * DAY).file.periods).toStrictEqual(asked.periods);
  });

  it('Hardcore Worlds, then an ordinary world: the period ends in between, and the next one is asked about', () => {
    const before = seen(market(REST), [T, 'hardcore'], [GAP.after, 'hardcore']);
    const result = see(before, GAP.by, 'main');
    expect(result).toStrictEqual({
      file: market({
        ...REST,
        periods: [
          period({ id: 'n1', market: 'hardcore', to: GAP, last: GAP.after }),
          period({ id: 'n2', market: null, from: GAP, last: null }),
        ],
        events: [event({ id: 'n3', kind: 'left-hardcore', span: GAP, was: wasOf(before) })],
      }),
      isRefused: false, change: 'left-hardcore',
    });
    expect(doubtOf(result.file)).toBe('moved');
    expect(marketNow(result.file)).toBe('unknown');
  });

  it('is asked about where the player had said so', () => {
    const file = market({
      ...REST, periods: [period({ market: 'hardcore', basis: 'player', last: null })], asked: { at: T, answer: 'hardcore', doubt: null },
    });
    const result = see(file, T + 3 * HOUR, 'main');
    expect(result).toStrictEqual({
      file: market({
        ...file,
        periods: [period({ market: null, basis: 'player', last: null })],
        events: [event({ id: 'n1', kind: 'doubt', span: { after: T, by: T + 3 * HOUR }, was: wasOf(file) })],
      }),
      isRefused: false, change: 'doubt',
    });
    expect(doubtOf(result.file)).toBe('said-hardcore');
  });

  it('is on Hardcore Worlds again when it is seen there', () => {
    const left = LEFT();
    const span = { after: GAP.by, by: T + 5 * HOUR };
    const result = see(left, T + 5 * HOUR, 'hardcore');
    expect(result).toStrictEqual({
      file: market({
        ...left,
        periods: [
          left.periods[0],
          { ...left.periods[1], to: span },
          period({ id: 'n4', market: 'hardcore', from: span, last: T + 5 * HOUR }),
        ],
      }),
      isRefused: false, change: 'settled',
    });
    expect(marketNow(result.file)).toBe('hardcore');
    expect(doubtOf(result.file)).toBeNull();
  });

  it('nothing makes a character that was on Hardcore Worlds a main by itself', () => {
    const left = LEFT();
    expect(settleByHistory(left, { at: T + DAY }, { newId })).toBe(left);
    for (let step = 1; step <= 100; step += 1) {
      const result = settle(left, { at: GAP.by + step * MIN, sign: 'main', ...NOTHING_KNOWN, isNewCharacter: step % 2 === 0 }, { newId });
      expect(result.file).toBe(left);
      expect(result).toStrictEqual({ file: left, isRefused: false, change: null });
    }
    const settled = market({ periods: [period({ market: 'hardcore' })] });
    expect(settleByHistory(settled, { at: T + DAY }, { newId })).toBe(settled);
  });
});

describe('a doubt about what the player said', () => {
  const doubted = (which) => {
    const file = said(market(REST), T, which);
    return see(file, T + HOUR, which === 'main' ? 'hardcore' : 'main').file;
  };

  it.each(['main', 'hardcore'])('is for the player alone to settle: %s', (which) => {
    const file = doubted(which);
    expect(doubtOf(file)).toBe(`said-${which}`);
    for (const sign of ['main', 'hardcore']) {
      for (const isNewCharacter of [false, true]) {
        const result = see(file, T + DAY, sign, { isNewCharacter });
        expect(result.file).toBe(file);
        expect(result).toStrictEqual({ file, isRefused: false, change: null });
      }
    }
    expect(settleByHistory(file, { at: T + DAY }, { newId })).toBe(file);
  });

  // The time the change happened in begins with the last time the market was proved, and with the answer where it never was.
  it('has a span from the last proof', () => {
    const file = market({
      periods: [period({ market: 'hardcore', to: GAP }), period({ id: 'p2', from: GAP, basis: 'player', last: T + 2 * HOUR })],
      asked: { at: T + 9 * HOUR, answer: 'main', doubt: null },
    });
    const { file: after } = see(file, T + 10 * HOUR, 'hardcore');
    expect(after.events[0].span).toStrictEqual({ after: T + 2 * HOUR, by: T + 10 * HOUR });
    // The proof was of the main game, and that is what is in doubt.
    expect(after.periods[1]).toStrictEqual({ ...file.periods[1], market: null, last: null });
  });

  it('has a span from the beginning of the period where neither a proof nor the answer is known', () => {
    const own = period({ basis: 'player', last: null });
    for (const asked of [null, { at: T + HOUR, answer: 'unsure', doubt: null }]) {
      const file = market({ periods: [own], asked });
      expect(see(file, T + 2 * HOUR, 'hardcore').file.events[0].span).toStrictEqual({ after: T, by: T + 2 * HOUR });
    }
  });

  it('is none that can be named where the file lost what was said', () => {
    const own = period({ market: null, basis: 'player', last: null });
    const file = market({ periods: [own], events: [event({ kind: 'doubt', span: { after: T, by: T + HOUR } })] });
    expect(doubtOf(file)).toBeNull();
    expect(see(file, T + DAY, 'hardcore').file).toBe(file);
    expect(say(file, T + DAY, 'hardcore', 'moved').file).toBe(file);
    expect(marketNow(said(file, T + DAY, 'hardcore'))).toBe('hardcore');
    // The same for a period of which no event is left at all.
    const bare = market({ periods: [own] });
    expect(doubtOf(bare)).toBeNull();
    expect(see(bare, T + DAY, 'hardcore').file).toBe(bare);
  });
});

describe('a sign that counts for nothing', () => {
  const files = () => [
    market(REST),
    market({ periods: [period({ market: 'hardcore' })] }),
    market({ periods: [period({ basis: 'player', last: null })], asked: { at: T, answer: 'main', doubt: null } }),
    market({ periods: [period({ market: 'hardcore', basis: 'player', last: null })], asked: { at: T, answer: 'hardcore', doubt: null } }),
    LEFT(),
  ];

  it('is one that proves no market', () => {
    for (const file of [...files(), market({ periods: [period()] })]) {
      for (const sign of [null, undefined, 'unknown', 'other', 'ordinary', '', true]) {
        expect(see(file, T + DAY, sign, { isNewCharacter: true }).file).toBe(file);
        expect(see(file, T + DAY, sign)).toStrictEqual({ file, isRefused: false, change: null });
      }
    }
  });

  it('what the player said is not taken back by a sync', () => {
    for (const file of files().slice(2, 4)) {
      for (let step = 1; step <= 1000; step += 1) {
        expect(settle(file, { at: T + step * MIN, sign: null, ...NOTHING_KNOWN }, { newId }).file).toBe(file);
      }
    }
  });

  it('a newer list says nothing of a snapshot that lay there', () => {
    for (const file of files()) {
      for (const sign of ['main', 'hardcore']) {
        const result = see(file, T + DAY, sign, { wasThere: true });
        expect(result.file).toBe(file);
        expect(result).toStrictEqual({ file, isRefused: false, change: null });
      }
    }
  });

  it('is refused all the same where a main stands on a Hardcore world', () => {
    for (const basis of ['seen', 'history']) {
      const file = market({ periods: [period({ basis })] });
      for (const isNewCharacter of [false, true]) {
        const result = see(file, T + DAY, 'hardcore', { wasThere: true, isNewCharacter });
        expect(result.file).toBe(file);
        expect(result).toStrictEqual({ file, isRefused: true, change: null });
      }
    }
  });

  it.each([['main', 'hardcore'], ['hardcore', 'main']])('is one that was there when the player said %s', (which, other) => {
    const file = said(market(), T + HOUR, which);
    for (const at of [T, T + HOUR - 1, T + HOUR]) {
      const result = see(file, at, other);
      expect(result.file).toBe(file);
      expect(result).toStrictEqual({ file, isRefused: false, change: null });
      // Nor does it prove what the player said, who knew of it.
      expect(see(file, at, which).file).toBe(file);
    }
    expect(see(file, T + HOUR + 1, other).change).toBe('doubt');
    expect(see(file, T + HOUR + 1, which).file.periods[0].basis).toBe('seen');
  });

  it('is one of these only while the period rests on the answer', () => {
    // It was seen there since, and a sign that is earlier on the clock can come of a clock that was set back.
    const file = seen(said(market(), T + HOUR, 'hardcore'), [T + 2 * HOUR, 'hardcore']);
    expect(see(file, T, 'main').change).toBe('left-hardcore');
    // An answer that says nothing of the market speaks against no sign.
    const unsure = said(said(market(), T, 'hardcore'), T + 2 * HOUR, 'unsure');
    expect(see(unsure, T + HOUR, 'main').change).toBe('doubt');
  });
});

describe('the clock of the computer', () => {
  it('a clock that was set back makes no period that ends before it begins', () => {
    const file = market({ periods: [period({ market: 'hardcore', last: T + HOUR })] });
    const at = T + 55 * MIN;
    const span = { after: at, by: T + HOUR };
    const result = see(file, at, 'main');
    expect(result.file.periods).toStrictEqual([
      period({ market: 'hardcore', to: span, last: T + HOUR }),
      period({ id: 'n1', market: null, from: span, last: null }),
    ]);
    expect(result.file.events[0].span).toStrictEqual(span);
  });

  it('set back to before a period began, still ends it after its beginning', () => {
    // The answer was given with the clock a day behind, and so was the sign that speaks against it. Nobody knew that it was wrong.
    const file = said(frozen({ ...LEFT(), clockOff: [] }), GAP.by - DAY, 'main');
    const { file: after } = see(file, GAP.by - DAY + HOUR, 'hardcore');
    expect(after.events.at(-1).span).toStrictEqual({ after: GAP.by - DAY, by: GAP.by });
    const moved = said(after, GAP.by - DAY + 2 * HOUR, 'hardcore', 'moved');
    expect(moved.periods[1].to).toStrictEqual({ after: GAP.by - DAY, by: GAP.by });
  });

  it('set back while it was on Hardcore Worlds, moves none of its records out of there', () => {
    const file = seen(market(), [T, 'hardcore'], [T + DAY, 'hardcore'], [T + HOUR, 'hardcore'], [T + 2 * HOUR, 'main']);
    const moved = said(file, T + 3 * HOUR, 'main');
    expect(moved.periods.map(({ market: which, from, to }) => [which, from.after, to?.by ?? null])).toStrictEqual([
      ['hardcore', null, T + DAY], ['main', T + 2 * HOUR, null],
    ]);
    // Bought before the clock was set back, so by its time after the move.
    expect(marketsAt(moved, T + 20 * HOUR)).toStrictEqual(['hardcore', 'main']);
  });

  it('set back, and then "from now on"', () => {
    const file = market({ periods: [period({ last: T + HOUR })] });
    const span = { after: T + 30 * MIN, by: T + HOUR };
    const { file: after } = say(file, T + 30 * MIN, 'hardcore', 'now');
    expect(after.periods.map(({ from, to }) => [from, to])).toStrictEqual([[{ after: null, by: T }, span], [span, null]]);
    // The same where the period was only said and began later than now.
    const answered = said(market(), T, 'main');
    const early = said(answered, T - HOUR, 'hardcore', 'now');
    expect(early.periods[0].to).toStrictEqual({ after: T - HOUR, by: T });
  });
});

describe('a sight of the market the character is in, from before it had come there by the file', () => {
  const main = () => market({ periods: [period()] });
  const hardcore = () => market({ periods: [period({ market: 'hardcore' })] });

  // "From now on" was said while the clock was hours ahead, and the clock was then put right. Or the clock was right, and the
  // snapshot that was there when it was said is judged again.
  it.each([['hardcore', main], ['main', hardcore]])('leaves open where the time until "from now on" belongs: %s', (which, from) => {
    const file = said(from(), T + 6 * HOUR, which, 'now');
    // From the moment itself on it is as the player said.
    expect(see(file, T + 6 * HOUR, which).file).toBe(file);
    const at = T + 2 * HOUR;
    const span = { after: at - 1, by: T + 6 * HOUR };
    const result = see(file, at, which);
    expect(result).toStrictEqual({
      file: market({ ...file, periods: [{ ...file.periods[0], to: span }, { ...file.periods[1], from: span }] }),
      isRefused: false, change: null,
    });
    // What was bought since can be of either, with what that very sight shows. What was over before it is as it was.
    const other = from().periods[0].market;
    expect([at - 1, at, T + 5 * HOUR, T + 6 * HOUR].map((time) => marketsAt(result.file, time))).toStrictEqual([
      [other], [other, which], [other, which], [which],
    ]);
    // It is still what the player said, and a later sight of that time has nothing to add.
    expect(result.file.periods[1].basis).toBe('player');
    for (const later of [at, at + 1, T + 5 * HOUR]) expect(see(result.file, later, which).file).toBe(result.file);
    expect(takeBack(result.file, T + 7 * HOUR).file.periods).toStrictEqual(from().periods);
  });

  it('does so where the clock was set back after it was seen there', () => {
    const file = seen(said(main(), T + 10 * HOUR, 'hardcore', 'now'), [T + 11 * HOUR, 'hardcore']);
    const span = { after: T + 6 * HOUR - 1, by: T + 10 * HOUR };
    expect(see(file, T + 6 * HOUR, 'hardcore').file.periods).toStrictEqual([
      period({ to: span }), { ...file.periods[1], from: span, last: T + 11 * HOUR },
    ]);
  });

  it('says nothing where the time before is known to nobody, or is all of that market', () => {
    const begun = { after: T + DAY, by: T + 2 * DAY };
    const files = [
      market({ periods: [period({ from: begun, last: begun.by })], lostAt: T + DAY }),
      market({ periods: [period({ market: 'hardcore', to: GAP }), period({ id: 'p2', from: begun, last: begun.by })], lostAt: T + DAY }),
      market({ periods: [period({ last: begun.by })] }),
    ];
    for (const file of files) expect(see(file, T + 3 * HOUR, 'main').file).toBe(file);
  });

  // It was in the main game, then on Hardcore Worlds, and in the main game again.
  it('says nothing where the file has it in that market at that time already', () => {
    const [there, back] = [GAP, { after: T + 5 * HOUR, by: T + 6 * HOUR }];
    const file = market({
      periods: [period({ to: there }), period({ id: 'p2', market: 'hardcore', from: there, to: back }), period({ id: 'p3', from: back, last: T + 7 * HOUR })],
    });
    for (const at of [T - DAY, there.after, there.by - 1]) expect(see(file, at, 'main').file).toBe(file);
    // At this time the file has it on Hardcore Worlds alone.
    const { periods } = see(file, there.by, 'main').file;
    expect(periods).toStrictEqual([
      file.periods[0], { ...file.periods[1], to: { after: there.by - 1, by: back.by } },
      { ...file.periods[2], from: { after: there.by - 1, by: back.by } },
    ]);
    // Nor does the period in between speak for a time after its own.
    const again = market({
      periods: [
        ...file.periods.slice(0, 2), period({ id: 'p3', from: back, to: { after: T + 8 * HOUR, by: T + 9 * HOUR } }),
        period({ id: 'p4', market: 'hardcore', from: { after: T + 8 * HOUR, by: T + 9 * HOUR }, last: T + 9 * HOUR }),
      ],
    });
    expect(see(again, back.after, 'hardcore').file).toBe(again);
    expect(see(again, back.by, 'hardcore').file.periods.at(-1).from).toStrictEqual({ after: back.by - 1, by: T + 9 * HOUR });
    expect(see(again, T, 'hardcore').file.periods.at(-1).from).toStrictEqual({ after: T - 1, by: T + 9 * HOUR });
  });
});

describe('RuneLite\'s history of older trades', () => {
  it('settles a main nobody has seen', () => {
    expect(settleByHistory(market(REST), { at: T }, { newId })).toStrictEqual(
      market({ ...REST, periods: [period({ id: 'n1', basis: 'history', last: null })] }),
    );
  });

  it('says nothing of the time before a lost file', () => {
    const lost = market({ lostAt: T - DAY });
    expect(settleByHistory(lost, { at: T }, { newId }).periods[0].from).toStrictEqual({ after: T - DAY, by: T });
  });

  it('settles only who is not settled', () => {
    const files = [
      market({ periods: [period()] }), market({ periods: [period({ basis: 'player' })] }), market({ periods: [period({ basis: 'history' })] }),
      market({ periods: [period({ market: 'hardcore' })] }), market({ periods: [period({ market: null })] }), LEFT(),
      market({ periods: [period({ market: 'hardcore', to: GAP })], lostAt: T + DAY }),
      // What became of it after the period that is left, nobody knows.
      market({ periods: [period({ to: GAP })], lostAt: T + DAY }),
    ];
    for (const file of files) expect(settleByHistory(file, { at: T + 2 * DAY }, { newId })).toBe(file);
  });
});

describe('what the notes say of an earlier time on Hardcore Worlds', () => {
  // As readNotes() gives it. 634 is a Hardcore world of today, 642 was one until 16 December, 302 is an ordinary one.
  const sight = (at, fields = {}) => ({
    at, last: null, from: at, app: '2.4.2-beta.15', id: '1', world: 634, outside: true, xp: 5_000, own: null, by: null, offers: [], ...fields,
  });
  const NOW = T + 20 * DAY;
  const settledMain = (fields = {}) => market({ ...REST, periods: [period({ from: { after: null, by: NOW }, last: NOW, ...fields })] });
  const look = (file, sights) => sound(earlierHardcore(file, frozen(sights), { newId }));

  it('make it a period of its own, and ask about the present one, though it was settled a moment ago', () => {
    const file = settledMain();
    const span = { after: T + 3 * DAY, by: NOW };
    // In no order of their own, since notes can hold two runs of a clock that was set back.
    const after = look(file, [sight(T + 2 * DAY), sight(T + 3 * DAY), sight(T + DAY), sight(T + 5 * DAY, { world: 302 })]);
    expect(after).toStrictEqual(market({
      ...file,
      periods: [
        period({ id: 'n1', market: 'hardcore', from: { after: null, by: T + DAY }, to: span, last: T + 3 * DAY }),
        period({ market: null, from: span, last: null }),
      ],
      events: [event({ id: 'n2', kind: 'left-hardcore', span, was: wasOf(file) })],
    }));
    expect(doubtOf(after)).toBe('moved');
    // "It was always the main game" is one of the answers to that question.
    const always = said(after, NOW + HOUR, 'main', 'always');
    expect(always.periods.map((own) => own.market)).toStrictEqual(['main', 'main']);
    expect(marketsAt(said(after, NOW + HOUR, 'main'), T + 2 * DAY)).toStrictEqual(['hardcore']);
  });

  it('say so of what the player answered too', () => {
    const file = said(market(), NOW, 'main');
    const after = look(file, [sight(T + DAY)]);
    expect(after.periods.map((own) => own.market)).toStrictEqual(['hardcore', null]);
    expect(doubtOf(after)).toBe('moved');
  });

  it('one Hardcore sight in the notes of a proven main says nothing', () => {
    const file = settledMain({ basis: 'history', last: null });
    expect(look(file, [sight(T + DAY)])).toBe(file);
  });

  // The clock of the computer can have been set back, so a sight with an old time is no older than any other.
  it('are not outweighed by a sight that calls itself older than Hardcore Worlds', () => {
    const file = settledMain();
    const after = look(file, [sight(HARDCORE_OPENED - 30 * DAY, { world: 302 }), sight(T + DAY)]);
    expect(marketNow(after)).toBe('unknown');
    expect(after.periods[0].market).toBe('hardcore');
    // Nor does such a sight make a main of anybody.
    expect(look(market(REST), [sight(HARDCORE_OPENED - 30 * DAY, { world: 302 })]).periods).toStrictEqual([]);
  });

  it('nor does a sight of another save', () => {
    const file = settledMain();
    expect(look(file, [sight(T + DAY, { own: false, by: 'hiscores' })])).toBe(file);
    for (const own of [true, null]) expect(look(file, [sight(T + DAY, { own })])).not.toBe(file);
  });

  it('say nothing of a place that is not known to be on the surface', () => {
    const file = settledMain();
    for (const outside of [false, null, undefined]) expect(look(file, [sight(T + DAY, { outside })])).toBe(file);
  });

  it('say nothing in a world that was no Hardcore one', () => {
    const file = settledMain();
    expect(look(file, [])).toBe(file);
    expect(look(file, [sight(T + DAY, { world: 302 }), sight(T + DAY, { world: 999 }), sight(T + DAY, { world: null })])).toBe(file);
    // It was one until 16 December.
    const ended = Date.UTC(2026, 11, 16);
    const late = settledMain({ from: { after: null, by: ended + DAY }, last: ended + DAY });
    expect(look(late, [sight(ended, { world: 642 })])).toBe(late);
    expect(look(late, [sight(ended - 1, { world: 642 })]).periods).toHaveLength(2);
  });

  it('say nothing where that is known, asked or not begun', () => {
    const files = [
      market(REST), market({ periods: [period({ market: 'hardcore' })] }), LEFT(),
      market({ periods: [period({ market: null, basis: 'player' })] }), market({ periods: [period({ to: GAP })] }),
      // More than one period was there before, so this is not the first settling.
      market({ periods: [period({ to: GAP }), period({ id: 'p2', from: GAP })] }),
    ];
    for (const file of files) expect(look(file, [sight(T + DAY)])).toBe(file);
  });

  it('do not speak of the time before a lost file', () => {
    const of = (lostAt) => look(settledMain({ from: { after: lostAt, by: NOW } }), [sight(T + DAY)]);
    const file = { ...settledMain({ from: { after: T, by: NOW } }), lostAt: T };
    expect(look(frozen(file), [sight(T + DAY)]).periods[0].from).toStrictEqual({ after: T, by: T + DAY });
    expect(look(frozen({ ...file, lostAt: T + 2 * DAY }), [sight(T + DAY)]).periods[0].from).toStrictEqual({ after: T + DAY, by: T + 2 * DAY });
    // Without a loss it is the open past.
    expect(of(null).periods[0].from.after).toBeNull();
  });

  it('are later than the first sight of the main game where the clock was set back', () => {
    const file = settledMain();
    const after = look(file, [sight(T + DAY), sight(NOW + DAY)]);
    expect(after.periods[0].to).toStrictEqual({ after: NOW, by: NOW + DAY });
  });

  it('are read as the app wrote them', () => {
    const lines = [];
    let held = null;
    const step = (result) => {
      held = result.held;
      if (result.line !== null) lines.push(JSON.stringify(result.line));
    };
    const offers = [];
    step(note(held, { at: T + DAY, app: 'x', id: '1', world: 634, outside: null, xp: 5_000, offers }));
    step(note(held, { at: T + DAY + MIN, app: 'x', id: '1', world: 634, outside: true, xp: 5_000, offers }));
    const file = settledMain();
    const [first, second] = readNotes(lines.join('\n')).sights;
    expect(look(file, [first])).toBe(file);
    expect(look(file, [first, second]).periods[0]).toMatchObject({ market: 'hardcore', last: T + DAY + MIN });
    step(told(held, { at: T + DAY + MIN, own: false, by: 'hiscores' }));
    expect(look(file, readNotes(lines.join('\n')).sights)).toBe(file);
  });

  it('can be more than a call takes arguments', () => {
    const sights = Array.from({ length: 200_000 }, (_, index) => ({ at: T + index, world: 634, outside: true, own: null }));
    const after = earlierHardcore(settledMain(), sights, { newId });
    expect(after.periods[0].from.by).toBe(T);
    expect(after.periods[0].last).toBe(T + 199_999);
  });
});

describe('an answer of the player', () => {
  it('not sure settles nothing', () => {
    for (const [file, doubt] of [[market(REST), null], [LEFT(), 'moved'], [market({ periods: [period()] }), null]]) {
      const result = say(file, T + DAY, 'unsure', 'always');
      expect(result).toStrictEqual({ file: market({ ...file, asked: { at: T + DAY, answer: 'unsure', doubt } }), eventId: null });
      expect(result.file.periods).toBe(file.periods);
      expect(result.file.events).toBe(file.events);
      expect(say(result.file, T + DAY, 'unsure').file).toBe(result.file);
    }
  });

  it.each(['main', 'hardcore'])('opens the first period, and has nothing to take back: %s', (which) => {
    for (const when of ['always', 'since', 'now', 'moved', undefined]) {
      made = 0;
      expect(say(market(REST), T, which, when)).toStrictEqual({
        file: market({
          ...REST, periods: [period({ id: 'n1', market: which, basis: 'player', last: null })], asked: { at: T, answer: which, doubt: null },
        }),
        eventId: null,
      });
    }
    const lost = market({ lostAt: T - DAY });
    expect(said(lost, T, which)).toStrictEqual(market({
      periods: [period({ id: 'n2', market: which, from: { after: T - DAY, by: T }, basis: 'player', last: null })],
      asked: { at: T, answer: which, doubt: null },
      lostAt: T - DAY,
    }));
  });

  it('always so corrects every period, and the lost past', () => {
    const file = market({
      ...REST,
      periods: [
        period({ market: 'hardcore', life: 2, from: { after: T - DAY, by: T }, to: GAP, last: GAP.after, watchedAt: T + 5 * MIN }),
        period({ id: 'p2', from: GAP, last: T + 2 * HOUR, watchedAt: T + 2 * HOUR }),
      ],
      asked: { at: T + 90 * MIN, answer: 'main', doubt: 'moved' },
      lostAt: T - DAY,
    });
    const result = say(file, T + DAY, 'main', 'always');
    expect(result).toStrictEqual({
      file: market({
        ...file,
        periods: [
          // The proof was one of Hardcore Worlds.
          period({ life: 2, from: { after: null, by: T }, to: GAP, basis: 'player', last: null, watchedAt: T + 5 * MIN }),
          period({ id: 'p2', from: GAP, basis: 'player', last: T + 2 * HOUR, watchedAt: T + 2 * HOUR }),
        ],
        events: [event({ id: 'n1', span: { after: T + DAY, by: T + DAY }, was: wasOf(file) })],
        asked: { at: T + DAY, answer: 'main', doubt: null },
        lostAt: null,
      }),
      eventId: 'n1',
    });
    // "Take it back" gives the file from before, but for the two events.
    expect(takeBack(result.file, T + 2 * DAY)).toStrictEqual({
      file: market({
        ...file,
        events: [
          { ...result.file.events[0], undone: true },
          event({ id: 'n2', kind: 'undo', span: { after: T + 2 * DAY, by: T + 2 * DAY } }),
        ],
      }),
      error: null,
    });
  });

  it('always so is news where only the past was lost, or only an earlier period differs', () => {
    const lost = market({ periods: [period({ from: { after: T - DAY, by: T } })], lostAt: T - DAY });
    expect(said(lost, T + DAY, 'main', 'always')).toMatchObject({ periods: [{ market: 'main', from: { after: null, by: T } }], lostAt: null });
    // The past can be closed without a word of the loss, and the loss noted without a period that says so.
    for (const file of [market({ periods: lost.periods }), market({ periods: [period()], lostAt: T - DAY })]) {
      const result = say(file, T + DAY, 'main', 'always');
      expect(result.eventId).not.toBeNull();
      expect(result.file).toMatchObject({ periods: [{ from: { after: null, by: T } }], lostAt: null });
    }
    const moved = market({ periods: [period({ market: 'hardcore', to: GAP }), period({ id: 'p2', from: GAP })] });
    expect(said(moved, T + DAY, 'main', 'always').periods.map((own) => own.market)).toStrictEqual(['main', 'main']);
    // A period before it can have no known market at all.
    const unsaid = market({ periods: [period({ market: null, to: GAP }), period({ id: 'p2', from: GAP })] });
    expect(said(unsaid, T + DAY, 'main', 'always').periods.map((own) => own.market)).toStrictEqual(['main', 'main']);
  });

  // A damaged file can have lost a period between two others, and what was in that time is then known to nobody.
  it('always so covers a period that was lost between two others', () => {
    const begun = { after: T + 5 * HOUR, by: T + 6 * HOUR };
    const whole = { after: GAP.after, by: begun.by };
    const file = market({ periods: [period({ to: GAP }), period({ id: 'p2', from: begun, last: T + 7 * HOUR })], lostAt: T + DAY });
    expect(marketsAt(file, T + 3 * HOUR)).toStrictEqual([]);
    const { file: after, eventId } = say(file, T + 2 * DAY, 'main', 'always');
    expect(after.periods).toStrictEqual([
      period({ to: whole, basis: 'player' }), period({ id: 'p2', from: whole, basis: 'player', last: T + 7 * HOUR }),
    ]);
    expect(marketsAt(after, T + 3 * HOUR)).toStrictEqual(['main', 'main']);
    expect(say(after, T + 3 * DAY, 'main', 'always').file).toBe(after);
    expect(wasOf(takeBack(after, T + 3 * DAY, eventId).file)).toStrictEqual(wasOf(file));
    // It is news by itself, also where nothing else says that something was lost.
    const bare = market({ periods: file.periods });
    expect(say(bare, T + 2 * DAY, 'main', 'always').file.periods).toStrictEqual(after.periods);
  });

  it('always so lets no period end before it begins, where the clock was set back around the lost one', () => {
    const [one, two, three] = [
      { after: T + 10 * HOUR, by: T + 11 * HOUR }, { after: T + 2 * HOUR, by: T + 3 * HOUR }, { after: T + 4 * HOUR, by: T + 5 * HOUR },
    ];
    const file = market({ periods: [period({ to: one }), period({ id: 'p2', from: two, to: three }), period({ id: 'p3', from: three })] });
    const { periods } = said(file, T + DAY, 'main', 'always');
    const [first, second] = [{ after: T + 2 * HOUR, by: T + 11 * HOUR }, { after: T + 4 * HOUR, by: T + 11 * HOUR }];
    expect(periods.map(({ from, to }) => [from, to])).toStrictEqual([[{ after: null, by: T }, first], [first, second], [second, null]]);
  });

  it('since then corrects the present period alone', () => {
    const file = market({
      ...REST,
      periods: [period({ to: GAP }), period({ id: 'p2', from: GAP, last: T + 2 * HOUR, watchedAt: T + 2 * HOUR })],
      lostAt: T - DAY,
    });
    expect(say(file, T + DAY, 'hardcore', 'since')).toStrictEqual({
      file: market({
        ...file,
        periods: [file.periods[0], period({ id: 'p2', market: 'hardcore', from: GAP, basis: 'player', last: null, watchedAt: T + 2 * HOUR })],
        events: [event({ id: 'n1', span: { after: T + DAY, by: T + DAY }, was: wasOf(file) })],
        asked: { at: T + DAY, answer: 'hardcore', doubt: null },
      }),
      eventId: 'n1',
    });
  });

  it('since then is the plain answer in a doubt', () => {
    const left = LEFT();
    for (const which of ['main', 'hardcore']) {
      const { file, eventId } = say(left, T + DAY, which);
      expect(file.periods).toStrictEqual([left.periods[0], { ...left.periods[1], market: which, basis: 'player' }]);
      expect(file.asked).toStrictEqual({ at: T + DAY, answer: which, doubt: 'moved' });
      expect(file.events.at(-1)).toStrictEqual(event({ id: eventId, span: { after: T + DAY, by: T + DAY }, was: wasOf(left) }));
      expect(doubtOf(file)).toBeNull();
    }
  });

  it('from now on ends the present period and begins a new one', () => {
    const file = market({ ...REST, periods: [period({ life: 3, last: T + HOUR, watchedAt: T + 10 * MIN })] });
    const now = { after: T + DAY, by: T + DAY };
    expect(say(file, T + DAY, 'hardcore', 'now')).toStrictEqual({
      file: market({
        ...file,
        periods: [
          { ...file.periods[0], to: now },
          period({ id: 'n1', market: 'hardcore', life: 3, from: now, basis: 'player', last: null }),
        ],
        events: [event({ id: 'n2', kind: 'said-moved', span: now, was: wasOf(file) })],
        asked: { at: T + DAY, answer: 'hardcore', doubt: null },
      }),
      eventId: 'n2',
    });
  });

  it('from now on can be said in a doubt, and leaves open what it was until then', () => {
    const left = LEFT();
    const now = { after: T + DAY, by: T + DAY };
    expect(say(left, T + DAY, 'main', 'now')).toStrictEqual({
      file: market({
        ...left,
        periods: [
          left.periods[0], { ...left.periods[1], to: now }, period({ id: 'n4', from: now, basis: 'player', last: null }),
        ],
        events: [...left.events, event({ id: 'n5', kind: 'said-moved', span: now, was: wasOf(left) })],
        asked: { at: T + DAY, answer: 'main', doubt: 'moved' },
      }),
      eventId: 'n5',
    });
  });

  it('that says what the file says changes nothing', () => {
    const files = [market({ periods: [period()] }), market({ periods: [period({ basis: 'history', last: null })] }), said(market(), T, 'main')];
    for (const file of files) {
      for (const when of ['always', 'since', 'now', 'moved']) {
        const result = say(file, T + DAY, 'main', when);
        expect(result.file, when).toBe(file);
        expect(result.eventId).toBeNull();
      }
    }
    // Since then and from now on speak of the present period alone.
    const moved = market({ periods: [period({ market: 'hardcore', to: GAP }), period({ id: 'p2', from: GAP })], lostAt: T - DAY });
    for (const when of ['since', 'now']) expect(say(moved, T + DAY, 'main', when).file).toBe(moved);
  });

  it('has to be a market or "not sure", and has to say from when', () => {
    const file = market({ periods: [period()] });
    for (const which of ['unknown', 'other', null, undefined, 'league']) {
      expect(() => answer(file, { market: which, when: 'always' }, { now: T, newId }), String(which)).toThrow(TypeError);
      expect(() => answer(market(), { market: which, when: 'always' }, { now: T, newId }), String(which)).toThrow(TypeError);
    }
    for (const when of ['later', null, undefined]) {
      expect(() => answer(file, { market: 'hardcore', when }, { now: T, newId }), String(when)).toThrow(TypeError);
    }
  });
});

describe('"it moved", in a doubt about what the player said', () => {
  // Hardcore Worlds at T, and an ordinary world three hours later.
  const doubted = () => see(said(market(REST), T, 'hardcore'), T + 3 * HOUR, 'main').file;

  it('said Hardcore, then really moved', () => {
    const file = doubted();
    const span = { after: T, by: T + 3 * HOUR };
    const result = say(file, T + 4 * HOUR, 'main', 'moved');
    expect(result).toStrictEqual({
      file: market({
        ...file,
        periods: [
          period({ id: 'n1', market: 'hardcore', to: span, basis: 'player', last: null }),
          period({ id: 'n3', from: span, basis: 'player', last: null }),
        ],
        events: [...file.events, event({ id: 'n4', kind: 'said-moved', span, was: wasOf(file) })],
        asked: { at: T + 4 * HOUR, answer: 'main', doubt: 'said-hardcore' },
      }),
      eventId: 'n4',
    });
    // What was bought an hour after the answer is not of the main game: the period of that time is the Hardcore one, and the
    // later one can only have begun by then.
    expect(marketsAt(result.file, T + HOUR)).toStrictEqual(['hardcore', 'main']);
    expect(marketsAt(result.file, T - HOUR)).toStrictEqual(['hardcore']);
    expect(marketsAt(result.file, T + 4 * HOUR)).toStrictEqual(['main']);
  });

  it('said the main game, then really moved', () => {
    const file = see(said(market(), T, 'main'), T + 3 * HOUR, 'hardcore').file;
    const { periods } = said(file, T + 4 * HOUR, 'hardcore', 'moved');
    const span = { after: T, by: T + 3 * HOUR };
    expect(periods.map(({ market: which, from, to }) => [which, from, to])).toStrictEqual([
      ['main', { after: null, by: T }, span], ['hardcore', span, null],
    ]);
  });

  it('said Hardcore by mistake: it was always the main game', () => {
    const file = doubted();
    const always = said(file, T + 4 * HOUR, 'main', 'always');
    expect(always.periods).toStrictEqual([period({ id: 'n1', basis: 'player', last: null })]);
    expect(marketsAt(always, T + HOUR)).toStrictEqual(['main']);
    // "It moved" and "It was always so" are two answers.
    expect(said(file, T + 4 * HOUR, 'main', 'moved').periods).not.toStrictEqual(always.periods);
    expect(always.events.at(-1).kind).toBe('correction');
  });

  it('is no answer where nothing the player said is in doubt', () => {
    const files = [LEFT(), market({ periods: [period()] }), said(market(), T, 'hardcore')];
    for (const file of files) {
      for (const which of ['main', 'hardcore']) {
        const result = say(file, T + DAY, which, 'moved');
        expect(result.file).toBe(file);
        expect(result.eventId).toBeNull();
      }
    }
    // Nor is it one to have moved to where it was said to be, or at a time that the file does not know any more.
    const file = doubted();
    expect(say(file, T + DAY, 'hardcore', 'moved').file).toBe(file);
    const without = market({ ...file, events: [{ ...file.events[0], span: null }] });
    expect(say(without, T + DAY, 'main', 'moved').file).toBe(without);
  });

  it('counts the period from the doubt that is open, and not from an older one', () => {
    let file = said(doubted(), T + 4 * HOUR, 'hardcore');
    file = seen(file, [T + 5 * HOUR, 'hardcore']);
    file = said(file, T + 6 * HOUR, 'main', 'always');
    file = seen(file, [T + 9 * HOUR, 'hardcore']);
    expect(doubtOf(file)).toBe('said-main');
    const { periods } = said(file, T + 10 * HOUR, 'hardcore', 'moved');
    expect(periods.at(-1).from).toStrictEqual({ after: T + 6 * HOUR, by: T + 9 * HOUR });
    expect(periods.at(-2).market).toBe('main');
  });

  it('counts it from the doubt also where another answer to it was taken back', () => {
    const file = doubted();
    const { file: back } = takeBack(said(file, T + 5 * HOUR, 'main', 'always'), T + 6 * HOUR);
    const { periods } = said(back, T + 7 * HOUR, 'main', 'moved');
    const span = { after: T, by: T + 3 * HOUR };
    expect(periods.map(({ market: which, from, to }) => [which, from, to])).toStrictEqual([
      ['hardcore', { after: null, by: T }, span], ['main', span, null],
    ]);
  });
});

describe('the same answer in the same doubt', () => {
  it.each([['main', 'hardcore'], ['hardcore', 'main']])('a player who gives the same answer twice is not asked a third time: %s', (which, other) => {
    let file = see(said(market(), T, which), T + HOUR, other).file;
    expect(doubtOf(file)).toBe(`said-${which}`);
    file = said(file, T + 2 * HOUR, which);
    for (let step = 1; step <= 100; step += 1) {
      const result = settle(file, { at: T + 2 * HOUR + step * MIN, sign: other, ...NOTHING_KNOWN }, { newId });
      expect(result.file).toBe(file);
      expect(result).toStrictEqual({ file, isRefused: false, change: null });
    }
    expect(marketNow(file)).toBe(which);

    // A sign that agrees ends the exception: from here on the game has proved it.
    file = seen(file, [T + 5 * HOUR, which]);
    expect(file.periods.at(-1)).toMatchObject({ basis: 'seen', last: T + 5 * HOUR });
    const after = see(file, T + 6 * HOUR, other);
    expect([after.isRefused, after.change]).toStrictEqual(which === 'main' ? [true, null] : [false, 'left-hardcore']);
  });

  it('is asked once where the first answer was given in another doubt, or in none', () => {
    // "Hardcore Worlds" in the doubt whether it moved. The next sight of an ordinary world asks about that answer, once.
    let file = said(LEFT(), T + 2 * HOUR, 'hardcore');
    const asked = see(file, T + 3 * HOUR, 'main');
    expect(asked.change).toBe('doubt');
    file = said(asked.file, T + 4 * HOUR, 'hardcore');
    expect(see(file, T + 5 * HOUR, 'main').file).toBe(file);
    // The other answer in that doubt is another matter.
    const other = said(asked.file, T + 4 * HOUR, 'main');
    expect(see(other, T + 5 * HOUR, 'hardcore').change).toBe('doubt');
  });

  it('is asked again where the player is not sure any more', () => {
    let file = see(said(market(), T, 'main'), T + HOUR, 'hardcore').file;
    file = said(said(file, T + 2 * HOUR, 'main'), T + 3 * HOUR, 'unsure');
    expect(see(file, T + 4 * HOUR, 'hardcore').change).toBe('doubt');
  });

  it('is still the doubt it was where the player was not sure at first', () => {
    const file = said(see(said(market(), T, 'main'), T + HOUR, 'hardcore').file, T + 2 * HOUR, 'unsure');
    expect(doubtOf(file)).toBe('said-main');
    expect(file.asked).toStrictEqual({ at: T + 2 * HOUR, answer: 'unsure', doubt: 'said-main' });
    expect(said(file, T + 3 * HOUR, 'main').asked.doubt).toBe('said-main');
  });
});

// The clock of the computer was a year ahead when the player answered, and that was known. It was put right afterwards.
describe('an answer given while the clock was wrong', () => {
  const AHEAD = T + 365 * DAY;
  const answered = (file, which) => noteClockOff(said(file, AHEAD, which), { after: AHEAD, by: AHEAD });

  it.each([['main', 'hardcore'], ['hardcore', 'main']])('is spoken against by the first sight of the other market: %s', (which, other) => {
    const file = answered(market(), which);
    const result = see(file, T + HOUR, other);
    expect([result.isRefused, result.change, marketNow(result.file), doubtOf(result.file)]).toStrictEqual([false, 'doubt', 'unknown', `said-${which}`]);
    // By a clock that was right, that sight is older than the answer and says nothing.
    expect(see({ ...file, clockOff: [] }, T + HOUR, other).file.periods).toBe(file.periods);
    expect(see({ ...file, clockOff: [{ after: T, by: T + MIN }] }, T + HOUR, other).change).toBeNull();
  });

  it.each(['main', 'hardcore'])('is proved by the first sight of that market: %s', (which) => {
    const { file } = see(answered(LEFT(), which), GAP.by + HOUR, which);
    expect(file.periods.at(-1)).toMatchObject({ market: which, basis: 'seen', last: GAP.by + HOUR });
  });

  it('still holds against the doubt it was given in', () => {
    const doubted = see(said(market(), T, 'main'), T + HOUR, 'hardcore').file;
    const file = answered(doubted, 'main');
    expect(see(file, T + 2 * HOUR, 'hardcore').file).toBe(file);
  });

  // Else every purchase until that time next year could be of either market.
  it('gives no doubt the time of that clock', () => {
    const { file } = see(answered(LEFT(), 'main'), GAP.by + HOUR, 'hardcore');
    expect(file.events.at(-1)).toMatchObject({ kind: 'doubt', span: { after: GAP.by, by: GAP.by + HOUR } });
  });
});

describe('taking an answer back', () => {
  it('an answer in a doubt can be taken back', () => {
    const doubted = see(said(market(REST), T, 'hardcore'), T + 3 * HOUR, 'main').file;
    const courses = [
      [LEFT(), 'main', 'since'], [LEFT(), 'main', 'always'],
      [doubted, 'main', 'always'], [doubted, 'main', 'moved'], [doubted, 'hardcore', 'since'],
    ];
    for (const [file, which, when] of courses) {
      const { file: answered, eventId } = say(file, T + DAY, which, when);
      const { file: after, error } = takeBack(answered, T + 2 * DAY, eventId);
      expect(error).toBeNull();
      expect(wasOf(after)).toStrictEqual(wasOf(file));
      expect(after.events.map(({ kind, undone }) => [kind, undone])).toStrictEqual([
        ...file.events.map(({ kind }) => [kind, false]), [answered.events.at(-1).kind, true], ['undo', false],
      ]);
      // The question is the one from before, and it can be answered again.
      expect(doubtOf(after)).toBe(doubtOf(file));
      expect(doubtOf(after)).not.toBeNull();
      expect(marketNow(said(after, T + 3 * DAY, 'main'))).toBe('main');
    }
  });

  it('not once the game has proved it', () => {
    const courses = [
      // In the doubt whether it moved, and in one about what was said.
      seen(said(LEFT(), T + 2 * HOUR, 'main'), [T + 3 * HOUR, 'main']),
      seen(said(see(said(market(), T, 'main'), T + HOUR, 'hardcore').file, T + 2 * HOUR, 'hardcore', 'moved'), [T + 3 * HOUR, 'hardcore']),
      // A settled main that was said to have moved, and was then seen on Hardcore Worlds.
      seen(said(market({ periods: [period()] }), T + 2 * HOUR, 'hardcore', 'now'), [T + 3 * HOUR, 'hardcore']),
      // The file would say Hardcore Worlds of the present period again, whatever else was put right with it.
      seen(said(market({
        periods: [
          period({ market: 'hardcore', to: GAP }), period({ id: 'p2', from: GAP, to: { after: T + 2 * HOUR, by: T + 3 * HOUR } }),
          period({ id: 'p3', market: 'hardcore', from: { after: T + 2 * HOUR, by: T + 3 * HOUR } }),
        ],
      }), T + 3 * HOUR, 'main', 'always'), [T + 3 * HOUR + MIN, 'main']),
    ];
    for (const file of courses) {
      const result = takeBack(file, T + 4 * HOUR);
      expect(result.error).toBe('not-now');
      expect(result.file).toBe(file);
    }
  });

  // One look at an ordinary world is a minute away, and it says nothing of the time on Hardcore Worlds before it.
  it('still where the answer was about more than the game has proved', () => {
    const left = LEFT();
    const always = seen(said(left, T + 2 * HOUR, 'main', 'always'), [T + 2 * HOUR + MIN, 'main']);
    expect(always.periods.map((own) => [own.market, own.basis])).toStrictEqual([['main', 'player'], ['main', 'seen']]);
    const { file: after, error } = takeBack(always, T + 3 * HOUR);
    expect(error).toBeNull();
    expect(wasOf(after)).toStrictEqual(wasOf(left));
    // The question is back, and only the player can answer it.
    expect(doubtOf(after)).toBe('moved');
    expect(see(after, T + 4 * HOUR, 'main').file).toBe(after);
  });

  it('still where the game has proved what the file said before as well', () => {
    const file = market({ periods: [period({ market: 'hardcore', to: GAP }), period({ id: 'p2', from: GAP, last: T + 2 * HOUR })], lostAt: T });
    const always = seen(said(file, T + 3 * HOUR, 'main', 'always'), [T + 4 * HOUR, 'main']);
    expect(always.periods[1].basis).toBe('seen');
    const { file: after, error } = takeBack(always, T + 5 * HOUR);
    expect(error).toBeNull();
    expect(wasOf(after)).toStrictEqual(wasOf(file));
  });

  it('an old sign does not stand in its way', () => {
    // The very snapshot that raised the doubt is judged again after the answer.
    const file = said(LEFT(), T + 2 * HOUR, 'main');
    expect(takeBack(see(file, GAP.by, 'main').file, T + 3 * HOUR).error).toBeNull();
  });

  it('gives back a "from now on", and the records of that time with it', () => {
    const file = market({ periods: [period()] });
    const { file: after } = takeBack(said(file, T + HOUR, 'hardcore', 'now'), T + 2 * HOUR);
    expect(after.periods).toStrictEqual(file.periods);
    expect(after.asked).toBeNull();
  });

  it('only the newest, only once, and only what the player said', () => {
    const file = said(said(market({ periods: [period()] }), T + HOUR, 'hardcore', 'now'), T + 2 * HOUR, 'main', 'always');
    const [first, second] = file.events;
    for (const id of [first.id, 'nobody', undefined, null]) {
      const result = undo(file, id, { now: T + DAY, newId });
      expect(result).toStrictEqual({ file, error: 'not-now' });
      expect(result.file).toBe(file);
    }
    const { file: once } = takeBack(file, T + DAY, second.id);
    for (const { id } of once.events) expect(undo(once, id, { now: T + 2 * DAY, newId })).toStrictEqual({ file: once, error: 'not-now' });

    // What the game showed is not the player's to take back, and neither is an answer that something came after.
    const left = LEFT();
    expect(takeBack(left, T + DAY)).toStrictEqual({ file: left, error: 'not-now' });
    const doubted = see(said(market({ periods: [period()] }), T + HOUR, 'hardcore', 'now'), T + 3 * HOUR, 'main').file;
    for (const { id } of doubted.events) expect(undo(doubted, id, { now: T + DAY, newId })).toStrictEqual({ file: doubted, error: 'not-now' });
    expect(undo(market(), 'e1', { now: T, newId }).error).toBe('not-now');
  });

  // A damaged file can lose periods and keep the events. What is there then was not left by the newest of them, and what was
  // before it is no answer to what was lost.
  it('not where the file has lost a period since', () => {
    const main = market({ periods: [period()] });
    const lose = (file, ...kept) => market({ ...file, periods: kept.map((index) => file.periods[index]), lostAt: T + DAY });
    const always = said(main, T + HOUR, 'hardcore', 'always');
    const now = said(main, T + HOUR, 'hardcore', 'now');
    const anew = see(main, T + HOUR, 'hardcore', { isNewCharacter: true }).file;
    const lost = [lose(always), lose(now), lose(now, 0), lose(now, 1), lose(anew)];
    // The next answer opens a period without an event, and there can be as many as the event had left.
    const again = lost.filter(({ periods }) => periods.at(-1)?.to !== null).map((file) => said(file, T + 2 * DAY, 'hardcore'));
    expect(again).toHaveLength(4);
    expect(again.map(({ periods }) => periods.length)).toStrictEqual([1, 1, 2, 1]);
    for (const file of [...lost, ...again]) {
      const result = takeBack(file, T + 3 * DAY);
      expect(result.error).toBe('not-now');
      expect(result.file).toBe(file);
    }
    // The periods tell it also where the loss was not written down, and where it is a later event that is lost.
    const twice = said(now, T + 2 * HOUR, 'main', 'now');
    const silent = [
      ...lost.map((file) => market({ ...file, lostAt: null })), market({ ...again[0], lostAt: null }), market({ ...twice, events: now.events }),
    ];
    for (const file of silent) expect(takeBack(file, T + 3 * DAY)).toStrictEqual({ file, error: 'not-now' });
  });

  // A file somebody has cut to pieces can hold an event of the player with nothing before it.
  it('not where the game has proved it, and the event says that there was nothing before', () => {
    const now = seen(said(market({ periods: [period()] }), T + HOUR, 'hardcore', 'now'), [T + 2 * HOUR, 'hardcore']);
    const file = market({ ...now, periods: now.periods.slice(1), events: [{ ...now.events[0], was: { periods: [], lostAt: null, asked: null } }] });
    expect(takeBack(file, T + DAY)).toStrictEqual({ file, error: 'not-now' });
  });

  it('still where the loss was known before the answer', () => {
    const lost = market({ periods: [period({ from: { after: T - DAY, by: T } })], lostAt: T - DAY });
    for (const when of ['always', 'since', 'now']) {
      const { file: after, error } = takeBack(said(lost, T + HOUR, 'hardcore', when), T + 2 * HOUR);
      expect(error, when).toBeNull();
      expect(wasOf(after)).toStrictEqual(wasOf(lost));
    }
  });

  it('not where the file lost what was there before, or says it was taken back', () => {
    const answered = said(LEFT(), T + DAY, 'main');
    const newest = answered.events.at(-1);
    for (const change of [{ was: null }, { undone: true }]) {
      const file = market({ ...answered, events: [answered.events[0], { ...newest, ...change }] });
      expect(takeBack(file, T + 2 * DAY)).toStrictEqual({ file, error: 'not-now' });
    }
  });
});

describe('what the player says of one record', () => {
  const record = { id: 'r9', kind: 'offer', side: 'buy', itemId: 4151, price: 2_000_000, total: 1, at: T - HOUR };
  const file = market({ periods: [period({ market: 'hardcore', to: GAP }), period({ id: 'p2', from: GAP })], records: REST.records });
  const saying = (held, own, periodId) => sound(sayOfRecord(held, own, periodId));

  it('is kept with what the record is, by which it is found again', () => {
    const after = saying(file, record, 'p2');
    expect(after).toStrictEqual(market({ ...file, records: { ...REST.records, r9: { period: 'p2', about: ABOUT } } }));
    // A purchase that was typed has no side, and one without a day has no time.
    const typed = saying(file, { id: 'r9', kind: 'entry', itemId: 4151 }, 'p1');
    expect(typed.records.r9).toStrictEqual({ period: 'p1', about: { side: null, itemId: 4151, price: null, total: null, at: null } });
  });

  it('can be said anew, and is the same file where nothing is new', () => {
    const after = saying(file, record, 'p2');
    expect(sayOfRecord(after, { ...record }, 'p2')).toBe(after);
    expect(saying(after, record, 'p1').records.r9).toStrictEqual({ period: 'p1', about: ABOUT });
    expect(saying(after, { ...record, total: 2 }, 'p2').records.r9).toStrictEqual({ period: 'p2', about: { ...ABOUT, total: 2 } });
  });

  it('can be taken back', () => {
    const after = saying(file, record, 'p2');
    expect(saying(after, record, null)).toStrictEqual(file);
    expect(saying(market({ records: { r9: { period: null, about: ABOUT } } }), record, null)).toStrictEqual(market());
    expect(sayOfRecord(file, record, null)).toBe(file);
  });

  it('leaves alone that the record is left out', () => {
    const own = { ...record, id: 'r1' };
    expect(saying(file, own, 'p2').records.r1).toStrictEqual({ period: 'p2', leftOut: T, about: ABOUT });
    const without = saying(file, own, null);
    expect(without.records).toStrictEqual({ r1: { leftOut: T, about: ABOUT } });
    expect(sayOfRecord(without, own, null)).toBe(without);
    expect(saying(without, own, 'p2').records).toStrictEqual({ r1: { period: 'p2', leftOut: T, about: ABOUT } });
  });

  // It would count as none, and stay in the file for good.
  it('is not kept for a period that is not there', () => {
    for (const periodId of ['gone', '', undefined, 5]) expect(sayOfRecord(file, record, periodId)).toBe(file);
  });

  it('changes nothing of where the character plays', () => {
    const after = saying(file, record, 'p1');
    expect(after.periods).toBe(file.periods);
    expect(after.events).toBe(file.events);
  });
});

describe('that the exchange was watched for ten minutes', () => {
  const MOVED = () => LEFT();
  const here = (file) => file.periods.at(-1);

  it('is written down once, in the present period alone', () => {
    const file = MOVED();
    const at = GAP.by + 10 * MIN;
    const once = noteWatched(file, here(file).id, at);
    expect(once).toEqual({ ...file, periods: [file.periods[0], { ...here(file), watchedAt: at }] });
    expect(noteWatched(once, here(file).id, at + HOUR)).toBe(once);
    // The one the watch began in has ended meanwhile, or there never was one.
    expect(noteWatched(file, file.periods[0].id, at)).toBe(file);
    expect(noteWatched(file, 'gone', at)).toBe(file);
    expect(noteWatched(market(), 'p1', at)).toEqual(market());
  });

  // A time from before the period says nothing of it (records.js), and a time of a wrong clock says nothing at all.
  it('is written anew where the time that stands there tells nothing, and not at a time that would not', () => {
    const file = MOVED();
    const { id } = here(file);
    const at = GAP.by + 10 * MIN;
    expect(noteWatched(file, id, GAP.by - 1)).toBe(file);
    expect(here(noteWatched(file, id, GAP.by)).watchedAt).toBe(GAP.by);
    const early = { ...file, periods: [file.periods[0], { ...here(file), watchedAt: GAP.by - 1 }] };
    expect(here(noteWatched(early, id, at)).watchedAt).toBe(at);
    const wrong = { ...noteWatched(file, id, at), clockOff: [{ after: at - MIN, by: at }] };
    expect(noteWatched(wrong, id, at)).toBe(wrong);
    expect(here(noteWatched(wrong, id, at + 1)).watchedAt).toBe(at + 1);
    expect(here(noteWatched({ ...file, clockOff: wrong.clockOff }, id, at)).watchedAt).toBeNull();
  });
});

describe('the market of now', () => {
  it('marketNow never answers undefined', () => {
    expect(marketNow(emptyMarket())).toBe('unknown');
    expect(marketNow(market({ periods: [period({ market: null })] }))).toBe('unknown');
    expect(marketNow(market({ periods: [period({ market: 'league' })] }))).toBe('unknown');
    expect(marketNow(LEFT())).toBe('unknown');
  });

  it('has no doubt where it is known, or nothing is', () => {
    const files = [market(), market({ periods: [period()] }), market({ periods: [period({ market: null, to: GAP })] })];
    for (const file of files) expect(doubtOf(file)).toBeNull();
  });
});

// Whatever comes in whatever order, with a clock that jumps: 400 made-up courses of 30 steps each, the same at every run.
describe('any course at all', () => {
  function randomOf(seed) {
    let state = seed;
    return (count) => {
      state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
      return Math.floor((state / 2_147_483_648) * count);
    };
  }

  it('makes a main of nobody who was on Hardcore Worlds, and a Hardcore character of no main, unless the player says so', () => {
    const reached = { left: 0, back: 0, doubted: 0, refused: 0, undone: 0 };
    for (let seed = 1; seed <= 400; seed += 1) {
      const pick = randomOf(seed * 7919);
      let file = market(pick(3) === 0 ? { lostAt: T - DAY } : {});
      let now = T;
      for (let step = 0; step < 30; step += 1) {
        now += pick(10) === 0 ? -pick(3 * 24) * HOUR : pick(180) * MIN;
        const before = file;
        const wasHardcore = file.periods.some((own) => own.market === 'hardcore');
        const act = pick(10);
        if (act < 6) {
          const sign = ['main', 'hardcore', null][pick(3)];
          const result = see(file, now - pick(3) * MIN, sign, { wasThere: pick(12) === 0 });
          file = result.file;
          if (result.change === 'left-hardcore') reached.left += 1;
          if (result.change === 'settled' && before.periods.length > 0) reached.back += 1;
          if (result.change === 'doubt') reached.doubted += 1;
          if (result.isRefused) {
            reached.refused += 1;
            expect(result.file).toBe(before);
          }
          // Only an empty file comes to the main game by a sign, and only one without a known market comes to Hardcore Worlds.
          if (marketNow(before) !== 'main' && marketNow(file) === 'main') expect(wasHardcore || before.periods.length > 0).toBe(false);
          if (marketNow(before) === 'main') expect(marketNow(file)).not.toBe('hardcore');
        } else if (act === 6) {
          file = sound(settleByHistory(file, { at: now }, { newId }));
          if (before.periods.length > 0) expect(file).toBe(before);
        } else if (act < 9) {
          file = said(file, now, ['main', 'hardcore', 'unsure'][pick(3)], ['always', 'since', 'now', 'moved'][pick(4)]);
        } else if (file.events.length > 0) {
          const { file: after, error } = takeBack(file, now);
          if (error === null) reached.undone += 1;
          else expect(after).toBe(before);
          file = after;
        }
        // One period follows on the other, and only the last has no end.
        file.periods.forEach((own, index) => expect(own.to).toStrictEqual(file.periods[index + 1]?.from ?? null));
        expect(doubtOf(file) !== null).toBe(file.periods.length > 0 && file.periods.at(-1).market === null);
      }
    }
    // The courses do come to every corner.
    for (const [corner, count] of Object.entries(reached)) expect(count, corner).toBeGreaterThan(50);
  });
});
