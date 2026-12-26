import { describe, expect, it } from 'vitest';
import { addDays } from '../../../src/shared/portfolio/days.js';
import { sameSave } from '../../../src/shared/portfolio/save.js';

const M = 1_000_000;
const TODAY = '2026-12-20';
const ago = (days) => addDays(TODAY, -days);
const MAIN = 301;
const LEAGUE = 420;

const known = (fields = {}) => ({ xp: 200 * M, day: TODAY, other: null, otherDay: null, worlds: [], ...fields });
// The hiscores have not answered unless a test says so.
const reading = (xp, fields = {}) => ({ xp, world: MAIN, day: TODAY, least: null, ...fields });
const isOwn = (...given) => sameSave(...given).own;

// Snapshots one after the other in one run of GearScape. → what is said of each: is it the account's own?
function follow(start = null) {
  let save = start;
  let last = null;
  return {
    see(xp, world, day, least = null) {
      const answer = sameSave(save, { xp, world, day, least }, last);
      save = answer.known;
      last = { world, own: answer.own };
      return answer.own;
    },
    restart() { last = null; },
    save: () => save,
  };
}

describe('sameSave', () => {
  it('takes a reading without experience for the account and learns nothing from it', () => {
    const before = known();
    expect(sameSave(before, reading(null), { world: MAIN, own: false })).toEqual({ own: true, known: before });
    expect(sameSave(before, reading(null, { least: 250 * M }), null).known).toBe(before);
    expect(sameSave(null, reading(null), null)).toEqual({ own: true, known: null });
  });

  it('takes the first save it sees for the account', () => {
    expect(sameSave(null, reading(5 * M), null)).toEqual({ own: true, known: known({ xp: 5 * M }) });
  });

  it('follows the account as it gains experience', () => {
    const { own, known: next } = sameSave(known(), reading(200_050_000), { world: MAIN, own: true });
    expect(own).toBe(true);
    expect(next).toEqual(known({ xp: 200_050_000 }));
  });

  it('answers the same object when nothing changed, and does not change the one it was given', () => {
    const before = Object.freeze(known());
    expect(sameSave(before, reading(200 * M), null).known).toBe(before);
    expect(sameSave(before, reading(200 * M + 1), null).known).not.toBe(before);
    const beside = Object.freeze(known({ other: 10_000, otherDay: TODAY, worlds: Object.freeze([MAIN]) }));
    expect(sameSave(beside, reading(10_000), null)).toEqual({ own: false, known: beside });
    expect(sameSave(beside, reading(10_000), null).known).toBe(beside);
  });

  it('notes the day of the last reading also when no experience was gained, of either save', () => {
    const before = known({ day: ago(1), other: 10_000, otherDay: ago(1) });
    expect(sameSave(before, reading(200 * M), null).known).toEqual({ ...before, day: TODAY });
    expect(sameSave(before, reading(10_000), null).known).toEqual({ ...before, otherDay: TODAY });
  });

  it('knows another save by experience that fell, by a single point', () => {
    expect(sameSave(known(), reading(200 * M - 1), null)).toEqual({ own: false, known: known({ other: 200 * M - 1, otherDay: TODAY }) });
    // Also in the world where the account was a moment ago.
    expect(isOwn(known(), reading(10_000), { world: MAIN, own: true })).toBe(false);
  });

  it('takes the lower one over once the account was not seen for 60 days', () => {
    const lower = (days) => sameSave(known({ day: ago(days) }), reading(10_000), null);
    expect(lower(59).own).toBe(false);
    expect(lower(60)).toEqual({ own: true, known: known({ xp: 10_000 }) });
  });

  it('answers as for the snapshot before while the world stays the same', () => {
    // A rise of 60M in a day would be too much by itself.
    expect(isOwn(known(), reading(260 * M), { world: MAIN, own: true })).toBe(true);
    // A rise of 1M would be nothing special by itself.
    expect(sameSave(known(), reading(201 * M), { world: MAIN, own: false }))
      .toEqual({ own: false, known: known({ other: 201 * M, otherDay: TODAY }) });
    expect(isOwn(known(), reading(201 * M), { world: LEAGUE, own: false })).toBe(true);
  });

  it('does not take two unknown worlds for the same one', () => {
    expect(isOwn(known(), reading(201 * M, { world: null }), { world: null, own: false })).toBe(true);
  });

  it('knows the other save again above the account, from where it was last seen', () => {
    const beside = known({ other: 206 * M, otherDay: ago(3) });
    expect(isOwn(beside, reading(206 * M), null)).toBe(false);
    expect(isOwn(beside, reading(206 * M - 1), null)).toBe(true);
    // Another save below the account says nothing about a reading above it.
    expect(isOwn(known({ other: 150 * M, otherDay: ago(3) }), reading(201 * M), null)).toBe(true);
    expect(isOwn(known({ other: 200 * M, otherDay: ago(3) }), reading(201 * M), null)).toBe(true);
  });

  it('forgets the other save when that was not seen for 60 days', () => {
    const passes = (days) => isOwn(known({ other: 201 * M, otherDay: ago(days) }), reading(202 * M), null);
    expect(passes(59)).toBe(false);
    expect(passes(60)).toBe(true);
  });

  it('does not believe a rise of more than 50M a day', () => {
    expect(isOwn(known(), reading(250 * M), null)).toBe(true);
    expect(sameSave(known(), reading(250 * M + 1), null)).toEqual({ own: false, known: known({ other: 250 * M + 1, otherDay: TODAY }) });
    // Two days later three days count: today and the two before.
    const twoDaysAgo = known({ day: ago(2) });
    expect(isOwn(twoDaysAgo, reading(350 * M), null)).toBe(true);
    expect(isOwn(twoDaysAgo, reading(350 * M + 1), null)).toBe(false);
  });

  it('is not put off by a clock that was set back', () => {
    const ahead = known({ day: '2026-12-25' });
    expect(sameSave(ahead, reading(200_100_000), null)).toEqual({ own: true, known: known({ xp: 200_100_000 }) });
    // The other save was seen "in the future" too, and is not forgotten for it.
    expect(isOwn(known({ other: 201 * M, otherDay: '2026-12-25' }), reading(202 * M), null)).toBe(false);
  });

  // The other save goes over the account's line while the player is on mobile: nothing tells them apart
  // then. Without an end to it the account would never be recorded again.
  it('gives the account back after 60 days when it was taken for the other save', () => {
    const passed = known({ xp: 205 * M, other: 206 * M, otherDay: TODAY });
    const later = (days) => sameSave({ ...passed, day: ago(days) }, reading(207 * M), { world: MAIN, own: false });
    expect(later(59).own).toBe(false);
    expect(later(60)).toEqual({ own: true, known: known({ xp: 207 * M, other: 206 * M, otherDay: TODAY }) });
  });

  it('keeps a League apart that grows past the account, over a restart and back', () => {
    const run = follow(known());
    expect(run.see(200_100_000, MAIN, '2026-12-20')).toBe(true);
    // The League starts at nothing and passes the account in one world.
    expect(run.see(0, LEAGUE, '2026-12-20')).toBe(false);
    expect(run.see(150 * M, LEAGUE, '2026-12-24')).toBe(false);
    expect(run.see(200_200_000, LEAGUE, '2026-12-25')).toBe(false);
    expect(run.see(206 * M, LEAGUE, '2026-12-26')).toBe(false);
    // Back on the account, a little further than it was.
    expect(run.see(200_300_000, MAIN, '2026-12-26')).toBe(true);
    // GearScape is started again while the League is played, which has gone on.
    run.restart();
    expect(run.see(207 * M, LEAGUE, '2026-12-27')).toBe(false);
    expect(run.see(200_400_000, MAIN, '2026-12-28')).toBe(true);
    expect(run.save()).toEqual({ xp: 200_400_000, day: '2026-12-28', other: 207 * M, otherDay: '2026-12-27', worlds: [] });
  });

  // The League ended in January at 120M. In September the account gets there itself, between two sessions.
  it('does not take the account for a League that ended long ago', () => {
    const run = follow(known({ xp: 100 * M, day: '2026-01-10' }));
    expect(run.see(99 * M, LEAGUE, '2026-01-18')).toBe(false);
    expect(run.see(120 * M, LEAGUE, '2026-01-20')).toBe(false);
    expect(run.see(119_900_000, MAIN, '2026-01-21')).toBe(true);
    expect(run.see(119_950_000, MAIN, '2026-09-30')).toBe(true);
    run.restart();
    expect(run.see(120_200_000, 302, '2026-10-01')).toBe(true);
    expect(run.see(120_400_000, 303, '2026-10-02')).toBe(true);
  });
});

// The hiscores GearScape fetches are those of the main game, and a total never falls: the account has at least that.
describe('sameSave, once the hiscores told the total', () => {
  it('knows another save by less experience than that, also the first one it sees and in the same world', () => {
    const least = 150 * M;
    expect(sameSave(known({ xp: 150 * M }), reading(150 * M - 1, { least }), { world: MAIN, own: true })).toEqual({
      own: false, known: known({ xp: 150 * M, other: 150 * M - 1, otherDay: TODAY, worlds: [MAIN] }),
    });
    expect(isOwn(known({ xp: 150 * M }), reading(150 * M, { least }), null)).toBe(true);
    expect(sameSave(null, reading(3 * M, { least }), null)).toEqual({ own: false, known: null });
    // Not even after 60 days.
    expect(isOwn(known({ xp: 150 * M, day: ago(60) }), reading(3 * M, { least }), null)).toBe(false);
  });

  it('has nothing to say of the account from another save that is the first one seen', () => {
    const { known: nothing } = sameSave(null, reading(3 * M, { least: 150 * M }), null);
    expect(sameSave(nothing, reading(150 * M, { least: 150 * M }), null)).toEqual({ own: true, known: known({ xp: 150 * M }) });
  });

  it('measures a rise from the hiscores where they are nearer', () => {
    // 3M was a League. A rise of 147M is no day's work, one of 100K from the hiscores is.
    const wrong = known({ xp: 3 * M });
    expect(isOwn(wrong, reading(150 * M), null)).toBe(false);
    expect(isOwn(wrong, reading(150 * M, { least: 149_900_000 }), null)).toBe(true);
    expect(isOwn(wrong, reading(170 * M, { least: 150 * M }), null)).toBe(true);
    expect(isOwn(wrong, reading(170 * M + 1, { least: 150 * M }), null)).toBe(false);
  });

  // They are asked every quarter of an hour, and learn of a session when it ends: nobody is so far ahead of them.
  it('knows another save by 20M more than the account and the hiscores have, also the first one it sees', () => {
    const least = 60 * M;
    expect(sameSave(null, reading(100 * M, { world: LEAGUE, least: 20 * M }), null)).toEqual({ own: false, known: null });
    expect(isOwn(null, reading(80 * M, { least }), null)).toBe(true);
    expect(isOwn(null, reading(80 * M + 1, { least }), null)).toBe(false);
    // A League at 100M on the day after the account was seen at 60M: 40M would be a day's work by itself.
    expect(sameSave(known({ xp: 60 * M, day: ago(1) }), reading(100 * M, { world: LEAGUE, least }), null)).toEqual({
      own: false, known: known({ xp: 60 * M, day: ago(1), other: 100 * M, otherDay: TODAY, worlds: [LEAGUE] }),
    });
    // GearScape may have seen more of the account than they have: then it goes by that.
    expect(isOwn(known({ xp: 85 * M }), reading(105 * M, { least }), null)).toBe(true);
    expect(isOwn(known({ xp: 85 * M }), reading(105 * M + 1, { least }), null)).toBe(false);
    // Not even after 60 days, or in the world the account was in a moment ago.
    expect(isOwn(known({ xp: 60 * M, day: ago(60) }), reading(100 * M, { least }), null)).toBe(false);
    expect(isOwn(known({ xp: 60 * M }), reading(100 * M, { least }), { world: MAIN, own: true })).toBe(false);
  });

  it('takes the account for its own below a total that was of another save, and knows that one from then on', () => {
    // The League was seen first, at 100M, and the account has 60M.
    const wrong = known({ xp: 100 * M, day: ago(2) });
    expect(isOwn(wrong, reading(60 * M), null)).toBe(false);
    const { own, known: healed } = sameSave(wrong, reading(60 * M, { least: 59 * M }), null);
    expect(own).toBe(true);
    expect(healed).toEqual(known({ xp: 60 * M, other: 100 * M, otherDay: ago(2) }));
    // 40M more would be a day's work by itself.
    expect(isOwn(healed, reading(100_100_000, { least: 59 * M }), null)).toBe(false);
  });

  it('still answers as for the snapshot before while the world stays the same', () => {
    // 60M above hiscores that were not told of it yet, and below what the account was thought to have.
    expect(isOwn(known(), reading(160 * M, { least: 100 * M }), { world: MAIN, own: true })).toBe(true);
    expect(isOwn(known(), reading(160 * M, { least: 100 * M }), null)).toBe(false);
  });

  it('goes by the nearer one of the account and the other save, where the hiscores count for the account', () => {
    // The account passed the League's last total while GearScape was closed.
    const beside = known({ xp: 119_900_000, day: ago(1), other: 120 * M, otherDay: ago(10) });
    expect(isOwn(beside, reading(120_200_000), null)).toBe(false);
    expect(isOwn(beside, reading(120_200_000, { least: 120_150_000 }), null)).toBe(true);
    expect(isOwn(beside, reading(120_200_000, { least: 120 * M }), null)).toBe(true); // as near: the account
    expect(isOwn(beside, reading(120_200_000, { least: 120 * M - 1 }), null)).toBe(false);
  });

  it('keeps a League apart that is above the account and above the hiscores', () => {
    const run = follow(known());
    expect(run.see(199_700_000, LEAGUE, TODAY, 199_800_000)).toBe(false);
    expect(run.see(200_100_000, LEAGUE, TODAY, 199_800_000)).toBe(false);
    expect(run.see(200_050_000, MAIN, TODAY, 200 * M)).toBe(true);
    expect(run.see(200_200_000, LEAGUE, TODAY, 200 * M)).toBe(false);
  });
});

// The world of a snapshot does not say what kind of world it is. Yet one where the other save was a while ago is no world
// of the account.
describe('sameSave, by the worlds where the other save was seen', () => {
  const WORLDS = [420, 421, 422, 423, 424, 425, 426, 427, 428, 429];
  const beside = (fields = {}) => known({ xp: 20 * M, other: 18 * M, otherDay: ago(1), worlds: [LEAGUE], ...fields });

  it('knows a League again in its world after a restart, when it has passed the account', () => {
    const run = follow(known({ xp: 20 * M }));
    expect(run.see(18 * M, LEAGUE, '2026-12-20', 20 * M)).toBe(false);
    run.restart();
    expect(run.see(21 * M, LEAGUE, '2026-12-21', 20 * M)).toBe(false);
    expect(run.see(20_005_000, MAIN, '2026-12-21', 20 * M)).toBe(true);
    expect(run.save()).toEqual({ xp: 20_005_000, day: '2026-12-21', other: 21 * M, otherDay: '2026-12-21', worlds: [LEAGUE] });
  });

  // Its experience alone may be the account's, which would then be kept out of its own worlds.
  it('notes a world only where the hiscores tell the two apart', () => {
    const noted = (xp, least) => {
      const { own, known: next } = sameSave(beside({ other: 20_300_000, worlds: [] }), reading(xp, { world: 421, least }), null);
      return own ? 'own' : next.worlds;
    };
    expect([noted(20 * M - 1, 20 * M), noted(40 * M + 1, 20 * M)]).toEqual([[421], [421]]);
    // Nearer to the other save, and more than a day's work: the hiscores do not rule the account out, or are not known.
    expect([noted(20_350_000, 20 * M), noted(19 * M, null), noted(80 * M, null)]).toEqual([[], [], []]);
  });

  it('gives the account its worlds back as soon as the hiscores are past the other save', () => {
    // The account passes the League's last total in its own worlds, and is taken for the League for a while.
    const run = follow(beside({ other: 20_300_000 }));
    expect(run.see(20_350_000, 301, TODAY, 20 * M)).toBe(false);
    expect(run.see(20_400_000, 302, TODAY, 20 * M)).toBe(false);
    run.restart();
    expect(run.see(20_500_000, 301, TODAY, 20_450_000)).toBe(true);
    expect(run.see(20_600_000, 302, TODAY, 20_450_000)).toBe(true);
    // A League at 30M was seen first, and the account while the hiscores could not be reached.
    const wrong = follow(known({ xp: 30 * M }));
    expect(wrong.see(20 * M, 301, TODAY)).toBe(false);
    wrong.restart();
    expect(wrong.see(20_100_000, 301, TODAY, 20_050_000)).toBe(true);
  });

  it('asks for no less than the other save had, and for one of its worlds', () => {
    expect(isOwn(beside(), reading(20_100_000, { world: LEAGUE }), null)).toBe(false);
    expect(isOwn(beside(), reading(20_100_000), null)).toBe(true);
    expect(isOwn(beside(), reading(20_100_000, { world: null }), null)).toBe(true);
    expect(isOwn(beside({ other: 20_100_001 }), reading(20_100_000, { world: LEAGUE }), null)).toBe(true);
    // Also where the hiscores say the same of the account.
    expect(isOwn(beside({ other: 20_100_000 }), reading(20_100_000, { world: LEAGUE, least: 20_100_000 }), null)).toBe(false);
  });

  it('forgets the worlds when the other save was not seen for 14 days', () => {
    const seen = (days) => sameSave(beside({ otherDay: ago(days) }), reading(20_100_000, { world: LEAGUE }), null);
    expect(seen(13)).toEqual({ own: false, known: beside({ other: 20_100_000, otherDay: TODAY }) });
    expect(seen(14)).toEqual({ own: true, known: beside({ xp: 20_100_000, otherDay: ago(14), worlds: [] }) });
    // Nor are they kept when it is seen somewhere else after so long.
    const elsewhere = (days) => sameSave(beside({ otherDay: ago(days) }), reading(19 * M, { world: 421, least: 20 * M }), null).known.worlds;
    expect([elsewhere(13), elsewhere(14)]).toEqual([[LEAGUE, 421], [421]]);
  });

  it('keeps the ten newest of them, each once, and none that is not known', () => {
    const worldsAfter = (world, worlds = WORLDS) => sameSave(beside({ worlds }), reading(19 * M, { world, least: 20 * M }), null).known.worlds;
    expect(worldsAfter(430)).toEqual([...WORLDS.slice(1), 430]);
    expect(worldsAfter(420)).toBe(WORLDS);
    expect(worldsAfter(null)).toBe(WORLDS);
    expect(worldsAfter(420, [421])).toEqual([421, 420]);
  });

  it('takes a world back where the account turns out to be', () => {
    // Taken for a League in world 301 by mistake; it is below what that has now.
    const wrong = beside({ other: 30 * M, worlds: [LEAGUE, MAIN] });
    expect(sameSave(wrong, reading(20_100_000), null).known).toEqual({ ...wrong, xp: 20_100_000, worlds: [LEAGUE] });
  });

  it('starts anew when a wrong answer comes to its end', () => {
    // After 60 days the account is itself again, and is not to be lost once more in the next world it goes to.
    const passed = beside({ day: ago(60), otherDay: TODAY, worlds: [301, 302] });
    const { own, known: next } = sameSave(passed, reading(25 * M), { world: MAIN, own: false });
    expect([own, next.worlds]).toEqual([true, []]);
    expect(isOwn(next, reading(25_010_000, { world: 302 }), { world: MAIN, own: true })).toBe(true);
    // The same when the hiscores say that what was taken for the account was the other save.
    const swapped = known({ xp: 100 * M, other: 60 * M, otherDay: ago(1), worlds: [301, 302] });
    const healed = sameSave(swapped, reading(60_100_000, { world: 303, least: 60 * M }), null);
    expect(healed).toEqual({ own: true, known: known({ xp: 60_100_000, other: 100 * M, otherDay: TODAY }) });
  });
});
