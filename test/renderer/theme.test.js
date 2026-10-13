// The look of the app as far as it can be held without a browser: that the tokens are there
// and in order, that text keeps its contrast on every surface it stands on, and that the
// stylesheets load nothing the Content Security Policy would refuse.
import { describe, expect, it } from 'vitest';
import { ALL_SHEETS, contrast, milliseconds, over, parseColor, readSheet, resolve, sheetRules, tokens, valueIn } from './styles.js';

const TOKENS = tokens();
const colourOf = (value) => {
  const colour = parseColor(resolve(value, TOKENS));
  if (colour === null) throw new Error(`not a colour: ${value}`);
  return colour;
};
const token = (name) => colourOf(`var(${name})`);

// The value a property ends up with for a selector: its last declaration in a rule that
// names exactly that selector, through the stylesheets in the order the page loads them.
function styleOf(selector, property) {
  let found;
  for (const sheet of ALL_SHEETS) {
    for (const rule of sheetRules(sheet)) {
      if (rule.media === null && rule.keyframes === null && rule.selectors.includes(selector) && valueIn(rule, property) !== undefined) found = valueIn(rule, property);
    }
  }
  if (found === undefined) throw new Error(`${selector} has no ${property}`);
  return found;
}

// The five grounds text stands on, darkest first, and the lightest spot of a raised one: its
// upper edge, where the light from above (the first stop of --sheen) lies on it.
const GROUNDS = {
  frame: token('--bg-darkest'),
  page: token('--bg-dark'),
  sunken: token('--bg-input'),
  raised: token('--bg-mid'),
  card: token('--bg-card'),
};
const SHEEN = colourOf(TOKENS.get('--sheen').match(/rgba\([^)]*\)/)[0]);
const lit = (ground) => over(SHEEN, ground);
const AA = 4.5;

describe('the tokens of theme.css', () => {
  it('name the surfaces, the lines, the accent, the states, the radii, the shadows and the motion', () => {
    for (const name of [
      '--surface-frame', '--surface-page', '--surface-raised', '--surface-card', '--surface-sunken', '--sheen', '--edge-light',
      '--line', '--line-strong', '--line-faint', '--hairline', '--hairline-gold',
      '--accent', '--accent-bright', '--accent-soft', '--accent-line', '--accent-glow', '--accent-glow-strong',
      '--state-ready', '--state-caution', '--state-locked', '--state-unknown',
      '--radius-lg', '--radius', '--radius-sm', '--radius-xs', '--radius-pill',
      '--shadow-rest', '--shadow-lift',
      '--dur-1', '--dur-2', '--dur-3', '--dur-4', '--ease-out', '--ease-in-out', '--ease-press',
      '--font-ui', '--font-display',
    ]) {
      expect(TOKENS.has(name), name).toBe(true);
      // Every token comes down to a value: none points at a token that is not there.
      expect(resolve(TOKENS.get(name), TOKENS), name).not.toContain('var(');
    }
  });

  it('are defined once each in theme.css, in one block', () => {
    const blocks = sheetRules('theme.css').filter((rule) => rule.selectors.includes(':root'));
    const names = blocks.flatMap((rule) => rule.declarations.map(([property]) => property));

    expect(blocks).toHaveLength(1);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
    // Nowhere else does a stylesheet of the look or the motion set a token.
    for (const sheet of ['theme.css', 'motion.css']) {
      const elsewhere = sheetRules(sheet).filter((rule) => !rule.selectors.includes(':root')).flatMap((rule) => rule.declarations.filter(([property]) => property.startsWith('--')));
      expect(elsewhere, sheet).toEqual([]);
    }
  });

  it('are all in use', () => {
    const sheets = ALL_SHEETS.map(readSheet).join('\n');
    const own = sheetRules('theme.css').find((rule) => rule.selectors.includes(':root')).declarations.map(([property]) => property);

    expect(own.length).toBeGreaterThan(30);
    expect(own.filter((name) => !sheets.includes(`var(${name})`))).toEqual([]);
  });

  it('keep the surfaces in order, each lighter than the one below it', () => {
    const order = ['--surface-frame', '--surface-page', '--surface-raised', '--surface-card'].map((name) => contrast(token(name), { r: 0, g: 0, b: 0 }));

    expect(order).toEqual(order.toSorted((a, b) => a - b));
    expect(contrast(token('--surface-sunken'), { r: 0, g: 0, b: 0 })).toBeLessThan(order[2]);
  });

  it('make the radii smaller as elements get smaller', () => {
    const radii = ['--radius-lg', '--radius', '--radius-sm', '--radius-xs'].map((name) => parseFloat(TOKENS.get(name)));

    expect(radii).toEqual(radii.toSorted((a, b) => b - a));
    expect(new Set(radii).size).toBe(4);
  });

  it('keep the motion between 120 and 320 ms', () => {
    for (const name of ['--dur-1', '--dur-2', '--dur-3', '--dur-4']) {
      expect(milliseconds(TOKENS.get(name)), name).toBeGreaterThanOrEqual(120);
      expect(milliseconds(TOKENS.get(name)), name).toBeLessThanOrEqual(320);
    }
  });

  it('take the states from the colours they always had', () => {
    expect(TOKENS.get('--state-ready')).toBe('var(--green-light)');
    expect(TOKENS.get('--state-caution')).toBe('var(--orange-light)');
    expect(TOKENS.get('--state-unknown')).toBe('var(--text-secondary)');
    expect(TOKENS.get('--accent')).toBe('var(--gold)');
  });
});

describe('contrast', () => {
  // WCAG 2 AA for text of normal size. The reference: black on white is 21, and the grey
  // #767676 on white is the well-known 4.54.
  it('is measured as WCAG 2 does', () => {
    expect(contrast(parseColor('#000'), parseColor('#ffffff'))).toBeCloseTo(21, 5);
    expect(contrast(parseColor('#767676'), parseColor('#fff'))).toBeCloseTo(4.54, 2);
    expect(contrast(over(parseColor('rgba(0, 0, 0, 0.5)'), parseColor('#fff')), parseColor('#fff'))).toBeCloseTo(3.98, 1);
  });

  it.each(['--text-white', '--text-primary', '--text-secondary', '--text-muted'])('%s reads on every surface, also where the light from above lies on it', (name) => {
    for (const [ground, colour] of Object.entries(GROUNDS)) {
      expect(contrast(token(name), colour), `${name} on ${ground}`).toBeGreaterThanOrEqual(AA);
      expect(contrast(token(name), lit(colour)), `${name} on ${ground}, lit`).toBeGreaterThanOrEqual(AA);
    }
  });

  it.each(['--gold', '--gold-light', '--green-light', '--orange-light', '--blue-light', '--purple-light', '--state-locked', '--state-ready', '--state-caution', '--state-unknown'])(
    '%s reads as text on every surface',
    (name) => {
      for (const [ground, colour] of Object.entries(GROUNDS)) expect(contrast(token(name), lit(colour)), `${name} on ${ground}`).toBeGreaterThanOrEqual(AA);
    },
  );

  it('the muted text is the dimmest that still reads, and the steps above it stay apart', () => {
    const [muted, secondary, primary, white] = ['--text-muted', '--text-secondary', '--text-primary', '--text-white'].map((name) => contrast(token(name), GROUNDS.card));

    expect(muted).toBeLessThan(secondary);
    expect(secondary).toBeLessThan(primary);
    expect(primary).toBeLessThan(white);
  });

  it.each(['badge-gold', 'badge-green', 'badge-blue', 'badge-red', 'badge-purple', 'badge-orange', 'badge-muted'])('a .%s reads on a card and on a row', (name) => {
    const text = colourOf(styleOf(`.${name}`, 'color'));
    const fill = styleOf(`.${name}`, 'background');
    for (const ground of [GROUNDS.card, lit(GROUNDS.card), GROUNDS.raised, lit(GROUNDS.raised)]) {
      const behind = fill === 'transparent' ? ground : over(colourOf(fill), ground);
      expect(contrast(text, behind), name).toBeGreaterThanOrEqual(AA);
    }
  });

  it('the state of a boss is told by a mark and a word, and its colour is one of the four states', () => {
    // The mark: a dot in the colour of the text in front of the word, a ring for "Not known".
    expect(styleOf('.boss-name + .badge::before', 'background')).toBe('currentColor');
    expect(styleOf('.boss-title + .badge::before', 'background')).toBe('currentColor');
    expect(styleOf('.boss-name + .badge-muted::before', 'background')).toBe('transparent');
    expect(styleOf('.boss-name + .badge-muted::before', 'box-shadow')).toContain('currentColor');
    expect(resolve(styleOf('.badge-red', 'color'), TOKENS)).toBe(TOKENS.get('--state-locked'));
    expect(resolve(styleOf('.badge-green', 'color'), TOKENS)).toBe(resolve('var(--state-ready)', TOKENS));
    expect(resolve(styleOf('.badge-orange', 'color'), TOKENS)).toBe(resolve('var(--state-caution)', TOKENS));
    expect(resolve(styleOf('.badge-muted', 'color'), TOKENS)).toBe(resolve('var(--state-unknown)', TOKENS));
  });

  it('text on a tinted ground reads: notes, blockers, the wiki row that was found, chips', () => {
    const cases = [
      ['a note', '--text-primary', 'rgba(200, 155, 60, 0.1)', GROUNDS.card],
      ['a blocker of a setup', '--state-locked', 'rgba(204, 51, 51, 0.12)', lit(GROUNDS.card)],
      ['the first wiki row that was found', '--text-secondary', 'rgba(74, 156, 90, 0.2)', lit(GROUNDS.raised)],
      ['a price in that row', '--gold', 'rgba(74, 156, 90, 0.2)', lit(GROUNDS.raised)],
      ['what was found in that row', '--green-light', 'rgba(74, 156, 90, 0.2)', lit(GROUNDS.raised)],
      ['a chip', '--text-secondary', styleOf('.chip', 'background'), lit(GROUNDS.card)],
      ['the active entry of the navigation', '--accent-bright', TOKENS.get('--accent-soft'), GROUNDS.frame],
      ['a row of a table under the pointer', '--text-primary', 'rgba(138, 154, 184, 0.06)', lit(GROUNDS.card)],
    ];

    for (const [what, text, tint, ground] of cases) {
      expect(contrast(token(text), over(colourOf(tint), ground)), what).toBeGreaterThanOrEqual(AA);
    }
    // The tints named above are the ones the stylesheets use.
    expect(styleOf('.note-box', 'background')).toContain('rgba(200, 155, 60, 0.1)');
    expect(styleOf('.setup-blockers', 'background')).toContain('rgba(204, 51, 51, 0.12)');
    expect(styleOf('.rec-row-first', 'background')).toContain('rgba(74, 156, 90, 0.2)');
    expect(styleOf('.data-table tbody tr:hover td', 'background')).toBe('rgba(138, 154, 184, 0.06)');
    // The tag that says where a sentence comes from is muted text: it stands on no tint.
    expect(resolve(styleOf('.reason-tag', 'color'), TOKENS)).toBe(TOKENS.get('--text-muted'));
    expect(styleOf('.reason-tag', 'background')).toBe('transparent');
  });

  it('a button reads at rest, under the pointer and in the accent', () => {
    const stops = (selector) => [...styleOf(selector, 'background').matchAll(/#[0-9a-f]{3,6}|var\(--[\w-]+\)/g)].map((match) => colourOf(match[0]));

    for (const stop of stops('.btn')) expect(contrast(token('--text-primary'), stop), 'a button').toBeGreaterThanOrEqual(AA);
    for (const stop of stops('.btn:hover')) expect(contrast(colourOf(styleOf('.btn:hover', 'color')), stop), 'a button under the pointer').toBeGreaterThanOrEqual(AA);
    for (const stop of stops('.btn-primary')) expect(contrast(colourOf(styleOf('.btn-primary', 'color')), stop), 'the primary button').toBeGreaterThanOrEqual(AA);
    for (const stop of stops('.btn-primary:hover')) expect(contrast(colourOf(styleOf('.btn-primary:hover', 'color')), stop), 'the primary button under the pointer').toBeGreaterThanOrEqual(AA);
    expect(stops('.btn')).toHaveLength(2);
    expect(stops('.btn-primary')).toHaveLength(2);
  });

  it('the position of a switch that is in effect reads in the accent on its own ground', () => {
    const pressed = styleOf('.setup-seg[aria-pressed="true"]', 'background');
    const tints = [...pressed.matchAll(/rgba\([^)]*\)/g)].map((match) => colourOf(match[0]));

    expect(tints).toHaveLength(2);
    for (const tint of tints) {
      for (const ground of [GROUNDS.sunken, lit(GROUNDS.raised), lit(GROUNDS.card)]) {
        expect(contrast(colourOf(styleOf('.setup-seg[aria-pressed="true"]', 'color')), over(tint, ground))).toBeGreaterThanOrEqual(AA);
      }
    }
    // The positions that are not in effect read too, in the track they stand in.
    expect(contrast(token('--text-secondary'), GROUNDS.sunken)).toBeGreaterThanOrEqual(AA);
  });

  it('nothing is blurred behind text', () => {
    for (const sheet of ALL_SHEETS) {
      expect(readSheet(sheet), sheet).not.toMatch(/backdrop-filter|filter:\s*blur|text-shadow/);
    }
  });
});

describe('what the stylesheets load', () => {
  it('fonts of the system only', () => {
    for (const sheet of ALL_SHEETS) expect(readSheet(sheet), sheet).not.toMatch(/@font-face|@import/);
    for (const name of ['--font-ui', '--font-display']) {
      const families = TOKENS.get(name).split(',').map((family) => family.trim().replace(/^'|'$/g, ''));
      expect(families.slice(0, 3).every((family) => family.startsWith('Segoe UI')), name).toBe(true);
      expect(families).toContain('system-ui');
      expect(families.at(-1)).toBe('sans-serif');
    }
    expect(styleOf('html', 'font-family')).toBe('var(--font-ui)');
  });

  it('pictures drawn inside the stylesheet only', () => {
    const urls = ALL_SHEETS.flatMap((sheet) => [...readSheet(sheet).matchAll(/url\(\s*(["']?)([^)]*?)\1\s*\)/g)].map((match) => match[2]));

    expect(urls.length).toBeGreaterThan(0);
    // The Content Security Policy lets a stylesheet show a data: picture and nothing remote.
    for (const url of urls) expect(url.startsWith('data:image/svg+xml,'), url.slice(0, 40)).toBe(true);
  });
});
