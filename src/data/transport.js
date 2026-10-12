// OSRS Transportation Network
// Coordinates: OSRS world space (x increases east, y increases north)
// Fairy ring codes verified against: https://oldschool.runescape.wiki/w/Fairy_ring
// Boss coordinates match BOSS_MAP_COORDS in renderer.js

// Travel cost weights — lower = faster/preferred for route ranking
export const TRAVEL_COST = {
  instant:     0.1,   // Instant teleport (POH portal, spell)
  fairy_ring:  0.5,   // Fairy ring teleport
  spirit_tree: 0.5,   // Spirit tree teleport
  boat:        1.0,   // Short boat ride
  minigame_tp: 0.3,   // Minigame teleport
  teleport:    0.2,   // Direct spell/item teleport
  walk_short:  0.8,   // < 1 min walk
  walk_medium: 1.5,   // 1–3 min walk
  walk_long:   3.0,   // > 3 min walk
};

// Fairy ring network — each key is the 3-letter code
// Coordinates are approximate surface OSRS world positions
export const FAIRY_RING_NODES = {
  DKS: { code:'DKS', name:'Waterbirth Island',      x:2527, y:3730, plane:0 },
  BIQ: { code:'BIQ', name:'Kalphite Hive',          x:3311, y:3130, plane:0 },
  CIQ: { code:'CIQ', name:'Trollheim area',         x:2822, y:3744, plane:0 },
  BKR: { code:'BKR', name:'Mort Myre Swamp',        x:3469, y:3431, plane:0 },
  CLR: { code:'CLR', name:'Slepe',                  x:3789, y:3294, plane:0 },
  AKQ: { code:'AKQ', name:'Piscatoris Colony',      x:2319, y:3619, plane:0 },
  CKS: { code:'CKS', name:'Canifis',                x:3469, y:3496, plane:0 },
  DJR: { code:'DJR', name:'Rellekka area',          x:2658, y:3677, plane:0 },
};

// Boss transport options — { type, fairyCode?, cost, label, steps[], requires[] }
// Ordered by preference. String values are aliases pointing to another boss's data.
const T = TRAVEL_COST;
export const BOSS_TRANSPORTS = {
  dagannoths: [
    {
      type: 'fairy_ring', fairyCode: 'DKS',
      cost: T.fairy_ring + T.boat + T.walk_short,
      label: 'Fairy Ring DKS → Boat',
      steps: ['Fairy Ring → DKS (Waterbirth Island)', 'Walk to dungeon entrance on island'],
      requires: [],
    },
    {
      type: 'walk',
      cost: T.walk_medium + T.boat,
      label: 'Rellekka → Jarvald\'s Boat',
      steps: ['Enchanted Lyre / Fremennik Boots 4 teleport to Rellekka', "Board Jarvald's boat to Waterbirth Island", 'Enter dungeon'],
      requires: [],
    },
  ],

  kalphiteQueen: [
    {
      type: 'fairy_ring', fairyCode: 'BIQ',
      cost: T.fairy_ring + T.walk_short,
      label: 'Fairy Ring BIQ',
      steps: ['Fairy Ring → BIQ (Kalphite Hive area)', 'Walk west to Kalphite Lair entrance'],
      requires: [],
    },
    {
      type: 'teleport',
      cost: T.teleport + T.walk_medium,
      label: 'Nardah → Walk',
      steps: ['Desert Amulet 4 / Minigame teleport to Nardah', 'Walk northwest to Kalphite Lair entrance'],
      requires: [],
    },
  ],

  // GWD — all share the same approach
  bandos: [
    {
      type: 'fairy_ring', fairyCode: 'CIQ',
      cost: T.fairy_ring + T.walk_long,
      label: 'Fairy Ring CIQ → GWD',
      steps: ['Fairy Ring → CIQ (Trollheim area)', 'Walk south to God Wars Dungeon entrance', 'Climb with rope (one-time only)'],
      requires: [],
    },
    {
      type: 'teleport',
      cost: T.teleport + T.walk_long,
      label: 'Trollheim Teleport',
      steps: ['Trollheim Teleport (61 Magic)', 'Walk south to GWD entrance (need rope first visit)'],
      requires: [],
    },
    {
      type: 'teleport',
      cost: T.minigame_tp + T.walk_medium,
      label: 'Nardah/CW Teleport → Walk',
      steps: ['Any teleport to Nardah or Falador area', 'Walk north through Trollheim to GWD'],
      requires: [],
    },
  ],
  armadyl:          'bandos',
  commanderZilyana: 'bandos',
  kril:             'bandos',
  nex:              'bandos',

  barrows: [
    {
      type: 'teleport',
      cost: T.teleport,
      label: 'Barrows Teleport (Arceuus)',
      steps: ['Barrows Teleport (Arceuus spellbook, 83 Magic) — lands directly at mounds'],
      requires: ['use_arceuus'],
    },
    {
      type: 'minigame',
      cost: T.minigame_tp + T.walk_short,
      label: 'Burgh de Rott Ramble',
      steps: ['Minigame teleport to Burgh de Rott Ramble (Pest Control interface)', 'Walk east to Barrows mounds'],
      requires: ['use_minigame_tp'],
    },
    {
      type: 'fairy_ring', fairyCode: 'BKR',
      cost: T.fairy_ring + T.walk_medium,
      label: 'Fairy Ring BKR → Walk',
      steps: ['Fairy Ring → BKR (Mort Myre Swamp)', 'Walk southeast to Barrows mounds'],
      requires: [],
    },
    {
      type: 'walk',
      cost: T.walk_long,
      label: 'Canifis → Walk',
      steps: ['Fairy Ring CKS or Morytania Legs to Canifis', 'Run south to Barrows'],
      requires: [],
    },
  ],

  nightmare: [
    {
      type: 'fairy_ring', fairyCode: 'CLR',
      cost: T.fairy_ring + T.walk_short,
      label: 'Fairy Ring CLR → Slepe',
      steps: ['Fairy Ring → CLR (Slepe)', 'Enter the church in the centre of Slepe'],
      requires: [],
    },
  ],

  kraken: [
    {
      type: 'fairy_ring', fairyCode: 'AKQ',
      cost: T.fairy_ring + T.walk_short,
      label: 'Fairy Ring AKQ → Cove',
      steps: ['Fairy Ring → AKQ (Piscatoris Fishing Colony)', 'Walk east along the coast to Kraken Cove'],
      requires: [],
    },
    {
      type: 'walk',
      cost: T.teleport + T.walk_medium,
      label: 'Eagle\'s Peak → Walk',
      steps: ["Eagle's Peak teleport (Fairy Ring ALQ? or Spirit tree)", 'Walk northeast to Kraken Cove'],
      requires: [],
    },
  ],

  vorkath: [
    {
      type: 'teleport',
      cost: T.teleport + T.boat,
      label: 'Rellekka → Charter to Ungael',
      steps: ["Teleport to Rellekka (Enchanted Lyre / Fremennik Boots 4)", "Charter Jarvald's ship to Ungael (after Dragon Slayer II)", 'Walk to Vorkath spawn point'],
      requires: [],
    },
    {
      type: 'fairy_ring', fairyCode: 'DJR',
      cost: T.fairy_ring + T.boat + T.walk_short,
      label: 'Fairy Ring DJR → Rellekka → Boat',
      steps: ['Fairy Ring → DJR (Rellekka area)', "Board Jarvald's boat to Ungael", 'Walk to Vorkath'],
      requires: [],
    },
  ],

  zulrah: [
    {
      type: 'teleport',
      cost: T.teleport,
      label: 'Zul-Andra Teleport (Scroll)',
      steps: ['Teleport to Zul-Andra using Zul-Andra teleport scroll (drops from Zulrah)', 'Walk to shrine and fight'],
      requires: [],
    },
    {
      type: 'walk',
      cost: T.teleport + T.walk_long,
      label: 'Port Tyras → Charter',
      steps: ["Teleport to Prifddinas or Port Tyras area (Elf Camp fairy ring?)", 'Charter ship to Zul-Andra'],
      requires: [],
    },
  ],

  hydra: [
    {
      type: 'teleport',
      cost: T.teleport + T.walk_short,
      label: 'Fairy Ring or Slayer Ring',
      steps: ['Slayer Ring to Slayer Tower (west entrance of Karuulm) — OR', 'Battlefront Teleport (Arceuus) → walk to Karuulm Slayer Dungeon', 'Boots of Stone / Granite Boots required in dungeon'],
      requires: [],
    },
  ],

  cerberus: [
    {
      type: 'teleport',
      cost: T.teleport + T.walk_medium,
      label: 'Falador → Taverley Dungeon',
      steps: ['Teleport to Falador / Taverley (Games Necklace)', 'Enter Taverley Dungeon', 'Walk through dungeon to Cerberus lair (far end)'],
      requires: [],
    },
  ],
};

/** Resolve transport entry — handles string aliases like `'bandos'` */
function resolveTransports(bossId) {
  const entry = BOSS_TRANSPORTS[bossId];
  if (!entry) return null;
  if (typeof entry === 'string') return BOSS_TRANSPORTS[entry] || null;
  return entry;
}

/**
 * Get the best transport route for a boss given the user's enabled transport methods.
 * enabledTransports is a Set of unlock IDs (e.g. 'use_fairy_ring', 'use_arceuus').
 */
export function getBestRoute(bossId, enabledTransports = new Set()) {
  const options = resolveTransports(bossId);
  if (!options || !options.length) return null;

  const usable = options.filter(opt => {
    if (opt.requires.includes('use_fairy_ring') && !enabledTransports.has('use_fairy_ring')) return false;
    if (opt.requires.includes('use_arceuus')    && !enabledTransports.has('use_arceuus'))    return false;
    if (opt.requires.includes('use_minigame_tp')&& !enabledTransports.has('use_minigame_tp'))return false;
    return true;
  });

  // For fairy_ring type, also check if fairy rings are enabled (they're opt-in)
  const filtered = usable.filter(opt => {
    if (opt.type === 'fairy_ring' && !enabledTransports.has('use_fairy_ring')) return false;
    return true;
  });

  const pool = filtered.length ? filtered : (usable.length ? usable : options);
  return pool.reduce((best, opt) => (!best || opt.cost < best.cost) ? opt : best, null);
}

/**
 * Get the fairy ring node used for a boss (if any route option uses one).
 * Returns the FAIRY_RING_NODES entry, or null.
 */
export function getBossFairyRing(bossId) {
  const options = resolveTransports(bossId);
  if (!options) return null;
  const frOpt = options.find(o => o.type === 'fairy_ring' && o.fairyCode);
  if (!frOpt) return null;
  return FAIRY_RING_NODES[frOpt.fairyCode] || null;
}
