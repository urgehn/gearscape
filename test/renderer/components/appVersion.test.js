// The version of the app and when it was last updated (components/appVersion.js).
import { describe, expect, it } from 'vitest';
import { version } from '../../../package.json';
import { compareVersions, newsCard, newsOf, releaseList, versionLine, versionLines } from '../../../src/renderer/components/appVersion.js';
import { toString } from '../../../src/renderer/html.js';
import releases from '../../../src/shared/releases.json';

const at = (hours, minutes) => new Date(2026, 11, 12, hours, minutes).getTime();
const BUILD = { version: '2.1.0', builtAt: at(13, 5), commit: 'abc1234' };
const INSTALLED = { version: '2.1.0', builtAt: BUILD.builtAt, since: at(14, 20), previous: '2.0.0' };
const LIST = [
  { version: '2.2.0', date: '2027-01-02', changes: ['Later'] },
  { version: '2.1.0', date: '2026-12-12', changes: ['Second', 'Third <b>'] },
  { version: '2.0.1', date: '2026-11-01', changes: ['First'] },
  { version: '2.0.0', date: '2026-10-16', changes: ['Old'] },
];

describe('the version at the foot of the sidebar', () => {
  it('says the version and when it was last updated, and leads to About', () => {
    expect(toString(versionLine(INSTALLED, BUILD))).toBe(
      '<button type="button" class="app-version" id="app-version" data-action="about" title="What is new in this version"><span class="sv-dot" aria-hidden="true"></span><span class="app-version-name" data-short="2.1.0">Version 2.1.0</span><span class="app-version-date">Updated 12 Dec 2026, 14:20</span></button>',
    );
  });

  it('wears the badge dot and keeps its action and short number', () => {
    const line = toString(versionLine(INSTALLED, BUILD));
    expect(line).toContain('class="sv-dot"');
    expect(line).toContain('data-action="about"');
    expect(line).toContain('data-short="2.1.0"');
    expect(line).not.toContain('onclick');
  });

  it('says the version alone while the day is not known, or is that of another version', () => {
    for (const installed of [null, { ...INSTALLED, version: '2.0.0' }]) expect(toString(versionLine(installed, BUILD))).not.toContain('Updated');
  });
});

it('About says when it was updated here, when the build was made and from what', () => {
  expect(toString(versionLines(INSTALLED, BUILD))).toBe(
    '<div class="setting-line"><strong>GearScape 2.1.0</strong><br>Updated 12 Dec 2026, 14:20. Built 12 Dec 2026, 13:05 (abc1234).</div>',
  );
  expect(toString(versionLines(null, { version: '2.1.0', builtAt: null, commit: null }))).toBe('<div class="setting-line"><strong>GearScape 2.1.0</strong></div>');
});

describe('what is new', () => {
  const versions = (settings) => newsOf(settings, BUILD, LIST).map((release) => release.version);

  it('is all that came after the version that ran before, until it is put away', () => {
    expect(versions({ installed: INSTALLED, newsSeen: '2.0.0' })).toEqual(['2.1.0', '2.0.1']);
    expect(versions({ installed: { ...INSTALLED, previous: null }, newsSeen: null })).toEqual(['2.1.0']);
    expect(versions({ installed: INSTALLED, newsSeen: '2.1.0' })).toEqual([]);
    expect(versions({ installed: null, newsSeen: null })).toEqual([]);
    expect(versions(null)).toEqual([]);
  });

  it('stands on a card with a button to put it away; no card without news', () => {
    const markup = toString(newsCard({ installed: INSTALLED, newsSeen: null }, BUILD, LIST));
    expect(markup).toContain('GearScape is updated to 2.1.0');
    expect(markup).toContain('data-action="news-seen">Got it</button>');
    expect(markup).toContain('<li>Second</li><li>Third &lt;b&gt;</li><li>First</li>');
    expect(newsCard({ installed: INSTALLED, newsSeen: '2.1.0' }, BUILD, LIST)).toBe('');
  });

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

  it('the news of a beta shows after the release before it', () => {
    const list = [{ version: '2.4.2-beta.1', date: '2026-12-18', changes: ['Beta'] }, { version: '2.4.1', date: '2026-12-15', changes: ['Old'] }];
    const build = { version: '2.4.2-beta.1', builtAt: null, commit: null };
    const installed = { version: '2.4.2-beta.1', builtAt: null, since: at(10, 0), previous: '2.4.1' };
    expect(newsOf({ installed, newsSeen: null }, build, list).map((release) => release.version)).toEqual(['2.4.2-beta.1']);
  });
});

it('the list of versions begins with the one of package.json, newest first, each with its day and what it brought', () => {
  expect(releases[0].version).toBe(version);
  for (const [at, release] of releases.entries()) {
    expect(release.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(release.changes.length).toBeGreaterThan(0);
    if (at > 0) expect(compareVersions(releases[at - 1].version, release.version)).toBeGreaterThan(0);
  }
  expect(toString(releaseList(LIST))).toContain('<strong>2.1.0</strong> <span class="release-date">12 Dec 2026</span>');
});
