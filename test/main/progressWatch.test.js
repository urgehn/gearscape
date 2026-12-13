import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProgressWatch } from '../../src/main/progressWatch.js';

const account = (id, sections = {}) => ({
  id,
  sections: Object.fromEntries(Object.entries(sections).map(([name, value]) => [name, { value }])),
});
const SYNCED = { cycles: 1 };
const caTier = (completed) => ({ ca: { tiers: [{ name: 'Easy', completed }] } });

describe('createProgressWatch', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws without an emit function', () => {
    expect(() => createProgressWatch({})).toThrow(TypeError);
  });

  it('says nothing before the first sync cycle has read the files', () => {
    const emit = vi.fn();
    const watch = createProgressWatch({ emit });
    watch.observe(account('1', { quests: { A: 'FINISHED' } }), { cycles: 0 });
    watch.observe(account('1', { quests: { A: 'FINISHED', B: 'FINISHED' } }), { cycles: 0 });
    expect(emit).not.toHaveBeenCalled();
  });

  it('takes the first counts of an account as its baseline, in silence', () => {
    const emit = vi.fn();
    const watch = createProgressWatch({ emit });
    watch.observe(account('1', { quests: { A: 'FINISHED' } }), SYNCED);
    expect(emit).not.toHaveBeenCalled();
  });

  it('sends one event naming every kind that rose', () => {
    const emit = vi.fn();
    const watch = createProgressWatch({ emit });
    watch.observe(account('1', { quests: { A: 'FINISHED' }, diaries: { Desert: { easy: true } } }), SYNCED);
    watch.observe(account('1', { quests: { A: 'FINISHED', B: 'FINISHED' }, diaries: { Desert: { easy: true, medium: true } } }), SYNCED);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('progress-completed', { accountId: '1', kinds: ['quests', 'diaries'] });
  });

  it('does not fire when a section first appears over a later cycle', () => {
    const emit = vi.fn();
    const watch = createProgressWatch({ emit });
    // First only the quests are known; the diaries and ca sections arrive on a later cycle.
    watch.observe(account('1', { quests: { A: 'FINISHED' } }), SYNCED);
    watch.observe(account('1', { quests: { A: 'FINISHED' }, diaries: { Desert: { easy: true, medium: true, hard: true } }, ...caTier(50) }), SYNCED);
    expect(emit).not.toHaveBeenCalled();
    // Now a real completion in the sections that have since been seen.
    watch.observe(account('1', { quests: { A: 'FINISHED' }, diaries: { Desert: { easy: true, medium: true, hard: true, elite: true } }, ...caTier(51) }), SYNCED);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('progress-completed', { accountId: '1', kinds: ['diaries', 'ca'] });
  });

  it('starts a fresh baseline when the active account changes', () => {
    const emit = vi.fn();
    const watch = createProgressWatch({ emit });
    watch.observe(account('1', { quests: { A: 'FINISHED' } }), SYNCED);
    watch.observe(account('2', { quests: { A: 'FINISHED', B: 'FINISHED', C: 'FINISHED' } }), SYNCED);
    expect(emit).not.toHaveBeenCalled();
    watch.observe(account('2', { quests: { A: 'FINISHED', B: 'FINISHED', C: 'FINISHED', D: 'FINISHED' } }), SYNCED);
    expect(emit).toHaveBeenCalledWith('progress-completed', { accountId: '2', kinds: ['quests'] });
  });

  it('does not fire on a dip and recovery: the baseline only rises', () => {
    const emit = vi.fn();
    const watch = createProgressWatch({ emit });
    watch.observe(account('1', caTier(5)), SYNCED); // baseline 5
    watch.observe(account('1', caTier(0)), SYNCED); // a bad read dips to 0
    watch.observe(account('1', caTier(5)), SYNCED); // back to 5, not above the baseline
    expect(emit).not.toHaveBeenCalled();
    watch.observe(account('1', caTier(6)), SYNCED); // above 5 at last
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('progress-completed', { accountId: '1', kinds: ['ca'] });
  });

  it('clears the baseline when there is no active account', () => {
    const emit = vi.fn();
    const watch = createProgressWatch({ emit });
    watch.observe(account('1', { quests: { A: 'FINISHED' } }), SYNCED);
    watch.observe(null, SYNCED);
    watch.observe(account('1', { quests: { A: 'FINISHED', B: 'FINISHED' } }), SYNCED);
    expect(emit).not.toHaveBeenCalled();
  });

  it('logs but does not throw when the event cannot be delivered', () => {
    const emit = vi.fn(() => {
      throw new Error('gone');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const watch = createProgressWatch({ emit });
    watch.observe(account('1', { quests: { A: 'FINISHED' } }), SYNCED);
    expect(() => watch.observe(account('1', { quests: { A: 'FINISHED', B: 'FINISHED' } }), SYNCED)).not.toThrow();
    expect(error).toHaveBeenCalled();
  });
});
