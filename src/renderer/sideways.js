// A table that is wider than its window scrolls sideways inside its view. Its place is lost when the
// view is written anew, as it is every half minute while a view renews (renewal.js): the content area
// keeps its own place (writeKeepingPlace in loader.js), not that of an element inside it.
// A view marks the one element whose place is kept with `data-sideways`.
export const SIDEWAYS_SELECTOR = '[data-sideways]';

// Runs `write`, which may put new elements into `content`, and scrolls the marked element of the new
// view to where the old one stood.
export function keepSideways(content, write) {
  const left = content.querySelector(SIDEWAYS_SELECTOR)?.scrollLeft ?? 0;
  write();
  if (left === 0) return;
  const table = content.querySelector(SIDEWAYS_SELECTOR);
  if (table !== null) table.scrollLeft = left;
}
