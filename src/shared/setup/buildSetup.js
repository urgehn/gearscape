// The setup of one variant as a view model (amendment 8.2, 8.7, 8.8 and 16.6), and what is
// needed around it: a summary of every variant of an activity for the variant strip and the
// boss list, the variant that is shown first, and the check that a finished setup breaks none
// of the rules of 8.3 step 10 and 18.3.
//
// A setup has two modes. "From my bank" picks one item per slot from the synced bank, with a
// reason; "Recommended" shows the wiki's lists as written, with a tick on what is found. Both
// carry the wiki's inventories and example loadouts of the variant.
//
// The summaries and the bank setup come from the same slot walk (select.js), once without and
// once with its explanations, so a list and the detail behind it cannot disagree.

import { ownedCounts } from '../items/owned.js';
import { describeReq } from '../requirements/evaluate.js';
import { evaluateCondition, setStatus } from './conditions.js';
import { coverageOf, isPartialTable, orderVariants } from './coverage.js';
import { slotMetric } from './fill.js';
import { WORN_SLOTS } from './gearCell.js';
import { annotateInventory, checkInventory } from './inventory.js';
import { checkReason, reason, reasonSentence } from './reasons.js';
import { exampleLoadouts, recommendedSlots } from './recommended.js';
import { requiredFor } from './required.js';
import { fillCandidates, selectSlots } from './select.js';
import { ammoKindOf, weaponFacts } from './weapons.js';

const MODES = ['bank', 'recommended'];
// The codes that say why a slot holds what it holds. A slot has exactly one of them.
const PRIMARY_CODES = ['WIKI_TOP', 'WIKI_RANK', 'FILL_STAT', 'SPECIAL_MAIN', 'REQUIRED', 'SET_PIECE', 'AMMO_FOR_WEAPON', 'KEEP_EMPTY'];
// A sentence that tells the user what they have or lack, which a synced bank cannot know.
const SAYS_OWN = /you (?:do not|don['\u2019]t) own/i;

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (record, key) => (isRecord(record) && typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined);
const altsOf = (cells) => listOf(cells).flatMap((cell) => cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)));

// What the label of a variant asks of the account, each with its text and its answer.
function requirementsOf(ctx, call) {
  return listOf(call.variant?.requires).map((condition) => ({
    condition,
    text: describeReq(condition),
    status: evaluateCondition(condition, ctx, call),
  }));
}

// The variant the account chose for the activity, when it stored one.
const storedChoice = (account, activity) => own(account?.manual?.variantChoice, activity?.id);

// ctx: the SetupContext. call: the SetupCall; call.variant is not read.
// → [VariantSummary], one per variant of call.activity, in wiki order:
//   { id, page, kind, label, tabLabel, style, special, partial, requires: [{ text, status }],
//     missingRequired: [Reason], coverage, filled, listed, weapon: { name, wikiRow }|null, isDefault }
// partial: the gear table lists only a part of a setup (isPartialTable); false for an example
// loadout. It is a fact of the table, and is known whatever the bank is.
// missingRequired: what the task asks of the setup and was not found, as requiredFor() reports
// it for the variant: the blockers its setup shows. [] while the bank is unknown.
// coverage, filled, listed and weapon are null for an example loadout, which has no ranks, and
// for every variant while the bank is unknown. weapon.wikiRow is null for a weapon the wiki's
// list does not name. isDefault marks the one variant orderVariants() puts first.
export function summariseVariants(ctx, call) {
  const bankKnown = ctx.ownership.bankKnown === true;
  const summaries = listOf(call?.activity?.variants).map((variant) => {
    const forVariant = { ...call, variant };
    // Asked once, and handed to the walk: the summary and the setup behind it read one answer.
    const required = requiredFor(ctx, forVariant);
    const summary = {
      id: variant.id,
      page: variant.page,
      kind: variant.kind,
      label: variant.label,
      tabLabel: variant.tabLabel,
      style: variant.style,
      special: variant.special === true,
      partial: variant.kind === 'table' && isPartialTable(Object.keys(variant.gear?.slots ?? {})),
      requires: requirementsOf(ctx, forVariant).map(({ text, status }) => ({ text, status })),
      missingRequired: required.missing,
      coverage: null,
      filled: null,
      listed: null,
      weapon: null,
      isDefault: false,
    };
    if (variant.kind !== 'table' || !bankKnown) return summary;

    const { slots, twoHanded } = selectSlots(ctx, forVariant, { explain: false, required });
    const picks = Object.fromEntries(WORN_SLOTS.map((slot) => [slot, slots[slot].pick]));
    const weapon = slots.weapon.pick;
    return {
      ...summary,
      ...coverageOf(picks, Object.keys(variant.gear?.slots ?? {}), twoHanded),
      weapon: weapon === null ? null : { name: weapon.name, wikiRow: weapon.wikiRow },
    };
  });

  const [first] = orderVariants(summaries);
  if (first) first.isDefault = true;
  return summaries;
}

// → { variantId, by: 'user'|'default' }: the variant shown when the user names none. The one
// the account stored for the activity, while the wiki still has it; else the first of
// orderVariants(). null for an activity without variants.
export function defaultVariantId(activity, summaries, account) {
  const variants = listOf(activity?.variants);
  if (variants.length === 0) return null;
  const stored = storedChoice(account, activity);
  if (variants.some((variant) => variant.id === stored)) return { variantId: stored, by: 'user' };
  const [first] = orderVariants(summaries);
  return { variantId: (first ?? variants[0]).id, by: 'default' };
}

// → the id of the variant the boss list judges gear by: the best gear table, whatever the
// account stored. That is a whole setup while the activity has one: orderVariants() puts a
// table that lists only a part of a setup after all of them. An example loadout has no ranks
// to judge by. null without a gear table.
export function readinessVariantId(summaries) {
  return orderVariants(summaries).find((summary) => summary.kind === 'table')?.id ?? null;
}

// Why this variant is the one shown first: VARIANT_USER when the account chose it,
// VARIANT_DEFAULT when it is the gear table that fits the bank best. Nothing where neither is
// true: with an unknown bank the first variant is only the first on the wiki, a variant that
// was asked for by its id is not the one shown first, and a table of which the bank fills no
// slot from the wiki's lists fits it no better than any other ("0 of 11 slots are filled").
function variantReasonOf(ctx, call) {
  const { activity, variant } = call;
  if (ctx.ownership.bankKnown !== true) return null;
  const summaries = call.summaries ?? summariseVariants(ctx, call);
  const shown = defaultVariantId(activity, summaries, ctx.account);
  if (shown?.variantId !== variant.id) return null;
  if (shown.by === 'user') return reason('VARIANT_USER');
  const summary = summaries.find((entry) => entry.id === variant.id);
  if (!Number.isInteger(summary?.filled) || !Number.isInteger(summary.listed) || summary.filled === 0) return null;
  // Where another table fills more of its lists, this one is first because of its weapon
  // (8.2), and the sentence says that instead of "fits your synced bank best".
  const fuller = fullerTable(summaries, summary);
  return reason('VARIANT_DEFAULT', { filled: summary.filled, listed: summary.listed, ...(fuller ? { weapon: summary.weapon.name } : {}) });
}

// The first table that orderVariants() puts behind `summary` only because of the weapon: one
// that is on the same footing (a whole setup or a part, special or not, unmet or not), holds no
// weapon of its own list where `summary` holds one, and has the higher coverage. undefined
// where there is none: `summary` is then the table the bank fits best among its like.
function fullerTable(summaries, summary) {
  if (!Number.isInteger(summary.weapon?.wikiRow)) return undefined;
  const footing = (entry) => [entry.partial === true, entry.special === true, listOf(entry.requires).some((requirement) => requirement?.status === 'unmet')].join();
  return listOf(summaries).find((other) => other.kind === 'table' && other.id !== summary.id && footing(other) === footing(summary)
    && !Number.isInteger(other.weapon?.wikiRow) && (other.coverage ?? 0) > (summary.coverage ?? 0));
}

// The notes above the slots, in the order the panel shows them (16.6). This is the one place
// that order is written; the panel shows the list as it is. selection: of bank mode; null
// where nothing was picked, which is in Recommended mode, for an example loadout and while the
// bank is unknown.
// Whether the lists of a variant hold an item that works on a Slayer task alone (a Slayer
// helmet, a black mask): only then does it matter to the setup whether the account is on task.
export function listsTaskOnly(ctx, variant) {
  const { conditionIndex } = ctx;
  return conditionIndex !== null && conditionIndex !== undefined && Object.values(variant?.gear?.slots ?? {})
    .some((cells) => altsOf(cells).some((alt) => alt.ref.itemIds.some((id) => conditionIndex.isTaskHeadgear(id))));
}

// What a setup shows below the inventories of its own variant (amendment 16.5), so that an
// inventory the wiki page packs is never out of sight:
//   - the inventories of the page that fit no gear table and belong to no loadout, always;
//   - for a variant that has no inventory of its own, those of the wiki's example loadouts
//     (the other ones, when the variant is an example itself).
// ctx, call: the pair of context.js; call.variant is the variant on screen. mode: as buildSetup.
// → [InventoryResult & { from: string|null }]: from is the label of the example the inventory
//   belongs to, null for one that belongs to none. Each is annotated as an inventory of no
//   variant: nothing of a table's special-attack list stands in for a cell.
export function otherInventories(ctx, call, mode) {
  const { activity, variant } = call;
  const forNone = { ...call, variant: null };
  const annotate = (grid, from) => ({ ...annotateInventory(grid, ctx, forNone, { mode, special: [] }), from });
  const loose = listOf(activity?.extras).map((grid) => annotate(grid, null));
  if (listOf(variant?.inventories).length > 0) return loose;
  const examples = listOf(activity?.variants).filter((entry) => entry.kind === 'example' && entry.id !== variant?.id);
  return [...loose, ...examples.flatMap((entry) => listOf(entry.inventories).map((grid) => annotate(grid, entry.label)))];
}

// Whether a slot holds one of these items.
const holds = (slots, slot, ids) => {
  const pick = slots?.[slot]?.pick ?? null;
  return pick !== null && ids.includes(pick.ownedId);
};

// The notes of the rows of required items that a setup shows (the decision table of plan
// task 8), in table order. required: what requiredFor() answered. selection: of bank mode, or
// null where nothing was picked.
// A row that is missing is a blocker and has no note, and the note of an inventory row stands
// on its line. A conditional row says what it would ask for. Of the others: where nothing was
// picked the note says what is needed, since no slot does; where slots were picked, a locked
// slot says it itself, and a row that left its slot or its set to the wiki's order says what it
// recommends when the pick is another item. The note of the row with two ways stands on the
// line of its potion where one was found.
function requiredNotes(required, selection) {
  const slots = selection?.slots ?? null;
  return required.rows.filter((state) => {
    if (state.note === null || state.kind === 'inventory') return false;
    if (state.conditional) return true;
    if (slots === null) return !(state.kind === 'twoWay' && state.potion !== null);
    if (state.lock) return false;
    if (state.kind === 'worn') return !holds(slots, state.slot, state.ids);
    return state.kind === 'set' && state.row.ways[0].pieces.some((piece) => !holds(slots, piece.slot, piece.ids));
  }).map((state) => state.note);
}

function notesOf(ctx, call, mode, selection, required) {
  const { activity, variant } = call;
  const { ownership, conditionIndex } = ctx;
  const task = call.taskCtx ?? {};
  const bankKnown = ownership.bankKnown === true;
  const notes = requiredNotes(required, selection);

  for (const { condition, text, status } of requirementsOf(ctx, call)) {
    if (status !== 'met') notes.push(reason('VARIANT_REQUIRES', { requirement: text, status }, condition.sourceUrl));
  }

  // Said only where it changes something: the lists hold an item that works on a task alone.
  const taskOnly = listsTaskOnly(ctx, variant);
  // A task set by hand has no name of its own: it is a task for this activity.
  const taskName = [task.taskName, task.category, activity.title].find(isText);
  // Recommended picks nothing, so its two notes say what is known of the task and nothing of
  // items that are included or left out.
  const wording = mode === 'recommended' ? { mode } : {};
  if (taskOnly && task.onTask === true && taskName !== undefined) notes.push(reason('ON_TASK', { task: taskName, ...wording }));
  if (taskOnly && task.onTask !== true && task.onTask !== false) notes.push(reason('ON_TASK_UNKNOWN', wording));

  // Recommended picks nothing to wear, so it has nothing to say of wearing it.
  if (bankKnown && mode === 'bank') notes.push(reason('WEAR_NOT_CHECKED'));
  if (variant.multiStyle === true) notes.push(reason('MULTI_STYLE'));

  if (selection) {
    notes.push(...selection.notes);
    const picks = Object.values(selection.slots).map((slot) => slot.pick).filter((pick) => pick !== null);
    const salve = picks.find((pick) => conditionIndex?.isSalve(pick.ownedId));
    const headgear = picks.find((pick) => conditionIndex?.isTaskHeadgear(pick.ownedId));
    if (salve && headgear) notes.push(reason('DOES_NOT_STACK', { a: salve.name, b: headgear.name }));
  }

  // Whatever the bank came from. The sentence words the time by the source: an age for one
  // that dates its data by capture, "last changed" for one that is read from a file.
  const { bankAt, bankSource } = ownership;
  if (bankKnown && bankAt !== null && isText(bankSource)) notes.push(reason('BANK_AGE', { source: bankSource, at: bankAt }));
  // In bank mode an unknown bank stops the setup, and is a blocker. Recommended still shows
  // the wiki's lists: there it is the reason why nothing is ticked.
  if (!bankKnown && mode === 'recommended') notes.push(reason('BANK_UNKNOWN'));
  if (variant.crossCheck === 'bucketMismatch') notes.push(reason('CROSSCHECK_MISMATCH'));
  const page = listOf(activity.wikiPages).find((entry) => entry.title === variant.page);
  if (page?.stale === true && Number.isFinite(page.fetchedAt)) notes.push(reason('PAGE_STALE', { at: page.fetchedAt }));
  return notes;
}

// ctx: the SetupContext. call: the SetupCall; the setup is that of call.variant.
// mode: 'bank' | 'recommended'; any other throws a RangeError.
// → SetupResult {
//     activityId, variantId, mode,
//     context: { onTask, taskName, bankKnown, bankAt, bankSource },
//     variantReason: Reason|null,
//     slots: in bank mode { [wornSlot]: SlotBank }, and {} while the bank is unknown;
//            in Recommended { [gearSlot]: SlotRecommended }; {} in both for an example loadout
//     special: [{ ref, owned, ownedId }],   the found special-attack weapons; [] in Recommended
//     loadouts: [{ label, source, worn }],  the example loadouts of the variant, found items marked
//     inventories: [InventoryResult],       its wiki inventories, in page order
//     blockers: [Reason],                   BANK_UNKNOWN, in bank mode; then, in both modes, what
//                                           the task asks for and was not found (MISSING_REQUIRED)
//     notes: [Reason]                       in the order they are shown: what the rows of required
//                                           items ask for (REQUIRED_NOTE) first
//   }
// The rows of required items are asked for once (requiredFor) and the one answer is what the
// slot walk locks by, what the blockers hold and what the notes say.
// The result is plain data. Building it twice from the same context and call gives the same.
export function buildSetup(ctx, call, mode) {
  if (!MODES.includes(mode)) throw new RangeError(`buildSetup: there is no mode ${JSON.stringify(mode)}`);
  const { activity, variant } = call;
  const { ownership } = ctx;
  const task = call.taskCtx ?? {};
  const bankKnown = ownership.bankKnown === true;
  const required = requiredFor(ctx, call);
  const selection = mode === 'bank' && bankKnown && variant.kind === 'table' ? selectSlots(ctx, call, { explain: true, required }) : null;
  const special = selection?.special ?? [];

  return {
    activityId: activity.id,
    variantId: variant.id,
    mode,
    context: {
      onTask: task.onTask === true || task.onTask === false ? task.onTask : 'unknown',
      taskName: isText(task.taskName) ? task.taskName : null,
      bankKnown,
      bankAt: ownership.bankAt,
      bankSource: ownership.bankSource,
    },
    variantReason: variantReasonOf(ctx, call),
    slots: mode === 'recommended' ? recommendedSlots(ctx, call) : selection?.slots ?? {},
    special,
    loadouts: exampleLoadouts(ctx, call),
    inventories: listOf(variant.inventories).map((grid) => annotateInventory(grid, ctx, call, { mode, special })),
    blockers: [...(bankKnown || mode !== 'bank' ? [] : [reason('BANK_UNKNOWN')]), ...required.missing],
    notes: notesOf(ctx, call, mode, selection, required),
  };
}

// Every reason a result holds, each with the place it stands in.
function reasonsOf(result) {
  const placed = [];
  const add = (where, entry) => {
    if (entry !== null && entry !== undefined) placed.push([where, entry]);
  };
  add('variant reason', result.variantReason);
  listOf(result.blockers).forEach((entry) => add('blockers', entry));
  listOf(result.notes).forEach((entry) => add('notes', entry));
  for (const [name, slot] of Object.entries(result.slots ?? {})) {
    add(name, slot.reason);
    listOf(slot.details).forEach((entry) => add(`${name} details`, entry));
    listOf(slot.warnings).forEach((entry) => add(`${name} warnings`, entry));
    listOf(slot.skipped).forEach((entry) => add(`${name} skipped`, entry.reason));
    add(`${name} alternative`, slot.alternative?.reason);
  }
  listOf(result.inventories).forEach((inventory, i) => {
    const where = `inventory ${i + 1}`;
    for (const cell of [...listOf(inventory.cells), ...listOf(inventory.overflow)]) {
      add(where, cell?.reason);
      add(where, cell?.warning);
    }
    listOf(inventory.lines).forEach((line) => add(`${where} lines`, line.reason));
    add(`${where} rune pouch`, inventory.runePouch?.reason);
  });
  return placed;
}

// The rules of the Recommended lists (18.3): they are the lists of the wiki's table, a tick
// stands only on what is held, and a price only on what was not found.
function checkRecommended(result, ctx, variant, fault) {
  const { ownership } = ctx;
  const bankKnown = ownership.bankKnown === true;
  const lists = variant?.gear?.slots ?? {};
  const shown = result.slots ?? {};
  if (Object.keys(shown).join() !== Object.keys(lists).join()) fault('slots', "the lists are not those of the wiki's table");

  for (const [list, slot] of Object.entries(shown)) {
    const rows = listOf(slot.rows);
    if (rows.length !== listOf(lists[list]).length) fault(list, "the rows are not those of the wiki's list");
    for (const alt of rows.flatMap((row) => row.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts)))) {
      const name = alt.ref.wikiName;
      if (alt.owned && !(bankKnown && ownership.qty(alt.ownedId) > 0)) fault(list, `${name} is ticked and is not held`);
      if (alt.price !== null && (alt.owned || !bankKnown || !(alt.price > 0))) fault(list, `${name} has a price it should not have`);
    }
  }
}

// result: a SetupResult. ctx, call: what it was built from; call.variant gives the lists, the
// inventories and the combat class the helm of the Void set must match.
// → [string]: one line per broken rule of 8.3 step 10 and 18.3, each beginning with the place
// it is about; [] for a sound setup. A line here is a bug in the selection, never something to
// show the user.
export function checkSetup(result, ctx, call) {
  const { index, ownership, conditionIndex } = ctx;
  const { variant } = call;
  const problems = [];
  const fault = (where, what) => problems.push(`${where}: ${what}`);
  // Rules 1 to 9a are about the picks of bank mode. Recommended has rows, and no pick.
  const slots = result.mode === 'recommended' ? {} : result.slots ?? {};
  if (result.mode === 'recommended') checkRecommended(result, ctx, variant, fault);
  const picked = Object.entries(slots)
    .filter(([, slot]) => slot.pick !== null && slot.pick !== undefined)
    .map(([name, slot]) => [name, slot.pick]);
  const rowOf = (pick) => index.equipmentFor(pick.ownedId);

  // 1. Every picked id is held, as itself or inside a set item that is.
  const containers = ownedCounts(ctx.account);
  for (const [name, pick] of picked) {
    const found = ownership.find({ itemIds: [pick.ownedId] });
    if (!found || !((containers.get(found.bankId) ?? 0) > 0)) fault(name, `the picked id ${pick.ownedId} is in no synced container`);
  }

  // 2. No shield next to a two-handed weapon.
  const weapon = slots.weapon?.pick ?? null;
  const weaponRow = weapon === null ? null : rowOf(weapon);
  const shield = slots.shield?.pick ?? null;
  if (weaponRow?.isTwoHanded === true && shield !== null) fault('shield', `${shield.name} is picked next to the two-handed ${weapon.name}`);

  // 3. The ammunition is what the weapon fires, or a blessing.
  const ammo = slots.ammo?.pick ?? null;
  const ammoKind = ammo === null ? 'blessing' : ammoKindOf(rowOf(ammo));
  if (ammoKind !== 'blessing' && (weaponRow === null || weaponFacts(weaponRow).takes !== ammoKind)) {
    fault('ammo', `${ammo.name} is not what ${weapon?.name ?? 'no weapon'} fires`);
  }

  // 4. No item is in more places than it is held: the worn slots, and the special-attack
  // weapons that are carried next to them.
  const carriedIds = result.mode === 'recommended' ? [] : listOf(result.special).map((entry) => ['special', { ownedId: entry?.ownedId }]);
  for (const [id, uses] of Map.groupBy([...picked, ...carriedIds], ([, pick]) => pick.ownedId)) {
    const held = ownership.qty(id);
    if (uses.length > held) fault(uses.map(([name]) => name).join(' and '), `the id ${id} is picked ${uses.length} times and held ${held} times`);
  }

  // 5. One primary reason per slot, and every reason sound.
  for (const name of Object.keys(slots).length > 0 ? WORN_SLOTS : []) {
    const slot = slots[name];
    if (!slot) {
      fault(name, 'the slot has no entry');
      continue;
    }
    const secondary = [...listOf(slot.details), ...listOf(slot.warnings)];
    const primary = PRIMARY_CODES.includes(slot.reason?.code) && !secondary.some((entry) => PRIMARY_CODES.includes(entry?.code));
    const empty = slot.pick === null;
    if (!primary) fault(name, 'the slot does not have exactly one primary reason');
    else if (empty !== (slot.reason.code === 'KEEP_EMPTY')) fault(name, `the reason ${slot.reason.code} does not fit ${empty ? 'an empty slot' : 'a pick'}`);
  }
  const reasons = reasonsOf(result);
  for (const [where, entry] of reasons) {
    for (const problem of checkReason(entry)) fault(where, problem);
    // 6. No sentence speaks of owning. A reason without a sentence was reported just above.
    let sentence = '';
    try {
      sentence = reasonSentence(entry, { now: 0 });
    } catch {
      continue;
    }
    if (SAYS_OWN.test(sentence)) fault(where, `the sentence of ${entry.code} says what the user owns`);
  }

  // 12 to 14, 17 and 18 hold the setup against the rows of required items (below). What they
  // need is worked out here, because rule 7 reads it too.
  const required = requiredFor(ctx, call);
  // With picks the rows are held against the slots; without (Recommended, an unknown bank, an
  // example loadout) against the blockers and the notes alone.
  const picking = result.mode === 'bank' && ownership.bankKnown === true && Object.keys(slots).length > 0;
  const pieceSlots = required.set === null ? [] : required.set.row.ways[0].pieces.map((piece) => piece.slot);
  // The row that locks a slot, or null.
  const lockOf = (slot) => [required.worn[slot], required.twoWay?.slot === slot ? required.twoWay : null, pieceSlots.includes(slot) ? required.set : null]
    .find((state) => state?.lock === true) ?? null;

  for (const [name, pick] of picked) {
    // 7. Task headgear only on a task, or where a row of required items locks it in: there it
    // is worn for what it protects from.
    if (conditionIndex?.isTaskHeadgear(pick.ownedId) && result.context?.onTask !== true && lockOf(name) === null) {
      fault(name, `${pick.name} is picked while the account is not known to be on a task`);
    }
    // 8. A piece of a set only with its set, for the class of the variant.
    const setId = conditionIndex?.setOf(pick.ownedId) ?? null;
    if (setId !== null && !setStatus(conditionIndex.sets[setId], ownership, variant?.combatClass ?? null).complete) {
      fault(name, `${pick.name} is picked while its set (${setId}) is not complete`);
    }
    // 9. Never a broken copy.
    if (pick.ownedVariant === 'broken' || index.versionClass(pick.ownedId) === 'broken') fault(name, `the picked copy of ${pick.name} is broken`);
    // 9a. A fill is not on the slot's own wiki list.
    const lists = (name === 'weapon' ? ['weapon', 'twoHanded'] : [name]).flatMap((list) => variant?.gear?.slots?.[list] ?? []);
    if (slots[name].reason?.code === 'FILL_STAT' && altsOf(lists).some((alt) => alt.ref.itemIds.includes(pick.ownedId))) {
      fault(name, `${pick.name} fills the slot although the wiki's list for it names the item`);
    }
  }

  // 9c. A fill is an item the setup can use, it has what it is said to have the highest of,
  // and no other item the setup can use has more of it: the sentence speaks of those items,
  // not of the whole bank. Ammunition is compared with ammunition of its kind.
  const inHand = weapon === null ? null : { id: weapon.ownedId, row: weaponRow };
  for (const [name, pick] of picked) {
    const { code, params } = slots[name].reason ?? {};
    if (code !== 'FILL_STAT' || params?.basis !== 'slotStat') continue;
    const read = slotMetric(params.metric, weaponRow);
    const worn = rowOf(pick);
    const usable = [...fillCandidates(ctx, call, name, inHand).keys()].filter((row) => name !== 'ammo' || ammoKindOf(row) === ammoKindOf(worn));
    if (read === null) {
      fault(name, `"${params.metric}" is no bonus a fill is worn for`);
    } else if (!usable.includes(worn)) {
      fault(name, `${pick.name} fills the slot although this setup cannot use it`);
    } else if (read(worn) !== params.value) {
      fault(name, `${pick.name} has a ${params.metric} of ${read(worn)}, not ${params.value}`);
    } else {
      const most = usable.reduce((best, row) => (read(row) > read(best) ? row : best), worn);
      if (read(most) > params.value) {
        fault(name, `${pick.name} is said to have the highest ${params.metric} among what this setup can use (${params.value}), and ${most.name} has ${read(most)}`);
      }
    }
  }

  // 9d. A weapon fill says that the table lists no weapon exactly when it lists none.
  const weaponWhy = slots.weapon?.reason;
  if (weaponWhy?.code === 'FILL_STAT') {
    const listsWeapon = ['weapon', 'twoHanded'].some((list) => listOf(variant?.gear?.slots?.[list]).length > 0);
    if ((weaponWhy.params?.noList === true) === listsWeapon) {
      fault('weapon', listsWeapon ? 'the fill says the table lists no weapon, and it lists one' : 'the fill speaks of the wiki\'s list, and the table lists no weapon');
    }
  }

  // 9e. A weapon that is called one of the special-attack list is on that list, is on no
  // weapon list, and its sentence says truly whether a listed main weapon was found.
  if (weaponWhy?.code === 'SPECIAL_MAIN' && weapon !== null) {
    const idsOf = (list) => altsOf(variant?.gear?.slots?.[list]).flatMap((alt) => alt.ref.itemIds);
    const main = ['weapon', 'twoHanded'].flatMap((list) => altsOf(variant?.gear?.slots?.[list]));
    const mainFound = main.some((alt) => alt.ref.kind !== 'text' && alt.ref.slotOk === true && ownership.find(alt.ref) !== null);
    if (!idsOf('special').includes(weapon.ownedId)) {
      fault('weapon', `${weapon.name} is called a weapon of the special-attack list, and that list does not name it`);
    } else if (main.some((alt) => alt.ref.itemIds.includes(weapon.ownedId))) {
      fault('weapon', `${weapon.name} is called a weapon of the special-attack list, and a weapon list names it`);
    } else if ((weaponWhy.params?.why === 'noneFound') === mainFound) {
      fault('weapon', `the sentence says ${weaponWhy.params?.why} of the listed main weapons, and ${mainFound ? 'one was found' : 'none was found'}`);
    }
  }

  // 12 to 14, 17 and 18. What a Slayer task asks of the setup (amendment 11.5): every row of
  // required items is locked in, left to the wiki's order with a word about it, or reported as
  // missing, and never two of the three. The blocker of a row with something to carry and of
  // the row with two ways is held here as well; their lines are rules 15 and 19.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // What the result says of a row: its reasons are found by what they name.
  const namesOf = (state) => (state.missing ?? state.note)?.params.anyOf ?? [];
  const saidOf = (state, list, code) => listOf(list).filter((entry) =>
    entry?.code === code && entry.params?.against === state.against && same(entry.params?.anyOf, namesOf(state)));
  const holdsOne = (slot, ids) => {
    const pick = slots[slot]?.pick ?? null;
    return pick !== null && pick !== undefined && ids.includes(pick.ownedId);
  };
  const isRequired = (slot) => slots[slot]?.reason?.code === 'REQUIRED';
  const weaponAsked = required.weapon !== null && !required.weapon.conditional && required.weapon.found.length > 0 ? required.weapon : null;

  for (const state of required.rows) {
    const blockers = saidOf(state, result.blockers, 'MISSING_REQUIRED');
    const notes = saidOf(state, result.notes, 'REQUIRED_NOTE');
    const rule = { worn: 12, inventory: 15, weapon: 17, set: 18, twoWay: 19 }[state.kind];
    const row = `rule ${rule}, the row against ${state.against}`;
    // Missing is said once, among the blockers, and of no row of which something was found.
    if (state.missing !== null && !(blockers.length === 1 && same(blockers[0], state.missing))) {
      fault('blockers', `${row}: nothing of it was found, and its MISSING_REQUIRED does not stand once`);
    } else if (state.missing === null && blockers.length > 0) {
      fault('blockers', `${row}: a MISSING_REQUIRED stands, and the row is not missing`);
    }

    // Whether the row's note stands among the notes, by the decision table of plan task 8.
    let noted = state.note !== null && state.kind !== 'inventory';
    if (noted && !state.conditional && !picking) noted = !(state.kind === 'twoWay' && state.potion !== null);
    if (noted && !state.conditional && picking) noted = false;
    if (picking && !state.conditional) {
      if (state.kind === 'worn' || state.kind === 'twoWay') {
        // 12. A row that locks has its slot: an item of the row, for the row's reason.
        if (state.lock && !(holdsOne(state.slot, state.ids) && isRequired(state.slot))) {
          fault(state.slot, `${row} locks the slot, and it does not hold an item of the row with the reason REQUIRED`);
        }
        // A row that leaves the slot to the wiki's order says what it recommends when the pick is another item.
        if (state.kind === 'worn' && !state.lock && state.note !== null) noted = !holdsOne(state.slot, state.ids);
      } else if (state.kind === 'set') {
        // 18. A set row that locks has every slot of the set.
        const pieces = state.row.ways[0].pieces;
        for (const piece of state.lock ? pieces : []) {
          if (!(holdsOne(piece.slot, piece.ids) && isRequired(piece.slot))) {
            fault(piece.slot, `${row} locks the set, and the slot does not hold its piece with the reason REQUIRED`);
          }
        }
        if (!state.lock && state.note !== null) noted = pieces.some((piece) => !holdsOne(piece.slot, piece.ids));
      } else if (state.kind === 'weapon') {
        // 17. The weapon is one the row names, or one of its categories with ammunition of the
        // row of the kind it fires; or the row is missing. Never both, never neither.
        const spec = state.weapon;
        const inHand = slots.weapon?.pick ?? null;
        const named = inHand !== null && listOf(spec.ids).includes(inHand.ownedId);
        const fires = inHand !== null && !named && listOf(spec.categories).includes(rowOf(inHand)?.category) ? weaponFacts(rowOf(inHand)).takes : null;
        const fired = slots.ammo?.pick ?? null;
        const loaded = fires !== null && fired !== null && listOf(spec.ammoIds).includes(fired.ownedId) && ammoKindOf(rowOf(fired)) === fires;
        if ((named || loaded) === (blockers.length > 0)) {
          // The ammunition is named where the row asks for some.
          const worn = `${inHand?.name ?? 'no weapon'}${spec.ammoIds === null || fired === null ? '' : ` with ${fired.name}`}`;
          fault('weapon', named || loaded
            ? `${row}: the weapon is one of the row, and the row is reported as missing`
            : `${row}: ${worn} is not what the row asks for, and the row is not reported as missing`);
        }
      }
    }
    if (noted !== (notes.length === 1)) {
      fault('notes', `${row}: its REQUIRED_NOTE ${noted ? 'does not stand once' : 'stands, and the setup says it another way'}`);
    } else if (noted && !same(notes[0], state.note)) {
      fault('notes', `${row}: its REQUIRED_NOTE is not the one the row gives`);
    }
  }
  // Nothing is said of a row the table does not apply to the setup.
  const ofRows = (list, code, own) => listOf(list).filter((entry) => entry?.code === code && !required.rows.some((state) => same(entry, own(state))));
  if (ofRows(result.blockers, 'MISSING_REQUIRED', (state) => state.missing).length > 0) fault('blockers', 'a MISSING_REQUIRED that no row of required items gives');
  if (ofRows(result.notes, 'REQUIRED_NOTE', (state) => state.note).length > 0) fault('notes', 'a REQUIRED_NOTE that no row of required items gives');

  // 13. REQUIRED stands only on a slot a row locks, or on the weapon and the ammunition a
  // weapon row asks for, and it names what that row is against.
  for (const name of Object.keys(slots).filter(isRequired)) {
    const by = lockOf(name) ?? (weaponAsked !== null && (name === 'weapon' || (name === 'ammo' && weaponAsked.weapon.ammoIds !== null)) ? weaponAsked : null);
    const said = slots[name].reason.params ?? {};
    if (by === null) fault(name, 'rule 13: the reason REQUIRED stands on a slot no row of required items has');
    else if (said.against !== by.against || said.strength !== by.row.strength) fault(name, `rule 13: REQUIRED names ${String(said.against)}, and the row is against ${by.against}`);
  }
  // 14. With the shield locked by a row the weapon takes one hand.
  if (picking && lockOf('shield') !== null && weaponRow?.isTwoHanded === true) {
    fault('weapon', `rule 14: ${weapon.name} is two-handed, and the row against ${lockOf('shield').against} locks the shield`);
  }

  // 9b. Nothing is said to fit a bank that is not known, and the note about the bank names
  // the source the bank came from: the source decides how its time is worded.
  const has = (test) => reasons.some(([, entry]) => test(entry));
  if (result.context?.bankKnown !== true && has((entry) => entry.code === 'VARIANT_DEFAULT')) {
    fault('variant reason', 'VARIANT_DEFAULT while the bank is not known');
  }
  // The two sentences of VARIANT_DEFAULT: "fits your synced bank best" only where no table on
  // the same footing fills more of its lists, and the weapon named is the one that is worn.
  const first = result.variantReason;
  if (first?.code === 'VARIANT_DEFAULT' && result.context?.bankKnown === true) {
    const summaries = call.summaries ?? summariseVariants(ctx, call);
    const own = summaries.find((entry) => entry.id === variant.id);
    const fuller = own ? fullerTable(summaries, own) : undefined;
    if (first.params?.weapon === undefined && fuller) {
      fault('variant reason', `said to fit the bank best, and "${fuller.label}" fills more of its lists`);
    } else if (first.params?.weapon !== undefined && first.params.weapon !== own?.weapon?.name) {
      fault('variant reason', `names the weapon ${first.params.weapon}, and the weapon worn is ${own?.weapon?.name ?? 'none'}`);
    } else if (first.params?.weapon !== undefined && !fuller) {
      fault('variant reason', 'names the weapon as what put the table first, and no table fills more of its lists');
    }
  }
  for (const [, entry] of reasons.filter(([, each]) => each.code === 'BANK_AGE')) {
    if (entry.params?.source !== ownership.bankSource) {
      fault('notes', `BANK_AGE names the source ${String(entry.params?.source)}, and the bank came from ${String(ownership.bankSource)}`);
    }
  }

  // 10. Every wiki inventory of the variant: 28 slots in wiki order, and no count above what
  // is held. A worn item of an example loadout is marked only when it is held.
  const grids = listOf(variant?.inventories);
  const inventories = listOf(result.inventories);
  if (inventories.length !== grids.length) fault('inventories', `${inventories.length} inventories, the variant has ${grids.length}`);
  inventories.slice(0, grids.length).forEach((inventory, i) => {
    problems.push(...checkInventory(inventory, grids[i], ctx, call, result.mode).map((problem) => `inventory ${i + 1}, ${problem}`));
  });
  for (const loadout of listOf(result.loadouts)) {
    for (const [name, item] of Object.entries(loadout.worn ?? {})) {
      if (item.owned && !(ownership.bankKnown === true && ownership.qty(item.ownedId) > 0)) {
        fault(`loadout ${loadout.label}`, `${item.ref.wikiName} (${name}) is marked and is not held`);
      }
    }
  }

  return problems;
}
