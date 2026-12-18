import { describe, it, expect } from 'vitest';
import { resolveReleaseContract } from '../../scripts/release-contract.mjs';

describe('resolveReleaseContract', () => {
  it('2.4.2-beta.1 as beta is a prerelease', () => {
    expect(resolveReleaseContract({ tag: 'v2.4.2-beta.1', version: '2.4.2-beta.1', channel: 'beta' }))
      .toEqual({ channel: 'beta', releaseType: 'prerelease', publishChannel: 'beta' });
  });
  it('2.4.2-beta.2 as beta is a prerelease', () => {
    expect(resolveReleaseContract({ tag: 'v2.4.2-beta.2', version: '2.4.2-beta.2', channel: 'beta' }))
      .toEqual({ channel: 'beta', releaseType: 'prerelease', publishChannel: 'beta' });
  });
  it('2.4.2 as stable is a normal release', () => {
    expect(resolveReleaseContract({ tag: 'v2.4.2', version: '2.4.2', channel: 'stable' }))
      .toEqual({ channel: 'stable', releaseType: 'release', publishChannel: 'latest' });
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
  it('maps the release channel to the electron-builder publish channel (stable -> latest)', () => {
    const beta = resolveReleaseContract({ tag: 'v1.2.3-beta.1', version: '1.2.3-beta.1' });
    expect(beta.publishChannel).toBe('beta');
    expect(beta.releaseType).toBe('prerelease');
    const stable = resolveReleaseContract({ tag: 'v1.2.3', version: '1.2.3' });
    expect(stable.publishChannel).toBe('latest');
    expect(stable.releaseType).toBe('release');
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

// Ref integrity (R1.2). Every case uses made-up versions, never package.json, so these stay
// valid whatever version the repo is at.
describe('resolveReleaseContract ref integrity', () => {
  const push = (v) => ({ eventName: 'push', refType: 'tag', refName: `v${v}`, tag: `v${v}`, version: v, channel: '' });
  const dispatch = (v, channel) => ({
    eventName: 'workflow_dispatch', refType: 'tag', refName: `v${v}`, tag: `v${v}`, version: v, channel,
  });

  it('1. valid beta tag push', () => {
    expect(resolveReleaseContract(push('1.2.3-beta.1'))).toEqual({ channel: 'beta', releaseType: 'prerelease', publishChannel: 'beta' });
  });
  it('2. valid stable tag push', () => {
    expect(resolveReleaseContract(push('1.2.3'))).toEqual({ channel: 'stable', releaseType: 'release', publishChannel: 'latest' });
  });
  it('3. valid beta dispatch from the matching tag', () => {
    expect(resolveReleaseContract(dispatch('1.2.3-beta.1', 'beta'))).toEqual({ channel: 'beta', releaseType: 'prerelease', publishChannel: 'beta' });
  });
  it('4. valid stable dispatch from the matching tag', () => {
    expect(resolveReleaseContract(dispatch('1.2.3', 'stable'))).toEqual({ channel: 'stable', releaseType: 'release', publishChannel: 'latest' });
  });
  it('5. dispatch from a branch with a valid-looking tag is rejected', () => {
    expect(() => resolveReleaseContract({
      eventName: 'workflow_dispatch', refType: 'branch', refName: 'main',
      tag: 'v1.2.3-beta.1', version: '1.2.3-beta.1', channel: 'beta',
    })).toThrow(/must be started from a tag ref, not 'branch'/);
  });
  it('6. dispatch from a different tag is rejected', () => {
    expect(() => resolveReleaseContract({
      eventName: 'workflow_dispatch', refType: 'tag', refName: 'v9.9.9',
      tag: 'v1.2.3-beta.1', version: '1.2.3-beta.1', channel: 'beta',
    })).toThrow(/selected ref 'v9.9.9' does not match the supplied tag 'v1.2.3-beta.1'/);
  });
  it('7. tag/version mismatch is rejected (push and dispatch)', () => {
    expect(() => resolveReleaseContract({ ...push('1.2.3'), tag: 'v1.2.4', refName: 'v1.2.4' }))
      .toThrow(/does not match package version/);
    expect(() => resolveReleaseContract({ ...dispatch('1.2.3', 'stable'), tag: 'v1.2.4', refName: 'v1.2.4' }))
      .toThrow(/does not match package version/);
  });
  it('8. channel/version mismatch is rejected', () => {
    expect(() => resolveReleaseContract(dispatch('1.2.3', 'beta'))).toThrow(/stable release but channel 'beta'/);
    expect(() => resolveReleaseContract(dispatch('1.2.3-beta.1', 'stable'))).toThrow(/beta release but channel 'stable'/);
  });
  it('a plain call with no event context behaves as before (no ref checks)', () => {
    expect(resolveReleaseContract({ tag: 'v1.2.3', version: '1.2.3', channel: 'stable' }))
      .toEqual({ channel: 'stable', releaseType: 'release', publishChannel: 'latest' });
  });
  it('a missing ref context on dispatch is rejected', () => {
    expect(() => resolveReleaseContract({ eventName: 'workflow_dispatch', tag: 'v1.2.3', version: '1.2.3', channel: 'stable' }))
      .toThrow(/must be started from a tag ref/);
  });
});
