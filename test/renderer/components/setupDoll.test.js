// The setup as the wiki draws it: the default presentation of the setup panel (setupDoll.js,
// invPanel.js, tipCard.js behind setupPanel()). The full list of slot rows, behind the switch
// "Details", is read by setupPanel.test.js.
import { describe, expect, it, vi } from 'vitest';
import { DOLL_SLOTS } from '../../../src/renderer/components/setupDoll.js';
import { setupPanel } from '../../../src/renderer/components/setupPanel.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
import { DAY, HOSTILE, HOSTILE_ESCAPED, HOUR, NOW, SETUP_KINDS, count, setupView, setupViewFor } from '../views/samples.js';
import { readSheet, sheetRules, valueIn } from '../styles.js';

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
});

describe('From my bank', () => {
  it('shows the pick of every slot by its picture, and the slot is a button that opens its details', () => {
    const view = setupView('bank');
    const markup = draw(view);

    for (const slot of WORN_SLOTS) {
      const { pick } = view.result.slots[slot];
      const frame = slotOf(markup, slot);

      expect(frame, slot).toContain(`<img class="item-icon" src="${imageUrl(pick.image)}" alt="${escapeHtml(pick.name)}" width="36" height="32" loading="lazy">`);
      expect(frame, slot).toContain(
        `<button type="button" class="doll-btn" id="doll-${slot}" data-action="setup-toggle" data-slot="${slot}" aria-expanded="false" aria-label="${LABELS[slot]}: ${escapeHtml(pick.name)}" aria-describedby="tip-doll-${slot}">`,
      );
      expect(frame, slot).toContain(`data-tip="tip-doll-${slot}"`);
      expect(cardOf(frame, `tip-doll-${slot}`), slot).toMatch(/^<div class="tip" id="tip-doll-[a-z]+" role="tooltip" popover="manual">/);
    }
    // No row of the full list: the details of a slot are opened from the panel.
    expect(markup).not.toContain('<div class="setup-slots">');
    expect(markup).not.toContain('id="setup-slot-');
  });

  it('the card of a slot says the name, the one reason and every warning, word for word', () => {
    const view = setupView('bank');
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
    const markup = draw(setupView('bank'));
    const marks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, marksIn(slotOf(markup, slot))]));

    // Vorkath for the mid bank: the helm, the boots and the ring are estimates; the shield is
    // needed against dragonfire; the bolts carry a warning.
    expect(marks).toEqual({
      weapon: [], shield: ['required'], head: ['estimate'], cape: [], neck: [], ammo: ['warning'],
      body: [], legs: [], hands: [], feet: ['estimate'], ring: ['estimate'],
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
    expect(carried).toContain('<span class="doll-btn" tabindex="0" role="img" aria-label="Special attack: Toxic blowpipe" aria-describedby="tip-doll-carry0">');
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
    expect(slotOf(open, 'weapon')).toContain('data-action="setup-toggle" data-slot="weapon" aria-expanded="true"');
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
    expect([...both.matchAll(/<section class="slot-card" aria-label="([^"]*)">/g)].map((match) => match[1])).toEqual(['Head', 'Ring']);
  });

  it('with no slot open the side says what the marks mean and how the panel is used', () => {
    const markup = draw(setupView('bank'));
    const legend = elementOf(markup, '<div class="doll-legend">');

    expect(legend).toContain('<p class="doll-hint">Point at an item for why it was chosen. Select a slot for everything behind the choice.</p>');
    // The marks the panel and the inventory show, and no other: Recommended has no estimate.
    const labelsOf = (drawn) => [...elementOf(drawn, '<div class="doll-legend">').matchAll(/<\/span>([^<]+)<\/li>/g)].map((match) => match[1]);
    expect(labelsOf(markup)).toEqual(expect.arrayContaining(['estimate', 'required', 'warning']));
    expect(labelsOf(draw(setupView('recommended')))).toEqual(expect.arrayContaining(['found', 'not found']));
    expect(labelsOf(draw(setupView('recommended')))).not.toContain('estimate');
    expect(legend).toContain('<span class="doll-key doll-mark-estimate" aria-hidden="true">~</span>estimate');
  });
});

describe('Recommended', () => {
  // The first item of the first row of a list of the wiki.
  const firstOf = (list) => list.rows[0].parts[0].tiers[0].alts[0];

  it("shows the wiki's first choice of every slot, marked found or not found", () => {
    const view = setupView('recommended');
    const markup = draw(view);

    for (const slot of WORN_SLOTS) {
      const first = firstOf(view.result.slots[slot]);
      const frame = slotOf(markup, slot);

      expect(frame, slot).toContain(`src="${imageUrl(first.ref.image)}"`);
      expect(frame, slot).toContain(`aria-label="${LABELS[slot]}: ${escapeHtml(first.ref.wikiName)}"`);
      expect(marksIn(frame), slot).toEqual([first.owned ? 'found' : 'missing']);
    }
    // The Salve amulet(ei) of the mid bank is the first choice of the neck list.
    expect(marksIn(slotOf(markup, 'neck'))).toEqual(['found']);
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
    // The wiki's notes and conditions are left to the details.
    expect(card).not.toContain('rec-note');
    expect(card).not.toContain('rec-cond');
  });

  it('writes the items of a row one under the other, each after the sign the wiki puts before it', () => {
    const view = setupView('recommended');
    const alt = (wikiName, extra = {}) => ({ ref: { wikiName, kind: 'item', id: 1, image: `${wikiName}.png` }, owned: false, ownedId: null, ownedName: null, price: null, tradeable: null, notes: [], conditions: [], ...extra });
    view.result.slots.cape.rows = [{ row: 1, text: null, lead: null, parts: [{ tiers: [{ alts: [alt('A'), alt('B')] }, { alts: [alt('C')] }] }, { tiers: [{ alts: [alt('D')] }] }] }];
    const card = cardOf(draw(view), 'tip-doll-cape');

    expect([...card.matchAll(/<span class="tip-sep">([^<]*)<\/span>.*?<span class="tip-alt-name">([^<]*)<\/span>/g)].map((match) => `${match[1]}${match[2]}`)).toEqual(['A', '/B', '&gt;C', '+D']);
  });

  it('lists six rows on the card and names how many more the details have', () => {
    const view = setupView('recommended');
    const { rows } = view.result.slots.feet;
    view.result.slots.feet.rows = [...rows, ...rows.map((row) => ({ ...row, row: row.row + 5 }))];
    const card = cardOf(draw(view), 'tip-doll-feet');

    expect(count(card, '<li class="tip-rank')).toBe(6);
    expect(card).toContain('<div class="tip-more">4 more rows in the details of the slot</div>');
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

  it('marks nothing as not found while the bank is not known', () => {
    const markup = draw(setupView('bankUnknownRecommended'));

    expect(marksIn(markup)).not.toContain('missing');
    expect(markup).not.toMatch(/not found|tip-tick|about \d/);
  });
});

describe('the switch "Details"', () => {
  it('is off by default: the setup is drawn as the wiki draws it', () => {
    const markup = draw(setupView('bank'));

    expect(markup).toContain('<button type="button" class="setup-seg setup-view-toggle" data-action="setup-details" aria-pressed="false">Details</button>');
    expect(markup).toMatch(/^<div class="setup-panel setup-panel-doll">/);
    expect(markup).toContain('<div class="doll" role="group" aria-label="Equipment">');
  });

  it('on, it shows the full list of slot rows and no panel', () => {
    for (const kind of ['bank', 'recommended']) {
      const markup = draw(setupView(kind), { details: true });

      expect(markup, kind).toContain('data-action="setup-details" aria-pressed="true">Details</button>');
      expect(markup, kind).toMatch(/^<div class="setup-panel">/);
      expect(markup, kind).not.toContain('class="doll"');
      expect(markup, kind).toContain(kind === 'bank' ? '<div class="setup-slots">' : '<div class="setup-rec">');
    }
    // Only `true` switches it on.
    for (const details of ['true', 1, {}, null]) expect(draw(setupView('bank'), { details })).toContain('class="doll"');
  });

  it('stands next to the mode switch, which stays as it was', () => {
    const markup = draw(setupView('bank'));

    expect(markup.indexOf('data-action="setup-details"')).toBeGreaterThan(markup.indexOf('data-action="setup-mode" data-mode="recommended"'));
    expect(markup.indexOf('data-action="setup-details"')).toBeLessThan(markup.indexOf('class="setup-strip"'));
    // Without a result there is nothing to switch.
    expect(draw(setupView('noData'))).not.toContain('setup-details');
  });
});

describe('the lines above the panel', () => {
  it('are the same sentences, with their source as a quiet mark', () => {
    const view = setupView('bank');
    const doll = elementOf(draw(view), '<div class="setup-notes">');
    const list = elementOf(draw(view, { details: true }), '<div class="setup-notes">');

    expect(sentencesIn(doll)).toEqual(sentencesIn(list));
    expect(sentencesIn(doll)).toEqual([view.result.variantReason, ...view.result.notes].map(sentence));
    expect(doll).not.toContain('reason-tag');
    expect(count(doll, 'class="reason-src ')).toBe(sentencesIn(doll).length);
    expect(list).toContain('reason-tag');
  });

  it('a blocker too', () => {
    const blockers = elementOf(draw(setupView('bankUnknown')), '<div class="setup-blockers">');

    expect(blockers).toContain('<div class="reason reason-quiet reason-block"><span class="reason-text">Your bank is not known. Open your bank once in RuneLite.</span>');
  });
});

describe('the wiki\'s examples and inventories', () => {
  it('an example loadout is a panel of its own below, with a tick on what was found', () => {
    const view = setupView('bank');
    const markup = draw(view);
    const example = elementOf(markup, '<div class="doll-col doll-example">');
    const worn = view.result.loadouts[0].worn;

    expect(example).toContain('<div class="setup-sub">Wiki example: Ranged (crossbow)</div>');
    expect(count(example, 'class="doll-slot doll-at-')).toBe(11);
    expect(marksIn(example).filter((mark) => mark === 'found')).toHaveLength(Object.values(worn).filter((entry) => entry.owned).length);
    expect(marksIn(example)).not.toContain('missing');
    // It opens nothing: its slots can take the focus for their cards.
    expect(example).not.toContain('data-action');
    expect(count(example, 'tabindex="0"')).toBe(Object.keys(worn).length);
  });

  it('a wiki example that is the variant takes the place of the panel, with the amount of a stack', () => {
    const view = setupView('example');
    view.result.loadouts[0].worn.ammo.qty = 5000;
    const markup = draw(view);
    const main = elementOf(markup, '<div class="doll-col doll-gear">');

    expect(main).toContain('<div class="setup-sub">Wiki example: Ranged (blowpipe)</div>');
    expect(main).toContain('<span class="doll-qty">5000</span>');
    expect(cardOf(main, 'tip-load0-ammo')).toContain('<span class="tip-qty">× 5,000</span>');
    expect(markup).not.toContain('id="doll-');
  });

  it('the other inventories of the page are drawn as grids below', () => {
    const markup = draw(setupViewFor('zulrah'));
    const extras = elementOf(markup, '<div class="doll-extras">');

    expect(extras).toContain('<div class="setup-sub">Inventories on this wiki page</div>');
    expect(count(extras, '<div class="inv-pack ')).toBe(5);
    expect(extras).toContain('<div class="setup-label">Wiki example: Max Magic &amp; Ranged · Zulrah (max hybrid)</div>');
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
  }
  return found.filter((entry) => entry !== null && entry !== undefined);
}

describe('every setup', () => {
  const views = () => [
    ...SETUP_KINDS.filter((kind) => kind !== 'noData').map((kind) => [kind, setupView(kind)]),
    ['zulrah late', setupViewFor('zulrah', { bank: 'late' })],
    ['yama', setupViewFor('yama')],
    ['kril edge', setupViewFor('kril-tsutsaroth', { bank: 'edge' })],
    ['zulrah recommended', setupViewFor('zulrah', { mode: 'recommended', bank: 'late' })],
  ];
  const allOpen = { expanded: Object.fromEntries([...WORN_SLOTS, 'twoHanded', 'special'].map((slot) => [slot, true])) };

  it('shows only sentences of the catalogue, word for word', () => {
    for (const [name, view] of views()) {
      const known = new Set(reasonsOf(view).map(sentence));
      for (const state of [{}, allOpen]) {
        const shown = sentencesIn(draw(view, state));

        expect(shown.length, name).toBeGreaterThan(0);
        expect(shown.filter((text) => !known.has(text)), name).toEqual([]);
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
      expect(anchors.length, name).toBeGreaterThan(0);
      for (const anchor of anchors) {
        const key = anchor.match(/data-tip="([^"]*)"/)[1];
        // The control: a button, or an element in the order of the focus.
        expect(anchor, `${name} ${key}`).toMatch(new RegExp(`<(?:button type="button" [^>]*|span [^>]*tabindex="0" [^>]*)aria-describedby="${key}"`));
        expect(cardOf(markup, key), `${name} ${key}`).not.toBeNull();
      }
      // Every card is named by an item.
      for (const id of ids.filter((value) => value.startsWith('tip-'))) expect(markup, `${name} ${id}`).toContain(`data-tip="${id}"`);
    }
  });

  it('names only the actions the panel names, and gives each button what it needs', () => {
    const named = views().flatMap(([, view]) => attributes(draw(view, allOpen), 'data-action'));

    expect([...new Set(named)].toSorted()).toEqual(['open-external', 'setup-details', 'setup-inventory', 'setup-mode', 'setup-on-task', 'setup-toggle', 'setup-unusable', 'setup-variant'].filter((name) => named.includes(name)));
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
    expect(draw(setupView('bank'), { now: NOW + 2 * DAY })).toContain('Bank data: Account Data Exporter, 2 d old.');
  });

  it('a pick without a picture shows its initials, never another item', () => {
    const view = setupView('bank');
    view.result.slots.ring.pick = { ...view.result.slots.ring.pick, image: null };
    const ring = slotOf(draw(view), 'ring');

    expect(ring).toContain('<span class="item-icon item-icon-none" role="img" aria-label="Archers ring">AR</span>');
    expect(ring).not.toContain('<img');
    expect(reason('WIKI_TOP')).toBeTruthy();
  });
});
