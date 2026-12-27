// The Upgrades view: what the account should get next for the bosses open to it, a short list of items
// that GearScape would wear if the bank held them (stage 3b part 2 plan, 6.4, task 7; the rulings of the
// project lead for Upgrades, 5 to 11).
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { initialsOf } from '../../../src/renderer/components/itemIcon.js';
import { focusSelector } from '../../../src/renderer/frame.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { BOSS_SETUP_ID, openBossPatch } from '../../../src/renderer/views/bosses.js';
import { nextGoalPatch } from '../../../src/renderer/views/next.js';
import upgrades, { SMOKE_UPGRADES_SIGHTS } from '../../../src/renderer/views/upgrades.js';
import { formatGp, formatNumber } from '../../../src/shared/format.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { PRICE_BANDS } from '../../../src/shared/upgrades/upgrades.js';
import { HOSTILE, HOSTILE_ESCAPED, NOW, UPGRADES_KINDS, count, fakeContext, upgradesSample, upgradesViewFor } from './samples.js';

// The id of the sample account, which every sample is built for.
const ACCOUNT = '-1234567890123456789';

const render = (data, state = {}) => toString(upgrades.render(data, { now: NOW, ...state }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const words = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
// The heads of the rows on screen: [item id, opened, the words of the head].
const heads = (markup) => [...markup.matchAll(/<button type="button" class="upgrade-head" id="upgrade-(\d+)" data-action="upgrade-open" data-item="\d+" aria-expanded="(true|false)">([\s\S]*?)<\/button>/g)]
  .map(([, id, open, body]) => [Number(id), open === 'true', words(body)]);
// The title of a card, which is a heading a reader can go to.
const TITLE = '<div class="card-title" role="heading" aria-level="2">';
// The card of a group, from its heading to the end of the card.
const cardOf = (markup, heading) => {
  const start = markup.indexOf(`${TITLE}${heading}`);
  return start < 0 ? '' : markup.slice(start, markup.indexOf('</section>', start));
};
// What one opened row holds below its head: up to the next row, or the end of its card.
const opened = (markup, id) => {
  const start = markup.indexOf(`<div class="upgrade-more-of" id="upgrade-of-${id}">`);
  if (start < 0) return '';
  const ends = [markup.indexOf('<div class="upgrade-row">', start), markup.indexOf('</section>', start)].filter((at) => at >= 0);
  return markup.slice(start, Math.min(...ends));
};

// window.gearscape as far as the view uses it: upgrades.get answers with `view`, or throws it; the account
// of the view is the active one.
function fakeApi(view, license = { unlocked: true, owner: false, hasLicense: true }) {
  return {
    license: { get: vi.fn(async () => { if (license instanceof Error) throw license; return license; }) },
    upgrades: { get: vi.fn(async () => { if (view instanceof Error) throw view; return view; }) },
    accounts: { state: vi.fn(async () => ({ activeId: view?.accountId ?? null })) },
  };
}

const SAMPLES = {};
beforeAll(async () => {
  for (const kind of UPGRADES_KINDS) SAMPLES[kind] = await upgradesSample(kind);
}, 60_000);
const sample = (kind) => structuredClone(SAMPLES[kind]);
const entriesOf = (data, key) => data.upgrades.groups.filter((group) => group.key === key).flatMap((group) => group.entries);
// The entries a sample shows at first.
const onList = (data) => data.upgrades.groups.flatMap((group) => group.entries.slice(0, group.shown));

describe('upgrades view', () => {
  it('is the view the contract describes', () => {
    expect(upgrades.id).toBe('upgrades');
    expect(upgrades.title).toBe('Upgrades');
    // The list is built from the wiki datasets, so it changes when those arrive; the account's own
    // changes arrive with it, which every view is loaded again for.
    expect(upgrades.reloadOn).toEqual(['data-status', 'sync-status']);
    expect(Object.keys(upgrades.actions)).toEqual(['market-answer', 'market-open', 'upgrade-open', 'upgrade-places', 'upgrade-more', 'upgrade-setup', 'upgrade-goal']);
    expect(Object.keys(upgrades.inputs)).toEqual(['upgrade-sort', 'upgrade-style-magic', 'upgrade-style-ranged', 'upgrade-style-melee']);
    expect(upgrades.smoke).toBeTypeOf('function');
  });

  describe('every state of the page', () => {
    it('upgrades view: no account', () => {
      const markup = render(sample('noAccount'));

      expect(markup).toContain('<div class="note-box connect-pointer">What to get next for your gear is shown here once an account is connected.');
      expect(markup).toContain('data-action="nav" data-view="dashboard"');
      expect(markup).not.toMatch(/upgrade-head|card-title/);
    });

    it('upgrades view: locked, it shows the unlock nudge instead of the list', () => {
      for (const data of [{ ...sample('noBank'), unlocked: false }, { ...sample('noAccount'), unlocked: false }, { upgrades: { locked: true }, unlocked: false }, { upgrades: { locked: true } }]) {
        const markup = render(data);
        expect(markup).toContain('Unlock Upgrades');
        expect(markup).toContain('Upgrades is part of the paid version of GearScape.');
        expect(markup).toContain('data-action="open-external"');
        expect(markup).not.toMatch(/upgrade-head|connect-pointer|Bank not known/);
      }
    });

    it('upgrades view: unlocked, it shows the normal content', () => {
      const markup = render({ ...sample('noBank'), unlocked: true });
      expect(markup).toContain('Bank not known');
      expect(markup).not.toContain('Unlock Upgrades');
    });

    it('upgrades view: a bank nobody synced says how to have it read, and lists nothing', () => {
      const markup = render(sample('noBank'));

      expect(markup).toContain('<div class="empty-title">Bank not known</div>');
      expect(markup).toContain('Open your bank once in RuneLite, then log out or install Account Data Exporter.');
      expect(markup).not.toMatch(/upgrade-head|card-title|Cash|Prices/);
    });

    it('draws each price band as a stop of a vertical timeline, the rows and their actions kept', () => {
      const markup = render(sample('list'));

      expect(markup).toContain('<div class="upgrade-band roadmap-phase"><div class="upgrade-band-title"><span class="roadmap-dot" aria-hidden="true"></span>Up to 1M</div>');
      expect(count(markup, 'class="upgrade-band roadmap-phase"')).toBe(2);
      expect(markup).toContain('data-action="upgrade-open"');
      expect(markup).toContain('data-action="upgrade-more"');
    });

    it('upgrades view: the list, by what can be bought now, what is worth saving for, and what is earned', () => {
      const data = sample('list');
      const markup = render(data);

      // One card a group: the price bands of "Worth saving for" are quiet headings inside one card, so no
      // heading stands twice.
      const titles = [...markup.matchAll(/<div class="card-title" role="heading" aria-level="2">([^<]*)<span class="card-count">([^<]*)<\/span>/g)].map(([, title, n]) => [title, n]);
      expect(titles).toEqual([['You can buy now', '9'], ['Worth saving for', '8'], ['To earn', '8']]);
      expect([...markup.matchAll(/<div class="upgrade-band-title"><span class="roadmap-dot" aria-hidden="true"><\/span>([^<]*)<\/div>/g)].map((match) => match[1])).toEqual(['Up to 1M', 'Up to 10M']);
      // The cash the split is made by, and the age of the prices, as facts above the list.
      expect(markup).toContain(`<span class="upgrades-fact-label">Cash</span><span class="upgrades-fact-val" title="${formatNumber(350_000)} gp in coins and platinum tokens">350K</span>`);
      expect(markup).toContain('<span class="upgrades-fact-label">Prices</span><span class="upgrades-fact-val">3 min ago</span>');
      // How the list is ordered, once and quietly, and what it leaves out, at the foot.
      expect(count(markup, sentence(reason('UPGRADE_ORDER')))).toBe(1);
      expect(markup).toContain('<div class="reason reason-quiet reason-info"><span class="reason-text">Ordered by how much higher the wiki lists');
      expect(markup.indexOf(sentence(data.upgrades.hidden))).toBeGreaterThan(markup.lastIndexOf('upgrade-head'));
      expect(markup).not.toContain(sentence(reason('UPGRADE_NONE')));
    });

    it('upgrades view: a row reads as the item, its slot and its price, and at how many bosses it is better', () => {
      const data = sample('list');
      const first = entriesOf(data, 'buy')[0];
      const markup = render(data);
      const [id, open, text] = heads(markup)[0];

      expect([id, open]).toEqual([first.id, false]);
      expect(first.name).toBe('Dragon boots');
      expect(text).toBe(`DB Dragon boots · Feet · ${formatGp(first.price)} ${reasonSentence(first.reason)}`);
      expect(text).toContain('Better than what you have at 5 bosses and for Slayer.');
      // The exact price under the pointer, and the wiki's picture beside the name.
      expect(markup).toContain(`<span class="upgrade-price" title="${formatNumber(first.price)} gp">${formatGp(first.price)}</span>`);
      expect(markup).toContain('<img class="item-icon" src="https://oldschool.runescape.wiki/images/Dragon_boots.png"');
      // Nothing of a row is opened at first.
      expect(markup).not.toContain('upgrade-place');
    });

    it('upgrades view: at most ten to buy and five a band, then "Show more"', () => {
      const data = sample('many');
      const markup = render(data);
      const buy = entriesOf(data, 'buy');
      expect(buy.length).toBeGreaterThan(10);

      expect(heads(cardOf(markup, 'You can buy now')).map(([id]) => id)).toEqual(buy.slice(0, 10).map((entry) => entry.id));
      const saving = cardOf(markup, 'Worth saving for');
      expect(heads(saving)).toHaveLength(10);
      // Each named by what it shows more of, for a reader that hears the button alone.
      expect([...markup.matchAll(/<button type="button" class="btn btn-sm upgrade-more" id="upgrade-more-([a-z0-9-]+)" data-action="upgrade-more" data-group="\1" aria-label="([^"]*)">Show more<\/button>/g)].map((match) => [match[1], match[2]]))
        .toEqual([['buy', 'Show more: You can buy now'], ['save-100000000', 'Show more: Worth saving for, up to 100M'], ['save-top', 'Show more: Worth saving for, above 100M']]);
      expect(markup).toContain('<div class="upgrade-band-title"><span class="roadmap-dot" aria-hidden="true"></span>Above 100M</div>');

      // Shown further: ten more to buy, five more of a band.
      const more = render(data, { shown: { buy: 20, 'save-top': 10 } });
      expect(heads(cardOf(more, 'You can buy now'))).toHaveLength(20);
      expect(heads(cardOf(more, 'Worth saving for'))).toHaveLength(5 + 8);
      expect(more).not.toContain('id="upgrade-more-save-top"');
    });

    it('upgrades view: the band above the highest is named by the highest of PRICE_BANDS', () => {
      expect(PRICE_BANDS.at(-1)).toBeNull();
      const data = sample('list');
      const band = entriesOf(data, 'save').length > 0 ? data.upgrades.groups.find((group) => group.key === 'save') : null;
      expect(band).not.toBeNull();
      data.upgrades.groups = [{ ...band, upTo: null }];
      expect(render(data)).toContain(`<div class="upgrade-band-title"><span class="roadmap-dot" aria-hidden="true"></span>Above ${formatGp(PRICE_BANDS.at(-2))}</div>`);
    });

    it('upgrades view: an ironman reads no price, no cash and no word of buying', () => {
      const markup = render(sample('ironman'));

      expect([...markup.matchAll(/<div class="card-title" role="heading" aria-level="2">([^<]*)</g)].map((match) => match[1])).toEqual(['Gear to go for', 'To earn']);
      expect(markup).not.toMatch(/upgrade-price|upgrades-fact|\bbuy\b|\bbought\b|\bsav(e|ing)\b|\bprices?\b|\bcash\b|\bgp\b|\bcoins\b/i);
      expect(heads(markup)[0][2]).toBe(`L Lightbearer · Ring ${reasonSentence(sample('ironman').upgrades.groups[0].entries[0].reason)}`);
    });

    it('upgrades view: cash that is not known gives one list with prices, and says the cash is not known', () => {
      const markup = render(sample('noCash'));

      expect([...markup.matchAll(/<div class="card-title" role="heading" aria-level="2">([^<]*)</g)].map((match) => match[1])).toEqual(['Gear to go for', 'To earn']);
      expect(markup).toContain('<span class="upgrades-fact-label">Cash</span><span class="upgrades-fact-val">not known</span>');
      expect(heads(markup)[0][2]).toMatch(/^L Lightbearer · Ring · 4\.47M Better than/);
    });

    it('upgrades view: an entry to earn has no price, and is earned as a goal of Next steps', () => {
      const data = sample('list');
      const earn = entriesOf(data, 'earn');
      const markup = render(data, { opened: { [earn[0].id]: true } });

      expect(heads(cardOf(markup, 'To earn')).map(([, , text]) => text.split(' Better')[0])).toEqual(earn.slice(0, 5).map((entry) => `${initialsOf(entry.name)} ${entry.name} · ${slotName(entry.slot)}`));
      expect(opened(markup, earn[0].id)).toContain(`<button type="button" class="btn btn-sm upgrade-goal" data-action="upgrade-goal" data-item="${earn[0].id}">Open in Next steps</button>`);
      // An entry that can be bought has no goal.
      const bought = entriesOf(data, 'buy')[0];
      expect(opened(render(data, { opened: { [bought.id]: true } }), bought.id)).not.toContain('upgrade-goal');

      // Where its goal stands in Next steps, said before the way to it.
      earn[0].step = reason('UPGRADE_EARN_STEP', { step: 'almost' });
      const own = opened(render(data, { opened: { [earn[0].id]: true } }), earn[0].id);
      expect(own).toContain(sentence(earn[0].step));
      expect(own.indexOf(sentence(earn[0].step))).toBeLessThan(own.indexOf('upgrade-goal'));
    });

    it('upgrades view: nothing to offer says so, without an empty card', () => {
      const markup = render(sample('nothing'));

      expect(markup).toContain(`<div class="empty-title">No upgrades found</div><div class="empty-desc">${sentence(reason('UPGRADE_NONE'))}</div>`);
      expect(markup).not.toMatch(/card-title|upgrade-head/);
      expect(markup).not.toContain(sentence(reason('UPGRADE_ORDER')));

      // What was left out is said under it too: nothing found is not all there is.
      const left = sample('nothing');
      left.upgrades.hidden = reason('UPGRADE_HIDDEN', { unread: 3, noGoal: 7 });
      const said = render(left);
      expect(said).toContain(sentence(left.upgrades.hidden));
      expect(said.indexOf(sentence(left.upgrades.hidden))).toBeGreaterThan(said.indexOf('No upgrades found'));
    });

    it('upgrades view: without the gear tables it says what has not arrived, not that nothing was found', () => {
      const markup = render(sample('noTables'));

      expect(markup).toContain('<div class="note-box">Some wiki data is not downloaded yet: ');
      expect(markup).toContain('Check the connection, then use Update wiki data under Settings.');
      expect(markup).not.toContain(sentence(reason('UPGRADE_NONE')));
      expect(markup).not.toMatch(/card-title|upgrade-head|empty-state/);
    });

    it('upgrades view: says how old a bank of more than a day is, and what wiki data is missing', () => {
      const markup = render(sample('listOld'));

      expect(markup).toContain('<div class="chip-row">');
      expect(markup).toContain('2 d ago');
      expect(markup).toContain('<div class="note-box">Some wiki data is not downloaded yet: ');
      expect(render(sample('list'))).not.toMatch(/chip-row|note-box/);
    });

    it('upgrades view: escapes what comes from the wiki', () => {
      const data = sample('hostile');
      const id = data.upgrades.groups[0].entries[0].id;
      const markup = render(data, { opened: { [id]: true } });

      expect(markup).not.toContain(HOSTILE);
      expect(markup).toContain(HOSTILE_ESCAPED);
    });
  });

  describe('a row opened', () => {
    it('upgrades view: names the bosses and the wiki choice, five at first, each with the way to its setup', () => {
      const data = sample('list');
      // One better at more than five places, the general Slayer setup among the first five.
      const entry = onList(data).find((each) => each.at.length > 5 && each.at.slice(0, 5).some((at) => at.activityId.startsWith('slayer:')));
      expect(entry).toBeDefined();
      const markup = render(data, { opened: { [entry.id]: true } });
      const own = opened(markup, entry.id);

      expect(heads(markup).find(([id]) => id === entry.id)[1]).toBe(true);
      expect(count(own, '<div class="upgrade-place">')).toBe(5);
      for (const at of entry.at.slice(0, 5)) {
        expect(own).toContain(`<div class="upgrade-place"><div class="reason reason-quiet reason-info"><span class="reason-text">${sentence(at.reason)}</span>`);
        // A boss opens on the setup the item is worn in; the general Slayer setup has no page of its own.
        if (at.activityId.startsWith('boss:')) {
          expect(own).toContain(`<button type="button" class="btn btn-sm upgrade-setup" data-action="upgrade-setup" data-item="${entry.id}" data-place="${at.activityId}" aria-label="Setup at ${escapeHtml(at.name)}: ${escapeHtml(at.setup)}">Setup</button>`);
        } else expect(own).not.toContain(`data-place="${at.activityId}"`);
      }
      for (const at of entry.at.slice(5)) expect(own).not.toContain(sentence(at.reason));
      expect(own).toContain(`<button type="button" class="btn btn-sm upgrade-places" id="upgrade-places-${entry.id}" data-action="upgrade-places" data-item="${entry.id}" aria-expanded="false">Show all ${entry.at.length}</button>`);
      // What it takes to wear it, last.
      expect(own.lastIndexOf(sentence(entry.wear))).toBeGreaterThan(own.lastIndexOf('upgrade-place'));
      // No number of damage anywhere.
      expect(words(own)).not.toMatch(/\d\s*(?:damage|dps|max hit)/i);

      // All of them, and back.
      const all = opened(render(data, { opened: { [entry.id]: true }, places: { [entry.id]: true } }), entry.id);
      expect(count(all, '<div class="upgrade-place">')).toBe(entry.at.length);
      expect(all).toContain('aria-expanded="true">Show fewer</button>');
    });

    it('upgrades view: an entry better at five places or fewer has no "Show all"', () => {
      const data = sample('list');
      const entry = entriesOf(data, 'buy').find((each) => each.at.length <= 5);
      const own = opened(render(data, { opened: { [entry.id]: true } }), entry.id);

      expect(count(own, '<div class="upgrade-place">')).toBe(entry.at.length);
      expect(own).not.toContain('data-action="upgrade-places"');
    });

    // That of another account is cleared when its list is loaded (load, below).
    it('upgrades view: an opened row of an entry not on screen, or of no entry, opens nothing', () => {
      const data = sample('many');
      const hidden = entriesOf(data, 'buy')[12];
      const markup = render(data, { opened: { [hidden.id]: true, 'no-such': true } });

      expect(markup).not.toContain('upgrade-place');
    });
  });

  describe('load', () => {
    it('asks for the list of the active account, and ties what was opened to that account', async () => {
      const view = await upgradesViewFor();
      const api = fakeApi(view);
      const state = { accountId: 'other', opened: { 1: true }, shown: { buy: 20 }, places: { 1: true } };

      const data = await upgrades.load(api, state);

      expect(api.upgrades.get).toHaveBeenCalledTimes(1);
      expect(data).toEqual({ upgrades: view, unlocked: true });
      expect(state).toEqual({ accountId: ACCOUNT });
      // The same account keeps it.
      Object.assign(state, { opened: { 1: true } });
      await upgrades.load(api, state);
      expect(state.opened).toEqual({ 1: true });
      // No account clears it as well.
      await upgrades.load(fakeApi(null), state);
      expect(state).toEqual({ accountId: null });
    });

    it('carries the unlock, and asks the list once for a locked account', async () => {
      const locked = fakeApi({ locked: true }, { unlocked: false, owner: false, hasLicense: false });
      locked.accounts.state = vi.fn(async () => ({ activeId: ACCOUNT }));

      expect(await upgrades.load(locked, {})).toEqual({ upgrades: { locked: true }, unlocked: false });
      expect(locked.upgrades.get).toHaveBeenCalledTimes(1);
      // The engine's word alone locks it, and a license that cannot be read fails closed.
      expect((await upgrades.load(fakeApi({ locked: true }), {})).unlocked).toBe(false);
      expect((await upgrades.load(fakeApi(await upgradesViewFor(), new Error('no license')), {})).unlocked).toBe(false);
    });

    it('asks again where another account became active while the list was built, so that no list stands under the name of another', async () => {
      const mine = await upgradesViewFor();
      const other = { ...structuredClone(mine), accountId: 'rsn:other' };
      // Asked while the other account was active, answered once this one is.
      const answers = [other, mine];
      const api = { license: { get: async () => ({ unlocked: true }) }, upgrades: { get: vi.fn(async () => answers.shift()) }, accounts: { state: vi.fn(async () => ({ activeId: ACCOUNT })) } };
      const state = { accountId: 'rsn:other', opened: { 1: true } };

      expect(await upgrades.load(api, state)).toEqual({ upgrades: mine, unlocked: true });
      expect(api.upgrades.get).toHaveBeenCalledTimes(2);
      expect(state).toEqual({ accountId: ACCOUNT });
      // Not without end: where the account keeps changing, the third answer stands, and the reload the next
      // change of the account brings asks again.
      const always = { license: { get: async () => ({ unlocked: true }) }, upgrades: { get: vi.fn(async () => other) }, accounts: { state: async () => ({ activeId: ACCOUNT }) } };
      expect(await upgrades.load(always, {})).toEqual({ upgrades: other, unlocked: true });
      expect(always.upgrades.get).toHaveBeenCalledTimes(3);
      // No account at all is no other account.
      const none = fakeApi(null);
      expect(await upgrades.load(none, {})).toEqual({ upgrades: null, unlocked: true });
      expect(none.upgrades.get).toHaveBeenCalledTimes(1);
    });

    it('fails as a whole when the list cannot be loaded', async () => {
      const failure = new Error('no list');
      await expect(upgrades.load(fakeApi(failure), {})).rejects.toBe(failure);
    });
  });

  describe('the style filter', () => {
    const atLine = () => ({ activityId: 'boss:x', name: 'X', variantId: 'v', setup: 'Melee', row: 1, from: null, current: null, gain: 0.1, reason: reason('UPGRADE_AT', { boss: 'X', setup: 'Melee', row: 1 }) });
    const styleEntry = (id, name, styles) => ({ id, name, image: null, slot: 'ring', score: 1, styles, bosses: 1, slayer: false, reason: reason('UPGRADE_IMPROVES', { n: 1 }), at: [atLine()] });
    const styleView = (entries) => ({ upgrades: { state: 'ok', accountId: ACCOUNT, ironman: false, gp: 0, bank: { known: false }, missing: [], order: reason('UPGRADE_ORDER'), hidden: null, none: entries.length === 0 ? reason('UPGRADE_NONE') : null, groups: [{ key: 'all', heading: 'Gear to go for', shown: 10, entries }] } });
    // A magic ring, a melee ring, a style-neutral ring and a melee/ranged hybrid.
    const FOUR = [styleEntry(1, 'Magic ring', ['magic']), styleEntry(2, 'Melee ring', ['melee']), styleEntry(3, 'Any ring', []), styleEntry(4, 'Hybrid ring', ['melee', 'ranged'])];
    const shownIds = (markup) => heads(markup).map(([id]) => id);

    it('shows three style boxes while the list has an entry, and none while it is empty', () => {
      const bar = render(styleView(FOUR));
      for (const input of ['upgrade-style-magic', 'upgrade-style-ranged', 'upgrade-style-melee']) expect(bar).toContain(`data-input="${input}"`);
      expect(render(styleView([]))).not.toContain('upgrade-filters');
    });

    it('with nothing ticked shows every entry', () => {
      expect(shownIds(render(styleView(FOUR)))).toEqual([1, 2, 3, 4]);
    });

    it('a ticked style keeps its own entries and the style-neutral ones, and drops the rest', () => {
      expect(shownIds(render(styleView(FOUR), { styles: { magic: true } }))).toEqual([1, 3]);
      // Melee keeps the melee-only, the melee/ranged hybrid and the style-neutral one.
      expect(shownIds(render(styleView(FOUR), { styles: { melee: true } }))).toEqual([2, 3, 4]);
      // Two ticked widen the list to either style.
      expect(shownIds(render(styleView(FOUR), { styles: { magic: true, ranged: true } }))).toEqual([1, 3, 4]);
    });

    it('says so, and shows no card, where the ticked styles leave nothing', () => {
      const markup = render(styleView([styleEntry(1, 'Magic ring', ['magic'])]), { styles: { melee: true } });
      expect(markup).toContain('No upgrades for those styles');
      expect(cardOf(markup, 'Gear to go for')).toBe('');
      // The generic "No upgrades found" is not shown: there are upgrades, the filter hid them.
      expect(markup).not.toContain('No upgrades found');
    });

    it('a box carries its ticked state', () => {
      const markup = render(styleView(FOUR), { styles: { ranged: true } });
      expect(markup).toContain('<input type="checkbox" data-input="upgrade-style-ranged" checked>');
      expect(markup).toContain('<input type="checkbox" data-input="upgrade-style-magic">');
    });

    it('a box turns its style on and off and shows the list again', async () => {
      const ctx = fakeContext(vi, { state: {} });
      await upgrades.inputs['upgrade-style-magic'](ctx, true);
      expect(ctx.state.styles).toEqual({ magic: true });
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      await upgrades.inputs['upgrade-style-ranged'](ctx, true);
      expect(ctx.state.styles).toEqual({ magic: true, ranged: true });
      await upgrades.inputs['upgrade-style-magic'](ctx, false);
      expect(ctx.state.styles).toEqual({ magic: false, ranged: true });
    });

    it('a row the filter hid is no row on screen, so it does not open', async () => {
      const ctx = fakeContext(vi, { data: styleView([styleEntry(1, 'Magic ring', ['magic'])]), state: { accountId: ACCOUNT, styles: { melee: true } } });
      await upgrades.actions['upgrade-open'](ctx, { item: '1' });
      expect(ctx.state.opened).toBeUndefined();
      expect(ctx.reload).not.toHaveBeenCalled();
    });
  });

  describe('the order control', () => {
    const at = (n) => Array.from({ length: n }, (unused, i) => ({ activityId: `boss:b${i}`, name: `B${i}`, variantId: 'v', setup: 'Melee', row: 1, from: null, current: null, gain: 0.1, reason: reason('UPGRADE_AT', { boss: `B${i}`, setup: 'Melee', row: 1 }) }));
    const entry = (id, name, price, places) => ({ id, name, image: null, slot: 'ring', score: 1, styles: [], bosses: places, slayer: false, price, reason: reason('UPGRADE_IMPROVES', { n: places }), at: at(places) });
    const viewOf = (entries, extra = {}) => ({ upgrades: { state: 'ok', accountId: ACCOUNT, ironman: false, gp: 0, bank: { known: false }, missing: [], order: reason('UPGRADE_ORDER'), hidden: null, none: null, groups: [{ key: 'all', heading: 'Gear to go for', shown: 10, entries }], ...extra } });
    const ids = (markup) => heads(markup).map(([id]) => id);
    // id, price, setups: A dear few-setup item, a cheap many-setup item, a dearest most-setup item.
    const THREE = [entry(1, 'A', 5_000_000, 2), entry(2, 'B', 1_000_000, 5), entry(3, 'C', 20_000_000, 9)];

    it('shows the sort control with every order for a non-ironman', () => {
      const markup = render(viewOf(THREE));
      expect(markup).toContain('data-input="upgrade-sort"');
      for (const key of ['best', 'setups', 'price', 'perSetup']) expect(markup).toContain(`<option value="${key}"`);
      // None while the list is empty.
      expect(render(viewOf([]))).not.toContain('data-input="upgrade-sort"');
    });

    it('defaults to the order the main process sent', () => {
      expect(ids(render(viewOf(THREE)))).toEqual([1, 2, 3]);
    });

    it('reorders within the group by most setups, lowest price, or price per setup', () => {
      expect(ids(render(viewOf(THREE), { upgradeSort: 'setups' }))).toEqual([3, 2, 1]);
      expect(ids(render(viewOf(THREE), { upgradeSort: 'price' }))).toEqual([2, 1, 3]);
      // A: 2.5M/setup, B: 0.2M/setup, C: ~2.22M/setup.
      expect(ids(render(viewOf(THREE), { upgradeSort: 'perSetup' }))).toEqual([2, 3, 1]);
    });

    it('shows the order explanation only in the default order', () => {
      expect(render(viewOf(THREE))).toContain('class="upgrades-order"');
      expect(render(viewOf(THREE), { upgradeSort: 'setups' })).not.toContain('class="upgrades-order"');
    });

    it('offers an ironman no price order', () => {
      const markup = render(viewOf(THREE, { ironman: true }));
      expect(markup).toContain('<option value="setups"');
      expect(markup).not.toContain('<option value="price"');
      expect(markup).not.toContain('<option value="perSetup"');
    });

    it('the select changes the order and shows the list again, ignoring an unknown value', async () => {
      const ctx = fakeContext(vi, { data: viewOf(THREE), state: {} });
      await upgrades.inputs['upgrade-sort'](ctx, 'setups');
      expect(ctx.state.upgradeSort).toBe('setups');
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      await upgrades.inputs['upgrade-sort'](ctx, 'bogus');
      expect(ctx.state.upgradeSort).toBe('setups');
    });

    it('an ironman cannot pick a price order through the handler', async () => {
      const ctx = fakeContext(vi, { data: viewOf(THREE, { ironman: true }), state: {} });
      await upgrades.inputs['upgrade-sort'](ctx, 'price');
      expect(ctx.state.upgradeSort).toBeUndefined();
      expect(ctx.reload).not.toHaveBeenCalled();
    });
  });

  describe('the actions', () => {
    it('upgrades view: a row opens and closes by its head, and only a row on screen', async () => {
      const data = sample('many');
      const [first, eleventh] = [entriesOf(data, 'buy')[0], entriesOf(data, 'buy')[10]];
      const ctx = fakeContext(vi, { data, state: { accountId: ACCOUNT } });

      await upgrades.actions['upgrade-open'](ctx, { item: String(first.id) });
      expect(ctx.state.opened).toEqual({ [first.id]: true });
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      await upgrades.actions['upgrade-open'](ctx, { item: String(first.id) });
      expect(ctx.state.opened).toEqual({});

      for (const item of [String(eleventh.id), 'x', undefined, '999999999']) await upgrades.actions['upgrade-open'](ctx, { item });
      expect(ctx.state.opened).toEqual({});
      expect(ctx.reload).toHaveBeenCalledTimes(2);
      // The head keeps the keyboard focus: it is written anew with its id.
      expect(focusSelector({ id: `upgrade-${first.id}`, dataset: {} })).toBe(`[id="upgrade-${first.id}"]`);
    });

    it('upgrades view: "Show more" shows as many again of its group, and the focus goes to the first of them', async () => {
      const data = sample('many');
      const ctx = fakeContext(vi, { data, state: { accountId: ACCOUNT } });

      await upgrades.actions['upgrade-more'](ctx, { group: 'buy' });
      await upgrades.actions['upgrade-more'](ctx, { group: 'save-top' });
      expect(ctx.state.shown).toEqual({ buy: 20, 'save-top': 10 });
      expect(ctx.focus).toHaveBeenLastCalledWith(`[id="upgrade-${entriesOf(data, 'save').filter((entry) => entry.price > 1e8)[5].id}"]`);
      // A group that shows all it holds, and one that is not there, are left as they are.
      await upgrades.actions['upgrade-more'](ctx, { group: 'save-top' });
      await upgrades.actions['upgrade-more'](ctx, { group: 'earn' });
      await upgrades.actions['upgrade-more'](ctx, { group: 'nothing' });
      expect(ctx.state.shown).toEqual({ buy: 20, 'save-top': 10 });
    });

    it('upgrades view: "Show all" turns over the places of an opened row', async () => {
      const data = sample('list');
      const entry = entriesOf(data, 'save').find((each) => each.at.length > 5);
      const ctx = fakeContext(vi, { data, state: { accountId: ACCOUNT, opened: { [entry.id]: true } } });

      await upgrades.actions['upgrade-places'](ctx, { item: String(entry.id) });
      expect(ctx.state.places).toEqual({ [entry.id]: true });
      await upgrades.actions['upgrade-places'](ctx, { item: String(entry.id) });
      expect(ctx.state.places).toEqual({});
      // Not of a row that is closed.
      const closed = entriesOf(data, 'save').find((each) => each.at.length > 5 && each.id !== entry.id);
      await upgrades.actions['upgrade-places'](ctx, { item: String(closed.id) });
      expect(ctx.state.places).toEqual({});
    });

    it('upgrades view: "Setup" opens the boss in the Bosses view on the setup where the item is worn', async () => {
      const data = sample('list');
      const entry = entriesOf(data, 'buy')[0];
      const at = entry.at.find((place) => place.activityId.startsWith('boss:'));
      const ctx = fakeContext(vi, { data, state: { accountId: ACCOUNT, opened: { [entry.id]: true } } });

      ctx.focus.mockReturnValue(true);

      await upgrades.actions['upgrade-setup'](ctx, { item: String(entry.id), place: at.activityId });

      // With the slot of the item open, which says what is worn there and why.
      expect(ctx.navigate.mock.calls).toEqual([['bosses', openBossPatch(ACCOUNT, at.activityId.slice('boss:'.length), at.variantId, entry.slot)]]);
      expect(ctx.navigate.mock.calls[0][1]).toMatchObject({ asked: { boss: at.activityId.slice('boss:'.length), variantId: at.variantId }, expanded: { [entry.slot]: true } });
      // The boss page opens at the top; the focus goes to that slot of its setup, which brings it into sight.
      expect(ctx.focus.mock.calls).toEqual([[`[id="doll-${entry.slot}"]`]]);
      // Where the setup draws no such slot, to the setup.
      const bare = fakeContext(vi, { data, state: { accountId: ACCOUNT, opened: { [entry.id]: true } } });
      bare.focus.mockReturnValue(false);
      await upgrades.actions['upgrade-setup'](bare, { item: String(entry.id), place: at.activityId });
      expect(bare.focus.mock.calls).toEqual([[`[id="doll-${entry.slot}"]`], [`[id="${BOSS_SETUP_ID}"]`]]);
    });

    it('upgrades view: "Setup" of a place not on screen, of the Slayer setup or of a closed row goes nowhere', async () => {
      const data = sample('list');
      const entry = entriesOf(data, 'buy')[0];
      const slayer = entry.at.find((place) => place.activityId.startsWith('slayer:'));
      expect(slayer).toBeDefined();
      const ctx = fakeContext(vi, { data, state: { accountId: ACCOUNT, opened: { [entry.id]: true } } });

      await upgrades.actions['upgrade-setup'](ctx, { item: String(entry.id), place: slayer.activityId });
      await upgrades.actions['upgrade-setup'](ctx, { item: String(entry.id), place: 'boss:no-such-boss' });
      await upgrades.actions['upgrade-setup'](ctx, { item: String(entriesOf(data, 'buy')[1].id), place: entriesOf(data, 'buy')[1].at[0].activityId });
      expect(ctx.navigate).not.toHaveBeenCalled();
    });

    it('upgrades view: an entry to earn opens its goal in Next steps', async () => {
      const data = sample('list');
      const entry = entriesOf(data, 'earn')[0];
      const ctx = fakeContext(vi, { data, state: { accountId: ACCOUNT, opened: { [entry.id]: true } } });

      await upgrades.actions['upgrade-goal'](ctx, { item: String(entry.id) });
      await upgrades.actions['upgrade-goal'](ctx, { item: String(entriesOf(data, 'buy')[0].id) });

      expect(ctx.navigate.mock.calls).toEqual([['next', nextGoalPatch(ACCOUNT, entry.goalId)]]);
    });
  });

  describe('a smoke run', () => {
    it('upgrades view: opens the first entry better at a boss, and that boss on its setup', async () => {
      const data = sample('list');
      const entry = entriesOf(data, 'buy')[0];
      const at = entry.at.find((place) => place.activityId.startsWith('boss:'));
      let context = fakeContext(vi, { data, state: { accountId: ACCOUNT } });
      const seen = [];
      const bosses = { data: { setup: { chosen: { variantId: at.variantId } } }, seen: (selector) => { seen.push(selector); return true; } };
      context.reload.mockImplementation(async () => { context = { ...context, data, seen: (selector) => { seen.push(selector); return selector === SMOKE_UPGRADES_SIGHTS.places; } }; });
      context.navigate.mockImplementation(async () => { context = bosses; });

      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await upgrades.smoke(() => context);
        expect(logged).not.toHaveBeenCalled();
      } finally {
        logged.mockRestore();
      }
      expect(seen).toEqual([SMOKE_UPGRADES_SIGHTS.places, SMOKE_UPGRADES_SIGHTS.setup]);
    });

    it('upgrades view: a smoke run fails where no entry is better at a boss, and does nothing without an account', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await upgrades.smoke(() => fakeContext(vi, { data: sample('noAccount') }));
        expect(logged).not.toHaveBeenCalled();
        await upgrades.smoke(() => fakeContext(vi, { data: sample('nothing') }));
        expect(logged.mock.calls.map((call) => call.join(' '))).toEqual(['The smoke steps of Upgrades failed: no entry is better at a boss']);
      } finally {
        logged.mockRestore();
      }
    });
  });
});

function slotName(slot) {
  return { weapon: 'Weapon', shield: 'Shield', head: 'Head', cape: 'Cape', neck: 'Neck', ammo: 'Ammunition', body: 'Body', legs: 'Legs', hands: 'Hands', feet: 'Feet', ring: 'Ring' }[slot];
}
