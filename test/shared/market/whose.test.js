import { describe, expect, it } from 'vitest';
import { whoseIs } from '../../../src/shared/market/whose.js';
import { addDays } from '../../../src/shared/portfolio/days.js';
import { sameSave } from '../../../src/shared/portfolio/save.js';

const M = 1_000_000;
const MINUTE = 60_000;
const TODAY = '2026-12-20';
const NOON = new Date(2026, 11, 20, 12).getTime();
const ago = (days) => addDays(TODAY, -days);

// What the list of worlds says of the four worlds the tests stand in: an ordinary one, a Hardcore one, one of another mode, and
// one that is not on it.
const WORLD = { 302: 'ordinary', 634: 'hardcore', 345: 'other', 999: null };

// The main, by its skills: 100M in all.
const MAIN = { attack: 60 * M, magic: 40 * M };

const remembers = (xp, fields = {}) => ({ xp, day: TODAY, skills: null, other: null, otherDay: null, ...fields });
// A snapshot of noon that does not name its skills, unless a test says so.
const shows = (xp, fields = {}) => ({ at: NOON, day: TODAY, xp, skills: null, ...fields });
// What the hiscores said, a minute before the snapshot unless told otherwise.
const said = (xp, fields = {}) => ({ xp, skills: {}, at: NOON - MINUTE, ...fields });

// One number is meant and not for sure, in world 302, with 100M that nothing is remembered of, and the hiscores were asked and
// gave nothing: unless a test says otherwise.
function judged({ name = {}, world = 302, ...fields } = {}) {
  return whoseIs({
    name: { ids: ['111'], isSure: false, isOld: false, hasRival: false, ...name },
    listed: WORLD[world],
    isRefused: false,
    snapshot: shows(100 * M),
    memory: null,
    hiscores: null,
    wasAsked: true,
    before: null,
    isLongWithout: false,
    ...fields,
  });
}

// For a test that says it otherwise throughout.
const judgedOf = judged;

const take = (memory, isTold = false) => ({ use: 'take', why: null, isTold, memory });
const hold = (why, memory) => ({ use: 'hold', why, isTold: false, memory });
const refuse = (why, memory, isTold = false) => ({ use: 'refuse', why, isTold, memory });

// A snapshot in a world that is not listed, which the hiscores call the account's own: lines 16 and 17 take it where no line
// before them answers.
const OWN_BY_HISCORES = {
  world: 999, wasAsked: true, snapshot: shows(100 * M, { skills: MAIN }), hiscores: said(100 * M, { skills: MAIN }),
};

describe('whoseIs, by the first line that fits', () => {
  it('1: an old name is refused, and nothing is learned from it', () => {
    const memory = Object.freeze(remembers(100 * M));
    // All the rest speaks for a take.
    const old = judged({ name: { isOld: true, isSure: true }, snapshot: shows(101 * M), memory });
    expect(old).toEqual(refuse('old-name', memory));
    expect(old.memory).toBe(memory);
    // Before the number of ids and before the world: it is of no account, so it is no other save of this one either.
    const league = judged({ name: { isOld: true, ids: ['111', '222'] }, world: 345, snapshot: shows(3 * M), memory });
    expect(league).toEqual(refuse('old-name', memory));
    expect(league.memory).toBe(memory);
  });

  it('1: an old name is refused whatever a later line would answer', () => {
    const memory = Object.freeze(remembers(100 * M));
    const old = ({ name, ...fields } = {}) => judged({ name: { isOld: true, ...name }, ...fields });
    // Line 4 would refuse it as a main on a Hardcore world, and lines 6 and 7 would hold it for the player to claim.
    expect(old({ world: 634, isRefused: true, memory })).toEqual(refuse('old-name', memory));
    expect(old({ name: { hasRival: true }, memory })).toEqual(refuse('old-name', memory));
    expect(old({ snapshot: shows(null), memory })).toEqual(refuse('old-name', memory));
    // Line 12 would take it at first sight, line 15 would wait for its experience, and line 16 would go by the hiscores.
    expect(old()).toEqual(refuse('old-name', null));
    expect(old({ world: 999, wasAsked: true, snapshot: shows(null) })).toEqual(refuse('old-name', null));
    expect(old(OWN_BY_HISCORES)).toEqual(refuse('old-name', null));
  });

  it('2: a name that two numbers carry is held', () => {
    const memory = Object.freeze(remembers(100 * M));
    const two = { ids: ['111', '222'], isSure: true };
    expect(judged({ name: two, memory })).toEqual(hold('two-names', memory));
    // Before the world: it may be the League of the other one, and then it is no other save of this account.
    const league = judged({ name: two, world: 345, snapshot: shows(3 * M), memory });
    expect(league).toEqual(hold('two-names', memory));
    expect(league.memory).toBe(memory);
    expect(judged({ name: two, world: 634, isRefused: true, memory }).why).toBe('two-names');
    // Before the lines that wait for experience, in a listed world and in one that is not.
    expect(judged({ name: two, snapshot: shows(null), memory })).toEqual(hold('two-names', memory));
    expect(judged({ name: two, world: 999, wasAsked: true, snapshot: shows(null) })).toEqual(hold('two-names', null));
    // At first sight, and where the hiscores call it the account's own: they do not say which of the two numbers that is.
    expect(judged({ name: two })).toEqual(hold('two-names', null));
    expect(judged({ name: two, ...OWN_BY_HISCORES })).toEqual(hold('two-names', null));
    // One number is not two.
    expect(judged({ name: { ids: ['111'], isSure: true }, memory }).use).toBe('take');
  });

  // The table speaks of more than one. A name that means none is not taken either: there is nobody to take it for.
  it('2: a name that means no account is held like one that means two', () => {
    const memory = Object.freeze(remembers(100 * M));
    const none = { ids: [], isSure: true };
    // Line 9 would take the first of these, and line 12 the second.
    const sure = judged({ name: none, memory, snapshot: shows(101 * M) });
    expect(sure).toEqual(hold('two-names', memory));
    expect(sure.memory).toBe(memory);
    expect(judged({ name: { ids: [] } })).toEqual(hold('two-names', null));
    expect(judged({ name: { ids: [] }, ...OWN_BY_HISCORES })).toEqual(hold('two-names', null));
  });

  it('3: a world of another mode is refused, and what it showed is kept as the other save', () => {
    const memory = Object.freeze(remembers(100 * M, { day: ago(2) }));
    const beside = remembers(100 * M, { day: ago(2), other: 3 * M, otherDay: TODAY });
    expect(judged({ name: { isSure: true }, world: 345, snapshot: shows(3 * M), memory })).toEqual(refuse('other-mode', beside));
    // Also where the hiscores would call it the account, and where it follows on a snapshot that was taken.
    const same = shows(100 * M, { skills: MAIN });
    const told = { hiscores: said(100 * M, { skills: MAIN }), wasAsked: true, before: true };
    expect(judged({ world: 345, snapshot: same, memory, ...told })).toEqual(refuse('other-mode', { ...memory, other: 100 * M, otherDay: TODAY }));
    // Before the sign of a main on a Hardcore world, which would learn nothing.
    expect(judged({ world: 345, isRefused: true, snapshot: shows(3 * M), memory })).toEqual(refuse('other-mode', beside));
    // And before the rival, for whom it would only be held. It is refused whoever it is of, but it may be the rival's
    // League, so it is not kept as the other save of this account: that would refuse the account's own save later on.
    const withRival = judged({ name: { hasRival: true }, world: 345, snapshot: shows(3 * M), memory });
    expect(withRival).toEqual(refuse('other-mode', memory));
    expect(withRival.memory).toBe(memory);
    expect(judged({ name: { hasRival: true, isSure: true }, world: 345, snapshot: shows(3 * M), memory }).memory).toBe(memory);
    // At first sight there is no account to keep it beside.
    expect(judged({ world: 345 })).toEqual(refuse('other-mode', null));
  });

  it('3: a world of another mode that shows no experience leaves what is known of the other save', () => {
    const memory = Object.freeze(remembers(100 * M, { other: 3 * M, otherDay: ago(2) }));
    const blank = judged({ world: 345, snapshot: shows(null), memory });
    expect(blank).toEqual(refuse('other-mode', memory));
    expect(blank.memory).toBe(memory);
  });

  it('4: a main on a Hardcore world is refused, and nothing is learned from it', () => {
    const memory = Object.freeze(remembers(100 * M));
    const refused = judged({ name: { isSure: true }, world: 634, isRefused: true, snapshot: shows(3 * M), memory });
    expect(refused).toEqual(refuse('hardcore-on-main', memory));
    expect(refused.memory).toBe(memory);
    // Before the rival, and before anything is waited for.
    expect(judged({ name: { hasRival: true }, world: 634, isRefused: true, memory }).why).toBe('hardcore-on-main');
    expect(judged({ world: 634, isRefused: true, snapshot: shows(null), memory }).why).toBe('hardcore-on-main');
    // Without the sign the same snapshot is taken.
    expect(judged({ name: { isSure: true }, world: 634, snapshot: shows(3 * M), memory }).use).toBe('take');
  });

  // The caller gives the sign for a Hardcore world alone. The line asks for nothing else all the same, so what the list says of
  // the world, whether the hiscores were asked and what they said change nothing.
  it('4: the sign of a main on a Hardcore world decides by itself', () => {
    const memory = Object.freeze(remembers(100 * M));
    const signed = (fields) => judged({ world: 999, isRefused: true, ...fields });
    expect(signed({ memory })).toEqual(refuse('hardcore-on-main', memory));
    expect(signed({ wasAsked: true, snapshot: shows(null) })).toEqual(refuse('hardcore-on-main', null));
    expect(signed(OWN_BY_HISCORES)).toEqual(refuse('hardcore-on-main', null));
    expect(signed({ ...OWN_BY_HISCORES, memory })).toEqual(refuse('hardcore-on-main', memory));
  });

  it('5: a sure name on a Hardcore world is taken, whatever the experience', () => {
    const memory = Object.freeze(remembers(100 * M, { skills: MAIN }));
    const sure = (fields) => judged({ name: { isSure: true }, world: 634, wasAsked: false, memory, ...fields });
    expect(sure({ snapshot: shows(101 * M) })).toEqual(take(remembers(101 * M)));
    expect(sure({ snapshot: shows(3 * M) })).toEqual(take(remembers(3 * M, { other: 100 * M, otherDay: TODAY })));
    // Somebody else may be meant, it follows on a snapshot that was held, and the hiscores have far more: all the same.
    const against = { before: false, hiscores: said(150 * M), wasAsked: true };
    expect(sure({ name: { isSure: true, hasRival: true }, snapshot: shows(100 * M), ...against })).toEqual(take(remembers(100 * M)));
    // One without experience is taken too, and has nothing to learn from.
    const blank = sure({ snapshot: shows(null) });
    expect(blank).toEqual(take(memory));
    expect(blank.memory).toBe(memory);
    // At first sight.
    expect(sure({ memory: null, snapshot: shows(100 * M, { skills: MAIN }) })).toEqual(take(remembers(100 * M, { skills: MAIN })));
  });

  it('5: neither a sure name alone nor a Hardcore world alone is enough for it', () => {
    const memory = Object.freeze(remembers(100 * M));
    const less = { snapshot: shows(3 * M), memory };
    expect(judged({ name: { isSure: true }, world: 999, wasAsked: false, ...less })).toEqual(hold('not-asked', memory));
    expect(judged({ name: { isSure: true }, world: 302, wasAsked: false, ...less })).toEqual(hold('not-asked', memory));
    expect(judged({ world: 634, ...less })).toEqual(hold('experience', memory));
  });

  it('5: less than was remembered makes that the other save', () => {
    const sure = (memory, snapshot) => judged({ name: { isSure: true }, world: 634, memory, snapshot }).memory;
    // Less in all.
    const high = remembers(100 * M, { day: ago(3), skills: MAIN, other: 7 * M, otherDay: ago(9) });
    expect(sure(high, shows(3 * M))).toEqual(remembers(3 * M, { other: 100 * M, otherDay: ago(3) }));
    // More in all and less in one skill: experience falls in none, so what was remembered was not this save.
    const league = remembers(92 * M, { day: ago(3), skills: { attack: 90 * M, magic: 2 * M } });
    expect(sure(league, shows(100 * M, { skills: MAIN }))).toEqual(remembers(100 * M, { skills: MAIN, other: 92 * M, otherDay: ago(3) }));
    // With nothing less the other save stays the one it was.
    const grown = { attack: 61 * M, magic: 40 * M };
    expect(sure(high, shows(101 * M, { skills: grown }))).toEqual({ ...high, xp: 101 * M, day: TODAY, skills: grown });
  });

  it('5: another save that is remembered above the snapshot stays the other one', () => {
    const sure = (memory, snapshot) => judged({ name: { isSure: true }, world: 634, memory, snapshot }).memory;
    // Remembered: 92M, drawn from a League that was seen again yesterday, at 150M. The main has more in all and less in a skill.
    const drawn = remembers(92 * M, { day: ago(3), skills: { attack: 90 * M, magic: 2 * M }, other: 150 * M, otherDay: ago(1) });
    const own = sure(drawn, shows(100 * M, { skills: MAIN }));
    expect(own).toEqual(remembers(100 * M, { skills: MAIN, other: 150 * M, otherDay: ago(1) }));
    // So the League is still told from the account when it comes back, a little higher and without naming its skills.
    const back = { world: 999, wasAsked: true, snapshot: shows(151 * M) };
    expect(judged({ ...back, memory: own })).toEqual(refuse('experience', { ...own, other: 151 * M, otherDay: TODAY }));
    // With the total that was remembered in its place it would not be known for what it is: that one lies below the account.
    expect(judged({ ...back, memory: { ...own, other: 92 * M, otherDay: ago(3) } })).toMatchObject({ use: 'hold', why: 'in-doubt' });
    // Another save that is remembered below the snapshot, or at its very total, gives way to the total that was remembered.
    for (const other of [50 * M, 100 * M]) {
      expect(sure({ ...drawn, other }, shows(100 * M, { skills: MAIN })))
        .toEqual(remembers(100 * M, { skills: MAIN, other: 92 * M, otherDay: ago(3) }));
    }
    // With less in all, the total that was remembered is the nearer one above the snapshot, and is kept.
    const high = remembers(100 * M, { day: ago(3), other: 150 * M, otherDay: ago(1) });
    expect(sure(high, shows(3 * M))).toEqual(remembers(3 * M, { other: 100 * M, otherDay: ago(3) }));
  });

  it('6: a name by which another account may be meant is held', () => {
    const memory = Object.freeze(remembers(100 * M));
    const rival = (fields) => judged({ name: { hasRival: true }, ...fields });
    // Each of these would be taken without the rival: at first sight, with no experience for long, and as the account goes on.
    expect(rival()).toEqual(hold('two-names', null));
    // A sure name has none: nobody else can be meant.
    expect(judged({ name: { hasRival: true, isSure: true } }).use).toBe('take');
    expect(rival({ memory, snapshot: shows(null), isLongWithout: true })).toEqual(hold('two-names', memory));
    const grown = rival({ memory, snapshot: shows(101 * M) });
    expect(grown).toEqual(hold('two-names', memory));
    expect(grown.memory).toBe(memory);
    // And before anything is waited for.
    expect(rival({ memory, snapshot: shows(null) }).why).toBe('two-names');
    expect(rival({ world: 999, memory }).why).toBe('two-names');
    expect(rival({ world: 999, wasAsked: true, snapshot: shows(null) })).toEqual(hold('two-names', null));
    // The hiscores call it the account's own, at first sight and later. They are asked by the name, which the other may carry.
    expect(rival(OWN_BY_HISCORES)).toEqual(hold('two-names', null));
    expect(rival({ ...OWN_BY_HISCORES, memory })).toEqual(hold('two-names', memory));
  });

  it('7: no experience where some is remembered waits for the next snapshot', () => {
    const memory = Object.freeze(remembers(100 * M));
    const blank = (fields) => judged({ snapshot: shows(null), memory, ...fields });
    expect(blank()).toEqual(hold('no-experience', memory));
    expect(blank().memory).toBe(memory);
    // In a world that is not listed too, before the hiscores are waited for: the player can be asked about this one.
    expect(blank({ world: 999, wasAsked: false })).toEqual(hold('no-experience', memory));
    // However sure the name is: an ordinary world can be given to a League, and the next snapshot says more.
    expect(blank({ name: { isSure: true } })).toEqual(hold('no-experience', memory));
    expect(blank({ name: { isSure: true }, world: 634 }).use).toBe('take');
    // Where nothing is remembered, in an ordinary world alone, and nowhere once it was long enough.
    expect(blank({ memory: null, wasAsked: false })).toEqual(hold('no-experience', null));
    expect(blank({ memory: null, world: 634 }).use).toBe('take');
    expect(blank({ isLongWithout: true }).use).toBe('take');
  });

  it('8: a listed world with nothing to hold it against is taken', () => {
    // Nothing remembered in a Hardcore world: it is the first save seen, and remembered from here on.
    expect(judged({ world: 634, wasAsked: false, snapshot: shows(100 * M, { skills: MAIN }) })).toEqual(take(remembers(100 * M, { skills: MAIN })));
    // Whatever the hiscores say: they may be asked of the main game, where somebody else can have the name.
    expect(judged({ world: 634, hiscores: said(150 * M) })).toEqual(take(remembers(100 * M)));
    // No experience, for long: nothing is learned, and the hiscores have nothing to hold it against.
    const memory = Object.freeze(remembers(100 * M));
    const blank = judged({ snapshot: shows(null), memory, wasAsked: false, isLongWithout: true });
    expect(blank).toEqual(take(memory));
    expect(blank.memory).toBe(memory);
    // Neither.
    expect(judged({ snapshot: shows(null), wasAsked: false, isLongWithout: true })).toEqual(take(null));
  });

  it('9: a listed world goes by what is remembered, and waits for no answer where the account goes on', () => {
    const memory = Object.freeze(remembers(100 * M));
    const listed = (xp, fields) => judged({ memory, wasAsked: false, snapshot: shows(xp), ...fields });
    expect(listed(101 * M)).toEqual(take(remembers(101 * M)));
    expect(listed(101 * M, { world: 634 })).toEqual(take(remembers(101 * M)));
    // A sure name needs nothing of the snapshot before where it lies near what is remembered. Else it can be that save going on.
    expect(listed(100 * M + 50_000, { name: { isSure: true }, before: false })).toEqual(take(remembers(100 * M + 50_000)));
    expect(listed(101 * M, { name: { isSure: true }, before: false })).toEqual(hold('in-doubt', memory));
    // A single point less: held, and not noted as the other save, since it may be the account all the same.
    const less = listed(100 * M - 1, { world: 634 });
    expect(less).toEqual(hold('experience', memory));
    expect(less.memory).toBe(memory);
    // It follows on a snapshot that was not the account's.
    expect(listed(101 * M, { before: false })).toEqual(hold('experience', memory));
    // The hiscores call this one another save. They can still list whoever had the name before, so it is held and not refused,
    // and the player can say so. In a Hardcore world they are not heard.
    const denied = { wasAsked: true, hiscores: said(150 * M) };
    expect(listed(101 * M, denied)).toEqual(hold('in-doubt', memory));
    expect(listed(101 * M, { ...denied, isVouched: true }).use).toBe('take');
    expect(listed(101 * M, { ...denied, before: true }).use).toBe('take');
    expect(listed(101 * M, { ...denied, world: 634 })).toEqual(take(remembers(101 * M)));
  });

  // The list is up to 60 days old, and a League can be played in a world that was an ordinary one when it was read.
  it('9: far more than is remembered waits for the hiscores in an ordinary world, and is held where they say it is another save', () => {
    const memory = Object.freeze(remembers(5 * M));
    for (const isSure of [true, false]) {
      const far = (xp, fields) => judged({ name: { isSure }, memory, snapshot: shows(xp), ...fields });
      expect(far(25 * M, { wasAsked: false })).toEqual(take(remembers(25 * M)));
      expect(far(25 * M + 1, { wasAsked: false })).toEqual(hold('not-asked', memory));
      expect(far(60 * M, { hiscores: said(5 * M) })).toEqual(hold('experience', memory));
      // They say nothing against it: an account can be played elsewhere for weeks.
      expect(far(60 * M, { hiscores: said(60 * M) })).toEqual(take(remembers(60 * M)));
      // They were not to be reached, or do not know the name: it can be either.
      expect(far(60 * M)).toEqual(hold('in-doubt', memory));
      expect(far(60 * M, { world: 634, wasAsked: false }).use).toBe('take');
    }
  });

  it('10: less than is remembered is held in a Hardcore world, and the hiscores are not heard', () => {
    const memory = Object.freeze(remembers(100 * M));
    const lower = shows(99 * M, { skills: { attack: 60 * M, magic: 39 * M } });
    const theirs = said(99 * M, { skills: lower.skills });
    expect(sameSave(memory, { ...lower, hiscores: theirs }, null)).toMatchObject({ own: true, isTold: true });
    for (const given of [{ hiscores: theirs }, { hiscores: null }, { wasAsked: false }]) {
      const held = judged({ world: 634, memory, snapshot: lower, ...given });
      expect(held).toEqual(hold('experience', memory));
      expect(held.memory).toBe(memory);
    }
  });

  it('11: a first sight, or less than is remembered, waits in an ordinary world until the hiscores were asked', () => {
    const memory = Object.freeze(remembers(100 * M));
    for (const isSure of [true, false]) {
      expect(judged({ name: { isSure }, wasAsked: false })).toEqual(hold('not-asked', null));
      const less = judged({ name: { isSure }, wasAsked: false, memory, snapshot: shows(99 * M) });
      expect(less).toEqual(hold('not-asked', memory));
      expect(less.memory).toBe(memory);
    }
  });

  it('12: an ordinary world is taken at first sight, unless the hiscores speak against it', () => {
    for (const isSure of [true, false]) {
      const first = (hiscores, snapshot = shows(100 * M, { skills: MAIN })) => judged({ name: { isSure }, snapshot, hiscores });
      // They gave no answer, or rank nothing the snapshot names.
      expect(first(null)).toEqual(take(remembers(100 * M, { skills: MAIN })));
      expect(first(said(100 * M))).toEqual(take(remembers(100 * M, { skills: MAIN })));
      // They say it is the account's own.
      expect(first(said(100 * M, { skills: MAIN }))).toEqual(take(remembers(100 * M, { skills: MAIN }), true));
      // They say that it is another save: a League far below the account, one above it, and one with less in a skill.
      expect(first(said(150 * M, { skills: MAIN }))).toEqual(hold('first-sight', null));
      expect(first(said(5 * M))).toEqual(hold('first-sight', null));
      expect(first(said(100 * M, { skills: { attack: 50 * M, magic: 50 * M } }))).toEqual(hold('first-sight', null));
      // They cannot tell: the file is from before their answer, and lacks what may have been gained since.
      expect(first(said(103 * M, { skills: MAIN, at: NOON + MINUTE }))).toEqual(hold('first-sight', null));
    }
  });

  it('13: less than is remembered goes by the hiscores in an ordinary world, and by them alone', () => {
    // Remembered: 60M of two days ago, drawn from a League. The main has 5M.
    const league = Object.freeze(remembers(60 * M, { day: ago(2), skills: { attack: 35 * M, magic: 25 * M } }));
    const small = { attack: 3 * M, magic: 2 * M };
    const less = (fields) => judged({ name: { isSure: true }, memory: league, snapshot: shows(5 * M, { skills: small }), ...fields });
    // Under a sure name they speak of this character, and what was remembered is the other save from then on.
    const theirs = said(5 * M, { skills: small });
    expect(less({ hiscores: theirs })).toEqual(take(remembers(5 * M, { skills: small, other: 60 * M, otherDay: ago(2) }), true));
    // Else the name can be somebody else's by now, and so can the answer.
    expect(less({ name: {}, hiscores: theirs })).toEqual(hold('experience', league));
    // They say that it is another save.
    const main = Object.freeze(remembers(100 * M, { skills: MAIN }));
    const against = { memory: main, hiscores: said(100 * M, { skills: MAIN }) };
    for (const name of [{ isSure: true }, {}]) {
      expect(less({ name, ...against })).toEqual(refuse('experience', { ...main, other: 5 * M, otherDay: TODAY }, true));
      // They cannot tell, or gave no answer.
      for (const hiscores of [null, said(100 * M, { skills: MAIN, at: NOON + MINUTE }), said(5 * M)]) {
        const held = less({ name, memory: main, hiscores });
        expect(held).toEqual(hold('experience', main));
        expect(held.memory).toBe(main);
      }
    }
  });

  it('13: less than is remembered is held without their answer, however long ago the account was seen', () => {
    const memory = Object.freeze(remembers(100 * M, { day: ago(61), skills: MAIN }));
    const lesser = shows(5 * M, { skills: { attack: 3 * M, magic: 2 * M } });
    // By itself sameSave() has forgotten the account by then.
    expect(sameSave(memory, { ...lesser, hiscores: null }, null).own).toBe(true);
    expect(judged({ name: { isSure: true }, memory, snapshot: lesser })).toEqual(hold('experience', memory));
  });

  it('9: what follows on a snapshot that was not the account\'s own is held under an unsure name, however long ago the account was seen', () => {
    const memory = Object.freeze(remembers(100 * M, { day: ago(61), skills: MAIN }));
    const grown = shows(150 * M, { skills: { attack: 60 * M, magic: 90 * M } });
    // By itself sameSave() has forgotten the account by then, and does not ask what came before.
    expect(sameSave(memory, { ...grown, hiscores: null }, false).own).toBe(true);
    const after = judged({ memory, snapshot: grown, before: false });
    expect(after).toEqual(hold('experience', memory));
    expect(after.memory).toBe(memory);
    expect(judged({ world: 634, memory, snapshot: grown, before: false })).toEqual(hold('experience', memory));
    // It has all that is remembered: where it follows on one that was taken it is the account. Where it follows on none, so much
    // more can be another save, and a little more is the account.
    expect(judged({ memory, snapshot: grown, before: true })).toEqual(take(remembers(150 * M, { skills: grown.skills })));
    expect(judged({ memory, snapshot: grown, before: null })).toEqual(hold('in-doubt', memory));
    const little = { attack: 60 * M, magic: 50 * M };
    expect(judged({ memory, snapshot: shows(110 * M, { skills: little }), before: null })).toEqual(take(remembers(110 * M, { skills: little })));
  });

  it('14: a world that is not listed waits until the hiscores were asked', () => {
    const judged = (fields) => judgedOf({ wasAsked: false, ...fields });
    expect(judged({ world: 999 })).toEqual(hold('not-asked', null));
    // Whatever speaks for it: a sure name, the account going on, and an answer from another time that calls it its own.
    const memory = Object.freeze(remembers(100 * M, { skills: MAIN }));
    const same = shows(100 * M, { skills: MAIN });
    const waits = judged({ name: { isSure: true }, world: 999, memory, snapshot: same, hiscores: said(100 * M, { skills: MAIN }), before: true });
    expect(waits).toEqual(hold('not-asked', memory));
    expect(waits.memory).toBe(memory);
    // One that shows no experience either waits for them first: until then the player is not asked about it.
    expect(judged({ world: 999, snapshot: shows(null) })).toEqual(hold('not-asked', null));
    expect(judged({ world: 999, snapshot: shows(null), memory, isLongWithout: true })).toEqual(hold('not-asked', memory));
    // Once they were asked it is taken, answered or not.
    expect(judged({ world: 999, memory, snapshot: same, wasAsked: true }).use).toBe('take');
  });

  it('15: a world that is not listed and shows no experience is held', () => {
    const blank = (fields) => judged({ world: 999, wasAsked: true, snapshot: shows(null), ...fields });
    // A listed world would take the second of these.
    expect(blank()).toEqual(hold('no-experience', null));
    const memory = Object.freeze(remembers(100 * M));
    const long = blank({ memory, isLongWithout: true, hiscores: said(100 * M) });
    expect(long).toEqual(hold('no-experience', memory));
    expect(long.memory).toBe(memory);
  });

  it('16: a world that is not listed is taken at first sight only where the hiscores say it is its own', () => {
    const first = (hiscores, snapshot = shows(100 * M, { skills: MAIN })) => judged({ world: 999, wasAsked: true, snapshot, hiscores });
    // It has all they give in every skill.
    expect(first(said(100 * M, { skills: MAIN }))).toEqual(take(remembers(100 * M, { skills: MAIN }), true));
    // Asked, and no answer.
    expect(first(null)).toEqual(hold('first-sight', null));
    // They rank no skill the snapshot names: a total alone does not say whose it is.
    expect(first(said(100 * M))).toEqual(hold('first-sight', null));
    expect(first(said(100 * M, { skills: MAIN }), shows(100 * M))).toEqual(hold('first-sight', null));
    // They say it is another save. Held and not refused: there is no account yet that it could be told from.
    expect(first(said(150 * M, { skills: MAIN }))).toEqual(hold('first-sight', null));
    expect(first(said(5 * M))).toEqual(hold('first-sight', null));
    // They cannot tell.
    expect(first(said(100 * M + 50_000, { skills: MAIN }))).toEqual(hold('first-sight', null));
    // It follows on a snapshot that was taken and still nothing is remembered: a take without experience learns nothing. That
    // one says nothing of this one, without an answer and where they rank no skill.
    const after = (hiscores) => judged({ world: 999, wasAsked: true, before: true, hiscores });
    expect(after(null)).toEqual(hold('first-sight', null));
    expect(after(said(100 * M))).toEqual(hold('first-sight', null));
  });

  it('17: a world that is not listed goes by the hiscores, and tells who decided', () => {
    const memory = Object.freeze(remembers(100 * M, { skills: MAIN }));
    const unlisted = (fields) => judged({ world: 999, wasAsked: true, memory, ...fields });
    const hiscores = said(100 * M, { skills: MAIN });
    // Its own by them.
    const grown = { attack: 61 * M, magic: 40 * M };
    expect(unlisted({ snapshot: shows(101 * M, { skills: grown }), hiscores })).toEqual(take(remembers(101 * M, { skills: grown }), true));
    // Another save by them: refused, and its experience kept beside the account's.
    const beside = (xp) => ({ ...memory, other: xp, otherDay: TODAY });
    expect(unlisted({ snapshot: shows(3 * M), hiscores })).toEqual(refuse('experience', beside(3 * M), true));
    // Asked without an answer: what is remembered decides, either way.
    expect(unlisted({ snapshot: shows(101 * M, { skills: grown }) })).toEqual(take(remembers(101 * M, { skills: grown })));
    expect(unlisted({ snapshot: shows(99 * M) })).toEqual(refuse('experience', beside(99 * M)));
    expect(unlisted({ snapshot: shows(101 * M), before: false })).toEqual(refuse('experience', beside(101 * M)));
  });

  it('17: less than is remembered is the account\'s own only where the hiscores say so', () => {
    // Remembered: 60M of two days ago, drawn from a League. The main has 5M.
    const league = Object.freeze(remembers(60 * M, { day: ago(2), skills: { attack: 35 * M, magic: 25 * M } }));
    const small = { attack: 3 * M, magic: 2 * M };
    const theirs = said(5 * M, { skills: small });
    const unlisted = (fields) => judged({ world: 999, wasAsked: true, memory: league, ...fields });
    // They rank its skills as it shows them: taken, told, and what was remembered is the other save from then on.
    expect(unlisted({ snapshot: shows(5 * M, { skills: small }), hiscores: theirs }))
      .toEqual(take(remembers(5 * M, { skills: small, other: 60 * M, otherDay: ago(2) }), true));
    // It names no skill they could rank. sameSave() lets the account go on from their total then, which nobody decided: held,
    // and nothing is learned.
    const bare = shows(5 * M);
    expect(sameSave(league, { ...bare, hiscores: theirs }, null)).toMatchObject({ own: true, isTold: false });
    const held = unlisted({ snapshot: bare, hiscores: theirs });
    expect(held).toEqual(hold('experience', league));
    expect(held.memory).toBe(league);
    // No answer: another save, as sameSave() says while it remembers.
    expect(unlisted({ snapshot: bare })).toEqual(refuse('experience', { ...league, other: 5 * M, otherDay: TODAY }));
  });

  it('17: what follows on a snapshot that was not the account\'s own is taken only where the hiscores say so', () => {
    const memory = Object.freeze(remembers(100 * M, { day: ago(61), skills: MAIN }));
    const grown = shows(150 * M, { skills: { attack: 60 * M, magic: 90 * M } });
    const after = (fields) => judged({ world: 999, wasAsked: true, memory, snapshot: grown, before: false, ...fields });
    // Without an answer sameSave() would take it: it has forgotten the account, and does not ask what came before.
    expect(sameSave(memory, { ...grown, hiscores: null }, false).own).toBe(true);
    expect(after()).toEqual(hold('experience', memory));
    expect(after().memory).toBe(memory);
    // They decide alone, whatever was answered before.
    const own = remembers(150 * M, { skills: grown.skills });
    expect(after({ hiscores: said(150 * M, { skills: grown.skills }) })).toEqual(take(own, true));
    // Where it follows on none it can be the account, and nothing says so.
    expect(after({ before: null })).toEqual(hold('in-doubt', memory));
  });
});

describe('whoseIs, in the courses the rules were made for', () => {
  it('the hiscores do not refuse an account that seems to go on, on a listed world: it waits for the player', () => {
    const snapshot = shows(100 * M);
    const hiscores = said(150 * M);
    // By themselves they would.
    expect(sameSave(null, { ...snapshot, hiscores }, null)).toMatchObject({ own: false, isTold: true });
    const memory = remembers(100 * M, { day: ago(1) });
    expect(judged({ world: 302, snapshot, hiscores, wasAsked: true, memory })).toEqual(hold('in-doubt', memory));
    expect(judged({ world: 302, snapshot, hiscores, wasAsked: true, memory, isVouched: true })).toEqual(take(remembers(100 * M)));
  });

  it('cannot tell lets the memory decide, and without one it is held', () => {
    const snapshot = shows(100 * M);
    // 50,000 above, answered before the snapshot: it may be the account, read as it logged out.
    const hiscores = said(100 * M + 50_000);
    const unlisted = (memory) => judged({ world: 999, wasAsked: true, snapshot, hiscores, memory });
    const below = remembers(100 * M - 50_000);
    expect(sameSave(below, { ...snapshot, hiscores }, null).own).toBeNull();
    expect(unlisted(below)).toEqual(take(remembers(100 * M)));
    const above = remembers(100 * M + 20_000);
    expect(unlisted(above)).toEqual(refuse('experience', { ...above, other: 100 * M, otherDay: TODAY }));
    expect(unlisted(null)).toEqual(hold('first-sight', null));
  });

  it('a main played on mobile since the last file is taken', () => {
    const memory = remembers(100 * M, { day: ago(3), skills: MAIN });
    const skills = { attack: 61 * M, magic: 40 * M };
    // The hiscores heard of the mobile session, and the file is of before it.
    const hiscores = said(103 * M, { at: NOON + MINUTE });
    for (const world of [302, 999]) {
      expect(judged({ world, wasAsked: true, memory, snapshot: shows(101 * M, { skills }), hiscores })).toEqual(take(remembers(101 * M, { skills })));
    }
  });

  it('a player whose files never show experience is synced once that is clear', () => {
    expect(judged({ world: 302, snapshot: shows(null) })).toEqual(hold('no-experience', null));
    expect(judged({ world: 302, snapshot: shows(null), isLongWithout: true })).toEqual(take(null));
  });

  it('the first moment after a login shows no experience: it waits for the next', () => {
    const memory = Object.freeze(remembers(100 * M));
    const blank = (fields) => judged({ memory, snapshot: shows(null), ...fields });
    expect(blank()).toEqual(hold('no-experience', memory));
    expect(blank({ name: { isSure: true } })).toEqual(hold('no-experience', memory));
    expect(blank({ isLongWithout: true })).toEqual(take(memory));
    for (const fields of [{}, { name: { isSure: true } }, { isLongWithout: true }]) expect(blank(fields).memory).toBe(memory);
  });

  it('61 days away, then somebody with less in every skill under an unsure name: held', () => {
    const memory = Object.freeze(remembers(100 * M, { day: ago(61), skills: MAIN }));
    const lesser = shows(2 * M, { skills: { attack: M, magic: M } });
    // By itself sameSave has forgotten the account by then, and would take this one for it.
    expect(sameSave(memory, { ...lesser, hiscores: null }, null).own).toBe(true);
    const verdict = judged({ memory, snapshot: lesser });
    expect(verdict).toEqual(hold('experience', memory));
    expect(verdict.memory).toBe(memory);
    // Less in a single skill, by a single point, with more in all.
    expect(judged({ memory, snapshot: shows(150 * M, { skills: { attack: 60 * M - 1, magic: 90 * M } }) })).toEqual(hold('experience', memory));
    // Less in all says that some skill fell, also where the snapshot names none.
    expect(judged({ memory, snapshot: shows(100 * M - 1) })).toEqual(hold('experience', memory));
    // One that has all of it and a little more is the account, after however long.
    const grown = { attack: 60 * M, magic: 50 * M };
    expect(judged({ memory, snapshot: shows(110 * M, { skills: grown }) })).toEqual(take(remembers(110 * M, { skills: grown })));
  });

  // Once the list of worlds is 60 days old no world is listed, so this is the way back of everybody who was away for long.
  it('61 days away, then somebody with less in every skill under an unsure name: held in a world that is not listed too', () => {
    const memory = Object.freeze(remembers(100 * M, { day: ago(61), skills: MAIN }));
    const lesser = shows(2 * M, { skills: { attack: M, magic: M } });
    const unlisted = (fields) => judged({ world: 999, wasAsked: true, memory, snapshot: lesser, ...fields });
    // The hiscores gave no answer, or one from after the snapshot, which says nothing of a file that may be older than it. The
    // snapshot waits for them, so that is the usual order.
    const later = said(100 * M, { skills: MAIN, at: NOON + MINUTE });
    expect(sameSave(memory, { ...lesser, hiscores: later }, null).own).toBeNull();
    for (const hiscores of [null, later]) {
      const verdict = unlisted({ hiscores });
      expect(verdict).toEqual(hold('experience', memory));
      expect(verdict.memory).toBe(memory);
    }
    // Less in a single skill, by a single point, with more in all, and less in all without a skill named.
    expect(unlisted({ snapshot: shows(150 * M, { skills: { attack: 60 * M - 1, magic: 90 * M } }) })).toEqual(hold('experience', memory));
    expect(unlisted({ snapshot: shows(100 * M - 1) })).toEqual(hold('experience', memory));
    // An answer from before the snapshot does decide: it is another save.
    expect(unlisted({ hiscores: said(100 * M, { skills: MAIN }) }))
      .toEqual(refuse('experience', { ...memory, other: 2 * M, otherDay: TODAY }, true));
    // One that has all of it and a little more is the account, after however long. With much more the hiscores have to say so.
    const grown = { attack: 60 * M, magic: 50 * M };
    expect(unlisted({ snapshot: shows(110 * M, { skills: grown }) })).toEqual(take(remembers(110 * M, { skills: grown })));
    const far = shows(150 * M, { skills: { attack: 60 * M, magic: 90 * M } });
    expect(unlisted({ snapshot: far })).toEqual(hold('in-doubt', memory));
    expect(unlisted({ snapshot: far, hiscores: said(150 * M, { skills: far.skills }) }).use).toBe('take');
  });

  it('a sure name with less experience is a character that began anew', () => {
    const memory = remembers(8 * M, { day: ago(40), skills: { attack: 5 * M, magic: 3 * M } });
    const anew = shows(1_154, { skills: { attack: 0, magic: 0, hitpoints: 1_154 } });
    expect(judged({ name: { isSure: true }, world: 634, memory, snapshot: anew }))
      .toEqual(take(remembers(1_154, { skills: anew.skills, other: 8 * M, otherDay: ago(40) })));
  });

  it('a League above the account in every skill, with an answer of the hiscores', () => {
    const small = { attack: 3 * M, magic: 2 * M };
    const memory = remembers(5 * M, { skills: small });
    const league = shows(60 * M, { skills: { attack: 35 * M, magic: 25 * M } });
    const seen = { world: 999, wasAsked: true, memory, snapshot: league };
    expect(judged({ ...seen, hiscores: said(5 * M, { skills: small }) }))
      .toEqual(refuse('experience', { ...memory, other: 60 * M, otherDay: TODAY }, true));
    // Asked without an answer, nothing tells it from the account.
    expect(judged({ ...seen, hiscores: null })).toEqual(hold('in-doubt', memory));
  });

  // The account may have gained that much since, and a League has it too. sameSave() lets it in and calls it told.
  it('an answer of more than 20 minutes ago says nothing of what is far above it', () => {
    const small = { attack: 3 * M, magic: 2 * M };
    const memory = Object.freeze(remembers(5 * M, { skills: small }));
    const above = { attack: 35 * M, magic: 25 * M };
    const heard = (minutes, fields = {}) => said(5 * M, { skills: small, at: NOON - minutes * MINUTE, ...fields });
    const snapshot = shows(60 * M, { skills: above });
    expect(sameSave(memory, { ...snapshot, hiscores: heard(21) }, null)).toMatchObject({ own: true, isTold: true });
    for (const world of [302, 999]) {
      for (const isSure of [true, false]) {
        const seen = (fields) => judged({ name: { isSure }, world, memory, snapshot, hiscores: heard(21), ...fields });
        expect(seen()).toEqual(hold('experience', memory));
        expect(seen({ memory: null })).toEqual(hold('first-sight', null));
        // More than 20M above both what they said and what is remembered. With less than that a world that is not listed still
        // asks for a proof, which half as much again is not.
        const use = world === 302 ? 'take' : 'hold';
        expect(seen({ memory: remembers(40 * M, { skills: { attack: 20 * M, magic: 20 * M } }) }).use).toBe(use);
        expect(seen({ memory: null, hiscores: heard(21, { xp: 40 * M }) }).use).toBe(use);
        expect(seen({ memory: null, hiscores: heard(21, { xp: 40 * M - 1 }) }).use).toBe('hold');
        expect(seen({ memory: remembers(50 * M, { skills: { attack: 30 * M, magic: 20 * M } }) }).use).toBe('take');
      }
    }
    // After 20 minutes to the millisecond they still speak.
    expect(judged({ world: 999, memory, snapshot, hiscores: heard(20) })).toMatchObject({ use: 'refuse', isTold: true });
    // With less in one skill it is held as well, and not taken as the character they rank.
    const mixed = shows(60 * M, { skills: { attack: 2 * M, magic: 58 * M } });
    const theirs = heard(21, { xp: 3 * M, skills: { attack: 2 * M, magic: M } });
    expect(judged({ name: { isSure: true }, memory, snapshot: mixed, hiscores: theirs })).toEqual(hold('experience', memory));
    // In a Hardcore world they are not heard at all.
    expect(judged({ name: { isSure: true }, world: 634, memory, snapshot, hiscores: heard(21) }).use).toBe('take');
  });

  it('nothing learned gives the same memory', () => {
    const memory = Object.freeze(remembers(100 * M, { skills: Object.freeze({ ...MAIN }) }));
    const same = () => shows(100 * M, { skills: { ...MAIN } });
    const unlisted = { world: 999, wasAsked: true };
    // The takes of lines 5, 9 and 17, the last by the memory and by the hiscores.
    expect(judged({ name: { isSure: true }, world: 634, memory, snapshot: same() }).memory).toBe(memory);
    expect(judged({ name: { isSure: true }, memory, snapshot: same() }).memory).toBe(memory);
    expect(judged({ memory, snapshot: same() }).memory).toBe(memory);
    expect(judged({ ...unlisted, memory, snapshot: same() }).memory).toBe(memory);
    expect(judged({ ...unlisted, memory, snapshot: same(), hiscores: said(100 * M, { skills: MAIN }) }).memory).toBe(memory);
    // The other save seen once more as it was, by lines 3 and 17.
    const beside = Object.freeze(remembers(100 * M, { other: 3 * M, otherDay: TODAY }));
    expect(judged({ world: 345, memory: beside, snapshot: shows(3 * M) }).memory).toBe(beside);
    expect(judged({ ...unlisted, memory: beside, snapshot: shows(3 * M) }).memory).toBe(beside);
    // A single point is something learned.
    expect(judged({ memory, snapshot: shows(100 * M + 1, { skills: MAIN }) }).memory).not.toBe(memory);
  });
});

describe('whoseIs, on what it is given', () => {
  // A kind the list may learn one day proves nothing here: it is asked about like a world that is not on the list.
  it('takes a kind of world it does not know for one that is not listed', () => {
    for (const listed of ['league', undefined, true]) {
      expect(judged({ name: { isSure: true }, listed, wasAsked: false })).toEqual(hold('not-asked', null));
    }
  });

  it('judges a snapshot that follows on none where nothing is said of the one before', () => {
    const given = {
      name: { ids: ['111'], isSure: false, isOld: false, hasRival: false },
      listed: null,
      isRefused: false,
      snapshot: shows(100 * M + 50_000),
      memory: remembers(100 * M),
      hiscores: null,
      wasAsked: true,
      isLongWithout: false,
    };
    const taken = take(remembers(100 * M + 50_000));
    expect(whoseIs(given)).toEqual(taken);
    expect(whoseIs({ ...given, listed: 'ordinary' })).toEqual(taken);
    // Another save was last seen between what is remembered and this snapshot, so this may be that save going on. A snapshot
    // before it that was the account's own would say otherwise. Where none is named, there was none.
    const beside = remembers(100 * M, { other: 100 * M + 20_000, otherDay: TODAY });
    expect(whoseIs({ ...given, memory: beside })).toEqual(refuse('experience', { ...beside, other: 100 * M + 50_000 }));
    expect(whoseIs({ ...given, memory: beside, listed: 'ordinary' })).toEqual(hold('experience', beside));
    expect(whoseIs({ ...given, memory: beside, before: true })).toEqual(take({ ...beside, xp: 100 * M + 50_000 }));
    // A word that is neither true nor false says nothing of the snapshot before.
    for (const before of [undefined, 'take', 0]) expect(whoseIs({ ...given, before })).toEqual(taken);
  });

  // The exporter gives null for experience it did not find. Anything else that is no number must not become what is remembered:
  // every snapshot after it would be held against a memory without a total.
  it('takes experience that is no number for none, and never remembers it', () => {
    const memory = Object.freeze(remembers(100 * M));
    for (const blank of [{ at: NOON, day: TODAY, skills: null }, shows(undefined), shows(NaN)]) {
      const judges = (fields) => judged({ snapshot: blank, ...fields });
      // Lines 5 and 8 take it and learn nothing.
      const sure = judges({ name: { isSure: true }, world: 634, memory });
      expect(sure).toEqual(take(memory));
      expect(sure.memory).toBe(memory);
      expect(judges({ isLongWithout: true })).toEqual(take(null));
      // Lines 7 and 15 wait for the next one, and line 3 keeps nothing of it.
      expect(judges({ memory })).toEqual(hold('no-experience', memory));
      expect(judges({ world: 999, wasAsked: true })).toEqual(hold('no-experience', null));
      const other = judges({ world: 345, memory });
      expect(other).toEqual(refuse('other-mode', memory));
      expect(other.memory).toBe(memory);
    }
  });

  it('takes skills that are left out for skills that are not named', () => {
    const bare = { at: NOON, day: TODAY, xp: 101 * M };
    const memory = remembers(100 * M, { skills: MAIN });
    // By lines 5, 9 and 17, with skills remembered to hold it against, and by line 12 at first sight.
    expect(judged({ name: { isSure: true }, world: 634, memory, snapshot: bare })).toEqual(take(remembers(101 * M)));
    expect(judged({ memory, snapshot: bare })).toEqual(take(remembers(101 * M)));
    const near = { ...bare, xp: 100 * M + 50_000 };
    expect(judged({ world: 999, wasAsked: true, memory, snapshot: near })).toEqual(take(remembers(near.xp)));
    expect(judged({ snapshot: bare })).toEqual(take(remembers(101 * M)));
  });

  it('changes nothing of what it is given', () => {
    const frozen = (value) => {
      if (value !== null && typeof value === 'object') Object.values(value).forEach(frozen);
      return Object.freeze(value);
    };
    const memory = remembers(100 * M, { skills: { ...MAIN } });
    const worlds = [302, 634, 345, 999];
    const snapshots = [shows(null), shows(3 * M), shows(101 * M, { skills: { attack: 61 * M, magic: 40 * M } })];
    for (const world of worlds) {
      for (const snapshot of snapshots) {
        for (const isSure of [true, false]) {
          const given = frozen({
            name: { ids: ['111'], isSure, isOld: false, hasRival: false },
            listed: WORLD[world],
            isRefused: false,
            snapshot,
            memory,
            hiscores: said(100 * M, { skills: { ...MAIN } }),
            wasAsked: true,
            before: null,
            isLongWithout: false,
          });
          expect(() => whoseIs(given)).not.toThrow();
        }
      }
    }
  });
});

// Another save under the same number and name that has passed the account in every skill, as a League has within days of an
// account of little experience. Nothing in the snapshot itself says so.
describe('whoseIs, where it may be another save that has all the account has', () => {
  const LOW = { attack: 1_000_000, magic: 500_000, cooking: 500_000 };
  const LEAGUE = { attack: 5 * M, magic: 2 * M, cooking: M };
  const sum = (skills) => Object.values(skills).reduce((total, xp) => total + xp, 0);
  const knows = (fields = {}) => Object.freeze(remembers(sum(LOW), { skills: LOW, ...fields }));
  const showing = (skills, fields = {}) => shows(sum(skills), { skills, ...fields });
  const heard = (skills) => said(sum(skills), { skills });
  // LOW with that much more in one skill.
  const above = (by) => ({ ...LOW, attack: LOW.attack + by });

  // An ordinary world, a name that is sure, and no sign of another save.
  const noSign = (fields = {}) => judged({ name: { isSure: true }, playsOther: false, memory: knows(), ...fields });
  // Each of these is a sign that it may be another save.
  const SIGNS = [
    ['a world that is on no list', { world: 999 }],
    ['a profile of another mode in the settings', { playsOther: true }],
    ['another save that was seen lately', { memory: knows({ other: 3 * M, otherDay: ago(59) }) }],
    ['one before it that was another save', { before: false }],
  ];

  describe.each(SIGNS)('with %s', (_sign, fields) => {
    const signed = (more = {}) => noSign({ ...fields, ...more });
    const { memory = knows() } = fields;

    it.each([['no answer of the hiscores', null], ['the account on the hiscores', heard(LOW)]])('holds it with %s, and learns nothing', (_label, hiscores) => {
      const answer = signed({ snapshot: showing(LEAGUE), memory, hiscores });
      expect(answer).toMatchObject({ use: 'hold', isTold: false });
      expect(answer.memory).toBe(memory);
    });

    it('takes the account itself, by what the hiscores say it has', () => {
      const own = showing(above(9 * M));
      expect(signed({ snapshot: own, memory, hiscores: heard(above(9 * M)) }).use).toBe('take');
    });
  });

  it('takes it where there is no sign of another save', () => {
    expect(noSign({ snapshot: showing(LEAGUE) }).use).toBe('take');
    // One that was seen so long ago is over.
    expect(noSign({ snapshot: showing(LEAGUE), memory: knows({ other: 3 * M, otherDay: ago(60) }) }).use).toBe('take');
  });

  it('says that it cannot be told, and not that it is another save', () => {
    const memory = knows();
    expect(noSign({ playsOther: true, snapshot: showing(LEAGUE), memory, hiscores: heard(LOW) })).toEqual(hold('in-doubt', memory));
    expect(noSign({ playsOther: true, snapshot: showing(LEAGUE), memory: null, hiscores: heard(LOW) })).toEqual(hold('first-sight', null));
  });

  it('takes a fifth more than is known, and no more', () => {
    const fifth = sum(LOW) / 5;
    const signed = (by, more) => noSign({ playsOther: true, snapshot: showing(above(by)), ...more }).use;
    expect([signed(fifth), signed(fifth + 1)]).toEqual(['take', 'hold']);
    // The same above the hiscores, where nothing is remembered.
    const first = { memory: null, hiscores: heard(LOW) };
    expect([signed(fifth, first), signed(fifth + 1, first)]).toEqual(['take', 'hold']);
  });

  // What was taken since nothing spoke against it is remembered, and is no proof that the next one is the account.
  it('is not proved by what is remembered of a guess, but by what was known before it', () => {
    const guess = knows({ xp: sum(LEAGUE), skills: LEAGUE });
    const next = { ...LEAGUE, attack: LEAGUE.attack + 1000 };
    const after = (certain) => noSign({ playsOther: true, memory: guess, certain, snapshot: showing(next) });
    for (const certain of [null, knows()]) expect(after(certain)).toEqual(hold('in-doubt', guess));
    expect(after(guess).use).toBe('take');
  });

  // The experience of a League comes past that of the account at some moment. first: what the sitting began with.
  describe('in a sitting that began with less than the account has', () => {
    const near = above(100_000);
    const first = (skills) => ({ xp: sum(skills), skills });

    it('is not taken near what is remembered', () => {
      const began = (skills) => noSign({ playsOther: true, snapshot: showing(near), first: first(skills) }).use;
      expect(began(LOW)).toBe('take');
      expect(began({ ...LOW, attack: LOW.attack - 1 })).toBe('hold');
      // With as much in all, and less in one skill.
      expect(began({ ...LOW, attack: LOW.attack + 500, magic: LOW.magic - 1 })).toBe('hold');
    });

    it('is not taken near what the hiscores have', () => {
      const began = (skills, at) => noSign({
        world: 999, memory: null, hiscores: { ...heard(LOW), at: NOON + at }, snapshot: showing(near), first: first(skills),
      }).use;
      expect(began(LOW, -MINUTE)).toBe('take');
      expect(began({ ...LOW, attack: LOW.attack - 1 }, -MINUTE)).toBe('hold');
      // An answer from after the snapshot can have a little that was gained since.
      expect(began({ ...LOW, attack: LOW.attack - 100_000 }, MINUTE)).toBe('take');
      expect(began({ ...LOW, attack: LOW.attack - 100_001 }, MINUTE)).toBe('hold');
    });
  });

  // Experience never falls. The account was played elsewhere since it was seen, and the League lies near what is remembered.
  describe('with clearly less than the hiscores had before it', () => {
    const played = { ...LOW, attack: LOW.attack + 900_000 };
    const near = (fields = {}) => noSign({ memory: knows(), hiscores: { ...heard(played), at: NOON - MINUTE }, snapshot: showing(above(10_000)), ...fields });

    it('is not taken, however near it lies to what is remembered', () => {
      expect(near()).toEqual(hold('in-doubt', knows()));
      expect(near({ hiscores: { ...heard(played), skills: null, at: NOON - MINUTE } })).toEqual(hold('in-doubt', knows()));
      // One more file of a sitting that nobody could tell anything of is no better.
      expect(near({ before: null }).use).toBe('hold');
    });

    it('is taken where it lacks only a little, or is from before their answer', () => {
      expect(near({ hiscores: { ...heard(above(110_000)), at: NOON - MINUTE } }).use).toBe('take');
      expect(near({ hiscores: { ...heard(above(110_001)), at: NOON - MINUTE } }).use).toBe('hold');
      expect(near({ hiscores: { ...heard(played), at: NOON + MINUTE } }).use).toBe('take');
    });

    // They may speak of somebody else who has the name now.
    it('is taken where it goes on from the account, or the player says so', () => {
      expect(near({ before: true }).use).toBe('take');
      expect(near({ isVouched: true }).use).toBe('take');
    });
  });

  // The hiscores have less than is remembered. They can be right, and what lies far above them is still not proved by that.
  it('takes one with less than is remembered only near what the hiscores have', () => {
    const memory = remembers(100 * M, { skills: MAIN });
    const less = (by) => noSign({ memory, hiscores: heard(LOW), snapshot: showing(above(by)) });
    expect(less(400_000)).toMatchObject({ use: 'take', isTold: true });
    expect(less(400_001)).toEqual(hold('in-doubt', memory));
  });

  it('takes no more than the hiscores can lack, however much is known', () => {
    const memory = remembers(200 * M, { skills: { attack: 200 * M } });
    const signed = (xp) => noSign({ playsOther: true, memory, snapshot: shows(xp, { skills: { attack: xp } }) }).use;
    expect([signed(220 * M), signed(220 * M + 1)]).toEqual(['take', 'hold']);
  });

  it('goes by the total alone only where little was gained', () => {
    const memory = remembers(100 * M);
    const signed = (xp) => noSign({ playsOther: true, memory, snapshot: shows(xp) }).use;
    expect([signed(100 * M + 100_000), signed(100 * M + 100_001)]).toEqual(['take', 'hold']);
    expect(noSign({ memory, snapshot: shows(110 * M) }).use).toBe('take');
    // Beside an account of little experience a hundredth of it.
    const small = (xp) => noSign({ playsOther: true, memory: remembers(200_000), snapshot: shows(xp) }).use;
    expect([small(202_000), small(202_001)]).toEqual(['take', 'hold']);
  });

  it('takes nothing for the first time without the hiscores, but where there is no sign of another save', () => {
    for (const [sign, fields] of SIGNS.filter(([, { memory }]) => memory === undefined)) {
      expect(noSign({ ...fields, memory: null, snapshot: showing(LOW) }), sign).toEqual(hold('first-sight', null));
    }
    expect(noSign({ memory: null, snapshot: showing(LOW) }).use).toBe('take');
  });

  it('holds what lies far above the account until the hiscores answer, with no sign too', () => {
    const memory = knows();
    expect(noSign({ memory, snapshot: showing(above(20 * M)) }).use).toBe('take');
    expect(noSign({ memory, snapshot: showing(above(20 * M + 1)) })).toEqual(hold('in-doubt', memory));
    // They answered, and it has all they have and no more than they can lack.
    expect(noSign({ memory, snapshot: showing(above(23 * M)), hiscores: heard(above(10 * M)) }).use).toBe('take');
  });

  // Experience never falls. An answer from after the snapshot can have what was gained since, and one from before it cannot.
  it('lets it lack a little of what the hiscores have only where they answered after the snapshot', () => {
    const memory = knows();
    const lacking = (at) => noSign({
      world: 999, memory, snapshot: showing(above(9 * M - 50_000)), hiscores: { ...heard(above(9 * M)), at: NOON + at },
    });
    expect(lacking(MINUTE).use).toBe('take');
    for (const at of [0, -MINUTE]) expect(lacking(at)).toEqual(hold('in-doubt', memory));
  });

  // As much in all as the hiscores had a minute later, and it is not the same: they have more in one skill and less in another.
  it('is not near the account with much less in a skill, whatever it has in all', () => {
    const memory = knows();
    const after = (by) => ({ ...heard({ ...above(9 * M - by), magic: LOW.magic + by }), at: NOON + MINUTE });
    const seen = (by) => noSign({ world: 999, memory, snapshot: showing(above(9 * M)), hiscores: after(by) });
    expect(seen(100_000).use).toBe('take');
    expect(seen(100_001)).toEqual(hold('in-doubt', memory));
  });

  it('goes on with a sitting that is the account\'s own', () => {
    expect(noSign({ playsOther: true, before: true, snapshot: showing(LEAGUE) }).use).toBe('take');
  });

  it('never waits long enough for experience', () => {
    const memory = knows();
    const none = { snapshot: shows(null), isLongWithout: true, memory };
    expect(noSign(none).use).toBe('take');
    expect(noSign({ ...none, playsOther: true })).toEqual(hold('no-experience', memory));
    expect(noSign({ ...none, playsOther: true, isVouched: true }).use).toBe('take');
  });

  it('asks for none of it in a Hardcore world, where no other mode is played', () => {
    expect(noSign({ playsOther: true, world: 634, snapshot: showing(LEAGUE) }).use).toBe('take');
  });
});
