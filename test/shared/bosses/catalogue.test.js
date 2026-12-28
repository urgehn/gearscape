// The boss catalogue (amendment 13.1, 13.6, 13.7): one entry per row of boss-keys.json, joined
// with the gear tables, the monster rows, the page "Boss", the Bossing Ladder, the money making
// guides and the Combat Achievements. The fixture catalogue is built over the thirteen golden
// pages and the monster slice, so most rows have no setup and no monster row there; the Boss
// page, the ladder, the guides and the Combat Achievements are whole.
import { describe, expect, it } from 'vitest';
import { buildCatalogue, guidesOf, pageHard } from '../../../src/shared/bosses/catalogue.js';
import { LADDER_TIERS } from '../../../src/shared/bosses/ladder.js';
import { buildWikiItemIndex } from '../../../src/shared/items/wikiIndex.js';
import {
  accountWith,
  activityEnv,
  aliases,
  bossRows,
  catalogue,
  catalogueInput,
  contextFor,
  entry,
  equipment,
  index,
  mapping,
  monsterRows,
  parsedPage,
  syntheticPage,
  tables,
  weaponListPage,
} from '../setup/data.js';

const GUIDE = 'Money making guide/';

const quest = (name, state = 'completed') => ({ t: 'quest', quest: name, state });
const skill = (name, level) => ({ t: 'skill', skill: name, level });
const level = (name, n) => ({ skill: name, level: n });
// An item requirement as the catalogue fills it: the ids of every item of that name.
const item = (name) => ({ t: 'item', anyOf: index().idsOfName(name), names: [name] });

const rowOf = (key) => {
  const row = tables().bossKeys.rows.find((candidate) => candidate.key === key);
  if (!row) throw new Error(`boss-keys.json has no row "${key}"`);
  return row;
};
const tableOf = (rows) => ({ generatedAt: '2026-10-13', rows });
// The catalogue over the fixtures with some of its input replaced.
const build = (more = {}) => buildCatalogue({ ...catalogueInput(), ...more });
// The entry of one row, with fields of the row and of the input replaced.
const one = (key, patch = {}, more = {}) => build({ bossKeys: tableOf([{ ...rowOf(key), ...patch }]), ...more }).bosses[0];
const problemsOf = (key, problems = catalogue().problems) => problems.filter((line) => line.startsWith(`row "${key}": `));

// One row of the page "Boss" and one of the ladder, as the two parsers give them.
const bossPageRow = (name, hard) => ({ names: [name], section: 'List of bosses', lines: [], hard, image: null });
const ladderRow = (name, more = {}) => ({ tier: 'Elite', names: [name], label: name, levelGroups: [], quests: [], ...more });

describe('catalogue', () => {
  it('71 entries in table order', () => {
    const { bosses, problems } = catalogue();

    expect(bosses).toHaveLength(71);
    expect(bosses.map((boss) => boss.key)).toEqual(tables().bossKeys.rows.map((row) => row.key));
    for (const boss of bosses) {
      expect(Object.keys(boss), boss.key).toEqual([
        'key', 'name', 'hiscores', 'rlKey', 'wikiPage', 'strategyPage', 'activity', 'monsters', 'categories', 'slayerTaskName',
        'tier', 'hard', 'soft', 'caTasks', 'guide', 'image', 'places', 'wilderness',
      ]);
    }
    expect(problems.every((line) => /^row "[a-z0-9-]+": /.test(line))).toBe(true);
  });

  it("catalogue: Vet'ion's entry and activity carry its zone, Zulrah's carry null", () => {
    const ZONE = { zone: 'in', minLevel: 35, maxLevel: 40, source: 'https://oldschool.runescape.wiki/w/Wilderness#Bosses' };
    // The fixtures hold no page of Vet'ion: one table written for the test stands in for it.
    const page = syntheticPage({ weapon: ['Abyssal whip'] });
    const vetion = one('vetion', {}, { pages: (title) => (title === "Vet'ion/Strategies" ? page : null) });

    expect(vetion.wilderness).toEqual(ZONE);
    expect(vetion.activity).toMatchObject({ id: 'boss:vetion', kind: 'boss', wilderness: ZONE });
    // Copies: nothing of the table is handed on.
    expect(vetion.wilderness).not.toBe(rowOf('vetion').wilderness);
    expect(vetion.activity.wilderness).not.toBe(rowOf('vetion').wilderness);
    // Without a page there is no activity, and the entry still says where the boss is fought.
    expect(entry('vetion')).toMatchObject({ activity: null, wilderness: ZONE });
    expect(entry('king-black-dragon').wilderness).toEqual({ ...ZONE, zone: 'approach', minLevel: 42, maxLevel: 42 });
    expect(entry('zulrah').wilderness).toBeNull();
    expect(entry('zulrah').activity.wilderness).toBeNull();
    // A row whose value is not an object gives none.
    expect(one('vetion', { wilderness: 'in' }, { pages: () => page })).toMatchObject({ wilderness: null, activity: { wilderness: null } });
    expect(catalogue().bosses.filter((boss) => boss.wilderness !== null).map((boss) => boss.key)).toEqual([
      'artio', 'callisto', 'calvarion', 'chaos-elemental', 'chaos-fanatic', 'crazy-archaeologist', 'king-black-dragon', 'scorpia', 'spindel', 'venenatis', 'vetion',
    ]);
  });

  it('catalogue: a boss entry carries its places', () => {
    // The six brothers' rows of the page "Boss" name one place, Barrows, once.
    expect(entry('barrows-chests').places).toEqual([{ key: 'barrows', page: 'Barrows', label: 'Barrows', for: null }]);
    // A line that names one boss of its row in brackets is that boss's alone.
    expect(entry('calvarion').places.map((place) => place.page)).toEqual(['Skeletal Tomb']);
    expect(entry('vetion').places.map((place) => place.page)).toEqual(["Vet'ion's Rest"]);
    expect(entry('calvarion').places[0].for).toEqual(["Calvar'ion"]);
    // A minigame boss has its Minigame cell; a raid has no location column.
    expect(entry('tztok-jad').places.map((place) => place.page)).toEqual(['TzHaar Fight Cave']);
    expect(entry('chambers-of-xeric').places).toEqual([]);
    // Every key is the place's key of places.js.
    for (const boss of catalogue().bosses) for (const place of boss.places) expect(place.key, boss.key).toMatch(/^[a-z0-9-]{1,80}$/);
    // Without the page "Boss" nothing is known of where a boss is.
    expect(one('vorkath', {}, { bossPage: null }).places).toBeNull();
  });

  it('carries the columns of the table as they are', () => {
    expect(entry('kreearra')).toMatchObject({
      key: 'kreearra',
      name: "Kree'arra",
      hiscores: "Kree'Arra",
      rlKey: "kree'arra",
      wikiPage: "Kree'arra",
      strategyPage: "Kree'arra/Strategies",
      slayerTaskName: "Kree'arra",
    });
    expect(entry('bryophyta')).toMatchObject({ strategyPage: null, slayerTaskName: null });
  });

  it('Vorkath', () => {
    const vorkath = entry('vorkath');

    expect(vorkath.activity).toMatchObject({ id: 'boss:vorkath', kind: 'boss', title: 'Vorkath' });
    expect(vorkath.activity.wikiPages.map((page) => [page.title, page.role])).toEqual([['Vorkath/Strategies', 'strategy']]);
    expect(vorkath.activity.variants.map((variant) => [variant.label, variant.kind])).toEqual([
      ['Ranged', 'table'],
      ['Melee', 'table'],
      ['Ranged (blowpipe)', 'example'],
    ]);

    expect(vorkath.monsters.map((row) => row.sub)).toEqual(['Vorkath#Dragon Slayer II', 'Vorkath#Post-quest']);
    // The rows carry "Blue Dragons", "Zombies" and "Bosses".
    expect(vorkath.categories).toEqual(['Blue Dragons', 'Zombies']);
    expect(vorkath.tier).toBe('Elite');
    expect(vorkath.soft).toEqual([[[level('ranged', 80), level('defence', 75)]]]);
    // The page Boss and the ladder both name the quest.
    expect(vorkath.hard).toEqual([quest('Dragon Slayer II')]);
    // Blowpipe 2,571,033.86, crossbow 3,782,926.72, lance 4,184,510.72 gp per hour.
    expect(vorkath.guide).toEqual({ gpPerHour: 4184510.7242117, page: `${GUIDE}Killing Vorkath (Dragon hunter lance)` });
    expect(problemsOf('vorkath')).toEqual([]);
  });

  it('the activity names the monster rows of the entry', () => {
    const vorkath = entry('vorkath');

    expect(vorkath.activity.monsters).toEqual([
      { name: 'Vorkath', version: 'Dragon Slayer II', page: 'Vorkath' },
      { name: 'Vorkath', version: 'Post-quest', page: 'Vorkath' },
    ]);
    expect(contextFor(accountWith({})).monstersOf(vorkath.activity)).toEqual(vorkath.monsters);

    // The page "Kraken" also holds the Whirlpool, which the table leaves out.
    const kraken = one('kraken', { strategyPage: 'Vorkath/Strategies' });
    expect(kraken.monsters.map((row) => row.sub)).toEqual(['Kraken#Kraken']);
    expect(kraken.activity.monsters).toEqual([{ name: 'Kraken', version: 'Kraken', page: 'Kraken' }]);
    expect(contextFor(accountWith({})).monstersOf(kraken.activity)).toEqual(kraken.monsters);
    // The rows are those of the dataset, not copies.
    expect(kraken.monsters[0]).toBe(monsterRows().find((row) => row.sub === 'Kraken#Kraken'));
  });

  it('the activity of a boss carries the categories of its own rows and the name of its boss task', () => {
    const vorkath = entry('vorkath');

    // Vorkath's rows carry "Blue Dragons", "Zombies" and "Bosses": a Blue dragons task counts for it.
    expect(vorkath.activity.categories).toContain('Blue Dragons');
    expect(vorkath.activity.categories).toEqual(vorkath.categories);
    expect(vorkath.activity.categories).not.toBe(vorkath.categories);
    // A boss has no category of its own, no tier and no table of a task.
    expect(vorkath.activity.slayer).toEqual({ category: null, taskNames: ['Vorkath'], tier: null, ownTable: false });

    // The name of the task as the table spells it, also where it is not the boss's.
    const kraken = one('kraken', { strategyPage: 'Vorkath/Strategies' });
    expect(kraken.activity.slayer.taskNames).toEqual(['The Cave Kraken Boss']);
    expect(kraken.activity.categories).toEqual(['Cave Kraken']);
    expect(entry('dagannoth-rex').activity).toMatchObject({ categories: ['Dagannoth'], slayer: { category: null, taskNames: ['Dagannoth Kings'] } });

    // A boss no master assigns: no task section. Yama's rows carry no category but "Bosses".
    expect(entry('yama')).toMatchObject({ slayerTaskName: null, categories: [] });
    expect(entry('yama').activity).toMatchObject({ categories: [], slayer: null });
    // Without monster data nothing is known of the categories; the task name is the table's.
    const blind = build({ monsters: null }).bosses.find((boss) => boss.key === 'vorkath');
    expect(blind.activity).toMatchObject({ categories: [], slayer: { category: null, taskNames: ['Vorkath'], tier: null, ownTable: false } });
  });

  it('the golden pages give twelve bosses a setup', () => {
    // The eleven of stage 2a, and the Abyssal Sire: its row of boss-keys.json names the page
    // "Abyssal Sire/Strategies", the thirteenth golden page (the set alternative plan, task 1).
    expect(catalogue().bosses.filter((boss) => boss.activity !== null).map((boss) => boss.key)).toEqual([
      'abyssal-sire', 'chambers-of-xeric', 'dagannoth-prime', 'dagannoth-rex', 'dagannoth-supreme', 'doom-of-mokhaiotl', 'kril-tsutsaroth',
      'sol-heredit', 'tzkal-zuk', 'vorkath', 'yama', 'zulrah',
    ]);
    // The three kings share one page: each has an activity of its own with the page's setups.
    const [prime, rex] = [entry('dagannoth-prime'), entry('dagannoth-rex')];
    expect(prime.activity.id).toBe('boss:dagannoth-prime');
    expect(rex.activity.id).toBe('boss:dagannoth-rex');
    expect(rex.activity.variants.map((variant) => variant.id)).toEqual(prime.activity.variants.map((variant) => variant.id));
    expect(rex.activity.monsters).toEqual([{ name: 'Dagannoth Rex', version: '', page: 'Dagannoth Rex' }]);
  });

  it('the activity spans the strategy page and the further pages', () => {
    const both = one('vorkath', { morePages: ['Zulrah/Strategies'] });

    expect(both.activity.wikiPages.map((page) => page.title)).toEqual(['Vorkath/Strategies', 'Zulrah/Strategies']);
    expect(both.activity.variants.map((variant) => variant.page)).toEqual([
      ...Array(3).fill('Vorkath/Strategies'),
      ...Array(9).fill('Zulrah/Strategies'),
    ]);

    // A further page the data does not hold is left out and named.
    const { bosses: [alone], problems } = build({ bossKeys: tableOf([{ ...rowOf('vorkath'), morePages: ['Vorkath/Elsewhere'] }]) });
    expect(alone.activity.wikiPages.map((page) => page.title)).toEqual(['Vorkath/Strategies']);
    expect(problems).toEqual(['row "vorkath": the gear tables have no page "Vorkath/Elsewhere"']);
  });

  it('the activity of a skilling boss carries the mark of its row', () => {
    // No golden page is one of the three: Wintertodt's weapon lists stand in for its page.
    const pages = (title) => (title === 'Wintertodt/Strategies' ? weaponListPage(title) : catalogueInput().pages(title));
    const { bosses } = build({ pages });
    const boss = (key) => bosses.find((candidate) => candidate.key === key);

    expect(rowOf('wintertodt').skilling).toBe(true);
    expect(boss('wintertodt').activity).toMatchObject({ id: 'boss:wintertodt', kind: 'boss', title: 'Wintertodt', skilling: true });
    expect(boss('wintertodt').activity.variants.map((variant) => variant.label)).toEqual(['Solo']);
    // Every other activity is that of a boss that is fought.
    const marked = bosses.filter((candidate) => candidate.activity?.skilling === true).map((candidate) => candidate.key);
    expect(marked).toEqual(['wintertodt']);
    expect(boss('vorkath').activity.skilling).toBe(false);
    // The mark is the table's: the same page under a row without it is a setup like any other.
    expect(one('wintertodt', { skilling: false }, { pages }).activity.skilling).toBe(false);
    // The entry itself has no field for it.
    expect(Object.keys(boss('wintertodt'))).not.toContain('skilling');
  });

  it('Bryophyta has activity null', () => {
    const bryophyta = entry('bryophyta');

    expect(bryophyta.activity).toBeNull();
    // The wiki has no gear table for it, so nothing is missing.
    expect(problemsOf('bryophyta')).toEqual([]);
    expect(bryophyta).toMatchObject({ categories: ['Moss Giants'], tier: 'Easy' });
    expect(bryophyta.hard).toEqual([{ t: 'any', of: [{ t: 'kc', boss: 'bryophyta', n: 1 }, item('Mossy key')] }]);
    expect(item('Mossy key').anyOf).toEqual([22374]);
  });

  it('a page without a gear table and without a loadout gives no activity', () => {
    const empty = { ...parsedPage('Vorkath/Strategies'), variants: [] };
    const { bosses: [vorkath], problems } = build({ bossKeys: tableOf([rowOf('vorkath')]), pages: () => empty });

    expect(vorkath.activity).toBeNull();
    expect(problems).toEqual(['row "vorkath": no gear table and no loadout on "Vorkath/Strategies"']);
  });

  it("a first-time key becomes kills-or-item with the boss's own key", () => {
    expect(entry('obor').hard).toEqual([{ t: 'any', of: [{ t: 'kc', boss: 'obor', n: 1 }, { t: 'item', anyOf: [20754], names: ['Giant key'] }] }]);
    expect(entry('tzkal-zuk').hard).toEqual([{ t: 'any', of: [{ t: 'kc', boss: 'tzkal-zuk', n: 1 }, item('Fire cape')] }]);
    // The parser's rows still say "this boss".
    expect(bossRows().find((row) => row.names.includes('Obor')).hard[0].of[0].boss).toBe('$self');
  });

  it('an item is every item of its name, else the item page of that name', () => {
    // Two pages carry the item name "Mith grapple": the grapple and the one without a rope.
    expect(entry('kreearra').hard).toEqual([skill('ranged', 70), { t: 'item', anyOf: [9419, 9418], names: ['Mith grapple'] }]);
    expect(entry('general-graardor').hard).toEqual([
      skill('strength', 70),
      { t: 'any', of: [{ t: 'item', anyOf: [2347], names: ['Hammer'] }, item('Dragon warhammer'), item('Elder maul')] },
    ]);

    const byPage = { idsOfName: () => [], idsOfPage: (name) => (name === 'Mossy key' ? [22374] : []) };
    expect(pageHard(rowOf('bryophyta'), bossRows(), byPage)).toEqual([
      { t: 'any', of: [{ t: 'kc', boss: 'bryophyta', n: 1 }, { t: 'item', anyOf: [22374], names: ['Mossy key'] }] },
    ]);
  });

  it('an item name that resolves to nothing becomes manual', () => {
    // "Slash weapon" is no single item. The group still holds two items that can be looked for.
    expect(entry('sarachnis').hard).toEqual([{ t: 'any', of: [{ t: 'manual', text: 'Slash weapon' }, item('Knife'), item('Aranea boots')] }]);
    expect(problemsOf('sarachnis')).toContain('row "sarachnis": the page Boss names "Slash weapon", which is no item of the item index');

    // Without its override the Giant Mole asks for a "Light source".
    const { bosses: [mole], problems } = build({ bossKeys: tableOf([{ ...rowOf('giant-mole'), hardOverride: null }]) });
    expect(mole.hard).toEqual([{ t: 'manual', text: 'Light source' }, { t: 'item', anyOf: [952], names: ['Spade'] }]);
    expect(problems).toContain('row "giant-mole": the page Boss names "Light source", which is no item of the item index');

    // An item index without item pages knows the tradeable items only: a key is not known to it.
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });
    const obor = one('obor', {}, { env: { ...activityEnv(), index: partial } });
    expect(obor.hard).toEqual([{ t: 'any', of: [{ t: 'kc', boss: 'obor', n: 1 }, { t: 'manual', text: 'Giant key' }] }]);
  });

  it('the Slayer level of the monster rows is added once', () => {
    // The page Boss asks for Slayer 87, and the Kraken's row carries the same level.
    expect(entry('kraken').hard).toEqual([skill('slayer', 87), skill('magic', 50), { t: 'slayerTask', monsters: ['Cave kraken', 'Kraken'] }]);
    expect(entry('abyssal-sire').hard.filter((req) => req.t === 'skill')).toEqual([skill('slayer', 85)]);
    // Dusk and Dawn carry 75, as the page does.
    expect(entry('grotesque-guardians').hard).toEqual([
      skill('slayer', 75),
      quest('Priest in Peril'),
      { t: 'any', of: [{ t: 'kc', boss: 'grotesque-guardians', n: 1 }, { t: 'item', anyOf: [21724], names: ['Brittle key'] }] },
      { t: 'slayerTask', monsters: ['Gargoyle', 'Grotesque Guardians'] },
    ]);

    // Where the page does not state it, the level of the rows is asked for, last.
    const magicOnly = [bossPageRow('Kraken', [skill('magic', 50)])];
    expect(one('kraken', {}, { bossPage: magicOnly }).hard).toEqual([skill('magic', 50), skill('slayer', 87)]);
    // A lower level on the page does not stand in for it; a higher one does.
    expect(one('kraken', {}, { bossPage: [bossPageRow('Kraken', [skill('slayer', 80)])] }).hard).toEqual([skill('slayer', 80), skill('slayer', 87)]);
    expect(one('kraken', {}, { bossPage: [bossPageRow('Kraken', [skill('slayer', 90)])] }).hard).toEqual([skill('slayer', 90)]);
    // A Slayer level that is one way of several is no requirement of its own.
    const oneWay = [bossPageRow('Kraken', [{ t: 'any', of: [skill('slayer', 87), skill('magic', 50)] }])];
    expect(one('kraken', {}, { bossPage: oneWay }).hard).toEqual([{ t: 'any', of: [skill('slayer', 87), skill('magic', 50)] }, skill('slayer', 87)]);
  });

  it('catalogue: the Alchemical Hydra asks for combat level 75', () => {
    // The page Boss writes "Combat 75" for it with a footnote on who assigns the task. That
    // footnote waives nothing, so the level is asked of the account like its Slayer level.
    expect(entry('alchemical-hydra').hard).toEqual([
      skill('slayer', 95),
      { t: 'combat', level: 75 },
      { t: 'slayerTask', monsters: ['Hydra', 'Alchemical Hydra'] },
    ]);
    // The six combat levels a Slayer master waives on request are asked of nobody.
    const combat = catalogue().bosses.filter((boss) => JSON.stringify(boss.hard).includes('"combat"'));
    expect(combat.map((boss) => boss.key)).toEqual(['alchemical-hydra']);
    for (const key of ['shellbane-gryphon', 'grotesque-guardians', 'abyssal-sire', 'kraken', 'cerberus', 'thermonuclear-smoke-devil']) {
      expect(entry(key).hard.map((req) => req.t), key).not.toContain('combat');
    }
  });

  it('a monster without a Slayer level adds nothing', () => {
    // Vorkath's rows have no Slayer level; level 1 is none either.
    expect(entry('kril-tsutsaroth').hard).toEqual([skill('hitpoints', 70)]);
    const rows = monsterRows().filter((row) => row.page === 'Kraken').map((row) => ({ ...row, slayerLevel: 1 }));
    expect(one('kraken', {}, { bossPage: [], monsters: rows }).hard).toEqual([]);
    // The highest level of the rows counts.
    const mixed = rows.map((row, i) => ({ ...row, sub: 'Kraken#Kraken', slayerLevel: [50, 87][i] }));
    expect(one('kraken', {}, { bossPage: [], monsters: mixed }).hard).toEqual([skill('slayer', 87)]);
  });

  it('a ladder quest joins the requirements unless they name it', () => {
    // The raid has no row on the page Boss; the ladder names the quest that opens it.
    expect(entry('tombs-of-amascut').hard).toEqual([quest('Beneath Cursed Sands')]);
    expect(entry('theatre-of-blood').hard).toEqual([quest('Priest in Peril')]);
    // Named by the page and by the ladder: once.
    expect(entry('nightmare').hard).toEqual([quest('Priest in Peril')]);
    expect(entry('the-gauntlet').hard).toEqual([quest('Song of the Elves')]);

    const page = [bossPageRow('Vorkath', [quest('Dragon Slayer II'), quest('Desert Treasure II - The Fallen Empire')])];
    // Another case, a quest with and without "The", and the short form of a long name.
    const ladder = [ladderRow('Vorkath', { quests: ['dragon slayer ii', 'The Frozen Door', 'Frozen Door', 'Desert Treasure II'] })];
    expect(one('vorkath', {}, { bossPage: page, ladder }).hard).toEqual([
      quest('Dragon Slayer II'),
      quest('Desert Treasure II - The Fallen Empire'),
      quest('The Frozen Door'),
    ]);

    // A quest the page names as one way of several is not asked for a second time.
    const ways = [bossPageRow('Vorkath', [{ t: 'any', of: [quest('Enter the Abyss'), quest('Fairytale II - Cure a Queen', 'started')] }])];
    const named = [ladderRow('Vorkath', { quests: ['Enter the Abyss', 'Fairytale II - Cure a Queen'] })];
    expect(one('vorkath', {}, { bossPage: ways, ladder: named }).hard).toEqual(ways[0].hard);
  });

  it('what several rows of the page Boss ask is asked once', () => {
    // The six brothers each ask for Priest in Peril, and so does the ladder.
    expect(entry('barrows-chests').hard).toEqual([quest('Priest in Peril')]);
    expect(entry('lunar-chests').hard).toEqual([quest('Perilous Moons')]);
    // A boss the page has no requirement for.
    expect(entry('scurrius').hard).toEqual([]);
    expect(entry('chambers-of-xeric').hard).toEqual([]);
  });

  it("hardOverride replaces the page's list", () => {
    expect(entry('giant-mole').hard).toEqual([{ t: 'item', anyOf: [952], names: ['Spade'] }]);
    // The page's "Desert Treasure II (demonic)" belongs to another boss.
    expect(entry('brutus').hard).toEqual([quest('The Ides of Milk')]);
    expect(entry('tombs-of-amascut-expert-mode').hard).toEqual([quest('Beneath Cursed Sands')]);
    // Nothing is added to an override: not the ladder's quest, not a Slayer level.
    const overridden = one('kraken', { hardOverride: [skill('magic', 50)] }, { ladder: [ladderRow('Kraken', { quests: ['Regicide'] })] });
    expect(overridden.hard).toEqual([skill('magic', 50)]);
    // The entry holds a copy.
    expect(entry('giant-mole').hard[0]).not.toBe(rowOf('giant-mole').hardOverride[0]);
  });

  it('tier and recommended levels come from the ladder row the table names (D20)', () => {
    const levels = (...numbers) => ['attack', 'strength', 'defence', 'ranged', 'magic'].map((name, i) => level(name, numbers[i]));

    // Two rows link to The Gauntlet; the label tells them apart.
    expect(entry('the-gauntlet')).toMatchObject({ tier: 'Hard', soft: [[levels(70, 70, 70, 70, 75)]] });
    expect(entry('the-corrupted-gauntlet')).toMatchObject({ tier: 'Elite', soft: [[levels(85, 85, 75, 85, 85)]] });
    expect(entry('tombs-of-amascut').tier).toBe('Master');
    expect(entry('tombs-of-amascut-expert-mode').tier).toBe('Grandmaster');
    // A row named by a link target: "Callisto and Artio", "General Graardor (Solo)".
    expect(entry('artio')).toMatchObject({ tier: 'Hard', soft: [[[level('ranged', 70), level('magic', 79)]]] });
    expect(entry('general-graardor')).toMatchObject({
      tier: 'Elite',
      soft: [[[level('attack', 85), level('strength', 85)], [level('ranged', 80), level('defence', 80)]]],
    });
    expect(entry('phosanis-nightmare').tier).toBe('Master');
    // A row without a level.
    expect(entry('zalcano')).toMatchObject({ tier: 'Medium', soft: [] });

    // A label is asked for before a link target, and without regard to case: of two rows that
    // link to one boss, the one that is labelled with its name is its row.
    const twoRows = [ladderRow('Vorkath', { tier: 'Hard', label: 'Vorkath (Teams)' }), ladderRow('Vorkath', { tier: 'Master', label: 'VORKATH' })];
    expect(one('vorkath', {}, { ladder: twoRows }).tier).toBe('Master');
    expect(one('vorkath', { ladder: 'vorkath (teams)' }, { ladder: twoRows }).tier).toBe('Hard');
    expect(one('vorkath', {}, { ladder: [ladderRow('VORKATH', { tier: 'Easy', label: 'The blue dragon' })] }).tier).toBe('Easy');

    // Every boss of the table has a ladder row today.
    expect(catalogue().bosses.every((boss) => LADDER_TIERS.includes(boss.tier))).toBe(true);
    // The levels are a copy of the parser's.
    expect(one('vorkath').soft[0][0][0]).not.toBe(catalogueInput().ladder.find((row) => row.label === 'Vorkath').levelGroups[0][0][0]);
  });

  it('a row without a ladder row has no tier', () => {
    expect(one('vorkath', { ladder: null })).toMatchObject({ tier: null, soft: [], hard: [quest('Dragon Slayer II')] });

    const { bosses: [gone], problems } = build({ bossKeys: tableOf([{ ...rowOf('vorkath'), ladder: 'Vorkath (Solo)' }]) });
    expect(gone).toMatchObject({ tier: null, soft: [] });
    expect(problems).toEqual(['row "vorkath": the ladder has no row "Vorkath (Solo)"']);
  });

  it('without boss-pages hard is null; without gear tables activity is null; without monsters categories are empty', () => {
    const noPages = build({ bossPage: null, ladder: null });
    expect(noPages.bosses.every((boss) => boss.hard === null && boss.tier === null && boss.soft.length === 0)).toBe(true);
    // An override is the wiki's word too: without the wiki's pages nothing is said.
    expect(noPages.bosses.find((boss) => boss.key === 'giant-mole').hard).toBeNull();

    const noTables = build({ pages: null });
    expect(noTables.bosses.every((boss) => boss.activity === null)).toBe(true);
    expect(noTables.bosses.find((boss) => boss.key === 'vorkath').hard).toEqual([quest('Dragon Slayer II')]);

    const noMonsters = build({ monsters: null });
    expect(noMonsters.bosses.every((boss) => boss.monsters.length === 0 && boss.categories.length === 0)).toBe(true);
    const vorkath = noMonsters.bosses.find((boss) => boss.key === 'vorkath');
    expect(vorkath.activity.monsters).toEqual([]);
    expect(vorkath.activity.variants).toHaveLength(3);

    const noGuides = build({ moneyMaking: null, combatAchievements: null });
    expect(noGuides.bosses.every((boss) => boss.guide === null && boss.caTasks.length === 0)).toBe(true);

    // A dataset that is missing is no broken reference.
    const nothing = build({ pages: null, monsters: null, bossPage: null, ladder: null, moneyMaking: null, combatAchievements: null });
    expect(nothing.problems).toEqual([]);
    expect(nothing.bosses).toHaveLength(71);
    expect(nothing.bosses[0]).toEqual({
      key: 'abyssal-sire',
      name: 'Abyssal Sire',
      hiscores: 'Abyssal Sire',
      rlKey: 'abyssal sire',
      wikiPage: 'Abyssal Sire',
      strategyPage: 'Abyssal Sire/Strategies',
      activity: null,
      monsters: [],
      categories: [],
      slayerTaskName: 'The Abyssal Sire',
      tier: null,
      hard: null,
      soft: [],
      caTasks: [],
      guide: null,
      image: null,
      places: null,
      // The table's own column: no dataset is needed for it.
      wilderness: null,
    });
    expect(nothing.bosses.find((boss) => boss.key === 'vetion').wilderness).toMatchObject({ zone: 'in' });
    // Without the page "Boss" a boss has the picture the table gives it, and no other.
    expect(noPages.bosses.filter((boss) => boss.image !== null).map((boss) => [boss.key, boss.image])).toEqual(
      tables().bossKeys.rows.filter((row) => row.portrait !== null).map((row) => [row.key, row.portrait]),
    );
  });

  it('Combat Achievement tasks are joined through caMonsters', () => {
    const tasks = entry('vorkath').caTasks;

    expect(tasks).toHaveLength(11);
    expect(tasks.slice(0, 3)).toEqual([
      { name: 'Vorkath Veteran', tier: 'Elite' },
      { name: 'Vorkath Master', tier: 'Master' },
      { name: 'The Walk', tier: 'Master' },
    ]);
    // The bucket files the boss under another name than the hiscores.
    expect(entry('sol-heredit').caTasks.length).toBeGreaterThan(0);
    expect(entry('the-leviathan').caTasks.length).toBeGreaterThan(0);
    // A boss the bucket has no task for.
    expect(entry('artio').caTasks).toEqual([]);
    // 600 of the 655 tasks belong to a boss of the hiscores, each to one.
    expect(catalogue().bosses.reduce((sum, boss) => sum + boss.caTasks.length, 0)).toBe(600);
  });

  it('the guide is the best of the money making pages the data has', () => {
    // 1,827,248.83 and 3,230,916.16 gp per hour.
    expect(entry('zulrah').guide).toEqual({ gpPerHour: 3230916.1630281, page: `${GUIDE}Killing Zulrah (max efficiency)` });
    expect(entry('kraken').guide).toEqual({ gpPerHour: 889650.74028183, page: `${GUIDE}Killing the Kraken` });
    // A row that names no guide.
    expect(entry('obor').guide).toBeNull();

    const { bosses: [zulrah], problems } = build({
      bossKeys: tableOf([rowOf('zulrah')]),
      moneyMaking: { [`${GUIDE}Killing Zulrah`]: -1200.5 },
    });
    // The one guide the data has, also when its rate is a loss.
    expect(zulrah.guide).toEqual({ gpPerHour: -1200.5, page: `${GUIDE}Killing Zulrah` });
    expect(problems).toContain(`row "zulrah": the money making guides have no page "${GUIDE}Killing Zulrah (max efficiency)"`);
    // A page name that every object has is no guide.
    expect(one('zulrah', { moneyMaking: ['constructor', 'toString'] }, { moneyMaking: {} }).guide).toBeNull();
  });

  // The rates belong to an account and the catalogue does not, so the engines put them on afterwards.
  it('the guides by themselves are those of the catalogue, for every boss that has one', () => {
    const { moneyMaking, bossKeys } = catalogueInput();
    const guides = guidesOf(bossKeys, moneyMaking);

    const inCatalogue = catalogue().bosses.filter((boss) => boss.guide !== null);
    expect(inCatalogue.length).toBeGreaterThan(30);
    expect([...guides]).toEqual(inCatalogue.map((boss) => [boss.key, boss.guide]));
  });

  it('there is no guide without rates, and a page without a rate is reported with its boss', () => {
    const table = tableOf([rowOf('zulrah'), rowOf('obor'), null, { moneyMaking: ['x'] }]);
    for (const rates of [null, undefined, [], 'rates']) expect(guidesOf(table, rates).size).toBe(0);
    expect(guidesOf(null, {}).size).toBe(0);

    const said = [];
    expect([...guidesOf(table, { [`${GUIDE}Killing Zulrah`]: 5 }, (key, what) => said.push([key, what]))])
      .toEqual([['zulrah', { gpPerHour: 5, page: `${GUIDE}Killing Zulrah` }]]);
    expect(said).toEqual([['zulrah', `the money making guides have no page "${GUIDE}Killing Zulrah (max efficiency)"`]]);
  });

  it('problems name the references the data at hand does not hold', () => {
    const { problems } = catalogue();

    // The slices lack General Graardor's page and rows.
    expect(problemsOf('general-graardor')).toEqual([
      'row "general-graardor": the gear tables have no page "General Graardor/Strategies"',
      'row "general-graardor": the monster data has no row of the page "General Graardor"',
    ]);
    // The Boss page, the ladder, the guides and the Combat Achievements are whole: every
    // reference into them is followed. One name of the Boss page is no single item.
    expect(problems.filter((line) => !/the gear tables have no page|the monster data has no row/.test(line))).toEqual([
      'row "sarachnis": the page Boss names "Slash weapon", which is no item of the item index',
    ]);

    const broken = {
      ...rowOf('kraken'),
      monsters: [{ page: 'Kraken', subs: ['Kraken#Kraken', 'Kraken#Giant'] }],
      bossPageNames: ['Kraken', 'The Kraken'],
      caMonsters: ['Kraken', 'Cave Kraken Boss'],
    };
    expect(build({ bossKeys: tableOf([broken]) }).problems).toEqual([
      'row "kraken": the gear tables have no page "Kraken/Strategies"',
      'row "kraken": the monster data has no row "Kraken#Giant"',
      'row "kraken": the page Boss has no row for "The Kraken"',
      'row "kraken": no Combat Achievement has the monster "Cave Kraken Boss"',
    ]);
  });

  it('reads a table that is none, and a row that is no row', () => {
    expect(buildCatalogue()).toEqual({ bosses: [], problems: [] });
    expect(buildCatalogue(null)).toEqual({ bosses: [], problems: [] });
    expect(buildCatalogue({ bossKeys: null })).toEqual({ bosses: [], problems: [] });
    expect(buildCatalogue({ bossKeys: { rows: 'vorkath' } })).toEqual({ bosses: [], problems: [] });
    expect(build({ bossKeys: tableOf([null, rowOf('vorkath'), 'zulrah']) }).bosses.map((boss) => boss.key)).toEqual(['vorkath']);
  });

  it('is plain data, and the same on a second build', () => {
    const first = build();

    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
    expect(build()).toEqual(first);
    // The table is not written into: it is frozen here, and a write would have thrown.
    expect(Object.isFrozen(rowOf('vorkath'))).toBe(true);
  });
});

// The picture of every boss: the `portrait` of its row of the table where it has one (FROM_TABLE),
// else as the saved page "Boss" (test/fixtures/setup/boss.wiki.txt) gives it. Every boss is
// here, so a change of the parser, the page or the table that loses or swaps a picture shows here.
const PICTURES = {
  'abyssal-sire': 'Abyssal Sire.png',
  'alchemical-hydra': 'Alchemical Hydra (serpentine).png',
  amoxliatl: 'Amoxliatl.png',
  araxxor: 'Araxxor.png',
  artio: 'Artio.png',
  // The first of the six brothers the row names.
  'barrows-chests': 'Ahrim the Blighted.png',
  brutus: 'Brutus.png',
  bryophyta: 'Bryophyta.png',
  callisto: 'Callisto.png',
  calvarion: "Calvar'ion.png",
  cerberus: 'Cerberus.png',
  // A raid: the page lists it by its rooms, so it has no row of its own there. The table gives it
  // a representative encounter model instead (Great Olm for the Chambers; boss-keys.json portrait).
  'chambers-of-xeric': 'Great Olm.png',
  'chambers-of-xeric-challenge-mode': 'Great Olm.png',
  'chaos-elemental': 'Chaos Elemental.png',
  'chaos-fanatic': 'Chaos Fanatic.png',
  'commander-zilyana': 'Commander Zilyana.png',
  'corporeal-beast': 'Corporeal Beast.png',
  'crazy-archaeologist': 'Crazy archaeologist.png',
  'dagannoth-prime': 'Dagannoth Prime.png',
  'dagannoth-rex': 'Dagannoth Rex.png',
  'dagannoth-supreme': 'Dagannoth Supreme.png',
  'deranged-archaeologist': 'Deranged archaeologist.png',
  'doom-of-mokhaiotl': 'Doom of Mokhaiotl.png',
  'duke-sucellus': 'Duke Sucellus.png',
  'general-graardor': 'General Graardor.png',
  'giant-mole': 'Giant Mole.png',
  'grotesque-guardians': 'Dusk.png',
  hespori: 'Hespori.png',
  'kalphite-queen': 'Kalphite Queen.png',
  'king-black-dragon': 'King Black Dragon.png',
  // The page shows the Slayer monster Cave kraken on the row; the boss has a picture of its own.
  kraken: 'Kraken.png',
  kreearra: "Kree'arra.png",
  'kril-tsutsaroth': "K'ril Tsutsaroth.png",
  // The first of the three Moons the row names.
  'lunar-chests': 'Blood Moon.png',
  'mad-angel': 'Mad Angel.png',
  'maggot-king': 'Maggot King.png',
  mimic: 'The Mimic.png',
  nex: 'Nex.png',
  nightmare: 'The Nightmare.png',
  obor: 'Obor.png',
  // The wiki's own page of Phosani's Nightmare shows her by this picture: she is The Nightmare's
  // model in the game.
  'phosanis-nightmare': 'The Nightmare.png',
  'phantom-muspah': 'Phantom Muspah (ranged).png',
  sarachnis: 'Sarachnis.png',
  scorpia: 'Scorpia.png',
  scurrius: 'Scurrius.png',
  'shellbane-gryphon': 'Shellbane gryphon.png',
  skotizo: 'Skotizo.png',
  'sol-heredit': 'Sol Heredit.png',
  spindel: 'Spindel.png',
  tempoross: 'Tempoross.png',
  'the-gauntlet': 'Crystalline Hunllef.png',
  'the-corrupted-gauntlet': 'Corrupted Hunllef.png',
  'the-hueycoatl': 'The Hueycoatl.png',
  'the-leviathan': 'The Leviathan.png',
  'the-royal-titans': 'Branda the Fire Queen.png',
  'the-whisperer': 'The Whisperer.png',
  'theatre-of-blood': 'Verzik Vitur.png',
  'theatre-of-blood-hard-mode': 'Verzik Vitur.png',
  'thermonuclear-smoke-devil': 'Thermonuclear smoke devil.png',
  'tombs-of-amascut': "Tumeken's Warden.png",
  'tombs-of-amascut-expert-mode': "Tumeken's Warden.png",
  'tzkal-zuk': 'TzKal-Zuk.png',
  'tztok-jad': 'TzTok-Jad.png',
  vardorvis: 'Vardorvis.png',
  venenatis: 'Venenatis.png',
  vetion: "Vet'ion.png",
  vorkath: 'Vorkath.png',
  // The page shows "Howling Snow Storm.gif", which loops; the wiki's icon of the boss stands still.
  wintertodt: 'Wintertodt icon (mobile).png',
  yama: 'Yama.png',
  zalcano: 'Zalcano.png',
  zulrah: 'Zulrah (serpentine).png',
};
// The bosses whose picture the table gives as a `portrait`: the four the page names second on a
// row whose one picture is of the first (Artio & Callisto, Calvar'ion & Vet'ion, Spindel &
// Venenatis, The Nightmare & Phosani's), the Kraken (the page shows the Slayer monster Cave
// kraken), Wintertodt (the page shows a GIF, so the table gives its still icon), and the six raids
// (the page lists each by its rooms, so the table gives a representative encounter model: Great
// Olm for the Chambers, Verzik Vitur for the Theatre, Tumeken's Warden for the Tombs). In the
// order of the table's rows.
const FROM_TABLE = [
  'callisto', 'chambers-of-xeric', 'chambers-of-xeric-challenge-mode', 'kraken', 'phosanis-nightmare',
  'theatre-of-blood', 'theatre-of-blood-hard-mode', 'tombs-of-amascut', 'tombs-of-amascut-expert-mode', 'venenatis', 'vetion', 'wintertodt',
];

describe('catalogue: the picture of a boss', () => {
  it('every boss has a picture: the one of its row of the table, else the one of the page "Boss"', () => {
    const { bosses } = catalogue();
    const shown = new Set(bossRows().map((pageRow) => pageRow.image).filter((image) => image !== null));

    expect(bosses).toHaveLength(71);
    expect(Object.keys(PICTURES).toSorted()).toEqual(bosses.map((boss) => boss.key).toSorted());
    expect(tables().bossKeys.rows.filter((row) => row.portrait !== null).map((row) => row.key)).toEqual(FROM_TABLE);
    for (const boss of bosses) {
      expect(boss.image, boss.key).toBe(PICTURES[boss.key]);
      if (FROM_TABLE.includes(boss.key)) expect(boss.image, boss.key).toBe(rowOf(boss.key).portrait);
      else expect(shown.has(boss.image), boss.key).toBe(true);
    }
    // No boss has a picture that moves: the wiki's copies of a GIF loop.
    expect(bosses.filter((boss) => /\.gif$/i.test(boss.image))).toEqual([]);
  });

  it('a portrait of the table goes before the page, with or without it', () => {
    expect(one('kraken', {}, { bossPage: null }).image).toBe('Kraken.png');
    expect(one('kraken', { portrait: null }).image).toBe('Cave kraken.png');
    expect(one('wintertodt', { portrait: null }).image).toBe('Howling Snow Storm.gif');
    expect(one('vorkath', { portrait: 'Vorkath (post-quest).png' }).image).toBe('Vorkath (post-quest).png');
    // A portrait that is no text is none.
    for (const portrait of [null, undefined, '', '  ', 7]) expect(one('vorkath', { portrait }).image, String(portrait)).toBe('Vorkath.png');
  });

  it('is the picture of the first boss a row of the page names, and no other boss gets it', () => {
    // The row names Calvar'ion and Vet'ion and shows Calvar'ion; Vet'ion has his own of the table.
    expect(entry('calvarion').image).toBe("Calvar'ion.png");
    expect(entry('vetion').image).toBe("Vet'ion.png");
    expect(one('vetion', { portrait: null }).image).toBeNull();
    // A boss without names on the page has no picture, whatever the page shows.
    expect(one('vorkath', { bossPageNames: [] }).image).toBeNull();
    // The first of its names that has a picture: a name the page lacks is passed over.
    expect(one('barrows-chests', { bossPageNames: ['No such boss', 'Verac the Defiled', 'Ahrim the Blighted'] }).image).toBe('Verac the Defiled.png');
    // A row of the page without a picture gives none, and the next name is asked.
    const pageRows = [bossPageRow('Vorkath', []), { ...bossPageRow('Zulrah', []), image: 'Zulrah (serpentine).png' }];
    expect(one('vorkath', { bossPageNames: ['Vorkath', 'Zulrah'] }, { bossPage: pageRows }).image).toBe('Zulrah (serpentine).png');
    expect(one('vorkath', {}, { bossPage: [bossPageRow('Vorkath', [])] }).image).toBeNull();
  });
});
