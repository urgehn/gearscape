import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeJsonAtomic } from '../../../src/main/jsonFile.js';
import { createPortfolioFiles } from '../../../src/main/portfolio/files.js';
import { createGearWatch } from '../../../src/main/portfolio/watch.js';
import { createAccountStore } from '../../../src/main/sync/accountStore.js';
import { parseExporterSnapshot } from '../../../src/main/sync/exporter.js';
import { lastLook, note, readNotes } from '../../../src/shared/exchange/notes.js';
import { BOOK_LIMITS, emptyBook } from '../../../src/shared/portfolio/book.js';
import { addDays, dayOf, timeOfDay } from '../../../src/shared/portfolio/days.js';
import { emptyUse, useOf as judgeUse } from '../../../src/shared/portfolio/use.js';

// The one function that writes is wrapped, so that a test can count its calls and make it fail. Unless a test
// says so it is the real one, working in a temp folder.
vi.mock('../../../src/main/jsonFile.js', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, writeJsonAtomic: vi.fn(real.writeJsonAtomic) };
});

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const T0 = new Date(2026, 11, 20, 12).getTime();
const TODAY = '2026-12-20';
const YESTERDAY = '2026-12-19';

const HASH = '4821973650127784531';
const MAIN = { id: HASH, rsn: 'Test Main' };
const IRON = { id: '-7719305526684410289', rsn: 'Iron Tester' };
const NAMED = { id: 'rsn:test main', rsn: 'Test Main' };

const WORLD = 301;
const LEAGUE = 420;
const XP = 200_000_000;

const WHIP = 4151;
const TORSO = 10551;
const BOW = 20997;
const LOBSTER = 379;
const isGearId = (id) => [WHIP, TORSO, BOW].includes(id);

let dir;
let files;
let watch;
let gear; // what the engines answer: null while the item data is not there
let on; // whether the player lets GearScape note the use
let known; // the ids the account store knows
const consoles = ['log', 'info', 'warn', 'error', 'debug'];

const newWatch = () => createGearWatch({ files, isGear: async () => gear, isOn: () => on, isKnown: (id) => known.has(id) });
// GearScape closed and opened again: nothing is known but what the files hold.
const restart = () => {
  files = createPortfolioFiles({ dir });
  watch = newWatch();
};

// What the exporter says at `at`: worn gear and an empty inventory, the bank as it is, no fight, no offer, unless told
// otherwise.
const snapshot = (at, live = {}) => ({
  ok: true, rsn: 'Test Main', loggedIn: true, timestamp: at, partial: {},
  live: { xp: XP, skills: null, world: WORLD, offers: [], fighting: false, worn: [WHIP], carried: [], bankIsLive: true, setups: null, leftOut: [], ...live },
});
const container = (at, ...ids) => ({ value: { items: ids.map((id) => ({ id, qty: 1 })) }, at, source: 'exporter' });
// hiscores: what they said. null unless told otherwise: they were asked, and gave nothing.
const see = (at, live, { account = MAIN, sections = {}, hiscores = null } = {}) => watch.seen({ ...account, sections }, snapshot(at, live), { hiscores });
// They answered with that total at `at`.
const said = (at, xp, skills = {}) => ({ hiscores: { xp, skills, at } });

// 10 whips asked for at 2M each, `done` of them bought.
const buying = (done, fields = {}) => ({
  slot: 0, side: 'buy', itemId: WHIP, listed: 2_000_000, total: 10, done, spent: done * 2_000_000, state: 'running', ...fields,
});

const offers = async (account = MAIN) => (await files.book.get(account)).offers;
const useOf = (account = MAIN) => files.use.get(account);
const written = () => vi.mocked(writeJsonAtomic).mock.calls.map(([file]) => path.relative(dir, file).replaceAll('\\', '/'));
const forgetWrites = () => vi.mocked(writeJsonAtomic).mockClear();
const fsError = (code) => Object.assign(new Error(`${code}: simulated`), { code });

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-watch-'));
  gear = isGearId;
  on = true;
  known = new Set([MAIN.id, IRON.id, NAMED.id]);
  restart();
  for (const name of consoles) vi.spyOn(console, name);
});

afterEach(async () => {
  // Nothing about a player's gear goes to a log, whatever went wrong.
  for (const name of consoles) expect(console[name]).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.mocked(writeJsonAtomic).mockReset(); // back to the pass-through given to vi.fn above
  await fs.rm(dir, { recursive: true, force: true });
});

describe('createGearWatch', () => {
  it('refuses to be built without what it needs', () => {
    const parts = { files, isGear: async () => null, isOn: () => true, isKnown: () => true };
    for (const name of ['files', 'isGear', 'isOn', 'isKnown']) {
      expect(() => createGearWatch({ ...parts, [name]: undefined }), name).toThrow(TypeError);
    }
    expect(() => createGearWatch(parts)).not.toThrow();
    // What the player said of an offer may be asked for, and need not be.
    expect(() => createGearWatch({ ...parts, isSpokenFor: () => false })).not.toThrow();
    expect(() => createGearWatch({ ...parts, isSpokenFor: 'yes' })).toThrow(TypeError);
  });
});

describe('one snapshot', () => {
  it('notes the day, what was worn and carried, and what is held anywhere', async () => {
    const sections = {
      bank: container(T0 - 25 * HOUR, BOW, LOBSTER),
      inventory: container(T0, TORSO),
      equipment: container(T0, WHIP),
      storage: container(T0 - HOUR, LOBSTER),
      skills: { value: { attack: { level: 99 } }, at: T0, source: 'exporter' },
    };
    // Known since yesterday, so it is no loot of this fight.
    await see(T0 - 24 * HOUR, { worn: null, carried: [TORSO] });
    await see(T0, { worn: [WHIP], carried: [TORSO, LOBSTER], fighting: true }, { sections });
    expect(await useOf()).toEqual({
      days: [TODAY],
      fights: [TODAY],
      // The bank was read when its section says, not when the snapshot was taken.
      bankDays: [YESTERDAY],
      items: {
        [WHIP]: { first: TODAY, gone: null, banked: null, worn: [TODAY], fight: [TODAY], carried: [] },
        [TORSO]: { first: YESTERDAY, gone: null, banked: null, worn: [], fight: [], carried: [TODAY] },
        [BOW]: { first: TODAY, gone: null, banked: YESTERDAY, worn: [], fight: [], carried: [] },
      },
      told: {},
      save: { xp: XP, day: TODAY, skills: null, other: null, otherDay: null },
    });
  });

  it('writes an offer down with the time of the snapshot', async () => {
    await see(T0, { offers: [buying(3), buying(5, { slot: 1, itemId: LOBSTER })] });
    expect(await offers()).toEqual([expect.objectContaining({ slot: 0, itemId: WHIP, done: 3, spent: 6_000_000, at: T0, begun: false, inSlot: true })]);
  });

  it('says nothing of a bank that was never read', async () => {
    await see(T0, {}, { sections: { equipment: container(T0, WHIP) } });
    expect((await useOf()).bankDays).toEqual([]);
  });

  it('takes what it holds when a block is missing, and leaves the rest', async () => {
    await see(T0, { offers: null, fighting: null, carried: null });
    expect(await offers()).toEqual([]);
    expect(await useOf()).toMatchObject({ days: [], fights: [], items: { [WHIP]: { first: TODAY, worn: [TODAY] } } });
    await see(T0 + MINUTE, { offers: [buying(2)], fighting: true, worn: null, carried: null });
    expect(await offers()).toHaveLength(1);
    expect(await useOf()).toMatchObject({ days: [], fights: [] });
  });

  // Turned off in the plugin, or not loaded: a day like that says nothing about gear that was not seen in use.
  it.each([['the inventory', 'carried'], ['the worn gear', 'worn'], ['the combat', 'fighting']])('is no day of use without %s, also in the middle of a fight', async (_label, missing) => {
    await see(T0, { worn: [WHIP], carried: [TORSO], fighting: true, [missing]: null });
    expect(await useOf()).toMatchObject({ days: [], fights: [] });
    await see(T0 + 5 * SECOND, { worn: [WHIP], carried: [TORSO], fighting: true });
    expect(await useOf()).toMatchObject({ days: [TODAY], fights: [TODAY] });
  });

  it('is passed over when its time falls on no day', async () => {
    for (const at of [NaN, 8.64e15, T0 + 0.5]) await see(at, { offers: [buying(3)] });
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('keeps the accounts apart', async () => {
    await see(T0, { offers: [buying(3)] });
    await see(T0, { offers: [], worn: [TORSO] }, { account: IRON });
    expect(await offers(IRON)).toEqual([]);
    expect(Object.keys((await useOf(IRON)).items)).toEqual([String(TORSO)]);
    expect(Object.keys((await useOf()).items)).toEqual([String(WHIP)]);
  });
});

describe('from one snapshot to the next', () => {
  // An empty Grand Exchange for a while, and `seconds` later an offer with one bought. → was it seen to begin?
  const begunAfter = async (seconds, live = {}) => {
    await see(T0 - 5 * SECOND);
    await see(T0);
    await see(T0 + seconds * SECOND, { offers: [buying(1)], ...live });
    return (await offers()).at(-1).begun;
  };

  it('knows that an offer began when it was not there a moment before', async () => {
    expect(await begunAfter(3)).toBe(true);
  });

  // The plugin writes only every two minutes while nothing changes.
  it('goes on over a gap of two and a half minutes', async () => {
    expect(await begunAfter(150)).toBe(true);
  });

  it('starts again after a longer gap', async () => {
    expect(await begunAfter(150.001)).toBe(false);
  });

  it('starts again on another world, and on the way back', async () => {
    expect(await begunAfter(5, { world: 302 })).toBe(false);
    await see(T0 + 10 * SECOND, { offers: [buying(1), buying(1, { slot: 1 })] });
    expect((await offers()).at(-1)).toMatchObject({ slot: 1, begun: false });
  });

  // RuneLite fills the slots a moment after the login, so an offer that stood there for months looks like one that began.
  it('does not know that an offer began by the one empty snapshot of a login', async () => {
    const login = async (at) => {
      await files.book.change(MAIN, () => ({ book: emptyBook() }));
      await see(at);
      await see(at + 5 * SECOND, { offers: [buying(1)] });
      return (await offers()).at(-1).begun;
    };
    expect(await login(T0)).toBe(false);
    // Nor after a longer gap, on another world, or in the next run.
    expect(await login(T0 + HOUR)).toBe(false);
    restart();
    expect(await login(T0 + HOUR + MINUTE)).toBe(false);
  });

  it('starts again when the clock was set back', async () => {
    expect(await begunAfter(-5)).toBe(false);
  });

  it('never goes on while the world is not known', async () => {
    await see(T0, { world: null });
    await see(T0 + 5 * SECOND, { world: null, offers: [buying(1)] });
    expect(await offers()).toMatchObject([{ begun: false }]);
  });

  it('goes on for each account by itself', async () => {
    await see(T0);
    await see(T0 + 5 * SECOND, { offers: [buying(1)] }, { account: IRON });
    expect(await offers(IRON)).toMatchObject([{ begun: false }]);
  });

  it('counts only snapshots that showed the Grand Exchange', async () => {
    await see(T0 - 5 * SECOND);
    await see(T0);
    await see(T0 + 100 * SECOND, { offers: null });
    await see(T0 + 140 * SECOND, { offers: [buying(1)] });
    expect(await offers()).toMatchObject([{ slot: 0, begun: true }]);
    await see(T0 + 200 * SECOND, { offers: null });
    await see(T0 + 291 * SECOND, { offers: [buying(1), buying(1, { slot: 1 })] });
    expect(await offers()).toMatchObject([{ slot: 0 }, { slot: 1, begun: false }]);
  });

  it('sees an offer of a player who stands still from its beginning to its end', async () => {
    // Put in and left alone: the next files come after 75 and 125 seconds, and the last one shows it bought.
    await see(T0);
    await see(T0 + 5 * SECOND, { offers: [buying(0)] });
    await see(T0 + 80 * SECOND, { offers: [buying(0)] });
    await see(T0 + 205 * SECOND, { offers: [buying(10, { state: 'finished' })] });
    expect(await offers()).toMatchObject([{ done: 10, begun: true, at: T0 + 205 * SECOND }]);
  });

  it('counts the same order given again after the first was collected', async () => {
    const bought = [buying(10, { state: 'finished' })];
    await see(T0, { offers: bought });
    await see(T0 + 75 * SECOND, { offers: bought });
    await see(T0 + 80 * SECOND);
    await see(T0 + 85 * SECOND);
    await see(T0 + 90 * SECOND, { offers: bought });
    expect(await offers()).toMatchObject([{ done: 10, inSlot: false }, { done: 10, inSlot: true, begun: true }]);
  });

  // The same order, given again and filled at once, looks like the one that was collected.
  it.each([
    ['one that ran beside it ended and was collected with it', [[0, 'bought', 9], [5], [10], [20, 'bought']]],
    ['one that ran beside it was collected with it, and the player went to another world', [[0, 'bought', 9], [5], [10], [15], [25, 'bought']]],
    ['it was collected beside another, and ordered again before a change of world', [[0, 'bought', 4], [5, null, 4], [10, 'ordered', 4], [22, 'bought', 4, 302]]],
    ['the same, with a look at empty slots after the change of world', [[0, 'bought', 4], [5, null, 4], [10, 'ordered', 4], [22, null, null, 302], [27, 'bought', 4, 302]]],
    ['it was collected alone, and ordered again before a change of world', [[0, 'bought'], [5], [10], [15, 'ordered'], [22, 'bought', null, 302]]],
    ['one beside it did not fill, and was asked for again at another price', [[0, 'bought', 0], [5], [10], [15, null, 0, WORLD, 2_100_000], [20, 'bought', 0, WORLD, 2_100_000]]],
    ['the same, with some of that one bought before and after', [[0, 'bought', 2], [5], [10], [15, null, 3, WORLD, 2_100_000], [20, 'bought', 3, WORLD, 2_100_000]]],
    ['one beside it did not fill, and both were ordered again as they were', [[0, 'bought', 0], [5], [10], [18, 'bought', 0]]],
    ['it was collected in sight, and ordered again on another world', [[0, 'bought'], [5], [8], [17, null, null, 302], [25, 'bought', null, 302]]],
    ['the same, with its slot seen empty once before the change of world', [[0, 'bought'], [5], [12, null, null, 302], [15, null, null, 302], [23, 'bought', null, 302]]],
    ['its slot stayed empty beside another after a change of world', [[0, 'bought', 4], [20, null, null, 302], [23, null, 4, 302], [26, null, 4, 302], [29, null, 4, 302], [45, 'bought', 4, 302]]],
    ['the same in the same world', [[0, 'bought', 4], [20], [23, null, 4], [26, null, 4], [29, null, 4], [45, 'bought', 4]]],
    ['it was collected on mobile, and its slot stayed empty beside another after the login', [[0, 'bought', 4], [600], [603], [606, null, 4], [609, null, 4], [625, 'bought', 4]]],
    ['the same, with another order first', [[0, 'bought'], [5], [8], [20, null, 0, 302], [27, 'bought', 0, 302]]],
  ])('counts it twice when %s', async (_label, looks) => {
    const whips = { bought: buying(10, { state: 'finished' }), ordered: buying(0) };
    for (const [seconds, whip = null, bows = null, world = WORLD, listed = 2_000_000] of looks) {
      const slots = [...(whip === null ? [] : [whips[whip]]), ...(bows === null ? [] : [buying(bows, { slot: 1, itemId: BOW, listed })])];
      await see(T0 + seconds * SECOND, { offers: slots, world });
    }
    expect((await offers()).filter(({ itemId }) => itemId === WHIP)).toMatchObject([{ done: 10, inSlot: false }, { done: 10, inSlot: true }]);
  });

  // What the snapshots cannot tell: two courses that make the very same picture. Bank takes the likelier one, and is wrong in the
  // other. The player can leave out what is counted twice. What is missing they write down, and let it count apart from the one
  // that was seen. The notes of the offers match nothing, so they hold every look as it was. Each course is told in docs/superpowers/plans/2026-12-26-safe-recording.md.
  describe('is wrong, and the notes are not,', () => {
    const slotsOf = ([, whip = null, bows = null]) => [
      ...(whip === null ? [] : [buying(10, { state: 'finished' })]), ...(bows === null ? [] : [buying(bows, { slot: 1, itemId: BOW })]),
    ];
    // How many whips Bank counts, and what the notes give back of the same looks.
    async function told(looks, { restartAfter = null } = {}) {
      let held = null;
      const lines = [];
      const take = (result) => {
        held = result.held;
        if (result.line !== null) lines.push(JSON.stringify(result.line));
      };
      for (const look of looks) {
        const [at, offered, world] = [T0 + look[0] * SECOND, slotsOf(look), look[3] ?? WORLD];
        await see(at, { offers: offered, world });
        take(note(held, { at, app: '2.4.2-beta.15', id: MAIN.id, world, outside: true, xp: XP, offers: offered }));
        if (look[0] === restartAfter) {
          restart();
          held = null;
        }
      }
      take(lastLook(held));
      const { sights, broken } = readNotes(`${lines.join('\n')}\n`);
      expect(broken).toBe(0);
      // The notes write only what changed. At every look, what they say last is what stood there.
      for (const look of looks) expect(sights.findLast(({ at }) => at <= T0 + look[0] * SECOND).offers).toEqual(slotsOf(look));
      return (await offers()).filter(({ itemId }) => itemId === WHIP).reduce((sum, { done }) => sum + done, 0);
    }

    it.each([
      ['a finished offer stands alone, and a login to the same world shows empty slots twice', [[0, 'bought'], [20], [23], [26, 'bought']]],
      ['the same, beside an offer that has nothing done yet', [[0, 'bought', 0], [20], [23], [26, 'bought', 0]]],
      ['its slot comes back two snapshots later than the others', [[0, 'bought', 5], [20, null, 5], [23, null, 5], [26, 'bought', 5]]],
    ])('counting 10 bought ones twice, where %s', async (_label, looks) => {
      expect(await told(looks)).toBe(20);
    });

    it.each([
      ['they were collected out of sight, and bought again within 30 seconds of the slots seen empty after the login', [[0, 'bought'], [20, null, null, 302], [23, null, null, 302], [45, 'bought', null, 302]]],
      ['they were collected in sight, and the look that shows them again is the first after a change of world', [[0, 'bought'], [5], [8], [20, 'bought', null, 302]]],
      ['a half-filled offer beside them was filled, collected and ordered again too, and had as much at once', [[0, 'bought', 4], [5], [10], [20, 'bought', 4]]],
      ['they were collected and bought again so fast that one snapshot alone shows the slot empty', [[0, 'bought'], [5], [8, 'bought']]],
    ])('counting 20 bought ones as 10, where %s', async (_label, looks) => {
      expect(await told(looks)).toBe(10);
    });

    it.each([
      ['still shows every slot empty', [[0, 'bought'], [5], [8], [15], [18], [21], [30, 'bought']]],
      ['shows another offer without them in one snapshot', [[0, 'bought', 4], [5, null, 4], [8, null, 4], [20, null, 4], [26, 'bought', 4]]],
    ])('counting 20 bought ones as 10, where they were collected in sight, and GearScape started anew and %s', async (_label, looks) => {
      expect(await told(looks, { restartAfter: 8 })).toBe(10);
    });
  });

  // The slots can look empty for more than one snapshot after a login.
  describe('counts a finished offer once that comes back after the slots looked empty', () => {
    const bought = buying(10, { state: 'finished' });
    const ONCE = [{ slot: 0, done: 10, inSlot: true, at: T0 }];
    // Seen in its slot, and gone for two snapshots of the same world: closed.
    const closed = async (live = {}) => {
      await see(T0, { offers: [bought] });
      await see(T0 + 20 * SECOND, { offers: [], ...live });
      await see(T0 + 23 * SECOND, { offers: [], ...live });
      expect(await offers()).toMatchObject([{ slot: 0, inSlot: false, closedAt: T0 + 23 * SECOND }]);
    };

    it('on another world', async () => {
      await closed({ world: 302 });
      await see(T0 + 26 * SECOND, { offers: [bought], world: 302 });
      expect(await offers()).toMatchObject(ONCE);
    });

    it('also when the slots come back one by one', async () => {
      await closed({ world: 302 });
      const other = buying(1, { slot: 5, itemId: LOBSTER });
      await see(T0 + 26 * SECOND, { offers: [other], world: 302 });
      await see(T0 + 29 * SECOND, { offers: [other, bought], world: 302 });
      expect(await offers()).toMatchObject(ONCE);
    });

    it('in the same world, when a running offer went and came with it', async () => {
      const running = buying(4, { slot: 1, itemId: BOW });
      for (const [seconds, slots] of [[0, [bought, running]], [20, []], [23, []], [26, [bought, running]]]) await see(T0 + seconds * SECOND, { offers: slots });
      expect(await offers()).toMatchObject([...ONCE, { slot: 1, done: 4, inSlot: true }]);
    });

    it('when it comes back in the first snapshot of another world, of another run, or after a look into a League', async () => {
      const between = [
        () => {},
        restart,
        () => see(T0 + 24 * SECOND, { world: LEAGUE, xp: 5_000_000 }),
      ];
      for (const [index, work] of between.entries()) {
        await files.book.change(MAIN, () => ({ book: emptyBook() }));
        restart();
        await closed();
        await work();
        await see(T0 + 26 * SECOND, { offers: [bought], world: index === 0 ? 302 : WORLD });
        expect(await offers(), String(index)).toMatchObject(ONCE);
      }
    });

    // The book did not get to see the look that would have brought it back.
    it('also when the first look at it could not be written down', async () => {
      await closed({ world: 302 });
      vi.mocked(writeJsonAtomic).mockRejectedValueOnce(fsError('EBUSY'));
      await see(T0 + 26 * SECOND, { offers: [bought], world: 302 });
      expect(await offers()).toMatchObject([{ inSlot: false }]);
      await see(T0 + 29 * SECOND, { offers: [bought], world: 302 });
      expect(await offers()).toMatchObject(ONCE);
    });

    it('but not once it was gone for more than thirty seconds', async () => {
      await closed({ world: 302 });
      await see(T0 + 54 * SECOND, { offers: [bought], world: 302 });
      expect(await offers()).toMatchObject([{ inSlot: false }, { inSlot: true }]);
    });
  });

  // RuneLite fills the slots a moment after the login.
  it('does not take the empty slots of a login for the end of an offer, be the player away for long or not', async () => {
    await see(T0, { offers: [buying(4)] });
    let time = T0;
    for (const away of [30 * SECOND, 10 * MINUTE]) {
      time += away;
      await see(time, { offers: [] });
      time += 3 * SECOND;
      await see(time, { offers: [buying(5)] });
      expect(await offers()).toMatchObject([{ done: 5, inSlot: true }]);
    }
    await see(time + 5 * SECOND, { offers: [] });
    await see(time + 10 * SECOND, { offers: [] });
    expect(await offers()).toMatchObject([{ done: 5, inSlot: false }]);
  });
});

describe('a book that is full', () => {
  // Bows bought long ago, one a minute, none of them in a slot any more.
  const fullBook = () => ({
    ...emptyBook(),
    offers: Array.from({ length: BOOK_LIMITS.offers }, (_, index) => {
      const at = T0 - 400 * 24 * HOUR + index * MINUTE;
      return {
        id: `n${index}`, slot: 7, side: 'buy', itemId: BOW, listed: 1000, total: 1, done: 1, spent: 1000, tax: 0, state: 'finished',
        at, lastAt: at, begun: true, inSlot: false, closedAt: at, counted: 'auto',
      };
    }),
  });
  const firstIds = async (account = MAIN) => (await offers(account)).slice(0, 2).map(({ id }) => id);

  it('lets the oldest record go for a new one', async () => {
    await files.book.change(MAIN, () => ({ book: fullBook() }));
    await see(T0, { offers: [buying(1)] });
    expect(await offers()).toHaveLength(BOOK_LIMITS.offers);
    expect(await firstIds()).toEqual(['n1', 'n2']);
  });

  it('but none the player said something of, asked by the account whose book it is', async () => {
    const asked = new Set();
    watch = createGearWatch({
      files, isGear: async () => gear, isOn: () => on, isKnown: (id) => known.has(id),
      isSpokenFor: (accountId, offer) => {
        asked.add(accountId);
        return accountId === MAIN.id && offer.id === 'n0';
      },
    });
    for (const account of [MAIN, IRON]) await files.book.change(account, () => ({ book: fullBook() }));
    await see(T0, { offers: [buying(1)] });
    await see(T0, { offers: [buying(1)] }, { account: IRON });
    expect(await offers()).toHaveLength(BOOK_LIMITS.offers);
    expect(await firstIds()).toEqual(['n0', 'n2']);
    // The same word about the other account's offer of that id does not count for this one.
    expect(await firstIds(IRON)).toEqual(['n1', 'n2']);
    expect([...asked].sort()).toEqual([IRON.id, MAIN.id].sort());
  });
});

describe('while the item data is not there', () => {
  it('nothing is recorded, and the next snapshot brings what this one did not', async () => {
    gear = null;
    await see(T0, { offers: [buying(3)] });
    expect(await fs.readdir(dir)).toEqual([]);
    gear = isGearId;
    await see(T0 + 5 * SECOND, { offers: [buying(3)] });
    expect(await offers()).toMatchObject([{ done: 3, at: T0 + 5 * SECOND }]);
    expect((await useOf()).days).toEqual([TODAY]);
  });

  it('it is not said that an offer was seen to begin', async () => {
    gear = null;
    for (const seconds of [0, 30, 60, 90]) await see(T0 + seconds * SECOND, { offers: [buying(3)] });
    gear = isGearId;
    await see(T0 + 95 * SECOND, { offers: [buying(3)] });
    expect(await offers()).toMatchObject([{ begun: false }]);
  });
});

describe('recording turned off', () => {
  it('still sees the offers, and notes nothing of the use', async () => {
    on = false;
    await see(T0, { offers: [buying(3)], fighting: true }, { sections: { bank: container(T0, BOW) } });
    expect(await offers()).toHaveLength(1);
    // Whose save it is has to be known for the offers too.
    expect(await useOf()).toEqual({ ...emptyUse(), save: { xp: XP, day: TODAY, skills: null, other: null, otherDay: null } });
  });

  it('keeps what was noted before, and notes again once it is turned on', async () => {
    await see(T0 - 48 * HOUR);
    on = false;
    await see(T0 - 24 * HOUR);
    expect((await useOf()).days).toEqual(['2026-12-18']);
    on = true;
    await see(T0);
    expect((await useOf()).days).toEqual(['2026-12-18', TODAY]);
  });
});

// A League has the same name and writes to the same file.
describe('another save under the same name', () => {
  const league = (xp) => ({ world: LEAGUE, xp, worn: [BOW], offers: [buying(7, { slot: 3, itemId: BOW })], fighting: true });

  it('is not recorded, only that it is there', async () => {
    await see(T0, { offers: [buying(3)] });
    const before = await files.book.get(MAIN);
    await see(T0 + HOUR, league(5_000_000), { sections: { bank: container(T0 + HOUR, TORSO) } });

    expect(await files.book.get(MAIN)).toBe(before);
    expect(await useOf()).toMatchObject({ days: [TODAY], fights: [], bankDays: [], save: { xp: XP, day: TODAY, other: 5_000_000, otherDay: TODAY } });
    expect(Object.keys((await useOf()).items)).toEqual([String(WHIP)]);

    await see(T0 + 2 * HOUR, { offers: [buying(4)] });
    expect(await offers()).toMatchObject([{ done: 4 }]);
  });

  it('is known by its world while it grows past the account', async () => {
    await see(T0);
    await see(T0 + HOUR, league(XP - 1));
    await see(T0 + HOUR + 5 * SECOND, league(XP + 1000));
    expect(await offers()).toEqual([]);
    expect((await useOf()).fights).toEqual([]);
  });

  it('is told apart after a restart too', async () => {
    await see(T0);
    restart();
    await see(T0 + HOUR, league(150_000_000));
    // It went on past the account while GearScape was open, and goes on after the next restart.
    await see(T0 + HOUR + 2 * MINUTE, league(XP + 6_000_000));
    restart();
    await see(T0 + 3 * HOUR, league(XP + 6_500_000));
    expect(await offers()).toEqual([]);
    expect((await useOf()).fights).toEqual([]);
    await see(T0 + 4 * HOUR, { xp: XP + 100_000, fighting: true });
    expect((await useOf()).fights).toEqual([TODAY]);
  });

  // The account was last seen at 20M and the League at 18M. By its total this could be the account, which has 1M less.
  it('is known by a skill it has less in, when it passed the account while GearScape was closed', async () => {
    const M = 1_000_000;
    const skills = { attack: 13 * M, cooking: 7 * M };
    await see(T0 - HOUR, { xp: 20 * M, skills }, said(T0 - 2 * HOUR, 20 * M, skills));
    await see(T0, league(18 * M), said(T0 - 2 * HOUR, 20 * M, skills));
    restart();
    await see(T0 + 24 * HOUR, { ...league(21 * M), skills: { attack: 20 * M, cooking: M } }, said(T0 + 23 * HOUR, 20 * M, skills));
    expect(await offers()).toEqual([]);
    expect((await useOf()).fights).toEqual([]);
    await see(T0 + 25 * HOUR, { xp: 20_005_000, skills: { attack: 13 * M, cooking: 7_005_000 }, fighting: true }, said(T0 + 23 * HOUR, 20 * M, skills));
    expect(await useOf()).toMatchObject({
      fights: ['2026-12-21'], save: { xp: 20_005_000, day: '2026-12-21', other: 21 * M, otherDay: '2026-12-21' },
    });
  });

  // The player logged out and in again between the two, so nothing in the slots follows on what stood there before.
  it('comes between two snapshots of the account, also in the same world', async () => {
    const at = (seconds, xp, slots = []) =>
      see(T0 + seconds * SECOND, { xp, skills: { attack: xp }, offers: slots }, said(T0 - HOUR, XP, { attack: XP }));
    await at(0, XP);
    await at(5, XP);
    await at(10, 5_000_000);
    await at(15, XP, [buying(1)]);
    expect(await offers()).toMatchObject([{ done: 1, begun: false }]);
    // Nor are empty slots before and after it the end of an offer.
    await at(20, XP);
    await at(25, 5_000_000);
    await at(30, XP);
    expect(await offers()).toMatchObject([{ done: 1, inSlot: true }]);
  });

  it('is told by the experience seen last, also where the file does not say it yet', async () => {
    await see(T0);
    await see(T0 + 5 * SECOND, { xp: XP + 90_000 });
    expect((await useOf()).save.xp).toBe(XP);
    await see(T0 + HOUR, league(XP + 50_000));
    expect(await offers()).toEqual([]);
  });

  // The plugin goes on giving the bank it saw last, whichever save it was of.
  it('leaves nothing of its bank on the account once the player is back', async () => {
    const strange = { bank: container(T0 + HOUR + 5, TORSO), equipment: container(T0 + HOUR + 5, BOW) };
    await see(T0);
    await see(T0 + HOUR, league(5_000_000), { sections: strange });
    await see(T0 + 2 * HOUR, {}, { sections: { ...strange, equipment: container(T0 + 2 * HOUR, WHIP) } });
    expect(await useOf()).toMatchObject({ bankDays: [], items: { [WHIP]: { first: TODAY } } });
    expect(Object.keys((await useOf()).items)).toEqual([String(WHIP)]);

    await see(T0 + 3 * HOUR, {}, { sections: { bank: container(T0 + 3 * HOUR, TORSO) } });
    expect(await useOf()).toMatchObject({ bankDays: [TODAY], items: { [TORSO]: { first: TODAY } } });
  });

  // GearScape was closed while the League was played, so it does not know that this bank is of another save. It takes
  // in what lies there, as the page shows it too, but nothing of the account's is lost over it.
  it('does not take gear away by the bank of it that the plugin goes on giving', async () => {
    await see(T0, {}, { sections: { bank: container(T0, TORSO, BOW) } });
    restart();
    const [next, evening] = [T0 + 24 * HOUR, T0 + 32 * HOUR];
    const stale = { sections: { bank: container(next - HOUR, LOBSTER) } };
    await see(next, { bankIsLive: false }, stale);
    expect((await useOf()).items).toMatchObject({ [TORSO]: { first: TODAY, gone: null }, [BOW]: { first: TODAY, gone: null } });
    // The bank itself was opened, and the bow is gone.
    await see(evening, {}, { sections: { bank: container(evening, TORSO) } });
    expect((await useOf()).items).toMatchObject({ [TORSO]: { first: TODAY, gone: null }, [BOW]: { first: TODAY, gone: '2026-12-21' } });
  });

  it('is no snapshot before the next one of the account', async () => {
    await see(T0);
    await see(T0 + 5 * SECOND, league(5_000_000));
    await see(T0 + 10 * SECOND, { offers: [buying(1)] });
    expect(await offers()).toMatchObject([{ begun: false }]);
  });

  it('is not looked for in a snapshot without experience', async () => {
    await see(T0);
    await see(T0 + HOUR, league(5_000_000));
    await see(T0 + HOUR + 5 * SECOND, { ...league(null), offers: null });
    // That answer says nothing of the world: the next one is of the League still.
    await see(T0 + HOUR + 10 * SECOND, league(XP + 10));
    expect((await useOf()).save.other).toBe(XP + 10);
  });

  it('is not made of an account whose snapshots never say its experience', async () => {
    await see(T0, { xp: null });
    expect(await useOf()).toMatchObject({ days: [TODAY], save: null });
    // What its file under the name knew is kept when the two become one.
    await see(T0 + 5 * SECOND, {}, { account: NAMED });
    await see(T0 + 10 * SECOND, { xp: null });
    expect((await useOf()).save).toEqual({ xp: XP, day: TODAY, skills: null, other: null, otherDay: null });
  });
});

// Nobody is asked, or nobody answers. A League gives other skills than the ones the account had.
describe('another save, by the skills the account had', () => {
  const M = 1_000_000;
  const MAGE = { attack: 40 * M, magic: 20 * M };
  const own = (attack, magic, live) => ({ xp: attack + magic, skills: { attack, magic }, fighting: true, ...live });

  it('is told by them after a restart, when it has more in all', async () => {
    await see(T0, own(40 * M, 20 * M, { fighting: false }));
    expect((await useOf()).save).toEqual({ xp: 60 * M, day: TODAY, skills: MAGE, other: null, otherDay: null });
    restart();
    await see(T0 + 24 * HOUR, own(90 * M, 19 * M, { world: LEAGUE, offers: [buying(7)] }));
    expect([await offers(), (await useOf()).fights, watch.isOther(HASH)]).toEqual([[], [], 'guessed']);
    // On the evening after, the account passed what the League had then.
    restart();
    await see(T0 + 48 * HOUR, own(41 * M, 70 * M, { offers: [buying(3)] }));
    expect(await offers()).toMatchObject([{ done: 3 }]);
    expect(await useOf()).toMatchObject({ fights: ['2026-12-22'], save: { xp: 111 * M, skills: { attack: 41 * M, magic: 70 * M }, other: 109 * M } });
  });

  it('writes the skills with whatever else is written, and by themselves only once they are far behind or one of them fell', async () => {
    const skillsAfter = async (seconds, attack, magic, hiscores = null) => {
      forgetWrites();
      await watch.seen({ ...MAIN, sections: {} }, snapshot(T0 + seconds * SECOND, own(attack, magic)), { hiscores });
      return [written().length > 0, (await useOf()).save.skills];
    };
    await see(T0, own(40 * M, 20 * M));
    for (let gained = 1; gained < 50; gained += 1) expect(await skillsAfter(gained, 40 * M + gained * 2000, 20 * M)).toEqual([false, MAGE]);
    expect(await skillsAfter(60, 40 * M + 99_999, 20 * M)).toEqual([false, MAGE]);
    expect(await skillsAfter(61, 40 * M + 100_000, 20 * M)).toEqual([true, { attack: 40_100_000, magic: 20 * M }]);
    // The hiscores say that what was known is of another save, which has as much in all. Else it would be known again by
    // that after a restart.
    expect(await skillsAfter(62, 30_100_000, 30 * M, { xp: 60 * M, skills: { attack: 30 * M, magic: 30 * M }, at: T0 }))
      .toEqual([true, { attack: 30_100_000, magic: 30 * M }]);
  });

  it('is written at once when the skills come or go', async () => {
    await see(T0, own(40 * M, 20 * M));
    await see(T0 + 5 * SECOND, own(40 * M, 20 * M, { skills: null }));
    expect((await useOf()).save.skills).toBeNull();
    await see(T0 + 10 * SECOND, own(40 * M, 20 * M));
    expect((await useOf()).save.skills).toEqual(MAGE);
  });
});

// The League was the first save GearScape ever saw, and the hiscores say nothing.
describe('claim', () => {
  const M = 1_000_000;
  const league = (live) => ({ xp: 80 * M, skills: { attack: 79 * M, magic: M }, world: LEAGUE, worn: [BOW], fighting: true, ...live });
  const main = (live) => ({ xp: 60 * M, skills: { attack: 40 * M, magic: 20 * M }, fighting: true, ...live });
  const NEXT = T0 + 24 * HOUR;
  const NEXT_DAY = '2026-12-21';

  beforeEach(async () => {
    await see(T0, league());
    restart();
  });

  it('takes the newest snapshot for the account, with all it shows', async () => {
    const sections = { bank: container(NEXT, TORSO), equipment: container(NEXT, WHIP) };
    await see(NEXT, main({ offers: [buying(3)] }), { sections });
    expect([watch.isOther(HASH), await offers()]).toEqual(['guessed', []]);

    expect(await watch.claim(HASH)).toBe(true);
    expect(watch.isOther(HASH)).toBe(false);
    expect(await offers()).toMatchObject([{ slot: 0, itemId: WHIP, done: 3 }]);
    expect(await useOf()).toMatchObject({
      fights: [TODAY, NEXT_DAY], bankDays: [NEXT_DAY],
      items: { [WHIP]: { first: NEXT_DAY, fight: [NEXT_DAY] }, [TORSO]: { first: NEXT_DAY, banked: NEXT_DAY } },
      save: { xp: 60 * M, day: NEXT_DAY, skills: { attack: 40 * M, magic: 20 * M }, other: 80 * M, otherDay: TODAY },
    });
  });

  it('holds from then on, also after a restart, and keeps the League out', async () => {
    await see(NEXT, main());
    await watch.claim(HASH);
    await see(NEXT + 5 * SECOND, main({ offers: [buying(1)] }));
    expect(await offers()).toMatchObject([{ done: 1, begun: false }]);
    restart();
    await see(NEXT + 24 * HOUR, main({ offers: [buying(2)] }));
    expect(await offers()).toMatchObject([{ done: 2 }]);
    await see(NEXT + 26 * HOUR, league({ xp: 90 * M, skills: { attack: 85 * M, magic: 5 * M }, offers: [buying(9, { slot: 5 })] }));
    expect(watch.isOther(HASH)).toBe('guessed');
    expect(await offers()).toHaveLength(1);
  });

  it('works where the snapshots name no skills, and is written at once when both saves have about as much', async () => {
    const total = (xp, live) => ({ xp, fighting: true, ...live });
    await see(T0 + HOUR, total(80 * M + 50_000, { world: LEAGUE }));
    await see(T0 + 2 * HOUR, total(80 * M));
    expect(await watch.claim(HASH)).toBe(true);
    restart();
    await see(T0 + 3 * HOUR, total(80 * M + 10));
    expect(watch.isOther(HASH)).toBe(false);
  });

  it('does nothing where the hiscores told, where the snapshot is the account already, or where none was seen', async () => {
    expect(await watch.claim(HASH)).toBe(false);
    await see(NEXT, main(), said(NEXT - MINUTE, 60 * M, { attack: 40 * M, magic: 20 * M }));
    expect(await watch.claim(HASH)).toBe(false);
    await see(NEXT + HOUR, league(), said(NEXT - MINUTE, 60 * M, { attack: 40 * M, magic: 20 * M }));
    const before = await useOf();
    expect(watch.isOther(HASH)).toBe('told');
    expect(await watch.claim(HASH)).toBe(false);
    expect(await useOf()).toBe(before);
    expect(watch.isOther(HASH)).toBe('told');
  });

  it('is taken back by the hiscores when they answer later', async () => {
    // The player was wrong: it is the League that is on screen.
    await see(NEXT, main());
    await watch.claim(HASH);
    await see(NEXT + HOUR, league());
    expect(await watch.claim(HASH)).toBe(true);
    const hiscores = said(NEXT + HOUR, 60 * M, { attack: 40 * M, magic: 20 * M });
    await see(NEXT + 2 * HOUR, league(), hiscores);
    expect(watch.isOther(HASH)).toBe('told');
    await see(NEXT + 3 * HOUR, main(), hiscores);
    expect(watch.isOther(HASH)).toBe(false);
  });

  // The skills are turned off in the plugin, so the total of the hiscores alone does not decide.
  it('is not undone by hiscores that leave it open', async () => {
    const hiscores = said(NEXT + HOUR, 62 * M);
    await see(NEXT, { xp: 62 * M });
    expect(await watch.claim(HASH)).toBe(true);
    await see(NEXT + 2 * HOUR, league({ xp: 81 * M, skills: null, offers: [buying(9)] }), hiscores);
    expect(watch.isOther(HASH)).toBe('guessed');
    expect(await offers()).toEqual([]);
  });

  it('waits for the snapshot that is being gone through, and goes by that one', async () => {
    const seen = see(NEXT, main({ offers: [buying(3)] }));
    const claimed = watch.claim(HASH);
    await seen;
    expect(await claimed).toBe(true);
    expect(await offers()).toHaveLength(1);
  });

  it('is of the last snapshot that says its experience', async () => {
    await see(NEXT, main({ offers: [buying(3)] }));
    await see(NEXT + 5 * SECOND, main({ xp: null, skills: null, offers: null }));
    expect(await watch.claim(HASH)).toBe(true);
    expect((await useOf()).save).toMatchObject({ xp: 60 * M });
    expect(await offers()).toHaveLength(1);
  });
});

// The hiscores of the main game tell what the account has at least.
describe('another save, by the hiscores', () => {
  const [M, FIGHT] = [1_000_000, { fighting: true }];
  const days = async () => (await useOf()).fights;

  it('is known when it is the first one ever seen', async () => {
    await see(T0, { xp: 3 * M, world: LEAGUE, ...FIGHT, offers: [buying(3)] }, said(T0 - MINUTE, 150 * M));
    expect([await days(), await offers()]).toEqual([[], []]);
    await see(T0 + HOUR, { xp: 150 * M, ...FIGHT }, said(T0 - MINUTE, 150 * M));
    expect(await useOf()).toMatchObject({ fights: [TODAY], save: { xp: 150 * M, day: TODAY, other: null, otherDay: null } });
  });

  // GearScape is opened after a League was played, or long before the account went on elsewhere.
  it('is not looked for in a snapshot from before they answered that has less: nothing is written, whatever is known', async () => {
    const league = { xp: 3 * M, world: LEAGUE, ...FIGHT, worn: [BOW], offers: [buying(3)] };
    await see(T0, league, { sections: { bank: container(T0, TORSO) }, ...said(T0 + SECOND, 150 * M) });
    expect(await fs.readdir(dir)).toEqual([]);
    // What the plugin goes on giving of its bank is not taken for the account's.
    await see(T0 + HOUR, { xp: 150 * M, bankIsLive: false }, { sections: { bank: container(T0, TORSO) }, ...said(T0 + SECOND, 150 * M) });
    expect(Object.keys((await useOf()).items)).toEqual([String(WHIP)]);
    restart();
    const [use, book] = [await useOf(), await files.book.get(MAIN)];
    await see(T0 + 2 * HOUR, league, said(T0 + 3 * HOUR, 150 * M));
    expect([await useOf(), await files.book.get(MAIN)]).toEqual([use, book]);
  });

  // They were asked as the player logged out, and know what was gained since the file was read.
  it('is not made of the last seconds before a logout', async () => {
    await see(T0, { xp: 150 * M });
    await see(T0 + 5 * SECOND, { xp: 150 * M + 80, offers: [buying(3)] }, said(T0 + 6 * SECOND, 150 * M + 200));
    expect(await offers()).toHaveLength(1);
    expect(watch.isOther(HASH)).toBe(false);
  });

  it('is told by what is known of the account where they were asked and gave nothing', async () => {
    await see(T0, { offers: [buying(3)] });
    restart();
    await see(T0 + HOUR, { offers: [buying(4)] });
    await see(T0 + HOUR + 5 * SECOND, { xp: 5 * M, world: LEAGUE, ...FIGHT });
    expect(await offers()).toMatchObject([{ done: 4 }]);
    expect(await useOf()).toMatchObject({ fights: [], save: { xp: XP, other: 5 * M } });
  });

  it('does not keep the account out that has far more than the League seen first', async () => {
    await see(T0 - 24 * HOUR, { xp: 3 * M, world: LEAGUE });
    await see(T0, { xp: 150 * M, ...FIGHT });
    expect(await useOf()).toMatchObject({ fights: [TODAY], save: { xp: 150 * M, day: TODAY } });
  });

  it('does not keep the account out that has less than the League seen first', async () => {
    const hiscores = said(T0 + SECOND, 59_900_000);
    await see(T0 - 24 * HOUR, { xp: 100 * M, world: LEAGUE });
    restart();
    await see(T0, { xp: 60 * M, ...FIGHT });
    expect((await useOf()).save).toMatchObject({ xp: 100 * M, day: YESTERDAY, other: 60 * M, otherDay: TODAY });
    // What was made of that snapshot is judged anew with the next one, in the same world, and the League is the other save
    // from then on.
    await see(T0 + 5 * SECOND, { xp: 60 * M + 1000, ...FIGHT }, hiscores);
    expect(await useOf()).toMatchObject({ fights: [TODAY], save: { xp: 60 * M + 1000, day: TODAY, other: 100 * M, otherDay: YESTERDAY } });
    await see(T0 + HOUR, { xp: 101 * M, world: LEAGUE, worn: [BOW] }, hiscores);
    expect(Object.keys((await useOf()).items)).toEqual([String(WHIP)]);
  });

  it('is not judged anew again and again', async () => {
    const hiscores = said(T0 + SECOND, 60 * M);
    await see(T0, { xp: 60 * M });
    await see(T0 + 5 * SECOND, { xp: 60 * M }, hiscores);
    await see(T0 + HOUR, { xp: 5 * M, world: LEAGUE }, hiscores);
    await see(T0 + 2 * HOUR, { xp: 60 * M }, hiscores);
    expect((await useOf()).save).toEqual({ xp: 60 * M, day: TODAY, skills: null, other: 5 * M, otherDay: TODAY });
  });

  // Without them and without the skills the League is told from the account by its last total alone, and may be mistaken.
  it('is not made of the account for longer than until the player logs in again', async () => {
    const hiscores = said(T0 - HOUR, 150 * M);
    const at = (minutes, xp, more = hiscores) => see(T0 + minutes * MINUTE, { xp, ...FIGHT }, more);
    await at(0, 150 * M);
    await see(T0 + MINUTE, { xp: 151 * M, world: LEAGUE }, hiscores);
    await at(10, 150_500_000);
    restart();
    // On mobile the account passed the League, which it is nearer to now. It stays in one world.
    await at(60, 151_100_000);
    await at(61, 151_200_000);
    expect(watch.isOther(HASH)).toBe('guessed');
    // It logged out, and they know it. A moment later it is back in the same world.
    await at(80, 151_300_000, said(T0 + 75 * MINUTE, 151_200_000));
    expect(watch.isOther(HASH)).toBe(false);
  });
});

// The notes of the Grand Exchange offers keep it beside what was seen (main/exchange/notes.js).
describe('onSettled', () => {
  const M = 1_000_000;
  let settled;
  beforeEach(() => {
    settled = [];
    watch = createGearWatch({ files, isGear: async () => gear, isOn: () => on, isKnown: (id) => known.has(id), onSettled: (...given) => settled.push(given) });
  });

  it('is told whose save each snapshot is of, and who said so', async () => {
    const hiscores = said(T0, XP, { attack: XP });
    await see(T0);
    await see(T0 + HOUR, { xp: 5 * M, world: LEAGUE, skills: { attack: 5 * M } }, hiscores);
    await see(T0 + 2 * HOUR, { skills: { attack: XP } }, hiscores);
    expect(settled).toEqual([
      [HASH, { at: T0, own: true, by: 'guess' }],
      [HASH, { at: T0 + HOUR, own: false, by: 'hiscores' }],
      [HASH, { at: T0 + 2 * HOUR, own: true, by: 'hiscores' }],
    ]);
  });

  it('is told that the player said so', async () => {
    await see(T0, { xp: 80 * M });
    await see(T0 + HOUR, { xp: 60 * M });
    await watch.claim(HASH);
    expect(settled.slice(1)).toEqual([[HASH, { at: T0 + HOUR, own: false, by: 'guess' }], [HASH, { at: T0 + HOUR, own: true, by: 'player' }]]);
  });

  it('is told nothing where nobody can tell, and all the same while the item data is not there', async () => {
    await see(T0, { xp: null });
    await see(T0 + SECOND, { xp: 3 * M }, said(T0 + HOUR, XP));
    expect(settled).toEqual([]);
    gear = null;
    await see(T0 + 2 * SECOND);
    expect(settled).toEqual([[HASH, { at: T0 + 2 * SECOND, own: true, by: 'guess' }]]);
  });

  it('has to be a function', () => {
    expect(() => createGearWatch({ files, isGear: async () => gear, isOn: () => on, isKnown: () => true, onSettled: 5 })).toThrow(TypeError);
  });
});

describe('isOther', () => {
  it('says whether the newest snapshot was taken for another save, by what is remembered', async () => {
    expect(watch.isOther(HASH)).toBe(false);
    await see(T0);
    expect(watch.isOther(HASH)).toBe(false);
    await see(T0 + HOUR, { xp: 5, world: LEAGUE });
    expect([watch.isOther(HASH), watch.isOther(IRON.id)]).toEqual(['guessed', false]);
    // One without experience says nothing of it.
    await see(T0 + HOUR + SECOND, { xp: null, world: LEAGUE });
    expect(watch.isOther(HASH)).toBe('guessed');
    await see(T0 + 2 * HOUR);
    expect(watch.isOther(HASH)).toBe(false);
  });

  it('says so where the hiscores told', async () => {
    const hiscores = said(T0 - HOUR, XP);
    await see(T0, { xp: 5, world: LEAGUE }, hiscores);
    expect(watch.isOther(HASH)).toBe('told');
    await see(T0 + HOUR, {}, hiscores);
    expect(watch.isOther(HASH)).toBe(false);
  });

  it('knows nothing of the run before', async () => {
    await see(T0);
    await see(T0 + HOUR, { xp: 5, world: LEAGUE });
    restart();
    expect(watch.isOther(HASH)).toBe(false);
  });
});

describe('what it costs', () => {
  const sections = { bank: container(T0, BOW, LOBSTER), equipment: container(T0, WHIP) };

  it('writes and reads no file while nothing is new', async () => {
    await see(T0, { offers: [buying(3)], fighting: true }, { sections });
    forgetWrites();
    const read = vi.spyOn(fs, 'readFile');
    for (let i = 1; i <= 50; i += 1) await see(T0 + i * 5 * SECOND, { offers: [buying(3)], fighting: true, xp: XP + i * 1000 }, { sections });
    expect(written()).toEqual([]);
    expect(read).not.toHaveBeenCalled();
  });

  it('writes the one file that changed', async () => {
    await see(T0, { offers: [buying(3)] }, { sections });
    forgetWrites();
    await see(T0 + 5 * SECOND, { offers: [buying(4)] }, { sections });
    expect(written()).toEqual([`portfolio/${HASH}.json.bak`, `portfolio/${HASH}.json`]);
    forgetWrites();
    await see(T0 + 10 * SECOND, { offers: [buying(4)], fighting: true }, { sections });
    expect(written()).toEqual([`gear-use/${HASH}.json.bak`, `gear-use/${HASH}.json`]);
  });

  it('writes the experience now and then alone, and with whatever else is written', async () => {
    await see(T0);
    forgetWrites();
    await see(T0 + 5 * SECOND, { xp: XP + 99_999 });
    expect(written()).toEqual([]);
    await see(T0 + 10 * SECOND, { xp: XP + 100_000 });
    expect((await useOf()).save.xp).toBe(XP + 100_000);
    await see(T0 + 15 * SECOND, { xp: XP + 100_001 });
    expect((await useOf()).save.xp).toBe(XP + 100_000);
    await see(T0 + 20 * SECOND, { xp: XP + 100_002, fighting: true });
    expect((await useOf()).save.xp).toBe(XP + 100_002);
    // The day either save was last read counts for as much.
    await see(T0 + 24 * HOUR, { xp: XP + 100_003, worn: null });
    expect((await useOf()).save).toEqual({ xp: XP + 100_003, day: '2026-12-21', skills: null, other: null, otherDay: null });
    await see(T0 + 25 * HOUR, { xp: 5, world: LEAGUE });
    forgetWrites();
    await see(T0 + 26 * HOUR, { xp: 6, world: LEAGUE });
    expect(written()).toEqual([]);
    await see(T0 + 48 * HOUR, { xp: 7, world: LEAGUE });
    expect((await useOf()).save).toMatchObject({ other: 7, otherDay: '2026-12-22' });
  });

  it('asks nothing of the item data for another save', async () => {
    const isGear = vi.fn(async () => gear);
    watch = createGearWatch({ files, isGear, isOn: () => on, isKnown: () => true });
    await see(T0);
    await see(T0 + HOUR, { xp: 5, world: LEAGUE });
    expect(isGear).toHaveBeenCalledTimes(1);
  });
});

describe('a file that cannot be used', () => {
  it('is forgotten quietly, does not stop the other one, and is written by the next snapshot', async () => {
    const { writeJsonAtomic: real } = await vi.importActual('../../../src/main/jsonFile.js');
    await see(T0);
    await see(T0 + 60 * SECOND);
    vi.mocked(writeJsonAtomic).mockImplementation(async (file, value) => {
      if (file.includes('portfolio')) throw fsError('ENOSPC');
      return real(file, value);
    });
    await see(T0 + 65 * SECOND, { offers: [buying(3)], fighting: true });
    expect(await offers()).toEqual([]);
    expect((await useOf()).fights).toEqual([TODAY]);

    vi.mocked(writeJsonAtomic).mockImplementation(real);
    await see(T0 + 70 * SECOND, { offers: [buying(3)], fighting: true });
    // It was watched without a gap all the same.
    expect(await offers()).toMatchObject([{ done: 3, begun: true }]);
  });

  it('does not make an offer one that was seen to begin, when no write went through before', async () => {
    const { writeJsonAtomic: real } = await vi.importActual('../../../src/main/jsonFile.js');
    vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('EPERM'));
    for (const seconds of [0, 30, 60]) await see(T0 + seconds * SECOND, { offers: [buying(3)] });
    vi.mocked(writeJsonAtomic).mockImplementation(real);
    await see(T0 + 65 * SECOND, { offers: [buying(3)] });
    expect(await offers()).toMatchObject([{ begun: false }]);
  });

  it('is left alone when it is of a newer version', async () => {
    const text = JSON.stringify({ version: 2, accountId: HASH, ...emptyBook() });
    await fs.mkdir(path.join(dir, 'portfolio'));
    await fs.writeFile(path.join(dir, 'portfolio', `${HASH}.json`), text);
    await see(T0, { offers: [buying(3)] });
    expect(await fs.readFile(path.join(dir, 'portfolio', `${HASH}.json`), 'utf8')).toBe(text);
    expect((await useOf()).days).toEqual([TODAY]);
  });

  it('keeps the offers waiting while it cannot be told whose save it is', async () => {
    await see(T0);
    restart();
    const read = vi.spyOn(fs, 'readFile').mockRejectedValue(fsError('EBUSY'));
    await see(T0 + HOUR, { xp: 5, world: LEAGUE, offers: [buying(3)] });
    read.mockRestore();
    expect(await offers()).toEqual([]);
    await see(T0 + HOUR + 5 * SECOND, { offers: [buying(4)] });
    expect(await offers()).toMatchObject([{ done: 4 }]);
  });
});

describe('several snapshots at a time', () => {
  // Item data that is a while in coming, for the first who asks.
  function slowGear() {
    let release;
    const held = new Promise((resolve) => { release = () => resolve(isGearId); });
    const isGear = vi.fn(async () => gear).mockImplementationOnce(() => held);
    watch = createGearWatch({ files, isGear, isOn: () => on, isKnown: (id) => known.has(id) });
    return { release, isGear };
  }

  it('are taken one after the other for one account', async () => {
    const { release, isGear } = slowGear();
    const all = [see(T0, { offers: [buying(3)] }), see(T0 + 5 * SECOND, { offers: [buying(5)] }), see(T0 + 10 * SECOND, { offers: [buying(6)] })];
    await vi.waitFor(() => expect(isGear).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(isGear).toHaveBeenCalledTimes(1);
    release();
    await Promise.all(all);
    expect(await offers()).toMatchObject([{ done: 6, at: T0, lastAt: T0 + 10 * SECOND }]);
  });

  it('do not wait for those of another account', async () => {
    const { release, isGear } = slowGear();
    const main = see(T0, { offers: [buying(3)] });
    await vi.waitFor(() => expect(isGear).toHaveBeenCalled()); // it is the first who asks
    await see(T0, { offers: [buying(4)] }, { account: IRON });
    expect(await offers(IRON)).toHaveLength(1);
    release();
    await main;
    expect(await offers()).toHaveLength(1);
  });

  it('go on after a mistake in the code, which whoever called is told of', async () => {
    const isGear = vi.fn(async () => gear).mockRejectedValueOnce(new Error('a mistake'));
    watch = createGearWatch({ files, isGear, isOn: () => on, isKnown: (id) => known.has(id) });
    const failed = see(T0, { offers: [buying(3)] });
    const next = see(T0 + 5 * SECOND, { offers: [buying(3)] });
    await expect(failed).rejects.toThrow('a mistake');
    await next;
    expect(await offers()).toHaveLength(1);
  });

  it('do not hide a mistake that is made while a file is changed', async () => {
    gear = () => { throw new RangeError('a mistake'); };
    await expect(see(T0, { offers: [buying(3)] })).rejects.toThrow(RangeError);
    gear = isGearId;
    await see(T0 + 5 * SECOND, { offers: [buying(3)] });
    expect(await offers()).toHaveLength(1);
  });
});

// The plugin gives an account by name first; RuneLite's config names its number minutes later, and the store then
// folds the one into the other.
describe('an account that was absorbed into another', () => {
  it('is not recorded under the old id by a snapshot that had to wait', async () => {
    let release;
    const isGear = vi.fn(() => new Promise((resolve) => { release = () => resolve(isGearId); }));
    watch = createGearWatch({ files, isGear, isOn: () => on, isKnown: (id) => known.has(id) });
    const late = see(T0, { offers: [buying(3)] }, { account: NAMED });
    await vi.waitFor(() => expect(isGear).toHaveBeenCalled());
    known.delete(NAMED.id);
    release();
    await late;
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('keeps what was recorded under its name, and its offer counts once', async () => {
    const store = createAccountStore(path.join(dir, 'accounts'), { now: () => T0 });
    await store.load();
    watch = createGearWatch({ files, isGear: async () => gear, isOn: () => on, isKnown: (id) => store.get(id) !== null });
    const partial = { rsn: 'Test Main', sections: {} };
    const { account: named } = await store.apply(partial);
    expect(named.id).toBe(NAMED.id);
    await see(T0, { offers: [buying(3)] }, { account: named });
    await see(T0 + 60 * SECOND, { offers: [buying(4)] }, { account: named });

    const { account, absorbedId } = await store.apply({ ...partial, accountHash: HASH });
    expect([account.id, absorbedId]).toEqual([HASH, NAMED.id]);
    await see(T0 + 65 * SECOND, { offers: [buying(5)] }, { account: named }); // read before, told after
    await see(T0 + 70 * SECOND, { offers: [buying(6)] }, { account });

    expect(await offers(account)).toMatchObject([{ done: 6, at: T0, lastAt: T0 + 70 * SECOND }]);
    expect(await useOf(account)).toMatchObject({ days: [TODAY], save: { xp: XP } });
    for (const folder of ['portfolio', 'gear-use']) {
      expect((await fs.readdir(path.join(dir, folder))).filter((name) => name.startsWith('rsn_'))).toEqual([]);
    }
  });
});

describe('setupsOf', () => {
  const VORKATH = [{ name: 'Vorkath', ids: [WHIP, BOW] }];

  it('gives the setups of the newest snapshot, from memory alone', async () => {
    expect(watch.setupsOf(HASH)).toBeNull();
    await see(T0, { setups: VORKATH });
    expect(watch.setupsOf(HASH)).toEqual(VORKATH);
    expect(watch.setupsOf(IRON.id)).toBeNull();
    for (const folder of await fs.readdir(dir)) {
      for (const name of await fs.readdir(path.join(dir, folder))) {
        expect(await fs.readFile(path.join(dir, folder, name), 'utf8')).not.toContain('Vorkath');
      }
    }
    await see(T0 + 5 * SECOND, { setups: [] });
    expect(watch.setupsOf(HASH)).toEqual([]);
    await see(T0 + 10 * SECOND, { setups: null });
    expect(watch.setupsOf(HASH)).toBeNull();
  });

  it('has them at once, whatever else is still to come', async () => {
    gear = null;
    on = false;
    const seen = see(T0, { setups: VORKATH });
    expect(watch.setupsOf(HASH)).toEqual(VORKATH);
    await seen;
  });
});

describe('leftOut', () => {
  it('gives the blocks the newest snapshot has none of, at once and from memory alone', async () => {
    expect(watch.leftOut(HASH)).toBeNull();
    const seen = see(T0, { fighting: null, leftOut: ['combat'] });
    expect(watch.leftOut(HASH)).toEqual(['combat']);
    expect(watch.leftOut(IRON.id)).toBeNull();
    await seen;
    await see(T0 + 5 * SECOND);
    expect(watch.leftOut(HASH)).toEqual([]);
  });
});

describe('a file as the plugin writes it', () => {
  // Snapshots of ten days in five weeks, in a fight each time, with a bow that never leaves the bank.
  async function judged(leave) {
    const fixture = JSON.parse(readFileSync(new URL('../../fixtures/exporter-logged-in.json', import.meta.url), 'utf8'));
    for (const days of [35, 30, 26, 22, 18, 14, 10, 7, 4, 1]) {
      const timestamp = timeOfDay(addDays(TODAY, -days), 'noon');
      const container = (...ids) => ({ loaded: true, fromCache: false, lastSeenTimestamp: timestamp, items: ids.map((id, slot) => ({ slot, id, quantity: 1 })) });
      const json = {
        ...fixture, timestamp, bank: container(BOW), inventory: container(LOBSTER), equipment: container(WHIP),
        combat: { inCombat: true, target: { type: 'npc', id: 415, name: 'Abyssal demon', healthPercent: 50, healthPresent: true }, fightDurationMs: 4000 },
      };
      if (leave) delete json[leave];
      const parsed = parseExporterSnapshot(json);
      await watch.seen({ ...MAIN, sections: parsed.partial.sections }, parsed, { hiscores: null });
    }
    return judgeUse(await useOf(), [BOW], { today: TODAY, idleDays: 30, watching: true, wornOn: null }).state;
  }

  it('lets a piece of gear be called unused when everything was in the files', async () => {
    expect(await judged(null)).toBe('idle');
  });

  it.each(['inventory', 'equipment', 'combat'])('never lets one be called unused without the block %s', async (block) => {
    expect(await judged(block)).toBe('unknown');
    expect(watch.leftOut(HASH)).toEqual([block]);
  });

  it('goes through the parser and the account store into both files', async () => {
    const json = JSON.parse(readFileSync(new URL('../../fixtures/exporter-logged-in.json', import.meta.url), 'utf8'));
    const DEFENDER = 12954;
    gear = (id) => id === DEFENDER || id === WHIP;
    Object.assign(json, {
      grandExchange: {
        loaded: true,
        activeCount: 1,
        offers: [{ slot: 1, state: 'BOUGHT', itemId: WHIP, itemName: 'Abyssal whip', listedPrice: 1_500_000, marketPrice: 1_450_000, totalQuantity: 1, completedQuantity: 1, remainingQuantity: 0, spent: 1_440_000 }],
      },
      combat: { inCombat: true, target: { type: 'npc', id: 415, name: 'Abyssal demon', healthPercent: 50, healthPresent: true }, fightDurationMs: 4000 },
    });
    const parsed = parseExporterSnapshot(json);
    const store = createAccountStore(path.join(dir, 'accounts'), { now: () => parsed.timestamp });
    await store.load();
    const { account } = await store.apply({ ...parsed.partial, accountHash: HASH });
    await watch.seen(account, parsed, { hiscores: null });

    expect(await offers(account)).toMatchObject([{ slot: 1, side: 'buy', itemId: WHIP, done: 1, spent: 1_440_000, state: 'finished' }]);
    const day = dayOf(json.timestamp);
    expect(await useOf(account)).toEqual({
      days: [day],
      fights: [day],
      bankDays: [dayOf(json.bank.lastSeenTimestamp)],
      items: {
        [DEFENDER]: { first: day, gone: null, banked: null, worn: [day], fight: [day], carried: [] },
        [WHIP]: { first: day, gone: null, banked: dayOf(json.bank.lastSeenTimestamp), worn: [], fight: [], carried: [] }, // in the bank
      },
      told: {},
      save: { xp: 29432116, day, skills: parsed.live.skills, other: null, otherDay: null },
    });
  });
});
