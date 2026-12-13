import { describe, expect, it } from 'vitest';
import { COMPLETION_KINDS, completionCounts, completionGains, nextBaseline } from '../../../src/shared/progress/completion.js';

// An account whose sections hold the given values (sectionValue reads sections[name].value), with
// optional manual overrides. A section left out is absent, so its count is null.
const account = (sections = {}, manual = null) => ({
  id: '1',
  sections: Object.fromEntries(Object.entries(sections).map(([name, value]) => [name, { value }])),
  ...(manual ? { manual } : {}),
});

describe('completionCounts', () => {
  it('is null for every kind when the section is not present', () => {
    expect(completionCounts(account())).toEqual({ quests: null, diaries: null, ca: null });
    expect(completionCounts(null)).toEqual({ quests: null, diaries: null, ca: null });
  });

  it('counts a present section even when nothing in it is done', () => {
    expect(completionCounts(account({ quests: {}, diaries: {}, ca: { tiers: [] } }))).toEqual({ quests: 0, diaries: 0, ca: 0 });
  });

  it('counts the quests finished, synced and set by hand, each once', () => {
    const counts = completionCounts(
      account(
        { quests: { "Cook's Assistant": 'FINISHED', 'Dragon Slayer I': 'IN_PROGRESS', 'The Restless Ghost': 'FINISHED' } },
        { quests: { "Cook's Assistant": 'FINISHED', 'Rune Mysteries': 'FINISHED' } },
      ),
    );
    // Cook's Assistant once (in both), The Restless Ghost, Rune Mysteries.
    expect(counts.quests).toBe(3);
  });

  it('lets a synced quest state win over a manual one', () => {
    expect(completionCounts(account({ quests: { 'Lost City': 'IN_PROGRESS' } }, { quests: { 'Lost City': 'FINISHED' } })).quests).toBe(0);
    expect(completionCounts(account({ quests: { 'Lost City': 'FINISHED' } }, { quests: { 'Lost City': 'IN_PROGRESS' } })).quests).toBe(1);
  });

  it('passes over a synced value that is no quest state, keeping a manual finished', () => {
    // A malformed synced entry must not hide a quest the player marked finished, as questStateIn reads it.
    expect(completionCounts(account({ quests: { 'Lost City': null } }, { quests: { 'Lost City': 'FINISHED' } })).quests).toBe(1);
    expect(completionCounts(account({ quests: { 'Lost City': 'nonsense' } }, { quests: { 'Lost City': 'FINISHED' } })).quests).toBe(1);
  });

  it('counts the diary tiers done — only those that are true — across areas', () => {
    expect(
      completionCounts(account({ diaries: { Desert: { easy: true, medium: true, hard: false }, Varrock: { easy: true, elite: true } } })).diaries,
    ).toBe(4);
  });

  it('counts the Combat Achievement tasks completed, summed over the tiers', () => {
    expect(
      completionCounts(account({ ca: { tiers: [{ name: 'Easy', completed: 3 }, { name: 'Medium', completed: 2 }, { name: 'Hard', completed: 0 }] } })).ca,
    ).toBe(5);
  });
});

describe('completionGains', () => {
  it('names the kinds whose count rose', () => {
    expect(completionGains({ quests: 1, diaries: 2, ca: 5 }, { quests: 2, diaries: 2, ca: 7 })).toEqual(['quests', 'ca']);
  });

  it('is empty when nothing rose, or a count fell', () => {
    expect(completionGains({ quests: 2, diaries: 2, ca: 5 }, { quests: 2, diaries: 2, ca: 5 })).toEqual([]);
    expect(completionGains({ quests: 3, diaries: 2, ca: 5 }, { quests: 1, diaries: 2, ca: 5 })).toEqual([]);
  });

  it('does not count a section first appearing: a null baseline is no completion', () => {
    expect(completionGains({ quests: 1, diaries: null, ca: null }, { quests: 1, diaries: 4, ca: 200 })).toEqual([]);
  });

  it('is empty without a record on either side', () => {
    expect(completionGains(null, { quests: 1, diaries: 0, ca: 0 })).toEqual([]);
    expect(completionGains({ quests: 0, diaries: 0, ca: 0 }, null)).toEqual([]);
  });
});

describe('nextBaseline', () => {
  it('keeps the higher of each count', () => {
    expect(nextBaseline({ quests: 3, diaries: 1, ca: 9 }, { quests: 2, diaries: 4, ca: 9 })).toEqual({ quests: 3, diaries: 4, ca: 9 });
  });

  it('adopts a section that first appears, so its appearance is never a completion', () => {
    expect(nextBaseline({ quests: 1, diaries: null, ca: null }, { quests: 1, diaries: 4, ca: 200 })).toEqual({ quests: 1, diaries: 4, ca: 200 });
  });

  it('keeps the baseline of a section that goes back to null', () => {
    expect(nextBaseline({ quests: 5, diaries: 2, ca: 3 }, { quests: null, diaries: 2, ca: 3 })).toEqual({ quests: 5, diaries: 2, ca: 3 });
  });

  it('is null for a kind that was never seen', () => {
    expect(nextBaseline(null, { quests: 2, diaries: null, ca: null })).toEqual({ quests: 2, diaries: null, ca: null });
  });
});

describe('COMPLETION_KINDS', () => {
  it('is the three kinds, frozen', () => {
    expect(COMPLETION_KINDS).toEqual(['quests', 'diaries', 'ca']);
    expect(Object.isFrozen(COMPLETION_KINDS)).toBe(true);
  });
});
