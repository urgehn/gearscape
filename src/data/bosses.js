export const BOSSES = {
  hydra: {
    id: 'hydra', name: 'Alchemical Hydra', shortName: 'Hydra', emoji: '🐍',
    category: 'slayer', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 426, hitpoints: 1100,
    description: 'High-value Slayer boss in Karuulm Slayer Dungeon. Best Slayer task in the game for GP. Drops Hydra pieces and Brimstone Ring components.',
    why: 'Consistently one of the best tasks to receive and one of the most profitable. Dropping Brimstone Ring components, Hydra Tail for boots upgrades, and a large quantity of alchables, it combines high GP/hr with excellent XP.',
    requirements: { slayer: 95, quests: [], notes: 'Requires Slayer task assignment from Konar. Access via Karuulm Slayer Dungeon.' },
    recommendedStats: { attack: 85, strength: 90, defence: 80, prayer: 70, ranged: 90 },
    weaknesses: { melee: 'good', ranged: 'excellent', magic: 'average' },
    recommendedStyle: 'ranged',
    whyRanged: 'Ranged allows full use of eagle eye/rigour, strong crossbow spec, and safer positioning.',
    mechanics: [
      { name: 'Flame Phase', danger: 'high', description: 'Blue flame sweeps across room. Walk perpendicular to it.', tip: 'Move sideways, not away. The flame follows where you walked from.' },
      { name: 'Lightning Phase', danger: 'high', description: 'Chemical pools appear on the ground. Standing in them drains HP rapidly.', tip: 'Keep moving. Never stand still during this phase.' },
      { name: 'Style Vents', danger: 'low', description: 'Clicking the vent for each element disables Hydra\'s special attack in that phase.', tip: 'Always click the vent in each corner - it saves healing items and time.' },
      { name: 'Phase Transitions', danger: 'medium', description: 'Hydra switches attack styles when changing colors. Re-prayer accordingly.', tip: 'Blue = Protect from Missiles, Red = Protect from Magic.' },
    ],
    commonMistakes: ['Standing still during Lightning Phase pools', 'Forgetting to activate corner vents', 'Wrong prayer during phase transitions', 'Not bringing Anti-Venom+'],
    setups: {
      entry: {
        label: 'Entry Setup', cost: '~15m investment',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Barrows Gloves', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Rune Crossbow', shield: 'Twisted Buckler', ammo: 'Diamond Bolts (e)' },
        inventory: [
          { item: 'Ranging Potion (4)', qty: 2, purpose: 'Ranged accuracy/strength boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer restoration', important: true },
          { item: 'Anti-Venom+', qty: 1, purpose: 'Venom immunity for 3 mins', important: true },
          { item: 'Shark', qty: 12, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo food - eat both in 1 tick for burst healing', important: false },
          { item: 'Rune Pouch', qty: 1, purpose: 'High Alch runes + emergency teleport runes', runeContents: ['Nature Rune ×500', 'Fire Rune ×500', 'Law Rune ×50'], important: false },
          { item: 'Teleport Tab', qty: 1, purpose: 'Emergency exit', important: false },
        ],
        prayers: ['Eagle Eye', 'Protect from Missiles / Magic (alternate per phase)'],
        note: 'Expect longer kill times. Bring more food on first trips. Learn vent activation and phase transitions before optimizing.',
        estCostPerTrip: '50k–100k'
      },
      standard: {
        label: 'Standard Setup', cost: '~100m investment',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Toxic Blowpipe', shield: null, ammo: 'Dragon Darts' },
        inventory: [
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Sustained ranged boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer restoration', important: true },
          { item: 'Anti-Venom+', qty: 1, purpose: 'Venom immunity', important: true },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo healing', important: false },
          { item: 'Rune Pouch', qty: 1, purpose: 'High alch runes', runeContents: ['Nature Rune ×500', 'Fire Rune ×500'], important: false },
        ],
        prayers: ['Rigour', 'Protect from Missiles / Magic (alternate)'],
        note: 'Blowpipe with dragon darts is excellent DPS at Hydra. Divine potions let you use fewer prayer potions.',
        estCostPerTrip: '150k–250k'
      },
      bis: {
        label: 'Best In Slot', cost: '~300m+ investment',
        gear: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Twisted Ring', weapon: 'Toxic Blowpipe', shield: null, ammo: 'Dragon Darts' },
        inventory: [
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Prayer Potion (4)', qty: 1, purpose: 'Prayer top-up', important: true },
          { item: 'Anti-Venom+', qty: 1, purpose: 'Venom immunity', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 8, purpose: 'Combo healing', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'High Alch runes', runeContents: ['Nature Rune ×500', 'Fire Rune ×500'], important: false },
        ],
        prayers: ['Rigour', 'Protect from Missiles / Magic'],
        note: 'Blowpipe is BiS at Hydra. More prayer potions can be swapped for more food as kills get faster.',
        estCostPerTrip: '200k–350k (scales + darts)'
      }
    },
    drops: { avgPerKill: '200k–600k', uniqueDrops: ['Hydra Tail → Dragon Boots upgrade', 'Hydra Claw → Dragon Claws upgrade', 'Hydra Heart → Brimstone Ring', 'Hydra Leather → Ferocious Gloves'] },
    gpPerHour: '3m–8m', killsPerHour: '25–40',
    location: {
      area: 'Karuulm Slayer Dungeon — Mount Karuulm (Zeah)',
      fastestRoute: 'Mounted Xeric\'s Talisman → Mount Karuulm (requires Hosidius 60% favour for gloves exemption or Brimstone Boots/Granite Boots to avoid burning feet)',
      alternatives: ['Skills Necklace → Woodcutting Guild, run north-west', 'Fairy ring (C-I-R) → run north'],
      teleports: ['Xeric\'s Talisman (Mount Karuulm)', 'Skills Necklace (Woodcutting Guild)'],
      notes: 'Must wear Brimstone Boots, Granite Boots, or have 100% Hosidius favour to enter the dungeon without burning feet. Konar is the only master who assigns Hydra.',
    },
  },

  vorkath: {
    id: 'vorkath', name: 'Vorkath', shortName: 'Vorkath', emoji: '🐉',
    category: 'boss', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 732, hitpoints: 750,
    description: 'Dragon boss north of Zul-Andra. Requires Dragon Slayer II. One of the best money-making bosses with consistent, high-value drops.',
    why: 'Reliable GP/hr with predictable drops and no RNG dependency. Once mechanics are mastered it becomes a consistent 3–5m/hr money-maker. Dragon Hunter Crossbow makes it even more profitable.',
    requirements: { slayer: null, quests: ['Dragon Slayer II'], notes: 'Must have completed Dragon Slayer II. Highly recommended: 90+ ranged and 74 Prayer (Rigour).' },
    recommendedStats: { ranged: 90, prayer: 77, hitpoints: 85, defence: 75 },
    weaknesses: { melee: 'good', ranged: 'excellent', magic: 'average' },
    recommendedStyle: 'ranged',
    whyRanged: 'Vorkath has high magic level, making Dragon Hunter Crossbow and Twisted Bow extremely effective. Ranged also avoids the complexity of melee positioning.',
    mechanics: [
      { name: 'Acid Phase', danger: 'high', description: 'Vorkath fires acid on the floor and launches a fireball. You must run in a straight line and bounce off walls to avoid the fireball.', tip: 'Run north-south and touch the wall. Do not stop moving. The fireball tracks where you were standing.' },
      { name: 'Zombie Spawn', danger: 'high', description: 'Vorkath spawns a Zombified Spawn that must be killed with Crumble Undead.', tip: 'Have Crumble Undead (Earth, Air, Chaos runes) in a Rune Pouch. Click it immediately when spawn appears.' },
      { name: 'Dragonfire', danger: 'medium', description: 'Multiple dragonfire attacks. Extended Super Antifire provides complete protection.', tip: 'Use Extended Super Antifire ONLY - regular antifire is not enough without a shield.' },
      { name: 'Prayer Alternation', danger: 'medium', description: 'Vorkath alternates between Ranged and Magic attacks.', tip: 'Watch the projectile color. Blue = Magic, Green/Yellow = Ranged. Flick accordingly.' },
    ],
    commonMistakes: ['Not bringing Crumble Undead runes', 'Standing still during Acid Phase', 'Using regular Antifire instead of Extended Super Antifire', 'Not using Dragon Hunter equipment', 'Too few prayer potions on early trips'],
    setups: {
      entry: {
        label: 'Learning Setup', cost: '~20m investment',
        gear: { head: 'Serpentine Helm', neck: 'Amulet of Fury', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Barrows Gloves', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Armadyl Crossbow', shield: 'Anti-dragon Shield', ammo: 'Dragon Bolts (e)' },
        inventory: [
          { item: 'Extended Antifire', qty: 2, purpose: 'Dragonfire protection', important: true },
          { item: 'Prayer Potion (4)', qty: 5, purpose: 'Prayer (bring extra early)', important: true },
          { item: 'Ranging Potion (4)', qty: 1, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 14, purpose: 'Food - extra for learning', important: true },
          { item: 'Karambwan', qty: 3, purpose: 'Combo healing', important: false },
          { item: 'Rune Pouch', qty: 1, purpose: 'Crumble Undead runes', runeContents: ['Earth Rune ×200', 'Air Rune ×200', 'Chaos Rune ×100'], important: true },
          { item: 'Royal Seed Pod', qty: 1, purpose: 'Free teleport to safety', important: false },
        ],
        prayers: ['Eagle Eye', 'Protect from Missiles ↔ Protect from Magic (alternate)'],
        note: 'Serpentine Helm passively handles venom and reduces some damage. Focus entirely on learning mechanics before optimising. Expect to use full inventories of food at first.',
        estCostPerTrip: '80k–150k'
      },
      standard: {
        label: 'Standard Setup', cost: '~80m investment',
        gear: { head: 'Serpentine Helm', neck: 'Necklace of Anguish', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Dragon Hunter Crossbow', shield: 'Dragonfire Ward', ammo: 'Ruby Dragon Bolts (e)' },
        inventory: [
          { item: 'Extended Super Antifire', qty: 2, purpose: 'Complete dragonfire immunity', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Sustained ranged boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer restoration', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo healing', important: false },
          { item: 'Rune Pouch', qty: 1, purpose: 'Crumble Undead + High Alch runes', runeContents: ['Earth Rune ×200', 'Air Rune ×200', 'Chaos Rune ×100', 'Nature Rune ×200', 'Fire Rune ×200'], important: true },
        ],
        prayers: ['Rigour', 'Protect from Missiles ↔ Protect from Magic'],
        note: 'Dragon Hunter Crossbow is BiS here and far cheaper than Twisted Bow. Ruby bolts for high HP, switch to Diamond bolts under 500 HP.',
        estCostPerTrip: '200k–300k'
      },
      bis: {
        label: 'Best In Slot', cost: '~1.5b+ investment',
        gear: { head: 'Serpentine Helm', neck: 'Necklace of Anguish', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Twisted Ring', weapon: 'Twisted Bow', shield: 'Dragonfire Ward', ammo: 'Dragon Arrows' },
        inventory: [
          { item: 'Extended Super Antifire', qty: 2, purpose: 'Dragonfire immunity', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Prayer Potion (4)', qty: 1, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 8, purpose: 'Combo healing', important: true },
          { item: 'Rune Pouch', qty: 1, purpose: 'Crumble Undead + alch', runeContents: ['Earth Rune ×200', 'Air Rune ×200', 'Chaos Rune ×100', 'Nature Rune ×200', 'Fire Rune ×200'], important: true },
        ],
        prayers: ['Rigour', 'Protect from Missiles ↔ Protect from Magic'],
        note: 'Twisted Bow is technically BiS but Dragon Hunter Crossbow is only marginally worse and 25x cheaper. Both are excellent choices.',
        estCostPerTrip: '200k–350k'
      }
    },
    drops: { avgPerKill: '300k–500k', uniqueDrops: ["Vorkath's Head (100th kill guaranteed)", 'Skeletal Visage', 'Dragonfire Ward', 'Draconic Visage'] },
    gpPerHour: '3m–6m', killsPerHour: '25–35',
    location: {
      area: 'Ungael Island — north of Rellekka',
      fastestRoute: 'Fairy ring (A-J-P) → row north → speak to Lokar Searunner to sail to Ungael',
      alternatives: ['House portal (if house is in Rellekka) → Lokar north of dock', 'Rellekka teleport (Enchanted Lyre / Fremennik Sea Boots) → run to Lokar'],
      teleports: ['Fairy ring A-J-P', 'Fremennik Sea Boots 4 / Enchanted Lyre', 'House tablet (Rellekka house)'],
      notes: 'Dragon Slayer II must be completed. Bring an anti-dragon shield or Dragonfire Shield. Extended Super Antifire eliminates dragonfire damage. Lokar at the Rellekka docks takes you to Ungael for free.',
    },
  },

  cerberus: {
    id: 'cerberus', name: 'Cerberus', shortName: 'Cerberus', emoji: '🐕',
    category: 'slayer', difficulty: 2, difficultyLabel: 'Intermediate',
    combatLevel: 318, hitpoints: 600,
    description: 'Three-headed hellhound boss in Taverley Dungeon. Drops Primordial, Pegasian, Eternal Crystals and Smouldering Stone. Requires 91 Slayer.',
    why: 'Crystals are extremely high value (20–40m each). Combined with common alchables and bones, it\'s one of the best Slayer bosses for GP. Great XP on task.',
    requirements: { slayer: 91, quests: [], notes: 'Requires Hellhound or Cerberus Slayer task. Summoning key to enter lair.' },
    recommendedStats: { attack: 85, strength: 90, defence: 75, prayer: 70 },
    weaknesses: { melee: 'excellent', ranged: 'good', magic: 'poor' },
    recommendedStyle: 'melee',
    mechanics: [
      { name: 'Ghost Attacks', danger: 'high', description: 'Three spectral ghosts appear representing Melee, Ranged and Magic. You must prayer flick to match each ghost.', tip: 'Watch ghost colors: Red Melee → Protect from Melee, Green Ranged → Protect from Missiles, Blue Magic → Protect from Magic. Flick fast.' },
      { name: 'Lava Pool', danger: 'medium', description: 'Cerberus creates a lava pool under your character. Take heavy damage if you stand in it.', tip: 'Move one tile as soon as you see it appear under your feet.' },
      { name: 'Triple Style Attack', danger: 'medium', description: 'Cerberus periodically uses all three attack styles in quick succession.', tip: 'After this attack, ghosts often appear. Stay alert.' },
    ],
    commonMistakes: ['Missing ghost prayer flicks (the most common cause of death)', 'Standing in lava pools', 'Not bringing enough prayer potions', 'Using magic (very inefficient here)', 'Insufficient food'],
    setups: {
      standard: {
        label: 'Standard Melee Setup', cost: '~100m investment',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender', ammo: null },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Full combat stat boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer restoration (ghosts drain prayer fast)', important: true },
          { item: 'Shark', qty: 10, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo healing', important: false },
          { item: 'Stamina Potion', qty: 1, purpose: 'Run energy for longer trips', important: false },
        ],
        prayers: ['Piety', 'Protect from Melee', 'Flick Melee/Ranged/Magic for ghost phase'],
        note: 'Fang is excellent here due to high stab accuracy against Cerberus. Ghost flicking requires practice - use safe areas to learn.',
        estCostPerTrip: '100k–200k'
      },
      bis: {
        label: 'Best In Slot', cost: '~500m+ investment',
        gear: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: 'Scythe of Vitur', shield: null, ammo: null },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Combat boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 8, purpose: 'Combo', important: false },
        ],
        prayers: ['Piety', 'Protect from Melee', 'Ghost flick'],
        note: 'Scythe hits all three heads simultaneously, making kills significantly faster. However, Fang + Avernic is nearly as good at a fraction of the cost.',
        estCostPerTrip: '200k–400k (scythe charges)'
      }
    },
    drops: { avgPerKill: '200k–500k', uniqueDrops: ['Primordial Crystal (→ Primordial Boots)', 'Pegasian Crystal (→ Pegasian Boots)', 'Eternal Crystal (→ Eternal Boots)', 'Smouldering Stone (→ Burning Claws)'] },
    gpPerHour: '3m–10m', killsPerHour: '35–55',
    location: {
      area: 'Taverley Dungeon — Hellhound Lair (requires Slayer task)',
      fastestRoute: 'Taverley teleport (Falador Teleport or Lodestone) → run south into dungeon → follow path to Cerberus lair',
      alternatives: ['Fairy ring (B-K-R) → run south-east to Taverley Dungeon entrance', 'Games Necklace → Burthorpe, run south-west'],
      teleports: ['Falador teleport (standard spell)', 'Camelot teleport → run south', 'Games Necklace (Burthorpe)'],
      notes: 'Must be on a Cerberus or Hellhound Slayer task to enter the lair. A summoning key drops from regular Hellhounds inside the dungeon — bring one or get it first.',
    },
  },

  bandos: {
    id: 'bandos', name: 'General Graardor (Bandos)', shortName: 'Bandos', emoji: '⚔️',
    category: 'boss', difficulty: 1, difficultyLabel: 'Beginner',
    combatLevel: 624, hitpoints: 255,
    description: 'God Wars Dungeon boss. Drops Bandos Chestplate, Tassets, Boots and Hilt. Accessible with 70 Strength and 40 KC.',
    why: 'Best beginner boss in the game. Straightforward mechanics, excellent drops, and the loot (Bandos armor) is a major upgrade for most accounts. Great learning experience for GWD bossing.',
    requirements: { slayer: null, quests: [], notes: 'Requires 70 Strength to enter Bandos area. Need 40 KC (kill 40 minions) to enter boss room.' },
    recommendedStats: { attack: 80, strength: 85, defence: 70, prayer: 70 },
    weaknesses: { melee: 'excellent', ranged: 'good', magic: 'average' },
    recommendedStyle: 'melee',
    mechanics: [
      { name: 'Stomp Attack', danger: 'high', description: 'Graardor deals heavy melee damage. Protect from Melee is essential.', tip: 'Always have Protect from Melee active. Eat through the remaining damage.' },
      { name: 'Ranged Attack', danger: 'low', description: 'Occasional ranged projectile. Lower damage than stomp.', tip: 'Protect from Melee still reduces the overall damage taken per fight.' },
      { name: 'Minions', danger: 'medium', description: 'Three minions (Strongstack, Steelwill, Grimspike) attack simultaneously.', tip: 'Kill minions between boss kills. Grimspike (ranged) is highest priority, then Steelwill (magic), then Strongstack (melee).' },
    ],
    commonMistakes: ['Not praying Protect from Melee', 'Ignoring minions while boss resets', 'Insufficient prayer potions for solo', 'Not using Dragon Warhammer special to lower defence'],
    setups: {
      entry: {
        label: 'Entry / Budget Setup', cost: '~20m investment',
        gear: { head: 'Neitiznot Faceguard', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Barrows Gloves', feet: 'Dragon Boots', ring: 'Berserker Ring (i)', weapon: 'Abyssal Whip', shield: 'Dragon Defender', ammo: null },
        inventory: [
          { item: 'Super Combat Potion (4)', qty: 2, purpose: 'Combat boost', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 14, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo healing', important: false },
          { item: 'Dragon Warhammer', qty: 1, purpose: 'Spec to reduce defence (huge DPS gain)', important: false },
          { item: 'Bandos Token', qty: 1, purpose: 'GWD access (or kill minions)', important: true },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Dragon Warhammer special is extremely valuable here - 30% defence reduction per hit. If you have one, bring it. Even 1-2 successful specs massively speed up kills.',
        estCostPerTrip: '100k–200k'
      },
      bis: {
        label: 'Best In Slot', cost: '~400m+ investment',
        gear: { head: 'Torva Full Helm', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender', ammo: null },
        inventory: [
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 7, purpose: 'Combo', important: false },
          { item: 'Dragon Warhammer', qty: 1, purpose: 'Spec to reduce defence', important: false },
        ],
        prayers: ['Piety', 'Protect from Melee'],
        note: 'Fang\'s double-roll accuracy mechanic is excellent against Graardor\'s high defence. Pair with Dragon Warhammer spec for maximum efficiency.',
        estCostPerTrip: '150k–250k'
      }
    },
    drops: { avgPerKill: '100k–400k', uniqueDrops: ['Bandos Chestplate (~18m)', 'Bandos Tassets (~25m)', 'Bandos Boots (~200k)', 'Bandos Hilt (~15m)'] },
    gpPerHour: '1m–4m', killsPerHour: '20–40',
    location: {
      area: 'God Wars Dungeon — Bandos Stronghold (south-west)',
      fastestRoute: 'Trollheim Teleport → run south-east → enter GWD cave → navigate to Bandos stronghold',
      alternatives: ['Slayer ring (Troll Stronghold) → run to GWD entrance', 'Ghorrock Teleport (Ancient Magicks) → run south through wilderness to GWD'],
      teleports: ['Trollheim teleport (requires Eadgar\'s Ruse)', 'Slayer ring (Stronghold option)', 'Ghommal\'s Hilt teleport (after Combat Achievement diary)'],
      notes: '40 Bandos followers killcount required to enter the stronghold. 70 Strength is required to push the boulder at the GWD entrance. Safespot behind the pillar on the eastern wall.',
    },
  },

  zulrah: {
    id: 'zulrah', name: 'Zulrah', shortName: 'Zulrah', emoji: '🐍',
    category: 'boss', difficulty: 3, difficultyLabel: 'Advanced',
    combatLevel: 725, hitpoints: 500,
    description: 'Rotation-based snake boss requiring prayer switches and gear swapping. Excellent consistent GP/hr. Requires Regicide quest.',
    why: 'One of the most profitable solo bosses once rotations are learned. Uniques (Tanzanite Fang, Magic Fang) are extremely valuable, and even without uniques the drop table is excellent.',
    requirements: { slayer: null, quests: ['Regicide'], notes: 'Requires Regicide. Access via boat at Zul-Andra. Anti-Venom+ essential (venom ignores antipoison).' },
    recommendedStats: { magic: 85, ranged: 85, prayer: 77, hitpoints: 80 },
    weaknesses: { melee: 'poor', ranged: 'excellent', magic: 'excellent' },
    recommendedStyle: 'both',
    mechanics: [
      { name: 'Phase Rotation', danger: 'high', description: 'Zulrah has 4 rotations determining when to use Magic vs Ranged. Learning these is 90% of the challenge.', tip: 'Install RuneLite with the Zulrah plugin. It shows you exactly when to switch styles and where to stand.' },
      { name: 'Jad Phase', danger: 'high', description: 'During "Jad phase" Zulrah fires both ranged AND magic simultaneously. Must prayer flick or take full damage.', tip: 'Watch the first projectile to determine which prayer to use, then swap immediately.' },
      { name: 'Snakelings', danger: 'medium', description: 'Small snakes spawn and attack alongside Zulrah during certain phases.', tip: 'In later phases, ignore snakelings and focus on Zulrah. In early phases, kill them if you can do it safely.' },
      { name: 'Venom', danger: 'low', description: 'Zulrah venoms through standard antipoison.', tip: 'Only Anti-Venom+ provides immunity. Bring 2 doses minimum.' },
    ],
    commonMistakes: ['Not learning rotations before attempting (use RuneLite plugin)', 'Forgetting to gear swap between phases', 'Not praying against Jad phase attacks', 'Bringing antipoison instead of Anti-Venom+', 'Over-committing on one style (need both magic and ranged)'],
    setups: {
      entry: {
        label: 'Learning Setup', cost: '~40m investment',
        gear: { head: 'Ahrim\'s Hood (Magic) / Void Ranged Helm (Range)', neck: 'Occult Necklace', cape: "Ava's Assembler", body: 'Ahrims Robetop (Magic) / Void Ranged Top (Ranged)', legs: 'Ahrims Robeskirt / Void Ranged Bottom', hands: 'Barrows Gloves', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Trident of the Swamp (Magic) / Blowpipe (Ranged)', shield: 'Mages Book', ammo: 'Dragon Darts' },
        inventory: [
          { item: 'Anti-Venom+', qty: 2, purpose: 'Venom immunity - critical', important: true },
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer restoration', important: true },
          { item: 'Magic Potion', qty: 1, purpose: 'Magic boost', important: true },
          { item: 'Ranging Potion', qty: 1, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 12, purpose: 'Food - extra for learning', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo healing', important: false },
          { item: 'Zul-andra Teleport', qty: 2, purpose: 'Return or emergency escape', important: false },
        ],
        prayers: ['Mystic Might / Eagle Eye', 'Protect from Missiles ↔ Protect from Magic'],
        note: 'Expect to die MANY times while learning. This is normal. The learning investment pays off massively once rotations click.',
        estCostPerTrip: '80k–150k'
      },
      standard: {
        label: 'Efficient Setup', cost: '~200m investment',
        gear: { head: 'Ancestral Hat (Magic) / Armadyl Helm (Ranged)', neck: 'Occult Necklace', cape: "Ava's Assembler", body: 'Ancestral Robe Top / Armadyl Chestplate', legs: 'Ancestral Robe Bottom / Armadyl Chainskirt', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff (Magic) / Toxic Blowpipe (Ranged)', shield: 'Arcane Spirit Shield', ammo: 'Dragon Darts' },
        inventory: [
          { item: 'Anti-Venom+', qty: 2, purpose: 'Venom immunity', important: true },
          { item: 'Divine Ranging Potion', qty: 1, purpose: 'Ranged boost', important: true },
          { item: 'Divine Magic Potion', qty: 1, purpose: 'Magic boost', important: true },
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 8, purpose: 'Combo healing', important: false },
          { item: 'Zul-andra Teleport', qty: 1, purpose: 'Return', important: false },
        ],
        prayers: ['Augury / Rigour', 'Protect from Missiles ↔ Protect from Magic'],
        note: 'Sanguinesti Staff self-heals, reducing food needed significantly. Sanguestistaff + Divine potions = very supply-efficient trips.',
        estCostPerTrip: '200k–300k'
      }
    },
    drops: { avgPerKill: '200k–400k', uniqueDrops: ['Tanzanite Fang (→ Toxic Blowpipe)', 'Magic Fang (→ Serpentine Helm / Trident upgrade)', 'Uncut Onyx', 'Mutagens (cosmetic)'] },
    gpPerHour: '2m–5m', killsPerHour: '25–40',
    location: {
      area: 'Zul-Andra (south of Port Tyras) — western shores of Tirannwn',
      fastestRoute: 'Zul-Andra teleport scroll (drops from Zulrah, very cheap) — teleports directly outside',
      alternatives: ['Fairy ring (B-J-S) → run west and south', 'Charter ship to Port Tyras → run south-east (requires Regicide)'],
      teleports: ['Zul-Andra teleport scroll (cheapest and fastest)', 'Fairy ring B-J-S + run'],
      notes: 'Anti-Venom+ is mandatory — Zulrah\'s venom bypasses antipoison. Each attempt costs a small amount in food. Learn 4 common rotations (Jad, Range, Mage, Pure Range phases) to efficiently complete kills.',
    },
  },

  armadyl: {
    id: 'armadyl', name: 'Kree\'arra (Armadyl)', shortName: 'Armadyl', emoji: '🦅',
    category: 'boss', difficulty: 1, difficultyLabel: 'Beginner',
    combatLevel: 580, hitpoints: 255,
    description: 'God Wars Dungeon boss. Drops Armadyl Chestplate, Chainskirt, Helmet and Hilt. Requires 70 Ranged and 40 KC.',
    why: 'Best drop table for ranged armor. Armadyl pieces are the gold standard mid-game ranged armor. Good entry-level bossing for accounts building ranged gear.',
    requirements: { slayer: null, quests: [], notes: 'Requires 70 Ranged to enter Armadyl area. Need 40 KC in the Armadyl area.' },
    recommendedStats: { ranged: 85, prayer: 70, hitpoints: 80, defence: 70 },
    weaknesses: { melee: 'poor', ranged: 'excellent', magic: 'good' },
    recommendedStyle: 'ranged',
    mechanics: [
      { name: 'Triple Attack Combo', danger: 'medium', description: 'Kree\'arra attacks with all three styles nearly simultaneously.', tip: 'Protect from Missiles reduces the most damage on average.' },
      { name: 'Minions', danger: 'medium', description: 'Three minions attack and can pile damage quickly.', tip: 'Kill in order: Wingman Skree (ranged minion) → Starlight (melee) → Bree (magic).' },
      { name: 'Knockback', danger: 'low', description: 'Some attacks push you across the room.', tip: 'No counter - just a nuisance. Pre-eat if knockback lands you next to a minion.' },
    ],
    commonMistakes: ['Not protecting from missiles (biggest damage source)', 'Ignoring minions', 'Insufficient prayer potions for solo'],
    setups: {
      standard: {
        label: 'Standard Setup', cost: '~60m investment',
        gear: { head: 'Armadyl Helmet', neck: 'Necklace of Anguish', cape: "Ava's Assembler", body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Barrows Gloves', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Toxic Blowpipe', shield: null, ammo: 'Dragon Darts' },
        inventory: [
          { item: 'Divine Ranging Potion', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Shark', qty: 12, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: false },
          { item: 'Armadyl Token', qty: 1, purpose: 'GWD access', important: true },
        ],
        prayers: ['Rigour', 'Protect from Missiles'],
        note: 'Straightforward. Protect from Missiles throughout. Kill minions quickly between boss kills.',
        estCostPerTrip: '100k–200k'
      }
    },
    drops: { avgPerKill: '100k–350k', uniqueDrops: ['Armadyl Chestplate (~35m)', 'Armadyl Chainskirt (~25m)', 'Armadyl Helmet (~5m)', 'Armadyl Hilt (~25m)'] },
    gpPerHour: '1m–3.5m', killsPerHour: '25–45',
    location: {
      area: 'God Wars Dungeon — Armadyl Eyrie (north-east)',
      fastestRoute: 'Trollheim Teleport → run south-east → enter GWD cave → navigate north-east to Armadyl eyrie',
      alternatives: ['Slayer ring (Troll Stronghold) → run to GWD entrance', 'Ghommal\'s Hilt teleport (Combat Achievement diary reward)'],
      teleports: ['Trollheim teleport', 'Slayer ring (Stronghold)', 'Ghommal\'s Hilt (recommended — teleports closer)'],
      notes: '40 Armadyl follower killcount required to enter the eyrie. 70 Ranged required to enter Armadyl\'s area. Minions (3 of them) will pile you — Protect from Missiles throughout to avoid being comboed.',
    },
  },
};

export const BOSS_LIST = Object.values(BOSSES);
export const getBoss = (id) => BOSSES[id];
export const getBossesByCategory = (cat) => BOSS_LIST.filter(b => b.category === cat);
