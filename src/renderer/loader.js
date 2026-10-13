// The machinery between the views and the page: writing markup, loading a
// view, and loading it again when its data changes. Nothing here names a DOM
// element or a global: the elements, the document, the clock and the timer are
// handed in by renderer/index.js, so all of it runs and is tested without a DOM.
import { focusSelector } from './frame.js';
import { toString } from './html.js';

// Events from the main process come in bursts; one reload answers a burst.
export const RELOAD_DELAY_MS = 150;

// Remembers what was last written into each element, so that markup an element
// already holds is not written again. `put(element, markup)` does the writing;
// renderer/index.js provides it and stays the one file that writes into the page.
export function createWriter(put) {
  const written = new WeakMap(); // element -> the markup last written into it

  return {
    // toString() escapes whatever is not the result of the html tag. Markup
    // equal to what the element already holds is not written again unless
    // `force` is set: the elements then stay as they are, with their focus,
    // their scroll position and what the user typed. Returns whether it wrote.
    write(element, safe, force = false) {
      const markup = toString(safe);
      if (!force && written.get(element) === markup) return false;
      put(element, markup);
      written.set(element, markup);
      return true;
    },

    // For an element whose inside was changed in part: it no longer holds
    // what was last written into it as a whole.
    forget(element) {
      written.delete(element);
    },
  };
}

// Writes a view into the content area and puts the keyboard focus, the text
// cursor and the scroll position back where they were. A view is rendered anew
// whenever its data changes, and that can happen while the user is typing.
// `doc` is the document: its activeElement says where the focus is.
export function writeKeepingPlace(writer, content, doc, safe, force = false) {
  const active = doc.activeElement;
  const selector = active && content.contains(active) ? focusSelector(active) : null;
  const cursor = selector !== null && typeof active.selectionStart === 'number'
    ? [active.selectionStart, active.selectionEnd]
    : null;
  const scrollTop = content.scrollTop;

  writer.write(content, safe, force);

  content.scrollTop = scrollTop;
  if (selector === null) return;
  const again = content.querySelector(selector);
  if (again === null || again === doc.activeElement) return;
  again.focus({ preventScroll: true });
  if (cursor !== null && typeof again.selectionStart === 'number') again.setSelectionRange(cursor[0], cursor[1]);
}

// Loads a view's data, renders it, and keeps the view on screen up to date.
//   api                     handed to view.load(), together with the view's state
//   show(safe, force)       puts a rendered view on screen
//   showLoading(view)       a navigation began: puts the loading state on screen
//   showError(view, error)  the load or the render of `view` threw
//   now                     the clock a view measures ages against
export function createLoader({ api, show, showLoading, showError, now = Date.now, setTimeoutImpl = setTimeout }) {
  let shown = { view: null, data: null, state: null };
  let ticket = 0; // counts navigations; a load that finishes under an older number is dropped
  let pending = null; // the load in flight for the view on screen
  let rerun = null; // { force } when a reload was asked for while `pending` ran
  let reloadTimer = null;

  // Loads the data of `view` and renders it, again for as long as reloads were
  // asked for meanwhile. Resolves once the view (or its error) is on screen, or
  // a newer navigation has taken over.
  async function load(view, state, mine, force) {
    let forced = force;
    for (;;) {
      rerun = null;
      try {
        // The view's own state comes along: what a view loads can depend on it
        // (the boss that is open), and a view may tie its state to what it loaded.
        const data = await view.load(api, state);
        if (mine !== ticket) return;
        // render() itself stays pure: the time comes in with the state.
        state.now = now();
        const safe = view.render(data, state);
        shown = { view, data, state };
        show(safe, forced);
      } catch (error) {
        if (mine !== ticket) return;
        showError(view, error);
      }
      // Still the view on screen here: a load that was overtaken has returned above.
      if (rerun === null) return;
      forced = rerun.force;
    }
  }

  function begin(view, state, force) {
    const run = load(view, state, ticket, force).finally(() => {
      if (pending === run) pending = null;
    });
    pending = run;
    return run;
  }

  // Shows `view`, a view module, with `state`, that view's own UI state. A
  // load still running for the view that was on screen is left to finish, and
  // what it brings is dropped.
  function navigate(view, state) {
    ticket += 1;
    shown = { view, data: null, state };
    showLoading(view);
    return begin(view, state, true);
  }

  // Loads and renders the view on screen again. While a load is in flight no
  // second one is started; that load repeats itself once it is done.
  function reload(force = false) {
    if (shown.view === null) return Promise.resolve();
    if (pending !== null) {
      rerun = { force: force || rerun?.force === true };
      return pending;
    }
    return begin(shown.view, shown.state, force);
  }

  // One reload a moment from now, however often this is called until then.
  function reloadSoon() {
    if (reloadTimer !== null) return;
    reloadTimer = setTimeoutImpl(() => {
      reloadTimer = null;
      reload();
    }, RELOAD_DELAY_MS);
  }

  return {
    navigate,
    reload,
    reloadSoon,
    // { view, data, state } of the view on screen; data is null until its first load is done.
    shown: () => shown,
  };
}
