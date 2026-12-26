// Which of two versions is the newer one (shared/versionOrder.js).
import { describe, expect, it } from 'vitest';
import { compareVersions } from '../../src/shared/versionOrder.js';

describe('the order of versions', () => {
  it('versions are compared number by number', () => {
    expect(compareVersions('2.10.0', '2.9.3')).toBeGreaterThan(0);
    expect(compareVersions('2.1.0', '2.1.0')).toBe(0);
    expect(compareVersions('1.9.9', '2.0.0')).toBeLessThan(0);
  });

  it('a prerelease ranks above the older release and below its own release', () => {
    expect(compareVersions('2.4.2-beta.1', '2.4.1')).toBeGreaterThan(0);
    expect(compareVersions('2.4.2-beta.1', '2.4.2')).toBeLessThan(0);
    expect(compareVersions('2.4.2', '2.4.2-beta.1')).toBeGreaterThan(0);
    expect(compareVersions('2.4.2-beta.2', '2.4.2-beta.1')).toBeGreaterThan(0);
    expect(compareVersions('2.4.2-beta.10', '2.4.2-beta.9')).toBeGreaterThan(0);
    expect(compareVersions('2.4.2-beta.1', '2.4.2-beta.1')).toBe(0);
  });
});
