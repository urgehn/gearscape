// The setup as the wiki draws it: the default presentation of the setup panel (setupDoll.js,
// invPanel.js, tipCard.js behind setupPanel()). The full list of slot rows, behind the switch
// "Details", is read by setupPanel.test.js.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLive } from '../../../src/renderer/components/liveGear.js';
import { quietReasonLine } from '../../../src/renderer/components/reasonLine.js';
import { DOLL_SLOTS } from '../../../src/renderer/components/setupDoll.js';
import { setupPanel } from '../../../src/renderer/components/setupPanel.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { formatGp } from '../../../src/shared/format.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import {
  DAY, HOSTILE, HOSTILE_ESCAPED, HOUR, NOW, SETUP_KINDS, count, setupView, setupViewFor, slayerSetupViewFor, wildernessCarryView, wildernessSetupViewFor,
} from '../views/samples.js';
import { contrast, parseColor, readSheet, readSource, resolve, sheetRules, tokens, valueIn } from '../styles.js';

const IMAGES = 'https://oldschool.runescape.wiki/images/';
const LABELS = { weapon: 'Weapon', shield: 'Shield', head: 'Head', cape: 'Cape', neck: 'Neck', ammo: 'Ammunition', body: 'Body', legs: 'Legs', hands: 'Hands', feet: 'Feet', ring: 'Ring' };

const draw = (view, state = {}) => toString(setupPanel(view, { now: NOW, ...state }));
const sentence = (given) => escapeHtml(reasonSentence(given, { now: NOW }));
const attributes = (markup, name) => [...markup.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1]);
// The address of a picture, as it stands in an attribute.
const imageUrl = (file) => escapeHtml(IMAGES + encodeURIComponent(file.replaceAll(' ', '_')));

// The element that starts at `from` (an opening tag of a div or a section), to its closing tag.
function elementAt(markup, from) {
  const tag = markup.slice(from + 1, markup.indexOf(' ', from + 1));
  const pattern = new RegExp(`<${tag}\\b|</${tag}>`, 'g');
  pattern.lastIndex = from;
  let depth = 0;
  for (let match = pattern.exec(markup); match !== null; match = pattern.exec(markup)) {
    depth += match[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return markup.slice(from, match.index + match[0].length);
  }
  throw new Error(`no end for the element at ${from}`);
}
const elementOf = (markup, opening) => {
  const at = markup.indexOf(opening);
  return at === -1 ? null : elementAt(markup, at);
};

// The equipment panel, one of its slots (with its card), and the card of an item by its id.
const panelOf = (markup) => elementOf(markup, '<div class="doll" role="group"');
const slotOf = (markup, slot) => {
  const at = panelOf(markup).search(new RegExp(`<div class="doll-slot doll-at-${slot}[ "]`));
  return at === -1 ? null : elementAt(panelOf(markup), at);
};
const cardOf = (markup, id) => elementOf(markup, `<div class="tip" id="${id}"`);
const sentencesIn = (markup) => [...markup.matchAll(/<span class="reason-text">([^<]*)<\/span>/g)].map((match) => match[1]);
const marksIn = (markup) => [...markup.matchAll(/<span class="doll-mark doll-mark-([a-z]+)"/g)].map((match) => match[1]);

describe('the equipment panel', () => {
  it('has the eleven worn slots in the game\'s arrangement', () => {
    expect(DOLL_SLOTS).toEqual({
      head: [2, 1],
      cape: [1, 2], neck: [2, 2], ammo: [3, 2],
      weapon: [1, 3], body: [2, 3], shield: [3, 3],
      legs: [2, 4],
      hands: [1, 5], feet: [2, 5], ring: [3, 5],
    });
    expect(Object.keys(DOLL_SLOTS).toSorted()).toEqual([...WORN_SLOTS].toSorted());
  });

  it('is drawn in that order, which is the order the keyboard reaches the slots in', () => {
    const markup = draw(setupView('bank'));
    const order = [...panelOf(markup).matchAll(/<div class="doll-slot doll-at-([a-z]+)/g)].map((match) => match[1]);

    expect(order).toEqual(['head', 'cape', 'neck', 'ammo', 'weapon', 'body', 'shield', 'legs', 'hands', 'feet', 'ring']);
    expect(Object.keys(DOLL_SLOTS)).toEqual(order);
  });

  it('the stylesheet puts every slot where the game does', () => {
    const place = Object.fromEntries(Object.keys(DOLL_SLOTS).map((slot) => {
      const rule = sheetRules('doll.css').find((entry) => entry.selectors.includes(`.doll-at-${slot}`));
      return [slot, { left: parseFloat(valueIn(rule, 'left')), top: parseFloat(valueIn(rule, 'top')) }];
    }));
    const size = 40;
    const panel = sheetRules('doll.css').find((entry) => entry.selectors.includes('.doll'));
    const [width, height] = ['width', 'height'].map((name) => parseFloat(valueIn(panel, name)));

    // A row of the game is one line; the rows go down in order.
    for (const [a, b] of [['cape', 'neck'], ['neck', 'ammo'], ['weapon', 'body'], ['body', 'shield'], ['hands', 'feet'], ['feet', 'ring']]) {
      expect(place[a].top, `${a} and ${b}`).toBe(place[b].top);
      expect(place[a].left, `${a} before ${b}`).toBeLessThan(place[b].left);
    }
    const rows = ['head', 'neck', 'body', 'legs', 'feet'].map((slot) => place[slot].top);
    expect(rows).toEqual(rows.toSorted((a, b) => a - b));
    // The head, the neck, the body, the legs and the feet stand in one column, in the middle.
    expect(new Set(['head', 'neck', 'body', 'legs', 'feet'].map((slot) => place[slot].left)).size).toBe(1);
    expect(place.head.left + size / 2).toBe(width / 2);
    // The hands under the weapon, the ring under the shield; the cape and the ammunition a little inwards.
    expect(place.hands.left).toBe(place.weapon.left);
    expect(place.ring.left).toBe(place.shield.left);
    expect(place.cape.left).toBeGreaterThan(place.weapon.left);
    expect(place.ammo.left).toBeLessThan(place.shield.left);
    // Symmetric about the middle, inside the panel, and no slot on another.
    expect(place.weapon.left + size + place.shield.left).toBe(width);
    expect(place.cape.left + size + place.ammo.left).toBe(width);
    const slots = Object.values(place);
    for (const one of slots) {
      expect(one.left).toBeGreaterThanOrEqual(0);
      expect(one.top).toBeGreaterThanOrEqual(0);
      expect(one.left + size).toBeLessThanOrEqual(width);
      expect(one.top + size).toBeLessThanOrEqual(height);
      for (const other of slots.filter((entry) => entry !== one)) {
        const apart = one.left + size <= other.left || other.left + size <= one.left || one.top + size <= other.top || other.top + size <= one.top;
        expect(apart).toBe(true);
      }
    }
    // The lines between the slots are drawn in the stylesheet, from the same places.
    expect(readSheet('doll.css')).toContain("width='220' height='248'");
    expect([width, height]).toEqual([220, 248]);
  });

  it('the lines between the slots run from the middle of one slot to the middle of another, as on the wiki', () => {
    const place = Object.fromEntries(Object.keys(DOLL_SLOTS).map((slot) => {
      const rule = sheetRules('doll.css').find((entry) => entry.selectors.includes(`.doll-at-${slot}`));
      return [slot, [parseFloat(valueIn(rule, 'left')) + 20, parseFloat(valueIn(rule, 'top')) + 20]];
    }));
    const path = readSheet('doll.css').match(/%3Cpath d='([^']*)'/)[1];
    // M x y, then V y or H x: a line from the point to the next.
    const lines = [];
    let at = null;
    for (const [, command, a, b] of path.matchAll(/([MVH])(\d+)(?: (\d+))?/g)) {
      if (command === 'M') at = [Number(a), Number(b)];
      else {
        const to = command === 'V' ? [at[0], Number(a)] : [Number(a), at[1]];
        lines.push([at, to]);
        at = to;
      }
    }
    const slotAt = ([x, y]) => Object.keys(place).find((slot) => place[slot][0] === x && place[slot][1] === y) ?? `${x},${y}`;
    const named = lines.map(([from, to]) => `${slotAt(from)}-${slotAt(to)}`);

    // Down the middle from the head to the feet; through the cape, the neck and the ammunition;
    // through the weapon, the body and the shield; from the weapon and the shield down to the
    // hands and the ring.
    expect(named).toEqual(['head-feet', 'cape-ammo', 'weapon-shield', 'weapon-hands', 'shield-ring']);
    // Each line passes the middles of the slots between its ends.
    const through = ([from, to]) => Object.keys(place).filter((slot) => {
      const [x, y] = place[slot];
      return (from[0] === to[0] && x === from[0] && y > Math.min(from[1], to[1]) && y < Math.max(from[1], to[1]))
        || (from[1] === to[1] && y === from[1] && x > Math.min(from[0], to[0]) && x < Math.max(from[0], to[0]));
    });
    expect(lines.map(through)).toEqual([['neck', 'body', 'legs'], ['neck'], ['body'], [], []]);
  });
});

describe('the ground of the pictures', () => {
  const TOKENS = tokens();
  const colour = (value) => parseColor(resolve(value, TOKENS));
  // The last rule outside a media query that gives `selector` a value for `property`.
  const valueOf = (selector, property) => valueIn(sheetRules('doll.css').findLast((rule) => rule.selectors.includes(selector) && rule.media === null && valueIn(rule, property) !== undefined), property);
  const ground = colour('var(--surface-item)');

  it("is the warm grey-brown of the game's slots, under every slot, cell and rune, inside the app's dark edge", () => {
    expect(TOKENS.get('--surface-item')).toBe('#3e3529');
    expect(valueOf('.doll-slot > .doll-btn', 'background')).toBe('var(--sheen), var(--surface-item)');
    expect(valueOf('.doll-slot-empty > .doll-btn', 'background')).toBe('var(--surface-item)');
    expect(valueOf('.inv-pack', 'background')).toBe('var(--surface-item)');
    expect(valueOf('.inv-rune-slot > .inv-hit', 'background')).toBe('var(--sheen), var(--surface-item)');
    // The panel of the equipment stays dark: the lines between the slots are drawn on it.
    expect(valueOf('.doll', 'background')).toContain('var(--surface-sunken)');
  });

  it('keeps text that stands on it readable, and the marks of a cell at 3 to 1', () => {
    // The initials of a missing picture, the amount of a stack, "noted".
    for (const name of ['--text-secondary', '--gold-light']) expect(contrast(colour(`var(${name})`), ground), name).toBeGreaterThanOrEqual(4.5);
    expect(valueOf('.doll-btn .item-initials', 'color')).toBe('var(--text-secondary)');
    // The marks of a cell: found, partly found, a substitute, not found, not matched.
    for (const name of ['--state-ready', '--state-caution', '--blue-light', '--state-locked', '--text-muted']) {
      expect(contrast(colour(`var(${name})`), ground), name).toBeGreaterThanOrEqual(3);
    }
    // The marks of a slot stand on a dark disc of their own.
    expect(valueOf('.doll-mark', 'background')).toBe('var(--surface-frame)');
    for (const name of ['--state-ready', '--state-caution', '--state-locked', '--blue-light', '--gold-light']) {
      expect(contrast(colour(`var(${name})`), colour('var(--surface-frame)')), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('fades what was not found a little only, so a dark item keeps its outline', () => {
    const fade = sheetRules('doll.css').find((rule) => rule.selectors.includes('.doll-slot:has(.doll-mark-missing) .item-icon'));

    expect(Number(valueIn(fade, 'opacity'))).toBeGreaterThanOrEqual(0.75);
  });
});

describe('From my bank', () => {
  it('shows the pick of every slot by its picture, and the slot is a button that opens its details', () => {
    const view = setupView('bank');
    const markup = draw(view);

    for (const slot of WORN_SLOTS) {
      const { pick } = view.result.slots[slot];
      const frame = slotOf(markup, slot);

      expect(frame, slot).toContain(`<img class="item-icon" src="${imageUrl(pick.image)}" alt="${escapeHtml(pick.name)}" width="36" height="32" loading="lazy">`);
      // The head is the first slot: the stop of the Tab key; the arrow keys reach the others.
      expect(frame, slot).toContain(
        `<button type="button" class="doll-btn" id="doll-${slot}" data-action="setup-toggle" data-slot="${slot}" tabindex="${slot === 'head' ? 0 : -1}" aria-expanded="false" aria-label="${LABELS[slot]}: ${escapeHtml(pick.name)}" aria-describedby="tip-doll-${slot}">`,
      );
      expect(frame, slot).toContain(`data-tip="tip-doll-${slot}"`);
      expect(cardOf(frame, `tip-doll-${slot}`), slot).toMatch(/^<div class="tip" id="tip-doll-[a-z]+" role="tooltip" popover="manual">/);
    }
    // No row of the full list: the details of a slot are opened from the panel.
    expect(markup).not.toContain('<div class="setup-slots">');
    expect(markup).not.toContain('id="setup-slot-');
  });

  // The bank's setup with a warning on its ammunition, written in here.
  const withWarning = () => {
    const view = setupView('bank');
    view.result.slots.ammo.warnings = [reason('AMMO_TIER_UNVERIFIED', { ammo: 'Ruby bolts (e)', weapon: 'Rune crossbow' })];
    return view;
  };

  it('the card of a slot says the name, the one reason and every warning, word for word', () => {
    const view = withWarning();
    const markup = draw(view);

    for (const slot of WORN_SLOTS) {
      const { pick, reason: primary, warnings } = view.result.slots[slot];
      const card = cardOf(markup, `tip-doll-${slot}`);

      expect(card, slot).toContain(`<span class="tip-label">${LABELS[slot]}</span>`);
      expect(card, slot).toContain(`<span class="tip-name">${escapeHtml(pick.name)}</span>`);
      expect(sentencesIn(card), slot).toEqual([sentence(primary), ...warnings.map(sentence)]);
    }
    // The ammunition carries its warning; its details do not come with it.
    expect(sentencesIn(cardOf(markup, 'tip-doll-ammo'))[1]).toBe('GearScape has not checked that Rune crossbow can fire Ruby bolts (e).');
    expect(cardOf(markup, 'tip-doll-ammo')).not.toContain('Wiki note:');
  });

  it('marks a pick that is an estimate, one that is required and one with a warning, in words on its card', () => {
    const markup = draw(withWarning());
    const marks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, marksIn(slotOf(markup, slot))]));

    // Vorkath for the mid bank: the helm and the boots are estimates (the ring is the plain form of
    // the listed Archers ring (i), and stands at its row); the shield is needed against dragonfire;
    // the bolts carry a warning.
    expect(marks).toEqual({
      weapon: [], shield: ['required'], head: ['estimate'], cape: [], neck: [], ammo: ['warning'],
      body: [], legs: [], hands: [], feet: ['estimate'], ring: [],
    });
    expect(cardOf(markup, 'tip-doll-shield')).toContain('<span class="tip-state tip-state-required">required</span>');
    expect(cardOf(markup, 'tip-doll-head')).toContain('<span class="tip-state tip-state-other">estimate</span>');
    expect(cardOf(markup, 'tip-doll-ammo')).toContain('<span class="tip-state tip-state-warning">warning</span>');
    // Everything shown was found in the synced bank: nothing says so on every slot.
    expect(panelOf(markup)).not.toMatch(/doll-mark-(?:found|missing)/);
  });

  it('an empty slot shows the faint silhouette of the game\'s slot, never an item', () => {
    // Tumeken's shadow is two-handed, so the bank `late` wears no shield at Zulrah.
    const view = setupViewFor('zulrah', { bank: 'late' });
    const shield = slotOf(draw(view), 'shield');

    expect(view.result.slots.shield.pick).toBeNull();
    expect(shield).toContain('<div class="doll-slot doll-at-shield doll-slot-empty"');
    expect(shield).toContain(`<img class="doll-silhouette" src="${IMAGES}Shield_slot.png" alt="" width="36" height="36" loading="lazy">`);
    expect(shield).not.toContain('class="item-icon');
    expect(shield).toContain('aria-label="Shield: Empty"');
    expect(sentencesIn(cardOf(shield, 'tip-doll-shield'))).toEqual(['Empty: Tumeken&#39;s shadow is two-handed.']);
  });

  it('the special-attack weapons that were found are carried, below the panel, and open nothing', () => {
    const markup = draw(setupView('bank'));
    const carried = elementOf(markup, '<div class="doll-others">');

    expect(carried).toContain(`src="${IMAGES}Toxic_blowpipe.png"`);
    expect(carried).toContain('<span class="doll-caption">Carry</span>');
    expect(carried).toContain('<span class="doll-btn" tabindex="-1" role="img" aria-label="Special attack: Toxic blowpipe" aria-describedby="tip-doll-carry0">');
    expect(carried).not.toContain('data-action');
    expect(marksIn(carried)).toEqual(['found']);
  });

  it('an opened slot shows its details beside the panel: the row of the full list, opened', () => {
    const view = setupView('bank');
    const closed = draw(view);
    const open = draw(view, { expanded: { weapon: true } });
    const card = elementOf(open, '<section class="slot-card"');

    expect(closed).not.toContain('slot-card');
    expect(slotOf(open, 'weapon')).toContain('<div class="doll-slot doll-at-weapon doll-slot-open"');
    expect(slotOf(open, 'weapon')).toContain('data-action="setup-toggle" data-slot="weapon" tabindex="0" aria-expanded="true"');
    // Everything the row showed: the reason, the passed-over items with their pictures, the
    // button that marks the copy as not usable, and the one that closes it again.
    expect(card).toContain('aria-label="Weapon"');
    expect(card).toContain(sentence(view.result.slots.weapon.reason));
    expect(card).toContain('<div class="setup-item-reason"><img class="item-icon" src="https://oldschool.runescape.wiki/images/Dragon_hunter_crossbow.png"');
    expect(card).toContain('Dragon hunter crossbow: not found in your synced bank.');
    expect(card).toContain('data-action="setup-unusable" data-item="9185"');
    expect(card).toContain('data-action="setup-toggle" data-slot="weapon" aria-expanded="true">Hide</button>');
    // In the order of the panel, and only those that are open.
    const both = draw(view, { expanded: { ring: true, head: true, weapon: false } });
    expect([...both.matchAll(/<section class="slot-card" data-reveal aria-label="([^"]*)">/g)].map((match) => match[1])).toEqual(['Head', 'Ring']);
  });

  it('the details of an opened slot are brought into sight, and its slot is the stop of the Tab key', () => {
    const open = draw(setupView('bank'), { expanded: { ring: true } });

    // renderer/index.js scrolls an element marked data-reveal that holds the control just used.
    expect(open).toContain('<section class="slot-card" data-reveal aria-label="Ring">');
    expect(readSource('src/renderer/index.js')).toContain('page.content.querySelector(`[data-reveal]:has([${ACTED_ATTRIBUTE}][aria-expanded="true"])`)?.scrollIntoView({ block: \'nearest\' });');
    const stops = [...panelOf(open).matchAll(/id="doll-([a-z]+)"[^>]*tabindex="(-?\d)"/g)].filter((match) => match[2] === '0').map((match) => match[1]);
    expect(stops).toEqual(['ring']);
  });

  it('with no slot open the side says how the panel is used, and behind "Key" what the marks mean', () => {
    // The key is folded: the card of an item says in words what its marks say.
    const closed = draw(setupView('bank'));
    expect(elementOf(closed, '<div class="doll-col doll-side">')).toBe('<div class="doll-col doll-side"><p class="doll-hint">Hover: why it was chosen · Select: everything behind the choice</p></div>');
    expect(closed).toContain('<button type="button" class="fold-toggle setup-key" id="fold-key" data-action="fold" data-fold="key" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Key</button>');
    expect(closed).not.toContain('doll-legend');

    const markup = draw(withWarning(), { folds: { key: true } });
    const legend = elementOf(markup, '<div class="doll-legend">');
    expect(elementOf(markup, '<div class="doll-col doll-side">')).toContain('<p class="doll-hint">Hover: why it was chosen · Select: everything behind the choice</p><div class="doll-legend">');
    expect(markup).toContain('data-fold="key" aria-expanded="true">');
    // Where a sentence comes from: each source by its own shape.
    expect(legend).toContain(
      '<ul class="doll-legend-sources" aria-label="Sources"><li><span class="reason-src reason-src-wiki" aria-hidden="true"></span>Wiki</li><li><span class="reason-src reason-src-account" aria-hidden="true"></span>Your account</li><li><span class="reason-src reason-src-rule" aria-hidden="true"></span>Rule</li><li><span class="reason-src reason-src-estimate" aria-hidden="true"></span>Estimate</li></ul>',
    );
    // The marks the panel and the inventory show, and no other: Recommended has no estimate.
    const labelsOf = (drawn) => [...elementOf(drawn, '<div class="doll-legend">').matchAll(/<\/span>([^<]+)<\/li>/g)].map((match) => match[1]);
    expect(labelsOf(markup)).toEqual(expect.arrayContaining(['estimate', 'required', 'warning']));
    expect(labelsOf(draw(setupView('recommended'), { folds: { key: true } }))).toEqual(expect.arrayContaining(['found', 'not found']));
    expect(labelsOf(draw(setupView('recommended'), { folds: { key: true } }))).not.toContain('estimate');
    expect(legend).toContain('<span class="doll-key doll-mark-estimate" aria-hidden="true">~</span>estimate');
  });
});

describe('Recommended', () => {
  // The first item of the first row of a list of the wiki.
  const firstOf = (list) => list.rows[0].parts[0].tiers[0].alts[0];

  it("shows the wiki's first choice of every slot, marked found, a lower choice found, or not found", () => {
    const view = setupView('recommended');
    const markup = draw(view);

    for (const slot of WORN_SLOTS) {
      const list = view.result.slots[slot];
      const first = firstOf(list);
      const frame = slotOf(markup, slot);

      expect(frame, slot).toContain(`src="${imageUrl(first.ref.image)}"`);
      expect(frame, slot).toContain(`aria-label="${LABELS[slot]}: ${escapeHtml(first.ref.wikiName)}"`);
      expect(marksIn(frame), slot).toEqual([first.owned ? 'found' : list.firstOwned !== null ? 'lower' : 'missing']);
    }
    // The Salve amulet(ei) of the mid bank is the first choice of the neck list.
    expect(marksIn(slotOf(markup, 'neck'))).toEqual(['found']);
  });

  it('marks a slot whose first choice was not found but a lower one was with the rank of that row', () => {
    const view = setupView('recommended');
    const slot = WORN_SLOTS.find((name) => !firstOf(view.result.slots[name]).owned && view.result.slots[name].firstOwned !== null);
    const list = view.result.slots[slot];
    const frame = slotOf(draw(view), slot);

    expect(slot).toBeDefined();
    expect(frame).toContain(`<span class="doll-mark doll-mark-lower" aria-hidden="true">${list.firstOwned.row}</span>`);
    expect(cardOf(frame, `tip-doll-${slot}`)).toContain('<span class="tip-state tip-state-partial">lower choice found</span>');
    // Its row is the one the card marks; nothing in the slot says it was not found.
    expect(cardOf(frame, `tip-doll-${slot}`)).toContain(`<li class="tip-rank tip-rank-found"><span class="tip-rank-n">${list.firstOwned.row}</span>`);
    expect(marksIn(frame)).not.toContain('missing');
    const legend = elementOf(draw(view, { folds: { key: true } }), '<div class="doll-legend">');
    expect(legend).toContain('<span class="doll-key doll-mark-lower" aria-hidden="true">#</span>lower choice found (its rank)');
  });

  it('the card of a slot is the ranked list of the wiki, short: each row with its items, ticks and prices', () => {
    const view = setupView('recommended');
    const card = cardOf(draw(view), 'tip-doll-head');
    const head = view.result.slots.head;

    expect([...card.matchAll(/<span class="tip-rank-n">(\d+)<\/span>/g)].map((match) => Number(match[1]))).toEqual(head.rows.map((row) => row.row));
    expect(card).toContain('<span class="tip-alt-name">Masori mask (f)</span><span class="tip-price">about 17.7M</span>');
    expect(card).toContain('<span class="tip-alt-name">Void ranger helm</span><span class="tip-price">untradeable</span>');
    // A tick on each item of the list that was found, and the first row of which something was.
    const owned = head.rows.flatMap((row) => row.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts))).filter((alt) => alt.owned);
    expect(count(card, '<span class="tip-tick" role="img" aria-label="found">')).toBe(owned.length);
    expect(count(card, 'tip-rank-found')).toBe(head.firstOwned === null ? 0 : 1);
    // The wiki's notes in full are left to the details.
    expect(card).not.toContain('rec-note');
  });

  // An alternative of a wiki row, as the main process sends it.
  const alt = (wikiName, extra = {}) => ({ ref: { wikiName, kind: 'item', id: 1, image: `${wikiName}.png` }, owned: false, ownedId: null, ownedName: null, price: null, tradeable: null, notes: [], conditions: [], ...extra });

  it('writes the items of a row one under the other, each after the sign the wiki puts before it', () => {
    const view = setupView('recommended');
    view.result.slots.cape.rows = [{ row: 1, text: null, lead: null, parts: [{ tiers: [{ alts: [alt('A'), alt('B')] }, { alts: [alt('C')] }] }] }];
    const card = cardOf(draw(view), 'tip-doll-cape');

    expect([...card.matchAll(/<span class="tip-sep">([^<]*)<\/span>.*?<span class="tip-alt-name">([^<]*)<\/span>/g)].map((match) => `${match[1]}${match[2]}`)).toEqual(['A', '/B', '&gt;C']);
    view.result.slots.cape.rows = [{ row: 1, text: null, lead: null, parts: [{ tiers: [{ alts: [alt('A')] }] }, { tiers: [{ alts: [alt('D')] }] }] }];
    expect(cardOf(draw(view), 'tip-doll-cape')).toMatch(/<span class="tip-sep">\+<\/span>.*?<span class="tip-alt-name">D<\/span>/);
  });

  it('shows three items of a row and counts the rest, so the card stays inside the window', () => {
    const view = setupView('recommended');
    view.result.slots.cape.rows = [{ row: 1, text: null, lead: null, parts: [{ tiers: [{ alts: ['A', 'B', 'C', 'D', 'E'].map((name) => alt(name)) }] }] }];
    const card = cardOf(draw(view), 'tip-doll-cape');

    expect(count(card, '<span class="tip-alt-name">')).toBe(3);
    expect(card).toContain('<span class="tip-alt-more">+2 more</span>');
  });

  it("says on an item what was found for it, the answer to each of its conditions, and that the wiki writes a note on it", () => {
    const view = setupView('recommended');
    const conditions = [{ text: 'On task', status: 'unmet' }, { text: 'In the Wilderness', status: 'unknown' }];
    view.result.slots.cape.rows = [{ row: 1, text: null, lead: null, parts: [{ tiers: [{ alts: [alt('Ava\'s assembler', { owned: true, ownedName: 'Ava\'s assembler (l)', conditions, notes: ['Only with ammo.'] })] }] }] }];
    const card = cardOf(draw(view), 'tip-doll-cape');

    expect(card).toContain('<span class="tip-tick" role="img" aria-label="found">✓</span><span class="tip-as">as Ava&#39;s assembler (l)</span>');
    expect(card).toContain('<span class="tip-cond">On task: no</span><span class="tip-cond">In the Wilderness: not known</span>');
    expect(card).toContain('<span class="tip-note">note</span>');
    expect(card).not.toContain('Only with ammo.');
  });

  it('lists six rows on the card and counts how many more the details have', () => {
    const view = setupView('recommended');
    const { rows } = view.result.slots.feet;
    view.result.slots.feet.rows = [...rows, ...rows.map((row) => ({ ...row, row: row.row + 5 }))];
    const card = cardOf(draw(view), 'tip-doll-feet');

    expect(count(card, '<li class="tip-rank')).toBe(6);
    expect(card).toContain('<div class="tip-more">+4 rows</div>');
  });

  it('the lists without a place in the panel are slots of their own, which open their details', () => {
    const markup = draw(setupView('recommended'));
    const others = elementOf(markup, '<div class="doll-others">');

    expect(others).toContain('<span class="doll-caption">Special</span>');
    expect(others).toContain('data-action="setup-toggle" data-slot="special"');
    expect(others).toContain(`src="${IMAGES}Zaryte_crossbow.png"`);
  });

  it("an opened slot shows the wiki's whole list of it, with the button that closes it", () => {
    const card = elementOf(draw(setupView('recommended'), { expanded: { weapon: true } }), '<section class="slot-card"');

    expect(card).toContain('<section class="rec-list"><h4 class="setup-sub">Weapon</h4>');
    expect(card).toContain('<span class="rec-note">Only with crystal armour.</span>');
    expect(card).toContain('<button type="button" class="btn btn-sm" data-action="setup-toggle" data-slot="weapon" aria-expanded="true">Hide</button>');
  });

  it("says how the slots are used only beside the doll's own slots: a wiki example cannot be opened", () => {
    // A wiki example asked for as the setup: its panel stands in the place of the equipment, its
    // items name themselves on their cards and are no buttons.
    const view = setupViewFor('vorkath', { variant: 'Ranged (blowpipe)', mode: 'recommended' });
    expect(view.result.slots).toEqual({});
    expect(view.result.loadouts.length).toBeGreaterThan(0);
    const markup = draw(view, { folds: { key: true } });
    expect(markup).toContain('<div class="setup-sub">Wiki example: ');
    expect(markup).not.toContain('data-action="setup-toggle"');
    const legend = elementOf(markup, '<div class="doll-legend">');
    expect(markup).not.toContain('doll-hint');
    // The sources are still named: the lines above the panel carry their marks.
    expect(legend).toContain('<ul class="doll-legend-sources" aria-label="Sources">');
  });

  it('draws no layout and no legend where it has neither an equipment panel nor an inventory', () => {
    // "From my bank" with a bank that is not known: nothing is found, so nothing of the wiki is
    // drawn, also not the inventories of other tables that Zulrah's page has (amendment 10.6).
    const view = setupViewFor('zulrah', { bank: null });
    expect([view.result.slots, view.result.loadouts, view.result.inventories]).toEqual([{}, [], []]);
    expect(view.extras).toHaveLength(5);
    const markup = draw(view, { folds: { key: true, examples: true, notFound: true } });

    expect(markup).not.toContain('doll-below');
    expect(markup).not.toContain('inv-pack');
    expect(markup).not.toContain('data-fold="examples"');
    expect(markup).not.toContain('doll-layout');
    // Nor a line about what Recommended shows: the blocker's button leads there.
    expect(markup).not.toContain('Recommended (wiki)”');
    // Without a panel there is no key to open.
    expect(markup).not.toContain('data-fold="key"');
    expect(markup).not.toContain('doll-legend');
    expect(markup).not.toContain('doll-hint');
    // What stops the setup says why, with the way to the view that needs no bank.
    expect(elementOf(markup, '<div class="setup-blockers">')).toContain('data-action="setup-mode" data-mode="recommended"');
  });

  it('marks nothing as not found while the bank is not known', () => {
    const markup = draw(setupView('bankUnknownRecommended'));

    expect(marksIn(markup)).not.toContain('missing');
    expect(markup).not.toMatch(/not found|tip-tick|about \d/);
  });
});

describe('a Wilderness setup', () => {
  const quiet = (given) => toString(quietReasonLine(given, NOW));
  const KEPT_MARK = '<span class="doll-mark doll-mark-kept" aria-hidden="true">◆</span>';
  const RISK_DETAILS = ['RISK_KEPT', 'RISK_KEPT_FREE', 'RISK_LOSS', 'RISK_LOSS_PRICE', 'RISK_LOSS_UNKNOWN'];

  it('setupDoll: a kept pick carries the mark kept, and the key names it', () => {
    const view = wildernessSetupViewFor('vetion');
    const markup = draw(view);
    const kept = WORN_SLOTS.filter((slot) => view.result.slots[slot].pick?.risk?.kept === true);

    // Vet'ion for the mid bank: the whip, the defender and the gloves are the three the game keeps.
    expect(kept.toSorted()).toEqual(['hands', 'shield', 'weapon']);
    for (const slot of WORN_SLOTS) {
      expect(marksIn(slotOf(markup, slot)).includes('kept'), slot).toBe(kept.includes(slot));
      // The card names it in words.
      expect(cardOf(markup, `tip-doll-${slot}`).includes('<span class="tip-state tip-state-kept">kept on death</span>'), slot).toBe(kept.includes(slot));
    }
    expect(slotOf(markup, 'weapon')).toContain(KEPT_MARK);
    // The key, open, names it after the mark of a required item; it names it only where it is drawn.
    const legend = elementOf(draw(view, { folds: { key: true } }), '<div class="doll-legend">');
    expect(legend).toContain('<li><span class="doll-key doll-mark-kept" aria-hidden="true">◆</span>kept on death</li>');
    expect(elementOf(draw(setupView('bank'), { folds: { key: true } }), '<div class="doll-legend">')).not.toContain('kept on death');
    // With the switch off the game still keeps three, by their worth at GearScape's prices.
    const off = wildernessSetupViewFor('vetion', { on: false });
    expect(WORN_SLOTS.filter((slot) => marksIn(slotOf(draw(off), slot)).includes('kept')).toSorted()).toEqual(['feet', 'ring', 'weapon']);
    // A carried weapon the game keeps is marked too.
    expect(marksIn(elementOf(draw(wildernessCarryView()), '<div class="doll-others">'))).toEqual(['found', 'kept']);
    // The stylesheet puts the mark in the corner no other mark takes: the lower left (a carried
    // weapon is also marked found, at the lower right).
    const rule = sheetRules('doll.css').find((entry) => entry.selectors.includes('.doll-mark.doll-mark-kept'));
    expect([valueIn(rule, 'left'), valueIn(rule, 'bottom')]).toEqual(['-4px', '-4px']);
    const corners = sheetRules('doll.css').filter((entry) => entry.selectors.some((selector) => /^\.doll-mark\.doll-mark-(?!kept)/.test(selector)));
    expect(corners.length).toBeGreaterThan(0);
    for (const other of corners) expect([valueIn(other, 'left'), valueIn(other, 'bottom')]).not.toEqual(['-4px', '-4px']);
  });

  it('setupDoll: the card of a slot says what it risks after its reason and warnings', () => {
    const view = wildernessSetupViewFor('vetion');
    const markup = draw(view);

    for (const slot of WORN_SLOTS) {
      const { reason: primary, warnings, details } = view.result.slots[slot];
      const risk = details.filter((entry) => RISK_DETAILS.includes(entry.code));
      expect(risk.length, slot).toBeGreaterThan(0);
      expect(sentencesIn(cardOf(markup, `tip-doll-${slot}`)), slot).toEqual([primary, ...warnings, ...risk].map(sentence));
    }
    // The weapon: kept for its strength bonus, and what it would cost.
    expect(view.result.slots.weapon.details.filter((entry) => RISK_DETAILS.includes(entry.code)).map((entry) => entry.code)).toEqual(['RISK_KEPT', 'RISK_LOSS_PRICE']);
    // A carried weapon says what it risks on its card.
    const carry = wildernessCarryView();
    expect(sentencesIn(cardOf(draw(carry), 'tip-doll-carry0'))).toEqual(carry.result.special[0].reasons.map(sentence));
  });

  it('setupDoll: the card of a Recommended slot shows each alternative\'s loss', () => {
    const view = wildernessSetupViewFor('vetion', { mode: 'recommended' });
    const markup = draw(view);

    for (const slot of WORN_SLOTS) {
      const card = cardOf(markup, `tip-doll-${slot}`);
      // The items the card shows, the first three of each of its first six rows, each with its loss.
      const shown = view.result.slots[slot].rows.slice(0, 6).flatMap((row) => row.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)).slice(0, 3));
      expect(shown.length, slot).toBeGreaterThan(0);
      expect(count(card, '<span class="rec-risk">'), slot).toBe(shown.filter((alt) => alt.risk?.reason).length);
      for (const alt of shown.filter((entry) => entry.risk?.reason)) expect(card, `${slot} ${alt.ref.wikiName}`).toContain(`<span class="rec-risk">${quiet(alt.risk.reason)}</span>`);
    }
    // After the price of an item that was not found, quiet.
    const helm = view.result.slots.head.rows.flatMap((row) => row.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts))).find((alt) => alt.ref.wikiName === 'Berserker helm');
    expect(cardOf(markup, 'tip-doll-head')).toContain(`<span class="tip-alt-name">Berserker helm</span><span class="tip-price">about ${formatGp(helm.price)}</span><span class="rec-risk">${quiet(helm.risk.reason)}</span>`);
    // Outside the Wilderness a card has none.
    expect(draw(setupView('recommended'))).not.toContain('rec-risk');
  });
});

describe('the switch "Panel | List"', () => {
  const SWITCH = (panel) =>
    `<div class="setup-display" role="group" aria-label="Show the setup as"><button type="button" class="setup-seg" id="setup-show-panel" data-action="setup-details" data-show="panel" aria-pressed="${panel}">Panel</button><button type="button" class="setup-seg" id="setup-show-list" data-action="setup-details" data-show="list" aria-pressed="${!panel}">List</button></div>`;

  it('is on the panel by default: the setup is drawn as the wiki draws it', () => {
    const markup = draw(setupView('bank'));

    // "Details" stays the word of the button of a slot row, and of a boss without a setup.
    expect(markup).toContain(SWITCH(true));
    expect(markup).toMatch(/^<div class="setup-panel setup-panel-doll">/);
    expect(markup).toContain('<div class="doll" role="group" aria-label="Equipment">');
  });

  it('the stylesheet puts the switch and the key at the end of the line of controls', () => {
    const rule = sheetRules('setup.css').find((entry) => entry.selectors.includes('.setup-controls-end'));

    expect(valueIn(rule, 'margin-left')).toBe('auto');
    expect(valueIn(sheetRules('setup.css').find((entry) => entry.selectors.includes('.setup-controls')), 'flex-wrap')).toBe('wrap');
    expect(sheetRules('doll.css').some((entry) => entry.selectors.includes('.setup-panel'))).toBe(false);
  });

  it('on the list, it shows the full list of slot rows, no panel and no key', () => {
    for (const kind of ['bank', 'recommended']) {
      const markup = draw(setupView(kind), { details: true });

      expect(markup, kind).toContain(SWITCH(false));
      expect(markup, kind).toMatch(/^<div class="setup-panel">/);
      expect(markup, kind).not.toContain('class="doll"');
      expect(markup, kind).not.toContain('data-fold="key"');
      expect(markup, kind).toContain(kind === 'bank' ? '<div class="setup-slots">' : '<div class="setup-rec">');
    }
    // Only `true` switches it on.
    for (const details of ['true', 1, {}, null]) expect(draw(setupView('bank'), { details })).toContain('class="doll"');
  });

  it('stands at the end of the line of the mode switch, above the row that picks the setup', () => {
    const markup = draw(setupView('bank'));
    const controls = elementOf(markup, '<div class="setup-controls">');

    expect(controls).toContain('data-action="setup-mode" data-mode="recommended"');
    expect(controls.indexOf('data-action="setup-details"')).toBeGreaterThan(controls.indexOf('data-action="setup-mode" data-mode="recommended"'));
    expect(markup.indexOf('data-action="setup-details"')).toBeLessThan(markup.indexOf('class="setup-picker"'));
    // Without a result there is nothing to switch.
    expect(draw(setupView('noData'))).not.toContain('setup-details');
  });
});

describe('why this setup is the one shown', () => {
  // A note stays above the panel unless it only says why the setup is shown and where its data
  // comes from (FOLDED_NOTES of setupPanel.js).
  const above = (note) => !['VARIANT_GENERIC', 'WEAR_NOT_CHECKED', 'BANK_AGE', 'PAGE_STALE'].includes(note.code);

  it('is one fold at the foot of the panel, closed: the gear comes first', () => {
    const view = setupView('bank');
    const markup = draw(view);
    const why = elementOf(markup, '<div class="fold setup-why">');

    expect(why).toBe('<div class="fold setup-why"><button type="button" class="fold-toggle" id="fold-why" data-action="fold" data-fold="why" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>Why this setup</button></div>');
    expect(markup.indexOf('<div class="fold setup-why">')).toBeGreaterThan(markup.indexOf('<div class="doll-layout">'));
    expect(markup.trimEnd().endsWith(`${why}\n  </div>`)).toBe(true);
    // Nothing of it stands above the panel, and the source line is in it.
    expect(sentencesIn(markup.slice(0, markup.indexOf('<div class="doll-layout">')))).not.toContain(sentence(view.result.variantReason));
    expect(markup).not.toContain('From the wiki page');
  });

  it('opened, says the same sentences, with their source as a quiet mark, and the list says them with the tag', () => {
    const view = setupView('bank');
    const open = { folds: { why: true } };
    const doll = elementOf(draw(view, open), '<div class="fold setup-why">');
    const list = elementOf(draw(view, { ...open, details: true }), '<div class="fold setup-why">');

    expect(sentencesIn(doll)).toEqual(sentencesIn(list));
    expect(sentencesIn(doll)).toEqual([view.result.variantReason, ...view.result.notes.filter((note) => !above(note))].map(sentence));
    expect(doll).not.toContain('reason-tag');
    expect(count(doll, 'class="reason-src ')).toBe(sentencesIn(doll).length);
    expect(list).toContain('reason-tag');
    expect(doll).toContain('data-fold="why" aria-expanded="true">');
    expect(doll).toContain('From the wiki page ');
  });

  it('leaves a warning above the panel, where it is seen before the gear', () => {
    const view = setupView('bank');
    view.result.notes = [reason('LABEL_MISMATCH', { label: 'Melee' }), ...view.result.notes];
    const markup = draw(view);
    const notes = elementOf(markup, '<div class="setup-notes">');

    expect(sentencesIn(notes)).toEqual([sentence(view.result.notes[0])]);
    expect(markup.indexOf('<div class="setup-notes">')).toBeLessThan(markup.indexOf('<div class="doll-layout">'));
  });

  it('a blocker too stays above', () => {
    const blockers = elementOf(draw(setupView('bankUnknown')), '<div class="setup-blockers">');

    expect(blockers).toContain('<div class="reason reason-quiet reason-block"><span class="reason-text">Your bank is not known. Open your bank once in RuneLite.</span>');
  });
});

// Recommended (wiki) shows everything the wiki wrote; "From my bank" leaves the examples out
// (below).
describe('the wiki\'s examples and inventories, in Recommended', () => {
  it('are folded under "Wiki examples (N)": the setup on screen is the player\'s, they are reference', () => {
    const view = setupView('recommended');
    const markup = draw(view);
    const reference = elementOf(markup, '<div class="fold doll-reference">');

    expect(reference).toMatch(/^<div class="fold doll-reference"><button type="button" class="fold-toggle" id="fold-examples" data-action="fold" data-fold="examples" aria-expanded="false"><span class="fold-sign" aria-hidden="true"><\/span>Wiki examples \(\d+\)<\/button><\/div>$/);
    expect(markup).not.toContain('doll-below');
    expect(markup.indexOf('<div class="fold doll-reference">')).toBeGreaterThan(markup.indexOf('<div class="doll-layout">'));
    // Beside an inventory of its own, N counts the examples and the other inventories of the page.
    expect(view.result.inventories.length).toBeGreaterThan(0);
    expect(markup).toContain(`Wiki examples (${view.result.loadouts.length + view.extras.length})</button>`);
  });

  it('where the setup has no inventory of its own, the inventories of the page stand in sight and only the examples fold', () => {
    // A Slayer task on the wiki's general setup (Cave horrors): its table packs nothing, the page
    // packs five inventories and has one example loadout besides.
    const view = slayerSetupViewFor('Cave Horrors', { mode: 'recommended' });
    const markup = draw(view);
    const below = elementOf(markup, '<div class="doll-below">');

    expect(view.result.inventories).toEqual([]);
    expect(view.extras).toHaveLength(5);
    expect(below).toContain('<div class="setup-sub">Inventories on this wiki page</div>');
    expect(count(below, '<div class="inv-pack ')).toBe(5);
    expect(below).toContain('<div class="setup-label">Wiki example: Witchwood Melee</div>');
    expect(markup.indexOf('<div class="doll-below">')).toBeGreaterThan(markup.indexOf('<div class="doll-layout">'));
    expect(markup.indexOf('<div class="doll-below">')).toBeLessThan(markup.indexOf('<div class="fold doll-reference">'));
    // The fold holds the example loadout alone, and counts it.
    expect(view.result.loadouts).toHaveLength(1);
    expect(markup).toContain('Wiki examples (1)</button>');
    const open = elementOf(draw(view, { folds: { examples: true } }), '<div class="fold doll-reference">');
    expect(count(open, '<div class="doll-col doll-example" data-rove>')).toBe(1);
    expect(open).not.toContain('doll-extras');

    // Zulrah's tables pack nothing and the page has no example loadout beside its five inventories:
    // all five are in sight, and there is nothing to fold.
    const zulrah = draw(setupViewFor('zulrah', { mode: 'recommended' }));
    expect(count(elementOf(zulrah, '<div class="doll-below">'), '<div class="inv-pack ')).toBe(5);
    expect(zulrah).not.toContain('data-fold="examples"');
  });

  it('an example loadout is a panel of its own below, with a tick on what was found', () => {
    const view = setupView('recommended');
    const markup = draw(view, { folds: { examples: true } });
    const example = elementOf(markup, '<div class="doll-col doll-example" data-rove>');
    const worn = view.result.loadouts[0].worn;

    expect(example).toContain('<div class="setup-sub">Wiki example: Ranged (crossbow)</div>');
    expect(count(example, 'class="doll-slot doll-at-')).toBe(11);
    expect(marksIn(example).filter((mark) => mark === 'found')).toHaveLength(Object.values(worn).filter((entry) => entry.owned).length);
    expect(marksIn(example)).not.toContain('missing');
    // It opens nothing: its slots can take the focus for their cards, one stop of the Tab key.
    expect(example).not.toContain('data-action');
    expect(count(example, 'tabindex="')).toBe(Object.keys(worn).length);
    expect(count(example, 'tabindex="0"')).toBe(1);
  });

  it('the examples and the other inventories of the page stand in one row below that wraps', () => {
    const markup = draw(setupViewFor('yama', { mode: 'recommended' }), { folds: { examples: true } });
    const below = elementOf(markup, '<div class="doll-below">');

    expect(below).toContain('<div class="doll-extras">');
    expect(markup.indexOf('<div class="doll-below">')).toBeGreaterThan(markup.indexOf('<div class="doll-layout">'));
    const rule = sheetRules('doll.css').find((entry) => entry.selectors.includes('.doll-below'));
    expect([valueIn(rule, 'display'), valueIn(rule, 'flex-wrap')]).toEqual(['flex', 'wrap']);
  });

  it('a wiki example that is the variant takes the place of the panel, with the amount of a stack', () => {
    const view = setupViewFor('vorkath', { variant: 'Ranged (blowpipe)', mode: 'recommended' });
    view.result.loadouts[0].worn.ammo.qty = 5000;
    const markup = draw(view);
    const main = elementOf(markup, '<div class="doll-col doll-gear" data-rove>');

    expect(main).toContain('<div class="setup-sub">Wiki example: Ranged (blowpipe)</div>');
    expect(main).toContain('<span class="doll-qty">5000</span>');
    expect(cardOf(main, 'tip-load0-ammo')).toContain('<span class="tip-qty">× 5,000</span>');
    expect(markup).not.toContain('id="doll-');
  });

  it('the other inventories of the page are drawn as grids below', () => {
    const markup = draw(setupViewFor('zulrah', { mode: 'recommended' }));
    const extras = elementOf(markup, '<div class="doll-extras">');

    expect(extras).toContain('<div class="setup-sub">Inventories on this wiki page</div>');
    expect(count(extras, '<div class="inv-pack ')).toBe(5);
    expect(extras).toContain('<div class="setup-label">Wiki example: Max Magic &amp; Ranged · Zulrah (max hybrid)</div>');
  });

  it('draw every cell the wiki wrote, with its mark of not found, and no folded line of what was not found', () => {
    const view = setupView('recommended');
    const markup = draw(view, { folds: { notFound: true } });

    expect(view.result.inventories[0].notFound.length).toBeGreaterThan(0);
    expect(count(markup, 'class="inv-slot inv-missing')).toBeGreaterThan(0);
    expect(markup).not.toContain('data-fold="notFound"');
    expect(markup).not.toContain('Recommended (wiki)”');
  });
});

// The ruling of 2026-10-14 (amendment 10.6, 16.5): "From my bank" draws only what the synced
// bank holds, for a boss and a Slayer task alike, in the panel as in the list.
describe('"From my bank" draws only what the synced bank holds', () => {
  // The slots of an inventory panel, each from its opening tag on.
  const slotsOfPack = (pack) => pack.split('<div class="inv-slot').slice(1);
  const packsIn = (markup) => markup.split('<div class="inv-pack ').slice(1);
  const foundStatus = (cell) => ['owned', 'partial', 'otherDose', 'substitute', 'spare', 'trip'].includes(cell?.status) || (cell?.status === 'placeholder' && cell.have > 0);
  // Whether the synced bank fills a cell (`held`, shared/setup/inventory.js).
  const filledCell = (cell) => foundStatus(cell) && cell.held > 0;
  // The bank setups of the fixtures, of a boss and of a Slayer task: own inventories, none of
  // their own with the page's below, wiki examples, substitutes and gear switches not found.
  const views = () => [
    ['vorkath', setupView('bank')],
    ['zulrah', setupViewFor('zulrah')],
    ['zulrah late', setupViewFor('zulrah', { bank: 'late' })],
    ['yama', setupViewFor('yama')],
    ['kril edge', setupViewFor('kril-tsutsaroth', { bank: 'edge' })],
    ['cave horrors', slayerSetupViewFor('Cave Horrors')],
    ['example', setupView('example')],
  ];

  it('draws a cell only where its item, another dose, a part or a substitute was found; the others are empty slots, without a mark', () => {
    const view = setupView('bank');
    const [inventory] = view.result.inventories;
    // Two cells as a bank without food left leaves them: the job of one is done by an item in use,
    // nothing was found for the other.
    Object.assign(inventory.cells[26], { status: 'covered', held: 0, chosen: null });
    Object.assign(inventory.cells[27], { status: 'missing', held: 0, chosen: null });
    const pack = elementOf(draw(view), '<div class="doll-col doll-pack">');
    const slots = slotsOfPack(pack);

    // Vorkath for the mid bank: three Guthix rests were not found, and the full trip packs their slots
    // (here the first of them); five cells were filled by a substitute: the Diamond bolts (e) and the Toxic blowpipe stand in for the wiki's Diamond
    // dragon bolts (e) and Zaryte crossbow (the set alternative plan, task 2), three consumables
    // of other classes for the wiki's potions.
    expect(inventory.cells.map((cell) => cell?.status).slice(25)).toEqual(['trip', 'covered', 'missing']);
    expect(inventory.cells.filter((cell) => cell?.status === 'substitute')).toHaveLength(5);
    expect(slots).toHaveLength(28);
    inventory.cells.forEach((cell, i) => {
      if (filledCell(cell)) expect(slots[i], `slot ${i + 1}`).not.toMatch(/^ inv-slot-empty/);
      else expect(slots[i], `slot ${i + 1}`).toMatch(/^ inv-slot-empty"><\/div>/);
    });
    // A substitute is drawn by the item that stands in, as the wiki's cell would be.
    const swapped = inventory.cells.findIndex((cell) => cell?.status === 'substitute');
    expect(slots[swapped]).toContain(`aria-label="${escapeHtml(inventory.cells[swapped].chosen.wikiName)}"`);
    expect(pack).not.toMatch(/inv-missing|inv-unresolved|tip-state-missing|>not found</);
    expect(count(pack, 'inv-slot-empty')).toBe(2);
    // The restore in the slot of the Guthix rest is named as itself, says why it is there, counts nothing.
    expect(slots[25]).toContain('aria-label="Super restore"');
    expect(sentencesIn(cardOf(pack, 'tip-inv-25'))).toEqual([sentence(reason('TRIP_SLOT', { what: 'restore', why: 'none', item: 'Guthix rest' }))]);
    expect(cardOf(pack, 'tip-inv-25')).not.toContain('tip-count');
    expect(pack).not.toMatch(/(?:alt|aria-label)="Guthix rest"/);
    // The wiki's bolts are drawn nowhere; the sentence of their stand-in names them.
    expect(pack).not.toMatch(/(?:alt|aria-label)="Diamond dragon bolts \(e\)"/);
    // Its card names the item that stands in, says why, and counts nothing: what is held of the
    // wiki's item is none, and is not said of the one that stands in.
    const card = cardOf(pack, `tip-inv-${swapped}`);
    expect(card).toContain(`<span class="tip-name">${escapeHtml(inventory.cells[swapped].chosen.wikiName)}</span>`);
    expect(sentencesIn(card)).toEqual([sentence(inventory.cells[swapped].reason)]);
    expect(card).not.toContain('tip-count');
    // Recommended has no substitute, and counts what is held of the wiki's item.
    expect(cardOf(draw(setupView('recommended')), `tip-inv-${swapped}`)).toContain('<span class="tip-count-label">found</span> 0');
  });

  it('says under the grid how many items were not found, folded, and opens the list of them with their prices', () => {
    const view = setupView('bank');
    const [inventory] = view.result.inventories;
    const closed = elementOf(draw(view), '<div class="doll-col doll-pack">');
    const line = elementOf(closed, '<div class="fold inv-not-found">');

    // The wiki's bolts and crossbow, of which stand-ins fill the cells, stay among what was not found.
    expect(inventory.notFound.map((entry) => entry.raw)).toEqual(['Diamond dragon bolts (e)', 'Zaryte crossbow', 'Guthix rest', 'Law rune', 'Dust rune', 'Chaos rune']);
    expect(line).toBe(
      `<div class="fold inv-not-found"><button type="button" class="fold-toggle" id="fold-notFound-inv" data-action="fold" data-fold="notFound" data-key="inv" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>${
        sentence(reason('INV_NOT_FOUND', { n: 6 }))
      }</button></div>`,
    );
    expect(closed.indexOf('<div class="fold inv-not-found">')).toBeGreaterThan(closed.indexOf('<div class="inv-pack '));

    const open = elementOf(elementOf(draw(view, { folds: { notFound: true } }), '<div class="doll-col doll-pack">'), '<div class="fold inv-not-found">');
    const items = open.split('<li class="setup-item">').slice(1);
    expect(open).toContain('data-key="inv" aria-expanded="true"');
    expect(items).toHaveLength(6);
    // Each with its icon, the amount the wiki packs where that is more than one, and its price.
    expect(items[2]).toContain(`<img class="item-icon" src="${IMAGES}Guthix_rest(4).png"`);
    expect(items[2]).toContain('<span class="setup-item-name">Guthix rest</span><span class="setup-item-qty">× 3</span>');
    expect(items[2]).toContain(`<span class="rec-price">about ${formatGp(inventory.notFound[2].price)}</span>`);
    expect(items[0]).not.toContain('setup-item-qty');
    // The runes of the pouch say that they go there.
    expect(items[3]).toContain('<span class="setup-item-name">Law rune</span><span class="setup-item-slot">Rune pouch</span><span class="rec-price">about 122</span>');
    // Where everything was found there is no line.
    const all = structuredClone(view);
    all.result.inventories[0].notFound = [];
    expect(draw(all)).not.toContain('data-fold="notFound"');
  });

  it('prices an item as the Recommended lists do: about its price, untradeable, or nothing where neither is known', () => {
    const view = setupView('bank');
    const [inventory] = view.result.inventories;
    inventory.notFound = [
      { ...inventory.notFound[0], price: null, tradeable: false },
      { ...inventory.notFound[1], price: null, tradeable: null },
      { ref: null, clsText: 'any good food', raw: '{{Cheap food}}', need: 4, price: null, tradeable: null, inPouch: false },
    ];
    const items = elementOf(draw(view, { folds: { notFound: true } }), '<div class="fold inv-not-found">').split('<li class="setup-item">').slice(1);

    expect(items[0]).toContain('<span class="rec-price">untradeable</span>');
    expect(items[1]).not.toContain('rec-price');
    // A placeholder of the wiki is named by its words, with no picture of an item.
    expect(items[2]).toBe('<span class="item-icon item-icon-none"></span><span class="setup-item-name">any good food</span><span class="setup-item-qty">× 4</span></li></ul></div></div>');
    expect(sentence(reason('INV_NOT_FOUND', { n: 3 }))).toBe('3 items from the wiki&#39;s inventory were not found in your synced bank.');
  });

  it('the rune pouch shows only the runes found, a part with its mark, and says nothing of a pouch that was not found', () => {
    const view = setupView('bank');
    const { runePouch } = view.result.inventories[0];
    // The fixture banks hold no runes: the laws in full, the dusts in part, no chaos runes.
    runePouch.runes[0].have = 50;
    runePouch.runes[1].have = 1;
    runePouch.runes[1].need = 10;
    runePouch.pouchFound = false;
    const pack = elementOf(draw(view), '<div class="doll-col doll-pack">');
    const pouch = elementOf(pack, '<div class="inv-pouch-row">');

    expect(count(pouch, '<div class="inv-rune-slot')).toBe(2);
    expect(pouch).toContain('<div class="inv-rune-slot inv-owned"');
    expect(pouch).toContain('<div class="inv-rune-slot inv-partial"');
    expect(pouch).not.toContain('Chaos rune');
    // No mark and no state on the pouch, and not the sentence that names every rune of the wiki.
    expect(pouch).not.toMatch(/inv-missing|tip-state-missing|Runes the wiki puts/);
    expect(elementOf(pouch, '<div class="inv-pouch-head"')).not.toContain('inv-mark');
    // No rune found: no pouch.
    for (const rune of runePouch.runes) rune.have = 0;
    expect(elementOf(draw(view), '<div class="doll-col doll-pack">')).not.toContain('inv-pouch-row');
    // In Recommended the pouch is as the wiki writes it, with every rune and its marks.
    expect(count(elementOf(draw(setupView('recommended')), '<div class="inv-pouch-row">'), '<div class="inv-rune-slot inv-missing')).toBe(3);
  });

  it('draws no wiki example, and says in one line that the examples and the other inventories are in "Recommended (wiki)"', () => {
    const view = setupView('bank');
    const markup = draw(view, { folds: { examples: true } });

    expect(view.result.loadouts).toHaveLength(1);
    expect(markup).not.toMatch(/doll-example|doll-reference|data-fold="examples"|Wiki example:/);
    const left = sentence(reason('SHOWN_IN_RECOMMENDED', { what: 'examples' }));
    expect(count(markup, left)).toBe(1);
    expect(markup.indexOf(left)).toBeGreaterThan(markup.indexOf('<div class="doll-layout">'));
    // Yama has an inventory of its own, an example and an inventory of the page besides: only its
    // own is drawn.
    const yama = setupViewFor('yama');
    const drawn = draw(yama, { folds: { examples: true } });
    expect([yama.result.inventories.length, yama.result.loadouts.length, yama.extras.length]).toEqual([1, 1, 1]);
    expect(count(drawn, '<div class="inv-pack ')).toBe(1);
    expect(drawn).not.toMatch(/doll-extras|doll-below|Other inventories on this wiki page/);
    expect(drawn).toContain(sentence(reason('SHOWN_IN_RECOMMENDED', { what: 'both' })));
  });

  it('where the setup has no inventory of its own, draws the inventories of the page found-only, in their order and under their labels', () => {
    for (const [name, view, recommended] of [
      ['zulrah', setupViewFor('zulrah'), setupViewFor('zulrah', { mode: 'recommended' })],
      ['cave horrors', slayerSetupViewFor('Cave Horrors'), slayerSetupViewFor('Cave Horrors', { mode: 'recommended' })],
    ]) {
      const markup = draw(view);
      const extras = elementOf(markup, '<div class="doll-extras">');
      const labelsOf = (drawn) => [...elementOf(drawn, '<div class="doll-extras">').matchAll(/<div class="setup-label">([^<]*)<\/div>/g)].map((match) => match[1]);

      expect(view.result.inventories, name).toEqual([]);
      expect(extras, name).toContain('<div class="setup-sub">Inventories on this wiki page</div>');
      expect(labelsOf(markup), name).toEqual(labelsOf(draw(recommended)));
      expect(labelsOf(markup), name).toHaveLength(view.extras.length);
      // Each found-only, with its own folded line.
      expect(extras, name).not.toMatch(/inv-missing|inv-unresolved|tip-state-missing/);
      view.extras.forEach((extra, i) => {
        if (extra.notFound.length > 0) expect(extras, `${name} ${i}`).toContain(`id="fold-notFound-x${i}" data-action="fold" data-fold="notFound" data-key="x${i}"`);
      });
      const packs = packsIn(extras);
      view.extras.forEach((extra, i) => {
        const drawnCells = slotsOfPack(packs[i]).filter((slot) => !slot.startsWith(' inv-slot-empty')).length;
        expect(drawnCells, `${name} ${i}`).toBe(extra.cells.filter(filledCell).length);
      });
    }
    // Cave horrors has one example loadout, which is not drawn; Zulrah none, so no line.
    expect(draw(slayerSetupViewFor('Cave Horrors'))).toContain(sentence(reason('SHOWN_IN_RECOMMENDED', { what: 'examples' })));
    expect(draw(setupViewFor('zulrah'))).not.toContain('Recommended (wiki)”');
  });

  it('draws no grid for an inventory of which nothing was found, only its line', () => {
    const view = setupView('bank');
    const [inventory] = view.result.inventories;
    inventory.cells = inventory.cells.map((cell) => (cell === null ? null : { ...cell, status: 'missing', have: 0, chosen: null }));
    inventory.runePouch = null;
    const pack = elementOf(draw(view), '<div class="doll-col doll-pack">');

    expect(pack).not.toContain('inv-pack');
    expect(pack).toContain('data-fold="notFound"');
  });

  // The user's report of 2026-10-14, after the first fix: a bank of 6 Prayer potions showed the 9
  // cells the wiki packs. A cell the bank does not fill is an empty slot, also of an item found.
  it('draws no more cells of an item than the synced bank fills', () => {
    const view = setupView('bank');
    const [inventory] = view.result.inventories;
    // The first item the bank fills two cells of: as if it held one, its second cell is empty.
    const first = inventory.cells.findIndex((cell, i) => filledCell(cell) && inventory.cells.some((other, j) => j > i && filledCell(other) && other.raw === cell.raw));
    const second = inventory.cells.findIndex((cell, j) => j > first && filledCell(cell) && cell.raw === inventory.cells[first].raw);
    expect([first, second].every((i) => i >= 0)).toBe(true);
    const before = slotsOfPack(elementOf(draw(view), '<div class="doll-col doll-pack">'));
    inventory.cells[second] = { ...inventory.cells[second], held: 0 };
    const after = slotsOfPack(elementOf(draw(view), '<div class="doll-col doll-pack">'));

    expect(before[second]).not.toMatch(/^ inv-slot-empty/);
    expect(after[second]).toMatch(/^ inv-slot-empty"><\/div>/);
    expect(after[first]).toBe(before[first]);
    // Every inventory of the fixtures draws exactly the cells the bank fills.
    for (const [name, each] of views()) {
      const own = each.result.inventories.length > 0;
      const drawn = packsIn(elementOf(draw(each), '<div class="doll-col doll-pack">') ?? '');
      if (!own || drawn.length === 0) continue;
      const tab = each.result.inventories[0];
      expect(slotsOfPack(drawn[0]).filter((slot) => !slot.startsWith(' inv-slot-empty')).length, name).toBe(tab.cells.filter(filledCell).length);
    }
  });

  it('the key names no mark of what was not found', () => {
    for (const [name, view] of views()) {
      const legend = elementOf(draw(view, { folds: { key: true } }), '<div class="doll-legend">');
      if (legend === null) continue;
      const labels = [...legend.matchAll(/<\/span>([^<]+)<\/li>/g)].map((match) => match[1]);
      expect(labels, name).not.toContain('not found');
      expect(labels, name).not.toContain('not matched');
    }
    // Recommended still names it.
    const recommended = elementOf(draw(setupView('recommended'), { folds: { key: true } }), '<div class="doll-legend">');
    expect(recommended).toContain('not found');
  });

  it('shows no red cross and no item it did not find, in the grids, the pouches and the cards, with every fold open', () => {
    const allOpen = { expanded: Object.fromEntries([...WORN_SLOTS, 'twoHanded', 'special'].map((slot) => [slot, true])), folds: { key: true, examples: true, setups: true, why: true } };
    for (const [name, view] of views()) {
      for (const details of [false, true]) {
        const markup = draw(view, { ...allOpen, details });
        // Every inventory it draws, from its grid to the end of its pouch: the panels of the doll,
        // and the grids of the list.
        const packs = details ? markup.split('<div class="inv">').slice(1) : markup.split('<div class="inv-panel" data-rove>').slice(1);
        expect(markup, `${name} ${details}`).not.toMatch(/inv-missing|inv-unresolved|doll-mark-missing|tip-state-missing|inv-mark" role="img" aria-label="not found"/);
        const hidden = [...view.result.inventories, ...(view.result.inventories.length > 0 ? [] : view.extras)]
          .flatMap((inventory) => inventory.notFound.filter((entry) => !entry.inPouch).map((entry) => entry.ref?.wikiName ?? entry.clsText ?? entry.raw));
        for (const pack of packs) {
          const drawn = pack.slice(0, pack.indexOf('<div class="fold inv-not-found">') === -1 ? undefined : pack.indexOf('<div class="fold inv-not-found">'));
          for (const item of hidden) expect(drawn, `${name} ${details}: ${item}`).not.toContain(`aria-label="${escapeHtml(item)}"`);
        }
      }
    }
  });
});

// The switches GearScape adds and the stand-ins of the bank (the set alternative plan, task 10, its
// D8, D28 and 5.6), in the panel as the wiki draws a setup.
describe('the switches and the stand-ins', () => {
  const slotsOfPack = (pack) => pack.split('<div class="inv-slot').slice(1);
  const SWITCH_MARK = '<span class="inv-mark" aria-hidden="true">+</span>';

  it('setupDoll: a switch cell shows its item, the mark "+" and INV_SWITCH_STYLE on its card; the key names switch', () => {
    const view = setupView('switchesAdded');
    const [inventory] = view.result.inventories;
    const markup = draw(view, { folds: { key: true } });
    const pack = elementOf(markup, '<div class="doll-col doll-pack">');
    const slots = slotsOfPack(pack);

    // The page's Ranged table's crossbow, its bolts and its buckler, added in front of the wiki's grid.
    expect(inventory.cells.slice(0, 3).map((cell) => [cell.status, cell.ref.wikiName, cell.qty])).toEqual([
      ['switch', 'Armadyl crossbow', 1], ['switch', 'Ruby dragon bolts (e)', 120], ['switch', 'Twisted buckler', 1],
    ]);
    inventory.cells.slice(0, 3).forEach((cell, i) => {
      const name = escapeHtml(cell.ref.wikiName);
      expect(slots[i], name).toMatch(new RegExp(`^ inv-switch" data-tip="tip-inv-${i}"><span class="inv-hit" tabindex="-?[01]" role="img" aria-label="${name.replace(/[()]/g, '\\$&')}"`));
      expect(slots[i]).toContain(`alt="${name}"`);
      expect(count(slots[i], SWITCH_MARK)).toBe(1);
      // Its card: the item, the state "switch", and the sentence that says what it is for.
      const card = cardOf(pack, `tip-inv-${i}`);
      expect(card).toContain(`<span class="tip-name">${name}`);
      expect(card).toContain('<span class="tip-state tip-state-other">switch</span>');
      expect(sentencesIn(card)).toEqual([sentence(cell.reason)]);
      expect(cell.reason.code).toBe('INV_SWITCH_STYLE');
    });
    // The bolts as the held stack; the crossbow and the buckler are one item each, drawn without an
    // amount, as the wiki draws a cell it gives none for.
    expect(slots[1]).toContain('<span class="inv-stack">120</span>');
    expect(cardOf(pack, 'tip-inv-1')).toContain('<span class="tip-qty">× 120</span>');
    for (const i of [0, 2]) {
      expect(slots[i]).not.toContain('inv-stack');
      expect(cardOf(pack, `tip-inv-${i}`)).not.toContain('tip-qty');
    }
    // The wiki's own cells keep the wiki's marks: the ranger helm it carries is found.
    expect(slots[3]).toMatch(/^ inv-owned"/);
    // The key names the mark where a switch is drawn, and nowhere else.
    const legend = elementOf(markup, '<div class="doll-legend">');
    expect(legend).toContain('<li><span class="doll-key inv-switch" aria-hidden="true">+</span>switch</li>');
    for (const other of [setupView('bank'), setupView('switchesTab'), setupView('standIns')]) {
      expect(elementOf(draw(other, { folds: { key: true } }), '<div class="doll-legend">') ?? '').not.toContain('inv-switch');
    }
  });

  it('setupDoll: a stand-in shows its own icon and the mark of a substitute, and the folded line counts the wiki\'s item', () => {
    const view = setupView('standIns');
    const [extra] = view.extras;
    const pack = elementOf(draw(view), '<div class="doll-extras">');
    const slots = slotsOfPack(pack);
    // The Sire's one inventory below "Melee - Defence reduction", with the void bank: its four
    // switches stood in for from the bank (task 2's Sire cases, D3 and D4).
    const stood = extra.cells.map((cell, i) => [cell, i]).filter(([cell]) => cell?.standIn);
    expect(stood.map(([cell]) => [cell.ref.wikiName, cell.chosen.wikiName])).toEqual([
      ["Ava's assembler", "Ava's accumulator"], ['Scorching bow', 'Toxic blowpipe'], ['Burning claws', 'Dragon claws'], ['Blood ancient sceptre', 'Trident of the Seas (full)'],
    ]);
    for (const [cell, i] of stood) {
      const chosen = escapeHtml(cell.chosen.wikiName);
      // The stand-in's own icon, the mark of a substitute, and its card saying why it stands in.
      expect(slots[i], chosen).toMatch(/^ inv-substitute[ "]/);
      expect(slots[i]).toContain(`<img class="item-icon" src="${imageUrl(cell.chosen.image)}" alt="${chosen}"`);
      expect(slots[i]).toContain('<span class="inv-mark" aria-hidden="true">&#8644;</span>');
      expect(slots[i]).not.toContain(`alt="${escapeHtml(cell.ref.wikiName)}"`);
      // A weapon that fires other ammunition than the wiki's says so (INV_SWITCH_AMMO, D8).
      const card = cardOf(pack, `tip-x0-${i}`);
      expect(card).toContain('<span class="tip-state tip-state-other">substitute</span>');
      expect(sentencesIn(card)).toEqual([cell.reason, cell.warning].filter(Boolean).map(sentence));
      expect(cell.reason.code).toBe('INV_SWITCH_ROLE');
      expect(cell.warning?.code ?? 'INV_SWITCH_AMMO').toBe('INV_SWITCH_AMMO');
    }
    // The wiki's items are drawn nowhere in the grid, and the folded line counts them.
    for (const [cell] of stood) expect(pack).not.toContain(`aria-label="${escapeHtml(cell.ref.wikiName)}"`);
    expect(pack).toContain(`${sentence(reason('INV_NOT_FOUND', { n: extra.notFound.length }))}</button>`);
    const open = elementOf(elementOf(draw(view, { folds: { notFound: true } }), '<div class="doll-extras">'), '<div class="fold inv-not-found">');
    for (const [cell] of stood) expect(open).toContain(`<span class="setup-item-name">${escapeHtml(cell.ref.wikiName)}</span>`);
  });

  it('setupDoll: the overflow of a switches grid is listed under "Also listed by the wiki"', () => {
    const view = setupView('switchesAdded');
    const [inventory] = view.result.inventories;
    const pack = elementOf(draw(view), '<div class="doll-col doll-pack">');
    // Three switches in front take the slots of the last three sharks (D26): they are listed below.
    expect(inventory).toMatchObject({ switches: 3, pushed: 3, switchesOver: 0 });
    expect(inventory.overflow.map((cell) => cell.ref.wikiName)).toEqual(['Shark', 'Shark', 'Shark']);
    const more = elementOf(pack, '<div class="inv-panel-more">');
    expect(more).toContain('<div class="setup-sub">Also listed by the wiki</div>');
    expect(count(more, '<div class="inv-slot inv-owned" data-tip="tip-inv-more')).toBe(3);
    expect(more).toContain('aria-label="Shark"');
    // The grid is labelled by the wiki's label, with the switches added after it, quietly.
    expect(pack).toContain('<div class="setup-label">Hybrid<span class="inv-switch-count">+ 3 switches</span></div>');
    // And above the panel, SWITCHES_OVERFLOW says why.
    const overflow = view.result.notes.find((note) => note.code === 'SWITCHES_OVERFLOW');
    expect(overflow.params).toMatchObject({ n: 3, m: 3 });
    const markup = draw(view);
    expect(markup.indexOf(sentence(overflow))).toBeGreaterThan(-1);
    expect(markup.indexOf(sentence(overflow))).toBeLessThan(markup.indexOf('<div class="doll-layout">'));
  });
});

// Every reason a SetupView carries, wherever it stands.
function reasonsOf(view) {
  const { result } = view;
  const found = [result.variantReason, ...result.notes, ...result.blockers];
  for (const slot of Object.values(result.slots ?? {})) {
    if (!('reason' in slot)) continue;
    found.push(slot.reason, ...slot.details, ...slot.warnings, ...slot.skipped.map((entry) => entry.reason), slot.alternative?.reason);
  }
  for (const inventory of [...result.inventories, ...view.extras]) {
    for (const cell of [...inventory.cells, ...inventory.overflow]) found.push(cell?.reason, cell?.warning);
    for (const line of inventory.lines) found.push(line.reason);
    found.push(inventory.runePouch?.reason);
    // What an inventory risks in the Wilderness (the Wilderness plan's 5.7).
    found.push(...(inventory.risk?.notes ?? []));
    // What the full trip packed, above the grid (trip.js).
    found.push(...(inventory.trip?.lines ?? []));
  }
  // What a Wilderness setup's carried weapons and the rows of its tables cost to lose.
  for (const entry of result.special ?? []) found.push(...(entry.reasons ?? []));
  if (result.mode === 'recommended') {
    for (const list of Object.values(result.slots ?? {})) {
      for (const row of list.rows ?? []) found.push(...row.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts.map((alt) => alt.risk?.reason))));
    }
  }
  // What the task asks the player to bring and GearScape's default list, which the panel shows
  // with the doll as with the full list.
  for (const line of result.required ?? []) found.push(...(line.reasons ?? []));
  if (result.checklist) found.push(result.checklist.heading, ...result.checklist.lines.map((line) => line.reason));
  // What "From my bank" says of what it leaves out: how many items of each inventory were not
  // found, and what is shown in Recommended (amendment 10.6, 16.5).
  if (result.mode === 'bank') {
    for (const inventory of [...result.inventories, ...view.extras]) {
      if (inventory.notFound.length > 0) found.push(reason('INV_NOT_FOUND', { n: inventory.notFound.length }));
    }
    found.push(...['examples', 'inventories', 'both'].map((what) => reason('SHOWN_IN_RECOMMENDED', { what })));
  }
  return found.filter((entry) => entry !== null && entry !== undefined);
}

// Whether a setup draws nothing of the wiki: "From my bank" while the bank is not known.
const drawsNothingOfTheWiki = (view) => view.result?.mode === 'bank' && view.result.context?.bankKnown !== true;

describe('every setup', () => {
  const views = () => [
    ...SETUP_KINDS.filter((kind) => kind !== 'noData').map((kind) => [kind, setupView(kind)]),
    ['zulrah late', setupViewFor('zulrah', { bank: 'late' })],
    ['yama', setupViewFor('yama')],
    ['kril edge', setupViewFor('kril-tsutsaroth', { bank: 'edge' })],
    ['zulrah recommended', setupViewFor('zulrah', { mode: 'recommended', bank: 'late' })],
    ['vetion', wildernessSetupViewFor('vetion')],
    ['vetion off', wildernessSetupViewFor('vetion', { on: false })],
    ['vetion recommended', wildernessSetupViewFor('vetion', { mode: 'recommended' })],
    ['chaos elemental late', wildernessSetupViewFor('chaos-elemental', { bank: 'late', variant: 'Melee' })],
    ['wilderness carry', wildernessCarryView()],
  ];
  // Every slot open, and every fold: the key, the wiki's examples, the setups of "More setups", why
  // the setup is shown and the wiki's rules of a death in the Wilderness.
  const allOpen = { expanded: Object.fromEntries([...WORN_SLOTS, 'twoHanded', 'special'].map((slot) => [slot, true])), folds: { key: true, examples: true, setups: true, why: true, risk: true } };

  it('shows only sentences of the catalogue, word for word', () => {
    for (const [name, view] of views()) {
      const known = new Set(reasonsOf(view).map(sentence));
      for (const state of [{}, allOpen]) {
        const shown = sentencesIn(draw(view, state));

        // With the folds closed a setup of the wiki's lists can say nothing in sentences: its
        // cards are the wiki's ranked lists.
        if (state === allOpen) expect(shown.length, name).toBeGreaterThan(0);
        expect(shown.filter((text) => !known.has(text)), name).toEqual([]);
      }
    }
  });

  it('writes no sentence of its own, in an attribute or a label either: its own words are labels', () => {
    for (const [name, view] of views()) {
      const known = new Set(reasonsOf(view).map(sentence));
      for (const state of [{}, allOpen]) {
        const markup = draw(view, state);
        const own = [...markup.matchAll(/<(?:p class="doll-hint"|div class="tip-more"|span class="tip-alt-more")>([^<]*)</g)].map((match) => match[1]);
        const said = [...attributes(markup, 'title'), ...attributes(markup, 'aria-label'), ...attributes(markup, 'alt'), ...own];
        // A sentence ends with a full stop; a label does not.
        const sentences = said.filter((text) => /[.!?]$/.test(text.trim()));

        // The hint stands in the side while no slot is open, beside the doll's own slots alone.
        const hints = count(markup, '<p class="doll-hint">');
        if (state !== allOpen) expect(hints, name).toBe(Object.keys(view.result?.slots ?? {}).length > 0 ? 1 : 0);
        expect(sentences.filter((text) => !known.has(text)), name).toEqual([]);
      }
    }
  });

  it('gives every item with a card a control that takes the focus and names its card', () => {
    for (const [name, view] of views()) {
      const markup = draw(view, allOpen);
      const ids = attributes(markup, 'id');

      // No id twice: a card is found by its id.
      expect(ids.filter((id, i) => ids.indexOf(id) !== i), name).toEqual([]);
      const anchors = markup.split(/(?=<div class="(?:doll-slot|inv-slot|inv-rune-slot|inv-pouch-head)[^"]*" data-tip=")/).slice(1);
      expect(anchors.length > 0, name).toBe(!drawsNothingOfTheWiki(view));
      for (const anchor of anchors) {
        const key = anchor.match(/data-tip="([^"]*)"/)[1];
        // The control: a button or an element that takes the focus, reached by the Tab key or,
        // inside its panel, by the arrow keys.
        expect(anchor, `${name} ${key}`).toMatch(new RegExp(`<(?:button|span) [^>]*tabindex="(?:0|-1)" [^>]*aria-describedby="${key}"`));
        expect(cardOf(markup, key), `${name} ${key}`).not.toBeNull();
      }
      // Every card is named by an item.
      for (const id of ids.filter((value) => value.startsWith('tip-'))) expect(markup, `${name} ${id}`).toContain(`data-tip="${id}"`);
    }
  });

  it('makes each panel one stop of the Tab key: one item of it has tabindex 0', () => {
    for (const [name, view] of views()) {
      const markup = draw(view, allOpen);
      // Each panel, from its opening tag to the next panel's.
      const panels = markup.split(/(?=<div class="[^"]*" data-rove>)/).slice(1);

      expect(panels.length > 0, name).toBe(!drawsNothingOfTheWiki(view));
      for (const panel of panels) expect(count(panel, 'tabindex="0"'), `${name}: ${panel.slice(0, 60)}`).toBe(1);
      expect(count(markup, 'tabindex="0"'), name).toBe(panels.length);
      expect(markup, name).not.toMatch(/tabindex="[1-9]/);
    }
  });

  it('names only the actions the panel names, and gives each button what it needs', () => {
    const named = views().flatMap(([, view]) => attributes(draw(view, allOpen), 'data-action'));

    expect([...new Set(named)].toSorted()).toEqual(['fold', 'open-external', 'setup-details', 'setup-inventory', 'setup-mode', 'setup-on-task', 'setup-risk', 'setup-toggle', 'setup-unusable', 'setup-variant'].filter((name) => named.includes(name)));
    // A Wilderness setup has the switch "Wilderness risk mode".
    expect(named).toContain('setup-risk');
    expect(named).toContain('setup-toggle');
    expect(named).toContain('setup-details');
  });

  it('loads its pictures from the wiki only, as item icons and silhouettes of a fixed size', () => {
    for (const [name, view] of views()) {
      for (const [tag] of draw(view, allOpen).matchAll(/<img\b[^>]*>/g)) {
        expect(tag, name).toMatch(/^<img class="(?:item-icon" src="https:\/\/oldschool\.runescape\.wiki\/images\/[^"]*" alt="[^"]*" width="36" height="32"|doll-silhouette" src="https:\/\/oldschool\.runescape\.wiki\/images\/[A-Z][a-z]+_slot\.png" alt="" width="36" height="36") loading="lazy">$/);
      }
    }
  });

  it('escapes hostile text', () => {
    const markup = draw(setupView('hostile'), allOpen);

    expect(markup).toContain(`<span class="tip-name">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`aria-label="Weapon: ${HOSTILE_ESCAPED}"`);
    expect(markup).not.toContain(HOSTILE);
    for (const [tag] of markup.matchAll(/<[a-z][^>]*>/g)) expect(tag.replace(/"[^"]*"/g, '""')).not.toMatch(/\son[a-z]+\s*=/i);
    expect(markup).not.toMatch(/<script|<style|\sstyle="|javascript:/i);
  });

  it('renders from its arguments alone', () => {
    vi.useFakeTimers();
    try {
      for (const [name, view] of views()) {
        vi.setSystemTime(NOW);
        const first = draw(structuredClone(view), allOpen);
        vi.setSystemTime(NOW + 3 * DAY + 7 * HOUR);
        expect(draw(structuredClone(view), allOpen), name).toBe(first);
      }
    } finally {
      vi.useRealTimers();
    }
    // An age follows the time it is given.
    expect(draw(setupView('bank'), { now: NOW + 2 * DAY, folds: { why: true } })).toContain('Bank data: Account Data Exporter, 2 d old.');
  });

  it('a pick without a picture shows its initials, never another item', () => {
    const view = setupView('bank');
    view.result.slots.ring.pick = { ...view.result.slots.ring.pick, image: null };
    const ring = slotOf(draw(view), 'ring');

    expect(ring).toContain('<span class="item-icon item-icon-none" role="img" aria-label="Archers ring">AR</span>');
    expect(ring).not.toContain('<img');
  });
});

// The live-gear glow (liveGear.js): a worn slot whose pick the player has on them right now carries
// doll-live on its container, without a corner mark. view.liveIds (engines.js) sets the ids.
describe('the live-gear glow', () => {
  // Each setupPanel render resets the live set, so this is belt-and-braces; it keeps a direct
  // invPanel/inventoryGrid test added here later from inheriting these ids.
  afterEach(() => setLive([]));

  // The owned item that fills a worn slot is the pick's ownedId; liveIds holds the ids the player
  // has on them, so the glow lights only when that owned item is worn or in the inventory now.
  const wornPick = (view) => Object.entries(view.result.slots).find(
    ([key, e]) => Object.hasOwn(DOLL_SLOTS, key) && Number.isInteger(e?.pick?.ownedId),
  ) ?? [];

  it('glows a worn slot whose pick the player has on them, and nothing otherwise', () => {
    const view = setupView('bank');
    const [slot, entry] = wornPick(view);
    expect(slot).toBeTruthy();

    expect(slotOf(draw({ ...view, liveIds: [] }), slot)).not.toContain('doll-live');
    expect(slotOf(draw({ ...view, liveIds: [entry.pick.ownedId] }), slot)).toContain('doll-live');
  });

  it('does not add a corner mark for live; the glow is the only cue', () => {
    const view = setupView('bank');
    const [slot, entry] = wornPick(view);
    const lit = slotOf(draw({ ...view, liveIds: [entry.pick.ownedId] }), slot);

    expect(lit).toContain('doll-live');
    expect(lit).not.toContain('doll-mark-live');
  });
});
