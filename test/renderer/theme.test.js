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
      '--surface-frame', '--surface-page', '--surface-raised', '--surface-card', '--surface-sunken', '--surface-icon', '--sheen', '--edge-light',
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

// A length of a stylesheet in pixels: its tokens put in, its calc() worked out.
function pixels(value) {
  const text = resolve(value, TOKENS).replace(/calc/g, '').replace(/px/g, '');
  if (!/^[-+*/(). \d]+$/.test(text)) throw new Error(`not a length in pixels: ${value}`);
  return Function(`"use strict"; return (${text});`)();
}

describe('what is read', () => {
  it('has three levels of grey text that are told apart, under the primary text', () => {
    const [muted, secondary, primary] = ['--text-muted', '--text-secondary', '--text-primary'].map(token);

    // Muted was moved up for its contrast; secondary has to stay a visible step above it.
    expect(contrast(secondary, muted)).toBeGreaterThanOrEqual(1.5);
    expect(contrast(primary, secondary)).toBeGreaterThanOrEqual(1.15);
  });

  it('is never smaller than 11 pixels', () => {
    const floor = parseFloat(TOKENS.get('--text-min'));
    expect(floor).toBe(11);

    // The size each selector ends up with, through the stylesheets in the order they load.
    const sizes = new Map();
    for (const sheet of ALL_SHEETS) {
      for (const rule of sheetRules(sheet)) {
        const size = valueIn(rule, 'font-size');
        if (rule.media !== null || rule.keyframes !== null || size === undefined) continue;
        for (const selector of rule.selectors) sizes.set(selector, { sheet, size: resolve(size, TOKENS) });
      }
    }
    expect(sizes.size).toBeGreaterThan(40);
    const small = [...sizes].filter(([, { size }]) => size.endsWith('px') && parseFloat(size) < floor).map(([selector, { sheet, size }]) => `${sheet}: ${selector} ${size}`);
    expect(small).toEqual([]);
    // The ones that were: the names under the skills, the mode of the account, what stands
    // in an inventory slot, the labels of sections, the tag of a sentence.
    for (const selector of ['.skill-name-sm', '.sp-mode', '.inv-amount', '.inv-noted', '.inv-text', '.stat-label', '.reason-tag', '.badge', '.nav-section-label']) {
      expect(sizes.get(selector).size, selector).toBe(`${floor}px`);
    }
  });
});

describe('the edges of controls', () => {
  // WCAG 1.4.11: what is needed to see that a control is there keeps 3 to 1 against what is
  // beside it. An empty check box or radio button is nothing but its edge.
  it('an empty check box or radio button shows on every surface', () => {
    expect(styleOf('input[type="checkbox"]', 'border')).toBe('1px solid var(--line-control)');
    expect(styleOf('input[type="radio"]', 'border')).toBe('1px solid var(--line-control)');
    for (const [ground, colour] of Object.entries(GROUNDS)) {
      expect(contrast(token('--line-control'), colour), ground).toBeGreaterThanOrEqual(3);
      expect(contrast(token('--line-control'), lit(colour)), `${ground}, lit`).toBeGreaterThanOrEqual(3);
    }
    // Checked, it is filled with the accent.
    expect(styleOf('input[type="checkbox"]:checked', 'background')).toBe('var(--accent)');
  });

  it('a field has the stronger of the two lines for its edge, and a lighter one under the pointer', () => {
    expect(styleOf('.input-full', 'border-color')).toBe('var(--line-strong)');
    expect(styleOf('.input-full:hover', 'border-color')).toBe('var(--line-control)');
    expect(styleOf('.input-full:focus', 'border-color')).toBe('var(--accent)');
    const edge = (name) => contrast(token(name), GROUNDS.page);
    expect(edge('--line-strong')).toBeGreaterThan(edge('--line'));
    expect(edge('--line-control')).toBeGreaterThan(edge('--line-strong'));
  });

  it('the ring of the keyboard focus stays inside a position of a switch that stands in a track', () => {
    expect(styleOf(':focus-visible', 'outline')).toBe('2px solid var(--accent-bright)');
    expect(styleOf(':focus-visible', 'outline-offset')).toBe('2px');
    // The setups a Slayer task offers are positions of one switch as well (look and motion §1, §6).
    for (const track of ['.setup-modes', '.setup-tabs', '.setup-display', '.setup-picks', '.boss-sort-track', '.slayer-choices', '.slayer-monsters']) {
      expect(styleOf(track, 'background'), track).toBe('var(--surface-sunken)');
      expect(styleOf(`${track} > .setup-seg`, 'border-color'), track).toBe('transparent');
      // Under the pointer a position is tinted inside the track and keeps its edge out of it; the
      // one in effect is raised out of it in the accent.
      expect(styleOf(`${track} > .setup-seg:hover`, 'border-color'), track).toBe('transparent');
      expect(styleOf(`${track} > .setup-seg[aria-pressed="true"]`, 'border-color'), track).toBe('var(--accent-line)');
      // Outside it would need 4 pixels around the position; the track leaves 3, and 2 between two.
      expect(styleOf(`${track} > .setup-seg:focus-visible`, 'outline-offset'), track).toBe('-2px');
      expect(pixels(styleOf(track, 'padding')), track).toBeLessThan(4);
    }
  });

  it('nothing glows but the accent on a control: no light behind a picture', () => {
    for (const sheet of ALL_SHEETS) expect(readSheet(sheet).replace(/\/\*[\s\S]*?\*\//g, ''), sheet).not.toMatch(/(?<![\w-])filter\s*:/);
    // The glow tokens are used by the primary button and by the positions of a switch.
    const glowing = sheetRules('theme.css').filter((rule) => rule.declarations.some(([, value]) => /var\(--accent-glow(?:-strong)?\)/.test(value))).flatMap((rule) => rule.selectors);
    expect(glowing.toSorted()).toEqual(['.btn-primary', '.btn-primary:hover', '.setup-seg::after']);
  });
});

describe('the boss list', () => {
  it('gives a collapsed row the head of a row in full: same inset, the name in the same letters', () => {
    const inset = styleOf('.boss-row-full', 'padding').split(' ').at(-1);

    expect(inset).toBe('14px');
    expect(styleOf('.boss-row', 'padding-left')).toBe(inset);
    expect(styleOf('.boss-row', 'padding-right')).toBe(inset);
    expect(styleOf('.boss-name', 'color')).toBe('var(--text-white)');
    expect(styleOf('.boss-name', 'font-family')).toBe('var(--font-display)');
    const [short, full] = [styleOf('.boss-name', 'font-size'), styleOf('.boss-row-full .boss-name', 'font-size')].map(parseFloat);
    expect(full - short).toBeGreaterThanOrEqual(0);
    expect(full - short).toBeLessThanOrEqual(1);
    // The name is what a row is found by: what stops the account is not set bolder than it.
    expect(styleOf('.boss-row:not(.boss-row-full) .reason-block', 'font-weight')).toBe('400');
    expect(Number(styleOf('.boss-name', 'font-weight'))).toBeGreaterThan(400);
  });

  it('keeps the bar above it in sight, against the top of the content area', () => {
    expect(styleOf('.boss-bar', 'position')).toBe('sticky');
    // What sticks is held inside the room above the content; the bar goes that far beyond it.
    expect(styleOf('#content', 'padding')).toBe('var(--gutter-top) var(--gutter-right) 36px var(--gutter-left)');
    expect(styleOf('.boss-bar', 'top')).toBe('calc(-1 * var(--gutter-top))');
    // It is opaque from edge to edge of the area, over the rows.
    expect(styleOf('.boss-bar::before', 'background')).toBe('var(--surface-page)');
    expect(styleOf('.boss-bar::before', 'left')).toBe('calc(-1 * var(--gutter-left))');
    expect(styleOf('.boss-bar::before', 'right')).toBe('calc(-1 * var(--gutter-right))');
    expect(Number(styleOf('.boss-bar', 'z-index'))).toBeGreaterThan(1);
  });

  it('gives every control of the bar one height, on two lines that do not wrap', () => {
    for (const selector of ['.boss-search .input-full', '.boss-filter .input-full', '.boss-sort > .boss-sort-track', '.boss-count']) {
      expect(styleOf(selector, 'height'), selector).toBe('var(--control-h)');
    }
    expect(styleOf('.boss-bar .boss-filters', 'min-height')).toBe('var(--control-h)');
    expect(styleOf('.boss-bar', 'flex-direction')).toBe('column');
    expect(styleOf('.boss-bar .boss-filters', 'flex-wrap')).toBe('nowrap');
    expect(styleOf('.boss-sort > .boss-sort-track', 'flex-wrap')).toBe('nowrap');
    expect(sheetRules('boss-tools.css').filter((rule) => rule.selectors.includes('.boss-tools')).map((rule) => valueIn(rule, 'flex-wrap'))).toEqual([undefined]);
  });

  // The count is written with the list (a search replaces both at once) and shown in the bar.
  // It is put there by lengths, so the lengths are held against each other here: the gaps of
  // the column and of the list are those of blocks.css and bosses.css.
  it('shows the count of the rows at the end of the second line of the bar, at rest and scrolled', () => {
    const column = pixels(styleOf('.stack', 'gap'));
    const list = pixels(styleOf('.boss-list', 'gap'));
    const [control, pad, gap, below] = ['--control-h', '--bar-pad', '--bar-gap', '--bar-below'].map((name) => pixels(`var(${name})`));

    // From the lower edge of the bar to the first row.
    expect(column + pixels(styleOf('.boss-bar', 'margin-bottom'))).toBe(below);
    expect(pixels(styleOf('.boss-bar', 'padding').split(' ')[0])).toBe(pad);
    expect(pixels(styleOf('.boss-bar', 'gap'))).toBe(gap);
    // The count stands on the second line of the bar: a control's height above the bar's lower room.
    expect(pixels(styleOf('.boss-count', 'margin-top'))).toBe(-(below + pad + control));
    // And it takes no room in the list: the first row starts where the list does.
    expect(pixels(styleOf('.boss-count', 'margin-top')) + control + pixels(styleOf('.boss-count', 'margin-bottom')) + list).toBe(0);
    // Scrolled, the bar lies against the top and the count stays on its second line.
    expect(styleOf('.boss-count', 'position')).toBe('sticky');
    expect(pixels(styleOf('.boss-count', 'top')) - pixels(styleOf('.boss-bar', 'top'))).toBe(pad + control + gap);
    expect(Number(styleOf('.boss-count', 'z-index'))).toBeGreaterThan(Number(styleOf('.boss-bar', 'z-index')));
    // The filters leave it the end of their line.
    expect(pixels(styleOf('.boss-bar .boss-filters', 'padding-right'))).toBeGreaterThanOrEqual(80);
    // A list that is written anew under the bar starts below it, and so does a button the keyboard brings into view.
    const bar = pad * 2 + control * 2 + gap;
    expect(pixels(styleOf('.boss-list', 'scroll-margin-top'))).toBe(bar + below);
    expect(pixels(styleOf('.boss-list .btn', 'scroll-margin-top'))).toBeGreaterThanOrEqual(bar);
  });

  it('puts the lists of a boss that hold nothing on one line, side by side', () => {
    const empty = '.boss-readiness > .boss-group:has(> .boss-group-empty)';

    expect(styleOf('.boss-readiness', 'flex-wrap')).toBe('wrap');
    expect(styleOf('.boss-readiness > *', 'flex')).toBe('1 1 100%');
    expect(styleOf(empty, 'flex')).toBe('0 0 auto');
    expect(styleOf(empty, 'flex-direction')).toBe('row');
    // A line parts only a list that holds something from what stands above it.
    expect(styleOf('.boss-group:not(:has(> .boss-group-empty))', 'border-top')).toBe('1px solid var(--line-faint)');
    expect(sheetRules('theme.css').flatMap((rule) => rule.selectors)).not.toContain('.boss-group + .boss-group');
  });
});

// The two views of the Slayer stage, joined to the look after the merge with the setup as the
// wiki draws it (look and motion §7, 'The new views').
describe('the Slayer view and the Dashboard', () => {
  it('draw the lines of what a task asks for, and the default list, as raised rows', () => {
    for (const row of ['.req-line', '.checklist-line']) {
      expect(styleOf(row, 'background'), row).toBe('var(--sheen), var(--surface-raised)');
      expect(styleOf(row, 'border-color'), row).toBe('var(--line)');
      expect(styleOf(row, 'box-shadow'), row).toBe('var(--edge-light)');
    }
    // Each as wide as what it holds, as an item of a wiki example, and never wider than the panel.
    for (const list of ['.req-lines', '.checklist']) expect(styleOf(list, 'align-items'), list).toBe('flex-start');
    for (const row of ['.req-line', '.checklist-line']) expect(styleOf(row, 'max-width'), row).toBe('100%');
    // The heading of the lines that count against some monsters only is a label of a section.
    expect(styleOf('.setup-sub', 'text-transform')).toBe('uppercase');
    expect(styleOf('.setup-sub', 'color')).toBe('var(--text-muted)');
  });

  it('give a ready boss the tile of the boss list, its tier right after its name and its sentence under the name', () => {
    const [tile, name, tags, actions] = styleOf('.ready-bosses .boss-head', 'grid-template-columns').split(/ (?![^(]*\))/);
    expect(tile).toBe(styleOf('.boss-portrait-row', 'width'));
    expect([name, tags, actions]).toEqual(['minmax(0, max-content)', 'minmax(0, 1fr)', 'auto']);
    expect(pixels(styleOf('.ready-bosses .boss-head + .reason', 'margin-left'))).toBe(pixels(tile) + pixels(styleOf('.ready-bosses .boss-head', 'column-gap')));
  });

  // The tier in words is read, not clicked: in the accent it read as a link.
  it('write the tier of a task quietly, in the muted text of the theme', () => {
    expect(styleOf('.task-tier', 'color')).toBe('var(--text-muted)');
  });

  it("put RuneLite's icon of a boss on a ground a step lighter than every surface, and the initials on the dark tile", () => {
    const black = { r: 0, g: 0, b: 0 };
    const icon = contrast(token('--surface-icon'), black);
    for (const name of ['--surface-sunken', '--surface-page', '--surface-raised', '--surface-card']) expect(icon, name).toBeGreaterThan(contrast(token(name), black));
    // In a row the icon is the first picture of the tile; in the head it stands behind the wiki's
    // render and shows where that was not delivered.
    expect(styleOf('.boss-portrait:has(> .boss-icon:first-child:not(.is-missing))', 'background')).toBe('var(--surface-icon)');
    expect(styleOf('.boss-portrait:has(> img.is-missing:first-child + .boss-icon:not(.is-missing))', 'background')).toBe('var(--surface-icon)');
    // The tile of the initials and of the wiki's renders stays dark, where the muted initials read.
    expect(styleOf('.boss-portrait', 'background')).toBe('var(--surface-sunken)');
    expect(styleOf('.boss-initials', 'color')).toBe('var(--text-muted)');
    expect(contrast(token('--text-muted'), GROUNDS.sunken)).toBeGreaterThanOrEqual(AA);
  });
});
