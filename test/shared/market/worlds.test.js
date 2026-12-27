// What the number of a world says of the market of a character that was seen in it, and for how long the list may be believed.
// The rows are the shipped ones (shared/market/worldList.js). The sights are made up.
import { describe, expect, it } from 'vitest';
import { HARDCORE_OPENED } from '../../../src/shared/market/markets.js';
import { LIST_READ_AT, WORLD_ROWS } from '../../../src/shared/market/worldList.js';
import { LIST_LASTS_MS, signOf, worldAt } from '../../../src/shared/market/worlds.js';

const DAY = 24 * 60 * 60_000;
const NOW = Date.UTC(2026, 11, 27, 12);
const KINDS = ['ordinary', 'hardcore', 'other'];
// The nine worlds that Jagex took out of Hardcore Worlds on 16 December 2026. Only the day is known, so they end as it begins.
const ENDED = [642, 643, 650, 651, 655, 656, 669, 670, 672];
const ENDED_AT = Date.UTC(2026, 11, 16);
// Our own first reading of the list, which is where world 628 begins.
const FIRST_READ_AT = Date.UTC(2026, 11, 26, 21, 15, 1);
// The Hardcore worlds of today: world 628, and those of the launch post that still stand.
const HARDCORE_NOW = [
  628, 634, 635, 636, 637, 638, 639, 640, 641, 644, 645, 646, 647, 648, 649, 652, 653, 654, 657, 658, 659, 671, 673, 674,
];
// The worlds of another save.
const OTHER_SAVE = [345, 502, 540, 549, 558, 568, 570, 576, 578];
// The numbers from 301 to 700 that have no row: the worlds whose kind proves nothing, those that were not up at either
// reading, those only the wiki knows, and the numbers that stood in no list at all.
const NO_ROW = [
  318, 319, 334, 354, 383, 400, 401, 423, 460, 539, 548, 559, 565, 569, 572, 577, 581, 583, 584, 585, 586, 587, 588, 589,
  592, 593, 594, 598, 605, 616, 617, 632, 633, 665, 666, 675, 676, 677, 678, 679, 680, 681, 682, 683, 684, 685, 686, 687,
  688, 689, 690, 691, 696, 697,
];

// A character that was seen in two regions of the surface, away from Tutorial Island.
const sight = (world, more = {}) => ({ world, at: NOW, outside: true, tutorial: false, moved: true, ...more });

describe('the list of worlds', () => {
  it('holds 304 ordinary, 33 Hardcore and 9 other rows, and four fields in each', () => {
    const count = (kind) => WORLD_ROWS.filter((row) => row[1] === kind).length;
    expect([count('ordinary'), count('hardcore'), count('other')]).toEqual([304, 33, 9]);
    expect(WORLD_ROWS).toHaveLength(346);

    for (const row of WORLD_ROWS) {
      expect(Array.isArray(row) && row.length === 4, JSON.stringify(row)).toBe(true);
      const [world, kind, from, until] = row;
      expect(Number.isSafeInteger(world) && world > 0, JSON.stringify(row)).toBe(true);
      expect(KINDS, JSON.stringify(row)).toContain(kind);
      // No string but the kind: a time is a count of milliseconds, or there is none.
      for (const time of [from, until]) expect(time === null || Number.isSafeInteger(time), JSON.stringify(row)).toBe(true);
    }

    // The 24 Hardcore worlds of today, and the nine that ended.
    const hardcore = WORLD_ROWS.filter((row) => row[1] === 'hardcore');
    expect(hardcore.filter((row) => row[3] === null)).toHaveLength(24);
    expect(hardcore.filter((row) => row[3] !== null)).toEqual(ENDED.map((world) => [world, 'hardcore', HARDCORE_OPENED, ENDED_AT]));
  });

  // A Hardcore world that stood here as an ordinary one would prove the main game for a Hardcore character, and the counts
  // alone would not show it where another world took its place.
  it('names the Hardcore worlds of today, each from the opening but world 628', () => {
    const now = WORLD_ROWS.filter((row) => row[1] === 'hardcore' && row[3] === null);
    const startOf = (world) => (world === 628 ? FIRST_READ_AT : HARDCORE_OPENED);
    expect(now).toEqual(HARDCORE_NOW.map((world) => [world, 'hardcore', startOf(world), null]));
  });

  // An ordinary row is the one that can prove the main game, and the counts alone would not show a row for a number that
  // nobody read where it took the place of another. So the numbers without a row are named, which is one more list to keep
  // by hand at each reading, and the ordinary worlds are what is left of 301 to 700.
  it('runs from 301 to 700, and names the ordinary worlds by the numbers that have no row', () => {
    const numbers = WORLD_ROWS.map((row) => row[0]);
    expect([Math.min(...numbers), Math.max(...numbers)]).toEqual([301, 700]);

    const all = Array.from({ length: 400 }, (_, index) => 301 + index);
    expect(NO_ROW).toHaveLength(54);
    expect(all.filter((world) => !numbers.includes(world))).toEqual(NO_ROW);

    const notOrdinary = [...NO_ROW, ...HARDCORE_NOW, ...ENDED, ...OTHER_SAVE];
    const ordinary = WORLD_ROWS.filter((row) => row[1] === 'ordinary').map((row) => row[0]);
    expect(ordinary).toEqual(all.filter((world) => !notOrdinary.includes(world)));
  });

  it('is frozen, sorted by number, and names no world twice', () => {
    expect(Object.isFrozen(WORLD_ROWS)).toBe(true);
    expect(WORLD_ROWS.every((row) => Object.isFrozen(row))).toBe(true);
    const numbers = WORLD_ROWS.map((row) => row[0]);
    expect(numbers).toEqual([...new Set(numbers)].sort((a, b) => a - b));
  });

  it('dates a world by its kind: an ordinary one from the opening, another save not at all', () => {
    for (const [world, kind, from, until] of WORLD_ROWS) {
      if (kind === 'ordinary') expect([world, from, until]).toEqual([world, HARDCORE_OPENED, null]);
      if (kind === 'other') expect([world, from, until]).toEqual([world, null, null]);
      // No world was a Hardcore one before there were Hardcore Worlds, and none ends before it began.
      if (kind === 'hardcore') expect(from >= HARDCORE_OPENED && (until === null || until > from), String(world)).toBe(true);
    }
  });

  it('was read on 27 December 2026 at 02:04:32 UTC, and lasts 60 days', () => {
    expect(new Date(LIST_READ_AT).toISOString()).toBe('2026-12-27T02:04:32.000Z');
    expect(LIST_LASTS_MS).toBe(60 * DAY);
  });
});

describe('worldAt', () => {
  it('knows a Hardcore world only within its time', () => {
    expect(worldAt(642, Date.UTC(2026, 11, 10))).toBe('hardcore');
    expect(worldAt(642, Date.UTC(2026, 11, 17))).toBeNull();
    // The start counts and the end does not.
    expect(worldAt(642, HARDCORE_OPENED)).toBe('hardcore');
    expect(worldAt(642, HARDCORE_OPENED - 1)).toBeNull();
    expect(worldAt(642, ENDED_AT - 1)).toBe('hardcore');
    expect(worldAt(642, ENDED_AT)).toBeNull();
    // What became of them afterwards nobody read, so none of the nine is ever an ordinary world.
    for (const world of ENDED) {
      for (const at of [HARDCORE_OPENED - DAY, HARDCORE_OPENED, ENDED_AT - 1, ENDED_AT, NOW, LIST_READ_AT + LIST_LASTS_MS]) {
        expect(worldAt(world, at), `${world} at ${at}`).not.toBe('ordinary');
      }
    }
  });

  it('a Hardcore world of today counts from the opening', () => {
    expect(worldAt(634, HARDCORE_OPENED - 1)).toBeNull();
    expect(worldAt(634, HARDCORE_OPENED)).toBe('hardcore');
    expect(worldAt(634, NOW)).toBe('hardcore');
  });

  it('an ordinary world counts from the opening', () => {
    expect(worldAt(302, HARDCORE_OPENED - 1000)).toBeNull();
    expect(worldAt(302, HARDCORE_OPENED)).toBe('ordinary');
    expect(worldAt(302, NOW)).toBe('ordinary');
  });

  it('world 628 begins at our own first reading, and is nothing before it', () => {
    expect(worldAt(628, FIRST_READ_AT)).toBe('hardcore');
    expect(worldAt(628, FIRST_READ_AT - 1)).toBeNull();
    // The day only the wiki gives.
    expect(worldAt(628, Date.UTC(2026, 10, 16, 12))).toBeNull();
    expect(worldAt(628, HARDCORE_OPENED)).toBeNull();
  });

  it('a list more than 60 days old proves nothing and lists nothing but other modes', () => {
    const end = LIST_READ_AT + 60 * DAY;
    expect([worldAt(302, end), worldAt(634, end), worldAt(628, end)]).toEqual(['ordinary', 'hardcore', 'hardcore']);
    expect([worldAt(302, end + 1), worldAt(634, end + 1), worldAt(628, end + 1)]).toEqual([null, null, null]);
    expect(worldAt(345, end + 1)).toBe('other');
    expect(worldAt(345, end + 3650 * DAY)).toBe('other');
    expect(signOf(sight(302, { at: end }))).toEqual({ proves: 'main', listed: 'ordinary' });
    expect(signOf(sight(302, { at: end + 1 }))).toEqual({ proves: null, listed: null });
    expect(signOf(sight(634, { at: end + 1 }))).toEqual({ proves: null, listed: null });
  });

  it('another save is one at any time', () => {
    for (const world of OTHER_SAVE) {
      expect(worldAt(world, NOW), String(world)).toBe('other');
      expect(worldAt(world, Date.UTC(2020, 0, 1)), String(world)).toBe('other');
    }
    // It has no dates, so it needs no time to be known.
    expect(worldAt(345, null)).toBe('other');
    expect(worldAt(345, undefined)).toBe('other');
  });

  it('leaves out what nobody could place', () => {
    expect(worldAt(319, NOW)).toBeNull();
    expect(worldAt(539, NOW)).toBeNull();
    // The worlds whose kind proves nothing, those that were not up at either reading, and those only the wiki knows.
    const unplaced = [319, 334, 354, 383, 423, 565, 569, 318, 539, 548, 559, 577, 400, 401];
    for (const world of unplaced) expect(WORLD_ROWS.some((row) => row[0] === world), String(world)).toBe(false);
    expect(worldAt(999, NOW)).toBeNull();
  });

  it('places nothing without a number and a time', () => {
    for (const world of [null, undefined, '302', 302.5, NaN, [302], 0, -302]) expect(worldAt(world, NOW), String(world)).toBeNull();
    for (const at of [null, undefined, NaN, Infinity, String(NOW), new Date(NOW)]) {
      expect(worldAt(302, at), String(at)).toBeNull();
      expect(worldAt(634, at), String(at)).toBeNull();
    }
  });
});

describe('signOf', () => {
  it('proves by its kind', () => {
    expect(signOf(sight(302))).toEqual({ proves: 'main', listed: 'ordinary' });
    expect(signOf(sight(634))).toEqual({ proves: 'hardcore', listed: 'hardcore' });
    expect(signOf(sight(345))).toEqual({ proves: null, listed: 'other' });
  });

  it('proves nothing', () => {
    expect(signOf(sight(302, { outside: false }))).toEqual({ proves: null, listed: 'ordinary' });
    expect(signOf(sight(302, { outside: null }))).toEqual({ proves: null, listed: 'ordinary' });
    expect(signOf(sight(302, { tutorial: true }))).toEqual({ proves: null, listed: 'ordinary' });
    expect(signOf(sight(302, { tutorial: null }))).toEqual({ proves: null, listed: 'ordinary' });
    expect(signOf(sight(634, { outside: false }))).toEqual({ proves: null, listed: 'hardcore' });
    expect(signOf(sight(634, { outside: null }))).toEqual({ proves: null, listed: 'hardcore' });
    expect(signOf(sight(634, { tutorial: true }))).toEqual({ proves: null, listed: 'hardcore' });
    expect(signOf(sight(634, { tutorial: null }))).toEqual({ proves: null, listed: 'hardcore' });
    expect(signOf(sight(999))).toEqual({ proves: null, listed: null });
    expect(signOf(sight(null))).toEqual({ proves: null, listed: null });
    // A world that ended, a time before the opening, and nothing at all.
    expect(signOf(sight(642))).toEqual({ proves: null, listed: null });
    expect(signOf(sight(302, { at: HARDCORE_OPENED - 1 }))).toEqual({ proves: null, listed: null });
    expect(signOf({})).toEqual({ proves: null, listed: null });
    expect(signOf()).toEqual({ proves: null, listed: null });
    expect(signOf(null)).toEqual({ proves: null, listed: null });
  });

  // Where Death's Office lies on the map is not confirmed, so a character seen in one region alone may be standing in it.
  it('one region of the surface alone proves nothing, two prove the market of the world', () => {
    for (const [world, listed, market] of [[302, 'ordinary', 'main'], [634, 'hardcore', 'hardcore']]) {
      expect(signOf(sight(world, { moved: false })), String(world)).toEqual({ proves: null, listed });
      const { moved, ...without } = sight(world);
      expect(moved).toBe(true);
      expect(signOf(without), String(world)).toEqual({ proves: null, listed });
      expect(signOf(sight(world, { moved: true })), String(world)).toEqual({ proves: market, listed });
    }
  });

  // Each of the three is asked in a world of either kind. A rule that held for one kind alone would let a sight on Tutorial
  // Island prove a Hardcore character, or a sight without an answer prove the main game.
  it('takes nothing but a plain yes or no for an answer', () => {
    for (const [world, market] of [[302, 'main'], [634, 'hardcore']]) {
      // With all three said outright the sight proves, so each answer below is what takes the proof away.
      expect(signOf(sight(world)).proves, String(world)).toBe(market);
      for (const almost of [1, 'true', {}, null, undefined]) {
        expect(signOf(sight(world, { moved: almost })).proves, `${world} moved ${String(almost)}`).toBeNull();
        expect(signOf(sight(world, { outside: almost })).proves, `${world} outside ${String(almost)}`).toBeNull();
      }
      // On Tutorial Island, or without a plain answer that it is not.
      for (const almost of [true, 0, '', 'false', null, undefined]) {
        expect(signOf(sight(world, { tutorial: almost })).proves, `${world} tutorial ${String(almost)}`).toBeNull();
      }
    }
  });

  it('a character that moved on Tutorial Island, or off the surface, proves nothing', () => {
    for (const world of [302, 634]) {
      expect(signOf(sight(world, { tutorial: true, moved: true })).proves, String(world)).toBeNull();
      expect(signOf(sight(world, { outside: false, moved: true })).proves, String(world)).toBeNull();
    }
  });
});
