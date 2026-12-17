// The three-register explanation builders, and the two honesty rules the design insists on: no line
// ever claims the player's taste, and a cold-start account sees facts only.
import { describe, expect, it } from 'vitest';
import { REGISTERS, explainWhy, factLines, guessLines, youLines } from '../../../src/shared/playstyle/explain.js';

// Grammar that would assert the player's taste rather than report what they told the app. If any
// builder ever produces one of these, the register discipline has broken.
const BANNED = [/you (like|enjoy|love)/i, /suits? you/i, /might suit/i, /you('?re| are) (into|a fan)/i, /we think you/i];

const wildRow = { wilderness: true, state: 'caution' };
const readyRow = { state: 'ready', onTask: true };

describe('factLines', () => {
  it('states Wilderness, Slayer task and readiness as facts', () => {
    expect(factLines(wildRow).some((l) => /Wilderness/.test(l.text))).toBe(true);
    const ready = factLines(readyRow);
    expect(ready.every((l) => l.register === 'fact')).toBe(true);
    expect(ready.some((l) => /Slayer task/.test(l.text))).toBe(true);
    expect(ready.some((l) => /cover the usual setup/.test(l.text))).toBe(true);
  });

  it("does not claim a Slayer task when onTask is 'unknown'", () => {
    expect(factLines({ state: 'ready', onTask: 'unknown' }).some((l) => /Slayer task/.test(l.text))).toBe(false);
  });
});

describe('youLines', () => {
  it('emits a backed line for a star, an already-doing and a postpone', () => {
    expect(youLines({ favourite: true })).toEqual([{ register: 'you', text: 'You starred this.' }]);
    expect(youLines({ doing: true })[0].text).toMatch(/already doing/);
    expect(youLines({ latestDecision: { action: 'postpone' } })[0].text).toMatch(/set this aside/);
    expect(youLines({ latestDecision: { action: 'accept' } })[0].text).toMatch(/said yes/);
  });

  it('emits a preference line only when the preference bears on THIS boss', () => {
    // matches the boss's authored style → emitted
    const match = youLines({ preferences: { style: 'magic' }, traits: { style: 'magic' } });
    expect(match.some((l) => l.register === 'you' && /prefer magic/.test(l.text))).toBe(true);
    // preference set, but this boss's style differs → no you-line (it does not explain this boss)
    const mismatch = youLines({ preferences: { style: 'magic' }, traits: { style: 'ranged' } });
    expect(mismatch).toEqual([]);
    // avoid-wilderness only speaks up on a Wilderness boss
    expect(youLines({ preferences: { avoidWilderness: true }, row: wildRow })[0].text).toMatch(/out of the Wilderness/);
    expect(youLines({ preferences: { avoidWilderness: true }, row: readyRow })).toEqual([]);
  });

  it('emits nothing with no backing', () => {
    expect(youLines({})).toEqual([]);
    expect(youLines({ preferences: {}, traits: {} })).toEqual([]);
  });
});

describe('guessLines', () => {
  it('describes the activity, hedged, never the player', () => {
    expect(guessLines({ traits: { style: 'mixed' } })[0]).toEqual({ register: 'guess', text: 'Usually fought with two styles (switching mid-fight).' });
    expect(guessLines({ traits: { social: 'group' } })[0].text).toBe('Usually done in a team.');
    expect(guessLines({ traits: {} })).toEqual([]);
  });
});

describe('honesty rules', () => {
  it('no builder ever asserts the player\'s taste', () => {
    const corpus = [
      ...factLines(wildRow),
      ...factLines(readyRow),
      ...youLines({ preferences: { style: 'magic', social: 'group', length: 'short', avoidWilderness: true }, traits: { style: 'magic', social: 'group', length: 'short' }, row: wildRow, favourite: true, doing: true, latestDecision: { action: 'postpone' } }),
      ...guessLines({ traits: { style: 'magic', social: 'group', length: 'long' } }),
    ];
    for (const { text } of corpus) {
      for (const pattern of BANNED) expect(pattern.test(text), `banned grammar in: ${text}`).toBe(false);
    }
  });

  it('every line carries a known register and non-empty text', () => {
    const all = explainWhy({ row: wildRow, cold: false, preferences: { style: 'magic' }, traits: { style: 'magic', social: 'group' }, favourite: true });
    expect(all.length).toBeGreaterThan(0);
    for (const l of all) {
      expect(REGISTERS).toContain(l.register);
      expect(l.text.length).toBeGreaterThan(0);
    }
  });
});

describe('explainWhy cold start', () => {
  it('shows facts only — no you, no guess — even when traits and a star exist', () => {
    const cold = explainWhy({ row: wildRow, cold: true, preferences: { style: 'magic' }, traits: { style: 'magic', social: 'group' }, favourite: true });
    expect(cold.every((l) => l.register === 'fact')).toBe(true);
    expect(cold.some((l) => l.register === 'you')).toBe(false);
    expect(cold.some((l) => l.register === 'guess')).toBe(false);
  });

  it('once not cold, orders facts, then you, then guess', () => {
    const warm = explainWhy({ row: wildRow, cold: false, preferences: { style: 'magic' }, traits: { style: 'magic', social: 'group' }, favourite: true });
    const order = warm.map((l) => l.register);
    const firstYou = order.indexOf('you');
    const firstGuess = order.indexOf('guess');
    const lastFact = order.lastIndexOf('fact');
    expect(lastFact).toBeLessThan(firstYou);
    expect(firstYou).toBeLessThan(firstGuess);
  });
});
