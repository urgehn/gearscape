import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../../src/renderer/store.js';

describe('createStore', () => {
  it('starts with a copy of the initial state', () => {
    const initial = { view: 'account', busy: false };
    const store = createStore(initial);

    expect(store.get()).toEqual({ view: 'account', busy: false });
    initial.view = 'bank';
    expect(store.get().view).toBe('account');
  });

  it('merges a patch into the state and keeps the other keys', () => {
    const store = createStore({ view: 'account', sync: null, busy: false });

    const state = store.set({ view: 'bank', busy: true });

    expect(state).toEqual({ view: 'bank', sync: null, busy: true });
    expect(store.get()).toBe(state);
  });

  it('adds a key the initial state did not have', () => {
    const store = createStore({ view: null });

    store.set({ account: { rsn: 'Test Main' } });

    expect(store.get()).toEqual({ view: null, account: { rsn: 'Test Main' } });
  });

  it('replaces a nested object instead of merging into it', () => {
    const store = createStore({ account: { rsn: 'Test Main', combatLevel: 103 } });

    store.set({ account: { rsn: 'Iron Tester' } });

    expect(store.get().account).toEqual({ rsn: 'Iron Tester' });
  });

  it('never changes a state object it has handed out', () => {
    const store = createStore({ view: 'account' });
    const before = store.get();

    store.set({ view: 'bank' });

    expect(before).toEqual({ view: 'account' });
    expect(Object.isFrozen(store.get())).toBe(true);
  });

  it('tells subscribers the new and the previous state', () => {
    const store = createStore({ view: 'account' });
    const listener = vi.fn();
    store.subscribe(listener);

    store.set({ view: 'bank' });

    expect(listener.mock.calls).toEqual([[{ view: 'bank' }, { view: 'account' }]]);
  });

  it('does not notify when a patch changes nothing', () => {
    const sync = { activeId: null };
    const store = createStore({ view: 'account', sync });
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.get();

    store.set({ view: 'account', sync });
    store.set({});

    expect(listener).not.toHaveBeenCalled();
    expect(store.get()).toBe(before);
  });

  it('notifies for an equal object that is not the same one', () => {
    const store = createStore({ sync: { activeId: null } });
    const listener = vi.fn();
    store.subscribe(listener);

    store.set({ sync: { activeId: null } });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('stops notifying after unsubscribe, and only that subscriber', () => {
    const store = createStore({ n: 0 });
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = store.subscribe(first);
    store.subscribe(second);

    store.set({ n: 1 });
    expect(unsubscribeFirst()).toBeUndefined();
    unsubscribeFirst();
    store.set({ n: 2 });

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  });

  it('counts the same function once per subscription', () => {
    const store = createStore({ n: 0 });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.subscribe(listener);

    store.set({ n: 1 });
    unsubscribe();
    store.set({ n: 2 });

    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('lets a subscriber unsubscribe during a notification', () => {
    const store = createStore({ n: 0 });
    const calls = [];
    const unsubscribe = store.subscribe(() => {
      calls.push('once');
      unsubscribe();
    });
    store.subscribe(() => calls.push('always'));

    store.set({ n: 1 });
    store.set({ n: 2 });

    expect(calls).toEqual(['once', 'always', 'always']);
  });

  it('gives a subscriber that sets the state again the state it set', () => {
    const store = createStore({ n: 0, doubled: 0 });
    store.subscribe((state) => {
      if (state.doubled !== state.n * 2) store.set({ doubled: state.n * 2 });
    });

    store.set({ n: 4 });

    expect(store.get()).toEqual({ n: 4, doubled: 8 });
  });
});
