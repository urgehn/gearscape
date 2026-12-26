import { describe, expect, it } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import help from '../../../src/renderer/views/help.js';

describe('the Help view', () => {
  const markup = toString(help.render(null, { now: 0 }));

  it('is a static view that needs no data', async () => {
    expect(help.id).toBe('help');
    expect(help.title).toBe('Help');
    expect(help.actions).toEqual({});
    expect(help.inputs).toEqual({});
    expect(await help.load()).toBe(null);
  });

  it('renders real markup built with html, opening with a tag', () => {
    expect(markup.startsWith('<')).toBe(true);
    expect(markup).toContain('<details');
    expect(markup).not.toContain('&lt;details');
  });

  it('answers the paywall questions', () => {
    expect(markup).toContain("What's free, and what's premium?");
    expect(markup).toContain('How do I unlock premium?');
    expect(markup).toContain("Where's my license key?");
    expect(markup).toContain('How do updates work?');
    expect(markup).toContain('Can I get a refund?');
  });

  // The same as the README says, and as the app does it (shared/licensing/freeTier.js, main/engines.js).
  it('tells what is free from what is premium', () => {
    const [, answer] = /what's premium\?<\/summary><p class="faq-a">(.*?)<\/p>/.exec(markup);
    const [free, premium] = answer.split('Premium adds');
    for (const text of ['which bosses you\'re ready for', 'skilling', 'what you paid', 'Giant Mole, General Graardor, Dagannoth Rex, Sarachnis and Zulrah']) expect(free).toContain(text);
    for (const text of ['every other boss', 'Upgrades', 'GE Trading', 'live-gear glow', 'five more themes', '30 days', 'price charts', 'alerts']) expect(premium).toContain(text);
  });

  it('says how GearScape knows what was paid and what is used, and what it cannot see', () => {
    expect(markup).toContain('How does GearScape know what I paid?');
    expect(markup).toContain('while GearScape is closed isn\'t seen');
    expect(markup).toContain('take it for the first one');
    expect(markup).toContain('How does it know which gear I use?');
    expect(markup).toContain('nothing is seen on mobile');
    // How to turn it off, by the words of the page, and what is noted all the same.
    expect(markup).toContain('"Note which days I use my gear"');
    expect(markup).toContain('Grand Exchange offers are noted either way');
  });

  it('says what Bank reads from the plugin, and where the files are', () => {
    for (const text of ['Account Data Exporter', 'worn gear', 'storage', 'Grand Exchange offers', 'in a fight', 'total experience', 'world', 'saved setups']) expect(markup).toContain(text);
    expect(markup).toContain('%APPDATA%\\GearScape');
    expect(markup).toContain('<strong>portfolio</strong>');
    expect(markup).toContain('<strong>gear-use</strong>');
  });

  it('carries the Jagex disclaimer verbatim', () => {
    expect(markup).toContain('This content is not endorsed by or affiliated with Jagex.');
  });

  it('never leaks the owner override', () => {
    expect(markup.toLowerCase()).not.toContain('passphrase');
    expect(markup).not.toContain('91b0a0e7');
  });
});

describe('the Help view header and FAQ', () => {
  const markup = toString(help.render(null, { now: 0 }));

  it('opens with a section header and keeps all thirteen FAQ items', () => {
    expect(markup).toContain('<div class="section-header"><div class="section-title">Help</div><div class="section-desc">');
    expect(markup.match(/<details class="faq-item"/g)).toHaveLength(13);
  });
});
