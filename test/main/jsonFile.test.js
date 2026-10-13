import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readJson, writeJsonAtomic } from '../../src/main/jsonFile.js';

let dir;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-jsonfile-'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

async function tempFilesIn(folder) {
  return (await fs.readdir(folder)).filter((name) => name.endsWith('.tmp'));
}

// Rename failures are simulated with vi.spyOn(fs, 'rename'). That reaches the
// code under test because jsonFile.js calls fs.rename on this same default export.
function fsError(code) {
  return Object.assign(new Error(`${code}: simulated`), { code });
}

describe('readJson', () => {
  it('returns null when the file does not exist', async () => {
    await expect(readJson(path.join(dir, 'missing.json'))).resolves.toBeNull();
  });

  it('returns null when the directory does not exist either', async () => {
    await expect(readJson(path.join(dir, 'no-such-dir', 'missing.json'))).resolves.toBeNull();
  });

  it('returns null for an empty file', async () => {
    const file = path.join(dir, 'empty.json');
    await fs.writeFile(file, '');
    await expect(readJson(file)).resolves.toBeNull();
  });

  it('returns null for a truncated JSON document', async () => {
    const file = path.join(dir, 'truncated.json');
    const whole = JSON.stringify({
      id: '1122334455667788',
      rsn: 'Test Main',
      sections: { bank: { value: { items: [{ id: 4151, qty: 1 }] }, at: 1760000000000, source: 'exporter' } },
    });
    await fs.writeFile(file, whole.slice(0, Math.floor(whole.length / 2)));
    await expect(readJson(file)).resolves.toBeNull();
  });

  it('returns null for content that is not JSON', async () => {
    const file = path.join(dir, 'garbage.json');
    await fs.writeFile(file, '<html><body>404</body></html>');
    await expect(readJson(file)).resolves.toBeNull();
  });

  it('returns the parsed value of a valid file', async () => {
    const file = path.join(dir, 'valid.json');
    await fs.writeFile(file, '{ "rsn": "Iron Tester", "levels": [1, 2, 3], "nested": { "ok": true } }');
    await expect(readJson(file)).resolves.toEqual({
      rsn: 'Iron Tester',
      levels: [1, 2, 3],
      nested: { ok: true },
    });
  });

  it('rejects on an I/O error that does not mean "missing"', async () => {
    // A directory at that path is a real problem, not an absent file, so it is not hidden.
    await expect(readJson(dir)).rejects.toMatchObject({ code: 'EISDIR' });
  });
});

describe('writeJsonAtomic', () => {
  it('round-trips a value through readJson', async () => {
    const file = path.join(dir, 'account.json');
    const value = { rsn: 'Test Main', revision: 3, manual: { owned: [4151, 11802] }, mode: null };
    await writeJsonAtomic(file, value);
    await expect(readJson(file)).resolves.toEqual(value);
  });

  it('replaces an existing file', async () => {
    const file = path.join(dir, 'settings.json');
    await writeJsonAtomic(file, { assumePotions: true, runeliteDir: 'D:\\Games\\runelite' });
    await writeJsonAtomic(file, { assumePotions: false });
    await expect(readJson(file)).resolves.toEqual({ assumePotions: false });
  });

  it('creates missing parent directories', async () => {
    const file = path.join(dir, 'accounts', 'nested', 'deeper', 'a.json');
    await writeJsonAtomic(file, [1, 2, 3]);
    await expect(readJson(file)).resolves.toEqual([1, 2, 3]);
  });

  it('writes to <file>.<pid>.tmp beside the target and renames it into place', async () => {
    const file = path.join(dir, 'prices.json');
    const rename = vi.spyOn(fs, 'rename');
    await writeJsonAtomic(file, { ok: true });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(rename).toHaveBeenCalledWith(`${file}.${process.pid}.tmp`, file);
    expect(await fs.readdir(dir)).toEqual(['prices.json']);
  });

  it('retries the rename while Windows reports the target as locked', async () => {
    const file = path.join(dir, 'locked.json');
    await writeJsonAtomic(file, { version: 1 });
    const rename = vi
      .spyOn(fs, 'rename')
      .mockRejectedValueOnce(fsError('EPERM'))
      .mockRejectedValueOnce(fsError('EBUSY'))
      .mockRejectedValueOnce(fsError('EPERM'));

    await writeJsonAtomic(file, { version: 2 });

    expect(rename).toHaveBeenCalledTimes(4);
    await expect(readJson(file)).resolves.toEqual({ version: 2 });
    expect(await tempFilesIn(dir)).toEqual([]);
  });

  it('gives up after three retries, keeps the old file and removes the temp file', async () => {
    const file = path.join(dir, 'locked.json');
    await writeJsonAtomic(file, { version: 1 });
    const rename = vi.spyOn(fs, 'rename').mockRejectedValue(fsError('EBUSY'));

    await expect(writeJsonAtomic(file, { version: 2 })).rejects.toMatchObject({ code: 'EBUSY' });

    expect(rename).toHaveBeenCalledTimes(4);
    await expect(readJson(file)).resolves.toEqual({ version: 1 });
    expect(await tempFilesIn(dir)).toEqual([]);
  });

  it('does not retry an error that is not a lock', async () => {
    const file = path.join(dir, 'other.json');
    const rename = vi.spyOn(fs, 'rename').mockRejectedValue(fsError('EXDEV'));

    await expect(writeJsonAtomic(file, { version: 1 })).rejects.toMatchObject({ code: 'EXDEV' });

    expect(rename).toHaveBeenCalledTimes(1);
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('keeps working for the same file after a failed write', async () => {
    const file = path.join(dir, 'recover.json');
    vi.spyOn(fs, 'rename').mockRejectedValueOnce(fsError('EXDEV'));

    const failed = writeJsonAtomic(file, { version: 1 });
    const queuedBehindIt = writeJsonAtomic(file, { version: 2 });

    await expect(failed).rejects.toMatchObject({ code: 'EXDEV' });
    await expect(queuedBehindIt).resolves.toBeUndefined();
    await expect(readJson(file)).resolves.toEqual({ version: 2 });
  });

  it('rejects a value JSON cannot represent and writes nothing', async () => {
    const file = path.join(dir, 'bad.json');
    const circular = {};
    circular.self = circular;

    await expect(writeJsonAtomic(file, undefined)).rejects.toThrow(TypeError);
    await expect(writeJsonAtomic(file, circular)).rejects.toThrow(TypeError);

    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('writes the value as it was when the call was made', async () => {
    const file = path.join(dir, 'snapshot.json');
    const value = { revision: 1 };
    const pending = writeJsonAtomic(file, value);
    value.revision = 2;
    await pending;
    await expect(readJson(file)).resolves.toEqual({ revision: 1 });
  });

  it('runs concurrent writes to one file in call order, so the last call wins', async () => {
    const file = path.join(dir, 'busy.json');
    const pad = 'x'.repeat(4096);
    const writes = Array.from({ length: 25 }, (_, n) => writeJsonAtomic(file, { n, pad }));

    await Promise.all(writes);

    // JSON.parse throws on two interleaved documents, so this also proves the file holds exactly one.
    expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual({ n: 24, pad });
    expect(await fs.readdir(dir)).toEqual(['busy.json']);
  });
});
