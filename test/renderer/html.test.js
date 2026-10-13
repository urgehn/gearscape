import { describe, expect, it } from 'vitest';
import { escapeHtml, html, raw, toString } from '../../src/renderer/html.js';

const HOSTILE = '<img src=x onerror="alert(1)">';

describe('escapeHtml', () => {
  it('escapes the five characters that can change markup', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });

  it('escapes an ampersand once, also when it already starts an entity', () => {
    expect(escapeHtml('Bandos &amp; Armadyl')).toBe('Bandos &amp;amp; Armadyl');
  });

  it('turns anything into a string first', () => {
    expect(escapeHtml(42)).toBe('42');
    expect(escapeHtml(null)).toBe('null');
    expect(escapeHtml({ toString: () => '<b>' })).toBe('&lt;b&gt;');
  });
});

describe('html', () => {
  it('keeps the template text and escapes an interpolated string', () => {
    expect(toString(html`<p class="name">${HOSTILE}</p>`)).toBe(
      '<p class="name">&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>',
    );
  });

  it('keeps a value inside the attribute it was written into', () => {
    const title = '" onmouseover="alert(1)';
    const single = "' onmouseover='alert(1)";

    expect(toString(html`<a title="${title}">x</a>`)).toBe('<a title="&quot; onmouseover=&quot;alert(1)">x</a>');
    expect(toString(html`<a title='${single}'>x</a>`)).toBe("<a title='&#39; onmouseover=&#39;alert(1)'>x</a>");
  });

  it('renders numbers, zero included', () => {
    expect(toString(html`<b>${0}</b><i>${1234.5}</i>`)).toBe('<b>0</b><i>1234.5</i>');
  });

  it('renders null, undefined and false as nothing', () => {
    expect(toString(html`a${null}b${undefined}c${false}d`)).toBe('abcd');
  });

  it('renders true and other values as their text', () => {
    expect(toString(html`${true} ${12n} ${{ toString: () => '<b>' }}`)).toBe('true 12 &lt;b&gt;');
  });

  it('inserts the result of another html call as it is', () => {
    const inner = html`<b>${'R&D'}</b>`;

    expect(toString(html`<p>${inner}</p>`)).toBe('<p><b>R&amp;D</b></p>');
  });

  it('does not escape a nested result a second time', () => {
    const once = html`<i>${'<'}</i>`;
    const twice = html`<p>${html`<span>${once}</span>`}</p>`;

    expect(toString(twice)).toBe('<p><span><i>&lt;</i></span></p>');
  });

  it('joins an array without separators and treats every element by the same rules', () => {
    const items = ['<a>', html`<li>safe</li>`, null, false, 0, ['nested', html`<hr>`, ['&']]];

    expect(toString(html`<ul>${items}</ul>`)).toBe('<ul>&lt;a&gt;<li>safe</li>0nested<hr>&amp;</ul>');
  });

  it('renders a list built with map', () => {
    const names = ['Zulrah', 'K&Q'];

    expect(toString(html`<ul>${names.map((name) => html`<li>${name}</li>`)}</ul>`)).toBe(
      '<ul><li>Zulrah</li><li>K&amp;Q</li></ul>',
    );
  });

  it('does not trust a plain object that looks like markup', () => {
    const fake = { __html: HOSTILE, html: HOSTILE, toString: () => HOSTILE };

    expect(toString(html`<p>${fake}</p>`)).toBe('<p>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>');
    expect(toString(html`<p>${{ __html: HOSTILE }}</p>`)).toBe('<p>[object Object]</p>');
  });

  it('does not trust an object that borrows the prototype of a real result', () => {
    const forged = Object.create(Object.getPrototypeOf(html`<b>real</b>`));
    forged.toString = () => HOSTILE;

    expect(toString(html`<p>${forged}</p>`)).not.toContain('<img');
  });

  it('gives a result that does not turn into markup by accident', () => {
    const safe = html`<b>bold</b>`;

    // Glued into a plain string the markup must not leak: only toString() hands it out.
    expect(`${safe}`).not.toContain('<b>');
    expect(JSON.stringify(safe)).toBe('{}');
    expect(Object.keys(safe)).toEqual([]);
  });

  it('refuses to be called as a plain function', () => {
    expect(() => html(HOSTILE)).toThrow(TypeError);
    expect(() => html([HOSTILE])).toThrow('template tag');
  });
});

describe('raw', () => {
  it('marks a trusted constant as markup', () => {
    expect(toString(raw('<br>'))).toBe('<br>');
    expect(toString(html`a${raw('&nbsp;')}b`)).toBe('a&nbsp;b');
  });
});

describe('toString', () => {
  it('returns the markup of a result', () => {
    expect(toString(html`<p>${'x'}</p>`)).toBe('<p>x</p>');
  });

  it('escapes anything that is not a result, so a view cannot return markup as a plain string', () => {
    expect(toString(HOSTILE)).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(toString(null)).toBe('');
    expect(toString(['<', html`<b>`])).toBe('&lt;<b>');
  });
});
