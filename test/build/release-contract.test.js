import { describe, it, expect } from 'vitest';
import { resolveReleaseContract } from '../../scripts/release-contract.mjs';

describe('resolveReleaseContract', () => {
  it('2.4.2-beta.1 as beta is a prerelease', () => {
    expect(resolveReleaseContract({ tag: 'v2.4.2-beta.1', version: '2.4.2-beta.1', channel: 'beta' }))
      .toEqual({ channel: 'beta', releaseType: 'prerelease' });
  });
  it('2.4.2-beta.2 as beta is a prerelease', () => {
    expect(resolveReleaseContract({ tag: 'v2.4.2-beta.2', version: '2.4.2-beta.2', channel: 'beta' }))
      .toEqual({ channel: 'beta', releaseType: 'prerelease' });
  });
  it('2.4.2 as stable is a normal release', () => {
    expect(resolveReleaseContract({ tag: 'v2.4.2', version: '2.4.2', channel: 'stable' }))
      .toEqual({ channel: 'stable', releaseType: 'release' });
  });
  it('rejects a beta version configured as stable', () => {
    expect(() => resolveReleaseContract({ tag: 'v2.4.2-beta.1', version: '2.4.2-beta.1', channel: 'stable' }))
      .toThrow(/beta release but channel 'stable'/);
  });
  it('rejects a stable version configured as beta', () => {
    expect(() => resolveReleaseContract({ tag: 'v2.4.2', version: '2.4.2', channel: 'beta' }))
      .toThrow(/stable release but channel 'beta'/);
  });
  it('rejects a tag that disagrees with the package version', () => {
    expect(() => resolveReleaseContract({ tag: 'v2.4.3', version: '2.4.2', channel: 'stable' }))
      .toThrow(/does not match package version/);
  });
  it('derives the channel when it is omitted', () => {
    expect(resolveReleaseContract({ tag: 'v2.4.2-beta.1', version: '2.4.2-beta.1' }).releaseType).toBe('prerelease');
    expect(resolveReleaseContract({ tag: 'v2.4.2', version: '2.4.2' }).releaseType).toBe('release');
    expect(resolveReleaseContract({ tag: 'v2.4.2', version: '2.4.2', channel: '' }).releaseType).toBe('release');
  });
  it('rejects unsupported versions', () => {
    for (const version of ['2.4.2-rc.1', '2.4.2-alpha.1', '2.4', '', undefined, '2.4.2-beta', '2.4.2-beta.1.x']) {
      expect(() => resolveReleaseContract({ tag: `v${version}`, version })).toThrow(/unsupported version/);
    }
  });
  it('rejects a tag without the v prefix or missing', () => {
    expect(() => resolveReleaseContract({ tag: '2.4.2', version: '2.4.2' })).toThrow(/does not match/);
    expect(() => resolveReleaseContract({ version: '2.4.2' })).toThrow(/does not match/);
  });
  it('rejects an unknown channel name', () => {
    expect(() => resolveReleaseContract({ tag: 'v2.4.2', version: '2.4.2', channel: 'nightly' })).toThrow(/channel 'nightly'/);
  });
});
