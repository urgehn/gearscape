export const BOSSES_EXTRA = {

  // ── EARLY GAME ─────────────────────────────────────────────────────────────

  barrows: {
    id: 'barrows', name: 'Barrows', shortName: 'Barrows', emoji: '⚰️',
    category: 'minigame', difficulty: 1, difficultyLabel: 'Beginner',
    combatLevel: 115, hitpoints: 100,
    description: 'Underground mini-boss complex in Morytania. Fight 6 Barrows brothers for a chance at powerful Barrows armour sets.',
    why: 'An excellent entry-level PvM activity. Consistent ~200k–500k GP/hr depending on completion speed, and Barrows gear pieces are required for many mid-game setups. Can be done with 60+ combat stats.',
    requirements: { slayer: null, quests: ['Priest in Peril (for Mort Myre swamp access)'], notes: 'No hard stat requirements. Recommended: 70+ Magic and Prayer for efficiency.' },
    recommendedStats: { magic: 70, prayer: 43, defence: 40, hitpoints: 60 },
    weaknesses: { melee: 'varies', ranged: 'varies', magic: 'excellent' },
    recommendedStyle: 'magic',
    whyStyle: 'Magic hits all brothers at different effectiveness. Slayer Dart or Iban Blast is sufficient. High-level players use Shadow/Sang for fast kills.',
    mechanics: [
      { name: 'Tunnel Chest', danger: 'low', description: 'After killing all 6 brothers, descend into the crypt tunnels and find the chest. One brother will be waiting.', tip: 'Mark the brother you haven\'t seen above ground — they spawn in the tunnel.' },
      { name: 'Prayer Points', danger: 'medium', description: 'Each crypt room drains your prayer by a percentage when you enter.', tip: 'Bring prayer potions — you need prayer for the tunnel brother.' },
    ],
    commonMistakes: ['Forgetting which brother spawns underground', 'Running out of prayer from crypt drain', 'Bringing too little food when learning', 'Not using Iban\'s Staff or Slayer Dart to save rune costs'],
    setups: {
      entry: {
        label: 'Entry Setup', cost: '~5m',
        gear: { head: 'Ahrim\'s Hood', neck: 'Amulet of Fury', cape: 'God Cape (i)', body: 'Ahrim\'s Robetop', legs: 'Ahrim\'s Robeskirt', hands: 'Barrows Gloves', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Iban\'s Staff / Slayer Dart setup', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Restore prayer between rooms', important: true },
          { item: 'Magic Potion (4)', qty: 1, purpose: 'Magic boost for accuracy', important: false },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Store runes efficiently', important: false },
          { item: 'Teleport Tab', qty: 1, purpose: 'Emergency exit', important: false },
        ],
        prayers: ['Protect from Melee/Ranged (per brother)', 'Steel Skin or Augury if available'],
        note: 'Ahrim\'s brother uses magic — do NOT use protect from magic on him, protect from melee on Guthan/Torag/Dharok/Verac. Karil uses ranged.',
        estCostPerTrip: '30k–80k runes'
      },
      standard: {
        label: 'Standard', cost: '~30m',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer restore', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Runes', important: false },
          { item: 'Teleport Tab', qty: 1, purpose: 'Exit', important: false },
        ],
        prayers: ['Protect from combat styles (per brother)', 'Augury or Mystic Might'],
        note: 'Sanguinesti heals you as you deal damage — dramatically reduces food needed. Can do many trips without banking.',
        estCostPerTrip: 'Minimal (Sang charges: ~100k/hr)'
      },
      bis: {
        label: 'Max Speed', cost: '~800m+',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'Ava\'s Assembler', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: 'Tumeken\'s Shadow', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 1, purpose: 'Prayer top-up', important: true },
          { item: 'Shark', qty: 5, purpose: 'Food', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Runes', important: false },
          { item: 'Teleport Tab', qty: 1, purpose: 'Exit', important: false },
        ],
        prayers: ['Protect from styles', 'Augury'],
        note: 'Shadow one-shots or two-shots every brother. Sub-2 minute full clears are common. Very fast GP/hr.',
        estCostPerTrip: '~200k (Shadow charges)'
      }
    },
    drops: { avgPerKill: '100k–300k per run', uniqueDrops: ['Dharok\'s Set (tank+spec)', 'Karil\'s Set (ranged)', 'Ahrim\'s Set (magic)', 'Guthan\'s Set (healing)', 'Torag\'s Set', 'Verac\'s Set'] },
    gpPerHour: '400k–1.5m', killsPerHour: '15–25 runs/hr',
    location: {
      area: 'Barrows, south of Canifis in Morytania',
      fastestRoute: 'Barrows teleport tab (Arceuus) or Fairy ring (BKR) then run south.',
      alternatives: ['Kharyrll teleport (Ancient Magicks)', 'Charter to Port Phasmatys'],
      teleports: ['Barrows teleport (Arceuus spellbook)', 'Fairy ring B-K-R'],
      notes: 'Bring a spade to enter. Each brother\'s crypt is accessed by digging on the mound.',
    },
  },

  kbd: {
    id: 'kbd', name: 'King Black Dragon', shortName: 'KBD', emoji: '🐲',
    category: 'dragon', difficulty: 1, difficultyLabel: 'Beginner',
    combatLevel: 276, hitpoints: 240,
    description: 'Three-headed black dragon in the Wilderness Dungeon. One of the first "real" bosses new players encounter. Drops the Dragon Pickaxe.',
    why: 'Accessible with mid-game stats. Great for learning breath attack mechanics and dragon combat. Dragon pickaxe drops are valuable (~5–6m). No Slayer level required.',
    requirements: { slayer: null, quests: [], notes: 'In a Wilderness dungeon — you CAN be attacked by pkers on the way in. Bring minimal risk or use the Obelisk teleport. Strongly recommended: antidragon shield or DFS.' },
    recommendedStats: { ranged: 70, hitpoints: 70, prayer: 43 },
    weaknesses: { melee: 'good', ranged: 'excellent', magic: 'poor' },
    recommendedStyle: 'ranged',
    whyStyle: 'Ranged allows you to safespot behind pillars, avoiding most damage. This makes trips significantly safer and longer.',
    mechanics: [
      { name: 'Dragonfire Breath', danger: 'high', description: 'KBD breathes fire dealing up to 65 damage. Hits through protect from melee.', tip: 'Equip antidragon shield OR use Super Antifire potion. Never fight without one.' },
      { name: 'Freeze Breath', danger: 'medium', description: 'Can freeze you in place for a few ticks.', tip: 'Keep moving after each freeze. Eat if health drops low.' },
      { name: 'Poison Breath', danger: 'medium', description: 'Poison breath can apply venom/poison.', tip: 'Bring antipoison or antidote++ and activate when poisoned.' },
    ],
    commonMistakes: ['Not bringing antidragon shield/super antifire', 'Getting killed by pkers on the way in', 'Standing in melee range when ranging is safer', 'Forgetting antipoison'],
    setups: {
      entry: {
        label: 'Entry Setup', cost: '~5m',
        gear: { head: 'Void Ranger Helm', neck: 'Amulet of Fury', cape: 'Ava\'s Accumulator', body: 'Void Knight Top', legs: 'Void Knight Robe', hands: 'Void Knight Gloves', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Rune Crossbow', shield: 'Dragonfire Ward', ammo: 'Diamond Bolts (e)' },
        inventory: [
          { item: 'Super Antifire Potion (4)', qty: 2, purpose: 'ESSENTIAL - removes dragonfire damage', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer restoration', important: true },
          { item: 'Ranging Potion (4)', qty: 1, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 12, purpose: 'Food', important: true },
          { item: 'Teleport Tab', qty: 2, purpose: 'Emergency escape from pkers', important: true },
        ],
        prayers: ['Eagle Eye', 'Protect from Missiles (if pkers threaten)'],
        note: 'The Dragonfire Ward removes some dragonfire. Pair with Super Antifire for full immunity. ALWAYS have a teleport for pkers.',
        estCostPerTrip: '30k–60k'
      },
      standard: {
        label: 'Standard', cost: '~30m',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Dragon Hunter Crossbow', shield: 'Dragonfire Ward', ammo: 'Ruby Bolts (e)' },
        inventory: [
          { item: 'Super Antifire Potion (4)', qty: 2, purpose: 'Dragonfire immunity', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 1, purpose: 'Sustained ranged boost', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo food', important: false },
          { item: 'Teleport Tab', qty: 2, purpose: 'Escape pkers', important: true },
        ],
        prayers: ['Rigour', 'Protect from Missiles situationally'],
        note: 'Dragon Hunter Crossbow has a 30% accuracy boost AND 25% damage boost vs dragons. It\'s significantly better than ACB here.',
        estCostPerTrip: '40k–80k'
      },
      bis: {
        label: 'Best In Slot', cost: '~300m',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Dragon Hunter Crossbow', shield: 'Dragonfire Ward', ammo: 'Diamond Bolts (e)' },
        inventory: [
          { item: 'Super Antifire Potion (4)', qty: 2, purpose: 'Dragonfire immunity', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
          { item: 'Teleport Tab', qty: 2, purpose: 'Exit', important: true },
        ],
        prayers: ['Rigour'],
        note: 'With Rigour and DHCB, kills are very fast. Ruby bolts for high HP phase, Diamond bolts when lower.',
        estCostPerTrip: '60k–100k'
      }
    },
    drops: { avgPerKill: '30k–100k', uniqueDrops: ['Dragon Pickaxe (5.5m)', 'Dragon Med Helm', 'KBD Heads (black d\'hide trim)', 'Draconic Visage'] },
    gpPerHour: '600k–1.5m', killsPerHour: '20–35',
    location: {
      area: 'King Black Dragon Lair, Wilderness Volcano (level 40-44 Wilderness)',
      fastestRoute: 'Burning Amulet to Lava Maze Dungeon, then run south.',
      alternatives: ['Games Necklace to Corporeal Beast cave (walk through Wilderness)'],
      teleports: ['Burning Amulet (Lava Maze)'],
      notes: 'Wilderness — risk of PKers. Only bring what you can afford to lose. Use Venenatis Essence if worried about being teleblocked.',
    },
  },

  giantMole: {
    id: 'giantMole', name: 'Giant Mole', shortName: 'Mole', emoji: '🦔',
    category: 'boss', difficulty: 1, difficultyLabel: 'Beginner',
    combatLevel: 230, hitpoints: 200,
    description: 'Underground boss under Falador Park. First boss many ironmen and early-game accounts take on. Unique "burrowing" mechanic. Mole claws/skin used for bird house upgrades.',
    why: 'Excellent beginner boss. Very forgiving, great for practicing basic mechanics and prayer usage. Drops Mole Claws/Skin which can be traded with Wyson for bird nests containing seeds/onyx bolt tips.',
    requirements: { slayer: null, quests: ['Falador Medium Diary for candles'], notes: 'Bring a spade to enter. Falador shield 3/4 shows mole location when burrowing.' },
    recommendedStats: { attack: 60, strength: 60, defence: 60, prayer: 43 },
    weaknesses: { melee: 'excellent', ranged: 'good', magic: 'average' },
    recommendedStyle: 'melee',
    whyStyle: 'Melee is the fastest and most efficient. The mole can be easily cornered in its tunnels.',
    mechanics: [
      { name: 'Burrowing', danger: 'low', description: 'When taking enough damage, the mole burrows and moves to a random tunnel. You must chase it.', tip: 'Falador Shield 3 or 4 shows exactly where it went. Otherwise check all tunnels.' },
    ],
    commonMistakes: ['Not bringing a light source (gets dark underground)', 'Standing on the path when mole burrows and loses you', 'Forgetting to bring a spade'],
    setups: {
      entry: {
        label: 'Budget Setup', cost: '<5m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Barrows Gloves', feet: 'Dragon Boots', ring: 'Berserker Ring (i)', weapon: 'Abyssal Whip', shield: 'Dragon Defender' },
        inventory: [
          { item: 'Super Combat Potion', qty: 1, purpose: 'Attack/Strength/Defence boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 14, purpose: 'Food', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Very easy boss. You can afford to bring less food once you know the tunnels. Protect from melee eliminates almost all damage.',
        estCostPerTrip: '5k–15k'
      },
      standard: {
        label: 'Standard', cost: '~20m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 1, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 1, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'With Fang and Piety, kills are very quick. Minimal supplies needed.',
        estCostPerTrip: '5k–10k'
      },
      bis: {
        label: 'Max Efficiency', cost: '~200m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 1, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 1, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Very fast kills. Mainly here for completion — there are better GP/hr activities with this gear.',
        estCostPerTrip: '3k–8k'
      }
    },
    drops: { avgPerKill: '20k–50k', uniqueDrops: ['Mole Claw (trade for bird nests)', 'Mole Skin (trade for bird nests)'] },
    gpPerHour: '200k–500k', killsPerHour: '40–70',
    location: {
      area: 'Falador Park, Falador',
      fastestRoute: 'Falador teleport then run to park then dig with spade.',
      alternatives: ['Explorer\'s Ring 3/4 teleport'],
      teleports: ['Falador teleport'],
      notes: 'Bring a spade to dig into the mole\'s lair. Falador Shield 3 or 4 lets you locate the mole when it burrows.',
    },
  },

  dagannoths: {
    id: 'dagannoths', name: 'Dagannoth Kings', shortName: 'DKs', emoji: '👑',
    category: 'boss', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 303, hitpoints: 255,
    description: 'Three Dagannoth Kings located in Waterbirth Island. Rex (melee), Prime (magic), Supreme (ranged). Each drops a unique Berserker/Seers/Archers Ring.',
    why: 'Excellent source of combat rings (Berserker, Seers, Archers, Warrior). These rings are mandatory for mid-game bis setups. Can be done alone but more efficient with 2–3 players.',
    requirements: { slayer: null, quests: ['Lunar Diplomacy OR Horror from the Deep for access'], notes: 'Bring a Rune thrownaxe to open gates. Very dangerous — three kings hitting simultaneously will kill you quickly if unprepared.' },
    recommendedStats: { attack: 80, ranged: 80, magic: 80, defence: 80, prayer: 70, hitpoints: 85 },
    weaknesses: { melee: 'varies-per-king', ranged: 'varies-per-king', magic: 'varies-per-king' },
    recommendedStyle: 'melee',
    whyStyle: 'Rex is weak to magic; Prime is weak to ranged; Supreme is weak to melee. Most soloers focus on Rex (drops Berserker Ring) using magic while safespotting the others.',
    mechanics: [
      { name: 'Three Kings Simultaneous', danger: 'high', description: 'All three kings can attack you at once. Each uses a different style.', tip: 'Solo: hide between the kings. Safe spot behind pillars. Pray against the most dangerous style for your setup.' },
      { name: 'Rex Melee', danger: 'high', description: 'Rex smashes for high melee damage.', tip: 'Protect from Melee when Rex is on you. Rex is magic-weak — Trident/Shadow kills him fastest.' },
      { name: 'Prime Magic', danger: 'medium', description: 'Prime uses powerful magic attacks.', tip: 'Protect from Magic if Prime is in range.' },
    ],
    commonMistakes: ['Getting hit by all three at once without prayer', 'Not bringing Rune thrownaxe to open doors', 'Forgetting to re-pray after switching targets'],
    setups: {
      entry: {
        label: 'Rex Focus (Solo)', cost: '~15m',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Trident of the Seas', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer for protect from melee', important: true },
          { item: 'Super Restore (4)', qty: 2, purpose: 'Restore prayer + stats', important: true },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Runes', important: true },
        ],
        prayers: ['Protect from Melee (vs Rex)', 'Protect from Magic (vs Prime)'],
        note: 'Focus solely on Rex for Berserker Ring drops. Use the pillar to safespot Prime and Supreme. Trident kills Rex efficiently.',
        estCostPerTrip: '40k–80k'
      },
      standard: {
        label: 'Standard Setup', cost: '~50m',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo food', important: false },
        ],
        prayers: ['Protect from Melee / Magic per king'],
        note: 'Sang staff heals as you damage Rex, making trips longer. Very efficient ring farming.',
        estCostPerTrip: '50k–100k (Sang charges)'
      },
      bis: {
        label: 'Trio Method', cost: '~50m each',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'Infernal Cape', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: 'Tumeken\'s Shadow', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: false },
        ],
        prayers: ['Piety / Augury as appropriate'],
        note: 'In a trio, each player focuses on one king matching their weakness. All ring types drop from their respective king. Much faster kills/hr.',
        estCostPerTrip: '50k–120k'
      }
    },
    drops: { avgPerKill: '30k–100k per kill', uniqueDrops: ['Berserker Ring (2.5m)', 'Archers\' Ring (3m)', 'Seers\' Ring (1m)', 'Warrior Ring (0.5m)', 'Dragon Axe (6m)'] },
    gpPerHour: '500k–1.5m', killsPerHour: '20–40 (combined kings)',
    location: {
      area: 'Waterbirth Island Dungeon, east of Rellekka',
      fastestRoute: 'Waterbirth Island teleport (Lunar Magic) or Peer the Seer in Rellekka then row to island.',
      alternatives: ['Fairy ring A-J-P then run to docks, take boat to island'],
      teleports: ['Waterbirth Island teleport (Lunar)', 'Enchanted Lyre'],
      notes: 'All three kings are in the same room — bring someone to hold the doors or use specific gear to pass safely solo. Ranging from safespot is essential.',
    },
  },

  corporealBeast: {
    id: 'corporealBeast', name: 'Corporeal Beast', shortName: 'Corp', emoji: '👻',
    category: 'boss', difficulty: 3, difficultyLabel: 'Advanced',
    combatLevel: 785, hitpoints: 2000,
    description: 'Enormous spectral beast with 2000 HP. Only spears deal full damage. Drops the Elysian, Arcane, and Spectral Spirit Shields — some of the most defensive items in the game.',
    why: 'Spirit Shields (Arcane, Spectral, Elysian) are valuable late-game defensive items. Elysian alone is worth ~500m+. Best done in teams of 3–10, where kills become very fast.',
    requirements: { slayer: null, quests: ['Summer\'s End (for access)'], notes: 'Best in team. Solo is possible but slow (2000HP takes 5+ minutes). Non-spear weapons deal HALF damage — always use a spear or Hasta.' },
    recommendedStats: { attack: 85, strength: 90, defence: 80, prayer: 74, hitpoints: 85 },
    weaknesses: { melee: 'excellent', ranged: 'poor', magic: 'poor' },
    recommendedStyle: 'melee',
    whyStyle: 'ONLY spears/hastas deal full damage. All other weapons deal 50% damage. Zamorakian hasta is the standard weapon.',
    mechanics: [
      { name: 'Core Summon', danger: 'high', description: 'Summons a dark core that latches onto a player, draining spec energy. If not killed quickly it can wipe the team.', tip: 'Focus fire the dark core immediately when it spawns. Everyone switches to it.' },
      { name: 'Half Damage', danger: 'high', description: 'Non-spear/hasta weapons deal 50% reduced damage.', tip: 'Always equip a Zamorakian Spear or Hasta. Bring it even if you have a spec weapon.' },
      { name: 'Magic Attacks', danger: 'medium', description: 'Corp hits through prayer with magic. Pray melee.', tip: 'Protect from Melee blocks its melee hits; its magic attacks still hit through but for less.' },
    ],
    commonMistakes: ['Using a non-spear weapon and doing half damage', 'Not killing the dark core immediately', 'Soloing without high enough stats making trips inefficient'],
    setups: {
      entry: {
        label: 'Team Setup', cost: '~30m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: 'Zamorakian Hasta', shield: 'Dragon Defender' },
        inventory: [
          { item: 'Super Combat Potion', qty: 2, purpose: 'Melee boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo food', important: false },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'In a team of 5–10 players, kills are very fast. Hasta is essential. Pray melee always.',
        estCostPerTrip: '50k–100k'
      },
      standard: {
        label: 'Standard Solo', cost: '~50m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: 'Zamorakian Hasta', shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Sustained melee boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer for long kill', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo healing', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Solo kills take 3–6 minutes. Bring extra prayer potions for the longer fights.',
        estCostPerTrip: '100k–200k'
      },
      bis: {
        label: 'Efficient Team', cost: '~200m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: 'Zamorakian Hasta', shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'With a full team at BiS, Corp dies in under 60 seconds. Massive GP/hr from shield drops.',
        estCostPerTrip: '50k–100k'
      }
    },
    drops: { avgPerKill: '100k–500k', uniqueDrops: ['Elysian Sigil (→ Elysian Spirit Shield ~500m)', 'Arcane Sigil (→ Arcane Spirit Shield ~100m)', 'Spectral Sigil (→ Spectral Spirit Shield ~40m)', 'Holy Elixir'] },
    gpPerHour: '500k–3m (team)', killsPerHour: '4–20 (team dependent)',
    location: {
      area: 'Corporeal Beast lair, north-east Wilderness (level 21)',
      fastestRoute: 'Games Necklace (Corporeal Beast) teleports directly outside.',
      alternatives: ['Spirit Tree (Piscatoris Fishing Colony) then run north-east'],
      teleports: ['Games Necklace (Corporeal Beast option)'],
      notes: 'Wilderness — some PvP risk but relatively low. Non-spear weapons deal half damage; always use a Spear or Hasta. Highly recommended to use the Giants\' Den (if accessible) for even closer access.',
    },
  },

  // ── MID GAME ──────────────────────────────────────────────────────────────

  commanderZilyana: {
    id: 'commanderZilyana', name: 'Commander Zilyana', shortName: 'Sara', emoji: '✨',
    category: 'gwd', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 596, hitpoints: 800,
    description: 'Saradomin boss in the God Wars Dungeon. She and her bodyguards use melee and magic. Drops the Saradomin Sword, Armadyl Crossbow, and Saradomin Hilt.',
    why: 'The Armadyl Crossbow is a top-tier ranged spec weapon worth ~15m. Saradomin Sword is also useful. Solid mid-game money with consistent 1–2m/hr.',
    requirements: { slayer: null, quests: [], notes: '70 Agility required to access Sara\'s room via shortcut. 40 kills required in the outer GWD without being attacked.' },
    recommendedStats: { ranged: 80, prayer: 70, defence: 75, agility: 70 },
    weaknesses: { melee: 'poor', ranged: 'excellent', magic: 'good' },
    recommendedStyle: 'ranged',
    whyStyle: 'Ranging Sara and her bodyguards allows you to attack from distance and reduce incoming damage. She is very weak to ranged.',
    mechanics: [
      { name: 'Minion Aggro', danger: 'medium', description: 'Her 3 bodyguards attack alongside her. They have different combat styles.', tip: 'Kill Starlight (melee) and Bree (ranged) first, leave Growler (magic) if you\'re praying magic.' },
      { name: 'Magic Attack', danger: 'medium', description: 'Zilyana fires rapid magic bolts.', tip: 'Protect from Magic blocks her magic. Bodyguards also attack — pray the most dangerous style.' },
    ],
    commonMistakes: ['Not getting 40 killcount before entering', 'Forgetting 70 Agility for the shortcut', 'Not killing bodyguards fast enough', 'Running out of prayer too quickly'],
    setups: {
      entry: {
        label: 'Entry Setup', cost: '~20m',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Armadyl Crossbow', shield: 'Twisted Buckler', ammo: 'Diamond Bolts (e)' },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer restoration', important: true },
          { item: 'Ranging Potion (4)', qty: 1, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo food', important: false },
        ],
        prayers: ['Eagle Eye or Rigour', 'Protect from Magic'],
        note: 'GWD is prayer-intensive. Bring 4+ prayer pots. Kill minions quickly — Starlight first.',
        estCostPerTrip: '50k–100k'
      },
      standard: {
        label: 'Standard', cost: '~60m',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Toxic Blowpipe', shield: null, ammo: 'Dragon Darts' },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost sustained', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: false },
        ],
        prayers: ['Rigour', 'Protect from Magic'],
        note: 'Blowpipe is very fast at Sara due to 2t attack speed. Melts her and minions.',
        estCostPerTrip: '100k–180k'
      },
      bis: {
        label: 'Best In Slot', cost: '~200m',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Twisted Bow', shield: null, ammo: 'Dragon Arrows' },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Rigour', 'Protect from Magic'],
        note: 'Zilyana has 100 Magic level — TBow performs very well here. Fast kills with minimal food needed.',
        estCostPerTrip: '80k–150k'
      }
    },
    drops: { avgPerKill: '100k–300k', uniqueDrops: ['Armadyl Crossbow (15m)', 'Saradomin Sword (7m)', 'Saradomin Hilt (→ Saradomin Godsword)', 'Saradomin Armor pieces'] },
    gpPerHour: '1m–3m', killsPerHour: '15–35',
    location: {
      area: 'God Wars Dungeon — Saradomin\'s Encampment (north-east area)',
      fastestRoute: 'Trollheim Teleport then run to GWD then navigate north-east.',
      alternatives: ['Ghommal\'s Hilt teleport'],
      teleports: ['Trollheim teleport', 'Ghommal\'s Hilt'],
      notes: '40 Saradomin follower killcount required. 70 Agility is highly recommended — it unlocks the shortcut that significantly speeds up access through the dungeon.',
    },
  },

  kril: {
    id: 'kril', name: "K'ril Tsutsaroth", shortName: 'Zammy', emoji: '😈',
    category: 'gwd', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 650, hitpoints: 700,
    description: "Zamorak boss in God Wars Dungeon. Hits very hard with melee and his minions use multiple styles. Drops the Staff of the Dead and Zamorakian Spear.",
    why: "Staff of the Dead is a solid magic weapon with a spec that reduces damage by 50%. Zamorakian Spear is essential for Corporeal Beast. Decent GP/hr at 1–2m/hr.",
    requirements: { slayer: null, quests: [], notes: '40 Zamorak killcount required. Extremely dangerous if unprepared — his bodyguards can hit through prayer.' },
    recommendedStats: { attack: 80, strength: 85, defence: 80, prayer: 70, hitpoints: 85 },
    weaknesses: { melee: 'good', ranged: 'excellent', magic: 'poor' },
    recommendedStyle: 'melee',
    whyStyle: 'Melee is efficient with protect from melee. K\'ril hits very hard with melee so prayer is essential.',
    mechanics: [
      { name: 'Tstanon Karlak', danger: 'high', description: 'Melee minion that hits extremely hard.', tip: 'Kill this minion first. He hits through prayer sometimes and can combo you.' },
      { name: 'K\'ril Rapid Hits', danger: 'high', description: 'K\'ril can hit rapidly in succession, especially if prayer drops.', tip: 'Never let prayer drop to 0. Have piety active at all times.' },
    ],
    commonMistakes: ['Prayer running out mid-kill', 'Not getting 40 killcount beforehand', 'Forgetting protect from melee', 'Attacking before killing minions'],
    setups: {
      entry: {
        label: 'Entry Setup', cost: '~20m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Super Combat Potion', qty: 2, purpose: 'Melee boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer critical here', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo healing', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Kill minions quickly. Tstanon hits very hard — prioritise him. Never let prayer run out.',
        estCostPerTrip: '60k–120k'
      },
      standard: {
        label: 'Standard', cost: '~50m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Fang\'s high accuracy makes this consistent. Divine potions save prayer pots.',
        estCostPerTrip: '60k–120k'
      },
      bis: {
        label: 'Best In Slot', cost: '~200m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Very fast kills with Torva + Fang. Most efficient gear setup.',
        estCostPerTrip: '50k–100k'
      }
    },
    drops: { avgPerKill: '100k–300k', uniqueDrops: ['Staff of the Dead (10m)', 'Zamorakian Spear (4m)', 'Zamorak Hilt (→ Zamorak Godsword)', 'Steam Battlestaff (1m)'] },
    gpPerHour: '1m–2.5m', killsPerHour: '20–40',
    location: {
      area: 'God Wars Dungeon — Zamorak\'s Fortress (south-east area)',
      fastestRoute: 'Trollheim Teleport then run to GWD then navigate south-east.',
      alternatives: ['Ghommal\'s Hilt teleport'],
      teleports: ['Trollheim teleport', 'Ghommal\'s Hilt'],
      notes: '40 Zamorak follower killcount required. K\'ril and his minions are extremely dangerous — bodyguard Balfrug can cast magic attacks through Protect from Magic. Safespotting with ranged is possible.',
    },
  },

  kalphiteQueen: {
    id: 'kalphiteQueen', name: 'Kalphite Queen', shortName: 'KQ', emoji: '🐛',
    category: 'boss', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 333, hitpoints: 255,
    description: 'Giant kalphite boss in the Kalphite Lair. Has two phases: first immune to magic/ranged, second immune to melee. Dragon chainbody and Dragon 2h sword are rare drops.',
    why: 'Drops Kalphite Princess (pet), Dragon Chainbody, and is a good melee training boss. Notably a source of the Jar of Sand. Not particularly efficient GP but unique drops.',
    requirements: { slayer: null, quests: [], notes: 'Requires Shantay Pass area access. Bring anti-insect repellant. Two phases require different combat styles — carry both melee and ranged/magic.' },
    recommendedStats: { attack: 75, strength: 80, ranged: 75, prayer: 70, hitpoints: 75 },
    weaknesses: { melee: 'phase1-immune/phase2-excellent', ranged: 'phase1-excellent/phase2-immune', magic: 'varies' },
    recommendedStyle: 'melee',
    whyStyle: 'Use ranged for phase 1 (immune to melee), then switch to melee for phase 2. Bring both setups.',
    mechanics: [
      { name: 'Phase 1 - Ranged/Magic Phase', danger: 'medium', description: 'Phase 1 KQ is immune to melee. Use ranged or magic.', tip: 'Hit her until she\'s at 0 HP, then she switches to phase 2.' },
      { name: 'Phase 2 - Melee Phase', danger: 'high', description: 'Phase 2 KQ is immune to ranged and magic. Use melee. She hits very hard.', tip: 'Switch to melee immediately. Protect from Melee is essential here.' },
      { name: 'Scabaras Minions', danger: 'medium', description: 'Kalphite Soldiers and Guardians in the lair will attack you on the way.', tip: 'Run past them. Use a cannon in the tunnel to clear them quickly.' },
    ],
    commonMistakes: ['Not bringing both melee and ranged setups', 'Forgetting protect from melee in phase 2', 'Getting overwhelmed by minions in the tunnel'],
    setups: {
      entry: {
        label: 'Dual Style Setup', cost: '~20m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Dragon Defender' },
        inventory: [
          { item: 'Rune Crossbow', qty: 1, purpose: 'Phase 1 ranged (swap in)', important: true },
          { item: 'Diamond Bolts (e)', qty: 50, purpose: 'Ammo for phase 1', important: true },
          { item: 'Super Combat Potion', qty: 2, purpose: 'Melee boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
        ],
        prayers: ['Eagle Eye (phase 1)', 'Piety + Protect from Melee (phase 2)'],
        note: 'Use crossbow for phase 1, switch to Fang for phase 2. Keep protect from melee up in phase 2 at all costs.',
        estCostPerTrip: '40k–80k'
      },
      standard: {
        label: 'Standard', cost: '~50m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Toxic Blowpipe', qty: 1, purpose: 'Phase 1 ranged weapon', important: true },
          { item: 'Dragon Darts', qty: 100, purpose: 'Blowpipe ammo', important: true },
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: false },
        ],
        prayers: ['Rigour (p1)', 'Piety + Protect from Melee (p2)'],
        note: 'Blowpipe melts phase 1. Switch to Fang for phase 2. Fast kills.',
        estCostPerTrip: '60k–100k'
      },
      bis: {
        label: 'Best In Slot', cost: '~300m',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Toxic Blowpipe', shield: null, ammo: 'Dragon Darts' },
        inventory: [
          { item: "Osmumten's Fang", qty: 1, purpose: 'Phase 2 melee weapon', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Melee boost p2', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Rigour (p1)', 'Piety + Protect from Melee (p2)'],
        note: 'Fastest kills — blowpipe dominates phase 1, Fang finishes phase 2. Very efficient.',
        estCostPerTrip: '80k–150k'
      }
    },
    drops: { avgPerKill: '50k–200k', uniqueDrops: ['Dragon Chainbody (5m)', 'Dragon 2h Sword (6m)', 'Kalphite Princess (pet)', 'Jar of Sand'] },
    gpPerHour: '400k–1.2m', killsPerHour: '20–35',
    location: {
      area: 'Kalphite Cave, east of Shantay Pass (Al Kharid Desert)',
      fastestRoute: 'Kalphite teleport (Slayer ring) then run through cave.',
      alternatives: ['Shantay Pass teleport then run south-east to cave entrance'],
      teleports: ['Slayer ring (Kalphite Cave)', 'Pharaoh\'s Sceptre'],
      notes: 'Both phases require different combat styles — melee for P2, mage/ranged for P1. Bring energy potions/graceful for the cave run. A rope is needed the first time to enter.',
    },
  },

  nex: {
    id: 'nex', name: 'Nex', shortName: 'Nex', emoji: '🦅',
    category: 'boss', difficulty: 3, difficultyLabel: 'Advanced',
    combatLevel: 1001, hitpoints: 3400,
    description: 'Ancient Zarosian boss in the Ancient Prison (God Wars Dungeon). She has 5 phases and drops Torva armour, Zaryte components, and the Nihil Shard.',
    why: 'One of the best GP/hr activities in the game. Torva pieces alone are 100-150m each, Zaryte Vambraces are 50m, and the Nihil shard upgrades the Armadyl Crossbow. Team kills are fast and consistent.',
    requirements: { slayer: null, quests: ['Desert Treasure (40 ancient kills for access)'], notes: '40 kills of each GWD faction required just to access her room. This takes ~40 minutes. Highly recommended: 90+ in all combat stats and Rigour/Piety.' },
    recommendedStats: { ranged: 90, prayer: 74, hitpoints: 90, defence: 80 },
    weaknesses: { melee: 'good', ranged: 'excellent', magic: 'good' },
    recommendedStyle: 'ranged',
    whyStyle: 'Ranged deals full damage across all phases. Melee cannot follow Nex in some phases. Twisted Bow is BiS but DHCB is excellent value.',
    mechanics: [
      { name: 'Smoke Phase', danger: 'high', description: 'Nex says "Fill my soul with smoke!" — moves to center. Players must avoid standing in smoke clouds.', tip: 'Move away from smoke patches. She can heal via blood if players stand in smoke.' },
      { name: 'Shadow Phase', danger: 'medium', description: 'Darkness covers floor. She uses rapid magic attacks.', tip: 'Stand close to her. The darkness reduces your attack range but not melee/adjacent ranged.' },
      { name: 'Blood Phase', danger: 'high', description: 'She syphons HP from players for massive heals.', tip: 'Kill blood sacacrifices (blood reavers) immediately. Each one she syphons heals her 900 HP.' },
      { name: 'Ice Phase', danger: 'high', description: 'She freezes a player and forms a cage. Other players must free them.', tip: 'Run to frozen player and click them to free. Timing is critical.' },
      { name: 'Zaros Phase', danger: 'high', description: 'Final phase — highest DPS. She calls Zaros to deal massive damage if a player is targeted.', tip: 'When targeted, run under Nex. Other players move away. DPS race to kill her.' },
    ],
    commonMistakes: ['Not killing blood reavers fast enough (she heals 900 HP each)', 'Not freeing frozen teammates', 'Standing in smoke during smoke phase', 'Not switching prayer between phases'],
    setups: {
      entry: {
        label: 'Team Learning', cost: '~60m',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Dragon Hunter Crossbow', shield: 'Twisted Buckler', ammo: 'Ruby Bolts (e)' },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer essential for 5 phases', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo food', important: true },
          { item: 'Saradomin Brew (4)', qty: 2, purpose: 'Emergency HP', important: false },
        ],
        prayers: ['Rigour', 'Protect from Magic (most phases)', 'Protect from Missiles (when announced)'],
        note: 'Start with a team of 5–7 for learning. Call out phases and coordinate blood reaver kills. DHCB is great value here.',
        estCostPerTrip: '100k–200k'
      },
      standard: {
        label: 'Efficient Team', cost: '~150m',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Twisted Bow', shield: null, ammo: 'Dragon Arrows' },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
          { item: 'Saradomin Brew (4)', qty: 2, purpose: 'Emergency', important: false },
        ],
        prayers: ['Rigour', 'Protect from Magic'],
        note: 'Twisted Bow excels at Nex — she has very high magic level. Sub-2-minute kills in team.',
        estCostPerTrip: '80k–150k'
      },
      bis: {
        label: 'Best In Slot', cost: '~400m',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Ultor Ring', weapon: 'Twisted Bow', shield: null, ammo: 'Dragon Arrows' },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
          { item: 'Saradomin Brew (4)', qty: 2, purpose: 'Emergency', important: false },
        ],
        prayers: ['Rigour', 'Protect from Magic'],
        note: 'TBow + Ultor Ring is peak ranged damage. Fastest kills. Massive GP/hr from Torva drops.',
        estCostPerTrip: '80k–150k'
      }
    },
    drops: { avgPerKill: '500k–2m', uniqueDrops: ['Torva Full Helm (130m)', 'Torva Platebody (150m)', 'Torva Platelegs (120m)', 'Zaryte Components (→ Vambraces 50m)', 'Nihil Shard (→ Zaryte Bow upgrade)'] },
    gpPerHour: '3m–10m', killsPerHour: '10–30 (team dependent)',
    location: {
      area: 'God Wars Dungeon — Ancient Prison (deep within GWD)',
      fastestRoute: 'Frozen Key (assembled from all 4 GWD generals) then enter Ancient Prison via GWD.',
      alternatives: ['Ancient Talisman access via quests'],
      teleports: ['Trollheim teleport then navigate to GWD'],
      notes: 'Group boss — recommended 3-10 players for efficient kills. Frozen Key piece from each GWD boss is needed. Ancient Prison is accessed through a door in the main GWD chamber.',
    },
  },

  // ── WILDERNESS ─────────────────────────────────────────────────────────────

  scorpia: {
    id: 'scorpia', name: 'Scorpia', shortName: 'Scorpia', emoji: '🦂',
    category: 'wilderness', difficulty: 1, difficultyLabel: 'Easy',
    combatLevel: 225, hitpoints: 254,
    description: 'Wilderness Slayer boss in the Scorpion Pit (level 54-56 Wilderness). Drops the Odium Ward, Malediction Ward, and Scorpia\'s offspring.',
    why: 'Odium Ward (10m) and Malediction Ward (2m) are valuable drops. Fast kills and consistent GP. Be aware of pkers — she\'s deep wilderness.',
    requirements: { slayer: null, quests: [], notes: 'Wilderness risk — bring minimum gear. PvP items only. Never bring gear you can\'t afford to lose.' },
    recommendedStats: { magic: 75, prayer: 43, hitpoints: 70 },
    weaknesses: { melee: 'poor', ranged: 'average', magic: 'excellent' },
    recommendedStyle: 'magic',
    whyStyle: 'Magic allows safespotting and fast kills. Her guards are very aggressive so magic AoE helps.',
    mechanics: [
      { name: 'Guards', danger: 'medium', description: 'Two Scorpia\'s Guardians protect her and can heal her.', tip: 'Kill guards immediately — they heal Scorpia if left alive.' },
      { name: 'Venom Attack', danger: 'medium', description: 'Scorpia can inflict venom.', tip: 'Bring Anti-Venom+ or Antidote++ to cure venom.' },
    ],
    commonMistakes: ['Bringing expensive gear and dying to pkers', 'Not killing guards before focusing Scorpia', 'Forgetting anti-venom'],
    setups: {
      entry: {
        label: 'Budget Wilderness', cost: 'Sacrificial',
        gear: { head: 'Chaos Druidic Staff', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Mystic Robe Top', legs: 'Mystic Robe Bottom', hands: 'Barrows Gloves', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Ancient Staff', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Anti-Venom+', qty: 2, purpose: 'Venom cure', important: true },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
          { item: 'Teleport Tab', qty: 3, purpose: 'Escape pkers — multiple tabs!', important: true },
          { item: 'Blood Runes', qty: 300, purpose: 'Blood Barrage for healing', important: true },
        ],
        prayers: ['Mystic Might or Augury', 'Protect from Melee (if cornered)'],
        note: 'NEVER bring gear you can\'t afford to lose. Scorpia is in level 54-56 wilderness — pkers ARE active. Keep teleport tabs on your action bar.',
        estCostPerTrip: '30k–60k'
      },
      standard: {
        label: 'Standard Wilderness', cost: 'Minimal risk',
        gear: { head: 'Void Mage Helm', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Void Knight Top', legs: 'Void Knight Robe', hands: 'Void Knight Gloves', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Ancient Staff', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Anti-Venom+', qty: 2, purpose: 'Venom', important: true },
          { item: 'Blood Barrage Runes', qty: 400, purpose: 'Healing + damage', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Teleport Tab', qty: 3, purpose: 'Run from pkers immediately', important: true },
        ],
        prayers: ['Mystic Might'],
        note: 'Void is good value in wilderness — decent stats without excessive risk.',
        estCostPerTrip: '40k–80k'
      },
      bis: {
        label: 'Efficient (Accepted Risk)', cost: '~30m accepted loss',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Anti-Venom+', qty: 2, purpose: 'Venom cure', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Teleport Tab', qty: 3, purpose: 'Escape pkers', important: true },
        ],
        prayers: ['Augury'],
        note: 'Sang heals so you barely need food. Fast kills. Accept that you may die to pkers occasionally.',
        estCostPerTrip: '50k (Sang charges)'
      }
    },
    drops: { avgPerKill: '60k–200k', uniqueDrops: ['Odium Ward (10m)', 'Malediction Ward (2m)', 'Scorpia\'s Offspring (pet)', 'Rune pickaxe noted'] },
    gpPerHour: '800k–2m', killsPerHour: '30–60',
    location: {
      area: 'Scorpion Pit, Wilderness (level 50-55 Wilderness)',
      fastestRoute: 'Scorpia\'s Grot teleport (unlocked via Wilderness Diaries) or Burning Amulet to Lava Maze.',
      alternatives: ['Obelisk then teleport to level 50 wilderness area'],
      teleports: ['Burning Amulet (Lava Maze)', 'Wilderness teleports'],
      notes: 'Deep Wilderness — significant PKer risk. Only bring what you can afford to lose. Two guardian scorpions guard the entrance.',
    },
  },

  // ── END GAME ──────────────────────────────────────────────────────────────

  nightmare: {
    id: 'nightmare', name: 'The Nightmare', shortName: 'Nightmare', emoji: '😴',
    category: 'boss', difficulty: 3, difficultyLabel: 'Advanced',
    combatLevel: 814, hitpoints: 2500,
    description: 'Massive boss in the Sisterhood Sanctuary beneath Slepe. Unique husk mechanic. Drops highly valuable unique weapons: Inquisitor\'s Mace, Nightmare Staff, and Orbs.',
    why: 'Inquisitor\'s Mace, Nightmare Staff, and associated orbs are top-tier BiS items worth hundreds of millions each. One of the most complex group bosses with very high skill ceiling.',
    requirements: { slayer: null, quests: ['A Porcine of Interest'], notes: 'Complex mechanics require learning and coordination. Solo is possible but very challenging. Recommended team: 5–10 players for learning.' },
    recommendedStats: { attack: 90, strength: 90, defence: 85, prayer: 74, hitpoints: 90 },
    weaknesses: { melee: 'excellent', ranged: 'good', magic: 'poor' },
    recommendedStyle: 'melee',
    whyStyle: 'Melee (Inquisitor\'s style) deals maximum damage. She is weak to crush attacks specifically.',
    mechanics: [
      { name: 'Husk Summons', danger: 'high', description: 'She summons husks that latch onto players and reduce their DPS. They must be killed.', tip: 'Designate one player to kill husks. Husks left alive dramatically reduce team DPS.' },
      { name: 'Charge Mechanic', danger: 'high', description: 'Nightmare creates "charge" pillars. These must be used to push charge back to her.', tip: 'Run to the nearest pillar and interact with it when the mechanic triggers.' },
      { name: 'Sleepwalker Attacks', danger: 'medium', description: 'She summons sleepwalkers that sap prayer from players.', tip: 'AoE down sleepwalkers quickly. They drain prayer rapidly if left unchecked.' },
    ],
    commonMistakes: ['Not killing husks fast enough', 'Forgetting to use charge pillars', 'Prayer running out mid-fight', 'Not bringing Inquisitor\'s Armour for max damage'],
    setups: {
      entry: {
        label: 'Learning (Team)', cost: '~100m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer critical', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
          { item: 'Saradomin Brew (4)', qty: 2, purpose: 'Emergency HP', important: false },
        ],
        prayers: ['Piety', 'Protect from Magic or Missiles depending on phase'],
        note: 'Learn mechanics with a full team before soloing. Communicate husk/charge assignments. Bring more prayer pots than you think you need.',
        estCostPerTrip: '150k–300k'
      },
      standard: {
        label: 'Mid-Level', cost: '~150m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Piety', 'Protection prayers'],
        note: 'Solid setup. Fang handles everything competently.',
        estCostPerTrip: '120k–250k'
      },
      bis: {
        label: 'Best In Slot', cost: '~500m+',
        gear: { head: 'Inquisitor\'s Great Helm', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Inquisitor\'s Hauberk', legs: 'Inquisitor\'s Plateskirt', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: 'Inquisitor\'s Mace', shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Piety', 'Protection prayers'],
        note: 'Inquisitor\'s set with the Mace is specifically designed for this boss — huge DPS increase. Kills are very fast with a full BiS team.',
        estCostPerTrip: '150k–300k'
      }
    },
    drops: { avgPerKill: '300k–1m', uniqueDrops: ['Inquisitor\'s Mace (200m)', 'Nightmare Staff (40m)', 'Eldritch Orb + Volatile Orb + Harmonised Orb (100-400m each)', 'Inquisitor\'s Armour Set (250m)'] },
    gpPerHour: '2m–8m', killsPerHour: '5–25 (team-dependent)',
    location: {
      area: 'Sisterhood Sanctuary, beneath Slepe in Morytania',
      fastestRoute: 'Fairy ring C-I-P then enter Sisterhood Sanctuary entrance in Slepe.',
      alternatives: ['Kharyrll teleport (Ancient Magicks) then run east to Slepe'],
      teleports: ['Fairy ring C-I-P', 'Darkmeyer teleport'],
      notes: 'Group content — Nightmare is very difficult solo. Recommended 5+ players. Uses the unusual Parasites/Sleepwalker/Husks mechanic. Pay attention to prayer switching.',
    },
  },

  phantomMuspah: {
    id: 'phantomMuspah', name: 'Phantom Muspah', shortName: 'Muspah', emoji: '👁️',
    category: 'boss', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 357, hitpoints: 800,
    description: 'Post-Secrets of the North boss. Excellent starter money-maker with unique spike and shield drops used to create the Venator Bow and other upgrades.',
    why: 'One of the best bosses to learn after mid-game. Consistent 1–3m/hr. Drops Venator Shard (Venator Bow component), Spike (weapon upgrade), and Shield (armour upgrade). Very learnable mechanics.',
    requirements: { slayer: null, quests: ['Secrets of the North'], notes: 'Secrets of the North is required. Relatively short quest. Recommended: 80+ in all combat stats.' },
    recommendedStats: { ranged: 80, magic: 80, hitpoints: 80, prayer: 70 },
    weaknesses: { melee: 'average', ranged: 'good', magic: 'excellent' },
    recommendedStyle: 'magic',
    whyStyle: 'Magic deals best overall damage. Sang staff is comfortable. Shadow is overkill but works.',
    mechanics: [
      { name: 'Phase Switch', danger: 'medium', description: 'Muspah switches between melee and ranged phases. Prayer accordingly.', tip: 'Watch for the animation — melee phase protect from melee, ranged phase protect from missiles.' },
      { name: 'Healing Spikes', danger: 'medium', description: 'Spikes appear on floor and heal Muspah if not destroyed.', tip: 'Destroy spikes quickly. They heal significant HP if left up.' },
      { name: 'Teleport Attack', danger: 'high', description: 'Muspah teleports and fires a powerful magic blast.', tip: 'When she teleports, move to avoid being in her line of sight. Protect from Magic.' },
    ],
    commonMistakes: ['Not destroying healing spikes quickly', 'Wrong prayer during phase transitions', 'Standing still during teleport attack'],
    setups: {
      entry: {
        label: 'Entry Setup', cost: '~20m',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Trident of the Seas', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: false },
          { item: 'Rune Pouch', qty: 1, purpose: 'Runes', important: false },
        ],
        prayers: ['Mystic Might or Augury', 'Protect from Melee/Missiles per phase'],
        note: 'Straightforward once you learn the phase switches. Bring enough prayer for extended kills.',
        estCostPerTrip: '40k–80k'
      },
      standard: {
        label: 'Standard', cost: '~50m',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Augury', 'Protect from Melee/Missiles'],
        note: 'Sang heals through the fight, making trips long. Very efficient GP/hr.',
        estCostPerTrip: '60k–100k (Sang charges)'
      },
      bis: {
        label: 'Best In Slot', cost: '~800m',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'Ava\'s Assembler', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: 'Tumeken\'s Shadow', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Augury', 'Protect from Melee/Missiles'],
        note: 'Shadow makes this trivial. Very fast kills, excellent GP/hr.',
        estCostPerTrip: '150k–300k (Shadow charges)'
      }
    },
    drops: { avgPerKill: '80k–400k', uniqueDrops: ['Venator Shard (→ Venator Bow)', 'Chromium Ingot (skilling item)', 'Ancient Icon (→ Ancient Sceptre)', 'Musph Remains (pet)'] },
    gpPerHour: '1.5m–4m', killsPerHour: '15–30',
    location: {
      area: 'Quetzacalli Gorge, east of Nardah',
      fastestRoute: 'Nardah teleport then run east.',
      alternatives: ['Fairy ring D-L-Q then run east'],
      teleports: ['Nardah teleport (Desert amulet 4)', 'Fairy ring D-L-Q'],
      notes: 'Requires Secrets of the North quest completion. Phantom Muspah has 4 distinct phases — each weak to different styles. Bring both ranged and melee gear for maximum efficiency.',
    },
  },

  vardorvis: {
    id: 'vardorvis', name: 'Vardorvis', shortName: 'Vardorvis', emoji: '🪓',
    category: 'dt2', difficulty: 3, difficultyLabel: 'Advanced',
    combatLevel: 572, hitpoints: 1040,
    description: 'Desert Treasure II boss in the Stranglewood. One of four DT2 bosses. Drops the Ultor Ring (best melee ring) and Bellator Ring (best spec ring), plus the Executioner\'s Axe upgrade.',
    why: 'Ultor Ring (~80m) is the best-in-slot melee ring, replacing Berserker Ring (i). Highly profitable once mechanics are mastered. One of the more mechanically demanding solo bosses.',
    requirements: { slayer: null, quests: ['Desert Treasure II - The Fallen Empire'], notes: 'DT2 must be completed. Advanced movement-based mechanics. Recommended: 90+ combat stats.' },
    recommendedStats: { attack: 90, strength: 90, defence: 85, prayer: 74, hitpoints: 90 },
    weaknesses: { melee: 'excellent', ranged: 'good', magic: 'average' },
    recommendedStyle: 'melee',
    whyStyle: 'Melee is the most efficient style. High crush accuracy matters here.',
    mechanics: [
      { name: 'Axes', danger: 'high', description: 'Flying axes shoot across the arena. Dodge them by stepping out of their path.', tip: 'Watch the animation — step perpendicular to the axe trajectory.' },
      { name: 'Tentacles', danger: 'medium', description: 'Ground tentacles pop up dealing rapid damage.', tip: 'Move off the tentacle spots immediately. Standing in them deals heavy damage.' },
      { name: 'Head Slam', danger: 'high', description: 'Vardorvis slams his head into the ground for massive damage.', tip: 'When he winds up, move away or pray protect from melee.' },
    ],
    commonMistakes: ['Standing in tentacle spots', 'Getting hit by multiple axes at once', 'Not bringing enough prayer potions'],
    setups: {
      entry: {
        label: 'Learning Setup', cost: '~40m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer critical', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Focus on dodging axes before worrying about DPS. Survival first when learning. Fang\'s accuracy is excellent here.',
        estCostPerTrip: '80k–150k'
      },
      standard: {
        label: 'Standard', cost: '~80m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Once comfortable with axe dodging, kills become very consistent.',
        estCostPerTrip: '60k–120k'
      },
      bis: {
        label: 'Best In Slot', cost: '~300m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Ultor Ring', weapon: 'Scythe of vitur', shield: null },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Scythe makes short work of Vardorvis. Very fast kills with solid mechanics knowledge.',
        estCostPerTrip: '200k (Scythe charges) + 80k supplies'
      }
    },
    drops: { avgPerKill: '150k–500k', uniqueDrops: ['Ultor Ring (80m)', 'Bellator Ring (20m)', 'Executioner\'s Axe Head (→ upgrade)', 'Virtus pieces'] },
    gpPerHour: '2m–5m', killsPerHour: '15–30',
    location: {
      area: 'Stranglewood, north of Draynor Village area',
      fastestRoute: 'Lesnar\'s house teleport then run north.',
      alternatives: ['Fairy ring A-L-P then run north to Stranglewood entrance'],
      teleports: ['Stranglewood teleport (after DT2)'],
      notes: 'Requires Desert Treasure II. Vardorvis has an extremely distinctive axe-dodging mechanic and spike-dodge mechanic. Highly recommended to watch a guide before first attempt.',
    },
  },

  yama: {
    id: 'yama', name: 'Yama', shortName: 'Yama', emoji: '😈',
    category: 'boss', difficulty: 3, difficultyLabel: 'Advanced',
    combatLevel: 700, hitpoints: 1500,
    description: 'A powerful demon boss from the newest OSRS content. Drops the coveted Oathplate Armour set — one of the best melee armour sets in the game.',
    why: 'High-level endgame boss with extremely valuable drops. Oathplate pieces are among the best melee armour in the game. Strong GP/hr for experienced players willing to learn the fight.',
    requirements: { slayer: null, quests: [], notes: 'Stats are approximated — verify at https://oldschool.runescape.wiki/w/Yama. High combat stats (90+) strongly recommended.' },
    recommendedStats: { attack: 90, strength: 90, defence: 90, ranged: 80, magic: 80, prayer: 77, hitpoints: 90 },
    weaknesses: { melee: 'poor', ranged: 'average', magic: 'excellent' },
    recommendedStyle: 'melee',
    whyStyle: 'Despite a magic weakness, a tanky melee setup with high DPS is recommended. The sustained damage output and survivability of melee makes trips longer and more efficient.',
    mechanics: [
      { name: 'Demonic Slam', danger: 'high', description: 'Yama slams the ground dealing heavy AoE melee damage.', tip: 'Watch for the animation wind-up and step out of range or activate Protect from Melee.' },
      { name: 'Hellfire Breath', danger: 'high', description: 'Yama breathes a cone of fire dealing magic-based damage.', tip: 'Move to the side to avoid the cone. Antifire protection helps reduce damage.' },
      { name: 'Demonic Summons', danger: 'medium', description: 'Spawns lesser demons that attack you and distract from the main fight.', tip: 'AoE them quickly or ignore and focus Yama if health is high. They die quickly.' },
      { name: 'Enrage Phase', danger: 'high', description: 'Below 50% HP, Yama attacks faster and hits harder.', tip: 'Maintain high prayer uptime and eat proactively once enrage triggers.' },
    ],
    commonMistakes: ['Standing in AoE slam zones', 'Not eating proactively in enrage phase', 'Forgetting antifire protection against breath attacks', 'Ignoring spawned demons until they overwhelm you'],
    setups: {
      entry: {
        label: '🟢 Entry Setup', cost: '~60m',
        gear: { head: 'Neitiznot Faceguard', neck: 'Amulet of Fury', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Dragon Defender', ammo: null },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost attack/strength/defence', important: true },
          { item: 'Prayer Potion (4)', qty: 5, purpose: 'Sustain prayer for long fight', important: true },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo heal', important: true },
          { item: 'Antifire Potion (4)', qty: 1, purpose: 'Reduce hellfire damage', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Fang is excellent here due to its accuracy on high-defence targets. Bring more prayer pots than you think you need.',
        estCostPerTrip: '~120k'
      },
      standard: {
        label: 'Standard', cost: '~200m',
        gear: { head: 'Torva Full Helm', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Ultor Ring', weapon: "Osmumten's Fang", shield: 'Avernic Defender', ammo: null },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo heal', important: true },
          { item: 'Antifire Potion (4)', qty: 1, purpose: 'Hellfire reduction', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Torva\'s passive healing synergises well with this boss. Good balance of offence and survivability.',
        estCostPerTrip: '~100k'
      },
      bis: {
        label: 'Best In Slot', cost: '~1.5b+',
        gear: { head: 'Torva Full Helm', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Ultor Ring', weapon: 'Scythe of vitur', shield: null, ammo: null },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo heal', important: true },
          { item: 'Antifire Potion (4)', qty: 1, purpose: 'Hellfire reduction', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Scythe tears through Yama\'s HP pool quickly. Kills become fast and very consistent with practice.',
        estCostPerTrip: '~300k (Scythe charges) + 80k supplies'
      }
    },
    drops: { avgPerKill: '300k–1m', uniqueDrops: ['Oathplate helm', 'Oathplate chest', 'Oathplate legs'] },
    gpPerHour: '~3m–6m', killsPerHour: '10–20',
    location: {
      area: 'Yama\'s Lair, deep within the Kourend region',
      fastestRoute: 'Kharedst\'s Memoirs (Kourend Castle) then run to Yama\'s entrance.',
      alternatives: ['Xeric\'s Talisman then Kourend Castle, then travel to lair'],
      teleports: ['Xeric\'s Talisman (Kourend Castle)', 'Kharedst\'s Memoirs'],
      notes: 'High-level endgame boss — verify exact location and access on the OSRS Wiki as this is newer content. Bring antifire protection for Hellfire Breath attacks.',
    },
  },

  sire: {
    id: 'sire', name: 'Abyssal Sire', shortName: 'Sire', emoji: '🐙',
    category: 'slayer', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 350, hitpoints: 400,
    description: 'A massive abyssal demon boss found in the Abyssal Nexus. Requires 85 Slayer to harm. Drops the coveted Abyssal Dagger and components for the Abyssal Bludgeon.',
    why: 'Best source of Abyssal Dagger (~10m) and Abyssal Bludgeon components. Unsired drops provide consistent high-value rewards. Solid 600k–1.5m/hr with good mechanics knowledge.',
    requirements: { slayer: 85, quests: [], notes: 'Must be assigned Abyssal Demons as a Slayer task. Access requires entering the Abyssal Nexus via the Slayer Tower basement.' },
    recommendedStats: { attack: 80, strength: 80, defence: 75, ranged: 75, magic: 75, prayer: 70, hitpoints: 80 },
    weaknesses: { melee: 'average', ranged: 'poor', magic: 'excellent' },
    recommendedStyle: 'melee',
    whyStyle: 'Magic is Sire\'s weakness, but a lance or whip with thralls is most common. Melee deals consistent damage through all phases. Use ice burst/barrage on the respiratory system for phase skips.',
    mechanics: [
      { name: 'Respiratory System', danger: 'medium', description: 'Four tentacle-like organ nodes must be attacked to awaken the Sire from its stupor.', tip: 'Attack all four nodes to wake the Sire. They can be burst/barraged simultaneously.' },
      { name: 'Miasma Pools', danger: 'high', description: 'The Sire spawns pools of miasma on the ground that deal damage if stood in.', tip: 'Keep moving and avoid pools. This is the main source of unexpected damage.' },
      { name: 'Spawns', danger: 'medium', description: 'Small abyssal spawns appear and attack. They can be ignored or killed.', tip: 'Ice barrage to freeze them — it also damages the Sire if positioned behind them.' },
      { name: 'Blood Burst/Barrage Phase', danger: 'high', description: 'At ~50% HP, the Sire becomes more aggressive and can hit through prayer.', tip: 'Maintain high HP and continue tanking with Protect from Melee. Eat proactively.' },
    ],
    commonMistakes: ['Forgetting to attack all four respiratory nodes to wake the Sire', 'Standing in miasma pools', 'Forgetting to use thralls for passive DPS', 'Not bringing enough prayer pots for multi-phase fight'],
    setups: {
      entry: {
        label: '🟢 Entry Setup', cost: '~8m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Barrows Gloves', feet: 'Dragon Boots', ring: 'Berserker Ring (i)', weapon: 'Abyssal Tentacle', shield: 'Tome of Fire', ammo: null },
        inventory: [
          { item: 'Super Combat Potion (4)', qty: 2, purpose: 'Melee boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Sustain prayer', important: true },
          { item: 'Trident of the Seas', qty: 1, purpose: 'Attack nodes/phase skips', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo heal', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Tent whip for main DPS. Switch to Trident for the respiratory system phase and spawn freezing. Tome of fire boosts the trident.',
        estCostPerTrip: '~60k'
      },
      standard: {
        label: 'Standard', cost: '~50m',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'Imbued God Cape', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null, ammo: null },
        inventory: [
          { item: 'Magic Potion (4)', qty: 1, purpose: 'Magic boost', important: true },
          { item: 'Prayer Potion (4)', qty: 5, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo heal', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Ice barrage runes', important: true },
        ],
        prayers: ['Augury', 'Protect from Melee'],
        note: 'Full magic setup lets you exploit Sire\'s weakness. Sang heals during sustained combat, keeping you in longer trips.',
        estCostPerTrip: '~80k'
      },
      bis: {
        label: 'Best In Slot', cost: '~800m+',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Ultor Ring', weapon: "Osmumten's Fang", shield: 'Avernic Defender', ammo: null },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer', important: true },
          { item: 'Tumeken\'s Shadow', qty: 1, purpose: 'Nodes and spawn phase', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Fang for sustained melee DPS; Shadow in inventory for the node phase and spawn freezing. Extremely fast kills.',
        estCostPerTrip: '~150k'
      }
    },
    drops: { avgPerKill: '50k–200k', uniqueDrops: ['Abyssal Dagger (~10m)', 'Unsired (→ Abyssal Bludgeon/Dagger/Head/Whip)', 'Abyssal Head (stuffed trophy)'] },
    gpPerHour: '~600k–1.5m', killsPerHour: '10–18',
    location: {
      area: 'Abyssal Nexus, beneath the Slayer Tower',
      fastestRoute: 'Fairy ring D-I-P then enter the Abyssal Nexus trapdoor south of the Slayer Tower.',
      alternatives: ['Slayer Tower teleport (Slayer ring) then run to trapdoor'],
      teleports: ['Slayer ring (Slayer Tower)', 'Fairy ring D-I-P'],
      notes: 'Must be on an Abyssal Demon Slayer task. The Abyssal Nexus has safe combat zones to navigate between.',
    },
  },

  kraken: {
    id: 'kraken', name: 'Kraken', shortName: 'Kraken', emoji: '🦑',
    category: 'slayer', difficulty: 1, difficultyLabel: 'Beginner',
    combatLevel: 291, hitpoints: 255,
    description: 'A massive cave kraken boss lurking in the Slayer Tower basement. Must be on a Kraken Slayer task. Drops the Trident of the Seas and Kraken Tentacle.',
    why: 'Extremely AFK-friendly boss. Consistent drops with Trident of the Seas (~15m) and Kraken Tentacle for the Abyssal Tentacle upgrade. Very relaxed boss for its profit per hour.',
    requirements: { slayer: 87, quests: [], notes: 'Must be assigned Kraken (Cave Krakens) as a Slayer task. Located in the Slayer Tower basement (requires Stronghold Slayer Cave access). Must attack whirlpools first to neutralise tentacles before damaging the Kraken.' },
    recommendedStats: { magic: 75, defence: 60, prayer: 43, hitpoints: 70 },
    weaknesses: { melee: 'avoid', ranged: 'avoid', magic: 'excellent' },
    recommendedStyle: 'magic',
    whyStyle: 'Kraken is ONLY weak to magic. Ranged and melee deal almost no damage. You MUST use a powered staff or elemental spell. Trident is the minimum — Shadow is BiS.',
    mechanics: [
      { name: 'Whirlpool Tentacles', danger: 'medium', description: 'Four whirlpools around the arena must be attacked (not the tentacles themselves) to neutralise them before the Kraken can be damaged.', tip: 'Click each whirlpool once — a single hit neutralises them. Then attack the central whirlpool to spawn the Kraken.' },
      { name: 'Ink Spray', danger: 'low', description: 'The Kraken periodically sprays ink, dealing minor magic damage.', tip: 'Keep eating if HP drops. The attack is low-damage but consistent.' },
      { name: 'Tentacle Respawn', danger: 'low', description: 'After some time, tentacles can respawn from their whirlpools.', tip: 'Click the whirlpool again if a tentacle respawns. Minimal disruption to kills.' },
    ],
    commonMistakes: ['Attacking the tentacles instead of the whirlpools', 'Attacking the Kraken before neutralising all four whirlpools', 'Using ranged or melee (deals near-zero damage)', 'Forgetting to bring runes for powered staff'],
    setups: {
      entry: {
        label: '🟢 Entry Setup', cost: '~18m',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'Imbued God Cape', body: 'Mystic Robe Top', legs: 'Mystic Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Trident of the Seas', shield: null, ammo: null },
        inventory: [
          { item: 'Magic Potion (4)', qty: 1, purpose: 'Magic boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer top-up', important: false },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Store runes', important: false },
          { item: 'Teleport Tab', qty: 1, purpose: 'Emergency exit', important: false },
        ],
        prayers: ['Mystic Might', 'Protect from Magic (optional)'],
        note: 'Trident of the Seas is the minimum weapon — charges are cheap and kills are fast. Very AFK-friendly once tentacles are neutralised.',
        estCostPerTrip: '~20k'
      },
      standard: {
        label: 'Standard', cost: '~80m',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'Imbued God Cape', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null, ammo: null },
        inventory: [
          { item: 'Magic Potion (4)', qty: 1, purpose: 'Magic boost', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Runes', important: false },
        ],
        prayers: ['Augury'],
        note: 'Sanguinesti heals as you deal damage, making trips extremely long. Almost entirely AFK between tentacle spawns.',
        estCostPerTrip: '~80k (Sang charges)'
      },
      bis: {
        label: 'Best In Slot', cost: '~800m+',
        gear: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'Imbued God Cape', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: "Tumeken's Shadow", shield: null, ammo: null },
        inventory: [
          { item: 'Magic Potion (4)', qty: 1, purpose: 'Magic boost', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Shadow runes', important: true },
        ],
        prayers: ['Augury'],
        note: 'Shadow one-shots the whirlpools and kills Kraken in very few hits. Fastest possible kills. Overkill but maximises kills/hr.',
        estCostPerTrip: '~200k (Shadow charges)'
      }
    },
    drops: { avgPerKill: '30k–100k', uniqueDrops: ['Trident of the Seas (~15m)', 'Kraken Tentacle (~8m, → Abyssal Tentacle)', 'Pet Kraken'] },
    gpPerHour: '~900k–1.5m', killsPerHour: '20–35',
    location: {
      area: 'Kraken Cove, west of the Piscatoris Fishing Colony',
      fastestRoute: 'Fairy ring A-K-Q then run south to Kraken Cove.',
      alternatives: ['Spirit Tree (Piscatoris Fishing Colony) then run west'],
      teleports: ['Fairy ring A-K-Q'],
      notes: 'Must be on a Kraken (Cave Kraken) Slayer task. Attack the four tentacle whirlpools first to neutralise them before attacking the Kraken itself.',
    },
  },

  grotesqueGuardians: {
    id: 'grotesqueGuardians', name: 'Grotesque Guardians', shortName: 'GGs', emoji: '🗿',
    category: 'slayer', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 228, hitpoints: 145,
    description: 'Twin gargoyle bosses — Dusk and Dawn — atop the Slayer Tower. Requires 75 Slayer, a Brittle Key, and an active Gargoyle Slayer task.',
    why: 'Best drops from any Slayer task-locked boss at mid-game. Black Tourmaline Core (~40m), Guardian Boots (~10m), and Granite Gloves/Hammer (~7m each) make for excellent GP/hr. Unlock the key from regular gargoyles.',
    requirements: { slayer: 75, quests: [], notes: 'Requires Brittle Key (rare drop from regular Gargoyles). Must be on a Gargoyle Slayer task. Located on the Slayer Tower rooftop. Bring a Rock Hammer to finish gargoyles (or Granite Hammer equipped).' },
    recommendedStats: { attack: 75, strength: 75, defence: 70, ranged: 70, prayer: 43, hitpoints: 75 },
    weaknesses: { melee: 'excellent', ranged: 'good', magic: 'poor' },
    recommendedStyle: 'melee',
    whyStyle: 'Dusk (Phase 1) is weak to crush attacks. Dawn (Phase 2) requires switching to ranged to safely deal with her tornado phase. Melee is best overall with a ranged switch for Dawn.',
    mechanics: [
      { name: 'Petrify (Dusk)', danger: 'high', description: 'Dusk periodically turns to stone and becomes immune to damage. Use this window to restore prayer or eat.', tip: 'Don\'t waste supplies during the immune phase. Step back and restore.' },
      { name: 'Lightning Strike (Dawn)', danger: 'high', description: 'Dawn launches a mid-air dive attack that deals heavy damage in a large area.', tip: 'Watch for the shadow on the ground and move away quickly. This is the most dangerous attack.' },
      { name: 'Tornado (Dawn)', danger: 'medium', description: 'Dawn spawns tornadoes that chase the player and deal damage on contact.', tip: 'Keep moving and kite the tornadoes. Run in large circles around the arena.' },
      { name: 'Shared Health Phase', danger: 'medium', description: 'When Dusk reaches ~50%, Dawn joins the fight and they share damage.', tip: 'Focus Dusk to trigger the transition, then switch priorities. Both must be finished close together.' },
    ],
    commonMistakes: ['Forgetting the Brittle Key and Rock Hammer', 'Standing still during Dawn\'s tornado phase', 'Not switching to ranged for Dawn\'s aerial attacks', 'Attempting without a Gargoyle Slayer task'],
    setups: {
      entry: {
        label: '🟢 Entry Setup', cost: '~10m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Barrows Gloves', feet: 'Dragon Boots', ring: 'Berserker Ring (i)', weapon: 'Abyssal Whip', shield: 'Dragon Defender', ammo: null },
        inventory: [
          { item: 'Super Combat Potion (4)', qty: 2, purpose: 'Melee boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo heal', important: true },
          { item: 'Rune Crossbow', qty: 1, purpose: 'Ranged switch for Dawn phase', important: true },
          { item: 'Granite Hammer', qty: 1, purpose: 'Finish mechanic (replaces Rock Hammer)', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee (Dusk)', 'Eagle Eye (Dawn ranged phase)'],
        note: 'Whip for Dusk, switch to crossbow for Dawn. Granite Hammer is highly recommended as it doubles as a finishing tool and a weapon.',
        estCostPerTrip: '~50k'
      },
      standard: {
        label: 'Standard', cost: '~50m',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender', ammo: null },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo heal', important: true },
          { item: 'Blowpipe', qty: 1, purpose: 'Ranged switch for Dawn', important: true },
          { item: 'Granite Hammer', qty: 1, purpose: 'Finish mechanic', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee', 'Rigour (Dawn)'],
        note: 'Fang is excellent for Dusk\'s high defence. Blowpipe handles Dawn\'s tornado phase efficiently.',
        estCostPerTrip: '~60k'
      },
      bis: {
        label: 'Best In Slot', cost: '~400m+',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Ultor Ring', weapon: 'Scythe of vitur', shield: null, ammo: null },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: true },
          { item: 'Toxic Blowpipe', qty: 1, purpose: 'Dawn phase ranged', important: true },
          { item: 'Granite Hammer', qty: 1, purpose: 'Finish mechanic', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee', 'Rigour (Dawn)'],
        note: 'Scythe destroys Dusk quickly. Blowpipe for Dawn. Very fast kills with 20–30 per hour easily achievable.',
        estCostPerTrip: '~200k (Scythe charges)'
      }
    },
    drops: { avgPerKill: '80k–300k', uniqueDrops: ['Black Tourmaline Core (~40m)', 'Guardian Boots (~10m)', 'Granite Gloves (~7m)', 'Granite Hammer (~7m)'] },
    gpPerHour: '~1.5m', killsPerHour: '20–30',
    location: {
      area: 'Slayer Tower Rooftop, Morytania',
      fastestRoute: 'Slayer ring (Slayer Tower) then climb to rooftop.',
      alternatives: ['Fairy ring C-K-S then run north to Slayer Tower'],
      teleports: ['Slayer ring (Slayer Tower)', 'Canifis teleport + run'],
      notes: 'Brittle Key is required (rare drop from gargoyles on the same floor). Must be on a Gargoyle Slayer task. The fight is two phases — Dusk and Dawn — requiring different strategies.',
    },
  },

  duke: {
    id: 'duke', name: 'Duke Sucellus', shortName: 'Duke', emoji: '🍄',
    category: 'dt2', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 390, hitpoints: 540,
    description: 'A powerful mushroom-themed DT2 boss found in the Ghorrock Dungeon. Drops the Bellator Ring and Virtus armour pieces.',
    why: 'One of the four Desert Treasure II bosses. Drops Bellator Ring (~180m) and Virtus pieces (~10m each). Consistent GP/hr once mechanics are understood. A great step up from mid-game bossing.',
    requirements: { slayer: null, quests: ['Desert Treasure II — The Fallen Empire'], notes: 'Requires completion of Desert Treasure II. Located in the Ghorrock Dungeon in the Wilderness. Bring protect from magic.' },
    recommendedStats: { magic: 85, defence: 75, prayer: 70, hitpoints: 85 },
    weaknesses: { melee: 'poor', ranged: 'average', magic: 'excellent' },
    recommendedStyle: 'magic',
    whyStyle: 'Duke is weak to magic. Powered staves deal the most consistent damage. Shadow is BiS but Sang is excellent for sustain. Thralls provide passive DPS throughout.',
    mechanics: [
      { name: 'Freeze', danger: 'high', description: 'Duke casts a freeze that locks you in place for several ticks while continuing to attack.', tip: 'Anticipate the freeze timing. Eat before being frozen and click away to break free sooner.' },
      { name: 'Zap Tiles', danger: 'high', description: 'Tiles around you light up and then zap, dealing heavy damage if you\'re standing on them.', tip: 'Step off any glowing tile immediately. Move one tile in any direction.' },
      { name: 'Mushroom Spores', danger: 'medium', description: 'Duke throws mushroom spores that spawn damaging fungi on the ground.', tip: 'Avoid standing where spores land. The arena becomes cluttered — position carefully.' },
      { name: 'Minion Spawn', danger: 'low', description: 'Duke occasionally spawns small fungal minions.', tip: 'Ignore or one-shot them. Focus on the main boss.' },
    ],
    commonMistakes: ['Standing on zap tiles', 'Not moving during the freeze (you can still click)', 'Forgetting to use thralls for passive DPS', 'Not completing Desert Treasure II before attempting'],
    setups: {
      entry: {
        label: '🟢 Entry Setup', cost: '~25m',
        gear: { head: 'Ancestral Hat', neck: 'Occult Necklace', cape: 'Imbued God Cape', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Kodai Wand', shield: 'Tome of Water', ammo: null },
        inventory: [
          { item: 'Magic Potion (4)', qty: 2, purpose: 'Magic boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo heal', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Store runes', important: false },
        ],
        prayers: ['Augury', 'Protect from Magic'],
        note: 'Kodai with Tome of Water provides excellent magic accuracy and damage. Thralls are a big DPS boost — unlock them if possible.',
        estCostPerTrip: '~60k'
      },
      standard: {
        label: 'Standard', cost: '~100m',
        gear: { head: 'Ancestral Hat', neck: 'Occult Necklace', cape: 'Imbued God Cape', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: 'Sanguinesti Staff', shield: null, ammo: null },
        inventory: [
          { item: 'Magic Potion (4)', qty: 1, purpose: 'Magic boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo heal', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Runes', important: false },
        ],
        prayers: ['Augury', 'Protect from Magic'],
        note: 'Sanguinesti heals and provides great DPS. Magus Ring further boosts magic accuracy against the boss.',
        estCostPerTrip: '~100k (Sang charges)'
      },
      bis: {
        label: 'Best In Slot', cost: '~800m+',
        gear: { head: 'Ancestral Hat', neck: 'Occult Necklace', cape: 'Imbued God Cape', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: "Tumeken's Shadow", shield: null, ammo: null },
        inventory: [
          { item: 'Magic Potion (4)', qty: 1, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Shadow runes', important: true },
        ],
        prayers: ['Augury', 'Protect from Magic'],
        note: 'Shadow destroys Duke. Very fast kills and long trips. The passive 3x magic accuracy makes it incredibly accurate.',
        estCostPerTrip: '~200k (Shadow charges)'
      }
    },
    drops: { avgPerKill: '80k–350k', uniqueDrops: ['Bellator Ring (~180m)', 'Virtus Mask', 'Virtus Robe Top', 'Virtus Robe Bottom'] },
    gpPerHour: '~3m', killsPerHour: '25–40',
    location: {
      area: 'Ghorrock Dungeon, deep Wilderness (level 57)',
      fastestRoute: 'Ghorrock Teleport (Ancient Magicks) — teleports close to the dungeon.',
      alternatives: ['Walk from Trollheim through Wilderness'],
      teleports: ['Ghorrock Teleport (Ancient Magicks)'],
      notes: 'Requires Desert Treasure II. Located in the Wilderness — bring minimal risk items. Protect from Magic is crucial. Duke has a Zap tile mechanic that stuns you.',
    },
  },

  leviathan: {
    id: 'leviathan', name: 'The Leviathan', shortName: 'Levi', emoji: '🌊',
    category: 'dt2', difficulty: 3, difficultyLabel: 'Advanced',
    combatLevel: 493, hitpoints: 700,
    description: 'A massive sea serpent DT2 boss in the Stranglewood. Known for its rock-throwing attacks and highly dodgeable mechanics. Drops the Venator Ring and Virtus pieces.',
    why: 'Highest GP/hr of the four DT2 bosses at ~4m/hr. Venator Ring (~200m) is the top drop. Very satisfying boss once you learn the rock dodge patterns. Patience and movement are key.',
    requirements: { slayer: null, quests: ['Desert Treasure II — The Fallen Empire'], notes: 'Requires completion of Desert Treasure II. Located in the Stranglewood region. Bring antidotes or anti-venom as the area has venomous creatures on the way.' },
    recommendedStats: { ranged: 90, defence: 75, prayer: 70, hitpoints: 90 },
    weaknesses: { melee: 'poor', ranged: 'excellent', magic: 'average' },
    recommendedStyle: 'ranged',
    whyStyle: 'Leviathan is weak to ranged. Twisted Bow is the BiS option due to its damage scaling with high magic level. DHCB is excellent for consistent DPS. Blowpipe for the healing phase.',
    mechanics: [
      { name: 'Rock Slam', danger: 'high', description: 'The Leviathan slams down boulders indicated by shadow tiles on the ground. Each rock deals massive damage if hit.', tip: 'Watch the shadow tiles and sidestep. You have 1–2 ticks to move. This is the primary skill check.' },
      { name: 'Lightning Attack', danger: 'high', description: 'A chain lightning attack bounces between the player and the boss dealing escalating damage.', tip: 'Move far away from the boss to break the chain. Staying close dramatically increases damage taken.' },
      { name: 'Enrage Phase', danger: 'high', description: 'Below ~40% HP, the Leviathan speeds up all attacks and rock patterns become more complex.', tip: 'Stay calm. Keep moving and maintain prayer. Death most often occurs here.' },
      { name: 'Healing Dive', danger: 'medium', description: 'The Leviathan occasionally heals a small amount by diving underwater briefly.', tip: 'Use this as a breather to eat or drink potions. It cannot be prevented.' },
    ],
    commonMistakes: ['Standing still during rock patterns', 'Staying too close during lightning attacks', 'Panicking in the enrage phase and clicking erratically', 'Bringing too little prayer potions for the extended fight'],
    setups: {
      entry: {
        label: '🟢 Entry Setup', cost: '~40m',
        gear: { head: 'Armadyl Helmet', neck: 'Necklace of Anguish', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Barrows Gloves', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Dragon Hunter Crossbow', shield: 'Twisted Buckler', ammo: 'Ruby Dragon Bolts (e)' },
        inventory: [
          { item: 'Divine Ranging Potion', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Prayer Potion (4)', qty: 5, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo heal', important: true },
          { item: 'Anti-venom+ (4)', qty: 1, purpose: 'Venom protection', important: true },
        ],
        prayers: ['Eagle Eye', 'Protect from Missiles'],
        note: 'DHCB with Ruby bolts is cost-effective and powerful. Keep moving at all times — this boss punishes standing still.',
        estCostPerTrip: '~80k'
      },
      standard: {
        label: 'Standard', cost: '~100m',
        gear: { head: 'Armadyl Helmet', neck: 'Necklace of Anguish', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Dragon Hunter Crossbow', shield: 'Twisted Buckler', ammo: 'Diamond Dragon Bolts (e)' },
        inventory: [
          { item: 'Divine Ranging Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: true },
          { item: 'Blowpipe', qty: 1, purpose: 'Spec / healing burst', important: false },
        ],
        prayers: ['Rigour', 'Protect from Missiles'],
        note: 'Diamond bolts for consistent DPS, swap to Ruby on high-HP phases. Blowpipe for the healing window.',
        estCostPerTrip: '~100k'
      },
      bis: {
        label: 'Best In Slot', cost: '~1.5b+',
        gear: { head: 'Masori Mask (f)', neck: 'Necklace of Anguish', cape: "Ava's Assembler", body: 'Masori Body (f)', legs: 'Masori Chaps (f)', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Venator Ring', weapon: "Twisted Bow", shield: null, ammo: 'Dragon Arrow' },
        inventory: [
          { item: 'Divine Ranging Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: true },
          { item: 'Blowpipe', qty: 1, purpose: 'Healing phase', important: false },
        ],
        prayers: ['Rigour', 'Protect from Missiles'],
        note: 'TBow scales amazingly with Leviathan\'s high magic level. Fastest kills possible. Masori provides superior ranged defence for survivability.',
        estCostPerTrip: '~100k (Dragon Arrows)'
      }
    },
    drops: { avgPerKill: '100k–500k', uniqueDrops: ['Venator Ring (~200m)', 'Virtus Mask', 'Virtus Robe Top', 'Virtus Robe Bottom'] },
    gpPerHour: '~4m', killsPerHour: '15–25',
    location: {
      area: 'Fortis Colosseum area — Tears of the Elid desert cave system',
      fastestRoute: 'Nardah teleport then follow quest route to Leviathan\'s lair.',
      alternatives: ['Fairy ring D-L-Q then travel to lair'],
      teleports: ['Nardah teleport (Desert amulet 4)'],
      notes: 'Requires Desert Treasure II. The Leviathan attacks with ranged and magic — brings both protect prayers. Rock Slam attack must be avoided by running under the boss.',
    },
  },

  whisperer: {
    id: 'whisperer', name: 'The Whisperer', shortName: 'Whisperer', emoji: '👁️',
    category: 'dt2', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 464, hitpoints: 400,
    description: 'A four-phase DT2 boss in the Ancient Vault. Features a unique eye mechanic where looking at the boss during certain attacks deals heavy damage. Drops the Magus Ring and Virtus pieces.',
    why: 'Third of the four DT2 bosses. Drops Magus Ring (~150m) and Virtus pieces. Multi-phase fight with interesting mechanics. Excellent for learning endgame magic bossing. ~3.5m/hr once mastered.',
    requirements: { slayer: null, quests: ['Desert Treasure II — The Fallen Empire'], notes: 'Requires completion of Desert Treasure II. Located in the Ancient Vault. The eye mechanic (looking away during specific attacks) is unique — read up or watch a guide before first attempt.' },
    recommendedStats: { magic: 85, defence: 75, prayer: 70, hitpoints: 85 },
    weaknesses: { melee: 'poor', ranged: 'average', magic: 'excellent' },
    recommendedStyle: 'magic',
    whyStyle: 'The Whisperer is weak to magic. Powered staves are mandatory. Shadow is BiS. Sanguinesti provides excellent sustain across the multi-phase fight. Thralls add consistent passive DPS.',
    mechanics: [
      { name: 'Eye Mechanic', danger: 'high', description: 'During certain attack animations, looking at the Whisperer (facing it) deals heavy damage. You must turn away from the boss.', tip: 'Click the ground behind your character to face away from the boss when the eye glows. This is the core mechanic of the fight.' },
      { name: 'Pillar Phase', danger: 'medium', description: 'Between main phases, the Whisperer retreats. Pillars spawn and must be navigated to continue the fight.', tip: 'Follow the attack pattern. The pillars act as a reset between phases — use the time to eat and restore.' },
      { name: 'Core Destruction', danger: 'high', description: 'In the final phase, a core must be destroyed quickly or the Whisperer regains HP.', tip: 'Burst the core as fast as possible. Shadow makes quick work of it. Prioritise over everything else.' },
      { name: 'Tentacle Sweep', danger: 'medium', description: 'The Whisperer sweeps tentacles across the arena dealing damage to anyone in their path.', tip: 'Step over or under the sweep pattern. Move perpendicular to the sweep direction.' },
    ],
    commonMistakes: ['Looking at the boss during the eye mechanic', 'Not destroying the core fast enough in the final phase', 'Standing in tentacle sweep paths', 'Forgetting to turn away during phase transitions'],
    setups: {
      entry: {
        label: '🟢 Entry Setup', cost: '~25m',
        gear: { head: 'Ancestral Hat', neck: 'Occult Necklace', cape: 'Imbued God Cape', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null, ammo: null },
        inventory: [
          { item: 'Magic Potion (4)', qty: 2, purpose: 'Magic boost', important: true },
          { item: 'Prayer Potion (4)', qty: 5, purpose: 'Prayer across phases', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo heal', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Store runes', important: false },
        ],
        prayers: ['Augury', 'Protect from Magic'],
        note: 'Sang heals you during the fight, compensating for learning mistakes. Bring extra prayer pots until you have the eye mechanic mastered.',
        estCostPerTrip: '~100k (Sang charges)'
      },
      standard: {
        label: 'Standard', cost: '~100m',
        gear: { head: 'Ancestral Hat', neck: 'Occult Necklace', cape: 'Imbued God Cape', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: 'Sanguinesti Staff', shield: null, ammo: null },
        inventory: [
          { item: 'Magic Potion (4)', qty: 1, purpose: 'Magic boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo heal', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Runes', important: false },
        ],
        prayers: ['Augury', 'Protect from Magic'],
        note: 'Magus Ring significantly boosts magic accuracy against the Whisperer. Sang sustain makes long trips viable.',
        estCostPerTrip: '~100k'
      },
      bis: {
        label: 'Best In Slot', cost: '~800m+',
        gear: { head: 'Ancestral Hat', neck: 'Occult Necklace', cape: 'Imbued God Cape', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: "Tumeken's Shadow", shield: null, ammo: null },
        inventory: [
          { item: 'Magic Potion (4)', qty: 1, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Shadow runes', important: true },
        ],
        prayers: ['Augury', 'Protect from Magic'],
        note: 'Shadow obliterates all phases including the core. Very fast kills. The eye mechanic is what limits speed, not gear.',
        estCostPerTrip: '~200k (Shadow charges)'
      }
    },
    drops: { avgPerKill: '80k–350k', uniqueDrops: ['Magus Ring (~150m)', 'Virtus Mask', 'Virtus Robe Top', 'Virtus Robe Bottom'] },
    gpPerHour: '~3.5m', killsPerHour: '20–35',
    location: {
      area: 'Ancient Vault, north of the Fortis Colosseum',
      fastestRoute: 'Ancient Vault teleport (available after DT2) then enter vault.',
      alternatives: ['Nardah teleport then travel north to Ancient Vault'],
      teleports: ['Ancient Vault teleport', 'Fairy ring D-L-Q'],
      notes: 'Requires Desert Treasure II. The eye mechanic is unique — click to face AWAY from the boss during specific attacks. Read the mechanic guide carefully before first attempt.',
    },
  },

};

export const BOSS_EXTRA_LIST = Object.values(BOSSES_EXTRA);
