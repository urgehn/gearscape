import { describe, expect, it } from 'vitest';
import { addDays } from '../../../src/shared/portfolio/days.js';
import { ownSaveFrom, sameSave } from '../../../src/shared/portfolio/save.js';

const M = 1_000_000;
const MINUTE = 60_000;
const TODAY = '2026-12-20';
const NOON = new Date(2026, 11, 20, 12).getTime();
const ago = (days) => addDays(TODAY, -days);

const known = (fields = {}) => ({ xp: 200 * M, day: TODAY, skills: null, other: null, otherDay: null, ...fields });
// A snapshot of noon that does not name its skills, and hiscores that gave nothing, unless a test says so.
const reading = (xp, fields = {}) => ({ xp, skills: null, day: TODAY, at: NOON, hiscores: null, ...fields });
// What the hiscores said, a minute before the snapshot unless told otherwise.
const said = (xp, fields = {}) => ({ xp, skills: {}, at: NOON - MINUTE, ...fields });
const isOwn = (...given) => sameSave(...given).own;
// What is remembered goes by what was seen, and not by who told.
const judged = (...given) => { const { own, known: now } = sameSave(...given); return { own, known: now }; };

describe('sameSave, while the hiscores say nothing', () => {
  it('takes a snapshot without experience for the account and learns nothing from it', () => {
    const before = known();
    expect(judged(before, reading(null), false)).toEqual({ own: true, known: before });
    expect(sameSave(before, reading(null, { hiscores: said(250 * M) }), null).known).toBe(before);
    expect(judged(null, reading(null), null)).toEqual({ own: true, known: null });
  });

  it('takes the first save it sees for the account', () => {
    expect(judged(null, reading(5 * M), null)).toEqual({ own: true, known: known({ xp: 5 * M }) });
  });

  it('follows the account as it gains experience', () => {
    expect(judged(known(), reading(200_050_000), true)).toEqual({ own: true, known: known({ xp: 200_050_000 }) });
  });

  it('answers the same object when nothing changed, and does not change the one it was given', () => {
    const before = Object.freeze(known());
    expect(judged(before, reading(200 * M), null).known).toBe(before);
    expect(judged(before, reading(200 * M + 1), null).known).not.toBe(before);
    const beside = Object.freeze(known({ other: 10_000, otherDay: TODAY }));
    expect(judged(beside, reading(10_000), null).own).toBe(false);
    expect(judged(beside, reading(10_000), null).known).toBe(beside);
  });

  it('notes the day of the last snapshot also when no experience was gained, of either save', () => {
    const before = known({ day: ago(1), other: 10_000, otherDay: ago(1) });
    expect(judged(before, reading(200 * M), null).known).toEqual({ ...before, day: TODAY });
    expect(judged(before, reading(10_000), null).known).toEqual({ ...before, otherDay: TODAY });
  });

  it('knows another save by experience that fell, by a single point', () => {
    expect(judged(known(), reading(200 * M - 1), null)).toEqual({ own: false, known: known({ other: 200 * M - 1, otherDay: TODAY }) });
    // Also right after a snapshot of the account.
    expect(isOwn(known(), reading(10_000), true)).toBe(false);
  });

  it('takes the lower one over once the account was not seen for 60 days', () => {
    const lower = (days) => sameSave(known({ day: ago(days) }), reading(10_000), null);
    expect(lower(59).own).toBe(false);
    expect(lower(60).own).toBe(true);
    expect(lower(60).known).toMatchObject({ xp: 10_000, day: TODAY });
  });

  it('answers as for the snapshot before where this one follows on it', () => {
    // By itself 1M more is nothing special, and 7M more would be the other save, seen at 206M.
    expect(judged(known(), reading(201 * M), false)).toEqual({ own: false, known: known({ other: 201 * M, otherDay: TODAY }) });
    expect(isOwn(known({ other: 206 * M, otherDay: ago(3) }), reading(207 * M), true)).toBe(true);
    expect(isOwn(known(), reading(201 * M), null)).toBe(true);
  });

  it('knows the other save again above the account, from where it was last seen', () => {
    const beside = known({ other: 206 * M, otherDay: ago(3) });
    expect(isOwn(beside, reading(206 * M), null)).toBe(false);
    expect(isOwn(beside, reading(206 * M - 1), null)).toBe(true);
    // Another save below the account says nothing about a snapshot above it.
    expect(isOwn(known({ other: 150 * M, otherDay: ago(3) }), reading(201 * M), null)).toBe(true);
    expect(isOwn(known({ other: 200 * M, otherDay: ago(3) }), reading(201 * M), null)).toBe(true);
  });

  it('forgets the other save when that was not seen for 60 days', () => {
    const passes = (days) => isOwn(known({ other: 201 * M, otherDay: ago(days) }), reading(202 * M), null);
    expect(passes(59)).toBe(false);
    expect(passes(60)).toBe(true);
  });

  // A League of 3M was seen first. The account behind it must not be kept out for having far more.
  it('takes the account for its own however much more it has than what was seen before', () => {
    expect(judged(known({ xp: 3 * M, day: ago(1) }), reading(150 * M), null)).toEqual({ own: true, known: known({ xp: 150 * M }) });
    expect(isOwn(known({ xp: 150 * M }), reading(4 * M), null)).toBe(false);
  });

  it('is not put off by a clock that was set back', () => {
    const ahead = known({ day: '2026-12-25' });
    expect(judged(ahead, reading(200_100_000), null)).toEqual({ own: true, known: known({ xp: 200_100_000 }) });
    // The other save was seen "in the future" too, and is not forgotten for it.
    expect(isOwn(known({ other: 201 * M, otherDay: '2026-12-25' }), reading(202 * M), null)).toBe(false);
  });

  // The account passes the last total of the other save while the player is on mobile: nothing tells them apart then.
  // Without an end to it the account would never be recorded again.
  it('gives the account back after 60 days when it was taken for the other save', () => {
    const passed = known({ xp: 205 * M, other: 206 * M, otherDay: TODAY });
    const later = (days) => judged({ ...passed, day: ago(days) }, reading(207 * M), false);
    expect(later(59).own).toBe(false);
    expect(later(60)).toEqual({ own: true, known: known({ xp: 207 * M, other: 206 * M, otherDay: TODAY }) });
  });

  // The League ended in January at 120M. In September the account gets there itself, between two sessions.
  it('does not take the account for a League that ended long ago', () => {
    const january = known({ xp: 119_900_000, day: '2026-01-21', other: 120 * M, otherDay: '2026-01-20' });
    const { own, known: september } = sameSave(january, reading(119_950_000, { day: '2026-09-30' }), null);
    expect(own).toBe(true);
    expect(isOwn(september, reading(120_200_000, { day: '2026-10-01' }), null)).toBe(true);
  });
});

// The hiscores GearScape fetches are those of the main game, and experience never falls: the account has at least that.
describe('sameSave, by the experience the hiscores give', () => {
  const FIGHTER = { attack: 40 * M, cooking: 5 * M };

  it('knows another save by less than that in all, also the first one it sees and right after the account', () => {
    const hiscores = said(150 * M);
    expect(judged(known({ xp: 150 * M }), reading(149_899_999, { hiscores }), true)).toEqual({
      own: false, known: known({ xp: 150 * M, other: 149_899_999, otherDay: TODAY }),
    });
    expect(isOwn(known({ xp: 150 * M }), reading(150 * M, { hiscores }), null)).toBe(true);
    expect(judged(null, reading(3 * M, { hiscores }), null)).toEqual({ own: false, known: null });
    // Not even after 60 days.
    expect(isOwn(known({ xp: 150 * M, day: ago(60) }), reading(3 * M, { hiscores }), null)).toBe(false);
  });

  it('knows another save by less in a single skill, however much it has in all', () => {
    const hiscores = said(150 * M, { skills: FIGHTER });
    const of = (skills) => isOwn(known({ xp: 150 * M }), reading(160 * M, { skills, hiscores }), true);
    expect(of({ attack: 90 * M, cooking: 4_899_999 })).toBe(false);
    expect(of({ attack: 40 * M, cooking: 5 * M })).toBe(true);
    // A skill the snapshot does not name says nothing.
    expect(of({ attack: 40 * M })).toBe(true);
  });

  // It may be the account all the same, read at its logout. Noted as another save it would be refused from then on, on every
  // day the hiscores cannot be reached.
  it('cannot tell of one that lacks 100K or less, and learns nothing from it', () => {
    const before = known({ xp: 149_990_000 });
    for (const xp of [150 * M - 1, 149_900_000]) expect(judged(before, reading(xp, { hiscores: said(150 * M) }), true)).toEqual({ own: null, known: before });
    expect(isOwn(before, reading(160 * M, { skills: { attack: 90 * M, cooking: 5 * M - 1 }, hiscores: said(150 * M, { skills: FIGHTER }) }), null)).toBeNull();
    expect(isOwn(before, reading(150_050_000), null)).toBe(true);
  });

  it('has nothing to say of the account from another save that is the first one seen', () => {
    const { known: nothing } = sameSave(null, reading(3 * M, { hiscores: said(150 * M) }), null);
    expect(judged(nothing, reading(150 * M, { hiscores: said(150 * M) }), null)).toEqual({ own: true, known: known({ xp: 150 * M }) });
  });

  // GearScape is opened after the player has logged out: the file is of a moment before, or of hours before.
  describe('from after the snapshot was taken', () => {
    const later = (fields = {}) => said(150 * M, { skills: FIGHTER, at: NOON + MINUTE, ...fields });

    it('lets a snapshot be the account that lacks little: the last seconds before the logout', () => {
      const own = (xp, skills = null, hiscores = later()) => isOwn(known({ xp: 149 * M }), reading(xp, { skills, hiscores }), null);
      expect([own(150 * M - 80), own(150 * M - 100_000), own(150 * M - 100_001)]).toEqual([true, true, null]);
      // What the skills lack counts together: 60K and 40K, and one more.
      expect(own(150 * M, { attack: 40 * M - 60_000, cooking: 5 * M - 40_000 })).toBe(true);
      expect(own(150 * M, { attack: 40 * M - 60_000, cooking: 5 * M - 40_001 })).toBeNull();
    });

    it('cannot tell of one that lacks more, and learns nothing from it', () => {
      const before = known({ xp: 149 * M });
      expect(judged(before, reading(3 * M, { hiscores: later() }), true)).toEqual({ own: null, known: before });
      expect(judged(null, reading(3 * M, { hiscores: later() }), null)).toEqual({ own: null, known: null });
      // Taken at the same moment it would have to have all of it.
      expect(isOwn(before, reading(3 * M, { hiscores: later({ at: NOON }) }), null)).toBe(false);
      expect(isOwn(before, reading(150 * M - 1, { hiscores: later({ at: NOON }) }), null)).toBeNull();
    });
  });

  // They learn of a session when it ends: nobody is so far ahead of them.
  it('knows another save by 20M more than the account and the hiscores have, also the first one it sees', () => {
    const hiscores = said(60 * M);
    expect(judged(null, reading(100 * M, { hiscores: said(20 * M) }), null)).toEqual({ own: false, known: null });
    expect(isOwn(null, reading(80 * M, { hiscores }), null)).toBe(true);
    expect(isOwn(null, reading(80 * M + 1, { hiscores }), null)).toBe(false);
    // Also where it has more in every skill.
    expect(isOwn(null, reading(80 * M + 1, { skills: FIGHTER, hiscores: said(60 * M, { skills: { attack: M } }) }), null)).toBe(false);
    // GearScape may have seen more of the account than they have: then it goes by that.
    expect(isOwn(known({ xp: 85 * M }), reading(105 * M, { hiscores }), null)).toBe(true);
    expect(isOwn(known({ xp: 85 * M }), reading(105 * M + 1, { hiscores }), null)).toBe(false);
    // Not even after 60 days, or right after the account.
    expect(isOwn(known({ xp: 60 * M, day: ago(60) }), reading(100 * M, { hiscores }), null)).toBe(false);
    expect(isOwn(known({ xp: 60 * M }), reading(100 * M, { hiscores }), true)).toBe(false);
  });

  // The computer slept for weeks while the account was played on mobile.
  it('says so for 20 minutes after they answered, as the account goes on without GearScape', () => {
    const after = (ms) => isOwn(known({ xp: 100 * M, day: ago(25) }), reading(125 * M, { hiscores: said(100 * M, { at: NOON - ms }) }), null);
    expect(after(20 * MINUTE)).toBe(false);
    expect(after(20 * MINUTE + 1)).toBe(true);
    // What the account has at least does not change with time.
    expect(isOwn(known({ xp: 100 * M }), reading(99 * M, { hiscores: said(100 * M, { at: NOON - 600 * 60 * MINUTE }) }), null)).toBe(false);
  });

  it('takes the account for its own whatever was made of it before, once it has all of theirs in its skills', () => {
    // It was taken for the League a moment ago and for weeks, and is nearer to what was seen of that.
    const lost = known({ xp: 100 * M, day: ago(20), other: 150 * M, otherDay: TODAY });
    const hiscores = said(149 * M, { skills: FIGHTER });
    const now = reading(150_100_000, { skills: FIGHTER, hiscores });
    expect(judged(lost, now, false)).toEqual({ own: true, known: { ...lost, xp: 150_100_000, day: TODAY, skills: FIGHTER } });
    expect(isOwn(lost, { ...now, skills: null }, false)).toBe(false);
  });

  it('takes the account for its own below a total that was of another save, and knows that one from then on', () => {
    // The League was seen first, at 100M, and the account has 60M.
    const wrong = known({ xp: 100 * M, day: ago(2) });
    expect(isOwn(wrong, reading(60 * M), null)).toBe(false);
    const { own, known: healed } = sameSave(wrong, reading(60 * M, { hiscores: said(59 * M) }), null);
    expect(own).toBe(true);
    expect(healed).toEqual(known({ xp: 60 * M, other: 100 * M, otherDay: ago(2) }));
  });
});

// The plugin's block of skills can be turned off. Then only the totals speak.
describe('sameSave, by the total of the hiscores alone', () => {
  it('goes by the nearer one of the account and the other save', () => {
    // The account passed the League's last total while GearScape was closed.
    const beside = known({ xp: 119_900_000, day: ago(1), other: 120 * M, otherDay: ago(10) });
    const at = (total) => isOwn(beside, reading(120_200_000, { hiscores: said(total) }), null);
    expect(isOwn(beside, reading(120_200_000), null)).toBe(false);
    expect(at(120_150_000)).toBe(true);
    expect(at(120 * M)).toBe(true); // as near: the account
    expect(at(120 * M - 1)).toBe(false);
    // Skills of which the hiscores rank none, or none the snapshot names, are no better.
    expect(isOwn(beside, reading(120_200_000, { skills: { attack: M }, hiscores: said(120 * M - 1) }), null)).toBe(false);
    expect(isOwn(beside, reading(120_200_000, { skills: { attack: M }, hiscores: said(120 * M - 1, { skills: { cooking: M } }) }), null)).toBe(false);
  });

  it('still answers as for the snapshot before where this one follows on it', () => {
    const beside = known({ other: 206 * M, otherDay: TODAY });
    expect(isOwn(beside, reading(207 * M, { hiscores: said(199 * M) }), true)).toBe(true);
    expect(isOwn(beside, reading(207 * M, { hiscores: said(199 * M) }), null)).toBe(false);
  });
});

// Not listed, or on a day the hiscores cannot be reached. Experience falls in no skill: what lacks some of the account's is of
// another save, however much more it has in all.
describe('sameSave, by the skills the account had', () => {
  const FIGHTER = { attack: 40 * M, cooking: 5 * M };
  const fighter = (fields = {}) => known({ xp: 45 * M, day: ago(1), skills: FIGHTER, ...fields });
  const LEAGUE = { attack: 90 * M, cooking: 2 * M };

  it('remembers those of the newest snapshot of the account, and that it had none', () => {
    const first = sameSave(null, reading(45 * M, { skills: FIGHTER }), null).known;
    expect(first).toEqual(known({ xp: 45 * M, skills: FIGHTER }));
    const trained = { attack: 40 * M, cooking: 6 * M };
    expect(sameSave(first, reading(46 * M, { skills: trained }), true).known).toEqual(known({ xp: 46 * M, skills: trained }));
    expect(sameSave(first, reading(46 * M), true).known).toEqual(known({ xp: 46 * M }));
    // Another save leaves them as they are.
    expect(judged(first, reading(92 * M, { skills: LEAGUE }), null)).toEqual({ own: false, known: { ...first, other: 92 * M, otherDay: TODAY } });
  });

  it('answers the same object when they say the same again', () => {
    const before = Object.freeze(known({ xp: 45 * M, skills: Object.freeze({ ...FIGHTER }) }));
    expect(sameSave(before, reading(45 * M, { skills: { ...FIGHTER } }), null).known).toBe(before);
  });

  it('knows another save by less in a single skill, by a single point and right after the account', () => {
    const of = (skills) => isOwn(fighter(), reading(92 * M, { skills }), true);
    expect(of(LEAGUE)).toBe(false);
    expect(of({ attack: 87 * M, cooking: 5 * M - 1 })).toBe(false);
    expect(of({ attack: 87 * M, cooking: 5 * M })).toBe(true);
    // A skill that only one of them names says nothing.
    expect(of({ attack: 92 * M })).toBe(true);
    expect(of({ attack: 87 * M, cooking: 5 * M, sailing: 0 })).toBe(true);
  });

  // By the total alone it would be the League from here on: that one was last seen at 92M, and is nearer.
  it('takes the account for its own when it passed the last total of the other save while GearScape was closed', () => {
    const beside = fighter({ xp: 91 * M, other: 92 * M, otherDay: ago(1) });
    const passed = { attack: 86 * M, cooking: 7 * M };
    expect(judged(beside, reading(93 * M, { skills: passed }), null)).toEqual({ own: true, known: { ...beside, xp: 93 * M, day: TODAY, skills: passed } });
    expect(isOwn(beside, reading(93 * M), null)).toBe(false);
  });

  it('goes on refusing the other save in the session in which it passes the account in every skill', () => {
    const all = reading(92 * M, { skills: { attack: 86 * M, cooking: 6 * M } });
    expect(isOwn(fighter(), all, false)).toBe(false);
  });

  it('lets the total refuse what the skills both name do not', () => {
    expect(isOwn(fighter(), reading(44 * M, { skills: { attack: 41 * M } }), true)).toBe(false);
  });

  // The League was the first save ever seen, and nobody says otherwise: the account is not kept out for good.
  it('forgets them when the account was not seen for 60 days', () => {
    const lacking = (days) => isOwn(fighter({ day: ago(days) }), reading(200 * M, { skills: { attack: 39 * M, cooking: 90 * M } }), null);
    expect(lacking(59)).toBe(false);
    expect(lacking(60)).toBe(true);
  });

  it('heeds them only where the hiscores leave it open', () => {
    const wrong = known({ xp: 100 * M, day: ago(2), skills: { attack: 10 * M, cooking: 90 * M } });
    const now = reading(45 * M, { skills: FIGHTER, hiscores: said(45 * M, { skills: FIGHTER }) });
    expect(judged(wrong, now, null)).toEqual({ own: true, known: known({ xp: 45 * M, skills: FIGHTER, other: 100 * M, otherDay: ago(2) }) });
    // They rank no skill of the account, and its total they do not contradict.
    expect(isOwn(fighter(), reading(92 * M, { skills: LEAGUE, hiscores: said(45 * M) }), null)).toBe(false);
  });
});

// What is little for an account of 200M can be half of one that has just begun.
describe('sameSave, on what an account of little experience can lack', () => {
  const lacking = (by, total) => isOwn(null, reading(total - by, { hiscores: said(total) }), null);

  it('leaves it open up to a fifth of what the hiscores have, and never above 100,000', () => {
    expect([lacking(40_000, 200_000), lacking(40_001, 200_000)]).toEqual([null, false]);
    expect([lacking(100_000, 500_000), lacking(100_001, 500_000)]).toEqual([null, false]);
    expect([lacking(100_000, 200 * M), lacking(100_001, 200 * M)]).toEqual([null, false]);
  });
});

describe('sameSave, on who decided', () => {
  const FIGHTER = { attack: 40 * M };
  const isTold = (...given) => sameSave(...given).isTold;

  it('says whether it was the hiscores', () => {
    expect(isTold(known(), reading(3 * M, { hiscores: said(200 * M) }), null)).toBe(true);
    expect(isTold(known(), reading(200 * M, { skills: FIGHTER, hiscores: said(200 * M, { skills: FIGHTER }) }), null)).toBe(true);
    expect(isTold(known(), reading(3 * M), null)).toBe(false);
    // They were reached and leave it to what is remembered: the other save was nearer.
    const beside = known({ other: 206 * M, otherDay: ago(3) });
    expect(sameSave(beside, reading(207 * M, { hiscores: said(199 * M) }), null)).toMatchObject({ own: false, isTold: false });
    expect(isTold(known(), reading(null), null)).toBe(false);
  });
});

describe('ownSaveFrom', () => {
  const LEAGUE = { attack: 90 * M, cooking: 2 * M };
  const FIGHTER = { attack: 40 * M, cooking: 5 * M };

  it('makes the snapshot the account, and what was thought before the other save', () => {
    const wrong = known({ xp: 92 * M, day: ago(1), skills: LEAGUE, other: 45 * M, otherDay: TODAY });
    const claimed = ownSaveFrom(wrong, reading(45 * M, { skills: FIGHTER }));
    expect(claimed).toEqual(known({ xp: 45 * M, skills: FIGHTER, other: 92 * M, otherDay: ago(1) }));
    // From then on it is known, and the League is not, whether or not the skills are in the snapshot.
    for (const skills of [FIGHTER, null]) {
      expect(isOwn(claimed, reading(45 * M, { skills }), null)).toBe(true);
      expect(isOwn(claimed, reading(93 * M, { skills: skills && LEAGUE }), null)).toBe(false);
    }
  });

  it('knows no other save where nothing was thought before', () => {
    expect(ownSaveFrom(null, reading(45 * M, { skills: FIGHTER }))).toEqual(known({ xp: 45 * M, skills: FIGHTER }));
  });
});
