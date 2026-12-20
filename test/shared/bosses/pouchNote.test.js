import { describe, expect, it } from 'vitest';
import { SPELLBOOKS, pouchNoteOf } from '../../../src/shared/bosses/pouchNote.js';
import magicUsage from '../../../src/shared/data/magic-usage.json';
import bossKeys from '../../../src/shared/data/boss-keys.json';

const BOSS_KEYS = new Set(bossKeys.rows.map((row) => row.key));

// The migrated legacy spellbook notes are the magic-usage setups that carry both a standalone
// spellbook and a preserved purpose string. There were 18 of them in the old pouch-notes.json; the
// migration must keep every one.
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const notes = Object.fromEntries(
  Object.entries(magicUsage.setups)
    .filter(([, entry]) => isObject(entry.spellbook) && typeof entry.spellbook.value === 'string' && typeof entry.purpose === 'string')
    .map(([key, entry]) => [key, { spellbook: entry.spellbook.value, purpose: entry.purpose }]),
);

describe('pouchNoteOf', () => {
  it('returns the curated note for a boss that has one', () => {
    expect(pouchNoteOf('vardorvis')).toEqual({ spellbook: 'Arceuus', purpose: 'for thralls' });
    expect(pouchNoteOf('the-leviathan')).toEqual({ spellbook: 'Ancient', purpose: 'Shadow spell to stun' });
  });

  it('returns null for a boss with no note, and for a non-string key', () => {
    expect(pouchNoteOf('zulrah')).toBeNull();
    expect(pouchNoteOf('not-a-boss')).toBeNull();
    expect(pouchNoteOf(null)).toBeNull();
    expect(pouchNoteOf(undefined)).toBeNull();
    expect(pouchNoteOf(42)).toBeNull();
  });

  it('returns null for a magic-usage setup that is not a pouch note (a weapon-only or Slayer setup)', () => {
    // Scurrius is a magic weapon setup with no spellbook/purpose; Slayer categories are not boss keys.
    expect(pouchNoteOf('scurrius')).toBeNull();
  });

  it('hands back a frozen entry, so a caller cannot mutate the table', () => {
    const note = pouchNoteOf('nex');
    expect(Object.isFrozen(note)).toBe(true);
  });
});

describe('the migrated pouch-notes data (now in magic-usage.json)', () => {
  it('keeps all 18 legacy spellbook notes', () => {
    expect(Object.keys(notes)).toHaveLength(18);
  });

  it('keys every note on a real boss key (no dead data)', () => {
    for (const key of Object.keys(notes)) {
      expect(BOSS_KEYS.has(key), `pouch-note key "${key}" is not a boss key`).toBe(true);
    }
  });

  it('names a known spellbook and a non-empty purpose for every note', () => {
    for (const [key, note] of Object.entries(notes)) {
      expect(SPELLBOOKS, `${key} spellbook`).toContain(note.spellbook);
      expect(typeof note.purpose === 'string' && note.purpose.length > 0, `${key} purpose`).toBe(true);
    }
  });

  it('exposes each migrated note through pouchNoteOf unchanged', () => {
    for (const [key, note] of Object.entries(notes)) {
      expect(pouchNoteOf(key), key).toEqual(note);
    }
  });
});
