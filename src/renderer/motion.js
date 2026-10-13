// What decides when the page moves. Two things are marked in the page for styles/motion.css to
// animate, and nothing else ever starts an animation of content:
//
//   - the content area carries the attribute data-enter while the view a navigation loaded is
//     coming in (the user chose a view, or opened a boss);
//   - the control a click acted on carries data-acted once the view it changed is on screen
//     again (the tab that was chosen, the row that was opened).
//
// A view is written into the page far more often than that: again whenever its data changes
// (the sync status every 20 seconds, a dataset that arrived, new data of the account) and in
// part while the user types. None of those writes may animate, or the page would flicker under
// the reader. So the rule lives here, in one place, and is a pure state machine: the page and
// the timer are handed in by renderer/index.js, and all of it runs and is tested without a DOM.

export const ENTER_ATTRIBUTE = 'data-enter';
export const ACTED_ATTRIBUTE = 'data-acted';

// How long a mark stays. The longest animation of styles/motion.css, the last step of the
// stagger plus one duration, is over well before (a test holds the two against each other).
// The mark is taken away afterwards so that nothing that happens later (a media query that
// flips, an element that is shown again) can start an animation anew.
export const MARK_MS = 700;

// A click is the cause of the next view only for so long. A handler that needs longer than
// this to bring the view back was waiting for the network, and by then the user looks elsewhere.
export const ACTED_MAX_AGE_MS = 5000;

// How long a smoke run waits for the page to be drawn before it goes on without. A window that
// is not drawn at all (minimised, behind a locked screen) must slow a run down, not hang it.
export const DRAWN_TIMEOUT_MS = 250;

// → drawn(): a promise that is kept once the page has drawn what was last written into it.
//   requestFrame(run)  calls `run` before the next frame is drawn (requestAnimationFrame)
// It waits for the second frame: the callback of the first runs before that frame is laid out
// and drawn, the callback of the second after it was. Without frames it is kept after
// DRAWN_TIMEOUT_MS.
//
// Only a smoke run asks for it. Its steps follow each other within a few milliseconds, faster
// than the screen is drawn, and a view that was never drawn has asked for none of its pictures
// and run none of its animations: the run would have looked at nothing.
export function createDrawn({ requestFrame, setTimeoutImpl = setTimeout, clearTimeoutImpl = clearTimeout }) {
  return () =>
    new Promise((resolve) => {
      let kept = false;
      let timer = null;
      const keep = () => {
        if (kept) return;
        kept = true;
        clearTimeoutImpl(timer);
        resolve();
      };
      timer = setTimeoutImpl(keep, DRAWN_TIMEOUT_MS);
      requestFrame(() => requestFrame(keep));
    });
}

// loader: what createLoader() gave. drawn: what createDrawn() gave.
// Makes the loader's navigate() and reload() keep their promise only once the page has drawn
// what they showed, and gives the loader back. Every step of a smoke run ends in one of the
// two (a view is opened, a handler shows its view again), so this one place makes each step
// wait: neither the steps nor the handler context know of it.
export function holdUntilDrawn(loader, drawn) {
  for (const name of ['navigate', 'reload']) {
    const run = loader[name];
    loader[name] = (...args) => run(...args).then(drawn);
  }
  return loader;
}

const ATTRIBUTE_NAME = /^data-[a-z][a-z0-9-]*$/;

// 'inventoryTab' → 'data-inventory-tab', as the DOM names the attribute of a dataset key.
const attributeOf = (key) => `data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
// Inside a quoted attribute value of a selector: the quote, the backslash and line breaks.
const quoted = (value) => value.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ').replace(/\r/g, '\\d ');

// dataset: the dataset of an element that names an action ({ action, ...parameters }).
// → a selector that finds the same control again after its view was rendered anew: every
// data attribute with its value, 'data-action' first. null for what names no action.
export function actedSelector(dataset) {
  if (dataset === null || typeof dataset !== 'object') return null;
  const entries = Object.entries({ ...dataset }).filter(([, value]) => typeof value === 'string');
  const action = entries.find(([key]) => key === 'action');
  if (action === undefined || action[1] === '') return null;
  const others = entries.filter(([key]) => key !== 'action').sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const parts = [action, ...others].map(([key, value]) => {
    const name = attributeOf(key);
    return ATTRIBUTE_NAME.test(name) ? `[${name}="${quoted(value)}"]` : null;
  });
  return parts.includes(null) ? null : parts.join('');
}

// A mark that is set, stays for MARK_MS at most and can be taken away before.
function createMark(set, clear, setTimeoutImpl, clearTimeoutImpl) {
  let on = false;
  let timer = null;

  function end() {
    if (timer !== null) clearTimeoutImpl(timer);
    timer = null;
    if (!on) return;
    on = false;
    clear();
  }

  return {
    end,
    isOn: () => on,
    begin(value) {
      end();
      on = true;
      set(value);
      timer = setTimeoutImpl(() => {
        timer = null;
        end();
      }, MARK_MS);
    },
  };
}

// Decides which writes into the content area animate.
//   setEnter(on)        sets or removes the enter mark on the content area
//   setActed(selector)  marks the controls of the content area the selector finds as acted on;
//                       null takes the mark from every control that carries it
//   now                 the clock clicks are dated by
// renderer/index.js calls:
//   navigated()            a navigation began (before its loading state is written)
//   arriving(write, user)  a view, or the error in its place, is being shown; write() puts it
//                          on screen. user: the user asked for it (a navigation, or a handler
//                          that shows its view again), as opposed to a reload behind the scenes
//   writing()              markup is about to be put into the content area or a part of it
//   clicked(dataset)       a click on a control of the view that names an action
//   typed()                the user typed into a field of the view
export function createMotion({ setEnter, setActed, now = Date.now, setTimeoutImpl = setTimeout, clearTimeoutImpl = clearTimeout }) {
  // 'idle'     nothing waits
  // 'waiting'  a navigation began and what it loads has not been shown
  // 'due'      the write under way is the one that navigation waited for
  let phase = 'idle';
  let entered = false; // whether the write under way set the enter mark
  let click = null; // { selector, at }: the control the last click acted on

  const enter = createMark(() => setEnter(true), () => setEnter(false), setTimeoutImpl, clearTimeoutImpl);
  const acted = createMark(setActed, () => setActed(null), setTimeoutImpl, clearTimeoutImpl);

  return {
    navigated() {
      phase = 'waiting';
      click = null;
    },

    // → 'enter' when the write was the arrival of a navigation, 'acted' when it marked the
    // control a click acted on, null when nothing was marked.
    arriving(write, user = false) {
      entered = false;
      if (phase === 'waiting') phase = 'due';
      try {
        write();
      } finally {
        // The write may have been skipped, because the page already held the markup. The
        // navigation is over either way: a later write must not be taken for its arrival.
        if (phase === 'due') phase = 'idle';
      }
      const selector = click !== null && now() - click.at <= ACTED_MAX_AGE_MS ? click.selector : null;
      if (entered) {
        click = null;
        return 'enter';
      }
      // A reload behind the scenes is nobody's doing: the click keeps waiting for its own view.
      if (!user) return null;
      click = null;
      if (selector === null) return null;
      acted.begin(selector);
      return 'acted';
    },

    // Only the write a navigation waited for is marked. Every other write appears as it is and
    // ends what is still playing, because the elements it brings would start theirs anew.
    writing() {
      const due = phase === 'due';
      enter.end();
      acted.end();
      if (!due) return;
      phase = 'idle';
      entered = true;
      enter.begin();
    },

    clicked(dataset) {
      const selector = actedSelector(dataset);
      click = selector === null ? null : { selector, at: now() };
    },

    typed() {
      click = null;
    },

    // What the page is marked with right now.
    marks: () => ({ enter: enter.isOn(), acted: acted.isOn() }),
  };
}
