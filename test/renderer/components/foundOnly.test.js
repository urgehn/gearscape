// Found only: what "From my bank" draws of a wiki inventory (amendment 10.6). The inventories here
// are written by hand in the shape the main process sends (InventoryResult of
// shared/setup/inventory.js), so each case shows one rule.
import { describe, expect, it } from 'vitest';
import { foundOnly } from '../../../src/renderer/components/foundOnly.js';
import { invPanel } from '../../../src/renderer/components/invPanel.js';
import { inventoryGrid } from '../../../src/renderer/components/inventoryGrid.js';
import { toString } from '../../../src/renderer/html.js';
import { reason } from '../../../src/shared/setup/reasons.js';

const item = (wikiName, id) => ({ wikiName, kind: 'item', id, image: `${wikiName.replaceAll(' ', '_')}.png` });
const PRAYER_4 = item('Prayer potion(4)', 2434);
const PRAYER_3 = item('Prayer potion(3)', 139);
const DIVINE = item('Divine rune pouch', 27281);
const POUCH = item('Rune pouch', 12791);

// One cell of the wiki's own item, filled by the bank.
function cell(ref, { status = 'owned', held = 1, heldAs = null, reasonOf = reason('INV_WIKI', { have: 1, need: 1 }) } = {}) {
  return { raw: ref.wikiName, ref, cls: null, clsText: null, qty: null, noted: false, need: 1, have: 1, status, chosen: null, reason: reasonOf, warning: null, held, heldAs };
}
function inventory(cells, lines = []) {
  return { label: 'Inventory 1', source: 'wiki', orient: 'v', annotated: true, why: null, cells: [...cells, ...Array(28 - cells.length).fill(null)], overflow: [], lines, runePouch: null, notFound: [] };
}
const panel = (shown) => toString(invPanel(shown, 0, 'inv0'));
const grid = (shown) => toString(inventoryGrid(shown, 0));

describe('foundOnly', () => {
  it('draws a cell as the item the bank fills it with: the dose held, the pouch held', () => {
    const dose = reason('INV_DOSE', { wikiItem: 'Prayer potion(4)', found: 'Prayer potion(3)' });
    const pouch = reason('INV_DOSE', { wikiItem: 'Divine rune pouch', found: 'Rune pouch' });
    const given = inventory(
      [
        cell(PRAYER_4, { status: 'otherDose', reasonOf: dose }),
        cell(PRAYER_4, { status: 'otherDose', heldAs: PRAYER_3, reasonOf: dose }),
        cell(DIVINE, { status: 'partial', heldAs: POUCH, reasonOf: pouch }),
      ],
      [
        { ref: PRAYER_4, clsText: null, need: 2, have: 2, status: 'otherDose', reason: dose, heldAs: null },
        { ref: DIVINE, clsText: null, need: 1, have: 1, status: 'partial', reason: pouch, heldAs: POUCH },
      ],
    );
    const shown = foundOnly(given);

    // The first cell took the wiki's own dose and is drawn as it; the second the other dose; the
    // pouch the plain pouch the bank holds. The marks stay: they say what the wiki asked for.
    expect(shown.cells.slice(0, 3).map((each) => each.chosen)).toEqual([null, PRAYER_3, POUCH]);
    expect(shown.cells[2].status).toBe('partial');
    expect(shown.lines.map((line) => line.ref)).toEqual([PRAYER_4, POUCH]);
    // Both presentations draw what the bank holds, and never the pouch it does not.
    for (const markup of [panel(shown), grid(shown)]) {
      expect(markup).toContain('alt="Rune pouch"');
      expect(markup).toContain('alt="Prayer potion(3)"');
      expect(markup).not.toContain('Divine rune pouch"');
    }
    expect(grid(shown)).not.toContain('<span class="inv-name">Divine rune pouch</span>');
    // The inventory it was given is as it was.
    expect(given.cells[2].chosen).toBeNull();
  });

  it("foundOnly: a stand-in's line is kept, named by its chosen item", () => {
    // The set alternative plan, 5.1: the wiki's Scorching bow is not found, and the Toxic blowpipe
    // the page's Ranged table wears stands in. The bow stays among what was not found, and the
    // stand-in keeps its line, named by the item that stands in. A consumable substitute of which
    // the bank fills no cell is among what was not found too, and has no line.
    const BOW = item('Scorching bow', 29591);
    const PIPE = item('Toxic blowpipe', 12926);
    const MANTA = item('Manta ray', 391);
    const role = reason('INV_SWITCH_ROLE', { wikiItem: 'Scorching bow', chosen: 'Toxic blowpipe', kind: 'listed', slot: 'weapon', cls: 'ranged', variant: 'Ranged' });
    const swapped = reason('INV_SUB_CLASS', { wikiItem: 'Manta ray', chosen: 'Shark', clsText: 'food' });
    const stood = {
      ...cell(BOW, { status: 'substitute', reasonOf: role }),
      have: 0,
      chosen: PIPE,
      standIn: { kind: 'listed', variantId: 'Abyssal Sire/Strategies#g2', slot: 'weapon', cls: 'ranged', ownedId: 12926 },
    };
    const manta = { ...cell(MANTA, { status: 'substitute', held: 0, reasonOf: swapped }), have: 0, chosen: item('Shark', 385) };
    const given = {
      ...inventory(
        [stood, manta],
        [
          { ref: BOW, clsText: null, need: 1, have: 0, status: 'substitute', reason: role, heldAs: null },
          { ref: MANTA, clsText: null, need: 1, have: 0, status: 'substitute', reason: swapped, heldAs: null },
        ],
      ),
      notFound: [
        { ref: BOW, clsText: null, raw: 'Scorching bow', need: 1, price: 50000000, tradeable: true, inPouch: false },
        { ref: MANTA, clsText: null, raw: 'Manta ray', need: 1, price: 1500, tradeable: true, inPouch: false },
      ],
    };
    const shown = foundOnly(given);

    expect(shown.cells[0]).toMatchObject({ chosen: PIPE, have: null, need: null, standIn: given.cells[0].standIn });
    expect(shown.cells[1]).toBeNull();
    expect(shown.lines).toEqual([{ ref: PIPE, clsText: null, need: null, have: null, status: 'substitute', reason: role, heldAs: null }]);
    // Both presentations draw the stand-in with its own icon, never the wiki's bow.
    for (const markup of [panel(shown), grid(shown)]) {
      expect(markup).toContain('alt="Toxic blowpipe"');
      expect(markup).not.toContain('alt="Scorching bow"');
    }
  });

  it('foundOnly: a switch GearScape adds is drawn as a found item, with its mark and its line', () => {
    // The set alternative plan, D28: "Void with switches" adds the weapon the Ranged table wears, in
    // front of the wiki's grid; the bank holds the copy it took, so the cell is filled.
    const BOW = item('Armadyl crossbow', 11785);
    const style = reason('INV_SWITCH_STYLE', { item: 'Armadyl crossbow', part: 'weapon', style: 'ranged', variant: 'Ranged' });
    const added = {
      ...cell(BOW, { status: 'switch', reasonOf: style }),
      raw: null,
      qty: 1,
      switchOf: { cls: 'ranged', part: 'weapon', variantId: 'Synthetic#g1', variantLabel: 'Ranged', ownedId: 11785 },
    };
    const given = inventory([added], [{ ref: BOW, clsText: null, need: 1, have: 1, status: 'switch', reason: style, heldAs: null }]);
    const shown = foundOnly(given);

    expect(shown.cells[0]).toEqual(added);
    expect(shown.lines).toEqual(given.lines);
    expect(panel(shown)).toContain('<div class="inv-slot inv-switch" data-tip="tip-inv0-0">');
    expect(panel(shown)).toContain('<span class="inv-mark" aria-hidden="true">+</span>');
    expect(panel(shown)).toContain('<span class="tip-state tip-state-other">switch</span>');
    expect(grid(shown)).toContain('<span class="inv-mark" role="img" aria-label="switch">+</span>');
    expect(grid(shown)).toContain('<li class="inv-line inv-switch">');
  });

  it('"Recommended (wiki)" draws the item the wiki names', () => {
    const markup = panel(inventory([cell(DIVINE, { status: 'partial', heldAs: POUCH })]));
    expect(markup).toContain('alt="Divine rune pouch"');
    expect(markup).not.toContain('alt="Rune pouch"');
  });
});
