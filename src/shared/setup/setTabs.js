// Set tabs (the set alternative plan, D15 to D18, D21 to D23 and D27, its 5.4): a gear table of
// the wiki worn with a complete set it names, offered as a setup of its own, "From my bank" alone.
//
// GearScape computes no damage, so a tab never claims the set is better: it is offered where the
// set is complete in the synced bank, the table names it, and the table's own default walk does
// not already wear it. It is never the default and never what the boss list judges by (D18).
//
// This module decides which tabs a call offers (setTabsOf()), gives each its id (tabId(),
// parseTabId()), says where the wiki's own grids switch Void helms (switchEvidence(), D23) and
// where the Void set is complete and named by none of the wiki's setups of an activity whose grids
// switch all three styles (voidListedNowhere(), D21). The default walks are read through the role
// book of the call (switches.js), the walks the summaries were built from; the only walk of its own
// is the forced walk of a tab it offers.
//
// "Void with switches" (D23, D24) is a tab of the kind switches: offered where a grid of the wiki's
// own wears a Void helm of one class and carries the helm of another, on the first table of the
// worn class that names Void for it (switchesPlanOf(), qualifyingTable()), drawing that grid
// (planGrid()). What it adds to the grid is voidSwitches()'s of switches.js.

import { enhancerNoteOf, namesSet, setStatus } from './conditions.js';
import { coverageOf, isPartialTable, orderVariants } from './coverage.js';
import { WORN_SLOTS } from './gearCell.js';
import { requiredFor } from './required.js';
import { selectSlots } from './select.js';
import { TAB_KINDS, isTab, stripOrder } from './strip.js';
import { ammoFits, ammoKindOf, weaponFacts } from './weapons.js';

export { TAB_KINDS };

const SET_CLASSES = ['melee', 'ranged', 'magic'];
const WEAPON_LISTS = ['weapon', 'twoHanded'];
// The set whose tab is not offered on a known task where the table's default walk wears task
// headgear (D15 (i), D27, the lead's ruling on Q3): the wiki's on-task setup keeps the Slayer
// helmet (i) with the crystal body and legs, whose bonus is per piece.
const CRYSTAL = 'crystal';
// The Void set of the sets table, for "Void with switches" and VOID_NOT_LISTED.
const VOID = 'void';
// The sign between the base's label and the set's in a tab's label ("Ranged · Void Knight"; UI text).
const LABEL_JOIN = ' · ';
// The label of the switches tab (UI text, the plan's rule 18).
const SWITCHES_LABEL = 'Void with switches';
// A tab id: its kind, the set and, after the first "@", the id of the base table (D22).
const TAB_ID = /^(set|switches):([A-Za-z][A-Za-z0-9]*)@(.+)$/s;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const plain = (value) => JSON.parse(JSON.stringify(value ?? null));
const altsOf = (cells) => listOf(cells).flatMap((cell) => listOf(cell?.parts).flatMap((part) => listOf(part?.tiers).flatMap((tier) => listOf(tier?.alts))));

// { kind: 'set'|'switches', setId, baseId } → the id of a tab: 'set:<setId>@<baseId>',
// 'switches:void@<baseId>'. Throws a TypeError for a kind that is none, an empty set or base, or a
// switches tab of another set than Void.
export function tabId({ kind, setId, baseId } = {}) {
  const id = `${kind}:${setId}@${baseId}`;
  if (!TAB_KINDS.includes(kind) || !isText(setId) || !isText(baseId) || parseTabId(id) === null) {
    throw new TypeError(`tabId: no tab of the kind ${JSON.stringify(kind)}, the set ${JSON.stringify(setId)} and the base ${JSON.stringify(baseId)}`);
  }
  return id;
}

// id: anything. → { kind, setId, baseId } of a tab id, or null for any other (a wiki variant id).
export function parseTabId(id) {
  const match = typeof id === 'string' ? TAB_ID.exec(id) : null;
  if (match === null) return null;
  const [, kind, setId, baseId] = match;
  if (kind === 'switches' && setId !== VOID) return null;
  return { kind, setId, baseId };
}

// tabs: the tabs a call offers (setTabsOf()). id: a tab id. → the tab of that id; for the id of a
// switches tab on another base, the switches tab offered now: an activity has one, and its base
// moves with the bank and the task, so a stored choice of it is the choice of the one there is. null
// where none is offered.
export function offeredTabOf(tabs, id) {
  const asked = parseTabId(id);
  if (asked === null) return null;
  const offered = listOf(tabs).filter(isRecord);
  return offered.find((tab) => tab.id === id) ?? (asked.kind === 'switches' ? offered.find((tab) => tab.kind === 'switches') : null) ?? null;
}

// The ids a piece group of a set stands for: the Void helm of the class asked for, any helm for a
// class that is mixed or none (as setStatus() and namesSet() read it).
function groupIds(piece, combatClass) {
  if (!isRecord(piece?.byClass)) return listOf(piece?.ids);
  const classes = SET_CLASSES.includes(combatClass) ? [combatClass] : SET_CLASSES;
  return classes.flatMap((cls) => listOf(piece.byClass[cls]));
}

// A held copy that may be worn: found, not broken and not marked as something the user cannot use.
function usable(ownership, ids) {
  const found = listOf(ids).length === 0 ? null : ownership.find({ itemIds: ids });
  return found !== null && found !== undefined && !found.marked && found.cls !== 'broken';
}

// Whether a weapon list of the variant names the set's companion and the bank holds that copy
// whole (D14): an alternative of the weapon lists, in any row, part or tier, that stands for an id
// of the companion and is found.
function companionListed(ctx, variant, set) {
  const ids = listOf(set.companion?.ids);
  return WEAPON_LISTS.flatMap((list) => altsOf(variant?.gear?.slots?.[list])).some((alt) => {
    if (alt?.ref?.kind === 'text' || alt?.ref?.slotOk !== true) return false;
    return usable(ctx.ownership, listOf(alt.ref.itemIds).filter((id) => ids.includes(id)));
  });
}

// The slots a row of required items locks for the call (§8.3 step 3): a worn row's, the shield of
// the row with two ways, the pieces of a set row, and the weapon slot under a weapon row of which
// something is found (it decides the weapon). setId: the set a row locks, or null.
function lockedSlots(required) {
  const slots = new Set();
  for (const state of [...Object.values(required?.worn ?? {}), required?.twoWay]) {
    if (state?.lock === true && isText(state.slot)) slots.add(state.slot);
  }
  const set = required?.set?.lock === true ? required.set : null;
  for (const piece of listOf(set?.row?.ways?.[0]?.pieces)) slots.add(piece.slot);
  const weapon = required?.weapon;
  if (weapon && !weapon.conditional && listOf(weapon.found).length > 0) slots.add('weapon');
  return { slots, setId: set?.row?.ways?.[0]?.set ?? null };
}

// ctx: the SetupContext. slots: the SlotBank of each worn slot of a walk, { [slot]: { pick } }.
// set: an entry of ConditionIndex.allSets. combatClass: the class of the table. noted: a note of the
// table asks for the set's enhancer (enhancerNoteOf()).
// → [string]: what of the set the walk does not wear, [] where it wears it whole (D15 (j), rule 21):
//   'weapon'        no weapon is worn: the bank holds none for the setup, and a set alone is no setup
//   'piece <slot>'  a piece group whose slot holds no piece of the set; of the Void helms the one
//                   of the class of the weapon worn, whatever the class of the table: its bonus
//                   counts for that class alone (without a weapon the table's, any for none)
//   'companion'     the weapon slot holds none of the set's companion
//   'enhancer'      a noted enhancer is not in its slot
//   'ammunition'    the set's own weapon (a piece, or its companion) fires ammunition, and the
//                   ammunition slot holds none it fires. Any other weapon is the walk's choice, and
//                   its empty ammunition slot says so itself, as on the table
export function setWornGaps(ctx, slots, set, combatClass, { noted = false } = {}) {
  const { index } = ctx;
  const pickOf = (slot) => slots?.[slot]?.pick ?? null;
  const holds = (slot, ids) => {
    const pick = pickOf(slot);
    return pick !== null && (ids.includes(pick.ownedId) || listOf(index.family(pick.ownedId)).some((id) => ids.includes(id)));
  };
  const weapon = pickOf('weapon');
  const weaponRow = weapon === null ? null : index.equipmentFor(weapon.ownedId);
  const facts = isRecord(weaponRow) ? weaponFacts(weaponRow) : null;
  const gaps = weapon === null ? ['weapon'] : [];
  gaps.push(...listOf(set?.pieces).filter((piece) => !holds(piece.slot, groupIds(piece, facts?.cls ?? combatClass))).map((piece) => `piece ${piece.slot}`));
  if (isRecord(set?.companion) && !holds(set.companion.slot, listOf(set.companion.ids))) gaps.push('companion');
  if (noted && isRecord(set?.enhancer) && !holds(set.enhancer.slot, listOf(set.enhancer.ids))) gaps.push('enhancer');
  // The ammunition the set's weapon fires (D14): of its kind, never a blessing, fit for the weapon.
  const takes = facts?.takes ?? null;
  if (takes !== null && isRecord(set) && slotsOfSet(set, false).includes('weapon')) {
    const ammo = pickOf('ammo');
    const ammoRow = ammo === null ? null : index.equipmentFor(ammo.ownedId);
    if (!isRecord(ammoRow) || ammoKindOf(ammoRow) !== takes || !ammoFits(ammoRow, weaponRow)) gaps.push('ammunition');
  }
  return gaps;
}

// The slots a set tab takes from the normal walk: its pieces', its companion's and a noted
// enhancer's.
const slotsOfSet = (set, noted) => [
  ...listOf(set.pieces).map((piece) => piece.slot),
  ...(isRecord(set.companion) ? [set.companion.slot] : []),
  ...(noted && isRecord(set.enhancer) ? [set.enhancer.slot] : []),
];

// Whether a walk wears task headgear (a Slayer helmet, a black mask) in any slot.
const wearsTaskHeadgear = (ctx, selection) => WORN_SLOTS.some((slot) => {
  const pick = selection?.slots?.[slot]?.pick ?? null;
  return pick !== null && ctx.conditionIndex?.isTaskHeadgear(pick.ownedId) === true;
});

// The tab of one set on one table, or null where D15 does not offer it. summary: the table's
// VariantSummary; label: the table's name in the tab's; variant: the table.
function offerOf(ctx, call, summary, label, variant, set, book) {
  const cls = variant.combatClass ?? null;
  // (c) A table of a class the set serves, or of a class that is mixed or none.
  if (SET_CLASSES.includes(cls) && !listOf(set.styles).includes(cls)) return null;
  // (d) Complete in the bank: a found copy of each group that is neither broken nor marked.
  if (!setStatus(set, ctx.ownership, cls).complete) return null;
  // (e) Named by the table, the companion found and named by its weapon lists, a noted enhancer found.
  if (!namesSet(variant, set, cls)) return null;
  if (isRecord(set.companion) && !companionListed(ctx, variant, set)) return null;
  const noted = enhancerNoteOf(variant, set) !== null;
  if (noted && !usable(ctx.ownership, set.enhancer?.ids)) return null;
  // (g) No slot the tab takes is locked by a row of required items, but by the row of this set,
  // which the default then wears (and (f) leaves the set without a tab).
  const forVariant = { ...call, variant };
  const required = requiredFor(ctx, forVariant);
  const locks = lockedSlots(required);
  if (locks.setId !== set.id && slotsOfSet(set, noted).some((slot) => locks.slots.has(slot))) return null;
  // (f) The table's default walk, the one its summary was built from, does not wear the set whole.
  const walked = book.selectionOf(variant);
  const worn = set.kind === 'gate'
    ? listOf(walked?.usedSets).includes(set.id)
    : setWornGaps(ctx, walked?.slots, set, cls, { noted }).filter((gap) => gap !== 'ammunition' && gap !== 'weapon').length === 0;
  if (worn) return null;
  // (i) No crystal tab on a known task where the default wears task headgear.
  if (set.id === CRYSTAL && call?.taskCtx?.onTask === true && wearsTaskHeadgear(ctx, walked)) return null;
  // (j) The forced walk wears the set whole, with a weapon (the helm of its class), its companion,
  // a noted enhancer and the ammunition the set's own weapon fires. One that does not is no tab.
  const forced = selectSlots(ctx, forVariant, { explain: false, required, force: { setId: set.id, pieceFallback: true } });
  if (!listOf(forced.usedSets).includes(set.id) || setWornGaps(ctx, forced.slots, set, cls, { noted }).length > 0) return null;
  return tabSummary('set', set.id, `${label}${LABEL_JOIN}${set.tabLabel}`, summary, variant, forced);
}

// The TabSummary of a tab of kind and set on a table: the base's special, partial, avoid,
// requirements, blockers, page, tab label and style; the coverage and weapon of the forced walk.
function tabSummary(kind, setId, label, summary, variant, forced) {
  const picks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, forced.slots?.[slot]?.pick ?? null]));
  const weapon = picks.weapon;
  return {
    id: tabId({ kind, setId, baseId: variant.id }),
    kind,
    baseId: variant.id,
    setId,
    page: summary.page,
    label,
    tabLabel: summary.tabLabel,
    style: summary.style,
    source: 'gearscape',
    special: summary.special === true,
    partial: summary.partial === true,
    forced: false,
    avoid: summary.avoid === true,
    preferred: false,
    requires: plain(listOf(summary.requires)),
    missingRequired: plain(listOf(summary.missingRequired)),
    ...coverageOf(picks, Object.keys(variant.gear?.slots ?? {}), forced.twoHanded === true),
    weapon: weapon === null ? null : { name: weapon.name, wikiRow: weapon.wikiRow },
    isDefault: false,
  };
}

// ctx: the SetupContext. call: the SetupCall of the activity (call.variant is not read).
// summaries: [VariantSummary] of summariseVariants() for the call. book: the RoleBook of the call
// (createRoleBook()), through which the default walks of the tables are read. mode: 'bank' or
// 'recommended'.
// → [TabSummary], the tabs the call offers (D15, D23), ordered by stripOrder() of their bases, then
// the switches tab of its base (D23) before the set tabs in the order of the sets table:
//   { id, kind: 'set'|'switches', baseId, setId, page, label, tabLabel, style, source: 'gearscape',
//     special, partial, forced: false, avoid, preferred: false, requires, missingRequired, coverage,
//     filled, higher, listed, weapon, isDefault: false }
//   and, for the switches tab, styles: [worn, ...carried] (the classes of its helms, the one worn
//   first) and grid: the label of the wiki's grid it draws.
//   special, partial, avoid, requires, missingRequired, page, tabLabel and style are the base's;
//   coverage, filled, higher, listed and weapon come from the forced walk. label: "{base label} · {set
//   tabLabel}" of a set tab (with the base's style behind its label where two tables share it), "Void with switches" of the switches tab. The base of the switches
//   tab has no Void set tab of its own (D15 (h)): that tab would be the switches tab without its
//   switches. Every other table keeps its Void tab.
// [] in Recommended, for an unknown bank, with any risk profile (D19), for a skilling activity, where
// nothing is fought (the rulings on the stage 3b part 2 plan), and without a book. Plain
// data; the same for the same context and call.
export function setTabsOf(ctx, call, summaries, book, { mode = 'bank' } = {}) {
  if (mode !== 'bank' || !isRecord(book) || ctx?.ownership?.bankKnown !== true || isRecord(call?.risk) || call?.activity?.skilling === true) return [];
  const sets = Object.values(ctx.conditionIndex?.allSets ?? {});
  const variants = new Map(listOf(call?.activity?.variants).map((variant) => [variant?.id, variant]));
  const switches = switchesOffer(ctx, call, summaries);
  const tabs = [];
  const own = listOf(summaries).filter((entry) => isRecord(entry) && !isTab(entry));
  // A table is told from another of its name by its style ("Best in slot" of two fights at the
  // Corporeal Beast), which a tab does not show beside its name: it goes into the name.
  const nameKey = (summary) => String(summary.label).toLowerCase();
  const nameOf = (summary) => (isText(summary.style) && summary.style.toLowerCase() !== nameKey(summary) && own.some((other) => other !== summary && nameKey(other) === nameKey(summary))
    ? `${summary.label} (${summary.style})`
    : summary.label);
  for (const summary of stripOrder(own)) {
    const variant = variants.get(summary.id);
    // (b) A gear table of the wiki that lists a whole setup.
    if (variant?.kind !== 'table' || summary.partial === true || isPartialTable(Object.keys(variant.gear?.slots ?? {}))) continue;
    const isBase = switches !== null && switches.plan.baseId === variant.id;
    if (isBase) tabs.push(switchesTab(switches));
    for (const set of sets) {
      // (h) No Void tab on the base of "Void with switches".
      if (isBase && set.id === VOID) continue;
      const tab = offerOf(ctx, call, summary, nameOf(summary), variant, set, book);
      if (tab !== null) tabs.push(tab);
    }
  }
  return tabs;
}

// --- Void with switches (D23, D24) -----------------------------------------------------------------

// conditionIndex: the ConditionIndex. variant: a variant of an activity. cls: a combat class.
// → whether the variant is a table "Void with switches" may be built on, or take the switch of a
// class from (D23 (a), D25): a gear table of the wiki, whole and not special, of the class, whose
// lists name Void for it (namesSet()).
export function qualifyingTable(conditionIndex, variant, cls) {
  const voidSet = conditionIndex?.allSets?.[VOID] ?? null;
  return isRecord(voidSet) && variant?.kind === 'table' && variant.special !== true && SET_CLASSES.includes(cls) && variant.combatClass === cls
    && isRecord(variant.gear?.slots) && !isPartialTable(Object.keys(variant.gear.slots)) && namesSet(variant, voidSet, cls);
}

// The switches tab a call offers, with what it is built from, or null (D23, D24): { plan, summary,
// base, forced }, the plan, the base's summary and variant, and the base's forced Void walk.
function switchesOffer(ctx, call, summaries) {
  const { conditionIndex, ownership } = ctx;
  const voidSet = conditionIndex?.allSets?.[VOID] ?? null;
  const activity = call?.activity;
  if (!isRecord(voidSet)) return null;
  const evidence = switchEvidence(activity, conditionIndex);
  if (evidence.length === 0) return null;
  // One switches tab per activity: of the class its first evidence grid wears.
  const { worn } = evidence[0];
  const variants = new Map(listOf(activity?.variants).map((variant) => [variant?.id, variant]));
  const tables = listOf(summaries).filter((entry) => isRecord(entry) && !isTab(entry));
  // (a) The base: the first qualifying table of the class in the order setups open by (§8.2),
  // without the stored choice.
  const summary = orderVariants(tables).find((entry) => entry.partial !== true && qualifyingTable(conditionIndex, variants.get(entry.id), worn));
  if (summary === undefined) return null;
  const base = variants.get(summary.id);
  // (c) The gloves, a top, a robe and the helm of the class worn, found whole.
  if (!setStatus(voidSet, ownership, worn).complete) return null;
  // D24: the base's own inventory where it is evidence; else the inventory of a loadout that wears
  // the helm of the class, first in page order; else the own inventory of another qualifying table.
  const ofWorn = evidence.filter((entry) => entry.worn === worn);
  const chosen = ofWorn.find((entry) => listOf(base.inventories).includes(entry.grid))
    ?? ofWorn.find((entry) => entry.owner.kind === 'loadout')
    ?? ofWorn.find((entry) => entry.owner.kind === 'table' && qualifyingTable(conditionIndex, variants.get(entry.owner.variantId), worn));
  if (chosen === undefined) return null;
  // (d) The classes carried are those of the grid's helm cells whose helm is found whole.
  const helm = listOf(voidSet.pieces).find((piece) => isRecord(piece?.byClass));
  const carried = chosen.carried.filter((cls) => usable(ownership, helm?.byClass?.[cls]));
  if (carried.length === 0) return null;
  // As for a set tab (D15 (g)): no slot of the set locked by a row of required items, but by the
  // row of the Void set itself.
  const forVariant = { ...call, variant: base };
  const required = requiredFor(ctx, forVariant);
  const locks = lockedSlots(required);
  if (locks.setId !== VOID && slotsOfSet(voidSet, false).some((slot) => locks.slots.has(slot))) return null;
  // The forced Void walk of the base wears the set whole, with the helm of the class worn.
  const forced = selectSlots(ctx, forVariant, { explain: false, required, force: { setId: VOID, pieceFallback: true } });
  if (!listOf(forced.usedSets).includes(VOID) || setWornGaps(ctx, forced.slots, voidSet, worn).length > 0) return null;

  const owner = variants.get(chosen.owner.variantId);
  const at = gridsOf(owner).findIndex((entry) => entry.grid === chosen.grid);
  const plan = { baseId: base.id, worn, carried, grid: { variantId: owner.id, label: chosen.grid.label, owner: { ...chosen.owner }, at } };
  return { plan, summary, base, forced };
}

// The TabSummary of the switches tab.
const switchesTab = ({ plan, summary, base, forced }) => ({
  ...tabSummary('switches', VOID, SWITCHES_LABEL, summary, base, forced),
  styles: [plan.worn, ...plan.carried],
  grid: plan.grid.label,
});

// ctx: the SetupContext. call: a SetupCall of the activity (call.variant is not read). summaries:
// [VariantSummary] of summariseVariants() for the call, whose order (orderVariants()) gives the
// base. book: the RoleBook of the call, or null (Recommended). mode: 'bank' or 'recommended'.
// → SwitchesPlan | null, the "Void with switches" the call offers (D23, D24):
//   { baseId, worn: cls, carried: [cls], grid: { variantId, label, owner, at } }
//   worn     the class of the first evidence grid of switchEvidence(), whose helm the tab wears
//   baseId   the first table in orderVariants() order that is a gear table of the wiki, whole and
//            not special, of that class, naming Void for it (qualifyingTable())
//   grid     the evidence grid the tab draws (D24): the base's own inventory where it is evidence;
//            else the inventory of a loadout that wears the helm of the class, first in page
//            order; else the own inventory of another qualifying table. variantId is the variant
//            whose grids hold it, at its place among them (inventories in page order, then a
//            loadout's that is not among them; planGrid() finds it), label its label, owner the
//            evidence's owner
//   carried  the classes of the grid's helm cells whose helm is found whole, in the order of the
//            cells; at least one
// null in Recommended, for an unknown bank, with any risk profile, without a book, where no grid of
// the activity is evidence, where no table qualifies, where the gloves, a top, a robe or the helm of
// the class worn is not found whole, where no carried helm is, where a row of required items locks
// a slot of the set, and where the forced Void walk of the base does not wear the set whole.
export function switchesPlanOf(ctx, call, summaries, book, { mode = 'bank' } = {}) {
  if (mode !== 'bank' || !isRecord(book) || ctx?.ownership?.bankKnown !== true || isRecord(call?.risk)) return null;
  return switchesOffer(ctx, call, summaries)?.plan ?? null;
}

// activity: the Activity of a plan. plan: a SwitchesPlan. → the activity's own object of the grid
// the plan names, or null.
export function planGrid(activity, plan) {
  const owner = listOf(activity?.variants).find((variant) => variant?.id === plan?.grid?.variantId);
  return owner === undefined ? null : gridsOf(owner)[plan.grid.at]?.grid ?? null;
}

// The class of the Void helm among ids, of the classes in order; null for none.
function helmClassOf(voidSet, ids) {
  const helm = listOf(voidSet?.pieces).find((piece) => isRecord(piece?.byClass));
  return SET_CLASSES.find((cls) => listOf(helm?.byClass?.[cls]).some((id) => listOf(ids).includes(id))) ?? null;
}

// The classes of the Void helm cells of a grid, in the order of the cells, each once.
function helmCellClasses(voidSet, grid) {
  const classes = [];
  for (const cell of [...listOf(grid?.cells), ...listOf(grid?.overflow)]) {
    if (cell?.kind !== 'item' || !isRecord(cell.ref)) continue;
    const cls = helmClassOf(voidSet, cell.ref.itemIds);
    if (cls !== null && !classes.includes(cls)) classes.push(cls);
  }
  return classes;
}

// The grids of a variant, each with the loadout it belongs to, or null for the variant's own: the
// inventories in page order, then the inventory of any loadout that does not stand among them.
function gridsOf(variant) {
  const loadouts = listOf(variant?.loadouts).filter((loadout) => isRecord(loadout?.inventory));
  const own = listOf(variant?.inventories).map((grid) => ({ grid, loadout: loadouts.find((loadout) => loadout.inventory === grid) ?? null }));
  const more = loadouts.filter((loadout) => !own.some((entry) => entry.grid === loadout.inventory)).map((loadout) => ({ grid: loadout.inventory, loadout }));
  return [...own, ...more];
}

// activity: an Activity. conditionIndex: the ConditionIndex, whose sets table gives the Void helms
// by class and the pieces a table must name (D16).
// → [Evidence], in page order (D23): { worn: cls, carried: [cls], grid, owner }:
//   a grid is evidence where it is the inventory of a loadout that wears a Void helm of class W
//   (owner { kind: 'loadout', variantId, label: the loadout's }), or the own inventory of a table of
//   class W that names Void for W (owner { kind: 'table', variantId, label: the table's }), and it
//   holds a cell of a Void helm of another class C. worn is W; carried the classes C of its helm
//   cells, in the order of the cells. grid is the activity's own object. A grid that several
//   variants share is evidence once, for the first that makes it so.
// Pure over the activity's grids; it reads no bank.
export function switchEvidence(activity, conditionIndex) {
  const voidSet = conditionIndex?.allSets?.[VOID] ?? null;
  if (!isRecord(voidSet)) return [];
  const evidence = [];
  for (const variant of listOf(activity?.variants)) {
    for (const { grid, loadout } of gridsOf(variant)) {
      if (evidence.some((entry) => entry.grid === grid)) continue;
      let worn = null;
      let owner = null;
      if (loadout !== null) {
        worn = helmClassOf(voidSet, loadout.worn?.head?.ref?.itemIds);
        owner = { kind: 'loadout', variantId: variant.id, label: loadout.label };
      } else if (variant.kind === 'table' && SET_CLASSES.includes(variant.combatClass) && namesSet(variant, voidSet, variant.combatClass)) {
        worn = variant.combatClass;
        owner = { kind: 'table', variantId: variant.id, label: variant.label };
      }
      if (worn === null) continue;
      const carried = helmCellClasses(voidSet, grid).filter((cls) => cls !== worn);
      if (carried.length > 0) evidence.push({ worn, carried, grid, owner });
    }
  }
  return evidence;
}

// Whether a loadout wears a piece of the Void set (any helm, a top, a robe, the gloves).
function wearsVoid(voidSet, loadout) {
  const ids = new Set(listOf(voidSet?.pieces).flatMap((piece) => groupIds(piece, null)));
  return Object.values(isRecord(loadout?.worn) ? loadout.worn : {}).some((item) => listOf(item?.ref?.itemIds).some((id) => ids.has(id)));
}

// ctx: the SetupContext. call: a SetupCall of the activity. book: its RoleBook, which gives the role
// and so the class of an inventory cell (D2: the item's own class).
// → whether VOID_NOT_LISTED holds (D21): the bank holds the complete Void set (gloves, a top, a robe
// and any helm); no table of the activity names Void (D16, for its class) and no loadout of the
// wiki's wears a piece of it, so that none of the wiki's setups lists it; and a grid of the activity
// carries gear its tables name in all three classes. False without a known bank or a book.
export function voidListedNowhere(ctx, call, book) {
  const voidSet = ctx?.conditionIndex?.allSets?.[VOID] ?? null;
  if (!isRecord(book) || !isRecord(voidSet) || ctx.ownership?.bankKnown !== true) return false;
  if (!setStatus(voidSet, ctx.ownership, null).complete) return false;
  const activity = call?.activity;
  const variants = listOf(activity?.variants);
  if (variants.some((variant) => variant?.kind === 'table' && namesSet(variant, voidSet, variant.combatClass ?? null))) return false;
  if (variants.some((variant) => listOf(variant?.loadouts).some((loadout) => wearsVoid(voidSet, loadout)))) return false;
  const grids = [...new Set([...listOf(activity?.extras), ...variants.flatMap((variant) => gridsOf(variant).map(({ grid }) => grid))])];
  return grids.some((grid) => {
    const classes = new Set();
    for (const cell of [...listOf(grid?.cells), ...listOf(grid?.overflow)]) {
      if (cell?.kind !== 'item' || !isRecord(cell.ref)) continue;
      const cls = book.roleOf(cell.ref)?.cls ?? null;
      if (SET_CLASSES.includes(cls)) classes.add(cls);
    }
    return classes.size === SET_CLASSES.length;
  });
}
