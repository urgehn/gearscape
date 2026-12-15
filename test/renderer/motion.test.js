// When the page moves. A view is written into the page whenever its data changes and in part
// while the user types; it may come in with an animation only when the user went to it. These
// tests hold that rule in three places: the state machine that marks the page
// (renderer/motion.js), that machine behind the real loader and writer as renderer/index.js
// wires them, and the stylesheet that animates only what is marked (styles/motion.css).
import { describe, expect, it, vi } from 'vitest';
import { setupPanel } from '../../src/renderer/components/setupPanel.js';
import { html, toString } from '../../src/renderer/html.js';
import { RELOAD_DELAY_MS, createLoader, createWriter } from '../../src/renderer/loader.js';
import {
  ACTED_ATTRIBUTE,
  ACTED_MAX_AGE_MS,
  DRAWN_TIMEOUT_MS,
  ENTER_ATTRIBUTE,
  MARK_MS,
  actedSelector,
  createDrawn,
  createMotion,
  holdUntilDrawn,
} from '../../src/renderer/motion.js';
import {
  ALL_SHEETS,
  BASE_SHEETS,
  LAYER_SHEETS,
  milliseconds,
  readSheet,
  readSource,
  rendererSources,
  resolve,
  sheetRules,
  tokens,
  valueIn,
} from './styles.js';
import { NOW, setupView } from './views/samples.js';

// A page as far as the marks go: whether the content area is marked as entering, and which
// selector the acted mark was last set for. `calls` is everything the machine asked for.
function fakePage() {
  const page = { enter: false, acted: null, calls: [] };
  page.setEnter = (on) => {
    page.enter = on;
    page.calls.push(on ? 'enter on' : 'enter off');
  };
  page.setActed = (selector) => {
    page.acted = selector;
    page.calls.push(selector === null ? 'acted off' : `acted ${selector}`);
  };
  return page;
}

// A machine on a fake page with a clock and timers of its own.
function setup() {
  const page = fakePage();
  const timers = new Map();
  let nextTimer = 1;
  let time = 1000;
  const motion = createMotion({
    setEnter: page.setEnter,
    setActed: page.setActed,
    now: () => time,
    setTimeoutImpl(run, ms) {
      const id = nextTimer;
      nextTimer += 1;
      timers.set(id, { run, at: time + ms });
      return id;
    },
    clearTimeoutImpl: (id) => timers.delete(id),
  });
  // Lets `ms` pass and runs the timers that fall due.
  const pass = (ms) => {
    time += ms;
    for (const [id, timer] of [...timers]) {
      if (timer.at <= time && timers.delete(id)) timer.run();
    }
  };
  // A write as the writer does it: the machine is told, then the markup is put.
  const write = () => motion.writing();
  return { page, motion, timers, pass, write };
}

describe('createMotion: a view comes in', () => {
  it('marks the write that ends a navigation, and not the loading state before it', () => {
    const { page, motion, write } = setup();

    motion.navigated();
    write(); // the loading state
    expect(page.enter).toBe(false);

    expect(motion.arriving(write, true)).toBe('enter');
    expect(page.enter).toBe(true);
    expect(motion.marks()).toEqual({ enter: true, acted: false });
  });

  it('sets the mark before the markup is put, so the new elements start under it', () => {
    const { page, motion } = setup();
    const seen = [];

    motion.navigated();
    motion.arriving(() => {
      motion.writing();
      seen.push(page.enter);
    }, true);

    expect(seen).toEqual([true]);
  });

  it('does not mark a view that is shown without a navigation', () => {
    const { page, motion, write } = setup();

    // The view is rendered again because its data changed, by a reload behind the scenes or
    // one a handler asked for.
    expect(motion.arriving(write, false)).toBeNull();
    expect(motion.arriving(write, true)).toBeNull();

    expect(page.enter).toBe(false);
    expect(page.calls).toEqual([]);
  });

  it('marks once per navigation: the next write of the same view is not its arrival', () => {
    const { page, motion, write } = setup();
    motion.navigated();
    write();
    motion.arriving(write, true);

    expect(motion.arriving(write, false)).toBeNull();

    // The write replaced the elements, which would start their animation anew: the mark is gone.
    expect(page.enter).toBe(false);
    expect(motion.arriving(write, true)).toBeNull();
    expect(page.enter).toBe(false);
  });

  it('leaves a view alone that comes in while a reload finds nothing to write', () => {
    const { page, motion, write } = setup();
    motion.navigated();
    write();
    motion.arriving(write, true);

    // The page already holds the markup, so the writer puts nothing and the machine is not told.
    expect(motion.arriving(() => {}, false)).toBeNull();

    expect(page.enter).toBe(true);
  });

  it('takes the mark away before a part of the view is patched', () => {
    const { page, motion, write } = setup();
    motion.navigated();
    write();
    motion.arriving(write, true);

    write(); // ctx.patch: the list under a search box

    expect(page.enter).toBe(false);
    expect(page.calls.at(-1)).toBe('enter off');
  });

  it('takes the mark away once the animations are over', () => {
    const { page, motion, timers, pass, write } = setup();
    motion.navigated();
    write();
    motion.arriving(write, true);

    pass(MARK_MS - 1);
    expect(page.enter).toBe(true);
    pass(1);
    expect(page.enter).toBe(false);
    expect(timers.size).toBe(0);
    // Taken away once, whatever is written afterwards.
    write();
    expect(page.calls.filter((call) => call === 'enter off')).toHaveLength(1);
  });

  it('starts the time anew for a navigation that follows at once', () => {
    const { page, motion, timers, pass, write } = setup();
    motion.navigated();
    write();
    motion.arriving(write, true);
    pass(MARK_MS - 100);

    motion.navigated();
    write();
    expect(page.enter).toBe(false);
    motion.arriving(write, true);

    expect(timers.size).toBe(1);
    pass(MARK_MS - 100);
    expect(page.enter).toBe(true);
    pass(100);
    expect(page.enter).toBe(false);
  });

  it('marks the one view that arrives when navigations overtake each other', () => {
    const { page, motion, write } = setup();

    motion.navigated();
    write();
    motion.navigated();
    write();
    expect(motion.arriving(write, true)).toBe('enter');

    expect(page.calls.filter((call) => call === 'enter on')).toHaveLength(1);
  });

  it('marks the error that is shown in place of the view a navigation loaded', () => {
    const { page, motion, write } = setup();
    motion.navigated();
    write();

    expect(motion.arriving(write)).toBe('enter');
    expect(page.enter).toBe(true);
    // The view that a later reload brings is not the arrival any more.
    expect(motion.arriving(write, false)).toBeNull();
    expect(page.enter).toBe(false);
  });

  it('does not take a later write for the arrival when the arrival wrote nothing', () => {
    const { page, motion, write } = setup();
    motion.navigated();
    write();

    expect(motion.arriving(() => {}, true)).toBeNull();
    write(); // a patch

    expect(page.enter).toBe(false);
    expect(page.calls).not.toContain('enter on');
  });

  it('forgets the navigation when the write throws', () => {
    const { page, motion, write } = setup();
    motion.navigated();
    write();

    expect(() =>
      motion.arriving(() => {
        throw new Error('the view could not be written');
      }, true),
    ).toThrow('the view could not be written');
    motion.arriving(write, false);

    expect(page.enter).toBe(false);
  });
});

describe('createMotion: a control answers', () => {
  const TAB = { action: 'setup-mode', mode: 'recommended' };
  const SELECTOR = '[data-action="setup-mode"][data-mode="recommended"]';

  it('marks the control a click acted on once a handler has shown the view again', () => {
    const { page, motion, write } = setup();

    motion.clicked(TAB);
    expect(page.acted).toBeNull();
    expect(motion.arriving(write, true)).toBe('acted');

    expect(page.acted).toBe(SELECTOR);
    expect(page.enter).toBe(false);
    expect(motion.marks()).toEqual({ enter: false, acted: true });
  });

  it('marks after the markup is put: the control is one of the new elements', () => {
    const { page, motion } = setup();
    const order = [];
    motion.clicked(TAB);

    motion.arriving(() => {
      motion.writing();
      order.push(`put ${page.acted}`);
    }, true);

    expect(order).toEqual(['put null']);
    expect(page.acted).toBe(SELECTOR);
  });

  it('keeps the click for its own view when a reload behind the scenes comes first', () => {
    const { page, motion, write } = setup();
    motion.clicked(TAB);

    expect(motion.arriving(write, false)).toBeNull();
    expect(page.acted).toBeNull();

    expect(motion.arriving(write, true)).toBe('acted');
    expect(page.acted).toBe(SELECTOR);
  });

  it('marks once: the next view is nobody\'s doing', () => {
    const { page, motion, write } = setup();
    motion.clicked(TAB);
    motion.arriving(write, true);

    expect(motion.arriving(write, true)).toBeNull();

    // And the write took the mark away, as the control was written anew.
    expect(page.acted).toBeNull();
  });

  it('takes the mark away before anything else is written, and once the animations are over', () => {
    const first = setup();
    first.motion.clicked(TAB);
    first.motion.arriving(first.write, true);
    first.write(); // a patch while the user types
    expect(first.page.acted).toBeNull();
    expect(first.page.calls.at(-1)).toBe('acted off');

    const second = setup();
    second.motion.clicked(TAB);
    second.motion.arriving(second.write, true);
    second.pass(MARK_MS - 1);
    expect(second.page.acted).toBe(SELECTOR);
    second.pass(1);
    expect(second.page.acted).toBeNull();
  });

  it('forgets a click that typing, a navigation or time came after', () => {
    const typed = setup();
    typed.motion.clicked(TAB);
    typed.motion.typed();
    expect(typed.motion.arriving(typed.write, true)).toBeNull();

    const navigated = setup();
    navigated.motion.clicked({ action: 'open-boss', boss: 'vorkath' });
    navigated.motion.navigated();
    navigated.write();
    expect(navigated.motion.arriving(navigated.write, true)).toBe('enter');
    expect(navigated.page.acted).toBeNull();
    // Nor is it left over for the view after that.
    expect(navigated.motion.arriving(navigated.write, true)).toBeNull();

    const late = setup();
    late.motion.clicked(TAB);
    late.pass(ACTED_MAX_AGE_MS + 1);
    expect(late.motion.arriving(late.write, true)).toBeNull();
    expect(late.page.calls).toEqual([]);

    const inTime = setup();
    inTime.motion.clicked(TAB);
    inTime.pass(ACTED_MAX_AGE_MS);
    expect(inTime.motion.arriving(inTime.write, true)).toBe('acted');
  });

  it('remembers the last click only, and nothing for what names no action', () => {
    const { page, motion, write } = setup();

    motion.clicked(TAB);
    motion.clicked({ action: 'setup-toggle', slot: 'weapon' });
    motion.arriving(write, true);
    expect(page.acted).toBe('[data-action="setup-toggle"][data-slot="weapon"]');

    motion.clicked(TAB);
    motion.clicked({ view: 'bank' });
    expect(motion.arriving(write, true)).toBeNull();
  });
});

describe('actedSelector', () => {
  it('names every data attribute of the control, the action first', () => {
    expect(actedSelector({ action: 'setup-toggle', slot: 'weapon' })).toBe('[data-action="setup-toggle"][data-slot="weapon"]');
    expect(actedSelector({ sort: 'tier', action: 'boss-sort' })).toBe('[data-action="boss-sort"][data-sort="tier"]');
    expect(actedSelector({ action: 'close-boss' })).toBe('[data-action="close-boss"]');
    // In one order whatever order the attributes stand in.
    expect(actedSelector({ zeta: '1', action: 'x', alpha: '2' })).toBe(actedSelector({ alpha: '2', action: 'x', zeta: '1' }));
  });

  it('writes a dataset key as the attribute it stands for', () => {
    expect(actedSelector({ action: 'x', inventoryTab: '2' })).toBe('[data-action="x"][data-inventory-tab="2"]');
  });

  it('keeps a value inside its quotes, whatever it holds', () => {
    expect(actedSelector({ action: 'setup-variant', variant: 'Vorkath/Strategies#g1' })).toBe('[data-action="setup-variant"][data-variant="Vorkath/Strategies#g1"]');
    expect(actedSelector({ action: 'x', variant: 'a"] , body [x="' })).toBe('[data-action="x"][data-variant="a\\"] , body [x=\\""]');
    expect(actedSelector({ action: 'x', variant: 'back\\slash' })).toBe('[data-action="x"][data-variant="back\\\\slash"]');
    expect(actedSelector({ action: 'x', variant: 'two\nlines' })).toBe('[data-action="x"][data-variant="two\\a lines"]');
    expect(actedSelector({ action: 'x', empty: '' })).toBe('[data-action="x"][data-empty=""]');
  });

  it('is null for what names no action or cannot be written as attributes', () => {
    for (const dataset of [null, undefined, 'setup-mode', 7, {}, { view: 'bank' }, { action: '' }, { action: 7 }]) expect(actedSelector(dataset)).toBeNull();
    expect(actedSelector({ action: 'x', 'bad key': '1' })).toBeNull();
    expect(actedSelector({ action: 'x', 'a]b': '1' })).toBeNull();
  });
});

describe('createDrawn', () => {
  // Frames and a timer that the test runs by hand.
  function setupDrawn() {
    const frames = [];
    const timers = new Map();
    let nextTimer = 1;
    const drawn = createDrawn({
      requestFrame: (run) => frames.push(run),
      setTimeoutImpl(run, ms) {
        const id = nextTimer;
        nextTimer += 1;
        timers.set(id, { run, ms });
        return id;
      },
      clearTimeoutImpl: (id) => timers.delete(id),
    });
    const frame = () => {
      for (const run of frames.splice(0)) run();
    };
    return { drawn, frames, timers, frame };
  }
  // Whether a promise is settled by now.
  const settled = async (promise) => {
    let done = false;
    promise.then(() => {
      done = true;
    });
    await Promise.resolve();
    await Promise.resolve();
    return done;
  };

  it('is kept at the second frame: the first is drawn only after its callback ran', async () => {
    const { drawn, frame, timers } = setupDrawn();

    const promise = drawn();
    expect(await settled(promise)).toBe(false);
    frame();
    expect(await settled(promise)).toBe(false);
    frame();
    expect(await settled(promise)).toBe(true);
    // The timer that would have kept it without frames is gone.
    expect(timers.size).toBe(0);
  });

  it('is kept without a frame once the time is up, so a page that is not drawn hangs nothing', async () => {
    const { drawn, frame, timers } = setupDrawn();

    const promise = drawn();
    expect([...timers.values()].map((timer) => timer.ms)).toEqual([DRAWN_TIMEOUT_MS]);
    expect(DRAWN_TIMEOUT_MS).toBeLessThanOrEqual(500);
    [...timers.values()][0].run();
    expect(await settled(promise)).toBe(true);
    // Frames that come late change nothing.
    frame();
    frame();
    await expect(promise).resolves.toBeUndefined();
  });

  it('waits anew each time it is asked', async () => {
    const { drawn, frame } = setupDrawn();

    const first = drawn();
    frame();
    frame();
    expect(await settled(first)).toBe(true);
    const second = drawn();
    expect(await settled(second)).toBe(false);
    frame();
    frame();
    expect(await settled(second)).toBe(true);
  });
});

describe('holdUntilDrawn', () => {
  // A loader as far as this goes, and a drawn() the test keeps by hand.
  function setupHeld() {
    const calls = [];
    const loader = {
      navigate: vi.fn(async (view, state) => calls.push(['navigate', view, state])),
      reload: vi.fn(async (force) => calls.push(['reload', force])),
      reloadSoon: vi.fn(),
      shown: vi.fn(() => 'shown'),
    };
    const waiting = [];
    const drawn = vi.fn(() => new Promise((resolve) => waiting.push(resolve)));
    return { calls, loader, original: { ...loader }, waiting, drawn };
  }
  const settled = async (promise) => {
    let done = false;
    promise.then(() => {
      done = true;
    });
    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
    return done;
  };

  it('keeps a navigation and a reload only once the page has drawn what they showed', async () => {
    const { calls, loader, waiting, drawn } = setupHeld();

    expect(holdUntilDrawn(loader, drawn)).toBe(loader);
    const view = { id: 'bosses' };
    const state = { open: 'vorkath' };
    const navigation = loader.navigate(view, state);

    // The view is shown, and the page is waited for only after that.
    expect(await settled(navigation)).toBe(false);
    expect(calls).toEqual([['navigate', view, state]]);
    expect(drawn).toHaveBeenCalledTimes(1);
    waiting.shift()();
    expect(await settled(navigation)).toBe(true);

    const reload = loader.reload(true);
    expect(await settled(reload)).toBe(false);
    expect(calls.at(-1)).toEqual(['reload', true]);
    waiting.shift()();
    expect(await settled(reload)).toBe(true);
    expect(drawn).toHaveBeenCalledTimes(2);
  });

  it('leaves the rest of the loader as it is', () => {
    const { loader, original, drawn } = setupHeld();

    holdUntilDrawn(loader, drawn);

    expect(loader.reloadSoon).toBe(original.reloadSoon);
    expect(loader.shown).toBe(original.shown);
    expect(loader.shown()).toBe('shown');
    expect(drawn).not.toHaveBeenCalled();
  });

  it('passes on a load that failed, without waiting for the page', async () => {
    const { loader, drawn } = setupHeld();
    loader.reload = vi.fn(async () => Promise.reject(new Error('the view could not be loaded')));

    holdUntilDrawn(loader, drawn);

    await expect(loader.reload()).rejects.toThrow('the view could not be loaded');
    expect(drawn).not.toHaveBeenCalled();
  });

  // Every step of a view's smoke run ends in a reload or a navigation of the real loader, so
  // holding those two holds every step, whatever the handler context looks like.
  it('holds the real loader: a reload a handler asks for waits for the page', async () => {
    const waiting = [];
    const drawn = vi.fn(() => new Promise((resolve) => waiting.push(resolve)));
    const { loader, puts } = wired();
    holdUntilDrawn(loader, drawn);

    const navigation = loader.navigate(viewOf({ text: 'list' }), {});
    expect(await settled(navigation)).toBe(false);
    // The view is on screen while the run waits for it to be drawn.
    expect(puts.at(-1)).toEqual({ into: 'content', markup: '<p>list</p>', entering: true });
    waiting.shift()();
    expect(await settled(navigation)).toBe(true);

    const reload = loader.reload(true);
    expect(await settled(reload)).toBe(false);
    waiting.shift()();
    expect(await settled(reload)).toBe(true);
  });
});

// The loader and the writer of the app with the machine between them, wired as
// renderer/index.js wires them. The content area and a part of it are stand-ins that record
// every markup put into them with the marks the page carried at that moment.
function wired({ api = {} } = {}) {
  const page = fakePage();
  const content = { name: 'content', markup: '' };
  const part = { name: 'part', markup: '' };
  const outside = { name: 'nav', markup: '' };
  const inContent = (element) => element === content || element === part;
  const puts = [];
  const timers = [];

  const motion = createMotion({ setEnter: page.setEnter, setActed: page.setActed, setTimeoutImpl: () => 0, clearTimeoutImpl: () => {} });
  const writer = createWriter((element, markup) => {
    if (inContent(element)) motion.writing();
    element.markup = markup;
    puts.push({ into: element.name, markup, entering: page.enter });
  });
  const loader = createLoader({
    api,
    show: (safe, force) => motion.arriving(() => writer.write(content, safe, force), force),
    showLoading() {
      motion.navigated();
      writer.write(content, html`<p>loading</p>`, true);
    },
    showError: (_view, error) => motion.arriving(() => writer.write(content, html`<p>${error.message}</p>`, true)),
    now: () => 1,
    setTimeoutImpl: (run, ms) => timers.push({ run, ms }),
  });
  // What ctx.patch does: one part of the view is written anew.
  const patch = (safe) => {
    writer.write(part, safe, true);
    writer.forget(content);
  };
  const runTimers = async () => {
    for (const timer of timers.splice(0)) timer.run();
    await loader.reload(); // joins the reload the timer started
  };
  return { page, motion, writer, loader, content, outside, puts, patch, timers, runTimers };
}

// A view whose markup is whatever `data.text` holds.
const viewOf = (data) => ({
  id: 'bosses',
  title: 'Bosses',
  load: vi.fn(async () => ({ ...data })),
  render: (loaded) => html`<p>${loaded.text}</p>`,
});

describe('the loader, the writer and the marks together', () => {
  it('a navigation comes in; the loading state before it does not', async () => {
    const { page, loader, puts } = wired();

    await loader.navigate(viewOf({ text: 'list' }), {});

    expect(puts).toEqual([
      { into: 'content', markup: '<p>loading</p>', entering: false },
      { into: 'content', markup: '<p>list</p>', entering: true },
    ]);
    expect(page.enter).toBe(true);
  });

  it('a reload behind the scenes that finds the same view writes nothing and disturbs nothing', async () => {
    const { page, loader, puts } = wired();
    await loader.navigate(viewOf({ text: 'list' }), {});

    await loader.reload();

    // The view is still coming in, on the elements it came in with.
    expect(puts).toHaveLength(2);
    expect(page.enter).toBe(true);
  });

  it('a reload behind the scenes that brings new data writes the view without the mark', async () => {
    const { page, loader, puts } = wired();
    const data = { text: 'list' };
    await loader.navigate(viewOf(data), {});

    data.text = 'list with a new kill count';
    await loader.reload();

    expect(puts.at(-1)).toEqual({ into: 'content', markup: '<p>list with a new kill count</p>', entering: false });
    expect(page.enter).toBe(false);
  });

  it('the reload an event of the main process asks for is one of those', async () => {
    const { page, loader, puts, timers, runTimers } = wired();
    const data = { text: 'list' };
    await loader.navigate(viewOf(data), {});

    // 'sync-status', 'data-status' and 'account-changed' all end in reloadSoon().
    data.text = 'list, synced';
    loader.reloadSoon();
    loader.reloadSoon();
    expect(timers).toEqual([{ run: expect.any(Function), ms: RELOAD_DELAY_MS }]);
    await runTimers();

    expect(puts.at(-1)).toEqual({ into: 'content', markup: '<p>list, synced</p>', entering: false });
    expect(page.enter).toBe(false);
    expect(page.calls.filter((call) => call === 'enter on')).toHaveLength(1);
  });

  it('twenty reloads behind the scenes never mark the view again', async () => {
    const { page, loader, puts } = wired();
    const data = { text: 'list 0' };
    await loader.navigate(viewOf(data), {});

    for (let cycle = 1; cycle <= 20; cycle += 1) {
      data.text = `list ${cycle}`;
      await loader.reload();
    }

    expect(puts).toHaveLength(22);
    expect(puts.slice(2).every((put) => put.entering === false)).toBe(true);
    expect(page.calls.filter((call) => call === 'enter on')).toHaveLength(1);
  });

  it('a reload a handler asks for writes the view without the enter mark', async () => {
    const { page, loader, puts } = wired();
    await loader.navigate(viewOf({ text: 'list' }), {});

    await loader.reload(true);

    expect(puts.at(-1)).toEqual({ into: 'content', markup: '<p>list</p>', entering: false });
    expect(page.enter).toBe(false);
  });

  it('a patch while typing writes a part of the view without the mark, however soon it comes', async () => {
    const { page, loader, puts, patch } = wired();
    await loader.navigate(viewOf({ text: 'list' }), {});
    expect(page.enter).toBe(true);

    patch(html`<li>one row</li>`);
    patch(html`<li>another row</li>`);

    expect(puts.slice(2)).toEqual([
      { into: 'part', markup: '<li>one row</li>', entering: false },
      { into: 'part', markup: '<li>another row</li>', entering: false },
    ]);
    // And the reload that follows a patch, which always writes, does not bring the mark back.
    await loader.reload();
    expect(puts.at(-1)).toEqual({ into: 'content', markup: '<p>list</p>', entering: false });
  });

  it('a write outside the content area leaves the view that is coming in alone', async () => {
    const { page, loader, writer, outside } = wired();
    await loader.navigate(viewOf({ text: 'list' }), {});

    // The frame: the navigation, the account chip.
    writer.write(outside, html`<li>Bosses</li>`);

    expect(page.enter).toBe(true);
  });

  it('every navigation comes in, also to the view that is on screen (a boss is opened)', async () => {
    const { loader, puts } = wired();
    const view = viewOf({ text: 'list' });

    await loader.navigate(view, {});
    await loader.navigate(view, {});

    expect(puts.map((put) => put.entering)).toEqual([false, true, false, true]);
  });

  it('a view that fails to load shows its error in the place of the arrival', async () => {
    const { page, loader, puts } = wired();
    const view = { id: 'bosses', title: 'Bosses', load: vi.fn(async () => Promise.reject(new Error('no list'))), render: () => html`<p>never</p>` };

    await loader.navigate(view, {});

    expect(puts.at(-1)).toEqual({ into: 'content', markup: '<p>no list</p>', entering: true });
    view.load.mockResolvedValue({});
    view.render = () => html`<p>list</p>`;
    await loader.reload();
    expect(puts.at(-1)).toEqual({ into: 'content', markup: '<p>list</p>', entering: false });
    expect(page.enter).toBe(false);
  });

  it('the control a click acted on is marked by the reload its handler asks for, and by no other', async () => {
    const { page, motion, loader } = wired();
    const data = { text: 'setup from my bank' };
    await loader.navigate(viewOf(data), {});

    motion.clicked({ action: 'setup-mode', mode: 'recommended' });
    data.text = 'setup, synced';
    await loader.reload();
    expect(page.acted).toBeNull();

    data.text = 'setup as the wiki recommends it';
    await loader.reload(true);
    expect(page.acted).toBe('[data-action="setup-mode"][data-mode="recommended"]');
    expect(page.enter).toBe(false);

    data.text = 'setup, synced again';
    await loader.reload();
    expect(page.acted).toBeNull();
  });
});

// Every animation and transition the stylesheets declare, with the rule it stands in.
const declared = (sheets, property) =>
  sheets.flatMap((sheet) =>
    sheetRules(sheet)
      .filter((rule) => rule.keyframes === null && valueIn(rule, property) !== undefined)
      .map((rule) => ({ sheet, selectors: rule.selectors, value: valueIn(rule, property), media: rule.media })),
  );
const keyframes = (sheets) => sheets.flatMap((sheet) => sheetRules(sheet).filter((rule) => rule.keyframes !== null).map((rule) => ({ sheet, ...rule })));
const animationName = (value) => value.split(/\s+/)[0];
// 'a 1s, b 2s' → ['a 1s', 'b 2s']. A comma inside brackets parts nothing.
const parts = (value) => value.replace(/\s*!important$/, '').split(/,(?![^(]*\))/).map((part) => part.trim());
// The properties a transition names: the first word of each of its parts.
const transitioned = (value) => parts(value).map((part) => part.split(/\s+/)[0]).filter((property) => property !== 'none');

// What may change over time without anything changing its place: opacity and transform, and
// the colours of an element (its text, its ground, its edge, its glow).
const COLOURS = ['color', 'background', 'background-color', 'border-color', 'box-shadow', 'outline-color', 'text-decoration-color', 'fill', 'stroke'];
const NO_LAYOUT = ['opacity', 'transform', ...COLOURS];

// The transition that takes effect for each selector: its last declaration in a rule that
// names exactly that selector, through the stylesheets in the order the page loads them (as
// test/renderer/theme.test.js reads a style). → Map(selector → { sheet, properties })
function effectiveTransitions() {
  const found = new Map();
  for (const sheet of ALL_SHEETS) {
    for (const rule of sheetRules(sheet)) {
      if (rule.media !== null || rule.keyframes !== null) continue;
      const shorthand = valueIn(rule, 'transition');
      const longhand = valueIn(rule, 'transition-property');
      if (shorthand === undefined && longhand === undefined) continue;
      const properties = longhand !== undefined ? parts(longhand).filter((property) => property !== 'none') : transitioned(shorthand);
      for (const selector of rule.selectors) found.set(selector, { sheet, properties });
    }
  }
  return found;
}

describe('styles/motion.css', () => {
  const TOKENS = tokens();
  const ms = (name) => milliseconds(TOKENS.get(name));
  const REDUCED = '@media (prefers-reduced-motion: reduce)';

  // Animations start by themselves, so they are held to the two marks of renderer/motion.js.
  // That only works while one file declares them all.
  // motion.css owns in-app view motion; splash.css owns the one-time opening animation
  // (a self-contained overlay, removed on its own animationend — see splash.js). Those two
  // are the only stylesheets allowed to animate; nothing else (views, components, app.css) may.
  it('is the one stylesheet that animates', () => {
    const ANIMATING = ['motion.css', 'splash.css'];
    expect(declared(ALL_SHEETS, 'animation').map((entry) => entry.sheet).filter((sheet) => !ANIMATING.includes(sheet))).toEqual([]);
    expect(keyframes(ALL_SHEETS).map((entry) => entry.sheet).filter((sheet) => !ANIMATING.includes(sheet))).toEqual([]);
    for (const property of ['animation-name', 'animation-duration', 'animation-iteration-count']) expect(declared(ALL_SHEETS, property)).toEqual([]);
    expect(declared(LAYER_SHEETS, 'animation').length).toBeGreaterThan(5);
  });

  it('lets a view come in only under the enter mark of the content area', () => {
    const entering = declared(['motion.css'], 'animation').filter((entry) => animationName(entry.value).startsWith('enter-'));

    expect(ENTER_ATTRIBUTE).toBe('data-enter');
    expect(entering.length).toBeGreaterThanOrEqual(3);
    for (const { selectors, value } of entering) {
      for (const selector of selectors) expect(selector.startsWith(`#content[${ENTER_ATTRIBUTE}] `), `${selector} { animation: ${value} }`).toBe(true);
    }
    // And nothing else under that mark animates by another name.
    for (const { selectors, value } of declared(['motion.css'], 'animation')) {
      if (selectors.some((selector) => selector.includes(ENTER_ATTRIBUTE)) && value !== 'none') expect(animationName(value)).toMatch(/^enter-/);
    }
    expect(readSheet('motion.css')).toContain(`#content[${ENTER_ATTRIBUTE}]`);
  });

  it('lets a control answer only under the acted mark', () => {
    const answering = declared(['motion.css'], 'animation').filter((entry) => animationName(entry.value).startsWith('acted-'));

    expect(ACTED_ATTRIBUTE).toBe('data-acted');
    expect(answering.length).toBeGreaterThanOrEqual(3);
    for (const { selectors, value } of answering) {
      for (const selector of selectors) expect(selector.includes(`[${ACTED_ATTRIBUTE}]`), `${selector} { animation: ${value} }`).toBe(true);
    }
  });

  it('lets the details of a slot of the doll fade in as one, and nothing in them slide', () => {
    // The details of an opened slot of the doll hold the row of the full list, opened; its button
    // "Hide" carries the attributes of the slot that was clicked, so the acted mark is on it too.
    const answering = declared(['motion.css'], 'animation').filter((entry) => entry.media === null && /^acted-/.test(animationName(entry.value)));
    const opening = answering.filter((entry) => animationName(entry.value) === 'acted-open').flatMap((entry) => entry.selectors);
    expect(opening).toEqual([`.setup-slots > .setup-slot:has(> .setup-slot-main [${ACTED_ATTRIBUTE}][aria-expanded="true"]) > .setup-slot-more`]);
    const card = answering.filter((entry) => entry.selectors.some((selector) => selector.startsWith('.slot-card')));
    expect(card.map((entry) => animationName(entry.value))).toEqual(['acted-fade']);

    // The row a slot card holds stands in no list of rows, so the rule of the list does not reach it.
    const markup = toString(setupPanel(setupView('bank'), { now: NOW, expanded: { weapon: true } }));
    const slotCard = markup.slice(markup.indexOf('<section class="slot-card"'));
    expect(slotCard).toContain('<div class="setup-slot gear-slot" id="setup-slot-weapon">');
    expect(slotCard).toContain('data-action="setup-toggle" data-slot="weapon" aria-expanded="true">Hide</button>');
    expect(markup).not.toContain('class="setup-slots"');
  });

  // Getting there (look and motion §11): the other ways of a place fade in under the control that
  // opened them, as the details of a slot of the doll do; nothing in them slides, and a reload
  // after "I have this", a fold or a picked monster marks nothing of its own.
  it('motion: the place row opens under the acted mark only', () => {
    const OPENED = `.travel-route:has(> .travel-more[${ACTED_ATTRIBUTE}][aria-expanded="true"]) > .travel-others`;
    const travel = declared(['motion.css'], 'animation').filter((entry) => entry.selectors.some((selector) => selector.includes('travel')));

    expect(travel.map((entry) => [entry.media, entry.selectors.filter((selector) => selector.includes('travel')), animationName(entry.value)])).toEqual([
      [null, [OPENED], 'acted-fade'],
      ['@media (prefers-reduced-motion: reduce)', [OPENED], 'acted-fade'],
    ]);
    expect(travel[0].value).toBe('acted-fade var(--dur-3) var(--ease-out) both');
    // The control that opens them is the one the acted mark finds again: its id and its data
    // attributes stay the same when the view is shown anew around it.
    const control = { action: 'travel-place', place: '0' };
    expect(actedSelector(control)).toBe('[data-action="travel-place"][data-place="0"]');
    // No place row, no card of Getting there and no fold of it comes in on its own, or answers the pointer.
    for (const sheet of ALL_SHEETS) {
      for (const rule of sheetRules(sheet).filter((entry) => entry.keyframes === null)) {
        for (const selector of rule.selectors.filter((entry) => /travel-(?:place|card|body|places|locked|elsewhere)/.test(entry))) {
          expect(selector, `${sheet}: ${selector}`).not.toMatch(/:hover|:active/);
          if (valueIn(rule, 'animation') !== undefined) expect(selector, `${sheet}: ${selector}`).toContain(`[${ACTED_ATTRIBUTE}]`);
        }
      }
    }
  });

  // The set tabs and the switches (look and motion §14; the set alternative plan, 5.6): choosing a tab
  // is a position of "More setups", which answers as every position does, and nothing new moves.
  it('motion: a set tab chosen answers as a position of the strip, and the counts and the switch mark move nothing', () => {
    const NEW = /setup-pick-tabs|inv-switch/;
    for (const sheet of ALL_SHEETS) {
      for (const rule of sheetRules(sheet)) {
        for (const selector of rule.selectors.filter((entry) => NEW.test(entry))) {
          expect(selector, `${sheet}: ${selector}`).not.toMatch(/:hover|:active|\[data-acted\]/);
          for (const property of ['animation', 'transition']) expect(valueIn(rule, property), `${sheet}: ${selector} ${property}`).toBeUndefined();
        }
      }
    }
    // A tab chosen from the list closes it and stands in the row, pressed: the glow of a pressed
    // position grows out of it, and what it switched fades in below the strip, as for any setup.
    const strip = declared(['motion.css'], 'animation').filter((entry) => entry.media === null).flatMap((entry) => entry.selectors);
    expect(strip).toContain(`.setup-seg[${ACTED_ATTRIBUTE}][aria-pressed="true"]::after`);
    expect(strip).toContain(`.setup-picker:has(> .setup-picks > [${ACTED_ATTRIBUTE}]) ~ *`);
    const markup = toString(setupPanel(setupView('setTab'), { now: NOW }));
    const row = markup.slice(markup.indexOf('<div class="setup-picks"'), markup.indexOf('</div>', markup.indexOf('<div class="setup-picks"')));
    expect(row).toMatch(/<button type="button" class="setup-seg setup-pick" id="setup-pick-1" data-action="setup-variant" data-variant="set:void@Vorkath\/Strategies#g0" aria-pressed="true"/);
  });

  it('animates nothing else but the loading blocks and the dot of an account that is online', () => {
    const others = declared(['motion.css'], 'animation').filter((entry) => entry.media === null && entry.value !== 'none' && !/^(enter|acted)-/.test(animationName(entry.value)));

    expect(others.map((entry) => [animationName(entry.value), entry.selectors])).toEqual([
      ['online-pulse', ['.sp-others::after']],
      ['loading-in', ['.loading-state']],
      ['loading-sweep', ['.skeleton::after']],
    ]);
  });

  // The app stands beside a game: what moves for as long as it is there pulls the eye for
  // nothing and keeps the window drawing every frame.
  it('loops nothing but the light on a loading block, which is there only while a view loads', () => {
    const looping = declared(['motion.css'], 'animation').filter((entry) => /\binfinite\b/.test(entry.value));

    expect(looping.map((entry) => [animationName(entry.value), entry.selectors])).toEqual([['loading-sweep', ['.skeleton::after']]]);
    // The dot of an account that is online pulses a few times when its line is written, then rests.
    const pulse = declared(['motion.css'], 'animation').find((entry) => animationName(entry.value) === 'online-pulse').value;
    expect(pulse).toMatch(/^online-pulse \d+ms var\(--ease-out\) [1-3]$/);
    expect(milliseconds(pulse.split(' ')[1]) * Number(pulse.split(' ').at(-1))).toBeLessThanOrEqual(6000);
  });

  it('uses every keyframes block it defines, and defines every one it uses', () => {
    const defined = [...new Set(keyframes(['motion.css']).map((entry) => entry.keyframes))];
    const used = [...new Set(declared(['motion.css'], 'animation').map((entry) => animationName(entry.value)).filter((name) => name !== 'none'))];

    expect(defined.toSorted()).toEqual(used.toSorted());
  });

  it('moves opacity and transform only, and never a property that moves the layout', () => {
    for (const step of keyframes(['motion.css'])) {
      expect(step.declarations.map(([property]) => property).filter((property) => !['opacity', 'transform'].includes(property)), `@keyframes ${step.keyframes}`).toEqual([]);
    }

    // A transition, in any stylesheet, names what it fades: opacity, transform or a colour.
    // "all", a size or a position would move the layout with it. (A stylesheet of a view may
    // fade colours of its own; one that says "all" has to be answered by a rule for the same
    // selector in a stylesheet that is loaded later, as motion.css answers the frame's .btn.)
    const effective = effectiveTransitions();
    expect(effective.size).toBeGreaterThan(5);
    for (const [selector, { sheet, properties }] of effective) {
      expect(properties.filter((property) => !NO_LAYOUT.includes(property)), `${sheet}: ${selector}`).toEqual([]);
    }
    // The look and the motion themselves write each transition out in full, in motion.css.
    expect(declared(['theme.css'], 'transition')).toEqual([]);
    for (const property of ['transition-property', 'transition-duration', 'will-change']) expect(declared(LAYER_SHEETS, property)).toEqual([]);
  });

  it('fades the colours of a control, so a pointer or a focus that changes them does not snap', () => {
    const effective = effectiveTransitions();

    for (const selector of ['.btn', '.nav-link', '.setup-seg', '.skill-tile']) {
      expect(effective.get(selector).sheet, selector).toBe('motion.css');
      for (const property of ['color', 'background-color', 'border-color', 'box-shadow', 'transform']) expect(effective.get(selector).properties, selector).toContain(property);
    }
    // A field: its edge and the ring of the focus.
    expect(effective.get('.input-full')).toEqual({ sheet: 'motion.css', properties: ['border-color', 'box-shadow'] });
    // Every colour fades at the shortest duration.
    for (const { value } of declared(['motion.css'], 'transition').filter((entry) => entry.media === null)) {
      for (const part of parts(value)) {
        if (COLOURS.includes(part.split(/\s+/)[0])) expect(part).toMatch(/ var\(--dur-1\) var\(--ease-out\)$/);
      }
    }
  });

  // A row that rises under the pointer says "click me". Only what can be clicked may say so; a tile of the
  // skilling grid is one button.
  it('lets only a control answer the pointer or a press', () => {
    const CONTROLS = ['.btn', '.nav-link', '.sidebar-profile', '.link', '.input-full', '.setup-seg', '.skill-tile', '.setup-variant', 'input[type="checkbox"]', 'input[type="radio"]', '::-webkit-scrollbar-thumb'];
    // A track holds positions of a switch.
    const subject = (selector) => selector.replace(/^\.(?:setup-modes|setup-tabs|setup-display|setup-picks|boss-states|boss-sort-track|slayer-choices|slayer-monsters|progress-tabs) > /, '');
    const isControl = (selector) => CONTROLS.some((control) => subject(selector).startsWith(control));
    // The two that are no control: a row of a long table is tinted so the eye can follow it
    // across, and the edge the bank's own stylesheet lights under the pointer is taken back.
    const NOT_CONTROLS = ['.data-table tbody tr:hover td', '.gear-slot:hover'];

    const answering = LAYER_SHEETS.flatMap((sheet) => sheetRules(sheet).filter((rule) => rule.keyframes === null))
      .flatMap((rule) => rule.selectors.filter((selector) => /:hover|:active/.test(selector)).map((selector) => ({ selector, rule })));

    expect(answering.length).toBeGreaterThan(10);
    expect(answering.map((entry) => entry.selector).filter((selector) => !isControl(selector)).toSorted()).toEqual(NOT_CONTROLS.toSorted());
    expect(styleOfRule('theme.css', '.gear-slot:hover')).toEqual([['border-color', 'var(--line)']]);
    // Nothing that is no control moves or takes a shadow under the pointer.
    for (const { selector, rule } of answering) {
      if (isControl(selector)) continue;
      expect(rule.declarations.map(([property]) => property).filter((property) => ['transform', 'box-shadow', 'opacity', 'z-index'].includes(property)), selector).toEqual([]);
    }
    // The rows, tiles and cards of the views are not among what answers.
    for (const name of ['.boss-row', '.stat-box', '.skill-item-full', '.setup-slot', '.card', '.profile-header-card']) {
      expect(answering.map((entry) => entry.selector).filter((selector) => selector === name || selector.startsWith(`${name}:`) || selector.startsWith(`${name}::`)), name).toEqual([]);
    }
  });

  it('keeps every duration between 120 and 320 ms, on the tokens of theme.css', () => {
    const durations = ['--dur-1', '--dur-2', '--dur-3', '--dur-4'].map(ms);
    expect(durations).toEqual(durations.toSorted((a, b) => a - b));
    expect(Math.min(...durations)).toBeGreaterThanOrEqual(120);
    expect(Math.max(...durations)).toBeLessThanOrEqual(320);

    // The two that are slow by nature: the light that runs over a loading block, and the ring
    // of the online dot. Everything else names a token for its time and no number.
    const SLOW = ['loading-sweep', 'online-pulse'];
    const timed = [...declared(['motion.css'], 'transition'), ...declared(['motion.css'], 'animation')].filter((entry) => entry.media === null && !entry.value.startsWith('none'));
    expect(timed.length).toBeGreaterThan(10);
    for (const { selectors, value } of timed) {
      for (const part of parts(value)) {
        const literal = part.replace(/var\([^)]*\)/g, '').match(/\b[\d.]+m?s\b/g) ?? [];
        if (SLOW.includes(animationName(part))) {
          expect(literal, part).toHaveLength(1);
          expect(milliseconds(literal[0])).toBeGreaterThanOrEqual(1000);
          expect(milliseconds(literal[0])).toBeLessThanOrEqual(3000);
          continue;
        }
        expect(literal, `${selectors.join(', ')} { ${part} }`).toEqual([]);
        expect(part).toMatch(/var\(--dur-[1-4]\)/);
        expect(part).toMatch(/var\(--ease-[a-z-]+\)/);
      }
    }
    for (const name of ['--ease-out', '--ease-in-out', '--ease-press']) expect(TOKENS.get(name)).toMatch(/^cubic-bezier\(/);
  });

  // A load that takes a moment longer than the wait would show the blocks for a few frames
  // and then the view: a flash. The wait is long enough for a view that is merely not instant.
  it('keeps the loading blocks out of sight for a quarter of a second', () => {
    const delay = ms('--loading-delay');

    expect(delay).toBeGreaterThanOrEqual(250);
    expect(delay).toBeLessThanOrEqual(400);
    for (const name of ['loading-in', 'loading-sweep']) {
      const { value } = declared(['motion.css'], 'animation').find((entry) => entry.media === null && animationName(entry.value) === name);
      expect(value, name).toContain(' var(--loading-delay) ');
    }
    // They are not there before the wait is over: the animation fills backwards.
    expect(declared(['motion.css'], 'animation').find((entry) => entry.media === null && animationName(entry.value) === 'loading-in').value).toMatch(/ both$/);
    expect(keyframes(['motion.css']).find((step) => step.keyframes === 'loading-in' && step.selectors.includes('from')).declarations).toEqual([['opacity', '0']]);
  });

  it('caps the stagger: the last part of a view starts within 300 ms and is in before the mark goes', () => {
    const rows = ms('--enter-base') + Number(TOKENS.get('--enter-steps')) * ms('--enter-step');
    const tiles = Number(TOKENS.get('--enter-tile-steps')) * ms('--enter-tile-step');

    expect(rows).toBeGreaterThan(0);
    expect(rows).toBeLessThanOrEqual(300);
    // Every delay of a part is its place among its siblings, capped by min().
    const delays = declared(['motion.css'], 'animation-delay').filter((entry) => entry.media === null);
    expect(delays.length).toBeGreaterThanOrEqual(3);
    for (const { value } of delays) expect(value).toMatch(/min\(sibling-index\(\) - 1, var\(--enter-(?:tile-)?steps\)\) \* var\(--enter-(?:tile-)?step\)/);

    const longest = Math.max(rows, tiles) + ms('--dur-4');
    expect(longest).toBeLessThan(MARK_MS);
    expect(parseFloat(TOKENS.get('--enter-rise'))).toBeLessThanOrEqual(12);
  });

  // The tiles of a grid stand inside a card. A grid that was still filling in while the card
  // below it was there already pulled the eye back up.
  it('lets the tiles of a card ripple for 100 ms at most, and be in before the part below their card', () => {
    const ripple = Number(TOKENS.get('--enter-tile-steps')) * ms('--enter-tile-step');
    const tiles = declared(['motion.css'], 'animation').find((entry) => entry.media === null && animationName(entry.value) === 'enter-pop');
    const delay = declared(['motion.css'], 'animation-delay').find((entry) => entry.value.includes('--enter-tile-step'));

    expect(ripple).toBeGreaterThan(0);
    expect(ripple).toBeLessThanOrEqual(100);
    // They start with their card, not after a wait of their own.
    expect(delay.value).toBe('calc(min(sibling-index() - 1, var(--enter-tile-steps)) * var(--enter-tile-step))');
    expect(delay.selectors).toEqual(tiles.selectors);
    expect(tiles.value).toBe('enter-pop var(--dur-2) var(--ease-out) both');
    // The last tile is in before the part that follows its card by one step is.
    expect(ripple + ms('--dur-2')).toBeLessThanOrEqual(ms('--enter-step') + ms('--dur-3'));
  });

  // Windows reports "reduce motion" whenever its animation effects are switched off, which
  // many players do for speed. They lose what moves, not every fade.
  it('takes the movement away when the system asks for reduced motion, and keeps what only fades', () => {
    const reduced = sheetRules('motion.css').filter((rule) => rule.media !== null);
    const fades = (name) => keyframes(['motion.css']).filter((step) => step.keyframes === name).every((step) => step.declarations.every(([property]) => property === 'opacity'));

    expect(new Set(reduced.map((rule) => rule.media))).toEqual(new Set([REDUCED]));
    // First everything is switched off, for every element and both of its pseudo-elements.
    expect(reduced[0].selectors).toEqual(['*', '*::before', '*::after']);
    expect(reduced[0].declarations).toEqual([
      ['animation', 'none !important'],
      ['transition', 'none !important'],
    ]);
    // What is given back after that changes nothing's place.
    expect(reduced.length).toBeGreaterThan(3);
    for (const rule of reduced.slice(1)) {
      for (const [property, value] of rule.declarations) {
        const where = `${rule.selectors[0]} { ${property}: ${value} }`;
        expect(['animation', 'transition'], where).toContain(property);
        expect(value.endsWith(' !important'), where).toBe(true);
        expect(value, where).not.toMatch(/\binfinite\b/);
        if (property === 'transition') expect(transitioned(value).filter((name) => name === 'transform' || !NO_LAYOUT.includes(name)), where).toEqual([]);
        if (property === 'animation') {
          expect(parts(value), where).toHaveLength(1);
          expect(fades(animationName(value)), where).toBe(true);
        }
      }
    }
    // Nothing comes in one after the other: the shorthand takes every delay back, and no rule
    // of the block sets one again.
    expect(reduced.flatMap((rule) => rule.declarations.map(([property]) => property)).filter((property) => property === 'animation-delay')).toEqual([]);
    // A view that was gone to still fades in, under the same mark.
    const entering = reduced.find((rule) => rule.selectors.some((selector) => selector.startsWith(`#content[${ENTER_ATTRIBUTE}] `)));
    expect(valueIn(entering, 'animation')).toBe('enter-fade var(--dur-2) var(--ease-out) both !important');
    expect(entering.selectors.every((selector) => selector.startsWith(`#content[${ENTER_ATTRIBUTE}] `))).toBe(true);
    // The loading blocks keep their wait, or every navigation would flash them; then they are
    // simply there.
    const loading = reduced.find((rule) => rule.selectors.includes('.loading-state'));
    expect(loading.declarations).toEqual([['animation', 'loading-in 1ms linear var(--loading-delay) both !important']]);
    // It is the last block of the last stylesheet, so nothing comes after it to win over it.
    expect(sheetRules('motion.css').at(-1).media).toBe(REDUCED);
    expect(sheetRules('motion.css').findLastIndex((rule) => rule.media === null)).toBeLessThan(sheetRules('motion.css').findIndex((rule) => rule.media !== null));
    expect(ALL_SHEETS.at(-1)).toBe('motion.css');
  });

  it('resolves every token it times with', () => {
    for (const { value } of [...declared(['motion.css'], 'transition'), ...declared(['motion.css'], 'animation'), ...declared(['motion.css'], 'animation-delay')]) {
      expect(resolve(value, TOKENS)).not.toContain('var(');
    }
  });
});

// The declarations of the one rule of a stylesheet that names exactly this selector.
function styleOfRule(sheet, selector) {
  const rules = sheetRules(sheet).filter((rule) => rule.media === null && rule.keyframes === null && rule.selectors.length === 1 && rule.selectors[0] === selector);
  if (rules.length !== 1) throw new Error(`${sheet} has ${rules.length} rules for ${selector} alone`);
  return rules[0].declarations;
}

// renderer/index.js cannot be loaded under plain Node, so its wiring is proved by the smoke run
// of the real app and by the block above ("the loader, the writer and the marks together"),
// which wires the same three parts the same way. What is read from its source here are the two
// things nothing else would catch, and that none of the machine's entry points got lost (in a
// merge, say): the page would then simply stop moving, and no test would say so.
describe('renderer/index.js', () => {
  const code = readSource('src/renderer/index.js')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  it('tells the machine about a write into the content area before the markup is put', () => {
    const writer = code.match(/createWriter\(\((\w+), (\w+)\) => \{([\s\S]*?)\n\}\);/);

    expect(writer).not.toBeNull();
    const body = writer[3];
    expect(body).toContain('motion.writing()');
    expect(body.indexOf('motion.writing()')).toBeLessThan(body.indexOf('.innerHTML ='));
  });

  it('calls the machine at each of its entry points', () => {
    for (const call of ['createMotion(', 'motion.navigated()', 'motion.arriving(', 'motion.writing()', 'motion.clicked(', 'motion.typed()']) expect(code, call).toContain(call);
  });

  // The steps of a smoke run follow each other within milliseconds. A view that was never drawn
  // asked for none of its pictures, so the run would fail on "no item icon was asked for" by chance.
  it('holds the loader until the page has drawn, in a smoke run only', () => {
    expect(code).toContain('if (api.smoke) holdUntilDrawn(loader, createDrawn(');
  });

  it('loads the look and the motion after everything else it imports, the motion last', () => {
    const imports = [...code.matchAll(/^import\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)].map((match) => match[1]);

    expect(imports.slice(-3)).toEqual(['./styles/theme.css', './styles/themes.css', './styles/motion.css']);
    // No view and no component brings them along, which would load them earlier.
    const importers = rendererSources().filter(([, text]) => LAYER_SHEETS.some((sheet) => new RegExp(`import\\s+['"][./]+/styles/${sheet.replace('.', '\\.')}['"]`).test(text)));
    expect(importers.map(([file]) => file)).toEqual(['src/renderer/index.js']);
  });
});

describe('the stylesheets of the renderer', () => {
  it('are all loaded by a module of the renderer', () => {
    const loaded = new Set(rendererSources().flatMap(([, text]) => [...text.matchAll(/import\s+['"][./]+\/styles\/([\w-]+\.css)['"]/g)].map((match) => match[1])));

    expect([...loaded].toSorted()).toEqual(ALL_SHEETS.toSorted());
    // The look and the motion are the last two the page loads (see above); every other one is
    // found in the folder, so a stylesheet that is added later is held to the same rules.
    expect(ALL_SHEETS.slice(-2)).toEqual(LAYER_SHEETS);
    expect(BASE_SHEETS).toContain('app.css');
  });
});
