import './index.css';
import { ITEMS } from './data/items.js';
import { BOSSES } from './data/bosses.js';
import { BOSSES_EXTRA } from './data/bosses-extra.js';
import { SLAYER_TASKS, SLAYER_LIST, BLOCK_SUGGESTIONS, SKIP_SUGGESTIONS } from './data/slayer.js';
import { RAIDS, RAIDS_LIST } from './data/raids.js';
import { getItemIconUrl, itemImg } from './data/itemIcons.js';
import { VERSION, CHANGELOG } from './data/version.js';
import { buildBudgetSetup, calcSetupCost, getItemPrice, ITEM_PRICES } from './data/itemPrices.js';
import { refreshPrices, getLivePrice, formatPrice, isPriceStale, getPriceAge, isPriceDerived, COMPOSITE_ITEMS } from './data/priceService.js';
import { FAIRY_RING_NODES, getBestRoute, getBossFairyRing } from './data/transport.js';

// ── MERGED DATA ───────────────────────────────────────────────────────────────
const ALL_BOSSES = { ...BOSSES, ...BOSSES_EXTRA };
const ALL_BOSS_LIST = Object.values(ALL_BOSSES);

// ── PERSISTENT SETTINGS ───────────────────────────────────────────────────────
const SETTINGS_KEY = 'gearscape_settings_v1';

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch { return {}; }
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      budget: state.budget,
      username: state.profile?.username || null,
      unlocks: [...state.unlocks],
      selectedSetup: state.selectedSetup,
    }));
  } catch {}
}

// ── STATE ─────────────────────────────────────────────────────────────────────
const _saved = loadSettings();
const state = {
  view: 'home',
  profile: null,
  budget: _saved.budget ?? null,
  unlocks: new Set(_saved.unlocks || []),
  selectedBoss: null,
  selectedSetup: _saved.selectedSetup || 'standard',
  selectedTask: null,
  selectedSlayerTier: 'recommended',
  selectedRaid: null,
  selectedRaidSetup: 'standard',
  selectedRaidStyle: 'melee',
  gearFilter: 'all',
  bossFilter: 'all',
};

// ── OSRS SKILL ICONS ─────────────────────────────────────────────────────────
const W = 'https://oldschool.runescape.wiki/images/';
const SKILL_ICONS = {
  attack:       `${W}Attack_icon.png`,
  defence:      `${W}Defence_icon.png`,
  strength:     `${W}Strength_icon.png`,
  hitpoints:    `${W}Hitpoints_icon.png`,
  ranged:       `${W}Ranged_icon.png`,
  prayer:       `${W}Prayer_icon.png`,
  magic:        `${W}Magic_icon.png`,
  cooking:      `${W}Cooking_icon.png`,
  woodcutting:  `${W}Woodcutting_icon.png`,
  fletching:    `${W}Fletching_icon.png`,
  fishing:      `${W}Fishing_icon.png`,
  firemaking:   `${W}Firemaking_icon.png`,
  crafting:     `${W}Crafting_icon.png`,
  smithing:     `${W}Smithing_icon.png`,
  mining:       `${W}Mining_icon.png`,
  herblore:     `${W}Herblore_icon.png`,
  agility:      `${W}Agility_icon.png`,
  thieving:     `${W}Thieving_icon.png`,
  slayer:       `${W}Slayer_icon.png`,
  farming:      `${W}Farming_icon.png`,
  runecrafting: `${W}Runecraft_icon.png`,
  hunter:       `${W}Hunter_icon.png`,
  construction: `${W}Construction_icon.png`,
};

// ── PRAYER ICONS ──────────────────────────────────────────────────────────────
const PRAYER_ICONS = {
  'Piety':                   `${W}Piety.png`,
  'Rigour':                  `${W}Rigour.png`,
  'Augury':                  `${W}Augury.png`,
  'Protect from Melee':      `${W}Protect_from_Melee.png`,
  'Protect from Missiles':   `${W}Protect_from_Missiles.png`,
  'Protect from Magic':      `${W}Protect_from_Magic.png`,
  'Eagle Eye':               `${W}Eagle_Eye.png`,
  'Hawk Eye':                `${W}Hawk_Eye.png`,
  'Mystic Might':            `${W}Mystic_Might.png`,
  'Smite':                   `${W}Smite.png`,
  'Redemption':              `${W}Redemption.png`,
  'Retribution':             `${W}Retribution.png`,
};

function prayerImg(name) {
  const url = PRAYER_ICONS[name.split(' / ')[0].split(' (')[0].trim()];
  if (!url) return `<span class="tip-icon">🙏</span>`;
  return `<img src="${url}" alt="${esc(name)}" class="prayer-icon-img" onerror="this.outerHTML='<span class=\\'tip-icon\\'>🙏</span>'">`;
}

// ── SLAYER MONSTER ICONS ──────────────────────────────────────────────────────
const SLAYER_MONSTER_ICONS = {
  abyssalDemons:  `${W}Abyssal_demon.png`,
  dustDevils:     `${W}Dust_devil.png`,
  nechryaels:     `${W}Nechryael.png`,
  gargoyles:      `${W}Gargoyle.png`,
  hydras:         `${W}Alchemical_Hydra.png`,
  bloodvelds:     `${W}Bloodveld.png`,
  drakes:         `${W}Drake.png`,
  basiliskKnights:`${W}Basilisk_Knight.png`,
};

// ── BOSS ICONS ────────────────────────────────────────────────────────────────
const BOSS_ICONS = {
  // Original bosses — using most recognisable/correct wiki image names
  hydra:            `${W}Alchemical_Hydra_%28serpentine%29.png`,
  vorkath:          `${W}Vorkath.png`,
  cerberus:         `${W}Cerberus.png`,
  bandos:           `${W}General_Graardor.png`,
  zulrah:           `${W}Zulrah_%28serpentine%29.png`,
  armadyl:          `${W}Kree%27arra.png`,
  // Extra bosses
  barrows:          `${W}Ahrim_the_Blighted.png`,
  kbd:              `${W}King_Black_Dragon.png`,
  giantMole:        `${W}Giant_Mole.png`,
  dagannoths:       `${W}Dagannoth_Prime.png`,
  corporealBeast:   `${W}Corporeal_Beast.png`,
  commanderZilyana: `${W}Commander_Zilyana.png`,
  kril:             `${W}K%27ril_Tsutsaroth.png`,
  kalphiteQueen:    `${W}Kalphite_Queen.png`,
  nex:              `${W}Nex.png`,
  scorpia:          `${W}Scorpia.png`,
  nightmare:        `${W}The_Nightmare.png`,
  phantomMuspah:    `${W}Phantom_Muspah_%28ranged%29.png`,
  vardorvis:        `${W}Vardorvis.png`,
  // New bosses
  yama:             `${W}Yama.png`,
  sire:             `${W}Abyssal_Sire.png`,
  kraken:           `${W}Kraken.png`,
  grotesqueGuardians:`${W}Dusk.png`,
  sarachnis:        `${W}Sarachnis.png`,
  duke:             `${W}Duke_Sucellus.png`,
  leviathan:        `${W}The_Leviathan.png`,
  whisperer:        `${W}The_Whisperer.png`,
};

// ── HELPERS ───────────────────────────────────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);
const esc = (s) => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');

const SLOT_ICONS = {
  head:'🎩', neck:'📿', cape:'🧣', body:'🧥', legs:'👖',
  hands:'🧤', feet:'👟', ring:'💍', weapon:'⚔️', shield:'🛡️', ammo:'🏹',
};
const slotIcon = (s) => SLOT_ICONS[s] || '📦';

// Item emoji fallbacks for when wiki images fail
const INV_EMOJI_MAP = [
  ['prayer potion','🔵'],['divine','✨'],['super combat','⚗️'],
  ['ranging potion','🟤'],['anti-venom','🟢'],['antipoison','🟢'],['antidote','🟢'],
  ['saradomin brew','🍺'],['super restore','💊'],['stamina','👟'],['antifire','🧪'],
  ['shark','🐟'],['karambwan','🦑'],['anglerfish','🐠'],['dark crab','🦀'],
  ['rune pouch','👜'],['herb sack','🌿'],['teleport','📜'],
  ['blood rune','🔮'],['ice barrage','❄️'],['nature rune','🌿'],
  ['looting bag','🎒'],['dragon dart','🎯'],['diamond bolt','🏹'],['ruby bolt','🏹'],
  ['blowpipe','🎯'],['crossbow','🏹'],['potion','🧪'],['food','🍖'],
];
const itemEmoji = (name) => {
  const l = name.toLowerCase();
  for (const [k,e] of INV_EMOJI_MAP) if (l.includes(k)) return e;
  return '📦';
};

const PRICE_TIERS = [
  { max: 0, label: 'Free' },
  { max: 5, label: 'Budget' },
  { max: 30, label: 'Mid' },
  { max: 100, label: 'High' },
  { max: 500, label: 'Expensive' },
  { max: Infinity, label: 'BiS' },
];

function parseGP(str) {
  if (!str) return 0;
  const s = str.toLowerCase().replace(/[,+\s]/g,'');
  const n = parseFloat(s);
  if (s.includes('b')) return n * 1000;
  if (s.includes('m')) return n;
  if (s.includes('k')) return n / 1000;
  return n / 1e6;
}

function tierBadge(tier) {
  const map = { bis:['badge-gold','BiS'], meta:['badge-purple','Meta'], high:['badge-blue','High'], mid:['badge-green','Mid'], budget:['badge-green','Budget'], entry:['badge-orange','Entry'] };
  const [cls, label] = map[tier] || ['badge-blue', tier];
  return `<span class="badge ${cls}">${label}</span>`;
}

function difficultyPips(level) {
  return `<div class="difficulty-pips">${[1,2,3].map(i => `<div class="pip${i<=level?' filled':''}"></div>`).join('')}</div>`;
}

function openModal(titleOrHtml, bodyHtml) {
  if (bodyHtml !== undefined) {
    $('#modal-content').innerHTML = `<div class="modal-title-row"><h3 style="margin:0;font-size:16px;color:var(--text-primary)">${titleOrHtml}</h3></div>${bodyHtml}`;
  } else {
    $('#modal-content').innerHTML = titleOrHtml;
  }
  $('#modal-overlay').classList.remove('hidden');
}
function closeModal() { $('#modal-overlay').classList.add('hidden'); $('#modal-content').innerHTML = ''; }

function weaknessWidth(l) { return {excellent:92,good:68,average:44,poor:22,avoid:8,'varies':30,'varies-per-king':30}[l] || 30; }

// ── ITEM DISPLAY ──────────────────────────────────────────────────────────────
function gearSlotImg(itemName, size = 24) {
  if (!itemName) return `<span style="font-size:16px">${slotIcon('weapon')}</span>`;
  const url = getItemIconUrl(itemName);
  const fb = esc(itemEmoji(itemName));
  return `<img src="${url}" alt="${esc(itemName)}" style="width:${size}px;height:${size}px;image-rendering:pixelated;object-fit:contain" onerror="this.outerHTML='<span style=\\'font-size:${size}px\\'>${fb}</span>'">`;
}

function invSlotHtml(slot) {
  if (!slot) return `<div class="inv-slot empty"></div>`;
  const url = getItemIconUrl(slot.item);
  const fb = esc(itemEmoji(slot.item));
  const nameSafe = esc(slot.item.replace(/\s*\(.*?\)/,''));
  const purposeSafe = esc(slot.purpose || '');
  const qtyHtml = slot.qty > 1 ? `<div class="inv-qty">${slot.qty}</div>` : '';
  return `
    <div class="inv-slot${slot.important?' important':''}">
      <div class="inv-img-wrap">
        <img src="${url}" alt="${esc(slot.item)}" class="item-icon-img"
          onerror="this.outerHTML='<span class=\\'item-icon-emoji\\'>${fb}</span>'">
      </div>
      ${qtyHtml}
      <div class="inv-tooltip">
        <div class="inv-tooltip-name">${esc(slot.item)}${slot.qty>1?` ×${slot.qty}`:''}</div>
        <div class="inv-tooltip-purpose">${purposeSafe}</div>
        ${slot.runeContents ? `<div class="inv-tooltip-runes">${slot.runeContents.map(r=>`<div>• ${esc(r)}</div>`).join('')}</div>` : ''}
      </div>
    </div>`;
}

function renderInventory(items) {
  const slots = [...(items||[])];
  while (slots.length < 28) slots.push(null);
  return `<div class="inventory-grid">${slots.map(invSlotHtml).join('')}</div>`;
}

function gearItemTooltip(itemName) {
  const d = ITEM_PRICES[itemName];
  if (!d) return itemName;
  const tierLabels = ['', 'Starter', 'Budget', 'Mid-tier', 'High-end', 'BiS'];
  const styleMap = { melee: 'Melee', ranged: 'Ranged', magic: 'Magic' };
  const styles = d.styles.map(s => styleMap[s] || s).join(' / ');
  const gp = d.unlock ? `Earned (${d.unlock})` : d.gp >= 1 ? `~${d.gp}m GP` : d.gp > 0 ? `~${Math.round(d.gp * 1000)}k GP` : 'Free';
  const tier = tierLabels[d.tier] || 'Good';
  return `${itemName}\n${d.slot.charAt(0).toUpperCase()+d.slot.slice(1)} · ${styles}\n${tier} · ${gp}`;
}

function renderGearSlots(gear) {
  const order = ['head','neck','cape','body','legs','hands','feet','ring','weapon','shield','ammo'];
  return `<div class="gear-layout">${order.map(slot => {
    const item = gear?.[slot];
    if (!item) return '';
    const tip = gearItemTooltip(item);
    return `<div class="gear-slot" data-tip="${esc(tip)}">
      ${gearSlotImg(item, 26)}
      <div><div class="gs-label">${slot}</div><div class="gs-item">${esc(item)}</div></div>
    </div>`;
  }).join('')}</div>`;
}

function renderWeaknesses(weaknesses) {
  const styles = [{ key:'melee',label:'Melee' }, { key:'ranged',label:'Range' }, { key:'magic',label:'Magic' }];
  return `<div class="weakness-section">
    <div class="weakness-label">Weakness vs style</div>
    ${styles.map(({key,label}) => {
      const lvl = weaknesses?.[key] || 'average';
      const w = weaknessWidth(lvl);
      const display = lvl.replace(/-per-king|varies-?/g,'').trim() || 'average';
      return `<div class="weakness-row">
        <span class="wr-style">${label}</span>
        <div class="wr-bar-wrap"><div class="wr-bar ${display}" style="width:${w}%"></div></div>
        <span class="wr-label ${display}">${display.charAt(0).toUpperCase()+display.slice(1)}</span>
      </div>`;
    }).join('')}
  </div>`;
}

// ── NAVIGATION ────────────────────────────────────────────────────────────────
const VIEW_LABELS = { home:'Home', profile:'My Profile', bosses:'Boss Prep', slayer:'Slayer Advisor', gear:'Gear Browser', raids:'Raids', roadmap:'Upgrade Path', map:'World Map' };

function navigate(view) {
  state.view = view;
  $$('.nav-link').forEach(a => a.classList.toggle('active', a.dataset.view === view));
  $('#page-breadcrumb').textContent = VIEW_LABELS[view] || view;
  render();
  if (view === 'map') setTimeout(initPvMMap, 0);
}

// ── PROFILE / HISCORES ────────────────────────────────────────────────────────
const SKILL_ORDER = [
  {key:'attack',emoji:'⚔️',name:'Attack'},{key:'defence',emoji:'🛡️',name:'Defence'},
  {key:'strength',emoji:'💪',name:'Strength'},{key:'hitpoints',emoji:'❤️',name:'Hitpoints'},
  {key:'ranged',emoji:'🏹',name:'Ranged'},{key:'prayer',emoji:'🙏',name:'Prayer'},
  {key:'magic',emoji:'🔮',name:'Magic'},{key:'cooking',emoji:'🍳',name:'Cooking'},
  {key:'woodcutting',emoji:'🌲',name:'Woodcutting'},{key:'fletching',emoji:'🪃',name:'Fletching'},
  {key:'fishing',emoji:'🎣',name:'Fishing'},{key:'firemaking',emoji:'🔥',name:'Firemaking'},
  {key:'crafting',emoji:'🔨',name:'Crafting'},{key:'smithing',emoji:'⚒️',name:'Smithing'},
  {key:'mining',emoji:'⛏️',name:'Mining'},{key:'herblore',emoji:'🌿',name:'Herblore'},
  {key:'agility',emoji:'🏃',name:'Agility'},{key:'thieving',emoji:'🤫',name:'Thieving'},
  {key:'slayer',emoji:'🗡️',name:'Slayer'},{key:'farming',emoji:'🌱',name:'Farming'},
  {key:'runecrafting',emoji:'🔮',name:'Runecrafting'},{key:'hunter',emoji:'🦌',name:'Hunter'},
  {key:'construction',emoji:'🏠',name:'Construction'},
];

function parseHiscores(csv) {
  const lines = csv.trim().split('\n');
  const skills = ['overall','attack','defence','strength','hitpoints','ranged','prayer','magic','cooking','woodcutting','fletching','fishing','firemaking','crafting','smithing','mining','herblore','agility','thieving','slayer','farming','runecrafting','hunter','construction'];
  const res = {};
  lines.forEach((line,i) => {
    if (i >= skills.length) return;
    const [rank,level] = line.split(',');
    res[skills[i]] = { level: parseInt(level)||1, rank: parseInt(rank)||-1 };
  });
  return res;
}

function combatLevel(skills) {
  const a=skills.attack?.level||1, s=skills.strength?.level||1, d=skills.defence?.level||1;
  const h=skills.hitpoints?.level||10, p=skills.prayer?.level||1;
  const r=skills.ranged?.level||1, m=skills.magic?.level||1;
  const base=0.25*(d+h+Math.floor(p/2));
  return Math.floor(base+Math.max(0.325*(a+s), 0.325*Math.floor(r*1.5), 0.325*Math.floor(m*1.5)));
}

function levelClass(l) { return l>=90?'level-high':l>=70?'level-mid':'level-low'; }

// ── GOALS SYSTEM ──────────────────────────────────────────────────────────────
const GOALS_DB = [
  {
    id:'piety', icon:'🙏', name:'Unlock Piety', category:'prayer',
    desc:'+25% melee strength, +20% accuracy. Biggest single PvM DPS boost you can get.',
    reqs: (sk) => [
      { met: sk.prayer?.level >= 70, text: `70 Prayer (${sk.prayer?.level||1}/70)`, progress: Math.min(sk.prayer?.level||1, 70), max: 70 },
      { met: true, text: 'King\'s Ransom + Holy Grail (quests)', progress: 100, max: 100 },
    ],
    priority: 10,
  },
  {
    id:'rigour', icon:'🏹', name:'Unlock Rigour', category:'prayer',
    desc:'+23% ranged strength, +20% accuracy, +25% defence. BiS ranged prayer.',
    reqs: (sk) => [
      { met: sk.prayer?.level >= 74, text: `74 Prayer (${sk.prayer?.level||1}/74)`, progress: Math.min(sk.prayer?.level||1, 74), max: 74 },
      { met: state.unlocks.has('cox'), text: 'Torn prayer scroll from Chambers of Xeric', progress: 0, max: 1 },
    ],
    priority: 9,
  },
  {
    id:'slayer_helm', icon:'🪖', name:'Get Slayer Helm (i)', category:'slayer',
    desc:'Mandatory for Slayer bossing. 15-17% damage/accuracy bonus vs assigned task.',
    reqs: (sk) => [
      { met: sk.slayer?.level >= 55, text: `55 Slayer (${sk.slayer?.level||1}/55)`, progress: Math.min(sk.slayer?.level||1,55), max: 55 },
      { met: true, text: '400 Slayer points for Slayer Helm', progress: 0, max: 400 },
      { met: true, text: '1.25m Nightmare Zone points to imbue', progress: 0, max: 0 },
    ],
    priority: 10,
  },
  {
    id:'fang', icon:'🗡️', name:'Get Osmumten\'s Fang', category:'weapon',
    desc:'65m and outperforms weapons costing 300m+. Best single purchase in the game.',
    reqs: (sk) => [
      { met: sk.attack?.level >= 82, text: `82 Attack (${sk.attack?.level||1}/82)`, progress: Math.min(sk.attack?.level||1,82), max: 82 },
      { met: false, text: '65m GP or ToA completion for drop', progress: 0, max: 1 },
    ],
    priority: 9,
  },
  {
    id:'barrows_gloves', icon:'🧤', name:'Get Barrows Gloves', category:'quest',
    desc:'Best-in-slot gloves until Ferocious. Requires completing all Recipe for Disaster sub-quests.',
    reqs: (sk) => [
      { met: sk.defence?.level >= 40, text: `40 Defence (${sk.defence?.level||1}/40)`, progress: Math.min(sk.defence?.level||1,40), max: 40 },
      { met: true, text: 'Complete Recipe for Disaster (10 sub-quests)', progress: 0, max: 10 },
    ],
    priority: 8,
  },
  {
    id:'fire_cape', icon:'🔥', name:'Get Fire Cape', category:'unlock',
    desc:'Best cape until Infernal Cape. Required for Slayer Helm (i) and better setups.',
    reqs: (sk) => [
      { met: sk.ranged?.level >= 70, text: `70+ Ranged (${sk.ranged?.level||1}/70)`, progress: Math.min(sk.ranged?.level||1,70), max: 70 },
      { met: sk.prayer?.level >= 43, text: `43+ Prayer (${sk.prayer?.level||1}/43)`, progress: Math.min(sk.prayer?.level||1,43), max: 43 },
    ],
    priority: 7,
  },
  {
    id:'vorkath', icon:'🐉', name:'Start Doing Vorkath', category:'boss',
    desc:'3–5m GP/hr once learned. One of the best money-makers with DHCB.',
    reqs: (sk) => [
      { met: sk.ranged?.level >= 90, text: `90 Ranged (${sk.ranged?.level||1}/90)`, progress: Math.min(sk.ranged?.level||1,90), max: 90 },
      { met: sk.prayer?.level >= 70, text: `70+ Prayer (${sk.prayer?.level||1}/70)`, progress: Math.min(sk.prayer?.level||1,70), max: 70 },
      { met: true, text: 'Dragon Slayer II quest', progress: 0, max: 1 },
    ],
    priority: 8,
  },
  {
    id:'hydra', icon:'🐍', name:'Unlock Alchemical Hydra', category:'boss',
    desc:'Best Slayer task. 3–8m GP/hr. Requires Slayer 95 and Konar assignment.',
    reqs: (sk) => [
      { met: sk.slayer?.level >= 95, text: `95 Slayer (${sk.slayer?.level||1}/95)`, progress: Math.min(sk.slayer?.level||1,95), max: 95 },
    ],
    priority: 9,
  },
  {
    id:'cox', icon:'🏔️', name:'Enter Chambers of Xeric', category:'raid',
    desc:'Drops Twisted Bow, Ancestral, Kodai Wand. Best long-term money-making activity.',
    reqs: (sk) => [
      { met: sk.ranged?.level >= 85, text: `85 Ranged (${sk.ranged?.level||1}/85)`, progress: Math.min(sk.ranged?.level||1,85), max: 85 },
      { met: sk.magic?.level >= 85, text: `85 Magic (${sk.magic?.level||1}/85)`, progress: Math.min(sk.magic?.level||1,85), max: 85 },
      { met: sk.hitpoints?.level >= 85, text: `85 Hitpoints (${sk.hitpoints?.level||1}/85)`, progress: Math.min(sk.hitpoints?.level||1,85), max: 85 },
    ],
    priority: 7,
  },
  {
    id:'combat90', icon:'⚔️', name:'Reach 90+ Melee Stats', category:'combat',
    desc:'90+ Attack/Strength/Defence opens the majority of high-level PvM content.',
    reqs: (sk) => [
      { met: sk.attack?.level >= 90, text: `90 Attack (${sk.attack?.level||1}/90)`, progress: Math.min(sk.attack?.level||1,90), max: 90 },
      { met: sk.strength?.level >= 90, text: `90 Strength (${sk.strength?.level||1}/90)`, progress: Math.min(sk.strength?.level||1,90), max: 90 },
      { met: sk.defence?.level >= 80, text: `80 Defence (${sk.defence?.level||1}/80)`, progress: Math.min(sk.defence?.level||1,80), max: 80 },
    ],
    priority: 8,
  },
];

function getActiveGoals(skills) {
  return GOALS_DB
    .map(g => ({ ...g, reqs: g.reqs(skills) }))
    .filter(g => !g.reqs.every(r => r.met))
    .sort((a,b) => b.priority - a.priority)
    .slice(0, 4);
}

// ── BUDGET HELPERS ────────────────────────────────────────────────────────────
const BUDGET_PRESETS = [
  { label: '10m',   value: 10 },
  { label: '25m',   value: 25 },
  { label: '50m',   value: 50 },
  { label: '100m',  value: 100 },
  { label: '150m',  value: 150 },
  { label: '250m',  value: 250 },
  { label: '500m',  value: 500 },
  { label: 'Max',   value: null },
];

function bestSetupForBudget(boss) {
  if (!state.budget) return 'bis';
  // Parse each setup's cost and pick the best one that fits
  const setups = boss.setups || {};
  const order = ['bis', 'standard', 'entry'];
  for (const key of order) {
    if (!setups[key]) continue;
    const cost = parseGP(setups[key].cost || setups[key].costRange || '0');
    if (cost <= state.budget) return key;
  }
  return Object.keys(setups)[0] || 'entry';
}

// ── OWNERSHIP SYSTEM ──────────────────────────────────────────────────────────
// Maps unlock ID → the actual item name (null = prayer/ability unlock with no item)
const UNLOCK_TO_ITEM = {
  infernal:         'Infernal Cape',
  fire_cape:        'Fire Cape',
  assembler:        "Ava's Assembler",
  accumulator:      "Ava's Accumulator",
  faceguard:        'Neitiznot Faceguard',
  slayer_helm_i:    'Slayer Helm (i)',
  ferocious_gloves: 'Ferocious Gloves',
  barrows_gloves:   'Barrows Gloves',
  avernic:          'Avernic Defender',
  dragon_def:       'Dragon Defender',
  rigour:           null,
  augury:           null,
  piety:            null,
  elite_void:       'Elite Void Top',
  cox:              null,
  tob:              null,
  ds2:              null,
  dt2:              null,
  // Transport preferences (no item equivalent)
  use_fairy_ring:   null,
  use_spirit_tree:  null,
  use_jewelry:      null,
  use_minigame_tp:  null,
  use_arceuus:      null,
};

// Maps boss quest requirement names to unlock IDs in state.unlocks
const QUEST_NAME_TO_ID = {
  'Dragon Slayer II': 'ds2',
  'Desert Treasure II': 'dt2',
  'Regicide': null, // no toggle for this yet
};

/** Returns a Set of item names the player owns (from their unlock IDs) */
function getOwnedItemNames() {
  const names = new Set();
  for (const id of state.unlocks) {
    const itemName = UNLOCK_TO_ITEM[id];
    if (itemName) names.add(itemName);
  }
  return names;
}

const CAPE_OPTIONS = [
  { id:'infernal',   icon:'🔥', name:'Infernal Cape',    sub:'BiS melee/ranged cape' },
  { id:'fire_cape',  icon:'🌋', name:'Fire Cape',         sub:'From TzTok-Jad' },
  { id:'assembler',  icon:'🏹', name:"Ava's Assembler",   sub:'From DS2/Mage Arena II' },
  { id:'accumulator',icon:'🧲', name:"Ava's Accumulator", sub:'From Animal Magnetism' },
];
const PRAYER_UNLOCKS = [
  { id:'piety',   icon:'⚔️', name:'Piety',   sub:'+25% melee str (70 Prayer + King\'s Ransom)' },
  { id:'rigour',  icon:'🏹', name:'Rigour',  sub:'+23% ranged str (74 Prayer + Torn Scroll)' },
  { id:'augury',  icon:'🔮', name:'Augury',  sub:'+25% magic str (77 Prayer + Dexterous Scroll)' },
];
const GEAR_UNLOCKS = [
  { id:'faceguard',        icon:'🪖', name:'Neitiznot Faceguard', sub:'From Jatizso/Neitiznot' },
  { id:'ferocious_gloves', icon:'🧤', name:'Ferocious Gloves',    sub:'Hydra Leather + RFD gloves' },
  { id:'barrows_gloves',   icon:'🥊', name:'Barrows Gloves',      sub:'Recipe for Disaster completion' },
  { id:'avernic',          icon:'🛡️', name:'Avernic Defender',    sub:'ToB Hilt + Dragon Defender' },
  { id:'dragon_def',       icon:'🐲', name:'Dragon Defender',     sub:'From Warriors\' Guild' },
  { id:'slayer_helm_i',    icon:'💀', name:'Slayer Helm (i)',     sub:'Imbued with 1.25M Nightmare Zone' },
];
const QUEST_UNLOCKS = [
  { id:'ds2',        icon:'🐉', name:'Dragon Slayer II',   sub:'Required for Vorkath access' },
  { id:'dt2',        icon:'🔮', name:'Desert Treasure II', sub:'Required for DT2 boss access (Vardorvis, Duke, Leviathan, Whisperer)' },
  { id:'elite_void', icon:'🧥', name:'Elite Void',         sub:'Pest Control + Void Knight set' },
  { id:'cox',        icon:'🏔️', name:'CoX Access',         sub:'Chambers of Xeric unlocked' },
  { id:'tob',        icon:'🩸', name:'ToB Access',         sub:'Theatre of Blood unlocked' },
];
const POH_UNLOCKS = [
  { id:'poh_xeric',   icon:'🏔️', name:"Mounted Xeric's Talisman", sub:'Teleports to Xeric\'s Glade, Lookout, Inferno' },
  { id:'poh_jewelry', icon:'💎', name:'Jewellery Box',             sub:'Teleports to key locations (Edgeville, Camelot, etc.)' },
  { id:'poh_nexus',   icon:'🌀', name:'Portal Nexus',              sub:'Multiple teleport destinations in one room' },
  { id:'poh_spirit',  icon:'🌳', name:'Spirit Tree',               sub:'Access to spirit tree network from POH' },
  { id:'poh_fairy',   icon:'🧚', name:'Fairy Ring',                sub:'Access to fairy ring network from POH' },
  { id:'poh_gallery', icon:'🏆', name:'Achievement Gallery',       sub:'Mounted slayer helmet and cape rack' },
];
const TRANSPORT_UNLOCKS = [
  { id:'use_fairy_ring',  icon:'🍄', name:'Fairy Rings',        sub:'Access to the fairy ring teleport network' },
  { id:'use_spirit_tree', icon:'🌳', name:'Spirit Trees',        sub:'Use spirit tree network for travel' },
  { id:'use_jewelry',     icon:'💎', name:'Jewelry Teleports',   sub:'Glory, Ring of Dueling, Skills Necklace, etc.' },
  { id:'use_minigame_tp', icon:'⚡', name:'Minigame Teleports',  sub:'Pest Control, Soul Wars, Blast Furnace, etc.' },
  { id:'use_arceuus',     icon:'📖', name:'Arceuus Spellbook',   sub:'Barrows Teleport, Dark Altar, Resurrect Crops' },
];

function getBestCape(style = 'melee') {
  if (style === 'ranged') {
    if (state.unlocks.has('assembler')) return "Ava's Assembler";
    if (state.unlocks.has('accumulator')) return "Ava's Accumulator";
    return "Ava's Accumulator";
  }
  if (state.unlocks.has('infernal')) return 'Infernal Cape';
  if (state.unlocks.has('fire_cape')) return 'Fire Cape';
  if (state.unlocks.has('assembler')) return "Ava's Assembler";
  return "Ava's Accumulator";
}

// ── HOME VIEW ─────────────────────────────────────────────────────────────────
function renderHome() {
  const prof = state.profile;
  return `
    <div class="home-hero">
      <div class="hero-greeting">PvMAdvisor</div>
      <div class="hero-title">Your experienced PvM mentor</div>
      <div class="hero-desc">
        Full gear setups, visual inventories, boss mechanics, and deep explanations — not just what to bring, but why.
        ${prof ? `Welcome back, <strong>${esc(prof.username)}</strong>.` : 'Load your OSRS profile for personalised recommendations.'}
      </div>
      <div class="hero-actions">
        ${!prof
          ? `<button class="btn btn-primary" onclick="navigate('profile')">📋 Load Profile</button>`
          : `<button class="btn btn-primary" onclick="navigate('bosses')">💀 Boss Prep</button>`}
        <button class="btn" onclick="navigate('raids')">⚔️ Raids</button>
        <button class="btn" onclick="navigate('gear')">🛡️ Gear Browser</button>
      </div>
    </div>

    <div class="dev-status-bar">
      <div class="dsb-item">
        <span class="dsb-dot dsb-dot-amber"></span>
        <span><strong>Prices</strong> — Mostly live from GE. Some items may show estimates while pricing expands.</span>
      </div>
      <div class="dsb-sep"></div>
      <div class="dsb-item">
        <span class="dsb-dot dsb-dot-amber"></span>
        <span><strong>World Map</strong> — Beta. Boss locations accurate; routes still being refined.</span>
      </div>
      <div class="dsb-sep"></div>
      <div class="dsb-item">
        <span class="dsb-dot dsb-dot-green"></span>
        <span><strong>Active Development</strong> — Route planning, gear progression, and boss recommendations improving continuously.</span>
      </div>
    </div>

    <div class="quick-grid">
      ${[
        {icon:'👤',title:'Account Profile',desc:'Lookup stats + get goals, budget setup, and personalised recommendations.',view:'profile'},
        {icon:'💀',title:'Boss Prep',desc:`${ALL_BOSS_LIST.length} bosses with full gear setups, visual inventories, and mechanic guides.`,view:'bosses'},
        {icon:'⚔️',title:'Raids',desc:'Chambers of Xeric, Theatre of Blood, Tombs of Amascut — all three raids covered.',view:'raids'},
        {icon:'🗡️',title:'Slayer Advisor',desc:`${SLAYER_LIST.length} tasks with recommended gear, inventory, GP/XP rates.`,view:'slayer'},
        {icon:'🛡️',title:'Gear Browser',desc:`${Object.keys(ITEMS).length}+ items with full knowledge cards, strengths, weaknesses.`,view:'gear'},
        {icon:'📈',title:'Upgrade Path',desc:'Step-by-step roadmap from budget to BiS with priorities and costs.',view:'roadmap'},
        {icon:'📋',title:`v${VERSION.number} Changelog`,desc:`${VERSION.codename} — ${CHANGELOG[0].changes.length} changes in latest update.`,view:'changelog'},
      ].map(c => `<a class="quick-card" onclick="navigate('${c.view}')">
        <div class="qc-icon">${c.icon}</div>
        <div class="qc-title">${c.title}</div>
        <div class="qc-desc">${c.desc}</div>
      </a>`).join('')}
    </div>

    <div class="two-col">
      <div class="card">
        <div class="card-header"><div class="card-title">💡 Mentor Tips</div></div>
        ${[
          ['⚗️','<strong>Always bring a Divine Super Combat</strong> to melee bosses. Sustained boost saves prayer pots and dramatically increases DPS.'],
          ['🦑','<strong>Karambwans are combo food.</strong> Eat shark → immediately eat Karambwan. Both heal in one tick. Essential panic healing.'],
          ['🗡️','<strong>Osmumten\'s Fang at 65m</strong> outperforms weapons costing 5–10× more in most PvM. It\'s the single best value buy in the game.'],
          ['🙏','<strong>Piety and Rigour</strong> are massive boosts. If you don\'t have them, training Prayer to 70–74 is higher priority than most gear upgrades.'],
        ].map(([icon,text]) => `<div class="tip-item"><span class="tip-icon">${icon}</span><div class="tip-text">${text}</div></div>`).join('')}
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">🔥 Best Money Bosses</div></div>
        ${ALL_BOSS_LIST.slice(0,6).map(b => `
          <div class="tip-item" style="cursor:pointer" onclick="state.selectedBoss='${b.id}';navigate('bosses')">
            <span class="tip-icon">${b.emoji}</span>
            <div class="tip-text">
              <strong>${esc(b.name)}</strong> — ${b.gpPerHour} GP/hr
              <br><span style="font-size:11px;color:var(--text-muted)">${b.killsPerHour} kills/hr · ${b.difficultyLabel}</span>
            </div>
          </div>`).join('')}
      </div>
    </div>

    <div class="home-footer">
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
        <span style="color:var(--text-muted);font-size:12px">PvMAdvisor <strong style="color:var(--gold)">v${VERSION.number}</strong> — ${VERSION.codename}</span>
        <button class="btn" style="padding:4px 10px;font-size:11px" onclick="navigate('changelog')">📋 Changelog</button>
      </div>
    </div>`;
}

// ── PROFILE VIEW ──────────────────────────────────────────────────────────────
function renderProfile() {
  const prof = state.profile;
  return `
    <div class="section-header">
      <div class="section-title">My Profile</div>
      <div class="section-desc">Look up your OSRS stats for personalised gear recommendations, progression goals, and budget-aware setups.</div>
    </div>

    <div class="profile-search-box">
      <div class="card-title">🔍 OSRS Username Lookup</div>
      <div class="profile-search-row">
        <input class="input-full" id="username-input" type="text" placeholder="Enter OSRS username…" value="${esc(prof?.username||'')}" onkeydown="if(event.key==='Enter')lookupProfile()">
        <button class="btn btn-primary" onclick="lookupProfile()"><span id="lookup-btn-text">Look Up</span></button>
      </div>
      <div id="lookup-error" class="mt-8" style="color:var(--red);font-size:12px;display:none"></div>
    </div>

    ${prof ? renderProfileData(prof) : renderProfileEmpty()}

    <div class="card mt-16">
      <div class="card-title mb-12">💰 My Budget</div>
      <div class="budget-bar" style="padding:0;background:none;border:none;margin:0">
        <span class="budget-label">GP Budget:</span>
        <input class="budget-input" id="budget-input" type="number" min="0" max="10000" placeholder="e.g. 150" value="${state.budget||''}" oninput="setBudget(this.value)">
        <span style="font-size:12px;color:var(--text-muted)">million GP</span>
        <div class="budget-presets">
          ${BUDGET_PRESETS.map(p => `<button class="budget-preset${state.budget===p.value?' active':''}" onclick="setBudget(${p.value})">${p.label}</button>`).join('')}
        </div>
      </div>
      ${state.budget ? `<div class="mt-8 note-box" style="font-size:12px">Budget set to <strong style="color:var(--gold)">${state.budget}m GP</strong>. Boss and gear recommendations will prioritise setups within this budget.</div>` : ''}
    </div>

    <div class="card mt-16">
      <div class="card-title mb-12">🔓 Account Unlocks & Owned Items</div>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:12px">Mark what you own or have unlocked — owned items are treated as <strong style="color:var(--gold)">0 GP cost</strong> in Budget Gear and are prioritised in recommendations.</div>
      <div style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:8px">Capes</div>
      <div class="unlocks-grid mb-12">
        ${CAPE_OPTIONS.map(u => renderUnlockItem(u)).join('')}
      </div>
      <div style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:8px">Gear — Owned Items</div>
      <div class="unlocks-grid mb-12">
        ${GEAR_UNLOCKS.map(u => renderUnlockItem(u)).join('')}
      </div>
      <div style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:8px">Prayers Unlocked</div>
      <div class="unlocks-grid mb-12">
        ${PRAYER_UNLOCKS.map(u => renderUnlockItem(u)).join('')}
      </div>
      <div style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:8px">Content & Quests</div>
      <div class="unlocks-grid mb-12">
        ${QUEST_UNLOCKS.map(u => renderUnlockItem(u)).join('')}
      </div>
      <div style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:8px">Player-Owned House</div>
      <div class="unlocks-grid mb-12">
        ${POH_UNLOCKS.map(u => renderUnlockItem(u)).join('')}
      </div>
      <div style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px;margin-top:4px">Map Transport Preferences</div>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">Which transport methods you have access to — used for route recommendations on the World Map.</div>
      <div class="unlocks-grid">
        ${TRANSPORT_UNLOCKS.map(u => renderUnlockItem(u)).join('')}
      </div>
    </div>`;
}

function renderUnlockItem(u) {
  const checked = state.unlocks.has(u.id);
  return `<div class="unlock-item${checked?' checked':''}" onclick="toggleUnlock('${u.id}')">
    <div class="unlock-check">${checked?'✓':''}</div>
    <span class="unlock-icon">${u.icon}</span>
    <div><div class="unlock-name">${u.name}</div><div class="unlock-sub">${u.sub}</div></div>
  </div>`;
}

function renderProfileEmpty() {
  return `<div class="empty-state"><div class="empty-icon">👤</div><div class="empty-title">No profile loaded</div><div class="empty-desc">Enter your OSRS username above to load hiscores and get personalised recommendations.</div></div>`;
}

function renderProfileData(prof) {
  const skills = prof.skills;
  const cb = combatLevel(skills);
  const goals = getActiveGoals(skills);

  return `
    <div class="profile-header-card">
      <div class="profile-avatar-big">${esc(prof.username.charAt(0).toUpperCase())}</div>
      <div style="flex:1">
        <div class="profile-name-big">${esc(prof.username)}</div>
        <div class="profile-combat">Combat Level: <span>${cb}</span></div>
      </div>
      <div style="text-align:center">
        <div class="stat-val gold">${skills.overall?.level||'—'}</div>
        <div class="stat-label">Total Level</div>
      </div>
    </div>

    <div class="card mb-16">
      <div class="card-title mb-12">📊 All Skills</div>
      <div class="skill-grid-full">
        ${SKILL_ORDER.map(sk => {
          const lvl = skills[sk.key]?.level || 1;
          const iconUrl = SKILL_ICONS[sk.key] || '';
          return `<div class="skill-item-full">
            <div class="skill-icon-wrap">
              <img src="${iconUrl}" alt="${sk.name}" class="skill-icon-img"
                onerror="this.style.display='none';this.nextElementSibling.style.display='block'">
              <span class="skill-icon-emoji-fb" style="display:none">${sk.emoji}</span>
            </div>
            <div class="skill-name-sm">${sk.name}</div>
            <div class="skill-level-sm ${levelClass(lvl)}">${lvl}</div>
          </div>`;
        }).join('')}
      </div>
    </div>

    <div class="card mb-16">
      <div class="card-title mb-12">🎯 Progression Goals</div>
      ${goals.length === 0
        ? `<div style="color:var(--text-muted);font-size:13px;padding:12px 0">🏆 Impressive stats! You've unlocked most key milestones. Check Boss Prep or Raids for content that suits you.</div>`
        : `<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">${goals.map(g => renderGoalCard(g)).join('')}</div>`}
    </div>`;
}

function renderGoalCard(g) {
  const reqs = g.reqs;
  const allMet = reqs.every(r=>r.met);
  const mainReq = reqs.find(r=>!r.met) || reqs[0];
  const pct = mainReq ? Math.round((mainReq.progress/mainReq.max)*100) : 100;

  return `<div class="goal-card">
    <div class="goal-header">
      <span class="goal-icon">${g.icon}</span>
      <div>
        <div class="goal-title">${esc(g.name)}</div>
        <div class="goal-desc">${esc(g.desc)}</div>
      </div>
    </div>
    <div class="goal-reqs">
      ${reqs.map(r => `<div class="goal-req">
        <span class="req-check ${r.met?'met':'unmet'}">${r.met?'✓':'✗'}</span>
        <span class="req-text ${r.met?'met':''}">${esc(r.text)}</span>
      </div>`).join('')}
    </div>
    ${!allMet && mainReq?.max > 1 ? `
      <div class="goal-progress"><div class="goal-progress-fill" style="width:${Math.min(pct,100)}%"></div></div>
      <div class="goal-progress-label"><span>${mainReq.progress}/${mainReq.max}</span><span>${pct}%</span></div>
    ` : ''}
  </div>`;
}

async function lookupProfile() {
  const input = $('#username-input');
  const btn = $('#lookup-btn-text');
  const errEl = $('#lookup-error');
  const username = input.value.trim();
  if (!username) return;
  btn.textContent = 'Loading…';
  errEl.style.display = 'none';

  const showErr = (msg) => { errEl.textContent = msg; errEl.style.display = 'block'; btn.textContent = 'Look Up'; };

  let res;
  try {
    const url = `https://secure.runescape.com/m=hiscore_oldschool/index_lite.ws?player=${encodeURIComponent(username)}`;
    res = await fetch(url);
  } catch (netErr) {
    console.error('[hiscores] network error:', netErr);
    showErr('Network error — check your internet connection.');
    return;
  }

  if (res.status === 404) { showErr('Player not found — check the username and try again.'); return; }
  if (res.status === 429) { showErr('Rate limited by OSRS Hiscores — try again in a moment.'); return; }
  if (!res.ok) { showErr(`OSRS Hiscores unavailable (HTTP ${res.status}) — try again later.`); return; }

  let csv;
  try {
    csv = await res.text();
  } catch (parseErr) {
    showErr('Failed to read hiscores response — try again.');
    return;
  }

  if (!csv.trim()) { showErr('Player not found — check the username and try again.'); return; }

  const skills = parseHiscores(csv);
  if (!skills.overall || isNaN(skills.overall.level)) {
    console.error('[hiscores] parse failed, raw CSV:', csv.substring(0, 200));
    showErr('Could not read hiscores data — the format may have changed.');
    return;
  }

  state.profile = { username, skills };
  saveSettings();
  updateSidebarProfile();
  btn.textContent = 'Look Up';
  navigate('profile');
}

function updateSidebarProfile() {
  if (!state.profile) return;
  const cb = combatLevel(state.profile.skills);
  $('#sp-name').textContent = state.profile.username;
  $('#sp-level').textContent = `Combat ${cb}`;
  $('#sidebar-profile').querySelector('.sp-avatar').textContent = state.profile.username.charAt(0).toUpperCase();
}

function setBudget(val) {
  state.budget = val === '' || val === null ? null : Number(val);
  saveSettings();
  render();
}

function toggleUnlock(id) {
  if (state.unlocks.has(id)) state.unlocks.delete(id);
  else state.unlocks.add(id);
  saveSettings();
  render();
}

// ── BOSS UNLOCK CHECKER ───────────────────────────────────────────────────────
function checkBossUnlock(boss, profile) {
  if (!profile) return null;
  const sk = profile.skills;
  const hard = [];   // hard locks — must have this to access the boss
  const soft = [];   // soft — below recommended, you can try but it'll be rough

  if (boss.requirements?.slayer) {
    const has = sk.slayer?.level || 1;
    const need = boss.requirements.slayer;
    if (has < need) hard.push({ skill: 'Slayer', need, has, pct: Math.round((has/need)*100) });
  }

  // Quest hard locks (only for quests with a known unlock ID toggle)
  for (const qname of (boss.requirements?.quests||[])) {
    for (const [tracked, qid] of Object.entries(QUEST_NAME_TO_ID)) {
      if (qid && qname.includes(tracked) && !state.unlocks.has(qid)) {
        hard.push({ quest: tracked, qid });
        break;
      }
    }
  }

  const stats = boss.recommendedStats || {};
  for (const [key, need] of Object.entries(stats)) {
    if (!need) continue;
    const has = sk[key]?.level || 1;
    if (has < need) soft.push({ skill: key.charAt(0).toUpperCase()+key.slice(1), need, has, pct: Math.round((has/need)*100) });
  }

  return {
    locked: hard.length > 0,
    ready: hard.length === 0 && soft.length === 0,
    caution: hard.length === 0 && soft.length > 0,
    hard, soft,
    quests: (boss.requirements?.quests||[]).filter(Boolean),
  };
}

function unlockBanner(unlock) {
  if (!unlock) return '';
  if (unlock.locked) {
    return `<div class="unlock-banner locked">
      <span class="ub-icon">🔒</span>
      <div class="ub-body">
        <div class="ub-title">Requirements Not Met</div>
        ${unlock.hard.map(r => r.quest ? `
          <div class="ub-req">
            <span class="ub-check unmet">✗</span>
            <strong>${esc(r.quest)}</strong> — quest not completed
            <div style="font-size:11px;color:var(--text-muted);margin-top:2px">Mark as completed in My Profile → Quest Unlocks</div>
          </div>` : `
          <div class="ub-req">
            <span class="ub-check unmet">✗</span>
            <strong>${r.skill} ${r.need} required</strong> — you have ${r.has} (${r.need-r.has} levels to go)
            <div class="ub-prog"><div class="ub-prog-fill" style="width:${r.pct}%"></div></div>
          </div>`).join('')}
      </div>
    </div>`;
  }
  if (unlock.caution) {
    return `<div class="unlock-banner caution">
      <span class="ub-icon">⚠️</span>
      <div class="ub-body">
        <div class="ub-title">Below Recommended Stats</div>
        ${unlock.soft.slice(0,3).map(r => `<div class="ub-req">
          <span class="ub-check soft">!</span>
          <strong>${r.skill}:</strong> you have ${r.has}, recommended ${r.need}
          <div class="ub-prog"><div class="ub-prog-fill" style="width:${r.pct}%"></div></div>
        </div>`).join('')}
      </div>
    </div>`;
  }
  return `<div class="unlock-banner ready"><span class="ub-icon">✅</span><div class="ub-body"><div class="ub-title">Ready — stats meet recommendations</div></div></div>`;
}

// ── BOSS PREP VIEW ────────────────────────────────────────────────────────────
const BOSS_CATEGORIES = [
  { id: 'all', label: 'All Bosses' },
  { id: 'slayer', label: '🗡️ Slayer' },
  { id: 'gwd', label: '⚔️ GWD' },
  { id: 'boss', label: '💀 Boss' },
  { id: 'wilderness', label: '☠️ Wilderness' },
  { id: 'dragon', label: '🐲 Dragon' },
  { id: 'dt2', label: '🔮 DT2' },
];

function renderBossPrep() {
  const filter = state.bossFilter;
  const bosses = filter === 'all' ? ALL_BOSS_LIST : ALL_BOSS_LIST.filter(b => b.category === filter);
  const selectedBoss = state.selectedBoss ? ALL_BOSSES[state.selectedBoss] : null;

  return `
    <div class="section-header">
      <div class="section-title">Boss Preparation</div>
      <div class="section-desc">Select a boss for full gear setups, visual inventory presets, mechanic breakdowns, and common mistakes.</div>
    </div>

    <div class="gear-filter-bar mb-16">
      ${BOSS_CATEGORIES.map(c => `<button class="filter-btn${filter===c.id?' active':''}" onclick="setBossFilter('${c.id}')">${c.label}</button>`).join('')}
    </div>

    <div class="boss-grid">
      ${bosses.map(b => {
        const unlock = checkBossUnlock(b, state.profile);
        const iconUrl = BOSS_ICONS[b.id] || '';
        const isLocked = unlock?.locked;
        const isCaution = unlock?.caution;
        const styleLabel = { melee:'Melee', ranged:'Ranged', magic:'Magic' };
        const bTip = `${b.name}\nCombat ${b.combatLevel||'?'} · ${b.difficultyLabel||''}\nBest style: ${styleLabel[b.recommendedStyle]||b.recommendedStyle||'—'}${b.requirements?.slayer?'\nSlayer: '+b.requirements.slayer+' required':''}${isLocked?'\n🔒 Locked — see requirements':''}`;
        return `<div class="boss-card${selectedBoss?.id===b.id?' selected':''}${isLocked?' bc-locked':''}" onclick="selectBoss('${b.id}')" data-tip="${esc(bTip)}">
          <div class="bc-portrait">
            <img src="${iconUrl}" alt="${esc(b.name)}" class="bc-img"
              onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
            <span class="bc-emoji-fallback" style="display:none">${b.emoji}</span>
            ${isLocked ? `<div class="bc-lock-overlay"><span>🔒</span><span class="bc-lock-label">Locked</span></div>` : ''}
            ${isCaution && !isLocked ? `<div class="bc-caution-badge">⚠️</div>` : ''}
          </div>
          <div class="bc-body">
            <div class="bc-name">${esc(b.name)}</div>
            ${b.requirements?.slayer ? `<div class="bc-req-line">🗡️ Slayer ${b.requirements.slayer}</div>` : ''}
            <div class="bc-tags">
              <span class="badge badge-blue">${b.difficultyLabel}</span>
              ${difficultyPips(b.difficulty)}
              <span class="badge badge-green">${b.gpPerHour}</span>
            </div>
          </div>
        </div>`;
      }).join('')}
    </div>

    ${selectedBoss ? renderBossDetail(selectedBoss) : `<div class="empty-state"><div class="empty-icon">💀</div><div class="empty-title">Select a boss above</div><div class="empty-desc">Click any boss card to see preparation guide, gear setups, and inventory presets.</div></div>`}`;
}

function renderBossDetail(boss) {
  // Which preset key to display: respect manual tab selection, never let budget override it
  const manualKey = state.selectedSetup !== '_budget' && boss.setups[state.selectedSetup]
    ? state.selectedSetup : null;
  const autoSetup = bestSetupForBudget(boss);
  const displayKey = manualKey || autoSetup;
  const setup = boss.setups[displayKey] || boss.setups.standard || boss.setups.entry;
  const unlock = checkBossUnlock(boss, state.profile);
  const iconUrl = BOSS_ICONS[boss.id] || '';

  return `
    ${state.profile ? unlockBanner(unlock) : ''}

    <div class="card mb-16" id="boss-detail-top">
      <div class="card-header">
        <div class="boss-detail-title-row">
          <div class="boss-detail-portrait">
            <img src="${iconUrl}" alt="${esc(boss.name)}" class="boss-detail-img"
              onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
            <span class="boss-detail-emoji-fb" style="display:none">${boss.emoji}</span>
          </div>
          <div>
            <div class="card-title">${esc(boss.name)}</div>
            <div class="card-sub">Combat ${boss.combatLevel} · ${boss.gpPerHour} GP/hr · ${boss.killsPerHour} kills/hr</div>
            <div class="boss-req-badges" style="margin-top:6px">
              ${boss.requirements?.slayer ? `<span class="badge badge-purple">Slayer ${boss.requirements.slayer}</span>` : ''}
              ${(boss.requirements?.quests||[]).filter(Boolean).map(q=>`<span class="badge badge-blue">${esc(q)}</span>`).join('')}
            </div>
          </div>
        </div>
        <span class="badge badge-blue">${boss.difficultyLabel}</span>
      </div>
      <div class="two-col">
        <div>
          <p style="font-size:13px;color:var(--text-secondary);line-height:1.6;margin-bottom:12px">${esc(boss.why)}</p>
          ${boss.requirements.notes ? `<div style="font-size:12px;color:var(--text-muted)">${esc(boss.requirements.notes)}</div>` : ''}
          <div class="boss-rec-stats">
            ${Object.entries(boss.recommendedStats||{}).slice(0,4).map(([sk,lvl])=>{
              const has = state.profile?.skills?.[sk]?.level;
              const met = !has || has >= lvl;
              return `<div class="brs-item ${met?'met':'unmet'}">
                <img src="${SKILL_ICONS[sk]||''}" class="brs-icon" onerror="this.style.display='none'">
                <span>${sk.charAt(0).toUpperCase()+sk.slice(1)}</span>
                <strong>${lvl}</strong>
                ${has ? `<span class="brs-has">(${has})</span>` : ''}
              </div>`;
            }).join('')}
          </div>
        </div>
        <div>
          ${renderWeaknesses(boss.weaknesses)}
          <div style="margin-top:10px;font-size:12.5px;color:var(--text-secondary)"><strong style="color:var(--text-primary)">Recommended:</strong> ${boss.recommendedStyle} ${boss.whyRanged ? `— ${esc(boss.whyRanged)}` : (boss.whyStyle ? `— ${esc(boss.whyStyle)}` : '')}</div>
        </div>
      </div>
    </div>

    ${state.budget ? `<div class="note-box mb-12">💰 Budget <strong style="color:var(--gold)">${state.budget}m GP</strong> — showing best setup within budget. Switch tabs to compare all tiers.</div>` : ''}

    <div class="setup-tabs mb-16">
      ${state.budget ? `<button class="setup-tab${state.selectedSetup==='_budget'?' active':''}" onclick="selectSetup('_budget')">💰 Budget Gear</button>` : ''}
      ${Object.entries(boss.setups).map(([key,s]) => {
        const TAB_LABELS = { entry: 'Entry Gear', standard: 'Standard Gear', bis: 'Best Gear' };
        const label = TAB_LABELS[key] || s.label;
        const active = state.selectedSetup === key || (state.selectedSetup !== '_budget' && !boss.setups[state.selectedSetup] && key === displayKey);
        return `<button class="setup-tab${active?' active':''}" onclick="selectSetup('${key}')">${esc(label)}</button>`;
      }).join('')}
    </div>

    ${state.selectedSetup === '_budget' && state.budget ? renderBudgetSetupTab(boss) : `
    <div class="boss-detail mb-16">
      <div>
        <div class="card mb-12">
          <div class="card-header">
            <div class="card-title">🛡️ Gear Setup</div>
            <span class="badge badge-gold">${setup?.cost||''}</span>
          </div>
          ${renderGearSlots(setup?.gear)}
          ${setup?.prayers?.length ? `<div class="mt-12"><div style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px">Prayers</div>${setup.prayers.map(p=>`<div class="tip-item" style="padding:4px 0">${prayerImg(p)}<div class="tip-text">${esc(p)}</div></div>`).join('')}</div>` : ''}
        </div>
        ${setup?.note ? `<div class="note-box mb-12">${esc(setup.note)}</div>` : ''}
        <div class="card">
          <div class="card-title mb-4">💰 Cost Per Trip</div>
          <div style="font-size:18px;font-weight:700;color:var(--gold)">${setup?.estCostPerTrip||'—'}</div>
        </div>
      </div>
      <div class="card">
        <div class="inventory-title">🎒 Inventory (28 slots)</div>
        ${renderInventory(setup?.inventory||[])}
        <div class="mt-12">
          ${(setup?.inventory||[]).map(it => `<div class="tip-item" style="padding:4px 0;align-items:flex-start">
            <span class="tip-icon">${itemEmoji(it.item)}</span>
            <div class="tip-text">
              <strong>${esc(it.item)}${it.qty>1?` ×${it.qty}`:''}</strong>${it.important?` <span class="badge badge-gold" style="font-size:9px">Key</span>`:''}
              ${it.purpose?` — ${esc(it.purpose)}`:''}
              ${it.runeContents ? `<div class="rune-contents-list">${it.runeContents.map(r=>`<div class="rune-contents-item">• ${esc(r)}</div>`).join('')}</div>` : ''}
            </div>
          </div>`).join('')}
        </div>
      </div>
    </div>`}

    <div class="two-col mb-16">
      <div class="card">
        <div class="card-title mb-12">⚠️ Mechanics</div>
        <div class="mechanics-list">
          ${(boss.mechanics||[]).map(m => `<div class="mechanic-item">
            <div class="mech-danger ${m.danger}"></div>
            <div>
              <div class="mech-name">${esc(m.name)}</div>
              <div class="mech-desc">${esc(m.description)}</div>
              ${m.tip?`<div class="mech-tip">${esc(m.tip)}</div>`:''}
            </div>
          </div>`).join('')}
        </div>
      </div>
      <div class="card">
        <div class="card-title mb-12">✗ Common Mistakes</div>
        <div class="mistake-list">${(boss.commonMistakes||[]).map(m=>`<div class="mistake-item">${esc(m)}</div>`).join('')}</div>
        <div class="divider"></div>
        <div class="card-title mb-8">💎 Notable Drops</div>
        <div style="font-size:13px;color:var(--gold);font-weight:600;margin-bottom:6px">${boss.drops.avgPerKill} avg/kill</div>
        ${boss.drops.uniqueDrops.map(d=>`<div class="tip-item" style="padding:3px 0"><span class="tip-icon">💎</span><div class="tip-text" style="font-size:12px">${esc(d)}</div></div>`).join('')}
      </div>
    </div>

    ${renderBossLocation(boss)}`;
}

// ── BUDGET GEAR TAB ───────────────────────────────────────────────────────────
function renderBudgetSetupTab(boss) {
  const style = boss.recommendedStyle || 'melee';
  const ownedNames = getOwnedItemNames();
  const livePrices = {};
  for (const name of Object.keys(ITEM_PRICES)) {
    const live = getLivePrice(name);
    if (live != null) livePrices[name] = live;
  }
  const { gear, spent, remaining } = buildBudgetSetup(state.budget, style, ownedNames, livePrices);
  const slots = ['head','body','legs','weapon','shield','hands','feet','neck','cape','ring','ammo'];
  return `
    <div class="budget-setup-banner">
      <div>
        <div style="font-weight:700;font-size:14px;color:var(--gold)">💰 Budget Gear — ${state.budget}m GP</div>
        <div style="font-size:12px;color:var(--text-secondary);margin-top:3px">Best ${style} gear for your budget. Estimated spend: <strong style="color:var(--gold)">${spent.toFixed(1)}m</strong> · Remaining: <strong>${remaining.toFixed(1)}m</strong></div>
      </div>
      <div class="badge badge-green">Auto-Built</div>
    </div>
    <div class="boss-detail mb-16">
      <div class="card">
        <div class="card-title mb-12">🛡️ Recommended Gear</div>
        <div class="budget-gear-grid">
          ${slots.map(slot => {
            const item = gear[slot];
            if (!item) return '';
            const price = livePrices[item] ?? getItemPrice(item);
            return `<div class="bgg-item">
              ${itemImg(item, 32)}
              <div class="bgg-info">
                <div class="bgg-name">${esc(item)}</div>
                <div class="bgg-price">${price > 0 ? `${price < 1 ? Math.round(price*1000)+'k' : price+'m'} GP` : 'Unlock'}</div>
              </div>
            </div>`;
          }).filter(Boolean).join('')}
        </div>
      </div>
      <div class="card">
        <div class="card-title mb-8">📊 Budget Breakdown</div>
        <div style="font-size:12px;color:var(--text-secondary);margin-bottom:12px">Gear selected to maximise DPS within your ${state.budget}m budget.</div>
        ${slots.map(slot => {
          const item = gear[slot];
          if (!item) return '';
          const price = livePrices[item] ?? getItemPrice(item);
          return `<div class="budget-item-row">
            <span style="font-size:12px;color:var(--text-secondary);text-transform:capitalize;width:60px">${slot}</span>
            <span style="font-size:12px;color:var(--text-primary);flex:1">${esc(item)}</span>
            <span style="font-size:12px;color:var(--gold);text-align:right">${price > 0 ? (price < 1 ? Math.round(price*1000)+'k' : price+'m') : 'Free'}</span>
          </div>`;
        }).filter(Boolean).join('')}
        <div class="divider"></div>
        <div class="budget-item-row" style="font-weight:700">
          <span style="font-size:13px;color:var(--text-primary);flex:1">Total</span>
          <span style="font-size:13px;color:var(--gold)">${spent.toFixed(1)}m GP</span>
        </div>
        <div style="margin-top:10px;font-size:11px;color:var(--text-muted)">Upgrade to Standard Gear when you have ${parseGP(boss.setups?.standard?.cost||'0') > 0 ? parseGP(boss.setups.standard.cost)+'m' : 'more GP'} available.</div>
      </div>
    </div>`;
}

// ── LOCATION SYSTEM ───────────────────────────────────────────────────────────
function renderBossLocation(boss) {
  if (!boss.location) return '';
  const loc = boss.location;
  return `<div class="card mb-16">
    <div class="card-title mb-12">📍 Location & Access</div>
    <div class="two-col" style="gap:12px">
      <div>
        <div style="font-size:12px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px">Location</div>
        <div style="font-size:13px;color:var(--text-primary);margin-bottom:12px">${esc(loc.area)}</div>
        ${loc.fastestRoute ? `
        <div style="font-size:12px;font-weight:700;color:var(--gold);margin-bottom:4px">⚡ Fastest Route</div>
        <div style="font-size:12px;color:var(--text-secondary);margin-bottom:10px">${esc(loc.fastestRoute)}</div>` : ''}
        ${loc.alternatives?.length ? `
        <div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:4px">Alternative Routes</div>
        ${loc.alternatives.map(a => `<div style="font-size:12px;color:var(--text-secondary);padding:2px 0">• ${esc(a)}</div>`).join('')}` : ''}
      </div>
      <div>
        ${loc.teleports?.length ? `
        <div style="font-size:12px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px">Required Teleports</div>
        ${loc.teleports.map(t => `<div class="tip-item" style="padding:3px 0"><span class="tip-icon">🔮</span><div class="tip-text" style="font-size:12px">${esc(t)}</div></div>`).join('')}` : ''}
        ${loc.notes ? `<div style="margin-top:10px;font-size:12px;color:var(--text-muted)">${esc(loc.notes)}</div>` : ''}
      </div>
    </div>
  </div>`;
}

// ── CHANGELOG VIEW ────────────────────────────────────────────────────────────
function renderChangelog() {
  return `
    <div class="section-header">
      <div class="section-title">PvMAdvisor <span style="color:var(--gold)">v${VERSION.number}</span></div>
      <div class="section-desc">OSRS PvM Advisor — ${VERSION.codename} · Released ${VERSION.date}</div>
    </div>

    <div class="version-hero card mb-20">
      <div style="display:flex;align-items:center;gap:16px">
        <div class="version-badge">v${VERSION.number}</div>
        <div>
          <div style="font-size:18px;font-weight:700;color:var(--text-primary)">${VERSION.codename}</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:2px">Released ${VERSION.date}</div>
        </div>
      </div>
    </div>

    ${CHANGELOG.map((entry, i) => `
      <div class="card mb-16 ${i===0?'changelog-latest':''}">
        <div class="card-header">
          <div>
            <div class="card-title">Version ${entry.version} <span style="color:var(--text-muted);font-size:13px;font-weight:400">— ${entry.codename}</span></div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:2px">${entry.date}</div>
          </div>
          ${i===0?`<span class="badge badge-gold">Latest</span>`:`<span class="badge badge-blue">v${entry.version}</span>`}
        </div>
        <ul class="changelog-list">
          ${entry.changes.map(c => `<li class="changelog-item">${esc(c)}</li>`).join('')}
        </ul>
      </div>`).join('')}`;
}

function selectBoss(id) {
  state.selectedBoss = id;
  state.selectedSetup = state.budget ? '_budget' : 'standard';
  render();
  setTimeout(() => { const el = document.querySelector('#boss-detail-top'); if (el) el.scrollIntoView({behavior:'smooth',block:'start'}); }, 50);
}

function selectSetup(key) { state.selectedSetup = key; render(); }
function setBossFilter(f) { state.bossFilter = f; render(); }

// ── SLAYER VIEW ───────────────────────────────────────────────────────────────
function renderSlayer() {
  const tasks = SLAYER_LIST;
  const selected = state.selectedTask ? SLAYER_TASKS[state.selectedTask] : null;

  return `
    <div class="section-header">
      <div class="section-title">Slayer Advisor</div>
      <div class="section-desc">Gear setups, inventory recommendations, GP/XP rates, and block/skip advice for every major task.</div>
    </div>

    <div class="task-grid">
      ${tasks.map(t => {
        const monsterImg = SLAYER_MONSTER_ICONS[t.id];
        return `<div class="task-card${selected?.id===t.id?' selected':''}" onclick="selectTask('${t.id}')">
          <div class="tc-portrait">
            ${monsterImg
              ? `<img src="${monsterImg}" alt="${esc(t.name)}" class="tc-monster-img" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><span class="tc-emoji" style="display:none">${t.emoji}</span>`
              : `<span class="tc-emoji">${t.emoji}</span>`}
          </div>
          <div class="tc-body">
            <div><div class="tc-name">${esc(t.name)}</div><div class="tc-loc">${esc(t.location.split('/')[0].trim())}</div></div>
            <div class="tc-tags">
              <span class="badge badge-blue">Slayer ${t.slayerLevel}</span>
              <span class="badge badge-green">${t.gpPerHour} GP/hr</span>
              ${t.worthBlocking?`<span class="badge badge-red">Block</span>`:''}
            </div>
          </div>
        </div>`;
      }).join('')}
    </div>

    ${selected ? renderTaskDetail(selected) : ''}

    <div class="block-skip-section">
      <div class="card-title mb-12 mt-16">📋 Block &amp; Skip Guide</div>
      <div class="bss-row">
        <div class="bss-list">
          <div class="bss-title block">🚫 Block These</div>
          ${BLOCK_SUGGESTIONS.map(s=>`<div class="bss-item"><strong>${esc(s.task)}</strong> — ${esc(s.reason)}</div>`).join('')}
        </div>
        <div class="bss-list">
          <div class="bss-title skip">⏭️ Skip These</div>
          ${SKIP_SUGGESTIONS.map(s=>`<div class="bss-item"><strong>${esc(s.task)}</strong> — ${esc(s.reason)}</div>`).join('')}
        </div>
      </div>
    </div>`;
}

function renderTaskDetail(task) {
  const style = task.recommendedStyle || 'melee';
  const setup = task.setup?.[style];
  const tier = state.selectedSlayerTier || 'recommended';

  // Build live price map for budget calculations
  const ownedNames = getOwnedItemNames();
  const livePrices = {};
  for (const name of Object.keys(ITEM_PRICES)) {
    const live = getLivePrice(name);
    if (live != null) livePrices[name] = live;
  }

  // Resolve gear for the selected tier
  let tierGear, tierSpent, tierNote, tierLabel;
  if (tier === 'budget') {
    const r = buildBudgetSetup(5, style, ownedNames, livePrices);
    tierGear = r.gear; tierSpent = r.spent;
    tierLabel = 'Budget Gear (~5m)';
    tierNote = 'Cheapest practical setup. Accessible at early/mid game with no quest requirements beyond the basics.';
  } else if (tier === 'best') {
    tierGear = setup?.gear || {};
    tierSpent = null;
    tierLabel = 'Best Gear';
    tierNote = setup?.note;
  } else {
    const budgetM = state.budget || 50;
    const r = buildBudgetSetup(budgetM, style, ownedNames, livePrices);
    tierGear = r.gear; tierSpent = r.spent;
    tierLabel = state.budget ? `Recommended (${state.budget}m budget)` : 'Recommended (~50m)';
    tierNote = state.budget
      ? `Best setup within your ${state.budget}m budget. Set unlocks in My Profile for personalised results.`
      : 'Best realistic setup. Set your budget in My Profile for personalised recommendations.';
  }

  return `<div class="card mb-16" id="task-detail-top">
    <div class="card-header">
      <div class="card-title">${task.emoji} ${esc(task.name)}</div>
      <div style="display:flex;gap:6px"><span class="badge badge-blue">Slayer ${task.slayerLevel}</span><span class="badge badge-green">${task.gpPerHour} GP/hr</span></div>
    </div>
    <div class="two-col mb-12">
      <div>
        <p style="font-size:13px;color:var(--text-secondary);line-height:1.6;margin-bottom:10px">${esc(task.why)}</p>
        <div class="task-detail-grid">
          <div class="td-stat"><div class="td-stat-label">Combat</div><div class="td-stat-val">${task.combatLevel}</div></div>
          <div class="td-stat"><div class="td-stat-label">XP/hr</div><div class="td-stat-val green">${task.xpPerHour}</div></div>
          <div class="td-stat"><div class="td-stat-label">GP/hr</div><div class="td-stat-val gold">${task.gpPerHour}</div></div>
          <div class="td-stat"><div class="td-stat-label">Style</div><div class="td-stat-val" style="font-size:13px">${style}</div></div>
        </div>
        ${task.whyStyle?`<div class="note-box mt-8">${esc(task.whyStyle)}</div>`:''}
      </div>
      <div>
        ${renderWeaknesses(task.weaknesses)}
        <div class="mt-12">
          <div style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px">Drops</div>
          ${(task.drops||[]).map(d=>`<div style="font-size:12px;color:var(--text-secondary);padding:2px 0">💎 ${esc(d)}</div>`).join('')}
        </div>
      </div>
    </div>

    <div class="setup-tabs mb-12">
      <button class="setup-tab${tier==='budget'?' active':''}" onclick="selectSlayerTier('budget')">💰 Budget Gear</button>
      <button class="setup-tab${tier==='recommended'?' active':''}" onclick="selectSlayerTier('recommended')">⚔️ Recommended</button>
      <button class="setup-tab${tier==='best'?' active':''}" onclick="selectSlayerTier('best')">🌟 Best Gear</button>
    </div>

    <div class="boss-detail">
      <div class="card">
        <div class="card-header" style="margin-bottom:10px">
          <div class="card-title">🛡️ Gear (${style})</div>
          ${tierSpent != null ? `<div style="font-size:12px;color:var(--text-muted)">Est. cost: <strong class="price-live">${formatPrice(tierSpent)}</strong></div>` : ''}
        </div>
        ${renderGearSlots(tierGear)}
        ${tierNote ? `<div class="note-box mt-10">${esc(tierNote)}</div>` : ''}
      </div>
      <div class="card"><div class="inventory-title">🎒 Inventory</div>${renderInventory(setup?.inventory||[])}</div>
    </div>
  </div>`;
}

function selectSlayerTier(tier) {
  state.selectedSlayerTier = tier;
  render();
  setTimeout(() => { const el = document.getElementById('task-detail-top'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 50);
}

function selectTask(id) {
  state.selectedTask = id;
  render();
  setTimeout(()=>{ const el=document.querySelector('#task-detail-top'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); },50);
}

// ── GEAR BROWSER ──────────────────────────────────────────────────────────────
function renderGear() {
  const allItems = Object.values(ITEMS);
  const filter = state.gearFilter;
  const searchVal = state._gearSearch || '';

  const categories = [
    {id:'all',label:'All'},
    {id:'weapon-melee',label:'⚔️ Melee'},
    {id:'weapon-ranged',label:'🏹 Ranged'},
    {id:'weapon-magic',label:'🔮 Magic'},
    {id:'armour',label:'🛡️ Armour'},
    {id:'jewellery',label:'📿 Jewellery'},
    {id:'cape',label:'🧣 Capes'},
    {id:'boot',label:'👟 Boots'},
  ];

  let shown = filter === 'all' ? allItems : allItems.filter(it => it.category?.includes(filter.replace(/-melee|-ranged|-magic/g,'')) || it.category === filter);
  if (searchVal) shown = shown.filter(it => it.name.toLowerCase().includes(searchVal));

  return `
    <div class="section-header">
      <div class="section-title">Gear Browser</div>
      <div class="section-desc">Deep knowledge cards for every major item. Click for full details including strengths, weaknesses, best uses, and upgrade path.</div>
    </div>
    <div class="gear-filter-bar">
      <input class="input-full" id="gear-search" placeholder="Search items…" style="width:200px;max-width:200px" oninput="filterGear(this.value)" value="${esc(searchVal)}">
      ${categories.map(c=>`<button class="filter-btn${filter===c.id?' active':''}" onclick="setGearFilter('${c.id}')">${c.label}</button>`).join('')}
    </div>
    ${shown.length===0
      ? `<div class="empty-state"><div class="empty-icon">🛡️</div><div class="empty-title">No items found</div><div class="empty-desc">Try a different search or filter.</div></div>`
      : `<div class="items-grid">${shown.map(renderItemCard).join('')}</div>`}`;
}

function renderItemCard(item) {
  const pros = item.strengths?.slice(0,2) || [];
  const cons = item.weaknesses?.slice(0,2) || [];
  const url = getItemIconUrl(item.name);
  const fb = esc(item.icon || '📦');

  return `<div class="item-card" onclick="openItemModal('${item.id}')">
    <div class="ic-header">
      <img src="${url}" alt="${esc(item.name)}" style="width:34px;height:34px;image-rendering:pixelated;object-fit:contain;flex-shrink:0"
        onerror="this.outerHTML='<span style=\\'font-size:28px\\'>${fb}</span>'">
      <div>
        <div class="ic-name">${esc(item.name)}</div>
        <div class="ic-tags">${tierBadge(item.tier)}<span class="badge badge-blue">${item.slot}</span></div>
      </div>
    </div>
    <div class="ic-price">${gbPrice(item.name, item.price)}</div>
    <div class="pro-con-row">
      <div class="pro-list">
        <div class="pro-label">Strengths</div>
        ${pros.map(p=>`<div class="pro-item">${esc(p)}</div>`).join('')}
      </div>
      <div class="con-list">
        <div class="con-label">Weaknesses</div>
        ${cons.map(c=>`<div class="con-item">${esc(c)}</div>`).join('')}
      </div>
    </div>
    <div class="value-bar">
      <div class="value-bar-label"><span>Value Rating</span><span style="color:var(--gold)">${item.valueRating}/10</span></div>
      <div class="value-track"><div class="value-fill" style="width:${(item.valueRating||5)*10}%"></div></div>
    </div>
  </div>`;
}

// ── GEAR BROWSER INTELLIGENCE ─────────────────────────────────────────────────

const TIER_ROLE = {
  entry:        { label: 'Early Game Starter',   color: '#7ecb7e', desc: 'Budget-accessible — great for getting started' },
  mid:          { label: 'Mid Game Core',         color: '#c9aa71', desc: 'Core mid-tier item that serves most accounts well' },
  high:         { label: 'High Tier',             color: '#d4a4ee', desc: 'High-end gear worth serious investment' },
  meta:         { label: 'Current Meta Pick',     color: '#f0a500', desc: 'Best-performing option most players should aim for' },
  bis:          { label: 'Best In Slot',          color: '#e04040', desc: 'Top-tier gear — maximum performance, maximum cost' },
  'bis-slayer': { label: 'BiS for Slayer Tasks',  color: '#9b59b6', desc: 'Outclasses all alternatives while on a Slayer task' },
};

function _findItemByName(name) {
  if (!name) return null;
  const norm = n => n.toLowerCase().trim();
  const t = norm(name);
  return Object.values(ITEMS).find(i => norm(i.name) === t) || null;
}

function _parseFirstUpgradeName(str) {
  if (!str) return null;
  return str.split('→')[0].split('/')[0].replace(/\s*\(.*?\)\s*/g, '').trim();
}

function renderItemIntelligence(item) {
  const role = TIER_ROLE[item.tier] || { label: item.tier, color: 'var(--text-muted)', desc: '' };

  // Progression Role
  const roleHtml = `
    <div class="intel-section">
      <div class="intel-title">Progression Role</div>
      <div class="intel-role-row">
        <span class="intel-role-badge" style="background:${role.color}22;color:${role.color};border:1px solid ${role.color}55">${role.label}</span>
        <span class="intel-role-desc">${role.desc}</span>
      </div>
    </div>`;

  // Why this rating (top 3 strengths as bullets)
  const strengths = (item.strengths || []).slice(0, 3);
  const whyHtml = strengths.length ? `
    <div class="intel-section">
      <div class="intel-title">Why ${item.valueRating}/10</div>
      ${strengths.map(s => `<div class="intel-why-item">✓ ${esc(s)}</div>`).join('')}
    </div>` : '';

  // Upgrade Analysis
  let upgradeHtml = '';
  if (item.upgradeTo) {
    const targetName = _parseFirstUpgradeName(item.upgradeTo);
    const target = _findItemByName(targetName);
    const curP = getLivePrice(item.name);
    const tgtP = target ? getLivePrice(target.name) : null;
    const delta = curP != null && tgtP != null ? tgtP - curP : null;
    const verdict = !target ? ''
      : delta == null ? 'No live pricing available for cost estimate'
      : delta < 0     ? 'Price check — target may be cheaper than this item right now'
      : delta < 20    ? '🟢 Excellent upgrade for the cost — buy it'
      : delta < 75    ? '🟡 Strong upgrade — plan your budget'
      :                  '🔴 Major investment — consider other upgrades first';

    upgradeHtml = `
      <div class="intel-section">
        <div class="intel-title">Upgrade Analysis</div>
        <div class="upgrade-row">
          <span class="upgrade-current">${esc(item.name)}<span class="price-dim">${curP != null ? ' ' + formatPrice(curP) : item.price ? ' ' + item.price : ''}</span></span>
          <span class="upgrade-arrow">→</span>
          <span class="upgrade-next">${esc(target ? target.name : item.upgradeTo)}${target ? ' ' + gbPrice(target.name, target.price) : ''}</span>
        </div>
        ${delta != null ? `<div class="upgrade-cost">Cost to upgrade: <strong>${delta >= 0 ? '+' : ''}${formatPrice(delta)}</strong></div>` : ''}
        ${verdict ? `<div class="upgrade-verdict">${verdict}</div>` : ''}
      </div>`;
  }

  // Alternatives in same slot + style
  const alts = Object.values(ITEMS)
    .filter(i => i.id !== item.id && i.slot === item.slot && (!item.style || i.style === item.style))
    .sort((a, b) => (b.valueRating || 0) - (a.valueRating || 0))
    .slice(0, 3);

  const altsHtml = alts.length ? `
    <div class="intel-section">
      <div class="intel-title">Alternatives in Slot</div>
      ${alts.map(a => `
        <div class="intel-alt">
          <span class="intel-alt-name">${esc(a.name)}</span>
          ${tierBadge(a.tier)}
          <span class="intel-alt-spacer"></span>
          <span class="intel-alt-price">${gbPrice(a.name, a.price)}</span>
          <span class="intel-alt-rating">${a.valueRating}/10</span>
        </div>`).join('')}
    </div>` : '';

  return `<div class="intel-sections">${roleHtml}${whyHtml}${upgradeHtml}${altsHtml}</div>`;
}

function openItemModal(id) {
  const item = ITEMS[id];
  if (!item) return;
  const url = getItemIconUrl(item.name);
  const fb = esc(item.icon||'📦');
  openModal(`
    <div class="item-modal-header">
      <img src="${url}" alt="${esc(item.name)}" class="item-modal-icon" style="image-rendering:pixelated;object-fit:contain"
        onerror="this.outerHTML='<span class=\\'item-modal-icon\\'>${fb}</span>'">
      <div style="flex:1">
        <div class="item-modal-name">${esc(item.name)}</div>
        <div class="item-modal-tags">${tierBadge(item.tier)}<span class="badge badge-blue">${item.slot}</span>${item.style?`<span class="badge badge-purple">${item.style}</span>`:''}</div>
      </div>
      <div>
        <div class="item-modal-price">${gbPrice(item.name, item.price)}</div>
        ${getLivePrice(item.name) != null
          ? (() => {
              const derived = isPriceDerived(item.name);
              const comp = derived && COMPOSITE_ITEMS[item.name];
              const srcLabel = derived
                ? `Derived: ${comp.components.join(' + ')}`
                : `GE API${getPriceAge() ? ' · ' + getPriceAge() : ''}`;
              return `<div style="font-size:10px;color:var(--text-muted);margin-top:2px">${srcLabel}</div>`;
            })()
          : (item.price ? `<div style="font-size:10px;color:var(--text-muted);margin-top:2px">Estimated · no live data</div>` : '')}
      </div>
    </div>
    ${item.note?`<div class="note-box mb-12">${esc(item.note)}</div>`:''}
    <div class="two-col">
      <div>
        <div class="modal-section-title">Strengths</div>
        ${(item.strengths||[]).map(s=>`<div class="pro-item" style="font-size:12.5px;margin-bottom:4px">${esc(s)}</div>`).join('')}
        <div class="modal-section-title">Best Used At</div>
        ${(item.bestUses||[]).map(u=>`<div style="font-size:12.5px;color:var(--text-secondary);margin-bottom:3px">• ${esc(u)}</div>`).join('')}
      </div>
      <div>
        <div class="modal-section-title">Weaknesses</div>
        ${(item.weaknesses||[]).map(w=>`<div class="con-item" style="font-size:12.5px;margin-bottom:4px">${esc(w)}</div>`).join('')}
        ${item.avoid?.length?`<div class="modal-section-title">Avoid Using At</div>${item.avoid.map(a=>`<div style="font-size:12.5px;color:var(--red);margin-bottom:3px">✗ ${esc(a)}</div>`).join('')}`:''}
      </div>
    </div>
    ${item.requirements?`<div class="modal-section-title">Requirements</div><div style="display:flex;gap:6px;flex-wrap:wrap">${Object.entries(item.requirements).filter(([,v])=>v).map(([k,v])=>`<span class="badge badge-blue">${k.charAt(0).toUpperCase()+k.slice(1)} ${v}</span>`).join('')}</div>`:''}
    ${item.upgradeFrom?`<div class="modal-section-title" style="margin-top:12px">Upgraded From</div><div style="font-size:12.5px;color:var(--text-muted)">← ${esc(item.upgradeFrom)}</div>`:''}
    <div class="modal-section-title">Value Rating</div>
    <div class="value-bar"><div class="value-bar-label"><span style="color:var(--text-primary)">${item.valueRating}/10 — ${item.valueRating>=9?'Exceptional value':item.valueRating>=7?'Great value':item.valueRating>=5?'Good value':'Situational'}</span></div><div class="value-track" style="height:8px"><div class="value-fill" style="width:${(item.valueRating||5)*10}%"></div></div></div>
    ${renderItemIntelligence(item)}
  `);
}

function setGearFilter(f) { state.gearFilter = f; render(); }
function filterGear(val) { state._gearSearch = val.toLowerCase(); render(); }

// ── RAIDS VIEW ────────────────────────────────────────────────────────────────
function renderRaids() {
  const selected = state.selectedRaid ? RAIDS[state.selectedRaid] : null;
  const rSetup = state.selectedRaidSetup;
  const rStyle = state.selectedRaidStyle;

  return `
    <div class="section-header">
      <div class="section-title">Raids</div>
      <div class="section-desc">Full raid guides for Chambers of Xeric, Theatre of Blood, and Tombs of Amascut — including gear setups, inventory presets, and mechanic breakdowns.</div>
    </div>

    <div style="display:flex;flex-direction:column;gap:12px;margin-bottom:20px">
      ${RAIDS_LIST.map(r => `<div class="raid-card${selected?.id===r.id?' selected':''}" onclick="selectRaid('${r.id}')">
        <div class="rc-header">
          <span class="rc-emoji">${r.emoji}</span>
          <div>
            <div class="rc-name">${esc(r.name)}</div>
            <div class="rc-sub">Team: ${esc(r.teamSize)} · Avg time: ${esc(r.avgKillTime)}</div>
          </div>
        </div>
        <div class="rc-desc">${esc(r.description.substring(0,120))}…</div>
        <div class="rc-tags">
          <span class="badge badge-red">${esc(r.difficultyLabel)}</span>
          <span class="badge badge-gold">${r.uniqueDrops.slice(0,2).map(d=>d.name).join(', ')}</span>
        </div>
      </div>`).join('')}
    </div>

    ${selected ? renderRaidDetail(selected, rSetup, rStyle) : `<div class="empty-state"><div class="empty-icon">⚔️</div><div class="empty-title">Select a raid above</div><div class="empty-desc">Click any raid to see full preparation guide, gear setups per combat style, and mechanic breakdowns.</div></div>`}`;
}

function renderRaidDetail(raid, setupKey, style) {
  const setup = raid.setups[setupKey];

  return `
    <div class="card mb-16">
      <div class="card-header">
        <div class="card-title">${raid.emoji} ${esc(raid.name)}</div>
        <span class="badge badge-red">${esc(raid.difficultyLabel)}</span>
      </div>
      <div class="two-col">
        <div>
          <p style="font-size:13px;color:var(--text-secondary);line-height:1.6;margin-bottom:12px">${esc(raid.why||raid.description)}</p>
          <div class="note-box mb-8"><strong style="color:var(--gold)">Recommended Stats:</strong> ${Object.entries(raid.requirements.stats||{}).map(([k,v])=>`${k.charAt(0).toUpperCase()+k.slice(1)} ${v}+`).join(', ')}</div>
          ${raid.requirements.quests?.length?`<div style="font-size:12px;color:var(--text-muted);margin-top:6px">Quests: ${esc(raid.requirements.quests.join(', '))}</div>`:''}
        </div>
        <div>
          <div style="font-size:11px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:8px">Unique Drops</div>
          <div class="raid-drop-grid">
            ${raid.uniqueDrops.slice(0,6).map(d=>`<div class="raid-drop-item">
              <div><div class="rdi-name">${esc(d.name)}</div><div class="rdi-note">${esc(d.note)}</div></div>
              <div class="rdi-price">${esc(d.price)}</div>
            </div>`).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="setup-tabs mb-0">
      ${Object.entries(raid.setups).map(([key,s]) => `<button class="setup-tab${setupKey===key?' active':''}" onclick="selectRaidSetup('${key}')">${esc(s.label)}</button>`).join('')}
    </div>

    <div class="card mb-16 mt-12">
      <div class="card-header">
        <div>
          <div class="card-title">${setup.label}</div>
          <div class="card-sub">${esc(setup.desc||'')}</div>
        </div>
        <span class="badge badge-gold">${esc(setup.costRange)}</span>
      </div>

      <div class="style-tabs">
        ${['melee','ranged','magic'].map(s => {
          if (!setup[s]) return '';
          const styleEmoji = {melee:'⚔️',ranged:'🏹',magic:'🔮'};
          return `<button class="style-tab${style===s?' active':''}" onclick="selectRaidStyle('${s}')">${styleEmoji[s]} ${s.charAt(0).toUpperCase()+s.slice(1)}</button>`;
        }).filter(Boolean).join('')}
      </div>

      <div class="boss-detail">
        <div>
          <div class="card mb-12">
            <div class="card-title mb-12">🛡️ ${esc(style.charAt(0).toUpperCase()+style.slice(1))} Gear</div>
            ${renderGearSlots(setup[style]||{})}
          </div>
          ${setup.note?`<div class="note-box mb-12">${esc(setup.note)}</div>`:''}
        </div>
        <div class="card">
          <div class="inventory-title">🎒 Inventory (28 slots)</div>
          ${renderInventory(setup.inventory||[])}
          <div class="mt-12">
            ${(setup.inventory||[]).map(it=>`<div class="tip-item" style="padding:3px 0">
              <span class="tip-icon">${itemEmoji(it.item)}</span>
              <div class="tip-text"><strong>${esc(it.item)}${it.qty>1?` ×${it.qty}`:''}</strong>${it.important?` <span class="badge badge-gold" style="font-size:9px">Key</span>`:''}${it.purpose?` — ${esc(it.purpose)}`:''}</div>
            </div>`).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="two-col mb-16">
      <div class="card">
        <div class="card-title mb-12">👹 ${esc(raid.name)} Bosses</div>
        <div class="raid-boss-list">
          ${(raid.bosses||raid.olm?[...(raid.bosses||[]),raid.olm?{name:raid.olm.name,tip:raid.olm.desc}:null].filter(Boolean):[]).map(b=>`
          <div class="raid-boss-item"><strong>${esc(b.name)}</strong> — ${esc(b.tip||'')}</div>`).join('')}
        </div>
      </div>
      <div class="card">
        <div class="card-title mb-12">💡 Raid Tips</div>
        <div class="raid-tip-list">
          ${(raid.tips||[]).map(t=>`<div class="raid-tip-item">${esc(t)}</div>`).join('')}
        </div>
      </div>
    </div>`;
}

function selectRaid(id) {
  state.selectedRaid = id;
  state.selectedRaidSetup = 'entry';
  state.selectedRaidStyle = 'melee';
  render();
  setTimeout(()=>{ const el=document.querySelector('.raid-card.selected'); if(el) el.scrollIntoView({behavior:'smooth',block:'start'}); },50);
}
function selectRaidSetup(key) { state.selectedRaidSetup = key; render(); }
function selectRaidStyle(s) { state.selectedRaidStyle = s; render(); }

// ── SHARED PRICE DISPLAY ─────────────────────────────────────────────────────
/**
 * Returns HTML for an item price — live GE price (green ↗) when available,
 * otherwise the static fallback string (muted). Used across Gear Browser,
 * Slayer Advisor, and anywhere else prices are shown.
 */
function gbPrice(name, fallback) {
  const live = getLivePrice(name);
  if (live != null) return `<span class="price-live">${formatPrice(live)} ↗</span>`;
  if (fallback) return `<span class="price-est">${fallback}</span>`;
  return '<span class="price-est">—</span>';
}

/**
 * Returns just the numeric price in millions (live → static fallback → 0).
 * Used when calculating costs, not for display.
 */
function resolvePrice(name, livePrices) {
  return livePrices[name] ?? getLivePrice(name) ?? getItemPrice(name);
}

// ── UPGRADE ROADMAP ───────────────────────────────────────────────────────────
function roadmapPrice(item) {
  if (item.price === 'In-game unlock') return 'In-game unlock';
  if (item.name === 'Oathplate armour set') {
    const h = getLivePrice('Oathplate helm');
    const c = getLivePrice('Oathplate chest');
    const l = getLivePrice('Oathplate legs');
    if (h != null && c != null && l != null) return formatPrice(h + c + l) + ' ↗';
  }
  const live = getLivePrice(item.name);
  if (live != null) return formatPrice(live) + ' ↗';
  return item.price;
}

function renderRoadmap() {
  const phases = [
    {
      label:'🌱 Early Game', icon:'🌱', status:'done', gp:'0–50m',
      items:[
        {name:'Abyssal Whip',icon:'⚡',price:'3m',note:'Best budget melee weapon'},
        {name:'Dragon Defender',icon:'🛡️',price:'Free',note:'From Warriors\' Guild — mandatory'},
        {name:'Barrows Gloves',icon:'🧤',price:'Free',note:'Recipe for Disaster — complete it'},
        {name:'Amulet of Fury',icon:'📿',price:'3m',note:'Great all-round necklace'},
        {name:'Armadyl Crossbow',icon:'🏹',price:'15m',note:'Top ranged spec weapon'},
        {name:'Slayer Helm (i)',icon:'🪖',price:'2m imbue',note:'MANDATORY for Slayer tasks'},
        {name:'Fire Cape',icon:'🔥',price:'In-game unlock',note:'From TzTok-Jad — best cape until Infernal. Needed for Slayer Helm (i) imbue'},
      ]
    },
    {
      label:'⚔️ Mid Game', icon:'⚔️', status:'current', gp:'50–300m',
      items:[
        {name:"Osmumten's Fang",icon:'🗡️',price:'65m',note:'Buy this FIRST — the best single purchase in OSRS'},
        {name:'Toxic Blowpipe',icon:'🎯',price:'10m',note:'Essential ranged for Slayer & Hydra'},
        {name:'Bandos Armour Set',icon:'🧥',price:'30m',note:'Best melee armour at this stage'},
        {name:'Armadyl Armour Set',icon:'🏹',price:'45m',note:'Best ranged armour before Masori'},
        {name:'Dragon Hunter Crossbow',icon:'🏹',price:'60m',note:'BiS for Vorkath — massive DPS'},
        {name:'Ferocious Gloves',icon:'🧤',price:'7m',note:'BiS melee gloves from Hydra'},
      ]
    },
    {
      label:'🏆 High Tier', icon:'🏆', status:'', gp:'100m–500m',
      items:[
        {name:'Amulet of Torture',icon:'📿',price:'50m',note:'BiS melee amulet'},
        {name:'Necklace of Anguish',icon:'📿',price:'55m',note:'BiS ranged amulet'},
        {name:'Primordial Boots',icon:'👟',price:'30m',note:'BiS melee boots'},
        {name:'Pegasian Boots',icon:'👟',price:'35m',note:'BiS ranged boots'},
        {name:'Avernic Defender',icon:'🛡️',price:'120m',note:'Huge melee upgrade — defender BiS'},
        {name:'Oathplate armour set',icon:'⚔️',price:'268,615,355 GP',note:'High tier melee armour set from Yama (helm + chest + legs)'},
        {name:'Infernal Cape',icon:'🔥',price:'In-game unlock',note:'BiS cape — from Inferno. Fire Cape is 90% as good and far easier'},
      ]
    },
    {
      label:'👑 End Game / BiS', icon:'👑', status:'', gp:'1b+',
      items:[
        {name:'Scythe of Vitur',icon:'🌙',price:'900m+',note:'BiS melee for multi-tile (ToB)'},
        {name:"Tumeken's Shadow",icon:'☀️',price:'800m+',note:'BiS magic weapon — insane DPS'},
        {name:'Twisted Bow',icon:'🏹',price:'1.2b+',note:'BiS ranged for high-magic targets'},
        {name:'Torva Armour Set',icon:'🧥',price:'400m set',note:'BiS melee armour — from Nex'},
        {name:'Masori Armour (f)',icon:'🏹',price:'150m set',note:'BiS ranged armour — from ToA'},
        {name:'Zaryte Vambraces',icon:'🧤',price:'50m',note:'BiS ranged gloves — from Nex'},
      ]
    },
  ];

  return `
    <div class="section-header">
      <div class="section-title">Upgrade Roadmap</div>
      <div class="section-desc">The optimal path from budget to BiS, with priorities and cost estimates. Buy in order for maximum efficiency.</div>
    </div>
    <div class="note-box mb-20"><strong style="color:var(--gold)">Priority rule:</strong> Osmumten's Fang (65m) and Slayer Helm (i) before almost anything else. These two items transform your account and outperform gear costing 5–10× more.</div>
    <div class="roadmap-container">
      ${phases.map(phase => `<div class="roadmap-phase">
        <div class="roadmap-dot${phase.status?' '+phase.status:''}">${phase.icon}</div>
        <div class="roadmap-content">
          <div class="roadmap-phase-title">${phase.label} <span class="badge badge-gold" style="margin-left:6px">${phase.gp}</span></div>
          <div class="roadmap-items">
            ${phase.items.map(item => {
              const url = getItemIconUrl(item.name);
              const fb = esc(item.icon||'📦');
              const displayPrice = roadmapPrice(item);
              const isLive = displayPrice.endsWith(' ↗');
              return `<div class="roadmap-item">
                <div class="ri-left">
                  <img src="${url}" alt="${esc(item.name)}" style="width:24px;height:24px;image-rendering:pixelated;object-fit:contain" onerror="this.outerHTML='<span style=\\'font-size:18px\\'>${fb}</span>'">
                  <div><div class="ri-name">${esc(item.name)}</div><div style="font-size:11px;color:var(--text-muted)">${esc(item.note)}</div></div>
                </div>
                <span class="ri-price${isLive?' ri-price-live':''}">${esc(displayPrice)}</span>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>`).join('')}
    </div>`;
}

// ── GLOBAL SEARCH ─────────────────────────────────────────────────────────────
function buildSearchIndex() {
  const idx = [];
  ALL_BOSS_LIST.forEach(b => idx.push({type:'Boss',label:b.name,icon:b.emoji,action:()=>{state.selectedBoss=b.id;navigate('bosses');}}));
  SLAYER_LIST.forEach(t => idx.push({type:'Slayer Task',label:t.name,icon:t.emoji,action:()=>{state.selectedTask=t.id;navigate('slayer');}}));
  Object.values(ITEMS).forEach(it => idx.push({type:'Gear',label:it.name,icon:it.icon||'🛡️',action:()=>openItemModal(it.id)}));
  RAIDS_LIST.forEach(r => idx.push({type:'Raid',label:r.name,icon:r.emoji,action:()=>{state.selectedRaid=r.id;navigate('raids');}}));
  return idx;
}

let searchIndex = null;

function onSearchInput(e) {
  const q = e.target.value.trim().toLowerCase();
  const dropdown = $('#search-results');
  if (!q) { dropdown.classList.add('hidden'); return; }
  if (!searchIndex) searchIndex = buildSearchIndex();
  const matches = searchIndex.filter(r => r.label.toLowerCase().includes(q)).slice(0, 8);
  if (!matches.length) { dropdown.classList.add('hidden'); return; }
  dropdown.innerHTML = matches.map((r,i) => `<div class="search-result-item" data-idx="${i}">
    <span class="sri-icon">${r.icon}</span>
    <div class="sri-info"><div class="sri-name">${esc(r.label)}</div><div class="sri-type">${r.type}</div></div>
  </div>`).join('');
  dropdown.querySelectorAll('.search-result-item').forEach((el,i) => {
    el.addEventListener('click', () => { matches[i].action(); e.target.value=''; dropdown.classList.add('hidden'); });
  });
  dropdown.classList.remove('hidden');
}

// ── RENDER ────────────────────────────────────────────────────────────────────
function render() {
  const views = { home:renderHome, profile:renderProfile, bosses:renderBossPrep, slayer:renderSlayer, gear:renderGear, raids:renderRaids, roadmap:renderRoadmap, changelog:renderChangelog, map:renderMap };
  $('#content').innerHTML = (views[state.view]||renderHome)();
}

// ── WORLD MAP ──────────────────────────────────────────────────────────────────
let pvmMap = null;
const _bossMarkers = {};
const _fairyRingMarkers = {};
let _travelLine = null;

// OSRS CRS.Simple: lat = osrsY (north), lng = osrsX (east), direct 1:1 world coords
function osrsToLatLng(x, y) { return L.latLng(y, x); }

function initPvMMap() {
  const container = document.getElementById('pvm-map');
  if (!container || typeof L === 'undefined') return;
  if (pvmMap) { pvmMap.remove(); pvmMap = null; }
  Object.keys(_bossMarkers).forEach(k => delete _bossMarkers[k]);
  Object.keys(_fairyRingMarkers).forEach(k => delete _fairyRingMarkers[k]);
  if (_travelLine) { _travelLine.remove(); _travelLine = null; }

  pvmMap = L.map(container, {
    crs: L.CRS.Simple,
    minZoom: -3,
    maxZoom: 5,
    zoomControl: true,
    attributionControl: false,
  });

  // CRS.Simple transform (1,0,-1,0): pixel_y = -osrsY → tile_y is negative.
  // Doogle Maps tile server needs url_y = floor(osrsY * 2^z / 256) = -(tile_y + 1).
  // {-y} is NOT a native Leaflet template variable — we override getTileUrl directly.
  const osTiles = L.tileLayer('', {
    minZoom: -3,
    maxZoom: 5,
    maxNativeZoom: 3,
    noWrap: true,
    bounds: L.latLngBounds([0, 0], [12800, 12800]),
    attribution: '© <a href="https://oldschool.runescape.wiki" target="_blank">OSRS Wiki</a>',
  });
  osTiles.getTileUrl = function(coords) {
    const z = this._getZoomForUrl();
    const x = coords.x;
    const y = -(coords.y + 1); // convert Leaflet negative tile_y to Doogle Maps positive url_y
    return `https://maps.runescape.wiki/osrs/tiles/0_2019-10-31_1/${z}/0_${x}_${y}.png`;
  };
  osTiles.addTo(pvmMap);

  // Default: Lumbridge — lat=osrsY, lng=osrsX, zoom 2
  pvmMap.setView(L.latLng(3218, 3222), 2);

  BOSS_MAP_IDS.forEach(id => {
    const coords = BOSS_MAP_COORDS[id];
    const boss = ALL_BOSSES[id];
    const iconUrl = BOSS_ICONS[id];
    if (!coords || !boss) return;

    const markerEl = iconUrl
      ? `<div class="bmm-wrap"><img src="${iconUrl}" class="bmm-img" alt=""></div>`
      : `<div class="bmm-wrap bmm-emoji-fb">${boss.emoji||'💀'}</div>`;

    const icon = L.divIcon({
      className: 'boss-map-marker',
      html: markerEl,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });

    const marker = L.marker(L.latLng(coords.y, coords.x), { icon, title: boss.shortName || boss.name }).addTo(pvmMap);
    marker.on('click', () => mapSelectBoss(id));
    _bossMarkers[id] = marker;
  });

  // Fairy ring markers — hidden by default, shown per boss selection
  Object.entries(FAIRY_RING_NODES).forEach(([code, fr]) => {
    const frIcon = L.divIcon({
      className: 'fairy-ring-marker',
      html: `<div class="frm-wrap"><span class="frm-code">${esc(code)}</span></div>`,
      iconSize: [30, 20],
      iconAnchor: [15, 10],
    });
    const marker = L.marker(L.latLng(fr.y, fr.x), { icon: frIcon, title: `${code} – ${fr.name}` }).addTo(pvmMap);
    marker.setOpacity(0);
    marker.bindTooltip(`🍄 ${code} – ${fr.name}`, { direction:'top', offset:[0,-4] });
    _fairyRingMarkers[code] = marker;
  });

  if (state.mapSelectedBoss) {
    const coords = BOSS_MAP_COORDS[state.mapSelectedBoss];
    if (coords) pvmMap.setView(L.latLng(coords.y, coords.x), 3);
    const el = _bossMarkers[state.mapSelectedBoss]?.getElement();
    if (el) el.classList.add('selected');
    showFairyRingsForBoss(state.mapSelectedBoss);
  }
}

const BOSS_MAP_IDS = [
  'hydra','vorkath','cerberus','bandos','zulrah','armadyl','phantomMuspah',
  'vardorvis','duke','leviathan','whisperer','nex','nightmare','kbd',
  'corporealBeast','commanderZilyana','kril','kalphiteQueen','dagannoths',
  'barrows','giantMole','kraken','sire','scorpia','sarachnis','grotesqueGuardians',
];

// OSRS tile coordinates for Doogle Maps URL hash navigation
const BOSS_MAP_COORDS = {
  hydra:             { x:1311,  y:10286, plane:0, z:8 },
  vorkath:           { x:2272,  y:4054,  plane:0, z:7 },
  cerberus:          { x:1240,  y:1257,  plane:0, z:8 },
  bandos:            { x:2864,  y:5354,  plane:2, z:8 },
  zulrah:            { x:2268,  y:3071,  plane:0, z:8 },
  armadyl:           { x:2827,  y:5297,  plane:2, z:8 },
  phantomMuspah:     { x:2895,  y:3833,  plane:0, z:8 },
  vardorvis:         { x:1439,  y:9878,  plane:0, z:8 },
  duke:              { x:1311,  y:9917,  plane:0, z:8 },
  leviathan:         { x:985,   y:9910,  plane:0, z:8 },
  whisperer:         { x:1302,  y:9878,  plane:0, z:8 },
  nex:               { x:2907,  y:5200,  plane:0, z:8 },
  nightmare:         { x:3805,  y:9760,  plane:0, z:8 },
  kbd:               { x:2278,  y:4703,  plane:0, z:8 },
  corporealBeast:    { x:2982,  y:4224,  plane:2, z:8 },
  commanderZilyana:  { x:2925,  y:5300,  plane:0, z:8 },
  kril:              { x:2922,  y:5334,  plane:2, z:8 },
  kalphiteQueen:     { x:3485,  y:9493,  plane:0, z:8 },
  dagannoths:        { x:2900,  y:4449,  plane:0, z:8 },
  barrows:           { x:3565,  y:3314,  plane:0, z:8 },
  giantMole:         { x:1755,  y:5154,  plane:0, z:8 },
  kraken:            { x:2280,  y:10025, plane:0, z:8 },
  sire:              { x:2968,  y:4836,  plane:0, z:8 },
  scorpia:           { x:3232,  y:10538, plane:0, z:8 },
  sarachnis:         { x:1858,  y:9945,  plane:0, z:8 },
  grotesqueGuardians:{ x:1905,  y:4465,  plane:3, z:8 },
};

function showFairyRingsForBoss(bossId) {
  Object.values(_fairyRingMarkers).forEach(m => m.setOpacity(0));
  if (_travelLine) { _travelLine.remove(); _travelLine = null; }
  if (!bossId || !pvmMap) return;
  const fr = getBossFairyRing(bossId);
  if (!fr || !state.unlocks.has('use_fairy_ring')) return;
  const marker = _fairyRingMarkers[fr.code];
  if (marker) marker.setOpacity(1);
  const bossCoords = BOSS_MAP_COORDS[bossId];
  if (bossCoords && marker) {
    _travelLine = L.polyline(
      [L.latLng(fr.y, fr.x), L.latLng(bossCoords.y, bossCoords.x)],
      { color:'#9b59b6', weight:2, opacity:0.55, dashArray:'6 4' }
    ).addTo(pvmMap);
  }
}

function mapSelectBoss(id) {
  try {
    state.mapSelectedBoss = id;
    const coords = BOSS_MAP_COORDS[id];
    if (pvmMap && coords) {
      pvmMap.setView(L.latLng(coords.y, coords.x), 3, { animate: true });
    }
    const panel = document.getElementById('map-travel-panel');
    if (panel) panel.innerHTML = renderMapTravel(id);
    document.querySelectorAll('.map-boss-btn').forEach(b => b.classList.remove('active'));
    const btn = document.querySelector(`.map-boss-btn[data-bossid="${id}"]`);
    if (btn) btn.classList.add('active');
    // Highlight selected marker
    document.querySelectorAll('.boss-map-marker').forEach(m => m.classList.remove('selected'));
    if (_bossMarkers[id]) {
      const el = _bossMarkers[id].getElement();
      if (el) el.classList.add('selected');
    }
    showFairyRingsForBoss(id);
  } catch(e) { console.error('Map select error:', e); }
}

function renderMapTravel(id) {
  const boss = ALL_BOSSES[id];
  if (!boss) return '<div style="padding:12px;color:var(--text-muted);font-size:12px">No data available.</div>';
  const loc = boss.location || {};
  const styleMap = { melee:'⚔️ Melee', ranged:'🏹 Ranged', magic:'🔮 Magic' };
  const recStyle = styleMap[boss.recommendedStyle] || boss.recommendedStyle || '—';
  const reqs = boss.requirements || {};
  const route = getBestRoute(id, state.unlocks);
  const typeIcon = { fairy_ring:'🍄', teleport:'✨', minigame:'⚡', walk:'🚶', boat:'⛵' };

  const routeHtml = route ? `
    <div style="margin-bottom:8px">
      <div style="font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px">Best Route</div>
      <div style="font-size:11px;color:var(--gold);font-weight:600;margin-bottom:4px">${typeIcon[route.type]||'📍'} ${esc(route.label)}</div>
      ${route.steps.map(s => `<div style="font-size:11px;color:var(--text-secondary);line-height:1.6;padding-left:8px">▸ ${esc(s)}</div>`).join('')}
    </div>` : (loc.fastestRoute ? `
    <div style="margin-bottom:8px">
      <div style="font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:3px">Fastest Route</div>
      <div style="font-size:11px;color:var(--text-secondary);line-height:1.5">${esc(loc.fastestRoute)}</div>
    </div>` : '');

  return `
    <div style="padding:10px 12px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--border)">
        <div class="bmm-wrap" style="width:28px;height:28px;flex-shrink:0">
          <img src="${BOSS_ICONS[id]||''}" class="bmm-img" alt="" onerror="this.parentElement.style.display='none'">
        </div>
        <div>
          <div style="font-size:13px;font-weight:700;color:var(--text-primary)">${esc(boss.name)}</div>
          <div style="font-size:11px;color:var(--text-muted)">${esc(boss.difficultyLabel||'')} · Combat ${boss.combatLevel||'?'}</div>
        </div>
      </div>
      ${loc.area ? `<div style="font-size:11px;color:var(--gold);margin-bottom:8px">📍 ${esc(loc.area)}</div>` : ''}
      <div style="display:flex;gap:12px;margin-bottom:8px">
        <div style="flex:1"><div style="font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:2px">Best Style</div><div style="font-size:12px;color:var(--text-primary)">${recStyle}</div></div>
        ${reqs.slayer ? `<div style="flex:1"><div style="font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:2px">Slayer</div><div style="font-size:12px;color:var(--text-primary)">${reqs.slayer} req.</div></div>` : ''}
      </div>
      ${routeHtml}
      ${loc.alternatives?.length && !route ? `
        <div style="margin-bottom:6px">
          <div style="font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:3px">Alternatives</div>
          ${loc.alternatives.map(a => `<div style="font-size:11px;color:var(--text-secondary);line-height:1.5;margin-bottom:2px">• ${esc(a)}</div>`).join('')}
        </div>` : ''}
      ${reqs.quests?.length ? `<div style="font-size:11px;color:var(--text-muted);margin-top:4px">📜 ${reqs.quests.join(', ')}</div>` : ''}
      ${loc.notes ? `<div style="font-size:10.5px;color:var(--text-muted);margin-top:6px;line-height:1.5;border-top:1px solid var(--border);padding-top:6px">${esc(loc.notes)}</div>` : ''}
    </div>`;
}

function renderMap() {
  const selectedId = state.mapSelectedBoss || null;
  return `
    <div class="map-page">
    <div class="map-beta-notice">
      <span class="mbn-badge">🚧 Beta</span>
      <span class="mbn-text">
        <strong>World Map is under development.</strong>
        Boss locations are accurate, but travel routes and transportation recommendations are still being refined.
        Some routes may be incomplete or suboptimal while the travel engine continues to evolve.
      </span>
    </div>
    <div class="map-view">
      <div class="map-sidebar-panel">
        <div class="section-title" style="margin-bottom:4px">🗺️ Gielinor Map</div>
        <div class="section-desc" style="margin-bottom:12px;font-size:11px">Click a boss to navigate the map and view route info.</div>

        <div class="card mb-0" style="padding:8px 10px;flex:1;min-height:0;overflow-y:auto">
          <div style="font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">Boss Locations</div>
          <div style="display:flex;flex-direction:column;gap:3px">
            ${BOSS_MAP_IDS.map(id => {
              const boss = ALL_BOSSES[id];
              if (!boss) return '';
              const iconUrl = BOSS_ICONS[id] || '';
              const isSelected = id === selectedId;
              return `<button class="map-boss-btn${isSelected?' active':''}" data-bossid="${id}" onclick="mapSelectBoss('${id}')">
                <img src="${iconUrl}" alt="" style="width:18px;height:18px;object-fit:contain;image-rendering:pixelated;border-radius:3px;flex-shrink:0" onerror="this.style.display='none'">
                <span>${esc(boss.shortName||boss.name)}</span>
              </button>`;
            }).join('')}
          </div>
        </div>

        <div class="card mt-8" id="map-travel-panel" style="padding:0;min-height:60px">
          ${selectedId ? renderMapTravel(selectedId) : '<div style="padding:12px;font-size:11px;color:var(--text-muted)">Select a boss to see route info.</div>'}
        </div>
      </div>
      <div class="map-frame-wrap">
        <div id="pvm-map" class="pvm-map"></div>
      </div>
    </div>
    </div>`;
}

// ── VERSION POPUP ─────────────────────────────────────────────────────────────
function openVersionPopup() {
  const latest = CHANGELOG[0];
  const typeColor = { major: '#e05c5c', minor: '#c9aa71', patch: '#5cb85c' };
  const typeName  = { major: 'Major', minor: 'Minor', patch: 'Patch' };
  const typeStyle = typeColor[latest.type] || '#c9aa71';
  const body = `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px">
      <div style="background:${typeStyle};color:#000;border-radius:8px;padding:8px 14px;font-size:18px;font-weight:900">v${latest.version}</div>
      <div>
        <div style="font-size:16px;font-weight:700;color:var(--text-primary)">${esc(latest.codename)}</div>
        <div style="font-size:12px;color:var(--text-muted)">${latest.date} · ${typeName[latest.type]||'Update'} release</div>
      </div>
    </div>
    <div style="font-size:13px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:10px">Recent Changes</div>
    <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">
      ${latest.changes.map(c => `<li style="font-size:13px;color:var(--text-secondary);padding:4px 0 4px 14px;position:relative">
        <span style="position:absolute;left:2px;color:${typeStyle}">•</span>${esc(c)}
      </li>`).join('')}
    </ul>
    <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border)">
      <button class="btn btn-primary" onclick="navigate('changelog');closeModal()" style="width:100%">Full Changelog</button>
    </div>`;
  openModal(`PvMAdvisor Patch Notes`, body);
}

// ── FLOATING TOOLTIP ──────────────────────────────────────────────────────────
function initTooltips() {
  const tip = document.createElement('div');
  tip.id = 'gear-tip';
  tip.className = 'gear-tip hidden';
  document.body.appendChild(tip);

  document.addEventListener('mouseover', e => {
    const target = e.target.closest('[data-tip]');
    if (!target) { tip.classList.add('hidden'); return; }
    tip.textContent = target.dataset.tip;
    tip.classList.remove('hidden');
  });
  document.addEventListener('mousemove', e => {
    if (!tip.classList.contains('hidden')) {
      const x = e.clientX + 14;
      const y = e.clientY - 8;
      tip.style.left = Math.min(x, window.innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = Math.max(y - tip.offsetHeight, 4) + 'px';
    }
  });
  document.addEventListener('mouseout', e => {
    if (!e.relatedTarget || !e.relatedTarget.closest('[data-tip]')) tip.classList.add('hidden');
  });
}

// ── INIT ──────────────────────────────────────────────────────────────────────
function init() {
  document.addEventListener('click', e => { const link = e.target.closest('[data-view]'); if (link) { e.preventDefault(); navigate(link.dataset.view); } });
  $('#sidebar-profile').addEventListener('click', () => navigate('profile'));

  const searchEl = $('#global-search');
  searchEl.addEventListener('input', onSearchInput);
  searchEl.addEventListener('keydown', e => { if (e.key==='Escape') { $('#search-results').classList.add('hidden'); searchEl.value=''; } });
  document.addEventListener('click', e => { if (!e.target.closest('.search-wrap')) $('#search-results').classList.add('hidden'); });

  $('#modal-close').addEventListener('click', closeModal);
  $('#modal-overlay').addEventListener('click', e => { if (e.target===$('#modal-overlay')) closeModal(); });

  initTooltips();

  // Update sidebar version badge
  const svEl = $('#sv-number');
  if (svEl) svEl.textContent = `v${VERSION.number}`;

  // Kick off live price refresh in background
  refreshPrices().then(() => {
    if (['bosses','gear','roadmap'].includes(state.view)) render();
  });
  // Refresh every 5 minutes
  setInterval(() => { if (isPriceStale()) refreshPrices(); }, 5 * 60 * 1000);

  window.navigate = navigate;
  window.selectBoss = selectBoss;
  window.selectSetup = selectSetup;
  window.setBossFilter = setBossFilter;
  window.selectTask = selectTask;
  window.selectSlayerTier = selectSlayerTier;
  window.setGearFilter = setGearFilter;
  window.filterGear = filterGear;
  window.openItemModal = openItemModal;
  window.lookupProfile = lookupProfile;
  window.setBudget = setBudget;
  window.toggleUnlock = toggleUnlock;
  window.selectRaid = selectRaid;
  window.selectRaidSetup = selectRaidSetup;
  window.selectRaidStyle = selectRaidStyle;
  window.openVersionPopup = openVersionPopup;
  window.closeModal = closeModal;
  window.mapSelectBoss = mapSelectBoss;
  window.state = state;

  render();
}

document.addEventListener('DOMContentLoaded', init);
