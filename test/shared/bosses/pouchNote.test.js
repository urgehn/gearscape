import { describe, expect, it } from 'vitest';
import { SPELLBOOKS, pouchNoteOf } from '../../../src/shared/bosses/pouchNote.js';
import notes from '../../../src/shared/data/pouch-notes.json';
import bossKeys from '../../../src/shared/data/boss-keys.json';

const BOSS_KEYS = new Set(bossKeys.rows.map((row) => row.key));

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

  it('hands back a frozen entry, so a caller cannot mutate the table', () => {
    const note = pouchNoteOf('nex');
    expect(Object.isFrozen(note)).toBe(true);
  });
});

describe('the curated pouch-notes data', () => {
  it('keys every entry on a real boss key (no dead data)', () => {
    for (const key of Object.keys(notes)) {
      expect(BOSS_KEYS.has(key), `pouch-notes key "${key}" is not a boss key`).toBe(true);
    }
  });

  it('names a known spellbook and a non-empty purpose for every entry', () => {
    for (const [key, note] of Object.entries(notes)) {
      expect(SPELLBOOKS, `${key} spellbook`).toContain(note.spellbook);
      expect(typeof note.purpose === 'string' && note.purpose.length > 0, `${key} purpose`).toBe(true);
    }
  });
});
