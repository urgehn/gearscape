// What two moments of the Slayer task say about a change (amendment 11.8): a new task, a
// finished one, or nothing. A moment is the task as currentTask() reads it, so the two ways the
// sources write a boss task are one task, and a boss name the exporter left beside another task
// is not seen.
import { describe, expect, it } from 'vitest';
import { taskChange, taskMoment } from '../../../src/shared/slayer/change.js';

const AT = Date.UTC(2026, 9, 14, 12, 0, 0);

// The Slayer section of an account: the value a source wrote, when, and which source it was.
const section = (value, source = 'exporter') => ({ value: { task: null, amount: null, initialAmount: null, bossName: null, ...value }, at: AT, source });
const moment = (value, source) => taskMoment(section(value, source));
const change = (before, after) => taskChange(moment(before), moment(after));

const NOT_KNOWN = { known: false, key: null, name: null, amount: null };

describe('taskMoment', () => {
  it('taskMoment: no section is not known; a boss task without its boss is not known; no task is known and has no key', () => {
    for (const none of [undefined, null, 'Vorkath', 7, {}, { at: AT, source: 'exporter' }, { value: null, at: AT, source: 'exporter' }, { value: 'Vorkath', at: AT, source: 'exporter' }]) {
      expect(taskMoment(none), JSON.stringify(none)).toMatchObject(NOT_KNOWN);
    }

    // "Boss" alone says that there is a task and not which: it is no task to compare with.
    expect(moment({ task: 'Boss', amount: 35 })).toEqual({ ...NOT_KNOWN, canLag: false });
    expect(moment({ task: 'bosses', amount: 35, bossName: '   ' })).toEqual({ ...NOT_KNOWN, canLag: false });

    expect(moment({ task: null, amount: null })).toEqual({ known: true, key: null, name: null, amount: null, canLag: false });
    // A name left beside an amount of 0 is a finished task.
    expect(moment({ task: 'Trolls', amount: 0 })).toEqual({ known: true, key: null, name: null, amount: null, canLag: false });
    expect(moment({ task: 'Boss', bossName: 'Vorkath', amount: 0 })).toMatchObject({ known: true, key: null });
  });

  it('taskMoment: a task has its key, its name as the account holds it and the amount left', () => {
    expect(moment({ task: ' Blue  Dragons ', amount: 120 })).toEqual({ known: true, key: 'blue dragons', name: 'Blue Dragons', amount: 120, canLag: false });
    expect(moment({ task: 'The Abyssal Sire', amount: 12 })).toMatchObject({ key: 'abyssal sire', name: 'The Abyssal Sire' });
    // An amount that is not known is not 0, and ends nothing.
    expect(moment({ task: 'Trolls', amount: null })).toEqual({ known: true, key: 'trolls', name: 'Trolls', amount: null, canLag: false });
    expect(moment({ task: 'Trolls', amount: '87' })).toMatchObject({ known: true, key: 'trolls', amount: null });
    // A name from a file on the user's disk is of any length; a moment's is not.
    expect(moment({ task: 'x'.repeat(500), amount: 3 }).name).toHaveLength(80);
  });

  it('taskMoment: the exporter\'s boss task has the boss as its key and name', () => {
    expect(moment({ task: 'Boss', bossName: 'Vorkath', amount: 38 })).toEqual({ known: true, key: 'vorkath', name: 'Vorkath', amount: 38, canLag: false });
    expect(moment({ task: 'Vorkath', amount: 38 }, 'runelite')).toEqual({ known: true, key: 'vorkath', name: 'Vorkath', amount: 38, canLag: true });
    // The game writes "The Abyssal Sire" where the hiscores write "Abyssal Sire".
    expect(moment({ task: 'Bosses', bossName: 'The Abyssal Sire', amount: 9 }).key).toBe('abyssal sire');
  });

  it('taskMoment: a boss name beside another task is not the key', () => {
    expect(moment({ task: 'Blue Dragons', bossName: 'Vorkath', amount: 120 })).toEqual({ known: true, key: 'blue dragons', name: 'Blue Dragons', amount: 120, canLag: false });
  });

  it('taskMoment: every source but the exporter can lag', () => {
    expect(moment({ task: 'Trolls', amount: 60 }, 'exporter').canLag).toBe(false);
    expect(moment({ task: 'Trolls', amount: 60 }, 'runelite').canLag).toBe(true);
    // A source this version does not know (an account file of another version) is not the exporter.
    expect(moment({ task: 'Trolls', amount: 60 }, 'somethingElse').canLag).toBe(true);
    expect(moment({ task: null }, 'runelite')).toMatchObject({ known: true, key: null, canLag: true });
    expect(taskMoment(undefined).canLag).toBe(true);
  });

  it('taskMoment: changes nothing of what it is given, and answers the same twice', () => {
    const given = section({ task: 'Boss', bossName: 'Vorkath', amount: 38 });
    const copy = structuredClone(given);

    expect(taskMoment(given)).toEqual(taskMoment(given));
    expect(given).toEqual(copy);
    // Plain data: it could cross IPC.
    expect(structuredClone(taskMoment(given))).toEqual(taskMoment(given));
  });
});

describe('taskChange', () => {
  it('taskChange: none to a task is new; one task to another is new; a task to none is done', () => {
    expect(change({ task: null }, { task: 'Trolls', amount: 60 })).toBe('new');
    expect(change({ task: 'Trolls', amount: 1 }, { task: 'Blue Dragons', amount: 120 })).toBe('new');
    // Another task with fewer left than the last one had is still another task.
    expect(change({ task: 'Blue Dragons', amount: 120 }, { task: 'Trolls', amount: 60 })).toBe('new');
    expect(change({ task: 'Trolls', amount: 1 }, { task: null })).toBe('done');
    expect(change({ task: 'Trolls', amount: 1 }, { task: 'Trolls', amount: 0 })).toBe('done');

    expect(change({ task: null }, { task: null })).toBeNull();
    expect(change({ task: 'Trolls', amount: 0 }, { task: null })).toBeNull();
  });

  it('taskChange: the same task with a lower amount is nothing, with a higher amount it is new', () => {
    expect(change({ task: 'Trolls', amount: 60 }, { task: 'Trolls', amount: 59 })).toBeNull();
    expect(change({ task: 'Trolls', amount: 60 }, { task: 'Trolls', amount: 60 })).toBeNull();
    expect(change({ task: 'Trolls', amount: 3 }, { task: 'Trolls', amount: 140 })).toBe('new');
    expect(change({ task: 'Trolls', amount: 60 }, { task: 'trolls ', amount: 61 })).toBe('new');
    // Without both amounts nothing says that the task was given again.
    expect(change({ task: 'Trolls', amount: null }, { task: 'Trolls', amount: 140 })).toBeNull();
    expect(change({ task: 'Trolls', amount: 3 }, { task: 'Trolls', amount: null })).toBeNull();
    expect(change({ task: 'Trolls', amount: null }, { task: 'Trolls', amount: null })).toBeNull();
  });

  it('taskChange: the exporter\'s and RuneLite\'s way of naming a boss task are one task', () => {
    const config = moment({ task: 'Vorkath', amount: 40 }, 'runelite');
    const exporter = moment({ task: 'Boss', bossName: 'Vorkath', amount: 38 }, 'exporter');

    expect(taskChange(config, exporter)).toBeNull();
    expect(taskChange(exporter, moment({ task: 'Vorkath', amount: 38 }, 'runelite'))).toBeNull();
    expect(taskChange(moment({ task: 'The Abyssal Sire', amount: 9 }, 'runelite'), moment({ task: 'Boss', bossName: 'Abyssal Sire', amount: 9 }))).toBeNull();
    // Another boss is another task, in either form.
    expect(taskChange(config, moment({ task: 'Boss', bossName: 'Zulrah', amount: 38 }))).toBe('new');
  });

  it('taskChange: a normal task after a boss task is a new task although the boss name stays in the section', () => {
    expect(change({ task: 'Boss', bossName: 'Vorkath', amount: 3 }, { task: 'Blue Dragons', bossName: 'Vorkath', amount: 120 })).toBe('new');
    // And the boss name that stayed does not make the next kills a change.
    expect(change({ task: 'Blue Dragons', bossName: 'Vorkath', amount: 120 }, { task: 'Blue Dragons', bossName: 'Vorkath', amount: 119 })).toBeNull();
    expect(change({ task: 'Blue Dragons', bossName: 'Vorkath', amount: 1 }, { task: null, bossName: null })).toBe('done');
  });

  it('taskChange: from or to a moment that is not known is nothing', () => {
    const none = taskMoment(undefined);
    const unnamed = moment({ task: 'Boss', amount: 35 });
    const task = moment({ task: 'Trolls', amount: 60 });
    const noTask = moment({ task: null });

    for (const unknown of [none, unnamed, null, undefined, {}, 'Trolls']) {
      for (const known of [task, noTask]) {
        expect(taskChange(unknown, known)).toBeNull();
        expect(taskChange(known, unknown)).toBeNull();
      }
      expect(taskChange(unknown, unknown)).toBeNull();
    }
  });
});
