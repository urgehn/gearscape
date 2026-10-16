// The inventory family of wiki templates (amendment 5.2 to 5.5): {{Inventory}}, {{Rune pouch}},
// {{Equipment}} and {{Loadout}}. Each parser takes a template as findTemplates() returns it.
import { describe, expect, it } from 'vitest';
import {
  parseEquipment,
  parseInvCell,
  parseInventory,
  parseLoadout,
  parseRunePouch,
} from '../../../src/shared/setup/invTemplates.js';
import { findTemplates, stripInert } from '../../../src/shared/setup/wikitext.js';
import { GOLDEN, rawPage } from './data.js';

// The templates of one name on a golden page, in page order.
const templatesOf = (title, name) => findTemplates(stripInert(rawPage(title).content), name);
const template = (source) => findTemplates(source, ['Inventory', 'Rune pouch', 'Equipment', 'Loadout'])[0];

// A cell that names one item and nothing else.
const plain = (name) => ({ raw: name, kind: 'item', wikiName: name, anchor: null, noted: false, qty: null, cls: null, clsNames: [] });
const wikiNames = (cells) => cells.map((cell) => cell?.wikiName ?? null);

describe('invCell', () => {
  it('the four real cells of §5.2', () => {
    expect(parseInvCell('Extended anti-venom+')).toEqual(plain('Extended anti-venom+'));
    expect(parseInvCell('Death rune\\1000')).toEqual({ ...plain('Death rune'), raw: 'Death rune\\1000', qty: 1000 });
    expect(parseInvCell('Superior dragon bones\\500;n')).toEqual({
      ...plain('Superior dragon bones'),
      raw: 'Superior dragon bones\\500;n',
      qty: 500,
      noted: true,
    });
    expect(parseInvCell('Dragon dagger(p++);Dragon dagger#Poison++')).toEqual({
      ...plain('Dragon dagger(p++)'),
      raw: 'Dragon dagger(p++);Dragon dagger#Poison++',
      anchor: 'Dragon dagger#Poison++',
    });
  });

  it('";n" and "\\amount" in either order', () => {
    const noted = { wikiName: 'Antidote++', qty: 50, noted: true, anchor: null };

    expect(parseInvCell('Antidote++\\50;n')).toMatchObject(noted);
    expect(parseInvCell('Antidote++;n\\50')).toMatchObject(noted);
    expect(parseInvCell('Uncut diamond;n')).toMatchObject({ wikiName: 'Uncut diamond', qty: null, noted: true });
    // With the page anchor as well, in any place.
    expect(parseInvCell('Dragon dagger(p++);Dragon dagger#Poison++;n\\5')).toMatchObject({
      wikiName: 'Dragon dagger(p++)',
      anchor: 'Dragon dagger#Poison++',
      noted: true,
      qty: 5,
    });
    expect(parseInvCell('Dragon dagger(p++)\\5;n;Dragon dagger#Poison++')).toMatchObject({ anchor: 'Dragon dagger#Poison++', noted: true, qty: 5 });
    // A stack of coins is named by its picture.
    expect(parseInvCell('Coins 10000\\25000')).toMatchObject({ wikiName: 'Coins 10000', qty: 25000 });
  });

  it('an amount that is no whole number is unknown, not zero', () => {
    expect(parseInvCell('Death rune\\lots')).toMatchObject({ kind: 'item', wikiName: 'Death rune', qty: null });
    expect(parseInvCell('Death rune\\')).toMatchObject({ wikiName: 'Death rune', qty: null });
    expect(parseInvCell('Death rune\\1,000')).toMatchObject({ wikiName: 'Death rune', qty: 1000 });
    expect(parseInvCell('Death rune\\0')).toMatchObject({ wikiName: 'Death rune', qty: 0 });
  });

  it('underscores', () => {
    expect(parseInvCell('Armadyl_brew(4)')).toEqual({ ...plain('Armadyl brew(4)'), raw: 'Armadyl_brew(4)' });
    expect(parseInvCell('  Toxic  blowpipe ')).toEqual({ ...plain('Toxic blowpipe'), raw: 'Toxic  blowpipe' });
    expect(parseInvCell('Dragon_dagger(p++);Dragon_dagger#Poison++').anchor).toBe('Dragon dagger#Poison++');
  });

  it('{{Cheap food}} and {{Cheap prayer}} are class cells', () => {
    expect(parseInvCell('{{Cheap food}}')).toEqual({
      raw: '{{Cheap food}}',
      kind: 'class',
      wikiName: null,
      anchor: null,
      noted: false,
      qty: null,
      cls: 'food',
      clsNames: [],
    });
    expect(parseInvCell('{{cheap_prayer}}')).toMatchObject({ kind: 'class', cls: 'prayerRestore', wikiName: null, clsNames: [] });
  });

  it('{{MinPrice|format=item|link=n|A|B}} lists A and B', () => {
    expect(parseInvCell('{{MinPrice|format=item|link=n|Manta ray|Tuna_potato||Anglerfish}}')).toEqual({
      raw: '{{MinPrice|format=item|link=n|Manta ray|Tuna_potato||Anglerfish}}',
      kind: 'class',
      wikiName: null,
      anchor: null,
      noted: false,
      qty: null,
      cls: null,
      clsNames: ['Manta ray', 'Tuna potato', 'Anglerfish'],
    });
    // Without any item it stands for nothing.
    expect(parseInvCell('{{MinPrice|format=item}}')).toMatchObject({ kind: 'unresolved', cls: null, clsNames: [] });
  });

  it('another template is unresolved', () => {
    const unresolved = { kind: 'unresolved', wikiName: null, anchor: null, noted: false, qty: null, cls: null, clsNames: [] };

    expect(parseInvCell('{{plink|Shark}}')).toEqual({ raw: '{{plink|Shark}}', ...unresolved });
    // Also next to a name or a class: the cell is no longer one thing.
    expect(parseInvCell('Shark {{efn|or any food}}')).toMatchObject(unresolved);
    expect(parseInvCell('{{Cheap food}} or {{Cheap prayer}}')).toMatchObject(unresolved);
    expect(parseInvCell('{{Cheap food')).toMatchObject(unresolved);
    // A value that names nothing.
    expect(parseInvCell(';n')).toMatchObject(unresolved);
    expect(parseInvCell('\\500')).toMatchObject(unresolved);
  });

  it('[[X]] is X', () => {
    expect(parseInvCell('[[Reagent pouch]]')).toEqual({ ...plain('Reagent pouch'), raw: '[[Reagent pouch]]' });
    expect(parseInvCell('[[Rune pouch|pouch]]\\1')).toMatchObject({ kind: 'item', wikiName: 'Rune pouch', qty: 1 });
  });

  it('a blank value is null', () => {
    for (const value of ['', '   ', '\n', undefined, null, 5]) expect(parseInvCell(value), String(value)).toBeNull();
  });

  it('a hostile name comes out as text without tags', () => {
    expect(parseInvCell('<script>alert(1)</script>Shark')).toMatchObject({ kind: 'item', wikiName: 'alert(1)Shark' });
  });
});

describe('inventory', () => {
  const ITEMS = Array.from({ length: 28 }, (_, i) => (i % 5 === 3 ? '' : `Item ${i + 1}`));
  const positional = `{{Inventory|${ITEMS.join('|')}}}`;
  const numbered = `{{Inventory\n|align = right\n${ITEMS.map((name, i) => `|${i + 1} = ${name}`).join('\n')}\n}}`;

  it('positional and numbered forms give the same 28 cells', () => {
    const fromPositional = parseInventory(template(positional));

    expect(fromPositional).toEqual(parseInventory(template(numbered)));
    expect(fromPositional.cells).toHaveLength(28);
    expect(fromPositional.overflow).toEqual([]);
    expect(fromPositional.cells[0]).toEqual(plain('Item 1'));
    // An empty parameter is an empty slot: every fifth from the fourth on.
    expect(fromPositional.cells.map((cell, i) => (cell === null ? i + 1 : 0)).filter(Boolean)).toEqual([4, 9, 14, 19, 24]);
    expect(wikiNames(fromPositional.cells)[27]).toBe('Item 28');
  });

  it('a short list leaves the other slots empty', () => {
    const { cells, overflow } = parseInventory(template('{{Inventory|Shark||Rope|24=Rune pouch}}'));

    expect(cells).toHaveLength(28);
    expect(cells.flatMap((cell, i) => (cell ? [[i + 1, cell.wikiName]] : []))).toEqual([[1, 'Shark'], [3, 'Rope'], [24, 'Rune pouch']]);
    expect(overflow).toEqual([]);
  });

  it('positional and numbered parameters of one template fill their own slots', () => {
    // The shape of an inventory on Shooting Stars: a positional value after the numbered ones.
    const { cells } = parseInventory(template('{{Inventory\n|align = right|Dramen staff|Chronicle\n|25 = Coins\n|28 = Rune pouch|Gem sack\n}}'));

    expect(cells.flatMap((cell, i) => (cell ? [[i + 1, cell.wikiName]] : []))).toEqual([
      [1, 'Dramen staff'],
      [2, 'Chronicle'],
      [3, 'Gem sack'],
      [25, 'Coins'],
      [28, 'Rune pouch'],
    ]);
    // Where both name a slot, the numbered one is taken unless it is empty.
    expect(wikiNames(parseInventory(template('{{Inventory|Shark|Rope|1=Lobster|2=}}')).cells).slice(0, 2)).toEqual(['Lobster', 'Rope']);
  });

  it('a key 29 with a value goes to overflow and nothing throws', () => {
    // The first {{Inventory}} of Chambers of Xeric/Strategies ends with "|\n}}": a 29th
    // parameter without a value. It is dropped.
    const [first, , , , fifth] = templatesOf('Chambers of Xeric/Strategies', 'Inventory');
    expect(first.positional).toHaveLength(29);
    expect(first.positional[28]).toBe('');
    const inventory = parseInventory(first);
    expect(inventory.cells).toHaveLength(28);
    expect(inventory.cells.every((cell) => cell?.kind === 'item')).toBe(true);
    expect(wikiNames(inventory.cells).slice(0, 4)).toEqual(['Dragon crossbow', "Ava's accumulator", 'Trident of the Swamp', 'occult necklace']);
    expect(wikiNames(inventory.cells)[27]).toBe('Ranging potion(4)');
    expect(inventory.overflow).toEqual([]);
    expect(parseInventory(fifth)).toMatchObject({ overflow: [] });

    // With a value it is kept, in order (the shape of Phantom Muspah and of Chaos Temple).
    const full = Array.from({ length: 28 }, () => 'Shark').join('|');
    expect(parseInventory(template(`{{Inventory|${full}|Divine rune pouch}}`)).overflow).toEqual([plain('Divine rune pouch')]);
    const over = parseInventory(template(`{{Inventory|${full}|Dragon bones||Dragon bones\\5|32=Rope|30=Hammer}}`));
    expect(over.cells).toHaveLength(28);
    expect(over.overflow.map((cell) => [cell.wikiName, cell.qty])).toEqual([['Dragon bones', null], ['Hammer', null], ['Dragon bones', 5], ['Rope', null]]);
    // In slot order, however the wiki ordered the parameters.
    expect(wikiNames(parseInventory(template('{{Inventory|32=Rope|1=Shark|29=Hammer}}')).overflow)).toEqual(['Hammer', 'Rope']);
  });

  it('never throws on a template', () => {
    const empty = { orient: 'v', cells: Array.from({ length: 28 }, () => null), overflow: [] };

    for (const broken of [undefined, null, {}, { named: null, positional: 'x' }, { named: { 1: 5, orient: 7 }, positional: [null, {}] }]) {
      expect(parseInventory(broken)).toEqual(empty);
    }
    expect(parseInventory(template('{{Inventory}}'))).toEqual(empty);
    // A value that is no text takes no slot away from one that is.
    expect(wikiNames(parseInventory({ named: { 1: 5 }, positional: ['Shark'] }).cells)[0]).toBe('Shark');
  });

  it('"5link" is ignored', () => {
    const inventory = parseInventory(template('{{Inventory|5=Prayer potion(4)|5link=Prayer potion|29link=Shark|orientation=h}}'));

    expect(inventory.cells.filter(Boolean)).toEqual([plain('Prayer potion(4)')]);
    expect(inventory.overflow).toEqual([]);
    expect(inventory.orient).toBe('v');
  });

  it('orient h', () => {
    expect(parseInventory(template('{{Inventory|orient=h|Shark}}')).orient).toBe('h');
    expect(parseInventory(template('{{Inventory|orient = H |Shark}}')).orient).toBe('h');
    expect(parseInventory(template('{{Inventory|orient=v|Shark}}')).orient).toBe('v');
    expect(parseInventory(template('{{Inventory|Shark}}')).orient).toBe('v');
  });

  it('the Vorkath inventories: class cells among items', () => {
    const [crossbow] = templatesOf('Vorkath/Strategies', 'Inventory').map(parseInventory);

    // Slots 6 to 8 are {{Cheap prayer}}, 10 to 14 {{Cheap food}}; see the fixture page.
    expect(crossbow.cells.map((cell) => cell.cls ?? '-').join(' ')).toBe(
      '- - - - - prayerRestore prayerRestore prayerRestore - food food food food food - - - - - - - - - - - - - -',
    );
    expect(wikiNames(crossbow.cells).slice(0, 5)).toEqual([
      'Diamond dragon bolts (e)',
      'Divine ranging potion(3)',
      'Extended super antifire(2)',
      'Extended anti-venom+',
      'Zaryte crossbow',
    ]);
  });

  it('every inventory of the golden pages parses into 28 cells', () => {
    const inventories = GOLDEN.flatMap((title) => templatesOf(title, 'Inventory').map(parseInventory));

    // 6 + 4 + 4 + 5 + 2 + 0 + 3 + 2 + 0 + 0 + 5 + 13 + 1; see TEMPLATE_COUNTS in fixtures.test.js.
    expect(inventories).toHaveLength(45);
    for (const inventory of inventories) {
      expect(inventory.cells).toHaveLength(28);
      expect(inventory.overflow).toEqual([]);
      expect(inventory.cells.some((cell) => cell !== null)).toBe(true);
      expect(inventory.cells.every((cell) => cell === null || cell.kind !== 'unresolved')).toBe(true);
    }
  });
});

describe('runePouch', () => {
  it('three runes, and a fourth makes it divine', () => {
    const [vorkath] = templatesOf('Vorkath/Strategies', 'Rune pouch');

    expect(parseRunePouch(vorkath)).toEqual({
      runes: [{ wikiName: 'Law rune', qty: null }, { wikiName: 'Dust rune', qty: null }, { wikiName: 'Chaos rune', qty: null }],
      divine: false,
    });
    expect(parseRunePouch(template('{{Rune pouch|align=right|Fire rune|Blood rune|Cosmic rune|Soul rune}}'))).toEqual({
      runes: ['Fire rune', 'Blood rune', 'Cosmic rune', 'Soul rune'].map((wikiName) => ({ wikiName, qty: null })),
      divine: true,
    });
    // A fourth parameter without a value is no fourth rune; a fifth is none at all.
    expect(parseRunePouch(template('{{Rune pouch|Fire rune|Blood rune|Cosmic rune||Soul rune}}'))).toMatchObject({ divine: false });
    expect(parseRunePouch(template('{{Rune pouch|Fire rune|Blood rune|Cosmic rune||Soul rune}}')).runes).toHaveLength(3);
    // The fourth slot is what counts, also when an earlier one is empty.
    expect(parseRunePouch(template('{{Rune pouch|1=Fire rune|2=|4=Soul rune}}'))).toEqual({
      runes: [{ wikiName: 'Fire rune', qty: null }, { wikiName: 'Soul rune', qty: null }],
      divine: true,
    });
  });

  it('amounts', () => {
    // The first pouch of Inferno/Strategies.
    const [inferno] = templatesOf('Inferno/Strategies', 'Rune pouch');

    expect(parseRunePouch(inferno)).toEqual({
      runes: [
        { wikiName: 'Soul rune', qty: 2000 },
        { wikiName: 'Blood rune', qty: 8000 },
        { wikiName: 'Death rune', qty: 8000 },
        { wikiName: 'Water rune', qty: 8000 },
      ],
      divine: true,
    });
    expect(parseRunePouch(template('{{Rune pouch|Law_rune\\1000|Dust rune\\many}}')).runes).toEqual([
      { wikiName: 'Law rune', qty: 1000 },
      { wikiName: 'Dust rune', qty: null },
    ]);
  });

  it('a pouch without runes, or no template at all, is an empty pouch', () => {
    expect(parseRunePouch(template('{{Rune pouch|align=right}}'))).toEqual({ runes: [], divine: false });
    expect(parseRunePouch(undefined)).toEqual({ runes: [], divine: false });
    // Something that names no rune is left out.
    expect(parseRunePouch(template('{{Rune pouch|{{Cheap food}}|Fire rune}}')).runes).toEqual([{ wikiName: 'Fire rune', qty: null }]);
  });
});

describe('equipment', () => {
  it('torso, gloves and boots are renamed; ";g" is dropped; ammoquantity is read', () => {
    const { worn } = parseEquipment(template([
      '{{Equipment|align = right|buttons = No|caption = Ranged setup',
      '|head = Void ranger helm',
      '|cape = Max cape;g',
      '|neck = Salve amulet(ei)',
      '|ammo = Ruby dragon bolts (e)|ammoquantity = 500',
      '|ammo2 = Dragon_dart|ammo2quantity = 2,000',
      '|weapon = Dragon dagger(p++);Dragon dagger#Poison++;g|weaponquantity = lots',
      '|torso = Elite void top',
      '|legs = Elite void robe',
      '|shield = ',
      '|gloves = Void knight gloves',
      '|boots = Avernic treads (max)',
      '|ring = [[Lightbearer]]',
      '}}',
    ].join('\n')));

    expect(worn).toEqual({
      head: { wikiName: 'Void ranger helm', anchor: null, qty: null },
      cape: { wikiName: 'Max cape', anchor: null, qty: null },
      neck: { wikiName: 'Salve amulet(ei)', anchor: null, qty: null },
      ammo: { wikiName: 'Ruby dragon bolts (e)', anchor: null, qty: 500 },
      ammo2: { wikiName: 'Dragon dart', anchor: null, qty: 2000 },
      weapon: { wikiName: 'Dragon dagger(p++)', anchor: 'Dragon dagger#Poison++', qty: null },
      body: { wikiName: 'Elite void top', anchor: null, qty: null },
      legs: { wikiName: 'Elite void robe', anchor: null, qty: null },
      hands: { wikiName: 'Void knight gloves', anchor: null, qty: null },
      feet: { wikiName: 'Avernic treads (max)', anchor: null, qty: null },
      ring: { wikiName: 'Lightbearer', anchor: null, qty: null },
    });
  });

  it('the names body, hands and feet are not the template\'s and are not read', () => {
    expect(parseEquipment(template('{{Equipment|body=Torva platebody|hands=Barrows gloves|feet=Dragon boots|head=Torva full helm}}')).worn).toEqual({
      head: { wikiName: 'Torva full helm', anchor: null, qty: null },
    });
  });

  it('a slot that names no item is left out, and nothing throws', () => {
    expect(parseEquipment(template('{{Equipment|head={{plink|Coif}}|cape=|neck=;g|ring=Ring of recoil {{efn|or any ring}}}}'))).toEqual({ worn: {} });
    for (const broken of [undefined, null, {}, { named: null }]) expect(parseEquipment(broken)).toEqual({ worn: {} });
  });

  it('the three worn sets of Vorkath', () => {
    const sets = templatesOf('Vorkath/Strategies', 'Equipment').map((equipment) => parseEquipment(equipment).worn);

    expect(sets.map((worn) => [worn.weapon.wikiName, worn.body.wikiName, worn.shield?.wikiName ?? null])).toEqual([
      ['Dragon hunter crossbow', 'Elite void top', 'Dragonfire ward'],
      // The blowpipe is two-handed: the wiki leaves the shield empty.
      ['Toxic blowpipe', "Ancient d'hide body", null],
      ['Dragon hunter lance', 'Torva platebody', 'Avernic defender'],
    ]);
    for (const worn of sets) expect(Object.keys(worn).every((slot) => !['torso', 'gloves', 'boots'].includes(slot))).toBe(true);
  });
});

describe('loadout', () => {
  it('the five loadouts of Zulrah/Strategies parse', () => {
    const loadouts = templatesOf('Zulrah/Strategies', 'Loadout').map(parseLoadout);

    expect(loadouts.map((loadout) => loadout.label)).toEqual([
      'Zulrah (max hybrid)',
      'Zulrah (hybrid)',
      'Zulrah (magic)',
      'Zulrah (ranged)',
      'Zulrah (melee)',
    ]);
    for (const loadout of loadouts) {
      expect(Object.keys(loadout), loadout.label).toEqual(['label', 'worn', 'inventory', 'runePouch']);
      expect(loadout.inventory.cells, loadout.label).toHaveLength(28);
      // All 28 slots are filled on this page.
      expect(loadout.inventory.cells.every((cell) => cell !== null && cell.kind !== 'unresolved'), loadout.label).toBe(true);
      expect(loadout.inventory).toMatchObject({ orient: 'v', overflow: [] });
      expect(loadout.runePouch.runes.length, loadout.label).toBeGreaterThanOrEqual(2);
    }

    const [maxHybrid, hybrid, , ranged, melee] = loadouts;
    expect(maxHybrid.worn).toEqual({
      head: { wikiName: 'Ancestral hat', anchor: null, qty: null },
      cape: { wikiName: 'Imbued Saradomin cape', anchor: null, qty: null },
      neck: { wikiName: 'Occult necklace', anchor: null, qty: null },
      ammo: { wikiName: "Rada's blessing 4", anchor: null, qty: null },
      ammo2: { wikiName: 'Seeking dragon arrow', anchor: null, qty: null },
      weapon: { wikiName: 'Eye of Ayak', anchor: null, qty: null },
      body: { wikiName: 'Ancestral robe top', anchor: null, qty: null },
      legs: { wikiName: 'Ancestral robe bottom', anchor: null, qty: null },
      shield: { wikiName: "Elidinis' ward (f)", anchor: null, qty: null },
      hands: { wikiName: 'Confliction gauntlets', anchor: null, qty: null },
      feet: { wikiName: 'Avernic treads (max)', anchor: null, qty: null },
      ring: { wikiName: 'Ring of suffering (ri)', anchor: null, qty: null },
    });
    expect(wikiNames(maxHybrid.inventory.cells).slice(0, 3)).toEqual(['Twisted bow', 'Masori body (f)', 'Masori chaps (f)']);
    expect(maxHybrid.inventory.cells[10]).toMatchObject({ kind: 'class', cls: 'food' });
    expect(maxHybrid.inventory.cells[19]).toMatchObject({ kind: 'class', cls: 'prayerRestore' });
    expect(maxHybrid.runePouch).toEqual({
      runes: [{ wikiName: 'Fire rune', qty: null }, { wikiName: 'Blood rune', qty: null }, { wikiName: 'Cosmic rune', qty: null }],
      divine: false,
    });
    // "rune3 =" without a value is no rune.
    expect(hybrid.runePouch).toEqual({ runes: [{ wikiName: 'Air rune', qty: null }, { wikiName: 'Blood rune', qty: null }], divine: false });
    // A fourth rune: the wiki assumes the divine pouch.
    expect(ranged.runePouch.divine).toBe(true);
    expect(melee.runePouch.runes.map((rune) => rune.wikiName)).toEqual(['Fire rune', 'Blood rune', 'Aether rune', 'Death rune']);
    // The wiki leaves the shield empty for a two-handed weapon.
    expect(ranged.worn.weapon.wikiName).toBe('Bow of Faerdhinen');
    expect(ranged.worn.shield).toBeUndefined();
  });

  it('spells and layout are ignored, and a loadout without runes has no pouch', () => {
    const loadout = parseLoadout(template([
      '{{Loadout|loadoutname = [[Ourania Altar|ZMI]] runs|loadouticon = Pure essence|align = right|display = stacked',
      '|weapon = Staff of air|ammoquantity = 5',
      '|Pure essence|Pure essence||Stamina potion(4)',
      '|spell1 = Ourania Teleport|spell2 = placeholder',
      '}}',
    ].join('\n')));

    expect(loadout).toEqual({
      label: 'ZMI runs',
      worn: { weapon: { wikiName: 'Staff of air', anchor: null, qty: null } },
      inventory: {
        orient: 'v',
        cells: [
          { raw: 'Pure essence', kind: 'item', wikiName: 'Pure essence', anchor: null, noted: false, qty: null, cls: null, clsNames: [] },
          { raw: 'Pure essence', kind: 'item', wikiName: 'Pure essence', anchor: null, noted: false, qty: null, cls: null, clsNames: [] },
          null,
          { raw: 'Stamina potion(4)', kind: 'item', wikiName: 'Stamina potion(4)', anchor: null, noted: false, qty: null, cls: null, clsNames: [] },
          ...Array.from({ length: 24 }, () => null),
        ],
        overflow: [],
      },
      runePouch: null,
    });
  });

  it('a loadout without a name has no label, and nothing throws', () => {
    expect(parseLoadout(template('{{Loadout|head=Coif|loadoutname= }}')).label).toBeNull();
    expect(parseLoadout(undefined)).toEqual({
      label: null,
      worn: {},
      inventory: { orient: 'v', cells: Array.from({ length: 28 }, () => null), overflow: [] },
      runePouch: null,
    });
  });
});
