// The watcher that notices a new Slayer task (amendment 11.8). It is handed the active account
// after everything that can have changed it and answers with at most one event. What it must
// never do: announce the task the app started with, announce the task of an account that just
// became active, or switch the view for a task that may be minutes old.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSlayerWatch } from '../../src/main/slayerWatch.js';
import { emptyAccount } from '../../src/shared/account.js';
import { checkReason, reason, reasonSentence } from '../../src/shared/setup/reasons.js';
import { HOSTILE } from '../renderer/views/samples.js';

const AT = Date.UTC(2026, 9, 14, 12, 0, 0);
const MAIN = '4821190337705318402';
const IRON = '-7300125546018823941';

// An account whose Slayer section holds `value` as `source` wrote it; without a value it has none.
function account(id, value, source = 'exporter') {
  const built = emptyAccount(id, id === MAIN ? 'Test Main' : 'Iron Tester');
  if (value !== undefined) {
    built.sections.slayer = { value: { task: null, amount: null, initialAmount: null, bossName: null, ...value }, at: AT, source };
  }
  return built;
}

const task = (name, amount, more = {}) => ({ task: name, amount, initialAmount: amount, ...more });
const NO_TASK = { task: null, amount: null };
// The sync state as far as the watcher reads it.
const cycles = (count) => ({ activeId: MAIN, cycles: count });

function setUp({ slayerAutoOpen = true } = {}) {
  const settings = { slayerAutoOpen };
  const sent = [];
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  const watch = createSlayerWatch({
    settings: { get: () => ({ ...settings }) },
    emit: (event, payload) => sent.push({ event, payload }),
  });
  return {
    watch,
    settings,
    sent,
    info,
    payloads: () => sent.map((entry) => entry.payload),
    // Observes an account of MAIN in a session whose first cycle is done.
    see: (value, source) => watch.observe(account(MAIN, value, source), cycles(1)),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createSlayerWatch: the baseline', () => {
  it('watch: nothing is sent before the first cycle of the session', () => {
    const { watch, sent, info } = setUp();

    watch.observe(account(MAIN, task('Trolls', 60)), cycles(0));
    watch.observe(account(MAIN, task('Blue Dragons', 120)), cycles(0));
    watch.observe(account(MAIN, NO_TASK), cycles(0));

    expect(sent).toEqual([]);
    expect(info).not.toHaveBeenCalled();
  });

  it('watch: the first value after the first cycle is the baseline', () => {
    const { watch, sent, payloads } = setUp();

    // What the account file held from yesterday, seen before the files were read.
    watch.observe(account(MAIN, task('Trolls', 60)), cycles(0));
    // What the first cycle read: not compared with yesterday.
    watch.observe(account(MAIN, task('Blue Dragons', 120)), cycles(1));
    expect(sent).toEqual([]);

    watch.observe(account(MAIN, task('Kalphite', 150)), cycles(1));
    expect(payloads()).toMatchObject([{ kind: 'new', task: { name: 'Kalphite', amount: 150 }, previous: { name: 'Blue Dragons' } }]);
  });

  it('watch: the first value after another account became active is the baseline', () => {
    const { watch, sent, payloads } = setUp();
    watch.observe(account(MAIN, task('Trolls', 60)), cycles(3));

    // Another account, on another task, and then on to its next one.
    watch.observe(account(IRON, task('Blue Dragons', 120)), cycles(3));
    expect(sent).toEqual([]);
    watch.observe(account(IRON, task('Kalphite', 150)), cycles(3));
    expect(payloads()).toMatchObject([{ accountId: IRON, kind: 'new', previous: { name: 'Blue Dragons' } }]);

    // Back on the first account: what it was on before it left the screen is forgotten.
    watch.observe(account(MAIN, task('Fire Giants', 140)), cycles(4));
    expect(sent).toHaveLength(1);
    watch.observe(account(MAIN, task('Fire Giants', 139)), cycles(4));
    expect(sent).toHaveLength(1);
  });

  it('watch: no active account forgets the baseline', () => {
    const { watch, sent, see } = setUp();
    see(task('Trolls', 60));

    for (const none of [null, undefined]) {
      watch.observe(none, cycles(2));
      see(task('Blue Dragons', 120));
      expect(sent, String(none)).toEqual([]);
    }
  });

  it('watch: an account without a Slayer section has no baseline until one is read', () => {
    const { sent, see, payloads } = setUp();

    see(undefined);
    // The first section that is read: nothing says that the task is new.
    see(task('Trolls', 60));
    expect(sent).toEqual([]);

    see(task('Blue Dragons', 120));
    expect(payloads()).toMatchObject([{ kind: 'new', previous: { name: 'Trolls' } }]);
  });

  it('watch: a sync state without a count of cycles is one before the first cycle', () => {
    const { watch, sent } = setUp();

    for (const state of [undefined, null, {}, { cycles: null }, { cycles: '1' }, { cycles: -1 }]) {
      watch.observe(account(MAIN, task('Trolls', 60)), state);
      watch.observe(account(MAIN, task('Blue Dragons', 120)), state);
    }

    expect(sent).toEqual([]);
  });
});

describe('createSlayerWatch: a new task', () => {
  it('watch: a new task from the exporter asks for the Slayer view', () => {
    const { sent, see } = setUp();
    see(task('Trolls', 2, { initialAmount: 60 }));

    see(task('Blue Dragons', 120, { master: 'Duradel', location: 'Taverley Dungeon' }));

    expect(sent).toEqual([{
      event: 'slayer-task-changed',
      payload: {
        accountId: MAIN,
        kind: 'new',
        task: { name: 'Blue Dragons', amount: 120 },
        previous: { name: 'Trolls' },
        canLag: false,
        open: true,
        reasons: [reason('SLAYER_TASK_CHANGED', { task: 'Blue Dragons', amount: 120 })],
      },
    }]);
    expect(reasonSentence(sent[0].payload.reasons[0])).toBe('New Slayer task: 120 Blue Dragons.');
  });

  it('watch: a first task after none has no previous task', () => {
    const { see, payloads } = setUp();
    see(NO_TASK);

    see(task('Trolls', 60));

    expect(payloads()).toMatchObject([{ kind: 'new', task: { name: 'Trolls', amount: 60 }, previous: null, open: true }]);
  });

  it('watch: a new task from the RuneLite config never asks for the view and carries the sentence about the delay', () => {
    const { see, payloads } = setUp({ slayerAutoOpen: true });
    see(task('Trolls', 2), 'runelite');

    see(task('Blue dragons', 120), 'runelite');

    expect(payloads()).toEqual([{
      accountId: MAIN,
      kind: 'new',
      task: { name: 'Blue dragons', amount: 120 },
      previous: { name: 'Trolls' },
      canLag: true,
      open: false,
      reasons: [reason('SLAYER_TASK_CHANGED', { task: 'Blue dragons', amount: 120 }), reason('SLAYER_LAG')],
    }]);
    expect(payloads()[0].reasons.map((entry) => reasonSentence(entry))).toEqual([
      'New Slayer task: 120 Blue dragons.',
      'Without the Account Data Exporter plugin a new task can show up to five minutes late.',
    ]);
  });

  it('watch: with slayerAutoOpen off nothing asks for the view', () => {
    const { settings, see, payloads } = setUp({ slayerAutoOpen: false });
    see(task('Trolls', 2));

    see(task('Blue Dragons', 120));
    see(task('Kalphite', 150), 'runelite');
    expect(payloads().map((payload) => [payload.kind, payload.canLag, payload.open])).toEqual([['new', false, false], ['new', true, false]]);

    // The setting is read when the task changes, so a switch in the Settings view counts at once.
    settings.slayerAutoOpen = true;
    see(task('Fire Giants', 140));
    expect(payloads().at(-1)).toMatchObject({ kind: 'new', open: true });
    // Only the stored yes opens the view.
    for (const notYes of [undefined, null, 'true', 1]) {
      settings.slayerAutoOpen = notYes;
      see(task(`Task ${String(notYes)}`, 10));
      expect(payloads().at(-1), String(notYes)).toMatchObject({ kind: 'new', open: false });
    }
  });

  it('watch: a new amount on the same task sends nothing', () => {
    const { sent, see } = setUp();
    see(task('Trolls', 60));

    for (const amount of [59, 58, 58, 31, 1]) see(task('Trolls', amount, { initialAmount: 60 }));
    // The amount is not known for a moment: still the same task.
    see(task('Trolls', null));
    see(task('Trolls', 1));

    expect(sent).toEqual([]);
  });

  it('watch: the same task with a higher amount is a new task', () => {
    const { see, payloads } = setUp();
    see(task('Trolls', 60));
    see(task('Trolls', 1, { initialAmount: 60 }));

    // The state "no task" between the two assignments was never seen.
    see(task('Trolls', 130));

    expect(payloads()).toEqual([{
      accountId: MAIN,
      kind: 'new',
      task: { name: 'Trolls', amount: 130 },
      previous: { name: 'Trolls' },
      canLag: false,
      open: true,
      reasons: [reason('SLAYER_TASK_CHANGED', { task: 'Trolls', amount: 130 })],
    }]);
    // And it is the baseline now.
    see(task('Trolls', 129, { initialAmount: 130 }));
    expect(payloads()).toHaveLength(1);
  });

  it('watch: a swap of the source within one task sends nothing', () => {
    const boss = setUp();
    boss.see(task('Vorkath', 40), 'runelite');
    boss.see(task('Boss', 38, { bossName: 'Vorkath' }), 'exporter');
    boss.see(task('Vorkath', 38), 'runelite');
    expect(boss.sent).toEqual([]);

    const dragons = setUp();
    dragons.see(task('Blue dragons', 120), 'runelite');
    dragons.see(task('Blue Dragons', 117, { master: 'Duradel' }), 'exporter');
    dragons.see(task('Blue dragons', 117), 'runelite');
    expect(dragons.sent).toEqual([]);
  });

  it('watch: "Boss" without its boss, then the boss named, is one new task', () => {
    const { sent, see, payloads } = setUp();
    see(task('Trolls', 4, { initialAmount: 60 }));

    // The exporter's file as it is before the game's tables are at hand.
    see(task('Boss', 35));
    expect(sent).toEqual([]);
    see(task('Boss', 35, { bossName: 'Zulrah' }));

    expect(payloads()).toEqual([{
      accountId: MAIN,
      kind: 'new',
      task: { name: 'Zulrah', amount: 35 },
      previous: { name: 'Trolls' },
      canLag: false,
      open: true,
      reasons: [reason('SLAYER_TASK_CHANGED', { task: 'Zulrah', amount: 35 })],
    }]);
    see(task('Boss', 34, { bossName: 'Zulrah' }));
    expect(sent).toHaveLength(1);
  });

  it('watch: a section that goes missing changes nothing, and the task before it stays the baseline', () => {
    const { sent, see, payloads } = setUp();
    see(task('Trolls', 60));

    see(undefined);
    see(task('Trolls', 59));
    expect(sent).toEqual([]);

    see(undefined);
    see(NO_TASK);
    expect(payloads()).toMatchObject([{ kind: 'done', previous: { name: 'Trolls' } }]);
  });

  it('watch: a boss name left over beside another task is not announced as the boss', () => {
    const { see, payloads } = setUp();
    see(task('Boss', 3, { bossName: 'Vorkath' }));

    see(task('Blue Dragons', 120, { bossName: 'Vorkath' }));

    expect(payloads()).toMatchObject([{ kind: 'new', task: { name: 'Blue Dragons', amount: 120 }, previous: { name: 'Vorkath' } }]);
  });

  it('watch: a task without a known amount has the sentence without one', () => {
    const { see, payloads } = setUp();
    see(NO_TASK);

    see(task('Trolls', null));

    const [payload] = payloads();
    expect(payload).toMatchObject({ kind: 'new', task: { name: 'Trolls', amount: null } });
    expect(payload.reasons).toEqual([reason('SLAYER_TASK_CHANGED', { task: 'Trolls' })]);
    expect(reasonSentence(payload.reasons[0])).toBe('New Slayer task: Trolls.');
  });
});

describe('createSlayerWatch: a finished task', () => {
  it('watch: a finished task sends SLAYER_TASK_DONE and never asks for the view', () => {
    const { see, payloads } = setUp({ slayerAutoOpen: true });
    see(task('Trolls', 1, { initialAmount: 60 }));

    see(NO_TASK);

    expect(payloads()).toEqual([{
      accountId: MAIN,
      kind: 'done',
      task: null,
      previous: { name: 'Trolls' },
      canLag: false,
      open: false,
      reasons: [reason('SLAYER_TASK_DONE', { task: 'Trolls' })],
    }]);
    expect(reasonSentence(payloads()[0].reasons[0])).toBe('Slayer task finished: Trolls.');

    // Said once; no task after no task is nothing.
    see(NO_TASK);
    see(task('Trolls', 0));
    expect(payloads()).toHaveLength(1);
  });

  it('watch: a task finished by the RuneLite config says nothing of a delay', () => {
    const { see, payloads } = setUp();
    see(task('Trolls', 1), 'runelite');

    // The amount 0 beside the name is how a finished task can stand in a file.
    see(task('Trolls', 0), 'runelite');

    expect(payloads()).toEqual([{
      accountId: MAIN,
      kind: 'done',
      task: null,
      previous: { name: 'Trolls' },
      canLag: true,
      open: false,
      reasons: [reason('SLAYER_TASK_DONE', { task: 'Trolls' })],
    }]);
  });
});

describe('createSlayerWatch: what leaves it', () => {
  it('watch: every event is logged in one line that names neither the task nor the account', () => {
    const { info, see, watch } = setUp();
    see(task('Trolls', 2));

    see(task(HOSTILE, 120));
    see(task('Kalphite', 150), 'runelite');
    see(NO_TASK, 'runelite');
    // A source an account file of another version names is text from a file too.
    see(task('Trolls', 60), HOSTILE);
    watch.observe(account(IRON, task('Trolls', 60)), cycles(1));

    expect(info.mock.calls).toEqual([
      ['slayer task change: new, exporter, opens the view'],
      ['slayer task change: new, runelite, does not open the view'],
      ['slayer task change: done, runelite, does not open the view'],
      ['slayer task change: new, another source, does not open the view'],
    ]);
    const logged = info.mock.calls.flat().join('\n');
    for (const secret of [HOSTILE, 'Trolls', 'Kalphite', MAIN, IRON, 'Test Main']) expect(logged, secret).not.toContain(secret);
  });

  it('watch: the payload survives structuredClone, and a task name is at most 80 characters', () => {
    const { see, payloads } = setUp();
    see(task(`${'a'.repeat(300)}`, 4));

    see(task(`  ${'b'.repeat(300)}  `, 120));
    see(NO_TASK);

    const [changed, done] = payloads();
    expect(changed.task.name).toBe('b'.repeat(80));
    expect(changed.previous.name).toBe('a'.repeat(80));
    expect(done.previous.name).toBe('b'.repeat(80));
    for (const payload of [changed, done]) {
      expect(structuredClone(payload)).toEqual(payload);
      expect(JSON.parse(JSON.stringify(payload))).toEqual(payload);
      for (const entry of payload.reasons) expect(checkReason(entry)).toEqual([]);
    }
  });

  it('watch: a hostile task name travels as plain data in the payload', () => {
    const { see, payloads } = setUp();
    see(NO_TASK);

    see(task(HOSTILE, 7));

    expect(payloads()[0].task.name).toBe(HOSTILE);
    // The sentence is text for the html tag to escape, not markup.
    expect(reasonSentence(payloads()[0].reasons[0])).toBe(`New Slayer task: 7 ${HOSTILE}.`);
  });

  it('watch: sends at most one event per call, and none for a call that changes nothing', () => {
    const { sent, see } = setUp();
    see(task('Trolls', 60));

    see(task('Blue Dragons', 120));
    expect(sent).toHaveLength(1);
    // The same account handed over again, as after a sync-status that follows a store change.
    see(task('Blue Dragons', 120));
    see(task('Blue Dragons', 120));
    expect(sent).toHaveLength(1);
  });

  // The watcher is called from inside a sync cycle and from the account store: a window that is
  // closing must break neither, and must not be told again on the next call.
  it('watch: an event sink that throws breaks nothing and is not asked twice', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const emit = vi.fn(() => {
      throw new Error('the window is gone');
    });
    const watch = createSlayerWatch({ settings: { get: () => ({ slayerAutoOpen: true }) }, emit });
    watch.observe(account(MAIN, task('Trolls', 60)), cycles(1));

    expect(() => watch.observe(account(MAIN, task('Blue Dragons', 120)), cycles(1))).not.toThrow();
    watch.observe(account(MAIN, task('Blue Dragons', 120)), cycles(1));

    expect(emit).toHaveBeenCalledTimes(1);
    // Nothing was sent, so the line that says what was sent is not written.
    expect(info).not.toHaveBeenCalled();
    expect(errors.mock.calls).toEqual([['Slayer task change was not delivered:', 'the window is gone']]);
  });

  it('watch: refuses to be built without settings or an event sink', () => {
    expect(() => createSlayerWatch({ settings: { get: () => ({}) } })).toThrow(TypeError);
    expect(() => createSlayerWatch({ emit: () => {} })).toThrow(TypeError);
    expect(() => createSlayerWatch({ settings: {}, emit: () => {} })).toThrow(TypeError);
  });
});
