import { describe, expect, it } from 'vitest';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { buildSkilling } from '../../../src/shared/skilling/catalogue.js';
import { SKILLING_GOLDEN, activityEnv, skillIndex, skillingParsedPage, tables } from '../setup/data.js';

const pages = (title) => (SKILLING_GOLDEN.includes(title) ? skillingParsedPage(title) : null);
const bossNames = new Map(tables().bossKeys.rows.map((row) => [row.key, row.name]));
const build = (more = {}) => buildSkilling({ table: tables().skilling, skillIndex: skillIndex(), pages, bossName: (key) => bossNames.get(key) ?? null, env: activityEnv(), ...more });
const choicesOf = (catalogue, skill) => catalogue.skills.find((entry) => entry.key === skill).choices;
const ids = (choices) => choices.map((choice) => choice.activityId);

describe('buildSkilling', () => {
  it('has the seventeen skills, each with its general setup first, then its places, then its bosses', () => {
    const catalogue = build();

    expect(catalogue.skills.map((entry) => [entry.key, entry.name, entry.tool])).toEqual([
      ['agility', 'Agility', null], ['construction', 'Construction', null], ['cooking', 'Cooking', null], ['crafting', 'Crafting', null], ['farming', 'Farming', null],
      ['firemaking', 'Firemaking', null], ['fishing', 'Fishing', 'harpoon'], ['fletching', 'Fletching', null], ['herblore', 'Herblore', null], ['hunter', 'Hunter', null],
      ['mining', 'Mining', 'pickaxe'], ['prayer', 'Prayer', null], ['runecraft', 'Runecraft', null], ['sailing', 'Sailing', null], ['smithing', 'Smithing', null],
      ['thieving', 'Thieving', null], ['woodcutting', 'Woodcutting', 'axe'],
    ]);
    expect(ids(choicesOf(catalogue, 'mining'))).toEqual([
      'skilling:mining', 'skilling:volcanic-mine', 'skilling:shooting-stars', 'skilling:blast-mine', 'skilling:sandstone-rocks', 'boss:zalcano',
    ]);
    expect(choicesOf(catalogue, 'mining').slice(0, 2)).toEqual([
      { activityId: 'skilling:mining', label: 'General', kind: 'general', page: null, requires: null },
      { activityId: 'skilling:volcanic-mine', label: 'Volcanic Mine', kind: 'place', page: 'Volcanic Mine', requires: tables().skilling.places.find((row) => row.id === 'skilling:volcanic-mine').requires },
    ]);
    expect(choicesOf(catalogue, 'firemaking').at(-1)).toEqual({ activityId: 'boss:wintertodt', label: 'Wintertodt', kind: 'boss', page: null, requires: null });
    // A boss the boss table does not have is no choice.
    expect(ids(choicesOf(build({ bossName: () => null }), 'firemaking'))).toEqual(['skilling:firemaking']);
  });

  it('builds the activity of every skill and every place, each when it is first asked for', () => {
    let asked = 0;
    const catalogue = build({ pages: (title) => { asked += 1; return pages(title); } });
    expect(asked).toBe(0);

    for (const entry of catalogue.skills) {
      for (const { activityId, kind, label } of entry.choices.filter((choice) => choice.kind !== 'boss')) {
        const found = catalogue.activity(activityId);
        expect(found.title, activityId).toBe(kind === 'general' ? entry.name : label);
        expect(found.activity, activityId).toMatchObject({ id: activityId, kind: 'skilling', title: found.title, slayer: null, categories: [] });
        expect(found.activity.variants.length, activityId).toBeGreaterThan(0);
        expect(catalogue.activity(activityId), activityId).toBe(found);
      }
    }
    expect(asked).toBe(19);
    for (const id of ['skilling:nowhere', 'skilling:', 'boss:zalcano', 'skill:mining', 'skilling:Mining', 'skilling:constructor', null, undefined]) {
      expect(catalogue.activity(id), String(id)).toBeNull();
    }
  });

  it('a general setup is the page of skillPage(), and says it is GearScape\'s own', () => {
    const { activity } = build().activity('skilling:mining');

    expect(activity).toMatchObject({ skilling: true, wilderness: null, wikiPages: [{ title: 'Mining', role: 'composed', revid: null, fetchedAt: null, stale: false }], unresolved: [], extras: [] });
    expect(activity.variants).toHaveLength(1);
    expect(activity.variants[0]).toMatchObject({ id: 'Mining#g0', source: 'gearscape', label: 'General' });
    // Every worn slot has a list, so the slot nothing helps in is spoken of too.
    expect(Object.keys(build().activity('skilling:sailing').activity.variants[0].gear.slots)).toEqual([...WORN_SLOTS]);
    const [crystal] = activity.variants[0].gear.slots.weapon[0].parts[0].tiers[0].alts;
    expect(crystal.why).toEqual({ code: 'SKILL_TOOL', params: { kind: 'pickaxe', skill: 'Mining', level: 71 } });
    expect(crystal.conditions).toContainEqual({ t: 'skill', skill: 'mining', level: 71 });
  });

  it('a place has its zone, and gear that is for a fight is no skilling gear', () => {
    const catalogue = build();
    const zoneOf = (id) => catalogue.activity(id).activity.wilderness;

    expect([zoneOf('skilling:abyss').zone, zoneOf('skilling:chaos-temple').minLevel, zoneOf('skilling:shooting-stars')]).toEqual(['approach', 38, null]);
    expect(catalogue.skills.flatMap((entry) => ids(entry.choices)).filter((id) => id.startsWith('skilling:') && catalogue.activity(id).activity.skilling === false).sort()).toEqual([
      'skilling:black-chinchompas', 'skilling:boat-combat', 'skilling:chaos-temple', 'skilling:rogues-castle',
    ]);
  });

  it('of a training guide only what belongs to the place', () => {
    const catalogue = build();
    const shapeOf = (id) => {
      const { activity } = catalogue.activity(id);
      return { variants: activity.variants.map((variant) => `${variant.kind} ${variant.label}`), extras: activity.extras.map((grid) => grid.label) };
    };

    // The page Hunter training also has drift nets, Maniacal monkeys and Herbiboar; Pay-to-play Prayer training a gilded altar.
    const hunter = shapeOf('skilling:black-chinchompas');
    expect(hunter.variants.every((shown) => shown.startsWith('table '))).toBe(true);
    expect(hunter.extras).toEqual([]);
    const prayer = shapeOf('skilling:chaos-temple');
    expect(prayer.extras).toHaveLength(1);
    expect(prayer.extras[0]).toMatch(/Planning to die/);
    // Nothing is taken from a page that is about the place alone.
    expect(shapeOf('skilling:guardians-of-the-rift').extras).toHaveLength(4);
  });

  it('a place whose page has no inventory gets the one GearScape packs, on every table; any other keeps the wiki\'s', () => {
    const catalogue = build();
    const gridsOf = (id) => catalogue.activity(id).activity.variants.flatMap((variant) => variant.inventories);

    for (const id of ['black-chinchompas', 'blast-mine', 'sandstone-rocks', 'blast-furnace', 'sorceresss-garden', 'forestry', 'boat-combat']) {
      const grids = gridsOf(`skilling:${id}`);
      expect(grids.length, id).toBeGreaterThan(0);
      expect(grids.every((grid) => grid.source === 'gearscape' && grid.cells[0].ref.kind === 'item'), id).toBe(true);
    }
    expect(gridsOf('skilling:shooting-stars').map((grid) => grid.source)).toEqual(['Inventory']);
    // The wiki says nothing of what to bring: the place shows its gear alone.
    expect(gridsOf('skilling:trouble-brewing')).toEqual([]);
  });

  it('a place whose page is not held or has lost its gear table has no activity, and says so', () => {
    const reading = (change) => build({ pages: (title) => (title === 'Shooting Stars' ? change(pages(title)) : pages(title)) });
    const lost = reading((page) => ({ ...page, variants: [] }));

    expect(lost.activity('skilling:shooting-stars')).toEqual({ id: 'skilling:shooting-stars', title: 'Shooting Stars', skill: 'mining', activity: null });
    // An example loadout alone is no gear table.
    const loadout = { id: 'x', kind: 'example', label: 'x', tabLabel: null, style: null, headingPath: [], gear: null, loadouts: [], inventories: [] };
    expect(reading((page) => ({ ...page, variants: [loadout] })).activity('skilling:shooting-stars').activity).toBeNull();
    expect(reading(() => null).activity('skilling:shooting-stars').activity).toBeNull();
    // Without the gear tables the general setups are still there; without the equipment data nothing is.
    const bare = build({ pages: null });
    expect([bare.activity('skilling:shooting-stars').activity, bare.activity('skilling:mining').activity?.id]).toEqual([null, 'skilling:mining']);
    expect(build({ env: null }).activity('skilling:mining').activity).toBeNull();
    expect(build({ table: null, skillIndex: null })).toMatchObject({ skills: [] });
    expect(build({ table: null, skillIndex: null }).activity('skilling:mining')).toBeNull();
  });
});
