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

import { evaluateCondition, setStatus } from './conditions.js';
import { refView as refViewOf } from './context.js';
import { coverageOf } from './coverage.js';
import { bestAmmoStrOf, fillSlot, fillWeapon, rankWeapons } from './fill.js';
import { WORN_SLOTS } from './gearCell.js';
import { reason } from './reasons.js';
import { requiredFor } from './required.js';
import { ammoKindOf, gearClass, isUsableWeapon, labelClass, labelHint, listedWeaponRows, weaponFacts } from './weapons.js';

// How many passed-over items a slot keeps, and how many of them a WIKI_RANK sentence names.
const SKIPPED_SHOWN = 3;
const BETTER_NAMED = 2;
// Fewer pieces of ammunition than this is worth a warning.
const LOW_QTY = 100;
// The two lists the weapon is picked from; at an equal row and tier `weapon` comes first.
const WEAPON_LISTS = ['weapon', 'twoHanded'];
const COMBAT_CLASSES = ['melee', 'ranged', 'magic'];
// A cell without an item that says the slot is left empty on purpose. "None if using a
// two-handed weapon" does not say that of the weapon in hand: the shield of a two-handed
// weapon is settled before its list is read.
const SAYS_NONE = /^none\.?$/i;
// Two coverages that differ by less than this are the same: they are sums of fractions.
const SAME_COVERAGE = 1e-9;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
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
// over there for a stated reason); no piece of a set (a set is worn from the lists or not at
// all); no row of the condition table against it, where task headgear needs a task that is
// known and an item whose strength hangs on the monster (a dragon hunter weapon, a Salve
// amulet) needs every monster of the activity to be known to have the attribute; and, in the
// weapon slot, a weapon to fight with (isUsableWeapon). Each row once, with the first id that
// is held of it. None for a skilling activity.
export function fillCandidates(ctx, call, slot, weapon = null, known = {}) {
  return fillPool(ctx, call, slot, weapon, known).held;
}

// ctx: the SetupContext. call: the SetupCall; the walk is for call.variant. required: what
// requiredFor(ctx, call) answered.
// → { run(modes, explain), decideSets() }. `modes` says of every set of the condition table
// how it stands: 'on' (worn), 'incomplete', 'notUsed' (complete, tried, and the lists were
// covered no better with it), 'noWeapon' (complete and wearable from these lists, but the
// weapon in hand is not the one the set needs) or 'off' (complete, but not wearable from these
// lists: they do not hold all its pieces, or a row of required items has one of its slots).
function createWalk(ctx, call, required) {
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
  // item stays empty.
  const noFill = call.activity?.skilling === true;
  const sets = conditionIndex?.sets ?? {};
  const statuses = Object.fromEntries(Object.entries(sets).map(([setId, set]) => [setId, setStatus(set, ownership, cls)]));
  const setOf = (id) => conditionIndex?.setOf(id) ?? null;
  const rowsOf = (id) => conditionIndex?.rowsOf(id) ?? [];

  // The pieces of a set as this variant needs them: of the Void helms the one of its class.
  const groups = new Map();
  function groupsOf(setId) {
    if (!groups.has(setId)) {
      groups.set(setId, sets[setId].pieces.map((piece) => ({
        slot: piece.slot,
        ids: new Set(piece.byClass ? (cls === null ? COMBAT_CLASSES : [cls]).flatMap((each) => piece.byClass[each]) : piece.ids),
      })));
    }
    return groups.get(setId);
  }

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
  // names. What the list ranks above it is not passed over for a reason: the row has the slot.
  // founds: [Found], not empty. → { entry, found }; entry is null for an item no list names.
  function lockedPick(slot, founds) {
    const entries = slot === 'weapon' ? weaponEntries('all') : entriesOf(slot, 'all').filter((entry) => !entry.none);
    for (const entry of entries) {
      if (!isCandidate(entry.alt.ref)) continue;
      const found = founds.find((each) => entry.alt.ref.itemIds.includes(each.ownedId));
      if (found) return { entry, found };
    }
    return { entry: null, found: founds[0] };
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
    if (condition.source !== 'table') return null;
    const wanted = JSON.stringify(condition);
    const row = ids.flatMap((id) => rowsOf(id)).find((each) => isText(each.rule) && JSON.stringify(each.condition) === wanted);
    return row ? ruleOf(row, item) : null;
  }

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
      const setId = setsAsked(condition).find((asked) => Object.hasOwn(state.modes, asked) && ids.some((id) => setOf(id) === asked));
      const mode = setId === undefined ? null : state.modes[setId];
      if (mode === 'on') continue;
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
  function judge(alt, state, hint = null, asWeapon = false) {
    const { ref } = alt;
    if (!isCandidate(ref)) return SILENT;
    const item = ref.wikiName;
    const admitted = asWeapon && weaponRule ? ref.itemIds.filter(admits) : ref.itemIds;
    if (admitted.length === 0) return SILENT;

    const own = failing(alt.conditions, ref.itemIds, item, state);
    if (own) return passedOver(own.reason);

    // A name can stand for several items. When the copy found first fails a condition of its
    // own, another held copy may still do; what is said in the end is said of the first.
    let ids = admitted;
    let first = null;
    for (;;) {
      const found = ownership.find({ itemIds: ids });
      if (!found || found.marked || found.cls === 'broken') {
        if (first) return first;
        if (!found) return passedOver(reason('NOT_FOUND', { item }));
        return passedOver(reason(found.marked ? 'SKIP_MARKED_UNUSABLE' : 'SKIP_BROKEN', { item }));
      }
      const { ownedId } = found;
      // What a copy's own row says is true of the copy, not of every item of the wiki's name.
      const copy = failing(copyConditions(alt, ownedId), [ownedId], index.nameOf(ownedId), state)
        ?? (asWeapon && shieldLock !== null && takesBothHands(ownedId)
          ? { reason: reason('SKIP_TWO_HANDED', { item, shield: shieldName, against: shieldLock.state.against }) }
          : null);
      if (!copy) {
        if (hint && !hint.test(index.equipmentFor(ownedId))) return { ok: false, reason: reason('SKIP_LABEL', { item, label: hint.weapon }), found };
        return { ok: true, found };
      }
      first ??= passedOver(copy.reason);
      ids = ids.filter((id) => id !== ownedId);
    }
  }

  // Walks the entries of one list. `veto` may pass an alternative over before it is judged.
  // → { entry, found, passed } for the first that is accepted; { none: true, passed } when a
  // "None" row comes first; else { passed }. `passed`: the first few passed over with a reason.
  function walkList(entries, state, veto = null) {
    const passed = [];
    for (const entry of entries) {
      if (entry.none) return { none: true, passed };
      const judged = veto?.(entry.alt) ?? judge(entry.alt, state);
      if (judged.ok) return { entry, found: judged.found, passed };
      if (judged.reason && passed.length < SKIPPED_SHOWN) passed.push({ alt: entry.alt, reason: judged.reason });
    }
    return { passed };
  }

  // The equipment rows of the held items that may fill a slot, each with the id that is held:
  // the items the setup can use, of which a fill is the best. With them, as `keptOut`, the
  // items that only a row about the monsters keeps from filling it.
  const fillPoolOf = (slot, state) => fillPool(ctx, call, slot, state.weapon, { listed: idsListedFor(slot), sets: statuses });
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

  // pick: { itemId, name, image, ownedId, ownedVariant, wikiRow, wikiTier, rows }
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
    };
  }

  const heldCopy = (id) => ownership.find({ itemIds: [id] });

  function rankReason(entry, passed) {
    if (entry.row === 1 && entry.tier === 1) return reason('WIKI_TOP');
    const betterNotFound = passed.filter((skip) => skip.reason.code === 'NOT_FOUND').slice(0, BETTER_NAMED).map((skip) => skip.alt.ref.wikiName);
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
    if (found.cls === 'uncharged') return [reason('VARIANT_UNCHARGED', params)];
    return found.cls === 'degraded' ? [reason('VARIANT_DEGRADED', params)] : [];
  }

  // One SlotBank. given: { found?, entry?, reason, passed?, state, explain, details?, warnings?,
  // alternative? }. Without `found` the slot is empty; without `entry` the pick is a fill.
  // passed: [{ alt, reason }] for an alternative of a wiki list, and [{ view, reason }] for a
  // held item that no list names (keptOutSkips).
  function slotOf(given) {
    const { found = null, entry = null, passed = [], state, explain, details = [], warnings = [], alternative = null } = given;
    const pick = found === null ? null : pickOf(found, entry);
    const slot = { pick, reason: given.reason, details: [], warnings: [], skipped: [], switches: [], alternative: null };
    if (!explain) return slot;

    slot.skipped = passed.map((skip) => ({ ref: skip.view ?? refView(skip.alt.ref), reason: skip.reason }));
    slot.alternative = alternative;
    if (found === null) return slot;

    if (entry !== null) {
      const { ref, notes, conditions } = entry.alt;
      // A set item is named as what the bank holds; any other copy by its own name.
      const ownedName = index.nameOf(found.viaSet ?? found.ownedId);
      if (found.viaSet !== null || !sameName(ownedName, ref.wikiName)) {
        slot.details.push(reason('WIKI_EQUIVALENT', { ownedName, wikiName: ref.wikiName }));
      }
      const others = entry.tierAlts.filter((alt) => alt !== entry.alt).map((alt) => alt.ref.wikiName);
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

  // With a set on, a slot that lists one of its pieces wears the best-placed listed piece that
  // is found whole, wherever it stands in its cell. → { entry, found } | null
  function forcedPiece(slot, ids) {
    const entries = slot === 'weapon' ? weaponEntries('all') : entriesOf(slot, 'all').filter((entry) => !entry.none);
    for (const entry of entries) {
      if (!isCandidate(entry.alt.ref)) continue;
      const pieces = entry.alt.ref.itemIds.filter((id) => ids.has(id));
      const found = pieces.length === 0 ? null : ownership.find({ itemIds: pieces });
      if (found && !found.marked && found.cls !== 'broken') return { entry, found };
    }
    return null;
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
        if (!one && !two && judged.reason && !said && passed.length < SKIPPED_SHOWN) passed.push({ alt: entry.alt, reason: judged.reason });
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

  // Steps 4 and 5 with the label hint of 8.4. → { slot, found, row, wikiRow, fill, mismatch }
  // found, row: the held copy and its equipment row, null without a weapon. mismatch: the
  // label, when no weapon it asks for was found and it was dropped.
  function pickWeapon(state, explain) {
    let hint = labelHint(variant, listedWeaponRows(variant, index));
    let mismatch = null;
    let listed = listedWeapon(state, hint);

    // Step 5: every held weapon of the setup's class that the lists do not name. A class that
    // only the label names restricts them while a weapon of that class is found. `keptOut`
    // follows the same cuts: the weapons that would compete here but for what is fought.
    // Under a weapon row the weapons of the row that were found are all that competes.
    let candidates = null;
    let keptOut = [];
    let bothHands = [];
    if (!listed.winner) {
      if (weaponRule) {
        candidates = weaponRule.found.map((found) => [index.equipmentFor(found.ownedId), found.ownedId]);
      } else {
        const pool = fillPoolOf('weapon', state);
        const ofClass = ([row]) => cls === null || weaponFacts(row).cls === cls;
        const ofNamedClass = ([row]) => weaponFacts(row).cls === namedClass;
        candidates = [...pool.held].filter(ofClass);
        keptOut = [...pool.keptOut].filter(ofClass);
        const ofLabel = namedClass === null ? [] : candidates.filter(ofNamedClass);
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
    const { winner, loser, choice, labelled } = listed;
    // Where the slot is filled or stays empty, the weapons that a locked shield and the
    // monsters alone kept out are named behind the listed ones that were passed over, while
    // the slot has room for them. One place is kept for the best weapon the shield kept out:
    // the fill is then the strongest of what is left, and the row says so.
    const outOfHand = winner || !explain ? [] : bothHandsSkips(bothHands, fillEnv);
    const passed = winner || !explain
      ? listed.passed
      : [...listed.passed.slice(0, SKIPPED_SHOWN - Math.min(1, outOfHand.length)), ...outOfHand, ...keptOutSkips(keptOut)].slice(0, SKIPPED_SHOWN);
    const alternative = !explain ? null
      : labelled ? alternativeOf(labelled, 'notLabel')
        : loser ? alternativeOf(loser, loser.row?.isTwoHanded === true ? 'twoHanded' : 'oneHanded')
          : null;

    if (winner) {
      const details = choice ? [choice] : [];
      const slot = slotOf({ ...winner, reason: rankReason(winner.entry, passed), passed, state, explain, details, alternative });
      // A weapon of a later part is one the wiki lists as a switch of the setup.
      return { slot, found: winner.found, row: winner.row, wikiRow: winner.entry.row, fill: false, mismatch, switched: winner.entry.part > 0 };
    }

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
    const filled = fillWeapon([...heldOf.keys()], fillEnv);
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
    // A table without any weapon list: the sentence says that it lists none.
    const noList = WEAPON_LISTS.every((list) => (lists[list] ?? []).length === 0);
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

  // The class the open slots are filled for: the setup's, else the one its label names, else
  // that of the weapon in hand. Where the weapon in hand is one the wiki lists as a switch (a
  // blowpipe behind "Scythe of Vitur +"), the setup is worn in that weapon's style, and the
  // open slots follow it, as the parts of a table written for switching do.
  const fillClass = (weapon) => {
    const inHand = weapon.row ? weaponFacts(weapon.row).cls : null;
    return weapon.switched === true ? inHand : cls ?? namedClass ?? inHand;
  };

  // Step 7. weapon: what pickWeapon() answered.
  function pickAmmo(state, weapon, explain) {
    const takes = weapon.row ? weaponFacts(weapon.row).takes : null;
    const weaponName = weapon.found ? index.nameOf(weapon.found.ownedId) : null;
    const kindOf = (ref) => {
      const row = [ref.displayId, ...ref.itemIds].map((id) => (id === null ? null : index.equipmentFor(id))).find((each) => each?.slot === 'ammo');
      return row ? ammoKindOf(row) : 'other';
    };
    // What a weapon fires is a fact of the item, so it is said whether the item is found or not.
    // A weapon that fires nothing leaves the slot to a blessing.
    const veto = (alt) => {
      if (!isCandidate(alt.ref)) return SILENT;
      const kind = kindOf(alt.ref);
      if (kind === (takes ?? 'blessing')) return null;
      if (weaponName === null || kind === 'blessing') return SILENT;
      return passedOver(reason('SKIP_AMMO_KIND', { item: alt.ref.wikiName, weapon: weaponName }));
    };

    const hit = walkList(entriesOf('ammo'), state, veto);
    const { passed } = hit;
    // Which arrows a bow can fire is in no dataset. The wiki's rows say it only side by side.
    // A fill, a fill as the weapon, or bolts that the wiki writes for a weapon of a higher row.
    const unverified = (wikiRow) => wikiRow === null || weapon.fill || (weapon.wikiRow !== null && wikiRow < weapon.wikiRow);
    const warningsOf = (found, wikiRow) => {
      if (!explain || takes === null) return [];
      const name = index.nameOf(found.ownedId);
      return [
        ...(found.qty < LOW_QTY ? [reason('LOW_QTY', { item: name, qty: found.qty })] : []),
        ...(unverified(wikiRow) ? [reason('AMMO_TIER_UNVERIFIED', { ammo: name, weapon: weaponName })] : []),
      ];
    };

    // A weapon that a weapon row admits for what it fires wears the row's ammunition of that
    // kind: the first found in the row's order, with its place in the wiki's list where that
    // names it.
    const ownedWeapon = weapon.found?.ownedId ?? null;
    const asked = weaponRule && takes !== null && ownedWeapon !== null && !namedByRule(ownedWeapon) && admits(ownedWeapon)
      ? weaponRule.weapon.ammo.find((found) => ammoKindOfId(found.ownedId) === takes) ?? null
      : null;
    if (asked !== null) {
      const { entry } = lockedPick('ammo', [asked]);
      return slotOf({ found: asked, entry, reason: requiredReason(weaponRule), state, explain, warnings: warningsOf(asked, entry?.row ?? null) });
    }

    if (hit.entry) {
      const { row, rows } = hit.entry;
      const primary = takes === null ? rankReason(hit.entry, passed) : reason('AMMO_FOR_WEAPON', { weapon: weaponName, row, of: rows });
      return slotOf({ ...hit, reason: primary, state, explain, warnings: warningsOf(hit.found, row) });
    }
    if (hit.none) return emptySlot('wikiNone', passed, state, explain);
    // "No blessing was found" would be said of a blessing that was only not looked for.
    if (noFill) return emptySlot('noneFound', passed, state, explain);

    // What the setup can use of the kind the weapon fires (else: of blessings).
    const held = fillRows('ammo', state);
    const ofKind = [...held.keys()].filter((row) => ammoKindOf(row) === (takes ?? 'blessing'));
    if (takes !== null) {
      // Ammunition is worn for its ranged strength, whatever else it has.
      const [best] = ofKind.sort((a, b) => num(b.bonuses?.ranged_str) - num(a.bonuses?.ranged_str) || a.id - b.id);
      if (!best) return emptySlot('noneFound', passed, state, explain);
      const found = heldCopy(held.get(best));
      const primary = reason('FILL_STAT', { basis: 'slotStat', metric: 'ranged strength', value: num(best.bonuses?.ranged_str) });
      return slotOf({ found, reason: primary, passed, state, explain, warnings: warningsOf(found, null) });
    }
    const filled = fillSlot('ammo', ofKind, { cls: fillClass(weapon), weaponRow: weapon.row });
    if (!filled && weaponName === null) return emptySlot('noneFound', passed, state, explain);
    if (!filled) return emptySlot('notNeeded', passed, state, explain, weaponName);
    const primary = reason('FILL_STAT', { basis: 'slotStat', metric: filled.metric, value: filled.value });
    return slotOf({ found: heldCopy(held.get(filled.row)), reason: primary, passed, state, explain });
  }

  // Step 8: any slot but the weapon and the ammunition.
  function pickWorn(slot, state, weapon, explain) {
    const weaponClass = weapon.row ? weaponFacts(weapon.row).cls : null;
    // A table written for switching wears, of a cell's parts, the one for the weapon in hand.
    const partOf = variant?.multiStyle === true && weaponClass !== null
      ? (cell) => Math.max(0, cell.parts.findIndex((part) => part.tiers.some((tier) => tier.alts.some((alt) => {
        const judged = judge(alt, state);
        return judged.ok && gearClass(index.equipmentFor(judged.found.ownedId)) === weaponClass;
      }))))
      : () => 0;

    const hit = walkList(entriesOf(slot, partOf), state);
    if (hit.entry) return slotOf({ ...hit, reason: rankReason(hit.entry, hit.passed), state, explain });
    if (hit.none) return emptySlot('wikiNone', hit.passed, state, explain);
    // Nothing of the list was found; whether another item of the bank would help is not asked.
    if (noFill) return emptySlot('noneFound', hit.passed, state, explain);

    const held = fillRows(slot, state);
    const filled = fillSlot(slot, [...held.keys()], { cls: fillClass(weapon), weaponRow: weapon.row });
    if (!filled) return emptySlot('nothingUseful', hit.passed, state, explain);
    const primary = reason('FILL_STAT', { basis: 'slotStat', metric: filled.metric, value: filled.value });
    return slotOf({ found: heldCopy(held.get(filled.row)), reason: primary, passed: hit.passed, state, explain });
  }

  // Step 9: the special-attack weapons that are found. They are carried, not worn.
  // picks: the pick of every worn slot. One item is in one place (step 10): a copy that is
  // worn is not carried as well, so the weapon in hand is listed here only when another copy
  // of it is held. Nor is one copy carried twice: where the list names an item under two names
  // ("Dragon dagger(p++)" and "Dragon dagger"), a held copy stands for the first of them.
  function carried(picks) {
    const special = [];
    const used = (id) => [...Object.values(picks), ...special].filter((entry) => entry?.ownedId === id).length;
    for (const { alt } of entriesOf('special', 'all').filter((entry) => !entry.none)) {
      if (alt.ref.kind === 'text' || special.some((entry) => entry.ref.wikiName === alt.ref.wikiName)) continue;
      const found = ownership.find({ itemIds: alt.ref.itemIds.filter((id) => ownership.qty(id) > used(id)) });
      if (!found || found.marked || found.cls === 'broken') continue;
      special.push({ ref: refView(alt.ref), owned: true, ownedId: found.ownedId });
    }
    return special;
  }

  // One walk over all slots. → { selection, coverage, valid, wrongWeapon }; valid: every set
  // that is on is worn whole, from the lists, with the weapon it needs. wrongWeapon: the sets
  // that are on and worn whole, but not with their weapon.
  function run(modes, explain) {
    const state = { modes, weapon: null };
    const on = Object.keys(sets).filter((setId) => modes[setId] === 'on');
    // The slots of a set that a row of required items locks in are among the locked slots.
    const forced = new Map(on.filter((setId) => setId !== lockedSet)
      .flatMap((setId) => groupsOf(setId).map((group) => [group.slot, { setId, ids: group.ids }])));
    // A locked slot wears the item of its row, whatever the lists rank above it.
    const locked = (slot) => {
      const lock = locks.get(slot);
      const { entry, found } = lockedPick(slot, lock.founds);
      return { slot: slotOf({ found, entry, reason: requiredReason(lock.state), state, explain }), found, entry };
    };
    let valid = true;
    const pieceMissing = new Set();
    const wrongWeapon = [];

    const setPiece = (slot) => {
      const { setId, ids } = forced.get(slot);
      const hit = forcedPiece(slot, ids);
      if (!hit) {
        valid = false;
        pieceMissing.add(setId);
      }
      return hit ? { hit, primary: reason('SET_PIECE', { set: sets[setId].label }) } : null;
    };

    // The weapon first: the shield, the ammunition and some conditions hang on it.
    const ofRow = locks.has('weapon') ? locked('weapon') : null;
    const piece = ofRow === null && forced.has('weapon') ? setPiece('weapon') : null;
    const worn = ofRow ?? (piece ? { slot: slotOf({ ...piece.hit, reason: piece.primary, state, explain }), ...piece.hit } : null);
    const weapon = worn
      ? { slot: worn.slot, found: worn.found, row: index.equipmentFor(worn.found.ownedId), wikiRow: worn.entry?.row ?? null, fill: false, mismatch: null }
      : pickWeapon(state, explain);
    const slots = { weapon: weapon.slot };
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
    for (const setId of on.filter((each) => each !== lockedSet)) {
      const needs = sets[setId].withWeapon;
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
      const ofSet = forced.has(slot) ? setPiece(slot) : null;
      if (ofSet) slots[slot] = slotOf({ ...ofSet.hit, reason: ofSet.primary, state, explain });
      else slots[slot] = slot === 'ammo' ? pickAmmo(state, weapon, explain) : pickWorn(slot, state, weapon, explain);
    }

    const picks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, slots[slot].pick]));
    const selection = {
      slots,
      special: carried(picks),
      twoHanded,
      notes: weapon.mismatch === null ? [] : [reason('LABEL_MISMATCH', { label: weapon.mismatch })],
      weaponRow: weapon.wikiRow,
      weaponFill: weapon.fill,
      usedSets: on,
    };
    return {
      selection,
      coverage: coverageOf(picks, Object.keys(lists), twoHanded).coverage,
      valid,
      wrongWeapon: wrongWeapon.filter((setId) => !pieceMissing.has(setId)),
    };
  }

  // Whether the variant's lists hold a piece for every slot of the set: only then can it be
  // worn from them.
  const listsHold = (setId) => groupsOf(setId).every(({ slot, ids }) => {
    const names = (entry) => !entry.none && isCandidate(entry.alt.ref) && entry.alt.ref.itemIds.some((id) => ids.has(id));
    return listsOf(slot).some((list) => entriesOf(list, 'all').some(names));
  });

  // Step 2. Starts with every set off; then each complete set, in the order of the table, is
  // tried on top of the sets already kept, and stays on when the lists are covered better
  // with it. A tie leaves it off. A set that a row of required items locks in is on from the
  // start, and a set one of whose slots a row has locked is not tried: it stays off.
  // → { modes, kept }; kept: the walk with those sets, without its explanations, when one was
  // made on the way.
  function decideSets() {
    const modeOf = (setId, status) => (setId === lockedSet ? 'on' : !status.complete && status.missing.length > 0 ? 'incomplete' : 'off');
    const modes = Object.fromEntries(Object.entries(statuses).map(([setId, status]) => [setId, modeOf(setId, status)]));
    const slotsOf = (setId) => sets[setId].pieces.map((piece) => piece.slot);
    let kept = null;
    for (const setId of Object.keys(sets)) {
      if (setId === lockedSet) continue;
      const taken = [...locks.keys(), ...Object.keys(sets).filter((other) => modes[other] === 'on').flatMap(slotsOf)];
      if (!statuses[setId].complete || !listsHold(setId) || slotsOf(setId).some((slot) => taken.includes(slot))) continue;
      kept ??= run(modes, false);
      const trial = run({ ...modes, [setId]: 'on' }, false);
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
    return { modes, kept };
  }

  return { run, decideSets };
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
//     usedSets: [setId]                 the sets that are worn, in the order of the condition table
//   }
// SlotBank { pick, reason, details, warnings, skipped, switches, alternative }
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
//     where the item stands in the slot's list, and null where no list names it.
//   - With the shield locked a two-handed weapon is passed over with SKIP_TWO_HANDED.
//   - Under a weapon row a listed weapon that is none of the row's is passed over without a
//     word, and one that is keeps its wiki reason. Where none is worn, a weapon the row names
//     is worn with REQUIRED, and a bow or a crossbow the row admits for its ammunition is
//     chosen as a fill is (FILL_STAT). With such a bow or crossbow in hand, listed or not, the
//     ammunition slot holds the row's ammunition, with REQUIRED.
// No MISSING_REQUIRED and no REQUIRED_NOTE is made here: those are requiredFor()'s.
export function selectSlots(ctx, call, { explain = true, required = null } = {}) {
  const walk = createWalk(ctx, call, required ?? requiredFor(ctx, call));
  const { modes, kept } = walk.decideSets();
  // Whether a set was left off as "not used" or as "off" changes a sentence, not a pick.
  return explain !== true && kept ? kept.selection : walk.run(modes, explain === true).selection;
}
