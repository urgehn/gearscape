// Roving focus: a panel of a setup is one stop of the Tab key and the arrow keys move inside it
// (roving.js). roveTarget is where the focus goes; roveKey is driven here with plain objects, as
// renderer/index.js hands it the keydown events of the page.
import { describe, expect, it } from 'vitest';
import { ROVE_GROUP, ROVE_ITEM, roveKey, roveTarget } from '../../src/renderer/roving.js';
import { readSource } from './styles.js';

const box = (left, top, size = 40) => ({ left, top, right: left + size, bottom: top + size });

// The doll's slots where the stylesheet puts them, in the order of the page, and a slot of its
// own below the panel (the special-attack weapon).
const DOLL = {
  head: box(90, 12), cape: box(45, 58), neck: box(90, 58), ammo: box(135, 58),
  weapon: box(34, 104), body: box(90, 104), shield: box(146, 104),
  legs: box(90, 150), hands: box(34, 196), feet: box(90, 196), ring: box(146, 196),
  special: box(4, 262),
};
const names = Object.keys(DOLL);
const rects = Object.values(DOLL);
const move = (from, key) => names[roveTarget(rects, names.indexOf(from), key)];

// An inventory of four across: cell i at row i / 4, column i % 4.
const grid = Array.from({ length: 28 }, (_, i) => box((i % 4) * 46, Math.floor(i / 4) * 40, 38));

describe('roveTarget', () => {
  it('moves left and right in the order of the page, and stops at either end', () => {
    expect(move('neck', 'ArrowRight')).toBe('ammo');
    expect(move('ammo', 'ArrowRight')).toBe('weapon');
    expect(move('neck', 'ArrowLeft')).toBe('cape');
    expect(move('head', 'ArrowLeft')).toBe('head');
    expect(move('special', 'ArrowRight')).toBe('special');
  });

  it('moves up and down to the nearest slot, straight below or above before one to the side', () => {
    expect(['head', 'neck', 'body', 'legs'].map((slot) => move(slot, 'ArrowDown'))).toEqual(['neck', 'body', 'legs', 'feet']);
    expect(move('weapon', 'ArrowDown')).toBe('hands');
    expect(move('shield', 'ArrowDown')).toBe('ring');
    expect(move('cape', 'ArrowDown')).toBe('weapon');
    expect(move('hands', 'ArrowDown')).toBe('special');
    expect(move('feet', 'ArrowUp')).toBe('legs');
    expect(move('neck', 'ArrowUp')).toBe('head');
    expect(move('head', 'ArrowUp')).toBe('head');
  });

  it('in an inventory, up and down keep the column', () => {
    expect(roveTarget(grid, 5, 'ArrowDown')).toBe(9);
    expect(roveTarget(grid, 9, 'ArrowUp')).toBe(5);
    expect(roveTarget(grid, 26, 'ArrowDown')).toBe(26);
    expect(roveTarget(grid, 3, 'ArrowRight')).toBe(4);
  });

  it('Home and End go to the first and the last; another key goes nowhere', () => {
    expect(roveTarget(grid, 13, 'Home')).toBe(0);
    expect(roveTarget(grid, 13, 'End')).toBe(27);
    expect(roveTarget(grid, 13, 'Enter')).toBe(13);
  });
});

// A panel of items with a tabindex each, the first the stop of the Tab key.
function panel(count = 3) {
  const items = [];
  const group = {
    querySelectorAll: (selector) => (selector === ROVE_ITEM ? items : []),
  };
  for (let i = 0; i < count; i += 1) {
    const item = {
      attributes: { tabindex: i === 0 ? '0' : '-1' },
      focused: false,
      getBoundingClientRect: () => box(i * 46, 0),
      setAttribute(name, value) {
        item.attributes[name] = value;
      },
      focus() {
        item.focused = true;
      },
      closest: (selector) => (selector === ROVE_GROUP ? group : null),
    };
    items.push(item);
  }
  return items;
}

const keydown = (target, key, more = {}) => {
  const event = { key, target, prevented: false, preventDefault: () => (event.prevented = true), ...more };
  return event;
};

describe('roveKey', () => {
  it('moves the focus and the stop of the Tab key to the next item, and keeps the page from scrolling', () => {
    const items = panel();
    const event = keydown(items[0], 'ArrowRight');

    expect(roveKey(event)).toBe(true);
    expect(event.prevented).toBe(true);
    expect(items[1].focused).toBe(true);
    expect(items.map((item) => item.attributes.tabindex)).toEqual(['-1', '0', '-1']);
  });

  it('at the end of the panel the key is still the panel\'s, and nothing moves', () => {
    const items = panel();
    const event = keydown(items[0], 'ArrowLeft');

    expect(roveKey(event)).toBe(true);
    expect(event.prevented).toBe(true);
    expect(items.map((item) => item.attributes.tabindex)).toEqual(['0', '-1', '-1']);
  });

  it('leaves every other key, a key with a modifier, and an element outside a panel alone', () => {
    const items = panel();
    for (const event of [keydown(items[0], 'Tab'), keydown(items[0], 'Enter'), keydown(items[0], 'ArrowRight', { ctrlKey: true }), keydown(items[0], 'ArrowRight', { shiftKey: true })]) {
      expect(roveKey(event), event.key).toBe(false);
      expect(event.prevented).toBe(false);
    }
    expect(roveKey(keydown({ closest: () => null }, 'ArrowRight'))).toBe(false);
    expect(roveKey(keydown(null, 'ArrowRight'))).toBe(false);
  });

  it('is handed every keydown of the page by renderer/index.js', () => {
    const code = readSource('src/renderer/index.js');

    expect(code).toContain("import { roveKey } from './roving.js';");
    expect(code).toMatch(/document\.addEventListener\('keydown', \(event\) => \{\s*tips\.keydown\(event\);\s*roveKey\(event\);\s*\}\);/);
  });
});
