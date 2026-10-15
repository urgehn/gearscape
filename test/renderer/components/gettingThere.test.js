// Getting there: the card of a boss's page and of the Slayer view (plan task 7, 5.6, 5.8, D19).
// The views are the hand-written samples of samples.js, whose sentences are reasons of the
// catalogue, and one TravelView built from the travel fixtures with the shared code the main
// process runs.
import { describe, expect, it, vi } from 'vitest';
import { isAllowedExternal } from '../../../src/main/ipc.js';
import { FOLDS } from '../../../src/renderer/components/fold.js';
import { SMOKE_WAY_SELECTOR, drawnPlaces, gettingThere, placeKeyAt, smokeSeesWay, travelActions, unlockIds } from '../../../src/renderer/components/gettingThere.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { focusSelector } from '../../../src/renderer/frame.js';
import { formatDay } from '../../../src/shared/format.js';
import { ownedCounts, poolComplete } from '../../../src/shared/items/owned.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { SKILL_KEYS, xpForLevel } from '../../../src/shared/skills.js';
import { buildTravel, buildTravelShared } from '../../../src/shared/travel/travel.js';
import { FIXTURE_NOW, accountWith } from '../../shared/setup/data.js';
import { strategyPages, transportTable, travelIndex } from '../../shared/travel/data.js';
import { HOSTILE, HOSTILE_ESCAPED, NOW, TRAVEL_KINDS, TRAVEL_READ, count, fakeContext, travelSample } from '../views/samples.js';

const draw = (view, state = {}, options = {}) => toString(gettingThere(view, { now: NOW, ...state }, options));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const attributes = (markup, name) => [...markup.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1]);
// The sentences of a piece of markup, in the order they stand in.
const sentencesIn = (markup) => [...markup.matchAll(/<span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);
// Everything open: the other ways of every place of the samples, and the three folds of the card.
const OPEN = { 'test-dungeon': true, 'taverley-dungeon': true, 'test-cave': true, 'test-tower': true };
const ALL_FOLDS = { routeLocked: true, placesLocked: true, placesElsewhere: true };
const everything = (view) => draw(view, { open: OPEN, folds: ALL_FOLDS });

// The element that starts at `from` (an opening tag), to its closing tag.
function elementAt(markup, from) {
  const tag = markup.slice(from + 1, markup.slice(from + 1).search(/[ >]/) + from + 1);
  const pattern = new RegExp(`<${tag}\\b|</${tag}>`, 'g');
  pattern.lastIndex = from;
  let depth = 0;
  for (let match = pattern.exec(markup); match !== null; match = pattern.exec(markup)) {
    depth += match[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return markup.slice(from, match.index + match[0].length);
  }
  throw new Error(`no end for the element at ${from}`);
}
const first = (markup, start) => elementAt(markup, markup.indexOf(start));
const all = (markup, start) => {
  const found = [];
  for (let at = markup.indexOf(start); at >= 0; at = markup.indexOf(start, at + 1)) found.push(elementAt(markup, at));
  return found;
};
// The visible words of markup: its text without the tags, the entities read back.
const visible = (markup) => markup.replace(/<[^>]*>/g, ' ').replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim();
// The words of the head of each way of a piece of markup: its status and its methods.
const heads = (markup) => all(markup, '<div class="travel-way-head">').map(visible);
// Every reason of a TravelView, wherever it stands.
function reasonsOf(value) {
  if (Array.isArray(value)) return value.flatMap(reasonsOf);
  if (value === null || typeof value !== 'object') return [];
  if (typeof value.code === 'string' && typeof value.provenance === 'string') return [value];
  return Object.values(value).flatMap(reasonsOf);
}

describe('gettingThere', () => {
  it('gettingThere: a boss with one place shows the suggestion, its reason, the way\'s own words under it and the two controls', () => {
    const view = travelSample('boss');
    const markup = draw(view);
    const [place] = view.groups[0].places;
    const { route } = place;

    expect(markup.startsWith('<section class="card travel-card"><div class="card-header"><div class="card-title">Getting there</div></div>')).toBe(true);
    // The place's name opens its wiki page.
    expect(markup).toContain('<div class="travel-place"><div class="travel-place-head"><button type="button" class="link travel-place-name" data-action="open-external" data-url="https://oldschool.runescape.wiki/w/Test_Dungeon" title="Test Dungeon on the wiki">Test Dungeon</button></div>');
    // One place, not grouped: no heading.
    expect(markup).not.toContain('travel-group-title');

    const suggestion = first(markup, '<div class="travel-suggested">');
    // A dot and the word, then the methods the account can use, step by step: the Test ring (the
    // spell beside it is not open), then the fairy ring with its code.
    expect(suggestion).toContain('<div class="travel-way-head"><span class="travel-status travel-status-met">Suggested</span><span class="travel-steps"><span class="travel-step"><span class="travel-method">Test ring</span></span><span class="travel-then">then</span><span class="travel-step"><span class="travel-method">Fairy ring <span class="travel-code">BKR</span></span></span></span></div>');
    expect(first(suggestion, '<div class="travel-way-head">')).not.toContain('Test Teleport');
    expect(sentencesIn(suggestion)).not.toContain(sentence(reason('REQ_MISSING', { text: 'Magic 60', have: 45 })));
    // The lines of those methods, the reason of the suggestion, and the way's own words under it, in that order.
    expect(sentencesIn(suggestion)).toEqual([
      sentence(reason('KIT_ITEM', { item: 'Test ring', found: true })),
      sentence(reason('ROUTE_MARKED', { text: 'Fairytale II - Cure a Queen (partial completion)' })),
      sentence(route.suggestReason),
      sentence(route.suggested.text),
    ]);
    expect(suggestion).toContain(`<div class="travel-words"><div class="reason reason-quiet reason-info"><span class="reason-text">${sentence(route.suggested.text)}</span>`);
    // The two quiet controls: the other ways, and the fold of the ways that need an unlock.
    expect(markup).toContain('<button type="button" class="fold-toggle travel-more" id="travel-place-0" data-action="travel-place" data-place="0" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Other ways (3)</button>');
    expect(markup).toContain('<div class="fold travel-locked"><button type="button" class="fold-toggle" id="fold-routeLocked-0" data-action="fold" data-fold="routeLocked" data-key="0" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>1 more way needs an unlock.</button></div>');
    // Closed, neither shows what it holds.
    expect(markup).not.toContain('travel-others');
    expect(markup).not.toContain('Test transport system');
    expect(markup).not.toContain('From the wiki page');
    // Without a suggestion the route says that no way is known to be open.
    const none = travelSample('boss');
    none.groups[0].places[0].route = { ...route, suggested: null, suggestReason: reason('ROUTE_NONE_OPEN'), others: [route.suggested, ...route.others] };
    const noneMarkup = draw(none);
    expect(noneMarkup).not.toContain('travel-suggested');
    expect(sentencesIn(first(noneMarkup, '<div class="travel-route">'))[0]).toBe(sentence(reason('ROUTE_NONE_OPEN')));
    expect(noneMarkup).toContain('Other ways (4)');
  });

  it('gettingThere: other ways keep the wiki\'s order, their status words and why a way is not checked', () => {
    const view = travelSample('boss');
    const { route } = view.groups[0].places[0];
    const markup = draw(view, { open: { 'test-dungeon': true } });
    const others = first(markup, '<div class="travel-others">');

    expect(markup).toContain('id="travel-place-0" data-action="travel-place" data-place="0" aria-expanded="true"');
    // Ways 0, 2 and 4 of the wiki, in its order, each with a dot and its word.
    expect(heads(others)).toEqual(['not known Portal', 'not checked Scroll of redirection', 'open Test Ancient Teleport']);
    expect(others).toContain('<span class="travel-status travel-status-unknown">not known</span>');
    expect(others).toContain('<span class="travel-status travel-status-unchecked">not checked</span>');
    expect(others).toContain('<span class="travel-status travel-status-met">open</span>');
    // Why the scroll is not checked, and its words.
    const scroll = all(others, '<div class="travel-way">')[1];
    expect(sentencesIn(scroll)).toEqual([sentence(route.others[1].reasons[0]), sentence(route.others[1].text)]);
    // An open way's line: runes are not checked.
    expect(sentencesIn(all(others, '<div class="travel-way">')[2])[0]).toBe(sentence(reason('ROUTE_RUNES')));
    // The order is the view's: a view in another order is drawn in that one.
    const turned = travelSample('boss');
    turned.groups[0].places[0].route.others.reverse();
    expect(heads(first(draw(turned, { open: { 'test-dungeon': true } }), '<div class="travel-others">'))).toEqual(['open Test Ancient Teleport', 'not checked Scroll of redirection', 'not known Portal']);
  });

  it('gettingThere: the methods of a chain stand step by step', () => {
    const view = travelSample('boss');
    const { route } = view.groups[0].places[0];
    // The suggested way as another way: every method of each step, a choice side by side.
    route.others = [route.suggested];
    const markup = draw(view, { open: { 'test-dungeon': true } });
    const way = first(markup, '<div class="travel-others">');

    expect(way).toContain('<span class="travel-steps"><span class="travel-step"><span class="travel-method">Test ring</span><span class="travel-or">or</span><span class="travel-method">Test Teleport</span></span><span class="travel-then">then</span><span class="travel-step"><span class="travel-method">Fairy ring <span class="travel-code">BKR</span></span></span></span>');
    // And the lines of each method: what the spell misses as well.
    expect(sentencesIn(way)).toContain(sentence(reason('REQ_MISSING', { text: 'Magic 60', have: 45 })));
    // Three steps: two "then" between them.
    route.others[0].steps.push({ methods: [{ ...route.others[0].steps[1].methods[0], id: 'other:test boat', name: 'Test boat', code: null, connector: true, lines: [], unlocks: [] }] });
    const three = first(first(draw(view, { open: { 'test-dungeon': true } }), '<div class="travel-others">'), '<span class="travel-steps">');
    expect(count(three, '<span class="travel-then">then</span>')).toBe(2);
    expect(visible(three)).toBe('Test ring or Test Teleport then Fairy ring BKR then Test boat');
  });

  it('gettingThere: the locked ways are behind the fold with what each misses', () => {
    const view = travelSample('boss');
    const { route } = view.groups[0].places[0];
    const closed = draw(view);
    expect(closed).not.toContain('Test transport system');

    const markup = draw(view, { folds: { routeLocked: true } });
    const locked = first(markup, '<div class="fold travel-locked">');
    expect(locked).toContain('id="fold-routeLocked-0" data-action="fold" data-fold="routeLocked" data-key="0" aria-expanded="true"');
    expect(heads(locked)).toEqual(['locked Test transport system']);
    expect(locked).toContain('<span class="travel-status travel-status-locked">locked</span>');
    // Its condition, what its method misses, and its words.
    expect(sentencesIn(locked)).toEqual([sentence(route.locked[0].condition), sentence(route.locked[0].steps[0].methods[0].lines[0]), sentence(route.locked[0].text)]);
    // The fold is one choice for every place: the label counts the ways of its own place.
    const two = travelSample('konar');
    const both = draw(two, { folds: { routeLocked: true, placesElsewhere: true } });
    expect(attributes(both, 'id').filter((id) => id.startsWith('fold-routeLocked-'))).toEqual(['fold-routeLocked-0', 'fold-routeLocked-2']);
    expect(count(both, 'data-fold="routeLocked" data-key="0" aria-expanded="true"')).toBe(1);
  });

  it('gettingThere: I have this sends an id of the view on screen and its account', async () => {
    const view = travelSample('boss', { accountId: 'a1' });
    const markup = draw(view, { open: { 'test-dungeon': true } });
    const portal = 'travel:poh:portal@test-dungeon';

    // Beside the line that says the portal is not known.
    const way = all(first(markup, '<div class="travel-others">'), '<div class="travel-way">')[0];
    expect(way).toContain(`<div class="travel-unlocks"><button type="button" class="btn btn-sm travel-have" id="travel-have-0-1" data-action="travel-have" data-unlock="${portal}" data-have="yes" aria-label="I have this: A portal to Test Dungeon in your player-owned house" title="A portal to Test Dungeon in your player-owned house">I have this</button></div>`);
    expect(unlockIds(view)).toEqual(new Set(['travel:partial:fairytale-ii-cure-a-queen', portal]));

    const api = { account: { setUnlock: vi.fn(async () => ({ [portal]: true })) } };
    const actions = travelActions((ctx) => ctx.data.travel);
    const ctx = fakeContext(vi, { api, data: { travel: view } });
    await actions['travel-have'](ctx, { action: 'travel-have', unlock: portal, have: 'yes' });
    expect(api.account.setUnlock.mock.calls).toEqual([[portal, true, 'a1']]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);

    // Undo takes the mark back: null, never false.
    await actions['travel-have'](ctx, { action: 'travel-have', unlock: 'travel:partial:fairytale-ii-cure-a-queen', have: 'undo' });
    expect(api.account.setUnlock.mock.calls[1]).toEqual(['travel:partial:fairytale-ii-cure-a-queen', null, 'a1']);

    // An id the view on screen does not offer, or a have that is neither, sends nothing.
    for (const dataset of [{ unlock: 'travel:poh:portal@another-place', have: 'yes' }, { unlock: portal, have: 'no' }, { unlock: portal }, { have: 'yes' }]) {
      await actions['travel-have'](ctx, dataset);
    }
    // Nor does a view of no account, or none at all.
    await travelActions(() => ({ ...view, accountId: null }))['travel-have'](ctx, { unlock: portal, have: 'yes' });
    await travelActions(() => null)['travel-have'](ctx, { unlock: portal, have: 'yes' });
    expect(api.account.setUnlock).toHaveBeenCalledTimes(2);
    expect(ctx.reload).toHaveBeenCalledTimes(2);
    // The view is shown again even when storing failed.
    api.account.setUnlock.mockRejectedValueOnce(new Error('refused'));
    await expect(actions['travel-have'](ctx, { unlock: portal, have: 'yes' })).rejects.toThrow('refused');
    expect(ctx.reload).toHaveBeenCalledTimes(3);
  });

  it('gettingThere: a marked unlock shows Undo', () => {
    const markup = draw(travelSample('boss'));
    const suggestion = first(markup, '<div class="travel-suggested">');

    expect(suggestion).toContain('<button type="button" class="btn btn-sm travel-have" id="travel-have-0-0" data-action="travel-have" data-unlock="travel:partial:fairytale-ii-cure-a-queen" data-have="undo" aria-label="Undo: Fairytale II - Cure a Queen (partial completion)" title="Fairytale II - Cure a Queen (partial completion)">Undo</button>');
    expect(suggestion).not.toContain('I have this');
    // A marked unlock of another way is an Undo as well.
    const view = travelSample('boss');
    view.groups[0].places[0].route.others[0].steps[0].methods[0].unlocks[0].have = true;
    const others = first(draw(view, { open: { 'test-dungeon': true } }), '<div class="travel-others">');
    expect(others).toContain('data-unlock="travel:poh:portal@test-dungeon" data-have="undo"');
    expect(others).not.toContain('>I have this</button>');
  });

  it("gettingThere: a place's unread notes are quiet lines", () => {
    const view = travelSample('grouped');
    const markup = draw(view);
    const taverley = first(markup, '<div class="travel-place">');

    // After its name and facts, before its route.
    const note = view.groups[0].places[0].notes[0];
    expect(taverley).toContain(`<div class="reason-list"><div class="reason reason-quiet reason-info"><span class="reason-text">${sentence(note)}</span><span class="reason-src reason-src-wiki" role="img" aria-label="Wiki" title="Wiki"></span></div></div><div class="travel-route">`);
    // The facts as quiet words: the amount, and only what is true.
    expect(taverley).toContain('<span class="travel-facts"><span class="travel-fact"><span class="travel-fact-label">Amount</span>12</span><span class="travel-fact">Multicombat</span><span class="travel-fact">Safespot</span></span>');
    expect(taverley).not.toContain('Cannon');
    // An access that is not known stands in the row, quietly.
    const unknown = travelSample('grouped');
    unknown.groups[0].places[0].access = [reason('REQ_UNKNOWN', { text: 'Test Quest' })];
    expect(sentencesIn(first(draw(unknown), '<div class="travel-place">'))[0]).toBe(sentence(reason('REQ_UNKNOWN', { text: 'Test Quest' })));
  });

  it('gettingThere: the intro and the closing notes open with Other ways', () => {
    const view = travelSample('boss');
    const { route } = view.groups[0].places[0];
    expect(draw(view)).not.toContain(sentence(route.intro));

    const others = first(draw(view, { open: { 'test-dungeon': true } }), '<div class="travel-others">');
    // First the section's opening words and closing notes, then the ways, then the source.
    expect(others.indexOf(sentence(route.intro))).toBeLessThan(others.indexOf(sentence(route.notes[0])));
    expect(others.indexOf(sentence(route.notes[0]))).toBeLessThan(others.indexOf('<div class="travel-way">'));
    expect(others.endsWith(`<button type="button" class="link travel-source" data-action="open-external" data-url="https://oldschool.runescape.wiki/w/Test_Dungeon">From the wiki page Test Dungeon, section Transportation, read ${formatDay(TRAVEL_READ)}</button></div>`)).toBe(true);

    // A route with no other way but words of the wiki opens them under "Wiki notes".
    const words = travelSample('boss');
    words.groups[0].places[0].route.others = [];
    expect(draw(words)).toContain('data-place="0" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Wiki notes</button>');
    // With neither there is no control.
    words.groups[0].places[0].route.intro = null;
    words.groups[0].places[0].route.notes = [];
    expect(draw(words)).not.toContain('travel-more');
  });

  it('gettingThere: a route with nothing to open shows its source under the line that says why none is suggested', () => {
    // A section of which GearScape reads no way: the page is one click away, where the wiki lists them.
    const view = travelSample('boss');
    const place = view.groups[0].places[0];
    Object.assign(place.route, { suggested: null, suggestReason: reason('ROUTE_NOT_READ', { page: 'Test Dungeon' }), others: [], locked: [], lockedReason: null, intro: null, notes: [] });
    const route = first(draw(view), '<div class="travel-route">');
    expect(route).toContain(sentence(reason('ROUTE_NOT_READ', { page: 'Test Dungeon' })));
    expect(route.indexOf('class="link travel-source"')).toBeGreaterThan(route.indexOf(sentence(reason('ROUTE_NOT_READ', { page: 'Test Dungeon' }))));
    expect(route).not.toContain('travel-more');
    // A route with ways to open keeps its source at the end of what it opens.
    expect(first(draw(travelSample('boss')), '<div class="travel-route">')).not.toContain('travel-source');
  });

  it('gettingThere: a missing dataset is a notice, not ROUTE_NO_PAGE', () => {
    const markup = draw(travelSample('missing'));

    expect(markup).toContain('<div class="note-box">Some wiki data is not downloaded yet: Places and monster pages. The places and ways below may be incomplete. Check the connection, then use Update wiki data under Settings.</div>');
    // The place stands, without a route and without a sentence that there is none.
    expect(markup).toContain('Taverley Dungeon</button>');
    expect(markup).not.toContain('travel-route');
    expect(markup).not.toContain('GearScape reads no wiki page');
    expect(markup).not.toContain(sentence(reason('ROUTE_NONE_OPEN')));
    // A place whose page GearScape reads none of says so, in its row.
    const grouped = draw(travelSample('grouped'));
    expect(grouped).toContain(`<div class="travel-route"><div class="reason reason-quiet reason-info"><span class="reason-text">${sentence(reason('ROUTE_NO_PAGE', { place: 'Test Cave' }))}</span>`);
    expect(grouped).not.toContain('note-box');
  });

  it('gettingThere: a dataset that is still downloading is said to be downloading, not to want the connection checked', () => {
    // The first start: travel-pages downloads in the background (about half a minute).
    const downloading = draw({ ...travelSample('missing'), loading: ['travel-pages'] });
    expect(downloading).toContain('<div class="note-box">Some wiki data is still downloading: Places and monster pages. The places and ways below are shown without it until it arrives.</div>');
    expect(downloading).not.toContain('Check the connection');
    // One that is downloading and one that is not: each is said as it is.
    const both = draw({ ...travelSample('missing'), missing: ['gear-tables', 'travel-pages'], loading: ['travel-pages'] });
    expect(both).toContain('Some wiki data is still downloading: Places and monster pages.');
    expect(both).toContain('Some wiki data is not downloaded yet: Wiki gear tables. The places and ways below may be incomplete. Check the connection');
    // A view without the field says what it said.
    expect(draw(travelSample('missing'))).toContain('Some wiki data is not downloaded yet: Places and monster pages.');
  });

  it("gettingThere: grouped places stand under their monster's name", () => {
    const markup = draw(travelSample('grouped'));

    expect(markup).toContain('<div class="slot-title travel-group-title">The whole task</div><div class="travel-places"><div class="travel-place">');
    expect(markup).toContain('<div class="slot-title travel-group-title">Baby blue dragon</div><div class="travel-places"><div class="travel-place">');
    expect(markup.indexOf('The whole task')).toBeLessThan(markup.indexOf('Taverley Dungeon'));
    expect(markup.indexOf('Taverley Dungeon')).toBeLessThan(markup.indexOf('>Baby blue dragon<'));
    expect(markup.indexOf('>Baby blue dragon<')).toBeLessThan(markup.indexOf('Test Cave</button>'));
    // The second group's place is the second drawn: its controls carry its index.
    expect(placeKeyAt(travelSample('grouped'), '1')).toBe('test-cave');
    // A picked monster's places stand without a heading, with the note that they are the task's.
    const picked = draw(travelSample('picked'));
    expect(picked).not.toContain('travel-group-title');
    expect(sentencesIn(picked)[0]).toBe(sentence(reason('PLACE_TASK_WIDE', { monster: 'Baby blue dragon' })));
  });

  it('gettingThere: locked places are behind their fold', () => {
    const view = travelSample('grouped');
    const closed = draw(view);
    expect(closed).toContain('<div class="fold travel-places-locked"><button type="button" class="fold-toggle" id="fold-placesLocked" data-action="fold" data-fold="placesLocked" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>1 more place needs an unlock.</button></div>');
    expect(closed).not.toContain('Test Tower');

    const open = first(draw(view, { folds: { placesLocked: true } }), '<div class="fold travel-places-locked">');
    // The place with what it misses, and no route: it cannot be entered.
    expect(open).toContain('Test Tower</button>');
    expect(sentencesIn(open)).toEqual([sentence(reason('REQ_MISSING', { text: 'The Fremennik Exiles' }))]);
    expect(open).not.toContain('travel-route');
    // At the foot of the card, after the groups.
    const markup = draw(view, { folds: { placesLocked: true } });
    expect(markup.indexOf('Test Cave</button>')).toBeLessThan(markup.indexOf('fold-placesLocked'));
  });

  it("gettingThere: a Konar task's other places are behind the fold placesElsewhere", () => {
    const view = travelSample('konar');
    const closed = draw(view);
    expect(sentencesIn(closed)[0]).toBe(sentence(reason('PLACE_ASSIGNED', { area: 'Taverley Dungeon', master: 'Konar quo Maten' })));
    expect(closed).toContain('<div class="fold travel-elsewhere"><button type="button" class="fold-toggle" id="fold-placesElsewhere" data-action="fold" data-fold="placesElsewhere" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>2 more places the wiki lists for this task. Only kills in Taverley Dungeon count.</button></div>');
    expect(closed).not.toContain('Test Cave');
    // Opened, as rows of their own with their routes and controls, numbered after the assigned place.
    const open = first(draw(view, { folds: { placesElsewhere: true } }), '<div class="fold travel-elsewhere">');
    expect(open).toContain('Test Cave</button>');
    expect(open).toContain('id="travel-place-2" data-action="travel-place" data-place="2"');
    expect(drawnPlaces(view).map((place) => place.key)).toEqual(['taverley-dungeon', 'test-cave', 'test-dungeon']);
    expect(placeKeyAt(view, '2')).toBe('test-dungeon');
  });

  it('gettingThere: hostile names and texts are escaped', () => {
    const view = travelSample('konar');
    const [place] = view.groups[0].places;
    place.label = HOSTILE;
    place.facts.amount = HOSTILE;
    place.notes = [reason('PLACE_NOTE', { text: HOSTILE })];
    const { route } = place;
    route.suggested.text = reason('ROUTE_WIKI', { text: HOSTILE });
    route.suggested.steps[1].methods[0].name = HOSTILE;
    route.suggested.steps[1].methods[0].code = HOSTILE;
    route.suggested.steps[1].methods[0].unlocks[0] = { id: HOSTILE, text: HOSTILE, have: true };
    route.source.page = HOSTILE;
    route.source.section = HOSTILE;
    route.intro = reason('ROUTE_WIKI', { text: HOSTILE });
    view.groups[0].label = HOSTILE;
    view.groups[0].monster = HOSTILE;
    view.notes = [reason('PLACE_ASSIGNED', { area: HOSTILE, master: HOSTILE })];
    view.elsewhere.reason = reason('PLACE_ELSEWHERE', { n: 2, area: HOSTILE });
    view.elsewhere.places[0].label = HOSTILE;
    view.missing = [HOSTILE];

    const markup = everything(view);
    expect(markup).not.toContain('<img');
    expect(count(markup, HOSTILE_ESCAPED)).toBeGreaterThanOrEqual(14);
    // The source keeps to the wiki, whatever its title holds.
    for (const url of attributes(markup, 'data-url')) expect(isAllowedExternal(url), url).toBe(true);
    // A place whose address is no page of the wiki has no button.
    const elsewhere = travelSample('grouped');
    elsewhere.groups[0].places[0].wikiUrl = 'https://example.com/x';
    expect(draw(elsewhere)).toContain('<span class="travel-place-name">Taverley Dungeon</span>');
  });

  it('gettingThere: a smoke run looks for a suggestion or an opened other way in the card, and says so in one line when the page shows none', () => {
    // Every part of the selector is a class the card draws: a suggestion, and the other ways of a
    // place once its control is open.
    expect(SMOKE_WAY_SELECTOR).toBe('.travel-card .travel-place .travel-suggested, .travel-card .travel-place .travel-others .travel-way');
    const markup = draw(travelSample('boss'), { open: { [travelSample('boss').groups[0].places[0].key]: true } });
    for (const name of ['travel-card', 'travel-place', 'travel-suggested', 'travel-others', 'travel-way']) expect(markup, name).toMatch(new RegExp(`class="([^"]* )?${name}( [^"]*)?"`));

    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const seen = vi.fn(() => true);
      smokeSeesWay({ seen }, 'the page of the boss "Vorkath"');
      expect(seen.mock.calls).toEqual([[SMOKE_WAY_SELECTOR]]);
      expect(logged).not.toHaveBeenCalled();

      // Not seen, and a context that cannot look: one line each, which fails a smoke run.
      smokeSeesWay({ seen: () => false }, 'the page of the boss "Vorkath"');
      smokeSeesWay({}, 'the Slayer view with "Blue dragon" picked');
      expect(logged.mock.calls).toEqual([
        ['The smoke steps of Getting there failed: the page of the boss "Vorkath" shows no way'],
        ['The smoke steps of Getting there failed: the Slayer view with "Blue dragon" picked shows no way'],
      ]);
    } finally {
      logged.mockRestore();
    }
  });

  it('gettingThere: every control has an id', () => {
    for (const kind of TRAVEL_KINDS) {
      const markup = everything(travelSample(kind));
      const ids = attributes(markup, 'id');
      expect(ids.filter((id, i) => ids.indexOf(id) !== i), kind).toEqual([]);
      for (const tag of markup.match(/<button [^>]*>/g) ?? []) {
        const action = tag.match(/ data-action="([^"]*)"/)?.[1];
        if (action === 'open-external') continue;
        const id = tag.match(/ id="([^"]*)"/)?.[1] ?? null;
        expect(id, tag).not.toBeNull();
        expect(focusSelector({ id, dataset: {} }), tag).toBe(`[id="${id}"]`);
      }
    }
    // The ids of the buttons of the unlocks stay the same whatever is open.
    const closed = attributes(draw(travelSample('boss')), 'id').filter((id) => id.startsWith('travel-have-'));
    const open = attributes(everything(travelSample('boss')), 'id').filter((id) => id.startsWith('travel-have-'));
    expect(closed).toEqual(['travel-have-0-0']);
    expect(open).toEqual(['travel-have-0-0', 'travel-have-0-1']);
    // The folds of the card are folds of fold.js.
    for (const name of ['routeLocked', 'placesLocked', 'placesElsewhere']) expect(FOLDS).toContain(name);
  });

  it('gettingThere: every sentence is a reason line', () => {
    for (const kind of TRAVEL_KINDS) {
      const view = travelSample(kind);
      const markup = everything(view);
      // Every reason of the view stands in the card as its sentence, but the labels of the folds,
      // which their controls carry. The places that need an unlock are drawn without their route,
      // and the suggestion names the methods the account can use, with their lines alone.
      const labels = [view.lockedReason, view.elsewhere?.reason, ...drawnPlaces(view).map((place) => place.route?.lockedReason)].filter(Boolean).map(sentence);
      const said = sentencesIn(markup);
      const drawn = { ...view, lockedPlaces: view.lockedPlaces.map(({ route: _route, ...place }) => place) };
      const unused = drawnPlaces(view).flatMap((place) => (place.route?.suggested?.steps ?? []).flatMap((step) => step.methods.filter((method) => method.status !== 'met').flatMap((method) => method.lines)));
      for (const given of reasonsOf(drawn).filter((entry) => !unused.includes(entry))) {
        const text = sentence(given);
        if (labels.includes(text)) expect(markup, `${kind}: ${text}`).toContain(`</span>${text}</button>`);
        else expect(said, `${kind}: ${text}`).toContain(text);
      }
      // What else the card writes are words of its own: its heading, the labels of its controls,
      // the words of a status and of a fact, the names the view gives, the notice and the source.
      const own = markup
        .replace(/<span class="reason-text">[^<]*<\/span>/g, '')
        .replace(/<button [^>]*class="link travel-source"[^>]*>[^<]*<\/button>/g, '')
        .replace(/<div class="note-box">[^<]*<\/div>/g, '');
      const names = new Set([
        ...drawnPlaces(view).concat(view.lockedPlaces).map((place) => escapeHtml(place.label)),
        ...view.groups.map((group) => group.label).filter(Boolean).map(escapeHtml),
      ]);
      for (const place of drawnPlaces(view)) {
        for (const way of [place.route?.suggested, ...(place.route?.others ?? []), ...(place.route?.locked ?? [])].filter(Boolean)) {
          for (const step of way.steps) for (const method of step.methods) names.add(escapeHtml(method.name)).add(method.code ?? '');
        }
        if (place.facts.amount) names.add(escapeHtml(place.facts.amount));
      }
      const UI = ['Getting there', 'The whole task', 'Suggested', 'open', 'not known', 'not checked', 'locked', 'or', 'then', 'I have this', 'Undo', 'Amount', 'Multicombat', 'Cannon', 'Safespot', 'Wiki notes', ...labels];
      const texts = [...own.matchAll(/>([^<]+)</g)].map((match) => match[1].trim()).filter((text) => text !== '');
      for (const text of texts) {
        expect(UI.includes(text) || names.has(text) || /^Other ways \(\d+\)$/.test(text), `${kind}: "${text}"`).toBe(true);
      }
    }
  });

  it('gettingThere: shows no time, distance or rank that GearScape computed', () => {
    for (const kind of TRAVEL_KINDS) {
      const view = travelSample(kind);
      // What the card writes beside the wiki's own words (a way, a note, the opening words): the
      // facts of a row and the counts of the folds are the wiki's and the view's, and are allowed.
      const wikiWords = reasonsOf(view).filter((given) => given.provenance === 'WIKI').map(sentence);
      let markup = everything(view);
      for (const words of wikiWords) markup = markup.replaceAll(`<span class="reason-text">${words}</span>`, '');
      const text = visible(markup.replace(/<button [^>]*class="link travel-source"[^>]*>[^<]*<\/button>/g, '').replace(/<span class="travel-fact">.*?<\/span><\/span>/g, ''));
      expect(text, kind).not.toMatch(/\b(?:seconds?|minutes?|hours?|ticks?|tiles?|squares?|metres?|meters?|km|fastest|quickest|shortest|nearest|closest|rank(?:ed)?|best|#\d|\d+(?:st|nd|rd|th))\b/i);
      // A number GearScape shows is a count of a fold or of the other ways, a level the account
      // has or lacks, or the code of a fairy ring; none is a time or a distance.
      const numbers = text.replace(/\b(?:Other ways \(\d+\)|\d+ more (?:way|ways|place|places) (?:needs?|the wiki)|Magic 60|You have 45)/g, '').match(/\d+/g) ?? [];
      expect(numbers, kind).toEqual([]);
    }
  });

  it('gettingThere: a failure is one notice in the card, and no view no card', () => {
    const failed = draw(null, {}, { failed: true });
    expect(failed).toBe('<section class="card travel-card"><div class="card-header"><div class="card-title">Getting there</div></div><div class="travel-body"><div class="note-box">Getting there could not be shown because of an error in GearScape. The rest of the page is not affected.</div></div></section>');
    expect(draw(travelSample('boss'), {}, { failed: true })).toBe(failed);
    expect(draw(null)).toBe('');
    expect(draw(undefined)).toBe('');
    // A view that holds nothing to say draws no card; one that says there is no place does.
    expect(draw({ ...travelSample('none'), notes: [] })).toBe('');
    expect(sentencesIn(draw(travelSample('none')))).toEqual([sentence(reason('PLACE_NONE', { subject: 'Blue Dragons' }))]);
  });

  it('gettingThere: travel-place opens and closes the other ways of the place it names', () => {
    const view = travelSample('grouped');
    const actions = travelActions((ctx) => ctx.data.travel);
    const ctx = fakeContext(vi, { data: { travel: view } });

    actions['travel-place'](ctx, { place: '0' });
    expect(ctx.state.travelOpen).toEqual({ 'taverley-dungeon': true });
    actions['travel-place'](ctx, { place: '1' });
    expect(ctx.state.travelOpen).toEqual({ 'taverley-dungeon': true, 'test-cave': true });
    actions['travel-place'](ctx, { place: '0' });
    expect(ctx.state.travelOpen).toEqual({ 'test-cave': true });
    expect(ctx.reload).toHaveBeenCalledTimes(3);
    // An index that names no place drawn with its route changes nothing.
    for (const place of ['2', '-1', 'x', undefined, '00000']) expect(actions['travel-place'](ctx, { place })).toBeUndefined();
    expect(travelActions(() => null)['travel-place'](ctx, { place: '0' })).toBeUndefined();
    expect(ctx.state.travelOpen).toEqual({ 'test-cave': true });
    expect(ctx.reload).toHaveBeenCalledTimes(3);
  });

  it('gettingThere: draws a view built from the travel fixtures', () => {
    // The Barrows of the fixtures, from its strategy page's section, for an account of level 70
    // without quests and with nothing found: the shared code's own view.
    const pages = Object.fromEntries(strategyPages().map((page) => [page.title, { ...page, checkedAt: FIXTURE_NOW, stale: false }]));
    const shared = buildTravelShared({
      bossPage: [],
      catalogue: [{ key: 'barrows-chests', name: 'Barrows Chests', strategyPage: 'Barrows/Strategies', places: [{ key: 'barrows', page: 'Barrows', label: 'Barrows', for: null }] }],
      slayer: null,
      gearTables: { order: Object.keys(pages), pages },
      slayerTasks: { order: [], pages: {} },
      travelPages: { pages: {}, order: [], checkedAt: FIXTURE_NOW },
      tables: { transports: transportTable(), travelPages: { generatedAt: '2026-10-14', places: [], monsterPages: [], konarAreas: [] } },
      index: travelIndex(),
      quests: null,
    });
    const skills = Object.fromEntries(SKILL_KEYS.map((key) => [key, { level: 70, xp: xpForLevel(70), rank: null }]));
    const account = accountWith({ quests: {}, skills, bank: [], inventory: [], equipment: [], manual: {} });
    const reqCtx = { account, counts: ownedCounts(account), complete: poolComplete(account), kcOf: () => null, onTaskFor: () => 'unknown' };
    const view = buildTravel(shared, { subject: { kind: 'boss', key: 'barrows-chests' }, account, reqCtx });

    const [place] = drawnPlaces(view);
    expect(place.route.source.page).toBe('Barrows/Strategies');
    const markup = draw(view, { open: { barrows: true }, folds: ALL_FOLDS });
    expect(markup).toContain('<div class="card-title">Getting there</div>');
    expect(markup).toContain('data-url="https://oldschool.runescape.wiki/w/Barrows"');
    // Every sentence of the view stands in the card (the labels of the folds on their controls).
    const said = sentencesIn(markup);
    const labels = [place.route.lockedReason].filter(Boolean).map(sentence);
    // The suggestion names the methods the account can use, with their lines alone.
    const unused = (place.route.suggested?.steps ?? []).flatMap((step) => step.methods.filter((method) => method.status !== 'met').flatMap((method) => method.lines));
    for (const given of reasonsOf(view).filter((entry) => !unused.includes(entry))) {
      const text = sentence(given);
      if (labels.includes(text)) expect(markup).toContain(`</span>${text}</button>`);
      else expect(said).toContain(text);
    }
    // Every way of the route is drawn once, with its words.
    const ways = [place.route.suggested, ...place.route.others, ...place.route.locked].filter(Boolean);
    expect(ways.length).toBeGreaterThan(3);
    expect(count(markup, '<div class="travel-words">')).toBe(ways.length + (place.route.intro || place.route.notes.length > 0 ? 1 : 0));
  });
});
