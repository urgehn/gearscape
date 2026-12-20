import { describe, expect, it } from 'vitest';
import { magicUsage } from '../../../src/renderer/components/magicUsage.js';
import { magicUsageOf } from '../../../src/shared/bosses/magicUsage.js';
import { toString } from '../../../src/renderer/html.js';

// The resolved usage the main process puts on a SetupView, built from the real data so the test
// tracks what ships. Runes are passed in invPanel's shape: { ref: { wikiName, image } }.
const rune = (wikiName) => ({ ref: { wikiName, image: null } });
const render = (view, pouchRunes = []) => toString(magicUsage(view, pouchRunes));

describe('the magic usage section', () => {
  it('shows the spellbook, the spell, its purpose, when, required/optional and the rune cost', () => {
    const html = render({ magicUsage: magicUsageOf('vardorvis') });
    expect(html).toContain('magic-usage');
    expect(html).toContain('Arceuus');
    expect(html).toContain('Resurrect Greater Ghost');
    expect(html).toContain('Purpose');
    expect(html).toContain('When');
    expect(html).toContain('optional');
    // The verified rune cost of the thrall spell, with the trailing " rune" trimmed.
    expect(html).toContain('10 Fire, 5 Blood, 1 Cosmic');
  });

  it('marks an estimated spell but not a confirmed field', () => {
    const html = render({ magicUsage: magicUsageOf('abyssal-sire') });
    // The spell role is a GearScape estimate.
    expect(html).toContain('magic-chip-estimated');
    // The spellbook is confirmed, so it carries no chip of its own; the only chip classes present
    // are the estimated one(s).
    expect(html).not.toContain('magic-chip-unknown');
  });

  it('labels a pouch rune only with a setup spell, and leaves the rest "purpose not confirmed"', () => {
    const html = render({ magicUsage: magicUsageOf('vardorvis') }, [rune('Fire rune'), rune('Death rune')]);
    expect(html).toContain('Rune pouch — what are these runes for?');
    // Fire rune is used by the thrall spell; Death rune is not.
    expect(html).toContain('Resurrect Greater Ghost');
    expect(html).toContain('magic-rune-unknown');
    expect(html).toContain('purpose not confirmed');
  });

  it('keeps an unverified boss honest — no invented spell, pouch purpose not confirmed', () => {
    const html = render({ magicUsage: magicUsageOf('scurrius') }, [rune('Death rune')]);
    expect(html).not.toContain('Spell to use');
    // The style is shown as an estimate, never a settled fact.
    expect(html).toContain('magic-chip-estimated');
    // A rune in the pouch of a setup with no spells stays unknown, never guessed.
    expect(html).toContain('purpose not confirmed');
  });

  it('shows a powered-staff Slayer task with no rune pouch section when the pouch is empty', () => {
    const html = render({ magicUsage: magicUsageOf('cave kraken') }, []);
    expect(html).toContain('powered staff');
    expect(html).not.toContain('Rune pouch — what are these runes for?');
  });

  it('marks a field whose status is unknown with the "not confirmed" chip', () => {
    // A synthetic resolved usage: a field explicitly carrying status "unknown" (exercises the
    // unknown chip branch the first-delivery data does not currently hit).
    const html = render({ magicUsage: { hasContent: true, spellbook: { value: 'Ancient', status: 'unknown' }, spells: [], notes: [] } });
    expect(html).toContain('magic-chip-unknown');
    expect(html).toContain('not confirmed');
  });

  it('draws nothing where there is no magic-usage data', () => {
    expect(render({ magicUsage: null })).toBe('');
    expect(render({})).toBe('');
    expect(render(null)).toBe('');
  });
});
