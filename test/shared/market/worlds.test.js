// What the number of a world says of the market of a character that was seen in it, and for how long the list may be believed.
// The rows are the shipped ones (shared/market/worldList.js). The sights are made up.
import { describe, expect, it } from 'vitest';
import { CLOCK_SLACK_MS, HARDCORE_OPENED } from '../../../src/shared/market/markets.js';
import { LIST_READ_AT, WORLD_ROWS } from '../../../src/shared/market/worldList.js';
import { LIST_LASTS_MS, signOf, wasHardcore, worldAt, worldsOf } from '../../../src/shared/market/worlds.js';

const DAY = 24 * 60 * 60_000;
// A time after the list was read.
const NOW = Date.UTC(2026, 11, 28, 12);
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
// Worlds that carry a flag of another mode or of a rule of their own, such as Deadman, speedrunning, PvP or Last Man Standing.
// What save such a world is of was read only from a file that is not approved as a source, so none of them has a row.
const FLAGGED = [326, 345, 365, 392, 469, 474, 502, 533, 540, 549, 558, 560, 561, 568, 570, 576, 578, 579, 580];
// The other numbers from 301 to 700 without a row: the worlds whose kind proves nothing, those that were not up at any
// reading, those only the wiki knows, and the numbers that stood in no list at all.
const NO_ROW = [
  318, 319, 334, 354, 383, 400, 401, 423, 460, 539, 548, 559, 565, 569, 572, 577, 581, 583, 584, 585, 586, 587, 588, 589,
  592, 593, 594, 598, 605, 616, 617, 632, 633, 665, 666, 675, 676, 677, 678, 679, 680, 681, 682, 683, 684, 685, 686, 687,
  688, 689, 690, 691, 696, 697,
];

// A character that was seen in two regions of the surface, away from Tutorial Island, at this moment.
const sight = (world, more = {}) => ({ world, at: NOW, now: NOW, outside: true, tutorial: false, moved: true, ...more });
// What the list says of a world at a time that is sure to be the present one, unless a test says otherwise.
const kindAt = (world, at, now = Math.max(at, LIST_READ_AT)) => worldAt(world, at, now);

describe('the list of worlds', () => {
  it('holds 294 ordinary and 33 Hardcore rows, and four fields in each', () => {
    const count = (kind) => WORLD_ROWS.filter((row) => row[1] === kind).length;
    expect([count('ordinary'), count('hardcore'), count('other')]).toEqual([294, 33, 0]);
    expect(WORLD_ROWS).toHaveLength(327);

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
    expect([NO_ROW.length, FLAGGED.length]).toEqual([54, 19]);
    const without = [...NO_ROW, ...FLAGGED].sort((a, b) => a - b);
    expect(all.filter((world) => !numbers.includes(world))).toEqual(without);

    const notOrdinary = [...without, ...HARDCORE_NOW, ...ENDED];
    const ordinary = WORLD_ROWS.filter((row) => row[1] === 'ordinary').map((row) => row[0]);
    expect(ordinary).toEqual(all.filter((world) => !notOrdinary.includes(world)));
  });

  it('is frozen, sorted by number, and names no world twice', () => {
    expect(Object.isFrozen(WORLD_ROWS)).toBe(true);
    expect(WORLD_ROWS.every((row) => Object.isFrozen(row))).toBe(true);
    const numbers = WORLD_ROWS.map((row) => row[0]);
    expect(numbers).toEqual([...new Set(numbers)].sort((a, b) => a - b));
  });

  it('dates a world by its kind: an ordinary one from the opening', () => {
    for (const [world, kind, from, until] of WORLD_ROWS) {
      if (kind === 'ordinary') expect([world, from, until]).toEqual([world, HARDCORE_OPENED, null]);
      // No world was a Hardcore one before there were Hardcore Worlds, and none ends before it began.
      if (kind === 'hardcore') expect(from >= HARDCORE_OPENED && (until === null || until > from), String(world)).toBe(true);
    }
  });

  it('was read on 27 December 2026 at 23:00:32 UTC, and lasts 60 days', () => {
    expect(new Date(LIST_READ_AT).toISOString()).toBe('2026-12-27T23:00:32.000Z');
    expect(LIST_LASTS_MS).toBe(60 * DAY);
  });
});

describe('worldAt', () => {
  it('knows a Hardcore world only within its time', () => {
    expect(kindAt(642, Date.UTC(2026, 11, 10))).toBe('hardcore');
    expect(kindAt(642, Date.UTC(2026, 11, 17))).toBeNull();
    // The start counts and the end does not.
    expect(kindAt(642, HARDCORE_OPENED)).toBe('hardcore');
    expect(kindAt(642, HARDCORE_OPENED - 1)).toBeNull();
    expect(kindAt(642, ENDED_AT - 1)).toBe('hardcore');
    expect(kindAt(642, ENDED_AT)).toBeNull();
    // What became of them afterwards nobody read, so none of the nine is ever an ordinary world.
    for (const world of ENDED) {
      for (const at of [HARDCORE_OPENED - DAY, HARDCORE_OPENED, ENDED_AT - 1, ENDED_AT, NOW, LIST_READ_AT + LIST_LASTS_MS]) {
        expect(kindAt(world, at), `${world} at ${at}`).not.toBe('ordinary');
      }
    }
  });

  it('a Hardcore world of today counts from the opening', () => {
    expect(kindAt(634, HARDCORE_OPENED - 1)).toBeNull();
    expect(kindAt(634, HARDCORE_OPENED)).toBe('hardcore');
    expect(kindAt(634, NOW)).toBe('hardcore');
  });

  it('an ordinary world counts from the opening', () => {
    expect(kindAt(302, HARDCORE_OPENED - 1000)).toBeNull();
    expect(kindAt(302, HARDCORE_OPENED)).toBe('ordinary');
    expect(kindAt(302, NOW)).toBe('ordinary');
  });

  it('world 628 begins at our own first reading, and is nothing before it', () => {
    expect(kindAt(628, FIRST_READ_AT)).toBe('hardcore');
    expect(kindAt(628, FIRST_READ_AT - 1)).toBeNull();
    // The day only the wiki gives.
    expect(kindAt(628, Date.UTC(2026, 10, 16, 12))).toBeNull();
    expect(kindAt(628, HARDCORE_OPENED)).toBeNull();
  });

  it('a list more than 60 days old lists nothing', () => {
    const end = LIST_READ_AT + 60 * DAY;
    expect([kindAt(302, end), kindAt(634, end), kindAt(628, end)]).toEqual(['ordinary', 'hardcore', 'hardcore']);
    expect([kindAt(302, end + 1), kindAt(634, end + 1), kindAt(628, end + 1)]).toEqual([null, null, null]);
    expect(signOf(sight(302, { at: end, now: end }))).toEqual({ proves: 'main', listed: 'ordinary' });
    expect(signOf(sight(302, { at: end + 1, now: end + 1 }))).toEqual({ proves: null, listed: null });
    expect(signOf(sight(634, { at: end + 1, now: end + 1 }))).toEqual({ proves: null, listed: null });
  });

  // The time of a sight is what the player's computer said. One that is set back by months would keep an old list alive for
  // as long as it stands there, so the age of the list is never judged by it.
  it('a clock that was set back does not make an old list young', () => {
    const end = LIST_READ_AT + 60 * DAY;
    for (const world of [302, 634, 628]) {
      expect(worldAt(world, NOW, end), String(world)).not.toBeNull();
      expect(worldAt(world, NOW, end + 1), String(world)).toBeNull();
      expect(worldAt(world, NOW, end + 300 * DAY), String(world)).toBeNull();
      expect(signOf(sight(world, { now: end + 1 })), String(world)).toEqual({ proves: null, listed: null });
    }
  });

  it('a list that nobody can tell the age of lists nothing', () => {
    for (const now of [null, undefined, NaN, Infinity, -Infinity, String(NOW), new Date(NOW)]) {
      expect(worldAt(302, NOW, now), String(now)).toBeNull();
      expect(worldAt(634, NOW, now), String(now)).toBeNull();
      expect(signOf(sight(302, { now })), String(now)).toEqual({ proves: null, listed: null });
      expect(signOf(sight(634, { now })), String(now)).toEqual({ proves: null, listed: null });
    }
    // Nor does one that would be read only later: then the present is not what it is said to be.
    expect(CLOCK_SLACK_MS).toBe(10 * 60_000);
    expect(worldAt(302, HARDCORE_OPENED, LIST_READ_AT - CLOCK_SLACK_MS)).toBe('ordinary');
    expect(worldAt(302, HARDCORE_OPENED, LIST_READ_AT - CLOCK_SLACK_MS - 1)).toBeNull();
  });

  it('a sight from later than now is of no known time', () => {
    expect(worldAt(302, NOW + CLOCK_SLACK_MS, NOW)).toBe('ordinary');
    expect(worldAt(302, NOW + CLOCK_SLACK_MS + 1, NOW)).toBeNull();
    expect(worldAt(634, NOW + CLOCK_SLACK_MS + 1, NOW)).toBeNull();
    // An older one is, as after a night with RuneLite closed.
    expect(worldAt(302, NOW - 20 * DAY, NOW)).toBe('ordinary');
  });

  // The shipped list has no such world now. The rule for one stands, as the list may name them again.
  it('another save is one at any time, and needs no time to be known', () => {
    const worlds = worldsOf({ rows: [[345, 'other', null, null], [302, 'ordinary', HARDCORE_OPENED, null]], readAt: LIST_READ_AT });
    for (const at of [NOW, Date.UTC(2020, 0, 1), LIST_READ_AT + 3650 * DAY, null, undefined]) {
      for (const now of [NOW, LIST_READ_AT + 3650 * DAY, null, undefined]) {
        expect(worlds.worldAt(345, at, now), `${at} ${now}`).toBe('other');
        expect(worlds.signOf(sight(345, { at, now })), `${at} ${now}`).toEqual({ proves: null, listed: 'other' });
      }
    }
    expect(worlds.worldAt(302, NOW, NOW)).toBe('ordinary');
    expect(worlds.worldAt(302, NOW, null)).toBeNull();
    expect(worlds.worldAt(634, NOW, NOW)).toBeNull();
    expect(worldAt(345, NOW, NOW)).toBeNull();
  });

  it('a list of worlds counts its age from its own reading', () => {
    const worlds = worldsOf({ rows: [[302, 'ordinary', HARDCORE_OPENED, null]], readAt: NOW + 100 * DAY });
    expect(worlds.worldAt(302, NOW + 160 * DAY, NOW + 160 * DAY)).toBe('ordinary');
    expect(worlds.worldAt(302, NOW + 160 * DAY, NOW + 160 * DAY + 1)).toBeNull();
  });

  it('leaves out what nobody could place', () => {
    expect(worldAt(319, NOW, NOW)).toBeNull();
    expect(worldAt(539, NOW, NOW)).toBeNull();
    // The worlds whose kind proves nothing, those that were not up at either reading, those only the wiki knows, and those
    // with a flag of their own.
    const unplaced = [319, 334, 354, 383, 423, 565, 569, 318, 539, 548, 559, 577, 400, 401, ...FLAGGED];
    for (const world of unplaced) expect(WORLD_ROWS.some((row) => row[0] === world), String(world)).toBe(false);
    expect(worldAt(999, NOW, NOW)).toBeNull();
  });

  it('places nothing without a number and a time', () => {
    for (const world of [null, undefined, '302', 302.5, NaN, [302], 0, -302]) expect(worldAt(world, NOW, NOW), String(world)).toBeNull();
    for (const at of [null, undefined, NaN, Infinity, -Infinity, String(NOW), new Date(NOW)]) {
      expect(worldAt(302, at, NOW), String(at)).toBeNull();
      expect(worldAt(634, at, NOW), String(at)).toBeNull();
    }
  });
});

// Asked only where a yes keeps something out. So it needs no sure time, and where it cannot tell it says yes.
describe('wasHardcore', () => {
  it('says yes of a world that stands as a Hardcore one, whatever the clock says', () => {
    for (const at of [NOW, HARDCORE_OPENED - 100 * DAY, LIST_READ_AT + 3650 * DAY, null, undefined, NaN]) {
      for (const world of HARDCORE_NOW) expect(wasHardcore(world, at), `${world} at ${at}`).toBe(true);
    }
  });

  it('says yes of one that ended until its end, and where the time is not known', () => {
    for (const world of ENDED) {
      expect(wasHardcore(world, ENDED_AT - 1), String(world)).toBe(true);
      expect(wasHardcore(world, ENDED_AT), String(world)).toBe(false);
      for (const at of [null, undefined, NaN]) expect(wasHardcore(world, at), `${world} at ${at}`).toBe(true);
    }
  });

  it('says no of any other', () => {
    for (const world of [302, 319, 345, 999, null, undefined, '634']) expect(wasHardcore(world, NOW), String(world)).toBe(false);
  });
});

describe('signOf', () => {
  it('proves by its kind', () => {
    expect(signOf(sight(302))).toEqual({ proves: 'main', listed: 'ordinary' });
    expect(signOf(sight(634))).toEqual({ proves: 'hardcore', listed: 'hardcore' });
    expect(signOf(sight(345))).toEqual({ proves: null, listed: null });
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
