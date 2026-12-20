import { describe, expect, it } from 'vitest';
import { SPELL_STATUSES, magicUsageOf, runePurposes } from '../../../src/shared/bosses/magicUsage.js';
import usageData from '../../../src/shared/data/magic-usage.json';
import spellData from '../../../src/shared/data/spells.json';
import bossKeys from '../../../src/shared/data/boss-keys.json';
import requiredItems from '../../../src/shared/data/slayer-required-items.json';
import combatClasses from '../../../src/shared/data/slayer-combat-classes.json';

const BOSS_KEYS = new Set(bossKeys.rows.map((row) => row.key));
// The Slayer categories the committed data knows, lower-cased, so a slayer-kind key can be checked
// against a real category (a typo or wrong singular/plural would otherwise become silent dead data).
const SLAYER_CATEGORIES = new Set([
  ...(requiredItems.rows ?? []).flatMap((row) => row.categories ?? []),
  ...(combatClasses.rows ?? []).map((row) => row.category),
].filter((name) => typeof name === 'string').map((name) => name.toLowerCase()));
// A Slayer category's combat classes (lower-cased), from slayer-combat-classes.json — the app's own
// record of how a task is fought. Used to check that a 'confirmed' Magic style is actually backed.
const COMBAT_CLASSES = new Map(
  (combatClasses.rows ?? [])
    .filter((row) => typeof row.category === 'string')
    .map((row) => [row.category.toLowerCase(), new Set((row.classes ?? []).map((name) => String(name).toLowerCase()))]),
);
const SETUPS = usageData.setups;
const SPELLS = spellData.spells;
const FIELD_STATUSES = new Set(['confirmed', 'estimated', 'unknown']);

describe('the magic-usage data', () => {
  it('references only spells that exist in spells.json (no dangling spell id)', () => {
    for (const [key, entry] of Object.entries(SETUPS)) {
      for (const ref of entry.spells ?? []) {
        expect(SPELLS, `${key} references spell "${ref.spell}"`).toHaveProperty(ref.spell);
      }
    }
  });

  it('tags every spell reference required:boolean and a known status', () => {
    for (const [key, entry] of Object.entries(SETUPS)) {
      for (const ref of entry.spells ?? []) {
        expect(typeof ref.required, `${key}/${ref.spell} required`).toBe('boolean');
        expect([...FIELD_STATUSES], `${key}/${ref.spell} status`).toContain(ref.status);
      }
    }
  });

  it('gives every standalone field (style, method, spellbook, weapon) a known status', () => {
    for (const [key, entry] of Object.entries(SETUPS)) {
      for (const name of ['style', 'method', 'spellbook']) {
        if (entry[name]) expect([...FIELD_STATUSES], `${key}/${name}`).toContain(entry[name].status);
      }
      if (entry.weapon) expect([...FIELD_STATUSES], `${key}/weapon`).toContain(entry.weapon.status);
    }
  });

  it('keys every boss-kind setup on a real boss key', () => {
    for (const [key, entry] of Object.entries(SETUPS)) {
      if (entry.kind === 'boss') expect(BOSS_KEYS.has(key), `"${key}" is not a boss key`).toBe(true);
    }
  });

  it('keys every slayer-kind setup on a real Slayer category (no dead data from a typo)', () => {
    for (const [key, entry] of Object.entries(SETUPS)) {
      if (entry.kind === 'slayer') expect(SLAYER_CATEGORIES.has(key.toLowerCase()), `"${key}" is not a known Slayer category`).toBe(true);
    }
  });

  it('marks a slayer style "confirmed" only when slayer-combat-classes backs that class (no unearned certainty)', () => {
    for (const [key, entry] of Object.entries(SETUPS)) {
      if (entry.kind !== 'slayer' || !entry.style || entry.style.status !== 'confirmed') continue;
      const classes = COMBAT_CLASSES.get(key.toLowerCase());
      expect(classes, `"${key}" style is confirmed but the category is absent from slayer-combat-classes`).toBeDefined();
      expect([...(classes ?? [])], `"${key}" style confirmed "${entry.style.value}" is not one of its combat classes`).toContain(String(entry.style.value).toLowerCase());
    }
  });

  it('exports the status vocabulary', () => {
    expect(SPELL_STATUSES).toEqual(['confirmed', 'estimated', 'unknown']);
  });
});

describe('magicUsageOf', () => {
  it('resolves a thrall boss, joining the spell to its verified rune cost', () => {
    const vard = magicUsageOf('vardorvis');
    expect(vard.kind).toBe('boss');
    expect(vard.spellbook).toEqual({ value: 'Arceuus', status: 'confirmed' });
    expect(vard.spells).toHaveLength(1);
    expect(vard.spells[0].spell.id).toBe('resurrect-greater-ghost');
    expect(vard.spells[0].spell.runes).toEqual({ 'Fire rune': 10, 'Blood rune': 5, 'Cosmic rune': 1 });
    expect(vard.spells[0].status).toBe('estimated');
    expect(vard.spells[0].required).toBe(false);
    expect(vard.hasContent).toBe(true);
  });

  it('resolves an offensive-magic boss with its spell marked estimated', () => {
    const sire = magicUsageOf('abyssal-sire');
    expect(sire.spellbook).toEqual({ value: 'Ancient', status: 'confirmed' });
    expect(sire.spells[0].spell.id).toBe('shadow-barrage');
    expect(sire.spells[0].spell.spellbook).toBe('Ancient');
    expect(sire.spells[0].status).toBe('estimated');
  });

  it('keeps an unverified boss honest: no invented weapon or spell, pouch purpose left unknown', () => {
    const scur = magicUsageOf('scurrius');
    expect(scur.style).toEqual({ value: 'magic', status: 'estimated' });
    expect(scur.weapon).toBeNull();
    expect(scur.spells).toEqual([]);
    expect(scur.spellbook).toBeNull();
    expect(scur.notes.length).toBeGreaterThan(0);
    expect(scur.hasContent).toBe(true);
  });

  it('resolves a Slayer category without regard to case', () => {
    const lower = magicUsageOf('cave kraken');
    const cased = magicUsageOf('Cave Kraken');
    expect(lower).not.toBeNull();
    expect(lower.kind).toBe('slayer');
    expect(lower.weapon.powered).toBe(true);
    expect(lower.spells).toEqual([]);
    expect(cased).toEqual(lower);

    const dust = magicUsageOf('dust devils');
    expect(dust.spells[0].spell.id).toBe('ice-barrage');
  });

  it('returns null for a setup with no magic-usage data and for a non-string key', () => {
    expect(magicUsageOf('giant-mole')).toBeNull();
    expect(magicUsageOf('zulrah')).toBeNull();
    expect(magicUsageOf('')).toBeNull();
    expect(magicUsageOf(null)).toBeNull();
    expect(magicUsageOf(42)).toBeNull();
  });

  it('hands back a frozen, joined object', () => {
    const vard = magicUsageOf('vardorvis');
    expect(Object.isFrozen(vard)).toBe(true);
    expect(Object.isFrozen(vard.spells)).toBe(true);
    expect(Object.isFrozen(vard.spells[0].spell)).toBe(true);
  });
});

describe('runePurposes', () => {
  it('labels a rune only with a spell that is actually in the setup, and leaves the rest unknown', () => {
    const vard = magicUsageOf('vardorvis');
    const result = runePurposes(vard, ['Fire rune', 'Blood rune', 'Cosmic rune', 'Death rune']);
    const explained = Object.fromEntries(result.explained.map((item) => [item.rune, item.spells.map((s) => s.id)]));
    expect(explained['Fire rune']).toEqual(['resurrect-greater-ghost']);
    expect(explained['Blood rune']).toEqual(['resurrect-greater-ghost']);
    expect(explained['Cosmic rune']).toEqual(['resurrect-greater-ghost']);
    // Death rune is not used by the thrall spell, so its purpose stays unknown.
    expect(result.unexplained).toEqual(['Death rune']);
  });

  it('matches rune names without regard to case', () => {
    const sire = magicUsageOf('abyssal-sire');
    const result = runePurposes(sire, ['death rune', 'BLOOD RUNE']);
    expect(result.explained.map((item) => item.rune)).toEqual(['death rune', 'BLOOD RUNE']);
    expect(result.unexplained).toEqual([]);
  });

  it('leaves every pouch rune unknown where the setup has no spells (never guesses)', () => {
    const scur = magicUsageOf('scurrius');
    const result = runePurposes(scur, ['Death rune', 'Blood rune']);
    expect(result.explained).toEqual([]);
    expect(result.unexplained).toEqual(['Death rune', 'Blood rune']);
  });

  it('is safe with no usage or no runes', () => {
    expect(runePurposes(null, ['Death rune'])).toEqual({ explained: [], unexplained: ['Death rune'] });
    expect(runePurposes(magicUsageOf('vardorvis'), [])).toEqual({ explained: [], unexplained: [] });
  });
});
