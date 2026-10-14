// Get connected: the first start in one card, its three steps ticked from what sync found (plan
// item 9 of the simplification).
import { describe, expect, it } from 'vitest';
import { connectPointer, getConnected } from '../../../src/renderer/components/getConnected.js';
import { toString } from '../../../src/renderer/html.js';
import { datasets, syncState } from '../views/samples.js';

const PLUGIN_HUB = 'https://runelite.net/plugin-hub';
const runelite = (found) => syncState({ activeId: null, runelite: { dir: 'C:\\x', ...found } });
const draw = (data, state = {}) => toString(getConnected(data, state));
// The steps: [whether it is done (null for the step that is an alternative), its title].
const steps = (markup) =>
  [...markup.matchAll(/<li class="connect-step( connect-step-done)?">(?:<span class="connect-mark( connect-done)?" role="img" aria-label="[^"]*">[^<]*<\/span>|<span class="connect-mark connect-or" aria-hidden="true"><\/span>)<div class="connect-body"><div class="connect-title">([^<]*)<\/div>/g)].map(
    ([all, stepDone, , title]) => [all.includes('connect-or') ? null : stepDone !== undefined, title],
  );

describe('getConnected', () => {
  it('has three steps: RuneLite, the Exporter, or an account by name, none done on a first start', () => {
    const markup = draw({ sync: runelite({ exists: false, hasProfiles: false, hasExporter: false }), datasets: datasets() });

    expect(markup).toMatch(/^<section class="card get-connected"><div class="card-header"><div class="card-title">Get connected<\/div><\/div><ol class="connect-steps">/);
    expect(steps(markup)).toEqual([
      [false, 'Log in to the game through RuneLite'],
      [false, 'Install the Account Data Exporter plugin'],
      [null, 'Or add an account by name'],
    ]);
    // The way to the setting of RuneLite's folder, to the Plugin Hub, and the field of a name.
    expect(markup).toContain('RuneLite was not found. GearScape looks in its usual folder; another one can be set. <button type="button" class="link" data-action="nav" data-view="settings">RuneLite folder</button>');
    expect(markup).toContain(`<button type="button" class="link" data-action="open-external" data-url="${PLUGIN_HUB}">Plugin Hub</button>`);
    expect(markup).toContain('It brings the bank, the gear and the Slayer task.');
    expect(markup).toContain('data-input="rsn" data-enter="add-account"');
    expect(markup).toContain('data-action="add-account">Add account</button>');
  });

  it('ticks each step live from what sync found', () => {
    const profiles = draw({ sync: runelite({ exists: true, hasProfiles: false, hasExporter: false }) });
    expect(steps(profiles).map(([done]) => done)).toEqual([false, false, null]);
    expect(profiles).toContain('RuneLite was found, but no account profile yet.');

    const found = draw({ sync: runelite({ exists: true, hasProfiles: true, hasExporter: false }) });
    expect(steps(found).map(([done]) => done)).toEqual([true, false, null]);
    expect(found).toContain('<span class="connect-mark connect-done" role="img" aria-label="done">\u2713</span>');

    const all = draw({ sync: runelite({ exists: true, hasProfiles: true, hasExporter: true }) });
    expect(steps(all).map(([done]) => done)).toEqual([true, true, null]);
    // After its first mention on the card the plugin is "the Exporter".
    expect(all).toContain('The Exporter was found: the bank, the gear and the Slayer task come with it.');
    // Without a sync state nothing is ticked.
    expect(steps(draw({})).map(([done]) => done)).toEqual([false, false, null]);
  });

  it('says above the steps when accounts GearScape knows are hidden, with the way to them in Settings', () => {
    const manage = '<button type="button" class="link" data-action="account-manage">Manage accounts</button>';

    expect(draw({ hidden: 3 })).toContain(`<div class="card-title">Get connected</div></div><div class="connect-hidden">3 accounts GearScape knows are hidden and not shown. ${manage}</div><ol class="connect-steps">`);
    expect(draw({ hidden: 1 })).toContain(`<div class="connect-hidden">One account GearScape knows is hidden and not shown. ${manage}</div>`);
    for (const hidden of [0, null, undefined, -1, 1.5, '2']) expect(draw({ hidden })).not.toContain('connect-hidden');
  });

  it('says in one line when the wiki data has not downloaded', () => {
    const offline = datasets().map((entry) => ({ ...entry, fetchedAt: null }));
    expect(draw({ datasets: offline })).toContain('<div class="connect-wiki">Wiki data: 12 of 12 datasets are not downloaded yet.');
    expect(draw({ datasets: datasets() })).not.toContain('connect-wiki');
    expect(draw({ datasets: null })).not.toContain('connect-wiki');
  });

  it('keeps what is typed into the field, and its message', () => {
    const markup = draw({}, { rsn: 'Iron Tester', addError: 'network' });

    expect(markup).toContain('value="Iron Tester"');
    expect(markup).toContain('Could not reach the hiscores');
  });
});

describe('connectPointer', () => {
  it('is one line with the way to the card', () => {
    expect(toString(connectPointer('Nothing here yet.'))).toBe(
      '<div class="note-box connect-pointer">Nothing here yet. <button type="button" class="link" data-action="nav" data-view="dashboard">Get connected</button></div>',
    );
  });
});
