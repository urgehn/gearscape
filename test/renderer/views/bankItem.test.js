// The page of one item in the Bank view: its figures, what a sale brings, its price chart, its use, the records of what was
// bought and sold with the ones that may be the same, the form that adds one, and the assessment.
import { describe, expect, it } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import bank from '../../../src/renderer/views/bank.js';
import { emptyBook, setCounted } from '../../../src/shared/portfolio/book.js';
import { bookOf, offerOf, tradeOf } from '../../shared/portfolio/data.js';
import { NOW, count } from './samples.js';
import { ARROW, BOOK, CLAWS, M, RAPIER, RING, TODAY, WHIP, ago, gearPage, seriesOf } from './portfolioSamples.js';

const render = (key, over, state = {}) => toString(bank.render(gearPage(key, over), { now: NOW, gear: key, ...state }));
const plain = (markup) => markup.replace(/<span class="item-initials"[^>]*>[^<]*<\/span>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&gt;', '>').replace(/\s+/g, ' ').replace(/ ([,.])/g, '$1').trim();
const card = (markup, className) => markup.match(new RegExp(`<section class="card ${className}">([\\s\\S]*?)</section>`))?.[1] ?? null;
const textOf = (markup, className) => plain(card(markup, className) ?? '');
const figures = (markup) => Object.fromEntries([...markup.matchAll(/<div class="stat-label">([^<]*)<\/div><div class="stat-val[^"]*">([\s\S]*?)<\/div><div class="stat-sub">([\s\S]*?)<\/div><\/div>/g)].map(([, label, value, sub]) => [label, [plain(value), plain(sub)]]));
const records = (markup) => [...markup.matchAll(/<li class="gear-record[^"]*">([\s\S]*?)<\/li>/g)].map((match) => match[1]);

// The whip, bought once: written down, and seen in the Grand Exchange at 1.21M too.
const offered = (price, over = {}) => ({ ...bookOf(['buy', WHIP, 1, 1_200_000, ago(6)]), offers: [{ ...offerOf(WHIP, 1, price, ago(6)), inSlot: false }], ...over });

describe('the page of an item', () => {
  it('stands in place of the list, with the way back in the title', () => {
    const page = gearPage('ghrazi rapier');
    const markup = render('ghrazi rapier');
    expect(markup).not.toContain('id="bank-slots"');
    expect(markup).toContain('<h2 class="gear-page-name" id="gear-page" tabindex="-1">Ghrazi rapier</h2>');
    expect(bank.crumb(page, { gear: 'ghrazi rapier' })).toEqual({ label: 'Ghrazi rapier', back: 'gear-back' });
    expect(bank.crumb(page, {})).toBeNull();
    expect(toString(bank.render(page, { now: NOW }))).toContain('id="bank-slots"');
    // An answer of the item that was open before is not shown under the new one.
    expect(toString(bank.render(page, { now: NOW, gear: 'abyssal whip' }))).toContain('id="bank-slots"');
  });

  it('says under the name where it is and how it is used, and why it has a badge where it has one', () => {
    const rapier = textOf(render('ghrazi rapier'), 'gear-head');
    expect(rapier).toContain('You often bring it to a fight');
    expect(rapier).toContain('Inventory');
    const ring = textOf(render('berserker ring'), 'gear-head');
    expect(ring).toContain('Consider selling');
    expect(ring).toContain("Not seen in use lately, and GearScape wouldn't pick it for any boss it checked.");
    expect(textOf(render('dragon claws'), 'gear-head')).toContain('Review You can wear one. The other is worth 40M.');
  });

  it('has the figures, each saying what it is of', () => {
    expect(figures(render('ghrazi rapier'))).toEqual({
      'Worth now': ['100M', "At today's market price"], 'You paid': ['98M', 'My Trades'], 'Since bought': ['+2M +2%', 'Before tax'], '30 days': ['0 0%', 'Market price'],
    });
    expect(figures(render('dragon claws'))).toEqual({
      'Worth now': ['80M', '40M each'], 'You paid': ['50M', 'Known for 1 of 2'], 'Since bought': ['-10M -20%', 'For 1 of 2, before tax'], '30 days': ['0 0%', 'Market price, for all 2'],
    });
    expect(figures(render('dragon claws', { access: 'free' }))).not.toHaveProperty('30 days');
    expect(figures(render('dragon scimitar'))).toMatchObject({ 'You paid': ['Not bought', 'You said so'], 'Since bought': ['Unknown', 'Needs a purchase price'] });
    expect(figures(render('ghrazi rapier', { access: 'free' }))).toMatchObject({ 'You paid': ['Unknown', 'Recorded in My Trades'] });
  });

  it('says what selling one brings, what buying it back costs and what that loses, and promises nothing', () => {
    expect(textOf(render('ghrazi rapier'), 'gear-sale')).toBe(
      'If you sell it now You get about 97M GE tax 1.98M Buying it back 101M Changing your mind costs 3.98M (3.9%) The last one sold 2 h ago. An estimate, not a promise.',
    );
    expect(card(render('ghrazi rapier', { access: 'free' }), 'gear-sale')).toBeNull();
    expect(textOf(render('barrows gloves'), 'gear-sale')).toBe('');
  });

  it('of an ironman has its value and its use alone', () => {
    const text = plain(render('abyssal whip', { access: 'ironman' }));
    expect(text).toContain('Worn now');
    expect(figures(render('abyssal whip', { access: 'ironman' }))).toEqual({ 'Worth now': ['1.5M', "At today's market price"] });
    expect(text.toLowerCase()).not.toMatch(/paid|bought|purchase|sell|sold|sale|premium|keep/);
  });
});

describe('its use', () => {
  it('keeps worn, brought to a fight and lying in the bank apart, with the days GearScape watched', () => {
    const whip = textOf(render('abyssal whip'), 'gear-use-card');
    expect(whip).toContain('Worn now');
    expect(whip).toContain('Last worn Today');
    expect(whip).toContain('Days worn 21 of 41 watched');
    const rapier = textOf(render('ghrazi rapier'), 'gear-use-card');
    expect(rapier).toContain('Last worn Not seen yet');
    expect(rapier).toContain('Last in a fight Yesterday');
    expect(rapier).toContain('Days in a fight 13 of 41 with a fight');
    expect(rapier).toContain('First seen 2 Sep');
  });

  it('says in a whole sentence why it is not known', () => {
    expect(textOf(render('webweaver bow'), 'gear-use-card')).toContain("It's made for the Wilderness, and GearScape doesn't look there.");
    expect(textOf(render('abyssal whip', { use: null, unread: ['use'] }), 'gear-use-card')).toContain('GearScape could not read the days you used your gear.');
  });

  it('names what needs it from this bank, the setups it is in and where GearScape did not look', () => {
    const rapier = textOf(render('ghrazi rapier'), 'gear-use-card');
    expect(rapier).toContain('Vorkath your focus');
    expect(rapier).toContain('Zulrah brought along');
    expect(rapier).toContain('In your RuneLite setup "Vorkath melee".');
    expect(rapier).toContain('Only bosses and Slayer are looked at, not the Wilderness, skilling, clues or quests.');
    expect(textOf(render('berserker ring'), 'gear-use-card')).toContain("From your bank, GearScape wouldn't pick it for any boss it checked, or for Slayer.");
  });

  it('says while the needs are worked out, checked again, or could not be had', () => {
    const needs = (state, map = null) => textOf(render('berserker ring', { needs: map, states: { month: 'ready', needs: state } }), 'gear-use-card');
    expect(needs('waiting')).toContain('Working out which bosses need it.');
    expect(needs('renewing', new Map())).toContain('Checking again which bosses need it.');
    expect(needs('renewing', new Map())).not.toContain("wouldn't pick it");
    expect(needs('failed')).toContain('It could not be worked out which bosses need it.');
    expect(textOf(render('berserker ring', { access: 'free' }), 'gear-use-card')).not.toMatch(/boss/);
  });
});

describe('its purchases and sales', () => {
  it('are listed with their day, amount and source', () => {
    const [scythe] = records(render('scythe of vitur')).map(plain);
    expect(scythe).toBe('12 Sep Bought 1 for 450M My Trades');
    const [arrows] = records(render('dragon arrow')).map(plain);
    expect(arrows).toBe('6 Oct Bought 2,000 for 1.85K each 3.7M in all Seen in the Grand Exchange Leave out');
    const undated = records(render('abyssal whip', { book: bookOf(['buy', WHIP, 1, 1_200_000, null]) }));
    expect(plain(undated[0])).toBe('No date Bought 1 for 1.2M You added it Remove');
    expect(undated[0]).toMatch(/id="gear-remove-e1" data-action="gear-remove" data-id="e1"/);
  });

  it('in two places are shown as the same purchase, which can be counted separately or left out', () => {
    const [first, second] = records(render('abyssal whip', { book: offered(1_210_000) }));
    const offer = [first, second].find((row) => row.includes('Grand Exchange'));
    expect(plain(offer)).toContain('The same purchase as the one you added, counted once.');
    expect(offer).toContain('data-action="gear-count" data-id="o1" data-counted="yes"');
    expect(offer).toContain('data-action="gear-count" data-id="o1" data-counted="no"');
    expect(plain(offer)).toMatch(/Count separately Leave out$/);
  });

  it('that lie further apart are asked about', () => {
    const offer = records(render('abyssal whip', { book: offered(1_400_000) })).find((row) => row.includes('Grand Exchange'));
    expect(plain(offer)).toContain('Is this the one you added?');
    expect(offer).toMatch(/data-counted="no"[^>]*>Yes, count it once</);
    expect(offer).toMatch(/data-counted="yes"[^>]*>No, count both</);
  });

  it('that were counted separately or left out say so, with the way back', () => {
    for (const [counted, text] of [['yes', 'Counted separately.'], ['no', 'Left out.']]) {
      const book = setCounted(offered(1_210_000), 'o1', counted).book;
      const offer = records(render('abyssal whip', { book })).find((row) => row.includes('Grand Exchange'));
      expect(plain(offer)).toContain(text);
      expect(offer).toMatch(/data-id="o1" data-counted="auto"[^>]*>Undo</);
    }
  });

  it('written down here and in My Trades are one, told on the row that was typed', () => {
    const over = { book: bookOf(['buy', RAPIER, 1, 98 * M, ago(25)]), trades: [tradeOf(RAPIER, 1, 98 * M, ago(25))] };
    const typed = records(render('ghrazi rapier', over)).find((row) => row.includes('You added it'));
    expect(plain(typed)).toContain('The same purchase as the one in My Trades, counted once.');
  });

  it('that do not add up to what is there say so', () => {
    expect(textOf(render('dragon arrow', { book: bookOf(['buy', ARROW, 5000, 1_850, ago(20)]) }), 'gear-records-card')).toContain('Your records show 5,000 bought, you have 2,000. The newest ones count.');
    expect(textOf(render('dragon claws'), 'gear-records-card')).toContain('What you paid is known for 1 of 2.');
    expect(textOf(render('scythe of vitur', { access: 'free' }), 'gear-records-card')).toContain('You recorded this in My Trades. It counts here with premium.');
  });

  it('can be said not to be there: a drop, or a price nobody remembers', () => {
    const pickaxe = card(render('dragon pickaxe'), 'gear-records-card');
    expect(pickaxe).toContain('id="gear-mark-drop" data-action="gear-mark" data-cost="drop"');
    expect(pickaxe).toContain('id="gear-mark-forgotten" data-action="gear-mark" data-cost="forgotten"');
    const scimitar = card(render('dragon scimitar'), 'gear-records-card');
    expect(plain(scimitar)).toContain("You said you didn't buy this.");
    expect(scimitar).toContain('id="gear-mark-undo" data-action="gear-mark" data-cost=""');
  });
});

describe('the form for a purchase or a sale', () => {
  const field = (markup, id) => markup.match(new RegExp(`<input [^>]*id="${id}"[^>]*>`))?.[0] ?? null;

  it('begins with a purchase of the copies whose price is not known', () => {
    const markup = render('dragon claws');
    expect(markup).toMatch(/id="gear-side-buy" data-action="gear-side" data-side="buy" aria-pressed="true"/);
    expect(field(markup, 'gear-quantity')).toContain('value="1"');
    expect(field(render('dragon arrow', { book: emptyBook() }), 'gear-quantity')).toContain('value="2000"');
    expect(field(markup, 'gear-day')).toContain('type="date"');
    expect(field(markup, 'gear-day')).toContain(`min="2013-02-22" max="${TODAY}"`);
  });

  it('keeps what was typed through a reload, and reads it back', () => {
    const gearDrafts = { 'dragon claws': { side: 'sell', quantity: '2', price: '41.5m', day: ago(1), undated: false } };
    const markup = render('dragon claws', {}, { gearDrafts });
    expect(field(markup, 'gear-each')).toContain('value="41.5m"');
    expect(field(markup, 'gear-day')).toContain(`value="${ago(1)}"`);
    expect(plain(markup.match(/id="gear-read"[^>]*>([\s\S]*?)<\/span>/)[1])).toBe('Sold 2 for 41,500,000 gp each, 83M in all');
    // What is typed for one item is not shown for another.
    expect(field(render('abyssal whip', {}, { gearDrafts }), 'gear-each')).toContain('value=""');
  });

  it('says at the field what is wrong with it', () => {
    const state = (field_, code) => ({ gearProblem: { key: 'dragon claws', field: field_, code } });
    const at = (markup, id) => markup.match(new RegExp(`<label class="gear-field">[^<]*<input [^>]*id="${id}"[\\s\\S]*?</label>`))[0];
    expect(plain(at(render('dragon claws', {}, state('quantity', 'bad-quantity')), 'gear-quantity'))).toContain('Type how many as a whole number of 1 or more.');
    expect(at(render('dragon claws', {}, state('price', 'bad-price')), 'gear-each')).toContain('role="alert"');
    expect(plain(at(render('dragon claws', {}, state('day', 'no-day')), 'gear-day'))).toContain("Pick the day, or tick that you don't remember it.");
    const form = plain(render('dragon claws', {}, state('form', 'no-data')));
    expect(form).toContain('The list of traded items has not been downloaded yet.');
    // A problem with another item is not this one's.
    expect(render('abyssal whip', {}, state('form', 'no-data'))).not.toContain('role="alert"');
  });

  it('asks for no day that is not remembered', () => {
    const markup = render('dragon claws', {}, { gearDrafts: { 'dragon claws': { undated: true } } });
    expect(field(markup, 'gear-undated')).toContain(' checked');
    expect(field(markup, 'gear-day')).toContain(' disabled');
  });

  it('is not there for gear without a market price, for records that cannot be read, or for an ironman', () => {
    expect(field(render('barrows gloves'), 'gear-each')).toBeNull();
    expect(plain(render('barrows gloves'))).toContain('No market price is known for it, so there is nothing to record.');
    // What was bought and sold before was traded, whatever its price is today.
    const sold = plain(render('armadyl crossbow'));
    expect(sold).toContain('Sold 1 for 34M');
    expect(sold).toContain('Add a purchase or a sale');
    expect(sold).not.toContain('nothing to record');
    expect(field(render('abyssal whip', { book: null, unread: ['book'] }), 'gear-each')).toBeNull();
    expect(field(render('abyssal whip', { access: 'ironman' }), 'gear-each')).toBeNull();
    // Without any prices that is no property of the gear.
    expect(field(render('barrows gloves', { latest: null, past: null }), 'gear-each')).not.toBeNull();
  });
});

describe('its price chart', () => {
  const chart = (key, series, over) => render(key, over, { gearChart: { key, id: 1, lookback: '30d', series } });

  it('has its periods, and says that it is loading', () => {
    const markup = chart('ghrazi rapier', undefined);
    expect(markup).toMatch(/class="btn btn-sm btn-primary" id="gear-range-30d" data-action="gear-range" data-lookback="30d" aria-pressed="true"/);
    expect([...markup.matchAll(/data-lookback="(\w+)"/g)].map((match) => match[1])).toEqual(['30d', '6m', '1y']);
    expect(plain(markup)).toContain('Loading the chart.');
    expect(plain(render('ghrazi rapier'))).toContain('Choose a period to load the chart.');
  });

  it('has the purchases on it with the average paid', () => {
    const markup = chart('ghrazi rapier', seriesOf(29, 95 * M, 100 * M));
    expect(markup).toContain('getrade-paid-label');
    expect(count(markup, 'class="getrade-bought"')).toBe(1);
    expect(markup).not.toContain('The chart goes back to');
  });

  it('says so when it does not go back to the purchase', () => {
    const markup = chart('berserker ring', seriesOf(29, 2.1 * M, 2 * M));
    expect(plain(markup)).toContain('The chart goes back to 13 Sep 2026; you bought it before that.');
    expect(markup).not.toContain('class="getrade-bought"');
    expect(markup).not.toContain('Bought before the first point');
  });

  it('of gear without a purchase price tells how the market moved since it was first seen, and calls it that', () => {
    // The pickaxe was first seen on 2 Sep, when it stood at 2.5M. Now it is worth 3M.
    const flat = seriesOf(41, 2_500_000, 2_500_000);
    const series = { ...flat, points: flat.points.map((point) => ({ ...point, avgHighPrice: 2_500_000 })) };
    expect(plain(chart('dragon pickaxe', series))).toContain('Market price since GearScape first saw it on 2 Sep: +500K +20%. Not what you gained: what you paid is unknown.');
    expect(plain(chart('ghrazi rapier', series))).not.toContain('Market price since');
  });

  it('is part of premium', () => {
    expect(card(render('ghrazi rapier', { access: 'free' }), 'gear-chart-card')).toBeNull();
    expect(card(render('ghrazi rapier', { access: 'ironman' }), 'gear-chart-card')).toBeNull();
  });
});

describe('the assessment', () => {
  it('comes last, with its reasons for and against and with what is missing', () => {
    const markup = render('ghrazi rapier');
    const short = card(markup, 'gear-short');
    expect(markup.indexOf('gear-short')).toBeGreaterThan(markup.indexOf('gear-records-card'));
    expect(plain(short)).toMatch(/^In short Keep You often bring it to a fight\./);
    expect(short).toContain('role="img" aria-label="For keeping it"');
    expect(card(render('berserker ring'), 'gear-short')).toContain('role="img" aria-label="Against keeping it"');
    expect(textOf(render('berserker ring'), 'gear-short')).toContain('What GearScape does not know GearScape knows of no RuneLite setup with it.');
    // Where it did not look is said once, with what needs the item.
    expect(count(plain(markup), 'Only bosses and Slayer are looked at')).toBe(1);
  });

  it('is left out for gear that is worth little, with the reason', () => {
    expect(textOf(render('dragon scimitar'), 'gear-short')).toBe('In short GearScape assesses gear worth 1M or more.');
    expect(textOf(render('barrows gloves'), 'gear-short')).toBe('In short Without a market price there is nothing to assess.');
    expect(textOf(render('abyssal whip', { use: null, unread: ['use'] }), 'gear-short')).toBe('In short Without the days you used it GearScape makes no assessment.');
  });

  it('is one line on what premium adds without it', () => {
    const markup = render('ghrazi rapier', { access: 'free' });
    expect(textOf(markup, 'gear-short')).toBe('In short Premium adds the 30-day change, a price chart, what a sale brings, which bosses need it and whether it may be worth selling. How unlocking works');
    expect(count(plain(markup), 'Premium adds')).toBe(1);
  });
});

describe('keeping an item', () => {
  it('is a switch that says what it does', () => {
    expect(render('berserker ring')).toMatch(/id="gear-keep" data-action="gear-keep" aria-pressed="false"[^>]*>Keep this</);
    const book = { ...BOOK, marks: { ...BOOK.marks, [RING]: { keep: true, cost: null } } };
    const kept = render('berserker ring', { book });
    expect(kept).toMatch(/id="gear-keep" data-action="gear-keep" aria-pressed="true"/);
    expect(textOf(kept, 'gear-head')).not.toContain('Consider selling');
    expect(render('berserker ring', { book: null, unread: ['book'] })).not.toContain('gear-keep');
  });
});

describe('gear that is no longer there', () => {
  it('has its price now, what selling it earned and its records', () => {
    const markup = render('armadyl crossbow');
    expect(textOf(markup, 'gear-head')).toContain('No longer in your bank');
    expect(figures(markup)).toHaveProperty('Earned by selling', ['+3.32M', 'After tax']);
    expect(records(markup).map(plain).map((text) => text.slice(0, 40))).toEqual([expect.stringContaining('30 Sep Sold 1 for 34M'), expect.stringContaining('24 Jul Bought 1 for 30M')]);
    expect(markup).not.toContain('gear-keep');
    expect(card(markup, 'gear-short')).toBeNull();
  });
});

it('takes a long name and the largest amounts', () => {
  const page = gearPage('dragon claws', { book: bookOf(['buy', CLAWS, 2, 2_147_483_647, ago(3)]) });
  const markup = toString(bank.render({ ...page, item: { ...page.item, name: `Dragon claws ${'of a very long name '.repeat(6)}` } }, { now: NOW, gear: 'dragon claws' }));
  expect(figures(markup)['You paid'][0]).toBe('4.29B');
  expect(figures(markup)['Since bought'][0]).toBe('-4.21B -98.1%');
});
