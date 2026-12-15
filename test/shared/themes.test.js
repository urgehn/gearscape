import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEMES, THEME_IDS, themeOf } from '../../src/shared/themes.js';

describe('the themes of the app', () => {
  it('lists the default first, then the premium ones, each with an id and a name', () => {
    expect(THEMES[0]).toEqual({ id: 'default', name: 'Steel & Gold' });
    expect(THEMES.map((theme) => theme.id)).toEqual(['default', 'ember', 'frost', 'midnight', 'verdant', 'rose']);
    for (const theme of THEMES) {
      expect(theme.id).toMatch(/^[a-z]+$/);
      expect(theme.name.length).toBeGreaterThan(0);
    }
  });

  it('names the default theme and lists the ids', () => {
    expect(DEFAULT_THEME).toBe('default');
    expect(THEME_IDS).toEqual(['default', 'ember', 'frost', 'midnight', 'verdant', 'rose']);
  });

  it('cannot be changed from the outside', () => {
    expect(Object.isFrozen(THEMES)).toBe(true);
    expect(Object.isFrozen(THEME_IDS)).toBe(true);
    for (const theme of THEMES) expect(Object.isFrozen(theme)).toBe(true);
  });

  describe('themeOf', () => {
    it('keeps a value that names a theme', () => {
      for (const id of THEME_IDS) expect(themeOf(id)).toBe(id);
    });

    it.each([[''], ['Ember'], ['crimson'], [null], [undefined], [true], [0], [['ember']], [{ id: 'ember' }]])(
      'is the default for %j, which names no theme',
      (value) => {
        expect(themeOf(value)).toBe(DEFAULT_THEME);
      },
    );
  });
});
