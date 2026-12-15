// The look of the app as far as it can be held without a browser: that the tokens are there
// and in order, that text keeps its contrast on every surface it stands on, and that the
// stylesheets load nothing the Content Security Policy would refuse.
import { describe, expect, it } from 'vitest';
import { THEMES } from '../../src/shared/themes.js';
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
  it('frames the gear block of a setup only, never the Bank gear-layout', () => {
    // All CSS ships as one bundle and the Bank has its own .gear-layout: the frame must be setup-scoped.
    expect(styleOf('.setup-panel .gear-layout', 'padding')).toBe('14px 16px');
    expect(styleOf('.setup-panel .gear-layout', 'border')).toBe('1px solid var(--line)');
    expect(() => styleOf('.gear-layout', 'padding')).toThrow();
    expect(() => styleOf('.gear-layout', 'border')).toThrow();
    expect(() => styleOf('.gear-layout', 'background')).toThrow();
    expect(() => styleOf('.bank-slot > .gear-layout', 'padding')).toThrow();
    expect(() => styleOf('.bank-slot > .gear-layout', 'border')).toThrow();
  });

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
    // In a row the state follows the button of the name, on the page of a boss the title.
    expect(styleOf('.boss-open + .badge::before', 'background')).toBe('currentColor');
    expect(styleOf('.boss-title + .badge::before', 'background')).toBe('currentColor');
    expect(styleOf('.boss-open + .badge-muted::before', 'background')).toBe('transparent');
    expect(styleOf('.boss-open + .badge-muted::before', 'box-shadow')).toContain('currentColor');
    expect(resolve(styleOf('.badge-red', 'color'), TOKENS)).toBe(TOKENS.get('--state-locked'));
    expect(resolve(styleOf('.badge-green', 'color'), TOKENS)).toBe(resolve('var(--state-ready)', TOKENS));
    expect(resolve(styleOf('.badge-orange', 'color'), TOKENS)).toBe(resolve('var(--state-caution)', TOKENS));
    expect(resolve(styleOf('.badge-muted', 'color'), TOKENS)).toBe(resolve('var(--state-unknown)', TOKENS));
  });

  it('text on a tinted ground reads: notes, blockers, the wiki row that was found, chips', () => {
    const cases = [
      ['a note', '--text-primary', 'rgba(var(--gold-rgb), 0.1)', GROUNDS.card],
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
    expect(styleOf('.note-box', 'background')).toContain('rgba(var(--gold-rgb), 0.1)');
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
    const tints = [...pressed.matchAll(/rgba\((?:[^()]|\([^()]*\))*\)/g)].map((match) => colourOf(match[0]));

    expect(tints).toHaveLength(2);
    for (const tint of tints) {
      for (const ground of [GROUNDS.sunken, lit(GROUNDS.raised), lit(GROUNDS.card)]) {
        expect(contrast(colourOf(styleOf('.setup-seg[aria-pressed="true"]', 'color')), over(tint, ground))).toBeGreaterThanOrEqual(AA);
      }
    }
    // The positions that are not in effect read too, in the track they stand in.
    expect(contrast(token('--text-secondary'), GROUNDS.sunken)).toBeGreaterThanOrEqual(AA);
  });

  it('theme: the quiet counts of the set tabs and the switches, and the mark of a switch, read on their grounds', () => {
    // The set alternative plan, 5.6 and L§14: "+2 setups" on the button of a table in the row, at
    // rest in its track and pressed; "+ 3 switches" after the label of a grid, on a card; the mark
    // "+" of a switch on the ground of the game's inventory, and in the key on its dark disc.
    expect(resolve(styleOf('.setup-pick-tabs', 'color'), TOKENS)).toBe(TOKENS.get('--text-secondary'));
    expect(resolve(styleOf('.inv-switch-count', 'color'), TOKENS)).toBe(TOKENS.get('--text-secondary'));
    const tints = [...styleOf('.setup-seg[aria-pressed="true"]', 'background').matchAll(/rgba\((?:[^()]|\([^()]*\))*\)/g)].map((match) => colourOf(match[0]));
    for (const ground of [GROUNDS.sunken, ...tints.map((tint) => over(tint, GROUNDS.sunken))]) {
      expect(contrast(token('--text-secondary'), ground), 'the count of the tabs').toBeGreaterThanOrEqual(AA);
    }
    for (const ground of [lit(GROUNDS.card), lit(GROUNDS.raised)]) expect(contrast(token('--text-secondary'), ground), 'the count of the switches').toBeGreaterThanOrEqual(AA);
    expect(resolve(styleOf('.inv-switch .inv-mark', 'color'), TOKENS)).toBe(TOKENS.get('--gold-light'));
    expect(resolve(styleOf('.doll-key.inv-switch', 'color'), TOKENS)).toBe(TOKENS.get('--gold-light'));
    expect(contrast(token('--gold-light'), token('--surface-item')), 'the mark on an item').toBeGreaterThanOrEqual(AA);
    expect(contrast(token('--gold-light'), token('--surface-frame')), 'the mark in the key').toBeGreaterThanOrEqual(AA);
    // Told from the substitute's mark by its colour too.
    expect(resolve(styleOf('.inv-switch .inv-mark', 'color'), TOKENS)).not.toBe(resolve(styleOf('.inv-substitute .inv-mark', 'color'), TOKENS));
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
    // The ones that were: the names under the skills, what stands
    // in an inventory slot, the labels of sections, the tag of a sentence.
    for (const selector of ['.skill-name-sm', '.inv-amount', '.inv-noted', '.inv-text', '.stat-label', '.reason-tag', '.badge', '.nav-group-label']) {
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
    for (const track of ['.setup-modes', '.setup-tabs', '.setup-display', '.setup-picks', '.boss-states', '.boss-sort-track', '.slayer-choices', '.slayer-monsters']) {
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

describe('the rail of a narrow window', () => {
  const rail = () => sheetRules('app.css').filter((rule) => rule.media !== null && rule.media.includes('max-width: 1199px'));
  // The value of a property for a selector inside the block of the rail, by its last rule that sets it.
  const ruleOf = (selector) => ({ declarations: rail().filter((rule) => rule.selectors.includes(selector)).flatMap((rule) => rule.declarations) });

  // An entry of the rail is its icon alone. Its words stay in the page for a screen reader and
  // show beside it, under the pointer and under the keyboard focus: a title attribute was all
  // there was, and the keyboard never shows one.
  it('shows the words of an entry beside it under the pointer and the keyboard focus', () => {
    expect(valueIn(ruleOf('.nav-text'), 'clip-path')).toBe('inset(50%)');
    const card = ruleOf('.nav-link:is(:hover, :focus-visible) > .nav-text');
    expect(valueIn(card, 'clip-path')).toBe('none');
    // Fixed, by the entry it belongs to: the sidebar hides what runs out of it.
    expect(valueIn(card, 'position')).toBe('fixed');
    expect(valueIn(card, 'position-anchor')).toBe('--nav-entry');
    expect(valueIn(ruleOf('.nav-link'), 'anchor-scope')).toBe('--nav-entry');
  });

  it('keeps the words of the account chip in the page, out of sight, so they name it', () => {
    const info = ruleOf('.sp-info');
    expect(valueIn(info, 'display')).toBeUndefined();
    expect(valueIn(info, 'clip-path')).toBe('inset(50%)');
  });
});

describe('the navigation', () => {
  // Eleven items today, twelve with Upgrades, and four more as headroom (the stage 3b part 1 plan,
  // D22): the bar of the active entry stands so many items down the list.
  it("theme: the bar's slide is written up to the sixteenth item", () => {
    expect(styleOf('.nav-links:has(> li:nth-child(2) > .active)::before', 'transform')).toBe('translateY(var(--nav-item-h))');
    for (let item = 3; item <= 16; item += 1) {
      expect(styleOf(`.nav-links:has(> li:nth-child(${item}) > .active)::before`, 'transform'), `item ${item}`).toBe(`translateY(calc(var(--nav-item-h) * ${item - 1}))`);
    }
    // Past the sixteenth an entry is marked by its wash alone.
    expect(styleOf('.nav-links:has(> li:nth-child(n + 17) > .active)::before', 'opacity')).toBe('0');
    expect(() => styleOf('.nav-links:has(> li:nth-child(17) > .active)::before', 'transform')).toThrow();
  });
});

describe('the boss list', () => {
  it('gives a tile that is not ready the inset and the name of one in full: the name in the same letters', () => {
    // The tile in full (ready, caution) stands on the card, the others on the raised surface.
    expect(styleOf('.boss-card', 'background')).toBe('var(--sheen), var(--surface-raised)');
    expect(styleOf('.boss-card-full', 'background')).toBe('var(--sheen), var(--surface-card)');
    expect(styleOf('.boss-card', 'border')).toBe('1px solid var(--line)');
    expect(styleOf('.boss-card', 'box-shadow')).toBe('var(--edge-light)');
    expect(styleOf('.boss-card-full', 'box-shadow')).toBe('var(--edge-light), var(--shadow-rest)');
    // The name is shared with the rows of the Dashboard.
    expect(styleOf('.boss-name', 'color')).toBe('var(--text-white)');
    expect(styleOf('.boss-name', 'font-family')).toBe('var(--font-display)');
    expect(Number(styleOf('.boss-name', 'font-weight'))).toBeGreaterThan(400);
    // The locked and the caution marks are of the tokens of their states.
    expect(styleOf('.bc-lock-overlay', 'color')).toBe('var(--state-locked)');
    expect(styleOf('.bc-caution-badge', 'color')).toBe('var(--state-caution)');
    expect(styleOf('.bc-caution-badge', 'border')).toBe('1px solid var(--state-caution)');
    // The state of a tile is a dot, and a ring where it is not known, as in a row.
    expect(styleOf('.bc-tags > .badge::before', 'background')).toBe('currentColor');
    expect(styleOf('.bc-tags > .badge-muted::before', 'background')).toBe('transparent');
    expect(styleOf('.bc-tags > .badge-muted::before', 'box-shadow')).toContain('currentColor');
    // What stops the account is said under the name, small, and no bolder than the name.
    expect(styleOf('.bc-why .reason', 'font-size')).toBe('12px');
    expect(styleOf('.boss-card:not(.boss-card-full) .reason-block', 'font-weight')).toBe('400');
    // The body of an open tile stands above the area of the name's button, so its links and text answer.
    expect(Number(styleOf('.boss-card .boss-more', 'z-index'))).toBeGreaterThan(Number(styleOf('.bc-open::after', 'z-index')));
    expect(styleOf('.boss-card .boss-more', 'position')).toBe('relative');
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

  it('gives every control of the bar one height, on one line that wraps only where the window is narrow', () => {
    for (const selector of ['.boss-search .input-full', '.boss-filter .input-full', '.boss-sort > .boss-sort-track', '.boss-bar > .boss-states', '.boss-filters-toggle']) {
      expect(styleOf(selector, 'height'), selector).toBe('var(--control-h)');
    }
    expect(styleOf('.boss-bar', 'flex-direction')).toBe('row');
    expect(styleOf('.boss-bar', 'flex-wrap')).toBe('wrap');
    // The positions of a track stay on one line; the search box takes the room the rest leaves.
    expect(styleOf('.boss-sort > .boss-sort-track', 'flex-wrap')).toBe('nowrap');
    expect(styleOf('.boss-bar > .boss-states', 'flex-wrap')).toBe('nowrap');
    expect(styleOf('.boss-search', 'flex')).toBe('1 1 220px');
    // The filters behind "Filters" open as a line of the bar of its own, in the page: a panel
    // over the list ran out of a narrow window and stayed open over the rows.
    expect(styleOf('.boss-filter-line', 'flex')).toBe('1 0 100%');
    expect(styleOf('.boss-filter-line', 'flex-wrap')).toBe('wrap');
    expect(ALL_SHEETS.map(readSheet).join('\n')).not.toMatch(/\.boss-filter-line\s*\{[^}]*position:\s*(absolute|fixed)/);
  });

  // The count is written with the list (a search replaces both at once), quietly at its head.
  it('starts the list below the bar, and a control the keyboard brings into view too', () => {
    const column = pixels(styleOf('.stack', 'gap'));
    const [control, pad, below] = ['--control-h', '--bar-pad', '--bar-below'].map((name) => pixels(`var(${name})`));

    // From the lower edge of the bar to the list.
    expect(column + pixels(styleOf('.boss-bar', 'margin-bottom'))).toBe(below);
    expect(pixels(styleOf('.boss-bar', 'padding').split(' ')[0])).toBe(pad);
    // The count is no part of the bar: it scrolls with the rows.
    expect(styleOf('.boss-count', 'color')).toBe('var(--text-secondary)');
    expect(ALL_SHEETS.map(readSheet).join('\n')).not.toMatch(/\.boss-count\s*\{[^}]*position:\s*sticky/);
    // A list that is written anew under the bar starts below it, and so does a control the keyboard brings into view.
    const bar = pad * 2 + control;
    expect(pixels(styleOf('.boss-list', 'scroll-margin-top'))).toBe(bar + below);
    // While the other filters are open the bar is a line of controls taller.
    const gap = pixels('var(--bar-gap)');
    expect(pixels(styleOf('.boss-bar:has(> .boss-filter-line) ~ .boss-list', 'scroll-margin-top'))).toBe(bar + gap + control + below);
    expect(pixels(styleOf('.boss-list .btn', 'scroll-margin-top'))).toBeGreaterThanOrEqual(bar);
    expect(pixels(styleOf('.boss-list .boss-open', 'scroll-margin-top'))).toBeGreaterThanOrEqual(bar);
    expect(pixels(styleOf('.boss-list .boss-card', 'scroll-margin-top'))).toBeGreaterThanOrEqual(bar);
  });

  it('stands the lists of a boss in columns, a fold of what speaks for it parted by a line', () => {
    expect(styleOf('.boss-readiness', 'display')).toBe('grid');
    expect(styleOf('.boss-readiness', 'grid-template-columns')).toContain('auto-fit');
    expect(styleOf('.boss-readiness > .boss-lines', 'grid-column')).toBe('1 / -1');
    expect(styleOf('.boss-readiness > .boss-positives', 'border-top')).toBe('1px solid var(--line-faint)');
  });

  it('draws the unlock banner and the mechanics lists from tokens, with solid bars', () => {
    expect(styleOf('.unlock-banner', 'background')).toBe('var(--surface-raised)');
    expect(styleOf('.unlock-banner', 'border-left')).toBe('4px solid var(--state-locked)');
    expect(styleOf('.unlock-banner.caution', 'border-left-color')).toBe('var(--state-caution)');
    expect(styleOf('.unlock-banner.ready', 'border-left-color')).toBe('var(--state-ready)');
    expect(styleOf('.ub-title', 'color')).toBe('var(--text-white)');
    expect(styleOf('.mechanic-item.mech-danger.high', 'border-left-color')).toBe('var(--state-locked)');
    expect(styleOf('.mechanic-item.mech-danger.medium', 'border-left-color')).toBe('var(--state-caution)');
    expect(styleOf('.mechanic-item', 'border-left')).toBe('3px solid var(--state-ready)');
    const css = readSheet('bosses.css');
    const block = css.slice(css.indexOf('/* === UNLOCK BANNER'), css.indexOf('/* === ONE BOSS'));
    expect(block).not.toMatch(/(?<![-\w])(filter|backdrop-filter|text-shadow)\s*:/);
  });

  it('draws the title card of a boss and its strip of recommended levels from tokens', () => {
    expect(styleOf('.boss-title-card .boss-portrait-head', 'width')).toBe('72px');
    expect(styleOf('.brs-item', 'border-radius')).toBe('var(--radius)');
    expect(styleOf('.brs-item', 'background')).toBe('var(--surface-raised)');
    expect(styleOf('.brs-item.met', 'color')).toBe('var(--state-ready)');
    expect(styleOf('.brs-item.unmet', 'color')).toBe('var(--state-caution)');
    expect(styleOf('.brs-has', 'color')).toBe('var(--text-secondary)');
    // A list that holds nothing is not drawn, so nothing styles one.
    expect(ALL_SHEETS.map(readSheet).join('\n')).not.toContain('boss-group-empty');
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

  // Getting there (look and motion §11): a place is a row among the raised surfaces, which
  // cannot be clicked; only its name, its controls and its buttons answer the pointer.
  it('theme: the place row is a raised surface', () => {
    expect(styleOf('.travel-place', 'background')).toBe('var(--sheen), var(--surface-raised)');
    expect(styleOf('.travel-place', 'border-color')).toBe('var(--line)');
    expect(styleOf('.travel-place', 'box-shadow')).toBe('var(--edge-light)');
    const raised = readSheet('theme.css').slice(readSheet('theme.css').indexOf('/* === RAISED SURFACES'));
    expect(raised.slice(0, raised.indexOf('{'))).toContain('.travel-place');
    // The status of a way is a dot and a word, a ring where it is not known or not checked.
    expect(styleOf('.travel-status::before', 'border-radius')).toBe('50%');
    expect(styleOf('.travel-status-unknown::before', 'box-shadow')).toBe('inset 0 0 0 1.5px currentColor');
    expect(styleOf('.travel-status-unchecked::before', 'box-shadow')).toBe('inset 0 0 0 1.5px currentColor');
    expect(styleOf('.travel-status-met', 'color')).toBe('var(--state-ready)');
    expect(styleOf('.travel-status-locked', 'color')).toBe('var(--state-locked)');
    // The suggested way's methods and their steps read as text, and the hint of the Dashboard is quiet.
    expect(styleOf('.travel-or', 'color')).toBe('var(--text-muted)');
    expect(styleOf('.task-strip-hint', 'font-weight')).toBe('400');
  });

  it('give a ready boss the tile and the name of the boss list as one button, its tier right after it and its sentence under the name', () => {
    const [open, tags] = styleOf('.ready-bosses .boss-head', 'grid-template-columns').split(/ (?![^(]*\))/);
    expect([open, tags]).toEqual(['minmax(0, max-content)', 'minmax(0, 1fr)']);
    // The button lays the tile and the name out as a row of the Dashboard does (the tiles of the Bosses list set their own).
    const [tile] = styleOf('.boss-open', 'grid-template-columns').split(' ');
    expect(tile).toBe(styleOf('.boss-portrait-row', 'width'));
    expect(pixels(styleOf('.ready-bosses .boss-head + .reason', 'margin-left'))).toBe(pixels(tile) + pixels(styleOf('.boss-open', 'column-gap')));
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

// The premium themes (styles/themes.css, shared/themes.js): each is a palette that overrides the
// base colours under a data-theme on the root. Every one is held to the AA contrast the default
// meets, so a theme can never be shipped that makes the app hard to read.
describe('the premium themes', () => {
  // The [data-theme='x'] blocks of themes.css → Map(id → Map(property → value)).
  const OVERRIDES = (() => {
    const byId = new Map();
    for (const rule of sheetRules('themes.css')) {
      for (const selector of rule.selectors) {
        const match = selector.match(/^:root\[data-theme=['"]?([\w-]+)['"]?\]$/);
        if (match === null) continue;
        const map = byId.get(match[1]) ?? new Map();
        for (const [property, value] of rule.declarations) if (property.startsWith('--')) map.set(property, value);
        byId.set(match[1], map);
      }
    }
    return byId;
  })();
  const PREMIUM = THEMES.map((theme) => theme.id).filter((id) => id !== 'default');

  // The tokens of a theme: the base tokens with its overrides on top.
  const tableFor = (id) => new Map([...TOKENS, ...OVERRIDES.get(id)]);
  const colourIn = (table, value) => {
    const colour = parseColor(resolve(value, table));
    if (colour === null) throw new Error(`not a colour: ${value}`);
    return colour;
  };
  const tokenIn = (table, name) => colourIn(table, `var(${name})`);

  it('are the themes shared/themes.js names, the default apart, each styled once', () => {
    expect([...OVERRIDES.keys()].sort()).toEqual([...PREMIUM].sort());
    expect(PREMIUM.length).toBeGreaterThan(0);
  });

  it.each(PREMIUM)('%s overrides only tokens the base palette defines', (id) => {
    for (const name of OVERRIDES.get(id).keys()) expect(TOKENS.has(name), name).toBe(true);
  });

  it.each(PREMIUM)('%s keeps text, the accent and the states readable to AA, and the greys and surfaces in order', (id) => {
    const table = tableFor(id);
    const grounds = {
      frame: tokenIn(table, '--bg-darkest'),
      page: tokenIn(table, '--bg-dark'),
      sunken: tokenIn(table, '--bg-input'),
      raised: tokenIn(table, '--bg-mid'),
      card: tokenIn(table, '--bg-card'),
    };
    const litIn = (ground) => over(colourIn(table, table.get('--sheen').match(/rgba\([^)]*\)/)[0]), ground);

    // The text reads on every surface, also where the light from above lies on it.
    for (const name of ['--text-white', '--text-primary', '--text-secondary', '--text-muted']) {
      for (const [ground, colour] of Object.entries(grounds)) {
        expect(contrast(tokenIn(table, name), colour), `${id}: ${name} on ${ground}`).toBeGreaterThanOrEqual(AA);
        expect(contrast(tokenIn(table, name), litIn(colour)), `${id}: ${name} on ${ground}, lit`).toBeGreaterThanOrEqual(AA);
      }
    }
    // The accent and the states read as text on every surface.
    for (const name of ['--gold', '--gold-light', '--green-light', '--orange-light', '--blue-light', '--purple-light', '--state-locked', '--state-ready', '--state-caution', '--state-unknown']) {
      for (const [ground, colour] of Object.entries(grounds)) expect(contrast(tokenIn(table, name), litIn(colour)), `${id}: ${name} on ${ground}`).toBeGreaterThanOrEqual(AA);
    }
    // The edge of an empty check box or radio button keeps 3 to 1.
    for (const [ground, colour] of Object.entries(grounds)) {
      expect(contrast(tokenIn(table, '--line-control'), colour), `${id}: edge on ${ground}`).toBeGreaterThanOrEqual(3);
      expect(contrast(tokenIn(table, '--line-control'), litIn(colour)), `${id}: edge on ${ground}, lit`).toBeGreaterThanOrEqual(3);
    }
    // The grey text reads as three levels on the card, under the primary text.
    const [muted, secondary, primary, white] = ['--text-muted', '--text-secondary', '--text-primary', '--text-white'].map((name) => contrast(tokenIn(table, name), grounds.card));
    expect(muted, `${id}: muted below secondary`).toBeLessThan(secondary);
    expect(secondary, `${id}: secondary below primary`).toBeLessThan(primary);
    expect(primary, `${id}: primary below white`).toBeLessThan(white);
    // The surfaces get lighter as they rise, and the sunken one is below the raised one.
    const order = ['--bg-darkest', '--bg-dark', '--bg-mid', '--bg-card'].map((name) => contrast(tokenIn(table, name), { r: 0, g: 0, b: 0 }));
    expect(order, `${id}: surfaces in order`).toEqual(order.toSorted((a, b) => a - b));
    expect(contrast(tokenIn(table, '--bg-input'), { r: 0, g: 0, b: 0 }), `${id}: sunken below raised`).toBeLessThan(order[2]);
    // The mark of a switch reads on the item ground and in the key.
    for (const ground of ['--surface-item', '--surface-frame']) {
      expect(contrast(tokenIn(table, '--gold-light'), tokenIn(table, ground)), `${id}: gold-light on ${ground}`).toBeGreaterThanOrEqual(AA);
    }
    // The gold badge reads: its text on its own tint over the card and over a raised row.
    const badgeTint = colourIn(table, 'rgba(var(--gold-rgb), 0.18)');
    for (const ground of [grounds.card, litIn(grounds.card), grounds.raised, litIn(grounds.raised)]) {
      expect(contrast(tokenIn(table, '--gold-light'), over(badgeTint, ground)), `${id}: badge-gold`).toBeGreaterThanOrEqual(AA);
    }
  });
});
