import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAccountFiles } from '../../src/main/accountFiles.js';

// What keeps the files of an account safe is tested through the modules made on top of this one
// (trades.test.js, portfolio/files.test.js). Here is what none of them could show of its own.

const MAIN = { id: '4821973650127784531', rsn: 'Test Main' };

let dir;
let files;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-account-files-'));
  files = createAccountFiles({
    dir,
    what: 'notes',
    version: 1,
    empty: () => ({ notes: [] }),
    isWhole: (raw) => Array.isArray(raw.notes),
    clean: (raw) => ({ value: { notes: raw?.notes ?? [] }, dropped: 0 }),
    pack: ({ notes }) => ({ notes }),
    merge: (own) => own,
  });
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('a change that gives no content back', () => {
  it.each([
    ['nothing at all', () => undefined],
    ['null', () => null],
    ['an answer without the content', () => ({ note: 'a' })],
    ['null for the content', () => ({ value: null })],
    ['an answer without the content after a wait', async () => ({})],
  ])('is a mistake in the code when it gives %s, and nothing is written', async (_label, change) => {
    await files.change(MAIN, () => ({ value: { notes: ['a'] } }));
    const names = await fs.readdir(dir);
    const before = await fs.readFile(path.join(dir, names[0]), 'utf8');

    const error = await files.change(MAIN, change).catch((caught) => caught);
    expect(error).toBeInstanceOf(TypeError);
    expect(error.message).toMatch(/^notes: /);
    expect(error.message).not.toContain(MAIN.id);

    expect(await fs.readdir(dir)).toEqual(names);
    expect(await fs.readFile(path.join(dir, names[0]), 'utf8')).toBe(before);
    expect(await files.get(MAIN)).toEqual({ notes: ['a'] });
    // And the next change goes through.
    await files.change(MAIN, ({ notes }) => ({ value: { notes: [...notes, 'b'] } }));
    expect(await files.get(MAIN)).toEqual({ notes: ['a', 'b'] });
  });
});
