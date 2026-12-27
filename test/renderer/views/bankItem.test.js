// The page of one item in the Bank view: its figures, what a sale brings, its price chart, its use, the records of what was
// bought and sold with the ones that may be the same, the form that adds one, and the assessment.
import { describe, expect, it } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import { shortDay } from '../../../src/renderer/components/portfolio/words.js';
import bank from '../../../src/renderer/views/bank.js';
import { asideRows } from '../../../src/shared/portfolio/aside.js';
import { addEntry, emptyBook, setCounted } from '../../../src/shared/portfolio/book.js';
import { repeatsOf } from '../../../src/shared/portfolio/repeats.js';
import { PORTFOLIO_DEFAULTS } from '../../../src/shared/portfolio/settings.js';
import { twinsOf } from '../../../src/shared/portfolio/states.js';
import { playsIn } from '../../shared/market/playsIn.js';
import { bookOf, offerOf, prices, tradeOf } from '../../shared/portfolio/data.js';
import { DAY, MINUTE, NOW, count } from './samples.js';
import {
  ARROW, BOOK, CLAWS, GLOVES, LEAGUE, M, OLD_BANK, PORTFOLIO_SAMPLES, RAPIER, RING, TODAY, TWO_NAMES, WEBWEAVER, WHIP, ago, gearPage, noPricesOf, seriesOf, useOf, withAside,
  withUnknown, withoutPrices,
} from './portfolioSamples.js';

const draw = (page, state = {}) => toString(bank.render(page, { now: NOW, gear: page.item.key, ...state }));
const render = (key, over, state = {}) => draw(gearPage(key, over), state);
// The page with what the main process may say of its cost, or of a sale, put in.
const with_ = (key, { cost = {}, sale = {} }, over) => {
  const page = gearPage(key, over);
  const { item } = page;
  return { ...page, item: { ...item, cost: { ...item.cost, ...cost }, sale: item.sale === null ? null : { ...item.sale, ...sale } } };
};
const withUse = (key, use) => {
  const page = gearPage(key);
  return { ...page, item: { ...page.item, use: { ...page.item.use, ...use } } };
};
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

  it('says under the name where it is and how it is used, with the badge of the assessment', () => {
    expect(textOf(render('ghrazi rapier'), 'gear-head')).toBe('Ghrazi rapier You often bring it to a fight Inventory Keep this');
    expect(textOf(render('berserker ring'), 'gear-head')).toBe('Berserker ring Consider selling Not seen in use for 37 days Bank Keep this');
    expect(textOf(render('dragon claws'), 'gear-head')).toContain('Review Not seen in use for 36 days');
  });

  it('has the assessment before its use and its records, and says each thing once', () => {
    const parts = (markup) => [...markup.matchAll(/class="(?:card |stats-grid )(gear-[a-z-]+)"/g)].map((match) => match[1]);
    expect(parts(render('ghrazi rapier'))).toEqual(['gear-head', 'gear-stats', 'gear-chart-card', 'gear-sale', 'gear-short', 'gear-use-card', 'gear-records-card']);
    // Without premium it is a line on what premium adds, which stays at the end.
    expect(parts(render('ghrazi rapier', { access: 'free' }))).toEqual(['gear-head', 'gear-stats', 'gear-use-card', 'gear-records-card', 'gear-short']);
    expect(parts(render('abyssal whip', { access: 'ironman' }))).toEqual(['gear-head', 'gear-stats', 'gear-use-card']);
    expect(parts(render('armadyl crossbow'))).toEqual(['gear-head', 'gear-stats', 'gear-chart-card', 'gear-records-card']);
    expect(count(render('berserker ring'), 'Not seen in use for 37 days')).toBe(1);
  });

  it('has the figures, each saying what it is of', () => {
    expect(figures(render('ghrazi rapier'))).toEqual({
      'Worth now': ['100M', 'Estimate, prices from 2 min ago'], 'You paid': ['98M', 'My Trades'], 'Since bought': ['+2M +2%', 'Estimate, before tax'], '30 days': ['0 0%', 'Market price'],
    });
    expect(figures(render('dragon claws'))).toEqual({
      'Worth now': ['80M', '40M each. Estimate, prices from 2 min ago'], 'You paid': ['50M', 'Known for 1 of 2'], 'Since bought': ['-10M -20%', 'Estimate for 1 of 2, before tax'], '30 days': ['0 0%', 'Market price, for all 2'],
    });
    expect(figures(render('dragon claws', { access: 'free' }))).not.toHaveProperty('30 days');
    expect(figures(render('ghrazi rapier', { access: 'free' }))).toMatchObject({ 'You paid': ['Unknown', 'Recorded in My Trades'] });
  });

  it('say of the change since bought why it is not known, and ask for no price that was refused or cannot be given', () => {
    const bought = (key, over) => figures(render(key, over))['Since bought'];
    expect(figures(render('dragon scimitar'))['You paid']).toEqual(['Not bought', 'You said so']);
    expect(bought('dragon scimitar')).toEqual(['Unknown', "You didn't buy it"]);
    // Nobody trades the gloves, so no purchase of them can be written down.
    expect(bought('barrows gloves')).toEqual(['Unknown', 'Needs a market price']);
    expect(bought('abyssal whip', { latest: null, past: null })).toEqual(['Unknown', 'Needs a market price']);
    expect(bought('dragon pickaxe')).toEqual(['Unknown', 'Needs a purchase price']);
  });

  it('have the age of the prices under what it is worth, for everyone, marked as old from a day on', () => {
    const nine = { bank: { pricesAt: NOW - 9 * DAY } };
    for (const access of ['premium', 'free', 'ironman']) {
      expect(figures(render('abyssal whip', { access }))['Worth now'], access).toEqual(['1.5M', 'Estimate, prices from 2 min ago']);
      expect(render('abyssal whip', { access, ...nine }), access).toContain('<div class="stat-sub">Estimate, <span class="gear-age is-old">prices from 9 d ago</span></div>');
    }
    const priced = { ...prices, 11785: { low: 34 * M, high: 34 * M, lowTime: NOW / 1000, highTime: NOW / 1000 } };
    expect(figures(render('armadyl crossbow', { latest: priced }))['Price now']).toEqual(['34M', 'Prices from 2 min ago']);
    expect(figures(render('barrows gloves'))['Worth now']).toEqual(['Unknown', 'No market price is known']);
  });

  it('say of the prices of 30 days ago that they are on their way, or could not be had', () => {
    const month = (state) => figures(render('ghrazi rapier', { past: null, states: { month: state, needs: 'ready' } }))['30 days'];
    expect(month('waiting')).toEqual(['Loading', 'The prices of 30 days ago']);
    expect(month('failed')).toEqual(['Unknown', 'The old prices could not be loaded']);
  });

  it('have what selling some of it earned, where some was sold', () => {
    const earned = (cost) => figures(draw(with_('dragon arrow', { cost })))['Earned by selling'];
    expect(figures(render('ghrazi rapier'))).not.toHaveProperty('Earned by selling');
    expect(earned({ realized: 1_250_000, soldUnknown: 0 })).toEqual(['+1.25M', 'After tax']);
    expect(earned({ realized: -400_000, soldUnknown: 0 })).toEqual(['-400K', 'After tax']);
    expect(earned({ realized: 1_250_000, soldUnknown: 500 })).toEqual(['+1.25M', 'After tax. 500 more sold, cost unknown']);
    expect(earned({ realized: null, soldUnknown: 500 })).toEqual(['Unknown', '500 sold, cost unknown']);
    // Bought at 1,850 each: 2,000 and 500, of which 500 were sold for 2,000 each. The tax is 2%, 40 gp.
    const sold = { book: bookOf(['buy', ARROW, 2500, 1_850, ago(20)], ['sell', ARROW, 500, 2_000, ago(5)]) };
    expect(figures(render('dragon arrow', sold))['Earned by selling']).toEqual(['+55K', 'After tax']);
    expect(figures(render('dragon arrow', { ...sold, access: 'ironman' }))).not.toHaveProperty('Earned by selling');
  });

  // Two bought at 40M and 80M, one of them sold for 42M, and the other gone without a word: 42M less 840K of tax, against 60M.
  it('say beside what selling earned that the missing ones count in what it cost', () => {
    const earned = (...entries) => figures(render('dragon claws', { held: { bank: [[WHIP]], inventory: [], equipment: [] }, book: bookOf(...entries) }))['Earned by selling'];
    const both = [['buy', CLAWS, 1, 80 * M, ago(30)], ['buy', CLAWS, 1, 40 * M, ago(20)]];
    const MISSING = 'The cost is the average of all you bought, missing ones too';
    expect(earned(...both, ['sell', CLAWS, 1, 42 * M, ago(5)])).toEqual(['-18.8M', `After tax. ${MISSING}`]);
    expect(earned(...both, ['sell', CLAWS, 1, 42 * M, ago(5)], ['sell', CLAWS, 1, 42 * M, ago(4)])).toEqual(['-37.7M', 'After tax']);
    // Nothing was sold, so nothing was earned that could be put right.
    expect(earned(...both)).toBeUndefined();
    expect(figures(draw(with_('dragon arrow', { cost: { realized: 1_250_000, soldUnknown: 500, unaccounted: 3 } })))['Earned by selling']).toEqual(['+1.25M', `After tax. 500 more sold, cost unknown. ${MISSING}`]);
  });

  it('says what selling one brings, what buying it back costs and what that loses, and promises nothing', () => {
    expect(textOf(render('ghrazi rapier'), 'gear-sale')).toBe(
      'If you sell it now You get about 97M GE tax 1.98M Against what you paid -980K -1% Buying it back 101M Changing your mind costs 3.98M (3.9%) The last one sold 2 h ago. An estimate after tax, not a promise.',
    );
    expect(card(render('ghrazi rapier', { access: 'free' }), 'gear-sale')).toBeNull();
    expect(textOf(render('barrows gloves'), 'gear-sale')).toBe('');
  });

  it('says what a sale brings against what was paid, a gain in green and a loss in red however small, and nothing where that is not known', () => {
    const against = (sale) => card(draw(with_('ghrazi rapier', { sale })), 'gear-sale').match(/Against what you paid<\/span> <span class="gear-change ([\w-]+)"/)?.[1] ?? null;
    expect(against({ gain: { gp: 12_000_000, share: 0.12 } })).toBe('is-up');
    expect(against({ gain: { gp: -980_000, share: -0.01 } })).toBe('is-down');
    expect(against({ gain: { gp: -1_000, share: -0.00001 } })).toBe('is-down');
    expect(against({ gain: { gp: 0, share: 0 } })).toBe('is-flat');
    expect(against({ gain: null })).toBeNull();
    // The pickaxe has no purchase price.
    expect(textOf(render('dragon pickaxe'), 'gear-sale')).not.toContain('Against');
  });

  it('warns on every account when the bank is old, as the list does', () => {
    const OLD = '<div class="note-box">Your bank was last read 5 d ago. What you see may be out of date: open your bank in RuneLite.</div>';
    for (const access of ['premium', 'free', 'ironman']) {
      for (const key of ['dragon claws', 'dragon scimitar']) {
        expect(count(render(key, { access, readAgo: OLD_BANK }), OLD), `${access} ${key}`).toBe(1);
        expect(render(key, { access }), `${access} ${key}`).not.toContain('What you see may be out of date');
      }
    }
  });

  // Gear that is only there would else read as if GearScape were about to note its use.
  it('says on every account that RuneLite shows another save, with the way to correct a guess, as the list does', () => {
    const elsewhere = (access, otherSave, state) => {
      const page = gearPage('dragon claws', { access });
      return draw({ ...page, watch: { ...page.watch, otherSave } }, state);
    };
    for (const access of ['premium', 'free', 'ironman']) {
      expect(count(elsewhere(access, LEAGUE), 'RuneLite shows another save of Test Main, so nothing of it is counted here.'), access).toBe(1);
      expect(elsewhere(access, LEAGUE), access).not.toContain('gear-own-save');
      expect(elsewhere(access, TWO_NAMES), access).toContain('id="gear-own-save" data-action="gear-own-save"');
      expect(elsewhere(access, false), access).not.toContain('another save');
    }
    const refused = { gearProblem: { key: null, field: 'save', code: 'not-now' } };
    for (const otherSave of [TWO_NAMES, false]) expect(count(elsewhere('premium', otherSave, refused), 'role="alert"'), String(otherSave)).toBe(1);
    // How far the noting has come is said on the list alone.
    const page = gearPage('dragon claws', { settings: { ...PORTFOLIO_DEFAULTS, watch: false } });
    expect(draw(page)).not.toContain('gear-watch-line');
  });

  it('says of an old bank once that it is, in the notice and not in the assessment again', () => {
    const over = { readAgo: 9 * DAY };
    expect(gearPage('dragon claws', over).item.advice.missing).toContain('Your bank was last read 9 days ago.');
    expect(count(plain(render('dragon claws', over)), 'Your bank was last read')).toBe(1);
    expect(textOf(render('dragon claws', over), 'gear-short')).toContain('What GearScape does not know GearScape knows of no RuneLite setup with it.');
  });

  it('of an ironman has its value and its use alone', () => {
    const text = plain(render('abyssal whip', { access: 'ironman' }));
    expect(text).toContain('Worn now');
    expect(figures(render('abyssal whip', { access: 'ironman' }))).toEqual({ 'Worth now': ['1.5M', 'Estimate, prices from 2 min ago'] });
    expect(text.toLowerCase()).not.toMatch(/paid|bought|purchase|sell|sold|sale|premium|keep/);
  });
});

describe('its use', () => {
  it('keeps worn, brought to a fight and lying in the bank apart, with the days GearScape watched', () => {
    const whip = textOf(render('abyssal whip'), 'gear-use-card');
    expect(whip).toContain('Last worn Today');
    expect(whip).toContain('Days worn 21 of 41 watched');
    const rapier = textOf(render('ghrazi rapier'), 'gear-use-card');
    expect(rapier).toContain('Last worn Not seen yet');
    expect(rapier).toContain('Last in a fight Yesterday');
    expect(rapier).toContain('Days in a fight 13 of 41 with a fight');
    expect(rapier).toContain('First seen 2 Sep');
  });

  it('says on how many readings of the bank in a row it lay there', () => {
    const inBank = (use) => textOf(draw(withUse('berserker ring', use)), 'gear-use-card').match(/In your bank (.*?)(?= What needs it|$)/)?.[1] ?? null;
    expect(inBank({ bankedSince: ago(12), bankReads: 9 })).toBe('On all 9 days it was read since 30 Sep');
    expect(inBank({ bankedSince: ago(1), bankReads: 2 })).toBe('On both days it was read since 11 Oct');
    expect(inBank({ bankedSince: ago(1), bankReads: 1 })).toBe('When it was read on 11 Oct');
    // Worn or carried when the bank was last read, or never seen in it.
    expect(inBank({ bankedSince: null, bankReads: 0 })).toBeNull();
    expect(textOf(render('abyssal whip', { access: 'ironman' }), 'gear-use-card')).not.toContain('In your bank');
  });

  it('says in a whole sentence why it is not known', () => {
    const MADE_FOR = "It's made for the Wilderness, and GearScape doesn't look there.";
    expect(textOf(render('webweaver bow', { access: 'free' }), 'gear-use-card')).toContain(MADE_FOR);
    expect(textOf(render('abyssal whip', { use: null, unread: ['use'] }), 'gear-use-card')).toContain('GearScape could not read the days you used your gear.');
    // The assessment right above has it already, as its line or among what is missing; of two copies it speaks of the spare one.
    expect(count(plain(render('webweaver bow')), MADE_FOR)).toBe(1);
    const early = { use: useOf({ [RING]: { first: ago(3) } }) };
    expect(count(plain(render('berserker ring', early)), "It can't say more before")).toBe(1);
    expect(textOf(render('webweaver bow', { held: { bank: [[WEBWEAVER, 2]] } }), 'gear-use-card')).toContain(MADE_FOR);
  });

  it('names what needs it from this bank, the setups it is in and where GearScape did not look', () => {
    const rapier = textOf(render('ghrazi rapier'), 'gear-use-card');
    expect(rapier).toContain('Vorkath your focus');
    expect(rapier).toContain('Zulrah brought along');
    expect(rapier).toContain('Only bosses and Slayer are looked at, not the Wilderness, skilling, clues or quests.');
    expect(textOf(render('berserker ring'), 'gear-use-card')).toContain('What needs it Nothing GearScape checked would use it from your bank.');
  });

  it('names the RuneLite setups it is in once, here where there is no assessment that does', () => {
    const setups = [{ name: 'Barrows', ids: [GLOVES, RAPIER] }, { name: 'Zulrah', ids: [GLOVES] }];
    expect(textOf(render('barrows gloves', { setups }), 'gear-use-card')).toContain('In your RuneLite setups "Barrows", "Zulrah".');
    expect(textOf(render('ghrazi rapier', { setups }), 'gear-short')).toContain('It\'s in your RuneLite setup "Barrows".');
    expect(textOf(render('ghrazi rapier', { setups }), 'gear-use-card')).not.toContain('Barrows');
  });

  it('says while the needs are worked out, checked again, or could not be had', () => {
    const needs = (state, map = null) => textOf(render('berserker ring', { needs: map, states: { month: 'ready', needs: state } }), 'gear-use-card');
    expect(needs('waiting')).toContain('Working out which bosses need it.');
    expect(needs('renewing', new Map())).toContain('Checking again which bosses need it.');
    expect(needs('renewing', new Map())).not.toContain('Nothing GearScape checked');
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
    const says = (...entries) => textOf(render('dragon arrow', { book: bookOf(...entries) }), 'gear-records-card');
    expect(says(['buy', ARROW, 5000, 1_850, ago(20)])).toContain("By your records you should have 5,000, but GearScape sees 2,000. The newest ones count. What you have up for sale isn't counted.");
    // What was sold is not missing: 5,000 bought and 1,000 sold.
    expect(says(['buy', ARROW, 5000, 1_850, ago(20)], ['sell', ARROW, 1000, 2_000, ago(5)])).toContain('By your records you should have 4,000, but GearScape sees 2,000. The newest ones count.');
    expect(says(['buy', ARROW, 3000, 1_850, ago(20)], ['sell', ARROW, 1000, 2_000, ago(5)])).not.toContain('By your records');
    // Two bought and one sold, and none left.
    const gone = render('armadyl crossbow', { book: bookOf(['buy', 11785, 2, 30 * M, ago(80)], ['sell', 11785, 1, 34 * M, ago(12)]) });
    expect(textOf(gone, 'gear-records-card')).toContain("By your records you should have 1, but GearScape sees none. What you have up for sale isn't counted.");
    expect(textOf(render('dragon claws'), 'gear-records-card')).toContain('What you paid is known for 1 of 2.');
    expect(textOf(render('scythe of vitur', { access: 'free' }), 'gear-records-card')).toContain('You recorded this in My Trades. It counts here with premium.');
  });

  it('say of what was bought and is not in the bank yet why it does not count', () => {
    const says = (onTheWay, key = 'dragon arrow') => textOf(draw(with_(key, { cost: { onTheWay } })), 'gear-records-card');
    expect(says(500)).toContain("You bought 500 more that weren't in your bank when GearScape last read it, so they don't count here yet.");
    expect(says(1)).toContain("You bought 1 more that wasn't in your bank when GearScape last read it, so it doesn't count here yet.");
    expect(says(1, 'armadyl crossbow')).toContain("You bought 1 that wasn't in your bank when GearScape last read it, so it doesn't count here yet.");
    expect(says(0)).not.toContain('last read it');
    // 500 more stand in the Grand Exchange, bought today.
    const standing = { ...BOOK, offers: BOOK.offers.map((offer) => (offer.id === 'o2' ? { ...offer, id: 'o9', done: 500, spent: 900_000, at: NOW, lastAt: NOW, inSlot: true } : offer)), entries: bookOf(['buy', ARROW, 2000, 1_850, ago(6)]).entries };
    expect(textOf(render('dragon arrow', { book: standing }), 'gear-records-card')).toContain('You bought 500 more');
  });

  // One was sold before, and nobody knows what it had cost. The price typed after that is of the two that are there.
  it('give the price typed for what is there to that, not to what was sold before', () => {
    const sold = bookOf(['sell', CLAWS, 1, 45 * M, ago(22)]);
    const { book } = addEntry(sold, { side: 'buy', itemId: CLAWS, quantity: 2, price: 40 * M, day: null, ofOwned: 2 }, { now: NOW, id: 'e2' });
    const page = render('dragon claws', { book });
    expect(figures(page)['You paid']).toEqual(['80M', '40M each']);
    expect(figures(page)['Earned by selling']).toEqual(['Unknown', '1 sold, cost unknown']);
    expect(textOf(page, 'gear-records-card')).not.toMatch(/What you paid is known for|No purchase price yet|By your records/);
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

describe('what GearScape saw and is not sure of', () => {
  const SEEN = NOW - 5 * DAY;
  const NOT_CHECKED = "What GearScape saw in the Grand Exchange hasn't been checked against the game's own list yet.";
  // A whip for 2M in the first slot, which left it a minute after it was seen. What is different is told by `over`.
  const whipSeen = (id, since, over = {}) => ({ ...offerOf(WHIP, 1, 2 * M, TODAY), id, at: since, lastAt: since, inSlot: false, closedAt: since + MINUTE, ...over });
  const twice = (over) => [whipSeen('a', SEEN, over), whipSeen('b', SEEN + 2 * MINUTE, over)];
  const SOLD = { side: 'sell', listed: 3 * M, spent: 3 * M, tax: 60_000 };
  const running = (over) => [whipSeen('a', SEEN, { total: 3, state: 'running', ...over })];
  // The records with what the desk works out over the whole book. leftOut: when the player left the offer 'a' out.
  const inBook = (offers, { leftOut = null, entries = [] } = {}) => ({
    book: { ...bookOf(...entries), offers }, repeats: repeatsOf(offers, { leftOutAt: ({ id }) => (id === 'a' ? leftOut : null) }), twins: twinsOf(offers), chosen: new Map(),
  });
  // Each record as the page draws it: whether it is dimmed, what is said of it, whether that is a question, and its buttons with what they say of it.
  const drawn = (markup) => [...markup.matchAll(/<li class="gear-record([^"]*)">([\s\S]*?)<\/li>/g)].map(([, dimmed, row]) => {
    const [, asks, note] = row.match(/<div class="gear-record-note([^"]*)">([\s\S]*?)<\/div>/) ?? [null, '', null];
    const buttons = [...row.matchAll(/data-action="gear-count"[^>]*data-counted="(\w+)"[^>]*>([^<]*)</g)].map(([, as, label]) => [label, as]);
    return { isAside: dimmed === ' is-aside', isQuestion: asks === ' is-question', note: note === null ? null : plain(note), buttons };
  });
  const newest = (over) => drawn(render('abyssal whip', over))[0];
  const LEAVE_OUT = ['Leave out', 'no'];

  it.each([
    ['a purchase that may be there twice', inBook(twice()), 'May be there twice. Without it you paid 2M.', [LEAVE_OUT, ['Count both', 'yes']]],
    ['a sale that may be there twice', inBook(twice(SOLD), { entries: [['buy', WHIP, 3, 1 * M, ago(30)]] }), 'May be there twice. Without it you earned 1.94M.', [LEAVE_OUT, ['Count both', 'yes']]],
    ['one of which there is no sum', inBook(twice(SOLD)), 'May be there twice.', [LEAVE_OUT, ['Count both', 'yes']]],
    ['one that may be the one that was left out', inBook([whipSeen('a', SEEN - 30 * DAY, { counted: 'no' }), whipSeen('b', SEEN, { begun: false })], { leftOut: SEEN - 29 * DAY }), 'Is this the one you left out?', [LEAVE_OUT, ['Count it', 'yes']]],
    ['one near what was written down', inBook([whipSeen('a', SEEN)], { entries: [['buy', WHIP, 1, 2_300_000, ago(5)]] }), 'Is this the one you added?', [['Yes, count it once', 'no'], ['No, count both', 'yes']]],
  ])('asks about %s', (_what, over, note, buttons) => {
    expect(newest(over)).toEqual({ isAside: false, isQuestion: true, note, buttons });
  });

  it.each([
    ['a purchase', {}, 'More may have been bought after GearScape last looked.'],
    ['a sale', { ...SOLD, tax: 60_000 }, 'More may have been sold after GearScape last looked.'],
  ])('says of %s that was running when it was last seen that it may be short, and asks nothing', (_what, over, note) => {
    expect(newest(inBook(running(over)))).toEqual({ isAside: false, isQuestion: false, note, buttons: [LEAVE_OUT] });
    // One that is still in its slot goes on, and GearScape sees it.
    expect(newest(inBook(running({ ...over, inSlot: true, closedAt: null })))).toEqual({ isAside: false, isQuestion: false, note: null, buttons: [LEAVE_OUT] });
  });

  it('says of one it left out by itself why, dimmed, with the way back', () => {
    const [left, again] = twice();
    // The player left the first one out while it stood in its slot.
    expect(newest(inBook([{ ...left, counted: 'no' }, again], { leftOut: SEEN + MINUTE - 1 }))).toEqual({
      isAside: true, isQuestion: false, note: 'Left out because it looks like one you left out before. It may be a new one.', buttons: [['Count separately', 'yes']],
    });
  });

  it('says both of one that was written down too and may be short', () => {
    expect(newest(inBook(running({ done: 1 }), { entries: [['buy', WHIP, 1, 2 * M, ago(5)]] }))).toEqual({
      isAside: true, isQuestion: false, note: 'The same purchase as the one you added, counted once. More may have been bought after GearScape last looked.', buttons: [['Count separately', 'yes'], LEAVE_OUT],
    });
  });

  describe('of one that was written down too and may be there twice', () => {
    const SEPARATELY = ['Count separately', 'yes'];
    const SAME = 'The same purchase as the one you added, counted once.';
    const held = { bank: [[WHIP, 9]], inventory: [], equipment: [] };
    const typed = (quantity) => ({ entries: [['buy', WHIP, quantity, 2 * M, ago(5)]] });
    const threes = (first) => [whipSeen(first, SEEN), whipSeen('b', SEEN + 2 * MINUTE)].map((offer) => ({ ...offer, total: 3, done: 3, spent: 6 * M }));
    const ones = (first) => [whipSeen(first, SEEN), whipSeen('b', SEEN + 2 * MINUTE)];
    const beside = (offers, over) => ({ ...inBook(offers, over), held });

    // It is the second of the two that is asked about, whichever of them is taken for the one that was written down.
    it.each([
      ['in full, where the one before it counts beside that', beside(ones('z'), typed(1)), `${SAME} May be there twice. Without it you paid 2M.`],
      ['in full, where some of the one before it count beside that', beside(threes('z'), typed(4)), `${SAME} May be there twice. Without it you paid 8M.`],
      ['in part', beside(threes('a'), typed(4)), '1 of these are the same as the one you added. The other 2 count too. May be there twice. Without it you paid 8M.'],
    ])('it says both, and asks (%s)', (_what, over, note) => {
      expect(newest(over)).toEqual({ isAside: false, isQuestion: true, note, buttons: [SEPARATELY, LEAVE_OUT] });
    });

    it('asks nothing where the one before it is counted separately: there are two then in any case', () => {
      const [first, second] = ones('a');
      expect(newest(beside([{ ...first, counted: 'yes' }, second], typed(1)))).toEqual({ isAside: true, isQuestion: false, note: SAME, buttons: [SEPARATELY, LEAVE_OUT] });
    });

    it('says why it is dimmed also where all of them are asked about once', () => {
      const six = Array.from({ length: 6 }, (_, i) => whipSeen(`w${5 - i}`, SEEN + i * 2 * MINUTE));
      const markup = render('abyssal whip', beside(six, typed(1)));
      expect(plain(markup)).toContain('5 of these may be there twice.');
      expect(drawn(markup).slice(0, 2)).toEqual([
        { isAside: true, isQuestion: false, note: SAME, buttons: [SEPARATELY, LEAVE_OUT] }, { isAside: false, isQuestion: false, note: null, buttons: [LEAVE_OUT, ['Count both', 'yes']] },
      ]);
    });

    // Both are counted already, so to say so may never make more of them.
    it('"Count both" changes nothing of what was paid, wherever it stands', () => {
      const [first, second] = ones('a');
      const books = [
        [ones('a'), {}], [ones('a'), typed(1)], [ones('z'), typed(1)], [ones('a'), typed(2)], [threes('a'), {}], [threes('a'), typed(4)], [threes('z'), typed(4)],
        [[{ ...first, counted: 'yes' }, second], typed(1)], [[{ ...first, counted: 'yes' }, second], {}],
      ];
      const pageOf = (offers, over) => gearPage('abyssal whip', beside(offers, over));
      let pressed = 0;
      for (const [offers, over] of books) {
        const page = pageOf(offers, over);
        drawn(draw(page)).forEach(({ buttons }, i) => {
          if (!buttons.some(([label]) => label === 'Count both')) return;
          pressed += 1;
          const { id } = page.item.history[i];
          const after = pageOf(offers.map((offer) => (offer.id === id ? { ...offer, counted: 'yes' } : offer)), over);
          expect(after.item.cost.total, JSON.stringify([offers, over])).toBe(page.item.cost.total);
        });
      }
      expect(pressed).toBe(4);
    });
  });

  // It may be the one the player added, and the one they left out. What they wrote down goes first, since a "no" says there that it is counted once.
  it('asks first whether it is the one that was written down', () => {
    const offers = [whipSeen('a', SEEN - 30 * DAY, { counted: 'no' }), whipSeen('b', SEEN, { begun: false })];
    expect(newest(inBook(offers, { leftOut: SEEN - 29 * DAY, entries: [['buy', WHIP, 1, 2_300_000, ago(5)]] }))).toEqual({
      isAside: false, isQuestion: true, note: 'Is this the one you added?', buttons: [['Yes, count it once', 'no'], ['No, count both', 'yes']],
    });
  });

  it('asks no more once the player has answered', () => {
    const [first, second] = twice();
    for (const [counted, note] of [['yes', 'Counted separately.'], ['no', 'Left out.']]) {
      expect(newest(inBook([first, { ...second, counted }]))).toEqual({ isAside: counted === 'no', isQuestion: false, note, buttons: [['Undo', 'auto']] });
    }
    // Nor where they said in which market it was: that they know this record is an answer too.
    const later = inBook([whipSeen('a', SEEN - 30 * DAY, { counted: 'no' }), whipSeen('b', SEEN, { begun: false })], { leftOut: SEEN - 29 * DAY });
    for (const over of [inBook(twice()), later]) {
      expect(newest(over).isQuestion).toBe(true);
      expect(newest({ ...over, chosen: new Map([['b', 'b']]) })).toEqual({ isAside: false, isQuestion: false, note: null, buttons: [LEAVE_OUT] });
    }
  });

  it('thirty of the same are asked about once', () => {
    const many = (n) => inBook(Array.from({ length: n + 1 }, (_, i) => whipSeen(`w${i}`, SEEN + i * 2 * MINUTE)));
    const manyText = (n) => `${n} of these may be there twice. GearScape can't tell the same order given again from one it saw twice.`;
    const markup = render('abyssal whip', many(30));
    expect(count(plain(markup), 'may be there twice')).toBe(1);
    const [hint] = [...markup.matchAll(/<p class="gear-hint">([\s\S]*?)<\/p>/g)].map(([, text]) => plain(text)).filter((text) => text.includes('twice'));
    expect(hint).toBe(manyText(30));
    // It stands above the list, and every one of them can be answered.
    expect(markup.indexOf('30 of these may be there twice')).toBeLessThan(markup.indexOf('<ul class="gear-records">'));
    expect(drawn(markup)).toEqual([...Array(30).fill({ isAside: false, isQuestion: false, note: null, buttons: [LEAVE_OUT, ['Count both', 'yes']] }), { isAside: false, isQuestion: false, note: null, buttons: [LEAVE_OUT] }]);
    // Three are asked about one by one.
    expect(plain(render('abyssal whip', many(4)))).toContain(manyText(4));
    const three = render('abyssal whip', many(3));
    expect(plain(three)).not.toContain('of these may be there twice');
    expect(drawn(three).map(({ note, isQuestion }) => [note, isQuestion])).toEqual([...Array(3).fill(['May be there twice. Without it you paid 2M.', true]), [null, false]]);
  });

  it('says once that what it saw has not been checked', () => {
    const markup = render('abyssal whip', inBook(twice()));
    expect(count(plain(markup), NOT_CHECKED)).toBe(1);
    expect(markup.indexOf('been checked against')).toBeLessThan(markup.indexOf('<ul class="gear-records">'));
    expect(markup).toContain(`<p class="gear-hint">${NOT_CHECKED.replaceAll("'", '&#39;')}</p>`);
    // Also of what counts nowhere, as it was seen all the same.
    expect(count(plain(render('dragon arrow', withoutPrices())), NOT_CHECKED)).toBe(1);
    // What the player wrote down, here or in My Trades, was not seen by GearScape.
    expect(plain(render('abyssal whip'))).not.toContain('been checked');
    expect(plain(render('ghrazi rapier'))).not.toContain('been checked');
    expect(plain(render('dragon scimitar'))).not.toContain('been checked');
    expect(plain(render('abyssal whip', { ...inBook(twice()), access: 'ironman' }))).not.toContain('been checked');
  });

  it('says of what was just bought that it counts, and of what was sold out of a box that it was taken off', () => {
    const says = (item) => {
      const page = gearPage('dragon claws');
      return textOf(draw({ ...page, item: { ...page.item, ...item } }), 'gear-records-card');
    };
    expect(says({ counts: { bank: 1, exchange: 1 } })).toContain('1 of these you bought after GearScape last read your bank. It counts from the purchase, and your bank confirms it the next time you open it.');
    expect(says({ counts: { bank: 1, exchange: 2 } })).toContain('2 of these you bought after GearScape last read your bank. They count from the purchase, and your bank confirms them');
    const box = { units: 1, at: NOW - 2 * DAY, names: ['tackleBox'] };
    expect(says({ lessCopy: box })).toMatch(/GearScape last saw inside your tackle box on \d+ \w+\. You sold 1 since, so it is taken off\. Open it once in RuneLite to confirm\./);
    expect(says({ lessCopy: { ...box, units: 3, names: ['seedVault', 'something new'] } })).toMatch(/inside your seed vault and storage on .* You sold 3 since, so they are taken off\./);
    expect(says({})).not.toMatch(/last read your bank|last saw inside/);
  });

  it('says in the record of a sale what it earned after tax, and of how many of them where not all have a cost', () => {
    const says = (over) => {
      const page = gearPage('armadyl crossbow');
      const history = page.item.history.map((row) => (row.side === 'sell' ? { ...row, ...over } : row));
      return textOf(draw({ ...page, item: { ...page.item, history } }), 'gear-records-card');
    };
    expect(says({})).toMatch(/Sold 1 for 34M ?\. Earned \+3\.32M after tax/);
    expect(says({ earned: -500_000 })).toContain('Earned -500K after tax');
    expect(says({ quantity: 4, total: 136 * M, earnedOn: 3 })).toContain('Earned +3.32M after tax on 3 of them');
    expect(says({ earned: null, earnedOn: 0 })).not.toContain('Earned');
  });

  it('a player with nothing in doubt sees no note', () => {
    const own = PORTFOLIO_SAMPLES().filter((page) => page.item && !page.item.history.some(({ same, near }) => same !== null || near)).map((page) => draw(page));
    expect(own.length).toBeGreaterThan(5);
    for (const markup of own) {
      expect(markup).not.toContain('gear-record-note');
      expect(plain(markup)).not.toMatch(/twice|left out|last looked/i);
    }
    // Of the page with all gear only the list of purchases and sales says it, at the very ones.
    const [page, ...parts] = toString(bank.render(gearPage('abyssal whip', inBook(twice())), { now: NOW })).split('<section class="card gear-dealings">');
    const [list, ...rest] = parts.join('').split('</section>');
    expect(plain(page + rest.join(''))).not.toMatch(/twice|been checked/);
    expect(plain(list)).toContain('May be there twice.');
  });
});

describe('the form for a purchase or a sale', () => {
  const field = (markup, id) => markup.match(new RegExp(`<input [^>]*id="${id}"[^>]*>`))?.[0] ?? null;

  it('begins with a purchase of the copies whose price is not known', () => {
    const markup = render('dragon claws');
    expect(markup).toMatch(/id="gear-side-buy" data-action="gear-side" data-side="buy" aria-pressed="true"/);
    expect(field(markup, 'gear-quantity')).toContain('value="1"');
    expect(field(render('dragon arrow', { book: emptyBook() }), 'gear-quantity')).toContain('value="2000"');
    expect(field(markup, 'gear-day')).toContain('placeholder="5 Sep 2026"');
  });

  it('begins with a sale of one: how many have no price says nothing of how many were sold', () => {
    const sale = { gearDrafts: { 'dragon arrow': { side: 'sell' } } };
    expect(field(render('dragon arrow', { book: emptyBook() }, sale), 'gear-quantity')).toContain('value="1"');
  });

  // A date field of the browser says nothing of a day that is half typed, so the page could not give it back.
  it('has fields of text alone, which keep what is half typed when the page is drawn anew', () => {
    const markup = render('dragon claws', {}, { gearDrafts: { 'dragon claws': { quantity: '1,', price: '41.', day: '5 Se' } } });
    for (const [id, value] of [['gear-quantity', '1,'], ['gear-each', '41.'], ['gear-day', '5 Se']]) {
      expect(field(markup, id)).toContain('type="text"');
      expect(field(markup, id)).toContain(`value="${value}"`);
    }
  });

  it('keeps what was typed through a reload, and reads it back', () => {
    const gearDrafts = { 'dragon claws': { side: 'sell', quantity: '2', price: '41.5m', day: 'yesterday', undated: false } };
    const markup = render('dragon claws', {}, { gearDrafts });
    expect(field(markup, 'gear-each')).toContain('value="41.5m"');
    expect(field(markup, 'gear-day')).toContain('value="yesterday"');
    expect(plain(markup.match(/id="gear-read"[^>]*>([\s\S]*?)<\/span>/)[1])).toBe('Sold 2 for 41,500,000 gp each, 83M in all, on 11 Oct 2026');
    // What is typed for one item is not shown for another.
    expect(field(render('abyssal whip', {}, { gearDrafts }), 'gear-each')).toContain('value=""');
  });

  it('says at the field what is wrong with it', () => {
    const state = (field_, code) => ({ gearProblem: { key: 'dragon claws', field: field_, code } });
    const at = (markup, id) => markup.match(new RegExp(`<label class="gear-field">[^<]*<input [^>]*id="${id}"[\\s\\S]*?</label>`))[0];
    expect(plain(at(render('dragon claws', {}, state('quantity', 'bad-quantity')), 'gear-quantity'))).toContain('Type how many as a whole number of 1 or more.');
    const price = render('dragon claws', {}, state('price', 'bad-price'));
    expect(at(price, 'gear-each')).toContain('role="alert"');
    expect(count(price, '1.2m and 850k work too.')).toBe(1);
    expect(plain(at(render('dragon claws', {}, state('day', 'no-day')), 'gear-day'))).toContain("Type the day, or tick that you don't remember it.");
    expect(plain(at(render('dragon claws', {}, state('day', 'bad-day')), 'gear-day'))).toContain('Type the day like 5 Sep 2026.');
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

  it('marks no sale, and no purchase that was left out or stands in another record', () => {
    const marks = (book) => count(chart('abyssal whip', seriesOf(29, 1_200_000, 1_500_000), { book }), 'class="getrade-bought"');
    // One was written down, and seen in the Grand Exchange too.
    expect(marks(offered(1_210_000))).toBe(1);
    expect(marks(setCounted(offered(1_210_000), 'o1', 'no').book)).toBe(1);
    expect(marks(setCounted(offered(1_210_000), 'o1', 'yes').book)).toBe(2);
    expect(marks(bookOf(['buy', WHIP, 1, 1_200_000, ago(6)], ['sell', WHIP, 1, 1_300_000, ago(3)]))).toBe(1);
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
  it('has its reasons for and against and what is missing', () => {
    const markup = render('ghrazi rapier');
    const short = card(markup, 'gear-short');
    expect(plain(short)).toMatch(/^In short Keep You often bring it to a fight\./);
    expect(short).toContain('role="img" aria-label="For keeping it"');
    expect(card(render('berserker ring'), 'gear-short')).toContain('role="img" aria-label="Against keeping it"');
    const ring = textOf(render('berserker ring'), 'gear-short');
    expect(ring).toContain("In short Consider selling Not seen in use lately, and GearScape wouldn't pick it for any boss it checked.");
    expect(ring).toContain('What GearScape does not know GearScape knows of no RuneLite setup with it.');
    expect(textOf(render('dragon claws'), 'gear-short')).toContain('Review You can wear one. The other is worth 40M.');
    // What it brings and how its price moved speak for nothing, and stand in the figures above.
    expect(ring).not.toMatch(/after tax|before tax|30 days ago/);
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
    expect(figures(markup)).toEqual({ 'Price now': ['Unknown', 'No market price is known'], 'Earned by selling': ['+3.32M', 'After tax'] });
    expect(records(markup).map(plain).map((text) => text.slice(0, 40))).toEqual([expect.stringContaining('30 Sep Sold 1 for 34M'), expect.stringContaining('24 Jul Bought 1 for 30M')]);
    expect(markup).not.toContain('gear-keep');
    expect(card(markup, 'gear-short')).toBeNull();
  });

  it('says a loss as one, and that what a sale earned is unknown where the price paid is', () => {
    const earned = (...entries) => figures(render('armadyl crossbow', { book: bookOf(...entries) }))['Earned by selling'];
    // 34M less 680K of tax, against 40M.
    expect(earned(['buy', 11785, 1, 40 * M, ago(80)], ['sell', 11785, 1, 34 * M, ago(12)])).toEqual(['-6.68M', 'After tax']);
    expect(earned(['sell', 11785, 1, 34 * M, ago(12)])).toEqual(['Unknown', '1 sold, cost unknown']);
    expect(earned(['buy', 11785, 1, 40 * M, ago(80)])).toBeUndefined();
  });
});

it('takes a long name and the largest amounts', () => {
  const page = gearPage('dragon claws', { book: bookOf(['buy', CLAWS, 2, 2_147_483_647, ago(3)]) });
  const markup = toString(bank.render({ ...page, item: { ...page.item, name: `Dragon claws ${'of a very long name '.repeat(6)}` } }, { now: NOW, gear: 'dragon claws' }));
  expect(figures(markup)['You paid'][0]).toBe('4.29B');
  expect(figures(markup)['Since bought'][0]).toBe('-4.21B -98.1%');
});

describe('records of another market', () => {
  const notes = (markup) => [...card(markup, 'gear-records-card').matchAll(/<p class="gear-hint">([\s\S]*?)<\/p>/g)].map((match) => plain(match[1]));
  const whips = (...records) => ({ book: bookOf(...records.map((record) => ['buy', WHIP, 1, ...record])) });

  it('stand in the list with their market, dimmed, and a line says that they do not count', () => {
    const markup = render('abyssal whip', withAside(whips([900_000, ago(70)])));
    expect(records(markup).map(plain)).toEqual([`${shortDay(ago(60), TODAY)} Bought 1 for 1.2M You added it Remove`, `${shortDay(ago(70), TODAY)} Bought 1 for 900K You added it, Hardcore Worlds Remove`]);
    expect(markup).toContain(`<li class="gear-record is-aside"><span class="gear-record-day">${shortDay(ago(70), TODAY)}</span>`);
    expect(notes(markup)).toEqual(["1 of these isn't counted, because it wasn't in the main game."]);
    expect(figures(markup)['You paid']).toEqual(['1.2M', 'You added it']);
    expect(notes(render('abyssal whip', withAside(whips([900_000, ago(70)], [800_000, ago(71)]))))).toEqual(["2 of these aren't counted, because they weren't in the main game."]);
  });

  it('say so where nobody knows which market it was', () => {
    expect(notes(render('abyssal whip', withUnknown(whips([900_000, ago(70)]))))).toEqual(["GearScape doesn't know where you bought or sold this, so it isn't counted."]);
    expect(notes(render('abyssal whip', withUnknown(whips([900_000, ago(70)], [800_000, ago(71)]))))).toEqual(["GearScape doesn't know where you bought or sold 2 of these, so they aren't counted."]);
    expect(render('abyssal whip', withUnknown(whips([900_000, ago(70)])))).not.toContain('Hardcore Worlds');
  });

  it('have no button to leave them out or to count them, but what the player said can be taken back', () => {
    const seen = (counted) => ({ book: { ...bookOf(), offers: [{ ...offerOf(WHIP, 1, 900_000, ago(70)), inSlot: false, counted }] } });
    const row = (counted) => plain(records(render('abyssal whip', { ...withAside(seen(counted)), book: bookOf() }))[0]);
    expect(row('auto')).toBe(`${shortDay(ago(70), TODAY)} Bought 1 for 900K Seen in the Grand Exchange, Hardcore Worlds`);
    expect(row('no')).toBe(`${shortDay(ago(70), TODAY)} Bought 1 for 900K Seen in the Grand Exchange, Hardcore Worlds Left out. Undo`);
    expect(row('yes')).toBe(`${shortDay(ago(70), TODAY)} Bought 1 for 900K Seen in the Grand Exchange, Hardcore Worlds`);
  });

  it('are not the ones a record is asked to be the same as', () => {
    const near = { book: { ...bookOf(), offers: [{ ...offerOf(WHIP, 1, 1_400_000, ago(6)), inSlot: false }] }, trades: [tradeOf(WHIP, 1, 1_200_000, ago(6))] };
    const asked = (over) => plain(records(render('abyssal whip', { ...near, ...over })).find((row) => row.includes('Grand Exchange')));
    expect(asked()).toContain('Is this the one in My Trades?');
    expect(asked(withAside(whips([900_000, ago(70)])))).toContain('Is this the one in My Trades?');
  });

  describe('and the word of the player', () => {
    // It came from Hardcore Worlds, so a record can be of either.
    const MOVED = noPricesOf('main', { basis: 'player', canSay: ['hardcore', 'main'] });
    const buttons = (markup) => [...markup.matchAll(/<button [^>]*data-action="market-record"[^>]*>([^<]*)</g)]
      .map(([tag, label]) => [label, tag.match(/data-record="([^"]*)"/)[1], tag.match(/data-market="([^"]*)"/)[1], tag.match(/data-account="([^"]*)"/)?.[1]]);
    const unknown = (over) => render('abyssal whip', { ...withUnknown(whips([900_000, ago(70)]), { marketView: MOVED }), book: bookOf(), ...over });
    const account = gearPage('abyssal whip').accountId;

    it('can be given of one whose market nobody knows', () => {
      const [row] = records(unknown());
      expect(plain(row)).toBe(`${shortDay(ago(70), TODAY)} Bought 1 for 900K You added it Main game Hardcore Worlds Remove`);
      expect(buttons(row)).toEqual([['Main game', 'e1', 'main', account], ['Hardcore Worlds', 'e1', 'hardcore', account]]);
      expect(row).toContain('id="market-row-e1" tabindex="-1"');
      // The same two stand at many rows, so each says for a screen reader which record it is about.
      expect(row).toContain(`aria-label="Main game, the purchase of ${shortDay(ago(70), TODAY)}"`);
    });

    it('is asked of none that a character of one market has', () => {
      expect(buttons(unknown({ marketView: noPricesOf('main') }))).toEqual([]);
      expect(buttons(render('abyssal whip', { marketView: MOVED }))).toEqual([]);
      expect(buttons(render('abyssal whip', { ...withAside(whips([900_000, ago(70)])), marketView: MOVED }))).toEqual([]);
    });

    it('is said where it was given, and taken back under the record it was given of', () => {
      const [counted] = records(render('abyssal whip', { book: whips([900_000, ago(70)]).book, marketView: MOVED, chosen: new Map([['e1', 'e1']]) }));
      expect(plain(counted)).toBe(`${shortDay(ago(70), TODAY)} Bought 1 for 900K You added it You said so Take it back Remove`);
      expect(buttons(counted)).toEqual([['Take it back', 'e1', '', account]]);
      // An offer that a change of market cut in two is one row, and the word can lie at its second part.
      const [aside] = records(render('abyssal whip', { ...withAside(whips([900_000, ago(70)])), book: bookOf(), marketView: MOVED, chosen: new Map([['e1', 'rest']]) }));
      expect(buttons(aside)).toEqual([['Take it back', 'rest', '', account]]);
      expect(aside).toContain('id="market-row-rest"');
    });

    // What is said of a trade is said of all that was bought and sold in it.
    it('is given in My Trades for what was written down there', () => {
      const trades = { book: bookOf(), trades: [tradeOf(WHIP, 1, 900_000, ago(70))] };
      const [row] = records(render('abyssal whip', { ...withUnknown(trades, { marketView: MOVED }), book: bookOf(), trades: [] }));
      expect(plain(row)).toBe(`${shortDay(ago(70), TODAY)} Bought 1 for 900K My Trades You can say where this was in My Trades.`);
      expect(buttons(row)).toEqual([]);
      const [other] = records(render('abyssal whip', { ...withUnknown(trades, { marketView: noPricesOf('main') }), book: bookOf(), trades: [] }));
      expect(plain(other)).not.toContain('You can say');
    });

    it('is sent by the actions of the view', () => {
      expect(Object.keys(bank.actions)).toContain('market-record');
    });
  });

  it('are not there for a main that has none', () => {
    expect(notes(render('abyssal whip'))).toEqual([]);
    expect(render('abyssal whip')).not.toMatch(/Hardcore|main game|market-/);
  });
});

describe('an item of an account that gets no prices', () => {
  const parts = (markup) => [...markup.matchAll(/class="(?:card |stats-grid )(gear-[a-z-]+)"/g)].map((match) => match[1]);

  it.each(['premium', 'free'])('shows what was paid and no sum, for %s, and why', (access) => {
    const markup = render('abyssal whip', withoutPrices('hardcore', { access }));
    expect(parts(markup)).toEqual(['gear-head', 'gear-use-card', 'gear-records-card']);
    expect(records(markup).map(plain)).toEqual([`${shortDay(ago(60), TODAY)} Bought 1 for 1.2M You added it Remove`]);
    expect(markup).not.toContain('is-aside');
    const text = plain(markup);
    expect(text).toContain('GearScape has no prices for Hardcore Worlds yet. Those of the main game would be wrong for Test Main.');
    for (const word of ['could not read', 'market price', 'What needs it', 'Premium adds', "isn't counted", 'No purchase price yet', 'In short']) expect(text, word).not.toContain(word);
  });

  it('says of each record its market where that is not the one of now', () => {
    const file = playsIn(NOW, ['main'], ['hardcore', NOW - 30 * DAY]);
    const book = bookOf(['buy', WHIP, 1, 1_200_000, ago(60)], ['buy', WHIP, 1, 900_000, ago(6)]);
    const aside = asideRows(file, { entries: book.entries, offers: [], trades: [] }, { bankAt: null });
    expect(records(render('abyssal whip', withoutPrices('hardcore', { aside }))).map(plain)).toEqual([`${shortDay(ago(6), TODAY)} Bought 1 for 900K You added it Remove`, `${shortDay(ago(60), TODAY)} Bought 1 for 1.2M You added it, Main game Remove`]);
  });

  it('asks where the character plays on the page of an item too, once', () => {
    const markup = render('abyssal whip', withoutPrices('unknown'));
    expect(count(markup, 'id="market-box"')).toBe(1);
    expect(plain(markup)).toContain('Where does Test Main play?');
    expect(plain(render('abyssal whip', undefined, { marketProblem: 'saved' }))).toContain('Saved. You can change it on the Account page.');
  });

  it('can be kept, noted as a drop, and have a purchase written down', () => {
    const scimitar = render('dragon scimitar', withoutPrices());
    expect(scimitar).toContain('id="gear-keep"');
    expect(plain(scimitar)).toContain("You said you didn't buy this. Undo");
    expect(scimitar).toContain('data-action="gear-record"');
    const pickaxe = render('dragon pickaxe', withoutPrices());
    expect(pickaxe).toContain('id="gear-mark-drop"');
    // One that has a purchase is not asked how it came.
    expect(render('abyssal whip', withoutPrices())).not.toContain('id="gear-mark-drop"');
    // Where the marks cannot be read, none can be changed.
    const unread = render('dragon scimitar', withoutPrices('hardcore', { book: null, unread: ['book'] }));
    expect(unread).not.toContain('id="gear-keep"');
    expect(plain(unread)).toContain('GearScape could not read your purchases and marks.');
  });

  it('is asked for where an ironman plays as well', () => {
    const markup = render('abyssal whip', withoutPrices('unknown', { access: 'ironman' }));
    expect(parts(markup)).toEqual(['gear-head', 'gear-use-card']);
    expect(markup).toContain('id="market-box"');
  });
});
