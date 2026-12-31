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
// What the judge said of it (main/sync/judge.js): the account's own save, always in one market, unless told otherwise.
const FIRST = { id: 'p1', since: null };
const verdictOf = (account, over = {}) =>
  ({ use: 'take', why: null, accountId: account.id, partial: { sections: {} }, own: true, period: FIRST, strangeAt: 0, leftOut: [], ...over });
const REFUSED = { use: 'refuse', why: 'other-mode', partial: null, own: false };
const HELD = { use: 'hold', why: 'two-names', partial: null, own: false };
const see = (at, live, { account = MAIN, sections = {}, ...verdict } = {}) => watch.seen({ ...account, sections }, snapshot(at, live), verdictOf(account, verdict));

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
    // Nor need anybody be told of what it finds.
    for (const name of ['onCut', 'onWatched', 'onSeen']) {
      expect(() => createGearWatch({ ...parts, [name]: () => {} })).not.toThrow();
      expect(() => createGearWatch({ ...parts, [name]: 5 }), name).toThrow(TypeError);
    }
  });

  // Whose save a snapshot is of has one judge for the whole app, and it is not this one.
  it('is asked for nothing else than what the snapshots showed', () => {
    expect(Object.keys(watch).sort()).toEqual(['leftOut', 'seen', 'setupsOf', 'slotsOf']);
  });

  it('has the filled slots of the newest look, also what is only asked for yet, and nothing before one', async () => {
    expect(watch.slotsOf(MAIN.id)).toBeNull();
    await see(T0, { offers: [buying(0)] });
    expect(watch.slotsOf(MAIN.id)).toEqual([expect.objectContaining({ itemId: WHIP, done: 0, total: 10 })]);
    expect(await offers()).toEqual([]);
    expect(watch.slotsOf(IRON.id)).toBeNull();
  });

  it('tells of a look that brought something, once it is written, and of no other', async () => {
    const told = [];
    watch = createGearWatch({
      files, isGear: async () => gear, isOn: () => on, isKnown: (id) => known.has(id),
      onSeen: async (account) => told.push([account.id, watch.slotsOf(account.id).map(({ done }) => done)]),
    });
    await see(T0, { offers: [] });
    told.length = 0;
    await see(T0 + MINUTE, { offers: [buying(0)] });
    await see(T0 + 2 * MINUTE, { offers: [buying(0)] });
    await see(T0 + 3 * MINUTE, { offers: [buying(4)] });
    await see(T0 + 4 * MINUTE, { offers: [buying(4)] });
    expect(told).toEqual([[MAIN.id, [0]], [MAIN.id, [4]]]);
    expect((await offers()).map(({ done }) => done)).toEqual([4]);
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
      save: null,
    });
  });

  it('writes an offer down with the time of the snapshot, of gear and of anything else', async () => {
    await see(T0, { offers: [buying(3), buying(5, { slot: 1, itemId: LOBSTER })] });
    expect(await offers()).toEqual([
      expect.objectContaining({ slot: 0, itemId: WHIP, done: 3, spent: 6_000_000, at: T0, begun: false, inSlot: true }),
      expect.objectContaining({ slot: 1, itemId: LOBSTER, done: 5, at: T0, begun: false, inSlot: true }),
    ]);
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
      expect(await offers()).toMatchObject([...ONCE, { slot: 5, itemId: LOBSTER, done: 1, inSlot: true }]);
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
        () => see(T0 + 24 * SECOND, { world: 345, xp: 5_000_000 }, REFUSED),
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
    expect(await fs.readdir(dir)).toEqual(['portfolio']);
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

// A League has the same name and writes to the same file, and so does whoever takes over a name.
describe('a snapshot that is not taken', () => {
  const strange = { world: 345, xp: 5_000_000, worn: [BOW], offers: [buying(7, { slot: 3, itemId: BOW })], fighting: true };

  it.each([['refused', REFUSED], ['held', HELD]])('is written down nowhere where it was %s', async (_label, verdict) => {
    await see(T0, { offers: [buying(3)] });
    const [book, use] = [await files.book.get(MAIN), await useOf()];
    forgetWrites();
    await see(T0 + HOUR, strange, { sections: { bank: container(T0 + HOUR, TORSO) }, ...verdict });
    expect(await files.book.get(MAIN)).toBe(book);
    expect(await useOf()).toBe(use);
    expect(written()).toEqual([]);
  });

  it.each([['refused', REFUSED], ['held', HELD]])('breaks no offer where it was %s: the same record goes on afterwards', async (_label, verdict) => {
    await see(T0, { offers: [buying(3)] });
    const [{ id }] = await offers();
    await see(T0 + 5 * SECOND, strange, verdict);
    await see(T0 + 10 * SECOND, { offers: [buying(4)] });
    expect(await offers()).toMatchObject([{ id, done: 4, inSlot: true, at: T0 }]);
  });

  // The player logged out and in again between the two, so nothing in the slots follows on what stood there before.
  it('is no snapshot before the next one', async () => {
    await see(T0 - 5 * SECOND);
    await see(T0);
    await see(T0 + 5 * SECOND, strange, REFUSED);
    await see(T0 + 10 * SECOND, { offers: [buying(1)] });
    expect(await offers()).toMatchObject([{ begun: false }]);
    // Nor are empty slots before and after it the end of an offer.
    await see(T0 + 15 * SECOND);
    await see(T0 + 20 * SECOND, strange, HELD);
    await see(T0 + 25 * SECOND);
    expect(await offers()).toMatchObject([{ done: 1, inSlot: true }]);
  });
});

// The plugin goes on giving the bank it saw last, whichever save it was of.
describe('the gear a snapshot holds', () => {
  const items = async () => Object.keys((await useOf()).items).map(Number);

  it('is none from before another save was seen, unless the judge took it', async () => {
    const strangeAt = T0 - HOUR;
    const old = { bank: container(strangeAt, TORSO), equipment: container(T0, WHIP) };
    await see(T0, {}, { sections: old, strangeAt });
    expect(await items()).toEqual([WHIP]);
    expect((await useOf()).bankDays).toEqual([]);
    // The judge took it all the same: the player said that the save is their own.
    await see(T0 + 5 * SECOND, {}, { sections: old, strangeAt, partial: { sections: { bank: old.bank } } });
    expect(await items()).toEqual([WHIP, TORSO]);
    expect((await useOf()).bankDays).toEqual([TODAY]);
  });

  it('is what was read a moment after it', async () => {
    const strangeAt = T0 - HOUR;
    await see(T0, {}, { sections: { bank: container(strangeAt + 1, TORSO) }, strangeAt });
    expect(await items()).toEqual([WHIP, TORSO]);
  });

  // GearScape was closed while the League was played, so it does not know that this bank is of another save. It takes
  // in what lies there, as the page shows it too, but nothing of the account's is lost over it.
  it('is not taken away by a bank that the plugin goes on giving', async () => {
    await see(T0, {}, { sections: { bank: container(T0, TORSO, BOW) } });
    restart();
    const [next, evening] = [T0 + 24 * HOUR, T0 + 32 * HOUR];
    await see(next, { bankIsLive: false }, { sections: { bank: container(next - HOUR, LOBSTER) } });
    expect((await useOf()).items).toMatchObject({ [TORSO]: { first: TODAY, gone: null }, [BOW]: { first: TODAY, gone: null } });
    // The bank itself was opened, and the bow is gone.
    await see(evening, {}, { sections: { bank: container(evening, TORSO) } });
    expect((await useOf()).items).toMatchObject({ [TORSO]: { first: TODAY, gone: null }, [BOW]: { first: TODAY, gone: '2026-12-21' } });
  });

  // The version before told the saves apart by it, and must still find it after a day of this one.
  it('leaves the save the version before wrote as it is', async () => {
    const save = { xp: 60_000_000, day: YESTERDAY, skills: { attack: 40_000_000, magic: 20_000_000 }, other: 5_000_000, otherDay: YESTERDAY };
    await files.use.change(MAIN, (use) => ({ use: { ...use, save } }));
    const [before] = [await useOf()];
    await see(T0, { fighting: true });
    await see(T0 + HOUR, { xp: 5 }, REFUSED);
    expect((await useOf()).days).toEqual([TODAY]);
    expect(JSON.stringify((await useOf()).save)).toBe(JSON.stringify(before.save));
  });
});

// A record of the Grand Exchange is of one market. An offer that runs on while the character moves is two of them.
describe('a period of the character that is another one now', () => {
  const LATER = T0 + HOUR;
  const second = { period: { id: 'p2', since: LATER } };
  let cuts;
  beforeEach(() => {
    cuts = [];
    watch = createGearWatch({
      files, isGear: async () => gear, isOn: () => on, isKnown: (id) => known.has(id), onCut: (account, restId, firstId) => cuts.push([account.id, restId, firstId]),
    });
  });

  it('ends the offers of the one before, and what stands there is a new record', async () => {
    await see(LATER - MINUTE, { offers: [buying(3)] });
    await see(LATER + 5 * SECOND, { offers: [buying(7)] }, second);
    const [first, rest] = await offers();
    expect([first, rest]).toMatchObject([
      { done: 3, state: 'running', inSlot: false, closedAt: LATER + 5 * SECOND }, { done: 7, inSlot: true, begun: false, at: LATER + 5 * SECOND },
    ]);
    expect(cuts).toEqual([[MAIN.id, rest.id, first.id]]);
    // Once, however often it is seen from there on.
    for (const seconds of [10, 15, 400]) await see(LATER + seconds * SECOND, { offers: [buying(8)] }, second);
    expect(await offers()).toMatchObject([{ id: first.id, done: 3 }, { id: rest.id, done: 8, inSlot: true }]);
    expect(cuts).toHaveLength(1);
  });

  // Nobody knows by then what the last look before the move showed.
  it('ends them also where GearScape was started anew in between, and once', async () => {
    await see(LATER - MINUTE, { offers: [buying(3)] });
    restart();
    for (const seconds of [5, 10]) await see(LATER + seconds * SECOND, { offers: [buying(7)] }, second);
    expect(await offers()).toMatchObject([{ done: 3, inSlot: false }, { done: 7, inSlot: true }]);
    restart();
    await see(LATER + HOUR, { offers: [buying(9)] }, second);
    expect(await offers()).toMatchObject([{ done: 3 }, { done: 9 }]);
  });

  it('begins with what was first seen at that very moment, and not a moment before', async () => {
    for (const [at, count] of [[LATER, 1], [LATER - 1, 2]]) {
      await files.book.change(MAIN, () => ({ book: emptyBook() }));
      restart();
      await see(at, { offers: [buying(3)] }, second);
      await see(LATER + 5 * SECOND, { offers: [buying(4)] }, second);
      expect(await offers(), String(at - LATER)).toHaveLength(count);
    }
  });

  it('proves nothing by the empty slots of the one before', async () => {
    await see(LATER - 10 * SECOND);
    await see(LATER - 5 * SECOND);
    await see(LATER, { offers: [buying(1)] }, second);
    expect(await offers()).toMatchObject([{ done: 1, begun: false }]);
  });

  // The slots looked empty for two looks. In the same period a finished offer that comes back then was never collected.
  it('does not open an offer of the one before again', async () => {
    const bought = buying(10, { state: 'finished' });
    await see(LATER - 30 * SECOND, { offers: [bought] });
    for (const seconds of [25, 22]) await see(LATER - seconds * SECOND, { world: 302 });
    await see(LATER, { offers: [bought], world: 302 }, second);
    const [first, rest] = await offers();
    expect([first, rest]).toMatchObject([{ inSlot: false, closedAt: LATER }, { inSlot: true, at: LATER, begun: false }]);
    expect(cuts).toEqual([[MAIN.id, rest.id, first.id]]);
  });

  it('is found by its name where the clock was set back a day, and cuts once more at most', async () => {
    await see(LATER - MINUTE, { offers: [buying(3)] });
    const back = LATER - 24 * HOUR;
    for (const seconds of [0, 5, 10]) await see(back + seconds * SECOND, { offers: [buying(7)] }, second);
    expect(await offers()).toMatchObject([{ done: 3, inSlot: false }, { done: 7, inSlot: true }]);
    // The clock is right again, and that record says that it is older than the period.
    for (const seconds of [0, 5, 10]) await see(LATER + HOUR + seconds * SECOND, { offers: [buying(8)] }, second);
    expect(await offers()).toMatchObject([{ done: 3 }, { done: 7, inSlot: false }, { done: 8, inSlot: true }]);
  });

  it('is looked for again where the first look at it could not be written down', async () => {
    await see(LATER - MINUTE, { offers: [buying(3)] });
    vi.mocked(writeJsonAtomic).mockRejectedValueOnce(fsError('EBUSY'));
    // No time says since when it is: only that it is another one does.
    const other = { period: { id: 'p2', since: null } };
    await see(LATER, { offers: [buying(7)] }, other);
    expect(await offers()).toMatchObject([{ done: 3, inSlot: true }]);
    await see(LATER + 5 * SECOND, { offers: [buying(7)] }, other);
    expect(await offers()).toMatchObject([{ done: 3, inSlot: false }, { done: 7, inSlot: true }]);
  });

  // The first answer to where a character plays holds for all that was seen before it.
  it('is none where none was known before, or where none is known now', async () => {
    await see(T0, { offers: [buying(3)] }, { period: null });
    await see(T0 + 5 * SECOND, { offers: [buying(4)] });
    await see(T0 + 10 * SECOND, { offers: [buying(5)] }, { period: null });
    await see(T0 + 15 * SECOND, { offers: [buying(6)] });
    expect(await offers()).toMatchObject([{ done: 6, at: T0 }]);
    // But one that comes after that is another than the last that was known.
    await see(T0 + 20 * SECOND, { offers: [buying(7)] }, { period: null });
    await see(T0 + 25 * SECOND, { offers: [buying(8)] }, { period: { id: 'p2', since: null } });
    expect(await offers()).toMatchObject([{ done: 7, inSlot: false }, { done: 8, inSlot: true }]);
  });

  it('is of one account alone', async () => {
    await see(T0, { offers: [buying(3)] });
    await see(T0, { offers: [buying(3)] }, { account: IRON, period: { id: 'other', since: null } });
    await see(T0 + 5 * SECOND, { offers: [buying(4)] });
    expect([await offers(), await offers(IRON)]).toMatchObject([[{ done: 4 }], [{ done: 3 }]]);
    expect(cuts).toEqual([]);
  });

  // The pair has to be known before anybody reads the book.
  it('is told of a cut before the book has it', async () => {
    const order = [];
    vi.mocked(writeJsonAtomic).mockImplementation(async () => { order.push('book'); });
    watch = createGearWatch({ files, isGear: async () => gear, isOn: () => false, isKnown: () => true, onCut: () => order.push('cut') });
    await see(LATER - MINUTE, { offers: [buying(3)] });
    order.length = 0;
    await see(LATER, { offers: [buying(7)] }, second);
    expect(order.slice(0, 2)).toEqual(['cut', 'book']);
  });
});

// An offer that was there from before a period would have been seen by then (shared/market/records.js).
describe('the exchange that was watched for ten minutes', () => {
  const RUNNING = { offers: [buying(3)] };
  let told;
  beforeEach(() => {
    told = [];
    watch = createGearWatch({
      files, isGear: async () => gear, isOn: () => on, isKnown: (id) => known.has(id), onWatched: (account, given) => told.push([account.id, given]),
    });
  });
  const lookEvery = async (step, from, until, live = RUNNING, more = {}) => {
    for (let seconds = from; seconds <= until; seconds += step) await see(T0 + seconds * SECOND, live, more);
  };

  it('is told with the time of the look that made it ten, and of which period', async () => {
    await lookEvery(120, 0, 480);
    await see(T0 + 599.999 * SECOND, RUNNING);
    expect(told).toEqual([]);
    await see(T0 + 600 * SECOND, RUNNING);
    expect(told).toEqual([[HASH, { periodId: 'p1', at: T0 + 600 * SECOND }]]);
  });

  // The store passes over a time that says nothing, as one of a wrong clock, so there has to be another one.
  it('is told again after ten more, and not in between', async () => {
    await lookEvery(120, 0, 1080);
    expect(told).toHaveLength(1);
    await see(T0 + 1200 * SECOND, RUNNING);
    expect(told.map(([, { at }]) => at)).toEqual([T0 + 600 * SECOND, T0 + 1200 * SECOND]);
  });

  it('was not watched while every slot was empty, or while nothing was seen for longer than two and a half minutes', async () => {
    await lookEvery(120, 0, 1200, { offers: [] });
    expect(told).toEqual([]);
    await lookEvery(151, 1300, 1300 + 151 * 10);
    expect(told).toEqual([]);
    // Neither the time before an empty look nor that after it is any.
    for (let turn = 0; turn < 25; turn += 1) await see(T0 + HOUR + turn * MINUTE, turn % 2 === 0 ? RUNNING : { offers: [] });
    expect(told).toEqual([]);
  });

  it('is watched on after a while without, and on another world', async () => {
    await lookEvery(100, 0, 300);
    await lookEvery(100, 4000, 4200, { ...RUNNING, world: 302 });
    expect(told).toEqual([]);
    await see(T0 + 4300 * SECOND, RUNNING);
    expect(told).toEqual([[HASH, { periodId: 'p1', at: T0 + 4300 * SECOND }]]);
  });

  it.each([
    ['in another period', { period: { id: 'p2', since: null } }],
    ['by another account', { account: IRON }],
  ])('is counted anew %s', async (_label, more) => {
    await lookEvery(100, 0, 500);
    await lookEvery(100, 600, 1100, RUNNING, more);
    expect(told).toEqual([]);
    await see(T0 + 1200 * SECOND, RUNNING, more);
    expect(told).toHaveLength(1);
  });

  it('is not known by a look that was not taken, not written down, or of no known period, nor by one after it', async () => {
    const { writeJsonAtomic: real } = await vi.importActual('../../../src/main/jsonFile.js');
    const between = [
      (at) => see(at, RUNNING, REFUSED),
      async (at) => {
        gear = null;
        await see(at, RUNNING);
        gear = isGearId;
      },
      async (at) => {
        vi.mocked(writeJsonAtomic).mockRejectedValue(fsError('EPERM'));
        await see(at, { offers: [buying(4)] });
        vi.mocked(writeJsonAtomic).mockImplementation(real);
      },
      (at) => see(at, RUNNING, { period: null }),
    ];
    for (const [index, work] of between.entries()) {
      const start = T0 + index * 24 * HOUR;
      restart();
      told.length = 0;
      watch = createGearWatch({
        files, isGear: async () => gear, isOn: () => false, isKnown: (id) => known.has(id), onWatched: (account, given) => told.push([account.id, given]),
      });
      await files.book.change(MAIN, () => ({ book: emptyBook() }));
      for (const seconds of [0, 140, 280, 420, 560]) await see(start + seconds * SECOND, RUNNING);
      await work(start + 590 * SECOND);
      await see(start + 610 * SECOND, RUNNING);
      expect(told, String(index)).toEqual([]);
    }
  });

  it('is told to nobody who then holds it up or breaks it', async () => {
    vi.mocked(console.error).mockImplementation(() => {});
    for (const answer of [() => { throw new Error('a mistake'); }, async () => { throw new Error('a mistake'); }, () => new Promise(() => {})]) {
      watch = createGearWatch({ files, isGear: async () => gear, isOn: () => on, isKnown: () => true, onWatched: answer, onCut: answer });
      await lookEvery(120, 0, 600);
      await see(T0 + 605 * SECOND, { offers: [buying(5)] }, { period: { id: 'p2', since: null } });
      expect((await offers()).at(-1)).toMatchObject({ done: 5 });
      await files.book.change(MAIN, () => ({ book: emptyBook() }));
    }
    await vi.waitFor(() => expect(console.error).toHaveBeenCalledTimes(4));
    expect(vi.mocked(console.error).mock.calls.join(' ')).not.toMatch(/Test Main|4821973650127784531/);
    vi.mocked(console.error).mockClear();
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

  it('asks nothing of the item data for another save', async () => {
    const isGear = vi.fn(async () => gear);
    watch = createGearWatch({ files, isGear, isOn: () => on, isKnown: () => true });
    await see(T0);
    for (const verdict of [REFUSED, HELD]) await see(T0 + HOUR, {}, verdict);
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
    expect(await useOf(account)).toMatchObject({ days: [TODAY] });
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
      await watch.seen({ ...MAIN, sections: parsed.partial.sections }, parsed, verdictOf(MAIN, { partial: parsed.partial }));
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
    await watch.seen(account, parsed, verdictOf(account, { partial: parsed.partial }));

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
      save: null,
    });
  });
});
