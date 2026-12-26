import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import help from '../../../src/renderer/views/help.js';

// The README as running text: without the ends of its lines and its marks for bold text and names.
const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ').replace(/[*`]/g, '');
// The answer to a question, as it is read.
const answerTo = (markup, question) => {
  const [, answer] = markup.split(`<summary class="faq-q">${question}</summary><p class="faq-a">`);
  return answer.slice(0, answer.indexOf('</p>')).replace(/<\/?strong>/g, '');
};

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
    const paid = answerTo(markup, 'How does GearScape know what I paid?');
    expect(paid).toContain('while GearScape is closed isn\'t seen');
    // The same order again (shared/portfolio/book.js): the slots look empty for a moment after a login.
    expect(paid).toContain('within a few minutes or after a restart');
    expect(paid).toContain('taken for the first one');
    expect(paid).toContain('Add what\'s missing yourself');
    expect(markup).toContain('How does it know which gear I use?');
    expect(markup).toContain('nothing is seen on mobile');
    // How to turn it off, by the words of the page, and what is noted all the same.
    expect(markup).toContain('"Note which days I use my gear"');
    expect(markup).toContain('Grand Exchange offers are noted either way');
  });

  it('says what Bank reads from the plugin, and where the files are', () => {
    const read = answerTo(markup, 'What does Bank read from RuneLite?');
    for (const text of ['Account Data Exporter', 'worn gear', 'storage', 'Grand Exchange offers', 'in a fight', 'experience', 'world', 'saved setups', 'hiscores', 'League']) expect(read).toContain(text);
    expect(markup).toContain('%APPDATA%\\GearScape');
    for (const folder of ['portfolio', 'gear-use', 'trades']) expect(markup).toContain(`<strong>${folder}</strong>`);
  });

  // The file of the days also holds what tells another save from the account's own (shared/portfolio/save.js), which is noted
  // whether or not the days are.
  it('says all that is kept, what the switch leaves on, and how to delete it', () => {
    const kept = answerTo(markup, 'What does GearScape keep about my gear, and can I delete it?');
    for (const text of ['only the days, never times or places', 'total experience', 'the day it was last seen', 'League', 'even with the days turned off']) expect(kept).toContain(text);
    for (const text of ['close GearScape', '.bak', 'Removing an account in GearScape leaves these files']) expect(kept).toContain(text);
  });

  it('says in the README what it says here of the files, and which hosts are asked for what', () => {
    for (const text of ['portfolio', 'gear-use', 'trades', '%APPDATA%\\GearScape', 'only the days, never times or places', 'total experience', 'the day it was last seen', 'even with the days turned off', 'close GearScape', '.bak', 'Removing an account in GearScape leaves these files']) expect(readme).toContain(text);
    for (const text of ['Grand Exchange prices', 'earlier prices', 'the hiscores, to look up your levels by your name', 'GitHub, to check for a newer release', 'Gumroad, to check a license key']) expect(readme).toContain(text);
    // Nobody's own folder.
    for (const text of [readme, markup]) expect(text).not.toMatch(/[A-Z]:\\Users/i);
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

  it('opens with a section header and keeps all fourteen FAQ items', () => {
    expect(markup).toContain('<div class="section-header"><div class="section-title">Help</div><div class="section-desc">');
    expect(markup.match(/<details class="faq-item"/g)).toHaveLength(14);
  });
});
