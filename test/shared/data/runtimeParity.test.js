// Runtime parity for the wiki-prose removal (licensing "2A"). The bundle now ships the curated
// tables stripped of their wiki quotes, the wear requirements' sentences, and the four wiki notes.
// The app must behave exactly as before, with ONE intended exception: an item whose wear row carried
// a wiki note no longer shows the "The wiki adds: …" clause (N1 = drop the note). These tests run the
// runtime paths that touch the stripped fields against the shipped (stripped) tables and against the
// whole tables with the prose put back from the evidence sidecar, and pin that the only difference is
// the dropped note clause.
import { describe, expect, it } from 'vitest';
import { prayerAnswer } from '../../../src/shared/bosses/prayers.js';
import { tables } from '../../../src/shared/data/index.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { ladderOf } from '../../../src/shared/skilling/ladder.js';
import { fullTable } from './fullTables.js';

const NOW = Date.UTC(2026, 0, 1);

describe('runtime parity: the app reads the stripped bundle as it read the whole tables', () => {
  it('prayerAnswer: the boss prayer answer is byte-for-byte the same without the quotes', () => {
    const full = fullTable('bossPrayers');
    // rowParts() surfaces name, pray, text and source, never the quote: the answer cannot change.
    expect(tables.bossPrayers.rows).toHaveLength(full.rows.length);
    full.rows.forEach((fullRow, at) => {
      const strippedRow = tables.bossPrayers.rows[at];
      expect(strippedRow.key, `row ${at + 1}`).toBe(fullRow.key);
      expect(prayerAnswer({ row: strippedRow }), strippedRow.key).toEqual(prayerAnswer({ row: fullRow }));
    });
  });

  it('skilling SKILL_ITEM: every ladder rung, sourceUrl included, is the same without the quotes', () => {
    const full = fullTable('skilling');
    let itemRungs = 0;
    for (const entry of full.skills) {
      for (const slot of [...new Set(entry.items.map((item) => item.slot))]) {
        const stripped = ladderOf(tables.skilling, entry.skill, slot);
        // SKILL_ITEM reads evidence[0].page for its sourceUrl, which the strip keeps.
        expect(stripped, `${entry.skill}/${slot}`).toEqual(ladderOf(full, entry.skill, slot));
        itemRungs += stripped.filter((rung) => rung.why?.code === 'SKILL_ITEM' && typeof rung.why.sourceUrl === 'string').length;
      }
    }
    // The path is really exercised: some item rung carried a SKILL_ITEM reason with a sourceUrl.
    expect(itemRungs).toBeGreaterThan(0);
  });

  it('UPGRADE_WEAR: the dropped note clause is exactly " The wiki adds: {note}"', () => {
    const sentence = (params) => reasonSentence(reason('UPGRADE_WEAR', params), { now: NOW });
    const withNote = sentence({ requirement: 'Attack 70', note: 'A B C.' });
    const without = sentence({ requirement: 'Attack 70' });
    expect(withNote).toBe('To wear it: Attack 70. Met. The wiki adds: A B C.');
    expect(without).toBe('To wear it: Attack 70. Met.');
    // The one behavioural change: the clause the stripped note no longer adds.
    expect(withNote.slice(without.length)).toBe(' The wiki adds: A B C.');

    const noneWith = reasonSentence(reason('UPGRADE_WEAR_NONE', { says: 'nothing', note: 'A B C.' }), { now: NOW });
    const noneWithout = reasonSentence(reason('UPGRADE_WEAR_NONE', { says: 'nothing' }), { now: NOW });
    expect(noneWith.slice(noneWithout.length)).toBe(' The wiki adds: A B C.');
  });

  it('wear requirements: the shipped rows carry no note, the sidecar keeps the four that were dropped', () => {
    // No shipped row holds a note, so the app never emits the "The wiki adds: …" clause from the data.
    expect(tables.wearRequirements.rows.filter((row) => Object.hasOwn(row, 'note'))).toEqual([]);
    // The whole table keeps exactly the four wiki notes the strip took out (the N1 change).
    const notes = fullTable('wearRequirements').rows.filter((row) => typeof row.note === 'string');
    expect(notes).toHaveLength(4);
    expect(notes.every((row) => Array.isArray(row.names) && row.names.length > 0)).toBe(true);
  });
});
