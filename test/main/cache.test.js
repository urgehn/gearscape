import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCache } from '../../src/main/cache.js';

const FETCHED_AT = 1760000000000;

let root;
let dir;
let cache;

beforeEach(async () => {
  // The cache directory is a child of the temp folder and does not exist yet,
  // so the tests can also see anything written outside it.
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-cache-'));
  dir = path.join(root, 'cache');
  cache = createCache(dir);
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('createCache', () => {
  it('returns null when the cache directory does not exist', async () => {
    await expect(cache.get('prices')).resolves.toBeNull();
  });

  it('returns null when the cache directory is empty', async () => {
    await fs.mkdir(dir);
    await expect(cache.get('prices')).resolves.toBeNull();
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('returns null for a name that was never stored', async () => {
    await cache.set('mapping', { 4151: { id: 4151, name: 'Abyssal whip' } }, FETCHED_AT);
    await expect(cache.get('prices')).resolves.toBeNull();
  });

  it('returns the stored value with its fetch time', async () => {
    const value = { 4151: { high: 1500000, low: 1480000 } };
    await cache.set('prices', value, FETCHED_AT);
    await expect(cache.get('prices')).resolves.toEqual({ value, fetchedAt: FETCHED_AT });
  });

  it('stores each dataset as <dir>/<name>.json holding { fetchedAt, value }', async () => {
    await cache.set('equipment', [{ id: 4151, name: 'Abyssal whip', slot: 'weapon' }], FETCHED_AT);
    const onDisk = JSON.parse(await fs.readFile(path.join(dir, 'equipment.json'), 'utf8'));
    expect(onDisk).toEqual({
      fetchedAt: FETCHED_AT,
      value: [{ id: 4151, name: 'Abyssal whip', slot: 'weapon' }],
    });
    expect(await fs.readdir(dir)).toEqual(['equipment.json']);
  });

  it('replaces an earlier value for the same name', async () => {
    await cache.set('prices', { old: true }, FETCHED_AT);
    await cache.set('prices', { old: false }, FETCHED_AT + 300000);
    await expect(cache.get('prices')).resolves.toEqual({
      value: { old: false },
      fetchedAt: FETCHED_AT + 300000,
    });
  });

  it('keeps datasets apart', async () => {
    await cache.set('mapping', ['mapping rows'], FETCHED_AT);
    await cache.set('item-aliases-2', ['alias rows'], FETCHED_AT + 1);
    await expect(cache.get('mapping')).resolves.toEqual({ value: ['mapping rows'], fetchedAt: FETCHED_AT });
    await expect(cache.get('item-aliases-2')).resolves.toEqual({
      value: ['alias rows'],
      fetchedAt: FETCHED_AT + 1,
    });
  });

  it('reads a truncated cache file as null', async () => {
    await cache.set('equipment', [{ id: 4151, name: 'Abyssal whip', slot: 'weapon' }], FETCHED_AT);
    const file = path.join(dir, 'equipment.json');
    const whole = await fs.readFile(file, 'utf8');
    await fs.writeFile(file, whole.slice(0, Math.floor(whole.length / 2)));
    await expect(cache.get('equipment')).resolves.toBeNull();
  });

  it.each([
    ['an array', '[1, 2, 3]'],
    ['a bare string', '"prices"'],
    ['JSON null', 'null'],
    ['an entry without fetchedAt', '{ "value": { "a": 1 } }'],
    ['an entry whose fetchedAt is not a number', '{ "fetchedAt": "yesterday", "value": { "a": 1 } }'],
    ['an entry without value', '{ "fetchedAt": 1760000000000 }'],
  ])('reads %s as null', async (_label, content) => {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'prices.json'), content);
    await expect(cache.get('prices')).resolves.toBeNull();
  });

  it('recovers from a corrupt file on the next set', async () => {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'prices.json'), '{ "fetchedAt": 17600');
    await cache.set('prices', { fresh: true }, FETCHED_AT);
    await expect(cache.get('prices')).resolves.toEqual({ value: { fresh: true }, fetchedAt: FETCHED_AT });
  });

  it.each([
    ['an empty string', ''],
    ['a parent directory', '../settings'],
    ['a forward slash', 'wiki/prices'],
    ['a backslash', 'wiki\\prices'],
    ['a dot', 'prices.json'],
    ['an upper-case letter', 'Prices'],
    ['a space', 'item mapping'],
    ['a trailing newline', 'prices\n'],
    ['a drive letter', 'C:prices'],
    ['a number', 42],
    ['null', null],
    ['undefined', undefined],
  ])('rejects a name with %s', async (_label, name) => {
    await expect(cache.get(name)).rejects.toThrow(TypeError);
    await expect(cache.set(name, { escaped: true }, FETCHED_AT)).rejects.toThrow(TypeError);
    await expect(cache.remove(name)).rejects.toThrow(TypeError);
    // Nothing was created: not the cache directory and nothing beside it.
    expect(await fs.readdir(root)).toEqual([]);
  });

  it('removes the stored copy of one name and no other', async () => {
    await cache.set('prices', { a: 1 }, FETCHED_AT);
    await cache.set('prices-1h', { a: 2 }, FETCHED_AT);
    await cache.remove('prices-1h');
    await expect(cache.get('prices-1h')).resolves.toBeNull();
    expect(await fs.readdir(dir)).toEqual(['prices.json']);
  });

  it('removes what a write that never finished left of the name', async () => {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'prices-1h.json.4711.tmp'), '{ "fetchedAt": 17600');
    await fs.writeFile(path.join(dir, 'prices.json.4711.tmp'), '{');
    await cache.remove('prices-1h');
    expect(await fs.readdir(dir)).toEqual(['prices.json.4711.tmp']);
  });

  it('remove is a no-op for a missing file or directory, and does not throw when a file cannot be removed', async () => {
    await expect(cache.remove('prices-1h')).resolves.toBeUndefined();
    expect(await fs.readdir(root)).toEqual([]);
    // A directory under the file's name cannot be unlinked.
    await fs.mkdir(path.join(dir, 'prices-1h.json'), { recursive: true });
    await expect(cache.remove('prices-1h')).resolves.toBeUndefined();
  });

  it('rejects a set without a usable fetch time or value', async () => {
    await expect(cache.set('prices', { a: 1 }, undefined)).rejects.toThrow(TypeError);
    await expect(cache.set('prices', { a: 1 }, Number.NaN)).rejects.toThrow(TypeError);
    await expect(cache.set('prices', { a: 1 }, '1760000000000')).rejects.toThrow(TypeError);
    await expect(cache.set('prices', undefined, FETCHED_AT)).rejects.toThrow(TypeError);
    await expect(cache.get('prices')).resolves.toBeNull();
  });
});
