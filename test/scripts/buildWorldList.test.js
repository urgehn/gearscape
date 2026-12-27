// scripts/data/build-world-list.mjs: the list of worlds the app ships (src/shared/market/worldList.js), made from the facts
// in scripts/data/worlds.json. The owner accepted shipping it as the number of a world, its kind and two dates, and as nothing
// else (docs/DATA-SOURCES.md). So the script refuses every other field, and the two shipped files are held to that here.
// Made-up worlds, but for the shipped files at the end. Nothing here reads the network.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FACTS_FILE, LIST_FILE, argsOf, buildWorldList, writeWorldList } from '../../scripts/data/build-world-list.mjs';

const OPENED = '2026-11-04T11:00:00Z';
const OPENED_MS = Date.UTC(2026, 10, 4, 11);
const READ = '2026-12-27T02:04:32Z';
// When the list that is shipped was read.
const SHIPPED = '2026-12-27T23:00:32Z';
const MOMENT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
// A world as worlds.json writes it, and as worldList.js does: nothing but the four fits either.
const FACT_LINE = /^ {4}\{ "world": \d+, "kind": "(ordinary|hardcore|other)", "from": ("[-0-9T:]+Z"|null), "until": ("[-0-9T:]+Z"|null) \},?$/;
const LIST_LINE = /^ {2}\[\d+, '(ordinary|hardcore|other)', (\d+|null), (\d+|null)\],$/;
const row = (world, kind = 'ordinary', from = OPENED, until = null) => ({ world, kind, from, until });
const FACTS = { readAt: READ, worlds: [row(902), row(901, 'hardcore', OPENED, '2026-12-16T00:00:00Z'), row(903, 'other', null, null)] };
const built = (...worlds) => buildWorldList({ readAt: READ, worlds });

// What a text of the script exports, without a file of its own.
const exportsOf = (text) => new Function(`${text.replaceAll('export const ', 'const ')}\nreturn { LIST_READ_AT, WORLD_ROWS };`)();

// A file's code without its comments.
const codeOf = (text) => text.split('\n').filter((line) => line !== '' && !line.startsWith('//'));

describe('build-world-list', () => {
  it('writes a row for each world, sorted by number, with its times in milliseconds', () => {
    const text = buildWorldList(FACTS);
    const { LIST_READ_AT, WORLD_ROWS } = exportsOf(text);

    expect(LIST_READ_AT).toBe(Date.UTC(2026, 11, 27, 2, 4, 32));
    expect(WORLD_ROWS).toEqual([[901, 'hardcore', OPENED_MS, Date.UTC(2026, 11, 16)], [902, 'ordinary', OPENED_MS, null], [903, 'other', null, null]]);
    expect(Object.isFrozen(WORLD_ROWS)).toBe(true);
    expect(WORLD_ROWS.every((each) => Object.isFrozen(each))).toBe(true);

    // One world on a line, LF line ends and a final one.
    expect(text).toContain(`\n  [902, 'ordinary', ${OPENED_MS}, null],\n`);
    expect(text.endsWith('\n')).toBe(true);
    expect(text).not.toContain('\r');
  });

  it('gives the same text for the same facts in another order, and takes nothing from the day it runs', () => {
    const turned = { worlds: [...FACTS.worlds].reverse(), readAt: READ };
    expect(buildWorldList(turned)).toBe(buildWorldList(FACTS));

    // The clock is set to two days far apart, and far from the day the list was read.
    vi.useFakeTimers({ now: Date.UTC(2027, 2, 1) });
    try {
      const first = buildWorldList(FACTS);
      vi.setSystemTime(Date.UTC(2029, 7, 15, 13, 30));
      expect(buildWorldList(FACTS)).toBe(first);
    } finally {
      vi.useRealTimers();
    }
  });

  // The values are made up: no word of a real world stands in this file either.
  it.each([
    ['activity', 'what one does there'], ['name', 'a name'], ['flags', ['A_FLAG']], ['mask', 1], ['sources', ['a list']],
    ['source', 'a list'], ['note', 'read by hand'], ['address', 'a host'], ['sure', 'high'], ['roleSince', OPENED], ['to', null],
  ])('throws on a name, a flag or a source beside a world: %s', (field, value) => {
    expect(() => built(row(901), { ...row(902), [field]: value })).toThrow(`world 902 has the field ${field}`);
    // Without it the same rows are taken.
    expect(exportsOf(built(row(901), row(902))).WORLD_ROWS).toHaveLength(2);
  });

  it('throws on a row that lacks one of the four, or that is no row', () => {
    for (const field of ['kind', 'from', 'until']) {
      const { [field]: gone, ...rest } = row(902);
      expect(() => built(rest), field).toThrow(`world 902 lacks ${field}`);
    }
    for (const none of [null, 902, '902', [902, 'ordinary', OPENED, null]]) {
      expect(() => built(none), JSON.stringify(none)).toThrow('is written as { world, kind, from, until }');
    }
  });

  it('throws on a number that is there twice', () => {
    expect(() => built(row(901), row(902), row(901, 'hardcore'))).toThrow('world 901 is there twice');
    expect(() => built(row(901), row(901))).toThrow('world 901 is there twice');
  });

  it('throws on a kind it does not know', () => {
    for (const kind of ['nothing', 'Hardcore', 'main', '', null, undefined, 1]) {
      expect(() => built({ ...row(902), kind }), String(kind)).toThrow('world 902 is of a kind that is none of ordinary, hardcore, other');
    }
  });

  it('throws on a number that is no world', () => {
    for (const world of ['902', 902.5, 0, -902, null, undefined, NaN]) {
      expect(() => built(row(world)), String(world)).toThrow('is not the number of a world');
    }
  });

  it('throws on a time that is no whole moment in UTC', () => {
    // A day alone, another zone, a count of milliseconds, parts of a second, a day the month does not have, a year of six
    // digits, which a computer reads back just as it was written, and a moment inside a list.
    const none = [
      '2026-12-16', '2026-12-16T00:00:00+01:00', '2026-12-16T00:00:00', OPENED_MS, '2026-12-16T00:00:00.000Z',
      '2026-11-31T00:00:00Z', '2026-13-01T00:00:00Z', '+012026-12-16T00:00:00Z', ['2026-12-16T00:00:00Z'], '', true,
    ];
    for (const time of none) {
      expect(() => built(row(902, 'hardcore', OPENED, time)), String(time)).toThrow('world 902: until is no moment');
      expect(() => built(row(902, 'hardcore', time, null)), String(time)).toThrow('world 902: from is no moment');
      expect(() => buildWorldList({ readAt: time, worlds: [row(902)] }), String(time)).toThrow('readAt is no moment');
    }
    expect(() => buildWorldList({ readAt: null, worlds: [row(902)] })).toThrow('readAt is no moment');
    expect(() => buildWorldList({ worlds: [row(902)] })).toThrow('readAt is no moment');
  });

  it('throws on an ordinary or Hardcore world without a start, or with one before Hardcore Worlds opened', () => {
    const noStart = 'world 902 needs a start, and none before Hardcore Worlds opened';
    for (const kind of ['ordinary', 'hardcore']) {
      expect(() => built(row(902, kind, null, null)), kind).toThrow(noStart);
      expect(() => built(row(902, kind, '2026-11-04T10:59:59Z', null)), kind).toThrow(noStart);
      expect(exportsOf(built(row(902, kind, OPENED, null))).WORLD_ROWS).toEqual([[902, kind, OPENED_MS, null]]);
    }
    // Another save needs no dates.
    expect(exportsOf(built(row(902, 'other', null, null))).WORLD_ROWS).toEqual([[902, 'other', null, null]]);
  });

  it('throws on a world of another save that has a date', () => {
    const dated = 'world 902 is of another save and takes no dates';
    expect(() => built(row(902, 'other', OPENED, null))).toThrow(dated);
    expect(() => built(row(902, 'other', null, '2026-12-16T00:00:00Z'))).toThrow(dated);
    expect(() => built(row(902, 'other', OPENED, '2026-12-16T00:00:00Z'))).toThrow(dated);
    // A date that is no moment is named as that, whatever the kind.
    expect(() => built(row(902, 'other', '2026-12-16', null))).toThrow('world 902: from is no moment');
  });

  it('throws on an end that is not after the start', () => {
    expect(() => built(row(902, 'hardcore', OPENED, OPENED))).toThrow('world 902 ends before it begins');
    expect(() => built(row(902, 'hardcore', '2026-12-16T00:00:00Z', OPENED))).toThrow('world 902 ends before it begins');
    const aSecond = exportsOf(built(row(902, 'hardcore', OPENED, '2026-11-04T11:00:01Z'))).WORLD_ROWS;
    expect(aSecond).toEqual([[902, 'hardcore', OPENED_MS, OPENED_MS + 1000]]);
  });

  it('throws on anything beside the worlds and the time they were read', () => {
    expect(() => buildWorldList({ ...FACTS, sources: { list: 'somewhere' } })).toThrow('the facts have the field sources');
    expect(() => buildWorldList({ ...FACTS, what: 'worlds' })).toThrow('the facts have the field what');
    const noList = 'the facts hold no list of worlds';
    for (const worlds of [undefined, null, {}, 'worlds']) expect(() => buildWorldList({ readAt: READ, worlds }), String(worlds)).toThrow(noList);
    for (const facts of [undefined, null, [], 'facts']) expect(() => buildWorldList(facts), String(facts)).toThrow(noList);
  });

  describe('the file', () => {
    let dir = null;
    let factsFile = null;
    let listFile = null;
    const log = vi.fn();
    const said = () => log.mock.calls.map(([line]) => line).join('\n');
    beforeEach(() => {
      dir = mkdtempSync(path.join(os.tmpdir(), 'gearscape-world-list-'));
      factsFile = path.join(dir, 'worlds.json');
      listFile = path.join(dir, 'worldList.js');
      writeFileSync(factsFile, JSON.stringify(FACTS));
      log.mockClear();
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('is written from the facts, and a second run changes no byte', () => {
      // Three, two and one of a kind, so that a count under the wrong name shows.
      const facts = { ...FACTS, worlds: [...FACTS.worlds, row(904), row(905), row(906, 'hardcore')] };
      writeFileSync(factsFile, JSON.stringify(facts));
      expect(writeWorldList({ factsFile, listFile, log })).toBe(0);
      const written = readFileSync(listFile, 'utf8');
      expect(written).toBe(buildWorldList(facts));
      expect(said()).toContain('worlds: 3 ordinary, 2 Hardcore and 1 other');

      expect(writeWorldList({ factsFile, listFile, log })).toBe(0);
      expect(readFileSync(listFile, 'utf8')).toBe(written);
    });

    // What one check answers, and what it tells whoever runs it: the lines of that run alone, but for the count of worlds.
    // An exit code of 1 beside the words that all is well would send somebody the wrong way.
    const check = () => {
      log.mockClear();
      const exit = writeWorldList({ factsFile, listFile, check: true, log });
      return [exit, ...said().split('\n').filter((line) => !line.startsWith('worlds: '))];
    };
    const SAME = 'the list is what the facts make';
    const DIFFERS = 'the list differs from what the facts make: run the script without --check';

    it('--check writes nothing, exits 1 where the file is not what the facts make, and says what it found', () => {
      expect(check()).toEqual([1, `${listFile} is missing`]);
      expect(() => readFileSync(listFile)).toThrow();

      expect(writeWorldList({ factsFile, listFile, log })).toBe(0);
      expect(check()).toEqual([0, SAME]);

      // A row changed by hand in the list, and a fact changed without a run.
      const doctored = readFileSync(listFile, 'utf8').replace("[902, 'ordinary'", "[902, 'hardcore'");
      writeFileSync(listFile, doctored);
      expect(check()).toEqual([1, DIFFERS]);
      expect(readFileSync(listFile, 'utf8')).toBe(doctored);

      expect(writeWorldList({ factsFile, listFile, log })).toBe(0);
      expect(check()).toEqual([0, SAME]);
      writeFileSync(factsFile, JSON.stringify({ ...FACTS, worlds: [...FACTS.worlds, row(904)] }));
      expect(check()).toEqual([1, DIFFERS]);
    });

    it('writes nothing from facts it refuses', () => {
      writeFileSync(factsFile, JSON.stringify({ ...FACTS, worlds: [{ ...row(902), activity: 'what one does there' }] }));
      expect(() => writeWorldList({ factsFile, listFile, log })).toThrow('world 902 has the field activity');
      expect(() => readFileSync(listFile)).toThrow();
    });
  });

  describe('the command line', () => {
    it('takes --check and nothing else', () => {
      expect(argsOf([])).toEqual({ check: false });
      expect(argsOf(['--check'])).toEqual({ check: true });
      // A slip of the hand must not write the list where a check was meant.
      const usage = 'usage: node scripts/data/build-world-list.mjs [--check]\nunknown argument: ';
      const slips = [[['--chek'], '--chek'], [['check'], 'check'], [['--check', '--also'], '--also'], [['--also', '--check'], '--also']];
      for (const [argv, unknown] of slips) expect(() => argsOf(argv), argv.join(' ')).toThrow(new Error(`${usage}${unknown}`));
    });
  });

  describe('what is shipped', () => {
    // Read by each test, so that a missing file fails these tests and not the loading of this file.
    const read = (file) => readFileSync(file, 'utf8');

    it('the shipped file is what the script makes of the shipped facts', () => {
      expect(read(LIST_FILE)).toBe(buildWorldList(JSON.parse(read(FACTS_FILE))));
    });

    it('the shipped facts hold a number, a kind and two dates for each world, and nothing else', () => {
      const factsText = read(FACTS_FILE);
      const facts = JSON.parse(factsText);
      expect(Object.keys(facts)).toEqual(['readAt', 'worlds']);
      expect(facts.readAt).toBe(SHIPPED);
      expect(facts.worlds).toHaveLength(327);
      for (const each of facts.worlds) {
        expect(Object.keys(each), JSON.stringify(each)).toEqual(['world', 'kind', 'from', 'until']);
        expect(Number.isSafeInteger(each.world), JSON.stringify(each)).toBe(true);
        expect(['ordinary', 'hardcore'], JSON.stringify(each)).toContain(each.kind);
        for (const time of [each.from, each.until]) expect(time === null || MOMENT.test(time), JSON.stringify(each)).toBe(true);
      }
      // One world on a line and nothing between them: no word in the file but these.
      const lines = factsText.split('\n');
      expect(lines.slice(0, 3)).toEqual(['{', `  "readAt": "${SHIPPED}",`, '  "worlds": [']);
      expect(lines.slice(-3)).toEqual(['  ]', '}', '']);
      expect(lines).toHaveLength(327 + 6);
      for (const line of lines.slice(3, -3)) expect(line).toMatch(FACT_LINE);
      expect(factsText).not.toContain('\r');
    });

    it('the shipped list holds nothing but numbers, the three kinds and null', () => {
      const listText = read(LIST_FILE);
      const code = codeOf(listText);
      expect(code[0]).toMatch(/^export const LIST_READ_AT = \d+;$/);
      expect(code[1]).toBe('export const WORLD_ROWS = Object.freeze([');
      expect(code.at(-1)).toBe('].map((row) => Object.freeze(row)));');
      const rows = code.slice(2, -1);
      expect(rows).toHaveLength(327);
      for (const line of rows) expect(line).toMatch(LIST_LINE);
      // No address in a comment either.
      expect(listText).not.toMatch(/:\/\/|www\./);
      expect(listText).not.toContain('\r');
    });
  });
});
