// The stale-critical-section helper shared by the top bar and the focus surface.
import { describe, expect, it } from 'vitest';
import { CRITICAL_SECTIONS, oldestStale } from '../../../src/renderer/components/freshnessChip.js';

const T = 1_800_000_000_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('oldestStale', () => {
  it('lists the critical sections with their labels', () => {
    expect(CRITICAL_SECTIONS).toEqual([['bank', 'Bank'], ['equipment', 'Worn gear'], ['inventory', 'Inventory']]);
  });

  it('picks the stalest critical section older than a day', () => {
    const sections = {
      bank: { source: 'exporter', at: T - 2 * DAY },
      equipment: { source: 'exporter', at: T - 5 * DAY },
      inventory: { source: 'exporter', at: T - 1 * HOUR },
    };
    expect(oldestStale(sections, T)).toEqual({ label: 'Worn gear', source: 'exporter', at: T - 5 * DAY });
  });

  it('returns null when nothing critical is stale', () => {
    const sections = { bank: { source: 'exporter', at: T - HOUR }, equipment: undefined, inventory: { source: 'exporter', at: T - 2 * HOUR } };
    expect(oldestStale(sections, T)).toBeNull();
  });

  it('returns null without sections', () => {
    expect(oldestStale(null, T)).toBeNull();
    expect(oldestStale(undefined, T)).toBeNull();
  });
});
