import { describe, expect, it } from 'vitest';
import { COMPLETION_KINDS, completionCounts, completionGains, maxCounts } from '../../../src/shared/progress/completion.js';

// An account whose sections hold the given values (sectionValue reads sections[name].value), with
// optional manual overrides.
const account = (sections = {}, manual = null) => ({
  id: '1',
  sections: Object.fromEntries(Object.entries(sections).map(([name, value]) => [name, { value }])),
  ...(manual ? { manual } : {}),
});

describe('completionCounts', () => {
  it('counts nothing for an account with no sections', () => {
    expect(completionCounts(account())).toEqual({ quests: 0, diaries: 0, ca: 0 });
    expect(completionCounts(null)).toEqual({ quests: 0, diaries: 0, ca: 0 });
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
    // Synced in progress beats manual finished: not finished, as findQuestState reads it.
    expect(completionCounts(account({ quests: { 'Lost City': 'IN_PROGRESS' } }, { quests: { 'Lost City': 'FINISHED' } })).quests).toBe(0);
    // Synced finished beats manual in progress: finished.
    expect(completionCounts(account({ quests: { 'Lost City': 'FINISHED' } }, { quests: { 'Lost City': 'IN_PROGRESS' } })).quests).toBe(1);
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

  it('is empty without a baseline', () => {
    expect(completionGains(null, { quests: 1, diaries: 0, ca: 0 })).toEqual([]);
    expect(completionGains({ quests: 0, diaries: 0, ca: 0 }, null)).toEqual([]);
  });
});

describe('maxCounts', () => {
  it('keeps the higher of each count', () => {
    expect(maxCounts({ quests: 3, diaries: 1, ca: 9 }, { quests: 2, diaries: 4, ca: 9 })).toEqual({ quests: 3, diaries: 4, ca: 9 });
  });

  it('treats a missing or non-integer count as zero', () => {
    expect(maxCounts(null, { quests: 2, diaries: 0, ca: 0 })).toEqual({ quests: 2, diaries: 0, ca: 0 });
    expect(maxCounts({ quests: 5 }, {})).toEqual({ quests: 5, diaries: 0, ca: 0 });
  });
});

describe('COMPLETION_KINDS', () => {
  it('is the three kinds, frozen', () => {
    expect(COMPLETION_KINDS).toEqual(['quests', 'diaries', 'ca']);
    expect(Object.isFrozen(COMPLETION_KINDS)).toBe(true);
  });
});
