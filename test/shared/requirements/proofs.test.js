// What proves a requirement the wiki writes in words (src/shared/requirements/proofs.js): a kill
// count, an item found, a sum of levels. The accounts are invented for the test.
import { describe, expect, it } from 'vitest';
import { manualMarkId } from '../../../src/shared/account.js';
import { describeReq, evaluateReq, markOf } from '../../../src/shared/requirements/evaluate.js';
import { allProofs, proofOf } from '../../../src/shared/requirements/proofs.js';
import { reqReason } from '../../../src/shared/requirements/reqReason.js';
import { reason } from '../../../src/shared/setup/reasons.js';
import bossKeys from '../../../src/shared/data/boss-keys.json';
import { index } from '../setup/data.js';

const manual = (text) => ({ t: 'manual', text });
// kc: kill counts by boss key. items: what the synced containers hold. levels: skill → level.
function ctxOf({ kc = {}, items = [], levels = null, unlocks = {} } = {}) {
  const sections = levels === null ? {} : { skills: { value: Object.fromEntries(Object.entries(levels).map(([skill, level]) => [skill, { level, xp: null, rank: null }])), at: 1, source: 'exporter' } };
  return {
    account: { id: 'test', sections, manual: { owned: [], unlocks, quests: {}, unusable: [] } },
    counts: new Map(items.map((id) => [id, 1])), complete: true, kcOf: (boss) => kc[boss] ?? null, onTaskFor: () => 'unknown',
  };
}
const statusOf = (text, given) => evaluateReq(manual(text), ctxOf(given)).status;

describe('proofs', () => {
  it('proofs: a kill count proves the line, and the lack of one says nothing', () => {
    const cave = 'Completion of the TzHaar Fight Cave';
    expect(statusOf(cave, { kc: { 'tztok-jad': 1 } })).toBe('met');
    expect(statusOf(cave, { kc: { 'tzkal-zuk': 2 } })).toBe('met');
    expect(statusOf(cave, { items: [6570] })).toBe('met');
    expect(statusOf(cave, { kc: { 'tztok-jad': 0 } })).toBe('unknown');
    expect(statusOf(cave)).toBe('unknown');
    expect(statusOf('Completion of the Chambers of Xeric', { kc: { 'chambers-of-xeric-challenge-mode': 1 } })).toBe('met');

    const generals = 'Defeat all God Wars Dungeon generals, except Nex.';
    const four = { 'general-graardor': 5, 'commander-zilyana': 1, kreearra: 1, 'kril-tsutsaroth': 2 };
    expect(statusOf(generals, { kc: four })).toBe('met');
    expect(statusOf(generals, { kc: { ...four, kreearra: 0 } })).toBe('unknown');
    const wilderness = "Defeat Callisto/Artio, Venenatis/Spindel, and Vet'ion/Calvar'ion";
    expect(statusOf(wilderness, { kc: { artio: 1, venenatis: 1, calvarion: 1 } })).toBe('met');
    expect(statusOf(wilderness, { kc: { artio: 1, callisto: 4, calvarion: 1 } })).toBe('unknown');
  });

  it('proofs: the items found prove a set and a helmet', () => {
    const set = 'Acquire and wear any complete void set';
    // The ranger helm, the elite top, the plain robe with its ornament and the locked gloves.
    expect(statusOf(set, { items: [11664, 13072, 26465, 24182] })).toBe('met');
    expect(statusOf(set, { items: [13072, 26465, 24182] })).toBe('unknown');
    expect(statusOf('Acquire a prospector helmet from the Motherlode Mine', { items: [12013] })).toBe('met');
    expect(statusOf('Access to at least one of the three god spells', { items: [21791] })).toBe('met');
  });

  it("proofs: the rule of the Warriors' Guild is known whole, and says no as well", () => {
    const guild = "Access to the Warriors' Guild";
    expect(statusOf(guild, { levels: { attack: 70, strength: 60 } })).toBe('met');
    expect(statusOf(guild, { levels: { attack: 30, strength: 99 } })).toBe('met');
    expect(statusOf(guild, { levels: { attack: 60, strength: 69 } })).toBe('unmet');
    expect(statusOf(guild)).toBe('unknown');
  });

  it('proofs: a proven line leaves nothing to confirm, and the mark of the user still answers', () => {
    const line = manual('Completion of the Chambers of Xeric');
    expect(markOf(line, ctxOf())).toEqual({ id: manualMarkId(line.text), have: false });
    expect(markOf(line, ctxOf({ kc: { 'chambers-of-xeric': 3 } }))).toBeNull();
    const marked = ctxOf({ unlocks: { [manualMarkId(line.text)]: true } });
    expect(markOf(line, marked)).toEqual({ id: manualMarkId(line.text), have: true });
    expect(reqReason(line, marked).reason.code).toBe('REQ_MARKED');
    expect(reqReason(line, ctxOf({ kc: { 'chambers-of-xeric': 3 } })).reason).toEqual(reason('REQ_MET', { text: line.text }));
    // Any other line in words stays the user's to answer.
    expect(proofOf('Access to Barbarian Fishing')).toBeNull();
    expect(proofOf(null)).toBeNull();
    expect(statusOf('Access to Barbarian Fishing', { kc: { 'tztok-jad': 1 } })).toBe('unknown');
  });

  it('proofs: every boss is one of boss-keys.json, and every item the slices hold has the name it is proven by', () => {
    const keys = new Set(bossKeys.bosses?.map((boss) => boss.key) ?? bossKeys.rows.map((boss) => boss.key));
    const leaves = [];
    const walk = (req) => (Array.isArray(req.of) ? req.of.forEach(walk) : leaves.push(req));
    for (const proof of allProofs()) {
      walk(proof.req);
      expect(describeReq(proof.req), proof.text).not.toContain('unknown');
    }
    for (const { boss } of leaves.filter((leaf) => leaf.t === 'kc')) expect(keys.has(boss), boss).toBe(true);
    const families = [/^void .* helm/i, /^(void knight|elite void) top/i, /^(void knight|elite void) robe/i, /^void knight gloves/i, /^fire (max )?cape/i, /^infernal (max )?cape/i, /cape/i, /^(golden )?prospector helmet/i];
    let named = 0;
    for (const leaf of leaves.filter((each) => each.t === 'item')) {
      for (const id of leaf.anyOf) {
        const name = index().nameOf(id);
        if (typeof name !== 'string' || /^item \d+$/i.test(name)) continue;
        named += 1;
        expect(families.some((family) => family.test(name)), `${id}: ${name}`).toBe(true);
      }
    }
    expect(named).toBeGreaterThan(8);
  });
});
