const BASE = 'https://oldschool.runescape.wiki/images/';

// Explicit mappings for items whose wiki filename differs from a naive normalisation
const EXPLICIT = {
  // ── WEAPONS ──────────────────────────────────────────────────────────────
  "Scythe of vitur":               "Scythe_of_vitur",
  "Osmumten's Fang":               "Osmumten%27s_fang",
  "Osmumten's fang":               "Osmumten%27s_fang",
  "Ghrazi Rapier":                 "Ghrazi_rapier",
  "Ghrazi rapier":                 "Ghrazi_rapier",
  "Abyssal Whip":                  "Abyssal_whip",
  "Abyssal whip":                  "Abyssal_whip",
  "Abyssal Tentacle":              "Abyssal_tentacle",
  "Twisted Bow":                   "Twisted_bow",
  "Twisted bow":                   "Twisted_bow",
  "Toxic Blowpipe":                "Toxic_blowpipe",
  "Toxic blowpipe":                "Toxic_blowpipe",
  "Dragon Hunter Crossbow":        "Dragon_hunter_crossbow",
  "Dragon hunter crossbow":        "Dragon_hunter_crossbow",
  "Armadyl Crossbow":              "Armadyl_crossbow",
  "Armadyl crossbow":              "Armadyl_crossbow",
  "Rune Crossbow":                 "Rune_crossbow",
  "Rune crossbow":                 "Rune_crossbow",
  "Magic Shortbow (i)":            "Magic_shortbow_%28i%29",
  "Blowpipe":                      "Toxic_blowpipe",
  "Tumeken's Shadow":              "Tumeken%27s_shadow",
  "Tumeken's shadow":              "Tumeken%27s_shadow",
  "Sanguinesti Staff":             "Sanguinesti_staff",
  "Sanguinesti staff":             "Sanguinesti_staff",
  "Trident of the Swamp":          "Trident_of_the_swamp",
  "Trident of the Seas":           "Trident_of_the_seas",
  "Trident of the seas":           "Trident_of_the_seas",
  "Kodai Wand":                    "Kodai_wand",
  "Ancient Staff":                 "Ancient_staff",
  "Iban's Staff":                  "Iban%27s_staff",
  "Master Wand":                   "Master_wand",
  "Dragon Scimitar":               "Dragon_scimitar",
  "Saradomin Sword":               "Saradomin_sword",
  "Zamorakian Spear":              "Zamorakian_spear",
  "Zamorakian hasta":              "Zamorakian_hasta",
  "Zamorakian Hasta":              "Zamorakian_hasta",
  "Dharok's Greataxe":             "Dharok%27s_greataxe",
  "Dragon Warhammer":              "Dragon_warhammer",
  "Bandos Godsword":               "Bandos_godsword",
  "Arclight":                      "Arclight",
  "Ursine Chainmace":              "Ursine_chainmace",
  "Leaf-bladed Battleaxe":         "Leaf-bladed_battleaxe",
  "Rune Scimitar":                 "Rune_scimitar",
  "Dragon Sword":                  "Dragon_sword",
  "Tome of Water":                 "Tome_of_water",
  "Tome of Fire":                  "Tome_of_fire",

  // ── SHIELDS / OFFHAND ─────────────────────────────────────────────────────
  "Avernic Defender":              "Avernic_defender",
  "Avernic defender":              "Avernic_defender",
  "Dragon Defender":               "Dragon_defender",
  "Dragon defender":               "Dragon_defender",
  "Rune Defender":                 "Rune_defender",
  "Twisted Buckler":               "Twisted_buckler",
  "Dragonfire Ward":               "Dragonfire_ward",
  "Dragonfire Shield":             "Dragonfire_shield",
  "Anti-dragon Shield":            "Anti-dragon_shield",
  "Mirror Shield":                 "Mirror_shield",
  "Arcane Spirit Shield":          "Arcane_spirit_shield",
  "Spectral Spirit Shield":        "Spectral_spirit_shield",
  "Elysian Spirit Shield":         "Elysian_spirit_shield",
  "Crystal Shield":                "Crystal_shield",

  // ── HELMS ─────────────────────────────────────────────────────────────────
  "Slayer Helm (i)":               "Slayer_helmet_%28i%29",
  "Slayer helmet (i)":             "Slayer_helmet_%28i%29",
  "Neitiznot Faceguard":           "Neitiznot_faceguard",
  "Helm of Neitiznot":             "Helm_of_neitiznot",
  "Void Ranger Helm":              "Void_ranger_helm",
  "Void Mage Helm":                "Void_mage_helm",
  "Void Melee Helm":               "Void_melee_helm",
  "Torva Full Helm":               "Torva_full_helm",
  "Torva full helm":               "Torva_full_helm",
  "Masori Mask (f)":               "Masori_mask_%28f%29",
  "Armadyl Helmet":                "Armadyl_helmet",
  "Armadyl helmet":                "Armadyl_helmet",
  "Ancestral Hat":                 "Ancestral_hat",
  "Ancestral hat":                 "Ancestral_hat",
  "Serpentine Helm":               "Serpentine_helm",
  "Serpentine helm":               "Serpentine_helm",
  "Ahrim's Hood":                  "Ahrim%27s_hood",
  "Dharok's Helm":                 "Dharok%27s_helm",
  "Berserker Helm":                "Berserker_helm",
  "Rune Full Helm":                "Rune_full_helm",
  "Mystic Hat":                    "Mystic_hat_%28blue%29",

  // ── BODIES ────────────────────────────────────────────────────────────────
  "Bandos Chestplate":             "Bandos_chestplate",
  "Bandos chestplate":             "Bandos_chestplate",
  "Armadyl Chestplate":            "Armadyl_chestplate",
  "Armadyl chestplate":            "Armadyl_chestplate",
  "Ancestral Robe Top":            "Ancestral_robe_top",
  "Ancestral robe top":            "Ancestral_robe_top",
  "Torva Platebody":               "Torva_platebody",
  "Torva platebody":               "Torva_platebody",
  "Masori Body (f)":               "Masori_body_%28f%29",
  "Elite Void Top":                "Elite_void_top",
  "Void Knight Top":               "Void_knight_top",
  "Ahrim's Robetop":               "Ahrim%27s_robetop",
  "Ahrims":                        "Ahrim%27s_robetop",
  "Ancestral / Ahrims":            "Ancestral_robe_top",
  "Karil's Leathertop":            "Karil%27s_leathertop",
  "Fighter Torso":                 "Fighter_torso",
  "Mystic Robe Top":               "Mystic_robe_top",
  "Rune Platebody":                "Rune_platebody",

  // ── LEGS ──────────────────────────────────────────────────────────────────
  "Bandos Tassets":                "Bandos_tassets",
  "Bandos tassets":                "Bandos_tassets",
  "Armadyl Chainskirt":            "Armadyl_chainskirt",
  "Armadyl chainskirt":            "Armadyl_chainskirt",
  "Ancestral Robe Bottom":         "Ancestral_robe_bottom",
  "Ancestral robe bottom":         "Ancestral_robe_bottom",
  "Torva Platelegs":               "Torva_platelegs",
  "Torva platelegs":               "Torva_platelegs",
  "Masori Chaps (f)":              "Masori_chaps_%28f%29",
  "Elite Void Robe":               "Elite_void_robe",
  "Void Knight Robe":              "Void_knight_robe",
  "Ahrim's Robeskirt":             "Ahrim%27s_robeskirt",
  "Karil's Leatherskirt":          "Karil%27s_leatherskirt",
  "Mystic Robe Bottom":            "Mystic_robe_bottom",
  "Rune Platelegs":                "Rune_platelegs",
  "Obsidian Platelegs":            "Obsidian_platelegs",

  // ── GLOVES ────────────────────────────────────────────────────────────────
  "Ferocious Gloves":              "Ferocious_gloves",
  "Ferocious gloves":              "Ferocious_gloves",
  "Barrows Gloves":                "Barrows_gloves",
  "Barrows gloves":                "Barrows_gloves",
  "Zaryte Vambraces":              "Zaryte_vambraces",
  "Zaryte vambraces":              "Zaryte_vambraces",
  "Tormented Bracelet":            "Tormented_bracelet",
  "Void Knight Gloves":            "Void_knight_gloves",
  "Black D'hide Vambraces":        "Black_d%27hide_vambraces",
  "Dragon Gloves":                 "Dragon_gloves",
  "Rune Gloves":                   "Rune_gloves",
  "Mystic Gloves":                 "Mystic_gloves_%28blue%29",

  // ── BOOTS ─────────────────────────────────────────────────────────────────
  "Primordial Boots":              "Primordial_boots",
  "Primordial boots":              "Primordial_boots",
  "Pegasian Boots":                "Pegasian_boots",
  "Pegasian boots":                "Pegasian_boots",
  "Eternal Boots":                 "Eternal_boots",
  "Eternal boots":                 "Eternal_boots",
  "Dragon Boots":                  "Dragon_boots",
  "Dragon boots":                  "Dragon_boots",
  "Ranger Boots":                  "Ranger_boots",
  "Mystic Boots":                  "Mystic_boots_%28blue%29",
  "Infinity Boots":                "Infinity_boots",
  "Rune Boots":                    "Rune_boots",
  "Snakeskin Boots":               "Snakeskin_boots",

  // ── NECK ──────────────────────────────────────────────────────────────────
  "Amulet of Torture":             "Amulet_of_torture",
  "Amulet of torture":             "Amulet_of_torture",
  "Amulet of Fury":                "Amulet_of_fury",
  "Amulet of fury":                "Amulet_of_fury",
  "Necklace of Anguish":           "Necklace_of_anguish",
  "Necklace of anguish":           "Necklace_of_anguish",
  "Occult Necklace":               "Occult_necklace",
  "Occult necklace":               "Occult_necklace",
  "Amulet of Glory":               "Amulet_of_glory",

  // ── CAPES ─────────────────────────────────────────────────────────────────
  "Infernal Cape":                 "Infernal_cape",
  "Infernal cape":                 "Infernal_cape",
  "Fire Cape":                     "Fire_cape",
  "Fire cape":                     "Fire_cape",
  "Ava's Assembler":               "Ava%27s_assembler",
  "Ava's assembler":               "Ava%27s_assembler",
  "Ava's Accumulator":             "Ava%27s_accumulator",
  "God Cape (i)":                  "God_cape_%28i%29",
  "Imbued God Cape":               "Imbued_god_cape",
  "Imbued Saradomin Cape":         "Imbued_saradomin_cape",
  "Imbued Zamorak Cape":           "Imbued_zamorak_cape",
  "Imbued Guthix Cape":            "Imbued_guthix_cape",
  "Mythical Cape":                 "Mythical_cape",
  "Saradomin Cape":                "Saradomin_cape",
  "Obby Cape":                     "Fire_cape",
  "Obsidian Cape":                 "Obsidian_cape",

  // ── RINGS ─────────────────────────────────────────────────────────────────
  "Berserker Ring (i)":            "Berserker_ring_%28i%29",
  "Berserker Ring":                "Berserker_ring",
  "Archers Ring (i)":              "Archers_ring_%28i%29",
  "Archers' Ring (i)":             "Archers_ring_%28i%29",
  "Seers Ring (i)":                "Seers_ring_%28i%29",
  "Seers Ring":                    "Seers_ring",
  "Archers Ring":                  "Archers_ring",
  "Venator Ring":                  "Venator_ring",
  "Brimstone Ring":                "Brimstone_ring",
  "Brimstone ring":                "Brimstone_ring",
  "Twisted Ring":                  "Twisted_ring",
  "Ultor Ring":                    "Ultor_ring",
  "Magus Ring":                    "Magus_ring",
  "Bellator Ring":                 "Bellator_ring",
  "Ring of Suffering (i)":         "Ring_of_suffering_%28i%29",
  "Ring of Recoil":                "Ring_of_recoil",

  // ── INQUISITOR SET ────────────────────────────────────────────────────────
  "Inquisitor's Great Helm":        "Inquisitor%27s_great_helm",
  "Inquisitor's Hauberk":           "Inquisitor%27s_hauberk",
  "Inquisitor's Plateskirt":        "Inquisitor%27s_plateskirt",
  "Inquisitor's Mace":              "Inquisitor%27s_mace",

  // ── AMMO ──────────────────────────────────────────────────────────────────
  "Diamond Bolts (e)":             "Diamond_bolts_%28e%29",
  "Ruby Bolts (e)":                "Ruby_bolts_%28e%29",
  "Diamond Dragon Bolts (e)":      "Diamond_dragon_bolts_%28e%29_5",
  "Ruby Dragon Bolts (e)":         "Ruby_dragon_bolts_%28e%29_5",
  "Dragon Bolts (e)":              "Dragon_bolts_5",
  "Dragon Bolts":                  "Dragon_bolts_5",
  "Dragon Darts":                  "Dragon_dart",
  "Dragon darts":                  "Dragon_dart",
  "Amethyst Arrows":               "Amethyst_arrow",
  "Dragon Arrows":                 "Dragon_arrow",
  "Broad Bolts":                   "Broad_bolts",

  // ── POTIONS ───────────────────────────────────────────────────────────────
  "Prayer Potion (4)":             "Prayer_potion%284%29",
  "Prayer potion (4)":             "Prayer_potion%284%29",
  "Super Combat Potion":           "Super_combat_potion%284%29",
  "Super combat potion":           "Super_combat_potion%284%29",
  "Super Combat Potion (4)":       "Super_combat_potion%284%29",
  "Divine Super Combat Potion":    "Divine_super_combat_potion%284%29",
  "Divine Super Combat Potion (4)":"Divine_super_combat_potion%284%29",
  "Divine super combat potion":    "Divine_super_combat_potion%284%29",
  "Ranging Potion (4)":            "Ranging_potion%284%29",
  "Ranging potion (4)":            "Ranging_potion%284%29",
  "Divine Ranging Potion (4)":     "Divine_ranging_potion%284%29",
  "Divine ranging potion (4)":     "Divine_ranging_potion%284%29",
  "Divine Ranging Potion":         "Divine_ranging_potion%284%29",
  "Magic Potion (4)":              "Magic_potion%284%29",
  "Anti-Venom+":                   "Anti-venom%2B%284%29",
  "Anti-venom+":                   "Anti-venom%2B%284%29",
  "Anti-Venom+ (4)":               "Anti-venom%2B%284%29",
  "Antidote++(4)":                 "Antidote%2B%2B%284%29",
  "Saradomin Brew (4)":            "Saradomin_brew%284%29",
  "Saradomin brew (4)":            "Saradomin_brew%284%29",
  "Super Restore (4)":             "Super_restore%284%29",
  "Super restore (4)":             "Super_restore%284%29",
  "Stamina Potion (4)":            "Stamina_potion%284%29",
  "Stamina potion (4)":            "Stamina_potion%284%29",
  "Extended Antifire":             "Extended_antifire%284%29",
  "Extended Antifire (4)":         "Extended_antifire%284%29",
  "Extended Super Antifire":       "Extended_super_antifire%284%29",
  "Extended Super Antifire (4)":   "Extended_super_antifire%284%29",
  "Super Antifire Potion (4)":     "Super_antifire_potion%284%29",
  "Bastion Potion (4)":            "Bastion_potion%284%29",
  "Battlemage Potion (4)":         "Battlemage_potion%284%29",

  // ── FOOD ──────────────────────────────────────────────────────────────────
  "Shark":                         "Shark",
  "Anglerfish":                    "Anglerfish",
  "Karambwan":                     "Cooked_karambwan",
  "Cooked Karambwan":              "Cooked_karambwan",
  "Dark Crab":                     "Dark_crab",
  "Manta Ray":                     "Manta_ray",
  "Sea Turtle":                    "Sea_turtle",

  // ── UTILITY ───────────────────────────────────────────────────────────────
  "Rune Pouch":                    "Rune_pouch",
  "Herb Sack":                     "Herb_sack",
  "Teleport Tab":                  "Camelot_teleport",
  "Teleport to House":             "Teleport_to_house",
  "Ancient Staff / Kodai":         "Ancient_staff",
  "Blood Runes":                   "Blood_rune",
  "Ice Runes (Water+Death)":       "Ice_barrage",
  "Ice Barrage Runes":             "Ice_barrage",
  "Blood Barrage Runes":           "Blood_barrage",
  "Nature Rune":                   "Nature_rune",
  "Looting Bag":                   "Looting_bag",
  "Slayer's Enchantment":          "Slayer%27s_enchantment",
  "Bonecrusher":                   "Bonecrusher",
  "Bracelet of Ethereum":          "Bracelet_of_ethereum",
  "Dragon Pickaxe":                "Dragon_pickaxe",
  "Spectral Spirit Shield":        "Spectral_spirit_shield",
  "Elysian Spirit Shield":         "Elysian_spirit_shield",
  "Dinhs Bulwark":                 "Dinh%27s_bulwark",
  "Dinh's Bulwark":                "Dinh%27s_bulwark",
  "Keris Partisan":                "Keris_partisan",
  "Keris Partisan of Corruption":  "Keris_partisan_of_corruption",

  // ── NEW CONTENT (Yama / 2025 updates) ────────────────────────────────────
  "Oathplate helm":                "Oathplate_helm",
  "Oathplate chest":               "Oathplate_chest",
  "Oathplate legs":                "Oathplate_legs",
  "Oathplate armour set":          "Oathplate_helm",
};

const BASE_URL = BASE;

export function getItemIconUrl(name) {
  if (!name) return null;

  // 1. Exact match
  if (EXPLICIT[name]) return `${BASE_URL}${EXPLICIT[name]}.png`;

  // 2. Case-insensitive match
  const lk = name.toLowerCase();
  for (const [k, v] of Object.entries(EXPLICIT)) {
    if (k.toLowerCase() === lk) return `${BASE_URL}${v}.png`;
  }

  // 3. Partial match (e.g. "Prayer Potion (4) x4" → "Prayer Potion (4)")
  for (const [k, v] of Object.entries(EXPLICIT)) {
    if (lk.startsWith(k.toLowerCase())) return `${BASE_URL}${v}.png`;
  }

  // 4. Auto-generate from name
  const auto = name
    .replace(/\s+/g, '_')
    .replace(/'/g, '%27')
    .replace(/\+/g, '%2B')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29');

  return `${BASE_URL}${auto}.png`;
}

export function itemImg(name, size = 28, fallbackEmoji = '📦') {
  const url = getItemIconUrl(name);
  const safeEmoji = fallbackEmoji.replace(/'/g, "\\'");
  return `<img
    src="${url}"
    alt="${name.replace(/"/g, '&quot;')}"
    class="item-icon-img"
    style="width:${size}px;height:${size}px"
    onerror="this.outerHTML='<span class=\\'item-icon-emoji\\'>${safeEmoji}</span>'"
  >`;
}
