import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { defaultRuneliteDir, exporterDirs, findRsProfileFile, runeliteStatus } from '../../../src/main/sync/runeliteDir.js';

const MAIN_FILE = '$rsprofile--1.properties';

let tmp;
let dir;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'gearscape-rldir-'));
  dir = path.join(tmp, 'runelite');
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

async function makeProfiles(...names) {
  const profiles = path.join(dir, 'profiles2');
  await fs.mkdir(profiles, { recursive: true });
  for (const name of names) await fs.writeFile(path.join(profiles, name), '#RuneLite configuration\n');
  return profiles;
}

describe('defaultRuneliteDir', () => {
  it('is the .runelite folder in the home directory', () => {
    expect(defaultRuneliteDir(tmp)).toBe(path.join(tmp, '.runelite'));
  });
});

describe('exporterDirs', () => {
  it('is the folder of the plugin inside the RuneLite directory, then the one RuneLite moves it to', () => {
    expect(exporterDirs(dir)).toEqual([path.join(dir, 'account-data-exporter'), path.join(dir, 'plugin-data', 'account-data-exporter')]);
  });
});

describe('findRsProfileFile', () => {
  it('prefers $rsprofile--1.properties over any other rsprofile file', async () => {
    const profiles = await makeProfiles('$rsprofile-(old).properties', MAIN_FILE, '$rsprofile-999.properties', 'default-1700000000.properties');
    expect(await findRsProfileFile(dir)).toBe(path.join(profiles, MAIN_FILE));
  });

  it('falls back to the first $rsprofile-*.properties by name', async () => {
    const profiles = await makeProfiles('$rsprofile-7.properties', '$rsprofile-3.properties', 'default-1700000000.properties');
    expect(await findRsProfileFile(dir)).toBe(path.join(profiles, '$rsprofile-3.properties'));
  });

  it('ignores ordinary profiles, other extensions and folders', async () => {
    const profiles = await makeProfiles('default-1700000000.properties', '$rsprofile--1.properties.tmp', 'rsprofile--1.properties');
    await fs.mkdir(path.join(profiles, '$rsprofile-5.properties'));
    expect(await findRsProfileFile(dir)).toBeNull();
  });

  it('returns null when profiles2 or the RuneLite folder is missing', async () => {
    expect(await findRsProfileFile(dir)).toBeNull();
    await fs.mkdir(dir);
    expect(await findRsProfileFile(dir)).toBeNull();
  });

  it('returns null when no folder is configured', async () => {
    expect(await findRsProfileFile(null)).toBeNull();
    expect(await findRsProfileFile('')).toBeNull();
  });
});

describe('runeliteStatus', () => {
  it('reports a missing RuneLite folder', async () => {
    expect(await runeliteStatus(dir)).toEqual({ dir, exists: false, hasProfiles: false, hasExporter: false });
  });

  it('reports an empty RuneLite folder', async () => {
    await fs.mkdir(dir);
    expect(await runeliteStatus(dir)).toEqual({ dir, exists: true, hasProfiles: false, hasExporter: false });
  });

  it('reports profiles only when an rsprofile file can be read from profiles2', async () => {
    await makeProfiles('default-1700000000.properties');
    expect((await runeliteStatus(dir)).hasProfiles).toBe(false);
    await makeProfiles(MAIN_FILE);
    expect(await runeliteStatus(dir)).toEqual({ dir, exists: true, hasProfiles: true, hasExporter: false });
  });

  it('reports the exporter when its folder exists, in the old place, the new one or both', async () => {
    const [old, moved] = exporterDirs(dir);
    for (const folders of [[old], [moved], [old, moved]]) {
      for (const folder of folders) await fs.mkdir(folder, { recursive: true });
      expect(await runeliteStatus(dir)).toEqual({ dir, exists: true, hasProfiles: false, hasExporter: true });
      await fs.rm(dir, { recursive: true });
    }
  });

  it('does not take a file named like the exporter folder for the exporter, nor the folder of another plugin', async () => {
    for (const folder of exporterDirs(dir)) {
      await fs.mkdir(path.dirname(folder), { recursive: true });
      await fs.writeFile(folder, '');
    }
    await fs.mkdir(path.join(dir, 'plugin-data', 'ge-bridge'));
    expect((await runeliteStatus(dir)).hasExporter).toBe(false);
  });

  it('does not take a file for the RuneLite folder', async () => {
    await fs.writeFile(dir, '');
    expect(await runeliteStatus(dir)).toEqual({ dir, exists: false, hasProfiles: false, hasExporter: false });
  });

  it('reports nothing found when no folder is configured', async () => {
    expect(await runeliteStatus(null)).toEqual({ dir: null, exists: false, hasProfiles: false, hasExporter: false });
  });
});
