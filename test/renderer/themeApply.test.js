import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEMES, applyTheme, shownTheme, themeOf } from '../../src/renderer/theme.js';

// A stand-in for document.documentElement: dataset is the one thing applyTheme touches.
const fakeRoot = () => ({ dataset: {} });

describe('renderer/theme.js', () => {
  it('re-exports the shared themes, so the renderer has one import', () => {
    expect(DEFAULT_THEME).toBe('default');
    expect(THEMES.map((theme) => theme.id)).toEqual(['default', 'ember', 'frost', 'midnight', 'verdant', 'rose']);
    expect(themeOf('ember')).toBe('ember');
  });

  describe('applyTheme', () => {
    it('carries a premium theme as data-theme on the root', () => {
      const root = fakeRoot();
      applyTheme('ember', root);
      expect(root.dataset.theme).toBe('ember');
    });

    it('leaves no attribute for the default, which the stylesheets are written for', () => {
      const root = fakeRoot();
      root.dataset.theme = 'ember';
      applyTheme('default', root);
      expect(root.dataset.theme).toBeUndefined();
    });

    it('falls back to the default for a value that names no theme', () => {
      const root = fakeRoot();
      root.dataset.theme = 'ember';
      applyTheme('crimson', root);
      expect(root.dataset.theme).toBeUndefined();
    });

    it('does nothing when there is no root, so it is safe to call without a document', () => {
      expect(() => applyTheme('ember', null)).not.toThrow();
      expect(() => applyTheme('ember', undefined)).not.toThrow();
    });
  });

  describe('shownTheme', () => {
    it('shows a stored premium theme as the default while locked', () => {
      expect(shownTheme('ember', false)).toBe('default');
      expect(shownTheme('frost', false)).toBe('default');
    });
    it('keeps the default, and a premium theme once unlocked', () => {
      expect(shownTheme('default', false)).toBe('default');
      expect(shownTheme('ember', true)).toBe('ember');
      expect(shownTheme('frost', true)).toBe('frost');
    });
    it('makes the default of a value that names no theme', () => {
      expect(shownTheme('crimson', true)).toBe('default');
      expect(shownTheme(undefined, false)).toBe('default');
    });
  });
});
