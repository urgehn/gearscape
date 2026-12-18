// The boss-mechanics catalogue skeleton (B6.0): only derived fields, provenance, and a reviewed flag.
// The drift guard re-derives every value from the sources, independently of the generator.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildBossMechanics } from '../../../scripts/data/build-boss-mechanics.mjs';
import { LENGTHS, LEVELS, REWARDS } from '../../../src/shared/playstyle/model.js';
import { featuresOf, WEIGHTS } from '../../../src/shared/bosses/mechanicsFeatures.js';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const json = (file) => JSON.parse(read(`src/shared/data/${file}`));

const mechanics = json('boss-mechanics.json');
const bossKeys = json('boss-keys.json').rows;
const prayerRows = new Map(json('boss-prayers.json').rows.map((row) => [row.key, row]));
const ORDER = ['melee', 'magic', 'missiles'];
const authored = json('boss-mechanics-authored.json');
const ESTIMATE = [
  'prayerSwitching', 'style', 'social', 'length', 'rewardExtra',
  'complexity', 'movement', 'positioning', 'specialAttacks', 'gearSwitching',
];
const FEEL_LEVELS = ['complexity', 'movement', 'positioning'];
const FEEL_BOOLS = ['specialAttacks', 'gearSwitching'];
const DERIVED_CONTEXT = ['wilderness', 'slayerTask'];
const REWARD_EXTRA = ['uniques', 'pet', 'progression'];
const ALLOWED_FIELDS = ['key', 'prayerStyles', 'rewardGp', ...DERIVED_CONTEXT, ...ESTIMATE, 'source', 'evidence', 'reviewed'];
const rowOf = (key) => mechanics.rows.find((r) => r.key === key);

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

  it('registers only the authored estimate fields under estimate[], and rows carry only allowed fields', () => {
    expect(mechanics.estimate).toEqual(ESTIMATE);
    for (const other of ['prayerStyles', 'rewardGp', 'wilderness', 'slayerTask', 'key', 'source', 'evidence', 'reviewed']) {
      expect(mechanics.estimate).not.toContain(other);
    }
    const seen = new Set();
    for (const row of mechanics.rows) {
      const extra = Object.keys(row).filter((field) => !ALLOWED_FIELDS.includes(field));
      expect(extra, row.key).toEqual([]);
      for (const field of ['key', 'prayerStyles', 'rewardGp', 'source', 'evidence', 'reviewed']) {
        expect(Object.hasOwn(row, field), `${row.key}.${field}`).toBe(true);
      }
      for (const field of ESTIMATE) if (Object.hasOwn(row, field)) seen.add(field);
    }
    expect([...seen].sort()).toEqual([...ESTIMATE].sort());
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
      expect(Array.isArray(row.reviewed), row.key).toBe(true);
      expect(new Set(row.reviewed).size, `${row.key} reviewed duplicates`).toBe(row.reviewed.length);
      for (const field of row.reviewed) {
        expect(ESTIMATE, `${row.key}.${field}`).toContain(field);
        expect(Object.hasOwn(row, field), `${row.key}.${field} present`).toBe(true);
        expect(row[field], `${row.key}.${field}`).not.toBeNull();
        expect([...DERIVED_CONTEXT, 'prayerStyles', 'rewardGp']).not.toContain(field);
      }
      expect(Object.hasOwn(row, 'validated'), row.key).toBe(false);
    }
  });

  it('carries no boss-prayers prose in the catalogue rows', () => {
    const prose = [];
    for (const row of prayerRows.values()) {
      if (row.note) prose.push(row.note);
      for (const part of row.parts) if (part.text) prose.push(part.text);
    }
    expect(prose.length).toBeGreaterThan(0);
    const rowsRaw = JSON.stringify(mechanics.rows);
    for (const text of prose) expect(rowsRaw.includes(text)).toBe(false);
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

  describe('authored estimates (B6.2)', () => {
    it('keeps every present estimate inside its enum, never null', () => {
      for (const row of mechanics.rows) {
        if (Object.hasOwn(row, 'prayerSwitching')) expect([true, false], row.key).toContain(row.prayerSwitching);
        if (Object.hasOwn(row, 'style')) expect(['melee', 'ranged', 'magic', 'mixed'], row.key).toContain(row.style);
        if (Object.hasOwn(row, 'social')) expect(['solo', 'group', 'either'], row.key).toContain(row.social);
        if (Object.hasOwn(row, 'length')) expect(LENGTHS, row.key).toContain(row.length);
        if (Object.hasOwn(row, 'rewardExtra')) {
          expect(Array.isArray(row.rewardExtra), row.key).toBe(true);
          expect(row.rewardExtra.length, row.key).toBeGreaterThan(0);
          for (const el of row.rewardExtra) expect(REWARD_EXTRA, row.key).toContain(el);
        }
        for (const field of ESTIMATE) expect(row[field], `${row.key}.${field}`).not.toBeNull();
      }
    });

    it('uses exactly the existing LENGTHS enum and never gp in rewardExtra (B6.3)', () => {
      expect(LENGTHS).toEqual(['short', 'long']);
      expect(REWARDS).toEqual(['gp', ...REWARD_EXTRA]);
      for (const row of mechanics.rows) {
        expect(row.rewardExtra ?? [], row.key).not.toContain('gp');
      }
    });

    it('treats unknown length/rewardExtra as no claim, never a negative (B6.3)', () => {
      for (const view of [{}, { length: null }, { rewardExtra: [] }, { length: undefined, rewardExtra: null }]) {
        const tokens = [...featuresOf(view).keys()];
        expect(tokens.filter((t) => t.startsWith('length:') || t.startsWith('rewardExtra:'))).toEqual([]);
      }
    });

    it('keeps reward a weak context, not a combat-similarity token (B6.3)', () => {
      expect(WEIGHTS.rewardExtra).toBe(WEIGHTS.rewardGp);
      expect(WEIGHTS.rewardExtra).toBeLessThan(WEIGHTS.style);
      expect(WEIGHTS.rewardExtra).toBeLessThan(WEIGHTS.prayerSwitching);
      expect(read('src/shared/bosses/mechanicsFeatures.js')).not.toContain('boss-mechanics');
    });

    it('does not feed catalogue length into similarity this batch (B6.3 isolation)', () => {
      for (const file of ['src/shared/playstyle/recommend.js', 'src/shared/bosses/mechanicsFeatures.js']) {
        expect(read(file), file).not.toContain('boss-mechanics');
      }
    });

    it('locks the coverage counts over all 71 keys', () => {
      expect(mechanics.rows).toHaveLength(71);
      const count = (field) => mechanics.rows.filter((r) => Object.hasOwn(r, field)).length;
      expect(count('prayerSwitching')).toBe(70);
      expect(count('style')).toBe(6);
      expect(count('social')).toBe(63);
      expect(count('length')).toBe(63);
      expect(count('rewardExtra')).toBe(66);
    });

    it('is pinned to the authored source (drift guard)', () => {
      expect(Object.keys(authored.rows).sort()).toEqual(bossKeys.map((b) => b.key).sort());
      expect(authored.estimate).toEqual(ESTIMATE);
      for (const boss of bossKeys) {
        const row = rowOf(boss.key);
        const src = authored.rows[boss.key] ?? {};
        for (const field of ESTIMATE) {
          const present = src[field] != null && !(Array.isArray(src[field]) && src[field].length === 0);
          expect(Object.hasOwn(row, field), `${boss.key}.${field} presence`).toBe(present);
          if (present) expect(row[field], `${boss.key}.${field}`).toEqual(src[field]);
        }
        expect(row.reviewed, `${boss.key} reviewed`).toEqual(ESTIMATE.filter((f) => (src.reviewed ?? []).includes(f)));
      }
    });

    it('locks the manual prayerSwitching corrections', () => {
      for (const key of ['barrows-chests', 'dagannoth-prime', 'dagannoth-rex', 'dagannoth-supreme', 'abyssal-sire', 'kalphite-queen']) {
        expect(rowOf(key).prayerSwitching, key).toBe(true);
      }
      // spindel etc. stay false after review: their own grounding is a single standard overhead.
      for (const key of ['commander-zilyana', 'hespori', 'kril-tsutsaroth', 'sarachnis', 'spindel']) {
        expect(rowOf(key).prayerSwitching, key).toBe(false);
      }
      for (const key of ['the-royal-titans']) {
        expect(Object.hasOwn(rowOf(key), 'prayerSwitching'), key).toBe(false);
      }
    });

    it('treats the six Wilderness demi-bosses consistently (reconciled 2026-12-18): white-orb Callisto/Artio switch overheads (true), the other four hold one overhead (false)', () => {
      // Callisto/Artio have a white orb (Protect from Magic) alongside melee (Protect from Melee) -> required overhead switch.
      for (const key of ['callisto', 'artio']) {
        expect(rowOf(key).prayerSwitching, key).toBe(true);
      }
      for (const key of ['venenatis', 'spindel', 'vetion', 'calvarion']) {
        expect(rowOf(key).prayerSwitching, key).toBe(false);
      }
    });

    it('never contradicts traits.js (test 10)', async () => {
      const { BOSS_TRAITS, TRAIT_OVERRIDES } = await import('../../../src/shared/playstyle/traits.js');
      let compared = 0;
      for (const [key, traits] of Object.entries(BOSS_TRAITS)) {
        const row = rowOf(key);
        if (!row) continue;
        for (const field of ['style', 'social']) {
          if (TRAIT_OVERRIDES[key]?.[field]) continue; // an intentional, documented override is allowed (findTraitConflicts audits it)
          if (traits[field] != null && Object.hasOwn(row, field)) {
            expect(row[field], `${key}.${field}`).toBe(traits[field]);
            compared += 1;
          }
        }
      }
      expect(compared).toBeGreaterThan(0);
    });
  });

  describe('combat-feel estimates and derived context (B6.4)', () => {
    const count = (field) => mechanics.rows.filter((r) => Object.hasOwn(r, field)).length;
    const dist = (field) => {
      const out = {};
      for (const r of mechanics.rows) if (Object.hasOwn(r, field)) out[String(r[field])] = (out[String(r[field])] ?? 0) + 1;
      return out;
    };

    it('exports the LEVELS enum, frozen', () => {
      expect(LEVELS).toEqual(['low', 'medium', 'high']);
      expect(Object.isFrozen(LEVELS)).toBe(true);
    });

    it('keeps every present feel value inside its enum, never null', () => {
      for (const row of mechanics.rows) {
        for (const f of FEEL_LEVELS) if (Object.hasOwn(row, f)) expect(LEVELS, `${row.key}.${f}`).toContain(row[f]);
        for (const f of FEEL_BOOLS) if (Object.hasOwn(row, f)) expect(typeof row[f], `${row.key}.${f}`).toBe('boolean');
      }
    });

    it('locks the feel coverage and distributions', () => {
      for (const f of [...FEEL_LEVELS, ...FEEL_BOOLS]) expect(count(f), f).toBe(48);
      expect(dist('complexity')).toEqual({ low: 6, medium: 21, high: 21 });
      expect(dist('movement')).toEqual({ low: 15, medium: 12, high: 21 });
      expect(dist('positioning')).toEqual({ low: 8, medium: 18, high: 22 });
      expect(dist('specialAttacks')).toEqual({ true: 33, false: 15 });
      expect(dist('gearSwitching')).toEqual({ true: 12, false: 36 });
      expect(dist('prayerSwitching')).toEqual({ true: 36, false: 34 });
      const none = mechanics.rows.filter((r) => ![...FEEL_LEVELS, ...FEEL_BOOLS].some((f) => Object.hasOwn(r, f)));
      expect(none).toHaveLength(23);
    });

    it('pins the feel axes to the authored source over all 71 (drift guard)', () => {
      for (const boss of bossKeys) {
        const row = rowOf(boss.key);
        const src = authored.rows[boss.key] ?? {};
        for (const f of [...FEEL_LEVELS, ...FEEL_BOOLS]) {
          expect(Object.hasOwn(row, f), `${boss.key}.${f} presence`).toBe(src[f] != null);
          if (src[f] != null) expect(row[f], `${boss.key}.${f}`).toBe(src[f]);
        }
      }
    });

    it('derives wilderness and slayerTask as booleans on all 71, from boss-keys', () => {
      expect(bossKeys.filter((b) => b.wilderness != null)).toHaveLength(11);
      for (const boss of bossKeys) {
        const row = rowOf(boss.key);
        expect(row.wilderness, boss.key).toBe(boss.wilderness != null);
        expect(row.slayerTask, boss.key).toBe(typeof boss.slayerTaskName === 'string' && boss.slayerTaskName.length > 0);
        expect(typeof row.wilderness, boss.key).toBe('boolean');
        expect(typeof row.slayerTask, boss.key).toBe('boolean');
      }
      expect(mechanics.rows.filter((r) => r.wilderness)).toHaveLength(11);
      expect(mechanics.rows.filter((r) => r.slayerTask)).toHaveLength(41);
    });

    it('keeps derived context out of estimate[] and stores no task name', () => {
      for (const f of DERIVED_CONTEXT) {
        expect(mechanics.estimate).not.toContain(f);
        expect(authored.estimate).not.toContain(f);
      }
      expect(JSON.stringify(mechanics.rows)).not.toContain('slayerTaskName');
    });

    it('treats unknown feel as no claim, never a negative token', () => {
      const tokens = [...featuresOf({}).keys()];
      expect(tokens.filter((t) => /^(complexity|movement|positioning|specialAttacks|gearSwitching)/.test(t))).toEqual([]);
      const obor = rowOf('obor');
      for (const f of [...FEEL_LEVELS, ...FEEL_BOOLS]) expect(Object.hasOwn(obor, f), f).toBe(false);
    });
  });

  describe('per-field review sign-off (B6.5)', () => {
    const APPROVED = {
      'kalphite-queen': ['prayerSwitching'],
      'dagannoth-prime': ['gearSwitching'],
      'dagannoth-rex': ['gearSwitching'],
      'dagannoth-supreme': ['gearSwitching'],
      'tombs-of-amascut': ['gearSwitching'],
      'tombs-of-amascut-expert-mode': ['gearSwitching'],
      'kril-tsutsaroth': ['specialAttacks'],
    };

    it('locks exactly the seven approved sign-offs and nothing else', () => {
      const reviewed = mechanics.rows.filter((r) => r.reviewed.length > 0);
      expect(reviewed).toHaveLength(7);
      for (const row of mechanics.rows) expect(row.reviewed, row.key).toEqual(APPROVED[row.key] ?? []);
    });

    const base = () => ({
      keys: [{ key: 'x', wilderness: null, slayerTaskName: null, moneyMaking: [], source: 'https://e.test/x' }],
      authored: { x: { prayerSwitching: true, specialAttacks: false } },
      prayers: [],
    });

    it('builds the normal catalogue with boolean derived context on all 71 rows', () => {
      const out = buildBossMechanics();
      expect(out.rows).toHaveLength(71);
      for (const row of out.rows) {
        expect(typeof row.wilderness, row.key).toBe('boolean');
        expect(typeof row.slayerTask, row.key).toBe('boolean');
      }
      expect(out.rows.filter((r) => r.wilderness)).toHaveLength(11);
      expect(out.rows.filter((r) => r.slayerTask)).toHaveLength(41);
      expect(out).toEqual(mechanics);
    });

    it('throws when a boss-keys row lacks wilderness or slayerTaskName', () => {
      for (const field of ['wilderness', 'slayerTaskName']) {
        const input = base();
        delete input.keys[0][field];
        expect(() => buildBossMechanics(input), field).toThrow(new RegExp(`"x".*${field}`));
      }
      expect(() => buildBossMechanics(base())).not.toThrow();
    });

    it('throws on an invalid reviewed entry, naming the boss and field', () => {
      const cases = {
        wilderness: [['wilderness'], /^x: reviewed field "wilderness" is not an authored estimate field$/],
        slayerTask: [['slayerTask'], /^x: reviewed field "slayerTask" is not an authored estimate field$/],
        prayerStyles: [['prayerStyles'], /^x: reviewed field "prayerStyles" is not an authored estimate field$/],
        rewardGp: [['rewardGp'], /^x: reviewed field "rewardGp" is not an authored estimate field$/],
        source: [['source'], /^x: reviewed field "source" is not an authored estimate field$/],
        absent: [['gearSwitching'], /^x: reviewed field "gearSwitching" has no authored value$/],
        duplicate: [['specialAttacks', 'specialAttacks'], /^x: reviewed field "specialAttacks" is listed twice$/],
        nonString: [[7], /^x: reviewed entry 7 is not a string$/],
      };
      for (const [name, [list, re]] of Object.entries(cases)) {
        const input = base();
        input.authored.x.reviewed = list;
        expect(() => buildBossMechanics(input), name).toThrow(re);
      }
      const ok = base();
      ok.authored.x.reviewed = ['specialAttacks', 'prayerSwitching'];
      expect(buildBossMechanics(ok).rows[0].reviewed).toEqual(['prayerSwitching', 'specialAttacks']);
    });
  });
});
