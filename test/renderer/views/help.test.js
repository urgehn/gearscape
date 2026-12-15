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

  it('opens with a section header and keeps all ten FAQ items', () => {
    expect(markup).toContain('<div class="section-header"><div class="section-title">Help</div><div class="section-desc">');
    expect(markup.match(/<details class="faq-item"/g)).toHaveLength(10);
  });
});
