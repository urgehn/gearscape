// What a page is told of where a character plays. The files are made as the app makes them, by sights and by answers. Every
// character here is made up.
import { describe, expect, it } from 'vitest';
import { marketQuestion, playsOn } from '../../../src/renderer/components/market/question.js';
import { toString } from '../../../src/renderer/html.js';
import { emptyMarket, noteClockOff } from '../../../src/shared/market/file.js';
import { answer, settle, undo } from '../../../src/shared/market/settle.js';
import { marketView } from '../../../src/shared/market/view.js';
import { noPricesOf } from '../../renderer/views/portfolioSamples.js';

const SECOND = 1000;
const MIN = 60 * SECOND;
const HOUR = 60 * MIN;
const T = Date.UTC(2026, 11, 27, 12);
const NAME = 'Test Main';

let made = 0;
const newId = () => `n${(made += 1)}`;

// The file after these steps: a sight is [at, the market it proves], an answer [at, market, when].
const after = (...steps) => steps.reduce((file, [at, market, when]) => (when === undefined
  ? settle(file, { at, sign: market, isNewCharacter: false, wasThere: false }, { newId }).file
  : answer(file, { market, when }, { now: at, newId }).file), emptyMarket());

const EMPTY = after();
const MAIN = after([T, 'main']);
const HARDCORE = after([T, 'hardcore']);
const UNSURE = after([T, 'unsure', 'since']);
const MOVED = after([T, 'hardcore'], [T + HOUR, 'main']);
const SAID_MAIN = after([T, 'main', 'since'], [T + HOUR, 'hardcore']);
const SAID_HARDCORE = after([T, 'hardcore', 'since'], [T + HOUR, 'main']);
// It was on Hardcore Worlds, and its player chose the main game when asked.
const NOW_MAIN = after([T, 'hardcore'], [T + HOUR, 'main'], [T + 2 * HOUR, 'main', 'since']);
const LOST = { ...EMPTY, lostAt: T };
const LOST_MAIN = { ...MAIN, lostAt: T };

// A character that is being played, seen in a world, whose settings were looked for: it can be told any moment.
const PLAYING = Object.freeze({
  name: NAME, isPlaying: true, showsPlace: true, withoutProofMs: 0, settingsLooked: true, listed: null, isFirstSight: false, isClockWrong: false,
});
const view = (file, given = {}) => marketView(file, { ...PLAYING, ...given });
const askOf = (file, given) => view(file, given).ask;

describe('whether the player is asked where a character plays', () => {
  it('asks nothing of one whose market is known, whatever else is not', () => {
    const given = { isPlaying: false, showsPlace: false, withoutProofMs: HOUR, settingsLooked: false };
    for (const file of [MAIN, HARDCORE, NOW_MAIN]) expect(askOf(file, given)).toBeNull();
    expect(view(MAIN, given)).toMatchObject({ market: 'main', ask: null, doubt: null, canSay: [] });
  });

  it.each([['moved', MOVED], ['said-main', SAID_MAIN], ['said-hardcore', SAID_HARDCORE]])('asks at once in the doubt %s', (doubt, file) => {
    expect(view(file, { settingsLooked: false })).toMatchObject({ market: 'unknown', basis: null, ask: 'now', doubt });
  });

  // Such a file is a damaged one. No sight settles that period, so waiting for one would never end.
  it('asks at once about a period without a market, also where the doubt is not known any more', () => {
    expect(view({ ...MOVED, events: [] })).toMatchObject({ ask: 'now', doubt: null });
  });

  it('waits while nobody has looked for the settings of RuneLite', () => {
    expect(askOf(EMPTY, { settingsLooked: false })).toBe('waiting');
    expect(askOf(EMPTY, { settingsLooked: false, isPlaying: false, showsPlace: false, withoutProofMs: HOUR })).toBe('waiting');
  });

  it('asks where nobody is playing', () => {
    expect(askOf(EMPTY, { isPlaying: false })).toBe('now');
  });

  it('asks where the file of RuneLite names no world or no place', () => {
    expect(askOf(EMPTY, { showsPlace: false })).toBe('now');
  });

  it('asks about an account that is known by its name alone, once its settings were looked for and not found', () => {
    const byName = { isPlaying: false, showsPlace: false };
    expect(askOf(EMPTY, { ...byName, settingsLooked: false })).toBe('waiting');
    expect(askOf(EMPTY, { ...byName, settingsLooked: true })).toBe('now');
  });

  it('waits for ten minutes of play without a proof, and then asks', () => {
    expect(askOf(EMPTY)).toBe('waiting');
    expect(askOf(EMPTY, { withoutProofMs: 9 * MIN + 59 * SECOND })).toBe('waiting');
    expect(askOf(EMPTY, { withoutProofMs: 10 * MIN })).toBe('now');
    expect(askOf(LOST, { withoutProofMs: 10 * MIN })).toBe('now');
  });
});

describe('a player who was not sure', () => {
  it('is not asked again while nothing is new', () => {
    expect(askOf(UNSURE)).toBe('unsure');
    expect(askOf(UNSURE, { isPlaying: false, withoutProofMs: HOUR, settingsLooked: false })).toBe('unsure');
    expect(view(answer(SAID_MAIN, { market: 'unsure', when: 'since' }, { now: T + 2 * HOUR, newId }).file)).toMatchObject({ ask: 'unsure', doubt: 'said-main' });
  });

  it('is not asked again because of what was there in the very moment of the answer', () => {
    expect(askOf(answer(MOVED, { market: 'unsure', when: 'since' }, { now: T + HOUR, newId }).file)).toBe('unsure');
    expect(askOf({ ...UNSURE, lostAt: T })).toBe('unsure');
  });

  it('is asked again in a doubt that was not there', () => {
    // Nothing was known then. Now the file says that it moved.
    expect(view({ ...MOVED, asked: { at: T + 2 * HOUR, answer: 'unsure', doubt: null } })).toMatchObject({ ask: 'now', doubt: 'moved' });
  });

  it('is asked again where it came to the same doubt once more', () => {
    const once = answer(MOVED, { market: 'unsure', when: 'since' }, { now: T + 2 * HOUR, newId }).file;
    expect(askOf(once)).toBe('unsure');
    const twice = [[T + 3 * HOUR, 'hardcore'], [T + 4 * HOUR, 'main']]
      .reduce((file, [at, sign]) => settle(file, { at, sign, isNewCharacter: false, wasThere: false }, { newId }).file, once);
    expect(view(twice)).toMatchObject({ ask: 'now', doubt: 'moved' });
  });

  it('is asked again once a damaged file has lost what was known', () => {
    expect(askOf({ ...UNSURE, lostAt: T - HOUR })).toBe('unsure');
    expect(askOf({ ...UNSURE, lostAt: T + HOUR }, { isPlaying: false })).toBe('now');
  });

  it('is not asked again because an answer from after it was taken back', () => {
    const unsure = answer(MOVED, { market: 'unsure', when: 'since' }, { now: T + 2 * HOUR, newId }).file;
    const { file, eventId } = answer(unsure, { market: 'main', when: 'since' }, { now: T + 3 * HOUR, newId });
    const back = undo(file, eventId, { now: T + 4 * HOUR, newId }).file;
    expect(view(back)).toMatchObject({ ask: 'unsure', doubt: 'moved' });
  });

  // The clock ran a year ahead then, and is right again now. By the time of that answer nothing would be new for a year.
  describe('while the clock was wrong', () => {
    const AHEAD = T + 365 * 24 * HOUR;
    const unsureAt = (file, at) => answer(file, { market: 'unsure', when: 'since' }, { now: at, newId }).file;
    const unsureThen = (file) => noteClockOff(unsureAt(file, AHEAD), { after: AHEAD, by: AHEAD });

    it('is asked again where it came to the same doubt once more', () => {
      const twice = [[T + 3 * HOUR, 'hardcore'], [T + 4 * HOUR, 'main']]
        .reduce((file, [at, sign]) => settle(file, { at, sign, isNewCharacter: false, wasThere: false }, { newId }).file, unsureThen(MOVED));
      expect(view(twice)).toMatchObject({ ask: 'now', doubt: 'moved' });
    });

    it('is asked once more when the clock is right again, and that answer counts', () => {
      const then = unsureThen(MOVED);
      expect(askOf(then, { isClockWrong: true })).toBe('unsure');
      expect(askOf(then)).toBe('now');
      expect(askOf(unsureAt(then, T + 2 * HOUR))).toBe('unsure');
    });

    it('is asked again where a damaged file has lost what was known', () => {
      const lost = { ...unsureThen(EMPTY), lostAt: T };
      expect(askOf(lost, { isPlaying: false, isClockWrong: true })).toBe('unsure');
      expect(askOf(lost, { isPlaying: false })).toBe('now');
    });

    it('is not asked again where nothing is known that could be new', () => {
      expect(askOf(unsureThen(EMPTY), { isPlaying: false })).toBe('unsure');
    });
  });
});

describe('what else the page is told', () => {
  it('names the market and on what it rests', () => {
    expect(view(MAIN)).toMatchObject({ name: NAME, market: 'main', basis: 'seen' });
    expect(view(after([T, 'hardcore', 'since']))).toMatchObject({ market: 'hardcore', basis: 'player' });
    expect(view(EMPTY)).toMatchObject({ market: 'unknown', basis: null });
  });

  it('has the periods with their times, and none of what is only for the main process', () => {
    expect(view(MOVED).periods).toEqual([
      { id: expect.any(String), market: 'hardcore', from: { after: null, by: T }, to: { after: T, by: T + HOUR }, basis: 'seen' },
      { id: expect.any(String), market: null, from: { after: T, by: T + HOUR }, to: null, basis: 'seen' },
    ]);
  });

  // A record can be said to be of a market where the character has played in it, and where its time does not tell already.
  it('names the markets that can be said of a record', () => {
    expect(view(NOW_MAIN).canSay.toSorted()).toEqual(['hardcore', 'main']);
    expect(view(MOVED).canSay).toEqual(['hardcore']);
    expect(view(LOST_MAIN).canSay).toEqual(['main']);
    for (const file of [EMPTY, MAIN, HARDCORE, SAID_MAIN, LOST]) expect(view(file).canSay).toEqual([]);
    const back = after([T, 'hardcore'], [T + HOUR, 'main'], [T + 2 * HOUR, 'hardcore']);
    expect(view(back)).toMatchObject({ market: 'hardcore', canSay: ['hardcore'] });
  });

  it('says that the past was lost, also where that was at the beginning of time', () => {
    expect([MAIN, LOST_MAIN, { ...MAIN, lostAt: 0 }].map((file) => view(file).wasLost)).toEqual([false, true, true]);
  });

  it('is listed only where the hiscores were asked and said so', () => {
    expect([true, false, null, undefined].map((listed) => view(EMPTY, { listed }).listed)).toEqual([true, false, false, false]);
  });

  it('says that the save is seen for the first time', () => {
    expect([true, false].map((isFirstSight) => view(EMPTY, { isFirstSight }).isFirstSight)).toEqual([true, false]);
  });

  it('says that the clock is wrong only where that stands in the way', () => {
    expect([EMPTY, MOVED, UNSURE].map((file) => view(file, { isClockWrong: true }).isClockWrong)).toEqual([true, true, true]);
    expect([MAIN, HARDCORE].map((file) => view(file, { isClockWrong: true }).isClockWrong)).toEqual([false, false]);
    expect(view(EMPTY).isClockWrong).toBe(false);
  });
});

describe('what can be taken back', () => {
  it('is the newest answer', () => {
    expect(view(NOW_MAIN).canUndo).toBe(NOW_MAIN.events.at(-1).id);
    const again = answer(NOW_MAIN, { market: 'hardcore', when: 'now' }, { now: T + 3 * HOUR, newId });
    expect(view(again.file).canUndo).toBe(again.eventId);
  });

  it('is nothing where nothing was answered, where it was taken back, and where the game has spoken since', () => {
    for (const file of [EMPTY, MAIN, UNSURE, MOVED, SAID_MAIN]) expect(view(file).canUndo).toBeNull();
    const back = undo(NOW_MAIN, NOW_MAIN.events.at(-1).id, { now: T + 3 * HOUR, newId }).file;
    expect(view(back).canUndo).toBeNull();
    const said = answer(MAIN, { market: 'hardcore', when: 'since' }, { now: T + HOUR, newId });
    expect(view(said.file).canUndo).toBe(said.eventId);
    const proved = settle(said.file, { at: T + 2 * HOUR, sign: 'hardcore', isNewCharacter: false, wasThere: false }, { newId }).file;
    expect(view(proved)).toMatchObject({ market: 'hardcore', basis: 'seen', canUndo: null });
  });

  it('is only found out, and the file stays as it is', () => {
    const before = structuredClone(NOW_MAIN);
    view(NOW_MAIN);
    expect(NOW_MAIN).toEqual(before);
  });
});

// The question of the page and what it is told here are two modules. So each state is drawn with what comes from here.
describe('the page, with what it is told', () => {
  const textOf = (markup) => toString(markup).replaceAll('&#39;', "'");
  const STATES = [
    ['of the main game', MAIN, {}, null, 'Plays on: Main game, seen in the game'],
    ['of Hardcore Worlds', HARDCORE, {}, 'GearScape has no prices for Hardcore Worlds yet', 'Plays on: Hardcore Worlds, seen in the game'],
    ['chosen by the player', NOW_MAIN, {}, null, 'Plays on: Main game, chosen by you'],
    ['not known yet', EMPTY, {}, "GearScape doesn't know yet where Test Main plays", 'Plays on: not known'],
    ['asked', EMPTY, { isPlaying: false }, 'Where does Test Main play?', 'Plays on: not known'],
    ['asked of one on the list', EMPTY, { isPlaying: false, listed: true }, "You're listed on the Hardcore Worlds hiscores", 'Plays on: not known'],
    ['not sure', UNSURE, {}, "There are no prices, because GearScape doesn't know where Test Main plays.", 'Plays on: not known'],
    ['moved', MOVED, {}, 'played on Hardcore Worlds and is now on an ordinary world', 'Plays on: not known'],
    ['said the main game', SAID_MAIN, {}, 'You chose the main game for Test Main', 'Plays on: not known'],
    ['said Hardcore Worlds', SAID_HARDCORE, {}, 'You chose Hardcore Worlds for Test Main', 'Plays on: not known'],
    ['lost its past', LOST_MAIN, {}, null, 'GearScape lost what it knew about where Test Main played'],
  ];

  it.each(STATES)('draws one that is %s', (_state, file, given, question, line) => {
    const told = view(file, given);
    // Only a character that is known to play in the main game has prices, and is asked nothing.
    if (question === null) expect(told.market).toBe('main');
    else expect(textOf(marketQuestion(told))).toContain(question);
    expect(textOf(playsOn(told))).toContain(line);
    expect(Object.keys(told).toSorted()).toEqual([...Object.keys(noPricesOf()), 'isClockWrong'].toSorted());
  });

  it('asks nothing of one of whom it is told that the main game is known', () => {
    expect(textOf(marketQuestion(view(MAIN)))).toBe('');
  });

  it('offers to take back what can be taken back, under its id', () => {
    expect(textOf(playsOn(view(NOW_MAIN)))).toContain(`data-event="${NOW_MAIN.events.at(-1).id}"`);
    expect(textOf(playsOn(view(MAIN)))).not.toContain('data-event');
  });
});
