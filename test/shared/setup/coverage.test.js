// Coverage (amendment 8.2): how well a variant's wiki lists are filled from the bank, and the
// order of the variants of an activity that follows from it. Picks and summaries are written
// by hand here; selection, which makes the real ones, is tested on its own.
import { describe, expect, it } from 'vitest';
import * as coverage from '../../../src/shared/setup/coverage.js';
import { MIN_FULL_SLOTS, Q_FILL, WEIGHTS, coverageOf, isPartialTable, orderVariants, q } from '../../../src/shared/setup/coverage.js';

const WORN = ['weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring'];

const wiki = (wikiRow, wikiTier = 1) => ({ wikiRow, wikiTier });
const FILL = { wikiRow: null, wikiTier: null };

// A summary as summariseVariants() makes it, with what orderVariants() reads.
const summary = (id, fields = {}) => ({
  id,
  kind: 'table',
  special: false,
  requires: [],
  coverage: 0.5,
  filled: 5,
  listed: 11,
  weapon: { name: 'Abyssal whip', wikiRow: 1 },
  ...fields,
});
const ids = (summaries) => summaries.map((entry) => entry.id);

describe('coverage', () => {
  it('q', () => {
    expect(q(1, 1)).toBe(1);
    expect(q(2, 1)).toBe(0.8);
    expect(q(1, 2)).toBe(0.95);
    expect(q(5, 1)).toBe(0.2);
    // Never below a tenth: a found item of the list is worth more than a fill.
    expect(q(6, 1)).toBe(0.1);
    expect(q(5, 3)).toBe(0.1);
    expect(q(9, 9)).toBe(0.1);
    expect(q(3, 2)).toBe(0.55);
  });

  it('the constants of 8.2', () => {
    expect(WEIGHTS).toEqual({ weapon: 3, head: 1, body: 1, legs: 1, neck: 1, cape: 1, hands: 1, shield: 1, feet: 0.75, ring: 0.75, ammo: 0.5 });
    expect(Object.isFrozen(WEIGHTS)).toBe(true);
    expect(Object.keys(WEIGHTS).sort()).toEqual([...WORN].sort());
    // 3 + 7 × 1 + 2 × 0.75 + 0.5
    expect(Object.values(WEIGHTS).reduce((sum, weight) => sum + weight, 0)).toBe(12);
    expect(Q_FILL).toBe(0.05);
    // A special-purpose table loses no points any more: it is sorted behind the others (R1).
    expect(coverage.SPECIAL_PENALTY).toBeUndefined();
    expect(Q_FILL).toBeLessThan(q(99, 99));
  });

  it('a worked example', () => {
    // Eleven listed slots, weapon at row 2 and head at row 1, the rest empty:
    // (3 × 0.8 + 1 × 1) / 12 = 3.4 / 12 = 0.2833
    const result = coverageOf({ weapon: wiki(2), head: wiki(1) }, WORN, false);

    expect(result.coverage).toBeCloseTo(3.4 / 12, 12);
    expect(result.coverage.toFixed(4)).toBe('0.2833');
    expect(result.filled).toBe(2);
    expect(result.listed).toBe(11);
    // An empty slot may also be written out.
    expect(coverageOf({ weapon: wiki(2), head: wiki(1), shield: null, ring: undefined }, WORN, false)).toEqual(result);
  });

  it('a two-handed weapon leaves the shield out', () => {
    // The same picks: 3.4 / (12 − 1), ten slots.
    const result = coverageOf({ weapon: wiki(2), head: wiki(1) }, WORN, true);

    expect(result.coverage).toBeCloseTo(3.4 / 11, 12);
    expect(result.filled).toBe(2);
    expect(result.listed).toBe(10);
    // A shield pick that is still there does not count either.
    expect(coverageOf({ weapon: wiki(2), head: wiki(1), shield: wiki(1) }, WORN, true)).toEqual(result);
  });

  it('a fill counts 0.05 and is not filled', () => {
    // weapon: fill, 3 × 0.05; hands: fill, 1 × 0.05; head: row 1. Over weapon, hands, head: 5.
    const result = coverageOf({ weapon: FILL, hands: FILL, head: wiki(1) }, ['weapon', 'hands', 'head'], false);

    expect(result.coverage).toBeCloseTo((0.15 + 0.05 + 1) / 5, 12);
    expect(result.filled).toBe(1);
    expect(result.listed).toBe(3);
  });

  it('counts the tier of a pick', () => {
    // head: row 2, tier 3 → 1 − 0.2 − 0.1 = 0.7; feet: row 1 → 0.75 × 1. Over 1 + 0.75.
    const result = coverageOf({ head: wiki(2, 3), feet: wiki(1) }, ['head', 'feet'], false);

    expect(result.coverage).toBeCloseTo((0.7 + 0.75) / 1.75, 12);
    expect(result.filled).toBe(2);
  });

  it('counts only the slots the table lists', () => {
    // A pick in a slot without a list (a fill there) is not counted, and neither is `special`.
    const result = coverageOf({ weapon: wiki(1), ring: FILL, special: wiki(1) }, ['weapon', 'special'], false);

    expect(result).toEqual({ coverage: 1, filled: 1, higher: 0, listed: 1 });
    // A table with a two-handed list has a weapon list, however the caller names it.
    expect(coverageOf({ weapon: wiki(1) }, ['weapon', 'twoHanded'], false)).toEqual({ coverage: 1, filled: 1, higher: 0, listed: 1 });
    expect(coverageOf({ weapon: wiki(1) }, ['twoHanded', 'head'], false)).toEqual({ coverage: 0.75, filled: 1, higher: 0, listed: 2 });
    // A slot named twice counts once.
    expect(coverageOf({ head: wiki(1) }, ['head', 'head'], false)).toEqual({ coverage: 1, filled: 1, higher: 0, listed: 1 });
  });

  it('no listed slot is coverage 0', () => {
    expect(coverageOf({ weapon: wiki(1) }, [], false)).toEqual({ coverage: 0, filled: 0, higher: 0, listed: 0 });
    expect(coverageOf({}, ['shield'], true)).toEqual({ coverage: 0, filled: 0, higher: 0, listed: 0 });
    expect(coverageOf(null, null, false)).toEqual({ coverage: 0, filled: 0, higher: 0, listed: 0 });
    expect(coverageOf({}, WORN, false)).toEqual({ coverage: 0, filled: 0, higher: 0, listed: 11 });
  });
});

describe('isPartialTable', () => {
  it('a table that lists few slots, or no body or no legs, is a part of a setup', () => {
    expect(MIN_FULL_SLOTS).toBe(6);
    // The weapon of one room of a raid ("Tekton", "Maiden (0 defence)").
    expect(isPartialTable(['weapon'])).toBe(true);
    expect(isPartialTable(['weapon', 'twoHanded', 'special'])).toBe(true);
    expect(isPartialTable(['weapon', 'shield'])).toBe(true);
    // Five worn slots, body and legs among them.
    expect(isPartialTable(['weapon', 'head', 'body', 'legs', 'hands'])).toBe(true);
    // Six, without legs; and without a body.
    expect(isPartialTable(['weapon', 'head', 'body', 'neck', 'hands', 'feet'])).toBe(true);
    expect(isPartialTable(['weapon', 'head', 'legs', 'neck', 'hands', 'feet'])).toBe(true);
    expect(isPartialTable([])).toBe(true);
    expect(isPartialTable(null)).toBe(true);
  });

  it('a table that lists most slots is a whole setup', () => {
    expect(isPartialTable(WORN)).toBe(false);
    // Tempoross: head, body, legs, weapon, shield, feet.
    expect(isPartialTable(['head', 'body', 'legs', 'weapon', 'shield', 'feet'])).toBe(false);
    // The two weapon lists are one slot, and `special` is none: six worn slots all the same.
    expect(isPartialTable(['twoHanded', 'special', 'head', 'body', 'legs', 'hands', 'feet'])).toBe(false);
    // A table without any weapon list ("Moons of Peril armour") is still a whole set of armour.
    expect(isPartialTable(WORN.filter((slot) => slot !== 'weapon'))).toBe(false);
  });
});

describe('orderVariants', () => {
  it('a table that lists only a part of a setup comes after every full table', () => {
    // "Tekton" lists one weapon, and the bank holds it: 1 of 1, coverage 1.
    const tekton = summary('tekton', { partial: true, coverage: 1, filled: 1, listed: 1 });
    const olm = summary('olm', { partial: true, coverage: 0.8, filled: 1, listed: 1 });
    const melee = summary('melee', { partial: false, coverage: 0.4 });
    const speedrun = summary('speedrun', { partial: false, coverage: 0.2, special: true });
    const locked = summary('locked', { partial: false, coverage: 0.9, requires: [{ text: 'Desert Treasure I', status: 'unmet' }] });

    expect(ids(orderVariants([tekton, olm, melee]))).toEqual(['melee', 'tekton', 'olm']);
    // Also after a special-purpose table and after one with an unmet requirement: a whole
    // setup with a warning says more than one weapon.
    expect(ids(orderVariants([tekton, speedrun, olm, locked, melee]))).toEqual(['melee', 'locked', 'speedrun', 'tekton', 'olm']);
    // Among themselves they are ordered like any others, and they stand before the examples.
    const example = { id: 'example', kind: 'example', special: false, partial: false, requires: [], coverage: null, filled: null, listed: null, weapon: null };
    expect(ids(orderVariants([example, olm, tekton]))).toEqual(['tekton', 'olm', 'example']);
    // With an unknown bank no summary has a coverage: the first full table of the wiki.
    const unknown = (id, partial) => summary(id, { partial, coverage: null, filled: null, listed: null, weapon: null });
    expect(ids(orderVariants([unknown('room 1', true), unknown('room 2', true), unknown('full', false)]))).toEqual(['full', 'room 1', 'room 2']);
  });

  it('a special-purpose table comes after every whole table that is not one, however well the bank fits it', () => {
    // A table the wiki wrote for a diary task, a speedrun or a pure is never the one shown
    // first while the boss has a whole table for everyone. No amount of coverage makes up for it.
    const plain = summary('plain', { coverage: 0.05 });
    const speedrun = summary('speedrun', { coverage: 0.6, special: true });
    const flinch = summary('flinch', { coverage: 1, special: true });

    expect(ids(orderVariants([speedrun, plain]))).toEqual(['plain', 'speedrun']);
    expect(ids(orderVariants([flinch, plain]))).toEqual(['plain', 'flinch']);
    // Among themselves they are ordered like any others.
    expect(ids(orderVariants([speedrun, flinch, plain]))).toEqual(['plain', 'flinch', 'speedrun']);
    // A plain table with an unmet requirement is still a table for everyone: it comes first too.
    const locked = summary('locked', { coverage: 0.2, requires: [{ text: 'Desert Treasure I', status: 'unmet' }] });
    expect(ids(orderVariants([flinch, locked]))).toEqual(['locked', 'flinch']);
    // Without a whole plain table a special-purpose one is the best there is, before a table
    // that lists only a part of a setup.
    const room = summary('room', { partial: true, coverage: 1, filled: 1, listed: 1 });
    expect(ids(orderVariants([room, speedrun, flinch]))).toEqual(['flinch', 'speedrun', 'room']);
    // A special-purpose table of one slot comes last of all the tables.
    const pureRoom = summary('pure room', { partial: true, special: true, coverage: 1, filled: 1, listed: 1 });
    expect(ids(orderVariants([pureRoom, room, speedrun, plain]))).toEqual(['plain', 'speedrun', 'room', 'pure room']);
  });

  it('orderVariants: a table for one part of a fight is not first while a whole table for everyone exists', () => {
    // The Nightmare with the mid bank. "Totems" lists the Trident of the Seas the bank holds in
    // row 5; "Melee" is worn with a whip the wiki does not list for it. Until "totems" was a
    // special-purpose word the found listed weapon put "Totems" first, a table for the four
    // totems of the fight.
    const totems = summary('totems', { special: true, coverage: 0.304, filled: 5, weapon: { name: 'Trident of the seas', wikiRow: 5 } });
    const melee = summary('melee', { coverage: 0.349, filled: 8, weapon: { name: 'Abyssal whip', wikiRow: null } });

    expect(ids(orderVariants([totems, melee]))).toEqual(['melee', 'totems']);
    // Not for want of coverage either: a part of a fight that the bank fits better stays behind.
    const fitted = { ...totems, coverage: 0.9, filled: 10 };
    expect(ids(orderVariants([fitted, melee]))).toEqual(['melee', 'totems']);
    // Where every table is for one phase (the Abyssal Sire) nothing is reordered among them.
    const phase1 = summary('phase 1', { special: true, coverage: 0.4, weapon: { name: 'Abyssal whip', wikiRow: 3 } });
    const phase2 = summary('phase 2', { special: true, coverage: 0.6, weapon: { name: 'Abyssal whip', wikiRow: 4 } });
    expect(ids(orderVariants([phase1, phase2]))).toEqual(['phase 2', 'phase 1']);
  });

  it('an unmet requirement sorts last, an unknown one does not', () => {
    const best = summary('best', { coverage: 0.9, requires: [{ text: 'Desert Treasure I', status: 'unmet' }] });
    const unknown = summary('unknown', { coverage: 0.8, requires: [{ text: 'Desert Treasure I', status: 'unknown' }] });
    const met = summary('met', { coverage: 0.7, requires: [{ text: 'Desert Treasure I', status: 'met' }] });
    const worst = summary('worst', { coverage: 0.1 });

    expect(ids(orderVariants([best, worst, met, unknown]))).toEqual(['unknown', 'met', 'worst', 'best']);
    // One unmet requirement among several is enough, and such variants are ordered like the others.
    const half = summary('half', { coverage: 0.95, requires: [{ text: 'a', status: 'met' }, { text: 'b', status: 'unmet' }] });
    expect(ids(orderVariants([best, half, worst]))).toEqual(['worst', 'half', 'best']);
  });

  it('a table with a found weapon of its wiki list comes before every table whose weapon is a fill or empty', () => {
    // Vorkath with the mid bank: "Ranged" holds the Rune crossbow of row 5; "Melee" fills more
    // slots, with a whip the wiki does not list for it.
    const listed = summary('listed', { coverage: 5.125 / 12, weapon: { name: 'Rune crossbow', wikiRow: 5 } });
    const fuller = summary('fuller', { coverage: 5.6375 / 12, weapon: { name: 'Abyssal whip', wikiRow: null } });
    const empty = summary('empty', { coverage: 0.6, weapon: null });

    expect(ids(orderVariants([fuller, listed]))).toEqual(['listed', 'fuller']);
    expect(ids(orderVariants([fuller, empty, listed]))).toEqual(['listed', 'empty', 'fuller']);

    // Inside each of the two groups the coverage decides, as it did.
    const listedFuller = summary('listed and fuller', { coverage: 0.5, weapon: { name: 'Dragon crossbow', wikiRow: 9 } });
    expect(ids(orderVariants([fuller, listed, empty, listedFuller]))).toEqual(['listed and fuller', 'listed', 'empty', 'fuller']);

    // Where no table holds a weapon of its list nothing changes: coverage, then wiki order.
    expect(ids(orderVariants([fuller, empty]))).toEqual(['empty', 'fuller']);
    expect(ids(orderVariants([empty, fuller]))).toEqual(['empty', 'fuller']);

    // The weapon comes after what a table is: a part of a setup, a special-purpose table and
    // one with an unmet requirement stay behind a whole plain table, listed weapon or not.
    const part = summary('part', { partial: true, coverage: 1, weapon: { name: 'Dragon pickaxe', wikiRow: 1 } });
    const special = summary('special', { special: true, coverage: 0.9, weapon: { name: 'Twisted bow', wikiRow: 1 } });
    const locked = summary('locked', { coverage: 0.9, weapon: { name: 'Kodai wand', wikiRow: 1 }, requires: [{ text: 'Desert Treasure I', status: 'unmet' }] });
    expect(ids(orderVariants([part, special, locked, fuller]))).toEqual(['fuller', 'locked', 'special', 'part']);
    // And inside such a group the same holds as among the plain ones.
    const specialFill = summary('special fill', { special: true, coverage: 0.95, weapon: { name: 'Abyssal whip', wikiRow: null } });
    expect(ids(orderVariants([specialFill, special]))).toEqual(['special', 'special fill']);
  });

  it('ties go to the better weapon row, then to wiki order', () => {
    const third = summary('row 3', { weapon: { name: 'Dragon scimitar', wikiRow: 3 } });
    const first = summary('row 1', { weapon: { name: 'Abyssal whip', wikiRow: 1 } });
    const fill = summary('fill', { weapon: { name: 'Rune scimitar', wikiRow: null } });
    const none = summary('none', { weapon: null });
    const alsoFirst = summary('also row 1', { weapon: { name: 'Ghrazi rapier', wikiRow: 1 } });

    // All five have coverage 0.5. A fill and no weapon come after every wiki row, in wiki order.
    expect(ids(orderVariants([fill, third, none, first, alsoFirst]))).toEqual(['row 1', 'also row 1', 'row 3', 'fill', 'none']);
    expect(ids(orderVariants([none, alsoFirst, fill, first, third]))).toEqual(['also row 1', 'row 1', 'row 3', 'none', 'fill']);
    // Coverage is asked first: a better weapon row does not make up for it.
    expect(ids(orderVariants([first, summary('fuller', { coverage: 0.51, weapon: { name: 'Rune scimitar', wikiRow: 5 } })]))).toEqual(['fuller', 'row 1']);
  });

  it('example variants come last', () => {
    const example = (id) => ({ id, kind: 'example', special: false, requires: [], coverage: null, filled: null, listed: null, weapon: null });
    const table = summary('table', { coverage: 0 });
    const locked = summary('locked', { requires: [{ text: 'x', status: 'unmet' }] });

    // After every table, also one with an unmet requirement, and in wiki order among themselves.
    expect(ids(orderVariants([example('e1'), locked, example('e2'), table]))).toEqual(['table', 'locked', 'e1', 'e2']);
    expect(ids(orderVariants([example('e2'), example('e1')]))).toEqual(['e2', 'e1']);
  });

  it('without coverage the wiki order holds', () => {
    // The bank is unknown: no coverage, no weapon.
    const unknown = (id, fields) => summary(id, { coverage: null, filled: null, listed: null, weapon: null, ...fields });
    const a = unknown('a');
    const b = unknown('b', { special: true });
    const c = unknown('c', { requires: [{ text: 'x', status: 'unmet' }] });
    const d = unknown('d');
    const e = unknown('e', { requires: [{ text: 'x', status: 'unknown' }] });

    // Not special first, of those not unmet first, then as the wiki has them.
    expect(ids(orderVariants([a, b, c, d, e]))).toEqual(['a', 'd', 'e', 'c', 'b']);
    expect(ids(orderVariants([d, a]))).toEqual(['d', 'a']);
  });

  // What a Slayer task says about the order (amendment 11.6). The flags are set by
  // summariseVariants() from the labels; here they are written by hand.
  const GENERAL = () => [
    summary('melee', { coverage: 0.45, weapon: { name: 'Abyssal whip', wikiRow: 3 } }),
    summary('hallowfell', { coverage: 0.4, weapon: { name: 'Abyssal whip', wikiRow: 3 } }),
    summary('barrage', { coverage: 0.2, weapon: { name: 'Trident of the seas', wikiRow: null } }),
    summary('ranged', { coverage: 0.3, weapon: { name: 'Toxic blowpipe', wikiRow: 2 } }),
    summary('wilderness', { coverage: 0.35, weapon: { name: 'Toxic blowpipe', wikiRow: 2 } }),
  ];
  const flagged = (summaries, id, flags) => summaries.map((entry) => (entry.id === id ? { ...entry, ...flags } : entry));

  it('orderVariants: the general Wilderness table is never first off a Wilderness task', () => {
    // Off a Wilderness task the table is avoided, however well the bank fits it.
    const best = flagged(GENERAL(), 'wilderness', { avoid: true, coverage: 0.95, filled: 10, weapon: { name: 'Twisted bow', wikiRow: 1 } });

    expect(ids(orderVariants(best))).toEqual(['melee', 'hallowfell', 'ranged', 'barrage', 'wilderness']);
    // Also while the other tables are worn with a weapon the app had to guess, and while one
    // of them asks for what the account does not have.
    const guessed = best.map((entry) => (entry.avoid ? entry : { ...entry, weapon: { name: 'Rune scimitar', wikiRow: null } }));
    expect(ids(orderVariants(guessed)).at(-1)).toBe('wilderness');
    const locked = flagged(best, 'barrage', { requires: [{ text: 'Desert Treasure I', status: 'unmet' }] });
    expect(ids(orderVariants(locked))).toEqual(['melee', 'hallowfell', 'ranged', 'barrage', 'wilderness']);
    // It stands where a special-purpose table stands: behind every whole table for everyone,
    // before a table that lists only a part of a setup.
    const part = summary('part', { partial: true, coverage: 1, filled: 1, listed: 1 });
    const speedrun = summary('speedrun', { special: true, coverage: 0.5 });
    expect(ids(orderVariants([part, ...best]))).toEqual(['melee', 'hallowfell', 'ranged', 'barrage', 'wilderness', 'part']);
    expect(ids(orderVariants([speedrun, ...best]))).toEqual(['melee', 'hallowfell', 'ranged', 'barrage', 'wilderness', 'speedrun']);
    // Where every table is avoided, the order among them is the usual one.
    expect(ids(orderVariants(GENERAL().map((entry) => ({ ...entry, avoid: true }))))).toEqual(['melee', 'hallowfell', 'wilderness', 'ranged', 'barrage']);
    // With an unknown bank too: no coverage, and still not the first.
    const unknown = best.map((entry) => ({ ...entry, coverage: null, filled: null, listed: null, weapon: null }));
    expect(ids(orderVariants([unknown[4], ...unknown.slice(0, 4)]))).toEqual(['melee', 'hallowfell', 'barrage', 'ranged', 'wilderness']);
    // Without the flag it is ordered like any other table.
    expect(ids(orderVariants(GENERAL()))).toEqual(['melee', 'hallowfell', 'wilderness', 'ranged', 'barrage']);
  });

  it('orderVariants: a forced table is the first of all tables', () => {
    // Krystilia's task: the general Wilderness table, whatever the bank fills of it.
    const empty = flagged(GENERAL(), 'wilderness', { forced: true, preferred: true, coverage: 0, filled: 0, weapon: null });

    expect(ids(orderVariants(empty))).toEqual(['wilderness', 'melee', 'hallowfell', 'ranged', 'barrage']);
    // Before a whole table for everyone also when it is itself a part, special or not met.
    const worst = flagged(empty, 'wilderness', { partial: true, special: true, requires: [{ text: 'x', status: 'unmet' }] });
    expect(ids(orderVariants(worst))[0]).toBe('wilderness');
    // An example that is forced follows it, before every other table; one that is not follows every table.
    const example = { id: 'example', kind: 'example', special: false, partial: false, requires: [], coverage: null, filled: null, listed: null, weapon: null, forced: true };
    expect(ids(orderVariants([example, ...empty]))).toEqual(['wilderness', 'example', 'melee', 'hallowfell', 'ranged', 'barrage']);
    expect(ids(orderVariants([{ ...example, forced: false }, ...empty]))).toEqual(['wilderness', 'melee', 'hallowfell', 'ranged', 'barrage', 'example']);
    // A preferred table does not go before the forced one.
    const both = flagged(empty, 'ranged', { preferred: true });
    expect(ids(orderVariants(both))[0]).toBe('wilderness');
  });

  it('orderVariants: an example written for the Wilderness opens a Wilderness task whose page has no such table', () => {
    // Slayer task/Abyssal demons for Krystilia: three tables written for the Catacombs and the
    // like, and the example loadout "Wilderness slayer cave", which the task forces (amendment 11.6).
    const catacombs = summary('catacombs', { coverage: 0.44, weapon: { name: 'Ancient staff', wikiRow: 4 } });
    const melee = summary('melee', { coverage: 0.47 });
    const cave = { id: 'cave', kind: 'example', special: false, partial: false, requires: [], coverage: null, filled: null, listed: null, weapon: null, forced: true, preferred: true };
    const other = { ...cave, id: 'other', forced: false, preferred: false };

    expect(ids(orderVariants([catacombs, melee, other, cave]))).toEqual(['cave', 'melee', 'catacombs', 'other']);
    // Off the Wilderness it is an example like any other, behind every table.
    expect(ids(orderVariants([catacombs, melee, { ...cave, forced: false }, other]))).toEqual(['melee', 'catacombs', 'cave', 'other']);
    // Of two forced examples the first on the page leads.
    expect(ids(orderVariants([catacombs, { ...other, forced: true }, cave]))).toEqual(['other', 'cave', 'catacombs']);
  });

  it('orderVariants: a table named after the location leads when it is within a tenth of the best', () => {
    expect(coverage.PREFER_WITHIN).toBe(0.1);
    // A task in the Catacombs of Kourend: "Melee (Catacombs)" against "Melee".
    const melee = summary('melee', { coverage: 0.58 });
    const catacombs = (score) => summary('catacombs', { coverage: score, preferred: true });

    expect(ids(orderVariants([melee, catacombs(0.5)]))).toEqual(['catacombs', 'melee']);
    expect(ids(orderVariants([melee, catacombs(0.47)]))).toEqual(['melee', 'catacombs']);
    // Exactly a tenth below is within it, whatever a float makes of the difference.
    expect(ids(orderVariants([summary('melee', { coverage: 0.4 }), catacombs(0.3)]))).toEqual(['catacombs', 'melee']);
    expect(ids(orderVariants([summary('melee', { coverage: 0.7 }), catacombs(0.6)]))).toEqual(['catacombs', 'melee']);
    // Without the flag coverage decides, as it did.
    expect(ids(orderVariants([melee, summary('catacombs', { coverage: 0.5 })]))).toEqual(['melee', 'catacombs']);
    // The better table is the first already: nothing is moved.
    expect(ids(orderVariants([melee, catacombs(0.9)]))).toEqual(['catacombs', 'melee']);
    // Only the first place changes: the others keep their order.
    const ranged = summary('ranged', { coverage: 0.55 });
    expect(ids(orderVariants([melee, ranged, catacombs(0.5)]))).toEqual(['catacombs', 'melee', 'ranged']);
    // Of two that are preferred, the better one leads.
    const slayerCave = summary('cave', { coverage: 0.52, preferred: true });
    expect(ids(orderVariants([melee, catacombs(0.5), slayerCave]))).toEqual(['cave', 'melee', 'catacombs']);
  });

  it('orderVariants: a preferred table leads only among tables on the same footing', () => {
    const melee = summary('melee', { coverage: 0.5 });
    const within = { coverage: 0.45, preferred: true };

    // A part of a setup, a special-purpose table, an avoided one and one with an unmet
    // requirement stay where they are: being named after the place does not make them whole.
    expect(ids(orderVariants([melee, summary('part', { ...within, partial: true })]))).toEqual(['melee', 'part']);
    expect(ids(orderVariants([melee, summary('special', { ...within, special: true })]))).toEqual(['melee', 'special']);
    expect(ids(orderVariants([melee, summary('avoided', { ...within, avoid: true })]))).toEqual(['melee', 'avoided']);
    expect(ids(orderVariants([melee, summary('locked', { ...within, requires: [{ text: 'x', status: 'unmet' }] })]))).toEqual(['melee', 'locked']);
    // A table worn with a weapon the app had to guess does not pass one whose listed weapon was found.
    expect(ids(orderVariants([melee, summary('guessed', { ...within, weapon: { name: 'Rune scimitar', wikiRow: null } })]))).toEqual(['melee', 'guessed']);
    // Where both are guessed they stand on one footing again.
    const fill = { name: 'Rune scimitar', wikiRow: null };
    expect(ids(orderVariants([summary('melee', { coverage: 0.5, weapon: fill }), summary('named', { ...within, weapon: fill })]))).toEqual(['named', 'melee']);
    // With an unknown bank no table has a coverage: the one named after the place leads.
    const unknown = (id, fields) => summary(id, { coverage: null, filled: null, listed: null, weapon: null, ...fields });
    expect(ids(orderVariants([unknown('melee'), unknown('ranged'), unknown('catacombs', { preferred: true })]))).toEqual(['catacombs', 'melee', 'ranged']);
  });

  it('gives a new list of the same summaries', () => {
    const given = [summary('low', { coverage: 0.1 }), summary('high', { coverage: 0.9 })];
    const ordered = orderVariants(given);

    expect(ordered).not.toBe(given);
    expect(ids(given)).toEqual(['low', 'high']);
    expect(ordered[0]).toBe(given[1]);
    expect(ordered[1]).toBe(given[0]);
    expect(orderVariants([])).toEqual([]);
    expect(orderVariants(null)).toEqual([]);
  });

  it('coverage: orderVariants leaves a tab summary out', () => {
    // A set tab and a switches tab (the set alternative plan, 5.4): the engines never hand one to
    // orderVariants(), and where one is handed it is no table that could open first, whatever
    // its coverage (D18: a tab is never the default).
    const table = summary('Ranged', { coverage: 0.6 });
    const setTab = summary('set:void@Ranged', { kind: 'set', baseId: 'Ranged', setId: 'void', coverage: 0.9 });
    const switches = summary('switches:void@Ranged', { kind: 'switches', baseId: 'Ranged', setId: 'void', coverage: 1 });
    const example = summary('Example', { kind: 'example' });

    expect(ids(orderVariants([setTab, switches, example, table]))).toEqual(['Ranged', 'Example']);
    expect(orderVariants([setTab, switches])).toEqual([]);
  });
});
