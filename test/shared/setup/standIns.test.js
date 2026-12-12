// What the bank takes over in the wiki's inventories, over every inventory of the golden pages (the
// no-blank-cells work): one copy of an item is never packed twice, nor beside the one the setup wears,
// however many are held; and an item packed for a job of its own is stood in for only by what does that
// job. The pairs below are written by hand from the wiki's item pages and share nothing with
// itemJobs.js or with the check the app runs on itself.
import { describe, expect, it } from 'vitest';
import { buildSetup, checkSetup, otherInventories, summariseVariants, wornIds } from '../../../src/shared/setup/buildSetup.js';
import { GOLDEN, accountWith, activity, bank, callFor, contextFor, index } from './data.js';

// Invented accounts, by wiki name: a fighter with tools, demonbane and the odd things a bank gathers, and
// a low one whose weapons are mostly tools. Each name must be in the equipment slice.
const FIGHTER = [
  'Abyssal whip', 'Dragon dagger', 'Dragon warhammer', 'Osmumten\'s fang', 'Arclight', 'Dragon halberd', 'Keris partisan', 'Staff of the Dead',
  'Toxic blowpipe', 'Rune crossbow', 'Magic shortbow (i)', 'Dragon knife', 'Red chinchompa', 'Trident of the Swamp', 'Kodai wand', 'Dramen staff',
  'Rune pickaxe', 'Dragon axe', 'Dragon harpoon', 'Machete', 'Pet rock', 'Ivandis flail', 'Amulet of glory', 'Amulet of fury', 'Occult necklace',
  'Fire cape', 'Ava\'s accumulator', 'Imbued Zamorak cape', 'Bandos chestplate', 'Bandos tassets', 'Ahrim\'s robetop', 'Ahrim\'s robeskirt', 'Karil\'s leathertop',
  'Karil\'s leatherskirt', 'Barrows gloves', 'Dragon boots', 'Berserker ring', 'Archers ring', 'Seers ring', 'Dragon defender', 'Holy book',
  'Serpentine helm', 'Rune arrow', 'Runite bolts', 'Diamond bolts (e)',
];
const LOW = [
  'Dragon scimitar', 'Iron knife', 'Bronze axe', 'Rune pickaxe', 'Rune thrownaxe', 'Dramen staff', 'Silverlight', 'Maple shortbow', 'Iban\'s staff (u)',
  'Amulet of glory', 'Granite body', 'Rune platelegs', 'Black d\'hide body', 'Mystic robe top', 'Holy book', 'Ring of dueling', 'Adamant arrow',
];
const SUPPLIES = ['Shark', 'Prayer potion', 'Super combat potion', 'Ranging potion'];

const idOf = (name) => index().idsOfPage(name)[0] ?? null;
const held = (names, qty) => names.map(idOf).filter((id) => id !== null).map((id) => ({ id, qty: index().equipmentFor(id)?.slot === 'ammo' ? 500 : qty }));
const ACCOUNTS = {
  fighter: () => [...held(FIGHTER, 1), ...held(SUPPLIES, 40)],
  'fighter with three of each': () => [...held(FIGHTER, 3), ...held(SUPPLIES, 40)],
  low: () => [...held(LOW, 1), ...held(SUPPLIES, 40)],
  'low with three of each': () => [...held(LOW, 3), ...held(SUPPLIES, 40)],
  'the late bank': () => bank('late'),
  'the mid bank': () => bank('mid'),
};

// Every inventory an account sees in bank mode on the golden pages: those of each gear table, and those
// of the page beside it. → [{ where, worn, cells }]
const seen = new Map();
function gridsOf(name) {
  if (!seen.has(name)) {
    const ctx = contextFor(accountWith({ bank: ACCOUNTS[name](), inventory: [], equipment: [] }));
    seen.set(name, GOLDEN.flatMap((title) => {
      const anActivity = activity(title);
      const summaries = summariseVariants(ctx, callFor(anActivity, null));
      return anActivity.variants.flatMap((variant) => {
        const call = { ...callFor(anActivity, variant), summaries };
        const result = buildSetup(ctx, call, 'bank');
        expect(checkSetup(result, ctx, call), `${variant.id}, ${name}`).toEqual([]);
        const worn = wornIds(result.slots);
        const carried = result.special ?? [];
        return [...result.inventories, ...otherInventories(ctx, call, 'bank', { carried, worn })]
          .filter((grid) => grid.annotated)
          .map((grid, at) => ({ where: `${variant.id}, ${name}, inventory ${at + 1}`, worn, cells: [...grid.cells, ...grid.overflow].filter((cell) => cell !== null) }));
      });
    }));
  }
  return seen.get(name);
}
// The ammunition of a weapon that stands in takes any free slot, and has a test of its own below.
const standsOf = (name) => gridsOf(name).flatMap(({ where, cells }) => cells.filter((cell) => cell.standIn && cell.standIn.kind !== 'ammo').map((cell) => ({ where, cell, wiki: cell.ref.wikiName, by: index().nameOf(cell.standIn.ownedId) })));

// [what the wiki packs, the only things that do its job]
const ONLY = [
  [/pickaxe/i, /pickaxe/i],
  [/^(bronze|iron|steel|black|mithril|adamant|rune|dragon|infernal|crystal)( felling)? axe/i, /( |^)(felling )?axe/i],
  [/harpoon/i, /harpoon/i],
  [/machete/i, /machete/i],
  [/^(dramen|lunar) staff/i, /^(dramen|lunar) staff/i],
  [/^bronze crossbow/i, /crossbow/i],
  [/chinchompa/i, /chinchompa/i],
  [/^(ivandis|blisterwood) (flail|sickle)/i, /^(ivandis|blisterwood)/i],
  [/^(rune|adamant|dragon) (knife|dart)/i, / (knife|dart)/i],
];
// What is never packed in place of a weapon to fight with.
const NO_WEAPON = /pickaxe|harpoon|machete|^dramen staff|^lunar staff|^pet rock|^rune thrownaxe|^(bronze|iron|steel|black|mithril|adamant|rune|dragon) axe/i;

describe('stand-ins over every inventory of the golden pages', () => {
  it('standIns: the invented banks hold what they say', () => {
    for (const name of [...FIGHTER, ...LOW, ...SUPPLIES]) expect(idOf(name), name).not.toBeNull();
  });

  for (const name of Object.keys(ACCOUNTS)) {
    it(`standIns: ${name}: nothing is packed twice or beside the one worn, however many are held`, () => {
      let stood = 0;
      for (const { where, worn, cells } of gridsOf(name)) {
        const packed = cells.filter((cell) => cell.standIn && index().equipmentFor(cell.standIn.ownedId)?.slot !== 'ammo').map((cell) => cell.standIn.ownedId);
        expect(packed.length, `${where}: ${packed.map((id) => index().nameOf(id)).join(', ')}`).toBe(new Set(packed).size);
        expect(packed.filter((id) => worn.includes(id)).map((id) => index().nameOf(id)), where).toEqual([]);
        stood += packed.length;
      }
      expect(stood).toBeGreaterThan(20);
    });

    it(`standIns: ${name}: an item with a job of its own is stood in for only by what does that job, and no tool is packed as a weapon`, () => {
      for (const { where, cell, wiki, by } of standsOf(name)) {
        const job = ONLY.find(([packs]) => packs.test(wiki));
        if (job !== undefined) expect(by, `${where}: ${by} for ${wiki}`).toMatch(job[1]);
        else if (cell.standIn.slot === 'weapon' || index().equipmentFor(cell.standIn.ownedId)?.slot === 'weapon') expect(by, `${where}: ${by} for ${wiki}`).not.toMatch(NO_WEAPON);
      }
    });
  }

  it('standIns: a weapon that stands in has its ammunition worn or packed, or says what it lacks', () => {
    const FIRES = [[/crossbow$/i, /bolts/i], [/(shortbow|longbow|twisted bow|dark bow)( \(i\))?$/i, /arrow/i]];
    const tally = { fed: 0, brought: 0, said: 0 };
    for (const name of Object.keys(ACCOUNTS)) {
      for (const { where, worn, cells } of gridsOf(name)) {
        const drawn = cells.filter((cell) => cell.held > 0).map((cell) => (cell.standIn ? index().nameOf(cell.standIn.ownedId) : (cell.heldAs ?? cell.ref)?.wikiName ?? ''));
        const all = [...drawn, ...worn.map((id) => index().nameOf(id))];
        for (const cell of cells.filter((each) => each.standIn?.slot === 'weapon')) {
          const weapon = index().nameOf(cell.standIn.ownedId);
          const fires = FIRES.find(([bow]) => bow.test(weapon))?.[1];
          if (fires === undefined || /^karil/i.test(weapon)) continue;
          const fed = all.some((item) => fires.test(item));
          expect(fed || /^INV_SWITCH_(NO_)?AMMO$/.test(cell.warning?.code ?? ''), `${where}: ${weapon}`).toBe(true);
          tally[fed ? 'fed' : 'said'] += 1;
        }
        tally.brought += cells.filter((cell) => cell.standIn?.kind === 'ammo').length;
      }
    }
    expect(tally.fed).toBeGreaterThan(50);
    expect(tally.brought).toBeGreaterThan(20);
    expect(tally.said).toBeGreaterThan(0);
  });

  it('standIns: the same cells are filled however many copies are held', () => {
    const shape = (name) => gridsOf(name).map(({ cells }) => cells.map((cell) => (cell.standIn ? index().nameOf(cell.standIn.ownedId) : cell.status === 'covered' || cell.status === 'spare' ? 'used' : 'own')));
    const one = shape('fighter');
    const three = shape('fighter with three of each');
    expect(three).toHaveLength(one.length);
    // Where more supplies of an equipped kind do not differ, the stand-ins are the same items.
    const names = (grids) => grids.map((cells) => cells.filter((entry) => entry !== 'used' && entry !== 'own').sort());
    expect(names(three)).toEqual(names(one));
  });
});
