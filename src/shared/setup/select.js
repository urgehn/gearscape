// Bank-mode selection (amendment 8.3): which item of the synced bank is worn in each slot of
// one wiki gear table, with the one reason it was picked for and the reasons the items the
// wiki ranks above it were passed over. Every worn slot gets an answer: an item from the wiki's
// list, an item that fills the slot by an estimate, or a stated reason why it stays empty.
//
// A set (Void, crystal, Dharok, tier-5 Shayzien) is worn whole or not at all, so the walk runs
// once without any set and once more for each set that could be worn; a set is kept when the
// wiki's lists are covered better with it. Nothing here writes a sentence: every fact is a
// Reason of the catalogue.
//
// What a Slayer task asks of a setup comes first (step 3 of 8.3, amendment 11.5): a slot that a
// row of the required-items table locks holds the row's item whatever the lists rank above
// it, a weapon row leaves only its own weapons in the weapon slot, and a locked shield leaves
// no two-handed weapon there. requiredFor() says which rows apply and what was found of each;
// the walk acts on that answer and reports nothing as missing itself.
//
// In the Wilderness (the Wilderness spec's 5.6, its plan's 5.6) a call with a risk profile whose
// switch is on is walked by a rule of its own where prices and the death table are there: no set
// is worn, the weapon is never swapped for a cheaper one while something is kept, at most K items
// that cost more than the limit to lose are worn and they are the picks that add the most damage
// bonus, and every other slot wears the best-ranked found item that costs the limit or less to
// lose. With nothing kept the weapon too obeys the limit, and the ammunition a weapon fires is held
// to it for a stack of AMMO_STACK (the stage 3b part 1 plan, D1 and D2). A call with a profile
// whose rule does not run is today's walk with what it would risk said on its picks.

import { lacksOf, mayHoldAmmo, stacksFor, strongerStack } from './ammunition.js';
import { ORDERED_SLOTS, betterHeld, isOfWholeSet, listNameOf, standsAbove } from './better.js';
import { enhancerNoteOf, evaluateCondition, namesSet, setStatus } from './conditions.js';
import { namedId, refView as refViewOf, tradeOfId } from './context.js';
import { coverageOf } from './coverage.js';
import { bestAmmoStrOf, comparedMetrics, fillSlot, fillWeapon, lowersCompared, rankSlot, rankWeapons, slotMetric } from './fill.js';
import { WORN_SLOTS } from './gearCell.js';
import { skillRulesOf } from '../skilling/place.js';
import { isOneCopy } from '../skilling/swaps.js';
import { warmSwaps } from '../skilling/warm.js';
import { formAlt, formsFor, worksFor } from './lesserForms.js';
import { reason } from './reasons.js';
import { protectionSwaps, withSwapsLocked } from './aggression.js';
import { requiredFor } from './required.js';
import { BUY_NAMED, ORDER_MARGIN, isCheap, isWearable, keptOf, lossReason, riskOf, summariseRisk, withheldFor } from './risk.js';
import { isPerPiece, setOfWeapon, slotsForSet, wearsSetOfWeapon } from './setOfWeapon.js';
import { ammoFits, ammoKindOf, ammoTierKnown, gearClass, isGrapple, isUsableWeapon, labelClass, labelHint, listedWeaponRows, styleInHand, weaponFacts } from './weapons.js';

// How many passed-over items a slot keeps, and how many of them a WIKI_RANK sentence names.
const SKIPPED_SHOWN = 3;
const BETTER_NAMED = 2;
// Fewer pieces of ammunition than this is worth a warning.
const LOW_QTY = 100;
// The stack of ammunition RISK_AMMO prices beside one piece: the least that is no low quantity.
export const AMMO_STACK = LOW_QTY;
// The two lists the weapon is picked from; at an equal row and tier `weapon` comes first.
const WEAPON_LISTS = ['weapon', 'twoHanded'];
// The roles of a weapon worn over the limit with nothing kept (the stage 3b part 1 plan, D1; the
// review of its built work, finding 1): the listed weapon of least loss, the fill of least loss.
const WEAPON_ROLES = ['cheapest', 'cheapestFill'];
const listOfPool = (value) => (Array.isArray(value) ? value : []);
const COMBAT_CLASSES = ['melee', 'ranged', 'magic'];
// A cell without an item that says the slot is left empty on purpose. "None if using a
// two-handed weapon" does not say that of the weapon in hand: the shield of a two-handed
// weapon is settled before its list is read.
const SAYS_NONE = /^none\.?$/i;
// Two coverages that differ by less than this are the same: they are sums of fractions.
const SAME_COVERAGE = 1e-9;
// The reasons the Wilderness rule passes a found item over for what it costs to lose; a slot
// that is empty after one of them is empty for the limit (KEEP_EMPTY riskLimit). SKIP_RISK_SET
// is not among them: a set piece is no item the limit kept out.
const RISK_VETOES = ['SKIP_RISK_GONE', 'SKIP_RISK_UNKNOWN', 'SKIP_RISK_LIMIT', 'SKIP_RISK_ORDER'];
// The slots the rule finds candidates for (W§5.6 step 4), in the order of WORN_SLOTS.
const RISK_SLOTS = WORN_SLOTS.filter((slot) => slot !== 'weapon' && slot !== 'ammo');
// A gain is a difference of bonuses as the game shows them; magic damage comes in tenths.
const roundGain = (value) => Math.round(value * 1000) / 1000;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const isCandidate = (ref) => ref.kind !== 'text' && ref.slotOk === true;
// The lists an item of a worn slot is picked from; `special` is a list of its own.
const listsOf = (slot) => (slot === 'weapon' ? WEAPON_LISTS : [slot]);
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

// An alternative that is passed over without a word: no sentence of the catalogue is true of it.
const SILENT = Object.freeze({ ok: false, reason: null });
const passedOver = (why) => ({ ok: false, reason: why });

// The sets a condition asks for.
function setsAsked(condition) {
  if (condition.t === 'setComplete') return [condition.set];
  if (condition.t !== 'all' || !Array.isArray(condition.of)) return [];
  return condition.of.filter((part) => part?.t === 'setComplete').map((part) => part.set);
}

// Whether a set of this mode is worn: decided on, or put on for the weapon in hand (decideSetOfWeapon()), which
// wears a piece of the bank where the lists name none.
const isWorn = (mode) => mode === 'on' || mode === 'bank';

const altsIn = (cells) => (Array.isArray(cells) ? cells : []).flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));

// Every id that an alternative of a slot's wiki lists stands for, in any part of any cell.
function listedIdsOf(variant, slot) {
  const ids = new Set();
  for (const list of listsOf(slot)) {
    for (const alt of altsIn(variant?.gear?.slots?.[list])) alt.ref.itemIds.forEach((id) => ids.add(id));
  }
  return ids;
}

// The held items a slot is filled from where the wiki's lists leave it open, and those that
// one rule alone keeps from it. The arguments are those of fillCandidates().
// → { held: Map<equipment row, held id>,             what fillCandidates() answers
//     keptOut: Map<equipment row, { id, row }> }     an item that would be in `held` if its row
//       of the condition table about the monsters (targetAttribute) were met; `row` is that row
function fillPool(ctx, call, slot, weapon, known) {
  const { index, ownership, conditionIndex } = ctx;
  const held = new Map();
  const keptOut = new Map();
  if (call?.activity?.skilling === true) return { held, keptOut };

  const listed = known.listed ?? listedIdsOf(call?.variant, slot);
  const evalState = { sets: known.sets, weapon, wikiListed: false };
  // Under the Wilderness rule: what a held item must be to lose at call.risk.limit.
  const limit = call?.risk?.limit;
  const filter = known.riskFilter === 'cheap' ? isCheap : known.riskFilter === 'wearable' ? isWearable : null;
  const risked = (id) => filter === null || !Number.isFinite(limit) || filter(riskOf(ctx, id), limit);
  // → true for a copy the setup can use, false for one it cannot, and for one that only a row
  // about the monsters stands against, that row. A fill is an estimate: task headgear is worn
  // on it only on a task that is known, and a weapon that is strong against one kind of
  // monster only where every monster is known to be of that kind. Any other condition takes an
  // item out when it fails, not when it cannot be judged.
  const standingOf = (id) => {
    if (ownership.marked(id) || index.versionClass(id) === 'broken' || (conditionIndex?.setOf(id) ?? null) !== null) return false;
    let byMonsters = null;
    for (const row of conditionIndex?.rowsOf(id) ?? []) {
      const answer = evaluateCondition(row.condition, ctx, call, evalState);
      if (row.condition.t === 'targetAttribute') {
        if (answer !== 'met') byMonsters ??= row;
      } else if (row.condition.t === 'onTask' ? answer !== 'met' : answer === 'unmet') {
        return false;
      }
    }
    return byMonsters ?? true;
  };
  for (const id of ownership.inSlot(slot)) {
    if (listed.has(id)) continue;
    const row = index.equipmentFor(id);
    // The weapon slot also holds greegrees, crates and flags: no weapon, no fill.
    if (slot === 'weapon' && !isUsableWeapon(row)) continue;
    const standing = standingOf(id);
    if (standing !== false && !risked(id)) continue;
    if (standing === true) {
      if (!held.has(row)) held.set(row, id);
    } else if (standing !== false && !keptOut.has(row)) {
      keptOut.set(row, { id, row: standing });
    }
  }
  // A row of which one copy may be worn is not kept out.
  for (const row of held.keys()) keptOut.delete(row);
  return { held, keptOut };
}

// ctx, call: the pair of context.js; call.variant is the variant whose slot is filled.
// slot: a worn slot. weapon: { id, row } of the weapon in hand, or null.
// known: what a caller has worked out already, { listed?: Set<itemId>, sets?: { [setId]: setStatus } }.
// → Map<equipment row, held id>: the held items that may fill the slot where the wiki's lists
// leave it open. These are "the items … that this setup can use" of the FILL_STAT sentence:
// a whole copy the account did not mark; no item the slot's own wiki list names (it was passed
// over there for a stated reason); no piece of a gate set (such a set is worn from the lists or
// not at all; a piece of a bonus set is an item of its own); no row of the condition table
// against it, where task headgear needs a task that is known and an item whose strength hangs
// on the monster (a dragon hunter weapon, a Salve amulet) needs every monster of the activity
// to be known to have the attribute; and, in the
// weapon slot, a weapon to fight with (isUsableWeapon). Each row once, with the first id that
// is held of it. None for a skilling activity.
// known.riskFilter: 'wearable' or 'cheap' leaves out the held items riskOf() calls not wearable,
// or not cheap, at call.risk.limit (the Wilderness rule, W§5.6); null (the default) asks nothing.
export function fillCandidates(ctx, call, slot, weapon = null, known = {}) {
  return fillPool(ctx, call, slot, weapon, known).held;
}

// ctx: the SetupContext. call: the SetupCall; the walk is for call.variant. required: what
// requiredFor(ctx, call) answered.
// → { run(modes, explain), decideSets() }. `modes` says of every set of the sets table how it
// stands. A gate set: 'on' (worn), 'incomplete', 'notUsed' (complete, tried, and the lists were
// covered no better with it), 'noWeapon' (complete and wearable from these lists, but the
// weapon in hand is not the one the set needs) or 'off' (complete, but not wearable from these
// lists: they do not hold all its pieces, or a row of required items has one of its slots); under
// the Wilderness rule 'risk'. A bonus set is 'free': its pieces are items of their own, and no
// condition on the set takes one out.
// rule: { kept, limit } of the call's risk profile where the Wilderness rule runs (W§5.6); null
// for today's walk. Without it the walk can still say what its picks risk (withRisk()).
// force: { setId, pieceFallback } of a set tab (the set alternative plan, D17), or null: the set is
// on without a trial, its companion and a noted enhancer stand in their slots, and with
// pieceFallback a piece of a group of two stands in for the other where the list names only that.
function createWalk(ctx, call, required, rule = null, force = null) {
  const { index, ownership, conditionIndex } = ctx;
  const { variant } = call;
  const lists = variant?.gear?.slots ?? {};
  const cls = COMBAT_CLASSES.includes(variant?.combatClass) ? variant.combatClass : null;
  // Where the weapon rows do not settle the class (row 1 names a staff and a bow as equals,
  // or no weapon at all), the class the label of the setup names is what the slots the lists
  // leave open are filled for (8.3 step 5).
  const namedClass = cls === null ? labelClass(variant) : null;
  // The tables of a skilling boss list tools and outfits. A sword or a helm that is strong in
  // a fight says nothing there, so nothing is estimated: a slot whose list holds no found
  // item wears what the bank holds for the skill (skillRules, stage 3b part 2 plan, 4.3), or stays
  // empty.
  const noFill = call.activity?.skilling === true;
  const skillRules = noFill ? skillRulesOf(ctx, call) : null;
  // A skill trained in the gear of a fight (activity.training): nothing is fought, so the open slots,
  // the weapon's among them, are filled for what the wiki wears that gear for. The weapon and the shield
  // add nothing to a cannon; there they are worn for the prayer points.
  const wears = call.activity?.training?.wears ?? null;
  const wornFor = (slot) => (wears === 'ranged' && !['weapon', 'shield'].includes(slot) ? 'ranged' : wears === 'defence' ? 'defence' : null);
  // The gate sets, which the walk decides; every set of the table has a status.
  const sets = conditionIndex?.sets ?? {};
  const allSets = conditionIndex?.allSets ?? sets;
  const statuses = Object.fromEntries(Object.entries(allSets).map(([setId, set]) => [setId, setStatus(set, ownership, cls)]));
  // The sets that go with a weapon of their own and are complete in the bank, and whether it holds such a
  // weapon without its set.
  const ofWeapons = Object.values(allSets).filter((set) => (set.companion ?? null) !== null);
  const setsOfWeapons = ofWeapons.filter((set) => statuses[set.id].complete);
  const holdsWithoutSet = ofWeapons.some((set) => !setsOfWeapons.includes(set) && listOf(set.companion.ids).some((id) => ownership.qty(id) > 0));
  // The modes of the bonus sets, the same in every walk.
  const freeModes = Object.fromEntries(Object.keys(allSets).filter((setId) => !Object.hasOwn(sets, setId)).map((setId) => [setId, 'free']));
  const setOf = (id) => conditionIndex?.setOf(id) ?? null;
  const setsOf = (id) => (typeof conditionIndex?.setsOf === 'function' ? conditionIndex.setsOf(id) : [setOf(id)].filter((setId) => setId !== null));
  const rowsOf = (id) => conditionIndex?.rowsOf(id) ?? [];

  // The pieces of a set as this variant needs them: of the Void helms the one of its class, on a
  // table of no one class the one of the weapon in hand (weaponCls), and any while that is not
  // known. names: the group's names in the sets table's order (Elite before plain), which a forced
  // walk goes by within one tier of a list.
  const piecesOf = (setId) => (allSets[setId] ?? sets[setId]).pieces;
  const groups = new Map();
  function groupsOf(setId, weaponCls = null) {
    const wanted = cls ?? weaponCls;
    const key = `${setId} ${wanted}`;
    if (!groups.has(key)) {
      const classes = wanted === null ? COMBAT_CLASSES : [wanted];
      groups.set(key, piecesOf(setId).map((piece) => ({
        slot: piece.slot,
        ids: new Set(piece.byClass ? classes.flatMap((each) => piece.byClass[each]) : piece.ids),
        names: piece.byClass ? classes.flatMap((each) => listOf(piece.names?.[each])) : listOf(piece.names),
      })));
    }
    return groups.get(key);
  }
  const labelOf = (setId) => (allSets[setId] ?? sets[setId]).label;

  // The set a tab forces on, and the wiki name of the piece whose note asks for its enhancer, or
  // null where no note does (enhancerNoteOf()).
  const forcedId = force?.setId ?? null;
  const forcedSet = forcedId === null ? null : allSets[forcedId];
  const noteOn = forcedSet === null ? null : enhancerNoteOf(variant, forcedSet);

  const refView = (ref) => refViewOf(index, ref);

  // The cells of a list, rows ascending, and the highest row number of the list.
  const cellsOf = (list) => [...(lists[list] ?? [])].sort((a, b) => a.row - b.row);
  const rowsIn = (list) => (lists[list] ?? []).reduce((most, cell) => Math.max(most, cell.row), 0);

  // The alternatives of a list in the order they are tried: rows ascending; of each cell the
  // part `partOf` names (every part with 'all', every part but the first with 'later'); its
  // tiers in order; its alternatives as written. A cell that says "None" is a stop on the way.
  function entriesOf(list, partOf = () => 0) {
    const rows = rowsIn(list);
    const entries = [];
    for (const cell of cellsOf(list)) {
      if (cell.text !== null) {
        if (SAYS_NONE.test(cell.text.trim())) entries.push({ none: true });
        continue;
      }
      const every = cell.parts.map((_, at) => at);
      const parts = partOf === 'all' ? every : partOf === 'later' ? every.slice(1) : [partOf(cell)];
      for (const part of parts) {
        (cell.parts[part]?.tiers ?? []).forEach((tier, t) => {
          for (const alt of tier.alts) entries.push({ alt, list, cell, part, row: cell.row, tier: t + 1, tierAlts: tier.alts, rows });
        });
      }
    }
    return entries;
  }

  // The same with the lesser forms of each alternative that the bank holds (lesserForms.js): what a worn slot is
  // picked from. One that does the same stands behind its alternative, and one that does less behind every
  // alternative the wiki writes as equal to that. Not under the Wilderness rule, which gives the places by the
  // bonuses of an item (planRisk()) and knows nothing of what a form is worn for: one that costs more than the
  // limit to lose would leave the slot empty in which a listed item was kept.
  function offeredBy(slot, partOf) {
    const out = [];
    let below = [];
    let last = null;
    for (const entry of entriesOf(slot, partOf)) {
      if (last !== null && (entry.none || entry.tierAlts !== last.tierAlts)) out.push(...below.splice(0));
      out.push(entry);
      last = entry;
      if (entry.none) continue;
      // A skilling setup picks its gear by what the place is dressed for (skillRules), and a place whose
      // gear is worn for a fight (wears) dresses its open slots for a bonus; the lesser forms of combat
      // gear are no part of either, so none is offered beside what the list names.
      if (skillRules !== null || wears !== null) continue;
      const forms = formsFor(ctx, entry.alt.ref.itemIds, idsListedFor(slot))
        .filter(({ ids, where }) => ids.some((id) => ownership.qty(id) > 0) && (where !== 'task' || call.taskCtx?.onTask === true))
        .map((row) => ({ ...entry, alt: formAlt(index, entry.alt, row) }));
      out.push(...forms.filter((form) => !isLesser(form)));
      below = [...below, ...forms.filter(isLesser)];
    }
    return [...out, ...below];
  }

  // The two weapon lists as one order: by row, then tier, then list, then as written.
  const weaponEntries = (partOf) => WEAPON_LISTS
    .flatMap((list) => entriesOf(list, partOf).filter((entry) => !entry.none))
    .sort((a, b) => a.row - b.row || a.tier - b.tier || WEAPON_LISTS.indexOf(a.list) - WEAPON_LISTS.indexOf(b.list));

  // Every id that an alternative of a slot's wiki lists stands for: read once per slot.
  const listedIds = new Map();
  function idsListedFor(slot) {
    if (!listedIds.has(slot)) listedIds.set(slot, listedIdsOf(variant, slot));
    return listedIds.get(slot);
  }

  // The copy a locked slot wears (amendment 8.3 step 3): of the found items of the row, the
  // one the slot's wiki list places best, read over every part of its cells, with its row and
  // tier; where the list names none of them, the first in the row's order, as an item no list
  // names; but a Slayer helmet before either (lockedOrder()). What the list ranks above it is not
  // passed over for a reason: the row has the slot.
  // founds: [Found], not empty. → { entry, found }; entry is null for an item no list names.
  function lockedPick(slot, founds) {
    return lockedOrder(slot, founds)[0];
  }
  function isTaskHelmet(id) {
    return conditionIndex?.isTaskHeadgear(id) === true;
  }

  // What the rows of required items decide before anything is picked.
  // locks: slot → { state, founds }: the row that has the slot and what it found for it, in the
  //   row's order. A worn row locks its slot, the row with two ways the shield, a set row the
  //   slot of each of its pieces.
  // lockedSet: the set a row locks in. It is worn without a trial.
  const locks = new Map();
  for (const state of [...Object.values(required.worn), required.twoWay]) {
    if (state?.lock === true && !locks.has(state.slot)) locks.set(state.slot, { state, founds: state.found });
  }
  const lockedSet = required.set?.lock === true ? required.set.row.ways[0].set : null;
  if (lockedSet !== null) {
    required.set.row.ways[0].pieces.forEach((piece, at) => {
      if (!locks.has(piece.slot)) locks.set(piece.slot, { state: required.set, founds: [required.set.found[at]] });
    });
  }
  const requiredReason = (state) => reason('REQUIRED', { against: state.against, strength: state.row.strength });
  // The modes of the Wilderness rule (W§5.6 step 1): no gate set is worn but the one a row locks in.
  const riskModes = () => ({ ...freeModes, ...Object.fromEntries(Object.keys(sets).map((setId) => [setId, setId === lockedSet ? 'on' : 'risk'])) });

  // With the shield locked a weapon that takes both hands cannot be worn. The reason names the
  // copy that is worn in the shield slot, and what it is needed against.
  const shieldLock = locks.get('shield') ?? null;
  const shieldName = shieldLock === null ? null : index.nameOf(lockedPick('shield', shieldLock.founds).found.ownedId);
  const takesBothHands = (id) => index.equipmentFor(id)?.isTwoHanded === true;

  // weaponRule: the weapon row, where it leaves only its own weapons in the weapon slot: it
  // counts for the fight and something of it was found. With nothing found the slots are picked
  // as on any table, and the row is a blocker of the setup.
  const weaponRule = required.weapon && !required.weapon.conditional && required.weapon.found.length > 0 ? required.weapon : null;
  // The weapon row that counts and is missing: whatever the walk wears does not harm the monsters.
  const harmlessWeapon = required.weapon && !required.weapon.conditional && required.weapon.missing !== null ? required.weapon : null;
  const ammoKindOfId = (id) => {
    const row = index.equipmentFor(id);
    return row === null ? null : ammoKindOf(row);
  };
  const firedKinds = new Set((weaponRule?.weapon.ammo ?? []).map((found) => ammoKindOfId(found.ownedId)));
  // Whether an item is a weapon of the row: one it names, or a weapon of its categories that
  // fires ammunition of the row that was found.
  const namedByRule = (id) => weaponRule.weapon.ids?.includes(id) === true;
  const admits = (id) => {
    if (namedByRule(id)) return true;
    const row = index.equipmentFor(id);
    return row !== null && (weaponRule.weapon.categories ?? []).includes(row.category) && firedKinds.has(weaponFacts(row).takes);
  };

  function taskSkip(item) {
    const task = call.taskCtx ?? {};
    if (task.onTask !== true && task.onTask !== false) return reason('SKIP_NOT_ON_TASK', { item, state: 'unknown' });
    const name = [task.taskName, task.category].find(isText);
    // A setup for a task the account is not on (forTask() of bosses/onTask.js): nothing is said of its own.
    if (task.own !== undefined && name !== undefined) return reason('SKIP_NOT_ON_TASK', { item, state: 'setup', task: name });
    return name === undefined
      ? reason('SKIP_NOT_ON_TASK', { item, state: 'none' })
      : reason('SKIP_NOT_ON_TASK', { item, state: 'other', task: name });
  }

  // The rule of a row of the condition table as the reason an item is passed over. null for a
  // row that is not validated: its rule was not read on the item's page, so it is not said.
  const ruleOf = (row, item) => (row.validated === true && isText(row.rule)
    ? reason('SKIP_RULE', { item, rule: row.rule }, row.condition.sourceUrl)
    : null);

  // The sentence for an item that a condition passes over and that no reason of its own
  // covers: the wiki's note, quoted, where the condition was read from one; else the rule of the
  // row of the condition table that puts the condition on one of the ids. null without either.
  function becauseOf(condition, ids, item) {
    if (isText(condition.text)) return reason('SKIP_CONDITION', { item, text: condition.text });
    // A level or a quest of the skilling table on an item of a composed list (the same plan, 4.2).
    if (skillRules !== null && condition.source !== 'table') return skillRules.whyNot(item, condition)?.reason ?? null;
    if (condition.source !== 'table') return null;
    const wanted = JSON.stringify(condition);
    const row = ids.flatMap((id) => rowsOf(id)).find((each) => isText(each.rule) && JSON.stringify(each.condition) === wanted);
    return row ? ruleOf(row, item) : null;
  }

  // Whether one of the ids is the weapon a set goes with, of the sets given.
  const isCompanion = (ids, setIds = null) => ofWeapons.some((set) => (setIds === null || setIds.includes(set.id)) && listOf(set.companion.ids).some((id) => ids.includes(id)));

  // Whether one of the conditions takes an item of a wiki list out of the setup.
  // conditions: of an alternative, or of the rows of a held copy. ids: the ids the conditions
  //   are about. item: the name the reason gives it.
  // → null when none does, else { reason }: the sentence for it, or null where the catalogue
  // has none that is true (a complete set that these lists cannot hold in full is not
  // "incomplete" and was not tried).
  function failing(conditions, ids, item, state) {
    const evalState = { sets: statuses, weapon: state.weapon, wikiListed: true };
    const answer = (condition) => evaluateCondition(condition, ctx, call, evalState);

    // Not known whether on task counts as not on task: a task-only item is not worn on a guess.
    if (conditions.some((condition) => condition.t === 'onTask' && answer(condition) !== 'met')) return { reason: taskSkip(item) };

    let offSet = false;
    const open = [];
    for (const condition of conditions) {
      if (condition.t === 'onTask' || condition.t === 'text') continue;
      // A condition on a set speaks of the set decision where the item is a piece of that set.
      const setId = setsAsked(condition).find((asked) => Object.hasOwn(state.modes, asked) && ids.some((id) => setsOf(id).includes(asked)));
      const mode = setId === undefined ? null : state.modes[setId];
      // A piece of a bonus set is an item of its own: nothing of the set objects to it.
      if (isWorn(mode) || mode === 'free') continue;
      // A weapon that is in hand for want of another (pickWeapon()) is worn without its set.
      if (state.withoutSet === true && isCompanion(ids, setsAsked(condition))) continue;
      // The Wilderness rule wears no set (W§5.6 step 1), complete or not.
      if (mode === 'risk') return { reason: reason('SKIP_RISK_SET', { item, set: sets[setId].label }) };
      if (mode === 'incomplete') return { reason: reason('SKIP_SET_INCOMPLETE', { item, set: sets[setId].label, missing: statuses[setId].missing }) };
      if (mode === 'notUsed') return { reason: reason('SKIP_SET_NOT_USED', { item, set: sets[setId].label }) };
      // The set is whole and the lists hold it, but it only pays off with its own weapon.
      if (mode === 'noWeapon') return { reason: becauseOf(condition, ids, item) };
      if (mode === 'off') offSet = true;
      open.push(condition);
    }
    for (const condition of open) {
      if (answer(condition) !== 'unmet') continue;
      return { reason: becauseOf(condition, ids, item) };
    }
    return offSet ? { reason: null } : null;
  }

  // The rows of the condition table that a held copy carries and its alternative does not
  // (a Dharok's platebody found for "Barrows platebody").
  function copyConditions(alt, ownedId) {
    const rows = rowsOf(ownedId);
    if (rows.length === 0) return [];
    const own = alt.conditions.filter((condition) => condition.source === 'table').map((condition) => JSON.stringify(condition));
    return rows.map((row) => row.condition).filter((condition) => !own.includes(JSON.stringify(condition)));
  }

  // Judges one alternative of a wiki list (the order is the amendment's, 8.3 step 4.3): a
  // condition that fails is said before "not found", so that an account off task reads why
  // the Slayer helmet is left out, and not that it was not found.
  // asWeapon: the alternative is judged as the weapon to wear. Then two things the task asks
  // for count as well: under a weapon row a name that stands for no weapon of the row is passed
  // over without a word, found or not (the row is said once, for the setup); and with the
  // shield locked a copy that takes both hands is passed over with SKIP_TWO_HANDED.
  // → { ok: true, found } | { ok: false, reason: Reason|null, found? }
  // `found` on a refusal: the copy that passed everything but the label hint.
  // state.veto, under the Wilderness rule: (held id) → Reason|null, the last word on a copy that
  // passed everything else (W§5.6 steps 3 and 7). A copy it refuses is passed over as a copy
  // that fails a condition of its own is: another held copy of the name may still do.
  function judge(alt, state, hint = null, asWeapon = false) {
    if (alt.formOf !== undefined) return judgeForm(alt, state);
    const { ref } = alt;
    if (!isCandidate(ref)) return SILENT;
    const item = ref.wikiName;
    const admitted = asWeapon && weaponRule ? ref.itemIds.filter(admits) : ref.itemIds;
    if (admitted.length === 0) return SILENT;

    const own = failing(alt.conditions, ref.itemIds, item, state);
    // A bow the bank does not hold is not found, whatever armour its note asks for.
    if (own) return passedOver(asWeapon && isCompanion(ref.itemIds) && ownership.find(ref) === null ? reason('NOT_FOUND', { item }) : own.reason);

    // A name can stand for several items. When the copy found first fails a condition of its
    // own, another held copy may still do; what is said in the end is said of the first.
    let ids = admitted;
    let first = null;
    for (;;) {
      const found = ownership.find({ ...ref, itemIds: ids });
      if (!found || found.marked || found.cls === 'broken') {
        if (first) return first;
        if (!found) return passedOver(reason('NOT_FOUND', { item }));
        return passedOver(reason(found.marked ? 'SKIP_MARKED_UNUSABLE' : 'SKIP_BROKEN', { item }));
      }
      const { ownedId } = found;
      // What a copy's own row says is true of the copy, not of every item of the wiki's name.
      const copy = failing(copyConditions(alt, ownedId), [ownedId], index.nameOf(ownedId), state)
        ?? skillRules?.wearSkip(ownedId, item)
        ?? (skillRules !== null && state.weapon && isOneCopy(ctx, state.weapon.id, ownedId) ? { reason: null } : null)
        // A grapple without its rope has the name of the other, and is nothing to wear.
        ?? (skillRules !== null && isGrapple(ammoRowOfRef(ref)) && index.equipmentFor(ownedId) === null ? { reason: null } : null)
        ?? (asWeapon && shieldLock !== null && takesBothHands(ownedId)
          ? { reason: reason('SKIP_TWO_HANDED', { item, shield: shieldName, against: shieldLock.state.against }) }
          : null)
        ?? (asWeapon && skillRules !== null ? skillRules.weaponSkip(ownedId, item, { tool: state.tool ?? null, alt }) : null);
      if (!copy) {
        if (asWeapon && state.onlyReady === true && lacksOf(ctx, ownedId) !== null) {
          first ??= passedOver(notReady(ownedId, item));
          ids = ids.filter((id) => id !== ownedId);
          continue;
        }
        if (hint && !hint.test(index.equipmentFor(ownedId))) return { ok: false, reason: reason('SKIP_LABEL', { item, label: hint.weapon }), found };
        const vetoed = typeof state.veto === 'function' ? setSkip(ownedId, state) ?? state.veto(ownedId) : null;
        if (vetoed === null) return { ok: true, found };
        first ??= passedOver(vetoed);
        ids = ids.filter((id) => id !== ownedId);
        continue;
      }
      first ??= passedOver(copy.reason);
      ids = ids.filter((id) => id !== ownedId);
    }
  }

  // Adds an alternative to the few passed over that are named. In a skilling setup one takes the place of one
  // that was only not found, one that is held the place of one that is not, and one the user marked stands first, once for all its colours.
  function passOver(passed, skip) {
    if (skillRules !== null && isMarked(skip) && passed.some((each) => isSameMark(each, skip))) return;
    if (skillRules !== null && passed.length >= SKIPPED_SHOWN && skip.reason.code !== 'NOT_FOUND') {
      const isLacking = ({ alt }) => ownership.total(alt.ref.itemIds) === 0;
      const notFound = passed.findLastIndex((each) => each.reason.code === 'NOT_FOUND');
      const least = notFound >= 0 || isLacking(skip) ? notFound : passed.findLastIndex(isLacking);
      if (least >= 0) passed.splice(least, 1);
    }
    if (passed.length >= SKIPPED_SHOWN) return;
    if (skillRules !== null && isMarked(skip)) passed.unshift(skip);
    else passed.push(skip);
  }
  const isMarked = (skip) => skip.reason.code === 'SKIP_MARKED_UNUSABLE';
  const isSameMark = (a, b) => isMarked(a) && a.reason.params.item === b.reason.params.item;

  // The same for a lesser form of a listed item. It is passed over without a word, for the listed one was spoken of.
  function judgeForm(alt, state) {
    if (!worksFor(ctx, alt.form, fillClass({ row: state.weapon?.row ?? null }))) return SILENT;
    const judged = judge({ ...alt, formOf: undefined }, state);
    return judged.ok ? judged : SILENT;
  }

  // Why a held weapon is passed over for one that is ready to fight with (ammunition.js).
  const notReady = (ownedId, item) => {
    const lacks = lacksOf(ctx, ownedId);
    return reason('SKIP_NOT_READY', { item, lacks, ...(lacks === 'ammo' ? { fires: weaponFacts(index.equipmentFor(ownedId)).takes } : {}) });
  };

  // Whether an entry is a form that does less than the listed one, and stands below it.
  const isLesser = (entry) => entry?.alt?.form?.less !== undefined;

  // What was passed over before an entry that is worn. Where it does what the listed form does, that one is not
  // spoken of as missing.
  const passedFor = (entry, passed) => (entry.alt.formOf === undefined || isLesser(entry) ? passed : passed.filter((skip) => skip.alt !== entry.alt.formOf));

  // Walks the entries of one list. `veto` may pass an alternative over before it is judged.
  // → { entry, found, passed } for the first that is accepted; { none: true, passed } when a
  // "None" row comes first; else { passed }. `passed`: the first few passed over with a reason.
  function walkList(entries, state, veto = null) {
    const passed = [];
    for (const entry of entries) {
      if (entry.none) return { none: true, passed };
      const judged = veto?.(entry.alt) ?? judge(entry.alt, state);
      if (judged.ok) return { entry, found: judged.found, passed: passedFor(entry, passed) };
      if (judged.reason) passOver(passed, { alt: entry.alt, reason: judged.reason });
    }
    return { passed };
  }

  // Every entry of one list that walkList() would accept were those before it absent, up to a
  // "None" row, each found copy once, in the list's order. → [{ entry, found }]
  function acceptedOf(entries, state, veto = null) {
    const accepted = [];
    for (const entry of entries) {
      if (entry.none) break;
      const judged = veto?.(entry.alt) ?? judge(entry.alt, state);
      if (judged.ok && !accepted.some((each) => each.found.ownedId === judged.found.ownedId)) accepted.push({ entry, found: judged.found });
    }
    return accepted;
  }

  // The equipment rows of the held items that may fill a slot, each with the id that is held:
  // the items the setup can use, of which a fill is the best. With them, as `keptOut`, the
  // items that only a row about the monsters keeps from filling it.
  // state.fillFilter: the riskFilter of fillCandidates(), under the Wilderness rule.
  const fillPoolOf = (slot, state) => fillPool(ctx, call, slot, state.weapon, { listed: idsListedFor(slot), sets: statuses, riskFilter: state.fillFilter ?? null });
  const fillRows = (slot, state) => fillPoolOf(slot, state).held;

  // The id an item is shown by: the display id of its page, else its own.
  function shownId(id) {
    const page = index.row(id)?.page;
    return (page === undefined ? null : index.displayId(page)) ?? id;
  }

  // The held weapons that a row about the monsters alone kept from filling the slot, as
  // passed-over entries (amendment 8.5). keptOut: [[equipment row, { id, row }]]. An entry
  // carries the row's rule; a row that is not validated gives none, and its weapon is passed
  // over without a word. Such a weapon stands on no list of the table, so it is named as what
  // the bank holds.
  function keptOutSkips(keptOut) {
    return keptOut.flatMap(([, { id, row }]) => {
      const name = index.nameOf(id);
      const why = ruleOf(row, name);
      if (why === null) return [];
      const itemId = shownId(id);
      return [{ view: { wikiName: name, kind: 'item', id: itemId, image: index.imageOf(itemId) }, reason: why }];
    });
  }

  // The held weapons that would compete for the slot and take both hands while the shield is
  // locked, as passed-over entries: the best of them first, so that the weapon the estimate
  // would have chosen is the one that is named. out: [[equipment row, held id]], of weapons no
  // list of the table names. env: what fillWeapon() ranks by.
  function bothHandsSkips(out, env) {
    const heldOf = new Map(out.filter(([, id]) => !idsListedFor('weapon').has(id)));
    return rankWeapons([...heldOf.keys()], env).map((row) => {
      const name = index.nameOf(heldOf.get(row));
      const itemId = shownId(heldOf.get(row));
      return {
        view: { wikiName: name, kind: 'item', id: itemId, image: index.imageOf(itemId) },
        reason: reason('SKIP_TWO_HANDED', { item: name, shield: shieldName, against: shieldLock.state.against }),
      };
    });
  }

  // pick: { itemId, name, image, ownedId, ownedVariant, wikiRow, wikiTier, rows, above?, lesser? }
  // above: of an item worn in the place of a listed one that is not as good (better.js), that
  // one: { ownedId, name, row, tier, rows }, its place in the list. lesser: of a lesser form of a listed item
  // (lesserForms.js), the name of that one, whose row and tier it has.
  function pickOf(found, entry = null) {
    const itemId = shownId(found.ownedId);
    return {
      itemId,
      name: index.nameOf(found.ownedId),
      image: index.imageOf(itemId),
      ownedId: found.ownedId,
      ownedVariant: found.cls,
      wikiRow: entry?.row ?? null,
      wikiTier: entry?.tier ?? null,
      rows: entry?.rows ?? null,
      ...(isLesser(entry) ? { lesser: entry.alt.formOf.ref.wikiName } : {}),
    };
  }

  const heldCopy = (id) => ownership.find({ itemIds: [id] });
  // A held item as a passed-over entry names it, where no list does.
  function heldView(id) {
    const itemId = shownId(id);
    return { wikiName: index.nameOf(id), kind: 'item', id: itemId, image: index.imageOf(itemId) };
  }

  function rankReason(entry, passed) {
    // A composed table ranks by GearScape's order, so an alternative says itself why it is worn.
    const { why = null } = entry.alt;
    if (why !== null && skillRules !== null) return skillRules.whyOf(why, entry.alt.conditions);
    if (entry.row === 1 && entry.tier === 1 && !isLesser(entry)) return reason('WIKI_TOP');
    const betterNotFound = passed.filter((skip) => skip.reason.code === 'NOT_FOUND').slice(0, BETTER_NAMED).map((skip) => skip.alt.ref.wikiName);
    if (isLesser(entry)) return reason('LESSER_FORM', { other: entry.alt.formOf.ref.wikiName, row: entry.row, of: entry.rows, betterNotFound });
    return reason('WIKI_RANK', { row: entry.row, of: entry.rows, tier: entry.tier, betterNotFound });
  }

  // The sentence of a condition-table row about what the worn item does, where it applies. A
  // row has one sentence for every combat class (`any`), or sentences by class. Only a row
  // that is validated has anything to say (amendment 20.2), and only where its condition is
  // met by what is known: that the wiki lists the item does not make the monsters dragons.
  function effectsOf(found, state) {
    const name = index.nameOf(found.ownedId);
    const evalState = { sets: statuses, weapon: state.weapon, wikiListed: false };
    return rowsOf(found.ownedId).flatMap(({ condition, effect, validated }) => {
      const byClass = cls === 'melee' ? effect?.melee : cls !== null && name.includes('(i)') ? effect?.rangedMagicImbued : undefined;
      const effectText = effect?.any ?? byClass;
      if (validated !== true || !isText(effectText) || evaluateCondition(condition, ctx, call, evalState) !== 'met') return [];
      return [reason('EFFECT', { effectText }, condition.sourceUrl)];
    });
  }

  // The first found alternative of each other part of the picked cell, else the one written
  // first. A switch is carried, not worn in this slot: the dart next to a blessing counts as found.
  function switchesOf(entry) {
    const usable = (alt) => {
      const found = alt.ref.kind === 'text' ? null : ownership.find(alt.ref);
      return found !== null && !found.marked && found.cls !== 'broken';
    };
    return entry.cell.parts.flatMap((part, at) => {
      const alts = part.tiers.flatMap((tier) => tier.alts);
      if (at === entry.part || alts.length === 0) return [];
      const found = alts.find(usable);
      return [{ ref: refView((found ?? alts[0]).ref), owned: found !== undefined }];
    });
  }

  function copyWarnings(found) {
    const params = { item: index.nameOf(found.ownedId), version: isText(found.version) ? found.version : found.cls };
    if (found.swapOf !== undefined) return [reason('SKILL_SWAP', { item: params.item, held: index.nameOf(found.swapOf) })];
    if (found.cls === 'uncharged') return [reason('VARIANT_UNCHARGED', params)];
    return found.cls === 'degraded' ? [reason('VARIANT_DEGRADED', params)] : [];
  }

  // One SlotBank. given: { found?, entry?, reason, passed?, state, explain, details?, warnings?,
  // alternative?, pieceFor?, above? }. Without `found` the slot is empty; without `entry` the pick is a fill.
  // passed: [{ alt, reason }] for an alternative of a wiki list, and [{ view, reason }] for a
  // held item that no list names (keptOutSkips). pieceFor: SET_PIECE_FOR of a piece worn in the
  // place of the other of its group, which it says in the place of WIKI_EQUIVALENT.
  function slotOf(given) {
    const { found = null, entry = null, passed = [], state, explain, details = [], warnings = [], alternative = null, pieceFor = null, above = null } = given;
    const pick = found === null ? null : { ...pickOf(found, entry), ...(above === null ? {} : { above }) };
    const slot = { pick, reason: given.reason, details: [], warnings: [], skipped: [], switches: [], alternative: null };
    if (!explain) return slot;

    slot.skipped = passed.map((skip) => ({ ref: skip.view ?? refView(skip.alt.ref), reason: skip.reason }));
    slot.alternative = alternative;
    if (found === null) return slot;

    if (entry !== null) {
      const { ref, notes, conditions } = entry.alt;
      // A set item is named as what the bank holds; any other copy by its own name.
      const ownedName = index.nameOf(found.viaSet ?? found.ownedId);
      if (pieceFor !== null) {
        slot.details.push(pieceFor);
      } else if (isLesser(entry)) {
        // The reason of the slot names the listed form.
      } else if (entry.alt.formOf !== undefined) {
        slot.details.push(reason('SAME_FORM', { ownedName, wikiName: entry.alt.formOf.ref.wikiName, cls: fillClass({ row: state.weapon?.row ?? null }), where: entry.alt.form.where }));
      } else if (found.viaSet !== null || !sameName(ownedName, ref.wikiName)) {
        slot.details.push(reason('WIKI_EQUIVALENT', { ownedName, wikiName: ref.wikiName }));
      }
      const others = entry.tierAlts.filter((alt) => alt !== (entry.alt.formOf ?? entry.alt)).map((alt) => alt.ref.wikiName);
      if (others.length > 0) slot.details.push(reason('WIKI_EQUAL_ALT', { others }));
      slot.details.push(...details, ...effectsOf(found, state));
      // A note that was also read as a condition is one note.
      const said = [...new Set([...notes.map((note) => note.text), ...conditions.map((condition) => condition.text)].filter(isText))];
      slot.details.push(...said.map((text) => reason('NOTE_WIKI', { text })));
      slot.switches = switchesOf(entry);
    } else {
      slot.details.push(...details, ...effectsOf(found, state));
    }
    slot.warnings = [...copyWarnings(found), ...warnings];
    return slot;
  }

  const emptySlot = (why, passed, state, explain, weapon) =>
    slotOf({ reason: reason('KEEP_EMPTY', weapon ? { why, weapon } : { why }), passed, state, explain });

  // A slot of a skilling setup the wiki's list leaves open: the best held item of the skill's ladder
  // (tool, outfit, single items, Graceful), else empty, with what nothing was found for. veto: the
  // Wilderness rule's last word on a copy, or null. → { slot, vetoed }; vetoed: something would help
  // and may not be worn under the limit. Without the skilling table the slot stays empty, as before.
  const ladderAllows = (state, veto) => (ownedId, name) => {
    const own = failing(rowsOf(ownedId).map((row) => row.condition), [ownedId], name, state);
    if (own !== null) return { reason: own.reason };
    if (state.weapon && isOneCopy(ctx, state.weapon.id, ownedId)) return { reason: null };
    const why = veto?.(ownedId) ?? null;
    return why === null ? null : { reason: why, veto: true };
  };
  function ladderSlot(slot, passed, state, explain, veto = null) {
    if (skillRules === null) return { slot: emptySlot('noneFound', passed, state, explain), vetoed: false };
    const { hits: [hit], skips, vetoed } = skillRules.hits(slot, ladderAllows(state, veto));
    const unsaid = ({ ownedId }) => !passed.some((skip) => skip.alt?.ref.itemIds.includes(ownedId) === true);
    const own = skips.filter(unsaid).slice(0, SKIPPED_SHOWN).map((skip) => ({ view: heldView(skip.ownedId), reason: skip.reason }));
    const all = [...passed.slice(0, SKIPPED_SHOWN - Math.min(1, own.length)), ...own].slice(0, SKIPPED_SHOWN);
    if (hit !== undefined) return { slot: slotOf({ found: hit.found, reason: hit.reason, passed: all, state, explain }), vetoed: false };
    // Empty because of what the user marked, where something is marked that would help.
    const marks = [...all.filter(isMarked), ...skillRules.marked(slot).map((ownedId) => ({ ownedId })).filter(unsaid)
      .map(({ ownedId }) => ({ view: heldView(ownedId), reason: reason('SKIP_MARKED_UNUSABLE', { item: index.nameOf(ownedId) }) }))]
      .filter((skip, at, list) => list.findIndex((each) => isSameMark(each, skip)) === at);
    const why = marks.length === 0 ? skillRules.empty() : { why: 'marked', weapon: marks[0].reason.params.item };
    return { slot: slotOf({ reason: reason('KEEP_EMPTY', why), passed: [...marks, ...all.filter((skip) => !isMarked(skip))].slice(0, SKIPPED_SHOWN), state, explain }), vetoed };
  }

  // The slots of a boss that is fought in warm items, where the walk chose too few: what is warm takes the
  // place of what it chose (warm.js). A Slayer helmet is warm with and without a task.
  // → { [slot]: SlotBank }, the slots that change
  function warmSlots(slots, state, explain) {
    const rule = skillRules?.warm ?? null;
    if (rule === null) return {};
    const allows = ladderAllows(state, null);
    const mayWear = (id) => skillRules.wearSkip(id, index.nameOf(id)) === null && (ctx.conditionIndex?.isTaskHeadgear(id) === true || allows(id, index.nameOf(id)) === null);
    const held = (slot, ids) => wholeCopy(ids.filter((id) => ownership.qty(id) > 0 && index.equipmentFor(id)?.slot === slot && mayWear(id)));
    const picks = Object.fromEntries(Object.entries(slots).map(([slot, { pick }]) => [slot, pick?.ownedId ?? null]));
    return Object.fromEntries(warmSwaps(picks, rule, held).map(({ slot, found, preferred }) => {
      const entry = entriesOf(slot, 'all').find((each) => !each.none && each.alt.ref.itemIds.includes(found.ownedId)) ?? null;
      const other = slots[slot].pick?.name;
      const because = reason('SKILL_WARM', { count: rule.count, ...(preferred ? { set: rule.label } : {}), ...(other === undefined ? {} : { other }) }, rule.sourceUrl);
      return [slot, { ...slotOf({ found, entry, reason: because, state, explain }), skipped: slots[slot].skipped }];
    }));
  }

  // The weapon slot says which tool the setup carries in its place, where it carries one: the
  // inventory packs it (inventory.js).
  const withTool = (slot) => (skillRules === null || skillRules.carried === null ? slot : { ...slot, tool: skillRules.carried });

  // The weapon slot of a skilling setup whose list gives it nothing: the best tool the account can
  // wield, else what else the skill has for the slot, else empty, which says where the tool went.
  // → what pickWeapon() answers
  function skillWeapon(state, passed, explain) {
    const none = { found: null, row: null, wikiRow: null, fill: false, mismatch: null };
    const worn = (slot, found) => ({ ...none, slot, found, row: index.equipmentFor(found.ownedId) });
    const tools = skillRules.wornTools(state.veto ?? null);
    const tool = tools.find((each) => each.refused === null);
    const isSaid = (id) => passed.some((skip) => skip.alt?.ref.itemIds.includes(id) === true);
    const refused = tools.slice(0, Math.max(0, tools.indexOf(tool))).filter((each) => !isSaid(each.found.ownedId)).map((each) => ({ view: heldView(each.found.ownedId), reason: each.refused }));
    if (tool !== undefined) return worn(slotOf({ found: tool.found, reason: tool.reason, passed: [...refused, ...passed].slice(0, SKIPPED_SHOWN), state, explain }), tool.found);
    const { slot } = ladderSlot('weapon', passed, state, explain, state.veto ?? null);
    if (slot.pick !== null) return worn(slot, heldCopy(slot.pick.ownedId));
    if (skillRules.carried === null) return { ...none, slot };
    return { ...none, slot: slotOf({ reason: reason('KEEP_EMPTY', skillRules.emptyWeapon()), passed, state, explain }) };
  }

  // A found copy that is whole and not marked, of these ids, as ownership.find() prefers them;
  // null where every held copy is broken or marked.
  function wholeCopy(ids) {
    let left = [...ids];
    for (;;) {
      const found = left.length === 0 ? null : ownership.find({ itemIds: left });
      if (found === null) return null;
      if (!found.marked && found.cls !== 'broken') return found;
      left = left.filter((id) => id !== found.ownedId);
    }
  }

  // The ids each name of a group stands for (its equipment rows and their aliases), once per name.
  const idsByName = new Map();
  function idsNamed(name) {
    if (!idsByName.has(name)) {
      const ids = index.equipmentIdsOfName(name);
      idsByName.set(name, new Set([...ids, ...ids.flatMap((id) => index.aliasesOf(id))]));
    }
    return idsByName.get(name);
  }

  // With a set on, a slot that lists one of its pieces wears the best-placed listed piece that
  // is found whole, wherever it stands in its cell. → { entry, found, standsFor } | null
  // forcing: the group of the set a tab forces on ({ names } of groupsOf()), or null for a gate
  // set the walk decided, which is worn as today. With it, the alternatives of one tier are tried
  // in the sets table's order (Elite before plain), and with `fallback` (D17), where no listed
  // piece is found whole, a whole piece of the group the list does not name is worn at the place of
  // the first listed one: standsFor is then that entry's alternative, else null.
  function forcedPiece(slot, ids, { forcing = null, fallback = false } = {}) {
    const entries = slot === 'weapon' ? weaponEntries('all') : entriesOf(slot, 'all').filter((entry) => !entry.none);
    const named = entries.filter((entry) => isCandidate(entry.alt.ref) && entry.alt.ref.itemIds.some((id) => ids.has(id)));
    // The place of a name of the group in the sets table's order; a name it does not hold last.
    const names = listOf(forcing?.names);
    const rankOf = (alt) => {
      const at = names.findIndex((name) => alt.ref.itemIds.some((id) => idsNamed(name).has(id)));
      return at === -1 ? names.length : at;
    };
    // The alternatives of one tier stand side by side in the walk's order; each tier keeps its place.
    const sameTier = (a, b) => a.list === b.list && a.cell === b.cell && a.part === b.part && a.tier === b.tier;
    const tiers = [];
    for (const entry of named) {
      if (tiers.length > 0 && sameTier(tiers.at(-1)[0], entry)) tiers.at(-1).push(entry);
      else tiers.push([entry]);
    }
    const ordered = forcing === null ? named : tiers.flatMap((tier) => [...tier].sort((a, b) => rankOf(a.alt) - rankOf(b.alt)));
    for (const entry of ordered) {
      const pieces = entry.alt.ref.itemIds.filter((id) => ids.has(id));
      const found = ownership.find({ ...entry.alt.ref, itemIds: pieces });
      if (found && !found.marked && found.cls !== 'broken') return { entry, found, standsFor: null };
    }
    if (forcing === null || !fallback || named.length === 0) return null;
    // The members of the group no alternative of the lists names, in the sets table's order.
    const listed = new Set(named.flatMap((entry) => entry.alt.ref.itemIds));
    const others = [...names.map((name) => [...idsNamed(name)]), [...ids]].map((group) => group.filter((id) => ids.has(id) && !listed.has(id)));
    const found = others.reduce((hit, group) => hit ?? wholeCopy(group), null);
    return found === null ? null : { entry: named[0], found, standsFor: named[0].alt };
  }

  // The first alternative of these entries that stands for one of `ids` and that judge() accepts
  // for one of them, with the alternatives before it that were passed over for a reason, as
  // listedWeapon() keeps them; one the walk would accept is passed over without a word, since
  // the set asks for this item. A "None" row is no stop: the set asks for the item.
  // orders: lists of entries, walked one after the other. → { entry, found, passed } | null
  function listedAmong(orders, ids, state, asWeapon) {
    const passed = [];
    for (const entries of orders) {
      for (const entry of entries) {
        if (entry.none) continue;
        const own = isCandidate(entry.alt.ref) ? entry.alt.ref.itemIds.filter((id) => ids.has(id)) : [];
        const alt = own.length === 0 ? entry.alt : { ...entry.alt, ref: { ...entry.alt.ref, itemIds: own } };
        const judged = judge(alt, state, null, asWeapon);
        if (own.length > 0 && judged.ok) return { entry, found: judged.found, passed };
        const said = passed.some((skip) => skip.alt.ref.wikiName === entry.alt.ref.wikiName && skip.reason.code === judged.reason?.code);
        if (judged.reason && !said && passed.length < SKIPPED_SHOWN) passed.push({ alt: entry.alt, reason: judged.reason });
      }
    }
    return null;
  }

  // The companion of the set a tab forces on (D17): the best-placed found companion of the weapon
  // lists, of the first parts of the cells and then of the switches behind a "+", picked as a
  // listed weapon is, with its wiki reason and SET_COMPANION. null where the lists name none that
  // is found: the weapon is then walked as on any table, and the tab does not wear its set whole.
  // → what pickWeapon() answers for it
  function companionWeapon(state, explain) {
    const hit = listedAmong([weaponEntries(), weaponEntries('later')], new Set(forcedSet.companion.ids), state, true);
    if (hit === null) return null;
    const details = [reason('SET_COMPANION', { set: forcedSet.label, need: 'weapon' })];
    const slot = slotOf({ entry: hit.entry, found: hit.found, reason: rankReason(hit.entry, hit.passed), passed: hit.passed, state, explain, details });
    return { slot, found: hit.found, row: index.equipmentFor(hit.found.ownedId), wikiRow: hit.entry.row, fill: false, mismatch: null };
  }

  // The enhancer a note of the table asks for (D14, D17), worn from its slot's list as any listed
  // item is, over every part of the cells, with its wiki reason and SET_COMPANION of the need
  // noted; null where that list names none that is found, and the slot is walked as on any table.
  function enhancerSlot(state, explain) {
    const { enhancer } = forcedSet;
    const hit = listedAmong([entriesOf(enhancer.slot, 'all')], new Set(enhancer.ids), state, false);
    if (hit === null) return null;
    const details = [reason('SET_COMPANION', { set: forcedSet.label, need: 'noted', item: noteOn })];
    return slotOf({ entry: hit.entry, found: hit.found, reason: rankReason(hit.entry, hit.passed), passed: hit.passed, state, explain, details });
  }

  // Step 4: the best listed weapon the account holds. → { winner, loser, choice, labelled, passed }
  // winner and loser: { entry, found, row }. `labelled`: the best weapon the hint rejected.
  // The weapon to wear is the first part of a cell, and what the wiki writes behind a "+" is a
  // switch. Where no weapon of a first part is accepted, those switches are walked in the same
  // order: a found weapon the wiki lists for the setup is worn before one it does not list.
  function listedWeapon(state, hint) {
    const passed = [];
    let one = null;
    let two = null;
    let labelled = null;
    for (const entries of [weaponEntries(), weaponEntries('later')]) {
      for (const entry of entries) {
        if (one && two && (!hint || labelled)) break;
        const judged = judge(entry.alt, state, hint, true);
        if (judged.ok) {
          const hit = { entry, found: judged.found, row: index.equipmentFor(judged.found.ownedId) };
          // The item decides, not the list it stands in.
          if (hit.row?.isTwoHanded === true) two ??= hit;
          else one ??= hit;
          continue;
        }
        if (judged.found) labelled ??= { entry, found: judged.found };
        // A weapon the wiki writes in several rows ("Tumeken's shadow + …" three times) is
        // passed over once.
        const said = passed.some((skip) => skip.alt.ref.wikiName === entry.alt.ref.wikiName && skip.reason.code === judged.reason?.code);
        if (!one && !two && judged.reason && !said) passOver(passed, { alt: entry.alt, reason: judged.reason });
      }
      if (one || two) break;
    }

    if (!one || !two) return { winner: one ?? two, loser: null, choice: null, labelled, passed };
    const apart = one.entry.row - two.entry.row || one.entry.tier - two.entry.tier;
    if (apart !== 0) return { winner: apart < 0 ? one : two, loser: apart < 0 ? two : one, choice: null, labelled, passed };
    // Equal places: the one-handed weapon when a shield of the shield list goes with it.
    const shield = walkList(entriesOf('shield'), { ...state, weapon: { id: one.found.ownedId, row: one.row } }).entry !== undefined;
    const [winner, loser] = shield ? [one, two] : [two, one];
    const choice = reason('TWO_HANDED_CHOICE', { other: loser.entry.alt.ref.wikiName, rule: shield ? 'shieldFound' : 'noShieldFound' });
    return { winner, loser, choice, labelled, passed };
  }

  const alternativeOf = (hit, kind) => ({
    pick: pickOf(hit.found, hit.entry),
    reason: reason('ALTERNATIVE', { item: hit.entry.alt.ref.wikiName, kind, row: hit.entry.row, of: hit.entry.rows }),
  });

  // The weapon of a list that listedWeapon() accepted, as the slot wears it. listed: what
  // listedWeapon() answered, with a winner. → what pickWeapon() answers for it.
  function listedPick(listed, state, explain, mismatch) {
    const { winner, loser, choice, labelled, passed } = listed;
    const alternative = !explain ? null
      : labelled ? alternativeOf(labelled, 'notLabel')
        : loser ? alternativeOf(loser, loser.row?.isTwoHanded === true ? 'twoHanded' : 'oneHanded')
          : null;
    const details = choice ? [choice] : [];
    const slot = slotOf({ ...winner, reason: rankReason(winner.entry, passed), passed, state, explain, details, alternative });
    return { slot, found: winner.found, row: winner.row, wikiRow: winner.entry.row, fill: false, mismatch, asks: winner.entry.alt.conditions.flatMap(setsAsked) };
  }

  // The weapon a walk chooses, unless the bank holds nothing for it to fire: then the one it chooses of those
  // that are ready to fight with, and the first again where none is. choose(state): the walk.
  // → what it answers; unready: the label of the setup asks for a weapon that was found without ammunition.
  function readyWeapon(choose, state) {
    const chosen = choose(state);
    // A place whose gear is worn for a fight (wears) carries its weapon for a defence bonus, not to fire it,
    // so whether the bank holds what it fires does not stand in the way of the one worn for the most bonus.
    if (chosen.found === null || weaponRule || state.onlyReady === true || wears !== null || lacksOf(ctx, chosen.found.ownedId) !== 'ammo' || mayHoldAmmo(ctx)) return chosen;
    const ready = choose({ ...state, onlyReady: true });
    return ready.found === null ? chosen : { ...ready, unready: ready.mismatch !== null && chosen.mismatch === null };
  }
  const pickWeapon = (state, explain) => readyWeapon((each) => chooseWeapon(each, explain), state);

  // A weapon that is worn all the same says that there is nothing for it to fire.
  function sayNoAmmo({ slot, found, row }) {
    if (found !== null && weaponFacts(row).takes !== null && stacksFor(ctx, row).length === 0) slot.warnings.push(reason('WEAPON_NO_AMMO', { weapon: index.nameOf(found.ownedId), fires: weaponFacts(row).takes }));
  }
  const mismatchNotes = ({ mismatch, unready }) => (mismatch === null ? [] : [reason('LABEL_MISMATCH', { label: mismatch, ...(unready === true ? { lacks: 'ammo' } : {}) })]);

  // Steps 4 and 5 with the label hint of 8.4. → { slot, found, row, wikiRow, fill, mismatch, asks? }
  // found, row: the held copy and its equipment row, null without a weapon. mismatch: the
  // label, when no weapon it asks for was found and it was dropped. asks: of a listed weapon, the sets its
  // notes ask for.
  // state.fillPick 'least' (the Wilderness rule with nothing kept, where no listed weapon is found
  // and no fill costs the limit or less; the review of stage 3b part 1, finding 1): of the fills the
  // walk would compete, the one that costs least to lose, with FILL_STAT of the basis leastLoss and
  // `role: 'cheapestFill'`; `pool` the held copies of every fill that competed.
  function chooseWeapon(walked, explain) {
    // The one tool of a skilling setup, chosen before its list is walked (place.js).
    const state = skillRules === null ? walked : { ...walked, tool: skillRules.toolFor(walked.veto ?? null) };
    let hint = labelHint(variant, listedWeaponRows(variant, index));
    let mismatch = null;
    let listed = listedWeapon(state, hint);
    // Without the armour a lesser bow of the same set is no better than the one passed over above it.
    if (holdsWithoutSet && state.withoutSet !== true && listed.winner && isCompanion([listed.winner.found.ownedId])) listed = listedWeapon({ ...state, withoutSet: true }, hint);

    // Step 5: every held weapon of the setup's class that the lists do not name. A class that
    // only the label names restricts them while a weapon of that class is found. `keptOut`
    // follows the same cuts: the weapons that would compete here but for what is fought.
    // Under a weapon row the weapons of the row that were found are all that competes.
    let candidates = null;
    let keptOut = [];
    let bothHands = [];
    if (!listed.winner) {
      if (weaponRule) {
        // Under the Wilderness rule a fill among what is cheap takes of the row only what is cheap
        // (the stage 3b part 1 plan, D1: its cheap found entry first, as D26 of the Wilderness plan).
        candidates = weaponRule.found.map((found) => [index.equipmentFor(found.ownedId), found.ownedId])
          .filter(([, id]) => state.fillFilter !== 'cheap' || isCheap(riskOfId(id), call.risk.limit));
      } else {
        const pool = fillPoolOf('weapon', state);
        const ofClass = ([row]) => cls === null || wears !== null || weaponFacts(row).cls === cls;
        const ofNamedClass = ([row]) => weaponFacts(row).cls === namedClass;
        candidates = [...pool.held].filter(ofClass).filter(([, id]) => state.onlyReady !== true || lacksOf(ctx, id) === null);
        keptOut = [...pool.keptOut].filter(ofClass);
        const ofLabel = namedClass === null || wears !== null ? [] : candidates.filter(ofNamedClass);
        if (ofLabel.length > 0) {
          candidates = ofLabel;
          keptOut = keptOut.filter(ofNamedClass);
        }
      }
      // A locked shield leaves no hand for a weapon that takes both: none of them competes,
      // and those that would have are named under the slot, the best of them first.
      if (shieldLock !== null) {
        bothHands = candidates.filter(([row]) => row?.isTwoHanded === true);
        candidates = candidates.filter(([row]) => row?.isTwoHanded !== true);
        keptOut = keptOut.filter(([row]) => row?.isTwoHanded !== true);
      }
      const asked = hint ? candidates.filter(([row]) => hint.test(row)) : candidates;
      if (hint && asked.length === 0) {
        // Nothing the label asks for is found, on the list or off it: the label says nothing here.
        mismatch = hint.weapon;
        hint = null;
        listed = listedWeapon(state, null);
      } else {
        candidates = asked;
        if (hint) keptOut = keptOut.filter(([row]) => hint.test(row));
        if (hint) bothHands = bothHands.filter(([row]) => hint.test(row));
      }
    }

    const fillEnv = {
      order: ctx.weaponOrder,
      staffOrder: ctx.staffOrder,
      bestAmmoStr: bestAmmoStrOf(ownership, index),
      wilderness: call.wilderness === true,
    };
    if (listed.winner) return listedPick(listed, state, explain, mismatch);
    const { labelled } = listed;
    // Where the slot is filled or stays empty, the weapons that a locked shield and the
    // monsters alone kept out are named behind the listed ones that were passed over, while
    // the slot has room for them. One place is kept for the best weapon the shield kept out:
    // the fill is then the strongest of what is left, and the row says so.
    const outOfHand = !explain ? [] : bothHandsSkips(bothHands, fillEnv);
    const passed = !explain
      ? listed.passed
      : [...listed.passed.slice(0, SKIPPED_SHOWN - Math.min(1, outOfHand.length)), ...outOfHand, ...keptOutSkips(keptOut)].slice(0, SKIPPED_SHOWN);
    // No weapon of the lists was accepted, so no loser stands beside one.
    const alternative = explain && labelled ? alternativeOf(labelled, 'notLabel') : null;
    if (skillRules !== null) return skillWeapon(state, passed, explain);

    // Under a weapon row, with no weapon of the lists worn: a weapon the row names is worn as
    // what the task asks for, the first found in the row's order. A bow or a crossbow that
    // fires the row's ammunition is one of many, and the best of those found is chosen as any
    // fill is; one that a list names and passed over is worn all the same, as the row's.
    if (weaponRule) {
      const asRequired = ([row, id]) => {
        const found = weaponRule.found.find((each) => each.ownedId === id);
        const { entry } = lockedPick('weapon', [found]);
        const others = passed.filter((skip) => skip.alt !== entry?.alt);
        const slot = slotOf({ found, entry, reason: requiredReason(weaponRule), passed: others, state, explain, alternative });
        return { slot, found, row, wikiRow: entry?.row ?? null, fill: false, mismatch };
      };
      const named = candidates.find(([, id]) => namedByRule(id));
      if (named) return asRequired(named);
      const unlisted = candidates.filter(([, id]) => !idsListedFor('weapon').has(id));
      if (unlisted.length === 0 && candidates.length > 0) return asRequired(candidates[0]);
      candidates = unlisted;
    }

    const heldOf = new Map(candidates);
    // A table without any weapon list: the sentence says that it lists none.
    const noList = WEAPON_LISTS.every((list) => (lists[list] ?? []).length === 0);
    if (state.fillPick === 'least') {
      // The fills that compete, as fillWeapon() ranks them; of those, the one that costs least to lose,
      // on a tie the better ranked.
      const ranking = rankWeapons([...heldOf.keys()], fillEnv);
      const lossOf = (row) => riskOfId(heldOf.get(row)).loss;
      const priced = ranking.filter((row) => Number.isFinite(lossOf(row)));
      if (priced.length > 0) {
        const least = priced.reduce((best, row) => (lossOf(row) < lossOf(best) ? row : best));
        const found = heldCopy(heldOf.get(least));
        const primary = reason('FILL_STAT', { basis: 'leastLoss', limit, ...(noList ? { noList: true } : {}) });
        const slot = slotOf({ found, reason: primary, passed, state, explain, alternative });
        return { slot, found, row: least, wikiRow: null, fill: true, mismatch, role: 'cheapestFill', pool: ranking.map((row) => heldCopy(heldOf.get(row))) };
      }
    }
    // Nothing is fought with it where a skill is trained: there a weapon gives the bonus the place is
    // dressed for, and one that gives a little defence instead is no reason to bring one.
    const best = wears === null ? null : fillSlot('weapon', [...heldOf.keys()], { cls: wornFor('weapon'), weaponRow: null });
    const worn = best?.metric === comparedMetrics(wornFor('weapon'))[0] ? best : null;
    const underLimit = state.fillFilter === 'cheap' ? { limit } : {};
    const filled = wears === null ? fillWeapon([...heldOf.keys()], fillEnv) : worn === null ? null : { row: worn.row, basis: 'slotStat', params: { metric: worn.metric, value: worn.value, ...underLimit }, others: [] };
    // A listed bow that was passed over for want of its armour competes with what would fill the slot: no
    // other weapon of the lists is held, and without its armour it is still a strong one.
    const without = noFill || weaponRule || !holdsWithoutSet ? null : listedWeapon({ ...state, withoutSet: true }, hint);
    if (without?.winner && (!filled || rankWeapons([filled.row, without.winner.row], fillEnv)[0] === without.winner.row)) return listedPick(without, state, explain, mismatch);
    if (!filled) {
      // "Nothing for this slot was found" is true of a bank without a weapon-slot item. Where one
      // is held that is no weapon here (a greegree, a weapon of another class), nothing found
      // would help. A skilling table lists tools: of those, none was found.
      // Where a weapon was kept out only by a row about the monsters that cannot be judged
      // (the activity names no monster, or their attributes are not known), it may help: the
      // slot says that nothing is known to.
      const mayHelp = keptOut.some(([, kept]) => evaluateCondition(kept.row.condition, ctx, call, { weapon: null, wikiListed: false }) === 'unknown');
      const why = noFill || ownership.inSlot('weapon').length === 0 ? 'noneFound' : mayHelp ? 'notKnown' : 'nothingUseful';
      return { slot: emptySlot(why, passed, state, explain), found: null, row: null, wikiRow: null, fill: false, mismatch };
    }

    const found = heldCopy(heldOf.get(filled.row));
    // A weapon the wiki lists for its special attack is on a list of the setup. Worn as the
    // main weapon it is said to be that, with why: no listed main weapon was found, or those
    // that were found were passed over (their reasons stand under the slot).
    if (!noList && idsListedFor('special').has(found.ownedId)) {
      const mainFound = weaponEntries('all').some((entry) => isCandidate(entry.alt.ref) && ownership.find(entry.alt.ref) !== null);
      const primary = reason('SPECIAL_MAIN', { why: mainFound ? 'passedOver' : 'noneFound' });
      return { slot: slotOf({ found, reason: primary, passed, state, explain, alternative }), found, row: filled.row, wikiRow: null, fill: true, mismatch };
    }
    const details = filled.others.length > 0 ? [reason('OTHER_CANDIDATES', { items: filled.others.map((row) => row.name) })] : [];
    const primary = reason('FILL_STAT', { basis: filled.basis, ...filled.params, ...(noList ? { noList: true } : {}) });
    const slot = slotOf({ found, reason: primary, passed, state, explain, details, alternative });
    return { slot, found, row: filled.row, wikiRow: null, fill: true, mismatch };
  }

  // The class the open slots are filled for, and the wiki's order is asked for: that of the weapon
  // in hand (styleInHand()), whatever row 1 of the table names. A bow of row 2 under Tumeken's shadow
  // is worn with ranged gear, and so is a blowpipe behind "Scythe of Vitur +". Without a weapon, and
  // with one of no one style, the class of the setup, else the one its label names. Where a skill is
  // trained in the gear of a fight it is what that gear is worn for in the slot (wornFor()).
  const fillClass = (weapon, slot = null) => {
    if (wears !== null) return wornFor(slot);
    return styleInHand(weapon.row, cls ?? namedClass) ?? cls ?? namedClass ?? (weapon.row ? weaponFacts(weapon.row).cls : null);
  };

  // The kind of ammunition an alternative of the ammunition list names ('other' for none).
  const ammoRowOfRef = (ref) => [ref.displayId, ...ref.itemIds].map((id) => (id === null ? null : index.equipmentFor(id))).find((each) => each?.slot === 'ammo') ?? null;
  const ammoKindOfRef = (ref) => {
    const row = ammoRowOfRef(ref);
    return row ? ammoKindOf(row) : 'other';
  };

  // What an alternative of the ammunition list is to the weapon in hand, before it is judged:
  // null for the kind the weapon fires (else, of blessings), the reason it is passed over for
  // another. What a weapon fires is a fact of the item, so it is said whether the item is found or
  // not. A weapon that fires nothing leaves the slot to a blessing. weapon: what pickWeapon() answered.
  function ammoVetoOf(weapon) {
    const takes = weapon.row ? weaponFacts(weapon.row).takes : null;
    const weaponName = weapon.found ? index.nameOf(weapon.found.ownedId) : null;
    return (alt) => {
      if (!isCandidate(alt.ref)) return SILENT;
      const kind = ammoKindOfRef(alt.ref);
      if (kind === (takes ?? 'blessing') && (takes === null || ammoFits(ammoRowOfRef(alt.ref), weapon.row))) return null;
      if (skillRules !== null && isGrapple(ammoRowOfRef(alt.ref)) && takes === 'bolt') return null;
      if (weaponName === null || kind === 'blessing') return SILENT;
      return passedOver(reason('SKIP_AMMO_KIND', { item: alt.ref.wikiName, weapon: weaponName }));
    };
  }

  // The ammunition a weapon row asks for, where the weapon in hand is one the row admits for what
  // it fires (and not one it names): what was found of the row's ammunition of that kind, in the
  // row's order; [] for any other weapon.
  function rowAmmoOf(weapon) {
    const takes = weapon.row ? weaponFacts(weapon.row).takes : null;
    const ownedWeapon = weapon.found?.ownedId ?? null;
    if (!weaponRule || takes === null || ownedWeapon === null || namedByRule(ownedWeapon) || !admits(ownedWeapon)) return [];
    return weaponRule.weapon.ammo.filter((found) => ammoFits(index.equipmentFor(found.ownedId), weapon.row));
  }

  // The held stack that is fired before the plain ammunition the list gave (ammunition.js): one the list does
  // not name, or one it names side by side with it. In the Wilderness the list is cheap on purpose.
  // → { found, entry, value, than }, entry null for a stack no list names; null where the list's stays.
  function strongerAmmo({ entry, found }, state, weapon) {
    if (call.wilderness === true) return null;
    const equals = entriesOf('ammo').filter((each) => each.tierAlts === entry.tierAlts && judge(each.alt, state).ok);
    const equalOf = (id) => equals.find((each) => each.alt.ref.itemIds.includes(id)) ?? null;
    const stronger = strongerStack(ctx, found.ownedId, weapon.row, (id) => equalOf(id) !== null || !idsListedFor('ammo').has(id));
    return stronger === null ? null : { ...stronger, found: heldCopy(stronger.id), entry: equalOf(stronger.id) };
  }

  // Step 7. weapon: what pickWeapon() answered.
  function pickAmmo(state, weapon, explain) {
    const takes = weapon.row ? weaponFacts(weapon.row).takes : null;
    const weaponName = weapon.found ? index.nameOf(weapon.found.ownedId) : null;
    const kindOf = ammoKindOfRef;
    const veto = ammoVetoOf(weapon);

    // Under the Wilderness rule what the weapon fires is held to the limit by the price of a stack
    // (the stage 3b part 1 plan, D2): state.veto is then stackSkip(). Today's walk has no veto.
    const stacked = takes !== null && typeof state.veto === 'function';
    const plain = stacked ? { ...state, veto: null } : state;
    // The walk that lets one copy through and refuses every other the rule's veto refuses.
    const onlyCopy = (found) => ({ ...state, veto: (id) => (id === found.ownedId ? null : state.veto(id)) });

    let hit = walkList(entriesOf('ammo'), state, veto);
    if (stacked && !hit.entry) {
      // Every listed copy of the kind found was passed over for its stack: of those with a price
      // the one whose stack costs least, else (none has one) today's pick. Walked again so that
      // what the list ranks above it is said, and nothing behind it.
      const listed = acceptedOf(entriesOf('ammo'), plain, veto).map((each) => each.found);
      if (listed.length > 0) {
        const chosen = stackChoice(listed);
        hit = walkList(entriesOf('ammo'), chosen === null ? plain : onlyCopy(chosen), veto);
      }
    }
    const { passed } = hit;
    // Which arrows a bow can fire is in no dataset: weapons.js knows the common ones. For the others
    // the wiki's rows say it only side by side, and it is open for a fill, a fill as the weapon, and
    // bolts that the wiki writes for a weapon of a higher row.
    const unverified = (wikiRow, found) => !ammoTierKnown(index.equipmentFor(found.ownedId), weapon.row)
      && (wikiRow === null || weapon.fill || (weapon.wikiRow !== null && wikiRow < weapon.wikiRow));
    const warningsOf = (found, wikiRow) => {
      if (!explain || takes === null || isGrapple(index.equipmentFor(found.ownedId))) return [];
      const name = index.nameOf(found.ownedId);
      return [
        ...(found.qty < LOW_QTY ? [reason('LOW_QTY', { item: name, qty: found.qty })] : []),
        ...(unverified(wikiRow, found) ? [reason('AMMO_TIER_UNVERIFIED', { ammo: name, weapon: weaponName })] : []),
      ];
    };

    // A weapon that a weapon row admits for what it fires wears the row's ammunition of that
    // kind: the first found in the row's order, with its place in the wiki's list where that
    // names it; under the rule the first whose stack the veto lets through, else as stackChoice().
    const ofRow = rowAmmoOf(weapon);
    const asked = ofRow.length === 0 ? null : (stacked ? stackChoice(ofRow) : null) ?? ofRow[0];
    if (asked !== null) {
      const { entry } = lockedPick('ammo', [asked]);
      return slotOf({ found: asked, entry, reason: requiredReason(weaponRule), state, explain, warnings: warningsOf(asked, entry?.row ?? null) });
    }

    const fromList = (entry, found) => slotOf({
      entry, found, passed: passed.filter((skip) => skip.alt !== entry.alt), state, explain, warnings: warningsOf(found, entry.row),
      reason: takes === null ? rankReason(entry, passed) : reason('AMMO_FOR_WEAPON', { weapon: weaponName, row: entry.row, of: entry.rows }),
    });
    if (hit.entry) {
      const stronger = takes === null || stacked ? null : strongerAmmo(hit, state, weapon);
      if (stronger === null) return fromList(hit.entry, hit.found);
      if (stronger.entry !== null) return fromList(stronger.entry, stronger.found);
      const { row, tier, rows } = hit.entry;
      const other = index.nameOf(hit.found.ownedId);
      const primary = reason('AMMO_ABOVE', { weapon: weaponName, other, row, of: rows, value: stronger.value, than: stronger.than });
      return slotOf({ found: stronger.found, reason: primary, passed, state, explain, warnings: warningsOf(stronger.found, null), above: { ownedId: hit.found.ownedId, name: other, row, tier, rows } });
    }
    if (hit.none && takes === null) return emptySlot('wikiNone', passed, state, explain);
    // "No blessing was found" would be said of a blessing that was only not looked for.
    if (noFill) return takes === null ? ladderSlot('ammo', passed, state, explain, state.veto ?? null).slot : emptySlot('noneFound', passed, state, explain);

    // What the setup can use of the kind the weapon fires (else: of blessings).
    if (takes !== null) {
      // Ammunition is worn for its ranged strength, whatever else it has, and also where the list names it
      // for another weapon or behind a "+"; under the rule the best whose stack the veto lets through, else
      // as stackChoice() (D2).
      const ranked = stacksFor(ctx, weapon.row).map(heldCopy);
      if (ranked.length === 0) return emptySlot('noAmmo', passed, state, explain, weaponName);
      const found = (stacked ? stackChoice(ranked) : null) ?? ranked[0];
      const { entry } = lockedPick('ammo', [found]);
      if (entry !== null) return fromList(entry, found);
      const primary = reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: num(index.equipmentFor(found.ownedId).bonuses?.ranged_str) });
      return slotOf({ found, reason: primary, passed, state, explain, warnings: warningsOf(found, null) });
    }
    const held = fillRows('ammo', state);
    const ofKind = [...held.keys()].filter((row) => ammoKindOf(row) === 'blessing');
    // Under the Wilderness rule a blessing is walked as any worn item is (W§5.6 step 9).
    const vetoing = typeof state.veto === 'function';
    const allowed = vetoing ? ofKind.filter((row) => state.veto(held.get(row)) === null && cheapFillOk(row, fillEnvOf(weapon))) : ofKind;
    const filled = fillSlot('ammo', allowed, { cls: fillClass(weapon), weaponRow: weapon.row });
    if (!filled && vetoing && (allowed.length < ofKind.length || passed.some((skip) => RISK_VETOES.includes(skip.reason?.code)))) {
      return riskEmpty('ammo', passed, state, explain, () => 0, (ref) => kindOf(ref) === 'blessing');
    }
    if (!filled && weaponName === null) return emptySlot('noneFound', passed, state, explain);
    if (!filled) return emptySlot('notNeeded', passed, state, explain, weaponName);
    const primary = reason('FILL_STAT', { basis: 'slotStat', metric: filled.metric, value: filled.value, ...(vetoing ? { limit, ...fillClassParam(fillEnvOf(weapon)) } : {}) });
    return slotOf({ found: heldCopy(held.get(filled.row)), reason: primary, passed, state, explain });
  }

  // A table written for switching wears, of a cell's parts, the one for the weapon in hand. The
  // part is read without the Wilderness rule's veto: it says which part is for the weapon, not
  // which item of it may be worn.
  function partOfFor(state, weapon) {
    const weaponClass = weapon.row ? styleInHand(weapon.row, cls ?? namedClass) ?? weaponFacts(weapon.row).cls : null;
    const plain = { ...state, veto: null };
    return variant?.multiStyle === true && weaponClass !== null
      ? (cell) => Math.max(0, cell.parts.findIndex((part) => part.tiers.some((tier) => tier.alts.some((alt) => {
        const judged = judge(alt, plain);
        return judged.ok && gearClass(index.equipmentFor(judged.found.ownedId)) === weaponClass;
      }))))
      : () => 0;
  }

  // The slot of a held item the list does not name that is better than the one the list gave: the wiki's own
  // order places it clearly above that one or above a higher row, or says nothing and the item loses in no
  // bonus (better.js); null where there is none.
  function betterPick(slot, hit, state, weapon, explain) {
    const { entry, found, passed } = hit;
    const better = betterHeld(ctx, call, { slot, pickId: found.ownedId, place: entry, held: () => fillRows(slot, state), cls: fillClass(weapon), weaponRow: weapon.row });
    if (better === null) return null;
    const name = index.nameOf(found.ownedId);
    const above = { ownedId: found.ownedId, name, row: entry.row, tier: entry.tier, rows: entry.rows };
    const instead = { other: listNameOf(ctx, slot, found.ownedId) ?? name, row: entry.row, of: entry.rows };
    const { metric, value, than } = better;
    const primary = metric === undefined ? reason('WIKI_ABOVE', { ...instead, ...countsOf(slot, better) }) : reason('HELD_BETTER', { ...instead, metric, value, than });
    return slotOf({ found: heldCopy(better.id), reason: primary, passed, state, explain, above });
  }

  // What a sentence says of an item the order chose: the lists, and the name they know it by.
  function countsOf(slot, { id, lists, shared, like, through, throughRow }) {
    const as = listNameOf(ctx, slot, id);
    return { lists, shared, ...(as === null ? {} : { as }), ...(like === undefined ? {} : { like }), ...(through === undefined ? {} : { through, throughRow }) };
  }

  // The slot of a lesser form of a listed item (lesserForms.js), the first of those the walk finds that nothing
  // else of the bank stands above (standsAbove() of better.js). hit: what walkList() found with them all. One that
  // is worn for an effect has it whatever the lists say. null where the slot is better without them.
  function lesserPick(slot, hit, state, weapon, explain, byOrder) {
    const { pick } = pickWorn(slot, state, weapon, false, byOrder, false);
    const tried = [];
    const gives = ({ entry, found }) => pick === null || pick.ownedId === found.ownedId || entry.alt.form.where !== undefined
      || !standsAbove(ctx, call, { slot, id: pick.ownedId, formId: found.ownedId, listedId: entry.alt.formOf.ref.displayId, cls: fillClass(weapon), weaponRow: weapon.row });
    for (let each = hit; isLesser(each.entry);) {
      if (gives(each)) return slotOf({ ...each, reason: rankReason(each.entry, each.passed), state, explain });
      tried.push(each.entry.alt.form);
      each = walkList(offeredBy(slot, partOfFor(state, weapon)).filter(({ alt }) => !tried.includes(alt?.form)), state);
    }
    return null;
  }

  // Step 8: any slot but the weapon and the ammunition. byOrder: false leaves the wiki's own order of the
  // items (better.js) unasked: the pick is the list's, or the fill by its bonuses. withForms: false leaves out the
  // lesser forms that stand below a listed item.
  function pickWorn(slot, state, weapon, explain, byOrder = true, withForms = state.withForms !== false) {
    const hit = walkList(offeredBy(slot, partOfFor(state, weapon)).filter((entry) => withForms || !isLesser(entry)), state);
    if (isLesser(hit.entry)) return lesserPick(slot, hit, state, weapon, explain, byOrder) ?? pickWorn(slot, state, weapon, explain, byOrder, false);
    if (hit.entry) return (byOrder ? betterPick(slot, hit, state, weapon, explain) : null) ?? slotOf({ ...hit, reason: rankReason(hit.entry, hit.passed), state, explain });
    if (hit.none) return emptySlot('wikiNone', hit.passed, state, explain);
    // Nothing of the list was found: what the bank holds for the skill, where that is known.
    if (noFill) return ladderSlot(slot, hit.passed, state, explain).slot;

    const held = fillRows(slot, state);
    const filled = fillSlot(slot, [...held.keys()], { cls: fillClass(weapon, slot), weaponRow: weapon.row });
    if (!filled) return emptySlot('nothingUseful', hit.passed, state, explain);
    const better = !byOrder || wears !== null ? null : betterHeld(ctx, call, { slot, pickId: held.get(filled.row), held: () => held, cls: fillClass(weapon, slot), weaponRow: weapon.row });
    const primary = better === null
      ? reason('FILL_STAT', { basis: 'slotStat', metric: filled.metric, value: filled.value })
      : reason('FILL_STAT', { basis: 'slotOrder', other: listNameOf(ctx, slot, held.get(filled.row)) ?? index.nameOf(held.get(filled.row)), ...countsOf(slot, better) });
    return slotOf({ found: heldCopy(better?.id ?? held.get(filled.row)), reason: primary, passed: hit.passed, state, explain });
  }

  // Step 9: the special-attack weapons that are found. They are carried, not worn.
  // picks: the pick of every worn slot. One item is in one place (step 10): a copy that is
  // worn is not carried as well, so the weapon in hand is listed here only when another copy
  // of it is held. Nor is one copy carried twice: where the list names an item under two names
  // ("Dragon dagger(p++)" and "Dragon dagger"), a held copy stands for the first of them. A weapon of which the
  // bank holds no ammunition has no special attack to use, and is left there.
  function carried(picks) {
    const special = [];
    const used = (id) => [...Object.values(picks), ...special].filter((entry) => entry?.ownedId === id).length;
    for (const { alt } of entriesOf('special', 'all').filter((entry) => !entry.none)) {
      if (alt.ref.kind === 'text' || special.some((entry) => entry.ref.wikiName === alt.ref.wikiName)) continue;
      const found = ownership.find({ ...alt.ref, itemIds: alt.ref.itemIds.filter((id) => ownership.qty(id) > used(id)) });
      if (!found || found.marked || found.cls === 'broken' || (lacksOf(ctx, found.ownedId) === 'ammo' && !mayHoldAmmo(ctx))) continue;
      // A tool the account cannot wield strikes with no special attack.
      if (skillRules !== null && skillRules.weaponSkip(found.ownedId, alt.ref.wikiName) !== null) continue;
      special.push({ ref: refView(alt.ref), owned: true, ownedId: found.ownedId });
    }
    return special;
  }

  // A locked slot wears the item of its row, whatever the lists rank above it.
  function lockedSlot(slot, state, explain) {
    const lock = locks.get(slot);
    const { entry, found } = lockedPick(slot, lock.founds);
    return { slot: slotOf({ found, entry, reason: requiredReason(lock.state), state, explain, details: protects(lock.state, found) }), found, entry };
  }

  // What is said of a Slayer helmet in a locked slot: that it protects, where the row also names a plain
  // item that does (the rulings of the full trip, A3). Its bonus is another line, and on a task alone.
  function protects(state, found) {
    const plain = isTaskHelmet(found.ownedId) ? listOf(state.row.ways[0]?.anyOf).find((entry) => !entry.ids.some(isTaskHelmet)) : undefined;
    return plain === undefined ? [] : [reason('HELMET_PROTECTS', { helmet: index.nameOf(found.ownedId), against: state.against, item: plain.name })];
  }

  // --- The Wilderness rule (W§5.6; the Wilderness plan's 5.6 with D12, D13, D19, D20, D26) ------

  const limit = rule?.limit ?? null;
  const risks = new Map();
  // What a held copy costs to lose and what the game compares it by (riskOf()), once per walk.
  const riskOfId = (id) => {
    if (!risks.has(id)) risks.set(id, riskOf(ctx, id));
    return risks.get(id);
  };

  // A piece of a set the rule wears none of (step 1), where its own conditions do not say so.
  function setSkip(id, state) {
    const setId = setOf(id);
    return setId !== null && state.modes?.[setId] === 'risk' ? reason('SKIP_RISK_SET', { item: index.nameOf(id), set: sets[setId].label }) : null;
  }

  // Why a held copy may not be worn under the rule, or null (W§5.6 "Values", steps 3 and 7).
  // mode: 'wearable', what any pick must be (the weapon and a keeper); 'cheap', what a pick that
  // is not kept must cost; 'unkept', cheap and not worth so much that the game might keep it in
  // the place of the keeper of the lowest keep value (floor: { value, name } of that keeper, null
  // where nothing is kept). A copy is named by its own name: the figure is the copy's.
  function riskSkip(id, mode, floor = null) {
    const risk = riskOfId(id);
    const item = index.nameOf(id);
    if (!isWearable(risk, limit)) {
      return risk.basis === 'gone' ? reason('SKIP_RISK_GONE', { item }) : reason('SKIP_RISK_UNKNOWN', { item, value: risk.keepValue, ...(risk.traded ? { traded: true } : {}) });
    }
    if (mode === 'wearable') return null;
    if (!(risk.limitValue <= limit)) return reason('SKIP_RISK_LIMIT', { item, gp: risk.limitValue, limit, basis: risk.basis });
    if (mode === 'cheap' || floor === null || !(risk.keepValue * ORDER_MARGIN > floor.value)) return null;
    return reason('SKIP_RISK_ORDER', { item, keeper: floor.name });
  }
  const vetoOf = (mode, floor = null) => (id) => riskSkip(id, mode, floor);

  // Why a copy of the ammunition a weapon fires may not be brought under the rule, or null (the
  // project lead's ruling on Q5; the stage 3b part 1 plan, D2): a stack of AMMO_STACK costs more
  // than the limit at its price, or it has no price, so it cannot be known to cost the limit or less.
  function stackSkip(id) {
    const { price } = tradeOfId(ctx, id);
    const item = index.nameOf(id);
    if (!Number.isFinite(price)) return reason('SKIP_RISK_AMMO', { item, stack: AMMO_STACK, limit });
    return price * AMMO_STACK > limit ? reason('SKIP_RISK_AMMO', { item, gp: price * AMMO_STACK, stack: AMMO_STACK, limit }) : null;
  }

  // D2: of copies of ammunition in the walk's order, the first stackSkip() lets through; else, of
  // those with a price, the one whose stack costs least (the first of them on a tie); else none.
  // founds: [Found]. → Found | null
  function stackChoice(founds) {
    const free = founds.find((found) => stackSkip(found.ownedId) === null);
    if (free !== undefined) return free;
    const priceOf = (found) => tradeOfId(ctx, found.ownedId).price;
    const priced = founds.filter((found) => Number.isFinite(priceOf(found)));
    return priced.length === 0 ? null : [...priced].sort((a, b) => priceOf(a) - priceOf(b))[0];
  }

  // The found entries of the row that locks a slot (D26), in the order lockedPick() places them:
  // those the slot's list names, as it ranks them, then the others in the row's order. A Slayer helmet
  // stands before the plain item it does the work of, whichever of them the list names, for it has
  // defences and the plain one none; of two helmets the imbued one is first (the rulings of the full
  // trip, A3). → [{ entry, found }]; the first is lockedPick()'s answer.
  function lockedOrder(slot, founds) {
    const entries = slot === 'weapon' ? weaponEntries('all') : entriesOf(slot, 'all').filter((entry) => !entry.none);
    const order = [];
    const placed = new Set();
    const place = (entry, found) => {
      placed.add(found.ownedId);
      order.push({ entry, found });
    };
    for (const entry of entries) {
      if (!isCandidate(entry.alt.ref)) continue;
      for (const found of founds) {
        if (!placed.has(found.ownedId) && entry.alt.ref.itemIds.includes(found.ownedId)) place(entry, found);
      }
    }
    for (const found of founds) {
      if (!placed.has(found.ownedId)) place(null, found);
    }
    const helmetRank = ({ found }) => (!isTaskHelmet(found.ownedId) ? 2 : index.nameOf(found.ownedId).includes('(i)') ? 0 : 1);
    return order.sort((a, b) => helmetRank(a) - helmetRank(b));
  }

  const fillEnvOf = (weapon) => ({ cls: fillClass(weapon), weaponRow: weapon.row });
  // A fill under the limit is one that lowers none of the first two bonuses the class compares
  // (lowersCompared(); review of the built work, finding 11), and its FILL_STAT names the class
  // they were read for, so that checkSetup() reads the same.
  const cheapFillOk = (row, env) => lowersCompared(row, env) === null;
  // Why such a fill is passed over, named among the fills ranked above the pick.
  const lowersSkip = (id, env) => reason('SKIP_RISK_LOWERS', { item: index.nameOf(id), ...lowersCompared(index.equipmentFor(id), env) });
  const fillClassParam = (env) => (COMBAT_CLASSES.includes(env.cls) || env.cls === 'defence' ? { cls: env.cls } : {});

  // The candidates of a worn slot under the rule (W§5.6 step 4, D12): every entry of its list the
  // walk accepts, judged as walkList() judges it (the part of a multi-style cell for the weapon in
  // hand, a stop at a "None" row), each with its found copy, each item once; then, unless a
  // "None" row came first, the fills rankSlot() ranks. mode: what a copy must be, 'wearable' or
  // 'cheap'. A slot a row of required items locks has the row's found entries instead, in
  // lockedOrder(). → [{ entry: entry|null, found, row }]
  function candidatesOf(slot, state, weapon, mode) {
    if (locks.has(slot)) {
      return lockedOrder(slot, locks.get(slot).founds)
        .filter(({ found }) => riskSkip(found.ownedId, mode) === null)
        .map(({ entry, found }) => ({ entry, found, row: index.equipmentFor(found.ownedId) }));
    }
    if (slot === 'shield' && weapon.row?.isTwoHanded === true) return [];
    const judged = { ...state, veto: vetoOf(mode) };
    const out = [];
    const seen = new Set();
    const add = (entry, found) => {
      if (seen.has(found.ownedId)) return;
      seen.add(found.ownedId);
      out.push({ entry, found, row: index.equipmentFor(found.ownedId) });
    };
    for (const entry of entriesOf(slot, partOfFor(state, weapon))) {
      if (entry.none) return out;
      const answer = judge(entry.alt, judged);
      if (answer.ok) add(entry, answer.found);
    }
    if (noFill) {
      for (const hit of skillRules?.hits(slot, ladderAllows(state, vetoOf(mode))).hits ?? []) add(null, hit.found);
      return out;
    }
    const pool = fillRows(slot, state);
    const env = fillEnvOf(weapon);
    for (const row of rankSlot(slot, [...pool.keys()], env)) {
      if (mode === 'cheap' && !cheapFillOk(row, env)) continue;
      if (riskSkip(pool.get(row), mode) === null) add(null, heldCopy(pool.get(row)));
    }
    return out;
  }

  // One worn slot under the rule: the first of its candidates that `veto` lets through, with what
  // was passed over on the way (W§5.6 step 7).
  // → { entry, found } for an item of the list; { filled, found } for a fill (filled: what
  //   fillSlot() answers over the fills the veto lets through); neither for none; with
  //   passed: the entries of the list passed over, the first few with a reason, in its order;
  //   fillSkips: the fills ranked above the pick that the veto refused, as held items;
  //   none: a "None" row came first; vetoed: a found item was passed over for its loss.
  // cheap: the walk of a slot that is no keeper's, whose fills are held to cheapFillOk().
  function walkRisk(slot, state, weapon, veto, cheap) {
    const judged = { ...state, veto };
    const passed = [];
    let vetoed = false;
    for (const entry of entriesOf(slot, partOfFor(state, weapon))) {
      if (entry.none) return { none: true, passed, fillSkips: [], vetoed };
      const answer = judge(entry.alt, judged);
      if (answer.ok) return { entry, found: answer.found, passed, fillSkips: [], vetoed };
      const risky = RISK_VETOES.includes(answer.reason?.code);
      if (risky) vetoed = true;
      // A copy two names of the list stand for ("Elidinis' ward (f)", "Elidinis' ward") is
      // passed over for what it costs to lose once: the reason names the copy.
      const said = risky && passed.some((skip) => skip.reason.code === answer.reason.code && JSON.stringify(skip.reason.params) === JSON.stringify(answer.reason.params));
      if (answer.reason && !said && passed.length < SKIPPED_SHOWN) passed.push({ alt: entry.alt, reason: answer.reason });
    }
    if (noFill) return { passed, fillSkips: [], vetoed };
    const pool = fillRows(slot, state);
    const env = fillEnvOf(weapon);
    const fillSkips = [];
    const passing = [];
    for (const row of rankSlot(slot, [...pool.keys()], env)) {
      // What it costs to lose first, then whether it lowers what the setup is worn for.
      const why = veto(pool.get(row)) ?? (cheap && !cheapFillOk(row, env) ? lowersSkip(pool.get(row), env) : null);
      if (why === null) {
        passing.push(row);
      } else {
        vetoed = true;
        if (passing.length === 0 && fillSkips.length < SKIPPED_SHOWN) fillSkips.push({ view: heldView(pool.get(row)), reason: why });
      }
    }
    const filled = passing.length === 0 ? null : fillSlot(slot, passing, env);
    return { filled, found: filled === null ? null : heldCopy(pool.get(filled.row)), passed, fillSkips, vetoed };
  }

  // An empty slot of the rule: nothing found may be worn there under the limit (KEEP_EMPTY
  // riskLimit), with what the wiki's list offers under it, of the items it names before a "None"
  // row, found or not, in its order, each list left out where it has none (review of the built
  // work, finding 3):
  //   RISK_BUY, the first BUY_NAMED that can be traded and cost the limit or less, a group by the
  //     item it is shown by (tradeOf()'s rule, namedId());
  //   RISK_BUY_UNLOCKED, the first BUY_NAMED that cannot be traded and that the death table prices
  //     at the limit or less from Perdu's Lost Property shop or as a new one (basis perdu, rebuy).
  // accepts: what the slot may hold of its list (a blessing slot no arrows).
  function riskEmpty(slot, passed, state, explain, partOf, accepts = () => true) {
    const empty = slotOf({ reason: reason('KEEP_EMPTY', { why: 'riskLimit', limit }), passed, state, explain });
    if (!explain) return empty;
    const buy = { items: [], prices: [] };
    const again = { items: [], prices: [] };
    const add = (list, name, price) => {
      if (list.items.length >= BUY_NAMED) return;
      list.items.push(name);
      list.prices.push(price);
    };
    for (const entry of entriesOf(slot, partOf)) {
      if (entry.none) break;
      const { ref } = entry.alt;
      if (!['item', 'group'].includes(ref.kind) || ref.slotOk !== true || !accepts(ref)) continue;
      if (buy.items.includes(ref.wikiName) || again.items.includes(ref.wikiName)) continue;
      const id = namedId(ref);
      const { price, tradeable } = tradeOfId(ctx, id);
      if (tradeable === true) {
        if (Number.isFinite(price) && price <= limit) add(buy, ref.wikiName, price);
        continue;
      }
      if (tradeable !== false) continue;
      const risk = riskOfId(id);
      if (['perdu', 'rebuy'].includes(risk.basis) && Number.isFinite(risk.loss) && risk.loss <= limit) add(again, ref.wikiName, risk.loss);
    }
    if (buy.items.length > 0) empty.details.push(reason('RISK_BUY', { ...buy, limit }));
    if (again.items.length > 0) empty.details.push(reason('RISK_BUY_UNLOCKED', { ...again, limit }));
    return empty;
  }

  // What a slot a row of required items locks could hold under the limit, where it is worn over
  // it and not kept (D26; review of the built work, finding 3): the row's entries for the slot that
  // can be bought for the limit or less (RISK_REQUIRED_BUY), the first BUY_NAMED in the row's
  // order, priced as tradeOf() prices an item. [] where there is none.
  function requiredBuy(slot) {
    const way = listOf(locks.get(slot)?.state?.row?.ways).find((each) => each?.kind === slot && Array.isArray(each.anyOf)) ?? null;
    const items = [];
    const prices = [];
    for (const entry of way?.anyOf ?? []) {
      if (items.length >= BUY_NAMED || items.includes(entry.name)) continue;
      const priced = listOf(entry.ids).map((id) => tradeOfId(ctx, id)).filter((trade) => trade.tradeable === true && Number.isFinite(trade.price));
      const cheapest = priced.length === 0 ? null : Math.min(...priced.map((trade) => trade.price));
      if (cheapest === null || cheapest > limit) continue;
      items.push(entry.name);
      prices.push(cheapest);
    }
    return items.length === 0 ? [] : [reason('RISK_REQUIRED_BUY', { items, prices, limit })];
  }

  // The SlotBank of a worn slot under the rule. keeper: the slot is a keeper's and wears its best
  // (veto: 'wearable'); else what `veto` ('unkept') lets through, a fill with FILL_STAT and the
  // limit (W§6.4). The fills the veto refused before the pick are named behind the entries of the
  // list, with one place kept for them.
  function wornRisk(slot, state, weapon, veto, keeper, explain) {
    const hit = walkRisk(slot, state, weapon, veto, !keeper);
    if (hit.entry) return slotOf({ found: hit.found, entry: hit.entry, reason: rankReason(hit.entry, hit.passed), passed: hit.passed, state, explain });
    const passed = [...hit.passed.slice(0, SKIPPED_SHOWN - Math.min(1, hit.fillSkips.length)), ...hit.fillSkips].slice(0, SKIPPED_SHOWN);
    if (hit.filled) {
      const params = { basis: 'slotStat', metric: hit.filled.metric, value: hit.filled.value, ...(keeper ? {} : { limit, ...fillClassParam(fillEnvOf(weapon)) }) };
      return slotOf({ found: hit.found, reason: reason('FILL_STAT', params), passed, state, explain });
    }
    if (noFill && !hit.none) {
      const ladder = ladderSlot(slot, passed, state, explain, veto);
      if (ladder.slot.pick !== null || !(hit.vetoed || ladder.vetoed)) return ladder.slot;
      return riskEmpty(slot, ladder.slot.skipped.map(({ ref, reason: why }) => ({ view: ref, reason: why })), state, explain, partOfFor(state, weapon));
    }
    if (hit.vetoed) return riskEmpty(slot, passed, state, explain, partOfFor(state, weapon));
    return emptySlot(hit.none ? 'wikiNone' : 'nothingUseful', passed, state, explain);
  }

  // A slot a row of required items locks, under the rule (D26). keeper: it holds a place and wears
  // the row's best entry. Else it wears the first entry `unkept` lets through, with the reasons of
  // the entries ahead of it; where the order passes every cheap one over, the first cheap one all
  // the same (the row needs it); where none is cheap, the best, worn over the limit and unkept.
  function lockedRisk(slot, state, keeper, unkept, explain) {
    const lock = locks.get(slot);
    const order = lockedOrder(slot, lock.founds);
    const wear = ({ entry, found }, passed = []) => slotOf({ found, entry, reason: requiredReason(lock.state), passed, state, explain, details: protects(lock.state, found) });
    if (keeper) return wear(order[0]);
    const ahead = [];
    for (const each of order) {
      const why = unkept(each.found.ownedId);
      if (why === null) return wear(each, ahead.slice(0, SKIPPED_SHOWN));
      ahead.push(each.entry ? { alt: each.entry.alt, reason: why } : { view: heldView(each.found.ownedId), reason: why });
    }
    const at = order.findIndex(({ found }) => isCheap(riskOfId(found.ownedId), limit));
    return at === -1 ? wear(order[0]) : wear(order[at], ahead.slice(0, Math.min(at, SKIPPED_SHOWN)));
  }

  // Step 3: the weapon, as today, with a copy that is not wearable passed over and a fill only
  // among wearable items. With something kept it is never swapped for a cheaper one; with nothing
  // kept it is held to the limit (keptNothingWeapon()). A weapon a row locks is the row's.
  // → what pickWeapon() answers, with `role: 'cheapest'` where keptNothingWeapon() wore the listed
  // weapon of least loss.
  function weaponOfRule(state, explain) {
    if (locks.has('weapon')) {
      const worn = lockedSlot('weapon', state, explain);
      return { slot: worn.slot, found: worn.found, row: index.equipmentFor(worn.found.ownedId), wikiRow: worn.entry?.row ?? null, fill: false, mismatch: null };
    }
    const wearable = { ...state, veto: vetoOf('wearable'), fillFilter: 'wearable' };
    const ofNothingKept = ({ onlyReady }) => keptNothingWeapon({ ...state, onlyReady }, { ...wearable, onlyReady }, explain);
    return rule.kept === 0 ? readyWeapon(ofNothingKept, state) : pickWeapon(wearable, explain);
  }

  // The hint of the variant's label as today's walk keeps it: dropped where nothing it asks for
  // is found (pickWeapon()'s mismatch). wearable: the state of today's walk under the rule.
  // → { hint, mismatch }
  function hintOfToday(wearable) {
    const { mismatch } = pickWeapon(wearable, false);
    return { hint: mismatch === null ? labelHint(variant, listedWeaponRows(variant, index)) : null, mismatch };
  }

  // The listed weapons found that today's walk accepts (wearable, by today's conditions, label hint
  // and the rules of a weapon row), in its order (row, tier, list, as written), each copy once: of
  // the first parts of the cells, and of the switches behind a "+" where no first part has one, as
  // listedWeapon() walks them; with every part (`all`), of both. → [{ entry, found }]
  function listedFound(wearable, hint, all = false) {
    const found = [];
    for (const entries of [weaponEntries(), weaponEntries('later')]) {
      if (found.length > 0 && !all) break;
      for (const entry of entries) {
        const judged = judge(entry.alt, wearable, hint, true);
        if (judged.ok && !found.some((each) => each.found.ownedId === judged.found.ownedId)) found.push({ entry, found: judged.found });
      }
    }
    return found;
  }

  // The weapon with nothing kept (the project lead's ruling on Q4; the stage 3b part 1 plan, D1):
  // it obeys the limit as every other slot does. (a) The listed weapons found are walked as today,
  // every copy over the limit passed over with SKIP_RISK_LIMIT, and the first left is the pick with
  // its reason of today. (b) Where every one of them costs more than the limit, the one that costs
  // least to lose, on a tie the higher wiki rank, then the order of the list (role 'cheapest'). (c)
  // Where none is found, the fill among what is cheap; where no fill is cheap, the fill the account
  // can wear that costs least to lose (role 'cheapestFill'; the review of stage 3b part 1, finding 1:
  // not the strongest, which brought the Scythe of Vitur to Venenatis with nothing kept); where no
  // fill has a loss, the walk of today among what is wearable.
  function keptNothingWeapon(state, wearable, explain) {
    const { hint, mismatch } = hintOfToday(wearable);
    const cheap = { ...state, veto: vetoOf('cheap'), fillFilter: 'cheap' };
    const under = listedWeapon(cheap, hint);
    if (under.winner) return listedPick(under, cheap, explain, mismatch);
    const listed = listedFound(wearable, hint);
    if (listed.length > 0) {
      const lossOf = (each) => riskOfId(each.found.ownedId).loss ?? Infinity;
      const [least] = [...listed].sort((a, b) => lossOf(a) - lossOf(b));
      // Walked again with only that copy let through: what the list ranks above it is passed over
      // for what it costs to lose, and nothing behind it is reached.
      const only = { ...cheap, veto: (id) => (id === least.found.ownedId ? null : riskSkip(id, 'cheap')) };
      return { ...listedPick(listedWeapon(only, hint), only, explain, mismatch), role: 'cheapest' };
    }
    const filled = pickWeapon(cheap, explain);
    return filled.found ? filled : pickWeapon({ ...wearable, fillPick: 'least' }, explain);
  }

  // Steps 3 to 5, and the places step 10 gives: who is kept. → [Keeper] in the order the places
  // were taken; Keeper { place: 'weapon'|wornSlot|'special', ownedId, keepValue, gain }, gain
  // { gain, metric, over? } for a wanted slot that adds a bonus over its cheap choice, else null.
  function planRisk(modes) {
    const state = { modes, weapon: null };
    const weapon = weaponOfRule(state, false);
    state.weapon = weapon.found ? { id: weapon.found.ownedId, row: weapon.row } : null;
    const keepers = [];
    const free = () => keepers.length < rule.kept;
    const keep = (place, id, gain = null) => keepers.push({ place, ownedId: id, keepValue: riskOfId(id).keepValue, gain });
    // A wearable item that costs more than the limit to lose: worn only as a keeper. What is always
    // lost (riskOf() alwaysLost) can be no keeper: the game never keeps it (review, finding 7).
    const dear = (id) => riskSkip(id, 'wearable') === null && riskOfId(id).limitValue > limit && riskOfId(id).alwaysLost !== true;

    // 5.1: the weapon takes the first place, and a tool that is carried in its stead.
    if (weapon.found && free() && dear(weapon.found.ownedId)) keep('weapon', weapon.found.ownedId);
    const tool = skillRules?.carried ?? null;
    if (tool !== null && free() && dear(tool.ownedId)) keep('tool', tool.ownedId);
    // D26: a slot a row of required items locks takes the next, in the order of the slots.
    for (const slot of RISK_SLOTS) {
      if (!locks.has(slot)) continue;
      const [best] = lockedOrder(slot, locks.get(slot).founds);
      if (best && free() && dear(best.found.ownedId)) keep(slot, best.found.ownedId);
    }
    // 5.2 to 5.4: the wanted slots, by what their best adds over their cheap choice in the first
    // two bonuses fillSlot() compares for the class the open slots are filled for (D13); then the
    // higher loss; then the order of the slots. A slot that adds nothing in either comes last.
    const metrics = comparedMetrics(fillClass(weapon)).slice(0, 2);
    const reads = metrics.map((metric) => slotMetric(metric, weapon.row));
    const valueOf = (candidate, at) => (candidate?.row && reads[at] ? num(reads[at](candidate.row)) : 0);
    const wanted = [];
    for (const slot of RISK_SLOTS) {
      if (locks.has(slot)) continue;
      const [best] = candidatesOf(slot, state, weapon, 'wearable');
      if (!best || !dear(best.found.ownedId)) continue;
      const [cheap = null] = candidatesOf(slot, state, weapon, 'cheap');
      const gains = [0, 1].map((at) => roundGain(valueOf(best, at) - valueOf(cheap, at)));
      wanted.push({ slot, best, cheap, gains, loss: riskOfId(best.found.ownedId).loss });
    }
    const adds = (each) => each.gains.some((gain) => gain > 0);
    wanted.sort((a, b) => Number(adds(b)) - Number(adds(a)) || b.gains[0] - a.gains[0] || b.gains[1] - a.gains[1]
      || num(b.loss) - num(a.loss) || WORN_SLOTS.indexOf(a.slot) - WORN_SLOTS.indexOf(b.slot));
    for (const each of wanted) {
      if (!free()) break;
      const at = each.gains.findIndex((gain) => gain > 0);
      const over = each.cheap === null ? {} : { over: each.cheap.entry ? each.cheap.entry.alt.ref.wikiName : index.nameOf(each.cheap.found.ownedId) };
      keep(each.slot, each.best.found.ownedId, at === -1 ? null : { gain: each.gains[at], metric: metrics[at], ...over });
    }
    // Step 10: while a place is free, the most valuable wearable special weapon over the limit.
    const specials = carried({ weapon: weapon.slot.pick })
      .filter((entry) => dear(entry.ownedId))
      .map((entry, at) => ({ entry, at }))
      .sort((a, b) => riskOfId(b.entry.ownedId).keepValue - riskOfId(a.entry.ownedId).keepValue || a.at - b.at);
    for (const { entry } of specials) {
      if (!free()) break;
      keep('special', entry.ownedId);
    }
    return keepers;
  }

  // One walk under the rule with the keepers fixed: the floor (step 6, the lowest keep value of
  // every keeper, the special weapons that took a place among them), the other slots (step 7),
  // the ammunition (step 9: what a weapon fires held to the limit for a stack, D2; a blessing as any worn item) and the
  // special-attack weapons (step 10). → { selection, leftOut, weaponRole }
  //   leftOut: [{ ref, ownedId, loss, basis, cause }], a found special weapon that is not
  //   carried: 'gone' or 'unknown' (not wearable), 'limit' (over the limit, no place for it),
  //   'order' (cheap, but worth nearly as much as the cheapest keeper, D19).
  //   weaponRole: 'cheapest' where the weapon is the listed one of least loss (kept 0, D1 (b) of
  //   the stage 3b part 1 plan), else null.
  function runRisk(modes, keepers, explain) {
    const state = { modes, weapon: null };
    const weapon = weaponOfRule(state, explain);
    if (explain) sayNoAmmo(weapon);
    const slots = { weapon: withTool(weapon.slot) };
    if (explain && harmlessWeapon !== null && weapon.slot.pick !== null) {
      slots.weapon = { ...weapon.slot, warnings: [...weapon.slot.warnings, reason('WEAPON_CANNOT_HARM', { item: weapon.slot.pick.name, against: harmlessWeapon.against })] };
    }
    state.weapon = weapon.found ? { id: weapon.found.ownedId, row: weapon.row } : null;
    const twoHanded = weapon.row?.isTwoHanded === true;
    const placed = new Set(keepers.map((each) => each.place));
    const lowest = keepers.reduce((low, each) => (low === null || each.keepValue < low.keepValue ? each : low), null);
    const floor = lowest === null ? null : { value: lowest.keepValue, name: index.nameOf(lowest.ownedId) };
    const unkept = vetoOf('unkept', floor);

    for (const slot of WORN_SLOTS) {
      if (slot === 'weapon') continue;
      if (locks.has(slot)) {
        slots[slot] = lockedRisk(slot, state, placed.has(slot), unkept, explain);
      } else if (slot === 'shield' && twoHanded) {
        slots.shield = emptySlot('twoHanded', [], state, explain, index.nameOf(weapon.found.ownedId));
      } else if (slot === 'ammo') {
        // A blessing is walked as any worn item is; what the weapon fires, by the price of a stack (D2).
        const takes = weapon.row ? weaponFacts(weapon.row).takes : null;
        slots.ammo = pickAmmo({ ...state, veto: takes === null ? unkept : stackSkip }, weapon, explain);
      } else {
        slots[slot] = wornRisk(slot, state, weapon, placed.has(slot) ? vetoOf('wearable') : unkept, placed.has(slot), explain);
      }
    }

    const picks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, slots[slot].pick]));
    const designatedIds = keepers.filter((each) => each.place === 'special').map((each) => each.ownedId);
    const special = [];
    const leftOut = [];
    for (const entry of carried(picks)) {
      const risk = riskOfId(entry.ownedId);
      let cause = null;
      if (designatedIds.includes(entry.ownedId)) cause = null;
      else if (!isWearable(risk, limit)) cause = risk.basis === 'gone' ? 'gone' : 'unknown';
      else if (!(risk.limitValue <= limit)) cause = 'limit';
      else if (floor !== null && risk.keepValue * ORDER_MARGIN > floor.value) cause = 'order';
      if (cause === null) special.push(entry);
      else leftOut.push({ ref: entry.ref, ownedId: entry.ownedId, loss: risk.loss, basis: risk.basis, cause });
    }
    const selection = {
      slots,
      special,
      twoHanded,
      notes: mismatchNotes(weapon),
      weaponRow: weapon.wikiRow,
      weaponFill: weapon.fill,
      usedSets: lockedSet === null ? [] : [lockedSet],
    };
    return { selection, leftOut, weaponRole: weapon.role ?? null };
  }

  // Whether the ammunition slot holds what the weapon fires: a stack of unknown size, in no
  // figure and no kept set (D20). A blessing there is an item like any other.
  function firesAmmo(selection) {
    const pick = selection.slots.weapon?.pick ?? null;
    const row = pick === null ? null : index.equipmentFor(pick.ownedId);
    return row !== null && weaponFacts(row).takes !== null;
  }

  // Everything a walk wears (without ammunition a weapon fires) and carries, as keptOf() reads it.
  function riskEntries(selection) {
    const fired = firesAmmo(selection);
    const entries = [];
    for (const slot of WORN_SLOTS) {
      const pick = selection.slots[slot]?.pick ?? null;
      if (pick === null || (slot === 'ammo' && fired)) continue;
      entries.push({ place: slot, ownedId: pick.ownedId, keepValue: riskOfId(pick.ownedId).keepValue, loss: riskOfId(pick.ownedId).loss, alwaysLost: riskOfId(pick.ownedId).alwaysLost });
    }
    const tool = selection.slots.weapon.tool ?? null;
    for (const [place, { ownedId }] of [...(tool === null ? [] : [['tool', tool]]), ...selection.special.map((entry) => ['special', entry])]) {
      entries.push({ place, ownedId, keepValue: riskOfId(ownedId).keepValue, loss: riskOfId(ownedId).loss, alwaysLost: riskOfId(ownedId).alwaysLost });
    }
    return entries;
  }

  // The rule for the call (W§5.6): the keepers, then the walk with them; step 8, a keeper the
  // game would not keep gives way (the one of the lowest keep value, on a tie the one taken last)
  // and the walk runs again, until every keeper is kept. The keepers only shrink, so it ends.
  // The weapon that gives way is worn all the same. → Selection with `risk`
  function runRule(explain) {
    const modes = riskModes();
    let keepers = planRisk(modes);
    for (;;) {
      const entries = riskEntries(runRisk(modes, keepers, false).selection);
      const kept = new Set(keptOf(entries, rule.kept));
      const entryOf = (keeper) => entries.find((entry) => entry.place === keeper.place && (keeper.place !== 'special' || entry.ownedId === keeper.ownedId));
      if (keepers.every((keeper) => kept.has(entryOf(keeper)))) break;
      const drop = keepers.reduce((low, each) => (each.keepValue <= low.keepValue ? each : low));
      keepers = keepers.filter((each) => each !== drop);
    }
    const pass = runRisk(modes, keepers, explain);
    return finishRisk(pass.selection, keepers, pass.leftOut, explain, pass.weaponRole);
  }

  // What a held copy risks, as a pick carries it (the plan's 5.6): kept is filled in once the
  // summary says which items the game keeps.
  function riskView(id, designated) {
    const risk = riskOfId(id);
    return {
      loss: risk.loss,
      basis: risk.basis,
      to: risk.to === null ? null : [...risk.to],
      plus: risk.plus,
      keepValue: risk.keepValue,
      limitValue: risk.limitValue,
      kept: false,
      designated,
      assumed: risk.assumed,
      traded: risk.traded,
      alwaysLost: risk.alwaysLost,
    };
  }

  // Puts what the picks risk on them (pick.risk; risk and reasons on the special weapons that are
  // carried), works out the summary (summariseRisk()) and, with explain, says it: RISK_KEPT on a
  // designated pick (with its gain), RISK_KEPT_FREE on another the game keeps, RISK_ASSUMED_VALUE
  // on a designated pick that converts, the loss line on every pick, RISK_ALWAYS_LOST on one the
  // game never keeps; where the rule ran, RISK_ETHER on a weapon whose ether is always lost and
  // RISK_AMMO on what the weapon fires, or RISK_AMMO_NO_PRICE where it has no price.
  // keepers: [] where nothing is designated (the switch off). weaponRole: what runRisk() said of
  // the weapon; 'cheapest' marks weaponUnkept with it (the stage 3b part 1 plan, 5.1).
  function finishRisk(selection, keepers, leftOut, explain, weaponRole = null) {
    const kept = call.risk.kept;
    const fired = firesAmmo(selection);
    const keeperOf = (place, id) => keepers.find((each) => each.place === place && (place !== 'special' || each.ownedId === id)) ?? null;
    for (const slot of WORN_SLOTS) {
      const { pick } = selection.slots[slot];
      if (pick !== null) pick.risk = slot === 'ammo' && fired ? null : riskView(pick.ownedId, keeperOf(slot) !== null);
    }
    const { tool } = selection.slots.weapon;
    if (tool !== undefined) selection.slots.weapon = { ...selection.slots.weapon, tool: { ...tool, risk: riskView(tool.ownedId, keeperOf('tool') !== null) } };
    selection.special = selection.special.map((entry) => ({ ...entry, risk: riskView(entry.ownedId, keeperOf('special', entry.ownedId) !== null), reasons: [] }));

    const summary = summariseRisk(selection, ctx, call, { keepers: keepers.map((each) => each.place), leftOut });
    // With nothing kept, every listed weapon found was over the limit, and this one costs least; or no
    // listed weapon was found, no fill is under the limit, and this fill costs least (cheapestFill).
    if (rule !== null && summary.weaponUnkept !== null && WEAPON_ROLES.includes(weaponRole)) summary.weaponUnkept = { ...summary.weaponUnkept, role: weaponRole };
    const keptSlots = new Set(summary.kept.filter((entry) => entry.place !== 'special').map((entry) => entry.place));
    const toolRisk = selection.slots.weapon.tool?.risk;
    if (toolRisk) toolRisk.kept = keptSlots.has('tool');
    const keptCarried = summary.kept.filter((entry) => entry.place === 'special').map((entry) => entry.ownedId);
    for (const slot of WORN_SLOTS) {
      const { pick } = selection.slots[slot];
      if (pick?.risk) pick.risk.kept = keptSlots.has(slot);
    }
    for (const entry of selection.special) {
      const at = keptCarried.indexOf(entry.ownedId);
      entry.risk.kept = at !== -1;
      if (at !== -1) keptCarried.splice(at, 1);
    }

    if (explain) {
      const linesOf = (id, risk, keeper) => {
        const lines = [];
        if (risk.designated) lines.push(reason('RISK_KEPT', { kept, ...(keeper?.gain ?? {}) }));
        // "also" beside the items meant to be kept; with none of them (the switch off) it is alone.
        else if (risk.kept) lines.push(reason('RISK_KEPT_FREE', { kept, ...(keepers.length > 0 ? { also: true } : {}) }));
        if (risk.designated && risk.basis === 'converted' && risk.assumed) {
          lines.push(reason('RISK_ASSUMED_VALUE', { item: index.nameOf(id), as: risk.to, gp: risk.keepValue, plus: risk.plus }));
        }
        const loss = lossReason(risk);
        // What the game never keeps says so, and why the figure counts it (review, finding 7).
        const always = risk.alwaysLost === true ? [reason('RISK_ALWAYS_LOST', { item: index.nameOf(id) })] : [];
        return [...lines, ...(loss === null ? [] : [loss]), ...always];
      };
      for (const slot of WORN_SLOTS) {
        const { pick } = selection.slots[slot];
        if (pick?.risk) selection.slots[slot].details.push(...linesOf(pick.ownedId, pick.risk, keeperOf(slot)));
      }
      for (const entry of selection.special) entry.reasons = linesOf(entry.ownedId, entry.risk, keeperOf('special', entry.ownedId));
      if (rule !== null) {
        // An item a row needs, worn over the limit and not kept: what of the row costs less.
        for (const { slot } of summary.requiredUnkept) selection.slots[slot].details.push(...requiredBuy(slot));
        // The weapon worn over the limit and not kept: the one the walk would wear under the limit.
        // With nothing kept the walk held the weapon to the limit itself, where it says so by its role.
        if (summary.weaponUnkept !== null && (rule.kept !== 0 || !WEAPON_ROLES.includes(weaponRole))) {
          const cheaper = cheaperWeapon(selection.slots.weapon.pick);
          if (cheaper !== null) summary.weaponUnkept = { ...summary.weaponUnkept, cheaper };
        }
        const weapon = selection.slots.weapon;
        if (weapon.pick !== null && ctx.deathIndex.alwaysLostOf(weapon.pick.ownedId) === 'ether') weapon.warnings.push(reason('RISK_ETHER', { weapon: weapon.pick.name }));
        const ammo = selection.slots.ammo;
        if (ammo.pick !== null && fired) {
          const each = tradeOfId(ctx, ammo.pick.ownedId).price;
          // A fill (FILL_STAT) is no ammunition of the wiki's list (finding 1).
          const fill = ammo.reason?.code === 'FILL_STAT';
          ammo.warnings.push(Number.isFinite(each) ? ammoRisk(ammo.pick, each, weapon.pick, fill) : reason('RISK_AMMO_NO_PRICE', { item: ammo.pick.name, stack: AMMO_STACK, limit }));
        }
      }
    }
    selection.risk = summary;
    return selection;
  }

  // The weapon the rule would wear if the weapon too had to cost the limit or less to lose: the
  // weapon walk of today (pickWeapon()) with every copy over the limit passed over and a fill only
  // among what is cheap, the best-ranked under the limit as ruling 2 has it for the other slots.
  // For a weapon worn over the limit and not kept (W§5.6 step 13): the rule still never swaps it
  // (review of the built work, finding 5, which waits for the user's word), and RISK_WEAPON_UNKEPT
  // names this one beside it. worn: the pick of the weapon slot. → { name, gp } | null where the
  // walk finds none, or the same item.
  function cheaperWeapon(worn) {
    if (locks.has('weapon') || worn === null) return null;
    const modes = riskModes();
    const found = pickWeapon({ modes, weapon: null, veto: vetoOf('cheap'), fillFilter: 'cheap' }, false).found ?? null;
    if (found === null || found.ownedId === worn.ownedId) return null;
    const { loss } = riskOfId(found.ownedId);
    return Number.isFinite(loss) ? { name: index.nameOf(found.ownedId), gp: loss } : null;
  }

  // RISK_AMMO of what the weapon fires (D20; review of the built work, finding 6): the price of one
  // piece, and of a stack of AMMO_STACK; where that stack costs more than the limit, the listed
  // ammunition of the kind the weapon fires, found or not, of which a stack costs the limit or less
  // (the first BUY_NAMED in the list's order, before a "None" row, each priced as tradeOf() prices
  // it), and `over`: the walk held the stack to the limit (D2 of the stage 3b part 1 plan, step 7)
  // and found none within it, so the pick is the one whose stack costs least; with `fill`, of what was
  // found that the weapon fires, none of the list being found (finding 1). Ammunition is no item of
  // the figure or of the kept ones.
  function ammoRisk(pick, each, weaponPick, fill = false) {
    const stackGp = each * AMMO_STACK;
    const params = { item: pick.name, gp: each, stack: AMMO_STACK, stackGp };
    const takes = weaponPick === null ? null : weaponFacts(index.equipmentFor(weaponPick.ownedId)).takes;
    if (stackGp <= limit || takes === null) return reason('RISK_AMMO', params);
    const over = { limit, over: true, ...(fill ? { fill: true } : {}) };
    const cheaper = [];
    const prices = [];
    for (const entry of entriesOf('ammo', 'all')) {
      if (entry.none) break;
      const { ref } = entry.alt;
      if (cheaper.length >= BUY_NAMED || !['item', 'group'].includes(ref.kind) || ref.slotOk !== true || cheaper.includes(ref.wikiName) || ammoKindOfRef(ref) !== takes) continue;
      const { price, tradeable } = tradeOfId(ctx, namedId(ref));
      if (tradeable !== true || !Number.isFinite(price) || price * AMMO_STACK > limit) continue;
      cheaper.push(ref.wikiName);
      prices.push(price);
    }
    return reason('RISK_AMMO', cheaper.length === 0 ? { ...params, ...over } : { ...params, cheaper, prices, ...over });
  }

  // Today's selection of a call with a profile whose rule does not run: the switch off (W§5.6
  // "Risk mode off", D6), which says what the picks risk and nothing is designated; or the switch
  // off without prices, or the death table missing (D28), which says nothing of it: no pick carries risk.
  function withRisk(selection, explain) {
    if (!isObject(ctx.deathIndex) || ctx.prices === null || ctx.prices === undefined) {
      for (const slot of WORN_SLOTS) {
        const { pick } = selection.slots[slot];
        if (pick !== null) pick.risk = null;
      }
      selection.special = selection.special.map((entry) => ({ ...entry, risk: null, reasons: [] }));
      selection.risk = summariseRisk(selection, ctx, call);
      return selection;
    }
    return finishRisk(selection, [], [], explain);
  }

  // The weapon's candidates under the rule (the stage 3b part 1 plan, 5.1, invariant 8): the listed
  // weapons found that today's walk accepts, of every part of the cells, each with whether it costs
  // the limit or less to lose (listed: true); where none is found, the fill the walk would wear among
  // what is cheap, if any (listed: false), else the fills that compete among what may be worn, of
  // which the walk wears the one of least loss with nothing kept (listed: false; the review of the
  // built work, finding 1). [] for a weapon slot a row of required items locks.
  function weaponCandidates(state) {
    if (locks.has('weapon')) return [];
    const wearable = { ...state, veto: vetoOf('wearable'), fillFilter: 'wearable' };
    const view = (found, listed) => ({ ownedId: found.ownedId, name: index.nameOf(found.ownedId), cheap: isCheap(riskOfId(found.ownedId), limit), listed });
    const listed = listedFound(wearable, hintOfToday(wearable).hint, true);
    if (listed.length > 0) return listed.map(({ found }) => view(found, true));
    const filled = pickWeapon({ ...state, veto: vetoOf('cheap'), fillFilter: 'cheap' }, false);
    if (filled.found) return [view(filled.found, false)];
    // No fill among what is cheap: the fills that competed for the one of least loss (finding 1).
    const least = pickWeapon({ ...wearable, fillPick: 'least' }, false);
    return listOfPool(least.pool).map((found) => view(found, false));
  }

  // What the weapon the rule wears fires, as the walk of step 7 finds it before the stack is held to
  // the limit (5.1, invariant 3): the row's ammunition of the kind where a weapon row asks for it,
  // else the listed copies of the kind the walk accepts (listed: true), else the fills of the kind
  // (listed: false); each with whether it has a price and whether a stack costs the limit or less.
  // [] for a weapon that fires nothing.
  function ammoCandidates(state, weapon) {
    const takes = weapon.row ? weaponFacts(weapon.row).takes : null;
    if (takes === null) return [];
    const view = (found, listed) => ({
      ownedId: found.ownedId, name: index.nameOf(found.ownedId), cheap: stackSkip(found.ownedId) === null, priced: Number.isFinite(tradeOfId(ctx, found.ownedId).price), listed,
    });
    const ofRow = rowAmmoOf(weapon);
    if (ofRow.length > 0) return ofRow.map((found) => view(found, true));
    const listed = acceptedOf(entriesOf('ammo'), state, ammoVetoOf(weapon));
    if (listed.length > 0) return listed.map(({ found }) => view(found, true));
    return noFill ? [] : stacksFor(ctx, weapon.row).map((id) => view(heldCopy(id), false));
  }

  // The candidates of one slot under the rule, with the weapon the rule wears (W§7.9 invariant 10;
  // for the weapon and the ammunition, invariants 8 and 3 as the stage 3b part 1 plan's 5.1 has
  // them). → [{ ownedId, name, cheap }], the weapon's and the ammunition's with listed, the
  // ammunition's with priced.
  function candidates(slot) {
    if (!WORN_SLOTS.includes(slot)) return [];
    const modes = riskModes();
    const state = { modes, weapon: null };
    if (slot === 'weapon') return weaponCandidates(state);
    const weapon = weaponOfRule(state, false);
    state.weapon = weapon.found ? { id: weapon.found.ownedId, row: weapon.row } : null;
    if (slot === 'ammo') return ammoCandidates(state, weapon);
    const env = fillEnvOf(weapon);
    return candidatesOf(slot, state, weapon, 'wearable').map(({ entry, found, row }) => ({
      ownedId: found.ownedId,
      name: index.nameOf(found.ownedId),
      cheap: isCheap(riskOfId(found.ownedId), limit) && (entry !== null || locks.has(slot) || cheapFillOk(row, env)),
    }));
  }

  // One walk over all slots. → { selection, coverage, valid, wrongWeapon }; valid: every set
  // that is on is worn whole, from the lists, with the weapon it needs, and a set whose helm goes
  // by the class of the weapon (Void) with the helm of the weapon in hand. wrongWeapon: the sets
  // that are on and worn whole, but not with their weapon. withForms: false leaves out the lesser forms that
  // stand below a listed item.
  function run(modes, explain, withForms = true) {
    const state = { modes, weapon: null, withForms };
    // The gate sets that are on, and a bonus set a tab forces on, in the order of the sets table.
    const on = Object.keys(allSets).filter((setId) => isWorn(modes[setId]));
    // The slots of a set that a row of required items locks in are among the locked slots.
    const forcedFor = (weaponCls) => new Map(on.filter((setId) => setId !== lockedSet)
      .flatMap((setId) => groupsOf(setId, weaponCls).map((group) => [group.slot, { setId, group }])));
    let forced = forcedFor(null);
    const locked = (slot) => lockedSlot(slot, state, explain);
    let valid = true;
    const pieceMissing = new Set();
    const wrongWeapon = [];

    // A piece of the set a tab forces on is walked with the sets table's order and, where the
    // force asks for it, the piece of a group of two that the list does not name (D17).
    const setPiece = (slot) => {
      const { setId, group } = forced.get(slot);
      const forcing = setId === forcedId ? { forcing: group, fallback: force.pieceFallback === true } : {};
      const hit = forcedPiece(slot, group.ids, forcing) ?? (modes[setId] === 'bank' ? { entry: null, found: statuses[setId].bySlot[slot], standsFor: null } : null);
      if (!hit) {
        valid = false;
        pieceMissing.add(setId);
        return null;
      }
      const pieceFor = hit.standsFor === null ? null
        : reason('SET_PIECE_FOR', { ownedName: index.nameOf(hit.found.ownedId), wikiName: hit.standsFor.ref.wikiName, set: labelOf(setId) });
      return { hit, primary: reason('SET_PIECE', { set: labelOf(setId) }), pieceFor };
    };
    const pieceSlot = (piece) => slotOf({ ...piece.hit, reason: piece.primary, pieceFor: piece.pieceFor, state, explain });
    // The task headgear the walk wears in a slot of a set that counts piece by piece stays there.
    const headgearFor = (slot, weapon) => {
      const { setId } = forced.get(slot);
      const own = setId !== forcedId && isPerPiece(allSets[setId]) ? pickWorn(slot, state, weapon, explain) : null;
      return own !== null && own.pick !== null && conditionIndex.isTaskHeadgear(own.pick.ownedId) ? own : null;
    };

    // The weapon first: the shield, the ammunition and some conditions hang on it. The companion
    // of a forced set stands in the weapon slot where its lists name one that is found.
    const ofRow = locks.has('weapon') ? locked('weapon') : null;
    const piece = ofRow === null && forced.has('weapon') ? setPiece('weapon') : null;
    const worn = ofRow ?? (piece ? { slot: pieceSlot(piece), ...piece.hit } : null);
    const companion = worn === null && forcedSet?.companion ? companionWeapon(state, explain) : null;
    const weapon = worn
      ? { slot: worn.slot, found: worn.found, row: index.equipmentFor(worn.found.ownedId), wikiRow: worn.entry?.row ?? null, fill: false, mismatch: null }
      : companion ?? pickWeapon(state, explain);
    if (explain) sayNoAmmo(weapon);
    const slots = { weapon: withTool(weapon.slot) };
    // A weapon row that counts and of which nothing was found: the weapon is picked as on any
    // table, and its slot says that it does not harm the monsters (the row is a blocker).
    if (explain && harmlessWeapon !== null && weapon.slot.pick !== null) {
      slots.weapon = { ...weapon.slot, warnings: [...weapon.slot.warnings, reason('WEAPON_CANNOT_HARM', { item: weapon.slot.pick.name, against: harmlessWeapon.against })] };
    }
    state.weapon = weapon.found ? { id: weapon.found.ownedId, row: weapon.row } : null;
    const twoHanded = weapon.row?.isTwoHanded === true;
    // The weapon of a set that takes both hands cannot be worn next to a locked shield.
    if (twoHanded && shieldLock !== null) valid = false;

    // A set that only pays off with its own weapon (crystal armour with the crystal bow). A
    // set that a row locks in is worn for what it protects from, with any weapon.
    // The helm of the Void set counts with a weapon of its own class alone: on a table of no one
    // class it is the helm of the weapon in hand, and on any other a weapon of another class, or
    // none, gives no set.
    const weaponCls = weapon.found ? weaponFacts(weapon.row).cls : null;
    forced = forcedFor(weaponCls);
    for (const setId of on.filter((each) => each !== lockedSet)) {
      if (piecesOf(setId).some((piece) => piece.byClass) && (weaponCls === null || (cls !== null && cls !== weaponCls))) valid = false;
      const needs = sets[setId]?.withWeapon ?? listOf(allSets[setId]?.companion?.ids);
      const inHand = weapon.found ? index.family(weapon.found.ownedId) : [];
      if (needs.length > 0 && !inHand.some((id) => needs.includes(id))) {
        valid = false;
        wrongWeapon.push(setId);
      }
    }

    for (const slot of WORN_SLOTS) {
      if (slot === 'weapon') continue;
      if (locks.has(slot)) {
        slots[slot] = locked(slot).slot;
        continue;
      }
      if (slot === 'shield' && twoHanded) {
        slots.shield = emptySlot('twoHanded', [], state, explain, index.nameOf(weapon.found.ownedId));
        continue;
      }
      const headgear = forced.has(slot) ? headgearFor(slot, weapon) : null;
      if (headgear !== null) {
        slots[slot] = headgear;
        continue;
      }
      const ofSet = forced.has(slot) ? setPiece(slot) : null;
      // The enhancer a note asks for stands in its slot, where its list names one that is found.
      const ofNote = ofSet === null && noteOn !== null && slot === forcedSet.enhancer.slot ? enhancerSlot(state, explain) : null;
      if (ofSet) slots[slot] = pieceSlot(ofSet);
      else if (ofNote) slots[slot] = ofNote;
      else slots[slot] = slot === 'ammo' ? pickAmmo(state, weapon, explain) : pickWorn(slot, state, weapon, explain);
    }
    Object.assign(slots, warmSlots(slots, state, explain));

    // What the wiki's order put in the place of a piece of a set goes again where the set would be worn
    // whole without it.
    const isByOrder = ({ reason: why }) => ['WIKI_ABOVE', 'HELD_BETTER'].includes(why.code) || why.params?.basis === 'slotOrder';
    const unasked = Object.fromEntries(WORN_SLOTS.filter((slot) => isByOrder(slots[slot])).map((slot) => [slot, pickWorn(slot, state, weapon, explain, false)]));
    const before = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, (unasked[slot] ?? slots[slot]).pick?.ownedId]));
    for (const slot of Object.keys(unasked)) if (isOfWholeSet(ctx, before, slot)) slots[slot] = unasked[slot];

    const picks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, slots[slot].pick]));
    const selection = {
      slots,
      special: carried(picks),
      twoHanded,
      notes: mismatchNotes(weapon),
      weaponRow: weapon.wikiRow,
      weaponFill: weapon.fill,
      usedSets: on,
    };
    // A walk with a set forced on says which, and the enhancer of the set it wears, if any.
    if (forcedSet !== null) {
      const enhancerIds = listOf(forcedSet.enhancer?.ids);
      const inSlot = forcedSet.enhancer ? picks[forcedSet.enhancer.slot] : null;
      selection.forced = forcedId;
      selection.enhancer = inSlot !== null && enhancerIds.includes(inSlot.ownedId) ? inSlot.ownedId : null;
    }
    return {
      selection,
      coverage: coverageOf(picks, Object.keys(lists), twoHanded).coverage,
      valid,
      asks: weapon.asks ?? [],
      wrongWeapon: wrongWeapon.filter((setId) => !pieceMissing.has(setId)),
    };
  }

  // Whether the variant's lists hold a piece for every slot of the set: only then can it be
  // worn from them (namesSet(), the one reading of "the table names the set").
  const listsHold = (setId) => namesSet(variant, sets[setId], variant?.combatClass ?? null);

  // Step 2. Starts with every set off; then each complete set, in the order of the table, is
  // tried on top of the sets already kept, and stays on when the lists are covered better
  // with it. A tie leaves it off. A set that a row of required items locks in is on from the
  // start, and a set one of whose slots a row has locked is not tried: it stays off.
  // A lesser form of a listed item is none of this: the sets are decided as if the bank held none, so that a
  // plain Masori body takes no place from the crystal armour of a Bow of Faerdhinen.
  // forced: the set a tab forces on (D17), on without a trial; the other gate sets are decided on
  // the slots it leaves free: not those of its pieces, of its companion and of a noted enhancer.
  // → { modes, kept }; kept: the walk with those sets, without its explanations and lesser forms, when one was
  // made on the way.
  function decideSets({ forced = forcedId } = {}) {
    const modeOf = (setId, status) => (setId === lockedSet ? 'on' : !status.complete && status.missing.length > 0 ? 'incomplete' : 'off');
    // The gate sets are decided; a bonus set is free.
    const modes = { ...freeModes, ...Object.fromEntries(Object.keys(sets).map((setId) => [setId, modeOf(setId, statuses[setId])])) };
    const slotsOf = (setId) => (allSets[setId] ?? sets[setId]).pieces.map((piece) => piece.slot);
    const forcedSlots = [];
    if (forced !== null) {
      modes[forced] = 'on';
      const set = allSets[forced];
      forcedSlots.push(...slotsOf(forced), ...(set.companion ? [set.companion.slot] : []), ...(noteOn !== null ? [set.enhancer.slot] : []));
    }
    let kept = null;
    for (const setId of Object.keys(sets)) {
      if (setId === lockedSet || setId === forced) continue;
      const taken = [...locks.keys(), ...forcedSlots, ...Object.keys(sets).filter((other) => modes[other] === 'on').flatMap(slotsOf)];
      if (!statuses[setId].complete || !listsHold(setId) || slotsOf(setId).some((slot) => taken.includes(slot))) continue;
      kept ??= run(modes, false, false);
      const trial = run({ ...modes, [setId]: 'on' }, false, false);
      if (!trial.valid) {
        // Wearable from these lists, but not with the weapon in hand: that can be said.
        if (trial.wrongWeapon.includes(setId)) modes[setId] = 'noWeapon';
        continue;
      }
      if (trial.coverage - kept.coverage > SAME_COVERAGE) {
        modes[setId] = 'on';
        kept = trial;
      } else {
        modes[setId] = 'notUsed';
      }
    }
    if (forced === null && setsOfWeapons.length > 0) {
      kept ??= run(modes, false, false);
      return decideSetOfWeapon(modes, kept) ?? { modes, kept };
    }
    return { modes, kept };
  }

  // The set of the weapon in hand, where the decided walk does not wear it (setOfWeapon.js). modes, kept: as
  // decideSets() answers them. → the same with that set on, or null where it is not worn.
  function decideSetOfWeapon(modes, kept) {
    const { slots } = kept.selection;
    const inHand = slots.weapon.pick;
    const set = inHand === null ? null : setOfWeapon(setsOfWeapons, index.family(inHand.ownedId));
    if (set === null || isWorn(modes[set.id])) return null;
    const taken = slotsForSet(set, slots, { isLocked: (slot) => locks.has(slot), isHeadgear: (id) => conditionIndex.isTaskHeadgear(id) });
    if (taken === null) return null;
    // Another set gives its slots up: one that a row of required items asks for has them locked.
    const others = Object.keys(allSets).filter((setId) => isWorn(modes[setId]) && allSets[setId].pieces.some(({ slot }) => taken.includes(slot)));
    const withSet = { ...modes, ...Object.fromEntries(others.map((setId) => [setId, 'notUsed'])), [set.id]: 'bank' };
    const trial = run(withSet, false, false);
    if (!trial.valid || trial.selection.slots.weapon.pick?.ownedId !== inHand.ownedId) return null;
    const isNamed = (slot) => trial.selection.slots[slot].pick.wikiRow !== null;
    const better = trial.coverage - kept.coverage > SAME_COVERAGE;
    return wearsSetOfWeapon(slots, taken, { isAsked: kept.asks.includes(set.id), isNamed, better }) ? { modes: withSet, kept: trial } : null;
  }

  // Whether a list names an item of which the bank holds a lesser form to stand below it.
  const offersForms = () => ORDERED_SLOTS.some((slot) => offeredBy(slot, 'all').some(isLesser));

  return { run, decideSets, offersForms, runRule, withRisk, candidates };
}

// ctx: the SetupContext. call: the SetupCall; call.variant is the variant that is walked.
// explain: false leaves out everything but the picks and their one reason (the summaries of
// the variant strip and the boss list need no more). The picks are the same either way.
// → Selection {
//     slots: { [wornSlot]: SlotBank }   one for each of the eleven worn slots, in the order of WORN_SLOTS
//     special: [{ ref: RefView, owned: true, ownedId }]   the found special-attack weapons
//     twoHanded: boolean                the picked weapon takes both hands
//     notes: [Reason]                   LABEL_MISMATCH, when the label's weapon was not found
//     weaponRow: int|null               the wiki row of the weapon; null for a weapon no list names and for none
//     weaponFill: boolean               the weapon is an estimate: a FILL_STAT or a SPECIAL_MAIN pick
//     usedSets: [setId]                 the gate sets that are worn, and the set a force puts on, in
//                                       the order of the sets table
//     forced?: setId                    only on a walk with `force`: the set it forces on
//     swaps?: [Swap]                    only where an item was put on for the followers of a god (protectionSwaps())
//     enhancer?: itemId|null            only on a walk with `force`: the id in the enhancer's slot
//                                       where it is one of the set's enhancer, else null
//   }
// SlotBank { pick, reason, details, warnings, skipped, switches, alternative, tool? }
//   tool: { kind, ownedId, name, reason }, on the weapon slot of a skilling setup alone, and only where
//     the tool of the skill is carried and not wielded (TOOL_CARRY)
//   pick: { itemId, name, image, ownedId, ownedVariant, wikiRow, wikiTier, rows } | null
//   skipped: [{ ref: RefView, reason }], at most three: the alternatives of the wiki's list that
//     were passed over before the pick. Under a weapon that is a fill, or an empty weapon slot,
//     they are followed by the held weapons that no list names and that are no fill here for one
//     thing alone: they take both hands while a row of required items locks the shield
//     (SKIP_TWO_HANDED), or not every monster is known to be what they are strong against
//     (SKIP_RULE, for a validated row of the condition table).
// A variant without a gear table lists nothing: every slot is then filled from what is found.
// required: what requiredFor(ctx, call) answered, from a caller that asked already; it is
// asked for here otherwise. The walk takes from it the slots it locks and what a weapon row
// leaves in the weapon slot (amendment 8.3 step 3):
//   - A slot a row locks has the primary reason REQUIRED. Its pick has its wiki row and tier
//     where the item stands in the slot's list, and null where no list names it. Of several items of
//     the row a Slayer helmet comes first, with HELMET_PROTECTS among its details.
//   - With the shield locked a two-handed weapon is passed over with SKIP_TWO_HANDED.
//   - Under a weapon row a listed weapon that is none of the row's is passed over without a
//     word, and one that is keeps its wiki reason. Where none is worn, a weapon the row names
//     is worn with REQUIRED, and a bow or a crossbow the row admits for its ammunition is
//     chosen as a fill is (FILL_STAT). With such a bow or crossbow in hand, listed or not, the
//     ammunition slot holds the row's ammunition, with REQUIRED.
// No MISSING_REQUIRED and no REQUIRED_NOTE is made here: those are requiredFor()'s.
//
// A call with a risk profile (call.risk, the Wilderness plan's 5.6) gives a Selection that also
// holds `risk` (SelectionRisk of summariseRisk()), every worn pick `risk` (null for ammunition a
// weapon fires) and every special-attack weapon carried `risk` and `reasons`. A call without a
// profile gives today's Selection, without those keys.
//   - The switch on, with prices and the death table: the Wilderness rule (W§5.6). No set is
//     worn (SKIP_RISK_SET); the weapon is picked as today but for what is not wearable, and with
//     nothing kept under the limit where the wiki's list allows (risk.weaponUnkept.role
//     'cheapest' where it does not, the stage 3b part 1 plan's D1); what the weapon fires is held
//     to the limit for a stack of AMMO_STACK (SKIP_RISK_AMMO, RISK_AMMO over, RISK_AMMO_NO_PRICE;
//     D2); the keepers are the weapon over the limit, the slots a row of required items locks whose best
//     is over it, then the slots whose best is over it by what they add (D13), then special
//     weapons over it, while K places last; every other slot wears its first candidate that is
//     cheap and not worth nearly as much as the cheapest keeper (SKIP_RISK_GONE, _UNKNOWN,
//     _LIMIT, _ORDER behind today's reasons), else it is empty (KEEP_EMPTY riskLimit, RISK_BUY);
//     a keeper the game would not keep gives way; special weapons that are not carried are in
//     risk.leftOut. With explain the slots say what each pick risks (RISK_KEPT, RISK_KEPT_FREE,
//     RISK_ASSUMED_VALUE, the loss line, RISK_ETHER, RISK_AMMO).
//   - The switch off, with prices and the death table: today's picks, what they risk, nothing
//     designated (RISK_KEPT_FREE and the loss line with explain).
//   - The switch on without prices: a RangeError. A setup of such a call is held back
//     (withheldFor() of risk.js), and who forgot to ask must not get picks that nobody checked.
//   - The switch off without prices, and whatever the switch says without the death table: today's
//     picks, risk of D28 (why 'noTable' or 'noPrices', no figure), every pick's risk null, nothing said.
//
// force: { setId, pieceFallback } for a set tab (the set alternative plan, 5.4 and D17), or null.
// The set of the sets table is on without a trial and the other gate sets are decided on the
// slots it leaves free; each piece slot wears the best-placed listed piece found whole (SET_PIECE),
// within one tier in the sets table's order, and with pieceFallback a whole piece of a group of two
// at the place of the other where the lists name only that (SET_PIECE_FOR); the companion stands
// in the weapon slot as a listed weapon (its wiki reason and SET_COMPANION need weapon); where a
// footnote on a piece or the companion names the set's enhancer (enhancerNoteOf()), the enhancer
// is worn from its slot's list (its wiki reason and SET_COMPANION need noted); the ammunition is
// walked with the weapon worn. What cannot be worn leaves its slot to the normal walk. A force with
// a risk profile, or of a set the table does not hold, throws a RangeError.
//
// protect: false leaves the protection from the followers of the gods out (aggression.js), for whoever asks what gear is best and not
// what is worn.
export function selectSlots(ctx, call, { explain = true, required = null, force = null, protect = true } = {}) {
  const profile = isObject(call?.risk) ? call.risk : null;
  if (force !== null) {
    // A set tab is never asked for in the Wilderness, whatever its switch says (D19).
    if (profile !== null) throw new RangeError('selectSlots: no set is forced on for a call with a risk profile');
    const allSets = ctx?.conditionIndex?.allSets ?? {};
    if (!isObject(force) || !isText(force.setId) || !Object.hasOwn(allSets, force.setId)) {
      throw new RangeError(`selectSlots: the sets table holds no set ${JSON.stringify(force?.setId ?? null)} to force on`);
    }
  }
  if (withheldFor(ctx, call) !== null) throw new RangeError('selectSlots: nothing is picked for a call whose risk rule is on while there are no prices');
  const asked = required ?? requiredFor(ctx, call);
  if (profile !== null && profile.on === true && isObject(ctx.deathIndex) && ctx.prices !== null && ctx.prices !== undefined) {
    return createWalk(ctx, call, asked, { kept: profile.kept, limit: profile.limit }).runRule(explain === true);
  }
  const { selection: first, picks } = walkOf(ctx, call, asked, force, explain === true);
  // In the God Wars Dungeon a slot may go to an item of a god whose followers are there (aggression.js). The walk is made again with that
  // slot locked, so that everything around it is decided as for any other locked slot.
  const swaps = protect ? protectionSwaps(ctx, call, asked, first.slots) : [];
  const { selection, walk } = swaps.length === 0 ? { selection: first, walk: picks } : withSwaps(walkOf(ctx, call, withSwapsLocked(ctx, asked, swaps), force, explain === true), swaps);
  return profile === null ? selection : walk.withRisk(selection, explain === true);
}

const withSwaps = ({ selection, picks }, swaps) => ({ selection: { ...selection, swaps }, walk: picks });

// One walk with its sets decided. → { selection, picks: the walk }
function walkOf(ctx, call, asked, force, explain) {
  const walk = createWalk(ctx, call, asked, null, force);
  const { modes, kept } = walk.decideSets();
  // Whether a set was left off as "not used" or as "off" changes a sentence, not a pick.
  return { selection: !explain && kept && !walk.offersForms() ? kept.selection : walk.run(modes, explain).selection, picks: walk };
}

// ctx, call: as selectSlots() takes them; the call carries a risk profile. slot: a worn slot.
// → [{ ownedId, name, cheap }]: the candidates of the slot under the Wilderness rule, as its walk
// lists them with the weapon it wears (W§5.6 step 4; the plan's D12 and D26), each wearable, with
// whether it costs the limit or less to lose. checkSetup() holds an empty slot of why riskLimit
// against it (W§7.9 invariant 10). For the weapon (invariant 8 at kept 0) and the ammunition the
// weapon fires (invariant 3; the stage 3b part 1 plan, 5.1), each candidate also says whether the
// wiki's list names it (listed), and of the ammunition whether it has a price (priced); cheap is
// then of a stack of AMMO_STACK. [] for a call without a profile, prices or the death table.
export function slotCandidates(ctx, call, slot, { required = null } = {}) {
  const profile = isObject(call?.risk) ? call.risk : null;
  if (profile === null || !isObject(ctx.deathIndex) || ctx.prices === null || ctx.prices === undefined || withheldFor(ctx, call) !== null) return [];
  return createWalk(ctx, call, required ?? requiredFor(ctx, call), { kept: profile.kept, limit: profile.limit }).candidates(slot);
}
