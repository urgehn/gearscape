// The inventory as the wiki draws it in a setup (invPanel.js): the 28 slots with their pictures,
// the amount of a stack and the mark of what was found, and the rune pouch with its runes.
import { afterEach, describe, expect, it } from 'vitest';
import { invPanel, stackText } from '../../../src/renderer/components/invPanel.js';
import { setLive } from '../../../src/renderer/components/liveGear.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { formatNumber } from '../../../src/shared/format.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { HOSTILE, HOSTILE_ESCAPED, NOW, count, setupView, setupViewFor } from '../views/samples.js';

const IMAGES = 'https://oldschool.runescape.wiki/images/';
const draw = (inventory, key = 'inv') => toString(invPanel(inventory, NOW, key));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const sentencesIn = (markup) => [...markup.matchAll(/<span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);

// The slots of the grid, each from its opening tag on (a slot holds its card, and the card the
// next slot's start is not in).
const slotsIn = (markup) => {
  const grid = markup.slice(markup.indexOf('<div class="inv-pack '), markup.indexOf('<div class="inv-pouch-row">') === -1 ? undefined : markup.indexOf('<div class="inv-pouch-row">'));
  return grid.split('<div class="inv-slot').slice(1);
};

const vorkath = () => setupView('bank').result.inventories[0];

describe('stackText', () => {
  it('writes the amount of a stack as the game does', () => {
    expect([1, 250, 99999, 100000, 2500000, 9999999, 10000000, 2147483647].map(stackText)).toEqual(['1', '250', '99999', '100K', '2500K', '9999K', '10M', '2147M']);
  });

  it.each([[null], [undefined], [-1], [1.5], ['12']])('writes nothing for %j', (qty) => {
    expect(stackText(qty)).toBe('');
  });
});

describe('invPanel', () => {
  it('draws the 28 slots of the wiki, in its order, four across', () => {
    const inventory = vorkath();
    const markup = draw(inventory);

    expect(markup).toContain('<div class="inv-pack inv-pack-v">');
    expect(slotsIn(markup)).toHaveLength(28);
    // The stand-in the mid bank gives the wiki's Diamond dragon bolts (e), with its own icon.
    expect(slotsIn(markup)[0]).toContain(`src="${IMAGES}Diamond_bolts_(e)_5.png"`);
    expect(draw({ ...inventory, orient: 'h' })).toContain('<div class="inv-pack inv-pack-h">');
  });

  it('marks each slot with the status of its item, as the full list does', () => {
    const inventory = vorkath();
    const slots = slotsIn(draw(inventory));
    const CLASSES = { owned: 'inv-owned', partial: 'inv-partial', otherDose: 'inv-other-dose', substitute: 'inv-substitute', spare: 'inv-substitute', trip: 'inv-substitute', placeholder: 'inv-placeholder', missing: 'inv-missing', unresolved: 'inv-unresolved' };

    inventory.cells.forEach((cell, i) => {
      if (cell === null) {
        expect(slots[i]).toMatch(/^ inv-slot-empty"><\/div>/);
        return;
      }
      expect(slots[i], String(i)).toMatch(new RegExp(`^ ${CLASSES[cell.status]}[ "]`));
      expect(slots[i], String(i)).toContain('<span class="inv-mark" aria-hidden="true">');
    });
  });

  it('every item can take the focus and has a card with its name and its sentences', () => {
    const inventory = vorkath();
    const markup = draw(inventory);

    inventory.cells.forEach((cell, i) => {
      if (cell === null) return;
      const slot = slotsIn(markup)[i];
      const name = escapeHtml(cell.chosen?.wikiName ?? cell.ref?.wikiName ?? cell.clsText ?? cell.raw);
      expect(slot, String(i)).toMatch(new RegExp(`data-tip="tip-inv-${i}"><span class="inv-hit" tabindex="(?:0|-1)" role="img" aria-label="${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" aria-describedby="tip-inv-${i}">`));
      expect(slot, String(i)).toContain(`<div class="tip" id="tip-inv-${i}" role="tooltip" popover="manual">`);
      expect(sentencesIn(slot), String(i)).toEqual([cell.reason, cell.warning].filter(Boolean).map(sentence));
    });
  });

  it('is one stop of the Tab key: its first item takes it, the arrow keys reach the others', () => {
    const markup = draw(vorkath());
    const stops = [...markup.matchAll(/tabindex="(-?\d)"/g)].map((match) => match[1]);

    expect(markup).toMatch(/^<div class="inv-panel" data-rove>/);
    expect(stops[0]).toBe('0');
    expect(stops.slice(1).every((stop) => stop === '-1')).toBe(true);
    // Every item of the grid, the pouch and its runes is one of them.
    expect(stops).toHaveLength(vorkath().cells.filter(Boolean).length + 1 + vorkath().runePouch.runes.length);
  });

  it('says on the card of an item what is held of it against what the wiki packs', () => {
    const inventory = vorkath();
    const markup = draw(inventory);

    inventory.cells.forEach((cell, i) => {
      if (cell === null) return;
      const card = slotsIn(markup)[i];
      // A slot the full trip packs holds nothing of the wiki's item, and counts nothing.
      if (cell.status === 'trip' && cell.have === null) {
        expect(card, String(i)).not.toContain('tip-counts');
        return;
      }
      expect(card, String(i)).toContain(`<div class="tip-counts"><span class="tip-count"><span class="tip-count-label">found</span> ${formatNumber(cell.have)}</span><span class="tip-count"><span class="tip-count-label">needed</span> ${formatNumber(cell.need)}</span></div>`);
    });
    // A count that is not known is a dash, never 0.
    inventory.cells[0] = { ...inventory.cells[0], have: null };
    expect(slotsIn(draw(inventory))[0]).toContain('<span class="tip-count-label">found</span> —</span>');
    // An inventory that was not annotated counts nothing of its items.
    for (const slot of slotsIn(draw(setupView('bankUnknown').result.inventories[0]))) expect(slot).not.toContain('tip-count');
  });

  it('draws an item without a picture by its initials, as the rest of the doll does', () => {
    const inventory = vorkath();
    inventory.cells[2] = { ...inventory.cells[2], chosen: null, ref: { wikiName: 'Divine rune pouch', kind: 'item', id: 27281, image: null } };
    const [, , cell] = slotsIn(draw(inventory));

    expect(cell).toContain('<span class="item-icon item-icon-none" role="img" aria-label="Divine rune pouch">DR</span>');
    expect(cell).not.toContain('inv-text');
    expect(cell).toContain('<span class="tip-name">Divine rune pouch</span>');
  });

  it('shows the amount of a stack on the item and in full on its card', () => {
    const inventory = vorkath();
    inventory.cells[0] = { ...inventory.cells[0], qty: 12500, noted: true };
    const [slot] = slotsIn(draw(inventory));

    expect(slot).toContain('<span class="inv-stack">12500</span>');
    expect(slot).toContain('<span class="inv-note-mark">noted</span>');
    expect(slot).toContain('<span class="tip-qty">× 12,500 noted</span>');
  });

  it('gives a slot with a warning of its own the edge of a warning, and its card says it', () => {
    const inventory = vorkath();
    const warning = reason('INV_NEEDS_SHIELD', { chosen: 'Extended antifire' });
    inventory.cells[1] = { ...inventory.cells[1], warning };
    const markup = draw(inventory);

    expect(slotsIn(markup)[1]).toMatch(/^ inv-[a-z-]+ inv-warn"/);
    expect(slotsIn(markup)[1]).toContain('<span class="tip-state tip-state-warning">warning</span>');
    // Said once under the grid as well, quietly.
    expect(count(markup.slice(markup.indexOf('<div class="inv-panel-warnings">')), sentence(warning))).toBe(1);
  });

  it('draws the runes of the pouch with their pictures, what was found of each and the pouch', () => {
    const inventory = vorkath();
    const markup = draw(inventory);
    const end = markup.indexOf('<div class="inv-panel-warnings">');
    const pouch = markup.slice(markup.indexOf('<div class="inv-pouch-row">'), end === -1 ? undefined : end);

    expect(pouch).toContain('<span class="setup-sub inv-pouch-title" tabindex="-1" aria-describedby="tip-inv-pouch">Rune pouch</span>');
    for (const [i, rune] of inventory.runePouch.runes.entries()) {
      expect(pouch).toContain(`data-tip="tip-inv-rune${i}"><span class="inv-hit" tabindex="-1" role="img" aria-label="${rune.ref.wikiName}" aria-describedby="tip-inv-rune${i}">`);
      expect(pouch).toContain(`src="${IMAGES}${rune.ref.image.replaceAll(' ', '_')}"`);
    }
    // The mid bank holds a rune pouch, and none of the three runes.
    expect(inventory.runePouch.pouchFound).toBe('rune');
    expect(count(pouch, '<div class="inv-rune-slot inv-missing"')).toBe(3);
    expect(sentencesIn(pouch)).toEqual([sentence(inventory.runePouch.reason)]);
  });

  it('draws the amount of a rune only where the wiki gives one, and never makes one up', () => {
    const inventory = vorkath();
    const pouchOf = (markup) => markup.slice(markup.indexOf('<div class="inv-pouch-row">'));

    // Vorkath's page puts the runes in the pouch without an amount.
    expect(inventory.runePouch.runes.map((rune) => rune.qty)).toEqual([null, null, null]);
    const without = pouchOf(draw(inventory));
    expect(without).not.toContain('inv-stack');
    expect(count(without, '<span class="tip-count"><span class="tip-count-label">found</span> 0</span><span class="tip-count"><span class="tip-count-label">amount</span> not given</span>')).toBe(3);

    inventory.runePouch.runes[0] = { ...inventory.runePouch.runes[0], qty: 2500, need: 2500 };
    const given = pouchOf(draw(inventory));
    expect(count(given, '<span class="inv-stack">')).toBe(1);
    expect(given).toContain('<span class="inv-stack">2500</span>');
    expect(given).toContain('<span class="tip-count-label">needed</span> 2,500</span>');
  });

  it('marks nothing in an inventory that was not annotated', () => {
    const inventory = setupView('bankUnknown').result.inventories[0];
    const markup = draw(inventory);

    expect(inventory.annotated).toBe(false);
    expect(markup).not.toMatch(/inv-mark|inv-owned|inv-missing|tip-state|found/);
    expect(slotsIn(markup)).toHaveLength(28);
  });

  it('says why an inventory is shown as the wiki writes it', () => {
    expect(draw(setupView('noItemIndex').result.inventories[0])).toContain('Item names are not downloaded yet, so this inventory is shown as the wiki writes it.');
  });

  it('starts the ids of its cards with the key it is given', () => {
    const markup = draw(setupViewFor('yama').extras[0], 'x0');

    expect(markup).toContain('id="tip-x0-0"');
    expect(markup).not.toContain('id="tip-inv-');
  });

  it('escapes every text that comes from the wiki', () => {
    const inventory = setupView('hostile').result.inventories[0];
    inventory.runePouch.runes[0].ref = { wikiName: HOSTILE, kind: 'item', id: 1, image: HOSTILE };
    const markup = draw(inventory);

    expect(markup).toContain(`aria-label="${HOSTILE_ESCAPED}"`);
    expect(markup).toContain(`<span class="tip-name">${HOSTILE_ESCAPED}</span>`);
    expect(markup).not.toContain(HOSTILE);
    for (const [tag] of markup.matchAll(/<img\b[^>]*>/g)) expect(tag).toMatch(/^<img class="item-icon" src="https:\/\/oldschool\.runescape\.wiki\/images\/[^"]*" alt="[^"]*" width="36" height="32" loading="lazy">$/);
  });

  it.each([[null], [undefined], ['inventory'], [{}]])('is empty for %j', (inventory) => {
    expect(draw(inventory)).toBe('');
  });
});

// The live-gear glow (liveGear.js): a slot or pouch rune whose item the player has on them right
// now carries inv-live. setLive sets the ids; the block clears it so nothing leaks into the above.
describe('invPanel live-gear glow', () => {
  afterEach(() => setLive([]));

  const idOfFirstCell = (inventory) => {
    const cell = inventory.cells.find((c) => Number.isInteger(c?.chosen?.id ?? c?.ref?.id));
    return cell.chosen?.id ?? cell.ref.id;
  };

  it('glows a slot whose item the player has on them, and nothing otherwise', () => {
    const inventory = vorkath();
    const id = idOfFirstCell(inventory);

    expect(draw(inventory)).not.toContain('inv-live');
    setLive([id]);
    expect(draw(inventory)).toContain('inv-live');
  });

  it('glows a pouch rune the player has on them', () => {
    const inventory = vorkath();
    inventory.runePouch.runes = [{ ref: { wikiName: 'Death rune', kind: 'item', id: 560, image: 'Death rune.png' }, need: 1000, have: 600 }];
    setLive([560]);

    const pouch = draw(inventory);
    expect(pouch).toMatch(/<div class="inv-rune-slot[^"]*\binv-live\b/);
  });
});
