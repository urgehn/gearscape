// The wiki-evidence split (scripts/data/evidence.mjs): the prose kept out of the bundle must go back
// exactly where it came from. The invariant pinned here is that applying the sidecar to the stripped
// table reproduces the whole table, nulls and all, so the validators run against the same data they
// always did. The real shipped files are checked for that too, against the sidecar on disk.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DATA_DIR, MANIFEST_KEY, PROSE_FILES, STRIP_KEYS, applyEvidence, buildManifest, readSidecar, splitEvidence, verifyManifest, withEvidence,
} from '../../../scripts/data/evidence.mjs';

// A made-up table with prose at several depths: a standalone quote, quotes inside an evidence list,
// a quote in an array of parts, and (for the wear keys) a string sentence, a null sentence and a note.
const SAMPLE = Object.freeze({
  generatedAt: '2026-12-12',
  rows: [
    { key: 'a', quote: 'a standalone quote', evidence: [{ page: 'A', quote: 'first' }, { page: 'B', quote: 'second' }], note: 'kept note' },
    { key: 'b', parts: [{ name: 'P1', quote: 'part quote one' }, { name: 'P2', quote: 'part quote two' }] },
  ],
});

describe('splitEvidence / applyEvidence', () => {
  it('a file with no prose comes back whole, with no records', () => {
    const { stripped, entries } = splitEvidence('boss-icons.json', SAMPLE);
    expect(entries).toEqual([]);
    expect(stripped).toEqual(SAMPLE);
  });

  it('strips every quote and puts it back exactly', () => {
    const { stripped, entries } = splitEvidence('skilling.json', SAMPLE);
    // No quote survives anywhere in the stripped table; the kept note stays.
    expect(JSON.stringify(stripped)).not.toMatch(/"quote"/);
    expect(stripped.rows[0].evidence).toEqual([{ page: 'A' }, { page: 'B' }]);
    expect(stripped.rows[0].note).toBe('kept note');
    expect(entries).toHaveLength(5);
    expect(applyEvidence('skilling.json', stripped, entries)).toEqual(SAMPLE);
  });

  it('strips the wear sentence and note, null sentences included, and restores them', () => {
    const wear = {
      generatedAt: '2026-12-12',
      about: 'x',
      rows: [
        { names: ['A'], page: 'A', sentence: 'needs 70 Attack', says: 'requirement', note: 'a wiki note', reviewed: true },
        { names: ['B'], page: 'B', sentence: null, says: 'nothing', reviewed: true },
      ],
    };
    const { stripped, entries } = splitEvidence('wear-requirements.json', wear);
    expect(JSON.stringify(stripped)).not.toMatch(/"sentence"|"note"/);
    expect(Object.keys(stripped.rows[1])).toEqual(['names', 'page', 'says', 'reviewed']);
    // The null sentence is recorded too, so the inverse is exact.
    expect(entries.some((entry) => entry.value === null)).toBe(true);
    expect(applyEvidence('wear-requirements.json', stripped, entries)).toEqual(wear);
  });

  it('fails loudly on drift: a missing parent, and a field that was never stripped', () => {
    const { stripped } = splitEvidence('skilling.json', SAMPLE);
    expect(() => applyEvidence('skilling.json', stripped, [{ path: ['rows', 9, 'quote'], value: 'x' }]))
      .toThrow(/has no parent/);
    expect(() => applyEvidence('skilling.json', stripped, [{ path: ['generatedAt'], value: 'x' }]))
      .toThrow(/already in the stripped table/);
  });
});

describe('the shipped files and the sidecar on disk', () => {
  const sidecar = readSidecar();

  it.each(PROSE_FILES)('%s: the stripped file and the sidecar rebuild a self-consistent whole', (file) => {
    const stripped = JSON.parse(readFileSync(path.join(DATA_DIR, file), 'utf8'));
    const full = withEvidence(file, stripped);
    // Re-splitting the rebuilt table reproduces exactly what is on disk and in the sidecar.
    const again = splitEvidence(file, full);
    expect(again.stripped).toEqual(stripped);
    expect(again.entries).toEqual(sidecar[file]);
    // Every stripped key is a key the sidecar knows how to restore.
    for (const key of STRIP_KEYS[file]) expect(JSON.stringify(stripped)).not.toContain(`"${key}":`);
  });
});

describe('the revision manifest binds the sidecar to one revision of the files', () => {
  it('passes for the sidecar on disk against the shipped files', () => {
    expect(() => verifyManifest(readSidecar())).not.toThrow();
  });

  it('throws, naming the file, when a stripped file no longer matches its hash', () => {
    const good = buildManifest({ builtAt: '2026-12-16' });
    const tampered = { [MANIFEST_KEY]: { ...good, files: { ...good.files, 'skilling.json': '0'.repeat(64) } } };
    expect(() => verifyManifest(tampered)).toThrow(/different revision of skilling\.json/);
  });

  it('throws when there is no manifest, and when the schema is unknown', () => {
    expect(() => verifyManifest({})).toThrow(/no revision manifest/);
    expect(() => verifyManifest({ [MANIFEST_KEY]: { ...buildManifest({}), schemaVersion: '0' } })).toThrow(/schema 0/);
  });
});
