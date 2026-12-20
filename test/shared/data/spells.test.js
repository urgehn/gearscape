import { describe, expect, it } from 'vitest';
import spellData from '../../../src/shared/data/spells.json';

const SPELLS = spellData.spells;
const SPELLBOOKS = new Set(spellData.spellbooks);
const RUNE_STATUSES = new Set(spellData.runeStatuses);

describe('the spells reference data', () => {
  it('declares the spellbooks and rune-cost statuses it uses', () => {
    expect(spellData.spellbooks).toEqual(['Standard', 'Ancient', 'Lunar', 'Arceuus']);
    expect(spellData.runeStatuses).toEqual(['verified', 'estimated']);
  });

  it('gives every spell a known spellbook, a numeric level, a non-empty effect and a status', () => {
    for (const [id, spell] of Object.entries(SPELLS)) {
      expect(typeof spell.name === 'string' && spell.name.length > 0, `${id} name`).toBe(true);
      expect(SPELLBOOKS, `${id} spellbook`).toContain(spell.spellbook);
      expect(Number.isInteger(spell.level) && spell.level > 0, `${id} level`).toBe(true);
      expect(typeof spell.effect === 'string' && spell.effect.length > 0, `${id} effect`).toBe(true);
      expect(RUNE_STATUSES, `${id} status`).toContain(spell.status);
    }
  });

  it('gives every spell a rune cost of positive whole-number rune counts', () => {
    for (const [id, spell] of Object.entries(SPELLS)) {
      expect(spell.runes && typeof spell.runes === 'object', `${id} runes`).toBe(true);
      const entries = Object.entries(spell.runes);
      expect(entries.length, `${id} has at least one rune`).toBeGreaterThan(0);
      for (const [rune, qty] of entries) {
        expect(/ rune$/i.test(rune), `${id} rune name "${rune}"`).toBe(true);
        expect(Number.isInteger(qty) && qty > 0, `${id} ${rune} count`).toBe(true);
      }
    }
  });

  it('carries the verified rune costs used by the first delivery', () => {
    expect(SPELLS['ice-barrage'].runes).toEqual({ 'Water rune': 6, 'Death rune': 4, 'Blood rune': 2 });
    expect(SPELLS['ice-barrage'].level).toBe(94);
    expect(SPELLS['blood-barrage'].runes).toEqual({ 'Death rune': 4, 'Blood rune': 4, 'Soul rune': 1 });
    expect(SPELLS['shadow-barrage'].runes).toEqual({ 'Death rune': 4, 'Blood rune': 2, 'Air rune': 4, 'Soul rune': 3 });
    expect(SPELLS['resurrect-greater-ghost'].runes).toEqual({ 'Fire rune': 10, 'Blood rune': 5, 'Cosmic rune': 1 });
    expect(SPELLS['resurrect-greater-ghost'].spellbook).toBe('Arceuus');
    for (const id of ['ice-barrage', 'blood-barrage', 'shadow-barrage', 'smoke-barrage', 'resurrect-greater-ghost']) {
      expect(SPELLS[id].status, `${id} verified`).toBe('verified');
    }
  });
});
