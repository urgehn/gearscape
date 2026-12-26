import { describe, expect, it } from 'vitest';
import { addDays } from '../../../src/shared/portfolio/days.js';
import {
  KEPT_DAYS, USE_VERSION, cleanUse, emptyUse, judgedFrom, markTold, mergeUse, observe, setSave, useOf, watchOf, watchedFrom,
} from '../../../src/shared/portfolio/use.js';

const TODAY = '2026-12-26';
const ago = (n) => addDays(TODAY, -n);
// The days that many days ago, oldest first, as they are stored.
const daysAgo = (...counts) => counts.map(ago).sort();
// Every day from `from` days ago to `to` days ago.
const stretch = (from, to = 0) => Array.from({ length: from - to + 1 }, (_, i) => ago(from - i));

const [WHIP, BOW, CLAWS, SHARK] = [4151, 11235, 13652, 385];
const isGear = (id) => id !== SHARK;
const item = (over) => ({ first: ago(200), gone: null, banked: null, worn: [], fight: [], carried: [], ...over });

const reading = (over) => ({ day: TODAY, worn: [], carried: [], fighting: false, held: [], bankDay: null, ...over });
const seen = (use, over) => observe(use, reading(over), { isGear });

describe('observe', () => {
  it('starts from nothing', () => {
    expect(emptyUse()).toEqual({ days: [], fights: [], bankDays: [], items: {}, told: {}, save: null });
    expect([USE_VERSION, KEPT_DAYS]).toEqual([1, 400]);
  });

  it('notes the day, and since when each piece of gear is there', () => {
    const use = seen(emptyUse(), { worn: [WHIP], held: [WHIP, BOW, SHARK] });
    expect(use).toEqual({
      ...emptyUse(),
      days: [TODAY],
      items: { [WHIP]: item({ first: TODAY, worn: [TODAY] }), [BOW]: item({ first: TODAY }) },
    });
  });

  // An account whose gear was all there yesterday.
  const known = seen(emptyUse(), { day: ago(1), held: [WHIP, CLAWS, BOW] });

  it('keeps worn in a fight and carried in a fight apart', () => {
    const use = seen(known, { worn: [WHIP], carried: [CLAWS, SHARK], fighting: true, held: [WHIP, CLAWS, BOW, SHARK] });
    expect(use.fights).toEqual([TODAY]);
    expect(use.items).toEqual({
      [WHIP]: item({ first: ago(1), worn: [TODAY], fight: [TODAY] }),
      [CLAWS]: item({ first: ago(1), carried: [TODAY] }),
      [BOW]: item({ first: ago(1) }),
    });
  });

  it('takes what first shows up in the inventory in a fight for loot, and for gear brought along from the next day on', () => {
    const first = seen(known, { carried: [55], fighting: true, held: [55] });
    expect(first.items[55]).toEqual(item({ first: TODAY }));
    expect(seen(first, { day: addDays(TODAY, 1), carried: [55], fighting: true, held: [55] }).items[55]).toEqual(item({ first: TODAY, carried: [addDays(TODAY, 1)] }));
    // Put on in that same fight, it is worn.
    expect(seen(first, { worn: [55], fighting: true, held: [55] }).items[55]).toEqual(item({ first: TODAY, worn: [TODAY], fight: [TODAY] }));
  });

  it('takes what lies in the inventory outside a fight for no use', () => {
    const use = seen(emptyUse(), { carried: [CLAWS], held: [CLAWS] });
    expect(use.items[CLAWS]).toEqual(item({ first: TODAY }));
    expect(use.fights).toEqual([]);
  });

  it.each([['worn gear', 'worn'], ['the inventory', 'carried'], ['combat', 'fighting']])('does not call a day watched without %s', (_label, missing) => {
    const use = seen(emptyUse(), { worn: [WHIP], carried: [CLAWS], fighting: true, held: [WHIP, CLAWS], [missing]: null });
    expect(use.days).toEqual([]);
    expect(use.fights).toEqual([]);
  });

  it('still notes what a part of a reading shows', () => {
    const noInventory = seen(emptyUse(), { worn: [WHIP], carried: null, fighting: true, held: [WHIP] });
    expect(noInventory.items[WHIP]).toEqual(item({ first: TODAY, worn: [TODAY], fight: [TODAY] }));
    const noWorn = seen(known, { worn: null, carried: [CLAWS], fighting: true, held: [CLAWS] });
    expect(noWorn.items[CLAWS]).toEqual(item({ first: ago(1), carried: [TODAY] }));
    const noCombat = seen(emptyUse(), { worn: [WHIP], carried: [CLAWS], fighting: null, held: [WHIP, CLAWS] });
    expect(noCombat.items).toEqual({ [WHIP]: item({ first: TODAY, worn: [TODAY] }), [CLAWS]: item({ first: TODAY }) });
  });

  it('notes the day the bank was read, which can be an earlier one', () => {
    expect(seen(emptyUse(), { bankDay: ago(3) }).bankDays).toEqual([ago(3)]);
  });

  it('answers the very same object when nothing is new', () => {
    const now = { worn: [WHIP], carried: [CLAWS], fighting: true, held: [WHIP, CLAWS, BOW, SHARK], bankDay: ago(1) };
    const use = seen(emptyUse(), now);
    expect(seen(use, now)).toBe(use);
    expect(seen(use, { ...now, fighting: false })).toBe(use);
    expect(seen(use, { ...now, worn: null, carried: null, fighting: null })).toBe(use);
  });

  it('leaves what it was given as it was, and shares what did not change', () => {
    const before = seen(emptyUse(), { day: ago(1), worn: [WHIP], held: [WHIP, BOW] });
    const copy = structuredClone(before);
    const after = seen(before, { worn: [WHIP], held: [WHIP, BOW] });
    expect(before).toEqual(copy);
    expect(after.items[WHIP].worn).toEqual([ago(1), TODAY]);
    expect(after.items[BOW]).toBe(before.items[BOW]);
  });

  it('puts an earlier day in its place, and knows the gear since then', () => {
    const use = seen(seen(emptyUse(), { worn: [WHIP], held: [WHIP] }), { day: ago(2), worn: [WHIP], held: [WHIP] });
    expect(use.days).toEqual([ago(2), TODAY]);
    expect(use.items[WHIP]).toEqual(item({ first: ago(2), worn: [ago(2), TODAY] }));
  });

  it('keeps the newest 400 days of each list, and the first day all the same', () => {
    let use = emptyUse();
    for (const day of stretch(400)) use = seen(use, { day, worn: [WHIP], carried: [CLAWS], fighting: true, held: [WHIP, CLAWS], bankDay: day });
    const newest = stretch(399);
    expect(newest).toHaveLength(400);
    expect(use).toMatchObject({ days: newest, fights: newest, bankDays: newest });
    expect(use.items).toEqual({ [WHIP]: item({ first: ago(400), worn: newest, fight: newest }), [CLAWS]: item({ first: ago(400), carried: newest }) });
    // A day older than all that is kept changes nothing.
    expect(seen(use, { day: ago(400), worn: [WHIP], carried: [CLAWS], fighting: true, held: [WHIP, CLAWS], bankDay: ago(400) })).toBe(use);
  });
});

describe('observe: gear that left and came back', () => {
  // The bow was there and carried in a fight 20 days ago, and in nothing GearScape read 10 days ago.
  const before = seen(seen(emptyUse(), { day: ago(30), held: [WHIP, BOW] }), { day: ago(20), carried: [BOW], fighting: true, held: [WHIP, BOW] });
  const left = seen(before, { day: ago(10), held: [WHIP], bankDay: ago(10) });

  it('is gone once the bank was read that day and it is in no container', () => {
    expect(left.items[BOW]).toEqual(item({ first: ago(30), gone: ago(10), carried: [ago(20)] }));
    expect(left.items[WHIP]).toBe(before.items[WHIP]);
    // From the first day it was missed.
    expect(seen(left, { day: ago(9), held: [WHIP], bankDay: ago(9) }).items[BOW].gone).toBe(ago(10));
  });

  it.each([
    ['the bank was not read', { bankDay: null }],
    ['the bank was read the day before', { bankDay: ago(11) }],
    ['the plugin gave an older copy of the bank', { bankIsLive: false }],
    ['worn gear was not read', { worn: null }],
    ['the inventory was not read', { carried: null }],
    ['the reading does not say whether it was a fight', { fighting: null }],
    ['it is worn', { worn: [BOW] }],
    ['it is in the inventory', { carried: [BOW] }],
  ])('is not gone where %s', (_label, over) => {
    expect(seen(before, { day: ago(10), held: [WHIP], bankDay: ago(10), ...over }).items[BOW].gone).toBeNull();
  });

  // After a League the plugin goes on giving the bank it saw there, until the account's own is opened.
  it('comes in with an older copy of the bank as with any other', () => {
    const use = seen(left, { held: [WHIP, BOW], bankDay: ago(2), bankIsLive: false });
    expect(use.items[BOW]).toEqual(item({ first: TODAY, carried: [ago(20)] }));
    expect(use.bankDays).toEqual([ago(10), ago(2)]);
  });

  it('is known anew from the day it came back, and keeps its days of use', () => {
    expect(seen(left, { held: [WHIP, BOW] }).items[BOW]).toEqual(item({ first: TODAY, carried: [ago(20)] }));
    // A part of a reading shows it as well.
    expect(seen(left, { worn: [BOW], carried: null, fighting: null }).items[BOW]).toEqual(item({ first: TODAY, worn: [TODAY], carried: [ago(20)] }));
    // Back in the inventory in a fight, it may be a drop again.
    expect(seen(left, { carried: [BOW], fighting: true, held: [BOW] }).items[BOW]).toEqual(item({ first: TODAY, carried: [ago(20)] }));
  });

  it('was never away when it is back on the same day', () => {
    expect(seen(left, { day: ago(10), held: [WHIP, BOW] }).items[BOW]).toEqual(before.items[BOW]);
  });

  it('is the very same object while it stays away', () => {
    expect(seen(left, { day: ago(10), held: [WHIP], bankDay: ago(10) })).toBe(left);
  });
});

describe('observe: since when gear is in the bank', () => {
  // What the bank held on that day; the rest of the reading says nothing of it.
  const bankOf = (use, day, inBank, over) => seen(use, { day, held: inBank, inBank, bankDay: day, ...over });
  const bankedIn = (use) => Object.fromEntries(Object.entries(use.items).map(([id, { banked }]) => [id, banked]));
  const before = bankOf(bankOf(emptyUse(), ago(20), [WHIP, BOW, SHARK]), ago(10), [WHIP, BOW, CLAWS]);

  it('is the first day of the readings in a row that had it', () => {
    expect(bankedIn(before)).toEqual({ [WHIP]: ago(20), [BOW]: ago(20), [CLAWS]: ago(10) });
    const without = bankOf(before, ago(5), [WHIP, CLAWS]);
    expect(bankedIn(without)).toEqual({ [WHIP]: ago(20), [BOW]: null, [CLAWS]: ago(10) });
    // Back in it, it counts from there.
    expect(bankedIn(bankOf(without, ago(2), [WHIP, BOW]))).toEqual({ [WHIP]: ago(20), [BOW]: ago(2), [CLAWS]: null });
  });

  it('is nothing for gear that is worn or carried while the bank is read', () => {
    const use = bankOf(before, ago(5), [CLAWS], { worn: [WHIP], carried: [BOW], held: [WHIP, BOW, CLAWS] });
    expect(bankedIn(use)).toEqual({ [WHIP]: null, [BOW]: null, [CLAWS]: ago(10) });
    expect(use.items[WHIP]).toMatchObject({ first: ago(20), gone: null });
  });

  // The plugin gives the bank of the last time it was open with every snapshot, and the time it was read.
  it('goes by the day the bank was read, not by the day of the reading', () => {
    const use = seen(emptyUse(), { held: [WHIP], inBank: [WHIP], bankDay: ago(3), bankIsLive: false });
    expect(use.items[WHIP]).toEqual(item({ first: TODAY, banked: ago(3) }));
    expect(use.bankDays).toEqual([ago(3)]);
  });

  it('stays as it was while the bank is not read, and is the very same object while the bank says the same', () => {
    expect(bankedIn(seen(before, { worn: [WHIP], held: [WHIP] }))).toEqual(bankedIn(before));
    expect(bankedIn(seen(before, { inBank: null, bankDay: ago(1) }))).toEqual(bankedIn(before));
    expect(bankOf(before, ago(10), [WHIP, BOW, CLAWS])).toBe(before);
    expect(bankOf(before, ago(10), [WHIP, BOW, CLAWS], { bankIsLive: false })).toBe(before);
  });

  it('learns nothing of now from a bank that is older than the newest one', () => {
    for (const inBank of [[WHIP], [WHIP, BOW, CLAWS]]) expect(bankedIn(bankOf(before, ago(15), inBank, { day: TODAY }))).toEqual(bankedIn(before));
  });

  it('starts at the day it is after one noted while the clock was wrong', () => {
    const wrong = bankOf(emptyUse(), addDays(TODAY, 300), [WHIP, BOW]);
    expect(bankedIn(bankOf(wrong, TODAY, [WHIP]))).toEqual({ [WHIP]: TODAY, [BOW]: null });
  });
});

// Gear GearScape has known for long and never saw in use, of an account it saw fighting on enough days: idle.
const FIGHTS = daysAgo(20, 15, 10, 8, 5);
const WATCHED = [ago(30), ...FIGHTS];
const usual = ({ days = WATCHED, fights = FIGHTS, bankDays = [], ...over } = {}) => ({
  ...emptyUse(), days, fights, bankDays, items: { [WHIP]: item({ first: ago(30), ...over }) },
});
const ask = (over) => ({ today: TODAY, idleDays: 30, watching: true, wornOn: null, ...over });
const stateOf = (use, over) => useOf(use, [WHIP], ask(over)).state;

describe('useOf: worn', () => {
  it('while the last reading of worn gear that shows it is within the days asked for', () => {
    expect(stateOf(usual(), { wornOn: TODAY })).toBe('worn');
    expect(stateOf(usual(), { wornOn: ago(29) })).toBe('worn');
    expect(stateOf(usual(), { wornOn: ago(30) })).toBe('idle');
  });

  it('comes before all else, also with the recording off and for gear not noted yet', () => {
    expect(stateOf(usual({ fight: FIGHTS }), { wornOn: TODAY })).toBe('worn');
    expect(stateOf(usual(), { wornOn: TODAY, watching: false })).toBe('worn');
    expect(stateOf(emptyUse(), { wornOn: TODAY })).toBe('worn');
  });
});

describe('useOf: often', () => {
  it('from 5 days in a fight, worn or carried', () => {
    expect(stateOf(usual({ fight: daysAgo(20, 15, 10), carried: daysAgo(8, 5) }))).toBe('often');
    expect(stateOf(usual({ fight: daysAgo(20, 15, 10), carried: daysAgo(8) }))).toBe('recent');
  });

  it('counts a day it was both worn and carried once', () => {
    expect(stateOf(usual({ fight: daysAgo(20, 15, 10), carried: daysAgo(15, 10, 8) }))).toBe('recent');
  });

  it('only on a third or more of the days the account was seen fighting', () => {
    const fight = daysAgo(5, 4, 3, 2, 1);
    expect(stateOf(usual({ fights: stretch(15, 1), fight }))).toBe('often'); // 5 of 15
    expect(stateOf(usual({ fights: stretch(16, 1), fight }))).toBe('recent'); // 5 of 16
  });

  it('counts the days before it was gone for a while too: it is gear the account fights with', () => {
    expect(stateOf(usual({ first: ago(1), fight: FIGHTS }))).toBe('often');
  });

  it('looks at the last 30 days, whatever the days asked for', () => {
    expect(stateOf(usual({ fight: daysAgo(29, 28, 27, 26, 25), fights: stretch(29).slice(0, 5) }))).toBe('often');
    expect(stateOf(usual({ fight: daysAgo(30, 28, 27, 26, 25), fights: stretch(29).slice(0, 5) }))).toBe('recent');
    expect(stateOf(usual({ fight: daysAgo(28, 27, 26, 25, 24), fights: stretch(28, 24) }), { idleDays: 14 })).toBe('often');
  });
});

describe('useOf: recent', () => {
  it('worn, or in a fight, within the days asked for', () => {
    for (const list of ['worn', 'fight', 'carried']) {
      expect(stateOf(usual({ [list]: [ago(29)] })), list).toBe('recent');
      expect(stateOf(usual({ [list]: [ago(30)] })), list).toBe('idle');
    }
  });

  it('goes by the days asked for', () => {
    const use = usual({ first: ago(200), worn: [ago(40)], fights: daysAgo(50, 40, 30, 20, 5) });
    expect(stateOf(use, { idleDays: 60 })).toBe('recent');
    expect(stateOf(use, { idleDays: 30 })).toBe('unknown'); // only 2 of those fights are in the last 30 days
  });
});

describe('useOf: idle', () => {
  it('only once the gear itself has been there long enough', () => {
    expect(stateOf(usual({ first: ago(30) }))).toBe('idle');
    expect(stateOf(usual({ first: ago(29) }))).toBe('unknown');
  });

  it('not for what came yesterday, however long the account was watched', () => {
    const answer = useOf(usual({ first: ago(1), days: stretch(100), fights: stretch(100), bankDays: stretch(100) }), [WHIP], ask());
    expect(answer).toEqual({
      state: 'unknown', first: ago(1), lastWorn: null, lastFight: null, wornDays: 0, fightDays: 0,
      watchedDays: 2, foughtDays: 2, windowWatched: 2, windowFights: 2, thin: true, bankedSince: null, bankReads: 0, lacks: 'new', watchedSince: ago(100),
    });
  });

  // A reading that lacks a part shows that the gear is there, and makes no watched day.
  it('not before the account was watched for as long, however long the gear is there', () => {
    const since = (days, over) => useOf(usual({ first: ago(200), days: [ago(days), ...FIGHTS], ...over }), [WHIP], ask());
    expect(since(30)).toMatchObject({ state: 'idle', lacks: null, watchedSince: ago(30) });
    expect(since(29)).toMatchObject({ state: 'unknown', lacks: 'new', first: ago(200), watchedSince: ago(29) });
    // What was seen is known at once.
    expect(since(29, { worn: [ago(3)] })).toMatchObject({ state: 'recent', lacks: null });
    expect(stateOf(usual({ first: ago(200), days: [ago(29), ...FIGHTS], fights: daysAgo(13, 9, 8, 7, 5) }), { idleDays: 14 })).toBe('idle');
  });

  it('not for what passed through the account long ago and came back yesterday', () => {
    let use = emptyUse();
    // A bow bought and sold on again 197 days ago, and another one yesterday.
    for (const day of stretch(200)) use = seen(use, { day, worn: [WHIP], fighting: day !== ago(197), held: [ago(197), ago(1), TODAY].includes(day) ? [WHIP, BOW] : [WHIP], bankDay: day });
    expect(use.items[BOW]).toEqual(item({ first: ago(1) }));
    expect(useOf(use, [BOW], ask())).toMatchObject({ state: 'unknown', lacks: 'new', first: ago(1), watchedDays: 2 });
    expect(useOf(use, [BOW], ask({ today: addDays(TODAY, 5), idleDays: 14 })).state).toBe('unknown');
  });

  it('needs 5 days with a fight in that time', () => {
    expect(stateOf(usual({ fights: daysAgo(20, 15, 10, 5) }))).toBe('unknown');
    expect(stateOf(usual({ fights: daysAgo(29, 15, 10, 8, 5) }))).toBe('idle');
    expect(stateOf(usual({ fights: daysAgo(30, 15, 10, 8, 5) }))).toBe('unknown');
  });

  it('learns nothing from days without a fight', () => {
    expect(stateOf(usual({ days: stretch(100), fights: [] }))).toBe('unknown');
  });

  it('needs those days spread over half of the time, not all in one week', () => {
    expect(stateOf(usual({ days: stretch(30), fights: stretch(9, 3) }))).toBe('unknown');
    expect(stateOf(usual({ fights: daysAgo(20, 15, 10, 8, 5) }))).toBe('idle'); // 15 days apart
    expect(stateOf(usual({ fights: daysAgo(19, 15, 10, 8, 5) }))).toBe('unknown'); // 14
  });

  it.each([[14, 7], [60, 30], [90, 45]])('needs with %i days asked for a spread of %i', (idleDays, spread) => {
    const fights = (oldest) => daysAgo(oldest, 4, 3, 2, 1);
    expect(stateOf(usual({ first: ago(200), days: stretch(100), fights: fights(spread + 1) }), { idleDays })).toBe('idle');
    expect(stateOf(usual({ first: ago(200), days: stretch(100), fights: fights(spread) }), { idleDays })).toBe('unknown');
    expect(stateOf(usual({ first: ago(idleDays), days: stretch(100), fights: fights(spread + 1) }), { idleDays })).toBe('idle');
    expect(stateOf(usual({ first: ago(idleDays - 1), days: stretch(100), fights: fights(spread + 1) }), { idleDays })).toBe('unknown');
  });

  it('not once the watching stopped a week ago', () => {
    const fights = daysAgo(28, 20, 15, 12, 10);
    expect(stateOf(usual({ fights, days: daysAgo(30, 7) }))).toBe('idle');
    expect(stateOf(usual({ fights, days: daysAgo(30, 8) }))).toBe('unknown');
    expect(stateOf(usual({ fights, days: [] }))).toBe('unknown');
  });

  it('not with the recording off', () => {
    expect(stateOf(usual(), { watching: false })).toBe('unknown');
  });

  it('not on the first day', () => {
    const use = seen(emptyUse(), { worn: [WHIP], carried: [CLAWS], fighting: true, held: [WHIP, CLAWS, BOW], bankDay: TODAY });
    expect(useOf(use, [BOW], ask()).state).toBe('unknown');
  });

  it('not on days dated after today, noted while the clock was wrong', () => {
    const later = [addDays(TODAY, 300), addDays(TODAY, 301)];
    expect(stateOf(usual({ fights: [...daysAgo(20, 10, 5), ...later] }))).toBe('unknown');
    expect(stateOf(usual({ fights: daysAgo(28, 20, 15, 12, 10), days: [ago(8), ...later] }))).toBe('unknown');
    expect(useOf(usual({ worn: later, days: later }), [WHIP], ask())).toMatchObject({ lastWorn: null, wornDays: 0, watchedDays: 0 });
  });
});

describe('useOf: what is lacking while it cannot tell', () => {
  const lacks = (use, over) => useOf(use, [WHIP], ask(over)).lacks;

  it('names the recording that is turned off before all else', () => {
    expect(lacks(emptyUse(), { watching: false })).toBe('off');
    expect(lacks(usual({ first: ago(1) }), { watching: false })).toBe('off');
  });

  it('then gear that is not there for long enough, or was never noted', () => {
    expect(lacks(emptyUse())).toBe('new');
    expect(lacks(usual({ first: ago(29), days: [], fights: [] }))).toBe('new');
  });

  it('then the watching that stopped or never began', () => {
    expect(lacks(usual({ days: daysAgo(28, 8), fights: [] }))).toBe('stopped');
    expect(lacks(usual({ days: daysAgo(12, 8), fights: [] }))).toBe('stopped');
    expect(lacks(usual({ days: [], fights: [] }))).toBe('stopped');
  });

  it('then the watching that has not gone on for long enough', () => {
    expect(lacks(usual({ first: ago(90), days: stretch(29), fights: [] }))).toBe('new');
    expect(lacks(usual({ first: ago(90), days: stretch(30), fights: [] }))).toBe('fights');
  });

  it('then days with a fight, of which it gives the number in the days asked for', () => {
    const use = usual({ first: ago(200), days: stretch(60), fights: [...stretch(60, 40), ...daysAgo(20, 5)] });
    expect(useOf(use, [WHIP], ask())).toMatchObject({ state: 'unknown', lacks: 'fights', windowFights: 2, foughtDays: 23, windowWatched: 30 });
    expect(useOf(usual({ days: stretch(60), fights: [] }), [WHIP], ask())).toMatchObject({ lacks: 'fights', windowFights: 0 });
  });

  it('then fights that lie further apart', () => {
    expect(useOf(usual({ days: stretch(60), fights: stretch(20, 10) }), [WHIP], ask())).toMatchObject({ state: 'unknown', lacks: 'spread', windowFights: 11 });
  });

  it('and nothing where it can tell', () => {
    expect(lacks(usual())).toBeNull();
    expect(lacks(usual({ worn: [ago(3)], days: [] }))).toBeNull();
    expect(lacks(emptyUse(), { wornOn: TODAY, watching: false })).toBeNull();
  });
});

describe('useOf: the figures', () => {
  it('counts from the day the gear was first seen', () => {
    const use = usual({
      first: ago(40), days: stretch(100), fights: daysAgo(90, 41, 40, 20, 15), bankDays: daysAgo(60, 40, 3),
      worn: daysAgo(40, 35, 33), fight: daysAgo(35), carried: daysAgo(38, 35, 31), banked: ago(40),
    });
    expect(useOf(use, [WHIP], ask())).toEqual({
      state: 'unknown', first: ago(40), lastWorn: ago(33), lastFight: ago(31), wornDays: 3, fightDays: 3,
      watchedDays: 41, foughtDays: 3, windowWatched: 30, windowFights: 2, thin: false, bankedSince: ago(40), bankReads: 2, lacks: 'fights', watchedSince: ago(100),
    });
  });

  it('counts the days of use since then as well, and still knows an earlier one', () => {
    const use = usual({ first: ago(10), days: stretch(100), worn: daysAgo(80, 60, 10, 9), carried: daysAgo(70, 8) });
    expect(useOf(use, [WHIP], ask())).toMatchObject({ first: ago(10), wornDays: 2, fightDays: 1, lastWorn: ago(9), lastFight: ago(8) });
    expect(useOf(usual({ first: ago(1), carried: [ago(70)] }), [WHIP], ask())).toMatchObject({ fightDays: 0, lastFight: ago(70) });
  });

  it('calls it thin while fewer than half of the days were watched', () => {
    const thin = (days, idleDays) => useOf(usual({ first: ago(200), days }), [WHIP], ask({ idleDays })).thin;
    expect(thin(stretch(14), 30)).toBe(false); // 15 of 30
    expect(thin(stretch(13), 30)).toBe(true);
    expect(thin([...stretch(60, 30), ...stretch(13)], 30)).toBe(true); // the days before do not count
    expect(thin(stretch(6), 14)).toBe(false); // 7 of 14
    expect(thin(stretch(5), 14)).toBe(true);
  });

  it('remembers a use of long ago', () => {
    expect(useOf(usual({ carried: [ago(80)], first: ago(90) }), [WHIP], ask())).toMatchObject({ state: 'idle', lastFight: ago(80), lastWorn: null });
    expect(useOf(usual({ worn: [ago(80)], first: ago(90) }), [WHIP], ask())).toMatchObject({ state: 'idle', lastFight: null, lastWorn: ago(80) });
    expect(useOf(usual(), [WHIP], ask())).toMatchObject({ state: 'idle', lastFight: null, lastWorn: null });
  });

  it('knows nothing of gear that was never noted', () => {
    expect(useOf(usual({ days: stretch(100), bankDays: stretch(100) }), [BOW], ask())).toEqual({
      state: 'unknown', first: null, lastWorn: null, lastFight: null, wornDays: 0, fightDays: 0,
      watchedDays: 0, foughtDays: 0, windowWatched: 0, windowFights: 0, thin: true, bankedSince: null, bankReads: 0, lacks: 'new', watchedSince: ago(100),
    });
  });

  it('reads the charged and the uncharged version as one', () => {
    const [CHARGED, EMPTY, UNSEEN] = [12926, 12924, 99_999];
    const use = {
      ...usual({ days: stretch(100), fights: FIGHTS }),
      items: {
        [CHARGED]: item({ first: ago(10), worn: daysAgo(9, 8), fight: daysAgo(8) }),
        [EMPTY]: item({ first: ago(60), worn: daysAgo(50, 9), carried: daysAgo(20, 8) }),
      },
    };
    expect(useOf(use, [EMPTY, CHARGED, UNSEEN], ask())).toMatchObject({
      state: 'recent', first: ago(60), lastWorn: ago(8), lastFight: ago(8), wornDays: 3, fightDays: 2, watchedDays: 61,
    });
  });

  it('says since when the family is in the bank, by the versions that are there now, and on how many days that was read', () => {
    const [CHARGED, EMPTY] = [12926, 12924];
    const inBank = (charged, empty, over) => {
      const items = { [CHARGED]: item({ banked: charged }), [EMPTY]: item({ banked: empty }) };
      const { bankedSince, bankReads } = useOf({ ...usual({ bankDays: daysAgo(60, 40, 12, 9, 2) }), items }, [CHARGED, EMPTY], ask(over));
      return [bankedSince, bankReads];
    };
    expect(inBank(ago(40), ago(9))).toEqual([ago(40), 4]);
    expect(inBank(ago(9), ago(40))).toEqual([ago(40), 4]);
    expect(inBank(null, ago(9))).toEqual([ago(9), 2]);
    expect(inBank(null, null)).toEqual([null, 0]);
    // Noted while the clock was wrong.
    expect(inBank(addDays(TODAY, 1), null)).toEqual([null, 0]);
    expect(inBank(ago(40), null, { today: ago(9) })).toEqual([ago(40), 3]);
    // With the noting turned off later readings are not known, and it may have left the bank since.
    expect(inBank(ago(40), ago(9), { watching: false })).toEqual([null, 0]);
  });

  it('goes on counting where one version took the place of another, and starts again where none was there', () => {
    const [FULL, HALF, EMPTY] = [4720, 4898, 4902];
    const since = (items) => useOf({ ...usual(), items }, [EMPTY, FULL, HALF], ask()).first;
    // Worn down: each one is gone on the day the bank shows the next, or later.
    expect(since({ [FULL]: item({ first: ago(90), gone: ago(60) }), [HALF]: item({ first: ago(60), gone: ago(40) }), [EMPTY]: item({ first: ago(45) }) })).toBe(ago(90));
    // Sold, and another one a day later.
    expect(since({ [FULL]: item({ first: ago(90), gone: ago(61) }), [HALF]: item({ first: ago(60), gone: ago(40) }), [EMPTY]: item({ first: ago(45) }) })).toBe(ago(60));
    expect(since({ [FULL]: item({ first: ago(90), gone: ago(46) }), [EMPTY]: item({ first: ago(45) }) })).toBe(ago(45));
    // One that was there all along bridges any gap of the others.
    expect(since({ [FULL]: item({ first: ago(90) }), [HALF]: item({ first: ago(80), gone: ago(70) }), [EMPTY]: item({ first: ago(3) }) })).toBe(ago(90));
  });

  it('answers for 800 items with full lists in no noticeable time', () => {
    const all = stretch(399);
    const items = Object.fromEntries(Array.from({ length: 800 }, (_, i) => [i + 1, item({ first: ago(399), worn: all, fight: all, carried: all })]));
    // As a file gives it: no two days are the same text in memory.
    const use = JSON.parse(JSON.stringify({ ...emptyUse(), days: all, fights: all, bankDays: all, items }));
    const times = Array.from({ length: 5 }, () => {
      const start = performance.now();
      for (let id = 1; id <= 800; id += 1) useOf(use, [id], ask());
      return performance.now() - start;
    });
    expect(useOf(use, [800], ask())).toMatchObject({ state: 'often', wornDays: 400, fightDays: 400, watchedDays: 400 });
    // Some 8 ms on a desktop. The fastest of five, with room for a slow and busy machine: neither may fail this one.
    expect(Math.min(...times)).toBeLessThan(500);
  });
});

describe('watchedFrom', () => {
  it('is the day on which both the gear and the watching were there', () => {
    expect(watchedFrom({ first: ago(3), watchedSince: ago(100) })).toBe(ago(3));
    expect(watchedFrom({ first: ago(100), watchedSince: ago(3) })).toBe(ago(3));
    expect(watchedFrom({ first: ago(3), watchedSince: null })).toBe(ago(3));
  });
});

describe('judgedFrom', () => {
  it('is the day on which both the gear and the watching are there for as long as asked', () => {
    expect(judgedFrom({ first: ago(3), watchedSince: ago(100) }, 30)).toBe(addDays(TODAY, 27));
    expect(judgedFrom({ first: ago(100), watchedSince: ago(3) }, 30)).toBe(addDays(TODAY, 27));
    expect(judgedFrom({ first: ago(3), watchedSince: null }, 14)).toBe(addDays(TODAY, 11));
  });

  it('is the day from which the use is no longer too new', () => {
    for (const [first, days] of [[ago(5), stretch(60)], [ago(60), stretch(5)], [ago(5), stretch(5)]]) {
      const use = usual({ first, days, fights: [] });
      const from = judgedFrom(useOf(use, [WHIP], ask()), 30);
      const lacksOn = (today) => useOf({ ...use, days: [...use.days, today] }, [WHIP], ask({ today })).lacks;
      expect([addDays(from, -1), from].map(lacksOn)).toEqual(['new', 'fights']);
    }
  });
});

describe('watchOf', () => {
  const watch = (use, over) => watchOf({ ...emptyUse(), ...use }, { today: TODAY, idleDays: 30, watching: true, ...over });

  it('has never seen anything before the first complete reading', () => {
    expect(watch({})).toEqual({ state: 'never', since: null, last: null, days: 0, readyOn: null });
    expect(watch({ days: [addDays(TODAY, 9)] })).toMatchObject({ state: 'never', since: null });
  });

  it('has started, and says from which day it can tell', () => {
    expect(watch({ days: [TODAY] })).toEqual({ state: 'started', since: TODAY, last: TODAY, days: 1, readyOn: '2027-01-25' });
    expect(watch({ days: daysAgo(29, 2, 0), fights: daysAgo(2) })).toEqual({
      state: 'started', since: ago(29), last: TODAY, days: 3, readyOn: addDays(TODAY, 1),
    });
  });

  it('is ready once the days asked for have passed', () => {
    expect(watch({ days: daysAgo(30, 0) })).toMatchObject({ state: 'ready', readyOn: TODAY });
    expect(watch({ days: daysAgo(30, 0) }, { idleDays: 60 })).toMatchObject({ state: 'started', readyOn: addDays(TODAY, 30) });
    expect(watch({ days: daysAgo(14, 0) }, { idleDays: 14 })).toMatchObject({ state: 'ready' });
  });

  it('has stopped after more than 7 days with nothing, also in its first weeks', () => {
    expect(watch({ days: daysAgo(60, 7) })).toMatchObject({ state: 'ready', last: ago(7) });
    expect(watch({ days: daysAgo(60, 8) })).toMatchObject({ state: 'stopped', since: ago(60), last: ago(8) });
    expect(watch({ days: daysAgo(12, 8) })).toMatchObject({ state: 'stopped' });
  });

  it('is off when the player turned it off, whatever was noted before', () => {
    expect(watch({ days: daysAgo(60, 0) }, { watching: false })).toMatchObject({ state: 'off', since: ago(60), days: 2 });
    expect(watch({}, { watching: false })).toMatchObject({ state: 'off', since: null });
  });
});

describe('cleanUse', () => {
  const SAVE = { xp: 120_000_000, day: TODAY, skills: { attack: 90_000_000, sailing: 0 }, other: null, otherDay: null };
  const BOTH = { ...SAVE, other: 4_000_000, otherDay: ago(5) };
  const whole = {
    days: daysAgo(2, 1), fights: daysAgo(1), bankDays: daysAgo(2),
    items: { [WHIP]: item({ first: ago(9), banked: ago(2), worn: daysAgo(2, 1), fight: daysAgo(1) }) },
    told: { 'fall:whip': ago(1) }, save: SAVE,
  };

  it('gives back what was written', () => {
    expect(cleanUse(JSON.parse(JSON.stringify({ version: 1, accountId: 'rsn:tester', ...whole })))).toEqual({ use: whole, dropped: 0 });
    expect(cleanUse({ ...whole, save: BOTH })).toEqual({ use: { ...whole, save: BOTH }, dropped: 0 });
    const gone = { ...whole, items: { [WHIP]: item({ first: ago(9), gone: ago(3) }) } };
    expect(cleanUse(gone)).toEqual({ use: gone, dropped: 0 });
  });

  it('reads what was written before gear could be gone or in the bank, and before the other save had a day and the own one skills', () => {
    const older = { ...whole, items: { [WHIP]: { first: ago(9), worn: daysAgo(2, 1), fight: daysAgo(1), carried: [] } }, save: { xp: 120_000_000, day: ago(2), other: 4_000_000 } };
    const items = { [WHIP]: item({ first: ago(9), worn: daysAgo(2, 1), fight: daysAgo(1) }) };
    expect(cleanUse(older)).toEqual({ use: { ...whole, items, save: { ...BOTH, day: ago(2), skills: null, otherDay: ago(2) } }, dropped: 0 });
    expect(cleanUse({ ...whole, save: { xp: 120_000_000, day: TODAY, other: null } })).toEqual({ use: { ...whole, save: { ...SAVE, skills: null } }, dropped: 0 });
  });

  it('keeps the save without its skills where those are damaged, and gear without the day it came into the bank', () => {
    for (const skills of [{ attack: -1 }, { attack: '5' }, { attack: null }, ['attack'], 'attack', 7]) {
      expect(cleanUse({ ...whole, save: { ...SAVE, skills } }), JSON.stringify(skills)).toEqual({ use: { ...whole, save: { ...SAVE, skills: null } }, dropped: 1 });
    }
    expect(cleanUse({ ...whole, save: { ...SAVE, skills: null } })).toEqual({ use: { ...whole, save: { ...SAVE, skills: null } }, dropped: 0 });
    const { use, dropped } = cleanUse({ items: { 1: item({ banked: 'soon' }), 2: item({ banked: 0 }) } });
    expect([use.items[1].banked, use.items[2].banked, dropped]).toEqual([null, null, 2]);
  });

  // To lose the save over it would let the next League in as the account's own.
  it('gives the other save a day exactly where there is one', () => {
    expect(cleanUse({ ...whole, save: { ...BOTH, otherDay: null } }).use.save).toEqual({ ...BOTH, otherDay: TODAY });
    expect(cleanUse({ ...whole, save: { ...SAVE, otherDay: TODAY } }).use.save).toEqual(SAVE);
  });

  it.each([null, undefined, [], 'text', 7, {}])('reads %j as nothing', (raw) => {
    expect(cleanUse(raw)).toEqual({ use: emptyUse(), dropped: 0 });
  });

  it('leaves out and counts what is no day', () => {
    const { use, dropped } = cleanUse({ ...whole, days: [ago(1), '2026-02-30', 7, null, ago(2)], fights: 'often' });
    expect(use.days).toEqual(daysAgo(2, 1));
    expect(use.fights).toEqual([]);
    expect(dropped).toBe(4);
  });

  it('puts days in order, each once, and no more than are kept', () => {
    const { use, dropped } = cleanUse({ ...whole, days: [TODAY, ago(3), TODAY], bankDays: stretch(450) });
    expect(use.days).toEqual([ago(3), TODAY]);
    expect(use.bankDays).toEqual(stretch(399));
    expect(dropped).toBe(0);
  });

  it('leaves out gear it cannot name or date, and keeps the rest', () => {
    const raw = JSON.parse(`{ "items": {
      "__proto__": { "first": "2026-12-01" }, "whip": { "first": "2026-12-01" }, "-4": { "first": "2026-12-01" }, "0": { "first": "2026-12-01" },
      "1": null, "2": { "first": "long ago" }, "3": { "first": "2026-12-01" } } }`);
    expect(cleanUse(raw)).toEqual({ use: { ...emptyUse(), items: { 3: item({ first: '2026-12-01' }) } }, dropped: 6 });
  });

  it('knows gear since its earliest day where the first one is damaged, and not where it came back', () => {
    const { use, dropped } = cleanUse({ items: { 1: item({ first: 5, worn: daysAgo(8), carried: daysAgo(9, 3) }), 2: item({ first: ago(1), fight: daysAgo(4) }) } });
    expect([use.items[1].first, use.items[2].first]).toEqual([ago(9), ago(1)]);
    expect(dropped).toBe(1);
  });

  it('takes gear for still there where the day it left is damaged', () => {
    const { use, dropped } = cleanUse({ items: { 1: item({ gone: 'soon' }), 2: item({ gone: 0 }) } });
    expect([use.items[1].gone, use.items[2].gone]).toEqual([null, null]);
    expect(dropped).toBe(2);
  });

  it('leaves out a damaged note of what was told, and a damaged save', () => {
    expect(cleanUse({ ...whole, told: { a: TODAY, b: 'soon' }, save: { ...SAVE, xp: -1 } })).toEqual({ use: { ...whole, told: { a: TODAY }, save: null }, dropped: 2 });
    const damaged = [{ ...SAVE, day: 'x' }, { ...SAVE, other: 'x' }, { ...SAVE, xp: '5' }, { ...BOTH, otherDay: 'x' }, 4];
    for (const save of damaged) expect(cleanUse({ ...whole, save }).use.save, JSON.stringify(save)).toBeNull();
  });
});

describe('mergeUse', () => {
  const own = {
    days: daysAgo(5, 3), fights: daysAgo(3), bankDays: daysAgo(5),
    items: { [WHIP]: item({ first: ago(5), worn: daysAgo(5, 3) }), [BOW]: item({ first: ago(3) }) },
    told: { a: ago(5), b: ago(3) }, save: null,
  };
  const other = {
    days: daysAgo(4, 3), fights: daysAgo(4), bankDays: daysAgo(9),
    items: { [WHIP]: item({ first: ago(9), worn: daysAgo(4), fight: daysAgo(4) }), [CLAWS]: item({ first: ago(4), carried: daysAgo(4) }) },
    told: { a: ago(4), b: ago(4), c: ago(4) }, save: { xp: 5, day: ago(4), other: null, otherDay: null },
  };

  it('knows every day either of them knows', () => {
    expect(mergeUse(own, other)).toEqual({
      days: daysAgo(5, 4, 3), fights: daysAgo(4, 3), bankDays: daysAgo(9, 5),
      items: {
        [WHIP]: item({ first: ago(9), worn: daysAgo(5, 4, 3), fight: daysAgo(4) }),
        [BOW]: item({ first: ago(3) }),
        [CLAWS]: item({ first: ago(4), carried: daysAgo(4) }),
      },
      told: { a: ago(4), b: ago(3), c: ago(4) },
      save: { xp: 5, day: ago(4), other: null, otherDay: null },
    });
  });

  // [first, gone] of the one and of the other → of both.
  it.each([
    ['one goes on from the other', [50, null], [90, null], [90, null]],
    ['it was gone and back on one day', [90, 40], [40, null], [90, null]],
    ['it was gone in both', [90, 40], [60, 30], [90, 30]],
    ['it came back after it was gone', [90, 40], [39, null], [39, null]],
    ['it came back and was gone again', [90, 40], [20, 10], [20, 10]],
  ])('has gear since the day that is right for both: %s', (_label, a, b, both) => {
    const use = ([first, gone]) => ({ ...emptyUse(), items: { [WHIP]: item({ first: ago(first), gone: gone === null ? null : ago(gone) }) } });
    for (const [one, two] of [[a, b], [b, a]].map((pair) => pair.map(use))) {
      const merged = mergeUse(one, two);
      expect(merged).toEqual(use(both));
      expect(mergeUse(merged, two)).toBe(merged);
      expect(mergeUse(merged, one)).toBe(merged);
    }
  });

  // Of the one and of the other: the days the bank was read, and since when it had the gear, or false where the gear was never seen.
  it.each([
    ['both had it all along: the days both speak for', [[30, 10], 30], [[20, 5], 20], 20],
    ['it came into the bank after the other was last read', [[30, 20], null], [[10, 5], 10], 10],
    ['the newer one had it no more', [[30, 10], 30], [[20, 5], null], null],
    ['the older one missed it on a day in between', [[30, 10], null], [[20, 5], 20], null],
    ['one never saw it in its bank', [[30, 10], false], [[20, 5], 20], null],
    ['one never read a bank', [[], null], [[20, 5], 20], 20],
    ['one never read a bank or saw the gear', [[], false], [[20, 5], 20], 20],
    ['read on the same day, once with it and once without', [[5], null], [[20, 5], 20], null],
    ['read on the same day alone, once with it and once without', [[5], null], [[5], 5], null],
  ])('has gear in the bank since a day on which every reading had it: %s', (_label, a, b, both) => {
    const use = ([days, banked]) => ({
      ...emptyUse(), bankDays: daysAgo(...days), items: banked === false ? {} : { [WHIP]: item({ banked: banked === null ? null : ago(banked) }) },
    });
    for (const [one, two] of [[a, b], [b, a]].map((pair) => pair.map(use))) {
      const merged = mergeUse(one, two);
      expect(merged.items[WHIP].banked).toBe(both === null ? null : ago(both));
      expect(mergeUse(merged, two)).toBe(merged);
      expect(mergeUse(merged, one)).toBe(merged);
    }
  });

  it('can be done again, and is then the very same object', () => {
    const merged = mergeUse(own, other);
    expect(mergeUse(merged, other)).toBe(merged);
    expect(mergeUse(own, emptyUse())).toBe(own);
    expect(mergeUse(own, structuredClone(own))).toBe(own);
  });

  it('changes neither of the two', () => {
    const copies = structuredClone([own, other]);
    mergeUse(own, other);
    expect([own, other]).toEqual(copies);
  });

  it('keeps the save the account itself is known by', () => {
    const save = { xp: 9, day: ago(8), other: null, otherDay: null };
    expect(mergeUse({ ...own, save }, other).save).toBe(save);
  });

  it('keeps the newest 400 days, and stays the same where only older ones come', () => {
    const full = { ...emptyUse(), days: stretch(399), items: { [WHIP]: item({ first: ago(800), worn: stretch(399) }) } };
    const older = { ...emptyUse(), days: stretch(700, 500), items: { [WHIP]: item({ first: ago(700), worn: stretch(700, 500) }) } };
    expect(mergeUse(full, older)).toBe(full);
    expect(mergeUse(older, full).days).toEqual(stretch(399));
  });
});

describe('markTold and setSave', () => {
  it('notes the day something was told, the last one alone', () => {
    const use = markTold(markTold(emptyUse(), ['a', 'b'], ago(1)), ['b', 'c'], TODAY);
    expect(use).toEqual({ ...emptyUse(), told: { a: ago(1), b: TODAY, c: TODAY } });
    expect(markTold(use, ['b'], TODAY)).toBe(use);
    expect(markTold(use, [], TODAY)).toBe(use);
  });

  it('takes over what is known of the save, and nothing when that is the same', () => {
    const known = { xp: 5, day: TODAY, skills: { attack: 5 }, other: 1, otherDay: ago(3) };
    const use = setSave(emptyUse(), known);
    expect(use).toEqual({ ...emptyUse(), save: known });
    expect(setSave(use, known)).toBe(use);
    expect(setSave(use, { ...known, skills: { attack: 5 } })).toBe(use);
    expect(setSave(emptyUse(), null)).toEqual(emptyUse());
    for (const change of [{ xp: 6 }, { day: ago(1) }, { skills: { attack: 6 } }, { skills: { attack: 5, magic: 0 } }, { skills: null }, { other: 2 }, { otherDay: TODAY }]) expect(setSave(use, { ...known, ...change }).save).toEqual({ ...known, ...change });
  });
});
