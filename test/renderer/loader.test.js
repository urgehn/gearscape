// The loading and writing logic of the renderer, run without a DOM: elements
// and the document are plain objects that behave like the real ones as far as
// loader.js looks, and the timer is one the test fires by hand.
import { describe, expect, it, vi } from 'vitest';
import { html } from '../../src/renderer/html.js';
import { RELOAD_DELAY_MS, createLoader, createWriter, writeKeepingPlace } from '../../src/renderer/loader.js';

const NOW = Date.UTC(2026, 9, 12, 18, 0, 0);

// A promise the test settles when it wants to.
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

// Lets everything that is ready to run, run.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createWriter', () => {
  const setup = () => {
    const put = vi.fn((element, markup) => {
      element.markup = markup;
    });
    return { put, writer: createWriter(put), element: {} };
  };

  it('writes the markup of the html tag into the element', () => {
    const { put, writer, element } = setup();

    expect(writer.write(element, html`<p>${'a < b'}</p>`)).toBe(true);

    expect(put.mock.calls).toEqual([[element, '<p>a &lt; b</p>']]);
  });

  it('escapes a plain string instead of writing it as markup', () => {
    const { writer, element } = setup();

    writer.write(element, '<img src=x onerror=alert(1)>');

    expect(element.markup).toBe('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('does not write markup the element already holds', () => {
    const { put, writer, element } = setup();
    writer.write(element, html`<p>one</p>`);

    expect(writer.write(element, html`<p>one</p>`)).toBe(false);
    expect(put).toHaveBeenCalledTimes(1);

    expect(writer.write(element, html`<p>two</p>`)).toBe(true);
    expect(put).toHaveBeenCalledTimes(2);
    expect(element.markup).toBe('<p>two</p>');
  });

  it('writes the same markup again when forced', () => {
    const { put, writer, element } = setup();
    writer.write(element, html`<p>one</p>`);

    expect(writer.write(element, html`<p>one</p>`, true)).toBe(true);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('remembers each element on its own', () => {
    const { put, writer, element } = setup();
    const other = {};
    writer.write(element, html`<p>one</p>`);

    expect(writer.write(other, html`<p>one</p>`)).toBe(true);
    expect(put).toHaveBeenLastCalledWith(other, '<p>one</p>');
  });

  it('writes again after forget(), for an element that was changed in part', () => {
    const { put, writer, element } = setup();
    writer.write(element, html`<p>one</p>`);

    writer.forget(element);

    expect(writer.write(element, html`<p>one</p>`)).toBe(true);
    expect(put).toHaveBeenCalledTimes(2);
  });
});

describe('writeKeepingPlace', () => {
  // A document and a content element that behave like the real ones when markup is written:
  // the old elements are gone (the focus falls back to the body), the scroll position is back
  // at the top, and `rendered` holds the elements the new markup produced.
  function page() {
    const doc = { body: { name: 'body' }, activeElement: null };
    doc.activeElement = doc.body;
    const content = {
      scrollTop: 0,
      children: [],
      rendered: [],
      contains: (element) => content.children.includes(element),
      querySelector: vi.fn((selector) => content.children.find((child) => child.selector === selector) ?? null),
    };
    const writer = createWriter((element, markup) => {
      element.markup = markup;
      element.scrollTop = 0;
      element.children = element.rendered;
      if (!element.children.includes(doc.activeElement)) doc.activeElement = doc.body;
    });
    // An element as the views render them: found again by its data-input name or its id.
    const element = ({ input, id, selectionStart, selectionEnd } = {}) => {
      const made = {
        selector: input ? `[data-input="${input}"]` : `[id="${id}"]`,
        dataset: input ? { input } : {},
        id: id ?? '',
        focus: vi.fn(() => {
          doc.activeElement = made;
        }),
        setSelectionRange: vi.fn(),
      };
      if (selectionStart !== undefined) Object.assign(made, { selectionStart, selectionEnd });
      return made;
    };
    return { doc, content, writer, element };
  }

  it('writes the markup into the content area', () => {
    const { doc, content, writer } = page();

    writeKeepingPlace(writer, content, doc, html`<p>one</p>`);

    expect(content.markup).toBe('<p>one</p>');
  });

  it('puts the scroll position back', () => {
    const { doc, content, writer } = page();
    content.scrollTop = 480;

    writeKeepingPlace(writer, content, doc, html`<p>one</p>`);

    expect(content.scrollTop).toBe(480);
  });

  it('gives the focus and the text cursor back to the field the user was typing in', () => {
    const { doc, content, writer, element } = page();
    const typing = element({ input: 'filter', selectionStart: 3, selectionEnd: 5 });
    content.children = [typing];
    doc.activeElement = typing;
    const again = element({ input: 'filter', selectionStart: 0, selectionEnd: 0 });
    content.rendered = [element({ input: 'rsn', selectionStart: 0, selectionEnd: 0 }), again];

    writeKeepingPlace(writer, content, doc, html`<p>new</p>`);

    expect(content.querySelector).toHaveBeenCalledWith('[data-input="filter"]');
    expect(again.focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    expect(again.setSelectionRange).toHaveBeenCalledExactlyOnceWith(3, 5);
    expect(doc.activeElement).toBe(again);
  });

  it('gives the focus back to an element with an id, without a text cursor to restore', () => {
    const { doc, content, writer, element } = page();
    const select = element({ id: 'default-account' });
    content.children = [select];
    doc.activeElement = select;
    const again = element({ id: 'default-account' });
    content.rendered = [again];

    writeKeepingPlace(writer, content, doc, html`<p>new</p>`);

    expect(again.focus).toHaveBeenCalledTimes(1);
    expect(again.setSelectionRange).not.toHaveBeenCalled();
  });

  it('leaves the focus alone when it is outside the content area', () => {
    const { doc, content, writer, element } = page();
    const refresh = element({ id: 'refresh' });
    doc.activeElement = refresh; // a button of the frame, not a child of the content area
    const sameId = element({ id: 'refresh' });
    content.rendered = [sameId];

    writeKeepingPlace(writer, content, doc, html`<p>new</p>`);

    expect(sameId.focus).not.toHaveBeenCalled();
    expect(content.querySelector).not.toHaveBeenCalled();
  });

  it('does not touch the focus when the markup is unchanged and nothing was written', () => {
    const { doc, content, writer, element } = page();
    writeKeepingPlace(writer, content, doc, html`<p>same</p>`);
    const typing = element({ input: 'filter', selectionStart: 2, selectionEnd: 2 });
    content.children = [typing];
    doc.activeElement = typing;

    writeKeepingPlace(writer, content, doc, html`<p>same</p>`);

    expect(typing.focus).not.toHaveBeenCalled();
    expect(typing.setSelectionRange).not.toHaveBeenCalled();
    expect(doc.activeElement).toBe(typing);
  });

  it('copes with a field that the new markup no longer has', () => {
    const { doc, content, writer, element } = page();
    const typing = element({ input: 'rsn', selectionStart: 1, selectionEnd: 1 });
    content.children = [typing];
    doc.activeElement = typing;
    content.rendered = [];

    expect(() => writeKeepingPlace(writer, content, doc, html`<p>new</p>`)).not.toThrow();
    expect(doc.activeElement).toBe(doc.body);
  });

  it('does not try to find again an element that has neither a data-input name nor an id', () => {
    const { doc, content, writer, element } = page();
    const anonymous = { ...element({ id: 'x' }), id: '', dataset: {} };
    content.children = [anonymous];
    doc.activeElement = anonymous;

    writeKeepingPlace(writer, content, doc, html`<p>new</p>`);

    expect(content.querySelector).not.toHaveBeenCalled();
  });
});

describe('createLoader', () => {
  // A loader with recorded outputs. `timers` holds what reloadSoon() scheduled.
  function setup() {
    const log = [];
    const timers = [];
    const clock = { time: NOW };
    const api = { name: 'window.gearscape' };
    const loader = createLoader({
      api,
      show: (safe, force) => log.push(['show', safe, force]),
      showLoading: (view) => log.push(['loading', view.id]),
      showError: (view, error) => log.push(['error', view.id, error.message]),
      now: () => clock.time,
      setTimeoutImpl: (callback, ms) => {
        timers.push({ callback, ms });
        return timers.length;
      },
    });
    return { log, timers, clock, api, loader };
  }

  // A view whose load() the test answers by hand. render() shows the data and the time it got.
  function view(id) {
    const loads = [];
    return {
      id,
      loads,
      load: vi.fn(() => {
        const next = deferred();
        loads.push(next);
        return next.promise;
      }),
      render: vi.fn((data, state) => `${id}:${data}@${state.now - NOW}`),
    };
  }

  it('shows the loading state, loads the view through the api and shows what it renders', async () => {
    const { log, api, loader } = setup();
    const bank = view('bank');
    const state = { filter: 'whip' };

    const done = loader.navigate(bank, state);
    expect(log).toEqual([['loading', 'bank']]);
    expect(bank.load).toHaveBeenCalledExactlyOnceWith(api, state);
    expect(loader.shown()).toEqual({ view: bank, data: null, state });

    bank.loads[0].resolve('gear');
    await done;

    // A navigation always writes: the loading state has to go, whatever stood there before.
    expect(log).toEqual([['loading', 'bank'], ['show', 'bank:gear@0', true]]);
    expect(bank.render).toHaveBeenCalledExactlyOnceWith('gear', state);
    expect(state).toEqual({ filter: 'whip', now: NOW });
    expect(loader.shown()).toEqual({ view: bank, data: 'gear', state });
  });

  // What a view loads can depend on its own state: the Bosses view asks for the setup of the
  // boss that is open.
  it("load receives the view's state", async () => {
    const { api, loader } = setup();
    const state = { open: 'vorkath' };
    const seen = [];
    const bosses = {
      id: 'bosses',
      load: vi.fn(async (_api, given) => {
        seen.push({ ...given });
        // What load() writes into the state is there when the view is rendered.
        given.accountId = 'a1';
        return given.open;
      }),
      render: vi.fn((data, given) => `${data}:${given.accountId}`),
    };

    await loader.navigate(bosses, state);
    state.open = 'zulrah';
    await loader.reload();

    expect(bosses.load.mock.calls.map(([first, second]) => [first === api, second === state])).toEqual([[true, true], [true, true]]);
    // The first load ran before the first render: the state had no time yet.
    expect(seen).toEqual([{ open: 'vorkath' }, { open: 'zulrah', accountId: 'a1', now: NOW }]);
    expect(bosses.render.mock.calls.map(([data]) => data)).toEqual(['vorkath', 'zulrah']);
    expect(bosses.render.mock.results.map((result) => result.value)).toEqual(['vorkath:a1', 'zulrah:a1']);
  });

  it('hands the view the time of each render, so ages are measured against the moment of the load', async () => {
    const { log, clock, loader } = setup();
    const bank = view('bank');
    const first = loader.navigate(bank, {});
    bank.loads[0].resolve('gear');
    await first;

    clock.time = NOW + 60_000;
    const again = loader.reload();
    bank.loads[1].resolve('gear');
    await again;

    expect(log.at(-1)).toEqual(['show', 'bank:gear@60000', false]);
  });

  it('reloads the view on screen without forcing the write, unless asked to', async () => {
    const { log, loader } = setup();
    const bank = view('bank');
    const first = loader.navigate(bank, {});
    bank.loads[0].resolve('one');
    await first;

    const quiet = loader.reload();
    bank.loads[1].resolve('two');
    await quiet;
    const forced = loader.reload(true);
    bank.loads[2].resolve('three');
    await forced;

    expect(log.slice(2)).toEqual([['show', 'bank:two@0', false], ['show', 'bank:three@0', true]]);
    expect(loader.shown().data).toBe('three');
  });

  it('has nothing to reload before the first navigation', async () => {
    const { log, loader } = setup();

    await expect(loader.reload()).resolves.toBeUndefined();

    expect(log).toEqual([]);
  });

  it('starts no second load while one runs: that load repeats itself once', async () => {
    const { log, loader } = setup();
    const bank = view('bank');
    const first = loader.navigate(bank, {});
    bank.loads[0].resolve('one');
    await first;

    const running = loader.reload();
    // Three more requests while the load is in flight: all of them get that load.
    expect(loader.reload()).toBe(running);
    expect(loader.reload()).toBe(running);
    expect(loader.reload()).toBe(running);
    expect(bank.load).toHaveBeenCalledTimes(2);

    bank.loads[1].resolve('two');
    await settle();
    // The data it brought may be older than the request, so it loads once more.
    expect(bank.load).toHaveBeenCalledTimes(3);
    expect(log.at(-1)).toEqual(['show', 'bank:two@0', false]);

    bank.loads[2].resolve('three');
    await running;
    expect(bank.load).toHaveBeenCalledTimes(3);
    expect(log.at(-1)).toEqual(['show', 'bank:three@0', false]);

    // Nothing is left over from that: the next reload is a single load again.
    const later = loader.reload();
    expect(later).not.toBe(running);
    bank.loads[3].resolve('four');
    await later;
    expect(bank.load).toHaveBeenCalledTimes(4);
  });

  it('forces the repeated load when one of the requests made meanwhile was forced', async () => {
    const { log, loader } = setup();
    const bank = view('bank');
    const first = loader.navigate(bank, {});
    bank.loads[0].resolve('one');
    await first;

    const running = loader.reload();
    loader.reload(true);
    loader.reload(false); // a later request that is not forced does not take the force away
    bank.loads[1].resolve('two');
    await settle();
    bank.loads[2].resolve('three');
    await running;

    expect(log.slice(2)).toEqual([['show', 'bank:two@0', false], ['show', 'bank:three@0', true]]);
  });

  it('drops what a load brings once the user has moved on to another view', async () => {
    const { log, loader } = setup();
    const bank = view('bank');
    const settings = view('settings');

    const slow = loader.navigate(bank, {});
    const fast = loader.navigate(settings, {});
    settings.loads[0].resolve('options');
    await fast;
    bank.loads[0].resolve('gear');
    await slow;

    expect(log).toEqual([['loading', 'bank'], ['loading', 'settings'], ['show', 'settings:options@0', true]]);
    expect(bank.render).not.toHaveBeenCalled();
    expect(loader.shown().view).toBe(settings);
  });

  // The account changed while its page was loading: the page is opened again, and the first answer is of the account before.
  it('drops what the load before brings when the same view is opened again', async () => {
    const { log, loader } = setup();
    const bank = view('bank');

    const first = loader.navigate(bank, {});
    const second = loader.navigate(bank, {});
    bank.loads[1].resolve('the second account');
    await second;
    bank.loads[0].resolve('the first account');
    await first;

    expect(log).toEqual([['loading', 'bank'], ['loading', 'bank'], ['show', 'bank:the second account@0', true]]);
    expect(loader.shown().data).toBe('the second account');
  });

  it('takes the page away at once when its view is opened again, and not when it is loaded again', async () => {
    const { log, loader } = setup();
    const bank = view('bank');
    const first = loader.navigate(bank, {});
    bank.loads[0].resolve('the first account');
    await first;
    log.length = 0;

    const again = loader.reload();
    expect(log).toEqual([]);
    bank.loads[1].resolve('the first account');
    await again;
    log.length = 0;

    loader.navigate(bank, {});
    expect(log).toEqual([['loading', 'bank']]);
    expect(loader.shown().data).toBeNull();
  });

  it('drops the error of a load the user has moved on from', async () => {
    const { log, loader } = setup();
    const bank = view('bank');
    const settings = view('settings');

    const slow = loader.navigate(bank, {});
    const fast = loader.navigate(settings, {});
    bank.loads[0].reject(new Error('too late to matter'));
    await slow;
    settings.loads[0].resolve('options');
    await fast;

    expect(log.filter(([kind]) => kind === 'error')).toEqual([]);
  });

  it('does not repeat a load for the old view when a reload was waiting and the user moved on', async () => {
    const { loader } = setup();
    const bank = view('bank');
    const settings = view('settings');
    const first = loader.navigate(bank, {});
    bank.loads[0].resolve('one');
    await first;

    const reloading = loader.reload();
    loader.reload(); // asks for a repeat of the bank load
    const moved = loader.navigate(settings, {});
    bank.loads[1].resolve('two');
    await reloading;
    settings.loads[0].resolve('options');
    await moved;

    expect(bank.load).toHaveBeenCalledTimes(2);
    expect(settings.load).toHaveBeenCalledTimes(1);
  });

  it('reloads the new view, not the old one, while the old one is still loading', async () => {
    const { log, loader } = setup();
    const bank = view('bank');
    const settings = view('settings');

    const slow = loader.navigate(bank, {});
    const fast = loader.navigate(settings, {});
    const reloading = loader.reload();
    expect(reloading).toBe(fast);
    settings.loads[0].resolve('one');
    await settle();
    settings.loads[1].resolve('two');
    await reloading;
    bank.loads[0].resolve('gear');
    await slow;

    expect(bank.load).toHaveBeenCalledTimes(1);
    expect(log.at(-1)).toEqual(['show', 'settings:two@0', false]);
  });

  it('shows the error of a load that fails, and loads again on the next reload', async () => {
    const { log, loader } = setup();
    const bank = view('bank');

    const failed = loader.navigate(bank, {});
    bank.loads[0].reject(new Error('the bank could not be read'));
    await failed;
    expect(log).toEqual([['loading', 'bank'], ['error', 'bank', 'the bank could not be read']]);

    const again = loader.reload(true);
    bank.loads[1].resolve('gear');
    await again;
    expect(log.at(-1)).toEqual(['show', 'bank:gear@0', true]);
  });

  it('shows the error of a render that throws', async () => {
    const { log, loader } = setup();
    const bank = view('bank');
    bank.render.mockImplementation(() => {
      throw new TypeError('view.slots is not iterable');
    });

    const done = loader.navigate(bank, {});
    bank.loads[0].resolve('gear');
    await done;

    expect(log.at(-1)).toEqual(['error', 'bank', 'view.slots is not iterable']);
  });

  it('answers a burst of events with one reload, 150 ms after the first', async () => {
    const { timers, loader } = setup();
    const bank = view('bank');
    const first = loader.navigate(bank, {});
    bank.loads[0].resolve('one');
    await first;

    loader.reloadSoon();
    loader.reloadSoon();
    loader.reloadSoon();

    expect(RELOAD_DELAY_MS).toBe(150);
    expect(timers.map((timer) => timer.ms)).toEqual([150]);
    expect(bank.load).toHaveBeenCalledTimes(1); // nothing before the timer fires

    timers[0].callback();
    expect(bank.load).toHaveBeenCalledTimes(2);
    bank.loads[1].resolve('two');
    await settle();

    // The burst is over: the next event starts a new wait.
    loader.reloadSoon();
    expect(timers).toHaveLength(2);
    timers[1].callback();
    expect(bank.load).toHaveBeenCalledTimes(3);
    bank.loads[2].resolve('three');
    await settle();
  });

  it('reloads without forcing when the timer fires, so an unchanged view is left as it is', async () => {
    const { log, timers, loader } = setup();
    const bank = view('bank');
    const first = loader.navigate(bank, {});
    bank.loads[0].resolve('one');
    await first;

    loader.reloadSoon();
    timers[0].callback();
    bank.loads[1].resolve('one');
    await settle();

    expect(log.at(-1)).toEqual(['show', 'bank:one@0', false]);
  });

  it('uses the real clock and the real timer when none is given', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(NOW + 5000);
      const shows = [];
      const loader = createLoader({ api: {}, show: (safe) => shows.push(safe), showLoading: () => {}, showError: () => {} });
      const bank = { id: 'bank', load: vi.fn(async () => 'gear'), render: (data, state) => `${data}@${state.now - NOW}` };
      await loader.navigate(bank, {});
      expect(shows).toEqual(['gear@5000']);

      loader.reloadSoon();
      await vi.advanceTimersByTimeAsync(RELOAD_DELAY_MS - 1);
      expect(bank.load).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(bank.load).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
