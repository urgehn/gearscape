// Whether the account's Slayer task counts for a boss (amendment 11.4): a boss task for that
// boss, or a task for a Slayer category of the boss's own monster rows. The answer is the task
// context every setup of the boss is built with. Entries are those of the fixture catalogue.
//
// The first block asks without task lookups, as stage 2a did: names are compared as they
// stand. The second asks with them, as the engines do: the task is resolved first, through the
// boss table, the alias table and the 118 categories of the whole monster data.
import { describe, expect, it } from 'vitest';
import { bossOnTask, canBeTask, canSwitchTask, forTask, onlyOnTask, setupTaskOf } from '../../../src/shared/bosses/onTask.js';
import { buildTaskLookups } from '../../../src/shared/slayer/taskName.js';
import { catalogue, categories, entry, tables } from '../setup/data.js';

// A Slayer section as the sync stores it: a task, and the boss of a boss task.
const slayer = (task, bossName = null, more = {}) => ({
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
  ...more,
});

const UNKNOWN = { onTask: 'unknown', taskName: null, category: null };
const NO_TASK = { onTask: false, taskName: null, category: null };

const lookups = () => buildTaskLookups({ bossKeys: tables().bossKeys, categories: categories(), aliases: tables().slayerTaskAliases });
// As the engines build them while the monsters dataset has no copy.
const withoutMonsters = () => buildTaskLookups({ bossKeys: tables().bossKeys, categories: [], aliases: tables().slayerTaskAliases });
// Bosses whose monster rows the fixtures do not hold, with the categories the wiki gives them.
const kingBlackDragon = () => ({ ...entry('king-black-dragon'), categories: ['Black Dragons'] });
const venenatis = () => ({ ...entry('venenatis'), categories: ['Spiders'] });
const spindel = () => ({ ...entry('spindel'), categories: ['Spiders'] });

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

  it('a name left beside an amount of 0 is no task', () => {
    // The task is read as the Slayer view reads it: finished is finished for every boss.
    expect(bossOnTask(entry('vorkath'), slayer('Vorkath', null, { amount: 0 }))).toEqual(NO_TASK);
    expect(bossOnTask(entry('vorkath'), slayer('Boss', 'Vorkath', { amount: 0 }), lookups())).toEqual(NO_TASK);
    // An amount that is not known ends nothing.
    expect(bossOnTask(entry('vorkath'), slayer('Vorkath', null, { amount: null })).onTask).toBe(true);
  });
});

describe('onTask through the task model', () => {
  const on = (boss, section) => bossOnTask(boss, section, lookups());

  it('bossOnTask: a Kalphites task counts for a boss whose rows carry Kalphite', () => {
    expect(entry('kalphite-queen').categories).toEqual(['Kalphite']);
    expect(on(entry('kalphite-queen'), slayer('Kalphites'))).toEqual({ onTask: true, taskName: 'Kalphite', category: 'Kalphite' });
    // The category's own name does as well, and the task counts for no other boss.
    expect(on(entry('kalphite-queen'), slayer('kalphite'))).toEqual({ onTask: true, taskName: 'Kalphite', category: 'Kalphite' });
    expect(on(entry('vorkath'), slayer('Kalphites'))).toEqual({ onTask: false, taskName: 'Kalphites', category: null });
    // Her own boss task is a match by name, without a category.
    expect(on(entry('kalphite-queen'), slayer('The Kalphite Queen'))).toEqual({ onTask: true, taskName: 'Kalphite Queen', category: null });
  });

  it('bossOnTask: a task that reaches the category through an alias counts', () => {
    expect(on(kingBlackDragon(), slayer('Brutal black dragons'))).toEqual({ onTask: true, taskName: 'Black Dragons', category: 'Black Dragons' });
    expect(on(kingBlackDragon(), slayer('Black dragons')).category).toBe('Black Dragons');
    expect(on(kingBlackDragon(), slayer('Bronze dragons'))).toEqual({ onTask: false, taskName: 'Bronze dragons', category: null });
    // The entry spells its category; the task's spelling does not count.
    expect(on({ key: 'kreearra', name: "Kree'arra", categories: ['aviansie'] }, slayer('Aviansies'))).toEqual({ onTask: true, taskName: 'aviansie', category: 'aviansie' });
    // Without lookups only a final "s" is bridged.
    expect(bossOnTask(kingBlackDragon(), slayer('Brutal black dragons')).onTask).toBe(false);
  });

  it('bossOnTask: a category of the boss\'s own rows counts as before', () => {
    expect(on(entry('vorkath'), slayer('Blue dragons'))).toEqual({ onTask: true, taskName: 'Blue Dragons', category: 'Blue Dragons' });
    expect(on(entry('vorkath'), slayer(' ZOMBIES '))).toEqual({ onTask: true, taskName: 'Zombies', category: 'Zombies' });
    expect(on(entry('kraken'), slayer('Cave kraken')).category).toBe('Cave Kraken');
    // The name is asked first: the Kraken's task name is not read as its category.
    expect(on(entry('kraken'), slayer('The Cave Kraken Boss'))).toEqual({ onTask: true, taskName: 'Kraken', category: null });
    expect(on(entry('abyssal-sire'), slayer('Abyssal demons')).category).toBe('Abyssal Demons');
    // A name that is no category is no task for anyone; nothing of it is bent.
    expect(on(entry('vorkath'), slayer('Blue dragon'))).toEqual({ onTask: false, taskName: 'Blue dragon', category: null });
    expect(on(entry('vorkath'), slayer('Frost wyrms'))).toEqual({ onTask: false, taskName: 'Frost wyrms', category: null });
  });

  it('bossOnTask: a Venenatis task counts for Spindel and for Venenatis', () => {
    for (const section of [slayer('Venenatis'), slayer('Boss', 'Venenatis'), slayer('Bosses', ' venenatis ')]) {
      expect(on(venenatis(), section)).toEqual({ onTask: true, taskName: 'Venenatis', category: null });
      // The task counts for both, and is named as the boss table names it: a Venenatis task.
      expect(on(spindel(), section)).toEqual({ onTask: true, taskName: 'Venenatis', category: null });
      expect(on(entry('zulrah'), section).onTask).toBe(false);
    }
    // For another boss the task is named as the account holds it.
    expect(on(entry('zulrah'), slayer('Boss', 'Venenatis'))).toEqual({ onTask: false, taskName: 'Venenatis', category: null });
    expect(on(entry('zulrah'), slayer('Bosses', ' venenatis '))).toEqual({ onTask: false, taskName: 'venenatis', category: null });
    // A Spiders task counts for both through their rows.
    expect(on(spindel(), slayer('Temple spiders'))).toEqual({ onTask: true, taskName: 'Spiders', category: 'Spiders' });
    // One task name stands on three rows.
    for (const key of ['dagannoth-prime', 'dagannoth-rex', 'dagannoth-supreme']) {
      expect(on(entry(key), slayer('Boss', 'Dagannoth Kings')), key).toEqual({ onTask: true, taskName: 'Dagannoth Kings', category: null });
      expect(on(entry(key), slayer('Dagannoth')).category, key).toBe('Dagannoth');
    }
  });

  it('bossOnTask: "Boss" without a boss is unknown for every boss', () => {
    for (const key of ['vorkath', 'zulrah', 'zalcano', 'kraken']) {
      expect(on(entry(key), slayer('Boss')), key).toEqual(UNKNOWN);
      expect(on(entry(key), slayer(' bosses ', '  ')), key).toEqual(UNKNOWN);
    }
    // No section is not known, no task is none: with lookups as without.
    expect(on(entry('vorkath'), null)).toEqual(UNKNOWN);
    expect(on(entry('vorkath'), slayer(null))).toEqual(NO_TASK);
  });

  it('bossOnTask: a boss the table does not have is another task, under its name', () => {
    expect(on(entry('vorkath'), slayer('Boss', 'Some New Boss'))).toEqual({ onTask: false, taskName: 'Some New Boss', category: null });
    // The boss named beside "Boss" says which boss; it is no category.
    expect(on(entry('vorkath'), slayer('Boss', 'Blue dragons'))).toEqual({ onTask: false, taskName: 'Blue dragons', category: null });
    expect(on(entry('vorkath'), slayer('Bosses', 'Zulrah'))).toEqual({ onTask: false, taskName: 'Zulrah', category: null });
  });

  it('bossOnTask: without lookups it answers as in stage 2a', () => {
    // Names as they stand, a final "s" bridged, and no alias table.
    expect(bossOnTask(entry('vorkath'), slayer('Blue dragon')).category).toBe('Blue Dragons');
    expect(bossOnTask(entry('kalphite-queen'), slayer('Kalphites')).category).toBe('Kalphite');
    expect(bossOnTask(entry('vorkath'), slayer('Boss', 'Vorkath'))).toEqual({ onTask: true, taskName: 'Vorkath', category: null });
    expect(bossOnTask(entry('zulrah'), slayer('Vorkath'))).toEqual({ onTask: false, taskName: 'Vorkath', category: null });
    expect(bossOnTask(entry('vorkath'), slayer('Boss'))).toEqual(UNKNOWN);
    // null is "no lookups", and so is leaving them out.
    expect(bossOnTask(entry('vorkath'), slayer('Blue dragon'), null)).toEqual(bossOnTask(entry('vorkath'), slayer('Blue dragon')));
    // Without them Spindel is still on a Venenatis task: the table gives it the name.
    expect(bossOnTask(entry('spindel'), slayer('Venenatis'))).toEqual({ onTask: true, taskName: 'Spindel', category: null });
  });

  it('bossOnTask: a boss name beside another task does not count, with lookups and without', () => {
    for (const given of [lookups(), null]) {
      const ask = (boss, section) => bossOnTask(boss, section, given);

      expect(ask(entry('zulrah'), slayer('Trolls', 'Zulrah'))).toEqual({ onTask: false, taskName: 'Trolls', category: null });
      // Vorkath is on task through its category, and the boss beside the task is not.
      expect(ask(entry('vorkath'), slayer('Blue Dragons', 'Zulrah'))).toEqual({ onTask: true, taskName: 'Blue Dragons', category: 'Blue Dragons' });
      expect(ask(entry('zulrah'), slayer('Blue Dragons', 'Zulrah'))).toEqual({ onTask: false, taskName: 'Blue Dragons', category: null });
      expect(ask(entry('vorkath'), slayer('Trolls', 'Vorkath'))).toEqual({ onTask: false, taskName: 'Trolls', category: null });
      // Beside "Boss", "Bosses" and no task name it is the task.
      for (const task of ['Boss', 'Bosses', null]) {
        expect(ask(entry('zulrah'), slayer(task, 'Zulrah')), String(task)).toEqual({ onTask: true, taskName: 'Zulrah', category: null });
      }
    }
  });

  it('bossOnTask: without monster data a boss task still counts, and any other task is not known', () => {
    const bare = (boss, section) => bossOnTask(boss, section, withoutMonsters());

    expect(bare(entry('vorkath'), slayer('Vorkath'))).toEqual({ onTask: true, taskName: 'Vorkath', category: null });
    expect(bare(entry('zulrah'), slayer('Boss', 'Vorkath'))).toEqual({ onTask: false, taskName: 'Vorkath', category: null });
    // It may be a task for this boss: what the name is cannot be told.
    for (const task of ['Blue dragons', 'Kalphites', 'Frost wyrms']) expect(bare(entry('vorkath'), slayer(task)), task).toEqual(UNKNOWN);
    expect(bare(entry('vorkath'), slayer(null))).toEqual(NO_TASK);
  });

  it('reads an entry that lacks its key and its lists', () => {
    expect(on({ name: 'Vorkath' }, slayer('Vorkath'))).toEqual({ onTask: false, taskName: 'Vorkath', category: null });
    expect(on(null, slayer('Blue dragons'))).toEqual({ onTask: false, taskName: 'Blue dragons', category: null });
    expect(on({ key: 'vorkath', name: 'Vorkath' }, slayer('Blue dragons')).onTask).toBe(false);
  });
});

// The rulings of the full trip, A1 and A2: a setup that is for a task is built as on it, and what the
// account's own task says is kept beside that, for the list and the hard requirement.
describe('a setup that is for a task', () => {
  const TASK_ONLY = ['abyssal-sire', 'alchemical-hydra', 'araxxor', 'cerberus', 'grotesque-guardians', 'kraken', 'shellbane-gryphon', 'thermonuclear-smoke-devil'];

  it('onlyOnTask: the eight bosses whose hard requirements hold an active Slayer task, read from the entry', () => {
    const bosses = catalogue().bosses;
    expect(bosses.filter(onlyOnTask).map((boss) => boss.key).sort()).toEqual(TASK_ONLY);
    // Read from the requirements, not from a list: without them it is not known, and another boss with one is such a boss.
    expect(onlyOnTask({ ...entry('cerberus'), hard: null })).toBe(false);
    expect(onlyOnTask({ ...entry('cerberus'), hard: entry('cerberus').hard.filter((req) => req.t !== 'slayerTask') })).toBe(false);
    expect(onlyOnTask({ ...entry('vorkath'), hard: [{ t: 'slayerTask', monsters: ['Vorkath'] }] })).toBe(true);
    for (const none of [null, undefined, {}, { hard: 'slayerTask' }]) expect(onlyOnTask(none)).toBe(false);
  });

  it('onlyOnTask: inside "all" the task is asked for, inside "any" only where every way asks for it', () => {
    const task = { t: 'slayerTask', monsters: ['Kraken'] };
    const level = { t: 'skill', skill: 'slayer', level: 87 };
    const asks = (...hard) => onlyOnTask({ hard });
    expect(asks({ t: 'all', of: [level, task] })).toBe(true);
    expect(asks({ t: 'any', of: [level, task] })).toBe(false);
    expect(asks({ t: 'any', of: [task, { t: 'all', of: [level, task] }] })).toBe(true);
    expect(asks({ t: 'any', of: [] })).toBe(false);
  });

  it('canSwitchTask: a boss that can be a task and can be fought without one', () => {
    for (const key of TASK_ONLY) {
      expect(canBeTask(entry(key)), key).toBe(true);
      expect(canSwitchTask(entry(key)), key).toBe(false);
    }
    expect(canSwitchTask(entry('vorkath'))).toBe(true);
    expect(canSwitchTask(entry('chambers-of-xeric'))).toBe(false);
  });

  it('forTask: the own task where the account is on it, else that task, with what the own one says', () => {
    const on = { onTask: true, taskName: 'Dust Devils', category: 'Dust Devils' };
    expect(forTask(on, { taskName: 'Dust Devils', category: 'Dust Devils' })).toBe(on);
    expect(forTask({ onTask: false, taskName: 'Trolls', category: null }, { taskName: 'Dust Devils', category: 'Dust Devils' })).toEqual({ ...on, own: false });
    expect(forTask(NO_TASK, { taskName: 'Dust Devils', category: 'Dust Devils' })).toEqual({ ...on, own: false });
    expect(forTask(UNKNOWN, { taskName: 'Dust Devils', category: 'Dust Devils' })).toEqual({ ...on, own: 'unknown' });
    // The setup of a task the data has nothing for has no name of its own.
    expect(forTask(NO_TASK)).toEqual({ onTask: true, taskName: null, category: null, own: false });
  });

  it('setupTaskOf: a boss that is only fought on a task is on it whatever the account has; any other is as the account has it', () => {
    const cerberus = entry('cerberus');
    for (const [section, own] of [[null, 'unknown'], [slayer(null), false], [slayer('Trolls'), false], [slayer('Boss', 'Zulrah'), false]]) {
      expect(setupTaskOf(cerberus, bossOnTask(cerberus, section)), JSON.stringify(section)).toEqual({ onTask: true, taskName: 'Cerberus', category: null, own, only: true });
    }
    expect(setupTaskOf(cerberus, bossOnTask(cerberus, slayer('Cerberus')))).toEqual({ onTask: true, taskName: 'Cerberus', category: null, only: true });
    const sire = { ...entry('abyssal-sire'), categories: ['Abyssal Demons'] };
    expect(setupTaskOf(sire, bossOnTask(sire, slayer('Abyssal demons')))).toEqual({ onTask: true, taskName: 'Abyssal Demons', category: 'Abyssal Demons', only: true });

    const own = bossOnTask(entry('vorkath'), slayer('Trolls'));
    expect(setupTaskOf(entry('vorkath'), own)).toBe(own);
  });
});
