// The keys that lead to the search box of the view on screen.
import { describe, expect, it } from 'vitest';
import { SEARCH_BOX_SELECTOR, isSearchKey } from '../../src/renderer/shortcuts.js';
import { toString } from '../../src/renderer/html.js';
import bank from '../../src/renderer/views/bank.js';
import bosses from '../../src/renderer/views/bosses.js';
import { gearPage, portfolioOf } from './views/portfolioSamples.js';
import { NOW, bankView, bossList } from './views/samples.js';

// A keydown event as far as the page reads it.
const keydown = (key, more = {}) => ({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false, isComposing: false, target: { tagName: 'BODY' }, ...more });
const field = (tagName, type) => ({ tagName, type });

describe('isSearchKey', () => {
  it('takes Ctrl+F for the search, wherever the focus is', () => {
    expect(isSearchKey(keydown('f', { ctrlKey: true }))).toBe(true);
    // With Caps Lock on the key reads as a capital.
    expect(isSearchKey(keydown('F', { ctrlKey: true }))).toBe(true);
    // Also from inside a field, the search box itself among them.
    for (const target of [field('INPUT', 'search'), field('INPUT', 'text'), field('SELECT'), field('TEXTAREA'), field('BUTTON')]) {
      expect(isSearchKey(keydown('f', { ctrlKey: true, target })), target.tagName).toBe(true);
    }
  });

  it('takes "/" for the search outside a field, and for a character inside one', () => {
    for (const target of [{ tagName: 'BODY' }, field('BUTTON', 'button'), { tagName: 'DIV' }, field('INPUT', 'checkbox'), field('INPUT', 'radio'), null, undefined]) {
      expect(isSearchKey(keydown('/', { target })), target?.tagName).toBe(true);
    }
    // On a keyboard where "/" is typed with Shift it is the same key.
    expect(isSearchKey(keydown('/', { shiftKey: true }))).toBe(true);

    for (const target of [field('INPUT', 'search'), field('INPUT', 'text'), field('INPUT', undefined), field('input', 'TEXT'), field('TEXTAREA'), field('SELECT'), { tagName: 'DIV', isContentEditable: true }]) {
      expect(isSearchKey(keydown('/', { target })), `${target.tagName} ${target.type}`).toBe(false);
    }
  });

  it('leaves every other key alone', () => {
    for (const key of ['f', 'F', 'Enter', 'Escape', 's', '?', '7', 'Control', ' ']) expect(isSearchKey(keydown(key)), key).toBe(false);
    for (const key of ['g', 'a', '/', 'Enter', 'r']) expect(isSearchKey(keydown(key, { ctrlKey: true })), `Ctrl+${key}`).toBe(false);
    // Ctrl+Shift+F is another shortcut, and so is anything with Alt or the Windows key.
    expect(isSearchKey(keydown('F', { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isSearchKey(keydown('f', { ctrlKey: true, altKey: true }))).toBe(false);
    expect(isSearchKey(keydown('f', { ctrlKey: true, metaKey: true }))).toBe(false);
    expect(isSearchKey(keydown('/', { altKey: true }))).toBe(false);
  });

  it('asks once for a key that is held down, and not at all while a text is being composed', () => {
    expect(isSearchKey(keydown('f', { ctrlKey: true, repeat: true }))).toBe(false);
    expect(isSearchKey(keydown('/', { repeat: true }))).toBe(false);
    expect(isSearchKey(keydown('/', { isComposing: true }))).toBe(false);
  });

  it('is false for what is no event', () => {
    for (const value of [null, undefined, 'f', 7, {}]) expect(isSearchKey(value)).toBe(false);
  });
});

describe('SEARCH_BOX_SELECTOR', () => {
  // The page looks for the first search field of the content area. Each view that can be
  // searched has exactly one, so the keys lead to the same box wherever they are pressed.
  it('names the one search field of the views that have one', () => {
    expect(SEARCH_BOX_SELECTOR).toBe('input[type="search"]');

    const fields = (markup) => markup.match(/<input type="search"[^>]*>/g) ?? [];
    const list = toString(bosses.render({ list: bossList(), setup: null }, { now: NOW }));
    expect(fields(list)).toHaveLength(1);
    expect(fields(list)[0]).toContain('data-input="boss-search"');
    expect(fields(toString(bank.render(portfolioOf(bankView()), { now: NOW })))).toHaveLength(1);
    // A boss that is open has none: the keys do nothing there.
    expect(fields(toString(bosses.render({ list: bossList(), setup: null }, { now: NOW, open: 'vorkath' })))).toHaveLength(0);
    // Nor has an item of the bank.
    expect(fields(toString(bank.render(gearPage('abyssal whip'), { now: NOW, gear: 'abyssal whip' })))).toHaveLength(0);
  });
});
