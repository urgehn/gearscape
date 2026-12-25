// Where a table that scrolls sideways stands when its view is written anew (renderer/sideways.js).
import { describe, expect, it, vi } from 'vitest';
import { SIDEWAYS_SELECTOR, keepSideways } from '../../src/renderer/sideways.js';
import { readSource } from './styles.js';

// The content area: a write puts a new element in the place of the old one, as innerHTML does.
function contentWith(table) {
  const content = { table, querySelector: vi.fn((selector) => (selector === SIDEWAYS_SELECTOR ? content.table : null)) };
  return content;
}

describe('keepSideways', () => {
  it('puts the new table where the old one stood', () => {
    const content = contentWith({ scrollLeft: 120 });
    const next = { scrollLeft: 0 };
    keepSideways(content, () => { content.table = next; });
    expect(content.table).toBe(next);
    expect(next.scrollLeft).toBe(120);
  });

  it('leaves a table alone that stood at its left edge', () => {
    const content = contentWith({ scrollLeft: 0 });
    const next = Object.freeze({ scrollLeft: 0 });
    expect(() => keepSideways(content, () => { content.table = next; })).not.toThrow();
  });

  it('writes a view without such a table, before or after', () => {
    for (const [before, after] of [[null, null], [null, { scrollLeft: 0 }], [{ scrollLeft: 120 }, null]]) {
      const content = contentWith(before);
      const write = vi.fn(() => { content.table = after; });
      keepSideways(content, write);
      expect(write).toHaveBeenCalledTimes(1);
      if (after !== null) expect(after.scrollLeft).toBe(0);
    }
  });
});

// renderer/index.js cannot be loaded under plain Node; the real app proves its wiring.
describe('renderer/index.js', () => {
  it('keeps the sideways place around every view it shows', () => {
    const code = readSource('src/renderer/index.js').replace(/^\s*\/\/.*$/gm, '');
    expect(code).toContain('keepSideways(page.content, () => writeKeepingPlace(writer, page.content, document, safe, force))');
  });
});
