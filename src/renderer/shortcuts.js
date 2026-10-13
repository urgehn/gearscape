// The keys the page answers to wherever the focus is. What a key asks for is worked out here,
// from the event alone, so it runs and is tested without a DOM; renderer/index.js listens and
// acts.

// The search box of a view, as the page finds it: the first search field of the content area.
export const SEARCH_BOX_SELECTOR = 'input[type="search"]';

// The kinds of <input> that take no text: a "/" pressed on one of them is not being typed.
const NO_TEXT_INPUTS = ['button', 'checkbox', 'radio', 'range', 'reset', 'submit'];

// Whether what has the focus takes typed text, so that a key pressed there is text.
function takesText(target) {
  if (target === null || typeof target !== 'object') return false;
  const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !NO_TEXT_INPUTS.includes(String(target.type).toLowerCase());
  return target.isContentEditable === true;
}

// event: a keydown event. → whether it asks for the search box of the view on screen:
//   Ctrl+F  as everywhere, also from inside a field
//   /       outside a field; inside one it is a character like any other
// A key that repeats because it is held down, one pressed with Alt or the Windows key, and one
// that belongs to a text being composed ask for nothing.
export function isSearchKey(event) {
  if (event === null || typeof event !== 'object') return false;
  if (event.isComposing === true || event.repeat === true || event.altKey === true || event.metaKey === true) return false;
  if (event.ctrlKey === true) return event.shiftKey !== true && (event.key === 'f' || event.key === 'F');
  return event.key === '/' && !takesText(event.target);
}
