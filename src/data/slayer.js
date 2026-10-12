export const SLAYER_TASKS = {
  abyssalDemons: {
    id: 'abyssalDemons', name: 'Abyssal Demons', emoji: '👹',
    combatLevel: 124, hitpoints: 150, slayerLevel: 85,
    location: 'Slayer Tower (Canifis) / Catacombs of Kourend',
    description: 'One of the most popular Slayer tasks. Great XP, GP, and chance of Abyssal Whip/Dagger drops.',
    why: 'Excellent task for all round GP and XP. Whip drops provide consistent income and the task is fast with magic.',
    recommendedStyle: 'magic',
    whyStyle: 'Ice Barrage hits multiple demons at once in Catacombs, making it the fastest and most profitable method.',
    weaknesses: { melee: 'good', ranged: 'average', magic: 'excellent' },
    setup: {
      magic: {
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Tumeken\'s Shadow / Sanguinesti Staff', shield: null },
        inventory: [
          { item: 'Ancient Staff / Kodai', qty: 1, purpose: 'Ice Barrage casting', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Blood Runes', qty: 500, purpose: 'Blood Barrage for healing', important: true },
          { item: 'Ice Runes (Water+Death)', qty: 1000, purpose: 'Ice Barrage ammo', important: true },
          { item: 'Herb Sack', qty: 1, purpose: 'Collect herbs (saves inventory)', important: false },
          { item: 'Shark', qty: 8, purpose: 'Food', important: false },
        ],
        note: 'Use Ice Barrage to freeze multiple demons, then Blood Barrage to heal through damage. With good stats and 99 magic you barely need food.'
      },
      melee: {
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 16, purpose: 'Food', important: true },
        ],
        note: 'Slower than magic but simpler. Use Catacombs for ancient shard drops.'
      }
    },
    drops: ['Abyssal Whip (3m)', 'Abyssal Dagger', 'Abyssal Head (unsired)', 'Herbs', 'Runes'],
    xpPerHour: '80k–180k (magic)', gpPerHour: '800k–2m', worthBlocking: false
  },

  dustDevils: {
    id: 'dustDevils', name: 'Dust Devils', emoji: '🌀',
    combatLevel: 93, hitpoints: 105, slayerLevel: 65,
    location: 'Smoke Dungeon / Catacombs of Kourend',
    description: 'Excellent Slayer task. Smoke Dungeon requires facemask/slayer helm. Catacombs version drops ancient shards.',
    why: 'Very fast task with magic in Catacombs. Consistent drops and solid XP. One of the best tasks for GP/XP ratio.',
    recommendedStyle: 'magic',
    whyStyle: 'Ice Barrage + Blood Barrage in Catacombs allows multi-target killing with self-healing.',
    weaknesses: { melee: 'good', ranged: 'average', magic: 'excellent' },
    setup: {
      magic: {
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral / Ahrims', legs: 'Ancestral / Ahrims', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff or Trident', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Blood Barrage Runes', qty: 500, purpose: 'Healing', important: true },
          { item: 'Ice Barrage Runes', qty: 600, purpose: 'Freeze + multi-hit', important: true },
          { item: 'Herb Sack', qty: 1, purpose: 'Inventory management', important: false },
          { item: 'Shark', qty: 6, purpose: 'Backup food', important: false },
        ],
        note: 'Stack multiple Dust Devils with Ice Barrage, then Blood Barrage to heal. Very AFK once set up.'
      }
    },
    drops: ['Herbs (consistent)', 'Runes', 'Noted Resources', 'Ancient Shards (Catacombs)'],
    xpPerHour: '90k–200k (magic)', gpPerHour: '500k–1.5m', worthBlocking: false
  },

  nechryaels: {
    id: 'nechryaels', name: 'Nechryaels', emoji: '😈',
    combatLevel: 115, hitpoints: 105, slayerLevel: 80,
    location: 'Slayer Tower / Catacombs of Kourend',
    description: 'Fast Slayer task with consistent herb and clue drops. Death rune spawns are a bonus.',
    why: 'Quick task, easy mechanics. Death spawns during the fight reduce the need for food. Solid herbs and runes make it profitable.',
    recommendedStyle: 'melee',
    whyStyle: 'Melee is efficient and straightforward. Magic also works for multi-target barrage.',
    weaknesses: { melee: 'excellent', ranged: 'good', magic: 'good' },
    setup: {
      melee: {
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Dragon Boots', ring: 'Berserker Ring (i)', weapon: 'Abyssal Whip', shield: 'Dragon Defender' },
        inventory: [
          { item: 'Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 14, purpose: 'Food', important: true },
        ],
        note: 'Nechryaels spawn Death Spawns which heal you slightly. Straightforward task.'
      }
    },
    drops: ['Death Runes', 'Herbs', 'Clue Scrolls (hard)', 'Black Mask'],
    xpPerHour: '70k–100k', gpPerHour: '400k–800k', worthBlocking: false
  },

  gargoyles: {
    id: 'gargoyles', name: 'Gargoyles', emoji: '🗿',
    combatLevel: 111, hitpoints: 105, slayerLevel: 75,
    location: 'Slayer Tower (top floor)',
    description: 'Very popular Slayer task. Consistent drops of gems, noted bars and coins. Rock Hammer required to finish kills.',
    why: 'Extremely consistent GP drops. Gold/Silver/Onyx noted drops add up to solid hourly income. Very AFK-friendly with good gear.',
    recommendedStyle: 'melee',
    whyStyle: 'Melee is best. Gargoyles have low defence making accurate weapons very effective.',
    weaknesses: { melee: 'excellent', ranged: 'average', magic: 'poor' },
    setup: {
      melee: {
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Dragon Boots', ring: 'Berserker Ring (i)', weapon: 'Abyssal Whip', shield: 'Dragon Defender' },
        inventory: [
          { item: 'Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: false },
          { item: 'Shark', qty: 16, purpose: 'Food', important: true },
          { item: 'Rock Hammer', qty: 1, purpose: 'REQUIRED to finish Gargoyle kills', important: true },
        ],
        note: 'Rock Hammer is MANDATORY - gargoyles cannot die without being smashed. Unlock the Gargoyle Smasher perk from Slayer Points to auto-smash. Worth doing immediately.'
      }
    },
    drops: ['Granite Maul', 'Noted Gold Bars', 'Gems', 'Rune Items', 'Mystic Boots'],
    xpPerHour: '50k–80k', gpPerHour: '500k–1.5m', worthBlocking: false
  },

  hydras: {
    id: 'hydras', name: 'Hydras', emoji: '🐍',
    combatLevel: 194, hitpoints: 200, slayerLevel: 95,
    location: 'Karuulm Slayer Dungeon',
    description: 'Strong Slayer task. Chance to get an Alchemical Hydra task from Konar. Regular Hydras also drop valuable items.',
    why: 'Consistent GP from regular Hydra drops (Hydra Leather fragments contribute to Brimstone Ring). Excellent option when you don\'t have a Konar Hydra assignment.',
    recommendedStyle: 'ranged',
    weaknesses: { melee: 'good', ranged: 'excellent', magic: 'average' },
    setup: {
      ranged: {
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Barrows Gloves', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Armadyl Crossbow', shield: 'Twisted Buckler', ammo: 'Dragon Bolts (e)' },
        inventory: [
          { item: 'Ranging Potion', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Anti-Venom+', qty: 1, purpose: 'Venom protection', important: true },
          { item: 'Shark', qty: 14, purpose: 'Food', important: true },
        ],
        note: 'Stay ranged. Regular Hydras use poison so Anti-Venom+ is essential. Move away from pools.'
      }
    },
    drops: ['Brimstone Keys', 'Herbs', 'Runes', 'Hydra Leather (regular variant)'],
    xpPerHour: '60k–90k', gpPerHour: '400k–900k', worthBlocking: false
  },

  bloodvelds: {
    id: 'bloodvelds', name: 'Bloodvelds', emoji: '🩸',
    combatLevel: 76, hitpoints: 120, slayerLevel: 50,
    location: 'Slayer Tower / Catacombs of Kourend / Godwars Dungeon',
    description: 'Common task often assigned at low-to-mid Slayer levels. Magic defence makes magic less effective. Use melee or ranged.',
    why: 'Fast task, easy kills. Mutated Bloodvelds in Catacombs drop better loot including ancient shards.',
    recommendedStyle: 'melee',
    weaknesses: { melee: 'excellent', ranged: 'good', magic: 'poor' },
    setup: {
      melee: {
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Barrows Gloves', feet: 'Dragon Boots', ring: 'Berserker Ring (i)', weapon: 'Abyssal Whip', shield: 'Dragon Defender' },
        inventory: [
          { item: 'Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Shark', qty: 18, purpose: 'Food', important: true },
        ],
        note: 'Do NOT use magic - Bloodvelds have very high magic defence. Melee is the way to go.'
      }
    },
    drops: ['Herbs', 'Crimson Charms', 'Fire Runes', 'Ancient Shards (Catacombs)'],
    xpPerHour: '60k–100k', gpPerHour: '200k–500k', worthBlocking: false
  },

  drakes: {
    id: 'drakes', name: 'Drakes', emoji: '🦎',
    combatLevel: 192, hitpoints: 175, slayerLevel: 84,
    location: 'Karuulm Slayer Dungeon',
    description: 'Draconic Slayer creature. Drops Drake\'s Claw (Dragon Claws upgrade component). Best assigned by Konar.',
    why: 'Drake\'s Claw component for Dragon Claws upgrade is very valuable. Combined with consistent alchables it\'s a good task.',
    recommendedStyle: 'ranged',
    weaknesses: { melee: 'good', ranged: 'excellent', magic: 'average' },
    setup: {
      ranged: {
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Barrows Gloves', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Dragon Hunter Crossbow', shield: 'Twisted Buckler', ammo: 'Diamond Dragon Bolts (e)' },
        inventory: [
          { item: 'Extended Super Antifire', qty: 1, purpose: 'Dragonfire protection', important: true },
          { item: 'Ranging Potion', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 14, purpose: 'Food', important: true },
        ],
        note: 'Dragon Hunter Crossbow bonus is very strong against Drakes (they are draconic). Anti-dragonfire protection required.'
      }
    },
    drops: ["Drake's Claw (→ Dragon Claws upgrade)", 'Drake\'s Tooth', 'Alchables', 'Runes'],
    xpPerHour: '50k–80k', gpPerHour: '400k–1m', worthBlocking: false
  },

  basiliskKnights: {
    id: 'basiliskKnights', name: 'Basilisk Knights', emoji: '🐍',
    combatLevel: 204, hitpoints: 200, slayerLevel: 80,
    location: 'Jormungand\'s Prison (Fremennik Exiles quest required)',
    description: 'High-level Slayer monster dropping the Basilisk Jaw (Neitiznot Faceguard upgrade). Requires a mirror shield or V\'s shield.',
    why: 'Basilisk Jaw is very valuable (4m+) and required for the Neitiznot Faceguard. Great GP/hr if you need the faceguard.',
    recommendedStyle: 'melee',
    weaknesses: { melee: 'excellent', ranged: 'good', magic: 'poor' },
    setup: {
      melee: {
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Dragon Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Mirror Shield' },
        inventory: [
          { item: 'Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 14, purpose: 'Food', important: true },
        ],
        note: 'Mirror Shield or V\'s Shield is REQUIRED or Basilisk Knights will halve your stats. The shield significantly reduces your damage output, making accuracy weapons like Fang shine here.'
      }
    },
    drops: ['Basilisk Jaw (→ Neitiznot Faceguard)', 'Noted Herbs', 'Alchables'],
    xpPerHour: '50k–80k', gpPerHour: '600k–1.5m', worthBlocking: false
  },
};

export const SLAYER_LIST = Object.values(SLAYER_TASKS);
export const getTask = (id) => SLAYER_TASKS[id];

export const BLOCK_SUGGESTIONS = [
  { task: 'Cave Crawlers', reason: 'Very slow XP and GP. Nothing valuable.' },
  { task: 'Kalphites', reason: 'Annoying location, mediocre drops.' },
  { task: 'Brine Rats', reason: 'Terrible XP and GP, out of the way location.' },
  { task: 'Pyrefiends', reason: 'Low XP, low GP, better options available.' },
];

export const SKIP_SUGGESTIONS = [
  { task: 'Desert Lizards', reason: 'Very low XP per kill, slow task.' },
  { task: 'Banshees', reason: 'Low level task that wastes potential high-XP tasks.' },
  { task: 'Bats', reason: 'Negligible XP and GP.' },
];
