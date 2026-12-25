// What a development run does while its main bundle is being loaded (src/main/loadGuard.js).
import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { PROFILE_ENV, guardLoad } from '../../src/main/loadGuard.js';

const DIR = 'C:\\dev\\first-use';

function fakeProcess({ defaultApp = true, env = { [PROFILE_ENV]: DIR } } = {}) {
  return Object.assign(new EventEmitter(), { defaultApp, env, exit: vi.fn() });
}

afterEach(() => {
  vi.restoreAllMocks();
});

// Electron would show the error, stay up without a line of the app having run, and open the normal profile.
it('ends a run that was given a profile of its own and breaks before it could take it', () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {});
  const proc = fakeProcess();
  guardLoad(proc);
  proc.emit('uncaughtException', new Error('Cannot find module'));

  expect(proc.exit).toHaveBeenCalledExactlyOnceWith(1);
  expect(said.mock.calls.join('\n')).toMatch(/Cannot find module/);
});

it('does so for a folder that could not be used as well', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const proc = fakeProcess({ env: { [PROFILE_ENV]: '' } });
  guardLoad(proc);
  proc.emit('uncaughtException', new Error('broken'));
  expect(proc.exit).toHaveBeenCalledWith(1);
});

it('leaves later errors to Electron', () => {
  const proc = fakeProcess();
  const loaded = guardLoad(proc);
  loaded();
  expect(proc.listenerCount('uncaughtException')).toBe(0);
});

it('has no part in a run without the variable or in an installed build', () => {
  for (const proc of [fakeProcess({ env: {} }), fakeProcess({ defaultApp: null })]) {
    guardLoad(proc)();
    guardLoad(proc);
    expect(proc.listenerCount('uncaughtException')).toBe(0);
  }
});
