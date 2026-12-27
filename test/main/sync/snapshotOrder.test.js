import { describe, expect, it } from 'vitest';
import { createSnapshotOrder } from '../../../src/main/sync/snapshotOrder.js';

// Looks at a snapshot of that time and takes it where it is the next one. → the times that were taken
function taken(...times) {
  const order = createSnapshotOrder();
  return times.filter((at) => {
    const isNext = order.isNext('a', at);
    if (isNext) order.took('a', at);
    return isNext;
  });
}

describe('createSnapshotOrder', () => {
  it('takes each newer snapshot once', () => {
    expect(taken(10, 10, 13, 13, 16)).toEqual([10, 13, 16]);
  });

  it('passes over an older one, however often it is seen', () => {
    expect(taken(10, 4, 4, 4, 13)).toEqual([10, 13]);
  });

  it('follows older ones once they go on: the clock was set back', () => {
    expect(taken(100, 40, 43, 46)).toEqual([100, 43, 46]);
    // One that goes further back is not one that goes on.
    expect(taken(100, 40, 37, 38)).toEqual([100, 38]);
  });

  it('forgets what it passed over once a newer one was taken', () => {
    expect(taken(100, 40, 103, 43, 106)).toEqual([100, 103, 106]);
  });

  it('goes on offering one that was not taken', () => {
    const order = createSnapshotOrder();
    expect([order.isNext('a', 10), order.isNext('a', 10)]).toEqual([true, true]);
  });

  it('keeps the names apart, and forgets one that is asked for', () => {
    const order = createSnapshotOrder();
    order.took('a', 10);
    expect([order.isNext('a', 10), order.isNext('b', 10)]).toEqual([false, true]);
    order.forget('a');
    expect(order.isNext('a', 10)).toBe(true);
  });
});
