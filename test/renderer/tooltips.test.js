// The card an item of a setup shows under the pointer and the keyboard focus: where it goes
// (placeTip), when it is shown (createTips), and what the events of the page do to it
// (tipWiring, driven here with a page of plain objects). renderer/index.js hands the wiring its
// events; the smoke run and the screenshots of the harness show it working there.
import { describe, expect, it, vi } from 'vitest';
import { TIP_ANCHOR, TIP_AREA, TIP_AVOID, TIP_DELAY_MS, TIP_GAP, TIP_LAYOUT, TIP_MARGIN, TIP_PANEL, TIP_WARM_MS, createTips, placeTip, tipWiring } from '../../src/renderer/tooltips.js';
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

  it('after Escape on an item the keyboard is on, leaving it by the keyboard ends its quiet', () => {
    const { tips, calls } = setup();

    tips.focus('head', 'tip-head', true);
    tips.escape();
    tips.focus('head', 'tip-head', true);
    expect(calls).toEqual(['show head', 'hide']);
    // A blur of another item, or one that names no key, ends nothing.
    tips.blur('cape', 'tip-cape');
    tips.blur('head');
    tips.focus('head', 'tip-head', true);
    expect(calls).toEqual(['show head', 'hide']);
    // Tab away and back.
    tips.blur('head', 'tip-head');
    tips.focus('cape', 'tip-cape', true);
    tips.blur('cape', 'tip-cape');
    tips.focus('head', 'tip-head', true);
    expect(calls).toEqual(['show head', 'hide', 'show cape', 'hide', 'show head']);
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

// === THE WIRING ===
// A page without a browser: elements that know their box, their parent and their data-tip, and
// a document that finds them by id. Enough for tipWiring() to be driven as renderer/index.js
// drives it.
function fakePage() {
  const all = [];
  const element = (classes, { parent = null, rect = box(0, 0), tip = null, id = null } = {}) => {
    const node = {
      classes: new Set(classes.split(' ')),
      parent,
      rect,
      id,
      dataset: tip === null ? {} : { tip },
      style: {},
      open: false,
      focusVisible: false,
      getBoundingClientRect: () => node.rect,
      contains: (other) => {
        for (let at = other; at !== null && at !== undefined; at = at.parent) if (at === node) return true;
        return false;
      },
      // The selectors tipWiring asks for: an attribute, or a list of classes.
      matches(selector) {
        if (selector === ':focus-visible') return node.focusVisible;
        if (selector === ':popover-open') return node.open;
        if (selector === '[data-tip]') return node.dataset.tip !== undefined;
        if (selector.startsWith('#')) return node.id === selector.slice(1);
        return selector.split(',').some((part) => node.classes.has(part.trim().replace(/^\./, '')));
      },
      closest(selector) {
        for (let at = node; at !== null; at = at.parent) if (at.matches(selector)) return at;
        return null;
      },
      querySelectorAll: (selector) => all.filter((other) => other !== node && node.contains(other) && other.matches(selector)),
      showPopover() {
        node.open = true;
      },
      hidePopover() {
        node.open = false;
      },
    };
    all.push(node);
    return node;
  };
  const doc = {
    documentElement: { clientWidth: 1400, clientHeight: 900 },
    getElementById: (id) => all.find((node) => node.id === id) ?? null,
    querySelectorAll: (selector) => (selector === '[popover]:popover-open' ? all.filter((node) => node.id !== null && node.open) : []),
  };
  return { element, doc };
}

// The equipment of the doll as tipWiring meets it: a panel with two slots side by side, each
// holding its button and its card, and a part of the page outside the panel.
function dollPage() {
  const { element, doc } = fakePage();
  const content = element('content', { rect: box(0, 0, 1400, 900) });
  const doll = element('doll', { parent: content, rect: box(260, 430, 220, 248) });
  const slot = (name, left, top) => {
    const anchor = element(`doll-slot doll-at-${name}`, { parent: doll, rect: box(left, top), tip: `tip-doll-${name}` });
    const button = element('doll-btn', { parent: anchor, rect: box(left, top) });
    const card = element('tip', { parent: anchor, rect: { ...box(0, 0, 300, 160), width: 300, height: 160 }, id: `tip-doll-${name}` });
    return { anchor, button, card };
  };
  return { doc, content, doll, weapon: slot('weapon', 294, 534), body: slot('body', 350, 534), outside: element('legend', { parent: content }) };
}

// The machine's clock and timers, held by the test.
function clock() {
  let time = 1000;
  const timers = new Map();
  let next = 1;
  return {
    now: () => time,
    setTimeoutImpl(run, ms) {
      const id = next;
      next += 1;
      timers.set(id, { run, at: time + ms });
      return id;
    },
    clearTimeoutImpl: (id) => timers.delete(id),
    pass(ms) {
      time += ms;
      for (const [id, timer] of [...timers]) if (timer.at <= time && timers.delete(id)) timer.run();
    },
  };
}

describe('placeTip beside a panel', () => {
  const panel = box(260, 430, 220, 248);
  const slots = [box(350, 442), box(305, 488), box(294, 534), box(350, 534), box(406, 534), box(294, 626), box(406, 626)];

  it('puts the card beside the whole panel, level with the item, where it fits', () => {
    expect(placeTip(box(294, 534), CARD, WINDOW, { panel })).toEqual({ side: 'right', left: panel.right + TIP_GAP, top: 534 });
    // A panel at the right edge of the window: to its left.
    const right = box(1100, 300, 220, 248);
    expect(placeTip(box(1130, 400), CARD, WINDOW, { panel: right })).toEqual({ side: 'left', left: 1100 - TIP_GAP - CARD.width, top: 400 });
  });

  it('covers no item of the panel, whichever item it belongs to', () => {
    for (const item of slots) {
      const card = cardBox(placeTip(item, CARD, WINDOW, { panel }));
      for (const other of slots) expect(overlaps(card, other), JSON.stringify(item)).toBe(false);
      expect(inside(placeTip(item, CARD, WINDOW, { panel }))).toBe(true);
    }
  });

  it('beside the item itself where the window leaves no room beside the panel', () => {
    const narrow = { width: 700, height: 900 };
    const wide = box(150, 200, 400, 300);
    const place = placeTip(box(300, 250), CARD, narrow, { panel: wide });

    expect(place).toEqual(placeTip(box(300, 250), CARD, narrow));
    expect(overlaps(cardBox(place), box(300, 250))).toBe(false);
  });

  it('keeps off what stands beside the panel: then below or above it, where the window has room', () => {
    // The details of an opened slot to the right of the equipment, level with it.
    const details = box(508, 430, 850, 270);
    const weapon = box(294, 534);
    const place = placeTip(weapon, CARD, WINDOW, { panel, avoid: [details] });

    // To the right it would lie on the details, and the left has no room; below the panel it
    // would reach into them: above the panel, along its left edge.
    expect(place).toEqual({ side: 'above', left: panel.left, top: panel.top - TIP_GAP - CARD.height });
    expect(overlaps(cardBox(place), details)).toBe(false);
    for (const other of slots) expect(overlaps(cardBox(place), other)).toBe(false);
    // An inventory to the right that ends above the bottom of the panel: below it.
    const inventory = box(508, 300, 208, 300);
    expect(placeTip(weapon, CARD, WINDOW, { panel, avoid: [inventory] })).toEqual({ side: 'below', left: panel.left, top: panel.bottom + TIP_GAP });
    // Nothing beside the panel to keep off: beside it, as before.
    expect(placeTip(weapon, CARD, WINDOW, { panel, avoid: [] })).toEqual(placeTip(weapon, CARD, WINDOW, { panel }));
    expect(placeTip(weapon, CARD, WINDOW, { panel, avoid: [box(900, 100, 100, 100)] })).toEqual(placeTip(weapon, CARD, WINDOW, { panel }));
  });

  it('where every place covers some of it, covers the least, and never its item, inside the window', () => {
    // The details reach above and below the panel: every place takes a part of them.
    const details = box(420, 300, 900, 560);
    for (const item of slots) {
      const place = placeTip(item, CARD, WINDOW, { panel, avoid: [details] });
      const shared = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      const beside = cardBox({ left: panel.right + TIP_GAP, top: item.top });

      expect(overlaps(cardBox(place), item), JSON.stringify(item)).toBe(false);
      expect(inside(place), JSON.stringify(item)).toBe(true);
      expect(shared(cardBox(place), details)).toBeLessThan(shared(beside, details));
    }
    // A window with room nowhere: as without the boxes.
    const tiny = { width: 320, height: 200 };
    expect(placeTip(box(140, 80), CARD, tiny, { panel: box(100, 60, 120, 100), avoid: [details] })).toEqual(placeTip(box(140, 80), CARD, tiny, { panel: box(100, 60, 120, 100) }));
  });
});

describe('tipWiring', () => {
  const over = (target, relatedTarget = null) => ({ target, relatedTarget });

  it('in the layout of a setup, keeps the card of a slot off the details of an opened slot beside it', () => {
    // The equipment in its column, and to its right the column of the details of a slot.
    const { element, doc } = fakePage();
    const content = element('content', { rect: box(0, 0, 1400, 900) });
    const layout = element('doll-layout', { parent: content, rect: box(260, 400, 1100, 320) });
    const gear = element('doll-col doll-gear', { parent: layout, rect: box(260, 400, 220, 300) });
    const doll = element('doll', { parent: gear, rect: box(260, 430, 220, 248) });
    const side = element('doll-col doll-side', { parent: layout, rect: box(508, 430, 850, 270) });
    const details = element('slot-card', { parent: side, rect: box(508, 430, 850, 270) });
    const anchor = element('doll-slot doll-at-weapon', { parent: doll, rect: box(294, 534), tip: 'tip-doll-weapon' });
    const button = element('doll-btn', { parent: anchor, rect: box(294, 534) });
    const card = element('tip', { parent: anchor, rect: { ...box(0, 0, 300, 160), width: 300, height: 160 }, id: 'tip-doll-weapon' });
    const time = clock();
    const wiring = tipWiring(doc, time);

    wiring.pointerover(over(button));
    time.pass(TIP_DELAY_MS);
    expect(card.open).toBe(true);
    expect(card.dataset.side).toBe('above');
    expect(card.style).toEqual({ left: '260px', top: `${430 - TIP_GAP - 160}px` });
    expect(overlaps(box(260, 430 - TIP_GAP - 160, 300, 160), details.rect)).toBe(false);

    // A smaller card fits to the left of the panel, but there it lies on the navigation, outside
    // the content area: below the panel, where it is clear of the details as well.
    content.id = 'content';
    content.rect = box(220, 54, 1180, 818);
    card.rect = { ...box(0, 0, 150, 80), width: 150, height: 80 };
    wiring.pointerout(over(button, content));
    time.pass(1000);
    wiring.pointerover(over(button));
    time.pass(TIP_DELAY_MS);
    expect(card.dataset.side).toBe('below');
    expect(card.style).toEqual({ left: '260px', top: `${430 + 248 + TIP_GAP}px` });
    expect(TIP_AREA).toBe('#content');
    // With nothing beside the panel the frame is no matter: the side of the panel, as ever.
    card.rect = { ...box(0, 0, 300, 160), width: 300, height: 160 };

    // The panels of the column of the item itself are not kept off, and outside a layout nothing is.
    expect(TIP_LAYOUT).toBe('.doll-layout');
    expect(TIP_AVOID).toBe(`${TIP_PANEL}, .slot-card`);
    side.parent = null;
    wiring.pointerout(over(button, content));
    time.pass(1000);
    wiring.pointerover(over(button));
    time.pass(TIP_DELAY_MS);
    expect(card.dataset.side).toBe('right');
    expect(card.style).toEqual({ left: `${doll.rect.right + TIP_GAP}px`, top: '534px' });
  });

  it('shows the card beside the panel of the item after the delay, as a popover', () => {
    const page = dollPage();
    const time = clock();
    const wiring = tipWiring(page.doc, time);

    wiring.pointerover(over(page.weapon.button));
    expect(page.weapon.card.open).toBe(false);
    time.pass(TIP_DELAY_MS);
    expect(page.weapon.card.open).toBe(true);
    expect(page.weapon.card.style).toEqual({ left: `${page.doll.rect.right + TIP_GAP}px`, top: '534px' });
    expect(page.weapon.card.dataset.side).toBe('right');
    expect(wiring.tips.shown()).toBe(page.weapon.anchor);
  });

  it('a pointer that moves onto a part of the same item does not leave it', () => {
    const page = dollPage();
    const time = clock();
    const wiring = tipWiring(page.doc, time);

    wiring.pointerover(over(page.weapon.button));
    time.pass(TIP_DELAY_MS);
    wiring.pointerout(over(page.weapon.anchor, page.weapon.button));
    expect(page.weapon.card.open).toBe(true);
    // Onto the next slot: its card at once, the first one gone.
    wiring.pointerout(over(page.weapon.button, page.body.button));
    wiring.pointerover(over(page.body.button, page.weapon.button));
    expect(page.weapon.card.open).toBe(false);
    expect(page.body.card.open).toBe(true);
    // Off the panel: nothing is left on screen.
    wiring.pointerout(over(page.body.button, page.outside));
    expect(page.body.card.open).toBe(false);
  });

  it('a view written anew over the item takes its card away, and the next item shows its own at once', () => {
    const page = dollPage();
    const time = clock();
    const wiring = tipWiring(page.doc, time);

    wiring.pointerover(over(page.weapon.button));
    time.pass(TIP_DELAY_MS);
    // A write elsewhere leaves it alone; one over what holds the item takes it away.
    wiring.writing(page.outside);
    expect(page.weapon.card.open).toBe(true);
    wiring.writing(page.content);
    expect(page.weapon.card.open).toBe(false);
    expect(wiring.tips.shown()).toBeNull();
    // The next hover is not a first hover: the card comes at once, through the warm path.
    wiring.pointerover(over(page.body.button));
    expect(page.body.card.open).toBe(true);
  });

  it('Escape, Tab away and Tab back shows the card of the item again', () => {
    const page = dollPage();
    const wiring = tipWiring(page.doc, clock());
    page.weapon.button.focusVisible = true;
    page.body.button.focusVisible = true;

    wiring.focusin(over(page.weapon.button));
    expect(page.weapon.card.open).toBe(true);
    wiring.keydown({ key: 'Escape' });
    expect(page.weapon.card.open).toBe(false);
    wiring.focusout(over(page.weapon.button, page.body.button));
    wiring.focusin(over(page.body.button, page.weapon.button));
    wiring.focusout(over(page.body.button, page.weapon.button));
    wiring.focusin(over(page.weapon.button, page.body.button));
    expect(page.weapon.card.open).toBe(true);
  });

  it('after a press the item stays quiet while its control is written anew, and a click gives no card', () => {
    const page = dollPage();
    const time = clock();
    const wiring = tipWiring(page.doc, time);

    wiring.pointerover(over(page.weapon.button));
    time.pass(TIP_DELAY_MS);
    wiring.pointerdown(over(page.weapon.button));
    expect(page.weapon.card.open).toBe(false);
    // The focus a click gave is no keyboard focus; the button taken out of the page sends the
    // focus nowhere, and the quiet stays.
    wiring.focusin(over(page.weapon.button));
    wiring.focusout(over(page.weapon.button, null));
    wiring.pointerover(over(page.weapon.button));
    time.pass(TIP_DELAY_MS);
    expect(page.weapon.card.open).toBe(false);
  });

  it('a scroll closes the card, and events outside an item change nothing', () => {
    const page = dollPage();
    const time = clock();
    const wiring = tipWiring(page.doc, time);

    wiring.pointerover(over(page.outside));
    wiring.pointerover(over(null));
    time.pass(TIP_DELAY_MS);
    expect(wiring.tips.shown()).toBeNull();
    wiring.pointerover(over(page.weapon.button));
    time.pass(TIP_DELAY_MS);
    wiring.scroll();
    expect(page.weapon.card.open).toBe(false);
  });
});

describe('renderer/index.js', () => {
  const code = readSource('src/renderer/index.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('finds an item with a card by data-tip, and a card stands beside the panel of its item', () => {
    expect(TIP_ANCHOR).toBe('[data-tip]');
    expect(TIP_PANEL.split(', ')).toEqual(['.doll', '.doll-others', '.inv-pack', '.inv-pack-row', '.inv-pouch-row', '.boss-facts']);
    expect(code).toContain('tipWiring(document)');
  });

  it('hands the wiring the pointer, the focus, a press, Escape and a scroll', () => {
    for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout', 'pointerdown', 'scroll']) {
      expect(code, event).toMatch(new RegExp(`document\\.addEventListener\\(\\s*'${event}', tips\\.${event}`));
    }
    expect(code).toContain('tips.keydown(event)');
  });

  it('closes a card before the writer replaces what holds its item', () => {
    expect(code).toMatch(/motion\.writing\(\);\s*tips\.writing\(element\);\s*\}\s*element\.innerHTML = markup;/);
  });
});
