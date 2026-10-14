// Tooltips: the card an item of a setup shows while the pointer rests on it or the keyboard
// focus is on it (a slot of the equipment panel, a cell of an inventory, a rune of the pouch).
//
// The markup of every card is written with the view: the item carries `data-tip`, the id of
// its card, and `aria-describedby` with the same id, so a screen reader reads the card with
// the item. The card is a popover (`popover="manual"`): it is out of the layout until it is
// shown, and shown it lies in the top layer, above everything and cut off by nothing.
// renderer/index.js listens for the pointer, the focus and the keys and asks this module what
// to do; everything here is a pure function or a state machine with its clock handed in, so
// it runs and is tested without a DOM.
//
// The rules: a card appears after the pointer has rested on its item for TIP_DELAY_MS, at once
// while another card is open or has just closed (moving along a row of slots shows one card
// after the other), and at once for the keyboard focus. It stands beside the whole panel its
// item is part of (the equipment, an inventory grid, the rune pouch), level with the item, so
// the next item the pointer goes to is never under it; it never covers its item and stays
// inside the window (placeTip). In the layout of a setup it keeps off what the columns beside
// its item's show, where the window leaves room: the items of another panel, the details of a
// slot that was opened, and then the frame around the content area too. It goes when the pointer or the focus leaves, on Escape, on a
// press, when the page scrolls, and when what holds its item is written anew. After Escape or a
// press its item shows no card until the pointer or the focus has left it.

// The selector of an item that has a card.
export const TIP_ANCHOR = '[data-tip]';
// The panels a card stands beside: the equipment and the slots below it, an inventory grid and
// what the wiki lists past it, the rune pouch, and the facts of a row of the boss list.
export const TIP_PANEL = '.doll, .doll-others, .inv-pack, .inv-pack-row, .inv-pouch-row, .boss-facts';
// The layout of a setup (setupDoll.js), its columns, and what a card keeps off in the columns
// beside the one its item stands in: the panels of items and the details of an opened slot.
export const TIP_LAYOUT = '.doll-layout';
const TIP_COLUMN = '.doll-col';
export const TIP_AVOID = `${TIP_PANEL}, .slot-card`;
// The content area. A card that keeps off what stands beside its panel keeps off the frame around
// the area as well (the navigation, the bar on top, the footer), where the window leaves room.
export const TIP_AREA = '#content';
// How long the pointer rests on an item before its card appears.
export const TIP_DELAY_MS = 350;
// For how long after a card closed the next one appears at once.
export const TIP_WARM_MS = 300;
// The room between a card and its item, and between a card and the edge of the window.
export const TIP_GAP = 8;
export const TIP_MARGIN = 8;

// The sides a card is tried on, in order: beside the item first, where a row of slots or cells
// leaves it in sight, then below and above.
const SIDES = ['right', 'left', 'below', 'above'];

const clamp = (value, low, high) => Math.max(low, Math.min(value, high));

// anchor: the box of the item { left, top, right, bottom }. size: the card's { width, height }.
// viewport: { width, height } of the window. panel: the box of the panel the item is part of,
// or null. → { side, left, top }: where the card's upper left corner goes, in whole pixels.
// Where the card fits whole beside the panel, to its right or else to its left, it goes there,
// level with the item: it then covers no other item of the panel. Otherwise it goes on the
// first side of the item itself where it fits whole; beside the item it starts level with the
// item's top and is moved up as far as the window asks. Where it fits on no side (a window
// smaller than any card) it goes where it has most room and is held inside the window.
// avoid: boxes the card is to keep off besides (what the columns beside the panel show); with
// a panel, see clearOf.
export function placeTip(anchor, size, viewport, { gap = TIP_GAP, margin = TIP_MARGIN, panel = null, avoid = [] } = {}) {
  const boxes = Array.isArray(avoid) ? avoid.filter(isBox) : [];
  if (isBox(panel) && boxes.length > 0) {
    const clear = clearOf(anchor, size, viewport, panel, boxes, { gap, margin });
    if (clear !== null) return clear;
  }
  if (panel !== null && typeof panel === 'object') {
    const wide = { left: Math.min(panel.left, anchor.left), right: Math.max(panel.right, anchor.right), top: anchor.top, bottom: anchor.bottom };
    const beside = placeTip(wide, size, viewport, { gap, margin });
    const fits = beside.side === 'right' ? viewport.width - margin - (wide.right + gap) >= size.width
      : beside.side === 'left' ? wide.left - gap - margin >= size.width
        : false;
    if (fits) return beside;
  }
  const room = {
    right: viewport.width - margin - (anchor.right + gap),
    left: anchor.left - gap - margin,
    below: viewport.height - margin - (anchor.bottom + gap),
    above: anchor.top - gap - margin,
  };
  const needed = { right: size.width, left: size.width, below: size.height, above: size.height };
  const side = SIDES.find((name) => room[name] >= needed[name])
    ?? SIDES.reduce((best, name) => (room[name] / needed[name] > room[best] / needed[best] ? name : best));
  const level = clamp(anchor.top, margin, viewport.height - margin - size.height);
  const along = clamp(anchor.left, margin, viewport.width - margin - size.width);
  const inside = (left, top) => ({
    side,
    left: Math.round(clamp(left, margin, viewport.width - margin - size.width)),
    top: Math.round(clamp(top, margin, viewport.height - margin - size.height)),
  });
  if (side === 'right') return inside(anchor.right + gap, level);
  if (side === 'left') return inside(anchor.left - gap - size.width, level);
  if (side === 'below') return inside(along, anchor.bottom + gap);
  return inside(along, anchor.top - gap - size.height);
}

const isBox = (value) => value !== null && typeof value === 'object' && ['left', 'top', 'right', 'bottom'].every((side) => Number.isFinite(value[side]));
// How many square pixels two boxes share.
const shared = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

// Where a card goes that is to keep off `boxes` as well (placeTip with avoid). The places tried,
// in order: beside the panel, to its right and to its left, level with the item; below and above
// the panel, along its left edge; then beside the item itself, right, left, below and above. Of
// those where the card fits whole inside the window, the first that covers none of the boxes,
// else the one that covers least of them. null where it fits whole nowhere.
function clearOf(anchor, size, viewport, panel, boxes, { gap, margin }) {
  const wide = {
    left: Math.min(panel.left, anchor.left),
    right: Math.max(panel.right, anchor.right),
    top: Math.min(panel.top, anchor.top),
    bottom: Math.max(panel.bottom, anchor.bottom),
  };
  const level = clamp(anchor.top, margin, viewport.height - margin - size.height);
  const alongPanel = clamp(wide.left, margin, viewport.width - margin - size.width);
  const alongItem = clamp(anchor.left, margin, viewport.width - margin - size.width);
  const places = [
    ['right', wide.right + gap, level],
    ['left', wide.left - gap - size.width, level],
    ['below', alongPanel, wide.bottom + gap],
    ['above', alongPanel, wide.top - gap - size.height],
    ['right', anchor.right + gap, level],
    ['left', anchor.left - gap - size.width, level],
    ['below', alongItem, anchor.bottom + gap],
    ['above', alongItem, anchor.top - gap - size.height],
  ].map(([side, left, top]) => ({ side, left: Math.round(left), top: Math.round(top) }));
  const fits = places.filter(({ left, top }) => left >= margin && top >= margin && left + size.width <= viewport.width - margin && top + size.height <= viewport.height - margin);
  if (fits.length === 0) return null;
  const covered = (place) => boxes.reduce((sum, box) => sum + shared({ left: place.left, top: place.top, right: place.left + size.width, bottom: place.top + size.height }, box), 0);
  return fits.reduce((best, place) => (covered(place) < covered(best) ? place : best));
}

// Decides when a card is shown.
//   show(anchor)  puts the card of `anchor` on screen (renderer/index.js finds it by data-tip)
//   hide()        takes the card that is on screen away
//   now, setTimeoutImpl, clearTimeoutImpl: the clock and the timer
// An anchor is the element of an item; `key` is its data-tip, which names the same item again
// after its view was written anew.
// renderer/index.js calls:
//   enter(anchor, key)         the pointer came onto an item
//   leave(anchor, key)         the pointer left it
//   focus(anchor, key, keys)   the focus came onto an item; keys: by the keyboard
//   blur(anchor, key)          the focus left it
//   press(anchor, key)         the item was pressed (it opens its details instead)
//   escape()                   Escape was pressed; → whether a card was closed
//   close()                    the page scrolled: the card no longer stands by its item
export function createTips({ show, hide, now = Date.now, setTimeoutImpl = setTimeout, clearTimeoutImpl = clearTimeout }) {
  let shown = null; // { anchor, key } of the card on screen
  let pending = null; // { anchor, timer } of a card that waits for its delay
  let closedAt = -Infinity;
  let quiet = null; // the key of an item that shows no card until the pointer has left it

  function cancel() {
    if (pending === null) return;
    clearTimeoutImpl(pending.timer);
    pending = null;
  }

  function open(anchor, key) {
    cancel();
    if (shown?.anchor === anchor) return;
    shown = { anchor, key };
    show(anchor);
  }

  function close() {
    cancel();
    if (shown === null) return false;
    shown = null;
    closedAt = now();
    hide();
    return true;
  }

  return {
    enter(anchor, key) {
      if (key === quiet || shown?.anchor === anchor) return;
      if (shown !== null || now() - closedAt <= TIP_WARM_MS) {
        open(anchor, key);
        return;
      }
      if (pending?.anchor === anchor) return;
      cancel();
      pending = {
        anchor,
        timer: setTimeoutImpl(() => {
          pending = null;
          open(anchor, key);
        }, TIP_DELAY_MS),
      };
    },

    leave(anchor, key) {
      if (key === quiet) quiet = null;
      if (pending?.anchor === anchor) cancel();
      if (shown?.anchor === anchor) close();
    },

    focus(anchor, key, keys) {
      if (keys === true && key !== quiet) open(anchor, key);
    },

    // Leaving an item by the keyboard ends its quiet as leaving it by the pointer does: Escape,
    // Tab away and Tab back shows its card again.
    blur(anchor, key) {
      if (key !== undefined && key === quiet) quiet = null;
      if (shown?.anchor === anchor) close();
    },

    press(anchor, key) {
      quiet = key;
      if (pending?.anchor === anchor) cancel();
      close();
    },

    escape() {
      if (shown !== null) quiet = shown.key;
      else if (pending === null) return false;
      return close() || true;
    },

    close,

    // The anchor whose card is on screen, null when none is.
    shown: () => shown?.anchor ?? null,
  };
}

// === WIRING ===
// What renderer/index.js hands the events of the page to. Nothing here listens (index.js is
// the one file that does): each function takes the event index.js was given and asks the
// machine above. doc: the document, or anything with getElementById, querySelectorAll and
// documentElement, as the tests hand in. timers: { now, setTimeoutImpl, clearTimeoutImpl } for
// createTips. → { tips, pointerover, pointerout, focusin, focusout, pointerdown, keydown,
// scroll, writing }.
export function tipWiring(doc, timers = {}) {
  const tips = createTips({
    ...timers,
    // The card is the popover the item names; it is placed beside the panel of the item.
    show(anchor) {
      const card = doc.getElementById(anchor.dataset.tip);
      if (card === null || typeof card?.showPopover !== 'function') return;
      if (!card.matches(':popover-open')) card.showPopover();
      const { clientWidth: width, clientHeight: height } = doc.documentElement;
      const panel = anchor.closest(TIP_PANEL);
      const place = placeTip(anchor.getBoundingClientRect(), card.getBoundingClientRect(), { width, height }, {
        panel: panel === null ? null : panel.getBoundingClientRect(),
        avoid: avoidedBy(anchor, { width, height }),
      });
      card.style.left = `${place.left}px`;
      card.style.top = `${place.top}px`;
      card.dataset.side = place.side;
    },
    hide() {
      for (const card of doc.querySelectorAll('[popover]:popover-open')) card.hidePopover();
    },
  });
  const anchorOf = (node) => (node !== null && typeof node?.closest === 'function' ? node.closest(TIP_ANCHOR) : null);
  const isNode = (value) => value !== null && typeof value === 'object';
  // What the card of `anchor` keeps off: in the layout of a setup, the panels of items and the
  // details of an opened slot that stand in another column than the item; nothing elsewhere.
  function besideOf(anchor) {
    const layout = anchor.closest(TIP_LAYOUT);
    if (layout === null || typeof layout.querySelectorAll !== 'function') return [];
    const own = anchor.closest(TIP_COLUMN);
    return [...layout.querySelectorAll(TIP_AVOID)].filter((element) => own === null || !own.contains(element));
  }
  // The boxes the card keeps off: those of besideOf, and where there are any, the four strips of
  // the window around the content area. Nothing where nothing stands beside the panel.
  function avoidedBy(anchor, viewport) {
    const beside = besideOf(anchor).map((element) => element.getBoundingClientRect());
    const area = beside.length === 0 ? null : anchor.closest(TIP_AREA);
    if (area === null) return beside;
    const { left, top, right, bottom } = area.getBoundingClientRect();
    const frame = [
      { left: 0, top: 0, right: left, bottom: viewport.height },
      { left: right, top: 0, right: viewport.width, bottom: viewport.height },
      { left: 0, top: 0, right: viewport.width, bottom: top },
      { left: 0, top: bottom, right: viewport.width, bottom: viewport.height },
    ];
    return [...beside, ...frame.filter((strip) => strip.right > strip.left && strip.bottom > strip.top)];
  }

  return {
    tips,
    pointerover(event) {
      const anchor = anchorOf(event.target);
      if (anchor !== null) tips.enter(anchor, anchor.dataset.tip);
    },
    pointerout(event) {
      const anchor = anchorOf(event.target);
      // Onto a part of the same item is no leaving.
      if (anchor !== null && !(isNode(event.relatedTarget) && anchor.contains(event.relatedTarget))) tips.leave(anchor, anchor.dataset.tip);
    },
    // The item holds the control that takes the focus; the card opens at once for the keyboard.
    focusin(event) {
      const anchor = anchorOf(event.target);
      if (anchor !== null) tips.focus(anchor, anchor.dataset.tip, typeof event.target.matches === 'function' && event.target.matches(':focus-visible'));
    },
    // The focus going to another element ends the item's quiet; an element that is taken out of
    // the page (its view written anew after a press) sends it nowhere, and the quiet stays.
    focusout(event) {
      const anchor = anchorOf(event.target);
      if (anchor !== null) tips.blur(anchor, isNode(event.relatedTarget) ? anchor.dataset.tip : undefined);
    },
    pointerdown(event) {
      const anchor = anchorOf(event.target);
      if (anchor !== null) tips.press(anchor, anchor.dataset.tip);
    },
    keydown(event) {
      if (event.key === 'Escape') tips.escape();
    },
    // A card stands by its item; when the page moves under it, it goes.
    scroll() {
      tips.close();
    },
    // Before `element` is written anew: a card whose item stands in it goes with it, and the
    // machine no longer holds an item that has left the page. The next pointer move brings it
    // back at once, through the warm path.
    writing(element) {
      const anchor = tips.shown();
      if (anchor !== null && element.contains(anchor)) tips.close();
    },
  };
}
