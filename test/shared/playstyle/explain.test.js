// The three-register explanation builders, and the two honesty rules the design insists on: no line
// ever claims the player's taste, and a cold-start account sees facts only.
import { describe, expect, it } from 'vitest';
import { reason } from '../../../src/shared/setup/reasons.js';
import { combinedTraits, provenanceOf } from '../../../src/shared/playstyle/catalogueTraits.js';
import { REGISTERS, explainWhy, factLines, guessLines, rewardMatches, youLines } from '../../../src/shared/playstyle/explain.js';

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

describe('gap lines from the row\'s own reasons', () => {
  const miss = (text, have) => reason('REQ_MISSING', { text, have });
  const lockedRow = { state: 'locked', blockers: [miss('70 Agility', '60'), miss('Dragon Slayer II'), miss('90 Magic')] };
  const unknownRow = { state: 'unknown', unknowns: [reason('REQ_UNKNOWN', { text: '70 Agility' })] };

  it('a locked row names what is missing, capped at two, not the generic line', () => {
    const lines = factLines(lockedRow);
    expect(lines).toHaveLength(2);
    expect(lines.every((l) => l.register === 'fact')).toBe(true);
    expect(lines[0].text).toMatch(/70 Agility/);
    expect(lines.some((l) => /not met yet/.test(l.text))).toBe(false);
  });

  it('an unknown row says what cannot be checked', () => {
    const lines = factLines(unknownRow);
    expect(lines).toEqual([{ register: 'fact', text: 'Not known: 70 Agility.' }]);
  });

  it('keeps showing the gap facts at cold start, and still no you/guess lines', () => {
    const cold = explainWhy({ row: lockedRow, cold: true, preferences: { style: 'magic' }, traits: { style: 'magic' }, favourite: true });
    expect(cold.length).toBe(2);
    expect(cold.every((l) => l.register === 'fact')).toBe(true);
  });

  it('threads now into reasonSentence (BANK_AGE is measured against it)', () => {
    const row = { state: 'unknown', unknowns: [reason('BANK_AGE', { source: 'exporter', at: 0 })] };
    const a = factLines(row, { now: 60_000 });
    const b = factLines(row, { now: 3 * 3600 * 1000 });
    expect(a[0].text).not.toBe(b[0].text);
  });

  it('a malformed reason yields no line and never throws', () => {
    const row = { state: 'locked', blockers: [{ code: 'NOT_A_REAL_CODE' }, null, miss('70 Agility', '60')] };
    let lines;
    expect(() => { lines = factLines(row); }).not.toThrow();
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toMatch(/70 Agility/);
    expect(factLines({ state: 'unknown', unknowns: [{ code: 'NOT_A_REAL_CODE' }] })).toEqual([]);
  });
});

describe('caution rows: the real gap, plus a long-term line for Elite+', () => {
  const gap = reason('REQ_MISSING', { text: '70 Agility' });
  const longTermRe = /big step up/;
  it('an Elite+ caution names the gap and carries the long-term line', () => {
    const lines = factLines({ state: 'caution', tier: 'Grandmaster', cautions: [gap] });
    expect(lines.some((l) => /70 Agility/.test(l.text))).toBe(true);
    expect(lines.some((l) => longTermRe.test(l.text) && /Grandmaster/.test(l.text))).toBe(true);
    expect(lines.every((l) => l.register === 'fact')).toBe(true);
  });
  it('an Easy/Medium/Hard caution has the gap but no long-term line', () => {
    const lines = factLines({ state: 'caution', tier: 'Hard', cautions: [gap] });
    expect(lines.some((l) => /70 Agility/.test(l.text))).toBe(true);
    expect(lines.some((l) => longTermRe.test(l.text))).toBe(false);
  });
  it('falls back to a generic line and survives a malformed reason', () => {
    expect(factLines({ state: 'caution', tier: 'Hard' }).length).toBeGreaterThan(0);
    expect(() => factLines({ state: 'caution', tier: 'Elite', cautions: [{ code: 'NOPE' }] })).not.toThrow();
  });
  it('cold start still shows facts only', () => {
    const why = explainWhy({ row: { state: 'caution', tier: 'Master', cautions: [gap] }, cold: true, traits: { style: 'melee' } });
    expect(why.every((l) => l.register === 'fact')).toBe(true);
  });
});

describe('A3 social and encounter-length wording', () => {
  it('uses "encounter", never "trip", in the guess and you lines', () => {
    expect(guessLines({ traits: { length: 'short' } })[0].text).toBe('Usually a short encounter.');
    expect(youLines({ preferences: { length: 'long' }, traits: { length: 'long' } })[0].text).toBe('You told me you prefer longer encounters.');
    expect(youLines({ preferences: { length: 'short' }, traits: { length: 'short' } })[0].text).toBe('You told me you prefer shorter encounters.');
    const all = [...guessLines({ traits: { length: 'long', social: 'group' } }), ...youLines({ preferences: { length: 'long' }, traits: { length: 'long' } })];
    for (const { text } of all) expect(/trip/i.test(text)).toBe(false);
  });

  it('the social "you" line follows the scorer: solo and group match either, a pref of either is silent', () => {
    const you = (social, bossSocial) => youLines({ preferences: { social }, traits: { social: bossSocial } }).map((l) => l.text);
    expect(you('solo', 'solo')).toEqual(['You told me you prefer solo content.']);
    expect(you('solo', 'either')).toEqual(['You told me you prefer solo content.']);
    expect(you('group', 'group')).toEqual(['You told me you prefer team content.']);
    expect(you('group', 'either')).toEqual(['You told me you prefer team content.']);
    expect(you('either', 'solo')).toEqual([]);
    expect(you('either', 'either')).toEqual([]);
    expect(you('solo', 'group')).toEqual([]);
    expect(you('solo', undefined)).toEqual([]);
  });

  it('makes no solo or frequency claim', () => {
    const lines = guessLines({ traits: { social: 'solo', length: 'short', style: 'magic' } }).map((l) => l.text).join(' ');
    expect(/solo|often|always|most players|usually done/i.test(lines)).toBe(false);
  });

  it('catalogue estimates surface only as hedged guess lines, never as facts or a ranking reason', () => {
    // callisto: social 'either', length 'short' - both unreviewed catalogue estimates, no manual trait.
    const cat = combinedTraits('callisto');
    expect(provenanceOf('callisto', 'social')).toBe('estimate');
    expect(provenanceOf('callisto', 'length')).toBe('estimate');
    const readyWhy = explainWhy({ row: { state: 'ready' }, cold: false, preferences: { social: 'solo', length: 'short' }, traits: cat });
    const facts = readyWhy.filter((l) => l.register === 'fact').map((l) => l.text).join(' ');
    expect(/encounter|team|solo/i.test(facts)).toBe(false);
    expect(readyWhy.some((l) => l.register === 'guess' && l.text === 'Usually a short encounter.')).toBe(true);
    for (const { text } of readyWhy) expect(/ranked|higher|because of your|moved up/i.test(text)).toBe(false);
    // chambers-of-xeric: group is a manual value, still only a guess line.
    const cox = explainWhy({ row: { state: 'caution' }, cold: false, preferences: { length: 'short' }, traits: combinedTraits('chambers-of-xeric') });
    expect(cox.filter((l) => l.register === 'fact').some((l) => /team|encounter/i.test(l.text))).toBe(false);
    expect(cox.some((l) => l.register === 'guess' && l.text === 'Usually done in a team.')).toBe(true);
  });

  it('cold start stays facts only even with catalogue traits', () => {
    const cold = explainWhy({ row: { state: 'ready' }, cold: true, preferences: {}, traits: combinedTraits('chambers-of-xeric') });
    expect(cold.every((l) => l.register === 'fact')).toBe(true);
  });
});

describe('A4 gp reward wording', () => {
  const GP = "You told me you're after gp.";
  const prefs = { rewards: ['gp'] };
  const gpTrue = { rewardGp: true };
  const texts = (lines) => lines.map((l) => l.text);

  it('rewardMatches is true only for a gp preference and rewardGp strictly true', () => {
    expect(rewardMatches(prefs, gpTrue)).toBe(true);
    expect(rewardMatches(prefs, { rewardGp: false })).toBe(false);
    expect(rewardMatches(prefs, {})).toBe(false);
    expect(rewardMatches(prefs, { rewardGp: 'true' })).toBe(false);
    expect(rewardMatches({ rewards: ['pet'] }, gpTrue)).toBe(false);
    expect(rewardMatches({}, gpTrue)).toBe(false);
    expect(rewardMatches(undefined, undefined)).toBe(false);
    expect(rewardMatches({ rewards: 'gp' }, gpTrue)).toBe(false);
  });
  it('the gp you-line fires only when scored is true and the preference matches', () => {
    expect(texts(youLines({ preferences: prefs, traits: gpTrue, scored: true }))).toContain(GP);
    expect(youLines({ preferences: prefs, traits: gpTrue, scored: true }).find((l) => l.text === GP).register).toBe('you');
    expect(texts(youLines({ preferences: prefs, traits: gpTrue, scored: false }))).not.toContain(GP);
    expect(texts(youLines({ preferences: prefs, traits: gpTrue }))).not.toContain(GP);
  });
  it('never fires for rewardGp false or absent, or without a gp preference', () => {
    expect(texts(youLines({ preferences: prefs, traits: { rewardGp: false }, scored: true }))).not.toContain(GP);
    expect(texts(youLines({ preferences: prefs, traits: {}, scored: true }))).not.toContain(GP);
    expect(texts(youLines({ preferences: {}, traits: gpTrue, scored: true }))).not.toContain(GP);
    expect(texts(youLines({ preferences: { rewards: ['pet', 'uniques'] }, traits: gpTrue, scored: true }))).not.toContain(GP);
  });
  it('explainWhy threads scored through, and cold start still shows facts only', () => {
    const on = explainWhy({ row: { state: 'caution' }, cold: false, preferences: prefs, traits: gpTrue, scored: true });
    const off = explainWhy({ row: { state: 'caution' }, cold: false, preferences: prefs, traits: gpTrue, scored: false });
    expect(texts(on)).toContain(GP);
    expect(texts(off)).not.toContain(GP);
    const cold = explainWhy({ row: { state: 'caution' }, cold: true, preferences: prefs, traits: gpTrue, scored: true });
    expect(cold.every((l) => l.register === 'fact')).toBe(true);
  });
  it('adds no gp guess line and makes no claim about taste, profit or frequency', () => {
    expect(guessLines({ traits: gpTrue })).toEqual([]);
    const all = explainWhy({ row: { state: 'caution' }, cold: false, preferences: prefs, traits: gpTrue, scored: true });
    expect(all.filter((l) => l.register === 'guess')).toEqual([]);
    for (const { text } of all) {
      for (const re of BANNED) expect(re.test(text)).toBe(false);
      expect(/profit|per hour|gp\/h|often|frequen|best|rich|valuable|worth/i.test(text)).toBe(false);
    }
  });
});
