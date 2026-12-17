// The boss-mechanics catalogue skeleton (B6.0): only derived fields, provenance, and a reviewed flag.
// The drift guard re-derives every value from the sources, independently of the generator.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const json = (file) => JSON.parse(read(`src/shared/data/${file}`));

const mechanics = json('boss-mechanics.json');
const bossKeys = json('boss-keys.json').rows;
const prayerRows = new Map(json('boss-prayers.json').rows.map((row) => [row.key, row]));
const ORDER = ['melee', 'magic', 'missiles'];
const ALLOWED_FIELDS = ['evidence', 'key', 'prayerStyles', 'reviewed', 'rewardGp', 'source'];

describe('boss-mechanics.json', () => {
  it('has one row per boss key, none twice, all 71 present, in boss-keys order', () => {
    const keys = mechanics.rows.map((row) => row.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(bossKeys).toHaveLength(71);
    expect(keys).toEqual(bossKeys.map((row) => row.key));
  });

  it('keeps the derived enums valid, de-duplicated and in PRAYERS order', () => {
    for (const row of mechanics.rows) {
      expect(Array.isArray(row.prayerStyles), row.key).toBe(true);
      for (const style of row.prayerStyles) expect(ORDER, row.key).toContain(style);
      expect(row.prayerStyles, row.key).toEqual(ORDER.filter((style) => row.prayerStyles.includes(style)));
      expect(typeof row.rewardGp, row.key).toBe('boolean');
    }
  });

  it('registers no derived or unknown field under estimate, and rows carry only the six fields', () => {
    expect(Array.isArray(mechanics.estimate)).toBe(true);
    for (const derived of ['prayerStyles', 'rewardGp', 'key', 'source', 'evidence', 'reviewed']) {
      expect(mechanics.estimate).not.toContain(derived);
    }
    for (const row of mechanics.rows) {
      const extra = Object.keys(row).filter((field) => !ALLOWED_FIELDS.includes(field) && !mechanics.estimate.includes(field));
      expect(extra, row.key).toEqual([]);
      expect(Object.keys(row).sort(), row.key).toEqual(ALLOWED_FIELDS);
    }
  });

  it('matches its sources (drift guard)', () => {
    for (const boss of bossKeys) {
      const row = mechanics.rows.find((r) => r.key === boss.key);
      const parts = prayerRows.get(boss.key)?.parts ?? [];
      const used = new Set(parts.flatMap((part) => part.pray));
      expect(row.prayerStyles, boss.key).toEqual(ORDER.filter((style) => used.has(style)));
      expect(row.rewardGp, boss.key).toBe(Array.isArray(boss.moneyMaking) && boss.moneyMaking.length > 0);
      expect(row.source, boss.key).toEqual(boss.source);
      const pages = [];
      for (const part of parts) if (!pages.includes(part.source)) pages.push(part.source);
      expect(row.evidence, boss.key).toEqual(pages.map((page) => ({ page })));
    }
  });

  it('has well-formed provenance', () => {
    expect(mechanics.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(typeof mechanics.about).toBe('string');
    for (const row of mechanics.rows) {
      // boss-keys.json gives four bosses a list of source URLs; it is carried over unchanged.
      const urls = Array.isArray(row.source) ? row.source : [row.source];
      expect(urls.length, row.key).toBeGreaterThan(0);
      for (const url of urls) expect(url, row.key).toMatch(/^https?:\/\/\S+$/);
      expect(Array.isArray(row.evidence), row.key).toBe(true);
      for (const entry of row.evidence) {
        expect(Object.keys(entry), row.key).toEqual(['page']);
        expect(typeof entry.page, row.key).toBe('string');
      }
      expect(typeof row.reviewed, row.key).toBe('boolean');
      expect(row.reviewed, row.key).toBe(false);
      expect(Object.hasOwn(row, 'validated'), row.key).toBe(false);
    }
  });

  it('carries no boss-prayers prose', () => {
    const prose = [];
    for (const row of prayerRows.values()) {
      if (row.note) prose.push(row.note);
      for (const part of row.parts) if (part.text) prose.push(part.text);
    }
    expect(prose.length).toBeGreaterThan(0);
    const raw = read('src/shared/data/boss-mechanics.json');
    for (const text of prose) expect(raw.includes(text)).toBe(false);
    for (const row of mechanics.rows) {
      expect(Object.hasOwn(row, 'text')).toBe(false);
      expect(Object.hasOwn(row, 'note')).toBe(false);
      for (const entry of row.evidence) expect(entry.page.length).toBeLessThan(80);
      for (const url of [row.source].flat()) expect(url.length).toBeLessThan(200);
    }
  });

  it('is not wired into the Advisor', () => {
    expect(read('src/shared/playstyle/recommend.js')).not.toContain('boss-mechanics');
  });
});
