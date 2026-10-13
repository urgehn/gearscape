// Equipment and alias datasets published by the OSRS Wiki DPS calculator.
// Validation only: the dataset registry in ./index.js does the fetching.

const CDN = 'https://tools.runescape.wiki/osrs-dps/cdn/json';
// The calculator's repository holds the same files and is the fallback when the CDN fails.
const MIRROR = 'https://raw.githubusercontent.com/weirdgloop/osrs-dps-calc/main/cdn/json';

// Tried in order.
export const EQUIPMENT_URLS = {
  equipment: [`${CDN}/equipment.json`, `${MIRROR}/equipment.json`],
  aliases: [`${CDN}/equipment_aliases.json`, `${MIRROR}/equipment_aliases.json`],
};

// The live files have about 5,400 rows and 850 aliases. Far fewer means a
// broken or truncated file, and the last good copy is worth more than that.
const MIN_EQUIPMENT_ROWS = 4000;
const MIN_ALIASES = 100;

const isText = (value) => typeof value === 'string' && value !== '';

// Returns the array unchanged. Only id, name and slot are required: the item
// index cannot place a row without them. Other fields vary by item (most armour
// has speed 0 and an empty category) and are read defensively where they are used.
export function validateEquipment(json) {
  if (!Array.isArray(json)) throw new Error('equipment: expected an array');
  if (json.length < MIN_EQUIPMENT_ROWS) {
    throw new Error(`equipment: ${json.length} rows, expected at least ${MIN_EQUIPMENT_ROWS}`);
  }
  for (let i = 0; i < json.length; i += 1) {
    const row = json[i];
    if (!row || !Number.isInteger(row.id) || !isText(row.name) || !isText(row.slot)) {
      // The position is enough to find the row; its content stays out of the message.
      throw new Error(`equipment: row ${i} lacks an id, name or slot`);
    }
  }
  return json;
}

// → { [variantId]: baseId }. Entries that are not id → id are dropped.
export function validateAliases(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new Error('equipment aliases: expected an object');
  }

  const aliases = {};
  let count = 0;
  for (const [key, base] of Object.entries(json)) {
    if (!/^\d+$/.test(key) || !Number.isInteger(base) || base < 0 || Number(key) === base) continue;
    aliases[Number(key)] = base;
    count += 1;
  }

  if (count < MIN_ALIASES) {
    throw new Error(`equipment aliases: ${count} usable entries, expected at least ${MIN_ALIASES}`);
  }
  return aliases;
}
