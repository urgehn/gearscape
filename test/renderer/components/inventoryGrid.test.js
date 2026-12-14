import { afterEach, describe, expect, it, vi } from 'vitest';
import { inventoryGrid } from '../../../src/renderer/components/inventoryGrid.js';
import { setLive } from '../../../src/renderer/components/liveGear.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { DAY, HOSTILE, HOSTILE_ESCAPED, NOW, count, setupView, setupViewFor } from '../views/samples.js';

const DASH = String.fromCharCode(0x2014);
// The quotation marks the catalogue puts around wiki text.
const OPEN_QUOTE = String.fromCharCode(0x201c);
const CLOSE_QUOTE = String.fromCharCode(0x201d);
const NO_ITEM_NAMES = 'Item names are not downloaded yet, so this inventory is shown as the wiki writes it.';
const IMAGES = 'https://oldschool.runescape.wiki/images/';

const STATUS_CLASS = /inv-(?:owned|partial|other-dose|substitute|placeholder|missing|unresolved|switch)/;
// What the eight status marks say to someone who does not see them; the last is a switch GearScape
// adds to the wiki's grid of "Void with switches" (the set alternative plan, D28).
const STATUS_TEXTS = ['found', 'partly found', 'other dose', 'substitute', 'placeholder', 'not found', 'not matched', 'switch'];

const draw = (inventory, now = NOW) => toString(inventoryGrid(inventory, now));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));

// The wiki inventory of the Vorkath "Ranged" setup, annotated for the bank `mid`.
const vorkath = () => setupView('bank').result.inventories[0];

// The boxes of a piece of markup, each from behind its class name to its end. A box holds no
// other block, so it ends at the first closing tag of one.
const boxesIn = (markup) => markup.split('<div class="inv-cell').slice(1).map((box) => box.slice(0, box.indexOf('</div>')));
// The boxes of the 28 slots, and the boxes of what the wiki lists past them.
const slotBoxes = (markup) => boxesIn(markup.split('<div class="inv-overflow">')[0]);
const overflowBoxes = (markup) => boxesIn(markup.split('<div class="inv-overflow">')[1] ?? '');
// The lines under the grid, each from behind the class of its status on.
const lines = (markup) => markup.split('<li class="inv-line').slice(1).map((line) => line.slice(0, line.indexOf('</li>')));

const item = (wikiName, id = 1) => ({ wikiName, kind: 'item', id, image: `${wikiName}.png` });
const words = (wikiName) => ({ wikiName, kind: 'text', id: null, image: null });

// One annotated cell as the main process sends it: a Shark that was found.
function cell(overrides = {}) {
  return {
    raw: 'Shark',
    ref: item('Shark', 385),
    cls: null,
    clsText: null,
    qty: null,
    noted: false,
    need: 1,
    have: 1,
    status: 'owned',
    chosen: null,
    reason: reason('INV_WIKI', { have: 1, need: 1 }),
    warning: null,
    ...overrides,
  };
}

// An inventory that holds the given cells in its first slots and nothing in the others.
function inventoryOf(cells = [], overrides = {}) {
  return {
    label: 'Inventory 1',
    source: 'wiki',
    orient: 'v',
    annotated: true,
    why: null,
    cells: [...cells, ...Array(28 - cells.length).fill(null)],
    overflow: [],
    lines: [],
    runePouch: null,
    ...overrides,
  };
}

// One cell of each status, with the class of its box and the text of its mark.
const STATUSES = [
  ['owned', 'inv-owned', 'found', cell()],
  ['partial', 'inv-partial', 'partly found', cell({ need: 3, status: 'partial', reason: reason('INV_PARTIAL', { have: 1, need: 3 }) })],
  ['otherDose', 'inv-other-dose', 'other dose', cell({
    raw: 'Prayer potion(4)',
    ref: item('Prayer potion(4)', 2434),
    status: 'otherDose',
    reason: reason('INV_DOSE', { wikiItem: 'Prayer potion(4)', found: 'Prayer potion(3)' }),
  })],
  ['substitute', 'inv-substitute', 'substitute', cell({
    raw: 'Manta ray',
    ref: item('Manta ray', 391),
    have: 0,
    status: 'substitute',
    chosen: item('Shark', 385),
    reason: reason('INV_SUB_CLASS', { wikiItem: 'Manta ray', chosen: 'Shark', clsText: 'food' }),
  })],
  ['placeholder', 'inv-placeholder', 'placeholder', cell({
    raw: '{{Cheap food}}',
    ref: null,
    cls: 'food',
    clsText: 'any good food',
    have: 200,
    status: 'placeholder',
    chosen: item('Shark', 385),
    reason: reason('INV_PLACEHOLDER', { clsText: 'any good food', chosen: 'Shark' }),
  })],
  ['missing', 'inv-missing', 'not found', cell({
    raw: 'Guthix rest',
    ref: item('Guthix rest', 4417),
    have: 0,
    status: 'missing',
    reason: reason('INV_MISSING', { item: 'Guthix rest', price: 2890 }),
  })],
  ['unresolved', 'inv-unresolved', 'not matched', cell({
    raw: 'Dwarven rock cake (cool)',
    ref: words('Dwarven rock cake (cool)'),
    have: null,
    status: 'unresolved',
    reason: reason('INV_UNRESOLVED', { raw: 'Dwarven rock cake (cool)' }),
  })],
  ['switch', 'inv-switch', 'switch', cell({
    raw: null,
    ref: item('Armadyl crossbow', 11785),
    qty: 1,
    status: 'switch',
    reason: reason('INV_SWITCH_STYLE', { item: 'Armadyl crossbow', part: 'weapon', style: 'ranged', variant: 'Ranged' }),
  })],
];

describe('inventoryGrid', () => {
  it('28 cells in wiki order', () => {
    const inventory = vorkath();
    const boxes = slotBoxes(draw(inventory));

    expect(boxes).toHaveLength(28);
    inventory.cells.forEach((entry, k) => {
      // The item of a cell: what was chosen for it, else the item the wiki names.
      const shown = entry.chosen ?? entry.ref;
      expect(boxes[k], `slot ${k + 1}`).toContain(escapeHtml(shown.wikiName));
    });
    // Slot 1 is a gear switch, slot 9 the first karambwan, slot 26 the first Guthix rest, which the mid
    // bank lacks: the full trip packs the slot, a prayer restore, and the last one the way out, and says
    // why. The mid
    // bank lacks the wiki's Diamond dragon bolts (e), and the Diamond bolts (e) the Ranged table
    // lists beside them stand in, drawn with their own icon (the set alternative plan, D8).
    expect(boxes[0]).toContain(`<img class="item-icon" src="${IMAGES}Diamond_bolts_(e)_5.png" alt="Diamond bolts (e)"`);
    expect(boxes[0]).toContain('inv-substitute');
    expect(boxes[8]).toContain('alt="Cooked karambwan"');
    expect(boxes[25]).toContain('alt="Super restore"');
    expect(boxes[25]).toContain('aria-label="from your bank"');
    expect(boxes[25]).toContain('title="Guthix rest was not found in your synced bank. A prayer restore from your synced bank."');
    expect(boxes[27]).toContain('title="Guthix rest was not found in your synced bank. A way out from your synced bank."');
  });

  it('draws the wiki grid four across, and seven across where the wiki lays it on its side', () => {
    expect(draw(inventoryOf([cell()]))).toContain('<div class="inv-grid inv-grid-v">');
    expect(draw(inventoryOf([cell()], { orient: 'h' }))).toContain('<div class="inv-grid inv-grid-h">');
    expect(draw(inventoryOf([cell()], { orient: HOSTILE }))).toContain('<div class="inv-grid inv-grid-v">');
  });

  it('an empty slot is an empty box', () => {
    const boxes = slotBoxes(draw(inventoryOf([cell(), null, cell()])));

    expect(boxes).toHaveLength(28);
    expect(boxes[1]).toBe(' inv-cell-empty">');
    expect(boxes.slice(3).every((box) => box === ' inv-cell-empty">')).toBe(true);
    expect(boxes[2]).toContain('alt="Shark"');
  });

  it.each(STATUSES)('every status has its mark and its text alternative: %s', (_status, className, text, entry) => {
    const [box] = slotBoxes(draw(inventoryOf([entry])));

    expect(box).toMatch(new RegExp(`^ ${className}[ "]`));
    expect(box).toContain(`<span class="inv-mark" role="img" aria-label="${text}">`);
    expect(count(box, 'class="inv-mark"')).toBe(1);
    expect(box.match(STATUS_CLASS)[0]).toBe(className);
    // The sentence of the cell is its title.
    expect(box).toContain(`title="${sentence(entry.reason)}"`);
  });

  it('gives each of the eight statuses a class and a text of its own', () => {
    expect(new Set(STATUSES.map(([, className]) => className)).size).toBe(8);
    expect(STATUSES.map(([, , text]) => text)).toEqual(STATUS_TEXTS);
  });

  it('marks a cell whose sentence is a warning', () => {
    const [found, short] = slotBoxes(draw(inventoryOf([cell(), STATUSES[1][3]])));

    expect(found).not.toContain('inv-warn');
    expect(short).toMatch(/^ inv-partial inv-warn"/);
  });

  it('draws a status it does not know without a mark', () => {
    const [box] = slotBoxes(draw(inventoryOf([cell({ status: 'constructor' })])));

    expect(box).not.toContain('inv-mark');
    expect(box).not.toMatch(STATUS_CLASS);
    expect(box).toContain('alt="Shark"');
  });

  // R6: nothing was looked for, so nothing is said to be found or not found.
  it.each([['bankUnknown'], ['noItemIndex']])('an inventory that is not annotated shows no status mark: %s', (kind) => {
    const [inventory] = setupView(kind).result.inventories;
    // Two things the fixture pages do not have: a stack and a noted item.
    inventory.cells[0].qty = 500;
    inventory.cells[8].noted = true;
    const markup = draw(inventory);
    const boxes = slotBoxes(markup);

    expect(inventory).toMatchObject({ annotated: false, why: kind, lines: [] });
    expect(boxes).toHaveLength(28);
    // In wiki order, as the wiki names them: an item by its name, a placeholder by its words.
    inventory.cells.forEach((entry, k) => {
      const shown = entry.ref?.kind === 'item' ? entry.ref.wikiName : entry.clsText ?? entry.raw;
      expect(boxes[k], `slot ${k + 1}`).toContain(escapeHtml(shown));
    });
    expect(boxes[0]).toContain(`<img class="item-icon" src="${IMAGES}Diamond_dragon_bolts_(e)_5.png" alt="Diamond dragon bolts (e)"`);
    expect(boxes[0]).toContain('<span class="inv-amount">500</span>');
    expect(boxes[5]).toContain('a prayer restore');
    expect(boxes[8]).toContain('<span class="inv-noted">noted</span>');

    expect(markup).not.toMatch(STATUS_CLASS);
    expect(markup).not.toContain('inv-mark');
    expect(markup).not.toContain('inv-warn');
    for (const text of STATUS_TEXTS) expect(markup, text).not.toContain(text);
    // No "have / need" line, no price and no sentence about the account.
    expect(markup).not.toContain('<li class="inv-line');
    expect(markup).not.toMatch(/\d\s*\/\s*\d/);
    expect(markup).not.toMatch(/price|about \d|synced bank/i);
    expect(markup).not.toMatch(/found/i);

    // The runes the wiki packs are a wiki fact: they are listed with the wiki's amounts.
    expect(markup).toContain('Runes the wiki puts in the rune pouch: Law rune, Dust rune, Chaos rune.');
    expect(count(markup, '<li class="inv-rune">')).toBe(3);
    expect(markup).toContain('<span class="inv-name">Law rune</span><span class="inv-count">1</span>');

    expect(markup.includes(NO_ITEM_NAMES)).toBe(kind === 'noItemIndex');
  });

  it('names a cell that is not annotated by the wiki name, not by a sentence', () => {
    const [inventory] = setupView('bankUnknown').result.inventories;
    const boxes = slotBoxes(draw(inventory));

    expect(boxes[0]).toMatch(/^" title="Diamond dragon bolts \(e\)">/);
    expect(boxes[5]).toMatch(/^" title="a prayer restore">/);
  });

  it('a substitute shows the chosen item\'s icon and the reason names both', () => {
    const inventory = vorkath();
    const box = slotBoxes(draw(inventory))[1];

    expect(inventory.cells[1]).toMatchObject({ raw: 'Divine ranging potion(3)', status: 'substitute', chosen: { wikiName: 'Ranging potion' } });
    expect(box).toMatch(/^ inv-substitute"/);
    expect(box).toContain(`<img class="item-icon" src="${IMAGES}Ranging_potion(4).png" alt="Ranging potion"`);
    expect(box).not.toContain('Divine_ranging_potion');
    expect(box).toContain(
      'title="Divine ranging potion(3) was not found in your synced bank. Ranging potion is the best Ranged boost found there."',
    );
  });

  it('a class placeholder shows what was found for it, and its own words when nothing was', () => {
    const none = cell({
      raw: '{{Cheap food}}',
      ref: null,
      cls: 'food',
      clsText: 'any good food',
      have: 0,
      status: 'placeholder',
      reason: reason('INV_PLACEHOLDER_NONE', { clsText: 'any good food' }),
    });
    const [found, bare] = slotBoxes(draw(inventoryOf([STATUSES[4][3], none])));

    expect(found).toContain('alt="Shark"');
    expect(bare).toContain('<span class="inv-text">any good food</span>');
    expect(bare).not.toContain('<img');
    expect(bare).toMatch(/^ inv-placeholder inv-warn"/);
    expect(bare).toContain('title="The wiki says any good food. None was found in your synced bank."');
  });

  it('names an item it has no picture for', () => {
    const pouch = cell({ raw: 'Divine rune pouch', ref: { wikiName: 'Divine rune pouch', kind: 'item', id: 27281, image: null } });
    const [box] = slotBoxes(draw(inventoryOf([pouch])));

    expect(box).toContain('<span class="inv-text">Divine rune pouch</span>');
    expect(box).not.toContain('<img');
  });

  it('shows a stack amount and a noted mark', () => {
    const [stack, noted, plain] = slotBoxes(draw(inventoryOf([cell({ qty: 1000, need: 1000, have: 4000 }), cell({ noted: true }), cell()])));

    expect(stack).toContain('<span class="inv-amount">1,000</span>');
    expect(stack).not.toContain('inv-noted');
    expect(noted).toContain('<span class="inv-noted">noted</span>');
    expect(noted).not.toContain('inv-amount');
    expect(plain).not.toMatch(/inv-amount|inv-noted/);
  });

  it('the lines show have and need', () => {
    const inventory = vorkath();
    const shown = lines(draw(inventory));

    expect(shown).toHaveLength(inventory.lines.length);
    // One per item of the grid (inventory.test.js, "annotates the inventory of Vorkath for the mid
    // bank"): the carried Toxic blowpipe stands in for the Zaryte crossbow and has no line of its own.
    // Then one for each item the full trip packs in the slots of the Guthix rests, which counts nothing.
    expect(shown).toHaveLength(12);
    expect(inventory.lines.slice(10)).toMatchObject([
      { status: 'trip', fills: true, need: null, have: null, n: 2, ref: { wikiName: 'Super restore' } },
      { status: 'trip', fills: true, need: null, have: null, n: 1, ref: { wikiName: 'Teleport to house (tablet)' } },
    ]);
    expect(shown[10]).toContain('<span class="inv-count">\u00d7 2</span>');
    inventory.lines.forEach((line, k) => {
      expect(shown[k], `line ${k + 1}`).toContain(`<span class="inv-name">${escapeHtml(line.ref?.wikiName ?? line.clsText)}</span>`);
      if (line.fills !== true) expect(shown[k], `line ${k + 1}`).toContain(`<span class="inv-count">${line.have} / ${line.need}</span>`);
      expect(shown[k], `line ${k + 1}`).toContain(`<span class="reason-text">${sentence(line.reason)}</span>`);
    });
    // The wiki packs karambwans in 11 slots (slot 9 and slots 15 to 24) and the bank mid holds 80;
    // three slots ask for a prayer restore and the bank holds 10 Super restore(4).
    expect(inventory.cells.filter((entry) => entry.raw === 'Cooked karambwan')).toHaveLength(11);
    expect(inventory.cells.filter((entry) => entry.cls === 'prayerRestore')).toHaveLength(3);
    expect(shown[6]).toContain('<span class="inv-name">Cooked karambwan</span><span class="inv-count">80 / 11</span>');
    expect(shown[5]).toContain('<span class="inv-name">a prayer restore</span><span class="inv-count">10 / 3</span>');
    expect(shown[6]).toContain('aria-label="found"');
    expect(shown[9]).toContain('aria-label="not found"');
  });

  it('shows a count it does not have as unknown, never as 0', () => {
    const unmatched = STATUSES[6][3];
    const line = { ref: unmatched.ref, clsText: null, need: 1, have: null, status: 'unresolved', reason: unmatched.reason };
    const [shown] = lines(draw(inventoryOf([unmatched], { lines: [line] })));

    expect(shown).toContain(`<span class="inv-count">${DASH} / 1</span>`);
    expect(shown).not.toContain('0 / 1');
  });

  it('counts in thousands as the rest of the app does', () => {
    const line = { ref: item('Death rune', 560), clsText: null, need: 1000, have: 12500, status: 'owned', reason: reason('INV_WIKI', { have: 12500, need: 1000 }) };

    expect(lines(draw(inventoryOf([], { lines: [line] })))[0]).toContain('<span class="inv-count">12,500 / 1,000</span>');
  });

  it('a warning is shown once', () => {
    const inventory = vorkath();
    const needsShield = inventory.cells.find((entry) => entry.warning !== null);
    // Two more slots of the same group. Each cell brings its own copy of the warning.
    inventory.cells[26] = structuredClone(needsShield);
    inventory.cells[27] = structuredClone(needsShield);
    const markup = draw(inventory);

    expect(needsShield.warning.code).toBe('INV_NEEDS_SHIELD');
    expect(count(markup, sentence(needsShield.warning))).toBe(1);
    expect(markup).toContain(`<div class="inv-warnings"><div class="reason reason-warn"><span class="reason-text">${sentence(needsShield.warning)}</span>`);
  });

  it('shows no warnings block without a warning', () => {
    expect(draw(inventoryOf([cell()]))).not.toContain('inv-warnings');
  });

  it('rune pouch runes and the pouch', () => {
    const inventory = vorkath();
    const markup = draw(inventory);
    const pouch = markup.slice(markup.indexOf('<div class="inv-pouch">'));

    expect(inventory.runePouch.pouchFound).toBe('rune');
    expect(pouch).toContain('<span class="reason-text">Runes the wiki puts in the rune pouch: Law rune, Dust rune, Chaos rune.</span>');
    expect(count(pouch, '<li class="inv-rune">')).toBe(3);
    for (const rune of ['Law rune', 'Dust rune', 'Chaos rune']) {
      expect(pouch).toContain(`alt="${rune}"`);
      expect(pouch).toContain(`<span class="inv-name">${rune}</span><span class="inv-count">0 / 1</span>`);
    }
    expect(pouch).toContain('<span class="inv-name">Rune pouch</span><span class="inv-mark" role="img" aria-label="found">');
  });

  it.each([
    ['divine', 'Divine rune pouch', 'inv-owned', 'found'],
    ['rune', 'Rune pouch', 'inv-owned', 'found'],
    [false, 'Rune pouch', 'inv-missing', 'not found'],
  ])('says which pouch was found: %j', (pouchFound, name, className, text) => {
    const inventory = vorkath();
    inventory.runePouch.pouchFound = pouchFound;
    const markup = draw(inventory);

    expect(markup).toContain(`<div class="inv-pouch-item ${className}"><span class="inv-name">${name}</span><span class="inv-mark" role="img" aria-label="${text}">`);
  });

  it('shows the runes with what is held of each, and a rune that is no item as unknown', () => {
    const inventory = vorkath();
    inventory.runePouch.runes = [
      { ref: item('Death rune', 560), need: 1000, have: 600 },
      { ref: words('Rune of the future'), need: 1, have: null },
    ];
    const markup = draw(inventory);

    expect(markup).toContain('<span class="inv-name">Death rune</span><span class="inv-count">600 / 1,000</span>');
    expect(markup).toContain(`<span class="inv-name">Rune of the future</span><span class="inv-count">${DASH} / 1</span>`);
  });

  it('has no rune pouch block for an inventory without one', () => {
    expect(draw(inventoryOf([cell()]))).not.toContain('inv-pouch');
  });

  it('overflow cells follow the grid', () => {
    const extra = [cell({ raw: 'Rune pouch', ref: item('Rune pouch', 12791) }), STATUSES[5][3]];
    const markup = draw(inventoryOf([cell()], { overflow: extra }));

    expect(slotBoxes(markup)).toHaveLength(28);
    expect(overflowBoxes(markup)).toHaveLength(2);
    expect(overflowBoxes(markup)[0]).toContain('alt="Rune pouch"');
    expect(overflowBoxes(markup)[1]).toMatch(/^ inv-missing inv-warn"/);
    expect(markup.indexOf('<div class="inv-overflow">')).toBeGreaterThan(markup.indexOf('<div class="inv-grid'));
  });

  it('has no overflow block for an inventory of 28 slots', () => {
    expect(draw(vorkath())).not.toContain('inv-overflow');
  });

  it('an unresolved cell shows the wiki\'s text, escaped', () => {
    // The real cell of the wiki that matches no item, and one that carries markup.
    const [inventory] = setupViewFor('yama', { variant: 'Bloodied Blows', mode: 'recommended' }).result.inventories;
    const at = inventory.cells.findIndex((entry) => entry?.status === 'unresolved');
    const real = slotBoxes(draw(inventory))[at];
    const [hostile] = slotBoxes(draw(setupView('hostile').result.inventories[0]));

    expect(real).toMatch(/^ inv-unresolved"/);
    expect(real).toContain('<span class="inv-text">Dwarven rock cake (cool)</span>');
    expect(real).toContain('aria-label="not matched"');
    expect(hostile).toContain(`<span class="inv-text">${HOSTILE_ESCAPED}</span>`);
    expect(hostile).toContain(`title="The wiki lists ${OPEN_QUOTE}${HOSTILE_ESCAPED}${CLOSE_QUOTE}. GearScape could not match it to an item."`);
    expect(hostile).not.toContain('<img');
  });

  it('shows the wiki\'s own text of a cell, not the part of it that was read as a name', () => {
    const coins = cell({ raw: 'Coins 10000\\25000', ref: words('Coins 10000'), qty: 25000, have: null, status: 'unresolved', reason: reason('INV_UNRESOLVED', { raw: 'Coins 10000\\25000' }) });

    expect(slotBoxes(draw(inventoryOf([coins])))[0]).toContain('<span class="inv-text">Coins 10000\\25000</span>');
  });

  it('escapes every text that comes from the wiki', () => {
    const inventory = setupView('hostile').result.inventories[0];
    inventory.cells[1] = cell({ raw: HOSTILE, ref: { wikiName: HOSTILE, kind: 'item', id: 1, image: HOSTILE }, chosen: null });
    inventory.cells[2] = cell({ raw: HOSTILE, ref: null, cls: 'food', clsText: HOSTILE, status: 'placeholder', chosen: null });
    inventory.overflow = [cell({ raw: HOSTILE, ref: words(HOSTILE), status: 'unresolved' })];
    inventory.lines.push({ ref: words(HOSTILE), clsText: null, need: 1, have: null, status: 'unresolved', reason: reason('INV_UNRESOLVED', { raw: HOSTILE }) });
    inventory.runePouch.runes[0].ref = { wikiName: HOSTILE, kind: 'item', id: 1, image: HOSTILE };
    const markup = draw(inventory);

    expect(markup).not.toContain('<img src=x');
    // Every image is an item icon from the wiki.
    for (const [tag] of markup.matchAll(/<img\b[^>]*>/g)) {
      expect(tag).toMatch(new RegExp(`^<img class="item-icon" src="${IMAGES.replaceAll('.', '\\.')}[^"]*" alt="[^"]*" width="36" height="32" loading="lazy">$`));
    }
    expect(count(markup, HOSTILE_ESCAPED)).toBeGreaterThanOrEqual(8);
  });

  it('has nothing to click', () => {
    const markup = [draw(vorkath()), draw(setupView('bankUnknown').result.inventories[0])].join('\n');

    expect(markup).not.toMatch(/data-action|data-input|data-enter|<a\s|<button/);
  });

  it.each([[null], [undefined], ['inventory'], [{}]])('is empty for %j', (inventory) => {
    expect(draw(inventory)).toBe('');
  });

  it('renders from its arguments alone', () => {
    const freeze = (value) => {
      if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach(freeze);
      }
      return value;
    };
    vi.useFakeTimers();
    try {
      vi.setSystemTime(NOW);
      const first = draw(freeze(vorkath()));
      vi.setSystemTime(NOW + 3 * DAY);

      expect(draw(freeze(vorkath()))).toBe(first);
    } finally {
      vi.useRealTimers();
    }
  });
});

// The live-gear glow: a cell whose shown item id the player has on them right now (liveGear.js)
// carries the inv-live class. setLive sets the ids for the render; the block clears it after each
// test so no live id leaks into the plain-grid tests above.
describe('inventoryGrid live-gear glow', () => {
  afterEach(() => setLive([]));

  const firstCell = (markup) => slotBoxes(markup)[0];

  it('glows a cell whose shown item the player has on them', () => {
    const inventory = inventoryOf([cell()]); // a found Shark, id 385
    expect(firstCell(draw(inventory))).not.toContain('inv-live');
    setLive([385]);
    expect(firstCell(draw(inventory))).toContain('inv-live');
  });

  it('does not glow a cell whose item the player does not have live', () => {
    setLive([999]);
    expect(firstCell(draw(inventoryOf([cell()])))).not.toContain('inv-live');
  });

  it('glows by the chosen substitute, not the wiki item', () => {
    // A Manta ray cell satisfied by a Shark (id 385); the Shark is what the player holds.
    const sub = cell({ raw: 'Manta ray', ref: item('Manta ray', 391), have: 0, status: 'substitute', chosen: item('Shark', 385) });
    setLive([385]);
    expect(firstCell(draw(inventoryOf([sub])))).toContain('inv-live');
    setLive([391]); // the wiki item, which the player does not have
    expect(firstCell(draw(inventoryOf([sub])))).not.toContain('inv-live');
  });

  it('glows a line and a rune the player has live', () => {
    const line = { ref: item('Death rune', 560), need: 1, have: 1, status: 'owned', reason: reason('INV_WIKI', { have: 1, need: 1 }) };
    setLive([560]);
    expect(draw(inventoryOf([], { lines: [line] }))).toContain('<li class="inv-line inv-owned inv-live">');

    const inventory = vorkath();
    inventory.runePouch.runes = [{ ref: item('Death rune', 560), need: 1000, have: 600 }];
    expect(draw(inventory)).toContain('<li class="inv-rune inv-live">');
  });
});
