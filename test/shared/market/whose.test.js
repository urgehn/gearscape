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

// One number is meant and not for sure, in world 302, with 100M that nothing is remembered of, and the hiscores were not asked:
// unless a test says otherwise.
function judged({ name = {}, world = 302, ...fields } = {}) {
  return whoseIs({
    name: { ids: ['111'], isSure: false, isOld: false, hasRival: false, ...name },
    listed: WORLD[world],
    isRefused: false,
    snapshot: shows(100 * M),
    memory: null,
    hiscores: null,
    wasAsked: false,
    before: null,
    isLongWithout: false,
    ...fields,
  });
}

const take = (memory, isTold = false) => ({ use: 'take', why: null, isTold, memory });
const hold = (why, memory) => ({ use: 'hold', why, isTold: false, memory });
const refuse = (why, memory, isTold = false) => ({ use: 'refuse', why, isTold, memory });

// A snapshot in a world that is not listed, which the hiscores call the account's own: lines 12 and 13 take it where no line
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
    // Line 8 would take it at first sight, line 11 would wait for its experience, and line 12 would go by the hiscores.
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
    // Line 5 would take the first of these, and line 8 the second.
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

  it('5: a sure name on a listed world is taken, whatever the experience', () => {
    const memory = Object.freeze(remembers(100 * M, { skills: MAIN }));
    const sure = (fields) => judged({ name: { isSure: true }, memory, ...fields });
    expect(sure({ snapshot: shows(101 * M) })).toEqual(take(remembers(101 * M)));
    expect(sure({ world: 634, snapshot: shows(101 * M) })).toEqual(take(remembers(101 * M)));
    // Somebody else may be meant, it follows on a snapshot that was held, and the hiscores have far more: all the same.
    const against = { before: false, hiscores: said(150 * M), wasAsked: true };
    expect(judged({ name: { isSure: true, hasRival: true }, memory, ...against })).toEqual(take(remembers(100 * M)));
    // One without experience is taken too, and has nothing to learn from.
    const blank = sure({ snapshot: shows(null) });
    expect(blank).toEqual(take(memory));
    expect(blank.memory).toBe(memory);
    // At first sight.
    expect(sure({ memory: null, snapshot: shows(100 * M, { skills: MAIN }) })).toEqual(take(remembers(100 * M, { skills: MAIN })));
  });

  it('5: neither a sure name alone nor a listed world alone is enough for it', () => {
    const memory = Object.freeze(remembers(100 * M));
    expect(judged({ name: { isSure: true }, world: 999, memory })).toEqual(hold('not-asked', memory));
    expect(judged({ world: 302, snapshot: shows(3 * M), memory })).toEqual(hold('experience', memory));
  });

  it('5: less than was remembered makes that the other save', () => {
    const sure = (memory, snapshot) => judged({ name: { isSure: true }, memory, snapshot }).memory;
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
    const sure = (memory, snapshot) => judged({ name: { isSure: true }, memory, snapshot }).memory;
    // Remembered: 92M, drawn from a League that was seen again yesterday, at 150M. The main has more in all and less in a skill.
    const drawn = remembers(92 * M, { day: ago(3), skills: { attack: 90 * M, magic: 2 * M }, other: 150 * M, otherDay: ago(1) });
    const own = sure(drawn, shows(100 * M, { skills: MAIN }));
    expect(own).toEqual(remembers(100 * M, { skills: MAIN, other: 150 * M, otherDay: ago(1) }));
    // So the League is still told from the account when it comes back, a little higher and without naming its skills.
    const back = { world: 999, wasAsked: true, snapshot: shows(151 * M) };
    expect(judged({ ...back, memory: own })).toEqual(refuse('experience', { ...own, other: 151 * M, otherDay: TODAY }));
    // With the total that was remembered in its place it would be taken: that one lies below the account.
    expect(judged({ ...back, memory: { ...own, other: 92 * M, otherDay: ago(3) } }).use).toBe('take');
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
    expect(blank({ world: 999 })).toEqual(hold('no-experience', memory));
    // Not where nothing is remembered, and not once it was long enough.
    expect(blank({ memory: null }).use).toBe('take');
    expect(blank({ isLongWithout: true }).use).toBe('take');
  });

  it('8: a listed world with nothing to hold it against is taken', () => {
    // Nothing remembered: it is the first save seen, and remembered from here on.
    expect(judged({ snapshot: shows(100 * M, { skills: MAIN }) })).toEqual(take(remembers(100 * M, { skills: MAIN })));
    expect(judged({ world: 634 })).toEqual(take(remembers(100 * M)));
    // No experience, for long: nothing is learned.
    const memory = Object.freeze(remembers(100 * M));
    const blank = judged({ snapshot: shows(null), memory, isLongWithout: true });
    expect(blank).toEqual(take(memory));
    expect(blank.memory).toBe(memory);
    // Neither.
    expect(judged({ snapshot: shows(null) })).toEqual(take(null));
  });

  it('9: a listed world goes by what is remembered, and never by the hiscores', () => {
    const memory = Object.freeze(remembers(100 * M));
    const listed = (xp, fields) => judged({ memory, snapshot: shows(xp), ...fields });
    expect(listed(101 * M)).toEqual(take(remembers(101 * M)));
    expect(listed(101 * M, { world: 634 })).toEqual(take(remembers(101 * M)));
    // A single point less: held, and not noted as the other save, since it may be the account all the same.
    const less = listed(100 * M - 1);
    expect(less).toEqual(hold('experience', memory));
    expect(less.memory).toBe(memory);
    // It follows on a snapshot that was not the account's.
    expect(listed(101 * M, { before: false })).toEqual(hold('experience', memory));
    // The hiscores would refuse the first of these and take the second.
    const asked = { wasAsked: true };
    expect(listed(101 * M, { ...asked, hiscores: said(150 * M) })).toEqual(take(remembers(101 * M)));
    const lower = shows(99 * M, { skills: { attack: 60 * M, magic: 39 * M } });
    const theirs = said(99 * M, { skills: lower.skills });
    expect(sameSave(memory, { ...lower, hiscores: theirs }, null)).toMatchObject({ own: true, isTold: true });
    expect(judged({ memory, snapshot: lower, hiscores: theirs, ...asked })).toEqual(hold('experience', memory));
  });

  it('9: what follows on a snapshot that was not the account\'s own is held, however long ago the account was seen', () => {
    const memory = Object.freeze(remembers(100 * M, { day: ago(61), skills: MAIN }));
    const grown = shows(150 * M, { skills: { attack: 60 * M, magic: 90 * M } });
    // By itself sameSave() has forgotten the account by then, and does not ask what came before.
    expect(sameSave(memory, { ...grown, hiscores: null }, false).own).toBe(true);
    const after = judged({ memory, snapshot: grown, before: false });
    expect(after).toEqual(hold('experience', memory));
    expect(after.memory).toBe(memory);
    expect(judged({ world: 634, memory, snapshot: grown, before: false })).toEqual(hold('experience', memory));
    // It has all that is remembered: where it follows on none, or on one that was taken, it is the account.
    const own = take(remembers(150 * M, { skills: grown.skills }));
    for (const before of [null, true]) expect(judged({ memory, snapshot: grown, before })).toEqual(own);
  });

  it('10: a world that is not listed waits until the hiscores were asked', () => {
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

  it('11: a world that is not listed and shows no experience is held', () => {
    const blank = (fields) => judged({ world: 999, wasAsked: true, snapshot: shows(null), ...fields });
    // A listed world would take both of these.
    expect(blank()).toEqual(hold('no-experience', null));
    const memory = Object.freeze(remembers(100 * M));
    const long = blank({ memory, isLongWithout: true, hiscores: said(100 * M) });
    expect(long).toEqual(hold('no-experience', memory));
    expect(long.memory).toBe(memory);
  });

  it('12: a world that is not listed is taken at first sight only where the hiscores say it is its own', () => {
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

  it('13: a world that is not listed goes by the hiscores, and tells who decided', () => {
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
    expect(unlisted({ snapshot: shows(101 * M) })).toEqual(take(remembers(101 * M)));
    expect(unlisted({ snapshot: shows(99 * M) })).toEqual(refuse('experience', beside(99 * M)));
    expect(unlisted({ snapshot: shows(101 * M), before: false })).toEqual(refuse('experience', beside(101 * M)));
  });

  it('13: less than is remembered is the account\'s own only where the hiscores say so', () => {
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

  it('13: what follows on a snapshot that was not the account\'s own is taken only where the hiscores say so', () => {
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
    // Where it follows on none it is the account.
    expect(after({ before: null })).toEqual(take(own));
  });
});

describe('whoseIs, in the courses the rules were made for', () => {
  it('the hiscores never refuse on a listed world', () => {
    const snapshot = shows(100 * M);
    const hiscores = said(150 * M);
    // By themselves they would.
    expect(sameSave(null, { ...snapshot, hiscores }, null)).toMatchObject({ own: false, isTold: true });
    expect(judged({ world: 302, snapshot, hiscores, wasAsked: true })).toEqual(take(remembers(100 * M)));
    const memory = remembers(100 * M, { day: ago(1) });
    expect(judged({ world: 302, snapshot, hiscores, wasAsked: true, memory })).toEqual(take(remembers(100 * M)));
  });

  it('cannot tell lets the memory decide, and without one it is held', () => {
    const snapshot = shows(100 * M);
    // 50,000 above, answered before the snapshot: it may be the account, read as it logged out.
    const hiscores = said(100 * M + 50_000);
    const unlisted = (memory) => judged({ world: 999, wasAsked: true, snapshot, hiscores, memory });
    expect(sameSave(remembers(99 * M), { ...snapshot, hiscores }, null).own).toBeNull();
    expect(unlisted(remembers(99 * M))).toEqual(take(remembers(100 * M)));
    const above = remembers(100 * M + 20_000);
    expect(unlisted(above)).toEqual(refuse('experience', { ...above, other: 100 * M, otherDay: TODAY }));
    expect(unlisted(null)).toEqual(hold('first-sight', null));
  });

  it('a main played on mobile since the last file is taken', () => {
    const memory = remembers(100 * M, { day: ago(3) });
    // The hiscores heard of the mobile session, and the file is of before it.
    const hiscores = said(103 * M, { at: NOON + MINUTE });
    for (const world of [302, 999]) {
      expect(judged({ world, wasAsked: true, memory, snapshot: shows(101 * M), hiscores })).toEqual(take(remembers(101 * M)));
    }
  });

  it('a player who shows no experience is synced as before', () => {
    expect(judged({ world: 302, snapshot: shows(null) })).toEqual(take(null));
  });

  it('the first moment after a login shows no experience: it waits for the next', () => {
    const memory = Object.freeze(remembers(100 * M));
    const blank = (fields) => judged({ memory, snapshot: shows(null), ...fields });
    expect(blank()).toEqual(hold('no-experience', memory));
    expect(blank({ name: { isSure: true } })).toEqual(take(memory));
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
    // One that has all of it is the account, after however long.
    const grown = { attack: 60 * M, magic: 90 * M };
    expect(judged({ memory, snapshot: shows(150 * M, { skills: grown }) })).toEqual(take(remembers(150 * M, { skills: grown })));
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
    // One that has all of it is the account, after however long.
    const grown = { attack: 60 * M, magic: 90 * M };
    expect(unlisted({ snapshot: shows(150 * M, { skills: grown }) })).toEqual(take(remembers(150 * M, { skills: grown })));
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
    // Asked without an answer, nothing tells it from the account, and it gets in: known, and not solved.
    expect(judged({ ...seen, hiscores: null })).toMatchObject({ use: 'take', isTold: false });
    // So it does where their answer is more than 20 minutes old, however far above it is: the account may have gained that
    // since. Then they are named as the ones who decided.
    const stale = said(5 * M, { skills: small, at: NOON - 21 * MINUTE });
    expect(judged({ ...seen, hiscores: stale })).toMatchObject({ use: 'take', isTold: true });
    expect(judged({ ...seen, memory: null, hiscores: stale })).toMatchObject({ use: 'take', isTold: true });
  });

  it('nothing learned gives the same memory', () => {
    const memory = Object.freeze(remembers(100 * M, { skills: Object.freeze({ ...MAIN }) }));
    const same = () => shows(100 * M, { skills: { ...MAIN } });
    const unlisted = { world: 999, wasAsked: true };
    // The takes of lines 5, 9 and 13, the last by the memory and by the hiscores.
    expect(judged({ name: { isSure: true }, memory, snapshot: same() }).memory).toBe(memory);
    expect(judged({ memory, snapshot: same() }).memory).toBe(memory);
    expect(judged({ ...unlisted, memory, snapshot: same() }).memory).toBe(memory);
    expect(judged({ ...unlisted, memory, snapshot: same(), hiscores: said(100 * M, { skills: MAIN }) }).memory).toBe(memory);
    // The other save seen once more as it was, by lines 3 and 13.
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
      expect(judged({ name: { isSure: true }, listed })).toEqual(hold('not-asked', null));
    }
  });

  it('judges a snapshot that follows on none where nothing is said of the one before', () => {
    const given = {
      name: { ids: ['111'], isSure: false, isOld: false, hasRival: false },
      listed: null,
      isRefused: false,
      snapshot: shows(101 * M),
      memory: remembers(100 * M),
      hiscores: null,
      wasAsked: true,
      isLongWithout: false,
    };
    expect(whoseIs(given)).toEqual(take(remembers(101 * M)));
    expect(whoseIs({ ...given, listed: 'ordinary' })).toEqual(take(remembers(101 * M)));
    // Another save was last seen between what is remembered and this snapshot, so this may be that save going on. A snapshot
    // before it that was the account's own would say otherwise. Where none is named, there was none.
    const beside = remembers(100 * M, { other: 100 * M + 500_000, otherDay: TODAY });
    expect(whoseIs({ ...given, memory: beside })).toEqual(refuse('experience', { ...beside, other: 101 * M }));
    expect(whoseIs({ ...given, memory: beside, listed: 'ordinary' })).toEqual(hold('experience', beside));
    expect(whoseIs({ ...given, memory: beside, before: true })).toEqual(take({ ...beside, xp: 101 * M }));
    // A word that is neither true nor false says nothing of the snapshot before.
    for (const before of [undefined, 'take', 0]) expect(whoseIs({ ...given, before })).toEqual(take(remembers(101 * M)));
  });

  // The exporter gives null for experience it did not find. Anything else that is no number must not become what is remembered:
  // every snapshot after it would be held against a memory without a total.
  it('takes experience that is no number for none, and never remembers it', () => {
    const memory = Object.freeze(remembers(100 * M));
    for (const blank of [{ at: NOON, day: TODAY, skills: null }, shows(undefined), shows(NaN)]) {
      const judges = (fields) => judged({ snapshot: blank, ...fields });
      // Lines 5 and 8 take it and learn nothing.
      const sure = judges({ name: { isSure: true }, memory });
      expect(sure).toEqual(take(memory));
      expect(sure.memory).toBe(memory);
      expect(judges()).toEqual(take(null));
      // Lines 7 and 11 wait for the next one, and line 3 keeps nothing of it.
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
    // By lines 5, 9 and 13, with skills remembered to hold it against, and by line 8 at first sight.
    expect(judged({ name: { isSure: true }, memory, snapshot: bare })).toEqual(take(remembers(101 * M)));
    expect(judged({ memory, snapshot: bare })).toEqual(take(remembers(101 * M)));
    expect(judged({ world: 999, wasAsked: true, memory, snapshot: bare })).toEqual(take(remembers(101 * M)));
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
