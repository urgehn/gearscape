// OSRS Wiki Prices API — https://prices.runescape.wiki/api/v1/osrs/latest
// Item ID → item name. Many items trade on the GE in their uncharged/empty state;
// the names here match the in-game item names used across the app.
// Non-GE-tradeable items (Fire Cape, Barrows Gloves, Dragon Defender, etc.) are
// intentionally excluded — they fall back to static estimates in items.js.
const ITEM_ID_MAP = {
  // Weapons
  4151:  'Abyssal Whip',
  22324: 'Ghrazi Rapier',
  26219: "Osmumten's Fang",
  22486: 'Scythe of vitur',          // GE trades as "uncharged"
  20997: 'Twisted Bow',
  21012: 'Dragon Hunter Crossbow',
  11785: 'Armadyl Crossbow',
  12924: 'Toxic Blowpipe',           // GE trades as "empty"
  9185:  'Rune Crossbow',
  27277: "Tumeken's Shadow",         // GE trades as "uncharged"
  22481: 'Sanguinesti Staff',        // GE trades as "uncharged"
  21006: 'Kodai Wand',
  12900: 'Trident of the Swamp',     // GE trades as uncharged toxic trident
  11905: 'Trident of the Seas',
  4675:  'Ancient Staff',
  13576: 'Dragon Warhammer',
  11804: 'Bandos Godsword',
  26233: 'Abyssal Tentacle',

  // Shields
  22477: 'Avernic Defender',         // GE trades as hilt; Dragon Defender is non-tradeable
  11889: 'Twisted Buckler',
  11284: 'Dragonfire Shield',
  12825: 'Arcane Spirit Shield',

  // Helms
  26382: 'Torva Full Helm',
  11826: 'Armadyl Helmet',
  21018: 'Ancestral Hat',
  12929: 'Serpentine Helm',          // GE trades as "uncharged"
  27235: 'Masori Mask (f)',

  // Bodies
  11832: 'Bandos Chestplate',
  11828: 'Armadyl Chestplate',
  21021: 'Ancestral Robe Top',
  26384: 'Torva Platebody',
  27238: 'Masori Body (f)',

  // Legs
  11834: 'Bandos Tassets',
  11830: 'Armadyl Chainskirt',
  21024: 'Ancestral Robe Bottom',
  26386: 'Torva Platelegs',
  27241: 'Masori Chaps (f)',

  // Boots
  13239: 'Primordial Boots',
  13237: 'Pegasian Boots',
  13235: 'Eternal Boots',
  11840: 'Dragon Boots',

  // Gloves
  26235: 'Zaryte Vambraces',
  19544: 'Tormented Bracelet',

  // Oathplate (from Yama)
  30750: 'Oathplate helm',
  30753: 'Oathplate chest',
  30756: 'Oathplate legs',
  30744: 'Oathplate armour set',

  // Necks
  19553: 'Amulet of Torture',
  6585:  'Amulet of Fury',
  19547: 'Necklace of Anguish',
  12002: 'Occult Necklace',

  // Rings — imbued variants (i) use the base ring GE price as proxy
  28307: 'Ultor Ring',
  28310: 'Venator Ring',
  28313: 'Magus Ring',
  28316: 'Bellator Ring',
  6737:  'Berserker Ring (i)',        // base berserker ring price (imbuing costs NMZ points, not GP)
  6733:  'Archers Ring (i)',          // base archers ring price
  22975: 'Brimstone Ring',
  19550: 'Ring of Suffering (i)',     // base ring of suffering price

  // Component items — tracked to enable composite pricing
  24268: 'Basilisk Jaw',       // → Neitiznot Faceguard
  10828: 'Helm of Neitiznot',  // → Neitiznot Faceguard
  12004: 'Kraken Tentacle',    // → Abyssal Tentacle
};

// Build reverse map: name → id
const NAME_TO_ID = {};
for (const [id, name] of Object.entries(ITEM_ID_MAP)) {
  if (!NAME_TO_ID[name]) NAME_TO_ID[name] = Number(id);
}

// ── COMPOSITE ITEM RESOLVER ───────────────────────────────────────────────────
// strategy:
//   'prefer-components' — component sum is authoritative (direct GE is fallback).
//                         Use when the item is crafted from components and the
//                         GE price may lag behind the craft cost.
//   'prefer-direct'     — direct GE price wins; component sum only used as fallback.
//
// Add new derived items here — no code changes required anywhere else.
export const COMPOSITE_ITEMS = {
  'Neitiznot Faceguard': {
    strategy: 'prefer-components',
    components: ['Basilisk Jaw', 'Helm of Neitiznot'],
    note: 'Basilisk Jaw + Helm of Neitiznot',
  },
  'Abyssal Tentacle': {
    strategy: 'prefer-direct',
    components: ['Abyssal Whip', 'Kraken Tentacle'],
    note: 'Abyssal Whip + Kraken Tentacle (Tentacle consumed on use)',
  },
  'Oathplate armour set': {
    strategy: 'prefer-components',
    components: ['Oathplate helm', 'Oathplate chest', 'Oathplate legs'],
    note: 'Oathplate helm + chest + legs',
  },
};

const PRICES_API = 'https://prices.runescape.wiki/api/v1/osrs/latest';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

let _cache = {};          // name → price in millions
let _lastFetch = 0;
let _fetchInProgress = false;

/** Fetch prices from OSRS Wiki and update cache. */
export async function refreshPrices() {
  if (_fetchInProgress) return;
  _fetchInProgress = true;
  try {
    const res = await fetch(PRICES_API, {
      headers: { 'User-Agent': 'GearScape-OSRS-Advisor/1.4.5' },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    const data = json.data || {};

    const newCache = {};
    for (const [id, name] of Object.entries(ITEM_ID_MAP)) {
      const entry = data[id];
      if (entry) {
        const mid = Math.round(((entry.high || 0) + (entry.low || 0)) / 2);
        if (mid > 0) newCache[name] = Math.round((mid / 1e6) * 10) / 10; // millions, 1dp
      }
    }
    if (Object.keys(newCache).length > 5) {
      _cache = newCache;
      _lastFetch = Date.now();
    }
  } catch (err) {
    // Silently fall back to static prices / composite prices
  } finally {
    _fetchInProgress = false;
  }
}

/** Sum components if all are cached; returns null if any is missing. */
function _componentSum(comp) {
  const prices = comp.components.map(c => _cache[c]);
  if (!prices.every(p => p != null)) return null;
  return Math.round(prices.reduce((a, b) => a + b, 0) * 10) / 10;
}

/**
 * Get price for item name in millions.
 * Composite items with strategy:'prefer-components' use the component sum as the
 * authoritative price (direct GE is only a fallback). Everything else prefers the
 * direct GE price and uses components as fallback.
 */
export function getLivePrice(name) {
  const comp = COMPOSITE_ITEMS[name];
  if (comp?.strategy === 'prefer-components') {
    return _componentSum(comp) ?? _cache[name] ?? null;
  }
  if (_cache[name] != null) return _cache[name];
  if (comp) return _componentSum(comp);
  return null;
}

/**
 * Returns true if the displayed price was derived from components (not a direct GE entry).
 * Used to show "Derived: A + B" source label in the UI.
 */
export function isPriceDerived(name) {
  const comp = COMPOSITE_ITEMS[name];
  if (!comp) return false;
  const compSum = _componentSum(comp);
  if (compSum == null) return false;
  if (comp.strategy === 'prefer-components') return true;
  // prefer-direct: derived only when there's no direct cache entry
  return _cache[name] == null;
}

/** Check if cache is stale and should be refreshed. */
export function isPriceStale() {
  return Date.now() - _lastFetch > CACHE_TTL_MS;
}

/** Human-readable age of the price cache ("just now", "2 min ago", or null if never fetched). */
export function getPriceAge() {
  if (!_lastFetch) return null;
  const ageMin = Math.floor((Date.now() - _lastFetch) / 60000);
  return ageMin < 1 ? 'just now' : `${ageMin} min ago`;
}

/** Format a price in millions to a display string. */
export function formatPrice(gp) {
  if (gp == null) return '—';
  if (gp >= 1000) return (gp / 1000).toFixed(1) + 'b';
  if (gp >= 1)    return gp.toFixed(gp >= 10 ? 0 : 1) + 'm';
  return Math.round(gp * 1000) + 'k';
}
