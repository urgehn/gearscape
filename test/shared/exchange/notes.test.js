import { describe, expect, it } from 'vitest';
import {
  FOLLOWS_MS, NOTES_VERSION, STILL_MS, WHOLE_MS, again, answer, lastLook, monthOf, note, readNotes,
} from '../../../src/shared/exchange/notes.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const T0 = Date.UTC(2026, 11, 20, 12);
const ID = '4821973650127784531';

const offer = (slot, done, fields = {}) =>
  ({ slot, side: 'buy', itemId: 4151, listed: 500, total: 1000, done, spent: done * 498, state: 'running', ...fields });
const sight = (at, offers = [], fields = {}) =>
  ({ at, app: '2.4.2-beta.15', id: ID, world: 302, outside: true, xp: 1000, offers, ...fields });

// Goes through the steps from nothing: [what to do, ...arguments] → every line, null where there was none.
const STEPS = { note, answer, lastLook, again };
function run(...steps) {
  let held = null;
  const lines = steps.map(([name, ...given]) => {
    const result = STEPS[name](held, ...given);
    held = result.held;
    return result.line;
  });
  return { held, lines };
}
const linesOf = (...sights) => run(...sights.map((seen) => ['note', seen])).lines;
const textOf = (lines) => lines.filter((line) => line !== null).map((line) => `${JSON.stringify(line)}\n`).join('');

const WHOLE = {
  v: 1, n: 0, at: T0, last: null, from: T0, app: '2.4.2-beta.15', id: ID, world: 302, outside: true, xp: 1000,
  own: null, by: null, offers: [],
};
const TEN = [0, 'buy', 4151, 500, 1000, 10, 4980, 'running'];

describe('the limits', () => {
  it('are part of the format', () => {
    expect([NOTES_VERSION, FOLLOWS_MS, STILL_MS, WHOLE_MS]).toEqual([1, 150_000, 600_000, 3_600_000]);
  });
});

describe('monthOf', () => {
  it('gives the month in UTC', () => {
    expect(monthOf(Date.UTC(2026, 11, 31, 23, 59, 59, 999))).toBe('2026-12');
    expect(monthOf(Date.UTC(2027, 0, 1))).toBe('2027-01');
  });
});

describe('note', () => {
  it('begins with a line that stands by itself', () => {
    expect(linesOf(sight(T0, [offer(3, 0), offer(0, 10)]))).toEqual([
      { ...WHOLE, offers: [TEN, [3, 'buy', 4151, 500, 1000, 0, 0, 'running']] },
    ]);
  });

  // The files stay on the player's computer for good, so nothing gets into them that no later version needs.
  it('says of the player only what tells the market and the save of an offer', () => {
    const seen = { ...sight(T0, [offer(0, 10)]), rsn: 'Test Main', skills: { attack: 600 }, region: 12598, worn: [4151] };
    const { lines } = run(['note', seen], ['note', { ...seen, at: T0 + SECOND, offers: [] }], ['again'], ['answer', { at: T0, own: true, by: 'player' }], ['note', { ...seen, at: T0 + 2 * SECOND, offers: [] }], ['lastLook']);
    const [whole, change, other, told, , end] = lines.map((line) => line && Object.keys(line));
    expect(whole).toEqual(['v', 'n', 'at', 'last', 'from', 'app', 'id', 'world', 'outside', 'xp', 'own', 'by', 'offers']);
    expect(other).toEqual(whole);
    expect(change).toEqual(['n', 'at', 'last', 'outside', 'xp', 'gone']);
    expect(told).toEqual(['n', 'from', 'own', 'by']);
    expect(end).toEqual(['n', 'at', 'last', 'outside', 'xp']);
  });

  it('notes an empty Grand Exchange too', () => {
    expect(linesOf(sight(T0))).toEqual([WHOLE]);
  });

  it('then says only what changed: the slots that did, and those that are empty now', () => {
    const lines = linesOf(
      sight(T0, [offer(0, 10), offer(1, 5)]),
      sight(T0 + 3 * SECOND, [offer(0, 20), offer(1, 5)], { xp: 1200, outside: false }),
      sight(T0 + 6 * SECOND, [offer(1, 5), offer(2, 0, { side: 'sell' })], { xp: 1300 }),
      sight(T0 + 9 * SECOND, [offer(2, 0, { side: 'sell' })], { xp: 1300 }),
    );
    expect(lines.slice(1)).toEqual([
      { n: 1, at: T0 + 3 * SECOND, last: T0, outside: false, xp: 1200, slots: [[0, 'buy', 4151, 500, 1000, 20, 9960, 'running']] },
      { n: 2, at: T0 + 6 * SECOND, last: T0 + 3 * SECOND, outside: true, xp: 1300, slots: [[2, 'sell', 4151, 500, 1000, 0, 0, 'running']], gone: [0] },
      { n: 3, at: T0 + 9 * SECOND, last: T0 + 6 * SECOND, outside: true, xp: 1300, gone: [1] },
    ]);
  });

  it('notes each field of an offer that changes, and a slot that cannot be read', () => {
    const changes = [{ side: 'sell' }, { itemId: 995 }, { listed: 499 }, { total: 999 }, { done: 11 }, { spent: 4981 }, { state: 'cancelled' }, { itemId: null, state: null }];
    for (const change of changes) {
      expect(linesOf(sight(T0, [offer(0, 10)]), sight(T0 + SECOND, [offer(0, 10, change)]))[1], JSON.stringify(change)).toMatchObject({ n: 1, slots: [expect.any(Array)] });
    }
  });

  it('says nothing while nothing changes, be it that the player trains or walks', () => {
    const lines = linesOf(sight(T0, [offer(0, 10)]), sight(T0 + 3 * SECOND, [offer(0, 10)], { xp: 5000, outside: false }), sight(T0 + 6 * SECOND, [offer(0, 10)], { xp: null, outside: null }));
    expect(lines.slice(1)).toEqual([null, null]);
  });

  // The only proof of the market of a stay: later the player can be in a dungeon at every line, or gone.
  it('says once in a stay that the player was seen on the surface', () => {
    const under = (seconds, fields = {}) => sight(T0 + seconds * SECOND, [offer(0, 10)], { outside: false, ...fields });
    const lines = linesOf(under(0, { outside: null }), under(3), under(6, { outside: true }), under(9), under(12, { outside: true }), under(15, { world: 303 }), under(18, { world: 303, outside: true }));
    expect(lines.map((line) => line?.outside ?? null)).toEqual([null, null, true, null, null, false, true]);
    expect(lines[2]).toEqual({ n: 1, at: T0 + 6 * SECOND, last: T0 + 3 * SECOND, outside: true, xp: 1000 });
    expect(lines.filter((line) => line !== null)).toHaveLength(4);
  });

  it('gives the look before as the last one, also where that one had nothing to say', () => {
    const lines = linesOf(sight(T0), sight(T0 + 3 * SECOND), sight(T0 + 6 * SECOND, [offer(0, 10)]));
    expect(lines[2]).toMatchObject({ n: 1, at: T0 + 6 * SECOND, last: T0 + 3 * SECOND });
  });

  it('says every ten minutes that it was looking', () => {
    const looks = Array.from({ length: 9 }, (_, index) => sight(T0 + index * 2 * MINUTE, [offer(0, 10)]));
    const lines = linesOf(...looks);
    expect(lines.map((line) => line !== null)).toEqual([true, false, false, false, false, true, false, false, false]);
    expect(lines[5]).toEqual({ n: 1, at: T0 + 10 * MINUTE, last: T0 + 8 * MINUTE, outside: true, xp: 1000 });
  });

  it('gives a whole line every hour, which goes on with the stay', () => {
    const looks = Array.from({ length: 32 }, (_, index) => sight(T0 + index * 2 * MINUTE, [offer(0, index)]));
    const lines = linesOf(...looks);
    expect(lines.flatMap((line, index) => (line.n === 0 ? [index] : []))).toEqual([0, 30]);
    expect(lines[30]).toMatchObject({ at: T0 + HOUR, last: T0 + 58 * MINUTE, from: T0, offers: [[0, 'buy', 4151, 500, 1000, 30, 14_940, 'running']] });
    expect(lines[31]).toMatchObject({ n: 1 });
  });

  it('goes on for two and a half minutes, and begins a new stay after that', () => {
    const after = (ms) => linesOf(sight(T0, [offer(0, 10)]), sight(T0 + ms, [offer(0, 20)]))[1];
    expect(after(150_000)).toMatchObject({ n: 1, last: T0 });
    expect(after(150_001)).toMatchObject({ v: 1, n: 0, last: T0, from: T0 + 150_001 });
  });

  it('begins a new stay on another world, for another account, and when the clock was set back', () => {
    const next = (seconds, fields) => linesOf(sight(T0, [offer(0, 10)]), sight(T0 + seconds * SECOND, [offer(0, 10)], fields))[1];
    expect(next(3, { world: 303 })).toMatchObject({ n: 0, world: 303, last: T0, from: T0 + 3 * SECOND });
    expect(next(3, { world: null })).toMatchObject({ n: 0, world: null, from: T0 + 3 * SECOND });
    expect(next(3, { id: 'rsn:test main' })).toMatchObject({ n: 0, id: 'rsn:test main', from: T0 + 3 * SECOND });
    expect(next(-3600)).toMatchObject({ n: 0, at: T0 - HOUR, last: T0, from: T0 - HOUR });
  });

  // Experience never falls within a save. A Hardcore character that was reset can be back in the same world within a minute.
  it('begins a new stay when the experience has fallen', () => {
    const { lines } = run(
      ['note', sight(T0, [offer(0, 10)], { xp: 5000 })],
      ['answer', { at: T0, own: true, by: 'hiscores' }],
      ['note', sight(T0 + 3 * SECOND, [], { xp: null })],
      ['note', sight(T0 + 6 * SECOND, [], { xp: 1200 })],
      ['answer', { at: T0 + 3 * SECOND, own: true, by: 'player' }],
      ['answer', { at: T0 + 6 * SECOND, own: false, by: 'hiscores' }],
      ['note', sight(T0 + 9 * SECOND, [], { xp: 1200 })],
    );
    expect(lines[3]).toEqual({ ...WHOLE, at: T0 + 6 * SECOND, last: T0 + 3 * SECOND, from: T0 + 6 * SECOND, xp: 1200 });
    expect([lines[4], lines[6]]).toEqual([null, null]);
    expect(readNotes(textOf(lines)).sights.map(({ xp, own }) => [xp, own])).toEqual([[5000, true], [null, true], [1200, false]]);
  });

  // The first file after a login can be written before the client has the stats, and the player can be gone before the next line.
  it('says the experience at once when it comes later than the stay', () => {
    const { lines } = run(
      ['note', sight(T0, [offer(0, 10)], { xp: null, outside: null })],
      ['answer', { at: T0, own: true, by: 'guess' }],
      ['note', sight(T0 + 3 * SECOND, [offer(0, 10)])],
      ['note', sight(T0 + 6 * SECOND, [offer(0, 10)], { xp: null })],
      ['note', sight(T0 + 9 * SECOND, [offer(0, 10)], { xp: 1100 })],
    );
    expect(lines[0]).toEqual({ ...WHOLE, outside: null, xp: null, offers: [TEN] });
    expect(lines[2]).toEqual({ n: 2, at: T0 + 3 * SECOND, last: T0, outside: true, xp: 1000 });
    expect(lines.slice(3)).toEqual([null, null]);
  });

  it('says it once where the experience never comes', () => {
    const lines = linesOf(...[0, 3, 6, 9].map((seconds) => sight(T0 + seconds * SECOND, [], { xp: null, outside: null })));
    expect(lines.map((line) => line !== null)).toEqual([true, false, false, false]);
  });

  it('takes two unknown worlds for the same one', () => {
    const lines = linesOf(sight(T0, [offer(0, 10)], { world: null }), sight(T0 + 3 * SECOND, [offer(0, 10)], { world: null }), sight(T0 + 6 * SECOND, [offer(0, 11)], { world: null }));
    expect(lines).toMatchObject([{ n: 0, world: null }, null, { n: 1 }]);
    expect(lines[1]).toBeNull();
  });

  it('gives a whole line in a new month', () => {
    const midnight = Date.UTC(2027, 0, 1);
    const [, still, turned] = linesOf(sight(midnight - 5 * SECOND), sight(midnight - SECOND, [offer(0, 1)]), sight(midnight, [offer(0, 1)]));
    expect(still).toMatchObject({ n: 1 });
    expect(turned).toMatchObject({ n: 0, at: midnight, last: midnight - SECOND, from: midnight - 5 * SECOND });
  });

  it('passes over a time that no file could hold, and goes on from before it', () => {
    const { lines } = run(...[T0, NaN, null, 0, T0 + 0.5, Date.UTC(2012, 11, 31), Date.UTC(10_000, 0, 1), T0 + SECOND].map((at) => ['note', sight(at, [offer(0, at === T0 ? 1 : 2)])]));
    expect(lines.map((line) => line?.n ?? null)).toEqual([0, null, null, null, null, null, null, 1]);
    expect(lines[7]).toMatchObject({ last: T0 });
  });

  it('leaves alone what it was given', () => {
    const seen = Object.freeze(sight(T0, Object.freeze([offer(3, 1), offer(0, 1)])));
    const { held } = run(['note', seen]);
    const before = structuredClone(held);
    note(held, sight(T0 + SECOND, [offer(0, 5)]));
    answer(held, { at: T0, own: true, by: 'guess' });
    lastLook(held);
    expect(held).toEqual(before);
  });
});

describe('answer', () => {
  const says = (own, by, at = T0) => ['answer', { at, own, by }];
  const START = ['note', sight(T0)];

  it('says whose save the stay is, and by whom', () => {
    expect(run(START, says(true, 'guess')).lines[1]).toEqual({ n: 1, from: T0, own: true, by: 'guess' });
  });

  it('says it once, and again when the answer changes or a guess is confirmed', () => {
    const { lines } = run(START, says(false, 'guess'), says(false, 'guess'), says(false, 'hiscores'), says(false, 'hiscores'), says(true, 'player'), says(true, 'hiscores'), says(false, 'hiscores'));
    expect(lines.slice(1)).toEqual([
      { n: 1, from: T0, own: false, by: 'guess' }, null, { n: 2, from: T0, own: false, by: 'hiscores' }, null, { n: 3, from: T0, own: true, by: 'player' }, null, { n: 4, from: T0, own: false, by: 'hiscores' },
    ]);
  });

  it('never lets a guess overrule the hiscores or the player', () => {
    for (const by of ['hiscores', 'player']) expect(run(START, says(false, by), says(true, 'guess')).lines[2], by).toBeNull();
  });

  it('is nothing where nobody can tell, before the first look, or about a time outside the stay', () => {
    expect(answer(null, { at: T0, own: true, by: 'guess' })).toEqual({ held: null, line: null });
    expect(run(START, says(null, 'guess'), says(true, 'guess', T0 - 1), says(true, 'guess', T0 + 1)).lines.slice(1)).toEqual([null, null, null]);
  });

  it('goes into the next whole line of the stay, and not into another stay', () => {
    const { lines } = run(START, says(true, 'hiscores'), ['again'], ['note', sight(T0 + 2 * SECOND, [], { world: 303 })]);
    expect(lines[2]).toMatchObject({ n: 0, own: true, by: 'hiscores' });
    expect(lines[3]).toMatchObject({ n: 0, own: null, by: null });
  });

  it('counts as a line, and not as a look', () => {
    const { lines } = run(START, says(true, 'guess'), ['note', sight(T0 + SECOND, [offer(0, 1)])]);
    expect(lines[2]).toMatchObject({ n: 2, last: T0 });
  });
});

describe('again', () => {
  it('says the newest look once more in a whole line, for a file that lost what it held', () => {
    expect(again(null)).toEqual({ held: null, line: null });
    const { lines } = run(['note', sight(T0, [offer(0, 5)])], ['answer', { at: T0, own: true, by: 'guess' }], ['note', sight(T0 + SECOND, [offer(0, 10)])], ['again'], ['note', sight(T0 + 2 * SECOND)]);
    expect(lines[3]).toEqual({ ...WHOLE, at: T0 + SECOND, last: T0, own: true, by: 'guess', offers: [TEN] });
    expect(lines[4]).toMatchObject({ n: 1, last: T0 + SECOND, gone: [0] });
  });
});

describe('lastLook', () => {
  it('says until when GearScape looked, unless the last line says it already', () => {
    expect(lastLook(null)).toEqual({ held: null, line: null });
    const { lines } = run(['note', sight(T0)], ['lastLook'], ['note', sight(T0 + 3 * SECOND)], ['note', sight(T0 + 6 * SECOND, [], { xp: 1100 })], ['answer', { at: T0, own: true, by: 'guess' }], ['lastLook'], ['lastLook']);
    expect(lines[1]).toBeNull();
    expect(lines[5]).toEqual({ n: 2, at: T0 + 6 * SECOND, last: T0 + 3 * SECOND, outside: true, xp: 1100 });
    expect(lines[6]).toBeNull();
  });
});

describe('readNotes', () => {
  // These lines stand in files on players' computers. They have to give the same sights for ever.
  const FROZEN = `{"v":1,"n":0,"at":1797768000000,"last":null,"from":1797768000000,"app":"2.4.2-beta.15","id":"4821973650127784531","world":302,"outside":true,"xp":1000,"own":null,"by":null,"offers":[[0,"buy",4151,500,1000,10,4980,"running"],[3,"sell",null,null,null,null,null,null]]}
{"n":1,"from":1797768000000,"own":true,"by":"hiscores"}
{"n":2,"at":1797768003000,"last":1797768000000,"outside":false,"xp":1200,"slots":[[1,"sell",385,700,40,40,27600,"finished"]],"gone":[3]}
{"n":3,"at":1797768603000,"last":1797768600000,"outside":null,"xp":null}
`;

  it('reads what was written by the first version of the format', () => {
    const TEN_BOUGHT = { slot: 0, side: 'buy', itemId: 4151, listed: 500, total: 1000, done: 10, spent: 4980, state: 'running' };
    const SHARKS = { slot: 1, side: 'sell', itemId: 385, listed: 700, total: 40, done: 40, spent: 27_600, state: 'finished' };
    const UNREAD = { slot: 3, side: 'sell', itemId: null, listed: null, total: null, done: null, spent: null, state: null };
    const stay = { from: 1797768000000, app: '2.4.2-beta.15', id: ID, world: 302, own: true, by: 'hiscores' };
    expect(readNotes(FROZEN)).toEqual({
      broken: 0,
      sights: [
        { ...stay, at: 1797768000000, last: null, outside: true, xp: 1000, offers: [TEN_BOUGHT, UNREAD] },
        { ...stay, at: 1797768003000, last: 1797768000000, outside: false, xp: 1200, offers: [TEN_BOUGHT, SHARKS] },
        { ...stay, at: 1797768603000, last: 1797768600000, outside: null, xp: null, offers: [TEN_BOUGHT, SHARKS] },
      ],
    });
  });

  const three = () => textOf(linesOf(sight(T0, [offer(0, 1)]), sight(T0 + SECOND, [offer(0, 2)]), sight(T0 + 2 * SECOND, [offer(0, 3)])));
  const doneIn = ({ sights }) => sights.map(({ offers }) => offers[0]?.done ?? null);

  it('reads nothing from nothing, and passes over empty lines and the line ends of Windows', () => {
    expect(readNotes('')).toEqual({ sights: [], broken: 0 });
    const read = readNotes(`\n\n${three().replaceAll('\n', '\r\n\r\n')}`);
    expect([doneIn(read), read.broken]).toEqual([[1, 2, 3], 0]);
  });

  it('loses a torn last line alone', () => {
    const read = readNotes(three().slice(0, -20));
    expect([doneIn(read), read.broken]).toEqual([[1, 2], 1]);
  });

  it('goes on where the lines were written again after a torn one', () => {
    const [one, two, last] = three().trimEnd().split('\n');
    for (const text of [`${one}\n${two.slice(0, 30)}\n${two}\n${last}`, `${one}\n${two}\n${last.slice(0, 9)}\n${two}\n${last}`]) {
      const read = readNotes(text);
      expect([doneIn(read), read.broken]).toEqual([[1, 2, 3], 1]);
    }
    // The write had gone through, and only its answer said otherwise.
    for (const text of [`${one}\n${two}\n${two}\n${last}`, `${one}\n${two}\n${one}\n${two}\n${last}`, `${one}\n${two}\n${last}\n${two}\n${last}`]) {
      const read = readNotes(text);
      expect([doneIn(read), read.broken]).toEqual([[1, 2, 3], 0]);
    }
  });

  it('never guesses what a missing line said, and goes on with the next whole one', () => {
    const [one, , last] = three().trimEnd().split('\n');
    const later = textOf(linesOf(sight(T0 + HOUR, [offer(0, 9)]), sight(T0 + HOUR + SECOND, [offer(0, 10)])));
    const read = readNotes(`${one}\n${last}\n${last.replace('"n":2', '"n":3')}\n${later}`);
    expect([doneIn(read), read.broken]).toEqual([[1, 9, 10], 2]);
  });

  // GearScape was closed, and the newest file the plugin left is older than what was seen of it.
  it('goes on from a whole line that was there before, without a second sight', () => {
    const first = textOf(linesOf(sight(T0, [offer(0, 1)]), sight(T0 + 3 * SECOND, [offer(0, 2)])));
    const second = textOf(linesOf(sight(T0, [offer(0, 1)]), sight(T0 + 60 * SECOND, [offer(0, 5)]), sight(T0 + 65 * SECOND, [offer(0, 6)])));
    const read = readNotes(first + second);
    expect([doneIn(read), read.broken]).toEqual([[1, 2, 5, 6], 0]);
  });

  it('leaves out what is of a newer version, and what goes on with it', () => {
    const newer = three().replace('"v":1', '"v":2');
    expect(readNotes(newer)).toEqual({ sights: [], broken: 3 });
    expect(doneIn(readNotes(three() + newer.replaceAll(String(T0), String(T0 + 1)) + textOf(linesOf(sight(T0 + HOUR, [offer(0, 7)])))))).toEqual([1, 2, 3, 7]);
  });

  it('leaves out a line that is none, and goes on around it', () => {
    const [one, two, last] = three().trimEnd().split('\n');
    for (const other of ['null', '7', '[]', '{}', '"n"', '{"kind":"history","at":5}', 'x'.repeat(100), '\u0000\u0000']) {
      const read = readNotes([one, other, two, last].join('\n'));
      expect([doneIn(read), read.broken], other).toEqual([[1, 2, 3], 1]);
    }
  });

  it('leaves out lines that lack what they need, and those that go on with them', () => {
    const [whole] = linesOf(sight(T0, [offer(0, 1)]));
    for (const bad of [{ at: null }, { at: 'now' }, { id: '' }, { id: 5 }, { from: null }, { offers: null }, { offers: [[0, 'buy']] }, { offers: [[-1, ...TEN.slice(1)]] }, { offers: [[0, 'gift', ...TEN.slice(2)]] }, { offers: [[...TEN.slice(0, 5), 1.5, 3, 'running']] }]) {
      expect(readNotes(textOf([{ ...whole, ...bad }, { n: 1, at: T0 + SECOND, last: T0 }])), JSON.stringify(bad)).toEqual({ sights: [], broken: 2 });
    }
    for (const bad of [{ n: 1 }, { n: 1, at: 'now' }, { n: 1, at: T0, slots: [5] }, { n: 1, at: T0, gone: ['a'] }, { n: 1, from: T0, own: 'yes', by: 'guess' }, { n: 1, from: T0, own: true, by: 'someone' }, { n: 1, own: true, by: 'guess' }]) {
      expect(readNotes(textOf([whole, bad, { n: 2, at: T0 + SECOND, last: T0 }])), JSON.stringify(bad)).toMatchObject({ sights: [{ at: T0 }], broken: 2 });
    }
  });

  it('lets an answer hold for the whole stay, over whole lines, and no further', () => {
    const steps = [
      ['note', sight(T0)],
      ['again'],
      ['note', sight(T0 + SECOND)],
      ['answer', { at: T0 + SECOND, own: false, by: 'hiscores' }],
      ['note', sight(T0 + 2 * SECOND, [offer(0, 1)])],
      ['note', sight(T0 + 3 * SECOND, [], { world: 303 })],
      ['note', sight(T0 + 4 * SECOND)],
      ['answer', { at: T0 + 4 * SECOND, own: true, by: 'player' }],
    ];
    const { sights, broken } = readNotes(textOf(run(...steps).lines));
    expect(broken).toBe(0);
    // The whole line that repeats the first look is there twice, letter for letter.
    expect(sights.map(({ own, by }) => [own, by])).toEqual([[false, 'hiscores'], [false, 'hiscores'], [null, null], [true, 'player']]);
  });

  // A write that failed half way is made again from its first line, and the answer then follows on the next stay.
  it('keeps an answer to its own stay where the lines are there twice', () => {
    const { lines } = run(['note', sight(T0)], ['answer', { at: T0, own: true, by: 'hiscores' }], ['note', sight(T0 + SECOND, [], { world: 555 })], ['note', sight(T0 + 2 * SECOND, [offer(0, 1)], { world: 555 })]);
    const [first, answered, other, more] = textOf(lines).trimEnd().split('\n');
    for (const text of [[first, answered, other, answered, other, more], [first, answered, other, more.slice(0, 20), answered, other, more], [first, answered, other, answered]]) {
      const { sights } = readNotes(text.join('\n'));
      expect(sights.map(({ world, own }) => [world, own])).toEqual([[302, true], [555, null], [555, null]].slice(0, sights.length));
      expect(sights.length).toBeGreaterThan(1);
    }
  });

  // Each run asks anew whose save it is, and the hiscores do not always answer.
  it('never lets a guess overrule the hiscores or the player, wherever it stands', () => {
    const start = (own, by) => textOf(run(['note', sight(T0)], ['answer', { at: T0, own, by }]).lines);
    // GearScape was started twice while the plugin's file was the same, so both starts name the same stay.
    for (const by of ['hiscores', 'player']) {
      expect(readNotes(start(false, by) + start(true, 'guess')), by).toMatchObject({ sights: [{ own: false, by }], broken: 0 });
      expect(readNotes(start(true, 'guess') + start(false, by)), by).toMatchObject({ sights: [{ own: false, by }], broken: 0 });
    }
    expect(readNotes(start(true, 'guess') + start(false, 'guess'))).toMatchObject({ sights: [{ own: false, by: 'guess' }] });
    expect(readNotes(start(true, 'hiscores') + start(false, 'player'))).toMatchObject({ sights: [{ own: false, by: 'player' }] });
    // The lines were written twice, and the second time stopped half way.
    const [whole, guess, answered] = textOf(run(['note', sight(T0)], ['answer', { at: T0, own: false, by: 'guess' }], ['answer', { at: T0, own: true, by: 'hiscores' }]).lines).split('\n');
    expect(readNotes([whole, guess, answered, whole, guess, answered.slice(0, 9)].join('\n'))).toMatchObject({ sights: [{ own: true, by: 'hiscores' }], broken: 1 });
    // The same in a whole line, which carries the guess of its stay.
    const guessed = textOf(run(['note', sight(T0)], ['answer', { at: T0, own: false, by: 'guess' }], ['again']).lines.slice(2));
    expect(readNotes(`${whole}\n${answered.replace('"n":2', '"n":1')}\n${guessed}`)).toMatchObject({ sights: [{ own: true, by: 'hiscores' }, { own: true, by: 'hiscores' }], broken: 0 });
  });

  // The plugin's file is still the one that was noted last, as when the game was closed first.
  it('gives a second sight of the same time after a restart, which begins a stay of its own, and no third', () => {
    const [first, second] = [[sight(T0), sight(T0 + SECOND, [offer(0, 1)])], [sight(T0 + SECOND, [offer(0, 1)])]].map((looks) => textOf(linesOf(...looks)));
    const { sights, broken } = readNotes(first + second + second);
    expect(broken).toBe(0);
    expect(sights.map(({ at, last, from }) => [at, last, from])).toEqual([[T0, null, T0], [T0 + SECOND, T0, T0], [T0 + SECOND, null, T0 + SECOND]]);
  });

  it('knows the answer from a whole line where the line that gave it is lost', () => {
    const { lines } = run(['note', sight(T0)], ['answer', { at: T0, own: true, by: 'hiscores' }], ['again']);
    expect(readNotes(textOf([lines[0], { ...lines[2], at: T0 + HOUR }])).sights.map(({ own }) => own)).toEqual([true, true]);
  });
});

// README and Help say how much the notes take: 1 KB for an hour with nothing new, 150 bytes for a change.
describe('how much there is of them', () => {
  const PACE = 3 * SECOND;
  const full = (done) => Array.from({ length: 8 }, (_, slot) => offer(slot, slot === 0 ? done : 7000, { itemId: 11840, listed: 12_345_678, total: 25_000, spent: (slot === 0 ? done : 7000) * 12_345_678 }));
  const bytesOf = (minutes, offersAt) => {
    const looks = Array.from({ length: (minutes * MINUTE) / PACE }, (_, index) => sight(T0 + index * PACE, offersAt(index), { xp: 123_456_789 + index }));
    return Buffer.byteLength(textOf(linesOf(...looks)));
  };

  it('is what the player is told', () => {
    const still = bytesOf(60, () => full(7000));
    expect(still).toBeGreaterThan(700);
    expect(still).toBeLessThan(1200);
    // A change every minute.
    const change = (bytesOf(60, (index) => full(7000 + Math.floor(index / 20))) - still) / 59;
    expect(change).toBeGreaterThan(110);
    expect(change).toBeLessThan(170);
  });
});

// Criterion 3 of the design: what is read back is what was looked at.
describe('from any run of looks', () => {
  function random(seed) {
    let state = seed;
    return () => {
      state = (state + 0x6D2B79F5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const NOTHING_READ = { side: null, itemId: null, listed: null, total: null, done: null, spent: null, state: null };

  // One step of a player with eight slots. offers: Map of slot → offer, changed in place.
  function play(offers, next) {
    const slot = Math.floor(next() * 8);
    const there = offers.get(slot);
    const what = next();
    if (there === undefined) {
      if (what < 0.5) offers.set(slot, offer(slot, 0, { itemId: 1 + Math.floor(next() * 5), side: next() < 0.5 ? 'buy' : 'sell', listed: 1 + Math.floor(next() * 900) }));
    } else if (there.state !== 'running') {
      if (what < 0.5) offers.delete(slot);
    } else if (what < 0.6) {
      const more = Math.min(there.total - there.done, 1 + Math.floor(next() * 600));
      const done = there.done + more;
      offers.set(slot, { ...there, done, spent: there.spent + more * there.listed, state: done === there.total ? 'finished' : 'running' });
    } else if (what < 0.7) {
      offers.set(slot, { ...there, state: 'cancelled' });
    } else if (what < 0.8) {
      offers.set(slot, { ...there, listed: there.listed + 1 });
    }
  }

  it('gives back the state at every look, and the look before every change', () => {
    let looks = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      const next = random(seed);
      const offers = new Map();
      const lines = [];
      const expected = []; // { offers, sights: how many there are after this look, at, last }
      let held = null;
      let world = 302;
      let at = Date.UTC(2026, 11, 31, 23, 40) + Math.floor(next() * 20 * MINUTE); // a month ends on the way
      let last = null;
      let count = 0;
      let xp = 0;
      for (let step = 0; step < 80; step += 1) {
        const what = next();
        at += 3 * SECOND + Math.floor(next() * 5 * SECOND);
        if (what < 0.03) { held = null; last = null; } // GearScape closed and opened again
        else if (what < 0.08) world = 300 + Math.floor(next() * 5);
        else if (what < 0.1) at += Math.floor(next() * 5 * MINUTE);
        else if (what < 0.11) at -= HOUR;
        else if (what < 0.13) at += 11 * MINUTE;
        for (let times = Math.floor(next() * 3); times > 0; times -= 1) play(offers, next);
        const shown = [...offers.values()].map((there) => (next() < 0.02 ? { slot: there.slot, ...NOTHING_READ } : there)).sort((a, b) => a.slot - b.slot);
        xp = next() < 0.02 ? 0 : xp + 1; // another save, or more of this one
        const result = note(held, sight(at, shown, { world, xp: next() < 0.05 ? null : xp }));
        held = result.held;
        lines.push(result.line);
        if (result.line !== null) count += 1;
        expected.push({ offers: shown, count, at, last });
        last = at;
      }
      const { sights, broken } = readNotes(textOf(lines));
      expect(broken).toBe(0);
      expect(sights).toHaveLength(count);
      for (const [index, look] of expected.entries()) {
        const seen = sights[look.count - 1];
        expect(seen.offers).toEqual(look.offers);
        if (lines[index] !== null) expect([seen.at, seen.last]).toEqual([look.at, look.last]);
        looks += 1;
      }
    }
    expect(looks).toBe(24_000);
  });
});
