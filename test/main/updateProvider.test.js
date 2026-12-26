// What is handed to electron-updater (main/updateProvider.js), with electron-updater's own Provider.
import electronUpdater from 'electron-updater';
import { describe, expect, it } from 'vitest';
import { updateProviderFor } from '../../src/main/updateProvider.js';

const { Provider } = electronUpdater;
const FILE = { url: 'GearScape-Setup.exe', sha512: 'abc', size: 5 };
const INFO = { version: '2.4.2-beta.14', tag: 'v2.4.2-beta.14', files: [FILE] };
const RUNTIME = { isUseMultipleRangeRequest: true, platform: 'win32', executor: {} };
// As electron-updater makes it: new (options, updater, runtimeOptions).
const made = (info = INFO) => new (updateProviderFor(Provider, { info, repo: 'o/r' }))({ provider: 'custom' }, {}, RUNTIME);

describe('the provider of one version', () => {
  it('is one of electron-updater, and gives the version it was made for', async () => {
    expect(made()).toBeInstanceOf(Provider);
    expect(await made().getLatestVersion()).toBe(INFO);
  });

  it('gives the address of each file under the tag, with the entry its download is checked by', () => {
    const [file] = made().resolveFiles(INFO);
    expect(file.url.href).toBe('https://github.com/o/r/releases/download/v2.4.2-beta.14/GearScape-Setup.exe');
    expect(file.info).toBe(FILE);
  });

  it('refuses a file without a checksum, which would be installed unchecked', () => {
    expect(() => made().resolveFiles({ ...INFO, files: [{ ...FILE, sha512: undefined }] })).toThrow(/sha512/);
  });

  // GitHub's file servers answer one range at a time.
  it('asks for one range per request, and keeps the rest of what electron-updater gave it', () => {
    expect(made().isUseMultipleRangeRequest).toBe(false);
    expect(made().executor).toBe(RUNTIME.executor);
  });

  // The block map of the running version is looked for where the new one is, with the version replaced.
  it('leads to the block maps of both versions', async () => {
    const provider = made();
    const maps = await provider.getBlockMapFiles(provider.resolveFiles(INFO)[0].url, '2.4.2-beta.13', '2.4.2-beta.14');
    expect(maps.map(({ href }) => href)).toEqual([
      'https://github.com/o/r/releases/download/v2.4.2-beta.13/GearScape-Setup.exe.blockmap',
      'https://github.com/o/r/releases/download/v2.4.2-beta.14/GearScape-Setup.exe.blockmap',
    ]);
  });
});
