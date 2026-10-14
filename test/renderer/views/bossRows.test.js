// The compact rows of the boss list (components/bossRow.js behind the Bosses view), what is
// behind the "more" control of a row, and the switch "Details" of a setup. The search, the
// order and the filters of the list are read by bosses.test.js and bossSearch.test.js.
import { describe, expect, it, vi } from 'vitest';
import { compactRow } from '../../../src/renderer/components/bossRow.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import bosses from '../../../src/renderer/views/bosses.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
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
  hasSetup: true,
  positives: [MET, GEAR_OK],
  experience: { kc: 310, pb: 75, ca: null, reason: reason('EXPERIENCE', { kc: 310, pb: 75 }) },
  gear: { variantId: 'Vorkath/Strategies#g0', variant: 'Ranged', coverage: 0.4, filled: 8, listed: 11, weapon: { name: 'Rune crossbow', wikiRow: 5, image: 'Rune crossbow.png' }, gaps: [] },
  guide: { gpPerHour: 4184510.7, page: 'Money making guide/Killing Vorkath', reason: GUIDE },
});
const listOf = (rows) => bossList({ rows });

describe('a compact row', () => {
  it('a boss that is ready: one line with the name, the state, the tier, the facts and the buttons', () => {
    const row = rowOf(render({ list: listOf([vorkath()]), setup: null }), 'vorkath');

    expect(row).toMatch(/^<section class="boss-row boss-row-full" id="boss-row-vorkath"><div class="boss-head"><span class="boss-name">Vorkath<\/span><span class="badge badge-green">Ready<\/span><span class="badge badge-blue">Hard<\/span><span class="boss-facts">/);
    // Each fact is a number with a short label, and names the sentence it stands for.
    expect(row).toContain(`<span class="boss-fact boss-fact-kc" title="${sentence(reason('EXPERIENCE', { kc: 310, pb: 75 }))}"><span class="boss-fact-label">KC</span>310</span>`);
    expect(row).toContain(
      `<span class="boss-fact boss-fact-gear" title="${sentence(GEAR_OK)}"><img class="item-icon" src="${IMAGES}Rune_crossbow.png" alt="Rune crossbow" width="36" height="32" loading="lazy">` +
        '<span class="item-initials" aria-hidden="true">RC</span><span class="boss-fact-label">Gear</span>8/11</span>',
    );
    expect(row).toContain(`<span class="boss-fact boss-fact-gp" title="${sentence(GUIDE)}"><span class="boss-fact-label">GP</span>4.18M/h</span>`);
    expect(row).toContain('<button type="button" class="btn btn-sm" data-action="open-boss" data-boss="vorkath">Setup</button>');
    expect(row).toContain('<button type="button" class="btn btn-sm boss-more-btn" id="boss-more-vorkath" data-action="boss-more" data-boss="vorkath" aria-expanded="false" aria-label="More about Vorkath">');
    // Nothing to explain on a second line, and no sentence at all.
    expect(row).not.toContain('boss-why');
    expect(sentencesIn(row)).toEqual([]);
  });

  it('a boss that is locked, or not known: the one reason of its state on a second line, quiet', () => {
    const markup = render({ list: listOf([bossRow('kraken', 'locked'), bossRow('obor', 'unknown'), bossRow('kq', 'caution')]), setup: null });

    for (const [key, cause] of [['kraken', MISSING], ['obor', NOT_KNOWN], ['kq', SHORT]]) {
      const row = rowOf(markup, key);
      expect(row, key).toContain(`<div class="boss-why"><div class="reason reason-quiet reason-${cause.severity}"><span class="reason-text">${sentence(cause)}</span><span class="reason-src reason-src-account"`);
      expect(sentencesIn(row), key).toEqual([sentence(cause)]);
    }
    // Not known is a ring and a word; locked is not on the surface of a card.
    expect(headOf(rowOf(markup, 'obor'))).toContain('<span class="badge badge-muted">Not known</span>');
    expect(rowOf(markup, 'kraken')).toMatch(/^<section class="boss-row" id="boss-row-kraken">/);
    expect(rowOf(markup, 'kq')).toMatch(/^<section class="boss-row boss-row-full" id="boss-row-kq">/);
  });

  it('a kill count that is not known is a dash, never 0; a row without gear or a guide leaves them out', () => {
    const row = rowOf(render({ list: listOf([bossRow('obor', 'unknown')]), setup: null }), 'obor');

    expect(row).toContain(`<span class="boss-fact-label">KC</span>${DASH}</span>`);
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

    expect(markup).toContain(`<span class="boss-fact boss-fact-gear" title="${sentence(gap)}"><span class="item-icon item-icon-none" role="img" aria-label="Abyssal whip">AW</span><span class="boss-fact-label">Gear</span>3/11</span>`);
  });

  it('in the sample list, a boss with a setup shows the weapon of its gear by its picture', () => {
    const list = bossList();
    const vorkathRow = list.rows.find((row) => row.key === 'vorkath');
    const markup = rowOf(render({ list, setup: null }), 'vorkath');

    expect(vorkathRow.gear.weapon).toEqual({ name: 'Rune crossbow', wikiRow: 5, image: 'Rune crossbow.png' });
    expect(markup).toContain(`src="${IMAGES}Rune_crossbow.png"`);
    expect(markup).toContain('<span class="boss-fact-label">Gear</span>8/11</span>');
    // Most rows have no gear the list judges: no picture is made up for them.
    expect(count(render({ list, setup: null }), '<img')).toBe(list.rows.filter((row) => row.gear?.weapon?.image).length);
  });

  it('behind the control: the lines of the boss, every reason once and quiet, and the levels', () => {
    const soft = [{ skill: 'slayer', have: 80, recommended: 87, status: 'short', block: 0, alt: 0 }];
    const row = bossRow('kraken', 'locked', { blockers: [MISSING, NOT_KNOWN], unknowns: [NOT_KNOWN], cautions: [SHORT], positives: [MET], soft });
    const closed = rowOf(render({ list: listOf([row]), setup: null }), 'kraken');
    const open = rowOf(render({ list: listOf([row]), setup: null }, { more: { kraken: true } }), 'kraken');

    expect(closed).not.toContain('<div class="boss-more">');
    expect(open).toContain('<section class="boss-row boss-row-open" id="boss-row-kraken">');
    expect(open).toContain('aria-expanded="true" aria-label="Less about kraken"');
    // The reason of the state stays on its line and is not said again behind the control.
    expect(sentencesIn(open)).toEqual([sentence(MISSING), sentence(reason('EXPERIENCE_NONE')), sentence(NOT_KNOWN), sentence(SHORT), sentence(MET)]);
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
    expect(ctx.state.setupDetails).toBe(true);
    expect(render({ list: bossList(), setup: setupView('bank') }, ctx.state)).toContain('<div class="setup-slots">');
    await bosses.actions['setup-details'](ctx, {});
    expect(ctx.state.setupDetails).toBe(false);
    expect(render({ list: bossList(), setup: setupView('bank') }, ctx.state)).toContain('<div class="doll" role="group"');
    expect(ctx.reload).toHaveBeenCalledTimes(2);

    // It is no account's data: an account switch keeps it.
    const state = { accountId: 'a1', setupDetails: true, open: 'vorkath' };
    await bosses.load({ bosses: { list: async () => bossList({ accountId: 'a2' }) }, setup: { get: vi.fn() }, settings: { get: async () => ({}) } }, state);
    expect(state.setupDetails).toBe(true);
    expect(Object.hasOwn(state, 'open')).toBe(false);
  });

  it('a slot of the doll opens its details through setup-toggle, the lists of their own too', async () => {
    const ctx = fakeContext(vi, { data: { list: bossList(), setup: setupView('recommended') }, state: { open: 'vorkath' } });

    await bosses.actions['setup-toggle'](ctx, { slot: 'special' });
    await bosses.actions['setup-toggle'](ctx, { slot: 'twoHanded' });
    expect(ctx.state.expanded).toEqual({ special: true, twoHanded: true });
    expect(render(ctx.data, ctx.state)).toContain('<section class="slot-card" aria-label="Special attack">');
  });
});
