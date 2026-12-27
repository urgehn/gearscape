import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { inLog } from '../../src/main/inLog.js';

describe('inLog', () => {
  it('says the code alone of a file that cannot be read, never which one', async () => {
    const error = await fs.readFile(path.join(os.tmpdir(), 'no-such-folder', 'rsn_test_main.json')).catch((failed) => failed);
    expect(error.message).toContain('rsn_test_main');
    expect(inLog(error)).toBe('ENOENT');
  });

  it('cuts a path out of a text, and gives its first line alone', () => {
    expect(inLog('Update has already been downloaded to C:\\Users\\Some One\\pending\\Setup.exe).')).toBe('Update has already been downloaded to (a path)');
    expect(inLog(new Error("cannot read 'd:/games/x.json'"))).toBe("cannot read '(a path)");
    expect(inLog('Executing: \\\\server\\home\\Setup.exe with args: /S')).toBe('Executing: (a path)');
    expect(inLog('Error: Error: odd\n    at C:\\Users\\x.js')).toBe('Error: Error: odd');
    for (const text of ['Full: 90,000.1 KB, To download: 1,200 KB (1%)', 'Found version 2 (url: https://github.com/o/r/a.exe)']) expect(inLog(text)).toBe(text);
  });

  it('says the message where there is no code, and any other thing as it is', () => {
    expect(inLog(new Error('the window is gone'))).toBe('the window is gone');
    expect(inLog(Object.assign(new Error('odd'), { code: 5 }))).toBe('odd');
    expect([inLog('settings'), inLog(null), inLog(undefined)]).toEqual(['settings', 'null', 'undefined']);
  });
});
