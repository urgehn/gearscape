// The measure of what Bank counts twice and what it misses, over made-up courses (scripts/ge-check). These tests hold the
// measure itself to account: that it counts what it says, that it cannot be green by counting nothing, and that the
// numbers of the release before stand where they were written down.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NAMED, digestOf, handMade, randomCourse } from '../../scripts/ge-check/courses.mjs';
import { measure, measureCourses, report } from '../../scripts/ge-check/measure.mjs';

const baseline = JSON.parse(readFileSync(new URL('../../scripts/ge-check/baseline.json', import.meta.url), 'utf8'));
const LONG = 240_000;

describe('the measure of Bank', () => {
  it('finds nothing twice and nothing missing where every change was seen', async () => {
    const calm = await measure({ seed: 1, courses: 200, isCalm: true });
    expect(calm).toMatchObject({ courses: 200, twice: 0, missing: 0, foreign: 0, quantityTwice: 0, quantityMissing: 0, quantityForeign: 0, gpTwice: 0, gpMissing: 0 });
    expect(calm.offers).toBeGreaterThan(500);
  }, LONG);

  it('gives the same numbers for the same seed, and others for another', async () => {
    const [one, again, other] = [await measure({ seed: 7, courses: 60 }), await measure({ seed: 7, courses: 60 }), await measure({ seed: 8, courses: 60 })];
    expect(again).toEqual(one);
    expect(other).not.toEqual(one);
  }, LONG);

  it('makes the same course from the same seed', () => {
    expect(randomCourse(3)).toEqual(randomCourse(3));
    expect(randomCourse(3)).not.toEqual(randomCourse(4));
  });

  it('counts one that is there twice and one that is missing as two, never as none', async () => {
    // A stands alone, the slots look empty twice after a login, and it is back: one offer, two records. It is collected. Later B
    // is bought, collected, and bought again as C so fast that one look alone shows the slot empty: two offers, one record.
    const course = handMade([
      [0, { A: 10 }], [20, {}], [23, {}], [26, { A: 10 }], [31, {}], [36, {}],
      [400, { B: 10 }], [405, {}], [408, { C: 10 }],
    ]);
    expect(await measureCourses([course])).toMatchObject({ offers: 3, twice: 1, missing: 1, missingWatched: 1, quantityTwice: 10, quantityMissing: 10 });
  });

  it('keeps a double and a miss apart in the counts where the quantities even out', async () => {
    // A is there twice, and the second record of it then goes on as B: the sums are right by chance, the books are not.
    const course = handMade([[0, { A: 10 }], [20, {}], [23, {}], [26, { A: 10 }], [31, {}], [34, { B: 10 }]]);
    expect(await measureCourses([course])).toMatchObject({ offers: 2, twice: 1, missing: 1, quantityTwice: 0, quantityMissing: 0 });
  });

  it('counts an offer no look ever showed as missing, and not as one that was watched', async () => {
    const course = handMade([[0, {}], [5, {}]], { unseen: [{ id: 'Z', done: 10 }] });
    expect(await measureCourses([course])).toMatchObject({ offers: 1, twice: 0, missing: 1, missingWatched: 0, quantityMissing: 10, quantityMissingWatched: 0 });
  });

  it('counts what was bought after the last look as missing quantity, and the offer as there', async () => {
    const course = handMade([[0, { A: [4, 'running'] }], [5, { A: [4, 'running'] }]], { ends: { A: 10 } });
    expect(await measureCourses([course])).toMatchObject({ offers: 1, twice: 0, missing: 0, quantityMissing: 6, quantityMissingWatched: 0, gpMissing: 6 * 2_000_000 });
  });

  it('holds what is twice against what the looks showed, and what is missing against what was done in the end', async () => {
    // A runs with 4 bought, the slots look empty for long, and it is taken for a new order: two records of 4. It then fills
    // when no look shows it. Of 10 bought, 8 are counted: 4 of them twice, and 6 not at all.
    const course = handMade([[0, { A: 4 }], [20, {}], [23, {}], [400, { A: 4 }]], { ends: { A: 10 } });
    expect(await measureCourses([course])).toMatchObject({
      offers: 1, twice: 1, missing: 0, quantityTwice: 4, quantityMissing: 6, quantityMissingWatched: 0, gpTwice: 4 * 2_000_000, gpMissing: 6 * 2_000_000,
    });
  });

  it('counts what was written down of another save as foreign, and as nothing that is twice', async () => {
    // The hiscores do not know the player, and the other save has more experience than the account: it passes for the account.
    const course = handMade([[0, { A: 10 }], [5, { A: 10 }], { seconds: 30, xp: 300_000_000, theirs: [{ slot: 3, done: 10 }] }]);
    expect(await measureCourses([course])).toMatchObject({
      offers: 1, twice: 0, missing: 0, foreign: 1, quantityTwice: 0, quantityForeign: 10, gpForeign: 10 * 2_000_000, coursesWithForeign: 1,
    });
  });

  it('does not count a record the player left out, be that right or wrong', async () => {
    const twice = [[0, { A: 10 }], [20, {}], [23, {}], [26, { A: 10 }]];
    expect(await measureCourses([handMade(twice)])).toMatchObject({ twice: 1, quantityTwice: 10 });
    expect(await measureCourses([handMade([...twice, { leaveOut: 'A' }])])).toMatchObject({ twice: 0, missing: 0, quantityTwice: 0, quantityMissing: 0 });
    const wrongly = handMade([[0, { A: 10 }], [5, { A: 10 }], { leaveOut: 'A' }]);
    expect(await measureCourses([wrongly])).toMatchObject({ twice: 0, missing: 1, missingWatched: 1, quantityMissing: 10, quantityMissingWatched: 10 });
    // The press is on the newest record of the order: here the one that went on to hold all ten.
    const newest = handMade([[0, { A: 4 }], [20, {}], [23, {}], [400, { A: 4 }], [405, { A: 10 }], { leaveOut: 'A' }]);
    expect(await measureCourses([newest])).toMatchObject({ twice: 0, missing: 0, quantityTwice: 0, quantityMissingWatched: 6 });
  });

  it('counts no order that had nothing done, and none of what is no gear', async () => {
    const course = handMade([[0, { A: 0, P: 5 }], [5, { A: 0, P: 5 }]], { offers: { P: { itemId: 379 } } });
    expect(await measureCourses([course])).toMatchObject({ offers: 0, twice: 0, missing: 0, quantityMissing: 0 });
  });

  it.each(NAMED)('gives what is pinned for: $name', async ({ course, twice, missing }) => {
    expect(await measureCourses([course])).toMatchObject({ twice, missing });
  });

  it('says that it is a simulation before it says anything else', async () => {
    const text = report(await measure({ seed: 1, courses: 5 }), { seed: 1 });
    expect(text.startsWith('Simulated courses, not a real client.')).toBe(true);
    expect(text).toMatch(/counted twice: \d+/);
    expect(text).toMatch(/missing: \d+/);
    expect(text).toMatch(/of another save: \d+ records/);
    expect(text).not.toMatch(/total errors|in all wrong/i);
  });

  it('measures the rules of another folder from the command line, and says first that it is a simulation', async () => {
    const script = fileURLToPath(new URL('../../scripts/ge-check/measure.mjs', import.meta.url));
    const src = fileURLToPath(new URL('../../src', import.meta.url));
    const run = (...args) => execFileSync(process.execPath, ['--no-warnings', script, '--seed', '3', '--courses', '40', ...args], { encoding: 'utf8' });
    expect(JSON.parse(run('--json', '--src', src))).toEqual(await measure({ seed: 3, courses: 40 }));
    expect(run('--src', src).startsWith('Simulated courses, not a real client.')).toBe(true);
    expect(run('--calm')).toMatch(/counted twice: 0 orders .*\nmissing: 0 orders /);
  }, LONG);

  it('has no figure that adds what is twice to what is missing', async () => {
    const result = await measure({ seed: 1, courses: 5 });
    expect(Object.keys(result).sort()).toEqual([
      'courses', 'coursesWithForeign', 'coursesWithMissing', 'coursesWithMissingWatched', 'coursesWithTwice', 'foreign',
      'gpForeign', 'gpMissing', 'gpMissingWatched', 'gpTwice', 'missing', 'missingWatched', 'offers',
      'quantityForeign', 'quantityMissing', 'quantityMissingWatched', 'quantityTwice', 'twice',
    ]);
  });
});

// The numbers of the version before, taken on its own code with the method in scripts/ge-check/README.md. A later release is held
// against them. If the courses change, these are measured again on a checkout of that version (--src), never typed in.
describe('the baseline of the measure', () => {
  it('was taken on the courses as they are now', () => {
    expect(digestOf({ seed: 1, courses: 50 })).toBe(baseline.coursesDigest);
  });

  it.each(baseline.runs.filter(({ inTest }) => inTest))('stands for seed $seed over $courses courses', async ({ seed, courses, result }) => {
    expect(await measure({ seed, courses })).toEqual(result);
  }, LONG);

  it('names the version and the commit it was taken on, and what it is', () => {
    expect(baseline).toMatchObject({ version: '2.4.2-beta.15', commit: expect.stringMatching(/^[0-9a-f]{7,40}$/), kind: 'simulated' });
  });
});
