import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProgressWatch } from '../../src/main/progressWatch.js';

const account = (id, sections = {}) => ({
  id,
  sections: Object.fromEntries(Object.entries(sections).map(([name, value]) => [name, { value }])),
});
const SYNCED = { cycles: 1 };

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
    watch.observe(account('1', { quests: { A: 'FINISHED' } }), SYNCED);
    watch.observe(account('1', { quests: { A: 'FINISHED', B: 'FINISHED' }, diaries: { Desert: { easy: true } } }), SYNCED);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('progress-completed', { accountId: '1', kinds: ['quests', 'diaries'] });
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
    const ca = (completed) => ({ ca: { tiers: [{ name: 'Easy', completed }] } });
    watch.observe(account('1', ca(5)), SYNCED); // baseline 5
    watch.observe(account('1', ca(0)), SYNCED); // a bad read dips to 0, no event
    watch.observe(account('1', ca(5)), SYNCED); // back to 5, still not above the baseline
    expect(emit).not.toHaveBeenCalled();
    watch.observe(account('1', ca(6)), SYNCED); // above 5 at last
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
