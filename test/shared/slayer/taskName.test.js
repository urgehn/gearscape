// The Slayer task as the account holds it and what it is (amendment 11.2 and 11.7): a boss
// task, a wiki category, a boss task without its boss, an unknown name, or a name that cannot be
// judged because the monster data is missing. The boss table and the alias table are the
// shipped ones; the categories are the 118 of the whole monster data, and the task names the
// 152 of RuneLite's Slayer plugin and the 131 of the Account Data Exporter.
import { describe, expect, it } from 'vitest';
import { MAX_TASK_NAME, buildTaskLookups, currentTask, isWildernessMaster, namesWilderness, resolveTask, taskKey, tidyTaskName } from '../../../src/shared/slayer/taskName.js';
import { categories, taskNames, tables } from '../setup/data.js';

// A Slayer section as the sync stores it. The exporter fills every field; the RuneLite config
// leaves bossName, master, unlocks and autoKill null.
const section = (task, more = {}) => ({
  task,
  amount: 120,
  initialAmount: 150,
  location: null,
  points: 40,
  streak: 12,
  bossName: null,
  master: null,
  unlocks: null,
  autoKill: null,
  ...more,
});

const lookups = () => buildTaskLookups({ bossKeys: tables().bossKeys, categories: categories(), aliases: tables().slayerTaskAliases });
// The same without the monsters dataset: the boss tasks are all that is known.
const withoutMonsters = () => buildTaskLookups({ bossKeys: tables().bossKeys, categories: [], aliases: tables().slayerTaskAliases });
const resolve = (task, more) => resolveTask(currentTask(section(task, more)), lookups());

describe('taskKey and tidyTaskName', () => {
  it('taskKey: trims, lowers, closes up spaces and drops a leading "the"', () => {
    expect(taskKey('  Blue   Dragons ')).toBe('blue dragons');
    expect(taskKey('The Abyssal Sire')).toBe('abyssal sire');
    expect(taskKey(' the\tABYSSAL \n sire')).toBe('abyssal sire');
    // Only at the start, and only as a word of its own.
    expect(taskKey('Abyssal the Sire')).toBe('abyssal the sire');
    expect(taskKey('Thermonuclear smoke devil')).toBe('thermonuclear smoke devil');
    expect(taskKey('TheAbyssal Sire')).toBe('theabyssal sire');
    expect(taskKey("Kree'arra")).toBe("kree'arra");

    for (const none of ['', '   ', null, undefined, 7, {}, ['Vorkath']]) expect(taskKey(none), String(none)).toBe('');
  });

  it('tidyTaskName: caps a name at 80 characters', () => {
    expect(MAX_TASK_NAME).toBe(80);
    expect(tidyTaskName('  Blue   dragons ')).toBe('Blue dragons');
    expect(tidyTaskName('x'.repeat(500))).toBe('x'.repeat(80));
    // Spaces are closed up before the cut, and the cut leaves no space at the end.
    expect(tidyTaskName(`${'ab '.repeat(40)}`)).toBe(`${'ab '.repeat(26)}ab`);
    expect(tidyTaskName(`${'ab   '.repeat(40)}`)).toHaveLength(80);
    expect(tidyTaskName(`${'x'.repeat(79)} y`)).toBe('x'.repeat(79));
    // A name is kept as it is spelled: it is escaped where it is shown.
    expect(tidyTaskName('<b>Trolls</b>')).toBe('<b>Trolls</b>');

    for (const none of ['', ' \n ', null, undefined, 7, {}]) expect(tidyTaskName(none), String(none)).toBe('');
    expect(taskKey('X'.repeat(500))).toBe('x'.repeat(80));
  });
});

describe('currentTask', () => {
  it('currentTask: no section; no task; a task; a task with amount 0 is none; the exporter\'s boss task; a boss task without its boss', () => {
    for (const none of [null, undefined, 'Vorkath', 7]) expect(currentTask(none)).toEqual({ state: 'noSection' });

    expect(currentTask(section(null))).toEqual({ state: 'noTask', points: 40, streak: 12 });
    expect(currentTask(section('   '))).toEqual({ state: 'noTask', points: 40, streak: 12 });
    // A section of stage 1 has neither the boss fields nor, here, its counts.
    expect(currentTask({ task: null })).toEqual({ state: 'noTask', points: null, streak: null });

    expect(currentTask(section(' Blue  dragons ', { master: ' Konar quo Maten ', location: 'Taverley  Dungeon' }))).toEqual({
      state: 'task',
      name: 'Blue dragons',
      key: 'blue dragons',
      task: 'Blue dragons',
      bossName: null,
      bossUnnamed: false,
      amount: 120,
      initialAmount: 150,
      master: 'Konar quo Maten',
      location: 'Taverley Dungeon',
      points: 40,
      streak: 12,
    });

    // A name left beside an amount of 0 is a finished task.
    expect(currentTask(section('Blue dragons', { amount: 0 }))).toEqual({ state: 'noTask', points: 40, streak: 12 });
    expect(currentTask(section('Boss', { bossName: 'Vorkath', amount: 0 })).state).toBe('noTask');
    // An amount that is not known ends nothing.
    expect(currentTask(section('Blue dragons', { amount: null, initialAmount: null }))).toMatchObject({ state: 'task', amount: null, initialAmount: null });

    // The exporter names the task "Boss" and the boss beside it.
    expect(currentTask(section('Boss', { bossName: ' The  Abyssal Sire ' }))).toMatchObject({
      state: 'task', name: 'The Abyssal Sire', key: 'abyssal sire', task: 'Boss', bossName: 'The Abyssal Sire', bossUnnamed: false,
    });
    // It could not name the boss: the game tables were not loaded yet.
    for (const task of ['Boss', ' bosses ']) {
      expect(currentTask(section(task))).toMatchObject({ state: 'task', name: tidyTaskName(task), key: taskKey(task), bossName: null, bossUnnamed: true });
      expect(currentTask(section(task, { bossName: '  ' })).bossUnnamed).toBe(true);
    }
    expect(currentTask(section('Boss'))).toMatchObject({ name: 'Boss', key: 'boss', task: 'Boss' });
    expect(Object.keys(currentTask(section('Boss')))).toEqual([
      'state', 'name', 'key', 'task', 'bossName', 'bossUnnamed', 'amount', 'initialAmount', 'master', 'location', 'points', 'streak',
    ]);
  });

  it('currentTask: a boss name beside another task is dropped', () => {
    expect(currentTask(section('Blue Dragons', { bossName: 'Vorkath', amount: 120 }))).toMatchObject({
      state: 'task', name: 'Blue Dragons', key: 'blue dragons', task: 'Blue Dragons', bossName: null, bossUnnamed: false,
    });

    // Beside "Bosses" and beside no task name it is the task.
    expect(currentTask(section('Bosses', { bossName: 'Zulrah' }))).toMatchObject({ name: 'Zulrah', key: 'zulrah', task: 'Bosses', bossName: 'Zulrah', bossUnnamed: false });
    for (const none of [null, '', '  ']) {
      expect(currentTask(section(none, { bossName: 'Zulrah' }))).toMatchObject({ state: 'task', name: 'Zulrah', key: 'zulrah', task: null, bossName: 'Zulrah', bossUnnamed: false });
    }
  });

  it('currentTask: counts that are no whole numbers are not known, and text that is none is no text', () => {
    const odd = currentTask(section('Trolls', { amount: 12.5, initialAmount: '150', points: -1, streak: Number.NaN, master: 7, location: '' }));

    expect(odd).toMatchObject({ state: 'task', amount: null, initialAmount: null, points: null, streak: null, master: null, location: null });
    expect(currentTask(section(42)).state).toBe('noTask');
    // Master and location are text from a file: they are capped like a name.
    expect(currentTask(section('Trolls', { master: 'm'.repeat(300), location: 'l'.repeat(300) }))).toMatchObject({ master: 'm'.repeat(80), location: 'l'.repeat(80) });
  });

  it('currentTask: changes nothing it is given and answers with plain data', () => {
    const value = Object.freeze(section('Boss', { bossName: 'Vorkath' }));
    const state = currentTask(value);

    expect(structuredClone(state)).toEqual(state);
    expect(currentTask(value)).toEqual(state);
  });
});

describe('resolveTask', () => {
  const VORKATH = { kind: 'boss', taskName: 'Vorkath', taskKey: 'vorkath', bossKeys: ['vorkath'] };

  it('resolveTask: no section and no task are none', () => {
    expect(resolveTask(currentTask(null), lookups())).toEqual({ kind: 'none' });
    expect(resolveTask(currentTask(section(null)), lookups())).toEqual({ kind: 'none' });
    expect(resolve('Blue dragons', { amount: 0 })).toEqual({ kind: 'none' });
  });

  it('resolveTask: "Boss" with the boss in bossName is that boss', () => {
    expect(resolve('Boss', { bossName: 'Vorkath' })).toEqual(VORKATH);
    expect(resolve('Bosses', { bossName: ' vorkath ' })).toEqual(VORKATH);
    expect(resolve(null, { bossName: 'Vorkath' })).toEqual(VORKATH);
  });

  it('resolveTask: RuneLite names the boss as the task', () => {
    expect(resolve('Vorkath')).toEqual(VORKATH);
    expect(resolve('  VORKATH')).toEqual(VORKATH);
  });

  it('resolveTask: "The Abyssal Sire" and "Abyssal Sire" are one boss', () => {
    const sire = { kind: 'boss', taskName: 'The Abyssal Sire', taskKey: 'abyssal sire', bossKeys: ['abyssal-sire'] };

    for (const name of ['The Abyssal Sire', 'Abyssal Sire', 'the  abyssal sire']) {
      expect(resolve(name), name).toEqual(sire);
      expect(resolve('Boss', { bossName: name }), name).toEqual(sire);
    }
    // The game's name of the task where it is not the boss's, and the boss's own name.
    const kraken = { kind: 'boss', taskName: 'The Cave Kraken Boss', taskKey: 'cave kraken boss', bossKeys: ['kraken'] };
    expect(resolve('The Cave Kraken Boss')).toEqual(kraken);
    expect(resolve('Boss', { bossName: 'Kraken' })).toEqual(kraken);
    // A boss without a boss task of its own is still that boss when the section names it.
    expect(resolve('Boss', { bossName: 'Zalcano' })).toEqual({ kind: 'boss', taskName: 'Zalcano', taskKey: 'zalcano', bossKeys: ['zalcano'] });
  });

  it('resolveTask: "Boss" without a boss name is bossUnnamed, not an unknown name', () => {
    for (const task of ['Boss', 'Bosses', ' BOSS ']) expect(resolve(task), task).toEqual({ kind: 'bossUnnamed' });
    expect(resolveTask(currentTask(section('Boss')), withoutMonsters())).toEqual({ kind: 'bossUnnamed' });
  });

  it('resolveTask: a boss the table does not have is unknown, with the boss\'s name', () => {
    expect(resolve('Boss', { bossName: 'Some New Boss' })).toEqual({ kind: 'unknown', name: 'Some New Boss' });
    // The boss named beside "Boss" says which boss: it is read as no category and through no alias.
    expect(resolve('Boss', { bossName: 'Blue dragons' })).toEqual({ kind: 'unknown', name: 'Blue dragons' });
    expect(resolve('Boss', { bossName: 'Kalphites' })).toEqual({ kind: 'unknown', name: 'Kalphites' });
    // More monster data would not tell what it is either.
    expect(resolveTask(currentTask(section('Boss', { bossName: 'Some New Boss' })), withoutMonsters())).toEqual({ kind: 'unknown', name: 'Some New Boss' });
  });

  it('resolveTask: a boss name left over beside another task does not open the boss', () => {
    expect(resolve('Blue Dragons', { bossName: 'Vorkath' })).toEqual({ kind: 'category', category: 'Blue Dragons', taskKey: 'blue dragons', via: 'category' });
    expect(resolve('Trolls', { bossName: 'Zulrah' })).toEqual({ kind: 'category', category: 'Trolls', taskKey: 'trolls', via: 'category' });
    expect(resolve('Frost wyrms', { bossName: 'Zulrah' })).toEqual({ kind: 'unknown', name: 'Frost wyrms' });
  });

  it('resolveTask: the task "Bosses" is a boss task and never the category of that name', () => {
    expect(categories()).toContain('Bosses');
    expect(resolve('Bosses')).toEqual({ kind: 'bossUnnamed' });
    expect(resolve('Bosses', { bossName: 'Zulrah' })).toMatchObject({ kind: 'boss', bossKeys: ['zulrah'] });
    // Nor does a boss named "Bosses" lead there.
    expect(resolve('Boss', { bossName: 'Bosses' })).toEqual({ kind: 'unknown', name: 'Bosses' });
    // An alias row cannot bring it back.
    const doctored = buildTaskLookups({
      bossKeys: tables().bossKeys,
      categories: categories(),
      aliases: { categories: [{ task: 'big monsters', category: 'Bosses' }], pages: [] },
    });
    expect(resolveTask(currentTask(section('Big monsters')), doctored)).toEqual({ kind: 'unknown', name: 'Big monsters' });
  });

  it('resolveTask: a category matches without regard to case', () => {
    expect(resolve('Blue dragons')).toEqual({ kind: 'category', category: 'Blue Dragons', taskKey: 'blue dragons', via: 'category' });
    expect(resolve(' abyssal   DEMONS ')).toEqual({ kind: 'category', category: 'Abyssal Demons', taskKey: 'abyssal demons', via: 'category' });
    expect(resolve('TzHaar')).toMatchObject({ kind: 'category', category: 'TzHaar', taskKey: 'tzhaar' });
    // Nothing of a name is bent: a singular is no plural.
    expect(resolve('Blue dragon')).toEqual({ kind: 'unknown', name: 'Blue dragon' });
  });

  it('resolveTask: the five spellings and the ten sub-task names go through the alias table', () => {
    const viaAlias = (task) => {
      const resolved = resolve(task);
      expect(resolved, task).toMatchObject({ kind: 'category', via: 'alias' });
      expect(resolved.taskKey, task).toBe(resolved.category.toLowerCase());
      return resolved.category;
    };

    expect(Object.fromEntries(['Aquanites', 'Aviansies', 'Kalphites', 'Custodian Stalkers', 'Fleshcrawlers'].map((task) => [task, viaAlias(task)]))).toEqual({
      Aquanites: 'Aquanite',
      Aviansies: 'Aviansie',
      Kalphites: 'Kalphite',
      'Custodian Stalkers': 'Custodian Stalker',
      Fleshcrawlers: 'Flesh Crawlers',
    });
    for (const metal of ['Bronze', 'Iron', 'Steel', 'Mithril', 'Adamant', 'Rune']) expect(viaAlias(`${metal} dragons`)).toBe('Metal Dragons');
    expect(viaAlias('Brutal Black Dragons')).toBe('Black Dragons');
    expect(viaAlias('Temple Spiders')).toBe('Spiders');
    expect(viaAlias('Sulphur Lizards')).toBe('Lizards');
    expect(viaAlias('Sand crabs')).toBe('Crabs');
    // The key of the task is the category's: a choice stored for Bronze dragons is one for Metal dragons.
    expect(resolve('Bronze Dragons').taskKey).toBe('metal dragons');
  });

  it('resolveTask: an alias row leads only to a category the monster data has, in its spelling', () => {
    const withRows = (rows) => buildTaskLookups({ bossKeys: tables().bossKeys, categories: categories(), aliases: { categories: rows, pages: [] } });
    const frost = currentTask(section('Frost wyrms'));

    expect(resolveTask(frost, withRows([{ task: 'frost wyrms', category: 'blue dragons' }]))).toEqual({
      kind: 'category', category: 'Blue Dragons', taskKey: 'blue dragons', via: 'alias',
    });
    expect(resolveTask(frost, withRows([{ task: 'frost wyrms', category: 'Ice Wyrms' }]))).toEqual({ kind: 'unknown', name: 'Frost wyrms' });
    // A table that is no table, and rows that are none, lead nowhere and break nothing.
    for (const aliases of [null, undefined, {}, { categories: 'x' }, { categories: [null, {}, { task: 7, category: 'Trolls' }] }]) {
      const bare = buildTaskLookups({ bossKeys: tables().bossKeys, categories: categories(), aliases });
      expect(resolveTask(frost, bare)).toEqual({ kind: 'unknown', name: 'Frost wyrms' });
      expect(resolveTask(currentTask(section('Trolls')), bare)).toMatchObject({ kind: 'category', category: 'Trolls' });
    }
  });

  it('resolveTask: a name nothing matches is unknown and keeps its spelling', () => {
    expect(resolve('Frost wyrms')).toEqual({ kind: 'unknown', name: 'Frost wyrms' });
    expect(resolve('  FROST   Wyrms ')).toEqual({ kind: 'unknown', name: 'FROST Wyrms' });
    expect(resolve('<img src=x onerror=alert(1)>')).toEqual({ kind: 'unknown', name: '<img src=x onerror=alert(1)>' });
    expect(resolve('w'.repeat(200))).toEqual({ kind: 'unknown', name: 'w'.repeat(80) });
  });

  it('resolveTask: every name of RuneLite\'s list and of the exporter\'s list resolves', () => {
    const { runelite, exporter } = taskNames();
    const kindsOf = (names) => {
      const counts = {};
      for (const name of names) {
        const resolved = resolve(name);
        const kind = resolved.kind === 'category' ? resolved.via : resolved.kind;
        counts[kind] = (counts[kind] ?? 0) + 1;
      }
      return counts;
    };

    expect([runelite.length, exporter.length]).toEqual([152, 131]);
    // 152 = 36 boss tasks + 111 names that are a category + 5 other spellings (amendment 11.2).
    expect(kindsOf(runelite)).toEqual({ boss: 36, category: 111, alias: 5 });
    // 131 = 3 boss tasks (The Maggot King, TzTok-Jad, TzKal-Zuk) + "Boss" + 112 categories
    //       + 15 rows of the alias table (the 5 spellings and the 10 sub-task names).
    expect(kindsOf(exporter)).toEqual({ boss: 3, bossUnnamed: 1, category: 112, alias: 15 });
    expect(exporter.filter((name) => resolve(name).kind === 'bossUnnamed')).toEqual(['Boss']);
    expect(exporter.filter((name) => resolve(name).kind === 'boss')).toEqual(['The Maggot King', 'TzTok-Jad', 'TzKal-Zuk']);
    for (const name of [...runelite, ...exporter]) expect(resolve(name).kind, name).not.toBe('unknown');

    // The exporter's boss task carries the boss beside it, under a name of RuneLite's list:
    // the two forms of every boss task are one task.
    const bossTasks = runelite.filter((name) => resolve(name).kind === 'boss');
    expect(bossTasks).toHaveLength(36);
    for (const name of bossTasks) expect(resolve('Boss', { bossName: name }), name).toEqual(resolve(name));
  });

  it('resolveTask: a Dagannoth Kings task names the three kings, a Venenatis task Venenatis before Spindel', () => {
    expect(resolve('Dagannoth Kings')).toEqual({
      kind: 'boss', taskName: 'Dagannoth Kings', taskKey: 'dagannoth kings', bossKeys: ['dagannoth-prime', 'dagannoth-rex', 'dagannoth-supreme'],
    });
    // In the table Spindel stands before Venenatis; the row named like the task goes first.
    const order = tables().bossKeys.rows.map((row) => row.key);
    expect(order.indexOf('spindel')).toBeLessThan(order.indexOf('venenatis'));
    expect(resolve('Venenatis')).toEqual({ kind: 'boss', taskName: 'Venenatis', taskKey: 'venenatis', bossKeys: ['venenatis', 'spindel'] });
    expect(resolve('Boss', { bossName: 'Venenatis' }).bossKeys).toEqual(['venenatis', 'spindel']);

    // A boss named by its own name is its boss task, with itself first.
    expect(resolve('Boss', { bossName: 'Dagannoth Rex' })).toEqual({
      kind: 'boss', taskName: 'Dagannoth Kings', taskKey: 'dagannoth kings', bossKeys: ['dagannoth-rex', 'dagannoth-prime', 'dagannoth-supreme'],
    });
    expect(resolve('Spindel')).toEqual({ kind: 'boss', taskName: 'Venenatis', taskKey: 'venenatis', bossKeys: ['spindel', 'venenatis'] });
  });

  it('resolveTask: without monster data a boss task still resolves, and any other name is noData, not unknown', () => {
    const bare = (task, more) => resolveTask(currentTask(section(task, more)), withoutMonsters());

    expect(bare('Vorkath')).toEqual(VORKATH);
    expect(bare('Boss', { bossName: 'The Abyssal Sire' })).toMatchObject({ kind: 'boss', bossKeys: ['abyssal-sire'] });
    expect(bare('Venenatis').bossKeys).toEqual(['venenatis', 'spindel']);
    // A category, a name with an alias row and a name nothing would match: all three alike.
    for (const name of ['Blue dragons', 'Kalphites', 'Frost wyrms']) expect(bare(name), name).toEqual({ kind: 'noData', name });
    expect(bare('Blue dragons', { bossName: 'Vorkath' })).toEqual({ kind: 'noData', name: 'Blue dragons' });
    // Lookups built from nothing at all know no boss either.
    for (const empty of [buildTaskLookups({ bossKeys: null, categories: [], aliases: null }), buildTaskLookups()]) {
      expect(resolveTask(currentTask(section('Vorkath')), empty)).toEqual({ kind: 'noData', name: 'Vorkath' });
      expect(resolveTask(currentTask(section('Boss')), empty)).toEqual({ kind: 'bossUnnamed' });
    }
  });

  it('resolveTask: the answer is plain data, and a second one is equal and not the same', () => {
    const first = resolve('Dagannoth Kings');
    const second = resolve('Dagannoth Kings');

    expect(structuredClone(first)).toEqual(first);
    expect(second).toEqual(first);
    expect(second.bossKeys).not.toBe(first.bossKeys);
  });
});

// Which tasks are Wilderness tasks (the stage 3b part 1 plan, D3; the project lead's ruling on Q1):
// those of Krystilia, and those whose location names the Wilderness.
describe('the Wilderness', () => {
  it('taskName: namesWilderness finds the word Wilderness and nothing else', () => {
    for (const text of ['Wilderness', 'the Wilderness', 'Wilderness Slayer Cave', 'wilderness', 'Deep Wilderness Dungeon', 'Lava Maze (Wilderness)']) {
      expect(namesWilderness(text), text).toBe(true);
    }
    for (const text of ['Wildernessy', 'Taverley Dungeon', 'Slayer Tower', '', '   ', null, undefined, 20, ['Wilderness'], { location: 'Wilderness' }]) {
      expect(namesWilderness(text), String(text)).toBe(false);
    }
  });

  it('taskName: isWildernessMaster is Krystilia, without regard to case or spaces, and no other', () => {
    for (const name of ['Krystilia', 'krystilia', ' KRYSTILIA ']) expect(isWildernessMaster(name), name).toBe(true);
    for (const name of ['Duradel', 'Konar quo Maten', 'Krystilias', '', null, undefined, 3]) expect(isWildernessMaster(name), String(name)).toBe(false);
  });
});
