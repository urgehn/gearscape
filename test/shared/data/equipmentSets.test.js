// The sets table (src/shared/data/equipment-sets.json, the set alternative plan 5.2) and its
// validator, held to the fixture slices and to the set pages the table quotes
// (test/fixtures/setup/set-pages.json). scripts/data/validate-curated.mjs runs the same validator
// against the whole saved wiki data.
import { describe, expect, it } from 'vitest';
import { tables } from '../../../src/shared/data/index.js';
import { validateEquipmentSets } from '../../../src/shared/data/validate.js';
import { buildConditionIndex } from '../../../src/shared/setup/conditions.js';
import { aliases, equipment, index, rawSetPages, setPages } from '../setup/data.js';
import { fullTable } from './fullTables.js';

// The sets table ships without its quotes (licensing "2A"); this is the whole table with the quotes
// put back from the evidence sidecar, which the figure and quote checks need.
const equipmentSets = fullTable('equipmentSets');
const { itemConditions } = tables;
const WIKI = 'https://oldschool.runescape.wiki/w/';

const IDS = ['void', 'crystal', 'dharok', 'shayzien5', 'justiciar', 'obsidian', 'ahrim', 'karil', 'guthan', 'torag', 'verac', 'bloodMoon', 'blueMoon', 'eclipseMoon'];
const BARROWS = ['dharok', 'ahrim', 'karil', 'guthan', 'torag', 'verac'];

const check = (table, { pages = setPages(), conditions = itemConditions } = {}) => validateEquipmentSets(table, {
  equipment: equipment(), aliases: aliases(), itemConditions: conditions, pages,
});
// A copy of the table with some fields of one set replaced.
const doctor = (id, change) => ({ ...equipmentSets, sets: { ...equipmentSets.sets, [id]: { ...equipmentSets.sets[id], ...change } } });
const namesOf = (piece) => piece.anyOf ?? Object.values(piece.byClass).flat();

describe('equipment sets', () => {
  it('equipmentSets: the table passes against the fixture slices and set pages', () => {
    expect(check(equipmentSets)).toEqual([]);
    // Without the pages the quotes are not held to anything, and nothing else is found either.
    expect(check(equipmentSets, { pages: null })).toEqual([]);
    expect(validateEquipmentSets(equipmentSets, { equipment: equipment(), aliases: aliases() })).toEqual([]);

    // The fourteen sets of D12, in the order of 5.2: the four gate sets of today, then the bonus sets.
    expect(Object.keys(equipmentSets.sets)).toEqual(IDS);
    expect(IDS.filter((id) => equipmentSets.sets[id].kind === 'gate')).toEqual(['void', 'crystal', 'dharok', 'shayzien5']);
    // Every quote holds on its page and every figure of an effect line stands in a quote.
    expect(IDS.filter((id) => equipmentSets.sets[id].validated !== true)).toEqual([]);

    // The labels of today for the gate sets (sentences say "the full {label} set"), and a tab label each.
    expect(IDS.map((id) => equipmentSets.sets[id].label)).toEqual([
      'Void Knight', 'crystal armour', 'Dharok', 'tier-5 Shayzien', 'Justiciar armour', 'obsidian armour', 'Ahrim', 'Karil', 'Guthan', 'Torag', 'Verac',
      'Blood Moon armour', 'Blue Moon armour', 'Eclipse Moon armour',
    ]);
    expect(IDS.map((id) => equipmentSets.sets[id].tabLabel)).toEqual([
      'Void Knight', 'Crystal armour', "Dharok's", 'Shayzien (5)', 'Justiciar', 'Obsidian', "Ahrim's", "Karil's", "Guthan's", "Torag's", "Verac's",
      'Blood Moon', 'Blue Moon', 'Eclipse Moon',
    ]);
    expect(Object.fromEntries(IDS.map((id) => [id, equipmentSets.sets[id].styles]))).toEqual({
      void: ['melee', 'ranged', 'magic'], crystal: ['ranged'], dharok: ['melee'], shayzien5: [], justiciar: ['melee'], obsidian: ['melee'], ahrim: ['magic'],
      karil: ['ranged'], guthan: ['melee'], torag: ['melee'], verac: ['melee'], bloodMoon: ['melee'], blueMoon: ['magic', 'melee'], eclipseMoon: ['ranged'],
    });
  });

  it('equipmentSets: the pieces, companions and enhancers of 5.2', () => {
    const { sets } = equipmentSets;
    // Elite before plain.
    expect(sets.void.pieces).toEqual([
      { slot: 'hands', anyOf: ['Void knight gloves'] },
      { slot: 'body', anyOf: ['Elite void top', 'Void knight top'] },
      { slot: 'legs', anyOf: ['Elite void robe', 'Void knight robe'] },
      { slot: 'head', byClass: { melee: ['Void melee helm'], ranged: ['Void ranger helm'], magic: ['Void mage helm'] } },
    ]);
    expect(sets.crystal.pieces.map(namesOf)).toEqual([['Crystal helm'], ['Crystal body'], ['Crystal legs']]);
    // The corrupted bow comes with the name of the bow, through the table of equivalents (D14).
    expect(sets.crystal.companion).toEqual({ slot: 'weapon', anyOf: ['Bow of Faerdhinen', 'Crystal bow'] });
    expect(sets.obsidian.companion).toEqual({ slot: 'weapon', anyOf: ['Toktz-xil-ak', 'Toktz-xil-ek', 'Tzhaar-ket-em', 'Tzhaar-ket-om'] });
    expect(IDS.filter((id) => sets[id].companion !== null)).toEqual(['crystal', 'obsidian']);
    // The Amulet of the Damned is the enhancer of the six Barrows sets, and only theirs.
    expect(IDS.filter((id) => sets[id].enhancer !== null)).toEqual(BARROWS);
    for (const id of BARROWS) {
      expect(sets[id].enhancer, id).toEqual({ slot: 'neck', anyOf: ['Amulet of the Damned'] });
      expect(typeof sets[id].enhancedEffect, id).toBe('string');
    }
    // A Barrows set has its weapon as a piece, and so have the Moons.
    for (const id of [...BARROWS, 'bloodMoon', 'blueMoon', 'eclipseMoon']) expect(sets[id].pieces.map((piece) => piece.slot), id).toEqual(['head', 'body', 'legs', 'weapon']);
    expect(sets.eclipseMoon.pieces.at(-1)).toEqual({ slot: 'weapon', anyOf: ['Eclipse atlatl'] });
    expect(sets.shayzien5.pieces.map((piece) => piece.slot)).toEqual(['head', 'body', 'legs', 'feet', 'hands']);
    // Every set has a head piece, so every one clashes with task headgear.
    expect(IDS.filter((id) => sets[id].clashes.includes('taskHeadgear'))).toEqual(IDS);
    // The Moon pages say the effect works with broken pieces; no code reads it (D13).
    expect(IDS.filter((id) => sets[id].brokenCounts)).toEqual(['bloodMoon', 'blueMoon', 'eclipseMoon']);
    // As the condition rows say for the gate sets (rows 4 to 7); for a bonus set where the alias file
    // sends an id to a piece: an ornamented Tzhaar-ket-om (t), the echo copies of Ahrim's, the
    // Barrows versions 100 to 0, the "Used" Moon pieces. Justiciar has none.
    expect(IDS.filter((id) => sets[id].withAliases)).toEqual(['void', 'crystal', 'obsidian', 'ahrim', 'karil', 'guthan', 'torag', 'verac', 'bloodMoon', 'blueMoon', 'eclipseMoon']);
    expect(itemConditions.rows.filter((row) => row.condition.t === 'setComplete').map((row) => [row.condition.set, row.withAliases])).toEqual([
      ['void', true], ['crystal', true], ['dharok', false], ['shayzien5', false],
    ]);
  });

  it('equipmentSets: the effect lines are the wiki\'s words, with the page of each quote among the sources', () => {
    const { sets } = equipmentSets;
    expect(sets.void.effect.byClass.ranged).toBe('+10% to ranged damage and accuracy.');
    // What the Elite pieces add is a line of its own, for the two classes the wiki names.
    expect(sets.void.upgrade).toEqual({
      label: 'Elite Void Knight',
      pieces: [{ slot: 'body', anyOf: ['Elite void top'] }, { slot: 'legs', anyOf: ['Elite void robe'] }],
      effect: { byClass: { ranged: 'An additional damage boost of 2.5% to the Ranged set.', magic: 'An additional damage boost of 5% to the Magic set.' } },
      page: 'Elite Void Knight equipment',
    });
    expect(IDS.filter((id) => sets[id].upgrade)).toEqual(['void']);
    expect(sets.obsidian.effect).toEqual({ any: 'When the full set of obsidian armour is worn, a 10% damage and accuracy bonus is applied to obsidian melee weapons.' });
    expect(sets.karil.enhancedEffect).toBe('25% chance of hitting twice with one attack. The second hit will deal half the damage of the first hit.');
    for (const id of IDS) {
      const pages = [...new Set(sets[id].evidence.map((entry) => entry.page))];
      expect(sets[id].source, id).toEqual(pages.map((page) => `${WIKI}${page.replaceAll(' ', '_')}`));
    }
    // The pages of the fixture file are the pages the table quotes, in the order of their first quote.
    const quoted = [...new Set(IDS.flatMap((id) => sets[id].evidence.map((entry) => entry.page)))];
    expect(rawSetPages().map((page) => page.title)).toEqual(quoted);
    expect(quoted).toEqual([
      'Void Knight equipment', 'Elite Void Knight equipment', 'Crystal equipment', 'Barrows equipment', 'Amulet of the Damned', 'Lizardman shaman/Strategies',
      'Slayer equipment', 'Justiciar armour', 'Obsidian armour', 'Blood Moon armour', 'Blue Moon armour', 'Eclipse Moon armour',
    ]);
  });

  it('equipmentSets: a name without a row, a piece in the wrong slot, a byClass off a head, a companion that is no weapon, an enhancer off its slot, an enhancedEffect without an enhancer, a figure in no quote, a quote not on its page, validated without the quotes, a gate set whose pieces differ from its condition row, a row asking for a bonus set — each is a problem', () => {
    const { sets } = equipmentSets;
    const pieceOf = (id, at, piece) => ({ pieces: sets[id].pieces.map((each, i) => (i === at ? piece : each)) });

    expect(check(doctor('justiciar', pieceOf('justiciar', 0, { slot: 'head', anyOf: ['Justiciar faceguardd'] })))).toEqual([
      'set "justiciar": "Justiciar faceguardd" has no equipment row',
    ]);
    expect(check(doctor('justiciar', pieceOf('justiciar', 1, { slot: 'body', anyOf: ['Justiciar legguards'] })))).toEqual([
      'set "justiciar": "Justiciar legguards" is worn in the legs slot, not in body',
    ]);
    expect(check(doctor('void', pieceOf('void', 0, { slot: 'hands', byClass: { melee: ['Void knight gloves'], ranged: ['Void knight gloves'], magic: ['Void knight gloves'] } })))).toEqual([
      'set "void": byClass belongs to a head piece and takes a list of names for melee, ranged and magic',
    ]);
    expect(check(doctor('crystal', pieceOf('crystal', 0, { slot: 'head', byClass: { melee: ['Crystal helm'], ranged: ['Crystal helm'], magic: ['Crystal helm'] } })))).toEqual([
      'set "crystal": byClass belongs to the head piece of the set "void" alone',
    ]);
    expect(check(doctor('obsidian', { companion: { slot: 'weapon', anyOf: ['Obsidian helmet'] } }))).toEqual([
      'set "obsidian": companion: "Obsidian helmet" is worn in the head slot, not in weapon',
    ]);
    expect(check(doctor('karil', { enhancer: { slot: 'ring', anyOf: ['Amulet of the Damned'] } }))).toEqual([
      'set "karil": enhancer: "Amulet of the Damned" is worn in the neck slot, not in ring',
    ]);
    expect(check(doctor('justiciar', { enhancedEffect: 'Ability to heal above base Hitpoints level.' }))).toEqual([
      'set "justiciar": enhancedEffect belongs to a set with an enhancer',
    ]);
    expect(check(doctor('karil', { enhancedEffect: null }))).toEqual(['set "karil": a set with an enhancer needs the wiki\'s line for it as enhancedEffect']);
    // The upgrade of Void: a piece that is none of the set's, a figure of no quote, a page not quoted.
    const { upgrade } = sets.void;
    const upgraded = (change) => check(doctor('void', { upgrade: { ...upgrade, ...change } }));
    expect(upgraded({ pieces: [{ slot: 'body', anyOf: ['Elite void robe'] }, upgrade.pieces[1]] })).toEqual(['set "void": upgrade: the body piece is no piece of the set']);
    expect(upgraded({ pieces: [] })).toEqual(['set "void": upgrade: pieces must be a list']);
    expect(upgraded({ label: '' })).toEqual(['set "void": upgrade: needs a label']);
    expect(upgraded({ page: 'Void' })).toEqual(['set "void": upgrade: its page is not among the pages quoted']);
    expect(upgraded({ effect: { any: 'More.' } })).toEqual(['set "void": upgrade: the effect must hold byClass with a sentence for a class it adds to']);
    expect(upgraded({ effect: { byClass: { ranged: 'An additional damage boost of 3% to the Ranged set.' } } })[0]).toBe('set "void": the figure "3%" of an effect line is in no quote');
    // A figure the wiki does not give: 12% where the page says 10%.
    expect(check(doctor('obsidian', { effect: { any: 'When the full set of obsidian armour is worn, a 12% damage and accuracy bonus is applied to obsidian melee weapons.' } }))).toEqual([
      'set "obsidian": the figure "12%" of an effect line is in no quote',
      'set "obsidian": an effect line has a figure in no quote, so the set cannot say validated: true',
    ]);
    // Without the pages the figures are still held to the quotes.
    expect(check(doctor('obsidian', { effect: { any: 'A 12% bonus.' } }), { pages: null })[0]).toBe('set "obsidian": the figure "12%" of an effect line is in no quote');
    expect(check(doctor('obsidian', { evidence: [{ page: 'Obsidian armour', quote: 'When the full set of obsidian armour is worn, a 10% damage and accuracy bonus is applied to every weapon' }] }))).toEqual([
      'set "obsidian": the page "Obsidian armour" does not hold the quote given for it',
      'set "obsidian": a quote does not hold, so the set cannot say validated: true',
    ]);
    expect(check(doctor('obsidian', { evidence: [{ page: 'Obsidian armor', quote: 'a 10% damage' }], source: [`${WIKI}Obsidian_armor`] }))).toEqual([
      'set "obsidian": the page "Obsidian armor" is not saved',
      'set "obsidian": a quote does not hold, so the set cannot say validated: true',
    ]);
    expect(check(doctor('justiciar', { evidence: [] }))).toEqual(['set "justiciar": validated is true without a quote']);
    // A set whose quotes all hold must say so.
    expect(check(doctor('justiciar', { validated: false }))).toEqual(['set "justiciar": every quote holds and every figure is in one, so the set must say validated: true']);
    expect(check(doctor('justiciar', { validated: false }), { pages: null })).toEqual([]);

    // The gate set and its condition row (row 5 asks for crystal).
    expect(check(doctor('crystal', { pieces: [...sets.crystal.pieces, { slot: 'feet', anyOf: ['Rune boots'] }] }))).toEqual([
      'set "crystal": "Rune boots" is in no row with the condition setComplete crystal',
    ]);
    expect(check(doctor('crystal', { pieces: sets.crystal.pieces.slice(0, 2) }))).toEqual(['row 5: "Crystal legs" is no piece of the set "crystal"']);
    const asking = (setId) => ({ ...itemConditions, rows: itemConditions.rows.map((row) => (row.id === 7 ? { ...row, condition: { t: 'setComplete', set: setId } } : row)) });
    expect(check(equipmentSets, { conditions: asking('justiciar') })).toEqual([
      'row 7: asks for the bonus set "justiciar"; a condition row asks only for a gate set',
      'set "shayzien5": no row has the condition setComplete shayzien5',
    ]);
    expect(check(equipmentSets, { conditions: asking('elite') })).toEqual([
      'row 7: the sets table has no set "elite"',
      'set "shayzien5": no row has the condition setComplete shayzien5',
    ]);
    expect(check(doctor('dharok', { withAliases: true }))).toEqual(['set "dharok": withAliases must be false, as row 6 says']);
  });

  it('equipmentSets: a piece needs a slot and one kind of names, and the Void helm one list for each class', () => {
    // The checks of a piece that validateItemConditions made of its sets block until task 5.
    const { sets } = equipmentSets;
    const [gloves, top, robe, helm] = sets.void.pieces;
    const withHelm = (piece) => check(doctor('void', { pieces: [gloves, top, robe, piece] }));
    const byClass = 'set "void": byClass belongs to a head piece and takes a list of names for melee, ranged and magic';

    expect(withHelm(helm)).toEqual([]);
    expect(withHelm({ slot: 'head', byClass: { melee: ['Void melee helm'], ranged: ['Void ranger helm'] } })[0]).toBe(byClass);
    expect(withHelm({ slot: 'head', byClass: { ...helm.byClass, mixed: ['Void mage helm'] } })[0]).toBe(byClass);
    expect(check(doctor('crystal', { pieces: [{ slot: 'head' }, ...sets.crystal.pieces.slice(1)] }))[0]).toBe('set "crystal": a piece needs a slot and exactly one of anyOf and byClass');
    expect(check(doctor('crystal', { pieces: [{ slot: 'head', anyOf: ['Crystal helm'], byClass: helm.byClass }, ...sets.crystal.pieces.slice(1)] }))[0]).toBe('set "crystal": a piece needs a slot and exactly one of anyOf and byClass');
    expect(check(doctor('justiciar', { pieces: [] }))[0]).toBe('set "justiciar": pieces must be a list');
  });

  it('equipmentSets: the shape of the table and of a set', () => {
    expect(validateEquipmentSets(null, { equipment: equipment(), aliases: aliases() })).toEqual(['the table is not an object']);
    expect(check({ ...equipmentSets, generatedAt: '16 October' })).toEqual(['generatedAt is not a date (YYYY-MM-DD)']);
    expect(check({ ...equipmentSets, sets: [] })).toEqual(['sets must be an object of sets by id']);
    const { eclipseMoon, ...thirteen } = equipmentSets.sets;
    expect(check({ ...equipmentSets, sets: { ...thirteen, inquisitor: eclipseMoon } })).toEqual([
      `sets: the set ids must be exactly ${IDS.join(', ')}`,
    ]);
    expect(check(doctor('verac', { label: '', tabLabel: 3 }))).toEqual(['set "verac": needs a label', 'set "verac": needs a tabLabel']);
    expect(check(doctor('verac', { kind: 'free' }))).toEqual(['set "verac": the kind must be gate or bonus']);
    expect(check(doctor('verac', { styles: ['melee', 'prayer'] }))).toEqual(['set "verac": styles must be a list of melee, ranged and magic, each once']);
    expect(check(doctor('verac', { clashes: [] }))).toEqual(['set "verac": clashes must be ["taskHeadgear"], as the set has a head piece']);
    expect(check(doctor('verac', { brokenCounts: 'no' }))).toEqual(['set "verac": brokenCounts must be true or false']);
    expect(check(doctor('verac', { effect: { melee: 'Defiler.' } }))).toEqual([
      'set "verac": the effect must hold the sentence any, or byClass with a sentence for melee, ranged and magic',
    ]);
    expect(check(doctor('verac', { effect: { any: 'Defiler: Attacks have a 25% chance of ignoring any armour' } }))).toEqual([
      'set "verac": an effect line must be a sentence that ends with a full stop',
    ]);
    expect(check(doctor('verac', { source: 'Barrows equipment' }))).toEqual(['set "verac": the source is not a list of pages of oldschool.runescape.wiki']);
    expect(check(doctor('verac', { source: [`${WIKI}Barrows_equipment`] }))).toEqual(['set "verac": the quoted page "Amulet of the Damned" is not among the sources']);
    // Without the flag an ornamented copy would escape the set: the alias file sends 23235, the
    // Tzhaar-ket-om (t), to the obsidian maul.
    expect(aliases()['23235']).toBe(6528);
    expect(check(doctor('obsidian', { withAliases: false }))).toEqual(['set "obsidian": the alias file sends 23235 to "Tzhaar-ket-om", so the set must say withAliases']);
  });

  it('equipmentSets: every piece name resolves to ids in the slices, and the void body group holds the seven copies of each top', () => {
    const names = IDS.flatMap((id) => {
      const set = equipmentSets.sets[id];
      return [...set.pieces.flatMap(namesOf), ...(set.companion?.anyOf ?? []), ...(set.enhancer?.anyOf ?? [])];
    });
    for (const name of names) expect(index().equipmentIdsOfName(name).length, name).toBeGreaterThan(0);

    // The void set as the condition index resolves a set: by the names, their aliases (the set
    // says withAliases, as its row 4 does) and the copies of their item pages. ids.txt of the scout
    // lists seven copies of each top: Elite void top 13072, (broken) 20467, (l) 24178, (or) 26469,
    // (l)(or) 27003, and the page copies without a row (l) (broken) 33480 and (l) (mangled) 33482;
    // Void knight top 8839, 20465, 24177, 26463, 27000, 33476 and 33478.
    const { sets } = buildConditionIndex(itemConditions, index(), { ...equipmentSets, sets: { void: equipmentSets.sets.void } });
    const body = sets.void.pieces.find((piece) => piece.slot === 'body');
    expect(body.names).toEqual(['Elite void top', 'Void knight top']);
    expect(body.ids).toEqual([8839, 13072, 20465, 20467, 24177, 24178, 26463, 26469, 27000, 27003, 33476, 33478, 33480, 33482]);
  });

  it('equipmentSets: no set of Inquisitor\'s, Virtus, Bloodbark, Torva, Oathplate or Sunfire fanatic', () => {
    // Their bonus is per piece, or they have no set effect (D12).
    const names = IDS.flatMap((id) => equipmentSets.sets[id].pieces.flatMap(namesOf));
    for (const family of ["Inquisitor's", 'Virtus', 'Bloodbark', 'Torva', 'Oathplate', 'Sunfire fanatic']) {
      expect(names.filter((name) => name.startsWith(family)), family).toEqual([]);
    }
    expect(IDS.some((id) => /inquisitor|virtus|bloodbark|torva|oathplate|sunfire/i.test(id))).toBe(false);
  });
});
