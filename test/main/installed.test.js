// Which build ran last and since when (main/installed.js), on a settings store in memory.
import { describe, expect, it } from 'vitest';
import { noteInstalled } from '../../src/main/installed.js';

const OLD = { version: '2.0.0', builtAt: 1_000, commit: 'aaa' };
const NEW = { version: '2.1.0', builtAt: 5_000, commit: 'bbb' };

function store(start = {}) {
  let current = { installed: null, newsSeen: null, lastActiveAccountId: null, ...start };
  return { get: () => ({ ...current }), set: async (patch) => ({ ...(current = { ...current, ...patch }) }) };
}

describe('noteInstalled', () => {
  it('a first start keeps the build and has no news', async () => {
    const settings = store();
    expect(await noteInstalled(settings, NEW, 9_000)).toEqual({ version: '2.1.0', builtAt: 5_000, since: 9_000, previous: null });
    expect(settings.get().newsSeen).toBe('2.1.0');
  });

  it('a profile of before the build was kept is an update: its news is shown', async () => {
    const settings = store({ lastActiveAccountId: 'someone' });
    await noteInstalled(settings, NEW, 9_000);
    expect(settings.get()).toMatchObject({ installed: { version: '2.1.0', since: 9_000, previous: null }, newsSeen: null });
  });

  it('a new version takes the day of its first start and remembers the one before', async () => {
    const settings = store({ lastActiveAccountId: 'someone' });
    await noteInstalled(settings, OLD, 2_000);
    expect(await noteInstalled(settings, NEW, 9_000)).toEqual({ version: '2.1.0', builtAt: 5_000, since: 9_000, previous: '2.0.0' });
    // Started again, nothing moves.
    expect(await noteInstalled(settings, NEW, 99_000)).toMatchObject({ since: 9_000 });
  });

  it('another build of the same version is an update too, without a version before it of its own number', async () => {
    const settings = store({ installed: { version: '2.1.0', builtAt: 5_000, since: 9_000, previous: '2.0.0' }, newsSeen: '2.1.0' });
    expect(await noteInstalled(settings, { ...NEW, builtAt: 6_000 }, 20_000)).toEqual({ version: '2.1.0', builtAt: 6_000, since: 20_000, previous: '2.0.0' });
    expect(settings.get().newsSeen).toBe('2.1.0');
  });

  it('a build without a stamp changes nothing', async () => {
    const settings = store();
    expect(await noteInstalled(settings, { version: '2.1.0', builtAt: null, commit: null }, 9_000)).toBeNull();
    expect(settings.get().installed).toBeNull();
  });
});
