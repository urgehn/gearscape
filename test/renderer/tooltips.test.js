// The card an item of a setup shows under the pointer and the keyboard focus: where it goes
// (placeTip) and when it is shown (createTips). renderer/index.js wires both to the page; the
// smoke run and the screenshots of the harness show them working there.
import { describe, expect, it, vi } from 'vitest';
import { TIP_ANCHOR, TIP_DELAY_MS, TIP_GAP, TIP_MARGIN, TIP_WARM_MS, createTips, placeTip } from '../../src/renderer/tooltips.js';
import { readSource } from './styles.js';

const WINDOW = { width: 1400, height: 900 };
const box = (left, top, width = 40, height = 40) => ({ left, top, right: left + width, bottom: top + height });
const CARD = { width: 300, height: 160 };

// Whether two boxes share any pixel.
const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const cardBox = (place, size = CARD) => box(place.left, place.top, size.width, size.height);
const inside = (place, size = CARD, view = WINDOW) =>
  place.left >= TIP_MARGIN && place.top >= TIP_MARGIN && place.left + size.width <= view.width - TIP_MARGIN && place.top + size.height <= view.height - TIP_MARGIN;

describe('placeTip', () => {
  it('puts the card to the right of its item, level with its top, a gap away', () => {
    const anchor = box(300, 400);

    expect(placeTip(anchor, CARD, WINDOW)).toEqual({ side: 'right', left: anchor.right + TIP_GAP, top: 400 });
  });

  it('goes to the left where the right has no room, then below, then above', () => {
    expect(placeTip(box(1200, 400), CARD, WINDOW)).toEqual({ side: 'left', left: 1200 - TIP_GAP - CARD.width, top: 400 });
    // A wide card beside an item in the middle of a narrow window: below it.
    const narrow = { width: 500, height: 900 };
    expect(placeTip(box(230, 100), CARD, narrow)).toEqual({ side: 'below', left: 192, top: 140 + TIP_GAP });
    expect(placeTip(box(230, 800), CARD, narrow)).toEqual({ side: 'above', left: 192, top: 800 - TIP_GAP - CARD.height });
  });

  it('moves the card up beside an item near the bottom of the window, and never past its top', () => {
    const low = placeTip(box(300, 850), CARD, WINDOW);
    expect(low).toEqual({ side: 'right', left: 348, top: WINDOW.height - TIP_MARGIN - CARD.height });

    const tall = { width: 300, height: 1200 };
    expect(placeTip(box(300, 400), tall, WINDOW).top).toBe(TIP_MARGIN);
  });

  it('never covers its item and stays inside the window, wherever the item is', () => {
    for (let left = 0; left <= WINDOW.width - 40; left += 45) {
      for (let top = 0; top <= WINDOW.height - 40; top += 45) {
        const anchor = box(left, top);
        const place = placeTip(anchor, CARD, WINDOW);

        expect(overlaps(cardBox(place), anchor), `${left},${top}`).toBe(false);
        expect(inside(place), `${left},${top}`).toBe(true);
      }
    }
  });

  it('holds a card inside a window that is too small for it on every side', () => {
    const tiny = { width: 320, height: 200 };
    const place = placeTip(box(140, 80), CARD, tiny);

    expect(inside(place, CARD, tiny)).toBe(true);
  });

  it('places on whole pixels', () => {
    const place = placeTip({ left: 300.4, top: 400.6, right: 340.4, bottom: 440.6 }, { width: 300.2, height: 160.7 }, WINDOW);

    expect(Number.isInteger(place.left)).toBe(true);
    expect(Number.isInteger(place.top)).toBe(true);
  });
});

// A machine with a clock and timers of its own, and the cards it asked to show and hide.
function setup() {
  let time = 1000;
  const timers = new Map();
  let next = 1;
  const shown = [];
  const calls = [];
  const tips = createTips({
    show: (anchor) => {
      shown.push(anchor);
      calls.push(`show ${anchor}`);
    },
    hide: () => calls.push('hide'),
    now: () => time,
    setTimeoutImpl(run, ms) {
      const id = next;
      next += 1;
      timers.set(id, { run, at: time + ms });
      return id;
    },
    clearTimeoutImpl: (id) => timers.delete(id),
  });
  const pass = (ms) => {
    time += ms;
    for (const [id, timer] of [...timers]) if (timer.at <= time && timers.delete(id)) timer.run();
  };
  return { tips, pass, calls, timers };
}

describe('createTips', () => {
  it('shows the card of an item the pointer rests on, after the delay', () => {
    const { tips, pass, calls } = setup();

    tips.enter('weapon', 'tip-weapon');
    pass(TIP_DELAY_MS - 1);
    expect(calls).toEqual([]);
    pass(1);
    expect(calls).toEqual(['show weapon']);
    expect(tips.shown()).toBe('weapon');
  });

  it('shows nothing for a pointer that passes over an item', () => {
    const { tips, pass, calls, timers } = setup();

    tips.enter('weapon', 'tip-weapon');
    pass(100);
    tips.leave('weapon', 'tip-weapon');
    pass(TIP_DELAY_MS);

    expect(calls).toEqual([]);
    expect(timers.size).toBe(0);
  });

  it('moving along a row of items shows one card after the other at once', () => {
    const { tips, pass, calls } = setup();

    tips.enter('weapon', 'tip-weapon');
    pass(TIP_DELAY_MS);
    tips.leave('weapon', 'tip-weapon');
    pass(TIP_WARM_MS - 10);
    tips.enter('body', 'tip-body');

    expect(calls).toEqual(['show weapon', 'hide', 'show body']);
    // Once the cards have rested a while, the next one waits for its delay again.
    tips.leave('body', 'tip-body');
    pass(TIP_WARM_MS + 1);
    tips.enter('shield', 'tip-shield');
    expect(calls.at(-1)).toBe('hide');
    pass(TIP_DELAY_MS);
    expect(calls.at(-1)).toBe('show shield');
  });

  it('entering the same item again, or a part of it, changes nothing', () => {
    const { tips, pass, calls } = setup();

    tips.enter('weapon', 'tip-weapon');
    pass(200);
    tips.enter('weapon', 'tip-weapon');
    pass(TIP_DELAY_MS - 200);
    tips.enter('weapon', 'tip-weapon');

    expect(calls).toEqual(['show weapon']);
  });

  it('shows the card at once for the keyboard focus, not for a focus a click gave', () => {
    const { tips, calls } = setup();

    tips.focus('head', 'tip-head', false);
    expect(calls).toEqual([]);
    tips.focus('head', 'tip-head', true);
    expect(calls).toEqual(['show head']);
    tips.blur('head');
    expect(calls).toEqual(['show head', 'hide']);
  });

  it('Escape closes the card, and the item shows none until the pointer has left it', () => {
    const { tips, pass, calls } = setup();

    tips.enter('weapon', 'tip-weapon');
    pass(TIP_DELAY_MS);
    expect(tips.escape()).toBe(true);
    expect(calls).toEqual(['show weapon', 'hide']);
    expect(tips.shown()).toBeNull();

    // The pointer is still on the item: it stays closed, also for the focus.
    tips.enter('weapon', 'tip-weapon');
    tips.focus('weapon', 'tip-weapon', true);
    pass(TIP_DELAY_MS);
    expect(calls).toEqual(['show weapon', 'hide']);
    // Once the pointer has left it, it shows its card again.
    tips.leave('weapon', 'tip-weapon');
    pass(TIP_WARM_MS + 1);
    tips.enter('weapon', 'tip-weapon');
    pass(TIP_DELAY_MS);
    expect(calls.at(-1)).toBe('show weapon');
    // Escape with nothing on screen does nothing.
    tips.leave('weapon', 'tip-weapon');
    expect(tips.escape()).toBe(false);
  });

  it('Escape takes back a card that is waiting for its delay', () => {
    const { tips, pass, calls } = setup();

    tips.enter('weapon', 'tip-weapon');
    expect(tips.escape()).toBe(true);
    pass(TIP_DELAY_MS);

    expect(calls).toEqual([]);
  });

  it('a press closes the card, and the item, which opens its details, shows none until left', () => {
    const { tips, pass, calls } = setup();

    tips.enter('weapon', 'tip-weapon');
    pass(TIP_DELAY_MS);
    tips.press('weapon', 'tip-weapon');
    expect(calls).toEqual(['show weapon', 'hide']);

    // The view is written anew with the details open: the same item, by its key, as a new element.
    tips.enter('weapon again', 'tip-weapon');
    tips.focus('weapon again', 'tip-weapon', true);
    pass(TIP_DELAY_MS);
    expect(calls).toEqual(['show weapon', 'hide']);
    tips.leave('weapon again', 'tip-weapon');
    pass(TIP_WARM_MS + 1);
    tips.enter('weapon again', 'tip-weapon');
    pass(TIP_DELAY_MS);
    expect(calls.at(-1)).toBe('show weapon again');
  });

  it('a press before the delay is over shows no card', () => {
    const { tips, pass, calls } = setup();

    tips.enter('weapon', 'tip-weapon');
    tips.press('weapon', 'tip-weapon');
    pass(TIP_DELAY_MS);

    expect(calls).toEqual([]);
  });

  it('close() takes the card away, as a scroll of the page asks', () => {
    const { tips, pass, calls } = setup();

    tips.enter('weapon', 'tip-weapon');
    pass(TIP_DELAY_MS);
    expect(tips.close()).toBe(true);
    expect(tips.close()).toBe(false);
    expect(calls).toEqual(['show weapon', 'hide']);
  });

  it('leaving or blurring another item leaves the card on screen alone', () => {
    const { tips, pass, calls } = setup();

    tips.enter('weapon', 'tip-weapon');
    pass(TIP_DELAY_MS);
    tips.leave('body', 'tip-body');
    tips.blur('body');

    expect(calls).toEqual(['show weapon']);
    expect(tips.shown()).toBe('weapon');
  });

  it('uses its own timer, and starts none it does not need', () => {
    const setTimeoutImpl = vi.fn(() => 1);
    const tips = createTips({ show: () => {}, hide: () => {}, now: () => 0, setTimeoutImpl, clearTimeoutImpl: () => {} });

    tips.focus('head', 'tip-head', true);
    tips.blur('head');
    expect(setTimeoutImpl).not.toHaveBeenCalled();
  });
});

describe('renderer/index.js', () => {
  const code = readSource('src/renderer/index.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('finds an item with a card by data-tip', () => {
    expect(TIP_ANCHOR).toBe('[data-tip]');
    expect(code).toContain('closest(event, TIP_ANCHOR)');
  });

  it('tells the machine about the pointer, the focus, a press, Escape and a scroll', () => {
    for (const call of ['createTips(', 'tips.enter(', 'tips.leave(', 'tips.focus(', 'tips.blur(', 'tips.press(', 'tips.escape()', 'tips.close()']) {
      expect(code, call).toContain(call);
    }
    for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout', 'pointerdown', 'scroll']) {
      expect(code, event).toMatch(new RegExp(`document\\.addEventListener\\(\\s*'${event}'`));
    }
  });

  it('shows a card as a popover, placed by placeTip inside the window', () => {
    expect(code).toContain('card.showPopover()');
    expect(code).toContain('card.hidePopover()');
    expect(code).toMatch(/placeTip\(anchor\.getBoundingClientRect\(\), card\.getBoundingClientRect\(\),/);
  });
});
