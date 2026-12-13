// Activity assembly (amendment 4, 5.1 steps 10 to 12, and 8.2): parsed wiki pages become one
// Activity whose names are resolved to items, whose alternatives carry their conditions, and
// whose variants know their combat class and what their label says about them. The pages are
// the golden ones; a rule no golden page shows runs on a table written by hand.
import { describe, expect, it } from 'vitest';
import { buildWikiItemIndex, resolveName } from '../../../src/shared/items/wikiIndex.js';
import { buildActivity } from '../../../src/shared/setup/activity.js';
import { buildConditionIndex } from '../../../src/shared/setup/conditions.js';
import { parseInvCell } from '../../../src/shared/setup/invTemplates.js';
import { parsePage } from '../../../src/shared/setup/page.js';
import {
  FIXTURE_NOW,
  GOLDEN,
  activity,
  activityEnv,
  aliases,
  equipment,
  groups,
  index,
  mapping,
  pageEntry,
  parsedPage,
  syntheticActivity,
  syntheticPage,
  tables,
} from './data.js';

const WIKI = 'https://oldschool.runescape.wiki/w/';
const variantOf = (anActivity, id) => anActivity.variants.find((variant) => variant.id.endsWith(`#${id}`));
const cellOf = (variant, slot, row) => variant.gear.slots[slot].find((cell) => cell.row === row);
const altsOf = (cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts));
// The alternative of a variant's slot list that the wiki names so.
const altNamed = (variant, slot, name) => variant.gear.slots[slot].flatMap(altsOf).find((alt) => alt.ref.wikiName === name);
const kinds = (alt) => alt.conditions.map((condition) => condition.t);
// Every id a wiki name stands for, ascending.
const idsOf = (name) => resolveName(index(), groups(), name, null).itemIds.toSorted((a, b) => a - b);
const specOf = (pages, more = {}) => ({
  id: 'boss:test',
  kind: 'boss',
  title: 'Test',
  pages: pages.map((page) => ({ page, role: 'strategy' })),
  monsters: [],
  slayer: null,
  ...more,
});

describe('activity: variant labels', () => {
  const labelsOf = (anActivity) => anActivity.variants.map((variant) => [variant.label, variant.style]);

  it('no two variants of a golden activity read the same on their button', () => {
    for (const title of GOLDEN) {
      const seen = new Set();
      for (const variant of activity(title).variants) {
        const shown = `${variant.label} | ${variant.style ?? ''}`.toLowerCase();
        expect(seen.has(shown), `${title}: ${shown}`).toBe(false);
        seen.add(shown);
        // Never a bare number, and never the stand-in "Setup 3" where the page has a heading.
        expect(variant.label, title).not.toMatch(/^\d+$/);
      }
    }
  });

  it('the five example loadouts of Chambers of Xeric are named by their column of the wiki table', () => {
    const examples = activity('Chambers of Xeric/Strategies').variants.filter((variant) => variant.kind === 'example');

    expect(examples.map((variant) => variant.label)).toEqual([
      'Equipment \u203a Setups \u203a Minimum',
      'Equipment \u203a Setups \u203a Standard',
      'Equipment \u203a Setups \u203a Bowfa',
      'Equipment \u203a Setups \u203a DHCB',
      'Equipment \u203a Setups \u203a Max',
    ]);
    // The loadout and its inventory are called like the variant.
    for (const example of examples) {
      expect(example.loadouts.map((loadout) => loadout.label)).toEqual([example.label]);
      expect(example.inventories.map((inventory) => inventory.label)).toEqual([example.label]);
    }
  });

  it('variants that would read the same are told apart by their page, then by a number behind the label', () => {
    const variant = (page, order, label, style = null) => ({ ...parsedPage('Vorkath/Strategies').variants[0], id: `${page}#g${order}`, page, order, label, tabLabel: label, style });
    const page = (title, variants) => ({ ...parsedPage('Vorkath/Strategies'), title, variants, extras: [] });
    const built = buildActivity({
      id: 'boss:synthetic',
      kind: 'boss',
      title: 'Synthetic',
      pages: [
        { page: page('Synthetic/Strategies', [variant('Synthetic/Strategies', 0, 'Melee', 'Melee'), variant('Synthetic/Strategies', 1, 'Flinching', 'Flinching'), variant('Synthetic/Strategies', 2, 'Flinching', 'Flinching'), variant('Synthetic/Strategies', 3, 'Mage', 'Husks'), variant('Synthetic/Strategies', 4, 'Mage', 'Parasites')]) },
        { page: page('Synthetic', [variant('Synthetic', 0, 'Melee', 'Melee'), variant('Synthetic', 1, 'Ranged', 'Ranged')]) },
      ],
    }, activityEnv());

    expect(labelsOf(built)).toEqual([
      // The same label and style on two pages: each says its page.
      ['Melee (Synthetic/Strategies)', 'Melee'],
      // The same on one page: numbered in page order, the heading kept in front of the number.
      ['Flinching 1', 'Flinching'],
      ['Flinching 2', 'Flinching'],
      // The style already tells these two apart.
      ['Mage', 'Husks'],
      ['Mage', 'Parasites'],
      ['Melee (Synthetic)', 'Melee'],
      ['Ranged', 'Ranged'],
    ]);
    // The ids, and with them a stored choice, are untouched.
    expect(built.variants.map((entry) => entry.id)).toEqual([
      'Synthetic/Strategies#g0', 'Synthetic/Strategies#g1', 'Synthetic/Strategies#g2', 'Synthetic/Strategies#g3', 'Synthetic/Strategies#g4', 'Synthetic#g0', 'Synthetic#g1',
    ]);
  });
});

describe('activity', () => {
  it('Vorkath', () => {
    const vorkath = activity('Vorkath/Strategies');
    const [ranged, melee, blowpipe] = vorkath.variants;

    expect(vorkath).toMatchObject({ id: 'boss:vorkath', kind: 'boss', title: 'Vorkath', slayer: null, extras: [], unresolved: [] });
    expect(vorkath.wikiPages).toEqual([
      { title: 'Vorkath/Strategies', role: 'strategy', revid: null, fetchedAt: FIXTURE_NOW, stale: false },
    ]);
    expect(vorkath.monsters).toEqual([
      { name: 'Vorkath', version: 'Dragon Slayer II', page: 'Vorkath' },
      { name: 'Vorkath', version: 'Post-quest', page: 'Vorkath' },
    ]);
    expect(vorkath.variants.map((variant) => variant.id)).toEqual([
      'Vorkath/Strategies#g0',
      'Vorkath/Strategies#g1',
      'Vorkath/Strategies#l0',
    ]);

    // Row 1 of the weapon lists: Dragon hunter crossbow, and Dragon hunter lance.
    expect(ranged).toMatchObject({
      page: 'Vorkath/Strategies',
      order: 0,
      kind: 'table',
      source: 'wiki',
      label: 'Ranged',
      tabLabel: 'Ranged',
      style: 'Ranged (crossbow)',
      combatClass: 'ranged',
      multiStyle: false,
      special: false,
      requires: [],
      crossCheck: 'ok',
    });
    expect(melee).toMatchObject({ kind: 'table', label: 'Melee', combatClass: 'melee', multiStyle: false, special: false });
    // The example loadout has no ranks; its class is that of the blowpipe it wears.
    expect(blowpipe).toMatchObject({ kind: 'example', label: 'Ranged (blowpipe)', gear: null, combatClass: 'ranged', multiStyle: false });

    // Head row 1 of "Ranged": Masori mask (f) / Void ranger helm, the helm with the wiki's footnote.
    const voidHelm = altNamed(ranged, 'head', 'Void ranger helm');
    expect(voidHelm.ref).toMatchObject({ kind: 'item', displayId: 11664, slotOk: true });
    expect(voidHelm.conditions).toEqual([
      { t: 'setComplete', set: 'void', source: 'footnote', text: 'Only use with the full set of Void knight armour.' },
      { t: 'setComplete', set: 'void', source: 'table', sourceUrl: `${WIKI}Void_Knight_equipment` },
    ]);
    expect(altNamed(ranged, 'head', 'Masori mask (f)').conditions).toEqual([]);

    // Head row 1 of "Melee": Torva full helm / Slayer helmet (i).
    const row1 = altsOf(cellOf(melee, 'head', 1));
    expect(row1.map((alt) => alt.ref.wikiName)).toEqual(['Torva full helm', 'Slayer helmet (i)']);
    expect(kinds(row1[0])).toEqual([]);
    expect(kinds(row1[1])).toEqual(['onTask']);
  });

  it('keeps what the page says about a table and an alternative', () => {
    const page = parsedPage('Vorkath/Strategies');
    const vorkath = activity('Vorkath/Strategies');

    vorkath.variants.forEach((variant, i) => {
      const parsed = page.variants[i];
      expect(variant.headingPath).toEqual(parsed.headingPath);
      expect(variant.loadouts).toHaveLength(parsed.loadouts.length);
      expect(variant.inventories).toHaveLength(parsed.inventories.length);
      if (parsed.gear === null) return;
      expect(Object.keys(variant.gear.slots)).toEqual(Object.keys(parsed.gear.slots));
      for (const [slot, cells] of Object.entries(parsed.gear.slots)) {
        cells.forEach((cell, k) => {
          const built = variant.gear.slots[slot][k];
          expect({ row: built.row, lead: built.lead, text: built.text }).toEqual({ row: cell.row, lead: cell.lead, text: cell.text });
          expect(altsOf(built).map(({ wikiName, file, annotations, notes }) => ({ wikiName, file, annotations, notes }))).toEqual(altsOf(cell));
        });
      }
    });
    // A serpentine helm's footnote says nothing the app evaluates.
    const serpentine = altNamed(vorkath.variants[1], 'head', 'Serpentine helm');
    expect(serpentine.notes).toEqual([{ text: 'Negates the need to bring anti-venom potions', name: 'serp' }]);
    expect(serpentine.conditions).toEqual([
      { t: 'text', source: 'footnote', text: 'Negates the need to bring anti-venom potions' },
    ]);
  });

  it('Inferno — the dart in the ammo list has slotOk false', () => {
    // Ammo row 1 of "Learner / First cape": Seeking dragon arrow / Blessing + Dragon dart.
    const cell = cellOf(activity('Inferno/Strategies').variants[0], 'ammo', 1);
    const [arrow, blessing, dart] = altsOf(cell);

    expect(cell.parts).toHaveLength(2);
    expect(dart.ref).toMatchObject({ wikiName: 'Dragon dart', kind: 'item', slotOk: false });
    expect(dart.ref.itemIds).toContain(11230);
    expect(arrow.ref).toMatchObject({ wikiName: 'Seeking dragon arrow', kind: 'item', slotOk: true });
    // "Blessing" is a name of the group table: the six god blessings and Rada's four.
    expect(blessing.ref).toMatchObject({ wikiName: 'Blessing', kind: 'group', slotOk: true });
    expect(blessing.ref.itemIds).toHaveLength(10);
  });

  it('Doom of Mokhaiotl', () => {
    // The shield list of "Larvae" names a staff and a spellbook.
    const larvae = activity('Doom of Mokhaiotl/Strategies').variants[1];
    const [eye] = altsOf(cellOf(larvae, 'shield', 1));
    const [autocast] = altsOf(cellOf(larvae, 'shield', 2));

    expect(larvae.label).toBe('Larvae');
    expect(eye.ref).toMatchObject({ wikiName: 'Eye of Ayak', kind: 'item', slotOk: false });
    // The cell links "Autocast#Arceuus spellbook". The name is shown without the anchor.
    expect(autocast.wikiName).toBe('Autocast#Arceuus spellbook');
    expect(autocast.ref).toEqual({
      wikiName: 'Autocast',
      kind: 'text',
      itemIds: [],
      exactIds: [],
      displayId: null,
      slotOk: false,
      alsoIds: [],
    });
    expect(autocast.conditions).toEqual([]);
    // A table without a weapon list has no class.
    expect(activity('Doom of Mokhaiotl/Strategies').variants[2]).toMatchObject({ label: 'Melee Punish', combatClass: null });
  });

  it('Free-to-play Melee training — Rune god armour resolves by slot', () => {
    const [table] = activity('Free-to-play Melee training').variants;
    const inSlot = (slot) => altNamed(table, slot, 'Rune god armour').ref;

    for (const slot of ['head', 'body', 'legs', 'shield']) {
      expect(inSlot(slot), slot).toMatchObject({ kind: 'group', slotOk: true });
      expect(inSlot(slot).itemIds, slot).toHaveLength(6);
      for (const id of inSlot(slot).itemIds) expect(index().equipmentFor(id).slot, `${slot} ${id}`).toBe(slot);
    }
    expect(inSlot('body').itemIds).not.toEqual(inSlot('legs').itemIds);
    expect(inSlot('body').itemIds.filter((id) => inSlot('legs').itemIds.includes(id))).toEqual([]);
    // One table outside every tab, named by its style.
    expect(table).toMatchObject({ label: 'Melee gear', tabLabel: null, style: 'Melee gear', combatClass: 'melee' });
  });

  it('Fortis Colosseum — multiStyle is set', () => {
    const { variants } = activity('Fortis Colosseum/Strategies');
    const multiPart = (variant) => Object.entries(variant.gear.slots)
      .filter(([slot]) => slot !== 'special')
      .flatMap(([, cells]) => cells)
      .filter((cell) => cell.parts.length > 1).length;

    // Cells with more than one part outside the list of special-attack weapons.
    expect(variants.map(multiPart)).toEqual([16, 17, 5, 4, 11, 13]);
    expect(variants.map((variant) => variant.multiStyle)).toEqual([true, true, true, true, true, true]);
    // Row 1 of each weapon list switches between a scythe, a shadow and a bow. The class is
    // that of the first part, which is the one worn: a scythe everywhere ("Osmumten's fang /
    // Noxious halberd" in "Budget") but in "Magic", which starts with Tumeken's shadow.
    expect(variants.map((variant) => variant.combatClass)).toEqual(['melee', 'magic', 'melee', 'melee', 'melee', 'melee']);
  });

  it('Fortis Colosseum — "GM time" is special', () => {
    const { variants } = activity('Fortis Colosseum/Strategies');

    expect(variants.map((variant) => [variant.label, variant.special])).toEqual([
      ['Ranged', false],
      ['Magic', false],
      ['Budget', false],
      ['Melee only (not recommended for first quiver)', false],
      ['GM time', true],
      ['High efficiency', false],
    ]);
  });

  it('multiStyle needs three cells with more than one part', () => {
    // Vorkath "Ranged" has two such cells, Dagannoth Kings "Ranged (Prime only)" four, and
    // "Magic (Rex only)" none.
    expect(activity('Vorkath/Strategies').variants[0].multiStyle).toBe(false);
    const [tribrid, rex, prime] = activity('Dagannoth Kings/Strategies').variants;
    expect([tribrid.multiStyle, rex.multiStyle, prime.multiStyle]).toEqual([true, false, true]);

    const part = 'Abyssal whip + Rune crossbow';
    expect(syntheticActivity({ weapon: [part], head: [part] }).variants[0].multiStyle).toBe(false);
    expect(syntheticActivity({ weapon: [part], head: [part], twoHanded: [part] }).variants[0].multiStyle).toBe(true);
    // The list of special-attack weapons is not worn and does not count.
    expect(syntheticActivity({ weapon: [part], head: [part], special: [part, part] }).variants[0].multiStyle).toBe(false);
  });

  it('the combat class comes from row 1 of the weapon lists', () => {
    const [tribrid, rex, prime, maxTribrid, midTribrid, safespot] = activity('Dagannoth Kings/Strategies').variants;

    // Scythe of Vitur + Eye of Ayak + Twisted bow: the scythe is worn, the others are switches.
    expect(tribrid.combatClass).toBe('melee');
    expect(rex.combatClass).toBe('magic');
    expect(prime.combatClass).toBe('ranged');
    // Example loadouts: Eye of Ayak, Abyssal tentacle, Trident of the Swamp.
    expect([maxTribrid.combatClass, midTribrid.combatClass, safespot.combatClass]).toEqual(['magic', 'melee', 'magic']);

    // One-defence pure "Melee": Osmumten's fang in the weapon list and Scythe of Vitur in the 2h list.
    expect(activity('One-defence pure').variants.map((variant) => variant.combatClass)).toEqual(['melee', 'ranged', 'magic']);
    // Yama "Void flares" names a necklace and a bracelet next to the staff: they are no weapons.
    expect(variantOf(activity('Yama/Strategies'), 'g1')).toMatchObject({ style: 'Void flares', combatClass: 'magic' });

    // Later rows say nothing, and neither does a name that is no item.
    expect(syntheticActivity({ weapon: ['Abyssal whip', 'Rune crossbow'] }).variants[0].combatClass).toBe('melee');
    expect(syntheticActivity({ weapon: ['Abyssal whip > Rune crossbow'] }).variants[0].combatClass).toBe('mixed');
    expect(syntheticActivity({ weapon: ['No such weapon'], twoHanded: ['Toxic blowpipe'] }).variants[0].combatClass).toBe('ranged');
    expect(syntheticActivity({ weapon: ['No such weapon'] }).variants[0].combatClass).toBeNull();
    expect(syntheticActivity({ head: ['Rune full helm'] }).variants[0].combatClass).toBeNull();
    expect(syntheticActivity({ weapon: ['text: See Melee'] }).variants[0].combatClass).toBeNull();
  });

  it('the combat class is that of the first part of a cell, and of its other parts only when the first names no weapon', () => {
    const classOf = (slots) => syntheticActivity(slots).variants[0].combatClass;

    // Zulrah "Melee": "Noxious halberd + Eclipse atlatl (as a switch)". The halberd is worn.
    const zulrah = activity('Zulrah/Strategies').variants.find((variant) => variant.label === 'Melee');
    expect(altsOf(cellOf(zulrah, 'weapon', 1)).map((alt) => alt.ref.wikiName)).toEqual(['Noxious halberd', 'Eclipse atlatl']);
    expect(cellOf(zulrah, 'weapon', 1).parts).toHaveLength(2);
    expect(zulrah.combatClass).toBe('melee');

    expect(classOf({ weapon: ['Abyssal whip + Rune crossbow'] })).toBe('melee');
    expect(classOf({ weapon: ['Rune crossbow + Abyssal whip + Trident of the Seas'] })).toBe('ranged');
    // Equal alternatives and tiers of the first part are all what may be worn.
    expect(classOf({ weapon: ['Abyssal whip / Rune crossbow + Trident of the Seas'] })).toBe('mixed');
    expect(classOf({ weapon: ['Abyssal whip > Rune crossbow + Trident of the Seas'] })).toBe('mixed');
    // The first parts of both weapon lists count.
    expect(classOf({ weapon: ['Abyssal whip + Rune crossbow'], twoHanded: ['Toxic blowpipe + Abyssal whip'] })).toBe('mixed');
    expect(classOf({ weapon: ['Abyssal whip + Rune crossbow'], twoHanded: ['Granite maul + Toxic blowpipe'] })).toBe('melee');
    // A first part that names no weapon says nothing: then the other parts are asked.
    expect(classOf({ weapon: ['No such weapon + Toxic blowpipe'] })).toBe('ranged');
    expect(classOf({ weapon: ['No such weapon + Toxic blowpipe + Abyssal whip'] })).toBe('mixed');
    expect(classOf({ weapon: ['No such weapon + Another one'] })).toBeNull();
  });

  it('own conditions are those that hold for every id of the ref', () => {
    // Vorkath "Melee", head row 1: the note and the condition table both say "on task". One
    // condition is left, the one that carries the wiki's text.
    const helmet = altNamed(activity('Vorkath/Strategies').variants[1], 'head', 'Slayer helmet (i)');
    expect(helmet.conditions).toHaveLength(1);
    expect(helmet.conditions[0]).toMatchObject({ t: 'onTask', source: 'footnote' });
    expect(helmet.conditions[0].text).toMatch(/^DPS is slightly higher .* Only on a blue dragon, zombie, or Vorkath slayer task\.$/);
    // Two categories are named, so no single one is asked for.
    expect(helmet.conditions[0]).not.toHaveProperty('category');
    expect(helmet.conditions[0]).not.toHaveProperty('sourceUrl');

    // A name that stands for a Void top and for a top that is none: 13072 Elite void top, 4736
    // Karil's leathertop. Whether the set rule holds depends on the copy that is found.
    const lookup = (name) => {
      const ids = { 'Mixed tops': [13072, 4736], 'Void tops': [8839, 13072] }[name];
      return ids ? { name, slotDependent: false, ids: () => [...ids] } : groups().lookup(name);
    };
    const env = { ...activityEnv(), groups: { lookup, problems: [] } };
    const { variants: [table] } = syntheticActivity({ body: ['Mixed tops / Void tops / Elite void top'] }, {}, env);
    const [mixed, voidTops, elite] = altsOf(cellOf(table, 'body', 1));

    expect(mixed.ref).toMatchObject({ kind: 'group', itemIds: [13072, 4736] });
    expect(mixed.conditions).toEqual([]);
    expect(kinds(voidTops)).toEqual(['setComplete']);
    expect(elite.conditions).toEqual([{ t: 'setComplete', set: 'void', source: 'table', sourceUrl: `${WIKI}Void_Knight_equipment` }]);
  });

  it('an id that cannot be worn does not take a condition away', () => {
    // "Dharok's platebody" is also the name of the Last Man Standing copy 25515, which has no
    // equipment row and stands on a page of its own. The set rule still holds for the name.
    const { variants: [table] } = syntheticActivity({ body: ["Dharok's platebody"], head: ['Crystal helm'] });
    const platebody = altNamed(table, 'body', "Dharok's platebody");

    expect(platebody.ref.itemIds).toContain(25515);
    expect(index().equipmentFor(25515)).toBeNull();
    expect(platebody.conditions).toEqual([
      { t: 'setComplete', set: 'dharok', source: 'table', sourceUrl: `${WIKI}Dharok_the_Wretched's_equipment` },
    ]);
    expect(altNamed(table, 'head', 'Crystal helm').conditions).toEqual([
      { t: 'setComplete', set: 'crystal', source: 'table', sourceUrl: `${WIKI}Crystal_armour` },
    ]);
  });

  it('a remark and the condition table collapse into one task condition', () => {
    // K'ril Tsutsaroth "Ranged", head row 1: Slayer helmet (i) with the remark "task only".
    const helmet = altNamed(activity("K'ril Tsutsaroth/Strategies").variants[0], 'head', 'Slayer helmet (i)');
    expect(helmet.annotations).toEqual(['task only']);
    expect(helmet.conditions).toEqual([{ t: 'onTask', source: 'annotation', text: 'task only' }]);

    // Without a remark the table's condition stands, with the page it was read from.
    const { variants: [table] } = syntheticActivity({ head: ['Slayer helmet (i) / Black mask (i) [Best on task] {on task}'] });
    const [plain, mask] = altsOf(cellOf(table, 'head', 1));
    expect(plain.conditions).toEqual([{ t: 'onTask', source: 'table', sourceUrl: `${WIKI}Slayer_helmet` }]);
    // Two texts say it: the first one is kept, and the other stays as what it is, a note.
    expect(mask.conditions).toEqual([{ t: 'onTask', source: 'footnote', text: 'Best on task' }]);
  });

  it('a note about a task is a condition only on task headgear', () => {
    // Vorkath "Melee", neck: the footnote of the Slayer helmet also stands on two amulets. It
    // does not make a salve or an Amulet of torture a task item.
    const melee = activity('Vorkath/Strategies').variants[1];
    const salve = altNamed(melee, 'neck', 'Salve amulet (e)');
    const torture = altNamed(melee, 'neck', 'Amulet of torture');

    expect(salve.notes[0].text).toMatch(/slayer task\.$/);
    expect(kinds(salve)).toEqual(['text', 'targetAttribute']);
    expect(salve.conditions[1]).toEqual({ t: 'targetAttribute', attr: 'undead', source: 'table', sourceUrl: `${WIKI}Salve_amulet` });
    expect(kinds(torture)).toEqual(['text']);
  });

  it('a note names a Slayer category of the monster data', () => {
    const env = { ...activityEnv(), categories: ['Blue Dragons', 'Wyrms'] };
    const built = (more) => buildActivity(specOf([syntheticPage({ head: ['Slayer helmet (i) [Only on a Wyrm slayer task] / Black mask (i) {on task}'] })], more), env);
    const conditions = (anActivity) => altsOf(cellOf(anActivity.variants[0], 'head', 1)).map((alt) => alt.conditions);

    expect(conditions(built())).toEqual([
      [{ t: 'onTask', category: 'Wyrms', source: 'footnote', text: 'Only on a Wyrm slayer task' }],
      [{ t: 'onTask', source: 'annotation', text: 'on task' }],
    ]);
    // A text that names none takes the category of the activity.
    const drakes = built({ slayer: { category: 'Drakes', taskNames: ['Drakes'] } });
    expect(drakes.slayer).toEqual({ category: 'Drakes', taskNames: ['Drakes'], tier: null, ownTable: false });
    expect(conditions(drakes).map(([condition]) => condition.category)).toEqual(['Wyrms', 'Drakes']);
  });

  it('a note names the weapon an item is meant for', () => {
    // Inferno "Learner / First cape", ammo row 3: Ruby dragon bolts (e) / Diamond dragon bolts (e) (if using crossbow).
    const bolts = altNamed(activity('Inferno/Strategies').variants[0], 'ammo', 'Diamond dragon bolts (e)');
    expect(bolts.conditions).toEqual([{ t: 'withWeapon', category: ['Crossbow'], source: 'annotation', text: 'if using crossbow' }]);

    // Fortis Colosseum "Budget", ammo row 1: the bow and the blowpipe are weapons of that table.
    const budget = activity('Fortis Colosseum/Strategies').variants[2];
    const arrow = altNamed(budget, 'ammo', 'Dragon arrow');
    const blessing = altNamed(budget, 'ammo', "Rada's blessing 4");
    expect(arrow.conditions).toEqual([
      { t: 'withWeapon', anyOf: idsOf('Venator bow'), source: 'annotation', text: 'if using a venator bow' },
    ]);
    expect(blessing.conditions).toEqual([
      { t: 'withWeapon', anyOf: [12924, 12926, 28687, 28688], source: 'annotation', text: 'if using a toxic blowpipe' },
    ]);

    // Inferno, head row 2: a crystal helm "Only with Bow of Faerdhinen" (25862 and 25865, and the
    // corrupted bow 25867 with its recolours, which counts as it), and the set rule of the table.
    const helm = altNamed(activity('Inferno/Strategies').variants[0], 'head', 'Crystal helm');
    expect(helm.conditions).toEqual([
      { t: 'withWeapon', anyOf: [25862, 25865, 25867, 25884, 25886, 25888, 25890, 25892, 25894, 25896, 33021], source: 'footnote', text: 'Only with Bow of Faerdhinen' },
      { t: 'setComplete', set: 'crystal', source: 'table', sourceUrl: `${WIKI}Crystal_armour` },
    ]);
  });

  it('a note about a set is a condition only on an item of that set', () => {
    // Chambers of Xeric "Mage Vanguard", weapon row 3: Bow of Faerdhinen, "Only with a full set of crystal armour."
    const bow = altNamed(variantOf(activity('Chambers of Xeric/Strategies'), 'g8'), 'weapon', 'Bow of Faerdhinen');
    expect(bow.conditions).toEqual([{
      t: 'all',
      of: [{ t: 'setComplete', set: 'crystal' }, { t: 'withWeapon', anyOf: [23983, 23985, 24123, 25862, 25865, 25867, 25884, 25886, 25888, 25890, 25892, 25894, 25896, 33021] }],
      source: 'footnote',
      text: 'Only with a full set of crystal armour.',
    }]);

    // K'ril Tsutsaroth "Ranged", ammo: an Unholy blessing with the remark "Quiver or Crystal set".
    const blessing = altNamed(activity("K'ril Tsutsaroth/Strategies").variants[0], 'ammo', 'Unholy blessing');
    expect(blessing.annotations).toEqual(['Quiver or Crystal set']);
    expect(blessing.conditions).toEqual([{ t: 'text', source: 'annotation', text: 'Quiver or Crystal set' }]);
  });

  it('syntheticActivity builds a table variant from written rows', () => {
    const built = syntheticActivity({
      head: ['Black mask (i) / Shayzien helm (5)'],
      body: ["Dharok's platebody > Karil's leathertop"],
    });
    const [table] = built.variants;

    expect(built).toMatchObject({ id: 'boss:synthetic', kind: 'boss', title: 'Synthetic', monsters: [], unresolved: [] });
    expect(built.variants).toHaveLength(1);
    expect(table).toMatchObject({ id: 'Synthetic#g0', kind: 'table', label: 'Setup 1', tabLabel: null, style: null });
    expect(Object.keys(table.gear.slots)).toEqual(['head', 'body']);

    const head = cellOf(table, 'head', 1);
    expect(head.parts).toHaveLength(1);
    expect(head.parts[0].tiers).toHaveLength(1);
    const [mask, shayzien] = head.parts[0].tiers[0].alts;
    expect(mask.ref).toMatchObject({ wikiName: 'Black mask (i)', kind: 'item', slotOk: true });
    expect(mask.conditions).toEqual([{ t: 'onTask', source: 'table', sourceUrl: `${WIKI}Black_mask` }]);
    expect(shayzien.conditions).toEqual([{ t: 'setComplete', set: 'shayzien5', source: 'table', sourceUrl: `${WIKI}Slayer_equipment` }]);

    const body = cellOf(table, 'body', 1);
    expect(body.parts[0].tiers.map((tier) => tier.alts.map((alt) => alt.ref.wikiName))).toEqual([["Dharok's platebody"], ["Karil's leathertop"]]);
    expect(kinds(body.parts[0].tiers[0].alts[0])).toEqual(['setComplete']);
    expect(body.parts[0].tiers[1].alts[0].conditions).toEqual([]);
  });

  it('syntheticActivity reads parts, tiers, notes, remarks and text cells', () => {
    const { variants: [table] } = syntheticActivity(
      { weapon: ['Abyssal whip [Set to slash / lash] {POH} + Rune crossbow > Toxic blowpipe / Twisted bow', 'text: None'] },
      { style: 'Melee', tabLabel: 'Whip' },
    );
    const [first, second] = table.gear.slots.weapon;

    expect(table).toMatchObject({ label: 'Whip', tabLabel: 'Whip', style: 'Melee' });
    expect(first.row).toBe(1);
    expect(first.parts.map((part) => part.tiers.map((tier) => tier.alts.map((alt) => alt.ref.wikiName)))).toEqual([
      [['Abyssal whip']],
      [['Rune crossbow'], ['Toxic blowpipe', 'Twisted bow']],
    ]);
    const [whip] = altsOf(first);
    expect(whip.notes).toEqual([{ text: 'Set to slash / lash', name: null }]);
    expect(whip.annotations).toEqual(['POH']);
    expect(kinds(whip)).toEqual(['text', 'text']);
    expect(second).toEqual({ row: 2, parts: [], lead: null, text: 'None' });
  });

  it('a table without a weapon list takes its class from the gear it does list', () => {
    const classOf = (slots) => syntheticActivity(slots).variants[0].combatClass;

    // Row 1 of every list is melee gear: the armour table of the Moons of Peril.
    expect(classOf({ head: ['Torva full helm', 'Ancestral hat'], body: ['Torva platebody'], legs: ['Torva platelegs'], hands: ['Ferocious gloves'] })).toBe('melee');
    expect(classOf({ head: ['Masori mask (f)'], body: ['Masori body (f)'], legs: ['Masori chaps (f)'] })).toBe('ranged');
    // More than half of what has a class must agree, and at least three items: three against
    // one is a class, two against one is too little to tell, and one each is none.
    expect(classOf({ head: ['Torva full helm'], body: ['Torva platebody'], hands: ['Ferocious gloves'], legs: ['Ancestral robe bottom'] })).toBe('melee');
    expect(classOf({ head: ['Torva full helm'], body: ['Torva platebody'], legs: ['Ancestral robe bottom'] })).toBeNull();
    expect(classOf({ head: ['Torva full helm'], body: ['Masori body (f)'], legs: ['Ancestral robe bottom'] })).toBeNull();
    expect(classOf({ head: ['Torva full helm'] })).toBeNull();
    // Only the first row and its first alternatives count: what stands below is a fallback.
    expect(classOf({ head: ['Ancestral hat', 'Torva full helm'], body: ['Ancestral robe top', 'Torva platebody'], legs: ['Ancestral robe bottom', 'Torva platelegs'] })).toBe('magic');
    // The ammunition and the special-attack weapons say nothing about it.
    expect(classOf({ ammo: ['Dragon arrow'], special: ['Dragon claws'] })).toBeNull();
    // A weapon list decides as before, whatever the armour is.
    expect(classOf({ weapon: ['Toxic blowpipe'], head: ['Torva full helm'], body: ['Torva platebody'], legs: ['Torva platelegs'] })).toBe('ranged');
  });

  it('Zulrah — "Magic (Diary kill)" is special and the other three are not', () => {
    const tablesOf = activity('Zulrah/Strategies').variants.filter((variant) => variant.kind === 'table');

    expect(tablesOf.map((variant) => [variant.label, variant.special])).toEqual([
      ['Magic', false],
      ['Ranged', false],
      ['Melee', false],
      ['Magic (Diary kill)', true],
    ]);
  });

  it('a special word counts as a whole word of the tab label or the style', () => {
    const special = (options) => syntheticActivity({ head: ['Rune full helm'] }, options).variants[0].special;

    expect(special({ tabLabel: 'Speedrun' })).toBe(true);
    expect(special({ style: 'Flinching' })).toBe(true);
    expect(special({ tabLabel: 'Melee', style: 'gm' })).toBe(true);
    expect(special({ tabLabel: 'Pure (60 Attack)' })).toBe(true);
    // "Purely", "Speedy" and "Diaries" are other words.
    expect(special({ tabLabel: 'Purely melee', style: 'Speedy Diaries' })).toBe(false);
    expect(special({})).toBe(false);
    // An example loadout is judged by its tab.
    const examples = activity('Dagannoth Kings/Strategies').variants.filter((variant) => variant.kind === 'example');
    expect(examples.map((variant) => [variant.label, variant.special])).toEqual([
      ['Max Tribrid Setup', false],
      ['Mid-Level Tribrid Setup', false],
      ['Rex safespot setup', true],
      ['Early Ironman Rex safespot setup', true],
    ]);
  });

  it('a label with "Barrage" requires Desert Treasure I', () => {
    const requires = (options, env) => syntheticActivity({ head: ['Rune full helm'] }, options, env).variants[0].requires;
    const quest = { t: 'quest', quest: 'Desert Treasure I', state: 'completed', source: 'label', sourceUrl: `${WIKI}Desert_Treasure_I` };

    expect(requires({ tabLabel: 'Ice Barrage' })).toEqual([quest]);
    expect(requires({ style: 'Magic (burst)' })).toEqual([quest]);
    expect(requires({ tabLabel: 'Ancient Magicks', style: 'Barrage' })).toEqual([quest]);
    expect(requires({ tabLabel: 'Bursting', style: 'Melee' })).toEqual([]);
    expect(requires({})).toEqual([]);
    // No golden table has such a label.
    for (const title of GOLDEN) {
      for (const variant of activity(title).variants) expect(variant.requires, variant.id).toEqual([]);
    }
  });

  it('a table the rules name as modest is marked, by its page and its label', () => {
    const variantRules = { ...tables().variantRules, modest: [{ page: 'Synthetic', label: 'Melee', reason: 'Its first choices are modest.', source: `${WIKI}Synthetic` }] };
    const modest = (tabLabel, rules = variantRules) => syntheticActivity({ head: ['Rune full helm'] }, { tabLabel }, { ...activityEnv(), variantRules: rules }).variants[0].modest;
    expect(modest('Melee')).toBe(true);
    expect(modest('Melee (Ranged)')).toBe(false);
    expect(modest('Melee', { ...variantRules, modest: [{ ...variantRules.modest[0], page: 'Vorkath/Strategies' }] })).toBe(false);
    expect(modest('Melee', null)).toBe(false);
    // A table the rules close is marked in the same way.
    const closed = (tabLabel) => syntheticActivity({ head: ['Rune full helm'] }, { tabLabel }, { ...activityEnv(), variantRules: { ...variantRules, modest: [], closed: variantRules.modest } }).variants[0];
    expect(closed('Melee')).toMatchObject({ closed: true, modest: false });
    expect(closed('Melee (POH)').closed).toBe(false);
    expect(modest('Melee')).toBe(true);
  });

  it('a disabled rule adds nothing', () => {
    const [rule] = tables().variantRules.requires;
    const variantRules = { ...tables().variantRules, requires: [{ ...rule, enabled: false }] };
    const { variants: [table] } = syntheticActivity({ head: ['Rune full helm'] }, { tabLabel: 'Ice Barrage' }, { ...activityEnv(), variantRules });

    expect(table.requires).toEqual([]);
    // And without a rule table nothing is special and nothing is required.
    const bare = syntheticActivity({ head: ['Rune full helm'] }, { tabLabel: 'GM Barrage' }, { ...activityEnv(), variantRules: null });
    expect(bare.variants[0]).toMatchObject({ special: false, requires: [] });
  });

  it('inventory cells are resolved', () => {
    const [ranged] = activity('Vorkath/Strategies').variants;
    const [inventory] = ranged.inventories;

    expect(inventory).toMatchObject({ label: 'Ranged (crossbow)', orient: 'v', source: 'Inventory', overflow: [] });
    expect(inventory.cells).toHaveLength(28);
    // Slot 1 is a stack of bolts, slot 6 a prayer placeholder, slot 10 a food placeholder.
    expect(inventory.cells[0]).toMatchObject({ raw: 'Diamond dragon bolts (e)', kind: 'item', wikiName: 'Diamond dragon bolts (e)', cls: null, clsMembers: [] });
    expect(inventory.cells[0].ref).toMatchObject({ kind: 'item', itemIds: [21946], displayId: 21946, slotOk: true });
    expect(inventory.cells[5]).toMatchObject({ raw: '{{Cheap prayer}}', kind: 'class', cls: 'prayerRestore', ref: null, clsMembers: [] });
    expect(inventory.cells[9]).toMatchObject({ raw: '{{Cheap food}}', kind: 'class', cls: 'food', ref: null, clsMembers: [] });
    // Law, Dust and Chaos runes.
    expect(inventory.runePouch.divine).toBe(false);
    expect(inventory.runePouch.runes.map((rune) => [rune.wikiName, rune.ref.kind, rune.qty])).toEqual([
      ['Law rune', 'item', null],
      ['Dust rune', 'item', null],
      ['Chaos rune', 'item', null],
    ]);
  });

  it('an inventory name that is no item is unresolved, and a {{MinPrice}} cell knows its items', () => {
    const page = syntheticPage({ head: ['Rune full helm'] });
    const cells = ['Cannonballs', '{{MinPrice|Shark|Manta ray|No such fish}}', 'Shark\\5', 'Prayer potion(4);n\\20', '{{Unknown template}}']
      .map(parseInvCell);
    page.variants[0].inventories.push({
      label: 'Inventory 1',
      headingPath: [],
      orient: 'v',
      cells: [...cells, ...Array.from({ length: 23 }, () => null)],
      overflow: [parseInvCell('Coins 10000\\25000'), parseInvCell('Coin pouch 28')],
      runePouch: null,
      source: 'Inventory',
    });
    const [inventory] = buildActivity(specOf([page]), activityEnv()).variants[0].inventories;
    const [cannonballs, minPrice, shark, potion, template] = inventory.cells;

    expect(cannonballs).toMatchObject({ raw: 'Cannonballs', kind: 'unresolved', wikiName: 'Cannonballs', clsMembers: [] });
    expect(cannonballs.ref).toMatchObject({ kind: 'text', itemIds: [] });
    // Shark is 385 and Manta ray 391; a name that is no item adds nothing.
    expect(minPrice).toMatchObject({ kind: 'class', cls: null, ref: null, clsNames: ['Shark', 'Manta ray', 'No such fish'] });
    expect(minPrice.clsMembers).toEqual([...idsOf('Shark'), ...idsOf('Manta ray')].sort((a, b) => a - b));
    expect(minPrice.clsMembers).toEqual(expect.arrayContaining([385, 391]));
    expect(shark).toMatchObject({ kind: 'item', qty: 5, noted: false });
    expect(shark.ref).toMatchObject({ kind: 'item', slotOk: true });
    expect(shark.ref.itemIds).toEqual(resolveName(index(), groups(), 'Shark', null).itemIds);
    expect(potion).toMatchObject({ kind: 'item', qty: 20, noted: true });
    // The name of a dose stands for every dose of the potion; the four-dose id is the one it names.
    expect(potion.ref.exactIds).toContain(2434);
    expect(potion.ref.itemIds).toEqual(expect.arrayContaining([2434, 139, 141, 143]));
    expect(template).toMatchObject({ kind: 'unresolved', wikiName: null, ref: null, clsMembers: [] });
    expect(inventory.cells.slice(5)).toEqual(Array.from({ length: 23 }, () => null));
    // The picture name of a stack of coins stands for the coins; no other picture name does for its item.
    expect(inventory.overflow).toHaveLength(2);
    expect(inventory.overflow[0]).toMatchObject({ raw: 'Coins 10000\\25000', kind: 'item', wikiName: 'Coins', qty: 25000, ref: { wikiName: 'Coins' } });
    expect(inventory.overflow[0].ref.itemIds).toContain(995);
    expect(inventory.overflow[1]).toMatchObject({ kind: 'unresolved', wikiName: 'Coin pouch 28' });
  });

  it('example loadouts are resolved, and share their inventory with the variant', () => {
    const [ranged] = activity('Vorkath/Strategies').variants;
    const [loadout] = ranged.loadouts;

    expect(loadout).toMatchObject({ label: 'Ranged (crossbow)', source: 'Equipment' });
    expect(Object.keys(loadout.worn)).toEqual(['head', 'cape', 'neck', 'ammo', 'weapon', 'body', 'legs', 'shield', 'hands', 'feet', 'ring']);
    expect(loadout.worn.head).toMatchObject({ wikiName: 'Void ranger helm', anchor: null, qty: null });
    expect(loadout.worn.head.ref).toMatchObject({ kind: 'item', displayId: 11664, slotOk: true });
    expect(loadout.worn.weapon.ref).toMatchObject({ wikiName: 'Dragon hunter crossbow', kind: 'item' });
    // One inventory object, as on the parsed page.
    expect(loadout.inventory).toBe(ranged.inventories[0]);
    expect(loadout.runePouch).toBe(ranged.inventories[0].runePouch);

    // A worn name that is no item stays text and gives the variant no class.
    const page = syntheticPage({});
    page.variants = [{
      ...page.variants[0],
      id: 'Synthetic#l0',
      kind: 'example',
      gear: null,
      loadouts: [{ label: 'Loadout 1', source: 'Equipment', worn: { weapon: { wikiName: 'No such weapon', anchor: null, qty: null } }, inventory: null, runePouch: null }],
    }];
    const [example] = buildActivity(specOf([page]), activityEnv()).variants;
    expect(example).toMatchObject({ kind: 'example', gear: null, combatClass: null, multiStyle: false, inventories: [] });
    expect(example.loadouts[0].worn.weapon.ref).toMatchObject({ kind: 'text', itemIds: [] });
    expect(example.loadouts[0].inventory).toBeNull();
  });

  it('extras are the inventories that fit no table', () => {
    const yama = activity('Yama/Strategies');

    expect(parsedPage('Yama/Strategies').extras).toHaveLength(1);
    expect(yama.extras).toHaveLength(1);
    expect(yama.extras[0].label).toBe(parsedPage('Yama/Strategies').extras[0].label);
    const named = yama.extras[0].cells.filter((cell) => cell !== null && cell.kind === 'item');
    expect(named.length).toBeGreaterThan(0);
    for (const cell of named) expect(cell.ref.kind, cell.raw).toBe('item');
  });

  it('holds the variants of all its pages in page order', () => {
    const pages = [
      { page: parsedPage('Vorkath/Strategies'), role: 'strategy' },
      { page: { ...parsedPage('One-defence pure'), revid: 77, checkedAt: 5, stale: true, crossCheck: 'bucketMismatch' }, role: 'generic' },
    ];
    const built = buildActivity({ ...specOf([]), pages }, activityEnv());

    expect(built.wikiPages).toEqual([
      { title: 'Vorkath/Strategies', role: 'strategy', revid: null, fetchedAt: FIXTURE_NOW, stale: false },
      { title: 'One-defence pure', role: 'generic', revid: 77, fetchedAt: 5, stale: true },
    ]);
    expect(built.variants.map((variant) => [variant.id, variant.page, variant.source, variant.crossCheck])).toEqual([
      ['Vorkath/Strategies#g0', 'Vorkath/Strategies', 'wiki', 'ok'],
      ['Vorkath/Strategies#g1', 'Vorkath/Strategies', 'wiki', 'ok'],
      ['Vorkath/Strategies#l0', 'Vorkath/Strategies', 'wiki', 'ok'],
      ['One-defence pure#g0', 'One-defence pure', 'wikiGeneric', 'bucketMismatch'],
      ['One-defence pure#g1', 'One-defence pure', 'wikiGeneric', 'bucketMismatch'],
      ['One-defence pure#g2', 'One-defence pure', 'wikiGeneric', 'bucketMismatch'],
    ]);
    expect(built.unresolved).toEqual(['Gnome hat']);
  });

  it('carries the mark of a skilling activity, and none without one', () => {
    const pages = [parsedPage('Vorkath/Strategies')];
    const keys = ['id', 'kind', 'title', 'skilling', 'wilderness', 'training', 'wikiPages', 'categories', 'slayer', 'monsters', 'variants', 'extras', 'unresolved'];

    const plain = buildActivity(specOf(pages), activityEnv());
    expect(Object.keys(plain)).toEqual(keys);
    expect(plain.skilling).toBe(false);
    expect(activity('Vorkath/Strategies').skilling).toBe(false);
    // Only the word true is the mark.
    for (const given of [false, null, 'yes', 1]) expect(buildActivity(specOf(pages, { skilling: given }), activityEnv()).skilling, String(given)).toBe(false);

    const marked = buildActivity(specOf(pages, { skilling: true }), activityEnv());
    expect(Object.keys(marked)).toEqual(keys);
    expect(marked.skilling).toBe(true);
    // The mark changes nothing else of the activity.
    expect({ ...marked, skilling: false }).toEqual(plain);
  });

  it('carries what a skilling place is dressed for as a copy, and nothing of any other activity', () => {
    const training = { wears: 'defence', goods: { noun: 'bones', items: ['Dragon bones', 'Bones'] } };
    const place = buildActivity(specOf([parsedPage('Vorkath/Strategies')], { kind: 'skilling', training }), activityEnv());

    expect(place.training).toEqual(training);
    expect(place.training.goods.items).not.toBe(training.goods.items);
    for (const kind of ['boss', 'slayerTask', 'monster']) expect(buildActivity(specOf([], { kind, training }), activityEnv()).training, kind).toBeNull();
    expect(buildActivity(specOf([], { kind: 'skilling' }), activityEnv()).training).toBeNull();
  });

  it("activity: a boss's activity carries its place in the Wilderness, every other activity null", () => {
    const pages = [parsedPage('Vorkath/Strategies')];
    const ZONE = { zone: 'in', minLevel: 35, maxLevel: 40, source: 'https://oldschool.runescape.wiki/w/Wilderness#Bosses' };

    const zoned = buildActivity(specOf(pages, { wilderness: ZONE }), activityEnv());
    expect(zoned.wilderness).toEqual(ZONE);
    expect(zoned.wilderness).not.toBe(ZONE);
    expect(buildActivity(specOf(pages), activityEnv()).wilderness).toBeNull();
    expect(activity('Vorkath/Strategies').wilderness).toBeNull();
    // Only a boss is fought in a zone of its own; a Slayer task gets its zone from the master, or from
    // monsters that are fought in the Wilderness alone.
    const only = { zone: 'task', only: 'master' };
    for (const kind of ['slayerTask', 'monster']) {
      expect(buildActivity(specOf(pages, { kind, wilderness: ZONE }), activityEnv()).wilderness, kind).toBeNull();
      expect(buildActivity(specOf(pages, { kind, wilderness: only }), activityEnv()).wilderness, kind).toEqual(only);
    }
    for (const given of ['in', true, [ZONE]]) expect(buildActivity(specOf(pages, { wilderness: given }), activityEnv()).wilderness, String(given)).toBeNull();
    // The place changes nothing else of the activity.
    expect({ ...zoned, wilderness: null }).toEqual(buildActivity(specOf(pages), activityEnv()));
  });

  it('builds a page that was read from the bucket alone', () => {
    // The wikitext did not line up with the tables: no tabs, no footnotes, no inventories.
    const page = parsePage({ ...pageEntry('Vorkath/Strategies'), aligned: false });
    const built = buildActivity(specOf([page]), activityEnv());
    const [ranged, melee] = built.variants;

    expect(built.variants.map((variant) => [variant.id, variant.label, variant.crossCheck, variant.combatClass])).toEqual([
      ['Vorkath/Strategies#g0', 'Ranged (crossbow)', 'bucketMismatch', 'ranged'],
      ['Vorkath/Strategies#g1', 'Melee', 'bucketMismatch', 'melee'],
    ]);
    expect(ranged.inventories).toEqual([]);
    // The conditions of the table do not depend on the page: a Void helm still needs its set,
    // and a Slayer helmet a task.
    expect(altNamed(ranged, 'head', 'Void ranger helm').conditions).toEqual([
      { t: 'setComplete', set: 'void', source: 'table', sourceUrl: `${WIKI}Void_Knight_equipment` },
    ]);
    expect(altNamed(melee, 'head', 'Slayer helmet (i)').conditions).toEqual([
      { t: 'onTask', source: 'table', sourceUrl: `${WIKI}Slayer_helmet` },
    ]);
  });

  it('builds with an item index that knows no item page', () => {
    // The item-index dataset is missing: names come from equipment.json and the price mapping.
    const partial = buildWikiItemIndex({ itemRows: null, equipment: equipment(), aliases: aliases(), mapping: mapping() });
    const env = { ...activityEnv(), index: partial, conditionIndex: buildConditionIndex(tables().itemConditions, partial, tables().equipmentSets, groups()) };
    const built = buildActivity(specOf([parsedPage('Vorkath/Strategies')]), env);
    const [ranged, melee] = built.variants;

    expect(partial.partial).toBe(true);
    expect([ranged.combatClass, melee.combatClass]).toEqual(['ranged', 'melee']);
    const helmet = altNamed(melee, 'head', 'Slayer helmet (i)');
    expect(helmet.ref).toMatchObject({ kind: 'item', slotOk: true });
    expect(kinds(helmet)).toEqual(['onTask']);
    expect(kinds(altNamed(ranged, 'head', 'Void ranger helm'))).toEqual(['setComplete', 'setComplete']);
    // A placeholder cell needs no index; a potion is an item page, which this index does not have.
    expect(ranged.inventories[0].cells[9]).toMatchObject({ kind: 'class', cls: 'food' });
    const cells = ranged.inventories[0].cells.filter((cell) => cell !== null);
    expect(cells.some((cell) => cell.kind === 'unresolved')).toBe(true);
  });

  it('is plain JSON', () => {
    for (const title of GOLDEN) {
      const built = activity(title);
      expect(JSON.parse(JSON.stringify(built)), title).toEqual(built);
    }
    const synthetic = syntheticActivity({ head: ['Slayer helmet (i) {on task}'] }, { tabLabel: 'Ice Barrage' });
    expect(JSON.parse(JSON.stringify(synthetic))).toEqual(synthetic);
  });

  it('builds the same activity twice and changes nothing it is given', () => {
    // The parsed pages and the tables are frozen: a write into them would throw.
    const spec = specOf([parsedPage('Zulrah/Strategies')], { monsters: Object.freeze([Object.freeze({ name: 'Zulrah', version: 'Magma', page: 'Zulrah' })]) });
    const first = buildActivity(spec, activityEnv());
    const second = buildActivity(spec, activityEnv());

    expect(second).toEqual(first);
    expect(first.monsters).toEqual([{ name: 'Zulrah', version: 'Magma', page: 'Zulrah' }]);
    // Nothing of the result is an object of the page it was built from.
    const [parsedTable] = parsedPage('Zulrah/Strategies').variants;
    expect(first.variants[0].headingPath).not.toBe(parsedTable.headingPath);
    expect(first.variants[0].gear.slots.head[0].parts[0].tiers[0].alts[0].notes).not.toBe(parsedTable.gear.slots.head[0].parts[0].tiers[0].alts[0].notes);
    expect(Object.isFrozen(first)).toBe(false);
    expect(Object.isFrozen(first.variants[0].gear.slots.head[0])).toBe(false);
  });

  it('the names that stay text on the 13 pages', () => {
    const unresolved = Object.fromEntries(GOLDEN.map((title) => [title, activity(title).unresolved]).filter(([, names]) => names.length > 0));

    // A spell book and a class of staves in a shield list, a hat the item data does not have
    // under that name, and the page of every kind of arrow in the ammunition list of the Sire's
    // "Recommended" (its picture is the Bronze arrow, its link the page "Arrows"). None of them is
    // an item the app could find in a bank. The spell book is linked as "Autocast#Arceuus
    // spellbook" and is listed without that anchor.
    expect(unresolved).toEqual({
      'Abyssal Sire/Strategies': ['Arrows'],
      'Doom of Mokhaiotl/Strategies': ['Autocast', 'Powered staff'],
      'One-defence pure': ['Gnome hat'],
    });
  });

  it('builds an activity from a spec that holds nothing', () => {
    expect(buildActivity({ id: 'boss:none', kind: 'boss', title: 'None', pages: [], monsters: [], slayer: null }, activityEnv())).toEqual({
      id: 'boss:none',
      kind: 'boss',
      title: 'None',
      skilling: false,
      wilderness: null,
      training: null,
      wikiPages: [],
      categories: [],
      slayer: null,
      monsters: [],
      variants: [],
      extras: [],
      unresolved: [],
    });
    const bare = buildActivity({ id: 'boss:bare', kind: 'boss', title: 'Bare' }, activityEnv());
    expect(bare).toMatchObject({ skilling: false, wilderness: null, wikiPages: [], categories: [], slayer: null, monsters: [], variants: [], extras: [], unresolved: [] });
  });
});

describe('activity: what it counts for (amendment 4)', () => {
  const trolls = () => parsedPage('Slayer task/Trolls');

  it('activity: a task carries its category, a boss the categories of its own rows and its boss task', () => {
    const task = buildActivity({
      id: 'slayer:trolls',
      kind: 'slayerTask',
      title: 'Trolls',
      pages: [{ page: trolls(), role: 'taskPage' }],
      monsters: [],
      categories: ['Trolls'],
      slayer: { category: 'Trolls', taskNames: [], tier: 'T1', ownTable: false },
    }, activityEnv());

    expect(task).toMatchObject({ id: 'slayer:trolls', kind: 'slayerTask', categories: ['Trolls'] });
    expect(task.slayer).toEqual({ category: 'Trolls', taskNames: [], tier: 'T1', ownTable: false });

    // A boss: the categories of its own monster rows, and the name of its boss task. It has no
    // category of its own, no tier and no table of a task.
    const vorkath = buildActivity(specOf([parsedPage('Vorkath/Strategies')], {
      categories: ['Blue Dragons', 'Zombies'],
      slayer: { category: null, taskNames: ['Vorkath'] },
    }), activityEnv());
    expect(vorkath.categories).toContain('Blue Dragons');
    expect(vorkath.categories).toEqual(['Blue Dragons', 'Zombies']);
    expect(vorkath.slayer).toEqual({ category: null, taskNames: ['Vorkath'], tier: null, ownTable: false });
    expect(vorkath.slayer.taskNames).toEqual(['Vorkath']);

    // The strategy page of a special monster counts for the categories of its rows and is no task.
    const monster = buildActivity(specOf([parsedPage('Vorkath/Strategies')], { id: 'monster:basilisk-knight', kind: 'monster', categories: ['Basilisks'] }), activityEnv());
    expect(monster).toMatchObject({ id: 'monster:basilisk-knight', kind: 'monster', categories: ['Basilisks'], slayer: null });
  });

  it('the categories are copied, and are none for a spec without a list of names', () => {
    const given = Object.freeze(['Blue Dragons', 'Zombies']);
    const built = buildActivity(specOf([], { categories: given }), activityEnv());

    expect(built.categories).toEqual(['Blue Dragons', 'Zombies']);
    expect(built.categories).not.toBe(given);
    expect(activity('Vorkath/Strategies').categories).toEqual([]);
    for (const none of [undefined, null, 'Trolls', { 0: 'Trolls' }]) expect(buildActivity(specOf([], { categories: none }), activityEnv()).categories, String(none)).toEqual([]);
    // What is no name is left out.
    expect(buildActivity(specOf([], { categories: ['Trolls', '', null, 7, ' '] }), activityEnv()).categories).toEqual(['Trolls']);
  });

  it('a task section always has its four fields: only the word true marks the own table', () => {
    const slayerOf = (slayer) => buildActivity(specOf([], { slayer }), activityEnv()).slayer;

    expect(slayerOf({})).toEqual({ category: null, taskNames: [], tier: null, ownTable: false });
    expect(slayerOf({ category: 'Frost Dragons', taskNames: [], tier: 'T2', ownTable: true })).toEqual({ category: 'Frost Dragons', taskNames: [], tier: 'T2', ownTable: true });
    for (const given of [false, null, 'yes', 1]) expect(slayerOf({ category: 'Trolls', ownTable: given }).ownTable, String(given)).toBe(false);
    expect(slayerOf({ category: ' ', tier: '' })).toEqual({ category: null, taskNames: [], tier: null, ownTable: false });
    for (const none of [null, undefined, 'Trolls', ['Trolls']]) expect(slayerOf(none), String(none)).toBeNull();
    // The names are copied.
    const names = Object.freeze(['Vorkath']);
    expect(slayerOf({ taskNames: names }).taskNames).not.toBe(names);
  });

  it("the tables of a task's own page are the wiki's; those of the general page are marked general", () => {
    const built = buildActivity({
      id: 'slayer:trolls',
      kind: 'slayerTask',
      title: 'Trolls',
      pages: [{ page: parsedPage('One-defence pure'), role: 'generic' }, { page: trolls(), role: 'taskPage' }],
      monsters: [],
    }, activityEnv());

    expect(built.wikiPages.map((page) => [page.title, page.role])).toEqual([['One-defence pure', 'generic'], ['Slayer task/Trolls', 'taskPage']]);
    expect(built.variants.map((variant) => [variant.page, variant.source])).toEqual([
      ...Array(3).fill(['One-defence pure', 'wikiGeneric']),
      ...Array(5).fill(['Slayer task/Trolls', 'wiki']),
    ]);
    // The category of a task is what a task note without a name means (amendment 7.3).
    const noted = buildActivity({
      ...specOf([syntheticPage({ head: ['Slayer helmet (i) {on task}'] })]),
      kind: 'slayerTask',
      slayer: { category: 'Trolls', taskNames: [], tier: 'T1', ownTable: false },
    }, activityEnv());
    expect(noted.variants[0].gear.slots.head[0].parts[0].tiers[0].alts[0].conditions).toEqual([{ t: 'onTask', category: 'Trolls', source: 'annotation', text: 'on task' }]);
  });
});
