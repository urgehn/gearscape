export const RAIDS = {

  cox: {
    id: 'cox', name: 'Chambers of Xeric', shortName: 'CoX', emoji: '🏔️',
    category: 'raid', difficulty: 3, difficultyLabel: 'Advanced',
    description: 'Procedurally-generated raid in Mount Quidamortem with rotating bosses and puzzles. Drops the most powerful gear in the game: Twisted Bow, Tumeken\'s Shadow (via Scythe drops leading to other items), Ancestral Robes, and more.',
    why: 'The original OSRS raid. Drops include Twisted Bow (1.2b+), Kodai Wand, Ancestral Robes, and many other BiS items. Scales with team size and individual points. Solo is possible with high stats.',
    teamSize: '1–100 (practical: 3–7)',
    avgKillTime: '25–60 minutes',
    requirements: {
      quests: ['Architectural Alliance (optional but gives Xeric\'s Talisman shortcut)'],
      stats: { attack: 80, strength: 80, defence: 75, ranged: 85, magic: 85, prayer: 74, hitpoints: 85 },
      notes: 'No mandatory requirements, but 80+ combat stats strongly recommended. Olm (final boss) requires understanding of his mechanics. Highly recommended: Rigour and Piety unlocked.'
    },
    uniqueDrops: [
      { name: 'Twisted Bow', price: '1.2b', note: 'BiS ranged weapon for high-magic targets' },
      { name: 'Kodai Wand', price: '90m', note: 'BiS magic offhand, saves water runes' },
      { name: 'Ancestral Robe Top', price: '100m', note: 'BiS magic body' },
      { name: 'Ancestral Robe Bottom', price: '90m', note: 'BiS magic legs' },
      { name: 'Ancestral Hat', price: '80m', note: 'BiS magic head' },
      { name: 'Dragon Hunter Lance', price: '35m', note: 'BiS melee vs dragons' },
      { name: 'Olmlet', price: 'Pet', note: 'The most coveted pet in the game' },
      { name: 'Twisted Buckler', price: '75m', note: 'BiS ranged offhand' },
    ],
    layout: 'Procedural - rooms change each raid. Common rooms: Tekton (melee boss), Muttadiles (ranged), Vespula (special), Vanguards (trio), Shamans (special), Guardians (special), Ice Demon (magic).',
    olm: {
      name: 'The Great Olm (Final Boss)',
      desc: 'Three-phase boss with left hand, right hand, and head. Each can be defeated independently.',
      phases: [
        { name: 'Crystal Phase', desc: 'Melee the hands. Cripple left hand to disable special attacks.', tip: 'DPS left hand until cripple, then switch to head.' },
        { name: 'Mage Phase', desc: 'Olm uses powerful magic. Protect from Magic. Continue DPS on hands.', tip: 'Stand spread out to avoid acid line hitting multiple team members.' },
        { name: 'Final Phase', desc: 'Highest DPS from Olm. All mechanics active.', tip: 'Coordinate lightning, acid, and crystal bursts. Burn down the head quickly.' },
      ]
    },
    setups: {
      entry: {
        label: '🟢 Learning Setup', costRange: '30–80m',
        desc: 'First raids — focus on survival and learning rooms, not efficiency.',
        melee: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        ranged: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Dragon Hunter Crossbow', shield: 'Twisted Buckler', ammo: 'Diamond Bolts (e)' },
        magic: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer throughout raid', important: true },
          { item: 'Super Combat Potion', qty: 2, purpose: 'Melee boost', important: true },
          { item: 'Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo food', important: true },
          { item: 'Saradomin Brew (4)', qty: 2, purpose: 'Emergency healing', important: false },
          { item: 'Super Restore (4)', qty: 2, purpose: 'Restore stat drain from potions', important: true },
          { item: 'Stamina Potion (4)', qty: 1, purpose: 'Run energy management', important: false },
        ],
        prayers: ['Piety/Rigour/Augury', 'Protection prayers per boss'],
        note: 'Prioritise learning room mechanics over speed. Ask raid team to explain each room. Olm mechanics take time to learn — don\'t be afraid to die and learn.'
      },
      standard: {
        label: '🟡 Mid-Level Setup', costRange: '100–250m',
        desc: 'Comfortable and efficient. Should be tackling 5:1 or 4:1 Olm methods.',
        melee: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        ranged: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Twisted Bow', shield: null, ammo: 'Dragon Arrows' },
        magic: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Sustained melee boost', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Sustained ranged boost', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
          { item: 'Saradomin Brew (4)', qty: 2, purpose: 'Emergency', important: false },
          { item: 'Super Restore (4)', qty: 2, purpose: 'Restore after brews', important: true },
          { item: 'Stamina Potion (4)', qty: 1, purpose: 'Run energy', important: false },
        ],
        prayers: ['Piety/Rigour/Augury', 'Protection prayers'],
        note: 'Learn the advanced Olm methods (5:1 or 4:1 hand skip). Twisted Bow is a massive upgrade in CoX — many rooms include high magic level enemies.'
      },
      bis: {
        label: '🔴 Best In Slot', costRange: '1b+',
        desc: 'World-class gear for maximum raid efficiency. Sub-30-minute solo raids possible.',
        melee: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: 'Scythe of vitur', shield: null },
        ranged: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Twisted Bow', shield: null, ammo: 'Dragon Arrows' },
        magic: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: 'Tumeken\'s Shadow', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 4, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
          { item: 'Saradomin Brew (4)', qty: 2, purpose: 'Emergency', important: false },
          { item: 'Super Restore (4)', qty: 2, purpose: 'Restore', important: true },
          { item: 'Stamina Potion (4)', qty: 1, purpose: 'Run energy', important: false },
        ],
        prayers: ['Piety/Rigour/Augury', 'Protection'],
        note: 'Maximum efficiency. Twisted Bow + Shadow cover most rooms. Scythe for Tekton and multi-target rooms. Learn solos for maximum points and drop rate.'
      }
    },
    tips: [
      'Get points by dealing damage — higher points = better drop rate',
      'Solo raids give the best points per player but require very high stats',
      'Olm\'s left hand must be crippled to stop his special attacks',
      'Ruby bolt spec at high HP is crucial — switch to Diamond bolts below 500 HP',
      'Bring food for learning but experienced raiders use minimal food',
    ]
  },

  tob: {
    id: 'tob', name: 'Theatre of Blood', shortName: 'ToB', emoji: '🩸',
    category: 'raid', difficulty: 3, difficultyLabel: 'Expert',
    description: 'Linear raid with 5 bosses in the Sisterhood Sanctuary. Drops include Scythe of Vitur, Sanguinesti Staff, Justiciar Armour, and Avernic Defender — some of the most powerful items in the game.',
    why: 'The most valuable raid per unique drop. Scythe of Vitur and Sanguinesti Staff are massive upgrades for PvM. Avernic Defender is mandatory for melee endgame. Requires a coordinated team and solid mechanics knowledge.',
    teamSize: '3–5 (5 is standard)',
    avgKillTime: '30–60 minutes',
    requirements: {
      quests: ['A Taste of Hope'],
      stats: { attack: 85, strength: 85, defence: 80, ranged: 90, magic: 85, prayer: 74, hitpoints: 90 },
      notes: 'ToB is significantly harder than CoX. Entry Mode (ToB:E) is available for learning. Recommended: completion of Fight Caves, maxed combat stats, and thorough mechanics research before your first attempt.'
    },
    uniqueDrops: [
      { name: 'Scythe of Vitur', price: '900m', note: 'BiS melee for most end-game content' },
      { name: 'Sanguinesti Staff', price: '50m', note: 'BiS magic weapon with healing passive' },
      { name: 'Justiciar Armour Set', price: '15m', note: 'Best tank armour in the game' },
      { name: 'Avernic Defender', price: '120m', note: 'BiS melee offhand — massive upgrade from Dragon Defender' },
      { name: 'Ghrazi Rapier', price: '40m', note: 'Excellent single-target melee weapon' },
      { name: 'Lil\' Zik', price: 'Pet', note: 'The bat pet — very rare' },
    ],
    bosses: [
      { name: 'The Maiden of Sugadinti', tip: 'Kill the Nylocas feeding her blood before they reach her. Bloat walk pattern. 70s mechanic.'  },
      { name: 'The Pestilent Bloat', tip: 'Walk when it walks, stop when it stops. Falling organs deal massive damage.' },
      { name: 'The Nylocas', tip: 'Kill correct color with correct style. Red=melee, Blue=magic, Green=ranged. Change color with incorrect style.' },
      { name: 'Sotetseg', tip: 'Shadow maze mechanic — one player teleported, others guide them via maze tiles.' },
      { name: 'Xarpus', tip: 'Poison exhumeds phase 1. Turn-around mechanic when he faces players in phase 2.' },
      { name: 'Verzik Vitur', tip: '3-phase boss. Pray correctly per attack (P1: melee, P2: ranged, P3: all styles). Web mechanic in P3.' },
    ],
    setups: {
      entry: {
        label: '🟢 Entry Mode (Learning)', costRange: '50–150m',
        desc: 'Theatre of Blood: Entry Mode — reduced difficulty, no wipes. Perfect for learning all 6 boss mechanics without pressure.',
        melee: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        ranged: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Toxic Blowpipe', shield: null, ammo: 'Dragon Darts' },
        magic: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Trident of the Seas', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer throughout', important: true },
          { item: 'Saradomin Brew (4)', qty: 4, purpose: 'Healing throughout', important: true },
          { item: 'Super Restore (4)', qty: 3, purpose: 'Restore after brews', important: true },
          { item: 'Shark', qty: 4, purpose: 'Emergency food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo food', important: false },
        ],
        prayers: ['Piety/Rigour/Augury per style', 'Protection prayers per boss attack'],
        note: 'Entry mode does not drop uniques but is essential for learning. Do not attempt regular ToB until you know all 6 boss mechanics. Watch guides for Sotetseg maze and Verzik P3.'
      },
      standard: {
        label: '🟡 Regular ToB', costRange: '150–400m',
        desc: 'Regular Theatre of Blood. No second chances — wipe = restart from the beginning.',
        melee: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        ranged: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Toxic Blowpipe', shield: null, ammo: 'Dragon Darts' },
        magic: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Saradomin Brew (4)', qty: 4, purpose: 'Main healing source', important: true },
          { item: 'Super Restore (4)', qty: 3, purpose: 'Restore after brews', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo food', important: true },
          { item: 'Shark', qty: 2, purpose: 'Emergency', important: false },
        ],
        prayers: ['Piety/Rigour/Augury', 'Protection prayers per boss'],
        note: 'Standard ToB drops full uniques. Team coordination is essential. Designated roles (e.g., who keepsakes Nylos, who handles maze) make runs smoother.'
      },
      bis: {
        label: '🔴 Speed Raids / Hard Mode', costRange: '1b+',
        desc: 'Maximum efficiency. Hard Mode ToB for higher drop rates and tougher mechanics.',
        melee: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: 'Scythe of vitur', shield: null },
        ranged: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Twisted Bow', shield: null, ammo: 'Dragon Arrows' },
        magic: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: 'Tumeken\'s Shadow', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Saradomin Brew (4)', qty: 3, purpose: 'Healing', important: true },
          { item: 'Super Restore (4)', qty: 3, purpose: 'Restore', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: true },
        ],
        prayers: ['Piety/Rigour/Augury', 'All protection prayers'],
        note: 'Hard Mode ToB has 50% more drop rate for uniques. Requires perfect mechanics — any significant mistake can wipe the team. World record teams complete runs in under 15 minutes.'
      }
    },
    tips: [
      'Learn Entry Mode first — every boss must be understood before regular ToB',
      'Sotetseg maze: the person teleported must move towards the other players\' footsteps',
      'Verzik P3: all attacks are active — pray melee on mage, range on range hits',
      'Bloat: NEVER run when he\'s walking, NEVER stop when he\'s stopped',
      'Nylocas: wrong style makes them harder, correct style kills instantly',
    ]
  },

  toa: {
    id: 'toa', name: 'Tombs of Amascut', shortName: 'ToA', emoji: '⚱️',
    category: 'raid', difficulty: 3, difficultyLabel: 'Variable',
    description: 'Scalable raid in the Kharidian Desert with adjustable difficulty via "Invocations". Drops Tumeken\'s Shadow, Masori Armour, Osmumten\'s Fang, and Elidinis\' Ward.',
    why: 'Uniquely accessible for all skill levels thanks to invocations. Entry Mode (no invocations) is the easiest raid in the game. As difficulty scales up, so do the drop rates. Tumeken\'s Shadow alone is worth 800m+.',
    teamSize: '1–8 (solo or duo is common)',
    avgKillTime: '15–90 minutes (depends on difficulty)',
    requirements: {
      quests: ['Beneath Cursed Sands'],
      stats: { magic: 75, prayer: 70, hitpoints: 75, defence: 70 },
      notes: 'No hard stat requirements. Invocation 0 (Entry) can be done with 70s. Higher invocation levels require significantly better stats and gear. 500 invocation level is the common goal for best GP/hr.'
    },
    uniqueDrops: [
      { name: "Tumeken's Shadow", price: '800m', note: 'BiS magic weapon in the game' },
      { name: "Osmumten's Fang", price: '65m', note: 'Best value weapon in game — buy this first' },
      { name: 'Masori Armour Set', price: '150m', note: 'BiS ranged armour' },
      { name: "Elidinis' Ward", price: '120m', note: 'Best magic offhand when enhanced' },
      { name: 'Lightbearer', price: '30m', note: 'Ring that doubles spec regen speed' },
      { name: 'Tumeken\'s Phantom', price: 'Pet', note: 'Shadow companion pet' },
    ],
    invocations: {
      entry: { label: 'Entry (0)', difficulty: 'None', dropMult: '×0 (no uniques at 0)', note: 'For learning only. No unique drops.' },
      normal: { label: 'Normal (~150)', difficulty: 'Easy-Medium', dropMult: '~×1 base', note: 'Reasonable difficulty for mid-game accounts. Start here for drops.' },
      efficient: { label: 'Efficient (~300)', difficulty: 'Medium', dropMult: '~×2.5', note: 'Most common invocation level. Balances difficulty and reward.' },
      expert: { label: 'Expert (500+)', difficulty: 'Hard', dropMult: '×5+', note: 'High-level challenge. Best GP/hr but requires top-tier gear and execution.' },
    },
    bosses: [
      { name: 'Zebak', tip: 'The crocodile. Avoid the blood spots and water waves. Range it from distance.' },
      { name: 'Baba', tip: 'The baboon boss. Avoid boulders. Use protect from missiles on ranged attacks.' },
      { name: 'Kephri', tip: 'Beetle boss. Kill scarabs, protect from range, use magic on her.' },
      { name: 'Akkha', tip: 'Shadow boss. Multi-phase with shadow mechanics. Protect from correct style per shadow type.' },
      { name: 'Wardens', tip: 'Final boss — two phases. P1 DPS both down. P2 dodge lightning and skulls. P3 burn down.' },
    ],
    setups: {
      entry: {
        label: '🟢 Entry Level (0–150 invocations)', costRange: '20–60m',
        desc: 'Learn all 5 rooms with minimal pressure. Focus on understanding mechanics.',
        melee: { head: 'Slayer Helm (i)', neck: 'Amulet of Fury', cape: 'Fire Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Dragon Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Dragon Defender' },
        ranged: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Armadyl Crossbow', shield: 'Twisted Buckler', ammo: 'Diamond Bolts (e)' },
        magic: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Trident of the Seas', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 4, purpose: 'Prayer for all rooms', important: true },
          { item: 'Super Combat Potion', qty: 2, purpose: 'Melee boost', important: true },
          { item: 'Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 8, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 4, purpose: 'Combo', important: true },
          { item: 'Saradomin Brew (4)', qty: 2, purpose: 'Emergency', important: false },
          { item: 'Super Restore (4)', qty: 2, purpose: 'Restore after brews', important: true },
        ],
        prayers: ['Piety/Rigour/Augury per room', 'Protection per boss'],
        note: 'Use 0 invocations to learn mechanics with no penalty. The raid resets if you die at 0. Once comfortable, add invocations gradually to get unique drop rates.'
      },
      standard: {
        label: '🟡 Efficient (~300 invocations)', costRange: '100–300m',
        desc: 'The sweet spot — meaningful drop rate without being overwhelmingly difficult.',
        melee: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Bandos Chestplate', legs: 'Bandos Tassets', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: "Osmumten's Fang", shield: 'Avernic Defender' },
        ranged: { head: 'Slayer Helm (i)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Armadyl Chestplate', legs: 'Armadyl Chainskirt', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Dragon Hunter Crossbow', shield: 'Twisted Buckler', ammo: 'Diamond Bolts (e)' },
        magic: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'God Cape (i)', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Seers Ring (i)', weapon: 'Sanguinesti Staff', shield: null },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 3, purpose: 'Prayer', important: true },
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 6, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
          { item: 'Saradomin Brew (4)', qty: 2, purpose: 'Emergency', important: true },
          { item: 'Super Restore (4)', qty: 2, purpose: 'Restore', important: true },
        ],
        prayers: ['Piety/Rigour/Augury', 'Protection prayers'],
        note: 'Around 300 invocation level is where most players settle. Good rewards, manageable challenge. Warden P3 requires specific skilling — study the mechanic.'
      },
      bis: {
        label: '🔴 Expert (500+ invocations)', costRange: '600m+',
        desc: 'Maximum drop rate. One of the best GP/hr activities in the game with peak gear.',
        melee: { head: 'Slayer Helm (i)', neck: 'Amulet of Torture', cape: 'Infernal Cape', body: 'Torva Platebody', legs: 'Torva Platelegs', hands: 'Ferocious Gloves', feet: 'Primordial Boots', ring: 'Berserker Ring (i)', weapon: 'Scythe of vitur', shield: null },
        ranged: { head: 'Masori Mask (f)', neck: 'Necklace of Anguish', cape: 'Ava\'s Assembler', body: 'Masori Body (f)', legs: 'Masori Chaps (f)', hands: 'Zaryte Vambraces', feet: 'Pegasian Boots', ring: 'Archers Ring (i)', weapon: 'Twisted Bow', shield: null, ammo: 'Dragon Arrows' },
        magic: { head: 'Slayer Helm (i)', neck: 'Occult Necklace', cape: 'Ava\'s Assembler', body: 'Ancestral Robe Top', legs: 'Ancestral Robe Bottom', hands: 'Tormented Bracelet', feet: 'Eternal Boots', ring: 'Magus Ring', weapon: 'Tumeken\'s Shadow', shield: "Elidinis' Ward (f)" },
        inventory: [
          { item: 'Prayer Potion (4)', qty: 2, purpose: 'Prayer', important: true },
          { item: 'Divine Super Combat Potion', qty: 2, purpose: 'Boost', important: true },
          { item: 'Divine Ranging Potion (4)', qty: 2, purpose: 'Ranged boost', important: true },
          { item: 'Shark', qty: 4, purpose: 'Food', important: true },
          { item: 'Karambwan', qty: 6, purpose: 'Combo', important: true },
          { item: 'Saradomin Brew (4)', qty: 2, purpose: 'Emergency', important: true },
          { item: 'Super Restore (4)', qty: 3, purpose: 'Restore', important: true },
        ],
        prayers: ['Rigour/Augury/Piety', 'All protection prayers'],
        note: 'Expert ToA with this gear can generate 10m+ GP/hr. Every mechanic must be executed perfectly. The Warden\'s charging mechanic must be skipped using the correct timing.'
      }
    },
    tips: [
      'Start at 0 invocations — the raid is still fun and you learn all mechanics for free',
      'Fang from ToA is one of the best items in the game — it\'s a reason to do ToA at any level',
      'Wardens: when the pyramid glows, you must destroy the core using the Sparkling Pool charge mechanic',
      'Each room has a preferred combat style — study what each boss is weak to',
      'Solo raids are efficient for points — no team dilution means better personal drop chance',
    ]
  }

};

export const RAIDS_LIST = Object.values(RAIDS);
export const getRaid = (id) => RAIDS[id];
