// Whether the account's Slayer task counts for a boss (amendment 11.4): a boss task for that
// boss, or a task for a Slayer category of the boss's own monster rows. The answer is the task
// context every setup of the boss is built with. Entries are those of the fixture catalogue.
import { describe, expect, it } from 'vitest';
import { bossOnTask } from '../../../src/shared/bosses/onTask.js';
import { entry } from '../setup/data.js';

// A Slayer section as the sync stores it: a task, and the boss of a boss task.
const slayer = (task, bossName = null) => ({
  task,
  amount: 120,
  initialAmount: 150,
  location: null,
  points: 40,
  streak: 12,
  bossName,
  master: null,
  unlocks: null,
  autoKill: null,
});

const UNKNOWN = { onTask: 'unknown', taskName: null, category: null };
const NO_TASK = { onTask: false, taskName: null, category: null };

describe('onTask', () => {
  it('unknown without a Slayer section; false without a task', () => {
    expect(bossOnTask(entry('vorkath'), null)).toEqual(UNKNOWN);
    expect(bossOnTask(entry('vorkath'), undefined)).toEqual(UNKNOWN);
    expect(bossOnTask(entry('vorkath'), 'Vorkath')).toEqual(UNKNOWN);

    expect(bossOnTask(entry('vorkath'), slayer(null))).toEqual(NO_TASK);
    expect(bossOnTask(entry('vorkath'), slayer('  '))).toEqual(NO_TASK);
    // A section stored by stage 1 has no bossName field at all.
    expect(bossOnTask(entry('vorkath'), { task: null, amount: null })).toEqual(NO_TASK);
    expect(Object.keys(bossOnTask(entry('vorkath'), slayer(null)))).toEqual(['onTask', 'taskName', 'category']);
  });

  it('a boss name in either field', () => {
    // The exporter names the task "Boss" and the boss beside it; RuneLite names the boss as the task.
    for (const section of [slayer('Boss', 'Vorkath'), slayer('Vorkath')]) {
      expect(bossOnTask(entry('vorkath'), section)).toEqual({ onTask: true, taskName: 'Vorkath', category: null });
      expect(bossOnTask(entry('zulrah'), section)).toEqual({ onTask: false, taskName: 'Vorkath', category: null });
    }
    // A stage 1 section without the field, and a name written in another case.
    expect(bossOnTask(entry('zulrah'), { task: 'ZULRAH' }).onTask).toBe(true);
    // The task name of the game where it differs from the boss's name.
    expect(bossOnTask(entry('kraken'), slayer('Boss', 'The Cave Kraken Boss'))).toEqual({ onTask: true, taskName: 'Kraken', category: null });
    expect(bossOnTask(entry('kraken'), slayer('Boss', 'Kraken')).onTask).toBe(true);
    // One task name stands on three rows.
    for (const key of ['dagannoth-prime', 'dagannoth-rex', 'dagannoth-supreme']) {
      expect(bossOnTask(entry(key), slayer('Boss', 'Dagannoth Kings')).onTask).toBe(true);
    }
    // The hiscores write "Kree'Arra", the game "Kree'arra".
    expect(bossOnTask(entry('kreearra'), slayer("Kree'arra"))).toEqual({ onTask: true, taskName: "Kree'arra", category: null });
  });

  it('"The " is ignored', () => {
    expect(bossOnTask(entry('abyssal-sire'), slayer('Boss', 'The Abyssal Sire')).onTask).toBe(true);
    expect(bossOnTask(entry('abyssal-sire'), slayer('  the   abyssal  SIRE '))).toEqual({ onTask: true, taskName: 'Abyssal Sire', category: null });
    // The entry's own task name carries it too.
    expect(bossOnTask(entry('kraken'), slayer('Cave Kraken Boss')).onTask).toBe(true);
    // Only at the start, and only as a word.
    expect(bossOnTask(entry('abyssal-sire'), slayer('Abyssal the Sire')).onTask).toBe(false);
    expect(bossOnTask(entry('abyssal-sire'), slayer('TheAbyssal Sire')).onTask).toBe(false);
  });

  it("a category of the boss's own rows counts", () => {
    expect(bossOnTask(entry('vorkath'), slayer('Blue dragons'))).toEqual({ onTask: true, taskName: 'Blue Dragons', category: 'Blue Dragons' });
    expect(bossOnTask(entry('abyssal-sire'), slayer('Abyssal demons'))).toEqual({ onTask: true, taskName: 'Abyssal Demons', category: 'Abyssal Demons' });
    // Vorkath's rows carry a second category.
    expect(bossOnTask(entry('vorkath'), slayer('Zombies')).category).toBe('Zombies');
    // With or without a final "s", on either side.
    expect(bossOnTask(entry('vorkath'), slayer('Blue dragon')).category).toBe('Blue Dragons');
    expect(bossOnTask(entry('kraken'), slayer('Cave krakens')).category).toBe('Cave Kraken');
    expect(bossOnTask(entry('kraken'), slayer('Cave kraken')).category).toBe('Cave Kraken');
    expect(bossOnTask(entry('kril-tsutsaroth'), slayer(' greater   DEMONS ')).category).toBe('Greater Demons');
    // The wiki writes two categories in the singular.
    expect(bossOnTask({ name: 'Kalphite Queen', categories: ['Kalphite'] }, slayer('Kalphites')).category).toBe('Kalphite');
    expect(bossOnTask({ name: "Kree'arra", categories: ['Aviansie'] }, slayer('Aviansies')).category).toBe('Aviansie');
    // Nothing else of a name is bent: there is no alias table here.
    expect(bossOnTask({ name: 'King Black Dragon', categories: ['Black Dragons'] }, slayer('Brutal black dragons')).onTask).toBe(false);
    // The boss named beside a task says which boss; it is no category.
    expect(bossOnTask(entry('vorkath'), slayer('Boss', 'Blue dragons')).onTask).toBe(false);
  });

  it('"Bosses" is no category of a boss', () => {
    // Every boss row of the wiki carries it; a task for it would count for all of them.
    expect(entry('vorkath').categories).not.toContain('Bosses');
    expect(bossOnTask(entry('zulrah'), slayer('Zulrah', null)).category).toBeNull();
    expect(bossOnTask(entry('vorkath'), slayer('Bosses', 'Zulrah'))).toEqual({ onTask: false, taskName: 'Zulrah', category: null });
  });

  it('a boss task whose boss is not named is not known', () => {
    // The exporter could not say which boss: it may be this one.
    expect(bossOnTask(entry('vorkath'), slayer('Boss'))).toEqual(UNKNOWN);
    expect(bossOnTask(entry('vorkath'), slayer(' bosses ', '  '))).toEqual(UNKNOWN);
  });

  it("a match by the boss's name has no category", () => {
    expect(bossOnTask(entry('vorkath'), slayer('Boss', 'Vorkath')).category).toBeNull();
    expect(bossOnTask(entry('vorkath'), null).category).toBeNull();
    expect(bossOnTask(entry('vorkath'), slayer(null)).category).toBeNull();
    expect(bossOnTask(entry('vorkath'), slayer('Abyssal demons')).category).toBeNull();
    // The name is asked first: the Kraken's task name is not read as its category.
    expect(bossOnTask(entry('kraken'), slayer('Kraken')).category).toBeNull();
  });

  it('another task is false', () => {
    expect(bossOnTask(entry('vorkath'), slayer('Abyssal demons'))).toEqual({ onTask: false, taskName: 'Abyssal demons', category: null });
    expect(bossOnTask(entry('abyssal-sire'), slayer(' Blue  dragons '))).toEqual({ onTask: false, taskName: 'Blue dragons', category: null });
    // A boss without a category and without a task name of its own.
    expect(entry('zalcano')).toMatchObject({ categories: [], slayerTaskName: null });
    expect(bossOnTask(entry('zalcano'), slayer('Abyssal demons')).onTask).toBe(false);
    expect(bossOnTask(entry('zalcano'), slayer('Zalcano')).onTask).toBe(true);
  });

  it('reads an entry that lacks its lists', () => {
    const bare = { name: 'Vorkath' };

    expect(bossOnTask(bare, slayer('Vorkath'))).toEqual({ onTask: true, taskName: 'Vorkath', category: null });
    expect(bossOnTask(bare, slayer('Blue dragons')).onTask).toBe(false);
    expect(bossOnTask(null, slayer('Blue dragons'))).toEqual({ onTask: false, taskName: 'Blue dragons', category: null });
  });
});
