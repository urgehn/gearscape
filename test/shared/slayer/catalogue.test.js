// The Slayer catalogue (amendment 11.2 last paragraph and 11.3; plan 5.6): one entry per wiki
// Slayer category with its task page, its tier, the activity a setup is built from, the bosses
// and special monsters that can be chosen instead, and its monsters. The catalogue of the tests
// is built over the fixtures: the monster rows with the calculator's attributes, the seventeen
// gear pages, the 85 titles of the task list with the text of ten of them, and the boss
// catalogue over the same pages. A rule no fixture shows runs on a catalogue with one field
// replaced.
import { describe, expect, it } from 'vitest';
import { bossKey } from '../../../src/shared/data/validate.js';
import {
  ATTRIBUTE_WORDS,
  GENERIC_PAGE,
  UNKNOWN_ACTIVITY,
  createSlayerCatalogue,
  infoboxName,
  isTaskMonster,
  monsterActivityId,
  slayerActivityId,
} from '../../../src/shared/slayer/catalogue.js';
import {
  FIXTURE_NOW,
  categories,
  gearTitles,
  monsterRows,
  pageAs,
  slayerBosses,
  slayerCatalogue,
  slayerCatalogueInput,
  slayerEntry,
  slayerPages,
  slayerParsedPage,
  slayerTasksValue,
  tables,
  taskPages,
} from '../setup/data.js';

const GENERIC_LABELS = ['Melee', 'Melee (Hallowfell)', 'Magic (Barrage)', 'Ranged', 'Ranged (Wilderness Slayer)'];
const ENTRY_KEYS = ['category', 'taskKey', 'tier', 'taskPage', 'wikiPage', 'activity', 'specials', 'ownTable', 'opens', 'monsters', 'monsterPages', 'attribute'];

// A catalogue over the fixtures with some of its input replaced.
const build = (more = {}) => createSlayerCatalogue({ ...slayerCatalogueInput(), ...more });
// Gear titles the fixtures do not hold, each answered by the three tables of the Basilisk
// Knight's page under the new title.
const withPages = (titles, more = {}) => build({
  gearTitles: [...gearTitles(), ...titles],
  pages: (title) => (titles.includes(title) ? pageAs(title, slayerParsedPage('Basilisk Knight/Strategies')) : slayerPages(title)),
  ...more,
});
const rowsOf = (category) => monsterRows({ attributes: true }).filter((row) => row.categories.includes(category));
const shown = (activity) => activity.variants.map((variant) => [variant.label, variant.kind, variant.source]);
const pagesOf = (activity) => activity.wikiPages.map((page) => [page.title, page.role]);
// A boss entry as the Slayer catalogue reads one: only the fields it asks for.
const boss = (key, name, more = {}) => {
  const strategyPage = more.strategyPage ?? `${name}/Strategies`;
  return { key, name, strategyPage, slayerTaskName: null, categories: ['Banshees'], activity: { id: `boss:${key}`, wikiPages: [{ title: strategyPage }] }, ...more };
};

describe('infoboxName', () => {
  it('infoboxName: reads the name; null without the template', () => {
    const text = (title) => taskPages().find((page) => page.title === title).content;

    expect(infoboxName(text('Slayer task/Banshees'))).toBe('Banshees');
    expect(infoboxName(text('Slayer task/Blue dragons'))).toBe('Blue dragons');
    // A list of other task pages: no infobox.
    expect(infoboxName(text('Slayer task/Dragons'))).toBeNull();
    expect(infoboxName('')).toBeNull();
    for (const none of [null, undefined, 7, {}]) expect(infoboxName(none)).toBeNull();
  });

  it('reads the name as plain text, whatever the case of the template and the place of the parameter', () => {
    expect(infoboxName('{{infobox_Slayer\n|image = [[File:Kurask.png]]\n|name = [[Kurask]]s\n|level = 70\n}}')).toBe('Kurasks');
    expect(infoboxName("{{Infobox Slayer|name = '''Cave  horrors'''}}")).toBe('Cave horrors');
    // The template without a name is still a task page: an empty name, not null.
    expect(infoboxName('{{Infobox Slayer|level = 5}}')).toBe('');
    // A template inside a comment is none.
    expect(infoboxName('<!-- {{Infobox Slayer|name = Trolls}} -->')).toBeNull();
    expect(infoboxName('{{Infobox Monster|name = Troll}}')).toBeNull();
  });
});

describe('activity ids', () => {
  it('a task is slayer:<lower-case category>, a strategy page monster:<slug of its subject>', () => {
    expect(slayerActivityId('Blue Dragons')).toBe('slayer:blue dragons');
    expect(slayerActivityId('TzHaar')).toBe('slayer:tzhaar');
    expect(UNKNOWN_ACTIVITY).toBe('slayer:unknown');
    expect(GENERIC_PAGE).toBe('Slayer training');

    expect(monsterActivityId('Demonic gorilla/Strategies')).toBe('monster:demonic-gorilla');
    expect(monsterActivityId('Basilisk Knight/Strategies')).toBe('monster:basilisk-knight');
    // Only the ending is cut, and a title without it is a subject already.
    expect(monsterActivityId('Metal dragons')).toBe('monster:metal-dragons');
    // The slug rule is that of the boss keys (D1), which the app does not import: it is held
    // against bossKey() here.
    for (const subject of ["K'ril Tsutsaroth", 'Chest (Rogues\' Castle)', 'Fossil Island Wyverns', 'TzTok-Jad', '  Odd -- name  ']) {
      expect(monsterActivityId(`${subject}/Strategies`), subject).toBe(`monster:${bossKey(subject)}`);
    }
  });

  it('the five attributes a task can be named after, each with the word a sentence uses', () => {
    expect(ATTRIBUTE_WORDS).toEqual({ undead: 'undead', demon: 'a demon', dragon: 'a dragon', kalphite: 'a kalphite', leafy: 'leafy' });
    expect(Object.isFrozen(ATTRIBUTE_WORDS)).toBe(true);
  });
});

describe('slayer catalogue', () => {
  it('the fixtures: 117 entries, and a boss catalogue with fourteen setups', () => {
    const catalogue = slayerCatalogue();

    expect(Object.keys(catalogue)).toEqual(['categories', 'entry', 'unknown', 'activity', 'problems']);
    // The 118 categories of the monster data without "Bosses", in their order.
    expect(catalogue.categories).toEqual(categories().filter((category) => category !== 'Bosses'));
    expect(catalogue.categories).toHaveLength(117);
    expect(catalogue.problems).toEqual([]);
    // The twelve of the golden pages (the Abyssal Sire among them), and the two bosses among the
    // five Slayer gear pages.
    expect(slayerBosses().bosses.filter((entry) => entry.activity !== null).map((entry) => entry.key)).toEqual([
      'abyssal-sire', 'alchemical-hydra', 'chambers-of-xeric', 'dagannoth-prime', 'dagannoth-rex', 'dagannoth-supreme', 'doom-of-mokhaiotl',
      'grotesque-guardians', 'kril-tsutsaroth', 'sol-heredit', 'tzkal-zuk', 'vorkath', 'yama', 'zulrah',
    ]);
    for (const category of catalogue.categories) expect(Object.keys(catalogue.entry(category)), category).toEqual(ENTRY_KEYS);
  });

  it('catalogue: Trolls is T1 with the five tables of its task page and no general table', () => {
    const trolls = slayerEntry('Trolls');

    expect(trolls).toMatchObject({
      category: 'Trolls',
      taskKey: 'trolls',
      tier: 'T1',
      taskPage: 'Slayer task/Trolls',
      wikiPage: 'Slayer task/Trolls',
      specials: [],
      ownTable: false,
      opens: 'slayer:trolls',
    });
    expect(trolls.activity).toMatchObject({
      id: 'slayer:trolls',
      kind: 'slayerTask',
      title: 'Trolls',
      skilling: false,
      categories: ['Trolls'],
      slayer: { category: 'Trolls', taskNames: [], tier: 'T1', ownTable: false },
      extras: [],
    });
    expect(trolls.activity.wikiPages).toEqual([{ title: 'Slayer task/Trolls', role: 'taskPage', revid: null, fetchedAt: FIXTURE_NOW, stale: false }]);
    expect(shown(trolls.activity)).toEqual([
      ['Melee (Low level)', 'table', 'wiki'],
      ['Magic (Low level)', 'table', 'wiki'],
      ['Melee (Ice trolls)', 'table', 'wiki'],
      ['Melee (Mountain trolls)', 'table', 'wiki'],
      ['Magic', 'table', 'wiki'],
    ]);
    expect(trolls.activity.variants.map((variant) => variant.page)).toEqual(Array(5).fill('Slayer task/Trolls'));
    // The 58 rows of the category, each named by name, version and page.
    expect(trolls.monsters).toEqual(rowsOf('Trolls'));
    expect(trolls.activity.monsters).toHaveLength(58);
    expect(trolls.activity.monsters[0]).toEqual({ name: trolls.monsters[0].name, version: '', page: trolls.monsters[0].page });
  });

  it('catalogue: Kurask is T1; the page Slayer task/Kurasks is found although its key is not the category', () => {
    const kurask = slayerEntry('Kurask');

    // The infobox of the page names it "Kurask"; its key is "Kurasks".
    expect(kurask).toMatchObject({ tier: 'T1', taskPage: 'Slayer task/Kurasks', wikiPage: 'Slayer task/Kurasks', taskKey: 'kurask' });
    expect(pagesOf(kurask.activity)).toEqual([['Slayer task/Kurasks', 'taskPage']]);
    expect(shown(kurask.activity)).toEqual([['Melee', 'table', 'wiki'], ['Range', 'table', 'wiki'], ['Mage', 'table', 'wiki']]);
  });

  it('catalogue: Blue Dragons is T2: the five general tables, and Vorkath as a choice', () => {
    const blue = slayerEntry('Blue Dragons');

    expect(blue).toMatchObject({ tier: 'T2', taskKey: 'blue dragons', taskPage: 'Slayer task/Blue dragons', wikiPage: 'Slayer task/Blue dragons', ownTable: false });
    expect(blue.specials).toEqual([
      { activityId: 'boss:vorkath', kind: 'boss', label: 'Vorkath (boss): wiki setup', page: 'Vorkath/Strategies', own: false },
    ]);
    expect(blue.activity).toMatchObject({
      id: 'slayer:blue dragons',
      kind: 'slayerTask',
      title: 'Blue Dragons',
      categories: ['Blue Dragons'],
      slayer: { category: 'Blue Dragons', taskNames: [], tier: 'T2', ownTable: false },
    });
    // The task page has no loadout and no inventory: the general page is the only one.
    expect(pagesOf(blue.activity)).toEqual([[GENERIC_PAGE, 'generic']]);
    expect(shown(blue.activity)).toEqual(GENERIC_LABELS.map((label) => [label, 'table', 'wikiGeneric']));
    // The choice is never made for the user: no variant stands on a page of Vorkath.
    expect(blue.activity.variants.map((variant) => variant.page)).toEqual(Array(5).fill(GENERIC_PAGE));
    // Vorkath's two rows are monsters of the task all the same.
    expect(blue.activity.monsters.filter((monster) => monster.page === 'Vorkath')).toEqual([
      { name: 'Vorkath', version: 'Dragon Slayer II', page: 'Vorkath' },
      { name: 'Vorkath', version: 'Post-quest', page: 'Vorkath' },
    ]);
  });

  it('catalogue: Basilisks is T2 through the page of the Basilisk Knight', () => {
    const basilisks = slayerEntry('Basilisks');

    expect(basilisks.tier).toBe('T2');
    expect(basilisks.specials).toEqual([
      { activityId: 'monster:basilisk-knight', kind: 'monster', label: 'Basilisk Knight: wiki setup', page: 'Basilisk Knight/Strategies', own: false },
    ]);
    expect(shown(basilisks.activity)).toEqual(GENERIC_LABELS.map((label) => [label, 'table', 'wikiGeneric']));

    const { activity, entry } = slayerCatalogue().activity('monster:basilisk-knight');
    // A special monster can be a choice of several tasks: it belongs to none.
    expect(entry).toBeNull();
    expect(activity).toMatchObject({ id: 'monster:basilisk-knight', kind: 'monster', title: 'Basilisk Knight', skilling: false, categories: ['Basilisks'], slayer: null });
    expect(pagesOf(activity)).toEqual([['Basilisk Knight/Strategies', 'strategy']]);
    expect(shown(activity)).toEqual([['Ranged', 'table', 'wiki'], ['Melee', 'table', 'wiki'], ['Magic', 'table', 'wiki']]);
    // The rows of that monster page, not the thirteen of the category.
    expect(activity.monsters).toEqual([{ name: 'Basilisk Knight', version: '', page: 'Basilisk Knight' }]);
  });

  it('catalogue: Hydras offers the Alchemical Hydra, Gargoyles the Grotesque Guardians', () => {
    expect(slayerEntry('Hydras')).toMatchObject({
      tier: 'T2',
      specials: [{ activityId: 'boss:alchemical-hydra', kind: 'boss', label: 'Alchemical Hydra (boss): wiki setup', page: 'Alchemical Hydra/Strategies', own: false }],
    });
    expect(slayerEntry('Gargoyles').specials).toEqual([
      { activityId: 'boss:grotesque-guardians', kind: 'boss', label: 'Grotesque Guardians (boss): wiki setup', page: 'Grotesque Guardians/Strategies', own: false },
    ]);
    // "Alchemical Hydra" is a monster page of the category and its strategy page a gear page,
    // but it is the page of a boss: it is offered once, as the boss, and is no monster activity.
    expect(slayerCatalogue().activity('monster:alchemical-hydra')).toBeNull();
    // A boss activity is none of the catalogue's business.
    expect(slayerCatalogue().activity('boss:alchemical-hydra')).toBeNull();
  });

  it('a boss without a setup is no choice', () => {
    // The Kalphite Queen's rows carry "Kalphite", and the fixtures have no gear page of hers.
    expect(slayerBosses().bosses.find((entry) => entry.key === 'kalphite-queen')).toMatchObject({ categories: ['Kalphite'], activity: null });
    expect(slayerEntry('Kalphite')).toMatchObject({ tier: 'T3', specials: [] });
  });

  it('catalogue: Banshees is T3: the general tables; its task page adds no variant', () => {
    const banshees = slayerEntry('Banshees');

    expect(banshees).toMatchObject({ tier: 'T3', taskPage: 'Slayer task/Banshees', wikiPage: 'Slayer task/Banshees', specials: [], ownTable: false });
    expect(pagesOf(banshees.activity)).toEqual([[GENERIC_PAGE, 'generic']]);
    expect(shown(banshees.activity)).toEqual(GENERIC_LABELS.map((label) => [label, 'table', 'wikiGeneric']));
    expect(banshees.activity.slayer).toEqual({ category: 'Banshees', taskNames: [], tier: 'T3', ownTable: false });
    expect(banshees.activity.monsters).toHaveLength(6);
  });

  it('catalogue: Cave Horrors is T3 and carries the five example loadouts of its task page', () => {
    const horrors = slayerEntry('Cave Horrors');

    expect(horrors).toMatchObject({ tier: 'T3', taskPage: 'Slayer task/Cave horrors', specials: [] });
    expect(pagesOf(horrors.activity)).toEqual([[GENERIC_PAGE, 'generic'], ['Slayer task/Cave horrors', 'taskPage']]);
    // Ten variants: the general tables, then what the wiki wrote for this task.
    expect(shown(horrors.activity)).toEqual([
      ...GENERIC_LABELS.map((label) => [label, 'table', 'wikiGeneric']),
      ['Prayer Melee', 'example', 'wiki'],
      ['Witchwood Melee', 'example', 'wiki'],
      ['Ranged safespot', 'example', 'wiki'],
      ['Slayer Maxed Melee', 'example', 'wiki'],
      ['Slayer Maxed ranged', 'example', 'wiki'],
    ]);
    expect(horrors.activity.variants.slice(5).map((variant) => variant.page)).toEqual(Array(5).fill('Slayer task/Cave horrors'));
  });

  it('catalogue: Rockslugs has no task page; its wiki link is the page Rockslug', () => {
    const rockslugs = slayerEntry('Rockslugs');

    expect(slayerTasksValue().titles.filter((title) => /rockslug/i.test(title))).toEqual([]);
    expect(rockslugs).toMatchObject({ tier: 'T3', taskPage: null, wikiPage: 'Rockslug' });
    expect(pagesOf(rockslugs.activity)).toEqual([[GENERIC_PAGE, 'generic']]);
    // "Frost dragon" is the category without its "s", in the wiki's own spelling of the page.
    expect(slayerEntry('Frost Dragons')).toMatchObject({ taskPage: null, wikiPage: 'Frost dragon' });
    // No page is called "Revenant", and no task page or special page names the category: no
    // link at all, rather than one to whichever monster page comes first.
    expect(slayerEntry('Revenants')).toMatchObject({ taskPage: null, wikiPage: null });
    // With the page named after the category among the gear tables, that page is the link.
    expect(withPages(['Revenants/Strategies']).entry('Revenants')).toMatchObject({ taskPage: null, wikiPage: 'Revenants/Strategies' });

    // A category without a task page and without a monster row has nothing to link.
    expect(slayerEntry('Sourhogs')).toMatchObject({ taskPage: null, wikiPage: null, monsters: [], monsterPages: [] });
  });

  it('catalogue: Slayer task/Dragons has no infobox and belongs to no category', () => {
    for (const category of slayerCatalogue().categories) expect(slayerEntry(category).taskPage, category).not.toBe('Slayer task/Dragons');

    // Not even a category of that very name gets it: the page is a list of other task pages.
    const named = build({ categories: [...categories(), 'Dragons'] });
    expect(named.entry('Dragons')).toMatchObject({ category: 'Dragons', taskPage: null, tier: 'T3' });
    // A page whose text is not at hand is joined by its key alone.
    const pages = { ...slayerTasksValue().pages, 'Slayer task/Dragons': { ...slayerTasksValue().pages['Slayer task/Dragons'], content: null } };
    const unread = build({ categories: [...categories(), 'Dragons'], slayerTasks: { ...slayerTasksValue(), pages } });
    expect(unread.entry('Dragons').taskPage).toBe('Slayer task/Dragons');
  });

  it('catalogue: the eight page aliases lead to their pages', () => {
    // None of the eight has its text in the fixtures: the titles alone decide.
    const led = [
      ['Suqahs', 'Slayer task/Suqah'],
      ['Aquanite', 'Slayer task/Aquanites'],
      ['Kalphite', 'Slayer task/Kalphites'],
      ['Cave Kraken', 'Slayer task/Cave krakens'],
      ['Pirates', 'Slayer task/Pirate'],
      ['Lesser Demons', 'Slayer task/Lesser demon'],
      ['Mutated Zygomites', 'Slayer task/Zygomites'],
      ['Wall Beasts', 'Slayer task/Wall beast'],
    ];

    expect(tables().slayerTaskAliases.pages.map((row) => [row.category, row.page])).toEqual(led);
    for (const [category, page] of led) {
      expect(slayerTasksValue().pages[page].content, page).toBeNull();
      expect(slayerEntry(category), category).toMatchObject({ taskPage: page, wikiPage: page });
    }
    // Without the table none of them is found, and nothing else changes.
    const bare = build({ aliases: null });
    for (const [category] of led) expect(bare.entry(category).taskPage, category).toBeNull();
    expect(bare.entry('Banshees').taskPage).toBe('Slayer task/Banshees');
    // A page found by its key, without regard to case: "Slayer task/Hill giants".
    expect(slayerEntry('Hill Giants').taskPage).toBe('Slayer task/Hill giants');
  });

  it('catalogue: a name that is no category has no entry; unknown() is slayer:unknown with the general tables and no monster', () => {
    const catalogue = slayerCatalogue();

    for (const name of ['Frost wyrms', '', 'Blue dragon', 'unknown', null, undefined, 7]) expect(catalogue.entry(name), String(name)).toBeNull();
    // A category is found without regard to case, and is always the data's spelling.
    expect(catalogue.entry('blue dragons')).toBe(catalogue.entry('Blue Dragons'));
    expect(catalogue.entry('BLUE DRAGONS').category).toBe('Blue Dragons');

    const unknown = catalogue.unknown();
    expect(Object.keys(unknown)).toEqual(ENTRY_KEYS);
    expect(unknown).toMatchObject({
      category: null,
      taskKey: null,
      tier: 'T4',
      taskPage: null,
      wikiPage: null,
      specials: [],
      ownTable: false,
      opens: 'slayer:unknown',
      monsters: [],
      monsterPages: [],
      attribute: null,
    });
    expect(unknown.activity).toMatchObject({
      id: 'slayer:unknown',
      kind: 'slayerTask',
      categories: [],
      slayer: { category: null, taskNames: [], tier: 'T4', ownTable: false },
      monsters: [],
      extras: [],
    });
    expect(pagesOf(unknown.activity)).toEqual([[GENERIC_PAGE, 'generic']]);
    expect(shown(unknown.activity)).toEqual(GENERIC_LABELS.map((label) => [label, 'table', 'wikiGeneric']));
    expect(catalogue.unknown()).toBe(unknown);
    expect(catalogue.activity(UNKNOWN_ACTIVITY)).toEqual({ activity: unknown.activity, entry: unknown });
  });

  it('catalogue: "Bosses" is a category of the data and no entry', () => {
    const catalogue = slayerCatalogue();

    expect(categories()).toContain('Bosses');
    expect(catalogue.categories).not.toContain('Bosses');
    for (const name of ['Bosses', 'bosses', 'BOSSES']) expect(catalogue.entry(name), name).toBeNull();
    expect(catalogue.activity('slayer:bosses')).toBeNull();
    // 68 fixture rows carry the value (60, and the 8 rows of the six Wilderness bosses the slice
    // holds since the Wilderness plan), and none of them makes it a task.
    expect(rowsOf('Bosses')).toHaveLength(68);
  });

  it('catalogue: bosses that share a strategy page are one choice', () => {
    const dagannoth = slayerEntry('Dagannoth');

    // The fixture rows of the category are those of the three kings, who share one page.
    expect(dagannoth.monsters.map((row) => row.page)).toEqual(['Dagannoth Rex', 'Dagannoth Supreme', 'Dagannoth Prime']);
    expect(dagannoth.specials).toEqual([
      { activityId: 'boss:dagannoth-prime', kind: 'boss', label: 'Dagannoth Kings (boss): wiki setup', page: 'Dagannoth Kings/Strategies', own: false },
    ]);
    expect(dagannoth.tier).toBe('T2');
  });

  it('bosses that share a page stand under their boss-task name without "The", else under their names', () => {
    const shared = { strategyPage: 'Twins/Strategies' };
    const specialsOf = (bosses) => build({ bosses }).entry('Banshees').specials;

    expect(specialsOf([boss('one', 'One', { ...shared, slayerTaskName: 'The Twins' }), boss('two', 'Two', { ...shared, slayerTaskName: 'The Twins' })])).toEqual([
      { activityId: 'boss:one', kind: 'boss', label: 'Twins (boss): wiki setup', page: 'Twins/Strategies', own: false },
    ]);
    // No name in common: both are named, in table order.
    expect(specialsOf([boss('one', 'One', { ...shared, slayerTaskName: 'The Twins' }), boss('two', 'Two', shared)]).map((special) => special.label)).toEqual([
      'One, Two (boss): wiki setup',
    ]);
    // Bosses with pages of their own are a choice each, in table order; one alone keeps its
    // own name, whatever its task is called.
    expect(specialsOf([boss('two', 'Two', { slayerTaskName: 'The Second' }), boss('one', 'One')]).map((special) => [special.activityId, special.label, special.page])).toEqual([
      ['boss:two', 'Two (boss): wiki setup', 'Two/Strategies'],
      ['boss:one', 'One (boss): wiki setup', 'One/Strategies'],
    ]);
    // A boss of another category, and one without a setup, are no choice.
    expect(specialsOf([boss('one', 'One', { categories: ['Trolls'] }), boss('two', 'Two', { activity: null })])).toEqual([]);
    // The category of a boss is compared without regard to case.
    expect(specialsOf([boss('one', 'One', { categories: ['banshees'] })])).toHaveLength(1);
  });

  it("catalogue: the nine categories whose special is the wiki's own table for the task are marked, and no other", () => {
    // The nine of the saved data (section 12 of the stage 3a plan): the six of D34, whose one
    // monster page has a strategy page of its own or that have a page named after the category,
    // and the three whose page of a monster named like the category is one of several.
    const own = [
      'Frost dragon/Strategies', 'Lava dragon/Strategies', 'Skeletal Wyvern/Strategies', 'Venator/Strategies', 'Metal dragons/Strategies', 'Revenants/Strategies',
      'Aviansie/Strategies', 'Green dragon/Strategies', 'Smoke devil/Strategies',
    ];
    // The fixtures hold no monster rows of the three: rows of their monster pages as the saved
    // data names them, each a row of the Banshees under another page and category. Kree'arra and
    // the Thermonuclear smoke devil are bosses without a setup in the fixtures: no choice.
    const row = (page, category) => ({ ...rowsOf('Banshees')[0], page, sub: page, name: page, categories: [category] });
    const more = [
      ...['Aviansie', "Kree'arra", 'Flight Kilisa', 'Wingman Skree', 'Flockleader Geerin', 'Reanimated aviansie'].map((page) => row(page, 'Aviansie')),
      ...['Elvarg', 'Green dragon'].map((page) => row(page, 'Green Dragons')),
      ...['Smoke devil', 'Thermonuclear smoke devil', 'Nuclear smoke devil', 'Bloodthirsty smoke devil'].map((page) => row(page, 'Smoke Devils')),
    ];
    const catalogue = withPages(own, { monsters: [...monsterRows({ attributes: true }), ...more] });
    // The 21 categories whose monster rows the fixtures hold whole, and the three above.
    const whole = [
      'Trolls', 'Kurask', 'Turoth', 'Banshees', 'Lizards', 'Cave Horrors', 'Basilisks', 'Hydras', 'Gargoyles', 'Blue Dragons', 'Rockslugs',
      'Kalphite', 'Greater Demons', 'Lizardmen', 'Gryphons', 'Frost Dragons', 'Lava Dragons', 'Skeletal Wyverns', 'Venators', 'Metal Dragons', 'Revenants',
      'Aviansie', 'Green Dragons', 'Smoke Devils',
    ];
    const marked = whole.filter((category) => catalogue.entry(category).ownTable);

    expect(marked).toEqual(['Frost Dragons', 'Lava Dragons', 'Skeletal Wyverns', 'Venators', 'Metal Dragons', 'Revenants', 'Aviansie', 'Green Dragons', 'Smoke Devils']);
    // A category named in the plural opens on the page of its monster named in the singular.
    expect(catalogue.entry('Green Dragons')).toMatchObject({ tier: 'T2', opens: 'monster:green-dragon', specials: [{ page: 'Green dragon/Strategies', own: true }] });
    expect(catalogue.entry('Smoke Devils')).toMatchObject({ tier: 'T2', opens: 'monster:smoke-devil', specials: [{ page: 'Smoke devil/Strategies', own: true }] });
    expect(catalogue.entry('Aviansie')).toMatchObject({ tier: 'T2', opens: 'monster:aviansie', specials: [{ page: 'Aviansie/Strategies', own: true }] });
    // The entry, its activity and the special say the same. A marked task opens on the special
    // that is the wiki's own table for it; every other one on its own activity.
    for (const category of whole) {
      const entry = catalogue.entry(category);
      expect(entry.activity.slayer.ownTable, category).toBe(marked.includes(category));
      expect(entry.specials.some((special) => special.own), category).toBe(marked.includes(category));
      expect(entry.opens, category).toBe(marked.includes(category) ? entry.specials.find((special) => special.own).activityId : slayerActivityId(category));
    }
    expect(catalogue.entry('Frost Dragons').opens).toBe('monster:frost-dragon');
    expect(catalogue.entry('Revenants').opens).toBe('monster:revenants');

    // One monster page, with a strategy page of its own.
    expect(catalogue.entry('Frost Dragons')).toMatchObject({
      tier: 'T2',
      specials: [{ activityId: 'monster:frost-dragon', kind: 'monster', label: 'Frost dragon: wiki setup', page: 'Frost dragon/Strategies', own: true }],
    });
    expect(catalogue.entry('Skeletal Wyverns').specials).toEqual([
      { activityId: 'monster:skeletal-wyvern', kind: 'monster', label: 'Skeletal Wyvern: wiki setup', page: 'Skeletal Wyvern/Strategies', own: true },
    ]);
    // A page named after the category: its monsters are those of the category.
    expect(catalogue.entry('Metal Dragons').specials).toEqual([
      { activityId: 'monster:metal-dragons', kind: 'monster', label: 'Metal dragons: wiki setup', page: 'Metal dragons/Strategies', own: true },
    ]);
    const metal = catalogue.activity('monster:metal-dragons').activity;
    expect(metal).toMatchObject({ kind: 'monster', title: 'Metal dragons', categories: ['Metal Dragons'], slayer: null });
    expect(metal.monsters).toHaveLength(10);
    // The rows of the Revenants carry "Ghosts" too.
    expect(catalogue.activity('monster:revenants').activity.categories).toEqual(['Revenants', 'Ghosts']);
    // The general setup still opens: the page is a choice, never a variant of the task.
    expect(catalogue.entry('Revenants').activity.variants.map((variant) => variant.page)).toEqual(Array(5).fill(GENERIC_PAGE));

    // A boss, and one monster page of twelve, are not the task's own table, and are never
    // chosen for the user: the task opens on its general setup.
    expect(catalogue.entry('Blue Dragons').specials.map((special) => [special.activityId, special.own])).toEqual([['boss:vorkath', false]]);
    expect(catalogue.entry('Blue Dragons').opens).toBe('slayer:blue dragons');
    expect(catalogue.entry('Basilisks').specials.map((special) => [special.activityId, special.own])).toEqual([['monster:basilisk-knight', false]]);
    expect(catalogue.entry('Basilisks').opens).toBe('slayer:basilisks');
    // Twelve monster pages, the Basilisk (unused) among them, which is no monster of a task.
    expect(new Set(catalogue.entry('Basilisks').monsters.map((row) => row.page)).size).toBe(11);
    // "Venator" is the only monster page of Venators and one of several of Vampyres, where the
    // fixtures hold no other row of that category: the mark is the category's, not the page's.
    expect(catalogue.entry('Venators').specials[0]).toMatchObject({ page: 'Venator/Strategies', own: true });
  });

  it("a monster page named like its category is the wiki's own table for the task, also as one monster page of several", () => {
    // As "Aviansie" on the wiki: the category, one of its monster pages and that page's strategy
    // page share the name. It is found as the monster's page, and is the table the wiki wrote
    // for the task's own monster: the task opens on it (the ruling on Q3 of the stage 3a plan).
    const row = (page) => ({ ...rowsOf('Banshees')[0], page, sub: page, name: page, categories: ['Aviansie'] });
    const catalogue = withPages(['Aviansie/Strategies'], { monsters: [row('Aviansie'), row('Flight Kilisa')], categories: ['Aviansie'] });

    expect(catalogue.entry('Aviansie').specials).toEqual([
      { activityId: 'monster:aviansie', kind: 'monster', label: 'Aviansie: wiki setup', page: 'Aviansie/Strategies', own: true },
    ]);
    expect(catalogue.entry('Aviansie')).toMatchObject({ tier: 'T2', ownTable: true, opens: 'monster:aviansie' });
    expect(catalogue.entry('Aviansie').activity.slayer).toMatchObject({ ownTable: true });
    expect(catalogue.activity('monster:aviansie').activity.monsters).toEqual([{ name: 'Aviansie', version: '', page: 'Aviansie' }]);
    // Alone on its category it is the task's own table too, as the Frost dragon's.
    const alone = withPages(['Aviansie/Strategies'], { monsters: [row('Aviansie')], categories: ['Aviansie'] });
    expect(alone.entry('Aviansie')).toMatchObject({ ownTable: true, opens: 'monster:aviansie', specials: [{ own: true }] });
    // Named like the category without its final "s", in another case.
    const plural = (page) => ({ ...row(page), categories: ['Aviansies'] });
    const spelled = withPages(['aviansie/Strategies'], { monsters: [plural('aviansie'), plural('Flight Kilisa')], categories: ['Aviansies'] });
    expect(spelled.entry('Aviansies')).toMatchObject({ ownTable: true, opens: 'monster:aviansie' });
    // A monster page of several that is named otherwise is a special monster of the task, and
    // the task opens on its general setup.
    const other = withPages(['Flight Kilisa/Strategies'], { monsters: [row('Aviansie'), row('Flight Kilisa')], categories: ['Aviansie'] });
    expect(other.entry('Aviansie')).toMatchObject({ ownTable: false, opens: 'slayer:aviansie', specials: [{ page: 'Flight Kilisa/Strategies', own: false }] });
  });

  it('catalogue: a category with a page named after it that has a task page of its own is T1 and not marked', () => {
    const catalogue = withPages(['Trolls/Strategies']);
    const trolls = catalogue.entry('Trolls');

    expect(trolls.tier).toBe('T1');
    expect(trolls.specials).toEqual([
      { activityId: 'monster:trolls', kind: 'monster', label: 'Trolls: wiki setup', page: 'Trolls/Strategies', own: true },
    ]);
    expect(trolls.ownTable).toBe(false);
    expect(trolls.activity.slayer).toEqual({ category: 'Trolls', taskNames: [], tier: 'T1', ownTable: false });
    expect(pagesOf(trolls.activity)).toEqual([['Slayer task/Trolls', 'taskPage']]);
  });

  it('catalogue: a page named after the category is offered when no boss and no monster page is', () => {
    const catalogue = withPages(['Banshees/Strategies']);
    const banshees = catalogue.entry('Banshees');

    expect(banshees.tier).toBe('T2');
    expect(banshees.specials).toEqual([
      { activityId: 'monster:banshees', kind: 'monster', label: 'Banshees: wiki setup', page: 'Banshees/Strategies', own: true },
    ]);
    expect(banshees.ownTable).toBe(true);
    const { activity } = catalogue.activity('monster:banshees');
    expect(activity).toMatchObject({ id: 'monster:banshees', kind: 'monster', title: 'Banshees', categories: ['Banshees'] });
    expect(activity.monsters).toEqual(banshees.activity.monsters);
    // The title is compared without regard to case, and a page without a setup is no choice.
    expect(withPages(['banshees/Strategies']).entry('Banshees').specials.map((special) => special.page)).toEqual(['banshees/Strategies']);
    const empty = build({ gearTitles: [...gearTitles(), 'Banshees/Strategies'], pages: (title) => (title === 'Banshees/Strategies' ? { ...slayerParsedPage('Basilisk Knight/Strategies'), title, variants: [] } : slayerPages(title)) });
    expect(empty.entry('Banshees')).toMatchObject({ tier: 'T3', specials: [] });
    expect(empty.activity('monster:banshees')).toBeNull();
  });

  it('a strategy page is a choice only of a category it belongs to, and in the order of the gear tables', () => {
    // Two monster pages of the Basilisks with a page each: the gear tables list the Sentinel first.
    const catalogue = build({
      gearTitles: ['Basilisk Sentinel/Strategies', ...gearTitles(), 'Nightmare Zone/Strategies'],
      pages: (title) => (gearTitles().includes(title) ? slayerPages(title) : pageAs(title, slayerParsedPage('Basilisk Knight/Strategies'))),
    });

    expect(catalogue.entry('Basilisks').specials.map((special) => special.activityId)).toEqual(['monster:basilisk-sentinel', 'monster:basilisk-knight']);
    // A strategy page of no monster and no category is offered nowhere and is no activity.
    expect(catalogue.activity('monster:nightmare-zone')).toBeNull();
    expect(catalogue.categories.filter((category) => catalogue.entry(category).specials.some((special) => special.page === 'Nightmare Zone/Strategies'))).toEqual([]);
    // An id of the right form that names nothing.
    for (const id of ['monster:', 'monster:nothing', 'slayer:', 'slayer:nothing', 'boss:vorkath', 'vorkath', '', null, 7]) expect(catalogue.activity(id), String(id)).toBeNull();
  });

  it('catalogue: without the general page a T3 entry has no activity and a T1 entry still has its own', () => {
    const catalogue = build({ pages: (title) => (title === GENERIC_PAGE ? null : slayerPages(title)) });

    expect(catalogue.entry('Banshees')).toMatchObject({ tier: 'T3', taskPage: 'Slayer task/Banshees', activity: null });
    expect(catalogue.entry('Blue Dragons')).toMatchObject({ tier: 'T2', activity: null, specials: [{ activityId: 'boss:vorkath' }] });
    expect(catalogue.entry('Banshees').monsters).toHaveLength(6);
    expect(catalogue.activity('slayer:banshees')).toBeNull();
    expect(catalogue.unknown()).toMatchObject({ tier: 'T4', activity: null });
    expect(catalogue.activity(UNKNOWN_ACTIVITY)).toBeNull();

    const trolls = catalogue.entry('Trolls');
    expect(trolls.tier).toBe('T1');
    expect(trolls.activity.variants).toHaveLength(5);
    expect(catalogue.activity('slayer:trolls')).toEqual({ activity: trolls.activity, entry: trolls });
  });

  it('catalogue: without the slayer-tasks dataset Trolls is still T1 and Banshees has no task page', () => {
    // The engines then hand over the gear pages alone.
    const catalogue = build({ slayerTasks: null, pages: (title) => (gearTitles().includes(title) ? slayerPages(title) : null) });

    expect(catalogue.entry('Trolls')).toMatchObject({ tier: 'T1', taskPage: 'Slayer task/Trolls' });
    expect(catalogue.entry('Trolls').activity.variants).toHaveLength(5);
    // The wiki link falls back to the monster's page; the general tables are all that is shown.
    expect(catalogue.entry('Banshees')).toMatchObject({ tier: 'T3', taskPage: null, wikiPage: 'Banshee' });
    expect(catalogue.entry('Cave Horrors').activity.variants).toHaveLength(5);
    expect(catalogue.entry('Blue Dragons')).toMatchObject({ tier: 'T2', taskPage: null });
    // A gear page whose key is not its category needs the text of the dataset for its infobox.
    expect(catalogue.entry('Kurask')).toMatchObject({ tier: 'T3', taskPage: null });
    // A missing dataset is no broken reference: the eight alias rows are not reported.
    expect(catalogue.problems).toEqual([]);
  });

  it('nothing throws for a missing dataset: no monsters, no gear tables, no item data', () => {
    const noMonsters = build({ monsters: null, categories: [] });
    expect(noMonsters.categories).toEqual([]);
    expect(noMonsters.entry('Banshees')).toBeNull();
    expect(noMonsters.unknown().activity.variants).toHaveLength(5);

    // The categories without their rows: an entry with no monster.
    const noRows = build({ monsters: null });
    expect(noRows.entry('Banshees')).toMatchObject({ tier: 'T3', monsters: [], monsterPages: [], attribute: null, wikiPage: 'Slayer task/Banshees' });
    expect(noRows.entry('Banshees').activity.monsters).toEqual([]);

    const noGear = build({ gearTitles: null, pages: null, bosses: [] });
    expect(noGear.entry('Trolls')).toMatchObject({ tier: 'T3', taskPage: 'Slayer task/Trolls', activity: null, specials: [] });
    expect(noGear.unknown().activity).toBeNull();
    expect(noGear.activity('monster:basilisk-knight')).toBeNull();

    const noItems = build({ env: { ...slayerCatalogueInput().env, index: null } });
    expect(noItems.entry('Trolls')).toMatchObject({ tier: 'T1', activity: null });
    expect(noItems.activity('monster:basilisk-knight')).toBeNull();
    expect(build({ env: null }).entry('Trolls').activity).toBeNull();

    for (const input of [undefined, null, {}]) {
      const bare = createSlayerCatalogue(input);
      expect(bare.categories).toEqual([]);
      expect(bare.problems).toEqual([]);
      expect(bare.entry('Trolls')).toBeNull();
      expect(bare.unknown()).toMatchObject({ tier: 'T4', activity: null });
      expect(bare.activity('slayer:trolls')).toBeNull();
    }
  });

  it('catalogue: the general tables of two categories are built apart', () => {
    const [banshees, turoth] = [slayerEntry('Banshees').activity, slayerEntry('Turoth').activity];

    expect(banshees.variants.map((variant) => variant.id)).toEqual(turoth.variants.map((variant) => variant.id));
    banshees.variants.forEach((variant, i) => {
      expect(variant).not.toBe(turoth.variants[i]);
      expect(variant.gear).not.toBe(turoth.variants[i].gear);
      expect(variant.gear.slots.head[0]).not.toBe(turoth.variants[i].gear.slots.head[0]);
    });
    // Each names its own monsters and its own task.
    expect(new Set(banshees.monsters.map((monster) => monster.page))).toEqual(new Set(rowsOf('Banshees').map((row) => row.page)));
    expect(new Set(turoth.monsters.map((monster) => monster.page))).toEqual(new Set(['Turoth', 'Spiked Turoth', 'Bloodthirsty Turoth']));
    expect([banshees.slayer.category, turoth.slayer.category]).toEqual(['Banshees', 'Turoth']);
    expect(banshees.wikiPages).not.toBe(turoth.wikiPages);
  });

  it('catalogue: an entry is built once', () => {
    const catalogue = build();
    let parsed = 0;
    const counting = build({ pages: (title) => { parsed += 1; return slayerPages(title); } });

    expect(catalogue.entry('Banshees')).toBe(catalogue.entry('Banshees'));
    expect(catalogue.activity('slayer:banshees').entry).toBe(catalogue.entry('Banshees'));
    expect(catalogue.activity('monster:basilisk-knight').activity).toBe(catalogue.activity('monster:basilisk-knight').activity);
    // Two catalogues share nothing they built.
    expect(build().entry('Banshees')).not.toBe(catalogue.entry('Banshees'));
    expect(build().entry('Banshees')).toEqual(catalogue.entry('Banshees'));

    // Nothing is read before an entry is asked for, and nothing again for the same entry.
    expect(parsed).toBe(0);
    counting.entry('Banshees');
    const afterFirst = parsed;
    expect(afterFirst).toBeGreaterThan(0);
    counting.entry('banshees');
    counting.activity('slayer:banshees');
    expect(parsed).toBe(afterFirst);
  });

  it('the attribute of a category is the one every row is known to carry', () => {
    // 21 rows, each a dragon; only Vorkath's two are undead as well.
    expect(slayerEntry('Blue Dragons').attribute).toBe('dragon');
    // Twelve revenants, each undead and spectral.
    expect(slayerEntry('Revenants').attribute).toBe('undead');
    // Four of the five Kurask rows are leafy; what a Bloodthirsty kurask is, the calculator does not say.
    expect(slayerEntry('Kurask').monsters.map((row) => row.attributes)).toEqual([['leafy'], ['leafy'], ['leafy'], null]);
    expect(slayerEntry('Kurask').attribute).toBeNull();
    // "vampyre3" is none of the five.
    expect(slayerEntry('Venators').attribute).toBeNull();
    // No row, no attribute.
    expect(slayerEntry('Sourhogs').attribute).toBeNull();
    // Read from a bucket answer with the field, the Bloodthirsty kurask is a monster without
    // attributes, and the answer is the same for another reason.
    expect(build({ monsters: monsterRows() }).entry('Kurask').attribute).toBeNull();
  });

  it('catalogue: a Deadman, Echo or unused version of a monster is no monster of the task', () => {
    const pagesOf = (category) => slayerEntry(category).monsterPages.map((page) => page.page);
    // Basilisk (unused), Kalphite Queen (Echo), K'ril Tsutsaroth (Deadman), Sulphur Lizard
    // (Deadman), Dawn (Echo) and Dusk (Echo) are monsters of the data, and no task is done on them.
    expect(pagesOf('Basilisks')).not.toContain('Basilisk (unused)');
    expect(pagesOf('Basilisks')).toContain('Basilisk');
    expect(pagesOf('Kalphite')).not.toContain('Kalphite Queen (Echo)');
    expect(pagesOf('Greater Demons')).not.toContain("K'ril Tsutsaroth (Deadman)");
    expect(pagesOf('Greater Demons')).toContain("K'ril Tsutsaroth");
    expect(pagesOf('Lizards')).not.toContain('Sulphur Lizard (Deadman)');
    expect(pagesOf('Gargoyles').filter((page) => page.includes('(Echo)'))).toEqual([]);
    // Nor of the task's activity, nor of the rows the entry holds.
    for (const category of ['Basilisks', 'Kalphite', 'Greater Demons', 'Lizards', 'Gargoyles']) {
      const entry = slayerEntry(category);
      expect(entry.activity.monsters.filter((monster) => /\((?:Deadman|Echo|unused)\)/.test(monster.page)), category).toEqual([]);
      expect(entry.monsters.filter((row) => /\((?:Deadman|Echo|unused)\)/.test(row.page)), category).toEqual([]);
    }
    // The choices are found as before: K'ril Tsutsaroth is the boss of a Greater demons task.
    expect(slayerEntry('Greater Demons').specials.map((special) => special.label)).toEqual(["K'ril Tsutsaroth (boss): wiki setup"]);

    // By the page's bracket, and by a version that says it is unused.
    expect(isTaskMonster({ page: 'Abyssal demon', sub: 'Abyssal demon#Standard' })).toBe(true);
    expect(isTaskMonster({ page: 'Greater abyssal demon (Deadman)', sub: 'Greater abyssal demon (Deadman)#Annihilation' })).toBe(false);
    expect(isTaskMonster({ page: 'Cerberus (Echo)', sub: null })).toBe(false);
    expect(isTaskMonster({ page: 'Cockatrice (unused)', sub: null })).toBe(false);
    expect(isTaskMonster({ page: 'Crawling Hand', sub: 'Crawling Hand#Level 11 (unused)' })).toBe(false);
    expect(isTaskMonster({ page: 'Minotaur', sub: 'Minotaur#Unused' })).toBe(false);
    // A word inside a name is no mark.
    expect(isTaskMonster({ page: 'Echo bat', sub: null })).toBe(true);
    // An attribute is shared by the monsters of the task alone: a row of the Deadman version
    // whose attributes are not known no longer keeps it from being said.
    const row = (page, attributes) => ({ ...rowsOf('Banshees')[0], page, sub: page, name: page, categories: ['Odd'], attributes });
    const odd = build({ categories: ['Odd'], monsters: [row('Odd', ['demon']), row('Odd (Deadman)', null)] });
    expect(odd.entry('Odd').attribute).toBe('demon');
  });

  it('catalogue: a monster page the wiki marks as gone is no monster of its task', () => {
    // Bloodthirst rockslug is a monster of Leagues IV, removed on 10 January 2024: its page,
    // saved by R3 of the Getting there plan, carries the banner Gone, and the shipped list of
    // travel pages names it among goneMonsterPages. The monster data still has its row.
    const pagesOf = (catalogue) => catalogue.entry('Rockslugs').monsterPages.map((page) => page.page);
    expect(pagesOf(build())).toEqual(['Rockslug', 'Giant rockslug', 'Bloodthirst rockslug']);
    const without = build({ gonePages: ['Bloodthirst rockslug', 'A page no row has'] });
    expect(pagesOf(without)).toEqual(['Rockslug', 'Giant rockslug']);
    expect(without.entry('Rockslugs').monsters.map((row) => row.page)).not.toContain('Bloodthirst rockslug');
    expect(without.entry('Rockslugs').activity.monsters.map((monster) => monster.page)).not.toContain('Bloodthirst rockslug');
    // Every other entry is as before, and so is the entry's tier and page.
    expect(without.entry('Rockslugs')).toMatchObject({ tier: build().entry('Rockslugs').tier, wikiPage: 'Rockslug' });
    expect(without.entry('Basilisks').monsterPages).toEqual(build().entry('Basilisks').monsterPages);
  });

  it("catalogue: a monster page shows the span of its rows' combat levels, their highest Slayer level and the attributes all of them carry", () => {
    // Turoth: four versions of level 83, 85, 87 and 89 on one page.
    expect(slayerEntry('Turoth').monsterPages).toEqual([
      { page: 'Turoth', combatLevels: [83, 89], slayerLevel: 55, attributes: ['leafy'] },
      { page: 'Spiked Turoth', combatLevels: [244, 244], slayerLevel: 55, attributes: ['leafy'] },
      // The calculator does not list it: its attributes are not known, which is not "none".
      { page: 'Bloodthirsty Turoth', combatLevels: [366, 366], slayerLevel: 55, attributes: null },
    ]);
    // Blue Dragons, in the order of the data. Vorkath's two rows are level 392 and 732; no row
    // of the category states a Slayer level. A Baby blue dragon is not fiery.
    expect(slayerEntry('Blue Dragons').monsterPages).toEqual([
      { page: 'Blue dragon', combatLevels: [111, 111], slayerLevel: null, attributes: ['dragon', 'fiery'] },
      { page: 'Baby blue dragon', combatLevels: [48, 48], slayerLevel: null, attributes: ['dragon'] },
      { page: 'Brutal blue dragon', combatLevels: [271, 271], slayerLevel: null, attributes: ['dragon', 'fiery'] },
      { page: 'Vorkath', combatLevels: [392, 732], slayerLevel: null, attributes: ['dragon', 'undead', 'fiery'] },
    ]);
    // Known to have none.
    expect(slayerEntry('Rockslugs').monsterPages[0]).toEqual({ page: 'Rockslug', combatLevels: [29, 29], slayerLevel: 20, attributes: [] });

    // Only what every row of the page carries; a row without a level is passed over, and a
    // page none of whose rows states one has none.
    const row = (sub, more) => ({ ...rowsOf('Banshees')[0], page: 'Odd', sub, name: 'Odd', categories: ['Odd'], combatLevel: null, slayerLevel: null, ...more });
    const odd = build({ categories: ['Odd'], monsters: [row('Odd#1', { attributes: ['demon', 'fiery'], combatLevel: 7 }), row('Odd#2', { attributes: ['fiery', 'undead'] })] });
    expect(odd.entry('Odd').monsterPages).toEqual([{ page: 'Odd', combatLevels: [7, 7], slayerLevel: null, attributes: ['fiery'] }]);
    const bare = build({ categories: ['Odd'], monsters: [row('Odd#1', { attributes: [] })] });
    expect(bare.entry('Odd').monsterPages).toEqual([{ page: 'Odd', combatLevels: null, slayerLevel: null, attributes: [] }]);
  });

  it('problems name an alias to a page the data lacks, and a category that would pass for the unknown task', () => {
    const aliases = { ...tables().slayerTaskAliases, pages: [{ category: 'Banshees', page: 'Slayer task/Banshee' }, { category: 'Suqahs', page: 'Slayer task/Suqah' }, null, { category: 'Frost wyrms', page: 'Slayer task/Nothing' }] };
    const catalogue = build({ aliases, categories: [...categories(), 'Unknown'] });

    expect(catalogue.problems).toEqual([
      'the category "Unknown" has the activity id of an unknown task',
      'page of "Banshees": the wiki has no page "Slayer task/Banshee"',
    ]);
    // The row that leads nowhere is passed over; the page is found as without it.
    expect(catalogue.entry('Banshees').taskPage).toBe('Slayer task/Banshees');
    expect(catalogue.entry('Suqahs').taskPage).toBe('Slayer task/Suqah');
    // The id belongs to the unknown task.
    expect(catalogue.activity(UNKNOWN_ACTIVITY).entry).toBe(catalogue.unknown());
    expect(catalogue.entry('Unknown').activity.id).toBe(UNKNOWN_ACTIVITY);
  });

  it('catalogue: what an entry holds survives structuredClone', () => {
    const catalogue = slayerCatalogue();

    for (const category of ['Trolls', 'Blue Dragons', 'Cave Horrors', 'Basilisks', 'Sourhogs']) {
      const entry = catalogue.entry(category);
      expect(structuredClone(entry), category).toEqual(entry);
      expect(JSON.parse(JSON.stringify(entry)), category).toEqual(entry);
    }
    expect(structuredClone(catalogue.unknown())).toEqual(catalogue.unknown());
    expect(structuredClone(catalogue.activity('monster:basilisk-knight'))).toEqual(catalogue.activity('monster:basilisk-knight'));
    expect(structuredClone(catalogue.categories)).toEqual(catalogue.categories);
    // The catalogue itself holds functions and stays in the main process.
    expect(() => structuredClone(catalogue)).toThrow();
  });

  it('builds the same entry from the same data and changes nothing it is given', () => {
    // The fixtures are frozen: a write into the rows, the pages or the tables would throw.
    const input = slayerCatalogueInput();
    const [first, second] = [createSlayerCatalogue(input), createSlayerCatalogue(input)];

    for (const category of ['Trolls', 'Hydras', 'Cave Horrors']) expect(second.entry(category), category).toEqual(first.entry(category));
    // The rows are those of the dataset, not copies; the activity names them anew.
    expect(first.entry('Trolls').monsters[0]).toBe(rowsOf('Trolls')[0]);
    expect(Object.isFrozen(first.entry('Trolls'))).toBe(false);
  });
});
