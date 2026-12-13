// The compact rows of the boss list (components/bossRow.js behind the Bosses view), what is
// behind the "more" control of a row, and the switch "Full list" of a setup. The search, the
// order and the filters of the list are read by bosses.test.js and bossSearch.test.js.
import { describe, expect, it, vi } from 'vitest';
import { BOSS_ICON_FILES, useBossIcons } from '../../../src/renderer/components/bossIcon.js';
import { compactRow } from '../../../src/renderer/components/bossRow.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import bosses from '../../../src/renderer/views/bosses.js';
import bossIcons from '../../../src/shared/data/boss-icons.json';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { resolve, sheetRules, tokens, valueIn } from '../styles.js';
import { HOSTILE, HOSTILE_ESCAPED, NOW, bossList, count, fakeContext, setupView } from './samples.js';

const IMAGES = 'https://oldschool.runescape.wiki/images/';
const DASH = String.fromCharCode(0x2014);
const render = (data, state = {}) => toString(bosses.render(data, { now: NOW, ...state }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const sentencesIn = (markup) => [...markup.matchAll(/<span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);
// One row of the list by its boss key, from its opening tag to its end.
const rowOf = (markup, key) => {
  const at = markup.indexOf(`id="boss-row-${key}"`);
  if (at === -1) return null;
  const from = markup.lastIndexOf('<section', at);
  return markup.slice(from, markup.indexOf('</section>', at) + '</section>'.length);
};
const headOf = (row) => row.slice(0, row.indexOf('</div>') + '</div>'.length);
// What a row shows: everything before the cards of its facts, which stand at its end.
const shownOf = (row) => (row.includes('<div class="tip" ') ? row.slice(0, row.indexOf('<div class="tip" ')) : row);
// The card of a fact, by its id.
const cardOf = (row, id) => {
  const at = row.indexOf(`<div class="tip" id="${id}"`);
  return at === -1 ? null : row.slice(at, row.indexOf('<div class="tip" ', at + 1) === -1 ? row.lastIndexOf('</section>') : row.indexOf('<div class="tip" ', at + 1));
};

const MET = reason('REQ_MET', { text: 'Hitpoints 70' });
const SHORT = reason('STAT_SHORT', { skill: 'Slayer', have: 80, recommended: 87 });
const MISSING = reason('REQ_MISSING', { text: 'Slayer 87', have: 80 });
const NOT_KNOWN = reason('REQ_UNKNOWN', { text: 'Dragon Slayer II' });
const GEAR_OK = reason('GEAR_OK', { filled: 8, listed: 11, weapon: 'Rune crossbow', row: 5 });
const GUIDE = reason('GP_GUIDE', { gp: 4184510.7, page: 'Money making guide/Killing Vorkath' });

function bossRow(key, state, overrides = {}) {
  return {
    bossKey: key,
    state,
    stateReason: { ready: MET, caution: SHORT, unknown: NOT_KNOWN, locked: MISSING }[state] ?? MET,
    tier: 'Hard',
    hard: [],
    soft: [],
    gear: null,
    supplies: [],
    experience: { kc: null, pb: null, ca: null, reason: reason('EXPERIENCE_NONE') },
    guide: null,
    positives: [],
    blockers: state === 'locked' ? [MISSING] : [],
    cautions: state === 'caution' ? [SHORT] : [],
    unknowns: state === 'unknown' ? [NOT_KNOWN] : [],
    key,
    name: key,
    wikiPage: key,
    strategyPage: `${key}/Strategies`,
    activityId: `boss:${key}`,
    hasSetup: false,
    ...overrides,
  };
}

// A boss the account is ready for, with its kill count, its gear and the guide's rate.
const vorkath = () => bossRow('vorkath', 'ready', {
  name: 'Vorkath',
  image: 'Vorkath.png',
  hasSetup: true,
  positives: [MET, GEAR_OK],
  experience: { kc: 310, pb: 75, ca: null, reason: reason('EXPERIENCE', { kc: 310, pb: 75 }) },
  gear: { variantId: 'Vorkath/Strategies#g0', variant: 'Ranged', coverage: 0.4, filled: 8, listed: 11, weapon: { name: 'Rune crossbow', wikiRow: 5, image: 'Rune crossbow.png' }, gaps: [] },
  guide: { gpPerHour: 4184510.7, page: 'Money making guide/Killing Vorkath', reason: GUIDE },
});
const listOf = (rows) => bossList({ rows });

describe('a compact row', () => {
  it('a boss that is ready: one line with the portrait and the name that open it, the state, the tier, the facts and the chevron', () => {
    const row = rowOf(render({ list: listOf([vorkath()]), setup: null }), 'vorkath');

    // The portrait first, the wiki's copy at twice the width of its tile; the state in its
    // column; the tier among the tags, where a badge added to a row goes too.
    expect(row).toMatch(/^<section class="boss-row boss-row-full" id="boss-row-vorkath"><div class="boss-head"><button type="button" class="boss-open" data-action="open-boss" data-boss="vorkath"><span class="boss-portrait boss-portrait-row" aria-hidden="true">.*?<\/span><\/span><span class="boss-name">Vorkath<\/span><\/button><span class="badge badge-green">Ready<\/span><span class="boss-tags"><span class="badge badge-blue">Hard<\/span><\/span><span class="boss-facts">/);
    // The portrait is decoration: the name beside it is read, and is what the button is called.
    expect(headOf(row)).toContain(
      `<div class="boss-head"><button type="button" class="boss-open" data-action="open-boss" data-boss="vorkath"><span class="boss-portrait boss-portrait-row" aria-hidden="true"><img class="boss-portrait-img" src="${IMAGES}thumb/Vorkath.png/64px-Vorkath.png" data-full="${IMAGES}Vorkath.png" alt="" width="32" height="32" loading="lazy" decoding="async">` +
        '<span class="boss-initials">V</span></span><span class="boss-name">Vorkath</span></button>',
    );
    // Each fact is a number with a short label, and shows the sentence it stands for on a card.
    expect(row).toContain('<span class="boss-fact boss-fact-kc" data-tip="tip-boss-vorkath-kc" aria-describedby="tip-boss-vorkath-kc"><span class="boss-fact-label">KC</span>310</span>');
    expect(row).toContain(
      `<span class="boss-fact boss-fact-gear" data-tip="tip-boss-vorkath-gear" aria-describedby="tip-boss-vorkath-gear"><img class="item-icon" src="${IMAGES}Rune_crossbow.png" alt="Rune crossbow" width="36" height="32" loading="lazy">` +
        '<span class="item-initials" aria-hidden="true">RC</span><span class="boss-fact-label">Gear</span>8/11</span>',
    );
    expect(row).toContain('<span class="boss-fact boss-fact-gp" data-tip="tip-boss-vorkath-gp" aria-describedby="tip-boss-vorkath-gp"><span class="boss-fact-label">GP</span>4.18M/h</span>');
    for (const [id, name, said] of [['kc', 'Kill count', reason('EXPERIENCE', { kc: 310, pb: 75 })], ['gear', 'Gear', GEAR_OK], ['gp', 'Wiki guide rate', GUIDE]]) {
      const card = cardOf(row, `tip-boss-vorkath-${id}`);
      expect(card, id).toMatch(new RegExp(`^<div class="tip" id="tip-boss-vorkath-${id}" role="tooltip" popover="manual">`));
      expect(card, id).toContain(`<span class="tip-label">Vorkath</span><span class="tip-name">${name}</span>`);
      expect(sentencesIn(card), id).toEqual([sentence(said)]);
    }
    expect(shownOf(row)).not.toContain(' title="');
    // Three controls: the name, the star that marks the boss a favorite, and the chevron that shows
    // what is behind the row.
    expect(count(shownOf(row), '<button')).toBe(3);
    expect(row).toContain('<button type="button" class="boss-fav" data-action="boss-favorite" data-boss="vorkath" aria-pressed="false" aria-label="Add Vorkath to favorites"><span class="boss-fav-star" aria-hidden="true"></span></button>');
    expect(row).toContain('<button type="button" class="btn btn-sm boss-more-btn" id="boss-more-vorkath" data-action="boss-more" data-boss="vorkath" aria-expanded="false" aria-label="More about Vorkath">');
    // Nothing to explain on a second line, and no sentence shown outside the cards.
    expect(row).not.toContain('boss-why');
    expect(sentencesIn(shownOf(row))).toEqual([]);
  });

  it('a boss that is not ready: the reason of its state on a second line, quiet', () => {
    const markup = render({ list: listOf([bossRow('kraken', 'locked'), bossRow('obor', 'unknown'), bossRow('kq', 'caution')]), setup: null });

    for (const [key, cause] of [['kraken', MISSING], ['obor', NOT_KNOWN], ['kq', SHORT]]) {
      const row = rowOf(markup, key);
      expect(row, key).toContain(`<div class="boss-why"><div class="reason reason-quiet reason-${cause.severity}"><span class="reason-text">${sentence(cause)}</span><span class="reason-src reason-src-account"`);
      expect(sentencesIn(shownOf(row)), key).toEqual([sentence(cause)]);
    }
    // Not known is a ring and a word; locked is not on the surface of a card.
    expect(headOf(rowOf(markup, 'obor'))).toContain('<span class="badge badge-muted">Not known</span>');
    expect(rowOf(markup, 'kraken')).toMatch(/^<section class="boss-row" id="boss-row-kraken">/);
    expect(rowOf(markup, 'kq')).toMatch(/^<section class="boss-row boss-row-full" id="boss-row-kq">/);
  });

  it('lists every blocker and every unknown on that line, each once: one reason alone hid the others', () => {
    // Kraken: the Slayer level decided the state, and the task is missing as well.
    const task = reason('REQ_MISSING', { text: 'a Slayer task for Cave kraken or Kraken' });
    const kraken = bossRow('kraken', 'locked', { blockers: [MISSING, task], unknowns: [NOT_KNOWN], cautions: [SHORT] });
    const row = rowOf(render({ list: listOf([kraken]), setup: null }), 'kraken');
    const line = row.slice(row.indexOf('<div class="boss-why">'), row.indexOf('<div class="tip" '));

    expect(sentencesIn(line)).toEqual([sentence(MISSING), sentence(task), sentence(NOT_KNOWN)]);
    // What to mind is behind the control, not on the line.
    expect(line).not.toContain(sentence(SHORT));
  });

  it('a kill count that is not known is a dash, never 0, with no card; a row without gear or a guide leaves them out', () => {
    const row = rowOf(render({ list: listOf([bossRow('obor', 'unknown')]), setup: null }), 'obor');

    // "No kills recorded" under a dash says nothing the dash does not, and the card covered the row.
    expect(row).toContain(`<span class="boss-fact boss-fact-kc"><span class="boss-fact-label">KC</span>${DASH}</span>`);
    expect(row).not.toContain('tip-boss-obor-kc');
    expect(row).not.toContain('boss-fact-gear');
    expect(row).not.toContain('boss-fact-gp');
    const none = rowOf(render({ list: listOf([bossRow('mole', 'ready', { experience: { kc: 0, pb: null, ca: null, reason: reason('EXPERIENCE_NONE') } })]), setup: null }), 'mole');
    expect(none).toContain('<span class="boss-fact-label">KC</span>0</span>');
  });

  it('names a gap in the gear on its fact, and shows a weapon without a picture by its initials', () => {
    const gap = reason('GEAR_GAP', { variant: 'Melee' });
    const row = bossRow('kril', 'caution', {
      cautions: [gap],
      stateReason: gap,
      gear: { variantId: 'x', variant: 'Melee', coverage: 0.3, filled: 3, listed: 11, weapon: { name: 'Abyssal whip', wikiRow: null, image: null }, gaps: [gap] },
    });
    const markup = rowOf(render({ list: listOf([row]), setup: null }), 'kril');

    expect(markup).toContain('<span class="boss-fact boss-fact-gear" data-tip="tip-boss-kril-gear" aria-describedby="tip-boss-kril-gear"><span class="item-icon item-icon-none" role="img" aria-label="Abyssal whip">AW</span><span class="boss-fact-label">Gear</span>3/11</span>');
    expect(sentencesIn(cardOf(markup, 'tip-boss-kril-gear'))).toEqual([sentence(gap)]);
    // A fact whose sentence the row does not hold has no card.
    const bare = rowOf(render({ list: listOf([bossRow('kril', 'caution', { gear: { variantId: 'x', variant: 'Melee', coverage: 0.3, filled: 3, listed: 11, weapon: null, gaps: [] } })]), setup: null }), 'kril');
    expect(bare).toContain('<span class="boss-fact boss-fact-gear"><span class="boss-fact-label">Gear</span>3/11</span>');
    expect(bare).not.toContain('tip-boss-kril-gear');
  });

  it('in the sample list, a boss with a setup shows the weapon of its gear by its picture', () => {
    const list = bossList();
    const vorkathRow = list.rows.find((row) => row.key === 'vorkath');
    const markup = rowOf(render({ list, setup: null }), 'vorkath');

    expect(vorkathRow.gear.weapon).toEqual({ name: 'Rune crossbow', wikiRow: 5, image: 'Rune crossbow.png' });
    expect(markup).toContain(`src="${IMAGES}Rune_crossbow.png"`);
    expect(markup).toContain('<span class="boss-fact-label">Gear</span>9/11</span>');
    // Most rows have no gear the list judges: no picture is made up for them. The other pictures
    // are the portraits.
    const all = render({ list, setup: null });
    expect(count(all, '<img class="item-icon"')).toBe(list.rows.filter((row) => row.gear?.weapon?.image).length);
    expect(count(all, '<img')).toBe(count(all, '<img class="item-icon"') + count(all, '<img class="boss-portrait-img"'));
  });

  it('in the sample list, every one of the 71 bosses shows a picture: RuneLite\'s icon, else the wiki\'s, and none that moves', () => {
    const ICONS = 'bundle/assets/boss-icons/';
    useBossIcons(Object.fromEntries(BOSS_ICON_FILES.map((file) => [file, `${ICONS}${file}`])));
    try {
      const list = bossList();
      const markup = render({ list, setup: null });
      const heads = list.rows.map((row) => [row, headOf(rowOf(markup, row.key))]);
      const tile = '<span class="boss-portrait boss-portrait-row" aria-hidden="true">';

      expect(heads).toHaveLength(71);
      // RuneLite's icon at its own size for the 64 it has, the wiki's picture for the other seven.
      expect(count(markup, '<img class="boss-icon"')).toBe(64);
      expect(count(markup, '<img class="boss-portrait-img"')).toBe(7);
      expect(count(markup, 'boss-portrait-none')).toBe(0);
      for (const [row, head] of heads) {
        const { file: icon } = bossIcons.rows.find((entry) => entry.key === row.key);
        if (icon === null) {
          const file = escapeHtml(encodeURIComponent(row.image.replaceAll(' ', '_')));
          expect(head, row.key).toContain(`${tile}<img class="boss-portrait-img" src="${IMAGES}thumb/${file}/64px-${file}" data-full="${IMAGES}${file}" alt="" width="32" height="32" loading="lazy"`);
        } else {
          expect(head, row.key).toContain(`${tile}<img class="boss-icon" src="${ICONS}${icon}" alt="" width="24" height="22" loading="lazy" decoding="async"><span class="boss-initials">`);
        }
        // One picture on the tile, and the name beside it is what a screen reader reads.
        expect(count(head.slice(0, head.indexOf('<span class="boss-name">')), '<img'), row.key).toBe(1);
        expect(head, row.key).toContain(`<span class="boss-name">${escapeHtml(row.name)}</span>`);
      }
      // No portrait the list draws is a GIF: the wiki's copies of one loop.
      expect([...markup.matchAll(/<img class="boss-portrait-img" src="([^"]+)" data-full="([^"]+)"/g)].flatMap((match) => [match[1], match[2]]).filter((url) => /\.gif$/i.test(url))).toEqual([]);
      expect(list.rows.find((row) => row.key === 'wintertodt').image).toBe('Wintertodt icon (mobile).png');
      // A search shows the rows it finds as the list shows them, each with its icon.
      const found = render({ list, setup: null }, { query: 'cox' });
      expect(count(found, '<section class="boss-row')).toBe(2);
      expect(found).toContain(`<img class="boss-icon" src="${ICONS}chambers_of_xeric.png"`);
      expect(found).toContain(`<img class="boss-icon" src="${ICONS}chambers_of_xeric_challenge_mode.png"`);
    } finally {
      useBossIcons({});
    }
  });

  it('behind the control: the lines of the boss, every reason once and quiet, and the levels', () => {
    const soft = [{ skill: 'slayer', have: 80, recommended: 87, status: 'short', block: 0, alt: 0 }];
    const row = bossRow('kraken', 'locked', { blockers: [MISSING, NOT_KNOWN], unknowns: [NOT_KNOWN], cautions: [SHORT], positives: [MET], soft });
    const closed = rowOf(render({ list: listOf([row]), setup: null }), 'kraken');
    const open = rowOf(render({ list: listOf([row]), setup: null }, { more: { kraken: true } }), 'kraken');

    expect(closed).not.toContain('<div class="boss-more">');
    expect(open).toContain('<section class="boss-row boss-row-open" id="boss-row-kraken">');
    expect(open).toContain('aria-expanded="true" aria-label="Less about kraken"');
    // What its line says (the reason of the state, every blocker and every unknown) stays there
    // and is not said again behind the control.
    expect(sentencesIn(shownOf(open))).toEqual([sentence(MISSING), sentence(NOT_KNOWN), sentence(reason('EXPERIENCE_NONE')), sentence(SHORT), sentence(MET)]);
    expect(open).toContain('<span class="boss-level boss-level-short">Slayer 80 / 87</span>');
    expect(open).not.toContain('reason-tag');
  });

  it('says where a sentence comes from quietly, everywhere in the list', () => {
    const list = bossList();
    const every = Object.fromEntries(list.rows.map((row) => [row.key, true]));
    const markup = render({ list, setup: null }, { more: every });

    expect(count(markup, '<div class="boss-more">')).toBe(list.rows.length);
    expect(markup).not.toContain('reason-tag');
    expect(count(markup, 'class="reason-src ')).toBe(count(markup, '<span class="reason-text">'));
    // On the page of one boss the tags are there in full.
    expect(render({ list, setup: null }, { open: 'vorkath' })).toContain('<span class="reason-tag">');
  });

  it('gives the tags a column of their own, where a badge added to a row wraps instead of starting a new line', () => {
    const rules = sheetRules('boss-rows.css').filter((rule) => rule.media === null);
    const value = (selector, property) => valueIn(rules.findLast((rule) => rule.selectors.includes(selector) && valueIn(rule, property) !== undefined), property);

    // The button of the portrait and the name, in the first two columns; the state is the one
    // badge that is a direct part of the line.
    expect(value('.boss-list .boss-head > .boss-open', 'grid-column')).toBe('1 / 3');
    const open = valueIn(sheetRules('boss-rows.css').find((rule) => rule.selectors.includes('.boss-open') && valueIn(rule, 'grid-template-columns') !== undefined), 'grid-template-columns');
    expect(open.split(' ')[0]).toBe(value('.boss-list .boss-head', 'grid-template-columns').split(' ')[0]);
    expect(value('.boss-list .boss-head > .badge', 'grid-column')).toBe('3');
    expect(value('.boss-list .boss-head > .boss-tags', 'grid-column')).toBe('4');
    expect(value('.boss-list .boss-head > .boss-tags', 'flex-wrap')).toBe('wrap');
    expect(rules.some((rule) => rule.selectors.includes('.boss-list .boss-head > .badge-blue'))).toBe(false);
  });

  it('the wide first line fits the head of a row at every window above the breakpoint, and the facts fit their columns', () => {
    const px = (text) => {
      const match = String(text).trim().match(/^(\d+(?:\.\d+)?)px$/);
      if (!match) throw new Error(`no length in px: ${text}`);
      return Number(match[1]);
    };
    const table = tokens();
    // The value a property has in the last rule of a sheet that sets it for the selector, its
    // tokens filled in.
    const last = (sheet, selector, property, media = null) => {
      const rule = sheetRules(sheet).findLast((entry) => entry.media === media && entry.selectors.includes(selector) && valueIn(entry, property) !== undefined);
      if (!rule) throw new Error(`${sheet} sets no ${property} of ${selector}${media ? ` in ${media}` : ''}`);
      return resolve(valueIn(rule, property), table);
    };
    // 'a minmax(b, c) d' → ['a', 'minmax(b, c)', 'd'], and the smallest width of each track.
    const tracks = (text) => text.match(/minmax\([^)]*\)|\S+/g);
    const least = (track) => px(track.startsWith('minmax(') ? track.slice('minmax('.length).split(',')[0] : track);
    // 'n' → [n]; 'a / b' → [a, …, b - 1].
    const span = (text) => {
      const [from, to] = text.split('/').map((part) => Number(part.trim()));
      return to === undefined ? [from] : Array.from({ length: to - from }, (_, at) => from + at);
    };

    // The head of a row is the window less the sidebar, the gutters of the content and its
    // scrollbar (whose room is kept), the row's padding and its border. Below the width where the
    // sidebar becomes a rail of icons (app.css), the rail's width stands for the sidebar's.
    expect(last('theme.css', '#content', 'scrollbar-gutter')).toBe('stable');
    const [, right, , left] = last('theme.css', '#content', 'padding').split(' ').map(px);
    const besides = left + right + px(last('theme.css', '::-webkit-scrollbar', 'width'))
      + px(last('theme.css', '.boss-row', 'padding-left')) + px(last('theme.css', '.boss-row', 'padding-right'))
      + 2 * px(last('bosses.css', '.boss-row', 'border').split(' ')[0]);
    const around = px(last('app.css', '#sidebar', 'width')) + besides;
    const railRule = sheetRules('app.css').find((rule) => rule.media !== null && rule.selectors.includes('#sidebar') && valueIn(rule, 'width') !== undefined);
    const rail = Number(railRule.media.match(/^@media \(max-width: (\d+)px\)$/)[1]);
    const aroundRail = px(valueIn(railRule, 'width')) + besides;
    expect([around, aroundRail]).toEqual([306, 142]);

    const narrow = sheetRules('boss-rows.css').filter((rule) => rule.media !== null && rule.selectors.includes('.boss-list .boss-head') && valueIn(rule, 'grid-template-columns') !== undefined);
    expect(narrow).toHaveLength(1);
    const breakpoint = Number(narrow[0].media.match(/^@media \(max-width: (\d+)px\)$/)[1]);
    const gap = px(last('boss-rows.css', '.boss-list .boss-head', 'column-gap'));
    const wide = tracks(last('boss-rows.css', '.boss-list .boss-head', 'grid-template-columns'));
    const needs = wide.map(least).reduce((sum, width) => sum + width, 0) + gap * (wide.length - 1);

    // The wide line needs 786 px: beside the full sidebar, from the width of the rail on (1,200 px,
    // a head of 894); beside the rail, from the breakpoint on (928 px, a head of 786).
    expect(needs).toBe(786);
    expect(breakpoint).toBeLessThan(rail);
    expect(needs).toBeLessThanOrEqual(rail + 1 - around);
    expect(needs).toBeLessThanOrEqual(breakpoint + 1 - aroundRail);

    // The facts are a grid of their own, as wide as its columns: the columns they stand in hold
    // them at their smallest, in the wide line and in the narrow one.
    const facts = tracks(last('boss-rows.css', '.boss-facts', 'grid-template-columns'));
    const factsWidth = facts.map(px).reduce((sum, width) => sum + width, 0) + px(last('boss-rows.css', '.boss-facts', 'column-gap')) * (facts.length - 1);
    for (const [columns, media] of [[wide, null], [tracks(valueIn(narrow[0], 'grid-template-columns')), narrow[0].media]]) {
      const under = span(last('boss-rows.css', '.boss-list .boss-head > .boss-facts', 'grid-column', media));
      const room = under.map((column) => least(columns[column - 1])).reduce((sum, width) => sum + width, 0) + gap * (under.length - 1);
      expect(room, media ?? 'wide').toBeGreaterThanOrEqual(factsWidth);
    }
  });

  it('escapes hostile text', () => {
    const row = bossRow('hostile', 'locked', { name: HOSTILE, stateReason: reason('REQ_MISSING', { text: HOSTILE }), blockers: [reason('REQ_MISSING', { text: HOSTILE })] });
    const markup = toString(compactRow(row, { now: NOW, open: true, body: '' }));

    expect(markup).toContain(`<span class="boss-name">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`aria-label="Less about ${HOSTILE_ESCAPED}"`);
    expect(markup).not.toContain(HOSTILE);
  });
});

describe('boss-more', () => {
  const list = () => listOf([vorkath(), bossRow('kraken', 'locked')]);

  it('shows what is behind a row, and hides it again, writing the list anew where it stands', () => {
    const ctx = fakeContext(vi, { data: { list: list(), setup: null, sort: 'name' } });

    bosses.actions['boss-more'](ctx, { boss: 'kraken' });
    expect(ctx.state.more).toEqual({ kraken: true });
    expect(ctx.patch).toHaveBeenCalledTimes(1);
    const [selector, safe, fromStart] = ctx.patch.mock.calls[0];
    expect(selector).toBe('#boss-list');
    // Not shown from its first row: the row that was opened stays where it is.
    expect(fromStart).toBeUndefined();
    expect(rowOf(toString(safe), 'kraken')).toContain('<div class="boss-more">');
    expect(rowOf(toString(safe), 'vorkath')).not.toContain('<div class="boss-more">');
    // The control that was pressed is written anew, so the focus is put back on it.
    expect(ctx.focus).toHaveBeenCalledExactlyOnceWith('[id="boss-more-kraken"]');
    expect(ctx.reload).not.toHaveBeenCalled();

    bosses.actions['boss-more'](ctx, { boss: 'vorkath' });
    expect(ctx.state.more).toEqual({ kraken: true, vorkath: true });
    bosses.actions['boss-more'](ctx, { boss: 'kraken' });
    expect(ctx.state.more).toEqual({ vorkath: true });
  });

  it('does nothing for a boss that is not in the list, or before the list has arrived', () => {
    const ctx = fakeContext(vi, { data: { list: list(), setup: null } });
    const early = fakeContext(vi, { data: null });

    for (const boss of ['no-such-boss', '__proto__', undefined]) bosses.actions['boss-more'](ctx, { boss });
    bosses.actions['boss-more'](early, { boss: 'kraken' });

    for (const context of [ctx, early]) {
      expect(Object.hasOwn(context.state, 'more')).toBe(false);
      expect(context.patch).not.toHaveBeenCalled();
    }
  });

  it('keeps what is open while the list is searched and filtered', () => {
    const ctx = fakeContext(vi, { data: { list: list(), setup: null }, state: { more: { kraken: true } } });

    bosses.inputs['boss-search'](ctx, 'kra');
    expect(rowOf(toString(ctx.patch.mock.calls[0][1]), 'kraken')).toContain('<div class="boss-more">');
  });
});

describe('setup-details', () => {
  it('switches the setup between the doll and the full list, for every boss, and shows it again', async () => {
    const ctx = fakeContext(vi, { data: { list: bossList(), setup: setupView('bank') }, state: { open: 'vorkath' } });

    await bosses.actions['setup-details'](ctx, {});
    expect(ctx.state.shared).toEqual({ setupDetails: true });
    expect(render({ list: bossList(), setup: setupView('bank') }, ctx.state)).toContain('<div class="setup-slots">');
    await bosses.actions['setup-details'](ctx, {});
    expect(ctx.state.shared).toEqual({ setupDetails: false });
    expect(render({ list: bossList(), setup: setupView('bank') }, ctx.state)).toContain('<div class="doll" role="group"');
    expect(ctx.reload).toHaveBeenCalledTimes(2);

    // It is no account's data: an account switch keeps it.
    const state = { accountId: 'a1', shared: { setupDetails: true }, open: 'vorkath' };
    await bosses.load({ bosses: { list: async () => bossList({ accountId: 'a2' }) }, setup: { get: vi.fn() }, settings: { get: async () => ({}) } }, state);
    expect(state.shared).toEqual({ setupDetails: true });
    expect(Object.hasOwn(state, 'open')).toBe(false);
  });

  it('a slot of the doll opens its details through setup-toggle, the lists of their own too', async () => {
    const ctx = fakeContext(vi, { data: { list: bossList(), setup: setupView('recommended') }, state: { open: 'vorkath' } });

    await bosses.actions['setup-toggle'](ctx, { slot: 'special' });
    await bosses.actions['setup-toggle'](ctx, { slot: 'twoHanded' });
    expect(ctx.state.expanded).toEqual({ special: true, twoHanded: true });
    expect(render(ctx.data, ctx.state)).toContain('<section class="slot-card" data-reveal aria-label="Special attack">');
  });
});
