// The Bank view as the portfolio of an account: what the list says of what gear cost, how its price moved and whether it is
// used, for whom, and what stands there while something is not known. The bank itself is in bank.test.js, the page of one
// item in bankItem.test.js, and what the controls do in bankActions.test.js.
import { describe, expect, it } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import bank from '../../../src/renderer/views/bank.js';
import { emptyBook } from '../../../src/shared/portfolio/book.js';
import { PORTFOLIO_DEFAULTS } from '../../../src/shared/portfolio/settings.js';
import { emptyUse } from '../../../src/shared/portfolio/use.js';
import { bookOf } from '../../shared/portfolio/data.js';
import { DAY, NOW, count } from './samples.js';
import { CLAWS, FISH, LEAGUE, M, OLD_BANK, RAPIER, RING, SCIMITAR, TODAY, TWO_NAMES, WHIP, ago, gearView, useOf, withAside, withoutPrices } from './portfolioSamples.js';

const render = (view, state = {}) => toString(bank.render(view, { now: NOW, ...state }));
const plain = (markup) => markup.replace(/<span class="item-initials"[^>]*>[^<]*<\/span>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&gt;', '>').replace(/\s+/g, ' ').replace(/ ([,.])/g, '$1').trim();
// The card of an item, as markup and as the text on it.
const cardOf = (markup, key) => markup.split('<div class="gear-slot item-card"').slice(1).find((card) => card.includes(`data-key="${key}"`)).split('<section class="bank-slot">')[0];
const linesOf = (card) => [...card.matchAll(/<div class="gear-line">([\s\S]*?)<\/div>/g)].map((match) => plain(match[1]));
const useOn = (card) => plain(card.match(/<div class="gear-use"[^>]*>([\s\S]*?)<\/div>/)[1]);
const paidLine = (markup) => plain(markup.match(/<p class="gear-paid">([\s\S]*?)<\/p>/)?.[1] ?? '');
// A figure under the total: its number and what stands under it.
const figure = (markup, label) => {
  const found = markup.match(new RegExp(`<span class="gear-figure-label">${label}</span><span class="gear-figure-val[^"]*">([\\s\\S]*?)</span><span class="gear-figure-sub">([\\s\\S]*?)</span></`));
  return found === null ? null : [plain(found[1]), plain(found[2])];
};
const nothingNoted = { use: useOf({}, { days: [TODAY], fights: [], bankDays: [TODAY] }) };
const nothingWritten = { book: emptyBook(), trades: [] };

describe('a plugin that is missing', () => {
  const PLUGIN = 'Install the Account Data Exporter plugin in RuneLite to include them.';
  const unseen = { use: useOf({}, { days: [], fights: [], bankDays: [] }) };

  it('is asked for once, for what is worn and for what is used', () => {
    const text = plain(render(gearView({ held: { bank: [[WHIP]] }, ...unseen })));
    expect(text).toContain(`${PLUGIN} It also shows GearScape which gear you use.`);
    expect(text.match(/Account Data Exporter/g)).toHaveLength(1);
  });

  it('is not said to be missing from the noting where that is turned off', () => {
    const text = plain(render(gearView({ held: { bank: [[WHIP]] }, ...unseen, settings: { ...PORTFOLIO_DEFAULTS, watch: false } })));
    expect(text).toContain(PLUGIN);
    expect(text).not.toContain('It also shows');
    expect(text).toContain('Noting which gear you use is turned off.');
  });
});

describe('a card', () => {
  const premium = render(gearView());
  const free = render(gearView({ access: 'free' }));

  it('says without being opened what it is worth, what was paid, how it moved and whether it is used', () => {
    const whip = cardOf(premium, 'abyssal whip');
    expect(whip).toContain('<span class="gs-price" title="1,500,000 gp">1.5M</span>');
    expect(linesOf(whip)).toEqual(['Paid 1.2M', 'Since bought +300K +25%', '30 days -500K -25%']);
    expect(useOn(whip)).toBe('Worn now');
  });

  it('opens its item from anywhere on it, with the pointer as with the button of its name', () => {
    expect(premium).toContain('<div class="gear-slot item-card" data-action="gear-open" data-key="abyssal whip">');
    expect(cardOf(premium, 'abyssal whip')).toContain('<button type="button" class="gear-name" id="gear-abyssal-whip" data-action="gear-open" data-key="abyssal whip"');
  });

  it('has the line of 30 days with premium alone, and no word there that it is missing', () => {
    expect(linesOf(cardOf(free, 'abyssal whip'))).toEqual(['Paid 1.2M', 'Since bought +300K +25%']);
    expect(cardOf(free, 'abyssal whip').toLowerCase()).not.toMatch(/premium|unlock|paid version/);
    expect(cardOf(free, 'abyssal whip')).not.toContain('30 days');
  });

  it('says of how many copies the price is known, and counts the 30 days for all of them', () => {
    expect(linesOf(cardOf(premium, 'dragon claws'))).toEqual(['Paid Known for 1 of 2', 'Since bought -10M -20%', '30 days 0 0%']);
    expect(cardOf(premium, 'dragon claws')).toContain('title="50,000,000 gp for 1 of 2"');
    const arrows = cardOf(premium, 'dragon arrow');
    expect(arrows).toContain('<span class="gs-price" title="4,000,000 gp">4M</span> <span class="gs-each" title="2,000 gp each">2K each</span>');
    expect(linesOf(arrows)[0]).toBe('Paid 1.85K each');
  });

  it('says for what reason no price is known, and never 0', () => {
    expect(linesOf(cardOf(premium, 'dragon scimitar'))).toEqual(['Paid Not bought', 'Since bought Unknown', '30 days 0 0%']);
    expect(linesOf(cardOf(premium, 'dragon pickaxe'))[0]).toBe('Paid No purchase price');
    expect(linesOf(cardOf(free, 'scythe of vitur'))[0]).toBe('Paid Recorded in My Trades');
    const unread = render(gearView({ book: null, unread: ['book'] }));
    expect(linesOf(cardOf(unread, 'abyssal whip')).slice(0, 2)).toEqual(['Paid Unknown', 'Since bought Unknown']);
  });

  it('has one quiet line in place of three for gear nobody can buy', () => {
    const gloves = cardOf(premium, 'barrows gloves');
    expect(linesOf(gloves)).toEqual(['No market price']);
    expect(gloves).toContain('title="No price is known for this item">\u2014</span>');
    // While no price is there at all that is no property of the gear.
    expect(linesOf(cardOf(render(gearView({ latest: null, past: null })), 'barrows gloves'))).toEqual(['Paid No purchase price', 'Since bought Unknown', '30 days Unknown']);
  });

  it('says of the prices of 30 days ago that they are on their way, or that they are not known', () => {
    const view = (month) => render(gearView({ past: null, states: { month, needs: 'ready' } }));
    expect(linesOf(cardOf(view('waiting'), 'abyssal whip'))[2]).toBe('30 days Loading');
    expect(linesOf(cardOf(view('failed'), 'abyssal whip'))[2]).toBe('30 days Unknown');
  });

  it('has a badge for a review and for a sale to consider, and for nothing else', () => {
    expect(cardOf(premium, 'dragon claws')).toContain('<span class="badge badge-orange">Review</span>');
    expect(cardOf(premium, 'berserker ring')).toContain('<span class="badge badge-gold">Consider selling</span>');
    for (const key of ['abyssal whip', 'ghrazi rapier', 'webweaver bow', 'dragon arrow']) expect(cardOf(premium, key), key).not.toContain('class="badge');
    expect(free).not.toMatch(/>Review<|>Consider selling</);
    // Without what the bosses need all of it would be up for a review, so nothing is.
    for (const needs of ['waiting', 'renewing', 'failed']) {
      const view = gearView({ needs: needs === 'renewing' ? new Map() : null, states: { month: 'ready', needs } });
      expect(render(view), needs).not.toMatch(/>Review<|>Consider selling</);
    }
  });

  it('is opened by its name, which has an id of its own', () => {
    expect(cardOf(premium, 'abyssal whip')).toContain('<button type="button" class="gear-name" id="gear-abyssal-whip" data-action="gear-open" data-key="abyssal whip" title="Abyssal whip">Abyssal whip</button>');
  });
});

describe('the top of the page', () => {
  // Paid: 1.2M, 50M, 450M, 98M, 1.9M and 3.7M. Worth: 1.5M, 40M, 500M, 100M, 2M and 4M.
  it('keeps what was paid, what it is worth and the change together, with the number of items they are of', () => {
    expect(paidLine(render(gearView()))).toBe('You paid 605M for 6 items. They are worth about 648M now. +42.7M +7.1%, an estimate before tax.');
  });

  // What was paid and what a sale earned are facts, and stand there as they are.
  it('calls an estimate what comes from the market prices, and nothing else', () => {
    for (const access of ['premium', 'free', 'ironman']) expect(plain(render(gearView({ access })))).toContain('An estimate: GP plus gear at wiki prices.');
    expect(figure(render(gearView()), 'Earned by selling')).toEqual(['+3.32M', 'After tax']);
    expect(plain(render(gearView(), { gearFilter: 'missing' }))).toContain('Webweaver bow Worth about 30M now');
  });

  it('says so where there are no prices, or nothing was written down yet', () => {
    expect(paidLine(render(gearView({ latest: null, past: null })))).toBe("You paid 605M for 6 items. What they are worth now isn't known without prices.");
    const none = render(gearView(nothingWritten));
    expect(paidLine(none)).toBe('No purchase prices yet. GearScape writes down what you buy from now on. You can add what you paid before.');
    expect(none).toContain('id="gear-add-prices" data-action="gear-filter" data-filter="missing"');
    expect(paidLine(render(gearView({ book: null, unread: ['book'] })))).toBe('');
  });

  it('has the figures, those with a filter as a button to it', () => {
    const markup = render(gearView());
    expect(figure(markup, 'Earned by selling')).toEqual(['+3.32M', 'After tax']);
    expect(figure(markup, 'Worn at last sync')).toEqual(['1', 'Read 2 min ago']);
    expect(figure(markup, 'Not seen in use')).toEqual(['2', 'Worth 1M or more']);
    expect(figure(markup, 'No purchase price')).toEqual(['2', 'Worth 1M or more']);
    for (const filter of ['idle', 'missing']) expect(markup).toContain(`<button type="button" class="gear-figure" id="gear-figure-${filter}" data-action="gear-filter" data-filter="${filter}">`);
  });

  it('leaves out what was earned while nothing was sold', () => {
    expect(figure(render(gearView(nothingWritten)), 'Earned by selling')).toBeNull();
  });

  it('says "Unknown" and why, never 0, for a figure that cannot be worked out', () => {
    expect(figure(render(gearView(nothingNoted)), 'Not seen in use')).toEqual(['Unknown', 'From 11 Nov']);
    expect(figure(render(gearView({ settings: { ...PORTFOLIO_DEFAULTS, watch: false } })), 'Not seen in use')).toEqual(['Unknown', 'Noting is turned off']);
    expect(figure(render(gearView({ use: null, unread: ['use'] })), 'Not seen in use')).toEqual(['Unknown', 'It could not be read']);
    expect(figure(render(gearView({ held: { bank: [[WHIP]] } })), 'Worn at last sync')).toEqual(['Unknown', 'Worn gear was never read']);
    expect(figure(render(gearView({ trades: null, unread: ['trades'] })), 'No purchase price')).toEqual(['Unknown', 'My Trades could not be read']);
    expect(figure(render(gearView({ latest: null, past: null })), 'No purchase price')).toEqual(['Unknown', 'There are no prices yet']);
  });

  it('has the age of the bank beside, and warns when that is over three days', () => {
    const fresh = render(gearView());
    expect(fresh).toContain('<span class="gear-age">Bank read 3 h ago</span>');
    expect(fresh).not.toContain('What you see may be out of date');
    expect(render(gearView({ readAgo: 3 * DAY }))).not.toContain('What you see may be out of date');
    expect(render(gearView({ readAgo: 4 * DAY }))).toContain('Your bank was last read 4 d ago. What you see may be out of date');
    const old = render(gearView({ readAgo: OLD_BANK }));
    expect(old).toContain('<span class="gear-age is-old">Bank read 5 d ago</span>');
    expect(old).toContain('<div class="note-box">Your bank was last read 5 d ago. What you see may be out of date: open your bank in RuneLite.</div>');
  });

  it('says of an old bank in two places that it is, and not in a third', () => {
    const chip = '<span class="chip-label">Bank</span>';
    expect(count(render(gearView({ readAgo: 2 * DAY })), chip)).toBe(1);
    expect(render(gearView({ readAgo: OLD_BANK }))).not.toContain(chip);
    expect(count(render(gearView({ readAgo: OLD_BANK })), '5 d ago')).toBe(2);
    // The chips of what else is old stay.
    const view = gearView({ readAgo: OLD_BANK });
    const sources = [...view.bank.sources, { section: 'storage', source: 'exporter', at: NOW - 4 * DAY }];
    expect(render({ ...view, bank: { ...view.bank, sources } })).toContain('<div class="chip-row"><span class="chip chip-old"><span class="chip-label">Storage</span>');
  });

  it('has the age of the prices beside that of the bank, for everyone, marked as old from a day on', () => {
    const ages = (over) => [...render(gearView(over)).matchAll(/<span class="gear-age( is-old)?">([^<]*)<\/span>/g)].map(([, old, text]) => [text, old !== undefined]);
    for (const access of ['premium', 'free', 'ironman']) expect(ages({ access }), access).toEqual([['Bank read 3 h ago', false], ['Prices from 2 min ago', false]]);
    expect(ages({ bank: { pricesAt: NOW - DAY } })[1]).toEqual(['Prices from 1 d ago', false]);
    expect(ages({ bank: { pricesAt: NOW - 9 * DAY } })[1]).toEqual(['Prices from 9 d ago', true]);
    // Without any there is no age, and a notice says so.
    expect(ages({ latest: null, past: null })).toEqual([['Bank read 3 h ago', false]]);
    // Prices are there without a bank too, for what is worn.
    const worn = gearView({ held: { equipment: [[WHIP]] } });
    expect(render(worn)).toContain('<span class="gear-age">Prices from 2 min ago</span>');
  });

  it('dates a bank of Quest Helper by when it changed, as that is all there is to know', () => {
    const view = gearView({ readAgo: OLD_BANK });
    const bankOf = { ...view.bank, sources: view.bank.sources.map((source) => (source.section === 'bank' ? { ...source, source: 'questhelper' } : source)) };
    expect(render({ ...view, bank: bankOf })).toContain('<span class="gear-age is-old">Bank changed 5 d ago</span>');
  });

  it('names what could not be read and what that leaves unknown', () => {
    const text = (over) => plain(render(gearView(over)));
    expect(text({ book: null, unread: ['book'] })).toContain('GearScape could not read your purchases and marks, so what you paid is unknown and there is nothing under Worth a look.');
    expect(text({ use: null, unread: ['use'] })).toContain('GearScape could not read the days you used your gear, so its use is unknown.');
    expect(text({ trades: null, unread: ['trades'] })).toContain('GearScape could not read My Trades, so purchases recorded there are missing.');
  });

  it('says what is still being worked out, and what could not be', () => {
    const status = (month, needs) => plain(render(gearView({ past: null, needs: null, states: { month, needs } })).match(/<p class="gear-status" role="status">([\s\S]*?)<\/p>/)?.[1] ?? '');
    expect(status('ready', 'ready')).toBe('');
    expect(status('waiting', 'waiting')).toBe('Loading the prices of 30 days ago. Working out which bosses need your gear.');
    expect(status('failed', 'renewing')).toBe('The prices of 30 days ago could not be loaded. Checking again which bosses need your gear.');
    expect(status('ready', 'failed')).toBe("It could not be worked out which bosses need your gear, so there is nothing under Worth a look.");
  });

  // The page while RuneLite shows another save of this name, or none that GearScape takes for one.
  const elsewhere = (otherSave, state) => {
    const view = gearView(nothingNoted);
    return render({ ...view, watch: { ...view.watch, otherSave } }, state);
  };

  it('says once, in a box and in place of how far the noting has come, that RuneLite shows another save of this character', () => {
    const markup = elsewhere(LEAGUE);
    expect(count(markup, 'RuneLite shows another save of Test Main, so nothing of it is counted here.</span></div>')).toBe(1);
    expect(plain(markup)).not.toContain('GearScape started noting');
    expect(plain(elsewhere(false))).toContain('GearScape started noting');
    expect(elsewhere(false)).not.toContain('another save');
  });

  // Purchases are written down there no more than use is.
  it('says it also where the noting of use is off', () => {
    const view = gearView({ settings: { ...PORTFOLIO_DEFAULTS, watch: false } });
    const markup = render({ ...view, watch: { ...view.watch, otherSave: LEAGUE } });
    expect(markup).toContain('RuneLite shows another save of Test Main');
    expect(markup).not.toContain('id="gear-watch-on"');
    expect(render(view)).toContain('id="gear-watch-on"');
  });

  // It is not known by then whether anything of that save is worn or carried.
  it('asks for no plugin meanwhile', () => {
    const view = gearView({ use: emptyUse(), leftOut: null, held: { bank: [[WHIP]] } });
    const shown = (otherSave) => render({ ...view, watch: { ...view.watch, otherSave } });
    expect(shown(false)).toContain('It also shows GearScape which gear you use.');
    expect(shown(LEAGUE)).not.toContain('It also shows GearScape');
    expect(shown(LEAGUE)).toContain('RuneLite shows another save of Test Main');
  });

  it('lets the player say that it is their own save where only they can tell', () => {
    const button = '<button type="button" class="btn btn-sm" id="gear-own-save" data-action="gear-own-save">This is my own save</button>';
    expect(elsewhere(TWO_NAMES)).toContain(button);
    for (const otherSave of [LEAGUE, false]) expect(elsewhere(otherSave)).not.toContain('gear-own-save');
  });

  it('says beside that button that it could not be done, and still says it when the notice is gone', () => {
    const state = { gearProblem: { key: null, field: 'save', code: 'not-now' } };
    const REFUSED = '<span class="form-error" role="alert">That can&#39;t be changed right now. Log in with RuneLite open, then try again.</span>';
    expect(elsewhere(TWO_NAMES, state)).toContain(`This is my own save</button>${REFUSED}</div>`);
    expect(elsewhere(false, state)).toContain(REFUSED);
    expect(count(elsewhere(TWO_NAMES, state), 'role="alert"')).toBe(1);
  });

  it('has the line on the recording, with the way to turn it on', () => {
    expect(render(gearView())).not.toContain('gear-watch-line');
    expect(plain(render(gearView(nothingNoted)))).toContain('GearScape started noting which days you use your gear today. From 11 Nov');
    expect(render(gearView({ settings: { ...PORTFOLIO_DEFAULTS, watch: false } }))).toContain('id="gear-watch-on" data-action="gear-watch-on"');
  });
});

describe('worth a look', () => {
  const rows = (markup) => [...markup.matchAll(/<li class="gear-look-row">([\s\S]*?)<\/li>/g)].map((match) => plain(match[1]));

  it('names the gear with its reason, its badge and its value, the way to it by its name', () => {
    const markup = render(gearView());
    expect(rows(markup)).toEqual([
      "Berserker ring Consider selling Not seen in use lately, and GearScape wouldn't pick it for any boss it checked. 2M",
      'Dragon claws × 2 Review You can wear one. The other is worth 40M. 80M',
    ]);
    expect(markup).toContain('id="gear-look-dragon-claws" data-action="gear-open" data-key="dragon claws" data-from="look"');
  });

  it('has without premium the valuable gear that was not seen in use, with no advice to sell', () => {
    expect(rows(render(gearView({ access: 'free' })))).toEqual([
      'Dragon claws × 2 Last seen with you in a fight on 6 Sep 2026. 80M',
      'Berserker ring Not seen in use on any of the 38 days GearScape watched since 5 Sep 2026. 2M',
    ]);
  });

  it('is left out when there is nothing, and leads to all of it when there is more than it shows', () => {
    expect(render(gearView({ access: 'ironman' }))).not.toContain('gear-look');
    const held = { bank: [[CLAWS, 2], [RING, 2], [SCIMITAR, 30], [WHIP, 2], [22324, 2], [11920, 2]], inventory: [], equipment: [] };
    const markup = render(gearView({ held }));
    expect(rows(markup)).toHaveLength(5);
    expect(markup).toMatch(/<button [^>]*id="gear-look-all" data-action="gear-filter" data-filter="look"[^>]*>Show all 6<\/button>/);
  });
});

describe('the filters over the list', () => {
  const pressed = (markup) => [...markup.matchAll(/data-action="gear-filter" data-filter="(\w+)" aria-pressed="true"/g)].map((match) => match[1]);
  const pill = (markup, filter) => plain(markup.match(new RegExp(`<button [^>]*id="gear-filter-${filter}"[^>]*>([\\s\\S]*?)</button>`))[1]);

  it('have how many they show, where that is known', () => {
    const markup = render(gearView());
    expect(pill(markup, 'all')).toBe('All 10');
    expect(pill(markup, 'idle')).toBe('Not seen in use 2');
    expect(pill(markup, 'down')).toBe('Price down, 30 days 1');
    expect(pill(render(gearView(nothingNoted)), 'idle')).toBe('Not seen in use');
    expect(pill(render(gearView({ access: 'free', ...nothingNoted })), 'look')).toBe('Worth a look');
    expect(pill(render(gearView({ access: 'free', latest: null, past: null })), 'down')).toBe('Price down since bought');
    expect(pressed(markup)).toEqual(['all']);
  });

  it('show one flat list, and say why it is empty', () => {
    const markup = render(gearView(), { gearFilter: 'high' });
    expect(pressed(markup)).toEqual(['high']);
    expect(markup).not.toContain('class="slot-title"');
    expect(count(markup, 'class="gear-slot item-card"')).toBe(8);
    const empty = render(gearView(nothingNoted), { gearFilter: 'idle' });
    expect(empty).toContain("GearScape can&#39;t tell yet: from 11 Nov.");
    expect(count(empty, 'class="gear-slot item-card"')).toBe(0);
  });

  it('go with a search', () => {
    expect(count(render(gearView(), { gearFilter: 'high', filter: 'dragon' }), 'class="gear-slot item-card"')).toBe(3);
    expect(render(gearView(), { gearFilter: 'idle', filter: 'godsword' })).toContain('No gear matches');
  });
});

describe('adding purchase prices', () => {
  it('asks for one item at a time, the dearest first, and says how many follow', () => {
    const markup = render(gearView(), { gearFilter: 'missing' });
    const panel = plain(markup.match(/<section class="card gear-add">([\s\S]*?)<\/section>/)[1]);
    expect(panel).toContain('Add purchase prices');
    expect(panel).toContain('Webweaver bow');
    expect(panel).toContain('1 more after this one');
    expect(markup).toMatch(/<input type="text"[^>]*id="gear-price" data-input="gear-price" data-enter="gear-price-save"/);
    expect(render(gearView())).not.toContain('gear-add"');
  });

  it('keeps what was typed for the item it was typed for, with what is wrong with it beside it', () => {
    const state = { gearFilter: 'missing', priceDraft: { key: 'dragon pickaxe', text: '3 mil' }, gearProblem: { key: 'dragon pickaxe', field: 'missing', code: 'bad-price' } };
    const markup = render(gearView(), state);
    const panel = markup.match(/<section class="card gear-add">([\s\S]*?)<\/section>/)[1];
    expect(panel).toContain('Dragon pickaxe');
    expect(panel).toContain('value="3 mil"');
    expect(plain(panel)).toContain('Type what one cost in gp, 1 or more.');
  });

  it('comes back at the end to what was skipped', () => {
    const panel = plain(render(gearView(), { gearFilter: 'missing', priceSkipped: ['webweaver bow'] }).match(/<section class="card gear-add">([\s\S]*?)<\/section>/)[1]);
    expect(panel).toContain('Dragon pickaxe');
    expect(panel).toContain('1 more after this one');
  });

  it('is not there when there is nothing to add, or the records cannot be read', () => {
    expect(render(gearView({ book: null, unread: ['book'] }), { gearFilter: 'missing' })).not.toContain('gear-add"');
    expect(render(gearView({ held: { bank: [[SCIMITAR]], inventory: [], equipment: [] } }), { gearFilter: 'missing' })).not.toContain('gear-add"');
  });
});

describe('what each account sees', () => {
  it('without premium one place says what premium adds', () => {
    const markup = render(gearView({ access: 'free' }));
    expect(count(markup, 'Unlock Gear Portfolio')).toBe(1);
    expect(count(markup.toLowerCase(), 'premium')).toBe(0);
    expect(render(gearView())).not.toContain('Unlock');
    expect(render(gearView({ access: 'ironman' }))).not.toContain('Unlock');
  });

  it('an ironman reads of value and use, and no word of cost, prices that moved or selling', () => {
    const markup = render(gearView({ access: 'ironman' }), { shared: { folds: { gearLimits: true, gearPast: true } } });
    expect(plain(markup).toLowerCase()).not.toMatch(/paid|bought|purchase|sell|sold|30 days(?! )|earned|since bought|price down|price up|tax|alert|premium/);
    expect(figure(markup, 'High value')).toEqual(['8', 'Worth 1M or more']);
    expect(figure(markup, 'Not seen in use')).toEqual(['2', 'Worth 1M or more']);
    expect(linesOf(cardOf(markup, 'abyssal whip'))).toEqual([]);
    expect(useOn(cardOf(markup, 'abyssal whip'))).toBe('Worn now');
    expect([...markup.matchAll(/id="bank-sort-(\w+)"/g)].map((match) => match[1])).toEqual(['value', 'name']);
    // What the state still holds of another account opens nothing here.
    expect(render(gearView({ access: 'ironman' }), { gearFilter: 'missing', sort: 'fall' })).toBe(render(gearView({ access: 'ironman' })));
  });
});

describe('what was bought and sold', () => {
  const rowsOf = (markup) => [...markup.matchAll(/<li class="gear-past-row gear-deal[^"]*">([\s\S]*?)<\/li>/g)].map((match) => plain(match[1]));
  const open = { shared: { folds: { gearDealings: true } } };
  const deals = (rows, count = rows.length) => ({ ...gearView(), dealings: { rows, count } });
  const sold = { ...gearView().dealings.rows.find(({ side }) => side === 'sell'), at: null, day: ago(1), quantity: 4, price: 2 * M, total: 8 * M, tax: 160_000 };

  it('stands there with the newest first, how many, for how much, the tax, when, and what each sale earned', () => {
    const rows = rowsOf(render(gearView({ book: FISH }), open));
    expect(rows[0]).toMatch(/^Shark 11 Oct 2026, \d\d:\d\d Selling 400 of 1,000 so far for 900 each, 360K in all\. Tax 7\.2K \+32\.8K Leave out$/);
    expect(rows[1]).toMatch(/^Shark 9 Oct 2026, \d\d:\d\d Bought 1,000 for 800 each, 800K in all Leave out$/);
    expect(rows.find((row) => row.startsWith('Armadyl crossbow') && row.includes('Sold'))).toMatch(/Sold 1 for 34M\s?\. Tax 680K \+3\.32M$/);
    expect(rows.find((row) => row.includes('700'))).toMatch(/Left out Undo$/);
  });

  it('shows five of them, and the older ones in a fold', () => {
    const closed = render(gearView({ book: FISH }));
    expect(rowsOf(closed)).toHaveLength(5);
    const { count } = gearView({ book: FISH }).dealings;
    expect(closed).toContain(`Older (${count - 5})`);
    expect(rowsOf(render(gearView({ book: FISH }), open))).toHaveLength(count);
  });

  it('opens the page of a piece of gear, and offers to leave out here what has none', () => {
    const markup = render(gearView({ book: FISH }), open);
    expect(markup).toMatch(/data-action="gear-open" data-key="dragon arrow" data-from="deal\d+"/);
    expect(markup).toMatch(/id="gear-deal-f1"[^>]*data-action="gear-deal-count"[^>]*data-id="f1" data-counted="no"/);
    expect(markup).toMatch(/id="gear-deal-f3"[^>]*data-counted="auto"/);
    expect(markup).not.toContain('id="gear-deal-o2"'); // the arrows, which have a page
  });

  it('says of a sale what it earned or lost, and where that is not known', () => {
    const said = (over) => rowsOf(render(deals([{ ...sold, ...over }])))[0].replace(/^.*Tax 160K /, '');
    expect(said({ earned: -900_000, earnedOn: 4 })).toBe('-900K');
    expect(said({ earned: 900_000, earnedOn: 3 })).toBe('+900K on 3, the cost of the rest is unknown');
    expect(said({ earned: null, earnedOn: 0 })).toBe('Cost unknown');
    expect(said({ kind: 'trade', earned: null, earnedOn: 0 })).toBe('See My Trades');
    expect(said({ market: 'hardcore', earned: null })).toBe('Not counted, Hardcore Worlds');
    expect(said({ market: null, earned: null })).toBe('Not counted, market not known');
  });

  it('says what GearScape is not sure of', () => {
    expect(rowsOf(render(deals([{ ...sold, state: 'twice' }])))[0]).toContain('May be there twice.');
    expect(rowsOf(render(deals([{ ...sold, state: 'missing' }])))[0]).toContain('More may have gone through after GearScape last looked.');
  });

  it('says when there are none yet, and how many there are when not all are listed', () => {
    expect(plain(render(deals([])))).toContain('None yet. GearScape writes down what you buy and sell on the Grand Exchange while RuneLite and GearScape are both open.');
    expect(plain(render(deals(Array(6).fill(sold), 900), open))).toContain('These are the newest 6 of 900.');
  });

  it('is not there for an ironman, nor where the records could not be read', () => {
    expect(render(gearView({ access: 'ironman' }))).not.toContain('Purchases and sales');
    expect(render(gearView({ book: null }))).not.toContain('Purchases and sales');
  });

  it('has its sum with the figures, with how many were sold whose cost is unknown', () => {
    const total = (over) => figure(render({ ...gearView(), totals: { ...gearView().totals, ...over } }), 'Earned by selling');
    expect(total({ realized: 1_250_000, unknownSold: 0 })).toEqual(['+1.25M', 'After tax']);
    expect(total({ realized: -1_250_000, unknownSold: 500 })).toEqual(['-1.25M', 'After tax. 500 more sold, cost unknown']);
    expect(total({ realized: null, unknownSold: 500 })).toEqual(['Unknown', '500 sold, cost unknown']);
  });
});

describe('gear that is no longer there', () => {
  const open = { shared: { folds: { gearPast: true } } };

  it('stands in a closed fold, each with its page and what selling it earned', () => {
    expect(render(gearView())).toContain('No longer in your bank (1)');
    expect(render(gearView())).not.toContain('id="gear-past-armadyl-crossbow"');
    const markup = render(gearView(), open);
    expect(markup).toContain('id="gear-past-armadyl-crossbow" data-action="gear-open" data-key="armadyl crossbow" data-from="past"');
    expect(plain(markup)).toContain('Armadyl crossbow Earned +3.32M after tax');
  });

  it('has a loss on it without the sign of a gain', () => {
    const past = [{ key: 'x', itemId: 1, name: 'Bandos chestplate', image: null, realized: -900_000, soldUnknown: 0 }];
    expect(plain(render({ ...gearView(), past }, open))).toContain('Bandos chestplate Earned -900K after tax');
  });

  it('says that it is not known what a sale without a purchase earned', () => {
    const past = [{ key: 'x', itemId: 1, name: 'Bandos chestplate', image: null, realized: null, soldUnknown: 1 }, { key: 'y', itemId: 2, name: 'Bandos tassets', image: null, realized: null, soldUnknown: 0 }];
    const text = plain(render({ ...gearView(), past }, open));
    expect(text).toContain('Bandos chestplate Sold 1 without a known purchase price');
    expect(text).toContain('Bandos tassets No sale recorded');
  });
});

describe('limits and alerts', () => {
  const open = { shared: { folds: { gearLimits: true } } };

  it('have a way to them at the end of the filters, by the name of what is there', () => {
    const link = (view) => view.match(/<\/button><button type="button" class="link gear-to-limits" id="gear-to-limits" data-action="gear-limits">([^<]*)<\/button><\/div>/)?.[1];
    expect(link(render(gearView()))).toBe('Limits and alerts');
    // Without premium there are no alerts, but from what value gear counts and the noting are there for everyone.
    expect(link(render(gearView({ access: 'free' })))).toBe('Limits');
    expect(link(render(gearView({ access: 'ironman' })))).toBe('Limits');
  });

  it('stand in a closed fold, and are what they say', () => {
    expect(render(gearView())).toContain('data-fold="gearLimits"');
    const markup = render(gearView(), open);
    expect(markup).toMatch(/<input type="checkbox" id="gear-watch" data-input="gear-watch" checked>/);
    expect(markup).toMatch(/id="gear-min-value"[^>]*value="1,000,000"/);
    expect(markup).toContain('<option value="30" selected>30 days</option>');
    expect(markup).toMatch(/<input type="checkbox" id="gear-alerts" data-input="gear-alerts">/);
    expect(plain(markup)).toContain('GearScape looks at what you wear, and at what you carry in a fight. Of your gear it notes the days only, on this computer.');
  });

  it('have the alerts and their limits with premium alone', () => {
    for (const access of ['free', 'ironman']) {
      const markup = render(gearView({ access }), open);
      expect(markup, access).not.toContain('gear-alerts');
      expect(markup, access).not.toContain('gear-move-share');
      expect(markup, access).toContain('id="gear-min-value"');
    }
  });

  it('keep a field that cannot be read as it was typed, and say why', () => {
    const state = { ...open, limitDraft: { minValue: 'a lot', moveShare: '20' }, limitProblems: ['minValue'] };
    const markup = render(gearView(), state);
    expect(markup).toMatch(/id="gear-min-value"[^>]*value="a lot"/);
    expect(markup).toContain('<span class="form-error" id="gear-min-value-error" role="alert">Type an amount in gp, such as 1m or 850k.</span>');
    expect(markup).toMatch(/id="gear-move-share"[^>]*value="20"/);
    expect(markup).not.toContain('gear-move-share-error');
  });
});

it('a bank of a few items and one of 800 both have every part', () => {
  const few = render(gearView({ held: { bank: [[CLAWS]], inventory: [], equipment: [[WHIP]] } }));
  expect(count(few, 'class="gear-slot item-card"')).toBe(2);
  const view = gearView();
  const [whip] = view.bank.slots[0].items;
  const many = Array.from({ length: 800 }, (_, i) => ({ ...whip, key: `item ${i}`, name: `Item ${i}` }));
  const items = Object.fromEntries(many.map(({ key }) => [key, view.items['abyssal whip']]));
  const markup = render({ ...view, bank: { ...view.bank, slots: [{ slot: 'weapon', items: many }] }, items, look: [] });
  expect(count(markup, 'class="gear-slot item-card"')).toBe(800);
});

describe('an account that gets no prices', () => {
  const view = (market, over) => gearView(withoutPrices(market, over));
  const NOT_THERE = ['Total value', 'Value of known items', 'Prices from', 'You paid', 'Earned by selling', 'No purchase price', 'High value', 'Worth', 'Prices not available', 'Check the connection', 'Paid', 'Since bought', '30 days', 'No price is known', 'could not be'];

  it.each([['hardcore', 'premium'], ['hardcore', 'free'], ['unknown', 'premium'], ['unknown', 'ironman']])('says why (%s, %s), and draws no figure in its place', (market, access) => {
    const markup = render(view(market, { access }));
    const text = plain(markup.split('<section class="gear-fold')[0]).replace('so it shows no prices until you choose', '');
    expect(text).toContain(market === 'hardcore' ? 'GearScape has no prices for Hardcore Worlds yet. Those of the main game would be wrong for Test Main.' : 'Where does Test Main play?');
    expect(NOT_THERE.filter((word) => text.includes(word))).toEqual([]);
    expect(figure(markup, 'Not seen in use')).toBeNull();
    expect(markup).not.toMatch(/value-bar|gs-price|gear-paid|class="gear-lines"|gear-look/);
    expect(count(markup, 'id="market-box"') + count(markup, 'id="market-to-account"')).toBe(1);
  });

  it('still lists the gear with where it is and how it is used, in its sections and by name', () => {
    const markup = render(view());
    const cards = [...markup.matchAll(/<div class="gear-slot item-card" data-action="gear-open" data-key="([^"]*)"/g)].map((match) => match[1]);
    const inOrder = [...render(gearView(), { sort: 'name' }).matchAll(/<div class="gear-slot item-card" data-action="gear-open" data-key="([^"]*)"/g)].map((match) => match[1]);
    expect(cards.toSorted()).toEqual(inOrder.toSorted());
    const weapons = markup.split('<section class="bank-slot">').find((section) => section.includes('Weapons'));
    const names = [...weapons.matchAll(/class="gear-name"[^>]*>([^<]*)</g)].map((match) => match[1]);
    expect(names.length).toBeGreaterThan(2);
    expect(names).toEqual(names.toSorted());
    expect(useOn(cardOf(markup, 'abyssal whip'))).toBe('Worn now');
    expect(figure(markup, 'Worn at last sync')).toEqual(['1', 'Read 2 min ago']);
  });

  it('offers no filter and no order that go by a price, also where one was chosen before', () => {
    const markup = render(view(), { gearFilter: 'missing', sort: 'fall' });
    expect([...markup.matchAll(/data-action="gear-filter" data-filter="([^"]*)"/g)].map((match) => match[1])).toEqual(['all']);
    expect(markup).not.toContain('data-action="bank-sort"');
    expect(markup).not.toContain('Add purchase prices');
    expect(count(markup, '<div class="gear-slot item-card"')).toBeGreaterThan(5);
  });

  it('sells nothing there: what premium adds goes by prices', () => {
    expect(plain(render(view('hardcore', { access: 'free' })))).not.toContain('It adds how prices moved');
  });

  it('lists the gear that is gone, and says of no sale what it earned', () => {
    const markup = render(view(), { shared: { folds: { gearPast: true } } });
    expect(plain(markup)).toContain('No longer in your bank (1)');
    expect(plain(markup.match(/<li class="gear-past-row">([\s\S]*?)<\/li>/)[1])).toBe('Armadyl crossbow');
  });

  it('says what could not be read all the same', () => {
    expect(plain(render(view('hardcore', { book: null, unread: ['book'] })))).toContain('GearScape could not read your purchases and marks');
  });

  it('keeps the question open, says what came of an answer, and says nothing to an account that has prices', () => {
    expect(render(view('unknown', { view: { ask: 'waiting' } }))).not.toContain('id="market-box"');
    expect(render(view('unknown', { view: { ask: 'waiting' } }), { marketOpen: true })).toContain('id="market-box"');
    expect(plain(render(gearView(), { marketProblem: 'saved' }))).toContain('Saved. You can change it on the Account page.');
    expect(render(gearView())).not.toContain('market-');
  });

  it('can be answered on the page itself, and nothing of it goes on to the next account', async () => {
    for (const name of ['market-answer', 'market-open', 'gear-open']) expect(bank.actions[name], name).toBeTypeOf('function');
    const state = { accountId: 'hash:0', marketOpen: true, marketPick: 'main', marketProblem: 'saved' };
    await bank.load({ portfolio: { get: async () => view() } }, state);
    expect(state).toEqual({ accountId: 'hash:1' });
    expect(bank.home()).toMatchObject({ gear: undefined, marketOpen: undefined, marketProblem: undefined });
  });
});

describe('gear whose records are all of another market', () => {
  it('is listed when it is gone, with a word that they do not count', () => {
    const sold = { book: bookOf(['buy', RAPIER, 1, 90 * M, ago(90)], ['sell', RAPIER, 1, 100 * M, ago(20)]) };
    const held = { bank: [[WHIP]], inventory: [], equipment: [] };
    const markup = render(gearView({ held, ...nothingWritten, ...withAside(sold) }), { shared: { folds: { gearPast: true } } });
    expect(plain(markup.match(/<li class="gear-past-row">([\s\S]*?)<\/li>/)[1])).toBe('Ghrazi rapier Not counted');
  });
});
