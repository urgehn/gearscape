// Roving focus: a panel of items of a setup (the equipment, an inventory with its rune pouch) is
// one stop of the Tab key, not one stop per item, and the arrow keys move between its items. On
// Yama the items alone were about ninety stops between the strip of setups and the rest of the
// page. The focus on an item still shows its card (tooltips.js).
//
// The markup marks a panel with `data-rove` and gives each of its items a tabindex: 0 for the
// one the Tab key reaches, -1 for the others. renderer/index.js hands every keydown to
// roveKey(); where the focus moves, the item it leaves gets -1 and the one it reaches 0, so Tab
// away and back returns to the same item. Left and right go through the items in the order of
// the page (the wiki's order of an inventory, the reading order of the equipment), up and down
// to the nearest item above or below, Home and End to the first and the last.

export const ROVE_GROUP = '[data-rove]';
export const ROVE_ITEM = '[tabindex]';

const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
// How far below or above an item has to stand to count as the next one in that direction, in
// pixels: the items of one row are level within this.
const ROW_SLACK = 4;

const centre = (rect) => ({ x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 });

// rects: the boxes { left, top, right, bottom } of the items of a panel, in the order of the
// page. from: the index of the item that has the focus. key: the key pressed. → the index of the
// item the focus goes to; `from` where there is none in that direction.
export function roveTarget(rects, from, key) {
  const last = rects.length - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  if (key === 'ArrowLeft') return Math.max(0, from - 1);
  if (key === 'ArrowRight') return Math.min(last, from + 1);
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return from;
  // The nearest item in that direction; one straight below or above wins over one that is as
  // near but to the side.
  const here = centre(rects[from]);
  const sign = key === 'ArrowDown' ? 1 : -1;
  let best = from;
  let score = Infinity;
  rects.forEach((rect, i) => {
    const there = centre(rect);
    const down = (there.y - here.y) * sign;
    if (i === from || down <= ROW_SLACK) return;
    const distance = down + 2 * Math.abs(there.x - here.x);
    if (distance < score) {
      score = distance;
      best = i;
    }
  });
  return best;
}

// event: a keydown of the page. → whether it was a key of a panel. Such a key moves the focus to
// another item of the panel and does nothing else (the page does not scroll).
export function roveKey(event) {
  if (!KEYS.includes(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const { target } = event;
  const group = target !== null && typeof target?.closest === 'function' ? target.closest(ROVE_GROUP) : null;
  if (group === null) return false;
  const items = [...group.querySelectorAll(ROVE_ITEM)];
  const from = items.indexOf(target);
  if (from === -1) return false;
  const to = roveTarget(items.map((item) => item.getBoundingClientRect()), from, event.key);
  event.preventDefault();
  if (to !== from) {
    items[from].setAttribute('tabindex', '-1');
    items[to].setAttribute('tabindex', '0');
    items[to].focus();
  }
  return true;
}
