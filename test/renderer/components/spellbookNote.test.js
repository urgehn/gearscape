import { describe, expect, it } from 'vitest';
import { spellbookNote } from '../../../src/renderer/components/spellbookNote.js';
import { toString } from '../../../src/renderer/html.js';

const render = (view) => toString(spellbookNote(view));

describe('the spellbook note', () => {
  it('shows the spellbook and the pouch purpose', () => {
    const html = render({ pouchNote: { spellbook: 'Arceuus', purpose: 'for thralls' } });
    expect(html).toContain('spellbook-note');
    expect(html).toContain('>Arceuus<');
    expect(html).toContain('for thralls');
  });

  it('shows the spellbook alone when there is no purpose', () => {
    const html = render({ pouchNote: { spellbook: 'Ancient' } });
    expect(html).toContain('>Ancient<');
    expect(html).not.toContain('spellbook-purpose');
  });

  it('draws nothing when there is no curated note', () => {
    expect(render({ pouchNote: null })).toBe('');
    expect(render({})).toBe('');
    expect(render(null)).toBe('');
    expect(render({ pouchNote: { purpose: 'for thralls' } })).toBe('');
  });
});
