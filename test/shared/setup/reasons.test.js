import { describe, expect, it } from 'vitest';
import { FILE_DATED_SOURCES } from '../../../src/shared/account.js';
import {
  PROVENANCE_LABELS,
  REASON_CODES,
  checkReason,
  reason,
  reasonSentence,
} from '../../../src/shared/setup/reasons.js';
import { HOSTILE } from '../../renderer/views/samples.js';

const NOW = Date.UTC(2026, 9, 13, 12, 0, 0);
const HOUR = 60 * 60 * 1000;

// The catalogue of the amendment, sections 9.1 to 9.9 in their order: code, provenance, severity.
const CATALOGUE = [
  // 9.1 Primary pick reasons
  'WIKI_TOP WIKI info',
  'WIKI_RANK WIKI info',
  'LESSER_FORM RULE info',
  'WIKI_ABOVE RULE info',
  'HELD_BETTER ESTIMATE info',
  'AMMO_ABOVE ESTIMATE info',
  'FILL_STAT ESTIMATE info',
  'REQUIRED RULE info',
  'SET_PIECE WIKI info',
  'AMMO_FOR_WEAPON WIKI info',
  'KEEP_EMPTY RULE info',
  'SPECIAL_MAIN ESTIMATE info',
  'FILL_DPS ESTIMATE info',
  // 9.2 Details
  'WIKI_EQUIVALENT RULE info',
  'SAME_FORM RULE info',
  'WIKI_EQUAL_ALT WIKI info',
  'ALTERNATIVE WIKI info',
  'TWO_HANDED_CHOICE RULE info',
  'EFFECT WIKI info',
  'NOTE_WIKI WIKI info',
  'OTHER_CANDIDATES ESTIMATE info',
  // The set alternative plan, 5.7, task 6: the details of a walk with one set forced on (§9.12).
  'SET_COMPANION WIKI info',
  'SET_PIECE_FOR RULE info',
  // The rulings of the full trip, A3: a Slayer helmet in the place of a plain protective item.
  'HELMET_PROTECTS RULE info',
  // 9.3 Skip reasons
  'NOT_FOUND ACCOUNT info',
  'SKIP_CANT_WEAR ACCOUNT info',
  'SKIP_NOT_ON_TASK ACCOUNT info',
  'SKIP_CONDITION WIKI info',
  'SKIP_SET_INCOMPLETE ACCOUNT info',
  'SKIP_SET_NOT_USED RULE info',
  'SKIP_BROKEN ACCOUNT info',
  'SKIP_MARKED_UNUSABLE ACCOUNT info',
  'SKIP_TWO_HANDED RULE info',
  'SKIP_LABEL WIKI info',
  'SKIP_NOT_READY ACCOUNT info',
  'SKIP_AMMO_KIND RULE info',
  'SKIP_RULE RULE info',
  // 9.4 Warnings on a picked item
  'VARIANT_UNCHARGED ACCOUNT warn',
  'VARIANT_DEGRADED ACCOUNT warn',
  'LOW_QTY ACCOUNT warn',
  'WEAPON_NO_AMMO ACCOUNT warn',
  'AMMO_TIER_UNVERIFIED RULE warn',
  'WEAPON_CANNOT_HARM RULE warn',
  // 9.5 Setup-level notes and blockers
  'VARIANT_DEFAULT RULE info',
  // The table shown first where the bank is past a table for modest gear (the second round of the bank's best, ruling G).
  'VARIANT_PAST RULE info',
  'VARIANT_USER ACCOUNT info',
  'VARIANT_GENERIC WIKI info',
  'VARIANT_REQUIRES RULE warn',
  'LABEL_MISMATCH WIKI warn',
  'MULTI_STYLE WIKI info',
  'ON_TASK ACCOUNT info',
  'ON_TASK_UNKNOWN ACCOUNT warn',
  // The rulings of the full trip, A1 and A2: a setup that is for a task, whatever the account is on.
  'TASK_ONLY WIKI info',
  'TASK_FOR RULE info',
  'WEAR_NOT_CHECKED RULE info',
  'BANK_AGE ACCOUNT info',
  'BANK_UNKNOWN ACCOUNT block',
  'MISSING_REQUIRED RULE block', // block for strength "required", warn otherwise
  'REQUIRED_NOTE RULE info',
  'DOES_NOT_STACK RULE info',
  'TASK_ATTRIBUTE WIKI info',
  'WILDERNESS_TASK ACCOUNT warn',
  'WILDERNESS_ONLY WIKI warn',
  'CLASS_CANNOT_HARM WIKI warn',
  'SLAYER_UNKNOWN_TASK RULE warn',
  'CROSSCHECK_MISMATCH RULE warn',
  'PAGE_STALE RULE info',
  'SHOWN_IN_RECOMMENDED RULE info',
  // The set alternative plan, 5.7, task 7: the notes of a set tab and of the table it is built on
  // (§9.12). In 9.5, before the Wilderness rows, which the counts below cut by position.
  'SET_TAB RULE info',
  'SET_NO_COMPARE RULE info',
  'SET_EFFECT WIKI info',
  'SET_CHARGE_FIRST ACCOUNT warn',
  'SET_TASK_HELM RULE warn',
  'SET_OFFERED ACCOUNT info',
  'VOID_NOT_LISTED WIKI info',
  // Its task 8: the notes of "Void with switches" and of the tables it is offered on (§9.12).
  'SWITCHES_TAB RULE info',
  'SWITCHES_OFFERED ACCOUNT info',
  'SWITCHES_OVERFLOW RULE warn',
  'SWITCH_MISSING ACCOUNT info',
  // 9.6 Inventory reasons
  'INV_WIKI ACCOUNT info',
  'INV_PARTIAL ACCOUNT warn',
  'INV_DOSE ACCOUNT info',
  'INV_SUB_CLASS RULE info',
  'INV_PLACEHOLDER WIKI info',
  'INV_PLACEHOLDER_NONE WIKI warn',
  'INV_SWITCH WIKI info',
  'INV_SWITCH_MISSING ACCOUNT info',
  // The set alternative plan, 5.7, task 2: a gear switch of the wiki's inventory that the bank
  // lacks, filled from the bank by the tables that name it. In 9.6, before the Wilderness rows,
  // which the counts below cut by position.
  'INV_SWITCH_ROLE RULE info',
  'INV_SWITCH_AMMO RULE warn',
  // What the review of the no-blank-cells work added: a stand-in without its ammunition, an item packed
  // for a job of its own, and a poison cure for an anti-venom.
  'INV_SWITCH_NO_AMMO RULE warn',
  'INV_SWITCH_FIRES RULE info',
  'INV_SWITCH_JOB RULE info',
  'INV_VENOM_TO_POISON WIKI warn',
  // The bank takes over the cells the wiki's items leave (the no-blank-cells work).
  'INV_COVERED RULE info',
  'INV_SWITCH_SWAP RULE info',
  // A held switch packed as a better item of the bank (the second round of the bank's best, ruling E).
  'INV_SWITCH_BETTER RULE info',
  'INV_SUB_SHORT RULE info',
  'INV_SPARE RULE info',
  // Its task 8: a switch GearScape adds to the wiki's inventory of "Void with switches".
  'INV_SWITCH_STYLE RULE info',
  'INV_REQUIRED RULE info',
  'INV_AUTOFINISH ACCOUNT info',
  'INV_RUNES WIKI info',
  'INV_MISSING ACCOUNT warn',
  'INV_NEEDS_SHIELD WIKI warn',
  'INV_UNRESOLVED RULE info',
  'INV_GENERIC RULE info',
  'INV_CLASS_FOUND ACCOUNT info',
  'INV_CLASS_NONE ACCOUNT warn',
  'INV_NOT_FOUND ACCOUNT info',
  // The full trip (trip.js): what GearScape packs in the free slots of a fight, and why.
  'TRIP_FILLED ACCOUNT info',
  'TRIP_EMPTY ACCOUNT info',
  'TRIP_METHOD ACCOUNT warn',
  'TRIP_LIMIT RULE info',
  'TRIP_NO_WIKI RULE info',
  'TRIP_RUNES RULE info',
  'TRIP_SLOT RULE info',
  // 9.7 Readiness reasons
  'REQ_MET ACCOUNT info',
  'REQ_MISSING ACCOUNT block',
  'REQ_NOT_FOUND ACCOUNT block',
  'REQ_UNKNOWN ACCOUNT warn',
  'STAT_OK ACCOUNT info',
  'STAT_SHORT ACCOUNT warn',
  'GEAR_OK ACCOUNT info',
  'GEAR_GAP ACCOUNT warn',
  'SUPPLY_MISSING ACCOUNT warn',
  'EXPERIENCE ACCOUNT info',
  'EXPERIENCE_NONE ACCOUNT info',
  'CA_PROGRESS ACCOUNT info',
  'GP_GUIDE WIKI info',
  // 9.8 Slayer, skilling and upgrade lines
  'SLAYER_TASK_CHANGED ACCOUNT info',
  'SLAYER_TASK_DONE ACCOUNT info',
  'SLAYER_LAG RULE info',
  'KIT_TOOL_NEXT WIKI info',
  'KIT_ITEM ACCOUNT info',
  // The stage 3b part 2 plan, section 7: a skilling setup.
  'SKILL_TOOL RULE info',
  'SKILL_OUTFIT WIKI info',
  'SKILL_ITEM WIKI info',
  'SKILL_WEIGHT RULE info',
  'SKILL_WARM WIKI info',
  'SKILL_SWAP WIKI info',
  'SKILL_ENERGY RULE info',
  'SKILL_TABLE RULE info',
  'SKILL_NOT_FOUND ACCOUNT info',
  'SKILL_GOAL ACCOUNT info',
  'SKILL_NONE WIKI info',
  'SKILL_PACK RULE info',
  'SKILL_GOODS WIKI info',
  'SKILL_NO_TABLE WIKI info',
  'SKILL_HOUSE RULE info',
  'TOOL_CARRY RULE info',
  'TOOL_BETTER WIKI info',
  'INV_FREE RULE info',
  // 9.9 Getting there
  'ROUTE_SUGGESTED RULE info',
  'ROUTE_NONE_OPEN ACCOUNT warn',
  'ROUTE_NONE_CHECKED RULE info',
  'ROUTE_LOCKED ACCOUNT info',
  'ROUTE_NOT_CHECKED RULE info',
  'ROUTE_NOT_VALIDATED RULE info',
  'ROUTE_NO_DESTINATION RULE info',
  'ROUTE_UNKNOWN_DESTINATION RULE info',
  'ROUTE_OTHER_SPELLING RULE info',
  'ROUTE_ONLY_CONNECTORS RULE info',
  'ROUTE_CONDITION_NOT_READ RULE info',
  'ROUTE_RUNES RULE info',
  'ROUTE_MARKED ACCOUNT info',
  'ROUTE_WIKI WIKI info',
  'ROUTE_NO_SECTION WIKI info',
  'ROUTE_PAGE_NOT_HELD RULE info',
  'ROUTE_NO_PAGE RULE info',
  'ROUTE_NOT_READ RULE info',
  'ROUTE_HINT ACCOUNT info',
  'PLACE_ASSIGNED ACCOUNT info',
  'PLACE_ELSEWHERE ACCOUNT info',
  'PLACE_LOCKED ACCOUNT info',
  'PLACE_NOTE WIKI info',
  'PLACE_TASK_WIDE WIKI info',
  'PLACE_FROM_OTHER_MONSTERS WIKI info',
  'PLACE_OUTSIDE_WILDERNESS ACCOUNT info',
  'PLACE_NONE WIKI info',
  // 9.10 Wilderness risk (W§6, the Wilderness plan's 5.4)
  'WILDERNESS_BOSS WIKI warn',
  'RISK_MODE RULE info',
  'RISK_MODE_OFF RULE info',
  'RISK_KEPT_RULE WIKI info',
  'RISK_TOTAL ESTIMATE warn',
  'RISK_EXCLUDES RULE info',
  'RISK_NOT_COUNTED RULE info',
  'RISK_GONE_WORN WIKI warn',
  'RISK_CHECK_GAME WIKI warn',
  'RISK_SKULL WIKI warn',
  'RISK_PROTECT_ITEM WIKI warn',
  'RISK_PVM_DEATH WIKI info',
  'RISK_REVENANT_DEATH WIKI info',
  'RISK_SPECIAL_LEFT RULE info',
  'RISK_WEAPON_UNKEPT RULE warn',
  'RISK_NO_PRICES RULE warn',
  'RISK_KEPT ESTIMATE info',
  'RISK_KEPT_FREE ESTIMATE info',
  'RISK_ASSUMED_VALUE RULE warn',
  'RISK_LOSS WIKI info',
  'RISK_LOSS_PRICE ESTIMATE info',
  'RISK_LOSS_UNKNOWN RULE info',
  'RISK_BUY ESTIMATE info',
  'RISK_BUY_UNLOCKED WIKI info',
  'RISK_REQUIRED_BUY ESTIMATE info',
  'SKIP_RISK_LIMIT RULE info',
  'SKIP_RISK_GONE WIKI info',
  'SKIP_RISK_UNKNOWN RULE info',
  'SKIP_RISK_ORDER RULE info',
  'SKIP_RISK_SET RULE info',
  'SKIP_RISK_LOWERS RULE info',
  // The stage 3b part 1 plan, 5.1 (D2): ammunition held to the limit for a stack of 100.
  'SKIP_RISK_AMMO RULE info',
  'RISK_ETHER WIKI warn',
  'RISK_AMMO RULE info',
  'RISK_AMMO_NO_PRICE RULE info',
  'RISK_ALWAYS_LOST WIKI warn',
  'RISK_INV_ITEM RULE warn',
  'RISK_INV_LOOTING_BAG WIKI warn',
  'RISK_INV_RUNE_POUCH WIKI warn',
  'RISK_INV_TOTAL ESTIMATE info',
  'RISK_SETTING_HELP RULE info',
  // 9.11 Progress (the stage 3b part 1 plan, 5.8): goals and requirements, task 7.
  'GOAL_MET ACCOUNT info',
  'GOAL_MISSING ACCOUNT block',
  'GOAL_UNKNOWN ACCOUNT info',
  'GOAL_LEADS_TO RULE info',
  'GOAL_REWARDS WIKI info',
  'GOAL_ORDER ESTIMATE info',
  'GOAL_STATE_UNKNOWN ACCOUNT info',
  'GOAL_WHY ESTIMATE info',
  'GOAL_SOFT RULE info',
  'GOAL_SLAYER ACCOUNT info',
  'GOAL_SKILL ACCOUNT info',
  'GOAL_XP ACCOUNT info',
  'GOAL_CA_POINTS ACCOUNT info',
  'GOAL_NONE ACCOUNT info',
  'REQ_MARKED ACCOUNT info',
  'REQ_BOOSTABLE WIKI info',
  'REQ_TO_START WIKI info',
  // The review of the built work, finding 2: the heading of a choice that is not met.
  'REQ_CHOICE_MISSING ACCOUNT block',
  'REQ_CHOICE_UNKNOWN ACCOUNT warn',
  // The panels and the views of Quests & Diaries, task 8 (DIARY_LEVELS_NOTE and QUEST_LENGTH
  // came with task 7, whose goals carry them).
  'QUEST_STATES_UNKNOWN ACCOUNT warn',
  'QUEST_STATE_MANUAL ACCOUNT info',
  'QUEST_FINISHED ACCOUNT info',
  'QUEST_POINTS_HELD ACCOUNT info',
  'QUEST_PARTS ACCOUNT info',
  'QUEST_ITEM ACCOUNT info',
  'QUEST_ITEM_TEXT WIKI info',
  'QUEST_ENEMY WIKI info',
  'QUEST_START WIKI info',
  'QUEST_LENGTH WIKI info',
  'QUEST_GUIDE WIKI info',
  'QUEST_NOT_IN_GUIDE WIKI info',
  'QUEST_IRONMAN WIKI info',
  'DIARY_UNKNOWN ACCOUNT warn',
  'DIARY_TIERS_ONLY RULE info',
  'DIARY_LEVELS_NOTE WIKI info',
  'DIARY_CLOSEST ESTIMATE info',
  'DIARY_GAP ACCOUNT info',
  'DIARY_PREVIOUS ACCOUNT info',
  'DIARY_REWARD WIKI info',
  'DIARY_REWARD_MILESTONE RULE info',
  'DIARY_REWARD_TRAVEL RULE info',
  'CA_UNKNOWN ACCOUNT warn',
  'CA_TASK WIKI info',
  'CA_TASK_DONE ACCOUNT info',
  'CA_TASKS_OFF RULE warn',
  'CA_POINTS ACCOUNT info',
  'CA_NEXT ACCOUNT info',
  'CA_ALL ACCOUNT info',
  'CA_THRESHOLD_UNKNOWN RULE info',
  'CA_POINTS_RULE WIKI info',
  'CA_GROUP_LEFT ACCOUNT info',
  'CA_GROUP_UNKNOWN ACCOUNT info',
  'CA_COMPLETION WIKI info',
  'CA_ORDER RULE info',
  'CA_NO_SETUP RULE info',
  'MILESTONE_HAVE ACCOUNT info',
  // 9.13 Upgrades (the stage 3b part 2 plan, section 7, with the rulings of 2026-12-12).
  'UPGRADE_IMPROVES WIKI info',
  'UPGRADE_AT WIKI info',
  'UPGRADE_ORDER RULE info',
  'UPGRADE_WEAR ACCOUNT info',
  'UPGRADE_WEAR_NONE WIKI info',
  'UPGRADE_HIDDEN ACCOUNT info',
  'UPGRADE_NONE ACCOUNT info',
  // The review of the Upgrades page: where an item to earn stands in Next steps.
  'UPGRADE_EARN_STEP ACCOUNT info',
  // The focus plan.
  'FOCUS_SETUP_COVERAGE ACCOUNT info',
  'FOCUS_PREPARED RULE info',
  'FOCUS_COMPLETED RULE info',
  'FOCUS_OPTIONAL_PREMIUM RULE info',
  'FOCUS_GONE RULE info',
  'FOCUS_READY RULE info',
  'FOCUS_NEEDS_INPUT RULE info',
  'FOCUS_REVIEW_SETUP RULE info',
].map((line) => line.split(' '));

// The codes of the progress sentences (the plan's 5.8).
const PROGRESS_CODES = CATALOGUE.slice(CATALOGUE.findIndex(([code]) => code === 'GOAL_MET'), CATALOGUE.findIndex(([code]) => code === 'UPGRADE_IMPROVES')).map(([code]) => code);

// The codes of the Upgrades page (the stage 3b part 2 plan, section 7).
const UPGRADE_CODES = CATALOGUE.slice(CATALOGUE.findIndex(([code]) => code === 'UPGRADE_IMPROVES'), CATALOGUE.findIndex(([code]) => code === 'FOCUS_SETUP_COVERAGE')).map(([code]) => code);

// The codes the Wilderness plan adds (its 5.4).
const WILDERNESS_CODES = CATALOGUE.slice(CATALOGUE.findIndex(([code]) => code === 'WILDERNESS_BOSS'), CATALOGUE.findIndex(([code]) => code === 'GOAL_MET')).map(([code]) => code);

// One row per sentence variant of section 9: code, parameters, the sentence typed from the amendment.
const SENTENCES = [
  // 9.1
  ['WIKI_TOP', {}, "The wiki's first choice for this slot."],
  [
    'WIKI_RANK',
    { row: 3, of: 5, tier: 2, betterNotFound: ['Torva full helm', 'Neitiznot faceguard'] },
    'Wiki choice 3 of 5 for this slot. Not found in your synced bank: Torva full helm, Neitiznot faceguard. It is preference 2 within that row.',
  ],
  ['WIKI_RANK', { row: 2, of: 5, tier: 1 }, 'Wiki choice 2 of 5 for this slot.'],
  [
    'WIKI_RANK',
    { row: 2, of: 4, tier: 1, betterNotFound: ['Amulet of rancour'] },
    'Wiki choice 2 of 4 for this slot. Not found in your synced bank: Amulet of rancour.',
  ],
  [
    'LESSER_FORM',
    { other: 'Masori body (f)', row: 2, of: 4, betterNotFound: ['Crystal body', 'Masori body (f)'] },
    'A lesser form of Masori body (f), wiki choice 2 of 4 for this slot. Not found in your synced bank: Crystal body, Masori body (f).',
  ],
  ['LESSER_FORM', { other: 'Archers ring (i)', row: 1, of: 2 }, 'A lesser form of Archers ring (i), wiki choice 1 of 2 for this slot.'],
  [
    'WIKI_ABOVE',
    { other: 'Amulet of fury', row: 2, of: 3, lists: 66, shared: 68 },
    "Not on the wiki's list for this setup. Worn instead of wiki choice 2, Amulet of fury: the wiki places it higher in 66 of the 68 lists that name both.",
  ],
  // A max cape is in no list of the wiki: the cape it counts as is.
  [
    'WIKI_ABOVE',
    { other: 'Fire cape', row: 2, of: 3, lists: 128, shared: 140, as: 'Infernal cape' },
    "Not on the wiki's list for this setup. Worn instead of wiki choice 2, Fire cape: it counts as the wiki's Infernal cape, which the wiki places higher in 128 of the 140 lists that name both.",
  ],
  // What was counted is the item of a higher row of the same list.
  [
    'WIKI_ABOVE',
    { other: 'Imbued god cape', row: 3, of: 4, lists: 128, shared: 140, through: 'Fire cape', throughRow: 1 },
    "Not on the wiki's list for this setup. Worn instead of wiki choice 3, Imbued god cape: the wiki places it higher than its choice 1 here, Fire cape, in 128 of the 140 lists that name both.",
  ],
  // What was counted is what the item becomes, which hits no harder.
  [
    'WIKI_ABOVE',
    { other: 'Armadyl helmet', row: 2, of: 4, lists: 24, shared: 24, like: 'Masori mask (f)' },
    "Not on the wiki's list for this setup. Worn instead of wiki choice 2, Armadyl helmet: it hits as hard as Masori mask (f), which the wiki places higher in 24 of the 24 lists that name both.",
  ],
  // Where the lists do not settle it, the bonuses do.
  [
    'HELD_BETTER',
    { other: 'Climbing boots', row: 3, of: 3, metric: 'magic attack', value: 8, than: 0 },
    "Not on the wiki's list for this setup. Worn instead of wiki choice 3, Climbing boots: its magic attack is higher (8, against 0), and nothing else that counts here is lower.",
  ],
  [
    'HELD_BETTER',
    { other: 'Dragon defender', row: 2, of: 4, metric: 'magic damage', value: 2, than: 0 },
    "Not on the wiki's list for this setup. Worn instead of wiki choice 2, Dragon defender: its magic damage is higher (2%, against 0%), and nothing else that counts here is lower.",
  ],
  ['WIKI_RANK', { row: 1, of: 4, tier: 3 }, 'Wiki choice 1 of 4 for this slot. It is preference 3 within that row.'],
  [
    'FILL_STAT',
    { basis: 'wikiOrder', other: 'Dragon scimitar', lists: 12 },
    "Not on the wiki's list for this setup. Chosen because the wiki places it above Dragon scimitar in 12 of its other weapon lists.",
  ],
  [
    'FILL_STAT',
    { basis: 'wikiOrder', other: 'Dragon scimitar', lists: 1, noList: true },
    'The wiki lists no weapon for this setup. Chosen because the wiki places it above Dragon scimitar in 1 of its other weapon lists.',
  ],
  [
    'FILL_STAT',
    { basis: 'index', cls: 'ranged', a: 60, s: 46, t: 2 },
    "Not on the wiki's list for this setup. Estimated as the strongest ranged weapon found in your synced bank that this setup can use (attack bonus 60, strength bonus 46, speed 2 ticks).",
  ],
  [
    'FILL_STAT',
    { basis: 'index', cls: 'ranged', a: 8, s: 12, t: 1 },
    "Not on the wiki's list for this setup. Estimated as the strongest ranged weapon found in your synced bank that this setup can use (attack bonus 8, strength bonus 12, speed 1 tick).",
  ],
  [
    'FILL_STAT',
    { basis: 'magicOrder' },
    "Not on the wiki's list for this setup. Chosen by GearScape's fixed order of magic weapons.",
  ],
  [
    'FILL_STAT',
    { basis: 'slotStat', metric: 'prayer bonus', value: 0 },
    "Not on the wiki's list for this setup. Highest prayer bonus among the items found in your synced bank that this setup can use (0).",
  ],
  [
    'FILL_STAT',
    { basis: 'slotOrder', other: 'Dragonfire shield', lists: 34, shared: 49 },
    "Not on the wiki's list for this setup. Chosen because the wiki places it above Dragonfire shield in 34 of the 49 lists that name both.",
  ],
  [
    'FILL_STAT',
    { basis: 'slotOrder', other: 'Fire cape', lists: 128, shared: 140, as: 'Infernal cape' },
    "Not on the wiki's list for this setup. Chosen because it counts as the wiki's Infernal cape, which the wiki places above Fire cape in 128 of the 140 lists that name both.",
  ],
  [
    'FILL_STAT',
    { basis: 'slotStat', metric: 'total defence bonus', value: 127 },
    "Not on the wiki's list for this setup. Highest total defence bonus among the items found in your synced bank that this setup can use (127).",
  ],
  // Magic damage is a percentage, and is shown as one.
  [
    'FILL_STAT',
    { basis: 'slotStat', metric: 'magic damage', value: 0.5 },
    "Not on the wiki's list for this setup. Highest magic damage among the items found in your synced bank that this setup can use (0.5%).",
  ],
  // W§6.4: in a Wilderness setup the items that may fill a slot cost at most the limit to lose.
  [
    'FILL_STAT',
    { basis: 'slotStat', metric: 'strength bonus', value: 6, limit: 25000 },
    "Not on the wiki's list for this setup. Highest strength bonus among the items found in your synced bank that this setup can use and that cost 25,000 gp or less to lose (6).",
  ],
  [
    'FILL_STAT',
    { basis: 'slotStat', metric: 'magic damage', value: 2, limit: 10000 },
    "Not on the wiki's list for this setup. Highest magic damage among the items found in your synced bank that this setup can use and that cost 10,000 gp or less to lose (2%).",
  ],
  // A table without any weapon list: the first sentence says that, not that the weapon is off a list.
  [
    'FILL_STAT',
    { basis: 'index', cls: 'melee', a: 100, s: 93, t: 4, noList: true },
    'The wiki lists no weapon for this setup. Estimated as the strongest melee weapon found in your synced bank that this setup can use (attack bonus 100, strength bonus 93, speed 4 ticks).',
  ],
  [
    'FILL_STAT',
    { basis: 'magicOrder', noList: true },
    "The wiki lists no weapon for this setup. Chosen by GearScape's fixed order of magic weapons.",
  ],
  ['REQUIRED', { against: 'Vorkath', strength: 'required' }, 'Required against Vorkath.'],
  ['REQUIRED', { against: 'Vorkath', strength: 'strong' }, 'Strongly recommended against Vorkath.'],
  ['REQUIRED', { against: 'Vorkath', strength: 'recommended' }, 'Recommended against Vorkath.'],
  ['SET_PIECE', { set: 'Void Knight' }, 'Part of the Void Knight set, which was found complete in your synced bank.'],
  ['AMMO_FOR_WEAPON', { weapon: 'Rune crossbow', row: 2, of: 4 }, 'Ammunition for Rune crossbow. Wiki choice 2 of 4.'],
  [
    'AMMO_ABOVE',
    { weapon: 'Rune crossbow', other: 'Broad bolts', row: 2, of: 4, value: 115, than: 100 },
    "Ammunition for Rune crossbow, not on the wiki's list for this setup. Worn instead of wiki choice 2, Broad bolts: its ranged strength is higher (115, against 100).",
  ],
  ['KEEP_EMPTY', { why: 'noAmmo', weapon: 'Rune crossbow' }, 'Empty: no ammunition that Rune crossbow can use was found in your synced bank.'],
  ['KEEP_EMPTY', { why: 'twoHanded', weapon: 'Toxic blowpipe' }, 'Empty: Toxic blowpipe is two-handed.'],
  ['KEEP_EMPTY', { why: 'noneFound' }, 'Empty: nothing for this slot was found in your synced bank.'],
  [
    'KEEP_EMPTY',
    { why: 'notNeeded', weapon: 'Trident of the swamp' },
    'Empty: Trident of the swamp needs no ammunition, and no blessing was found in your synced bank.',
  ],
  ['KEEP_EMPTY', { why: 'nothingUseful' }, 'Empty: nothing found in your synced bank would help in this slot.'],
  ['KEEP_EMPTY', { why: 'notKnown' }, 'Empty: nothing found in your synced bank is known to help in this slot.'],
  ['KEEP_EMPTY', { why: 'wikiNone' }, 'Empty: the wiki leaves this slot empty for this setup.'],
  // W§6.4: a Wilderness setup leaves a slot empty that nothing found may fill under the limit.
  ['KEEP_EMPTY', { why: 'riskLimit', limit: 25000 }, 'Empty: nothing found for this slot in your synced bank may be worn under your limit of 25,000 gp.'],
  ['KEEP_EMPTY', { why: 'noHelp', skill: 'Cooking' }, 'Empty: nothing found in your synced bank helps Cooking in this slot.'],
  ['KEEP_EMPTY', { why: 'noHelpHere' }, 'Empty: nothing found for this slot in your synced bank helps here.'],
  [
    'KEEP_EMPTY',
    { why: 'toolCarried', weapon: 'Rune pickaxe', requirement: '40 Attack', have: 30 },
    'Empty: wielding the Rune pickaxe needs 40 Attack and you have 30, so it is carried.',
  ],
  ['KEEP_EMPTY', { why: 'toolCarried', weapon: 'Harpoon' }, 'Empty: the Harpoon cannot be wielded, so it is carried.'],
  ['KEEP_EMPTY', { why: 'toolCarried', weapon: 'Rune felling axe', shield: 'Bruma torch (off-hand)' }, 'Empty: the Rune felling axe takes both hands and the Bruma torch (off-hand) is worn, so it is carried.'],
  ['KEEP_EMPTY', { why: 'marked', weapon: 'Rune pickaxe' }, 'Empty: you marked the Rune pickaxe as something you cannot use.'],
  ['SPECIAL_MAIN', { why: 'noneFound' }, "On the wiki's special-attack list for this setup. Worn as the main weapon because none of the listed main weapons was found in your synced bank."],
  ['SPECIAL_MAIN', { why: 'passedOver' }, "On the wiki's special-attack list for this setup. Worn as the main weapon because the listed main weapons found in your synced bank were passed over."],
  // 9.2
  [
    'WIKI_EQUIVALENT',
    { ownedName: 'Slayer helmet (i)', wikiName: 'Slayer helmet' },
    "Your Slayer helmet (i) counts as the wiki's Slayer helmet.",
  ],
  [
    'SAME_FORM',
    { ownedName: 'Slayer helmet', wikiName: 'Slayer helmet (i)', cls: 'melee', where: 'task' },
    "Your Slayer helmet counts as the wiki's Slayer helmet (i): on a Slayer task it gives the same bonus in melee.",
  ],
  [
    'SAME_FORM',
    { ownedName: 'Black mask (i)', wikiName: 'Slayer helmet (i)', cls: 'magic', where: 'task' },
    "Your Black mask (i) counts as the wiki's Slayer helmet (i): on a Slayer task it gives the same bonus with Magic.",
  ],
  [
    'WIKI_EQUAL_ALT',
    { others: ['Bandos tassets', 'Torva platelegs'] },
    'The wiki lists it as equal to Bandos tassets, Torva platelegs.',
  ],
  [
    'ALTERNATIVE',
    { item: 'Toxic blowpipe', kind: 'twoHanded', row: 2, of: 5 },
    'Alternative: Toxic blowpipe (two-handed), wiki choice 2 of 5.',
  ],
  [
    'ALTERNATIVE',
    { item: 'Abyssal whip', kind: 'oneHanded', row: 4, of: 6 },
    'Alternative: Abyssal whip (one-handed with a shield), wiki choice 4 of 6.',
  ],
  [
    'ALTERNATIVE',
    { item: 'Toxic blowpipe', kind: 'notLabel', row: 1, of: 5 },
    'Alternative: Toxic blowpipe (not what this setup is written for), wiki choice 1 of 5.',
  ],
  [
    'TWO_HANDED_CHOICE',
    { other: 'Dragon hunter lance', rule: 'shieldFound' },
    'Chosen over the two-handed Dragon hunter lance because a listed shield was found in your synced bank.',
  ],
  [
    'TWO_HANDED_CHOICE',
    { other: 'Abyssal whip', rule: 'noShieldFound' },
    'Chosen over the one-handed Abyssal whip because no listed shield was found in your synced bank.',
  ],
  [
    'EFFECT',
    { effectText: 'On your Slayer task this gives 16.67% accuracy and damage with melee.' },
    'On your Slayer task this gives 16.67% accuracy and damage with melee.',
  ],
  ['NOTE_WIKI', { text: 'Only for the special attack' }, 'Wiki note: Only for the special attack'],
  [
    'OTHER_CANDIDATES',
    { items: ['Abyssal whip', 'Dragon scimitar'] },
    'Next by the same estimate: Abyssal whip, Dragon scimitar.',
  ],
  // The set alternative plan, 5.7, task 6 (§9.12).
  ['SET_COMPANION', { set: 'crystal armour', need: 'weapon' }, 'Worn for the crystal armour set, whose bonus the wiki gives only with this weapon.'],
  [
    'SET_COMPANION',
    { set: 'Karil', need: 'noted', item: "Karil's crossbow" },
    "Worn with the Karil set, as the wiki's note on Karil's crossbow for this setup asks.",
  ],
  [
    'SET_PIECE_FOR',
    { ownedName: 'Void knight top', wikiName: 'Elite void top', set: 'Void Knight' },
    "Your Void knight top counts for the Void Knight set in the place of the wiki's Elite void top.",
  ],
  [
    'HELMET_PROTECTS',
    { helmet: 'Hydra slayer helmet', against: 'Smoke Devils', item: 'Facemask' },
    'The Hydra slayer helmet protects against Smoke Devils, so this setup needs no Facemask.',
  ],
  // 9.3
  ['NOT_FOUND', { item: 'Torva full helm' }, 'Torva full helm: not found in your synced bank.'],
  [
    'SKIP_CANT_WEAR',
    { item: 'Armadyl chestplate', requirement: 'Ranged 70', have: 65 },
    'Armadyl chestplate: needs Ranged 70. You have 65.',
  ],
  [
    'SKIP_NOT_ON_TASK',
    { item: 'Slayer helmet (i)', state: 'other', task: 'Abyssal demons' },
    'Slayer helmet (i): only works on a matching Slayer task. Your task is Abyssal demons.',
  ],
  [
    'SKIP_NOT_ON_TASK',
    { item: 'Slayer helmet (i)', state: 'none' },
    'Slayer helmet (i): only works on a Slayer task. You have none.',
  ],
  [
    'SKIP_NOT_ON_TASK',
    { item: 'Slayer helmet (i)', state: 'unknown' },
    'Slayer helmet (i): only works on a matching Slayer task. Your task is not known.',
  ],
  [
    'SKIP_NOT_ON_TASK',
    { item: 'Slayer helmet (i)', state: 'setup', task: 'Abyssal Demons' },
    'Slayer helmet (i): only works on a matching Slayer task. This setup is for an Abyssal Demons task.',
  ],
  [
    'SKIP_CONDITION',
    { item: 'Salve amulet (ei)', text: 'Only against undead' },
    'Salve amulet (ei): the wiki lists it with the note \u201cOnly against undead\u201d, which does not apply to this setup.',
  ],
  [
    'SKIP_SET_INCOMPLETE',
    { item: 'Void knight top', set: 'Void Knight', missing: ['Void knight gloves', 'Void ranger helm'] },
    'Void knight top: only useful with the full Void Knight set. Not found in your synced bank: Void knight gloves, Void ranger helm.',
  ],
  // Reworded by the set alternative plan, 5.7, task 7, to be true of a tie; with the set tab it names.
  [
    'SKIP_SET_NOT_USED',
    { item: 'Void knight top', set: 'Void Knight' },
    "Void knight top: with the Void Knight set the wiki's list is covered no better than with the items chosen here.",
  ],
  [
    'SKIP_SET_NOT_USED',
    { item: 'Void knight top', set: 'Void Knight', tab: 'Ranged · Void Knight' },
    "Void knight top: with the Void Knight set the wiki's list is covered no better than with the items chosen here. The setup “Ranged · Void Knight” wears the full set.",
  ],
  [
    'SKIP_BROKEN',
    { item: "Karil's leathertop" },
    "Karil's leathertop: the copy in your synced bank is broken. Repair it to use it.",
  ],
  ['SKIP_MARKED_UNUSABLE', { item: 'Abyssal whip' }, 'Abyssal whip: you marked it as something you cannot use.'],
  [
    'SKIP_TWO_HANDED',
    { item: 'Twisted bow', shield: 'Anti-dragon shield', against: 'Vorkath' },
    'Twisted bow: two-handed, and Anti-dragon shield is needed against Vorkath.',
  ],
  [
    'SKIP_LABEL',
    { item: 'Toxic blowpipe', label: 'a crossbow' },
    'Toxic blowpipe: the wiki wrote this setup for a crossbow.',
  ],
  ['SKIP_NOT_READY', { item: 'Rune crossbow', lacks: 'ammo', fires: 'bolt' }, 'Rune crossbow: it fires bolts, and none it can use were found in your synced bank.'],
  ['SKIP_NOT_READY', { item: 'Bow of Faerdhinen', lacks: 'charges' }, 'Bow of Faerdhinen: it is not charged.'],
  ['SKIP_AMMO_KIND', { item: 'Amethyst arrow', weapon: 'Rune crossbow' }, 'Amethyst arrow: Rune crossbow cannot use it.'],
  [
    'SKIP_RULE',
    { item: 'Crystal helm', rule: 'Crystal armour only adds its bonus with the Bow of Faerdhinen or a crystal bow.' },
    'Crystal helm: Crystal armour only adds its bonus with the Bow of Faerdhinen or a crystal bow.',
  ],
  // 9.4
  [
    'VARIANT_UNCHARGED',
    { item: 'Trident of the swamp', version: 'Uncharged' },
    'Your Trident of the swamp is Uncharged. Make it ready before use.',
  ],
  ['VARIANT_DEGRADED', { item: "Ahrim's robetop", version: '25' }, "Your Ahrim's robetop is degraded (25)."],
  ['WEAPON_NO_AMMO', { weapon: 'Twisted bow', fires: 'arrow' }, 'Twisted bow fires arrows, and none it can use were found in your synced bank.'],
  ['LOW_QTY', { item: 'Ruby bolts (e)', qty: 40 }, 'Only 40 Ruby bolts (e) found in your synced bank.'],
  [
    'AMMO_TIER_UNVERIFIED',
    { ammo: 'Dragon bolts', weapon: 'Rune crossbow' },
    'GearScape has not checked that Rune crossbow can fire Dragon bolts.',
  ],
  // 9.5
  [
    'VARIANT_DEFAULT',
    { filled: 9, listed: 11 },
    "Shown first because it fits your synced bank best: 9 of 11 slots are filled from the wiki's list.",
  ],
  [
    'VARIANT_DEFAULT',
    { filled: 1, listed: 11 },
    "Shown first because it fits your synced bank best: 1 of 11 slots is filled from the wiki's list.",
  ],
  [
    'VARIANT_DEFAULT',
    { filled: 1, listed: 1 },
    "Shown first because it fits your synced bank best: 1 of 1 slot is filled from the wiki's list.",
  ],
  [
    // The table opens because of its weapon, while another table fills more of its lists.
    'VARIANT_DEFAULT',
    { filled: 8, listed: 11, weapon: 'Rune crossbow' },
    "Shown first because Rune crossbow, a weapon the wiki lists for this setup, was found in your synced bank: 8 of 11 slots are filled from the wiki's list.",
  ],
  [
    'VARIANT_DEFAULT',
    { filled: 1, listed: 11, weapon: 'Abyssal whip' },
    "Shown first because Abyssal whip, a weapon the wiki lists for this setup, was found in your synced bank: 1 of 11 slots is filled from the wiki's list.",
  ],
  // What stands above a listed item counts as it, and the sentence says how many do.
  [
    'VARIANT_DEFAULT',
    { filled: 10, listed: 11, higher: 4 },
    "Shown first because it fits your synced bank best: 10 of 11 slots are filled from the wiki's list, 4 of them with something better.",
  ],
  [
    'VARIANT_DEFAULT',
    { filled: 1, listed: 11, higher: 1 },
    "Shown first because it fits your synced bank best: 1 of 11 slots is filled from the wiki's list, with something better.",
  ],
  [
    'VARIANT_DEFAULT',
    { filled: 8, listed: 11, weapon: 'Rune crossbow', higher: 1 },
    "Shown first because Rune crossbow, a weapon the wiki lists for this setup, was found in your synced bank: 8 of 11 slots are filled from the wiki's list, 1 of them with something better.",
  ],
  [
    'VARIANT_PAST',
    { past: 'Ranged (Low Level)', above: 4, of: 11, filled: 9, listed: 11 },
    "Shown first because your synced bank is past the Ranged (Low Level) setup: the wiki's lists place what it holds above 4 of its 11 picks. 9 of 11 slots are filled from the wiki's list here.",
  ],
  [
    'VARIANT_PAST',
    { past: 'Magic (Low level)', above: 3, of: 9, filled: 1, listed: 1, higher: 1 },
    "Shown first because your synced bank is past the Magic (Low level) setup: the wiki's lists place what it holds above 3 of its 9 picks. 1 of 1 slot is filled from the wiki's list here, with something better.",
  ],
  [
    'VARIANT_PAST',
    { past: 'Entry level', above: 3, of: 10, filled: 10, listed: 10, higher: 2 },
    "Shown first because your synced bank is past the Entry level setup: the wiki's lists place what it holds above 3 of its 10 picks. 10 of 10 slots are filled from the wiki's list here, 2 of them with something better.",
  ],
  ['VARIANT_USER', {}, 'You chose this setup last time.'],
  [
    'VARIANT_GENERIC',
    { task: 'Rockslugs' },
    "The wiki has no gear table for Rockslugs. This is the wiki's general Slayer setup.",
  ],
  [
    'VARIANT_REQUIRES',
    { requirement: 'Dragon Slayer II', status: 'unmet' },
    'This setup needs Dragon Slayer II, which your account does not have.',
  ],
  [
    'VARIANT_REQUIRES',
    { requirement: 'Dragon Slayer II', status: 'unknown' },
    'This setup needs Dragon Slayer II. GearScape does not know whether your account has it.',
  ],
  [
    'LABEL_MISMATCH',
    { label: 'a crossbow' },
    'The wiki wrote this setup for a crossbow. None was found in your synced bank.',
  ],
  [
    'LABEL_MISMATCH',
    { label: 'a crossbow', lacks: 'ammo' },
    'The wiki wrote this setup for a crossbow. None with its ammunition was found in your synced bank.',
  ],
  [
    'MULTI_STYLE',
    {},
    'The wiki wrote this setup for switching between styles. Switch items are listed under each slot.',
  ],
  ['ON_TASK', { task: 'Blue Dragons' }, 'You are on a Blue Dragons task, so task-only items are included.'],
  ['ON_TASK_UNKNOWN', {}, 'Your Slayer task is not known, so task-only items are left out.'],
  // Recommended mode picks nothing, so it says nothing of what is included or left out.
  ['ON_TASK', { task: 'Zulrah', mode: 'recommended' }, 'You are on a Zulrah task.'],
  // "an" before a vowel sound.
  ['ON_TASK', { task: 'Abyssal Demons' }, 'You are on an Abyssal Demons task, so task-only items are included.'],
  ['ON_TASK', { task: 'Aviansie', mode: 'recommended' }, 'You are on an Aviansie task.'],
  ['ON_TASK_UNKNOWN', { mode: 'recommended' }, 'Your Slayer task is not known.'],
  ['TASK_ONLY', {}, 'Only fought on a Slayer task, so this setup is for a task.'],
  ['TASK_FOR', { task: 'Dust Devils' }, 'This setup is for a Dust Devils task, so task-only items are included.'],
  ['TASK_FOR', { task: 'Abyssal Demons', mode: 'recommended' }, 'This setup is for an Abyssal Demons task.'],
  // A task the data has nothing for has no name.
  ['TASK_FOR', {}, 'This setup is for a Slayer task, so task-only items are included.'],
  ['TASK_FOR', { mode: 'recommended' }, 'This setup is for a Slayer task.'],
  [
    'WEAR_NOT_CHECKED',
    {},
    'Level and quest requirements for wearing these items are not checked unless a line says so.',
  ],
  ['BANK_AGE', { source: 'exporter', at: NOW - 3 * HOUR }, 'Bank data: Account Data Exporter, 3 h old.'],
  // A file-dated source: the time is when the app last saw the value change, not when the bank was captured.
  ['BANK_AGE', { source: 'questhelper', at: NOW - 3 * HOUR }, 'Bank data: Quest Helper (last logout), last changed 3 h ago.'],
  ['BANK_AGE', { source: 'runelite', at: NOW - 26 * HOUR }, 'Bank data: RuneLite, last changed 1 d ago.'],
  ['BANK_UNKNOWN', {}, 'Your bank is not known. Open your bank once in RuneLite.'],
  [
    'MISSING_REQUIRED',
    { against: 'Banshees', anyOf: ['Slayer helmet (i)', 'Slayer helmet', 'Earmuffs'], strength: 'required' },
    'Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs. None was found in your synced bank.',
  ],
  [
    'MISSING_REQUIRED',
    { against: 'Vorkath', anyOf: ['Anti-dragon shield', 'Dragonfire shield'], strength: 'strong' },
    'Strongly recommended against Vorkath: one of Anti-dragon shield, Dragonfire shield. None was found in your synced bank.',
  ],
  // One name: no "one of", and "It was not found".
  [
    'MISSING_REQUIRED',
    { against: 'Rockslugs', anyOf: ['Bag of salt'], strength: 'required' },
    'Needed against Rockslugs: Bag of salt. It was not found in your synced bank.',
  ],
  [
    'MISSING_REQUIRED',
    { against: 'Cave Horrors', anyOf: ['Witchwood icon'], strength: 'recommended' },
    'Recommended against Cave Horrors: Witchwood icon. It was not found in your synced bank.',
  ],
  // Copies that are held and cannot be used: broken, marked, or ammunition without its weapon.
  [
    'MISSING_REQUIRED',
    { against: 'Turoth', anyOf: ['Amethyst broad bolts', 'Broad bolts', 'Broad arrows'], strength: 'required', held: true },
    'Needed against Turoth: one of Amethyst broad bolts, Broad bolts, Broad arrows. None that can be used was found in your synced bank.',
  ],
  [
    'MISSING_REQUIRED',
    { against: 'Harpie Bug Swarms', anyOf: ['Bug lantern (Lit)'], strength: 'required', held: true },
    'Needed against Harpie Bug Swarms: Bug lantern (Lit). None that can be used was found in your synced bank.',
  ],
  // What the row does not ask of an account that has it.
  [
    'MISSING_REQUIRED',
    {
      against: 'the heat of the Karuulm Slayer Dungeon',
      anyOf: ['Boots of Brimstone', 'Granite boots', 'Boots of stone'],
      strength: 'required',
      unless: 'Elite Kourend & Kebos Diary',
    },
    'Needed against the heat of the Karuulm Slayer Dungeon: one of Boots of Brimstone, Granite boots, Boots of stone.'
      + ' None was found in your synced bank. Not needed with Elite Kourend & Kebos Diary.',
  ],
  // The row with two ways, and a row of strength "strong".
  [
    'MISSING_REQUIRED',
    { against: 'dragonfire', anyOf: ['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield'], strength: 'recommended', immunity: 'dragonfire immunity', withShield: 'an antifire potion' },
    'Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield,'
      + ' or dragonfire immunity (an antifire potion only together with one of these shields). None was found in your synced bank.',
  ],
  [
    'MISSING_REQUIRED',
    { against: 'dragonfire', anyOf: ['Anti-dragon shield'], strength: 'recommended', immunity: 'dragonfire immunity', withShield: 'an antifire potion', held: true },
    'Recommended against dragonfire: Anti-dragon shield, or dragonfire immunity (an antifire potion only together with this shield).'
      + ' None that can be used was found in your synced bank.',
  ],
  [
    'MISSING_REQUIRED',
    { against: 'Cockatrice', anyOf: ['Mirror shield', "V's shield"], strength: 'strong' },
    "Strongly recommended against Cockatrice: one of Mirror shield, V's shield. None was found in your synced bank.",
  ],
  // A set: every piece is asked for.
  [
    'MISSING_REQUIRED',
    { against: 'Lizardman shaman', anyOf: ['Shayzien helm (5)', 'Shayzien body (5)'], strength: 'recommended', all: true },
    'Recommended against Lizardman shaman: all of Shayzien helm (5), Shayzien body (5). Not all of them were found in your synced bank.',
  ],
  ['REQUIRED_NOTE', { against: 'Cave Horrors', anyOf: ['Witchwood icon'], strength: 'recommended', conditional: false }, 'Recommended against Cave Horrors: Witchwood icon.'],
  [
    'REQUIRED_NOTE',
    { against: 'Banshees', anyOf: ['Slayer helmet (i)', 'Slayer helmet', 'Earmuffs'], strength: 'required', conditional: false },
    'Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs.',
  ],
  ['REQUIRED_NOTE', { against: 'Dire gryphon', anyOf: ['Tortugan shield'], strength: 'strong', conditional: false }, 'Strongly recommended against Dire gryphon: Tortugan shield.'],
  // The row with two ways: the shields, or immunity; a potion that is no immunity only with a shield.
  [
    'REQUIRED_NOTE',
    { against: 'dragonfire', anyOf: ['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield'], strength: 'recommended', conditional: false, immunity: 'dragonfire immunity', withShield: 'an antifire potion' },
    'Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield,'
      + ' or dragonfire immunity (an antifire potion only together with one of these shields).',
  ],
  [
    'REQUIRED_NOTE',
    { against: 'dragonfire', anyOf: ['Anti-dragon shield'], strength: 'recommended', conditional: false, immunity: 'dragonfire immunity', withShield: 'an antifire potion' },
    'Recommended against dragonfire: Anti-dragon shield, or dragonfire immunity (an antifire potion only together with this shield).',
  ],
  [
    'REQUIRED_NOTE',
    { against: 'Red dragon', anyOf: ['Anti-dragon shield', 'Dragonfire ward'], strength: 'required', conditional: true, immunity: 'dragonfire immunity' },
    'If you fight Red dragon: one of Anti-dragon shield, Dragonfire ward, or dragonfire immunity is needed.',
  ],
  ['REQUIRED_NOTE', { against: 'Desert Lizard', anyOf: ['Ice cooler'], strength: 'required', conditional: true }, 'If you fight Desert Lizard: Ice cooler is needed.'],
  [
    'REQUIRED_NOTE',
    { against: 'Dire gryphon or Shellbane gryphon', anyOf: ['Tortugan shield'], strength: 'strong', conditional: true },
    'If you fight Dire gryphon or Shellbane gryphon: Tortugan shield is strongly recommended.',
  ],
  [
    'REQUIRED_NOTE',
    { against: 'Wyrms in the Karuulm Slayer Dungeon', anyOf: ['Boots of Brimstone', 'Granite boots', 'Boots of stone'], strength: 'required', conditional: true },
    'If you fight Wyrms in the Karuulm Slayer Dungeon: one of Boots of Brimstone, Granite boots, Boots of stone is needed.',
  ],
  [
    'REQUIRED_NOTE',
    {
      against: 'Lizardman shaman',
      anyOf: ['Shayzien helm (5)', 'Shayzien body (5)', 'Shayzien greaves (5)', 'Shayzien boots (5)', 'Shayzien gloves (5)'],
      strength: 'recommended',
      conditional: true,
      all: true,
    },
    'If you fight Lizardman shaman: all of Shayzien helm (5), Shayzien body (5), Shayzien greaves (5), Shayzien boots (5), Shayzien gloves (5) are recommended.',
  ],
  [
    'REQUIRED_NOTE',
    { against: 'Lizardman shaman', anyOf: ['Shayzien helm (5)', 'Shayzien body (5)'], strength: 'recommended', conditional: false, all: true },
    'Recommended against Lizardman shaman: all of Shayzien helm (5), Shayzien body (5).',
  ],
  [
    'DOES_NOT_STACK',
    { a: 'Salve amulet (ei)', b: 'Slayer helmet (i)' },
    'Salve amulet (ei) and Slayer helmet (i) do not stack. Only one of the two bonuses applies.',
  ],
  ['TASK_ATTRIBUTE', { attr: 'undead' }, 'Every monster on this task is undead.'],
  ['WILDERNESS_TASK', { master: 'Krystilia' }, 'Krystilia assigned this task, so it must be done in the Wilderness.'],
  ['WILDERNESS_ONLY', { why: 'master' }, 'No Slayer master but Krystilia assigns these monsters, and her tasks must be done in the Wilderness.'],
  ['WILDERNESS_ONLY', { why: 'place' }, 'These monsters are found only in the Wilderness.'],
  // The stage 3b part 1 plan, 5.1 (D3): a task whose location names the Wilderness, master not known.
  ['WILDERNESS_TASK', { location: 'Wilderness' }, 'This task is for Wilderness, so it must be done in the Wilderness.'],
  ['CLASS_CANNOT_HARM', { cls: 'melee' }, 'The monsters of this task cannot be harmed with melee.'],
  ['WEAPON_CANNOT_HARM', { item: 'Abyssal whip', against: 'Kurask' }, 'Abyssal whip does not harm Kurask.'],
  [
    'CLASS_CANNOT_HARM',
    { cls: 'melee', except: 'a halberd or a salamander' },
    'The monsters of this task cannot be harmed with melee, except with a halberd or a salamander.',
  ],
  ['CLASS_CANNOT_HARM', { cls: 'ranged' }, 'The monsters of this task cannot be harmed with ranged attacks.'],
  ['CLASS_CANNOT_HARM', { cls: 'magic' }, 'The monsters of this task cannot be harmed with magic.'],
  [
    'SLAYER_UNKNOWN_TASK',
    { name: 'Frost nagua' },
    "GearScape has no data for the task \u201cFrost nagua\u201d. This is the wiki's general Slayer setup.",
  ],
  [
    'CROSSCHECK_MISMATCH',
    {},
    'The wiki page changed while it was being read. Tabs, notes and inventories are missing until the next refresh.',
  ],
  ['PAGE_STALE', { at: Date.UTC(2026, 9, 1, 8, 30) }, 'Wiki page last read 2026-10-01.'],
  // What "From my bank" leaves to the other position of the switch (amendment 16.5).
  ['SHOWN_IN_RECOMMENDED', { what: 'examples' }, 'The wiki\'s example loadouts are shown in “Recommended (wiki)”.'],
  ['SHOWN_IN_RECOMMENDED', { what: 'inventories' }, 'The other inventories on this wiki page are shown in “Recommended (wiki)”.'],
  [
    'SHOWN_IN_RECOMMENDED',
    { what: 'both' },
    'The wiki\'s example loadouts and the other inventories on this wiki page are shown in “Recommended (wiki)”.',
  ],
  // The set alternative plan, 5.7, task 7 (§9.12): a set tab, and the table it is built on.
  [
    'SET_TAB',
    { set: 'Void Knight', base: 'Ranged' },
    'This setup wears the full Void Knight set found in your synced bank. The wiki lists its pieces for the Ranged setup.',
  ],
  [
    'SET_NO_COMPARE',
    { set: 'Void Knight' },
    'GearScape does not calculate damage, so it cannot compare the bonus of the Void Knight set with the items the set replaces, and does not say which is better.',
  ],
  [
    'SET_EFFECT',
    { set: 'Void Knight', effect: '+10% to melee damage and accuracy.' },
    'The wiki on the Void Knight set: +10% to melee damage and accuracy.',
  ],
  [
    'SET_EFFECT',
    { set: 'Karil', item: 'Amulet of the Damned', effect: '25% chance of hitting twice with one attack.' },
    'The wiki on the Karil set with the Amulet of the Damned: 25% chance of hitting twice with one attack.',
  ],
  [
    'SET_CHARGE_FIRST',
    { set: 'crystal armour', items: ['Crystal helm', 'Crystal body'] },
    'The crystal armour set gives its bonus only once these are made ready for use: Crystal helm, Crystal body.',
  ],
  [
    'SET_TASK_HELM',
    { set: 'Void Knight', helmet: 'Slayer helmet (i)', task: 'Zulrah' },
    'On a Zulrah task the Void Knight set takes the head slot, so this setup leaves out the bonus of the Slayer helmet (i) found in your synced bank.',
  ],
  [
    'SET_OFFERED',
    { sets: ['Void Knight'], tabs: ['Ranged · Void Knight'] },
    'The full Void Knight set was found in your synced bank, and the wiki lists its pieces for this setup. The setup “Ranged · Void Knight” under More setups wears it.',
  ],
  [
    'SET_OFFERED',
    { sets: ['Void Knight', 'crystal armour'], tabs: ['Ranged · Void Knight', 'Ranged · Crystal armour'] },
    'The full Void Knight and crystal armour sets were found in your synced bank, and the wiki lists their pieces for this setup. The setups “Ranged · Void Knight” and “Ranged · Crystal armour” under More setups wear them.',
  ],
  [
    'VOID_NOT_LISTED',
    { activity: 'Chambers of Xeric' },
    "The full Void Knight set was found in your synced bank, but none of the wiki's setups for Chambers of Xeric lists it, so GearScape offers no Void setup here.",
  ],
  // The set alternative plan, 5.7, task 8 (§9.12): "Void with switches", every form.
  [
    'SWITCHES_TAB',
    { helm: 'Void mage helm', styles: ['ranged'], grid: 'Zulrah (hybrid)' },
    "This setup wears the Void Knight top, robe and gloves found in your synced bank with the Void mage helm, and carries the switches for ranged of the wiki's inventory “Zulrah (hybrid)” on this page.",
  ],
  [
    'SWITCHES_TAB',
    { helm: 'Void melee helm', styles: ['ranged', 'magic'], grid: 'Learner/Void' },
    "This setup wears the Void Knight top, robe and gloves found in your synced bank with the Void melee helm, and carries the switches for ranged and magic of the wiki's inventory “Learner/Void” on this page.",
  ],
  [
    'SWITCHES_OFFERED',
    { tab: 'Void with switches', styles: ['magic', 'ranged'], grid: 'Zulrah (hybrid)' },
    "The full Void Knight set with the helms for magic and ranged was found in your synced bank. The setup “Void with switches” under More setups wears it and carries the switches of the wiki's inventory “Zulrah (hybrid)”.",
  ],
  [
    'SWITCHES_OVERFLOW',
    { n: 3, m: 3 },
    "The 3 switches GearScape adds take the first slots of the inventory, so 3 items of the wiki's inventory do not fit in its 28 slots. They are listed below the grid.",
  ],
  [
    'SWITCHES_OVERFLOW',
    { n: 1, m: 1 },
    "The 1 switch GearScape adds takes the first slot of the inventory, so 1 item of the wiki's inventory does not fit in its 28 slots. It is listed below the grid.",
  ],
  [
    'SWITCHES_OVERFLOW',
    { n: 3, m: 2, k: 1 },
    "The 3 switches GearScape adds take the first slots of the inventory, so 2 items of the wiki's inventory do not fit in its 28 slots. They are listed below the grid. 1 switch does not fit either and is listed there too.",
  ],
  [
    'SWITCHES_OVERFLOW',
    { n: 3, m: 1, k: 2 },
    "The 3 switches GearScape adds take the first slots of the inventory, so 1 item of the wiki's inventory does not fit in its 28 slots. It is listed below the grid. 2 switches do not fit either and are listed there too.",
  ],
  // No wiki item gave up its slot: the sentence is of the switches alone.
  [
    'SWITCHES_OVERFLOW',
    { n: 2, m: 0, k: 2 },
    "The 2 switches GearScape adds do not fit in the 28 slots of the wiki's inventory and are listed below the grid.",
  ],
  [
    'SWITCHES_OVERFLOW',
    { n: 1, m: 0, k: 1 },
    "The 1 switch GearScape adds does not fit in the 28 slots of the wiki's inventory and is listed below the grid.",
  ],
  [
    'SWITCHES_OVERFLOW',
    { n: 3, m: 0, k: 1 },
    "1 of the 3 switches GearScape adds does not fit in the 28 slots of the wiki's inventory and is listed below the grid.",
  ],
  [
    'SWITCH_MISSING',
    { style: 'ranged', variant: 'Ranged' },
    "No weapon for ranged was found in your synced bank among the wiki's Ranged setup of this page and the inventory it carries, so this setup carries none for ranged.",
  ],
  // 9.6
  ['INV_WIKI', { have: 4, need: 4 }, '4 needed, 4 found in your synced bank.'],
  ['INV_PARTIAL', { have: 0, need: 3 }, '3 needed, only 0 found in your synced bank.'],
  [
    'INV_DOSE',
    { wikiItem: 'Prayer potion(4)', found: 'Prayer potion(3)' },
    'The wiki lists Prayer potion(4). Found in your synced bank as Prayer potion(3).',
  ],
  [
    'INV_SUB_CLASS',
    { wikiItem: 'Anglerfish', chosen: 'Shark', clsText: 'food' },
    'Anglerfish was not found in your synced bank. Shark is the best food found there.',
  ],
  [
    'INV_PLACEHOLDER',
    { clsText: 'any cheap food', chosen: 'Lobster' },
    'The wiki says any cheap food. Lobster was found in your synced bank.',
  ],
  [
    'INV_PLACEHOLDER_NONE',
    { clsText: 'any cheap food' },
    'The wiki says any cheap food. None was found in your synced bank.',
  ],
  ['INV_SWITCH', {}, 'Gear switch from the wiki setup.'],
  [
    'INV_SWITCH_MISSING',
    { item: 'Toxic blowpipe' },
    'Gear switch from the wiki setup. Toxic blowpipe was not found in your synced bank.',
  ],
  // The set alternative plan, 5.7 (task 2), every form: the six kinds of a stand-in, a cell of no
  // class, and the three forms of the ammunition warning.
  [
    'INV_SWITCH_ROLE',
    { wikiItem: 'Blood ancient sceptre', chosen: 'Ancient sceptre', kind: 'cell', slot: 'weapon', cls: 'magic', variant: 'Magic' },
    'Blood ancient sceptre was not found in your synced bank. Ancient sceptre stands in as the magic weapon switch: the wiki lists it beside Blood ancient sceptre for the Magic setup of this page.',
  ],
  [
    'INV_SWITCH_ROLE',
    { wikiItem: 'Scorching bow', chosen: 'Toxic blowpipe', kind: 'listed', slot: 'weapon', cls: 'ranged', variant: 'Ranged' },
    'Scorching bow was not found in your synced bank. Toxic blowpipe stands in as the ranged weapon switch: the Ranged setup of this page wears it from your synced bank, and the wiki lists it there.',
  ],
  [
    'INV_SWITCH_ROLE',
    { wikiItem: 'Zaryte crossbow', chosen: 'Armadyl crossbow', kind: 'row', slot: 'weapon', cls: 'ranged', variant: 'Ranged' },
    'Zaryte crossbow was not found in your synced bank. Armadyl crossbow stands in as the ranged weapon switch: the wiki lists it for the Ranged setup of this page.',
  ],
  [
    'INV_SWITCH_ROLE',
    { wikiItem: "Ava's assembler", chosen: "Ava's accumulator", kind: 'fill', slot: 'cape', cls: 'ranged', variant: 'Ranged' },
    "Ava's assembler was not found in your synced bank. Ava's accumulator stands in as the ranged cape switch: the Ranged setup of this page wears it from your synced bank, though the wiki does not list it there.",
  ],
  [
    'INV_SWITCH_ROLE',
    { wikiItem: 'Burning claws', chosen: 'Dragon claws', kind: 'special', variant: 'Melee - No defence reduction' },
    'Burning claws was not found in your synced bank. Dragon claws stands in as the special-attack weapon: the wiki lists it for the Melee - No defence reduction setup of this page.',
  ],
  [
    'INV_SWITCH_ROLE',
    { wikiItem: 'Burning claws', chosen: 'Dragon claws', kind: 'carried', variant: 'Melee - No defence reduction' },
    'Burning claws was not found in your synced bank. Dragon claws stands in as the special-attack weapon: this setup carries it, and the wiki lists it for the Melee - No defence reduction setup of this page.',
  ],
  // An item of no class: "{cls} " is left out.
  [
    'INV_SWITCH_ROLE',
    { wikiItem: 'Spectral spirit shield', chosen: 'Elysian spirit shield', kind: 'listed', slot: 'shield', variant: 'Melee' },
    'Spectral spirit shield was not found in your synced bank. Elysian spirit shield stands in as the shield switch: the Melee setup of this page wears it from your synced bank, and the wiki lists it there.',
  ],
  // The further kinds of the no-blank-cells work, and its four codes in every form.
  [
    'INV_SWITCH_ROLE',
    { wikiItem: 'Masori body (f)', chosen: 'Masori body', kind: 'version', slot: 'body', cls: 'ranged' },
    'Masori body (f) was not found in your synced bank. Masori body stands in as the ranged body switch: it is a version of the same item, and may do less.',
  ],
  [
    'INV_SWITCH_ROLE',
    { wikiItem: 'Ancestral hat', chosen: "Ahrim's hood", kind: 'page', slot: 'head', cls: 'magic', variant: 'Magic' },
    "Ancestral hat was not found in your synced bank. Ahrim's hood stands in as the magic helm switch: the Magic setup of this page wears it from your synced bank.",
  ],
  [
    'INV_SWITCH_ROLE',
    { wikiItem: 'Ancestral hat', chosen: "Ahrim's hood", kind: 'bank', slot: 'head', cls: 'magic' },
    "Ancestral hat was not found in your synced bank. Ahrim's hood stands in as the magic helm switch: it is the best one found in your synced bank, by GearScape's estimate.",
  ],
  [
    'INV_SWITCH_ROLE',
    { wikiItem: 'Bandos godsword', chosen: 'Dragon dagger(p++)', kind: 'anySpecial' },
    "Bandos godsword was not found in your synced bank. Dragon dagger(p++) stands in as the special-attack weapon: the wiki's gear tables list it as a special-attack weapon for other fights.",
  ],
  ['INV_COVERED', { wikiItem: 'Abyssal whip', by: 'Abyssal whip', how: 'worn' }, 'This setup wears Abyssal whip.'],
  ['INV_COVERED', { wikiItem: 'Scorching bow', by: 'Twisted bow', how: 'worn' }, 'This setup wears Twisted bow, which does the job of Scorching bow.'],
  ['INV_COVERED', { wikiItem: 'Zaryte crossbow', by: 'Toxic blowpipe', how: 'grid' }, 'Toxic blowpipe is packed already and does the job of Zaryte crossbow.'],
  [
    'INV_SWITCH_SWAP',
    { worn: 'Twisted bow', chosen: 'Trident of the Seas', slot: 'weapon', style: 'magic', variant: 'Magic' },
    'This setup wears Twisted bow, so the slot carries your magic weapon instead: Trident of the Seas, which the Magic setup of this page wears from your synced bank.',
  ],
  [
    'INV_SWITCH_SWAP',
    { worn: 'Twisted bow', chosen: 'Amulet of torture', slot: 'neck', style: 'melee', variant: 'Tribrid', instead: 'Amulet of fury', lists: 40, shared: 41, as: 'Amulet of torture (or)' },
    "This setup wears Twisted bow, so the slot carries your melee amulet instead: Amulet of torture. The Tribrid setup of this page wears Amulet of fury from your synced bank; for melee alone Amulet of torture goes before it: it counts as the wiki's Amulet of torture (or), which the wiki places higher in 40 of the 41 lists that name both.",
  ],
  [
    'INV_SWITCH_SWAP',
    { worn: 'Twisted bow', chosen: 'Masori body', slot: 'body', style: 'ranged', variant: 'Tribrid', instead: "Karil's leathertop", lists: 9, shared: 9, like: 'Masori body (f)' },
    "This setup wears Twisted bow, so the slot carries your ranged body instead: Masori body. The Tribrid setup of this page wears Karil's leathertop from your synced bank; for ranged alone Masori body goes before it: it hits as hard as Masori body (f), which the wiki places higher in 9 of the 9 lists that name both.",
  ],
  [
    'INV_SWITCH_SWAP',
    { worn: 'Twisted bow', chosen: 'Occult necklace', slot: 'neck', style: 'magic', variant: 'Tribrid', instead: 'Amulet of fury', metric: 'magic damage', value: 10, than: 0 },
    'This setup wears Twisted bow, so the slot carries your magic amulet instead: Occult necklace. The Tribrid setup of this page wears Amulet of fury from your synced bank; for magic alone Occult necklace goes before it: its magic damage is higher (10%, against 0%), and nothing else that counts here is lower.',
  ],
  [
    'INV_SWITCH_BETTER',
    { wikiItem: 'Mystic robe bottom', chosen: 'Virtus robe bottom', basis: 'order', slot: 'legs', cls: 'magic', lists: 30, shared: 31 },
    'The wiki packs Mystic robe bottom, and your Virtus robe bottom goes in its place as the magic legs switch: the wiki places it higher in 30 of the 31 lists that name both.',
  ],
  [
    'INV_SWITCH_BETTER',
    { wikiItem: 'Masori body', chosen: 'Masori body', basis: 'order', slot: 'body', cls: 'ranged', lists: 20, shared: 20, as: 'Masori body (f)' },
    "The wiki packs Masori body, and your Masori body goes in its place as the ranged body switch: it counts as the wiki's Masori body (f), which the wiki places higher in 20 of the 20 lists that name both.",
  ],
  [
    'INV_SWITCH_BETTER',
    { wikiItem: 'Ancestral robe bottom', chosen: 'Virtus robe bottom', basis: 'order', slot: 'legs', cls: 'magic', lists: 5, shared: 5, like: 'Ancestral robe bottom' },
    'The wiki packs Ancestral robe bottom, and your Virtus robe bottom goes in its place as the magic legs switch: it hits as hard as Ancestral robe bottom, which the wiki places higher in 5 of the 5 lists that name both.',
  ],
  [
    'INV_SWITCH_BETTER',
    { wikiItem: 'Mystic robe bottom', chosen: "Ahrim's robeskirt", basis: 'bonus', slot: 'legs', cls: 'magic', metric: 'magic attack', value: 33, than: 20 },
    "The wiki packs Mystic robe bottom, and your Ahrim's robeskirt goes in its place as the magic legs switch: its magic attack is higher (33, against 20), and nothing else that counts here is lower.",
  ],
  [
    'INV_SWITCH_BETTER',
    { wikiItem: 'Dragon dagger', chosen: 'Dragon claws', basis: 'special', use: 'damage', lists: 43, shared: 43 },
    "The wiki packs Dragon dagger, and your Dragon claws goes in its place as the special-attack weapon: its special attack hits hard as well, and the wiki's special-attack lists place it higher in 43 of the 43 that name both.",
  ],
  [
    'INV_SUB_SHORT',
    { wikiItem: 'Anglerfish', chosen: 'Shark', clsText: 'food', have: 2, need: 12 },
    'Only 2 of 12 Anglerfish were found in your synced bank. Shark is the best food left there.',
  ],
  ['INV_SUB_SHORT', { wikiItem: 'Anglerfish', chosen: 'Shark', clsText: 'food' }, 'Anglerfish was not found in your synced bank. Shark is the best food left there.'],
  ['INV_SPARE', { wikiItem: 'Scorching bow', chosen: 'Shark', why: 'worn', by: 'Twisted bow' }, 'This setup wears Twisted bow, which does the job of Scorching bow. The free slot holds more healing: Shark.'],
  ['INV_SPARE', { wikiItem: 'Zaryte crossbow', chosen: 'Shark', why: 'grid', by: 'Toxic blowpipe' }, 'Toxic blowpipe is packed already and does the job of Zaryte crossbow. The free slot holds more healing: Shark.'],
  ['INV_SPARE', { wikiItem: 'Purple sweets', chosen: 'Shark', why: 'short', have: 3, need: 10 }, 'The wiki packs 10 Purple sweets, and 3 were found in your synced bank. The free slot holds more healing: Shark.'],
  ['INV_SPARE', { wikiItem: 'Guthix rest', chosen: 'Shark', why: 'none' }, 'Guthix rest was not found in your synced bank, and GearScape knows no stand-in for it there. The free slot holds more healing: Shark.'],
  [
    'INV_SPARE',
    { wikiItem: 'Dwarven rock cake (cool)', chosen: 'Shark', why: 'unmatched' },
    'The wiki lists \u201cDwarven rock cake (cool)\u201d, which GearScape could not match to an item. The free slot holds more healing: Shark.',
  ],
  // The set alternative plan, 5.7 (task 8): a switch GearScape adds, by its part.
  [
    'INV_SWITCH_STYLE',
    { item: 'Armadyl crossbow', part: 'weapon', style: 'ranged', variant: 'Ranged' },
    "Armadyl crossbow: the switch for ranged, the weapon the Ranged setup of this page wears from your synced bank. The wiki's inventory has no ranged weapon.",
  ],
  [
    'INV_SWITCH_STYLE',
    { item: 'Ruby dragon bolts (e)', part: 'ammo', style: 'ranged', variant: 'Ranged', weapon: 'Armadyl crossbow' },
    'Ruby dragon bolts (e): the switch for ranged, the ammunition Armadyl crossbow fires in the Ranged setup of this page.',
  ],
  [
    'INV_SWITCH_STYLE',
    { item: 'Twisted buckler', part: 'shield', style: 'ranged', variant: 'Ranged', weapon: 'Armadyl crossbow' },
    'Twisted buckler: the switch for ranged, the shield the Ranged setup of this page wears with Armadyl crossbow.',
  ],
  [
    'INV_SWITCH_AMMO',
    { chosen: 'Rune crossbow', wikiItem: 'Scorching bow', fires: 'bolt', wikiFires: 'arrow' },
    'Rune crossbow fires bolts, where Scorching bow fires arrows: bring bolts for this switch.',
  ],
  [
    'INV_SWITCH_AMMO',
    { chosen: 'Heavy ballista', wikiItem: 'Toxic blowpipe', fires: 'javelin' },
    'Heavy ballista fires javelins, which Toxic blowpipe does not: bring javelins for this switch.',
  ],
  [
    'INV_SWITCH_AMMO',
    { chosen: 'Toxic blowpipe', wikiItem: 'Twisted bow', wikiFires: 'arrow' },
    'Toxic blowpipe takes no ammunition in the ammunition slot, where Twisted bow fires arrows.',
  ],
  ['INV_SWITCH_NO_AMMO', { chosen: 'Twisted bow', fires: 'arrow' }, 'Twisted bow fires arrows, and none it can use were found in your synced bank.'],
  ['INV_SWITCH_AMMO', { chosen: 'Armadyl crossbow', wikiItem: 'Zaryte crossbow', fires: 'bolt', wikiFires: 'bolt' }, 'Armadyl crossbow fires bolts, and the inventory has no free slot for them: bring bolts for this switch.'],
  ['INV_SWITCH_FIRES', { weapon: 'Rune crossbow', chosen: 'Ruby bolts (e)' }, 'Rune crossbow stands in here and fires Ruby bolts (e), which was found in your synced bank.'],
  ['INV_SWITCH_JOB', { wikiItem: 'Dragon pickaxe', chosen: 'Rune pickaxe' }, 'Dragon pickaxe was not found in your synced bank. Rune pickaxe does the same job.'],
  ['INV_VENOM_TO_POISON', { chosen: 'Antidote++' }, 'One dose of Antidote++ turns venom into poison, and a second dose cures that.'],
  ['INV_REQUIRED', { against: 'Rockslugs' }, 'Needed for Rockslugs.'],
  ['INV_AUTOFINISH', { against: 'Rockslugs' }, 'Your account has the auto-finish unlock for Rockslugs.'],
  [
    'INV_RUNES',
    { runes: ['Death rune', 'Blood rune', 'Water rune'] },
    'Runes the wiki puts in the rune pouch: Death rune, Blood rune, Water rune.',
  ],
  [
    'INV_MISSING',
    { item: 'Shark', price: 1250000 },
    'Shark was not found in your synced bank. Grand Exchange price: about 1.25M.',
  ],
  ['INV_MISSING', { item: 'Shark' }, 'Shark was not found in your synced bank.'],
  [
    'INV_NEEDS_SHIELD',
    { chosen: 'Antifire potion(4)' },
    'Antifire potion(4) gives full dragonfire protection only together with an anti-dragon shield or dragonfire shield.',
  ],
  [
    'INV_UNRESOLVED',
    { raw: 'Thralls runes' },
    'The wiki lists \u201cThralls runes\u201d. GearScape could not match it to an item.',
  ],
  ['INV_GENERIC', {}, "GearScape's default list. It is not from the wiki."],
  ['INV_CLASS_FOUND', { chosen: 'Shark', clsText: 'food', have: 200 }, 'Shark is the best food found in your synced bank (200).'],
  ['INV_CLASS_FOUND', { chosen: 'Lobster', clsText: 'food', have: 1204 }, 'Lobster is the best food found in your synced bank (1,204).'],
  ['INV_CLASS_NONE', { clsText: 'prayer restore' }, 'No prayer restore was found in your synced bank.'],
  // The folded line under an inventory of "From my bank" (amendment 10.6).
  ['INV_NOT_FOUND', { n: 7 }, "7 items from the wiki's inventory were not found in your synced bank."],
  ['INV_NOT_FOUND', { n: 1 }, "1 item from the wiki's inventory was not found in your synced bank."],
  ['INV_NOT_FOUND', { n: 2, bring: true }, '2 items the wiki says to bring were not found in your synced bank.'],
  ['INV_NOT_FOUND', { n: 1, bring: true }, '1 item the wiki says to bring was not found in your synced bank.'],
  // The full trip: the line above the grid, and the card of a slot.
  ['TRIP_FILLED', { n: 18, items: ['3 Super restore', '15 Dark crab'] }, '18 free slots filled from your bank: 3 Super restore, 15 Dark crab.'],
  ['TRIP_FILLED', { n: 1, items: ['1 Shark'] }, '1 free slot filled from your bank: 1 Shark.'],
  ['TRIP_FILLED', { n: 2, items: ['1 Super restore', '1 Teleport to house (tablet)'], replaced: true }, '2 slots filled from your bank: 1 Super restore, 1 Teleport to house (tablet).'],
  ['TRIP_EMPTY', { n: 4 }, 'Your synced bank has no more food or prayer restores, so 4 slots stay free.'],
  ['TRIP_EMPTY', { n: 1 }, 'Your synced bank has no more food or prayer restores, so 1 slot stays free.'],
  ['TRIP_EMPTY', { n: 28, none: true }, 'Your synced bank has no food or prayer restores, so 28 slots stay free.'],
  ['TRIP_EMPTY', { n: 16, food: true }, 'Your synced bank has no more food, so 16 slots stay free.'],
  ['TRIP_EMPTY', { n: 19, food: true, none: true }, 'Your synced bank has no food, so 19 slots stay free.'],
  ['TRIP_METHOD', { item: 'Zamorak brew' }, 'This method needs Zamorak brew, which was not found in your synced bank.'],
  ['TRIP_LIMIT', { item: 'Dragon claws', limit: 100000 }, 'Dragon claws costs more than 100K to lose, so it stays in the bank.'],
  ['TRIP_NO_WIKI', {}, 'The wiki gives no inventory for this setup.'],
  ['TRIP_NO_WIKI', { borrowed: true }, 'The wiki gives no inventory for this setup. This one is from the same page.'],
  ['TRIP_RUNES', {}, 'Bring the runes for your spell.'],
  ['TRIP_RUNES', { pouch: true }, 'Fill the rune pouch with the runes for your spell.'],
  ['TRIP_SLOT', { what: 'food', why: 'free' }, 'The wiki leaves this slot free. Food from your synced bank.'],
  ['TRIP_SLOT', { what: 'restore', why: 'stand', item: 'Zamorak brew' }, 'A stand-in for Zamorak brew fills two slots at most. A prayer restore from your synced bank.'],
  ['TRIP_SLOT', { what: 'boost', why: 'method', item: 'Zamorak brew' }, 'This method needs Zamorak brew, which was not found in your synced bank. A boost from your synced bank.'],
  ['TRIP_SLOT', { what: 'out', why: 'none', item: 'Dragon warhammer' }, 'Dragon warhammer was not found in your synced bank. A way out from your synced bank.'],
  ['TRIP_SLOT', { what: 'required', why: 'packed', against: 'gargoyles' }, 'The wiki gives no inventory for this setup. Needed for gargoyles.'],
  ['TRIP_SLOT', { what: 'special', why: 'free' }, 'The wiki leaves this slot free. The special-attack weapon of this setup, from your synced bank.'],
  ['TRIP_SLOT', { what: 'protection', why: 'free' }, 'The wiki leaves this slot free. Protection from your synced bank.'],
  ['TRIP_SLOT', { what: 'runes', why: 'packed' }, 'The wiki gives no inventory for this setup. For the runes of your spell, from your synced bank.'],
  // The line of the full list for an item the trip packs in several slots: what they hold.
  ['TRIP_SLOT', { what: 'food' }, 'Food from your synced bank.'],
  ['TRIP_SLOT', { what: 'required', against: 'Gargoyles' }, 'Needed for Gargoyles.'],
  ['TRIP_SLOT', { what: 'food', why: 'done', item: 'Toxic blowpipe', by: 'Twisted bow', how: 'worn' }, 'This setup wears Twisted bow, which does the job of Toxic blowpipe. Food from your synced bank.'],
  ['TRIP_SLOT', { what: 'restore', why: 'done', item: 'Ferocious gloves', by: 'Ferocious gloves', how: 'worn' }, 'This setup wears Ferocious gloves. A prayer restore from your synced bank.'],
  ['TRIP_SLOT', { what: 'food', why: 'done', item: 'Rune pouch', by: 'Divine rune pouch', how: 'grid' }, 'Divine rune pouch is packed already and does the job of Rune pouch. Food from your synced bank.'],
  ['TRIP_SLOT', { what: 'food', why: 'done', item: 'Toxic blowpipe' }, 'The job of Toxic blowpipe is done already. Food from your synced bank.'],
  ['TRIP_SLOT', { what: 'restore', why: 'short', item: 'Saradomin brew' }, 'Your synced bank holds no more Saradomin brew. A prayer restore from your synced bank.'],
  ['TRIP_SLOT', { what: 'food', why: 'unmatched', item: 'Dwarven rock cake (cool)' }, 'The wiki lists \u201cDwarven rock cake (cool)\u201d, which GearScape could not match to an item. Food from your synced bank.'],
  // 9.7
  ['REQ_MET', { text: 'Dragon Slayer II' }, 'Met: Dragon Slayer II.'],
  ['REQ_MISSING', { text: 'Dragon Slayer II' }, 'Missing: Dragon Slayer II.'],
  ['REQ_MISSING', { text: 'Slayer 85', have: 77 }, 'Missing: Slayer 85. You have 77.'],
  [
    'REQ_NOT_FOUND',
    { text: 'Hammer or Dragon warhammer or Elder maul' },
    'Hammer or Dragon warhammer or Elder maul: not found in your synced bank.',
  ],
  ['REQ_UNKNOWN', { text: 'Hammer or Dragon warhammer' }, 'Not known: Hammer or Dragon warhammer.'],
  ['STAT_OK', { n: 5 }, "All 5 levels the wiki's ladder recommends are met."],
  ['STAT_OK', { n: 2 }, "All 2 levels the wiki's ladder recommends are met."],
  ['STAT_OK', { n: 1 }, "The 1 level the wiki's ladder recommends is met."],
  ['STAT_SHORT', { skill: 'Ranged', have: 70, recommended: 85 }, "Ranged 70; the wiki's ladder recommends 85."],
  [
    'GEAR_OK',
    { filled: 9, listed: 11, weapon: 'Rune crossbow', row: 3 },
    "9 of 11 slots filled from the wiki's list, including the weapon (Rune crossbow, wiki choice 3).",
  ],
  [
    'GEAR_OK',
    { filled: 9, listed: 11, weapon: 'Rune crossbow', row: 3, higher: 4 },
    "9 of 11 slots filled from the wiki's list, including the weapon (Rune crossbow, wiki choice 3), and 4 of them with something better.",
  ],
  [
    'GEAR_OK',
    { filled: 1, listed: 1, weapon: 'Rune crossbow', row: 1 },
    "1 of 1 slot filled from the wiki's list, including the weapon (Rune crossbow, wiki choice 1).",
  ],
  [
    'GEAR_GAP',
    { variant: 'Ranged (crossbow)' },
    "None of the wiki's weapons for Ranged (crossbow) was found in your synced bank.",
  ],
  [
    'SUPPLY_MISSING',
    { clsText: 'antifire potions' },
    "The wiki's inventory has antifire potions. None was found in your synced bank.",
  ],
  ['EXPERIENCE', { kc: 212, pb: 139.2 }, 'Kill count 212. Best time 2:19.2.'],
  ['EXPERIENCE', { kc: 1204 }, 'Kill count 1,204.'],
  ['EXPERIENCE_NONE', {}, 'No kills recorded.'],
  ['CA_PROGRESS', { done: 4, total: 11 }, 'Combat Achievements here: 4 of 11.'],
  [
    'GP_GUIDE',
    { gp: 3400000, page: 'Money making guide/Killing Vorkath' },
    "Wiki guide rate: 3.4M gp per hour with the guide's own setup.",
  ],
  // 9.8
  ['SLAYER_TASK_CHANGED', { amount: 140, task: 'Abyssal demons' }, 'New Slayer task: 140 Abyssal demons.'],
  // A task whose amount is not known is announced without one, never as 0.
  ['SLAYER_TASK_CHANGED', { task: 'Abyssal demons' }, 'New Slayer task: Abyssal demons.'],
  ['SLAYER_TASK_DONE', { task: 'Abyssal demons' }, 'Slayer task finished: Abyssal demons.'],
  ['SLAYER_LAG', {}, 'Without the Account Data Exporter plugin a new task can show up to five minutes late.'],
  ['KIT_TOOL_NEXT', { tool: 'Dragon pickaxe', level: 61, have: 55 }, 'Next: Dragon pickaxe at level 61. You have 55.'],
  ['KIT_ITEM', { item: 'Varrock armour 4', found: true }, 'Varrock armour 4: found in your synced bank.'],
  ['KIT_ITEM', { item: 'Varrock armour 4', found: false }, 'Varrock armour 4: not found in your synced bank.'],
  // The stage 3b part 2 plan, section 7.
  ['SKILL_TOOL', { kind: 'pickaxe', skill: 'Mining', level: 41 }, 'The fastest pickaxe found in your synced bank that your Mining level allows (level 41).'],
  ['SKILL_TOOL', { kind: 'harpoon', skill: 'Fishing', level: 61, best: true }, 'The best harpoon found in your synced bank that your Fishing level allows (level 61).'],
  ['SKILL_TOOL', { kind: 'harpoon', skill: 'Fishing', best: true }, 'The best harpoon found in your synced bank for Fishing.'],
  ['SKILL_TOOL', { kind: 'axe', skill: 'Woodcutting', level: 61, unknown: 'Woodcutting 61' }, 'The fastest axe found in your synced bank. It needs Woodcutting 61, and whether you have that is not known.'],
  [
    'SKILL_OUTFIT',
    { set: 'Prospector kit', skill: 'Mining', found: 2, total: 4 },
    'Part of the Prospector kit, which the wiki lists for Mining. 2 of 4 pieces found in your synced bank.',
  ],
  ['SKILL_ITEM', { skill: 'Cooking', says: 'Food never burns while you wear it.' }, 'The wiki lists it for Cooking: Food never burns while you wear it.'],
  ['SKILL_WEIGHT', { skill: 'Mining' }, 'Nothing found in your synced bank helps Mining in this slot. Worn to save run energy.'],
  ['SKILL_WEIGHT', { skill: 'Mining', here: true }, 'Nothing found for this slot in your synced bank helps here. Worn to save run energy.'],
  ['SKILL_WARM', { count: 4 }, 'The wiki says to wear 4 warm items here.'],
  ['SKILL_WARM', { count: 4, other: 'Graceful hood' }, 'The wiki says to wear 4 warm items here. This one takes the place of the Graceful hood.'],
  ['SKILL_WARM', { count: 4, set: 'Pyromancer outfit' }, 'The wiki says to wear 4 warm items here, and prefers the Pyromancer outfit.'],
  ['SKILL_SWAP', { item: "Amy's saw (off-hand)", held: "Amy's saw" }, 'Use "Swap" on your Amy\'s saw to turn it into the Amy\'s saw (off-hand).'],
  ['SKILL_ENERGY', {}, 'Carried to restore run energy.'],
  ['SKILL_NONE', { skill: 'Sailing' }, "The wiki's list of skilling equipment has nothing for Sailing."],
  ['SKILL_PACK', { place: 'Blast mine' }, 'The wiki has no inventory for Blast mine. GearScape packs what the wiki says to bring.'],
  [
    'SKILL_GOODS',
    { wikiItem: 'Superior dragon bones', chosen: 'Dragon bones', noun: 'bones' },
    'Superior dragon bones was not found in your synced bank. Of the bones found there, Dragon bones give the most experience.',
  ],
  [
    'SKILL_GOODS',
    { wikiItem: 'Superior dragon bones', chosen: 'Dragon bones', noun: 'bones', left: true, have: 3, need: 517 },
    'Only 3 of 517 Superior dragon bones were found in your synced bank. Of the bones left there, Dragon bones give the most experience.',
  ],
  ['SKILL_NO_TABLE', { place: 'Blast mine', skill: 'Mining' }, 'The wiki page has no gear table for Blast mine now. Use the general Mining setup instead.'],
  [
    'SKILL_TABLE',
    { skill: 'Mining', steps: ['tool', 'outfit', 'single items', 'Graceful'] },
    "The wiki lists these items for Mining but does not rank them. GearScape's order: tool, outfit, single items, then Graceful.",
  ],
  ['SKILL_TABLE', { skill: 'Prayer' }, 'The wiki lists these items for Prayer but does not rank them.'],
  ['SKILL_TABLE', { skill: 'Smithing', steps: ['outfit', 'single items'] }, "The wiki lists these items for Smithing but does not rank them. GearScape's order: outfit, then single items."],
  ['SKILL_GOAL', { skill: 'Mining', level: 75, goal: 'Song of the Elves' }, 'Mining 75 is the last level missing for Song of the Elves.'],
  ['SKILL_GOAL', { skill: 'Mining', level: 75, goal: 'Song of the Elves', more: 1 }, 'Mining 75 is the last level missing for Song of the Elves and 1 more step.'],
  ['SKILL_GOAL', { skill: 'Mining', level: 75, goal: 'Song of the Elves', more: 2 }, 'Mining 75 is the last level missing for Song of the Elves and 2 more steps.'],
  ['SKILL_NOT_FOUND', { skill: 'Cooking' }, 'Nothing you can use for Cooking was found in your synced bank.'],
  ['SKILL_HOUSE', {}, 'An outfit in the costume room of your player-owned house is not part of the sync.'],
  [
    'TOOL_CARRY',
    { skill: 'Attack', level: 40, have: 30 },
    'Carried: wielding it needs 40 Attack and you have 30. The wiki says it also works from the inventory.',
  ],
  // A tool that is no weapon.
  ['TOOL_CARRY', {}, 'Carried: it cannot be wielded, and works from the inventory.'],
  ['TOOL_CARRY', { shield: 'Bruma torch (off-hand)' }, 'Carried: it takes both hands, and the Bruma torch (off-hand) is worn. The wiki says it also works from the inventory.'],
  ['TOOL_CARRY', { worn: 'Steam battlestaff' }, 'Carried: the Steam battlestaff takes the weapon slot. The wiki says it also works from the inventory.'],
  ['TOOL_BETTER', { tool: 'Rune pickaxe', level: 41 }, 'Usable at your level and not found in your synced bank: Rune pickaxe (level 41).'],
  ['TOOL_BETTER', { tool: 'Rune pickaxe', level: 41, price: 18650 }, 'Usable at your level and not found in your synced bank: Rune pickaxe (level 41). About 18.7K.'],
  ['INV_FREE', { n: 27, product: 'ore' }, '27 slots are left free for ore.'],
  ['INV_FREE', { n: 1, product: 'fish' }, '1 slot is left free for fish.'],
  // 9.9 Getting there: the sentences of section 5.3 of the Getting there plan, typed from it.
  ['ROUTE_SUGGESTED', { before: 0 }, 'The wiki lists this way first, and your account can use it.'],
  [
    'ROUTE_SUGGESTED',
    { before: 1 },
    "The first way on the wiki's list that your account can use. The way listed before it is not known to be open to your account.",
  ],
  [
    'ROUTE_SUGGESTED',
    { before: 2 },
    "The first way on the wiki's list that your account can use. The 2 ways listed before it are not known to be open to your account.",
  ],
  // Review of 2026-10-15 after Q1, finding 3: the way's words hold a requirement GearScape does not read.
  [
    'ROUTE_SUGGESTED',
    { before: 0, unread: true },
    "The wiki lists this way first, and your account can use it as far as GearScape checks it. The wiki's words below name a requirement GearScape does not check.",
  ],
  [
    'ROUTE_SUGGESTED',
    { before: 1, unread: true },
    "The first way on the wiki's list that your account can use as far as GearScape checks it. The way listed before it is not known to be open to your account. The wiki's words below name a requirement GearScape does not check.",
  ],
  ['ROUTE_NONE_OPEN', {}, 'No way the wiki lists is known to be open to your account.'],
  ['ROUTE_NONE_CHECKED', {}, 'GearScape has not yet checked what the ways the wiki lists here need, so it suggests none.'],
  ['ROUTE_LOCKED', { n: 1 }, '1 more way needs an unlock.'],
  ['ROUTE_LOCKED', { n: 2 }, '2 more ways need unlocks.'],
  ['ROUTE_NOT_CHECKED', {}, 'GearScape does not know what this way uses, so it is not checked.'],
  ['ROUTE_NOT_VALIDATED', { method: 'Barrows Teleport' }, 'GearScape has not checked what Barrows Teleport needs against the wiki.'],
  [
    'ROUTE_NO_DESTINATION',
    { method: 'Spirit tree' },
    'GearScape cannot tell which destination of Spirit tree this way uses, so it is not checked.',
  ],
  [
    'ROUTE_UNKNOWN_DESTINATION',
    { method: 'Minigame Teleport', place: 'Barbarian Assault' },
    'GearScape does not know Barbarian Assault as a destination of Minigame Teleport, so this way is not checked.',
  ],
  [
    'ROUTE_OTHER_SPELLING',
    { method: 'Kharyrll Teleport', link: 'Kharyrll teleport' },
    'The wiki links Kharyrll teleport here; GearScape has not checked that it is the page of Kharyrll Teleport, so this way is not checked.',
  ],
  [
    'ROUTE_ONLY_CONNECTORS',
    { methods: ['Wilderness obelisk', 'Charter ship'] },
    'This way names only Wilderness obelisk, Charter ship, which need nothing; GearScape cannot tell what the rest of the way needs, so it is not checked.',
  ],
  ['ROUTE_CONDITION_NOT_READ', {}, 'GearScape cannot read the condition this way begins with, so it is not checked.'],
  ['ROUTE_RUNES', {}, 'Runes are not checked.'],
  ['ROUTE_MARKED', { text: 'A jewellery box in your house' }, 'A jewellery box in your house: you said you have this.'],
  ['ROUTE_WIKI', { text: 'Using the fairy ring code BKR and running south-east.' }, 'Using the fairy ring code BKR and running south-east.'],
  ['ROUTE_NO_SECTION', { page: 'Test Cave' }, 'The wiki page Test Cave has no section about getting there.'],
  ['ROUTE_PAGE_NOT_HELD', { page: 'Vorkath/Strategies' }, 'GearScape does not hold the text of the wiki page Vorkath/Strategies.'],
  ['ROUTE_NO_PAGE', { place: 'Wilderness (Level 31-35)' }, 'GearScape reads no wiki page about getting to Wilderness (Level 31-35).'],
  ['ROUTE_NOT_READ', { page: 'Wilderness' }, 'GearScape cannot read the ways on the wiki page Wilderness.'],
  // The catalogue joins the methods of ROUTE_HINT itself, step after step.
  [
    'ROUTE_HINT',
    { methods: ['Ring of shadows to the Stranglewood'], place: 'Stranglewood' },
    'Suggested way to Stranglewood: Ring of shadows to the Stranglewood.',
  ],
  [
    'ROUTE_HINT',
    { methods: ["Xeric's talisman to Xeric's Honour", 'Mountain Guide', 'Fairy ring BLS'], place: 'Test Dungeon' },
    "Suggested way to Test Dungeon: Xeric's talisman to Xeric's Honour, then Mountain Guide, then Fairy ring BLS.",
  ],
  [
    'PLACE_ASSIGNED',
    { area: 'Taverley Dungeon', master: 'Konar quo Maten' },
    'Konar quo Maten assigned this task to Taverley Dungeon. Kills elsewhere do not count.',
  ],
  ['PLACE_ASSIGNED', { area: 'Taverley Dungeon' }, 'This task was assigned to Taverley Dungeon. Kills elsewhere do not count.'],
  ['PLACE_ELSEWHERE', { n: 1, area: 'Taverley Dungeon' }, '1 more place the wiki lists for this task. Only kills in Taverley Dungeon count.'],
  ['PLACE_ELSEWHERE', { n: 4, area: 'Taverley Dungeon' }, '4 more places the wiki lists for this task. Only kills in Taverley Dungeon count.'],
  ['PLACE_LOCKED', { n: 1 }, '1 more place needs an unlock.'],
  ['PLACE_LOCKED', { n: 3 }, '3 more places need unlocks.'],
  ['PLACE_NOTE', { text: 'Requires level 70 Agility for a shortcut or a dusty key' }, 'Requires level 70 Agility for a shortcut or a dusty key'],
  ['PLACE_TASK_WIDE', { monster: 'Cockathrice' }, 'The wiki lists these places for the whole task, not for Cockathrice alone.'],
  ['PLACE_FROM_OTHER_MONSTERS', { monster: 'Cockathrice' }, "The wiki names no place for Cockathrice. These are the places of the task's other monsters."],
  ['PLACE_OUTSIDE_WILDERNESS', { n: 1 }, '1 more place the wiki lists for this task does not name the Wilderness. Only kills in the Wilderness count for this task.'],
  ['PLACE_OUTSIDE_WILDERNESS', { n: 3 }, '3 more places the wiki lists for this task do not name the Wilderness. Only kills in the Wilderness count for this task.'],
  ['PLACE_NONE', { subject: 'Tombs of Amascut' }, 'The wiki pages GearScape reads name no place for Tombs of Amascut.'],
  // 9.10 Wilderness risk: the sentences of section 5.4 of the Wilderness plan, typed from it and from
  // W§6. A limit and a game value are written in full, a price or a loss through formatGp.
  // 6.1 Setup-level notes
  ['WILDERNESS_BOSS', { zone: 'in', minLevel: 35, maxLevel: 40 }, 'The wiki places this boss in level 35 to 40 Wilderness, where other players can attack you.'],
  ['WILDERNESS_BOSS', { zone: 'in', minLevel: 42, maxLevel: 42 }, 'The wiki places this boss in level 42 Wilderness, where other players can attack you.'],
  ['WILDERNESS_BOSS', { zone: 'in', minLevel: 50 }, 'The wiki places this boss in level 50 Wilderness or deeper, where other players can attack you.'],
  [
    'WILDERNESS_BOSS',
    { zone: 'approach', minLevel: 42, maxLevel: 42 },
    "The wiki says this boss's lair is outside the Wilderness and is reached only through level 42 Wilderness, where other players can attack you.",
  ],
  // A skilling place (the stage 3b part 2 plan): nothing is fought there.
  ['WILDERNESS_BOSS', { zone: 'in', minLevel: 38, maxLevel: 38, place: true }, 'The wiki places this in level 38 Wilderness, where other players can attack you.'],
  ['WILDERNESS_BOSS', { zone: 'in', minLevel: 52, maxLevel: 56, place: true }, 'The wiki places this in level 52 to 56 Wilderness, where other players can attack you.'],
  ['WILDERNESS_BOSS', { zone: 'approach', minLevel: 5, maxLevel: 5, place: true }, 'The wiki says the way there leads through level 5 Wilderness, where other players can attack you.'],
  [
    'RISK_MODE',
    { kept: 3, limit: 25000 },
    'Picked for risk: at most 3 items of this setup cost more than 25,000 gp to lose, and everything else you wear costs 25,000 gp or less. The weapon is never swapped for a cheaper one. Ammunition is picked so that 100 of it cost 25,000 gp or less where such is found.',
  ],
  [
    'RISK_MODE',
    { kept: 4, limit: 10000 },
    'Picked for risk: at most 4 items of this setup cost more than 10,000 gp to lose, and everything else you wear costs 10,000 gp or less. The weapon is never swapped for a cheaper one. Ammunition is picked so that 100 of it cost 10,000 gp or less where such is found.',
  ],
  [
    'RISK_MODE',
    { kept: 1, limit: 50000 },
    'Picked for risk: at most 1 item of this setup costs more than 50,000 gp to lose, and everything else you wear costs 50,000 gp or less. The weapon is never swapped for a cheaper one. Ammunition is picked so that 100 of it cost 50,000 gp or less where such is found.',
  ],
  [
    'RISK_MODE',
    { kept: 0, limit: 100000 },
    "Picked for risk: nothing is kept with this setting, so everything you wear costs 100,000 gp or less to lose, the weapon too where one of the wiki's list for this setup is found that does. Ammunition is picked so that 100 of it cost 100,000 gp or less where such is found.",
  ],
  // (review, D26) The items of locked slots worn over the limit and not kept.
  [
    'RISK_MODE',
    { kept: 3, limit: 25000, required: ['Dragonfire shield'] },
    'Picked for risk: apart from Dragonfire shield, which this setup needs, at most 3 items of this setup cost more than 25,000 gp to lose, and everything else you wear costs 25,000 gp or less. The weapon is never swapped for a cheaper one. Ammunition is picked so that 100 of it cost 25,000 gp or less where such is found.',
  ],
  [
    'RISK_MODE',
    { kept: 1, limit: 25000, required: ['Dragonfire shield'] },
    'Picked for risk: apart from Dragonfire shield, which this setup needs, at most 1 item of this setup costs more than 25,000 gp to lose, and everything else you wear costs 25,000 gp or less. The weapon is never swapped for a cheaper one. Ammunition is picked so that 100 of it cost 25,000 gp or less where such is found.',
  ],
  [
    'RISK_MODE',
    { kept: 0, limit: 25000, required: ['Slayer helmet (i)', 'Dragonfire shield'] },
    "Picked for risk: nothing is kept with this setting, so everything you wear, apart from Slayer helmet (i), Dragonfire shield, which this setup needs, costs 25,000 gp or less to lose, the weapon too where one of the wiki's list for this setup is found that does. Ammunition is picked so that 100 of it cost 25,000 gp or less where such is found.",
  ],
  ['RISK_MODE_OFF', {}, 'Wilderness risk mode is off, so this setup is picked as GearScape picks it anywhere else.'],
  ['RISK_KEPT_RULE', { setting: 3 }, 'The wiki says a player who is not skulled keeps the 3 most valuable items they carry when they die.'],
  [
    'RISK_KEPT_RULE',
    { setting: 4 },
    'The wiki says a player who is not skulled keeps the 3 most valuable items they carry when they die, and 1 more while the Protect Item prayer is active.',
  ],
  [
    'RISK_KEPT_RULE',
    { setting: 1 },
    'The wiki says a skulled player keeps only the most valuable item they carry, and only while the Protect Item prayer is active.',
  ],
  ['RISK_KEPT_RULE', { setting: 0 }, 'The wiki says a skulled player keeps nothing when they die without the Protect Item prayer.'],
  [
    'RISK_TOTAL',
    { gp: 22800, kept: 3 },
    "If another player kills you, about 22.8K gp is lost at GearScape's prices: everything you wear and carry here but the 3 most valuable items.",
  ],
  [
    'RISK_TOTAL',
    { gp: 1650000, kept: 1 },
    "If another player kills you, about 1.65M gp is lost at GearScape's prices: everything you wear and carry here but the most valuable item.",
  ],
  ['RISK_TOTAL', { gp: 568000, kept: 0 }, "If another player kills you, about 568K gp is lost at GearScape's prices: everything you wear and carry here."],
  // (review of the Wilderness work, finding 13) A figure of 0 gp is said as nothing lost.
  [
    'RISK_TOTAL',
    { gp: 0, kept: 3 },
    "If another player kills you, nothing is lost at GearScape's prices: the 3 most valuable items are kept, and the rest of what you wear and carry here costs 0 gp to lose.",
  ],
  [
    'RISK_TOTAL',
    { gp: 0, kept: 1 },
    "If another player kills you, nothing is lost at GearScape's prices: the most valuable item is kept, and the rest of what you wear and carry here costs 0 gp to lose.",
  ],
  ['RISK_TOTAL', { gp: 0, kept: 0 }, "If another player kills you, nothing is lost at GearScape's prices: what you wear and carry here costs 0 gp to lose."],
  [
    'RISK_EXCLUDES',
    {},
    'Not in that figure: ammunition, runes, charges stored in items, food and potions, and whatever else is in your inventory.',
  ],
  [
    'RISK_NOT_COUNTED',
    { items: ['Salve amulet (e)', 'Ferocious gloves'] },
    'Also not in that figure, because GearScape has no price and no wiki rule for them: Salve amulet (e), Ferocious gloves.',
  ],
  [
    'RISK_GONE_WORN',
    { items: ['Fighter torso'] },
    'Not in that figure: Fighter torso. The wiki says it is lost for good when a player kills you above level 20 Wilderness and it is not among the items kept, unless it is locked with a Trouver parchment.',
  ],
  // (review of the Wilderness work, findings 8 and 10) Several items; and without prices, no figure.
  [
    'RISK_GONE_WORN',
    { items: ['Fighter torso', 'Void knight top'] },
    'Not in that figure: Fighter torso, Void knight top. The wiki says they are lost for good when a player kills you above level 20 Wilderness and they are not among the items kept, unless they are locked with a Trouver parchment.',
  ],
  [
    'RISK_GONE_WORN',
    { items: ['Fighter torso'], figure: false },
    'Fighter torso: the wiki says it is lost for good when a player kills you above level 20 Wilderness and it is not among the items kept, unless it is locked with a Trouver parchment.',
  ],
  [
    'RISK_CHECK_GAME',
    {},
    'The game ranks items by its own Grand Exchange guide prices and by its own values for items that cannot be traded. Before you go, open “Items Kept on Death” in the Worn Equipment tab and see what it keeps.',
  ],
  [
    'RISK_SKULL',
    {},
    "This holds only while you are not skulled. The wiki recommends turning on “PK Skull Prevention” in the game's settings.",
  ],
  [
    'RISK_PROTECT_ITEM',
    {},
    'One of these items is kept only while the Protect Item prayer is active when you die. The wiki says the prayer cannot be used on High Risk worlds.',
  ],
  [
    'RISK_PVM_DEATH',
    { zone: 'in' },
    'If the boss kills you: the wiki says a death counts as a kill by a player only when a player fought you in the 30 seconds before. Otherwise what you do not keep goes to a gravestone where you died, and food and potions are deleted.',
  ],
  [
    'RISK_PVM_DEATH',
    { zone: 'in', place: true },
    'If anything but a player kills you there: the wiki says a death counts as a kill by a player only when a player fought you in the 30 seconds before. Otherwise what you do not keep goes to a gravestone where you died, and food and potions are deleted.',
  ],
  // (review, finding 12) G13 and G16 of the King Black Dragon's strategy page.
  [
    'RISK_PVM_DEATH',
    { zone: 'approach' },
    'If the boss kills you in an instance: the wiki says the instance collapses and what you do not keep goes to a gravestone outside the lever, which stands in the Wilderness. The wiki also warns that a player killer can use a bug to take the items in your gravestone.',
  ],
  // (review of the built work, finding 4) The evidence D8: a death to a revenant in its caves.
  [
    'RISK_REVENANT_DEATH',
    {},
    'If a revenant kills you in the Revenant Caves: the wiki says that death counts as a kill by another player even when no player fought you, so what you do not keep is lost as it would be to a player.',
  ],
  // (review, finding 11) One note per cause.
  [
    'RISK_SPECIAL_LEFT',
    { items: ['Voidwaker', 'Dragon claws'], cause: 'limit', limit: 25000 },
    'Left in the bank: Voidwaker, Dragon claws. In your inventory they would count among your most valuable items, and each costs more than 25,000 gp to lose.',
  ],
  [
    'RISK_SPECIAL_LEFT',
    { items: ['Dragon dagger'], cause: 'order' },
    'Left in the bank: Dragon dagger. In your inventory it would count among your most valuable items, and it is worth nearly as much as an item meant to be kept, so the game might keep it instead.',
  ],
  // (review of the Wilderness work, finding 8) One weapon over the limit, and two of the order.
  [
    'RISK_SPECIAL_LEFT',
    { items: ['Voidwaker'], cause: 'limit', limit: 25000 },
    'Left in the bank: Voidwaker. In your inventory it would count among your most valuable items, and it costs more than 25,000 gp to lose.',
  ],
  [
    'RISK_SPECIAL_LEFT',
    { items: ['Dragon dagger', 'Dragon mace'], cause: 'order' },
    'Left in the bank: Dragon dagger, Dragon mace. In your inventory they would count among your most valuable items, and each is worth nearly as much as an item meant to be kept, so the game might keep it instead.',
  ],
  [
    'RISK_SPECIAL_LEFT',
    { items: ['Dragon claws'], cause: 'gone' },
    'Left in the bank: Dragon claws. GearScape never brings what the wiki says is lost for good when a player kills you above level 20 Wilderness.',
  ],
  [
    'RISK_SPECIAL_LEFT',
    { items: ['Dragon claws'], cause: 'unknown', limit: 10000 },
    'Left in the bank: Dragon claws. GearScape has no price for it, no wiki rule for what a player kill does to it and no value for it of 10,000 gp or less.',
  ],
  [
    'RISK_SPECIAL_LEFT',
    { items: ['Dragon claws', 'Voidwaker'], cause: 'unknown', limit: 10000 },
    'Left in the bank: Dragon claws, Voidwaker. GearScape has no price for them, no wiki rule for what a player kill does to them and no value for them of 10,000 gp or less.',
  ],
  [
    'RISK_WEAPON_UNKEPT',
    { item: 'Abyssal whip', gp: 1500000 },
    'Abyssal whip is not among the items kept with this setting. About 1.5M gp of the figure is the weapon.',
  ],
  // (review of the built work, finding 5) The weapon the walk would wear under the limit.
  [
    'RISK_WEAPON_UNKEPT',
    { item: 'Scythe of Vitur', gp: 1222565500, cheaper: 'Abyssal whip', cheaperGp: 24000, limit: 25000 },
    'Scythe of Vitur is not among the items kept with this setting. About 1.22B gp of the figure is the weapon. Of the weapons found in your synced bank that this setup can use and that cost 25,000 gp or less to lose, GearScape would pick Abyssal whip (about 24K gp).',
  ],
  // (review, D26)
  [
    'RISK_WEAPON_UNKEPT',
    { item: 'Slayer helmet (i)', gp: 854552.5, role: 'required', limit: 25000 },
    'Slayer helmet (i) is not among the items kept with this setting. It is worn because this setup needs it, and nothing found for its slot that does the same costs 25,000 gp or less to lose. About 855K gp of the figure is Slayer helmet (i).',
  ],
  // The stage 3b part 1 plan, 5.1 (D1): at kept 0, every listed weapon found over the limit.
  [
    'RISK_WEAPON_UNKEPT',
    { item: "Iban's staff (u)", gp: 85000, role: 'cheapest', limit: 25000 },
    "Nothing is kept with this setting, and no weapon of the wiki's list for this setup that was found in your synced bank costs 25,000 gp or less to lose, so GearScape picks the one that costs least: Iban's staff (u). About 85K gp of the figure is the weapon.",
  ],
  // The review of the built work of stage 3b part 1, finding 1: at kept 0, no listed weapon found and
  // no fill under the limit, the fill of least loss.
  [
    'RISK_WEAPON_UNKEPT',
    { item: 'Dragon scimitar', gp: 59000, role: 'cheapestFill', limit: 25000 },
    "Nothing is kept with this setting, no weapon of the wiki's list for this setup was found in your synced bank, and no weapon found that this setup can use costs 25,000 gp or less to lose, so GearScape picks the one that costs least: Dragon scimitar. About 59K gp of the figure is the weapon.",
  ],
  [
    'FILL_STAT',
    { basis: 'leastLoss', limit: 25000 },
    "Not on the wiki's list for this setup. Of the weapons found in your synced bank that this setup can use, the one that costs least to lose, since none costs 25,000 gp or less.",
  ],
  [
    'FILL_STAT',
    { basis: 'leastLoss', limit: 25000, noList: true },
    'The wiki lists no weapon for this setup. Of the weapons found in your synced bank that this setup can use, the one that costs least to lose, since none costs 25,000 gp or less.',
  ],
  [
    'RISK_NO_PRICES',
    {},
    'Prices are not downloaded, so this setup could not be picked for risk. It is the setup GearScape picks anywhere else.',
  ],
  [
    'RISK_NO_PRICES',
    { withheld: true },
    'There are no prices for this character, so this setup could not be picked for risk. It is the setup GearScape picks anywhere else.',
  ],
  // 6.2 Per-slot details
  [
    'RISK_KEPT',
    { kept: 3, gain: 6, metric: 'strength bonus', over: 'Unholy book' },
    "Meant to be kept: at GearScape's prices it is one of the 3 most valuable items of this setup. It gives 6 more strength bonus than Unholy book, which this slot would hold under your limit.",
  ],
  // Magic damage is a percentage.
  [
    'RISK_KEPT',
    { kept: 3, gain: 5, metric: 'magic damage', over: 'Amulet of glory' },
    "Meant to be kept: at GearScape's prices it is one of the 3 most valuable items of this setup. It gives 5% more magic damage than Amulet of glory, which this slot would hold under your limit.",
  ],
  [
    'RISK_KEPT',
    { kept: 4, gain: 12, metric: 'strength bonus' },
    "Meant to be kept: at GearScape's prices it is one of the 4 most valuable items of this setup. It gives 12 strength bonus, and nothing found for this slot is under your limit.",
  ],
  ['RISK_KEPT', { kept: 3 }, "Meant to be kept: at GearScape's prices it is one of the 3 most valuable items of this setup."],
  [
    'RISK_KEPT',
    { kept: 1, gain: 6, metric: 'strength bonus', over: 'Combat bracelet' },
    "Meant to be kept: at GearScape's prices it is the most valuable item of this setup. It gives 6 more strength bonus than Combat bracelet, which this slot would hold under your limit.",
  ],
  [
    'RISK_KEPT',
    { kept: 1, gain: 1, metric: 'magic damage' },
    "Meant to be kept: at GearScape's prices it is the most valuable item of this setup. It gives 1% magic damage, and nothing found for this slot is under your limit.",
  ],
  ['RISK_KEPT', { kept: 1 }, "Meant to be kept: at GearScape's prices it is the most valuable item of this setup."],
  ['RISK_KEPT_FREE', { kept: 3, also: true }, "At GearScape's prices this is also one of the 3 most valuable items of this setup."],
  ['RISK_KEPT_FREE', { kept: 1, also: true }, "At GearScape's prices this is also the most valuable item of this setup."],
  // (review of the Wilderness work, finding 13) Where nothing is meant to be kept, no "also".
  ['RISK_KEPT_FREE', { kept: 3 }, "At GearScape's prices this is one of the 3 most valuable items of this setup."],
  [
    'RISK_ASSUMED_VALUE',
    { item: 'Slayer helmet (i)', as: ['Black mask'], gp: 854552.5 },
    'GearScape takes the game to rank Slayer helmet (i) by the price of Black mask, about 855K gp. The wiki does not say so in plain words. Check it in the game.',
  ],
  // (review, D27)
  [
    'RISK_ASSUMED_VALUE',
    { item: 'Magic shortbow (i)', as: ['Magic shortbow'], gp: 50602.5, plus: 'Magic shortbow scroll' },
    'GearScape takes the game to rank Magic shortbow (i) by the price of Magic shortbow and Magic shortbow scroll, about 50.6K gp. The wiki does not say so in plain words. Check it in the game.',
  ],
  ['RISK_LOSS', { basis: 'repair', gp: 150000 }, 'If it is not kept: the wiki says it breaks and costs 150K gp to repair.'],
  [
    'RISK_LOSS',
    { basis: 'mangled', gp: 500000 },
    'If it is not kept: the wiki says a locked item is mangled above level 20 Wilderness and costs 500K gp to repair.',
  ],
  ['RISK_LOSS', { basis: 'converted', gp: 854552.5, to: ['Black mask'] }, 'If it is not kept: the wiki says the killer gets Black mask for it, about 855K gp.'],
  // (review, D27)
  [
    'RISK_LOSS',
    { basis: 'converted', gp: 50602.5, to: ['Magic shortbow'], plus: 'Magic shortbow scroll' },
    'If it is not kept: the wiki says the killer gets Magic shortbow for it and the Magic shortbow scroll cannot be got back, about 50.6K gp in all.',
  ],
  ['RISK_LOSS', { basis: 'rebuy', gp: 130000 }, 'If it is not kept: the wiki says it turns into coins for the killer. A new one costs 130K gp.'],
  ['RISK_LOSS', { basis: 'perdu', gp: 200 }, "If you lose it: the wiki lists it in Perdu's Lost Property shop for 200 gp."],
  ['RISK_LOSS', { basis: 'kept' }, 'The wiki says this item is always kept when a player kills you in the Wilderness.'],
  [
    'RISK_LOSS',
    { basis: 'gone' },
    'If it is not kept: the wiki says it is lost for good above level 20 Wilderness, unless it is locked with a Trouver parchment.',
  ],
  // (review, finding 10) The form price of RISK_LOSS, a code of its own.
  ['RISK_LOSS_PRICE', { gp: 7400 }, 'If it is not kept: about 7.4K gp.'],
  ['RISK_LOSS_UNKNOWN', { value: 300 }, 'Not counted: it cannot be traded and GearScape has no wiki rule for it. The game values it at 300 gp.'],
  ['RISK_LOSS_UNKNOWN', {}, 'Not counted: it cannot be traded, and GearScape has neither a wiki rule nor a value for it.'],
  // (review of the Wilderness work, finding 13, and the open wording of task 4) A row of
  // Recommended, which has no figure; an item that can be traded and has no price.
  ['RISK_LOSS_UNKNOWN', { mode: 'recommended' }, 'It cannot be traded, and GearScape has neither a wiki rule nor a value for it.'],
  ['RISK_LOSS_UNKNOWN', { value: 300, mode: 'recommended' }, 'It cannot be traded and GearScape has no wiki rule for it. The game values it at 300 gp.'],
  ['RISK_LOSS_UNKNOWN', { value: 300, traded: true }, 'Not counted: GearScape has no price and no wiki rule for it. The game values it at 300 gp.'],
  ['RISK_LOSS_UNKNOWN', { traded: true, mode: 'recommended' }, 'GearScape has no price, no wiki rule and no value for it.'],
  [
    'RISK_BUY',
    { items: ["Black d'hide body", 'Mixed hide top', 'Proselyte hauberk'], prices: [7400, 16400, 7000], limit: 25000 },
    "The wiki's choices for this slot that cost 25,000 gp or less: Black d'hide body (about 7.4K gp), Mixed hide top (about 16.4K gp), Proselyte hauberk (about 7K gp).",
  ],
  // (review of the built work, finding 3) The wiki's prices of Perdu and of a new one, as they are.
  [
    'RISK_BUY_UNLOCKED',
    { items: ['Ardougne cloak', "Ava's accumulator"], prices: [200, 7000], limit: 25000 },
    "The wiki's choices for this slot that cost 25,000 gp or less to get again where you have unlocked them, from Perdu's Lost Property shop or as a new one: Ardougne cloak (200 gp), Ava's accumulator (7K gp).",
  ],
  [
    'RISK_REQUIRED_BUY',
    { items: ['Facemask'], prices: [1200], limit: 25000 },
    'Of what this setup needs in this slot, these cost 25,000 gp or less: Facemask (about 1.2K gp).',
  ],
  // 6.3 Skip reasons
  [
    'SKIP_RISK_LIMIT',
    { item: 'Helm of Neitiznot', gp: 44800, limit: 25000, basis: 'price' },
    'Helm of Neitiznot: about 44.8K gp, more than your limit of 25,000 gp for an item that is not kept.',
  ],
  [
    'SKIP_RISK_LIMIT',
    { item: 'Fire cape', gp: 150000, limit: 25000, basis: 'repair' },
    'Fire cape: 150K gp to repair when it is not kept, more than your limit of 25,000 gp.',
  ],
  [
    'SKIP_RISK_LIMIT',
    { item: 'Fighter torso (l)', gp: 500000, limit: 100000, basis: 'mangled' },
    'Fighter torso (l): 500K gp to repair when it is not kept, more than your limit of 100,000 gp.',
  ],
  [
    'SKIP_RISK_LIMIT',
    { item: 'Magic shortbow (i)', gp: 50602.5, limit: 25000, basis: 'converted' },
    'Magic shortbow (i): about 50.6K gp to replace when it is not kept, more than your limit of 25,000 gp.',
  ],
  [
    'SKIP_RISK_LIMIT',
    { item: 'Barrows gloves', gp: 130000, limit: 50000, basis: 'rebuy' },
    'Barrows gloves: about 130K gp to replace when it is not kept, more than your limit of 50,000 gp.',
  ],
  [
    'SKIP_RISK_LIMIT',
    { item: 'Unholy book', gp: 12000, limit: 10000, basis: 'perdu' },
    'Unholy book: about 12K gp to replace when it is not kept, more than your limit of 10,000 gp.',
  ],
  [
    'SKIP_RISK_GONE',
    { item: 'Fighter torso' },
    'Fighter torso: the wiki says it is lost for good when a player kills you above level 20 Wilderness and it is not among the items kept, unless it is locked with a Trouver parchment. GearScape does not count on it being kept.',
  ],
  [
    'SKIP_RISK_UNKNOWN',
    { item: "Elidinis' ward (f)", value: 5750000 },
    "Elidinis' ward (f): it cannot be traded, GearScape has no wiki rule for what a player kill does to it, and the game values it at 5,750,000 gp, more than your limit.",
  ],
  ['SKIP_RISK_UNKNOWN', { item: 'Ferocious gloves' }, 'Ferocious gloves: it cannot be traded, and GearScape has neither a wiki rule nor a value for it.'],
  [
    'SKIP_RISK_UNKNOWN',
    { item: 'Dragon pickaxe', value: 50000, traded: true },
    'Dragon pickaxe: GearScape has no price for it and no wiki rule for what a player kill does to it, and the game values it at 50,000 gp, more than your limit.',
  ],
  ['SKIP_RISK_UNKNOWN', { item: 'Dragon pickaxe', traded: true }, 'Dragon pickaxe: GearScape has no price, no wiki rule and no value for it.'],
  [
    'SKIP_RISK_ORDER',
    { item: 'Amulet of fury', keeper: 'Dragon defender' },
    'Amulet of fury: it is worth nearly as much as Dragon defender, which is meant to be kept. The game might keep it instead.',
  ],
  [
    'SKIP_RISK_SET',
    { item: 'Crystal helm', set: 'Crystal armour' },
    'Crystal helm: part of the Crystal armour set. GearScape wears no set in a Wilderness setup.',
  ],
  // (review of the built work, finding 11) Magic damage is a percentage.
  [
    'SKIP_RISK_LOWERS',
    { item: "Black d'hide chaps", metric: 'magic attack', value: -10 },
    "Black d'hide chaps: it lowers your magic attack (-10). GearScape fills no slot of a Wilderness setup under your limit with an item that lowers what the setup is worn for.",
  ],
  [
    'SKIP_RISK_LOWERS',
    { item: 'Verac\'s brassard', metric: 'magic damage', value: -1 },
    "Verac's brassard: it lowers your magic damage (-1%). GearScape fills no slot of a Wilderness setup under your limit with an item that lowers what the setup is worn for.",
  ],
  // The stage 3b part 1 plan, 5.1 (D2).
  ['SKIP_RISK_AMMO', { item: 'Diamond dragon bolts (e)', gp: 273400, stack: 100, limit: 25000 }, 'Diamond dragon bolts (e): 100 of them cost about 273K gp, more than your limit of 25,000 gp.'],
  ['SKIP_RISK_AMMO', { item: 'Test bolts', stack: 100, limit: 25000 }, 'Test bolts: GearScape has no price for it, so it cannot tell whether 100 of them cost 25,000 gp or less.'],
  // 6.5 Warnings on a picked item
  [
    'RISK_ETHER',
    { weapon: "Viggora's chainmace" },
    "The wiki says the revenant ether in Viggora's chainmace is always lost when you die in the Wilderness, also when the weapon is kept.",
  ],
  ['RISK_AMMO', { item: 'Adamant bolts', gp: 120 }, 'Not in the figure: Adamant bolts costs about 120 gp each, and what you carry of it is at risk.'],
  // (review of the built work, finding 6) A stack's price, and the cheaper ammunition of the list.
  [
    'RISK_AMMO',
    { item: 'Adamant bolts', gp: 120, stack: 100, stackGp: 12000 },
    'Not in the figure: Adamant bolts costs about 120 gp each, and what you carry of it is at risk: 100 of them cost about 12K gp.',
  ],
  [
    'RISK_AMMO',
    { item: 'Diamond dragon bolts (e)', gp: 2730, stack: 100, stackGp: 273000, cheaper: ['Diamond bolts (e)', 'Runite bolts'], prices: [127, 85], limit: 25000 },
    "Not in the figure: Diamond dragon bolts (e) costs about 2.73K gp each, and what you carry of it is at risk: 100 of them cost about 273K gp. The wiki's choices for this slot of which 100 cost 25,000 gp or less: Diamond bolts (e) (about 127 gp), Runite bolts (about 85 gp).",
  ],
  // The stage 3b part 1 plan, 5.1 (D2): no listed ammunition found within the limit for 100.
  [
    'RISK_AMMO',
    { item: 'Ruby dragon bolts (e)', gp: 2768, stack: 100, stackGp: 276800, limit: 25000, over: true },
    "Not in the figure: Ruby dragon bolts (e) costs about 2.77K gp each, and what you carry of it is at risk: 100 of them cost about 277K gp. No ammunition of the wiki's list for this setup that was found in your synced bank costs 25,000 gp or less for 100, so GearScape picks the one that costs least.",
  ],
  // The review of the built work, finding 1: the pick a fill, none of the list found.
  [
    'RISK_AMMO',
    { item: 'Dragon arrow', gp: 1100, stack: 100, stackGp: 110000, limit: 25000, over: true, fill: true },
    "Not in the figure: Dragon arrow costs about 1.1K gp each, and what you carry of it is at risk: 100 of them cost about 110K gp. None of the wiki's ammunition for this setup was found in your synced bank, and no ammunition found that the weapon fires costs 25,000 gp or less for 100, so GearScape picks the one that costs least.",
  ],
  [
    'RISK_AMMO',
    { item: 'Diamond dragon bolts (e)', gp: 2730, stack: 100, stackGp: 273000, cheaper: ['Diamond bolts (e)'], prices: [127], limit: 25000, over: true },
    "Not in the figure: Diamond dragon bolts (e) costs about 2.73K gp each, and what you carry of it is at risk: 100 of them cost about 273K gp. The wiki's choices for this slot of which 100 cost 25,000 gp or less: Diamond bolts (e) (about 127 gp). No ammunition of the wiki's list for this setup that was found in your synced bank costs 25,000 gp or less for 100, so GearScape picks the one that costs least.",
  ],
  [
    'RISK_AMMO_NO_PRICE',
    { item: 'Test bolts', stack: 100, limit: 25000 },
    'Not in the figure: GearScape has no price for Test bolts, so it could not hold this ammunition to your limit of 25,000 gp for 100.',
  ],
  // (review of the built work, finding 7)
  [
    'RISK_ALWAYS_LOST',
    { item: 'Bracelet of ethereum' },
    'The wiki says Bracelet of ethereum is always lost when you die, so the game never keeps it, also where it would be one of your most valuable items.',
  ],
  // 6.6 Inventory; RISK_INV_ITEM by what is known (review, finding 11).
  [
    'RISK_INV_ITEM',
    { item: 'Saturated heart', gp: 88500000, limit: 25000 },
    'Saturated heart costs about 88.5M gp to lose, more than your limit of 25,000 gp. In your inventory it counts among your most valuable items and can take the place of one that is meant to be kept.',
  ],
  [
    'RISK_INV_ITEM',
    { item: "Elidinis' ward (f)", value: 5750000, limit: 25000 },
    "Elidinis' ward (f) cannot be traded, GearScape has no wiki rule for what a player kill does to it, and the game values it at 5,750,000 gp, more than your limit of 25,000 gp. In your inventory it counts among your most valuable items and can take the place of one that is meant to be kept.",
  ],
  [
    'RISK_INV_ITEM',
    { item: 'Ferocious gloves', limit: 25000 },
    'Ferocious gloves cannot be traded, and GearScape has neither a wiki rule nor a value for it. In your inventory it may count among your most valuable items and take the place of one that is meant to be kept.',
  ],
  [
    'RISK_INV_ITEM',
    { item: 'Dragon pickaxe', value: 50000, limit: 25000, traded: true },
    'Dragon pickaxe: GearScape has no price for it and no wiki rule for what a player kill does to it, and the game values it at 50,000 gp, more than your limit of 25,000 gp. In your inventory it counts among your most valuable items and can take the place of one that is meant to be kept.',
  ],
  [
    'RISK_INV_ITEM',
    { item: 'Dragon pickaxe', limit: 25000, traded: true },
    'Dragon pickaxe: GearScape has no price, no wiki rule and no value for it. In your inventory it may count among your most valuable items and take the place of one that is meant to be kept.',
  ],
  [
    'RISK_INV_ITEM',
    { item: 'Fighter torso', limit: 25000, gone: true },
    'Fighter torso: GearScape never brings what the wiki says is lost for good when a player kills you above level 20 Wilderness. In your inventory it counts among your most valuable items.',
  ],
  [
    'RISK_INV_LOOTING_BAG',
    {},
    'The wiki says a looting bag is always lost when a player kills you, and the killer gets what is in it.',
  ],
  [
    'RISK_INV_RUNE_POUCH',
    {},
    'The wiki says a rune pouch is lost when a player kills you unless it is locked with a Trouver parchment, and the runes in it are lost either way.',
  ],
  [
    'RISK_INV_TOTAL',
    { gp: 1250000 },
    'As far as its items were found in your synced bank and have a price, this inventory is worth about 1.25M gp. That is not part of the figure above.',
  ],
  // 6.7 The help texts of the Settings section (kept: only its RULE sentence, review finding 10).
  ['RISK_SETTING_HELP', { setting: 'kept' }, 'Used for Wilderness bosses, and for Slayer tasks from Krystilia or for a place in the Wilderness.'],
  [
    'RISK_SETTING_HELP',
    { setting: 'limit' },
    'While Wilderness risk mode is on, a Wilderness setup wears nothing that costs more than this to lose and brings no ammunition of which 100 cost more, unless it is one of the items kept, the weapon while at least one item is kept, or something this setup needs that has nothing found under this limit to stand in for it. Lower it to risk less. GearScape then also leaves out what the wiki says is lost for good.',
  ],

  // 9.11 Progress: the sentences of 5.8 of the stage 3b part 1 plan, typed from it.
  ['GOAL_MET', {}, 'Every requirement is met.'],
  ['GOAL_MISSING', { items: ['Agility 70', 'Dragon Slayer II'] }, 'Missing: Agility 70, Dragon Slayer II.'],
  ['GOAL_MISSING', { items: ['Agility 70', 'Dragon Slayer II', 'Barrows gloves'], more: 2 }, 'Missing: Agility 70, Dragon Slayer II, Barrows gloves, and 2 more.'],
  ['GOAL_UNKNOWN', { items: ['Reach 30 chompy or jubbly bird kills'] }, 'Not known from your sync: Reach 30 chompy or jubbly bird kills.'],
  ['GOAL_UNKNOWN', { items: ['Hard Varrock Diary', 'Elite Combat Achievements', 'Hammer'], more: 1 }, 'Not known from your sync: Hard Varrock Diary, Elite Combat Achievements, Hammer, and 1 more.'],
  ['GOAL_LEADS_TO', { n: 1, items: ['Piety'] }, 'Needed for 1 other step: Piety.'],
  ['GOAL_LEADS_TO', { n: 5, items: ['Piety', 'Barrows gloves', 'Fire cape'] }, 'Needed for 5 other steps, among them Piety, Barrows gloves, Fire cape.'],
  ['GOAL_REWARDS', { items: ['Western banner 1', 'Antique lamp worth 2,500 experience in any skill of at least level 30'] }, 'The wiki lists as rewards: Western banner 1, Antique lamp worth 2,500 experience in any skill of at least level 30.'],
  ['GOAL_ORDER', {}, "Ordered by GearScape's estimate of how much each step leads to, how close your account is to it and how long it takes; the first ten hold at most three steps of one kind. A step whose requirements are not all met, or that the sync cannot say whether you have done, never stands under Do now."],
  ['GOAL_STATE_UNKNOWN', { kind: 'quest' }, 'Whether you have done this quest is not known: the sync gives no state for it. Set its state if you know it.'],
  ['GOAL_STATE_UNKNOWN', { kind: 'diary' }, 'Whether this tier is done is not known: the sync gives no diary tiers for this account. Mark it if it is done.'],
  ['GOAL_STATE_UNKNOWN', { kind: 'unlock' }, 'Whether your account has this is not known: the sync does not say. Mark it if you have it.'],
  ['GOAL_WHY', { form: 'terms', terms: ['met', 'leads', 'quick'], n: 3, length: 'short' }, 'Stands here because every requirement is met, it is needed for 3 other steps and it is a short quest.'],
  ['GOAL_WHY', { form: 'terms', terms: ['met', 'leads'], n: 1 }, 'Stands here because every requirement is met and it is needed for 1 other step.'],
  ['GOAL_WHY', { form: 'terms', terms: ['met', 'rate'], gp: 4000000 }, "Stands here because every requirement is met and the wiki's guide gives about 4M gp an hour."],
  ['GOAL_WHY', { form: 'terms', terms: ['met', 'learn'] }, 'Stands here because every requirement is met and it is on the next tier of the Bossing Ladder with a boss you are ready for and have not killed.'],
  ['GOAL_WHY', { form: 'terms', terms: ['close', 'weight', 'quick'] }, 'Stands here because most of what it needs is met, GearScape counts it among the most useful milestones and it takes little time.'],
  ['GOAL_WHY', { form: 'terms', terms: ['close', 'points'], need: 45 }, 'Stands here because most of what it needs is met and 45 points take you to the next tier.'],
  ['GOAL_WHY', { form: 'terms', terms: ['far'] }, 'Stands here because much of what it needs is not met yet or not known.'],
  ['GOAL_WHY', { form: 'capped' }, 'It would stand higher, but the first ten hold at most three steps of one kind.'],
  ['GOAL_WHY', { form: 'seat', seat: 'diary' }, 'Kept among the first ten so that a diary tier is shown.'],
  ['GOAL_WHY', { form: 'seat', seat: 'ca' }, 'Kept among the first ten so that the next Combat Achievement tier is shown.'],
  ['GOAL_SOFT', { items: ['Ability to defeat a level 172 Test Monster'] }, 'GearScape counts these as advice, not as requirements: Ability to defeat a level 172 Test Monster.'],
  ['GOAL_SOFT', { items: ['Attack 70', 'Strength 70', 'Defence 70'], more: 1 }, 'GearScape counts these as advice, not as requirements: Attack 70, Strength 70, Defence 70, and 1 more.'],
  ['GOAL_SLAYER', { name: 'Abyssal Demons', amount: 87 }, 'You are on an Abyssal Demons task, 87 left. It stands first while it lasts.'],
  ['GOAL_SLAYER', { name: 'Blue Dragons' }, 'You are on a Blue Dragons task. It stands first while it lasts.'],
  ['GOAL_SKILL', { skill: 'Agility', level: 70, items: ['Easy Western Provinces Diary'] }, 'With Agility 70, nothing would be missing any more for Easy Western Provinces Diary.'],
  [
    'GOAL_SKILL',
    { skill: 'Agility', level: 70, items: ['Easy Western Provinces Diary', 'Piety', 'Barrows gloves'], more: 2, confirm: ['Reach 30 chompy or jubbly bird kills'] },
    'With Agility 70, nothing would be missing any more for Easy Western Provinces Diary, Piety, Barrows gloves, and 2 more, apart from what only you can confirm: Reach 30 chompy or jubbly bird kills.',
  ],
  ['GOAL_XP', { xp: 123456, skill: 'Agility', level: 70 }, '123,456 Agility experience to go to level 70.'],
  ['GOAL_CA_POINTS', { points: 297, need: 139, tier: 'Hard' }, 'You have 297 Combat Achievement points, 139 short of the Hard tier.'],
  ['GOAL_NONE', {}, 'There is nothing to suggest right now: every step GearScape follows is done, or its requirements are not known.'],
  ['REQ_MARKED', { text: 'Easy Kourend & Kebos Diary' }, 'Easy Kourend & Kebos Diary: you marked this as done.'],
  ['REQ_BOOSTABLE', { skill: 'Crafting', boostable: true }, 'The wiki says Crafting may be boosted for this.'],
  ['REQ_BOOSTABLE', { skill: 'Ranged', boostable: false }, 'The wiki says Ranged cannot be boosted for this.'],
  ['REQ_TO_START', {}, 'The wiki says this is needed to start the quest.'],
  ['REQ_CHOICE_MISSING', {}, 'One of the requirements below is enough, and none of them is met.'],
  ['REQ_CHOICE_UNKNOWN', {}, 'One of the requirements below is enough; whether one of them is met is not known.'],
  ['DIARY_LEVELS_NOTE', {}, "No task of this tier names this level: the wiki lists it for one of the tier's quests or other requirements."],
  ['QUEST_LENGTH', { difficulty: 'Master', length: 'Very Long' }, 'Difficulty Master, length Very Long, as the wiki gives them.'],
  // The panels and views of task 8.
  ['QUEST_STATES_UNKNOWN', {}, "The sync gives no quest states for this account. They come from the Account Data Exporter plugin in RuneLite; until then you can set a quest's state by hand in Quests & Diaries."],
  ['QUEST_STATE_MANUAL', {}, 'You set this state by hand: the sync gives none for this quest.'],
  ['QUEST_FINISHED', { n: 128, total: 140, exact: true }, 'You have finished 128 of 140 quests.'],
  ['QUEST_FINISHED', { n: 12, total: 140, exact: false }, 'You have finished at least 12 of 140 quests: the sync gives no state for the others.'],
  ['QUEST_POINTS_HELD', { points: 1250, exact: true }, 'You have 1,250 quest points.'],
  ['QUEST_POINTS_HELD', { points: 1, exact: true }, 'You have 1 quest point.'],
  ['QUEST_POINTS_HELD', { points: 31, exact: false }, 'You have at least 31 quest points: the sync gives no state for some quests.'],
  ['QUEST_PARTS', { n: 10 }, 'Its state is that of its 10 parts, which the sync names one by one.'],
  ['QUEST_ITEM', { text: 'Oak plank', status: 'found', have: 1200 }, 'Oak plank: 1,200 found in your synced bank.'],
  ['QUEST_ITEM', { text: 'Oak plank', status: 'partial', have: 3, need: 8 }, 'Oak plank: 3 of 8 found in your synced bank.'],
  ['QUEST_ITEM', { text: 'Hammer', status: 'notFound', need: 1 }, 'Hammer: not found in your synced bank.'],
  ['QUEST_ITEM', { text: 'Hammer', status: 'unknown' }, 'Hammer: whether it is in your synced bank is not known.'],
  ['QUEST_ITEM_TEXT', { text: 'A pickaxe' }, 'A pickaxe'],
  ['QUEST_ENEMY', { text: 'Test Wyrm (level 392)' }, 'Test Wyrm (level 392)'],
  ['QUEST_START', { text: 'Talk to the Test Captain outside the Test Guild' }, 'Start: Talk to the Test Captain outside the Test Guild.'],
  ['QUEST_GUIDE', { at: 228, total: 238 }, "Number 228 of 238 in the wiki's Optimal quest guide."],
  ['QUEST_NOT_IN_GUIDE', {}, "The wiki's Optimal quest guide does not list this quest."],
  ['QUEST_IRONMAN', { text: 'The test ore must be mined by hand.' }, 'For ironmen the wiki notes: The test ore must be mined by hand.'],
  ['DIARY_UNKNOWN', {}, 'Which diary tiers are done is not known: they come from the Account Data Exporter plugin in RuneLite. Until then you can mark a tier you have done.'],
  ['DIARY_TIERS_ONLY', {}, 'The Account Data Exporter sends which tiers are done, not which tasks, so GearScape shows what each tier needs and not the tasks you have done.'],
  ['DIARY_CLOSEST', {}, "Closest for your account by GearScape's estimate, as in Next steps: the tiers not done that are most nearly met and take least time. A requirement only you can confirm does not keep a tier out; it is shown as not known."],
  ['DIARY_GAP', { quests: 2, levels: 8, skills: 2, other: 0, unknown: 3, xp: 123456 }, 'Still missing: 2 quests, 8 levels across 2 skills, 123,456 experience in all. 3 requirements are not known.'],
  ['DIARY_GAP', { quests: 1, levels: 1, skills: 1, other: 1, unknown: 1 }, 'Still missing: 1 quest, 1 other requirement, 1 level in 1 skill. 1 requirement is not known.'],
  ['DIARY_GAP', { quests: 0, levels: 0, skills: 0, other: 0, unknown: 1 }, 'Nothing known is missing. 1 requirement is not known.'],
  ['DIARY_GAP', { quests: 0, levels: 0, skills: 0, other: 0, unknown: 0 }, 'Nothing is missing.'],
  ['DIARY_PREVIOUS', { tiers: ['Easy', 'Medium'] }, 'Earlier tiers of this area not done yet: Easy, Medium.'],
  ['DIARY_REWARD', { text: 'Test banner 1:' }, 'Test banner 1:'],
  ['DIARY_REWARD_MILESTONE', { milestone: 'Bonecrusher' }, 'This unlocks Bonecrusher, one of the milestones Next steps follows.'],
  ['DIARY_REWARD_TRAVEL', { item: "Explorer's ring 2" }, "Explorer's ring 2 is one of the ways to travel that Getting there can suggest."],
  ['CA_UNKNOWN', {}, 'Combat Achievements are not known: they come from the Account Data Exporter plugin in RuneLite. Until then you can mark the highest tier you have reached.'],
  ['CA_TASK', { name: 'Test Champion', tier: 'Hard', task: 'Kill the Test Wyrm without taking damage.' }, 'Test Champion (Hard): Kill the Test Wyrm without taking damage.'],
  ['CA_TASK', { name: 'Test Champion', tier: 'Hard' }, 'Test Champion (Hard)'],
  ['CA_TASK_DONE', { done: true }, 'Done.'],
  ['CA_TASK_DONE', { done: false }, 'Not done yet.'],
  ['CA_TASK_DONE', {}, 'Whether you have done it is not known.'],
  ['CA_TASKS_OFF', {}, "The Account Data Exporter sends which Combat Achievement tasks are done only while its option “Combat achievement task list” is on. Turn it on in the plugin's settings in RuneLite, and GearScape shows which tasks are left."],
  ['CA_POINTS', { points: 259 }, 'You have 259 Combat Achievement points.'],
  ['CA_POINTS', { points: 1 }, 'You have 1 Combat Achievement point.'],
  ['CA_NEXT', { need: 177, tier: 'Hard' }, '177 more for the Hard tier.'],
  ['CA_ALL', {}, 'Every tier is reached.'],
  ['CA_THRESHOLD_UNKNOWN', { tier: 'Grandmaster' }, 'GearScape could not read from the wiki how many points the Grandmaster tier needs.'],
  ['CA_POINTS_RULE', { easy: 1, medium: 2, hard: 3, elite: 4, master: 5, grandmaster: 6 }, 'The wiki gives each task points by its tier: Easy 1, Medium 2, Hard 3, Elite 4, Master 5, Grandmaster 6.'],
  ['CA_GROUP_LEFT', { n: 4, points: 14 }, '4 tasks left here, worth 14 points.'],
  ['CA_GROUP_LEFT', { n: 1, points: 1 }, '1 task left here, worth 1 point.'],
  ['CA_GROUP_UNKNOWN', { n: 7 }, '7 tasks here; which of them are done is not known.'],
  ['CA_GROUP_UNKNOWN', { n: 1 }, '1 task here; whether it is done is not known.'],
  ['CA_COMPLETION', { pct: 42.25 }, 'The wiki says 42.3% of the players it counts have done this task.'],
  ['CA_ORDER', { order: 'completion' }, "Most commonly completed first, by the wiki's figures."],
  ['CA_ORDER', { order: 'tier' }, "Easiest tier first, then in the wiki's order: GearScape has no figure of how often players complete these tasks."],
  ['CA_NO_SETUP', { monster: 'Test Wyrm' }, 'GearScape has no setup for Test Wyrm.'],
  ['MILESTONE_HAVE', { how: 'found' }, 'Found in your synced bank.'],
  ['MILESTONE_HAVE', { how: 'quest' }, 'Your account has done what gives it.'],
  ['MILESTONE_HAVE', { how: 'slayer' }, 'The Slayer reward shop shows it bought.'],
  ['MILESTONE_HAVE', { how: 'marked' }, 'You marked this as done.'],
  // 9.13 Upgrades: the sentences of section 7 of the stage 3b part 2 plan, UPGRADE_IMPROVES by ruling 8
  // and the silent page by ruling 4.
  ['UPGRADE_IMPROVES', { n: 23 }, 'Better than what you have at 23 bosses.'],
  ['UPGRADE_IMPROVES', { n: 1 }, 'Better than what you have at 1 boss.'],
  ['UPGRADE_IMPROVES', { n: 23, slayer: true }, 'Better than what you have at 23 bosses and for Slayer.'],
  ['UPGRADE_IMPROVES', { slayer: true }, 'Better than what you have for Slayer.'],
  [
    'UPGRADE_AT',
    { boss: 'Vorkath', setup: 'Ranged', row: 1, current: 'Amulet of fury', was: 3 },
    'Vorkath, Ranged: wiki choice 1. You have Amulet of fury, choice 3.',
  ],
  [
    'UPGRADE_AT',
    { boss: 'Vorkath', setup: 'Ranged', row: 2, current: 'Amulet of strength' },
    'Vorkath, Ranged: wiki choice 2. You have Amulet of strength, which is not on that list.',
  ],
  ['UPGRADE_AT', { boss: 'Vorkath', setup: 'Ranged', row: 2 }, 'Vorkath, Ranged: wiki choice 2. That slot is empty now.'],
  [
    'UPGRADE_ORDER',
    {},
    'Ordered by how much higher the wiki lists an item than what you have, over the bosses open to you. A weapon counts three times. This says nothing about damage.',
  ],
  ['UPGRADE_WEAR', { requirement: 'Attack 60 and Monkey Madness I' }, 'To wear it: Attack 60 and Monkey Madness I. Met.'],
  [
    'UPGRADE_WEAR',
    { requirement: 'Ranged 75', note: 'Players must also accept the training.' },
    'To wear it: Ranged 75. Met. The wiki adds: Players must also accept the training.',
  ],
  ['UPGRADE_WEAR_NONE', { says: 'nothing' }, "The item's wiki page names no requirement to wear it."],
  ['UPGRADE_WEAR_NONE', { says: 'none' }, "The item's wiki page says that nothing is needed to wear it."],
  [
    'UPGRADE_WEAR_NONE',
    { says: 'nothing', note: 'Group Ironmen need one kill first.' },
    "The item's wiki page names no requirement to wear it. The wiki adds: Group Ironmen need one kill first.",
  ],
  [
    'UPGRADE_HIDDEN',
    { unmet: 12, unread: 3 },
    '12 items are left out because you cannot wear them yet, 3 because GearScape has not read what they need.',
  ],
  ['UPGRADE_HIDDEN', { unmet: 1 }, '1 item is left out because you cannot wear it yet.'],
  ['UPGRADE_HIDDEN', { unread: 1 }, '1 item is left out because GearScape has not read what it needs.'],
  [
    'UPGRADE_HIDDEN',
    { unmet: 2, unread: 1, unknown: 4, noGoal: 1 },
    '2 items are left out because you cannot wear them yet, 1 because GearScape has not read what it needs, 4 because the sync does not tell whether you can wear them, 1 because it cannot be traded and GearScape has no goal that leads to it.',
  ],
  [
    'UPGRADE_HIDDEN',
    { noGoal: 46 },
    '46 items are left out because they cannot be traded and GearScape has no goal that leads to them.',
  ],
  // An ironman's: no word of trading.
  ['UPGRADE_HIDDEN', { noGoal: 3, ironman: true }, '3 items are left out because GearScape has no goal that leads to them.'],
  ['UPGRADE_HIDDEN', { unmet: 2, noGoal: 1, ironman: true }, '2 items are left out because you cannot wear them yet, 1 because GearScape has no goal that leads to it.'],
  ['UPGRADE_NONE', {}, 'Nothing was found that the wiki lists above your gear and that you can wear now.'],
  // The groups of Next steps under their headings there.
  ['UPGRADE_EARN_STEP', { step: 'now' }, 'Its goal stands in Next steps under Do now.'],
  ['UPGRADE_EARN_STEP', { step: 'almost' }, 'Its goal stands in Next steps under Almost there.'],
  ['UPGRADE_EARN_STEP', { step: 'later' }, 'Its goal stands in Next steps under Longer term.'],
  ['UPGRADE_EARN_STEP', { step: 'unknown' }, 'Its goal stands in Next steps under State not known.'],
  // The focus plan.
  ['FOCUS_SETUP_COVERAGE', { filled: 5, listed: 11 }, 'Your synced bank covers 5 of 11 setup slots.'],
  ['FOCUS_PREPARED', {}, "You're ready \u2014 nothing left to prepare."],
  ['FOCUS_COMPLETED', {}, 'Done.'],
  ['FOCUS_OPTIONAL_PREMIUM', {}, 'Full equipment suggestions are part of GearScape Premium.'],
  ['FOCUS_GONE', {}, 'This focus is no longer available. Choose a new one.'],
  ['FOCUS_READY', {}, 'You meet every requirement \u2014 ready to start.'],
  ['FOCUS_NEEDS_INPUT', {}, 'Needs your answer.'],
  ['FOCUS_REVIEW_SETUP', {}, 'Review your setup for this boss.'],
];

const sentenceOf = (code, params) => reasonSentence(reason(code, params), { now: NOW });
const without = (object, key) => Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));

describe('reasons: the catalogue', () => {
  it('the catalogue has exactly the codes of §9', () => {
    const codes = CATALOGUE.map(([code]) => code);

    // 123 of the amendment and Getting there, 34 of the Wilderness plan's 5.4, 5 of the review of
    // the built work (RISK_REVENANT_DEATH, finding 4; RISK_BUY_UNLOCKED, RISK_REQUIRED_BUY, finding 3;
    // RISK_ALWAYS_LOST, finding 7; SKIP_RISK_LOWERS, finding 11), 2 of the stage 3b part 1 plan's 5.1
    // (SKIP_RISK_AMMO, RISK_AMMO_NO_PRICE), and 54 of its 5.8 (task 7: the 17 codes from GOAL_MET
    // to REQ_TO_START, and DIARY_LEVELS_NOTE and QUEST_LENGTH, which its goals carry; task 8: the
    // other 35, from QUEST_STATES_UNKNOWN to MILESTONE_HAVE).
    // 2 of the review of the built work of stage 3b part 1 (finding 2: REQ_CHOICE_MISSING and
    // REQ_CHOICE_UNKNOWN). 2 of the set alternative plan's 5.7, task 2 (INV_SWITCH_ROLE and
    // INV_SWITCH_AMMO, in 9.6), 2 of its task 6 (SET_COMPANION and SET_PIECE_FOR, in 9.2), and 6
    // of its task 7 (SET_TAB to VOID_NOT_LISTED, in 9.5), and 5 of its task 8 (SWITCHES_TAB to
    // SWITCH_MISSING, in 9.5, and INV_SWITCH_STYLE, in 9.6): 220 + 2 + 2 + 6 + 5. And
    // 8 of the no-blank-cells work (INV_COVERED, INV_SWITCH_SWAP, INV_SUB_SHORT, INV_SPARE,
    // INV_SWITCH_NO_AMMO, INV_SWITCH_FIRES, INV_SWITCH_JOB and INV_VENOM_TO_POISON, in 9.6).
    // 1 of the review of the set tabs (SET_CHARGE_FIRST, in 9.5).
    // 2 of the rule that better held gear replaces a lower row (WIKI_ABOVE and HELD_BETTER, in 9.1).
    // The skilling setups (the stage 3b part 2 plan, section 7): 9 new ones in 9.8, where the five
    // of the first plan that nothing used went out (KIT_TOOL_BEST, KIT_TOOL_NONE, KIT_OUTFIT,
    // GUIDE_COVERAGE, GUIDE_NONE): 246 + 9 - 5. Its task 3 adds four for what GearScape packs and
    // for a list or a table the wiki does not have, and one for other goods of the skill. And two of
    // its review, for a general setup of which the bank holds nothing and for the goal of a skill in one
    // line (SKILL_NOT_FOUND, SKILL_GOAL). Upgrades (its task 6) adds the six of 9.13 that were not there,
    // and the review of it one, for where the goal of an item to earn stands (UPGRADE_EARN_STEP).
    // The best-from-bank round two adds eight: 3 of the weapon worn with what it fires (AMMO_ABOVE,
    // SKIP_NOT_READY, WEAPON_NO_AMMO), 1 of the Slayer activities in the Wilderness throughout
    // (WILDERNESS_ONLY), 2 of the lesser forms of a listed item (LESSER_FORM, SAME_FORM), 1 of the held
    // switch that gives way to a better item of the bank (INV_SWITCH_BETTER), and 1 of the bank past a
    // table for modest gear (VARIANT_PAST).
    // The full trip adds ten: 3 of the setups that are for a Slayer task (HELMET_PROTECTS, in 9.2;
    // TASK_ONLY and TASK_FOR, in 9.5), and 7 of the full trip (TRIP_FILLED to TRIP_SLOT, in 9.6).
    // Focus V1's ready state adds one (FOCUS_READY): 290 + 1; the needs-input strip adds FOCUS_NEEDS_INPUT: 292.
    expect(codes).toHaveLength(292);
    expect(new Set(codes).size).toBe(292);
    expect(WILDERNESS_CODES).toHaveLength(41);
    expect(PROGRESS_CODES).toHaveLength(56);
    expect(Object.keys(REASON_CODES).sort()).toEqual([...codes].sort());
  });

  it('every code has a provenance and a severity from the allowed sets', () => {
    for (const [code, entry] of Object.entries(REASON_CODES)) {
      expect(['WIKI', 'RULE', 'ESTIMATE', 'ACCOUNT'], code).toContain(entry.provenance);
      expect(['info', 'warn', 'block'], code).toContain(entry.severity);
      expect(Array.isArray(entry.required), code).toBe(true);
      expect(Array.isArray(entry.optional), code).toBe(true);
    }
  });

  it.each(CATALOGUE)('%s is %s, %s', (code, provenance, severity) => {
    expect(REASON_CODES[code].provenance).toBe(provenance);
    expect(REASON_CODES[code].severity).toBe(severity);
  });

  it('marks as optional only the parameters a sentence can do without', () => {
    // Contract 5.3 of the stage 2a plan. Every parameter not named here is required.
    const optional = {
      WIKI_RANK: ['betterNotFound'],
      LESSER_FORM: ['betterNotFound'],
      WIKI_ABOVE: ['as', 'like', 'through', 'throughRow'],
      FILL_STAT: ['other', 'lists', 'shared', 'as', 'cls', 'a', 's', 't', 'metric', 'value', 'noList', 'limit'],
      KEEP_EMPTY: ['weapon', 'limit', 'skill', 'requirement', 'have', 'shield'],
      VARIANT_DEFAULT: ['weapon', 'higher'],
      VARIANT_PAST: ['higher'],
      GEAR_OK: ['higher'],
      CLASS_CANNOT_HARM: ['except'],
      ON_TASK: ['mode'],
      ON_TASK_UNKNOWN: ['mode'],
      TASK_FOR: ['task', 'mode'],
      MISSING_REQUIRED: ['unless', 'all', 'held', 'immunity', 'withShield'],
      REQUIRED_NOTE: ['all', 'immunity', 'withShield'],
      SKIP_NOT_ON_TASK: ['task'],
      SLAYER_TASK_CHANGED: ['amount'],
      INV_MISSING: ['price'],
      // The stage 3b part 2 plan, section 7.
      SKILL_TOOL: ['level', 'best', 'unknown'],
      INV_NOT_FOUND: ['bring'],
      // The full trip: a borrowed inventory, why a slot was free (not said on the line of several), the item it
      // was free of, the monster a slot is packed against;
      // slots that were not free, and a bank that has restores but no food, or never had any; a rune pouch packed.
      TRIP_NO_WIKI: ['borrowed'],
      TRIP_FILLED: ['replaced'],
      TRIP_EMPTY: ['food', 'none'],
      TRIP_RUNES: ['pouch'],
      TRIP_SLOT: ['why', 'item', 'against', 'by', 'how'],
      SKILL_WARM: ['set', 'other'],
      SKILL_WEIGHT: ['here'],
      SKILL_TABLE: ['steps'],
      SKILL_GOAL: ['more'],
      TOOL_CARRY: ['skill', 'level', 'have', 'worn', 'shield'],
      TOOL_BETTER: ['price'],
      // The set alternative plan, 5.7: no slot nor class for a special-attack weapon, no class for
      // an item of none; the ammunition each side fires where it fires some.
      INV_SWITCH_ROLE: ['slot', 'cls', 'variant'],
      INV_SWITCH_AMMO: ['fires', 'wikiFires'],
      // What was found of the wiki's item, where a part was; what does the job already.
      INV_SUB_SHORT: ['have', 'need'],
      SKILL_GOODS: ['left', 'have', 'need'],
      INV_SPARE: ['by', 'have', 'need'],
      // A better item of the bank than the setup of the page wears, and why; the slot and style of a worn
      // slot's switch, or the use of a special attack; the lists of the order, or the bonus that is higher.
      INV_SWITCH_SWAP: ['instead', 'lists', 'shared', 'as', 'like', 'metric', 'value', 'than'],
      INV_SWITCH_BETTER: ['slot', 'cls', 'use', 'lists', 'shared', 'as', 'like', 'metric', 'value', 'than'],
      // Task 6: the item whose note asks for the enhancer, only where it is one.
      SET_COMPANION: ['item'],
      // The set's enhancer, where the line is what the wiki says of the set worn with it.
      SET_EFFECT: ['item'],
      // Task 7: the set tab of the table, where one is offered.
      SKIP_SET_NOT_USED: ['tab'],
      // Task 8: the weapon of an ammunition or a shield switch; the switches that do not fit.
      INV_SWITCH_STYLE: ['weapon'],
      SWITCHES_OVERFLOW: ['k'],
      REQ_MISSING: ['have'],
      EXPERIENCE: ['pb'],
      PLACE_ASSIGNED: ['master'],
      // The stage 3b part 1 plan, 5.1: one of the two stands.
      WILDERNESS_TASK: ['master', 'location'],
      ROUTE_SUGGESTED: ['unread'],
      // The Wilderness plan's 5.4.
      WILDERNESS_BOSS: ['maxLevel', 'place'],
      RISK_PVM_DEATH: ['place'],
      RISK_NO_PRICES: ['withheld'],
      RISK_MODE: ['required'],
      RISK_SPECIAL_LEFT: ['limit'],
      RISK_WEAPON_UNKEPT: ['role', 'limit', 'cheaper', 'cheaperGp'],
      RISK_KEPT: ['gain', 'metric', 'over'],
      RISK_ASSUMED_VALUE: ['plus'],
      RISK_LOSS: ['gp', 'to', 'plus'],
      RISK_LOSS_UNKNOWN: ['value', 'mode', 'traded'],
      SKIP_RISK_UNKNOWN: ['value', 'traded'],
      RISK_INV_ITEM: ['gp', 'value', 'gone', 'traded'],
      // The review of the Wilderness work: findings 10 and 13, and the open wording of task 4.
      RISK_GONE_WORN: ['figure'],
      RISK_AMMO: ['stack', 'stackGp', 'cheaper', 'prices', 'limit', 'over', 'fill'],
      SKIP_RISK_AMMO: ['gp'],
      // What a weapon lacks: the kind it fires, and none for charges.
      SKIP_NOT_READY: ['fires'],
      LABEL_MISMATCH: ['lacks'],
      RISK_KEPT_FREE: ['also'],
      // The stage 3b part 1 plan, 5.8.
      GOAL_MISSING: ['more'],
      GOAL_UNKNOWN: ['more'],
      GOAL_WHY: ['terms', 'n', 'gp', 'length', 'need', 'seat'],
      GOAL_SOFT: ['more'],
      GOAL_SLAYER: ['amount'],
      GOAL_SKILL: ['more', 'confirm'],
      // Task 8: a count where something was found; the experience where every skill's is known;
      // the task's words where the bucket has them; a done state where the task list gives one.
      QUEST_ITEM: ['have', 'need'],
      DIARY_GAP: ['xp'],
      CA_TASK: ['task'],
      CA_TASK_DONE: ['done'],
      // Upgrades: bosses, Slayer or both; the item worn now and its choice where there is one; a note of the
      // wiki; and of what is left out only what there is.
      UPGRADE_IMPROVES: ['n', 'slayer'],
      UPGRADE_AT: ['current', 'was'],
      UPGRADE_WEAR: ['note'],
      UPGRADE_WEAR_NONE: ['note'],
      UPGRADE_HIDDEN: ['unmet', 'unread', 'unknown', 'noGoal', 'ironman'],
    };

    for (const [code, entry] of Object.entries(REASON_CODES)) {
      expect([...entry.optional].sort(), code).toEqual([...(optional[code] ?? [])].sort());
    }
  });

  it('lists no parameter twice for a code', () => {
    for (const [code, { required, optional }] of Object.entries(REASON_CODES)) {
      const all = [...required, ...optional];

      expect(new Set(all).size, code).toBe(all.length);
    }
  });

  it('cannot be changed', () => {
    expect(Object.isFrozen(REASON_CODES)).toBe(true);
    expect(Object.isFrozen(REASON_CODES.WIKI_RANK)).toBe(true);
    expect(Object.isFrozen(REASON_CODES.WIKI_RANK.required)).toBe(true);
    expect(Object.isFrozen(REASON_CODES.WIKI_RANK.optional)).toBe(true);
  });

  it('names the four provenances for the tag next to a sentence', () => {
    expect(PROVENANCE_LABELS).toEqual({ WIKI: 'Wiki', RULE: 'Rule', ESTIMATE: 'Estimate', ACCOUNT: 'Your account' });
    expect(Object.isFrozen(PROVENANCE_LABELS)).toBe(true);
  });
});

describe('reasons: the sentence table of this test', () => {
  it('has a row for every code that can be emitted', () => {
    const emitted = Object.keys(REASON_CODES).filter((code) => code !== 'FILL_DPS');

    expect([...new Set(SENTENCES.map(([code]) => code))].sort()).toEqual(emitted.sort());
  });

  it('uses every parameter the catalogue lists', () => {
    for (const [code, { required, optional }] of Object.entries(REASON_CODES)) {
      const used = new Set(SENTENCES.filter(([rowCode]) => rowCode === code).flatMap(([, params]) => Object.keys(params)));

      expect([...used].sort(), code).toEqual([...required, ...optional].sort());
    }
  });
});

describe('reasons: reasonSentence', () => {
  it.each(SENTENCES)('every code renders with every placeholder filled: %s %j', (code, params, sentence) => {
    const built = reason(code, params);

    expect(reasonSentence(built, { now: NOW })).toBe(sentence);
    expect(checkReason(built)).toEqual([]);
  });

  it('no sentence shows a hole, an unknown or an object', () => {
    for (const [code, params] of SENTENCES) {
      expect(sentenceOf(code, params), code).not.toMatch(/\{[A-Za-z0-9]+\}|undefined|null|NaN|\[object/);
    }
  });

  // The parameters that count something. Every sentence that takes one must read as English for 1.
  it('no sentence puts a plural word or "are" behind the count 1', () => {
    const counts = ['n', 'm', 'k', 'filled', 'listed', 'total', 'methods', 't', 'lists', 'kept', 'setting'];
    for (const [code, params] of SENTENCES) {
      for (const name of counts.filter((count) => typeof params[count] === 'number')) {
        // Of the switches GearScape adds no more go below the grid than were added (SWITCHES_OVERFLOW).
        const bounded = code === 'SWITCHES_OVERFLOW' && name === 'n' && typeof params.k === 'number' ? { k: 1 } : {};
        const one = sentenceOf(code, { ...params, [name]: 1, ...bounded });

        expect(one, `${code} with ${name} 1`).not.toMatch(/(?<!\d)1 (?:levels|slots|pieces|methods|ticks|activities|lists|items|switches)\b/);
        expect(one, `${code} with ${name} 1`).not.toMatch(/\bone of the 1\b|(?<!\d)1 most valuable items\b/);
        expect(one, `${code} with ${name} 1`).not.toMatch(/\bAll 1\b|(?<!\d)1 of \d+ slots? are\b/);
      }
    }
  });

  it('no sentence says "you do not own"', () => {
    for (const [code, params] of SENTENCES) {
      expect(sentenceOf(code, params), code).not.toMatch(/you (do not|don't|don\u2019t) own/i);
    }
  });

  it('a parameter is inserted as plain text', () => {
    expect(sentenceOf('NOTE_WIKI', { text: HOSTILE })).toBe(`Wiki note: ${HOSTILE}`);
    expect(sentenceOf('NOT_FOUND', { item: '<b>Whip</b> & co' })).toBe('<b>Whip</b> & co: not found in your synced bank.');
  });

  it('a brace in a parameter value is not a fault', () => {
    const cases = [
      ['NOTE_WIKI', { text: 'or: }' }, 'Wiki note: or: }'],
      [
        'SKIP_CONDITION',
        { item: 'Echo boots', text: '{' },
        'Echo boots: the wiki lists it with the note \u201c{\u201d, which does not apply to this setup.',
      ],
      ['NOTE_WIKI', { text: 'see {item}' }, 'Wiki note: see {item}'],
    ];

    for (const [code, params, sentence] of cases) {
      const built = reason(code, params);

      expect(reasonSentence(built, { now: NOW })).toBe(sentence);
      expect(checkReason(built)).toEqual([]);
    }
  });

  // Review of stage 3b part 1, finding 7: wiki text that ends in its own full stop.
  it('a value that ends a sentence of its own takes the place of the full stop behind it', () => {
    expect(sentenceOf('REQ_UNKNOWN', { text: 'The ability to defeat 4 monsters from level 19 to 53 without a break.' }))
      .toBe('Not known: The ability to defeat 4 monsters from level 19 to 53 without a break.');
    expect(sentenceOf('GOAL_MISSING', { items: ['Ernest the Chicken', 'Another Slice of H.A.M.'] })).toBe('Missing: Ernest the Chicken, Another Slice of H.A.M.');
    expect(sentenceOf('GOAL_MISSING', { items: ['Another Slice of H.A.M.'], more: 2 })).toBe('Missing: Another Slice of H.A.M., and 2 more.');
    expect(sentenceOf('GOAL_SKILL', { skill: 'Slayer', level: 40, items: ['Lair of Tarn Razorlor'], confirm: ["The Haunted Mine quest is required to access Tarn's Lair."] }))
      .toBe("With Slayer 40, nothing would be missing any more for Lair of Tarn Razorlor, apart from what only you can confirm: The Haunted Mine quest is required to access Tarn's Lair.");
    // The "..." of a name stays, and ends the sentence; a value without a stop keeps the sentence's.
    expect(sentenceOf('REQ_MISSING', { text: 'Between a Rock...' })).toBe('Missing: Between a Rock...');
    expect(sentenceOf('REQ_MET', { text: 'Attack 60' })).toBe('Met: Attack 60.');
    expect(sentenceOf('NOTE_WIKI', { text: 'or: }.' })).toBe('Wiki note: or: }.');
  });

  it('never scans an inserted value again', () => {
    // The first value names the second placeholder, and holds what a string replacement would expand.
    expect(sentenceOf('SKIP_LABEL', { item: '{label} $& $1 $$', label: 'Melee' })).toBe(
      '{label} $& $1 $$: the wiki wrote this setup for Melee.',
    );
    expect(sentenceOf('DOES_NOT_STACK', { a: '{b}', b: '{a}' })).toBe(
      '{b} and {a} do not stack. Only one of the two bonuses applies.',
    );
  });

  it('measures the age of the bank against the time it is given', () => {
    const built = reason('BANK_AGE', { source: 'exporter', at: NOW - 3 * HOUR });

    expect(reasonSentence(built, { now: NOW + 45 * HOUR })).toBe('Bank data: Account Data Exporter, 2 d old.');
    expect(reasonSentence(built, { now: NOW - 3 * HOUR })).toBe('Bank data: Account Data Exporter, <1 min old.');
  });

  it('shows the age as unknown, not as zero, when it is given no time', () => {
    const built = reason('BANK_AGE', { source: 'exporter', at: NOW - 3 * HOUR });

    expect(reasonSentence(built, {})).toBe('Bank data: Account Data Exporter, \u2014 old.');
    expect(reasonSentence(built)).toBe('Bank data: Account Data Exporter, \u2014 old.');
    // null would count as 0 in a subtraction and make the bank look fresh.
    expect(reasonSentence(built, { now: null })).toBe('Bank data: Account Data Exporter, \u2014 old.');
    expect(reasonSentence(built, { now: String(NOW) })).toBe('Bank data: Account Data Exporter, \u2014 old.');
  });

  it('shows a source it has no label for as it is', () => {
    expect(sentenceOf('BANK_AGE', { source: 'wikisync', at: NOW - HOUR })).toBe('Bank data: wikisync, 1 h old.');
  });

  it('treats zero and false as values', () => {
    expect(sentenceOf('INV_PARTIAL', { have: 0, need: 3 })).toBe('3 needed, only 0 found in your synced bank.');
    expect(sentenceOf('REQ_MISSING', { text: 'Slayer 85', have: 0 })).toBe('Missing: Slayer 85. You have 0.');
    expect(sentenceOf('INV_MISSING', { item: 'Rope', price: 0 })).toBe(
      'Rope was not found in your synced bank. Grand Exchange price: about 0.',
    );
    expect(sentenceOf('KIT_ITEM', { item: 'Rope', found: false })).toBe('Rope: not found in your synced bank.');
  });

  it('throws instead of showing a sentence with a hole in it', () => {
    const built = reason('WIKI_RANK', { row: 2, of: 5, tier: 1 });
    delete built.params.row;

    expect(() => reasonSentence(built, { now: NOW })).toThrow(TypeError);
    expect(() => reasonSentence({ code: 'NOPE', params: {} }, { now: NOW })).toThrow(RangeError);
    expect(() => reasonSentence({ code: 'FILL_DPS', params: {} }, { now: NOW })).toThrow(RangeError);
    expect(() => reasonSentence(null, { now: NOW })).toThrow(RangeError);
  });
});

describe('reasons: reason()', () => {
  it('builds a plain object with the provenance and severity of the catalogue', () => {
    expect(reason('WIKI_RANK', { row: 2, of: 5, tier: 1 })).toEqual({
      code: 'WIKI_RANK',
      params: { row: 2, of: 5, tier: 1 },
      provenance: 'WIKI',
      severity: 'info',
    });
    expect(reason('BANK_UNKNOWN')).toEqual({ code: 'BANK_UNKNOWN', params: {}, provenance: 'ACCOUNT', severity: 'block' });
  });

  it('carries a source URL only when it is given one', () => {
    const url = 'https://oldschool.runescape.wiki/w/Vorkath/Strategies';

    expect(reason('NOTE_WIKI', { text: 'x' }, url).sourceUrl).toBe(url);
    expect(Object.hasOwn(reason('NOTE_WIKI', { text: 'x' }), 'sourceUrl')).toBe(false);
    expect(Object.hasOwn(reason('NOTE_WIKI', { text: 'x' }, null), 'sourceUrl')).toBe(false);
    expect(() => reason('NOTE_WIKI', { text: 'x' }, 5)).toThrow(TypeError);
  });

  it('copies its parameters, so later changes to what the caller passed do not reach it', () => {
    const others = ['Bandos tassets'];
    const params = { others };
    const built = reason('WIKI_EQUAL_ALT', params);

    others.push('Torva platelegs');
    params.others = ['x'];

    expect(built.params).toEqual({ others: ['Bandos tassets'] });
  });

  it('gives the same result however the parameters are ordered', () => {
    const a = reason('GEAR_OK', { filled: 9, listed: 11, weapon: 'Rune crossbow', row: 3 });
    const b = reason('GEAR_OK', { row: 3, weapon: 'Rune crossbow', listed: 11, filled: 9 });

    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('survives a trip through JSON unchanged', () => {
    for (const [code, params] of SENTENCES) {
      const built = reason(code, params);

      expect(JSON.parse(JSON.stringify(built)), code).toEqual(built);
    }
  });

  it('reason() rejects an unknown code, a missing parameter, an empty list and an unlisted parameter', () => {
    expect(() => reason('NOPE')).toThrow(RangeError);
    // A name every object has is not a code.
    expect(() => reason('constructor')).toThrow(RangeError);
    expect(() => reason(undefined)).toThrow(RangeError);

    expect(() => reason('NOT_FOUND')).toThrow(TypeError);
    expect(() => reason('NOT_FOUND', {})).toThrow(/item/);

    expect(() => reason('WIKI_EQUAL_ALT', { others: [] })).toThrow(TypeError);

    expect(() => reason('WIKI_TOP', { row: 1 })).toThrow(TypeError);
    expect(() => reason('NOT_FOUND', { item: 'Whip', qty: 1 })).toThrow(/qty/);
  });

  it("reason('FILL_DPS') throws", () => {
    expect(() => reason('FILL_DPS')).toThrow(RangeError);
    expect(() => reason('FILL_DPS', {})).toThrow(/stage 2b/);
  });

  it('rejects a missing required parameter, for every code', () => {
    for (const [code, params] of SENTENCES) {
      for (const name of REASON_CODES[code].required) {
        expect(() => reason(code, without(params, name)), `${code} without ${name}`).toThrow(TypeError);
      }
    }
  });

  it.each([[null], [undefined], [''], [[]]])('rejects a required parameter that is %j', (value) => {
    expect(() => reason('NOT_FOUND', { item: value })).toThrow(TypeError);
    expect(() => reason('WIKI_EQUAL_ALT', { others: value })).toThrow(TypeError);
  });

  it('rejects parameters that are not an object', () => {
    expect(() => reason('WIKI_TOP', null)).toThrow(TypeError);
    expect(() => reason('WIKI_TOP', ['x'])).toThrow(TypeError);
    expect(() => reason('WIKI_TOP', 'x')).toThrow(TypeError);
  });

  it.each([
    ['an object', { name: 'Whip' }],
    ['a function', () => 'Whip'],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['a Set', new Set(['Whip'])],
    ['a list holding an object', [{ name: 'Whip' }]],
    ['a list holding an empty name', ['Whip', '']],
    ['a nested list', [['Whip']]],
  ])('rejects a parameter value that is %s, because it could not be shown', (_label, value) => {
    expect(() => reason('NOT_FOUND', { item: value })).toThrow(TypeError);
  });

  it('rejects a time, a price or a count that is not a number', () => {
    expect(() => reason('BANK_AGE', { source: 'exporter', at: '2026-10-13' })).toThrow(TypeError);
    expect(() => reason('PAGE_STALE', { at: '2026-10-13' })).toThrow(TypeError);
    expect(() => reason('INV_MISSING', { item: 'Shark', price: '1.25M' })).toThrow(TypeError);
    expect(() => reason('GP_GUIDE', { gp: '3.4M', page: 'x' })).toThrow(TypeError);
    expect(() => reason('EXPERIENCE', { kc: '212' })).toThrow(TypeError);
    expect(() => reason('EXPERIENCE', { kc: 212, pb: '2:19' })).toThrow(TypeError);
    expect(() => reason('INV_CLASS_FOUND', { chosen: 'Shark', clsText: 'food', have: '200' })).toThrow(TypeError);
  });

  it('needs the parameters of the sentence the selector chooses', () => {
    expect(() => reason('KEEP_EMPTY', { why: 'twoHanded' })).toThrow(TypeError);
    expect(() => reason('KEEP_EMPTY', { why: 'notNeeded' })).toThrow(TypeError);
    expect(() => reason('KEEP_EMPTY', { why: 'noAmmo' })).toThrow(TypeError);
    expect(() => reason('SKIP_NOT_READY', { item: 'Rune crossbow', lacks: 'ammo' })).toThrow(RangeError);
    expect(() => reason('SKIP_NOT_READY', { item: 'Rune crossbow', lacks: 'quest' })).toThrow(RangeError);
    expect(() => reason('WEAPON_NO_AMMO', { weapon: 'Rune crossbow', fires: 'stones' })).toThrow(RangeError);
    expect(() => reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet', state: 'other' })).toThrow(TypeError);
    expect(() => reason('FILL_STAT', { basis: 'wikiOrder', other: 'Whip' })).toThrow(TypeError);
    expect(() => reason('FILL_STAT', { basis: 'index', cls: 'melee', a: 82, s: 82 })).toThrow(TypeError);
    expect(() => reason('FILL_STAT', { basis: 'slotStat', metric: 'prayer bonus' })).toThrow(TypeError);
  });

  it('rejects a selector value that chooses no sentence', () => {
    expect(() => reason('KEEP_EMPTY', { why: 'because' })).toThrow(RangeError);
    expect(() => reason('KEEP_EMPTY', { why: 'toString' })).toThrow(RangeError);
    expect(() => reason('FILL_STAT', { basis: 'dps' })).toThrow(RangeError);
    expect(() => reason('REQUIRED', { against: 'Vorkath', strength: 'optional' })).toThrow(RangeError);
    expect(() => reason('MISSING_REQUIRED', { against: 'Vorkath', anyOf: ['x'], strength: 'optional' })).toThrow(RangeError);
    expect(() => reason('REQUIRED_NOTE', { against: 'Vorkath', anyOf: ['x'], strength: 'optional', conditional: false })).toThrow(RangeError);
    expect(() => reason('SKIP_NOT_ON_TASK', { item: 'Slayer helmet', state: 'maybe' })).toThrow(RangeError);
    expect(() => reason('TWO_HANDED_CHOICE', { other: 'Whip', rule: 'coin' })).toThrow(RangeError);
    expect(() => reason('ALTERNATIVE', { item: 'Whip', kind: 'other', row: 1, of: 2 })).toThrow(RangeError);
    expect(() => reason('VARIANT_REQUIRES', { requirement: 'x', status: 'met' })).toThrow(RangeError);
    expect(() => reason('KIT_ITEM', { item: 'Rope', found: 'true' })).toThrow(RangeError);
  });

  it('leaves an optional parameter without a value out of the reason', () => {
    expect(reason('EXPERIENCE', { kc: 212, pb: null }).params).toEqual({ kc: 212 });
    expect(reason('REQ_MISSING', { text: 'Rope', have: undefined }).params).toEqual({ text: 'Rope' });
    expect(reason('WIKI_RANK', { row: 2, of: 5, tier: 1, betterNotFound: [] }).params).toEqual({ row: 2, of: 5, tier: 1 });
    expect(reason('KEEP_EMPTY', { why: 'noneFound', weapon: '' }).params).toEqual({ why: 'noneFound' });
    expect(sentenceOf('EXPERIENCE', { kc: 212, pb: null })).toBe('Kill count 212.');
  });

  it('BANK_AGE words the time of a file-dated source as a change, never as an age', () => {
    expect(FILE_DATED_SOURCES).toContain('questhelper');
    expect(FILE_DATED_SOURCES).toContain('runelite');
    for (const source of FILE_DATED_SOURCES) {
      const sentence = sentenceOf('BANK_AGE', { source, at: NOW - 3 * HOUR });

      expect(sentence, source).toMatch(/, last changed 3 h ago\.$/);
      expect(sentence, source).not.toMatch(/ old\.$/);
    }
    expect(sentenceOf('BANK_AGE', { source: 'exporter', at: NOW - 3 * HOUR })).toMatch(/, 3 h old\.$/);
    // Without a time to measure against, the dash and not "0".
    expect(reasonSentence(reason('BANK_AGE', { source: 'questhelper', at: NOW - HOUR }))).toBe('Bank data: Quest Helper (last logout), last changed \u2014 ago.');
  });

  it('reasons: ON_TASK and ON_TASK_UNKNOWN have a form for Recommended', () => {
    const onTask = reason('ON_TASK', { task: 'Zulrah', mode: 'recommended' });
    const unknown = reason('ON_TASK_UNKNOWN', { mode: 'recommended' });

    expect(reasonSentence(onTask)).toBe('You are on a Zulrah task.');
    expect(reasonSentence(unknown)).toBe('Your Slayer task is not known.');
    // The form travels with the reason, and changes neither where the fact is from nor how serious it is.
    expect(onTask).toEqual({ code: 'ON_TASK', params: { task: 'Zulrah', mode: 'recommended' }, provenance: 'ACCOUNT', severity: 'info' });
    expect(unknown).toEqual({ code: 'ON_TASK_UNKNOWN', params: { mode: 'recommended' }, provenance: 'ACCOUNT', severity: 'warn' });
    expect(checkReason(onTask)).toEqual([]);
    expect(checkReason(unknown)).toEqual([]);

    // Without the parameter, and with one that holds nothing, the sentences of bank mode.
    expect(sentenceOf('ON_TASK', { task: 'Zulrah' })).toBe('You are on a Zulrah task, so task-only items are included.');
    expect(reason('ON_TASK', { task: 'Zulrah', mode: null })).toEqual(reason('ON_TASK', { task: 'Zulrah' }));
    expect(reason('ON_TASK_UNKNOWN', { mode: undefined })).toEqual(reason('ON_TASK_UNKNOWN'));
    expect(sentenceOf('ON_TASK_UNKNOWN', {})).toBe('Your Slayer task is not known, so task-only items are left out.');

    // Bank mode is the form without the parameter; no other value names a form.
    for (const mode of ['bank', 'Recommended', 'wiki', true, 1]) {
      expect(() => reason('ON_TASK', { task: 'Zulrah', mode }), String(mode)).toThrow(RangeError);
      expect(() => reason('ON_TASK_UNKNOWN', { mode }), String(mode)).toThrow(RangeError);
    }
    expect(() => reason('ON_TASK', { task: 'Zulrah', mode: 'bank' })).toThrow('ON_TASK: no sentence for mode "bank"');
    // The Recommended form still names the task.
    expect(() => reason('ON_TASK', { mode: 'recommended' })).toThrow(TypeError);
    // A reason that was changed after it was built is reported, and is not shown.
    expect(checkReason({ ...onTask, params: { task: 'Zulrah', mode: 'bank' } })).toEqual(['ON_TASK: no sentence for mode "bank"']);
    expect(() => reasonSentence({ ...onTask, params: { task: 'Zulrah', mode: 'bank' } })).toThrow(RangeError);
  });

  it('reasons: ON_TASK puts "an" before a task whose name begins with a vowel sound', () => {
    const onTask = (task) => sentenceOf('ON_TASK', { task, mode: 'recommended' });

    // Categories and bosses the game assigns: the vowels a, e, i, o and u.
    for (const task of ['Abyssal Demons', 'Aviansie', 'Ankou', 'Elves', 'Ice Giants', 'Infernal Mages', 'Ogres', 'Undead Druids', 'Abyssal Sire', 'Obor']) {
      expect(onTask(task), task).toBe(`You are on an ${task} task.`);
    }
    for (const task of ['Blue Dragons', 'Zulrah', 'Hellhounds', 'Kalphite', "Vet'ion", 'Wyrms']) {
      expect(onTask(task), task).toBe(`You are on a ${task} task.`);
    }
    // A u or an e said like "you", or an o like "won", takes "a": a name GearScape has no data for
    // is shown as the account holds it.
    for (const task of ['Unicorns', 'Ewes', 'One-eyed ogres']) expect(onTask(task), task).toBe(`You are on a ${task} task.`);
    // A boss's name that begins with "The" is its own article.
    expect(onTask('The Leviathan')).toBe('You are on The Leviathan task.');
    expect(sentenceOf('ON_TASK', { task: 'Abyssal Demons' })).toBe('You are on an Abyssal Demons task, so task-only items are included.');
  });

  it('reasons: SLAYER_TASK_CHANGED reads with and without an amount', () => {
    const counted = reason('SLAYER_TASK_CHANGED', { task: 'Blue Dragons', amount: 120 });
    const bare = reason('SLAYER_TASK_CHANGED', { task: 'Blue Dragons' });

    expect(reasonSentence(counted)).toBe('New Slayer task: 120 Blue Dragons.');
    expect(reasonSentence(bare)).toBe('New Slayer task: Blue Dragons.');
    expect(counted).toEqual({ code: 'SLAYER_TASK_CHANGED', params: { task: 'Blue Dragons', amount: 120 }, provenance: 'ACCOUNT', severity: 'info' });
    expect(bare).toEqual({ code: 'SLAYER_TASK_CHANGED', params: { task: 'Blue Dragons' }, provenance: 'ACCOUNT', severity: 'info' });
    expect(checkReason(counted)).toEqual([]);
    expect(checkReason(bare)).toEqual([]);

    // An amount that is not known is left out of the reason; it is never shown as a word or as 0.
    for (const unknown of [null, undefined, '']) {
      expect(reason('SLAYER_TASK_CHANGED', { task: 'Blue Dragons', amount: unknown }), String(unknown)).toEqual(bare);
    }
    // The task is what the sentence is about.
    expect(() => reason('SLAYER_TASK_CHANGED', { amount: 120 })).toThrow('SLAYER_TASK_CHANGED: missing required parameter "task"');
    // A task name is text from a file on the user's disk and is put in as it is.
    expect(sentenceOf('SLAYER_TASK_CHANGED', { task: HOSTILE, amount: 7 })).toBe(`New Slayer task: 7 ${HOSTILE}.`);
    expect(sentenceOf('SLAYER_TASK_CHANGED', { task: HOSTILE })).toBe(`New Slayer task: ${HOSTILE}.`);
  });

  it('MISSING_REQUIRED blocks only when required', () => {
    const params = { against: 'Vorkath', anyOf: ['Anti-dragon shield'] };

    expect(reason('MISSING_REQUIRED', { ...params, strength: 'required' }).severity).toBe('block');
    expect(reason('MISSING_REQUIRED', { ...params, strength: 'strong' }).severity).toBe('warn');
    expect(reason('MISSING_REQUIRED', { ...params, strength: 'recommended' }).severity).toBe('warn');
    // A copy that cannot be used and an exemption change the words, not how serious it is.
    expect(reason('MISSING_REQUIRED', { ...params, strength: 'required', held: true, unless: 'Elite Kourend & Kebos Diary' }).severity).toBe('block');
    expect(reason('MISSING_REQUIRED', { ...params, strength: 'recommended', all: true }).severity).toBe('warn');
  });

  it('reasons: REQUIRED_NOTE reads for one item and for several, plain and conditional, and with "all of" for a set', () => {
    const set = ['Shayzien helm (5)', 'Shayzien body (5)', 'Shayzien greaves (5)', 'Shayzien boots (5)', 'Shayzien gloves (5)'];
    const note = (params) => sentenceOf('REQUIRED_NOTE', params);

    expect(note({ against: 'Cave Horrors', anyOf: ['Witchwood icon'], strength: 'recommended', conditional: false })).toBe('Recommended against Cave Horrors: Witchwood icon.');
    expect(note({ against: 'Banshees', anyOf: ['Slayer helmet (i)', 'Slayer helmet', 'Earmuffs'], strength: 'required', conditional: false }))
      .toBe('Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs.');
    expect(note({ against: 'Desert Lizard', anyOf: ['Ice cooler'], strength: 'required', conditional: true })).toBe('If you fight Desert Lizard: Ice cooler is needed.');
    expect(note({ against: 'Lizardman shaman', anyOf: set, strength: 'recommended', conditional: true, all: true }))
      .toBe('If you fight Lizardman shaman: all of Shayzien helm (5), Shayzien body (5), Shayzien greaves (5), Shayzien boots (5), Shayzien gloves (5) are recommended.');
    // "strong" is strongly recommended, in a note as on the slot a row locks ("Strongly recommended against Cockatrice.").
    expect(note({ against: 'Cockatrice', anyOf: ['Mirror shield', "V's shield"], strength: 'strong', conditional: false }))
      .toBe("Strongly recommended against Cockatrice: one of Mirror shield, V's shield.");
    expect(note({ against: 'Cockatrice', anyOf: ['Mirror shield', "V's shield"], strength: 'strong', conditional: true }))
      .toBe("If you fight Cockatrice: one of Mirror shield, V's shield is strongly recommended.");
    expect(sentenceOf('REQUIRED', { against: 'Cockatrice', strength: 'strong' })).toBe('Strongly recommended against Cockatrice.');

    // The row with two ways names its shields and its potions apart: a potion that is no
    // immunity protects in full only together with a shield (amendment 10.4).
    const dragonfire = { against: 'dragonfire', anyOf: ['Dragonfire shield', 'Dragonfire ward', 'Ancient wyvern shield', 'Anti-dragon shield'], strength: 'recommended', conditional: false, immunity: 'dragonfire immunity', withShield: 'an antifire potion' };
    expect(note(dragonfire)).toBe('Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield,'
      + ' or dragonfire immunity (an antifire potion only together with one of these shields).');
    expect(note({ ...dragonfire, withShield: undefined })).toBe('Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield,'
      + ' or dragonfire immunity.');
    expect(note({ ...dragonfire, conditional: true, against: 'Red dragon' })).toBe('If you fight Red dragon: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield,'
      + ' or dragonfire immunity (an antifire potion only together with one of these shields) is recommended.');
    // A potion that needs a shield has nothing to need it with without the immunity's form, and a set has no shield.
    expect(() => reason('REQUIRED_NOTE', { ...dragonfire, immunity: undefined })).toThrow('REQUIRED_NOTE: no sentence for withShield "an antifire potion"');
    expect(() => reason('REQUIRED_NOTE', { ...dragonfire, all: true })).toThrow('REQUIRED_NOTE: no sentence for immunity "dragonfire immunity"');
    const { conditional, ...asMissing } = dragonfire;
    expect(conditional).toBe(false);
    expect(() => reason('MISSING_REQUIRED', { ...asMissing, all: true })).toThrow('MISSING_REQUIRED: no sentence for immunity "dragonfire immunity"');

    // A note is a rule of the app and no warning: it says what is asked for, not what is missing.
    const built = reason('REQUIRED_NOTE', { against: 'Banshees', anyOf: ['Earmuffs'], strength: 'required', conditional: false });
    expect(built).toEqual({
      code: 'REQUIRED_NOTE',
      params: { against: 'Banshees', anyOf: ['Earmuffs'], strength: 'required', conditional: false },
      provenance: 'RULE',
      severity: 'info',
    });
    expect(checkReason(built)).toEqual([]);
    // Whether the line is conditional must be said, with yes or no.
    expect(() => reason('REQUIRED_NOTE', { against: 'Banshees', anyOf: ['Earmuffs'], strength: 'required' })).toThrow(TypeError);
    expect(() => reason('REQUIRED_NOTE', { against: 'Banshees', anyOf: ['Earmuffs'], strength: 'required', conditional: 'no' })).toThrow(RangeError);
    expect(() => reason('REQUIRED_NOTE', { against: 'Banshees', anyOf: [], strength: 'required', conditional: false })).toThrow(TypeError);
    // `all` left out and `all: false` read the same.
    expect(note({ against: 'Banshees', anyOf: ['Earmuffs'], strength: 'required', conditional: false, all: false })).toBe('Needed against Banshees: Earmuffs.');
  });

  it('reasons: MISSING_REQUIRED reads for one item, for copies that cannot be used, and ends with the exemption', () => {
    const missing = (params) => sentenceOf('MISSING_REQUIRED', params);
    const boots = { against: 'the heat of the Karuulm Slayer Dungeon', anyOf: ['Boots of Brimstone', 'Granite boots', 'Boots of stone'], strength: 'required' };

    expect(missing({ against: 'Rockslugs', anyOf: ['Bag of salt'], strength: 'required' })).toBe('Needed against Rockslugs: Bag of salt. It was not found in your synced bank.');
    expect(missing({ against: 'Rockslugs', anyOf: ['Bag of salt'], strength: 'required', held: true }))
      .toBe('Needed against Rockslugs: Bag of salt. None that can be used was found in your synced bank.');
    expect(missing({ against: 'Turoth', anyOf: ['Amethyst broad bolts', 'Broad bolts', 'Broad arrows'], strength: 'required', held: true }))
      .toBe('Needed against Turoth: one of Amethyst broad bolts, Broad bolts, Broad arrows. None that can be used was found in your synced bank.');
    expect(missing({ ...boots, unless: 'Elite Kourend & Kebos Diary' })).toBe(
      'Needed against the heat of the Karuulm Slayer Dungeon: one of Boots of Brimstone, Granite boots, Boots of stone.'
      + ' None was found in your synced bank. Not needed with Elite Kourend & Kebos Diary.',
    );
    expect(missing({ ...boots, held: true, unless: 'Elite Kourend & Kebos Diary' }))
      .toMatch(/None that can be used was found in your synced bank\. Not needed with Elite Kourend & Kebos Diary\.$/);
    expect(missing({ against: 'Lizardman shaman', anyOf: ['Shayzien helm (5)', 'Shayzien body (5)'], strength: 'recommended', all: true, unless: 'x' }))
      .toBe('Recommended against Lizardman shaman: all of Shayzien helm (5), Shayzien body (5). Not all of them were found in your synced bank. Not needed with x.');

    // "None that can be used" is said of copies, "not all of them" of a set. The two do not go together.
    const both = { against: 'Lizardman shaman', anyOf: ['Shayzien helm (5)', 'Shayzien body (5)'], strength: 'recommended', all: true, held: true };
    expect(() => reason('MISSING_REQUIRED', both)).toThrow(RangeError);
    expect(() => reason('MISSING_REQUIRED', both)).toThrow('MISSING_REQUIRED: no sentence for held true');
    const tampered = reason('MISSING_REQUIRED', { ...both, held: undefined });
    tampered.params.held = true;
    expect(checkReason(tampered)).toEqual(['MISSING_REQUIRED: no sentence for held true']);
    expect(() => reasonSentence(tampered)).toThrow(RangeError);
    // What holds nothing is left out, and the reason is the one without it.
    expect(reason('MISSING_REQUIRED', { ...boots, unless: null, held: undefined })).toEqual(reason('MISSING_REQUIRED', boots));
    // Neither sentence says what the user owns.
    for (const params of [boots, { ...boots, held: true }, { ...both, held: undefined }]) {
      expect(checkReason(reason('MISSING_REQUIRED', params))).toEqual([]);
    }
  });

  it('reasons: INV_CLASS_FOUND and INV_CLASS_NONE name the class by its noun', () => {
    // The lines of GearScape's default list (amendment 10.5). Under its heading, "It is not
    // from the wiki", a line must not begin "The wiki says", as a placeholder cell's does.
    const found = reason('INV_CLASS_FOUND', { chosen: 'Shark', clsText: 'food', have: 200 });
    const none = reason('INV_CLASS_NONE', { clsText: 'prayer restore' });

    expect(reasonSentence(found)).toBe('Shark is the best food found in your synced bank (200).');
    expect(reasonSentence(none)).toBe('No prayer restore was found in your synced bank.');
    for (const sentence of [found, none].map((each) => reasonSentence(each))) expect(sentence).not.toMatch(/wiki/i);
    // What the bank holds is a fact of the account; that a class has nothing is a warning.
    expect(found).toEqual({ code: 'INV_CLASS_FOUND', params: { chosen: 'Shark', clsText: 'food', have: 200 }, provenance: 'ACCOUNT', severity: 'info' });
    expect(none).toEqual({ code: 'INV_CLASS_NONE', params: { clsText: 'prayer restore' }, provenance: 'ACCOUNT', severity: 'warn' });
    expect(checkReason(found)).toEqual([]);
    expect(checkReason(none)).toEqual([]);

    // The noun of each class of the default list reads behind "the best" and behind "No".
    expect(sentenceOf('INV_CLASS_FOUND', { chosen: 'Super combat potion', clsText: 'melee boost', have: 12 }))
      .toBe('Super combat potion is the best melee boost found in your synced bank (12).');
    expect(sentenceOf('INV_CLASS_FOUND', { chosen: 'Super attack with Super strength', clsText: 'melee boost', have: 1 }))
      .toBe('Super attack with Super strength is the best melee boost found in your synced bank (1).');
    expect(sentenceOf('INV_CLASS_NONE', { clsText: 'Ranged boost' })).toBe('No Ranged boost was found in your synced bank.');
    expect(sentenceOf('INV_CLASS_NONE', { clsText: 'food' })).toBe('No food was found in your synced bank.');
    // A count is a number, and every part of the sentence is needed.
    expect(() => reason('INV_CLASS_FOUND', { chosen: 'Shark', clsText: 'food' })).toThrow(TypeError);
    expect(() => reason('INV_CLASS_FOUND', { clsText: 'food', have: 200 })).toThrow(TypeError);
    expect(() => reason('INV_CLASS_NONE', {})).toThrow(TypeError);
  });
});

describe('reasons: Getting there', () => {
  // Every form is in the sentence table above; this says what that table cannot.
  it('reasons: the new sentences read as 5.3', () => {
    // ROUTE_HINT's list is joined by the catalogue, never by its caller.
    expect(sentenceOf('ROUTE_HINT', { methods: ['Games necklace', 'Wilderness obelisk'], place: 'Callisto' }))
      .toBe('Suggested way to Callisto: Games necklace, then Wilderness obelisk.');
    // The other lists of the section are joined as every list is.
    expect(sentenceOf('ROUTE_ONLY_CONNECTORS', { methods: ['Charter ship'] }))
      .toBe('This way names only Charter ship, which need nothing; GearScape cannot tell what the rest of the way needs, so it is not checked.');
    // before counts ways: a whole number from 0, and 0 is a value.
    expect(() => reason('ROUTE_SUGGESTED', {})).toThrow(TypeError);
    expect(() => reason('ROUTE_SUGGESTED', { before: -1 })).toThrow(RangeError);
    expect(() => reason('ROUTE_SUGGESTED', { before: 1.5 })).toThrow(RangeError);
    expect(reason('ROUTE_SUGGESTED', { before: 0 }).params).toEqual({ before: 0 });
    // A wiki text is put in as it is, braces and markup included.
    expect(sentenceOf('ROUTE_WIKI', { text: HOSTILE })).toBe(HOSTILE);
    expect(sentenceOf('PLACE_NOTE', { text: '{{Fairycode|BKR}} <b>' })).toBe('{{Fairycode|BKR}} <b>');
    // Each refuses a missing required parameter, and a master is the one optional one.
    for (const code of ['ROUTE_NOT_VALIDATED', 'ROUTE_NO_DESTINATION', 'ROUTE_UNKNOWN_DESTINATION', 'ROUTE_OTHER_SPELLING', 'ROUTE_MARKED', 'ROUTE_WIKI', 'ROUTE_NO_SECTION', 'ROUTE_PAGE_NOT_HELD', 'ROUTE_NO_PAGE', 'ROUTE_NOT_READ', 'PLACE_NOTE', 'PLACE_TASK_WIDE', 'PLACE_FROM_OTHER_MONSTERS', 'PLACE_OUTSIDE_WILDERNESS', 'PLACE_NONE']) {
      expect(() => reason(code, {}), code).toThrow(TypeError);
    }
    expect(() => reason('ROUTE_HINT', { place: 'Callisto' })).toThrow(TypeError);
    expect(() => reason('ROUTE_HINT', { methods: [], place: 'Callisto' })).toThrow(TypeError);
    expect(() => reason('PLACE_ASSIGNED', { master: 'Konar quo Maten' })).toThrow(TypeError);
    expect(() => reason('PLACE_ELSEWHERE', { n: 2 })).toThrow(TypeError);
    expect(reason('PLACE_ASSIGNED', { area: 'Taverley Dungeon', master: null }).params).toEqual({ area: 'Taverley Dungeon' });
  });
});

describe('reasons: what "From my bank" leaves out', () => {
  it('INV_NOT_FOUND counts the items of a wiki inventory that were not found, in the form the count asks for', () => {
    const seven = reason('INV_NOT_FOUND', { n: 7 });

    expect(seven).toEqual({ code: 'INV_NOT_FOUND', params: { n: 7 }, provenance: 'ACCOUNT', severity: 'info' });
    expect(reasonSentence(seven)).toBe("7 items from the wiki's inventory were not found in your synced bank.");
    expect(sentenceOf('INV_NOT_FOUND', { n: 1 })).toBe("1 item from the wiki's inventory was not found in your synced bank.");
    expect(checkReason(seven)).toEqual([]);
    // The count is needed: a count that is not known is never said as 0.
    expect(() => reason('INV_NOT_FOUND', {})).toThrow(TypeError);
    expect(() => reason('INV_NOT_FOUND', { n: null })).toThrow(TypeError);
  });

  it('SHOWN_IN_RECOMMENDED names what the wiki page has besides, and the position of the switch that shows it', () => {
    const both = reason('SHOWN_IN_RECOMMENDED', { what: 'both' });

    expect(both).toEqual({ code: 'SHOWN_IN_RECOMMENDED', params: { what: 'both' }, provenance: 'RULE', severity: 'info' });
    for (const what of ['examples', 'inventories', 'both']) {
      // The label of the switch, word for word (SETUP_MODES of setupPanel.js).
      expect(sentenceOf('SHOWN_IN_RECOMMENDED', { what }), what).toMatch(/ are shown in “Recommended \(wiki\)”\.$/);
      expect(checkReason(reason('SHOWN_IN_RECOMMENDED', { what })), what).toEqual([]);
    }
    expect(() => reason('SHOWN_IN_RECOMMENDED', { what: 'loadouts' })).toThrow(RangeError);
    expect(() => reason('SHOWN_IN_RECOMMENDED', {})).toThrow(TypeError);
  });
});

describe('reasons: switches from the bank', () => {
  // Every form is in the sentence table above; this says what that table cannot (the set
  // alternative plan, 5.7, task 2).
  it('reasons: INV_SWITCH_ROLE and INV_SWITCH_AMMO read as written', () => {
    const role = { wikiItem: 'Scorching bow', chosen: 'Toxic blowpipe', kind: 'listed', slot: 'weapon', cls: 'ranged', variant: 'Ranged' };
    // The example of 5.7, word for word.
    expect(sentenceOf('INV_SWITCH_ROLE', role)).toBe('Scorching bow was not found in your synced bank. Toxic blowpipe stands in as the ranged weapon switch: the Ranged setup of this page wears it from your synced bank, and the wiki lists it there.');
    expect(reason('INV_SWITCH_ROLE', role)).toMatchObject({ provenance: 'RULE', severity: 'info' });
    expect(reason('INV_SWITCH_AMMO', { chosen: 'Rune crossbow', wikiItem: 'Scorching bow', fires: 'bolt' })).toMatchObject({ provenance: 'RULE', severity: 'warn' });
    // Each slot by its word.
    const words = { weapon: 'weapon', shield: 'shield', head: 'helm', body: 'body', legs: 'legs', cape: 'cape', neck: 'amulet', hands: 'gloves', feet: 'boots', ring: 'ring', ammo: 'ammunition' };
    for (const [slot, word] of Object.entries(words)) {
      expect(sentenceOf('INV_SWITCH_ROLE', { ...role, slot, cls: 'melee' }), slot).toContain(` stands in as the melee ${word} switch: `);
    }
    // Each kind of ammunition by its word.
    const fired = { arrow: 'arrows', bolt: 'bolts', boltRack: 'bolt racks', javelin: 'javelins', atlatlDart: 'atlatl darts' };
    for (const [kind, word] of Object.entries(fired)) {
      expect(sentenceOf('INV_SWITCH_AMMO', { chosen: 'A', wikiItem: 'B', fires: kind }), kind).toBe(`A fires ${word}, which B does not: bring ${word} for this switch.`);
    }

    // A gear switch needs its slot and the setup; a special-attack weapon the setup. Unknown
    // kinds, slots, classes and ammunition have no sentence.
    expect(() => reason('INV_SWITCH_ROLE', without(role, 'slot'))).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_ROLE', without(role, 'variant'))).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_ROLE', { wikiItem: 'Burning claws', chosen: 'Dragon claws', kind: 'carried' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_ROLE', { ...role, kind: 'guess' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_ROLE', { ...role, slot: 'pocket' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_ROLE', { ...role, cls: 'hybrid' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_ROLE', without(role, 'chosen'))).toThrow(TypeError);
    expect(() => reason('INV_SWITCH_AMMO', { chosen: 'A', wikiItem: 'B' })).toThrow(TypeError);
    expect(() => reason('INV_SWITCH_AMMO', { chosen: 'A', wikiItem: 'B', fires: 'blessing' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_AMMO', { chosen: 'A', wikiItem: 'B', wikiFires: 'other' })).toThrow(RangeError);
    // The further kinds: a version and the bank's own need the slot, the page's the setup as well, and
    // a special-attack weapon for other fights neither.
    expect(() => reason('INV_SWITCH_ROLE', { wikiItem: 'A', chosen: 'B', kind: 'bank' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_ROLE', { wikiItem: 'A', chosen: 'B', kind: 'page', slot: 'head' })).toThrow(RangeError);
    // No sentence of the two says better or worse (rule 20), but for what is the best by GearScape's
    // own estimate, which says so.
    for (const [code, params] of SENTENCES.filter(([each, given]) => ['INV_SWITCH_ROLE', 'INV_SWITCH_AMMO'].includes(each) && given.kind !== 'bank')) {
      expect(sentenceOf(code, params), code).not.toMatch(/\b(?:better|worse|stronger|weaker|best|damage|dps)\b/i);
    }
  });
});

describe('reasons: a held switch that gives way to a better item of the bank', () => {
  it('INV_SWITCH_BETTER refuses a basis, a slot, a style or a use no sentence has, and counts that are not whole', () => {
    const order = { wikiItem: 'A', chosen: 'B', basis: 'order', slot: 'legs', cls: 'magic', lists: 5, shared: 5 };
    expect(reason('INV_SWITCH_BETTER', order)).toMatchObject({ provenance: 'RULE', severity: 'info' });
    expect(() => reason('INV_SWITCH_BETTER', { ...order, basis: 'guess' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_BETTER', { ...order, slot: 'weapon' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_BETTER', { ...order, cls: 'hybrid' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_BETTER', { ...order, shared: undefined })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_BETTER', { ...order, metric: 'magic attack', value: 3, than: 2 })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_BETTER', { ...order, basis: 'bonus', lists: undefined, shared: undefined, metric: 'magic attack', value: 3 })).toThrow(RangeError);
    const special = { wikiItem: 'Dragon dagger', chosen: 'Dragon claws', basis: 'special', use: 'damage', lists: 43, shared: 43 };
    expect(reason('INV_SWITCH_BETTER', special)).toMatchObject({ provenance: 'RULE' });
    expect(() => reason('INV_SWITCH_BETTER', { ...special, use: 'skill' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_BETTER', { ...special, lists: undefined })).toThrow(RangeError);
  });
});

describe('reasons: the cells the bank takes over', () => {
  it('reasons: INV_COVERED, INV_SWITCH_SWAP, INV_SUB_SHORT and INV_SPARE refuse what no sentence has', () => {
    // Every form is in the sentence table above; this says what that table cannot.
    for (const code of ['INV_COVERED', 'INV_SWITCH_SWAP', 'INV_SUB_SHORT', 'INV_SPARE']) {
      const [, params] = SENTENCES.find(([each]) => each === code);
      expect(reason(code, params), code).toMatchObject({ provenance: 'RULE', severity: 'info' });
    }
    expect(() => reason('INV_COVERED', { wikiItem: 'A', by: 'B', how: 'stood' })).toThrow(RangeError);
    expect(() => reason('INV_COVERED', { wikiItem: 'A', how: 'worn' })).toThrow(TypeError);
    const swap = { worn: 'A', chosen: 'B', slot: 'weapon', style: 'magic', variant: 'C' };
    expect(() => reason('INV_SWITCH_SWAP', { ...swap, style: 'hybrid' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_SWAP', { ...swap, slot: 'pocket' })).toThrow(RangeError);
    // A better item than the setup of the page wears says why, by the lists or by a bonus, whole.
    expect(() => reason('INV_SWITCH_SWAP', { ...swap, instead: 'D' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_SWAP', { ...swap, instead: 'D', metric: 'magic attack', value: 3 })).toThrow(RangeError);
    expect(reason('INV_SWITCH_SWAP', { ...swap, instead: 'D', lists: 5, shared: 5 })).toMatchObject({ provenance: 'RULE' });
    // Both counts or neither.
    expect(() => reason('INV_SUB_SHORT', { wikiItem: 'A', chosen: 'B', clsText: 'food', have: 2 })).toThrow(RangeError);
    expect(() => reason('INV_SUB_SHORT', { wikiItem: 'A', chosen: 'B', clsText: 'food', need: 2 })).toThrow(RangeError);
    const spare = { wikiItem: 'A', chosen: 'Shark' };
    expect(() => reason('INV_SPARE', { ...spare, why: 'guess' })).toThrow(RangeError);
    expect(() => reason('INV_SPARE', { ...spare, why: 'worn' })).toThrow(RangeError);
    expect(() => reason('INV_SPARE', { ...spare, why: 'short', have: 1 })).toThrow(RangeError);
  });
});

describe('reasons: the forced walk', () => {
  // Every form is in the sentence table above; this says what that table cannot (the set
  // alternative plan, 5.7, task 6).
  it('reasons: SET_COMPANION and SET_PIECE_FOR read as written', () => {
    // The words of 5.7, word for word.
    expect(sentenceOf('SET_COMPANION', { set: 'obsidian armour', need: 'weapon' })).toBe('Worn for the obsidian armour set, whose bonus the wiki gives only with this weapon.');
    expect(sentenceOf('SET_COMPANION', { set: 'Ahrim', need: 'noted', item: "Ahrim's staff" })).toBe("Worn with the Ahrim set, as the wiki's note on Ahrim's staff for this setup asks.");
    expect(sentenceOf('SET_PIECE_FOR', { ownedName: 'Void knight robe', wikiName: 'Elite void robe', set: 'Void Knight' }))
      .toBe("Your Void knight robe counts for the Void Knight set in the place of the wiki's Elite void robe.");
    expect(reason('SET_COMPANION', { set: 'crystal armour', need: 'weapon' })).toMatchObject({ provenance: 'WIKI', severity: 'info' });
    expect(reason('SET_PIECE_FOR', { ownedName: 'A', wikiName: 'B', set: 'C' })).toMatchObject({ provenance: 'RULE', severity: 'info' });

    // A note names the item it stands on; a need no sentence has is refused.
    expect(() => reason('SET_COMPANION', { set: "Karil's", need: 'noted' })).toThrow(TypeError);
    expect(() => reason('SET_COMPANION', { set: "Karil's", need: 'shield' })).toThrow(RangeError);
    expect(() => reason('SET_COMPANION', { need: 'weapon' })).toThrow(TypeError);
    expect(() => reason('SET_PIECE_FOR', { ownedName: 'Void knight top', set: 'Void Knight' })).toThrow(TypeError);
    // No sentence of the two says better or worse (rule 20).
    for (const [code, params] of SENTENCES.filter(([each]) => ['SET_COMPANION', 'SET_PIECE_FOR'].includes(each))) {
      expect(sentenceOf(code, params), code).not.toMatch(/\b(?:better|worse|stronger|weaker|best|damage|dps)\b/i);
    }
  });
});

describe('reasons: set tabs', () => {
  // The codes of 5.7 of the set alternative plan (tasks 2, 6, 7 and 8), and SKIP_SET_NOT_USED,
  // which task 7 rewords.
  const SET_CODES = [
    'INV_SWITCH_ROLE', 'INV_SWITCH_AMMO', 'SET_COMPANION', 'SET_PIECE_FOR', 'SET_TAB', 'SET_NO_COMPARE', 'SET_EFFECT', 'SET_CHARGE_FIRST', 'SET_TASK_HELM', 'SET_OFFERED', 'VOID_NOT_LISTED',
    'SKIP_SET_NOT_USED', 'SWITCHES_TAB', 'SWITCHES_OFFERED', 'INV_SWITCH_STYLE', 'SWITCHES_OVERFLOW', 'SWITCH_MISSING',
  ];

  it('reasons: the forms of task 7 read as written', () => {
    // Every form is in the sentence table above; this says what that table cannot.
    expect(reason('SET_TAB', { set: 'A', base: 'B' })).toMatchObject({ provenance: 'RULE', severity: 'info' });
    expect(reason('SET_NO_COMPARE', { set: 'A' })).toMatchObject({ provenance: 'RULE', severity: 'info' });
    expect(reason('SET_TASK_HELM', { set: 'A', helmet: 'B', task: 'C' })).toMatchObject({ provenance: 'RULE', severity: 'warn' });
    expect(reason('SET_OFFERED', { sets: ['A'], tabs: ['B'] })).toMatchObject({ provenance: 'ACCOUNT', severity: 'info' });
    expect(reason('VOID_NOT_LISTED', { activity: 'A' })).toMatchObject({ provenance: 'WIKI', severity: 'info' });
    // The effect is the wiki's line, with the set's page; a line that ends a sentence of its own
    // ends this one.
    const effect = reason('SET_EFFECT', { set: 'Karil', effect: 'Tainted Shot: a 25% chance.' }, 'https://oldschool.runescape.wiki/w/Barrows_equipment');
    expect(effect).toMatchObject({ provenance: 'WIKI', severity: 'info', sourceUrl: 'https://oldschool.runescape.wiki/w/Barrows_equipment' });
    expect(reasonSentence(effect)).toBe("The wiki on the Karil set: Tainted Shot: a 25% chance.");
    // Three sets, joined as a list is: commas, then "and"; each tab label in quotation marks.
    expect(sentenceOf('SET_OFFERED', { sets: ['A', 'B', 'C'], tabs: ['X · A', 'X · B', 'X · C'] })).toBe(
      'The full A, B and C sets were found in your synced bank, and the wiki lists their pieces for this setup. The setups “X · A”, “X · B” and “X · C” under More setups wear them.',
    );
    // One set as a plain value, not a list, reads as a list of one.
    expect(sentenceOf('SET_OFFERED', { sets: 'A', tabs: 'X · A' })).toBe(
      'The full A set was found in your synced bank, and the wiki lists its pieces for this setup. The setup “X · A” under More setups wears it.',
    );
    // A set for each tab: lists of two lengths are refused, and so is an empty one.
    expect(() => reason('SET_OFFERED', { sets: ['A'], tabs: ['X · A', 'X · B'] })).toThrow(RangeError);
    expect(() => reason('SET_OFFERED', { sets: [], tabs: ['X · A'] })).toThrow(TypeError);
    // A set tab names the set and its base; the warning its task and helmet.
    expect(() => reason('SET_TAB', { set: 'A' })).toThrow(TypeError);
    expect(() => reason('SET_TASK_HELM', { set: 'A', task: 'C' })).toThrow(TypeError);
    expect(() => reason('SET_EFFECT', { set: 'A' })).toThrow(TypeError);
  });

  it('reasons: the forms of task 8 read as written', () => {
    // Every form is in the sentence table above; this says what that table cannot.
    expect(reason('SWITCHES_TAB', { helm: 'A', styles: ['ranged'], grid: 'B' })).toMatchObject({ provenance: 'RULE', severity: 'info' });
    expect(reason('SWITCHES_OFFERED', { tab: 'A', styles: ['magic', 'ranged'], grid: 'B' })).toMatchObject({ provenance: 'ACCOUNT', severity: 'info' });
    expect(reason('INV_SWITCH_STYLE', { item: 'A', part: 'weapon', style: 'ranged', variant: 'B' })).toMatchObject({ provenance: 'RULE', severity: 'info' });
    expect(reason('SWITCHES_OVERFLOW', { n: 1, m: 1 })).toMatchObject({ provenance: 'RULE', severity: 'warn' });
    expect(reason('SWITCH_MISSING', { style: 'magic', variant: 'B' })).toMatchObject({ provenance: 'ACCOUNT', severity: 'info' });
    // One class as a plain value reads as a list of one; three as a list.
    expect(sentenceOf('SWITCHES_TAB', { helm: 'Void mage helm', styles: 'ranged', grid: 'G' })).toContain('carries the switches for ranged of the wiki');
    expect(sentenceOf('SWITCHES_OFFERED', { tab: 'T', styles: ['melee', 'ranged', 'magic'], grid: 'G' })).toContain('with the helms for melee, ranged and magic was found');
    // A part, a class or a weapon no sentence has is refused; the ammunition and the shield name the
    // weapon they go with, and the weapon itself names none.
    const style = { item: 'A', part: 'ammo', style: 'ranged', variant: 'B', weapon: 'C' };
    expect(() => reason('INV_SWITCH_STYLE', { ...style, part: 'helm' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_STYLE', { ...style, style: 'hybrid' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_STYLE', { ...style, part: 'weapon' })).toThrow(RangeError);
    expect(() => reason('INV_SWITCH_STYLE', { ...style, weapon: undefined })).toThrow(TypeError);
    expect(() => reason('INV_SWITCH_STYLE', { ...style, part: 'shield', weapon: undefined })).toThrow(TypeError);
    // The counts: at least one switch, no fewer than none pushed, and of the switches below the grid
    // at least one and no more than were added; with none pushed, how many are below.
    expect(() => reason('SWITCHES_OVERFLOW', { n: 0, m: 1 })).toThrow(RangeError);
    expect(() => reason('SWITCHES_OVERFLOW', { n: 2, m: -1 })).toThrow(RangeError);
    expect(() => reason('SWITCHES_OVERFLOW', { n: 2, m: 0 })).toThrow(RangeError);
    expect(() => reason('SWITCHES_OVERFLOW', { n: 2, m: 1, k: 3 })).toThrow(RangeError);
    expect(() => reason('SWITCHES_OVERFLOW', { n: 2, m: 1, k: 0 })).toThrow(RangeError);
    expect(() => reason('SWITCHES_OVERFLOW', { n: 1.5, m: 1 })).toThrow(RangeError);
    // A class is one of the three.
    expect(() => reason('SWITCHES_TAB', { helm: 'A', styles: ['ranged', 'hybrid'], grid: 'B' })).toThrow(RangeError);
    expect(() => reason('SWITCHES_OFFERED', { tab: 'A', styles: ['none'], grid: 'B' })).toThrow(RangeError);
    expect(() => reason('SWITCH_MISSING', { style: 'hybrid', variant: 'B' })).toThrow(RangeError);
    expect(() => reason('SWITCH_MISSING', { style: 'ranged' })).toThrow(TypeError);
  });

  it('reasons: no sentence of 5.7 says better, worse, stronger or more damage', () => {
    const rows = SENTENCES.filter(([code]) => SET_CODES.includes(code));
    expect(new Set(rows.map(([code]) => code))).toEqual(new Set(SET_CODES));
    // What stands in as the bank's best by GearScape's own estimate says so (the no-blank-cells work).
    // Two phrases are no claim of worth: SET_NO_COMPARE says that GearScape does not say which is
    // better, and SKIP_SET_NOT_USED speaks of the coverage of the wiki's list. SET_EFFECT carries
    // the wiki's own line ({effect}), which the table above fills with a line of no such word.
    const said = (sentence) => sentence.replace('does not say which is better', '').replace('is covered no better than', '');
    for (const [code, params] of rows.filter(([, given]) => given.kind !== 'bank')) {
      expect(said(sentenceOf(code, params)), code).not.toMatch(/\b(?:better|worse|stronger|weaker|best|more damage|dps)\b/i);
    }
  });
});

describe('reasons: Wilderness risk', () => {
  // Every form is in the sentence table above (T1); this says what that table cannot.
  const wildernessRows = () => SENTENCES.filter(([code]) => WILDERNESS_CODES.includes(code) || ['KEEP_EMPTY', 'FILL_STAT'].includes(code));

  it('reasons: every new code and form reads as 5.4', () => {
    for (const [code, params] of wildernessRows()) {
      const sentence = sentenceOf(code, params);
      // No placeholder is left open, and no sentence says what the user owns.
      expect(sentence, code).not.toMatch(/\{[A-Za-z0-9]+\}|undefined|null|NaN/);
      expect(sentence, code).not.toMatch(/\byou (?:do not |don't |don’t )?own\b/i);
      expect(checkReason(reason(code, params)), code).toEqual([]);
    }
    // A form no setting, zone, cause or role has is refused.
    expect(() => reason('WILDERNESS_BOSS', { zone: 'deep', minLevel: 35 })).toThrow(RangeError);
    expect(() => reason('WILDERNESS_BOSS', { zone: 'in', minLevel: 40, maxLevel: 35 })).toThrow(RangeError);
    expect(() => reason('WILDERNESS_BOSS', { zone: 'in' })).toThrow(TypeError);
    for (const kept of [2, 5, -1]) {
      expect(() => reason('RISK_MODE', { kept, limit: 25000 }), String(kept)).toThrow(RangeError);
      expect(() => reason('RISK_TOTAL', { gp: 1000, kept }), String(kept)).toThrow(RangeError);
      expect(() => reason('RISK_KEPT_RULE', { setting: kept }), String(kept)).toThrow(RangeError);
    }
    // With nothing kept no item is meant to be kept.
    for (const code of ['RISK_KEPT', 'RISK_KEPT_FREE']) expect(() => reason(code, { kept: 0 }), code).toThrow(RangeError);
    // A gain needs its bonus, and an item it is measured over needs the gain.
    expect(() => reason('RISK_KEPT', { kept: 3, gain: 6 })).toThrow(RangeError);
    expect(() => reason('RISK_KEPT', { kept: 3, metric: 'strength bonus' })).toThrow(RangeError);
    expect(() => reason('RISK_KEPT', { kept: 3, over: 'Unholy book' })).toThrow(RangeError);
    expect(() => reason('RISK_PVM_DEATH', { zone: 'task' })).toThrow(RangeError);
    // The way to a skilling place has no instance to die in.
    expect(() => reason('RISK_PVM_DEATH', { zone: 'approach', place: true })).toThrow(RangeError);
    expect(() => reason('RISK_SPECIAL_LEFT', { items: ['Voidwaker'], cause: 'price' })).toThrow(RangeError);
    // The forms limit and unknown name the limit; the others need none.
    expect(() => reason('RISK_SPECIAL_LEFT', { items: ['Voidwaker'], cause: 'limit' })).toThrow(TypeError);
    expect(() => reason('RISK_SPECIAL_LEFT', { items: ['Voidwaker'], cause: 'unknown' })).toThrow(TypeError);
    expect(() => reason('RISK_WEAPON_UNKEPT', { item: 'Abyssal whip', gp: 1, role: 'weapon' })).toThrow(RangeError);
    expect(() => reason('RISK_WEAPON_UNKEPT', { item: 'Slayer helmet (i)', gp: 1, role: 'required' })).toThrow(TypeError);
    // The stage 3b part 1 plan, 5.1: the role cheapest names the limit, and no cheaper weapon.
    expect(() => reason('RISK_WEAPON_UNKEPT', { item: "Iban's staff (u)", gp: 1, role: 'cheapest' })).toThrow(TypeError);
    // RISK_AMMO's fill only with over (the review of the built work, finding 1).
    expect(() => reason('RISK_AMMO', { item: 'Dragon arrow', gp: 1100, stack: 100, stackGp: 110000, limit: 25000, fill: true })).toThrow(RangeError);
    expect(() => reason('RISK_WEAPON_UNKEPT', { item: "Iban's staff (u)", gp: 1, role: 'cheapest', limit: 25000, cheaper: 'Rune scimitar', cheaperGp: 1 })).toThrow(RangeError);
    // WILDERNESS_TASK says one of the two; over says the stack and the limit.
    expect(() => reason('WILDERNESS_TASK', {})).toThrow(TypeError);
    expect(() => reason('RISK_AMMO', { item: 'Ruby bolts (e)', gp: 1, over: true })).toThrow(RangeError);
    expect(() => reason('RISK_AMMO', { item: 'Ruby bolts (e)', gp: 1, stack: 100, stackGp: 100, limit: 25000, over: false })).toThrow(RangeError);
    expect(() => reason('SKIP_RISK_AMMO', { item: 'Ruby bolts (e)', gp: '1', stack: 100, limit: 25000 })).toThrow(TypeError);
    expect(() => reason('RISK_AMMO_NO_PRICE', { item: 'Ruby bolts (e)', stack: 100 })).toThrow(TypeError);
    expect(() => reason('RISK_LOSS', { basis: 'unknown' })).toThrow(RangeError);
    expect(() => reason('RISK_LOSS', { basis: 'repair' })).toThrow(TypeError);
    expect(() => reason('RISK_LOSS', { basis: 'converted', gp: 1 })).toThrow(TypeError);
    expect(() => reason('SKIP_RISK_LIMIT', { item: 'Fighter torso', gp: 1, limit: 25000, basis: 'gone' })).toThrow(RangeError);
    // RISK_INV_ITEM says one of the four things it may know.
    expect(() => reason('RISK_INV_ITEM', { item: 'Ferocious gloves', limit: 25000, gp: 1, value: 1 })).toThrow(RangeError);
    expect(() => reason('RISK_INV_ITEM', { item: 'Fighter torso', limit: 25000, gone: true, value: 65006 })).toThrow(RangeError);
    expect(() => reason('RISK_INV_ITEM', { item: 'Fighter torso', limit: 25000, gone: false })).toThrow(RangeError);
    expect(() => reason('RISK_INV_ITEM', { item: 'Fighter torso', gone: true })).toThrow(TypeError);
    expect(() => reason('RISK_SETTING_HELP', { setting: 'switch' })).toThrow(RangeError);
    expect(() => reason('KEEP_EMPTY', { why: 'riskLimit' })).toThrow(TypeError);
  });

  it('reasons: RISK_BUY writes each item with its price, and refuses lists of two lengths', () => {
    expect(sentenceOf('RISK_BUY', { items: ['Rune boots'], prices: [6800], limit: 10000 }))
      .toBe("The wiki's choices for this slot that cost 10,000 gp or less: Rune boots (about 6.8K gp).");
    // A price of 0 is a price.
    expect(sentenceOf('RISK_BUY', { items: ['Climbing boots', 'Rune boots'], prices: [617, 0], limit: 25000 }))
      .toBe("The wiki's choices for this slot that cost 25,000 gp or less: Climbing boots (about 617 gp), Rune boots (about 0 gp).");
    expect(() => reason('RISK_BUY', { items: ['Rune boots', 'Climbing boots'], prices: [6800], limit: 25000 })).toThrow(TypeError);
    expect(() => reason('RISK_BUY', { items: ['Rune boots'], prices: [6800, 617], limit: 25000 })).toThrow(TypeError);
    expect(() => reason('RISK_BUY', { items: 'Rune boots', prices: 6800, limit: 25000 })).toThrow(TypeError);
    expect(() => reason('RISK_BUY', { items: ['Rune boots'], prices: ['6.8K'], limit: 25000 })).toThrow(TypeError);
    expect(() => reason('RISK_BUY', { items: ['Rune boots'], limit: 25000 })).toThrow(TypeError);
    // checkReason reports a pair that drifted apart after the reason was built.
    const built = reason('RISK_BUY', { items: ['Rune boots'], prices: [6800], limit: 25000 });
    expect(checkReason({ ...built, params: { ...built.params, prices: [6800, 1] } })).toEqual([
      'RISK_BUY: items and prices must be lists of one length, each price a number',
    ]);
  });

  it('reasons: a limit is written in full and a price as about', () => {
    expect(sentenceOf('RISK_MODE', { kept: 3, limit: 100000 })).toContain('more than 100,000 gp to lose');
    expect(sentenceOf('SKIP_RISK_LIMIT', { item: 'Helm of Neitiznot', gp: 44812.5, limit: 50000, basis: 'price' }))
      .toBe('Helm of Neitiznot: about 44.8K gp, more than your limit of 50,000 gp for an item that is not kept.');
    expect(sentenceOf('RISK_LOSS_PRICE', { gp: 6812 })).toBe('If it is not kept: about 6.81K gp.');
    // The game's value of an untradeable item is a figure of the wiki, written in full.
    expect(sentenceOf('RISK_LOSS_UNKNOWN', { value: 100000 })).toBe('Not counted: it cannot be traded and GearScape has no wiki rule for it. The game values it at 100,000 gp.');
    expect(sentenceOf('KEEP_EMPTY', { why: 'riskLimit', limit: 10000 })).toContain('your limit of 10,000 gp');
    // A limit, a value, a level or a price that is no number is refused.
    expect(() => reason('RISK_MODE', { kept: 3, limit: '25,000' })).toThrow(TypeError);
    expect(() => reason('RISK_LOSS_PRICE', { gp: '7.4K' })).toThrow(TypeError);
    expect(() => reason('RISK_LOSS_UNKNOWN', { value: '300' })).toThrow(TypeError);
    expect(() => reason('WILDERNESS_BOSS', { zone: 'in', minLevel: '35' })).toThrow(TypeError);
    expect(() => reason('RISK_KEPT', { kept: 3, gain: '6', metric: 'strength bonus' })).toThrow(TypeError);
    expect(() => reason('FILL_STAT', { basis: 'slotStat', metric: 'prayer bonus', value: 3, limit: '25000' })).toThrow(TypeError);
  });

  it('reasons: the forms of 5.1 read as written', () => {
    // The stage 3b part 1 plan, 5.1, typed from its table. "Today's sentence" is the one of the
    // forms above; only what the plan adds is spelt out here.
    const AMMO_RULE = ' Ammunition is picked so that 100 of it cost 25,000 gp or less where such is found.';
    expect(sentenceOf('RISK_WEAPON_UNKEPT', { item: 'Abyssal whip', gp: 786126.5, role: 'cheapest', limit: 25000 })).toBe(
      "Nothing is kept with this setting, and no weapon of the wiki's list for this setup that was found in your synced bank costs 25,000 gp or less to lose, so GearScape picks the one that costs least: Abyssal whip. About 786K gp of the figure is the weapon.",
    );
    expect(sentenceOf('RISK_MODE', { kept: 0, limit: 25000 })).toBe(
      `Picked for risk: nothing is kept with this setting, so everything you wear costs 25,000 gp or less to lose, the weapon too where one of the wiki's list for this setup is found that does.${AMMO_RULE}`,
    );
    expect(sentenceOf('RISK_MODE', { kept: 0, limit: 25000, required: ['Slayer helmet (i)'] })).toBe(
      `Picked for risk: nothing is kept with this setting, so everything you wear, apart from Slayer helmet (i), which this setup needs, costs 25,000 gp or less to lose, the weapon too where one of the wiki's list for this setup is found that does.${AMMO_RULE}`,
    );
    for (const kept of [1, 3, 4]) {
      const sentence = sentenceOf('RISK_MODE', { kept, limit: 25000 });
      expect(sentence, String(kept)).toMatch(/^Picked for risk: at most /);
      expect(sentence, String(kept)).toContain(' The weapon is never swapped for a cheaper one.');
      expect(sentence.endsWith(`The weapon is never swapped for a cheaper one.${AMMO_RULE}`), String(kept)).toBe(true);
    }
    // The form for 0 swaps the weapon where a listed one is found under the limit: it no longer
    // says the weapon is never swapped.
    expect(sentenceOf('RISK_MODE', { kept: 0, limit: 25000 })).not.toContain('never swapped');
    const ammoOver = sentenceOf('RISK_AMMO', { item: 'Ruby dragon bolts (e)', gp: 2768, stack: 100, stackGp: 276800, limit: 25000, over: true });
    expect(ammoOver.endsWith(" No ammunition of the wiki's list for this setup that was found in your synced bank costs 25,000 gp or less for 100, so GearScape picks the one that costs least.")).toBe(true);
    expect(sentenceOf('RISK_AMMO_NO_PRICE', { item: 'Test bolts', stack: 100, limit: 25000 }))
      .toBe('Not in the figure: GearScape has no price for Test bolts, so it could not hold this ammunition to your limit of 25,000 gp for 100.');
    expect(sentenceOf('SKIP_RISK_AMMO', { item: 'Ruby dragon bolts (e)', gp: 276800, stack: 100, limit: 25000 }))
      .toBe('Ruby dragon bolts (e): 100 of them cost about 277K gp, more than your limit of 25,000 gp.');
    expect(sentenceOf('SKIP_RISK_AMMO', { item: 'Test bolts', stack: 100, limit: 25000 }))
      .toBe('Test bolts: GearScape has no price for it, so it cannot tell whether 100 of them cost 25,000 gp or less.');
    // WILDERNESS_TASK: the master where one is given, today's sentence; else the location.
    expect(sentenceOf('WILDERNESS_TASK', { master: 'Krystilia', location: 'Wilderness' })).toBe('Krystilia assigned this task, so it must be done in the Wilderness.');
    expect(sentenceOf('WILDERNESS_TASK', { location: 'Wilderness Slayer Cave' })).toBe('This task is for Wilderness Slayer Cave, so it must be done in the Wilderness.');
    expect(REASON_CODES.WILDERNESS_TASK).toMatchObject({ provenance: 'ACCOUNT', severity: 'warn' });
    for (const code of ['SKIP_RISK_AMMO', 'RISK_AMMO_NO_PRICE']) expect(REASON_CODES[code], code).toMatchObject({ provenance: 'RULE', severity: 'info' });
    expect(sentenceOf('RISK_SETTING_HELP', { setting: 'kept' })).toBe('Used for Wilderness bosses, and for Slayer tasks from Krystilia or for a place in the Wilderness.');
    expect(sentenceOf('RISK_SETTING_HELP', { setting: 'limit' })).toContain('the weapon while at least one item is kept');
  });

  it('reasons: RISK_LAIR_FEE is no code', () => {
    expect(Object.hasOwn(REASON_CODES, 'RISK_LAIR_FEE')).toBe(false);
    expect(() => reason('RISK_LAIR_FEE')).toThrow(RangeError);
  });

  it('reasons: the provenance follows what a sentence states', () => {
    // GearScape's prices are no wiki fact (finding 10).
    expect(REASON_CODES.RISK_LOSS_PRICE.provenance).toBe('ESTIMATE');
    expect(REASON_CODES.RISK_BUY.provenance).toBe('ESTIMATE');
    expect(REASON_CODES.RISK_LOSS.provenance).toBe('WIKI');
    expect(() => reason('RISK_LOSS', { basis: 'price', gp: 7400 })).toThrow(RangeError);
    // A help text of the settings states no wiki rule: RISK_KEPT_RULE says that one.
    expect(REASON_CODES.RISK_SETTING_HELP.provenance).toBe('RULE');
    for (const setting of ['kept', 'limit']) {
      for (const part of sentenceOf('RISK_SETTING_HELP', { setting }).split(/(?<=\.)\s+/)) expect(part, setting).not.toMatch(/^The wiki/);
    }
    // Every estimate says it is one.
    const estimates = SENTENCES.filter(([code]) => WILDERNESS_CODES.includes(code) && REASON_CODES[code].provenance === 'ESTIMATE');
    expect([...new Set(estimates.map(([code]) => code))].sort()).toEqual(['RISK_BUY', 'RISK_INV_TOTAL', 'RISK_KEPT', 'RISK_KEPT_FREE', 'RISK_LOSS_PRICE', 'RISK_REQUIRED_BUY', 'RISK_TOTAL']);
    for (const [code, params] of estimates) expect(sentenceOf(code, params), code).toMatch(/GearScape's prices|\babout\b/);
  });

  it('reasons: RISK_PVM_DEATH approach speaks of an instance and of the gravestone bug', () => {
    const approach = sentenceOf('RISK_PVM_DEATH', { zone: 'approach' });

    expect(approach).toMatch(/^If the boss kills you in an instance: /);
    expect(approach).toContain('the instance collapses');
    expect(approach).toContain('a gravestone outside the lever');
    expect(approach).toContain('a player killer can use a bug to take the items in your gravestone');
    // Not said of a death in the Wilderness itself.
    expect(sentenceOf('RISK_PVM_DEATH', { zone: 'in' })).not.toMatch(/instance|bug/);
  });
});

// The sentences of progress (the stage 3b part 1 plan, 5.8; the amendment's 9.11).
describe('reasons: progress', () => {
  it('reasons: the codes of goals and requirements read as 5.8 writes them, with their provenance', () => {
    // What the sync says is ACCOUNT, what the wiki says WIKI, GearScape's rules RULE, its order and
    // weights ESTIMATE (D24).
    const provenance = Object.fromEntries(PROGRESS_CODES.slice(0, 19).map((code) => [code, REASON_CODES[code].provenance]));
    expect(provenance).toEqual({
      GOAL_MET: 'ACCOUNT', GOAL_MISSING: 'ACCOUNT', GOAL_UNKNOWN: 'ACCOUNT', GOAL_LEADS_TO: 'RULE', GOAL_REWARDS: 'WIKI', GOAL_ORDER: 'ESTIMATE',
      GOAL_STATE_UNKNOWN: 'ACCOUNT', GOAL_WHY: 'ESTIMATE', GOAL_SOFT: 'RULE', GOAL_SLAYER: 'ACCOUNT', GOAL_SKILL: 'ACCOUNT', GOAL_XP: 'ACCOUNT',
      GOAL_CA_POINTS: 'ACCOUNT', GOAL_NONE: 'ACCOUNT', REQ_MARKED: 'ACCOUNT', REQ_BOOSTABLE: 'WIKI', REQ_TO_START: 'WIKI',
      REQ_CHOICE_MISSING: 'ACCOUNT', REQ_CHOICE_UNKNOWN: 'ACCOUNT',
    });
    // Only a missing hard requirement blocks; what the sync cannot give is a warning (task 8).
    expect(PROGRESS_CODES.filter((code) => REASON_CODES[code].severity !== 'info'))
      .toEqual(['GOAL_MISSING', 'REQ_CHOICE_MISSING', 'REQ_CHOICE_UNKNOWN', 'QUEST_STATES_UNKNOWN', 'DIARY_UNKNOWN', 'CA_UNKNOWN', 'CA_TASKS_OFF']);

    // GOAL_WHY: each part, in its order, joined by commas and "and".
    const why = (terms, params = {}) => sentenceOf('GOAL_WHY', { form: 'terms', terms, ...params });
    expect(why(['met'])).toBe('Stands here because every requirement is met.');
    expect(why(['met', 'leads', 'rate', 'quick'], { n: 2, gp: 2500000, length: 'very short' }))
      .toBe("Stands here because every requirement is met, it is needed for 2 other steps, the wiki's guide gives about 2.5M gp an hour and it is a very short quest.");
    expect(why(['far', 'points'], { need: 1100 })).toBe('Stands here because much of what it needs is not met yet or not known and 1,100 points take you to the next tier.');
    // What keeps a step whose every requirement is met out of Do now (the review of the built work,
    // finding 6): advice, or the boss list's caution, each in the place of "met".
    expect(why(['advice', 'leads', 'quick'], { n: 8, length: 'short' }))
      .toBe("Stands here because every requirement is met, but the wiki's advice for it is not met or not confirmed yet, it is needed for 8 other steps and it is a short quest.");
    expect(why(['caution', 'learn'])).toBe('Stands here because every requirement is met, but the boss list shows it under Caution and it is on the next tier of the Bossing Ladder with a boss you are ready for and have not killed.');
    expect(() => reason('GOAL_WHY', { form: 'terms', terms: ['met', 'advice'] })).toThrow(RangeError);
  });

  it('reasons: GOAL_WHY is refused for terms out of their order, without one of how near the account is, and for a form of another kind', () => {
    const refused = [
      { form: 'terms', terms: ['leads', 'met'], n: 2 },
      { form: 'terms', terms: ['leads'], n: 2 },
      { form: 'terms', terms: ['met', 'close'] },
      { form: 'terms', terms: ['met', 'quick', 'points'], need: 3 },
      { form: 'terms', terms: ['met', 'fast'] },
      { form: 'terms', terms: ['met', 'met'] },
      { form: 'terms', terms: ['met'], seat: 'diary' },
      { form: 'capped', terms: ['met'] },
      { form: 'capped', seat: 'ca' },
      { form: 'seat', seat: 'quest' },
      { form: 'seat', seat: 'diary', terms: ['met'] },
      { form: 'other' },
    ];
    for (const params of refused) expect(() => reason('GOAL_WHY', params), JSON.stringify(params)).toThrow(RangeError);
    // A part that needs a number does not stand without it.
    expect(() => reason('GOAL_WHY', { form: 'terms', terms: ['met', 'leads'] })).toThrow('placeholder {n} has no value');
    expect(() => reason('GOAL_WHY', { form: 'terms', terms: ['met', 'rate'] })).toThrow('placeholder {gp} has no value');
    expect(() => reason('GOAL_WHY', { form: 'terms', terms: ['close', 'points'] })).toThrow('placeholder {need} has no value');
    expect(() => reason('GOAL_WHY', { form: 'terms', terms: ['met', 'leads'], n: '3' })).toThrow('must be a number');
    // A form whose parameter is missing names the form.
    expect(() => reason('GOAL_WHY', { form: 'seat' })).toThrow('no sentence for form "seat"');
    expect(() => reason('GOAL_WHY', { form: 'terms' })).toThrow('no sentence for form "terms"');
  });

  it('reasons: GOAL_STATE_UNKNOWN has a sentence for a quest, a diary tier and an unlock, and for nothing else', () => {
    for (const kind of ['quest', 'diary', 'unlock']) expect(checkReason(reason('GOAL_STATE_UNKNOWN', { kind })), kind).toEqual([]);
    for (const kind of ['ca', 'boss', 'Quest']) expect(() => reason('GOAL_STATE_UNKNOWN', { kind }), kind).toThrow(RangeError);
    expect(() => reason('GOAL_STATE_UNKNOWN')).toThrow(TypeError);
  });

  it('reasons: GOAL_SKILL with and without confirm, and a list with more only where more is above 0', () => {
    const skill = { skill: 'Agility', level: 70, items: ['Easy Western Provinces Diary'] };
    expect(sentenceOf('GOAL_SKILL', skill)).toBe('With Agility 70, nothing would be missing any more for Easy Western Provinces Diary.');
    expect(sentenceOf('GOAL_SKILL', { ...skill, confirm: ['Reach 30 chompy or jubbly bird kills', 'Access to the Test Lair'] }))
      .toBe('With Agility 70, nothing would be missing any more for Easy Western Provinces Diary, apart from what only you can confirm: Reach 30 chompy or jubbly bird kills, Access to the Test Lair.');
    for (const code of ['GOAL_MISSING', 'GOAL_UNKNOWN', 'GOAL_SOFT']) {
      for (const more of [0, -1, 1.5]) expect(() => reason(code, { items: ['Agility 70'], more }), `${code} ${more}`).toThrow(RangeError);
    }
    expect(() => reason('GOAL_SKILL', { ...skill, more: 0 })).toThrow(RangeError);
    // An optional count that is not there is no hole.
    expect(sentenceOf('GOAL_MISSING', { items: ['Agility 70'], more: null })).toBe('Missing: Agility 70.');
  });

  it('reasons: the codes of panels and views read as 5.8 writes them, with their provenance', () => {
    // What the sync says is ACCOUNT (the counts held, the gaps, the earlier tiers not done), what
    // the wiki says WIKI (its words of a quest, a reward, a task, its figures), GearScape's rules
    // RULE (why a reward matters, the order of the tasks), its estimate ESTIMATE (the closest).
    const provenance = Object.fromEntries(PROGRESS_CODES.slice(19).map((code) => [code, REASON_CODES[code].provenance]));
    expect(provenance).toEqual({
      QUEST_STATES_UNKNOWN: 'ACCOUNT', QUEST_STATE_MANUAL: 'ACCOUNT', QUEST_FINISHED: 'ACCOUNT', QUEST_POINTS_HELD: 'ACCOUNT', QUEST_PARTS: 'ACCOUNT',
      QUEST_ITEM: 'ACCOUNT', QUEST_ITEM_TEXT: 'WIKI', QUEST_ENEMY: 'WIKI', QUEST_START: 'WIKI', QUEST_LENGTH: 'WIKI', QUEST_GUIDE: 'WIKI',
      QUEST_NOT_IN_GUIDE: 'WIKI', QUEST_IRONMAN: 'WIKI', DIARY_UNKNOWN: 'ACCOUNT', DIARY_TIERS_ONLY: 'RULE', DIARY_LEVELS_NOTE: 'WIKI',
      DIARY_CLOSEST: 'ESTIMATE', DIARY_GAP: 'ACCOUNT', DIARY_PREVIOUS: 'ACCOUNT', DIARY_REWARD: 'WIKI', DIARY_REWARD_MILESTONE: 'RULE',
      DIARY_REWARD_TRAVEL: 'RULE', CA_UNKNOWN: 'ACCOUNT', CA_TASK: 'WIKI', CA_TASK_DONE: 'ACCOUNT', CA_TASKS_OFF: 'RULE', CA_POINTS: 'ACCOUNT',
      CA_NEXT: 'ACCOUNT', CA_ALL: 'ACCOUNT', CA_THRESHOLD_UNKNOWN: 'RULE', CA_POINTS_RULE: 'WIKI', CA_GROUP_LEFT: 'ACCOUNT',
      CA_GROUP_UNKNOWN: 'ACCOUNT', CA_COMPLETION: 'WIKI', CA_ORDER: 'RULE', CA_NO_SETUP: 'RULE', MILESTONE_HAVE: 'ACCOUNT',
    });

    // "at least" for a lower bound, never a bare number (D9).
    expect(sentenceOf('QUEST_FINISHED', { n: 12, total: 140, exact: false })).toMatch(/^You have finished at least 12 of 140 quests/);
    expect(sentenceOf('QUEST_POINTS_HELD', { points: 12, exact: false })).toMatch(/^You have at least 12 quest points/);
    expect(() => reason('QUEST_FINISHED', { n: 12, total: 140 })).toThrow(TypeError);
    expect(() => reason('QUEST_FINISHED', { n: 12, total: 140, exact: 'no' })).toThrow(RangeError);

    // QUEST_ITEM: a count only where something was found; partial needs more than was found.
    for (const params of [
      { text: 'Oak plank', status: 'found', have: 0 },
      { text: 'Oak plank', status: 'partial', have: 8, need: 8 },
      { text: 'Oak plank', status: 'notFound', have: 0 },
      { text: 'Oak plank', status: 'unknown', have: 2 },
      { text: 'Oak plank', status: 'text' },
    ]) expect(() => reason('QUEST_ITEM', params), JSON.stringify(params)).toThrow(RangeError);
    expect(() => reason('QUEST_ITEM', { text: 'Oak plank', status: 'found' })).toThrow('placeholder {have} has no value');

    // DIARY_GAP: the levels short summed, across the skills they are in; a part of 0 left out.
    const gap = (params) => sentenceOf('DIARY_GAP', { quests: 0, levels: 0, skills: 0, other: 0, unknown: 0, ...params });
    expect(gap({ levels: 8, skills: 2 })).toBe('Still missing: 8 levels across 2 skills.');
    expect(gap({ levels: 5, skills: 1 })).toBe('Still missing: 5 levels in 1 skill.');
    expect(gap({ quests: 3 })).toBe('Still missing: 3 quests.');
    expect(gap({ other: 2, unknown: 4 })).toBe('Still missing: 2 other requirements. 4 requirements are not known.');
    for (const params of [{ levels: 3, skills: 0 }, { levels: 0, skills: 1 }, { levels: 2, skills: 3 }, { levels: 0, skills: 0, xp: 100 }, { quests: -1 }, { unknown: 1.5 }]) {
      expect(() => reason('DIARY_GAP', { quests: 0, levels: 0, skills: 0, other: 0, unknown: 0, ...params }), JSON.stringify(params)).toThrow(RangeError);
    }

    // CA_TASK_DONE: yes, no, or not known; nothing for another value.
    expect(() => reason('CA_TASK_DONE', { done: 'yes' })).toThrow(RangeError);
    expect(() => reason('CA_GROUP_LEFT', { n: 0, points: 0 })).toThrow(RangeError);
    expect(() => reason('CA_ORDER', { order: 'name' })).toThrow(RangeError);
    expect(() => reason('MILESTONE_HAVE', { how: 'bought' })).toThrow(RangeError);
    expect(() => reason('CA_COMPLETION', { pct: '42%' })).toThrow('must be a number');
  });

  it('reasons: REQ_BOOSTABLE says either way, and nothing for a value that is no yes or no', () => {
    expect(sentenceOf('REQ_BOOSTABLE', { skill: 'Ranged', boostable: false })).toBe('The wiki says Ranged cannot be boosted for this.');
    expect(() => reason('REQ_BOOSTABLE', { skill: 'Ranged', boostable: 'no' })).toThrow(RangeError);
    expect(() => reason('REQ_BOOSTABLE', { skill: 'Ranged' })).toThrow(TypeError);
  });
});

describe('reasons: upgrades', () => {
  it('reasons: UPGRADE_IMPROVES counts bosses, and is refused where it would claim none', () => {
    for (const params of [{ n: 0 }, { n: -1 }, { n: 2.5 }, { n: 0, slayer: true }, { slayer: false }]) {
      expect(() => reason('UPGRADE_IMPROVES', params), JSON.stringify(params)).toThrow(RangeError);
    }
    expect(() => reason('UPGRADE_IMPROVES')).toThrow('placeholder {n} has no value');
  });

  it('reasons: UPGRADE_AT is refused for a choice that is no higher than what the account has, and for a place without its item', () => {
    const at = { boss: 'Vorkath', setup: 'Ranged', row: 2, current: 'Amulet of fury' };
    for (const from of [2, 1]) expect(() => reason('UPGRADE_AT', { ...at, was: from }), String(from)).toThrow(RangeError);
    expect(() => reason('UPGRADE_AT', { boss: 'Vorkath', setup: 'Ranged', row: 2, was: 3 })).toThrow(RangeError);
  });

  it('reasons: UPGRADE_HIDDEN leaves out what it has none of, and is refused where nothing is left out', () => {
    expect(sentenceOf('UPGRADE_HIDDEN', { unmet: 0, unread: 2, unknown: 0, noGoal: 0 })).toBe('2 items are left out because GearScape has not read what they need.');
    for (const params of [{ unmet: 0 }, { unmet: 0, unread: 0, unknown: 0, noGoal: 0 }, { unmet: -1 }, { unread: 1.5 }]) {
      expect(() => reason('UPGRADE_HIDDEN', params), JSON.stringify(params)).toThrow(RangeError);
    }
    expect(() => reason('UPGRADE_HIDDEN')).toThrow('placeholder {unmet} has no value');
    expect(() => reason('UPGRADE_WEAR_NONE', { says: 'requirement' })).toThrow(RangeError);
  });

  // Section 8 of the plan, and ruling 5: an ironman reads the same sentences and buys nothing.
  it('reasons: no sentence of Upgrades speaks of damage, of buying or of what is owned, and only UPGRADE_ORDER names damage', () => {
    for (const [code, params] of SENTENCES.filter(([each]) => UPGRADE_CODES.includes(each))) {
      const sentence = sentenceOf(code, params);
      expect(sentence, code).not.toMatch(/strongest|you own|you do not own|\bbuy|\bbought|\bgp\b/i);
      if (code !== 'UPGRADE_ORDER') expect(sentence, code).not.toMatch(/damage/i);
    }
  });
});

describe('reasons: checkReason', () => {
  const built = () => reason('WIKI_RANK', { row: 3, of: 5, tier: 2, betterNotFound: ['Torva full helm'] });

  it('checkReason accepts what reason() builds and reports a tampered reason', () => {
    for (const [code, params] of SENTENCES) {
      expect(checkReason(reason(code, params)), code).toEqual([]);
    }
    expect(checkReason(reason('NOTE_WIKI', { text: 'x' }, 'https://oldschool.runescape.wiki/w/Vorkath'))).toEqual([]);

    // A required parameter deleted after reason() built it: the problem names the placeholder.
    const tampered = built();
    delete tampered.params.row;
    const problems = checkReason(tampered).join('\n');

    expect(problems).toContain('{row}');
    expect(problems).toMatch(/missing .*row/i);
  });

  it('reports a placeholder left without a value by a selector that changed', () => {
    const tampered = reason('KEEP_EMPTY', { why: 'noneFound' });
    tampered.params.why = 'twoHanded';

    expect(checkReason(tampered).join('\n')).toContain('{weapon}');
  });

  it.each([
    ['an unknown code', (r) => { r.code = 'NOPE'; }, /unknown code/i],
    ['the reserved code', (r) => { r.code = 'FILL_DPS'; r.params = {}; r.provenance = 'ESTIMATE'; }, /FILL_DPS/],
    ['an unlisted parameter', (r) => { r.params.extra = 1; }, /extra/],
    ['a required parameter set to null', (r) => { r.params.of = null; }, /\{of\}/],
    ['another provenance', (r) => { r.provenance = 'RULE'; }, /provenance/],
    ['another severity', (r) => { r.severity = 'block'; }, /severity/],
    ['a value that cannot be shown', (r) => { r.params.row = { n: 3 }; }, /row/],
    ['missing parameters', (r) => { delete r.params; }, /param/i],
    ['a source URL that is not text', (r) => { r.sourceUrl = 7; }, /sourceUrl/],
  ])('reports %s', (_label, tamper, pattern) => {
    const tampered = built();
    tamper(tampered);

    const problems = checkReason(tampered);

    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join('\n')).toMatch(pattern);
  });

  it('reports a selector value that chooses no sentence', () => {
    const tampered = reason('KEEP_EMPTY', { why: 'noneFound' });
    tampered.params.why = 'because';

    expect(checkReason(tampered).join('\n')).toMatch(/why/);
  });

  it('reports a MISSING_REQUIRED whose severity does not follow its strength', () => {
    const tampered = reason('MISSING_REQUIRED', { against: 'Vorkath', anyOf: ['Anti-dragon shield'], strength: 'strong' });
    tampered.severity = 'block';

    expect(checkReason(tampered).join('\n')).toMatch(/severity/);
  });

  it('accepts a BANK_AGE of every source', () => {
    for (const source of ['exporter', ...FILE_DATED_SOURCES]) {
      expect(checkReason(reason('BANK_AGE', { source, at: NOW })), source).toEqual([]);
    }
  });

  it('reports a sentence that says the user does not own something', () => {
    const phrases = ['You do not own a Twisted bow', "if you don't own one", 'if you don\u2019t own one'];

    for (const text of phrases) {
      expect(checkReason(reason('NOTE_WIKI', { text })).join('\n'), text).toMatch(/own/);
    }
  });

  it('reports something that is not a reason at all', () => {
    for (const value of [null, undefined, 'WIKI_TOP', 7, []]) {
      expect(checkReason(value).length, String(value)).toBeGreaterThan(0);
    }
  });

  it('does not look for braces in the finished sentence', () => {
    expect(checkReason(reason('INV_UNRESOLVED', { raw: '{{plink|Shark}' }))).toEqual([]);
    expect(checkReason(reason('SKIP_CONDITION', { item: 'Echo boots', text: '}' }))).toEqual([]);
  });
});
