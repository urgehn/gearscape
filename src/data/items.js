export const ITEMS = {
  // ── WEAPONS ──────────────────────────────────────────────────────────────

  scythe: {
    id: 'scythe', name: "Scythe of vitur", slot: 'weapon', style: 'melee',
    icon: '🌙', price: '900m+', tier: 'bis',
    bonuses: { attackSlash: 55, strengthBonus: 75, attackSpeed: 5 },
    requirements: { attack: 75, defence: 75, slayer: null },
    strengths: ['Hits up to 3 enemies in a 1x3 arc', 'Best melee DPS on large multi-tile bosses (ToB, Hydra, GWD)', 'Extremely high max hit'],
    weaknesses: ['Costs ~200 scales + blood runes per hour to use', 'Very expensive (~900m+)', 'Overkill on single-tile monsters', 'Requires charges to use'],
    bestUses: ['Theatre of Blood', 'Cerberus', 'Alchemical Hydra', 'Nightmare', 'Multi-target Slayer tasks'],
    avoid: ['Vorkath (no multi-target benefit)', 'Zulrah', 'Single-tile bosses where DWH/Fang outperform'],
    upgradeFrom: "Osmumten's Fang or Ghrazi Rapier",
    valueRating: 8,
    note: "The single best PvM melee weapon in the game for the right content. If you're doing ToB regularly, this is your endgame goal. Otherwise, a Fang does 90% of the work for 1% of the price.",
    category: 'weapon-melee'
  },

  fang: {
    id: 'fang', name: "Osmumten's Fang", slot: 'weapon', style: 'melee',
    icon: '🗡️', price: '65m', tier: 'meta',
    bonuses: { attackStab: 105, strengthBonus: 89, attackSpeed: 4 },
    requirements: { attack: 82 },
    strengths: ['Unique accuracy mechanic - rolls twice and takes the higher', 'Best accuracy weapon in game for stab', 'Exceptionally high DPS on high-defence targets', 'Best general-purpose melee weapon for most PvM'],
    weaknesses: ['Not as strong against low-defence targets (Whip can outperform)', 'Stab-only (some bosses slightly better with slash)', 'No spec'],
    bestUses: ['Chambers of Xeric', 'Nex', 'Cerberus', 'GWD bosses', 'Any high-defence target', 'Slayer (general)'],
    avoid: ['Low-defence Slayer where Whip + spec weapon is better GP/efficiency'],
    upgradeFrom: 'Abyssal Whip / Ghrazi Rapier',
    upgradeTo: 'Scythe of Vitur (for multi-target content)',
    valueRating: 10,
    note: "Best value weapon in the game. At 65m it replaces gear costing 3x more in many scenarios. If you only buy one expensive melee weapon, buy this.",
    category: 'weapon-melee'
  },

  rapier: {
    id: 'rapier', name: "Ghrazi Rapier", slot: 'weapon', style: 'melee',
    icon: '🗡️', price: '40m', tier: 'high',
    bonuses: { attackStab: 94, strengthBonus: 89, attackSpeed: 4 },
    requirements: { attack: 80 },
    strengths: ['High stab accuracy and strength', 'Excellent single-target DPS', 'Great for low-defence targets due to strength bonus'],
    weaknesses: ['Fang outperforms vs high-defence targets', 'No spec attack'],
    bestUses: ['Slayer tasks', 'GWD', 'Lower defence bosses'],
    upgradeFrom: 'Abyssal Whip',
    upgradeTo: "Osmumten's Fang",
    valueRating: 7,
    note: "Was BiS melee before Fang was added. Fang is now better in almost all PvM scenarios. Still excellent if you already own one.",
    category: 'weapon-melee'
  },

  whip: {
    id: 'whip', name: "Abyssal Whip", slot: 'weapon', style: 'melee',
    icon: '⚡', price: '3m', tier: 'mid',
    bonuses: { attackSlash: 98, strengthBonus: 82, attackSpeed: 4 },
    requirements: { attack: 70 },
    strengths: ['Extremely cheap', 'Fast attack speed (4 ticks)', 'Excellent accuracy', 'Slash style good for many monsters'],
    weaknesses: ['Lower max hit than Fang/Rapier', 'No spec attack', 'Attack bonus only - no spec utility'],
    bestUses: ['Budget Slayer', 'Mid-level bossing', 'Content with spec weapon as offhand'],
    upgradeFrom: 'Dragon Scimitar',
    upgradeTo: 'Ghrazi Rapier → Osmumten\'s Fang',
    valueRating: 9,
    note: "The best budget melee weapon by far. At 3m it outperforms weapons costing 10x more in basic Slayer. Often kept even at high levels for its speed on low-defence targets.",
    category: 'weapon-melee'
  },

  tbow: {
    id: 'tbow', name: "Twisted Bow", slot: 'weapon', style: 'ranged',
    icon: '🏹', price: '1.2b+', tier: 'bis',
    bonuses: { attackRanged: 70, rangedStrength: 20, attackSpeed: 5 },
    requirements: { ranged: 75 },
    strengths: ['Scales with target\'s magic level - better on high-magic targets', 'Best ranged weapon vs high-magic bosses', 'Excellent at Vorkath, CoX, ToB, Nex'],
    weaknesses: ['Extremely expensive (1.2b+)', 'Worse than crossbows on low-magic targets', 'Requires good ammo (dragon/amethyst arrows)'],
    bestUses: ['Chambers of Xeric', 'Theatre of Blood', 'Vorkath', 'Nex', 'Corporeal Beast', 'Any boss with 250+ magic level'],
    avoid: ['Low-magic targets where Dragon Hunter Crossbow outperforms'],
    upgradeFrom: 'Armadyl Crossbow → Dragon Hunter Crossbow',
    valueRating: 9,
    note: "The most powerful ranged weapon in the game for the right targets. Scales dramatically with target magic level. Essential for high-level raiding.",
    category: 'weapon-ranged'
  },

  dhcb: {
    id: 'dhcb', name: "Dragon Hunter Crossbow", slot: 'weapon', style: 'ranged',
    icon: '🏹', price: '45m', tier: 'meta',
    bonuses: { attackRanged: 95, rangedStrength: 0, attackSpeed: 5 },
    requirements: { ranged: 70 },
    strengths: ['+30% accuracy and +25% damage vs dragon/drake monsters', 'Best-in-slot at Vorkath (beats Twisted Bow)', 'Excellent at Galvek, Drakes, Wyverns', 'Much cheaper than Twisted Bow'],
    weaknesses: ['Only useful vs draconic creatures', 'Needs dragon bolts for best performance', 'Useless at non-dragon content'],
    bestUses: ['Vorkath', 'Drakes', 'Wyverns', 'Lava Dragons', 'Galvek'],
    avoid: ['Any non-dragon content'],
    upgradeFrom: 'Armadyl Crossbow',
    valueRating: 9,
    note: "At 45m, this is one of the best value weapons in the game IF you're doing Vorkath regularly. Beats Twisted Bow at Vorkath despite being 25x cheaper.",
    category: 'weapon-ranged'
  },

  blowpipe: {
    id: 'blowpipe', name: "Toxic Blowpipe", slot: 'weapon', style: 'ranged',
    icon: '💨', price: '7m', tier: 'high',
    bonuses: { attackRanged: 30, rangedStrength: 20, attackSpeed: 3 },
    requirements: { ranged: 75 },
    strengths: ['Fastest ranged weapon (3 ticks)', 'Self-healing special attack (scales cost)', 'Excellent for low-defence content', 'Very strong at Hydra, Zulrah (some phases)'],
    weaknesses: ['Requires Zulrah scales to use (ongoing cost)', 'Degrades - must recharge', 'Less effective on high-defence targets'],
    bestUses: ['Alchemical Hydra', 'Zulrah phases', 'Slayer with low-defence tasks', 'Cerberus', 'Jad'],
    upgradeFrom: 'Rune Crossbow / Armadyl Crossbow',
    valueRating: 8,
    note: "At 7m it's a massive upgrade over the Rune Crossbow. Fast attack speed makes it king for many Slayer tasks. Running cost of ~30-50k/hr with dragon darts.",
    category: 'weapon-ranged'
  },

  shadow: {
    id: 'shadow', name: "Tumeken's Shadow", slot: 'weapon', style: 'magic',
    icon: '🌑', price: '1b+', tier: 'bis',
    bonuses: { attackMagic: 35, magicDamage: 15, attackSpeed: 5 },
    requirements: { magic: 85 },
    strengths: ['Triples magic attack and magic damage bonuses from equipment', 'Highest DPS magic weapon ever', 'Best at every magic-viable boss', 'Especially strong at Nex, Zulrah, ToA'],
    weaknesses: ['Costs 1b+', 'Requires charges (Tombs fragments)', 'Overkill for basic content'],
    bestUses: ['Tombs of Amascut', 'Nex', 'Zulrah (magic phases)', 'ToB (some bosses)', 'Any magic content'],
    upgradeFrom: 'Sanguinesti Staff → Kodai Wand',
    valueRating: 8,
    note: "So powerful it effectively eliminates the need for Ancestral gear in many scenarios. The premier endgame magic weapon.",
    category: 'weapon-magic'
  },

  sang: {
    id: 'sang', name: "Sanguinesti Staff", slot: 'weapon', style: 'magic',
    icon: '🩸', price: '90m', tier: 'high',
    bonuses: { attackMagic: 25, magicDamage: 15, attackSpeed: 4 },
    requirements: { magic: 82 },
    strengths: ['Auto-casts built-in blood spells', 'Self-healing on hit', 'No rune cost (uses charges)', 'Excellent magic DPS'],
    weaknesses: ['Requires blood vials to recharge (~3m/1000 charges)', 'Shadow is strictly better'],
    bestUses: ['Zulrah (magic phases)', 'ToB', 'Slayer (magic tasks)', 'Any magic content'],
    upgradeFrom: 'Trident of the Swamp',
    upgradeTo: "Tumeken's Shadow",
    valueRating: 8,
    note: "Excellent stepping stone before Tumeken's Shadow. Self-healing makes it superb for extended trips.",
    category: 'weapon-magic'
  },

  trident: {
    id: 'trident', name: "Trident of the Swamp", slot: 'weapon', style: 'magic',
    icon: '🔱', price: '5m', tier: 'mid',
    bonuses: { attackMagic: 25, magicDamage: 15, attackSpeed: 4 },
    requirements: { magic: 78 },
    strengths: ['Very cheap', 'Strong magic auto-caster', 'No rune cost (charged)', 'Applies venom'],
    weaknesses: ['Charges cost ~2m/1000', 'Sanguinesti strictly better'],
    bestUses: ['Budget magic Slayer', 'Mid-level bossing', 'Any magic content on a budget'],
    upgradeFrom: 'Ibans Blast / Ancient Staff',
    upgradeTo: 'Sanguinesti Staff',
    valueRating: 9,
    note: "At 5m it's one of the best value weapons in the game. If you're doing any magic content and don't own a Sang staff, buy this first.",
    category: 'weapon-magic'
  },

  // ── ARMOUR ────────────────────────────────────────────────────────────────

  slayerHelm: {
    id: 'slayerHelm', name: "Slayer Helm (i)", slot: 'head', style: 'melee',
    icon: '💀', price: '500k (charges)', tier: 'bis-slayer',
    bonuses: { attackStab: 0, defenceAll: 15, strengthBonus: 0 },
    requirements: { slayer: 55, defence: 10 },
    strengths: ['+15% accuracy and +15% strength ONLY on Slayer task', 'Best-in-slot head for ALL Slayer tasks', 'No other helm comes close on task'],
    weaknesses: ['Only active on Slayer task', 'Useless outside task (use Neitiznot/Torva instead)'],
    bestUses: ['Every Slayer task'],
    note: "If you have a Slayer task, you wear this. No exceptions. 15% damage boost beats even Torva Helm by a large margin.",
    valueRating: 10,
    category: 'armour-head'
  },

  torvaHelm: {
    id: 'torvaHelm', name: "Torva Full Helm", slot: 'head', style: 'melee',
    icon: '⚔️', price: '65m', tier: 'bis',
    bonuses: { defenceStab: 73, defenceSlash: 71, defenceCrush: 72, strengthBonus: 8, prayer: 2 },
    requirements: { defence: 80 },
    strengths: ['Best melee head outside Slayer task', '+8 strength bonus', '+2 prayer', 'Best defence values'],
    weaknesses: ['Expensive', 'Only marginal upgrade over Neitiznot Faceguard for DPS'],
    bestUses: ['GWD bossing', 'Raids', 'Any melee off-task'],
    upgradeFrom: 'Neitiznot Faceguard',
    valueRating: 7,
    note: "Very expensive upgrade from Neitiznot Faceguard. The DPS difference is small. Prioritize weapons and boots before this.",
    category: 'armour-head'
  },

  faceguard: {
    id: 'faceguard', name: "Neitiznot Faceguard", slot: 'head', style: 'melee',
    icon: '🛡️', price: '~16m', tier: 'high',
    bonuses: { defenceStab: 56, defenceSlash: 58, defenceCrush: 60, strengthBonus: 6, prayer: 3 },
    requirements: { defence: 70, slayer: 80 },
    strengths: ['Excellent strength bonus (+6)', '+3 prayer', 'Great defence', 'Best head for off-task bossing on a budget', 'Requires Basilisk Knights KC (easy)'],
    weaknesses: ['Requires 80 Slayer for Basilisk Knights'],
    bestUses: ['Off-task bossing', 'GWD', 'General melee content'],
    upgradeFrom: 'Helm of Neitiznot',
    upgradeTo: 'Torva Full Helm',
    valueRating: 9,
    note: "Best-value melee helm in the game. Only replace it with Slayer Helm on task or Torva at endgame.",
    category: 'armour-head'
  },

  bcp: {
    id: 'bcp', name: "Bandos Chestplate", slot: 'body', style: 'melee',
    icon: '🛡️', price: '18m', tier: 'high',
    bonuses: { defenceStab: 97, defenceSlash: 102, defenceCrush: 95, strengthBonus: 6, prayer: 1 },
    requirements: { defence: 65 },
    strengths: ['+6 strength bonus', 'Strong defence', 'BiS body for most content before Torva', 'Great all-around armor'],
    weaknesses: ['Magic attack penalty', 'Torva is notably better'],
    bestUses: ['GWD', 'Slayer', 'General bossing', 'Most melee PvM'],
    upgradeFrom: 'Fighter Torso',
    upgradeTo: 'Torva Platebody',
    valueRating: 8,
    note: "The gold standard mid-level melee body. At 18m it's accessible and excellent. Most accounts should own this before worrying about Torva.",
    category: 'armour-body'
  },

  torvaBody: {
    id: 'torvaBody', name: "Torva Platebody", slot: 'body', style: 'melee',
    icon: '⚔️', price: '80m', tier: 'bis',
    bonuses: { defenceStab: 145, defenceSlash: 155, defenceCrush: 143, strengthBonus: 12, prayer: 1 },
    requirements: { defence: 80 },
    strengths: ['Best melee body in game', '+12 strength bonus (double Bandos)', 'Massive defence boost'],
    weaknesses: ['Very expensive', 'Only ~5% DPS increase over Bandos', 'Other upgrades more cost-effective first'],
    bestUses: ['Raids', 'High-level bossing', 'Content where you take a lot of damage'],
    upgradeFrom: 'Bandos Chestplate',
    valueRating: 7,
    note: "Excellent endgame piece but the 62m upgrade from Bandos gives only ~5% DPS. Prioritize Ferocious Gloves, Fang, and boots first.",
    category: 'armour-body'
  },

  bandosTasksets: {
    id: 'bandosTassets', name: "Bandos Tassets", slot: 'legs', style: 'melee',
    icon: '🛡️', price: '25m', tier: 'high',
    bonuses: { defenceStab: 82, defenceSlash: 88, defenceCrush: 80, strengthBonus: 4, prayer: 1 },
    requirements: { defence: 65 },
    strengths: ['+4 strength bonus', 'Excellent defence', 'Best-in-slot legs before Torva for most scenarios'],
    weaknesses: ['Magic penalty', 'Expensive for what it offers'],
    bestUses: ['General melee PvM', 'Bossing', 'Slayer'],
    upgradeFrom: 'Dragon Platelegs / Obsidian Platelegs',
    upgradeTo: 'Torva Platelegs',
    valueRating: 8,
    note: "Standard mid-high level melee legs. Get this alongside Bandos Chestplate.",
    category: 'armour-legs'
  },

  primordial: {
    id: 'primordial', name: "Primordial Boots", slot: 'feet', style: 'melee',
    icon: '👢', price: '30m', tier: 'bis',
    bonuses: { defenceStab: 22, defenceSlash: 25, defenceCrush: 27, strengthBonus: 5 },
    requirements: { defence: 75, attack: 75 },
    strengths: ['+5 strength bonus (best boots)', 'Best melee boots in game', 'Solid defence'],
    weaknesses: ['Expensive (30m)', 'Dragon Boots give 90% of the strength for 10% of the price'],
    bestUses: ['Endgame melee bossing'],
    upgradeFrom: 'Dragon Boots',
    valueRating: 7,
    note: "Excellent endgame piece but Dragon Boots at 300k give 4/5 of the strength bonus. Priority depends on your budget.",
    category: 'armour-feet'
  },

  ferocious: {
    id: 'ferocious', name: "Ferocious Gloves", slot: 'hands', style: 'melee',
    icon: '🥊', price: '3m (Hydra Leather)', tier: 'bis',
    bonuses: { attackStab: 16, attackSlash: 16, attackCrush: 16, strengthBonus: 14 },
    requirements: { attack: 80, defence: 80, slayer: 95 },
    strengths: ['Best melee gloves in game (+14 strength)', 'Massive DPS upgrade over Barrows Gloves', 'Costs only ~3m worth of Hydra Leather'],
    weaknesses: ['Requires 95 Slayer (Hydra task to get material)', 'Magic penalty'],
    bestUses: ['All melee content'],
    upgradeFrom: 'Barrows Gloves',
    valueRating: 10,
    note: "Best value upgrade for any melee account at 95 Slayer. +4 strength over Barrows Gloves sounds small but translates to significant DPS. Priority upgrade.",
    category: 'armour-hands'
  },

  torture: {
    id: 'torture', name: "Amulet of Torture", slot: 'neck', style: 'melee',
    icon: '📿', price: '60m', tier: 'bis',
    bonuses: { attackStab: 10, attackSlash: 10, attackCrush: 10, strengthBonus: 10 },
    requirements: { hitpoints: 75 },
    strengths: ['+10 strength (best melee amulet)', 'Best-in-slot neck for melee'],
    weaknesses: ['No defence bonus', 'Expensive', 'Fury gives nearly as much DPS at 1/30th the cost'],
    bestUses: ['Endgame melee bossing where every % of DPS matters'],
    upgradeFrom: 'Amulet of Fury',
    valueRating: 7,
    note: "At 60m the upgrade from Fury is roughly +1-2% DPS. Extremely low value per GP. Prioritize nearly everything else first.",
    category: 'armour-neck'
  },

  fury: {
    id: 'fury', name: "Amulet of Fury", slot: 'neck', style: 'melee',
    icon: '📿', price: '2.5m', tier: 'mid',
    bonuses: { attackStab: 10, attackSlash: 10, attackCrush: 10, strengthBonus: 8, prayer: 5, defenceAll: 15 },
    requirements: { hitpoints: 75 },
    strengths: ['Very cheap (2.5m)', '+5 prayer bonus', 'Strong defence bonus', 'Excellent melee and magic bonuses', 'Good all-around'],
    weaknesses: ['Torture and Blood Fury both outperform for melee DPS'],
    bestUses: ['Budget PvM', 'Magic (before Occult)', 'Off-style content'],
    upgradeFrom: 'Amulet of Glory',
    upgradeTo: 'Amulet of Torture (melee) / Occult (magic) / Anguish (ranged)',
    valueRating: 10,
    note: "Best value amulet in the game at 2.5m. Most accounts should own this before pursuing Torture/Anguish/Occult.",
    category: 'armour-neck'
  },

  anguish: {
    id: 'anguish', name: "Necklace of Anguish", slot: 'neck', style: 'ranged',
    icon: '📿', price: '50m', tier: 'bis',
    bonuses: { attackRanged: 15, rangedStrength: 5 },
    requirements: { hitpoints: 75 },
    strengths: ['+5 ranged strength (best ranged amulet)', 'Best-in-slot for ranged'],
    weaknesses: ['Expensive', 'No defence bonus'],
    bestUses: ['All ranged bossing and Slayer when budget allows'],
    upgradeFrom: 'Amulet of Fury',
    valueRating: 7,
    note: "Solid endgame ranged amulet. Worth buying before Zaryte Vambraces or Pegasian Boots for most accounts.",
    category: 'armour-neck'
  },

  occult: {
    id: 'occult', name: "Occult Necklace", slot: 'neck', style: 'magic',
    icon: '📿', price: '700k', tier: 'bis',
    bonuses: { attackMagic: 12, magicDamage: 10 },
    requirements: { magic: 70 },
    strengths: ['+10% magic damage (best magic amulet)', 'Very cheap (700k)', 'Essential for any magic build'],
    weaknesses: ['No defence bonus', 'Magic only'],
    bestUses: ['Any magic content whatsoever'],
    note: "At 700k, this is one of the best GP-per-DPS upgrades in the game. If you're using magic, you must own this. No exceptions.",
    valueRating: 10,
    category: 'armour-neck'
  },

  avernic: {
    id: 'avernic', name: "Avernic Defender", slot: 'shield', style: 'melee',
    icon: '🛡️', price: '75m', tier: 'bis',
    bonuses: { attackStab: 30, attackSlash: 29, strengthBonus: 8, defenceStab: 48, defenceSlash: 50, defenceCrush: 46 },
    requirements: { attack: 70, defence: 70 },
    strengths: ['+8 strength (best offhand melee)', 'Best-in-slot defender', 'Massive DPS upgrade over Dragon Defender'],
    weaknesses: ['Expensive (75m for hilt alone)', 'Consumable to create'],
    bestUses: ['All melee 1H weapon content'],
    upgradeFrom: 'Dragon Defender',
    valueRating: 8,
    note: "Get this after a Fang/Whip. It's a meaningful DPS upgrade and the combination of Fang + Avernic is excellent for most PvM.",
    category: 'armour-shield'
  },

  brimstone: {
    id: 'brimstone', name: "Brimstone Ring", slot: 'ring', style: 'melee',
    icon: '💍', price: '5m', tier: 'high',
    bonuses: { attackStab: 4, attackSlash: 4, attackCrush: 4, attackRanged: 4, attackMagic: 4, defenceAll: 4, strengthBonus: 4 },
    requirements: {},
    strengths: ['Ignores 10% of enemy defence (hidden passive)', 'No imbue required', 'Universally useful across all styles', 'Best budget ring for most content'],
    weaknesses: ['Imbued style rings better when style-matched'],
    bestUses: ['Budget bossing', 'Slayer (non-task)', 'Universal ring for mixed-style content'],
    upgradeFrom: 'Ring of Suffering',
    valueRating: 9,
    note: "At 5m with a powerful hidden passive, this is exceptional value. Outperforms imbued berserker ring in many scenarios. One of the best budget rings.",
    category: 'armour-ring'
  },

  infernalCape: {
    id: 'infernalCape', name: "Infernal Cape", slot: 'cape', style: 'melee',
    icon: '🔥', price: 'Earned', tier: 'bis',
    bonuses: { attackSlash: 8, strengthBonus: 8, defenceAll: 12 },
    requirements: { ranged: 92, hitpoints: 92 },
    strengths: ['Best melee cape in game', '+8 strength and attack bonus', 'Strong defence', 'Prestigious'],
    weaknesses: ['Extremely hard to obtain', 'Fire Cape is 90% as good for melee DPS'],
    bestUses: ['Endgame melee content'],
    upgradeFrom: 'Fire Cape',
    note: "Completing the Inferno is one of OSRS's greatest challenges. Fire Cape gives nearly the same melee DPS and is far easier to obtain.",
    valueRating: 10,
    category: 'armour-cape'
  },

  assembler: {
    id: 'assembler', name: "Ava's Assembler", slot: 'cape', style: 'ranged',
    icon: '🏹', price: '2m (Vorkath Head)', tier: 'bis',
    bonuses: { attackRanged: 8, rangedStrength: 2 },
    requirements: { ranged: 70 },
    strengths: ['Best ranged cape', 'Recovers ranged ammo', 'Required to maximise ranged setup'],
    weaknesses: ['Requires Vorkath\'s Head (kill Vorkath 50 times or exchange 1 head)'],
    bestUses: ['All ranged content'],
    upgradeFrom: "Ava's Accumulator",
    note: "Essential for all serious ranged builds. Get a Vorkath head by killing Vorkath or buying one.",
    valueRating: 9,
    category: 'armour-cape'
  },

  berserkerRingI: {
    id: 'berserkerRingI', name: "Berserker Ring (i)", slot: 'ring', style: 'melee',
    icon: '💍', price: '4m + 650k imbue', tier: 'high',
    bonuses: { attackSlash: 8, defenceSlash: 4, strengthBonus: 8 },
    requirements: {},
    strengths: ['+8 slash attack and +8 strength bonus', 'Best ring for slash-focused melee when matched to style'],
    weaknesses: ['Only useful for slash style', 'Brimstone Ring better for mixed/stab content'],
    bestUses: ['Content with slash weapons (Whip, Scythe, Blade of Saeldor)'],
    upgradeFrom: 'Ring of Suffering',
    valueRating: 8,
    category: 'armour-ring'
  },

  arcaneShield: {
    id: 'arcaneShield', name: "Arcane Spirit Shield", slot: 'shield', style: 'magic',
    icon: '🛡️', price: '80m', tier: 'high',
    bonuses: { attackMagic: 20, magicDamage: 5, defenceAll: 45, prayer: 3 },
    requirements: { defence: 75, prayer: 65, magic: 65 },
    strengths: ['+5% magic damage offhand', 'Good defence', 'Useful for two-hand switch content'],
    weaknesses: ['Very expensive for the magic dmg boost', 'Shadow/Sang make this less necessary'],
    bestUses: ['Zulrah (magic phases)', 'Magic Slayer', 'ToB magic setups'],
    valueRating: 6,
    category: 'armour-shield'
  },

  armaBody: {
    id: 'armaBody', name: "Armadyl Chestplate", slot: 'body', style: 'ranged',
    icon: '🏹', price: '35m', tier: 'high',
    bonuses: { defenceStab: 55, defenceSlash: 53, defenceCrush: 48, defenceRanged: 55, attackRanged: 33 },
    requirements: { defence: 70 },
    strengths: ['Best ranged body in game', 'High defence', 'Strong ranged attack bonus'],
    weaknesses: ['Expensive', 'Magic defence penalty'],
    bestUses: ['All ranged PvM'],
    upgradeFrom: 'Black Dragonhide / Void Ranged',
    valueRating: 8,
    category: 'armour-body'
  },

  armaLegs: {
    id: 'armaLegs', name: "Armadyl Chainskirt", slot: 'legs', style: 'ranged',
    icon: '🏹', price: '25m', tier: 'high',
    bonuses: { defenceStab: 47, defenceSlash: 45, defenceCrush: 40, defenceRanged: 47, attackRanged: 20 },
    requirements: { defence: 70 },
    strengths: ['Best ranged legs in game', 'Strong ranged attack bonus'],
    weaknesses: ['Expensive'],
    bestUses: ['All ranged PvM'],
    upgradeFrom: 'Black Dragonhide Chaps',
    valueRating: 8,
    category: 'armour-legs'
  },

  ancestralTop: {
    id: 'ancestralTop', name: "Ancestral Robe Top", slot: 'body', style: 'magic',
    icon: '🧙', price: '60m', tier: 'high',
    bonuses: { attackMagic: 35, magicDamage: 2, defenceMagic: 40 },
    requirements: { magic: 75, defence: 65 },
    strengths: ['+2% magic damage', 'Best magic body', 'Strong magic attack bonus'],
    weaknesses: ['Expensive', 'Shadow makes magic gear bonuses less impactful (they get tripled)'],
    bestUses: ['ToB', 'Zulrah magic phases', 'Barrows', 'Magic Slayer'],
    upgradeFrom: 'Ahrims Top',
    valueRating: 7,
    category: 'armour-body'
  },

  pegasian: {
    id: 'pegasian', name: "Pegasian Boots", slot: 'feet', style: 'ranged',
    icon: '👢', price: '18m', tier: 'bis',
    bonuses: { attackRanged: 12, defenceRanged: 22 },
    requirements: { defence: 75, ranged: 75 },
    strengths: ['Best ranged boots (+12 ranged attack)', 'Strong defence'],
    weaknesses: ['Ranger Boots give similar DPS at much lower cost'],
    bestUses: ['Endgame ranged content'],
    upgradeFrom: 'Ranger Boots',
    valueRating: 7,
    note: "Ranger Boots at 35m are nearly as good and significantly cheaper. Only upgrade when Ranger Boots are maxed out.",
    category: 'armour-feet'
  },

  oathplateHelm: {
    id: 'oathplateHelm', name: "Oathplate helm", slot: 'head', style: 'melee',
    icon: '⚔️', price: '~88m (from Yama)', tier: 'bis',
    bonuses: { defenceStab: 42, defenceSlash: 44, defenceCrush: 45, strengthBonus: 7, prayer: 3 },
    requirements: { defence: 75 },
    strengths: ['High strength bonus (+7)', '+3 prayer bonus', 'Strong across all defence styles', 'Better than Neitiznot Faceguard', 'From Yama — newer content'],
    weaknesses: ['Only useful off-task (replaced by Slayer Helm on task)', 'Magic defence penalty'],
    bestUses: ['Off-task melee bossing', 'GWD', 'Raids (off-task)', 'Content where prayer matters'],
    upgradeFrom: 'Neitiznot Faceguard',
    upgradeTo: 'Torva Full Helm (marginal upgrade)',
    valueRating: 8,
    note: "Part of the Oathplate set from Yama. Strong prayer bonus alongside excellent melee stats.",
    category: 'armour-head'
  },

  oathplateBody: {
    id: 'oathplateBody', name: "Oathplate chest", slot: 'body', style: 'melee',
    icon: '⚔️', price: '~89m (from Yama)', tier: 'bis',
    bonuses: { defenceStab: 125, defenceSlash: 130, defenceCrush: 120, strengthBonus: 8, prayer: 2 },
    requirements: { defence: 75 },
    strengths: ['High strength bonus (+8)', 'Excellent defence bonuses', 'Better than Bandos, competitive with Torva', 'Strong prayer bonus', 'Obtainable via boss drops (Yama)'],
    weaknesses: ['Magic defence penalty (melee armour)', 'Expensive from new boss'],
    bestUses: ['All melee bossing', 'Raids', 'Slayer (off-task)', 'Content where you need strong melee stats without full BiS investment'],
    upgradeFrom: 'Bandos Chestplate',
    upgradeTo: 'Torva Platebody (marginal upgrade)',
    valueRating: 8,
    note: "Dropped by Yama. Sits between Bandos and Torva in the melee body upgrade path.",
    category: 'armour-body'
  },

  oathplateLegs: {
    id: 'oathplateLegs', name: "Oathplate legs", slot: 'legs', style: 'melee',
    icon: '⚔️', price: '~90m (from Yama)', tier: 'bis',
    bonuses: { defenceStab: 95, defenceSlash: 100, defenceCrush: 92, strengthBonus: 5, prayer: 2 },
    requirements: { defence: 75 },
    strengths: ['High strength bonus', 'Better than Bandos Tassets', 'Strong defence across all styles', 'Good prayer bonus'],
    weaknesses: ['Magic defence penalty', 'New boss — price may be high initially'],
    bestUses: ['All melee bossing', 'Raids', 'General PvM'],
    upgradeFrom: 'Bandos Tassets',
    upgradeTo: 'Torva Platelegs',
    valueRating: 8,
    note: "Dropped by Yama alongside the chest piece. Completes the Oathplate set.",
    category: 'armour-legs'
  }
};

export const ITEM_SLOTS = ['head', 'neck', 'cape', 'body', 'legs', 'hands', 'feet', 'ring', 'weapon', 'shield'];

export const getItemsBySlot = (slot) => Object.values(ITEMS).filter(i => i.slot === slot);
export const getItemsByStyle = (style) => Object.values(ITEMS).filter(i => i.style === style || i.style === 'all');
