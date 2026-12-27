import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAllowedExternal } from '../../../src/main/ipc.js';
import { setLive } from '../../../src/renderer/components/liveGear.js';
import { itemIcon } from '../../../src/renderer/components/itemIcon.js';
import { quietReasonLine, reasonLine } from '../../../src/renderer/components/reasonLine.js';
import { FOLDED_NOTES, setupPanel, slotRow, toggleRiskMode, wikiPageUrl } from '../../../src/renderer/components/setupPanel.js';
import { escapeHtml, toString } from '../../../src/renderer/html.js';
import { formatGp } from '../../../src/shared/format.js';
import { WORN_SLOTS } from '../../../src/shared/setup/gearCell.js';
import { reason, reasonSentence } from '../../../src/shared/setup/reasons.js';
// The strip order moved to src/shared (the set alternative plan, task 7), so the engines and the
// panel order setups and set tabs with one function; the panel draws it unchanged.
import { stripOrder } from '../../../src/shared/setup/strip.js';
import {
  DAY,
  HOSTILE,
  HOSTILE_ESCAPED,
  HOUR,
  NOW,
  SETUP_KINDS,
  count,
  fakeContext,
  setupView,
  setupViewFor,
  skillingSetupViewFor,
  slayerSample,
  slayerSetupViewFor,
  wildernessCarryView,
  wildernessSetupViewFor,
} from '../views/samples.js';

const IMAGES = 'https://oldschool.runescape.wiki/images/';
const WIKI = 'https://oldschool.runescape.wiki/w/';
// The actions contract 5.14 gives the panel, the switch "Panel | List" between the setup as the
// wiki draws it and the full list of its slot rows, and the folds (fold.js). The hosting view
// defines the first, renderer/index.js the last. The switch "Wilderness risk mode" of a Wilderness
// setup is the hosting view's too (the Wilderness plan's 5.9).
const ACTIONS = ['setup-mode', 'setup-variant', 'setup-toggle', 'setup-unusable', 'setup-inventory', 'setup-on-task', 'open-external', 'setup-details', 'fold', 'setup-risk'];
const NO_DATA =
  'Setup data from the OSRS Wiki is not available yet. Check the connection, then use Update wiki data under Settings.';
const NO_ITEM_NAMES = 'Item names are not downloaded yet, so this inventory is shown as the wiki writes it.';
const ON_TASK_SWITCH = 'I am on a Slayer task for this boss';
const TO_RECOMMENDED = 'Show the wiki&#39;s recommendation';
const CANT_USE = 'I can&#39;t use this';

// The panel with its switch on "List": the full list of slot rows, which the tests of this file
// read, with its folds open (why the setup is shown, and the setups of "More setups"). The setup
// as the wiki draws it, the panel's default, is read by setupDoll.test.js.
const OPEN = { why: true, setups: true };
const draw = (view, state = {}) => toString(setupPanel(view, { now: NOW, details: true, folds: OPEN, ...state }));
// The notes that say why the setup is shown and where its data comes from are folded under "Why
// this setup" at the foot of the panel; every other note stays above the slots.
const WHY_CODES = ['VARIANT_GENERIC', 'WEAR_NOT_CHECKED', 'BANK_AGE', 'PAGE_STALE'];
const staysAbove = (note) => !WHY_CODES.includes(note.code);
const sentence = (given, now = NOW) => escapeHtml(reasonSentence(given, { now }));
const attributes = (markup, name) => [...markup.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1]);
// What an attribute value says once the page has read it.
const unescaped = (text) => text.replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');

// The slot rows of bank mode, each from its slot name on: `weapon">...`.
function slotRows(markup) {
  const from = markup.indexOf('<div class="setup-slots">');
  if (from === -1) return [];
  const to = markup.indexOf('<div class="setup-block">', from);
  return markup.slice(from, to === -1 ? undefined : to).split('<div class="setup-slot gear-slot" id="setup-slot-').slice(1);
}
const rowOf = (markup, slot) => slotRows(markup).find((row) => row.startsWith(`${slot}"`));

// The setups of the row that picks one and of its list "More setups", each from behind its class
// to its end, in the order they stand in.
const stripButtons = (markup) =>
  markup.split('<button type="button" class="setup-seg setup-pick"').slice(1).map((button) => button.slice(0, button.indexOf('</button>')));
const stripLabels = (markup) => stripButtons(markup).map((button) => button.match(/<span class="setup-pick-label">([^<]*)<\/span>/)[1]);
// The quiet words of a setup: under the pointer in the row, beside its name in the list.
const wordsOf = (button) => button.match(/ title="([^"]*)"/)?.[1] ?? button.match(/<span class="setup-pick-word">([^<]*)<\/span>/)?.[1] ?? '';

// The lists of Recommended mode, each from behind its opening tag on.
const recLists = (markup) => markup.split('<section class="rec-list">').slice(1).map((list) => list.slice(0, list.indexOf('</section>')));
const recListOf = (markup, title) => recLists(markup).find((list) => list.startsWith(`<h4 class="setup-sub">${title}</h4>`));
const altsOf = (slots) => Object.values(slots).flatMap((slot) => slot.rows.flatMap((row) => row.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts))));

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

// The block under one heading: Carry, the example loadouts, the inventory, the other setups.
function blockOf(markup, heading) {
  const block = markup.split('<div class="setup-block">').slice(1).find((part) => part.startsWith(`<div class="setup-sub">${heading}`));
  return block ?? null;
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

const item = (wikiName, id = 1) => ({ wikiName, kind: 'item', id, image: `${wikiName}.png` });

// One alternative of a Recommended row, as the main process sends it.
function alt(wikiName, overrides = {}) {
  return { ref: item(wikiName), owned: false, ownedId: null, ownedName: null, price: null, tradeable: null, notes: [], conditions: [], ...overrides };
}

// The nine setup-level notes, in the order of amendment 16.6.
const ALL_NOTES = () => [
  reason('VARIANT_REQUIRES', { requirement: 'Song of the Elves', status: 'unmet' }),
  reason('ON_TASK', { task: 'Vorkath' }),
  reason('WEAR_NOT_CHECKED'),
  reason('MULTI_STYLE'),
  reason('LABEL_MISMATCH', { label: 'Twisted bow' }),
  reason('DOES_NOT_STACK', { a: 'Salve amulet(ei)', b: 'Slayer helmet (i)' }),
  reason('BANK_AGE', { source: 'exporter', at: NOW - 3 * HOUR }),
  reason('CROSSCHECK_MISMATCH'),
  reason('PAGE_STALE', { at: NOW - 9 * DAY }),
];

// A summary of the variant strip, as stripOrder reads it.
const summary = (id, overrides = {}) => ({
  id, page: 'Page', kind: 'table', label: id, tabLabel: id, style: null, special: false, requires: [],
  coverage: null, filled: null, listed: null, weapon: null, isDefault: false, ...overrides,
});

describe('stripOrder', () => {
  const unmet = [{ text: 'Song of the Elves', status: 'unmet' }];

  it('plain variants, then special-purpose, then failed requirement, then examples, each in wiki order', () => {
    const variants = deepFreeze([
      summary('A', { special: true }),
      summary('B'),
      summary('C', { requires: unmet }),
      summary('D', { kind: 'example' }),
      summary('E'),
      summary('F', { special: true, requires: unmet }),
    ]);
    const ordered = stripOrder(variants);

    expect(ordered.map((variant) => variant.id)).toEqual(['B', 'E', 'A', 'C', 'F', 'D']);
    // The same summaries in a new list; the list it was given is as it was.
    expect(ordered).not.toBe(variants);
    expect(ordered[0]).toBe(variants[1]);
    expect(variants.map((variant) => variant.id)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
  });

  it('a table that lists only a part of a setup comes after every whole table and before the examples', () => {
    const ordered = stripOrder([
      summary('Tekton', { partial: true }),
      summary('Melee'),
      summary('Example', { kind: 'example' }),
      summary('Olm', { partial: true, special: true }),
      summary('Barrage', { requires: unmet }),
      summary('Speedrun', { special: true }),
      summary('Ranged', { partial: false }),
    ]);

    expect(ordered.map((variant) => variant.id)).toEqual(['Melee', 'Ranged', 'Speedrun', 'Barrage', 'Tekton', 'Olm', 'Example']);
  });

  it('a variant with an unknown requirement keeps its place among the plain ones', () => {
    const unknown = [{ text: 'Song of the Elves', status: 'unknown' }];
    const ordered = stripOrder([summary('A', { special: true }), summary('B'), summary('C', { requires: unknown }), summary('D')]);

    expect(ordered.map((variant) => variant.id)).toEqual(['B', 'C', 'D', 'A']);
  });

  it('puts an example last whatever else is said of it', () => {
    const ordered = stripOrder([
      summary('A', { kind: 'example', special: true }),
      summary('B', { kind: 'example', requires: unmet }),
      summary('C', { requires: [{ text: 'A', status: 'met' }, ...unmet] }),
      summary('D', { special: true }),
    ]);

    expect(ordered.map((variant) => variant.id)).toEqual(['D', 'C', 'A', 'B']);
  });

  it.each([[null], [undefined], ['variants'], [{}]])('is empty for %j', (variants) => {
    expect(stripOrder(variants)).toEqual([]);
  });
});

describe('wikiPageUrl', () => {
  it('is the address of the page, with underscores for spaces', () => {
    expect(wikiPageUrl('Vorkath/Strategies')).toBe(`${WIKI}Vorkath/Strategies`);
    expect(wikiPageUrl('Chambers of Xeric/Challenge Mode/Strategies')).toBe(`${WIKI}Chambers_of_Xeric/Challenge_Mode/Strategies`);
    expect(wikiPageUrl("K'ril Tsutsaroth/Strategies")).toBe(`${WIKI}K'ril_Tsutsaroth/Strategies`);
  });

  it('encodes what could end the path or leave the wiki', () => {
    expect(wikiPageUrl('Guide:Bossing Ladder?action=edit#top')).toBe(`${WIKI}Guide%3ABossing_Ladder%3Faction%3Dedit%23top`);
    expect(wikiPageUrl(HOSTILE)).toBe(`${WIKI}%22%3E%3Cimg_src%3Dx_onerror%3Dalert(1)%3E`);
    for (const title of ['Vorkath/Strategies', HOSTILE, '//evil.example/x', '../../x', '@evil.example', 'a\\b']) {
      expect(isAllowedExternal(wikiPageUrl(title)), title).toBe(true);
      expect(new URL(wikiPageUrl(title)).hostname).toBe('oldschool.runescape.wiki');
    }
  });

  it.each([[null], [undefined], [''], [42]])('is null for %j', (title) => {
    expect(wikiPageUrl(title)).toBeNull();
  });
});

describe('setupPanel (bank)', () => {
  it('eleven slot rows in slot order', () => {
    const markup = draw(setupView('bank'));
    const rows = slotRows(markup);

    expect(rows.map((row) => row.slice(0, row.indexOf('"')))).toEqual([...WORN_SLOTS]);
    // The picks of the bank `mid` for Vorkath "Ranged".
    expect(rowOf(markup, 'weapon')).toContain('<div class="setup-slot-name">Weapon</div>');
    expect(rowOf(markup, 'weapon')).toContain(`<img class="item-icon" src="${IMAGES}Rune_crossbow.png" alt="Rune crossbow"`);
    expect(rowOf(markup, 'weapon')).toContain('<div class="setup-slot-item">Rune crossbow</div>');
    expect(rowOf(markup, 'shield')).toContain('<div class="setup-slot-item">Anti-dragon shield</div>');
    expect(rowOf(markup, 'ammo')).toContain('<div class="setup-slot-name">Ammunition</div>');
    expect(rowOf(markup, 'ammo')).toContain('<div class="setup-slot-item">Ruby bolts (e)</div>');
  });

  it('each row shows exactly one primary reason sentence', () => {
    const view = setupView('bank');
    const markup = draw(view);

    for (const slot of WORN_SLOTS) {
      const row = rowOf(markup, slot);
      const { reason: primary, warnings } = view.result.slots[slot];

      expect(count(row, sentence(primary)), slot).toBe(1);
      // Nothing else is on a row that is not expanded but its warnings.
      expect(count(row, '<div class="reason '), slot).toBe(1 + warnings.length);
      for (const warning of warnings) expect(row.indexOf(sentence(warning)), slot).toBeGreaterThan(row.indexOf(sentence(primary)));
    }
    // Three of them word for word, as the sample's own reasons say them: the Rune crossbow stands
    // in row 5 of the weapon list, the Salve amulet(ei) in the only row of the neck list, and the
    // Helm of Neitiznot on no row of the head list: no helm the setup can use has higher defences.
    expect(rowOf(markup, 'weapon')).toContain(
      'Wiki choice 5 of 5 for this slot. Not found in your synced bank: Dragon hunter crossbow, Bow of Faerdhinen.',
    );
    expect(rowOf(markup, 'neck')).toContain('The wiki&#39;s first choice for this slot.');
    expect(rowOf(markup, 'head')).toContain(
      'Not on the wiki&#39;s list for this setup. Highest total defence bonus among the items found in your synced bank that this setup can use (127).',
    );
  });

  it('warnings are visible without expanding', () => {
    const view = setupView('bank');
    view.result.slots.ammo.warnings = [reason('AMMO_TIER_UNVERIFIED', { ammo: 'Ruby bolts (e)', weapon: 'Rune crossbow' })];
    const row = rowOf(draw(view), 'ammo');

    expect(row).toContain(
      '<div class="reason reason-warn"><span class="reason-text">GearScape has not checked that Rune crossbow can fire Ruby bolts (e).</span>',
    );
    // Its details are not: they are behind the button.
    expect(row).not.toContain('Wiki note:');
    expect(row).toContain('data-action="setup-toggle" data-slot="ammo" aria-expanded="false"');
    expect(row).not.toContain('setup-slot-more');
  });

  it(`an expanded row shows details, at most three passed-over items, the alternative and the "I can't use this" button`, () => {
    const view = setupView('bank');
    const { weapon } = view.result.slots;
    weapon.details = [reason('NOTE_WIKI', { text: 'Bring a second weapon.' })];
    weapon.switches = [{ ref: item('Dragon dart', 11230), owned: false }, { ref: item('Toxic blowpipe', 12926), owned: true }];
    // The mid bank's Anti-dragon shield is locked in against Vorkath's dragonfire, so its
    // blowpipe is passed over for taking both hands and is no alternative. One is written in
    // here, as the main process sends it for a weapon the label does not ask for.
    expect(weapon.alternative).toBeNull();
    weapon.alternative = { pick: { ...weapon.pick, name: 'Dragon crossbow', wikiRow: 4 }, reason: reason('ALTERNATIVE', { item: 'Dragon crossbow', kind: 'notLabel', row: 4, of: 5 }) };
    // Five were passed over; the main process sends three, and the row shows no more than that.
    weapon.skipped.push(
      { ref: item('Armadyl crossbow'), reason: reason('NOT_FOUND', { item: 'Armadyl crossbow' }) },
      { ref: item('Dragon crossbow'), reason: reason('NOT_FOUND', { item: 'Dragon crossbow' }) },
    );
    const markup = draw(view, { expanded: { weapon: true } });
    const row = rowOf(markup, 'weapon');
    const at = (text) => row.indexOf(text);

    expect(row).toContain('data-action="setup-toggle" data-slot="weapon" aria-expanded="true"');
    // In this order: details, passed over, the alternative, switch items, the button.
    expect(at('Wiki note: Bring a second weapon.')).toBeGreaterThan(at('<div class="setup-slot-more">'));
    expect(at('Dragon hunter crossbow: not found in your synced bank.')).toBeGreaterThan(at('Wiki note: Bring a second weapon.'));
    expect(at('Toxic blowpipe: two-handed, and Anti-dragon shield is needed against dragonfire.')).toBeGreaterThan(at('Dragon hunter crossbow: not found in your synced bank.'));
    expect(at('Bow of Faerdhinen: not found in your synced bank.')).toBeGreaterThan(at('Toxic blowpipe: two-handed, and Anti-dragon shield is needed against dragonfire.'));
    expect(at('Alternative: Dragon crossbow (not what this setup is written for), wiki choice 4 of 5.')).toBeGreaterThan(at('Bow of Faerdhinen: not found in your synced bank.'));
    expect(at('<span class="setup-item-name">Dragon dart</span>')).toBeGreaterThan(at('Alternative: Dragon crossbow'));
    expect(at('data-action="setup-unusable"')).toBeGreaterThan(at('<span class="setup-item-name">Dragon dart</span>'));
    expect(row).not.toContain('Armadyl crossbow');
    expect(row).not.toContain('Dragon crossbow:');

    // The button marks the copy that was found, by its id.
    expect(row).toContain(`<button type="button" class="btn btn-sm" data-action="setup-unusable" data-item="9185">${CANT_USE}</button>`);
    // A switch item that was found carries a tick, one that was not carries none.
    expect(row).toMatch(/<span class="setup-item-name">Toxic blowpipe<\/span><span class="tick" role="img" aria-label="found">/);
    expect(row).not.toMatch(/<span class="setup-item-name">Dragon dart<\/span><span class="tick"/);

    // The other rows stay as they were.
    expect(count(markup, '<div class="setup-slot-more">')).toBe(1);
    expect(count(markup, 'data-action="setup-unusable"')).toBe(1);
  });

  it('shows the real details and switch items of a pick', () => {
    const row = rowOf(draw(setupView('bank'), { expanded: { ammo: true } }), 'ammo');

    expect(row).toContain('Wiki note: Use until 250-300 HP (33-40%).');
    expect(row).toContain('Ruby dragon bolts (e): Rune crossbow cannot use it.');
    expect(row).toContain('<span class="setup-item-name">Diamond bolts (e)</span><span class="tick" role="img" aria-label="found">');
    expect(row).toContain('data-action="setup-unusable" data-item="9242"');
  });

  it(`an empty slot has no "I can't use this" button`, () => {
    // Tumeken's shadow is two-handed, so the bank `late` wears no shield at Zulrah.
    const view = setupViewFor('zulrah', { bank: 'late' });
    const markup = draw(view, { expanded: { weapon: true, shield: true } });
    const shield = rowOf(markup, 'shield');

    expect(view.result.slots.shield.pick).toBeNull();
    expect(shield).toContain('<div class="setup-slot-item setup-slot-empty">Empty</div>');
    expect(shield).toContain('Empty: Tumeken&#39;s shadow is two-handed.');
    expect(shield).toContain('aria-expanded="true"');
    expect(shield).not.toContain('setup-unusable');
    expect(shield).not.toContain('<img');
    expect(rowOf(markup, 'weapon')).toContain('data-action="setup-unusable"');
  });

  it('"Carry" lists the special-attack weapons', () => {
    const view = setupView('bank');
    const carry = blockOf(draw(view), 'Carry');

    expect(view.result.special.map((entry) => entry.ref.wikiName)).toEqual(['Toxic blowpipe']);
    expect(carry).toContain(`<img class="item-icon" src="${IMAGES}Toxic_blowpipe.png" alt="Toxic blowpipe"`);
    expect(carry).toContain('<span class="setup-item-name">Toxic blowpipe</span>');
    // Nothing is carried where nothing was picked.
    expect(blockOf(draw(setupView('recommended')), 'Carry')).toBeNull();
    expect(blockOf(draw(setupView('asked')), 'Carry')).toBeNull();
    // Recommended picks nothing, whatever the result holds.
    const recommended = setupView('recommended');
    recommended.result.special = view.result.special;
    expect(blockOf(draw(recommended), 'Carry')).toBeNull();
  });

  it('draws one row by itself', () => {
    const { weapon } = setupView('bank').result.slots;
    const row = toString(slotRow('weapon', weapon, { now: NOW }));

    expect(row).toMatch(/^<div class="setup-slot gear-slot" id="setup-slot-weapon">/);
    expect(row).toContain('Rune crossbow');
    expect(row).not.toContain('setup-slot-more');
    expect(toString(slotRow('weapon', weapon, { now: NOW, expanded: { weapon: true } }))).toContain('setup-slot-more');
    expect(toString(slotRow('weapon', null, { now: NOW }))).toBe('');
  });

  it.each([[{ weapon: 'true' }], [{ weapon: 1 }], ['weapon'], [null]])('expands a row only for expanded[slot] === true: %j', (expanded) => {
    expect(draw(setupView('bank'), { expanded })).not.toContain('setup-slot-more');
  });
});

describe('setupPanel', () => {
  it('the mode switch marks the current mode', () => {
    const pressed = (kind) => [...draw(setupView(kind)).matchAll(
      /<button type="button" class="setup-seg" id="setup-mode-(?:bank|recommended)" data-action="setup-mode" data-mode="(bank|recommended)" aria-pressed="(true|false)">([^<]*)<\/button>/g,
    )].map(([, mode, isPressed, label]) => [mode, isPressed, label]);

    expect(pressed('bank')).toEqual([['bank', 'true', 'From my bank'], ['recommended', 'false', 'Recommended (wiki)']]);
    expect(pressed('recommended')).toEqual([['bank', 'false', 'From my bank'], ['recommended', 'true', 'Recommended (wiki)']]);
    // The mode switch is there when nothing else is.
    expect(pressed('noData')).toEqual([['bank', 'true', 'From my bank'], ['recommended', 'false', 'Recommended (wiki)']]);
  });

  it('the row that picks a setup shows each by its name and how much of it the bank fills, and says what the badges said in quiet words', () => {
    const view = setupView('bank');
    const [ranged, melee, blowpipe] = view.variants;
    melee.special = true;
    view.variants.push({
      ...structuredClone(melee),
      id: 'Vorkath/Strategies#g9',
      label: 'Crystal',
      style: 'Crystal',
      special: false,
      requires: [{ text: 'Song of the Elves', status: 'unmet' }, { text: 'the Hard Desert Diary', status: 'unknown' }, { text: 'Slayer 80', status: 'met' }],
    });
    const buttons = Object.fromEntries(stripButtons(draw(view)).map((button) => [button.match(/data-variant="([^"]*)"/)[1], button]));

    expect(Object.keys(buttons)).toHaveLength(4);
    // The style where it says more than the label under the pointer; "default" in sight.
    expect(wordsOf(buttons[ranged.id])).toBe('Ranged (crossbow)');
    expect(buttons[ranged.id].endsWith('<span class="setup-pick-cover">9/11</span><span class="setup-pick-default">default</span>')).toBe(true);
    expect(wordsOf(buttons[melee.id])).toBe('special purpose');
    expect(wordsOf(buttons[blowpipe.id])).toContain('wiki example');
    // Only what the account is known to lack: not what is met, and not what is not known.
    expect(buttons['Vorkath/Strategies#g9']).toContain('<span class="setup-pick-need">needs Song of the Elves</span>');
    expect(count(buttons['Vorkath/Strategies#g9'], 'setup-pick-need')).toBe(1);
    expect(wordsOf(buttons['Vorkath/Strategies#g9'])).toBe('');
    // No badge is drawn: the words are quiet.
    for (const button of Object.values(buttons)) expect(button).not.toContain('class="badge');

    // A table that lists one weapon for one part of the fight is a part of a setup.
    view.variants.push({ ...structuredClone(melee), id: 'Vorkath/Strategies#g8', label: 'Acid phase', style: null, special: false, partial: true, filled: 1, listed: 1 });
    const withPart = stripButtons(draw(view));
    expect(wordsOf(withPart.find((button) => button.includes('data-variant="Vorkath/Strategies#g8"')))).toBe('part of a setup');
    view.variants.pop();

    // The label, and the coverage where it is known: 8 of the 11 slots the table lists are filled
    // from its lists; head, feet and ring are fills.
    expect(ranged).toMatchObject({ filled: 9, listed: 11 });
    expect(buttons[ranged.id]).toContain('<span class="setup-pick-label">Ranged</span><span class="setup-pick-cover">9/11</span>');
    expect(buttons[melee.id]).toContain('<span class="setup-pick-label">Melee</span>');
    expect(buttons[blowpipe.id]).not.toContain('setup-pick-cover');

    // The one on screen is pressed, and every button names its variant.
    expect(buttons[ranged.id]).toMatch(/^ id="setup-pick-0" data-action="setup-variant" data-variant="Vorkath\/Strategies#g0" aria-pressed="true"/);
    expect(buttons[melee.id]).toMatch(/^ id="setup-pick-\d+" data-action="setup-variant" data-variant="Vorkath\/Strategies#g1" aria-pressed="false"/);
  });

  it('offers the special-purpose tables, the parts of a setup and the wiki examples behind "More setups"', () => {
    const view = setupViewFor('zulrah');
    const closed = draw(view, { folds: {} });
    const picker = closed.slice(closed.indexOf('<div class="setup-picker">'), closed.indexOf('<div class="setup-slots">'));

    // Closed: the whole gear tables in the row, and the control that counts the rest.
    expect(stripLabels(picker)).toEqual(['Magic', 'Ranged', 'Melee']);
    expect(picker).toContain('<button type="button" class="fold-toggle setup-more-toggle" id="fold-setups" data-action="fold" data-fold="setups" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>More setups (6)</button>');
    expect(picker).not.toContain('setup-more-list');
    // Open: the rest in a list below the row, each with its quiet words beside its name.
    const open = draw(view);
    expect(open).toContain('data-fold="setups" aria-expanded="true">');
    const list = open.slice(open.indexOf('<div class="setup-more-list" role="group" aria-label="More setups">'), open.indexOf('<div class="setup-slots">'));
    expect(stripLabels(list)).toEqual(['Magic (Diary kill)', 'Max Magic &amp; Ranged', 'Void Mage and Ranged', 'Magic Only', 'Ranged Only', 'Melee Only']);
    expect(list).toContain('<span class="setup-pick-word">special purpose</span>');

    // A setup of the rest that is on screen stands in the row while the list is closed, pressed.
    const chosen = setupViewFor('zulrah', { variant: 'Magic Only' });
    const row = draw(chosen, { folds: {} });
    expect(stripLabels(row.slice(0, row.indexOf('More setups')))).toEqual(['Magic', 'Ranged', 'Melee', 'Magic Only']);
    expect(row).toMatch(/aria-pressed="true" title="[^"]*"><span class="setup-pick-label">Magic Only<\/span>/);
    // A page without such setups has no control for them.
    expect(draw(setupView('bank'), { folds: {} })).toContain('More setups (1)');
    const plain = setupView('bank');
    plain.variants = plain.variants.filter((variant) => variant.kind !== 'example');
    expect(draw(plain)).not.toContain('More setups');
  });

  it('marks as default the variant that opens by itself, in sight, also while another one is on screen', () => {
    const DEFAULT = '<span class="setup-pick-default">default</span>';
    const buttons = stripButtons(draw(setupView('asked'), { folds: {} }));

    expect(buttons[0]).toContain('aria-pressed="false"');
    expect(buttons[0]).toContain(DEFAULT);
    expect(wordsOf(buttons[0])).not.toContain('default');
    expect(buttons[1]).toContain('aria-pressed="true"');
    expect(buttons[1]).not.toContain('default');
    expect(count(stripButtons(draw(setupView('asked'), { folds: {} })).join(''), DEFAULT)).toBe(1);
    // In the list of "More setups" the word stands among the others beside the name.
    const zulrah = setupViewFor('zulrah');
    const listed = draw(zulrah).slice(draw(zulrah).indexOf('<div class="setup-more-list"'));
    expect(listed).not.toContain(DEFAULT);
  });

  it('shows no coverage while the bank is unknown', () => {
    for (const button of stripButtons(draw(setupView('bankUnknown')))) expect(button).not.toContain('setup-pick-cover');
  });

  it('the strip follows stripOrder', () => {
    const view = setupViewFor('zulrah');
    const expected = [
      'Magic', 'Ranged', 'Melee',
      'Magic (Diary kill)',
      'Max Magic &amp; Ranged', 'Void Mage and Ranged', 'Magic Only', 'Ranged Only', 'Melee Only',
    ];

    expect(stripLabels(draw(view))).toEqual(expected);
    expect(wordsOf(stripButtons(draw(view))[3])).toBe('special purpose');

    // The wiki's order turned around: the groups stay where they are, each in the new order.
    view.variants.reverse();
    expect(stripLabels(draw(view))).toEqual([
      'Melee', 'Ranged', 'Magic',
      'Magic (Diary kill)',
      'Melee Only', 'Ranged Only', 'Magic Only', 'Void Mage and Ranged', 'Max Magic &amp; Ranged',
    ]);
    expect(stripLabels(draw(view))).toEqual(stripOrder(view.variants).map((variant) => escapeHtml(variant.label)));
  });

  it('bank unknown shows BANK_UNKNOWN and the button to the wiki\'s recommendation', () => {
    const markup = draw(setupView('bankUnknown'));

    expect(markup).toContain(
      '<div class="reason reason-block"><span class="reason-text">Your bank is not known. Open your bank once in RuneLite.</span>',
    );
    expect(markup).toContain(`<button type="button" class="btn btn-sm" data-action="setup-mode" data-mode="recommended">${TO_RECOMMENDED}</button>`);
    // R6: no slot is shown as empty, nothing as not found, and nothing has a price.
    expect(slotRows(markup)).toEqual([]);
    expect(markup).not.toContain('Empty');
    expect(markup).not.toMatch(/not found|synced bank|about \d/i);
    expect(markup).not.toMatch(/class="tick"|inv-mark/);
    // "From my bank" shows what the synced bank holds, and nothing is known to be held: neither
    // the wiki's example nor its inventory is drawn (amendment 10.6). The button leads to them.
    expect(blockOf(markup, 'Wiki example')).toBeNull();
    expect(blockOf(markup, 'Inventory')).toBeNull();
    expect(markup).not.toContain('Recommended (wiki)”');
    // Recommended shows them as the wiki writes them.
    const recommended = draw(setupView('bankUnknownRecommended'));
    expect(blockOf(recommended, 'Wiki example')).toContain('Dragon hunter crossbow');
    expect(count(blockOf(recommended, 'Inventory'), '<div class="inv-cell')).toBe(28);
  });

  it('in Recommended an unknown bank is a note, and nothing is ticked or priced', () => {
    const markup = draw(setupView('bankUnknownRecommended'));

    expect(markup).toContain('Your bank is not known. Open your bank once in RuneLite.');
    expect(markup).not.toContain(TO_RECOMMENDED);
    // The twelve lists of the table: eleven worn slots and the special-attack weapons.
    expect(recLists(markup)).toHaveLength(12);
    expect(markup).not.toMatch(/rec-alt-owned|class="tick"|inv-mark|rec-row-first/);
    expect(markup).not.toMatch(/about \d/);
  });

  it('no variant line when there is no variant reason', () => {
    for (const kind of ['bankUnknown', 'bankUnknownRecommended', 'asked', 'example']) {
      const markup = draw(setupView(kind));

      expect(markup, kind).not.toContain('Shown first because');
      expect(markup, kind).not.toContain('You chose this setup');
    }
    // Vorkath's "Ranged" for the mid bank. It fits the bank better than "Melee" does, whose
    // shield slot holds the Anti-dragon shield that is locked in against dragonfire and that
    // its own list does not name.
    expect(draw(setupView('bank'))).toContain(
      'Shown first because it fits your synced bank best: 9 of 11 slots are filled from the wiki&#39;s list.',
    );
    // The stored choice has a line of its own.
    expect(draw(setupViewFor('vorkath', { choice: 'Melee' }))).toContain('You chose this setup last time.');
  });

  it('folds under "Why this setup" only the notes that say why the setup is shown and where its data comes from', () => {
    // And those of a set tab that say what it is and what the wiki says of its set (the set
    // alternative plan, 5.6; "setupPanel (set tabs)" below).
    expect(FOLDED_NOTES).toEqual([...WHY_CODES, 'SET_TAB', 'SWITCHES_TAB', 'SET_EFFECT', 'SWITCH_MISSING', 'VOID_NOT_LISTED', 'INV_FREE']);
    // Every note of a setup, with the severity the catalogue gives it, where the panel puts it.
    // The switch of Vorkath's table is not drawn: the task line stands with the others above.
    const notes = [
      ...ALL_NOTES(),
      reason('VARIANT_GENERIC', { task: 'Cave horrors' }),
      reason('TASK_ATTRIBUTE', { attr: 'a dragon' }),
      reason('REQUIRED_NOTE', { against: 'Vorkath', anyOf: ['Anti-dragon shield'], strength: 'recommended', conditional: false }),
      reason('ON_TASK_UNKNOWN'),
      reason('WILDERNESS_TASK', { master: 'Krystilia' }),
      reason('TASK_ONLY'),
      reason('TASK_FOR', { task: 'Cave horrors' }),
    ];
    const view = setupView('bank');
    view.result.notes = notes;
    const markup = draw(view, { folds: { why: true } });
    const fold = markup.indexOf('<div class="fold setup-why">');
    const placeOf = (note) => {
      const at = markup.indexOf(sentence(note));
      expect(at, note.code).not.toBe(-1);
      return at > fold ? 'why' : 'above';
    };
    expect(Object.fromEntries(notes.map((note) => [note.code, placeOf(note)]))).toEqual({
      VARIANT_REQUIRES: 'above',
      ON_TASK: 'above',
      WEAR_NOT_CHECKED: 'why',
      MULTI_STYLE: 'above',
      LABEL_MISMATCH: 'above',
      DOES_NOT_STACK: 'above',
      BANK_AGE: 'why',
      CROSSCHECK_MISMATCH: 'above',
      PAGE_STALE: 'why',
      VARIANT_GENERIC: 'why',
      TASK_ATTRIBUTE: 'above',
      REQUIRED_NOTE: 'above',
      ON_TASK_UNKNOWN: 'above',
      WILDERNESS_TASK: 'above',
      TASK_ONLY: 'above',
      TASK_FOR: 'above',
    });
    // Closed, the fold holds them out of sight; what stays above is there all the same.
    const closed = draw(view, { folds: {} });
    for (const note of notes) expect(closed.includes(sentence(note)), note.code).toBe(staysAbove(note));
    // The variant reason and the source line are folded with them.
    expect(closed).not.toContain('Shown first because');
  });

  it('the notes are shown in the order they come in: those that change how the setup is read above the slots, the rest under "Why this setup"', () => {
    const drawWith = (notes) => {
      const view = setupView('bank');
      view.result.notes = notes;
      return draw(view, { onTask: true });
    };
    // Where each note of the order of 16.6 stands in a piece of markup.
    const places = (markup, notes) => notes.map((note) => markup.indexOf(sentence(note)));
    const ascending = (list) => list.every((value, i) => value !== -1 && (i === 0 || list[i - 1] < value));
    const above = ALL_NOTES().filter(staysAbove);
    const why = ALL_NOTES().filter((note) => !staysAbove(note));
    expect(above.map((note) => note.code)).toEqual(['VARIANT_REQUIRES', 'ON_TASK', 'MULTI_STYLE', 'LABEL_MISMATCH', 'DOES_NOT_STACK', 'CROSSCHECK_MISMATCH']);
    expect(why.map((note) => note.code)).toEqual(['WEAR_NOT_CHECKED', 'BANK_AGE', 'PAGE_STALE']);

    const inOrder = drawWith(ALL_NOTES());
    const slots = inOrder.indexOf('<div class="setup-slots">');
    const fold = inOrder.indexOf('<div class="fold setup-why">');
    expect(ascending(places(inOrder, above))).toBe(true);
    expect(ascending(places(inOrder, why))).toBe(true);
    expect(Math.max(...places(inOrder, above))).toBeLessThan(slots);
    expect(Math.min(...places(inOrder, why))).toBeGreaterThan(fold);
    // The variant reason stands first under "Why this setup", whatever the notes are.
    expect(inOrder.indexOf('Shown first because')).toBeGreaterThan(fold);
    expect(inOrder.indexOf('Shown first because')).toBeLessThan(places(inOrder, why)[0]);

    // The panel sorts nothing: the same notes the other way round are shown the other way round.
    const reversed = drawWith(ALL_NOTES().reverse());
    expect(ascending(places(reversed, above).reverse())).toBe(true);
    expect(ascending(places(reversed, why).reverse())).toBe(true);
    expect(reversed.indexOf('Shown first because')).toBeLessThan(Math.min(...places(reversed, why)));
  });

  it('a file-dated bank gets the catalogue sentence for it, and the panel draws no chip', () => {
    const fileDated = draw(setupView('fileDatedBank'));
    const captured = draw(setupView('bank'));
    const changed = 'Bank data: Quest Helper (last logout), last changed 3 h ago.';

    expect(fileDated).toContain(changed);
    expect(fileDated).not.toContain(' old.');
    expect(fileDated).not.toContain('class="chip');
    // It stands where the age stands: behind the other notes, before the source line.
    expect(fileDated.indexOf(changed)).toBeGreaterThan(fileDated.indexOf('Level and quest requirements for wearing'));
    expect(fileDated.indexOf(changed)).toBeLessThan(fileDated.indexOf('From the wiki page'));

    expect(captured).toContain('Bank data: Account Data Exporter, 3 h old.');
    expect(captured).not.toContain('last changed');
    expect(captured).not.toContain('class="chip');

    // The sentence measures against the time the panel is given.
    expect(draw(setupView('fileDatedBank'), { now: NOW + 2 * DAY })).toContain('Bank data: Quest Helper (last logout), last changed 2 d ago.');
  });

  it('says nothing about the age of a bank that is not known', () => {
    const unknown = setupView('bankUnknown');
    unknown.result.context.bankSource = 'questhelper';

    expect(draw(unknown)).not.toContain('class="chip');
    expect(draw(unknown)).not.toContain('Bank data:');
  });

  it('missing datasets are named above a setup that was still built', () => {
    const markup = draw(setupView('noItemIndex'));
    const notice = '<div class="note-box">Some wiki data is not downloaded yet: Item names. Parts of this setup are shown as the wiki writes them.</div>';

    expect(markup).toContain(notice);
    expect(markup.indexOf(notice)).toBeLessThan(markup.indexOf('<div class="setup-slots">'));
    expect(slotRows(markup)).toHaveLength(11);
    // The inventory says why it carries no marks.
    expect(markup).toContain(NO_ITEM_NAMES);
    expect(draw(setupView('bank'))).not.toContain('not downloaded yet');

    // Every missing dataset by the name the Settings view gives it; one without a name by its own.
    const several = setupView('bank');
    several.missing = ['item-index', 'prices', 'slayer-tasks', 'training-guides'];
    expect(draw(several)).toContain('Some wiki data is not downloaded yet: Item names, Grand Exchange prices, Slayer task pages, training-guides. Parts of');
  });

  it('the on-task switch is drawn only where it switches something', () => {
    const view = setupViewFor('zulrah');
    // Zulrah can be a Slayer task and its tables list a Slayer helmet (i).
    expect(view.taskSwitch).toBe(true);
    expect(count(draw(view), 'setup-on-task')).toBe(1);
    // Vorkath can be one too, but its tables list nothing that works on a task alone.
    expect(setupView('bank').taskSwitch).toBe(false);
    expect(draw(setupView('bank'))).not.toContain('setup-on-task');

    // A boss that can be no task, or a table that lists nothing for a task: no switch.
    for (const value of [false, undefined, null, 'true', 1]) {
      expect(count(draw({ ...view, taskSwitch: value }), 'setup-on-task'), String(value)).toBe(0);
    }
    // Chambers of Xeric is never a Slayer task.
    expect(setupViewFor('chambers-of-xeric').taskSwitch).toBe(false);
    expect(draw(setupViewFor('chambers-of-xeric'))).not.toContain('setup-on-task');
    // An example loadout has no lists, so nothing in it depends on a task.
    expect(setupView('example').taskSwitch).toBe(false);
  });

  it('the on-task switch appears while the account is not on task, in the line of controls after the mode, with its line beside it', () => {
    const button = (pressed) => `<button type="button" class="setup-seg" id="setup-task-switch" data-action="setup-on-task" aria-pressed="${pressed}">${ON_TASK_SWITCH}</button>`;
    const controlsOf = (markup) => markup.slice(markup.indexOf('<div class="setup-controls">'), markup.indexOf('<span class="setup-controls-end">'));
    // The switch and what stands beside it.
    const switchOf = (markup) => markup.slice(markup.indexOf('<span class="setup-task">'), markup.indexOf('<span class="setup-controls-end">'));
    const UNKNOWN = 'Your Slayer task is not known, so task-only items are left out.';
    const ON = 'You are on a Zulrah task, so task-only items are included.';

    // On another task, and where the task is not known: the switch, off.
    for (const markup of [draw(setupViewFor('zulrah')), draw(setupViewFor('zulrah', { onTask: 'unknown' }))]) {
      expect(controlsOf(markup)).toContain(button('false'));
      expect(controlsOf(markup).indexOf(button('false'))).toBeGreaterThan(controlsOf(markup).indexOf('data-mode="recommended"'));
      expect(count(markup, 'setup-on-task')).toBe(1);
    }
    // The line that says the task is not known stands beside the switch, which answers it, and
    // only there.
    const unknown = draw(setupViewFor('zulrah', { onTask: 'unknown' }), { folds: {} });
    expect(switchOf(unknown)).toContain(UNKNOWN);
    expect(count(unknown, UNKNOWN)).toBe(1);

    // Switched on: it stays, pressed, and the line that says what it did stands beside it, also
    // while "Why this setup" is closed.
    const on = draw(setupViewFor('zulrah', { onTask: true }), { onTask: true, folds: {} });
    expect(controlsOf(on)).toContain(button('true'));
    expect(switchOf(on)).toContain(ON);
    expect(count(on, ON)).toBe(1);

    // On a task of its own the account needs no switch, and the line stands above the slots.
    const own = draw(setupViewFor('zulrah', { onTask: true }), { folds: {} });
    expect(own).toContain(ON);
    expect(own.indexOf(ON)).toBeLessThan(own.indexOf('<div class="setup-slots">'));
    expect(draw(setupViewFor('zulrah', { onTask: true }))).not.toContain('setup-on-task');
  });

  it('a boss that is only fought on a Slayer task has no switch, and one quiet line above the slots says why', () => {
    const LINE = 'Only fought on a Slayer task, so this setup is for a task.';
    // The sample account is on an Abyssal demons task (false: the switch is off), or has no Slayer section.
    for (const mode of ['bank', 'recommended']) {
      for (const onTask of [false, 'unknown']) {
        const view = setupViewFor('abyssal-sire', { mode, onTask });
        expect(view.taskSwitch).toBe(false);
        expect(view.result.context).toMatchObject({ onTask: true, ...(onTask === false ? {} : { ownTask: 'unknown' }) });
        for (const state of [{}, { onTask: true }]) {
          const markup = draw(view, { ...state, folds: {} });
          const where = `${mode}, ${onTask}`;
          expect(markup, where).not.toContain('setup-on-task');
          expect(markup, where).not.toContain(ON_TASK_SWITCH);
          expect(count(markup, LINE), where).toBe(1);
          expect(markup.indexOf(LINE), where).toBeGreaterThan(markup.indexOf('<div class="setup-notes">'));
          expect(markup.indexOf(LINE), where).toBeLessThan(markup.indexOf('setup-why'));
          // Nothing else on the page speaks of the task the account is on.
          expect(markup, where).not.toMatch(/only works on a|You are on a|Your Slayer task is not known|on task: no/);
        }
      }
    }
    // The helmet the bank holds is worn for it, also by the account whose task is not known.
    expect(setupViewFor('abyssal-sire', { onTask: 'unknown' }).result.slots.head.pick.name).toBe('Slayer helmet (i)');
  });

  it.each([[{ vorkath: true }], ['true'], [1], [[]], [false], [undefined]])('the on-task switch is pressed only for state.onTask === true: %j', (onTask) => {
    const markup = draw(setupViewFor('zulrah'), { onTask });

    expect(markup).toContain('data-action="setup-on-task" aria-pressed="false"');
    expect(markup).not.toContain('data-action="setup-on-task" aria-pressed="true"');
  });

  it('the source line opens the wiki page', () => {
    const markup = draw(setupView('bank'));
    // The page of the samples was read three hours before NOW: 2026-10-12, 15:00 UTC.
    const line = `<button type="button" class="link" data-action="open-external" data-url="${WIKI}Vorkath/Strategies">` +
      'From the wiki page Vorkath/Strategies, tab Ranged, read 2026-10-12</button>';

    expect(markup).toContain(line);
    expect(attributes(markup, 'data-url')).toEqual([`${WIKI}Vorkath/Strategies`]);
    expect(isAllowedExternal(`${WIKI}Vorkath/Strategies`)).toBe(true);
    // It is the last line of "Why this setup", at the foot of the panel.
    expect(markup.indexOf(line)).toBeGreaterThan(markup.indexOf('Bank data: Account Data Exporter, 3 h old.'));
    expect(markup.indexOf(line)).toBeGreaterThan(markup.indexOf('<div class="setup-slots">'));
    expect(draw(setupView('bank'), { folds: {} })).not.toContain('From the wiki page');

    // A title with an apostrophe: the address the page reads from the attribute is the wiki's.
    const [kril] = attributes(draw(setupViewFor('kril-tsutsaroth')), 'data-url');
    expect(unescaped(kril)).toBe(`${WIKI}K'ril_Tsutsaroth/Strategies`);
    expect(isAllowedExternal(unescaped(kril))).toBe(true);
  });

  it.each([
    // Nine days before NOW (2026-10-12, 18:00 UTC) is 2026-10-03.
    ['PAGE_STALE', reason('PAGE_STALE', { at: NOW - 9 * DAY }), 'Wiki page last read 2026-10-03.'],
    ['CROSSCHECK_MISMATCH', reason('CROSSCHECK_MISMATCH'), 'The wiki page changed while it was being read.'],
  ])('%s replaces the source line', (_code, note, text) => {
    const view = setupView('bank');
    view.result.notes.push(note);
    const markup = draw(view);

    expect(markup).toContain(text);
    expect(markup).not.toContain('From the wiki page');
    expect(markup).not.toContain('open-external');
  });

  it('the source line names the page of the chosen variant', () => {
    // An activity that spans two pages; the variant on screen stands on the second, which was
    // read two days before NOW: 2026-10-10.
    const view = setupView('bank');
    view.activity.pages = [
      { title: 'Chambers of Xeric/Strategies', role: 'strategy', revid: 1, checkedAt: NOW - 3 * HOUR, stale: false },
      { title: 'Chambers of Xeric/Challenge Mode/Strategies', role: 'strategy', revid: 2, checkedAt: NOW - 2 * DAY, stale: false },
    ];
    view.variants[0].page = 'Chambers of Xeric/Challenge Mode/Strategies';
    view.variants[1].page = 'Chambers of Xeric/Strategies';
    const markup = draw(view);

    expect(markup).toContain(
      `data-url="${WIKI}Chambers_of_Xeric/Challenge_Mode/Strategies">From the wiki page Chambers of Xeric/Challenge Mode/Strategies, tab Ranged, read 2026-10-10</button>`,
    );
    expect(markup).not.toContain('read 2026-10-12');
  });

  it('leaves the day out of the source line when the page has none', () => {
    const view = setupView('bank');
    view.activity.pages[0].checkedAt = null;
    const unread = draw(view);
    view.activity.pages = [];
    const unlisted = draw(view);

    for (const markup of [unread, unlisted]) {
      expect(markup).toContain('>From the wiki page Vorkath/Strategies, tab Ranged</button>');
      expect(markup).not.toContain('read ');
    }
  });

  it('an example variant shows its loadout and inventory', () => {
    const view = setupViewFor('vorkath', { variant: 'Ranged (blowpipe)', mode: 'recommended' });
    const markup = draw(view);
    const loadout = blockOf(markup, 'Wiki example: Ranged (blowpipe)');

    expect(view.result.slots).toEqual({});
    expect(markup).not.toContain('<div class="setup-slots">');
    expect(markup).not.toContain('<div class="setup-rec">');
    // One item per slot, with the slot it is worn in and a tick where it was found.
    expect(count(loadout, '<li class="setup-item">')).toBe(Object.keys(view.result.loadouts[0].worn).length);
    expect(loadout).toContain('<span class="setup-item-slot">Head</span>');
    expect(loadout).toContain('<span class="setup-item-name">Ancient coif</span></li>');
    expect(loadout).toContain('<span class="setup-item-name">Salve amulet(ei)</span><span class="tick" role="img" aria-label="found">');
    expect(count(loadout, 'class="tick"')).toBe(Object.values(view.result.loadouts[0].worn).filter((worn) => worn.owned).length);
    // And the wiki's inventory for it.
    const inventory = blockOf(markup, 'Inventory');
    expect(inventory).toContain('<div class="setup-label">Ranged (blowpipe)</div>');
    expect(count(inventory, '<div class="inv-cell')).toBe(28);
    expect(inventory).toContain('alt="Bandos godsword"');
  });

  it('an example variant in "From my bank" shows what was found of its inventory, and not its loadout', () => {
    const view = setupView('example');
    const markup = draw(view);
    const inventory = blockOf(markup, 'Inventory');

    expect(view.result.loadouts).toHaveLength(1);
    expect(blockOf(markup, 'Wiki example')).toBeNull();
    // The godsword and the ring were not found: the dagger and the plain ring stand in for them, the
    // sentences name them, and the folded line counts them with the three runes.
    const nameAt = (i) => view.result.inventories[0].cells[i].chosen.wikiName;
    expect([nameAt(0), nameAt(5)]).toEqual(['Dragon dagger(p++)', 'Berserker ring']);
    expect(inventory).not.toMatch(/(?:alt="|inv-name">)(?:Bandos godsword|Berserker ring \(i\))/);
    expect(count(inventory, 'inv-cell-empty')).toBe(0);
    expect(inventory).toContain(`data-fold="notFound" data-key="inv" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>${sentence(reason('INV_NOT_FOUND', { n: 5 }))}</button>`);
    expect(markup).toContain(sentence(reason('SHOWN_IN_RECOMMENDED', { what: 'examples' })));
  });

  it('shows the amount of a worn stack', () => {
    const view = setupViewFor('vorkath', { variant: 'Ranged (blowpipe)', mode: 'recommended' });
    view.result.loadouts[0].worn.ammo.qty = 5000;

    expect(blockOf(draw(view), 'Wiki example')).toMatch(/<span class="setup-item-name">Rada&#39;s blessing 4<\/span><span class="setup-item-qty">5,000<\/span>/);
  });

  it('several inventories get tabs and the chosen one is drawn', () => {
    const view = setupView('bank');
    const second = structuredClone(view.result.inventories[0]);
    second.label = 'With a cannon';
    second.cells[0] = { ...second.cells[8], raw: 'Cannonball', ref: item('Cannonball', 2) };
    view.result.inventories.push(second);
    const tabs = (markup) => [...markup.matchAll(
      /<button type="button" class="setup-seg" id="setup-inv-\d+" data-action="setup-inventory" data-index="(\d+)" aria-pressed="(true|false)">([^<]*)<\/button>/g,
    )].map(([, index, pressed, label]) => [index, pressed, label]);

    const first = draw(view);
    expect(tabs(first)).toEqual([['0', 'true', 'Ranged (crossbow)'], ['1', 'false', 'With a cannon']]);
    expect(count(first, '<div class="inv-grid')).toBe(1);
    expect(first).toContain('alt="Cooked karambwan"');
    expect(first).not.toContain('alt="Cannonball"');

    const other = draw(view, { inventoryTab: 1 });
    expect(tabs(other)).toEqual([['0', 'false', 'Ranged (crossbow)'], ['1', 'true', 'With a cannon']]);
    expect(count(other, '<div class="inv-grid')).toBe(1);
    expect(other).toContain('alt="Cannonball"');

    // A tab the setup does not have is the first.
    for (const inventoryTab of [2, -1, 1.5, '1', null]) expect(draw(view, { inventoryTab }), String(inventoryTab)).toBe(first);
  });

  it('in "From my bank" the list draws what was found alone, and folds the rest into one line under the grid', () => {
    const view = setupView('bank');
    const [inventory] = view.result.inventories;
    const found = (entry) => ['owned', 'partial', 'otherDose', 'substitute', 'spare', 'trip'].includes(entry.status) || (entry.status === 'placeholder' && entry.have > 0);
    const closed = blockOf(draw(view), 'Inventory');
    const block = blockOf(draw(view, { folds: { ...OPEN, notFound: true } }), 'Inventory');
    const grid = block.slice(0, block.indexOf('<ul class="inv-lines">'));

    // The grid: the cells of which something was found, the others empty boxes in their places.
    expect(count(grid, '<div class="inv-cell')).toBe(28);
    expect(count(grid, '<div class="inv-cell inv-cell-empty">')).toBe(inventory.cells.filter((cell) => cell === null || !found(cell)).length);
    expect(count(grid, 'inv-cell-empty')).toBe(0);
    // The lines under it name the found items alone; nothing of the rest is marked or said.
    expect(count(block, '<li class="inv-line')).toBe(inventory.lines.filter(found).length);
    expect(block).not.toMatch(/inv-missing|inv-unresolved|Runes the wiki puts/);
    expect(block).not.toContain('<span class="inv-name">Guthix rest</span>');
    // What the full trip packs in the slots of the Guthix rests has a line of its own, with what it is and
    // how many slots it takes; the card of each slot says why that slot was free.
    const extra = block.split('<li class="inv-line').slice(1).find((entry) => entry.includes(sentence(reason('TRIP_SLOT', { what: 'restore' }))));
    expect(extra).toContain('<span class="inv-name">Super restore</span><span class="inv-count">\u00d7 2</span><div class="reason');
    expect(extra).not.toContain(sentence(inventory.cells[25].reason));
    // The line of a substitute is named by the item that stands in, with its sentence and no
    // count: "0 / 1" was what is held of the wiki's item.
    const swapped = inventory.cells.find((cell) => cell?.status === 'substitute');
    const line = block.split('<li class="inv-line').slice(1).find((entry) => entry.includes(sentence(swapped.reason)));
    expect(line).toContain(`<span class="inv-name">${escapeHtml(swapped.chosen.wikiName)}</span><div class="reason`);
    expect(line).not.toContain('inv-count');
    expect(line).not.toContain(`<span class="inv-name">${escapeHtml(swapped.ref.wikiName)}</span>`);
    // No rune of the pouch was found, so there is no pouch.
    expect(block).not.toContain('inv-pouch');
    // The folded line, and opened, the six items with their prices: the wiki's Diamond dragon
    // bolts (e) and Zaryte crossbow, whose stand-ins fill their cells, among them.
    expect(closed).toContain(`id="fold-notFound-inv" data-action="fold" data-fold="notFound" data-key="inv" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>${sentence(reason('INV_NOT_FOUND', { n: 6 }))}</button>`);
    expect(closed).not.toContain('<li class="setup-item">');
    expect(count(block, '<li class="setup-item">')).toBe(6);
    expect(block).toContain('<span class="setup-item-name">Guthix rest</span><span class="setup-item-qty">× 3</span>');
    expect(block.indexOf('data-fold="notFound"')).toBeGreaterThan(block.indexOf('<div class="inv-grid'));

    // Recommended draws every cell and line with its marks, and folds nothing.
    const recommended = blockOf(draw(setupView('recommended'), { folds: { ...OPEN, notFound: true } }), 'Inventory');
    expect(recommended).toContain('<span class="inv-name">Guthix rest</span>');
    expect(recommended).toContain('class="inv-cell inv-missing');
    expect(recommended).toContain('Runes the wiki puts in the rune pouch: Law rune, Dust rune, Chaos rune.');
    expect(recommended).not.toContain('data-fold="notFound"');
  });

  it('one inventory needs no tabs, and a setup without one has no inventory block', () => {
    const markup = draw(setupView('bank'));
    expect(markup).not.toContain('setup-inventory');
    expect(blockOf(markup, 'Inventory')).toContain('<div class="setup-label">Ranged (crossbow)</div>');

    // The Zulrah gear tables have no inventory on the wiki.
    expect(blockOf(draw(setupViewFor('zulrah')), 'Inventory')).toBeNull();
  });

  it('lists the inventories of the page that belong to no gear table below the setup, under a plain heading', () => {
    const view = setupViewFor('yama', { mode: 'recommended' });
    const others = blockOf(draw(view), 'Other inventories on this wiki page');

    // The table shown has an inventory of its own, so only the one that fits no table and no loadout is added.
    expect(view.result.inventories.map((inventory) => inventory.label)).toEqual(['Melee']);
    expect(view.extras.map((extra) => [extra.label, extra.from])).toEqual([['Oathplate/Harmony', null]]);
    expect(others).toContain('<div class="setup-label">Oathplate/Harmony</div>');
    expect(count(others, '<div class="inv-grid')).toBe(1);
    expect(blockOf(draw(setupView('recommended')), 'Other inventories on this wiki page')).toBeNull();
    expect(blockOf(draw(setupView('recommended')), 'Inventories on this wiki page')).toBeNull();

    // "From my bank" draws the inventory of the table alone, and says where the others are.
    const bank = draw(setupViewFor('yama'));
    expect(blockOf(bank, 'Other inventories on this wiki page')).toBeNull();
    expect(count(bank, '<div class="inv-grid')).toBe(1);
    expect(bank).toContain(`<div class="setup-notes"><div class="reason reason-info"><span class="reason-text">${sentence(reason('SHOWN_IN_RECOMMENDED', { what: 'both' }))}</span><span class="reason-tag">Rule</span></div></div>`);
    expect(bank.indexOf('Recommended (wiki)”')).toBeGreaterThan(bank.indexOf('<div class="inv-grid'));
  });

  it.each(['bank', 'recommended'])('a table without an inventory of its own shows those of the wiki\'s example setups, open and annotated: %s', (mode) => {
    // No gear table of Zulrah has an inventory; the page packs five, each with an example loadout.
    const view = setupViewFor('zulrah', { mode });
    const markup = draw(view);
    // The block, to the fold at the foot of the panel.
    const others = blockOf(markup, 'Inventories on this wiki page').split('<div class="fold setup-why">')[0];

    expect(view.result.inventories).toEqual([]);
    expect(blockOf(markup, 'Inventory')).toBeNull();
    expect(view.extras.map((extra) => [extra.from, extra.label])).toEqual([
      ['Max Magic & Ranged', 'Zulrah (max hybrid)'],
      ['Void Mage and Ranged', 'Zulrah (hybrid)'],
      ['Magic Only', 'Zulrah (magic)'],
      ['Ranged Only', 'Zulrah (ranged)'],
      ['Melee Only', 'Zulrah (melee)'],
    ]);
    // Each under the name of its example and its own, all five on screen at once.
    expect(others).toContain('<div class="setup-label">Wiki example: Max Magic &amp; Ranged \u00b7 Zulrah (max hybrid)</div>');
    expect(count(others, '<div class="setup-label">Wiki example: ')).toBe(5);
    expect(count(others, '<div class="inv-grid')).toBe(5);
    // Nothing of it stands behind a control: no tab, no fold. "From my bank" folds only the list
    // of what was not found, under each.
    expect(others).not.toContain('<details');
    expect(others.replace(/<button [^>]*data-fold="notFound" data-key="x\d"[^>]*>/g, '')).not.toContain('<button');
    expect(count(others, 'data-fold="notFound"')).toBe(mode === 'bank' ? 5 : 0);
    // Annotated against the bank, as the inventory of a table is.
    for (const extra of view.extras) {
      expect(extra).toMatchObject({ annotated: true, why: null });
      expect(extra.cells.filter(Boolean).every((cell) => cell.status !== null)).toBe(true);
    }
    expect(count(others, 'class="inv-cell inv-owned')).toBeGreaterThan(0);
    // In "From my bank" each is found-only: no mark of what was not found, and its lines name
    // the found items alone.
    expect(count(others, 'class="inv-cell inv-missing') > 0).toBe(mode === 'recommended');
    expect(count(others, 'class="inv-line inv-missing') > 0).toBe(mode === 'recommended');
    // The heading does not say "Other" where there is no first one.
    expect(blockOf(markup, 'Other inventories on this wiki page')).toBeNull();
  });

  it('an example setup that is open shows its own inventory and not those of the others', () => {
    const view = setupViewFor('zulrah', { variant: 'Magic Only' });

    expect(view.result.inventories.map((inventory) => inventory.label)).toEqual(['Zulrah (magic)']);
    expect(view.extras).toEqual([]);
  });

  it('without a result it says the data is missing and lists the datasets', () => {
    const markup = draw(setupView('noData'));

    expect(markup).toContain(NO_DATA);
    expect(markup).toContain(
      'Not downloaded yet: Equipment, Item variants, Item list, Item names, Wiki gear tables, Monsters, Boss requirements, ' +
        'Money making guides, Combat Achievements, Grand Exchange prices.',
    );
    expect(count(markup, 'data-action="setup-mode"')).toBe(2);
    expect(markup).not.toMatch(/setup-strip|setup-slots|setup-notes|setup-block|<img/);

    // With nothing named as missing only the notice is shown.
    const view = setupView('noData');
    view.missing = [];
    expect(draw(view)).toContain(NO_DATA);
    expect(draw(view)).not.toContain('Not downloaded yet');
  });

  it.each([[null], [undefined], ['view']])('is empty for a view of %j', (view) => {
    expect(draw(view)).toBe('');
  });

  it('hostile note, label, item name and raw cell are escaped', () => {
    const markup = draw(setupView('hostile'), { expanded: { weapon: true }, folds: { ...OPEN, notFound: true } });

    // A wiki note, a variant label, a wiki name, a cell that matches no item (in "From my bank"
    // among what was not found), the page title.
    expect(markup).toContain(`Wiki note: ${HOSTILE_ESCAPED}`);
    expect(markup).toContain(`<span class="setup-pick-label">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`${HOSTILE_ESCAPED}: not found in your synced bank.`);
    expect(markup).toContain(`<span class="setup-item-name">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`From the wiki page ${HOSTILE_ESCAPED}, tab Ranged`);
    // And the name of a pick, a note above the slots, the label of an inventory.
    expect(markup).toContain(`<div class="setup-slot-item">${HOSTILE_ESCAPED}</div>`);
    expect(markup).toContain(`The wiki wrote this setup for ${HOSTILE_ESCAPED}.`);
    expect(markup).toContain(`<div class="setup-label">${HOSTILE_ESCAPED}</div>`);
    expect(attributes(markup, 'data-url')).toEqual([`${WIKI}%22%3E%3Cimg_src%3Dx_onerror%3Dalert(1)%3E`]);

    expect(markup).not.toContain(HOSTILE);
    expectNoForeignTag(markup);

    // Recommended draws the cell in its place, and the wiki's example under its label.
    const view = setupView('recommended');
    view.result.loadouts[0].label = HOSTILE;
    view.result.inventories[0].cells[0] = { ...setupView('hostile').result.inventories[0].cells[0] };
    const recommended = draw(view);
    expect(recommended).toContain(`<span class="inv-text">${HOSTILE_ESCAPED}</span>`);
    expect(recommended).toContain(`Wiki example: ${HOSTILE_ESCAPED}`);
    expect(recommended).not.toContain(HOSTILE);
    expectNoForeignTag(recommended);
  });

  it('escapes hostile text in the Recommended lists', () => {
    const view = setupView('recommended');
    const [row] = view.result.slots.head.rows;
    row.lead = HOSTILE;
    row.parts[0].tiers[0].alts[0] = alt(HOSTILE, {
      ref: { wikiName: HOSTILE, kind: 'item', id: 1, image: HOSTILE },
      owned: true,
      ownedName: HOSTILE,
      notes: [HOSTILE],
      conditions: [{ text: HOSTILE, status: 'unmet' }],
    });
    view.result.slots.neck.rows[0] = { row: 1, text: HOSTILE, lead: null, parts: [] };
    const markup = draw(view);

    expect(count(markup, HOSTILE_ESCAPED)).toBeGreaterThanOrEqual(7);
    expect(markup).toContain(`<span class="rec-lead">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`<span class="rec-text">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`<span class="rec-cond">${HOSTILE_ESCAPED}: no</span>`);
    expect(markup).not.toContain(HOSTILE);
    expectNoForeignTag(markup);
  });

  it('names only the actions of 5.14', () => {
    const named = everyMarkup().flatMap((markup) => attributes(markup, 'data-action'));

    expect([...new Set(named)].filter((name) => !ACTIONS.includes(name))).toEqual([]);
    // And it uses each of them somewhere.
    expect(ACTIONS.filter((name) => !named.includes(name))).toEqual([]);
    for (const markup of everyMarkup()) {
      expect(markup).not.toMatch(/data-input|data-enter/);
      expect(markup).not.toMatch(/<script|<style|\sstyle="|javascript:|<a\s|target="_blank"/i);
    }
  });

  it('gives every button what its action needs', () => {
    for (const markup of everyMarkup()) {
      for (const [tag] of markup.matchAll(/<button\b[^>]*>/g)) {
        const action = tag.match(/data-action="([^"]*)"/)?.[1];
        expect(tag).toContain('type="button"');
        if (action === 'setup-mode') expect(tag).toMatch(/data-mode="(?:bank|recommended)"/);
        if (action === 'setup-variant') expect(tag).toMatch(/data-variant="[^"]+"/);
        if (action === 'setup-toggle') expect(tag).toMatch(/data-slot="[a-zA-Z]+"/);
        if (action === 'setup-details') expect(tag).toMatch(/data-show="(?:panel|list)" aria-pressed="(?:true|false)"/);
        if (action === 'fold') expect(tag).toMatch(/data-fold="(?:why|copy|setups|key|examples|risk|notFound(?=" data-key="(?:inv|x\d+)"))"(?: data-key="(?:inv|x\d+)")? aria-expanded="(?:true|false)"/);
        if (action === 'setup-risk') expect(tag).toMatch(/^<button type="button" class="setup-seg" id="setup-risk-switch" data-action="setup-risk" aria-pressed="(?:true|false)">$/);
        if (action === 'setup-copy') expect(tag).toMatch(/data-format="(?:setups|tags)"/);
        if (action === 'setup-unusable') expect(tag).toMatch(/data-item="\d+"/);
        if (action === 'setup-inventory') expect(tag).toMatch(/data-index="\d+"/);
        if (action === 'open-external') expect(isAllowedExternal(unescaped(tag.match(/data-url="([^"]*)"/)[1]))).toBe(true);
      }
    }
  });

  it('loads images from the wiki only', () => {
    const sources = everyMarkup().flatMap((markup) => attributes(markup, 'src'));

    expect(sources.length).toBeGreaterThan(100);
    expect(sources.filter((src) => !src.startsWith(IMAGES))).toEqual([]);
  });

  it('renders from its arguments alone', () => {
    const states = [{}, { expanded: { weapon: true, ammo: true }, inventoryTab: 1, onTask: true }];
    vi.useFakeTimers();
    try {
      for (const kind of SETUP_KINDS) {
        for (const state of states) {
          vi.setSystemTime(NOW);
          const first = toString(setupPanel(deepFreeze(setupView(kind)), deepFreeze({ now: NOW, ...structuredClone(state) })));
          vi.setSystemTime(NOW + 3 * DAY + 7 * HOUR);
          const later = toString(setupPanel(deepFreeze(setupView(kind)), deepFreeze({ now: NOW, ...structuredClone(state) })));

          expect(later, kind).toBe(first);
        }
      }
    } finally {
      vi.useRealTimers();
    }
    // An age follows the time it is given.
    expect(draw(setupView('bank'), { now: NOW + 2 * DAY })).toContain('Bank data: Account Data Exporter, 2 d old.');
  });
});

// The set tabs and "Void with switches" in the strip and the notes (the set alternative plan, task
// 10, its D18, D20 and 5.6). The tabs are the engines' (setTabsOf(), as samples.js asks for them):
// with the late bank Vorkath's Ranged table is offered "Ranged · Void Knight" and "Ranged · Crystal
// armour", and Zulrah's Magic table "Void with switches", its Ranged table a Void and a crystal tab,
// its Melee table a Void tab (engines.test.js, "engines: set tabs").
describe('setupPanel (set tabs)', () => {
  const RANGED = 'Vorkath/Strategies#g0';
  const MELEE = 'Vorkath/Strategies#g1';
  const RANGED_VOID = `set:void@${RANGED}`;
  const RANGED_CRYSTAL = `set:crystal@${RANGED}`;
  const ZULRAH_SWITCHES = 'switches:void@Zulrah/Strategies#g0';
  const TAB_WORDS = 'full set · made by GearScape';
  const SWITCHES_WORDS = 'switches · made by GearScape';
  const buttonOf = (markup, id) => stripButtons(markup).find((button) => button.includes(` data-variant="${escapeHtml(id)}"`));
  const pickerOf = (markup) => markup.slice(markup.indexOf('<div class="setup-picker">'), markup.indexOf('<div class="setup-slots">'));
  const placesOf = (markup) => stripButtons(markup).map((button) => Number(button.match(/ id="setup-pick-(\d+)"/)[1]));
  const summaryOf = (view, id) => view.variants.find((variant) => variant.id === id);

  it('setupPanel: tabs stand in More setups right after their base, with filled/listed and the words full set and made by GearScape, and never default', () => {
    const view = setupView('tabs');
    // Closed: the two tables in the row, Melee pressed and the default; the two tabs of Ranged and
    // the wiki's example behind "More setups".
    const closed = pickerOf(draw(view, { folds: {} }));
    expect(stripLabels(closed)).toEqual(['Ranged', 'Melee']);
    expect(closed).toContain('data-fold="setups" aria-expanded="false"><span class="fold-sign" aria-hidden="true"></span>More setups (3)</button>');
    // Open: the tabs right after their base in the order of the strip, the example after them; each
    // keeps its place in the strip as its id (Ranged 0, its tabs 1 and 2, Melee 3, the example 4).
    const open = pickerOf(draw(view));
    const list = open.slice(open.indexOf('<div class="setup-more-list"'));
    expect(stripLabels(list)).toEqual(['Ranged · Void Knight', 'Ranged · Crystal armour', 'Ranged (blowpipe)']);
    expect(placesOf(open)).toEqual([0, 3, 1, 2, 4]);
    expect(stripOrder(view.variants).map((variant) => variant.id)).toEqual([RANGED, RANGED_VOID, RANGED_CRYSTAL, MELEE, 'Vorkath/Strategies#l0']);
    // Each with the coverage of its own walk, and the two quiet words; the crystal tab wears what
    // its base does not, so it fills another share of its lists than its base.
    for (const id of [RANGED_VOID, RANGED_CRYSTAL]) {
      const tab = summaryOf(view, id);
      expect(buttonOf(open, id).endsWith(`aria-pressed="false"><span class="setup-pick-label">${tab.label}</span><span class="setup-pick-cover">${tab.filled}/${tab.listed}</span><span class="setup-pick-word">${TAB_WORDS}</span>`), id).toBe(true);
    }
    expect([summaryOf(view, RANGED_CRYSTAL).filled, summaryOf(view, RANGED_CRYSTAL).listed]).not.toEqual([summaryOf(view, RANGED).filled, summaryOf(view, RANGED).listed]);
    // "Void with switches" says so.
    const zulrah = pickerOf(draw(setupViewFor('zulrah', { bank: 'late' })));
    expect(wordsOf(buttonOf(zulrah, ZULRAH_SWITCHES))).toBe(SWITCHES_WORDS);
    expect(stripLabels(zulrah.slice(zulrah.indexOf('<div class="setup-more-list"')))).toEqual([
      'Void with switches', 'Ranged · Void Knight', 'Ranged · Crystal armour', 'Melee · Void Knight',
      'Magic (Diary kill)', 'Max Magic &amp; Ranged', 'Void Mage and Ranged', 'Magic Only', 'Ranged Only', 'Melee Only',
    ]);

    // A tab on screen stands in the row while the list is closed, right after its base, pressed, its
    // words under the pointer; never "default", even where a summary said so.
    const chosen = setupView('setTab');
    expect(chosen.chosen).toEqual({ variantId: RANGED_VOID, by: 'asked' });
    const row = pickerOf(draw(chosen, { folds: {} }));
    expect(stripLabels(row)).toEqual(['Ranged', 'Ranged · Void Knight', 'Melee']);
    expect(buttonOf(row, RANGED_VOID)).toMatch(new RegExp(`aria-pressed="true" title="${TAB_WORDS}"><span class="setup-pick-label">Ranged · Void Knight</span><span class="setup-pick-cover">\\d+/\\d+</span>$`));
    summaryOf(chosen, RANGED_VOID).isDefault = true;
    for (const markup of [pickerOf(draw(chosen, { folds: {} })), pickerOf(draw(chosen))]) {
      expect(buttonOf(markup, RANGED_VOID)).not.toContain('default');
      expect(count(markup, '<span class="setup-pick-default">default</span>')).toBe(1);
      expect(buttonOf(markup, MELEE)).toContain('<span class="setup-pick-default">default</span>');
    }
  });

  it('setupPanel: a base with tabs shows the quiet count on its button; a base without none', () => {
    const vorkath = pickerOf(draw(setupView('tabs'), { folds: {} }));
    // Ranged has two tabs: the count follows its coverage; Melee has none.
    expect(buttonOf(vorkath, RANGED)).toMatch(/<span class="setup-pick-cover">\d+\/\d+<\/span><span class="setup-pick-tabs">\+2 setups<\/span>$/);
    expect(buttonOf(vorkath, MELEE)).not.toContain('setup-pick-tabs');
    expect(count(vorkath, 'setup-pick-tabs')).toBe(1);
    // Zulrah: Magic has its "Void with switches", Ranged a Void and a crystal tab, Melee a Void tab;
    // the count stands before the word "default".
    const zulrah = pickerOf(draw(setupViewFor('zulrah', { bank: 'late' }), { folds: {} }));
    expect(buttonOf(zulrah, 'Zulrah/Strategies#g0')).toMatch(/<span class="setup-pick-tabs">\+1 setup<\/span><span class="setup-pick-default">default<\/span>$/);
    expect(buttonOf(zulrah, 'Zulrah/Strategies#g1')).toContain('<span class="setup-pick-tabs">+2 setups</span>');
    expect(buttonOf(zulrah, 'Zulrah/Strategies#g2')).toContain('<span class="setup-pick-tabs">+1 setup</span>');
    // The count is the row's: in the list the tabs stand right after their base. A tab carries none.
    const open = pickerOf(draw(setupViewFor('zulrah', { bank: 'late' })));
    expect(count(open.slice(open.indexOf('<div class="setup-more-list"')), 'setup-pick-tabs')).toBe(0);
    // Without tabs (the mid bank holds no complete set Vorkath's tables name) there is no count.
    expect(draw(setupView('bank'))).not.toContain('setup-pick-tabs');
    expect(draw(setupView('recommended'))).not.toContain('setup-pick-tabs');
  });

  it('setupPanel: SET_NO_COMPARE stands above the panel; SET_TAB, SET_EFFECT and VOID_NOT_LISTED are under Why this setup', () => {
    expect(FOLDED_NOTES).toEqual([...WHY_CODES, 'SET_TAB', 'SWITCHES_TAB', 'SET_EFFECT', 'SWITCH_MISSING', 'VOID_NOT_LISTED', 'INV_FREE']);
    // Where each note of the tabs stands, for the setups that carry it: the tab of a set, the
    // switches tab of Zulrah and the one that adds switches and pushes three sharks below its grid
    // (SWITCHES_OVERFLOW), the base of the set tabs (SET_OFFERED) and of the switches tab
    // (SWITCHES_OFFERED), the Sire (VOID_NOT_LISTED, D21), Vorkath's Justiciar tab on a task.
    const placesIn = (view) => {
      const markup = draw(view, { folds: { why: true } });
      const fold = markup.indexOf('<div class="fold setup-why">');
      const slots = markup.indexOf('<div class="setup-slots">');
      const codes = ['SET_TAB', 'SWITCHES_TAB', 'SET_NO_COMPARE', 'SET_EFFECT', 'SET_CHARGE_FIRST', 'SET_TASK_HELM', 'SET_OFFERED', 'SWITCHES_OFFERED', 'SWITCHES_OVERFLOW', 'SWITCH_MISSING', 'VOID_NOT_LISTED'];
      return Object.fromEntries(view.result.notes.filter((note) => codes.includes(note.code)).map((note) => {
        const at = markup.indexOf(sentence(note));
        expect(at, note.code).not.toBe(-1);
        return [note.code, at > fold ? 'why' : at < slots ? 'above' : 'elsewhere'];
      }));
    };
    expect(placesIn(setupView('setTab'))).toEqual({ SET_TAB: 'why', SET_NO_COMPARE: 'above', SET_EFFECT: 'why' });
    expect(placesIn(setupView('switchesTab'))).toEqual({ SWITCHES_TAB: 'why', SET_NO_COMPARE: 'above', SET_EFFECT: 'why' });
    expect(placesIn(setupView('switchesAdded'))).toEqual({ SWITCHES_TAB: 'why', SET_NO_COMPARE: 'above', SET_EFFECT: 'why', SWITCHES_OVERFLOW: 'above' });
    expect(placesIn(setupViewFor('vorkath', { bank: 'late', variant: 'Ranged' }))).toEqual({ SET_OFFERED: 'above' });
    expect(placesIn(setupViewFor('zulrah', { bank: 'late' }))).toEqual({ SWITCHES_OFFERED: 'above' });
    expect(placesIn(setupView('standIns'))).toEqual({ VOID_NOT_LISTED: 'why' });
    expect(placesIn(slayerSample('blueDragonsVorkathTab').setup)).toEqual({ SET_TAB: 'why', SET_NO_COMPARE: 'above', SET_EFFECT: 'why' });
    // The two warnings of a tab, which no sample carries, stand above the panel.
    const warned = setupView('setTab');
    warned.result.notes.push(reason('SET_TASK_HELM', { set: 'Void Knight', helmet: 'Slayer helmet (i)', task: 'Blue Dragons' }), reason('SET_CHARGE_FIRST', { set: 'Void Knight', items: ['Crystal helm'] }));
    expect(placesIn(warned)).toMatchObject({ SET_TASK_HELM: 'above', SET_CHARGE_FIRST: 'above' });
    // SWITCH_MISSING, which no sample carries, is folded too.
    const missing = setupView('switchesTab');
    const note = reason('SWITCH_MISSING', { style: 'melee', variant: 'Melee' });
    missing.result.notes.push(note);
    expect(placesIn(missing)).toMatchObject({ SWITCH_MISSING: 'why' });
    // Closed, the fold holds them out of sight; what stands above is there all the same.
    const closed = draw(setupView('setTab'), { folds: {} });
    for (const entry of setupView('setTab').result.notes) {
      if (['SET_TAB', 'SET_NO_COMPARE', 'SET_EFFECT'].includes(entry.code)) expect(closed.includes(sentence(entry)), entry.code).toBe(entry.code === 'SET_NO_COMPARE');
    }
  });

  it('setupPanel: the source line of a tab names the wiki table it is built on', () => {
    const markup = draw(setupView('setTab'), { folds: { why: true } });
    expect(markup).toMatch(/>From the wiki page Vorkath\/Strategies, tab Ranged, read [^<]*<\/button>/);
    expect(markup).not.toContain('tab Ranged · Void Knight');
  });

  it('setupPanel: the full list draws a switch cell with its mark and a stand-in as a substitute, and labels a grid with the switches added', () => {
    const view = setupView('switchesAdded');
    const markup = draw(view);
    const block = blockOf(markup, 'Inventory');
    // The label of the wiki's grid, with how many switches GearScape added, quietly.
    expect(block).toContain('<div class="setup-label">Hybrid<span class="inv-switch-count">+ 3 switches</span></div>');
    // The three switches first, each with the mark "+", its sentence as its title.
    const boxes = block.split('<div class="inv-cell').slice(1, 4);
    view.result.inventories[0].cells.slice(0, 3).forEach((cell, i) => {
      expect(cell.status, cell.ref.wikiName).toBe('switch');
      expect(boxes[i].startsWith(` inv-switch" title="${sentence(cell.reason)}">`), cell.ref.wikiName).toBe(true);
      expect(boxes[i]).toContain('<span class="inv-mark" role="img" aria-label="switch">+</span>');
    });
    // A weapon or a shield GearScape adds is one item, drawn without an amount; the bolts are the
    // held stack.
    expect(boxes.map((box) => box.match(/<span class="inv-amount">([^<]*)<\/span>/)?.[1] ?? null)).toEqual([null, '120', null]);
    // Their lines stand first, with the mark.
    expect(block).toContain('<li class="inv-line inv-switch"><span class="inv-mark" role="img" aria-label="switch">+</span>');
    // A grid without switches has its label alone: Zulrah's "Zulrah (hybrid)" holds a weapon of each
    // class it carries.
    expect(blockOf(draw(setupView('switchesTab')), 'Inventory')).toContain('<div class="setup-label">Zulrah (hybrid)</div>');
    // A stand-in is a substitute, drawn by its own item.
    const sire = setupView('standIns');
    const extra = blockOf(draw(sire), 'Inventories on this wiki page');
    const stood = sire.extras[0].cells.find((cell) => cell?.standIn?.kind === 'listed');
    expect(extra).toContain(`<div class="inv-cell inv-substitute" title="${sentence(stood.reason)}">`);
    expect(extra).toContain(`alt="${escapeHtml(stood.chosen.wikiName)}"`);
  });
});

describe('setupPanel (recommended)', () => {
  it('shows every list of the table, in the order of the table', () => {
    const view = setupView('recommended');
    const titles = recLists(draw(view)).map((list) => list.match(/^<h4 class="setup-sub">([^<]*)<\/h4>/)[1]);

    expect(Object.keys(view.result.slots)).toEqual(['head', 'neck', 'cape', 'body', 'legs', 'weapon', 'shield', 'ammo', 'hands', 'feet', 'ring', 'special']);
    expect(titles).toEqual(['Head', 'Neck', 'Cape', 'Body', 'Legs', 'Weapon', 'Shield', 'Ammunition', 'Hands', 'Feet', 'Ring', 'Special attack']);
    // Nothing is picked here, so nothing can be expanded or marked as not usable.
    expect(draw(view)).not.toMatch(/setup-toggle|setup-unusable|setup-slots/);
  });

  it('names a list it has no label for by its key', () => {
    const view = setupView('recommended');
    view.result.slots = { twoHanded: view.result.slots.weapon, pocket: view.result.slots.ring };

    expect(recLists(draw(view)).map((list) => list.match(/^<h4 class="setup-sub">([^<]*)<\/h4>/)[1])).toEqual(['Two-handed weapon', 'pocket']);
  });

  it('shows every row of a list with the number the wiki gives it', () => {
    const view = setupView('recommended');
    // The wiki numbers rows, and a list can skip a number.
    view.result.slots.hands.rows[1].row = 5;
    const markup = draw(view);

    expect([...recListOf(markup, 'Body').matchAll(/<li class="rec-row[^"]*" value="(\d+)">/g)].map((match) => match[1])).toEqual(['1', '2', '3', '4', '5']);
    expect([...recListOf(markup, 'Hands').matchAll(/<li class="rec-row[^"]*" value="(\d+)">/g)].map((match) => match[1])).toEqual(['1', '5']);
  });

  it('ticks equal the owned alternatives', () => {
    const view = setupView('recommended');
    const markup = draw(view);
    const all = altsOf(view.result.slots);
    const owned = all.filter((entry) => entry.owned);
    const lists = recLists(markup).join('\n');

    expect(owned.length).toBeGreaterThan(5);
    expect(count(lists, '<span class="rec-alt')).toBe(all.length);
    expect(count(lists, '<span class="rec-alt rec-alt-owned">')).toBe(owned.length);
    expect(count(lists, '<span class="tick" role="img" aria-label="found">')).toBe(owned.length);
    // Each tick stands behind the name of what was found.
    for (const entry of owned) {
      expect(lists).toContain(`<span class="rec-name">${escapeHtml(entry.ref.wikiName)}</span><span class="tick" role="img" aria-label="found">`);
    }
    expect(lists).toContain('<span class="rec-name">Rune crossbow</span><span class="tick"');
    expect(lists).not.toContain('<span class="rec-name">Dragon hunter crossbow</span><span class="tick"');
  });

  it('names the found item where it is not the one the wiki names', () => {
    const view = setupView('recommended');
    view.result.slots.body.rows[0].parts[0].tiers[0].alts[0] = alt('Barrows platebody', { ref: { ...item('Barrows platebody'), kind: 'group' }, owned: true, ownedId: 4720, ownedName: "Dharok's platebody" });

    expect(recListOf(draw(view), 'Body')).toContain(
      '<span class="rec-name">Barrows platebody</span><span class="tick" role="img" aria-label="found">&#10003;</span><span class="rec-as">Dharok&#39;s platebody</span>',
    );
  });

  it('the first owned row is highlighted', () => {
    const view = setupView('recommended');
    const markup = draw(view);
    const highlighted = (title) => [...recListOf(markup, title).matchAll(/<li class="rec-row rec-row-first" value="(\d+)">/g)].map((match) => Number(match[1]));

    expect(view.result.slots.body.firstOwned).toEqual({ row: 4, tier: 1 });
    expect(highlighted('Body')).toEqual([4]);
    expect(highlighted('Weapon')).toEqual([2]);
    expect(highlighted('Neck')).toEqual([1]);
    // Nothing of the head list was found.
    expect(view.result.slots.head.firstOwned).toBeNull();
    expect(highlighted('Head')).toEqual([]);
    expect(count(markup, 'rec-row-first')).toBe(Object.values(view.result.slots).filter((slot) => slot.firstOwned !== null).length);
  });

  it('a price for a missing item, "untradeable" for one without', () => {
    const view = setupView('recommended');
    const head = recListOf(draw(view), 'Head');
    const body = recListOf(draw(view), 'Body');
    const [mask, voidHelm] = view.result.slots.head.rows[0].parts[0].tiers[0].alts;

    expect(mask).toMatchObject({ ref: { wikiName: 'Masori mask (f)' }, owned: false, price: 17656014.5 });
    expect(voidHelm).toMatchObject({ ref: { wikiName: 'Void ranger helm' }, owned: false, price: null, tradeable: false });
    // 17,656,014.5 gp in three significant digits.
    expect(head).toContain('<span class="rec-name">Masori mask (f)</span><span class="rec-price">about 17.7M</span>');
    expect(head).toContain('<span class="rec-name">Void ranger helm</span><span class="rec-price">untradeable</span>');
    // A group has no price of its own, and what was found needs none.
    expect(head).toMatch(/<span class="rec-name">Blessed coif<\/span><\/span>/);
    expect(body).toMatch(/<span class="rec-name">Karil&#39;s leathertop<\/span><span class="tick"[^>]*>&#10003;<\/span><\/span>/);
    // Never 0, and never a dash where a price is not known.
    expect(draw(view)).not.toMatch(new RegExp(`about 0|about ${String.fromCharCode(0x2014)}`));
  });

  // R19: a price that is missing is not a price of nothing.
  it.each([[0], [null], [undefined], [Number.NaN], [-5], ['1250000']])('shows no price for a price of %j', (price) => {
    const view = setupView('recommended');
    view.result.slots.cape.rows = [{ row: 1, text: null, lead: null, parts: [{ tiers: [{ alts: [alt('Fire cape', { price }), alt('Infernal cape', { price, tradeable: false })] }] }] }];
    const cape = recListOf(draw(view), 'Cape');

    expect(cape).toMatch(/<span class="rec-name">Fire cape<\/span><\/span>/);
    expect(cape).toContain('<span class="rec-name">Infernal cape</span><span class="rec-price">untradeable</span>');
    expect(cape).not.toContain('about');
  });

  it('says nothing of an item that was found, even when it cannot be traded', () => {
    const view = setupView('recommended');
    const [salve] = view.result.slots.neck.rows[0].parts[0].tiers[0].alts;

    expect(salve).toMatchObject({ ref: { wikiName: 'Salve amulet(ei)' }, owned: true, tradeable: false });
    expect(recListOf(draw(view), 'Neck')).not.toContain('untradeable');
  });

  it('conditions show their status', () => {
    const view = setupView('recommended');
    view.result.slots.ring.rows[0].parts[0].tiers[0].alts[0].conditions = [
      { text: 'on task', status: 'unknown' },
      { text: 'with the listed weapon', status: null },
    ];
    const markup = draw(view);

    expect(recListOf(markup, 'Head')).toContain('<span class="rec-cond">full Void Knight set: no</span>');
    expect(recListOf(markup, 'Neck')).toContain('<span class="rec-cond">against undead monsters: yes</span>');
    expect(recListOf(markup, 'Ring')).toContain('<span class="rec-cond">on task: not known</span><span class="rec-cond">with the listed weapon</span>');
  });

  it('shows every wiki note in full', () => {
    const markup = draw(setupView('recommended'));

    expect(recListOf(markup, 'Head')).toContain('<span class="rec-note">Only use with the full set of Void knight armour.</span>');
    expect(recListOf(markup, 'Weapon')).toContain(
      '<span class="rec-note">Only with crystal armour.</span><span class="rec-note">Loses some anti-fire protection. You must pray protect from magic.</span>' +
        '<span class="rec-note">Cannot safely attack during the acid phase</span>',
    );
  });

  it('lays a row out as the wiki does: "+" between parts, ">" between tiers, "/" between alternatives', () => {
    const view = setupView('recommended');
    view.result.slots.cape.rows = [{
      row: 1,
      text: null,
      lead: 'Any of',
      parts: [
        { tiers: [{ alts: [alt('A'), alt('B')] }, { alts: [alt('C')] }] },
        { tiers: [{ alts: [alt('D')] }] },
      ],
    }];
    const row = recListOf(draw(view), 'Cape');
    const order = [...row.matchAll(/<span class="rec-(?:name|sep|lead)">([^<]*)<\/span>/g)].map((match) => match[1]);

    expect(order).toEqual(['Any of', 'A', '/', 'B', '&gt;', 'C', '+', 'D']);
    // The real ammunition list: bolts to switch between.
    const ammo = recListOf(draw(setupView('recommended')), 'Ammunition');
    expect([...ammo.matchAll(/<span class="rec-(?:name|sep)">([^<]*)<\/span>/g)].map((match) => match[1])).toEqual([
      'Ruby dragon bolts (e)', '+', 'Diamond dragon bolts (e)', 'Ruby bolts (e)', '+', 'Diamond bolts (e)',
    ]);
  });

  it('shows a row without an item as the wiki writes it', () => {
    const view = setupView('recommended');
    view.result.slots.shield.rows.push({ row: 3, text: 'None', lead: null, parts: [] });
    const shield = recListOf(draw(view), 'Shield');

    expect(shield).toContain('<li class="rec-row" value="3"><span class="rec-text">None</span></li>');
  });

  it('Recommended shows no total', () => {
    for (const kind of ['recommended', 'bankUnknownRecommended']) {
      const markup = draw(setupView(kind));

      expect(markup, kind).not.toMatch(/total|sum|set price/i);
    }
  });

  it('shows the example loadouts and the inventory of the variant, without a substitute', () => {
    const view = setupView('recommended');
    const markup = draw(view);

    expect(blockOf(markup, 'Wiki example: Ranged (crossbow)')).toContain('<span class="setup-item-name">Dragon hunter crossbow</span>');
    expect(count(blockOf(markup, 'Inventory'), '<div class="inv-cell')).toBe(28);
    expect(view.result.inventories[0].cells.some((entry) => entry.status === 'substitute')).toBe(false);
    expect(markup).not.toContain('inv-substitute');
  });
});

describe('setupPanel (Slayer)', () => {
  const REQUIRED = 'Required for this task';
  const CONDITIONAL = '<div class="setup-sub">Only for some monsters of this task</div>';
  // The lines of the block "Required for this task", each from behind its class on.
  const requiredLines = (markup) => (blockOf(markup, REQUIRED) ?? '').split('<li class="req-line').slice(1).map((line) => line.slice(0, line.indexOf('</li>')));
  const checklistOf = (markup) => blockOf(markup, 'Inventory');

  it('setupPanel: a general Slayer table carries the words "wiki general"', () => {
    const view = slayerSetupViewFor('Blue Dragons');
    const markup = draw(view);
    const badge = 'wiki general';

    // The five tables of "Slayer training", each marked with the quiet words.
    expect(view.variants.filter((variant) => variant.source === 'wikiGeneric')).toHaveLength(5);
    const buttons = stripButtons(markup);
    expect(buttons.filter((button) => wordsOf(button).includes(badge))).toHaveLength(5);
    expect(count(markup, badge)).toBe(5);
    // A table the wiki wrote for the task, an example loadout and a boss's table carry none.
    const caveHorrors = slayerSetupViewFor('Cave Horrors');
    const own = caveHorrors.variants.filter((variant) => variant.source === 'wiki').map((variant) => variant.label);
    expect(own.length).toBeGreaterThan(0);
    expect(stripButtons(draw(caveHorrors)).filter((button) => own.some((label) => button.includes(`>${escapeHtml(label)}</span>`))).every((button) => !button.includes(badge))).toBe(true);
    expect(draw(setupView('bank'))).not.toContain('wiki general');
    expect(draw(setupView('example'))).not.toContain('wiki general');
  });

  it('setupPanel: the required lines stand above the inventory, each with its sentences; a reminder has no mark', () => {
    // Vorkath chosen for a Blue dragons task: the row against dragonfire, and the wiki's inventory.
    const view = slayerSample('blueDragonsVorkath').setup;
    const markup = draw(view);
    const [line] = view.result.required;

    expect(line).toMatchObject({ rowId: 28, status: 'owned', have: 8, conditional: false });
    expect(markup.indexOf(REQUIRED)).toBeGreaterThan(markup.indexOf('<div class="setup-slots">'));
    expect(markup.indexOf(REQUIRED)).toBeLessThan(markup.indexOf('<div class="setup-sub">Inventory</div>'));
    expect(requiredLines(markup)).toEqual([
      ` req-owned"><span class="req-mark" role="img" aria-label="found">&#10003;</span>${toString(itemIconOf(line.ref))}<span class="req-name">Extended antifire</span>` +
        `<span class="req-have">8</span><div class="reason-list">${line.reasons.map((each) => `<div class="reason reason-info"><span class="reason-text">${sentence(each)}</span><span class="reason-tag">Rule</span></div>`).join('')}</div>`,
    ]);
    // Once, whatever the inventories: the tab of another one does not take it away.
    expect(count(draw(view, { inventoryTab: 1 }), REQUIRED)).toBe(1);

    // A reminder: its text, its sentence, and no mark and no count.
    const reminder = requiredLines(draw(slayerSetupViewFor('Cave Horrors')));
    expect(reminder).toEqual([
      `"><span class="req-text">a light source</span><div class="reason-list"><div class="reason reason-info"><span class="reason-text">Needed for Cave Horrors.</span><span class="reason-tag">Rule</span></div></div>`,
    ]);

    // An item that was not found. "From my bank" draws no item it did not find: the line is words
    // alone, the sentence that it was not found and what it is needed for, with no picture, no
    // cross and no count.
    const picked = slayerSetupViewFor('Lizards', { monster: 'Desert Lizard' });
    const [words] = requiredLines(draw(picked));
    expect(words).toBe(
      `"><div class="reason-list"><div class="reason reason-info"><span class="reason-text">${sentence(reason('KIT_ITEM', { item: 'Ice cooler', found: false }))}</span><span class="reason-tag">Your account</span></div>` +
        '<div class="reason reason-info"><span class="reason-text">Needed for Desert Lizard.</span><span class="reason-tag">Rule</span></div></div>',
    );
    expect(sentence(reason('KIT_ITEM', { item: 'Ice cooler', found: false }))).toBe('Ice cooler: not found in your synced bank.');
    // "Recommended (wiki)" draws the item: the mark says it was not found, with what the bank holds of it.
    const [missing] = requiredLines(draw(slayerSetupViewFor('Lizards', { monster: 'Desert Lizard', mode: 'recommended' })));
    expect(missing).toMatch(/^ req-missing"><span class="req-mark" role="img" aria-label="not found">&#10007;<\/span>/);
    expect(missing).toContain('<span class="req-name">Ice cooler</span><span class="req-have">0</span>');
    expect(missing).toContain('Needed for Desert Lizard.');

    // While nothing may be said of the bank a line has no mark and no count.
    const unknown = structuredClone(view);
    Object.assign(unknown.result.required[0], { have: null, status: null });
    // The icon is followed by its initials, which show where the wiki cannot deliver the picture.
    expect(requiredLines(draw(unknown))[0]).toMatch(
      /^"><img [^>]*><span class="item-initials" aria-hidden="true">[^<]*<\/span><span class="req-name">Extended antifire<\/span><div class="reason-list">/,
    );

    // No line, no block: a worn row says what it needs in its slot, and Zulrah's tables need nothing.
    expect(blockOf(draw(slayerSetupViewFor('Banshees', { bank: 'edge' })), REQUIRED)).toBeNull();
    expect(setupViewFor('zulrah').result.required).toEqual([]);
    expect(blockOf(draw(setupViewFor('zulrah')), REQUIRED)).toBeNull();
    // A boss whose monsters are those of a row has it in the Bosses view as well: Vorkath and dragonfire.
    expect(requiredLines(draw(setupView('bank')))).toHaveLength(1);
  });

  it('setupPanel: a line that counts for some monsters of the task alone stands under its own heading', () => {
    // No monster is picked: the Ice cooler is needed only against the Desert Lizard.
    const markup = draw(slayerSetupViewFor('Lizards'));
    const block = blockOf(markup, REQUIRED);

    expect(block).toContain(CONDITIONAL);
    expect(block.indexOf(CONDITIONAL)).toBeLessThan(block.indexOf('Ice cooler'));
    expect(requiredLines(markup)).toHaveLength(1);
    // Picked, it is a line of the task like any other.
    expect(blockOf(draw(slayerSetupViewFor('Lizards', { monster: 'Desert Lizard' })), REQUIRED)).not.toContain(CONDITIONAL);

    // Lines of both kinds: the plain ones first.
    const both = slayerSetupViewFor('Lizards');
    both.result.required.unshift({ ...both.result.required[0], rowId: 99, conditional: false, ref: { ...both.result.required[0].ref, wikiName: 'Rope' } });
    const drawn = blockOf(draw(both), REQUIRED);
    expect(drawn.indexOf('Rope')).toBeLessThan(drawn.indexOf(CONDITIONAL));
    expect(drawn.indexOf(CONDITIONAL)).toBeLessThan(drawn.indexOf('Ice cooler'));
  });

  it('setupPanel: the checklist is a list under its heading and never a grid', () => {
    // In Recommended: from the bank GearScape packs the trip in the list's place (below).
    const view = slayerSetupViewFor('Blue Dragons', { mode: 'recommended' });
    const markup = draw(view);
    const block = checklistOf(markup);
    const { checklist } = view.result;

    expect(view.result.inventories).toEqual([]);
    expect(checklist.lines.map((line) => line.clsText)).toEqual(['food', 'prayer restore', 'melee boost']);
    // The class column is a label: its first letter is a capital, as a label of the panel is.
    expect([...block.matchAll(/<span class="checklist-class">([^<]*)<\/span>/g)].map((match) => match[1])).toEqual(['Food', 'Prayer restore', 'Melee boost']);
    // Its heading reason first, then one item of a list per class.
    expect(block).toMatch(new RegExp(`^<div class="setup-sub">Inventory</div><div class="reason reason-info"><span class="reason-text">${sentence(checklist.heading)}</span>`));
    expect(sentence(checklist.heading)).toBe('GearScape&#39;s default list. It is not from the wiki.');
    expect(count(block, '<ul class="checklist">')).toBe(1);
    expect(count(block, '<li class="checklist-line">')).toBe(3);
    // A line: the class in words, the item that was found, the reason.
    const [food] = checklist.lines;
    expect(block).toContain(
      `<li class="checklist-line"><span class="checklist-class">Food</span>${toString(itemIconOf(food.ref))}<span class="checklist-item">Shark</span>` +
        `<div class="reason reason-info"><span class="reason-text">${sentence(food.reason)}</span>`,
    );
    // Never a grid.
    expect(block).not.toContain('inv-cell');
    expect(block).not.toContain('inv-grid');

    // A class of which nothing was found: no item, and the sentence that says so.
    const edge = checklistOf(draw(slayerSetupViewFor('Banshees', { bank: 'edge', mode: 'recommended' })));
    expect(edge).toContain('<li class="checklist-line"><span class="checklist-class">Melee boost</span><div class="reason reason-warn"><span class="reason-text">No melee boost was found in your synced bank.</span>');

    // Not annotated: the classes alone.
    const plain = structuredClone(view);
    plain.result.checklist = { ...checklist, annotated: false, lines: checklist.lines.map((line) => ({ ...line, ref: null, have: null, reason: null })) };
    expect(checklistOf(draw(plain))).toContain('<li class="checklist-line"><span class="checklist-class">Food</span></li>');

    // A setup with a wiki inventory has none, and draws its grid.
    expect(slayerSample('blueDragonsVorkath').setup.result.checklist).toBeNull();
    expect(checklistOf(draw(slayerSample('blueDragonsVorkath').setup))).toContain('inv-grid');
  });

  it('setupPanel: the required lines and the default list show with the doll as in the full list', () => {
    const doll = (view, state = {}) => draw(view, { ...state, details: false });
    const DOLL = '<div class="doll-layout">';
    // With the doll a line keeps its sentence and gives its source as a quiet mark, as the lines
    // above it do; the full list gives the tag. Drawn with the tag, a quiet line is the full one.
    const loud = (markup) => markup
      .replaceAll('class="reason reason-quiet ', 'class="reason ')
      .replace(/<span class="reason-src reason-src-[a-z]+" role="img" aria-label="([^"]*)" title="[^"]*"><\/span>/g, '<span class="reason-tag">$1</span>');
    const quiet = (markup) => markup.includes('reason-quiet') && !markup.includes('reason-tag');
    // The default list up to the end of its lines.
    const listOfLines = (markup) => {
      const block = checklistOf(markup);
      return block === null ? null : block.slice(0, block.indexOf('</ul>') + '</ul>'.length);
    };

    // Vorkath for a Blue dragons task: the line against dragonfire, and the wiki's inventory.
    const vorkath = slayerSample('blueDragonsVorkath').setup;
    const withDoll = doll(vorkath);
    expect(withDoll).toContain(DOLL);
    expect(count(withDoll, `<div class="setup-sub">${REQUIRED}</div>`)).toBe(1);
    expect(requiredLines(withDoll)).toHaveLength(1);
    expect(requiredLines(withDoll).map(loud)).toEqual(requiredLines(draw(vorkath)));
    expect(requiredLines(withDoll).every(quiet)).toBe(true);
    expect(requiredLines(draw(vorkath))[0]).toContain('<span class="reason-tag">Rule</span>');
    // Above the equipment and the inventory, which stand side by side below it, whatever tab is open.
    expect(withDoll.indexOf(REQUIRED)).toBeLessThan(withDoll.indexOf(DOLL));
    expect(withDoll).toContain('doll-pack');
    expect(count(doll(vorkath, { inventoryTab: 1 }), `<div class="setup-sub">${REQUIRED}</div>`)).toBe(1);
    // The wiki has an inventory: no default list in either presentation.
    expect(withDoll).not.toContain('<ul class="checklist">');

    // Blue dragons on its general table in Recommended: the wiki has no inventory, so GearScape's default
    // list stands after the doll, which draws no inventory column, and says what the full list says.
    const general = slayerSetupViewFor('Blue Dragons', { mode: 'recommended' });
    const generalDoll = doll(general);
    expect(general.result.inventories).toEqual([]);
    expect(generalDoll).not.toContain('doll-pack');
    expect(count(generalDoll, '<ul class="checklist">')).toBe(1);
    expect(generalDoll.indexOf('<ul class="checklist">')).toBeGreaterThan(generalDoll.indexOf(DOLL));
    expect(loud(listOfLines(generalDoll))).toBe(listOfLines(draw(general)));
    expect(quiet(listOfLines(generalDoll))).toBe(true);
    // The heading sentence of the list too.
    const headingOf = (markup) => checklistOf(markup).split('<ul class="checklist">')[0];
    expect(loud(headingOf(generalDoll))).toBe(headingOf(draw(general)));
    expect(quiet(headingOf(generalDoll))).toBe(true);

    // An item that was not found, and a class of the list of which nothing was found, read the
    // same with the doll.
    const lizards = slayerSetupViewFor('Lizards', { monster: 'Desert Lizard' });
    expect(requiredLines(doll(lizards))[0]).toMatch(/^"><div class="reason-list">/);
    expect(requiredLines(doll(lizards))[0]).not.toContain('<img');
    expect(requiredLines(doll(lizards)).map(loud)).toEqual(requiredLines(draw(lizards)));
    const recommendedLizards = slayerSetupViewFor('Lizards', { monster: 'Desert Lizard', mode: 'recommended' });
    expect(requiredLines(doll(recommendedLizards))[0]).toMatch(/^ req-missing">/);
    const banshees = slayerSetupViewFor('Banshees', { bank: 'edge', mode: 'recommended' });
    expect(listOfLines(doll(banshees))).toContain('No melee boost was found in your synced bank.');
    expect(loud(listOfLines(doll(banshees)))).toBe(listOfLines(draw(banshees)));
  });

  it('setupPanel: from the bank GearScape packs the trip where the wiki gives no inventory, with one line above the grid', () => {
    // Blue dragons on its general table (trip.js, the rulings of part B, 6 and 9).
    const view = slayerSetupViewFor('Blue Dragons');
    const [inventory] = view.result.inventories;
    expect(view.result.checklist).toBeNull();
    expect([inventory.label, inventory.source]).toEqual(['Packed by GearScape', 'gearscape']);
    const trip = inventory.cells.filter((cell) => cell?.status === 'trip');
    expect(trip.length).toBeGreaterThan(20);
    const filled = inventory.trip.lines.find((line) => line.code === 'TRIP_FILLED');

    for (const [markup, line, grid] of [[draw(view), reasonLine, '<div class="inv-grid'], [draw(view, { details: false }), quietReasonLine, '<div class="inv-pack']]) {
      // Under its own name, its lines once above the grid, each slot with the mark of a spare one.
      expect(markup).toContain('<div class="setup-label">Packed by GearScape</div>');
      expect(count(markup, '<div class="inv-trip">')).toBe(1);
      expect(markup).toContain(toString(line(filled, NOW)));
      expect(markup).toContain(toString(line(reason('TRIP_NO_WIKI'), NOW)));
      expect(markup.indexOf('<div class="inv-trip">')).toBeLessThan(markup.indexOf(grid));
      expect(count(markup, ' inv-substitute')).toBeGreaterThanOrEqual(trip.length);
      expect(markup).not.toContain('<ul class="checklist">');
    }
    // The full list says how many slots each item takes.
    const food = inventory.trip.added.find((each) => each.what === 'food');
    expect(draw(view)).toContain(`<span class="inv-name">${food.ref.wikiName}</span><span class="inv-count">\u00d7 ${food.n}</span>`);
  });

  it('setupPanel: a missing required item is a line among the blockers', () => {
    const view = slayerSetupViewFor('Banshees', { bank: 'edge' });
    const markup = draw(view);
    const blockers = markup.slice(markup.indexOf('<div class="setup-blockers">'), markup.indexOf('<div class="setup-notes">'));

    expect(view.result.blockers.map((each) => each.code)).toEqual(['MISSING_REQUIRED']);
    expect(blockers).toContain(
      '<div class="reason reason-block"><span class="reason-text">Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs. None was found in your synced bank.</span>',
    );
    // Above the slots, which still hold a head: the bank's Black mask (i), for the wiki's reason.
    expect(markup.indexOf('<div class="setup-blockers">')).toBeLessThan(markup.indexOf('<div class="setup-slots">'));
    expect(view.result.slots.head.pick).toMatchObject({ itemId: 11784 });
    expect(rowOf(markup, 'head')).not.toContain('setup-slot-empty');
  });

  it('setupPanel: a Slayer activity has no on-task switch', () => {
    // Even where a view said it had one.
    for (const kind of ['slayerTask', 'monster', undefined]) {
      const view = setupViewFor('zulrah');
      view.activity.kind = kind;
      expect(view.taskSwitch).toBe(true);
      expect(draw(view), String(kind)).not.toContain('setup-on-task');
    }
    expect(draw(setupViewFor('zulrah'))).toContain('setup-on-task');
    expect(draw({ ...slayerSetupViewFor('Blue Dragons'), taskSwitch: true })).not.toContain('setup-on-task');
  });

  it('escapes hostile text in the required lines and the checklist', () => {
    const view = slayerSetupViewFor('Blue Dragons', { mode: 'recommended' });
    view.result.required[0].ref = { ...view.result.required[0].ref, wikiName: HOSTILE, image: HOSTILE };
    view.result.required.push({ ...view.result.required[0], ref: null, text: HOSTILE, have: null, status: HOSTILE, conditional: true });
    view.result.checklist.lines[0] = { ...view.result.checklist.lines[0], clsText: HOSTILE, ref: { ...view.result.checklist.lines[0].ref, wikiName: HOSTILE } };
    const markup = draw(view);

    expect(markup).toContain(`<span class="req-name">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`<span class="req-text">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`<span class="checklist-class">${HOSTILE_ESCAPED}</span>`);
    expect(markup).toContain(`<span class="checklist-item">${HOSTILE_ESCAPED}</span>`);
    // A status the panel does not know draws no mark.
    expect(count(markup, 'req-mark')).toBe(1);
    expect(markup).not.toContain(HOSTILE);
    expectNoForeignTag(markup);
  });
});

describe('setupPanel (Skilling)', () => {
  it('a general setup is GearScape\'s own: no wiki page as its source, and no row that picks among one', () => {
    for (const mode of ['bank', 'recommended']) {
      const markup = draw(skillingSetupViewFor('mining', { mode }));
      expect(markup).not.toContain('From the wiki page');
      expect(markup).not.toContain('setup-picker');
      // The heading names the inventory GearScape packed; it has no label of a wiki page.
      for (const drawn of [markup, draw(skillingSetupViewFor('mining', { mode }), { details: false })]) expect(drawn).not.toContain('setup-label');
      expect(markup).toContain(sentence(reason('SKILL_TABLE', { skill: 'Mining' })));
    }
  });

  it('an inventory with nothing in it is drawn empty: its free slots are what it shows', () => {
    for (const details of [true, false]) {
      for (const mode of ['bank', 'recommended']) {
        const view = skillingSetupViewFor('cooking', { mode });
        expect(view.result.inventories[0].cells.every((cell) => cell === null)).toBe(true);
        const markup = draw(view, { details });
        expect(count(markup, details ? '<div class="inv-cell inv-cell-empty"></div>' : '<div class="inv-slot inv-slot-empty"></div>'), `${mode} ${details}`).toBe(28);
      }
    }
    // Where the bank is not known there is no setup to draw, and no line about one.
    const unknown = draw(skillingSetupViewFor('mining', { bank: null }), { details: false });
    expect(unknown).not.toContain('>Inventory<');
    expect(unknown).not.toContain('setup-notes');
  });

  it('what is above the slots is the one line of the setup: the free slots are folded with the rest', () => {
    const above = (view) => {
      const markup = draw(view);
      const from = markup.indexOf('<div class="setup-notes">');
      return [...markup.slice(from, markup.indexOf('</div></div>', from)).matchAll(/<span class="reason-text">([^<]*)</g)].map(([, text]) => text);
    };
    const free = sentence(reason('INV_FREE', { n: 28, product: 'raw food' }));
    const cooking = skillingSetupViewFor('cooking');
    expect(above(cooking)).toEqual([sentence(reason('SKILL_NOT_FOUND', { skill: 'Cooking' }))]);
    expect(draw(cooking, { folds: {} })).not.toContain(free);
    expect(draw(cooking, { folds: { why: true } })).toContain(free);
  });

  it('what the wiki says to bring to a place and the bank lacks is one folded line, as for a boss', () => {
    const line = (n) => `${sentence(reason('INV_NOT_FOUND', { n, bring: true }))}</button>`;
    for (const details of [true, false]) {
      const some = skillingSetupViewFor('Blast mine/Strategies');
      const { notFound } = some.result.inventories[0];
      expect(notFound.length).toBeGreaterThan(0);
      expect(draw(some, { details })).toContain(line(notFound.length));
      expect(draw(some, { details, folds: { notFound: true } })).toContain(notFound[0].ref.wikiName);
      // Nothing of it was found: no empty grid above the line.
      const none = skillingSetupViewFor('Boat combat');
      expect(none.result.inventories[0].cells.every((cell) => cell === null)).toBe(true);
      const markup = draw(none, { details });
      expect(markup).toContain(line(2));
      expect(markup).not.toContain(details ? 'inv-cell-empty' : 'inv-slot-empty');
    }
  });

  it('the one gear table of a page is no choice where the hosting view has named the setup', () => {
    const picks = (markup) => [...markup.matchAll(/data-action="setup-variant"/g)].length;
    const stars = skillingSetupViewFor('Shooting Stars');
    expect(stars.variants).toHaveLength(1);
    expect(picks(draw(stars))).toBe(1);
    expect(draw(stars, { named: true })).not.toContain('setup-picker');
    // Two tables are a choice.
    expect(picks(draw(skillingSetupViewFor('Volcanic Mine'), { named: true }))).toBe(2);
  });

  it('a place is a page of the wiki, with its gear tables to pick from', () => {
    const markup = draw(skillingSetupViewFor('Volcanic Mine'));
    expect(markup).toMatch(/>From the wiki page Volcanic Mine, tab (Group|Solo), read [^<]*<\/button>/);
    expect([...markup.matchAll(/data-action="setup-variant"[^>]*><span class="setup-pick-label">([^<]*)</g)].map((match) => match[1])).toEqual(['Group', 'Solo']);
  });
});

describe('setupPanel (Wilderness)', () => {
  // The setup as the wiki draws it, the panel's default, with the folds given open.
  const drawDoll = (view, state = {}) => toString(setupPanel(view, { now: NOW, ...state }));
  const quiet = (given) => toString(quietReasonLine(given, NOW));
  const full = (given) => toString(reasonLine(given, NOW));
  const noteOf = (view, code) => view.result.notes.find((note) => note.code === code);
  // The line of controls, the notes above the panel and the switch with what stands beside it.
  const controlsOf = (markup) => markup.slice(markup.indexOf('<div class="setup-controls">'), markup.indexOf('<div class="setup-picker">'));
  const aboveOf = (markup) => {
    const from = markup.indexOf('<div class="setup-notes">');
    return from === -1 ? '' : markup.slice(from, markup.indexOf('</div></div>', from) + 12);
  };
  const SWITCH = (on) => `<span class="setup-risk"><button type="button" class="setup-seg" id="setup-risk-switch" data-action="setup-risk" aria-pressed="${on}">Wilderness risk mode</button>`;
  const RULES = (n, open) => `<div class="fold setup-risk-rules"><button type="button" class="fold-toggle" id="fold-risk" data-action="fold" data-fold="risk" aria-expanded="${open}"><span class="fold-sign" aria-hidden="true"></span>Wilderness rules (${n})</button>`;

  it("setupPanel: a Wilderness setup in bank mode draws the switch with its line, pressed while on", () => {
    const on = wildernessSetupViewFor('vetion');
    const off = wildernessSetupViewFor('vetion', { on: false });
    const markup = drawDoll(on);
    const controls = controlsOf(markup);

    // In the line of controls after the mode, before the key and the switch of the panel; the
    // line that says what it is set to mean beside it, quiet, and nowhere else.
    expect(controls).toContain(`${SWITCH(true)}${quiet(noteOf(on, 'RISK_MODE'))}</span>`);
    expect(controls.indexOf('id="setup-risk-switch"')).toBeGreaterThan(controls.indexOf('<div class="setup-modes'));
    expect(controls.indexOf('id="setup-risk-switch"')).toBeLessThan(controls.indexOf('<span class="setup-controls-end">'));
    expect(count(markup, sentence(noteOf(on, 'RISK_MODE')))).toBe(1);
    // Off: not pressed, and the line says the setup is picked as anywhere else.
    expect(controlsOf(drawDoll(off))).toContain(`${SWITCH(false)}${quiet(noteOf(off, 'RISK_MODE_OFF'))}</span>`);
    expect(count(drawDoll(off), sentence(noteOf(off, 'RISK_MODE_OFF')))).toBe(1);
    // The full list draws it in the same place, its line in full.
    expect(controlsOf(draw(on))).toContain(`${SWITCH(true)}${full(noteOf(on, 'RISK_MODE'))}</span>`);
    // A Slayer task from Krystilia has it too.
    const task = slayerSample('krystilia').setup;
    expect(controlsOf(drawDoll(task))).toContain(`${SWITCH(true)}${quiet(noteOf(task, 'RISK_MODE'))}</span>`);
  });

  it('setupPanel: the figure, what it leaves out, the skull and Protect Item warnings stand above the panel, quiet', () => {
    const on = wildernessSetupViewFor('vetion');
    const markup = drawDoll(on);
    const above = aboveOf(markup);

    // Vet'ion for the mid bank: where the boss is, the figure and what it leaves out, and the two
    // warnings of the game, in the order the main process sends them, before the equipment.
    const codes = ['WILDERNESS_BOSS', 'RISK_TOTAL', 'RISK_EXCLUDES', 'RISK_CHECK_GAME', 'RISK_SKULL'];
    expect(above).toBe(`<div class="setup-notes">${codes.map((code) => quiet(noteOf(on, code))).join('')}</div>`);
    expect(markup.indexOf(above)).toBeLessThan(markup.indexOf('<div class="doll-layout">'));
    // With 4 kept, Protect Item; with the switch off, the Fighter torso the figure leaves out; with
    // none kept, the whip that is not kept.
    const four = wildernessSetupViewFor('vetion', { kept: 4 });
    expect(aboveOf(drawDoll(four))).toContain(quiet(noteOf(four, 'RISK_PROTECT_ITEM')));
    const off = wildernessSetupViewFor('vetion', { on: false });
    expect(aboveOf(drawDoll(off))).toContain(quiet(noteOf(off, 'RISK_GONE_WORN')));
    expect(sentence(noteOf(off, 'RISK_GONE_WORN'))).toContain('Not in that figure: Fighter torso.');
    // With none kept at Callisto "Magic" the Trident of the Seas, the one weapon of the list the mid
    // bank holds, is over the limit: it costs least of those found (the stage 3b part 1 plan, D1).
    const none = wildernessSetupViewFor('callisto', { kept: 0, variant: 'Magic' });
    expect(noteOf(none, 'RISK_WEAPON_UNKEPT')).toMatchObject({ params: { item: 'Trident of the Seas (full)', role: 'cheapest', limit: 25000 } });
    expect(aboveOf(drawDoll(none))).toContain(quiet(noteOf(none, 'RISK_WEAPON_UNKEPT')));
    expect(aboveOf(drawDoll(none))).toContain('so GearScape picks the one that costs least: Trident of the Seas (full).');
    // At Vet'ion the mid bank holds no weapon of the list, and the cheap Dragon dagger(p++) is worn.
    expect(noteOf(wildernessSetupViewFor('vetion', { kept: 0 }), 'RISK_WEAPON_UNKEPT')).toBeUndefined();
    // In the full list, as every note above the slots, in full.
    expect(aboveOf(draw(on))).toContain(full(noteOf(on, 'RISK_TOTAL')));
    // None of them is folded away.
    for (const view of [on, four, off, none]) {
      const folded = drawDoll(view, { folds: { why: true, risk: true } });
      const why = folded.slice(folded.indexOf('<div class="fold setup-why">'));
      const rules = folded.slice(folded.indexOf('<div class="fold setup-risk-rules">'), folded.indexOf('</div></div>', folded.indexOf('<div class="fold setup-risk-rules">')));
      for (const code of ['WILDERNESS_BOSS', 'RISK_TOTAL', 'RISK_EXCLUDES', 'RISK_GONE_WORN', 'RISK_WEAPON_UNKEPT', 'RISK_CHECK_GAME', 'RISK_SKULL', 'RISK_PROTECT_ITEM']) {
        const note = noteOf(view, code);
        if (note === undefined) continue;
        expect(why, code).not.toContain(sentence(note));
        expect(rules, code).not.toContain(sentence(note));
      }
    }
  });

  it('setupPanel: the wiki\'s rules fold under "Wilderness rules (N)"', () => {
    const view = wildernessSetupViewFor('vetion');
    const closed = drawDoll(view);
    const open = drawDoll(view, { folds: { risk: true } });
    const rules = ['RISK_KEPT_RULE', 'RISK_PVM_DEATH'].map((code) => noteOf(view, code));

    // Closed, the control alone, right below the notes above the panel; its sentences are not in the page.
    expect(closed).toContain(`${aboveOf(closed)}${RULES(2, false)}</div>`);
    for (const note of rules) expect(closed).not.toContain(sentence(note));
    // Open, the wiki's rules, quiet, in the order the main process sends them.
    expect(open).toContain(`${RULES(2, true)}<div class="fold-body"><div class="setup-notes">${rules.map(quiet).join('')}</div></div></div>`);
    // The special-attack weapons left in the bank are named there too: Chaos Elemental for the late bank.
    const left = wildernessSetupViewFor('chaos-elemental', { bank: 'late', variant: 'Melee' });
    const drawn = drawDoll(left, { folds: { risk: true } });
    expect(drawn).toContain(RULES(3, true));
    expect(drawn.slice(drawn.indexOf(RULES(3, true)))).toContain(quiet(noteOf(left, 'RISK_SPECIAL_LEFT')));
    expect(aboveOf(drawn)).not.toContain(sentence(noteOf(left, 'RISK_SPECIAL_LEFT')));
    // Recommended has the wiki's rule of the items kept alone there.
    const recommended = wildernessSetupViewFor('vetion', { mode: 'recommended' });
    expect(drawDoll(recommended)).toContain(RULES(1, false));
  });

  it('setupPanel: no switch in Recommended and none for a setup without risk', () => {
    const recommended = drawDoll(wildernessSetupViewFor('vetion', { mode: 'recommended' }));
    expect(recommended).not.toContain('setup-risk-switch');
    // The notes of Recommended mode stand above the lists: where the boss is, and the game's warning.
    const view = wildernessSetupViewFor('vetion', { mode: 'recommended' });
    expect(aboveOf(recommended)).toBe(`<div class="setup-notes">${['WILDERNESS_BOSS', 'RISK_CHECK_GAME'].map((code) => quiet(noteOf(view, code))).join('')}</div>`);
    for (const kind of SETUP_KINDS) {
      const markup = drawDoll(setupView(kind), { folds: { risk: true } });
      expect(markup, kind).not.toContain('setup-risk');
      expect(markup, kind).not.toContain('fold-risk');
    }
  });

  it('setupPanel: no switch where nothing is picked: an example loadout of a Wilderness boss, and no switch is flipped there (review, finding 2)', async () => {
    // Calvar'ion's "Low-Risk" is an example loadout: nothing is picked, no line stands beside a switch.
    const example = wildernessSetupViewFor('calvarion', { bank: 'late', variant: 'Low-Risk' });
    expect(example.result.risk).toMatchObject({ why: 'example' });
    for (const markup of [draw(example), drawDoll(example)]) expect(markup).not.toContain('setup-risk-switch');
    // Its handler stores nothing, so the boss's tables keep the rule.
    const api = { settings: { get: vi.fn(async () => ({ wildernessRiskOff: [] })), set: vi.fn(async () => ({})) } };
    const ctx = fakeContext(vi, { api });
    await toggleRiskMode(ctx, example);
    expect(api.settings.set).not.toHaveBeenCalled();
    // A table of the same boss draws it.
    expect(drawDoll(wildernessSetupViewFor('calvarion', { bank: 'late', variant: 'Melee' }))).toContain('id="setup-risk-switch"');
  });

  it('setupPanel: the switch off without prices has RISK_MODE_OFF and RISK_NO_PRICES beside it and no figure above the panel', () => {
    const off = wildernessSetupViewFor('vetion', { on: false, prices: false });
    const markup = drawDoll(off);

    expect(off.result.risk).toMatchObject({ on: false, why: 'noPrices', total: null, keptItems: [] });
    expect(controlsOf(markup)).toContain(`${SWITCH(false)}${quiet(noteOf(off, 'RISK_MODE_OFF'))}${quiet(noteOf(off, 'RISK_NO_PRICES'))}</span>`);
    // The Fighter torso it wears is named lost for good by the death table, without a figure.
    expect(aboveOf(markup)).toBe(`<div class="setup-notes">${['WILDERNESS_BOSS', 'RISK_GONE_WORN', 'RISK_CHECK_GAME'].map((code) => quiet(noteOf(off, code))).join('')}</div>`);
    expect(markup).not.toContain('Not in that figure');
    // Nothing is marked kept, and no slot says what it would cost.
    expect(markup).not.toMatch(/doll-mark-kept|If it is not kept/);
    // The setup is there, and nothing says it is held back.
    expect(markup).toContain('<div class="doll-layout">');
    expect(markup).not.toContain('turn off Wilderness risk mode');
  });

  // A setup without prices whose switch is on, held back for one of the three reasons.
  const heldBack = (why, bossKey = 'vetion', options = {}) => {
    const view = structuredClone(wildernessSetupViewFor(bossKey, { prices: false, ...options }));
    expect(view.result.withheld).toEqual({ code: 'no-price-check', why: 'not-downloaded' });
    view.result.withheld.why = why;
    // Withheld prices are none that are missing.
    if (why !== 'not-downloaded') view.missing = [];
    return view;
  };
  const BOX = (text) => `<div class="note-box"><div>${text}</div><div>To see a setup without that check, turn off Wilderness risk mode.</div></div>`;
  const NO_CHECK = 'There&#39;s no setup here, because GearScape can&#39;t check what you&#39;d lose without prices.';
  const NOT_YET = 'The prices haven&#39;t loaded yet, so GearScape can&#39;t check what you&#39;d lose. The setup comes when they have.';

  it('setupPanel: a setup that is held back has a box that says why where the setup would stand, and how to see one', () => {
    // What a task asks the player to carry is said of a setup that is held back too: that of a task of Krystilia's.
    const { required } = slayerSetupViewFor('Black Dragons', { master: 'Krystilia' }).result;
    expect(required.length).toBeGreaterThan(0);
    for (const [why, text] of [['hardcore', NO_CHECK], ['unknown', NO_CHECK], ['not-downloaded', NOT_YET], ['something new', NO_CHECK]]) {
      const view = heldBack(why);
      view.result.required = required;
      for (const markup of [drawDoll(view), draw(view)]) {
        expect(count(markup, BOX(text)), why).toBe(1);
        expect(count(markup, 'turn off Wilderness risk mode'), why).toBe(1);
        // Below the notes on the place, above whatever else the page says: what the task asks for, and why.
        const at = markup.indexOf(BOX(text));
        expect(at, why).toBeGreaterThan(markup.indexOf('Wilderness rules (1)'));
        for (const later of ['Required for this task', '<div class="fold setup-why">']) expect(markup.indexOf(later), `${why}: ${later}`).toBeGreaterThan(at);
        // No panel, no slot, no inventory, and no line that says what is worn or carried.
        expect(markup, why).not.toMatch(/doll-layout|inv-grid|gear-slot|setup-carry|doll-mark|setup-key/);
      }
      // The words are those of a player: nothing of a connection, a download or a main save.
      expect(text).not.toMatch(/connection|download|main save|market/i);
    }
  });

  it('setupPanel: the switch stands on a setup that is held back, pressed and with no line beside it, and turns the rule off', async () => {
    const view = heldBack('hardcore');
    for (const markup of [drawDoll(view), draw(view)]) expect(controlsOf(markup)).toContain(`${SWITCH(true)}</span>`);
    // The notes above say where the boss is and what the game keeps; none is about a setup.
    expect(aboveOf(drawDoll(view))).toBe(`<div class="setup-notes">${['WILDERNESS_BOSS', 'RISK_CHECK_GAME'].map((code) => quiet(noteOf(view, code))).join('')}</div>`);

    const api = { settings: { get: vi.fn(async () => ({ wildernessRiskOff: ['boss:callisto'] })), set: vi.fn(async () => ({})) } };
    await toggleRiskMode(fakeContext(vi, { api }), view);
    expect(api.settings.set.mock.calls).toEqual([[{ wildernessRiskOff: ['boss:callisto', 'boss:vetion'] }]]);
    // An example loadout is held back as well, and there the switch gives it back.
    const example = heldBack('unknown', 'calvarion', { variant: 'Low-Risk' });
    expect(drawDoll(example)).toContain(BOX(NO_CHECK));
    expect(controlsOf(drawDoll(example))).toContain(`${SWITCH(true)}</span>`);
  });

  it('setupPanel: at an example loadout without prices the switch stays once the rule is off, so that it can be turned on again', async () => {
    const example = (options) => wildernessSetupViewFor('calvarion', { bank: 'late', variant: 'Low-Risk', ...options });
    const presses = async (view) => {
      const api = { settings: { get: vi.fn(async () => ({ wildernessRiskOff: ['boss:callisto', 'boss:calvarion'] })), set: vi.fn(async () => ({})) } };
      await toggleRiskMode(fakeContext(vi, { api }), view);
      return api.settings.set.mock.calls;
    };
    const late = example({ on: false, prices: false });
    expect(late.result.risk).toMatchObject({ on: false, why: 'example' });
    // Prices that are withheld are none that are missing: the view says so in a field of its own.
    const withheld = { ...late, missing: [], noPrices: { market: 'hardcore' } };
    for (const view of [late, withheld]) {
      for (const markup of [drawDoll(view), draw(view)]) {
        // Not pressed, and without a line: they speak of picks, and an example has none. The setup is there.
        expect(controlsOf(markup)).toContain(`${SWITCH(false)}</span>`);
        expect(markup).toMatch(/class="(?:inv-grid|inventory-grid)[ "]/);
        expect(markup).not.toContain('turn off Wilderness risk mode');
      }
      expect(await presses(view)).toEqual([[{ wildernessRiskOff: ['boss:callisto'] }]]);
    }
    // With prices nothing is held back there, so the switch would change nothing on screen: none, on or off.
    for (const view of [example(), example({ on: false }), { ...example({ on: false }), missing: ['item-index'], noPrices: null }]) {
      for (const markup of [drawDoll(view), draw(view)]) expect(markup).not.toContain('setup-risk-switch');
      expect(await presses(view)).toEqual([]);
    }
    // Nor in Recommended, which picks nothing with prices or without.
    expect(drawDoll(example({ on: false, prices: false, mode: 'recommended' }))).not.toContain('setup-risk-switch');
  });

  it('setupPanel: the box of the missing data does not speak of parts of a setup that is held back', () => {
    const parts = 'Parts of this setup are shown as the wiki writes them.';
    const markup = drawDoll(heldBack('not-downloaded'));
    expect(markup).toContain('<div class="note-box">Some wiki data is not downloaded yet: Grand Exchange prices.</div>');
    expect(markup).not.toContain(parts);
    // It does where the setup is there.
    expect(drawDoll(wildernessSetupViewFor('vetion', { on: false, prices: false }))).toContain(`<div class="note-box">Some wiki data is not downloaded yet: Grand Exchange prices. ${parts}</div>`);
  });

  it('setupPanel: Recommended and a setup with prices have no such box', () => {
    for (const view of [wildernessSetupViewFor('vetion'), wildernessSetupViewFor('vetion', { mode: 'recommended', prices: false }), setupView('bank'), setupView('bankUnknown')]) {
      for (const markup of [drawDoll(view), draw(view)]) expect(markup).not.toMatch(/turn off Wilderness risk mode|check what you/);
    }
  });

  it('setupPanel: the Carry block draws a carried item\'s risk line', () => {
    const view = wildernessCarryView();
    const [carried] = view.result.special;
    const carry = blockOf(draw(view), 'Carry');

    // The Dragon dagger(p) is carried: among the 3 most valuable items, and about 17.8K to lose.
    expect(carried.reasons.map((entry) => entry.code)).toEqual(['RISK_KEPT_FREE', 'RISK_LOSS_PRICE']);
    expect(carry).toContain(`<li class="setup-item setup-carry">${toString(itemIconOf(carried.ref))}<span class="setup-item-name">Dragon dagger(p)</span>`);
    expect(carry).toContain(`<div class="reason-list">${carried.reasons.map(quiet).join('')}</div></li>`);
    // A carried weapon without risk stays the line it was.
    expect(blockOf(draw(setupView('bank')), 'Carry')).not.toContain('setup-carry');
  });

  it('setupPanel: a Recommended alternative draws its loss after its price, a group\'s too, and one of kind text none', () => {
    const view = wildernessSetupViewFor('vetion', { mode: 'recommended' });
    const { slots } = view.result;
    const altIn = (slot, name) => altsOf({ [slot]: slots[slot] }).find((alt) => alt.ref.wikiName === name);
    // A word of the wiki that names no item has no loss (the Wilderness plan's D29).
    slots.cape.rows[0].parts[0].tiers[0].alts.push(alt('Warm clothing', { ref: { wikiName: 'Warm clothing', kind: 'text', id: null, image: null }, risk: null }));
    const markup = draw(view);
    const cape = recListOf(markup, 'Cape');

    // Not found: its price, then what it costs to lose, quietly.
    const helm = altIn('head', 'Berserker helm');
    expect(recListOf(markup, 'Head')).toContain(`<span class="rec-price">about ${formatGp(helm.price)}</span><span class="rec-risk">${quiet(helm.risk.reason)}</span>`);
    // Found: no price, the loss all the same; a group by its found member.
    const cloak = altIn('cape', 'Ardougne cloak');
    expect(cloak.ref.kind).toBe('group');
    expect(cape).toContain(`<span class="rec-risk">${quiet(cloak.risk.reason)}</span>`);
    const blessing = altIn('ammo', 'God blessing');
    expect(recListOf(markup, 'Ammunition')).toContain(`<span class="rec-risk">${quiet(blessing.risk.reason)}</span>`);
    expect(cape).toMatch(/<span class="rec-name">Warm clothing<\/span><\/span>/);
    // One loss line per alternative that has one, in the list and in the details of a slot of the doll.
    const withRisk = altsOf(slots).filter((entry) => entry.risk?.reason);
    expect(count(markup, '<span class="rec-risk">')).toBe(withRisk.length);
    const opened = drawDoll(view, { expanded: { cape: true } });
    expect(elementAt(opened, opened.indexOf('<section class="slot-card"'))).toContain(`<span class="rec-risk">${quiet(cloak.risk.reason)}</span>`);
    // Outside the Wilderness no row has one.
    expect(draw(setupView('recommended'))).not.toContain('rec-risk');
  });

  it("setupPanel: an inventory's risk notes stand under its grid", () => {
    const view = wildernessSetupViewFor('chaos-elemental', { bank: 'late', variant: 'Melee' });
    const [inventory] = view.result.inventories;
    const notes = `<div class="inv-risk">${inventory.risk.notes.map(quiet).join('')}</div>`;
    expect(inventory.risk.notes.map((entry) => entry.code)).toEqual(['RISK_INV_TOTAL', 'RISK_INV_ITEM', 'RISK_INV_LOOTING_BAG']);

    // The doll: the last part of the inventory panel, after the folded line of what was not found.
    const doll = drawDoll(view);
    const panel = elementAt(doll, doll.indexOf('<div class="inv-panel" data-rove>'));
    expect(panel.endsWith(`${notes}</div>`)).toBe(true);
    expect(panel.indexOf(notes)).toBeGreaterThan(panel.indexOf('<div class="inv-pack'));
    // The full list: under the grid, in full.
    const list = blockOf(draw(view), 'Inventory');
    const fullNotes = `<div class="inv-risk">${inventory.risk.notes.map(full).join('')}</div>`;
    expect(list).toContain(fullNotes);
    expect(list.indexOf(fullNotes)).toBeGreaterThan(list.indexOf('<div class="inv-grid'));
    // Recommended draws no risk of an inventory, and a setup outside the Wilderness has none.
    expect(drawDoll(wildernessSetupViewFor('chaos-elemental', { bank: 'late', variant: 'Melee', mode: 'recommended' }))).not.toContain('inv-risk');
    expect(drawDoll(setupView('bank'))).not.toContain('inv-risk');
  });

  it('setupPanel: every risk sentence is a reason line', () => {
    const views = [
      wildernessSetupViewFor('vetion'),
      wildernessSetupViewFor('vetion', { on: false }),
      wildernessSetupViewFor('vetion', { kept: 0 }),
      wildernessSetupViewFor('vetion', { mode: 'recommended' }),
      wildernessSetupViewFor('chaos-elemental', { bank: 'late', variant: 'Melee' }),
      wildernessSetupViewFor('king-black-dragon'),
      wildernessCarryView(),
      slayerSample('krystilia').setup,
    ];
    const RISK = /^(?:RISK_|SKIP_RISK_|WILDERNESS_)/;
    for (const view of views) {
      const { result } = view;
      const reasons = [
        ...result.notes,
        // A slot shows at most three of the items it passed over (amendment 16.3).
        ...Object.values(result.slots).flatMap((slot) => [slot.reason, ...(slot.details ?? []), ...(slot.warnings ?? []), ...(slot.skipped ?? []).slice(0, 3).map((skip) => skip.reason)]),
        ...(result.mode === 'recommended' ? altsOf(result.slots).map((entry) => entry.risk?.reason) : []),
        ...result.special.flatMap((entry) => entry.reasons ?? []),
        // The inventory on screen: the first tab.
        ...(result.inventories[0]?.risk?.notes ?? []),
      ].filter((entry) => entry && RISK.test(entry.code));
      expect(reasons.length, view.activity.id).toBeGreaterThan(0);
      const open = Object.fromEntries([...WORN_SLOTS, 'special'].map((slot) => [slot, true]));
      for (const markup of [draw(view, { expanded: open, folds: { why: true, risk: true } }), drawDoll(view, { expanded: open, folds: { why: true, risk: true } })]) {
        for (const entry of reasons) expect(markup, entry.code).toContain(`<span class="reason-text">${sentence(entry)}</span>`);
      }
    }
  });

  it('setupPanel: the switch toggles the id of the setup on screen alone', async () => {
    const stored = { setupMode: 'bank', wildernessRiskOff: ['boss:callisto'] };
    const api = { settings: { get: vi.fn(async () => structuredClone(stored)), set: vi.fn(async (patch) => Object.assign(stored, patch)) } };
    const on = wildernessSetupViewFor('vetion');

    // On: the boss's id goes into the list, beside the one that was there.
    const ctx = fakeContext(vi, { api });
    await toggleRiskMode(ctx, on);
    expect(api.settings.set.mock.calls).toEqual([[{ wildernessRiskOff: ['boss:callisto', 'boss:vetion'] }]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    // Off: it comes out again, and Callisto keeps its own.
    await toggleRiskMode(ctx, wildernessSetupViewFor('vetion', { on: false }));
    expect(api.settings.set.mock.calls[1]).toEqual([{ wildernessRiskOff: ['boss:callisto'] }]);
    // A switch on screen that the settings already hold as set changes nothing in the list.
    stored.wildernessRiskOff = ['boss:vetion'];
    await toggleRiskMode(ctx, wildernessSetupViewFor('vetion', { on: false }));
    expect(api.settings.set.mock.calls[2]).toEqual([{ wildernessRiskOff: [] }]);
    // A Slayer task's own activity, by its id.
    await toggleRiskMode(ctx, slayerSample('krystilia').setup);
    expect(api.settings.set.mock.calls[3]).toEqual([{ wildernessRiskOff: ['slayer:dust devils'] }]);
    // Nothing for a setup without risk, none at all, or one without a result.
    for (const view of [setupView('bank'), null, setupView('noData')]) await toggleRiskMode(ctx, view);
    expect(api.settings.set).toHaveBeenCalledTimes(4);
    expect(ctx.reload).toHaveBeenCalledTimes(4);
  });

  it('setupPanel: the switch shows the view again when the setting could not be saved, and passes the error on', async () => {
    const api = { settings: { get: vi.fn(async () => ({ wildernessRiskOff: [] })), set: vi.fn(async () => { throw new Error('the settings file could not be written'); }) } };
    const ctx = fakeContext(vi, { api });

    await expect(toggleRiskMode(ctx, wildernessSetupViewFor('vetion'))).rejects.toThrow('the settings file could not be written');
    expect(ctx.reload).toHaveBeenCalledTimes(1);
  });

  it('setupPanel: hostile item names are escaped in the risk lines', () => {
    const view = wildernessSetupViewFor('vetion', { on: false });
    const gone = view.result.notes.find((note) => note.code === 'RISK_GONE_WORN');
    gone.params.items = [HOSTILE];
    view.result.special.push({ ref: { wikiName: HOSTILE, kind: 'item', id: 1, image: HOSTILE }, owned: true, ownedId: 1, risk: null, reasons: [reason('RISK_LOSS_UNKNOWN', {})] });
    view.result.inventories[0].risk = { total: 0, notes: [reason('RISK_INV_ITEM', { item: HOSTILE, limit: 25000, gone: true })] };
    const recommended = wildernessSetupViewFor('vetion', { mode: 'recommended' });
    altsOf(recommended.result.slots).find((entry) => entry.ref.wikiName === 'Berserker helm').risk.reason = reason('SKIP_RISK_GONE', { item: HOSTILE });

    for (const markup of [draw(view), drawDoll(view), draw(recommended), drawDoll(recommended, { expanded: { head: true } })]) {
      expect(markup).toContain(HOSTILE_ESCAPED);
      expect(markup).not.toContain(HOSTILE);
      expectNoForeignTag(markup);
    }
  });
});

// The live-gear glow in the full list (liveGear.js): a worn row whose picked item the player has
// on them right now carries setup-live, by the owned id (the exact copy), never a bank copy.
describe('the live-gear glow', () => {
  // setupPanel resets the live set on every render; this keeps a direct leaf test added here later
  // from inheriting these ids.
  afterEach(() => setLive([]));

  const wornPick = (view) => Object.entries(view.result.slots).find(
    ([slot, entry]) => WORN_SLOTS.includes(slot) && Number.isInteger(entry?.pick?.ownedId),
  ) ?? [];

  it('glows a worn row whose pick the player has on them, and nothing otherwise', () => {
    const view = setupView('bank');
    const [slot, entry] = wornPick(view);
    expect(slot).toBeTruthy();

    expect(draw({ ...view, liveIds: [] })).toContain(`<div class="setup-slot gear-slot" id="setup-slot-${slot}"`);
    expect(draw({ ...view, liveIds: [entry.pick.ownedId] })).toContain(`<div class="setup-slot gear-slot setup-live" id="setup-slot-${slot}"`);
  });
});

// The markup of an item icon, as the panel draws it for a reference.
const itemIconOf = (ref) => itemIcon({ name: ref?.wikiName, image: ref?.image });

// Every `<img` of a piece of markup is an item icon of the wiki, and no tag carries a handler.
function expectNoForeignTag(markup) {
  for (const [tag] of markup.matchAll(/<img\b[^>]*>/g)) {
    expect(tag).toMatch(/^<img class="item-icon" src="https:\/\/oldschool\.runescape\.wiki\/images\/[^"]*" alt="[^"]*" width="36" height="32" loading="lazy">$/);
  }
  for (const [tag] of markup.matchAll(/<[a-z][^>]*>/g)) {
    // Without the values: a handler would stand between them, as an attribute of its own.
    expect(tag.replace(/"[^"]*"/g, '""')).not.toMatch(/\son[a-z]+\s*=/i);
  }
}

// The panel for every sample, in every state that brings another part of it on screen.
let drawn = null;
function everyMarkup() {
  drawn ??= drawEverything();
  return drawn;
}

function drawEverything() {
  const states = [
    {},
    { expanded: Object.fromEntries(WORN_SLOTS.map((slot) => [slot, true])), onTask: true },
    { inventoryTab: 1 },
    // The setup as the wiki draws it, with every slot open, the two lists of its own among them.
    { details: false },
    { details: false, expanded: Object.fromEntries([...WORN_SLOTS, 'twoHanded', 'special'].map((slot) => [slot, true])), inventoryTab: 1, onTask: true },
  ];
  const twoInventories = setupView('bank');
  twoInventories.result.inventories.push(structuredClone(twoInventories.result.inventories[0]));
  const views = [
    ...SETUP_KINDS.map((kind) => setupView(kind)),
    twoInventories,
    setupViewFor('zulrah', { onTask: 'unknown' }),
    setupViewFor('zulrah', { onTask: true, bank: 'late' }),
    setupViewFor('yama'),
    setupViewFor('kril-tsutsaroth', { bank: 'edge' }),
    setupViewFor('zulrah', { mode: 'recommended', bank: 'late' }),
    // Slayer setups: the general tables with the required lines and the checklist.
    slayerSetupViewFor('Blue Dragons'),
    slayerSetupViewFor('Lizards'),
    slayerSetupViewFor('Cave Horrors'),
    slayerSetupViewFor('Banshees', { bank: 'edge', mode: 'recommended' }),
    slayerSample('blueDragonsVorkath').setup,
    // Wilderness setups: the switch on and off, the same without prices (with it on the setup is
    // held back), Recommended with the loss of every row, a special-attack weapon carried and others left in the bank, a Krystilia task.
    wildernessSetupViewFor('vetion'),
    wildernessSetupViewFor('vetion', { on: false }),
    wildernessSetupViewFor('vetion', { on: false, prices: false }),
    wildernessSetupViewFor('vetion', { prices: false }),
    wildernessSetupViewFor('vetion', { mode: 'recommended' }),
    wildernessSetupViewFor('chaos-elemental', { bank: 'late', variant: 'Melee' }),
    wildernessSetupViewFor('king-black-dragon', { kept: 0 }),
    wildernessCarryView(),
    slayerSample('krystilia').setup,
  ];
  return views.flatMap((view) => states.map((state) => draw(view, state)));
}
