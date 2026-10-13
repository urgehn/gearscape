// The inventory family of wiki templates (amendment 5.2 to 5.5): {{Inventory}} with its cell
// grammar and class placeholders, {{Rune pouch}}, {{Equipment}} and {{Loadout}}. Every parser
// takes a template as findTemplates() returns it and gives wiki names as written; resolving
// them to items is the job of the item index. No parser throws on a template.

import { findTemplates, plainText } from './wikitext.js';

const SLOTS = 28;

// The class a placeholder template of a cell stands for. {{MinPrice}} has none: it lists its items.
const CLASS_TEMPLATES = { 'Cheap food': 'food', 'Cheap prayer': 'prayerRestore', MinPrice: null };

// The worn slots as {{Equipment}} and {{Loadout}} name them, with the name each has in the app.
const WORN_KEYS = [
  ['head', 'head'],
  ['cape', 'cape'],
  ['neck', 'neck'],
  ['ammo', 'ammo'],
  ['ammo2', 'ammo2'],
  ['weapon', 'weapon'],
  ['torso', 'body'],
  ['legs', 'legs'],
  ['shield', 'shield'],
  ['gloves', 'hands'],
  ['boots', 'feet'],
  ['ring', 'ring'],
];
// The parameters that give a stack size to a worn slot.
const QUANTITY_KEYS = { ammo: 'ammoquantity', ammo2: 'ammo2quantity', weapon: 'weaponquantity' };

const tidy = (text) => plainText(text.replaceAll('_', ' '));

// A stack size as the wiki writes it: digits, with or without thousands commas. Anything else
// is unknown.
function amount(text) {
  const digits = typeof text === 'string' ? text.trim().replaceAll(',', '') : '';
  return /^\d+$/.test(digits) ? Number(digits) : null;
}

// The parameters of a template as Map<number, value>: the k-th unnamed one is number k, a
// named one its own number. Where both give a number, the named one is taken unless it is empty.
function numbered(template) {
  const byNumber = new Map();
  const positional = Array.isArray(template?.positional) ? template.positional : [];
  positional.forEach((value, i) => byNumber.set(i + 1, typeof value === 'string' ? value : ''));
  for (const [key, value] of Object.entries(template?.named ?? {})) {
    const number = /^\d+$/.test(key) ? Number(key) : 0;
    if (number > 0 && typeof value === 'string' && (value !== '' || !byNumber.has(number))) byNumber.set(number, value);
  }
  return byNumber;
}

const namedValue = (template, key) => (typeof template?.named?.[key] === 'string' ? template.named[key] : '');

// Splits "Name[;Page#Anchor][;flag][\amount]" into the name, the parts after a ';' and the
// amount. The ';' parts and the amount come in any order. A leading [[link]] is its target.
function splitValue(value) {
  const [first, ...rest] = value.replace(/^\[\[([^[\]|]*)(?:\|[^[\]]*)?\]\]/, '$1').split(/([;\\])/);
  const extras = [];
  let qty = null;
  for (let i = 0; i < rest.length; i += 2) {
    if (rest[i] === '\\') qty = amount(rest[i + 1]);
    else extras.push(rest[i + 1].trim());
  }
  return { name: tidy(first), extras: extras.filter((extra) => extra !== ''), qty };
}

// A cell that names nothing the app can look up. The other kinds are built on it.
const unresolvedCell = (raw) => ({
  raw,
  kind: 'unresolved',
  wikiName: null,
  anchor: null,
  noted: false,
  qty: null,
  cls: null,
  clsNames: [],
});

// raw: one cell of an inventory, grammar Name[;Page#Anchor][;n][\amount].
// → { raw, kind: 'item'|'class'|'unresolved', wikiName, anchor, noted, qty, cls, clsNames },
// or null for an empty value. A class cell is one of the wiki's placeholders: {{Cheap food}}
// (cls 'food'), {{Cheap prayer}} (cls 'prayerRestore'), or {{MinPrice|…}}, which has cls null
// and the items it lists in clsNames. Any other template makes the cell unresolved.
export function parseInvCell(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (value === '') return null;
  const cell = unresolvedCell(value);

  if (value.includes('{{')) {
    const [template] = findTemplates(value, Object.keys(CLASS_TEMPLATES));
    // The placeholder has to be the whole cell.
    if (!template || template.start !== 0 || template.end !== value.length) return cell;
    const cls = CLASS_TEMPLATES[template.name];
    const clsNames = cls === null ? template.positional.map(tidy).filter((name) => name !== '') : [];
    return cls === null && clsNames.length === 0 ? cell : { ...cell, kind: 'class', cls, clsNames };
  }

  const { name, extras, qty } = splitValue(value);
  if (name === '') return cell;
  const anchor = extras.find((extra) => extra !== 'n');
  return {
    ...cell,
    kind: 'item',
    wikiName: name,
    anchor: anchor === undefined ? null : tidy(anchor),
    noted: extras.includes('n'),
    qty,
  };
}

// → { orient: 'v'|'h', cells: [cell|null] (28, cells[i] is slot i + 1), overflow: [cell] }.
// overflow holds the non-empty cells the wiki wrote beyond slot 28, in slot order.
export function parseInventory(template) {
  const byNumber = numbered(template);
  const cells = Array.from({ length: SLOTS }, (_, i) => parseInvCell(byNumber.get(i + 1)));
  const overflow = [...byNumber.keys()]
    .filter((number) => number > SLOTS)
    .sort((a, b) => a - b)
    .map((number) => parseInvCell(byNumber.get(number)))
    .filter((cell) => cell !== null);
  return { orient: namedValue(template, 'orient').trim().toLowerCase() === 'h' ? 'h' : 'v', cells, overflow };
}

// values: the four entries of a pouch, each "Rune name[\amount]" or empty. A fourth one means
// the divine rune pouch.
function runePouch(values) {
  const entries = values.map((value) => parseInvCell(value));
  return {
    runes: entries.filter((cell) => cell?.kind === 'item').map((cell) => ({ wikiName: cell.wikiName, qty: cell.qty })),
    divine: entries[3] !== null,
  };
}

// → { runes: [{ wikiName, qty: int|null }], divine: boolean }
export function parseRunePouch(template) {
  const byNumber = numbered(template);
  return runePouch([1, 2, 3, 4].map((number) => byNumber.get(number)));
}

// The worn items of {{Equipment}} or {{Loadout}}. A value is Name[;Page#Anchor][;g]; ";g" only
// picks an animated picture.
function worn(template) {
  const slots = {};
  for (const [key, slot] of WORN_KEYS) {
    const value = namedValue(template, key).trim();
    if (value === '' || value.includes('{{')) continue;
    const { name, extras } = splitValue(value);
    if (name === '') continue;
    const anchor = extras.find((extra) => extra !== 'g');
    slots[slot] = {
      wikiName: name,
      anchor: anchor === undefined ? null : tidy(anchor),
      qty: QUANTITY_KEYS[key] ? amount(namedValue(template, QUANTITY_KEYS[key])) : null,
    };
  }
  return slots;
}

// → { worn: { [slot]: { wikiName, anchor: string|null, qty: int|null } } } with the slots head,
// cape, neck, ammo, ammo2, weapon, body, legs, shield, hands, feet, ring. The template calls
// three of them torso, gloves and boots. A slot the wiki leaves empty is left out.
export function parseEquipment(template) {
  return { worn: worn(template) };
}

// → { label: string|null, worn, inventory: { orient, cells, overflow }, runePouch: object|null }.
// The label is the loadout's name; the pouch is null when the loadout names no rune. Spells
// and layout parameters are not read.
export function parseLoadout(template) {
  const label = plainText(namedValue(template, 'loadoutname'));
  const pouch = runePouch([1, 2, 3, 4].map((number) => namedValue(template, `rune${number}`)));
  return {
    label: label === '' ? null : label,
    worn: worn(template),
    inventory: parseInventory(template),
    runePouch: pouch.runes.length > 0 ? pouch : null,
  };
}
