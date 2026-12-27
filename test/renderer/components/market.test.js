// The question where a character plays: what stands on a page without prices, the line of the Account view with its steps, what
// is asked of a record of an unknown market, and what the controls of all three send. The whole texts stand here once more, so
// that a word that is changed is changed on purpose.
import { describe, expect, it, vi } from 'vitest';
import { MARKET_ACTIONS, MARKET_FIELDS, closedMarket } from '../../../src/renderer/components/market/handlers.js';
import { lostPast, marketQuestion, playsOn, recordMarket } from '../../../src/renderer/components/market/question.js';
import { toString } from '../../../src/renderer/html.js';
import { readSheet, readSource, sheetRules, tokens } from '../styles.js';
import { fakeContext } from '../views/samples.js';

const ACCOUNT = 'hash:1';
const HOUR = 60 * 60_000;
const T = Date.UTC(2026, 11, 20, 12);

// A MarketView (shared/market/view.js), of a main that was seen in the game where nothing else is said.
const viewOf = (over = {}) => ({
  name: 'Test Main', market: 'main', basis: 'seen', ask: null, doubt: null, listed: false, isFirstSight: false, canUndo: null,
  periods: [{ id: 'p1', market: 'main', from: { after: null, by: T }, to: null, basis: 'seen' }], canSay: [], wasLost: false, ...over,
});
const settled = (market, over) => viewOf({ market, periods: [{ id: 'p1', market, from: { after: null, by: T }, to: null, basis: 'seen' }], ...over });
const unknown = (ask, over) => viewOf({ market: 'unknown', basis: null, ask, periods: [], ...over });
// One that was on Hardcore Worlds first. now: the market of the period it is in, null while the player has to say.
const movedTo = (now, over) => viewOf({
  market: now ?? 'unknown', ask: now === null ? 'now' : null, doubt: now === null ? 'moved' : null, canSay: now === 'main' ? ['hardcore', 'main'] : ['hardcore'],
  periods: [
    { id: 'p1', market: 'hardcore', from: { after: null, by: T }, to: { after: T, by: T + HOUR }, basis: 'seen' },
    { id: 'p2', market: now, from: { after: T, by: T + HOUR }, to: null, basis: 'player' },
  ],
  ...over,
});
const DOUBTS = ['moved', 'said-main', 'said-hardcore'];
const inDoubt = (doubt, over) => (doubt === 'moved' ? movedTo(null, over) : unknown('now', { doubt, periods: [{ id: 'p1', market: null, from: { after: null, by: T }, to: null, basis: 'player' }], ...over }));

// Every state a view can be in, for what holds in all of them.
const STATES = {
  'settled main': settled('main'),
  'settled hardcore': settled('hardcore'),
  waiting: unknown('waiting'),
  now: unknown('now'),
  unsure: unknown('unsure'),
  listed: unknown('now', { listed: true }),
  'waiting, with a wrong clock': unknown('waiting', { isClockWrong: true }),
  'now, with a wrong clock': unknown('now', { isClockWrong: true }),
  'moved, and answered': movedTo('main', { canUndo: 'e1' }),
  'a lost file': settled('main', { wasLost: true, canSay: ['main'] }),
  'a lost file, not known': unknown('now', { wasLost: true }),
  ...Object.fromEntries(DOUBTS.map((doubt) => [doubt, inDoubt(doubt)])),
};
const DRAFTS = [{}, { marketOpen: true }, { marketOpen: true, marketPick: 'main' }, { marketOpen: true, marketPick: 'hardcore' }, { marketProblem: 'saved' }];
const everyMarkup = () => Object.entries(STATES).flatMap(([name, view]) => DRAFTS.flatMap((state) => [
  [`${name}, on a page without prices`, toString(marketQuestion(view, state))],
  [`${name}, on Account`, toString(playsOn(view, state))],
]));

const ENTITIES = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' };
const read = (text) => text.replace(/&(?:lt|gt|quot|amp|#39);/g, (entity) => ENTITIES[entity]);
// The texts of a piece of markup as they are read, each element's own by itself.
const textsOf = (safe) => toString(safe).split(/<[^>]*>/).map((text) => read(text).trim()).filter((text) => text !== '');
// Its buttons: { label, id, data: as the page hands it to a handler }.
const buttonsOf = (safe) => [...toString(safe).matchAll(/<button ([^>]*)>([^<]*)<\/button>/g)].map(([, attributes, label]) => {
  const all = Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, read(value)]));
  const data = Object.fromEntries(Object.entries(all).filter(([name]) => name.startsWith('data-')).map(([name, value]) => [name.slice(5), value]));
  return { label: read(label), id: all.id, data };
});
const buttonOf = (safe, label) => {
  const found = buttonsOf(safe).filter((button) => button.label === label);
  expect(found, label).toHaveLength(1);
  return found[0];
};

const TITLE = 'Where does Test Main play?';
const WHY = "Hardcore Worlds have their own prices. GearScape can't tell where this character plays, so it shows no prices until you choose.";
const LATER = 'You can change this later on the Account page.';
const LISTED = "You're listed on the Hardcore Worlds hiscores, and the levels match. That doesn't settle it, because characters that move to the main game stay on that list.";
const WAITING = "GearScape doesn't know yet where Test Main plays, so there are no prices. It finds out by itself when you play with RuneLite open.";
const UNSURE = "There are no prices, because GearScape doesn't know where Test Main plays.";
const CLOCK_WAITING = "There are no prices, because GearScape doesn't know where Test Main plays. It can't find out by itself while your computer's clock is wrong.";
const CLOCK = "Your computer's clock is wrong, so GearScape can't find this out by itself.";
const CLOCK_REFUSED = "Your computer's clock is wrong, so GearScape can't tell from when this counts. Set the clock right and try again.";
const HARDCORE = 'GearScape has no prices for Hardcore Worlds yet. Those of the main game would be wrong for Test Main.';
const SAVED = 'Saved. You can change it on the Account page.';
const NOT_SAVED = "GearScape couldn't save that. It counts until you close GearScape.";
const LOST = 'GearScape lost what it knew about where Test Main played. Older trades are listed but not counted.';
const FOLLOWS = 'Prices follow your new answer. What you paid and your trades stay as they are.';
const PLAIN_BUTTONS = ['Main game', 'Hardcore Worlds', "I'm not sure"];
const DOUBT_TEXTS = {
  moved: 'Test Main played on Hardcore Worlds and is now on an ordinary world. Where does it play now?',
  'said-main': 'You chose the main game for Test Main, but GearScape saw it on a Hardcore world. Where does it play?',
  'said-hardcore': 'You chose Hardcore Worlds for Test Main, but GearScape saw it on an ordinary world. Where does it play?',
};
// Each button of each doubt, in its order, with what it sends.
const DOUBT_ANSWERS = {
  moved: [['Main game', 'main', 'since'], ['Hardcore Worlds', 'hardcore', 'since'], ['It was always the main game', 'main', 'always'], ["I'm not sure", 'unsure', 'since']],
  'said-main': [
    ['Main game', 'main', 'since'], ['It was always Hardcore Worlds', 'hardcore', 'always'], ['It moved to Hardcore Worlds', 'hardcore', 'moved'], ["I'm not sure", 'unsure', 'since'],
  ],
  'said-hardcore': [
    ['Hardcore Worlds', 'hardcore', 'since'], ['It was always the main game', 'main', 'always'], ['It moved to the main game', 'main', 'moved'], ["I'm not sure", 'unsure', 'since'],
  ],
};

// A handler's context, with a bridge whose answers can be given.
const accept = () => vi.fn(async () => ({ ok: true }));
const refuse = (error) => vi.fn(async () => ({ ok: false, error }));
const on = ({ state = {}, data = null, market = {} } = {}) =>
  fakeContext(vi, { api: { market: { answer: accept(), undo: accept(), record: accept(), ...market } }, data, state: { accountId: ACCOUNT, ...state } });
// Presses a button of a piece of markup, as the page does it.
const press = (ctx, { data: { action, ...dataset } }, event) => MARKET_ACTIONS[action](ctx, dataset, event);
// Lets a view draw itself at every reload, and answers focus() as the page does: false where the element is not there. load: what
// the load() of the view does with its state first.
function drawnBy(ctx, draw, load = () => {}) {
  const page = { markup: toString(draw(ctx.state)), focus: null };
  ctx.reload = vi.fn(async () => {
    load(ctx.state);
    Object.assign(page, { markup: toString(draw(ctx.state)), focus: null });
  });
  ctx.focus = vi.fn((selector) => {
    const isThere = page.markup.includes(` ${selector.slice(1, -1)}`);
    if (isThere) page.focus = selector;
    return isThere;
  });
  return page;
}
const drafts = ({ state }) => Object.fromEntries(MARKET_FIELDS.filter((field) => field in state).map((field) => [field, state[field]]));

describe('a page without prices', () => {
  it.each([
    ['asks where the character plays', unknown('now'), {}, [TITLE, WHY, ...PLAIN_BUTTONS, LATER]],
    ['says that a match in the hiscores settles nothing', unknown('now', { listed: true }), {}, [TITLE, WHY, LISTED, ...PLAIN_BUTTONS, LATER]],
    ['waits with one line while the game may still tell', unknown('waiting'), {}, [WAITING, 'Choose it yourself']],
    ['asks at once where the player wants to choose', unknown('waiting'), { marketOpen: true }, [TITLE, WHY, ...PLAIN_BUTTONS, LATER]],
    ['has one line after "I\'m not sure"', unknown('unsure'), {}, [UNSURE, 'Choose']],
    ['asks again where the player wants to choose after all', unknown('unsure'), { marketOpen: true }, [TITLE, WHY, ...PLAIN_BUTTONS, LATER]],
    // No world tells anything while the time is not known, so nothing may promise that it will.
    ['does not wait for the game where the clock is wrong', unknown('waiting', { isClockWrong: true }), {}, [CLOCK_WAITING, 'Choose it yourself']],
    ['says so after "I\'m not sure" too', unknown('unsure', { isClockWrong: true }), {}, [CLOCK_WAITING, 'Choose']],
    ['says so where it asks', unknown('now', { isClockWrong: true, listed: true }), {}, [TITLE, WHY, LISTED, CLOCK, ...PLAIN_BUTTONS, LATER]],
    ['says why there are none for Hardcore Worlds', settled('hardcore'), {}, [HARDCORE, 'Change where it plays']],
    ...DOUBTS.map((doubt) => [`asks in the doubt ${doubt}`, inDoubt(doubt), {}, [TITLE, DOUBT_TEXTS[doubt], ...DOUBT_ANSWERS[doubt].map(([label]) => label), LATER]]),
    ['keeps to the doubt after "I\'m not sure"', inDoubt('said-main', { ask: 'unsure' }), { marketOpen: true },
      [TITLE, DOUBT_TEXTS['said-main'], ...DOUBT_ANSWERS['said-main'].map(([label]) => label), LATER]],
    // A doubt is asked about at once, and whoever is asked is looked for on that list.
    ...DOUBTS.map((doubt) => [`says in the doubt ${doubt} too that a match in the hiscores settles nothing`, inDoubt(doubt, { listed: true }), {},
      [TITLE, DOUBT_TEXTS[doubt], LISTED, ...DOUBT_ANSWERS[doubt].map(([label]) => label), LATER]]),
  ])('%s', (what, view, state, texts) => {
    expect(textsOf(marketQuestion(view, state))).toEqual(texts);
  });

  it('has nothing to say to a settled main, whatever was open before', () => {
    for (const view of [null, undefined, settled('main'), movedTo('main'), settled('main', { basis: 'player', canUndo: 'e1' })]) {
      expect(marketQuestion(view, {})).toBe('');
      expect(marketQuestion(view, { marketOpen: true, marketPick: 'hardcore' })).toBe('');
    }
  });

  it('asks about every market it cannot read, and takes none for the main game', () => {
    for (const market of ['unknown', 'other', null, undefined, 'toString']) {
      expect(textsOf(marketQuestion(viewOf({ market }), {})), String(market)).toEqual([TITLE, WHY, ...PLAIN_BUTTONS, LATER]);
    }
  });

  it('leads from the line for Hardcore Worlds to the Account page', () => {
    expect(buttonOf(marketQuestion(settled('hardcore'), {}), 'Change where it plays').data).toEqual({ action: 'nav', view: 'account' });
  });

  it('speaks of "this character" where there is no name', () => {
    for (const name of [null, '', undefined]) {
      const texts = (view, state = {}) => textsOf(marketQuestion({ ...view, name }, state));
      expect(texts(unknown('now'))[0]).toBe('Where does this character play?');
      expect(texts(unknown('waiting'))[0]).toBe(WAITING.replace('Test Main', 'this character'));
      expect(texts(unknown('unsure'))[0]).toBe(UNSURE.replace('Test Main', 'this character'));
      expect(texts(settled('hardcore'))[0]).toBe(HARDCORE.replace('Test Main', 'this character'));
      expect(texts(inDoubt('moved'))[1]).toBe(DOUBT_TEXTS.moved.replace('Test Main', 'This character'));
      expect(texts(inDoubt('said-main'))[1]).toBe(DOUBT_TEXTS['said-main'].replace('Test Main', 'this character'));
      expect(texts(inDoubt('said-hardcore'))[1]).toBe(DOUBT_TEXTS['said-hardcore'].replace('Test Main', 'this character'));
      expect(textsOf(lostPast(settled('main', { name, wasLost: true })))[0]).toBe(LOST.replace('Test Main', 'this character'));
    }
  });
});

describe('the markup in every state', () => {
  it('writes a name out, whatever is in it', () => {
    const name = '<b>x & "y"';
    let seen = 0;
    for (const [state, view] of Object.entries(STATES)) {
      for (const draft of DRAFTS) {
        for (const drawn of [marketQuestion({ ...view, name }, draft), playsOn({ ...view, name }, draft)]) {
          expect(toString(drawn), state).not.toContain('<b>');
          if (toString(drawn).includes('&lt;b&gt;x &amp; &quot;y&quot;')) seen += 1;
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
    expect(textsOf(marketQuestion(unknown('now', { name }), {}))[0]).toBe(`Where does ${name} play?`);
  });

  it('has one box at most, and gives no two elements one id', () => {
    let boxes = 0;
    for (const [state, markup] of everyMarkup()) {
      const ids = [...markup.matchAll(/ id="([^"]*)"/g)].map((match) => match[1]);
      expect(ids.filter((id, i) => ids.indexOf(id) !== i), state).toEqual([]);
      boxes += ids.filter((id) => id === 'market-box').length;
    }
    expect(boxes).toBeGreaterThan(20);
  });

  it('can be used with the keyboard: buttons that take the focus and are found again, and a box that can be given it', () => {
    for (const [state, markup] of everyMarkup()) {
      const [openings, real] = [markup.match(/<button\b/g) ?? [], markup.match(/<button type="button"[^>]* id="[\w-]+"[^>]* data-action="[\w-]+"/g) ?? []];
      expect(real, state).toHaveLength(openings.length);
      expect(markup, state).not.toMatch(/<button[^>]*(?:tabindex| disabled)/);
      expect(markup, state).not.toMatch(/<(?!button)[^>]*data-action/);
      for (const [box] of markup.matchAll(/<[^>]*id="market-box"[^>]*>/g)) {
        expect(box, state).toContain('tabindex="-1"');
        // It has a name: its own, or that of an element that is there.
        const [, by] = /aria-labelledby="([^"]*)"/.exec(box) ?? [];
        if (by === undefined) expect(box, state).toMatch(/aria-label="[^"]+"/);
        else expect(markup, state).toContain(`id="${by}"`);
        // Why it is asked is read out with it, where that is said.
        const [, why] = /aria-describedby="([^"]*)"/.exec(box) ?? [];
        expect(why, state).toBe(markup.includes('id="market-why"') ? 'market-why' : undefined);
      }
    }
  });

  // Until the next page is drawn the state may name the next account already, so a button keeps the one it was drawn for.
  it('names in every button that sends something the account it was drawn for', () => {
    const accountId = 'rsn:"a" <b>';
    let seen = 0;
    const hold = (what, drawn, account) => {
      for (const { label, data } of buttonsOf(drawn).filter(({ data: { action } }) => ['market-answer', 'market-undo', 'market-record'].includes(action))) {
        expect(data.account, `${what}, ${label}`).toBe(account);
        seen += 1;
      }
    };
    for (const [what, view] of Object.entries(STATES)) {
      for (const draft of DRAFTS) {
        for (const draw of [marketQuestion, playsOn, lostPast]) {
          hold(what, draw(view, { ...draft, accountId }), accountId);
          // Where the state names none, neither does the button.
          for (const state of [draft, { ...draft, accountId: null }]) hold(what, draw(view, state), undefined);
        }
      }
    }
    for (const isSaid of [false, true]) {
      hold('a record', recordMarket(movedTo('main'), { id: 'o1', market: 'unknown', isSaid, accountId }), accountId);
      hold('a record', recordMarket(movedTo('main'), { id: 'o1', market: 'unknown', isSaid }), undefined);
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('has no style of its own and no class without a rule in market.css', () => {
    const styled = sheetRules('market.css').flatMap(({ selectors }) => selectors).join(' ');
    const classes = new Set([...everyMarkup().map(([, markup]) => markup), toString(recordMarket(movedTo('main'), { id: 'o1', market: 'unknown' }))]
      .flatMap((markup) => [...markup.matchAll(/ class="([^"]*)"/g)].flatMap((match) => match[1].split(' '))).filter((name) => name.startsWith('market-')));
    expect(classes.size).toBeGreaterThan(4);
    for (const name of classes) expect(styled, name).toMatch(new RegExp(`\\.${name}(?![\\w-])`));
    for (const [state, markup] of everyMarkup()) expect(markup, state).not.toMatch(/ style=/);
  });

  it('takes its colours from the look of the app', () => {
    const known = tokens();
    const css = readSheet('market.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    const used = [...css.matchAll(/var\((--[\w-]+)\)/g)].map((match) => match[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) expect(known.has(name), name).toBe(true);
  });
});

describe('the words', () => {
  const FILE = 'src/renderer/components/market/words.js';
  const code = (file) => readSource(file).replace(/^\s*\/\/.*$/gm, '');

  it('have no dash for punctuation, and none that belongs to the wiki, to RuneLite or to a promise', () => {
    const words = code(FILE);
    expect(words).toContain('Hardcore Worlds');
    expect(words).not.toMatch(/[\u2013\u2014]| - |--/);
    expect(words).not.toMatch(/connection|download|main save|cleared|approved|complete/i);
  });

  // Whatever is drawn is there: a text that is written into the markup is found by its being on the page and not in that file.
  it('stand in one file', () => {
    const words = code(FILE);
    const markup = code('src/renderer/components/market/question.js');
    expect(words.match(/Hardcore Worlds/g).length).toBeGreaterThan(5);
    // What stands between two tags of a template, and the names given to a screen reader, are values and never words.
    expect([...markup.matchAll(/>([^<>`$]*[A-Za-z]{2}[^<>`$]*)</g)].map((match) => match[1])).toEqual([]);
    expect(markup).not.toMatch(/aria-label="[^$]/);
    expect(markup).not.toMatch(/['"`][A-Z][a-z]+[ '"`]/);
    expect(code('src/renderer/components/market/handlers.js')).not.toMatch(/['"`][A-Z][a-z]+[ '"`]/);
  });
});

describe('the line of the Account page', () => {
  it.each([
    [settled('main'), 'Plays on: Main game, seen in the game', 'Change'],
    [settled('main', { basis: 'history' }), 'Plays on: Main game, seen in the game', 'Change'],
    [settled('main', { basis: 'player' }), 'Plays on: Main game, chosen by you', 'Change'],
    [settled('hardcore'), 'Plays on: Hardcore Worlds, seen in the game', 'Change'],
    [settled('hardcore', { basis: 'player' }), 'Plays on: Hardcore Worlds, chosen by you', 'Change'],
    [unknown('waiting'), 'Plays on: not known', 'Choose'],
    [unknown('now'), 'Plays on: not known', 'Choose'],
    [unknown('unsure'), 'Plays on: not known', 'Choose'],
    // The word of the player is in doubt, so it is not said that he chose what is not known.
    ...DOUBTS.map((doubt) => [inDoubt(doubt, { basis: 'player' }), 'Plays on: not known', 'Choose']),
  ])('stands there for every account and can be changed %#', (view, line, button) => {
    expect(textsOf(playsOn(view, {}))).toEqual([line, button]);
  });

  it('says of no market it cannot read that it is the main game', () => {
    for (const market of ['other', null, undefined]) expect(textsOf(playsOn(viewOf({ market }), {}))).toEqual(['Plays on: not known', 'Choose']);
  });

  it('is not there before there is an answer', () => {
    expect(playsOn(null, {})).toBe('');
    expect(playsOn(undefined, { marketOpen: true })).toBe('');
  });

  it('has no frame, also while it asks', () => {
    for (const view of Object.values(STATES)) expect(toString(playsOn(view, { marketOpen: true }))).not.toContain('note-box');
    expect(toString(marketQuestion(unknown('now'), {}))).toContain('note-box');
  });

  it('offers to take the last answer back while that can be done', () => {
    const drawn = playsOn(settled('main', { basis: 'player', canUndo: 'e7' }), {});
    expect(textsOf(drawn)).toEqual(['Plays on: Main game, chosen by you', 'Change', 'Take it back']);
    expect(buttonOf(drawn, 'Take it back').data).toEqual({ action: 'market-undo', event: 'e7' });
  });
});

describe('changing where a character plays', () => {
  const first = (view) => textsOf(playsOn(view, { marketOpen: true })).slice(1);
  const second = (view, market) => playsOn(view, { marketOpen: true, marketPick: market });
  const sent = (drawn) => buttonsOf(drawn).filter(({ data }) => data.action === 'market-answer').map(({ label, data: { market, when } }) => [label, market, when]);

  it('begins with the other market, and with that of now too where an earlier period has another', () => {
    expect(first(settled('main'))).toEqual(['Hardcore Worlds', 'Keep it as it is']);
    expect(first(settled('hardcore'))).toEqual(['Main game', 'Keep it as it is']);
    expect(first(movedTo('main'))).toEqual(['Main game', 'Hardcore Worlds', 'Keep it as it is']);
    // An earlier period nobody could tell is another one too: only so can it be put right.
    const back = movedTo('hardcore');
    expect(first(back)).toEqual(['Main game', 'Keep it as it is']);
    expect(first({ ...back, periods: [{ ...back.periods[0], market: null }, back.periods[1]] })).toEqual(['Main game', 'Hardcore Worlds', 'Keep it as it is']);
    expect(buttonOf(playsOn(movedTo('main'), { marketOpen: true }), 'Main game').data).toEqual({ action: 'market-open', market: 'main' });
  });

  it('goes on with since when, by what there is to put right', () => {
    const always = (market) => ['It was always so', market, 'always'];
    const now = (market) => ['From now on', market, 'now'];
    const since = (market) => ['Since it moved', market, 'since'];
    expect(sent(second(settled('main'), 'hardcore'))).toEqual([always('hardcore'), now('hardcore')]);
    expect(sent(second(settled('hardcore'), 'main'))).toEqual([always('main'), now('main')]);
    expect(sent(second(movedTo('main'), 'hardcore'))).toEqual([always('hardcore'), since('hardcore'), now('hardcore')]);
    // The present period has that market already: only the ones before it can be meant.
    expect(sent(second(movedTo('main'), 'main'))).toEqual([always('main')]);
  });

  it('says which market was picked and what follows, and can be left as it is at each step', () => {
    const drawn = second(settled('main'), 'hardcore');
    expect(textsOf(drawn)).toEqual([
      'Plays on: Main game, seen in the game', 'Hardcore Worlds', 'It was always so', 'From now on', 'Keep it as it is', FOLLOWS,
    ]);
    for (const step of [drawn, playsOn(settled('main'), { marketOpen: true })]) expect(buttonOf(step, 'Keep it as it is').data).toEqual({ action: 'market-close' });
  });

  it('goes back to the first step where the market that was picked can no longer be', () => {
    expect(textsOf(second(settled('hardcore'), 'hardcore')).slice(1)).toEqual(['Main game', 'Keep it as it is']);
    expect(textsOf(second(settled('hardcore'), 'nonsense')).slice(1)).toEqual(['Main game', 'Keep it as it is']);
  });

  it('asks the question of the other pages where the market is not known, doubt and all', () => {
    for (const view of [unknown('waiting'), unknown('now'), unknown('unsure'), unknown('now', { listed: true }), ...DOUBTS.map((doubt) => inDoubt(doubt))]) {
      const box = marketQuestion(view, { marketOpen: true });
      const drawn = playsOn(view, { marketOpen: true });
      expect(sent(drawn)).toEqual(sent(box));
      expect(sent(drawn).length).toBeGreaterThan(2);
      expect(textsOf(drawn).filter((text) => text !== 'Keep it as it is')).toEqual(['Plays on: not known', ...textsOf(box)]);
      expect(buttonOf(drawn, 'Keep it as it is').data).toEqual({ action: 'market-close' });
    }
  });
});

describe('a past that was lost', () => {
  it.each([['main', 'It was always the main game'], ['hardcore', 'It was always Hardcore Worlds']])('is put right with one click for %s', (market, label) => {
    const view = settled(market, { wasLost: true, canSay: [market] });
    expect(textsOf(lostPast(view))).toEqual([LOST, label]);
    expect(buttonOf(lostPast(view), label).data).toEqual({ action: 'market-answer', market, when: 'always' });
    expect(toString(playsOn(view, {}))).toContain(toString(lostPast(view)));
  });

  it('is told without a guess while the market of now is not known', () => {
    expect(textsOf(lostPast(unknown('now', { wasLost: true })))).toEqual([LOST]);
    expect(textsOf(playsOn(unknown('now', { wasLost: true }), {}))).toEqual(['Plays on: not known', 'Choose', LOST]);
  });

  it('is not spoken of where nothing was lost', () => {
    for (const view of [null, undefined, settled('main'), unknown('now')]) expect(lostPast(view)).toBe('');
    expect(textsOf(playsOn(settled('main'), {}))).toEqual(['Plays on: Main game, seen in the game', 'Change']);
  });
});

describe('a record', () => {
  const both = movedTo('main');

  it('of an unknown market can be said to be of each market the character played in', () => {
    const drawn = recordMarket(both, { id: 'o1', market: 'unknown', about: 'the purchase of 5 Dec' });
    expect(buttonsOf(drawn).map(({ label, data }) => [label, data])).toEqual([
      ['Main game', { action: 'market-record', record: 'o1', market: 'main' }],
      ['Hardcore Worlds', { action: 'market-record', record: 'o1', market: 'hardcore' }],
    ]);
    // The same two words stand beside many records, so a screen reader is told which one it is.
    expect(toString(drawn)).toContain('aria-label="Main game, the purchase of 5 Dec"');
    expect(textsOf(recordMarket(settled('main', { wasLost: true, canSay: ['main'] }), { id: 'o1', market: 'unknown' }))).toEqual(['Main game']);
  });

  it('is not asked about where its market is known, or where there is nothing to say', () => {
    expect(recordMarket(both, { id: 'o1', market: 'main' })).toBe('');
    expect(recordMarket(both, { id: 'o1', market: 'hardcore' })).toBe('');
    expect(recordMarket(settled('main'), { id: 'o1', market: 'unknown' })).toBe('');
    expect(recordMarket(null, { id: 'o1', market: 'unknown' })).toBe('');
  });

  it('that the player spoke of says so, and the word can be taken back', () => {
    for (const market of ['main', 'hardcore', 'unknown']) {
      const drawn = recordMarket(both, { id: 'o1', market, isSaid: true });
      expect(textsOf(drawn)).toEqual(['You said so', 'Take it back']);
      expect(buttonOf(drawn, 'Take it back').data).toEqual({ action: 'market-record', record: 'o1', market: '' });
    }
  });
});

describe('an answer', () => {
  it.each(DOUBTS.flatMap((doubt) => DOUBT_ANSWERS[doubt].map((answer) => [doubt, ...answer])))('in the doubt %s, "%s", is sent as %s, %s', async (doubt, label, market, when) => {
    const ctx = on();
    await press(ctx, buttonOf(marketQuestion(inDoubt(doubt), {}), label));
    expect(ctx.api.market.answer.mock.calls).toEqual([[{ accountId: ACCOUNT, market, when }]]);
  });

  it.each([['Main game', 'main'], ['Hardcore Worlds', 'hardcore'], ["I'm not sure", 'unsure']])('without a doubt, "%s", is sent as %s', async (label, market) => {
    const ctx = on();
    await press(ctx, buttonOf(marketQuestion(unknown('now'), {}), label));
    expect(ctx.api.market.answer.mock.calls).toEqual([[{ accountId: ACCOUNT, market, when: 'since' }]]);
  });

  it('closes what was open and says that it is saved, where the keyboard goes on', async () => {
    const ctx = on({ state: { marketOpen: true, marketPick: 'hardcore', marketProblem: 'not-saved' } });
    const seen = [];
    ctx.reload = vi.fn(async () => { seen.push(drafts(ctx)); });
    await MARKET_ACTIONS['market-answer'](ctx, { market: 'hardcore', when: 'now' });
    // The page is drawn with it, and only then is there something to give the focus to.
    expect(seen).toEqual([{ marketProblem: 'saved' }]);
    expect(ctx.focus.mock.calls).toEqual([['[id="market-notice"]']]);
    for (const drawn of [marketQuestion(null, ctx.state), marketQuestion(settled('main'), ctx.state)]) {
      expect(textsOf(drawn)).toEqual([SAVED]);
      expect(toString(drawn)).toMatch(/id="market-notice"[^>]*role="status"[^>]*tabindex="-1"/);
    }
    expect(textsOf(marketQuestion(settled('hardcore'), ctx.state))).toEqual([SAVED, HARDCORE, 'Change where it plays']);
    expect(textsOf(playsOn(settled('main'), ctx.state))).toEqual([SAVED, 'Plays on: Main game, seen in the game', 'Change']);
  });

  it('that could not be written down counts all the same, and is told so', async () => {
    const ctx = on({ state: { marketOpen: true }, market: { answer: refuse('not-saved') } });
    await MARKET_ACTIONS['market-answer'](ctx, { market: 'main', when: 'since' });
    expect(drafts(ctx)).toEqual({ marketProblem: 'not-saved' });
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(textsOf(marketQuestion(null, ctx.state))).toEqual([NOT_SAVED]);
    expect(toString(marketQuestion(null, ctx.state))).toContain('role="alert"');
  });

  it('that was refused changes nothing, so the question stays open', async () => {
    const ctx = on({ state: { marketOpen: true, marketPick: 'main' }, market: { answer: refuse('anything') } });
    await MARKET_ACTIONS['market-answer'](ctx, { market: 'main', when: 'now' });
    expect(drafts(ctx)).toEqual({ marketOpen: true, marketPick: 'main', marketProblem: 'anything' });
    expect(textsOf(marketQuestion(null, ctx.state))).toEqual(['That did not work, and nothing was changed. Try again.']);
  });

  it('from now on is not taken while the clock is wrong, and the player is told what to do', async () => {
    const view = settled('main');
    const ctx = on({ state: { marketOpen: true, marketPick: 'hardcore' }, market: { answer: refuse('clock-wrong') } });
    await press(ctx, buttonOf(playsOn(view, ctx.state), 'From now on'));
    expect(drafts(ctx)).toEqual({ marketOpen: true, marketPick: 'hardcore', marketProblem: 'clock-wrong' });
    expect(textsOf(playsOn(view, ctx.state))[0]).toBe(CLOCK_REFUSED);
    expect(toString(playsOn(view, ctx.state))).toContain('role="alert"');
  });

  it('that comes back null, because the account changed, writes nothing and says nothing', async () => {
    for (const [action, dataset, method] of [
      ['market-answer', { market: 'main', when: 'since' }, 'answer'], ['market-undo', { event: 'e1' }, 'undo'], ['market-record', { record: 'o1', market: 'main' }, 'record'],
    ]) {
      const ctx = on({ state: { marketOpen: true }, market: { [method]: vi.fn(async () => null) } });
      await MARKET_ACTIONS[action](ctx, dataset);
      expect(ctx.api.market[method], action).toHaveBeenCalledTimes(1);
      expect(drafts(ctx), action).toEqual({ marketOpen: true });
      expect(ctx.state.changing, action).toBeUndefined();
      expect(ctx.reload, action).not.toHaveBeenCalled();
      expect(ctx.focus, action).not.toHaveBeenCalled();
    }
  });

  it('that comes back when the page is of another account says nothing there', async () => {
    const ctx = on({ market: { answer: vi.fn(async () => { ctx.state.accountId = 'hash:2'; return { ok: true }; }) } });
    await MARKET_ACTIONS['market-answer'](ctx, { market: 'main', when: 'since' });
    expect(drafts(ctx)).toEqual({});
    expect(ctx.reload).not.toHaveBeenCalled();
  });

  // The account can also change while the page still stands there. load() finds the other one then, and forgets the drafts.
  it.each([
    ['market-answer', { market: 'main', when: 'since' }, 'answer'], ['market-undo', { event: 'e1' }, 'undo'], ['market-record', { record: 'o1', market: 'main' }, 'record'],
  ])('to %s is not told on the page of another account that is loaded after it', async (action, dataset, method) => {
    let active = ACCOUNT;
    const ctx = on({ market: { [method]: vi.fn(async () => { active = 'hash:2'; return { ok: true }; }) } });
    const page = drawnBy(ctx, (state) => playsOn(settled('hardcore'), state), (state) => {
      if (state.accountId !== active) MARKET_FIELDS.forEach((field) => delete state[field]);
      state.accountId = active;
    });
    await MARKET_ACTIONS[action](ctx, dataset);
    expect(ctx.api.market[method]).toHaveBeenCalledTimes(1);
    expect(drafts(ctx)).toEqual({});
    expect(page).toEqual({ markup: toString(playsOn(settled('hardcore'), { accountId: 'hash:2' })), focus: null });
  });

  it('is told on a page whose state names no account', async () => {
    const ctx = on({ data: { active: { account: { id: 'hash:4' } } } });
    delete ctx.state.accountId;
    const page = drawnBy(ctx, (state) => playsOn(settled('main'), state));
    await MARKET_ACTIONS['market-answer'](ctx, { market: 'main', when: 'since' });
    expect(ctx.api.market.answer.mock.calls).toEqual([[{ accountId: 'hash:4', market: 'main', when: 'since' }]]);
    expect(drafts(ctx)).toEqual({ marketProblem: 'saved' });
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(page.focus).toBe('[id="market-notice"]');
  });

  it('is asked for once: not again by a double click, by a key that is held, or while the first is on its way', async () => {
    let done;
    const answer = vi.fn(() => new Promise((resolve) => { done = resolve; }));
    const ctx = on({ state: { marketOpen: true }, market: { answer } });
    const asked = { market: 'main', when: 'since' };
    await MARKET_ACTIONS['market-answer'](ctx, asked, { type: 'click', detail: 2, timeStamp: 1 });
    expect(answer).not.toHaveBeenCalled();
    const first = MARKET_ACTIONS['market-answer'](ctx, asked, { type: 'click', detail: 1, timeStamp: 2 });
    await MARKET_ACTIONS['market-answer'](ctx, asked, { type: 'click', detail: 1, timeStamp: 5000 });
    await MARKET_ACTIONS['market-undo'](ctx, { event: 'e1' }, { type: 'click', detail: 1, timeStamp: 5100 });
    await MARKET_ACTIONS['market-record'](ctx, { record: 'o1', market: 'main' }, { type: 'click', detail: 1, timeStamp: 5200 });
    await MARKET_ACTIONS['market-open'](ctx, { market: 'main' }, { type: 'click', detail: 1, timeStamp: 5300 });
    await MARKET_ACTIONS['market-close'](ctx, {}, { type: 'click', detail: 1, timeStamp: 5400 });
    // Nor is anything opened or closed until it is there.
    expect(drafts(ctx)).toEqual({ marketOpen: true });
    expect(ctx.reload).not.toHaveBeenCalled();
    done({ ok: true });
    await first;
    expect(answer).toHaveBeenCalledTimes(1);
    expect(ctx.api.market.undo).not.toHaveBeenCalled();
    expect(ctx.api.market.record).not.toHaveBeenCalled();
    expect(drafts(ctx)).toEqual({ marketProblem: 'saved' });

    // A key that is held down clicks again and again, and each click counts none.
    const held = on();
    for (const timeStamp of [100, 600, 640]) await MARKET_ACTIONS['market-answer'](held, asked, { type: 'click', detail: 0, timeStamp });
    expect(held.api.market.answer).toHaveBeenCalledTimes(1);
  });

  it('is not asked for again by a key that was held down all the while it was on its way', async () => {
    let done;
    const answer = vi.fn(async () => null).mockImplementationOnce(() => new Promise((resolve) => { done = resolve; }));
    const ctx = on({ market: { answer } });
    const click = (timeStamp) => MARKET_ACTIONS['market-answer'](ctx, { market: 'main', when: 'since' }, { type: 'click', detail: 0, timeStamp });
    const first = click(100);
    for (const timeStamp of [600, 1200, 1800, 2400]) await click(timeStamp);
    // Nothing is drawn anew after null, so the key is still on the same button.
    done(null);
    await first;
    await click(2430);
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it('waits for a change of the gear that is being written down, and lets one in after a failure', async () => {
    const busy = on({ state: { changing: true } });
    await MARKET_ACTIONS['market-answer'](busy, { market: 'main', when: 'since' });
    expect(busy.api.market.answer).not.toHaveBeenCalled();
    expect(busy.state.changing).toBe(true);
    const failing = on({ market: { answer: vi.fn(async () => { throw new Error('gone'); }) } });
    await expect(MARKET_ACTIONS['market-answer'](failing, { market: 'main', when: 'since' })).rejects.toThrow('gone');
    expect(failing.state.changing).toBeUndefined();
    expect(drafts(failing)).toEqual({});
  });

  it('is of the account whose page is drawn, and of none where that is not known', async () => {
    const sentFor = async ({ state, data }) => {
      const ctx = on({ data });
      ctx.state = { ...state };
      await MARKET_ACTIONS['market-answer'](ctx, { market: 'main', when: 'since' });
      return ctx.api.market.answer.mock.calls.map(([{ accountId }]) => accountId);
    };
    expect(await sentFor({ state: { accountId: 'hash:3' }, data: { rows: [] } })).toEqual(['hash:3']);
    expect(await sentFor({ state: {}, data: { active: { account: { id: 'hash:4' } } } })).toEqual(['hash:4']);
    // The view may be loading the page of the next account already, while the one that is clicked is still of the one before.
    expect(await sentFor({ state: { accountId: 'hash:6' }, data: { accountId: 'hash:5' } })).toEqual(['hash:5']);
    for (const state of [{}, { accountId: null }, { accountId: '' }]) expect(await sentFor({ state, data: null })).toEqual([]);
  });

  // The data of GE Trading names no account, and that of Bosses, Upgrades and Playstyle names it further down.
  it('is of the account its button was drawn for, where the state names the next one already', async () => {
    const drawnFor = { accountId: 'hash:5' };
    const undoable = settled('main', { basis: 'player', canUndo: 'e7', wasLost: true });
    for (const [method, drawn, label] of [
      ['answer', marketQuestion(unknown('now'), drawnFor), 'Main game'],
      ['answer', lostPast(undoable, drawnFor), 'It was always the main game'],
      ['undo', playsOn(undoable, drawnFor), 'Take it back'],
      ['record', recordMarket(movedTo('main'), { id: 'o1', market: 'unknown', ...drawnFor }), 'Main game'],
    ]) {
      const ctx = on({ state: { accountId: 'hash:6' }, data: { rows: [] } });
      await press(ctx, buttonOf(drawn, label));
      expect(ctx.api.market[method].mock.calls.map(([{ accountId }]) => accountId), label).toEqual(['hash:5']);
    }
  });

  it('that is none is not sent', async () => {
    const ctx = on();
    for (const dataset of [{}, { market: 'other', when: 'since' }, { market: 'unknown', when: 'since' }, { market: 'main' }, { market: 'main', when: 'then' }, { when: 'always' }]) {
      await MARKET_ACTIONS['market-answer'](ctx, dataset);
    }
    for (const dataset of [{}, { event: '' }]) await MARKET_ACTIONS['market-undo'](ctx, dataset);
    for (const dataset of [{}, { record: 'o1' }, { record: 'o1', market: 'unsure' }, { record: '', market: 'main' }]) await MARKET_ACTIONS['market-record'](ctx, dataset);
    for (const method of Object.values(ctx.api.market)) expect(method).not.toHaveBeenCalled();
    expect(ctx.reload).not.toHaveBeenCalled();
  });
});

describe('opening and closing', () => {
  it('"Choose" opens the question, with the focus on the box', async () => {
    for (const view of [unknown('waiting'), unknown('unsure')]) {
      const ctx = on({ state: { marketProblem: 'saved' } });
      ctx.reload = vi.fn(async () => { expect(ctx.focus).not.toHaveBeenCalled(); });
      const [opener] = buttonsOf(marketQuestion(view, {}));
      await press(ctx, opener);
      expect(drafts(ctx)).toEqual({ marketOpen: true });
      expect(ctx.reload).toHaveBeenCalledTimes(1);
      expect(ctx.focus.mock.calls).toEqual([['[id="market-box"]']]);
      expect(toString(marketQuestion(view, ctx.state))).toContain('id="market-box"');
    }
  });

  it('"Change" leads through both steps to the answer, and the focus goes along', async () => {
    const view = settled('main');
    const ctx = on();
    // As fast as somebody uses the keyboard: Enter, Tab, Enter. A click from the keyboard counts none.
    let timeStamp = 1000;
    const enter = async (label) => {
      timeStamp += 300;
      await press(ctx, buttonOf(playsOn(view, ctx.state), label), { type: 'click', detail: 0, timeStamp });
    };
    await enter('Change');
    expect(drafts(ctx)).toEqual({ marketOpen: true });
    await enter('Hardcore Worlds');
    expect(drafts(ctx)).toEqual({ marketOpen: true, marketPick: 'hardcore' });
    expect(ctx.focus.mock.calls).toEqual([['[id="market-box"]'], ['[id="market-box"]']]);
    expect(ctx.api.market.answer).not.toHaveBeenCalled();
    await enter('It was always so');
    expect(ctx.api.market.answer.mock.calls).toEqual([[{ accountId: ACCOUNT, market: 'hardcore', when: 'always' }]]);
    expect(drafts(ctx)).toEqual({ marketProblem: 'saved' });
  });

  it('begins anew with the first step', async () => {
    const ctx = on({ state: { marketPick: 'hardcore' } });
    await MARKET_ACTIONS['market-open'](ctx, {});
    expect(drafts(ctx)).toEqual({ marketOpen: true });
    await MARKET_ACTIONS['market-open'](ctx, { market: 'nonsense' });
    expect(drafts(ctx)).toEqual({ marketOpen: true });
  });

  it('"Keep it as it is" tells the main process nothing, and leads back to the button', async () => {
    for (const state of [{ marketOpen: true }, { marketOpen: true, marketPick: 'hardcore' }]) {
      const ctx = on({ state });
      await press(ctx, buttonOf(playsOn(settled('main'), state), 'Keep it as it is'));
      expect(drafts(ctx)).toEqual({});
      for (const method of Object.values(ctx.api.market)) expect(method).not.toHaveBeenCalled();
      expect(ctx.focus.mock.calls).toEqual([['[id="market-open"]']]);
      expect(buttonOf(playsOn(settled('main'), ctx.state), 'Change').id).toBe('market-open');
    }
  });

  // Closing puts the focus on "Change", which a key that is still down clicks next.
  it('"Keep it as it is" keeps it, also where Enter is held down on it', async () => {
    const view = settled('main', { basis: 'player', canUndo: 'e7' });
    const start = () => {
      const ctx = on({ state: { marketOpen: true } });
      const page = drawnBy(ctx, (state) => playsOn(view, state));
      const click = (label, timeStamp, detail = 0) => press(ctx, buttonOf(playsOn(view, ctx.state), label), { type: 'click', detail, timeStamp });
      return { ctx, page, click };
    };
    const { ctx, page, click } = start();
    await click('Keep it as it is', 1000);
    for (const timeStamp of [1500, 1533, 2600]) await click('Change', timeStamp);
    expect(drafts(ctx)).toEqual({});
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(page.focus).toBe('[id="market-open"]');
    // Pressed anew it opens, and goes on as fast as before.
    await click('Change', 5000);
    expect(drafts(ctx)).toEqual({ marketOpen: true });
    await click('Hardcore Worlds', 5300);
    expect(drafts(ctx)).toEqual({ marketOpen: true, marketPick: 'hardcore' });

    // Only that button waits: neither a mouse on it, nor a key on the one beside it.
    const mouse = start();
    await mouse.click('Keep it as it is', 1000);
    await mouse.click('Change', 1300, 1);
    expect(drafts(mouse.ctx)).toEqual({ marketOpen: true });
    const beside = start();
    await beside.click('Keep it as it is', 1000);
    await beside.click('Take it back', 1300);
    expect(beside.ctx.api.market.undo).toHaveBeenCalledTimes(1);
  });

  it('is not done twice by a double click, whose second one may meet another button', async () => {
    const ctx = on({ state: { marketOpen: true } });
    await MARKET_ACTIONS['market-open'](ctx, { market: 'hardcore' }, { type: 'click', detail: 2, timeStamp: 1 });
    await MARKET_ACTIONS['market-close'](ctx, {}, { type: 'click', detail: 2, timeStamp: 1 });
    expect(drafts(ctx)).toEqual({ marketOpen: true });
    expect(ctx.reload).not.toHaveBeenCalled();
  });

  it('names what a view forgets with the account, and what its entry of the navigation closes', () => {
    expect(MARKET_FIELDS).toEqual(['marketOpen', 'marketPick', 'marketProblem']);
    const state = { accountId: ACCOUNT, marketOpen: true, marketPick: 'main', marketProblem: 'saved', ...closedMarket() };
    expect(marketQuestion(null, state)).toBe('');
    expect(textsOf(playsOn(settled('main'), state))).toEqual(['Plays on: Main game, seen in the game', 'Change']);
  });
});

describe('taking back', () => {
  it('names the answer it is about, and says that it is done', async () => {
    const ctx = on();
    await press(ctx, buttonOf(playsOn(settled('main', { basis: 'player', canUndo: 'e7' }), {}), 'Take it back'));
    expect(ctx.api.market.undo.mock.calls).toEqual([[{ accountId: ACCOUNT, eventId: 'e7' }]]);
    expect(drafts(ctx)).toEqual({ marketProblem: 'saved' });
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('says when that cannot be done any more', async () => {
    const ctx = on({ market: { undo: refuse('not-now') } });
    await MARKET_ACTIONS['market-undo'](ctx, { event: 'e7' });
    expect(textsOf(playsOn(settled('main'), ctx.state))[0]).toBe('That did not work, and nothing was changed. Try again.');
    expect(ctx.focus.mock.calls).toEqual([['[id="market-notice"]']]);
  });
});

describe('a word about a record', () => {
  const row = (over) => recordMarket(movedTo('main'), { id: 'o1', market: 'unknown', ...over });

  it('is sent with the record, and null takes it back', async () => {
    const ctx = on();
    await press(ctx, buttonOf(row(), 'Hardcore Worlds'));
    await press(ctx, buttonOf(row({ isSaid: true }), 'Take it back'));
    expect(ctx.api.market.record.mock.calls).toEqual([[{ accountId: ACCOUNT, recordId: 'o1', market: 'hardcore' }], [{ accountId: ACCOUNT, recordId: 'o1', market: null }]]);
  });

  // The Account page has nothing about a single record, and the record itself says "You said so".
  it('is told at the record alone, where the keyboard goes on', async () => {
    const ctx = on();
    await press(ctx, buttonOf(row(), 'Main game'));
    expect(drafts(ctx)).toEqual({});
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.focus.mock.calls).toEqual([['[id="market-row-o1"]']]);
    for (const drawn of [row(), row({ isSaid: true })]) expect(toString(drawn)).toMatch(/^<div [^>]*id="market-row-o1"[^>]*tabindex="-1"/);
  });

  // Without the word its time may give a market by itself, and then nothing is asked of the record any more.
  it('is told on the page where the row of the record is gone with it', async () => {
    let isSaid = true;
    const ctx = on({ market: { record: vi.fn(async () => { isSaid = false; return { ok: true }; }) } });
    const page = drawnBy(ctx, (state) => [marketQuestion(null, state), recordMarket(settled('main'), { id: 'o1', market: 'main', isSaid })]);
    await press(ctx, buttonOf(recordMarket(settled('main'), { id: 'o1', market: 'main', isSaid }), 'Take it back'));
    expect(drafts(ctx)).toEqual({ marketProblem: 'saved' });
    expect(textsOf(marketQuestion(null, ctx.state))).toEqual([SAVED]);
    expect(page.focus).toBe('[id="market-notice"]');
    expect(ctx.state.changing).toBeUndefined();
  });

  it.each([['no-record', 'That did not work, and nothing was changed. Try again.'], ['no-period', 'That did not work, and nothing was changed. Try again.'], ['not-saved', NOT_SAVED]])(
    'that is refused with %s is told on the page', async (code, text) => {
      const ctx = on({ market: { record: refuse(code) } });
      await press(ctx, buttonOf(row(), 'Main game'));
      expect(drafts(ctx)).toEqual({ marketProblem: code });
      expect(textsOf(marketQuestion(null, ctx.state))).toEqual([text]);
      expect(ctx.focus.mock.calls).toEqual([['[id="market-notice"]']]);
    },
  );
});
