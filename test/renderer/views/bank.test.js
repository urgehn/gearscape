import { describe, expect, it, vi } from 'vitest';
import { toString } from '../../../src/renderer/html.js';
import { filterSlots } from '../../../src/renderer/components/portfolio/list.js';
import bank from '../../../src/renderer/views/bank.js';
import { HOSTILE, HOSTILE_ESCAPED, HOUR, NOW, bankView, bankViewWithoutPrices, count, fakeContext, family, slots } from './samples.js';
import { gearPage, gearView, noPricesOf, portfolioOf } from './portfolioSamples.js';

const DASH = '\u2014';
const WORN_NOTICE = 'Worn and carried items are unknown. Install the Account Data Exporter plugin in RuneLite to include them.';
const BANK_UNKNOWN = 'Open your bank once in RuneLite, then log out or install Account Data Exporter.';
const NO_PRICES_NOTICE =
  'Prices from the OSRS Wiki are not available yet, so no item has a price and there is no total value. ' +
  'Check the connection, then use Update wiki data under Settings.';
// The two headings of the sum: the first only for a sum that leaves nothing out.
const TOTAL = 'Total value';
const PARTIAL = 'Value of known items';

// The page of a Bank view of which nothing else is known: what it cost, how it moved and whether it is used have tests of
// their own (bankPortfolio.test.js).
const render = (view, state = {}) => toString(bank.render(view === null ? null : portfolioOf(view), { now: NOW, ...state }));
// The same while the watch of the gear says something of the snapshots.
const watched = (view, watch, { state = {}, ...over } = {}) => {
  const all = portfolioOf(view, over);
  return toString(bank.render({ ...all, watch: { ...all.watch, ...watch } }, { now: NOW, ...state }));
};
// The item cards of a piece of markup, each as its own string.
const cards = (markup) => markup.split('<div class="gear-slot item-card"').slice(1);
// The name of a section stands after the picture of the game's empty slot (components/slotIcon.js).
const SLOT_ICON = String.raw`<img class="slot-icon" src="https://oldschool\.runescape\.wiki/images/[A-Z][a-z]+_slot\.png" alt="" width="36" height="36" loading="lazy">`;
const slotTitles = (markup) =>
  [...markup.matchAll(new RegExp(String.raw`<h3 class="slot-title">(?:${SLOT_ICON})?([^<]*) <span class="slot-count">(\d+)<\/span><\/h3>`, 'g'))].map((m) => [m[1], Number(m[2])]);
// A fact of the summary line: its number, or null where it has none.
const stat = (markup, label) => markup.match(new RegExp(`<span class="bank-fact"><span class="bank-fact-label">${label}</span><span class="bank-fact-val"(?: title="[^"]*")?>([^<]*)</span></span>`))?.[1] ?? null;
// The quiet line under the summary: what the sum is made of and what is not gear.
const noteOf = (markup) => markup.match(/<div class="bank-summary-note">([^<]*)<\/div>/)?.[1] ?? null;

describe('bank view', () => {
  it('is the view the contract describes', () => {
    expect(bank.id).toBe('bank');
    expect(bank.title).toBe('Bank');
    expect(bank.render).toBeTypeOf('function');
    expect(Object.keys(bank.actions)[0]).toBe('bank-sort');
    expect(Object.keys(bank.inputs)[0]).toBe('filter');
  });

  it('is rendered again when the wiki datasets change, and when more of the portfolio is there', () => {
    expect(bank.reloadOn).toEqual(['data-status', 'portfolio-checked', 'trades-seen']);
  });

  it('loads the portfolio of the active account, which holds its bank view', async () => {
    const view = portfolioOf(bankView());
    const api = { portfolio: { get: vi.fn(async () => view), item: vi.fn() } };

    expect(await bank.load(api, {})).toBe(view);
    expect(api.portfolio.get).toHaveBeenCalledWith();
    expect(api.portfolio.item).not.toHaveBeenCalled();
  });
});

describe('render', () => {
  it('lays each item out as an item card with a value bar scaled to the dearest of its slot; an unpriced item has none', () => {
    const markup = render(bankView());
    const all = cards(markup);

    expect(all.length).toBeGreaterThan(0);
    expect(markup).toContain('class="value-fill value-w-10"');
    for (const card of all) {
      const priced = !card.includes('gs-price-none');
      expect(card.includes('<span class="value-bar" aria-hidden="true"><span class="value-track"><span class="value-fill value-w-')).toBe(priced);
    }
    // The pills of the order keep their action.
    expect(markup).toContain('class="setup-seg filter-btn" id="bank-sort-value" data-action="bank-sort" data-sort="value"');
  });

  it('sums the bank up in one line: GP, the value and the gear items, and under it what the sum is made of', () => {
    const markup = render(bankView({ unpricedCount: 0 }));

    expect(stat(markup, 'GP')).toBe('12.4M');
    expect(stat(markup, TOTAL)).toBe('1.25B');
    expect(stat(markup, 'Gear items')).toBe('4');
    expect(noteOf(markup)).toBe('An estimate: GP plus gear at wiki prices · 412 items are not gear');
    expect(markup).toContain('title="12,400,000 gp in coins and platinum tokens"');
    expect(markup).toContain('title="1,250,000,000 gp"');
    // No stat boxes: one line of facts that cannot be clicked does not look as if it could.
    expect(markup).not.toContain('stat-box');
  });

  it('says how many items the sum leaves out because they have no price', () => {
    const note = (unpricedCount) => noteOf(render(bankView({ unpricedCount }))).split(' · ')[0];

    expect(note(0)).toBe('An estimate: GP plus gear at wiki prices');
    expect(note(1)).toBe('An estimate: GP plus gear at wiki prices. 1 item without a price not included');
    expect(note(1234)).toBe('An estimate: GP plus gear at wiki prices. 1,234 items without a price not included');
  });

  // A sum that leaves something out is not what the account is worth. Under "Total value" it
  // would read as that, however clearly a notice further down says what is missing.
  describe('the heading of the sum', () => {
    const bankOnly = { complete: false, sources: [{ section: 'bank', source: 'questhelper', at: NOW - HOUR }] };
    const noBank = {
      complete: false,
      sources: [
        { section: 'inventory', source: 'exporter', at: NOW },
        { section: 'equipment', source: 'exporter', at: NOW },
      ],
    };
    const headings = (markup) => [count(markup, `<span class="bank-fact-label">${TOTAL}</span>`), count(markup, `<span class="bank-fact-label">${PARTIAL}</span>`)];

    it('is "Total value" when every container is known and every item has a price', () => {
      const markup = render(bankView({ unpricedCount: 0 }));

      expect(headings(markup)).toEqual([1, 0]);
      expect(stat(markup, TOTAL)).toBe('1.25B');
    });

    it.each([
      ['an item has no price', { unpricedCount: 1 }, 'An estimate: GP plus gear at wiki prices. 1 item without a price not included', null],
      ['worn and carried items are unknown', { ...bankOnly, unpricedCount: 0 }, 'An estimate: GP plus gear at wiki prices', WORN_NOTICE],
      ['the bank is unknown', { ...noBank, unpricedCount: 0 }, 'An estimate: GP plus gear at wiki prices', `<strong>Bank unknown.</strong> ${BANK_UNKNOWN}`],
      ['a container is unknown and an item has no price', { ...bankOnly, unpricedCount: 2 }, 'An estimate: GP plus gear at wiki prices. 2 items without a price not included', WORN_NOTICE],
    ])('is "Value of known items" when %s, and the view says what is missing', (_case, overrides, note, notice) => {
      const markup = render(bankView(overrides));

      expect(headings(markup)).toEqual([0, 1]);
      expect(stat(markup, PARTIAL)).toBe('1.25B');
      expect(noteOf(markup).split(' · ')[0]).toBe(note);
      if (notice !== null) expect(markup).toContain(`<div class="note-box">${notice}</div>`);
    });

    it('follows complete and unpricedCount also while there is no number to show', () => {
      // No item data: nothing is known to be without a price, and all containers are known.
      const noData = { totalValue: null, notGearCount: null, unpricedCount: null, slots: slots(), dataAt: null };
      expect(headings(render(bankView(noData)))).toEqual([1, 0]);
      expect(headings(render(bankView({ ...noData, ...bankOnly })))).toEqual([0, 1]);
      // No price data: every item is without a price.
      expect(headings(render(bankViewWithoutPrices()))).toEqual([0, 1]);
    });
  });

  it('says "1 item is not gear" for one', () => {
    expect(noteOf(render(bankView({ notGearCount: 1 }))).split(' · ')[1]).toBe('1 item is not gear');
    expect(noteOf(render(bankView({ notGearCount: 0 }))).split(' · ')[1]).toBe('0 items are not gear');
  });

  it('shows a chip with source and age only for a container whose data is older than a day', () => {
    // Three hours and two minutes: the Sources panel of the top bar says so, the view does not.
    expect(render(bankView())).not.toContain('class="chip');
    // Two days later every container says how old it is.
    expect(render(bankView(), { now: NOW + 2 * 24 * HOUR })).toContain(
      '<div class="chip-row"><span class="chip chip-old"><span class="chip-label">Bank</span><span class="chip-source">Account Data Exporter</span><span class="chip-age">2 d ago</span></span>' +
        '<span class="chip chip-old"><span class="chip-label">Inventory</span><span class="chip-source">Account Data Exporter</span><span class="chip-age">2 d ago</span></span>' +
        '<span class="chip chip-old"><span class="chip-label">Worn gear</span><span class="chip-source">Account Data Exporter</span><span class="chip-age">2 d ago</span></span></div>',
    );
  });

  it('a storage section that is not old changes nothing on the page', () => {
    const view = bankView();
    view.sources.push({ section: 'storage', source: 'exporter', at: NOW - 5 * HOUR });

    // Storage is no fourth container to wait for: nothing else on the page changes.
    expect(render(view)).toBe(render(bankView()));
  });

  it('marks storage that was last read more than a day ago as old', () => {
    const view = bankView();
    view.sources.push({ section: 'storage', source: 'exporter', at: NOW - 50 * HOUR });

    expect(render(view)).toContain(
      '<span class="chip chip-old"><span class="chip-label">Storage</span><span class="chip-source">Account Data Exporter</span><span class="chip-age">2 d ago</span></span>',
    );
  });

  it('says that a Quest Helper bank is the bank as of the last logout', () => {
    const view = bankView({ complete: false, sources: [{ section: 'bank', source: 'questhelper', at: NOW - 30 * HOUR }] });

    expect(render(view)).toContain(
      '<span class="chip chip-old"><span class="chip-label">Bank</span><span class="chip-source">Quest Helper (last logout)</span><span class="chip-age">changed 1 d ago</span></span>',
    );
  });

  it('lists the slots that hold gear, in the order given, and hides the empty ones', () => {
    expect(slotTitles(render(bankView()))).toEqual([['Weapons', 3], ['Head', 1]]);
  });

  it('names a slot it has no label for by its key', () => {
    const view = bankView({ slots: [...slots(), { slot: 'quiver', items: [family({ slot: 'quiver' })] }] });

    expect(slotTitles(render(view))).toEqual([['quiver', 1]]);
    expect(render(view)).toContain('<h3 class="slot-title">quiver <span class="slot-count">');
  });

  it("puts the picture of the game's empty slot before the name of each section", () => {
    const view = bankView({ slots: [{ slot: 'weapon', items: [family({ slot: 'weapon' })] }, { slot: 'ring', items: [family({ slot: 'ring' })] }] });

    expect(render(view)).toContain('<h3 class="slot-title"><img class="slot-icon" src="https://oldschool.runescape.wiki/images/Weapon_slot.png" alt="" width="36" height="36" loading="lazy">Weapons <span class="slot-count">1</span></h3>');
    expect(render(view)).toContain('<img class="slot-icon" src="https://oldschool.runescape.wiki/images/Ring_slot.png" alt=""');
  });

  it('shows icon, name and price of an item', () => {
    const [scythe] = cards(render(bankView()));

    expect(scythe).toContain('src="https://oldschool.runescape.wiki/images/Scythe_of_Vitur_(uncharged).png" alt="Scythe of Vitur"');
    expect(scythe).toMatch(/<div class="gs-item"><button [^>]*data-action="gear-open" data-key="scythe of vitur"[^>]*>Scythe of Vitur<\/button><\/div>/);
    expect(scythe).toContain('<span class="gs-price" title="1,100,000,000 gp">1.1B</span>');
  });

  it('shows the quantity only when there is more than one', () => {
    const [scythe, whip] = cards(render(bankView()));

    expect(whip).toContain('>Abyssal whip</button> <span class="gs-qty">\u00d7 2</span></div>');
    expect(scythe).not.toContain('gs-qty');
  });

  it('marks an item whose owned version is a weaker one and names the best version', () => {
    const [scythe, whip] = cards(render(bankView()));

    expect(scythe).toContain('<span class="badge badge-orange" title="Best version: Scythe of Vitur (Charged)">needs charges or repair</span>');
    expect(whip).not.toContain('needs charges or repair');
  });

  it('tags an item with the places it is in, and the bank only where it is also elsewhere', () => {
    const [scythe, whip, , helm] = cards(render(bankView()));

    // The bank is where gear is: on an item that is only there a tag for it says nothing.
    expect(scythe).not.toContain('class="tag"');
    // Two whips, one in the bank and one worn: "Worn" alone read as if both were worn.
    expect(whip).toContain('<span class="gs-qty">× 2</span>');
    expect(whip).toContain('<span class="tag">Bank</span><span class="tag">Worn</span>');
    expect(helm).toContain('<span class="tag">Inventory</span>');
    expect(cards(render(bankView({ slots: slots({ ring: [family({ locations: ['manual'] })] }) })))[0]).toContain(
      '<span class="tag">Added by hand</span>',
    );
  });

  it('draws no value bar for an item priced at 0', () => {
    const free = family({ key: 'free', name: 'Free item', price: 0 });
    const dear = family({ key: 'dear', name: 'Dear item', price: 1000 });
    const [dearCard, freeCard] = cards(render(bankView({ slots: slots({ weapon: [free, dear] }) })));

    expect(freeCard).not.toContain('value-bar');
    expect(dearCard).toContain('value-w-10');
  });

  it('tags an item kept in storage', () => {
    const stored = family({ key: 'angler hat', name: 'Angler hat', slot: 'head', image: 'Angler hat.png', ownedIds: [13258], locations: ['storage'], price: null });
    const both = family({ qty: 2, locations: ['bank', 'storage'] });

    const [whip, hat] = cards(render(bankView({ slots: slots({ weapon: [both], head: [stored] }) })));

    expect(hat).toContain('<span class="tag">Storage</span>');
    expect(hat).not.toContain('<span class="tag">Bank</span>');
    expect(whip).toContain('<span class="tag">Storage</span>');
    expect(whip).toContain('<span class="tag">Bank</span>');
  });

  it('has a search box that carries the filter typed so far', () => {
    expect(render(bankView())).toMatch(/<input type="search"[^>]*data-input="filter"[^>]*value="">/);
    expect(render(bankView(), { filter: 'Whip "x"' })).toMatch(/<input type="search"[^>]*data-input="filter"[^>]*value="Whip &quot;x&quot;">/);
  });

  it('lists only the gear that matches the filter', () => {
    const markup = render(bankView(), { filter: 'WHIP' });

    expect(slotTitles(markup)).toEqual([['Weapons', 1]]);
    expect(cards(markup)).toHaveLength(1);
    expect(cards(markup)[0]).toContain('Abyssal whip');
  });

  it('says so when no gear matches the filter', () => {
    const markup = render(bankView(), { filter: '<b>godsword' });

    expect(markup).toContain('<div class="empty-title">No gear matches</div>');
    expect(markup).toContain('Nothing owned has &quot;&lt;b&gt;godsword&quot; in its name.');
    expect(cards(markup)).toHaveLength(0);
  });

  it('says so when the account owns no gear at all', () => {
    const markup = render(bankView({ slots: slots(), notGearCount: 30 }));

    expect(markup).toContain('<div class="empty-title">No gear found</div>');
    expect(stat(markup, 'Gear items')).toBe('0');
    expect(noteOf(markup)).toContain('30 items are not gear');
  });

  it('carries no inline event handler', () => {
    expect(render(bankView())).not.toMatch(/\son[a-z]+\s*=/i);
  });
});

describe('render when something is unknown', () => {
  it('says in one line where to get connected while there is no account', () => {
    const markup = render(null);

    expect(markup).toBe('<div class="note-box connect-pointer">The gear of an account is listed here once an account is connected. <button type="button" class="link" data-action="nav" data-view="dashboard">Get connected</button></div>');
    expect(markup).not.toContain('data-input="filter"');
  });

  it('says "Bank unknown" when no container is known at all', () => {
    const markup = render(bankView({ gp: null, totalValue: null, complete: false, notGearCount: 0, sources: [], slots: slots() }));

    expect(markup).toBe(`<div class="empty-state"><div class="empty-title">Bank unknown</div><div class="empty-desc">${BANK_UNKNOWN}</div></div>`);
  });

  // Whoever opens their bank and logs out then would be told the same again.
  it('says what a bank waits for that was kept out as an old copy', () => {
    const [none, worn] = [[], [{ section: 'equipment', source: 'exporter', at: NOW }]].map((sources) => bankView({ complete: false, sources, slots: slots() }));
    const COPY = 'Your bank may be from another save, such as a League, so PvMCore waits for a new look. Open your bank in RuneLite with PvMCore running.';
    const kept = (view) => watched(view, { keptOut: ['bank'] });
    expect(kept(none)).toBe(`<div class="empty-state"><div class="empty-title">Bank unknown</div><div class="empty-desc">${COPY}</div></div>`);
    expect(kept(worn)).toContain(`<div class="note-box"><strong>Bank unknown.</strong> ${COPY}</div>`);
    // A bank that is there is the account's own.
    expect(kept(bankView())).not.toContain('Your bank may be from another save');
  });

  // An account whose first snapshot nobody can tell the save of holds nothing yet.
  it('says why nothing is known of a character that waits for the word of the player', () => {
    const none = bankView({ gp: null, totalValue: null, complete: false, sources: [], slots: slots() });
    const first = { why: 'first-sight', canClaim: true, isKnown: false, name: 'Test Main' };
    const waiting = (over = {}) => watched(none, { otherSave: first }, over);
    const [SAID, BUTTON] = ['PvMCore hasn&#39;t seen Test Main before and can&#39;t tell whose save this is yet.', 'data-action="gear-own-save"'];
    expect(waiting()).toContain(SAID);
    expect(waiting()).toContain(BUTTON);
    expect(waiting()).not.toContain('Bank unknown');
    // Where it plays is asked too, and that answer says both: one question, not two.
    const asked = waiting({ noPrices: noPricesOf('unknown', { ask: 'now', isFirstSight: true }) });
    expect(asked).toContain('id="market-box"');
    expect(asked).toContain(SAID);
    expect(asked).not.toContain(BUTTON);
    // What is not asked now, or is asked of a save that is known, settles nothing here.
    for (const view of [{ ask: 'unsure', isFirstSight: true }, { ask: 'waiting', isFirstSight: true }, { ask: 'now', isFirstSight: false }]) {
      expect(waiting({ noPrices: noPricesOf('unknown', view) }), JSON.stringify(view)).toContain(BUTTON);
    }
  });

  // There is no price to show, so nobody has to say where it plays before there is a bank.
  it('asks nothing of a character whose bank was never read', () => {
    const none = bankView({ gp: null, totalValue: null, complete: false, sources: [], slots: slots() });
    expect(watched(none, {}, { noPrices: noPricesOf('unknown', { ask: 'now' }) })).not.toContain('market-box');
  });

  // The file that said where it played was damaged, and older records count nowhere until the player says where they were.
  it('says once on the list that what is older was lost, with the one click that puts it right', () => {
    const lost = (over, { market = 'main', page = gearView, ...rest } = {}) => {
      const view = noPricesOf(market, { wasLost: true, canSay: ['main'], ...over });
      return bank.render(page({ marketView: view, ...rest }), { now: NOW, accountId: 'hash:next' });
    };
    const LOST = 'PvMCore lost what it knew about where Test Main played. Older trades are listed but not counted.';
    const list = toString(lost());
    expect(count(list, LOST)).toBe(1);
    const [button] = list.match(/<button [^>]*id="market-lost"[^>]*>[^<]*</);
    expect(button).toContain('>It was always the main game<');
    expect(button).toContain('data-market="main" data-when="always"');
    // It is about the account the page was drawn from, whichever is open by now.
    expect(button).toContain(`data-account="${gearView().accountId}"`);

    expect(toString(lost({ wasLost: false }))).not.toContain('market-lost');
    // Nothing of an ironman is counted, so nothing of theirs is missing.
    expect(toString(lost({}, { access: 'ironman' }))).not.toContain(LOST);
    const item = gearPage('abyssal whip', { marketView: noPricesOf('main', { wasLost: true }) });
    expect(toString(bank.render(item, { now: NOW, gear: 'abyssal whip' }))).not.toContain(LOST);
  });

  it('says that the word of the player could not be taken, also where nothing is known', () => {
    const none = bankView({ gp: null, totalValue: null, complete: false, sources: [], slots: slots() });
    const markup = render(none, { gearProblem: { key: null, field: 'save', code: 'not-now' } });
    expect(markup).toContain('Bank unknown');
    expect(markup).toContain('That can&#39;t be changed right now.');
  });

  it('says that worn and carried items are unknown when only the bank is known', () => {
    const view = bankView({ complete: false, sources: [{ section: 'bank', source: 'questhelper', at: NOW - HOUR }] });
    const markup = render(view);

    expect(markup).toContain(`<div class="note-box">${WORN_NOTICE}</div>`);
    expect(markup).not.toContain('Bank unknown');
    expect(cards(markup)).toHaveLength(4);
  });

  it('has no such notice when all three containers are known', () => {
    expect(render(bankView())).not.toContain('Worn and carried items are unknown');
  });

  it('says "Bank unknown" and still lists what is worn and carried when only the bank is missing', () => {
    const view = bankView({
      complete: false,
      sources: [
        { section: 'inventory', source: 'exporter', at: NOW },
        { section: 'equipment', source: 'exporter', at: NOW },
      ],
    });
    const markup = render(view);

    expect(markup).toContain(`<div class="note-box"><strong>Bank unknown.</strong> ${BANK_UNKNOWN}</div>`);
    expect(markup).not.toContain('Worn and carried items are unknown');
    expect(cards(markup)).toHaveLength(4);
  });

  // Storage alone says nothing about the bank: the page lists what is stored and still says
  // that the bank is unknown.
  it('a storage section does not hide the "Bank unknown" notice', () => {
    const view = bankView({
      complete: false,
      gp: 0,
      sources: [{ section: 'storage', source: 'exporter', at: NOW - 5 * HOUR }],
      slots: slots({ head: [family({ key: 'angler hat', name: 'Angler hat', slot: 'head', locations: ['storage'] })] }),
    });
    const markup = render(view);

    expect(markup).toContain(`<div class="note-box"><strong>Bank unknown.</strong> ${BANK_UNKNOWN}</div>`);
    expect(markup).not.toContain('Worn and carried items are unknown');
    expect(cards(markup)).toHaveLength(1);
    expect(count(markup, `<span class="bank-fact-label">${PARTIAL}</span>`)).toBe(1);
    expect(markup).not.toContain(`<span class="bank-fact-label">${TOTAL}</span>`);
  });

  it('keeps the notice about worn and carried items when the bank and storage are known', () => {
    const view = bankView({
      complete: false,
      sources: [
        { section: 'bank', source: 'questhelper', at: NOW - HOUR },
        { section: 'storage', source: 'exporter', at: NOW - 5 * HOUR },
      ],
    });
    const markup = render(view);

    expect(markup).toContain(`<div class="note-box">${WORN_NOTICE}</div>`);
    expect(markup).not.toContain('Bank unknown');
  });

  it('says that item data is missing instead of showing an empty bank', () => {
    const view = bankView({ totalValue: null, notGearCount: null, unpricedCount: null, slots: slots(), dataAt: null });
    const markup = render(view);

    expect(markup).toContain('Item data from the OSRS Wiki is not available yet, so gear cannot be listed.');
    expect(markup).not.toContain('No gear found');
    expect(stat(markup, 'GP')).toBe('12.4M');
    expect(stat(markup, TOTAL)).toBe(DASH);
    expect(stat(markup, 'Gear items')).toBe(DASH);
    expect(noteOf(markup)).toBe('Item data not available yet · How many items are not gear is not known');
    // One notice is enough: without item data there is nothing to put a price on.
    expect(render({ ...view, pricesAt: null })).not.toContain(NO_PRICES_NOTICE);
    expect(count(render({ ...view, pricesAt: null }), 'class="note-box"')).toBe(1);
  });

  // Global Constraint "Unknown is not zero". GP alone as the value would say that the gear is
  // worth nothing.
  it('says that prices are missing instead of passing the GP off as the value', () => {
    const markup = render(bankViewWithoutPrices());

    expect(stat(markup, 'GP')).toBe('12.4M');
    expect(stat(markup, PARTIAL)).toBe(DASH);
    expect(noteOf(markup).split(' · ')[0]).toBe('Prices not available yet');
    expect(markup).not.toContain(`<span class="bank-fact-label">${TOTAL}</span>`);
    expect(markup).not.toContain('GP plus gear at wiki prices');
    expect(markup).toContain(`<div class="note-box">${NO_PRICES_NOTICE}</div>`);
    expect(markup).not.toContain('Item data from the OSRS Wiki');
    // The gear is still listed, each item without a price.
    expect(cards(markup)).toHaveLength(4);
    expect(count(markup, '<span class="gs-price gs-price-none" title="No price is known for this item">\u2014</span>')).toBe(4);
    expect(stat(markup, 'Gear items')).toBe('4');
    expect(noteOf(markup).split(' · ')[1]).toBe('412 items are not gear');
  });

  it('has no notice about prices while they are there', () => {
    expect(render(bankView())).not.toContain('Prices from the OSRS Wiki');
    expect(render(bankView())).not.toContain('Prices not available yet');
  });

  it('shows a dash for GP that is not known, never 0', () => {
    const markup = render(bankView({ gp: null, totalValue: null }));

    expect(stat(markup, 'GP')).toBe(DASH);
    expect(stat(markup, PARTIAL)).toBe(DASH);
    expect(markup).not.toMatch(/<span class="bank-fact-val"[^>]*>0<\/span>/);
  });

  it('shows a dash for an item the wiki has no price for, with the words under the pointer, never 0', () => {
    const scimitar = cards(render(bankView()))[2];

    expect(scimitar).toContain('<span class="gs-price gs-price-none" title="No price is known for this item">\u2014</span>');
    expect(scimitar).not.toMatch(/gs-price[^>]*>0</);
  });

  it('gives the value of all copies, and under it that of one where there are more', () => {
    const [scythe, whip] = cards(render(bankView()));

    expect(whip).toContain('<span class="gs-price" title="3,024,690 gp">3.02M</span> <span class="gs-each" title="1,512,345 gp each">1.51M each</span>');
    expect(scythe).not.toContain('gs-each');
  });

  it('orders the gear by value, or A to Z in one list, with the switch beside the search', () => {
    const names = (markup) => cards(markup).map((card) => card.match(/data-action="gear-open"[^>]*>([^<]*)<\/button>/)[1]);
    const view = bankView();

    const byValue = render(view);
    expect(names(byValue)).toEqual(view.slots.flatMap((slot) => slot.items.map((item) => item.name)));
    expect(byValue).toContain('<button type="button" class="setup-seg filter-btn" id="bank-sort-value" data-action="bank-sort" data-sort="value" aria-pressed="true">Value</button>');
    // The search and the order stand on one line, over the list they are for.
    expect(byValue.indexOf('<div class="bank-summary">')).toBeLessThan(byValue.indexOf('<div class="bank-bar">'));
    expect(byValue.indexOf('<div class="bank-bar">')).toBeLessThan(byValue.indexOf('id="bank-slots"'));
    const byName = render(view, { sort: 'name' });
    expect(names(byName)).toEqual(['Abyssal whip', 'Dragon scimitar', 'Scythe of Vitur', 'Serpentine helm']);
    expect(slotTitles(byName)).toEqual([]);
    expect(byName).toContain('data-sort="name" aria-pressed="true">A-Z</button>');

    const ctx = fakeContext(vi, { data: portfolioOf(view), state: { filter: 'whip' } });
    bank.actions['bank-sort'](ctx, { sort: 'name' });
    expect(ctx.state.sort).toBe('name');
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    // The order in effect, and one the view does not have, change nothing.
    bank.actions['bank-sort'](ctx, { sort: 'name' });
    bank.actions['bank-sort'](ctx, { sort: 'price' });
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    // A search keeps the order.
    bank.inputs.filter(ctx, 'a');
    expect(render(view, { filter: 'a', sort: 'name' })).toContain(`<div class="stack" id="bank-slots">${toString(ctx.patch.mock.calls[0][1])}</div>`);
  });

  it('shows an empty box instead of an icon for an item without an image', () => {
    const [card] = cards(render(bankView({ slots: slots({ weapon: [family({ image: null })] }) })));

    expect(card).toContain('<span class="item-icon item-icon-none" role="img" aria-label="Abyssal whip">AW</span>');
    expect(card).not.toContain('<img');
  });
});

describe('render with hostile data', () => {
  it('escapes names, best names, sources, slots and locations', () => {
    const hostile = family({ name: HOSTILE, image: HOSTILE, weaker: true, bestName: HOSTILE, locations: [HOSTILE], slot: HOSTILE });
    const view = bankView({
      sources: [{ section: HOSTILE, source: HOSTILE, at: NOW }],
      slots: [{ slot: HOSTILE, items: [hostile] }],
    });

    const markup = render(view);

    expect(markup).not.toContain('<img src=x');
    // The one image is the item icon; its file name is URL-encoded, not just escaped.
    expect(count(markup, '<img')).toBe(1);
    expect(markup).toContain('src="https://oldschool.runescape.wiki/images/%22%3E%3Cimg_src%3Dx_onerror%3Dalert(1)%3E"');
    // Slot title, icon alt, item name and its whole name under the pointer, best name, location tag; the chip of a
    // section is shown once its data is older than a day, with its label and its source.
    expect(count(markup, HOSTILE_ESCAPED)).toBe(6);
    expect(count(render(view, { now: NOW + 2 * 24 * HOUR }), HOSTILE_ESCAPED)).toBe(8);
  });
});

describe('filterSlots', () => {
  const all = slots({
    weapon: [family(), family({ key: 'dragon scimitar', name: 'Dragon scimitar' })],
    head: [family({ key: 'dragon med helm', name: 'Dragon med helm', slot: 'head' })],
    ring: [family({ key: 'berserker ring', name: 'Berserker ring', slot: 'ring' })],
  });
  const names = (result) => result.map(({ slot, items }) => [slot, items.map((item) => item.name)]);

  it('keeps the items whose name contains the query, whatever the case', () => {
    expect(names(filterSlots(all, 'DRAGON'))).toEqual([
      ['weapon', ['Dragon scimitar']],
      ['head', ['Dragon med helm']],
    ]);
    expect(names(filterSlots(all, 'ser'))).toEqual([['ring', ['Berserker ring']]]);
  });

  it('ignores spaces around the query', () => {
    expect(names(filterSlots(all, '  whip '))).toEqual([['weapon', ['Abyssal whip']]]);
  });

  it.each([[''], ['   '], [undefined], [null], [42]])('keeps every item and drops the empty slots for the query %j', (query) => {
    expect(names(filterSlots(all, query))).toEqual([
      ['weapon', ['Abyssal whip', 'Dragon scimitar']],
      ['head', ['Dragon med helm']],
      ['ring', ['Berserker ring']],
    ]);
  });

  it('gives no slot when nothing matches', () => {
    expect(filterSlots(all, 'godsword')).toEqual([]);
  });

  it('matches the name only, not the slot or the best name', () => {
    expect(filterSlots(all, 'weapon')).toEqual([]);
  });

  it('leaves its input as it was and gives the same answer again', () => {
    const before = JSON.stringify(all);

    const first = filterSlots(all, 'dragon');
    const second = filterSlots(all, 'dragon');

    expect(JSON.stringify(all)).toBe(before);
    expect(second).toEqual(first);
    expect(first[0].items).not.toBe(all[0].items);
  });
});

describe('the filter input', () => {
  it('keeps the query in the view state and replaces only the list', () => {
    const ctx = fakeContext(vi, { data: portfolioOf(bankView()) });

    bank.inputs.filter(ctx, 'serp');

    expect(ctx.state.filter).toBe('serp');
    expect(ctx.patch).toHaveBeenCalledTimes(1);
    const [selector, safe] = ctx.patch.mock.calls[0];
    expect(selector).toBe('#bank-slots');
    expect(slotTitles(toString(safe))).toEqual([['Head', 1]]);
    expect(toString(safe)).not.toContain('<input');
    expect(ctx.reload).not.toHaveBeenCalled();
  });

  it('patches the element the view rendered the list into', () => {
    expect(render(bankView())).toContain('<div class="stack" id="bank-slots">');
  });

  it('shows the same list as a full render with that filter', () => {
    const ctx = fakeContext(vi, { data: portfolioOf(bankView()) });

    bank.inputs.filter(ctx, 'whip');
    const patched = toString(ctx.patch.mock.calls[0][1]);

    expect(render(bankView(), { filter: 'whip' })).toContain(`<div class="stack" id="bank-slots">${patched}</div>`);
  });

  it('says so when nothing matches', () => {
    const ctx = fakeContext(vi, { data: portfolioOf(bankView()) });

    bank.inputs.filter(ctx, 'godsword');

    expect(toString(ctx.patch.mock.calls[0][1])).toContain('No gear matches');
  });

  it('does nothing but remember the query while there is no bank view', () => {
    const ctx = fakeContext(vi, { data: null });

    bank.inputs.filter(ctx, 'whip');

    expect(ctx.state.filter).toBe('whip');
    expect(ctx.patch).not.toHaveBeenCalled();
  });
});
