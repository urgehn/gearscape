// Tests for src/main/sync/windowTitle.js: title parsing, and the PowerShell probe driven by a fake execFile.
import { describe, it, expect, vi } from 'vitest';
import { parseRuneliteTitles, detectRuneliteWindows } from '../../../src/main/sync/windowTitle.js';

const POWERSHELL_ARGS = [
  '-NoProfile',
  '-NonInteractive',
  '-Command',
  "Get-Process | Where-Object { $_.MainWindowTitle -like 'RuneLite*' } | ForEach-Object { $_.MainWindowTitle }",
];

// Same shape as util.promisify(child_process.execFile): resolves to { stdout, stderr }.
function fakeExec(stdout) {
  return vi.fn(async () => ({ stdout, stderr: '' }));
}

describe('parseRuneliteTitles', () => {
  it('reads the name after "RuneLite - " from CRLF output', () => {
    const stdout = 'RuneLite - Test Main\r\nRuneLite - Iron Tester\r\n';
    expect(parseRuneliteTitles(stdout)).toEqual(['Test Main', 'Iron Tester']);
  });

  it('reads LF output and trims the line and the name', () => {
    const stdout = '  RuneLite - Test Main  \nRuneLite -   Iron Tester\n';
    expect(parseRuneliteTitles(stdout)).toEqual(['Test Main', 'Iron Tester']);
  });

  it('returns no name for a client at the login screen', () => {
    expect(parseRuneliteTitles('RuneLite\r\n')).toEqual([]);
  });

  it('ignores a title with nothing after the dash', () => {
    expect(parseRuneliteTitles('RuneLite - \r\nRuneLite -\r\nRuneLite -    \r\n')).toEqual([]);
    // A name made only of a mangled non-breaking space is empty once that is read as a space.
    expect(parseRuneliteTitles('RuneLite - \uFFFD\r\n')).toEqual([]);
  });

  it('ignores other windows that PowerShell lets through', () => {
    const stdout = [
      'RuneLite Launcher',
      'RuneLite-Test Main',
      'RuneLiteX - Test Main',
      'runelite - Test Main', // -like is case-insensitive, the parser is not
      'Notes - RuneLite - Test Main',
      '',
    ].join('\r\n');
    expect(parseRuneliteTitles(stdout)).toEqual([]);
  });

  it('keeps " - " inside the name', () => {
    expect(parseRuneliteTitles('RuneLite - A - B\r\n')).toEqual(['A - B']);
  });

  it('removes duplicates case-insensitively and keeps the first spelling', () => {
    const stdout = 'RuneLite - Test Main\r\nRuneLite - TEST MAIN\r\nRuneLite - Iron Tester\r\nRuneLite - test main\r\n';
    expect(parseRuneliteTitles(stdout)).toEqual(['Test Main', 'Iron Tester']);
  });

  it('reads a non-breaking space, and the U+FFFD PowerShell turns it into, as a space', () => {
    const stdout = 'RuneLite - Test\u00A0Main\r\nRuneLite - Iron\uFFFDTester\r\nRuneLite - Test\uFFFDMain\r\n';
    expect(parseRuneliteTitles(stdout)).toEqual(['Test Main', 'Iron Tester']);
  });

  it('returns an empty list for empty or missing output', () => {
    expect(parseRuneliteTitles('')).toEqual([]);
    expect(parseRuneliteTitles('\r\n\r\n')).toEqual([]);
    expect(parseRuneliteTitles(undefined)).toEqual([]);
    expect(parseRuneliteTitles(null)).toEqual([]);
  });
});

describe('detectRuneliteWindows', () => {
  it('asks PowerShell for the RuneLite window titles on win32', async () => {
    const execFileImpl = fakeExec('RuneLite - Test Main\r\n');

    const result = await detectRuneliteWindows({ execFileImpl, platform: 'win32' });

    expect(result).toEqual({ running: true, rsns: ['Test Main'] });
    expect(execFileImpl).toHaveBeenCalledTimes(1);
    expect(execFileImpl).toHaveBeenCalledWith('powershell.exe', POWERSHELL_ARGS, {
      timeout: 5000,
      windowsHide: true,
    });
  });

  it('reports every logged-in client', async () => {
    const execFileImpl = fakeExec('RuneLite - Test Main\r\nRuneLite\r\nRuneLite - Iron Tester\r\n');
    expect(await detectRuneliteWindows({ execFileImpl, platform: 'win32' })).toEqual({
      running: true,
      rsns: ['Test Main', 'Iron Tester'],
    });
  });

  it('is running without a name while the client sits at the login screen', async () => {
    const execFileImpl = fakeExec('RuneLite\r\n');
    expect(await detectRuneliteWindows({ execFileImpl, platform: 'win32' })).toEqual({ running: true, rsns: [] });
  });

  it('counts any title that starts with RuneLite as running', async () => {
    const execFileImpl = fakeExec('RuneLite Launcher\r\n');
    expect(await detectRuneliteWindows({ execFileImpl, platform: 'win32' })).toEqual({ running: true, rsns: [] });
  });

  it('is not running when PowerShell prints nothing', async () => {
    for (const stdout of ['', '\r\n']) {
      const execFileImpl = fakeExec(stdout);
      expect(await detectRuneliteWindows({ execFileImpl, platform: 'win32' })).toEqual({ running: false, rsns: [] });
    }
  });

  it('is not running when PowerShell cannot be started', async () => {
    const error = Object.assign(new Error('spawn powershell.exe ENOENT'), { code: 'ENOENT' });
    const execFileImpl = vi.fn(async () => {
      throw error;
    });
    expect(await detectRuneliteWindows({ execFileImpl, platform: 'win32' })).toEqual({ running: false, rsns: [] });
    expect(execFileImpl).toHaveBeenCalledTimes(1);
  });

  it('is not running when PowerShell is killed by the timeout', async () => {
    // What promisified execFile rejects with once `timeout` expires; partial stdout is not trusted.
    const error = Object.assign(new Error('Command failed: powershell.exe'), {
      killed: true,
      signal: 'SIGTERM',
      stdout: 'RuneLite - Test Main\r\n',
    });
    const execFileImpl = vi.fn(() => Promise.reject(error));
    expect(await detectRuneliteWindows({ execFileImpl, platform: 'win32' })).toEqual({ running: false, rsns: [] });
  });

  it('is not running when execFileImpl throws before returning a promise', async () => {
    const execFileImpl = vi.fn(() => {
      throw new TypeError('bad argument');
    });
    expect(await detectRuneliteWindows({ execFileImpl, platform: 'win32' })).toEqual({ running: false, rsns: [] });
  });

  it.each(['linux', 'darwin'])('never starts a process on %s', async (platform) => {
    const execFileImpl = fakeExec('RuneLite - Test Main\r\n');
    expect(await detectRuneliteWindows({ execFileImpl, platform })).toEqual({ running: false, rsns: [] });
    expect(execFileImpl).not.toHaveBeenCalled();
  });

  it('returns a fresh result object each time', async () => {
    const first = await detectRuneliteWindows({ execFileImpl: fakeExec(''), platform: 'linux' });
    first.rsns.push('Test Main');
    const second = await detectRuneliteWindows({ execFileImpl: fakeExec(''), platform: 'linux' });
    expect(second).toEqual({ running: false, rsns: [] });
  });
});
