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

  it('says the message where there is no code, and any other thing as it is', () => {
    expect(inLog(new Error('the window is gone'))).toBe('the window is gone');
    expect(inLog(Object.assign(new Error('odd'), { code: 5 }))).toBe('odd');
    expect([inLog('settings'), inLog(null), inLog(undefined)]).toEqual(['settings', 'null', 'undefined']);
  });
});
