// A setup as text for two RuneLite plugins, to paste in the game: the plugin "Inventory Setups" (its
// import button, "Import setup..") and RuneLite's own "Bank Tags" (the + of the tag tabs, "Import tag tab").
// The forms are those the plugins read (InventorySetupPortable of dillydill123/inventory-setups and
// TabInterface.java of runelite/runelite, read 2026-12-12).
//
// What is written is what the setup shows: of "From my bank" the items found, each by the id the bank
// holds; of "Recommended (wiki)" the first item of each list and what the wiki packs.
//
// The preload bundles this file with ipc.js: it imports nothing.

const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = (value) => Number.isInteger(value) && value > 0;

const INVENTORY_SIZE = 28;
// The place of each worn slot in the game's equipment, of EQUIPMENT_SIZE places.
const EQUIPMENT_SIZE = 14;
const EQUIPMENT_PLACE = { head: 0, cape: 1, neck: 2, weapon: 3, body: 4, shield: 5, legs: 7, hands: 9, feet: 10, ring: 12, ammo: 13 };
const WORN_SLOTS = Object.keys(EQUIPMENT_PLACE);
// The places of the bank, BANK_WIDTH to a row, as Inventory Setups lays a setup out itself: what is
// worn on the left, the inventory on the right, the runes under what is worn, the rest below.
const BANK_WIDTH = 8;
const WORN_PLACE = { head: 1, cape: 8, neck: 9, ammo: 10, weapon: 16, body: 17, shield: 18, legs: 25, hands: 32, feet: 33, ring: 34 };
const INVENTORY_COLUMN = 4;
const INVENTORY_WIDTH = 4;
const RUNES_FROM = 40;
const REST_FROM = 56;
// A rune pouch holds four kinds, as a divine one does.
const POUCH_SIZE = 4;
// What Inventory Setups allows of a name.
const MAX_NAME = 50;
// The red the plugin marks a difference with until the user picks another.
const HIGHLIGHT = '#FFFF0000';

const idOfRef = (ref) => (isId(ref?.id) ? ref.id : null);

// The first item of a list of the wiki's table that is an item of the game, or null.
function firstOfList(list) {
  for (const row of listOf(list?.rows)) {
    for (const tier of listOf(listOf(row?.parts)[0]?.tiers)) {
      for (const alt of listOf(tier?.alts)) if (idOfRef(alt?.ref) !== null) return alt.ref.id;
    }
  }
  return null;
}

// → { [wornSlot]: id } of what a result wears.
function wornOf(result) {
  const slots = isRecord(result.slots) ? result.slots : {};
  if (result.mode === 'bank') {
    return Object.fromEntries(WORN_SLOTS.filter((slot) => isId(slots[slot]?.pick?.ownedId)).map((slot) => [slot, slots[slot].pick.ownedId]));
  }
  const [example] = listOf(result.loadouts);
  if (Object.keys(slots).length === 0 && isRecord(example?.worn)) {
    return Object.fromEntries(WORN_SLOTS.filter((slot) => idOfRef(example.worn[slot]?.ref) !== null).map((slot) => [slot, example.worn[slot].ref.id]));
  }
  const worn = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, firstOfList(slots[slot])]).filter(([, id]) => id !== null));
  if (worn.weapon !== undefined) return worn;
  const twoHanded = firstOfList(slots.twoHanded);
  const { shield, ...others } = worn;
  return twoHanded === null ? worn : { ...others, weapon: twoHanded };
}

// What a cell holds, as it is drawn: in "From my bank" the item that fills it, by the id the bank
// holds where the setup says it; else the wiki's item, or the one that stands for its class.
function itemOfCell(cell, bank) {
  if (!isRecord(cell)) return null;
  const [chosen, own] = [idOfRef(cell.chosen), idOfRef(cell.ref)];
  const id = bank ? (isId(cell.standIn?.ownedId) ? cell.standIn.ownedId : chosen ?? own) : own ?? chosen;
  return id === null ? null : { id, qty: Number.isInteger(cell.qty) && cell.qty > 1 ? cell.qty : 1 };
}

// result: a SetupResult. inventory: the InventoryResult on screen as it is drawn (foundOnly() of "From
// my bank"), or null. → { worn: { [slot]: id }, inventory: [{ id, qty }|null] of INVENTORY_SIZE,
// runes: [{ id, qty }], rest: [id] }, rest what is carried beside it: the special-attack weapons and
// what the wiki lists past the 28, each id once.
export function itemsOf(result, inventory) {
  const bank = result?.mode === 'bank';
  const worn = isRecord(result) ? wornOf(result) : {};
  const cells = listOf(inventory?.cells).slice(0, INVENTORY_SIZE).map((cell) => itemOfCell(cell, bank));
  while (cells.length < INVENTORY_SIZE) cells.push(null);
  const runes = listOf(inventory?.runePouch?.runes).slice(0, POUCH_SIZE).map((rune) => ({ id: idOfRef(rune?.ref), qty: Number.isInteger(rune?.qty) && rune.qty > 1 ? rune.qty : 1 })).filter(({ id }) => id !== null);
  const placed = new Set([...Object.values(worn), ...cells.filter((cell) => cell !== null).map(({ id }) => id), ...runes.map(({ id }) => id)]);
  const beside = [...(bank ? listOf(result.special).map((entry) => entry?.ownedId) : []), ...listOf(inventory?.overflow).map((cell) => itemOfCell(cell, bank)?.id)];
  return { worn, inventory: cells, runes, rest: [...new Set(beside)].filter((id) => isId(id) && !placed.has(id)) };
}

// Whether there is anything to write.
export const hasItems = ({ worn, inventory, runes, rest }) => Object.keys(worn).length > 0 || inventory.some((cell) => cell !== null) || runes.length > 0 || rest.length > 0;

// → [[place, id]], the places of the bank the items stand in, in order.
function layoutOf({ worn, inventory, runes, rest }) {
  return [
    ...Object.entries(worn).map(([slot, id]) => [WORN_PLACE[slot], id]),
    ...inventory.flatMap((cell, i) => (cell === null ? [] : [[Math.floor(i / INVENTORY_WIDTH) * BANK_WIDTH + INVENTORY_COLUMN + (i % INVENTORY_WIDTH), cell.id]])),
    ...runes.map(({ id }, i) => [RUNES_FROM + i, id]),
    ...rest.map((id, i) => [REST_FROM + i, id]),
  ].sort(([a], [b]) => a - b);
}

const spaced = (name) => String(name ?? '').replace(/\s+/g, ' ').trim();
const named = (name) => spaced(name).slice(0, MAX_NAME).trim() || 'GearScape setup';

// name: what the setup is called. items: what itemsOf() gave. → the text Inventory Setups imports. An
// item is matched by any of its versions ("f"), a potion by every dose, but what is worn in a setup
// from the bank (exactWorn): there the id is that of the item held.
export function inventorySetupsText(name, items, { exactWorn = false } = {}) {
  const entry = ({ id, qty = 1 }, exact = false) => ({ id, ...(qty > 1 ? { q: qty } : {}), ...(exact ? {} : { f: true }) });
  const eq = Array(EQUIPMENT_SIZE).fill(null);
  for (const [slot, id] of Object.entries(items.worn)) eq[EQUIPMENT_PLACE[slot]] = entry({ id }, exactWorn);
  const layout = Array(Math.max(REST_FROM, REST_FROM + items.rest.length)).fill(-1);
  for (const [place, id] of layoutOf(items)) layout[place] = id;
  return JSON.stringify({
    setup: {
      inv: items.inventory.map((cell) => (cell === null ? null : entry(cell))),
      eq,
      ...(items.runes.length > 0 ? { rp: [...items.runes.map((rune) => entry(rune)), ...Array(POUCH_SIZE - items.runes.length).fill(null)] } : {}),
      afi: Object.fromEntries(items.rest.map((id) => [id, entry({ id })])),
      name: named(name),
      hc: HIGHLIGHT,
      fb: true,
    },
    layout,
  });
}

// name, items: as above. → the text Bank Tags imports: the tag with its layout, and every item by all
// its versions too (a negative id), so that a potion of another dose is in the tab. The icon is the
// weapon, else the first item. A tag keeps no < > : / and no comma, which parts the fields.
export function bankTagText(name, items) {
  const layout = layoutOf(items);
  const ids = [...new Set(layout.map(([, id]) => id))];
  const tag = named(String(name ?? '').replace(/[<>:/,"]/g, ' '));
  return ['banktags', 1, tag, items.worn.weapon ?? ids[0], ...ids.map((id) => -id), 'layout', ...layout.flat()].join(',');
}

const MAX_TEXT = 20000;
const BANK_TAG = /^banktags,1,[^,<>:/"\r\n]{1,50},\d{1,7}(?:,-?\d{1,7})*,layout(?:,\d{1,3},\d{1,7})+$/;

// Whether a text is one of the two above: the main process copies nothing else for the page.
export function isRuneLiteText(text) {
  if (typeof text !== 'string' || text.length > MAX_TEXT) return false;
  if (BANK_TAG.test(text)) return true;
  if (!text.startsWith('{"setup":')) return false;
  try {
    const { setup, layout, ...others } = JSON.parse(text);
    return Object.keys(others).length === 0 && isRecord(setup) && typeof setup.name === 'string' && listOf(setup.inv).length === INVENTORY_SIZE
      && listOf(setup.eq).length === EQUIPMENT_SIZE && listOf(layout).length > 0 && layout.every(Number.isInteger);
  } catch {
    return false;
  }
}
