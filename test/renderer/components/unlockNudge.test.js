// Unlock nudge: the panel a gated view shows in place of paid content.
import { describe, expect, it } from 'vitest';
import { unlockNudge } from '../../../src/renderer/components/unlockNudge.js';
import { toString } from '../../../src/renderer/html.js';

describe('unlockNudge', () => {
  it('names the locked feature and offers Buy through the open-external action', () => {
    const markup = toString(unlockNudge('the boss helper'));
    expect(markup).toContain('the boss helper');
    expect(markup).toContain('data-action="open-external"');
    expect(markup).toContain('data-url="https://urge.gumroad.com/l/gearscape"');
  });

  it('points to Settings for entering a license key', () => {
    const markup = toString(unlockNudge('Upgrades'));
    expect(markup).toContain('Settings');
    expect(markup).toContain('license key');
  });

  it('gives a working way on: a link to Settings and a link to Help, not plain text', () => {
    const markup = toString(unlockNudge('Upgrades'));
    expect(markup).toContain('data-action="nav" data-view="settings"');
    expect(markup).toContain('data-action="nav" data-view="help"');
  });

  it('escapes the feature name', () => {
    const markup = toString(unlockNudge('<img src=x> & "co"'));
    expect(markup).not.toContain('<img');
    expect(markup).toContain('&lt;img src=x&gt; &amp;');
  });
});
