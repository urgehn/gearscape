// A tiny state store for the renderer: one flat object, shallow merges, and
// subscribers that are told about every change. It holds what the frame around
// the views shows: the current view, the sync state and the account chip.

export function createStore(initial) {
  let state = Object.freeze({ ...initial });
  // Keyed by a fresh object per subscription, so the same function can
  // subscribe twice and each unsubscribe ends exactly one subscription.
  const subscriptions = new Map();

  return {
    get() {
      return state;
    },

    // Merges `patch` into the state. Values are compared by identity, so a
    // patch that changes nothing notifies nobody and keeps the state object.
    set(patch) {
      const next = { ...state, ...patch };
      const changed = Object.keys(next).some((key) => !Object.is(next[key], state[key]));
      if (!changed) return state;
      const previous = state;
      state = Object.freeze(next);
      // A copy, because a subscriber may unsubscribe while it is being told.
      for (const listener of [...subscriptions.values()]) listener(state, previous);
      return state;
    },

    subscribe(listener) {
      const key = {};
      subscriptions.set(key, listener);
      return () => {
        subscriptions.delete(key);
      };
    },
  };
}
