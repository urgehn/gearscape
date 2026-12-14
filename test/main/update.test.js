import { describe, expect, it, vi } from 'vitest';
import { createUpdateCheck, isNewer } from '../../src/main/update.js';

describe('isNewer', () => {
  it('is true only when the candidate is a strictly higher version', () => {
    expect(isNewer('2.3.0', '2.3.1')).toBe(true);
    expect(isNewer('2.3.0', '2.4.0')).toBe(true);
    expect(isNewer('2.3.0', '3.0.0')).toBe(true);
    expect(isNewer('2.3.0', '2.3.0')).toBe(false);
    expect(isNewer('2.3.1', '2.3.0')).toBe(false);
    expect(isNewer('2.3.0', '2.2.9')).toBe(false);
  });

  it('reads a leading v on either side', () => {
    expect(isNewer('v2.3.0', '2.3.1')).toBe(true);
    expect(isNewer('2.3.0', 'v2.3.1')).toBe(true);
    expect(isNewer('v2.3.0', 'v2.3.0')).toBe(false);
  });

  it('is false when either version cannot be read', () => {
    for (const bad of [null, undefined, '', 'latest', '2.3', '2.3.0-beta', 'x.y.z', 3, {}]) {
      expect(isNewer('2.3.0', bad)).toBe(false);
      expect(isNewer(bad, '2.3.0')).toBe(false);
    }
  });
});

// Timers are replaced so a test drives the checks itself; the interval is never left running.
const fakeTimers = () => {
  const calls = { timeouts: [], intervals: [], cleared: [] };
  return {
    calls,
    setTimeoutImpl: (fn) => { calls.timeouts.push(fn); return `t${calls.timeouts.length}`; },
    clearTimeoutImpl: (id) => calls.cleared.push(id),
    setIntervalImpl: (fn) => { calls.intervals.push(fn); return `i${calls.intervals.length}`; },
    clearIntervalImpl: (id) => calls.cleared.push(id),
  };
};

describe('createUpdateCheck', () => {
  const release = (tag, html_url = 'https://github.com/urgehn/gearscape/releases/tag/v9.9.9') => ({ tag_name: tag, html_url });

  it('asks the latest-release endpoint of the repo', async () => {
    const http = { getJson: vi.fn(async () => release('v2.3.0')) };
    await createUpdateCheck({ http, currentVersion: '2.3.0', repo: 'urgehn/gearscape', emit: vi.fn() }).check();
    expect(http.getJson).toHaveBeenCalledWith('https://api.github.com/repos/urgehn/gearscape/releases/latest');
  });

  it('offers a newer release, with the version without its v and the release page', async () => {
    const emit = vi.fn();
    const http = { getJson: async () => release('v2.4.0', 'https://github.com/urgehn/gearscape/releases/tag/v2.4.0') };
    await createUpdateCheck({ http, currentVersion: '2.3.0', repo: 'urgehn/gearscape', emit }).check();
    expect(emit).toHaveBeenCalledWith('update-available', { version: '2.4.0', url: 'https://github.com/urgehn/gearscape/releases/tag/v2.4.0' });
  });

  it('falls back to the latest-release page when the answer carries no html_url', async () => {
    const emit = vi.fn();
    const http = { getJson: async () => ({ tag_name: 'v2.4.0' }) };
    await createUpdateCheck({ http, currentVersion: '2.3.0', repo: 'urgehn/gearscape', emit }).check();
    expect(emit).toHaveBeenCalledWith('update-available', { version: '2.4.0', url: 'https://github.com/urgehn/gearscape/releases/latest' });
  });

  it('offers nothing when the release is the same or older', async () => {
    const emit = vi.fn();
    for (const tag of ['v2.3.0', 'v2.2.9', 'v1.0.0']) {
      const http = { getJson: async () => release(tag) };
      await createUpdateCheck({ http, currentVersion: '2.3.0', repo: 'urgehn/gearscape', emit }).check();
    }
    expect(emit).not.toHaveBeenCalled();
  });

  it('is quiet when the request fails or the answer is not a release', async () => {
    const emit = vi.fn();
    for (const getJson of [async () => { throw new Error('offline'); }, async () => null, async () => ({}), async () => ({ tag_name: 'latest' })]) {
      await createUpdateCheck({ http: { getJson }, currentVersion: '2.3.0', repo: 'urgehn/gearscape', emit }).check();
    }
    expect(emit).not.toHaveBeenCalled();
  });

  it('checks once shortly after start and then on the interval, and stop clears both timers', async () => {
    const timers = fakeTimers();
    const http = { getJson: vi.fn(async () => release('v2.3.0')) };
    const update = createUpdateCheck({ http, currentVersion: '2.3.0', repo: 'urgehn/gearscape', emit: vi.fn(), ...timers });

    update.start();
    expect(timers.calls.timeouts).toHaveLength(1);
    expect(timers.calls.intervals).toHaveLength(1);

    timers.calls.timeouts[0]();
    await timers.calls.intervals[0]();
    expect(http.getJson).toHaveBeenCalledTimes(2);

    update.stop();
    expect(timers.calls.cleared).toEqual(['t1', 'i1']);
  });
});
